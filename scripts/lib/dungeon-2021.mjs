// ---------------------------------------------------------------------------
// The dungeon frame's numbers (TODO 4.86, owner decision Q5): DATA for
// scripts/build-dungeon-frames.mjs, measured on the four printed dungeons'
// Scryfall PNGs (745 × 1040, resized to 1500 × 2100 with lanczos3 —
// 2026-12-16: TAFR #21 Lost Mine of Phandelver, TAFR #20 Dungeon of the Mad
// Mage, TAFR #22 Tomb of Annihilation, TCLB #20 Undercity) and on Card
// Conjurer's dungeon pack at the importer's pinned commit (2fcddba8,
// img/frames/dungeon/regular/: b.png and floor.png, frame.svg). No scan is
// read by the build: the run reads the pack's files and these numbers.
//
// What a dungeon master is, and where it comes from here:
//   • the stone surround, the dark title pill with its black ring, the
//     black band round the map's window, the bottom curve and the 80 px
//     grid in the window: Card Conjurer's `b.png` — the pack's NEUTRAL dress
//     (its pill and bands are print's near-black; `c`'s pill is grey, `u`'s
//     and `g`'s blue and green) — for every tone;
//   • the stone TONED onto each print: the pack's stone (frame.svg's region:
//     the plate less the window and the pill) multiplied per channel by a
//     gain that runs down the card through STONE_ANCHORS (print's stone is
//     light round the pill and dark at the foot — ≈ 200 → 60 on Lost Mine;
//     the pack's ≈ 184 → 85), each anchor print's median ÷ the pack's in the
//     same box;
//   • the grid's darkness: the window's alpha × GRID_ALPHA[tone] (print's
//     line cores darken the floor ≈ 20 % on Lost Mine, Mad Mage and
//     Undercity, ≈ 45 % on Tomb; the pack's 37 %);
//   • the FLOOR (a separate bitmap, the map's default picture): the pack's
//     floor.png cut to the art slot (108–1392 × 287–1811) × FLOOR_GAIN[tone]
//     (print's light floor, median of its light pixels, ÷ the pack's 182).
// Masters dungeon/<c u g b>, floors dungeon/floor/<c u g b> — keyed by tone
// (lib/cards/dungeon.ts DUNGEON_TONE_KEY).
// ---------------------------------------------------------------------------

export const TEMPLATE = "dungeon";
export const W = 1500;
export const H = 2100;

/** The tones and the colour key each is published under. */
export const DUNGEON_TONES = Object.freeze({ c: "stone", u: "slate", g: "moss", b: "amethyst" });
export const DUNGEON_KEYS = Object.freeze(Object.keys(DUNGEON_TONES));

/** Card Conjurer's files (the pinned commit). */
export const CC_DUNGEON_DIR = "img/frames/dungeon/regular";
export const CC_BASE = `${CC_DUNGEON_DIR}/b.png`;
export const CC_FLOOR = `${CC_DUNGEON_DIR}/floor.png`;
export const CC_FRAME_MASK = `${CC_DUNGEON_DIR}/frame.svg`;

/** The map's window on the pack's masters (its alpha < 255): Card
 *  Conjurer's interior, 110–1390 × 289–1809. */
export const WINDOW = Object.freeze({ x0: 110, y0: 289, x1: 1390, y1: 1809 });
/** The floor's box: the profile's art slot (lib/cards/template-layout.ts
 *  DUNGEON_ART_SLOT_PX). */
export const FLOOR_BOX = Object.freeze({ x0: 108, y0: 287, x1: 1392, y1: 1811 });

/** The stone's anchors: a row and, per tone, print's median there ÷ the
 *  pack's (b.png) in the same boxes (above the pill: 200–1300 × 64–84; the
 *  band under it: 200–1300 × 240–262; the sides: 64–84 and 1416–1436 at
 *  each row ± 40 (± 20 at 1740); the foot: 300–1200 × 1850–1900). Undercity
 *  (amethyst) prints no foot — its map runs on down — so its foot is its
 *  1740 row's gain. */
