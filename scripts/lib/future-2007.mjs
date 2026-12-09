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
 *  ones). The text box runs under the P/T plate's corner too (a card
 *  with no P/T shows it: the pack draws it lighter than the box) and keeps
 *  only its opaque pixels (its top inside the art's circle is
 *  see-through). */
export const FUTURE_REGION_SCAN = Object.freeze({
  title: Object.freeze({ rows: [98, 246], from: 760, median: [500, 1300], reach: [160, 1395], edge: 42 }),
  text: Object.freeze({ rows: [1322, 1866], from: 700, median: [350, 1050], reach: [80, 1425], edge: 42 }),
  /** The opaque frame inside the black border, past the bars and the box. */
  body: Object.freeze({ box: [74, 75, 1426, 2025], minAlpha: 250 }),
});

/** A region's coverage from its row runs: 1 between the run's ends less
 *  `inset` px, feathered by a Gaussian of `sigma`; with `minAlpha`, only the
 *  run's pixels at least that opaque. */
function runsPlane(L, alpha, scan, { inset = 2, sigma = 1.2, minAlpha = 0 } = {}) {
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
    for (let x = xl + inset; x <= xr - inset; x += 1) {
      if (alpha[y * W + x] < minAlpha) continue;
      plane[y * W + x] = 1;
    }
  }
  return blurPlane(plane, W, H, sigma);
}

/** How opaque a text-box pixel must be to count as its paper: 250 on every
 *  master but the lilac colourless frame's (TODO 4.15b), whose whole box is
 *  α 0.94–0.95 (Ghostfire: the art shows faintly through the box too). */
export const FUTURE_TEXT_MIN_ALPHA = Object.freeze({ default: 250, C: 230 });

/**
 * The regions of a RE-CUT futureshifted master (8-bit RGBA, 1500 × 2100):
 * `title` (the title bar's face), `text` (the text box's opaque paper) and
 * `body` (every other opaque pixel inside the black border), as bytes —
 * name → coverage. Read off the image itself (FUTURE_REGION_SCAN).
 * `textMinAlpha`: FUTURE_TEXT_MIN_ALPHA (the lilac frame's see-through box).
 */
export function futureRegions(buf, width = W, height = H, { textMinAlpha = FUTURE_TEXT_MIN_ALPHA.default } = {}) {
  if (width !== W || height !== H || buf.length !== W * H * 4) throw new Error(`futureRegions: the master is not ${W}x${H} RGBA`);
  const L = lumaPlane(buf, W, H);
  const alpha = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p += 1) alpha[p] = buf[p * 4 + 3];
  const title = runsPlane(L, alpha, FUTURE_REGION_SCAN.title);
  const text = runsPlane(L, alpha, FUTURE_REGION_SCAN.text, { minAlpha: textMinAlpha });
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

/** Which of the pack's masters builds a template's colour key: on `future`
 *  `c` is the pack's LILAC colourless frame, see-through (TODO 4.15b: FUT
 *  #115 Ghostfire, the one colourless non-artifact printing) and `a` the
 *  ARTIFACT frame a colourless artifact paints instead (the profile's
 *  artifactMasterKeys { c: "a" }; until 4.15b `c` was the artifact frame,
 *  whose bytes `a` now holds), `m` the pack's gold. `futureland` is the
 *  pack's one land frame on every key here: `c`, the plain land (Zoetic
 *  Cavern), and `m`, its stand-in; the coloured land bodies w u b r g and
 *  the ten pairs are PipGlyph's own derivation of the published masters
 *  (TODO 4.15b, scripts/build-future-frames.mjs), never this importer's. */
