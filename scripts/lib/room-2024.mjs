// ---------------------------------------------------------------------------
// The Room frame's numbers (TODO 4.27): DATA for scripts/build-room-frames.mjs,
// measured on Duskmourn's plain Room printings (Scryfall PNGs, 745 × 1040,
// turned a quarter turn clockwise and resized to the landscape card's 2100 ×
// 1500 — the 51 paper printings: DSK 24, PDSK 20, DSC 5, PLST 2; 2026-12-02).
// No scan is read by the build: the run reads the PUBLISHED split masters
// (split/<key>, Card Conjurer's landscape pack as the importer re-cut it,
// sha-checked against lib/frames/frame-manifest.json) and these numbers.
//
// Every px is the LANDSCAPE master's (x across 2100, y down 1500).
//
// What a Room prints, and where it comes from here:
//   • the two door bodies (field, name bar + its rim, box + its rim, the
//     black gutter between them, their rounded corners): the split master's
//     two halves — its LEFT half moved 5 px right (the Room's left body is
//     the pack's −6 px where split's is −11: print's left collector border
//     is 154 px, split's 147–148), its right half where it is; its name-bar
//     block moved 32 px UP (print sets the name bar's rim right at the
//     body's top edge — split has a 30-row field strip above it) and its box
//     block 4 px up (the boxes end at 1426 px, split's at 1430);
//   • ONE art window across both doors (print: 210–1983 × 206–795 px, the
//     gutter under the art): cleared;
//   • ONE type bar across the card (print: the face 190–2003 × 812–886 px,
//     its rim 176–2017): split's two type bars' outer ends (the left half's
//     left end, the right half's right end) with its straight middle
//     repeated between them, the rows re-cut onto print's (TYPE_BAR.rows);
//     its face a TRANSLUCENT dark overlay — the art runs under it on print —
//     and its top bevel a translucent light grey (TYPE_BAR.overlay);
//   • the reminder band under it (print: 207–1986 × 904–1037 px): the art
//     runs under it too, darkened (BAND), its left edge and bottom bevel
//     grey, the coloured rim under it running across both doors;
//   • the box paper toned onto print (print's boxes are more tinted than the
//     pack's: BOX_PRINT, a per-channel gain).
// ---------------------------------------------------------------------------

