// ---------------------------------------------------------------------------
// mh2-sketch-layouts.mjs — the Modern Horizons 2 SKETCH showcase on two
// LAYOUTS (TODO 4.67's follow-ups): the sketch aftermath (`mh2sketchaftermath`,
// MH2 #376 Road // Ruin) and the sketch saga (`mh2sketchsaga`, MH2 #380
// Urza's Saga). DATA and pure pixel functions for
// scripts/build-mh2-sketch-layout-frames.mjs (and its unit test).
//
// Neither Card Conjurer nor MSE draws either: Card Conjurer's 'Sketch Cards
// (MH2)' pack (packMH2.js) has the regular frame alone. Print shows each as
// the pack's OWN drawing — its bars with their end caps and ink, its text
// box, its frame field and window outline — laid out on the layout's
// geometry, which is the regular layout's (print measured against the
// published `aftermath` and `saga` masters at 1500 × 2100: within 3 px on
// every edge). So each master is a RE-CUT of the published sketch master of
// its key (`mh2sketch/<k>`: Card Conjurer's pack through the importer, its
// tones applied), every pixel the sketch master's — moved, never redrawn,
// never resampled — onto the published layout master's geometry, which
// gives the masks (its alpha and the shapes of its pieces).
//
// The aftermath (MH2 #376, read 2026-12-05 on Scryfall's PNG at 1500 × 2100;
// the layout master `aftermath/<k>` within 3 px of it on every edge):
//   • the TOP half is the sketch card with rows cut — the title bar and the
//     window's top 467 rows as drawn (0–703), the type bar band and the
//     box's top moved up 462 px (1166–1489 → 704–1027: the type bar lands on
//     print's 708–864, the box's paper from 864), and the box's foot with
//     the field's rounded corners beside it moved up 812 px (1840–1947 →
//     1028–1135), so the box shuts and the side fields round off where
//     print's do (1040–1085); the black band between the halves (1136–1142,
//     the part-colour seam at 1140) is the border's black.
//   • the BOTTOM half is a sideways sketch card: read with the card turned
//     a quarter, its title bar, window, type bar and box are the sketch
//     card's own rows, their columns cut in the middle (each piece keeps
//     both its ends — the bars' caps, the box's and window's corners — and
//     loses 575 / 533 columns of its straight run), turned a quarter
//     clockwise into place. The pieces' outline is the layout master's (its
//     turned bars' caps, its box's and window's corners: everything outside
//     them black, as print's border is), its window the layout master's.
//   • the two side fields of the bottom half (print's rounded "D" beside the
//     box and the title bar) are the sketch card's own side field, through
//     the layout master's D.
// ---------------------------------------------------------------------------

/** The masters' size. */
export const W = 1500;
export const H = 2100;

/** The keys built for both templates (the layout masters' keys). */
export const SKETCH_LAYOUT_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "c"]);

// ---------------------------------------------------------------------------
// The aftermath
// ---------------------------------------------------------------------------

export const AFTERMATH_TEMPLATE = "mh2sketchaftermath";

/** The TOP half: rows of the sketch master copied whole (all columns),
 *  [from, to) → dst. */
export const AFTERMATH_TOP_ROWS = Object.freeze([
  Object.freeze({ from: 0, to: 704, dst: 0 }),
  Object.freeze({ from: 1166, to: 1490, dst: 704 }),
  Object.freeze({ from: 1840, to: 1948, dst: 1028 }),
]);
/** The top half's box: the paper of the second block cross-faded into the
 *  third's over `fade` rows each side of the join (1028), inside the box's
 *  columns — the sketch box's paper is lighter at its top than near its foot.
 *  The columns outside are the side fields (AFTERMATH_TOP_SIDES). */
export const AFTERMATH_TOP_JOIN = Object.freeze({ row: 1028, fade: 14, x0: 108, x1: 1392 });
/** The top half's side fields below the type bar: the sketch master's own
 *  field at the same rows (beside its window), cut where the layout master's
 *  field rounds off into the black band (print's D: 1040–1085). Columns
 *  outside [x0, x1), rows [from, to). */
export const AFTERMATH_TOP_SIDES = Object.freeze({ x0: 100, x1: 1400, from: 870, to: 1136 });
/** The black band between the halves (the border's black) — the part-colour
 *  seam (AFTERMATH_PART_SEAM, 1140) runs through it. */
