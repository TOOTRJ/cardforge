// ---------------------------------------------------------------------------
// The mutate frame (TODO 4.7's mutate; owner 2026-12-04, 13 answers) — what
// the printed cards measured, as DATA, and the recipe's parameters. No scan
// and no Card Conjurer file is read by any build: these numbers are the
// record (as scripts/lib/station-2025.mjs holds the station frame's).
//
// Read 2026-12-04 (design-backup/mutate/research): the 60 paper printings of
// the 2020 bordered design (IKO 30, C20 4 + the oversized #12, the Ikoria
// promos 20, PL22 #3, DMC #154 / #163, MOC #275, PLST IKO-47) — Scryfall PNG
// scans (745 x 1040) resampled to 1500 x 2100 with lanczos3. Every figure is
// HD px on a 1500 x 2100 card, in the published M15 master's rows.
//
// THE MASTERS ARE PIPGLYPH'S OWN DERIVATION from the published M15 masters:
// the 2020 design IS the M15 frame (title bar, art window, type bar, box,
// pinlines, plate, stamp notch and collector line within 0–3 px of
// m15/<key> on every print aligned) with three changes —
//   1. the TYPE BAR is see-through (the art runs on under it);
//   2. the top of the text box is the MUTATE BAND, see-through too;
//   3. under the band, the box opens again with its own top shadow (the
//      SEPARATOR: print's dark line, 3–5 px, the box's paper below).
// Card Conjurer's 'Mutate' pack (8 masters, on its OLDER M15 drawing: the
// title bar ~5 px and the lower half 1–2 px off the published masters) puts
// the band and the separator in the same rows (its line 1582–1585; print's
// darkest row 1584 median, 1583.0–1585.8 on the 26 prints whose box edge
// reads cleanly) and both see-through parts at alpha 191 / 192 (0.75):
// owner answer 5 keeps 0.75 for both (print reads the band 0.76, median of
// 35; the type bar's estimate was too noisy to move it).
// ---------------------------------------------------------------------------

