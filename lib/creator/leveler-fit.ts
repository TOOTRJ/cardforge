// The leveler editor's "text really cut" note (TODO 4.5e; owner decision
// 3a: the bands are FIXED, as print — text a band can't hold at the floor
// size is drawn clipped, and the editor says so). A READER of the leveler
// layout (lib/cards/leveler-layout.ts), never a second one: each band's own
// RulesLayout.clipped (the flag tests/unit/render/rules-no-clip.test.tsx
// holds real bakes to), read from the card as the creator shows it — the
// frame's profile, the text, the flavour (it sits in the top band) and the
// holofoil stamp when the card draws one (its arch is a keep-out of the
// last band). Nothing is blocked and no renderer reads it. Pure
// (tests/unit/creator/leveler-rows.test.ts).

import { resolveHoloStamp, type FrameAnatomyStyle } from "@/lib/cards/anatomy";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { cardLevelerLayout } from "@/lib/cards/leveler-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import type { CardType, ColorIdentity } from "@/types/card";

/** The bands whose text is cut: the top band, and the levels by index. */
export type LevelerCut = { top: boolean; levels: number[] };

export type LevelerFitCard = {
  template: string | null | undefined;
  /** The form's frame_style (the stamp's switch is read from it). */
  frameStyle?: FrameAnatomyStyle | null;
  cardType: CardType | string | null | undefined;
  supertype?: string | null;
  subtypes?: readonly string[] | null;
  colorIdentity?: readonly ColorIdentity[] | null;
  cost?: string | null;
  rarity?: string | null;
  rulesText: string | null | undefined;
  flavorText?: string | null;
};

/** The cut bands of the creator's card, or null when every band holds its
 *  text (or the frame has no levels). */
export function levelerCutOf(card: LevelerFitCard): LevelerCut | null {
  const profile = getFrameProfile(normalizeFrameTemplate(card.template));
  if (!profile.levels || profile.textless) return null;
  const colors = [...(card.colorIdentity ?? [])];
  const stamp = resolveHoloStamp(profile, card.frameStyle ?? null, {
    colors,
    cost: card.cost,
    cardType: card.cardType,
    supertype: card.supertype,
    dfc: null,
    rarity: card.rarity,
    colorKey: pickFrameColorKey(colors),
  });
  const layout = cardLevelerLayout(
    profile,
    {
      cardType: (card.cardType || null) as CardType | null,
      supertype: card.supertype,
      subtypes: card.subtypes,
      rulesText: card.rulesText,
      flavorText: card.flavorText,
    },
    stamp?.keepOut ?? null,
  );
  if (!layout?.clipped) return null;
  const top = Boolean(layout.top?.clipped);
  const levels = layout.levels.flatMap((level, i) => (level.text?.clipped ? [i] : []));
  return top || levels.length > 0 ? { top, levels } : null;
}

/** The note under the levels: which bands are cut, and what helps. */
export function levelerCutNote(cut: LevelerCut, ranges: readonly string[]): string {
  const bands = [...(cut.top ? ["the top band"] : []), ...cut.levels.map((i) => `level ${ranges[i] ?? i + 1}`)];
  const what = bands.length <= 1 ? bands.join("") : `${bands.slice(0, -1).join(", ")} and ${bands[bands.length - 1]}`;
  return `This text doesn't fit: the card cuts off the end of ${what}. The bands keep the size print gives them — shorten ${bands.length > 1 ? "them" : "it"}.`;
}
