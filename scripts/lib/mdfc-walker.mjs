// ---------------------------------------------------------------------------
// mdfc-walker.mjs — the MODAL double-faced planeswalker bodies (TODO 5.13c)
// as DATA plus the pixel functions that build them. Read by
// scripts/build-mdfc-walker-frames.mjs and its unit test.
//
// Print (research 2026-12-05, design-backup/dfc-walkers: Scryfall PNGs at
// 745 × 1040 resized to 1500 × 2100, measurements.json "modal"): the modal
// walker prints — STX #156 Rowan // Will, STX #153 Mila // Lukka, KHM #114
// Valki // Tibalt and their promos — are the 2015 walker frame (m15pw: its
// title bar 77–192 px, its ability window, its shield) with the modal
// double-faced pieces where the M15 modal frame has them:
//   • the drop-shaped HOUSING at the title bar's left end — m15mdfc's, moved
//     (+1…+4, −27…−28): the walker's bar sits 26–27 px above M15's;
//   • the flipside STRIP in the box's bottom-left corner — m15mdfc's on the
//     SAME rows (dy 0 ± 1, chevron tip ≈ 700): Card Conjurer's walker MDFC
//     pack cuts it through the M15 modal reminder mask;
//   • on the box's foot left of the chevron the window ends at the strip's
//     top (1866), right of it at 1920 as on every walker;
//   • a BACK's bars dark, the front's and the back's ability box alike
//     (INR #230 / #197 read the same box on both faces): the dark back
//     darkens the bars only.
// So each body is
//
//     the published m15pw master
//   + on a back, its title and type bars (Card Conjurer's walker Title and
//     Type masks) multiplied per channel by the MODAL back's own dark ratio
//     (Card Conjurer's modal back over its front: a per-channel multiply of
//     the same texture, interquartile ≤ 0.02 on the bars' face but `m`'s
//     blue, 0.05) times MDFC_BACK_TONES' bar gain — the gain 5.1b toned the
//     modal backs onto print with — so the walker back's bars land on the
//     published m15mdfcback's bar tone (STX #153 b Lukka's red 100 luma,
//     ours 98);
//   + the published modal master's HOUSING (m15mdfcfront on a front,
//     m15mdfcback on a back), moved (+2, −27) onto the walker's bar: the
//     drop's round part to the outer edge of its rim band, its pointed tip,
//     and the bar's concave end beside it (outline and shade), feathered
//     into the walker's bar;
//   + the same master's STRIP through Card Conjurer's Flipside mask on the
//     SAME rows, and the box's FOOT under it left of the chevron (the black
//     bottom bar, where the walker's rounded box corner dips 1–2 px below
//     the strip on some keys).
// Every other pixel is the walker master's byte for byte; the builder
// refuses a master that differs anywhere else (outsideGrafts).
//
// The strip's pixels inside the 5.1c rider cut are the modal master's own,
// so the published strip RIDERS (m15mdfcfront/strip/<key>,
// m15mdfcback/strip/<key>) lie on these masters 1:1 — the builder proves it
// (riderIdentity) and the profiles draw those pieces: no new objects.
//
// Keys: w u b r g m from their own masters; `c` the see-through colourless
// walker (m15pw/c) with the see-through modal frame's pieces (m15mdfc*/c,
// TODO 5.11a), a stand-in — no colourless modal walker was printed. No
// crown (a walker prints none).
//
// The PAIRS (TODO 5.13g, 2026-12-10): the same derivation run over a PAIR
// base — the m15pw gold-split pair (its gold master whole, its rim split
// through Card Conjurer's walker Pinline; walkerPairLayers) at the body's
// ramp — with the published modal PAIR master's pieces (m15mdfcfront/<pair>,
// m15mdfcback/<pair>: 5.1d's split dress — the gold housing with its rim
// band in the FIRST colour, the gold strip) and, on the back, the gold
// bars' tone (`m`'s ratio and gain). Print (design-backup/walker-dfc-pairs):
// KHM #114 Tibalt (B|R) and its prerelease — the only two-colour modal
// walker, on the TALL box (5.13f) — print the gold stone and bars, the
// housing gold with its rim band black (the first colour), the right rim
// red, the strip the front's colour (the 5.1c rider), and the rim split
// WIDE (43.0 / 50.6 / 58.2 %W at 10 / 50 / 90 %: PAIR_RAMPS.walkerDfcBackRim,
// the ▼ back's); no two-colour modal walker FRONT was printed, so the front
// splits as every walker front does (PAIR_RAMPS.walkerRim — and its base
// is m15pw/<pair> to the byte: checked). No hybrid dress (none printed).
//
// Pure: no I/O. Every number here is DATA; no scan is read by a build.
// ---------------------------------------------------------------------------

