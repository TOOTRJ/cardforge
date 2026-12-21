// ---------------------------------------------------------------------------
// ghostfire-walker.mjs — the Tarkir: Dragonstorm GHOSTFIRE walker bodies
// (`tarkirghostfirepw`, `tarkirghostfirepwtall`; TODO 4.5b b3): DATA and
// pure functions for scripts/build-ghostfire-walker-frames.mjs and its unit
// test.
//
// The masters are MSE's `magic-m15-showcase-tarkir-ghostfire-walker` style
// built as `tarkirghostfire` is (scripts/build-showcase-frames.mjs): the
// name, type and text boxes at the style's 60 % under the drawing, the art
// window see-through, print's black ring and footer painted UNDER it
// (scripts/lib/mse-showcase-borders.mjs, GHOSTFIRE_WINDOW). The walker style
// is the base style's drawing — its card.png, namebox and typebox are the
// same bytes — with a walker text box (a lighter rail strip down the box's
// left, where the badges sit) and a TALL drawing (card_tall, typebox_tall,
// textbox_tall: the type bar and the box's top 37 MSE px higher). Every
// colour key is the same drawing (the base's seven are one file too).
//
// Print (Scryfall's PNGs of TDM #399 Ugin, Eye of the Storms and #401
// Elspeth, Storm Slayer at 1500 × 2100, measured 2026-12-20 — the only
// ghostfire walkers, both TALL: a static run over three loyalty rows):
//   • the starting-loyalty shield's black face 1227–1401 × 1866–1970 px on
//     both, its digits' ink centred at x 1313.5, y 1925, 55–57 px tall;
//   • each loyalty badge's black face x 97–212 on every badge, 70 px tall on
//     a "+" and a "−", 65 on a "0", centred 4 / 3 / 1.5 px ABOVE its colon's
//     centre (the row's centre: the colon's dots 27 px apart at x 250, as
//     every walker's); the digits' ink centred ~3 px above the colon on
//     every shape (45–47 px tall).
// The badges and the shield are MSE's own (the style's loyalty/ folder: a
// black face in a teal rim — print's), resampled so each face lands on
// print's. No scan is read by the build.
// ---------------------------------------------------------------------------

export const W = 1500;
export const H = 2100;
export const STYLE = "magic-m15-showcase-tarkir-ghostfire-walker.mse-style";
/** Every colour key — one drawing (MSE's style has no colour pieces). */
export const KEYS = Object.freeze(["w", "u", "b", "r", "g", "c", "m"]);
/** MSE's boxes are drawn at `set_alpha(…, 60%)`, the style's default
 *  opacity — UNDER card(_tall).png (z 220 against 230). */
export const UNDERLAY_ALPHA = 0.6;
/** The art window's flood seed (a fraction of the card), the base's. */
export const ART_SEED = Object.freeze([0.5, 0.28]);

export const TEMPLATES = Object.freeze({
  tarkirghostfirepw: Object.freeze({
    card: "card.png",
    underlays: Object.freeze(["namebox.png", "typebox.png", "textbox.png"]),
  }),
  tarkirghostfirepwtall: Object.freeze({
    card: "card_tall.png",
    underlays: Object.freeze(["namebox.png", "typebox_tall.png", "textbox_tall.png"]),
  }),
});

/** The style's `move_typeline` on the tall walker (MSE px of 1039): the
 *  type bar and the box's top move up by it (75 HD px). */
export const TALL_MOVE_MSE_PX = 37;

/** The shield piece: published as `<template>/loyalty/<key>.png`, the
 *  plate the renderer draws in the walker shield's `plateRect` (m15pw's:
 *  240 × 154 at 1194, 1841 — ccWalkerShield, lib/cards/template-layout.ts).
 *  MSE's loyalty/loyalty.png (126 × 104) is resampled so its black face
 *  (x 15–110, y 19–76) lands on print's (1227–1401 × 1866–1970). */
export const SHIELD = Object.freeze({
  file: "loyalty/loyalty.png",
  plate: Object.freeze({ left: 1194, top: 1841, width: 240, height: 154 }),
  /** Face edges, [start, end) — MSE's in its own px, print's in HD px. */
  mseFace: Object.freeze({ left: 15, top: 19, right: 111, bottom: 77 }),
  printFace: Object.freeze({ left: 1227, top: 1866, right: 1402, bottom: 1971 }),
});

/** The M15 badge art's geometry every badge set is drawn with
 *  (lib/cards/loyalty-rows.ts LOYALTY_BADGE_ART + LOYALTY_BADGE_PRINT; the
 *  unit test holds these to that module): each shape's art face lands on
 *  print's M15 face, x 89 + 129 px, `faceHeightPx` tall, centred `faceDyPx`
 *  from its row's centre. */
