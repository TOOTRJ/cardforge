#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-room-borderless-frames.mjs — the Room's borderless ("inverted")
// dress (TODO 4.27, Room PR 2b): PipGlyph's OWN derivation from two masters
// already PUBLISHED in the frames bucket — the Room's own (room/<key>,
// scripts/build-room-frames.mjs) and the borderless frame's
// (m15borderless/<key>, Card Conjurer's 'Borderless (Alt)' as the importer
// cut it). No Card Conjurer file and no scan is read by the build: every
// number is DATA in scripts/lib/room-borderless-2024.mjs, measured on
// DSK #334–343.
//
//   m15borderlessroom/<w u b r g m c>
//
// What the run does (in this order):
//   1. the left border: the Room master's columns 0–153, black (its cut
//      corners' alpha kept);
//   2. each door's name bar: m15borderless's floating title bar — its
//      curved ends on the Room bar's ends, its straight middle one column
//      repeated (on c, its rim toned onto the Room's);
//   3. the lower block — type bar, band, rims and boxes — the Room master's
//      pixels inside the block's outer rims (a flood from the card's edges
//      stopped by the rims), the black line round it, the art outside;
//   4. the boxes' insides: m15borderless's translucent text box, its bevels
//      edge for edge.
//   Everything else is clear: the art, edge to edge.
//
//   node scripts/build-room-borderless-frames.mjs              # → .frames-build/m15borderlessroom
//   node scripts/build-room-borderless-frames.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only m15borderlessroom --write
//
// Checks (the run refuses): the flood leaves every rim and the type bar's
// and band's faces inside the block (no gap in a rim); each box is inside
// it and the pixels beside its sides are rim on every rim key; every pixel
// the Room's ramp pieces carry (room/rimfade: ROOM_RIM_FADE's mask) is the
// Room master's to the byte on every key, so the pieces draw on this dress
// unchanged. The WebP sibling's ALPHA must equal the PNG's exactly (the
// browser preview reads the WebP, the bake the PNG).
// The output is gitignored: a master derived from bucket masters never
// enters git. Provenance → lib/cards/frame-sources.json.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP } from "./lib/cc-frames.mjs";
import { ROOM_RIM_FADE, roomRimFadeMask } from "./lib/room-2024.mjs";
import { ROOM_BORDERLESS_MEASURED, ROOM_BORDERLESS_RECIPE as R, boxAt, boxSourceAt, outlineAlpha, pillSourceCol } from "./lib/room-borderless-2024.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const W = R.width;
const H = R.height;
const PW = 1500; // m15borderless (portrait)
const PH = 2100;
const TEMPLATE = R.template;
const OUT_WEBP = { ...WEBP, alphaQuality: 100 };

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

async function raw(file, width, height) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height) throw new Error(`${file}: ${info.width}×${info.height}, expected ${width}×${height}`);
  return data;
}

const at = (x, y) => (y * W + x) * 4;
const pat = (x, y) => (y * PW + x) * 4;

// ---------------------------------------------------------------------------
// The block: one mask for every key, read off the rim keys.
// ---------------------------------------------------------------------------
const roomOf = {};
for (const key of R.keys) roomOf[key] = { ...published(`room/${key}`), px: null };
for (const key of R.keys) roomOf[key].px = await raw(roomOf[key].file, W, H);

const { fromRow, rimKeys, rimSample, rimTolerance } = R.block;
const rimColour = Object.fromEntries(
  R.keys.map((key) => {
    const o = at(rimSample[0], rimSample[1]);
    const px = roomOf[key].px;
    if (px[o + 3] !== 255) throw new Error(`room/${key}: the rim sample (${rimSample}) is not opaque`);
    return [key, [px[o], px[o + 1], px[o + 2]]];
  }),
);
const isRimOn = (key, x, y) => {
  const px = roomOf[key].px;
  const o = at(x, y);
  const [r, g, b] = rimColour[key];
  return px[o + 3] >= 200 && Math.hypot(px[o] - r, px[o + 1] - g, px[o + 2] - b) <= rimTolerance;
};

/** Flood from the edges of the region (x ≥ stripX, y ≥ fromRow) through
 *  every pixel that is not rim on `keys`. Returns 1 = reached (outside). */