export const W = 1500;
export const H = 2100;

/** The colour keys each body publishes (m15pw's). */
export const KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "c"]);

/** The two templates: the face each one dresses and the published modal
 *  master its pieces come from. */
export const MDFC_WALKER_TEMPLATES = Object.freeze({
  m15pwmdfcfront: Object.freeze({ role: "front", label: "modal walker front", modal: "m15mdfcfront" }),
  m15pwmdfcback: Object.freeze({ role: "back", label: "modal walker back", modal: "m15mdfcback" }),
});

/** The ten pairs (printed order, first colour left; TODO 5.13g). */
export { TWO_COLOR_PAIRS as PAIR_KEYS } from "./pair-ramp.mjs";
/** A key that is a pair (two colour letters). */
export const isPairKey = (key) => key.length === 2;
/** The key whose bar tone a key's back takes: a pair's bars are gold. */
export const toneKeyOf = (key) => (isPairKey(key) ? "m" : key);
/** The split ramp each body's pairs take (a PAIR_RAMPS name; see above). */
export const PAIR_RAMP_OF = Object.freeze({ m15pwmdfcfront: "walkerRim", m15pwmdfcback: "walkerDfcBackRim" });

/** The walker master a key starts from (a pair's is RECOMPOSED at the
 *  body's ramp from m15pw's gold and colour masters — the published
 *  m15pw/<pair> on the walker's own ramp). */
export const walkerBaseOf = (key) => `m15pw/${key}`;
/** The published modal master a key's pieces come from. */
export const modalSourceOf = (template, key) => `${MDFC_WALKER_TEMPLATES[template].modal}/${key}`;

/** Card Conjurer's masks the build reads (the pinned commit): the walker's
 *  Title and Type masks (the bars a back darkens) and the M15 modal pack's
 *  Flipside mask (the strip, x 45–701 × y 1866–1955: the tab with its 4 px
 *  outline — the walker MDFC pack's own reminder.svg is the same shape,
 *  within 69 alpha levels on its anti-aliased rim). */
export const CC_PW_TITLE_MASK = "img/frames/planeswalker/regular/planeswalkerMaskTitle.png";
export const CC_PW_TYPE_MASK = "img/frames/planeswalker/regular/planeswalkerMaskType.png";
export const CC_FLIPSIDE_MASK = "img/frames/modal/regular/reminder.svg";
/** Card Conjurer's modal spell pack (the back's dark ratio is read on it). */
export const CC_MODAL_FILE = (key, back) => `img/frames/modal/regular/${key === "c" ? "a" : key}${back ? "b" : ""}.png`;

/**
 * The housing, in the MODAL master's px (measured on m15mdfcfront at HD,
 * every key alike): the drop's round part is a circle centred (139.5,
 * 160.5) — its white ring's outer edge at r 56.5 (rows 104 / 217, columns
 * 196), its black outline to r 60.5, its rim band (the frame's flat rim
 * colour, the same RGBA on m15mdfc and m15pw for w u b r g m) to r 71.5
 * (rows 89 / 232, column 211), then on the bar's side the drop's outer
 * outline (212–215) and the bar's concave shade (216–222) before the bar's
 * face (223). Its pointed tip reaches x 42 on row 161; the rim band's LEFT
 * edge row by row (`tipLeft`, every 3rd row from 107 to 215, the band's
 * first column) — beyond the circle's own left edge only between rows 107
 * and 215. `barRows` are the bar's rows (outline to outline: 104 → 218),
 * where the graft reaches on into the bar to `barRadius` and fades over
 * `barFeather` px. `dx` / `dy` move it onto the walker's bar (print: dx
 * +1…+4, dy −27…−28 against m15mdfc on STX #153 / #156, KHM #114 and their
 * promos — the walker's bar 77–192 against M15's 104–218).
 */
