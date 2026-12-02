// ---------------------------------------------------------------------------
// plate-rim.mjs — a plate drawn as a patch of the card's corner, its paper
// cleared outside the plate's own RIM (TODO 4.67, the MH2 sketch plates; owner
// 2026-12-02). Pure, no I/O. The importer applies a RECORDED outline per plate
// (scripts/lib/cc-frames.mjs MH2_PLATE_RIMS — data); the tracer that recorded
// it (scripts/trace-plate-rims.mjs) reads the rule below, traceRimPolygon,
// and tests/unit/frames/mh2-plate-rims.test.ts holds the result to a rule of
// its own that never calls the tracer (scripts/lib/plate-rim-check.mjs
// outlineBites, on the pack's files and on the published plates):
//
//   • where the plate meets the patch's BLACK border (the lower-left bevel
//     below the box foot, the bottom, the right curve): the black is flooded
//     from the patch's corners through luma < BLACK_LUMA (the border is
//     pure black, 0, on every plate of the pack), so every pixel it doesn't
//     reach — the anti-aliased edge included — is the plate's;
//   • where it meets the PAPER (the left side above the box foot's black,
//     the top-left bevel, the top): from the INK pixel nearest a GUIDE — row
//     by row on the left (within WINDOW px of the guide's x), column by
//     column on the top (within TOP_WINDOW px) — the ink is followed out to
//     its end (ink: darker than the plate's `core` luma, `mode:
//     "outline"`, the opaque patches; or at least half opaque, `mode:
//     "alpha"`, the gold and silver plates, whose pack files are already
//     clear outside the rim), and one pixel more where it is the
//     anti-aliasing. Then the outline is COMPLETED: past that edge, if the
//     paper (luma ≥ PAPER_LUMA, or clear) is within REACH px and the pixels
//     before it hold the outline's own dark (luma < OUTLINE_LUMA), the
//     outline runs on through them — a second stroke of it, a dark stroke
//     run into it — and the edge moves out to the outermost of them; again
//     from there, and again wherever the 1 px margin keeps a neighbouring
//     row's or column's pixels past this one's edge. A lighter stub, a
//     stroke beyond the paper, a dark run with no paper that near (the box
//     foot, a tab) are not the outline and are cleared. Ink running on past
//     INK_REACH px is the dark box foot (or the frame column): the row or
//     column before's edge stands there, as where no ink is near the guide.
//     Last the TEETH: where no paper lies within REACH + 1 px past an edge
//     (shaded paper, a hatch stroke run into the outline with more hatching
//     beyond it) nothing tells the outline from the stroke, and the edge
//     reaches no farther out than the median of the TOOTH_SPAN lines either
//     side of it. Then the trace input's own words, each data with its
//     reason: a SOFT top (`top.soft`: b's top line is a blur into the paper
//     — the edge follows that gradient up to the paper, the line only, a
//     post's tip left as cut); a top CLIPPED at a row (`top.clip`: the gold
//     plate's double rule, kept whole from its upper stroke's top); and a
//     region OVER THE FRAME'S DARK (`overFrameDark`: a run above the top
//     line lying where every master that draws the plate is pure black, cut
//     whatever the rule says) — the check allows a bite only inside those.
//   • the CORNER where the top meets the right side: past the traced top's
//     end, out to the black side, the top LINE is carried on — each
//     column's top one pixel inside its first pixel of the outline's dark,
//     so the margin keeps the line and never the pale row above it (over
//     the master's darker frame column) — and the plate's last column is
//     kept (the silver plate's notch). Below `rightFrom` the right side is
//     the black side's edge.
//   • a 1 px SLIT the coverage leaves (one drawn pixel cleared between two
//     kept ones) is the pack's own pixel again (clearOutsideRimRgba8).
//
// The recorded outline is the traced rim (a staircase on the pixels' edges,
// simplified by at most SIMPLIFY px) and the importer keeps everything within
// MARGIN px of it whole (rimCoverage) — but only within the rim's own ink
// box (the half-opaque pixels INSIDE the outline): a pixel the margin would
// keep past that box (a faint fringe, the next pixel of a stroke beside a
// post's tip) is cleared (clearOutsideRimRgba8), so nothing drawn lies
// outside the keep-out and the margin never sets it. That
// no pixel of the OUTLINE loses alpha is not taken on the tracer's word:
// outlineBites judges the cleared plates by their pixels alone.
// ---------------------------------------------------------------------------

