#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-token-arch-crown.mjs — the legendary 2014–19 arch token's crown band
// (TODO 4.53b): PipGlyph's OWN tone of the full-art token's gold crown band,
// already published in the frames bucket. No Card Conjurer file and no scan
// is read; the recipe and what print does are scripts/lib/token-arch-crown.mjs.
//
//   m15tokencrown/m      from the published m20tokencrown/m
//
// One tone: the band's gold onto print's deeper gold (hue kept toward white,
// alpha untouched). Every alpha is the published band's.
//
//   node scripts/build-token-arch-crown.mjs                # → .frames-build
//   node scripts/build-token-arch-crown.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only m15tokencrown --write
//
// The source is a local copy of the PUBLISHED band, sha256-checked against
// lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR, .frames-cache
// — scripts/frames-fetch.mjs — or .frames-build). The output is gitignored
// and never committed: a band toned from a Card Conjurer-derived band never
// enters git. Provenance → lib/cards/frame-sources.json.
//
// The WebP sibling's ALPHA must equal the PNG's exactly (the browser preview
// reads the WebP, the bake the PNG): the run decodes the WebP it wrote and
// refuses a difference.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP } from "./lib/cc-frames.mjs";
import { ARCH_TOKEN_CROWN_RECIPE as RECIPE, toneArchTokenCrown } from "./lib/token-arch-crown.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const { width: W, rows: H, folder, from, fromKey, tone } = RECIPE;
const BAND_WEBP = { ...WEBP, alphaQuality: 100 };

const sourceDirs = [
  ...(flag("--masters") ? [path.resolve(flag("--masters"))] : []),
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.resolve(".frames-cache"),
  path.resolve(".frames-build"),
];

/** A published band's local copy, at the manifest's sha256. */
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

const colors = {};
for (const key of RECIPE.keys) {
  const src = published(`${from}/${fromKey}`);
  const data = await raw(src.file);
  const { out, changed, body } = toneArchTokenCrown(data, RECIPE);
  colors[key] = [
    `${from}/${fromKey}.png (published, sha256 ${src.sha.slice(0, 12)})`,
    `gold toned ${tone.from.join(", ")} → ${tone.to.join(", ")} (toneSourceRegions over every pixel: hue kept toward white; ${changed} px; the parent's gold body read ${body.join(", ")}); alpha the parent's, byte for byte`,
  ];
  if (dryRun) {
    console.log(`${folder}/${key}: ${changed} px toned (dry run)`);
    continue;
  }
  const png = path.join(outDir, folder, `${key}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(BAND_WEBP).toFile(webp);
  const back = await raw(webp);
  for (let i = 0; i < W * H; i++) {
    if (back[i * 4 + 3] !== out[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % W},${Math.floor(i / W)} (${back[i * 4 + 3]} ≠ ${out[i * 4 + 3]})`);
  }
  console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal) from ${from}/${fromKey}: ${changed} px toned`);
}

if (!dryRun) {
  const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
  provenance[folder] = {
    source: "pipglyph",
    converter: "scripts/build-token-arch-crown.mjs",
    kind: "overlay",
    derivedFrom: `the published ${from}/${fromKey} band of the frames bucket (itself a Card Conjurer import: see "${from}")`,
    output: `${W}x${H} overlay band: rows 0–${H - 1} of a 1500x2100 card, webp q${WEBP.quality} with the PNG's alpha exactly`,
    recipe: {
      tone: `${tone.from.join(", ")} → ${tone.to.join(", ")} on every pixel (toneSourceRegions: the colour × to ÷ from, the colour part fading toward white); alpha untouched`,
      keys: "m alone: the arch token's crown is gold on every colour (the profile's keyMap sends every colour key to it)",
    },
    colors,
    sourceFiles: [`${from}/${fromKey}.png`],
    notes: [
      "PipGlyph's own tone (TODO 4.53b): every legendary 2014–19 arch token prints ONE gold crown — the full-art token's floating crown round the name pill, the band m20tokencrown publishes (TODO 4.48) — whatever the token's colour (TDOM #10 red, TUMA #6 / TMH1 #6 black, GS1 #T1 green, TWAR #17 and TGK1 #11 G|W, TCM2 #15 the colourless artifact). Nothing is drawn, moved or synthesised: every alpha is the parent band's, and the place is the band's as drawn (the scans read it within their own offset).",
      "The one tone: print's gold is deeper than Card Conjurer's (and than the M20 tokens' print of it, TNEO #14): the crown body read per card against the same card's name ink, × the arch's name gold #fde367, gives 239, 199, 83 against the band's 243, 219, 132. The numbers are scripts/lib/token-arch-crown.mjs (eight faces measured 2026-12-06); no scan is read by the build.",
      "One key: `m`. No pairs (print splits no arch crown) and no colour of its own.",
    ],
  };
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
