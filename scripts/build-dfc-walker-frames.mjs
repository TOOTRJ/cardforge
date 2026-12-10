#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-dfc-walker-frames.mjs — the TRANSFORM planeswalker bodies' masters
// and the spark family's riders (TODO 5.13b): PipGlyph's own derivation, the
// published m15pw masters with Card Conjurer's walker 'Transform (Front)'
// pieces grafted in, dark bars toned through its masks, the published
// m15dfcback's ▼ well moved onto print (the recipe and why:
// scripts/lib/dfc-walker.mjs).
//
//   m15pwdfcfront/<key>        the icon well (left) + the rim notch
//   m15pwdfcbackspark/<key>    the icon well, LIGHT bars (owner Q2)
//   m15pwdfcbackleft/<key>     the icon well, DARK bars
//   m15pwdfcback/<key>         DARK bars, the ▼ well (right)
//   <template>/loyalty/<key>   each body's loyalty shield, cut as m15pw's
//   <template>/<pair>          the two-colour pairs (TODO 5.13g): the body's
//                              gold master with its rim split between its
//                              two colour masters (scripts/lib/dfc-walker.mjs
//                              "The PAIRS")
//   m15pwdfcfront/loyalty/<pair>  the front's pair shields (a back's are m15pw's)
//   dfcicon/spark/<key>        the front's spark on a disc toned per colour
//   dfcicon/planeswalker/print the back's planeswalker glyph as printed
// keys: w u b r g m and the ten pairs (the riders' spark also `a`, the
// artifact stand-in of the bodies that dress one).
//
//   node scripts/build-dfc-walker-frames.mjs                # → .frames-build
//   node scripts/build-dfc-walker-frames.mjs --out <dir> [--masters <dir>] [--only a,b] [--no-riders] [--no-pairs]
//
// The pairs are composited from the PUBLISHED body masters (sha-checked), so
// a run that changes a one-colour master publishes it before its pairs are
// built again.
//   npm run frames:publish -- --source .frames-build --only m15pwdfcfront,…,dfcicon --write
//
// The m15pw / m15dfcback sources are local copies of the PUBLISHED masters,
// each sha256-checked against lib/frames/frame-manifest.json (--masters,
// FRAMES_BUILD_DIR, .frames-cache — scripts/frames-fetch.mjs — or
// .frames-build); Card Conjurer's files come from the pinned commit
// (CC_CACHE, default ~/.cache/pipglyph-cc/<commit>). The output is
// gitignored and NEVER committed: it carries Card Conjurer pixels.
// Provenance → lib/cards/frame-sources.json.
//
// Every WebP's ALPHA must equal its PNG's exactly, and no graft may leave a
// step at its edge (seamCount): the run refuses either.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { CC_COMMIT, CC_RAW, DFC_BACK_TONES, WEBP, compositeLayers, cutThroughMask, toRgba8, walkerPairLayers } from "./lib/cc-frames.mjs";
import { PAIR_RAMPS, blendPair, pairSides } from "./lib/pair-ramp.mjs";
import {
  CC_WALKER,
  DFC_WALKER_TEMPLATES,
  H,
  NOTCH_RECT,
  PAIR_RAMP_OF,
  PAIR_RIM_PIECES,
  PLANESWALKER_GLYPH,
  RIM_MASK_FEATHER,
  RIDER_SIZE,
  SHIELD_BOX,
  SPARK_DISC_TINTS,
  SPARK_GLYPH,
  SPARK_RIDER_KEYS,
  SPARK_TINT_RADIUS,
  V_DISC,
  W,
  WALKER_KEYS,
  WALKER_PAIR_KEYS,
  WELL_RECT,
  applyMap,
  composeRider,
  darkGains,
  glyphAlpha,
  glyphBoxCanvas,
  graftMap,
  graftMirroredWell,
  inRects,
  mirrorX,
  paintVDisc,
  pairRimMask,
  seamCount,
  toneThroughMask,
  washNotch,
} from "./lib/dfc-walker.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const only = flag("--only")?.split(",").filter(Boolean) ?? null;
const riders = !args.includes("--no-riders") && (!only || only.includes("dfcicon"));
const pairs = !args.includes("--no-pairs");
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const PROVENANCE = "lib/cards/frame-sources.json";
const MANIFEST = JSON.parse(fs.readFileSync("lib/frames/frame-manifest.json", "utf8")).files;
const BODY_WEBP = { ...WEBP, alphaQuality: 100 };

