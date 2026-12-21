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
   *  inside it (split's bodies 150–2037 × 58–1443, the left one's soft
   *  edge on column 149; the Room's 155–2039 × 58–1439, its soft edge on
   *  154). `left` is 149, not 150 (layout v84, ROOM_HAIRLINE): split's
   *  black ends at 148, so column 149 — the left body's soft edge — must
   *  move with the body; read unmoved, it stayed behind as a light hairline
   *  down x = 149 (rows 72–1270, every key) that no printed Room has
   *  (print's left border is black to ~152, soft over 153–156). From 149 on
   *  the left half reads split's column x − 5: black to 153. */
  outerBorder: { left: 149, right: 2045, top: 56, bottom: 1446 },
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

/**
 * The left border's hairline (layout v84, TODO 4.27 "Room follow-ups" (a)):
 * up to v83 every room/<key> master carried a light column at x = 149, rows
 * 72–1270 (b 73–1270; Rec. 709 luma up to 205 on g, 218 u, 231 r, 242 b,
 * 243 m and c, 246 w), black on both sides of it (150–153) — split's own column
 * 149, the left body's soft edge, read UNMOVED because `outerBorder.left`
 * was 150 while the left body moved 5 px right (its soft edge is on 154 in
 * the Room, as print's). No printed Room has it: on the 51 plain paper
 * printings (DSK, PDSK, DSC, PLST; medians over rows 100–639 and 860–1259,
 * clear of the stamp) the border is black (Scryfall's 12–14) from the card's
 * edge to 151–152 and rises into the body from 152–157 — not one shows a
 * light column inside the black. `outerBorder.left` 149 fixes it at the
 * source; the build refuses a non-black pixel left of `blackTo` + 1 on any
 * row. Nothing else of the masters changed: rebuilt against the published
 * v83 masters, they differ on column 149 alone (1198–1199 px a key, now
 * black, alpha unchanged); `tests/unit/frames/room-recipe.test.ts` holds
 * the border black to 153 and the soft edge on 154.
 */
export const ROOM_HAIRLINE = Object.freeze({
  x: 149,
  rows: Object.freeze([72, 1270]),
  /** The border is black from the card's edge to this column on every row. */
  blackTo: 153,
  measured: "2026-12-20, the 51 plain paper printings (DSK, PDSK, DSC, PLST) turned and resized to 2100 × 1500: black to 151–152, the body from 152–157, no light column inside the black",
});

/** When and on what the numbers were measured. */
export const ROOM_MEASURED = "2026-12-02, 51 plain paper printings (DSK, PDSK, DSC, PLST), Scryfall PNGs turned and resized to 2100 × 1500";

// ---------------------------------------------------------------------------
// Room PR 2 (TODO 4.27; measured 2026-12-19 on the same 2100 × 1500 turns of
// the plain printings): the rims' ramp across the doors' seam and the
// holofoil stamp's notch on the left border. DATA for
// scripts/build-room-pieces.mjs, which cuts the pieces from the PUBLISHED
// room/<key> masters (sha-checked): no scan is read by the build. The app's
// copies are lib/cards/template-layout.ts ROOM_RIM_FADE_SLOTS /
// ROOM_HOLO_STAMP and lib/cards/holo-stamp.ts ROOM_HOLO_STAMP_OVAL (a unit
// test holds them together).
// ---------------------------------------------------------------------------

/**
 * The rims' ramp (owner decision 3, 2026-12-02: "the rim ramp is PR 2"). A
 * two-colour Room (each door in its own colour, TODO 4.26) prints the three
 * coloured rims that run across both doors — the type bar's top rim, the
 * rim between the bar and the band, the rim under the band — fading from
 * one door's colour into the other's across the gutter, never switching at
 * a seam: on DSK #227, PDSK #227p / #227s, DSK #230, PDSK #230p / #230s and
 * DSK #235 (three pairs, three rims each) the second door's share reads 0
 * by ≈ 1025 px, ½ at 1088–1094 and 1 by ≈ 1165. One straight ramp in sRGB
 * fits all 21 rims best (rms 9.9 levels; a smoothstep 9.8, a free curve per
 * column 8.9, the hard seam 36.2): 0 at 1028 px, 1 at 1158 — so ½ falls at
 * 1093, three px left of the masters' seam (1096), where the 21 read it.
 * (A ramp in OKLab would read closer still — 6.7 — but the two pieces
 * composite in the renderers' sRGB: a lerp there is what they can draw.)
 *
 * The pieces, as the fuse bar's (scripts/lib/cc-frames.mjs FUSE_BAR_FADE):
 * `rimfade/in/<key>` (columns x0 … seamX − 1: that key's master, its alpha
 * the share rising 0 → ½ — the SECOND door's colour, drawn over the first
 * door's master) and `rimfade/out/<key>` (seamX … x1 − 1, falling ½ → 0 —
 * the FIRST door's colour, drawn over the second's). Each holds ONLY the
 * rims' pixels: a pixel of a rim row whose master pixel is the same as the
 * master's own pixel in that row at the seam column, on every key (the rim
 * runs flat across the gutter), and opaque — never the boxes' corners
 * (1036–1037 / 1155–1157 on rows 1047–1048), the black lines or the
 * translucent faces between the rims, which are the same on every key and
 * so need no ramp (a translucent piece over them would darken them). Row
 * 797, the top rim's soft first row (α 248), rides with it: drawn over
 * itself it reads within 4 levels of the lerp. Every edge is even (whole
 * px at the 1050 bake).
 */
export const ROOM_RIM_FADE = Object.freeze({
  seamX: 1096,
  x0: 1028,
  x1: 1158,
  /** The pieces' rows (y0 … y1 − 1), holding the three rims. */
  y0: 796,
  y1: 1050,
  /** The rims' rows on the masters: [first, last]. */
  rims: Object.freeze([
    Object.freeze([797, 810]),
    Object.freeze([890, 903]),
    Object.freeze([1038, 1048]),
  ]),
  measured: "DSK #227 / #230 / #235, PDSK #227p / #227s / #230p / #230s: the second door's share 0 by ≈ 1025 px, ½ at 1088–1094, 1 by ≈ 1165 (three rims each)",
});

/** A rim-fade piece's box on the master: `in` left of the seam, `out` right. */
export function roomRimFadeBox(side, fade = ROOM_RIM_FADE) {
  if (side !== "in" && side !== "out") throw new Error(`roomRimFadeBox: side ${JSON.stringify(side)}`);
  const x = side === "in" ? fade.x0 : fade.seamX;
  return { x, y: fade.y0, width: (side === "in" ? fade.seamX : fade.x1) - x, height: fade.y1 - fade.y0 };
}

/** The ramp's share of the piece's colour at master column `x` (its pixel
 *  centre): rising 0 → 1 across the ramp for `in`, falling for `out`. */
export function roomRimFadeShare(side, x, fade = ROOM_RIM_FADE) {
  const t = Math.min(1, Math.max(0, (x + 0.5 - fade.x0) / (fade.x1 - fade.x0)));
  return side === "in" ? t : 1 - t;
}

/**
 * Which pixels of the ramp the pieces carry, read off every key's master
 * (`masters`: key → 8-bit RGBA, width × height): a pixel of a rim row whose
 * every master holds it opaque (α ≥ 248) and EQUAL to that master's pixel at
 * the seam column in the row. Returns a Uint8Array over the ramp's box
 * (x0 … x1 − 1 × y0 … y1 − 1, 1 = carried) and the count per rim.
 */
export function roomRimFadeMask(masters, width, fade = ROOM_RIM_FADE) {
  const w = fade.x1 - fade.x0;
  const h = fade.y1 - fade.y0;
  const mask = new Uint8Array(w * h);
  const perRim = fade.rims.map(() => 0);
  const keys = Object.keys(masters);
  if (keys.length === 0) throw new Error("roomRimFadeMask: no masters");
  fade.rims.forEach(([r0, r1], i) => {
    for (let y = r0; y <= r1; y += 1) {
      for (let x = fade.x0; x < fade.x1; x += 1) {
        const flat = keys.every((key) => {
          const px = masters[key];
          const o = (y * width + x) * 4;
          const s = (y * width + fade.seamX) * 4;
          return px[o + 3] >= 248 && px[o] === px[s] && px[o + 1] === px[s + 1] && px[o + 2] === px[s + 2] && px[o + 3] === px[s + 3];
        });
        if (!flat) continue;
        mask[(y - fade.y0) * w + (x - fade.x0)] = 1;
        perRim[i] += 1;
      }
    }
  });
  return { mask, perRim };
}

/** A rim-fade piece: the master's pixels the mask carries in the side's box,
 *  each alpha times the ramp's share (rounded), colour as the master's; every
 *  other pixel clear. */
export function cutRoomRimFade(master, width, height, mask, side, fade = ROOM_RIM_FADE) {
  if (master.length !== width * height * 4) throw new Error(`cutRoomRimFade: ${master.length} bytes is not ${width}×${height} RGBA`);
  const box = roomRimFadeBox(side, fade);
  const mw = fade.x1 - fade.x0;
  const out = Buffer.alloc(box.width * box.height * 4);
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const mx = box.x + x;
      const my = box.y + y;
      if (!mask[(my - fade.y0) * mw + (mx - fade.x0)]) continue;
      const from = (my * width + mx) * 4;
      const to = (y * box.width + x) * 4;
      master.copy(out, to, from, from + 3);
      out[to + 3] = Math.round(master[from + 3] * roomRimFadeShare(side, mx, fade));
    }
  }
  return { piece: out, box };
}

