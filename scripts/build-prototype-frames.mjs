#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-prototype-frames.mjs — the PROTOTYPE frame's masters and cost boxes
// (TODO 4.7, the frame roadmap's block 20; owner decisions 2026-12-04): the
// published M15 artifact master under Card Conjurer's prototype band and
// plate, and the band's cost box in four lengths (the recipe and every
// number: scripts/lib/prototype-2022.mjs).
//
//   prototype/<w u b r g m>      m15artifact/c + CC's band (rules<K>) and
//                                plate (pt<K>), toned onto print
//   prototype/c                  m15artifact/c alone (no band: never offered)
//   prototypecost/<k>-<n>        the band's cost box for n = 2 (CC's short
//                                box, which holds one symbol too), 3 (its
//                                long box), 4 and 5 (the long box's body run
//                                on 68 px a symbol), cut at 1000,1320
//                                400 × 104 — toned onto print
//
//   node scripts/build-prototype-frames.mjs                # → .frames-build
//   node scripts/build-prototype-frames.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only prototype,prototypecost --write
//
// The base master is a local copy of the PUBLISHED one, sha256-checked
// against lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR,
// .frames-cache, .frames-build, or the shared frame store); Card Conjurer's
// pack comes from the pinned commit (CC_CACHE, default
// ~/.cache/pipglyph-cc/<commit>) and is never published as it is. The output
// is gitignored and NEVER committed. Provenance → lib/cards/frame-sources.json.
// Each WebP's ALPHA must equal its PNG's.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { CC_COMMIT, CC_RAW, WEBP, describeSourceToneTable, toneSourceRegions } from "./lib/cc-frames.mjs";
import { frameObjectKey } from "./lib/frame-objects.mjs";
import {
  BAND_KEYS,
  BASE_MASTER,
  BASE_PLATE,
  BODY_SEAM_PX,
  BOX_STEP_PX,
  CC_LAYOUT,
  CC_OUTLINE_MASK,
  COST_BOX_SIZES,
  COST_FOLDER,
  COST_PIECE,
  H,
  PROTOTYPE_KEYS,
  TEMPLATE,
  W,
  alphaBox,
  ccBandFile,
  ccLongBoxFile,
  ccPlateFile,
  ccShortBoxFile,
  compositeOver,
  cutCostPiece,
  regionPlane,
  stretchCostBox,
  tonesFor,
} from "./lib/prototype-2022.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const PIECE_WEBP = { ...WEBP, alphaQuality: 100 };
const store = process.env.PIPGLYPH_FRAMES_CACHE && process.env.PIPGLYPH_FRAMES_CACHE !== "off"
  ? path.resolve(process.env.PIPGLYPH_FRAMES_CACHE)
  : path.join(os.homedir(), ".cache", "pipglyph", "frames");

const sourceDirs = [
  ...(flag("--masters") ? [path.resolve(flag("--masters"))] : []),
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.resolve(".frames-cache"),
  path.resolve(".frames-build"),
];
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** A published master's local copy, at the manifest's sha256 (a checkout's
 *  folders by manifest key, then the shared store by object key). */
function published(rel) {
  const want = MANIFEST[`${rel}.png`]?.sha256;
  if (!want) throw new Error(`${rel}.png is not in lib/frames/frame-manifest.json`);
  const candidates = [
    ...sourceDirs.map((dir) => path.join(dir, `${rel}.png`)),
    path.join(store, frameObjectKey(`${rel}.png`, want.slice(0, 12))),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    if (sha(fs.readFileSync(file)) === want) return { file, sha: want };
  }
  throw new Error(`no copy of ${rel}.png at the manifest's sha256 (${want.slice(0, 12)}) — run npm run frames:fetch`);
}

async function ccFile(rel) {
  const file = path.join(cacheDir, rel);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const res = await fetch(`${CC_RAW}/${rel}`, { headers: { "User-Agent": "PipGlyph-cc-import/1.0" } });
  if (!res.ok) throw new Error(`${res.status} fetching ${rel}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

async function rgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${file}: ${info.width}×${info.height}, not ${W}×${H}`);
  return data;
}

/** A pack file's pixels, toned as PROTOTYPE_PRINT_TONES says for its key
 *  (`which`: "band", "plate" or "box"). */
async function tonedPack(rel, key, which, outlineMask) {
  const data = await rgba(await ccFile(rel));
  const tones = tonesFor(key, which);
  if (Object.keys(tones).length === 0) return { data, toned: null };
  const regions = Object.fromEntries(Object.keys(tones).map((region) => [region, regionPlane(region, data, outlineMask)]));
  return { data: toneSourceRegions(data, W, H, regions, tones), toned: describeSourceToneTable(tones) };
}

