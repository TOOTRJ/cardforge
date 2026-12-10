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
import { frameAnatomyOf, pairColorIdentity, twoColorFromCost, twoColorPairOf, type TwoColorPair } from "@/lib/cards/anatomy";
import { walkerRowTwinsOf } from "@/lib/cards/walker-row-twins";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

/** What a walker wears, for the pair rule: its colours, its two-colour
 *  switch (FrameStyle.twoColor — what a new card's save stamps where the
 *  frame draws pairs), and its cost (the creator's "Two colours" pre-fill). */
export type WalkerPairInput = {
  colors?: readonly ColorIdentity[] | null;
  twoColor?: boolean;
  cost?: string | null;
};

/** The pair a walker wears — or, a plain Multicolor card with the switch on,
 *  will wear on a box that draws pairs: the pair its cost names, which the
 *  creator fills in there (useTwoColorPairFollow) — else null (the switch
 *  off, one colour, gold of three). The ONE answer for every order the
 *  maker builds the card in (the #896 re-check, R4). */
export function walkerPairOf(input: WalkerPairInput): TwoColorPair | null {
  if (input.twoColor !== true) return null;
  const own = twoColorPairOf(input.colors);
  if (own) return own;
  const colors = input.colors ?? [];
  return colors.length === 1 && colors[0] === "multicolor" ? twoColorFromCost(input.cost) : null;
}

/** An IMPORT's walker, for the pair rule: a printing that prints the
 *  two-colour frame (`printed_two_color`: its colour gold, its pair
 *  `color_pair`) wears the pair dress; any other wears none. The import's
 *  landing (finalizeImportMatch) and its chooser (frameFitsImport) read it. */
export function importedWalkerPair(patch: {
  printed_two_color?: true;
  color_pair?: TwoColorPair;
  color_identity?: readonly ColorIdentity[] | null;
}): WalkerPairInput {
  return patch.printed_two_color === true && patch.color_pair
    ? { colors: pairColorIdentity(patch.color_pair), twoColor: true }
    : { colors: patch.color_identity ?? null, twoColor: false };
}

/** True when the TALL walker box `template` would drop a pair dress its
 *  regular twin draws for the card (the walker pairs are m15pw's; the tall
 *  box's pairs are a later step); false for any other frame. */
export function walkerTallDropsPair(template: FrameTemplate, input: WalkerPairInput): boolean {
  const twins = walkerRowTwinsOf(template);
  if (!twins || twins.tall !== template) return false;
  if (frameAnatomyOf(twins.regular).twoColor.length === 0 || frameAnatomyOf(template).twoColor.length > 0) return false;
  return walkerPairOf(input) !== null;
}

/** True when `template` — a tall walker box or any other frame — can take
 *  the card: verified in `colorKey`, and (a tall box) drawing every
 *  two-colour dress its regular twin draws for a card that wears one. */
export function walkerTallAvailable(
  template: FrameTemplate,
  input: {
    colorKey: string;
    verifiedKeys: ReadonlySet<string>;
  } & WalkerPairInput,
): boolean {
  if (!isFrameComboAvailable(template, input.colorKey, input.verifiedKeys)) return false;
  return !walkerTallDropsPair(template, input);
}
