#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-mutate-frames.mjs — the mutate frame's masters (TODO 4.7's mutate;
// owner 2026-12-04): PipGlyph's OWN derivation from masters already
// published in the frames bucket. No Card Conjurer file and no scan is read;
// every number is DATA in scripts/lib/mutate-2020.mjs (MUTATE_RECIPE).
//
//   m15mutate/<w u b r g m>   from the published m15/<key>
//   m15mutate/<pair>          from the published m15/<pair> (the gold-split dress)
//   m15mutate/c               from the published m15artifact/c (the silver
//                             artifact frame: no colourless mutate is printed)
//
// Every colour's type bar is TONED onto print first (owner 2026-12-05):
// each on its SOURCE (MUTATE_RECIPE.typeBarTones) — m15/m's gold bar, which
// every m15/<pair> master carries pixel for pixel (checked), toned once and
// pasted into the `m` and pair parents; m15/<k>'s bar for w u b r g. A
// shifted tone through the bar's own flood-filled mask; `c` is untoned (no
// colourless mutate print to read).
//
// Three cuts, every other painted pixel the parent master's:
//   1. the TYPE BAR's interior → see-through (alpha ramps from the bar's edge
//      to × opacity eight px in), its shape read off the master itself (a
//      flood fill inside its black outline, never into the frame field —
//      where m15/<k> and m15artifact/<k> differ, the station recipe's mask);
//   2. the text box's top rows → the MUTATE BAND, alpha × opacity;
//   3. the SEPARATOR: the box's own top-shadow rows painted again under the
//      band, opaque — print's dark line — and the box's paper below it.
//
//   node scripts/build-mutate-frames.mjs                # → .frames-build
//   node scripts/build-mutate-frames.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only m15mutate --write
//
// The sources are local copies of the PUBLISHED masters, each sha256-checked
// against lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR,
// .frames-cache — scripts/frames-fetch.mjs — or .frames-build). The output is
// gitignored: a master derived from a bucket master never enters git.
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
import { WEBP, describeSourceToneTable, toneSourceRegions } from "./lib/cc-frames.mjs";
import { MUTATE_RECIPE } from "./lib/mutate-2020.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const W = 1500;
const H = 2100;
const MUTATE_WEBP = { ...WEBP, alphaQuality: 100 };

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
const luma = (d, o) => 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];

const { typeBar: BAR, box: BOX, band: BAND, separator: SEP, typeBarTones: TONES } = MUTATE_RECIPE;

// ---- the frame field (where m15 and m15artifact differ: never the bar) -----
const field = new Uint8Array(W * H);
for (const key of ["w", "u", "b", "r", "g", "m"]) {
  const a = await raw(published(`m15/${key}`).file);
  const b = await raw(published(`m15artifact/${key}`).file);
  for (let y = BAR.rows[0]; y <= BAR.rows[1]; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2]) + Math.abs(a[o + 3] - b[o + 3]) > 12) field[y * W + x] = 1;
    }
  }
}

/** The type bar's interior on one master: a flood fill from the seed through
 *  pixels lighter than the outline ink, within the bar's rows, never into
 *  the field. Returns the mask and each pixel's distance (px, ≤ ramp) from
 *  the nearest pixel outside it. */
function typeBarOf(data) {
  const inBar = new Uint8Array(W * H);
  const stack = [BAR.seed.y * W + BAR.seed.x];
  const ok = (i) => {
    const y = Math.floor(i / W);
    if (y < BAR.rows[0] || y > BAR.rows[1] || field[i] || inBar[i]) return false;
    return luma(data, i * 4) > BAR.inkLuma && data[i * 4 + 3] > 0;
  };
  if (!ok(stack[0])) throw new Error("the type bar's seed is not on the bar — the M15 master moved; look at the recipe again");
  let area = 0;
  while (stack.length) {
    const i = stack.pop();
    if (!ok(i)) continue;
    inBar[i] = 1;
    area++;
    const x = i % W;
    if (x > 0) stack.push(i - 1);
    if (x < W - 1) stack.push(i + 1);
    stack.push(i - W, i + W);
  }
  // Distance from the bar's edge, up to the ramp (a few BFS rings).
  const dist = new Uint8Array(W * H);
  let ring = [];
  for (let i = 0; i < W * H; i++) {
    if (!inBar[i]) continue;
    const x = i % W;
    if (!inBar[i - 1] || !inBar[i + 1] || !inBar[i - W] || !inBar[i + W] || x === 0 || x === W - 1) {
      dist[i] = 1;
      ring.push(i);
    }
  }
  for (let d = 2; d <= BAR.rampPx && ring.length; d++) {
    const next = [];
    for (const i of ring) {
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (inBar[j] && !dist[j]) {
          dist[j] = d;
          next.push(j);
        }
      }
    }
    ring = next;
  }
  return { inBar, dist, area };
}