export const FUTURE_MASTER_OF = Object.freeze({
  future: Object.freeze({ w: "W", u: "U", b: "B", r: "R", g: "G", c: "C", m: "M", a: "A" }),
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
 * it is left as the pack draws it. C (the lilac colourless frame, TODO
 * 4.15b) has one print, Ghostfire (FUT #115): its title bar and box are
 * toned onto it, its see-through field kept as drawn (see C below).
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
  // The lilac colourless frame (TODO 4.15b): its one print, Ghostfire (FUT
  // #115), is SEE-THROUGH — the title bar α 0.9, the box α 0.95, the field
  // α 0.6 over the card's own art — so its title bar and box are toned onto
  // that print's (the 5–10 % of art under them read in as part of the
  // colour: the lavender of the print, the pack's being near white), and
  // the field, whose colour on print is mostly the art's, is kept as drawn
  // (an identity tone: the table names every region).
  C: {
    title: { from: [200.0, 193.5, 191.5], to: [174.0, 175.4, 188.2], k: 1 },
    text: { from: [248.0, 248.8, 251.1], to: [194.4, 195.3, 204.6], k: 1 },
    body: { from: [221.1, 227.4, 234.8], to: [221.1, 227.4, 234.8] },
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

/** The black border's band outside the frame box, px of the re-cut master
 *  (the prints' frame box 70.8–1429.0 × 71.4–2028.6, FUTURE_CUT): the lilac
 *  colourless pack draws its veil under the WHOLE card, out into the
 *  corners past its own rounded border, so the corner flattening left them
 *  grey — the band is set black there (TODO 4.15b). */
export const FUTURE_BORDER_BAND = Object.freeze({ x0: 69, x1: 1431, y0: 70, y1: 2030 });

/**
 * The importer's master pass for `future`: flattenFutureRim on every key,
 * and on the lilac colourless frame (`c`, TODO 4.15b) the black border's
 * band outside the frame box set opaque black (FUTURE_BORDER_BAND) — every
 * other master's band is black already, so they are byte for byte as
 * before. In place; returns what it did, for the log.
 */
export function futureMasterPass(master, width, height, key) {
  const done = [flattenFutureRim(master, width, height)];
  if (FUTURE_MASTER_OF.future[key] !== "C") return done.join("; ");
  const { x0, x1, y0, y1 } = FUTURE_BORDER_BAND;
  let n = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (x > x0 && x < x1 && y > y0 && y < y1) continue;
      const o = (y * width + x) * 4;
      if (master[o] === 0 && master[o + 1] === 0 && master[o + 2] === 0 && master[o + 3] === 255) continue;
      master[o] = 0;
      master[o + 1] = 0;
      master[o + 2] = 0;
      master[o + 3] = 255;
      n += 1;
    }
  }
  done.push(`the veil out in the corners past the border set black (${n} px)`);
  return done.join("; ");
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
  const textMinAlpha = FUTURE_TEXT_MIN_ALPHA[master] ?? FUTURE_TEXT_MIN_ALPHA.default;
  const regions = (buf, w, h) => futureRegions(buf, w, h, { textMinAlpha });
  return { cut: futureCut(), squareCorners: true, ...(tones ? { tones, regions } : {}) };
}

// ---------------------------------------------------------------------------
// TODO 4.15b / 4.15c: PipGlyph's OWN derivations of the published
// futureshifted masters (scripts/build-future-frames.mjs). No source has
// them at print quality (MSE's land boxes and its textless frame are 375 px,
// Card Conjurer has neither): every pixel is a published master's — moved,
// mixed or toned — and every number below was read off the prints once
// (design-backup/future-followups/pr-a, 2026-12-06).
// ---------------------------------------------------------------------------

/**
 * The land body in its colours (TODO 4.15b, the 2007 drawing): FUT #174
 * Dryad Arbor (green) and the five duals FUT #175–179.
 *
 *   • A ONE-COLOUR land (w u b r g; Arbor is the one print) is the spell
 *     master of its colour — the rim, the socket column, the title bar, the
 *     type bar, the disc — with the plain land's STONE and the plain land's
 *     text box (Arbor's box reads 198/187/183 → 213/204/208 across, Zoetic
 *     Cavern's 201/190/190 → 216/208/209: the same paper).
 *   • A PAIR (wu wb ub ur br bg rg rw gw gu; the five allied printed) is the
 *     plain land — its stone, title bar and type bar — with the rim drawn
 *     from the two colours' spell masters and the box toned into them, both
 *     blended LEFT TO RIGHT across one ramp (the pair's first colour on the
 *     left, as printed: Graven Cairns B→R, Grove R→G, Horizon Canopy G→W,
 *     Nimbus Maze W→U, River of Tears U→B). The ramp is the least-squares
 *     fit of the five boxes' column shares (a smoothstep 240 → 1380 px; RMS
 *     0.09–0.26 a print: each print's blend is painted by hand), and the
 *     title bar's outline reads the same across all five.
 *
 * The STONE is where the plain land shows its rock texture: the regions of
 * the land master that the frame drawing's own lines enclose — the lines
 * EVERY published master shares (the minimum over the masters of the luma
 * gradient: the rock's own crevices are the land's alone) — flooded from
 * `seeds`: the bottom (with the strips beside the box), the top-left corner
 * round the type icon's disc (the disc itself is the drawing's, a circle
 * left out) and the top-right corner above the window's arc.
 */
export const FUTURE_LAND_RECIPE = Object.freeze({
  /** The masters whose shared lines bound the stone (the artifact frame
   *  `a`, not the see-through lilac `c`). */
  lineMasters: Object.freeze(["futureland/c", "future/a", "future/w", "future/u", "future/b", "future/r", "future/g", "future/m"]),
  stone: Object.freeze({
    /** A line: the 3 × 3-blurred luma's gradient on every master ≥ this. */
    lineMin: 4,
    /** …widened by this many px either side before the flood. */
    lineDilatePx: 2,
    /** The black border (every master darker than this) bounds it too. */
    borderLumaMax: 40,
    seeds: Object.freeze([
      [700, 1990],
      [80, 150],
      [1415, 150],
    ]),
    /** A closing of this radius fills the specks a line leaves inside. */
    closePx: 4,
    /** The type icon's disc (its ring 87–182 × 94–186 px) is drawing. */
    disc: Object.freeze({ cx: 134.5, cy: 140, r: 52 }),
    featherSigma: 1,
  }),
  /** The type bar's face (the land's, on a pair): the row runs between its
   *  outlines, as the title bar's (FUTURE_REGION_SCAN). */
  typeBar: Object.freeze({ rows: [1194, 1298], from: 700, median: [350, 1050], reach: [95, 1305], edge: 30 }),
  /** The land's text box, paper and see-through top alike: the row runs of
   *  FUTURE_REGION_SCAN.text from each of these columns, united — the
   *  window's ring crosses the box's top-left, so a run from the middle
   *  alone stops at it and leaves a wedge out. The side seeds read their
   *  row's reference luma round themselves (`median`): the middle of those
   *  rows is the see-through window. */
  boxSeeds: Object.freeze([
    Object.freeze({ from: 700 }),
    Object.freeze({ from: 250, median: [190, 310] }),
    Object.freeze({ from: 1200, median: [1140, 1260] }),
  ]),
  /** The pair's left-to-right ramp, px of the 1500 × 2100 master. */
  ramp: Object.freeze([240, 1380, "smooth"]),
  /** The box's paper on the plain land (the inter-quartile mean of its
   *  opaque text box) and each colour's box on the duals (each read on two
   *  prints, the left half of one and the right half of another, their
   *  mean): a GAIN to ÷ from per channel — the rock under the paper keeps
   *  its grain on the light boxes and all but vanishes in the black. */
  box: Object.freeze({
    from: Object.freeze([210.2, 201.8, 203.4]),
    to: Object.freeze({
      w: Object.freeze([190, 176, 150]),
      u: Object.freeze([66, 102, 150]),
      b: Object.freeze([26, 27, 33]),
      r: Object.freeze([203, 78, 48]),
      g: Object.freeze([62, 96, 49]),
    }),
  }),
  /** The ten pairs in printed order (TWO_COLOR_PAIRS). */
  pairs: Object.freeze(["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"]),
  /** What it was read on. */
  measuredOn: "FUT #174–#180 (Scryfall PNGs at 1500 × 2100), 2026-12-06",
});

/** The text box of a futureshifted LAND master (FUTURE_LAND_RECIPE.boxSeeds):
 *  every pixel between the box's outlines, the see-through top included, as
 *  bytes — the row runs from each seed column, united, feathered. */
export function futureLandBoxRegion(buf) {
  if (buf.length !== W * H * 4) throw new Error(`futureLandBoxRegion: the master is not ${W}x${H} RGBA`);
  const L = lumaPlane(buf, W, H);
  const alpha = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p += 1) alpha[p] = buf[p * 4 + 3];
  const out = new Float32Array(W * H);
  for (const seed of FUTURE_LAND_RECIPE.boxSeeds) {
    const plane = runsPlane(L, alpha, { ...FUTURE_REGION_SCAN.text, ...seed });
    for (let p = 0; p < W * H; p += 1) if (plane[p] > out[p]) out[p] = plane[p];
  }
  return planeToBytes(out);
}

/** The type bar's face of a futureshifted master (FUTURE_LAND_RECIPE.typeBar),
 *  as bytes: the row runs between its outlines, feathered. */
export function futureTypeBarRegion(buf) {
  if (buf.length !== W * H * 4) throw new Error(`futureTypeBarRegion: the master is not ${W}x${H} RGBA`);
  const L = lumaPlane(buf, W, H);
  const alpha = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p += 1) alpha[p] = buf[p * 4 + 3];
  return planeToBytes(runsPlane(L, alpha, FUTURE_LAND_RECIPE.typeBar));
}

