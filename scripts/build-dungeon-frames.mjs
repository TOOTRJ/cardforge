#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-dungeon-frames.mjs — the DUNGEON frame's masters and floors (TODO
// 4.86, owner decision Q5): Card Conjurer's dungeon pack toned onto print's
// four stones (the recipe and every number: scripts/lib/dungeon-2021.mjs).
//
//   dungeon/<c u g b>          the pack's neutral `b` master — the stone
//                              surround, the dark title pill, the window
//                              with its grid — its stone toned onto the
//                              tone's print (stone c: Lost Mine, slate u:
//                              Mad Mage, moss g: Tomb, amethyst b:
//                              Undercity) and its grid's darkness onto
//                              print's
//   dungeon/floor/<c u g b>    the pack's floor.png cut to the art slot
//                              (1284 × 1524) and toned onto the tone's
//                              print floor: the map's default picture
//
//   node scripts/build-dungeon-frames.mjs                # → .frames-build
//   node scripts/build-dungeon-frames.mjs --out <dir> [--dry-run]
//   npm run frames:publish -- --source .frames-build --only dungeon --write
//
// Card Conjurer's files come from the pinned commit (CC_CACHE, default
// ~/.cache/pipglyph-cc/<commit>) and are never published as they are. The
// output is gitignored and NEVER committed (Card Conjurer-derived frames
// live in the frames bucket alone, docs/FRAMES.md). Provenance →
// lib/cards/frame-sources.json. Each WebP's ALPHA must equal its PNG's.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { CC_COMMIT, CC_RAW, WEBP } from "./lib/cc-frames.mjs";
import { applyCardCornerMask } from "../lib/cards/card-corner.ts";
import {
  CC_BASE,
  CC_FLOOR,
  CC_FRAME_MASK,
  DUNGEON_KEYS,
  DUNGEON_TONES,
  FLOOR_BOX,
  FLOOR_GAIN,
  GRID_ALPHA,
  H,
  STONE_ANCHORS,
  TEMPLATE,
  W,
  WINDOW,
  toneDungeonFloor,
  toneDungeonMaster,
} from "./lib/dungeon-2021.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const PROVENANCE = "lib/cards/frame-sources.json";
const BODY_WEBP = { ...WEBP, alphaQuality: 100 };
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function ccFile(rel) {
  const file = path.join(cacheDir, rel);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const res = await fetch(`${CC_RAW}/${rel}`, { headers: { "User-Agent": "PipGlyph-cc-import/1.0" } });
  if (!res.ok) throw new Error(`${res.status} fetching ${rel}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

async function rgba(input, width = W, height = H) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height) throw new Error(`${input}: ${info.width}×${info.height}, not ${width}×${height}`);
  return data;
}

async function write(rel, pixels, width, height) {
  const pngFile = path.join(outDir, `${rel}.png`);
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(pixels, { raw: { width, height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  const webpFile = pngFile.replace(/\.png$/, ".webp");
  await image.clone().webp(BODY_WEBP).toFile(webpFile);
  const a = await sharp(pngFile).ensureAlpha().raw().toBuffer();
  const b = await sharp(webpFile).ensureAlpha().raw().toBuffer();
  for (let i = 3; i < a.length; i += 4) {
    if (a[i] !== b[i]) throw new Error(`${rel}: WebP alpha differs from the PNG's at px ${(i - 3) / 4}`);
  }
}

const baseFile = await ccFile(CC_BASE);
const floorFile = await ccFile(CC_FLOOR);
const maskFile = await ccFile(CC_FRAME_MASK);
// The stone's region: frame.svg (the plate less the window and the pill),
// rasterised at the master's size.
const stoneMask = await rgba(await sharp(maskFile, { density: 72 }).resize(W, H, { fit: "fill" }).png().toBuffer());

const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
const record = {
  source: "pipglyph",
  repo: "Investigamer/cardconjurer",
  commit: CC_COMMIT,
  converter: "scripts/build-dungeon-frames.mjs",
  derivedFrom:
    "Card Conjurer's dungeon pack (packDungeon.js: img/frames/dungeon/regular/b.png — its neutral dress, the same for every tone — and floor.png), the stone (frame.svg's region) toned onto each tone's print and the grid's darkness onto print's (scripts/lib/dungeon-2021.mjs); the floors the pack's floor cut to the art slot and toned onto each print's floor",
  output: "masters 1500x2100 with the card corners; floors 1284x1524 opaque; webp q90 with the PNG's alpha exactly",
  recipe: {
    tones: DUNGEON_TONES,
    stone: `× a per-channel gain down the card through ${STONE_ANCHORS.c.map(([row]) => row).join(" / ")} px (print's median ÷ the pack's; scripts/lib/dungeon-2021.mjs STONE_ANCHORS), weighted by frame.svg's alpha`,
    grid: `the window (${WINDOW.x0}–${WINDOW.x1} × ${WINDOW.y0}–${WINDOW.y1}) alpha × ${JSON.stringify(GRID_ALPHA)}`,
    floor: `floor.png cut to ${FLOOR_BOX.x0}–${FLOOR_BOX.x1} × ${FLOOR_BOX.y0}–${FLOOR_BOX.y1} × ${JSON.stringify(Object.fromEntries(Object.entries(FLOOR_GAIN).map(([k, g]) => [k, g.map((v) => Number(v.toFixed(3)))])))}`,
  },
  colors: {},
  changedPixels: {},
  sourceFiles: [`cc:${CC_BASE}`, `cc:${CC_FLOOR}`, `cc:${CC_FRAME_MASK}`],
  notes: [
    "TODO 4.86: the dungeon card (AFR 2021, CLB 2022): one frame in print's four stones; the tone is FrameStyle.dungeonTone, its key the master's (stone c, slate u, moss g, amethyst b)",
    "the walls, doorways and ▽ arrows are PipGlyph's own inline SVG (lib/cards/dungeon-art.ts), never a bucket object",
    "no w / r / m master: a dungeon is colourless and its tone picks the master",
  ],
};
const baseSha = sha(fs.readFileSync(baseFile)).slice(0, 12);
const floorSha = sha(fs.readFileSync(floorFile)).slice(0, 12);
let written = 0;
for (const key of DUNGEON_KEYS) {
  const master = Buffer.from(await rgba(baseFile));
  const changes = toneDungeonMaster(master, stoneMask, key);
  applyCardCornerMask(master, W, H);
  const fw = FLOOR_BOX.x1 - FLOOR_BOX.x0;
  const fh = FLOOR_BOX.y1 - FLOOR_BOX.y0;
  const floor = Buffer.from(
    await sharp(floorFile).ensureAlpha().extract({ left: FLOOR_BOX.x0, top: FLOOR_BOX.y0, width: fw, height: fh }).raw().toBuffer(),
  );
  toneDungeonFloor(floor, key);
  record.colors[key] = [`cc:${CC_BASE}@${baseSha} (${DUNGEON_TONES[key]})`];
  record.colors[`floor/${key}`] = [`cc:${CC_FLOOR}@${floorSha} (${DUNGEON_TONES[key]})`];
  record.changedPixels[key] = changes;
  if (!dryRun) {
    await write(`${TEMPLATE}/${key}`, master, W, H);
    await write(`${TEMPLATE}/floor/${key}`, floor, fw, fh);
    written += 2;
  }
  console.log(`✓ ${TEMPLATE}/${key} (${DUNGEON_TONES[key]})  stone ${changes.stone} px, grid ${changes.grid} px; floor/${key}`);
}
if (!dryRun) {
  provenance[TEMPLATE] = record;
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
}
console.log(`${written} files → ${outDir}`);