export const M15_BADGE_GEOMETRY = Object.freeze({
  art: Object.freeze({
    width: 265,
    height: 210,
    face: Object.freeze({
      up: Object.freeze({ left: 40, top: 40, right: 224, bottom: 153 }),
      down: Object.freeze({ left: 41, top: 48, right: 225, bottom: 161 }),
      zero: Object.freeze({ left: 40, top: 50, right: 225, bottom: 149 }),
    }),
  }),
  print: Object.freeze({
    faceLeftPx: 89,
    faceWidthPx: 129,
    shapes: Object.freeze({
      up: Object.freeze({ faceHeightPx: 77, faceDyPx: -10 }),
      down: Object.freeze({ faceHeightPx: 79, faceDyPx: 6 }),
      zero: Object.freeze({ faceHeightPx: 74, faceDyPx: 0 }),
    }),
  }),
});

/** The ghostfire badges: MSE's `loyalty cost <+|-|0>.png` (93 × 71), their
 *  black faces (edges [start, end) in MSE px) and print's (HD px; y from
 *  the row's centre). */
export const BADGES = Object.freeze({
  up: Object.freeze({
    name: "loyaltyup",
    file: "loyalty/loyalty cost +.png",
    mseFace: Object.freeze({ left: 18, top: 12, right: 75, bottom: 48 }),
    print: Object.freeze({ left: 97, right: 213, height: 70, dy: -4 }),
  }),
  down: Object.freeze({
    name: "loyaltydown",
    file: "loyalty/loyalty cost -.png",
    mseFace: Object.freeze({ left: 18, top: 11, right: 75, bottom: 47 }),
    print: Object.freeze({ left: 97, right: 213, height: 70, dy: -3 }),
  }),
  zero: Object.freeze({
    name: "loyaltynaught",
    file: "loyalty/loyalty cost 0.png",
    mseFace: Object.freeze({ left: 18, top: 13, right: 75, bottom: 46 }),
    print: Object.freeze({ left: 97, right: 213, height: 65, dy: -1.5 }),
  }),
});

/** Where the badges' digits are centred, HD px from the row's centre —
 *  print's, on every shape (lib/cards/template-layout.ts
 *  loyaltyRows.badgeNumeralDyPx holds the same three). */
export const BADGE_NUMERAL_DY_PX = Object.freeze({ up: -3, down: -3, zero: -3 });

/**
 * The resample that puts an MSE piece's face on a target face: the piece is
 * scaled by `scaleX` × `scaleY` and its top-left placed at (`left`, `top`)
 * of the target canvas (fractions; the builder rounds the offset).
 */
export function faceFit(mseFace, target) {
  const scaleX = (target.right - target.left) / (mseFace.right - mseFace.left);
  const scaleY = (target.bottom - target.top) / (mseFace.bottom - mseFace.top);
  return { scaleX, scaleY, left: target.left - mseFace.left * scaleX, top: target.top - mseFace.top * scaleY };
}

/** The shield's face in the plate's own px. */
export function shieldTarget() {
  const { plate, printFace } = SHIELD;
  return {
    left: printFace.left - plate.left,
    top: printFace.top - plate.top,
    right: printFace.right - plate.left,
    bottom: printFace.bottom - plate.top,
  };
}

/**
 * A badge's face in the M15 ART's own px (265 × 210): the art is drawn so
 * its M15 face lands on print's M15 face (x and y scaled apart), so print's
 * GHOSTFIRE face is placed in the art where that mapping puts it.
 */
export function badgeArtTarget(shape) {
  const art = M15_BADGE_GEOMETRY.art.face[shape];
  const m15 = M15_BADGE_GEOMETRY.print;
  const s = m15.shapes[shape];
  const sx = m15.faceWidthPx / (art.right - art.left);
  const sy = s.faceHeightPx / (art.bottom - art.top);
  const artLeft = m15.faceLeftPx - art.left * sx;
  const artTop = s.faceDyPx - s.faceHeightPx / 2 - art.top * sy;
  const p = BADGES[shape].print;
  const toX = (x) => (x - artLeft) / sx;
  const toY = (y) => (y - artTop) / sy;
  return { left: toX(p.left), right: toX(p.right), top: toY(p.dy - p.height / 2), bottom: toY(p.dy + p.height / 2) };
}

/**
 * Copy `src` (RGBA, sw × sh) into a transparent `width` × `height` canvas
 * at (`dx`, `dy`) — whole px, clipped; throws if a pixel with alpha falls
 * outside (the piece must fit its canvas).
 */
export function placeInto(src, sw, sh, dx, dy, width, height) {
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const i = (y * sw + x) * 4;
      if (src[i + 3] === 0) continue;
      const X = x + dx;
      const Y = y + dy;
      if (X < 0 || Y < 0 || X >= width || Y >= height) throw new Error(`a piece's pixel (${x}, ${y}) falls outside its ${width} × ${height} canvas`);
      const o = (Y * width + X) * 4;
      src.copy(out, o, i, i + 4);
    }
  }
  return out;
}
