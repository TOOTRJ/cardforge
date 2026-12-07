// ---------------------------------------------------------------------------
// The mutate frame's notes in the creator (TODO 4.7's mutate): whether the
// band or the box really CUTS its text at the floor — the layout both
// renderers draw (lib/cards/mutate-layout.ts), read with `~` drawn as the
// card's name and the P/T plate and the stamp's arch the card draws — and
// the words of the notes. Nothing reads these back: a note, never a gate.
// ---------------------------------------------------------------------------

import { resolveHoloStamp, type FrameAnatomyStyle } from "@/lib/cards/anatomy";
import { normalizeFrameTemplate, showsPowerToughness } from "@/lib/cards/card-display";
import { cardMutateLayout } from "@/lib/cards/mutate-layout";
import { RULES_TARGETS, type RulesLayout } from "@/lib/cards/rules-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { withSelfNames } from "@/lib/cards/self-name";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import type { CardType, ColorIdentity } from "@/types/card";

/** Said under the Mutate cost control while the text opens with no Mutate
 *  line (owner answer 4: the band is left empty, never refused). */
export const MUTATE_BAND_EMPTY_NOTE =
  "This frame prints the Mutate line in its own band above the box. Pick a mutate cost (or start the text with “Mutate {cost}”) — until then the band stays empty.";

/** The Mutate cost control's helper. */
export const MUTATE_COST_HELP =
  "The first line of the rules text: “Mutate” and this cost, in the see-through band above the box.";

export type MutateFitCard = {
  template: string | null | undefined;
  frameStyle?: FrameAnatomyStyle | null;
  cardType: CardType | string | null | undefined;
  supertype?: string | null;
  subtypes?: readonly string[] | null;
  colorIdentity?: readonly ColorIdentity[] | null;
  cost?: string | null;
  rarity?: string | null;
  rulesText: string | null | undefined;
  flavorText?: string | null;
  title?: string | null;
  nickname?: string | null;
};

/** The parts whose text is cut. */
export type MutateCut = { band: boolean; box: boolean };

/** A part whose text is really CUT: it runs past its rect (or a run past its
 *  column) at a bake target — never one the layout calls clipped for a
 *  keep-out its text merely touches. */
function isCut(layout: RulesLayout | null | undefined): boolean {
  return Boolean(layout?.clipped) && RULES_TARGETS.some((target) => layout!.checks[target].overflowPx > 0 || layout!.checks[target].overwideRun);
}

/** The cut parts of the creator's card, or null when both hold their text
 *  (or the frame is no mutate frame). */
export function mutateCutOf(card: MutateFitCard): MutateCut | null {
  const profile = getFrameProfile(normalizeFrameTemplate(card.template));
  if (!profile.mutate || profile.textless) return null;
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
  const drawn = withSelfNames(
    { title: card.title ?? "", nickname: card.nickname ?? null, rulesText: card.rulesText ?? null, frameStyle: card.frameStyle ?? null } as unknown as CardPreviewData,
    profile,
  );
  const layout = cardMutateLayout(
    profile,
    { rulesText: drawn.rulesText, flavorText: card.flavorText },
    {
      pt: showsPowerToughness((card.cardType || null) as CardType | null, card.subtypes ?? [], card.supertype ?? null),
      stamp: stamp?.keepOutShape ?? stamp?.keepOut ?? null,
    },
  );
  if (!layout?.clipped) return null;
  const cut = { band: isCut(layout.band), box: isCut(layout.box) };
  return cut.band || cut.box ? cut : null;
}

/** The note under the rules text: which part is cut, and what helps. */
export function mutateCutNote(cut: MutateCut): string {
  const what = cut.band && cut.box ? "the band and the box" : cut.band ? "the band" : "the box";
  return `This text doesn't fit: even at the smallest size the card prints ${what} from its first line and cuts off the end. The band and the box share one size, as print sets them — shorten the text.`;
}
