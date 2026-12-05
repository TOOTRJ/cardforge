import { layoutRulesAt, rulesLadderPx, type RulesLayout, type RulesLayoutInput } from "@/lib/cards/rules-layout";
import { fromTopWhenOverflowing } from "@/lib/cards/rules-box";
import { showsPowerToughness, type PowerToughnessFace } from "@/lib/cards/card-display";
import { ptValue } from "@/lib/cards/stat-fit";
import { LEVELER, levelRangeLabel, parseLevelerText, type LevelerText } from "@/lib/cards/leveler";
import type { StationDrawing, StationValue } from "@/lib/cards/station-layout";
import type { FrameProfile, Rect, StatSlot } from "@/lib/cards/template-layout";
import type { SymbolStyle } from "@/lib/cards/symbol-style";
import { RULES_HD_WIDTH } from "@/lib/cards/typography";

// ---------------------------------------------------------------------------
// The LEVELER frame's text box (TODO 4.5e) — the `levels` anatomy of the ONE
// rules layout. Print's rule (owner decisions 3a / 4a, 2026-12-04): the box
// is THREE FIXED bands the master paints — the top band, then two LEVEL
// bands, each with its arrow and P/T plate; the bands never move with the
// text. This module decides, for both bake targets:
//
//   the sizes — the TOP band on its own, the two LEVEL bands at ONE shared
//               size (print: ROE #25 sets its top band near 62 px and both
//               level bands near 51; ROE #57's "Flying" is the same in both
//               level bands although one had room for more), each the
//               largest rung of the rules ladder — ceiling 68 px — at which
//               its bands hold their text;
//   the lines — every band's text is a box of lib/cards/rules-layout.ts
//               (layoutRulesAt) on its band's fixed rect, centred in it; the
//               holofoil stamp's arch a keep-out of the last band; a flavour
//               text (no printed leveler has one) closes the last band;
//   the values — each level's P/T on its plate (the profile's `pt` slot
//               moved down: the top band's is the card's own P/T, which the
//               renderers draw from that slot as on any frame) and each
//               arrow's two labels, "LEVEL" over the range.
//
// Nothing past the floor: text that a band can't hold at the smallest size
// is drawn at the floor, clipped (`clipped`) — set from the band's TOP, as
// every clipped box is (rules-box.ts fromTopWhenOverflowing: the clip takes
// the tail, never the first line) — and the creator says so
// (lib/creator/leveler-fit.ts). The result is the station's drawing type
// (lib/cards/station-layout.ts StationDrawing) with no pieces — the bands,
// arrows and plates are the master's pixels — so both renderers draw it
// through the station's one path.
//
// Pure and isomorphic. No renderer import.
// ---------------------------------------------------------------------------

const HD_W = RULES_HD_WIDTH.portrait;
const HD_H = 2100;
const ASPECT = 7 / 5;

const pct = (x0: number, y0: number, x1: number, y1: number): Rect => ({
  leftPct: (x0 / HD_W) * 100,
  topPct: (y0 / HD_H) * 100,
  widthPct: ((x1 - x0) / HD_W) * 100,
  heightPct: ((y1 - y0) / HD_H) * 100,
});

/** The vertical nudge of each label's ink in its box (em), fitted on the
 *  bake against print's ink centres (lib/cards/leveler.ts LEVELER.label):
 *  "LEVEL" and the range sit 2 and 5 px above them at the plates' −0.04. */
const WORD_VALUE_DY_EM = 0.03;
const RANGE_VALUE_DY_EM = 0.04;

export type LevelerLevelLayout = {
  /** "1–4" / "5+" (the arrow's en dash). */
  range: string;
  /** The P/T its plate prints ("2/2"), or null. */
  pt: string | null;
  /** The level's abilities (null when it has none). */
  text: RulesLayout | null;
};

export type LevelerLayout = {
  /** The top band's size and the level bands' shared size (HD px). */
  topSizePx: number;
  levelSizePx: number;
  /** The top band's text (null when it has none). */
  top: RulesLayout | null;
  /** The two levels, in order — fewer when the text holds fewer. */
  levels: LevelerLevelLayout[];
  /** True when a band's text doesn't fit at the floor (drawn clipped). */
  clipped: boolean;
};

export type LevelerLayoutInput = {
  profile: Pick<FrameProfile, "rules" | "symbolStyle" | "pt">;
  text: LevelerText;
  flavorText?: string | null;
  /** The card's type prints a P/T (a creature: showsPowerToughness) —
   *  without it no level's plate gets a value. */
  hasPt: boolean;
  /** The holofoil stamp's keep-out while the stamp is drawn. */
  stamp?: Rect | null;
};

