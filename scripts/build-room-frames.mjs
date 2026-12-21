#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-room-frames.mjs — the Room frame's masters (TODO 4.27): PipGlyph's
// OWN derivation from the split masters already published in the frames
// bucket (Card Conjurer's landscape pack as scripts/import-cc-frames.mjs
// re-cut it). Neither Card Conjurer nor MSE has a Room frame; no scan is
// read by the build — every number is DATA in scripts/lib/room-2024.mjs
// (ROOM_RECIPE), measured on Duskmourn's plain Room printings.
//
//   room/<w u b r g m c>   from the published split/<key>
//
// What the run does (in this order; every opaque pixel but the bevels and
// the rim across the gutter is a published master's, moved — the bars' and
// the band's translucent faces are flat greys at an alpha, fitted on print;
// said so in provenance):
//   1. the two door bodies: split's halves, the left one moved 5 px right
//      (its soft edge column with it: the border black to 153 — layout v84),
//      the name-bar block 32 px up (the body's own outline kept), the box
//      block 4 px up;
//   2. one art window across both doors (cleared, the gutter under it);
//   3. one type bar across the card: split's type bars' outer ends with
//      their straight middle between, the rows re-cut onto print's; its
//      inside a translucent dark grey (the art runs under it on print), its
//      top bevel a light grey;
//   4. the reminder band under the bar: translucent, its left edge and its
//      bottom bevel grey, the coloured rim under it across both doors;
//   5. the box paper toned onto print.
//
//   node scripts/build-room-frames.mjs                    # → .frames-build/room
//   node scripts/build-room-frames.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only room --write
//
// The sources are local copies of the PUBLISHED masters, each sha256-checked
// against lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR,
// .frames-cache — scripts/frames-fetch.mjs — or .frames-build). The output
// is gitignored: a master derived from a bucket master never enters git.
// Provenance → lib/cards/frame-sources.json.
//
// The WebP sibling's ALPHA must equal the PNG's exactly (the browser preview
// reads the WebP, the bake the PNG): the run decodes every WebP it wrote and
// refuses a difference.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP } from "./lib/cc-frames.mjs";
import { BOX_PRINT, ROOM_HAIRLINE, ROOM_MEASURED, ROOM_RECIPE as R } from "./lib/room-2024.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const W = R.width;
const H = R.height;
const TEMPLATE = "room";
const ROOM_WEBP = { ...WEBP, alphaQuality: 100 };

const sourceDirs = [
  ...(flag("--masters") ? [path.resolve(flag("--masters"))] : []),
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.resolve(".frames-cache"),
  path.resolve(".frames-build"),
];

/** A published master's local copy, at the manifest's sha256. */
function published(rel) {
  const want = MANIFEST[`${rel}.png`]?.sha256;
  if (!want) throw new Error(`${rel}.png is not in lib/frames/frame-manifest.json`);
  for (const dir of sourceDirs) {
    const file = path.join(dir, `${rel}.png`);
    if (!fs.existsSync(file)) continue;
    if (createHash("sha256").update(fs.readFileSync(file)).digest("hex") === want) return { file, sha: want };
  }
  throw new Error(`no copy of ${rel}.png at the manifest's sha256 (${want.slice(0, 12)}) under ${sourceDirs.join(", ")} — node scripts/frames-fetch.mjs`);
}

