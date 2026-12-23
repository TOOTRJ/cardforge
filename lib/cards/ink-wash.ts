// ---------------------------------------------------------------------------
// The INK WASH (TODO 4.36 part B): the black a frame lays over its own art —
// the Tarkir: Dragonstorm clan showcase's (TDM #327–376), whose art fades
// into the black body of the card that carries the type line, the rules
// and the P/T, and darkens behind the name. Print paints that black into
// each picture; a card made here has a picture painted for any frame, so
// the frame draws it: PipGlyph's own inline SVG `data:` URLs (the station
// pieces' and the white border's pattern, lib/cards/station-art.ts,
// lib/cards/white-border.ts). The SAME string is the preview's <img>, the
// bake's <img> and both finish masks' overlay: no bucket object, nothing
// for frameAssetPathsFor() to warm, nothing to promote.
//
// Pure, isomorphic and import-free (the build script and the sign-off
// sheet read it too): black fills and linear / radial gradients only —
// what a browser and resvg rasterise alike — each piece at an EVEN HD box
// (1500 × 2100), so it lands on whole px at the 750 px target too. A
// piece's opacity ramp is eased (a smoothstep in INK_WASH_STOPS stops):
// a straight ramp shows its two ends as edges on a flat picture.
// ---------------------------------------------------------------------------

/** A rect in card percents (lib/cards/template-layout.ts Rect's shape; this
 *  module stays import-free). */
export type InkWashRect = { leftPct: number; topPct: number; widthPct: number; heightPct: number };

/**
 * What a frame's ink wash draws (FrameProfile.inkWash), in HD px of a
 * 1500 × 2100 card. Code-owned: never part of the override schema.
 */
export type InkWashSpec = {
  /** The art carried down into the frame's black body: clear at `fromPx`,
   *  solid black at `toPx` — the master's first opaque row — and solid on
   *  to `toPx + INK_WASH_SEAM_PX`, under the master's edge (no seam). */
  bottom?: { fromPx: number; toPx: number };
  /** Behind the name and the cost, the card's whole width: black at
   *  `alpha` from the card's top edge down to `holdPx`, gone by `toPx`. */
  top?: { alpha: number; holdPx: number; toPx: number };
  /** …or a soft wash ROUND the name only (the sign-off sheet's
   *  alternative): an ellipse centred on (`cx`, `cy`), `rx` × `ry`, black
   *  at `alpha` in its middle, gone at its edge. */
  round?: { alpha: number; cx: number; cy: number; rx: number; ry: number };
};

/** One drawn piece: its SVG and its box on the card. */
export type InkWashPiece = { kind: "bottom" | "top" | "round"; href: string; rect: InkWashRect };

const W = 1500;
const H = 2100;
/** How far the bottom wash runs on, solid, under the master's first opaque
 *  row (HD px; even): the two edges never meet on a fraction of a px. */
export const INK_WASH_SEAM_PX = 4;
/** The eased ramp's stops (a smoothstep, 3t² − 2t³, sampled). */
export const INK_WASH_STOPS = 9;

const svgUrl = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
const round4 = (v: number) => Math.round(v * 10000) / 10000;
const smooth = (t: number) => t * t * (3 - 2 * t);
const rectOf = (x: number, y: number, w: number, h: number): InkWashRect => ({
  leftPct: (x / W) * 100,
  topPct: (y / H) * 100,
  widthPct: (w / W) * 100,
  heightPct: (h / H) * 100,
});
const even = (v: number, label: string) => {
  if (!Number.isInteger(v) || v % 2 !== 0) throw new Error(`ink wash: ${label} ${v} is not an even HD px`);
  return v;
};

/** The eased stops from opacity `a0` (offset 0) to `a1` (offset 1). */
function easedStops(a0: number, a1: number): string {
  let out = "";
  for (let i = 0; i < INK_WASH_STOPS; i += 1) {
    const t = i / (INK_WASH_STOPS - 1);
    out += `<stop offset="${round4(t)}" stop-color="#000" stop-opacity="${round4(a0 + (a1 - a0) * smooth(t))}"/>`;
  }
  return out;
}

const cache = new Map<string, InkWashPiece[]>();

/**
 * The pieces a frame's ink wash draws, top to bottom — none for a frame
 * without one. Throws on a box that isn't on even HD px (a profile's
 * mistake, caught by its unit test).
 */
export function inkWashPieces(spec: InkWashSpec | undefined): readonly InkWashPiece[] {
  if (!spec) return NO_PIECES;
  const id = JSON.stringify(spec);
  const hit = cache.get(id);
  if (hit) return hit;
  const pieces: InkWashPiece[] = [];
  if (spec.top) {
    const { alpha, holdPx, toPx } = spec.top;
    const h = even(toPx, "top.toPx");
    const hold = Math.min(Math.max(holdPx / h, 0), 1);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none">` +
      `<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="#000" stop-opacity="${round4(alpha)}"/>` +
      // The ramp from `hold` down: easedStops' offsets squeezed into it.
      easedStops(alpha, 0).replace(/offset="([\d.]+)"/g, (_, t: string) => `offset="${round4(hold + (1 - hold) * Number(t))}"`) +
      `</linearGradient></defs><rect width="${W}" height="${h}" fill="url(#t)"/></svg>`;
    pieces.push({ kind: "top", href: svgUrl(svg), rect: rectOf(0, 0, W, h) });
  }
  if (spec.round) {
    const { alpha, cx, cy, rx, ry } = spec.round;
    // The ellipse is the box's own (the gradient in its bounding box).
    const x = even(cx - rx, "round left");
    const y = even(cy - ry, "round top");
    const w = even(2 * rx, "round width");
    const h = even(2 * ry, "round height");
    if (x < 0 || y < 0 || x + w > W || y + h > H) throw new Error("ink wash: the round wash runs off the card");
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">` +
      `<defs><radialGradient id="r" cx="0.5" cy="0.5" r="0.5">` +
      easedStops(alpha, 0) +
      `</radialGradient></defs><rect width="${w}" height="${h}" fill="url(#r)"/></svg>`;
    pieces.push({ kind: "round", href: svgUrl(svg), rect: rectOf(x, y, w, h) });
  }
  if (spec.bottom) {
    const from = even(spec.bottom.fromPx, "bottom.fromPx");
    const to = even(spec.bottom.toPx, "bottom.toPx");
    const h = to - from + INK_WASH_SEAM_PX;
    const solid = round4((to - from) / h);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none">` +
      `<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1">` +
      easedStops(0, 1).replace(/offset="([\d.]+)"/g, (_, t: string) => `offset="${round4(solid * Number(t))}"`) +
      `<stop offset="1" stop-color="#000" stop-opacity="1"/>` +
      `</linearGradient></defs><rect width="${W}" height="${h}" fill="url(#b)"/></svg>`;
    pieces.push({ kind: "bottom", href: svgUrl(svg), rect: rectOf(0, from, W, h) });
  }
  cache.set(id, pieces);
  return pieces;
}

const NO_PIECES: readonly InkWashPiece[] = [];
