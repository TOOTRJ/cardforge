#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-mdfc-walker-frames.mjs — the MODAL double-faced planeswalker bodies'
// masters (TODO 5.13c): PipGlyph's own derivation, the published m15pw
// masters with the published modal masters' housing and strip grafted onto
// them and, on the back, the bars darkened as the modal back darkens its
// own (the recipe and why: scripts/lib/mdfc-walker.mjs).
//
//   m15pwmdfcfront/<key>   m15pw + m15mdfcfront's housing (▲) and dark strip
//   m15pwmdfcback/<key>    m15pw, dark bars + m15mdfcback's housing (▲▼) and
//                          light strip
// keys: w u b r g m c and the ten split pairs (TODO 5.13g: a pair's base is
// the m15pw gold-split pair at the body's ramp, its pieces the modal pair
// master's); no crown.
//
//   node scripts/build-mdfc-walker-frames.mjs                # → .frames-build
//   node scripts/build-mdfc-walker-frames.mjs --out <dir> [--masters <dir>] [--only a,b] [--no-pairs]
//   npm run frames:publish -- --source .frames-build --only m15pwmdfcfront,m15pwmdfcback --write
//
// The sources are local copies of the PUBLISHED masters, each sha256-checked
// against lib/frames/frame-manifest.json (--masters, FRAMES_BUILD_DIR,
// .frames-cache — scripts/frames-fetch.mjs — or .frames-build); Card
// Conjurer's masks and modal pack come from the pinned commit (CC_CACHE,
// default ~/.cache/pipglyph-cc/<commit>). The output is gitignored and
// NEVER committed: it carries Card Conjurer pixels. Provenance →
// lib/cards/frame-sources.json.
//
// The run refuses a master that differs from the walker master outside the
// graft rects (and, on a back, the bars), one whose strip is not the modal
// master's own inside the published strip riders' cut (so those pieces lie
// on it 1:1), a drift of Card Conjurer's modal dark ratio from the data, and
// a WebP whose alpha is not its PNG's.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {
  CC_COMMIT,
  CC_RAW,
  MDFC_BACK_TONES,
  MDFC_STRIP_CUTS,
  SHIELD_BOX,
  WALKER_PAIR_MASK,
  WEBP,
  compositeLayers,
  cutThroughMask,
  stripRiderInterior,
  toRgba8,
  walkerPairLayers,
} from "./lib/cc-frames.mjs";
import { PAIR_RAMPS, blendPair, pairSides } from "./lib/pair-ramp.mjs";
import {
  BACK_BAR_RAMP_HI,
  BACK_BAR_RAMP_LO,
  CC_FLIPSIDE_MASK,
  CC_MODAL_FILE,
  CC_PW_TITLE_MASK,
  CC_PW_TYPE_MASK,
  DARK_RATIO_TOLERANCE,
  GRAFT_RECTS,
  H,
  HOUSING,
  KEYS,
  MDFC_WALKER_TEMPLATES,
  MODAL_DARK_RATIO,
  PAIR_KEYS,
  PAIR_RAMP_OF,
  RIM_BEND,
  STRIP,
  W,
  backBarGains,
  bendRim,
  borderLeftOfDrop,
  channelRatio,
  graftShifted,
  housingWeightAt,
  isPairKey,
  modalSourceOf,
  outsideGrafts,
  riderIdentity,
  stripWeightAt,
  toneBarsRgb,
  toneKeyOf,
  walkerBaseOf,
  withFlatLowerBand,
} from "./lib/mdfc-walker.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const only = flag("--only")?.split(",").filter(Boolean) ?? null;
const pairs = !args.includes("--no-pairs");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const BODY_WEBP = { ...WEBP, alphaQuality: 100 };

