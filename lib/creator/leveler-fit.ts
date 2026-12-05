// The leveler editor's "text really cut" note (TODO 4.5e; owner decision
// 3a: the bands are FIXED, as print — text a band can't hold at the floor
// size is drawn clipped, and the editor says so). A READER of the leveler
// layout (lib/cards/leveler-layout.ts), never a second one: each band's own
// RulesLayout.clipped (the flag tests/unit/render/rules-no-clip.test.tsx
// holds real bakes to), read from the card as the creator shows it — the
// frame's profile, the text with its `~` / CARDNAME drawn as the card's
// name (withSelfNames, as both renderers draw it), the flavour (it closes
// the last band) and the holofoil stamp when the card draws one (its arch
// is a keep-out of the last band). Nothing is blocked and no renderer reads
// it. Pure (tests/unit/creator/leveler-rows.test.ts).

import { resolveHoloStamp, type FrameAnatomyStyle } from "@/lib/cards/anatomy";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { cardLevelerLayout } from "@/lib/cards/leveler-layout";
import { RULES_TARGETS, type RulesLayout } from "@/lib/cards/rules-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { withSelfNames } from "@/lib/cards/self-name";
import type { CardPreviewData } from "@/components/cards/card-preview";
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
  /** The name a `~` / CARDNAME draws (the nickname where the frame prints
   *  it, else the title — lib/cards/self-name.ts). */
  title?: string | null;
  nickname?: string | null;
};

/** A band whose text is really CUT: it runs past its band (or a run past
 *  its column) at a bake target — never a band the layout calls clipped
 *  for a keep-out its text merely touches, which cuts nothing. */
function isCut(layout: RulesLayout | null | undefined): boolean {
  return Boolean(layout?.clipped) && RULES_TARGETS.some((target) => layout!.checks[target].overflowPx > 0 || layout!.checks[target].overwideRun);
}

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
  // The text as the card draws it: its `~` / CARDNAME as the name the title
  // bar prints (both renderers measure the text after withSelfNames).
  const drawn = withSelfNames(
    { title: card.title ?? "", nickname: card.nickname ?? null, rulesText: card.rulesText ?? null, frameStyle: card.frameStyle ?? null } as unknown as CardPreviewData,
    profile,
  );
  const layout = cardLevelerLayout(
    profile,
    {
      cardType: (card.cardType || null) as CardType | null,
      supertype: card.supertype,
      subtypes: card.subtypes,
      rulesText: drawn.rulesText,
      flavorText: card.flavorText,
    },
    stamp?.keepOut ?? null,
  );
  if (!layout?.clipped) return null;
  const top = isCut(layout.top);
  const levels = layout.levels.flatMap((level, i) => (isCut(level.text) ? [i] : []));
  return top || levels.length > 0 ? { top, levels } : null;
}

/** The note under the levels: which bands are cut, and what helps. */
export function levelerCutNote(cut: LevelerCut, ranges: readonly string[]): string {
  const bands = [...(cut.top ? ["the top band"] : []), ...cut.levels.map((i) => `level ${ranges[i] ?? i + 1}`)];
  const what = bands.length <= 1 ? bands.join("") : `${bands.slice(0, -1).join(", ")} and ${bands[bands.length - 1]}`;
  return `This text doesn't fit: even at the smallest size the card prints ${what} from its first line and cuts off the end. The bands keep the size print gives them — shorten ${bands.length > 1 ? "them" : "it"}.`;
}