export const HOUSING = Object.freeze({
  cx: 139.5,
  cy: 160.5,
  radius: 72,
  feather: 1.5,
  barRows: Object.freeze([103, 220]),
  barRadius: 86,
  barFeather: 8,
  flatBelowDy: 20,
  flatHalfWidth: 40,
  bandInner: 61.5,
  tipLeft: Object.freeze([
    [107, 91], [110, 86], [113, 82], [116, 79], [119, 75], [122, 72], [125, 69], [128, 66], [131, 64], [134, 61],
    [137, 59], [140, 56], [143, 54], [146, 51], [149, 49], [152, 47], [155, 45], [158, 43], [161, 42], [164, 44],
    [167, 46], [170, 48], [173, 50], [176, 52], [179, 54], [182, 57], [185, 59], [188, 62], [191, 65], [194, 67],
    [197, 70], [200, 73], [203, 77], [206, 80], [209, 84], [212, 88], [215, 92],
  ]),
  dx: 2,
  dy: -27,
});

/**
 * The walker's left rim under the housing, BENT onto print. The walker
 * master's rim leaves the title bar's left end at x 62–70 and curves out to
 * the box's left rim (x 106–114 from row 234 down); with the housing in
 * place of the bar's end, print's rim leaves the DROP instead. Row by row
 * print has three parts left of the drop's red: the silver (from the
 * border's inner edge, x0), a dark OUTLINE (luma 20–50 on the scans, 8–14
 * px wide) and the rim's red — `edges` holds, per row, where the outline
 * starts (`s`: the silver's end) and where the red starts (`r`), the median
 * of STX #156 a, PSTX #156s a, STX #153 b, PSTX #153s b, PLST STX-153 b and
 * STX #156 b at 1500 × 2100 (a light blur, "dark" = luma < 55); above row
 * 176 the fronts' red edge alone (the backs' ▲▼ housing reads its own
 * outline there), the outline 12 px wide — so the silver enters as a
 * wedge from row ~172, on print's diagonal, and the outline above it runs
 * into the border. The bend PAINTS that: the silver is the master's own,
 * `sourceDy` rows lower (mirrored about `silverMaxX`, past which the source
 * has its own outline), the outline and the red are the master's OWN rim
 * at `profileRow` (where its rim is straight: `profile` names the columns —
 * the silver's two antialias px, the outline's first two, its core, its
 * last two and the red), and the red runs `redReach` px on (the housing,
 * grafted after, covers it with its own feathered edge). It fades into the
 * master over `fadeRows` at the zone's last rows (where print's edges and
 * the master's meet: s 105–106, r 114–115). Above the zone, rows
 * `borderRows`, print's drop meets the black BORDER: the walker's silver
 * and outline left of the drop are painted the border's black
 * (borderLeftOfDrop).
 */
