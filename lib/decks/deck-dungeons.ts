import { DUNGEON_BOARD, type DeckBoard } from "@/types/deck";

// ---------------------------------------------------------------------------
// A deck's dungeons (TODO 4.86 PR 5, owner decision Q9; migration 0221).
//
// A dungeon is no part of a deck (CR 309.2: it starts outside the game). It
// may JOIN one — the deck lists the dungeons it ventures into beside its
// tokens, and in a "Dungeons" group after its maybeboard — and it is never
// COUNTED: not in the deck's size, its format check, curve, colours or cover.
// It is an entry on a board of its own, `dungeon`, ONE copy, never a cover
// pick.
//
// The DATABASE decides the board on every write (0221's
// route_deck_entry_dungeon): an entry whose card is a dungeon — or, with no
// card, whose printing's type line starts with "Dungeon" — goes onto
// `dungeon` whatever board was asked; a known non-dungeon asked onto it goes
// to the mainboard; a move of either across that line is refused
// (`dungeon_board_only`); a card that becomes (stops being) a dungeon moves
// its entries in every deck. This module is the app's mirror of that rule —
// the add box's and the import's board before they write, the editor's menus
// (a dungeon never moves; nothing moves onto the dungeons) — never a second
// rule: a change here is a change to 0221 (tests/unit/db/dungeons-in-decks-
// migration.test.ts reads both).
// ---------------------------------------------------------------------------

/** "Dungeon" as the first word of a type line — Scryfall's "Dungeon",
 *  "Dungeon — Undercity // Card" (0221: `^\s*dungeon\M`, any case). */
const DUNGEON_TYPE_LINE = /^\s*dungeon(?![\p{L}\p{N}_])/iu;

export function isDungeonTypeLine(typeLine: string | null | undefined): boolean {
  return typeof typeLine === "string" && DUNGEON_TYPE_LINE.test(typeLine);
}

/** A PipGlyph card that is a dungeon (cards.card_type, TODO 4.86). */
export function isDungeonCard(card: { card_type?: string | null } | null | undefined): boolean {
  return card?.card_type === "dungeon";
}

/** What an entry IS, as 0221 reads it: `true` a dungeon, `false` known not
 *  to be one, `null` unknown (a name-only line, a deleted card's entry).
 *  The linked card decides when there is one; else the printing's type
 *  line. */
export function entryDungeonFacts(input: {
  card?: { card_type?: string | null } | null;
  cardId?: string | null;
  typeLine?: string | null;
}): boolean | null {
  if (input.card) return isDungeonCard(input.card);
  if (input.cardId) return null;
  const typeLine = input.typeLine?.trim() ?? "";
  if (!typeLine) return null;
  return isDungeonTypeLine(typeLine);
}

/** The board an entry lands on when it is written onto `asked` — 0221's
 *  routing: a dungeon onto the dungeons, a known non-dungeon off them,
 *  unknown as asked. */
export function routedBoard(asked: DeckBoard, dungeon: boolean | null): DeckBoard {
  if (dungeon === true) return DUNGEON_BOARD;
  if (dungeon === false && asked === DUNGEON_BOARD) return "main";
  return asked;
}

/** An entry with the deck's dungeons. */
export function isDungeonEntry(entry: { board: string }): boolean {
  return entry.board === DUNGEON_BOARD;
}

/** Why a dungeon's row has no copies, no stepper and no "Move to". */
export const DUNGEON_ENTRY_NOTE = "A dungeon starts outside the game: it is listed with the deck, one copy, and never counted.";

/** A card added that is already with the deck's dungeons. */
export function dungeonAlreadyMessage(name: string): string {
  return `${name} is already with the deck's dungeons.`;
}

/** 0221's refusal of a move across the dungeons' line. */
export function isDungeonBoardOnlyError(error: { message?: string | null } | null | undefined): boolean {
  return Boolean(error?.message?.includes("dungeon_board_only"));
}

export const DUNGEON_BOARD_ONLY_MESSAGE = "A dungeon stays with the deck's dungeons, and only a dungeon goes there.";

/** A card linked to a deck line must be on the same side of the line: a
 *  dungeon stands in only for a line with the dungeons, and only a dungeon
 *  stands in for one — else the line would join or leave the deck's count
 *  behind its owner's back. Null when the link may go ahead. */
export function dungeonLinkError(
  entry: { board: string },
  card: { card_type?: string | null },
): string | null {
  const dungeonLine = isDungeonEntry(entry);
  const dungeonCard = isDungeonCard(card);
  if (dungeonCard && !dungeonLine) return "A dungeon can only stand in for one of the deck's dungeons.";
  if (!dungeonCard && dungeonLine) return "Only a dungeon can stand in for one of the deck's dungeons.";
  return null;
}
