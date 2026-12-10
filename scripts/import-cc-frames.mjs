#!/usr/bin/env node
// ---------------------------------------------------------------------------
// import-cc-frames.mjs — build the M15-era frame masters from Card Conjurer's
// frame packs into .frames-build/ (frames plan 4.3; owner decision
// 2026-09-25: Card Conjurer art for the M15 era, MSE for showcase families
// and the old borders). Later runs of the same importer: 4.32's borderless
// frame (m15borderless, m15borderlessartifact), 4.34's borderless land
// (m15borderlessland, a composite of the same pack's pixels) and 4.39's
// full-art basics (m15fullartland, fullartland), 4.49 (b)'s text-box tokens
// (m15tokentext, m15tokenartifacttext), re-cut onto the prints, 4.49's
// textless-token re-cut (m15token, m15tokenartifact moved onto the prints),
// 4.48 / 4.50's full-art tokens (m20token, m20tokentext, m20tokentall and
// their artifact templates; the textless pair re-cut 5 px onto the prints),
// 4.33's borderless planeswalkers (m15borderlesspw, m15borderlesspwtall),
// 4.6a's legendary crown band (m15crown, an overlay the m15 / m15artifact
// / m15land profiles draw over their masters), 4.21a's portrait layouts
// (flip with its two P/T plates cut per half, adventure, aftermath),
// 4.21b's LANDSCAPE layouts (split, the pack's portrait card turned a
// quarter turn clockwise without resampling; battle, the pack's 2814×2010
// canvas downscaled once — both written at 2100×1500) and
// 4.21c's saga (the ribbon in the masters; its chapter badge and row divider
// published beside them).
//
//   node scripts/import-cc-frames.mjs                 # every template
//   node scripts/import-cc-frames.mjs --only m15,m15land
//   node scripts/import-cc-frames.mjs --only m15crown   # the crown band only
//   node scripts/import-cc-frames.mjs --only m15dfccrown,m15dfccrownright,m15mdfccrown
//                                                     # the double-faced bodies'
//                                                     # crowns (5.1d): our m15crown
//                                                     # band cut round the well —
//                                                     # needs the published band
//                                                     # under <out> or .frames-cache
//   node scripts/import-cc-frames.mjs --only m15mdfcfront,m15mdfcback,m15mdfclandfront,m15mdfclandback
//                                                     # the modal bodies AND their
//                                                     # flipside strip riders (5.1c:
//                                                     # strip/<key>.png, cut from the
//                                                     # published masters after the
//                                                     # templates — this run's output
//                                                     # first, else a local copy at the
//                                                     # manifest's sha256)
//   node scripts/import-cc-frames.mjs --only m15holostamp,m15pwholostamp
//                                                     # the stamp notches (4.9c:
//                                                     # the colour keys and the
//                                                     # ten pair keys)
//   node scripts/import-cc-frames.mjs --dry-run       # print the recipe only
//   CC_CACHE=/path  (source cache; default ~/.cache/pipglyph-cc/<commit>)
//   --out <dir>     (default .frames-build — gitignored)
//   FRAMES_BUILD_DIR=<dir>  (the sha-checked masters a notch's rim is tinted
//                            from when <out> has none; default .frames-cache)
//
// For each template × colour it downloads the pack files from the PINNED
// commit (cached outside the repo), composites the layers through their
// masks at the pack's NATIVE size in CC's draw order (2010×2814 for the
// accurate M15 pack), downscales once with Lanczos to 1500×2100 (a
// landscape recipe to 2100×1500 — or, split, turns its portrait composite a
// quarter turn clockwise, no resample), cuts the
// one card corner (lib/cards/card-corner.ts, 64.5 px), checks the edge
// contract (7.7), the corner (3.26) and the art window (7.6), and writes
// <out>/<template>/<colour>.png + .webp (and a template's two-colour pair
// masters, <pair>.png / <pair>-h.png, TODO 4.6b), plus P/T plates at native size
// under pt/, a basic land's mana-symbol discs at native size under symbol/,
// (re-cut templates) a band moved down before the downscale (recut), or
// a block moved up in two pieces (recutUp: the flip masters' lower half),
// (the emblem) its spark's ray bridged over and its regions toned onto the
// prints,
// and a planeswalker's loyalty shield cut out of each master under loyalty/.
// An overlay band (CC_OVERLAY_BANDS: the crown) is composited the same way
// on the full card, then cropped to the rows it covers: <out>/<folder>/<key>.png
// + .webp. Provenance (which source files made which frame, and every
// substitution) goes to lib/cards/frame-sources.json.
//
// Nothing here touches public/frames or any bucket. Next:
//   npm run frames:publish -- --source .frames-build [--only …] --write
// (docs/FRAMES.md). The converted frames are never committed — see
// scripts/lib/cc-frames.mjs for why.
// ---------------------------------------------------------------------------
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createHash } from "node:crypto";
import {
  CC_COMMIT,
  CC_OVERLAY_BANDS,
  untonedRecipe,
  DFC_CROWN_TWIN_SIZE,
  HOLO_STAMP_NOTCHES,
  splitZnrNotch,
  liftTranslucency,
  fillDots,
  splitWarpNotch,
  geomRegionPlane,
  clearZnrOvalCut,
  cutCrownBand,
  cutCrownFindings,
  cutCrownRecipe,
  cutCrownSourceFiles,
  describeCutCrown,
  placeTwin,
  NOTCH_FOOT,
  buildNotch,
  notchCutOf,
  snapResampledPiece,
  columnTintGap,
  describeColumnTint,
  describeNotch,
  describeNotchPiece,
  footRunsSolid,
  notchFindings,
  pieceNotchFindings,
  blackoutAndCut,
  blackoutStampShape,
  stampShapeBlackFindings,
  notchSourceFiles,
  sampleBar,
  sampleBarColumns,
  CC_RAW,
  CC_RIDERS,
  CC_REPO,
  CC_TEMPLATES,
  clipMaskToRect,
  COLORS,
  dilateMaskRows,
  CORNER_RADIUS,
  OUT_H,
  OUT_W,
  TINTED_BOX_STRUCTURE,
  WEBP,
  builtColors,
  compositeFinish,
  compositeLayers,
  cropRows,
  crownBandFindings,
  crownBandRecipe,
  crownBandSourceFiles,
  cutStripRider,
  adventurePageFindings,
  describeAdventurePage,
  cutThroughMask,
  describeCrownBand,
  describeInnerCrown,
  innerCrownRecipe,
  describeStripRider,
  describeFinish,
  describeBlockShift,
  describeHalfMasks,
  describeLayer,
  isBuiltRecipe,
  describeBattleRecut,
  describePaintedShield,
  halfMaskFindings,
  outputSizeOf,
  paintedShieldFindings,
  recutBattleOntoPrints,
  rotateCwRgba8,
  seamInsideSpine,
  shiftBlocksRgba8,
  cutFuseBarFade,
  describeFuseBarFade,
  fuseBarFadeFindings,
  applyTone,
  boundsPx,
  bridgeRayTip,
  describePtCut,
  finishFor,
  flatPixelAt,
  placeOnCanvas,
  recutBand,
  recutBarAndMedallion,
  describeBarRecut,
  shadeWhiteMedallionSymbol,
  describeWhiteMedallionSymbol,
  recutBlockUp,
  REPO_SOURCE_PREFIX,
  cutMaps,
  describePrintRecipe,
  recutPiecewise,
  seventhRegions,
  eighthRegions,
  clearWindowHalo,
  squareCornersOnBlack,
  toneRegions,
  tonePlateRgba8,
  rectPx,
  retintStructure,
  scaleRgbRgba8,
  roundCornersRgba8,
  shiftRows,
  sourceFilesFor,
  sourceTonesOf,
  rowsClipShare,
  nearRegionPlane,
  diffRegionPlane,
  nearestRegionPlane,
  chromaRegionPlane,
  boxRegionPlane,
  belowOutlinePlane,
  capturePlane,
  fillRowsOutsideCut,
  flattenNearToneRgba8,
  solidifyRowsRgba8,
  toneSourceRegions,
  layThroughMasksAt,
  describeSourceTones,
  describeFileTones,
  toRgba8,
  tonesFor,
  stripRiderInterior,
  stripRiderFindings,
  stripRiderKeys,
  stripRiderSourceOf,
} from "./lib/cc-frames.mjs";
import { blendPair, lerpLayers, rampMask } from "./lib/pair-ramp.mjs";
import { MARGIN as RIM_MARGIN, clearOutsideRimRgba8 } from "./lib/plate-rim.mjs";
// The edge contract (TODO 7.7) and its corner check (TODO 3.26) — the same
// checks CI runs on every master (tests/unit/frames/edge-contract.test.ts),
// here after the downscale and the corner cut.
import {
  cornerViolations,
  edgeContractFor,
  edgeContractViolations,
  isKnownEdgeFailure,
} from "../lib/frames/edge-contract.ts";
// The art-window coverage (TODO 7.6) — the check CI runs on every master
// (tests/unit/render/art-window-coverage*.test.ts), here on the flattened
// master after the downscale has anti-aliased the window edge. The art
// slots are the frame profiles' own (lib/cards/template-layout.ts), read
// through the "@/" alias hook — a dynamic import, so the hook is in place.
import { artWindowFindings, artWindowSlotsOf, artWindowVerdict } from "../lib/frames/art-window.ts";
import "./lib/ts-alias-hooks.mjs";

const { getFrameProfile, underFrameArtRect, underFrameArtSlot } = await import("../lib/cards/template-layout.ts");

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? (args[at + 1] ?? "") : null;
};
const dryRun = args.includes("--dry-run");
const only = flag("--only")?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const PROVENANCE = "lib/cards/frame-sources.json";

if (only) {
  const unknown = only.filter((t) => !CC_TEMPLATES[t] && !CC_OVERLAY_BANDS[t] && !CC_RIDERS[t] && !HOLO_STAMP_NOTCHES[t]);
  if (unknown.length) {
    console.error(
      `✗ Unknown template(s): ${unknown.join(", ")}. Known: ${[...Object.keys(CC_TEMPLATES), ...Object.keys(CC_OVERLAY_BANDS), ...Object.keys(CC_RIDERS), ...Object.keys(HOLO_STAMP_NOTCHES)].join(", ")}`,
    );
    process.exit(1);
  }
}