export const RIM_BEND = Object.freeze({
  rows: Object.freeze([158, 232]),
  x0: 60,
  maxX: 125,
  sourceDy: 70,
  silverMaxX: 96,
  profileRow: 234,
  profile: Object.freeze({ silverRamp: Object.freeze([104, 105]), outlineIn: Object.freeze([106, 107]), core: 110, outlineOut: 114, redIn: 115, red: 117 }),
  redReach: 12,
  // The silver's TIP (where the wedge leaves the border) is in shadow on
  // print: the columns within `tipCols` of x0 are darkened towards the
  // outline's core over their first `tipRows` rows of silver (print, the
  // fronts' mean at x 62–64: luma 60–100 at row 174–176, 120–140 by 180).
  tipCols: 8,
  tipRows: 7,
  tipShade: 0.8,
  fadeRows: 6,
  borderRows: Object.freeze([150, 158]),
  edges: Object.freeze([
    // [row, s, r]: rows 158–174 the fronts' red edge, s = r − 12.
    [158, 49, 61], [160, 50, 62], [162, 52, 64], [164, 54, 66], [166, 56, 68], [168, 58, 70], [170, 60, 72],
    [172, 61, 73], [174, 63, 75],
    [176, 64.5, 76.5], [178, 67, 78], [180, 69.5, 80.5], [182, 71.5, 83], [184, 74, 85], [186, 76.5, 87.5],
    [188, 79.5, 89.5], [190, 81.5, 92], [192, 83.5, 95], [194, 85.5, 97.5], [196, 88, 100.5], [198, 90.5, 104],
    [200, 93, 107], [202, 96, 108], [204, 98, 109.5], [206, 99.5, 110.5], [208, 101.5, 112], [210, 103, 112.5],
    // (From row 212 the medians are held non-decreasing — a rounded edge
    // that steps back a px reads as a tooth: 216 r 113.5 → 113, 224 / 226 /
    // 230 / 232 s 105.5 → 106, 226 r 113.5 → 114.)
    [212, 104.5, 112.5], [214, 105.5, 113], [216, 105.5, 113], [218, 105.5, 113], [220, 106, 113.5],
    [222, 106, 114], [224, 106, 114], [226, 106, 114], [228, 106, 114.5], [230, 106, 114.5],
    [232, 106, 115],
  ].map((row) => Object.freeze(row))),
});

/** Print's outline start (`s`) and red start (`r`) at a row of the bend,
 *  linear between the measured rows, rounded to whole px. */
export function bendEdgesAt(y) {
  const rows = RIM_BEND.edges;
  const lerp = (i, t) => [rows[i - 1][1] + (rows[i][1] - rows[i - 1][1]) * t, rows[i - 1][2] + (rows[i][2] - rows[i - 1][2]) * t];
  let s = rows[rows.length - 1][1];
  let r = rows[rows.length - 1][2];
  if (y <= rows[0][0]) [s, r] = [rows[0][1], rows[0][2]];
  else
    for (let i = 1; i < rows.length; i += 1) {
      if (y <= rows[i][0]) {
        [s, r] = lerp(i, (y - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]));
        break;
      }
    }
  return { s: Math.round(s), r: Math.round(r) };
}

/** The bend's pixel source at (x, y) for a row's edges: the base master's
 *  [sx, sy], or null where the bend leaves the pixel alone. */
export function bendSourceAt(x, y, { s, r }) {
  const { x0, sourceDy, silverMaxX, profileRow: py, profile, redReach, maxX } = RIM_BEND;
  if (x < x0 || x >= Math.min(maxX, r + redReach)) return null;
  // The red: the outline's last two px, then the rim's own red.
  if (x >= r) return [x === r ? profile.redIn : profile.red, py];
  if (x === r - 1) return [profile.outlineOut, py];
  // The outline: its first two px (only beside silver), then its core.
  if (x >= s) {
    const k = x - s;
    if (k < 2 && s - 2 >= x0) return [profile.outlineIn[k], py];
    return [profile.core, py];
  }
  // The silver's antialias into the outline, then the silver itself.
  if (x >= s - 2) return [profile.silverRamp[x - (s - 2)], py];
  const sx = x <= silverMaxX ? x : 2 * silverMaxX - x;
  return [sx, y + sourceDy];
}

/** The first row of the zone whose silver reaches column x (x < s − 2). */
export function bendSilverTop(x) {
  for (let y = RIM_BEND.rows[0]; y < RIM_BEND.rows[1]; y += 1) if (x < bendEdgesAt(y).s - 2) return y;
  return RIM_BEND.rows[1];
}

/** How far the silver at (x, y) is shaded towards the outline's core: the
 *  tip's shadow (RIM_BEND.tipCols / tipRows / tipShade), 0 elsewhere. */