/**
 * The full-art TEXTLESS body (TODO 4.15c): FUT #19 #49 #88 #114 #148 (and
 * MB2 #194 #206 #228, the 2024 redrawing's) — the art down to the type bar,
 * no text box. Built from each key's published spell master in three
 * blocks, every pixel the master's:
 *   1. rows 0 – splitRow: the master as it is (the title bar, the type
 *      icon, the window's upper arc and the first four sockets);
 *   2. the column grown down by `periods` copies of one socket period of
 *      the master's own column (rows bandFrom – splitRow, a socket's centre
 *      to the next), each stretched to `periodOut` rows, and straightened:
 *      every copied row's socket column moved right by the arc's own
 *      curvature (the window's edge, a circle on `circle`, is held at its
 *      splitRow column), so the window's left edge runs straight down the
 *      grown part, as printed;
 *   3. the master's rows splitRow – 1320 (the lower arc, the last two
 *      sockets and the see-through type bar) moved down by the growth, then
 *      the body under the type bar: the master's own rows below the text
 *      box (srcRows) stretched onto dstRows, the box's bottom-right hook
 *      patched by the body `hook.dx` px to its left, and the bottom border.
 * The growth is 546 px (3 × 182): the prints' type bar is 544–549 px lower
 * than the regular frame's (its type line 550 px), their sockets 169–174
 * px apart down the grown column (the regular frame's 154).
 */
