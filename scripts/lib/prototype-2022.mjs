// ---------------------------------------------------------------------------
// prototype-2022.mjs — the PROTOTYPE frame's recipe (TODO 4.7 / the frame
// roadmap's block 20; owner decisions 2026-12-04), as DATA and pure pixel
// functions for scripts/build-prototype-frames.mjs (and its unit test).
//
// The Brothers' War (2022) prints its prototype creatures on the M15
// ARTIFACT frame with an inset BAND at the top of the text box, in the
// colour of the prototype's own cost: the Prototype ability and its
// reminder, a dark cost box at the band's top right with the prototype's
// mana cost, and a plate under it with the prototype's power / toughness in
// white. The rest of the card is the artifact frame's — its cost, its P/T on
// the silver plate, its box below the band (CR 719.1).
//
// Card Conjurer's 'Prototype' pack (packPrototype.js @2fcddba) draws exactly
// that at 1500 × 2100: four layers in each of six colours (w u b r g and
// gold m) — the band (`rules<K>`), the short and the long cost box
// (`manaCost<K>`, `manaCostLong<K>`) and the plate (`pt<K>`) — over its own
// older artifact frame. Measured on the prints first (design-backup/
// prototype/research, 2026-12-04: the 49 printings of layout:prototype,
// Scryfall PNGs resampled to 1500 × 2100):
//   • the band's edges within 3 px of print, the cost box and the plate
//     0–5 px left of print relative to the main plate (BRO's scans read
//     0.3 % wide; MH3 #120, the sharpest, 0–1 px);
//   • the published M15 artifact master under it (m15artifact/c: title
//     bar, art window, type bar, main plate) within 1–3 px of print;
//   • CC's short box is its long box with the left end moved 68 px right
//     (w u r g m byte for byte; the body's rows within 3–8 levels, gold's
//     texture 25): a box is its rounded LEFT END plus a body, and a longer
//     box (4–5 symbols, owner decision 7) is the long box with the body
//     run on to the left by 68 px a symbol (stretchCostBox);
//   • the tones: most of the pack within 10 levels of print (CIE76 ΔE),
//     but the white band's face (ΔE 12: CC grey-beige, print pinkish
//     white), the blue plate and cost box (25 / 22: CC cyan, print navy),
//     the blue, black and green outlines (13–19) and the red and green
//     cost boxes (14 / 15) — toned onto print before the first tick (owner
//     decision 6, PROTOTYPE_PRINT_TONES).
//
// Every number is HD px (a 1500 × 2100 card), half-open [from, to) unless a
// comment says otherwise.
// ---------------------------------------------------------------------------

export const W = 1500;
export const H = 2100;
export const TEMPLATE = "prototype";
/** The cost boxes' bucket folder: `prototypecost/<k>-<n>`, n the number of
 *  symbols the box holds (2 = Card Conjurer's short box, which also holds
 *  one; 3 its long box; 4 and 5 stretched). */
export const COST_FOLDER = "prototypecost";

/** The masters' keys: the band's colour — w u b r g, gold m (two colours or
 *  more, Card Conjurer's drawing: no gold prototype is printed) — and c,
 *  the artifact frame with NO band (no prototype of no colour is printed
 *  and the pack draws no band for one: never verified, never offered; it
 *  keeps a colourless preview from drawing nothing). */
export const PROTOTYPE_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "c"]);
/** The keys with a band (and cost boxes). */
export const BAND_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m"]);
/** The symbols a box holds (its piece's suffix). */
export const COST_BOX_SIZES = Object.freeze([2, 3, 4, 5]);

/** Every master starts from the published artifact master — the accurate
 *  pack's artifact frame, m15artifact/c, already 1500 × 2100 (no resample). */
export const BASE_MASTER = "m15artifact/c";
/** The card's OWN P/T plate is the artifact's silver one under every band
 *  (every print: BRO #34–#292, MH3 #120): the published m15artifact/pt/c,
 *  copied byte for byte to `prototype/pt/<k>` for every key (the borderless
 *  light box's precedent), so the profile's plate follows its own folder. */
export const BASE_PLATE = "m15artifact/pt/c";

/** Card Conjurer's pack at the pinned commit. */
export const PROTO_DIR = "img/frames/m15/prototype/regular";
export const ccBandFile = (k) => `${PROTO_DIR}/rules${k.toUpperCase()}.png`;
export const ccPlateFile = (k) => `${PROTO_DIR}/pt${k.toUpperCase()}.png`;
export const ccShortBoxFile = (k) => `${PROTO_DIR}/manaCost${k.toUpperCase()}.png`;
export const ccLongBoxFile = (k) => `${PROTO_DIR}/manaCostLong${k.toUpperCase()}.png`;
/** The pack's mask of the band's flat OUTLINE (packPrototype.js masks2,
 *  'Pinline'): x 100–1399, the outline's 11 px rows and columns. */
export const CC_OUTLINE_MASK = `${PROTO_DIR}/maskPinline.png`;

/** Where the pack draws each layer (its files' own alpha, measured at the
 *  pinned commit; every file 1500 × 2100). */