if (only) {
  const unknown = only.filter((t) => !MDFC_WALKER_TEMPLATES[t]);
  if (unknown.length) throw new Error(`unknown template(s) ${unknown.join(", ")}`);
}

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
  throw new Error(`no copy of ${rel}.png at the manifest's sha256 (${want.slice(0, 12)}) under ${sourceDirs.join(", ")}`);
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
const sha = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const rawCache = new Map();
async function raw(file) {
  if (rawCache.has(file)) return rawCache.get(file);
  const { data, info } = await sharp(file, { density: 300 })
    .resize(W, H, { fit: "fill", kernel: "lanczos3" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${file}: ${info.width}×${info.height}`);
  rawCache.set(file, data);
  return data;
}

// Card Conjurer's inputs: the walker's bar masks, the Flipside mask, and the
// strip riders' cut (5.1c: the mask's interior eroded and block-snapped).
const titleMaskFile = await ccFile(CC_PW_TITLE_MASK);
const typeMaskFile = await ccFile(CC_PW_TYPE_MASK);
const flipsideFile = await ccFile(CC_FLIPSIDE_MASK);
const barMasks = [await raw(titleMaskFile), await raw(typeMaskFile)];
const flipside = await raw(flipsideFile);
const flipsideAlpha = new Uint8Array(W * H);
for (let p = 0; p < W * H; p += 1) flipsideAlpha[p] = flipside[p * 4 + 3];
const riderCut = stripRiderInterior(flipside, W, H, MDFC_STRIP_CUTS.m15mdfcfront);
// The pairs' base (TODO 5.13g): Card Conjurer's walker Pinline, the rim the
// m15pw pair splits through; and the loyalty mask every key's shield is
// checked through (the profile draws m15pw's shield, a pair's m15pw's pair
// shield: the cut must be it to the byte).
const pinlineFile = await ccFile(WALKER_PAIR_MASK.pinline);
const pinline = await raw(pinlineFile);
const loyaltyMaskFile = await ccFile("img/frames/planeswalker/maskLoyalty.png");
const loyaltyMask = await raw(loyaltyMaskFile);

// The modal back's dark ratio, re-read on Card Conjurer's pack: the data
// must still be what the pack says.
const ratioSources = {};
for (const key of KEYS) {
  const frontFile = await ccFile(CC_MODAL_FILE(key, false));
  const backFile = await ccFile(CC_MODAL_FILE(key, true));
  const measured = channelRatio(await raw(frontFile), await raw(backFile));
  measured.forEach(({ median }, c) => {
    if (Math.abs(median - MODAL_DARK_RATIO[key][c]) > DARK_RATIO_TOLERANCE) {
      throw new Error(`the modal dark ratio of ${key} channel ${c} reads ${median.toFixed(3)} on Card Conjurer's pack; the data says ${MODAL_DARK_RATIO[key][c]}`);
    }
  });
  ratioSources[key] = [`cc:${CC_MODAL_FILE(key, false)}@${sha(frontFile).slice(0, 12)}`, `cc:${CC_MODAL_FILE(key, true)}@${sha(backFile).slice(0, 12)}`];
}