async function fetchCached(rel) {
  // A file of this repo (TODO 4.10a: the MSE gold the 1997 gold is cut
  // from), read from the checkout — never fetched, never cached.
  if (rel.startsWith(REPO_SOURCE_PREFIX)) {
    const local = path.resolve(rel.slice(REPO_SOURCE_PREFIX.length));
    if (!fs.existsSync(local)) throw new Error(`${rel}: not in this checkout`);
    return local;
  }
  const file = path.join(cacheDir, rel);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const res = await fetch(`${CC_RAW}/${rel}`, { headers: { "User-Agent": "PipGlyph-cc-import/1.0" } });
  if (!res.ok) throw new Error(`${res.status} fetching ${rel} from ${CC_REPO}@${CC_COMMIT.slice(0, 7)}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

/** Raw RGBA of an image at the working size (SVG masks rasterise sharp). */
async function rgba(file, width, height) {
  const { data } = await sharp(file, { density: 300 })
    .resize(width, height, { fit: "fill", kernel: "lanczos3" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

/**
 * A whole-canvas layer's file at the working size — toned onto the prints
 * first when the recipe says so (CC_SOURCE_TONES; owner Round 57: the
 * Universes Beyond pack's green, gold and land grey): each region's colour
 * multiplied by its gain through the pack's own mask, the hue of the
 * highlights kept (toneSourceRegions), BEFORE any layer mask, ramp or composite, so
 * every master drawn from the file carries the same pixels.
 */
async function loadSource(src, W, H) {
  return toneLoaded(src, await rgba(await fetchCached(src), W, H), W, H);
}

/**
 * A pack file's pixels (8-bit RGBA, `w × h`) toned as CC_SOURCE_TONES says,
 * or as they are. A mask region is the pack's whole-card mask at the file's
 * size — or, for a piece drawn at `maskAt` (the LOTR ring's stamp, TODO
 * 4.11), the mask's box at that place on the 1500 × 2100 card; a `near`
 * region the file's own pixels near the tone's colour (nearRegionPlane).
 * Every path that loads a toned file goes through here (the masters, a
 * band's layers, the plates, a notch's pieces), so a file is toned the same
 * wherever it is drawn.
 */
async function toneLoaded(src, data, w, h) {
  const tone = sourceTonesOf(src);
  if (!tone) return data;
  const regions = {};
  for (const [name, maskFile] of Object.entries(tone.masks ?? {})) {
    const plane = new Uint8Array(w * h);
    if (tone.maskAt) {
      const mask = await rgba(await fetchCached(maskFile), OUT_W, OUT_H);
      const { x, y } = tone.maskAt;
      if (x + w > OUT_W || y + h > OUT_H) throw new Error(`${src}: a ${w}×${h} piece at ${x},${y} leaves the card`);
      for (let yy = 0; yy < h; yy += 1) for (let xx = 0; xx < w; xx += 1) plane[yy * w + xx] = mask[((y + yy) * OUT_W + x + xx) * 4 + 3];
    } else {
      const mask = await rgba(await fetchCached(maskFile), w, h);
      for (let p = 0; p < w * h; p += 1) plane[p] = mask[p * 4 + 3];
    }
    regions[name] = plane;
  }
  for (const [name, near] of Object.entries(tone.near ?? {})) regions[name] = nearRegionPlane(data, w, h, tone.tones[name].from, near);
  // A region where the file differs from another pack file of its kind
  // (the MUL Tarkir dragon wings, TODO 4.11), read at the same size.
  for (const [name, d] of Object.entries(tone.diff ?? {})) regions[name] = diffRegionPlane(data, await rgba(await fetchCached(d.file), w, h), w, h, d);
  // …a file's coloured pixels (the Tarkir plate's ends) and the dark ground
  // inside a box where the file is the same as another master (the Tarkir
  // text box, its wings left out).
  for (const [name, c] of Object.entries(tone.chroma ?? {})) regions[name] = chromaRegionPlane(data, w, h, c);
  for (const [name, b] of Object.entries(tone.box ?? {})) regions[name] = boxRegionPlane(data, b.file ? await rgba(await fetchCached(b.file), w, h) : null, w, h, b);
  // …or (the Dominaria United stained glass, TODO 4.11 wave 2) where two
  // OTHER files of the same drawing differ — its glass — kept to rows /
  // columns, less another such region (geomRegionPlane).
  for (const [name, g] of Object.entries(tone.geom ?? {})) {
    const read = async (file) => rgba(await fetchCached(file), w, h);
    regions[name] = geomRegionPlane(await read(g.a), await read(g.b), w, h, g, g.minus ? await read(g.minus.a) : null, g.minus ? await read(g.minus.b) : null, data);
  }
  // A region CLIPPED (TODO 4.11 wave 2, the Mystical Archive): kept only
  // inside a pack mask (`mask`), only outside one (`notMask`), and/or only
  // where the file is the SAME as another pack file (`notDiff`, the
  // complement of diffRegionPlane) — each read at the file's size.
  // …or the pixels whose NEAREST of a list of colours is one of them (TODO
  // 4.11 wave 2: the Mystical Archive's colour shades, each pack file
  // painting two or three flat shades of its colour).
  for (const [name, n] of Object.entries(tone.nearest ?? {})) regions[name] = nearestRegionPlane(data, w, h, n);
  // A region CLIPPED (TODO 4.11 wave 2, the Mystical Archive): kept only
  // inside a pack mask (`mask`), only outside one (`notMask`), only where
  // the file DIFFERS from another pack file (`diff`) or is the SAME as it
  // (`notDiff`), and/or only where the nearest of a list of colours is the
  // one named (`nearestIs`) — each read at the file's size, once a file.
  const loaded = new Map();
  const raster = async (file) => {
    if (!loaded.has(file)) loaded.set(file, await rgba(await fetchCached(file), w, h));
    return loaded.get(file);
  };
  for (const [name, c] of Object.entries(tone.clip ?? {})) {
    const plane = regions[name];
    if (!plane) throw new Error(`${src}: clip names region ${name}, which the tone has not got`);
    const keep = new Float64Array(w * h).fill(1);
    if (c.mask) {
      const m = await raster(c.mask);
      for (let p = 0; p < w * h; p += 1) keep[p] *= m[p * 4 + 3] / 255;
    }
    if (c.notMask) {
      const m = await raster(c.notMask);
      for (let p = 0; p < w * h; p += 1) keep[p] *= 1 - m[p * 4 + 3] / 255;
    }
    if (c.diff) {
      const d = diffRegionPlane(data, await raster(c.diff.file), w, h, c.diff);
      for (let p = 0; p < w * h; p += 1) keep[p] *= d[p] / 255;
    }
    if (c.notDiff) {
      const d = diffRegionPlane(data, await raster(c.notDiff.file), w, h, c.notDiff);
      for (let p = 0; p < w * h; p += 1) keep[p] *= 1 - d[p] / 255;
    }
    if (c.nearestIs) {
      const n = nearestRegionPlane(data, w, h, c.nearestIs);
      for (let p = 0; p < w * h; p += 1) keep[p] *= n[p] / 255;
    }
    // …and/or only below an outline the file draws, column by column (TODO
    // 4.26a: the adventure's left-page paper, under its type bar).
    if (c.belowOutline) {
      const b = belowOutlinePlane(data, w, h, c.belowOutline);
      for (let p = 0; p < w * h; p += 1) keep[p] *= b[p] / 255;
    }
    // …and/or above or below a band of rows, ramping across it (TODO 5.9:
    // the Double Feature field's two tones, above and below the type bar).
    if (c.rows) {
      const share = rowsClipShare(c.rows, h);
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) keep[y * w + x] *= share[y];
    }
    for (let p = 0; p < w * h; p += 1) plane[p] = Math.round(plane[p] * keep[p]);
  }
  return toneSourceRegions(data, w, h, regions, tone.tones);
}

async function writeMaster(bytes, pngFile, width = OUT_W, height = OUT_H) {
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(bytes, { raw: { width, height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  await image.clone().webp(WEBP).toFile(pngFile.replace(/\.png$/, ".webp"));
}

async function writeCutout(bytes, box, pngFile) {
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  const image = sharp(bytes, { raw: { width: box.width, height: box.height, channels: 4 } });
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  await image.clone().webp(WEBP).toFile(pngFile.replace(/\.png$/, ".webp"));
}

async function writePlate(src, pngFile, gain = null, tone = null, gems = null, rim = null) {
  fs.mkdirSync(path.dirname(pngFile), { recursive: true });
  // Plates keep their native size; the renderer scales them into the slot.
  let image = sharp(await fetchCached(src));
  // A plate whose FILE is toned (CC_SOURCE_TONES; TODO 4.11: the LOTR ring's
  // field colour on its plate face), as every drawing of the file is.
  if (sourceTonesOf(src)) {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    image = sharp(await toneLoaded(src, data, info.width, info.height), { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  // Another plate's pixels laid in through card-sized masks at the plate's
  // place (TODO 4.61: the Ravnica City plate — the gold plate's face, the
  // colour's gems), the layer toned as it loads like any file.
  if (gems) {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const gemFile = await fetchCached(gems.src);
    const meta = await sharp(gemFile).metadata();
    if (meta.width !== info.width || meta.height !== info.height) throw new Error(`${gems.src} is ${meta.width}×${meta.height}, its base plate ${info.width}×${info.height}`);
    if (info.width !== gems.at.width || info.height !== gems.at.height) throw new Error(`${src}: the plate is ${info.width}×${info.height}, its place ${gems.at.width}×${gems.at.height}`);
    const layerData = await toneLoaded(gems.src, await rgba(gemFile, info.width, info.height), info.width, info.height);
    const masks = await Promise.all(gems.masks.map(async (m) => rgba(await fetchCached(m), OUT_W, OUT_H)));
    image = sharp(layThroughMasksAt(data, layerData, info.width, info.height, masks, OUT_W, gems.at), { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  // A plate toned onto its prints' (TODO 4.10b: the 2003 plates): a
  // per-channel gain on the raw pixels, alpha untouched.
  if (gain) {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let p = 0; p < info.width * info.height; p += 1) {
      for (let c = 0; c < 3; c += 1) data[p * 4 + c] = Math.min(255, Math.round(data[p * 4 + c] * gain[c]));
    }
    image = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  // …or toned about each pixel's own luminance (TODO 4.5c: the Vehicle
  // plate — tonePlateRgba8), hue kept, alpha untouched.
  if (tone) {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    tonePlateRgba8(data, tone);
    image = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  // …and a plate drawn as a patch of the card's corner, its paper cleared
  // outside its own rim (TODO 4.67: MH2_PLATE_RIMS, an outline traced on that
  // plate — scripts/lib/plate-rim.mjs), last: colour untouched, alpha × the
  // outline's coverage within RIM_MARGIN px.
  if (rim) {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const xs = rim.map(([x]) => x);
    const ys = rim.map(([, y]) => y);
    if (Math.max(...xs) > info.width || Math.max(...ys) > info.height) throw new Error(`${src}: its rim runs past the ${info.width}×${info.height} plate`);
    clearOutsideRimRgba8(data, info.width, info.height, rim);
    image = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  await image.clone().png({ compressionLevel: 9 }).toFile(pngFile);
  await image.clone().webp(WEBP).toFile(pngFile.replace(/\.png$/, ".webp"));
}

/**
 * A drawing moved onto the prints edge by edge and toned region by region
 * (TODO 4.10a / 4.10b; scripts/lib/print-cut.mjs): the re-cut image and the
 * regions' coverage (bytes, name → plane; null when the recipe tones nothing).
 */
async function applyPrintRecipe(recut, printRecipe, W, H, what) {
  if (W !== OUT_W || H !== OUT_H) throw new Error(`${what}: a print recipe's px are the ${OUT_W}×${OUT_H} master's, the source is ${W}×${H}`);
  const maps = cutMaps(printRecipe.cut, W, H);
  let printed = recutPiecewise(printRecipe.squareCorners ? squareCornersOnBlack(recut, W, H) : recut, maps);
  // A JPEG source's white-window fade on the art ring (the MSE gold).
  if (printRecipe.windowHalo) printed = clearWindowHalo(printed, W, H, { reach: printRecipe.windowHalo });
  let regions = null;
  // `regionsOnly` (TODO 4.10e: the reprint lands, drawn as Card Conjurer drew
  // them): the regions are read — a two-colour land's box is blended through
  // them (4.6h) — and nothing is toned.
  if (printRecipe.tones || printRecipe.regionsOnly) {
    let rings = null;
    if (printRecipe.rings) {
      const mask = await rgba(await fetchCached(printRecipe.rings), W, H);
      rings = new Float32Array(W * H);
      for (let p = 0; p < W * H; p += 1) rings[p] = mask[p * 4 + 3] / 255;
    }
    // The regions: a recipe that reads them off the re-cut master itself
    // (the futureshifted frame, TODO 4.15: scripts/lib/future-2007.mjs);
    // a pack whose masks ARE its drawing's regions names them (the 2003
    // frame, TODO 4.10b); else the Seventh drawing's own lines (4.10a).
    if (printRecipe.regions) {
      regions = printRecipe.regions(printed, W, H);
    } else if (printRecipe.regionMasks) {
      const planes = {};
      for (const [name, rel] of Object.entries(printRecipe.regionMasks)) {
        const mask = await rgba(await fetchCached(rel), W, H);
        const plane = new Float32Array(W * H);
        for (let p = 0; p < W * H; p += 1) plane[p] = mask[p * 4 + 3] / 255;
        planes[name] = plane;
      }
      regions = eighthRegions(planes, maps);
    } else {
      regions = seventhRegions(printed, maps, { byColour: printRecipe.byColour, rings });
    }
    if (printRecipe.tones) printed = toneRegions(printed, W, H, regions, printRecipe.tones);
  }
  return { printed, regions };
}

/**
 * One of a template's own finished masters before the corner cut (TODO
 * 4.6h): its plain layers composited, re-cut and toned by `printRecipe` —
 * the same steps, in the same order, as the master's own build.
 */
async function finishedMaster(template, def, key, printRecipe) {
  const layers = def.colors[key];
  if (!layers || isBuiltRecipe(layers)) throw new Error(`${template}/${key}: no pack recipe to build a side from`);
  if (def.recut || def.recutUp || def.bridge || def.tones || def.finish || def.transform || def.shift) {
    throw new Error(`${template}: a pair of finished masters is built for print-recipe templates only`);
  }
  const images = [];
  for (const l of layers) {
    if (l.right || l.at || l.retint || l.rgbGain || l.dy || l.maskDilateRows) throw new Error(`${template}/${key}: a finished master's layers are whole files`);
    images.push({
      data: await rgba(await fetchCached(l.src), OUT_W, OUT_H),
      mask: l.mask ? await rgba(await fetchCached(l.mask), OUT_W, OUT_H) : undefined,
      invert: l.invert,
      opacity: l.opacity,
      replace: l.replace,
      erase: l.erase,
      gain: l.gain,
      recolour: l.recolour,
      lumaRamp: l.lumaRamp,
      belowLumaRamp: l.belowLumaRamp,
      maxAlpha: l.maxAlpha,
    });
  }
  const flat = toRgba8(compositeLayers(images, OUT_W, OUT_H));
  return applyPrintRecipe(flat, printRecipe, OUT_W, OUT_H, `${template}/${key}`);
}

