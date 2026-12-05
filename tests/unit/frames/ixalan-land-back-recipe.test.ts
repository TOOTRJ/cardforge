import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import frameSources from "@/lib/cards/frame-sources.json";
import {
  CC_TEMPLATES,
  IXALAN,
  IXALAN_PRINT_TONES,
  IXALAN_REF,
  IXALAN_REGION_RECTS,
  IXALAN_SOURCE_TONES,
  ixalanFrameFile,
  sourceTonesOf,
} from "@/scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// TODO 5.8 — the Ixalan parchment land back's masters, `ixalanlandback`:
// Card Conjurer's 'Ixalan Maps' pack (packIxalan.js — seven whole frames at
// 1500 × 2100 native) through the importer:
//   • w u b r g m from the pack's colour files, `c` its grey land;
//   • colour-matched onto print as the FILE loads (IXALAN_PRINT_TONES):
//     regions derived from the masters themselves — the parchment where a
//     file is the SAME as its reference file, the rims where it DIFFERS —
//     never a scan; the grey land as drawn;
//   • published: 7 masters, PNG + WebP each — and, where local copies at
//     the manifest's sha256 are on disk (FRAMES_BUILD_DIR, CI), the toned
//     regions on the prints' values.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const KEYS = ["w", "u", "b", "r", "g", "m", "c"];

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}

describe("the recipe", () => {
  it("the seven masters from the pack's seven files, c its grey land — no pairs, no plates, no overlays", () => {
    const def = CC_TEMPLATES.ixalanlandback as { colors: Record<string, unknown[]> };
    expect(Object.keys(def.colors)).toEqual(KEYS);
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(def.colors[key], key).toEqual([{ src: `${IXALAN}/ixalanFrame${key.toUpperCase()}.png` }]);
    expect(def.colors.c).toEqual([{ src: `${IXALAN}/ixalanFrameL.png` }]);
  });

  it("tones the files the prints say, through regions read off the masters themselves — and never the grey land", () => {
    expect(Object.keys(IXALAN_SOURCE_TONES).sort()).toEqual(["b", "g", "m", "r", "u", "w"].map(ixalanFrameFile).sort());
    expect(sourceTonesOf(ixalanFrameFile("l"))).toBeNull();
    expect(Object.keys(IXALAN_PRINT_TONES.w)).toEqual(["title"]);
    expect(Object.keys(IXALAN_PRINT_TONES.u)).toEqual(["title", "rim"]);
    expect(Object.keys(IXALAN_PRINT_TONES.b)).toEqual(["rim"]);
    expect(Object.keys(IXALAN_PRINT_TONES.r)).toEqual(["title", "rim"]);
    expect(Object.keys(IXALAN_PRINT_TONES.g)).toEqual(["rim"]);
    expect(Object.keys(IXALAN_PRINT_TONES.m)).toEqual(["title", "box", "rim"]);
    for (const [letter, tones] of Object.entries(IXALAN_PRINT_TONES) as [string, Record<string, { from: number[]; to: number[]; shift?: true }>][]) {
      const tone = sourceTonesOf(ixalanFrameFile(letter)) as {
        tones: unknown;
        box?: Record<string, { file: string; rect: unknown; luma: number[] }>;
        diff?: Record<string, { file: string }>;
        masks?: unknown;
      };
      expect(tone.tones, letter).toBe(tones);
      // No mask FILE: the regions are the masters' own (no scan, no pack mask).
      expect(tone.masks, letter).toBeUndefined();
      const ref = ixalanFrameFile(IXALAN_REF[letter as keyof typeof IXALAN_REF]);
      for (const region of ["title", "box"] as const) {
        if (!tones[region]) continue;
        expect(tone.box?.[region], `${letter} ${region}`).toMatchObject({ file: ref, rect: IXALAN_REGION_RECTS[region], luma: [255, 256] });
        // A parchment takes a gain (never a shift).
        expect(tones[region].shift, `${letter} ${region}`).toBeUndefined();
      }
      if (tones.rim) {
        expect(tone.diff?.rim?.file, `${letter} rim`).toBe(ref);
        // A rim is SHIFTED: a gain on its thin edge's near-zero channel drew a fringe.
        expect(tones.rim.shift, `${letter} rim`).toBe(true);
      }
      // A file is never its own reference.
      expect(ref, letter).not.toBe(ixalanFrameFile(letter));
    }
    // Every tone is a modest move onto print: no channel more than 20 levels.
    for (const tones of Object.values(IXALAN_PRINT_TONES)) {
      for (const { from, to } of Object.values(tones) as { from: number[]; to: number[] }[]) {
        for (let c = 0; c < 3; c += 1) expect(Math.abs(from[c] - to[c])).toBeLessThanOrEqual(20);
      }
    }
  });

  it("records its provenance: the pinned pack, the seven files and each toned file's table", () => {
    const entry = (frameSources as unknown as Record<string, { source: string; pack: string; colors: Record<string, string[]>; sourceTones?: Record<string, { table: string }> }>).ixalanlandback;
    expect(entry.source).toBe("cardconjurer");
    expect(entry.pack).toContain("packIxalan.js");
    expect(entry.colors.c).toEqual([`${IXALAN}/ixalanFrameL.png`]);
    expect(Object.keys(entry.sourceTones ?? {}).sort()).toEqual(Object.keys(IXALAN_SOURCE_TONES).sort());
    for (const letter of ["w", "u", "b", "r", "g", "m"]) expect(entry.sourceTones?.[ixalanFrameFile(letter)]?.table).toBe(`IXALAN_PRINT_TONES.${letter}`);
  });

  it("the profile: a land back with no P/T, crown, pairs or stamp", () => {
    const profile = getFrameProfile("ixalanlandback");
    expect(profile.pt).toBeUndefined();
    expect((profile.overlays ?? []).some((overlay) => overlay.anatomy === "holoStamp")).toBe(false);
    expect(frameAnatomyOf("ixalanlandback")).toMatchObject({ crown: false, twoColor: [] });
  });
});

