// ---------------------------------------------------------------------------
// seventh-reprint.mjs — the 1997 frame's 2021+ REPRINT look (TODO 4.10e;
// owner 2026-12-05, all ten research answers as recommended): templates
// `retroreprint` and `retrolandreprint`, a Variation of the Retro (1997)
// frame. The DATA of their recipes; the steps are scripts/lib/print-cut.mjs
// and the drawing's regions scripts/lib/seventh-1997.mjs.
//
// What the prints are (research 2026-12-05, design-backup/retro-reprint/):
//   - Card Conjurer's "Seventh Edition" drawing IS the reprints' drawing —
//     their texture and bevels — and, as drawn, their colour on white, red,
//     green, artifact and the plain land (frame body / text box ΔE 4.3 / 3.5,
//     3.0 / 7.2, 6.5 / 3.9, 2.7 / 7.6, 5.3 / 4.7 on the 2024 family), and its
//     `c.png` is the 2024 COLOURLESS (Eldrazi) frame (0.7 / 0.8). Blue, black
//     and gold differ (blue's frame a teal, 17 off; black's frame 10; gold's
//     frame 10): those three are TONED onto the prints (owner answer 3) — and
//     so, found in the build, are the five basic lands' coloured boxes (6–14
//     off as drawn; their land frame as drawn).
//   - The reprint family that defines the look is the newest one (owner
//     answer 2): Ravnica Remastered, Modern Horizons 3 and its timeshifts,
//     Innistrad Remastered (and Commander Masters' basics) — one identical
//     design, their colour medians equal to the decimal. Time Spiral
//     Remastered / MH2 (2021) and DMR (2023) are the same drawing a few px
//     off (TSR / MH2 read 1.15 % taller, vertically only).
//   - In SHAPE Card Conjurer's drawing is the 2024 reprints' within about
//     1 px but for its LEFT side (6–8 px right of the prints') and its text
//     box's bottom (7 px short; blue's 9). So every master is re-cut edge by
//     edge onto the 2024 prints (REPRINT_EDGES_2024), as the originals'
//     masters are (4.10a) — and the frame is centred where the originals'
//     is (749.7 px: the 2024 sets' own registration sits 1.5 px right of it,
//     Innistrad Remastered's 0.4 px left).
//
// Every number was read off the prints once — the per-pixel median of each
// key's 2024 prints (Scryfall scans at 1500 × 2100: 3–9 per key), its edges
// by correlation against the drawing of the same key (0.85–0.98), the tones
// by the importer's own regions — and is recorded in lib/cards/frame-
// sources.json. No scan is read by the build.
//
// Units: px of the 1500 × 2100 master.
// ---------------------------------------------------------------------------

import { cutBetween, SEVENTH_EDGES } from "./seventh-1997.mjs";

/** The 2024 reprints' outer frame and art window (every key's): the median
 *  of the fourteen keys' correlations, the columns centred on the originals'
 *  749.7 px (the prints' own centre 751.2 − 1.48 px). */
const SHARED_2024 = Object.freeze({
  "outer-L": 70.4,
  "art-L": 173.27,
  "art-R": 1328.02,
  "outer-R": 1429.02,
  "outer-T": 82.25,
  "art-T": 210.25,
  "art-B": 1136.5,
  "outer-B": 2018.38,
});

/** Each key's text box on the 2024 prints [L, R, T, B] (columns centred as
 *  SHARED_2024). `a` = the artifact frame, `c` = the colourless (Eldrazi)
 *  frame, `l` = the plain land; `wl` … `gl` = the basic lands' coloured
 *  boxes (Commander Masters' basics), `ml` = the gold-box stand-in land on
 *  the plain land's box. Blue's box bottom and the basics' box left are the
 *  prints' dark lines (the correlation took a neighbouring line there). */
