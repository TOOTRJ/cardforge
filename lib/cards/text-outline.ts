// ---------------------------------------------------------------------------
// The on-art STROKE (TODO 4.36, the source-material frame): text set
// straight on the art with a round black stroke outside every glyph and pip
// — the name, the type line, the rules (their pips; never the flavour bar,
// a faint divider) and the P/T. Print strokes ≈ 11 HD px round the ink, the same on every size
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
//     2026-12-02), and the narrower strokes fill it. Pips are black discs
//     with a box-shadow ring of the outline's width.
//   - the preview (the browser) draws a copy of the slot under it through
//     an SVG filter (outlineFilter): the copy's alpha (`SourceAlpha`) grown
//     into a regular OCTAGON of the outline's radius — offset copies merged
//     along four segments (the two axes: a square; the two diagonals: a
//     diamond), whose Minkowski sum is the octagon — flooded with the
//     outline's colour: every glyph, pip and bar at once,
//     no holes, within 4.2 % of the radius of the bake's disc (± 0.46 HD px
//     at the frame's 11 px). Its lengths are fractions of the filtered box
//     (`primitiveUnits="objectBoundingBox"`), so the outline scales with the
//     card at every editor size. NOT a CSS filter: Chromium floors a CSS
//     `drop-shadow()`'s offset to a whole CSS px (measured 2026-12-02: 0.9 px
//     → 0 at any device scale) — a polygon of drop-shadows collapsed to a
//     shifted copy at every preview size — and a chain of them repainted
//     seven times slower; nor `feMorphology` for the square (its radius is
//     rounded to whole device px: the outline came out 0.4 HD px thin). A browser's own text stroke mitres its corners
//     (spikes on a V) and leaves the same holes, and offset text-shadow
//     copies comb a thin serif: neither matches print.
//
// The two renderers draw the SAME outline: the bake's is the exact disc the
// preview's octagon approximates (tests/unit/cards/text-outline.test.ts holds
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

/** The preview's octagon: its apothem as a share of the outline's radius —
 *  midway between the circle's (1) and its inscribed octagon's (cos π/8),
 *  so the octagon is the disc to + 4.2 % / − 3.8 % of the radius. */
export const OUTLINE_OCTAGON_APOTHEM = (1 + Math.cos(Math.PI / 8)) / 2;
/** The offset copies along each of the octagon's four segments: 2³, by
 *  doubling (three merges a segment) — 1.25 HD px apart at the frame's 11 px
 *  (the square's and the diamond's edges are one length). */
export const OUTLINE_SEGMENT_COPIES = 8;

/** The octagon as a square of half side `square` dilated by a diamond of
 *  half diagonal `diamond` (both in the outline's px): a REGULAR octagon
 *  (the diamond's edges, √2 × its half diagonal, as long as the square's). */
export function outlineOctagon(radius: number): { square: number; diamond: number; apothem: number } {
  const apothem = radius * OUTLINE_OCTAGON_APOTHEM;
  const square = apothem / (1 + Math.SQRT2);
  return { square, diamond: Math.SQRT2 * square, apothem };
}

/** The preview's outline filter for one box (an SVG `<filter>` with
 *  `primitiveUnits="objectBoundingBox"`): every length a fraction of the
 *  filtered box — its width for x, its height for y. */
export type OutlineFilter = {
  /** The filter region round the box (fractions of it). */
  region: { x: number; y: number; width: number; height: number };
  /** Each `feOffset` in turn, from the layer's alpha — a `merge` step
   *  merges its result over the image it moved (a copy more), the others
   *  move the image (a segment's centring). */
  offsets: { dx: number; dy: number; merge: boolean }[];
  colorHex: string;
};

/**
 * The preview's outline filter for a box `box` (its rect, % of the card's
 * width and height) on a card `cardAspect` wide (width ÷ height: 5 / 7
 * portrait): the outline's card px (of the card's WIDTH, cardPx's unit) as
 * fractions of the box.
 */
export function outlineFilter(
  outline: TextOutline,
  box: { widthPct: number; heightPct: number },
  cardAspect: number,
): OutlineFilter {
  const fx = (px: number) => Number((px / 750 / (box.widthPct / 100)).toFixed(7));
  const fy = (px: number) => Number((((px / 750) * cardAspect) / (box.heightPct / 100)).toFixed(7));
  const { square, diamond } = outlineOctagon(outline.px);
  const offsets: OutlineFilter["offsets"] = [];
  // Each segment: [−half, half] along (ux, uy) — the square's two axes, its
  // half side; the diamond's two diagonals, half its half diagonal in x and y.
  for (const [ux, uy, half] of [
    [1, 0, square],
    [0, 1, square],
    [1, 1, diamond / 2],
    [1, -1, diamond / 2],
  ] as const) {
    const step = (2 * half) / (OUTLINE_SEGMENT_COPIES - 1);
    offsets.push({ dx: fx(-half * ux), dy: fy(-half * uy), merge: false });
    for (let k = 1; k < OUTLINE_SEGMENT_COPIES; k *= 2) offsets.push({ dx: fx(step * k * ux), dy: fy(step * k * uy), merge: true });
  }
  // Room round the box for the outline (twice it: the octagon and the
  // filter's own edge).
  const mx = fx(2 * outline.px);
  const my = fy(2 * outline.px);
  return {
    region: { x: -mx, y: -my, width: Number((1 + 2 * mx).toFixed(7)), height: Number((1 + 2 * my).toFixed(7)) },
    offsets,
    colorHex: outline.colorHex,
  };
}
