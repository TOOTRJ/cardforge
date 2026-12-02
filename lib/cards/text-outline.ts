// ---------------------------------------------------------------------------
// The on-art STROKE (TODO 4.36, the source-material frame): text set
// straight on the art with a round black stroke outside every glyph and pip
// — the name, the type line, the rules (their pips and the flavour bar) and
// the P/T. Print strokes ≈ 11 HD px round the ink, the same on every size
// (MAR #9 / #24 / #30, TLE #37 / #53, FCA #1 / #62, measured 2026-12-02 on
// Scryfall's PNGs at 1500 px: the dark run from the fill's edge to the art,
// mode 10–12 px).
//
// ONE description (TextOutline: its width in CARD px — cardPx's unit, 1 px
// of a 750 px card — and its colour), drawn as an OUTLINE LAYER under all of
// the slot's ink in both renderers:
//
//   - the bake (Satori → librsvg) strokes the slot's text black at the
//     outline's width (WebkitTextStroke: round joins, so the outline is the
//     ink grown by a disc, as print draws it) — FOUR strokes, the widest the
//     outline and three narrower ones under it (OUTLINE_STROKE_FRACTIONS):
//     cairo's stroker, like Skia's, leaves a HOLE round a contour tighter
//     than the stroke's half width (an i's dot, a period, a comma: measured
//     2026-12-02), and the narrower strokes fill it. Pips and the flavour bar
//     are black shapes with a box-shadow ring of the outline's width.
//   - the preview (the browser) draws the outline layer black
//     (`brightness(0)`) and grows it with a chain of zero-blur drop-shadows
//     whose offsets sum to a 16-sided polygon of the outline's radius (a
//     zonotope: OUTLINE_DIRECTIONS directions, OUTLINE_STEPS steps each) —
//     the same disc to 0.2 HD px, no holes, every glyph, pip and bar at
//     once. A browser's own text stroke mitres its corners (spikes on a V)
//     and leaves the same holes, and offset text-shadow copies comb a thin
//     serif: neither matches print.
//
// The two renderers draw the SAME outline: the bake's is the exact disc the
// preview's polygon approximates (tests/unit/cards/text-outline.test.ts holds
// the numbers; tests/parity holds the drawings). Pure, no imports beyond
// types.
// ---------------------------------------------------------------------------

/** A text outline: `px` card px (of a 750 px card — cardPx's unit) of
 *  `colorHex` round the ink. */
export type TextOutline = { px: number; colorHex: string };

/** The bake's strokes, as fractions of the outline's width: the outline
 *  itself and three narrower strokes that fill the holes the stroker leaves
 *  round a contour tighter than the widest (a dot whose radius is under the
 *  outline): each fills the ring [|R − h|, R + h] round a dot of radius R,
 *  and these four leave none for a dot of 1.5 HD px and up (the 42 px
 *  floor's i-dot is 2.3). */
export const OUTLINE_STROKE_FRACTIONS = [1, 0.68, 0.41, 0.18] as const;

/** The preview's polygon: this many directions over half a turn (a
 *  2 × OUTLINE_DIRECTIONS-gon) … */
export const OUTLINE_DIRECTIONS = 8;
/** … each its edge in this many equal steps (1.43 HD px for an 11 px
 *  outline: no gap a 2 px hairline could show through). */
export const OUTLINE_STEPS = 3;

/** The outline's radius in px on a card `cardWidthPx` wide (1 card px = 1
 *  px of a 750 px card), to the thousandth of a px. */
export function outlineRadiusPx(outline: TextOutline, cardWidthPx: number): number {
  return Math.round(((outline.px * cardWidthPx) / 750) * 1000) / 1000;
}

/** The bake's stroke WIDTHS in px on a card `cardWidthPx` wide, widest
 *  first (a stroke is drawn half outside the glyph: its width is twice the
 *  ring it adds). */
