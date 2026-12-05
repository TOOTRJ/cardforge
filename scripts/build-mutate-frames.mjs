#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-mutate-frames.mjs — the mutate frame's masters (TODO 4.7's mutate;
// owner 2026-12-04): PipGlyph's OWN derivation from masters already
// published in the frames bucket. No Card Conjurer file and no scan is read;
// every number is DATA in scripts/lib/mutate-2020.mjs (MUTATE_RECIPE).
//
//   m15mutate/<w u b r g m>   from the published m15/<key>
//   m15mutate/<pair>          from the published m15/<pair> (the gold-split dress)
//   m15mutate/c               from the published m15artifact/c (the silver
//                             artifact frame: no colourless mutate is printed)
//
// The gold type bar is TONED onto print first (owner 2026-12-05): m15/m's
// gold bar — which every m15/<pair> master carries pixel for pixel (checked)
// — toned ONCE (MUTATE_RECIPE.goldTypeBarTone, a shifted tone through the
// bar's own flood-filled mask) and pasted into the `m` and pair parents; the
// single-colour parents are untouched.
//
// Three cuts, every other painted pixel the parent master's:
//   1. the TYPE BAR's interior → see-through (alpha ramps from the bar's edge
//      to × opacity eight px in), its shape read off the master itself (a
//      flood fill inside its black outline, never into the frame field —
//      where m15/<k> and m15artifact/<k> differ, the station recipe's mask);
//   2. the text box's top rows → the MUTATE BAND, alpha × opacity;
//   3. the SEPARATOR: the box's own top-shadow rows painted again under the
//      band, opaque — print's dark line — and the box's paper below it.
//
//   node scripts/build-mutate-frames.mjs                # → .frames-build
//   node scripts/build-mutate-frames.mjs --out <dir> [--masters <dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only m15mutate --write
//
// The sources are local copies of the PUBLISHED masters, each sha256-checked
// against lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR,
// .frames-cache — scripts/frames-fetch.mjs — or .frames-build). The output is
// gitignored: a master derived from a bucket master never enters git.
// Provenance → lib/cards/frame-sources.json.
//
// The WebP sibling's ALPHA must equal the PNG's exactly (the browser preview
// reads the WebP, the bake the PNG): the run decodes every WebP it wrote and
// refuses a difference.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP, describeSourceToneTable, toneSourceRegions } from "./lib/cc-frames.mjs";
import { MUTATE_RECIPE } from "./lib/mutate-2020.mjs";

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
const MUTATE_WEBP = { ...WEBP, alphaQuality: 100 };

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

