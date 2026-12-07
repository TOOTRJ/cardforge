#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-future-frames.mjs — the futureshifted frame's follow-ups that no
// source draws (TODO 4.15b / 4.15c): PipGlyph's OWN derivation from masters
// already published in the frames bucket. No scan is read by the build —
// every number is DATA in scripts/lib/future-2007.mjs (FUTURE_LAND_RECIPE,
// FUTURE_TEXTLESS_RECIPE), read off the printings once.
//
//   futureland/<w u b r g>    (`--only lands`) the land body in ONE colour
//                             (FUT #174 Dryad Arbor): the published
//                             future/<key> with the published plain land's
//                             stone and text box
//   futureland/<pair>         (`--only lands`) the ten two-colour lands (FUT
//                             #175–179 print the allied five): the plain land
//                             with the rim of future/<first> → future/<second>
//                             and its box toned into the two colours, left to
//                             right across one ramp
//   futureland/pt/<w u b r g> the colour's plate: future/pt/<key> as published
//   futuretextless/<key>      (`--only textless`) the full-art textless body
//                             (FUT #19 #49 #88 #114 #148): the published
//                             future/<key> (future/a for c) grown down 546 px,
//                             no text box
//   futurereprint/<pair>      (`--only reprint-pairs`, TODO 4.15d) the 2024
//                             drawing's two-colour card: the published gold
//                             futurereprint/m with its rim in the pair's
//                             colours (MB2 #137, #250–#253)
//   futurereprint/<pair>-h    the 2024 hybrid split (MB2 #136): the two colour
//                             masters left to right, the land's tan bars
//   futurereprint/pt/<key>    (`--only reprint-plates`) the 2024 plates: the
//                             published future/pt/<key> (future/pt/a for c)
//                             toned onto the 2024 prints' plates
//
//   node scripts/build-future-frames.mjs                 # → .frames-build
//   node scripts/build-future-frames.mjs --out <dir> [--masters <dir>] [--only lands|textless|reprint-pairs] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only futureland,futuretextless --write
//
// The sources are local copies of the PUBLISHED masters, each sha256-checked
// against lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR,
// .frames-cache — scripts/frames-fetch.mjs — or .frames-build): run it after
// the importer's `future` masters are published (it reads `future/a`). The
// output is gitignored: a master derived from a bucket master never enters
// git. Provenance → lib/cards/frame-sources.json (records "futurelandcolours",
// "futuretextless", "futurereprintpairs" and "futurereprintplates"). The reprint pairs read the
// published `futurereprint` / `futurelandreprint` masters (TODO 4.15d) and
// the rim selection scripts/lib/future-2024-rim.json (data).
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
import {
  FUTURE_LAND_RECIPE as LAND,
  FUTURE_TEXTLESS_RECIPE as TL,
  FUTURE_TEXTLESS_GROWTH_PX,
  FUTURE_TEXTLESS_SOURCE,
  futureLandBoxRegion,
  futureRegions,
  futureTypeBarRegion,
} from "./lib/future-2007.mjs";
import {
  FUTURE_PLATE_TONES_2024,
  FUTURE_REPRINT_HYBRID_PLATE_TONE,
  FUTURE_REPRINT_MASTER_OF,
  FUTURE_REPRINT_PAIR_RECIPE as RP,
  futureRimFirstWeight,
  smoothstep,
  tonedChannel,
} from "./lib/future-2024.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const PARTS = ["lands", "textless", "reprint-pairs", "reprint-plates"];
const parts = new Set(flag("--only")?.split(",").filter(Boolean) ?? PARTS);
for (const part of parts) if (!PARTS.includes(part)) throw new Error(`--only ${part}: known ${PARTS.join(", ")}`);
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const W = 1500;
const H = 2100;
const N = W * H;
const FUTURE_WEBP = { ...WEBP, alphaQuality: 100 };

const sourceDirs = [
  ...(flag("--masters") ? [path.resolve(flag("--masters"))] : []),
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.resolve(".frames-cache"),
  path.resolve(".frames-build"),
];

/** A published file's local copy, at the manifest's sha256. */
function published(rel, ext = "png") {
  const want = MANIFEST[`${rel}.${ext}`]?.sha256;
  if (!want) throw new Error(`${rel}.${ext} is not in lib/frames/frame-manifest.json`);
  for (const dir of sourceDirs) {
    const file = path.join(dir, `${rel}.${ext}`);
    if (!fs.existsSync(file)) continue;
    if (createHash("sha256").update(fs.readFileSync(file)).digest("hex") === want) return { file, sha: want };
  }
  throw new Error(`no copy of ${rel}.${ext} at the manifest's sha256 (${want.slice(0, 12)}) under ${sourceDirs.join(", ")} — node scripts/frames-fetch.mjs`);
}

/** A published file's PNG and its WebP sibling copied byte for byte to
 *  <out>/<folder>/<rel>.png / .webp (the same objects' bytes: nothing
 *  re-encoded). The WebP is the PNG's sibling as published, so its alpha is
 *  the PNG's (checked at publish). */
function copyPublished(srcRel, folder, rel) {
  const out = [];
  for (const ext of ["png", "webp"]) {
    const src = published(srcRel, ext);
    const dst = path.join(outDir, folder, `${rel}.${ext}`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src.file, dst);
    out.push(dst);
  }
  return out;
}

