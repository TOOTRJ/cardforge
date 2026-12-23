#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-tdm-clan-frames.mjs — the Tarkir: Dragonstorm clan showcase (TODO
// 4.36 part B; template `tdmclan`): PipGlyph's OWN masters, drawn from the
// numbers in lib/cards/tdm-clan.ts. No Card Conjurer file, no MSE pack and
// no scan is read.
//
//   tdmclan/<w u b r g m c>   clear art above the black body, the body from
//                             TDM_CLAN_BODY_TOP_PX to the card's foot
//                             (one drawing: the frame has no colour)
//
// The fade from the art into the body and the ground behind the name are
// NOT in the masters: both renderers draw them over any picture (the ink
// wash, lib/cards/ink-wash.ts). The holofoil stamp's notch is the
// source-material frame's piece, by reference (sourcematerialholostamp/c:
// black on this black body), so nothing else is built.
//
//   node scripts/build-tdm-clan-frames.mjs              # → .frames-build
//   node scripts/build-tdm-clan-frames.mjs --out <dir> [--dry-run]
//   npm run frames:publish -- --source .frames-build --only tdmclan --write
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
import { buildTdmClanMaster, H, W } from "./lib/tdm-clan.mjs";
import { TDM_CLAN_BODY_RGB, TDM_CLAN_BODY_TOP_PX, TDM_CLAN_KEYS } from "../lib/cards/tdm-clan.ts";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const MASTER_WEBP = { ...WEBP, alphaQuality: 100 };

async function write(rel, rgba, width, height) {
  const png = path.join(outDir, `${rel}.png`);
  if (dryRun) return png;
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(rgba, { raw: { width, height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(MASTER_WEBP).toFile(webp);
  const { data } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < width * height; i += 1) {
    if (data[i * 4 + 3] !== rgba[i * 4 + 3]) {
      throw new Error(`${webp}: alpha differs from the PNG's at ${i % width},${Math.floor(i / width)} (${data[i * 4 + 3]} ≠ ${rgba[i * 4 + 3]})`);
    }
  }
  return png;
}

const master = buildTdmClanMaster();
for (const key of TDM_CLAN_KEYS) {
  const file = await write(`tdmclan/${key}`, master, W, H);
  console.log(`${dryRun ? "(dry run) " : ""}${path.relative(process.cwd(), file)}`);
}

if (!dryRun) {
  const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
  provenance.tdmclan = {
    source: "pipglyph",
    converter: "scripts/build-tdm-clan-frames.mjs",
    derivedFrom: "nothing: drawn from data (lib/cards/tdm-clan.ts through scripts/lib/tdm-clan.mjs)",
    output: `${W}x${H}, the card corner cut (lib/cards/card-corner.ts), webp q90 with the PNG's alpha exactly`,
    recipe: {
      body: `rows ${TDM_CLAN_BODY_TOP_PX}..${H - 1} rgb(${TDM_CLAN_BODY_RGB.join(", ")}) alpha 255, every other row alpha 0`,
      keys: `${TDM_CLAN_KEYS.join(" ")}: the same drawing (the frame has no colour)`,
    },
    colors: Object.fromEntries(TDM_CLAN_KEYS.map((k) => [k, ["drawn (no source file)"]])),
    sourceFiles: [],
    notes: [
      "PipGlyph's own drawing (TODO 4.36 part B, 2026-12-22): neither Card Conjurer's pinned fork (2024-06) nor the MSE packs have the Tarkir: Dragonstorm clan showcase. Every number is data in lib/cards/tdm-clan.ts, measured on Scryfall's PNGs at 1500 x 2100; no scan is read by the build.",
      "The 50 clan prints (TDM #327-376) are one design: art to the top and side edges fading into a black body that carries the type line, the rules, the P/T and the collector line, plain white text with no stroke. The fade and the name's ground are the ink wash both renderers draw (lib/cards/ink-wash.ts), not these masters.",
    ],
  };
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
