#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-silver-border-path.mjs — the M15 frame's SILVER BORDER shape (TODO
// 4.78): writes lib/cards/silver-border-m15.ts, two SVG path strings on the
// 1500 × 2100 canvas (the plain frame and the crowned one). PipGlyph's own
// drawing: the geometry is traced off masters already published in the frames
// bucket (never a scan, never a Card Conjurer file), the bottom "foot" is DATA
// measured on the prints (FOOT_CURVE below). Nothing is published: the shape
// is an inline SVG drawn by both renderers.
//
//   node scripts/build-silver-border-path.mjs            # → lib/cards/silver-border-m15.ts
//   node scripts/build-silver-border-path.mjs --check    # exit 1 when the file would change
//
// The silver of an Unstable / Unsanctioned card on the 2015 frame (29 UST /
// UND scans, 2026-12-06):
//   • it covers the frame's BLACK BORDER — the black run from the card's edge
//     inward on the published m15 master (luma ≤ 12, the corner's see-through
//     pixels counted as border), and over a legendary card the crown band's
//     (m15crown) too, which rises 17 px into it — ERODED by KEYLINE_PX: the
//     prints keep a dark line about 4 px wide between the silver and the
//     frame (and round the crown), so the master's own black is left there;
//   • it never reaches the bottom: the card's bottom border stays black under
//     the collector line, and each side's silver ends on a curved "foot"
//     (FOOT_CURVE: from the card's edge at y ≈ 1586 to x ≈ 71 at y 1824, where
//     it meets the frame's own rounded shoulder).
// Masters: m15/g and m15crown/g from FRAMES_BUILD_DIR or .frames-cache (the
// manifest's bytes); every other m15 / m15artifact / m15land key must trace
// the same border (the run refuses one that doesn't).
// ---------------------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "lib/cards/silver-border-m15.ts");
const W = 1500;
const H = 2100;
/** The dark line kept between the silver and the frame (px). */
export const KEYLINE_PX = 4;
/** A border pixel: see-through (the corner) or this dark. */
const BLACK_LUMA = 12;
/** The bottom foot's edge on the LEFT side, [y, x] — measured on UST #2,
 *  #26, #102 and UND #17 at 1500 × 2100 (each side's edge, the two sides
 *  averaged; the right side is its mirror). Below FOOT_FLOOR_Y the whole
 *  border is the foot's. */
export const FOOT_CURVE = [
  [1584, 0], [1592, 2], [1600, 3], [1608, 3.5], [1616, 4.5], [1624, 5.5], [1632, 6.5], [1640, 7.5],
  [1648, 8.5], [1656, 9.5], [1664, 10.5], [1672, 12.5], [1680, 13.5], [1688, 16.5], [1696, 18.5],
  [1704, 20.5], [1712, 22.5], [1720, 24.5], [1728, 26.5], [1736, 29.5], [1744, 32.5], [1752, 34.5],
  [1760, 37.5], [1768, 41.5], [1776, 44.5], [1784, 48.5], [1792, 52.5], [1800, 57.5], [1808, 61],
  [1816, 65.5], [1824, 70.5], [1832, 80], [1840, 92], [1848, 108],
];
export const FOOT_FLOOR_Y = 1848;

const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const SRC = [process.env.FRAMES_BUILD_DIR, path.join(ROOT, ".frames-cache"), path.join(ROOT, ".frames-build")].find(
  (dir) => dir && fs.existsSync(path.join(dir, "m15", "g.png")),
);
if (!SRC) {
  console.error("no masters: set FRAMES_BUILD_DIR or run node scripts/frames-fetch.mjs");
  process.exit(2);
}

async function rgba(file, width = W, height = H) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height) throw new Error(`${file}: ${info.width}×${info.height}`);
  return data;
}