const BOX_2024 = Object.freeze({
  w: [153.02, 1348.77, 1250.75, 1869.25],
  u: [151.02, 1352.27, 1257.25, 1871.3],
  b: [153.02, 1351.02, 1255.5, 1868.5],
  r: [152.77, 1346.77, 1252.75, 1863.25],
  g: [158.02, 1335.52, 1256.5, 1871.75],
  m: [151.02, 1346.27, 1255.25, 1867.5],
  a: [153.27, 1348.02, 1253.5, 1863.25],
  c: [152.27, 1348.02, 1252.75, 1863.25],
  l: [148.77, 1353.02, 1254.75, 1861.25],
  wl: [148.77, 1352.77, 1255.25, 1861.25],
  ul: [148.77, 1352.77, 1255.25, 1861.25],
  bl: [148.27, 1353.02, 1254.75, 1861.5],
  rl: [148.77, 1353.02, 1254.75, 1861.25],
  gl: [148.77, 1353.02, 1254.75, 1861.5],
  ml: [148.77, 1353.02, 1254.75, 1861.25],
});

/** Where a reprint key's twelve edges land. */
export function reprintEdgesFor(recipe) {
  const box = BOX_2024[recipe];
  if (!box) throw new Error(`reprintEdgesFor: no 2024 text box for ${recipe}`);
  const [l, r, t, b] = box;
  return { ...SHARED_2024, "text-L": l, "text-R": r, "text-T": t, "text-B": b };
}

/** The re-cut of Card Conjurer's drawing of `recipe` onto the 2024 prints. */
export function reprintCut(recipe) {
  return cutBetween(SEVENTH_EDGES, reprintEdgesFor(recipe));
}

/** The keys drawn AS CARD CONJURER DREW THEM (no tone): their colour is the
 *  2024 reprints' (owner answer 3). */
export const REPRINT_AS_DRAWN = Object.freeze(["w", "r", "g", "a", "c", "l", "ml"]);

/** The regions of a land's re-cut drawing (seventhRegions with the rings):
 *  every one needs a tone in a recipe that tones any. */
const LAND_REGIONS = Object.freeze([
  "body", "text", "pin",
  ...["obevel", "abevel", "trim"].flatMap((r) => ["L", "T", "R", "B"].map((s) => `${r}${s}`)),
]);

/** A basic land's tone: its coloured text box moved by an offset onto the
 *  prints' (the drawing's own grain kept), every other region as drawn. */
function basicBoxTone(from, to) {
  const same = { from: [128, 128, 128], to: [128, 128, 128] };
  return Object.freeze(Object.fromEntries(LAND_REGIONS.map((name) => [name, name === "text" ? { from, to, k: 1 } : same])));
}

/**
 * The three TONED keys (owner answer 3: blue, black, gold) — recipe A of
 * 4.10a (print-cut.mjs toneRegions): `from` = the region's inter-quartile
 * mean in the re-cut drawing, `to` = the same region's on the 2024 prints'
 * median. The frame body and the text box move by an OFFSET with the
 * drawing's own texture kept (`k: 1` — the prints' texture IS the drawing's;
 * the scans' grain read as more contrast, never used); a bevel side by the
 * gain to ÷ from, but black's four near-black sides (from under 20, where a
 * gain of × 4–6 would multiply their noise) by an offset too.
 */