/**
 * A pair master made of the template's finished masters (TODO 4.6h,
 * cc-frames.mjs oldFramePairLayers): the base whole, then each split layer —
 * its two masters blended across the layer's ramp — laid in through the
 * coverage of its regions (the BASE build's regions; they are disjoint).
 */
async function pairOfFinishedMasters(template, def, key, cache) {
  const [base, ...splits] = def.colors[key];
  // `untoned` (a side the layer takes AS DRAWN, TODO 4.10e): the side's
  // recipe without its region tones — its cut and its regions kept.
  const get = async (k, cutOf, untoned = false) => {
    const id = `${k}@${cutOf ?? k}${untoned ? ":untoned" : ""}`;
    if (!cache.has(id)) {
      const full = cutOf && cutOf !== k ? def.builtSideRecipe?.(k, cutOf) : def.printRecipe?.(k);
      if (!full) throw new Error(`${template}/${key}: no print recipe for ${id}`);
      cache.set(id, await finishedMaster(template, def, k, untoned ? untonedRecipe(full) : full));
    }
    return cache.get(id);
  };
  const ground = await get(base.built);
  if (!ground.regions) throw new Error(`${template}/${key}: the base master ${base.built} has no regions`);
  const out = Buffer.from(ground.printed);
  for (const l of splits) {
    const left = await get(l.built, l.cutOf, l.untoned === true);
    const right = await get(l.right, l.cutOf, l.untoned === true);
    const blend = lerpLayers(left.printed, right.printed, rampMask(OUT_W, OUT_H, l.ramp));
    for (const name of l.regions) {
      const cover = ground.regions[name];
      if (!cover) throw new Error(`${template}/${key}: the base master has no region "${name}"`);
      for (let p = 0; p < OUT_W * OUT_H; p += 1) {
        const c = cover[p];
        if (c === 0) continue;
        const o = p * 4;
        for (let ch = 0; ch < 4; ch += 1) out[o + ch] = Math.round(out[o + ch] + ((blend[o + ch] - out[o + ch]) * c) / 255);
      }
    }
  }
  return out;
}

