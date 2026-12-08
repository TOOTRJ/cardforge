// ---------------------------------------------------------------------------
// case-see-through.mjs — the Case's SEE-THROUGH colourless frame (TODO 4.5e
// PR 3; owner decision 12a: the one colourless Case printed, MKM #1 Case of
// the Shattered Pact, prints the see-through colourless frame — the art
// under the title bar, the text column and the type bar, the frame field a
// faint veil). No Card Conjurer pack draws it. DATA and pure pixel
// functions; scripts/build-case-see-through.mjs reads the files and writes
// `case/c` (the artifact frame stood in before: never verified, never
// offered, so no stored card wears it).
//
// The derivation: our published m15/c (the accurate pack's see-through
// frame, TODO 4.17) is, region by region, a function of the published m15/w
// it was drawn beside — its colours correlate with m15/w's luma 0.89–1.00 in
// every region (title, type, box, pinline, frame field), its alpha is flat
// a region but in the frame field (a 26 veil, the bars' and lines' shadows
// up to ≈ 180, a lighter rim at the border). So the transform is READ off
// that pair and laid on `class/w` (the Class's white master, the same
// pack's drawing, its paper toned to M15's in PR 1), through the class
// pack's own masks:
//   • per region, a table from the white master's luma to m15/c's RGBA —
//     the title bar (m15MaskTitle ↔ the same), the type bar
//     (m15MaskType ↔ the saga's sagaMaskType), the text (m15MaskRules ↔
//     class text.svg), the pinline (m15MaskPinline ↔ class pinline.svg), the
//     border (m15MaskBorder ↔ class border.svg) — LUMA_BINS bins;
//   • the lines no class mask holds (the black outlines round the columns
//     and bars: 24,410 px) kept as class/w draws them — m15/c keeps every
//     dark line of m15/w opaque black (35,192 px off the border: alpha 255,
//     luma 0 at the median), and M15's masks leave no such line to read;
//   • the frame field (m15MaskFrame ↔ class frame.svg) keyed by the luma
//     (FIELD_LUMA_BINS) AND the pixel's distance from the field's inner edge
//     (the boxes, bars and lines) and from the border, each capped at
//     FIELD_DISTANCE_CAP px — the shadows and the rim are where they are
//     because of the edges, not the marble.
// Read back over m15/w through M15's own masks the tables give m15/c within
// SEE_THROUGH.fit (mean |Δ| over a mid grey, alpha included).
// A pixel between regions blends the regions' answers by the masks'
// coverage (premultiplied); the window keeps class/w's alpha (0 inside, its
// anti-aliased edge).
// ---------------------------------------------------------------------------

export const SEE_THROUGH_MASKS = Object.freeze({
  m15: Object.freeze({
    frame: "img/frames/m15/regular/m15MaskFrame.png",
    title: "img/frames/m15/regular/m15MaskTitle.png",
    type: "img/frames/m15/regular/m15MaskType.png",
    text: "img/frames/m15/regular/m15MaskRules.png",
    pinline: "img/frames/m15/regular/m15MaskPinline.png",
    border: "img/frames/m15/regular/m15MaskBorder.png",
  }),
  class: Object.freeze({
    frame: "img/frames/class/frame.svg",
    title: "img/frames/m15/regular/m15MaskTitle.png",
    type: "img/frames/saga/sagaMaskType.png",
    text: "img/frames/class/text.svg",
    pinline: "img/frames/class/pinline.svg",
    border: "img/frames/class/border.svg",
  }),
});

export const SEE_THROUGH = Object.freeze({
  measuredOn: "2026-12-05",
  /** The pair the transform is read off, and the master it is laid on. */
  from: "m15/w.png",
  to: "m15/c.png",
  onto: "class/w.png",
  lumaBins: 64,
  fieldLumaBins: 16,
  fieldDistanceCap: 20,
  /** The transform read back over m15/w gives m15/c within these (mean
   *  |Δ| over a mid grey, 0–255; and the alpha's): build-checked. */
  fit: Object.freeze({ composite: 1.5, alpha: 2 }),
});

/** The regions every pixel is shared between (`lines` = no mask: kept as
 *  the base master draws it). */
