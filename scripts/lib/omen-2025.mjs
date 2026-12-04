// ---------------------------------------------------------------------------
// omen-2025.mjs — the numbers of the Omen frame (TODO 4.27, the layout
// family's first step), measured on print, as DATA for
// scripts/build-prepare-frames.mjs (`--only omen`). No scan is read by the
// build.
//
// Tarkir: Dragonstorm (2025) prints its Omen cards — a creature and the Omen
// spell it can be cast as (the spell shuffles the card back into its
// owner's library) — on the M15 frame with the lower text area split in
// two: the spell on a PAGE on the LEFT — a light name bar with its cost, a
// dark type bar and a darker box of its own, all in the SPELL's colour — and
// the creature's rules on the RIGHT, in M15's box. It is the Prepare page
// (scripts/lib/prepare-2026.mjs) mirrored, with two differences print shows:
// the page runs down to the text box's foot (no frame-field strip under it:
// the P/T plate is the creature box's, as on M15), and the page is outlined
// in black ALL ROUND — a thin line on its top, its right (where it meets the
// creature's box) and its bottom (over M15's pinline), and on its left
// M15's shadow line made black, round the bars' ends too, whose left ends
// reach past the box's pinline into the frame field (the rim — the pinline's
// colour — wraps them). Neither Card Conjurer (its fork ends June 2024) nor
// MSE has the frame.
//
// Measured 2026-12-02 on the plain 2015-frame printings of Scryfall's
// `t:omen` (37 printings: TDM #21–234 13, PTDM 6, PLST 2, YTDM 3 — the
// Alchemy renders left out of the measure; the 10 TDM draconic showcase and
// 3 borderless reversible printings are other looks), each Scryfall PNG (745
// × 1040) resampled to 1500 × 2100 with lanczos — measuring only. Geometry:
// the median image of the 21 paper printings (and of the 14 whose page isn't
// black, for the bars' ends), read as row and column profiles. Tones: the
// medians of the printings whose PAGE is each colour (the bars and the page
// box) and whose CREATURE is each colour (the creature box — M15's paper on
// print), the prerelease foils (`…s`) left out (Scryfall renders them
// tinted).
//
// Coordinates. Scryfall's TDM renders draw the text box ~7 px narrower than
// the masters (its left bevel 3–4 px further in, its right shading 4 px):
// the middle of the card maps 1:1, the left edge does not. So the page's
// RIGHT side (its outline at 749.5–750, the creature box's bevel at 754, the
// bars' square ends at 738) is print's px as read; its LEFT side is read
// against TDM's own M15 box on the same renders — the page's rim starts on
// M15's pinline (98.9 on the render, the master's 97.5: 1.4 px left), its
// box's bevel 4 px left of M15's (110 against TDM's regular 114) — and the
// bars' ends 1.4 px left of print's px. Rows are print's px (the renders'
// rows match the masters' at the type bar's foot and the box's).
//
// Every number is HD px (a 1500 × 2100 card); ranges inclusive unless said.
// ---------------------------------------------------------------------------