/** The OUTER black region: border pixels connected to the canvas edge. */
function outerBlack(data) {
  const black = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const a = data[i * 4 + 3];
    const l = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
    black[i] = a < 128 || l <= BLACK_LUMA ? 1 : 0;
  }
  const outer = new Uint8Array(W * H);
  const stack = [];
  const push = (x, y) => {
    const i = y * W + x;
    if (black[i] && !outer[i]) {
      outer[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < W; x++) {
    push(x, 0);
    push(x, H - 1);
  }
  for (let y = 0; y < H; y++) {
    push(0, y);
    push(W - 1, y);
  }
  while (stack.length) {
    const i = stack.pop();
    const x = i % W;
    const y = (i - x) / W;
    if (x > 0) push(x - 1, y);
    if (x < W - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < H - 1) push(x, y + 1);
  }
  return outer;
}

/** The foot's edge at row y on the left (x), by linear interpolation. */
function footX(y) {
  if (y < FOOT_CURVE[0][0]) return -1;
  for (let k = 1; k < FOOT_CURVE.length; k++) {
    const [y1, x1] = FOOT_CURVE[k];
    if (y <= y1) {
      const [y0, x0] = FOOT_CURVE[k - 1];
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
  }
  return W;
}

/** The silver: the outer border eroded by the keyline, the foot left out. */
function silverMask(outer) {
  const offsets = [];
  for (let dy = -KEYLINE_PX; dy <= KEYLINE_PX; dy++)
    for (let dx = -KEYLINE_PX; dx <= KEYLINE_PX; dx++) if (dx * dx + dy * dy <= KEYLINE_PX * KEYLINE_PX) offsets.push([dx, dy]);
  const silver = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    if (y >= FOOT_FLOOR_Y) break;
    const fx = footX(y);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!outer[i]) continue;
      // The foot (pixel centres on or past its edge, each side).
      if (fx >= 0 && (x + 0.5 <= fx || W - (x + 0.5) <= fx)) continue;
      let keep = true;
      for (const [dx, dy] of offsets) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        if (!outer[yy * W + xx]) {
          keep = false;
          break;
        }
      }
      if (keep) silver[i] = 1;
    }
  }
  return silver;
}

/** The region's outline as pixel-edge loops (silver on the left of each
 *  directed edge), chained into closed polygons. */
function outline(mask) {
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : mask[y * W + x]);
  const next = new Map();
  const key = (x, y) => y * (W + 1) + x;
  // A vertex where two silver pixels meet only at a corner has two edges out.
  const add = (x0, y0, x1, y1) => {
    const k = key(x0, y0);
    const list = next.get(k);
    if (list) list.push([x1, y1]);
    else next.set(k, [[x1, y1]]);
  };
  for (let y = 0; y <= H; y++) {
    for (let x = 0; x <= W; x++) {
      // Horizontal edge between (x,y-1) above and (x,y) below, from x to x+1.
      if (x < W) {
        const up = at(x, y - 1);
        const down = at(x, y);
        if (down && !up) add(x + 1, y, x, y); // silver below: walk right→left on top edge (silver on the left)
        if (up && !down) add(x, y, x + 1, y);
      }
      if (y < H) {
        const left = at(x - 1, y);
        const right = at(x, y);
        if (right && !left) add(x, y, x, y + 1);
        if (left && !right) add(x, y + 1, x, y);
      }
    }
  }
  const loops = [];
  while (next.size) {
    const [startKey] = next.keys();
    const start = [startKey % (W + 1), Math.floor(startKey / (W + 1))];
    const loop = [start];
    let cur = start;
    for (;;) {
      const k = key(cur[0], cur[1]);
      const list = next.get(k);
      if (!list) throw new Error("open outline");
      const n = list.shift();
      if (!list.length) next.delete(k);
      if (n[0] === start[0] && n[1] === start[1]) break;
      loop.push(n);
      cur = n;
    }
    loops.push(loop);
  }
  return loops;
}

/** Douglas–Peucker on a closed loop. */
function simplify(points, tolerance) {
  const dp = (pts) => {
    if (pts.length < 3) return pts;
    const [ax, ay] = pts[0];
    const [bx, by] = pts[pts.length - 1];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let worst = -1;
    let at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((by - ay) * pts[i][0] - (bx - ax) * pts[i][1] + bx * ay - by * ax) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst <= tolerance) return [pts[0], pts[pts.length - 1]];
    const left = dp(pts.slice(0, at + 1));
    const right = dp(pts.slice(at));
    return [...left.slice(0, -1), ...right];
  };
  // Split the loop at its two farthest-apart points so each half is an open chain.
  let far = 0;
  for (let i = 1; i < points.length; i++) if (Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]) > Math.hypot(points[far][0] - points[0][0], points[far][1] - points[0][1])) far = i;
  const a = dp(points.slice(0, far + 1));
  const b = dp([...points.slice(far), points[0]]);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