export const REGIONS = Object.freeze(["frame", "title", "type", "text", "pinline", "border", "lines"]);

const luma = (px, o) => 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];

/** Chamfer distance (1, √2) from every pixel to the nearest `set` pixel. */
export function distanceTo(set, width, height) {
  const d = new Float32Array(width * height).fill(1e9);
  for (let i = 0; i < width * height; i += 1) if (set[i]) d[i] = 0;
  const a = 1;
  const b = Math.SQRT2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + a);
      if (y > 0) {
        v = Math.min(v, d[i - width] + a);
        if (x > 0) v = Math.min(v, d[i - width - 1] + b);
        if (x < width - 1) v = Math.min(v, d[i - width + 1] + b);
      }
      d[i] = v;
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const i = y * width + x;
      let v = d[i];
      if (x < width - 1) v = Math.min(v, d[i + 1] + a);
      if (y < height - 1) {
        v = Math.min(v, d[i + width] + a);
        if (x < width - 1) v = Math.min(v, d[i + width + 1] + b);
        if (x > 0) v = Math.min(v, d[i + width - 1] + b);
      }
      d[i] = v;
    }
  }
  return d;
}

/**
 * The per-pixel geometry a table is keyed by, from a set of masks (each a
 * 0–1 coverage plane, `width` × `height`): each region's weight (`lines`
 * the coverage no mask holds) and the frame field's two distances.
 */
export function regionGeometry(masks, width, height) {
  const n = width * height;
  const weights = {};
  for (const r of REGIONS) weights[r] = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    for (const r of REGIONS) {
      if (r === "lines") continue;
      const v = masks[r][i];
      weights[r][i] = v;
      sum += v;
    }
    if (sum < 1) weights.lines[i] = 1 - sum;
    else if (sum > 1) for (const r of REGIONS) if (r !== "lines") weights[r][i] /= sum;
  }
  const field = new Uint8Array(n);
  const inner = new Uint8Array(n);
  const outer = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const f = masks.frame[i] >= 0.5;
    const b = masks.border[i] >= 0.5;
    field[i] = f ? 1 : 0;
    inner[i] = !f && !b ? 1 : 0;
    outer[i] = b && !f ? 1 : 0;
  }
  return { weights, field, dIn: distanceTo(inner, width, height), dOut: distanceTo(outer, width, height) };
}

function fieldKey(l, dIn, dOut, s) {
  const cap = s.fieldDistanceCap;
  const lb = Math.min(s.fieldLumaBins - 1, Math.floor((l / 256) * s.fieldLumaBins));
  return (lb * (cap + 1) + Math.min(cap, Math.round(dIn))) * (cap + 1) + Math.min(cap, Math.round(dOut));
}
const lumaKey = (l, s) => Math.min(s.lumaBins - 1, Math.floor((l / 256) * s.lumaBins));

/**
 * The tables: `from` and `to` RGBA buffers (m15/w, m15/c), `geo` M15's
 * regionGeometry. A region's table maps its key to the mean RGBA of `to`
 * over the pixels the region holds fully (weight ≥ 0.98).
 */
export function fitSeeThrough(from, to, geo, width, height, s = SEE_THROUGH) {
  const tables = {};
  for (const r of REGIONS) tables[r] = new Map();
  for (let i = 0; i < width * height; i += 1) {
    if (from[i * 4 + 3] === 0) continue;
    const l = luma(from, i * 4);
    for (const r of REGIONS) {
      if (r === "lines" || geo.weights[r][i] < 0.98) continue;
      const key = r === "frame" ? fieldKey(l, geo.dIn[i], geo.dOut[i], s) : lumaKey(l, s);
      let acc = tables[r].get(key);
      if (!acc) tables[r].set(key, (acc = [0, 0, 0, 0, 0]));
      acc[0] += 1;
      for (let c = 0; c < 4; c += 1) acc[c + 1] += to[i * 4 + c];
    }
  }
  const out = {};
  for (const r of REGIONS) {
    out[r] = new Map();
    for (const [key, acc] of tables[r]) out[r].set(key, [acc[1] / acc[0], acc[2] / acc[0], acc[3] / acc[0], acc[4] / acc[0]]);
  }
  return out;
}

