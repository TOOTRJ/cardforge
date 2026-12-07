// ---------------------------------------------------------------------------
// future-2024.mjs — the futureshifted frame's 2024 REDRAWING (TODO 4.15d;
// owner 2026-12-06: its OWN frame, a pick-only Variation of Future Sight):
// templates `futurereprint` and `futurelandreprint`. Mystery Booster 2
// (2024-08-02) and every futureshifted printing since — Mystery Booster
// Commander, the MagicFest promos 2025–27 — print the 2007 geometry
// REDRAWN: brighter colours, a blue-silver artifact frame, the name and the
// type line set lower and larger. So the masters are 4.15's recipe — Card
// Conjurer's 'Future Shifted' pack on the SAME cut (FUTURE_CUT: the 2024
// prints' frame box, bars and box sit where the 2007 prints' do) — toned
// region by region onto the 2024 prints instead of the 2007 ones.
//
// The tones (FUTURE_TONES_2024): `from` is the region's mean on the re-cut
// drawing (4.15's own `from`, FUTURE_TONES; the gold `M`, which 4.15 kept as
// drawn, the published `future/m`'s), `to` the same region's mean on the
// per-pixel MEDIAN of the key's 2024 prints (Scryfall scans, 744 px: W 9,
// U B R G A 8, M 3 — the five-colour cards MB2 #138, PF25 #3 / #15 — and L
// 3, the plain lands MB2 #239–#241; design-backup/future-followups/pr-b,
// 2026-12-06). The rule is 4.15's: a region the prints set darker takes the
// offset (`k: 1`), one they set lighter the gain while it is under × 1.35
// on every channel, else the offset. No scan is read by the build.
//
// One region more than 2007's: the translucent TYPE BAR (α 0.92, the art
// under it) takes the TITLE BAR's tone (futureReprintRegions). 4.15 left it
// as drawn — the 2007 prints' bars read as the pack's — but the 2024 prints
// draw the two bars alike: each key's type bar, the art's 8 % taken out of
// its median, reads within 2–13 levels of its title bar's (red's 206/69/54
// against 214/72/57, the artifact's 139/169/180 against 138/167/179; black's
// the farthest), where the pack's is the 2007 colour (red's orange, the
// artifact's grey).
//
// Keys: `futurereprint` w u b r g m from their own masters and `c` the
// ARTIFACT frame (the 2024 prints' blue-silver: every colourless 2024
// printing is an artifact — MB2 #139–#143, #216–#238, #254, #255, MBC #73–#78
// — so the frame takes a colourless card only as an artifact,
// COLORLESS_ARTIFACT_FRAMES, and there is no lilac frame); `futurelandreprint`
// the plain land under every key (`c`: MB2 #239, #241, #242; `m`: a land
// tapping for every colour, MB2 #240, #256, #257, MBC #79, #80, which the
// import reads as multicolour — the 2024 drawing printed no land in one or
// two colours, so w u b r g are render stand-ins, never ticked).
//
// Units: px of the 1500 × 2100 master.
// ---------------------------------------------------------------------------

import { FUTURE_TEXT_MIN_ALPHA, futureCut, futureRegions, futureTypeBarRegion } from "./future-2007.mjs";

/** Which of the pack's masters builds a key of the 2024 templates. */
export const FUTURE_REPRINT_MASTER_OF = Object.freeze({
  futurereprint: Object.freeze({ w: "W", u: "U", b: "B", r: "R", g: "G", m: "M", c: "A" }),
  futurelandreprint: Object.freeze({ w: "L", u: "L", b: "L", r: "L", g: "L", m: "L", c: "L" }),
});