/** The patch's black border: darker than this (it is 0 on every MH2 plate). */
export const BLACK_LUMA = 8;
/** A pixel this much darker than the paper is the outline's anti-aliasing. */
export const HALF_DARK = 35;
/** Kept round the traced rim (whose anti-aliasing it already holds), px. */
export const MARGIN = 1;
/** The traced staircase is simplified by at most this, px. */
export const SIMPLIFY = 0.8;
/** The traces look for the outline this far either side of their guides,
 *  px: the left side (outward 6 — the guide sits on the outline's inner half
 *  — and inward 3) and the top (a wobblier line, 4 either way). */
export const WINDOW = Object.freeze({ out: 6, in: 3 });
export const TOP_WINDOW = 4;
/** The ink is followed out this far from the guide at most, px — past it
 *  it is the dark box foot or the frame column, not the outline. */
export const INK_REACH = 6;
/** Past the ink's end the outline runs on through its own dark (luma <
 *  OUTLINE_LUMA) wherever the paper (luma ≥ PAPER_LUMA, or clear) is within
 *  REACH px — the same three numbers scripts/lib/plate-rim-check.mjs judges a
 *  cut by. */
export const OUTLINE_LUMA = 60;
export const PAPER_LUMA = 200;
export const REACH = 6;
/** A tooth (an edge no paper vouches for) is held to the median of this
 *  many lines either side of it. */
export const TOOTH_SPAN = 3;
/** A soft top's blur is followed this far up, px, each pixel no more than
 *  SOFT_STEP luma darker than the one below it. */
export const SOFT_REACH = 6;
export const SOFT_STEP = 6;
/** …on the top LINE: a column more than a pixel above the median of this
 *  many columns either side (a post, a stroke's tip) is left as cut. */
export const SOFT_SPAN = 6;
/** A 1 px slit is closed only over a pixel darker than this (paper the
 *  pack leaves between two kept pixels stays a gap). */
export const SLIT_PAPER = 200;

const lumaAt = (data, width, x, y) => {
  const o = (y * width + x) * 4;
  return (data[o] * 299 + data[o + 1] * 587 + data[o + 2] * 114) / 1000;
};
const alphaAt = (data, width, x, y) => data[(y * width + x) * 4 + 3];

/** The black border's pixels (Uint8Array, 1 = black), flooded 4-connected
 *  from `seeds` through opaque pixels darker than BLACK_LUMA. */
export function blackFlood(data, width, height, seeds) {
  const black = new Uint8Array(width * height);
  const ok = (x, y) => alphaAt(data, width, x, y) >= 128 && lumaAt(data, width, x, y) < BLACK_LUMA;
  const stack = [];
  for (const [x, y] of seeds) {
    if (!ok(x, y)) throw new Error(`blackFlood: seed ${x},${y} is not the black border`);
    black[y * width + x] = 1;
    stack.push(x, y);
  }
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || black[ny * width + nx] || !ok(nx, ny)) continue;
      black[ny * width + nx] = 1;
      stack.push(nx, ny);
    }
  }
  return black;
}

/** A guide's value at `t` (linear between its points, held past its ends). */
function guideAt(guide, t) {
  if (t <= guide[0][0]) return guide[0][1];
  for (let i = 1; i < guide.length; i += 1) {
    const [t0, v0] = guide[i - 1];
    const [t1, v1] = guide[i];
    if (t <= t1) return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
  }
  return guide[guide.length - 1][1];
}

/**
 * The plate's rim, traced (see above): `{ polygon, black, top, left }` — the
 * polygon a staircase on the pixels' edges, clockwise from the top-left
 * corner. `p`: { mode, core, paper, seeds, left: { guide: [[y, x], …], to },
 * top: { guide: [[x, y], …], from, to }, overFrameDark?: [{ x: [x0, x1],
 * y: [y0, y1], reason }] } — the left side traced from guide[0]'s row to
 * `to` (the last row above the box foot's black), the top from column
 * `from` (the top-left corner) to `to` (the top line's end, where the frame
 * column above meets the black); the top no higher than y1 + 1 over each
 * `overFrameDark` region's columns.
 */
