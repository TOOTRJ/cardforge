// ---------------------------------------------------------------------------
// The Room's BORDERLESS dress (TODO 4.27, Room PR 2b): DATA and pure helpers
// for scripts/build-room-borderless-frames.mjs, measured on Duskmourn's ten
// borderless Room printings — DSK #334–343, every one `border_color:
// borderless`, `frame_effects: ["inverted"]`, `security_stamp: oval` (four
// rares, six mythics; two of them two-colour: #342 w|u, #343 r|u) — Scryfall
// PNGs turned a quarter turn clockwise and resized to the landscape card's
// 2100 × 1500, against the published room/<key> and m15borderless/<key>
// masters (2026-12-19). No scan is read by the build: the run reads those
// PUBLISHED masters (sha-checked against lib/frames/frame-manifest.json) and
// these numbers.
//
// Every px is the LANDSCAPE master's (x across 2100, y down 1500).
//
// What the borderless Room prints, against the plain one (room/<key>):
//   • the LEFT border stays: black from the card's edge to 153 px on every
//     row (print's ink ≤ 152, its edge soft over 153–156 — ours is room's
//     edge at 154), the collector block, the holofoil stamp and the © line
//     on it as on the plain Room (Room PR 2a's pieces and slots, unmoved);
//   • everything else of the border, the door bodies' fields and the black
//     gutter between them is the ART — one picture from the left border to
//     the right, top and bottom edges;
//   • each door's name bar is the borderless frame's FLOATING bar — a pill
//     with its rim all round, a black line either side of the rim, a light
//     top bevel, a translucent coloured face and a dark lower bevel — at the
//     plain Room's place: m15borderless's own title bar (rows 85–236 of the
//     portrait master), its curved ends matched to the Room's bars' ends
//     (the rims' outlines agree within ±1 px along rows 60–200 at these
//     offsets, least squares on the r / g / b masters), its straight middle
//     one column repeated;
//   • the type bar, the reminder band, the rims under them and the two boxes
//     stay where the plain Room has them (print's rims within 1 px of the
//     master's: the type bar's top rim from 798 against 797–798, the boxes'
//     outer rims 194 / 1026–1037 / 1155–1166 / 1988–1998 and their bottom
//     rim 1428–1439), the block outlined in black — 3 px solid and a ½ px
//     soft edge (print: 191–193 left of the left rim, 190 half; 1038–1041 and
//     1151–1154 in the gutter; 1440–1442 under the boxes, 1443 half; 795–797
//     over the type bar, 794 a third) — the art outside it;
//   • the boxes' paper is the borderless frame's TRANSLUCENT box: black at
//     α 0.5 (print: the art under it × 0.48–0.52 on the green channel,
//     pooled over the ten printings — m15borderless's own 128) with its
//     6 px bevels — light on the left and the bottom, dark on the top and
//     the right, mitred (print: the bottom bevel 1421–1426, the right one
//     1020–1025 at × 0.75 of the box, the left one 207–213) — read from
//     m15borderless's text box, edge for edge.
//
// m15borderless's rims are room's to the byte on w u b r g m (the same Card
// Conjurer colours); on c the portrait pack's rim is a grey (192,191,188)
// where the Room's is the split pack's near-white: the pills' rims on c are
// toned onto the Room's (C_RIM), so one master has one rim.
// ---------------------------------------------------------------------------

/** When and on what the numbers were measured. */
export const ROOM_BORDERLESS_MEASURED =
  "2026-12-19, the ten borderless Room printings DSK #334–343 (Scryfall PNGs turned and resized to 2100 × 1500) against the published room/<key> and m15borderless/<key> masters";

