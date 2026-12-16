import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.86, owner decision Q9: the deck add box (GET /api/decks/add-search
// → searchDeckAddCards) never offers a DUNGEON — not in decks in v1. The
// owner's own cards are read without one (the query says so, so the limit
// isn't spent on them), and both lists are filtered through the one rule,
// cardCanJoinDeck (the community list comes from the gallery's RPC).
// ---------------------------------------------------------------------------

const ME = "11111111-1111-4111-8111-111111111111";
const THEM = "99999999-9999-4999-8999-999999999999";

const s = vi.hoisted(() => ({
  mine: [] as unknown[],
  gallery: [] as unknown[],
  /** Every chained call the owner's query made: [method, ...args]. */
  calls: [] as unknown[][],
}));

vi.mock("@/lib/decks/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/decks/queries")>();
  return {
    ...actual,
    // The query is built (the supabase stub records it); the rows are ours.
    readDeckPageCardRows: async (build: (columns: string) => unknown) => {
      build("*");
      return s.mine;
    },
  };
});
vi.mock("@/lib/pips/queries", () => ({ readOwnerSymbolsOf: async () => new Map() }));

import { searchDeckAddCards } from "@/lib/decks/add-search-queries";

const card = (id: string, owner: string, cardType: string) => ({ id, owner_id: owner, title: `Card ${id}`, cost: null, visibility: "public", card_type: cardType });

function supabase() {
  const query: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of ["select", "eq", "not", "neq", "filter", "order", "limit"]) {
    query[method] = (...args: unknown[]) => {
      s.calls.push([method, ...args]);
      return query;
    };
  }
  return {
    from: (table: string) =>
      table === "cards"
        ? query
        : { select: () => ({ in: () => ({ then: (resolve: (value: unknown) => unknown) => resolve({ data: [{ id: THEM, username: "them" }] }) }) }) },
    rpc: () => ({ then: (resolve: (value: unknown) => unknown) => resolve({ data: s.gallery }) }),
  };
}

beforeEach(() => {
  s.calls = [];
  s.mine = [card("m1", ME, "creature"), card("m2", ME, "dungeon")];
  s.gallery = [card("c1", THEM, "dungeon"), card("c2", THEM, "instant")];
});

describe("searchDeckAddCards — never a dungeon (TODO 4.86, Q9)", () => {
  it("leaves dungeons out of both lists", async () => {
    const results = await searchDeckAddCards(supabase() as never, ME, "card");
    expect(results.mine.map((c) => c.card.id)).toEqual(["m1"]);
    expect(results.community.map((c) => c.card.id)).toEqual(["c2"]);
  });

  it("reads the owner's cards without one", async () => {
    await searchDeckAddCards(supabase() as never, ME, "");
    expect(s.calls).toContainEqual(["neq", "card_type", "dungeon"]);
  });
});