export function traceRimPolygon(data, width, height, p) {
  const L = (x, y) => lumaAt(data, width, x, y);
  const A = (x, y) => alphaAt(data, width, x, y);
  const ink = p.mode === "alpha" ? (x, y) => A(x, y) >= 128 : (x, y) => A(x, y) >= 128 && L(x, y) < p.core;
  const halfway = p.mode === "alpha" ? (x, y) => A(x, y) > 0 : (x, y) => A(x, y) >= 128 && L(x, y) < p.paper - HALF_DARK;
  const paperish = p.mode === "alpha" ? (x, y) => A(x, y) === 0 : (x, y) => A(x, y) < 128 || L(x, y) >= p.paper - HALF_DARK;
  const black = blackFlood(data, width, height, p.seeds);
  /**
   * The outline's outer edge along one line of pixels (`at(i)`, i falling
   * outward): from the ink pixel nearest `g` in [g − out, g + inward], out
   * through everything that isn't paper; the outermost ink pixel on the way
   * — and its anti-aliased pixel — or null where no ink is near the guide
   * or the walk runs on past `reach` (then the caller keeps the line
   * before's edge).
   */
  const isBlack = (x, y) => black[y * width + x] === 1;
  // The outline's own dark: what a cut must never leave behind with paper
  // just past it (OUTLINE_LUMA, opaque).
  const outlineDark = (x, y) => A(x, y) >= 128 && L(x, y) < OUTLINE_LUMA;
  const paperOf = (x, y) => A(x, y) < 128 || L(x, y) >= PAPER_LUMA;
  /**
   * One line of pixels (`at(i)`, i falling outward): where the plate's
   * outline ends, from the ink nearest the guide `g` (within [g − out,
   * g + inward]) followed out to its end; null where no ink is near or it
   * runs on past INK_REACH (the dark box foot, the frame column).
   */
  const inkEnd = (at, g, out, inward, lo, skipBlack) => {
    let s = null;
    for (let d = 0; d <= Math.max(out, inward) && s === null; d += 1) {
      for (const i of [g - d, g + d]) {
        if (s === null && i >= g - out && i <= g + inward && i >= lo && !(skipBlack && isBlack(...at(i))) && ink(...at(i))) s = i;
      }
    }
    if (s === null) return null;
    let e = s;
    while (e - 1 >= lo && ink(...at(e - 1))) {
      e -= 1;
      if (s - e > INK_REACH) return null;
    }
    if (e - 2 >= lo && halfway(...at(e - 1)) && paperish(...at(e - 2))) e -= 1;
    return e;
  };
  /**
   * Past edge `e` on that line, the pixels up to the paper: when the paper
   * is within REACH px and they hold the outline's dark, the outline runs on
   * through them (a second stroke of it, a stroke run into it) — the
   * outermost such pixel (and its anti-aliased neighbour) is the edge;
   * else `e` stands (a lighter stub is cleared; a dark run with no paper
   * that near is the box foot or a tab).
   */
  const complete = (at, e, lo) => {
    let edge = e;
    for (let guard = 0; guard < 8; guard += 1) {
      let paperAt = null;
      for (let i = edge - 1; i >= lo && edge - i <= REACH + 1; i -= 1) {
        if (paperOf(...at(i))) {
          paperAt = i;
          break;
        }
      }
      if (paperAt === null) return edge;
      let outer = null;
      for (let i = edge - 1; i > paperAt; i -= 1) if (outlineDark(...at(i))) outer = i;
      if (outer === null) return edge;
      edge = outer;
      if (edge - 2 >= lo && halfway(...at(edge - 1)) && paperish(...at(edge - 2))) edge -= 1;
    }
    return edge;
  };

  // The top, column by column along its guide (i = the row, outward = up).
  const top = new Map();
  let prevTop = Math.round(guideAt(p.top.guide, p.top.from));
  for (let x = p.top.from; x <= p.top.to; x += 1) {
    const g = Math.round(guideAt(p.top.guide, x));
    const e = inkEnd((i) => [x, i], g, TOP_WINDOW, TOP_WINDOW, 0, false);
    prevTop = complete((i) => [x, i], e ?? prevTop, 0);
    top.set(x, prevTop);
  }

  // The left side, row by row down its guide (i = the column, outward = left).
  const left = new Map();
  const firstRow = p.left.guide[0][0];
  let prevLeft = Math.round(guideAt(p.left.guide, firstRow));
  for (let y = firstRow; y <= p.left.to; y += 1) {
    const g = Math.round(guideAt(p.left.guide, y));
    const e = inkEnd((i) => [i, y], g, WINDOW.out, WINDOW.in, 0, true);
    // Where the ink met the box foot, the row before's edge (completed).
    prevLeft = complete((i) => [i, y], e ?? prevLeft, 0);
    left.set(y, prevLeft);
  }

  // The margin keeps a neighbour's pixels too: where a row (column) beside
  // reaches farther out, this one is kept that far, and the outline's dark
  // past THAT edge, paper just beyond, is completed the same way — until
  // nothing moves.
  for (let pass = 0; pass < 12; pass += 1) {
    let moved = false;
    for (let y = firstRow; y <= p.left.to; y += 1) {
      const k = Math.min(left.get(y), left.get(y - 1) ?? Infinity, left.get(y + 1) ?? Infinity);
      const e = complete((i) => [i, y], k, 0);
      if (e < left.get(y) && e < k) {
        left.set(y, e);
        moved = true;
      }
    }
    for (let x = p.top.from; x <= p.top.to; x += 1) {
      const k = Math.min(top.get(x), top.get(x - 1) ?? Infinity, top.get(x + 1) ?? Infinity);
      const e = complete((i) => [x, i], k, 0);
      if (e < top.get(x) && e < k) {
        top.set(x, e);
        moved = true;
      }
    }
    if (!moved) break;
  }

  // TEETH: a line whose edge no paper vouches for (none within REACH + 1 px
  // past it — the paper there is shaded, and a hatch stroke runs into the
  // outline with more hatching beyond) can't tell its outline from the
  // stroke, so it reaches no farther out than the median of the TOOTH_SPAN
  // lines either side of it (b's stroke at rows 67–69 met the outline so).
  const vouched = (at, e) => {
    for (let i = e - 1; i >= 0 && e - i <= REACH + 1; i -= 1) if (paperOf(...at(i))) return true;
    return false;
  };
  const detooth = (edges, at) => {
    const was = new Map(edges);
    for (const [t, e] of was) {
      if (vouched(at(t), e)) continue;
      const near = [];
      for (let d = -TOOTH_SPAN; d <= TOOTH_SPAN; d += 1) if (was.has(t + d)) near.push(was.get(t + d));
      near.sort((a, b) => a - b);
      edges.set(t, Math.max(e, near[near.length >> 1]));
    }
  };
  detooth(left, (y) => (i) => [i, y]);
  detooth(top, (x) => (i) => [x, i]);

  // A SOFT top (`p.top.soft`, an opaque plate whose pack blurs the top line
  // into the paper — b's is a 4 px blur): the edge goes on up through that
  // gradient — pixels half way to the paper, each no darker than the one
  // below it — when it meets the paper within SOFT_REACH px (a hatch
  // stroke, darker again, or one that never meets the paper, stops it). The
  // top LINE only: a column standing above the line round it (a post, a
  // stroke's tip) keeps its cut.
  const lineTop = new Map(top);
  for (const [x, e] of p.top.soft && p.mode !== "alpha" ? lineTop : []) {
    const near = [];
    for (let d = -SOFT_SPAN; d <= SOFT_SPAN; d += 1) if (lineTop.has(x + d)) near.push(lineTop.get(x + d));
    near.sort((u, v) => u - v);
    if (e < near[near.length >> 1] - 1) continue;
    let i = e - 1;
    while (i >= 0 && e - i <= SOFT_REACH && halfway(x, i) && !paperish(x, i) && L(x, i) >= L(x, i + 1) - SOFT_STEP) i -= 1;
    if (i >= 0 && i < e - 1 && paperish(x, i)) top.set(x, i + 1);
  }

  // The top line CLIPPED at a row (`p.top.clip`, data with its reason): the
  // gold plate's top is a double rule — an upper stroke at rows 7–8 on posts
  // down to the main line — kept whole from its upper stroke's top, and
  // every stroke tip that rises past that row cut there.
  if (p.top.clip) for (const x of top.keys()) top.set(x, p.top.clip.row);

  // The black side: below the box foot the first pixel the black doesn't
  // reach from the left (a pixel the pack left less than half opaque is
  // outside too); the right edge from the right, every row.
  const outside = (x, y) => black[y * width + x] === 1 || A(x, y) < 128;
  const firstNonBlack = (y) => {
    let x = 0;
    while (x < width && outside(x, y)) x += 1;
    return x;
  };
  const lastNonBlack = (y) => {
    let x = width - 1;
    while (x >= 0 && outside(x, y)) x -= 1;
    return x;
  };

  // The CORNER: past the traced top's end, out to the black side (the
  // columns the plate reaches above `rightFrom`), the top LINE carried on —
  // each column's top at its first pixel of the outline's dark (luma <
  // OUTLINE_LUMA) from the traced end's row down, ONE pixel inside it, so
  // the margin keeps that pixel and never the pale row above it (which
  // lies over the master's darker frame column there).
  const rightFrom = p.rightFrom ?? 20;
  const cornerFrom = top.get(p.top.to);
  let cornerEnd = p.top.to;
  for (let y = cornerFrom; y < rightFrom; y += 1) cornerEnd = Math.max(cornerEnd, lastNonBlack(y));
  for (let x = p.top.to + 1; x <= cornerEnd; x += 1) {
    let y = cornerFrom;
    while (y < rightFrom && !outlineDark(x, y)) y += 1;
    top.set(x, Math.min(y + 1, rightFrom));
  }
  const topEnd = Math.max(...top.keys());

  // Over the frame's dark (`p.overFrameDark`, data with its reason): a run
  // above the top line the rule would keep, lying where every master that
  // draws the plate is pure black — the top goes down to the region's foot
  // there (and the right side starts no higher, below).
  for (const r of p.overFrameDark ?? []) {
    for (let x = r.x[0]; x <= r.x[1]; x += 1) if (top.has(x)) top.set(x, Math.max(top.get(x), r.y[1] + 1));
  }

  const rightTop = top.get(topEnd);
  let bottom = p.left.to;
  for (let y = p.left.to + 1; y < height; y += 1) {
    if (lastNonBlack(y) >= firstNonBlack(y)) bottom = y;
    else break;
  }

  const poly = [];
  // Top, left to right.
  for (let x = p.top.from; x <= topEnd; x += 1) poly.push([x, top.get(x)], [x + 1, top.get(x)]);
  // Right, top to bottom: the black side's edge — and, above `rightFrom`
  // (where the top line's own black can join the border's), the top's
  // columns reached by then, the corner's included.
  for (let y = rightTop; y <= bottom; y += 1) {
    const reachedX = [...top.entries()].filter(([, ty]) => ty <= y).map(([x]) => x);
    const x1 = (y < rightFrom ? Math.max(...reachedX, p.top.to) : lastNonBlack(y)) + 1;
    poly.push([x1, y], [x1, y + 1]);
  }
  // Left, bottom to top: the black side, then the traced left.
  for (let y = bottom; y >= firstRow; y -= 1) {
    const x0 = y > p.left.to ? firstNonBlack(y) : left.get(y);
    poly.push([x0, y + 1], [x0, y]);
  }
  return { polygon: dedupe(poly), black, top, left, bottom };
}