export function outlineStrokeWidthsPx(outline: TextOutline, cardWidthPx: number): number[] {
  const r = outlineRadiusPx(outline, cardWidthPx);
  return OUTLINE_STROKE_FRACTIONS.map((f) => Math.round(2 * r * f * 1000) / 1000);
}

/** The bake's outline as text copies (TextShadowCopy's stroke kind): one
 *  per stroke, widest first, unmoved — what the bands, the P/T and the
 *  rules box draw under their ink. */
export function outlineStrokeCopies(
  outline: TextOutline,
  cardWidthPx: number,
): { dx: number; dy: number; color: string; strokePx: number }[] {
  return outlineStrokeWidthsPx(outline, cardWidthPx).map((w) => ({ dx: 0, dy: 0, color: outline.colorHex, strokePx: w }));
}

/** The preview's drop-shadow steps as fractions of the outline's radius:
 *  OUTLINE_STEPS steps in each of OUTLINE_DIRECTIONS directions over half a
 *  turn, each step an edge of the polygon ÷ OUTLINE_STEPS. Their sum is the
 *  polygon's far corner from where the layer starts — `centre` is half of
 *  it, the shift that centres the polygon on the ink. */
export function outlinePolygonSteps(): { steps: { dx: number; dy: number }[]; centre: { dx: number; dy: number } } {
  // The polygon's edge for a unit circumradius: 2 sin(π / 2n) over n
  // directions (a 2n-gon).
  const edge = 2 * Math.sin(Math.PI / (2 * OUTLINE_DIRECTIONS));
  const step = edge / OUTLINE_STEPS;
  const steps: { dx: number; dy: number }[] = [];
  let sx = 0;
  let sy = 0;
  for (let k = 0; k < OUTLINE_DIRECTIONS; k += 1) {
    const a = (k * Math.PI) / OUTLINE_DIRECTIONS;
    const dx = step * Math.cos(a);
    const dy = step * Math.sin(a);
    for (let s = 0; s < OUTLINE_STEPS; s += 1) {
      steps.push({ dx, dy });
      sx += dx;
      sy += dy;
    }
  }
  return { steps, centre: { dx: sx / 2, dy: sy / 2 } };
}

/** `px` card px as the preview's card-width length (cardPx's `cqw`). */
function cqwOf(px: number): string {
  return `${Number(((px * 100) / 750).toFixed(5))}cqw`;
}

/**
 * The preview's outline layer style: its ink turned black (`brightness(0)`
 * keeps the alpha), grown by the drop-shadow chain, and moved back by half
 * the chain's sum so the polygon is centred on the ink — every length a
 * share of the card's width (cqw), so the outline is the bake's at every
 * editor size. The layer is a copy of the slot drawn UNDER it.
 */
export function outlineLayerStyle(outline: TextOutline): { filter: string; translate: string } {
  const { steps, centre } = outlinePolygonSteps();
  const r = outline.px;
  const shadows = steps.map((s) => `drop-shadow(${cqwOf(s.dx * r)} ${cqwOf(s.dy * r)} 0 ${outline.colorHex})`);
  return {
    filter: `brightness(0) ${shadows.join(" ")}`,
    translate: `${cqwOf(-centre.dx * r)} ${cqwOf(-centre.dy * r)}`,
  };
}

/** The circumradius of the preview's polygon (unit outline): the steps'
 *  span from the centre to a corner — 1 by construction (a test holds it). */
export function outlinePolygonRadius(): number {
  const { steps, centre } = outlinePolygonSteps();
  // The corner reached by every step of the first half of the directions.
  const half = steps.slice(0, (OUTLINE_DIRECTIONS / 2) * OUTLINE_STEPS);
  const corner = half.reduce((acc, s) => ({ dx: acc.dx + s.dx, dy: acc.dy + s.dy }), { dx: 0, dy: 0 });
  return Math.hypot(corner.dx - centre.dx, corner.dy - centre.dy);
}
