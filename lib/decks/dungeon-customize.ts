import { DUNGEON_BOARD } from "@/types/deck";

// ---------------------------------------------------------------------------
// Customize on a line of the deck's DUNGEONS (TODO 4.86 PR 5). A card made
// from the line takes its place (linkDeckCardAction) only when it is a
// dungeon itself (0221: a line never crosses the dungeons' line by its card),
// so Customize — the entry's own, the pop-up's and Bulk Customize — is
// offered on such a line only when its PRINTING's import lands as a dungeon:
// the card the creator would start from, `card_type === "dungeon"` after the
// mapper and finalizeImportMatch (the import route's and importPatchOf's two
// steps). Until the importer maps dungeons (TODO 4.86 PR 3), none does, and
// the line offers nothing; from the day it does, the same lines offer it.
// ---------------------------------------------------------------------------

/** What a planned import is, as this rule reads it. */
export type PlannedImport = { card_type?: string | null };

/** The import of a printing lands as a dungeon. */
export function importLandsAsDungeon(patch: PlannedImport | null | undefined): boolean {
  return patch?.card_type === "dungeon";
}

/** Why a line of the deck's dungeons is left out of a customize. */
export const DUNGEON_CUSTOMIZE_SKIP =
  "One of the deck's dungeons: its printing doesn't import as a dungeon yet, so a card made from it couldn't take its place.";

/** A customize's refusal of a deck entry on `board` whose printing plans as
 *  `patch` — null when it may go ahead (any other board, or a dungeon that
 *  imports as one). */
export function dungeonCustomizeRefusal(board: string | null | undefined, patch: PlannedImport | null | undefined): string | null {
  if (board !== DUNGEON_BOARD) return null;
  return importLandsAsDungeon(patch) ? null : DUNGEON_CUSTOMIZE_SKIP;
}