export function bendTipShade(x, y) {
  const { x0, tipCols, tipRows, tipShade } = RIM_BEND;
  if (x - x0 >= tipCols) return 0;
  const v = y - bendSilverTop(x);
  if (v < 0 || v >= tipRows) return 0;
  return tipShade * (1 - v / tipRows) * (1 - (x - x0) / tipCols);
}

/**
 * Bend the walker's left rim under the housing onto print (RIM_BEND): for
 * each row of the zone, the silver (its tip shaded, bendTipShade), the
 * outline and the red painted from the base master's own pixels
 * (bendSourceAt), faded into what is there over the zone's last `fadeRows`
 * (premultiplied). Run BEFORE the housing graft, which covers the red with
 * its own feathered edge. `base` is the walker master (the source); `out`
 * is written. Returns the pixels changed.
 */
export function bendRim(out, base) {
  const { rows, fadeRows, profileRow, profile } = RIM_BEND;
  const core = (profileRow * W + profile.core) * 4;
  let changed = 0;
  for (let y = rows[0]; y < rows[1]; y += 1) {
    const edges = bendEdgesAt(y);
    const fade = Math.min(1, (rows[1] - y) / fadeRows);
    for (let x = RIM_BEND.x0; x < RIM_BEND.maxX; x += 1) {
      const src = bendSourceAt(x, y, edges);
      if (!src) continue;
      const [sx, sy] = src;
      if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
      const o = (y * W + x) * 4;
      const s = (sy * W + sx) * 4;
      const shade = sy !== profileRow ? bendTipShade(x, y) : 0;
      const px = [0, 1, 2].map((c) => base[s + c] * (1 - shade) + base[core + c] * shade);
      const before = [out[o], out[o + 1], out[o + 2], out[o + 3]];
      const aD = out[o + 3] * (1 - fade);
      const aS = base[s + 3] * fade;
      const a = aD + aS;
      if (a <= 0) {
        out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
      } else {
        for (let c = 0; c < 3; c += 1) out[o + c] = Math.round((out[o + c] * aD + px[c] * aS) / a);
        out[o + 3] = Math.round(a);
      }
      if (out[o] !== before[0] || out[o + 1] !== before[1] || out[o + 2] !== before[2] || out[o + 3] !== before[3]) changed += 1;
    }
  }
  return changed;
}

/**
 * Paint the black border over the walker's silver and outline LEFT of the
 * drop on rows RIM_BEND.borderRows (print: the drop's rim band meets the
 * border there; below, the bend's outline and silver take over): from x0
 * rightwards, each pixel lerped towards opaque black by (1 − the housing's
 * weight at it), up to the first pixel the housing covers whole. Returns
 * the pixels changed.
 */
export function borderLeftOfDrop(out) {
  const [y0, y1] = RIM_BEND.borderRows;
  let changed = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = RIM_BEND.x0; x < GRAFT_RECTS.housing.x1; x += 1) {
      const w = housingWeightAt(x - HOUSING.dx, y - HOUSING.dy);
      if (w >= 1) break;
      const o = (y * W + x) * 4;
      const before = [out[o], out[o + 1], out[o + 2], out[o + 3]];
      const aD = out[o + 3] * w;
      const aS = 255 * (1 - w);
      const a = aD + aS;
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round((out[o + c] * aD) / a);
      out[o + 3] = Math.round(a);
      if (out[o] !== before[0] || out[o + 1] !== before[1] || out[o + 2] !== before[2] || out[o + 3] !== before[3]) changed += 1;
    }
  }
  return changed;
}

/**
 * The modal master with the LOWER part of its drop's rim band made flat
 * (the band's own colour, read on the band at (205, 161)): below the
 * centre's row + `flatBelowDy`, within `flatHalfWidth` of the centre's
 * column (where the drop is still its circle — the teardrop's tip carries
 * its ring further out) and between the ring's outline (r 61.5) and the
 * disc's edge, the m15mdfc master also paints the M15 frame's window
 * corner and rim junction, which sit elsewhere on the walker (print's band
 * is flat there). Returns a new buffer.
 */
