// ---------------------------------------------------------------------------
// future-2007.mjs — the futureshifted frame's recipes (TODO 4.15): Card
// Conjurer's 'Future Shifted' pack (packFutureRegular.js, 744 × 1039 px)
// RE-CUT onto the prints of Future Sight 2007 (owner 2026-12-05: the 2007
// originals are the reference; the 2024 Mystery Booster 2 redrawing is a
// follow-up) and TONED region by region onto their colours. The steps are
// scripts/lib/print-cut.mjs (the 1997 and 2003 frames'); this file is the
// DATA and the drawing's regions. No scan is read by the build: every number
// below was read off the prints once (design-backup/future-sight/research,
// 2026-12-05) and is recorded in lib/cards/frame-sources.json.
//
// Why each piece:
//   - the pack is drawn about 1 % large against the prints and its black
//     border is 8 px thin on every side (its frame box 62.7–1436.7 ×
//     64.0–2036.0 px at 1500 × 2100 against the prints' 70.8–1429.0 ×
//     71.4–2028.6; 20 FUT prints). One piecewise-linear map per axis moves
//     the outer frame, the type icon's disc, the title bar's top, bottom
//     and right end, the type bar's two lines and the text box's left,
//     right and bottom edges onto the prints (17 prints, every colour; the
//     sources' per-feature offsets in research/data/cut-anchors.json): the
//     upper columns (title bar, art window) and the lower ones (the text
//     box, which the prints draw 4 px wider on the right) are two maps,
//     lerped across the type bar;
//   - the pack's colours sit close to the 2007 prints (median ΔE2000 4.6
//     over title bar, frame and text box) but its text boxes are 10–30 luma
//     light against the prints' grey-white, and red's frame reads orange:
//     every key is toned per region — the title bar, the text box and the
//     rest of the opaque frame — onto the per-pixel median of its prints.
//     The regions are the drawing's OWN: each bar and the box is the run of
//     pixels a row holds between the dark (or light) outlines round it,
//     read off the re-cut master (futureRegions), never a mask file — the
//     pack ships none;
//   - the pack's corners are cut round and soft: they are flattened onto
//     black before the re-cut (the importer then cuts the one card corner);
//   - the translucent type bar and the see-through top of the text box are
//     left as drawn (the art shows through them on every print, so the
//     prints' own colour there is the art's).
//
// Units: px of the 1500 × 2100 master (the re-cut works at that size; the
// recipe's `workSize` upscales the 744 px pack once, Lanczos, first).
// ---------------------------------------------------------------------------

import { blurPlane, cutMaps, lumaPlane, planeToBytes } from "./print-cut.mjs";

const W = 1500;
const H = 2100;

/**
 * The ONE re-cut (print-cut.mjs cutMaps' input; `[drawing px, print px]`).
 * Rows: the outer frame (64.0 → 71.4, 2036.0 → 2028.6), the title bar's top
 * outline (74 → 80) and its lower line over the window (255 → 260), the type
 * bar's top line (1174 → 1175) and bottom line (1311 → 1313), the text box's
 * bottom (1880 → 1878). Columns: the outer frame (62.7 → 70.8, 1436.7 →
 * 1429.0); on the art rows the type icon's disc (135 → 136) and the title
 * bar's right end (1396 → 1389); on the text-box rows the box's left edge
 * (103 → 106) and right edge (1411 → 1408) — the prints' box is that much
 * wider than the bar above it, lerped across the type bar.
 */
export const FUTURE_CUT = Object.freeze({
  y: Object.freeze([
    [64.0, 71.4],
    [74.0, 80.0],
    [255.0, 260.0],
    [1174.0, 1175.0],
    [1311.0, 1313.0],
    [1880.0, 1878.0],
    [2036.0, 2028.6],
  ]),
  xUpper: Object.freeze([
    [62.7, 70.8],
    [135.0, 136.0],
    [1396.0, 1389.0],
    [1436.7, 1429.0],
  ]),
  xLower: Object.freeze([
    [62.7, 70.8],
    [103.0, 106.0],
    [1411.0, 1408.0],
    [1436.7, 1429.0],
  ]),
  lerpRows: Object.freeze([1180, 1300]),
});

/** The cut as cutMaps takes it (plain arrays). */
export function futureCut() {
  return {
    y: FUTURE_CUT.y.map((a) => [...a]),
    xUpper: FUTURE_CUT.xUpper.map((a) => [...a]),
    xLower: FUTURE_CUT.xLower.map((a) => [...a]),
    lerpRows: [...FUTURE_CUT.lerpRows],
  };
}

/** The maps of the re-cut. */
export function futureMaps() {
  return cutMaps(futureCut(), W, H);
}