async function raw(file, w = W, h = H) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== w || info.height !== h) throw new Error(`${file}: ${info.width}×${info.height}, expected ${w}×${h}`);
  return data;
}

/** A P/T plate's FACE: every pixel inside its opaque rim — flooded
 *  (4-connected) from the plate's centre through alpha < 250. Throws if the
 *  flood reaches the plate's edge (an open rim). */
function floodPlateFace(rgba, w, h) {
  const face = new Uint8Array(w * h);
  const start = Math.floor(h / 2) * w + Math.floor(w / 2);
  if (rgba[start * 4 + 3] >= 250) throw new Error("plate: its centre is not its face");
  const queue = [start];
  face[start] = 1;
  while (queue.length > 0) {
    const p = queue.pop();
    const x = p % w;
    const y = (p - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) throw new Error("plate: the face flood reached the edge (an open rim)");
    for (const q of [p - 1, p + 1, p - w, p + w]) {
      if (!face[q] && rgba[q * 4 + 3] < 250) {
        face[q] = 1;
        queue.push(q);
      }
    }
  }
  return face;
}

/** Any published image's raw RGBA and its own size (the plates are 129 × 81). */
async function rawAny(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

async function write(folder, rel, out, w = W, h = H) {
  const png = path.join(outDir, folder, `${rel}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(out, { raw: { width: w, height: h, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(FUTURE_WEBP).toFile(webp);
  const { data: back, info } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== w || info.height !== h) throw new Error(`${webp}: ${info.width}×${info.height}, expected ${w}×${h}`);
  for (let i = 0; i < w * h; i++) {
    if (back[i * 4 + 3] !== out[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % w},${Math.floor(i / w)} (${back[i * 4 + 3]} ≠ ${out[i * 4 + 3]})`);
  }
  return png;
}