async function raw(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${file}: ${info.width}×${info.height}, expected ${W}×${H}`);
  return data;
}
const luma = (d, o) => 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];

const { typeBar: BAR, box: BOX, band: BAND, separator: SEP, goldTypeBarTone: GOLD } = MUTATE_RECIPE;

// ---- the frame field (where m15 and m15artifact differ: never the bar) -----
const field = new Uint8Array(W * H);
for (const key of ["w", "u", "b", "r", "g", "m"]) {
  const a = await raw(published(`m15/${key}`).file);
  const b = await raw(published(`m15artifact/${key}`).file);
  for (let y = BAR.rows[0]; y <= BAR.rows[1]; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2]) + Math.abs(a[o + 3] - b[o + 3]) > 12) field[y * W + x] = 1;
    }
  }
}

/** The type bar's interior on one master: a flood fill from the seed through
 *  pixels lighter than the outline ink, within the bar's rows, never into
 *  the field. Returns the mask and each pixel's distance (px, ≤ ramp) from
 *  the nearest pixel outside it. */
function typeBarOf(data) {
  const inBar = new Uint8Array(W * H);
  const stack = [BAR.seed.y * W + BAR.seed.x];
  const ok = (i) => {
    const y = Math.floor(i / W);
    if (y < BAR.rows[0] || y > BAR.rows[1] || field[i] || inBar[i]) return false;
    return luma(data, i * 4) > BAR.inkLuma && data[i * 4 + 3] > 0;
  };
  if (!ok(stack[0])) throw new Error("the type bar's seed is not on the bar — the M15 master moved; look at the recipe again");
  let area = 0;
  while (stack.length) {
    const i = stack.pop();
    if (!ok(i)) continue;
    inBar[i] = 1;
    area++;
    const x = i % W;
    if (x > 0) stack.push(i - 1);
    if (x < W - 1) stack.push(i + 1);
    stack.push(i - W, i + W);
  }
  // Distance from the bar's edge, up to the ramp (a few BFS rings).
  const dist = new Uint8Array(W * H);
  let ring = [];
  for (let i = 0; i < W * H; i++) {
    if (!inBar[i]) continue;
    const x = i % W;
    if (!inBar[i - 1] || !inBar[i + 1] || !inBar[i - W] || !inBar[i + W] || x === 0 || x === W - 1) {
      dist[i] = 1;
      ring.push(i);
    }
  }
  for (let d = 2; d <= BAR.rampPx && ring.length; d++) {
    const next = [];
    for (const i of ring) {
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (inBar[j] && !dist[j]) {
          dist[j] = d;
          next.push(j);
        }
      }
    }
    ring = next;
  }
  return { inBar, dist, area };
}

/** The three cuts on a parent master's pixels. */
function mutateOf(data) {
  const out = Buffer.from(data);
  const { inBar, dist, area } = typeBarOf(data);
  const barAlpha = Math.round(255 * BAR.opacity);
  for (let i = 0; i < W * H; i++) {
    if (!inBar[i]) continue;
    const ramp = dist[i] ? Math.min(1, (dist[i] - 1) / (BAR.rampPx - 1)) : 1;
    const target = Math.round(255 - (255 - barAlpha) * ramp);
    out[i * 4 + 3] = Math.min(data[i * 4 + 3], target);
  }
  // The band: the box's interior from its top to the band's foot.
  for (let y = BOX.top; y <= BAND.bottom; y++) {
    for (let x = BOX.left; x <= BOX.right; x++) {
      const o = (y * W + x) * 4;
      out[o + 3] = Math.round(data[o + 3] * BAND.opacity);
    }
  }
  // The separator: the box's own top rows again, opaque.
  const rows = SEP.rows[1] - SEP.rows[0] + 1;
  for (let k = 0; k < rows; k++) {
    data.copy(out, ((SEP.top + k) * W + BOX.left) * 4, ((SEP.rows[0] + k) * W + BOX.left) * 4, ((SEP.rows[0] + k) * W + BOX.right + 1) * 4);
  }
  return { out, barArea: area };
}

// ---- the gold type bar, toned once on its source (m15/m) -------------------
const goldSource = await raw(published(GOLD.parent).file);
const { inBar: goldBar, area: goldArea } = typeBarOf(goldSource);
{
  // The recipe's `from` is the source bar as it is, read where print's was.
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = GOLD.read.rows[0]; y <= GOLD.read.rows[1]; y++) {
    for (let x = GOLD.read.x[0]; x <= GOLD.read.x[1]; x++) {
      const i = y * W + x;
      if (!goldBar[i]) continue;
      for (let c = 0; c < 3; c++) sum[c] += goldSource[i * 4 + c];
      n++;
    }
  }
  const mean = sum.map((v) => Math.round(v / n));
  if (mean.some((v, c) => Math.abs(v - GOLD.tone.from[c]) > 3)) {
    throw new Error(`goldTypeBarTone.from ${GOLD.tone.from.join(",")} is not ${GOLD.parent}'s bar (${mean.join(",")}) — read it again`);
  }
}
// The bar every gold-barred parent SHARES: inside m15/m's bar, where each of
// the other keys' parents is m15/m's pixel for pixel (a few levels of
// anti-aliasing at most). It leaves out only the bar's outline rows and ends,
// which the pair masters colour by their pair — the tone is the gold bar's,
// on its source, never one master's.
const goldParents = {};
for (const key of GOLD.keys) {
  if (key === GOLD.parent.split("/")[1]) continue;
  const parent = MUTATE_RECIPE.templates.m15mutate.from[key] ?? MUTATE_RECIPE.templates.m15mutate.from.default;
  goldParents[key] = await raw(published(`${parent}/${key}`).file);
}
const goldCoverage = new Uint8Array(W * H);
let sharedArea = 0;
for (let i = 0; i < W * H; i++) {
  if (!goldBar[i]) continue;
  const o = i * 4;
  const same = Object.values(goldParents).every(
    (d) => Math.abs(d[o] - goldSource[o]) + Math.abs(d[o + 1] - goldSource[o + 1]) + Math.abs(d[o + 2] - goldSource[o + 2]) <= 6,
  );
  if (same) {
    goldCoverage[i] = 255;
    sharedArea++;
  }
}
if (sharedArea / goldArea < 0.95) {
  throw new Error(`the gold parents share only ${sharedArea} of ${GOLD.parent}'s ${goldArea} bar pixels — not one bar`);
}
const goldToned = toneSourceRegions(goldSource, W, H, { type: goldCoverage }, { type: GOLD.tone });

/** A gold-barred parent (m, a pair) with the toned gold bar pasted in, over
 *  the bar they all share. */
function withGoldBar(data) {
  const out = Buffer.from(data);
  for (let i = 0; i < W * H; i++) {
    if (!goldCoverage[i]) continue;
    const o = i * 4;
    out[o] = goldToned[o];
    out[o + 1] = goldToned[o + 1];
    out[o + 2] = goldToned[o + 2];
  }
  return out;
}

async function write(template, key, out) {
  const png = path.join(outDir, template, `${key}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(png);
  const webp = png.replace(/\.png$/, ".webp");
  await image.clone().webp(MUTATE_WEBP).toFile(webp);
  const back = await raw(webp);
  for (let i = 0; i < W * H; i++) {
    if (back[i * 4 + 3] !== out[i * 4 + 3]) throw new Error(`${webp}: alpha differs from the PNG's at ${i % W},${Math.floor(i / W)} (${back[i * 4 + 3]} ≠ ${out[i * 4 + 3]})`);
  }
  return png;
}