export const AFTERMATH_BAND = Object.freeze({ from: 1136, to: 1143 });

/**
 * The BOTTOM half, read with the card turned a quarter counter-clockwise:
 * a card point (x, y) is the turned card's (u, v) = (y − y0, flip − x). Each
 * band of the turned card's rows takes the sketch master's row v + dy, and
 * its columns through one of two maps (`bar`: the bars, which reach past the
 * window and box by their caps; `body`: the window and the box): u below
 * `split` → x = u + left, else x = u + right — each piece's two ends kept,
 * the middle of its straight run cut.
 *
 * Turned card rows (print = the layout master within 3 px):
 *   80–247    the title bar (sketch rows 69–236: its outline from 84)
 *   248–670   the window (sketch 237–659: see-through; its sides the sketch
 *             window's pinline and outlines)
 *   671–832   the type bar (sketch 1166–1327: the window's bottom outline,
 *             the bar, its double bottom stroke — print's 670–832)
 *   833–1104  the box's top (sketch 1328–1599)
 *   1105–1411 the box's foot (sketch 1653–1959: 53 rows of paper cut)
 * Turned card columns: the bars u 9–816 (layout master 1145–1952); the
 * window and box u 30–797 (1166–1933), their pinline from u 30 (sketch
 * x 94, print's red rim from 1166), their see-through from u 48 (sketch
 * 112; print 1184).
 */
export const AFTERMATH_BOTTOM = Object.freeze({
  y0: 1136,
  flip: 1499,
  /** The first card row of the bottom half (below the black band). */
  fromRow: 1143,
  maps: Object.freeze({
    bar: Object.freeze({ split: 413, left: 51, right: 620, fade: 16 }),
    body: Object.freeze({ split: 413, left: 64, right: 607, fade: 16 }),
  }),
  bands: Object.freeze([
    Object.freeze({ v: [80, 248], dy: -11, map: "bar", caps: true }),
    Object.freeze({ v: [248, 671], dy: -11, map: "body" }),
    Object.freeze({ v: [671, 833], dy: 495, map: "bar", caps: true }),
    Object.freeze({ v: [833, 1105], dy: 495, map: "body" }),
    Object.freeze({ v: [1105, 1412], dy: 548, map: "body" }),
  ]),
  /** The pieces' columns (card x): between these the turned pieces; outside
   *  them the two side fields (the D's). */
  piecesX: Object.freeze([100, 1408]),
  /** The side fields' texture: the sketch master's own side field, the same
   *  columns, `dy` rows up (sketch rows 243–1199 for card rows 1143–2099:
   *  the straight field beside the window). */
  sideFieldDy: -900,
  /** The bars' caps: between the layout master's outline and the sketch
   *  cap's ink (the first pixel darker than `ink` luma, at most `reach` px
   *  in) the bar's rim — the key's rim colour (RIM_SAMPLE), as print rings
   *  each turned cap. */
  caps: Object.freeze({ ink: 90, reach: 30 }),
});
/** The key's rim colour: the per-channel median of the sketch master's box
 *  foot rim (its pinline colour under the box's bottom outline). */
export const RIM_SAMPLE = Object.freeze({ x0: 300, x1: 1200, y0: 1940, y1: 1946 });

/** A layout master's piece outline per column, over rows [fromRow, toRow):
 *  the first and last row the master draws anything but its border's black
 *  on (max channel > `ink`) — the turned bars' caps, the box's and window's
 *  corners, the side fields' D (a window lies between its rims; the card's
 *  cut corners are not drawn). Returns Int16Array tops / bottoms (−1 =
 *  nothing in that column). Pure. */
export function pieceExtents(layout, width = W, fromRow = AFTERMATH_BOTTOM.fromRow, toRow = H, ink = 30) {
  const tops = new Int16Array(width).fill(-1);
  const bottoms = new Int16Array(width).fill(-1);
  for (let x = 0; x < width; x += 1) {
    for (let y = fromRow; y < toRow; y += 1) {
      const o = (y * width + x) * 4;
      const drawn = layout[o + 3] >= 128 && Math.max(layout[o], layout[o + 1], layout[o + 2]) > ink;
      if (!drawn) continue;
      if (tops[x] < 0) tops[x] = y;
      bottoms[x] = y;
    }
  }
  return { tops, bottoms };
}

/** The sketch master's column for a turned column `u` through a map. */
export function turnedSourceX(u, map) {
  return u < map.split ? u + map.left : u + map.right;
}