export function withFlatLowerBand(modal) {
  const { cx, cy, radius, flatBelowDy, flatHalfWidth, bandInner } = HOUSING;
  const out = Buffer.from(modal);
  const b = (161 * W + 205) * 4;
  const band = [modal[b], modal[b + 1], modal[b + 2], modal[b + 3]];
  for (let y = Math.floor(cy + flatBelowDy); y < Math.ceil(cy + radius + 1); y += 1) {
    for (let x = Math.floor(cx - flatHalfWidth); x < Math.ceil(cx + flatHalfWidth); x += 1) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d < bandInner || d > radius) continue;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 4; c += 1) out[o + c] = band[c];
    }
  }
  return out;
}

/** The strip's graft: Card Conjurer's Flipside mask on the modal master's
 *  rows (dx = dy = 0), and the FOOT under it left of the chevron — the
 *  modal master's black bottom bar, x 44–650 × y 1950–1976 (the walker's
 *  rounded box corner dips to 1957 on some keys under the strip's bottom
 *  outline at 1955; right of 650 the chevron's lower edge meets the walker's
 *  own rim, 1921–1937, which stays). */
export const STRIP = Object.freeze({ dx: 0, dy: 0 });
export const FOOT = Object.freeze({ x0: 44, x1: 650, y0: 1950, y1: 1976 });

/** The rects outside which a master is the walker's own pixels (a back's
 *  toned bars excepted): the housing's reach on the walker and the strip's
 *  box with its foot. Half-open, HD px. */
export const GRAFT_RECTS = Object.freeze({
  housing: Object.freeze({ x0: 30, x1: 240, y0: 50, y1: 236 }),
  strip: Object.freeze({ x0: 30, x1: 715, y0: 1855, y1: 1980 }),
});

/**
 * The modal back's dark ratio per channel (r, g, b): Card Conjurer's modal
 * spell back over its front (img/frames/modal/regular/<k>b.png ÷ <k>.png;
 * `c` the pack's artifact pair, as the importer reads `c`), the median over
 * the title bar's face (x 1000–1150, rows 118–205 at HD), measured
 * 2026-12-09 — interquartile ≤ 0.023 on every channel but `m`'s blue
 * (0.050): a per-channel multiply of one texture. The builder re-reads the
 * pack and refuses a drift past 0.01.
 */
export const MODAL_DARK_RATIO = Object.freeze({
  w: Object.freeze([0.8, 0.778, 0.781]),
  u: Object.freeze([0.399, 0.648, 0.841]),
  b: Object.freeze([0.495, 0.491, 0.489]),
  r: Object.freeze([0.675, 0.313, 0.209]),
  g: Object.freeze([0.348, 0.498, 0.367]),
  m: Object.freeze([0.839, 0.795, 0.61]),
  c: Object.freeze([0.736, 0.743, 0.749]),
});
/** Where the ratio is read (HD px, half-open). */
export const DARK_RATIO_REGION = Object.freeze({ x0: 1000, x1: 1150, y0: 118, y1: 205 });
export const DARK_RATIO_TOLERANCE = 0.01;

/** The back's per-channel bar gain for a key: the dark ratio times
 *  MDFC_BACK_TONES' bar gain (`bars`, 1 where the table has none).
 *  @param {string} key
 *  @param {Readonly<Record<string, Readonly<{ bars?: number }>>>} mdfcBackTones
 *  @returns {number[]} */
export function backBarGains(key, mdfcBackTones) {
  const ratio = /** @type {Record<string, readonly number[]>} */ (MODAL_DARK_RATIO)[key];
  if (!ratio) throw new Error(`backBarGains: no dark ratio for ${key}`);
  const tone = mdfcBackTones[key]?.bars ?? 1;
  return ratio.map((r) => r * tone);
}

/** The luma (Rec. 709, as the importer's) at which the bars' darkening
 *  starts to fade, per key — 10 above the walker master's bar face (its
 *  median luma on the title bar: w 237, u 205, b 178, r 210, g 200, m 187,
 *  c 208) — to none at 255: the face and its texture take the whole gain,
 *  only the bevel's light top line keeps part of its light, as Card
 *  Conjurer's own back does (its ratio rises to 0.6–0.9 above the face's
 *  luma on u and r). */