/** Where each region is read on the RE-CUT master (print px): the rows a
 *  bar or the box spans, the column its row scan starts from, the columns
 *  its row median is read over, and how far its run may reach. A run ends
 *  where the luma leaves the row's median by more than `edge` (the bars'
 *  and the box's outlines are dark on the light keys and light on the dark
 *  ones). The text box stops short of the P/T plate's corner
 *  (`plateCorner`) and keeps only its opaque pixels (its top inside the
 *  art's circle is see-through). */
export const FUTURE_REGION_SCAN = Object.freeze({
  title: Object.freeze({ rows: [98, 246], from: 760, median: [500, 1300], reach: [160, 1395], edge: 42 }),
  text: Object.freeze({ rows: [1322, 1866], from: 700, median: [350, 1050], reach: [80, 1425], edge: 42, plateCorner: [1128, 1846] }),
  /** The opaque frame inside the black border, past the bars and the box. */
  body: Object.freeze({ box: [74, 75, 1426, 2025], minAlpha: 250 }),
});

/** A region's coverage from its row runs: 1 between the run's ends less
 *  `inset` px, feathered by a Gaussian of `sigma`. */
function runsPlane(L, alpha, scan, { inset = 2, sigma = 1.2, opaqueOnly = false } = {}) {
  const plane = new Float32Array(W * H);
  const [y0, y1] = scan.rows;
  for (let y = y0; y <= y1; y += 1) {
    const row = [];
    for (let x = scan.median[0]; x < scan.median[1]; x += 1) row.push(L[y * W + x]);
    row.sort((a, b) => a - b);
    const med = row[row.length >> 1];
    const off = (x) => Math.abs(L[y * W + x] - med) > scan.edge;
    if (off(scan.from)) continue;
    let xl = scan.from;
    while (xl - 1 > scan.reach[0] && !off(xl - 1)) xl -= 1;
    let xr = scan.from;
    while (xr + 1 < scan.reach[1] && !off(xr + 1)) xr += 1;
    if (scan.plateCorner && y >= scan.plateCorner[1]) xr = Math.min(xr, scan.plateCorner[0]);
    for (let x = xl + inset; x <= xr - inset; x += 1) {
      if (opaqueOnly && alpha[y * W + x] < 250) continue;
      plane[y * W + x] = 1;
    }
  }
  return blurPlane(plane, W, H, sigma);
}

/**
 * The regions of a RE-CUT futureshifted master (8-bit RGBA, 1500 × 2100):
 * `title` (the title bar's face), `text` (the text box's opaque paper) and
 * `body` (every other opaque pixel inside the black border), as bytes —
 * name → coverage. Read off the image itself (FUTURE_REGION_SCAN).
 */
export function futureRegions(buf) {
  if (buf.length !== W * H * 4) throw new Error(`futureRegions: the master is not ${W}x${H} RGBA`);
  const L = lumaPlane(buf, W, H);
  const alpha = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p += 1) alpha[p] = buf[p * 4 + 3];
  const title = runsPlane(L, alpha, FUTURE_REGION_SCAN.title);
  const text = runsPlane(L, alpha, FUTURE_REGION_SCAN.text, { opaqueOnly: true });
  const body = new Float32Array(W * H);
  const [bx0, by0, bx1, by1] = FUTURE_REGION_SCAN.body.box;
  for (let y = by0; y < by1; y += 1) {
    for (let x = bx0; x < bx1; x += 1) {
      const p = y * W + x;
      if (alpha[p] < FUTURE_REGION_SCAN.body.minAlpha) continue;
      body[p] = Math.max(0, 1 - title[p] - text[p]);
    }
  }
  return { title: planeToBytes(title), text: planeToBytes(text), body: planeToBytes(body) };
}

/** Which of the pack's masters builds a template's colour key: `c` is the
 *  ARTIFACT frame on `future` (as on the 2003 frame; the pack's lilac
 *  colourless frame — Ghostfire, one printing — stays unbuilt, owner
 *  2026-12-05), `m` the pack's gold. `futureland` is the pack's one land
 *  frame on every key (only `c`, the plain land, is printed in 2007's
 *  drawing — Zoetic Cavern; the coloured land bodies are the follow-up's). */
export const FUTURE_MASTER_OF = Object.freeze({
  future: Object.freeze({ w: "W", u: "U", b: "B", r: "R", g: "G", c: "A", m: "M" }),
  futureland: Object.freeze({ w: "L", u: "L", b: "L", r: "L", g: "L", c: "L", m: "L" }),
});

/**
 * The tones, per pack master and region: `from` = the region's mean on the
 * RE-CUT drawing (the inter-quartile core by luma), `to` = the same region's
 * mean on the per-pixel MEDIAN of the master's 2007 prints (which drops each
 * card's own ink and art). A tone with `k` is `(in − from) × k + to`; one
 * without is the gain to ÷ from — the rule of the 2003 frame (a region the
 * prints set darker takes the offset, one they set lighter the gain while it
 * is under × 1.35 on every channel). Prints (FUT 2007, black-bordered): W
 * #31 #25 #29, U #61 #52 #58, B #91 #83 #80 #87, R #122 #124 #112, G #153
 * #144 #146, A (the artifact frame) #167 #168, L (the land) #180. M has no
 * 2007 print (FUT printed no gold card; the gold is the 2024 redrawing's):
 * it is left as the pack draws it.
 */
