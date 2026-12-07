#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-class-stamp.mjs — the holofoil stamp's notch on the Class and Case
// frames (TODO 4.5e PR 2): PipGlyph's OWN piece, no Card Conjurer file and no
// scan read. The printed arch is DATA in scripts/lib/class-stamp.mjs; the
// piece is the black border RISEN into the frame's foot along it — black,
// each pixel's alpha the share the border covers — one piece for every
// master (`classholostamp/k`), which the profiles key every colour and pair
// to (lib/cards/template-layout.ts CLASS_HOLO_STAMP).
//
//   node scripts/build-class-stamp.mjs                 # → .frames-build
//   node scripts/build-class-stamp.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only classholostamp --write
//
// Every published Class and Case master (the seven, the Class's ten pairs,
// the textured looks' seven each — TODO 4.5e PR 3)
// is read at the manifest's sha256 (--masters, FRAMES_BUILD_DIR,
// .frames-cache, .frames-build) and checked: its foot ends on the row before
// the black border in every column of the piece (the arch stands on that
// border), so the piece over it is that border risen — over the strip, and
// at the arch's crown over the dark line's two last rows (1916–1917, the
// light end of its bevel), which it paints solid black (class-stamp.mjs). The
// WebP sibling's alpha must equal the PNG's exactly. Provenance →
// lib/cards/frame-sources.json. The output is gitignored.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP } from "./lib/cc-frames.mjs";
import { TWO_COLOR_PAIRS } from "./lib/pair-ramp.mjs";
import { CLASS_STAMP, buildClassNotch } from "./lib/class-stamp.mjs";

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
const FOLDER = "classholostamp";
const PIECE_WEBP = { ...WEBP, alphaQuality: 100 };
/** The masters the one piece is drawn over. */
const MASTERS = [
  ...["w", "u", "b", "r", "g", "m", "c"].flatMap((k) => [`class/${k}`, `case/${k}`, `classnyx/${k}`, `casenyx/${k}`]),
  ...TWO_COLOR_PAIRS.map((pair) => `class/${pair}`),
];

const sourceDirs = [
  ...(flag("--masters") ? [path.resolve(flag("--masters"))] : []),
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.resolve(".frames-cache"),
  path.resolve(".frames-build"),
];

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

const { box, barTop } = CLASS_STAMP;
const { piece, outside } = buildClassNotch();
if (outside > 0) throw new Error(`${FOLDER}/k: ${outside} painted px fall outside the box ${JSON.stringify(box)}`);
// The feet: no painted pixel in the box's outermost columns.
for (const x of [0, box.width - 1]) {
  for (let y = 0; y < box.height; y += 1) {
    if (piece[(y * box.width + x) * 4 + 3] !== 0) throw new Error(`${FOLDER}/k: column ${x} of the piece is painted — the arch must stand on the border`);
  }
}

const sources = [];
for (const rel of MASTERS) {
  const src = published(rel);
  const m = await raw(src.file);
  // The border starts on barTop in every column; the row above it is the
  // foot — opaque on the plain masters, the veil on the see-through Case
  // (alpha < 255), and on the textured masters a starfield whose darkest
  // stars may read as black, so at most a few columns there.
  let blackFoot = 0;
  for (let x = box.x; x < box.x + box.width; x += 1) {
    const at = (y) => {
      const o = (y * W + x) * 4;
      return [m[o], m[o + 1], m[o + 2], m[o + 3]];
    };
    const border = at(barTop);
    const foot = at(barTop - 1);
    if (border[3] !== 255 || Math.max(border[0], border[1], border[2]) > 8) throw new Error(`${rel}: row ${barTop} at x ${x} is not the black border (${border})`);
    if (foot[3] === 0) throw new Error(`${rel}: row ${barTop - 1} at x ${x} is clear — the foot must reach the border`);
    if (foot[3] === 255 && Math.max(foot[0], foot[1], foot[2]) <= 8) blackFoot += 1;
  }
  if (blackFoot > box.width / 10) throw new Error(`${rel}: row ${barTop - 1} reads as the black border in ${blackFoot} of ${box.width} columns — the border starts higher than row ${barTop}`);
  sources.push(`${rel}.png (published, sha256 ${src.sha.slice(0, 12)}): its foot ends on row ${barTop - 1} and the black border starts on ${barTop} in every column of the piece`);
}

if (!dryRun) {
  const png = path.join(outDir, FOLDER, "k.png");
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(piece, { raw: { width: box.width, height: box.height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(PIECE_WEBP).toFile(webp);
  const back = await raw(webp, box.width, box.height);
  for (let i = 0; i < box.width * box.height; i += 1) {
    if (back[i * 4 + 3] !== piece[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % box.width},${Math.floor(i / box.width)}`);
  }
  console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal), ${box.width}×${box.height} at ${box.x},${box.y}; checked over ${MASTERS.length} masters`);
} else {
  console.log(`${FOLDER}/k: ${box.width}×${box.height} at ${box.x},${box.y}; checked over ${MASTERS.length} masters (dry run)`);
}

const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
provenance[FOLDER] = {
  source: "pipglyph",
  converter: "scripts/build-class-stamp.mjs",
  derivedFrom: "nothing published: the printed arch (scripts/lib/class-stamp.mjs CLASS_STAMP), drawn as the black border's rise; checked over the published Class and Case masters named below",
  output: `${box.width}x${box.height} at ${box.x},${box.y} of the 1500x2100 card (1:1 at HD), webp q${WEBP.quality} with the PNG's alpha exactly`,
  recipe: {
    lift: `the black border risen at each column by ${CLASS_STAMP.stepPx}-px samples of CLASS_STAMP.lift (|x - ${CLASS_STAMP.centerX}| = 0, 2, 4, …; linear between): ${CLASS_STAMP.lift.join(" ")}`,
    layer: `per pixel, black with alpha = the share of the pixel the risen border covers (its edge at row ${barTop} − lift in its column); clear elsewhere`,
  },
  colors: { k: sources },
  sourceFiles: MASTERS.map((rel) => `${rel}.png`).sort(),
  notes: [
    "PipGlyph's own derivation (TODO 4.5e PR 2, owner decision 10a): the holofoil stamp's notch on the Class and Case frames — the black border risen into the frame's foot over the oval, as every stamped Class and Case print draws it (48 of the 62 plain Classes, 16 of the 24 plain Cases: the rares). Card Conjurer's class pack has no stamp piece; no CC file and no scan is read by the build.",
    `The arch is scripts/lib/class-stamp.mjs CLASS_STAMP.lift: 21 stamped plain prints measured ${CLASS_STAMP.measuredOn} (the foot's lower edge risen from |x − 750| = 66 to the strip's whole height by ≈ 24; one ellipse within 0.6 px). The type bar's ring stays straight, as on print. Our strip is 15 px tall where print's is 17, and the rise keeps print's 17 px: at the arch's crown (|x − 750| < 24) the piece also covers the dark line's two last rows (1916–1917, the light end of its bevel into the strip — not black on our masters) and paints them solid black; on print the arch stops at the dark line.`,
    `ONE piece for every master (keyed k): black, its alpha each pixel's share of the risen border — the same pixels over any master's foot (the strip, and the dark line's two last rows at the crown); the build checks every Class and Case master (the seven, the Class's ten pairs, the textured looks' seven each) ends its foot on row ${barTop - 1} with the border from ${barTop} across the piece. The oval (our own art, lib/cards/holo-stamp-art.ts) is drawn by both renderers over the black at CLASS_HOLO_STAMP_OVAL, 6 px above M15's.`,
  ],
};
if (!dryRun) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
