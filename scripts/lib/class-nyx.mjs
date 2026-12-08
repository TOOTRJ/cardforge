// ---------------------------------------------------------------------------
// class-nyx.mjs — the TEXTURED (starfield) Class and Case (TODO 4.5e PR 3;
// owner decision 11a, 2026-12-04: the look every Class and Case printed in
// 2026 wears). DATA and pure pixel functions; scripts/build-class-nyx-frames
// .mjs reads the files and writes the masters.
//
// What print does (Scryfall PNGs, 745 × 1040 resampled to 1500 × 2100 with
// lanczos for measuring only; 2026-12-05): the eight textured printings —
// TMT #13 W, #34 U, #67 B, #89 R, #128 G and SOC #26 B, #30 R (Classes, the
// rares with the oval stamp) and MBC #62 U (a Case) — are the plain Class /
// Case (`class/<k>`: the same title bar, type bar, text column, pinline and
// border, within 1–8 levels a region) with the FRAME FIELD a starfield. No
// Card Conjurer pack draws it. The starfield is the one Wizards uses on
// every Nyx frame, laid at the same place on the card: read through a
// high-pass filter (each pixel less its 17 px neighbourhood's mean), the
// prints' margins correlate 0.70–0.96 at zero offset with Card Conjurer's
// TEXTLESS TOKEN Nyx masters (img/frames/token/m15/textless/nyx/<k>.png —
// full-height margins, the type bar low), 0.35–0.79 with our published
// m15nyx masters (best 0.81–0.87 two px off) and −0.02–0.13 with saganyx's.
//
// So the master is `class/<k>` (published, the Class's own toned masters)
// with the class pack's Frame mask (frame.svg, coverage as alpha) filled by
// the starfield from, in order:
//   1. the textless token Nyx master — wherever its own frame field (the
//      token pack's frame.svg) covers the pixel;
//   2. our published m15nyx/<k> — where the token's frame field doesn't
//      (its type bar sits in the margins at rows ≈ 1700–1840, where the
//      Class's art column still has frame field beside it, and the top
//      corners round its name pill);
//   3. our published saganyx/<k> — where neither does (≈ 126 px; on the
//      left, mirrored from its right margin: the saga's ribbon sits in the
//      left one).
// A source is taken at full weight only `CLASS_NYX.conflictPx` px clear of
// a pixel the Class's frame field holds and that source's doesn't, faded in
// over `CLASS_NYX.featherPx` (a box blur) — so no source's own bars,
// shadows or rims show. Measured against the prints, the frame field's
// median reads within 0–11 levels of print a colour (CLASS_NYX.reads); the
// bars and the paper are `class/<k>`'s (1–8 levels). No tone pass.
//
// One shadow the sources can't bring: under the type bar's ring the plain
// master draws a dark line (rows 1907–1917, `class/w` 53–82 against its
// 208 strip) that is a SHADOW on print — the textured prints show the
// starfield under it, darkened by a soft ramp (print ÷ the bare starfield,
// the median of the seven textured Classes, x 300–640 and 860–1200:
// CLASS_NYX.footShadow). The build multiplies the starfield by that ramp
// wherever the plain master draws its dark line there (class/w's luma
// under `footShadow.darkBelow`).
//
// The Case: the same masters (casenyx/<k> = classnyx/<k> byte for byte, as
// the plain case/<k> = class/<k> but for `c` — case/c is the see-through
// Case since PR 3, casenyx/c the artifact stand-in like classnyx/c), only
// one textured Case printed (MBC #62, blue). `m` and `c`: no gold or
// colourless textured Class or Case is printed — the gold and the artifact
// frame (`a`) standing in, built so no colour resolves to a missing master,
// never referenced.
// ---------------------------------------------------------------------------

/** Card Conjurer's textless token Nyx master of a key (the importer's
 *  pinned commit; an input, never published). */
export const tokenNyxFile = (k) => `img/frames/token/m15/textless/nyx/${k === "c" ? "a" : k}.png`;

/** The masks the build reads (Card Conjurer, pinned commit; inputs only). */
export const CLASS_NYX_MASKS = Object.freeze({
  classFrame: "img/frames/class/frame.svg",
  tokenFrame: "img/frames/token/m15/textless/frame.svg",
  m15Frame: "img/frames/m15/regular/m15MaskFrame.png",
});

export const CLASS_NYX = Object.freeze({
  measuredOn: "2026-12-05",
  scope:
    "the 8 textured printings of layout:class / layout:case (Scryfall `enchantment` frame effect, black border): TMT #13 #34 #67 #89 #128, SOC #26 #30 (Classes), MBC #62 (a Case)",
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c"]),
  /** A source is used at full weight only this many px clear of a pixel the
   *  Class's frame field holds and its own frame field doesn't. */
  conflictPx: 6,
  /** …and faded in over a box blur of this radius. */
  featherPx: 6,
  /** saganyx's left margin holds the saga's ribbon: there (x < this) the
   *  build reads its right margin, mirrored. */
  mirrorLeftOfPx: 140,
  /** The shadow under the type bar's ring: the starfield's gain a row,
   *  rows `from`…, where class/w's luma is under `darkBelow` (its dark
   *  line); measured 2026-12-05 (TMT #13 #34 #67 #89 #128, SOC #26 #30). */
  footShadow: Object.freeze({ from: 1907, gains: Object.freeze([0.32, 0.35, 0.4, 0.47, 0.56, 0.68, 0.8, 0.88, 0.93, 0.95, 0.96]), darkBelow: 180 }),
  /** The frame field's median RGB a colour, print against the master laid
   *  over the same print (each pixel at least 3 px inside the Frame mask) —
   *  measured 2026-12-05 on the prints named. */
  reads: Object.freeze({
    w: { print: "TMT #13", printRgb: [137, 137, 124], oursRgb: [141, 142, 124] },
    u: { print: "TMT #34", printRgb: [50, 113, 151], oursRgb: [61, 114, 152] },
    b: { print: "TMT #67", printRgb: [69, 63, 99], oursRgb: [74, 65, 99] },
    r: { print: "TMT #89", printRgb: [195, 84, 59], oursRgb: [198, 83, 52] },
    g: { print: "TMT #128", printRgb: [85, 123, 87], oursRgb: [91, 128, 86] },
  }),
});