const provenance = fs.existsSync(PROVENANCE) ? JSON.parse(fs.readFileSync(PROVENANCE, "utf8")) : {};
const edgeFailures = [];
// The finished masters a template's pairs are made of (TODO 4.6h), per template.
const builtPairCache = new Map();
const artWindowFailures = [];
// Drop templates the recipe no longer builds (e.g. deferred ones).
for (const template of Object.keys(provenance)) {
  // …but never an entry another builder owns (TODO 4.27a: the station
  // masters, scripts/build-station-frames.mjs).
  if (provenance[template].converter && provenance[template].converter !== "scripts/import-cc-frames.mjs") continue;
  if (!CC_TEMPLATES[template] && !CC_OVERLAY_BANDS[template] && !CC_RIDERS[template] && !HOLO_STAMP_NOTCHES[template]) delete provenance[template];
}
for (const [template, def] of Object.entries(CC_TEMPLATES)) {
  if (only && !only.includes(template)) continue;
  const recipe = {};
  // The sha256 of CC's own master as the notch pair must draw it back, per
  // key (TODO 4.11, ZNR_NOTCH).
  const notchRestored = {};
  // The size this recipe's masters are written at: 1500×2100, or 2100×1500
  // for a landscape one (TODO 4.21b: split, battle).
  const { width: outW, height: outH } = outputSizeOf(def);
  const landscape = def.orientation === "landscape";
  if (landscape && (def.shield || def.ptCut || def.strip || def.plates || def.symbols)) {
    throw new Error(`${template}: a landscape recipe cuts no shield, plates, symbols or strip (their boxes are portrait px)`);
  }
  if (landscape !== Boolean(def.transform)) {
    throw new Error(`${template}: a landscape recipe names its transform ("rotate-cw" or "downscale"), and only a landscape one does`);
  }
  // A block shift is in the WRITTEN master's px (outW × outH): the landscape
  // pair's 2100×1500, and a portrait pack drawn at 1500×2100 (the
  // Expeditions, TODO 4.11 wave 1) — a portrait pack of another size is
  // refused where the shift runs (its rows would be the pack's, not ours).
  for (const key of builtColors(def)) {
    recipe[key] = def.colors[key].map(describeLayer);
    const out = path.join(outDir, template, `${key}.png`);
    // This colour's PipGlyph composites (a composite may name its colours:
    // round 14's colourless type pill is the plain templates' `c` only).
    const finish = finishFor(def, key);
    if (dryRun) {
      console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}${finish.length ? `, then ${finish.map(describeFinish).join("; ")}` : ""}`);
      continue;
    }
    let master;
    let builtFrom = { W: outW, H: outH };
    if (isBuiltRecipe(def.colors[key])) {
      // A pair made of this template's own finished masters (TODO 4.6h).
      if (!builtPairCache.has(template)) builtPairCache.set(template, new Map());
      master = await pairOfFinishedMasters(template, def, key, builtPairCache.get(template));
    } else {
      // Work at the base layer's native size; downscale once at the end —
      // or at the recipe's own `workSize` (TODO 4.5e: the leveler's box is a
      // 1500 × 2100 pack drawn over the 2010 px M15 masters, so the work is
      // at the box's size and the M15 file is the one resampled, once, as
      // its own master is).
      const baseFile = await fetchCached(def.colors[key][0].src);
      const { width: W, height: H } = def.workSize ?? (await sharp(baseFile).metadata());
      builtFrom = { W, H };
      const images = [];
      for (const l of def.colors[key]) {
        // A layer at CC's bounds (TODO 4.6f: the floating crown, its outline
        // and the erased strip) is resized to its box and placed on a clear
        // canvas, as CC draws an image at its bounds; a whole-canvas layer is
        // resized to the canvas. A pair layer (TODO 4.6b, pairLayer): its two
        // files blended across the region's untilted ramp
        // (scripts/lib/pair-ramp.mjs) first — a placed pair on the canvas, so
        // the ramp's % of the card's width is the card's.
        const box = l.at ? rectPx(l.at, W, H) : null;
        const load = async (src) => {
          if (!box) return loadSource(src, W, H);
          // A file toned through the pack's whole-card masks is never drawn
          // at bounds of its own; one toned by its own pixels (a `near` /
          // `diff` / `chroma` region — TODO 4.11 wave 2: the TARDIS crown's
          // wedges) is toned at its box's size as it loads, as an overlay
          // band's layer is, then placed.
          const tone = sourceTonesOf(src);
          if (tone?.masks) throw new Error(`${template}/${key}: ${src} is toned through whole-card masks and can't be placed at bounds`);
          const data = await rgba(await fetchCached(src), box.width, box.height);
          return placeOnCanvas(tone ? await toneLoaded(src, data, box.width, box.height) : data, box, W, H);
        };
        let data = l.right ? blendPair(await load(l.src), await load(l.right), W, H, l.ramp) : await load(l.src);
        if (l.retint) {
          // 4.34's tinted box: a neutral structure re-tinted to the flat tint
          // read from another frame (both asserted flat where they are read).
          const { from, tintOf } = l.retint;
          const flat = flatPixelAt(data, W, H, TINTED_BOX_STRUCTURE.flatAt);
          if (from.some((v, c) => v !== flat[c])) {
            throw new Error(`${l.src}: its flat box is ${flat.slice(0, 3)}, the recipe says ${from} (the source moved?)`);
          }
          const tintAt = async (t) => flatPixelAt(await rgba(await fetchCached(t.src), W, H), W, H, t).slice(0, 3);
          // A pair's box (TODO 4.56): the structure re-tinted to each colour,
          // the two blended across the pair's untilted ramp like any pair layer.
          data = l.retint.tintOfRight
            ? blendPair(
                retintStructure(data, from, await tintAt(tintOf)),
                retintStructure(data, from, await tintAt(l.retint.tintOfRight)),
                W,
                H,
                l.retint.ramp,
              )
            : retintStructure(data, from, await tintAt(tintOf));
        }
        // A layer's colour toned per channel (the walker pairs' hybrid bars:
        // the artifact walker's grey onto print's, WALKER_HYBRID_BAR_TONE).
        if (l.rgbGain) data = scaleRgbRgba8(data, l.rgbGain);
        // 4.34's type bar: the title bar moved down onto it.
        if (l.dy) data = shiftRows(data, W, H, l.dy);
        // 4.40's split-bar basics: the bar and the medallion moved onto the
        // prints — on the layer (barRecut) and/or on its mask (maskBarRecut),
        // so a stone laid through the moved mask keeps its own pixels.
        if ((l.barRecut || l.maskBarRecut) && (!def.barRecut || W !== OUT_W || H !== OUT_H)) {
          throw new Error(`${template}/${key}: a barRecut layer needs the recipe's barRecut at ${OUT_W}×${OUT_H}`);
        }
        if (l.barRecut) data = recutBarAndMedallion(data, W, H, def.barRecut);
        let layerMask = l.mask ? await rgba(await fetchCached(l.mask), W, H) : undefined;
        if (layerMask && l.maskBarRecut) layerMask = recutBarAndMedallion(layerMask, W, H, def.barRecut);
        // A mask grown up and down (TODO 4.72: the extended snow masters'
        // type bar band, kept the extended master's own pixels).
        if (layerMask && l.maskDilateRows) layerMask = dilateMaskRows(layerMask, W, H, l.maskDilateRows);
        // A layer kept to a rectangle of the working canvas (TODO 4.5e: the
        // leveler pack's pinline only round its text box) — through its mask,
        // if it has one.
        if (l.within) layerMask = clipMaskToRect(layerMask, W, H, l.within);
        images.push({
          data,
          mask: layerMask,
          invert: l.invert,
          opacity: l.opacity,
          replace: l.replace,
          erase: l.erase,
          gain: l.gain,
          recolour: l.recolour,
          lumaRamp: l.lumaRamp,
          belowLumaRamp: l.belowLumaRamp,
          maxAlpha: l.maxAlpha,
        });
      }
      const flat = toRgba8(compositeLayers(images, W, H));
      // PipGlyph composites over CC's flattened pixels (the full-art tokens'
      // type pill darkened and solid, the artifact name pill slate and solid;
      // owner decisions 2026-09-29), before any re-cut: the masks are the
      // pack's geometry.
      const composite = finish.length
        ? compositeFinish(
            flat,
            W,
            H,
            finish,
            Object.fromEntries(
              await Promise.all(finish.map(async (f) => [f.mask, await rgba(await fetchCached(f.mask), W, H)])),
            ),
          )
        : flat;
      // A re-cut template's band, moved onto the prints (TODO 4.49, 4.49 (b));
      // the flip masters' lower half, moved up in two pieces (4.21a, v39).
      const recut = def.recut
        ? recutBand(composite, W, H, def.recut)
        : def.recutUp
          ? recutBlockUp(composite, W, H, def.recutUp)
          : composite;
      // A drawing moved onto the prints edge by edge and toned region by
      // region (TODO 4.10a: the 1997 frame) — scripts/lib/print-cut.mjs.
      const printRecipe = def.printRecipe?.(key);
      const printed = printRecipe ? (await applyPrintRecipe(recut, printRecipe, W, H, `${template}/${key}`)).printed : recut;
      // A ray's top closed over by the frame (the emblem's spark, 4.52).
      const bridged = def.bridge ? bridgeRayTip(printed, W, H, def.bridge) : printed;
      // Toned regions, onto the prints' tone (the emblem's silver, name pill,
      // type pill and text box, 4.52; the transform backs' bars and box through
      // the pack's masks, per key — 5.1a), in order.
      const tones = tonesFor(def, key);
      const toneMasks = Object.fromEntries(
        await Promise.all([...new Set(tones.flatMap((t) => (t.mask ? [t.mask] : [])))].map(async (m) => [m, await rgba(await fetchCached(m), W, H)])),
      );
      const toned = tones.reduce((img, tone) => applyTone(img, W, H, tone, toneMasks), bridged);
      // A translucent layer lifted onto print's opacity, and a see-through
      // dot the window's slot must not show filled (TODO 4.11 wave 2: the New
      // Capenna Art Deco — SNC_DECO_TRANSLUCENCY, SNC_DECO_DOT_FILLS).
      const lifted = def.translucency ? liftTranslucency(toned, W, H, def.translucency) : toned;
      const native = def.dotFills ? fillDots(lifted, W, def.dotFills) : lifted;
      if (def.transform === "rotate-cw") {
        // The pack draws the card portrait (split): a quarter turn clockwise,
        // a pixel permutation — nothing is resampled.
        if (W !== outH || H !== outW) throw new Error(`${template}/${key}: ${W}×${H} can't be turned into ${outW}×${outH} without a resample`);
        master = rotateCwRgba8(native, W, H);
      } else {
        if (landscape && def.transform !== "downscale") throw new Error(`${template}: unknown transform ${JSON.stringify(def.transform)}`);
        // A landscape pack's canvas (battle, 2814×2010) must be the card's
        // shape: the one Lanczos pass scales, it never stretches.
        if (landscape && Math.abs(W / H - outW / outH) > 1e-9) throw new Error(`${template}/${key}: ${W}×${H} is not the ${outW}×${outH} card's shape`);
        master = await sharp(native, { raw: { width: W, height: H, channels: 4 } })
          .resize(outW, outH, { fit: "fill", kernel: "lanczos3" })
          .raw()
          .toBuffer();
      }
      // Whole blocks moved onto the prints through the flat zones between
      // them (TODO 4.21b: split's halves, battle's lower block) — it throws
      // when a zone isn't flat, so every moved pixel is the pack's.
      // (A recipe whose shift names the WRITTEN master's rows says so —
      // `shiftOnOutput`, TODO 4.11 wave 2: the Enchanting Tales pack is 2010
      // px, its shift in the 1500 × 2100 master's rows, after the downscale.)
      if (def.shift && !landscape && !def.shiftOnOutput && (W !== outW || H !== outH)) {
        throw new Error(`${template}/${key}: a portrait block shift names the ${outW}×${outH} master's rows; the pack is ${W}×${H}`);
      }
      if (def.shift) master = shiftBlocksRgba8(master, outW, outH, def.shift);
      // What no block move reaches, re-cut onto the prints (TODO 4.21d: the
      // battle's right side and icon) — the bars' paper stretched, the shield
      // set right through the pack's Defense mask, the icon's rings redrawn.
      if (def.printRecut) {
        if (!def.paintedShield || !def.shift) throw new Error(`${template}: a print re-cut needs the recipe's shift and painted shield`);
        const mask = await rgba(await fetchCached(def.paintedShield.mask), outW, outH);
        master = recutBattleOntoPrints(master, mask, outW, outH, { shift: def.shift, shield: def.paintedShield, ...def.printRecut });
      }
      // A recipe's own pass over the native master, before the corner cut
      // (TODO 4.17f: the Nyx Constellation's type bar / box darkness and its
      // rim on the M15 family's tones — scripts/lib/nyx-tone.mjs,
      // scripts/lib/nyx-frame.mjs); it returns what it did, for the log.
      if (def.masterPass) {
        if (landscape || outW !== OUT_W || outH !== OUT_H) throw new Error(`${template}: a master pass runs on the ${OUT_W}×${OUT_H} portrait master`);
        console.log(`${template}/${key}: ${def.masterPass(master, outW, outH, key)}`);
      }
    }
    const { W, H } = builtFrom;
    // A stamp notch the pack paints on every key, split off into its own
    // piece (TODO 4.11: the ZNR hedron frame — scripts/lib/cc-frames.mjs
    // ZNR_NOTCH): the master is written plain, the arch beside it.
    if (def.notch && !isBuiltRecipe(def.colors[key])) {
      // …the ZNR hedron's arch, its texture filled along its ridges; the
      // Stained Glass's (TODO 4.11 wave 2, SG_NOTCH: `kind: "warp"`), the
      // box's glass stretched down onto the straight foot through the pack's
      // Rules mask.
      const { plain, piece, findings } =
        def.notch.kind === "warp"
          ? splitWarpNotch(master, outW, outH, await rgba(await fetchCached(def.notch.mask), outW, outH), def.notch)
          : splitZnrNotch(master, outW, outH, def.notch);
      for (const f of findings.failures) edgeFailures.push(`${template}/${key} notch: ${f}`);
      // What the published pair must draw back: CC's master, its corners
      // cut as the plain one's are, the oval cut cleared (restoredZnrMaster).
      const restored = Buffer.from(master);
      roundCornersRgba8(restored, outW, outH, CORNER_RADIUS);
      notchRestored[key] = createHash("sha256").update(clearZnrOvalCut(restored, outW, def.notch)).digest("hex");
      master = plain;
      const pieceFile = path.join(outDir, template, "holostamp", `${key}.png`);
      await writeCutout(piece, def.notch.box, pieceFile);
      console.log(`wrote ${path.relative(process.cwd(), pieceFile)} (+ .webp) ${def.notch.box.width}×${def.notch.box.height} at ${def.notch.box.x}, ${def.notch.box.y}: ${findings.kept} px kept`);
    }
    // Rows the pack leaves nearly solid made solid (TODO 4.11 wave 2: the
    // Enchanting Tales top corners' translucent crease), before the cut.
    if (def.solidRows && !isBuiltRecipe(def.colors[key])) {
      const changed = solidifyRowsRgba8(master, outW, outH, def.solidRows);
      console.log(`${template}/${key}: ${changed} px of rows ${def.solidRows.y0}–${def.solidRows.y1} made solid (α ≥ ${def.solidRows.minAlpha} → 255)`);
    }
    // The one card corner: 4.3 % of the SHORT side, 64.5 px on either
    // orientation (CORNER_RADIUS).
    roundCornersRgba8(master, outW, outH, CORNER_RADIUS, def.keepCorners ?? []);
    // A crowned twin (4.6f) is held to its own edges where they differ.
    const contract = edgeContractFor(template, key);
    if (!contract) {
      edgeFailures.push(`${template}/${key}: no edge contract declared (lib/frames/edge-contract.ts)`);
    } else if (!isKnownEdgeFailure(template, key)) {
      for (const v of [
        ...edgeContractViolations(contract, master, outW, outH),
        ...cornerViolations(contract, master, outW, outH),
      ]) {
        edgeFailures.push(`${template}/${key} ${v}`);
      }
    }
    {
      // A known failure fails only when it got worse than its entry's bound.
      const profile = getFrameProfile(template);
      const findings = artWindowFindings(master, outW, outH, artWindowSlotsOf(profile, underFrameArtRect(profile, key), underFrameArtSlot(profile, key)));
      const verdict = artWindowVerdict(template, key, findings);
      for (const v of verdict.fails) artWindowFailures.push(`${template}/${key} ${v}`);
      if (verdict.fixed) console.log(`${template}/${key}: its art window passes now — strike it from ART_WINDOW_KNOWN_FAILURES (lib/frames/art-window.ts)`);
    }
    // A painted shield (TODO 4.21b: the battle's defense shield) stays in
    // the master: the pack's mask, moved as the master's lower block was,
    // is held to the box the recipe records and the master to solid paint
    // under it.
    if (def.paintedShield) {
      const mask = await rgba(await fetchCached(def.paintedShield.mask), outW, outH);
      const found = paintedShieldFindings(def.paintedShield, mask, outW, outH, master, def.shift);
      for (const f of found.failures) edgeFailures.push(`${template}/${key} painted shield (${def.paintedShield.mask}): ${f}`);
    }
    await writeMaster(master, out, outW, outH);
    console.log(`wrote ${path.relative(process.cwd(), out)} (+ .webp) ${landscape ? `${outW}×${outH} ` : ""}from ${W}×${H}${def.transform === "rotate-cw" ? ", turned clockwise (no resample)" : ""}`);
    // The fuse bar's fade pieces (TODO 4.7's fuse, FUSE_BAR_FADE): this
    // key's finished master cut either side of the seam over the bar, its
    // alpha ramped — barfade/in/<key> and barfade/out/<key>.
    if (def.barFade) {
      for (const f of fuseBarFadeFindings(master, outW, outH, def.barFade)) edgeFailures.push(`${template}/${key} bar fade: ${f}`);
      for (const side of ["in", "out"]) {
        const { piece, box } = cutFuseBarFade(master, outW, outH, def.barFade, side);
        const file = path.join(outDir, template, "barfade", side, `${key}.png`);
        await writeCutout(piece, box, file);
        console.log(`wrote ${path.relative(process.cwd(), file)} (+ .webp) ${box.width}×${box.height} at ${box.x}, ${box.y}`);
      }
    }
    if (def.shield) {
      const mask = await rgba(await fetchCached(def.shield.mask), OUT_W, OUT_H);
      const { box } = def.shield;
      const shield = cutThroughMask(master, mask, OUT_W, box);
      await writeCutout(shield, box, path.join(outDir, template, "loyalty", `${key}.png`));
    }
  }
  for (const [key, why] of Object.entries(def.excluded ?? {})) {
    recipe[key] = [`NOT IMPORTED — ${why}`];
    if (dryRun) console.log(`${template}/${key}: skipped — ${why}`);
  }
  // A recipe's half masks (TODO 4.21b: split) — importer INPUTS, never
  // written: each is rasterised at the pack's size, turned with the masters
  // and held to the plain rectangle the recipe records (its half of the
  // card, every row), so the seam the provenance names is the pack's.
  if (def.halfMasks) {
    const { left, right, packSeamX: seamX } = def.halfMasks;
    // Both seams lie inside their spine: the pack's mask seam in the pack's,
    // the master's in the one the halves' move left.
    if (def.shift) for (const f of seamInsideSpine(def.halfMasks, def.shift)) edgeFailures.push(`${template} half masks: ${f}`);
    if (dryRun) {
      console.log(`${template}: half masks ${left} (left, x 0–${seamX - 1}) + ${right} (right, x ${seamX}–${outW - 1}) — checked, never published`);
    } else {
      if (def.transform !== "rotate-cw") throw new Error(`${template}: half masks are turned with a "rotate-cw" recipe only`);
      for (const [side, src, expect] of [
        ["left", left, { x0: 0, x1: seamX }],
        ["right", right, { x0: seamX, x1: outW }],
      ]) {
        const turned = rotateCwRgba8(await rgba(await fetchCached(src), outH, outW), outH, outW);
        const found = halfMaskFindings(turned, outW, outH, expect);
        for (const f of found.failures) edgeFailures.push(`${template} half mask ${side} (${src}): ${f}`);
        console.log(`${template}: half mask ${side} = ${src}, solid x ${found.x0}–${found.x1 - 1} of ${outW} (not published)`);
      }
    }
  }
  const plates = def.plates ? { ...def.plates } : undefined;
  if (plates && !dryRun) {
    // The colour keys, and the artifact plate `a` where the recipe names
    // one (TODO 4.25's Universes Beyond extended art: FRAME_PLATE_KEYS) —
    // but an `excluded` key's, which another build owns with its master
    // (TODO 4.15b: the futureshifted land's coloured plates).
    for (const key of [...COLORS, ...(plates.a ? ["a"] : [])]) if (!def.excluded?.[key]) await writePlate(plates[key], path.join(outDir, template, "pt", `${key}.png`), def.plateGains?.[key] ?? null, def.plateTone ?? null, def.plateGems?.[key] ?? null, def.plateRims?.[key] ?? null);
    console.log(`wrote ${template} plates`);
  }
  const symbols = def.symbols ? { ...def.symbols } : undefined;
  if (symbols && !dryRun) {
    for (const [key, src] of Object.entries(symbols)) {
      const shading = def.symbolShading?.[key];
      if (!shading) {
        await writePlate(src, path.join(outDir, template, "symbol", `${key}.png`));
        continue;
      }
      // PipGlyph's own shading over CC's shape (4.40's white sun, owner
      // Round 64): the symbol at its native size, repainted.
      const { data, info } = await sharp(await fetchCached(src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const shaded = shadeWhiteMedallionSymbol(data, info.width, info.height, shading);
      await writeCutout(shaded, { width: info.width, height: info.height }, path.join(outDir, template, "symbol", `${key}.png`));
    }
    console.log(`wrote ${template} symbol discs (${Object.keys(symbols).join(", ")})`);
  }
  // A pack's two-plate P/T image (4.21a's flip): drawn at its bounds on the
  // card, as CC draws it, and cut through each half mask into that plate's
  // box — pt/<colour>-top.png, pt/<colour>-bottom.png, native size.
  if (def.ptCut && !dryRun) {
    const { image, bounds, masks, boxes } = def.ptCut;
    const at = boundsPx(bounds, OUT_W, OUT_H);
    const maskData = Object.fromEntries(
      await Promise.all(Object.entries(masks).map(async ([name, src]) => [name, await rgba(await fetchCached(src), OUT_W, OUT_H)])),
    );
    for (const key of COLORS) {
      const file = await fetchCached(image[key]);
      const { width: iw, height: ih } = await sharp(file).metadata();
      const canvas = placeOnCanvas(await rgba(file, iw, ih), { ...at, width: iw, height: ih }, OUT_W, OUT_H);
      for (const [name, box] of Object.entries(boxes)) {
        const plate = cutThroughMask(canvas, maskData[name], OUT_W, box);
        await writeCutout(plate, box, path.join(outDir, template, "pt", `${key}-${name}.png`));
      }
    }
    console.log(`wrote ${template} plates (${Object.keys(boxes).map((n) => `pt/<colour>-${n}.png`).join(", ")})`);
  }
  // A pack's own bitmaps published beside the masters (4.21c's saga: the
  // chapter badge and the row divider), native size: <template>/<name>.png.
  const pieces = def.pieces ? { ...def.pieces } : undefined;
  if (pieces && !dryRun) {
    for (const [name, src] of Object.entries(pieces)) await writePlate(src, path.join(outDir, template, `${name}.png`));
    console.log(`wrote ${template} pieces (${Object.keys(pieces).map((n) => `${n}.png`).join(", ")})`);
  }
  // Masks a LATER recipe reads (the two-colour saga's pair masters, TODO
  // 4.6f): fetched into the cache so the pinned commit's bytes are at hand,
  // listed in provenance, never written to the build folder.
  if (def.maskInputs && !dryRun) {
    for (const src of Object.values(def.maskInputs)) await fetchCached(src);
  }
  provenance[template] = {
    source: "cardconjurer",
    repo: CC_REPO,
    commit: CC_COMMIT,
    ...(def.pack ? { pack: def.pack } : {}),
    converter: "scripts/import-cc-frames.mjs",
    output: `${outW}x${outH}, corners rounded to ${CORNER_RADIUS}px${def.keepCorners?.length ? ` (but ${def.keepCorners.join(", ")}: kept square, design to the corner)` : ""}, webp q${WEBP.quality}`,
    ...(landscape ? { orientation: "landscape", transform: def.transform } : {}),
    ...(def.shift ? { shift: describeBlockShift(def.shift, outW, outH) } : {}),
    ...(def.printRecut ? { printRecut: describeBattleRecut({ shield: def.paintedShield, ...def.printRecut }) } : {}),
    ...(def.transforms ? { transforms: def.transforms } : {}),
    colors: recipe,
    ...(def.halfMasks ? { halfMasks: describeHalfMasks(def.halfMasks, outW) } : {}),
    ...(def.barFade ? { barFade: describeFuseBarFade(def.barFade) } : {}),
    ...(def.paintedShield ? { paintedShield: describePaintedShield(def.paintedShield) } : {}),
    ...(def.finish ? { finish: def.finish.map(describeFinish) } : {}),
    ...(def.excluded ? { excluded: def.excluded } : {}),
    ...(plates ? { plates } : {}),
    ...(def.plateGems
      ? {
          plateGems: Object.fromEntries(
            Object.entries(def.plateGems).map(([key, g]) => [key, `${g.src} laid over the plate through ${g.masks.join(" + ")} (their alpha at ${g.at.x},${g.at.y}, the plate's place on the card)`]),
          ),
        }
      : {}),
    ...(def.plateGains ? { plateGains: def.plateGains } : {}),
    ...(def.plateTone ? { plateTone: { ...def.plateTone } } : {}),
    ...(def.plateRims
      ? {
          plateRims: Object.fromEntries(
            Object.entries(def.plateRims).map(([key, rim]) => [
              key,
              `alpha × the coverage (4×4 samples a px) of the plate's own traced rim, a ${rim.length}-point outline, within ${RIM_MARGIN} px (MH2_PLATE_RIMS, scripts/trace-plate-rims.mjs), nothing the margin keeps past the rim's own ink box (the half-opaque pixels inside the outline) cleared too: the paper, box foot and border round the plate cleared, rim and face kept as drawn`,
            ]),
          ),
        }
      : {}),
    ...(symbols ? { symbols: { ...symbols, output: "symbol/<colour>.png, native size" } } : {}),
    ...(def.symbolShading ? { symbolShading: Object.fromEntries(Object.entries(def.symbolShading).map(([k, s]) => [k, describeWhiteMedallionSymbol(s)])) } : {}),
    ...(def.shield ? { shield: { mask: def.shield.mask, box: def.shield.box, output: "loyalty/<colour>.png" } } : {}),
    ...(def.ptCut ? { ptCut: describePtCut(def.ptCut, OUT_W, OUT_H) } : {}),
    ...(pieces ? { pieces: { ...pieces, output: "<name>.png, native size" } } : {}),
    ...(def.maskInputs ? { maskInputs: { ...def.maskInputs, output: "not published — importer inputs for a later recipe" } } : {}),
    ...(def.printRecipe ? { printRecipe: Object.fromEntries(builtColors(def).filter((key) => !isBuiltRecipe(def.colors[key])).map((key) => [key, describePrintRecipe(def.printRecipe(key))])) } : {}),
    ...(def.notch
      ? {
          notch: {
            ...def.notch,
            output: "holostamp/<colour>.png: the notch the master paints, split off (the master written with the straight bar)",
            restored: { ...notchRestored, what: "sha256 of CC's master (corners cut, the oval cut cleared to 0,0,0,0) — what the published master with its piece laid over must draw (restoredZnrMaster)" },
          },
        }
      : {}),
    ...(def.recut ? { recut: def.recut } : {}),
    ...(def.barRecut ? { barRecut: { ...def.barRecut, effect: describeBarRecut(def.barRecut) } } : {}),
    ...(def.recutUp ? { recutUp: def.recutUp } : {}),
    ...(def.bridge ? { bridge: def.bridge } : {}),
    ...(def.masterPass ? { masterPass: def.masterPassNotes } : {}),
    // Per-key tones (a function) are recorded key by key.
    ...(def.tones
      ? { tones: typeof def.tones === "function" ? Object.fromEntries(builtColors(def).map((key) => [key, def.tones(key)])) : def.tones }
      : {}),
    // Files toned as they are loaded (CC_SOURCE_TONES), each region's gain.
    ...(describeSourceTones(def) ? { sourceTones: describeSourceTones(def) } : {}),
    sourceFiles: sourceFilesFor(def),
    notes: def.notes,
  };
}
// The published m15crown band a cut band reads (TODO 5.1d): this run's own
// output when the band was built in it, else a local copy — FRAMES_BUILD_DIR,
// .frames-cache (frames-fetch.mjs) or .frames-build — whose bytes are the
// manifest's (sha256), so a cut is always over the band the bucket serves.
const MANIFEST_FILE = path.resolve("lib/frames/frame-manifest.json");
const manifestFiles = fs.existsSync(MANIFEST_FILE) ? JSON.parse(fs.readFileSync(MANIFEST_FILE, "utf8")).files ?? {} : {};
function manifestShaOf(rel) {
  return manifestFiles[rel]?.sha256 ?? null;
}
function publishedBand(rel) {
  const want = manifestShaOf(`${rel}.png`);
  if (!want) throw new Error(`cut band: ${rel}.png is not in lib/frames/frame-manifest.json — publish the band first`);
  const dirs = [outDir, ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []), path.resolve(".frames-cache"), path.resolve(".frames-build")];
  for (const dir of dirs) {
    const file = path.join(dir, `${rel}.png`);
    if (!fs.existsSync(file)) continue;
    const sha = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    if (sha === want) return { file, sha };
    console.log(`cut band: ${path.relative(process.cwd(), file)} is not the published band (${sha.slice(0, 12)} ≠ ${want.slice(0, 12)}) — skipped`);
  }
  throw new Error(`cut band: no copy of ${rel}.png at the manifest's sha256 under ${dirs.map((d) => path.relative(process.cwd(), d) || ".").join(", ")} — build it (--only m15crown) or fetch the bucket's (scripts/frames-fetch.mjs)`);
}

