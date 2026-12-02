#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-source-material-frames.mjs — the source-material frame (TODO 4.36
// part A): PipGlyph's OWN masters, drawn from the numbers in
// scripts/lib/source-material.mjs and lib/cards/holo-stamp.ts. No Card
// Conjurer file, no MSE pack and no scan is read.
//
//   sourcematerial/<w u b r g m c>   the black bottom bar under clear art
//                                    (one drawing: the frame has no colour)
//   sourcematerialholostamp/c        the stamp's notch: the bar lifted into
//                                    the printed dome round the oval
//
//   node scripts/build-source-material-frames.mjs              # → .frames-build
//   node scripts/build-source-material-frames.mjs --out <dir> [--dry-run]
//   npm run frames:publish -- --source .frames-build --only sourcematerial,sourcematerialholostamp --write
//
// The output is gitignored and published to the frames bucket (the DEV
// bucket by frames:publish; production only by the owner's frames:promote).
// Provenance → lib/cards/frame-sources.json. The WebP sibling's ALPHA must
// equal the PNG's exactly (the preview reads the WebP, the bake the PNG):
// the run decodes every WebP it wrote and refuses a difference.
// ---------------------------------------------------------------------------
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP } from "./lib/cc-frames.mjs";
import {
  DOME_SUPERSAMPLE,
  H,
  SOURCE_MATERIAL_BAR_RGB,
  SOURCE_MATERIAL_BAR_TOP_PX,
  SOURCE_MATERIAL_KEYS,
  SOURCE_MATERIAL_NOTCH_BOX,
  W,
  buildSourceMaterialMaster,
  buildSourceMaterialNotch,
} from "./lib/source-material.mjs";
import { SOURCE_MATERIAL_DOME_LIFT_PX } from "../lib/cards/holo-stamp.ts";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const PIECE_WEBP = { ...WEBP, alphaQuality: 100 };

async function write(rel, rgba, width, height) {
  const png = path.join(outDir, `${rel}.png`);
  if (dryRun) return png;
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(rgba, { raw: { width, height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(PIECE_WEBP).toFile(webp);
  const { data } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < width * height; i += 1) {
    if (data[i * 4 + 3] !== rgba[i * 4 + 3]) {
      throw new Error(`${webp}: alpha differs from the PNG's at ${i % width},${Math.floor(i / width)} (${data[i * 4 + 3]} ≠ ${rgba[i * 4 + 3]})`);
    }
  }
  return png;
}

const master = buildSourceMaterialMaster();
for (const key of SOURCE_MATERIAL_KEYS) {
  const file = await write(`sourcematerial/${key}`, master, W, H);
  console.log(`${dryRun ? "(dry run) " : ""}${path.relative(process.cwd(), file)}`);
}
const box = SOURCE_MATERIAL_NOTCH_BOX;
const notch = buildSourceMaterialNotch();
const notchFile = await write("sourcematerialholostamp/c", notch, box.width, box.height);
console.log(`${dryRun ? "(dry run) " : ""}${path.relative(process.cwd(), notchFile)}`);

if (!dryRun) {
  const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
  const ownNote =
    "PipGlyph's own drawing (TODO 4.36 part A; owner-approved frames order step 6, 2026-12-02): neither Card Conjurer's pinned fork (2024-06) nor the MSE packs have a source-material frame. Every number is data in scripts/lib/source-material.mjs and lib/cards/holo-stamp.ts, measured on Scryfall's PNGs at 1500 x 2100; no scan is read by the build.";
  provenance.sourcematerial = {
    source: "pipglyph",
    converter: "scripts/build-source-material-frames.mjs",
    derivedFrom: "nothing: drawn from data (scripts/lib/source-material.mjs)",
    output: `${W}x${H}, the card corner cut (lib/cards/card-corner.ts), webp q90 with the PNG's alpha exactly`,
    recipe: {
      bar: `rows ${SOURCE_MATERIAL_BAR_TOP_PX}..${H - 1} rgb(${SOURCE_MATERIAL_BAR_RGB.join(", ")}) alpha 255, every other row alpha 0`,
      keys: `${SOURCE_MATERIAL_KEYS.join(" ")}: the same drawing (the frame has no colour)`,
    },
    colors: Object.fromEntries(SOURCE_MATERIAL_KEYS.map((k) => [k, ["drawn (no source file)"]])),
    sourceFiles: [],
    notes: [
      ownNote,
      "The 247 sourcematerial prints (MAR, FCA, TLE, PZA, PMEI) are one design: art to the top and side edges, white text with a round black stroke straight on it (drawn by both renderers, lib/cards/text-outline.ts), and this bar. The bar's first row is 1951 on MAR / TLE / PZA, 1947 on FCA; the majority is kept.",
    ],
  };
  provenance.sourcematerialholostamp = {
    source: "pipglyph",
    converter: "scripts/build-source-material-frames.mjs",
    derivedFrom: "nothing: drawn from data (lib/cards/holo-stamp.ts SOURCE_MATERIAL_DOME_LIFT_PX)",
    output: `${box.width}x${box.height} at ${box.x},${box.y} of the ${W}x${H} card (1:1 at HD), webp q90 with the PNG's alpha exactly`,
    recipe: {
      dome: `the bar's black where y >= ${SOURCE_MATERIAL_BAR_TOP_PX} - lift(x), lift at |x - 750| = 0, 2, 4, … px (linear between): ${SOURCE_MATERIAL_DOME_LIFT_PX.join(" ")}; coverage by ${DOME_SUPERSAMPLE}x${DOME_SUPERSAMPLE} samples`,
      bar: `rows from ${SOURCE_MATERIAL_BAR_TOP_PX} are the bar's black`,
    },
    colors: { c: ["drawn (no source file): one piece for every key (the masters are one bar)"] },
    sourceFiles: [],
    notes: [
      ownNote,
      "The dome is print's (MAR #9 and TLE #53: the black's top edge per column, both halves folded, within 0.5 px of each other). The oval our renderers draw over it is holo-stamp-art's, at print's place (SOURCE_MATERIAL_HOLO_STAMP_OVAL).",
    ],
  };
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
