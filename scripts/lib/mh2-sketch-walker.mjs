// ---------------------------------------------------------------------------
// mh2-sketch-walker.mjs — the Modern Horizons 2 SKETCH walker body
// (`mh2sketchpw`; MH2 #363 Dakkon, Shadow Slayer, #367 Geyadrone Dihada, #368
// Grist, the Hunger Tide): DATA and pure pixel functions for
// scripts/build-mh2-sketch-layout-frames.mjs (`--only walker`) and its unit
// test.
//
// Print's geometry is the TALL walker's — all three print a static ability
// over three loyalty rows: the M15 walker's title bar, barrel art window,
// type bar, ability box and shield, with the type bar and the box's top
// 138 px higher than the regular walker (TALL_WALKER_SHIFT_PCT, the type bar
// at 1021–1176 px as on Card Conjurer's tall masters). No bordered tall
// walker master is published, so the SHAPE (the alpha and each row's
// see-through run) is the published `m15pw` master's alpha with its rows
// re-mapped (`tallWalkerShape`): the title rows as they are, the window's
// rows taken at even steps (the barrel kept, 809 rows for 947), the type bar
// and the box's top curve moved up 138 px, the box's straight rows repeated,
// the shield and the foot as they are. Each master is a RE-CUT of the
// published sketch master of its key onto that shape — every painted pixel
// the sketch master's, moved (never resampled): the title band with rows
// cut, the type bar band moved, and the window's and box's rows aligned ROW
// BY ROW to the shape's own edges, each row's sketch edge (outline, pinline,
// inner line) placed against the shape's edge, the field beyond it the
// sketch's own field. The starting-loyalty shield is the `m15pw` shield
// piece with its luma INVERTED — print's white face and dark rim, the same
// shape — drawn on the master and published as the plate the renderer draws
// above the stripes.
// ---------------------------------------------------------------------------

import { reflectInto, tiledOffsets } from "./mh2-sketch-layouts.mjs";

export const W = 1500;
export const H = 2100;
export const WALKER_TEMPLATE = "mh2sketchpw";
/** The colour keys (the sketch pack's seven) — and the ten two-colour pairs,
 *  drawn from the pack's HYBRID pair masters (`mh2sketch/<pair>-h`): #368
 *  Grist ({1}{B}{G}, gold) prints white bars over a black | green field, the
 *  hybrid master's drawing, where the gold spells print the split. */
export const WALKER_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "c"]);
export const WALKER_PAIRS = Object.freeze(["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"]);
/** The loyalty-cost badges (4.5b b3): print's white badges, MSE's M15 set
 *  (public/frames/m15pw/<name>.png) with its luma inverted. */
export const WALKER_BADGES = Object.freeze(["loyaltyup", "loyaltydown", "loyaltynaught"]);
/** How far the tall walker draws the type bar and the box's top above the
 *  regular one (lib/cards/template-layout.ts TALL_WALKER_SHIFT_PCT). */
export const TALL_SHIFT_PX = 138;