/** The bar's foot shade the flood fill leaves out (TONES.footShade): grown
 *  from the bar, 8-connected, through pixels brighter than its luma floor,
 *  within its rows. */
function footShadeOf(data, inBar) {
  const { rows, luma: floor } = TONES.footShade;
  const grown = new Uint8Array(W * H);
  const queue = [];
  for (let y = rows[0] - 1; y <= rows[1] + 1; y++) for (let x = 0; x < W; x++) if (inBar[y * W + x]) queue.push(y * W + x);
  while (queue.length) {
    const i = queue.pop();
    for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) {
      const y = Math.floor(j / W);
      if (y < rows[0] || y > rows[1] || inBar[j] || grown[j] || field[j] || data[j * 4 + 3] === 0) continue;
      if (luma(data, j * 4) <= floor) continue;
      grown[j] = 1;
      queue.push(j);
    }
  }
  return grown;
}

/** The three cuts on a parent master's pixels — the geometry (the bar's
 *  flood fill, its alpha) read on the UNTONED parent `data`, the colours
 *  `colours` (the parent with its toned bar pasted in): the tone moves no
 *  alpha. */
function mutateOf(data, colours = data) {
  const out = Buffer.from(colours);
  const { inBar, dist, area } = typeBarOf(data);
  const barAlpha = Math.round(255 * BAR.opacity);
  for (let i = 0; i < W * H; i++) {
    if (!inBar[i]) continue;
    const ramp = dist[i] ? Math.min(1, (dist[i] - 1) / (BAR.rampPx - 1)) : 1;
    const target = Math.round(255 - (255 - barAlpha) * ramp);
    out[i * 4 + 3] = Math.min(data[i * 4 + 3], target);
  }
  // The band: the box's interior from its top to the band's foot.
  for (let y = BOX.top; y <= BAND.bottom; y++) {
    for (let x = BOX.left; x <= BOX.right; x++) {
      const o = (y * W + x) * 4;
      out[o + 3] = Math.round(data[o + 3] * BAND.opacity);
    }
  }
  // The separator: the box's own top rows again, opaque.
  const rows = SEP.rows[1] - SEP.rows[0] + 1;
  for (let k = 0; k < rows; k++) {
    colours.copy(out, ((SEP.top + k) * W + BOX.left) * 4, ((SEP.rows[0] + k) * W + BOX.left) * 4, ((SEP.rows[0] + k) * W + BOX.right + 1) * 4);
  }
  return { out, barArea: area };
}

// ---- each colour's type bar, toned onto print by its source's tone ---------
/** A parent's whole type bar, as the tone's coverage (0–255): its flood fill
 *  and the foot's shade the fill leaves out (footShadeOf) whole, and the
 *  outline's anti-aliased inner edge round them (TONES.edge: up to `px`
 *  rings, within the bar's rows, darker pixels less — full at `full` luma,
 *  nothing at `none`), so a pixel just over the fill's luma line and its
 *  neighbour just under it are toned alike (#862's check: no seam at the
 *  bar's edge). */
