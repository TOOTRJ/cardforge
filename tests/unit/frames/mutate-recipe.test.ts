import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import { MUTATE_MEASURED, MUTATE_RECIPE } from "@/scripts/lib/mutate-2020.mjs";
import { bucketMaster } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// The mutate frame's masters (TODO 4.7's mutate; scripts/build-mutate-frames
// .mjs, numbers in scripts/lib/mutate-2020.mjs): PipGlyph's own derivation of
// the published M15 masters — and, since the owner's answer of 2026-12-05
// (#862's sheet 03), the GOLD type bar toned onto print on its source (m15/m's
// bar, which every m15/<pair> master carries), the single-colour masters
// untouched byte for byte.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const FILES = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as unknown as Record<string, { source: string; converter: string; recipe: Record<string, unknown>; colors: Record<string, string[]>; notes: string[] }>;
const PAIRS = ["wu", "ub", "br", "rg", "gw", "wb", "ur", "bg", "rw", "gu"];
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

describe("the gold type bar's tone (owner 2026-12-05)", () => {
  const gold = MUTATE_RECIPE.goldTypeBarTone;

  it("is m15/m's gold bar, toned once for the m master and the ten pairs — no single-colour master", () => {
    expect(gold.parent).toBe("m15/m");
    expect(gold.keys).toEqual(["m", ...PAIRS]);
    for (const key of ["w", "u", "b", "r", "g", "c"]) expect(gold.keys).not.toContain(key);
    // A shifted tone: no gain to blow the bar's highlights.
    expect(gold.tone.shift).toBe(true);
  });

  it("goes to print's bar: the median, channel by channel, of the 15 gold and two-colour reads", () => {
    const reads = Object.values(MUTATE_MEASURED.goldTypeBar.reads) as number[][];
    expect(reads).toHaveLength(15);
    const med = [0, 1, 2].map((c) => median(reads.map((read) => read[c]!)));
    expect(med).toEqual(MUTATE_MEASURED.goldTypeBar.median);
    expect(gold.tone.to).toEqual(med);
  });

  it("is said in provenance: what was toned, from what to what, and how print was read", () => {
    const p = PROVENANCE.m15mutate!;
    expect(p.source).toBe("pipglyph");
    expect(p.converter).toBe("scripts/build-mutate-frames.mjs");
    const tone = p.recipe.goldTypeBarTone as { keys: string[]; source: string; tone: string; read: string };
    expect(tone.keys).toEqual(gold.keys);
    expect(tone.source).toMatch(/^m15\/m\.png's type bar where every gold-barred parent shares it/);
    expect(tone.tone).toContain("204, 184, 126 → 243, 238, 214");
    expect(tone.read).toMatch(/read per card against the print/);
    for (const key of gold.keys) expect(p.colors[key]!.join(" "), key).toMatch(/type bar m15\/m's gold bar toned onto print/);
    for (const key of ["w", "u", "b", "r", "g", "c"]) expect(p.colors[key]!.join(" "), key).not.toMatch(/toned/);
  });

  it("leaves the single-colour masters byte for byte as they were published before it", () => {
    // The manifest's objects before the tone (#862 at 18f657a80): unchanged.
    const before: Record<string, string> = {
      "w.png": "c7f2c728a604",
      "u.png": "16310ea749db",
      "b.png": "535d8d7fcda7",
      "r.png": "fee6ec1af598",
      "g.png": "98958155f77a",
      "c.png": "980b79391806",
      "w.webp": "48d83c5ad403",
      "u.webp": "f9a9fdd92545",
      "b.webp": "ca6e2b6c575b",
      "r.webp": "3b3de6dd9f1f",
      "g.webp": "a1b7252cc835",
      "c.webp": "43d339bc09c3",
    };
    for (const [file, hash] of Object.entries(before)) expect(FILES[`m15mutate/${file}`]!.hash, file).toBe(hash);
  });

  const masters = ["m", ...PAIRS].map((key) => `m15mutate/${key}.png`);
  const have = masters.every((key) => bucketMaster(key) !== null);
  it.skipIf(!have)("draws the m and pair masters' bar at print's colour — one bar, the same pixels on all eleven (set FRAMES_BUILD_DIR if skipped)", async () => {
    const W = 1500;
    const read = async (key: string) => (await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
    const m = await read("m15mutate/m.png");
    const mean = [0, 0, 0];
    let n = 0;
    for (let y = gold.read.rows[0]; y <= gold.read.rows[1]; y++) {
      for (let x = gold.read.x[0]; x <= gold.read.x[1]; x++) {
        const o = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) mean[c] += m[o + c]!;
        n++;
      }
    }
    const bar = mean.map((v) => v / n);
    bar.forEach((v, c) => expect(Math.abs(v - gold.tone.to[c]!), `channel ${c}: ${bar.map(Math.round).join(",")}`).toBeLessThanOrEqual(8));
    // The pairs carry the same toned bar inside it.
    for (const pair of PAIRS) {
      const d = await read(`m15mutate/${pair}.png`);
      let off = 0;
      for (let y = gold.read.rows[0]; y <= gold.read.rows[1]; y++) {
        for (let x = gold.read.x[0]; x <= gold.read.x[1]; x++) {
          const o = (y * W + x) * 4;
          if (Math.abs(d[o]! - m[o]!) + Math.abs(d[o + 1]! - m[o + 1]!) + Math.abs(d[o + 2]! - m[o + 2]!) > 6) off++;
        }
      }
      expect(off, pair).toBe(0);
    }
  });
});
