// ---------------------------------------------------------------------------
// When a walker's TALL box can take a card (TODO 4.7's tall walker; the #896
// check): the one predicate the creator's row follow, the frame pickers, the
// colour chips and the import's landing hand walkerRowsFrameWhere. The tall
// box is there for the card where it is verified in the card's colour key —
// and never where it would drop a look the regular twin draws: a two-colour
// card on the pair dress (the walker pairs are m15pw's; the tall box's pairs
// are a later step). Short of it the regular box stands in, silently. Pure
// and client-safe.
// ---------------------------------------------------------------------------

import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { frameAnatomyOf, twoColorPairOf } from "@/lib/cards/anatomy";
import { walkerRowTwinsOf } from "@/lib/cards/walker-row-twins";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

/** True when `template` — a tall walker box or any other frame — can take
 *  the card: verified in `colorKey`, and (a tall box) drawing every
 *  two-colour dress its regular twin draws for a card that wears one. */
export function walkerTallAvailable(
  template: FrameTemplate,
  input: {
    colorKey: string;
    verifiedKeys: ReadonlySet<string>;
    /** The card's colours and its two-colour switch (FrameStyle.twoColor). */
    colors?: readonly ColorIdentity[] | null;
    twoColor?: boolean;
  },
): boolean {
  if (!isFrameComboAvailable(template, input.colorKey, input.verifiedKeys)) return false;
  const twins = walkerRowTwinsOf(template);
  if (!twins || twins.tall !== template) return true;
  const pairDress = input.twoColor === true && twoColorPairOf(input.colors) !== null;
  return !(pairDress && frameAnatomyOf(twins.regular).twoColor.length > 0 && frameAnatomyOf(template).twoColor.length === 0);
}
