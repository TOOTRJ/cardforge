import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import { SHADE_KEPT, toneSourceRegions } from "@/scripts/lib/cc-frames.mjs";
import { MUTATE_MEASURED, MUTATE_RECIPE } from "@/scripts/lib/mutate-2020.mjs";
import { bucketMaster } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// The mutate frame's masters (TODO 4.7's mutate; scripts/build-mutate-frames
// .mjs, numbers in scripts/lib/mutate-2020.mjs): PipGlyph's own derivation of
// the published M15 masters — and, since the owner's answers of 2026-12-05
// (the gold and pair bar first, #862's sheet 03, then every colour's), each
// colour's see-through TYPE BAR toned onto print on its SOURCE: m15/m's gold
// bar, which every m15/<pair> master carries, and m15/<k>'s for w u b r g;
// `c` untoned (no colourless mutate print to read) — its SHADING kept
// (#862's check: the rim, the foot's shadow strip and the end bevels keep
// their own hue and their darkness against the fill).
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const FILES = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as unknown as Record<string, { source: string; converter: string; recipe: Record<string, unknown>; colors: Record<string, string[]>; notes: string[] }>;
const PAIRS = ["wu", "ub", "br", "rg", "gw", "wb", "ur", "bg", "rw", "gu"];
const SINGLE = ["w", "u", "b", "r", "g"] as const;
type Tone = { keys: string[]; tone: { from: number[]; to: number[]; shift?: boolean; keepShade?: boolean } };
const TONES = MUTATE_RECIPE.typeBarTones as { read: { rows: number[]; x: number[] }; footShade: { rows: number[]; luma: number }; sources: Record<string, Tone> };
const READS = MUTATE_MEASURED.typeBars as Record<string, { reads: Record<string, number[]>; median: number[] } | string>;

/** The median the reads give: each read clamped to 255 first (a read over
 *  it is the read's noise, and must not pull the median up), then the
 *  middle read, the mean of the two middle reads for an even count. */
const median = (values: number[]) => {
  const s = values.map((v) => Math.min(255, v)).sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2]! : Math.round((s[n / 2 - 1]! + s[n / 2]!) / 2);
};

describe("a shifted tone that keeps its shading (keepShade, #862's check)", () => {
  const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // r's bar: from 243, 201, 180 to 233, 214, 211 — the shift adds blue and
  // takes red, so a plain shift turned r's brown shadow strip slate.
  const tone = { from: [243, 201, 180], to: [233, 214, 211], shift: true };
  const px = [243, 201, 180, 255, 114, 94, 84, 255, 240, 230, 220, 255, 255, 255, 255, 255];
  const region = { r: new Uint8Array([255, 255, 255, 255]) };

  it("tones the fill as the plain shift does, and a pixel lighter than it the same way", () => {
    const plain = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: tone });
    const kept = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: { ...tone, keepShade: true } });
    expect([...kept.subarray(0, 4)]).toEqual([233, 214, 211, 255]);
    expect([...kept.subarray(8, 12)]).toEqual([...plain.subarray(8, 12)]);
    expect([...kept.subarray(12, 16)]).toEqual([255, 255, 255, 255]);
    // The plain shift flips the shadow's hue (brown → slate)…
    expect([...plain.subarray(4, 7)]).toEqual([104, 107, 115]);
  });

  it("gives a shadow the fill's change in LUMINANCE alone: its own hue, its darkness against the fill", () => {
    const kept = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: { ...tone, keepShade: true } });
    const gain = luma(233, 214, 211) / luma(243, 201, 180);
    expect([...kept.subarray(4, 7)]).toEqual([114, 94, 84].map((v) => Math.round(v * gain)));
    expect(kept[4]! > kept[5]! && kept[5]! > kept[6]!).toBe(true);
    // The crossover: the whole shift from SHADE_KEPT.full × the fill's
    // luminance up, none from SHADE_KEPT.none × down.
    expect(SHADE_KEPT).toEqual({ full: 0.9, none: 0.7 });
  });

  it("is a shifted tone's alone", () => {
    expect(() => toneSourceRegions(Buffer.from(px), 4, 1, region, { r: { from: tone.from, to: tone.to, keepShade: true } })).toThrow(/keepShade/);
  });
});

