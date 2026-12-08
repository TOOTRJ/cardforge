#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-class-nyx-frames.mjs — the TEXTURED (starfield) Class and Case
// masters (TODO 4.5e PR 3, owner decision 11a): PipGlyph's own composite —
// the published class/<k> master with its frame field filled by the
// starfield Wizards prints there (the recipe and every number:
// scripts/lib/class-nyx.mjs).
//
//   classnyx/<k>, casenyx/<k>   (w u b r g m c; the two the same bytes, as
//                               class/<k> and case/<k> are but for `c`,
//                               the see-through Case since PR 3)
//
//   node scripts/build-class-nyx-frames.mjs                # → .frames-build
//   node scripts/build-class-nyx-frames.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only classnyx,casenyx --write
//
// The published masters (class/<k>, m15nyx/<k>, saganyx/<k>) are local
// copies checked against lib/frames/frame-manifest.json's sha256 (--masters,
// FRAMES_BUILD_DIR, .frames-cache — scripts/frames-fetch.mjs — or
// .frames-build); Card Conjurer's textless token Nyx masters and the masks
// come from the pinned commit (CC_CACHE, default ~/.cache/pipglyph-cc/
// <commit>) and are never published. The output is gitignored and NEVER
// committed. Provenance → lib/cards/frame-sources.json ("classnyx",
// "casenyx"). Each WebP's alpha must equal its PNG's exactly.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { CC_COMMIT, CC_RAW, WEBP } from "./lib/cc-frames.mjs";
import { CLASS_NYX, CLASS_NYX_MASKS, composeClassNyx, coverage, sourceWeight, tokenNyxFile } from "./lib/class-nyx.mjs";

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
const BODY_WEBP = { ...WEBP, alphaQuality: 100 };
const W = 1500;
const H = 2100;
const FOLDERS = ["classnyx", "casenyx"];

