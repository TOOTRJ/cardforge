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

// ---- each colour's type bar, toned once on its source ---------------------
/** Per source bar: the pixels its keys' parents share (the tone's region),
 *  the toned source, and what provenance says. */
const toned = {};
/** key → the source whose toned bar it takes. */
const toneOf = {};
for (const [source, def] of Object.entries(TONES.sources)) {
  const sourceData = await raw(published(source).file);
  const { inBar: fill, area: fillArea } = typeBarOf(sourceData);
  // The tone's region: the bar's flood fill and the foot's shade it leaves
  // out (footShadeOf) — the `from` is read on the fill alone.
  const foot = footShadeOf(sourceData, fill);
  const inBar = new Uint8Array(W * H);
  let area = 0;
  for (let i = 0; i < W * H; i++) if (fill[i] || foot[i]) {
    inBar[i] = 1;
    area++;
  }
  const footArea = area - fillArea;
  // The recipe's `from` is the source bar as it is, read where print's was.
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
  // The bar every key's parent SHARES with the source: inside the source's
  // bar, where each other key's parent is the source's pixel for pixel (a few
  // levels of anti-aliasing at most). For the gold bar it leaves out only the
  // outline rows and ends the pair masters colour by their pair; a source
  // that is its key's own parent shares its whole bar.
  const others = [];
  for (const key of def.keys) {
    const parent = MUTATE_RECIPE.templates.m15mutate.from[key] ?? MUTATE_RECIPE.templates.m15mutate.from.default;
    if (`${parent}/${key}` === source) continue;
    others.push(await raw(published(`${parent}/${key}`).file));
  }
  const coverage = new Uint8Array(W * H);
  let shared = 0;
  for (let i = 0; i < W * H; i++) {
    if (!inBar[i]) continue;
    const o = i * 4;
    const same = others.every(
      (d) => Math.abs(d[o] - sourceData[o]) + Math.abs(d[o + 1] - sourceData[o + 1]) + Math.abs(d[o + 2] - sourceData[o + 2]) <= 6,
    );
    if (same) {
      coverage[i] = 255;
      shared++;
    }
  }
  if (shared / area < 0.95) throw new Error(`the parents of ${def.keys.join(" ")} share only ${shared} of ${source}'s ${area} bar pixels — not one bar`);
  // The source is toned over its WHOLE bar (#862's check: the m master's
  // rim and ends were left untoned when only the shared part was): its own
  // key takes all of it, every other key the part they share.
  const whole = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (inBar[i]) whole[i] = 255;
  toned[source] = { coverage, whole, data: toneSourceRegions(sourceData, W, H, { type: whole }, { type: def.tone }), shared, area, footArea, mean };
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
/** A parent with its source's toned type bar pasted in: the source's own
 *  key over its whole bar, every other key over the bar they share; a key
 *  no tone names (c) as it is. */
function withTonedBar(key, data) {
  const source = toneOf[key];
  if (!source) return data;
  const { coverage, whole, data: bar } = toned[source];
  const region = ownKeyOf(source) === key ? whole : coverage;
  const out = Buffer.from(data);
  for (let i = 0; i < W * H; i++) {
    if (!region[i]) continue;
    const o = i * 4;
    out[o] = bar[o];
    out[o + 1] = bar[o + 1];
    out[o + 2] = bar[o + 2];
  }
  return out;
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
        ? [`its type bar ${source}'s bar toned onto print (typeBarTones: ${tone.from.join(", ")} → ${tone.to.join(", ")}, shifted, its shading kept)${ownKeyOf(source) === key ? ", over its whole bar" : ", over the bar it shares with the source"}`]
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
                ? `${source}.png's whole type bar (${toned[source].area} px: its flood fill and ${toned[source].footArea} px of the foot's shade it leaves out, footShade), toned once: pasted whole into ${ownKeyOf(source)}'s parent (its own source), and into the other keys' parents where every one of them shares it pixel for pixel (${toned[source].shared} px: the outline rows and ends the pairs colour by their pair left out)`
                : `${source}.png's whole type bar (${toned[source].area} px: its flood fill and ${toned[source].footArea} px of the foot's shade it leaves out, footShade), toned once and pasted into ${def.keys[0]}'s parent (its own source)`,
            tone: describeSourceToneTable({ type: def.tone }).type,
          },
        ]),
      ),
      typeBarRead: "print's bar read per card against the print (owner 2026-12-05): B = (P − 0.25·A) / 0.75 per text-free column of the bar (P rows 1200–1285, A the painting above the window's foot, rows 1120–1160), each read clamped to 255 first (a read over it is the read's noise, and can't pull a median up), then each class's median per channel (the mean of the two middle reads for an even count) — scripts/lib/mutate-2020.mjs MUTATE_MEASURED.typeBars; c: no colourless mutate print, untoned",
    },
    colors,
    sourceFiles: [...sourceFiles].sort(),
    notes: [
      "PipGlyph's own derivation (TODO 4.7's mutate; owner 2026-12-04, answers 1–9): the 2020 bordered mutate design is the M15 frame with a see-through type bar, a see-through mutate band at the top of the text box and the box's top edge again under it. Card Conjurer's 'Mutate' pack draws it on its older M15 drawing (title bar ~5 px, lower half 1–2 px off the published masters); every pixel here is a published master's.",
      "The numbers are scripts/lib/mutate-2020.mjs (the 60 paper printings measured 2026-12-04, design-backup/mutate/research); no scan and no Card Conjurer file is read by the build.",
      "The crown, the holofoil stamp's notch and the P/T plates are M15's own pieces (m15crown/*, m15holostamp/*, m15/pt/*): the frame's top and foot are m15's pixels.",
      "Every colour's type bar is toned onto print before any tick (owner 2026-12-05): the mutate prints draw the see-through bar paler than m15's bars at 0.75 — the gold one most (243, 238, 214 read per card against m15's 204, 184, 126; #862's sheet 03). Each on its source (recipe.typeBarTones): m15/m's gold bar toned once — whole into the m parent, the part they share into the ten pair parents — m15/<k>'s bar for w u b r g; c, the artifact frame standing in, untoned (no colourless mutate print to read). The tone keeps the bar's shading (#862's check, keepShade): its rim, its foot's shadow strip and its end bevels take the fill's change in luminance alone, their own hue kept.",
    ],
  };
}
if (!dryRun) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