async function raw(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${file}: ${info.width}×${info.height}, expected ${W}×${H}`);
  return data;
}

const clamp8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
const at = (x, y) => (y * W + x) * 4;
const luma = (px, o) => 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];

/** A row-indexed table with odd (or missing) rows interpolated. */
function rowTable(points) {
  const rows = Object.keys(points).map(Number).sort((a, b) => a - b);
  return (y) => {
    if (y <= rows[0]) return points[rows[0]];
    if (y >= rows[rows.length - 1]) return points[rows[rows.length - 1]];
    let i = 0;
    while (rows[i + 1] < y) i++;
    const [a, b] = [rows[i], rows[i + 1]];
    const t = (y - a) / (b - a);
    return points[a].map((v, k) => v + (points[b][k] - v) * t);
  };
}

/** The type bar's knots: out row → split row, linear between them. */
function knotRow(y) {
  const k = R.typeBar.rows;
  if (y <= k[0][0]) return y - k[0][0] + k[0][1];
  for (let i = 0; i + 1 < k.length; i++) {
    const [a, sa] = k[i];
    const [b, sb] = k[i + 1];
    if (y <= b) return sa + ((y - a) * (sb - sa)) / (b - a);
  }
  return y + R.typeBar.afterDy;
}

/** The split row a body pixel (x, y) reads — the base map (fractional rows
 *  interpolate). */
function sourceRow(y) {
  const { bodyTop, topDy } = R.top;
  if (y < bodyTop) return y;
  if (y < R.artZone.from) return y + topDy;
  if (y <= R.artZone.to) return y + topDy * (1 - (y - R.artZone.from) / (R.artZone.to - R.artZone.from));
  if (y < R.typeBar.afterRow) return knotRow(y);
  return y + R.typeBar.afterDy;
}

/** The split column a pixel of column x reads. */
const sourceCol = (x) => (x < R.halves.seamX ? x - R.halves.leftDx : x - R.halves.rightDx);

/** RGBA of the split master at column sx, (fractional) row sy. */
function sample(src, sx, sy) {
  const x = Math.max(0, Math.min(W - 1, sx));
  const y0 = Math.max(0, Math.min(H - 1, Math.floor(sy)));
  const y1 = Math.min(H - 1, y0 + 1);
  const t = sy - Math.floor(sy);
  const a = at(x, y0);
  const b = at(x, y1);
  if (t === 0) return [src[a], src[a + 1], src[a + 2], src[a + 3]];
  return [0, 1, 2, 3].map((c) => src[a + c] * (1 - t) + src[b + c] * t);
}

/** The body outline's coverage at (sx, y) in the UNMOVED split geometry (the
 *  white master: its field is never black): 0 on the black border, the
 *  ratio to the pixel inward on an anti-aliased edge pixel, else 1. */
function coverage(geo, sx, y) {
  const o = at(sx, y);
  const isBlack = (p) => geo[p] === 0 && geo[p + 1] === 0 && geo[p + 2] === 0;
  if (isBlack(o)) return 0;
  const dirs = [
    [0, -1],
    [-1, 0],
    [1, 0],
  ];
  for (const [dx, dy] of dirs) {
    const nx = sx + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= W || ny < 0) continue;
    if (!isBlack(at(nx, ny))) continue;
    const ix = Math.max(0, Math.min(W - 1, sx - 2 * dx));
    const iy = Math.max(0, Math.min(H - 1, y - 2 * dy));
    const ref = luma(geo, at(ix, iy));
    return ref > 0 ? Math.min(1, luma(geo, o) / ref) : 1;
  }
  return 1;
}

/** Composite an overlay (grey at alpha) over nothing: the master's pixel. */
const greyAt = (alpha, grey) => [grey, grey, grey, alpha * 255];

/** Composite RGBA `top` over RGBA `under` (straight alpha, 0–255). */
function over(top, under) {
  const ta = top[3] / 255;
  const ua = under[3] / 255;
  const a = ta + ua * (1 - ta);
  if (a === 0) return [0, 0, 0, 0];
  return [0, 1, 2].map((c) => (top[c] * ta + under[c] * ua * (1 - ta)) / a).concat(a * 255);
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** One key's master. */
async function build(key, geo) {
  const src = published(`split/${key}`);
  const px = await raw(src.file);
  const out = Buffer.alloc(W * H * 4);
  const put = (x, y, rgba) => {
    const o = at(x, y);
    for (let c = 0; c < 4; c++) out[o + c] = clamp8(rgba[c]);
  };
  const get = (x, y) => {
    const o = at(x, y);
    return [out[o], out[o + 1], out[o + 2], out[o + 3]];
  };

  // 1. The base: each body pixel from its split pixel.
  const { bodyTop, edgeRows } = R.top;
  const { ends, insideRows, outlineLuma } = R.typeBar;
  const B = R.boxes;
  const inBoxCols = (x) => B.cols.some(([a, b]) => x >= a && x <= b);
  const inGutterCols = (x) => x >= B.gutterCols[0] && x <= B.gutterCols[1];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sx = sourceCol(x);
      let rgba;
      const O = R.outerBorder;
      if (x < O.left || x >= O.right || y < O.top || y >= O.bottom) {
        // The card's own black border and its cut corners: split's, unmoved.
        rgba = sample(px, x, y);
      } else if (y >= R.typeBar.rows[0][0] && y < R.typeBar.afterRow && x >= ends.left && x < ends.right) {
        // The type bar's straight middle, one column of split's left bar.
        rgba = sample(px, ends.middleSrcX, knotRow(y));
      } else if (y >= B.from && inBoxCols(x)) {
        // The boxes' block: split's box top, crossfaded into split's boxes.
        const upper = sample(px, sx, y + B.topDy);
        const lower = sample(px, sx, y + B.dy);
        const [b0, b1] = B.blendRows;
        const t = y < b0 ? 0 : y >= b1 ? 1 : (y - b0) / (b1 - b0);
        rgba = upper.map((v, c) => v * (1 - t) + lower[c] * t);
      } else if (y >= B.rimRows[0] && y <= B.rimRows[1] && inGutterCols(x)) {
        // The rim under the band, across the gutter.
        rgba = sample(px, B.rimSrcX, y + B.topDy);
      } else {
        rgba = sample(px, sx, sourceRow(y));
        if (y >= bodyTop && y < bodyTop + edgeRows) {
          // The body's own outline (its top edge and rounded corners) where
          // the name-bar block moved up under it.
          const cov = coverage(geo, sx, y);
          rgba = [rgba[0] * cov, rgba[1] * cov, rgba[2] * cov, 255];
        }
      }
      put(x, y, rgba);
    }
  }

  // 2. The art window, cleared across both doors.
  const Wn = R.window;
  for (let y = Wn.y0; y < Wn.y1; y++) for (let x = Wn.x0; x < Wn.x1; x++) put(x, y, [0, 0, 0, 0]);

  // 3. The type bar's inside: a translucent grey per row (the art under it).
  const barRow = rowTable(R.typeBar.overlay);
  const insideSpans = [];
  for (let y = insideRows[0]; y <= insideRows[1]; y++) {
    let left = ends.left;
    while (left > 0 && luma(out, at(left - 1, y)) >= outlineLuma) left--;
    let right = ends.right - 1;
    while (right < W - 1 && luma(out, at(right + 1, y)) >= outlineLuma) right++;
    insideSpans.push([y, left, right]);
    const [alpha, grey] = barRow(y);
    for (let x = left; x <= right; x++) put(x, y, greyAt(alpha, grey));
  }
  // …and the light bevel round its right end.
  const RB = R.typeBar.rightBevel;
  for (const [y, , right] of insideSpans) {
    if (y >= RB.fadeRow) continue;
    const fade = 1 - (y - insideRows[0]) / (RB.fadeRow - insideRows[0]);
    for (let x = right - RB.widthPx + 1; x <= right; x++) put(x, y, over(greyAt(RB.alpha * fade, RB.grey), get(x, y)));
  }

  // 4. The reminder band.
  const N = R.band;
  const bandTop = rowTable(N.topRows);
  const bandBottom = rowTable(N.bottomRows);
  const bottomFirst = Math.min(...Object.keys(N.bottomRows).map(Number));
  const bottomLast = Math.max(...Object.keys(N.bottomRows).map(Number));
  const topFirst = Math.min(...Object.keys(N.topRows).map(Number));
  for (let y = topFirst; y <= bottomLast; y++) {
    const rimLeft = get(N.x0 - 1, y);
    const rimRight = get(N.x1 + 1, y);
    for (let x = N.x0; x <= N.x1; x++) {
      let rgba;
      if (y >= bottomFirst) rgba = [...bandBottom(y), 255];
      else if (y < N.body.rows[0]) rgba = greyAt(...bandTop(y));
      else if (x >= N.leftEdge.x0 && x <= N.leftEdge.x1) rgba = [...N.leftEdge.rgb, 255];
      else if (x >= N.rightShadow.x0 && x <= N.rightShadow.x1) rgba = greyAt(N.rightShadow.alpha, N.rightShadow.grey);
      else rgba = greyAt(N.body.alpha, N.body.grey);
      put(x, y, rgba);
    }
    // Its anti-aliased sides: half the rim, half the band's edge.
    const edgeL = get(N.x0 + 1, y);
    put(N.x0, y, [0, 1, 2, 3].map((c) => (rimLeft[c] + edgeL[c]) / 2));
    const edgeR = get(N.x1 - 1, y);
    put(N.x1, y, [0, 1, 2, 3].map((c) => (rimRight[c] + edgeR[c]) / 2));
  }

  // The left border: black from the card's edge to ROOM_HAIRLINE.blackTo on
  // every row (its cut corners' alpha aside) — never split's soft column
  // left behind (layout v84: the light hairline on x 149 no print has).
  for (let y = 0; y < H; y++)
    for (let x = 0; x <= ROOM_HAIRLINE.blackTo; x++) {
      const o = at(x, y);
      if (out[o] || out[o + 1] || out[o + 2]) throw new Error(`room/${key}: ${x},${y} in the left border is not black (${out[o]},${out[o + 1]},${out[o + 2]})`);
    }

  // 5. The box paper toned onto print.
  let gain = [1, 1, 1];
  if (BOX_PRINT[key]) {
    const ch = [[], [], []];
    for (let y = B.sample.rows[0]; y <= B.sample.rows[1]; y++)
      for (let x = B.sample.cols[0]; x <= B.sample.cols[1]; x++) {
        const o = at(x, y);
        for (let c = 0; c < 3; c++) ch[c].push(out[o + c]);
      }
    const own = ch.map(median);
    gain = BOX_PRINT[key].map((v, c) => v / own[c]);
    for (const [x0, x1] of B.paper.cols)
      for (let y = B.paper.rows[0]; y <= B.paper.rows[1]; y++)
        for (let x = x0; x <= x1; x++) {
          const o = at(x, y);
          for (let c = 0; c < 3; c++) out[o + c] = clamp8(out[o + c] * gain[c]);
        }
  }
  return { out, src, gain };
}

async function write(rel, out) {
  const png = path.join(outDir, TEMPLATE, `${rel}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(ROOM_WEBP).toFile(webp);
  const { data: back, info } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${webp}: ${info.width}×${info.height}, expected ${W}×${H}`);
  for (let i = 0; i < W * H; i++) {
    if (back[i * 4 + 3] !== out[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % W},${Math.floor(i / W)} (${back[i * 4 + 3]} ≠ ${out[i * 4 + 3]})`);
  }
  return png;
}