/** The per-channel median of a rect of an RGBA buffer. Pure. */
export function medianColour(buf, width, { x0, x1, y0, y1 }) {
  const ch = [[], [], []];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) ch[c].push(buf[o + c]);
    }
  }
  return ch.map((v) => {
    v.sort((a, b) => a - b);
    return v[v.length >> 1];
  });
}

/** The per-channel median of a rect's pixels whose luma lies between two
 *  of its luma percentiles [lo, hi] — a hatched field's stroke colour. */
export function inkColour(buf, width, { x0, x1, y0, y1 }, [lo, hi]) {
  const px = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const o = (y * width + x) * 4;
      px.push([luma(buf, o), buf[o], buf[o + 1], buf[o + 2]]);
    }
  }
  const ls = px.map((p) => p[0]).sort((a, b) => a - b);
  const at = (q) => ls[Math.min(ls.length - 1, Math.floor((q / 100) * ls.length))];
  const [a, b] = [at(lo), at(hi)];
  const sel = px.filter((p) => p[0] >= a && p[0] <= b);
  return [1, 2, 3].map((c) => {
    const v = sel.map((p) => p[c]).sort((m, n) => m - n);
    return v[v.length >> 1];
  });
}

const luma = (b, o) => 0.299 * b[o] + 0.587 * b[o + 1] + 0.114 * b[o + 2];
/** A sketch cap's ink: darker than `ink` luma, but not the master's own
 *  border black (max channel ≤ 8), which the bars' ends can reach. */
const isCapInk = (b, o, ink) => luma(b, o) < ink && Math.max(b[o], b[o + 1], b[o + 2]) > 8;
/** The coverage of a layout master's outline pixel: its rim ramps into the
 *  border's black. */
const edgeCover = (b, o) => Math.min(1, Math.max(b[o], b[o + 1], b[o + 2]) / 96);

/**
 * The aftermath master of one key: `sketch` = the published mh2sketch/<k>
 * (RGBA, W × H), `layout` = the published aftermath master (RGBA: its alpha
 * and its pieces' outline — the same on every key). Returns a new RGBA
 * buffer and the pixel counts per step. Pure.
 */