/** The 2024 prints' tones, per pack master and region (see the header). */
export const FUTURE_TONES_2024 = Object.freeze({
  W: {
    title: { from: [204.3, 199.0, 170.2], to: [209.1, 197.0, 161.6], k: 1 },
    text: { from: [244.8, 243.1, 240.0], to: [247.2, 245.0, 237.9] },
    body: { from: [187.0, 176.1, 152.1], to: [204.6, 193.5, 170.1] },
  },
  U: {
    title: { from: [55.5, 104.4, 164.5], to: [16.4, 105.8, 159.5], k: 1 },
    text: { from: [232.6, 238.1, 243.3], to: [222.4, 231.2, 239.1], k: 1 },
    body: { from: [86.7, 125.6, 167.0], to: [78.5, 146.0, 188.1] },
  },
  B: {
    title: { from: [35.4, 36.1, 39.8], to: [29.8, 22.6, 17.5], k: 1 },
    text: { from: [225.4, 225.4, 225.5], to: [221.9, 220.1, 216.7], k: 1 },
    body: { from: [44.9, 45.2, 47.1], to: [85.3, 80.0, 75.4], k: 1 },
  },
  R: {
    title: { from: [203.9, 98.2, 49.8], to: [213.8, 72.3, 57.2], k: 1 },
    text: { from: [244.6, 234.6, 227.7], to: [246.8, 230.0, 219.8], k: 1 },
    body: { from: [185.1, 108.5, 63.6], to: [216.3, 113.2, 90.9], k: 1 },
  },
  G: {
    title: { from: [64.3, 97.7, 60.9], to: [24.3, 81.2, 48.3], k: 1 },
    text: { from: [231.3, 234.7, 229.0], to: [222.7, 229.9, 220.2], k: 1 },
    body: { from: [82.1, 107.0, 71.8], to: [84.7, 139.8, 103.4], k: 1 },
  },
  M: {
    title: { from: [216.6, 187.9, 110.8], to: [195.7, 157.3, 94.2], k: 1 },
    text: { from: [243.9, 239.3, 230.1], to: [240.3, 234.2, 217.2], k: 1 },
    body: { from: [179.0, 153.0, 87.0], to: [189.7, 162.4, 102.6] },
  },
  A: {
    title: { from: [197.3, 190.2, 187.8], to: [137.6, 166.9, 178.9], k: 1 },
    text: { from: [238.2, 239.1, 240.9], to: [238.5, 239.8, 239.8] },
    body: { from: [147.6, 152.3, 160.9], to: [160.0, 178.2, 189.9] },
  },
  L: {
    title: { from: [162.1, 147.4, 118.4], to: [178.4, 165.8, 147.4] },
    text: { from: [236.4, 233.5, 229.7], to: [234.3, 227.7, 218.5], k: 1 },
    body: { from: [122.1, 104.5, 82.4], to: [141.1, 119.5, 98.1] },
  },
});

/** The 2024 masters' regions: 4.15's three (futureRegions), the type bar
 *  (futureTypeBarRegion) joined to the title bar's. */
export function futureReprintRegions(buf, width, height, options) {
  const regions = futureRegions(buf, width, height, options);
  const bar = futureTypeBarRegion(buf);
  const title = Buffer.from(regions.title);
  for (let p = 0; p < title.length; p += 1) if (bar[p] > title[p]) title[p] = bar[p];
  return { ...regions, title };
}

/** A 2024 master's print recipe (the importer's `printRecipe`): 4.15's cut
 *  and the 2024 tones. */
export function futureReprintPrintRecipe(template, key) {
  const master = FUTURE_REPRINT_MASTER_OF[template]?.[key];
  if (!master) throw new Error(`futureReprintPrintRecipe: ${template}/${key} is no 2024 futureshifted master`);
  const tones = FUTURE_TONES_2024[master];
  const textMinAlpha = FUTURE_TEXT_MIN_ALPHA[master] ?? FUTURE_TEXT_MIN_ALPHA.default;
  const regions = (buf, w, h) => futureReprintRegions(buf, w, h, { textMinAlpha });
  return { cut: futureCut(), squareCorners: true, tones, regions };
}

