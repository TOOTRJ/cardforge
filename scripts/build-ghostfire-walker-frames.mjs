#!/usr/bin/env node
// ---------------------------------------------------------------------------
// build-ghostfire-walker-frames.mjs — the Tarkir: Dragonstorm GHOSTFIRE
// walker bodies (TODO 4.5b b3): MSE's
// `magic-m15-showcase-tarkir-ghostfire-walker` style, built as the
// `tarkirghostfire` masters are (scripts/build-showcase-frames.mjs: the
// boxes at 60 % under the drawing, upscaled 744 × 1039 → 1500 × 2100, the
// art window see-through, print's black ring and footer painted under it),
// into the frames BUCKET's layout — never public/frames:
//
//   tarkirghostfirepw/<key>              the regular walker (MSE card.png)
//   tarkirghostfirepwtall/<key>          the tall walker (MSE card_tall.png)
//   tarkirghostfirepw/loyalty/<key>      the starting-loyalty shield plate
//   tarkirghostfirepw/loyalty<up|down|naught>  the loyalty-cost badges, in
//                                        the M15 badge art's geometry
// keys: w u b r g c m — one drawing (the base's seven are one file too).
// The numbers and why: scripts/lib/ghostfire-walker.mjs.
//
//   node scripts/build-ghostfire-walker-frames.mjs            # → .frames-build
//   node scripts/build-ghostfire-walker-frames.mjs --out <dir> [--pack <MSE data dir>] [--dry-run]
//   npm run frames:publish -- --source .frames-build --only tarkirghostfirepw,tarkirghostfirepwtall --write
//
// The MSE pack is read from MSE_PACK (default: the Full-Magic-Pack checkout
// build-showcase-frames.mjs reads). Every WebP's ALPHA must equal its PNG's;
// the painted border must survive the PNG encode (borderLost). Provenance →
// lib/cards/frame-sources.json.
// ---------------------------------------------------------------------------
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { WEBP } from "./lib/cc-frames.mjs";
import {
  BORDER_BLACK,
  BORDERED_PNG_ATTEMPTS,
  GHOSTFIRE_WINDOW,
  borderLost,
  cutAtCardCorner,
  paintUnder,
  ringCoverage,
} from "./lib/mse-showcase-borders.mjs";
import {
  ART_SEED,
  BADGES,
  H,
  KEYS,
  M15_BADGE_GEOMETRY,
  SHIELD,
  STYLE,
  TEMPLATES,
  UNDERLAY_ALPHA,
  W,
  badgeArtTarget,
  faceFit,
  placeInto,
  shieldTarget,
} from "./lib/ghostfire-walker.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const outDir = path.resolve(flag("--out") ?? ".frames-build");
const pack = path.resolve(flag("--pack") ?? process.env.MSE_PACK ?? "/Users/redjester/Projects/other/Full-Magic-Pack/data");
const dryRun = args.includes("--dry-run");
const styleDir = path.join(pack, STYLE);
const PROVENANCE = "lib/cards/frame-sources.json";
const MASTER_WEBP = { ...WEBP, alphaQuality: 100 };
const NEAR_WHITE = 232;

if (!fs.existsSync(styleDir)) throw new Error(`${styleDir} not found: point --pack (or MSE_PACK) at MSE's data folder`);

const sha12 = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 12);
const sourceShas = {};
function source(rel) {
  const file = path.join(styleDir, rel);
  sourceShas[rel] ??= sha12(fs.readFileSync(file));
  return file;
}

/** A full-card MSE layer upscaled to W × H as raw RGBA, alpha × `alpha`
 *  (build-showcase-frames.mjs `layer`). */
async function layer(rel, alpha = 1) {
  const { data } = await sharp(source(rel)).resize(W, H, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (alpha !== 1) for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i] * alpha);
  return data;
}