export const REPRINT_TONES = Object.freeze({
  u: {
    body: { from: [63.3, 150.6, 189.4], to: [38.5, 154.8, 168.1], k: 1 },
    text: { from: [231, 240.9, 252.4], to: [214.1, 230, 236], k: 1 },
    obevelL: { from: [44.6, 96.3, 131.8], to: [39.9, 81.5, 85.8] },
    obevelT: { from: [108.8, 161.4, 194.8], to: [73.2, 161.4, 175.2] },
    obevelR: { from: [107.5, 154.9, 190.9], to: [126.5, 186.4, 203.9] },
    obevelB: { from: [43.7, 113.7, 145.2], to: [41.3, 96.1, 98.4] },
    abevelL: { from: [109.5, 163.7, 196.1], to: [140.9, 184.5, 203.7] },
    abevelT: { from: [46.2, 104.7, 136.2], to: [45.2, 112.7, 116.4] },
    abevelR: { from: [42, 83.9, 123.5], to: [42.6, 96.6, 100.9] },
    abevelB: { from: [118.4, 183.9, 206.3], to: [144.2, 193.9, 211.4] },
    trimL: { from: [208.7, 226.2, 240.5], to: [192.1, 219.9, 229.4] },
    trimT: { from: [198.6, 220.5, 236.8], to: [165.6, 209.3, 225.9] },
    trimR: { from: [200.1, 221.3, 236.5], to: [165.6, 210.2, 226.5] },
    trimB: { from: [208.6, 226.9, 241.2], to: [196.7, 224, 232.7] },
  },
  b: {
    body: { from: [23.5, 17.8, 17.8], to: [38.2, 32.6, 21], k: 1 },
    text: { from: [233.8, 199.5, 143.5], to: [232.7, 191, 131.6], k: 1 },
    obevelL: { from: [15.4, 10.8, 10.8], to: [66.8, 63.1, 49.3], k: 1 },
    obevelT: { from: [79.8, 75, 75], to: [89.2, 85.4, 71.3] },
    obevelR: { from: [81.7, 77.1, 77.1], to: [99.4, 98.5, 83] },
    obevelB: { from: [16.3, 11.7, 11.7], to: [71.9, 72.1, 53.3], k: 1 },
    abevelL: { from: [80.3, 75.7, 75.7], to: [109.7, 106.4, 96.9] },
    abevelT: { from: [15.4, 10.8, 10.8], to: [54.1, 46.1, 35.4], k: 1 },
    abevelR: { from: [15.4, 10.7, 10.7], to: [34.8, 26.7, 17.5], k: 1 },
    abevelB: { from: [80.7, 76.1, 76.1], to: [110.2, 107.8, 95.7] },
  },
  // The basic lands' coloured boxes (found in the build, 2026-12-05: as
  // drawn, the pack's five are 6–14 off the reprints' — lighter and more
  // saturated): the box alone moved onto the prints', read on its margins
  // clear of the big mana symbol (Commander Masters #437–451 and Innistrad
  // Remastered #288–297, two per colour each); the land frame, the rings
  // and the bevels as drawn.
  wl: basicBoxTone([242, 212, 157], [238, 204.5, 138.5]),
  ul: basicBoxTone([187, 208, 210], [158.5, 172, 168.5]),
  bl: basicBoxTone([158, 160, 154], [136, 137, 125]),
  rl: basicBoxTone([249, 196, 175], [214.5, 170, 135]),
  gl: basicBoxTone([207, 217, 144], [182, 180.5, 113.5]),
  m: {
    body: { from: [124.5, 109.5, 43.4], to: [129.8, 112.1, 64.7], k: 1 },
    text: { from: [193.1, 170.1, 172.2], to: [196.6, 179.1, 181.1], k: 1 },
    obevelL: { from: [73.5, 63.5, 22.3], to: [34.6, 29.5, 23.2] },
    obevelT: { from: [166.6, 155.7, 105], to: [199, 182, 143.5] },
    obevelR: { from: [138.4, 128.2, 85.9], to: [180.8, 163.3, 127.1] },
    obevelB: { from: [94, 82.9, 31.4], to: [45.6, 38.4, 29.3] },
    abevelL: { from: [160.6, 149.8, 102.5], to: [192.9, 174.9, 136.1] },
    abevelT: { from: [127.8, 117.8, 65.5], to: [49, 41.4, 27.5] },
    abevelR: { from: [95.4, 84.9, 38.1], to: [49, 41.5, 29.5] },
    abevelB: { from: [174.6, 164.7, 116.4], to: [203.2, 186.7, 147.9] },
    trimL: { from: [177.1, 160.4, 163.1], to: [220.5, 208.2, 209.1] },
    trimT: { from: [207.7, 189.2, 191.3], to: [162.8, 148.1, 148.9] },
    trimR: { from: [218.9, 203.5, 206], to: [180.9, 166.6, 171] },
    trimB: { from: [169.6, 150.2, 153.1], to: [216.7, 203, 204.8] },
  },
});
