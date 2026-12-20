import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer, type ChainCall } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5, fix round 1 — the deck page's writes and a line of the
// deck's DUNGEONS (one copy, never moved, never counted; migration 0221
// routes it). The stub plays 0221's route trigger: a line's card decides its
// board, a board change across the line is refused (`dungeon_board_only`),
// a dungeon's count is 1 and it never carries a cover rank.
//   F3 — one refused dungeon patch no longer fails its whole group (and the
//        groups after it): dungeon rows are left out BEFORE the write, named.
//   F4 — a restored dungeons' line whose printing is no dungeon (its card
//        became one later) is found where the commit routes it and goes back
//        to the dungeons with its card — never "couldn't come back" with a
//        stray row on the mainboard.
//   F5 — a client can't ask for the dungeons' board; a dungeon's count or
//        board edit is refused in words (never "saved" while 1 is written);
//        the cover picks leave a dungeon out before the write (no rank gap).
//   F8 — 0220's `dungeon_not_in_decks` (a database 0221 hasn't reached) reads
//        in words on every deck write.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const DECK = "33333333-3333-4333-8333-333333333333";
const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
const SF_GOLEM = "581b7327-3215-4a4f-b4ae-d9d4002ba882";
const CARD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

type Row = Record<string, unknown> & { id: string; board: string; quantity: number; card_id: string | null };

const state = vi.hoisted(() => ({
  client: null as unknown,
  deck: null as null | Record<string, unknown>,
  rows: [] as Array<Record<string, unknown>>,
  /** Cards the "database" reads as dungeons (0221's route reads the card). */
  dungeonCards: new Set<string>(),
  /** A write's error by the patch's JSON (the database's refusal). */
  refuse: new Map<string, string>(),
  revalidations: [] as string[],
  rpc: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  commit: vi.fn(),
  membership: vi.fn(),
}));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), isAdminConfigured: () => false }));
vi.mock("@/lib/analytics/funnel-server", () => ({ recordFunnelEvent: vi.fn() }));
vi.mock("@/lib/profile/username", () => ({ revalidateProfilePage: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/decks/revalidate", () => ({
  revalidateDeckEntryChange: async (_supabase: unknown, _owner: string, slug: string) => {
    state.revalidations.push(slug);
  },
}));
vi.mock("@/lib/decks/import-commit", () => ({ commitImportLines: state.commit }));
vi.mock("@/lib/decks/membership-actions", () => ({ changeDeckMembershipAction: state.membership }));

import {
  restoreDeckEntriesAction,
  setDeckCoverPicksAction,
  updateDeckCardAction,
  updateDeckEntriesAction,
} from "@/lib/decks/card-actions";
import {
  DUNGEON_BOARD_ONLY_MESSAGE,
  DUNGEON_NOT_IN_DECKS_MESSAGE,
  dungeonEntriesKeptMessage,
} from "@/lib/decks/deck-dungeons";

const inArg = (calls: ChainCall[], column: string) =>
  (calls.find((c) => c.method === "in" && c.args[0] === column)?.args[1] ?? []) as string[];
const eqArg = (calls: ChainCall[], column: string) => calls.find((c) => c.method === "eq" && c.args[0] === column)?.args[1];

/** 0221's route trigger on an UPDATE, as the stub plays it. */
function route(row: Row, patch: Record<string, unknown>): Row | { error: string } {
  const next = { ...row, ...patch } as Row;
  if ("card_id" in patch) {
    const dungeon = next.card_id ? state.dungeonCards.has(next.card_id) : null;
    if (dungeon === true) next.board = "dungeon";
    else if (dungeon === false && next.board === "dungeon") next.board = "main";
  } else if ("board" in patch && (row.board === "dungeon") !== (next.board === "dungeon")) {
    return { error: "dungeon_board_only: a dungeon stays with the deck's dungeons, and only a dungeon goes there" };
  }
  if (next.board === "dungeon") {
    next.quantity = 1;
    next.featured_rank = null;
  }
  return next;
}

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "decks") return { data: state.deck, error: null };
    if (table !== "deck_cards") return { data: null, error: null };
    const ids = inArg(calls, "id");
    const one = eqArg(calls, "id") as string | undefined;
    const hit = state.rows.filter((row) => (ids.length ? ids.includes(row.id as string) : one ? row.id === one : true)) as Row[];
    if (called(calls, "update")) {
      const patch = payloadOf(calls, "update") as Record<string, unknown>;
      const refused = state.refuse.get(JSON.stringify(patch));
      if (refused) return { data: null, error: { message: refused } };
      const out: Row[] = [];
      for (const row of hit) {
        const next = route(row, patch);
        if ("error" in next) return { data: null, error: { message: String(next.error) } };
        Object.assign(row, next);
        out.push(row);
      }
      return { data: called(calls, "maybeSingle") ? (out[0] ?? null) : out, error: null };
    }
    if (called(calls, "maybeSingle")) {
      // getOwnedEntry's read: the entry with its deck.
      const row = hit[0];
      return { data: row ? { ...row, decks: { owner_id: USER, slug: "ness" } } : null, error: null };
    }
    return { data: hit, error: null, count: hit.length };
  });
  stub.rpc.mockImplementation((async (fn: string, args: Record<string, unknown>) => {
    state.rpc.push({ fn, args });
    return { data: (args.p_entry_ids as string[] | undefined)?.length ?? 0, error: null };
  }) as never);
  state.client = stub.client;
  return stub;
}