export function composeSketchAftermath(sketch, layout, width = W, height = H) {
  if (sketch.length !== width * height * 4 || layout.length !== width * height * 4) throw new Error("composeSketchAftermath: not W × H RGBA");
  const out = Buffer.alloc(width * height * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255; // the border's black, opaque
  const counts = { top: 0, join: 0, topSides: 0, band: 0, pieces: 0, caps: 0, sideFields: 0 };
  // 1. The top half: whole rows.
  for (const { from, to, dst } of AFTERMATH_TOP_ROWS) {
    sketch.copy(out, dst * width * 4, from * width * 4, to * width * 4);
    counts.top += (to - from) * width;
  }
  //    …the box's two blocks cross-faded at their join…
  const J = AFTERMATH_TOP_JOIN;
  const [, second, third] = AFTERMATH_TOP_ROWS;
  for (let y = J.row - J.fade; y < J.row + J.fade; y += 1) {
    const w = (y - (J.row - J.fade) + 0.5) / (2 * J.fade);
    const a = y - second.dst + second.from;
    const b = y - third.dst + third.from;
    for (let x = J.x0; x < J.x1; x += 1) {
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c += 1) out[o + c] = Math.round(sketch[(a * width + x) * 4 + c] * (1 - w) + sketch[(b * width + x) * 4 + c] * w);
      counts.join += 1;
    }
  }
  //    …and the side fields: the sketch's own, rounded off as the layout's.
  const S = AFTERMATH_TOP_SIDES;
  const top = pieceExtents(layout, width, S.from, S.to);
  for (let x = 0; x < width; x += 1) {
    if (x >= S.x0 && x < S.x1) continue;
    for (let y = S.from; y < S.to; y += 1) {
      const o = (y * width + x) * 4;
      const inside = top.bottoms[x] >= 0 && y <= top.bottoms[x];
      const cover = !inside ? 0 : y === top.bottoms[x] ? edgeCover(layout, o) : 1;
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(sketch[o + c] * cover);
      out[o + 3] = 255;
      counts.topSides += 1;
    }
  }
  // 2. The band: black (already).
  counts.band = (AFTERMATH_BAND.to - AFTERMATH_BAND.from) * width;
  // 3. The bottom half.
  const B = AFTERMATH_BOTTOM;
  const rim = medianColour(sketch, width, RIM_SAMPLE);
  const { tops, bottoms } = pieceExtents(layout, width, B.fromRow, height);
  const bandOf = new Array(B.flip + 1).fill(null);
  for (const band of B.bands) for (let v = band.v[0]; v < band.v[1]; v += 1) bandOf[v] = band;
  for (let x = 0; x < width; x += 1) {
    if (tops[x] < 0) continue;
    const inPieces = x >= B.piecesX[0] && x < B.piecesX[1];
    const band = inPieces ? bandOf[B.flip - x] : null;
    if (inPieces && !band) continue;
    const src = (y) => {
      if (!inPieces) return ((y + B.sideFieldDy) * width + x) * 4;
      const sx = turnedSourceX(y - B.y0, B.maps[band.map]);
      const sy = B.flip - x + band.dy;
      if (sx < 0 || sx >= width || sy < 0 || sy >= height) return -1;
      return (sy * width + sx) * 4;
    };
    // A bar's cap: from each end of the column inward to the sketch cap's ink.
    let capTop = tops[x] - 1;
    let capBottom = bottoms[x] + 1;
    if (band?.caps) {
      for (let y = tops[x]; y < tops[x] + B.caps.reach && y <= bottoms[x]; y += 1) {
        const s = src(y);
        if (s >= 0 && isCapInk(sketch, s, B.caps.ink)) break;
        capTop = y;
      }
      for (let y = bottoms[x]; y > bottoms[x] - B.caps.reach && y >= tops[x]; y -= 1) {
        const s = src(y);
        if (s >= 0 && isCapInk(sketch, s, B.caps.ink)) break;
        capBottom = y;
      }
    }
    for (let y = tops[x]; y <= bottoms[x]; y += 1) {
      const o = (y * width + x) * 4;
      const cover = y === tops[x] || y === bottoms[x] ? edgeCover(layout, o) : 1;
      if (y <= capTop || y >= capBottom) {
        for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(rim[c] * cover);
        counts.caps += 1;
        continue;
      }
      const s = src(y);
      if (s < 0) continue;
      // Across a map's cut, its two sides cross-faded (the paper's shading
      // differs from one end of the sketch's run to the other).
      const map = inPieces ? B.maps[band.map] : null;
      const u = y - B.y0;
      if (map && Math.abs(u - map.split + 0.5) < map.fade) {
        const w = (u - (map.split - map.fade) + 0.5) / (2 * map.fade);
        const sy = B.flip - x + band.dy;
        const a = (sy * width + (u + map.left)) * 4;
        const b = (sy * width + (u + map.right)) * 4;
        for (let c = 0; c < 3; c += 1) out[o + c] = Math.round((sketch[a + c] * (1 - w) + sketch[b + c] * w) * cover);
        counts.pieces += 1;
        continue;
      }
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(sketch[s + c] * cover);
      if (inPieces) counts.pieces += 1;
      else counts.sideFields += 1;
    }
  }
  // 4. The alpha: the layout master's (its window, the card corners) from
  //    the band down; the sketch master's above (the same window rows and
  //    corners — the build checks the two agree).
  for (let y = AFTERMATH_BAND.from; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      out[o + 3] = layout[o + 3];
      if (out[o + 3] === 0) out[o] = out[o + 1] = out[o + 2] = 0;
    }
  }
  return { out, counts };
}

// ---------------------------------------------------------------------------
// The saga
// ---------------------------------------------------------------------------

export const SAGA_TEMPLATE = "mh2sketchsaga";

/**
 * The saga's SOURCE per key: the published sketch master of the key, but
 * the colourless key — the land frame, as the saga's own `c` is (the only
 * printed colourless saga is a land, MH2 Urza's Saga, and #380 prints the
 * sketch pack's warm-grey LAND frame): Card Conjurer's mh2/l.png from the
 * pinned commit, which the importer never published (no land prints the
 * sketch spell frame).
 */
