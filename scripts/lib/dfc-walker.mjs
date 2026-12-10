// ---------------------------------------------------------------------------
// dfc-walker.mjs — the TRANSFORM planeswalker bodies (TODO 5.13b) as DATA
// plus the pixel functions that build them. Read by
// scripts/build-dfc-walker-frames.mjs and its unit test.
//
// Research 2026-12-05 (design-backup/dfc-walkers/research: Scryfall PNG
// scans at 745 × 1040 resized to 1500 × 2100, Lanczos; every number below is
// a measurement recorded there — data/measurements.json, data/align-*.jsonl,
// data/tones-*.json — or re-measured on the same scans for 5.13b, said so
// where it is), the owner's answers Q1–Q11 all "as recommended" (2026-12-06).
// The four bodies, each the PUBLISHED m15pw master (Card Conjurer's regular
// planeswalker frame, byte for byte but its card-corner cut) with:
//
//   m15pwdfcfront      the walker 'Transform (Front)' pack's icon WELL at
//                      the title bar's left end (ring, black disc, the
//                      bar's concave end, the rim around it) and its RIM
//                      NOTCH on the box's right edge (the frame body cut
//                      away under it, as every print: INR #197, V17 #9,
//                      ECL #61 — EMPTY on print, no reverse loyalty), its
//                      interior the box's wash (NOTCH_WASH);
//   m15pwdfcbackspark  the same well, LIGHT bars (owner Q2: the spark
//                      family's backs — ORI ×5, M19's Bolas — print the
//                      colour's regular walker bars, luma 168–238);
//   m15pwdfcbackleft   the same well, DARK bars (the sun / moon family's
//                      backs: SOI / MID Arlinn, V17 Garruk);
//   m15pwdfcback       DARK bars, the ▼ well at the RIGHT end (every walker
//                      back since 2022: MH3, INR, MOM, ECL): the front's
//                      well mirrored, m15dfcback's ▼ disc in it.
//
// The well and the notch are Card Conjurer's own pixels where its walker
// FRONT ('transform/<k>f.png') differs from its regular walker frame — the
// rest of both files is the same image (measured: 18.5–19 k px in the well,
// 4.6 k in the notch, a few stray rows elsewhere the build leaves alone) —
// so a graft is seamless by construction: outside the dilated difference
// the two are within 6 levels. The dark bars are the regular bars times
// Card Conjurer's OWN dark ratio (its walker back 'transform/<k>b.png' over
// its regular frame, per channel, the bars' median; IQR ≤ 0.02 but gold's
// 0.03–0.08: a multiply of the same texture), times DFC_BACK_TONES' bars
// gain — the transform back bodies' tone pass onto print (5.1a): Card
// Conjurer's walker back bars ARE its non-walker transform back's, key for
// key (research data/tones-masters.json), so the gain that took those onto
// print takes these there too. The box is never toned: a dark back darkens
// its bars only (INR #230 / #197: front and back box read the same).
//
// The ▼ well is the front's left well MIRRORED onto the bar's right end
// (the walker frame is mirror-symmetric: Card Conjurer's walker masks match
// their mirror images within a few edge pixels), its frame-body pixels the
// base's own texture with the well's shading carried over, and the
// published m15dfcback's ▼ disc in it moved (0, −27.5): see V_DISC.
//
// Keys w u b r g m only: no colourless or artifact walker double-faced card
// was ever printed (owner plan: no c / a). Tall twins are 5.13f.
//
// The PAIRS (TODO 5.13g, 2026-12-10; the walker pairs' recipe, #892, run
// over each body's own masters): `<template>/<pair>` = the body's GOLD
// master whole with its RIM — Card Conjurer's walker Pinline region, and
// inside the pieces' rects the walker transform pack's own pinline masks
// (the rim round the well, the notch, the mirrored ▼ well) — split between
// the body's two colour masters, the first colour on the left. Print
// (design-backup/walker-dfc-pairs: every two-colour 2015-frame printing of
// each body against its masters) is the gold dress on all of them — the
// stone and the bars (light on the front, dark on a dark back) the gold
// master's, the rim round the left well the first colour's and round the
// notch and the ▼ well the second's — and the rim splits as the walker's
// on the front and the 2016–22 back (PAIR_RAMPS.walkerRim) but WIDE on the
// ▼ back (PAIR_RAMPS.walkerDfcBackRim). No hybrid dress: a transform back
// has no cost (its dress can never be the hybrid one), and no hybrid-cost
// walker front was printed. Each pair's shield is cut out of its master
// (the front publishes `loyalty/<pair>`; a back's cut is m15pw's
// `loyalty/<pair>` to the byte — checked).
//
// The RIDERS (owner Q7: re-cut onto print before first use) — the spark
// family's glyphs, which no profile drew before 5.13b:
//   • dfcicon/spark/<key> — the FRONT's spark on a dark disc TINTED by the
//     frame (print: luma 36–104 by colour, never black), one per colour key;
//   • dfcicon/planeswalker/print — the walker back's planeswalker glyph,
//     ~30 % smaller in area than Card Conjurer's (63 × 74 px against 74 × 93).
// Both from Card Conjurer's own icon SVGs, the glyph's ink box set to
// print's, on a black disc of the published riders' size.
//
// Pure: no I/O. Every number here is DATA; no scan is read by a build.
// ---------------------------------------------------------------------------