/**
 * The holofoil stamp on the Room (36 of the 51 plain printings: the rares
 * and mythics, `security_stamp: oval`). The landscape card is the portrait
 * card turned a quarter turn clockwise, so the stamp sits on the LEFT
 * border, its oval upright. Like the Class's (scripts/lib/class-stamp.mjs)
 * it does not arch a pinline: the BLACK border rises into the left body's
 * field strip (154–193 px, between the border and the window's rim) along
 * an arch over the oval — read on the mean of 22 stamped printings (DSK #3
 * #4 #44 #67 #100 #118 #129 #205 #227 #230, DSC #10 #28 #33, PDSK's eight
 * promo turns, PLST DSK-3) against the mean of 15 unstamped ones, row by
 * row: the border's edge (153.3 px on both) lifted by 6.2 / 10.0 / 13.4 /
 * 16.6 / 19.2 / 21.7 / 23.9 / 26.1 / 28.1 / 30.0 px at |y − 747.6| = 84 /
 * 80 / 76 / 72 / 68 / 64 / 60 / 56 / 52 / 48 (symmetric within 1 px), and
 * from |y − 747.6| ≈ 32 in the risen black stops at the window's rim (192.2
 * px on print; our rim's soft column is 193). One circle fits the flanks
 * within 0.25 px rms (lift = √(121.5² − d²) − 81.68, d = |y − 747.6|; 0 at
 * d = 89.95), which `lift` samples every 4 px. The oval: 66 × 129 px centred
 * on (146.0, 751.0) — the same 22, its edge where the silver crosses 70 of
 * 255 (ROOM_HOLO_STAMP_OVAL in lib/cards/holo-stamp.ts); the portrait M15
 * oval (134.1 × 67.2) turned, a little shorter.
 *
 * Our masters' left body (room/*, every key): the border black to 153, the
 * field from 154, its shading to 192, the window's rim from 193 (soft) /
 * 194. The notch is the border LIFTED: black, its alpha the share of each
 * pixel the risen border covers, never past `maxX` — ONE piece for every
 * master, keyed `k` (roomholostamp/k).
 */