export const SAGA_SKETCH_SOURCE = Object.freeze({
  w: Object.freeze({ published: "mh2sketch/w" }),
  u: Object.freeze({ published: "mh2sketch/u" }),
  b: Object.freeze({ published: "mh2sketch/b" }),
  r: Object.freeze({ published: "mh2sketch/r" }),
  g: Object.freeze({ published: "mh2sketch/g" }),
  m: Object.freeze({ published: "mh2sketch/m" }),
  c: Object.freeze({ cc: "img/frames/mh2/l.png" }),
});
/** Card Conjurer's saga masks (packSaga.js, the pinned commit, 1500 × 2100;
 *  read like masks, never published): the ribbon, and the three whose
 *  union leaves out the ribbon's CURL — its back, which the saga master
 *  draws above and beside the Banner mask's top (x 68–99, rows 237–520 on
 *  every key; print's diagonal hatching there on MH2 #380). */
export const SAGA_BANNER_MASK = "img/frames/saga/sagaMaskBanner.png";
export const SAGA_OTHER_MASKS = Object.freeze(["img/frames/saga/sagaMaskFrame.png", "img/frames/saga/sagaMaskText.png", "img/frames/saga/sagaMaskPinline.png"]);
/** Where the curl is looked for: left of the text column, under the title
 *  bar, above the ribbon's straight run. */
export const SAGA_CURL_RECT = Object.freeze({ x0: 58, x1: 115, y0: 237, y1: 700 });

/**
 * The saga (MH2 #380, read 2026-12-05 on Scryfall's PNG at 1500 × 2100; the
 * published `saga` master within 3 px of it on every edge — the title bar,
 * the ribbon and its fold, the text column, the art window 752–1384 ×
 * 237–1758, the type bar 1759–1905):
 *   • rows 0–236 (the title bar): the sketch card's own;
 *   • the type bar: the sketch card's type-bar band (1166–1312: the
 *     window's bottom outline, the bar, its bottom outline and rim) moved
 *     down 593 px onto the saga's (1759–1905; print's outline 1760–1895,
 *     its rim to 1904);
 *   • under it the frame's foot (1906 to the border): the sketch card's
 *     right side field turned a quarter (its columns `field.cols` down the
 *     foot's rows, its rows `field.rows` along it), through the saga
 *     master's rounded foot — print's brown field strip (1907–1931);
 *   • the text column (x 115/165 – 740): the sketch box's paper TURNED a
 *     quarter (its rows 1360–1860 across the column, its columns 1340 → 160
 *     down it — clear of the box's edges and corner marks; one mirror each
 *     way at most, where a straight copy would mirror the paper's pencil
 *     lines into V's three times); the column's
 *     right edge (741–751) the sketch box's right edge (1374–1384: its ink
 *     line on print's 746–750), its rows mirrored within the box;
 *   • the two sides (x < 115, x ≥ 1385): the sketch card's own side
 *     structure beside its window — field, outline, pinline — rows mirrored
 *     within the window's (240–1160);
 *   • the ribbon (Card Conjurer's Banner mask): the saga master's ribbon,
 *     its edge stripes (within `stripe` px of the mask's edge) as drawn, its
 *     body the sketch card's field INK (the per-channel median of the
 *     field's pixels between its `ink` luma percentiles — the hatch strokes'
 *     colour, not the paper between them: 116,96,77 on the land frame,
 *     print's ribbon body 123,101,74 on MH2 #380) under the saga master's
 *     own shading (its luma over its body's median: the fold's shadow, the
 *     centre line) and the paper's grain (the turned paper's luma over its
 *     median, `grainGain` times, held to `grain`: its flecks and pencil
 *     lines read as the ribbon's hatching);
 *   • the alpha: the saga master's (its window, the card corners).
 */
export const SAGA_SKETCH = Object.freeze({
  titleRows: 237,
  typeBar: Object.freeze({ from: 1166, to: 1313, dst: 1759 }),
  foot: Object.freeze({ from: 1906 }),
  body: Object.freeze({ from: 237, to: 1759 }),
  sides: Object.freeze({ left: 115, right: 1385, rows: Object.freeze([240, 1160]) }),
  paper: Object.freeze({ x0: 115, x1: 741, rows: Object.freeze([1360, 1860]), cols: Object.freeze([160, 1340]), fade: 120, boxRows: Object.freeze([1345, 1890]) }),
  divider: Object.freeze({ x0: 741, x1: 752, dx: 633 }),
  /** The sketch card's right side field (clear of its outline and pinline). */
  field: Object.freeze({ cols: Object.freeze([1404, 1438]), rows: Object.freeze([240, 1160]) }),
  ribbon: Object.freeze({ stripe: 9, shadeMax: 1.3, ink: Object.freeze([15, 35]), grain: Object.freeze([0.6, 1.2]), grainGain: 5 }),
});