function writeProvenance(record, entry) {
  const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
  provenance[record] = entry;
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE} (${record})`);
}

// ---- pixel helpers ----------------------------------------------------------------

const luma = (buf, p) => 0.2126 * buf[p * 4] + 0.7152 * buf[p * 4 + 1] + 0.0722 * buf[p * 4 + 2];

/** The mean of a plane over a (2r+1)² box, edge-clamped (an integral image). */
function boxMean(plane, r) {
  const S = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += plane[y * W + x];
      S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(W, x + r + 1);
      const s = S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
      out[y * W + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

const dilate = (mask, r) => boxMean(mask, r).map((v) => (v > 1e-6 ? 1 : 0));
const erode = (mask, r) => boxMean(mask, r).map((v) => (v > 1 - 1e-6 ? 1 : 0));

/** A separable Gaussian of a plane. */
function gaussian(plane, sigma) {
  const r = Math.ceil(sigma * 3);
  const k = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k.push(v);
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(N);
  const out = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += plane[y * W + Math.min(W - 1, Math.max(0, x + i))] * k[i + r];
      tmp[y * W + x] = s;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += tmp[Math.min(H - 1, Math.max(0, y + i)) * W + x] * k[i + r];
      out[y * W + x] = s;
    }
  return out;
}

/** The 3 × 3-blurred luma's gradient magnitude (central differences). */
function gradientOf(buf) {
  const l = new Float32Array(N);
  for (let p = 0; p < N; p++) l[p] = luma(buf, p);
  const b = boxMean(l, 1);
  const g = new Float32Array(N);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      g[p] = Math.hypot((b[p + 1] - b[p - 1]) / 2, (b[p + W] - b[p - W]) / 2);
    }
  return g;
}

/** Flood fill of `free` from `seeds` (4-connected). */
function flood(free, seeds) {
  const out = new Uint8Array(N);
  const stack = [];
  for (const [x, y] of seeds) {
    const p = y * W + x;
    if (!free[p]) throw new Error(`a stone seed (${x}, ${y}) sits on a line or the border`);
    out[p] = 1;
    stack.push(p);
  }
  while (stack.length) {
    const p = stack.pop();
    const x = p % W;
    for (const [q, ok] of [
      [p - 1, x > 0],
      [p + 1, x < W - 1],
      [p - W, p >= W],
      [p + W, p < N - W],
    ]) {
      if (ok && free[q] && !out[q]) {
        out[q] = 1;
        stack.push(q);
      }
    }
  }
  return out;
}

const premul = (buf) => {
  const out = new Float32Array(N * 4);
  for (let p = 0; p < N; p++) {
    const a = buf[p * 4 + 3] / 255;
    out[p * 4] = buf[p * 4] * a;
    out[p * 4 + 1] = buf[p * 4 + 1] * a;
    out[p * 4 + 2] = buf[p * 4 + 2] * a;
    out[p * 4 + 3] = buf[p * 4 + 3];
  }
  return out;
};

const unpremul = (pm) => {
  const out = Buffer.alloc(N * 4);
  for (let p = 0; p < N; p++) {
    const a = pm[p * 4 + 3];
    out[p * 4 + 3] = Math.max(0, Math.min(255, Math.round(a)));
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) out[p * 4 + c] = Math.max(0, Math.min(255, Math.round((pm[p * 4 + c] * 255) / a)));
  }
  return out;
};

/** Lay `src` (premultiplied) over `dst` through a coverage plane (0…1). */
function mixInto(dst, src, cov) {
  for (let p = 0; p < N; p++) {
    const w = cov[p];
    if (w <= 0) continue;
    for (let c = 0; c < 4; c++) dst[p * 4 + c] = dst[p * 4 + c] * (1 - w) + src[p * 4 + c] * w;
  }
}

const bytesToPlane = (bytes) => Float32Array.from(bytes, (v) => v / 255);

/** The pair ramp's share of the second colour at column x. */
function rampAt(x) {
  const [x0, x1, kind] = LAND.ramp;
  const t = Math.max(0, Math.min(1, (x - x0) / (x1 - x0)));
  return kind === "smooth" ? t * t * (3 - 2 * t) : t;
}

// ---- TODO 4.15b: the land body in its colours ---------------------------------------

if (parts.has("lands")) {
  const landSrc = published("futureland/c");
  const land = await raw(landSrc.file);
  const lineSrcs = LAND.lineMasters.map((rel) => ({ rel, ...published(rel) }));
  const lineBufs = await Promise.all(lineSrcs.map((s) => raw(s.file)));

  // The stone: flooded from the seeds through everything that is no shared
  // line, no border and no see-through pixel of the land.
  const S = LAND.stone;
  const gmin = new Float32Array(N).fill(Infinity);
  const lmax = new Float32Array(N);
  for (const buf of lineBufs) {
    const g = gradientOf(buf);
    for (let p = 0; p < N; p++) {
      if (g[p] < gmin[p]) gmin[p] = g[p];
      const l = luma(buf, p);
      if (l > lmax[p]) lmax[p] = l;
    }
  }
  const line = dilate(
    gmin.map((v) => (v > S.lineMin ? 1 : 0)),
    S.lineDilatePx,
  );
  const free = new Uint8Array(N);
  for (let p = 0; p < N; p++) free[p] = !line[p] && land[p * 4 + 3] >= 250 && lmax[p] >= S.borderLumaMax ? 1 : 0;
  let stoneMask = Float32Array.from(flood(free, S.seeds));
  stoneMask = erode(dilate(stoneMask, S.closePx), S.closePx);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if ((x - S.disc.cx) ** 2 + (y - S.disc.cy) ** 2 < S.disc.r ** 2) stoneMask[y * W + x] = 0;
  // Only the land's opaque pixels are stone (the closing never reaches past them).
  for (let p = 0; p < N; p++) if (land[p * 4 + 3] < 250) stoneMask[p] = 0;
  const stone = gaussian(stoneMask, S.featherSigma);

  const regions = futureRegions(land, W, H);
  const title = bytesToPlane(regions.title);
  const box = bytesToPlane(futureLandBoxRegion(land));
  const typeBar = bytesToPlane(futureTypeBarRegion(land));
  const landPm = premul(land);
  const stoneCount = stoneMask.reduce((a, b) => a + b, 0);
  console.log(`futureland: stone ${stoneCount} px, title ${title.reduce((a, b) => a + b, 0).toFixed(0)}, type bar ${typeBar.reduce((a, b) => a + b, 0).toFixed(0)}, box ${box.reduce((a, b) => a + b, 0).toFixed(0)}`);

  /** The plain land's box toned into colour `key` (a gain per channel). */
  const tonedBox = (key) => {
    const to = LAND.box.to[key];
    const out = Buffer.from(land);
    for (let p = 0; p < N; p++) for (let c = 0; c < 3; c++) out[p * 4 + c] = Math.max(0, Math.min(255, Math.round((land[p * 4 + c] * to[c]) / LAND.box.from[c])));
    return premul(out);
  };

  const spells = {};
  const spellShas = {};
  for (const key of ["w", "u", "b", "r", "g"]) {
    const src = published(`future/${key}`);
    spells[key] = premul(await raw(src.file));
    spellShas[key] = src.sha;
  }

  const colors = {};
  // One colour: the spell master with the land's stone and box.
  for (const key of ["w", "u", "b", "r", "g"]) {
    const out = Float32Array.from(spells[key]);
    mixInto(out, landPm, stone);
    mixInto(out, landPm, box);
    colors[key] = [
      `future/${key}.png (published, sha256 ${spellShas[key].slice(0, 12)}): the rim, the socket column, the disc, the title bar and the type bar`,
      `futureland/c.png (published, sha256 ${landSrc.sha.slice(0, 12)}): the stone (${stoneCount} px) and the text box, whole`,
    ];
    if (dryRun) console.log(`futureland/${key}: built (dry run)`);
    else console.log(`wrote ${path.relative(process.cwd(), await write("futureland", key, unpremul(out)))} (+ .webp, alpha equal)`);
  }
  // Two colours: the rim blended left to right, the land's stone, bars and
  // a toned box.
  const boxes = Object.fromEntries(["w", "u", "b", "r", "g"].map((k) => [k, tonedBox(k)]));
  const t = new Float32Array(W);
  for (let x = 0; x < W; x++) t[x] = rampAt(x);
  for (const pair of LAND.pairs) {
    const [a, b] = [pair[0], pair[1]];
    const rim = new Float32Array(N * 4);
    const pairBox = new Float32Array(N * 4);
    for (let p = 0; p < N; p++) {
      const s = t[p % W];
      for (let c = 0; c < 4; c++) {
        rim[p * 4 + c] = spells[a][p * 4 + c] * (1 - s) + spells[b][p * 4 + c] * s;
        pairBox[p * 4 + c] = boxes[a][p * 4 + c] * (1 - s) + boxes[b][p * 4 + c] * s;
      }
    }
    mixInto(rim, landPm, stone);
    mixInto(rim, landPm, title);
    mixInto(rim, landPm, typeBar);
    mixInto(rim, pairBox, box);
    colors[pair] = [
      `future/${a}.png → future/${b}.png (published): the rim, the socket column, the disc and the bars' outlines, blended left to right (${LAND.ramp.join(" → ")})`,
      `futureland/c.png (published, sha256 ${landSrc.sha.slice(0, 12)}): the stone, the title bar's face and the type bar's face`,
      `its text box toned into ${a} → ${b} across the same ramp: × ${LAND.box.to[a].map((v, c) => (v / LAND.box.from[c]).toFixed(3)).join("/")} → × ${LAND.box.to[b].map((v, c) => (v / LAND.box.from[c]).toFixed(3)).join("/")}`,
    ];
    if (dryRun) console.log(`futureland/${pair}: built (dry run)`);
    else console.log(`wrote ${path.relative(process.cwd(), await write("futureland", pair, unpremul(rim)))} (+ .webp, alpha equal)`);
  }
  // The colour's plate (Arbor's 1/1 is the green plate): the spell's, as
  // published — its PNG and WebP copied byte for byte (#882: nothing
  // re-encoded, the manifest names the same bytes under the land's path).
  const plates = {};
  for (const key of ["w", "u", "b", "r", "g"]) {
    const src = published(`future/pt/${key}`);
    plates[key] = `future/pt/${key}.png (published, sha256 ${src.sha.slice(0, 12)}) and its .webp, copied byte for byte`;
    if (!dryRun) copyPublished(`future/pt/${key}`, "futureland", `pt/${key}`);
  }
  if (!dryRun) {
    writeProvenance("futurelandcolours", {
      source: "pipglyph",
      converter: "scripts/build-future-frames.mjs --only lands",
      template: "futureland",
      derivedFrom: 'the published futureland/c (the plain land) and future/<key> masters and plates (Card Conjurer imports: see "future" and "futureland")',
      output: `${W}x${H}, the sources' corners, webp q${WEBP.quality} with the PNG's alpha exactly; pt/<key> at the plate's own size`,
      recipe: {
        stone: `the plain land's regions enclosed by the lines every one of ${LAND.lineMasters.join(", ")} shares (the 3×3 luma's gradient ≥ ${S.lineMin} on all of them, widened ${S.lineDilatePx} px; the black border; the see-through pixels) flooded from ${S.seeds.map(([x, y]) => `${x},${y}`).join(" / ")}, closed ${S.closePx} px, the type icon's disc (${S.disc.cx},${S.disc.cy} r ${S.disc.r}) left out, feathered σ ${S.featherSigma}`,
        oneColour: "w u b r g: the spell master of the colour, the plain land's stone and text box laid in",
        box: `the plain land's text box, its see-through top included: the row runs between its outlines from x ${LAND.boxSeeds.map((s) => s.from).join(", ")}, united (FUTURE_LAND_RECIPE.boxSeeds)`,
        pairs: `${LAND.pairs.join(" ")}: the two spell masters blended left to right (${LAND.ramp.join(" → ")} px, premultiplied), the plain land's stone, title bar face and type bar face (FUTURE_LAND_RECIPE.typeBar) laid in, the plain land's text box toned into the two colours across the same ramp (a gain to ÷ from, from ${LAND.box.from.join("/")})`,
        plates: "pt/<w u b r g>: future/pt/<key> as published, its PNG and WebP copied byte for byte",
      },
      colors,
      plates,
      sourceFiles: [...new Set(["futureland/c.png", ...LAND.lineMasters.map((r) => `${r}.png`), ...["w", "u", "b", "r", "g"].flatMap((k) => [`future/${k}.png`, `future/pt/${k}.png`])])].sort(),
      notes: [
        "PipGlyph's own derivation (TODO 4.15b): Card Conjurer's 'Future Shifted' pack draws one plain land and MSE's coloured land boxes are 375 px, so the land body in its colours is mixed from the published masters — no pixel is drawn.",
        `The numbers are scripts/lib/future-2007.mjs FUTURE_LAND_RECIPE (${LAND.measuredOn}); no scan is read by the build.`,
        "w u b r g: only g is printed (FUT #174 Dryad Arbor); w u b r are the same build in their colours, stand-ins the owner judges by eye. The pairs: the allied five are printed (FUT #175–179); the enemy five are the same build.",
        "m stays the importer's plain land (the stand-in of a land of three colours or more): its tick publishes the pairs too (4.6h's rule).",
      ],
    });
  }
}