export const W = 1500;
export const H = 2100;

/** The colour keys every walker body publishes (no `c` / `a`: never printed). */
export const WALKER_KEYS = ["w", "u", "b", "r", "g", "m"];

/** The four transform walker bodies: which pieces each takes. `well` is the
 *  left icon well (the front pack's), `notch` the box's rim notch (front
 *  only), `dark` the bars' tone (through the pack's title mask with the
 *  well cut out at the `left`, or mirrored for the ▼ at the `right`),
 *  `vWell` the ▼ well (the left well mirrored, the ▼ disc in it),
 *  `ownShield` whether the body publishes its own loyalty shield (the
 *  front: the notch's black beside it) — a back's is m15pw's byte for byte
 *  (the build checks it) and its profile draws m15pw's. */
export const DFC_WALKER_TEMPLATES = Object.freeze({
  m15pwdfcfront: Object.freeze({ ownShield: true, label: "Transform walker front", well: true, notch: true, dark: null, vWell: false }),
  m15pwdfcbackspark: Object.freeze({ ownShield: false, label: "Transform walker back (spark, 2015–18)", well: true, notch: false, dark: null, vWell: false }),
  m15pwdfcbackleft: Object.freeze({ ownShield: false, label: "Transform walker back (2016–22)", well: true, notch: false, dark: "left", vWell: false }),
  m15pwdfcback: Object.freeze({ ownShield: false, label: "Transform walker back (2022–)", well: false, notch: false, dark: "right", vWell: true }),
});

/** Card Conjurer files (the pinned commit), relative to its repo root. */
const PW = "img/frames/planeswalker";
export const CC_WALKER = Object.freeze({
  regular: (key) => `${PW}/regular/planeswalkerFrame${key.toUpperCase()}.png`,
  front: (key) => `${PW}/transform/${key}f.png`,
  /** The walker transform pack's title mask: the bar with the well's
   *  concave cut (the dark left back's bars are toned through it). */
  titleWithWell: `${PW}/transform/title.svg`,
  /** The walker transform pack's FRONT frame mask (the textured body: the
   *  ▼ well's mirror keeps the base's own texture there). */
  frameFront: `${PW}/transform/frameFront.svg`,
  /** The regular walker title and type masks. */
  title: `${PW}/regular/planeswalkerMaskTitle.png`,
  type: `${PW}/regular/planeswalkerMaskType.png`,
  /** The rim masks the pairs split through (TODO 5.13g, PAIR_RIM_PIECES):
   *  the regular walker's Pinline, and the walker transform pack's own —
   *  the back's (the well) and the front's (the well and the notch). */
  regularPinline: `${PW}/regular/planeswalkerMaskPinline.png`,
  pinline: `${PW}/transform/pinline.svg`,
  pinlineFront: `${PW}/transform/pinlineFront.svg`,
  /** The loyalty shield's mask (m15pw's cut, SHIELD_BOX). */
  loyalty: `${PW}/maskLoyalty.png`,
  /** The icon glyphs (the m15 transform pack's: CC_RIDERS.dfcicon). */
  sparkIcon: "img/frames/m15/transform/icons/spark.svg",
  planeswalkerIcon: "img/frames/m15/transform/icons/planeswalker.svg",
});