/** The master: the boxes under the drawing, the window cut, the ring. */
async function master(def) {
  const raw = { width: W, height: H, channels: 4 };
  const under = [];
  for (const f of def.underlays) under.push(await layer(f, UNDERLAY_ALPHA));
  const card = await layer(def.card);
  const { data } = await sharp({ create: { ...raw, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([...under, card].map((input) => ({ input, raw })))
    .raw()
    .toBuffer({ resolveWithObject: true });
  // The window: MSE leaves it see-through; any near-white left joined to
  // the seed is cut (build-showcase-frames.mjs's flood, for parity).
  const isTarget = (p) => data[p * 4 + 3] > 0 && data[p * 4] >= NEAR_WHITE && data[p * 4 + 1] >= NEAR_WHITE && data[p * 4 + 2] >= NEAR_WHITE;
  const stack = [Math.round(H * ART_SEED[1]) * W + Math.round(W * ART_SEED[0])];
  let cut = 0;
  while (stack.length) {
    const p = stack.pop();
    if (!isTarget(p)) continue;
    data[p * 4 + 3] = 0;
    cut += 1;
    const x = p % W;
    if (x > 0) stack.push(p - 1);
    if (x < W - 1) stack.push(p + 1);
    if (p >= W) stack.push(p - W);
    if (p < W * (H - 1)) stack.push(p + W);
  }
  const cov = cutAtCardCorner(ringCoverage(GHOSTFIRE_WINDOW, W, H), W, H);
  paintUnder(data, cov, BORDER_BLACK);
  return { data, cov, cut };
}

async function writePng(file, data, width, height, cov) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const image = sharp(data, { raw: { width, height, channels: 4 } });
  let buf = null;
  if (cov) {
    for (const opts of BORDERED_PNG_ATTEMPTS) {
      const candidate = await image.clone().png(opts).toBuffer();
      const { data: written } = await sharp(candidate).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (!borderLost(cov, written)) {
        buf = candidate;
        break;
      }
    }
    if (!buf) throw new Error(`${file}: no encoding kept the border whole`);
  } else {
    buf = await image.clone().png({ compressionLevel: 9, effort: 10 }).toBuffer();
  }
  if (!dryRun) fs.writeFileSync(file, buf);
  // The WebP sibling, its alpha the PNG's exactly.
  const { data: decoded } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const webp = await sharp(decoded, { raw: { width, height, channels: 4 } }).webp(MASTER_WEBP).toBuffer();
  const { data: back } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let p = 0; p < width * height; p += 1) {
    if (back[p * 4 + 3] !== decoded[p * 4 + 3]) throw new Error(`${file}: the WebP's alpha differs from the PNG's at ${p % width},${Math.floor(p / width)}`);
  }
  if (!dryRun) fs.writeFileSync(file.replace(/\.png$/, ".webp"), webp);
  return sha12(buf);
}

/** An MSE piece resampled so its face lands on `target` in a
 *  `width` × `height` canvas. */
async function fitted(rel, mseFace, target, width, height) {
  const fit = faceFit(mseFace, target);
  const meta = await sharp(source(rel)).metadata();
  const sw = Math.round(meta.width * fit.scaleX);
  const sh = Math.round(meta.height * fit.scaleY);
  const { data } = await sharp(source(rel)).resize(sw, sh, { fit: "fill", kernel: "lanczos3" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const dx = Math.round(fit.left);
  const dy = Math.round(fit.top);
  return { data: placeInto(data, sw, sh, dx, dy, width, height), fit: { ...fit, size: [sw, sh], at: [dx, dy] } };
}

const colors = {};
const shas = {};
for (const [template, def] of Object.entries(TEMPLATES)) {
  const { data, cov, cut } = await master(def);
  colors[template] = {};
  for (const key of KEYS) {
    const file = path.join(outDir, template, `${key}.png`);
    shas[`${template}/${key}`] = await writePng(file, data, W, H, cov);
    colors[template][key] = [def.card, ...def.underlays].map((f) => `${STYLE}/${f}@${sourceShas[f]}`);
  }
  console.log(`${template}: ${KEYS.length} masters (window flood cut ${cut} px) → ${path.join(outDir, template)}`);
}

// The shield plate (one piece, every key).
const plate = SHIELD.plate;
const shield = await fitted(SHIELD.file, SHIELD.mseFace, shieldTarget(), plate.width, plate.height);
for (const key of KEYS) shas[`tarkirghostfirepw/loyalty/${key}`] = await writePng(path.join(outDir, "tarkirghostfirepw", "loyalty", `${key}.png`), shield.data, plate.width, plate.height, null);
console.log(`tarkirghostfirepw/loyalty: ${plate.width} × ${plate.height}, MSE's shield × ${shield.fit.scaleX.toFixed(4)} / ${shield.fit.scaleY.toFixed(4)} at ${shield.fit.at.join(",")}`);

// The badges, in the M15 badge art's canvas.
const badgeFits = {};
for (const [shape, badge] of Object.entries(BADGES)) {
  const { width, height } = M15_BADGE_GEOMETRY.art;
  const piece = await fitted(badge.file, badge.mseFace, badgeArtTarget(shape), width, height);
  shas[`tarkirghostfirepw/${badge.name}`] = await writePng(path.join(outDir, "tarkirghostfirepw", `${badge.name}.png`), piece.data, width, height, null);
  badgeFits[badge.name] = piece.fit;
  console.log(`tarkirghostfirepw/${badge.name}: MSE's badge × ${piece.fit.scaleX.toFixed(4)} / ${piece.fit.scaleY.toFixed(4)} at ${piece.fit.at.join(",")}`);
}

if (!dryRun) {
  const provenance = JSON.parse(fs.readFileSync(PROVENANCE, "utf8"));
  // PipGlyph's own build of MSE's style (as the git tarkirghostfire
  // masters are), recorded beside the other PipGlyph derivations.
  const common = {
    source: "pipglyph",
    style: STYLE,
    converter: "scripts/build-ghostfire-walker-frames.mjs",
    numbers: "scripts/lib/ghostfire-walker.mjs (TDM #399 / #401 measured 2026-12-20; no scan is read by the build)",
  };
  provenance.tarkirghostfirepw = {
    ...common,
    derivedFrom: `MSE's ${STYLE} (card.png, the walker textbox.png; namebox / typebox the base style's bytes), built as tarkirghostfire (scripts/build-showcase-frames.mjs): the boxes at ${UNDERLAY_ALPHA * 100} % under the drawing, upscaled 744x1039 -> ${W}x${H} (fill), the window see-through, print's black ring and footer painted under it (scripts/lib/mse-showcase-borders.mjs GHOSTFIRE_WINDOW)`,
    output: `${W}x${H}, the ring cut at the one card corner, webp q${WEBP.quality} with the PNG's alpha exactly; loyalty/<k> ${plate.width}x${plate.height} (MSE's loyalty/loyalty.png, its face on print's 1227-1401 x 1866-1970); loyalty<up|down|naught> ${M15_BADGE_GEOMETRY.art.width}x${M15_BADGE_GEOMETRY.art.height} in the M15 badge art's geometry (MSE's loyalty cost <+|-|0>.png, each face on print's)`,
    colors: colors.tarkirghostfirepw,
    sourceFiles: [...new Set([TEMPLATES.tarkirghostfirepw.card, ...TEMPLATES.tarkirghostfirepw.underlays, SHIELD.file, ...Object.values(BADGES).map((b) => b.file)])]
      .map((f) => `${STYLE}/${f}`)
      .sort(),
    pieces: {
      shield: { file: `${STYLE}/${SHIELD.file}@${sourceShas[SHIELD.file]}`, scale: [shield.fit.scaleX, shield.fit.scaleY], size: shield.fit.size, at: shield.fit.at },
      badges: Object.fromEntries(
        Object.values(BADGES).map((b) => [b.name, { file: `${STYLE}/${b.file}@${sourceShas[b.file]}`, scale: [badgeFits[b.name].scaleX, badgeFits[b.name].scaleY], size: badgeFits[b.name].size, at: badgeFits[b.name].at }]),
      ),
    },
    notes: [
      "MSE (Magic Set Editor) Full-Magic-Pack style — the same source as the git tarkirghostfire masters; nothing drawn or synthesised but the border black (the ring the base frame paints too).",
      "Every colour key is the same drawing (MSE's style has no colour pieces).",
    ],
  };
  provenance.tarkirghostfirepwtall = {
    ...common,
    derivedFrom: `MSE's ${STYLE} TALL drawing (card_tall.png, typebox_tall.png, textbox_tall.png; namebox the base style's) — the type bar and the box's top 37 MSE px (75 HD px) higher — built as tarkirghostfirepw; the shield and badges are tarkirghostfirepw's`,
    output: `${W}x${H}, the ring cut at the one card corner, webp q${WEBP.quality} with the PNG's alpha exactly`,
    colors: colors.tarkirghostfirepwtall,
    sourceFiles: [TEMPLATES.tarkirghostfirepwtall.card, ...TEMPLATES.tarkirghostfirepwtall.underlays].map((f) => `${STYLE}/${f}`).sort(),
    notes: ["Every colour key is the same drawing (MSE's style has no colour pieces)."],
  };
  const sorted = Object.fromEntries(Object.keys(provenance).sort().map((k) => [k, provenance[k]]));
  fs.writeFileSync(PROVENANCE, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`provenance → ${PROVENANCE}`);
}
console.log(JSON.stringify(shas, null, 1));