const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(n),
  deck_id: DECK,
  name: `Card ${n}`,
  board: "main",
  quantity: 1,
  scryfall_id: null,
  card_id: null,
  source: "import",
  position: n,
  featured_rank: null,
  ...over,
});
const writesOf = (stub: ReturnType<typeof db>) =>
  stub
    .forTable("deck_cards")
    .filter((e) => called(e.calls, "update"))
    .map((e) => [payloadOf(e.calls, "update"), inArg(e.calls, "id").length ? inArg(e.calls, "id") : [eqArg(e.calls, "id")]]);

beforeEach(() => {
  state.deck = { id: DECK, slug: "ness", title: "Ness", owner_id: USER };
  state.rows = [];
  state.dungeonCards = new Set();
  state.refuse = new Map();
  state.revalidations = [];
  state.rpc = [];
  state.commit.mockReset();
  state.membership.mockReset();
});

describe("updateDeckEntriesAction — the deck's dungeons left out before the write (F3)", () => {
  it("a selection's move: the dungeon is named and kept, every other line moves", async () => {
    state.rows = [row(1, { name: "Tomb of Annihilation", board: "dungeon" }), row(2), row(3, { quantity: 2 })];
    const stub = db();
    const result = await updateDeckEntriesAction({
      deckId: DECK,
      updates: [
        { id: id(1), board: "side" },
        { id: id(2), board: "side" },
        { id: id(3), quantity: 4 },
      ],
    });
    expect(result).toEqual({
      ok: true,
      entries: [
        expect.objectContaining({ id: id(2), board: "side" }),
        expect.objectContaining({ id: id(3), quantity: 4 }),
      ],
      kept: [{ id: id(1), name: "Tomb of Annihilation" }],
      note: dungeonEntriesKeptMessage(["Tomb of Annihilation"]),
    });
    // The dungeon is in no statement: the others are never failed by it.
    expect(writesOf(stub)).toEqual([
      [{ board: "side" }, [id(2)]],
      [{ quantity: 4 }, [id(3)]],
    ]);
    expect(state.revalidations).toEqual(["ness"]);
  });

  it("only dungeons asked: refused in words, nothing written", async () => {
    state.rows = [row(1, { name: "Tomb of Annihilation", board: "dungeon" })];
    const stub = db();
    expect(await updateDeckEntriesAction({ deckId: DECK, updates: [{ id: id(1), quantity: 3 }] })).toEqual({
      ok: false,
      error: dungeonEntriesKeptMessage(["Tomb of Annihilation"]),
    });
    expect(writesOf(stub)).toEqual([]);
    expect(state.revalidations).toEqual([]);
  });

  it("a line that crossed meanwhile fails ITS statement only — the groups after it still go", async () => {
    // The page still reads it on the mainboard; the database has it with
    // the dungeons (its card became one): the stub reads it as main and the
    // write refuses. A later group is written all the same.
    state.rows = [row(1), row(2)];
    state.refuse.set(JSON.stringify({ board: "side" }), "dungeon_board_only: a dungeon stays with the deck's dungeons");
    const stub = db();
    const result = await updateDeckEntriesAction({
      deckId: DECK,
      updates: [
        { id: id(1), board: "side" },
        { id: id(2), quantity: 3 },
      ],
    });
    expect(result).toMatchObject({ ok: true, entries: [expect.objectContaining({ id: id(2), quantity: 3 })], note: DUNGEON_BOARD_ONLY_MESSAGE });
    expect(writesOf(stub).map(([patch]) => patch)).toEqual([{ board: "side" }, { quantity: 3 }]);
  });

  it("a client never asks for the dungeons' board (F5): refused before any read or write", async () => {
    state.rows = [row(1)];
    const stub = db();
    expect((await updateDeckEntriesAction({ deckId: DECK, updates: [{ id: id(1), board: "dungeon" }] })).ok).toBe(false);
    expect(stub.forTable("deck_cards")).toEqual([]);
  });
});

describe("updateDeckCardAction — one dungeon's line (F5)", () => {
  it("a count or a board edit is refused in words, never answered ok while 1 is written", async () => {
    state.rows = [row(1, { name: "Tomb of Annihilation", board: "dungeon" })];
    const stub = db();
    expect(await updateDeckCardAction(id(1), { quantity: 3 })).toEqual({
      ok: false,
      error: dungeonEntriesKeptMessage(["Tomb of Annihilation"]),
    });
    expect(await updateDeckCardAction(id(1), { board: "side" })).toMatchObject({ ok: false });
    expect(writesOf(stub)).toEqual([]);
  });

  it("the dungeons' board is not the client's to ask for", async () => {
    state.rows = [row(1)];
    const stub = db();
    expect((await updateDeckCardAction(id(1), { board: "dungeon" })).ok).toBe(false);
    expect(writesOf(stub)).toEqual([]);
  });

  it("0220's refusal (a database 0221 hasn't reached) reads in words (F8)", async () => {
    state.rows = [row(1)];
    state.refuse.set(JSON.stringify({ quantity: 2 }), "dungeon_not_in_decks: a dungeon can't be added to a deck yet");
    db();
    expect(await updateDeckCardAction(id(1), { quantity: 2 })).toEqual({ ok: false, error: DUNGEON_NOT_IN_DECKS_MESSAGE });
  });
});