function bandInput(input: LevelerLayoutInput, band: 0 | 1 | 2, rulesText: string, flavorText: string | null): RulesLayoutInput {
  const slot = input.profile.rules;
  const pad = slot.padPx ?? { x: 4, y: 0 };
  const padLeft = typeof pad === "function" ? 4 : "x" in pad ? pad.x : pad.left;
  const r = LEVELER.textRects[band];
  const keepOuts = band === 2 && input.stamp ? [input.stamp] : [];
  return {
    rulesText,
    flavorText,
    rect: pct(r.x0, r.y0, r.x1, r.y1),
    aspect: ASPECT,
    sizePct: slot.sizePct,
    ...(slot.lineHeight ? { lineHeight: slot.lineHeight } : {}),
    padPx: { x: padLeft, y: 0 },
    vAlign: "center",
    divider: true,
    ...(input.profile.symbolStyle ? { symbolStyle: input.profile.symbolStyle as SymbolStyle } : {}),
    ...(keepOuts.length ? { keepOuts } : {}),
  };
}

/** A band's input with its keep-outs (the stamp's arch) as FLOATS, from the
 *  band's top: the lines on the arch's rows end short of it where they are
 *  drawn. (A keep-out alone is only judged — a size step clears it; floats
 *  are placed with the lines, so from the top, where the breaks are made.) */
function archAsFloat(input: RulesLayoutInput): RulesLayoutInput {
  return { ...input, vAlign: "start", floats: [...(input.floats ?? []), ...(input.keepOuts ?? [])] };
}

/** One band at one size: as print sets it (centred, the stamp's arch a
 *  keep-out); where the arch refuses that size, the same text from the
 *  band's top — clear of the arch there (a short text centred on it reaches
 *  down to the arch, from the top it doesn't), else with the arch as a
 *  float — if that holds it. A band with no keep-out, or one the arch
 *  doesn't touch, is never changed. */
function bandAt(input: RulesLayoutInput, sizePx: number): RulesLayout {
  const plain = layoutRulesAt(input, sizePx);
  if (!plain.clipped || !input.keepOuts?.length) return plain;
  for (const alt of [{ ...input, vAlign: "start" as const }, archAsFloat(input)]) {
    const laid = layoutRulesAt(alt, sizePx);
    if (!laid.clipped) return laid;
  }
  return plain;
}

/** The largest ladder size at which every one of `inputs` holds its text at
 *  both targets — the stamped last band clearing the arch as bandAt says;
 *  the floor's layouts (clipped) when none does — a band that still
 *  overflows there set from its top (fromTopWhenOverflowing), never
 *  centred and cut at both ends, its lines short of the arch. (The mutate
 *  frame's band and box share it — TODO 4.7's mutate, lib/cards/mutate-layout.ts.) */
export function fitTogether(inputs: readonly RulesLayoutInput[], ladder: readonly number[]): { sizePx: number; layouts: RulesLayout[]; clipped: boolean } {
  let last: RulesLayout[] = [];
  let lastSize = ladder[ladder.length - 1]!;
  for (const sizePx of ladder) {
    const layouts = inputs.map((input) => bandAt(input, sizePx));
    last = layouts;
    lastSize = sizePx;
    if (layouts.every((layout) => !layout.clipped)) return { sizePx, layouts, clipped: false };
  }
  const final = last.map((layout, i) => {
    const fromTop = fromTopWhenOverflowing(layout);
    if (fromTop === layout) return layout;
    const input = inputs[i]!;
    return layoutRulesAt(input.keepOuts?.length ? archAsFloat(input) : fromTop.input, lastSize);
  });
  return { sizePx: lastSize, layouts: final, clipped: final.some((layout) => layout.clipped) };
}