const sourceDirs = [
  ...(flag("--masters") ? [path.resolve(flag("--masters"))] : []),
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.resolve(".frames-cache"),
  path.resolve(".frames-build"),
];
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** A published master's local copy, at the manifest's sha256. */
function published(rel) {
  const want = MANIFEST[`${rel}.png`]?.sha256;
  if (!want) throw new Error(`${rel}.png is not in lib/frames/frame-manifest.json`);
  for (const dir of sourceDirs) {
    const file = path.join(dir, `${rel}.png`);
    if (!fs.existsSync(file)) continue;
    if (sha(fs.readFileSync(file)) === want) return { file, sha: want };
  }
  throw new Error(`no copy of ${rel}.png at the manifest's sha256 (${want.slice(0, 12)}) under ${sourceDirs.join(", ")} — node scripts/frames-fetch.mjs`);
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

/** A Card Conjurer mask at 1500 × 2100, rasterised as the importer does
 *  (sharp at density 300, lanczos3): its coverage plane and its sha256. */
async function mask(rel) {
  const file = await ccFile(rel);
  const data = await sharp(file, { density: 300 }).resize(W, H, { fit: "fill", kernel: "lanczos3" }).ensureAlpha().raw().toBuffer();
  return { plane: coverage(data, W, H), sha: sha(fs.readFileSync(file)) };
}

async function writeMaster(pixels, pngFile) {
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(pixels, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  const webpFile = pngFile.replace(/\.png$/, ".webp");
  await image.clone().webp(BODY_WEBP).toFile(webpFile);
  const a = await sharp(pngFile).ensureAlpha().raw().toBuffer();
  const b = await sharp(webpFile).ensureAlpha().raw().toBuffer();
  for (let i = 3; i < a.length; i += 4) {
    if (a[i] !== b[i]) throw new Error(`${pngFile}: WebP alpha differs from the PNG's at px ${(i - 3) / 4}`);
  }
}

const masks = {};
for (const [name, rel] of Object.entries(CLASS_NYX_MASKS)) masks[name] = await mask(rel);
const wToken = sourceWeight(masks.classFrame.plane, masks.tokenFrame.plane, W, H);
const wM15 = sourceWeight(masks.classFrame.plane, masks.m15Frame.plane, W, H);

const shadeMaster = published("class/w");
const shade = await rgba(shadeMaster.file);
const colors = {};
const used = {};
const files = new Set(Object.values(CLASS_NYX_MASKS).map((rel) => `cc:${rel}`));
let written = 0;
for (const k of CLASS_NYX.keys) {
  const base = published(`class/${k}`);
  const m15nyx = published(`m15nyx/${k}`);
  const saganyx = published(`saganyx/${k}`);
  const tokenRel = tokenNyxFile(k);
  const tokenPath = await ccFile(tokenRel);
  const { pixels, used: counts } = composeClassNyx({
    base: await rgba(base.file),
    token: await rgba(tokenPath),
    m15nyx: await rgba(m15nyx.file),
    saganyx: await rgba(saganyx.file),
    classFrame: masks.classFrame.plane,
    wToken,
    wM15,
    shade,
    width: W,
    height: H,
  });
  colors[k] = [
    `class/${k}.png@${base.sha.slice(0, 12)} (everything but the frame field)`,
    `cc:${tokenRel}@${sha(fs.readFileSync(tokenPath)).slice(0, 12)} (the frame field, where the token's own covers it: ${counts.token} px)`,
    `m15nyx/${k}.png@${m15nyx.sha.slice(0, 12)} (where the token's doesn't: ${counts.m15nyx} px)`,
    `saganyx/${k}.png@${saganyx.sha.slice(0, 12)} (where neither does: ${counts.saganyx} px)`,
  ];
  used[k] = counts;
  for (const rel of [`class/${k}.png`, "class/w.png", `m15nyx/${k}.png`, `saganyx/${k}.png`, `cc:${tokenRel}`]) files.add(rel);
  if (!dryRun) {
    for (const folder of FOLDERS) await writeMaster(pixels, path.join(outDir, folder, `${k}.png`));
    written += FOLDERS.length;
  }
  console.log(`✓ ${FOLDERS.map((f) => `${f}/${k}`).join(", ")}  frame field from token ${counts.token} · m15nyx ${counts.m15nyx} · saganyx ${counts.saganyx} px`);
}

const record = (folder) => ({
  source: "pipglyph",
  repo: "Investigamer/cardconjurer",
  commit: CC_COMMIT,
  converter: "scripts/build-class-nyx-frames.mjs",
  derivedFrom:
    "the published class/<k> masters (Card Conjurer's class pack through the importer, TODO 4.5e: see \"class\") with the frame field (the class pack's frame.svg) filled by Card Conjurer's textless token Nyx masters (img/frames/token/m15/textless/nyx/<k>.png — the starfield the prints lay at the same place), then the published m15nyx/<k> and saganyx/<k> where the token's own frame field doesn't cover (scripts/lib/class-nyx.mjs)",
  output: "1500x2100 at 1:1, webp q90 with the PNG's alpha exactly",
  recipe: {
    masks: Object.fromEntries(Object.entries(CLASS_NYX_MASKS).map(([name, rel]) => [name, `cc:${rel}@${masks[name].sha.slice(0, 12)}`])),
    weights: `a source at full weight ${CLASS_NYX.conflictPx} px clear of a frame-field pixel its own frame field lacks, faded in over a ${CLASS_NYX.featherPx} px box blur; the token first, then m15nyx, then saganyx (its right margin mirrored left of x ${CLASS_NYX.mirrorLeftOfPx})`,
    layer: "per pixel, class/<k> × (1 − frame.svg coverage) + the starfield × the coverage",
    shadow: `under the type bar's ring (rows ${CLASS_NYX.footShadow.from}–${CLASS_NYX.footShadow.from + CLASS_NYX.footShadow.gains.length - 1}, where class/w@${shadeMaster.sha.slice(0, 12)} draws its dark line: luma < ${CLASS_NYX.footShadow.darkBelow}) the starfield × ${CLASS_NYX.footShadow.gains.join(" ")} a row — print's soft shadow (the textured Classes' median)`,
  },
  colors,
  sourceFiles: [...files].sort(),
  notes: [
    `PipGlyph's own composite (TODO 4.5e PR 3, owner decision 11a): the textured Class and Case — ${CLASS_NYX.scope}. No Card Conjurer pack draws it.`,
    "the prints are the plain Class (class/<k>: title bar, type bar, text column, pinline and border within 1–8 levels a region) with the frame field a starfield; through a high-pass filter the prints' margins correlate 0.70–0.96 at zero offset with Card Conjurer's textless token Nyx masters, 0.35–0.79 with m15nyx's and −0.02–0.13 with saganyx's — the token's starfield is the one printed, at the same place",
    `the frame field's median against print, a colour (master laid over the print; ${CLASS_NYX.measuredOn}): ${Object.entries(CLASS_NYX.reads).map(([k, r]) => `${k} ${r.print} ${r.printRgb.join(",")} / ours ${r.oursRgb.join(",")}`).join("; ")} — no tone pass`,
    folder === "casenyx"
      ? "the Case's textured masters are the Class's byte for byte (casenyx/<k> = classnyx/<k>, as the plain case/<k> = class/<k> but for c — case/c is the see-through Case since PR 3, while casenyx/c stays the artifact stand-in like classnyx/c, never referenced): one textured Case is printed (MBC #62, blue)"
      : "the Class's masters (casenyx/<k> are the same bytes)",
    "m and c: no gold or colourless textured Class or Case is printed — the gold master and the artifact frame (`a`: class/c, the token's a.png, m15nyx/c, saganyx/c) standing in so no colour resolves to a missing master; never referenced",
    "no two-colour pair masters (no two-colour textured Class or Case is printed) and no crown; the holofoil stamp is the Class's notch (classholostamp/k: the profiles' CLASS_HOLO_STAMP)",
  ],
});

if (!dryRun) {
  const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
  for (const folder of FOLDERS) provenance[folder] = record(folder);
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((key) => [key, provenance[key]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
console.log(`${written} masters → ${outDir}${dryRun ? " (dry run)" : ""}`);