export const MUTATE_RECIPE = {
  templates: {
    // w u b r g m + the ten gold-split pairs (m15/<pair>: IKO's six
    // two-colour uncommons print M15's gold-split dress — #178 bg, #194 ur,
    // #196 wb, #199 / #213 gu, #202 rw; the other four pairs, by eye) and
    // the colourless key from the silver ARTIFACT frame (owner answer 8: no
    // colourless mutate card is printed; an artifact creature would wear it).
    m15mutate: {
      keys: ["w", "u", "b", "r", "g", "m", "c"],
      pairs: ["wu", "ub", "br", "rg", "gw", "wb", "ur", "bg", "rw", "gu"],
      from: { default: "m15", c: "m15artifact" },
    },
  },
  /** The type bar: rows inside its black outline, flood-filled from its
   *  middle (`seed`) through pixels lighter than `inkLuma` and outside the
   *  frame field; alpha → 255 − (255 − round(255 × opacity)) × ramp, the
   *  ramp rising from 0 at the bar's edge to 1 at `rampPx` inside it (Card
   *  Conjurer's bar: 246 at the top bevel, 191 eight rows in). */
  typeBar: { rows: [1183, 1302], seed: { x: 750, y: 1240 }, inkLuma: 70, opacity: 0.75, rampPx: 8, expectArea: null },
  /** The text box's interior (inside its pinline, the station recipe's
   *  rect: read off the masters). */
  box: { left: 110, right: 1390, top: 1314, bottom: 1937 },
  /** The mutate band: the box's rows from its top to `bottom`, alpha × opacity. */
  band: { bottom: 1581, opacity: 0.75 },
  /** The separator: the box's own top rows (its shadow, `rows`) painted again
   *  from `top`, opaque — print's dark line after the band, every pixel the
   *  published master's. The box below is the master's from `top` + the
   *  rows' count. */
  separator: { rows: [1314, 1321], top: 1582 },
  /** EVERY colour's type bar toned onto print before any tick (owner
   *  2026-12-05: the gold and pair bar first, #862's sheet 03, then the
   *  single-colour bars): print draws the see-through bar paler than m15's
   *  bars at 0.75. One tone per SOURCE bar, its `from` read on the source,
   *  never one master by itself:
   *    • m15/m's gold bar for `m` and the ten m15/<pair> masters, which carry
   *      it pixel for pixel but for the outline rows and ends they colour by
   *      their pair (the build refuses less than 95 % shared);
   *    • m15/<k>'s bar for w u b r g, its own master's.
   *  Each key's WHOLE bar is toned by it (its own parent's flood fill): the
   *  tone is a function of the pixel alone, so what a pair shares with
   *  m15/m comes out identical to m's, its own ends and rim through the
   *  same function (#862's check: pasting the shared part left seams and an
   *  untoned rim on the pairs).
   *  `c` (the silver artifact frame standing in) has no print to read — no
   *  colourless mutate card is printed (owner answer 8) — and is untoned.
   *  A SHIFTED tone (cc-frames.mjs toneSourceRegions, the stained glass's
   *  mode): each channel moved by to − from, fading to nothing toward white
   *  — with its SHADING KEPT (`keepShade`, #862's checks; cc-frames.mjs
   *  SHADE_KEPT): only the flat fill takes the shift — its own measured
   *  luminance band (`keepShade.fill`, `fillBand`; the share falling to
   *  nothing at black below it), never a hue test (the fill's whole
   *  texture tones as one), held back where the bar's own shading lies by
   *  its place (`zone`: the rim row, the foot's strip, over pixels darker
   *  than the fill); what the band leaves or the zone holds keeps its hue
   *  (its channels scaled together to the fill's luminance curve, anchored
   *  on the fill's own mean luminance before and after: `keepShade.anchor`);
   *  a channel the shift would carry past a pixel's lead is held under it
   *  where print's own read keeps that order (`keepShade.order`), the
   *  colour scaled back to its luminance — the plain shift had flipped the
   *  darker ones (u's strip mauve, r's slate, gold's blue-grey) and turned
   *  the lighter ones cool white, where no print read says so. A pair's
   *  pixel that is m15/m's takes m15/m's coverage: toned as m's, byte for
   *  byte. The build FITS the shift so each source's toned fill lands on
   *  `to` READ AS PRINT WAS (per column the mean, then the median; ±0.5, a
   *  channel at the 255 ceiling within 2, else it throws — provenance names
   *  the aim and the read).
   *  `from` is the source bar read where print's was (`read`: the bar's inner
   *  rows, the text-free columns' span; the build checks it within 3
   *  levels); `to` is print's bar, read per card (MUTATE_MEASURED.typeBars). */
  typeBarTones: {
    read: { rows: [1200, 1285], x: [140, 1280] },
    /** The flat fill's own luminance band, each source's `keepShade.fill`
     *  (#862's check: a fixed band and a hue test left 9.5 % of r's mottled
     *  fill — its own texture — untoned beside toned neighbours, orange
     *  flecks; and 12 % of the gold fill, darker toward its right end, in the
     *  crossover): the 0.01st and 99.99th percentiles of luma ÷ luma(from) over
     *  these rows and the fill's whole run (to its right end), rounded to
     *  3 places — the build measures it again and refuses a difference. */
    fillBand: { rows: [1200, 1285], x: [140, 1360], quantiles: [0.0001, 0.9999] },
    /** …and where the bar's own shading lies by its PLACE (keepShade's
     *  `zone`, by rows): the `rim` row under the outline held (the gold
     *  fill's own dark texture reaches 0.69 × its luminance, below the
     *  rim's 0.72: no band tells them apart), and a smoothstep hand-over
     *  from `strip[0]` to the whole hold at `strip[1]` onto the foot's strip
     *  (its top rows are fill-bright; #862's check: they took the whole
     *  shift, a cool line on the strip's top) — over pixels DARKER than the
     *  fill alone, by how much darker (in full at `rimDepth` / `stripDepth`
     *  × luma(from) under it), so the fill's own texture in those rows tones
     *  as the fill. The bar's ends are judged by luminance alone: m15 draws
     *  its light right end in the fill's own colour up to the outline
     *  (#862's check: a distance ramp kept that colour, a tinted line inside
     *  the outline). */
    zone: { rim: 1185, rimDepth: 0.25, strip: [1264, 1296], stripDepth: 0.55 },
    /** The foot's shadow strip is darker texture than the bar's flood fill
     *  (luma > `typeBar.inkLuma`) always reaches — on the gold bar ~900 of
     *  its pixels read 45–70 — so the tone's region grows from the bar,
     *  8-connected, through pixels brighter than `luma` within these rows
     *  (never the outline under them, ≤ 40): the strip is toned whole, no
     *  untoned blotches (#862's check). The ALPHA cut stays the published
     *  master's flood fill, read on the untoned parent. */
    footShade: { rows: [1286, 1299], luma: 45 },
    /** …and the outline's anti-aliased inner edge round the bar (#862's
     *  check): up to `px` rings out, within the bar's rows, toned in part —
     *  in full from `full` luma, not at all at `none` (the outline's core) —
     *  so the bar's luma line (the flood fill's `inkLuma`) leaves no seam. */
    edge: { px: 3, rows: [1185, 1299], full: 45, none: 30 },
    sources: {
      "m15/m": { keys: ["m", "wu", "ub", "br", "rg", "gw", "wb", "ur", "bg", "rw", "gu"], tone: { from: [204, 184, 126], to: [243, 238, 214], shift: true, keepShade: { fill: [0.78, 1.073] } } },
      "m15/w": { keys: ["w"], tone: { from: [242, 240, 232], to: [249, 250, 250], shift: true, keepShade: { fill: [0.893, 1.063] } } },
      "m15/u": { keys: ["u"], tone: { from: [189, 211, 227], to: [237, 242, 255], shift: true, keepShade: { fill: [0.928, 1.043] } } },
      "m15/b": { keys: ["b"], tone: { from: [193, 187, 185], to: [237, 235, 239], shift: true, keepShade: { fill: [0.825, 1.125] } } },
      "m15/r": { keys: ["r"], tone: { from: [243, 201, 180], to: [233, 214, 211], shift: true, keepShade: { fill: [0.772, 1.09] } } },
      "m15/g": { keys: ["g"], tone: { from: [193, 206, 197], to: [215, 224, 213], shift: true, keepShade: { fill: [0.884, 1.094] } } },
    },
  },
};

