// ---------------------------------------------------------------------------
// What a pick of a colour does on the creator's Card step — the ONE rule
// the colour chips (components/creator/panels/color-section.tsx) and the
// cost prompt's "Switch" (components/creator/panels/pips-panel.tsx, TODO
// 3b.39) read, so the prompt never recolours a card onto a combo the save
// refuses. Another colour lands the card on `frameFor`'s frame where the
// caller names one (a NEW saga, token or Class / Case still on its default
// switch: the switch's frame in that colour), else on the frame it wears;
// the pick is open only where that frame is verified in the colour it is
// gated in (frameGateColors: a two-colour Expedition's plain land master) —
// and, where ANOTHER face wears the colour too (a two-faced saga's back with
// no colour of its own, TODO 5.5 (b)), where that face's body is verified in
// it as well (the back's save gate, resolveDfcBackFace). Pure and
// client-safe.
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
  /** The pick is open: nothing below refuses it. */
  reachable: boolean;
  /** What refuses the pick (null: open) — the frame the colour would need
   *  and the key it is checked in, for the words that say why. */
  /** `otherFace`: refused by a two-faced saga's BACK (the frame named is
   *  the back's body), which another front frame can't clear. */
  refusedOn: { frame: FrameTemplate; key: string; otherFace?: true } | null;
};

export function colorChoiceOf(input: {
  /** The frame the card wears. */
  template: FrameTemplate;
  /** The card's colours now. */
  selection: readonly ColorIdentity[] | null | undefined;
  /** The colours picked. */
  colors: readonly ColorIdentity[];
  /** The frame a pick of another colour lands on (the default switches);
   *  null = none verified there; absent: the card's own. */
  frameFor?: (colorKey: string) => FrameTemplate | null;
  /** The frame the colour would need where `frameFor` has none — the one
   *  the switch would land on once it is verified (named, never drawn);
   *  absent: the card's own. */
  neededFor?: (colorKey: string) => FrameTemplate;
  /** Another face that wears the picked colour too, and the body it would
   *  wear in it (a two-faced saga's back with no colour of its own); null:
   *  none. Never asked for the card's own colour. */
  otherFaceFor?: (colors: readonly ColorIdentity[]) => FrameTemplate | null;
  verifiedKeys: ReadonlySet<string>;
  /** The card's `frame_style.plainLandMaster`. */
  plainLandMaster?: true;
}): ColorChoice {
  const key = pickFrameColorKey(input.colors);
  const drawnOn = (template: FrameTemplate) =>
    pickFrameColorKey(frameGateColors(template, { plainLandMaster: input.plainLandMaster }, input.colors));
  // The card's own colour keeps the card's frame (picking it again changes
  // nothing); another colour, the frame a pick lands on.
  const own = key === pickFrameColorKey(input.selection);
  const frame = input.frameFor && !own ? input.frameFor(key) : input.template;
  const drawnKey = drawnOn(frame ?? input.template);
  let refusedOn: ColorChoice["refusedOn"] = null;
  if (frame === null) {
    const needed = input.neededFor?.(key) ?? input.template;
    refusedOn = { frame: needed, key: drawnOn(needed) };
  } else if (!isFrameComboAvailable(frame, drawnKey, input.verifiedKeys)) {
    refusedOn = { frame, key: drawnKey };
  } else if (!own) {
    const other = input.otherFaceFor?.(input.colors) ?? null;
    if (other !== null && !isFrameComboAvailable(other, key, input.verifiedKeys)) refusedOn = { frame: other, key, otherFace: true };
  }
  return { frame, drawnKey, reachable: refusedOn === null, refusedOn };
}