export const SKETCH_WALKER = Object.freeze({
  /** The regular walker's rows the tall shape re-maps (the m15pw master). */
  regular: Object.freeze({ windowTop: 212, typeBarTop: 1159, boxTop: 1314, boxCurveEnd: 1360, straightRow: 1400, shieldTop: 1841 }),
  /** The title band: the sketch rows to 70 as drawn (border, field), the
   *  bar's top outline from sketch 84 (14 field rows cut), 9 paper rows cut
   *  from 154 — print's bar 70–210, the sketch's 84–233. */
  title: Object.freeze([
    Object.freeze({ to: 70, dy: 0 }),
    Object.freeze({ to: 140, dy: 14 }),
    Object.freeze({ to: 212, dy: 23 }),
  ]),
  /** The window's rows (the shape's see-through run on each row). */
  window: Object.freeze({ from: 212, to: 1021, sketchRows: Object.freeze([240, 1160]) }),
  /** The type bar band: sketch 1166–1321 → 1021–1176. */
  typeBar: Object.freeze({ from: 1021, to: 1176, dy: 145 }),
  /** The ability box's rows: the sketch box's edges (its paper rows). */
  box: Object.freeze({ from: 1176, to: 1922, sketchRows: Object.freeze([1340, 1880]) }),
  /** The foot: the sketch box's foot rows (outline, rim) under the box. */
  foot: Object.freeze({ from: 1922, dy: 4, lastSketchRow: 1947 }),
  /** From this row down the shape's own BLACK (the border under the box's
   *  sweep and beside the shield) stays black: print's foot is the M15
   *  walker's, its rim in the sketch's colours. */
  sweepFrom: 1800,
  /** The sketch's own edges: the window's (outline, pinline, inner line —
   *  the window from 112 / to 1388) and the box's. */
  edges: Object.freeze({
    window: Object.freeze({ left: Object.freeze([76, 112]), right: Object.freeze([1388, 1402]) }),
    box: Object.freeze({ left: Object.freeze([96, 115]), right: Object.freeze([1384, 1404]) }),
  }),
  /** The field beyond an edge: the sketch's right side field, its rows the
   *  window's. */
  field: Object.freeze({ cols: Object.freeze([1404, 1438]), rows: Object.freeze([240, 1160]), fade: 10, rowStep: 211 }),
  /** The border's columns. */
  border: Object.freeze([58, 1441]),
  /** The loyalty shield piece: m15pw's (its plateRect: 1194, 1841, 240 × 154). */
  shield: Object.freeze({ x: 1194, y: 1841 }),
});

/** A pixel the shape (the m15pw master) paints: opaque and not its black. */
export const drawnIn = (shape, o) => shape[o + 3] === 255 && Math.max(shape[o], shape[o + 1], shape[o + 2]) > 30;

const luma = (b, o) => 0.299 * b[o] + 0.587 * b[o + 1] + 0.114 * b[o + 2];

/** The regular walker's row the tall shape's row `y` is taken from. */
export function regularRowOf(y) {
  const R = SKETCH_WALKER.regular;
  const P = SKETCH_WALKER;
  if (y < P.window.from) return y;
  if (y < P.window.to) {
    const t = (y - P.window.from) / (P.window.to - P.window.from);
    return Math.min(R.typeBarTop - 1, P.window.from + Math.round(t * (R.typeBarTop - P.window.from)));
  }
  if (y < R.boxCurveEnd - TALL_SHIFT_PX) return y + TALL_SHIFT_PX;
  if (y < R.shieldTop) return R.straightRow;
  return y;
}

/** The tall walker's shape: the m15pw master (RGBA) with its rows re-mapped
 *  (regularRowOf). Pure: returns a new buffer. */
export function tallWalkerShape(regular) {
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y += 1) regular.copy(out, y * W * 4, regularRowOf(y) * W * 4, (regularRowOf(y) + 1) * W * 4);
  return out;
}

/** The see-through run of a row of an RGBA master: [first, last] or null. */
export function seeThroughRun(master, y, width = W) {
  let l = -1;
  let r = -1;
  for (let x = 0; x < width; x += 1) {
    if (master[(y * width + x) * 4 + 3] < 128) {
      if (l < 0) l = x;
      r = x;
    }
  }
  return l < 0 ? null : [l, r];
}

/** The shield piece with its luma inverted (white face, dark rim), alpha
 *  kept. Pure: returns a new buffer. */
export function invertedShield(piece) {
  const out = Buffer.from(piece);
  for (let o = 0; o < out.length; o += 4) {
    const v = Math.round(255 - luma(piece, o));
    out[o] = out[o + 1] = out[o + 2] = v;
  }
  return out;
}