/** `x` folded into [a, b] by mirroring at each end (a triangle wave):
 *  continuous, so a texture meets itself with no seam. */
export function reflectInto(x, a, b) {
  const span = b - a;
  let t = (x - a) % (2 * span);
  if (t < 0) t += 2 * span;
  return a + (t <= span ? t : 2 * span - t);
}

/** A texture coordinate TILED with a cross-fade instead of mirrored (a
 *  mirror draws the paper's pencil lines into V's): offset `t` ≥ 0 into a
 *  source run of `length` px, repeated every `length − fade` px, each repeat
 *  fading in over the `fade` px where it overlaps the one before. Returns
 *  [offset of the earlier repeat (or −1), offset of this one, the weight of
 *  this one]. Pure. */
export function tiledOffsets(t, length, fade) {
  const period = length - fade;
  const k = Math.floor(t / period);
  const r = t - k * period;
  if (k === 0 || r >= fade) return [-1, r, 1];
  return [r + period, r, (r + 0.5) / fade];
}

/** The chamfer (3-4) distance, in px, from each pixel inside a mask
 *  (alpha > 127) to the nearest pixel outside it; 0 outside. Pure. */
export function insideDistance(maskAlpha, width = W, height = H) {
  const BIG = 1e9;
  const d = new Float64Array(width * height);
  for (let i = 0; i < d.length; i += 1) d[i] = maskAlpha[i] > 127 ? BIG : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : d[y * width + x]);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i], at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4);
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const i = y * width + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4);
    }
  }
  for (let i = 0; i < d.length; i += 1) d[i] /= 3;
  return d;
}

/**
 * The saga master of one key: `sketch` = its sketch source (RGBA, W × H:
 * SAGA_SKETCH_SOURCE), `layout` = the published saga/<k> master (RGBA: its
 * ribbon's stripes and shading, its alpha), `banner` = the ribbon mask's
 * alpha plane (Uint8, W × H), `shape` = the published saga/w master (the
 * foot's outline, read on the light frame so it is the same on every key).
 * Returns a new RGBA buffer and the pixel counts per step. Pure.
 */
