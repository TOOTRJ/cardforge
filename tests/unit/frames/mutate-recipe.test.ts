import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import { MUTATE_MEASURED, MUTATE_RECIPE } from "@/scripts/lib/mutate-2020.mjs";
import { bucketMaster } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// The mutate frame's masters (TODO 4.7's mutate; scripts/build-mutate-frames
// .mjs, numbers in scripts/lib/mutate-2020.mjs): PipGlyph's own derivation of
// the published M15 masters — and, since the owner's answers of 2026-12-05
// (the gold and pair bar first, #862's sheet 03, then every colour's), each
// colour's see-through TYPE BAR toned onto print on its SOURCE: m15/m's gold
// bar, which every m15/<pair> master carries, and m15/<k>'s for w u b r g;
// `c` untoned (no colourless mutate print to read).
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const FILES = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as unknown as Record<string, { source: string; converter: string; recipe: Record<string, unknown>; colors: Record<string, string[]>; notes: string[] }>;
const PAIRS = ["wu", "ub", "br", "rg", "gw", "wb", "ur", "bg", "rw", "gu"];
const SINGLE = ["w", "u", "b", "r", "g"] as const;
type Tone = { keys: string[]; tone: { from: number[]; to: number[]; shift?: boolean } };
const TONES = MUTATE_RECIPE.typeBarTones as { read: { rows: number[]; x: number[] }; sources: Record<string, Tone> };
const READS = MUTATE_MEASURED.typeBars as Record<string, { reads: Record<string, number[]>; median: number[] } | string>;

/** The median the reads give: the middle read, the mean of the two middle
 *  reads for an even count. */
const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2]! : Math.round((s[n / 2 - 1]! + s[n / 2]!) / 2);
};