export const CC_LAYOUT = Object.freeze({
  band: Object.freeze({ x0: 100, y0: 1314, x1: 1400, y1: 1558 }),
  /** The band's face, inside the outline (rows 1325–1539 hold the face's
   *  own bevels: the dark top shadow, the light foot). */
  bandFace: Object.freeze({ x0: 111, y0: 1325, x1: 1389, y1: 1540 }),
  plate: Object.freeze({ x0: 1165, y0: 1427, x1: 1416, y1: 1551 }),
  shortBox: Object.freeze({ x0: 1216, y0: 1325, x1: 1389, y1: 1419 }),
  longBox: Object.freeze({ x0: 1148, y0: 1325, x1: 1389, y1: 1419 }),
});

/** One symbol's room in a box: the short box's left end is the long box's
 *  moved 68 px right (measured byte for byte, w u r g m). */
export const BOX_STEP_PX = 68;
/** Where the body is run on: a 68-px block of the long box's FLAT body (each
 *  row one tone to 3–8 levels; right of the left end's 34 px, left of the
 *  right end). Every column left of it moves left with the left end. */
export const BODY_SEAM_PX = 1250;
/** The cost boxes' common piece: every box cut on the same canvas, so one
 *  overlay rect serves them all (x 1000–1399 holds the 5-symbol box's left
 *  end at 1012; rows 1320–1423 the box with a margin). */
export const COST_PIECE = Object.freeze({ x: 1000, y: 1320, width: 400, height: 104 });
/** The box of `n` symbols' left edge (its alpha's), HD px. */
export const costBoxLeftPx = (n) => CC_LAYOUT.longBox.x0 - (Math.max(2, Math.min(5, n)) - 3) * BOX_STEP_PX;

/**
 * The pack's tones onto print (owner decision 6, before the first tick).
 * The tone pass's method (as UB_PRINT_TONES): the per-channel median of a
 * region on Card Conjurer's composite (`from`) and on the prints (`to`),
 * design-backup/prototype/research/data/tones.json:
 *   • the band's face x 890–1139 × y 1478–1527 (right of the reminder's
 *     third line, left of the plate);
 *   • its outline x 300–1099 × y 1316–1320 (the top run);
 *   • the cost box's face left of its first disc (short x 1229–1240, long
 *     1168–1183, y 1352–1387);
 *   • the plate's face left of its digits, x 1185–1214 × y 1455–1524.
 * Prints: w BRO #34 #35 #38, PBRO #34p #38p; u BRO #75 #78 #79 #80, PLST
 * BRO-79; b BRO #120 #121, PBRO #121p; r BRO #158 #159 #165, MH3 #120,
 * PBRO #165p; g BRO #197 #198 #200 #203 #204 #292, PLST BRO-204.
 * Toned (CIE76 ΔE print − pack, the prints' spread in brackets):
 *   w face 12.1 [7.1–14.2]; u outline 15.4 [13.7–17.7], plate 25.3
 *   [20.3–26], cost box 22.2 [22.2–25.3]; b outline 16.0 [9.6–16.2]; r cost
 *   box 14.1 [12.3–24]; g outline 18.9 [13.7–26.2], cost box 15.1
 *   [11.1–17.5].
 * As drawn (≤ 10): every other band face (u 6.5, b 3.2, r 1.6, g 5.7), the
 * white and red outlines (7.1, 9.2), the w b r g plates (6.4, 6.5, 8.6,
 * 7.5), the white and black cost boxes (6.8, 5.5) — and gold (no print).
 * How each is toned (toneSourceRegions' modes): the textured white face by
 * a GAIN; the flat outlines by LUMINANCE (`mode: "luma"`: two of them have
 * a 0 channel no gain can lift); the dark plate and boxes by a SHIFT (each
 * channel moved by to − from, fading toward white: a gain would turn the
 * blue plate's red × 1.9).
 */
export const PROTOTYPE_PRINT_TONES = Object.freeze({
  w: Object.freeze({
    face: Object.freeze({ from: [203, 197, 189], to: [237, 225, 227] }),
  }),
  u: Object.freeze({
    outline: Object.freeze({ mode: "luma", from: [0, 110, 177], to: [26, 94, 179] }),
    plate: Object.freeze({ shift: true, from: [20, 118, 156], to: [38, 91, 159] }),
    box: Object.freeze({ shift: true, from: [44, 142, 180], to: [36, 100, 156] }),
  }),
  b: Object.freeze({
    outline: Object.freeze({ mode: "luma", from: [39, 39, 37], to: [78, 70, 74] }),
  }),
  r: Object.freeze({
    box: Object.freeze({ shift: true, from: [201, 79, 54], to: [173, 69, 59] }),
  }),
  g: Object.freeze({
    outline: Object.freeze({ mode: "luma", from: [0, 124, 67], to: [47, 102, 65] }),
    box: Object.freeze({ shift: true, from: [77, 114, 83], to: [45, 77, 46] }),
  }),
});