export const OMEN_RECIPE = {
  measuredOn: "2026-12-02",
  scope: "the 21 plain paper printings of t:omen (TDM #21, #40, #51, #80, #90, #124, #136, #157, #178, #213, #221, #232, #234; PTDM #51p/s, #90p/s, #136p/s; PLST TDM-178, TDM-232)",
  template: "omen",

  // The base frame each key starts from (a published master), and the bars'
  // source: Card Conjurer's adventure master of the same key, whose page
  // bars are print's two tones (the Prepare recipe's sources). The
  // colourless key is the artifact frame (m15/c is the see-through frame).
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  base: { w: "m15/w", u: "m15/u", b: "m15/b", r: "m15/r", g: "m15/g", m: "m15/m", c: "m15artifact/c" },
  barSources: { w: "adventure/w", u: "adventure/u", b: "adventure/b", r: "adventure/r", g: "adventure/g", m: "adventure/m", c: "adventure/c" },

  // 1. The CREATURE's box (right): M15's box from its own left edge, moved
  //    right onto the page's outline — base columns 108.. (the pinline's
  //    last column, the dark step, the bright bevel at 110) onto 752.. (the
  //    prints: 752 / 753 dark, the bevel 754–755, the paper from 756).
  creatureEdge: { fromCol: 108, toCol: 752, width: 18, rows: [1314, 1937] },

  // 2. The page's RIM region (the pinline's colour inside the outline): the
  //    page's rectangle — from M15's pinline's outer edge (97.6) to the right
  //    outline's inner edge (748.2), from under the top outline (1318.3) to
  //    over the bottom one (1934.6) — and each bar's outer shape dilated by
  //    `rimWidth` (print: 8.6 px of rim round the bars' ends, 78.8 → 87.4 on
  //    the render), never above the rectangle's top (print's rim over the
  //    name bar is 7.7 px). Its colour per column is the base's pinline at
  //    `sourceRow` (under M15's type bar), columns clamped to `sourceCols`.
  rim: { rect: { x0: 97.6, x1: 748.2, y0: 1318.3, y1: 1934.6 }, rimWidth: 8.6, sourceRow: 1308, sourceCols: [110, 1390] },

  // 3. The page's OWN box (prints: the paper 1538–1916 × 109–730, the top's
  //    shadow 1529–1538, the left bevel at 106–110 on the render, the right
  //    shading 731–740, the bottom bevel 1917–1925 — the TDM regular box's,
  //    12 rows up). Its pixels are the base box's own, MOVED as one map:
  //    columns ≤ left.through read 4 px right (the left edge and bevel),
  //    columns ≥ right.from read 650 px right (M15's right shading 1383–1390), rows
  //    ≤ top.through read 215 rows up (M15's top shadow 1314–1326 onto
  //    1529–1541) and rows ≥ bottom.from read 12 rows down (M15's bevel
  //    1929–1937 onto 1917–1925): the corners come with their edges. The paper is the base
  //    box's under a per-key gain (print's page box ÷ print's creature box);
  //    the bottom bevel and the left highlight keep their own light.
  pageBox: {
    cols: [105, 740],
    rows: [1529, 1925],
    left: { through: 120, dx: 4 },
    right: { from: 733, dx: 650 },
    top: { through: 1541, dy: -215 },
    bottom: { from: 1917, dy: 12 },
    ungained: { rows: [1917, 1925], cols: [105, 106] },
  },

  // 4. The BARS. Outer box (outline included): name rows 1326..1417, type
  //    1428..1518 (print's outlines centred on 1327.6 / 1416.2 and 1429.3 /
  //    1517.3); the RIGHT end square, its outer edge at x 739.3 (the outline
  //    centred on 738.0 on both bars); the LEFT end print's curve — the
  //    outline's outer edge at x0 + endLift[|dy|] for dy the row's distance
  //    from the bar's centre (1372 / 1473.5): x0 86.1 (the outline centred
  //    on 89.0 on the render, 1.4 px left, 1.5 px half-width), the lift the
  //    median over both bars and both halves of the 14 non-black prints,
  //    smoothed 1-2-1 (the last four, past the measured rows, the corner's
  //    run onto the top and bottom outlines); a 3 px black outline, the
  //    inner shape the outer one eroded by it. The fill is the adventure
  //    master's page bar, its rows resampled onto the bar's inside and its
  //    columns read 1:1 (clamped to 100..729: the adventure bar's straight
  //    run — the page is on the adventure's side), toned onto print (fill ÷
  //    the adventure bar's fill per channel; a channel under 20 in the source
  //    moves by the difference instead), then lit by print's bevel — the
  //    luminance ratio to the bar's fill, row by row from the first inner
  //    row (above 1: the step added to all three channels; below 1: a
  //    multiply) — the Prepare recipe's rules.
  bars: {
    x0: 86.1,
    x1: 739.3,
    outline: 3,
    endLift: [
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.4, 0.8, 1.2, 1.6, 1.9, 2.2, 2.3, 2.5, 2.8, 3.0, 3.3, 3.6, 4.0, 4.3, 4.6, 4.9,
      5.2, 5.6, 6.2, 6.6, 7.1, 7.6, 8.1, 8.6, 9.1, 9.7, 10.4, 11.1, 11.9, 12.7, 13.4, 14.2, 15.3, 16.6, 18.3, 20.5,
    ],
    sourceCols: { offset: 0, min: 100, max: 729 },
    name: { rows: [1326, 1417], sourceRows: [1323, 1412], topRow: 1329, bottomRow: 1400 },
    type: { rows: [1428, 1518], sourceRows: [1424, 1493], topRow: 1431, bottomRow: 1502 },
  },

  // 5. The page's black OUTLINE, by the signed distance `s` from the rim
  //    region's edge (px centres; positive outside). Thin (top, right,
  //    bottom; print's lines 4.4 px across at half depth): a line centred
  //    `thin.centre` px outside the edge, coverage by the distance from its
  //    centre. Thick (the left, where M15 casts its shadow line — the page's
  //    left edge and round the bars' ends; 10–11 px at half depth on print):
  //    coverage by `s` itself. The two blend by how far the edge faces left
  //    (the distance's gradient). Coverage per px from print's profiles (the
  //    white page's: rim 255, black 0).
  outline: {
    thin: { centre: 2.3, coverage: [[0, 1], [1, 0.85], [2, 0.58], [3, 0.27], [4, 0.04], [5, 0]] },
    thick: {
      coverage: [
        [-3, 0], [-2.5, 0.07], [-1.5, 0.22], [-0.5, 0.47], [0.5, 0.78], [1.5, 0.94], [2.5, 0.99], [3.5, 1], [4.5, 0.97],
        [5.5, 0.94], [6.5, 0.93], [7.5, 0.86], [8.5, 0.77], [9.5, 0.6], [10.5, 0.4], [11.5, 0.23], [12.5, 0.1], [13.5, 0],
      ],
    },
    // Where the outline is drawn: under M15's type bar (its pinline ends at
    // 1311) and left of the creature box's bevel.
    rows: [1311, 1941],
    cols: [50, 753],
  },

  // The PAGE OVERLAY (TODO 4.26's per-part colour): `omen/page/<key>` — every
  // pixel the page's build painted (its rim, box and bars, and the outline
  // over them), cut out of each master at even HD px (whole px at the 750
  // bake): cols 54..753, rows 1300..1941. Elsewhere clear: the outline over
  // the creature's own pixels (the frame field round the bars' ends, M15's
  // bottom pinline) is the creature master's, drawn the same on every key.
  page: { cols: [54, 753], rows: [1300, 1941] },

  // Per page colour (the bars and the page box) and creature colour (the
  // creature box), the printings measured and their medians (RGB: the name
  // bar 1339..1344 × 140..560, the type bar 1445..1500 × 580..720, the page
  // box 1560..1900 × 130..700, the creature box 1340..1860 × 790..1350; the
  // bevels' luminance ratios from the bars' first inner rows — name 1329..,
  // 1400..1414, type 1431.., 1502..1515). m and c have no printing: their
  // bars keep the adventure master's tone and their page box takes the mean
  // of the five keys' gains.
  print: {
    w: {
      printings: ["tdm-21", "tdm-213"],
      creaturePrintings: ["tdm-21", "tdm-232", "plst-TDM_232"],
      nameFill: [168, 159.5, 145], typeFill: [122, 111, 94],
      pageBox: [214.5, 209, 197], creatureBox: [241, 241, 233],
      nameTop: [0.254, 0.577, 0.982, 1.262, 1.325, 1.307, 1.233, 1.159, 1.108, 1.06, 1.013],
      nameBottom: [1.001, 1.002, 1.006, 1.011, 1.022, 0.992, 0.943, 0.858, 0.747, 0.684, 0.663, 0.656, 0.667, 0.565, 0.352],
      typeTop: [0.385, 0.894, 1.212, 1.294, 1.289, 1.22, 1.151, 1.118, 1.089, 1.05, 1.018],
      typeBottom: [0.992, 0.991, 0.988, 0.97, 0.925, 0.847, 0.767, 0.685, 0.631, 0.609, 0.645, 0.724, 0.65, 0.454],
    },
    u: {
      printings: ["tdm-40", "tdm-51", "ptdm-51p", "tdm-221"],
      creaturePrintings: ["tdm-40", "tdm-51", "ptdm-51p", "tdm-234"],
      nameFill: [13, 123, 159.5], typeFill: [0, 81, 112],
      pageBox: [169, 196, 215], creatureBox: [217, 231, 241],
      nameTop: [0.487, 0.971, 1.524, 1.913, 2.03, 2.023, 1.89, 1.712, 1.496, 1.292, 1.09],
      nameBottom: [1.012, 1.024, 1.026, 1.032, 1.044, 1.016, 0.961, 0.875, 0.764, 0.698, 0.661, 0.643, 0.642, 0.552, 0.375],
      typeTop: [0.568, 1.018, 1.3, 1.371, 1.361, 1.286, 1.212, 1.16, 1.117, 1.07, 1.035],
      typeBottom: [0.988, 0.99, 0.99, 0.982, 0.938, 0.866, 0.791, 0.704, 0.621, 0.561, 0.57, 0.627, 0.57, 0.444],
    },
    b: {
      printings: ["tdm-80", "tdm-90", "ptdm-90p", "tdm-178", "plst-TDM_178"],
      creaturePrintings: ["tdm-80", "tdm-90", "ptdm-90p", "tdm-213"],
      nameFill: [87, 83, 81], typeFill: [53, 46, 46],
      pageBox: [167, 165, 161], creatureBox: [230, 229, 227],
      nameTop: [0.362, 0.762, 1.227, 1.548, 1.629, 1.614, 1.505, 1.386, 1.276, 1.171, 1.058],
      nameBottom: [0.992, 0.992, 0.994, 0.994, 0.993, 0.964, 0.922, 0.858, 0.779, 0.732, 0.708, 0.708, 0.715, 0.629, 0.456],
      typeTop: [0.568, 1.138, 1.493, 1.587, 1.569, 1.465, 1.36, 1.274, 1.192, 1.098, 1.027],
      typeBottom: [1.042, 1.042, 1.042, 1.021, 0.958, 0.896, 0.813, 0.73, 0.667, 0.64, 0.626, 0.634, 0.539, 0.369],
    },
    r: {
      printings: ["tdm-124", "tdm-232", "plst-TDM_232"],
      creaturePrintings: ["tdm-124", "tdm-221"],
      nameFill: [177, 79, 59], typeFill: [133, 42, 31],
      pageBox: [211, 175, 162], creatureBox: [239, 219.5, 209],
      nameTop: [0.441, 0.859, 1.359, 1.705, 1.806, 1.798, 1.679, 1.526, 1.363, 1.212, 1.063],
      nameBottom: [1.021, 1.022, 1.023, 1.03, 1.039, 1.007, 0.943, 0.849, 0.73, 0.657, 0.617, 0.598, 0.597, 0.509, 0.333],
      typeTop: [0.527, 1.112, 1.491, 1.613, 1.613, 1.504, 1.392, 1.302, 1.213, 1.109, 1.033],
      typeBottom: [1.006, 1.016, 1.021, 1.015, 0.965, 0.875, 0.776, 0.664, 0.58, 0.519, 0.541, 0.624, 0.582, 0.444],
    },
    g: {
      printings: ["tdm-136", "ptdm-136p", "tdm-157", "tdm-234"],
      creaturePrintings: ["tdm-136", "ptdm-136p", "tdm-157", "tdm-178", "plst-TDM_178"],
      nameFill: [46, 93, 55.5], typeFill: [2, 54, 21],
      pageBox: [165.5, 183, 172], creatureBox: [210, 226, 217],
      nameTop: [0.326, 0.622, 0.989, 1.249, 1.313, 1.308, 1.242, 1.176, 1.123, 1.074, 1.032],
      nameBottom: [1.018, 1.017, 1.011, 1.006, 0.998, 0.97, 0.927, 0.859, 0.774, 0.714, 0.679, 0.663, 0.665, 0.585, 0.427],
      typeTop: [0.56, 1.023, 1.311, 1.326, 1.292, 1.217, 1.164, 1.129, 1.1, 1.042, 1.013],
      typeBottom: [1.009, 1.015, 1.015, 1.017, 0.987, 0.921, 0.839, 0.74, 0.664, 0.608, 0.607, 0.651, 0.607, 0.494],
    },
  },
};

