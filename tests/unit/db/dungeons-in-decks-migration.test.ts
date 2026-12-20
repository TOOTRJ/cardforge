import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DECK_BOARD_VALUES, DUNGEON_BOARD, PLACEABLE_BOARD_VALUES, countsInDeck } from "@/types/deck";
import { isDungeonTypeLine } from "@/lib/decks/deck-dungeons";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5 — dungeons in decks (migration *_dungeons_in_decks.sql,
// found by name so a renumber at rebase doesn't break this). The database is
// the one place that decides a dungeon's board and leaves it out of a deck's
// counts; the app mirrors it (types/deck.ts, lib/decks/deck-dungeons.ts).
// These tests hold the two together.
// ---------------------------------------------------------------------------

const dir = join(process.cwd(), "supabase/migrations");
const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
const file = files.find((f) => /^\d{4}_dungeons_in_decks\.sql$/.test(f));
const strip = (sql: string) =>
  sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");
const sql = file ? readFileSync(join(dir, file), "utf8") : "";
const body = strip(sql);
const fnBody = (name: string) => new RegExp(`function public\\.${name}\\(\\)[\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$`, "i").exec(body)?.[1] ?? "";

describe("the dungeons-in-decks migration", () => {
  it("exists, after the dungeon card type's", () => {
    expect(file).toBeDefined();
    const cardType = files.find((f) => /^\d{4}_dungeon_card_type\.sql$/.test(f));
    expect(cardType).toBeDefined();
    expect(files.indexOf(file!)).toBeGreaterThan(files.indexOf(cardType!));
  });

  it("drops 0220's two guards and their functions", () => {
    expect(body).toMatch(/drop trigger if exists deck_cards_guard_dungeon on public\.deck_cards/i);
    expect(body).toMatch(/drop function if exists public\.guard_deck_card_not_dungeon\(\)/i);
    expect(body).toMatch(/drop trigger if exists cards_guard_dungeon_in_deck on public\.cards/i);
    expect(body).toMatch(/drop function if exists public\.guard_card_dungeon_in_deck\(\)/i);
    expect(body).not.toMatch(/dungeon_not_in_decks/);
  });

  it("the board CHECK names exactly DECK_BOARD_VALUES, dungeon included — and it is the latest to state it", () => {
    const list = /add constraint deck_cards_board_valid\s+check\s*\(board in \(([^)]*)\)\)/i.exec(body)?.[1] ?? "";
    const values = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(values).toContain(DUNGEON_BOARD);
    expect([...values].sort()).toEqual([...DECK_BOARD_VALUES].sort());
    const stating = files.filter((f) => /add constraint deck_cards_board_valid/i.test(strip(readFileSync(join(dir, f), "utf8"))));
    expect(stating.at(-1)).toBe(file);
  });

  it("a deck's counts leave out the boards countsInDeck leaves out — the maybeboard and the dungeons", () => {
    const sync = fnBody("sync_deck_from_entries");
    const filters = [...sync.matchAll(/filter \(where dc\.board not in \(([^)]*)\)/gi)].map((m) => [...m[1]!.matchAll(/'([a-z_]+)'/g)].map((v) => v[1]).sort());
    expect(filters).toHaveLength(2);
    const notCounted = DECK_BOARD_VALUES.filter((board) => !countsInDeck(board)).sort();
    for (const filter of filters) expect(filter).toEqual(notCounted);
    // The latest migration to write the function is this one.
    const writing = files.filter((f) => /function public\.sync_deck_from_entries\(\)/i.test(strip(readFileSync(join(dir, f), "utf8"))));
    expect(writing.at(-1)).toBe(file);
  });

  it("routes every write on deck_cards: a dungeon onto its board, one copy, never a cover pick; a move across the line refused", () => {
    const route = fnBody("route_deck_entry_dungeon");
    expect(body).toMatch(
      /create trigger deck_cards_route_dungeon\s+before insert or update of board, card_id, quantity, featured_rank on public\.deck_cards\s+for each row execute function public\.route_deck_entry_dungeon\(\)/i,
    );
    expect(route).toMatch(/new\.board := 'dungeon'/);
    expect(route).toMatch(/new\.board := 'main'/);
    expect(route).toMatch(/new\.quantity := 1/);
    expect(route).toMatch(/new\.featured_rank := null/);
    expect(route).toMatch(/raise exception 'dungeon_board_only:/);
    expect(route).toMatch(/using errcode = 'check_violation'/);
    // The race with a card_type edit: the card is read FOR SHARE when the
    // line's card is set or changed.
    expect(route).toMatch(/for share/i);
  });

  it("reads a printing's type line as the app does (isDungeonTypeLine mirrors `^\\s*dungeon\\M`)", () => {
    const patterns = [...body.matchAll(/type_line ~\* '([^']+)'/g)].map((m) => m[1]);
    expect(patterns.length).toBeGreaterThanOrEqual(2);
    for (const pattern of patterns) expect(pattern).toBe("^\\s*dungeon\\M");
    // \M = the end of a word (letters, digits, underscore).
    for (const line of ["Dungeon", "dungeon", "  Dungeon — Undercity", "Dungeon — Undercity // Card", "DUNGEON"]) expect(isDungeonTypeLine(line), line).toBe(true);
    for (const line of ["Dungeons", "Dungeon_x", "Dungeon2", "Legendary Dungeon", "Creature — Dungeon", "", null, undefined]) expect(isDungeonTypeLine(line), String(line)).toBe(false);
  });

  it("a card's type change moves its entries in its MAKER's own decks only (security definer, after update of card_type)", () => {
    const move = fnBody("move_card_entries_on_dungeon_change");
    expect(body).toMatch(
      /create trigger cards_move_dungeon_entries\s+after update of card_type on public\.cards\s+for each row execute function public\.move_card_entries_on_dungeon_change\(\)/i,
    );
    expect(move).toMatch(/set board = 'dungeon'/);
    expect(move).toMatch(/set board = 'main'/);
    // Fix round 1 (F1): both moves are held to the card owner's decks — a
    // maker never moves a line in another person's deck.
    const ownerHeld = move.match(/and exists \(select 1 from public\.decks d where d\.id = dc\.deck_id and d\.owner_id = new\.owner_id\)/gi) ?? [];
    expect(ownerHeld).toHaveLength(2);
    expect(body).toMatch(/function public\.move_card_entries_on_dungeon_change\(\)\s+returns trigger\s+language plpgsql\s+security definer\s+set search_path = ''/i);
    expect(body).toMatch(/function public\.route_deck_entry_dungeon\(\)\s+returns trigger\s+language plpgsql\s+security definer\s+set search_path = ''/i);
  });

  it("refuses a card's type change across the line while another person's deck links it (F1)", () => {
    const guard = fnBody("guard_card_dungeon_type_change");
    expect(body).toMatch(
      /create trigger cards_guard_dungeon_type_change\s+before update of card_type on public\.cards\s+for each row execute function public\.guard_card_dungeon_type_change\(\)/i,
    );
    expect(body).toMatch(/function public\.guard_card_dungeon_type_change\(\)\s+returns trigger\s+language plpgsql\s+security definer\s+set search_path = ''/i);
    // Only a change ACROSS the line is asked about…
    expect(guard).toMatch(/coalesce\(old\.card_type = 'dungeon', false\) = coalesce\(new\.card_type = 'dungeon', false\)/i);
    // …asked over the decks of other people that link the card — WHETHER,
    // never how many (fix round 2, owner 2026-12-19: those decks include
    // other people's private ones)…
    expect(guard).toMatch(/if exists \(\s*select 1\s+from public\.deck_cards dc/i);
    expect(guard).toMatch(/dc\.card_id = new\.id\s+and d\.owner_id is distinct from new\.owner_id/i);
    expect(guard).not.toMatch(/count\(/i);
    // …and refused with a code the app words (isDungeonInOthersDecksError),
    // the message carrying no number at all.
    const raise = /raise exception '([^']|'')*'[^;]*;/i.exec(guard)?.[0] ?? "";
    expect(raise).toMatch(/^raise exception 'dungeon_in_others_decks — /);
    expect(raise).not.toMatch(/%/);
    expect(raise).toMatch(/using errcode = 'check_violation'/);
  });

  it("routes a line with no card by a PRINTING's type line only, in the trigger and the backfill (F2)", () => {
    const route = fnBody("route_deck_entry_dungeon");
    expect(route).toMatch(/new\.card_id is null\s+and new\.scryfall_id is not null\s+and nullif\(btrim\(new\.type_line\), ''\) is not null/i);
    const backfill = /update public\.deck_cards dc\s+set board = 'dungeon'[\s\S]*?;/i.exec(body.replace(/\$\$[\s\S]*?\$\$/g, "$$$$"))?.[0] ?? "";
    expect(backfill).toMatch(/dc\.card_id is null and dc\.scryfall_id is not null and dc\.type_line ~\*/i);
  });

  it("replaces the count function BEFORE it widens the board CHECK (F7), and says so on the columns (F6)", () => {
    const fnAt = body.search(/create or replace function public\.sync_deck_from_entries\(\)/i);
    const checkAt = body.search(/add constraint deck_cards_board_valid/i);
    expect(fnAt).toBeGreaterThan(-1);
    expect(checkAt).toBeGreaterThan(fnAt);
    const comment = /comment on column public\.decks\.card_count is\s+'((?:[^']|'')*)'/i.exec(body)?.[1] ?? "";
    expect(comment).toMatch(/dungeons excluded/i);
    expect(comment).not.toMatch(/^[^,]*maybeboard excluded\)?\.?$/i);
    expect(body).toMatch(/comment on column public\.decks\.linked_card_count is\s+'(?:[^']|'')*dungeons/i);
  });

  it("states its grants: every function a trigger's alone, no blanket grant, no lock, no composite key, no card row written", () => {
    expect(sql).toMatch(/Grants:/);
    for (const fn of ["sync_deck_from_entries", "route_deck_entry_dungeon", "guard_card_dungeon_type_change", "move_card_entries_on_dungeon_change"]) {
      expect(body).toMatch(new RegExp(`revoke all on function public\\.${fn}\\(\\) from public, anon, authenticated`, "i"));
    }
    expect(body).not.toMatch(/\bgrant\b/i);
    expect(body).not.toMatch(/\block table\b/i);
    expect(body).not.toMatch(/primary key/i);
    const outside = body.replace(/\$\$[\s\S]*?\$\$/g, "$$$$");
    expect(outside).not.toMatch(/update public\.cards|insert into public\.cards/i);
  });

  it("the app's placeable boards are every board but the dungeons (only the database puts a line there)", () => {
    expect([...PLACEABLE_BOARD_VALUES].sort()).toEqual(DECK_BOARD_VALUES.filter((board) => board !== DUNGEON_BOARD).sort());
    expect(countsInDeck(DUNGEON_BOARD)).toBe(false);
    expect(countsInDeck("maybe")).toBe(false);
    for (const board of ["main", "side", "commander", "companion"]) expect(countsInDeck(board), board).toBe(true);
  });
});