const pathOf = (loops) =>
  loops
    .map((loop) => "M" + simplify(loop, 1).map(([x, y], i) => `${i ? "L" : ""}${x} ${y}`).join("") + "Z")
    .join("");

const master = await rgba(path.join(SRC, "m15", "g.png"));
const plainOuter = outerBlack(master);

// Every other key of the three templates traces the same border (the black
// master's frame is dark itself: its border is judged where the frame isn't).
for (const [template, keys] of [["m15", ["w", "u", "r", "m"]], ["m15artifact", ["c", "w"]], ["m15land", ["c", "g"]]]) {
  for (const k of keys) {
    const file = path.join(SRC, template, `${k}.png`);
    if (!fs.existsSync(file)) continue;
    const other = outerBlack(await rgba(file));
    // The masters' anti-aliased edge pixel straddles the black threshold here
    // and there (a dark red edge pixel reads as border): never further than
    // that one pixel.
    let diff = 0;
    let worst = 0;
    for (let i = 0; i < W * H; i++) {
      if (other[i] === plainOuter[i] || Math.floor(i / W) >= FOOT_FLOOR_Y) continue;
      diff++;
      const x = i % W;
      const y = (i - x) / W;
      let near = 9;
      for (let d = 1; d < 9 && near === 9; d++) {
        for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H && other[yy * W + xx] !== other[i]) near = d;
        }
      }
      worst = Math.max(worst, near);
    }
    console.log(`${template}/${k}: ${diff} px of border differ from m15/g's, each within ${worst} px of its edge`);
    if (worst > 1) throw new Error(`${template}/${k}: its border differs from m15/g's by more than a pixel — look again`);
  }
}

// The crowned card: the crown band (rows 0–409) composited over the master.
const crown = await rgba(path.join(SRC, "m15crown", "g.png"), W, 410);
const crowned = Buffer.from(master);
for (let i = 0; i < W * 410; i++) {
  const a = crown[i * 4 + 3] / 255;
  for (let c = 0; c < 3; c++) crowned[i * 4 + c] = Math.round(crown[i * 4 + c] * a + crowned[i * 4 + c] * (1 - a));
  crowned[i * 4 + 3] = Math.max(crowned[i * 4 + 3], crown[i * 4 + 3]);
}
const crownedOuter = outerBlack(crowned);

const plain = pathOf(outline(silverMask(plainOuter)));
const withCrown = pathOf(outline(silverMask(crownedOuter)));

const text = `// ---------------------------------------------------------------------------
// GENERATED by scripts/build-silver-border-path.mjs — do not edit by hand.
// The silver border's shape on the M15 frame (TODO 4.78): the frame's black
// border on the published m15 master, eroded by ${KEYLINE_PX} px (the dark line the
// prints keep round the frame), with the bottom foot left out; the crowned
// path follows the m15crown band where it rises into the border. On the
// 1500 × 2100 canvas, fill-rule nonzero (lib/cards/silver-border.ts).
// ---------------------------------------------------------------------------

/** m15, m15artifact, m15land — no crown drawn. */
export const M15_SILVER_PATH =
  ${JSON.stringify(plain)};

/** …with the legendary crown drawn (the m15crown band's outline). */
export const M15_SILVER_CROWNED_PATH =
  ${JSON.stringify(withCrown)};
`;
const before = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
if (CHECK) {
  if (before !== text) {
    console.error(`${path.relative(ROOT, OUT)} is not what the masters trace — rerun node scripts/build-silver-border-path.mjs`);
    process.exit(1);
  }
  console.log("unchanged");
} else {
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${path.relative(ROOT, OUT)}: ${plain.length} + ${withCrown.length} characters`);
}