function wholeBarOf(data) {
  const { inBar: fill, area: fillArea } = typeBarOf(data);
  const foot = footShadeOf(data, fill);
  const bar = new Uint8Array(W * H);
  let area = 0;
  let ring = [];
  for (let i = 0; i < W * H; i++) {
    if (fill[i] || foot[i]) {
      bar[i] = 255;
      area++;
      ring.push(i);
    }
  }
  const { px, full, none } = TONES.edge;
  const [r0, r1] = TONES.edge.rows;
  let edgeArea = 0;
  for (let k = 0; k < px && ring.length; k++) {
    const next = [];
    for (const i of ring) {
      for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) {
        const y = Math.floor(j / W);
        if (y < r0 || y > r1 || bar[j] || field[j] || data[j * 4 + 3] === 0) continue;
        const cover = Math.round(255 * Math.min(1, Math.max(0, (luma(data, j * 4) - none) / (full - none))));
        if (!cover) continue;
        bar[j] = cover;
        edgeArea++;
        next.push(j);
      }
    }
    ring = next;
  }
  return { fill, bar, area, footArea: area - fillArea, edgeArea };
}
/** The fill's own luminance band (TONES.fillBand): the quantiles of
 *  luma ÷ luma(from) over its rect, rounded to 3 places. */
function fillBandOf(data, from) {
  const { rows, x, quantiles } = TONES.fillBand;
  const fromLuma = 0.2126 * from[0] + 0.7152 * from[1] + 0.0722 * from[2];
  const v = [];
  for (let y = rows[0]; y <= rows[1]; y++) for (let xx = x[0]; xx <= x[1]; xx++) v.push(luma(data, (y * W + xx) * 4) / fromLuma);
  v.sort((a, b) => a - b);
  return quantiles.map((q) => Math.round(v[Math.floor(q * (v.length - 1))] * 1000) / 1000);
}
/** Where the bar's own shading lies by its PLACE (TONES.zone; keepShade's
 *  `zone`, a multiplier on the shift's share): by rows — the rim row, and
 *  from `strip[0]` down to `strip[1]` a smoothstep hand-over onto the foot's
 *  strip — over pixels DARKER than the fill alone, by how much darker
 *  (1 − luma ÷ luma(from), in full at the zone's depth: `rimDepth`,
 *  `stripDepth`), so the rim and the strip keep their hue, the strip's
 *  fill-bright top is handed over, and the fill's own texture in those rows
 *  tones as the fill. A function of the row and the pixel alone: a pair's
 *  pixel that is m15/m's comes out as m's. The bar's ends are judged by
 *  luminance alone — m15 draws its light right end in the fill's own colour
 *  up to the outline (#862's check: a 6-px distance ramp kept that colour
 *  there, a tinted line inside the outline). */
function zoneOf(data, from) {
  const { rim, rimDepth, strip, stripDepth } = TONES.zone;
  const fromLuma = 0.2126 * from[0] + 0.7152 * from[1] + 0.0722 * from[2];
  const zone = new Uint8Array(W * H).fill(255);
  for (let y = rim; y < H; y++) {
    // the row's say (1 = its whole hold) and depth: the rim row; the
    // strip's smoothstep (no kink where it meets the fill or the strip)
    let say = 0;
    let depth = stripDepth;
    if (y === rim) {
      say = 1;
      depth = rimDepth;
    } else if (y > strip[0]) {
      const t = y >= strip[1] ? 1 : (y - strip[0]) / (strip[1] - strip[0]);
      say = t * t * (3 - 2 * t);
    }
    if (!say) continue;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const darker = Math.min(1, Math.max(0, (1 - luma(data, i * 4) / fromLuma) / depth));
      zone[i] = Math.round(255 * (1 - say * darker));
    }
  }
  return zone;
}
/** Print's statistic for a bar (MUTATE_MEASURED.typeBars: how print was
 *  read): per column of the read rect the mean over its rows, then the
 *  median of those per channel — the middle column, the mean of the two
 *  middle ones for an even count. */