// A published MASTER a cut reads (TODO 5.1c: the strip riders): this run's
// own output when the template was built in it (the master that is about to
// be published), else a local copy at the manifest's sha256 (FRAMES_BUILD_DIR,
// .frames-cache, .frames-build) — a piece is always cut from the bytes the
// bucket serves.
function localMaster(rel) {
  const own = path.join(outDir, `${rel}.png`);
  if (fs.existsSync(own)) return { file: own, sha: createHash("sha256").update(fs.readFileSync(own)).digest("hex"), fresh: true };
  const want = manifestShaOf(`${rel}.png`);
  if (!want) throw new Error(`strip rider: ${rel}.png is neither in this run's output nor in lib/frames/frame-manifest.json — build or publish the master first`);
  for (const dir of [...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []), path.resolve(".frames-cache"), path.resolve(".frames-build")]) {
    const file = path.join(dir, `${rel}.png`);
    if (!fs.existsSync(file)) continue;
    const sha = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    if (sha === want) return { file, sha, fresh: false };
    console.log(`strip rider: ${path.relative(process.cwd(), file)} is not the published master (${sha.slice(0, 12)} ≠ ${want.slice(0, 12)}) — skipped`);
  }
  throw new Error(`strip rider: no copy of ${rel}.png at the manifest's sha256 — build it (--only <template>) or fetch the bucket's (scripts/frames-fetch.mjs)`);
}

