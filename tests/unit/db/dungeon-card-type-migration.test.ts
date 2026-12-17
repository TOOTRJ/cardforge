import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CARD_TYPE_VALUES } from "@/types/card";
import { createCardSchema } from "@/lib/validation/card";

// ---------------------------------------------------------------------------
// TODO 4.86 — the dungeon card type. The DB CHECK (cards_card_type_valid,
// migration *_dungeon_card_type.sql — found by name so a renumber at rebase
// doesn't break this) and the app's list (CARD_TYPE_VALUES, which the zod
// enum reads) must name the same values, 'dungeon' among them; it is the
// LATEST migration to state the CHECK.
// ---------------------------------------------------------------------------

const dir = join(process.cwd(), "supabase/migrations");
const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
const file = files.find((f) => /^\d{4}_dungeon_card_type\.sql$/.test(f));
const strip = (sql: string) =>
  sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");

describe("the dungeon card type migration", () => {
  it("has its migration, the latest to state the card type CHECK", () => {
    expect(file).toBeDefined();
    const stating = files.filter((f) => /add constraint cards_card_type_valid/i.test(strip(readFileSync(join(dir, f), "utf8"))));
    expect(stating.at(-1)).toBe(file);
  });

  const sql = file ? readFileSync(join(dir, file), "utf8") : "";
  const body = strip(sql);

  it("the CHECK names exactly CARD_TYPE_VALUES, dungeon included", () => {
    const list = /card_type\s+in\s*\(([^)]*)\)/i.exec(body)?.[1] ?? "";
    const values = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(values).toContain("dungeon");
    expect([...values].sort()).toEqual([...CARD_TYPE_VALUES].sort());
  });

  it("replaces the constraint idempotently, in plain statements (no transaction, no lock), and touches nothing else", () => {
    expect(body).toMatch(/drop constraint if exists cards_card_type_valid/i);
    expect(body).toMatch(/add constraint cards_card_type_valid/i);
    // The statements outside the guard's function body: the CHECK, the
    // guard's function, its revoke and its trigger — nothing else.
    const outside = body.replace(/\$\$[\s\S]*?\$\$/g, "$$$$");
    const statements = [...outside.matchAll(/^\s*(alter|grant|revoke|create|drop|update|insert|delete|lock|begin|commit)\b[^;]*/gim)].map((m) => m[0].trim().replace(/\s+/g, " ").toLowerCase());
    expect(statements.map((st) => st.split(" ").slice(0, 3).join(" "))).toEqual([
      "alter table public.cards",
      "alter table public.cards",
      "create or replace",
      "revoke all on",
      "drop trigger if",
      "create trigger deck_cards_guard_dungeon",
      "create or replace",
      "revoke all on",
      "drop trigger if",
      "create trigger cards_guard_dungeon_in_deck",
    ]);
    expect(sql).toMatch(/Grants:/);
  });

  // TODO 4.86, owner decision Q9: a dungeon never joined a deck in v1 — the
  // app's cardCanJoinDeck and this guard, for every role, on every write
  // that set deck_cards.card_id. The merged file stays as it was; PR 5's
  // migration drops both guards (dungeons-in-decks-migration.test.ts).
  it("guards deck_cards: a dungeon's id refused on insert or a changed link, from any role, its function a trigger's alone", () => {
    expect(body).toMatch(/create or replace function public\.guard_deck_card_not_dungeon\(\)\s+returns trigger/i);
    expect(body).toMatch(/before insert or update of card_id on public\.deck_cards\s+for each row execute function public\.guard_deck_card_not_dungeon\(\)/i);
    const fn = /function public\.guard_deck_card_not_dungeon\(\)[\s\S]*?\$\$([\s\S]*?)\$\$/i.exec(body)?.[1] ?? "";
    expect(fn).toMatch(/c\.card_type = 'dungeon'/);
    expect(fn).toMatch(/raise exception 'dungeon_not_in_decks:/);
    expect(fn).toMatch(/new\.card_id is not distinct from old\.card_id/);
    // Every role: no current_user escape (0144's guard lets the service role through; this one doesn't).
    expect(fn).not.toMatch(/current_user/);
    expect(body).toMatch(/revoke all on function public\.guard_deck_card_not_dungeon\(\) from public, anon, authenticated/i);
    expect(body).toMatch(/set search_path = ''/);
  });

  it("guards cards: a card any deck links never becomes a dungeon — every deck's (security definer), its function a trigger's alone", () => {
    expect(body).toMatch(/before update of card_type on public\.cards\s+for each row execute function public\.guard_card_dungeon_in_deck\(\)/i);
    const fn = /function public\.guard_card_dungeon_in_deck\(\)([\s\S]*?)\$\$([\s\S]*?)\$\$/i.exec(body);
    expect(fn?.[1]).toMatch(/security definer\s+set search_path = ''/i);
    expect(fn?.[2]).toMatch(/new\.card_type is distinct from 'dungeon' or old\.card_type is not distinct from 'dungeon'/);
    expect(fn?.[2]).toMatch(/from public\.deck_cards dc where dc\.card_id = new\.id/);
    expect(fn?.[2]).toMatch(/raise exception 'dungeon_not_in_decks:/);
    expect(body).toMatch(/revoke all on function public\.guard_card_dungeon_in_deck\(\) from public, anon, authenticated/i);
  });

  it("the shared schema accepts a dungeon", () => {
    const parsed = createCardSchema.safeParse({
      title: "The Drowned Archive",
      game_system_id: "33333333-3333-4333-8333-333333333333",
      card_type: "dungeon",
      color_identity: ["colorless"],
      rules_text: "Flooded Stair — Scry 1. (Leads to: The Silent Index)\nThe Silent Index — Draw two cards.",
      frame_style: { template: "dungeon", dungeonTone: "moss" },
    });
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  });

  it("the dev seed gives previews dungeons: their own card type on the dungeon frame, colourless, common, no cost or stats", () => {
    const seed = readFileSync(join(process.cwd(), "supabase/seeds/61_dungeons.sql"), "utf8");
    expect(seed).toMatch(/'dungeon', array\[\]::text\[\], 'common', c\.rules_text, null, null, null/);
    expect(seed).toMatch(/c\.title, c\.slug, null, array\['colorless'\], null,/);
    expect(seed.match(/"template":"dungeon"/g)).toHaveLength(3);
    expect(seed).toMatch(/"dungeonTone":"amethyst"/);
    expect(seed).toMatch(/"dungeonTone":"moss"/);
  });
});
