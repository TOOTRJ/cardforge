#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-room-pieces.mjs — the Room frame's two kinds of overlay piece (TODO
// 4.27, Room PR 2): PipGlyph's OWN, cut from the PUBLISHED room/<key>
// masters (sha-checked against lib/frames/frame-manifest.json) by the
// numbers in scripts/lib/room-2024.mjs. No Card Conjurer file and no scan is
// read by the build.
//
//   room/rimfade/in/<key>, room/rimfade/out/<key>   (ROOM_RIM_FADE)
//     the three rims that run across both doors, ramped from one door's
//     colour into the other's across the gutter: each key's master cut over
//     the rims' flat pixels, its alpha a linear ramp — drawn only on a card
//     whose two doors paint two masters (lib/cards/template-layout.ts
//     ROOM_RIM_FADE_SLOTS, the fuse bar's mechanism);
//   roomholostamp/k                                 (ROOM_STAMP)
//     the holofoil stamp's notch on the left border: the black border risen
//     into the left body's field strip along the printed arch — one piece
//     for every master (ROOM_HOLO_STAMP).
//
//   node scripts/build-room-pieces.mjs                 # → .frames-build
//   node scripts/build-room-pieces.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only room/rimfade --write
//   npm run frames:publish -- --source .frames-build --only roomholostamp --write
//
// Checks (the run refuses): every key's master is opaque on every pixel the
// ramp carries and the rims run flat across the gutter on every key (the
// mask's counts — every rim row carried across the whole gutter); the notch
// paints nothing outside its box, its first and last rows are clear (the
// arch stands on the border), and on every master the border is black to
// column 153 and the field / its shading is NOT black under the piece (the
// piece is the border risen over it). The WebP sibling's alpha must equal
// the PNG's exactly. Provenance → lib/cards/frame-sources.json. The output
// is gitignored: a piece cut from a bucket master never enters git.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP } from "./lib/cc-frames.mjs";
import { ROOM_RECIPE, ROOM_RIM_FADE, ROOM_STAMP, buildRoomNotch, cutRoomRimFade, roomRimFadeBox, roomRimFadeMask } from "./lib/room-2024.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const W = ROOM_RECIPE.width;
const H = ROOM_RECIPE.height;
const KEYS = ROOM_RECIPE.keys;
const PIECE_WEBP = { ...WEBP, alphaQuality: 100 };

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

async function raw(file, width = W, height = H) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height) throw new Error(`${file}: ${info.width}×${info.height}, expected ${width}×${height}`);
  return data;
}

/** Write a piece's PNG and its WebP twin, refusing a WebP whose alpha
 *  differs from the PNG's. */
async function writePiece(rel, piece, box) {
  const png = path.join(outDir, `${rel}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(piece, { raw: { width: box.width, height: box.height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(PIECE_WEBP).toFile(webp);
  const back = await raw(webp, box.width, box.height);
  for (let i = 0; i < box.width * box.height; i += 1) {
    if (back[i * 4 + 3] !== piece[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % box.width},${Math.floor(i / box.width)}`);
  }
  return png;
}

// ---- the masters --------------------------------------------------------
const masters = {};
const shas = {};
for (const key of KEYS) {
  const src = published(`room/${key}`);
  masters[key] = await raw(src.file);
  shas[key] = src.sha;
}

// ---- the rims' ramp -----------------------------------------------------
const F = ROOM_RIM_FADE;
const { mask, perRim } = roomRimFadeMask(masters, W);
// Every rim row is carried across the whole gutter (1038–1155: no box
// there), on every row of every rim.
const mw = F.x1 - F.x0;
for (const [r0, r1] of F.rims) {
  for (let y = r0; y <= r1; y += 1) {
    for (let x = 1038; x <= 1155; x += 1) {
      if (!mask[(y - F.y0) * mw + (x - F.x0)]) throw new Error(`room/rimfade: the rim at ${x},${y} is not flat across the gutter on every key — the ramp would leave a seam`);
    }
  }
}
// …and every carried pixel is the rim on every key: never a pixel that is
// the same on every key (the ramp would draw nothing there).
let sameEverywhere = 0;
for (let y = F.y0; y < F.y1; y += 1)
  for (let x = F.x0; x < F.x1; x += 1) {
    if (!mask[(y - F.y0) * mw + (x - F.x0)]) continue;
    const o = (y * W + x) * 4;
    if (KEYS.every((k) => masters[k][o] === masters.w[o] && masters[k][o + 1] === masters.w[o + 1] && masters[k][o + 2] === masters.w[o + 2])) sameEverywhere += 1;
  }