export function composeSketchSaga(sketch, layout, banner, shape = layout, others = [], width = W, height = H) {
  if (sketch.length !== width * height * 4 || layout.length !== width * height * 4 || banner.length !== width * height) {
    throw new Error("composeSketchSaga: not W × H");
  }
  const G = SAGA_SKETCH;
  const out = Buffer.alloc(width * height * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const counts = { title: 0, typeBar: 0, foot: 0, sides: 0, paper: 0, divider: 0, ribbon: 0, stripes: 0 };
  const put = (o, s) => {
    out[o] = sketch[s];
    out[o + 1] = sketch[s + 1];
    out[o + 2] = sketch[s + 2];
  };
  // 1. The title bar's rows and the type bar's band: whole rows.
  sketch.copy(out, 0, 0, G.titleRows * width * 4);
  counts.title = G.titleRows * width;
  sketch.copy(out, G.typeBar.dst * width * 4, G.typeBar.from * width * 4, G.typeBar.to * width * 4);
  counts.typeBar = (G.typeBar.to - G.typeBar.from) * width;
  // 2. The body's rows: the sides, the text column's paper (turned), its
  //    right edge.
  const P = G.paper;
  // The turned paper: down the column = the box's columns, right to left;
  // across it = the box's rows — each tiled with a cross-fade.
  const paperLength = [P.cols[1] - P.cols[0], P.rows[1] - P.rows[0]];
  const paperAt = (down, across, c) => {
    const [d0, d1, dw] = tiledOffsets(down, paperLength[0], P.fade);
    const [a0, a1, aw] = tiledOffsets(across, paperLength[1], P.fade);
    const px = (d, a) => sketch[((P.rows[0] + a) * width + (P.cols[1] - d)) * 4 + c];
    const row = (a) => (d0 < 0 ? px(d1, a) : px(d0, a) * (1 - dw) + px(d1, a) * dw);
    return a0 < 0 ? row(a1) : row(a0) * (1 - aw) + row(a1) * aw;
  };
  for (let y = G.body.from; y < G.body.to; y += 1) {
    const sideRow = Math.round(reflectInto(y, G.sides.rows[0], G.sides.rows[1]));
    const boxRow = Math.round(reflectInto(y - G.body.from + P.boxRows[0], P.boxRows[0], P.boxRows[1]));
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      if (x < G.sides.left || x >= G.sides.right) {
        put(o, (sideRow * width + x) * 4);
        counts.sides += 1;
      } else if (x >= P.x0 && x < P.x1) {
        for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(paperAt(y - G.body.from, x - P.x0, c));
        counts.paper += 1;
      } else if (x >= G.divider.x0 && x < G.divider.x1) {
        put(o, (boxRow * width + x + G.divider.dx) * 4);
        counts.divider += 1;
      }
    }
  }
  const paperMedian = medianColour(sketch, width, { x0: P.cols[0], x1: P.cols[1], y0: P.rows[0], y1: P.rows[1] });
  const paperLuma = 0.299 * paperMedian[0] + 0.587 * paperMedian[1] + 0.114 * paperMedian[2];
  // The sketch card's field: turned for the foot, its colour and grain for
  // the ribbon.
  const F = G.field;
  const fieldAt = (along, across) => {
    const sx = Math.round(reflectInto(F.cols[0] + across, F.cols[0], F.cols[1]));
    const sy = Math.round(reflectInto(along, F.rows[0], F.rows[1]));
    return (sy * width + sx) * 4;
  };
  const fieldInk = inkColour(sketch, width, { x0: F.cols[0], x1: F.cols[1], y0: F.rows[0], y1: F.rows[1] }, G.ribbon.ink);
  // 3. The foot: the field turned a quarter, through the saga's rounded foot
  //    (the layout master's drawn extent per column).
  const foot = pieceExtents(shape, width, G.foot.from, height);
  for (let x = 0; x < width; x += 1) {
    for (let y = G.foot.from; y < height; y += 1) {
      const o = (y * width + x) * 4;
      const inside = foot.bottoms[x] >= 0 && y <= foot.bottoms[x];
      if (!inside) {
        out[o] = out[o + 1] = out[o + 2] = 0;
        continue;
      }
      const cover = y === foot.bottoms[x] ? edgeCover(shape, o) : 1;
      const s = fieldAt(x, y - G.foot.from);
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(sketch[s + c] * cover);
      counts.foot += 1;
    }
  }
  // 4. The ribbon: the saga master's stripes; its body the field's colour
  //    under the master's shading and the field's grain.
  const R = G.ribbon;
  const dist = insideDistance(banner, width, height);
  const bodyLumas = [];
  for (let i = 0; i < banner.length; i += 1) if (dist[i] > R.stripe + 3) bodyLumas.push(luma(layout, i * 4));
  bodyLumas.sort((a, b) => a - b);
  const body = bodyLumas[bodyLumas.length >> 1] || 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      let a = banner[i] / 255;
      const curl =
        a === 0 &&
        x >= SAGA_CURL_RECT.x0 && x < SAGA_CURL_RECT.x1 && y >= SAGA_CURL_RECT.y0 && y < SAGA_CURL_RECT.y1 &&
        others.length > 0 && others.every((m) => m[i] <= 127);
      if (curl) a = 1;
      if (a === 0) continue;
      const o = i * 4;
      let px;
      if (!curl && dist[i] <= R.stripe) {
        px = [layout[o], layout[o + 1], layout[o + 2]];
        counts.stripes += 1;
      } else {
        const shade = Math.min(R.shadeMax, luma(layout, o) / body);
        // The grain: the paper's own (turned, tiled — no mirror), its
        // departure from its median luma amplified.
        const l = 0.299 * paperAt(y, x, 0) + 0.587 * paperAt(y, x, 1) + 0.114 * paperAt(y, x, 2);
        const grain = Math.max(R.grain[0], Math.min(R.grain[1], 1 + R.grainGain * (l / paperLuma - 1)));
        const k = shade * grain;
        px = [fieldInk[0] * k, fieldInk[1] * k, fieldInk[2] * k];
        counts.ribbon += 1;
      }
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.max(0, Math.min(255, Math.round(out[o + c] * (1 - a) + px[c] * a)));
    }
  }
  // 5. The alpha: the saga master's.
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    out[o + 3] = layout[o + 3];
    if (out[o + 3] === 0) out[o] = out[o + 1] = out[o + 2] = 0;
  }
  return { out, counts };
}
