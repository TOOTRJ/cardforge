import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainClient, type ChainAnswer, type ChainCall } from "@/tests/stubs/supabase-chain";

const USER = "11111111-1111-4111-8111-111111111111";
const DECK = "33333333-3333-4333-8333-333333333333";
const ENTRY = "44444444-4444-4444-8444-444444444444";
const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;

type CardRow = {
  id: string;
  title: string;
  owner_id: string;
  visibility: string;
  frame_preview: boolean;
  rules_text?: string | null;
  art_url?: string | null;
  back_face?: Record<string, unknown> | null;
};

const state = vi.hoisted(() => ({
  client: null as unknown,
  deck: null as null | Record<string, unknown>,
  cards: [] as Array<Record<string, unknown>>,
  /** What the site's visibility change answers (and does). */
  publish: null as null | ((ids: string[]) => { ok: true; count: number; skippedPreviews: number } | { ok: false; error: string }),
  published: [] as string[][],
  /** The publish really changes the row (false: it answers ok, changes nothing). */
  publishFlips: true,
  rpcCards: [] as string[],
  /** The RPC's error (the database's guard), when set. */
  rpcError: null as null | { message: string },
  linked: [] as Array<Record<string, unknown>>,
  /** The deck_cards link write fails. */
  failLink: false,
  linkError: "permission denied for table deck_cards",
  /** The board of the entry linkDeckCardAction links. */
  entryBoard: "main",
}));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
}));
vi.mock("@/lib/supabase/admin", () => ({ isAdminConfigured: () => false, createAdminClient: () => null }));
vi.mock("@/lib/profile/username", () => ({ revalidateProfilePage: async () => undefined }));
vi.mock("@/lib/decks/revalidate", () => ({
  revalidateDeckEntryChange: async () => undefined,
  revalidateDeckCardPaths: async () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/cards/actions", () => ({
  updateCardsVisibilityAction: async (ids: string[], visibility: string) => {
    expect(visibility).toBe("public");
    state.published.push(ids);
    const answer = state.publish ? state.publish(ids) : { ok: true as const, count: ids.length, skippedPreviews: 0 };
    if (answer.ok && state.publishFlips) {
      for (const card of state.cards) if (ids.includes(card.id as string)) card.visibility = "public";
    }
    return answer;
  },
}));

import { changeDeckMembershipAction } from "@/lib/decks/membership-actions";
import { linkDeckCardAction } from "@/lib/decks/card-actions";
import { DUNGEON_BOARD_ONLY_MESSAGE, DUNGEON_NOT_IN_DECKS_MESSAGE } from "@/lib/decks/deck-dungeons";

const inArg = (calls: ChainCall[], column: string) =>
  (calls.find((c) => c.method === "in" && c.args[0] === column)?.args[1] ?? []) as string[];
const eqArg = (calls: ChainCall[], column: string) => calls.find((c) => c.method === "eq" && c.args[0] === column)?.args[1];

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "decks") return { data: state.deck, error: null };
    if (table === "cards") {
      const one = eqArg(calls, "id");
      if (one) return { data: state.cards.find((card) => card.id === one) ?? null, error: null };
      const ids = inArg(calls, "id");
      return { data: state.cards.filter((card) => ids.includes(card.id as string)), error: null };
    }
    if (table === "deck_cards") {
      const update = calls.find((c) => c.method === "update");
      if (update) {
        if (state.failLink) return { data: null, error: { message: state.linkError } };
        state.linked.push(update.args[0] as Record<string, unknown>);
        return { data: null, error: null };
      }
      if (eqArg(calls, "id") === ENTRY) {
        return {
          data: { id: ENTRY, deck_id: DECK, board: state.entryBoard, card_id: null, scryfall_id: null, decks: { owner_id: USER, slug: "goblins" } },
          error: null,
        };
      }
      const ids = inArg(calls, "card_id");
      return {
        data: ids.map((cardId, i) => ({ id: `e${i}`, deck_id: DECK, card_id: cardId, board: "main", quantity: 1 })),
        error: null,
      };
    }
    return { data: null, error: null };
  });
  (stub.rpc as unknown as { mockImplementation: (impl: (fn: string, args: Record<string, unknown>) => Promise<unknown>) => void }).mockImplementation(
    async (_fn, args) => {
      state.rpcCards.push(args.p_card_id as string);
      return state.rpcError ? { data: null, error: state.rpcError } : { data: true, error: null };
    },
  );
  state.client = stub.client;
  return stub;
}

const card = (n: number, visibility: string, extra: Partial<CardRow> = {}): CardRow => ({
  id: id(n),
  title: `Card ${n}`,
  owner_id: USER,
  visibility,
  frame_preview: false,
  rules_text: "Flying.",
  art_url: "https://example.com/art.png",
  ...extra,
});

