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
//     2026-12-02), and the narrower strokes fill it. A pip is a black disc
//     grown by the outline (a disc of its own: a box-shadow spread is a
//     stroke Satori's overflow mask cuts square), and renderPng drops that
//     mask from a stroked text (lib/render/satori-png.ts unmaskStrokedText)
//     — so a stroked copy is clipped only where the ink is, by the box.
//   - the preview (the browser) draws ONE copy of the slot under it, its
//     text in the outline's colour with ZERO-BLUR TEXT-SHADOWS on concentric
//     rings filling the outline's disc (outlineShadowRings: no point of it
//     further than 1.2 HD px from a copy, so no hairline or serif shows a
//     gap), and each pip as a
//     grown disc (outlineRingCss) — the same in every engine at every device
//     scale, a frame's paint at DPR 2 in Chromium and WebKit. Not a stroke
//     (Chromium mitres a text stroke's corners whatever `stroke-linejoin`
//     says: a spike on every V; its text-shadow never carries a stroke), not
//     a CSS `drop-shadow()` chain (Chromium floors its offset to a whole CSS
//     px: 0.9 → 0) and not an SVG filter (WebKit drew it ~25 CSS px off and
//     1.5× too big at DPR 2; slow to repaint — 2026-12-02).
//
// The two renderers draw the SAME outline: the bake's is the exact disc the
// preview's rings fill to within 0.1 HD px (tests/unit/cards/text-outline.test.ts
// holds the numbers; tests/parity the drawings; tests/parity/outline-engines.parity.spec.ts
// the preview's place in WebKit and Chromium at DPR 2). Pure, no imports
// beyond types.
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

/** The preview's rings: no two neighbouring rings further apart than this
 *  many card px (of 750) … */
export const OUTLINE_RING_STEP = 0.8;
/** … nor two neighbouring copies on a ring: every point of the disc within
 *  0.6 card px (1.2 HD px) of a copy — under half the thinnest hairline the
 *  rules text sets at its floor, so no serif or hairline shows a gap. */
export const OUTLINE_RING_SPACING = 1;

/** The preview's copies of the text, in card px from the ink: concentric
 *  rings of radius R·k/K (k = 1 … K, K = ceil(R ÷ the ring step)), each
 *  with as many points as keep them the spacing apart (at least six), the
 *  odd rings half a step round — their union with the ink is the outline's
 *  disc (its edge within 0.1 HD px of the bake's at 11). */
export function outlineShadowRings(outline: TextOutline): { dx: number; dy: number }[] {
  const r = outline.px;
  const rings = Math.ceil(r / OUTLINE_RING_STEP);
  const out: { dx: number; dy: number }[] = [];
  for (let k = 1; k <= rings; k += 1) {
    const rho = (r * k) / rings;
    const n = Math.max(6, Math.ceil((2 * Math.PI * rho) / OUTLINE_RING_SPACING));
    const phase = k % 2 ? 0.5 : 0;
    for (let i = 0; i < n; i += 1) {
      const a = (2 * Math.PI * (i + phase)) / n;
      out.push({ dx: Number((rho * Math.cos(a)).toFixed(4)), dy: Number((rho * Math.sin(a)).toFixed(4)) });
    }
  }
  return out;
}

/** `px` card px as the preview's card-width length (cardPx's `cqw`). */
function cqwOf(px: number): string {
  return `${Number(((px * 100) / 750).toFixed(4))}cqw`;
}

/** The preview's outline layer's text-shadow: the rings, zero blur, in the
 *  outline's colour, every length a share of the card's width (cqw) so the
 *  outline is the bake's at every editor size. */
export function outlineTextShadowCss(outline: TextOutline): string {
  return outlineShadowRings(outline)
    .map((p) => `${cqwOf(p.dx)} ${cqwOf(p.dy)} 0 ${outline.colorHex}`)
    .join(", ");
}

/** The outline's radius as the preview's card-width length: how far a pip's
 *  disc grows in the outline layer. */
export function outlineRingCss(outline: TextOutline): string {
  return cqwOf(outline.px);
}