/** What the prints measured (design-backup/mutate/research/data). */
export const MUTATE_MEASURED = {
  measured:
    "2026-12-04, the 60 paper printings of the 2020 bordered design + Card Conjurer's 'Mutate' pack at the pinned commit; Scryfall PNG 745 x 1040 resampled to 1500 x 2100 (lanczos3)",
  geometry: {
    /** Name bar, art window sides, type bar, box columns: M15's (aligned on
     *  19 prints: title dx −2..+3, window left 0..+2, type bar dy +0..+3). */
    m15: "within 0–3 px",
    /** The art window's black line under the picture: M15's (1166–1169). */
    windowBottom: 1166,
    typeBar: [1185, 1300],
    bandTop: 1314,
    /** The separator's darkest row, mapped through the type bar's black line
     *  (M15 1302) and the box's bottom edge (M15 1937.5): median of the 26
     *  prints whose box edge reads cleanly. */
    separatorCentre: 1584.1,
    boxBottom: 1937,
  },
  text: {
    /** The band always holds the mutate line in 4 lines; band and box are
     *  set at ONE size on every print (line pitch 56–63 px, mostly 60). */
    bandLines: 4,
    pitchPx: { min: 56, max: 63, mode: 60 },
    /** Ink columns: M15's (131–1373). */
    inkLeft: 131,
    inkRight: 1373,
    bandFirstAscender: 1340,
    bandLastBaseline: 1562,
  },
  opacity: { band: 0.76, typeBar: "0.94, noisy (art at the window's foot is not the art under the bar)" },
  /** Print's see-through type bar, read 2026-12-05 per card AGAINST the
   *  print (not a raw scan colour): print draws the bar at ~0.75 over the
   *  painting, P = 0.75·B + 0.25·A, so per text-free column B = (P − 0.25·A)
   *  / 0.75, P the scan's mean over the bar's inner rows 1200–1285, A the
   *  painting just above the window's foot (rows 1120–1160, the same
   *  column), x 140–1280 (the type line's ink and the set symbol left out);
   *  each card its median per channel (design-backup/mutate/scripts/
   *  typebar-tone.mjs, design-backup/mutate/research/tone/typebar-reads.json).
   *  Checked on our own bakes, where the bar is known: the read gives m15's
   *  bars back within 1–13 levels. Each read is CLAMPED to 255 first — a
   *  read over 255 is the read's noise (the painting under the bar lighter
   *  than the strip above the window's foot), never a colour, and so it can
   *  never pull a median up — and a class's `median` is then per channel:
   *  the middle read, the mean of the two middle reads for an even count;
   *  the tone's `to` is it. (The reads below are as measured.) */
  typeBars: {
    gold: {
      what: "the gold bar: 9 gold printings of three colours or more and the 6 two-colour ones (their bar is m15/m's)",
      reads: {
        "IKO #179": [250, 243, 210],
        "IKO #190": [249, 247, 228],
        "IKO #197": [238, 233, 215],
        "IKO #209": [258, 255, 232],
        "IKO #214": [243, 238, 224],
        "C20 #12": [229, 222, 193],
        "DMC #154": [231, 228, 211],
        "DMC #163": [216, 209, 190],
        "PL22 #3": [256, 246, 214],
        "IKO #178 (b|g)": [259, 246, 220],
        "IKO #194 (u|r)": [241, 231, 209],
        "IKO #196 (w|b)": [255, 249, 235],
        "IKO #199 (g|u)": [233, 232, 195],
        "IKO #202 (r|w)": [254, 255, 252],
        "IKO #213 (g|u)": [242, 237, 208],
      },
      median: [243, 238, 214],
    },
    w: {
      reads: { "IKO #7": [259, 262, 250], "IKO #16": [261, 260, 262], "IKO #22": [241, 239, 244], "IKO #37": [242, 244, 250] },
      median: [249, 250, 250],
    },
    u: {
      reads: { "IKO #41": [249, 251, 267], "IKO #47": [239, 242, 252], "IKO #64": [227, 239, 253], "IKO #66": [237, 242, 255], "C20 #38": [235, 247, 262] },
      median: [237, 242, 255],
    },
    b: {
      reads: { "IKO #79": [237, 235, 239], "IKO #80": [255, 255, 264], "IKO #84": [217, 219, 229], "IKO #93": [212, 217, 227], "C20 #44": [255, 259, 266] },
      median: [237, 235, 239],
    },
    r: {
      reads: { "IKO #112": [241, 221, 211], "IKO #114": [228, 212, 211], "IKO #128": [238, 215, 215], "MOC #275": [227, 200, 187] },
      median: [233, 214, 211],
    },
    g: {
      reads: { "IKO #144": [202, 211, 214], "IKO #155": [216, 224, 213], "IKO #156": [215, 228, 231], "IKO #165": [208, 217, 213], "C20 #64": [222, 229, 201] },
      median: [215, 224, 213],
    },
    c: "no read: no colourless mutate card is printed (owner answer 8) — the artifact frame standing in is untoned",
  },
};
