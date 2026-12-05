import { blockHeightPx, layoutRulesAt, rulesLadderPx, type RulesLayout, type RulesLayoutInput } from "@/lib/cards/rules-layout";
import { caseSectionLines, classReminderLine, parseClassText, type ClassText } from "@/lib/cards/class-case";
import { CLASS_HEADER_PX, classHeaderArt } from "@/lib/cards/class-art";
import { flavorBarArt } from "@/lib/cards/flavor-bar";
import type { StationDrawing, StationPiece, StationValue } from "@/lib/cards/station-layout";
import type { FrameProfile, Rect } from "@/lib/cards/template-layout";
import type { SymbolStyle } from "@/lib/cards/symbol-style";
import { RULES_HD_WIDTH, RULES_TEXT } from "@/lib/cards/typography";

// ---------------------------------------------------------------------------
// The Class and Case frames' TEXT COLUMN laid out (TODO 4.5e; owner
// decisions 2026-12-04) — FrameProfile.classText. ONE layout for the whole
// column, at both bake targets, which both renderers only draw:
//
// A CLASS (decisions 4 and 5):
//   the reminder — print's reminder (lib/cards/class-case.ts) PINNED: 58 px,
//                 its two lines and its bar at the same place on every
//                 card, never smaller (every print measured: the bar at
//                 415–420 px, the lines on 317 / 374);
//   the levels  — level 1, then each later level under its HEADER (a frame
//                 piece 100 px tall: the rule, its chevron, the shade —
//                 lib/cards/class-art.ts — with the level's cost at the left
//                 and "Level N" at the right, 58 px whatever the levels'
//                 size); ONE size for every level's text, the station's
//                 rule for the air: the SAME air above and below every
//                 level's text, the largest size first at which that air is
//                 at least CLASS_LAYOUT.minAirPx (print sets a full card at
//                 a smaller size before it takes the air away: 20–38 px of
//                 ink air on the fullest prints, 53–76 px sizes); past the
//                 floor the levels share the column by their text.
// A CASE: the Case's own text, To solve and Solved — ONE size for the three,
//   a bar between each two (the flavor bar's picture, with the Case's own
//   gaps: print's line boxes sit 36 px above and 32 below it), the block
//   centred on CLASS_LAYOUT.caseCentreY (print's: 8–14 px under the
//   column's centre).
// The bars, headers and the header text are frame pieces and ink drawn by
// the station's drawing contract (StationDrawing: `pieces`, `values`,
// `texts`) — both renderers draw a class card's column through the code
// that draws a station card's bands. Every piece's box is EVEN in HD px.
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
const even = (px: number) => 2 * Math.round(px / 2);

/** Measured constants, HD px of a 1500 × 2100 card (BLB / BLC / MKM / TMT
 *  prints at 1500 × 2100, 2026-12-04; AFR's 2021 scans agree within 2–3 px). */
export const CLASS_LAYOUT = {
  /** The text column's paper on every master: 752–1385 × 237–1758. The
   *  headers span it (an even box: 752–1386). */
  column: { left: 752, right: 1386, top: 237, bottom: 1758 },
  /** The pinned reminder: 58 px (print's pitch 56.9), its first line box's
   *  top at 272 (print's baselines 317 / 374), its bar's top at 416 (print's
   *  4 px bar on rows 415–420). The levels start under the bar. */
  reminder: { sizePx: 58, top: 272, barTop: 416 },
  /** The flavor bar's thickness (RULES_TEXT.flavorBarPx), HD px. */
  barPx: RULES_TEXT.flavorBarPx,
  /** A level's header text: its cost at 52 px (print's discs ≈ 41 px: 0.785
   *  em), its "Level N" at 58 px (cap height 39–40 px), both on the
   *  header's row: the discs centred 51 px under the rule's top, "Level N"
   *  ending at 1355 px with its baseline 70 px under it. */
  header: { costPx: 52, costCentrePx: 51, levelPx: 58, levelRight: 1356, levelBaselinePx: 70 },
  /** The smallest air (HD px of line box) above and below a level's text a
   *  size is taken at; past it the next size down. Fitted on the 33 plain
   *  Class prints read (AFR, CLB, BLB, BLC, SOC; their oracle text through
   *  this layout): 20 px picks print's size within 1.7 px on average (8:
   *  2.6, 12: 2.2, 16: 1.9, 24 / 28: 1.8, 32: 2.0) — print sets a short
   *  card a size or two smaller than the air allows (BLB #6 at 65 px, ours
   *  70), never larger. */
  minAirPx: 20,
  /** A Case's gaps round each bar: line box to the bar's top, the bar's
   *  bottom to the next line box (print: 33–38 / 28–35, MKM #8 / #10 /
   *  #44 at 1500 × 2100). */
  caseBar: { abovePx: 36, belowPx: 32 },
  /** A Case's block is centred on this row (print's 1005–1012: MKM #8,
   *  #10, #45) with at least `caseEdgePx` to the column's ends — fitted on
   *  the 14 plain Case prints read (MKM, MKC, MBC): 24 px picks print's size
   *  within 1.2 px on average (12: 1.6, 36: 1.3, 48: 1.3, 60: 1.4). */
  caseCentreY: 1006,
  caseEdgePx: 24,
} as const;