beforeEach(() => {
  state.deck = { id: DECK, slug: "goblins", title: "Goblins", owner_id: USER, visibility: "public" };
  state.cards = [];
  state.publish = null;
  state.published = [];
  state.publishFlips = true;
  state.rpcCards = [];
  state.linked = [];
  state.failLink = false;
  state.linkError = "permission denied for table deck_cards";
  state.rpcError = null;
  state.entryBoard = "main";
  db();
});

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5 (owner decision Q9): a DUNGEON joins a deck — the deck
// LISTS it with its dungeons (board `dungeon`, migration 0221: the database
// routes it there and never counts it) beside its tokens. v1's refusal
// (lib/decks/deck-joinable.ts, migration 0220's guard) is gone: every way in
// takes a dungeon like any card. What stays refused is a LINK across the
// dungeons' line — a dungeon standing in for a deck card, or a deck card for
// one of its dungeons (dungeonLinkError) — and the database's own refusal of
// a move across it reads in words (`dungeon_board_only`).
// ---------------------------------------------------------------------------

const DUNGEON = { card_type: "dungeon" } as Partial<CardRow>;

describe("changeDeckMembershipAction — a dungeon", () => {
  it("goes in through the RPC like any card (the database puts it with the dungeons)", async () => {
    state.cards = [card(1, "public", DUNGEON), card(2, "public")];
    const result = await changeDeckMembershipAction({ deckId: DECK, add: [id(1), id(2)] });
    if (!result.ok) throw new Error(result.error);
    expect(result.results).toEqual([
      { cardId: id(1), status: "added" },
      { cardId: id(2), status: "added" },
    ]);
    expect(state.rpcCards).toEqual([id(1), id(2)]);
  });

  // Fix round 1 (F8): a database 0221 hasn't reached still runs 0220's
  // guard — its refusal reads in words, never the database's.
  it("0220's refusal on a database 0221 hasn't reached: refused in words", async () => {
    state.cards = [card(1, "public", DUNGEON)];
    state.rpcError = { message: "dungeon_not_in_decks: a dungeon can't be added to a deck yet" };
    const result = await changeDeckMembershipAction({ deckId: DECK, add: [id(1)] });
    if (!result.ok) throw new Error(result.error);
    expect(result.results).toEqual([{ cardId: id(1), status: "refused", error: DUNGEON_NOT_IN_DECKS_MESSAGE }]);
  });

  it("a private one is offered and made public on the way, as any card", async () => {
    state.cards = [card(1, "private", DUNGEON)];
    const result = await changeDeckMembershipAction({ deckId: DECK, add: [id(1)], publish: [id(1)] });
    if (!result.ok) throw new Error(result.error);
    expect(result.results[0]).toMatchObject({ cardId: id(1), status: "added", published: true });
    expect(state.published).toEqual([[id(1)]]);
    expect(state.rpcCards).toEqual([id(1)]);
  });
});

describe("linkDeckCardAction — across the dungeons' line", () => {
  it("a dungeon onto one of the deck's dungeons: linked", async () => {
    state.entryBoard = "dungeon";
    state.cards = [card(1, "public", DUNGEON)];
    const result = await linkDeckCardAction(ENTRY, id(1));
    expect(result).toEqual({ ok: true, deckCardId: ENTRY });
    expect(state.linked).toEqual([expect.objectContaining({ card_id: id(1) })]);
  });

  it("a dungeon onto a deck card: refused before anything is made public or written", async () => {
    state.cards = [card(1, "private", DUNGEON)];
    const result = await linkDeckCardAction(ENTRY, id(1), { publish: true });
    expect(result).toEqual({ ok: false, error: "A dungeon can only stand in for one of the deck's dungeons." });
    expect(state.published).toEqual([]);
    expect(state.linked).toEqual([]);
  });

  it("a deck card onto one of the deck's dungeons: refused", async () => {
    state.entryBoard = "dungeon";
    state.cards = [card(1, "public")];
    const result = await linkDeckCardAction(ENTRY, id(1));
    expect(result).toEqual({ ok: false, error: "Only a dungeon can stand in for one of the deck's dungeons." });
    expect(state.linked).toEqual([]);
  });

  it("reads 0220's refusal in words too (F8)", async () => {
    state.cards = [card(1, "public", DUNGEON)];
    state.entryBoard = "dungeon";
    state.failLink = true;
    state.linkError = "dungeon_not_in_decks: a dungeon can't be added to a deck yet";
    expect(await linkDeckCardAction(ENTRY, id(1))).toEqual({ ok: false, error: DUNGEON_NOT_IN_DECKS_MESSAGE });
  });

  it("reads the database's refusal of a move across the line in words", async () => {
    state.cards = [card(1, "public")];
    state.failLink = true;
    state.linkError = "dungeon_board_only: a dungeon stays with the deck's dungeons, and only a dungeon goes there";
    const result = await linkDeckCardAction(ENTRY, id(1));
    expect(result).toEqual({ ok: false, error: DUNGEON_BOARD_ONLY_MESSAGE });
  });
});
