import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5, fix round 1 (SF2 / DB F9): Customize on a line of the
// deck's dungeons is offered only where the card it would start IS a dungeon
// — the printing's import, mapped and finalized (`importPatchOf`: the mapper
// + finalizeImportMatch, what the creator's import and Bulk Customize run).
// A card that is no dungeon could never take the line's place (0221 routes a
// line by its card), so the deck page hides the door and Bulk Customize
// skips the line in words before any charge.
//
// Read here against the REAL mapper, with Scryfall's own answer for Lost
// Mine of Phandelver. On main's mapper (before the dungeon import, TODO 4.86
// PR 3) a dungeon printing imports as "a card without a PipGlyph card type":
// no card type, so the line is skipped. The day the importer maps dungeons
// the same code offers it — the mocked "dungeon" state in
// bulk-customize-actions / -step and deck-dungeons.test.ts covers that side.
// ---------------------------------------------------------------------------

const m = vi.hoisted(() => ({
  collection: vi.fn(),
  verified: vi.fn(),
  /** Set to make the mapper's answer for a printing (else the real one). */
  patchOverride: null as null | ((id: string) => Record<string, unknown>),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ isAdminConfigured: () => false, createAdminClient: vi.fn() }));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: m.verified }));
vi.mock("@/lib/scryfall/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scryfall/client")>()),
  getScryfallSet: async () => null,
  getCardCollection: m.collection,
}));
vi.mock("@/lib/tools/bulk-customize/server", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tools/bulk-customize/server")>();
  return {
    ...real,
    importPatchOf: async (card: { id: string }, keys: ReadonlySet<string>) =>
      m.patchOverride ? m.patchOverride(card.id) : real.importPatchOf(card as never, keys),
  };
});

import { importPatchOf } from "@/lib/tools/bulk-customize/server";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { DUNGEON_CUSTOMIZE_SKIP, dungeonCustomizeRefusal, importLandsAsDungeon } from "@/lib/decks/dungeon-customize";
import { markDungeonCustomize } from "@/lib/decks/dungeon-customize-server";
import lostMine from "./fixtures/lost-mine-of-phandelver.scryfall.json";

beforeEach(() => {
  m.collection.mockReset().mockImplementation(async (ids: Array<{ id: string }>) => ({
    cards: ids.filter(({ id }) => id === lostMine.id).map(() => scryfallCardSchema.parse(lostMine)),
    notFound: [],
  }));
  m.verified.mockReset().mockResolvedValue([]);
  m.patchOverride = null;
});

describe("Customize on one of the deck's dungeons, against the real mapper", () => {
  it("Lost Mine of Phandelver imports as no dungeon on main's mapper: skipped in words, never offered", async () => {
    const card = scryfallCardSchema.parse(lostMine);
    const patch = await importPatchOf(card, new Set());
    expect(patch.card_type).toBeUndefined();
    expect(patch.frame_match?.status).toBe("unsupported");
    expect(importLandsAsDungeon(patch)).toBe(false);
    expect(dungeonCustomizeRefusal("dungeon", patch)).toBe(DUNGEON_CUSTOMIZE_SKIP);
    // The same printing on any other board is the plain import's business.
    expect(dungeonCustomizeRefusal("main", patch)).toBeNull();
  });
});

describe("the owner's deck page marks the lines Customize may start from", () => {
  const line = (over: Record<string, unknown> = {}) => ({
    entry: { id: "e-1", board: "dungeon", scryfall_id: lostMine.id, card_id: null as string | null, ...over },
    card: null,
  });

  it("main's mapper: a dungeon printing is not marked — the line offers no Customize", async () => {
    const items = [line()];
    expect(await markDungeonCustomize(items)).toEqual(items);
    expect(m.collection).toHaveBeenCalledTimes(1);
  });

  it("a mapper that imports it as a dungeon: marked", async () => {
    m.patchOverride = () => ({ card_type: "dungeon" });
    const [marked] = await markDungeonCustomize([line()]);
    expect(marked).toMatchObject({ dungeonCustomize: true });
  });

  it("asks nothing for a deck with no such line (another board, a card, no printing)", async () => {
    const items = [line({ board: "main" }), line({ card_id: "c-1" }), line({ scryfall_id: null })];
    expect(await markDungeonCustomize(items)).toEqual(items);
    expect(m.collection).not.toHaveBeenCalled();
    expect(m.verified).not.toHaveBeenCalled();
  });

  it("fails closed: an unanswered Scryfall or an unread frame list marks nothing", async () => {
    m.patchOverride = () => ({ card_type: "dungeon" });
    m.collection.mockResolvedValueOnce(null);
    expect(await markDungeonCustomize([line()])).toEqual([line()]);
    m.verified.mockRejectedValueOnce(new Error("frame_reviews unreadable"));
    expect(await markDungeonCustomize([line()])).toEqual([line()]);
  });
});