/** A frame piece the renderers draw as the station's: an <img> of `href`
 *  stretched over `rect`, after the frame and under both finishes. */
export type ClassPiece = StationPiece & { kind: "header" | "bar" };
/** A header's "Level N", set by the stat fit in `slot`. */
export type ClassValue = StationValue;
/** The station's drawing contract: `texts` are the reminder, each level's
 *  (or each section's) text and each header's cost. */
export type ClassDrawing = StationDrawing;

export type ClassLayout = {
  sections: "levels" | "solve";
  /** The levels' (or sections') size, HD px. */
  sizePx: number;
  /** The air above and below every level's text (a Class), HD px. */
  airPx: number;
  /** True when no size holds every section's text (the floor is drawn). */
  clipped: boolean;
  /** Each level's (or section's) text, in order — null for an empty one.
   *  (Also among `drawing.texts`.) */
  sectionTexts: (RulesLayout | null)[];
  drawing: ClassDrawing;
};

/** The card fields the column reads. */
export type ClassCard = { rulesText?: string | null; flavorText?: string | null };

type Profile = Pick<FrameProfile, "rules" | "classText" | "symbolStyle">;

function slotColumn(profile: Profile): { left: number; right: number; padLeft: number } {
  const slot = profile.rules;
  const left = (slot.rect.leftPct / 100) * HD_W;
  const right = ((slot.rect.leftPct + slot.rect.widthPct) / 100) * HD_W;
  const pad = slot.padPx ?? { x: 4, y: 0 };
  const padLeft = typeof pad === "function" ? 4 : "x" in pad ? pad.x : pad.left;
  return { left, right, padLeft };
}

function inputFor(profile: Profile, rulesText: string, flavorText: string | null, y0: number, y1: number, vAlign: "start" | "center", sizePct?: number): RulesLayoutInput {
  const { left, right, padLeft } = slotColumn(profile);
  return {
    rulesText,
    flavorText,
    rect: pct(left, y0, right, y1),
    aspect: ASPECT,
    sizePct: sizePct ?? profile.rules.sizePct,
    ...(profile.rules.lineHeight ? { lineHeight: profile.rules.lineHeight } : {}),
    padPx: { x: padLeft, y: 0 },
    vAlign,
    divider: true,
    ...(profile.symbolStyle ? { symbolStyle: profile.symbolStyle as SymbolStyle } : {}),
  };
}

/** A block's height at a size: laid out in a box tall enough never to clip. */
function heightAt(profile: Profile, text: string, flavor: string | null, sizePx: number): number {
  if (!text.trim() && !flavor) return 0;
  return blockHeightPx(layoutRulesAt(inputFor(profile, text, flavor, 0, HD_H, "start"), sizePx), "hd");
}

function barPiece(colorHex: string, profile: Profile, y: number): ClassPiece {
  const { left, right, padLeft } = slotColumn(profile);
  const x0 = left + padLeft;
  const x1 = right - padLeft;
  const w = even((x1 - x0) * RULES_TEXT.flavorBarWidth);
  const bx = even((x0 + x1) / 2 - w / 2);
  return { kind: "bar", href: flavorBarArt(colorHex, w, CLASS_LAYOUT.barPx), rect: pct(bx, y, bx + w, y + CLASS_LAYOUT.barPx) };
}

// ---------------------------------------------------------------------------
// Class
// ---------------------------------------------------------------------------

/** The header pieces, cost and "Level N" of a level whose header starts at
 *  row `y` (even). */