const PACK = {
  74: [184, 193, 199],
  251: [149, 156, 161],
  400: [149, 157, 162],
  800: [125, 133, 138],
  1200: [109, 117, 123],
  1600: [90, 98, 104],
  1740: [85, 93, 100],
  1875: [85, 93, 99],
};
const PRINT = {
  c: { 74: [209, 200, 200], 251: [180, 169, 166], 400: [175, 163, 160], 800: [119, 105, 95], 1200: [111, 98, 88], 1600: [81, 69, 59], 1740: [70, 60, 50], 1875: [59, 48, 37] },
  u: { 74: [199, 206, 225], 251: [163, 169, 189], 400: [156, 164, 184], 800: [100, 108, 126], 1200: [93, 102, 118], 1600: [70, 77, 87], 1740: [61, 68, 76], 1875: [48, 54, 59] },
  g: { 74: [203, 204, 208], 251: [172, 172, 172], 400: [166, 167, 166], 800: [104, 109, 104], 1200: [98, 104, 99], 1600: [66, 77, 67], 1740: [58, 70, 59], 1875: [43, 58, 44] },
  b: { 74: [196, 188, 207], 251: [179, 169, 190], 400: [142, 130, 154], 800: [82, 71, 93], 1200: [83, 71, 94], 1600: [54, 47, 60], 1740: [40, 36, 44], 1875: [40, 36, 44] },
};
/** Per tone: [row, [r, g, b] gain] down the card. */
export const STONE_ANCHORS = Object.freeze(
  Object.fromEntries(
    DUNGEON_KEYS.map((key) => [
      key,
      Object.keys(PACK).map((row) => [Number(row), PACK[row].map((v, i) => PRINT[key][row][i] / v)]),
    ]),
  ),
);
/** The anchors' measurements themselves (the provenance and the sheets). */
export const STONE_MEASURED = Object.freeze({ pack: PACK, print: PRINT });

/** The grid's darkness: the window's alpha × this (print ÷ the pack's 37 %). */
export const GRID_ALPHA = Object.freeze({ c: 0.55, u: 0.6, g: 1.2, b: 0.55 });

/** The floor: print's light floor (median of the map's pixels over 150 of
 *  luminance) ÷ the pack's floor.png (182, 182, 182). */
const FLOOR_PRINT = { c: [187, 180, 177], u: [175, 173, 171], g: [182, 177, 189], b: [180, 174, 177] };
export const FLOOR_PACK = 182;
export const FLOOR_GAIN = Object.freeze(Object.fromEntries(DUNGEON_KEYS.map((key) => [key, FLOOR_PRINT[key].map((v) => v / FLOOR_PACK)])));

/** The stone's gain at row `y` (linear between anchors, held past the
 *  ends). */
export function stoneGainAt(key, y) {
  const anchors = STONE_ANCHORS[key];
  if (y <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    const [y1, g1] = anchors[i];
    if (y <= y1) {
      const [y0, g0] = anchors[i - 1];
      const t = (y - y0) / (y1 - y0);
      return g0.map((g, c) => g + (g1[c] - g) * t);
    }
  }
  return anchors[anchors.length - 1][1];
}

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/**
 * Tone a pack master in place: its stone (where `stoneMask`'s alpha says,
 * weighted by it) by stoneGainAt, its window's alpha by GRID_ALPHA. Returns
 * the pixels changed by each pass. `rgba` and `stoneMask` are W × H RGBA.
 */
export function toneDungeonMaster(rgba, stoneMask, key) {
  let stone = 0;
  let grid = 0;
  const k = GRID_ALPHA[key];
  for (let y = 0; y < H; y++) {
    const gain = stoneGainAt(key, y);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const m = stoneMask[i + 3] / 255;
      if (m > 0 && rgba[i + 3] > 0) {
        for (let c = 0; c < 3; c++) rgba[i + c] = clamp(rgba[i + c] * (1 + (gain[c] - 1) * m));
        stone += 1;
      }
      if (x >= WINDOW.x0 && x < WINDOW.x1 && y >= WINDOW.y0 && y < WINDOW.y1 && rgba[i + 3] < 255) {
        const a = clamp(rgba[i + 3] * k);
        if (a !== rgba[i + 3]) grid += 1;
        rgba[i + 3] = a;
      }
    }
  }
  return { stone, grid };
}

/** Tone a floor crop (FLOOR_BOX's size, RGBA) in place: × FLOOR_GAIN, opaque. */
export function toneDungeonFloor(rgba, key) {
  const gain = FLOOR_GAIN[key];
  for (let i = 0; i < rgba.length; i += 4) {
    for (let c = 0; c < 3; c++) rgba[i + c] = clamp(rgba[i + c] * gain[c]);
    rgba[i + 3] = 255;
  }
}