export const BACK_BAR_RAMP_LO = Object.freeze({ w: 247, u: 215, b: 188, r: 220, g: 210, m: 197, c: 218 });
export const BACK_BAR_RAMP_HI = 255;

const lumaAt = (buf, o) => 0.2126 * buf[o] + 0.7152 * buf[o + 1] + 0.0722 * buf[o + 2];

/**
 * Multiply the colour of every pixel a mask covers by a PER-CHANNEL gain
 * (the back's bars), weighted by the mask's coverage and faded to ×1 across
 * the pixel's own luma from `lo` (the whole gain) to `hi` (none). Alpha
 * kept; rounded, clamped. Returns a new buffer. `masks` are raw RGBA at the
 * image's size; a pixel takes the largest coverage of them.
 */
export function toneBarsRgb(buf, masks, gains, lo, hi = BACK_BAR_RAMP_HI) {
  if (!(Array.isArray(gains) && gains.length === 3 && gains.every((g) => Number.isFinite(g) && g >= 0))) {
    throw new Error(`toneBarsRgb: bad gains ${JSON.stringify(gains)}`);
  }
  if (!(lo >= 0 && hi > lo && hi <= 255)) throw new Error(`toneBarsRgb: bad ramp ${lo}–${hi}`);
  const n = W * H;
  for (const m of masks) if (!m || m.length !== n * 4) throw new Error("toneBarsRgb: a mask is not 1500x2100 RGBA");
  const out = Buffer.from(buf);
  for (let p = 0; p < n; p += 1) {
    const o = p * 4;
    if (buf[o + 3] === 0) continue;
    let m = 0;
    for (const mask of masks) m = Math.max(m, mask[o + 3] / 255);
    if (m === 0) continue;
    const l = lumaAt(buf, o);
    const s = l <= lo ? 0 : l >= hi ? 1 : (l - lo) / (hi - lo);
    const t = 1 - s * s * (3 - 2 * s);
    if (t === 0) continue;
    for (let c = 0; c < 3; c += 1) {
      const g = 1 + (gains[c] - 1) * m * t;
      out[o + c] = Math.min(255, Math.round(buf[o + c] * g));
    }
  }
  return out;
}

/** The tip's left edge at a row of the MODAL master (linear between the
 *  measured rows), or null outside them. */
export function tipLeftAt(y) {
  const rows = HOUSING.tipLeft;
  if (y < rows[0][0] || y > rows[rows.length - 1][0]) return null;
  for (let i = 1; i < rows.length; i += 1) {
    const [y1, x1] = rows[i];
    if (y <= y1) {
      const [y0, x0] = rows[i - 1];
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
  }
  return rows[rows.length - 1][1];
}

const ramp = (d, feather) => (d <= -feather / 2 ? 1 : d >= feather / 2 ? 0 : 0.5 - d / feather);

/**
 * The housing's weight at a pixel centre of the MODAL master (0…1): the
 * drop's disc to its rim band's outer edge, its tip from the measured left
 * edge to the centre's column, and on the bar's rows its outline and shade
 * out to `barRadius`, fading into the bar.
 */
export function housingWeightAt(sx, sy) {
  const { cx, cy, radius, feather, barRows, barRadius, barFeather } = HOUSING;
  const x = sx + 0.5;
  const y = sy + 0.5;
  const d = Math.hypot(x - cx, y - cy);
  let w = ramp(d - radius, feather);
  const left = tipLeftAt(y);
  if (left !== null && x < cx) w = Math.max(w, ramp(left - x, feather));
  if (x > cx && y >= barRows[0] && y < barRows[1]) w = Math.max(w, ramp(d - barRadius, barFeather));
  return Math.max(0, Math.min(1, w));
}

/**
 * Lerp `src` into `out` with a weight per TARGET pixel (premultiplied by
 * alpha), reading `src` moved by (dx, dy): target (x, y) takes source
 * (x − dx, y − dy). `weightAt(sx, sy)` is given SOURCE coordinates. Only
 * the half-open target rect is visited. Returns the pixels changed.
 */
export function graftShifted(out, src, rect, dx, dy, weightAt) {
  let changed = 0;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const sx = x - dx;
      const sy = y - dy;
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
      const w = weightAt(sx, sy);
      if (w <= 0) continue;
      const o = (y * W + x) * 4;
      const s = (sy * W + sx) * 4;
      const before = [out[o], out[o + 1], out[o + 2], out[o + 3]];
      if (w >= 1) {
        out[o] = src[s];
        out[o + 1] = src[s + 1];
        out[o + 2] = src[s + 2];
        out[o + 3] = src[s + 3];
      } else {
        const aD = out[o + 3] * (1 - w);
        const aS = src[s + 3] * w;
        const a = aD + aS;
        if (a <= 0) {
          out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
        } else {
          for (let c = 0; c < 3; c += 1) out[o + c] = Math.round((out[o + c] * aD + src[s + c] * aS) / a);
          out[o + 3] = Math.round(a);
        }
      }
      if (out[o] !== before[0] || out[o + 1] !== before[1] || out[o + 2] !== before[2] || out[o + 3] !== before[3]) changed += 1;
    }
  }
  return changed;
}