export const ROOM_STAMP = Object.freeze({
  measuredOn: "2026-12-19",
  /** The arch's centre row. */
  centerY: 747.6,
  /** Print's border edge the lift is measured from (ours is 154). */
  edgeX: 153.3,
  /** How far the black border rises (HD px) at |y − centerY| = 0, 4, 8, …
   *  (linear between; 0 from the last entry on). */
  lift: Object.freeze([
    39.8, 39.8, 39.6, 39.2, 38.8, 38.2, 37.4, 36.6, 35.5, 34.4, 33.0, 31.6, 29.9, 28.1, 26.1, 24.0, 21.6, 19.0, 16.2, 13.1,
    9.8, 6.1, 2.1, 0,
  ]),
  stepPx: 4,
  /** The risen black stops at the window's rim (it never covers it). */
  maxX: 193,
  /** The piece's box (whole, even px: the 1050 bake halves it exactly):
   *  x 154–193 (its last column clear), rows 656–839. */
  box: Object.freeze({ x: 154, y: 656, width: 40, height: 184 }),
});

/** The border's rise at card row `y` (the row's centre, y + 0.5). */
export function roomArchLiftAt(y, stamp = ROOM_STAMP) {
  const d = Math.abs(y + 0.5 - stamp.centerY) / stamp.stepPx;
  const i = Math.floor(d);
  if (i >= stamp.lift.length - 1) return 0;
  const t = d - i;
  return stamp.lift[i] * (1 - t) + stamp.lift[i + 1] * t;
}

/**
 * The notch piece: ROOM_STAMP.box-sized 8-bit RGBA, black, each pixel's
 * alpha the share of it the risen border covers (the border's edge at column
 * edgeX + lift in its row, never past maxX). Returns the piece and the count
 * of pixels the arch would paint outside the box (0 for the published
 * table).
 */
export function buildRoomNotch(stamp = ROOM_STAMP) {
  const { box, edgeX, maxX } = stamp;
  const piece = Buffer.alloc(box.width * box.height * 4);
  let outside = 0;
  for (let y = box.y - 8; y < box.y + box.height + 8; y += 1) {
    const lift = roomArchLiftAt(y, stamp);
    if (lift <= 0) continue;
    const edge = Math.min(maxX, edgeX + lift);
    for (let x = box.x; x < Math.ceil(edge); x += 1) {
      const cover = Math.min(1, Math.max(0, edge - x));
      const a = Math.round(cover * 255);
      if (a === 0) continue;
      const inside = x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
      if (!inside) {
        outside += 1;
        continue;
      }
      piece[((y - box.y) * box.width + (x - box.x)) * 4 + 3] = a;
    }
  }
  return { piece, outside };
}