// ---------------------------------------------------------------------------
// TWO COLOURS on the 2024 drawing (TODO 4.15b's 2024 part): PipGlyph's own
// derivation of the published `futurereprint` masters
// (scripts/build-future-frames.mjs --only reprint-pairs), every pixel a
// published master's, mixed.
//
//   • `<pair>` — the gold card with its RIM in the pair's colours (MB2 #137
//     Hostage Taker U/B, #250 Captain Sisay G/W, #251 Gerrard R/W, #252 Mirri
//     G/W, #253 Xantcha B/R): the gold master everywhere but the rim (the
//     tube down the left arc and round the title bar, the bars' outlines,
//     the text box's right tube — scripts/lib/future-2024-rim.json), where
//     it is the colour masters' own rim: the cost's FIRST colour on the left
//     arc, its SECOND on the rest. Read off the five prints round the
//     window's centre (each rim pixel's share between its pair's two 2024
//     colour medians, by 6° of angle): the second colour from 30° to 84°
//     (t 0.90–1.00: the title bar's right half, its right end, the window's
//     upper right), the first from 96° to 222° (t ≤ 0.4, mostly ≤ 0.2: the
//     title bar's left half, the left arc), the second again past 234° (the
//     type bar's outline from its left end on, the box's right tube: t 0.9–
//     1.0 from 294°; the rows between read through the rules text). So the
//     first colour's weight is smoothstep(84°, 96°) × (1 − smoothstep(222°,
//     234°)) of the angle round (751, 697) px, the window circle's centre.
//   • `<pair>-h` — the HYBRID split (MB2 #136 Hogaak B/G, the one print):
//     the two colour masters blended left to right — the field under the
//     box reads the first colour to 640 px and the second from 860 px (t
//     0.07 at 600–660, 0.42 at 720–780, 0.98 at 840–900), one smoothstep for
//     the whole card (the rim follows it more loosely, the box's two colours
//     sit within 10 levels) — with the plain LAND's tan bars laid in: its
//     title bar's and type bar's faces (Hogaak's bars read 187/176/157 and
//     177/166/149, the 2024 land's 181/169/151 and 174/160/143).
//   • Their PLATES (FrameProfile.pairPlates: a pair paints pt/<masterKey>):
//     the gold card's face inside the SECOND colour's rim — Hostage Taker's
//     black rim, Xantcha's red, Gerrard's and Mirri's white — and the
//     hybrid's face toned onto Hogaak's pale grey-olive inside the same rim,
//     its digits dark (FUTURE_REPRINT_HYBRID_PLATE_TONE).
// ---------------------------------------------------------------------------

export const FUTURE_REPRINT_PAIR_RECIPE = Object.freeze({
  masters: Object.freeze(["w", "u", "b", "r", "g", "m", "c"].map((k) => `futurereprint/${k}`)),
  land: "futurelandreprint/c",
  /** The field (left out of the rim): flooded as 4.15b's land stone, from the
   *  same seeds, through the lines every 2024 master shares. */
  field: Object.freeze({ lineMin: 4, lineDilatePx: 2, borderLumaMax: 40, seeds: Object.freeze([[700, 1990], [80, 150], [1415, 150]]), closePx: 4 }),
  /** The rim selection (future-2024-rim.json) closed (the tube's highlight
   *  between its two sides), widened onto the master's own lines — never into
   *  the field — then feathered; never the bottom border (rows from bottomY:
   *  gold on every print, #886's re-check), and carried straight down under
   *  the P/T plate's top edge (`underPlate`: the plate's box, its first 20
   *  rows — the tube where the plate's edge is see-through). */
  rim: Object.freeze({ closePx: 6, dilatePx: 2, featherSigma: 1, bottomY: 2013, underPlate: Object.freeze({ x0: 1142, x1: 1396, fromY: 1852, toY: 1872 }) }),
  centre: Object.freeze({ cx: 751, cy: 697 }),
  firstArc: Object.freeze({ from: [84, 96], to: [222, 234] }),
  hybridRamp: Object.freeze([640, 860]),
  measuredOn: "MB2 #136, #137, #250–#253 against the 2024 colour medians (design-backup/future-followups/pr-b, 2026-12-06)",
});