export const ROOM_BORDERLESS_RECIPE = Object.freeze({
  template: "m15borderlessroom",
  width: 2100,
  height: 1500,
  /** The colour keys built: the plain Room's (gold and colourless print no
   *  borderless Room; built the same way, as room's are). */
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c"]),
  /** The left border kept: columns 0 … stripX − 1, black, the Room
   *  master's alpha (its two cut corners). */
  stripX: 154,
  /** The name bars: m15borderless/<key>'s title bar, its rows
   *  card row + `sourceDy`, card rows rows[0] … rows[1]. Per door: a card
   *  column x in x0 … x1 reads m15borderless column x − leftDx while that is
   *  ≤ leftEndTo (the bar's curved left end), x − rightDx while that is
   *  ≥ rightEndFrom (its right end), else `middleCol` (the straight bar,
   *  one column repeated). Columns outside sourceCols read clear. */
  pill: Object.freeze({
    rows: Object.freeze([54, 205]),
    sourceDy: 31,
    sourceCols: Object.freeze([60, 1440]),
    leftEndTo: 400,
    rightEndFrom: 1100,
    middleCol: 750,
    doors: Object.freeze([
      Object.freeze({ x0: 154, x1: 1095, leftDx: 93, rightDx: -362 }),
      Object.freeze({ x0: 1096, x1: 2099, leftDx: 1055, rightDx: 599 }),
    ]),
  }),
  /** The lower block (type bar, band, rims, boxes): every pixel of the
   *  Room master from `fromRow` down that a flood from the card's edges
   *  can't reach without crossing a RIM — a pixel within `rimTolerance` of
   *  its key's rim colour (sampled at `rimSample`) on every one of
   *  `rimKeys` (the three masters whose fields are nowhere near their rim's
   *  colour). Outside it: the art. */
  block: Object.freeze({
    fromRow: 796,
    rimKeys: Object.freeze(["r", "g", "u"]),
    rimSample: Object.freeze([600, 1433]),
    rimTolerance: 30,
    /** A pixel outside the flood's block but beside it stays the Room
     *  master's when, on every rim key, it is its rim's colour over black
     *  (share `softShare`, within `softTolerance`): a rim's soft outer edge. */
    softShare: Object.freeze([0.1, 0.95]),
    softTolerance: 24,
    /** The block's right side below the type bar: nothing past column
     *  `x` from row `fromRow` (the Room master's rim under the band runs
     *  2 px past the box's rim, rows 1038–1048 — a step print's borderless
     *  Rooms don't have: their right side is straight, rim to 1998). */
    clipRight: Object.freeze({ fromRow: 903, x: 1997 }),
    /** Pixels the block must hold (a gap in a rim would flood them): the
     *  three rims across the doors at both ends and the gutter, the type
     *  bar's and the band's faces, the boxes' outer rims. */
    mustHold: Object.freeze(
      [
        [300, 803], [1096, 803], [1900, 803],
        [300, 850], [1096, 850], [1900, 850],
        [300, 896], [1096, 896], [1900, 896],
        [300, 960], [1096, 960], [1900, 960],
        [300, 1043], [1096, 1043], [1900, 1043],
        [199, 1200], [1031, 1200], [1160, 1200], [1993, 1200],
        [600, 1433], [1500, 1433],
      ].map((p) => Object.freeze(p)),
    ),
  }),
  /** The black line round the block: α = clamp(edge − d) with d the
   *  distance (px, centre to centre) to the nearest block pixel — 3 px
   *  solid and a ½ px soft edge. */
  outline: Object.freeze({ edge: 4.5, reach: 5 }),
  /** The boxes' insides (inclusive): from each rim's soft inner pixel —
   *  the Room master's box paper and bevels, replaced. */
  boxes: Object.freeze([
    Object.freeze({ x0: 204, x1: 1026, y0: 1048, y1: 1428 }),
    Object.freeze({ x0: 1166, x1: 1987, y0: 1048, y1: 1428 }),
  ]),
  /** m15borderless's text box (portrait master): its first pixel inside the
   *  rim on each side, a pixel of its flat middle, and how deep its bevels
   *  run (6 px and a soft 7th). A box pixel `bevel` px or less from a side
   *  reads the same distance from m15's side; else m15's middle. */
  boxFace: Object.freeze({
    left: 111,
    right: 1388,
    top: 1314,
    bottom: 1936,
    middle: Object.freeze([750, 1600]),
    bevel: 7,
  }),
  /** The colourless pills' rim toned onto the Room's: m15borderless/c's
   *  rim pixels (exactly `from`) become `to` (room/c's rim). */
  cRim: Object.freeze({ from: Object.freeze([192, 191, 188]), to: Object.freeze([246, 247, 245]) }),
});

/** The m15borderless column a pill pixel at card column `x` of `door`
 *  reads, or null (clear). */
export function pillSourceCol(x, door, pill = ROOM_BORDERLESS_RECIPE.pill) {
  if (x < door.x0 || x > door.x1) return null;
  const fromLeft = x - door.leftDx;
  const fromRight = x - door.rightDx;
  const col = fromLeft <= pill.leftEndTo ? fromLeft : fromRight >= pill.rightEndFrom ? fromRight : pill.middleCol;
  return col < pill.sourceCols[0] || col > pill.sourceCols[1] ? null : col;
}

/** The m15borderless pixel (column, row) a box pixel (x, y) of `box`
 *  reads: each side's bevel at its own distance, mitred at the corners
 *  (both distances kept), m15's flat middle elsewhere. */
export function boxSourceAt(x, y, box, face = ROOM_BORDERLESS_RECIPE.boxFace) {
  const dl = x - box.x0;
  const dr = box.x1 - x;
  const dt = y - box.y0;
  const db = box.y1 - y;
  const col = dl < face.bevel ? face.left + dl : dr < face.bevel ? face.right - dr : face.middle[0];
  const row = dt < face.bevel ? face.top + dt : db < face.bevel ? face.bottom - db : face.middle[1];
  return [col, row];
}

/** The outline's alpha (0–1) at distance `d` from the block. */
export function outlineAlpha(d, outline = ROOM_BORDERLESS_RECIPE.outline) {
  return Math.max(0, Math.min(1, outline.edge - d));
}

/** Which box (index) holds card pixel (x, y), or -1. */
export function boxAt(x, y, boxes = ROOM_BORDERLESS_RECIPE.boxes) {
  return boxes.findIndex((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
}