// ---- TODO 4.15c: the full-art textless body -----------------------------------------

/** A row of a premultiplied image at a fractional y (linear). */
function rowAt(pm, yf) {
  const y0 = Math.max(0, Math.min(H - 1, Math.floor(yf)));
  const y1 = Math.min(H - 1, y0 + 1);
  const f = yf - Math.floor(yf);
  const out = new Float32Array(W * 4);
  for (let i = 0; i < W * 4; i++) out[i] = pm[y0 * W * 4 + i] * (1 - f) + pm[y1 * W * 4 + i] * f;
  return out;
}

/** The window's left edge on the source's circle at row y. */
const edgeX = (y) => TL.circle.cx - Math.sqrt(TL.circle.r ** 2 - (y - TL.circle.cy) ** 2);

/** A row with its socket column moved right by `s` px (none at x0, all from
 *  x1, up to x2), resampled linearly. */
function straightened(row, s) {
  const { x0, x1, x2 } = TL.straighten;
  const out = Float32Array.from(row);
  for (let x = x0; x < x2; x++) {
    const shift = s * Math.max(0, Math.min(1, (x - x0) / (x1 - x0)));
    const src = x - shift;
    const i = Math.floor(src);
    const f = src - i;
    for (let c = 0; c < 4; c++) out[x * 4 + c] = row[i * 4 + c] * (1 - f) + row[(i + 1) * 4 + c] * f;
  }
  return out;
}

