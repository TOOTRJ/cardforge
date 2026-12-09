// ---------------------------------------------------------------------------
// What a pick of a colour does on the creator's Card step — the ONE rule
// the colour chips (components/creator/panels/color-section.tsx) and the
// cost prompt's "Switch" (components/creator/panels/pips-panel.tsx, TODO
// 3b.39) read, so the prompt never recolours a card onto a combo the save
// refuses. Another colour lands the card on `frameFor`'s frame where the
// caller names one (a NEW saga, token or Class / Case still on its default
// switch: the switch's frame in that colour), else on the frame it wears;
// the pick is open only where that frame is verified in the colour it is
// gated in (frameGateColors: a two-colour Expedition's plain land master).
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { frameGateColors } from "@/lib/cards/part-color";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

export type ColorChoice = {
  /** The frame the pick lands the card on; null = the switch has no frame
   *  verified in that colour. */
  frame: FrameTemplate | null;
  /** The colour key that frame is gated (and painted) in. */
  drawnKey: string;
  /** The pick is open: the frame is verified in that key. */
  reachable: boolean;
};

export function colorChoiceOf(input: {
  /** The frame the card wears. */
  template: FrameTemplate;
  /** The card's colours now. */
  selection: readonly ColorIdentity[] | null | undefined;
  /** The colours picked. */
  colors: readonly ColorIdentity[];
  /** The frame a pick of another colour lands on (the default switches);
   *  absent: the card's own. */
  frameFor?: (colorKey: string) => FrameTemplate | null;
  verifiedKeys: ReadonlySet<string>;
  /** The card's `frame_style.plainLandMaster`. */
  plainLandMaster?: true;
}): ColorChoice {
  const key = pickFrameColorKey(input.colors);
  // The card's own colour keeps the card's frame (picking it again changes
  // nothing); another colour, the frame a pick lands on.
  const frame = input.frameFor && key !== pickFrameColorKey(input.selection) ? input.frameFor(key) : input.template;
  const drawnKey = pickFrameColorKey(frameGateColors(frame ?? input.template, { plainLandMaster: input.plainLandMaster }, input.colors));
  return { frame, drawnKey, reachable: frame !== null && isFrameComboAvailable(frame, drawnKey, input.verifiedKeys) };
}