function readStatistic(data) {
  const cols = [[], [], []];
  for (let x = TONES.read.x[0]; x <= TONES.read.x[1]; x++) {
    const sum = [0, 0, 0];
    let n = 0;
    for (let y = TONES.read.rows[0]; y <= TONES.read.rows[1]; y++) {
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) sum[c] += data[o + c];
      n++;
    }
    for (let c = 0; c < 3; c++) cols[c].push(sum[c] / n);
  }
  return cols.map((v) => {
    const s = [...v].sort((a, b) => a - b);
    const n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  });
}
/** The tone that lands the source's toned fill ON print's read (#862's
 *  checks: the shift fades toward white over the fill's lighter pixels and
 *  the holds keep a few leads, so the plain tone fell short; and print was
 *  read as a MEDIAN of per-column means, which the gold fill's falling ends
 *  pull away from its mean): the same tone with `to` moved until the toned
 *  fill's readStatistic is `to` (±0.5 a channel). `to` stays within 0–255:
 *  a channel that can't reach print's read under that ceiling (u's blue,
 *  read at 255) must land within FIT_CEILING_SLACK of it. The tone the fit
 *  RETURNS is measured again after the loop, converged or not, and the build
 *  throws when that read misses print by more than the tolerance; that read
 *  is what provenance says (#862's re-check of 297ea4d9f: m15/m's and
 *  m15/g's anchor alternates between two states that never settle, and the
 *  loop's last pass moved the tone after reading it — the guard judged a
 *  read of the tone before the one returned). The hold still judges its
 *  order against print's own `to` (keepShade.order). */
const FIT_TOLERANCE = 0.5;
const FIT_CEILING_SLACK = 2;
/** The fill's mean luminance over the read rect (keepShade.anchor). */
function fillLuma(data) {
  let sum = 0;
  let n = 0;
  for (let y = TONES.read.rows[0]; y <= TONES.read.rows[1]; y++) {
    for (let x = TONES.read.x[0]; x <= TONES.read.x[1]; x++) {
      sum += luma(data, (y * W + x) * 4);
      n++;
    }
  }
  return sum / n;
}
function fitTone(sourceData, tone, coverage, zone) {
  const srcLuma = fillLuma(sourceData);
  let fitted = { ...tone, to: [...tone.to], keepShade: { ...tone.keepShade, order: [...tone.to] } };
  const tonedBy = (t) => toneSourceRegions(sourceData, W, H, { type: coverage }, { type: t }, { zone: { type: zone } });
  for (let k = 0; k < 24; k++) {
    const toned = tonedBy(fitted);
    const read = readStatistic(toned);
    // The shading keeps its darkness against the fill AS TONED (keepShade
    // .anchor: the fill's own mean luminance, before and after).
    const anchor = [Math.round(srcLuma * 100) / 100, Math.round(fillLuma(toned) * 100) / 100];
    const moved = !fitted.keepShade.anchor || anchor.some((v, i) => Math.abs(v - fitted.keepShade.anchor[i]) > 0.05);
    const miss = tone.to.map((v, c) => v - read[c]);
    if (!moved && miss.every((d, c) => Math.abs(d) <= FIT_TOLERANCE || (d > 0 && fitted.to[c] >= 255))) break;
    fitted = {
      ...fitted,
      to: fitted.to.map((v, c) => Math.min(255, Math.max(0, Math.round((v + miss[c]) * 10) / 10))),
      keepShade: { ...fitted.keepShade, anchor },
    };
  }
  // The tone returned, measured: the loop may have moved it after its last
  // read (a pass that ends on an update), so it is judged — and said — by its
  // own read, never the one before.
  const read = readStatistic(tonedBy(fitted));
  tone.to.forEach((v, c) => {
    const d = v - read[c];
    const ceiling = d > 0 && fitted.to[c] >= 255;
    if (Math.abs(d) > (ceiling ? FIT_CEILING_SLACK : FIT_TOLERANCE)) {
      throw new Error(`fitTone: channel ${c} reads ${read[c].toFixed(2)} against print's ${v} (aim ${fitted.to[c]}) — no fit within ${ceiling ? FIT_CEILING_SLACK : FIT_TOLERANCE}`);
    }
  });
  return { tone: fitted, read };
}
/** Per source bar: its tone's `from` read again, and how much of it the
 *  keys that take it share (what provenance says). */