/** Where the front pack's pieces are looked for: a pixel is grafted where
 *  the front differs from the regular frame by more than DIFF_LEVELS on any
 *  channel, dilated DILATE_PX px (the anti-aliased fringe comes from the
 *  same file as the piece), inside these rects only. The difference's own
 *  boxes: the well 60–227 × 60–244 (gold reaches 399 in a few stray bar
 *  pixels left alone), the notch 1384–1457 × 1650–1868. */
export const WELL_RECT = Object.freeze({ x0: 40, y0: 40, x1: 250, y1: 264 });
export const NOTCH_RECT = Object.freeze({ x0: 1370, y0: 1636, x1: 1472, y1: 1884 });
export const DIFF_LEVELS = 6;
export const DILATE_PX = 3;

/** The notch's interior (the front only): Card Conjurer's walker front cuts
 *  the box's see-through window out INTO the notch (up to x ≈ 1418), where
 *  print fills it with the ability box's own wash — the box runs into the
 *  point (INR #197, V17 #9, ECL #61). Our rows' stripes end at the rules
 *  slot (1380 px), so the window there would show the art bare: the build
 *  paints it with M15PW's first stripe, rgba(244, 238, 226, 0.78), wherever
 *  the front is see-through and m15pw is not, and the front's art slot
 *  reaches past it (the art under the wash, as under the stripes). */
export const NOTCH_WASH = Object.freeze({ rgb: Object.freeze([244, 238, 226]), alpha: 0.78 });

/** Card Conjurer's own dark ratio: its walker back's bars over its regular
 *  walker's, per channel (R, G, B), the median over the bars (research
 *  data/measurements.json `cc_dark_over_regular_per_channel`; IQR ≤ 0.02
 *  on w u b r g, 0.03–0.08 on gold). */
export const DARK_RATIO = Object.freeze({
  w: Object.freeze([0.725, 0.69, 0.673]),
  u: Object.freeze([0.423, 0.608, 0.761]),
  b: Object.freeze([0.495, 0.491, 0.491]),
  r: Object.freeze([0.595, 0.275, 0.142]),
  g: Object.freeze([0.332, 0.456, 0.348]),
  m: Object.freeze([0.788, 0.712, 0.408]),
});

/** The dark bars' gain per channel for a key: the dark ratio times the
 *  transform backs' bars gain onto print (DFC_BACK_TONES[key].bars, passed
 *  in: scripts/lib/cc-frames.mjs owns it). */
export function darkGains(key, barsTone) {
  const ratio = DARK_RATIO[key];
  if (!ratio) throw new Error(`darkGains: no dark ratio for ${key}`);
  if (!(barsTone > 0)) throw new Error(`darkGains: bad bars tone ${barsTone}`);
  return ratio.map((r) => r * barsTone);
}

/** The ▼ well (the 2022+ back): the front pack's LEFT well mirrored onto
 *  the bar's right end — the walker frame is mirror-symmetric, so the
 *  mirrored well's rim runs into the frame's right rim and stem as the
 *  prints' does — with the published m15dfcback's ▼ disc (the black disc
 *  and its ▼, inside the white ring) moved (0, −27.5) onto it: the walker's
 *  title bar sits 26–27 px above M15's. The well's centre is the mirrored
 *  front well's, (1355.5, 133.5): 4.5 px right of the walker prints' ▼
 *  (1351.0, 133.7 on six, within 1 px) — the same 4–6 px Card Conjurer's
 *  wells sit OUTWARD of print on every body (the front's left well 5.5 px
 *  left of it, m15dfcback's ▼ 4–6 px right; both kept). (The plan's ▼
 *  well — m15dfcback's whole well moved (−4.5, −27.5) — drew M15's rim
 *  over the walker frame: its circle stood out on the frame body and the
 *  walker bar's own corners showed beyond it; 5.13b's sheet.) */
export const V_DISC = Object.freeze({
  centre: Object.freeze([1355.5, 133.7]),
  from: Object.freeze([1355.5, 161.2]),
  radius: 54,
});

/** The loyalty shield's box (scripts/lib/cc-frames.mjs SHIELD_BOX, as m15pw
 *  cuts it): the front's own shield is cut out through Card Conjurer's
 *  loyalty mask — it carries the notch's black where the frame body is cut
 *  away beside it; a back's cut is m15pw's to the byte. */