export const ROOM_RECIPE = {
  width: 2100,
  height: 1500,
  /** The colour keys built: the five print colours plus gold and
   *  colourless (no Room prints either; the split pack's masters, as for
   *  every other key). */
  keys: ["w", "u", "b", "r", "g", "m", "c"],
  /** The two halves: x < seamX takes the split master's LEFT half moved
   *  `leftDx` px right, the rest its right half moved `rightDx` (the seam
   *  runs through the black gutter on every row: split's 1071–1115, the
   *  Room's 1080–1112). */
  halves: { seamX: 1096, leftDx: 5, rightDx: 0 },
  /** The body's top edge (both: row 58) and the name-bar block's move:
   *  rows bodyTop … artTop − 1 read the split master `topDy` rows lower
   *  (print: the rim 58–70, the bar's face 74–186, the lower rim 192–200,
   *  the window from 206 — split's 90 / 106–218 / 224–232 / 238). The body's
   *  outline there (its rounded corners) is the split master's own, unmoved
   *  (`edgeRows` rows of it). */
  top: { bodyTop: 58, topDy: 32, edgeRows: 40 },
  /** The card's black border and its cut corners (64.5 px), outside the
   *  bodies on every side: split's own pixels, unmoved — the bodies move
   *  inside it (split's bodies 150–2037 × 58–1443; the Room's 155–2039 ×
   *  58–1439). */
  outerBorder: { left: 150, right: 2045, top: 56, bottom: 1446 },
  /** The art window — cleared (print: the art 210–1983 across, 206–795
   *  down, the black line under it from 796). */
  window: { x0: 210, x1: 1984, y0: 206, y1: 796 },
  /** The side columns beside the window (field, its shading, the window's
   *  rim): read `topDy` rows lower at the window's top, easing to 0 at its
   *  bottom (a vertical stretch of the field's texture by 6 %). */
  artZone: { from: 206, to: 795 },
  /** The type bar. `rows`: out-row → split-row knots (linear between them)
   *  for its ENDS and everything beside it — print's black / rim / black /
   *  bevel / face / shadow / black / rim rows (795–797, 798–809, 810–811,
   *  812–822, 823–876, 877–886, 887–890, 891–902) onto split's (796–799,
   *  800–809, 810–813, 814–822, 822–882, 884–891, 892–895, 896–905); from
   *  `afterRow` on, split's row is the out row + `afterDy` (the band's and
   *  the boxes' side columns). `ends`: the bar's ends are split's own left
   *  of `ends.left` and right of `ends.right`; between them every column is
   *  split's column `ends.middleSrcX` (the left half's straight bar). */
  typeBar: {
    rows: [
      [795, 795],
      [798, 800],
      [810, 810],
      [812, 814],
      [822, 822],
      [877, 883],
      [887, 892],
      [891, 896],
      [903, 905],
    ],
    afterRow: 904,
    afterDy: 4,
    ends: { left: 260, right: 1940, middleSrcX: 595 },
    /** The rows painted over the bar's inside (the face within its black
     *  outline): a flat grey at alpha, per row — the transfer
     *  out = (1 − α)·art + α·grey fitted on 28 one-colour plain printings
     *  (smooth art just above the bar against each row of the bar, binned
     *  medians, art 10…130). The top bevel (812–822) is a light grey the art
     *  barely shows through; the face darkens with depth; the bottom 10 rows
     *  are its shadow. Odd rows interpolate. */
    overlay: {
      812: [0.89, 83],
      814: [0.77, 190],
      816: [0.79, 178],
      818: [0.8, 178],
      820: [0.78, 163],
      822: [0.64, 97],
      824: [0.52, 30],
      826: [0.5, 33],
      830: [0.53, 33],
      834: [0.58, 33],
      840: [0.61, 33],
      850: [0.62, 33],
      860: [0.64, 33],
      870: [0.63, 32],
      876: [0.65, 29],
      878: [0.73, 16],
      880: [0.8, 10],
      886: [0.82, 9],
    },
    /** The rows of the bar's inside the overlay covers (first, last). */
    insideRows: [812, 886],
    /** An inside pixel is bounded by the bar's black outline: luma under
     *  this, scanning out from the straight middle. */
    outlineLuma: 50,
    /** The light bevel round the bar's RIGHT end (print, DSK #3 / #43): the
     *  last `widthPx` inside px of each row, at the top bevel's grey,
     *  fading out by `fadeRow`. */
    rightBevel: { widthPx: 8, grey: 168, alpha: 0.8, fadeRow: 860 },
  },
  /** The reminder band (print's rows 904–1037, columns 207–1986; its text is
   *  the frame's, set by the profile). */
  band: {
    x0: 206,
    x1: 1987,
    /** Its top: the shadow under the type bar's rim (fitted as the bar's
     *  rows). */
    topRows: { 904: [0.81, 13], 906: [0.8, 11], 908: [0.79, 13], 910: [0.72, 22] },
    /** Its body (912–1029): the art under it darkened. Fitted against the
     *  art under the bar (the face's own transfer inverted), corrected for
     *  the 165 rows between them (the same distance inside the art window):
     *  α 0.65, grey 24 — noisy (the art under the band is never seen bare),
     *  so the bar's own depth is kept: α 0.63, grey 30. */
    body: { rows: [912, 1029], alpha: 0.63, grey: 30 },
    /** The darker strip at its right end (print 1980–1986, every key). */
    rightShadow: { x0: 1980, x1: 1986, alpha: 0.85, grey: 12 },
    /** Its left edge: an opaque grey line (print 207–213, every key; 206
     *  and 214 its anti-aliased halves). */
    leftEdge: { x0: 207, x1: 213, rgb: [80, 80, 80] },
    /** Its bottom bevel, opaque (print's medians over 23 printings). */
    bottomRows: {
      1030: [62, 60, 60],
      1031: [103, 102, 102],
      1032: [128, 127, 128],
      1033: [144, 143, 144],
      1034: [149, 148, 150],
      1035: [146, 145, 147],
      1036: [145, 144, 145],
      1037: [143, 144, 142],
    },
  },
  /** The boxes' block: print's rim under the band (1038–1048) and the boxes'
   *  top bevel (1049–1056) are split's box top (its type bar's lower rim
   *  896–905 and the box's bevel 906–913) `topDy` rows lower — read for the
   *  box columns only, `blend` rows crossfaded into the block below, which
   *  is split's own `dy` rows lower (print's boxes end at 1426, split's at
   *  1430). The rim runs across the gutter between the boxes (print), read
   *  there from `rimSrcX`. */
  boxes: {
    from: 1038,
    topDy: -142,
    blendRows: [1100, 1124],
    dy: 4,
    rimRows: [1038, 1048],
    rimSrcX: 595,
    /** The box columns (each box with its rims): left, right. */
    cols: [
      [194, 1037],
      [1156, 1999],
    ],
    /** The gutter between them, where the rim runs across. */
    gutterCols: [1038, 1155],
    /** The paper (toned by BOX_PRINT): left, right; rows. */
    paper: { cols: [[206, 1017], [1168, 1979]], rows: [1056, 1426] },
    /** Where the build reads the split master's paper median, and print's
     *  (the boxes' bottom rows, under every printing's text). */
    sample: { cols: [1300, 1900], rows: [1340, 1410] },
  },
};

/** Print's box paper, per key (the per-channel median of the sample region
 *  over the key's plain printings: w DSK #3 #4 #15 #34 DSC #10; u DSK #43
 *  #44 #65 #67 #79; b DSK #91 #93 #100 #118 DSC #17 #23; r DSK #129 #137
 *  #147 #158 DSC #28; g DSK #181 #190 #205 DSC #33). The build divides by
 *  the split master's own median there: a per-channel gain on the paper.
 *  Gold and colourless print no Room: their paper is the pack's. */
export const BOX_PRINT = {
  w: [243, 244, 235],
  u: [220, 234, 244],
  b: [232, 232, 230],
  r: [241, 221, 210],
  g: [213, 229, 220],
};

/** When and on what the numbers were measured. */
export const ROOM_MEASURED = "2026-12-02, 51 plain paper printings (DSK, PDSK, DSC, PLST), Scryfall PNGs turned and resized to 2100 × 1500";