const toned = {};
/** key → the source whose tone its bar takes. */
const toneOf = {};
for (const [source, def] of Object.entries(TONES.sources)) {
  const sourceData = await raw(published(source).file);
  const { fill, bar, area, footArea } = wholeBarOf(sourceData);
  // The recipe's `from` is the source bar as it is, read where print's was
  // (on the flood fill alone).
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = TONES.read.rows[0]; y <= TONES.read.rows[1]; y++) {
    for (let x = TONES.read.x[0]; x <= TONES.read.x[1]; x++) {
      const i = y * W + x;
      if (!fill[i]) continue;
      for (let c = 0; c < 3; c++) sum[c] += sourceData[i * 4 + c];
      n++;
    }
  }
  const mean = sum.map((v) => Math.round(v / n));
  if (mean.some((v, c) => Math.abs(v - def.tone.from[c]) > 3)) {
    throw new Error(`typeBarTones["${source}"].from ${def.tone.from.join(",")} is not ${source}'s bar (${mean.join(",")}) — read it again`);
  }
  // …and its keepShade band is the fill's own (TONES.fillBand).
  const band = fillBandOf(sourceData, def.tone.from);
  if (band.some((v, i) => Math.abs(v - def.tone.keepShade.fill[i]) > 0.0051)) {
    throw new Error(`typeBarTones["${source}"].keepShade.fill ${def.tone.keepShade.fill.join("–")} is not ${source}'s fill band (${band.join("–")}) — measure it again`);
  }
  // ONE bar: every other key's parent is the source's bar pixel for pixel (a
  // few levels of anti-aliasing at most) but for the outline rows and ends a
  // pair master colours by its pair — the build refuses less than 95 %. The
  // tone is a function of the pixel alone, so the part they share comes out
  // identical on every key; each key's bar is toned WHOLE, its own ends and
  // rim through the same function (#862's check: pasting only the shared
  // part left seams and an untoned rim on the pairs).
  const others = [];
  for (const key of def.keys) {
    const parent = MUTATE_RECIPE.templates.m15mutate.from[key] ?? MUTATE_RECIPE.templates.m15mutate.from.default;
    if (`${parent}/${key}` === source) continue;
    others.push(await raw(published(`${parent}/${key}`).file));
  }
  let shared = 0;
  for (let i = 0; i < W * H; i++) {
    if (!bar[i]) continue;
    const o = i * 4;
    if (others.every((d) => Math.abs(d[o] - sourceData[o]) + Math.abs(d[o + 1] - sourceData[o + 1]) + Math.abs(d[o + 2] - sourceData[o + 2]) <= 6)) shared++;
  }
  if (shared / area < 0.95) throw new Error(`the parents of ${def.keys.join(" ")} share only ${shared} of ${source}'s ${area} bar pixels — not one bar`);
  const zone = zoneOf(sourceData, def.tone.from);
  const fit = fitTone(sourceData, def.tone, bar, zone);
  toned[source] = { shared, area, footArea, mean, tone: fit.tone, read: fit.read, coverage: bar, zone, data: sourceData };
  for (const key of def.keys) {
    if (toneOf[key]) throw new Error(`${key} takes two sources' bars (${toneOf[key]}, ${source})`);
    toneOf[key] = source;
  }
}

/** The key whose parent IS the source (m15/m for m, m15/<k> for k). */
const ownKeyOf = (source) => {
  const key = source.split("/")[1];
  const parent = MUTATE_RECIPE.templates.m15mutate.from[key] ?? MUTATE_RECIPE.templates.m15mutate.from.default;
  return `${parent}/${key}` === source ? key : null;
};
/** A parent with its whole type bar toned by its source's tone; a key no
 *  tone names (c) as it is. On every pixel a key's parent shares with its
 *  source exactly (RGBA), it takes the SOURCE's coverage, so it comes out
 *  as the source's toned pixel, colour for colour (#862's check: a pair's
 *  own flood fill reached an outline pixel m15/m's doesn't); elsewhere its
 *  own. Its ALPHA is still its own flood fill's (mutateOf, on the untoned
 *  parent): 54–107 of the shared pixels differ from m's per pair, as since
 *  6a80f6209. */
function withTonedBar(key, data) {
  const source = toneOf[key];
  if (!source) return data;
  const own = wholeBarOf(data).bar;
  const { coverage, data: sourceData } = toned[source];
  const zone = zoneOf(data, TONES.sources[source].tone.from);
  const bar = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    const same = data[o] === sourceData[o] && data[o + 1] === sourceData[o + 1] && data[o + 2] === sourceData[o + 2] && data[o + 3] === sourceData[o + 3];
    bar[i] = same ? coverage[i] : own[i];
  }
  return toneSourceRegions(data, W, H, { type: bar }, { type: toned[source].tone }, { zone: { type: zone } });
}