describe("published", () => {
  it("7 masters, PNG + WebP each, in the manifest", () => {
    const keys = Object.keys(REAL).filter((k) => k.startsWith("ixalanlandback/")).sort();
    expect(keys).toEqual(KEYS.flatMap((k) => [`ixalanlandback/${k}.png`, `ixalanlandback/${k}.webp`]).sort());
  });

  // Where the masters are on disk: a clear patch of the box's parchment —
  // the gold master's toned, the blue one's as drawn (within 8 of print).
  const master = (k: string) => published(`ixalanlandback/${k}.png`);
  it.skipIf(!master("m") || !master("u"))("the toned gold page near the prints' value, and yellower than the blue page drawn as Card Conjurer drew it", async () => {
    const median = async (k: string) => {
      const { data, info } = await sharp(master(k)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const px: number[][] = [];
      for (let y = 1500; y < 1800; y += 3) for (let x = 400; x < 1100; x += 3) {
        const o = (y * info.width + x) * 4;
        px.push([data[o], data[o + 1], data[o + 2]]);
      }
      // (The page's map lines left out: the lighter 60 %.)
      px.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
      const kept = px.slice(Math.floor(px.length * 0.4), Math.floor(px.length * 0.95));
      return [0, 1, 2].map((c) => kept.map((p) => p[c]).sort((a, b) => a - b)[Math.floor(kept.length / 2)]);
    };
    const gold = await median("m");
    const want = IXALAN_PRINT_TONES.m.box!.to;
    for (let c = 0; c < 3; c += 1) expect(Math.abs(gold[c] - want[c]), `gold channel ${c}: ${gold} vs ${want}`).toBeLessThanOrEqual(8);
    // The two files draw the same page (within a level or two); only the
    // gold one's is toned — down in blue, onto the prints' yellower paper.
    const blue = await median("u");
    expect(blue[2] - gold[2], `${blue} vs ${gold}`).toBeGreaterThanOrEqual(5);
  });
});
