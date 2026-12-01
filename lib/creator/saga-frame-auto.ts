// ---------------------------------------------------------------------------
// The creator's textured saga (TODO 4.5d, owner 2026-09-29 / 2026-11-30) —
// the default switch of the saga kind:
//
//   * A NEW saga — the Saga kind entered on the saga frame — starts on the
//     TEXTURED saga (`saganyx`: Card Conjurer's 'Nyx Frames' saga pack, the
//     saga's print from Tarkir: Dragonstorm, 2025-04, on) where it is
//     VERIFIED in the card's colour (newSagaFrame), else on the saga frame,
//     as before. Per colour, as every creator frame is gated (frame_reviews):
//     until the owner verifies it nothing changes.
//   * The Card step asks type, frame, colour in that order and a new card
//     starts colourless, so while the saga wears the switch's pick a colour
//     chosen after the type moves it the same way (defaultSagaFrameIn): onto
//     the textured saga where it is verified in that colour, back to the
//     saga frame where it isn't. A frame the maker, an import or an AI fill
//     picks ends that — the saga frame in Variations is the way back, and it
//     sticks; so does leaving the saga kind.
//   * Stored sagas keep their frame (an ADDITION: no bump, no sweep, no
//     badge); imports follow the printing (the registry's `saga/nyx/2015`,
//     onceVerified); the saga creature body and the double-faced saga
//     bodies are their own (a saga whose words say Creature follows onto
//     `sagacreature` from either look: lib/creator/card-kinds.ts
//     sagaCreatureFrameFor).
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import type { FrameTemplate } from "@/types/card";

/** The saga frame and its textured look — the two frames the default
 *  switch moves a new saga between. */
export const SAGA_FRAME: FrameTemplate = "saga";
export const TEXTURED_SAGA_FRAME: FrameTemplate = "saganyx";

/** True for the saga frame or its textured look (the switch's own pair). */
export function isSagaLookFrame(template: FrameTemplate | string | null | undefined): boolean {
  return template === SAGA_FRAME || template === TEXTURED_SAGA_FRAME;
}

/** The frame a NEW saga starts on in `colorKey`: the textured saga where it
 *  is verified there, else the saga frame. */
export function newSagaFrame(colorKey: string, verifiedKeys: ReadonlySet<string>): FrameTemplate {
  return isFrameComboAvailable(TEXTURED_SAGA_FRAME, colorKey, verifiedKeys) ? TEXTURED_SAGA_FRAME : SAGA_FRAME;
}

/**
 * The frame a NEW saga still on the default switch's pick wears in
 * `colorKey` — what a colour picked after the type moves it to: the
 * textured saga where it is verified there, else the saga frame where IT is;
 * null for a card on another frame (the switch is the two looks' alone) or
 * when neither is verified in the colour.
 */
export function defaultSagaFrameIn(
  current: FrameTemplate | string | null | undefined,
  colorKey: string,
  verifiedKeys: ReadonlySet<string>,
): FrameTemplate | null {
  if (!isSagaLookFrame(current)) return null;
  const pick = newSagaFrame(colorKey, verifiedKeys);
  return isFrameComboAvailable(pick, colorKey, verifiedKeys) ? pick : null;
}