function buildTextless(srcPm) {
  const out = new Float32Array(N * 4);
  const put = (y, row) => out.set(row, y * W * 4);
  const G = FUTURE_TEXTLESS_GROWTH_PX;
  // 1. the master's upper rows
  for (let y = 0; y < TL.splitRow; y++) put(y, srcPm.subarray(y * W * 4, (y + 1) * W * 4));
  // 2. the grown column: one socket period, stretched, straightened
  const period = TL.splitRow - TL.bandFrom;
  const e0 = edgeX(TL.splitRow);
  for (let i = 0; i < G; i++) {
    const yf = TL.bandFrom + ((i % TL.periodOut) * period) / TL.periodOut;
    put(TL.splitRow + i, straightened(rowAt(srcPm, yf), e0 - edgeX(yf)));
  }
  // 3. the lower arc and the type bar, moved down…
  for (let y = TL.splitRow; y < TL.lowerTo; y++) put(y + G, srcPm.subarray(y * W * 4, (y + 1) * W * 4));
  // …the body under the type bar: the rows under the text box, stretched…
  const top = TL.lowerTo + G;
  const [s0, s1] = TL.bottom.srcRows;
  const n = TL.bottom.dstTo - top;
  for (let i = 0; i < n; i++) put(top + i, rowAt(srcPm, s0 + (i * (s1 - s0)) / n));
  // …the hook patched by the body to its left…
  for (let y = top; y < top + TL.hook.rows; y++)
    for (let x = TL.hook.cols[0]; x < TL.hook.cols[1]; x++) for (let c = 0; c < 4; c++) out[(y * W + x) * 4 + c] = out[(y * W + x + TL.hook.dx) * 4 + c];
  // …and the bottom border.
  for (let y = TL.bottom.dstTo; y < H; y++) put(y, srcPm.subarray(y * W * 4, (y + 1) * W * 4));
  return unpremul(out);
}

if (parts.has("textless")) {
  const colors = {};
  for (const [key, rel] of Object.entries(FUTURE_TEXTLESS_SOURCE)) {
    const src = published(rel);
    const built = buildTextless(premul(await raw(src.file)));
    colors[key] = [`${rel}.png (published, sha256 ${src.sha.slice(0, 12)}) grown down ${FUTURE_TEXTLESS_GROWTH_PX} px, no text box`];
    if (dryRun) console.log(`futuretextless/${key}: built (dry run)`);
    else console.log(`wrote ${path.relative(process.cwd(), await write("futuretextless", key, built))} (+ .webp, alpha equal)`);
  }
  if (!dryRun) {
    writeProvenance("futuretextless", {
      source: "pipglyph",
      converter: "scripts/build-future-frames.mjs --only textless",
      derivedFrom: 'the published future/<key> masters, future/a for c (Card Conjurer imports: see "future")',
      output: `${W}x${H}, the source's corners, webp q${WEBP.quality} with the PNG's alpha exactly; no plates of its own (the profile draws future/pt/<key>, the artifact plate future/pt/a under c)`,
      recipe: {
        upper: `rows 0–${TL.splitRow - 1}: the master's own`,
        grown: `rows ${TL.splitRow}–${TL.splitRow + FUTURE_TEXTLESS_GROWTH_PX - 1}: ${TL.periods} copies of the master's rows ${TL.bandFrom}–${TL.splitRow - 1} (one socket period) stretched to ${TL.periodOut} rows each, every row's socket column moved right by the window circle's own curvature (${TL.circle.cx},${TL.circle.cy} r ${TL.circle.r}; none at x ${TL.straighten.x0}, all from ${TL.straighten.x1} to ${TL.straighten.x2}) so the window's left edge runs straight`,
        lower: `rows ${TL.splitRow + FUTURE_TEXTLESS_GROWTH_PX}–${TL.lowerTo + FUTURE_TEXTLESS_GROWTH_PX - 1}: the master's rows ${TL.splitRow}–${TL.lowerTo - 1} (the lower arc, the last sockets, the see-through type bar), moved down ${FUTURE_TEXTLESS_GROWTH_PX} px`,
        body: `rows ${TL.lowerTo + FUTURE_TEXTLESS_GROWTH_PX}–${TL.bottom.dstTo - 1}: the master's rows ${TL.bottom.srcRows.join("–")} (the body under the text box) stretched onto them, the box's bottom-right hook (${TL.hook.cols.join("–")} × the first ${TL.hook.rows} rows) patched by the body ${-TL.hook.dx} px to its left; rows ${TL.bottom.dstTo}– the master's border`,
      },
      colors,
      sourceFiles: [...new Set(Object.values(FUTURE_TEXTLESS_SOURCE).map((r) => `${r}.png`))].sort(),
      notes: [
        "PipGlyph's own derivation (TODO 4.15c): MSE's magic-future-textless is 375 px and Card Conjurer has no textless futureshifted frame, so the body is the published spell masters grown down — no pixel is drawn.",
        `The numbers are scripts/lib/future-2007.mjs FUTURE_TEXTLESS_RECIPE (${TL.measuredOn}); no scan is read by the build.`,
        "c is the ARTIFACT frame (future/a; the template is an artifact frame for a colourless card, as `future` was before 4.15b): FUT printed no colourless textless card, MB2 #228 Memnite (2024) is an artifact. m is the pack's gold, unprinted on the 2007 drawing, kept as drawn.",
      ],
    });
  }
}