describe("each colour's type bar, toned onto print on its source (owner 2026-12-05)", () => {
  it("one tone per SOURCE bar: m15/m's gold bar for the m master and the ten pairs, m15/<k>'s for w u b r g — c untoned", () => {
    expect(Object.keys(TONES.sources).sort()).toEqual(["m15/b", "m15/g", "m15/m", "m15/r", "m15/u", "m15/w"]);
    expect(TONES.sources["m15/m"]!.keys).toEqual(["m", ...PAIRS]);
    for (const k of SINGLE) expect(TONES.sources[`m15/${k}`]!.keys).toEqual([k]);
    const toned = Object.values(TONES.sources).flatMap((def) => def.keys);
    expect(new Set(toned).size).toBe(toned.length);
    expect(toned).not.toContain("c");
    expect(READS.c).toMatch(/^no read/);
    // Shifted tones: no gain to blow a bar's highlights — and their shading
    // kept (#862's check).
    for (const def of Object.values(TONES.sources)) {
      expect(def.tone.shift).toBe(true);
      expect(def.tone.keepShade).toBe(true);
    }
  });

  it("each goes to print's bar: its class's median, channel by channel, each read clamped to 255 first (a read over it is the read's noise)", () => {
    const classOf: Record<string, string> = { "m15/m": "gold", "m15/w": "w", "m15/u": "u", "m15/b": "b", "m15/r": "r", "m15/g": "g" };
    for (const [source, def] of Object.entries(TONES.sources)) {
      const cls = READS[classOf[source]!] as { reads: Record<string, number[]>; median: number[] };
      const reads = Object.values(cls.reads);
      expect(reads.length, source).toBeGreaterThanOrEqual(4);
      const med = [0, 1, 2].map((c) => median(reads.map((read) => read[c]!)));
      expect(med, source).toEqual(cls.median);
      expect(def.tone.to, source).toEqual(med);
    }
    // White's raw reads run over 255 (259 / 260 / 262): clamped first, the
    // median of four is the mean of the middle two — 249, 250, 250, never
    // pulled up by the noise (#862's check: 251, 252, 250 unclamped).
    expect((READS.w as { median: number[] }).median).toEqual([249, 250, 250]);
    expect((READS.gold as { reads: Record<string, number[]> }).reads).toHaveProperty(["IKO #196 (w|b)"]);
  });

  it("is said in provenance: what was toned, from what to what, and how print was read", () => {
    const p = PROVENANCE.m15mutate!;
    expect(p.source).toBe("pipglyph");
    expect(p.converter).toBe("scripts/build-mutate-frames.mjs");
    const tones = p.recipe.typeBarTones as Record<string, { keys: string[]; region: string; tone: string }>;
    expect(Object.keys(tones).sort()).toEqual(Object.keys(TONES.sources).sort());
    expect(tones["m15/m"]!.region).toMatch(/whole type bar .*pasted whole into m's parent .*the outline rows and ends the pairs colour by their pair left out/);
    for (const k of SINGLE) expect(tones[`m15/${k}`]!.region, k).toMatch(new RegExp(`whole type bar .*pasted into ${k}'s parent`));
    for (const def of Object.values(tones)) expect(def.tone).toMatch(/its shading kept/);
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
      "w.png": "1e44cb3eee24",
      "w.webp": "3322f89ce874",
      "u.png": "f674184cdcf0",
      "u.webp": "87a87a574471",
      "b.png": "c50892852335",
      "b.webp": "af10e7628707",
      "r.png": "4e80a509d47a",
      "r.webp": "60bb531cf8a2",
      "g.png": "4336496dc9eb",
      "g.webp": "4e07313541a0",
      "m.png": "adae41f56253",
      "m.webp": "22ea9abfe0aa",
      // c: the artifact frame standing in, untoned — the object of the first build.
      "c.png": "980b79391806",
      "c.webp": "43d339bc09c3",
      "wu.png": "ae3ef3bad401",
      "wu.webp": "c2fe0eb4899f",
      "ub.png": "574bb6b67542",
      "ub.webp": "8ba6da24fe0f",
      "br.png": "775b96abdbac",
      "br.webp": "7f63dd3c9482",
      "rg.png": "66d69b7251f0",
      "rg.webp": "9d908216e60a",
      "gw.png": "867afba86182",
      "gw.webp": "6546957c4583",
      "wb.png": "e79658faed22",
      "wb.webp": "4ad69538d6f6",
      "ur.png": "070fceaca12e",
      "ur.webp": "419345e6c32e",
      "bg.png": "06d1ac7b8a4a",
      "bg.webp": "0fd01689ad38",
      "rw.png": "fbdf9629dac7",
      "rw.webp": "f154e02cff9b",
      "gu.png": "f58b094582f9",
      "gu.webp": "07259b7acc61",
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

  // #862's check: the plain shift moved every pixel darker than the fill by
  // the fill's whole shift, which flipped the bar's shading — u's foot strip
  // mauve, r's slate, the gold one blue-grey — where no print read says so.
  const sources = ["m", ...SINGLE, ...PAIRS].map((key) => `m15/${key}.png`);
  const haveSources = have && sources.every((key) => bucketMaster(key) !== null);
  it.skipIf(!haveSources)("keeps the bar's SHADING: the rim, the foot's strip and the dark end bevels keep their strongest channel and their darkness against the fill (set FRAMES_BUILD_DIR if skipped)", async () => {
    const W = 1500;
    const read = async (key: string) => (await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
    const luma = (d: Buffer, o: number) => 0.2126 * d[o]! + 0.7152 * d[o + 1]! + 0.0722 * d[o + 2]!;
    const meanLuma = (d: Buffer, rows: readonly [number, number]) => {
      let sum = 0;
      let n = 0;
      for (let y = rows[0]; y <= rows[1]; y++) {
        for (let x = TONES.read.x[0]!; x <= TONES.read.x[1]!; x++) {
          sum += luma(d, (y * W + x) * 4);
          n++;
        }
      }
      return sum / n;
    };
    /** The strongest channel, or null where it doesn't clearly lead (a
     *  near-grey pixel: within 3 levels of the next, or under 10 of spread). */
    const strongest = (d: Buffer, o: number) => {
      const v = [d[o]!, d[o + 1]!, d[o + 2]!];
      const sorted = [...v].sort((a, b) => b - a);
      if (sorted[0]! - sorted[2]! < 10 || sorted[0]! - sorted[1]! < 3) return null;
      return v.indexOf(sorted[0]!);
    };
    const FILL = [TONES.read.rows[0]!, TONES.read.rows[1]!] as const;
    const STRIP = [1291, 1299] as const;
    for (const key of ["m", ...SINGLE, ...PAIRS]) {
      const src = await read(`m15/${key}.png`);
      const out = await read(`m15mutate/${key}.png`);
      const fill = meanLuma(src, FILL);
      let shading = 0;
      const flipped: string[] = [];
      for (let y = 1185; y <= 1299; y++) {
        for (let x = 91; x <= 1410; x++) {
          const o = (y * W + x) * 4;
          const l = luma(src, o);
          if (l <= 70) continue; // the outline: never the bar
          const end = x < 140 || x > 1360;
          if (!(y === 1185 || (y >= STRIP[0] && y <= STRIP[1]) || (end && l < 0.8 * fill))) continue;
          const before = strongest(src, o);
          if (before === null) continue;
          shading++;
          const after = [out[o]!, out[o + 1]!, out[o + 2]!].indexOf(Math.max(out[o]!, out[o + 1]!, out[o + 2]!));
          if (after !== before && flipped.length < 5) flipped.push(`${x},${y}: ${src[o]},${src[o + 1]},${src[o + 2]} → ${out[o]},${out[o + 1]},${out[o + 2]}`);
        }
      }
      expect(flipped, key).toEqual([]);
      // The strip is toned WHOLE: none of its darker texture (luma 45–70,
      // which the bar's flood fill leaves out — ~900 px on the gold bar) left
      // as it was beside its toned neighbours (TONES.footShade).
      let untoned = 0;
      for (let y = STRIP[0]; y <= STRIP[1]; y++) {
        for (let x = TONES.read.x[0]!; x <= TONES.read.x[1]!; x++) {
          const o = (y * W + x) * 4;
          if (luma(src, o) > TONES.footShade.luma && src[o] === out[o] && src[o + 1] === out[o + 1] && src[o + 2] === out[o + 2]) untoned++;
        }
      }
      expect(untoned, key).toBe(0);
      // (w's and b's shading is near-grey: next to nothing with a clear hue to judge.)
      if (key !== "b" && key !== "w") expect(shading, key).toBeGreaterThan(500);
      // …and the strip's darkness against the fill, as m15's (±0.01).
      const ratio = (d: Buffer) => meanLuma(d, STRIP) / meanLuma(d, FILL);
      expect(Math.abs(ratio(out) - ratio(src)), `${key}: ${ratio(src).toFixed(3)} → ${ratio(out).toFixed(3)}`).toBeLessThanOrEqual(0.01);
    }
  });
});
