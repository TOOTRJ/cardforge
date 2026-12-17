import { describe, expect, it } from "vitest";
import {
  DUNGEON_BOARD_ONLY_MESSAGE,
  dungeonAlreadyMessage,
  dungeonLinkError,
  entryDungeonFacts,
  isDungeonBoardOnlyError,
  isDungeonCard,
  isDungeonEntry,
  routedBoard,
} from "@/lib/decks/deck-dungeons";
import { importBoardOf, planImportEntries, type ImportCommitLine } from "@/lib/decks/import-plan";
import { parseDecklist } from "@/lib/decks/parse-decklist";
import { movePatches, moveTargets, stepPatches } from "@/lib/decks/entry-ops";
import { deckRowsOf, deckStatusCountsOf, groupDeckRows, nextUnchangedImport, type ViewItem } from "@/lib/decks/deck-view";
import { collectDeckTokens, realTokenSourceIds, type TokenSourceItem } from "@/lib/decks/deck-tokens";
import { restoreStagingKeys, stageRestoreLines } from "@/lib/decks/entry-batch";
import { inDeckCountForCard, inDeckLabel } from "@/lib/decks/add-search";
import { DECK_BOARD_LABELS, PLACEABLE_BOARD_VALUES, type DeckBoard } from "@/types/deck";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5 (owner decision Q9): a dungeon JOINS a deck and is LISTED —
// with the deck's dungeons (board `dungeon`, "Dungeons") and beside its
// tokens — never COUNTED (CR 309.2). The database routes the board (0221);
// these are the app's mirrors of that rule, one per surface.
// ---------------------------------------------------------------------------

