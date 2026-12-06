#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-mh2-sketch-layout-frames.mjs — the Modern Horizons 2 SKETCH showcase
// on two layouts (TODO 4.67's follow-ups): PipGlyph's OWN re-cut of the
// published sketch masters onto the published layout masters' geometry (the
// recipe and every number: scripts/lib/mh2-sketch-layouts.mjs).
//
//   mh2sketchaftermath/<w u b r g m c>   MH2 #376 Road // Ruin: the
//                        published mh2sketch/<k> re-cut onto the published
//                        aftermath/<k> geometry — the top half the sketch
//                        card with rows cut, the bottom half a sideways
//                        sketch card (its pieces' columns cut in the middle,
//                        turned a quarter), the layout master's outline
//   mh2sketchsaga/<w u b r g m c>        MH2 #380 Urza's Saga: the published
//                        mh2sketch/<k> (c: Card Conjurer's mh2/l.png, the
//                        pack's LAND frame, as #380 prints it) on the
//                        published saga/<k> geometry — the title bar and the
//                        type bar the sketch card's, the text column its
//                        paper turned, the ribbon the saga master's stripes
//                        and shading over the sketch field's ink
//   mh2sketchpw/<w u b r g m c, the ten pairs>   MH2 #363 / #367 / #368, the
//                        sketch walkers: the published mh2sketch/<k> (a pair
//                        the pack's hybrid mh2sketch/<pair>-h) re-cut onto
//                        the TALL walker's geometry, the published m15pw/m
//                        master's alpha with its rows re-mapped; and
//   mh2sketchpw/loyalty/<w u b r g m c>          the starting-loyalty plate:
//                        the published m15pw/loyalty/<k> with its luma
//                        inverted; and
//   mh2sketchpw/loyalty<up down naught>          the loyalty-cost badges:
//                        MSE's M15 badges (public/frames/m15pw) by rule D
//                        (sketchBadge: the face inverted, the ring at 0.6,
//                        a 2 px black line on both its sides)
//
//   node scripts/build-mh2-sketch-layout-frames.mjs                 # → .frames-build
//   node scripts/build-mh2-sketch-layout-frames.mjs --out <dir> [--masters <dir>] [--only aftermath|saga|walker] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only mh2sketchaftermath,mh2sketchsaga,mh2sketchpw --write
//
// The published masters are local copies, each sha256-checked against
// lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR, .frames-cache,
// .frames-build, or the shared frame store); Card Conjurer's land frame and
// saga masks come from the pinned commit (CC_CACHE, default
// ~/.cache/pipglyph-cc/<commit>) and are never published as they are. No
// scan is read. The output is gitignored and NEVER committed. Provenance →
// lib/cards/frame-sources.json. Each master's alpha must equal its layout
// master's (the window, the card corners); each WebP's ALPHA must equal its
// PNG's.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { CC_COMMIT, CC_RAW, WEBP } from "./lib/cc-frames.mjs";
import { frameObjectKey } from "./lib/frame-objects.mjs";
import {
  AFTERMATH_BAND,
  AFTERMATH_BOTTOM,
  AFTERMATH_TEMPLATE,
  AFTERMATH_TOP_ROWS,
  H,
  SAGA_BANNER_MASK,
  SAGA_OTHER_MASKS,
  SAGA_SKETCH,
  SAGA_SKETCH_SOURCE,
  SAGA_TEMPLATE,
  SKETCH_LAYOUT_KEYS,
  W,
  composeSketchAftermath,
  composeSketchSaga,
} from "./lib/mh2-sketch-layouts.mjs";
import {
  SKETCH_WALKER,
  TALL_SHIFT_PX,
  WALKER_BADGES,
  WALKER_KEYS,
  WALKER_PAIRS,
  WALKER_TEMPLATE,
  composeSketchWalker,
  sketchBadge,
  invertedShield,
  tallWalkerShape,
} from "./lib/mh2-sketch-walker.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const PARTS = ["aftermath", "saga", "walker"];
const parts = new Set(flag("--only")?.split(",").filter(Boolean) ?? PARTS);
for (const part of parts) if (!PARTS.includes(part)) throw new Error(`--only ${part}: known ${PARTS.join(", ")}`);
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const LAYOUT_WEBP = { ...WEBP, alphaQuality: 100 };
const store =
  process.env.PIPGLYPH_FRAMES_CACHE && process.env.PIPGLYPH_FRAMES_CACHE !== "off"
    ? path.resolve(process.env.PIPGLYPH_FRAMES_CACHE)
    : path.join(os.homedir(), ".cache", "pipglyph", "frames");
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
  const candidates = [...sourceDirs.map((dir) => path.join(dir, `${rel}.png`)), path.join(store, frameObjectKey(`${rel}.png`, want.slice(0, 12)))];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    if (sha(fs.readFileSync(file)) === want) return { file, sha: want };
  }
  throw new Error(`no copy of ${rel}.png at the manifest's sha256 (${want.slice(0, 12)}) — node scripts/frames-fetch.mjs`);
}