export const FUTURE_TONES = Object.freeze({
  W: {
    title: { from: [204.3, 199.0, 170.2], to: [199.3, 190.9, 163.9], k: 1 },
    text: { from: [244.8, 243.1, 240.0], to: [224.9, 222.2, 221.4], k: 1 },
    body: { from: [187.0, 176.1, 152.1], to: [180.2, 169.9, 143.5], k: 1 },
  },
  U: {
    title: { from: [55.5, 104.4, 164.5], to: [52.1, 99.7, 161.3], k: 1 },
    text: { from: [232.6, 238.1, 243.3], to: [192.2, 198.6, 224.2], k: 1 },
    body: { from: [86.7, 125.6, 167.0], to: [81.2, 112.9, 162.3], k: 1 },
  },
  B: {
    title: { from: [35.4, 36.1, 39.8], to: [15.2, 17.4, 26.8], k: 1 },
    text: { from: [225.4, 225.4, 225.5], to: [188.5, 184.1, 180.7], k: 1 },
    body: { from: [44.9, 45.2, 47.1], to: [46.3, 46.3, 48.3] },
  },
  R: {
    title: { from: [203.9, 98.2, 49.8], to: [192.3, 86.2, 45.1], k: 1 },
    text: { from: [244.6, 234.6, 227.7], to: [225.7, 207.7, 199.8], k: 1 },
    body: { from: [185.1, 108.5, 63.6], to: [189.9, 101.9, 59.6], k: 1 },
  },
  G: {
    title: { from: [64.3, 97.7, 60.9], to: [81.6, 100.7, 62.4] },
    text: { from: [231.3, 234.7, 229.0], to: [203.3, 208.6, 198.5], k: 1 },
    body: { from: [82.1, 107.0, 71.8], to: [90.0, 110.6, 74.0] },
  },
  A: {
    title: { from: [197.3, 190.2, 187.8], to: [145.0, 149.1, 150.5], k: 1 },
    text: { from: [238.2, 239.1, 240.9], to: [205.6, 206.0, 208.1], k: 1 },
    body: { from: [147.6, 152.3, 160.9], to: [136.5, 141.4, 140.3], k: 1 },
  },
  L: {
    title: { from: [162.1, 147.4, 118.4], to: [191.6, 180.0, 170.0], k: 1 },
    text: { from: [236.4, 233.5, 229.7], to: [209.6, 200.5, 201.2], k: 1 },
    body: { from: [122.1, 104.5, 82.4], to: [116.4, 97.5, 68.7], k: 1 },
  },
});

/** How far in from the card's edge the pack's soft outer rim reaches on the
 *  1500 × 2100 master (its outermost 744 px row and column are α 207–240,
 *  ~2 px after the upscale; the black border runs 70 px in). */
export const FUTURE_RIM_FLATTEN_PX = 12;

/**
 * The importer's master pass for the futureshifted masters: the pack's soft
 * outer rim — a ring FUTURE_RIM_FLATTEN_PX px wide round the card, inside
 * the black border — flattened onto black (premultiplied, α 255), as the
 * corners are before the re-cut (`squareCorners`). In place; returns what it
 * did, for the log.
 */
export function flattenFutureRim(master, width, height) {
  const band = FUTURE_RIM_FLATTEN_PX;
  let n = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (x >= band && y >= band && x < width - band && y < height - band) {
        x = width - band - 1;
        continue;
      }
      const o = (y * width + x) * 4;
      const a = master[o + 3];
      if (a === 255) continue;
      for (let c = 0; c < 3; c += 1) master[o + c] = Math.round((master[o + c] * a) / 255);
      master[o + 3] = 255;
      n += 1;
    }
  }
  return `the outer ${band} px rim flattened onto black (${n} px)`;
}

/** A futureshifted master's print recipe (the importer's `printRecipe`):
 *  the cut, and the tones where the master has 2007 prints. */
export function futurePrintRecipe(template, key) {
  const master = FUTURE_MASTER_OF[template]?.[key];
  if (!master) throw new Error(`futurePrintRecipe: ${template}/${key} is no futureshifted master`);
  const tones = FUTURE_TONES[master];
  // The pack's corners are cut round and soft (a larger radius than the
  // card's): flattened onto black before the re-cut, as the Seventh MSE
  // gold's are; the importer cuts the one card corner afterwards.
  return { cut: futureCut(), squareCorners: true, ...(tones ? { tones, regions: futureRegions } : {}) };
}
