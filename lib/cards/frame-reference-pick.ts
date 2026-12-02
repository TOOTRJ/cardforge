import {
  FRAME_REFERENCES,
  findFrameReference,
  frameComboKey,
  type FrameColorKey,
  type FrameReference,
} from "@/lib/cards/frame-reference-registry";
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// Which printing stands for a (template, colour) combination — the ONE rule
// the compare view, the score, the stepper walk-through (TODO 2.2) and the
// template sign-off (2.4) share: an explicit registry pick (`?ref=`), else
// the admin-pinned printing (frame_reviews.reference_*), else the registry
// default. Pure: callers pass the review rows they already read.
// ---------------------------------------------------------------------------

/** The part of a frame_reviews row this rule reads. */
export type PinnedReferenceRow = {
  referenceScryfallId: string | null;
  referenceName: string | null;
  referenceSet: string | null;
};

/** The admin-pinned printing of a combo (frame_reviews.reference_*), or
 *  null. A pin of one of the registry's own printings keeps that entry's
 *  `note` — what to compare when it isn't the whole card (split/m's gold
 *  half, 2026-11-30); a printing the registry doesn't list has none. */
export function pinnedFrameReference(
  template: FrameTemplate,
  colorKey: FrameColorKey,
  review: PinnedReferenceRow | null | undefined,
): FrameReference | null {
  if (!review?.referenceScryfallId || !review.referenceName) return null;
  const listed = findFrameReference(template, colorKey, review.referenceScryfallId);
  return {
    name: review.referenceName,
    set: review.referenceSet ?? "",
    scryfallId: review.referenceScryfallId,
    ...(listed?.note ? { note: listed.note } : {}),
  };
}

export function pickFrameReference(input: {
  template: FrameTemplate;
  colorKey: FrameColorKey;
  review: PinnedReferenceRow | null | undefined;
  ref?: string | null;
}): FrameReference | null {
  const chosen = findFrameReference(input.template, input.colorKey, input.ref);
  if (chosen) return chosen;
  const pinned = pinnedFrameReference(input.template, input.colorKey, input.review);
  if (pinned) return pinned;
  return FRAME_REFERENCES[input.template][input.colorKey] ?? null;
}

/** The same pick from a review map keyed "template/colour". */
export function pickFrameReferenceFrom(
  reviews: ReadonlyMap<string, PinnedReferenceRow>,
  template: FrameTemplate,
  colorKey: FrameColorKey,
  ref?: string | null,
): FrameReference | null {
  return pickFrameReference({
    template,
    colorKey,
    review: reviews.get(frameComboKey(template, colorKey)),
    ref,
  });
}