/** A coverage plane (0–1) from an RGBA mask's alpha. */
export function coverage(rgba, width, height) {
  const out = new Float32Array(width * height);
  for (let i = 0; i < width * height; i += 1) out[i] = rgba[i * 4 + 3] / 255;
  return out;
}

function dilate(plane, width, height, r) {
  const t = new Uint8Array(width * height);
  const o = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let v = 0;
      for (let d = -r; d <= r && !v; d += 1) {
        const xx = x + d;
        if (xx >= 0 && xx < width && plane[y * width + xx]) v = 1;
      }
      t[y * width + x] = v;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let v = 0;
      for (let d = -r; d <= r && !v; d += 1) {
        const yy = y + d;
        if (yy >= 0 && yy < height && t[yy * width + x]) v = 1;
      }
      o[y * width + x] = v;
    }
  }
  return o;
}

function boxBlur(plane, width, height, r) {
  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  const n = 2 * r + 1;
  for (let y = 0; y < height; y += 1) {
    let s = 0;
    for (let x = -r; x < width + r; x += 1) {
      s += (x + r < width && x + r >= 0 ? plane[y * width + x + r] : 0) - (x - r - 1 >= 0 && x - r - 1 < width ? plane[y * width + x - r - 1] : 0);
      if (x >= 0 && x < width) tmp[y * width + x] = s / n;
    }
  }
  for (let x = 0; x < width; x += 1) {
    let s = 0;
    for (let y = -r; y < height + r; y += 1) {
      s += (y + r < height && y + r >= 0 ? tmp[(y + r) * width + x] : 0) - (y - r - 1 >= 0 && y - r - 1 < height ? tmp[(y - r - 1) * width + x] : 0);
      if (y >= 0 && y < height) out[y * width + x] = s / n;
    }
  }
  return out;
}

/**
 * A source's weight over the Class's frame field (0–1 a pixel): 1 where the
 * source's own frame field covers it, falling to 0 within `conflictPx` (+
 * the feather) of a pixel the Class's frame field holds and the source's
 * doesn't; 0 off the source's frame field.
 */
export function sourceWeight(classFrame, sourceFrame, width, height, stamp = CLASS_NYX) {
  const bad = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) bad[i] = classFrame[i] > 0.5 && sourceFrame[i] < 0.5 ? 1 : 0;
  const near = boxBlur(dilate(bad, width, height, stamp.conflictPx), width, height, stamp.featherPx);
  const w = new Float32Array(width * height);
  for (let i = 0; i < width * height; i += 1) w[i] = sourceFrame[i] > 0.01 ? Math.max(0, 1 - near[i]) : 0;
  return w;
}

/**
 * The textured master: `base` (class/<k>) with its frame field — the Class
 * Frame mask's coverage `classFrame` — filled by `token` × `wToken`, then
 * `m15nyx` × `wM15`, then `saganyx` (its right margin mirrored left of
 * `mirrorLeftOfPx`), the ring's shadow laid where `shade` (class/w) draws
 * its dark line (CLASS_NYX.footShadow). Every buffer RGBA, `width` ×
 * `height`.
 * Returns the master and how many frame-field px drew more than 5 % from
 * each source.
 */
export function composeClassNyx({ base, token, m15nyx, saganyx, classFrame, wToken, wM15, shade, width, height }, stamp = CLASS_NYX) {
  const { from, gains, darkBelow } = stamp.footShadow;
  const out = Buffer.from(base);
  const used = { token: 0, m15nyx: 0, saganyx: 0 };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const m = classFrame[i];
      if (m <= 0) continue;
      const j = i * 4;
      const js = x < stamp.mirrorLeftOfPx ? (y * width + (width - 1 - x)) * 4 : j;
      const wt = wToken[i];
      const wm = (1 - wt) * wM15[i];
      const ws = (1 - wt) * (1 - wM15[i]);
      if (m > 0.5) {
        if (wt > 0.05) used.token += 1;
        if (wm > 0.05) used.m15nyx += 1;
        if (ws > 0.05) used.saganyx += 1;
      }
      // The ring's shadow (rows from…, where the shading master — class/w —
      // draws its dark line).
      const row = y - from;
      const g = row >= 0 && row < gains.length && 0.299 * shade[j] + 0.587 * shade[j + 1] + 0.114 * shade[j + 2] < darkBelow ? gains[row] : 1;
      for (let c = 0; c < 4; c += 1) {
        const s = token[j + c] * wt + m15nyx[j + c] * wm + saganyx[js + c] * ws;
        out[j + c] = Math.round(base[j + c] * (1 - m) + (c < 3 ? s * g : s) * m);
      }
    }
  }
  return { pixels: out, used };
}