describe("the rule's mirror (lib/decks/deck-dungeons.ts)", () => {
  it("what an entry IS: its card decides, else its printing's type line, else unknown", () => {
    expect(entryDungeonFacts({ card: { card_type: "dungeon" } })).toBe(true);
    expect(entryDungeonFacts({ card: { card_type: "creature" }, typeLine: "Dungeon" })).toBe(false);
    expect(entryDungeonFacts({ typeLine: "Dungeon — Undercity // Card" })).toBe(true);
    expect(entryDungeonFacts({ typeLine: "Instant" })).toBe(false);
    expect(entryDungeonFacts({ typeLine: "  " })).toBeNull();
    expect(entryDungeonFacts({})).toBeNull();
    // A card id with no card read (a deleted card's line): unknown.
    expect(entryDungeonFacts({ cardId: "c1", typeLine: "Instant" })).toBeNull();
    expect(isDungeonCard({ card_type: "dungeon" })).toBe(true);
    expect(isDungeonCard(null)).toBe(false);
  });

  it("the board a write lands on: a dungeon onto the dungeons, a known other card off them, unknown as asked", () => {
    for (const asked of ["main", "side", "maybe", "commander", "companion", "dungeon"] as const) {
      expect(routedBoard(asked, true)).toBe("dungeon");
      expect(routedBoard(asked, null)).toBe(asked);
    }
    expect(routedBoard("dungeon", false)).toBe("main");
    expect(routedBoard("side", false)).toBe("side");
  });

  it("a link never crosses the line; the database's refusal reads in words", () => {
    expect(dungeonLinkError({ board: "dungeon" }, { card_type: "dungeon" })).toBeNull();
    expect(dungeonLinkError({ board: "main" }, { card_type: "creature" })).toBeNull();
    expect(dungeonLinkError({ board: "main" }, { card_type: "dungeon" })).toMatch(/only stand in for one of the deck's dungeons/);
    expect(dungeonLinkError({ board: "dungeon" }, { card_type: "token" })).toMatch(/Only a dungeon/);
    expect(isDungeonBoardOnlyError({ message: "dungeon_board_only: a dungeon stays with the deck's dungeons" })).toBe(true);
    expect(isDungeonBoardOnlyError({ message: "deck_card_not_linkable" })).toBe(false);
    expect(isDungeonBoardOnlyError(null)).toBe(false);
    expect(DUNGEON_BOARD_ONLY_MESSAGE).not.toMatch(/dungeon_board_only/);
    expect(dungeonAlreadyMessage("Tomb of Annihilation")).toBe("Tomb of Annihilation is already with the deck's dungeons.");
    expect(isDungeonEntry({ board: "dungeon" })).toBe(true);
    expect(DECK_BOARD_LABELS.dungeon).toBe("Dungeons");
  });
});

describe("a decklist import", () => {
  const line = (over: Partial<ImportCommitLine> = {}): ImportCommitLine => ({
    board: "main",
    quantity: 1,
    name: "Lost Mine of Phandelver",
    resolved: {
      scryfall_id: "00000000-0000-4000-8000-0000000000d1",
      name: "Lost Mine of Phandelver",
      set_code: "tafr",
      collector_number: "20",
      type_line: "Dungeon",
      mana_cost: null,
      mana_value: 0,
      color_identity: [],
      rarity: "common",
      image_url: null,
    },
    ...over,
  });

  it("reads a Dungeons section and an Archidekt [Dungeon] category", () => {
    const plain = parseDecklist("4 Lightning Bolt\n\nDungeons\n1 Lost Mine of Phandelver");
    expect(plain.entries.map((e) => [e.name, e.board])).toEqual([
      ["Lightning Bolt", "main"],
      ["Lost Mine of Phandelver", "dungeon"],
    ]);
    const archidekt = parseDecklist("1x Tomb of Annihilation (tafr) 21 [Dungeon]");
    expect(archidekt.entries[0]?.board).toBe("dungeon");
  });

  it("routes each line by what it IS, before the merge — one copy, however many lines name it", () => {
    expect(importBoardOf(line({ board: "side" }))).toBe("dungeon");
    const bolt = line({ board: "dungeon", name: "Lightning Bolt", resolved: { ...line().resolved!, name: "Lightning Bolt", type_line: "Instant" } });
    expect(importBoardOf(bolt)).toBe("main");
    expect(importBoardOf(line({ board: "dungeon", resolved: null }))).toBe("dungeon");
    const plan = planImportEntries([line({ quantity: 3 }), line({ board: "dungeon", quantity: 2 }), { ...bolt, quantity: 4 }]);
    expect(plan.entries.map((e) => [e.name, e.board, e.quantity])).toEqual([
      ["Lost Mine of Phandelver", "dungeon", 1],
      ["Lightning Bolt", "main", 4],
    ]);
  });
});

describe("the owner's edits never move a dungeon, nor step it", () => {
  const item = (id: string, quantity: number, board: DeckBoard) => ({ entry: { id, quantity, board }, card: null, cardOwner: null });
  const rows = [item("d", 1, "dungeon"), item("a", 2, "main")];

  it("no copies stepped, no Move to, and nothing moves onto the dungeons", () => {
    expect(stepPatches(rows, ["d", "a"], 1)).toEqual([{ id: "a", quantity: 3 }]);
    expect(movePatches(rows, ["d", "a"], "side")).toEqual([{ id: "a", board: "side" }]);
    expect(movePatches(rows, ["a"], "dungeon")).toEqual([]);
    expect(moveTargets(true)).not.toContain("dungeon");
    expect(PLACEABLE_BOARD_VALUES).not.toContain("dungeon");
  });

  it("an undo stages a dungeon's line on the dungeons alone — and waits while the dungeons hold it", () => {
    const removed = { id: "d", board: "dungeon" as const, quantity: 1, name: "Tomb of Annihilation", cardId: null, scryfallId: "sf-tomb", source: "import" };
    const free = stageRestoreLines([removed], new Set());
    expect(free.staged.map((s) => s.stage)).toEqual(["dungeon"]);
    const keyTaken = stageRestoreLines([removed], new Set(restoreStagingKeys(removed, "dungeon")));
    expect(keyTaken.staged).toEqual([]);
    expect(keyTaken.waiting).toEqual([removed]);
  });
});

describe("the card area lists the dungeons apart, counted nowhere", () => {
  let seq = 0;
  const viewItem = (over: Partial<ViewItem["entry"]> = {}): ViewItem => {
    seq += 1;
    return {
      entry: {
        id: `e-${seq}`,
        board: "main",
        quantity: 1,
        name: `Card ${seq}`,
        position: seq,
        created_at: "2026-12-16T00:00:00Z",
        card_id: null,
        scryfall_id: `sf-${seq}`,
        source: "import",
        type_line: "Creature — Elf",
        mana_cost: "{G}",
        mana_value: 1,
        color_identity: ["G"],
        rarity: "common",
        ...over,
      },
      card: null,
    };
  };
  const rows = deckRowsOf(
    [
      viewItem({ quantity: 4 }),
      viewItem({ board: "maybe", quantity: 2 }),
      viewItem({ board: "dungeon", name: "Tomb of Annihilation", type_line: "Dungeon", mana_cost: null, mana_value: 0, color_identity: [] }),
    ],
    true,
  );

  it("a Dungeons group last, in every grouping", () => {
    for (const group of ["board", "type", "none"] as const) {
      const groups = groupDeckRows(rows, group, "name");
      expect(groups.at(-1)).toMatchObject({ key: "dungeon", label: "Dungeons", count: 1 });
    }
  });

  it("never in the status counts, nor offered as the next card to edit", () => {
    expect(deckStatusCountsOf(rows).all).toBe(4);
    const onlyDungeon = deckRowsOf([viewItem({ board: "dungeon", type_line: "Dungeon" })], true);
    expect(nextUnchangedImport(groupDeckRows(onlyDungeon, "board", "name"))).toBeNull();
  });

  it("the add box names a card with the dungeons apart from the deck", () => {
    const count = inDeckCountForCard([{ board: "dungeon", quantity: 1, card_id: "c1", name: "The Vault", scryfall_id: null }], "c1");
    expect(count).toEqual({ deck: 0, maybe: 0, dungeons: 1 });
    expect(inDeckLabel(count)).toBe("With the dungeons");
  });
});

describe("Tokens & emblems lists the deck's dungeons", () => {
  const listed = (over: Partial<TokenSourceItem["entry"]> = {}, card: TokenSourceItem["card"] = null): TokenSourceItem => ({
    entry: { board: "dungeon", name: "Tomb of Annihilation", scryfall_id: "aaaaaaaa-0000-4000-8000-000000000001", quantity: 1, type_line: "Dungeon", ...over },
    card,
  });

  it("a real dungeon: in the deck, its Scryfall picture, never counted — and merged with the one a card ventures into", () => {
    const acererak = {
      entry: { board: "main", name: "Acererak the Archlich", scryfall_id: "bbbbbbbb-0000-4000-8000-000000000002", quantity: 1 },
      card: null,
    };
    const parts = {
      "bbbbbbbb-0000-4000-8000-000000000002": [
        { id: "aaaaaaaa-0000-4000-8000-000000000001", name: "Tomb of Annihilation", typeLine: "Dungeon", kind: "helper" as const },
      ],
    };
    const tokens = collectDeckTokens([listed(), acererak], parts);
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({
      kind: "dungeon",
      name: "Tomb of Annihilation",
      inDeck: true,
      makers: ["Acererak the Archlich"],
      imageUrl: expect.stringContaining("aaaaaaaa-0000-4000-8000-000000000001"),
    });
    expect(realTokenSourceIds([listed(), acererak])).toContain("bbbbbbbb-0000-4000-8000-000000000002");
  });

  it("a PipGlyph dungeon: the page's picture and link, after tokens and emblems", () => {
    const own = listed({ name: "The Drowned Archive", scryfall_id: null }, { title: "The Drowned Archive", rules_text: "Gate — Scry 1. (Leads to: Vault)\nVault — Create a Treasure token." });
    const tokens = collectDeckTokens([own], {}, () => ({ imageUrl: "/render-cdn/x.thumb.webp", href: "/card/dev_artist/the-drowned-archive" }));
    expect(tokens.map((t) => [t.kind, t.name])).toEqual([
      ["token", "Treasure"],
      ["dungeon", "The Drowned Archive"],
    ]);
    expect(tokens[1]).toMatchObject({ inDeck: true, imageUrl: "/render-cdn/x.thumb.webp", href: "/card/dev_artist/the-drowned-archive", makers: [] });
  });

  it("a dungeon on the maybeboard is neither listed nor making anything", () => {
    expect(collectDeckTokens([listed({ board: "maybe" })], {})).toEqual([]);
  });
});