// ---- TODO 4.15d: the 2024 drawing's two colours ----------------------------------------

/** The regions every one of `bufs` encloses by its shared lines, flooded from
 *  `S.seeds` (4.15b's stone, as a function): no shared line (the 3×3 luma's
 *  gradient > S.lineMin on all of them, widened S.lineDilatePx), no border
 *  (every master's luma < S.borderLumaMax) and none of `ref`'s see-through
 *  pixels; closed S.closePx. */
function sharedLineFlood(bufs, ref, S) {
  const gmin = new Float32Array(N).fill(Infinity);
  const lmax = new Float32Array(N);
  for (const buf of bufs) {
    const g = gradientOf(buf);
    for (let p = 0; p < N; p++) {
      if (g[p] < gmin[p]) gmin[p] = g[p];
      const l = luma(buf, p);
      if (l > lmax[p]) lmax[p] = l;
    }
  }
  const line = dilate(
    gmin.map((v) => (v > S.lineMin ? 1 : 0)),
    S.lineDilatePx,
  );
  const free = new Uint8Array(N);
  for (let p = 0; p < N; p++) free[p] = !line[p] && ref[p * 4 + 3] >= 250 && lmax[p] >= S.borderLumaMax ? 1 : 0;
  return erode(dilate(Float32Array.from(flood(free, S.seeds)), S.closePx), S.closePx);
}