describe("each colour's type bar, toned onto print on its source (owner 2026-12-05)", () => {
  it("one tone per SOURCE bar: m15/m's gold bar for the m master and the ten pairs, m15/<k>'s for w u b r g — c untoned", () => {
    expect(Object.keys(TONES.sources).sort()).toEqual(["m15/b", "m15/g", "m15/m", "m15/r", "m15/u", "m15/w"]);
    expect(TONES.sources["m15/m"]!.keys).toEqual(["m", ...PAIRS]);
    for (const k of SINGLE) expect(TONES.sources[`m15/${k}`]!.keys).toEqual([k]);
    const toned = Object.values(TONES.sources).flatMap((def) => def.keys);
    expect(new Set(toned).size).toBe(toned.length);
    expect(toned).not.toContain("c");
    expect(READS.c).toMatch(/^no read/);
    // Shifted tones: no gain to blow a bar's highlights.
    for (const def of Object.values(TONES.sources)) expect(def.tone.shift).toBe(true);
  });

  it("each goes to print's bar: its class's median, channel by channel, clamped to 255 (a read over it is the read's noise)", () => {
    const classOf: Record<string, string> = { "m15/m": "gold", "m15/w": "w", "m15/u": "u", "m15/b": "b", "m15/r": "r", "m15/g": "g" };
    for (const [source, def] of Object.entries(TONES.sources)) {
      const cls = READS[classOf[source]!] as { reads: Record<string, number[]>; median: number[] };
      const reads = Object.values(cls.reads);
      expect(reads.length, source).toBeGreaterThanOrEqual(4);
      const med = [0, 1, 2].map((c) => Math.min(255, median(reads.map((read) => read[c]!))));
      expect(med, source).toEqual(cls.median);
      expect(def.tone.to, source).toEqual(med);
    }
    // White's raw reads run over 255 (259 / 260 / 262): the median of four
    // is the mean of the middle two, under it.
    expect((READS.w as { median: number[] }).median).toEqual([251, 252, 250]);
    expect((READS.gold as { reads: Record<string, number[]> }).reads).toHaveProperty(["IKO #196 (w|b)"]);
  });

  it("is said in provenance: what was toned, from what to what, and how print was read", () => {
    const p = PROVENANCE.m15mutate!;
    expect(p.source).toBe("pipglyph");
    expect(p.converter).toBe("scripts/build-mutate-frames.mjs");
    const tones = p.recipe.typeBarTones as Record<string, { keys: string[]; region: string; tone: string }>;
    expect(Object.keys(tones).sort()).toEqual(Object.keys(TONES.sources).sort());
    expect(tones["m15/m"]!.region).toMatch(/the outline rows and ends the pairs colour by their pair left out/);
    expect(tones["m15/m"]!.tone).toContain("204, 184, 126 → 243, 238, 214");
    expect(tones["m15/b"]!.tone).toContain("193, 187, 185 → 237, 235, 239");
    expect(p.recipe.typeBarRead).toMatch(/read per card against the print/);
    for (const [source, def] of Object.entries(TONES.sources)) {
      for (const key of def.keys) expect(p.colors[key]!.join(" "), key).toContain(`its type bar ${source}'s bar toned onto print`);
    }
    expect(p.colors.c!.join(" ")).toMatch(/untoned: no colourless mutate print/);
  });

  it("publishes exactly these objects (any re-derivation that moves one says so here)", () => {
    const pinned: Record<string, string> = {
      "w.png": "f33a6c7cd2a2",
      "w.webp": "d63216b42bc3",
      "u.png": "2ed1fd600719",
      "u.webp": "10bb0f4aeb7e",
      "b.png": "a369847b70a3",
      "b.webp": "a6c63fcc6508",
      "r.png": "f3aa3704a0d7",
      "r.webp": "25d020cbaf1d",
      "g.png": "78317caa9e0e",
      "g.webp": "40aa6a434bfa",
      "m.png": "0334f105cb98",
      "m.webp": "f2adfe3fac75",
      // c: the artifact frame standing in, untoned — the object of the first build.
      "c.png": "980b79391806",
      "c.webp": "43d339bc09c3",
      "wu.png": "dcb0231de0e8",
      "wu.webp": "6a7361e7d704",
      "ub.png": "4b8cddb4a50b",
      "ub.webp": "b521f05caabc",
      "br.png": "9a2b0425506c",
      "br.webp": "78117b6355ab",
      "rg.png": "b789a1a4d773",
      "rg.webp": "a3dd9d5f9b72",
      "gw.png": "2562264a4464",
      "gw.webp": "d6b7afe31094",
      "wb.png": "cf871c32d260",
      "wb.webp": "f4811b0e1577",
      "ur.png": "c64d4bcc7c88",
      "ur.webp": "377051451619",
      "bg.png": "15de7d4c5988",
      "bg.webp": "786335b64908",
      "rw.png": "7328d3772351",
      "rw.webp": "db7ce826c5ee",
      "gu.png": "a49507f39f56",
      "gu.webp": "d6f6645ea768",
    };
    const published = Object.keys(FILES).filter((key) => key.startsWith("m15mutate/"));
    expect(published.map((key) => key.replace("m15mutate/", "")).sort()).toEqual(Object.keys(pinned).sort());
    for (const [file, hash] of Object.entries(pinned)) expect(FILES[`m15mutate/${file}`]!.hash, file).toBe(hash);
  });

  const masters = ["m", ...SINGLE, ...PAIRS].map((key) => `m15mutate/${key}.png`);
  const have = masters.every((key) => bucketMaster(key) !== null);
  it.skipIf(!have)("draws each bar at print's colour, and the pairs' bar as the m master's (set FRAMES_BUILD_DIR if skipped)", async () => {
    const W = 1500;
    const read = async (key: string) => (await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
    const barMean = (data: Buffer) => {
      const sum = [0, 0, 0];
      let n = 0;
      for (let y = TONES.read.rows[0]; y <= TONES.read.rows[1]; y++) {
        for (let x = TONES.read.x[0]; x <= TONES.read.x[1]; x++) {
          const o = (y * W + x) * 4;
          for (let c = 0; c < 3; c++) sum[c] += data[o + c]!;
          n++;
        }
      }
      return sum.map((v) => v / n);
    };
    for (const k of ["m", ...SINGLE]) {
      const bar = barMean(await read(`m15mutate/${k}.png`));
      const to = TONES.sources[`m15/${k}`]!.tone.to;
      bar.forEach((v, c) => expect(Math.abs(v - to[c]!), `${k} channel ${c}: ${bar.map(Math.round).join(",")}`).toBeLessThanOrEqual(8));
    }
    const m = await read("m15mutate/m.png");
    for (const pair of PAIRS) {
      const d = await read(`m15mutate/${pair}.png`);
      let off = 0;
      for (let y = TONES.read.rows[0]; y <= TONES.read.rows[1]; y++) {
        for (let x = TONES.read.x[0]; x <= TONES.read.x[1]; x++) {
          const o = (y * W + x) * 4;
          if (Math.abs(d[o]! - m[o]!) + Math.abs(d[o + 1]! - m[o + 1]!) + Math.abs(d[o + 2]! - m[o + 2]!) > 6) off++;
        }
      }
      expect(off, pair).toBe(0);
    }
  });
});
