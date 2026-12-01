import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import manifestJson from "@/lib/frames/frame-manifest.json";
import {
  CC_SOURCE_TONES,
  CC_TEMPLATES,
  SAGA_MASK_INPUTS,
  SAGA_NYX_PRINT_TONES,
  sagaNyxFile,
  sagaPairLayers,
  sourceTonesOf,
} from "@/scripts/lib/cc-frames.mjs";
import { TWO_COLOR_PAIRS } from "@/scripts/lib/pair-ramp.mjs";

// ---------------------------------------------------------------------------
// TODO 4.5d — the TEXTURED (Nyx) saga's masters, `saganyx`: Card Conjurer's
// 'Nyx Frames' saga pack (packSagaNyx.js — the regular saga pack's nine
// masks, the frame field a starfield) through the importer:
//   • w u b r g m from the pack's colour files, `c` its 'Artifact Frame'
//     standing in (no black-bordered colourless textured saga printed);
//   • the ten gold-split pairs: the saga's recipe over the textured files
//     (15 two-colour textured prints show the dress);
//   • u's bars, b's bars and paper, g's paper and m's bars and paper toned
//     onto the prints as the FILE loads (SAGA_NYX_PRINT_TONES); w, r and
//     the artifact file as drawn;
//   • published: 17 masters, PNG + WebP each — and, where local copies at
//     the manifest's sha256 are on disk (FRAMES_BUILD_DIR, CI), the toned
//     regions on the prints' values.
// The profile is the saga's, with its pairs and no crown (no legendary
// textured saga printed).
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const NYX = "img/frames/saga/nyx";
const KEYS = ["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS];

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}

describe("the recipe", () => {
  it("the seven masters from the textured pack, the artifact frame standing in for c, and the ten gold-split pairs", () => {
    const def = CC_TEMPLATES.saganyx as { colors: Record<string, unknown[]>; maskInputs: unknown };
    expect(Object.keys(def.colors)).toEqual(KEYS);
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(def.colors[key], key).toEqual([{ src: `${NYX}/${key}.png` }]);
    expect(def.colors.c).toEqual([{ src: `${NYX}/a.png` }]);
    for (const pair of TWO_COLOR_PAIRS) expect(def.colors[pair], pair).toEqual(sagaPairLayers(pair, "split", sagaNyxFile));
    // The saga's own pairs are untouched: the regular files.
    expect(sagaPairLayers("wu", "split")[0]).toEqual({ src: "img/frames/saga/regular/sagaFrameM.png" });
    expect(sagaPairLayers("wu", "split", sagaNyxFile)[0]).toEqual({ src: `${NYX}/m.png` });
    // The same nine masks as the regular pack (packSagaNyx.js's list).
    expect(def.maskInputs).toBe(SAGA_MASK_INPUTS);
  });

  it("tones u's bars, b's bars and paper, g's paper and m's bars and paper through the pack's own masks — and no other textured file", () => {
    const nyxFiles = Object.keys(CC_SOURCE_TONES).filter((file) => file.startsWith(`${NYX}/`)).sort();
    expect(nyxFiles).toEqual(["b", "g", "m", "u"].map((k) => `${NYX}/${k}.png`));
    expect(Object.keys(SAGA_NYX_PRINT_TONES.u)).toEqual(["title", "type"]);
    expect(Object.keys(SAGA_NYX_PRINT_TONES.b)).toEqual(["title", "type", "text"]);
    expect(Object.keys(SAGA_NYX_PRINT_TONES.g)).toEqual(["text"]);
    expect(Object.keys(SAGA_NYX_PRINT_TONES.m)).toEqual(["title", "type", "text"]);
    const MASK = { title: SAGA_MASK_INPUTS.Title, type: SAGA_MASK_INPUTS.Type, text: SAGA_MASK_INPUTS.Text };
    for (const k of ["u", "b", "g", "m"] as const) {
      const tone = sourceTonesOf(`${NYX}/${k}.png`) as { tones: unknown; masks: Record<string, string> };
      expect(tone.tones, k).toBe(SAGA_NYX_PRINT_TONES[k]);
      for (const region of Object.keys(SAGA_NYX_PRINT_TONES[k])) expect(tone.masks[region], `${k} ${region}`).toBe(MASK[region as keyof typeof MASK]);
    }
    for (const k of ["w", "r", "a"]) expect(sourceTonesOf(`${NYX}/${k}.png`), k).toBeNull();
    // Every tone is a small move onto print: no channel more than 10 levels.
    for (const tones of Object.values(SAGA_NYX_PRINT_TONES)) {
      for (const { from, to } of Object.values(tones) as { from: number[]; to: number[] }[]) {
        for (let c = 0; c < 3; c += 1) expect(Math.abs(from[c] - to[c])).toBeLessThanOrEqual(10);
      }
    }
  });

  it("the profile is the saga's on these masters: its pairs, no crown, no P/T", () => {
    const saga = getFrameProfile("saga");
    const nyx = getFrameProfile("saganyx");
    expect({ ...nyx, label: saga.label, overlays: saga.overlays }).toEqual(saga);
    expect(nyx.label).toBe("Saga (textured)");
    expect(frameAnatomyOf("saganyx")).toMatchObject({ crown: false, twoColor: ["split"] });
    expect(nyx.pt).toBeUndefined();
  });
});

describe("published", () => {
  it("17 masters, PNG + WebP each, in the manifest", () => {
    const keys = Object.keys(REAL).filter((k) => k.startsWith("saganyx/")).sort();
    expect(keys).toEqual(KEYS.flatMap((k) => [`saganyx/${k}.png`, `saganyx/${k}.webp`]).sort());
  });

  // Where the masters are on disk: the toned paper reads the prints' value
  // (the median of a clear patch of the rail's paper, rows 700–1000, x 200–
  // 650 — between the ribbon and the window, clear of the rules on a
  // master), and the untoned white paper Card Conjurer's own.
  const master = (k: string) => published(`saganyx/${k}.png`);
  it.skipIf(!master("b") || !master("w") || !master("g") || !master("m"))("the toned paper on the prints' values", async () => {
    const median = async (k: string) => {
      const { data, info } = await sharp(master(k)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const vals: number[][] = [[], [], []];
      for (let y = 700; y < 1000; y += 3) for (let x = 200; x < 650; x += 3) for (let c = 0; c < 3; c += 1) vals[c].push(data[(y * info.width + x) * 4 + c]);
      return vals.map((v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]);
    };
    for (const k of ["b", "g", "m"] as const) {
      const want = SAGA_NYX_PRINT_TONES[k].text!.to;
      const got = await median(k);
      for (let c = 0; c < 3; c += 1) expect(Math.abs(got[c] - want[c]), `${k} channel ${c}: ${got} vs ${want}`).toBeLessThanOrEqual(4);
    }
  });
});