/** The sketch badge's rule (rule D, owner 2026-12-05 — the #871 answers,
 *  print MH2 #363 Dakkon's +1 / −3 read at 4×: a white face, a thin black
 *  line, a mid-grey ring, a black outline; the first cut inverted the whole
 *  badge, which drew a thick BLACK ring with a light line under it):
 *   • the FACE alone inverted — the M15 badge's dark face, flood-filled from
 *     the piece's centre over opaque pixels (α ≥ BADGE_OPAQUE_ALPHA) no
 *     lighter than BADGE_FACE_LUMA;
 *   • every other painted pixel (the bevel ring, its drop shadow) at
 *     BADGE_RING_GAIN of the M15 badge's value, channel by channel;
 *   • a black line BADGE_EDGE_PX wide on both sides of the ring: every
 *     opaque non-face pixel within that many px (the 5 × 5 square) of the
 *     face or of a pixel under BADGE_OPAQUE_ALPHA (or the piece's edge).
 *  Alpha kept everywhere; the same geometry (LOYALTY_BADGE_ART). Print's
 *  pencil hatching in the ring is not drawn. */
export const BADGE_FACE_LUMA = 90;
export const BADGE_OPAQUE_ALPHA = 200;
export const BADGE_RING_GAIN = 0.6;
export const BADGE_EDGE_PX = 2;

/** The badge's face: a mask (1 = face) flood-filled from the centre. */
export function badgeFaceMask(piece, width, height) {
  const mask = new Uint8Array(width * height);
  const stack = [Math.floor(height / 2) * width + Math.floor(width / 2)];
  while (stack.length > 0) {
    const p = stack.pop();
    if (mask[p]) continue;
    const o = p * 4;
    if (piece[o + 3] < BADGE_OPAQUE_ALPHA || luma(piece, o) > BADGE_FACE_LUMA) continue;
    mask[p] = 1;
    const x = p % width;
    const y = (p - x) / width;
    if (x + 1 < width) stack.push(p + 1);
    if (x > 0) stack.push(p - 1);
    if (y + 1 < height) stack.push(p + width);
    if (y > 0) stack.push(p - width);
  }
  return mask;
}

/** A loyalty-cost badge by rule D (above). Pure: returns a new buffer. */
export function sketchBadge(piece, width, height) {
  const out = Buffer.from(piece);
  const face = badgeFaceMask(piece, width, height);
  for (let p = 0; p < width * height; p += 1) {
    const o = p * 4;
    if (face[p]) {
      for (let c = 0; c < 3; c += 1) out[o + c] = 255 - piece[o + c];
    } else if (piece[o + 3] > 0) {
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(piece[o + c] * BADGE_RING_GAIN);
    }
  }
  const ring = (p) => !face[p] && piece[p * 4 + 3] >= BADGE_OPAQUE_ALPHA;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      if (!ring(p)) continue;
      let edge = false;
      for (let dy = -BADGE_EDGE_PX; dy <= BADGE_EDGE_PX && !edge; dy += 1) {
        for (let dx = -BADGE_EDGE_PX; dx <= BADGE_EDGE_PX && !edge; dx += 1) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= width || Y >= height) edge = true;
          else {
            const q = Y * width + X;
            if (face[q] || piece[q * 4 + 3] < BADGE_OPAQUE_ALPHA) edge = true;
          }
        }
      }
      if (edge) out[p * 4] = out[p * 4 + 1] = out[p * 4 + 2] = 0;
    }
  }
  return out;
}

/**
 * The sketch walker master of one key: `sketch` = mh2sketch/<k> (RGBA),
 * `shape` = tallWalkerShape(m15pw/m) (RGBA: its see-through runs, its alpha,
 * its foot), `shield` = the inverted shield piece (RGBA, w × h).
 * Returns { out, counts }. Pure.
 */