function flood(keys) {
  const outside = new Uint8Array(W * H);
  const barrier = (x, y) => keys.every((key) => isRimOn(key, x, y));
  const queue = new Int32Array(W * H);
  let head = 0;
  let tail = 0;
  const seed = (x, y) => {
    const i = y * W + x;
    if (outside[i] || barrier(x, y)) return;
    outside[i] = 1;
    queue[tail++] = i;
  };
  for (let x = R.stripX; x < W; x += 1) {
    seed(x, fromRow);
    seed(x, H - 1);
  }
  for (let y = fromRow; y < H; y += 1) {
    seed(R.stripX, y);
    seed(W - 1, y);
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % W;
    const y = (i - x) / W;
    if (x > R.stripX) seed(x - 1, y);
    if (x < W - 1) seed(x + 1, y);
    if (y > fromRow) seed(x, y - 1);
    if (y < H - 1) seed(x, y + 1);
  }
  return outside;
}

const outside = flood(rimKeys);
// No leak: every pixel the block must hold — the rims, the type bar's and
// the band's faces — is inside it (a gap in a rim would flood them).
for (const [x, y] of R.block.mustHold) {
  if (outside[y * W + x]) throw new Error(`the block's flood reached (${x}, ${y}): a rim has a gap`);
}
// The pixels the Room's ramp pieces carry (scripts/build-room-pieces.mjs's
// own mask over the same masters).
const rampMask = roomRimFadeMask(Object.fromEntries(R.keys.map((key) => [key, roomOf[key].px])), W).mask;

const inside = new Uint8Array(W * H);
let blockPx = 0;
for (let y = fromRow; y < H; y += 1)
  for (let x = R.stripX; x < W; x += 1)
    if (!outside[y * W + x]) {
      inside[y * W + x] = 1;
      blockPx += 1;
    }
// The rims' own soft outer pixels — a rim's colour over black on every rim
// key (the type bar's top row, 797, is one) — stay the Room master's: the
// black line starts past them.
const softOn = (key, x, y) => {
  const px = roomOf[key].px;
  const o = at(x, y);
  if (px[o + 3] < 200) return false;
  const rim = rimColour[key];
  const t = (px[o] * rim[0] + px[o + 1] * rim[1] + px[o + 2] * rim[2]) / (rim[0] ** 2 + rim[1] ** 2 + rim[2] ** 2);
  if (t < R.block.softShare[0] || t > R.block.softShare[1]) return false;
  return Math.hypot(px[o] - t * rim[0], px[o + 1] - t * rim[1], px[o + 2] - t * rim[2]) <= R.block.softTolerance;
};
const soft = [];
for (let y = fromRow; y < H; y += 1)
  for (let x = R.stripX; x < W; x += 1) {
    if (inside[y * W + x]) continue;
    const touches = (x > R.stripX && inside[y * W + x - 1]) || (x < W - 1 && inside[y * W + x + 1]) || (y > fromRow && inside[(y - 1) * W + x]) || (y < H - 1 && inside[(y + 1) * W + x]);
    if (touches && rimKeys.every((key) => softOn(key, x, y))) soft.push(y * W + x);
  }
for (const i of soft) inside[i] = 1;
blockPx += soft.length;
// The right side below the type bar: straight, as print's.
{
  const { fromRow: clipFrom, x: clipX } = R.block.clipRight;
  for (let y = clipFrom; y < H; y += 1)
    for (let x = clipX + 1; x < W; x += 1)
      if (inside[y * W + x]) {
        inside[y * W + x] = 0;
        blockPx -= 1;
      }
}
// …and every pixel the ramp pieces carry stays the Room master's (the rim
// under the band has a soft bottom row across the gutter, 1048, that the
// pieces ramp with it).
{
  const F = ROOM_RIM_FADE;
  const fw = F.x1 - F.x0;
  for (let y = F.y0; y < F.y1; y += 1)
    for (let x = F.x0; x < F.x1; x += 1)
      if (rampMask[(y - F.y0) * fw + (x - F.x0)] && !inside[y * W + x]) {
        inside[y * W + x] = 1;
        blockPx += 1;
      }
}

// Each box inside the block, its outer neighbours rim on every rim key.
for (const [i, b] of R.boxes.entries()) {
  for (let y = b.y0; y <= b.y1; y += 1)
    for (let x = b.x0; x <= b.x1; x += 1) if (!inside[y * W + x]) throw new Error(`box ${i}: (${x}, ${y}) is outside the block`);
  const probes = [
    [b.x0 - 2, (b.y0 + b.y1) >> 1],
    [b.x1 + 2, (b.y0 + b.y1) >> 1],
    [(b.x0 + b.x1) >> 1, b.y0 - 2],
    [(b.x0 + b.x1) >> 1, b.y1 + 2],
  ];
  for (const [x, y] of probes) for (const key of rimKeys) if (!isRimOn(key, x, y)) throw new Error(`box ${i}: (${x}, ${y}) beside its side is not rim on ${key}`);
}