export { SHIELD_BOX } from "./cc-frames.mjs";

// ---------------------------------------------------------------------------
// The pairs (TODO 5.13g).
// ---------------------------------------------------------------------------

/** The ten pairs every body publishes (printed order, first colour left). */
export { TWO_COLOR_PAIRS as WALKER_PAIR_KEYS } from "./pair-ramp.mjs";

/** The split ramp each body's rim takes (a PAIR_RAMPS name) — print,
 *  de-shaded between each body's own two colour masters (2026-12-10):
 *  the FRONT (SOI / MID / V17 / INR #230 Arlinn R|G, 20 fits) 46.1 / 50.5 /
 *  55.0 %W at 10 / 50 / 90 %; the 2016–22 DARK left back (SOI / MID / V17
 *  Arlinn R|G, V17 Garruk B|G, 17 fits) 45.2 / 49.6 / 54.9 — both the
 *  walker's own rim; the ▼ back (INR #230 R|G, #197 B|G, MH3 #237 R|W, #242
 *  G|U, #245 W|B, #247 U|R, #251 B|G and their prereleases, MOM #239 W|U and
 *  its prerelease: 45 fits) 41.6 / 50.3 / 58.9 — wide. The spark back has no
 *  two-colour print (ORI's five are mono, M19's Bolas three-colour): it
 *  splits as the left back it shares its pack and years with. */
export const PAIR_RAMP_OF = Object.freeze({
  m15pwdfcfront: "walkerRim",
  m15pwdfcbackspark: "walkerRim",
  m15pwdfcbackleft: "walkerRim",
  m15pwdfcback: "walkerDfcBackRim",
});

/** The rim's mask of each body: Card Conjurer's regular walker Pinline,
 *  and inside the pieces' rects the walker transform pack's own pinline
 *  (`transform/pinlineFront.svg` — the well and the notch — on the front,
 *  `transform/pinline.svg` — the well — on a left back, the same MIRRORED
 *  on the ▼ back, whose well is the front's mirrored), so the rim round a
 *  piece splits with the rest of the rim and the piece's ring, disc and bar
 *  end stay the gold master's. The two masks rasterise the same rim a
 *  little apart (their anti-aliasing differs on ~9 k px of the frame, up to
 *  110 levels), so inside each rect the switch is FEATHERED over
 *  RIM_MASK_FEATHER px from the rect's edge — no step where the rim crosses
 *  it. */
export const PAIR_RIM_PIECES = Object.freeze({
  m15pwdfcfront: Object.freeze({ mask: "pinlineFront", mirror: false, rects: Object.freeze([WELL_RECT, NOTCH_RECT]) }),
  m15pwdfcbackspark: Object.freeze({ mask: "pinline", mirror: false, rects: Object.freeze([WELL_RECT]) }),
  m15pwdfcbackleft: Object.freeze({ mask: "pinline", mirror: false, rects: Object.freeze([WELL_RECT]) }),
  m15pwdfcback: Object.freeze({ mask: "pinline", mirror: true, rects: Object.freeze([Object.freeze(mirrorRect(WELL_RECT))]) }),
});
export const RIM_MASK_FEATHER = 8;

/** The weight of the piece's mask at (x, y): 1 deep inside a piece rect,
 *  falling linearly to 0 at its edge over `feather` px; 0 outside. */
export function pieceWeightAt(x, y, rects, feather = RIM_MASK_FEATHER) {
  let w = 0;
  for (const r of rects) {
    if (x < r.x0 || x >= r.x1 || y < r.y0 || y >= r.y1) continue;
    const d = Math.min(x - r.x0, r.x1 - 1 - x, y - r.y0, r.y1 - 1 - y) + 1;
    w = Math.max(w, Math.min(1, d / feather));
  }
  return w;
}

/** A body's rim mask (raw RGBA, alpha only): `regular` (Card Conjurer's
 *  walker Pinline) blended into `piece` (the transform pack's pinline,
 *  already mirrored for the ▼ back) by pieceWeightAt. */
export function pairRimMask(regular, piece, rects, feather = RIM_MASK_FEATHER) {
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const o = (y * W + x) * 4 + 3;
      const w = pieceWeightAt(x, y, rects, feather);
      out[o] = w === 0 ? regular[o] : clamp8(regular[o] * (1 - w) + piece[o] * w);
    }
  }
  return out;
}