function headerOf(profile: Profile, colorHex: string, y: number, cost: string, level: number): { piece: ClassPiece; cost: RulesLayout | null; value: ClassValue } {
  const { column, header } = CLASS_LAYOUT;
  const piece: ClassPiece = { kind: "header", href: classHeaderArt(colorHex, column.right - column.left), rect: pct(column.left, y, column.right, y + CLASS_HEADER_PX) };
  const costText = `${cost}:`;
  const costBox = { y0: y + header.costCentrePx - 40, y1: y + header.costCentrePx + 40 };
  const costLayout = cost.trim()
    ? layoutRulesAt(inputFor(profile, costText, null, costBox.y0, costBox.y1, "center", header.costPx / HD_W), header.costPx)
    : null;
  // "Level N": MPlantin at 58 px set against its right end, its baseline
  // `levelBaselinePx` under the rule — the value's box is the line's em
  // box around that baseline (the stat fit centres the em box).
  const em = header.levelPx;
  const baseline = y + header.levelBaselinePx;
  const box = { y0: baseline - Math.round(0.78 * em), y1: baseline + Math.round(0.22 * em) };
  const value: ClassValue = {
    value: `Level ${level}`,
    slot: {
      rect: pct(column.left + 400, box.y0, header.levelRight, box.y1),
      sizePct: em / HD_W,
      colorHex,
      font: "body",
      weight: 400,
      align: "end",
    },
  };
  return { piece, cost: costLayout, value };
}

type LevelBlock = { text: string; flavor: string | null };

function levelBlocks(text: ClassText, flavor: string | null): LevelBlock[] {
  const last = text.levels.length - 1;
  return text.levels.map((level, i) => ({ text: level.text, flavor: i === last ? flavor : null }));
}

function classAt(profile: Profile, text: ClassText, flavor: string | null, sizePx: number, colorHex: string): ClassLayout {
  const { column, reminder } = CLASS_LAYOUT;
  const blocks = levelBlocks(text, flavor);
  const top = text.reminder ? reminder.barTop + CLASS_LAYOUT.barPx : column.top;
  const region = column.bottom - top;
  const headers = (blocks.length - 1) * CLASS_HEADER_PX;
  const heights = blocks.map((b) => Math.ceil(heightAt(profile, b.text, b.flavor, sizePx)));
  const textTotal = heights.reduce((sum, h) => sum + h, 0);
  const air = (region - headers - textTotal) / (2 * blocks.length);
  return layClass(profile, text, blocks, heights, sizePx, air, colorHex, top);
}

function layClass(
  profile: Profile,
  text: ClassText,
  blocks: LevelBlock[],
  heights: number[],
  sizePx: number,
  air: number,
  colorHex: string,
  top: number,
): ClassLayout {
  const { reminder } = CLASS_LAYOUT;
  const pieces: ClassPiece[] = [];
  const values: ClassValue[] = [];
  const texts: RulesLayout[] = [];
  const sectionTexts: (RulesLayout | null)[] = [];
  let clipped = air < 0;
  if (text.reminder) {
    // The line as stored (print = stored: a case or spacing variant the
    // grammar reads as the reminder draws as typed).
    const lay = layoutRulesAt(inputFor(profile, classReminderLine(text), null, reminder.top, reminder.barTop, "start", reminder.sizePx / HD_W), reminder.sizePx);
    texts.push(lay);
    pieces.push(barPiece(colorHex, profile, reminder.barTop));
  }
  // Rows: each level's text box is its text and its air on both sides —
  // EVEN edges, the column's bottom the last box's.
  const a = Math.max(0, air);
  const share = air < 0 ? (CLASS_LAYOUT.column.bottom - top - (blocks.length - 1) * CLASS_HEADER_PX) / Math.max(1, heights.reduce((s, h) => s + h, 0)) : 1;
  let y = top;
  blocks.forEach((block, i) => {
    if (i > 0) {
      const level = text.levels[i]!;
      const head = headerOf(profile, colorHex, y, level.cost, level.level);
      pieces.push(head.piece);
      if (head.cost) texts.push(head.cost);
      values.push(head.value);
      y += CLASS_HEADER_PX;
    }
    const last = i === blocks.length - 1;
    const h = last ? CLASS_LAYOUT.column.bottom - y : even(air < 0 ? heights[i]! * share : heights[i]! + 2 * a);
    if (block.text.trim() || block.flavor) {
      const lay = layoutRulesAt(inputFor(profile, block.text, block.flavor, y, y + h, "center"), sizePx);
      if (lay.clipped) clipped = true;
      texts.push(lay);
      sectionTexts.push(lay);
    } else {
      sectionTexts.push(null);
    }
    y += h;
  });
  return { sections: "levels", sizePx, airPx: air, clipped, sectionTexts, drawing: { pieces, values, texts, textColorHex: colorHex } };
}

/** A Class's column laid out: the largest size at which every level's text
 *  has at least CLASS_LAYOUT.minAirPx above and below it (and nothing
 *  clips at either target); past that, the floor's layout with the air
 *  left (`clipped` only where its text overflows). */