/** A Card Conjurer file at the pinned commit (the source cache). */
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
async function alphaPlane(file) {
  const data = await rgba(file);
  const plane = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i += 1) plane[i] = data[i * 4 + 3];
  return plane;
}

/** The master's alpha must be its layout master's, pixel for pixel. */
function checkAlpha(template, key, out, layout) {
  let bad = 0;
  for (let i = 3; i < out.length; i += 4) if (out[i] !== layout[i]) bad += 1;
  if (bad) throw new Error(`${template}/${key}: ${bad} px of alpha differ from the layout master's`);
}

async function write(template, key, out) {
  const pngFile = path.join(outDir, template, `${key}.png`);
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  const webpFile = pngFile.replace(/\.png$/, ".webp");
  await image.clone().webp(LAYOUT_WEBP).toFile(webpFile);
  const a = await sharp(pngFile).ensureAlpha().raw().toBuffer();
  const b = await sharp(webpFile).ensureAlpha().raw().toBuffer();
  for (let i = 3; i < a.length; i += 4) {
    if (a[i] !== b[i]) throw new Error(`${template}/${key}: WebP alpha differs from the PNG's at px ${(i - 3) / 4}`);
  }
}

/** A piece of its own size (the walker's loyalty plate). */
async function writePiece(folder, key, out, width, height) {
  const pngFile = path.join(outDir, folder, `${key}.png`);
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(out, { raw: { width, height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  const webpFile = pngFile.replace(/\.png$/, ".webp");
  await image.clone().webp(LAYOUT_WEBP).toFile(webpFile);
  const a = await sharp(pngFile).ensureAlpha().raw().toBuffer();
  const b = await sharp(webpFile).ensureAlpha().raw().toBuffer();
  for (let i = 3; i < a.length; i += 4) {
    if (a[i] !== b[i]) throw new Error(`${folder}/${key}: WebP alpha differs from the PNG's at px ${(i - 3) / 4}`);
  }
}

const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
let written = 0;

if (parts.has("aftermath")) {
  const record = {
    source: "pipglyph",
    repo: "Investigamer/cardconjurer",
    commit: CC_COMMIT,
    converter: "scripts/build-mh2-sketch-layout-frames.mjs",
    derivedFrom:
      'the published mh2sketch/<k> masters (Card Conjurer\'s \'Sketch Cards (MH2)\' pack through the importer: see "mh2sketch") re-cut onto the published aftermath/<k> geometry (Card Conjurer\'s \'Aftermath\' pack: see "aftermath") — every pixel the sketch master\'s, moved, never resampled (scripts/lib/mh2-sketch-layouts.mjs)',
    output: "1500x2100, the aftermath master's alpha (its windows, the card corners), webp q90 with the PNG's alpha exactly",
    recipe: {
      top: AFTERMATH_TOP_ROWS.map(({ from, to, dst }) => `sketch rows ${from}–${to - 1} → ${dst}–${dst + to - from - 1}`).join("; "),
      band: `rows ${AFTERMATH_BAND.from}–${AFTERMATH_BAND.to - 1} black (the part-colour seam at 1140)`,
      bottom: `turned a quarter (u = y − ${AFTERMATH_BOTTOM.y0}, v = ${AFTERMATH_BOTTOM.flip} − x): ${AFTERMATH_BOTTOM.bands
        .map((b) => `v ${b.v[0]}–${b.v[1] - 1} ← sketch row v${b.dy >= 0 ? "+" : "−"}${Math.abs(b.dy)} (${b.map})`)
        .join("; ")}; columns cut at u ${AFTERMATH_BOTTOM.maps.bar.split} (bar: +${AFTERMATH_BOTTOM.maps.bar.left} | +${AFTERMATH_BOTTOM.maps.bar.right}; body: +${AFTERMATH_BOTTOM.maps.body.left} | +${AFTERMATH_BOTTOM.maps.body.right}), cross-faded over ±${AFTERMATH_BOTTOM.maps.body.fade} px; the pieces' outline the aftermath master's; the bars' caps ringed in the key's rim colour (the sketch box foot's median); the side fields the sketch's own, ${-AFTERMATH_BOTTOM.sideFieldDy} rows up`,
    },
    colors: {},
    changedPixels: {},
    sourceFiles: [],
    notes: [
      "TODO 4.67 follow-up: the Modern Horizons 2 sketch showcase's aftermath card (MH2 #376 Road // Ruin, 2021) — Card Conjurer's sketch pack draws the regular frame only",
      "c = the sketch pack's artifact frame (mh2sketch/c), as the aftermath frame's own c is Card Conjurer's artifact frame: a render stand-in, never offered (no colourless aftermath is printed)",
      "the two halves in two colours (TODO 4.26, frame_style.partColor): the second half's master past the aftermath's seam (1140, in the black band) — Road // Ruin prints green over red",
    ],
  };
  const files = new Set();
  const shape = published("aftermath/w");
  const shapePx = await rgba(shape.file);
  files.add("aftermath/w.png");
  for (const key of SKETCH_LAYOUT_KEYS) {
    const sketch = published(`mh2sketch/${key}`);
    const layout = published(`aftermath/${key}`);
    const layoutPx = await rgba(layout.file);
    const { out, counts } = composeSketchAftermath(await rgba(sketch.file), shapePx);
    checkAlpha(AFTERMATH_TEMPLATE, key, out, layoutPx);
    record.colors[key] = [`mh2sketch/${key}.png@${sketch.sha.slice(0, 12)}`, `aftermath/${key}.png@${layout.sha.slice(0, 12)} (alpha)`, `aftermath/w.png@${shape.sha.slice(0, 12)} (the pieces' outline)`];
    record.changedPixels[key] = counts;
    files.add(`mh2sketch/${key}.png`).add(`aftermath/${key}.png`);
    if (!dryRun) {
      await write(AFTERMATH_TEMPLATE, key, out);
      written += 1;
    }
    console.log(`✓ ${AFTERMATH_TEMPLATE}/${key}  ${Object.entries(counts).map(([g, n]) => `${g} ${n}`).join("; ")}`);
  }
  record.sourceFiles = [...files].sort();
  provenance[AFTERMATH_TEMPLATE] = record;
}

if (parts.has("saga")) {
  const bannerFile = await ccFile(SAGA_BANNER_MASK);
  const banner = await alphaPlane(bannerFile);
  const others = [];
  const ccShas = { [SAGA_BANNER_MASK]: sha(fs.readFileSync(bannerFile)).slice(0, 12) };
  for (const rel of SAGA_OTHER_MASKS) {
    const file = await ccFile(rel);
    others.push(await alphaPlane(file));
    ccShas[rel] = sha(fs.readFileSync(file)).slice(0, 12);
  }
  const shape = published("saga/w");
  const shapePx = await rgba(shape.file);
  const record = {
    source: "pipglyph",
    repo: "Investigamer/cardconjurer",
    commit: CC_COMMIT,
    converter: "scripts/build-mh2-sketch-layout-frames.mjs",
    derivedFrom:
      'the published mh2sketch/<k> masters (Card Conjurer\'s \'Sketch Cards (MH2)\' pack through the importer: see "mh2sketch"; c = the pack\'s \'Land Frame\' mh2/l.png from the pinned commit, never published as it is) on the published saga/<k> geometry (see "saga"): the title bar and type bar the sketch card\'s, the text column its box paper turned, the ribbon the saga master\'s stripes and shading over the sketch field\'s ink, through Card Conjurer\'s saga masks (scripts/lib/mh2-sketch-layouts.mjs)',
    output: "1500x2100, the saga master's alpha (its window, the card corners), webp q90 with the PNG's alpha exactly",
    recipe: {
      title: `sketch rows 0–${SAGA_SKETCH.titleRows - 1} as drawn`,
      typeBar: `sketch rows ${SAGA_SKETCH.typeBar.from}–${SAGA_SKETCH.typeBar.to - 1} → ${SAGA_SKETCH.typeBar.dst}–${SAGA_SKETCH.typeBar.dst + SAGA_SKETCH.typeBar.to - SAGA_SKETCH.typeBar.from - 1}`,
      foot: `rows ${SAGA_SKETCH.foot.from}+: the sketch's right field (x ${SAGA_SKETCH.field.cols.join("–")}) turned a quarter, through saga/w's rounded foot`,
      body: `rows ${SAGA_SKETCH.body.from}–${SAGA_SKETCH.body.to - 1}: the sides the sketch's own (rows mirrored within ${SAGA_SKETCH.sides.rows.join("–")}); the text column x ${SAGA_SKETCH.paper.x0}–${SAGA_SKETCH.paper.x1 - 1} the sketch box's paper turned (its rows ${SAGA_SKETCH.paper.rows.join("–")} across, its columns ${SAGA_SKETCH.paper.cols[1]} → ${SAGA_SKETCH.paper.cols[0]} down, tiled with a ${SAGA_SKETCH.paper.fade} px cross-fade); its right edge x ${SAGA_SKETCH.divider.x0}–${SAGA_SKETCH.divider.x1 - 1} the sketch box's right edge (+${SAGA_SKETCH.divider.dx})`,
      ribbon: `Card Conjurer's Banner mask (and the curl beside it: x ${58}–${114}, rows 237–699 outside the Frame, Text and Pinline masks): the saga master's stripes (≤ ${SAGA_SKETCH.ribbon.stripe} px from the mask's edge) as drawn; the body the sketch field's ink (luma p${SAGA_SKETCH.ribbon.ink.join("–p")}) × the master's shading (luma over its body's median, ≤ ${SAGA_SKETCH.ribbon.shadeMax}) × the paper's grain (×${SAGA_SKETCH.ribbon.grainGain}, held to ${SAGA_SKETCH.ribbon.grain.join("–")})`,
    },
    colors: {},
    changedPixels: {},
    sourceFiles: [],
    notes: [
      "TODO 4.67 follow-up: the Modern Horizons 2 sketch showcase's saga (MH2 #380 Urza's Saga, 2021) — Card Conjurer's sketch pack draws the regular frame only",
      "c = the sketch pack's warm-grey LAND frame (mh2/l.png), as #380 prints it and as the saga frame's own c is the land frame (the only printed colourless saga is a land); untoned — one print is no median (MH2_PRINT_TONES' rule)",
      "no crown, no two-colour pairs: no legendary or two-colour sketch saga is printed (a two-colour card draws the gold m master)",
      `Card Conjurer's saga masks at the pinned commit: ${Object.entries(ccShas).map(([rel, s]) => `${rel}@${s}`).join(", ")}`,
    ],
  };
  const files = new Set(["saga/w.png", `cc:${SAGA_BANNER_MASK}`, ...SAGA_OTHER_MASKS.map((rel) => `cc:${rel}`)]);
  for (const key of SKETCH_LAYOUT_KEYS) {
    const src = SAGA_SKETCH_SOURCE[key];
    let sketchFile;
    let sketchRef;
    if (src.published) {
      const p = published(src.published);
      sketchFile = p.file;
      sketchRef = `${src.published}.png@${p.sha.slice(0, 12)}`;
      files.add(`${src.published}.png`);
    } else {
      sketchFile = await ccFile(src.cc);
      sketchRef = `cc:${src.cc}@${sha(fs.readFileSync(sketchFile)).slice(0, 12)}`;
      files.add(`cc:${src.cc}`);
    }
    const layout = published(`saga/${key}`);
    const layoutPx = await rgba(layout.file);
    const { out, counts } = composeSketchSaga(await rgba(sketchFile), layoutPx, banner, shapePx, others);
    checkAlpha(SAGA_TEMPLATE, key, out, layoutPx);
    record.colors[key] = [sketchRef, `saga/${key}.png@${layout.sha.slice(0, 12)} (the ribbon's stripes and shading, the alpha)`];
    record.changedPixels[key] = counts;
    files.add(`saga/${key}.png`);
    if (!dryRun) {
      await write(SAGA_TEMPLATE, key, out);
      written += 1;
    }
    console.log(`✓ ${SAGA_TEMPLATE}/${key}  ${Object.entries(counts).map(([g, n]) => `${g} ${n}`).join("; ")}`);
  }
  record.sourceFiles = [...files].sort();
  provenance[SAGA_TEMPLATE] = record;
}

if (parts.has("walker")) {
  const record = {
    source: "pipglyph",
    repo: "Investigamer/cardconjurer",
    commit: CC_COMMIT,
    converter: "scripts/build-mh2-sketch-layout-frames.mjs",
    derivedFrom:
      'the published mh2sketch/<k> masters (Card Conjurer\'s \'Sketch Cards (MH2)\' pack through the importer: see "mh2sketch"; a pair the pack\'s HYBRID pair master mh2sketch/<pair>-h) re-cut onto the TALL walker\'s geometry — the published m15pw/m master\'s alpha with its rows re-mapped (Card Conjurer\'s \'Planeswalker\' pack: see "m15pw") — every pixel the sketch master\'s, moved, never resampled; the starting-loyalty shield the published m15pw/loyalty/<k> piece with its luma inverted (scripts/lib/mh2-sketch-walker.mjs)',
    output:
      "1500x2100, the tall walker shape's alpha (the m15pw master's rows re-mapped: tallWalkerShape), webp q90 with the PNG's alpha exactly; loyalty/<k> 240x154, the m15pw shield piece's alpha, its luma inverted",
    recipe: {
      shape: `the m15pw/m master's rows re-mapped: rows < ${SKETCH_WALKER.window.from} as they are; the window ${SKETCH_WALKER.window.from}–${SKETCH_WALKER.window.to - 1} ← m15pw ${SKETCH_WALKER.regular.windowTop}–${SKETCH_WALKER.regular.typeBarTop - 1} at even steps; the type bar and the box's top curve ${SKETCH_WALKER.typeBar.from}–${SKETCH_WALKER.regular.boxCurveEnd - TALL_SHIFT_PX - 1} ← +${TALL_SHIFT_PX}; the box's straight rows ← m15pw ${SKETCH_WALKER.regular.straightRow}; rows ≥ ${SKETCH_WALKER.regular.shieldTop} as they are (the shield, the box's sweep, the foot)`,
      title: SKETCH_WALKER.title.map(({ to, dy }) => `rows to ${to - 1} ← sketch +${dy}`).join("; "),
      window: `rows ${SKETCH_WALKER.window.from}–${SKETCH_WALKER.window.to - 1}: per row the sketch's window edge (x ${SKETCH_WALKER.edges.window.left.join("–")} | ${SKETCH_WALKER.edges.window.right.join("–")}, sketch rows ${SKETCH_WALKER.window.sketchRows.join("–")}) against the shape's see-through run, the side field beyond`,
      typeBar: `rows ${SKETCH_WALKER.typeBar.from}–${SKETCH_WALKER.typeBar.to - 1} ← sketch +${SKETCH_WALKER.typeBar.dy}`,
      box: `rows ${SKETCH_WALKER.box.from}–${SKETCH_WALKER.box.to - 1}: per row the sketch's box edge (x ${SKETCH_WALKER.edges.box.left.join("–")} | ${SKETCH_WALKER.edges.box.right.join("–")}, sketch rows ${SKETCH_WALKER.box.sketchRows.join("–")}) against the shape's run; from row ${SKETCH_WALKER.sweepFrom} the shape's own black kept`,
      foot: `rows ≥ ${SKETCH_WALKER.foot.from}: where the shape paints, sketch +${SKETCH_WALKER.foot.dy} to sketch row ${SKETCH_WALKER.foot.lastSketchRow}, the side field below it; black elsewhere`,
      field: `the sketch's side field x ${SKETCH_WALKER.field.cols.join("–")} tiled along the row (a ${SKETCH_WALKER.field.fade} px cross-fade, each repeat ${SKETCH_WALKER.field.rowStep} rows further down) — a mirror drew its strokes into V's`,
      shield: `the m15pw/loyalty/<plate key> piece, its luma inverted (white face, dark rim), over the master at ${SKETCH_WALKER.shield.x}, ${SKETCH_WALKER.shield.y}`,
    },
    colors: {},
    changedPixels: {},
    sourceFiles: [],
    notes: [
      "TODO 4.67 follow-up (owner 2026-12-05: the walker rule lifted): the Modern Horizons 2 sketch showcase's planeswalkers (MH2 #363 Dakkon, Shadow Slayer; #367 Geyadrone Dihada; #368 Grist, the Hunger Tide, 2021) — Card Conjurer's sketch pack draws the regular frame only",
      "the TALL walker: all three print a static ability over three loyalty rows on the type bar and box 138 px above the regular walker's (TALL_WALKER_SHIFT_PCT); no bordered tall walker master is published, so the shape is m15pw's alpha with its rows re-mapped",
      "the pairs (two-colour dress, opt-in per card) are the pack's HYBRID pair masters: #368 Grist ({1}{B}{G}, gold) prints white bars over a black | green field, the hybrid master's drawing",
      "c = the sketch pack's colourless frame (mh2sketch/c) on the opaque shape: a render stand-in (no colourless walker is printed)",
    ],
  };
  const files = new Set();
  const shape = published("m15pw/m");
  const shapePx = tallWalkerShape(await rgba(shape.file));
  files.add("m15pw/m.png");
  for (const key of [...WALKER_KEYS, ...WALKER_PAIRS]) {
    const pair = WALKER_PAIRS.includes(key);
    const sketch = published(pair ? `mh2sketch/${key}-h` : `mh2sketch/${key}`);
    const plateKey = pair ? "m" : key;
    const piece = published(`m15pw/loyalty/${plateKey}`);
    const { data: piecePx, info } = await sharp(piece.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { out, counts } = composeSketchWalker(await rgba(sketch.file), shapePx, invertedShield(piecePx), [info.width, info.height]);
    checkAlpha(WALKER_TEMPLATE, key, out, shapePx);
    record.colors[key] = [
      `${pair ? `mh2sketch/${key}-h` : `mh2sketch/${key}`}.png@${sketch.sha.slice(0, 12)}`,
      `m15pw/m.png@${shape.sha.slice(0, 12)} (the shape)`,
      `m15pw/loyalty/${plateKey}.png@${piece.sha.slice(0, 12)} (the shield, inverted)`,
    ];
    record.changedPixels[key] = counts;
    files.add(`${pair ? `mh2sketch/${key}-h` : `mh2sketch/${key}`}.png`).add(`m15pw/loyalty/${plateKey}.png`);
    if (!dryRun) {
      await write(WALKER_TEMPLATE, key, out);
      written += 1;
    }
    console.log(`✓ ${WALKER_TEMPLATE}/${key}  ${Object.entries(counts).map(([g, n]) => `${g} ${n}`).join("; ")}`);
  }
  // The starting-loyalty plate the renderers draw above the stripes: the
  // same inverted shield, per colour key (the plate's key: a pair's is "m").
  for (const key of WALKER_KEYS) {
    const piece = published(`m15pw/loyalty/${key}`);
    const { data: piecePx, info } = await sharp(piece.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const plate = invertedShield(piecePx);
    record.colors[`loyalty/${key}`] = [`m15pw/loyalty/${key}.png@${piece.sha.slice(0, 12)} (luma inverted)`];
    if (!dryRun) {
      await writePiece(`${WALKER_TEMPLATE}/loyalty`, key, plate, info.width, info.height);
      written += 1;
    }
    console.log(`✓ ${WALKER_TEMPLATE}/loyalty/${key}`);
  }
  // The loyalty-cost badges (4.5b b3, loyaltyRows.badgeSet): print's WHITE
  // badges with black digits — MSE's M15 badges (git: public/frames/m15pw)
  // by rule D (sketchBadge: the face inverted, the ring at 0.6, a 2 px black
  // line on both its sides), the same geometry (LOYALTY_BADGE_ART).
  for (const name of WALKER_BADGES) {
    const file = path.join("public/frames/m15pw", `${name}.png`);
    const bytes = fs.readFileSync(file);
    const { data: piecePx, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    record.colors[name] = [`public/frames/m15pw/${name}.png@${sha(bytes).slice(0, 12)} (rule D: the face inverted, the ring at 0.6, 2 px black lines either side of it)`];
    files.add(`public/frames/m15pw/${name}.png`);
    if (!dryRun) {
      await writePiece(WALKER_TEMPLATE, name, sketchBadge(piecePx, info.width, info.height), info.width, info.height);
      written += 1;
    }
    console.log(`✓ ${WALKER_TEMPLATE}/${name}`);
  }
  record.sourceFiles = [...files].sort();
  provenance[WALKER_TEMPLATE] = record;
}

if (!dryRun) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
}
console.log(`${written} masters → ${outDir}`);
