// ---------------------------------------------------------------------------
// The dungeon's words in the creator (TODO 4.86, PR 1): the rules field's
// helper and placeholder, the map's problems (lib/cards/dungeon.ts — a new
// or edited text with any waits to be saved, never an untouched edit:
// lib/creator/form-schema.ts) and the "too much text" note — read from the
// ONE layout both renderers draw (lib/cards/dungeon-layout.ts), with `~` as
// the card's name. Past the floor nothing is blocked: the rules-overflow
// policy of every frame (a note, never a gate — lib/creator/station-fit.ts,
// mutate-fit.ts).
//
// PR 2's room editor is a VIEW of the same one rules text (the station tier
// editor's pattern, lib/creator/station-rows.ts): parseDungeonText /
// serializeDungeonText are its seam, and these notes its messages.
// Pure: no form, no React.
// ---------------------------------------------------------------------------

import { dungeonMap, dungeonProblemMessage, type DungeonProblem } from "@/lib/cards/dungeon";
import { dungeonLayout } from "@/lib/cards/dungeon-layout";
import { withSelfNames } from "@/lib/cards/self-name";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { CardPreviewData } from "@/components/cards/card-preview";

/** The rules field's helper on the dungeon frame. */
export const DUNGEON_RULES_HELP =
  "One room per line, top to bottom: “Room name — what happens when you enter it (Leads to: Next room, Other room)”. The first room is the start; the last room has no “Leads to” and completes the dungeon. A path goes down one level, or skips one (that room stretches down). The map is laid out from the rooms: the more rooms on a level, the smaller the text.";

/** The rules field's placeholder on the dungeon frame. */
export const DUNGEON_RULES_PLACEHOLDER = [
  "Flooded Stair — Scry 1. (Leads to: Ink-Black Pool, Reading Room)",
  "Ink-Black Pool — Each opponent mills two cards. (Leads to: The Silent Index)",
  "Reading Room — Draw a card, then discard a card. (Leads to: The Silent Index)",
  "The Silent Index — Draw two cards.",
].join("\n");

/** Said while the map can't hold its words at the smallest size. */
export const DUNGEON_TOO_MUCH_TEXT =
  "Too much text: even at the smallest size the map can’t hold every room’s words, so some are cut off on the card. Shorten an effect, or move a room to a level with fewer rooms.";

/** What the creator says about a dungeon's text. */
export type DungeonNotes = { problems: DungeonProblem[]; cut: boolean };

/** The notes of the text as the card draws it (`~` as the name). */
export function dungeonNotesOf(input: { rulesText: string | null | undefined; title?: string | null; artUrl?: string | null; frameStyle?: CardPreviewData["frameStyle"] }): DungeonNotes {
  const profile = getFrameProfile("dungeon");
  const drawn = withSelfNames({ title: input.title ?? "", rulesText: input.rulesText ?? "", frameStyle: input.frameStyle ?? null } as unknown as CardPreviewData, profile);
  const problems = dungeonMap(input.rulesText).problems;
  // Only a text with rooms is measured: an empty one is its problem.
  const cut = problems.some((p) => p.kind === "empty") ? false : dungeonLayout(profile, { rulesText: drawn.rulesText, artUrl: input.artUrl }).clipped;
  return { problems, cut };
}

/** The first problem a save waits for, in the maker's words — null when
 *  the text is a dungeon the map can draw. */
export function dungeonSaveProblem(rulesText: string | null | undefined): string | null {
  const problems = dungeonMap(rulesText).problems;
  return problems.length > 0 ? dungeonProblemMessage(problems[0]!) : null;
}