/** The strip's weight at a pixel of the modal master: the Flipside mask's
 *  alpha, or the foot's rect. `maskAlpha` is the mask's alpha plane. */
export function stripWeightAt(maskAlpha) {
  return (sx, sy) => {
    const inFoot = sx >= FOOT.x0 && sx < FOOT.x1 && sy >= FOOT.y0 && sy < FOOT.y1;
    return inFoot ? 1 : maskAlpha[sy * W + sx] / 255;
  };
}

/** Whether a pixel is inside a graft rect. */
export function inGraftRects(x, y) {
  return Object.values(GRAFT_RECTS).some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1);
}

/**
 * Pixels of `out` that differ from `base` OUTSIDE the graft rects and (on a
 * back) outside the bar masks' coverage — none may (the builder refuses).
 */
export function outsideGrafts(out, base, barMasks = []) {
  let n = 0;
  for (let p = 0; p < W * H; p += 1) {
    const x = p % W;
    const y = (p - x) / W;
    if (inGraftRects(x, y)) continue;
    const o = p * 4;
    if (barMasks.some((m) => m[o + 3] > 0)) continue;
    if (out[o] !== base[o] || out[o + 1] !== base[o + 1] || out[o + 2] !== base[o + 2] || out[o + 3] !== base[o + 3]) n += 1;
  }
  return n;
}

/**
 * The strip rider identity (TODO 5.1c's model): inside a rider's cut
 * (`inside`, the published pieces' block-snapped interior) the master is
 * the modal master's own pixels — so the published piece of either key
 * lies on it 1:1. Returns the pixels that differ.
 */
export function riderIdentity(out, modal, inside) {
  let n = 0;
  for (let p = 0; p < W * H; p += 1) {
    if (!inside[p]) continue;
    const o = p * 4;
    if (out[o] !== modal[o] || out[o + 1] !== modal[o + 1] || out[o + 2] !== modal[o + 2] || out[o + 3] !== modal[o + 3]) n += 1;
  }
  return n;
}

/** The per-channel median ratio of `back` over `front` in a region (each
 *  channel's pixels with the front above 8), and its interquartile range.
 *  @param {Uint8Array} front
 *  @param {Uint8Array} back
 *  @param {{ x0: number, x1: number, y0: number, y1: number }} [region]
 *  @returns {{ median: number, iqr: number }[]} */
export function channelRatio(front, back, region = DARK_RATIO_REGION) {
  const ch = [[], [], []];
  for (let y = region.y0; y < region.y1; y += 1) {
    for (let x = region.x0; x < region.x1; x += 1) {
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c += 1) if (front[o + c] > 8) ch[c].push(back[o + c] / front[o + c]);
    }
  }
  const q = (a, p) => a[Math.floor(p * (a.length - 1))];
  return ch.map((a) => {
    a.sort((p, r) => p - r);
    return { median: q(a, 0.5), iqr: q(a, 0.75) - q(a, 0.25) };
  });
}