/** Which file a tone region lives in, and where: the band's face and
 *  outline are the band file's (the face its box less the outline mask),
 *  the plate the plate file's, the box both box files'. */
export const TONE_REGIONS = Object.freeze({
  face: Object.freeze({ file: "band", rect: CC_LAYOUT.bandFace, notOutline: true }),
  outline: Object.freeze({ file: "band", outline: true }),
  plate: Object.freeze({ file: "plate", rect: CC_LAYOUT.plate }),
  box: Object.freeze({ file: "box", rect: CC_LAYOUT.longBox }),
});

/** The tones a key's FILE takes (`band`, `plate` or `box`): region → tone. */
export function tonesFor(key, file) {
  const table = PROTOTYPE_PRINT_TONES[key] ?? {};
  return Object.fromEntries(Object.entries(table).filter(([region]) => TONE_REGIONS[region].file === file));
}

/**
 * The coverage plane (0–255 a pixel) of a tone region on a pack file:
 * `rect`'s pixels where the file draws (alpha > 0), less the outline
 * mask's coverage for the face; the outline mask's own coverage for the
 * outline. `outlineMask` is the mask's RGBA (1500 × 2100).
 */
export function regionPlane(region, data, outlineMask) {
  const spec = TONE_REGIONS[region];
  const plane = new Uint8Array(W * H);
  if (spec.outline) {
    for (let p = 0; p < W * H; p += 1) plane[p] = data[p * 4 + 3] > 0 ? outlineMask[p * 4 + 3] : 0;
    return plane;
  }
  const { x0, y0, x1, y1 } = spec.rect;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const p = y * W + x;
      if (data[p * 4 + 3] === 0) continue;
      plane[p] = spec.notOutline ? 255 - outlineMask[p * 4 + 3] : 255;
    }
  }
  return plane;
}

/** Source-over of `top` onto `base` (both 8-bit RGBA, straight alpha, the
 *  same size), in place on `base`. Returns the number of pixels changed. */
export function compositeOver(base, top) {
  if (base.length !== top.length) throw new Error("compositeOver: the images differ in size");
  let changed = 0;
  for (let o = 0; o < base.length; o += 4) {
    const a = top[o + 3] / 255;
    if (a === 0) continue;
    const ba = base[o + 3] / 255;
    const outA = a + ba * (1 - a);
    for (let c = 0; c < 3; c += 1) {
      const v = (top[o + c] * a + base[o + c] * ba * (1 - a)) / outA;
      const next = Math.round(v);
      if (next !== base[o + c]) changed += 1;
      base[o + c] = next;
    }
    base[o + 3] = Math.round(outA * 255);
  }
  return changed / 3;
}

/**
 * A cost box of `n` symbols from the LONG box (3 symbols), 1500 × 2100
 * RGBA: the body run on (n > 3) or cut short (n = 2) at BODY_SEAM_PX by
 * BOX_STEP_PX a symbol, every column left of the seam moved with the left
 * end. n = 3 is the long box itself. A 68 px block of the flat body is
 * repeated for the run-on (gold's texture repeats with it).
 */
export function stretchCostBox(long, n) {
  if (!Number.isInteger(n) || n < 2 || n > 5) throw new Error(`stretchCostBox: n = ${n}, not 2..5`);
  if (long.length !== W * H * 4) throw new Error("stretchCostBox: the long box is not 1500 x 2100 RGBA");
  const k = n - 3;
  if (k === 0) return Buffer.from(long);
  const out = Buffer.alloc(long.length);
  const { y0, y1 } = CC_LAYOUT.longBox;
  const S = BODY_SEAM_PX;
  const shift = k * BOX_STEP_PX;
  for (let y = y0 - 4; y < y1 + 4; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let sx;
      if (x >= S) sx = x;
      else if (k > 0 && x >= S - shift) sx = S + ((x - (S - shift)) % BOX_STEP_PX);
      else sx = x + shift;
      if (sx < 0 || sx >= W) continue;
      long.copy(out, (y * W + x) * 4, (y * W + sx) * 4, (y * W + sx) * 4 + 4);
    }
  }
  return out;
}

/** The piece of a 1500 × 2100 box image: COST_PIECE's crop, RGBA. Throws if
 *  the box draws anything outside it. */
export function cutCostPiece(full) {
  const { x, y, width, height } = COST_PIECE;
  for (let yy = 0; yy < H; yy += 1) {
    for (let xx = 0; xx < W; xx += 1) {
      const inside = xx >= x && xx < x + width && yy >= y && yy < y + height;
      if (!inside && full[(yy * W + xx) * 4 + 3] > 0) throw new Error(`cutCostPiece: the box draws at ${xx},${yy}, outside the piece`);
    }
  }
  const out = Buffer.alloc(width * height * 4);
  for (let yy = 0; yy < height; yy += 1) full.copy(out, yy * width * 4, ((y + yy) * W + x) * 4, ((y + yy) * W + x + width) * 4);
  return out;
}

/** The alpha bounding box of an RGBA image (`width` wide), or null. */
export function alphaBox(buf, width) {
  const height = buf.length / 4 / width;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}