const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
for (const [template, def] of Object.entries(MUTATE_RECIPE.templates)) {
  const colors = {};
  const sourceFiles = new Set(["w", "u", "b", "r", "g", "m"].flatMap((k) => [`m15/${k}.png`, `m15artifact/${k}.png`]));
  const barAreas = {};
  for (const key of [...def.keys, ...def.pairs]) {
    const parent = def.from[key] ?? def.from.default;
    const src = published(`${parent}/${key}`);
    sourceFiles.add(`${parent}/${key}.png`);
    const gold = GOLD.keys.includes(key);
    const parentData = await raw(src.file);
    const { out, barArea } = mutateOf(gold ? withGoldBar(parentData) : parentData);
    barAreas[key] = barArea;
    colors[key] = [
      `${parent}/${key}.png (published, sha256 ${src.sha.slice(0, 12)})`,
      ...(gold ? [`its type bar ${GOLD.parent}'s gold bar toned onto print (goldTypeBarTone: ${GOLD.tone.from.join(", ")} → ${GOLD.tone.to.join(", ")}, shifted)`] : []),
    ];
    if (!dryRun) {
      const png = await write(template, key, out);
      console.log(`wrote ${path.relative(process.cwd(), png)} (+ .webp, alpha equal) from ${parent}/${key}: type bar ${barArea} px`);
    } else {
      console.log(`${template}/${key} from ${parent}/${key}: type bar ${barArea} px`);
    }
  }
  provenance[template] = {
    source: "pipglyph",
    converter: "scripts/build-mutate-frames.mjs",
    derivedFrom: `the published m15/<key> and m15/<pair> masters (the silver m15artifact/c for c) of the frames bucket — themselves Card Conjurer imports: see "m15" and "m15artifact"`,
    output: `${W}x${H}, the parent's corners, webp q${WEBP.quality} with the PNG's alpha exactly`,
    recipe: {
      typeBar: `flood fill from ${BAR.seed.x},${BAR.seed.y} through luma > ${BAR.inkLuma} within rows ${BAR.rows[0]}..${BAR.rows[1]}, never into the frame field (m15/<k> vs m15artifact/<k> differ by more than 12, union over w u b r g m); alpha → 255 − (255 − ${Math.round(255 * BAR.opacity)}) × ramp, the ramp 0 at the bar's edge to 1 at ${BAR.rampPx} px in`,
      band: `alpha × ${BAND.opacity} inside ${BOX.left}..${BOX.right} x ${BOX.top}..${BAND.bottom}`,
      separator: `the box's rows ${SEP.rows[0]}..${SEP.rows[1]} (its top shadow) painted again at ${SEP.top}.., opaque, x ${BOX.left}..${BOX.right}`,
      barAreas,
      goldTypeBarTone: {
        keys: GOLD.keys,
        source: `${GOLD.parent}.png's type bar where every gold-barred parent shares it pixel for pixel (${sharedArea} of its ${goldArea} flood-filled px: the outline rows and ends the pairs colour by their pair left out), toned once and pasted into each key's parent`,
        tone: describeSourceToneTable({ type: GOLD.tone }).type,
        read: "print's bar read per card against the print (owner 2026-12-05): B = (P − 0.25·A) / 0.75 per text-free column of the bar (P rows 1200–1285, A the painting above the window's foot, rows 1120–1160), the median of 15 gold and two-colour printings (scripts/lib/mutate-2020.mjs MUTATE_MEASURED.goldTypeBar); m15's gold bar read 204, 184, 126 there, print 243, 238, 214",
      },
    },
    colors,
    sourceFiles: [...sourceFiles].sort(),
    notes: [
      "PipGlyph's own derivation (TODO 4.7's mutate; owner 2026-12-04, answers 1–9): the 2020 bordered mutate design is the M15 frame with a see-through type bar, a see-through mutate band at the top of the text box and the box's top edge again under it. Card Conjurer's 'Mutate' pack draws it on its older M15 drawing (title bar ~5 px, lower half 1–2 px off the published masters); every pixel here is a published master's.",
      "The numbers are scripts/lib/mutate-2020.mjs (the 60 paper printings measured 2026-12-04, design-backup/mutate/research); no scan and no Card Conjurer file is read by the build.",
      "The crown, the holofoil stamp's notch and the P/T plates are M15's own pieces (m15crown/*, m15holostamp/*, m15/pt/*): the frame's top and foot are m15's pixels.",
      "The GOLD type bar is toned onto print before any tick (owner 2026-12-05, #862's sheet 03): the gold and two-colour mutate prints draw the see-through bar pale and near-neutral (median 243, 238, 214 read per card against the print) where m15's gold bar (204, 184, 126) at 0.75 read gold-tan. Toned once on m15/m's bar and pasted into the m and the ten pair parents (recipe.goldTypeBarTone); the single-colour masters w u b r g c are untouched, byte for byte as before.",
    ],
  };
}
if (!dryRun) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
