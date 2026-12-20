import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// Migration 0222: public_deck_card_pairs() — the ONE rule behind a tile's
// "In N decks", a card page's "Decks with this card" and the
// deck_card_added notification — finds a card's decks FROM THE CARD. 0149's
// body was one plain three-way join: the planner started from the decks,
// paired every public deck with every asked card and ran owner_is_creator
// on each pair before asking whether the deck holds the card. On production
// a page of two dozen cards took 0.6 s, and the ~125 gallery pages a build
// pre-renders at once ran half their counts into the anonymous role's 3 s
// statement timeout (2026-12-19). Same rows, same rule, same grants.
// ---------------------------------------------------------------------------

const dir = join(process.cwd(), "supabase/migrations");
const strip = (text: string) =>
  text
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

const NAME = "public_deck_card_pairs";
const sql = strip(readFileSync(join(dir, "0222_deck_card_pairs_by_card.sql"), "utf8"));
const before = strip(readFileSync(join(dir, "0149_deck_tiles_trending.sql"), "utf8"));

const definition = (text: string) => {
  const start = text.indexOf(`create or replace function public.${NAME}(`);
  expect(start).toBeGreaterThan(-1);
  return text.slice(start, text.indexOf("$$;", start));
};
const signature = (text: string) => {
  const whole = definition(text);
  return squash(whole.slice(0, whole.indexOf("as $$")));
};
const bodyOf = (text: string) => {
  const whole = definition(text);
  return squash(whole.slice(whole.indexOf("as $$") + "as $$".length));
};
const body = bodyOf(sql);
/** The fetch (the MATERIALIZED CTE) and the check that follows it. */
const fetch = body.slice(0, body.indexOf("select distinct"));
const check = body.slice(body.indexOf("select distinct"));

describe("0222_deck_card_pairs_by_card", () => {
  it("keeps 0149's signature word for word: the arguments, the columns, stable, invoker, the empty search_path", () => {
    expect(signature(sql)).toBe(signature(before));
    expect(signature(sql)).toMatch(/security invoker set search_path = ''$/);
  });

  it("changes that one function and nothing else", () => {
    expect([...sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)].map((m) => m[1])).toEqual([NAME]);
    expect(sql).not.toMatch(/\b(create|alter|drop) (table|index|policy|trigger)\b/i);
    expect(sql).not.toMatch(/\bdrop function\b/i);
  });

  it("FETCHES card, then its entries, then each entry's deck — behind fences the planner cannot re-order", () => {
    expect(fetch).toMatch(/^with linked as materialized \(/);
    // The card's entries by the card (deck_cards_card_id_idx), the deck by its key.
    expect(fetch).toContain(
      "from public.cards c cross join lateral ( select dc.deck_id from public.deck_cards dc where dc.card_id = c.id and dc.board <> 'maybe' offset 0 ) e",
    );
    expect(fetch).toContain(
      "cross join lateral ( select d.id, d.owner_id from public.decks d where d.id = e.deck_id and (p_deck_id is null or d.id = p_deck_id) and d.visibility = 'public' and d.card_count > 0 offset 0 ) k",
    );
    // No plain join anywhere: a join is what the planner turned upside down.
    expect(body).not.toMatch(/(?<!cross )join /);
    expect([...body.matchAll(/offset 0/g)]).toHaveLength(2);
  });

  it("runs the creator check LAST, on the pairs that exist — never inside the fetch", () => {
    expect(fetch).not.toContain("owner_is_creator");
    expect(check).toBe(
      "select distinct l.card_id, l.deck_id from linked l where l.deck_owner = l.card_owner or ( l.card_visibility = 'public' and public.owner_is_creator(l.deck_owner) );",
    );
  });

  it("is 0149's rule, predicate for predicate", () => {
    const old = bodyOf(before);
    // What 0149 asks, and where 0222 asks the same.
    const same: Array<[string, string]> = [
      ["where c.id = any((p_card_ids)[1:200])", "where c.id = any((p_card_ids)[1:200])"],
      ["and (p_deck_id is null or d.id = p_deck_id)", "and (p_deck_id is null or d.id = p_deck_id)"],
      ["and dc.board <> 'maybe'", "and dc.board <> 'maybe'"],
      ["and d.visibility = 'public'", "and d.visibility = 'public'"],
      ["and d.card_count > 0", "and d.card_count > 0"],
      ["join public.deck_cards dc on dc.card_id = c.id", "where dc.card_id = c.id"],
      ["join public.decks d on d.id = dc.deck_id", "where d.id = e.deck_id"],
      ["d.owner_id = c.owner_id", "l.deck_owner = l.card_owner"],
      [
        "or ( c.visibility = 'public' and public.owner_is_creator(d.owner_id) )",
        "or ( l.card_visibility = 'public' and public.owner_is_creator(l.deck_owner) )",
      ],
    ];
    for (const [was, is] of same) {
      expect(old, was).toContain(was);
      expect(body, is).toContain(is);
    }
    // The names the check reads are the fetched columns, nothing computed.
    expect(fetch).toContain(
      "select c.id as card_id, c.owner_id as card_owner, c.visibility as card_visibility, k.id as deck_id, k.owner_id as deck_owner",
    );
    // And nothing 0149 did not ask: no admin test, no second visibility list.
    expect(body).not.toContain("owner_is_admin");
    expect(body).not.toContain("unlisted");
    expect([...body.matchAll(/visibility/g)]).toHaveLength([...old.matchAll(/visibility/g)].length + 2);
  });

  it("is the newest definition: no later migration puts the plain join back", () => {
    const later = readdirSync(dir)
      .filter((f) => /^\d{4}_.*\.sql$/.test(f) && f.slice(0, 4) > "0222")
      .filter((f) => strip(readFileSync(join(dir, f), "utf8")).includes(`create or replace function public.${NAME}(`));
    for (const file of later) {
      const text = bodyOf(strip(readFileSync(join(dir, file), "utf8")));
      expect(text, file).not.toMatch(/(?<!cross )join /);
      expect(text.slice(0, text.indexOf("select distinct")), file).not.toContain("owner_is_creator");
    }
  });

  it("restates the grants: visitors may call it, PUBLIC may not", () => {
    expect(sql).toContain(`revoke all on function public.${NAME}(uuid[], uuid) from public;`);
    expect(sql).toContain(`grant execute on function public.${NAME}(uuid[], uuid) to anon, authenticated, service_role;`);
    expect(sql).not.toMatch(/grant all/i);
  });
});