if (sameEverywhere) throw new Error(`room/rimfade: ${sameEverywhere} carried px are the same on every key`);

const rimColors = {};
for (const key of KEYS) {
  rimColors[key] = [`room/${key}.png (published, sha256 ${shas[key].slice(0, 12)})`];
  for (const side of ["in", "out"]) {
    const { piece, box } = cutRoomRimFade(masters[key], W, H, mask, side);
    const rel = `room/rimfade/${side}/${key}`;
    if (dryRun) {
      console.log(`${rel}: ${box.width}×${box.height} at ${box.x},${box.y} (dry run)`);
      continue;
    }
    const png = await writePiece(rel, piece, box);
    console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal), ${box.width}×${box.height} at ${box.x},${box.y}`);
  }
}

// ---- the stamp's notch --------------------------------------------------
const S = ROOM_STAMP;
const { piece: notch, outside } = buildRoomNotch();
if (outside > 0) throw new Error(`roomholostamp/k: ${outside} painted px fall outside the box ${JSON.stringify(S.box)}`);
for (const y of [0, S.box.height - 1]) {
  for (let x = 0; x < S.box.width; x += 1) {
    if (notch[(y * S.box.width + x) * 4 + 3] !== 0) throw new Error(`roomholostamp/k: row ${y} of the piece is painted — the arch must stand on the border`);
  }
}
const notchSources = [];
for (const key of KEYS) {
  const m = masters[key];
  let notBlack = 0;
  let painted = 0;
  for (let y = S.box.y; y < S.box.y + S.box.height; y += 1) {
    // The border is black to column box.x − 1 on every row of the arch.
    const b = (y * W + S.box.x - 1) * 4;
    if (m[b + 3] !== 255 || Math.max(m[b], m[b + 1], m[b + 2]) > 8) throw new Error(`room/${key}: ${S.box.x - 1},${y} is not the black border`);
    for (let x = S.box.x; x < S.box.x + S.box.width; x += 1) {
      const a = notch[((y - S.box.y) * S.box.width + (x - S.box.x)) * 4 + 3];
      if (!a) continue;
      painted += 1;
      const o = (y * W + x) * 4;
      if (m[o + 3] !== 255) throw new Error(`room/${key}: ${x},${y} under the notch is not opaque`);
      if (Math.max(m[o], m[o + 1], m[o + 2]) > 8) notBlack += 1;
    }
  }
  // The piece is the border risen over the field and its shading: nearly
  // every pixel it paints is not black on the master.
  if (notBlack < painted * 0.9) throw new Error(`room/${key}: only ${notBlack} of the ${painted} px under the notch are not black — the field is not where the piece expects it`);
  notchSources.push(`room/${key}.png (published, sha256 ${shas[key].slice(0, 12)}): the border black to column ${S.box.x - 1} on every row of the piece, the field and its shading under ${notBlack} of its ${painted} painted px`);
}
if (!dryRun) {
  const png = await writePiece("roomholostamp/k", notch, S.box);
  console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal), ${S.box.width}×${S.box.height} at ${S.box.x},${S.box.y}; checked over ${KEYS.length} masters`);
} else {
  console.log(`roomholostamp/k: ${S.box.width}×${S.box.height} at ${S.box.x},${S.box.y}; checked over ${KEYS.length} masters (dry run)`);
}

