// ---------------------------------------------------------------------------
// The source-material frame's masters (TODO 4.36 part A) as DATA and pure
// builders — scripts/build-source-material-frames.mjs writes them. PipGlyph's
// OWN drawing: no Card Conjurer file, no MSE pack and no scan is read. Every
// number was measured on Scryfall's PNGs resampled to 1500 × 2100
// (2026-12-02; docs/FRAMES.md "The source-material frame"):
//
//   - the frame is ONE black bottom bar under art that runs to the card's
//     top and side edges: no title bar, no type bar, no text box, no fins
//     and no colour (the 247 prints of MAR, FCA, TLE, PZA and PMEI — every
//     colour, creature, spell and land alike);
//   - the bar's first row is 1951 on MAR / TLE / PZA (1951.0–1952.0 on 15
//     scans), 1947 on FCA (one printer's 4 px; the majority is kept); its
//     black is the borderless frames' (#000 — the scans' 19 / 12 / 12 is
//     print's ink on a scan, as on every black border);
//   - the stamp's notch: the bar lifted into a dome round the oval, 46 px at
//     the centre, from x 666 to x 834 (MAR #9, TLE #53) — the lift is
//     lib/cards/holo-stamp.ts SOURCE_MATERIAL_DOME_LIFT_PX, imported here
//     (the one copy);
//   - FCA's TRIANGLE notch (TODO 4.36a, 2026-12-21): the bar raised into a
//     round-cornered trapezoid round the Universes Beyond triangle, its top
//     at y 1901.2, 83.6 px either side of x 750 at its widest — the shape
//     is lib/cards/holo-stamp.ts SOURCE_MATERIAL_TRIANGLE_HALF_WIDTH_PX,
//     imported here (the one copy).
// ---------------------------------------------------------------------------
import { applyCardCornerMask, cardCornerRadiusPx } from "../../lib/cards/card-corner.ts";
import { sourceMaterialDomeLiftAt, sourceMaterialTriangleNotchCovers } from "../../lib/cards/holo-stamp.ts";

export const W = 1500;
export const H = 2100;

/** The bar's first row, HD px (lib/cards/template-layout.ts
 *  SOURCE_MATERIAL_BAR_TOP_PX; a unit test holds the two equal). */
export const SOURCE_MATERIAL_BAR_TOP_PX = 1951;
/** The bar's colour (the borderless frames' black). */
export const SOURCE_MATERIAL_BAR_RGB = [0, 0, 0];
/** The colour keys published — every one the same bar (the frame has no
 *  colour; one file per key, as every template's masters are keyed). */
export const SOURCE_MATERIAL_KEYS = ["w", "u", "b", "r", "g", "m", "c"];
/** The notch piece's box on the card, HD px (lib/cards/template-layout.ts
 *  SOURCE_MATERIAL_HOLO_STAMP's rect; a unit test holds the two equal): the
 *  dome's whole width (666–834) with room, from above its top (1904.9) to
 *  the bar's first row and four rows into it. */
export const SOURCE_MATERIAL_NOTCH_BOX = { x: 660, y: 1896, width: 180, height: 56 };
/** The TRIANGLE notch piece's box on the card, HD px (TODO 4.36a;
 *  lib/cards/template-layout.ts SOURCE_MATERIAL_TRIANGLE_HOLO_STAMP's rect,
 *  a unit test holds the two equal): the trapezoid's widest row (666.4–
 *  833.6) with room, from above its top (1901.2) to the bar's first row and
 *  a row into it. Even edges: whole px at the 750 px bake too. */
export const SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX = { x: 664, y: 1900, width: 172, height: 52 };
/** Supersamples per axis for the dome's edge (its coverage, not a blur). */
export const DOME_SUPERSAMPLE = 4;

/** One master: transparent above the bar, the bar opaque, the card's
 *  corner cut (lib/cards/card-corner.ts, the importer's cut). RGBA8. */
export function buildSourceMaterialMaster() {
  const buf = Buffer.alloc(W * H * 4, 0);
  const [r, g, b] = SOURCE_MATERIAL_BAR_RGB;
  for (let y = SOURCE_MATERIAL_BAR_TOP_PX; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const o = (y * W + x) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = 255;
    }
  }
  applyCardCornerMask(buf, W, H, cardCornerRadiusPx(W, H));
  return buf;
}

/** The dome's top edge (HD px, y) at card position `px` (a continuous x). */
export function domeTopAt(px) {
  return SOURCE_MATERIAL_BAR_TOP_PX - sourceMaterialDomeLiftAt(px - 0.5);
}

/** The notch piece: the bar's black over the dome (coverage by
 *  DOME_SUPERSAMPLE² samples of `y ≥ domeTopAt(x)`), clear elsewhere, and
 *  the bar's own rows (from SOURCE_MATERIAL_BAR_TOP_PX) black — drawn over
 *  the master, it is the master with its bar lifted along the dome. RGBA8,
 *  SOURCE_MATERIAL_NOTCH_BOX's size. */
export function buildSourceMaterialNotch() {
  const box = SOURCE_MATERIAL_NOTCH_BOX;
  const buf = Buffer.alloc(box.width * box.height * 4, 0);
  const [r, g, b] = SOURCE_MATERIAL_BAR_RGB;
  const n = DOME_SUPERSAMPLE;
  for (let j = 0; j < box.height; j += 1) {
    const y = box.y + j;
    for (let i = 0; i < box.width; i += 1) {
      const x = box.x + i;
      let inside = 0;
      if (y >= SOURCE_MATERIAL_BAR_TOP_PX) inside = n * n;
      else {
        for (let sx = 0; sx < n; sx += 1) {
          const top = domeTopAt(x + (sx + 0.5) / n);
          for (let sy = 0; sy < n; sy += 1) if (y + (sy + 0.5) / n >= top) inside += 1;
        }
      }
      const a = Math.round((inside / (n * n)) * 255);
      if (a === 0) continue;
      const o = (j * box.width + i) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = a;
    }
  }
  return buf;
}

/** The TRIANGLE notch piece (TODO 4.36a): the bar's black over the
 *  round-cornered trapezoid (coverage by DOME_SUPERSAMPLE² samples of
 *  sourceMaterialTriangleNotchCovers), clear elsewhere, and the bar's own
 *  rows black — drawn over the master, it is the master with its bar raised
 *  round the triangle. No hole: the triangle art (lib/cards/holo-stamp-art.ts,
 *  m15ub's) draws its face and its black margin over it. RGBA8,
 *  SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX's size. */
export function buildSourceMaterialTriangleNotch() {
  const box = SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX;
  const buf = Buffer.alloc(box.width * box.height * 4, 0);
  const [r, g, b] = SOURCE_MATERIAL_BAR_RGB;
  const n = DOME_SUPERSAMPLE;
  for (let j = 0; j < box.height; j += 1) {
    const y = box.y + j;
    for (let i = 0; i < box.width; i += 1) {
      const x = box.x + i;
      let inside = 0;
      if (y >= SOURCE_MATERIAL_BAR_TOP_PX) inside = n * n;
      else {
        for (let sx = 0; sx < n; sx += 1) {
          for (let sy = 0; sy < n; sy += 1) if (sourceMaterialTriangleNotchCovers(x + (sx + 0.5) / n, y + (sy + 0.5) / n)) inside += 1;
        }
      }
      const a = Math.round((inside / (n * n)) * 255);
      if (a === 0) continue;
      const o = (j * box.width + i) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = a;
    }
  }
  return buf;
}