function dedupe(points) {
  const out = [];
  for (const pt of points) {
    const last = out[out.length - 1];
    if (!last || last[0] !== pt[0] || last[1] !== pt[1]) out.push(pt);
  }
  // Collinear runs of the staircase are one segment.
  const keep = [];
  for (let i = 0; i < out.length; i += 1) {
    const a = out[(i - 1 + out.length) % out.length];
    const b = out[i];
    const c = out[(i + 1) % out.length];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) keep.push(b);
  }
  return keep;
}

/** Douglas–Peucker on a closed polygon, tolerance `tol` px. */
export function simplifyPolygon(points, tol = SIMPLIFY) {
  const dp = (pts) => {
    if (pts.length < 3) return pts;
    const a = pts[0];
    const b = pts[pts.length - 1];
    let worst = -1;
    let at = -1;
    for (let i = 1; i < pts.length - 1; i += 1) {
      const d = segmentDistance(pts[i], a, b);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst <= tol) return [a, b];
    return [...dp(pts.slice(0, at + 1)).slice(0, -1), ...dp(pts.slice(at))];
  };
  let far = 0;
  let best = -1;
  for (let i = 1; i < points.length; i += 1) {
    const d = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const a = dp(points.slice(0, far + 1));
  const b = dp([...points.slice(far), points[0]]);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function segmentDistance([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Even–odd point-in-polygon. */
export function insidePolygon(polygon, x, y) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** How much of each pixel the rim keeps (Float32Array, 0…1): the share of
 *  its `samples` × `samples` points inside the polygon or within `margin` px
 *  of its edge. */
export function rimCoverage(width, height, polygon, { margin = MARGIN, samples = 4 } = {}) {
  const cov = new Float32Array(width * height);
  const n = samples * samples;
  const edges = polygon.map((b, i) => [polygon[(i - 1 + polygon.length) % polygon.length], b]);
  // The edges near each CELL × CELL px cell (their box grown by the margin):
  // a sample outside the polygon is measured against those alone.
  const CELL = 4;
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const near = Array.from({ length: cols * rows }, () => []);
  for (const e of edges) {
    const [[ax, ay], [bx, by]] = e;
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - margin) / CELL));
    const x1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + margin) / CELL));
    const y0 = Math.max(0, Math.floor((Math.min(ay, by) - margin) / CELL));
    const y1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + margin) / CELL));
    for (let cy = y0; cy <= y1; cy += 1) for (let cx = x0; cx <= x1; cx += 1) near[cy * cols + cx].push(e);
  }
  for (let y = 0; y < height; y += 1) {
    for (let sy = 0; sy < samples; sy += 1) {
      const py = y + (sy + 0.5) / samples;
      // Where this sample row crosses the polygon's edges (the even–odd rule
      // of insidePolygon, row by row).
      const crossings = [];
      for (const [[xj, yj], [xi, yi]] of edges) {
        if (yi > py !== yj > py) crossings.push(((xj - xi) * (py - yi)) / (yj - yi) + xi);
      }
      crossings.sort((a, b) => a - b);
      for (let x = 0; x < width; x += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples;
          let left = 0;
          while (left < crossings.length && px < crossings[crossings.length - 1 - left]) left += 1;
          if (left % 2 === 1) {
            cov[y * width + x] += 1;
            continue;
          }
          const cell = near[Math.min(rows - 1, Math.floor(py / CELL)) * cols + Math.min(cols - 1, Math.floor(px / CELL))];
          for (const [a, b] of cell) {
            if (segmentDistance([px, py], a, b) <= margin) {
              cov[y * width + x] += 1;
              break;
            }
          }
        }
      }
    }
  }
  for (let i = 0; i < cov.length; i += 1) cov[i] /= n;
  return cov;
}

