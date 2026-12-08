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
// manifest's bytes) trace it; the run then judges the RASTERISED paths over
// every master they are drawn on — the 61 of m15 / m15artifact / m15land,
// plain and under their own crown band (all 19 keys) — and refuses to write
// (or --check fails) when one touches a frame, covers the dark line, leaves
// border black uncovered (out to the card's very edge) or silvers the foot.
// The outline's corners on the canvas edge are PINNED through the
// simplification (#883's check, H1: an unpinned outline cut the left edge
// into a dark sliver).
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

/** Douglas–Peucker on an open chain (its two ends kept). */
function dp(pts, tolerance) {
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
  const left = dp(pts.slice(0, at + 1), tolerance);
  const right = dp(pts.slice(at), tolerance);
  return [...left.slice(0, -1), ...right];
}

/** A vertex on the canvas's edge (x = 0, x = W, y = 0 or y = H). */
const onCanvasEdge = ([x, y]) => x === 0 || x === W || y === 0 || y === H;

/** Douglas–Peucker on a closed loop, PINNED to the canvas: every corner of
 *  the outline that lies on the canvas's edge (the card's corners, and where
 *  the silver leaves the side for the foot) is kept, and the loop is
 *  simplified between them — so a run along x = 0 stays ON x = 0 (#883's
 *  check, H1: an unpinned loop started at (1, 0) and cut the left edge to a
 *  slant from (1, 0) to (0, 1586), a dark sliver down the left side). */
function simplify(points, tolerance) {
  const n = points.length;
  const turns = (i) => {
    const [px, py] = points[(i - 1 + n) % n];
    const [x, y] = points[i];
    const [nx, ny] = points[(i + 1) % n];
    return (x - px) * (ny - y) - (y - py) * (nx - x) !== 0;
  };
  const pins = [];
  for (let i = 0; i < n; i++) if (onCanvasEdge(points[i]) && turns(i)) pins.push(i);
  if (pins.length >= 2) {
    const out = [];
    for (let k = 0; k < pins.length; k++) {
      const chain = [];
      for (let i = pins[k]; ; i = (i + 1) % n) {
        chain.push(points[i]);
        if (i === pins[(k + 1) % pins.length]) break;
      }
      out.push(...dp(chain, tolerance).slice(0, -1));
    }
    return out;
  }
  // A loop that never meets the canvas (the frame-side outline): split it at
  // its two farthest-apart points so each half is an open chain.
  let far = 0;
  for (let i = 1; i < n; i++) if (Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]) > Math.hypot(points[far][0] - points[0][0], points[far][1] - points[0][1])) far = i;
  const a = dp(points.slice(0, far + 1), tolerance);
  const b = dp([...points.slice(far), points[0]], tolerance);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/** The loops as SVG path data; a loop the simplification leaves with fewer
 *  than three points (a lone silver pixel meeting another at a corner, by
 *  the foot's tip) has no area and is dropped. */
const pathOf = (loops) =>
  loops
    .map((loop) => simplify(loop, 1))
    .filter((points) => points.length >= 3)
    .map((points) => "M" + points.map(([x, y], i) => `${i ? "L" : ""}${x} ${y}`).join("") + "Z")
    .join("");

const master = await rgba(path.join(SRC, "m15", "g.png"));
const plainOuter = outerBlack(master);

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

// ---------------------------------------------------------------------------
// The paths against EVERY master they are drawn over (#883's check, L1): the
// 61 masters of m15 / m15artifact / m15land (colours, pairs and the hybrid
// "-h" dresses), plain, and each under its own crown band (the key the
// profiles' crown overlay reads: the master's colour key, c → a on the
// artifact frame and c → l on the land frame, a hybrid dress its pair's) —
// every one of the 19 m15crown keys. The path is RASTERISED (what the SVG
// draws, anti-aliasing and all) and judged against each master's own
// border, intersected with m15/g's (the black master's frame and the
// see-through master's window are dark or clear too, and a flood from the
// card's edge would reach them):
//   • the silver never touches a pixel of the master's frame (α ≤ 0.02);
//   • it keeps the dark line: nothing within 3 px of the frame is half
//     silver (the line is KEYLINE_PX wide; the simplification may move an
//     edge by a pixel);
//   • the border 6 px or more from the frame is silver (α ≥ 0.5) — every
//     column out to the card's edge (x = 0 and x = W - 1, the top row: H1),
//     but the foot and a pixel and a half beside its edge;
//   • the foot stays black (α ≤ 0.5 a pixel and a half inside its edge).
// The run refuses to write (and --check fails) on any one of them.
// ---------------------------------------------------------------------------

