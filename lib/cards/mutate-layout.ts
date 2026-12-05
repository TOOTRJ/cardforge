import { rulesLadderPx, type RulesLayout, type RulesLayoutInput } from "@/lib/cards/rules-layout";
import { drawnFloats, drawnStatInk, type DrawnStats } from "@/lib/cards/rules-box";
import { fitTogether } from "@/lib/cards/leveler-layout";
import { MUTATE, splitMutateText } from "@/lib/cards/mutate";
import type { StationDrawing } from "@/lib/cards/station-layout";
import type { FrameProfile, Rect } from "@/lib/cards/template-layout";
import type { SymbolStyle } from "@/lib/cards/symbol-style";
import { RULES_BOX_PAD_PX } from "@/lib/cards/typography";

// ---------------------------------------------------------------------------
// The MUTATE frame's text box (TODO 4.7's mutate; owner 2026-12-04) — the
// `mutate` anatomy of the ONE rules layout. Print's rule (60 printings
// measured, design-backup/mutate/research): the box is the master's — the
// see-through BAND at its top, the separator, the BOX under it, fixed
// whatever the text — and the text goes in by line:
//
//   the band — the card's Mutate line (its first line when it is one,
//              lib/cards/mutate.ts splitMutateText), on M15's rules columns,
//              centred in the band (print: always four lines, centred);
//   the box  — every other line and the flavour, centred in the box, its
//              lines out of the P/T plate and the stamp's arch the card
//              DRAWS (M15's own box keep-outs: rules-box.ts drawnStatInk);
//   the size — ONE for both (print: the band's and the box's line pitch are
//              the same on every card), the largest rung of the ladder at
//              which both hold their text at both targets, capped at
//              print's usual 62 px (owner answer 6) — the leveler's
//              fitTogether, and its rule for the box's corner: where the
//              plate or the arch ALONE refuses a size, the box is set from
//              its top, else with them as floats (its lines on their rows
//              break short of them, as print runs Dirge Bat's last line
//              beside the plate), before the size steps down. Measured on
//              the 34 printed cards: within one step of print's size, most
//              at 60–62 px (M15's step-only rule dropped IKO #84 to 50).
//
// A text with no Mutate line leaves the band empty (owner answer 4) — every
// line goes in the box — and the creator says so (lib/creator/mutate-fit.ts).
// Nothing past the floor: text neither part holds at the smallest size is
// drawn clipped, from its part's top (fromTopWhenOverflowing). The result is
// the station's drawing (StationDrawing) with no pieces and no values — the
// band and the separator are the master's pixels; the P/T is the profile's
// own corner slot, which the renderers draw as on any frame — so both
// renderers draw it through the station's one path, beside the leveler's.
//
// Pure and isomorphic. No renderer import.
// ---------------------------------------------------------------------------

const HD_W = 1500;
const HD_H = 2100;
const ASPECT = 7 / 5;

const pct = ({ x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }): Rect => ({
  leftPct: (x0 / HD_W) * 100,
  topPct: (y0 / HD_H) * 100,
  widthPct: ((x1 - x0) / HD_W) * 100,
  heightPct: ((y1 - y0) / HD_H) * 100,
});

export type MutateLayout = {
  /** The one size of both parts (HD px). */
  sizePx: number;
  /** The band's Mutate line, or null when the text opens with none. */
  band: RulesLayout | null;
  /** The box's lines and flavour, or null when there are none. */
  box: RulesLayout | null;
  /** True when a part's text doesn't fit at the floor (drawn clipped). */
  clipped: boolean;
};

/** The card fields the mutate box reads. */
export type MutateCard = {
  rulesText?: string | null;
  flavorText?: string | null;
};

type MutateProfile = FrameProfile;

function partInput(
  profile: MutateProfile,
  rect: Rect,
  rulesText: string,
  flavorText: string | null,
  /** The box's drawn badges (the band, far above them, gets none). */
  show: DrawnStats | null,
): RulesLayoutInput {
  const slot = profile.rules;
  const keepOuts = show ? drawnStatInk(profile, show, ASPECT) : [];
  const floats = show ? drawnFloats(show) : [];
  return {
    rulesText,
    flavorText,
    rect,
    aspect: ASPECT,
    sizePct: slot.sizePct,
    ...(slot.lineHeight ? { lineHeight: slot.lineHeight } : {}),
    // M15's print margins (its rules slot's padding: 4 / 0 px).
    padPx: slot.padPx ?? RULES_BOX_PAD_PX,
    vAlign: "center",
    divider: profile.flavorDivider !== false,
    ...(profile.symbolStyle ? { symbolStyle: profile.symbolStyle as SymbolStyle } : {}),
    ...(keepOuts.length ? { keepOuts } : {}),
    ...(floats.length ? { floats } : {}),
  };
}

/** The mutate box laid out (the module's header says how). */
export function mutateLayout(profile: MutateProfile, card: MutateCard, show: DrawnStats): MutateLayout {
  const ladder = rulesLadderPx(profile.rules.sizePct, "portrait");
  const { band, box } = splitMutateText(card.rulesText);
  const flavor = card.flavorText?.trim() ? card.flavorText : null;
  const parts: (RulesLayoutInput | null)[] = [
    band !== null ? partInput(profile, pct(MUTATE.textRects[0]), band, null, null) : null,
    box.trim() !== "" || flavor !== null ? partInput(profile, pct(MUTATE.textRects[1]), box, flavor, show) : null,
  ];
  const present = parts.filter((part): part is RulesLayoutInput => part !== null);
  if (present.length === 0) return { sizePx: ladder[0]!, band: null, box: null, clipped: false };
  const fitted = fitTogether(present, ladder);
  let next = 0;
  const [bandLaid, boxLaid] = parts.map((part) => (part ? fitted.layouts[next++]! : null));
  return { sizePx: fitted.sizePx, band: bandLaid ?? null, box: boxLaid ?? null, clipped: fitted.clipped };
}

/** The text boxes of a laid-out mutate box (no pieces, no values: the
 *  master paints the band and the separator; the P/T is the corner slot). */
export function mutateDrawing(layout: MutateLayout, profile: Pick<FrameProfile, "mutate">): StationDrawing {
  const texts = [layout.band, layout.box].filter((text): text is RulesLayout => text !== null);
  return { pieces: [], values: [], texts, textColorHex: profile.mutate?.textColorHex ?? "#000000" };
}

/** cardMutate's first half — the layout alone (what the preview memoises);
 *  null on every frame without `mutate`. */
export function cardMutateLayout(profile: MutateProfile, card: MutateCard, show: DrawnStats): MutateLayout | null {
  return profile.mutate ? mutateLayout(profile, card, show) : null;
}

/**
 * The mutate box of a card on `profile`, laid out and ready to draw — null
 * on every frame without `mutate`. What BOTH renderers call beside the
 * station's cardStation and the leveler's cardLeveler (one path draws them).
 * `show` is the card's drawn stats (rules-box.ts DrawnStats): the P/T plate
 * and the stamp's arch the box's lines keep out of, as on M15.
 */
export function cardMutate(
  profile: MutateProfile,
  card: MutateCard,
  show: DrawnStats,
): { layout: MutateLayout; drawing: StationDrawing } | null {
  const layout = cardMutateLayout(profile, card, show);
  return layout ? { layout, drawing: mutateDrawing(layout, profile) } : null;
}

/** The band's and the box's rects (card percents) — the creator's notes. */
export const MUTATE_TEXT_RECTS: readonly [Rect, Rect] = [pct(MUTATE.textRects[0]), pct(MUTATE.textRects[1])];