export function classLayout(profile: Profile, card: ClassCard, colorHex: string, minAirPx: number = CLASS_LAYOUT.minAirPx): ClassLayout {
  const text = parseClassText(card.rulesText);
  const flavor = card.flavorText?.trim() ? card.flavorText : null;
  const ladder = rulesLadderPx(profile.rules.sizePct, "portrait");
  let last: ClassLayout | null = null;
  for (const sizePx of ladder) {
    const laid = classAt(profile, text, flavor, sizePx, colorHex);
    last = laid;
    if (laid.airPx >= minAirPx && !laid.clipped) return laid;
  }
  // Past the ladder's foot with less air than that: the floor, its levels
  // sharing what air there is (clipped only where the text itself is).
  return last!;
}

// ---------------------------------------------------------------------------
// Case
// ---------------------------------------------------------------------------

/** A Case's sections as the frame draws them: the Case's own text, To
 *  solve, Solved — each as stored, its words included, in the text's order
 *  (print's is To solve first); an empty one left out (and its bar with
 *  it). */
export function caseSections(rulesText: string | null | undefined): string[] {
  const s = caseSectionLines(rulesText);
  return [s.text, ...s.order.map((key) => s[key])]
    .filter((lines): lines is string[] => lines !== null)
    .map((lines) => lines.join("\n").trim())
    .filter((section) => section !== "");
}

function caseAt(profile: Profile, sections: string[], flavor: string | null, sizePx: number, colorHex: string, caseEdgePx: number): ClassLayout {
  const { column, caseBar, caseCentreY, barPx } = CLASS_LAYOUT;
  const last = sections.length - 1;
  const heights = sections.map((text, i) => Math.ceil(heightAt(profile, text, i === last ? flavor : null, sizePx)));
  const gap = caseBar.abovePx + barPx + caseBar.belowPx;
  const total = heights.reduce((sum, h) => sum + h, 0) + Math.max(0, sections.length - 1) * gap;
  const room = column.bottom - column.top - 2 * caseEdgePx;
  const clippedByRoom = total > room;
  let y = even(Math.min(Math.max(caseCentreY - total / 2, column.top + caseEdgePx), column.bottom - caseEdgePx - total));
  if (clippedByRoom) y = column.top + caseEdgePx;
  const pieces: ClassPiece[] = [];
  const texts: RulesLayout[] = [];
  let clipped = clippedByRoom;
  sections.forEach((text, i) => {
    if (i > 0) {
      pieces.push(barPiece(colorHex, profile, even(y + caseBar.abovePx)));
      y += gap;
    }
    const h = i === last ? Math.max(heights[i]!, 2) : heights[i]!;
    const y1 = Math.min(y + h, column.bottom - caseEdgePx);
    const lay = layoutRulesAt(inputFor(profile, text, i === last ? flavor : null, y, Math.max(y1, y + 2), "start"), sizePx);
    if (lay.clipped) clipped = true;
    texts.push(lay);
    y += h;
  });
  return { sections: "solve", sizePx, airPx: 0, clipped, sectionTexts: texts, drawing: { pieces, values: [], texts, textColorHex: colorHex } };
}

/** A Case's column laid out: the largest size at which the three sections
 *  and their bars fit the column (and nothing clips at either target). */
export function caseLayout(profile: Profile, card: ClassCard, colorHex: string, caseEdgePx: number = CLASS_LAYOUT.caseEdgePx): ClassLayout {
  const sections = caseSections(card.rulesText);
  const flavor = card.flavorText?.trim() ? card.flavorText : null;
  if (sections.length === 0 && !flavor) {
    return { sections: "solve", sizePx: rulesLadderPx(profile.rules.sizePct)[0]!, airPx: 0, clipped: false, sectionTexts: [], drawing: { pieces: [], values: [], texts: [], textColorHex: colorHex } };
  }
  const blocks = sections.length > 0 ? sections : [""];
  const ladder = rulesLadderPx(profile.rules.sizePct, "portrait");
  let last: ClassLayout | null = null;
  for (const sizePx of ladder) {
    last = caseAt(profile, blocks, flavor, sizePx, colorHex, caseEdgePx);
    if (!last.clipped) return last;
  }
  return last!;
}

/**
 * The Class or Case column of a card on `profile`, laid out and ready to
 * draw — null on every frame without `classText`. What BOTH renderers call
 * (beside cardStation), with the card's rules text and flavour as they
 * draw them.
 */
export function cardClassCase(profile: Profile, card: ClassCard): ClassLayout | null {
  const spec = profile.classText;
  if (!spec) return null;
  return spec.sections === "levels" ? classLayout(profile, card, spec.textColorHex) : caseLayout(profile, card, spec.textColorHex);
}