/** The leveler box laid out (the module's header says how). */
export function levelerLayout(input: LevelerLayoutInput): LevelerLayout {
  const ladder = rulesLadderPx(input.profile.rules.sizePct, "portrait");
  const flavor = input.flavorText?.trim() ? input.flavorText : null;
  const levels = input.text.levels.slice(0, 2);
  // The flavour (no printed leveler has one) closes the box, as on any card:
  // in the LAST band — the top band's room is the Level up line's — or in
  // the top band of a card with no levels.
  const flavorBand = levels.length > 0 ? levels.length : 0;
  const hasTop = input.text.intro !== "" || (flavor !== null && flavorBand === 0);
  const top = hasTop ? fitTogether([bandInput(input, 0, input.text.intro, flavorBand === 0 ? flavor : null)], ladder) : null;
  const withText = levels.map((level, i) => {
    const bandFlavor = flavorBand === i + 1 ? flavor : null;
    return level.text === "" && bandFlavor === null ? null : bandInput(input, (i + 1) as 1 | 2, level.text, bandFlavor);
  });
  const shared = withText.some(Boolean) ? fitTogether(withText.filter((x): x is RulesLayoutInput => x !== null), ladder) : null;
  let next = 0;
  return {
    topSizePx: top?.sizePx ?? ladder[0]!,
    levelSizePx: shared?.sizePx ?? ladder[0]!,
    top: top?.layouts[0] ?? null,
    levels: levels.map((level, i) => ({
      range: levelRangeLabel(level),
      pt: input.hasPt && (level.power !== "" || level.toughness !== "") ? ptValue(level.power || null, level.toughness || null) : null,
      text: withText[i] ? shared!.layouts[next++]! : null,
    })),
    clipped: Boolean(top?.clipped) || Boolean(shared?.clipped),
  };
}

/** A slot centred on (cx, cy), `w` × `h` HD px. */
function centredRect(cx: number, cy: number, w: number, h: number): Rect {
  return pct(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
}

/** The values and text boxes of a laid-out leveler box (no pieces: the
 *  master paints the bands, arrows and plates). */
export function levelerDrawing(layout: LevelerLayout, profile: Pick<FrameProfile, "levels" | "pt">): StationDrawing {
  const inks = profile.levels ?? { textColorHex: "#000000", digitColorHex: "#000000" };
  const values: StationValue[] = [];
  const { label } = LEVELER;
  layout.levels.forEach((level, i) => {
    const word: StatSlot = {
      rect: centredRect(label.cx, label.wordCy[i]!, label.rangeInk.x1 - label.rangeInk.x0, 40),
      sizePct: label.wordPx / HD_W,
      colorHex: inks.digitColorHex,
      weight: 700,
      valueDyEm: WORD_VALUE_DY_EM,
    };
    values.push({ slot: word, value: "LEVEL" });
    const range: StatSlot = {
      rect: centredRect(label.cx, label.rangeCy[i]!, label.rangeInk.x1 - label.rangeInk.x0, 72),
      sizePct: label.rangePx / HD_W,
      colorHex: inks.digitColorHex,
      weight: 700,
      valueDyEm: RANGE_VALUE_DY_EM,
      inkSpanPct: { leftPct: (label.rangeInk.x0 / HD_W) * 100, rightPct: (label.rangeInk.x1 / HD_W) * 100 },
    };
    values.push({ slot: range, value: level.range });
    if (level.pt && profile.pt) {
      values.push({ slot: { ...profile.pt, rect: { ...profile.pt.rect, topPct: (LEVELER.ptTops[i + 1]! / HD_H) * 100 } }, value: level.pt });
    }
  });
  const texts = [layout.top, ...layout.levels.map((l) => l.text)].filter((t): t is RulesLayout => t !== null);
  return { pieces: [], values, texts, textColorHex: inks.textColorHex };
}

/** The card fields the leveler box reads. */
export type LevelerCard = PowerToughnessFace & {
  rulesText?: string | null;
  flavorText?: string | null;
};

/** cardLeveler's first half — the layout alone (what the preview
 *  memoises); null on every frame without `levels`. */
export function cardLevelerLayout(
  profile: Pick<FrameProfile, "rules" | "symbolStyle" | "pt" | "levels">,
  card: LevelerCard,
  stamp: Rect | null = null,
): LevelerLayout | null {
  if (!profile.levels) return null;
  return levelerLayout({
    profile,
    text: parseLevelerText(card.rulesText),
    flavorText: card.flavorText,
    hasPt: showsPowerToughness(card.cardType, card.subtypes, card.supertype),
    stamp,
  });
}

/**
 * The leveler box of a card on `profile`, laid out and ready to draw — null
 * on every frame without `levels`. What BOTH renderers call beside the
 * station's cardStation (one path draws either).
 */
export function cardLeveler(
  profile: Pick<FrameProfile, "rules" | "symbolStyle" | "pt" | "levels">,
  card: LevelerCard,
  stamp: Rect | null = null,
): { layout: LevelerLayout; drawing: StationDrawing } | null {
  const layout = cardLevelerLayout(profile, card, stamp);
  return layout ? { layout, drawing: levelerDrawing(layout, profile) } : null;
}
