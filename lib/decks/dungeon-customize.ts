import { DUNGEON_BOARD } from "@/types/deck";
import type { FrameTemplate } from "@/types/card";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { DUNGEON_TONE_KEY, DUNGEON_TONE_VALUES } from "@/lib/cards/dungeon";

// ---------------------------------------------------------------------------
// Customize on a line of the deck's DUNGEONS (TODO 4.86 PR 5). A card made
// from the line takes its place (linkDeckCardAction) only when it is a
// dungeon itself (0221: a line never crosses the dungeons' line by its card),
// and the creator SAVES one only on the dungeon frame (the kind gate). Since
// the importer maps dungeons (PR 3, #921) every dungeon printing imports as
// one — and the creator moves a printing whose own stone isn't published
// onto the first stone that is (its kind change, said in a toast), but with
// NO stone published it keeps the frame it had, and the save is refused.
//
// So Customize — the entry's own, the pop-up's, the preview pane's and Bulk
// Customize — is offered on a line of the dungeons with a printing and no
// card once the dungeon frame is published in ANY stone (`dungeon/<c u g
// b>` verified, the tones' keys — DUNGEON_TONE_KEY), and never before. The
// verified list is all it reads: no Scryfall call on the deck page (fix
// round 2 — round 1 asked Scryfall for every such line, ~4 s on an owner's
// render while it was slow, and its "imports as a dungeon" was true for every
// printing from #921 on, published stone or not). A list that can't be read
// marks nothing (fail closed). Baldur's Gate Wilderness is offered too: the
// creator imports it and the room editor supplies the paths print never
// names; Bulk Customize skips it in #921's words (`dungeonRemixRefusal`).
// Bulk Customize is STRICTER than one Customize: it plans through #921's
// remix rule (`remixFrameFor`), which wants the printing's OWN stone
// published, so it skips a printing whose stone isn't ("The dungeon frame
// isn't published in <stone> yet.") — before any price or picture.
// ---------------------------------------------------------------------------

const DUNGEON_FRAME: FrameTemplate = "dungeon";

/** The dungeon frame is published in at least one stone — the creator can
 *  then land a dungeon import on it (lib/creator/frame-resolve.ts
 *  resolvePublishedFrame: the printing's stone, else the first published
 *  one). */
export function dungeonFramePublished(verifiedKeys: ReadonlySet<string>): boolean {
  return DUNGEON_TONE_VALUES.some((tone) => isFrameComboAvailable(DUNGEON_FRAME, DUNGEON_TONE_KEY[tone], verifiedKeys));
}

/** A line the rule asks about: on the dungeons, a printing, no card. */
export type DungeonCustomizeLine = {
  entry: { board: string; scryfall_id: string | null; card_id: string | null };
  card: unknown;
  dungeonCustomize?: true;
};

export function asksAboutDungeonCustomize(item: DungeonCustomizeLine): boolean {
  return item.entry.board === DUNGEON_BOARD && Boolean(item.entry.scryfall_id) && !item.entry.card_id && !item.card;
}

/** The items, each line of the dungeons that Customize may start from
 *  marked `dungeonCustomize: true` (the others as they were). `verifiedKeys`
 *  null = the verified list couldn't be read: nothing is marked. */
export function markDungeonCustomize<T extends DungeonCustomizeLine>(items: readonly T[], verifiedKeys: ReadonlySet<string> | null): T[] {
  if (!verifiedKeys || !dungeonFramePublished(verifiedKeys)) return [...items];
  return items.map((item) => (asksAboutDungeonCustomize(item) ? { ...item, dungeonCustomize: true as const } : item));
}

/** What a planned import is, as this rule reads it. */
export type PlannedImport = { card_type?: string | null };

/** The import of a printing lands as a dungeon. */
export function importLandsAsDungeon(patch: PlannedImport | null | undefined): boolean {
  return patch?.card_type === "dungeon";
}

/** Why a line of the deck's dungeons is left out of a customize: the dungeon
 *  frame isn't published in any stone yet. */
export const DUNGEON_CUSTOMIZE_UNPUBLISHED =
  "One of the deck's dungeons: the dungeon frame isn't published yet, so no card can be made from it.";

/** …or its printing doesn't import as a dungeon (no dungeon printing since
 *  #921 — kept so a card that is no dungeon is never planned for the line). */
export const DUNGEON_CUSTOMIZE_SKIP =
  "One of the deck's dungeons: its printing doesn't import as a dungeon, so a card made from it couldn't take its place.";

/** Bulk Customize's refusal of a deck entry on `board` whose printing plans
 *  as `patch` — null when it may go ahead (any other board, or a dungeon
 *  that imports as one while the frame is published). Said before anything
 *  is priced or painted; #921's remixFrameFor refusal (the printing's own
 *  stone, a map the card can't draw) follows in the planner. */
export function dungeonCustomizeRefusal(
  board: string | null | undefined,
  patch: PlannedImport | null | undefined,
  verifiedKeys: ReadonlySet<string>,
): string | null {
  if (board !== DUNGEON_BOARD) return null;
  if (!dungeonFramePublished(verifiedKeys)) return DUNGEON_CUSTOMIZE_UNPUBLISHED;
  return importLandsAsDungeon(patch) ? null : DUNGEON_CUSTOMIZE_SKIP;
}