if (parts.has("reprint-pairs")) {
  const keys = ["w", "u", "b", "r", "g", "m", "c"];
  const srcs = Object.fromEntries(keys.map((k) => [k, published(`futurereprint/${k}`)]));
  const bufs = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await raw(srcs[k].file)])));
  const landSrc = published(RP.land);
  const land = await raw(landSrc.file);
  const gold = bufs.m;

  // The rim: the selection read off the prints (data) — every pixel of it —
  // widened onto the master's own lines but never into the field, only the
  // gold master's opaque frame. (The field's flood reaches into the box's
  // right tube, which the prints colour whole: it bounds the widening, never
  // the selection itself — #886's check.)
  const rimData = JSON.parse(fs.readFileSync("scripts/lib/future-2024-rim.json", "utf8"));
  const sx = W / rimData.width;
  const sy = H / rimData.height;
  const selection = new Float32Array(N);
  rimData.rows.forEach((runs, row) => {
    for (const [x0, x1] of runs)
      for (let y = Math.round(row * sy); y < Math.round((row + 1) * sy); y++)
        for (let x = Math.round(x0 * sx); x < Math.round(x1 * sx); x++) selection[y * W + x] = 1;
  });
  const field = sharedLineFlood([...keys.map((k) => bufs[k]), land], gold, RP.field);
  // The selection CLOSED (a dilation, then an erosion, of closePx): the
  // tube's highlight, which fewer prints read as the colour than its sides
  // do, fills between them.
  const closed = erode(dilate(selection, RP.rim.closePx), RP.rim.closePx);
  const widened = dilate(closed, RP.rim.dilatePx);
  const rimMask = new Float32Array(N);
  // (Never the bottom border under the plate: every print is gold there —
  // the selection's one stray row of print's own text, #886's re-check.)
  for (let p = 0; p < N; p++) rimMask[p] = (closed[p] || (widened[p] && !field[p])) && gold[p * 4 + 3] >= 250 && Math.floor(p / W) < RP.rim.bottomY ? 1 : 0;
  // …and the tube carried on under the P/T plate's top edge (the selection
  // leaves the plate's box out): the plate's own rim covers it, but where the
  // plate's edge is see-through the tube shows, never the gold under it.
  const under = RP.rim.underPlate;
  for (let y = under.fromY; y < under.toY; y++)
    for (let x = under.x0; x < under.x1; x++) if (rimMask[(under.fromY - 1) * W + x] && gold[(y * W + x) * 4 + 3] >= 250) rimMask[y * W + x] = 1;
  const rim = gaussian(rimMask, RP.rim.featherSigma);
  const first = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) first[y * W + x] = futureRimFirstWeight(x, y);
  const rimCount = rimMask.reduce((a, b) => a + b, 0);
  console.log(`futurereprint pairs: rim ${rimCount} px (selection ${selection.reduce((a, b) => a + b, 0)} px), field ${field.reduce((a, b) => a + b, 0)} px`);

  // The hybrid's tan bars: the plain land's title bar and type bar faces.
  const landRegions = futureRegions(land, W, H);
  const landTitle = bytesToPlane(landRegions.title);
  const landBar = bytesToPlane(futureTypeBarRegion(land));
  const landPm = premul(land);
  const pm = Object.fromEntries(keys.map((k) => [k, premul(bufs[k])]));
  const ramp = new Float32Array(W);
  for (let x = 0; x < W; x++) ramp[x] = smoothstep(RP.hybridRamp[0], RP.hybridRamp[1], x);

  const colors = {};
  for (const pair of LAND.pairs) {
    const [a, b] = [pair[0], pair[1]];
    // The split dress: the gold card, its rim in the two colours.
    const rimColour = new Float32Array(N * 4);
    for (let p = 0; p < N; p++) {
      const w1 = first[p];
      for (let c = 0; c < 4; c++) rimColour[p * 4 + c] = pm[a][p * 4 + c] * w1 + pm[b][p * 4 + c] * (1 - w1);
    }
    const split = Float32Array.from(pm.m);
    mixInto(split, rimColour, rim);
    colors[pair] = [
      `futurereprint/m.png (published, sha256 ${srcs.m.sha.slice(0, 12)}): the gold card`,
      `its rim (scripts/lib/future-2024-rim.json, ${rimCount} px) from futurereprint/${a}.png (the left arc: smoothstep ${RP.firstArc.from.join("°–")}° × (1 − smoothstep ${RP.firstArc.to.join("°–")}°) round ${RP.centre.cx},${RP.centre.cy}) and futurereprint/${b}.png (the rest)`,
    ];
    // The hybrid dress: the two colours left to right, the land's tan bars.
    const hybrid = new Float32Array(N * 4);
    for (let p = 0; p < N; p++) {
      const s = ramp[p % W];
      for (let c = 0; c < 4; c++) hybrid[p * 4 + c] = pm[a][p * 4 + c] * (1 - s) + pm[b][p * 4 + c] * s;
    }
    mixInto(hybrid, landPm, landTitle);
    mixInto(hybrid, landPm, landBar);
    colors[`${pair}-h`] = [
      `futurereprint/${a}.png → futurereprint/${b}.png (published), blended left to right (smoothstep ${RP.hybridRamp.join(" → ")} px)`,
      `futurelandreprint/c.png (published, sha256 ${landSrc.sha.slice(0, 12)}): the title bar's face and the type bar's face`,
    ];
    if (dryRun) console.log(`futurereprint/${pair}, ${pair}-h: built (dry run)`);
    else {
      console.log(`wrote ${path.relative(process.cwd(), await write("futurereprint", pair, unpremul(split)))} (+ .webp, alpha equal)`);
      console.log(`wrote ${path.relative(process.cwd(), await write("futurereprint", `${pair}-h`, unpremul(hybrid)))} (+ .webp, alpha equal)`);
    }
  }
  if (!dryRun) {
    writeProvenance("futurereprintpairs", {
      source: "pipglyph",
      converter: "scripts/build-future-frames.mjs --only reprint-pairs",
      template: "futurereprint",
      derivedFrom: 'the published futurereprint/<key> and futurelandreprint/c masters (Card Conjurer imports: see "futurereprint" and "futurelandreprint")',
      output: `${W}x${H}, the sources' corners, webp q${WEBP.quality} with the PNG's alpha exactly; its plates are futurereprintplates' pt/<pair> and pt/<pair>-h (FrameProfile.pairPlates)`,
      recipe: {
        rim: `scripts/lib/future-2024-rim.json (read off MB2 #137, #250–#253 once: see its note) at ${rimData.width}×${rimData.height} scaled ×${sx}, every pixel of it closed by ${RP.rim.closePx} px (the tube's highlight between its sides), never the bottom border (rows from ${RP.rim.bottomY}), carried down under the plate's top edge (${RP.rim.underPlate.x0}–${RP.rim.underPlate.x1} × ${RP.rim.underPlate.fromY}–${RP.rim.underPlate.toY}), widened ${RP.rim.dilatePx} px but never into the field (the regions every 2024 master and the land enclose by their shared lines, flooded from ${RP.field.seeds.map(([x, y]) => `${x},${y}`).join(" / ")} — 4.15b's stone), only the gold master's opaque frame; feathered σ ${RP.rim.featherSigma}`,
        split: `<pair>: the gold master, its rim from the first colour's master where smoothstep(${RP.firstArc.from.join("°, ")}°) × (1 − smoothstep(${RP.firstArc.to.join("°, ")}°)) of the angle round ${RP.centre.cx},${RP.centre.cy} holds and the second colour's elsewhere (premultiplied)`,
        hybrid: `<pair>-h: the two colour masters blended left to right (smoothstep ${RP.hybridRamp.join(" → ")} px, premultiplied), the plain land's title bar face (futureRegions) and type bar face (futureTypeBarRegion) laid in`,
      },
      colors,
      sourceFiles: [...new Set([...keys.map((k) => `futurereprint/${k}.png`), `${RP.land}.png`])].sort(),
      notes: [
        "PipGlyph's own derivation (TODO 4.15d): no source draws the 2024 futureshifted two-colour cards — every pixel is a published master's, mixed.",
        `The numbers are scripts/lib/future-2024.mjs FUTURE_REPRINT_PAIR_RECIPE (${RP.measuredOn}) and the rim selection scripts/lib/future-2024-rim.json; no scan is read by the build.`,
        "The split dress: the allied and enemy ten alike (MB2 printed U/B, G/W, R/W, B/R). The hybrid: one print (MB2 #136 Hogaak B/G); the other nine are the same build.",
      ],
    });
  }
}

// ---- TODO 4.15d: the 2024 drawing's plates ---------------------------------------------