/** smoothstep(e0, e1, v). */
export function smoothstep(e0, e1, v) {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** The FIRST colour's weight on a 2024 two-colour rim at pixel (x, y). */
export function futureRimFirstWeight(x, y) {
  const { cx, cy } = FUTURE_REPRINT_PAIR_RECIPE.centre;
  const deg = ((Math.atan2(cy - y, x - cx) * 180) / Math.PI + 360) % 360;
  const { from, to } = FUTURE_REPRINT_PAIR_RECIPE.firstArc;
  return smoothstep(from[0], from[1], deg) * (1 - smoothstep(to[0], to[1], deg));
}

/**
 * The 2024 plates (TODO 4.15d): the pack's P/T plates (the published
 * future/pt/<key>, the artifact plate for `c`) toned whole onto the 2024
 * prints' plates, as the frames are (4.15's rule: the offset where print is
 * darker, the gain where lighter and under × 1.35, else the offset). `from` is
 * the pack plate's face (its image rows 8–18 and 62–71, columns 14–120: the
 * plate's band above and below the digits), `to` the median of the 2024
 * creature prints' plate faces at the same place (the printed box's rows
 * 1868–1889 and 1975–1994, columns 1170–1379): W 4 prints, U 2, B 6, R 5,
 * G 6, A 2, M 8 (the gold plate: the five-colour cards and the rim pairs).
 * The 2024 plates follow the bars — blue's cyan, red's red, the artifact's
 * blue-silver — where the pack's are the 2007 colours.
 */
export const FUTURE_PLATE_TONES_2024 = Object.freeze({
  W: { from: [205.0, 200.0, 170.0], to: [201.0, 187.5, 155.0], k: 1 },
  U: { from: [36.0, 95.0, 161.0], to: [18.5, 118.5, 171.5] },
  B: { from: [23.0, 24.0, 29.0], to: [41.0, 34.0, 28.0], k: 1 },
  R: { from: [205.0, 93.0, 39.0], to: [218.0, 88.0, 67.0], k: 1 },
  G: { from: [48.0, 89.0, 47.0], to: [42.5, 100.0, 64.0], k: 1 },
  M: { from: [218.0, 188.0, 108.0], to: [195.5, 164.0, 103.5], k: 1 },
  A: { from: [193.0, 192.0, 189.0], to: [146.5, 172.5, 183.0], k: 1 },
});

/** The HYBRID plate's face (TODO 4.15d, MB2 #136 Hogaak — the one print):
 *  the gold plate's face toned by the gain onto Hogaak's plate face — a
 *  pale grey-olive, its digits printed BLACK (the mono-green prints' plate is
 *  the dark green one, so the hybrid's is its own). Read beside the digits
 *  (the printed box's rows 1885–1984, columns 1160–1184 and 1345–1371):
 *  median 157/161/136. The face is 92 % opaque over the dark tube, so the
 *  plate's own face is set 7 / 3 / 3 levels lighter (164/164/139: a bake of
 *  Hogaak reads 157/161/136 there). `from` is FUTURE_PLATE_TONES_2024.M's
 *  `to`, the toned gold plate's face. */
export const FUTURE_REPRINT_HYBRID_PLATE_TONE = Object.freeze({ from: [195.5, 164.0, 103.5], to: [164.0, 164.0, 139.0] });

/** One channel of a tone ({ from, to, k? }): the offset with `k`, else the gain. */
export function tonedChannel(tone, c, v) {
  const out = tone.k === undefined ? (v * tone.to[c]) / tone.from[c] : (v - tone.from[c]) * tone.k + tone.to[c];
  return Math.max(0, Math.min(255, Math.round(out)));
}