// The outline: distance from every pixel near the block to its nearest block
// pixel.
const reach = R.outline.reach;
const outlineA = new Float32Array(W * H);
for (let y = fromRow - reach; y < H; y += 1) {
  for (let x = R.stripX; x < W; x += 1) {
    if (inside[y * W + x]) continue;
    let best = Infinity;
    for (let dy = -reach; dy <= reach; dy += 1) {
      const yy = y + dy;
      if (yy < fromRow || yy >= H) continue;
      for (let dx = -reach; dx <= reach; dx += 1) {
        const xx = x + dx;
        if (xx < R.stripX || xx >= W || !inside[yy * W + xx]) continue;
        const d = Math.hypot(dx, dy);
        if (d < best) best = d;
      }
    }
    if (best < Infinity) outlineA[y * W + x] = outlineAlpha(best);
  }
}

// ---------------------------------------------------------------------------
// One key's master.
// ---------------------------------------------------------------------------
async function build(key) {
  const room = roomOf[key].px;
  const bl = published(`m15borderless/${key}`);
  const m15 = await raw(bl.file, PW, PH);
  const out = Buffer.alloc(W * H * 4);
  const put = (x, y, rgba) => {
    const o = at(x, y);
    for (let c = 0; c < 4; c += 1) out[o + c] = Math.max(0, Math.min(255, Math.round(rgba[c])));
  };

  // 1. The left border: black, the Room master's alpha.
  for (let y = 0; y < H; y += 1) for (let x = 0; x < R.stripX; x += 1) put(x, y, [0, 0, 0, room[at(x, y) + 3]]);

  // 2. The name bars.
  const P = R.pill;
  let cRimToned = 0;
  for (let y = P.rows[0]; y <= P.rows[1]; y += 1) {
    const sy = y + P.sourceDy;
    for (const door of P.doors) {
      for (let x = door.x0; x <= door.x1; x += 1) {
        const sx = pillSourceCol(x, door);
        if (sx === null) continue;
        const o = pat(sx, sy);
        let rgba = [m15[o], m15[o + 1], m15[o + 2], m15[o + 3]];
        if (key === "c" && rgba[3] === 255 && rgba[0] === R.cRim.from[0] && rgba[1] === R.cRim.from[1] && rgba[2] === R.cRim.from[2]) {
          rgba = [...R.cRim.to, 255];
          cRimToned += 1;
        }
        if (rgba[3] > 0) put(x, y, rgba);
      }
    }
  }
  if (key === "c" && cRimToned === 0) throw new Error("m15borderless/c: no pill pixel at the rim colour to tone");

  // 3. The block and its outline.
  for (let y = fromRow - reach; y < H; y += 1) {
    for (let x = R.stripX; x < W; x += 1) {
      const i = y * W + x;
      if (inside[i]) {
        const box = boxAt(x, y);
        if (box >= 0) {
          // 4. The box's inside: m15borderless's translucent text box.
          const [sx, sy] = boxSourceAt(x, y, R.boxes[box]);
          const o = pat(sx, sy);
          put(x, y, [m15[o], m15[o + 1], m15[o + 2], m15[o + 3]]);
        } else {
          const o = at(x, y);
          put(x, y, [room[o], room[o + 1], room[o + 2], room[o + 3]]);
        }
      } else if (outlineA[i] > 0) {
        put(x, y, [0, 0, 0, outlineA[i] * 255]);
      }
    }
  }

  // Every pixel the Room's ramp pieces carry: the Room master's to the
  // byte, so the pieces (cut from room/<key>) draw on this dress unchanged.
  const F = ROOM_RIM_FADE;
  const fw = F.x1 - F.x0;
  for (let y = F.y0; y < F.y1; y += 1)
    for (let x = F.x0; x < F.x1; x += 1) {
      if (!rampMask[(y - F.y0) * fw + (x - F.x0)]) continue;
      const o = at(x, y);
      for (let c = 0; c < 4; c += 1) if (out[o + c] !== room[o + c]) throw new Error(`${TEMPLATE}/${key}: (${x}, ${y}) under the rim ramp differs from room/${key}`);
    }
  return { out, src: bl, cRimToned };
}