/** A region's answer for a pixel: the key's mean, else the nearest key
 *  with one (the frame field: same distances at the nearest luma, then the
 *  nearest distances at any luma; the others: the nearest luma bin). */
function lookup(tables, r, l, dIn, dOut, s) {
  const t = tables[r];
  if (r !== "frame") {
    const k = lumaKey(l, s);
    for (let d = 0; d < s.lumaBins; d += 1) {
      const hit = t.get(k - d) ?? t.get(k + d);
      if (hit) return hit;
    }
    return null;
  }
  const cap = s.fieldDistanceCap;
  const lb = Math.min(s.fieldLumaBins - 1, Math.floor((l / 256) * s.fieldLumaBins));
  const di = Math.min(cap, Math.round(dIn));
  const dd = Math.min(cap, Math.round(dOut));
  for (let d = 0; d < s.fieldLumaBins; d += 1) {
    for (const b of [lb - d, lb + d]) {
      if (b < 0 || b >= s.fieldLumaBins) continue;
      const hit = t.get((b * (cap + 1) + di) * (cap + 1) + dd);
      if (hit) return hit;
    }
  }
  for (let d = 1; d <= cap; d += 1) {
    for (let b = 0; b < s.fieldLumaBins; b += 1) {
      for (const [a, c] of [[di - d, dd], [di + d, dd], [di, dd - d], [di, dd + d]]) {
        if (a < 0 || c < 0 || a > cap || c > cap) continue;
        const hit = t.get((b * (cap + 1) + a) * (cap + 1) + c);
        if (hit) return hit;
      }
    }
  }
  return null;
}

/**
 * The see-through master: every region's table laid over `base` (class/w)
 * through `geo` (the class masks' regionGeometry), blended by coverage
 * (premultiplied), the alpha times the base's own (the window's cut).
 */
export function applySeeThrough(base, tables, geo, width, height, s = SEE_THROUGH) {
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const ba = base[i * 4 + 3];
    if (ba === 0) continue;
    const l = luma(base, i * 4);
    let pr = 0;
    let pg = 0;
    let pb = 0;
    let pa = 0;
    let wsum = 0;
    for (const r of REGIONS) {
      const w = geo.weights[r][i];
      if (w <= 0) continue;
      const v = r === "lines" ? [base[i * 4], base[i * 4 + 1], base[i * 4 + 2], 255] : lookup(tables, r, l, geo.dIn[i], geo.dOut[i], s);
      if (!v) continue;
      const a = v[3] / 255;
      pr += w * v[0] * a;
      pg += w * v[1] * a;
      pb += w * v[2] * a;
      pa += w * a;
      wsum += w;
    }
    if (wsum <= 0 || pa <= 0) continue;
    const alpha = (pa / wsum) * (ba / 255);
    out[i * 4] = Math.round(pr / pa);
    out[i * 4 + 1] = Math.round(pg / pa);
    out[i * 4 + 2] = Math.round(pb / pa);
    out[i * 4 + 3] = Math.round(alpha * 255);
  }
  return out;
}

/** Mean |Δ| of two RGBA buffers composited over a mid grey (and of their
 *  alpha), over the pixels `within` holds (a 0/1 plane, or every pixel). */
export function seeThroughError(a, b, width, height, within = null) {
  let e = 0;
  let ea = 0;
  let n = 0;
  for (let i = 0; i < width * height; i += 1) {
    if (within && !within[i]) continue;
    const aa = a[i * 4 + 3] / 255;
    const bb = b[i * 4 + 3] / 255;
    let d = 0;
    for (let c = 0; c < 3; c += 1) d += Math.abs(a[i * 4 + c] * aa + 128 * (1 - aa) - (b[i * 4 + c] * bb + 128 * (1 - bb)));
    e += d / 3;
    ea += Math.abs(a[i * 4 + 3] - b[i * 4 + 3]);
    n += 1;
  }
  return { composite: n ? e / n : 0, alpha: n ? ea / n : 0, pixels: n };
}