if (only) {
  const unknown = only.filter((t) => !DFC_WALKER_TEMPLATES[t] && t !== "dfcicon");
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
/** A file as W × H raw RGBA (Card Conjurer's walker files are native
 *  1500 × 2100: no resample; an SVG mask is rasterised at that size). */
async function raw(file) {
  if (rawCache.has(file)) return rawCache.get(file);
  const { data, info } = await sharp(file, { density: 72 })
    .resize(W, H, { fit: "fill", kernel: "lanczos3" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${file}: ${info.width}×${info.height}`);
  rawCache.set(file, data);
  return data;
}

/** Write a PNG + its WebP sibling; the WebP's alpha must be the PNG's. */
async function writePair(bytes, width, height, pngFile) {
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(bytes, { raw: { width, height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  const webpFile = pngFile.replace(/\.png$/, ".webp");
  await image.clone().webp(BODY_WEBP).toFile(webpFile);
  const a = await sharp(pngFile).ensureAlpha().raw().toBuffer();
  const b = await sharp(webpFile).ensureAlpha().raw().toBuffer();
  for (let i = 3; i < a.length; i += 4) {
    if (a[i] !== b[i]) throw new Error(`${pngFile}: WebP alpha differs from the PNG's at px ${(i - 3) / 4}`);
  }
}

const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
const templates = Object.keys(DFC_WALKER_TEMPLATES).filter((t) => !only || only.includes(t));
let written = 0;

const loyaltyMaskFile = await ccFile(CC_WALKER.loyalty);
const loyaltyMask = await raw(loyaltyMaskFile);
// The pairs' rim masks (TODO 5.13g): the regular walker Pinline and the
// walker transform pack's own pinlines (scripts/lib/dfc-walker.mjs
// PAIR_RIM_PIECES); the bars' masks a back's dark tone went through (the
// pair is the m15pw pair at the body's ramp everywhere else — checked).
const pairInputs = pairs
  ? {
      regular: await raw(await ccFile(CC_WALKER.regularPinline)),
      piece: { pinline: await raw(await ccFile(CC_WALKER.pinline)), pinlineFront: await raw(await ccFile(CC_WALKER.pinlineFront)) },
      title: await raw(await ccFile(CC_WALKER.titleWithWell)),
      type: await raw(await ccFile(CC_WALKER.type)),
    }
  : null;
const maskSha = pairs ? Object.fromEntries(await Promise.all(["regularPinline", "pinline", "pinlineFront"].map(async (k) => [k, sha(await ccFile(CC_WALKER[k])).slice(0, 12)]))) : {};
for (const template of templates) {
  const def = DFC_WALKER_TEMPLATES[template];
  const record = {
    source: "pipglyph",
    repo: "Investigamer/cardconjurer",
    commit: CC_COMMIT,
    converter: "scripts/build-dfc-walker-frames.mjs",
    derivedFrom:
      "the published m15pw masters of the frames bucket (Card Conjurer imports: see \"m15pw\") with pieces of Card Conjurer's walker 'Transform (Front)' pack grafted in (the icon well, the rim notch), the bars toned dark through its masks, and on the ▼ back the front's well mirrored with the published m15dfcback's ▼ disc in it",
    output: `1500x2100, m15pw's corners, webp q90 with the PNG's alpha exactly; ${def.ownShield ? "loyalty/<key>.png the shield cut through maskLoyalty.png at SHIELD_BOX, as m15pw's" : "no shield of its own: the cut is m15pw's loyalty/<key>.png to the byte (checked), which the profile draws"}`,
    colors: {},
    changedPixels: {},
    sourceFiles: [],
  };
  const files = new Set();
  for (const key of WALKER_KEYS) {
    const base = published(`m15pw/${key}`);
    const pw = await raw(base.file);
    const out = Buffer.from(pw);
    const sources = [`m15pw/${key}.png@${base.sha.slice(0, 12)}`];
    const changes = {};
    const seamMaps = [];
    const regFile = await ccFile(CC_WALKER.regular(key));
    const frontFile = await ccFile(CC_WALKER.front(key));
    const regular = await raw(regFile);
    const front = await raw(frontFile);
    if (def.well || def.notch) {
      sources.push(`cc:${CC_WALKER.front(key)}@${sha(frontFile).slice(0, 12)}`, `cc:${CC_WALKER.regular(key)}@${sha(regFile).slice(0, 12)} (the difference)`);
    }
    // 1. The front pack's pieces, where it differs from the regular frame.
    if (def.well) {
      const map = graftMap(front, regular, pw, WELL_RECT);
      changes.well = applyMap(out, front, map);
      seamMaps.push(["well", map]);
    }
    if (def.notch) {
      const map = graftMap(front, regular, pw, NOTCH_RECT);
      changes.notch = applyMap(out, front, map);
      seamMaps.push(["notch", map]);
      // …its interior the box's wash (the window cut into the point).
      changes.notchWash = washNotch(out, pw);
    }
    // 2. The ▼ well: the front's left well mirrored onto the right end.
    if (def.vWell) {
      const frameFile = await ccFile(CC_WALKER.frameFront);
      sources.push(
        `cc:${CC_WALKER.front(key)}@${sha(frontFile).slice(0, 12)} (the well, mirrored)`,
        `cc:${CC_WALKER.regular(key)}@${sha(regFile).slice(0, 12)} (the difference, mirrored)`,
        `cc:${CC_WALKER.frameFront}@${sha(frameFile).slice(0, 12)} (frame mask, mirrored)`,
      );
      const { map, count } = graftMirroredWell(out, pw, front, regular, await raw(frameFile));
      changes.vWell = count;
      seamMaps.push(["vWell", map]);
    }
    // 3. The dark bars: Card Conjurer's own dark ratio × the backs' tone
    //    onto print, through its title mask with the well's concave cut
    //    (mirrored for the ▼ back) and the regular type mask.
    if (def.dark) {
      const gains = darkGains(key, DFC_BACK_TONES[key].bars);
      const titleFile = await ccFile(CC_WALKER.titleWithWell);
      const typeFile = await ccFile(CC_WALKER.type);
      sources.push(
        `cc:${CC_WALKER.titleWithWell}@${sha(titleFile).slice(0, 12)} (title mask${def.dark === "right" ? ", mirrored" : ""})`,
        `cc:${CC_WALKER.type}@${sha(typeFile).slice(0, 12)} (type mask)`,
      );
      const title = await raw(titleFile);
      changes.title = toneThroughMask(out, def.dark === "right" ? mirrorX(title) : title, gains);
      changes.type = toneThroughMask(out, await raw(typeFile), gains);
    }
    // 4. The ▼ disc in the ▼ well.
    if (def.vWell) {
      const v = published(`m15dfcback/${key}`);
      sources.push(`m15dfcback/${key}.png@${v.sha.slice(0, 12)} (the ▼ disc, moved up ${V_DISC.from[1] - V_DISC.centre[1]} px)`);
      changes.vDisc = paintVDisc(out, await raw(v.file));
    }
    // No step at any graft's edge.
    for (const [name, map] of seamMaps) {
      const seams = seamCount(out, pw, map);
      if (seams > 0) throw new Error(`${template}/${key}: ${seams} px of seam at the ${name} graft's edge`);
      changes[`${name}Seams`] = seams;
    }
    await writePair(out, W, H, path.join(outDir, template, `${key}.png`));
    // The loyalty shield, cut through Card Conjurer's mask as m15pw's: the
    // front's own (the notch's black beside it); a back's must be m15pw's
    // to the byte — its profile draws m15pw's.
    const shield = cutThroughMask(out, loyaltyMask, W, SHIELD_BOX);
    if (def.ownShield) {
      await writePair(shield, SHIELD_BOX.width, SHIELD_BOX.height, path.join(outDir, template, "loyalty", `${key}.png`));
    } else {
      const theirs = await sharp(published(`m15pw/loyalty/${key}`).file).ensureAlpha().raw().toBuffer();
      if (!theirs.equals(shield)) throw new Error(`${template}/${key}: the shield differs from m15pw's — a back draws m15pw's`);
    }
    record.colors[key] = sources;
    record.changedPixels[key] = changes;
    for (const src of sources) files.add(src.replace(/@.*/, ""));
    written += 1;
    console.log(`✓ ${template}/${key}  ${Object.entries(changes).map(([g, n]) => `${g} ${n}`).join(", ")}`);
  }
  // The PAIRS (TODO 5.13g): the walker pairs' recipe (walkerPairLayers,
  // #892) over this body's own PUBLISHED masters — the gold master whole,
  // the rim split between the two colour masters through the body's rim
  // mask (the walker Pinline with the transform pack's own in the pieces'
  // rects, feathered) across the body's ramp.
  if (pairs) {
    const pieces = PAIR_RIM_PIECES[template];
    const pieceMask = pieces.mirror ? mirrorX(pairInputs.piece[pieces.mask]) : pairInputs.piece[pieces.mask];
    const rim = pairRimMask(pairInputs.regular, pieceMask, pieces.rects);
    const rampName = PAIR_RAMP_OF[template];
    const ramp = PAIR_RAMPS[rampName];
    // What a dark back's tone touched (its bars): excluded from the
    // m15pw-pair check below, with the pieces' rects.
    const toned = def.dark ? [def.dark === "right" ? mirrorX(pairInputs.title) : pairInputs.title, pairInputs.type] : [];
    const rectMap = new Uint8Array(W * H);
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (inRects(x, y, pieces.rects)) rectMap[y * W + x] = 1;
    for (const pair of WALKER_PAIR_KEYS) {
      const [a, b] = pairSides(pair);
      const layers = walkerPairLayers(pair, "split", (k) => `${template}/${k}`, { ramp, pinline: "rim" });
      const masters = Object.fromEntries(["m", a, b].map((k) => [k, published(`${template}/${k}`)]));
      const load = async (rel) => raw(masters[rel.slice(template.length + 1)].file);
      const gold = await load(layers[0].src);
      const lerp = blendPair(await load(layers[1].src), await load(layers[1].right), W, H, layers[1].ramp);
      const out = toRgba8(compositeLayers([{ data: gold }, { data: lerp, mask: rim }], W, H));
      // 1. No step where the rim's mask switches to the pieces' (the same
      //    pair through the regular Pinline alone is the reference).
      const plain = toRgba8(compositeLayers([{ data: gold }, { data: lerp, mask: pairInputs.regular }], W, H));
      const seams = seamCount(out, plain, rectMap);
      if (seams > 0) throw new Error(`${template}/${pair}: ${seams} px of seam where the rim's mask switches`);
      // 2. Everywhere but the pieces' rects and a back's toned bars, the m15pw
      //    pair at the body's ramp — m15pw/<pair> itself on the walker's.
      const pw = Object.fromEntries(await Promise.all(["m", a, b].map(async (k) => [k, await raw(published(`m15pw/${k}`).file)])));
      const pwPair = toRgba8(compositeLayers([{ data: pw.m }, { data: blendPair(pw[a], pw[b], W, H, ramp), mask: pairInputs.regular }], W, H));
      if (rampName === "walkerRim" && !pwPair.equals(await raw(published(`m15pw/${pair}`).file))) {
        throw new Error(`m15pw/${pair}: the walker pair recomposed from the published masters is not the published pair`);
      }
      let stray = 0;
      let rimPx = 0;
      for (let p = 0; p < W * H; p += 1) {
        const o = p * 4;
        if (out[o] !== gold[o] || out[o + 1] !== gold[o + 1] || out[o + 2] !== gold[o + 2] || out[o + 3] !== gold[o + 3]) rimPx += 1;
        if (rectMap[p] || toned.some((m) => m[o + 3] > 0)) continue;
        if (out[o] !== pwPair[o] || out[o + 1] !== pwPair[o + 1] || out[o + 2] !== pwPair[o + 2] || out[o + 3] !== pwPair[o + 3]) stray += 1;
      }
      if (stray) throw new Error(`${template}/${pair}: ${stray} px differ from the m15pw pair outside the pieces and the bars`);
      await writePair(out, W, H, path.join(outDir, template, `${pair}.png`));
      // The pair's shield: the front's own (its edge holds the second
      // colour's rim and the notch's black); a back's must be m15pw's.
      const shield = cutThroughMask(out, loyaltyMask, W, SHIELD_BOX);
      if (def.ownShield) {
        await writePair(shield, SHIELD_BOX.width, SHIELD_BOX.height, path.join(outDir, template, "loyalty", `${pair}.png`));
      } else {
        const theirs = await sharp(published(`m15pw/loyalty/${pair}`).file).ensureAlpha().raw().toBuffer();
        if (!theirs.equals(shield)) throw new Error(`${template}/${pair}: the shield differs from m15pw's — a back draws m15pw's`);
      }
      const sources = [
        `${template}/m.png@${masters.m.sha.slice(0, 12)} (whole)`,
        `(${template}/${a}.png@${masters[a].sha.slice(0, 12)} | ${template}/${b}.png@${masters[b].sha.slice(0, 12)} across ${rampName} ${ramp[0]}→${ramp[1]} %W) through the rim: cc:${CC_WALKER.regularPinline}@${maskSha.regularPinline}, cc:${CC_WALKER[pieces.mask]}@${maskSha[pieces.mask]}${pieces.mirror ? " mirrored" : ""} inside the pieces' rects (feathered ${RIM_MASK_FEATHER} px)`,
      ];
      record.colors[pair] = sources;
      record.changedPixels[pair] = { rim: rimPx, seams };
      for (const src of [`${template}/m.png`, `${template}/${a}.png`, `${template}/${b}.png`, `cc:${CC_WALKER.regularPinline}`, `cc:${CC_WALKER[pieces.mask]}`]) files.add(src);
      written += 1;
      console.log(`✓ ${template}/${pair}  rim ${rimPx}, seams ${seams}, ${rampName}${def.ownShield ? `, loyalty/${pair}` : ""}`);
    }
  }
  record.transforms = [
    "native 1500x2100, no resample: the published m15pw master whole",
    def.well || def.notch
      ? `where Card Conjurer's walker FRONT differs from its regular walker frame by more than 6 levels inside ${[def.well && "the well rect (40–250 × 40–264)", def.notch && "the notch rect (1370–1472 × 1636–1884)"].filter(Boolean).join(" and ")}, dilated 3 px, the front's pixels (never over m15pw's corner cut)${def.notch ? "; on the rows where the front's window cuts into the notch (less opaque than m15pw), every pixel from x 1380 (where the rows' stripes end) that is not opaque takes M15PW's first ability stripe rgba(244, 238, 226, 0.78), composited under it — print's box runs into the point" : ""}`
      : null,
    def.vWell
      ? "the front's left well MIRRORED onto the bar's right end (the walker frame is mirror-symmetric) by the same difference rule, its frame-body pixels (the front's frameFront.svg, mirrored) the base's own texture times the mirrored front's shading (luma ratio, clamped 0–1.3)"
      : null,
    def.dark
      ? `the title bar (through ${CC_WALKER.titleWithWell}${def.dark === "right" ? ", mirrored" : ""}) and the type bar (through ${CC_WALKER.type}) multiplied per channel by Card Conjurer's own dark ratio (its walker back over its regular walker, the bars' median) times DFC_BACK_TONES' bars gain — the transform backs' tone onto print (5.1a); the box untouched`
      : null,
    def.vWell
      ? `the published m15dfcback's ▼ disc (black, the ▼) inside the white ring, moved up ${V_DISC.from[1] - V_DISC.centre[1]} px — bilinear, premultiplied — r ${V_DISC.radius}`
      : null,
    pairs
      ? `the PAIRS (TODO 5.13g): this body's published gold master whole, its rim — Card Conjurer's walker Pinline, and inside ${PAIR_RIM_PIECES[template].rects.map((r) => `${r.x0}–${r.x1} × ${r.y0}–${r.y1}`).join(" and ")} its transform pack's ${CC_WALKER[PAIR_RIM_PIECES[template].mask]}${PAIR_RIM_PIECES[template].mirror ? " mirrored" : ""} (the switch feathered over ${RIM_MASK_FEATHER} px from the rect's edge) — the pair's two published colour masters lerped across PAIR_RAMPS.${PAIR_RAMP_OF[template]} (${PAIR_RAMPS[PAIR_RAMP_OF[template]].join("→")} %W), premultiplied, first colour on the left; outside the rects${def.dark ? " and the toned bars" : ""} the m15pw pair at that ramp to the byte (checked)`
      : null,
  ]
    .filter(Boolean)
    .join("; ");
  record.notes = [
    `${def.label} (TODO 5.13b): research 2026-12-05 (design-backup/dfc-walkers), the owner's answers Q1–Q11 as recommended`,
    "keys w u b r g m only: no colourless or artifact walker double-faced card was printed; the tall twins are 5.13f",
    `the ten split pairs (TODO 5.13g, 2026-12-10; design-backup/walker-dfc-pairs): print's gold dress on every two-colour walker DFC face — the stone and the bars the gold master's, the rim split, round the left well the first colour, round the notch and the ▼ well the second — across ${PAIR_RAMP_OF[template]} (${template === "m15pwdfcback" ? "the ▼ back: 41.6 / 50.3 / 58.9 %W at 10 / 50 / 90 % on INR #230 / #197, MH3 #237 / #242 / #245 / #247 / #251, MOM #239 and their prereleases" : template === "m15pwdfcfront" ? "the front: 46.1 / 50.5 / 55.0 %W on SOI / MID / V17 / INR #230 Arlinn" : template === "m15pwdfcbackleft" ? "the 2016–22 back: 45.2 / 49.6 / 54.9 %W on SOI / MID / V17 Arlinn and V17 #9 Garruk" : "no two-colour spark back was printed: as the left back of its pack and years"}); no hybrid dress (a transform back has no cost, and no hybrid-cost walker front was printed)`,
    def.ownShield
      ? "the shield is the master's own, cut out as m15pw's (loyalty/<key>.png, and each pair's loyalty/<pair>.png: its edge holds the second colour's rim) and drawn above the ability stripes — the rim notch's black beside it"
      : "the shield is m15pw's (m15pw/loyalty/<key>.png, a pair's m15pw/loyalty/<pair>.png): this master's cut equals it to the byte",
  ];
  record.sourceFiles = [...files].sort();
  provenance[template] = record;
}

// The riders (owner Q7): Card Conjurer's spark and planeswalker glyphs with
// their ink box set to print's, on the published riders' black disc — the
// spark's disc toned per colour key.
if (riders) {
  const big = RIDER_SIZE * 4;
  const glyphOf = async (rel, spec) => {
    const file = await ccFile(rel);
    const { data } = await sharp(file, { density: (72 * big) / 327 })
      .resize(big, big, { fit: "fill", kernel: "lanczos3" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { alpha, box } = glyphAlpha(data, big);
    // The ink box, cut and resized to print's box (canvas px).
    const crop = Buffer.alloc(box.w * box.h);
    for (let y = 0; y < box.h; y += 1) for (let x = 0; x < box.w; x += 1) crop[y * box.w + x] = alpha[(box.y + y) * big + box.x + x];
    const target = glyphBoxCanvas(spec);
    const resized = await sharp(crop, { raw: { width: box.w, height: box.h, channels: 1 } })
      .resize(target.w, target.h, { fit: "fill", kernel: "lanczos3" })
      .extractChannel(0)
      .raw()
      .toBuffer();
    if (resized.length !== target.w * target.h) throw new Error(`${rel}: the glyph resized to ${resized.length} bytes, not ${target.w} × ${target.h}`);
    return { file, glyph: { alpha: resized, w: target.w, h: target.h, left: target.left, top: target.top }, sourceBox: box };
  };
  // The disc: the published rider's own alpha (its anti-aliased edge).
  const discRel = "dfcicon/spark";
  const discSrc = published(discRel);
  const { data: discRaw } = await sharp(discSrc.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const disc = new Uint8Array(RIDER_SIZE * RIDER_SIZE);
  for (let p = 0; p < disc.length; p += 1) disc[p] = discRaw[p * 4 + 3];
  const spark = await glyphOf(CC_WALKER.sparkIcon, SPARK_GLYPH);
  const walker = await glyphOf(CC_WALKER.planeswalkerIcon, PLANESWALKER_GLYPH);
  const base = {
    source: "pipglyph",
    repo: "Investigamer/cardconjurer",
    commit: CC_COMMIT,
    converter: "scripts/build-dfc-walker-frames.mjs",
    kind: "rider",
    output: "220x220 rider glyphs (the published riders' black disc, the glyph in white), webp q90 with the PNG's alpha exactly",
  };
  const sparkRecord = { ...base, derivedFrom: "Card Conjurer's spark icon (the m15 transform pack's, as dfcicon/spark) re-cut onto print: its ink box set to print's, on a disc toned per colour key", colors: {} };
  for (const key of SPARK_RIDER_KEYS) {
    const bytes = composeRider({ disc, tint: SPARK_DISC_TINTS[key], tintRadius: SPARK_TINT_RADIUS, glyph: spark.glyph });
    await writePair(bytes, RIDER_SIZE, RIDER_SIZE, path.join(outDir, "dfcicon", "spark", `${key}.png`));
    sparkRecord.colors[key] = [
      `cc:${CC_WALKER.sparkIcon}@${sha(spark.file).slice(0, 12)} (the glyph, its ink box ${SPARK_GLYPH.w} × ${SPARK_GLYPH.h} drawn px at (${SPARK_GLYPH.dx}, ${SPARK_GLYPH.dy}) from the disc's centre)`,
      `dfcicon/spark.png@${discSrc.sha.slice(0, 12)} (the disc's alpha)`,
      `the disc toned rgb(${SPARK_DISC_TINTS[key].join(", ")}) to r ${SPARK_TINT_RADIUS} drawn px`,
    ];
    console.log(`✓ dfcicon/spark/${key}`);
  }
  sparkRecord.notes = [
    "TODO 5.13b, owner Q7: the spark family's front glyph re-cut onto print before first use — ~18 % smaller each way (print 67–70 × 61–63 drawn px against Card Conjurer's 83 × 75 at luma > 170) on a disc toned per colour key (print's disc is the frame's colour darkened, never black: ORI #23 / #60 / #106 / #135 / #189, M19 #218; design-backup/dfc-walkers)",
    "a has no print: the artifact stand-in's tint is a least-squares line through the six measured tints on the artifact master's rim (scripts/lib/dfc-walker.mjs SPARK_DISC_TINTS)",
  ];
  sparkRecord.sourceFiles = [`cc:${CC_WALKER.sparkIcon}`, "dfcicon/spark.png"];
  const pwBytes = composeRider({ disc, tint: null, glyph: walker.glyph });
  await writePair(pwBytes, RIDER_SIZE, RIDER_SIZE, path.join(outDir, "dfcicon", "planeswalker", "print.png"));
  console.log("✓ dfcicon/planeswalker/print");
  provenance["dfcicon/spark"] = sparkRecord;
  provenance["dfcicon/planeswalker"] = {
    ...base,
    derivedFrom: "Card Conjurer's planeswalker icon (the m15 transform pack's, as dfcicon/planeswalker) re-cut onto print: its ink box set to print's",
    colors: {
      print: [
        `cc:${CC_WALKER.planeswalkerIcon}@${sha(walker.file).slice(0, 12)} (the glyph, its ink box ${PLANESWALKER_GLYPH.w} × ${PLANESWALKER_GLYPH.h} drawn px at (${PLANESWALKER_GLYPH.dx}, ${PLANESWALKER_GLYPH.dy}) from the disc's centre)`,
        `dfcicon/spark.png@${discSrc.sha.slice(0, 12)} (the disc's alpha)`,
      ],
    },
    notes: [
      "TODO 5.13b, owner Q7: the walker back's planeswalker glyph re-cut onto print before first use — 63 × 74 drawn px against Card Conjurer's 74 × 93 (~30 % less area; ORI #23 / #60 / #106 / #135 / #189's backs; M19 #218's tall back, 63 × 68, is the tall twin's); the disc stays black (print's reads 29–40, the scans' black)",
    ],
    sourceFiles: [`cc:${CC_WALKER.planeswalkerIcon}`, "dfcicon/spark.png"],
  };
  written += SPARK_RIDER_KEYS.length + 1;
}

if (templates.length || riders) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
}
console.log(`${written} masters / riders → ${outDir}`);