// ---- provenance ---------------------------------------------------------
const inBox = roomRimFadeBox("in");
const outBox = roomRimFadeBox("out");
const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
provenance["room/rimfade"] = {
  source: "pipglyph",
  converter: "scripts/build-room-pieces.mjs",
  derivedFrom: 'the published room/<key> masters (see "room")',
  output: `in: ${inBox.width}x${inBox.height} at ${inBox.x},${inBox.y}; out: ${outBox.width}x${outBox.height} at ${outBox.x},${outBox.y} of the 2100x1500 card (1:1 at HD), webp q${WEBP.quality} with the PNG's alpha exactly`,
  recipe: {
    ramp: `the second door's share rises linearly from 0 at x ${F.x0} to 1 at x ${F.x1} (pixel centres); rimfade/in/<key> = columns ${F.x0}..${F.seamX - 1}, alpha × the share (the SECOND door's colour over the first door's master); rimfade/out/<key> = columns ${F.seamX}..${F.x1 - 1}, alpha × (1 − share) (the FIRST door's over the second's)`,
    rims: `rows ${F.rims.map(([a, b]) => `${a}..${b}`).join(", ")}: the pixels whose every key's master is opaque (α ≥ 248) and equal to its own pixel at the seam column (x ${F.seamX}) in the row — the rims running flat across the gutter (${perRim.join(" / ")} px); every other pixel clear`,
  },
  colors: rimColors,
  sourceFiles: KEYS.map((k) => `room/${k}.png`).sort(),
  notes: [
    "PipGlyph's own derivation (TODO 4.27, Room PR 2; owner decision 3): a two-colour Room prints the three rims that run across both doors fading from one door's colour into the other's across the gutter; the masters switch at the seam (x 1096), so these pieces lerp the two masters' rims across the ramp, as the fuse bar's fade does (scripts/lib/cc-frames.mjs FUSE_BAR_FADE).",
    `Measured: ${F.measured}. One straight sRGB ramp 1028 → 1158 fits the 21 rims best of the shapes the renderers can draw (rms 9.9 levels; the hard seam 36.2).`,
  ],
};
provenance.roomholostamp = {
  source: "pipglyph",
  converter: "scripts/build-room-pieces.mjs",
  derivedFrom: "nothing published: the printed arch (scripts/lib/room-2024.mjs ROOM_STAMP), drawn as the black border's rise; checked over the published room masters named below",
  output: `${S.box.width}x${S.box.height} at ${S.box.x},${S.box.y} of the 2100x1500 card (1:1 at HD), webp q${WEBP.quality} with the PNG's alpha exactly`,
  recipe: {
    lift: `the black border risen at each row by ${S.stepPx}-px samples of ROOM_STAMP.lift (|y - ${S.centerY}| = 0, ${S.stepPx}, ${S.stepPx * 2}, …; linear between) from print's edge ${S.edgeX}: ${S.lift.join(" ")}; never past column ${S.maxX} (the window's rim)`,
    layer: "per pixel, black with alpha = the share of the pixel the risen border covers; clear elsewhere",
  },
  colors: { k: notchSources },
  sourceFiles: KEYS.map((k) => `room/${k}.png`).sort(),
  notes: [
    "PipGlyph's own derivation (TODO 4.27, Room PR 2): the holofoil stamp's notch on the Room — the black border risen into the left body's field strip over the oval, as every stamped Room print draws it (33 of the 51 plain printings: the rares and mythics). The landscape card is the portrait card turned a quarter turn clockwise, so the stamp is on the left border, the oval upright. No CC file and no scan is read by the build.",
    `The arch is ROOM_STAMP.lift: the mean of 22 stamped plain printings against 15 unstamped ones, measured ${S.measuredOn} (one circle within 0.25 px rms). The oval (our own art, lib/cards/holo-stamp-art.ts, the portrait oval turned) is drawn by both renderers over the black at ROOM_HOLO_STAMP_OVAL.`,
  ],
};
if (!dryRun) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
