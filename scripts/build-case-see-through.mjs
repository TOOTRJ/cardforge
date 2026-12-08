#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-case-see-through.mjs — the Case's SEE-THROUGH colourless master
// (TODO 4.5e PR 3; MKM #1 Case of the Shattered Pact): PipGlyph's own
// derivation — the transform that turns our published m15/w into our
// published m15/c, read region by region, laid on the published class/w
// through the class pack's masks (the recipe and every number:
// scripts/lib/case-see-through.mjs).
//
//   case/c        (the artifact frame stood in before: never verified,
//                 never offered — no stored card wears it)
//
//   node scripts/build-case-see-through.mjs                # → .frames-build
//   node scripts/build-case-see-through.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only case --write
//
// Published masters are local copies checked against lib/frames/frame-
// manifest.json's sha256 (--masters, FRAMES_BUILD_DIR, .frames-cache,
// .frames-build); Card Conjurer's masks come from the pinned commit
// (CC_CACHE) and are never published. The output is gitignored and NEVER
// committed. The importer leaves `case/c` out (scripts/lib/cc-frames.mjs
// CASE_SEE_THROUGH_EXCLUDED). Provenance → lib/cards/frame-sources.json
// ("caseseethrough"). The WebP's alpha must equal the PNG's exactly.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { CC_COMMIT, CC_RAW, WEBP } from "./lib/cc-frames.mjs";
import { REGIONS, SEE_THROUGH, SEE_THROUGH_MASKS, applySeeThrough, fitSeeThrough, regionGeometry, seeThroughError } from "./lib/case-see-through.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const PROVENANCE = "lib/cards/frame-sources.json";
const RECORD = "caseseethrough";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const BODY_WEBP = { ...WEBP, alphaQuality: 100 };
const W = 1500;
const H = 2100;

const sourceDirs = [
  ...(flag("--masters") ? [path.resolve(flag("--masters"))] : []),
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.resolve(".frames-cache"),
  path.resolve(".frames-build"),
];
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