const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
const templates = Object.keys(MDFC_WALKER_TEMPLATES).filter((t) => !only || only.includes(t));
let written = 0;
for (const template of templates) {
  const def = MDFC_WALKER_TEMPLATES[template];
  const back = def.role === "back";
  const record = {
    source: "pipglyph",
    repo: "Investigamer/cardconjurer",
    commit: CC_COMMIT,
    converter: "scripts/build-mdfc-walker-frames.mjs",
    derivedFrom: `the published m15pw masters of the frames bucket (Card Conjurer imports: see "m15pw") with the published ${def.modal} masters' housing and flipside strip grafted in (Card Conjurer imports: see "${def.modal}")${back ? ", the bars darkened by Card Conjurer's modal back's own per-channel dark ratio times MDFC_BACK_TONES" : ""}`,
    output: "1500x2100, the walker master's corners, webp q90 with the PNG's alpha exactly",
    colors: {},
    changedPixels: {},
    sourceFiles: [],
  };
  const files = new Set();
  for (const key of [...KEYS, ...(pairs ? PAIR_KEYS : [])]) {
    const pair = isPairKey(key);
    const modalRel = modalSourceOf(template, key);
    const modal = published(modalRel);
    const piece = await raw(modal.file);
    let walker;
    let baseRel;
    let sources;
    let fileNames = null;
    if (pair) {
      // The m15pw gold-split pair at this body's ramp: the gold master whole,
      // the rim (Card Conjurer's walker Pinline) split between the two colour
      // masters — on the walker's own ramp the published m15pw/<pair>.
      const [a, b] = pairSides(key);
      const rampName = PAIR_RAMP_OF[template];
      const ramp = PAIR_RAMPS[rampName];
      const layers = walkerPairLayers(key, "split", (k) => `m15pw/${k}`, { ramp });
      const m = published(layers[0].src);
      const left = published(layers[1].src);
      const right = published(layers[1].right);
      walker = toRgba8(
        compositeLayers([{ data: await raw(m.file) }, { data: blendPair(await raw(left.file), await raw(right.file), W, H, layers[1].ramp), mask: pinline }], W, H),
      );
      if (rampName === "walkerRim" && !walker.equals(await raw(published(walkerBaseOf(key)).file))) {
        throw new Error(`${template}/${key}: the m15pw pair recomposed on the walker's ramp is not the published m15pw/${key}`);
      }
      baseRel = rampName === "walkerRim" ? walkerBaseOf(key) : `m15pw/${key} at ${rampName}`;
      sources = [
        `m15pw/m.png@${m.sha.slice(0, 12)} (whole)`,
        `(m15pw/${a}.png@${left.sha.slice(0, 12)} | m15pw/${b}.png@${right.sha.slice(0, 12)} across ${rampName} ${ramp[0]}→${ramp[1]} %W) through cc:${WALKER_PAIR_MASK.pinline}@${sha(pinlineFile).slice(0, 12)}${rampName === "walkerRim" ? ` (= m15pw/${key}.png, checked)` : ""}`,
        `${modalRel}.png@${modal.sha.slice(0, 12)} (housing, strip)`,
      ];
      fileNames = ["m15pw/m.png", `m15pw/${a}.png`, `m15pw/${b}.png`, `cc:${WALKER_PAIR_MASK.pinline}`, `${modalRel}.png`];
    } else {
      baseRel = walkerBaseOf(key);
      const base = published(baseRel);
      walker = await raw(base.file);
      sources = [`${baseRel}.png@${base.sha.slice(0, 12)}`, `${modalRel}.png@${modal.sha.slice(0, 12)} (housing, strip)`];
    }
    const toneKey = toneKeyOf(key);
    const changes = {};
    let out = Buffer.from(walker);
    if (back) {
      const gains = backBarGains(toneKey, MDFC_BACK_TONES);
      out = toneBarsRgb(out, barMasks, gains, BACK_BAR_RAMP_LO[toneKey], BACK_BAR_RAMP_HI);
      let toned = 0;
      for (let i = 0; i < out.length; i += 4) if (out[i] !== walker[i] || out[i + 1] !== walker[i + 1] || out[i + 2] !== walker[i + 2]) toned += 1;
      changes.bars = toned;
      sources.push(`cc:${CC_PW_TITLE_MASK}@${sha(titleMaskFile).slice(0, 12)} (mask)`, `cc:${CC_PW_TYPE_MASK}@${sha(typeMaskFile).slice(0, 12)} (mask)`, ...ratioSources[toneKey].map((s) => `${s} (dark ratio)`));
    }
    // The rim bent onto print first: the housing, grafted over it, covers
    // its red with the drop's own feathered edge.
    changes.rimBend = bendRim(out, walker);
    changes.housing = graftShifted(out, withFlatLowerBand(piece), GRAFT_RECTS.housing, HOUSING.dx, HOUSING.dy, housingWeightAt);
    changes.border = borderLeftOfDrop(out);
    changes.strip = graftShifted(out, piece, GRAFT_RECTS.strip, STRIP.dx, STRIP.dy, stripWeightAt(flipsideAlpha));
    sources.push(`cc:${CC_FLIPSIDE_MASK}@${sha(flipsideFile).slice(0, 12)} (mask)`);

    // Nothing moves outside the grafts (and a back's bars).
    const stray = outsideGrafts(out, walker, back ? barMasks : []);
    if (stray) throw new Error(`${template}/${key}: ${stray} px differ from ${baseRel} outside the grafts`);
    // The published strip riders lie on it 1:1.
    const riderMiss = riderIdentity(out, piece, riderCut);
    if (riderMiss) throw new Error(`${template}/${key}: ${riderMiss} px of the strip differ from ${modalRel} inside the riders' cut`);
    // A pair paints the GOLD tab (5.1d's split dress: the strip rider's own
    // key is `m`, mdfcStripOwnKey) — the gold master's to the byte there.
    if (pair) {
      const goldMiss = riderIdentity(out, await raw(published(modalSourceOf(template, "m")).file), riderCut);
      if (goldMiss) throw new Error(`${template}/${key}: ${goldMiss} px of the strip differ from the gold master's inside the riders' cut`);
    }
    // The shield the profile draws (m15pw/loyalty/<key>) is this master's cut.
    const shield = cutThroughMask(out, loyaltyMask, W, SHIELD_BOX);
    const theirs = await sharp(published(`m15pw/loyalty/${key}`).file).ensureAlpha().raw().toBuffer();
    if (!theirs.equals(shield)) throw new Error(`${template}/${key}: the shield differs from m15pw/loyalty/${key}, which the profile draws`);

    const pngFile = path.join(outDir, template, `${key}.png`);
    fs.mkdirSync(path.dirname(pngFile), { recursive: true });
    const image = sharp(out, { raw: { width: W, height: H, channels: 4 } });
    await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
    const webpFile = pngFile.replace(/\.png$/, ".webp");
    await image.clone().webp(BODY_WEBP).toFile(webpFile);
    // The WebP's alpha must equal the PNG's.
    const a = await sharp(pngFile).ensureAlpha().raw().toBuffer();
    const b = await sharp(webpFile).ensureAlpha().raw().toBuffer();
    for (let i = 3; i < a.length; i += 4) {
      if (a[i] !== b[i]) throw new Error(`${template}/${key}: WebP alpha differs from the PNG's at px ${(i - 3) / 4}`);
    }
    record.colors[key] = sources;
    record.changedPixels[key] = changes;
    for (const src of fileNames ?? sources.map((x) => x.replace(/@.*/, ""))) files.add(src);
    written++;
    console.log(`✓ ${template}/${key}  ${Object.entries(changes).map(([g, n]) => `${g} ${n}`).join(", ")}`);
  }
  record.transforms = [
    "native 1500x2100, no resample: the published m15pw master whole",
    back
      ? `its title and type bars (Card Conjurer's walker Title and Type masks) multiplied per channel by the modal back's dark ratio (MODAL_DARK_RATIO: Card Conjurer's modal back over its front, the bar face's median) times MDFC_BACK_TONES' bar gain, faded to ×1 between BACK_BAR_RAMP_LO (10 luma above the key's bar face) and ${BACK_BAR_RAMP_HI} luma`
      : null,
    `the ${def.modal} master's HOUSING moved (+${HOUSING.dx}, ${HOUSING.dy}) onto the walker's bar: the drop's disc (centre ${HOUSING.cx}, ${HOUSING.cy}, radius ${HOUSING.radius} — its rim band's outer edge), its tip (the band's measured left edge), and on the bar's rows its outline and concave shade to radius ${HOUSING.barRadius}, fading over ${HOUSING.barFeather} px; a premultiplied lerp`,
    `the lower band of the drop flat (its own colour, below row ${HOUSING.cy + HOUSING.flatBelowDy} within ${HOUSING.flatHalfWidth} px of the centre's column, r ${HOUSING.bandInner}–${HOUSING.radius}: the M15 frame's window corner sits there on the modal master)`,
    `the walker's left rim under the housing bent onto print BEFORE the housing (RIM_BEND: rows ${RIM_BEND.rows[0]}–${RIM_BEND.rows[1] - 1}, print's three parts row by row at its measured edges — the master's own silver ${RIM_BEND.sourceDy} rows lower, its own outline and red from its straight rim at row ${RIM_BEND.profileRow} — faded into the master over the last ${RIM_BEND.fadeRows} rows), and on rows ${RIM_BEND.borderRows[0]}–${RIM_BEND.borderRows[1] - 1} the border's black left of the drop (print's drop meets the border there)`,
    `the same master's flipside STRIP through ${CC_FLIPSIDE_MASK} on its own rows, and the box's foot under it left of the chevron (x 44–650 × y 1950–1976, the black bottom bar)`,
  ]
    .filter(Boolean)
    .join("; ");
  record.notes = [
    `${def.label}: the walker frame (m15pw) with the modal double-faced pieces where print has them — STX #156 Rowan // Will, STX #153 Mila // Lukka, KHM #114 Valki // Tibalt and their promos (research 2026-12-05, design-backup/dfc-walkers): the housing m15mdfc's moved (+1…+4, −27…−28), the strip on m15mdfc's rows (dy 0 ± 1, chevron tip ≈ 700)${back ? ", the bars dark (STX #153 b Lukka's red 100 luma, ours 98), the ability box the front's" : ""}`,
    "c = the see-through colourless walker (m15pw/c) with the see-through modal frame's pieces (m15mdfc*/c, TODO 5.11a) — a stand-in, no colourless modal walker was printed; no crown",
    pairs
      ? `the ten split pairs (TODO 5.13g, 2026-12-10; design-backup/walker-dfc-pairs): the same derivation over the m15pw gold-split pair recomposed at PAIR_RAMPS.${PAIR_RAMP_OF[template]} (${PAIR_RAMPS[PAIR_RAMP_OF[template]].join("→")} %W${back ? " — KHM #114 Tibalt and its prerelease, the only two-colour modal walker (tall, 5.13f), split wide: 43.0 / 50.6 / 58.2 %W at 10 / 50 / 90 %, the ▼ back's ramp" : " — no two-colour modal walker front was printed: as every walker front, the base m15pw/<pair> itself (checked)"}) with the modal pair master's housing (gold, its rim band the first colour, as KHM #114 prints it) and gold strip (the strip rider's own key m: the gold master's tab to the byte, checked)${back ? ", the bars toned as the gold back's (m's ratio and gain)" : ""}; no hybrid dress (none printed)`
      : null,
    `the strip's pixels inside the 5.1c rider cut are ${def.modal}'s own (checked by the run), so the published ${def.modal}/strip/<key> riders draw on these masters 1:1 — no pieces of their own`,
    "the loyalty shield is the walker master's, untouched: the profile draws m15pw/loyalty/<key> (a pair m15pw/loyalty/<pair>) — this master's cut to the byte (checked)",
  ].filter(Boolean);
  record.sourceFiles = [...files].sort();
  provenance[template] = record;
}
if (templates.length) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
}
console.log(`${written} masters → ${outDir}`);
