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
 *  The linked card decides when there is one; else the PRINTING's type line
 *  — only a printing's: a card-brought entry keeps its card's type line as
 *  it was added, which a card that became a dungeon later never updated. */
export function entryDungeonFacts(input: {
  card?: { card_type?: string | null } | null;
  cardId?: string | null;
  scryfallId?: string | null;
  typeLine?: string | null;
}): boolean | null {
  if (input.card) return isDungeonCard(input.card);
  if (input.cardId || !input.scryfallId) return null;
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

function namesPhrase(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** Lines of the deck's dungeons a change asked to step or move, left as
 *  they are: one copy, never moved (0221). */
export function dungeonEntriesKeptMessage(names: readonly string[]): string {
  const plural = names.length > 1;
  return `${namesPhrase(names)} ${plural ? "are" : "is"} with the deck's dungeons: one copy each, never moved, never counted — left as ${plural ? "they are" : "it is"}.`;
}

/** A restored line that couldn't go back onto its board across the
 *  dungeons' line: its card became a dungeon, or stopped being one, since it
 *  was removed (`cameBackOn`: the board's label it stands on now). */
export function dungeonRestoreBoardNote(name: string, wanted: DeckBoard, cameBackOn: string): string {
  return wanted === DUNGEON_BOARD
    ? `${name} came back on the ${cameBackOn}: it is no longer a dungeon.`
    : `${name} came back with the deck's dungeons: it is a dungeon now.`;
}

/** A card added that is already with the deck's dungeons. */
export function dungeonAlreadyMessage(name: string): string {
  return `${name} is already with the deck's dungeons.`;
}

/** 0221's refusal of a move across the dungeons' line. */
export function isDungeonBoardOnlyError(error: { message?: string | null } | null | undefined): boolean {
  return Boolean(error?.message?.includes("dungeon_board_only"));
}

export const DUNGEON_BOARD_ONLY_MESSAGE = "A dungeon stays with the deck's dungeons, and only a dungeon goes there.";

// ---------------------------------------------------------------------------
// A card's type change across the line (0221 §5): refused while another
// person's deck links the card; in its maker's own decks, its entries move.
// ---------------------------------------------------------------------------

/** The typed refusal of a card_type change into or out of "dungeon" while
 *  other people's decks hold the card. */
export const DUNGEON_IN_OTHERS_DECKS = "DUNGEON_IN_OTHERS_DECKS" as const;

/** How many of other people's decks 0221's guard counted
 *  (`dungeon_in_others_decks: <n> …`); null when it isn't that refusal. */
export function dungeonInOthersDecksCount(error: { message?: string | null } | null | undefined): number | null {
  const match = /dungeon_in_others_decks:\s*(\d+)/.exec(error?.message ?? "");
  return match ? Number(match[1]) : null;
}

/** Its words: how many decks, and why. */
export function dungeonInOthersDecksMessage(decks: number, becomesDungeon: boolean): string {
  const where = decks === 1 ? "1 deck of another person" : `${decks} decks of other people`;
  const change = becomesDungeon ? "become a dungeon" : "stop being a dungeon";
  const instead = becomesDungeon ? "make the dungeon as a new card" : "make the new kind of card as a new card";
  return `This card is in ${where}, so it can't ${change} — that would move it in their deck${decks === 1 ? "" : "s"}. Keep its card type, or ${instead}.`;
}

// 0220 (v1, before 0221 reaches a database): dungeons not in decks at all.
// An app deployed ahead of the migration says it in words, never the raw
// database message.

/** The typed refusal of 0220's two guards. */
export const DUNGEON_NOT_IN_DECKS = "DUNGEON_NOT_IN_DECKS" as const;

export const DUNGEON_NOT_IN_DECKS_MESSAGE = "Dungeons can't be added to decks yet.";

/** …and an edit that would turn a card in a deck into a dungeon (0220). */
export const DUNGEON_IN_DECK_MESSAGE =
  "This card is in a deck, and dungeons can't be in decks yet — take it out of its decks first, or keep its card type.";

/** 0220's refusal, read from an RPC's or a write's error. */
export function isDungeonNotInDecksError(error: { message?: string | null } | null | undefined): boolean {
  return Boolean(error?.message?.includes("dungeon_not_in_decks"));
}

/** A deck write's dungeon refusal in words — 0221's move across the line, or
 *  0220's "not in decks" on a database 0221 hasn't reached — else null. */
export function dungeonDeckWriteError(error: { message?: string | null } | null | undefined): string | null {
  if (isDungeonBoardOnlyError(error)) return DUNGEON_BOARD_ONLY_MESSAGE;
  if (isDungeonNotInDecksError(error)) return DUNGEON_NOT_IN_DECKS_MESSAGE;
  return null;
}

/** One of the maker's own decks whose entries of the card moved. */
export type DungeonMovedDeck = { title: string; slug: string };

/** What an edit across the line did to the maker's own decks: the entries
 *  moved onto the deck's dungeons (`in`) or back onto the main deck
 *  (`out`). `decks` null: they couldn't be read before the save. */
export type DungeonDeckMoves = { direction: "in" | "out"; decks: DungeonMovedDeck[] | null };

function decksPhrase(decks: readonly DungeonMovedDeck[]): string {
  const titles = decks.map((deck) => `“${deck.title}”`);
  if (titles.length <= 1) return titles.join("");
  if (titles.length <= 3) return `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}`;
  return `${titles.slice(0, 2).join(", ")} and ${titles.length - 2} more decks`;
}

/** The save's notice, in words: which of the maker's decks moved, where,
 *  and — out of the dungeons — that the main deck is where a line with no
 *  other board goes. Null when no deck of theirs held the card. */
export function dungeonDeckMovesMessage(moves: DungeonDeckMoves): string | null {
  if (moves.decks !== null && moves.decks.length === 0) return null;
  const where = moves.decks === null ? "your decks" : decksPhrase(moves.decks);
  return moves.direction === "in"
    ? `Now a dungeon: it moved to the dungeons of ${where} — listed once, never counted.`
    : `No longer a dungeon: it moved onto the main deck of ${where} (a dungeon has no other board to go back to) — move it where it belongs.`;
}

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

/** An export's line for the deck's dungeons it leaves out (the play
 *  exports): "1 dungeon stays out of this export." /
 *  "N dungeons stay out of this export." */
export function dungeonsLeftOutLine(count: number): string {
  return count === 1 ? "1 dungeon stays out of this export." : `${count} dungeons stay out of this export.`;
}

/** The ids among `ids` of lines with the deck's dungeons (a selection's
 *  move or step leaves them as they are). */
export function dungeonIdsAmong(
  items: readonly { entry: { id: string; board: string } }[],
  ids: readonly string[],
): string[] {
  const wanted = new Set(ids);
  return items.filter((item) => wanted.has(item.entry.id) && item.entry.board === DUNGEON_BOARD).map((item) => item.entry.id);
}

/** What a move or step of a selection says of the dungeons it left alone —
 *  the row menu's words (`<name>: DUNGEON_ENTRY_NOTE`); null for none. */
export function dungeonsLeftAloneNote(names: readonly string[]): string | null {
  return names.length === 0 ? null : `${namesPhrase(names)}: ${DUNGEON_ENTRY_NOTE}`;
}