async function write(rel, data, width, height, webpOptions) {
  const pngFile = path.join(outDir, `${rel}.png`);
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(data, { raw: { width, height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  const webpFile = pngFile.replace(/\.png$/, ".webp");
  await image.clone().webp(webpOptions).toFile(webpFile);
  const a = await sharp(pngFile).ensureAlpha().raw().toBuffer();
  const b = await sharp(webpFile).ensureAlpha().raw().toBuffer();
  for (let i = 3; i < a.length; i += 4) {
    if (a[i] !== b[i]) throw new Error(`${rel}: WebP alpha differs from the PNG's at px ${(i - 3) / 4}`);
  }
}

const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
const base = published(BASE_MASTER);
const outlineMask = await rgba(await ccFile(CC_OUTLINE_MASK));
const fileSha = async (rel) => sha(fs.readFileSync(await ccFile(rel))).slice(0, 12);

// ---- The masters.
const masters = {
  source: "pipglyph",
  repo: "Investigamer/cardconjurer",
  commit: CC_COMMIT,
  converter: "scripts/build-prototype-frames.mjs",
  derivedFrom: `the published ${BASE_MASTER} master (Card Conjurer imports: see "m15artifact") with Card Conjurer's 'Prototype' pack (packPrototype.js: img/frames/m15/prototype/regular/rules<K>.png, the band, and pt<K>.png, its plate) drawn over it at the pack's native 1500 x 2100, toned onto print (scripts/lib/prototype-2022.mjs)`,
  output: "1500x2100, the base master's corners, webp q90 with the PNG's alpha exactly",
  recipe: {
    base: `${BASE_MASTER} (published, sha256 ${base.sha.slice(0, 12)}) as it is — the accurate pack's artifact frame, already 1500 x 2100: no resample`,
    band: `rules<K>.png source-over at 0,0 (alpha box ${CC_LAYOUT.band.x0}–${CC_LAYOUT.band.x1 - 1} x ${CC_LAYOUT.band.y0}–${CC_LAYOUT.band.y1 - 1}: the band, its outline, its bevels and its drop shadow)`,
    plate: `pt<K>.png source-over at 0,0 (alpha box ${CC_LAYOUT.plate.x0}–${CC_LAYOUT.plate.x1 - 1} x ${CC_LAYOUT.plate.y0}–${CC_LAYOUT.plate.y1 - 1})`,
    cost: `no cost box in the master: the box's length follows the prototype cost (${COST_FOLDER}/<k>-<n>, drawn as a piece of the band's drawing: lib/cards/prototype-layout.ts)`,
    c: "c = the base alone: no prototype of no colour is printed and the pack draws no band for one (never verified, never offered — it keeps a colourless preview from drawing nothing)",
  },
  colors: {},
  changedPixels: {},
  sourceTones: {},
  sourceFiles: [],
  notes: [
    "TODO 4.7 (roadmap block 20): The Brothers' War's prototype creatures (BRO 2022, MH3 2024) — the M15 artifact frame with an inset band in the prototype cost's colour (CR 719.1); the card's own frame is always the artifact frame",
    "measured on print first (design-backup/prototype/research, 49 printings): the band within 3 px of print, the plate 0–5 px left of print relative to the main plate (BRO's scans read 0.3 % wide; MH3 #120 within 1 px); the base master within 1–3 px",
    "toned onto print before the first tick (owner decision 6, 2026-12-04; PROTOTYPE_PRINT_TONES): the white band's face (a gain), the blue, black and green outlines (by luminance: two have a 0 channel no gain can lift), the blue plate (a shift); every other pixel as Card Conjurer drew it — gold has no print",
  ],
};
const files = new Set([`${BASE_MASTER}.png`]);
let written = 0;
for (const key of PROTOTYPE_KEYS) {
  const out = Buffer.from(await rgba(base.file));
  if (key === "c") {
    masters.colors.c = [`${BASE_MASTER}.png (published, sha256 ${base.sha.slice(0, 12)}) as it is`];
    masters.changedPixels.c = 0;
  } else {
    const band = await tonedPack(ccBandFile(key), key, "band", outlineMask);
    const plate = await tonedPack(ccPlateFile(key), key, "plate", outlineMask);
    const changed = compositeOver(out, band.data) + compositeOver(out, plate.data);
    masters.colors[key] = [
      `${BASE_MASTER}.png (published, sha256 ${base.sha.slice(0, 12)})`,
      `cc:${ccBandFile(key)}@${await fileSha(ccBandFile(key))}${band.toned ? " (toned)" : ""}`,
      `cc:${ccPlateFile(key)}@${await fileSha(ccPlateFile(key))}${plate.toned ? " (toned)" : ""}`,
    ];
    masters.changedPixels[key] = Math.round(changed);
    if (band.toned) masters.sourceTones[ccBandFile(key)] = { table: `PROTOTYPE_PRINT_TONES.${key}`, ...band.toned };
    if (plate.toned) masters.sourceTones[ccPlateFile(key)] = { table: `PROTOTYPE_PRINT_TONES.${key}`, ...plate.toned };
    files.add(`cc:${ccBandFile(key)}`).add(`cc:${ccPlateFile(key)}`);
  }
  if (!dryRun) {
    await write(`${TEMPLATE}/${key}`, out, W, H, WEBP);
    written += 1;
  }
  console.log(`✓ ${TEMPLATE}/${key}  ${masters.changedPixels[key]} px changed`);
}
files.add(`cc:${CC_OUTLINE_MASK}`);
// The card's own P/T plate: the artifact's, byte for byte under every key.
const plate = published(BASE_PLATE);
masters.plates = Object.fromEntries(PROTOTYPE_KEYS.map((key) => [key, `${BASE_PLATE}.png`]));
masters.notes.push(
  `${TEMPLATE}/pt/<k> = ${BASE_PLATE}.png (published, sha256 ${plate.sha.slice(0, 12)}) byte for byte under every key (the WebP its sibling's settings): every prototype prints its own P/T on the artifact's silver plate, whatever the band's colour`,
);
files.add(`${BASE_PLATE}.png`);
for (const key of PROTOTYPE_KEYS) {
  if (dryRun) continue;
  const pngFile = path.join(outDir, TEMPLATE, "pt", `${key}.png`);
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  // Bytes, never the cache file's read-only mode (a second run must overwrite it).
  fs.rmSync(pngFile, { force: true });
  fs.writeFileSync(pngFile, fs.readFileSync(plate.file));
  await sharp(plate.file).webp(WEBP).toFile(pngFile.replace(/\.png$/, ".webp"));
}
masters.sourceFiles = [...files].sort();

// ---- The cost boxes.
const boxes = {
  source: "pipglyph",
  repo: "Investigamer/cardconjurer",
  commit: CC_COMMIT,
  converter: "scripts/build-prototype-frames.mjs",
  derivedFrom: "Card Conjurer's 'Prototype' pack's mana cost boxes (packPrototype.js: img/frames/m15/prototype/regular/manaCost<K>.png, the short box, and manaCostLong<K>.png, the long one), toned onto print, the longer boxes the long box's body run on (scripts/lib/prototype-2022.mjs)",
  output: `${COST_PIECE.width}x${COST_PIECE.height} cut at ${COST_PIECE.x},${COST_PIECE.y} of the 1500 x 2100 card (every length on one canvas: one overlay rect), webp q90 with the PNG's alpha exactly`,
  recipe: {
    "2": "manaCost<K>.png as it is (the short box: one or two symbols)",
    "3": "manaCostLong<K>.png as it is (three symbols)",
    "4": `the long box's columns left of x ${BODY_SEAM_PX} moved ${BOX_STEP_PX} px left and the gap filled from its flat body (x ${BODY_SEAM_PX}–${BODY_SEAM_PX + BOX_STEP_PX - 1}, each row one tone to 3–8 levels): four symbols`,
    "5": `the same, ${2 * BOX_STEP_PX} px: five symbols`,
    method: `measured: Card Conjurer's short box IS its long box with the left end moved ${BOX_STEP_PX} px right (w u r g m byte for byte); the run-on repeats that move the other way (owner decision 7, 2026-12-04)`,
  },
  colors: {},
  sourceTones: {},
  sourceFiles: [],
  notes: [
    "drawn over the master by the profile's prototypeCost overlay, the length picked from the prototype cost's drawn width (lib/cards/prototype.ts), under the cost's discs",
    "toned onto print before the first tick (owner decision 6, PROTOTYPE_PRINT_TONES): the blue, red and green boxes (a shift: dark faces); white, black and gold as drawn",
  ],
};
const boxFiles = new Set();
for (const key of BAND_KEYS) {
  const short = await tonedPack(ccShortBoxFile(key), key, "box", outlineMask);
  const long = await tonedPack(ccLongBoxFile(key), key, "box", outlineMask);
  boxes.colors[key] = [`cc:${ccShortBoxFile(key)}@${await fileSha(ccShortBoxFile(key))}`, `cc:${ccLongBoxFile(key)}@${await fileSha(ccLongBoxFile(key))}`];
  if (long.toned) boxes.sourceTones[`${ccShortBoxFile(key)}, ${ccLongBoxFile(key)}`] = { table: `PROTOTYPE_PRINT_TONES.${key}`, ...long.toned };
  boxFiles.add(`cc:${ccShortBoxFile(key)}`).add(`cc:${ccLongBoxFile(key)}`);
  for (const n of COST_BOX_SIZES) {
    const full = n === 2 ? short.data : n === 3 ? long.data : stretchCostBox(long.data, n);
    const piece = cutCostPiece(full);
    const box = alphaBox(piece, COST_PIECE.width);
    if (!dryRun) await write(`${COST_FOLDER}/${key}-${n}`, piece, COST_PIECE.width, COST_PIECE.height, PIECE_WEBP);
    console.log(`✓ ${COST_FOLDER}/${key}-${n}  alpha x ${box.x0 + COST_PIECE.x}–${box.x1 + COST_PIECE.x - 1}, y ${box.y0 + COST_PIECE.y}–${box.y1 + COST_PIECE.y - 1}`);
  }
}
boxes.sourceFiles = [...boxFiles].sort();

if (!dryRun) {
  provenance[TEMPLATE] = masters;
  provenance[COST_FOLDER] = boxes;
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
}
console.log(`${written} masters + ${BAND_KEYS.length * COST_BOX_SIZES.length} cost boxes → ${outDir}`);
