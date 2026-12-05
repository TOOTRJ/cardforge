// ---------------------------------------------------------------------------
// The mutate frame in the creator (TODO 4.7's mutate; owner 2026-12-04,
// answers 1 and 2): a CREATURE's dress of m15 — never a kind — that a NEW
// creature follows onto when its text opens with a Mutate line, wherever the
// frame is verified in the card's colour, and off again when it stops; a
// Variations pick sticks (the creator's effect reacts only when the line
// comes or goes, as the Vehicle's subtype follow does). And the AI fill of
// the rules text on the frame (PR 1: the AI is kept off the frame) keeps the
// card's own Mutate line: the fill writes the box below it.
// Pure.
// ---------------------------------------------------------------------------

import type { CardKind } from "@/lib/creator/card-kinds";
import { mapMutateParts, splitMutateText } from "@/lib/cards/mutate";
import { printTypography } from "@/lib/validation/print-typography";
import type { FrameTemplate } from "@/types/card";

/** The base the mutate dress re-dresses, and the dress. */
export const MUTATE_BASE: FrameTemplate = "m15";
export const MUTATE_DRESS: FrameTemplate = "m15mutate";

/** True when the text opens with a Mutate line (what the follow watches). */
export function opensWithMutateLine(rulesText: string | null | undefined): boolean {
  return splitMutateText(rulesText).mutate !== null;
}

/**
 * The frame a creature's text picks on `template`: on M15 the mutate dress
 * when the text opens with a Mutate line and the dress is available (the
 * caller's test: published in the card's colour); on the dress, M15 when it
 * no longer does; any other template — and any other kind — as it is. What
 * a NEW card follows; a stored card is never moved by it.
 */
export function mutateFrameFor(
  kind: CardKind | undefined,
  template: FrameTemplate,
  rulesText: string | null | undefined,
  available: (dress: FrameTemplate) => boolean = () => true,
): FrameTemplate {
  if (kind !== "creature") return template;
  const opens = opensWithMutateLine(rulesText);
  if (template === MUTATE_BASE && opens && available(MUTATE_DRESS)) return MUTATE_DRESS;
  if (template === MUTATE_DRESS && !opens) return MUTATE_BASE;
  return template;
}

/**
 * An AI fill's rules text on the mutate frame (PR 1, the AI kept off the
 * frame): the card's own Mutate line stays as it is — the fill writes the
 * box below it, any Mutate line of its own dropped. A card with no Mutate
 * line takes the fill as it comes.
 */
export function mergeMutateFill(current: string | null | undefined, filled: string): string {
  const own = splitMutateText(current);
  if (own.band === null) return filled;
  const box = splitMutateText(filled).box.replace(/^\s+/, "");
  return box === "" ? own.band : `${own.band}\n${box}`;
}

/**
 * The creator's print typography on the mutate frame's rules text, leaving
 * the box (TODO 6.11; TODO 4.7's mutate): the text is two parts — the Mutate
 * line and the box's text below it — and a part the card OPENED with (one
 * of `opened`'s two parts, character for character) keeps its characters;
 * only a part the maker changed is converted. The server reads the parts
 * the same way (lib/validation/print-typography.ts).
 */
export function mutatePartsTypeset(value: string, opened: string): string {
  const kept = new Set<string>();
  mapMutateParts(opened, (part) => {
    kept.add(part);
    return part;
  });
  return mapMutateParts(value, (part) => (kept.has(part) ? part : printTypography(part, "rules")));
}