async function write(rel, out) {
  const png = path.join(outDir, TEMPLATE, `${rel}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(OUT_WEBP).toFile(webp);
  const { data: back, info } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${webp}: ${info.width}×${info.height}, expected ${W}×${H}`);
  for (let i = 0; i < W * H; i += 1) {
    if (back[i * 4 + 3] !== out[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % W},${Math.floor(i / W)} (${back[i * 4 + 3]} ≠ ${out[i * 4 + 3]})`);
  }
  return png;
}

const colors = {};
const sourceFiles = new Set();
for (const key of R.keys) {
  const built = await build(key);
  sourceFiles.add(`room/${key}.png`);
  sourceFiles.add(`m15borderless/${key}.png`);
  colors[key] = [
    `room/${key}.png (published, sha256 ${roomOf[key].sha.slice(0, 12)})`,
    `m15borderless/${key}.png (published, sha256 ${built.src.sha.slice(0, 12)})`,
    ...(key === "c" ? [`the pills' rim (${R.cRim.from.join(",")}) toned onto room/c's (${R.cRim.to.join(",")}): ${built.cRimToned} px`] : []),
  ];
  if (dryRun) {
    console.log(`${TEMPLATE}/${key}: built (dry run)`);
    continue;
  }
  const png = await write(key, built.out);
  console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal)`);
}
console.log(`the block: ${blockPx} px`);
if (!dryRun) {
  const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
  const P = R.pill;
  provenance[TEMPLATE] = {
    source: "pipglyph",
    converter: "scripts/build-room-borderless-frames.mjs",
    derivedFrom:
      'the published room/<key> masters (scripts/build-room-frames.mjs: see "room") and m15borderless/<key> masters (Card Conjurer\'s \'Borderless (Alt)\' as the importer cut it: see "m15borderless")',
    output: `${W}x${H} (landscape), the art edge to edge right of the left border, webp q${WEBP.quality} with the PNG's alpha exactly`,
    recipe: {
      border: `columns 0..${R.stripX - 1}: black, room's alpha (its cut corners)`,
      nameBars: `rows ${P.rows.join("..")}: m15borderless's title bar (its rows +${P.sourceDy}); per door its left end at column x − dx (${P.doors.map((d) => d.leftDx).join(" / ")}) up to its column ${P.leftEndTo}, its right end at x − dx (${P.doors.map((d) => d.rightDx).join(" / ")}) from its column ${P.rightEndFrom}, its column ${P.middleCol} between`,
      block: `from row ${R.block.fromRow}: room's pixels inside the outer rims (a flood from the card's edges stopped by pixels within ${R.block.rimTolerance} of the rim on ${R.block.rimKeys.join(" / ")}), ${blockPx} px; outside it a black line, alpha clamp(${R.outline.edge} − d)`,
      boxes: `${R.boxes.map((b) => `${b.x0}..${b.x1} × ${b.y0}..${b.y1}`).join(", ")}: m15borderless's text box (its sides at ${R.boxFace.left} / ${R.boxFace.right} / ${R.boxFace.top} / ${R.boxFace.bottom}, bevels ${R.boxFace.bevel} px, its middle (${R.boxFace.middle.join(", ")}))`,
    },
    colors,
    sourceFiles: [...sourceFiles].sort(),
    notes: [
      "PipGlyph's own derivation (TODO 4.27, Room PR 2b): Duskmourn's borderless Rooms (DSK #334–343: borderless, inverted, the oval stamp) print the art from the left border to the other three edges, each door's name on the borderless frame's floating bar, the type bar, band and boxes where the plain Room has them, outlined in black, the boxes the borderless frame's translucent dark box, and keep the plain Room's left border with its collector block, stamp and © line.",
      `The numbers are scripts/lib/room-borderless-2024.mjs (measured ${ROOM_BORDERLESS_MEASURED}); no scan is read by the build.`,
      "Drawn, not moved: the black line round the block (a distance from it). Every other opaque or translucent pixel is a published master's, moved: the Room's border, type bar, band, rims and boxes' rims; m15borderless's title bar and text box.",
      "The rims under the Room's ramp pieces (room/rimfade, rows 797–810 / 890–903 / 1038–1048 across 1028–1157) are room's to the byte on every key: the pieces draw on this dress unchanged.",
      "Gold and colourless print no borderless Room: their masters are built the same way (the colourless pills' rim toned onto the Room's).",
    ],
  };
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