function published(rel) {
  const want = MANIFEST[rel]?.sha256;
  if (!want) throw new Error(`${rel} is not in lib/frames/frame-manifest.json`);
  for (const dir of sourceDirs) {
    const file = path.join(dir, rel);
    if (!fs.existsSync(file)) continue;
    if (sha(fs.readFileSync(file)) === want) return { file, sha: want };
  }
  throw new Error(`no copy of ${rel} at the manifest's sha256 (${want.slice(0, 12)}) under ${sourceDirs.join(", ")} — node scripts/frames-fetch.mjs`);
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

const maskShas = {};
async function maskSet(set) {
  const planes = {};
  for (const [region, rel] of Object.entries(SEE_THROUGH_MASKS[set])) {
    const file = await ccFile(rel);
    maskShas[rel] = sha(fs.readFileSync(file)).slice(0, 12);
    const data = await sharp(file, { density: 300 }).resize(W, H, { fit: "fill", kernel: "lanczos3" }).ensureAlpha().raw().toBuffer();
    const plane = new Float32Array(W * H);
    for (let i = 0; i < W * H; i += 1) plane[i] = data[i * 4 + 3] / 255;
    planes[region] = plane;
  }
  return planes;
}

const from = published(SEE_THROUGH.from);
const to = published(SEE_THROUGH.to);
const onto = published(SEE_THROUGH.onto);
const fromPx = await rgba(from.file);
const toPx = await rgba(to.file);
const m15Geo = regionGeometry(await maskSet("m15"), W, H);
const tables = fitSeeThrough(fromPx, toPx, m15Geo, W, H);

// The tables read back over m15/w through M15's own masks give m15/c.
const back = applySeeThrough(fromPx, tables, m15Geo, W, H);
const fit = seeThroughError(back, toPx, W, H);
const fieldFit = seeThroughError(back, toPx, W, H, m15Geo.field);
if (fit.composite > SEE_THROUGH.fit.composite || fit.alpha > SEE_THROUGH.fit.alpha) {
  throw new Error(`the tables give m15/c back within ${fit.composite.toFixed(2)} / alpha ${fit.alpha.toFixed(2)} — over SEE_THROUGH.fit`);
}
console.log(`fit: m15/w → m15/c read back within ${fit.composite.toFixed(2)} (alpha ${fit.alpha.toFixed(2)}); the frame field ${fieldFit.composite.toFixed(2)} (alpha ${fieldFit.alpha.toFixed(2)})`);

const classGeo = regionGeometry(await maskSet("class"), W, H);
const ontoPx = await rgba(onto.file);
const out = applySeeThrough(ontoPx, tables, classGeo, W, H);

// What the master reads a region (median RGB and alpha over the pixels it
// holds fully) — recorded, and the window kept clear.
const reads = {};
for (const region of REGIONS) {
  const rs = [[], [], [], []];
  for (let i = 0; i < W * H; i += 7) {
    if (classGeo.weights[region][i] < 0.98 || ontoPx[i * 4 + 3] === 0) continue;
    for (let c = 0; c < 4; c += 1) rs[c].push(out[i * 4 + c]);
  }
  if (rs[0].length === 0) continue;
  reads[region] = rs.map((a) => a.sort((x, y) => x - y)[a.length >> 1]).join(",");
}
for (let i = 0; i < W * H; i += 1) {
  if (ontoPx[i * 4 + 3] === 0 && out[i * 4 + 3] !== 0) throw new Error(`case/c: the window is painted at px ${i}`);
}
console.log(`✓ case/c  reads (RGBA medians) ${JSON.stringify(reads)}`);

if (!dryRun) {
  const png = path.join(outDir, "case", "c.png");
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(BODY_WEBP).toFile(webp);
  const a = await sharp(png).ensureAlpha().raw().toBuffer();
  const b = await sharp(webp).ensureAlpha().raw().toBuffer();
  for (let i = 3; i < a.length; i += 4) if (a[i] !== b[i]) throw new Error(`${webp}: alpha differs from the PNG's at px ${(i - 3) / 4}`);
  console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal)`);

  const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
  provenance[RECORD] = {
    source: "pipglyph",
    repo: "Investigamer/cardconjurer",
    commit: CC_COMMIT,
    converter: "scripts/build-case-see-through.mjs",
    derivedFrom:
      "the published m15/w → m15/c pair (the accurate pack's white and see-through colourless frames, TODO 4.17: see \"m15\"), read region by region as a table, laid on the published class/w (Card Conjurer's class pack through the importer, its paper toned to M15's: see \"class\") through the class pack's masks (scripts/lib/case-see-through.mjs)",
    output: "case/c: 1500x2100 at 1:1, webp q90 with the PNG's alpha exactly",
    recipe: {
      masks: Object.fromEntries(
        Object.entries(SEE_THROUGH_MASKS).map(([set, regions]) => [set, Object.fromEntries(Object.entries(regions).map(([region, rel]) => [region, `cc:${rel}@${maskShas[rel]}`]))]),
      ),
      tables: `per region the mean m15/c RGBA by m15/w's luma (${SEE_THROUGH.lumaBins} bins); the frame field by luma (${SEE_THROUGH.fieldLumaBins} bins) and the distance from its inner edge and from the border (each to ${SEE_THROUGH.fieldDistanceCap} px); the lines no mask holds a region of their own; a pixel between regions their coverage-weighted blend (premultiplied); the alpha times class/w's own (the window)`,
      fit: `the tables read back over m15/w through M15's masks give m15/c within ${fit.composite.toFixed(2)} levels over a mid grey (alpha ${fit.alpha.toFixed(2)}); the frame field alone ${fieldFit.composite.toFixed(2)} (alpha ${fieldFit.alpha.toFixed(2)})`,
      reads,
    },
    colors: {
      c: [
        `${SEE_THROUGH.from}@${from.sha.slice(0, 12)} → ${SEE_THROUGH.to}@${to.sha.slice(0, 12)} (the transform)`,
        `${SEE_THROUGH.onto}@${onto.sha.slice(0, 12)} (laid on)`,
      ],
    },
    sourceFiles: [SEE_THROUGH.from, SEE_THROUGH.to, SEE_THROUGH.onto, ...Object.values(SEE_THROUGH_MASKS).flatMap((regions) => Object.values(regions).map((rel) => `cc:${rel}`))]
      .filter((v, i, all) => all.indexOf(v) === i)
      .sort(),
    notes: [
      "TODO 4.5e PR 3 (owner decision 12a): MKM #1 Case of the Shattered Pact — the one colourless Case printed — prints the SEE-THROUGH colourless frame: the art under the title bar, the text column and the type bar, the frame field a faint veil. No Card Conjurer pack draws it; `case/c` was the pack's artifact frame standing in (never verified, never offered — no stored card wears it)",
      "the picture is ONE picture under the whole frame (the profile's underFrameArt with artSlot = the rect, as m15pw/c and the station frames): MKM #1 shows the art's left part in the column and the rest through the translucent column and bars",
      "only `case/c` changes: `class/c` stays the artifact frame standing in (no colourless Class is printed), and the Case's coloured masters are the importer's",
    ],
  };
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((key) => [key, provenance[key]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
