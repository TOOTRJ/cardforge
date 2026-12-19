import { describe, expect, it } from "vitest";
import {
  DUNGEON_BOARD_ONLY_MESSAGE,
  DUNGEON_ENTRY_NOTE,
  DUNGEON_IN_DECK_MESSAGE,
  DUNGEON_NOT_IN_DECKS_MESSAGE,
  dungeonAlreadyMessage,
  dungeonDeckMovesMessage,
  dungeonDeckWriteError,
  dungeonEntriesKeptMessage,
  dungeonIdsAmong,
  isDungeonInOthersDecksError,
  dungeonInOthersDecksMessage,
  dungeonLinkError,
  dungeonRestoreBoardNote,
  dungeonsLeftAloneNote,
  dungeonsLeftOutLine,
  entryDungeonFacts,
  isDungeonBoardOnlyError,
  isDungeonCard,
  isDungeonEntry,
  isDungeonNotInDecksError,
  routedBoard,
} from "@/lib/decks/deck-dungeons";
import { DUNGEON_CUSTOMIZE_SKIP, DUNGEON_CUSTOMIZE_UNPUBLISHED, dungeonCustomizeRefusal, importLandsAsDungeon } from "@/lib/decks/dungeon-customize";
import { entryCustomizable, entryEditTarget } from "@/lib/decks/return-to";
import lostMine from "./fixtures/lost-mine-of-phandelver.scryfall.json";
import { importBoardOf, planImportEntries, type ImportCommitLine } from "@/lib/decks/import-plan";
import { parseDecklist } from "@/lib/decks/parse-decklist";
import { movePatches, moveTargets, stepPatches } from "@/lib/decks/entry-ops";
import { deckRowsOf, deckStatusCountsOf, groupDeckRows, nextUnchangedImport, type ViewItem } from "@/lib/decks/deck-view";
import { collectDeckTokens, realTokenSourceIds, tokenPartsOf, type ScryfallPart, type TokenSourceItem } from "@/lib/decks/deck-tokens";
import { newRowOfStagedLine, restoreStagingKeys, stagedLineKeys, stageRestoreLines } from "@/lib/decks/entry-batch";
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
    expect(entryDungeonFacts({ scryfallId: "sf-1", typeLine: "Dungeon — Undercity // Card" })).toBe(true);
    expect(entryDungeonFacts({ scryfallId: "sf-1", typeLine: "Instant" })).toBe(false);
    expect(entryDungeonFacts({ scryfallId: "sf-1", typeLine: "  " })).toBeNull();
    expect(entryDungeonFacts({})).toBeNull();
    // Fix round 1 (F2, 0221's route trigger): a type line with NO printing
    // is a card-brought entry's copy of its card's line as it was added —
    // never read (the card that became a dungeon later never updated it).
    expect(entryDungeonFacts({ typeLine: "Dungeon" })).toBeNull();
    expect(entryDungeonFacts({ typeLine: "Creature — Golem" })).toBeNull();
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

  it("a selection's move or step says which dungeons it left alone (the row menu's words)", () => {
    const named = [
      { entry: { id: "d", board: "dungeon" }, name: "Tomb of Annihilation" },
      { entry: { id: "e", board: "dungeon" }, name: "Lost Mine" },
      { entry: { id: "a", board: "main" }, name: "Bolt" },
    ];
    expect(dungeonIdsAmong(named, ["d", "a"])).toEqual(["d"]);
    expect(dungeonIdsAmong(named, ["a"])).toEqual([]);
    expect(dungeonsLeftAloneNote([])).toBeNull();
    expect(dungeonsLeftAloneNote(["Tomb of Annihilation"])).toBe(`Tomb of Annihilation: ${DUNGEON_ENTRY_NOTE}`);
    expect(dungeonsLeftAloneNote(["Tomb of Annihilation", "Lost Mine"])).toBe(`Tomb of Annihilation and Lost Mine: ${DUNGEON_ENTRY_NOTE}`);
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

// Fix round 1 (F4): a line of the dungeons whose PRINTING is no dungeon —
// its card became one after the line was linked. The commit routes a line by
// its printing (importBoardOf: onto the mainboard), so the restore must find
// its row there, link the card first (the database then routes the line to
// the dungeons), and only then move what is left.
describe("an undo of a dungeons' line whose printing is no dungeon", () => {
  const removed = {
    id: "e-golem",
    board: "dungeon" as const,
    quantity: 1,
    name: "Clockwork Golem",
    cardId: "c-golem",
    scryfallId: "sf-golem",
    source: "import",
  };
  const fresh = (board: string, over: Record<string, unknown> = {}) => ({
    id: "new-row",
    board,
    quantity: 1,
    name: "Clockwork Golem",
    scryfall_id: "sf-golem",
    card_id: null,
    ...over,
  });

  it("is staged where both boards it may land on are free, and found on the mainboard the commit routes it to", () => {
    const { staged, waiting } = stageRestoreLines([removed], new Set());
    expect(waiting).toEqual([]);
    expect(staged.map((line) => line.stage)).toEqual(["dungeon"]);
    expect(stagedLineKeys(staged[0]!).sort()).toEqual(
      [...restoreStagingKeys(removed, "dungeon"), ...restoreStagingKeys(removed, "main")].sort(),
    );
    // The commit asked "dungeon" for a printing that is no dungeon: main.
    expect(importBoardOf({ board: "dungeon", quantity: 1, name: removed.name, resolved: { scryfall_id: "sf-golem", type_line: "Artifact Creature — Golem" } } as ImportCommitLine)).toBe("main");
    expect(newRowOfStagedLine(staged[0]!, [fresh("main")], new Set())?.id).toBe("new-row");
    expect(newRowOfStagedLine(staged[0]!, [fresh("dungeon")], new Set())?.id).toBe("new-row");
    // Never a board it can't land on.
    expect(newRowOfStagedLine(staged[0]!, [fresh("side")], new Set())).toBeNull();
  });

  it("with the mainboard's key taken, goes to another free board — never onto a row the deck holds", () => {
    const { staged } = stageRestoreLines([removed], new Set(restoreStagingKeys(removed, "main")));
    expect(staged.map((line) => line.stage)).toEqual(["maybe"]);
    expect(newRowOfStagedLine(staged[0]!, [fresh("maybe")], new Set())?.id).toBe("new-row");
    // A row another line of the round claimed is never taken for it.
    expect(newRowOfStagedLine(staged[0]!, [fresh("maybe")], new Set(["new-row"]))).toBeNull();
  });

  it("an ordinary line still stages where it was", () => {
    const side = { ...removed, board: "side" as const };
    expect(stagedLineKeys(stageRestoreLines([side], new Set()).staged[0]!)).toEqual(restoreStagingKeys(side, "side"));
  });
});

describe("the dungeons' words (fix round 1)", () => {
  it("a card crossing the line while other people's decks hold it (F1) — never how many (fix round 2, owner 2026-12-19)", () => {
    expect(isDungeonInOthersDecksError({ message: "dungeon_in_others_decks — this card is in other people's decks" })).toBe(true);
    // (A database still on round 1's message reads the same.)
    expect(isDungeonInOthersDecksError({ message: "dungeon_in_others_decks: 3 — this card is in other people's decks" })).toBe(true);
    expect(isDungeonInOthersDecksError({ message: "dungeon_board_only: …" })).toBe(false);
    expect(isDungeonInOthersDecksError({ message: "dungeon_not_in_decks: a card in a deck can't become a dungeon yet" })).toBe(false);
    expect(isDungeonInOthersDecksError(null)).toBe(false);
    expect(dungeonInOthersDecksMessage(true)).toBe("This card is in other people's decks, so it can't become a dungeon.");
    expect(dungeonInOthersDecksMessage(false)).toBe("This card is in other people's decks, so it can't stop being a dungeon.");
  });

  it("the maker's own decks that moved (F1)", () => {
    expect(dungeonDeckMovesMessage({ direction: "in", decks: [] })).toBeNull();
    expect(dungeonDeckMovesMessage({ direction: "in", decks: [{ title: "Goblins", slug: "goblins" }] })).toBe(
      "Now a dungeon: it moved to the dungeons of “Goblins” — listed once, never counted.",
    );
    const many = ["A", "B", "C", "D", "E"].map((title) => ({ title, slug: title.toLowerCase() }));
    expect(dungeonDeckMovesMessage({ direction: "out", decks: many })).toMatch(/main deck of “A”, “B” and 3 more decks/);
    expect(dungeonDeckMovesMessage({ direction: "out", decks: null })).toMatch(/main deck of your decks \(a dungeon has no other board to go back to\)/);
  });

  it("0220's refusal, on a database 0221 hasn't reached (F8)", () => {
    const error = { message: "dungeon_not_in_decks: a dungeon can't be added to a deck yet" };
    expect(isDungeonNotInDecksError(error)).toBe(true);
    expect(dungeonDeckWriteError(error)).toBe(DUNGEON_NOT_IN_DECKS_MESSAGE);
    expect(dungeonDeckWriteError({ message: "dungeon_board_only: x" })).toBe(DUNGEON_BOARD_ONLY_MESSAGE);
    expect(dungeonDeckWriteError({ message: "deck_entry_limit" })).toBeNull();
    for (const words of [DUNGEON_NOT_IN_DECKS_MESSAGE, DUNGEON_IN_DECK_MESSAGE]) expect(words).not.toMatch(/dungeon_not_in_decks/);
  });

  it("lines kept as they are, and a restore across the line (F3 / F4 / F5)", () => {
    expect(dungeonEntriesKeptMessage(["Tomb of Annihilation"])).toBe(
      "Tomb of Annihilation is with the deck's dungeons: one copy each, never moved, never counted — left as it is.",
    );
    expect(dungeonEntriesKeptMessage(["A", "B"])).toMatch(/^A and B are with the deck's dungeons: .* left as they are\.$/);
    expect(dungeonRestoreBoardNote("Old Map", "dungeon", "Main deck")).toBe("Old Map came back on the Main deck: it is no longer a dungeon.");
    expect(dungeonRestoreBoardNote("Clockwork Golem", "side", "Dungeons")).toBe("Clockwork Golem came back with the deck's dungeons: it is a dungeon now.");
  });

  it("the play exports' line, one or many (nit 4)", () => {
    expect(dungeonsLeftOutLine(1)).toBe("1 dungeon stays out of this export.");
    expect(dungeonsLeftOutLine(2)).toBe("2 dungeons stay out of this export.");
    expect(dungeonsLeftOutLine(12)).toBe("12 dungeons stay out of this export.");
  });
});

// Fix round 1 (SF2) / round 2: Customize on a line of the deck's dungeons
// only once the creator can SAVE the dungeon that would take its place — the
// dungeon frame published in any stone (the verified list alone, no
// Scryfall) — and Bulk Customize only for a planned import that is a
// dungeon.
describe("Customize on one of the deck's dungeons", () => {
  const dungeonLine = (over: Record<string, unknown> = {}) => ({
    entry: { id: "e-tomb", board: "dungeon", scryfall_id: "sf-tomb", card_id: null, ...over },
    card: null,
  });

  it("Bulk Customize: the frame published, then a planned import that is a dungeon — anything else is skipped in words", () => {
    const published = new Set(["dungeon/c"]);
    expect(importLandsAsDungeon({ card_type: "dungeon" })).toBe(true);
    expect(importLandsAsDungeon({ card_type: "enchantment" })).toBe(false);
    expect(importLandsAsDungeon({})).toBe(false);
    expect(dungeonCustomizeRefusal("dungeon", { card_type: "dungeon" }, published)).toBeNull();
    expect(dungeonCustomizeRefusal("dungeon", { card_type: "enchantment" }, published)).toBe(DUNGEON_CUSTOMIZE_SKIP);
    expect(dungeonCustomizeRefusal("dungeon", {}, published)).toBe(DUNGEON_CUSTOMIZE_SKIP);
    // No stone published: every line of the dungeons, a dungeon import too.
    expect(dungeonCustomizeRefusal("dungeon", { card_type: "dungeon" }, new Set(["m15/c"]))).toBe(DUNGEON_CUSTOMIZE_UNPUBLISHED);
    // Any other board: as before.
    expect(dungeonCustomizeRefusal("main", { card_type: "enchantment" }, new Set())).toBeNull();
    expect(dungeonCustomizeRefusal(undefined, {}, new Set())).toBeNull();
  });

  it("the entry's Edit: offered only where the owner's page marked it (the frame published), else none", () => {
    // Not marked: no Customize, no "Make your own version".
    expect(entryCustomizable(dungeonLine())).toBe(false);
    expect(entryEditTarget(dungeonLine(), "ness")).toBeNull();
    expect(entryEditTarget(dungeonLine({ scryfall_id: null }), "ness")).toBeNull();
    // Marked by the page: Customize, as any printing.
    const marked = { ...dungeonLine(), dungeonCustomize: true as const };
    expect(entryCustomizable(marked)).toBe(true);
    expect(entryEditTarget(marked, "ness")?.label).toBe("Customize");
    // A mark never makes a line with no printing customizable.
    expect(entryCustomizable({ ...dungeonLine({ scryfall_id: null }), dungeonCustomize: true as const })).toBe(false);
    // A dungeon card of the owner's own: its editor, as ever.
    expect(entryEditTarget({ entry: { id: "e", board: "dungeon", scryfall_id: null, card_id: "c" }, card: { id: "c", slug: "vault" } }, "ness")?.label).toBe("Edit card");
    // Every other board: unchanged.
    expect(entryEditTarget({ entry: { id: "e", board: "main", scryfall_id: "sf", card_id: null }, card: null }, "ness")?.label).toBe("Customize");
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

  // Fix round 1 (SF1): Scryfall files Lost Mine of Phandelver's fellow
  // dungeons (Tomb of Annihilation, Dungeon of the Mad Mage) as its
  // "combo_piece"s — read as dungeons it ventures into, the list said
  // "Ventured into by Lost Mine of Phandelver". A dungeon's own helper and
  // dungeon parts are left out; its tokens kept. The real all_parts.
  it("a real dungeon ventures into nothing: its Goblin and Treasure listed, its fellow dungeons not (real all_parts)", () => {
    const scryfall = lostMine as unknown as { id: string; name: string; all_parts: ScryfallPart[] };
    const parts = { [scryfall.id]: tokenPartsOf(scryfall) };
    // What Scryfall's shape gives: the two tokens and the three dungeons
    // (Lost Mine itself is left out by its id).
    expect(parts[scryfall.id]!.map((part) => [part.kind, part.name])).toEqual([
      ["helper", "Dungeon of the Mad Mage"],
      ["token", "Treasure"],
      ["token", "Goblin"],
      ["helper", "Tomb of Annihilation"],
    ]);
    const tokens = collectDeckTokens([listed({ name: scryfall.name, scryfall_id: scryfall.id })], parts);
    expect(tokens.map((t) => [t.kind, t.name, t.makers])).toEqual([
      ["token", "Goblin", [scryfall.name]],
      ["token", "Treasure", [scryfall.name]],
      ["dungeon", "Lost Mine of Phandelver", []],
    ]);
    // A printing whose type line says Dungeon reads the same off the
    // dungeons' board (any board a line of it could stand on).
    const onMain = collectDeckTokens([listed({ board: "side", name: scryfall.name, scryfall_id: scryfall.id })], parts);
    expect(onMain.map((t) => t.name)).toEqual(["Goblin", "Treasure"]);
    // A card that ventures still lists the dungeons it names.
    const acererakParts = { "bbbbbbbb-0000-4000-8000-000000000002": parts[scryfall.id]!.filter((part) => part.kind === "helper") };
    const ventured = collectDeckTokens(
      [{ entry: { board: "main", name: "Acererak the Archlich", scryfall_id: "bbbbbbbb-0000-4000-8000-000000000002", quantity: 1, type_line: "Legendary Creature — Zombie Wizard" }, card: null }],
      acererakParts,
    );
    expect(ventured.map((t) => [t.kind, t.name])).toEqual([
      ["dungeon", "Dungeon of the Mad Mage"],
      ["dungeon", "Tomb of Annihilation"],
    ]);
  });

  // Fix round 1 (nit 2): a visitor reads two private dungeons as two
  // "Private card" lines — two dungeons, never one merged by the mask.
  it("two masked dungeons stay two lines (keyed by their entries)", () => {
    const masked = (entryId: string) => ({
      entry: { id: entryId, board: "dungeon", name: "Private card", scryfall_id: null, quantity: 1, type_line: null },
      card: null,
    });
    const tokens = collectDeckTokens([masked("e-1"), masked("e-2")], {});
    expect(tokens.map((t) => [t.kind, t.name, t.inDeck])).toEqual([
      ["dungeon", "Private card", true],
      ["dungeon", "Private card", true],
    ]);
    expect(new Set(tokens.map((t) => t.key)).size).toBe(2);
  });
});
