// ---------------------------------------------------------------------------
// The 1993 frame's WHITE border (TODO 4.30b) as DATA — the proof of
// 2026-12-09 and the numbers the build takes from it. No scan is read by a
// build or a test: the scans were Scryfall's (745 × 1040 PNGs, stretched to
// the masters' 1500 × 2100 with lanczos3, as every era proof), fetched one at
// a time and never committed; the scripts and the per-card numbers are in
// the PR's review folder (design-backup/white-border-1993/research).
//
// THE TARGET (owner 2026-12-09): UNLIMITED (2ED, 1993-12-01, all 302
// printings white) — the Alpha drawing with a white border, the one drawing
// the `agclassic` / `alphaland` masters are. Not Revised / Summer Magic (a
// flat drawing with no bevel), Fourth Edition, Chronicles or the starter
// sets (a third drawing on a larger box): no masters, and their imports stay
// as they were (the registry's `later-white-1993` gap). Not the 1993 GOLD
// border (the Pro Tour Collector Set: TODO 4.69).
//
// What the prints show, against the masters (HD px from the card's edge):
//   • the white ends at the same place on every scan — Scryfall regenerates
//     the border from one template (era-e8 proof §1) — 86.7 on top, 84.6
//     below, 71.2 on the left, 70.3 on the right;
//   • between the white and the frame a dark grey LINE, the frame's own
//     printed outline, ≈ 7 px (6.8 on top, 7.4 on the left; Revised's, the
//     same plate geometry, 7.0–7.5 all round), OUTSIDE the frame's box — the
//     reverse of the 1997 / 2003 keyline, which is printed over the frame;
//   • the frame — the Alpha drawing at its size: its box is 1912.2 px tall
//     on the 2ED scans and on the masters — sits ≈ 5 px LOWER on the card
//     than on the Alpha / Beta prints the masters were cut to: its own top
//     edge 93.5 px down against the masters' 88.4, its bottom edge 94 px up
//     against 99.4 (the TODO's "6 px higher" was the same reading the other
//     way up: less border below, more above);
//   • across the frame's INNER structure (the title band, the art window,
//     the type band, the text box) a 2-D registration of each scan on the
//     master of its colour reads a smaller move, +2 px (median; −4…+9 from
//     card to card) — the printed line also covers the frame's outermost
//     ~3 px, and the frame's place varies by up to ±5 px from card to card
//     under the fixed template (Holy Strength and Disenchant sit at +0,
//     Control Magic at +6). The build follows the frame's EDGES (the
//     visible border and line, which the eye reads), and that difference is
//     the owner's question on the PR.
// ---------------------------------------------------------------------------

/** The proof's readings (medians; the review folder has every card). */
export const PROOF_2026_12_09 = Object.freeze({
  /** Scans read: 2ED (the target), 3ED (Revised, for the line), and the
   *  black-bordered Alpha / Beta controls. */
  scans: Object.freeze({ "2ed": 49, "3ed": 47, lea: 48, leb: 49 }),
  /** Where the white ends, from the card's edge (49 2ED scans; each edge's
   *  interquartile range within ±0.4 px). */
  whiteEndPx: Object.freeze({ top: 86.7, right: 70.3, bottom: 84.6, left: 71.2 }),
  /** The frame's own outer edge read from inside it (the half-way point of
   *  its first lit step), on the light frames (w, u, g, artifact, land):
   *  35 2ED scans, and the masters (every key reads the same). */
  frameEdgePx: Object.freeze({
    "2ed": Object.freeze({ top: 93.5, bottom: 94, left: 78.6, right: 79 }),
    master: Object.freeze({ top: 88.4, bottom: 99.4, left: 79.5, right: 78.5 }),
  }),
  /** The frame's box height on both (2100 − top − bottom edge). */
  frameBoxHeightPx: Object.freeze({ "2ed": 1912.2, master: 1912.2 }),
  /** The frame on 2ED against the masters, by its edges (top, bottom) and
   *  by its inner structure (the 2-D registration's median and range). */
  frameShiftPx: Object.freeze({ byTopEdge: 5.1, byBottomEdge: 5.4, byInnerStructure: 2, innerRange: Object.freeze([-4, 9]) }),
  /** The line's width, from the white's end to the frame's edge. */
  lineWidthPx: Object.freeze({ "2ed": Object.freeze({ top: 6.8, left: 7.4 }), "3ed": Object.freeze({ top: 7, bottom: 7, left: 7.5, right: 7.4 }) }),
  /** The line's CORE colour (the 3 darkest pixels across it, every 3 px
   *  along each edge) on 35 light-framed 2ED scans: the mean, its spread
   *  across cards, and the cards' luma. */
  lineCore: Object.freeze({ rgb: Object.freeze([39, 35, 32]), sd: Object.freeze([7.1, 6.3, 7.3]), luma: Object.freeze([23, 53]) }),
  /** Every agclassic / alphaland master's pure black border (all fifteen:
   *  max channel ≤ 8 over the whole middle span of each edge). */
  masterBlackBorderPx: Object.freeze({ top: 87, right: 77, bottom: 98, left: 78 }),
});

/** What the build draws (lib/cards/template-layout.ts ALPHA_WHITE_BORDER;
 *  tests/unit/cards/white-border-1993.test.ts holds the two together). */
export const BUILD = Object.freeze({
  /** The frame and everything on it, DOWN — even, so 3 whole px at 750. */
  frameDyPx: 6,
  /** Where the white ends: 7 px short of the moved masters' black border. */
  insetPx: Object.freeze({ top: 86, right: 70, bottom: 85, left: 71 }),
  /** The line: the rest of that black border, outside the frame. */
  keylinePx: 7,
  /** …in Unlimited's grey (lineCore.rgb). */
  lineHex: "#272320",
});