// ---------------------------------------------------------------------------
// The HOLOFOIL STAMP's notch on the Omen frame. Every rare Omen printing is
// oval-stamped (TDM #51, #90, #136 and their six PTDM promos; the borderless
// reversible three are another look), and print arches the box's foot — the
// page's bottom bevel, rim and outline under the page, the creature box's
// bevel on its right, M15's pinline and the black under both — over the oval;
// the page's right outline ends on the arch.
//
// Measured 2026-12-02 on the six stamped paper prints against the twelve
// unstamped ones (the first dark edge going down from 1860, per column; the
// page side read through its rules ink is noisy, the creature side clean):
// the lift is the Prepare arch's within 0.5–1 px (35.3 at x 754 against
// Prepare's 35.8, 29.8 at 790 against 30.8, 9.5 at 830 against 10.2) — M15's
// printed arch, as the Prepare notch found it (SOS #1). So the notch reuses
// PREPARE_STAMP.lift (scripts/lib/prepare-2026.mjs), and lifts each Omen
// master's OWN foot (scripts/build-borderless-stamp.mjs): from its page's
// bevel on the page's side (1915: the bevel moved to 1917, two rows of the
// page's paper above it) and from the creature box's bevel on its side (1927,
// the Prepare frame's). The masters are opaque, so the foot is named, not
// found by its alpha.
// ---------------------------------------------------------------------------

export const OMEN_STAMP = {
  measuredOn: "2026-12-02",
  scope: "the 6 stamped paper Omen printings (TDM #51, #90, #136, PTDM #51p, #90p, #136p) against the 12 unstamped ones",
  /** The first row the lift moves, per column: the page's side (x < split)
   *  and the creature box's side. */
  liftTop: { split: 750, page: 1915, creature: 1927 },
  /** The masters' first black row under the pinline. */
  barTop: 1950,
  /** The piece's box (whole, even px: the 750 bake halves it exactly): every
   *  pixel the lift paints — x 654–845, from the page's lifted bevel's top
   *  (1915 − 35.8, a row to spare) down to the pinline's last row. */
  box: { x: 654, y: 1878, width: 192, height: 72 },
};