// The flipside strip riders (TODO 5.1c): each modal template's masters' tabs
// cut through the pack's Flipside mask (the full-alpha interior eroded by
// one pixel and snapped to the HD grid's 2 × 2 px blocks — a piece over its
// own master is then byte-identical at HD and at the 750 bake) into
// <out>/<template>/strip/<key>.png + .webp, from the
// PUBLISHED masters (localMaster) — after the template loop, so a template
// built in this run cuts from its own fresh output; the extra `l` key from
// the land pair's grey `c` master.
for (const [template, def] of Object.entries(CC_TEMPLATES)) {
  if (!def.strip || (only && !only.includes(template))) continue;
  const spec = def.strip;
  const recipe = {};
  const sources = {};
  const stripFailures = [];
  let inside = null;
  for (const key of stripRiderKeys(spec)) {
    const out = path.join(outDir, template, "strip", `${key}.png`);
    const src = stripRiderSourceOf(template, key, spec);
    sources[key] = `${src}.png`;
    if (dryRun) {
      recipe[key] = describeStripRider(template, key, spec, manifestShaOf(`${src}.png`) ?? "(unpublished)");
      console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}`);
      continue;
    }
    const { file, sha, fresh } = localMaster(src);
    recipe[key] = describeStripRider(template, key, spec, sha);
    const { data: master, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== OUT_W || info.height !== OUT_H) throw new Error(`${file} is ${info.width}×${info.height}, not ${OUT_W}×${OUT_H}`);
    inside ??= stripRiderInterior(await rgba(await fetchCached(spec.mask), OUT_W, OUT_H), OUT_W, OUT_H, spec);
    const piece = cutStripRider(master, inside, OUT_W, spec.box);
    const findings = stripRiderFindings(piece, master, inside, OUT_W, OUT_H, spec.box);
    for (const f of findings.failures) stripFailures.push(`${template}/strip/${key}: ${f}`);
    await writeCutout(piece, spec.box, out);
    console.log(`wrote ${path.relative(process.cwd(), out)} (+ .webp) ${spec.box.width}×${spec.box.height} from ${path.relative(process.cwd(), file)}${fresh ? " (this run)" : ` (published ${sha.slice(0, 12)})`}: ${findings.opaque} opaque px, 0 partial`);
  }
  for (const f of stripFailures) edgeFailures.push(f);
  if (!dryRun && provenance[template]) {
    provenance[template].strip = {
      mask: spec.mask,
      box: spec.box,
      erodePx: spec.erode,
      snapPx: spec.snap,
      keys: stripRiderKeys(spec),
      sources,
      output: "strip/<key>.png (+ .webp), the piece's box at 1:1",
      colors: recipe,
    };
  }
}
// The adventure's spell PAGE pieces (TODO 4.26): each key's PUBLISHED master
// (localMaster — this run's own output first, else a local copy at the
// manifest's sha256) cropped to the page's box through the alpha of CC's
// bookLeft mask (native 1500 × 2100) into <out>/<template>/page/<key>.png +
// .webp — after the template loop, like the strip riders.
for (const [template, def] of Object.entries(CC_TEMPLATES)) {
  if (!def.page || (only && !only.includes(template))) continue;
  const spec = def.page;
  const recipe = {};
  const sources = {};
  const pageFailures = [];
  let mask = null;
  for (const key of spec.keys) {
    const out = path.join(outDir, template, "page", `${key}.png`);
    const src = `${template}/${key}`;
    sources[key] = `${src}.png`;
    if (dryRun) {
      recipe[key] = describeAdventurePage(template, key, spec, manifestShaOf(`${src}.png`) ?? "(unpublished)");
      console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}`);
      continue;
    }
    const { file, sha, fresh } = localMaster(src);
    recipe[key] = describeAdventurePage(template, key, spec, sha);
    const { data: master, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== OUT_W || info.height !== OUT_H) throw new Error(`${file} is ${info.width}×${info.height}, not ${OUT_W}×${OUT_H}`);
    mask ??= await rgba(await fetchCached(spec.mask), OUT_W, OUT_H);
    const piece = cutThroughMask(master, mask, OUT_W, spec.box);
    const findings = adventurePageFindings(piece, master, mask, OUT_W, OUT_H, spec.box);
    for (const f of findings.failures) pageFailures.push(`${template}/page/${key}: ${f}`);
    await writeCutout(piece, spec.box, out);
    console.log(`wrote ${path.relative(process.cwd(), out)} (+ .webp) ${spec.box.width}×${spec.box.height} from ${path.relative(process.cwd(), file)}${fresh ? " (this run)" : ` (published ${sha.slice(0, 12)})`}: ${findings.opaque} opaque px, ${findings.partial} partial (the mask's soft edge)`);
  }
  for (const f of pageFailures) edgeFailures.push(f);
  if (!dryRun && provenance[template]) {
    provenance[template].page = {
      mask: spec.mask,
      box: spec.box,
      keys: [...spec.keys],
      sources,
      unusedMasks: spec.unused,
      output: "page/<key>.png (+ .webp), the piece's box at 1:1 — drawn by the partPage overlay slot (lib/cards/template-layout.ts ADVENTURE_PAGE) where the spell's colour differs from the creature's",
      colors: recipe,
    };
  }
}
// Overlay bands (TODO 4.6a: the legendary crown). Composited on the full card
// at the pack's native size in CC's order — the black cover, then the crown
// (a pair's two crowns lerped through the untilted crown ramp) — downscaled
// once, the card corner cut, checked, then cropped to the band's rows.
for (const [folder, def] of Object.entries(CC_OVERLAY_BANDS)) {
  if (only && !only.includes(folder)) continue;
  const { band } = def;
  const recipe = {};
  const { width: W, height: H } = band.compositeSize;
  // A generic band (`layers`) places its own pieces; the others draw a cover strip.
  const coverBox = band.cover ? rectPx(band.cover, W, H) : null;
  const crownBox = rectPx(band.crown, W, H);
  let cover = null;
  const bandFailures = [];
  const m15Art = getFrameProfile("m15").artSlot;
  for (const key of def.keys) {
    const out = path.join(outDir, folder, `${key}.png`);
    if (def.layers) {
      // A generic band (TODO 4.6f, wave 2b: the extended-art crown): placed
      // layers at CC's bounds in CC's draw order over a clear canvas, then
      // the band's own findings.
      const layers = def.layers(key);
      recipe[key] = layers.map(describeLayer);
      if (dryRun) {
        console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}`);
        continue;
      }
      const images = [{ data: Buffer.alloc(W * H * 4) }];
      for (const l of layers) {
        const box = rectPx(l.at, W, H);
        // A toned file (the LOTR ring's crowns, TODO 4.11) is toned at its
        // own size, as it loads, before it is placed.
        const load = async (src) => placeOnCanvas(await toneLoaded(src, await rgba(await fetchCached(src), box.width, box.height), box.width, box.height), box, W, H);
        const data = l.right ? blendPair(await load(l.src), await load(l.right), W, H, l.ramp) : await load(l.src);
        // A layer through a whole-card mask (TODO 4.11 wave 2: the stained
        // glass pair crown's dome, through the pack's Inner Crown mask).
        images.push({ data, erase: l.erase, mask: l.mask ? await rgba(await fetchCached(l.mask), W, H) : undefined });
      }
      const composite = toRgba8(compositeLayers(images, W, H));
      const full =
        W === OUT_W && H === OUT_H
          ? composite
          : await sharp(composite, { raw: { width: W, height: H, channels: 4 } }).resize(OUT_W, OUT_H, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
      roundCornersRgba8(full, OUT_W, OUT_H, CORNER_RADIUS, def.keepCorners ?? []);
      const findings = def.findings(full, OUT_W, OUT_H, band.rows);
      for (const f of findings.failures) bandFailures.push(`${folder}/${key}: ${f}`);
      const cropped = cropRows(full, OUT_W, band.rows);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const image = sharp(cropped, { raw: { width: OUT_W, height: band.rows, channels: 4 } });
      await image.clone().png({ compressionLevel: 9 }).toFile(out);
      await image.clone().webp(WEBP).toFile(out.replace(/\.png$/, ".webp"));
      console.log(
        `wrote ${path.relative(process.cwd(), out)} (+ .webp) ${OUT_W}×${band.rows} at ${W}×${H}: last alpha row ${findings.lastAlphaRow}, outline peak row ${findings.peakRow}, ${findings.summary ?? `cover ${findings.cover.join(",")}`}`,
      );
      continue;
    }
    if (def.cut) {
      // A cut band (TODO 5.1d: the double-faced bodies' crowns): our
      // published m15crown band — read from this run's output or a local
      // copy at the manifest's sha256 — cut through the CC twin's alpha
      // round the well (scripts/lib/cc-frames.mjs cutCrownBand).
      const r = cutCrownRecipe(folder, key);
      if (dryRun) {
        recipe[key] = describeCutCrown(folder, key, manifestShaOf(`${r.band}.png`) ?? "(unpublished)");
        console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}`);
        continue;
      }
      const { file: bandFile, sha: bandSha } = publishedBand(r.band);
      recipe[key] = describeCutCrown(folder, key, bandSha);
      const bandPixels = await sharp(bandFile).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (bandPixels.info.width !== OUT_W || bandPixels.info.height !== band.rows) throw new Error(`${bandFile} is ${bandPixels.info.width}×${bandPixels.info.height}, the band is ${OUT_W}×${band.rows}`);
      const twinFile = await fetchCached(r.twin);
      const twinMeta = await sharp(twinFile).metadata();
      if (twinMeta.width !== DFC_CROWN_TWIN_SIZE.width || twinMeta.height !== DFC_CROWN_TWIN_SIZE.height) throw new Error(`${r.twin} is ${twinMeta.width}×${twinMeta.height}, the twins are 1418×350 (the source moved?)`);
      const twin = placeTwin(await sharp(twinFile).ensureAlpha().raw().toBuffer(), band.rows);
      const { piece, circle, refLuma } = cutCrownBand(bandPixels.data, twin, r.well, OUT_W, band.rows);
      const findings = cutCrownFindings(piece, bandPixels.data, twin, r.well, circle, OUT_W, band.rows);
      for (const f of findings.failures) bandFailures.push(`${folder}/${key}: ${f}`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const image = sharp(piece, { raw: { width: OUT_W, height: band.rows, channels: 4 } });
      await image.clone().png({ compressionLevel: 9 }).toFile(out);
      await image.clone().webp(WEBP).toFile(out.replace(/\.png$/, ".webp"));
      const well = circle ? `the well's circle (${circle.cx.toFixed(1)}, ${circle.cy.toFixed(1)}) r ${circle.r.toFixed(1)} (fit ${circle.maxErr.toFixed(2)} px)` : "the housing's teardrop";
      console.log(
        `wrote ${path.relative(process.cwd(), out)} (+ .webp) ${OUT_W}×${band.rows}: ${well}, its hole ending at row ${findings.holeBottom}, twin leg luma ${refLuma.toFixed(1)}, fill ${findings.fillMean?.join(",")} vs the band's leg ${findings.legMean?.join(",")}`,
      );
      continue;
    }
    const r = crownBandRecipe(key, band);
    // An inner crown (TODO 4.7: the Nyx dress's starfield strip) is the
    // band's last layer, 1:1 at the composite's size.
    const innerRecipe = def.inner ? innerCrownRecipe(def.inner, key) : null;
    recipe[key] = [...describeCrownBand(r, band), ...(innerRecipe ? [describeInnerCrown(def.inner, innerRecipe)] : [])];
    if (dryRun) {
      console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}`);
      continue;
    }
    cover ??= placeOnCanvas(await rgba(await fetchCached(r.cover), coverBox.width, coverBox.height), coverBox, W, H);
    const place = async (src) => placeOnCanvas(await rgba(await fetchCached(src), crownBox.width, crownBox.height), crownBox, W, H);
    // A pair: the two crowns blended across the crown ramp by the same
    // helper the pair masters use (scripts/lib/pair-ramp.mjs blendPair).
    const left = await place(r.left);
    const crown = r.right ? blendPair(left, await place(r.right), W, H, r.ramp) : left;
    let innerLayer = null;
    if (innerRecipe) {
      const box = def.inner.box;
      const placeInner = async (src) => {
        const file = await fetchCached(src);
        const meta = await sharp(file).metadata();
        if (meta.width !== box.width || meta.height !== box.height) throw new Error(`${src} is ${meta.width}×${meta.height}, the inner crown is ${box.width}×${box.height} (the source moved?)`);
        return placeOnCanvas(await rgba(file, box.width, box.height), box, W, H);
      };
      const leftInner = await placeInner(innerRecipe.left);
      innerLayer = innerRecipe.right ? blendPair(leftInner, await placeInner(innerRecipe.right), W, H, innerRecipe.ramp) : leftInner;
    }
    const composite = toRgba8(compositeLayers([{ data: cover }, { data: crown }, ...(innerLayer ? [{ data: innerLayer }] : [])], W, H));
    const full = await sharp(composite, { raw: { width: W, height: H, channels: 4 } })
      .resize(OUT_W, OUT_H, { fit: "fill", kernel: "lanczos3" })
      .raw()
      .toBuffer();
    roundCornersRgba8(full, OUT_W, OUT_H, CORNER_RADIUS);
    const findings = crownBandFindings(full, OUT_W, OUT_H, band.rows, m15Art);
    if (findings.lastAlphaRow >= band.rows) bandFailures.push(`${folder}/${key}: alpha down to row ${findings.lastAlphaRow}, past the band's ${band.rows} rows`);
    if (Math.abs(findings.peakRow - 42) > 2) bandFailures.push(`${folder}/${key}: crown peak at row ${findings.peakRow}, the prints' is 42 ± 2`);
    if (findings.artMaxAlpha > 127) bandFailures.push(`${folder}/${key}: α ${findings.artMaxAlpha} over the M15 art slot (a shadow only: ≤ 127)`);
    const cropped = cropRows(full, OUT_W, band.rows);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const image = sharp(cropped, { raw: { width: OUT_W, height: band.rows, channels: 4 } });
    await image.clone().png({ compressionLevel: 9 }).toFile(out);
    await image.clone().webp(WEBP).toFile(out.replace(/\.png$/, ".webp"));
    console.log(
      `wrote ${path.relative(process.cwd(), out)} (+ .webp) ${OUT_W}×${band.rows} from ${W}×${H}: last alpha row ${findings.lastAlphaRow}, peak row ${findings.peakRow}, art slot α ≤ ${findings.artMaxAlpha} (${findings.artPartialPct.toFixed(2)} % above 0.05)`,
    );
  }
  for (const f of bandFailures) edgeFailures.push(f);
  provenance[folder] = {
    source: "cardconjurer",
    repo: CC_REPO,
    commit: CC_COMMIT,
    pack: def.pack,
    converter: "scripts/import-cc-frames.mjs",
    kind: "overlay",
    output: def.cut
      ? `${OUT_W}x${band.rows} cut band: the published m15crown band (rows 0–${band.rows - 1}) cut through the twin's alpha round the well, webp q${WEBP.quality}`
      : `${OUT_W}x${band.rows} overlay band: rows 0–${band.rows - 1} of a ${OUT_W}x${OUT_H} card composited at ${W}x${H}, corners rounded to ${CORNER_RADIUS}px${def.keepCorners?.length ? ` (but ${def.keepCorners.join(", ")}: kept square, design to the corner)` : ""}, webp q${WEBP.quality}`,
    colors: recipe,
    ...(def.layers && describeFileTones(def.keys.flatMap((key) => def.layers(key).map((l) => l.src))) ? { sourceTones: describeFileTones(def.keys.flatMap((key) => def.layers(key).map((l) => l.src))) } : {}),
    sourceFiles: def.cut
      ? cutCrownSourceFiles(folder)
      : def.layers
        ? sourceFilesFor({ colors: Object.fromEntries(def.keys.map((key) => [key, def.layers(key)])) })
        : [...new Set([...crownBandSourceFiles(def.keys, band), ...(def.inner ? def.keys.flatMap((key) => { const i = innerCrownRecipe(def.inner, key); return i.right ? [i.left, i.right] : [i.left]; }) : [])])].sort(),
    ...(def.cut ? { bands: Object.fromEntries(def.keys.map((key) => [key, `m15crown/${key}.png`])) } : {}),
    notes: def.notes,
  };
}
// Rider sets (TODO 5.1a: the transform icon glyphs). Each file rasterised
// to the set's square size — sharp at density 300 for an SVG, Lanczos for a
// PNG — and written as <out>/<folder>/<key>.png + .webp. No card canvas, no
// corner, no edge contract: a rider is drawn inside a master's own well.
for (const [folder, def] of Object.entries(CC_RIDERS)) {
  if (only && !only.includes(folder)) continue;
  const recipe = {};
  for (const [key, src] of Object.entries(def.files)) {
    const out = path.join(outDir, folder, `${key}.png`);
    recipe[key] = [`${src} rasterised at ${def.size}×${def.size}`];
    if (dryRun) {
      console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}`);
      continue;
    }
    const data = await rgba(await fetchCached(src), def.size, def.size);
    // The disc's corners must be clear: a rider that fills its square would
    // overdraw the well's ring (and a mana symbol its neighbours).
    const corner = data[3];
    if (corner !== 0) throw new Error(`${folder}/${key}: the rider's corner is not clear (α ${corner})`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const image = sharp(data, { raw: { width: def.size, height: def.size, channels: 4 } });
    await image.clone().png({ compressionLevel: 9 }).toFile(out);
    await image.clone().webp(WEBP).toFile(out.replace(/\.png$/, ".webp"));
    console.log(`wrote ${path.relative(process.cwd(), out)} (+ .webp) ${def.size}×${def.size}`);
  }
  provenance[folder] = {
    source: "cardconjurer",
    repo: CC_REPO,
    commit: CC_COMMIT,
    pack: def.pack,
    converter: "scripts/import-cc-frames.mjs",
    kind: "rider",
    output: `${def.output ?? `${def.size}x${def.size} rider glyphs (a black disc, the glyph in white)`}, webp q${WEBP.quality}`,
    colors: recipe,
    sourceFiles: [...Object.values(def.files)].sort(),
    notes: def.notes,
  };
}
// The holofoil stamp's notch pieces (TODO 4.9c): CC's arch geometry, the rim
// tinted to our master's bar, the oval region cut clear — see
// scripts/lib/cc-frames.mjs HOLO_STAMP_NOTCHES. Written 1:1 at the piece's
// native size (the slot stretches it over CC's bounds).
const masterDirs = [outDir, path.resolve(process.env.FRAMES_BUILD_DIR ?? ".frames-cache")];
function notchMasterPath(rel, what) {
  for (const dir of masterDirs) {
    const file = path.join(dir, `${rel}.png`);
    if (fs.existsSync(file)) return file;
  }
  throw new Error(`notch ${what}: no master ${rel}.png under ${masterDirs.join(" or ")} — build it, or fetch the bucket's with scripts/frames-fetch.mjs`);
}
async function notchMasterPixels(rel, what) {
  const file = notchMasterPath(rel, what);
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== OUT_W || info.height !== OUT_H) throw new Error(`${file} is ${info.width}×${info.height}, not ${OUT_W}×${OUT_H}`);
  return { file, data, width: info.width };
}
for (const [folder, def] of Object.entries(HOLO_STAMP_NOTCHES)) {
  if (only && !only.includes(folder)) continue;
  if (def.pieces) {
    // A notch made of the pack's OWN piece per key (TODO 4.11: the Lord of
    // the Rings scroll — its rim is textured parchment, no flat bar to
    // tint): placed at its bounds on a clear card at the pack's size,
    // downscaled once with the card, cut to its box, the triangle cleared.
    const recipe = {};
    const notchFailures = [];
    const { width: CW, height: CH } = def.compositeSize;
    const box = { x: Math.round((def.shape.bounds.leftPct / 100) * OUT_W), y: Math.round((def.shape.bounds.topPct / 100) * OUT_H), ...def.shape.size };
    // Placed at the bounds on the pack's card, downscaled with it, cut to the box.
    const placeOnPackCard = async (src) => {
      const file = await fetchCached(src);
      const meta = await sharp(file).metadata();
      // A piece the pack draws at bounds other than its own size (TODO 4.11
      // wave 2: the Enchanting Tales stamp, 306 × 176 at 229 × 132 of the
      // 2010 px card) names its `nativeSize` and is resampled ONCE, straight
      // to its HD box (placeAt, on a card of the HD size).
      const native = def.nativeSize ?? def.placeAt;
      if (meta.width !== native.width || meta.height !== native.height) throw new Error(`${src} is ${meta.width}×${meta.height}, the recipe says ${native.width}×${native.height} (the source moved?)`);
      if (def.nativeSize && (CW !== OUT_W || CH !== OUT_H || sourceTonesOf(src))) throw new Error(`${src}: a resampled piece is placed on the ${OUT_W}×${OUT_H} card, untoned`);
      // A toned piece (the LOTR ring's stamps, TODO 4.11), toned as it loads.
      const loaded = def.nativeSize
        ? await rgba(file, def.placeAt.width, def.placeAt.height)
        : await toneLoaded(src, await rgba(file, meta.width, meta.height), meta.width, meta.height);
      return placeOnCanvas(loaded, def.placeAt, CW, CH);
    };
    const placeAndCut = async (src) => {
      // A pair's piece (TODO 5.9: a Double Feature dual's arch, from its
      // first colour into its second): the two pieces placed on the pack's
      // card and lerped across the ramp there, before the one downscale.
      const canvas =
        typeof src === "string"
          ? await placeOnPackCard(src)
          : blendPair(await placeOnPackCard(src.src), await placeOnPackCard(src.right), CW, CH, src.ramp);
      // (A pack drawn at HD — the ring, 4.11 — passes through unchanged: a
      // same-size Lanczos resize is the identity.)
      const full = await sharp(canvas, { raw: { width: CW, height: CH, channels: 4 } }).resize(OUT_W, OUT_H, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
      const piece = Buffer.alloc(box.width * box.height * 4);
      for (let y = 0; y < box.height; y += 1) full.copy(piece, y * box.width * 4, ((box.y + y) * OUT_W + box.x) * 4, ((box.y + y) * OUT_W + box.x + box.width) * 4);
      return piece;
    };
    let stamp = null;
    if (def.stampShape && !dryRun) {
      const shapePiece = await placeAndCut(def.stampShape);
      stamp = new Uint8Array(box.width * box.height);
      for (let p = 0; p < stamp.length; p += 1) stamp[p] = shapePiece[p * 4 + 3];
    }
    // The cut: the pack's triangle (the Universes Beyond hole) or its oval
    // (TODO 4.11: the MUL Tarkir notch).
    const cut = notchCutOf(def);
    const cutWords = def.triangle
      ? `the triangle ${def.triangle.points.map((p) => p.join(",")).join(" / ")} px, corner radius ${def.triangle.radius}`
      : `the oval ${def.oval.leftPct.toFixed(4)}/${def.oval.topPct.toFixed(4)}/${def.oval.widthPct.toFixed(4)}×${def.oval.heightPct.toFixed(4)} %`;
    for (const key of def.keys) {
      const out = path.join(outDir, folder, `${key}.png`);
      recipe[key] = [
        `${describeNotchPiece(def.pieces[key])} at ${def.placeAt.x},${def.placeAt.y} ${def.placeAt.width}×${def.placeAt.height} px of a clear ${CW}×${CH} card, ${def.nativeSize ? `resampled once from ${def.nativeSize.width}×${def.nativeSize.height} (Lanczos)` : CW === OUT_W && CH === OUT_H ? "1:1 (no resample)" : `downscaled once to ${OUT_W}×${OUT_H}`}, cut to ${box.width}×${box.height} at ${box.x},${box.y}`,
        ...(def.clearAlphaBelow !== undefined ? [`every pixel under α ${def.clearAlphaBelow} cleared (the pack's soft glow above the arch)`] : []),
        ...(def.clearAboveY !== undefined ? [`the rows above card row ${def.clearAboveY} cleared (the master's own page shows there)`] : []),
        ...(def.clearOutside !== undefined ? [`cleared outside card x ${def.clearOutside.x0}–${def.clearOutside.x1}, rows to ${def.clearOutside.y1} (the master's own flat ground shows there)`] : []),
        ...(def.blackoutCapturePx !== undefined
          ? [`the pack's capture (luma > ${def.capture.minLuma} in box x ${def.capture.x0}–${def.capture.x1}, rows ${def.capture.y0}–${def.capture.y1}) painted opaque ${def.fillRgb ? def.fillRgb.join(",") : "black"}, grown ${def.blackoutCapturePx} px`]
          : []),
        `${cutWords}, plus ${def.cutMarginPx} px cut to transparent${def.blackoutPx ? `, the ${def.blackoutPx} px round it painted opaque ${def.fillRgb ? def.fillRgb.join(",") : "black"}` : " (no ring painted round it)"}`,
      ];
      if (dryRun) {
        console.log(`${path.relative(process.cwd(), out)} ← ${recipe[key].join(" + ")}`);
        continue;
      }
      // The pack's own hologram shape blacked out first where it reaches past
      // the hole's ring (TODO 4.11: the ring's triangle sits 8–10 px higher
      // than the printed stamp) — then the hole cut and its ring blacked.
      const placedPiece = await placeAndCut(def.pieces[key]);
      // A piece with a soft glow round its drawing (TODO 5.9: the Double
      // Feature arch's white halo, α ≤ 45, where print draws the box dark)
      // drops every pixel under `clearAlphaBelow`.
      if (def.clearAlphaBelow !== undefined) {
        for (let o = 0; o < placedPiece.length; o += 4) if (placedPiece[o + 3] < def.clearAlphaBelow) placedPiece.fill(0, o, o + 4);
      }
      // A piece whose top rows are the master's own page (TODO 4.11 wave 2:
      // the MKM dossier's parchment above its arch, within 3 levels of the
      // masters') drops them, card rows above `clearAboveY`: the
      // downscale's ringing at the piece's top edge drew a light line there.
      if (def.clearAboveY !== undefined) placedPiece.fill(0, 0, Math.max(0, def.clearAboveY - box.y) * box.width * 4);
      // A piece whose outer columns and foot are the master's own flat ground
      // (TODO 4.11 wave 2: the Breaking News strip's charcoal over the
      // master's same charcoal) keeps only `clearOutside`'s card px: the
      // downscale rang one px inside the piece's bounds there.
      if (def.clearOutside !== undefined) {
        const { x0, x1, y1 } = def.clearOutside;
        for (let y = 0; y < box.height; y += 1) {
          for (let x = 0; x < box.width; x += 1) {
            if (box.x + x >= x0 && box.x + x <= x1 && box.y + y <= y1) continue;
            placedPiece.fill(0, (y * box.width + x) * 4, (y * box.width + x) * 4 + 4);
          }
        }
      }
      if (def.blackoutStampGrowPx !== undefined) blackoutStampShape(placedPiece, stamp, box.width, box.height, def.blackoutStampGrowPx);
      // A capture painted in the piece itself (TODO 4.11: the MUL Tarkir
      // well) is read off the placed piece before the cut: held inside it.
      const captured = def.capture ? capturePlane(placedPiece, box.width, box.height, def.capture) : null;
      // A capture painted where print sets no hologram (TODO 4.11 wave 2:
      // the MKM dossier's, 5–7 px below the prints' oval) is blacked out
      // whole first, grown `blackoutCapturePx` — the well is black round
      // the hologram on print — and the prints' oval cut after.
      const captureBlacked = def.blackoutCapturePx !== undefined;
      if (captureBlacked) {
        if (!captured) throw new Error(`${folder}: blackoutCapturePx needs a capture box`);
        blackoutStampShape(placedPiece, captured, box.width, box.height, def.blackoutCapturePx, def.fillRgb);
      }
      // (TODO 4.11 wave 2: a notch whose ground round the hologram is not
      // black — the Breaking News strip's charcoal — names it, `fillRgb`.)
      const piece = blackoutAndCut(placedPiece, def.shape, cut, def.cutMarginPx, def.blackoutPx, def.fillRgb);
      // A well flattened into its master's footer tone (TODO 4.11 wave 2:
      // the Enchanting Tales piece's darker outer ring), alpha kept.
      let wellNote = "";
      if (def.wellTone) {
        const { data: m, width: mw } = await notchMasterPixels(`${def.wellTone.master}/${key}`, key);
        const o = (def.wellTone.at.y * mw + def.wellTone.at.x) * 4;
        if (m[o + 3] !== 255) throw new Error(`${folder}/${key}: the footer tone at ${def.wellTone.at.x},${def.wellTone.at.y} is not opaque`);
        const tone = [m[o], m[o + 1], m[o + 2]];
        const flattened = flattenNearToneRgba8(piece, tone, def.wellTone.within);
        const filled = fillRowsOutsideCut(piece, def.shape, cut, def.cutMarginPx, def.wellTone.footerFromRow, tone);
        wellNote = `, well flattened into ${tone.join(",")} (${flattened} px; ${filled} px of rows ${def.wellTone.footerFromRow} on filled)`;
        recipe[key].push(`the well flattened into ${def.wellTone.master}/${key}.png's footer tone ${tone.join(",")} (every pixel within ${def.wellTone.within} levels, alpha kept), and from row ${def.wellTone.footerFromRow} of the piece down every pixel of the piece outside the cut that tone, opaque (the master's flat footer under it)`);
      }
      // With the shape blacked out, the hologram check is the shape's own
      // (every pixel of it black or clear), not "nothing outside the ring".
      const findings = pieceNotchFindings(piece, def.shape, cut, def.cutMarginPx, def.blackoutPx, def.blackoutStampGrowPx !== undefined || captureBlacked ? null : (captured ?? stamp), def.fillRgb);
      if (def.blackoutStampGrowPx !== undefined) findings.failures.push(...stampShapeBlackFindings(piece, stamp, box.width, box.height).failures);
      if (captureBlacked) findings.failures.push(...stampShapeBlackFindings(piece, captured, box.width, box.height, def.fillRgb).failures);
      for (const f of findings.failures) notchFailures.push(`${folder}/${key}: ${f}`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const image = sharp(piece, { raw: { width: box.width, height: box.height, channels: 4 } });
      await image.clone().png({ compressionLevel: 9 }).toFile(out);
      await image.clone().webp(WEBP).toFile(out.replace(/\.png$/, ".webp"));
      console.log(`wrote ${path.relative(process.cwd(), out)} (+ .webp) ${box.width}×${box.height}: ${findings.opaque} opaque px, cut clear ${findings.cutClear}, ${def.blackoutPx ? `ring black ${findings.ringBlack}` : "no ring painted"}, stamp shape outside α ≤ ${findings.stampOutside}${wellNote}`);
    }
    for (const f of notchFailures) edgeFailures.push(f);
    provenance[folder] = {
      source: "cardconjurer",
      repo: CC_REPO,
      commit: CC_COMMIT,
      pack: def.pack,
      converter: "scripts/import-cc-frames.mjs",
      kind: "overlay",
      output: `${box.width}x${box.height} notch piece (1:1 at ${OUT_W}x${OUT_H}, at ${box.x},${box.y}), the ${def.triangle ? "triangle" : "oval"} region cut to transparent, webp q${WEBP.quality}`,
      colors: recipe,
      cut: { ...(def.triangle ? { triangle: def.triangle } : { oval: def.oval }), marginPx: def.cutMarginPx, blackoutPx: def.blackoutPx, what: `the hologram capture inside the pack's ${def.triangle ? "triangle" : "oval"} — never published${def.blackoutPx ? "; the ring round the cut painted black" : "; no ring painted round the cut"}` },
      ...(describeFileTones(notchSourceFiles(def)) ? { sourceTones: describeFileTones(notchSourceFiles(def)) } : {}),
      sourceFiles: notchSourceFiles(def),
      notes: def.notes,
    };
    continue;
  }
  const recipe = {};
  const { width: PW, height: PH } = def.shape.size;
  let piece = null;
  const notchFailures = [];
  for (const key of def.keys) {
    const out = path.join(outDir, folder, `${key}.png`);
    const perColumn = def.rampKeys?.includes(key) === true;
    if (dryRun) {
      const unknown = perColumn ? Array.from({ length: PW }, () => ["?", "?", "?"]) : ["?", "?", "?"];
      console.log(`${path.relative(process.cwd(), out)} ← ${describeNotch(def, key, unknown).join(" + ")}`);
      continue;
    }
    if (!piece) {
      const file = await fetchCached(def.shape.src);
      const meta = await sharp(file).metadata();
      const native = def.shape.nativeSize ?? def.shape.size;
      if (meta.width !== native.width || meta.height !== native.height) throw new Error(`${def.shape.src} is ${meta.width}×${meta.height}, the recipe says ${native.width}×${native.height} (the source moved?)`);
      // A piece that is not 1:1 at HD (TODO 4.25: the Universes Beyond
      // stamp) is resampled once to its box and its flat regions snapped.
      piece = def.shape.nativeSize
        ? snapResampledPiece(def.shape, await sharp(file).ensureAlpha().resize(PW, PH, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer())
        : await sharp(file).ensureAlpha().raw().toBuffer();
      // The foot columns every key is checked at must be solid rim in CC's
      // piece: the published-object test reads them without the piece.
      const off = footRunsSolid(def.shape, piece, NOTCH_FOOT[folder]);
      if (off.length) throw new Error(`${folder}: NOTCH_FOOT row ${NOTCH_FOOT[folder].y} is not solid rim in ${def.shape.src} at x ${off.join(", ")}`);
    }
    const { file: masterFile, data: master, width } = await notchMasterPixels(def.barOf[key], key);
    // A flat key samples one column; a pair key reads the bar at every
    // column of the piece's bounds (its bar is the pinline ramp), and the
    // other masters the pair key is drawn over must hold the same bar.
    const tint = perColumn ? sampleBarColumns(master, width, def.barSample, def.shape) : sampleBar(master, width, def.barSample);
    if (perColumn) {
      for (const rel of def.barSharedBy?.[key] ?? []) {
        const shared = await notchMasterPixels(rel, `${key} (shared by ${rel})`);
        const gap = columnTintGap(tint, sampleBarColumns(shared.data, shared.width, def.barSample, def.shape));
        if (gap.max > def.barSample.tolerance) {
          notchFailures.push(`${folder}/${key}: ${rel}.png's bar under the notch differs from ${def.barOf[key]}.png's by ${gap.max} levels at piece column ${gap.at} — it needs its own key`);
        }
      }
    }
    const built = buildNotch(def.shape, piece, tint, notchCutOf(def), def.cutMarginPx);
    const findings = notchFindings(built, def.shape, piece, tint, notchCutOf(def), def.cutMarginPx, NOTCH_FOOT[folder]);
    for (const f of findings.failures) notchFailures.push(`${folder}/${key}: ${f}`);
    recipe[key] = describeNotch(def, key, tint);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const image = sharp(built, { raw: { width: PW, height: PH, channels: 4 } });
    await image.clone().png({ compressionLevel: 9 }).toFile(out);
    await image.clone().webp(WEBP).toFile(out.replace(/\.png$/, ".webp"));
    const rim = perColumn ? `per column (${describeColumnTint(def, tint)})` : tint.join(",");
    console.log(
      `wrote ${path.relative(process.cwd(), out)} (+ .webp) ${PW}×${PH}: rim ${rim} from ${path.relative(process.cwd(), masterFile)}, cut clear ${findings.cutClear}, ring black ${findings.ringBlack}, foot ${findings.footPx.slice(0, 3).join(",")}`,
    );
  }
  for (const f of notchFailures) edgeFailures.push(f);
  provenance[folder] = {
    source: "cardconjurer",
    repo: CC_REPO,
    commit: CC_COMMIT,
    pack: def.pack,
    converter: "scripts/import-cc-frames.mjs",
    kind: "overlay",
    output: `${PW}x${PH} notch piece (1:1 at ${OUT_W}x${OUT_H}, stretched over ${def.shape.bounds.leftPct}/${def.shape.bounds.topPct}/${def.shape.bounds.widthPct}×${def.shape.bounds.heightPct} %), the ${def.triangle ? "triangle" : "oval"} region cut to transparent, webp q${WEBP.quality}`,
    colors: recipe,
    cut: def.triangle
      ? { triangle: def.triangle, marginPx: def.cutMarginPx, what: "the hologram capture inside CC's triangle — never published" }
      : { oval: def.oval, marginPx: def.cutMarginPx, what: "the hologram capture inside CC's oval (WotC's planeswalker symbol tiled) — never published" },
    sourceFiles: notchSourceFiles(def),
    notes: def.notes,
  };
}
if (!dryRun) {
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
if (edgeFailures.length) {
  console.error(`✗ ${edgeFailures.length} master(s) break their edge contract or corner check (TODO 7.7 / 3.26) — fix before publishing:`);
  for (const f of edgeFailures) console.error(`  ${f}`);
  process.exitCode = 1;
} else if (!dryRun) {
  console.log("edge contracts + corner check: every master honours its template's (TODO 7.7 / 3.26)");
}
if (artWindowFailures.length) {
  console.error(`✗ ${artWindowFailures.length} art window(s) escape their art slot (TODO 7.6) — fix the master or the slot before publishing:`);
  for (const f of artWindowFailures) console.error(`  ${f}`);
  process.exitCode = 1;
} else if (!dryRun) {
  console.log("art windows: every slot covers its master's window, 0.05 % to spare (TODO 7.6; known failures within their bounds)");
}