export function composeSketchWalker(sketch, shape, shield, shieldSize) {
  const P = SKETCH_WALKER;
  const out = Buffer.alloc(W * H * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const counts = { title: 0, window: 0, typeBar: 0, box: 0, foot: 0, shield: 0 };
  const copyRow = (y, sy) => sketch.copy(out, y * W * 4, sy * W * 4, (sy + 1) * W * 4);
  const put = (o, s) => {
    out[o] = sketch[s];
    out[o + 1] = sketch[s + 1];
    out[o + 2] = sketch[s + 2];
  };
  const black = (o) => {
    out[o] = out[o + 1] = out[o + 2] = 0;
  };
  // 1. The title band.
  let y = 0;
  for (const block of P.title) {
    for (; y < block.to; y += 1) copyRow(y, y + block.dy);
  }
  counts.title = y * W;
  // 2 / 4. The window's and box's rows, aligned to the shape's edges.
  // The field beyond an edge: the sketch's 34 px side field TILED along the
  // row with a cross-fade (a mirror draws its pencil strokes into V's), each
  // repeat read `rowStep` rows further down the field so no two match.
  const F = P.field;
  const fieldAt = (o, y, t) => {
    const len = F.cols[1] - F.cols[0];
    const k = Math.floor(t / (len - F.fade));
    const [t0, t1, w] = tiledOffsets(t, len, F.fade);
    const at = (off, kk) => (Math.round(reflectInto(y + kk * F.rowStep, F.rows[0], F.rows[1])) * W + F.cols[0] + off) * 4;
    const s1 = at(t1, k);
    if (t0 < 0) return put(o, s1);
    const s0 = at(t0, k - 1);
    for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(sketch[s0 + c] * (1 - w) + sketch[s1 + c] * w);
  };
  const aligned = (from, to, sketchRows, edges) => {
    let n = 0;
    const wl = edges.left[1] - edges.left[0];
    const wr = edges.right[1] - edges.right[0];
    for (let yy = from; yy < to; yy += 1) {
      const run = seeThroughRun(shape, yy);
      if (!run) continue;
      const [xl, xr] = run;
      const sy = Math.round(reflectInto(yy, sketchRows[0], sketchRows[1]));
      for (let x = 0; x < W; x += 1) {
        const o = (yy * W + x) * 4;
        if (x < P.border[0] || x > P.border[1]) {
          black(o);
          continue;
        }
        if (x >= xl && x <= xr) continue;
        if (yy >= P.sweepFrom && !drawnIn(shape, o)) {
          black(o);
          continue;
        }
        if (x < xl) {
          if (x >= xl - wl) put(o, (sy * W + (x - xl + edges.left[1])) * 4);
          else fieldAt(o, yy, x - P.border[0]);
        } else if (x <= xr + wr) put(o, (sy * W + (x - xr - 1 + edges.right[0])) * 4);
        else fieldAt(o, yy, x - xr - wr - 1);
        n += 1;
      }
    }
    return n;
  };
  counts.window = aligned(P.window.from, P.window.to, P.window.sketchRows, P.edges.window);
  // 3. The type bar band.
  for (let yy = P.typeBar.from; yy < P.typeBar.to; yy += 1) copyRow(yy, yy + P.typeBar.dy);
  counts.typeBar = (P.typeBar.to - P.typeBar.from) * W;
  counts.box = aligned(P.box.from, P.box.to, P.box.sketchRows, P.edges.box);
  // 5. The foot: the sketch box's foot where the shape draws, black below.
  for (let yy = P.foot.from; yy < H; yy += 1) {
    const sy = yy + P.foot.dy;
    for (let x = 0; x < W; x += 1) {
      const o = (yy * W + x) * 4;
      if (!drawnIn(shape, o)) black(o);
      else {
        if (sy <= P.foot.lastSketchRow) put(o, (sy * W + x) * 4);
        else fieldAt(o, yy, x - P.border[0]);
        counts.foot += 1;
      }
    }
  }
  // 6. The shield.
  const [sw, sh] = shieldSize;
  for (let yy = 0; yy < sh; yy += 1) {
    for (let x = 0; x < sw; x += 1) {
      const s = (yy * sw + x) * 4;
      const a = shield[s + 3] / 255;
      if (!a) continue;
      const o = ((P.shield.y + yy) * W + (P.shield.x + x)) * 4;
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(out[o + c] * (1 - a) + shield[s + c] * a);
      counts.shield += 1;
    }
  }
  // 7. The alpha: the shape's.
  for (let i = 0; i < W * H; i += 1) {
    const o = i * 4;
    out[o + 3] = shape[o + 3];
    if (out[o + 3] === 0) out[o] = out[o + 1] = out[o + 2] = 0;
  }
  return { out, counts };
}