/** Whether (x, y) lies inside one of `rects`. */
export function inRects(x, y, rects) {
  return rects.some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1);
}

// ---------------------------------------------------------------------------
// The riders (owner Q7).
// ---------------------------------------------------------------------------

/** The riders' canvas: the published dfcicon size (220 px, drawn at 110). */
export const RIDER_SIZE = 220;
/** Drawn px → canvas px. */
const RIDER_SCALE = RIDER_SIZE / 110;

/** The spark front's disc tint per colour key — the median colour of the
 *  disc inside its glyph-free ring on print (re-measured for 5.13b on the
 *  research scans: r < 0.72 R of the dark disc, the glyph left out): ORI
 *  #23 w, #60 u, #106 b, #135 r (its List reprint reads the same), #189 g,
 *  M19 #218 m (gold). `a`, the artifact stand-in of the bodies that dress
 *  one (m15dfcfront), has no print: a least-squares line through the six
 *  (tint = 0.245 × the frame rim around the well + 31) on the artifact
 *  master's silver rim (214, 216, 215) — said as such on the sheet. */
export const SPARK_DISC_TINTS = Object.freeze({
  w: Object.freeze([101, 93, 80]),
  u: Object.freeze([33, 38, 68]),
  b: Object.freeze([65, 58, 58]),
  r: Object.freeze([80, 29, 22]),
  g: Object.freeze([31, 38, 30]),
  m: Object.freeze([113, 105, 74]),
  a: Object.freeze([84, 84, 84]),
});
export const SPARK_RIDER_KEYS = Object.keys(SPARK_DISC_TINTS);

/** The tinted disc's radius, drawn px: print's tint ends 3.5 px inside the
 *  white ring's inner edge (radial profiles of ORI #23 / #60 and M19 #218:
 *  tint to r 48.5, a black line to 52, the ring 52–58), and the published
 *  wells' ring starts at r 55.5 — the black line kept, the tint to 52. */
export const SPARK_TINT_RADIUS = 52;

/** Where a glyph's ink goes, drawn px: its box `w` × `h` (Card Conjurer's
 *  glyph at half coverage, resized to it) and its centre's offset (`dx`,
 *  `dy`) from the disc's. Set so the drawn rider MEASURES as print does —
 *  the ink box at luma > 170 and its centre, re-measured for 5.13b on the
 *  research scans:
 *  - the spark: the medians of ORI #23 / #60 / #106 / #135 / #189 and M19
 *    #218 are 67–70 × 61–63 at (0.25, 6) (Card Conjurer's measures 83 × 75);
 *    its box is that ink, 67.5 × 62 at (0.25, 6);
 *  - the planeswalker glyph: the medians of ORI's five backs are 63 × 73–78
 *    at (1, 4.5) (Card Conjurer's 74 × 93; M19's tall back, 63 × 68, is the
 *    tall twin's). Its thin spikes lose their tips at the threshold, so its
 *    box is 64 × 80 at (1, 2.5) and the drawn ink MEASURES 64 × 75 at
 *    (1, 4.5) — print's. */
export const SPARK_GLYPH = Object.freeze({ w: 67.5, h: 62, dx: 0.25, dy: 6 });
export const PLANESWALKER_GLYPH = Object.freeze({ w: 64, h: 80, dx: 1, dy: 2.5 });

/** Canvas px of a glyph spec. */
export function glyphBoxCanvas(spec) {
  const w = Math.round(spec.w * RIDER_SCALE);
  const h = Math.round(spec.h * RIDER_SCALE);
  const cx = RIDER_SIZE / 2 + spec.dx * RIDER_SCALE;
  const cy = RIDER_SIZE / 2 + spec.dy * RIDER_SCALE;
  return { w, h, left: Math.round(cx - w / 2), top: Math.round(cy - h / 2) };
}

// ---------------------------------------------------------------------------
// Pixel functions (raw RGBA buffers, W × H unless said).
// ---------------------------------------------------------------------------

const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/** The graft map of a front piece: 1 where `front` differs from `regular` by
 *  more than DIFF_LEVELS on any channel inside `rect`, dilated DILATE_PX
 *  (square), and only where the base master is the regular frame's own
 *  pixel (`base` equals `regular`: never over the card-corner cut). */