if (parts.has("reprint-plates")) {
  const plates = {};
  const sources = [];
  const toned = {};
  for (const [key, master] of Object.entries(FUTURE_REPRINT_MASTER_OF.futurereprint)) {
    const rel = `future/pt/${key === "c" ? "a" : key}`;
    const src = published(rel);
    const { data, w, h } = await rawAny(src.file);
    const tone = FUTURE_PLATE_TONES_2024[master];
    const out = Buffer.from(data);
    for (let p = 0; p < w * h; p++) for (let c = 0; c < 3; c++) out[p * 4 + c] = tonedChannel(tone, c, data[p * 4 + c]);
    plates[key] = `${rel}.png (published, sha256 ${src.sha.slice(0, 12)}) toned ${tone.k === undefined ? "× to ÷ from" : "(in − from) + to"}: ${tone.from.join("/")} → ${tone.to.join("/")}`;
    sources.push(`${rel}.png`);
    toned[key] = { data: out, w, h };
    if (dryRun) console.log(`futurereprint/pt/${key}: built (dry run)`);
    else console.log(`wrote ${path.relative(process.cwd(), await write("futurereprint", `pt/${key}`, out, w, h))} (+ .webp, alpha equal)`);
  }
  // The two-colour cards' plates (FrameProfile.pairPlates; #886's check):
  // the plate's FACE — everything inside its opaque rim, flooded from the
  // plate's centre through alpha < 250 — and its RIM, the rest. A rim pair
  // prints the gold face inside the SECOND colour's rim; the hybrid
  // (Hogaak) a pale grey-olive face inside the same rim, toned from the gold
  // face (FUTURE_REPRINT_HYBRID_PLATE_TONE).
  const { w: pw, h: ph } = toned.m;
  const plateFace = floodPlateFace(toned.m.data, pw, ph);
  const faceCount = plateFace.reduce((a, b) => a + b, 0);
  // (The pack's plates are two drawings of one shape — w and m, the rest —
  // whose faces agree within a few px: each pair's face is the gold plate's,
  // its colour AND alpha, the rest the second colour's plate.)
  for (const key of Object.keys(toned)) {
    const own = floodPlateFace(toned[key].data, pw, ph);
    let apart = 0;
    for (let p = 0; p < pw * ph; p++) if (own[p] !== plateFace[p]) apart++;
    if (apart > 10) throw new Error(`futurereprint/pt/${key}: its face is ${apart} px off the gold plate's — the face/rim cut assumes one plate shape`);
  }
  for (const pair of LAND.pairs) {
    const second = toned[pair[1]].data;
    for (const [suffix, faceOf] of [
      ["", (p, c) => toned.m.data[p * 4 + c]],
      ["-h", (p, c) => tonedChannel(FUTURE_REPRINT_HYBRID_PLATE_TONE, c, toned.m.data[p * 4 + c])],
    ]) {
      const out = Buffer.from(second);
      for (let p = 0; p < pw * ph; p++) {
        if (!plateFace[p]) continue;
        for (let c = 0; c < 3; c++) out[p * 4 + c] = faceOf(p, c);
        out[p * 4 + 3] = toned.m.data[p * 4 + 3];
      }
      const key = `${pair}${suffix}`;
      plates[key] = suffix
        ? `the gold plate's face (${faceCount} px, flooded from the centre through alpha < 250) toned × to ÷ from: ${FUTURE_REPRINT_HYBRID_PLATE_TONE.from.join("/")} → ${FUTURE_REPRINT_HYBRID_PLATE_TONE.to.join("/")} (Hogaak's grey-olive), inside futurereprint/pt/${pair[1]}'s rim (the second colour's)`
        : `futurereprint/pt/m's face (${faceCount} px, flooded from the centre through alpha < 250) inside futurereprint/pt/${pair[1]}'s rim (the second colour's)`;
      if (dryRun) console.log(`futurereprint/pt/${key}: built (dry run)`);
      else console.log(`wrote ${path.relative(process.cwd(), await write("futurereprint", `pt/${key}`, out, pw, ph))} (+ .webp, alpha equal)`);
    }
  }
  if (!dryRun) {
    writeProvenance("futurereprintplates", {
      source: "pipglyph",
      converter: "scripts/build-future-frames.mjs --only reprint-plates",
      template: "futurereprint",
      derivedFrom: 'the published future/pt/<key> plates, future/pt/a for c (Card Conjurer\'s pack plates as drawn: see "future")',
      output: "each plate at its own size (129 × 81), alpha as the source's; webp with the PNG's alpha exactly",
      recipe: {
        tone: "every pixel's colour toned whole onto the 2024 prints' plate faces (scripts/lib/future-2024.mjs FUTURE_PLATE_TONES_2024: 4.15's rule, the offset where print is darker, the gain where lighter and under × 1.35)",
        pairs: "<pair>: the gold plate's face inside the second colour's rim (MB2 #137, #250–#253); <pair>-h: that face toned onto Hogaak's grey-olive (FUTURE_REPRINT_HYBRID_PLATE_TONE, MB2 #136) inside the same rim — the face every pixel inside the plate's opaque rim, flooded from its centre through alpha < 250",
      },
      // No master of its own: the plates alone (the masters are "futurereprint").
      colors: {},
      plates,
      sourceFiles: [...new Set(sources)].sort(),
      notes: [
        "PipGlyph's own derivation (TODO 4.15d): the 2024 prints' plates follow their bars (blue's cyan, red's red, the artifact's blue-silver); the pack's are the 2007 colours.",
        "The land's plate (futurelandreprint/pt) stays the importer's: the pack's land plate as drawn (no 2024 land creature to read).",
      ],
    });
  }
}
