// ---------------------------------------------------------------------------
// plate-rim.mjs — a plate drawn as an OPAQUE patch of the card's corner, its
// paper cleared outside the plate's own RIM (TODO 4.67, the MH2 sketch plates;
// owner 2026-12-02). Pure, no I/O. The importer applies a RECORDED outline
// per plate (scripts/lib/cc-frames.mjs MH2_PLATE_RIMS — data); the tracer
// that recorded it (scripts/trace-plate-rims.mjs) and the test that holds the
// data to the pack's files (tests/unit/frames/mh2-sketch-importer.test.ts)
// read the same rule, traceRimPolygon:
//
//   • where the plate meets the patch's BLACK border (the lower-left bevel
//     below the box foot, the bottom, the right curve): the black is flooded
//     from the patch's corners through luma < BLACK_LUMA (the border is
//     pure black, 0, on every plate of the pack), so every pixel it doesn't
//     reach — the anti-aliased edge included — is the plate's;
//   • where it meets the PAPER (the left side above the box foot's black,
//     the top-left bevel, the top): the plate's own outer edge, followed row
//     by row down a GUIDE (the left side: the edge nearest the guide's x,
//     within WINDOW px) and column by column along another (the top: the
//     edge nearest its guide within TOP_WINDOW px, so a wobbly line is
//     followed and a hatch stroke above it isn't). An edge is where the
//     plate begins: a pixel and the next both darker than DARK_LUMA after
//     one that isn't (`mode: "outline"`, the opaque patches: the outline or
//     a dark rim's band), or both at least half opaque after one that isn't
//     (`mode: "alpha"`: the gold and silver plates, whose pack files are
//     already clear outside the rim); the pixel before is taken too when it
//     is half way there (the anti-aliasing). Where no edge is in reach (a
//     dark rim meeting the dark box foot) the guide's place stands. Hatch
//     strokes on the paper, the box foot and
//     the outline's overshoots past the top line are not the rim.
//
// A rim pixel never loses alpha: the recorded outline IS the traced rim (a
// staircase on the pixels' edges, simplified by at most SIMPLIFY px) and the
// importer keeps everything within MARGIN px of it (rimCoverage).
// ---------------------------------------------------------------------------

/** The patch's black border: darker than this (it is 0 on every MH2 plate). */
export const BLACK_LUMA = 8;
/** The outline (and a dark rim's band): darker than this. */
export const DARK_LUMA = 160;
/** A pixel this much darker than the paper is the outline's anti-aliasing. */
export const HALF_DARK = 30;
/** Kept round the traced rim (whose anti-aliasing it already holds), px. */
export const MARGIN = 1;
/** The traced staircase is simplified by at most this, px. */
export const SIMPLIFY = 0.8;
/** The traces look this far either side of their guides, px: the left
 *  side (a steady outline) and the top (a wobblier line). */
export const WINDOW = 3;
export const TOP_WINDOW = 4;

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
 * corner. `p`: { mode, paper, seeds, left: { guide: [[y, x], …], to }, top:
 * { guide: [[x, y], …], from, to, cap } } — the left side traced from guide[0]'s
 * row to `to` (the last row above the box foot's black), the top from column
 * `from` (the top-left corner) to `to` (the top line's end, where the frame
 * column above meets the black; never above row `cap`: an outline stroke
 * running on up past the top line is an overshoot).
 */
export function traceRimPolygon(data, width, height, p) {
  const L = (x, y) => lumaAt(data, width, x, y);
  const A = (x, y) => alphaAt(data, width, x, y);
  const plateish = p.mode === "alpha" ? (x, y) => A(x, y) >= 128 : (x, y) => A(x, y) >= 128 && L(x, y) < DARK_LUMA;
  const halfway = p.mode === "alpha" ? (x, y) => A(x, y) > 0 : (x, y) => A(x, y) >= 128 && L(x, y) < p.paper - HALF_DARK;
  const black = blackFlood(data, width, height, p.seeds);
  // An edge along a line of pixels `at(i)`, coming from the low (outside) end.
  const edges = (at, lo, hi) => {
    const out = [];
    for (let i = Math.max(1, lo); i <= hi; i += 1) {
      const [a, b, c] = [at(i - 1), at(i), at(i + 1)];
      if (!plateish(...a) && plateish(...b) && plateish(...c)) out.push(i);
    }
    return out;
  };
  const nearest = (list, target) => list.reduce((best, i) => (best === null || Math.abs(i - target) < Math.abs(best - target) ? i : best), null);

  // The top, column by column along its guide: the edge nearest the guide
  // within TOP_WINDOW px (a wobbly line is followed; a hatch stroke above it
  // is farther from the guide than the line).
  const top = new Map();
  for (let x = p.top.from; x <= p.top.to; x += 1) {
    const g = Math.round(guideAt(p.top.guide, x));
    const e = nearest(edges((i) => [x, i], g - TOP_WINDOW, g + TOP_WINDOW), g);
    const y = e ?? g;
    top.set(x, Math.max(p.top.cap ?? 0, y > 0 && halfway(x, y - 1) ? y - 1 : y));
  }

  // The left side, row by row down its guide.
  const left = new Map();
  const firstRow = p.left.guide[0][0];
  for (let y = firstRow; y <= p.left.to; y += 1) {
    const g = Math.round(guideAt(p.left.guide, y));
    const e = nearest(edges((i) => [i, y], g - WINDOW, g + WINDOW), g);
    const x = e ?? g;
    left.set(y, x > 0 && halfway(x - 1, y) ? x - 1 : x);
  }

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
  const rightTop = top.get(p.top.to);
  let bottom = p.left.to;
  for (let y = p.left.to + 1; y < height; y += 1) {
    if (lastNonBlack(y) >= firstNonBlack(y)) bottom = y;
    else break;
  }

  const poly = [];
  // Top, left to right.
  for (let x = p.top.from; x <= p.top.to; x += 1) poly.push([x, top.get(x)], [x + 1, top.get(x)]);
  // Right, top to bottom.
  for (let y = rightTop; y <= bottom; y += 1) {
    const x1 = lastNonBlack(y) + 1;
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
  for (let p = 0; p < width * height; p += 1) {
    if (cov[p] < 1) data[p * 4 + 3] = Math.round(data[p * 4 + 3] * cov[p]);
  }
  return data;
}