describe("setDeckCoverPicksAction — never a dungeon (F5)", () => {
  it("a dungeon among the picks is left out before the write: the others keep their ranks, no gap", async () => {
    state.rows = [row(1), row(2, { board: "dungeon" }), row(3)];
    db();
    expect(await setDeckCoverPicksAction(DECK, [id(1), id(2), id(3)])).toEqual({ ok: true, picks: 2 });
    expect(state.rpc).toEqual([{ fn: "set_deck_featured_entries", args: { p_deck_id: DECK, p_entry_ids: [id(1), id(3)] } }]);
  });
});

describe("restoreDeckEntriesAction — a dungeons' line whose printing is no dungeon (F4)", () => {
  const removed = {
    id: id(9),
    board: "dungeon",
    quantity: 1,
    name: "Clockwork Golem",
    cardId: CARD,
    scryfallId: SF_GOLEM,
    source: "import",
  };
  /** The commit: one new row per line, on the board importBoardOf gives a
   *  printing that is no dungeon (the board asked, the mainboard for the
   *  dungeons'). */
  const commitWrites = () =>
    state.commit.mockImplementation(async ({ lines }: { lines: Array<{ board: string; name: string; quantity: number; resolved: { scryfall_id: string } | null }> }) => {
      for (const [i, line] of lines.entries()) {
        state.rows.push(
          row(100 + i, { name: line.name, board: line.board === "dungeon" ? "main" : line.board, quantity: line.quantity, scryfall_id: line.resolved?.scryfall_id ?? null }),
        );
      }
      return { ok: true, added: lines.length, merged: 0, placeholders: 0 };
    });

  it("found where the commit routed it, its card linked FIRST — and so back with the dungeons, no stray row", async () => {
    state.dungeonCards.add(CARD);
    commitWrites();
    const stub = db();
    const result = await restoreDeckEntriesAction({ deckId: DECK, entries: [removed] });
    expect(result).toEqual({ ok: true, restored: [{ from: id(9), to: id(100) }] });
    expect(state.rows).toEqual([expect.objectContaining({ id: id(100), board: "dungeon", card_id: CARD, quantity: 1 })]);
    // The card first (the database routes the line), then nothing to move.
    expect(writesOf(stub)).toEqual([[{ card_id: CARD }, [id(100)]]]);
  });

  it("its card no longer a dungeon: back on the mainboard, and the note says why in the dungeons' words", async () => {
    // Not a dungeon any more (the card stopped being one): linked, it stays
    // on the mainboard, and the move onto the dungeons is refused.
    commitWrites();
    db();
    const result = await restoreDeckEntriesAction({ deckId: DECK, entries: [removed] });
    expect(result).toEqual({
      ok: true,
      restored: [{ from: id(9), to: id(100), note: "Clockwork Golem came back on the Mainboard: it is no longer a dungeon." }],
    });
    expect(state.rows).toEqual([expect.objectContaining({ id: id(100), board: "main", card_id: CARD })]);
  });

  it("a card-brought line whose card became a dungeon since: back with the dungeons, said so (nit 5)", async () => {
    state.dungeonCards.add(CARD);
    state.rows = [];
    state.membership.mockImplementation(async () => {
      state.rows.push(row(200, { name: "Clockwork Golem", board: "dungeon", card_id: CARD, source: "link" }));
      return { ok: true, results: [{ cardId: CARD, status: "added" }], entries: [{ cardId: CARD, entryId: id(200), board: "dungeon", quantity: 1 }] };
    });
    db();
    const result = await restoreDeckEntriesAction({
      deckId: DECK,
      entries: [{ id: id(9), board: "side", quantity: 1, name: "Clockwork Golem", cardId: CARD, scryfallId: null, source: "link" }],
    });
    expect(result).toEqual({
      ok: true,
      restored: [{ from: id(9), to: id(200), note: "Clockwork Golem came back with the deck's dungeons: it is a dungeon now." }],
    });
  });
});

describe("addCustomCardEntryToDeck — a new card's deck (F8)", () => {
  it("0220's refusal on a database 0221 hasn't reached: in words, never the database's", async () => {
    const { addCustomCardEntryToDeck } = await import("@/lib/decks/membership");
    const stub = db();
    stub.rpc.mockImplementation(async () => ({ data: null, error: { message: "dungeon_not_in_decks: a dungeon can't be added to a deck yet" } }));
    const answer = await addCustomCardEntryToDeck(state.client as never, USER, DECK, CARD, "The Vault");
    expect(answer).toEqual({ ok: false, error: DUNGEON_NOT_IN_DECKS_MESSAGE });
  });
});