const geo = await raw(published("split/w").file);
const colors = {};
const sourceFiles = new Set();
for (const key of R.keys) {
  const built = await build(key, geo);
  sourceFiles.add(`split/${key}.png`);
  colors[key] = [
    `split/${key}.png (published, sha256 ${built.src.sha.slice(0, 12)})`,
    BOX_PRINT[key]
      ? `box paper gain ${built.gain.map((g) => g.toFixed(3)).join("/")} (print ${BOX_PRINT[key].join("/")})`
      : "box paper the pack's (no Room prints this colour)",
  ];
  if (dryRun) {
    console.log(`${TEMPLATE}/${key}: built (dry run)`);
    continue;
  }
  const png = await write(key, built.out);
  console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal)`);
}
if (!dryRun) {
  const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
  provenance[TEMPLATE] = {
    source: "pipglyph",
    converter: "scripts/build-room-frames.mjs",
    derivedFrom: 'the published split/<key> masters (Card Conjurer\'s landscape pack as the importer re-cut it: see "split")',
    output: `${W}x${H} (landscape), one art window across both doors, webp q${WEBP.quality} with the PNG's alpha exactly`,
    recipe: {
      halves: `x < ${R.halves.seamX}: split's left half moved ${R.halves.leftDx} px right; the rest its right half (the seam in the black gutter)`,
      border: `outside ${R.outerBorder.left}..${R.outerBorder.right - 1} × ${R.outerBorder.top}..${R.outerBorder.bottom - 1}: split's own border and cut corners, unmoved; black to column ${ROOM_HAIRLINE.blackTo} on every row (layout v84: split's soft column ${ROOM_HAIRLINE.x}, the left body's edge, moves with the body — read unmoved, it was a light hairline down x ${ROOM_HAIRLINE.x}, rows ${ROOM_HAIRLINE.rows.join("..")}, that no print has)`,
      top: `rows ${R.top.bodyTop}..${R.artZone.from - 1}: split's rows ${R.top.topDy} lower (the name-bar block up onto print), the body's outline unmoved`,
      window: `cleared: ${R.window.x0}..${R.window.x1 - 1} × ${R.window.y0}..${R.window.y1 - 1}`,
      typeBar: `split's two type bars' outer ends (left of ${R.typeBar.ends.left}, right of ${R.typeBar.ends.right - 1}) with split's column ${R.typeBar.ends.middleSrcX} between them, rows re-cut onto print's; inside rows ${R.typeBar.insideRows.join("..")} a flat grey at a per-row alpha (fitted on print), a light bevel at the right end`,
      band: `${R.band.x0}..${R.band.x1} × ${Object.keys(R.band.topRows)[0]}..${Object.keys(R.band.bottomRows).slice(-1)[0]}: translucent grey (alpha ${R.band.body.alpha}, grey ${R.band.body.grey}), an opaque grey left edge and bottom bevel`,
      boxes: `from row ${R.boxes.from}: split's box top ${-R.boxes.topDy} rows higher crossfaded (rows ${R.boxes.blendRows.join("..")}) into split's boxes ${R.boxes.dy} rows lower; the rim across the gutter from column ${R.boxes.rimSrcX}; the paper toned by a per-channel gain onto print`,
    },
    colors,
    sourceFiles: [...sourceFiles].sort(),
    notes: [
      "PipGlyph's own derivation (TODO 4.27): Duskmourn's Room cards (DSK, PDSK, DSC, PLST) print two doors — each a name bar with its cost and a text box — under ONE picture, with ONE type bar and a reminder band across the card. Neither Card Conjurer nor MSE has the frame; the published split masters hold every piece but the band.",
      `The numbers are scripts/lib/room-2024.mjs (measured ${ROOM_MEASURED}); no scan is read by the build.`,
      "Drawn, not moved: the translucent faces of the type bar and the reminder band (flat greys at an alpha, fitted on print's transfer of the art under them), the band's grey left edge and bottom bevel (print's medians), the bevel round the bar's right end, and the rim's run across the gutter (split's own rim column, repeated).",
      "Gold and colourless print no Room: their masters are the split pack's, built the same way.",
    ],
  };
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