async function write(template, key, out) {
  const png = path.join(outDir, template, `${key}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(MUTATE_WEBP).toFile(webp);
  const back = await raw(webp);
  for (let i = 0; i < W * H; i++) {
    if (back[i * 4 + 3] !== out[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % W},${Math.floor(i / W)} (${back[i * 4 + 3]} ≠ ${out[i * 4 + 3]})`);
  }
  return png;
}

const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
for (const [template, def] of Object.entries(MUTATE_RECIPE.templates)) {
  const colors = {};
  const sourceFiles = new Set(["w", "u", "b", "r", "g", "m"].flatMap((k) => [`m15/${k}.png`, `m15artifact/${k}.png`]));
  const barAreas = {};
  for (const key of [...def.keys, ...def.pairs]) {
    const parent = def.from[key] ?? def.from.default;
    const src = published(`${parent}/${key}`);
    sourceFiles.add(`${parent}/${key}.png`);
    const source = toneOf[key];
    const tone = source ? TONES.sources[source].tone : null;
    const parentData = await raw(src.file);
    const { out, barArea } = mutateOf(parentData, withTonedBar(key, parentData));
    barAreas[key] = barArea;
    colors[key] = [
      `${parent}/${key}.png (published, sha256 ${src.sha.slice(0, 12)})`,
      ...(tone
        ? [`its type bar ${source}'s bar toned onto print (typeBarTones: ${tone.from.join(", ")} → ${tone.to.join(", ")}, shifted, its shading kept), over its whole bar${ownKeyOf(source) === key ? "" : ` (the part it shares with ${source} identical to it)`}`]
        : [`its type bar untoned: no colourless mutate print to read (owner answer 8)`]),
    ];
    if (!dryRun) {
      const png = await write(template, key, out);
      console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal) from ${parent}/${key}: type bar ${barArea} px`);
    } else {
      console.log(`${template}/${key} from ${parent}/${key}: type bar ${barArea} px`);
    }
  }
  provenance[template] = {
    source: "pipglyph",
    converter: "scripts/build-mutate-frames.mjs",
    derivedFrom: `the published m15/<key> and m15/<pair> masters (the silver m15artifact/c for c) of the frames bucket — themselves Card Conjurer imports: see "m15" and "m15artifact"`,
    output: `${W}x${H}, the parent's corners, webp q${WEBP.quality} with the PNG's alpha exactly`,
    recipe: {
      typeBar: `flood fill from ${BAR.seed.x},${BAR.seed.y} through luma > ${BAR.inkLuma} within rows ${BAR.rows[0]}..${BAR.rows[1]}, never into the frame field (m15/<k> vs m15artifact/<k> differ by more than 12, union over w u b r g m); alpha → 255 − (255 − ${Math.round(255 * BAR.opacity)}) × ramp, the ramp 0 at the bar's edge to 1 at ${BAR.rampPx} px in`,
      band: `alpha × ${BAND.opacity} inside ${BOX.left}..${BOX.right} x ${BOX.top}..${BAND.bottom}`,
      separator: `the box's rows ${SEP.rows[0]}..${SEP.rows[1]} (its top shadow) painted again at ${SEP.top}.., opaque, x ${BOX.left}..${BOX.right}`,
      barAreas,
      typeBarTones: Object.fromEntries(
        Object.entries(TONES.sources).map(([source, def]) => [
          source,
          {
            keys: def.keys,
            region:
              def.keys.length > 1
                ? `${source}.png's type bar (${toned[source].area} px: its flood fill and ${toned[source].footArea} px of the foot's shade it leaves out, footShade) gives the tone; every key's own WHOLE bar is toned by it — ${ownKeyOf(source)}'s is the source's, and the other keys' parents share ${toned[source].shared} of its px pixel for pixel (the outline rows and ends the pairs colour by their pair apart), which come out identical in colour (the alpha cut is each master's own flood fill: 54–107 of them differ from m's per pair), their own ends and rim through the same function`
                : `${source}.png's type bar (${toned[source].area} px: its flood fill and ${toned[source].footArea} px of the foot's shade it leaves out, footShade), toned whole in ${def.keys[0]}'s parent (its own source)`,
            tone: describeSourceToneTable({ type: { ...def.tone, keepShade: { ...def.tone.keepShade, anchor: toned[source].tone.keepShade.anchor } } }).type,
            fitted: `the shift aimed at ${toned[source].tone.to.join(", ")} so the toned fill, read as print was (per column of the read rect the mean, then the median), lands on print's ${def.tone.to.join(", ")}: the tone built reads ${toned[source].read.map((v) => v.toFixed(2)).join(", ")} (±${FIT_TOLERANCE}; a channel at the 255 ceiling within ${FIT_CEILING_SLACK}); the hold judges its order against print's ${def.tone.to.join(", ")}; the hue-kept shading follows the fill's own mean luminance, ${toned[source].tone.keepShade.anchor.join(" → ")}`,
          },
        ]),
      ),
      typeBarFill: `the flat fill that takes the shift: each source's own luminance band (keepShade.fill: the ${TONES.fillBand.quantiles.join(" and ")} quantiles of luma ÷ luma(from) over rows ${TONES.fillBand.rows.join("–")}, x ${TONES.fillBand.x.join("–")}, measured again by the build), outside the bar's own shading (keepShade's zone, by rows: the rim row ${TONES.zone.rim} held in full from ${TONES.zone.rimDepth} darker than the fill, a smoothstep hand-over from row ${TONES.zone.strip[0]} to the strip's whole hold at ${TONES.zone.strip[1]}, in full from ${TONES.zone.stripDepth} darker — pixels darker than the fill alone); a pair takes m15/m's coverage wherever its parent is m15/m's pixel for pixel`,
      typeBarRead: "print's bar read per card against the print (owner 2026-12-05): B = (P − 0.25·A) / 0.75 per text-free column of the bar (P rows 1200–1285, A the painting above the window's foot, rows 1120–1160), each read clamped to 255 first (a read over it is the read's noise, and can't pull a median up), then each class's median per channel (the mean of the two middle reads for an even count) — scripts/lib/mutate-2020.mjs MUTATE_MEASURED.typeBars; c: no colourless mutate print, untoned",
    },
    colors,
    sourceFiles: [...sourceFiles].sort(),
    notes: [
      "PipGlyph's own derivation (TODO 4.7's mutate; owner 2026-12-04, answers 1–9): the 2020 bordered mutate design is the M15 frame with a see-through type bar, a see-through mutate band at the top of the text box and the box's top edge again under it. Card Conjurer's 'Mutate' pack draws it on its older M15 drawing (title bar ~5 px, lower half 1–2 px off the published masters); every pixel here is a published master's.",
      "The numbers are scripts/lib/mutate-2020.mjs (the 60 paper printings measured 2026-12-04, design-backup/mutate/research); no scan and no Card Conjurer file is read by the build.",
      "The crown, the holofoil stamp's notch and the P/T plates are M15's own pieces (m15crown/*, m15holostamp/*, m15/pt/*): the frame's top and foot are m15's pixels.",
      "Every colour's type bar is toned onto print before any tick (owner 2026-12-05): the mutate prints draw the see-through bar paler than m15's bars at 0.75 — the gold one most (243, 238, 214 read per card against m15's 204, 184, 126; #862's sheet 03). Each by its source's tone (recipe.typeBarTones): m15/m's gold bar for the m and the ten pair parents — each key's whole bar toned by it, the part the pairs share with m15/m identical to m's in colour — m15/<k>'s bar for w u b r g; c, the artifact frame standing in, untoned (no colourless mutate print to read). The shift goes by luminance (#862's checks, keepShade): a pixel in the fill's own measured band takes it whole, wherever it lies — the end bevels sit in the band and take it with the fill; one above the band takes part of it — the top highlight (on the gold bar's highlight rows 1186–1194 a median of about 0.4 of it); one below it less, to none at black — and the zone holds the rim row and the foot's shadow strip back further. What a pixel doesn't take keeps its hue, its channels scaled together to the fill's luminance curve.",
    ],
  };
}
if (!dryRun) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