export function graftMap(front, regular, base, rect, { levels = DIFF_LEVELS, dilate = DILATE_PX } = {}) {
  const hit = new Uint8Array(W * H);
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      const o = (y * W + x) * 4;
      let d = 0;
      for (let c = 0; c < 4; c += 1) d = Math.max(d, Math.abs(front[o + c] - regular[o + c]));
      if (d > levels) hit[y * W + x] = 1;
    }
  }
  const map = new Uint8Array(W * H);
  for (let y = rect.y0; y < rect.y1; y += 1) {
    for (let x = rect.x0; x < rect.x1; x += 1) {
      let on = 0;
      for (let dy = -dilate; dy <= dilate && !on; dy += 1) {
        const yy = y + dy;
        if (yy < rect.y0 || yy >= rect.y1) continue;
        for (let dx = -dilate; dx <= dilate; dx += 1) {
          const xx = x + dx;
          if (xx < rect.x0 || xx >= rect.x1) continue;
          if (hit[yy * W + xx]) {
            on = 1;
            break;
          }
        }
      }
      if (!on) continue;
      const o = (y * W + x) * 4;
      let same = true;
      for (let c = 0; c < 4; c += 1) if (base[o + c] !== regular[o + c]) same = false;
      if (same) map[y * W + x] = 1;
    }
  }
  return map;
}

/** Copy `src` into `out` wherever `map` is set; returns the count. */
export function applyMap(out, src, map) {
  let n = 0;
  for (let p = 0; p < W * H; p += 1) {
    if (!map[p]) continue;
    const o = p * 4;
    out[o] = src[o];
    out[o + 1] = src[o + 1];
    out[o + 2] = src[o + 2];
    out[o + 3] = src[o + 3];
    n += 1;
  }
  return n;
}

/** Where the rows' stripes end: the rules slot's right edge (M15PW 8.5 %
 *  + 83.5 %W = 1380 px). Between it and the box's outline (1384) m15pw shows
 *  the art bare, as everywhere down the box; on the rows the notch's point
 *  opens, the wash starts here so the point reads as one box with the row. */
export const STRIPES_END_X = 1380;

/** Wash the notch's interior: on every row of `rect` where `out` is less
 *  opaque than `base` somewhere (the front's window cut into the point),
 *  every pixel from STRIPES_END_X that is not opaque takes the wash,
 *  composited UNDER what `out` paints there (its anti-aliased edge keeps its
 *  colour). Returns the pixels touched. */
export function washNotch(out, base, rect = NOTCH_RECT, wash = NOTCH_WASH, fromX = STRIPES_END_X) {
  let n = 0;
  for (let y = rect.y0; y < rect.y1; y += 1) {
    let cut = false;
    for (let x = rect.x0; x < rect.x1 && !cut; x += 1) {
      const o = (y * W + x) * 4;
      if (out[o + 3] < base[o + 3]) cut = true;
    }
    if (!cut) continue;
    for (let x = Math.max(rect.x0, fromX); x < rect.x1; x += 1) {
      const o = (y * W + x) * 4;
      if (out[o + 3] >= 255) continue;
      const a = out[o + 3] / 255;
      const w = wash.alpha * (1 - a);
      const na = a + w;
      for (let c = 0; c < 3; c += 1) out[o + c] = clamp8((out[o + c] * a + wash.rgb[c] * w) / na);
      out[o + 3] = clamp8(na * 255);
      n += 1;
    }
  }
  return n;
}

/** Multiply `out`'s colour by `gains` (R, G, B) through a mask's alpha
 *  (`mask` raw RGBA): weight α/255 — a soft mask edge takes part of the
 *  gain. Alpha untouched. Returns the pixels touched. */
export function toneThroughMask(out, mask, gains) {
  let n = 0;
  for (let p = 0; p < W * H; p += 1) {
    const o = p * 4;
    const a = mask[o + 3] / 255;
    if (!a || !out[o + 3]) continue;
    for (let c = 0; c < 3; c += 1) out[o + c] = clamp8(out[o + c] * (1 + (gains[c] - 1) * a));
    n += 1;
  }
  return n;
}

/** `buf` mirrored left ↔ right (x → W − 1 − x): the walker frame is
 *  mirror-symmetric (Card Conjurer's walker title, pinline, frame and
 *  border masks match their mirror images within a few edge pixels), so the
 *  front's left well mirrored is a right well on the same frame. */
