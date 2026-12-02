#!/usr/bin/env node
// ---------------------------------------------------------------------------
// trace-plate-rims.mjs — the MH2 sketch plates' RIM outlines (TODO 4.67,
// owner 2026-12-02): traces each of the pack's seven 'Power/Toughness'
// files (w u b r g m and the artifact's silver `a`) with
// scripts/lib/plate-rim.mjs traceRimPolygon and the per-plate inputs
// MH2_PLATE_RIM_TRACE (scripts/lib/cc-frames.mjs), simplifies each staircase
// (SIMPLIFY px) and prints MH2_PLATE_RIMS — the data the importer applies —
// to paste over the recorded block. --check compares instead (exit 1 on a
// difference).
//
//   node scripts/trace-plate-rims.mjs            # print the block
//   node scripts/trace-plate-rims.mjs --check    # recorded == traced?
//   CC_CACHE=/path  (the importer's source cache; default
//                    ~/.cache/pipglyph-cc/<commit> — run the importer once)
// ---------------------------------------------------------------------------
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { CC_COMMIT, MH2, MH2_PLATE_RIMS, MH2_PLATE_RIM_TRACE } from "./lib/cc-frames.mjs";
import { simplifyPolygon, traceRimPolygon } from "./lib/plate-rim.mjs";

const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const check = process.argv.includes("--check");

/** The traced outline of each plate, by its letter in the pack. */
export async function traceMh2PlateRims(dir = cacheDir) {
  const out = {};
  for (const [letter, p] of Object.entries(MH2_PLATE_RIM_TRACE)) {
    const file = path.join(dir, `${MH2}/${letter}pt.png`);
    if (!fs.existsSync(file)) throw new Error(`${file}: not in the source cache — run scripts/import-cc-frames.mjs --only mh2sketch first`);
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    out[letter] = simplifyPolygon(traceRimPolygon(data, info.width, info.height, p).polygon);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const traced = await traceMh2PlateRims();
  if (check) {
    let ok = true;
    for (const [letter, poly] of Object.entries(traced)) {
      const same = JSON.stringify(poly) === JSON.stringify(MH2_PLATE_RIMS[letter]);
      console.log(`${letter}: ${poly.length} points — ${same ? "as recorded" : "DIFFERS from the recorded outline"}`);
      ok &&= same;
    }
    process.exit(ok ? 0 : 1);
  }
  const lines = Object.entries(traced).map(([letter, poly]) => `  ${letter}: rimOutline(${JSON.stringify(poly)}),`);
  console.log(`export const MH2_PLATE_RIMS = Object.freeze({\n${lines.join("\n")}\n});`);
}
