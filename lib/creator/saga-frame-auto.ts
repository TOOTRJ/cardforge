// ---------------------------------------------------------------------------
// The creator's textured saga (TODO 4.5d, owner 2026-09-29 / 2026-11-30) —
// the default switch of the saga kind:
//
//   * A NEW saga — the Saga kind entered on the saga frame — starts on the
//     TEXTURED saga (`saganyx`: Card Conjurer's 'Nyx Frames' saga pack, the
//     saga's print from Tarkir: Dragonstorm, 2025-04, on) where it is
//     VERIFIED in the card's colour (newSagaFrame), else on the saga frame,
//     as before. Per colour, as every creator frame is gated (frame_reviews):
//     until the owner verifies it nothing changes. Never for:
//       – a saga whose words say LEGENDARY: no legendary textured saga is
//         printed, and the saga frame draws the crown (TODO 4.6f); the word
//         moves a saga on the switch to the saga frame, and back when it
//         goes (the #838 check; the owner may overrule this at sign-off);
//       – a saga whose words say CREATURE: the saga creature body's
//         (sagaCreatureFrameFits refuses it on the textured look);
//       – a COLOURLESS saga: the textured look's `c` is the pack's artifact
//         frame standing in (none printed) — a maker may pick it by hand,
//         the switch never lands there (the creator starts colourless).
//   * The Card step asks type, frame, colour in that order and a new card
//     starts colourless, so while the saga wears the switch's pick a colour
//     chosen after the type moves it the same way (defaultSagaFrameIn): onto
//     the textured saga where it is verified in that colour, back to the
//     saga frame where it isn't. A frame the maker or an import picks ends
//     that — the saga frame in Variations is the way back, and it sticks;
//     so does leaving the saga kind. An AI fill that makes a NEW saga takes
//     the switch's answer too (the server's layout fit names the saga
//     frame; the look is the creator's).
//   * A saga that leaves the saga looks for a while — onto the saga
//     creature body (its Creature word) or the double-faced saga front
//     ("Two faces") — comes back to the switch's answer while the switch is
//     on, else to the look the maker picked (sagaLookToReturnTo).
//   * Stored sagas keep their frame (an ADDITION: no bump, no sweep, no
//     badge); imports follow the printing (the registry's `saga/nyx/2015`,
//     onceVerified).
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { supertypeHasWord } from "@/lib/cards/card-display";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { isPlainSagaLook, typeLineHasWord, type TypeWordsFace } from "@/lib/creator/card-kinds";
import type { FrameTemplate } from "@/types/card";

/** The saga frame and its textured look — the two frames the default
 *  switch moves a new saga between. */
export const SAGA_FRAME: FrameTemplate = "saga";
export const TEXTURED_SAGA_FRAME: FrameTemplate = "saganyx";

/** True for the saga frame or its textured look (the switch's own pair). */
export function isSagaLookFrame(template: FrameTemplate | string | null | undefined): boolean {
  return template === SAGA_FRAME || template === TEXTURED_SAGA_FRAME;
}

/** True for every look a saga comes BACK to from the saga creature body or
 *  the double-faced saga front — the switch's pair and every other look
 *  for plain sagas the maker can pick (the MH2 sketch saga, TODO 4.67
 *  follow-up): the look memory's (sagaLookToReturnTo; the #838 rule that
 *  the maker's pick sticks). The default switch itself moves a card between
 *  its own pair only (isSagaLookFrame). */
export function isSagaLookToReturnTo(template: FrameTemplate | string | null | undefined): boolean {
  return template === SAGA_FRAME || isPlainSagaLook(template);
}

/** Whether the switch may put a saga with these words, in this colour, on
 *  the textured look at all (see the header): never a Legendary, a
 *  Creature or a colourless one. */
function texturedLookFor(colorKey: string, words: TypeWordsFace | undefined): boolean {
  if (colorKey === "c") return false;
  if (!words) return true;
  return !supertypeHasWord(words.supertype, "Legendary") && !typeLineHasWord(words, "Creature");
}

/** The frame a NEW saga starts on in `colorKey`: the textured saga where it
 *  is verified there (and the words and colour allow it), else the saga
 *  frame. */
export function newSagaFrame(colorKey: string, verifiedKeys: ReadonlySet<string>, words?: TypeWordsFace): FrameTemplate {
  return texturedLookFor(colorKey, words) && isFrameComboAvailable(TEXTURED_SAGA_FRAME, colorKey, verifiedKeys)
    ? TEXTURED_SAGA_FRAME
    : SAGA_FRAME;
}

/**
 * The frame a NEW saga still on the default switch's pick wears in
 * `colorKey` with these words — what a colour picked after the type, or a
 * Legendary word coming or going, moves it to: newSagaFrame's pick where it
 * is verified in the colour; null for a card on another frame (the switch
 * is the two looks' alone) or when that pick isn't verified there.
 */
export function defaultSagaFrameIn(
  current: FrameTemplate | string | null | undefined,
  colorKey: string,
  verifiedKeys: ReadonlySet<string>,
  words?: TypeWordsFace,
): FrameTemplate | null {
  if (!isSagaLookFrame(current)) return null;
  const pick = newSagaFrame(colorKey, verifiedKeys, words);
  return isFrameComboAvailable(pick, colorKey, verifiedKeys) ? pick : null;
}

/**
 * The look a saga comes BACK to from the saga creature body or the
 * double-faced saga front: the switch's answer while it is on; else the
 * look the maker last wore (`lastLook`) — a look for plain sagas (the
 * textured saga, the MH2 sketch saga) only where it is verified in the
 * colour and the words fit it (no Creature), else the saga frame.
 */
export function sagaLookToReturnTo(input: {
  switchOn: boolean;
  lastLook: FrameTemplate | string | null | undefined;
  colorKey: string;
  verifiedKeys: ReadonlySet<string>;
  words?: TypeWordsFace;
}): FrameTemplate {
  if (input.switchOn) return defaultSagaFrameIn(SAGA_FRAME, input.colorKey, input.verifiedKeys, input.words) ?? SAGA_FRAME;
  const creature = input.words ? typeLineHasWord(input.words, "Creature") : false;
  const last = input.lastLook;
  return last && isPlainSagaLook(last) && !creature && isFrameComboAvailable(last as FrameTemplate, input.colorKey, input.verifiedKeys)
    ? (last as FrameTemplate)
    : SAGA_FRAME;
}