export function mirrorX(buf) {
  const out = Buffer.alloc(buf.length);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const s = (y * W + x) * 4;
      const d = (y * W + (W - 1 - x)) * 4;
      out[d] = buf[s];
      out[d + 1] = buf[s + 1];
      out[d + 2] = buf[s + 2];
      out[d + 3] = buf[s + 3];
    }
  }
  return out;
}

/** A rect mirrored left ↔ right. */
export function mirrorRect(rect) {
  return { x0: W - rect.x1, y0: rect.y0, x1: W - rect.x0, y1: rect.y1 };
}

/** Bilinear sample of `src` at (x, y) — premultiplied, so a transparent
 *  neighbour's colour never bleeds in. */
function sampleBilinear(src, x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const acc = [0, 0, 0, 0];
  for (const [xx, yy, w] of [
    [x0, y0, (1 - fx) * (1 - fy)],
    [x0 + 1, y0, fx * (1 - fy)],
    [x0, y0 + 1, (1 - fx) * fy],
    [x0 + 1, y0 + 1, fx * fy],
  ]) {
    if (!w || xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const o = (yy * W + xx) * 4;
    const a = src[o + 3] / 255;
    acc[0] += src[o] * a * w;
    acc[1] += src[o + 1] * a * w;
    acc[2] += src[o + 2] * a * w;
    acc[3] += a * w;
  }
  if (acc[3] <= 0) return [0, 0, 0, 0];
  return [acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3], acc[3] * 255];
}

/**
 * The ▼ back's well: the front pack's left well MIRRORED onto `out` (the
 * base m15pw master): wherever the mirrored front differs from the mirrored
 * regular frame inside the mirrored WELL_RECT (graftMap's rule, never over
 * the base's corner cut), the mirrored front's pixel — but where the
 * mirrored front is FRAME BODY (its frame mask, `frameMask`: the textured
 * body, which is not mirror-symmetric), the base's own texture with the
 * front's shading carried over (the luma ratio of the mirrored front to the
 * mirrored regular, clamped 0–1.3): the rim's shadow on the real texture,
 * never a mirrored texture. Returns { map, count }.
 */
export function graftMirroredWell(out, base, front, regular, frameMask, rect = WELL_RECT) {
  const mf = mirrorX(front);
  const mr = mirrorX(regular);
  const mm = mirrorX(frameMask);
  const map = graftMap(mf, mr, mr, mirrorRect(rect));
  let count = 0;
  const lum = (b, o) => 0.2126 * b[o] + 0.7152 * b[o + 1] + 0.0722 * b[o + 2];
  for (let p = 0; p < W * H; p += 1) {
    if (!map[p]) continue;
    const o = p * 4;
    // Never over the base's corner cut (where it differs from Card
    // Conjurer's regular frame, which is only there).
    let cut = false;
    for (let c = 0; c < 4; c += 1) if (base[o + c] !== regular[o + c]) cut = true;
    if (cut) {
      map[p] = 0;
      continue;
    }
    const t = mm[o + 3] / 255;
    const lr = lum(mr, o);
    const shade = lr > 0 ? Math.min(1.3, lum(mf, o) / lr) : 1;
    for (let c = 0; c < 3; c += 1) out[o + c] = clamp8(mf[o + c] * (1 - t) + base[o + c] * shade * t);
    out[o + 3] = clamp8(mf[o + 3] * (1 - t) + base[o + 3] * t);
    count += 1;
  }
  return { map, count };
}

/** Paint the ▼ disc of `back` (the published m15dfcback master: its black
 *  disc and ▼ inside the white ring) at V_DISC.centre, moved from
 *  V_DISC.from (a vertical move: bilinear between two rows), inside
 *  V_DISC.radius with a one-px edge — black over black at the ring's inner
 *  edge. Returns the pixels touched. */
export function paintVDisc(out, back, spec = V_DISC) {
  const [cx, cy] = spec.centre;
  const dx = spec.from[0] - cx;
  const dy = spec.from[1] - cy;
  const r = spec.radius;
  let n = 0;
  for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y += 1) {
    for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      const w = d <= r - 1 ? 1 : d >= r ? 0 : r - d;
      if (!w) continue;
      const [sr, sg, sb, sa] = sampleBilinear(back, x + dx, y + dy);
      const o = (y * W + x) * 4;
      out[o] = clamp8(out[o] * (1 - w) + sr * w);
      out[o + 1] = clamp8(out[o + 1] * (1 - w) + sg * w);
      out[o + 2] = clamp8(out[o + 2] * (1 - w) + sb * w);
      out[o + 3] = clamp8(out[o + 3] * (1 - w) + sa * w);
      n += 1;
    }
  }
  return n;
}