/** A plate's paper cleared outside its rim: alpha × rimCoverage, colour
 *  untouched. In place; returns `data`. */
export function clearOutsideRimRgba8(data, width, height, polygon, options = {}) {
  if (data.length !== width * height * 4) throw new Error(`clearOutsideRimRgba8: ${data.length} bytes is not ${width}×${height} RGBA`);
  if (polygon.length < 3) throw new Error("clearOutsideRimRgba8: a polygon needs three points");
  const cov = rimCoverage(width, height, polygon, options);
  const drawn = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p += 1) drawn[p] = data[p * 4 + 3];
  for (let p = 0; p < width * height; p += 1) {
    if (cov[p] < 1) data[p * 4 + 3] = Math.round(data[p * 4 + 3] * cov[p]);
  }
  // A 1 px SLIT — one pixel the pack drew (half opaque or more, darker than
  // paper) cleared below half between two kept ones, side by side or one
  // above the other — is a light line through the plate, no edge: it is the
  // pack's own pixel again. (A gap the pack itself leaves, paper or clear,
  // stays.)
  const a = (x, y) => data[(y * width + x) * 4 + 3];
  const slits = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const p = y * width + x;
      if (a(x, y) >= 128 || drawn[p] < 128 || lumaAt(data, width, x, y) >= SLIT_PAPER) continue;
      if ((a(x - 1, y) >= 128 && a(x + 1, y) >= 128) || (a(x, y - 1) >= 128 && a(x, y + 1) >= 128)) slits.push(p);
    }
  }
  for (const p of slits) data[p * 4 + 3] = drawn[p];
  // The plate's ink is the RIM's: the box of the half-opaque pixels inside
  // the outline. The margin softens the rim's edge within that box and adds
  // nothing past it — a pixel it would keep outside (the next pixel of a
  // stroke beside a post's tip, a faint fringe) is drawn where the keep-out
  // (that box, scripts/measure-plate-ink.mjs) can't see it, and is cleared.
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  const inside = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!insidePolygon(polygon, x + 0.5, y + 0.5)) continue;
      inside[y * width + x] = 1;
      if (data[(y * width + x) * 4 + 3] < 128) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  // (A pixel inside the outline is never touched: the rim's own faint
  // anti-aliasing past its half-opaque box stays.)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!inside[y * width + x] && (x < x0 || x > x1 || y < y0 || y > y1)) data[(y * width + x) * 4 + 3] = 0;
    }
  }
  return data;
}