export const FUTURE_TEXTLESS_RECIPE = Object.freeze({
  splitRow: 782,
  bandFrom: 628,
  periodOut: 182,
  periods: 3,
  circle: Object.freeze({ cx: 751, cy: 697, r: 614 }),
  /** The straightening's horizontal ramp: nothing at x0, all of it from x1
   *  to x2 (the window, transparent, past it). */
  straighten: Object.freeze({ x0: 100, x1: 145, x2: 330 }),
  /** The source rows the lower block runs to (the type bar's foot). */
  lowerTo: 1320,
  bottom: Object.freeze({ srcRows: [1880, 2028], dstTo: 2028 }),
  hook: Object.freeze({ rows: 60, cols: [1100, 1432], dx: -560 }),
  measuredOn: "FUT #19 #49 #88 #114 #148 against FUT #31 #61 #91 #122 #153 (Scryfall PNGs at 1500 × 2100), 2026-12-06",
});

/** How far the textless body moves the type bar down (px). */
export const FUTURE_TEXTLESS_GROWTH_PX = FUTURE_TEXTLESS_RECIPE.periodOut * FUTURE_TEXTLESS_RECIPE.periods;

/** Which published master builds a textless key: the colour's own, the
 *  artifact frame `a` for `c` (FUT printed no colourless textless card;
 *  MB2 #228 Memnite, the 2024 one, is an artifact). */
export const FUTURE_TEXTLESS_SOURCE = Object.freeze({ w: "future/w", u: "future/u", b: "future/b", r: "future/r", g: "future/g", m: "future/m", c: "future/a" });