async function raster(d) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><path fill="#fff" d="${d}"/></svg>`;
  const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const a = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = data[i * 4 + 3] / 255;
  return a;
}

/** Distance (px, a 3-4 chamfer: within ~8 % of Euclidean) from every pixel
 *  to the nearest pixel where `source` is set. */
function chamfer(source) {
  const BIG = 1 << 20;
  const d = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = source[i] ? 0 : BIG;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + 3);
      if (y > 0) {
        v = Math.min(v, d[i - W] + 3);
        if (x > 0) v = Math.min(v, d[i - W - 1] + 4);
        if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4);
      }
      d[i] = v;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = d[i];
      if (x < W - 1) v = Math.min(v, d[i + 1] + 3);
      if (y < H - 1) {
        v = Math.min(v, d[i + W] + 3);
        if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4);
        if (x > 0) v = Math.min(v, d[i + W - 1] + 4);
      }
      d[i] = v;
    }
  const out = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = d[i] / 3;
  return out;
}

/** The crown band composited over a master (rows 0–409), as the renderers
 *  stack it. */
function withCrownBand(base, band) {
  const out = Buffer.from(base);
  for (let i = 0; i < W * 410; i++) {
    const a = band[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(band[i * 4 + c] * a + out[i * 4 + c] * (1 - a));
    out[i * 4 + 3] = Math.max(out[i * 4 + 3], band[i * 4 + 3]);
  }
  return out;
}

/** The faults of one rasterised path over one master (`reference`: m15/g's
 *  outer border, plain or under the same crown key). */
function faultsOf(alpha, masterOuter, reference) {
  const border = new Uint8Array(W * H);
  const frame = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    border[i] = masterOuter[i] && reference[i] ? 1 : 0;
    frame[i] = border[i] ? 0 : 1;
  }
  const dist = chamfer(frame);
  const faults = { frameTouched: 0, keylineCovered: 0, borderUncovered: 0, footSilver: 0, worst: [] };
  const note = (kind, x, y, a) => {
    faults[kind]++;
    if (faults.worst.length < 6) faults.worst.push(`${kind}@${x},${y}:${a.toFixed(2)}`);
  };
  for (let y = 0; y < H; y++) {
    const fx = footX(y);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const a = alpha[i];
      // The foot and a pixel and a half beside its edge (the simplified
      // outline may cut the curve by a pixel): neither asked to be silver.
      const nearFoot = y >= FOOT_FLOOR_Y - 2 || (fx >= 0 && (x + 0.5 <= fx + 1.5 || W - (x + 0.5) <= fx + 1.5));
      const deepInFoot = y >= FOOT_FLOOR_Y + 2 || (fx >= 0 && (x + 0.5 <= fx - 1.5 || W - (x + 0.5) <= fx - 1.5));
      if (!masterOuter[i]) {
        if (a > 0.02) note("frameTouched", x, y, a);
        continue;
      }
      if (deepInFoot) {
        if (a > 0.5) note("footSilver", x, y, a);
        continue;
      }
      if (!border[i]) continue;
      if (dist[i] <= 3 && a > 0.5) note("keylineCovered", x, y, a);
      else if (dist[i] >= KEYLINE_PX + 2 && !nearFoot && a < 0.5) note("borderUncovered", x, y, a);
    }
  }
  return faults;
}

const MASTER_TEMPLATES = { m15: {}, m15artifact: { c: "a" }, m15land: { c: "l" } };
const crownKeyOf = (template, file) => {
  const key = file.replace(/\.png$/, "").replace(/-h$/, "");
  return MASTER_TEMPLATES[template][key] ?? key;
};
const plainAlpha = await raster(plain);
const crownedAlpha = await raster(withCrown);
const crownBands = new Map();
const referenceUnder = new Map();
let failed = 0;
let judged = 0;
const usedCrownKeys = new Set();
for (const template of Object.keys(MASTER_TEMPLATES)) {
  const files = fs.readdirSync(path.join(SRC, template)).filter((f) => /^[a-z]+(-h)?\.png$/.test(f)).sort();
  for (const file of files) {
    const data = await rgba(path.join(SRC, template, file));
    const crownKey = crownKeyOf(template, file);
    if (!crownBands.has(crownKey)) {
      const bandFile = path.join(SRC, "m15crown", `${crownKey}.png`);
      if (!fs.existsSync(bandFile)) throw new Error(`m15crown/${crownKey}.png: no band for ${template}/${file}`);
      crownBands.set(crownKey, await rgba(bandFile, W, 410));
      referenceUnder.set(crownKey, outerBlack(withCrownBand(master, crownBands.get(crownKey))));
    }
    usedCrownKeys.add(crownKey);
    for (const [label, alpha, image, reference] of [
      ["plain", plainAlpha, data, plainOuter],
      [`crown/${crownKey}`, crownedAlpha, withCrownBand(data, crownBands.get(crownKey)), referenceUnder.get(crownKey)],
    ]) {
      const f = faultsOf(alpha, outerBlack(image), reference);
      judged++;
      const bad = f.frameTouched + f.keylineCovered + f.borderUncovered + f.footSilver;
      if (bad) {
        failed++;
        console.error(`${template}/${file} ${label}: ${f.frameTouched} frame, ${f.keylineCovered} keyline, ${f.borderUncovered} uncovered, ${f.footSilver} foot — ${f.worst.join(" ")}`);
      }
    }
  }
}
const allCrownKeys = fs.readdirSync(path.join(SRC, "m15crown")).filter((f) => /^[a-z]+\.png$/.test(f)).map((f) => f.replace(/\.png$/, ""));
const unjudged = allCrownKeys.filter((k) => !usedCrownKeys.has(k));
console.log(`${judged} master × path pairs judged (${usedCrownKeys.size} crown keys)${unjudged.length ? `; crown keys no master reads: ${unjudged.join(" ")}` : ""}`);
if (failed) {
  console.error(`${failed} pair(s) fail — the path is not written`);
  process.exit(1);
}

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
