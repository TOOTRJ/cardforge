// ---------------------------------------------------------------------------
// The mutate frame in the creator (TODO 4.7's mutate; owner 2026-12-04,
// answers 1 and 2): a CREATURE's dress of m15 — never a kind — that a NEW
// creature follows onto when its text opens with the Mutate keyword,
// wherever the frame is verified in the card's colour, and off again when
// the keyword goes — but only off the frame the FOLLOW put it on (the snow
// and token follows' rule), and a frame picked by hand (Mutate or Standard)
// ends the follow for that card: a Variations pick sticks. The creator's
// effect runs the step below when the keyword comes or goes; an import, a
// restored guest draft or an AI fill that names its frame brings its own
// frame and settles it; an AI fill of the rules text alone moves nothing;
// a Card Idea follows like the maker's own typing.
// Pure.
// ---------------------------------------------------------------------------

import type { CardKind } from "@/lib/creator/card-kinds";
import { mapMutateParts, saysMutateKeyword } from "@/lib/cards/mutate";
import { printTypography, sameStoredText } from "@/lib/validation/print-typography";
import type { FrameTemplate } from "@/types/card";

/** The base the mutate dress re-dresses, and the dress. */
export const MUTATE_BASE: FrameTemplate = "m15";
export const MUTATE_DRESS: FrameTemplate = "m15mutate";

export type MutateFollowState = {
  /** The card's kind. */
  kind: CardKind | undefined;
  /** The frame it wears. */
  template: FrameTemplate;
  /** Its rules text. */
  rulesText: string | null | undefined;
  /** True while it wears the dress because the FOLLOW put it there. */
  followed: boolean;
  /** True once a frame was picked by hand for this card: the follow is over. */
  ended: boolean;
  /** The caller's test: the dress published in the card's colour. */
  available: (dress: FrameTemplate) => boolean;
};

/**
 * One step of the follow, when the Mutate keyword comes or goes on a NEW
 * card's first line: a creature on M15 whose text opens with it moves onto
 * the dress where it is available; one on the dress the follow chose whose
 * text no longer does goes back to M15. A dress the maker picked (or an
 * import, a restored guest draft, a fill that named its frame brought) is
 * never taken off, a hand pick ends the follow, and every other template —
 * and every other kind — stays. A Card Idea's text is the maker's accepted
 * text: it follows like typing (as a Class / Case idea does); an AI fill of
 * the rules text moves nothing (it writes the box under the card's own
 * Mutate line). The AI's own designs follow the same way since the frame's
 * AI PR (lib/ai/mutate-design.ts mutateDressFor, owner Q8 (a)).
 */
export function stepMutateFollow(state: MutateFollowState): { template: FrameTemplate; followed: boolean } {
  const { kind, template, followed } = state;
  if (state.ended || kind !== "creature") return { template, followed: false };
  const says = saysMutateKeyword(state.rulesText);
  if (says && template === MUTATE_BASE && state.available(MUTATE_DRESS)) return { template: MUTATE_DRESS, followed: true };
  if (!says && followed && template === MUTATE_DRESS) return { template: MUTATE_BASE, followed: false };
  return { template, followed: followed && template === MUTATE_DRESS };
}

/**
 * The creator's print typography on the mutate frame's rules text, leaving
 * the box (TODO 6.11; TODO 4.7's mutate): the text is two parts — the Mutate
 * line and the box's text below it — and a part the card OPENED with keeps
 * its characters; only a part the maker changed is converted. "The same
 * part" is read as the server reads it (sameStoredText: a stored trailing
 * space or Windows line end the form can't send back is no edit) — the
 * server's own rule in lib/validation/print-typography.ts, so the two never
 * convert different parts.
 */
export function mutatePartsTypeset(value: string, opened: string): string {
  const kept: string[] = [];
  mapMutateParts(opened, (part) => {
    kept.push(part);
    return part;
  });
  return mapMutateParts(value, (part) => (kept.some((stored) => sameStoredText(part, stored)) ? part : printTypography(part, "rules")));
}