/**
 * Steps at a graft's edge: pixels just inside the edge of `map` (a 0/1
 * W × H map) that differ from their neighbour just outside by more than
 * `levels` on a channel, where the base's own two pixels there differ by
 * less than `baseLevels` — a seam the graft made, never the base's own
 * edge. Returns the count.
 */
export function seamCount(out, base, map, { levels = 40, baseLevels = 12 } = {}) {
  let seams = 0;
  for (let y = 1; y < H - 1; y += 1) {
    for (let x = 1; x < W - 1; x += 1) {
      if (!map[y * W + x]) continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const q = (y + dy) * W + (x + dx);
        if (map[q]) continue;
        const a = (y * W + x) * 4;
        const b = q * 4;
        let dOut = 0;
        let dBase = 0;
        for (let c = 0; c < 4; c += 1) {
          dOut = Math.max(dOut, Math.abs(out[a + c] - out[b + c]));
          dBase = Math.max(dBase, Math.abs(base[a + c] - base[b + c]));
        }
        if (dOut > levels && dBase < baseLevels) seams += 1;
      }
    }
  }
  return seams;
}

/** The glyph's alpha plane of a Card Conjurer icon raster (`raw` RGBA, a
 *  black disc with the white glyph): the white's coverage inside
 *  `inside` × the disc's radius (the icon's edge ring is black), and its
 *  ink box (coverage ≥ 0.5). */
export function glyphAlpha(raw, size, inside = 0.9) {
  const alpha = new Uint8Array(size * size);
  const c = (size - 1) / 2;
  const R = size / 2;
  let x0 = size;
  let y0 = size;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (Math.hypot(x - c, y - c) > inside * R) continue;
      const o = (y * size + x) * 4;
      const l = (0.2126 * raw[o] + 0.7152 * raw[o + 1] + 0.0722 * raw[o + 2]) * (raw[o + 3] / 255);
      const a = clamp8(l);
      alpha[y * size + x] = a;
      if (a >= 128) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) throw new Error("glyphAlpha: no glyph ink");
  return { alpha, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

/**
 * A rider on the RIDER_SIZE canvas: `disc` (the published rider's alpha
 * plane, RIDER_SIZE²: its black disc), an optional TINTED inner disc of
 * `tint` RGB out to `tintRadius` drawn px, and the white glyph (`glyph`:
 * an alpha plane of `glyph.w × glyph.h` at `glyph.left / top`). Straight
 * RGBA out.
 */
/**
 * @param {{ disc: Uint8Array; tint?: readonly number[] | null; tintRadius?: number; glyph: { alpha: Uint8Array; w: number; h: number; left: number; top: number } }} rider
 */
export function composeRider({ disc, tint = null, tintRadius = SPARK_TINT_RADIUS, glyph }) {
  const n = RIDER_SIZE;
  const out = Buffer.alloc(n * n * 4);
  const c = (n - 1) / 2;
  const tr = tintRadius * RIDER_SCALE;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const p = y * n + x;
      const o = p * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      if (tint) {
        // Anti-aliased tint edge (a one-px ramp).
        const d = Math.hypot(x - c, y - c);
        const t = d <= tr - 0.5 ? 1 : d >= tr + 0.5 ? 0 : tr + 0.5 - d;
        r = tint[0] * t;
        g = tint[1] * t;
        b = tint[2] * t;
      }
      const gx = x - glyph.left;
      const gy = y - glyph.top;
      const ga = gx >= 0 && gy >= 0 && gx < glyph.w && gy < glyph.h ? glyph.alpha[gy * glyph.w + gx] / 255 : 0;
      out[o] = clamp8(r * (1 - ga) + 255 * ga);
      out[o + 1] = clamp8(g * (1 - ga) + 255 * ga);
      out[o + 2] = clamp8(b * (1 - ga) + 255 * ga);
      out[o + 3] = disc[p];
    }
  }
  return out;
}
