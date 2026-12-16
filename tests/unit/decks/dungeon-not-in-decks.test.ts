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
import { DUNGEON_NOT_IN_DECKS, DUNGEON_NOT_IN_DECKS_MESSAGE, cardCanJoinDeck, isDungeonNotInDecksError } from "@/lib/decks/deck-joinable";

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
          data: { id: ENTRY, deck_id: DECK, card_id: null, scryfall_id: null, decks: { owner_id: USER, slug: "goblins" } },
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
  db();
});

// ---------------------------------------------------------------------------
// TODO 4.86, owner decision Q9: a DUNGEON never joins a deck in v1 (CR
// 309.2; PR 5 lists a deck's dungeons beside its tokens). ONE rule,
// cardCanJoinDeck (lib/decks/deck-joinable.ts): every surface hides the way
// in, and every server path refuses it with the typed DUNGEON_NOT_IN_DECKS
// before anything is written or made public — and reads the database's own
// guard (migration 0220, `dungeon_not_in_decks`) as the same refusal.
// ---------------------------------------------------------------------------

const DUNGEON = { card_type: "dungeon" } as Partial<CardRow>;

describe("the rule", () => {
  it("every card but a dungeon may join a deck", () => {
    expect(cardCanJoinDeck({ card_type: "dungeon" })).toBe(false);
    for (const type of ["creature", "token", "emblem", "land", null, undefined]) expect(cardCanJoinDeck({ card_type: type }), String(type)).toBe(true);
    expect(isDungeonNotInDecksError({ message: "dungeon_not_in_decks: a dungeon can't be added to a deck yet" })).toBe(true);
    expect(isDungeonNotInDecksError({ message: "deck_card_not_linkable: …" })).toBe(false);
    expect(isDungeonNotInDecksError(null)).toBe(false);
  });
});

describe("changeDeckMembershipAction — a dungeon", () => {
  it("is refused before the RPC, typed, and the other cards still go in", async () => {
    state.cards = [card(1, "public", DUNGEON), card(2, "public")];
    const result = await changeDeckMembershipAction({ deckId: DECK, add: [id(1), id(2)] });
    if (!result.ok) throw new Error(result.error);
    expect(result.results).toEqual([
      { cardId: id(1), status: "refused", error: DUNGEON_NOT_IN_DECKS_MESSAGE, code: DUNGEON_NOT_IN_DECKS },
      { cardId: id(2), status: "added" },
    ]);
    expect(state.rpcCards).toEqual([id(2)]);
  });

  it("is never offered as a private card, nor made public on the way", async () => {
    state.cards = [card(1, "private", DUNGEON)];
    let result = await changeDeckMembershipAction({ deckId: DECK, add: [id(1)], privateCards: "ask" });
    if (!result.ok) throw new Error(result.error);
    expect(result.results).toEqual([{ cardId: id(1), status: "refused", error: DUNGEON_NOT_IN_DECKS_MESSAGE, code: DUNGEON_NOT_IN_DECKS }]);
    result = await changeDeckMembershipAction({ deckId: DECK, add: [id(1)], publish: [id(1)] });
    if (!result.ok) throw new Error(result.error);
    expect(result.results[0]).toMatchObject({ status: "refused", code: DUNGEON_NOT_IN_DECKS });
    expect(state.published).toEqual([]);
    expect(state.rpcCards).toEqual([]);
  });

  it("reads the database's guard as the same typed refusal", async () => {
    state.cards = [card(1, "public")];
    state.rpcError = { message: "dungeon_not_in_decks: a dungeon can't be added to a deck yet" };
    const result = await changeDeckMembershipAction({ deckId: DECK, add: [id(1)] });
    if (!result.ok) throw new Error(result.error);
    expect(result.results).toEqual([{ cardId: id(1), status: "refused", error: DUNGEON_NOT_IN_DECKS_MESSAGE, code: DUNGEON_NOT_IN_DECKS }]);
  });
});

describe("linkDeckCardAction — a dungeon", () => {
  it("is refused before anything is made public or written, typed", async () => {
    state.cards = [card(1, "private", DUNGEON)];
    const result = await linkDeckCardAction(ENTRY, id(1), { publish: true });
    expect(result).toEqual({ ok: false, error: DUNGEON_NOT_IN_DECKS_MESSAGE, code: DUNGEON_NOT_IN_DECKS });
    expect(state.published).toEqual([]);
    expect(state.linked).toEqual([]);
  });

  it("reads the database's guard as the same typed refusal", async () => {
    state.cards = [card(1, "public")];
    state.failLink = true;
    state.linkError = "dungeon_not_in_decks: a dungeon can't be added to a deck yet";
    const result = await linkDeckCardAction(ENTRY, id(1));
    expect(result).toEqual({ ok: false, error: DUNGEON_NOT_IN_DECKS_MESSAGE, code: DUNGEON_NOT_IN_DECKS });
  });
});
