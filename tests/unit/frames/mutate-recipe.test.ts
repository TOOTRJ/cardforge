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

describe("a shifted tone that keeps its shading (keepShade, #862's checks)", () => {
  const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const lead = (p: ArrayLike<number>) => [p[0]!, p[1]!, p[2]!].indexOf(Math.max(p[0]!, p[1]!, p[2]!));
  // r's bar: from 243, 201, 180 to 233, 214, 211 — the shift adds blue and
  // takes red, so a plain shift turned r's brown shadow strip slate.
  const tone = { from: [243, 201, 180], to: [233, 214, 211], shift: true };
  const px = [243, 201, 180, 255, 114, 94, 84, 255, 240, 230, 220, 255, 255, 255, 255, 255];
  const region = { r: new Uint8Array([255, 255, 255, 255]) };

  it("tones the flat fill as the plain shift does", () => {
    const kept = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: { ...tone, keepShade: true } });
    expect([...kept.subarray(0, 4)]).toEqual([233, 214, 211, 255]);
    expect([...kept.subarray(12, 16)]).toEqual([255, 255, 255, 255]);
  });

  it("gives a shadow the fill's change in LUMINANCE alone: its own hue, its darkness against the fill", () => {
    const plain = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: tone });
    const kept = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: { ...tone, keepShade: true } });
    // The plain shift flips the shadow's hue (brown → slate)…
    expect([...plain.subarray(4, 7)]).toEqual([104, 107, 115]);
    const gain = luma(233, 214, 211) / luma(243, 201, 180);
    expect([...kept.subarray(4, 7)]).toEqual([114, 94, 84].map((v) => Math.round(v * gain)));
    expect(kept[4]! > kept[5]! && kept[5]! > kept[6]!).toBe(true);
  });

  it("…and a HIGHLIGHT its own hue too, its distance to white scaled as the fill's (the shift's own luminance change there)", () => {
    const plain = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: tone });
    const kept = toneSourceRegions(Buffer.from(px), 4, 1, region, { r: { ...tone, keepShade: true } });
    // The plain shift turns the warm highlight cool (240, 230, 220 → 235,
    // 237, 236: green strongest)…
    expect(lead(plain.subarray(8, 11))).not.toBe(0);
    // …keepShade keeps its channels' ratios and the shift's luminance.
    const out = [...kept.subarray(8, 11)];
    expect(lead(out)).toBe(0);
    expect(out[0]! / out[2]!).toBeCloseTo(240 / 220, 2);
    expect(Math.abs(luma(out[0]!, out[1]!, out[2]!) - luma(plain[8]!, plain[9]!, plain[10]!))).toBeLessThan(1);
  });

  it("never turns a clear lead: a fill-like pixel the whole shift would flip keeps its strongest channel", () => {
    // The gold bar's tone: R ahead of G by 20 on m15, by 5 on print — a
    // fill-like pixel only 13 ahead (IKO's bevel, 194, 181, 133) would come
    // out G-strongest under the whole shift.
    const gold = { from: [204, 184, 126], to: [243, 238, 214], shift: true };
    const bevel = Buffer.from([194, 181, 133, 255]);
    const plain = toneSourceRegions(bevel, 1, 1, { r: new Uint8Array([255]) }, { r: gold });
    const kept = toneSourceRegions(bevel, 1, 1, { r: new Uint8Array([255]) }, { r: { ...gold, keepShade: true } });
    expect(lead(plain)).toBe(1);
    expect(lead(kept)).toBe(0);
    expect(kept[0]! - kept[1]!).toBeGreaterThanOrEqual(1);
  });

  it("crosses over in luminance, in hue and in the lead's clarity (SHADE_KEPT)", () => {
    expect(SHADE_KEPT).toEqual({ full: 0.9, none: 0.7, lightFull: 1.1, lightNone: 1.3, chroma: { full: 0.02, none: 0.05 }, lead: { full: 3, none: 2, spreadFull: 10, spreadNone: 8 } });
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
    expect(tones["m15/m"]!.region).toMatch(/every key's own WHOLE bar is toned by it — m's is the source's, .*come out identical, their own ends and rim through the same function/);
    for (const k of SINGLE) expect(tones[`m15/${k}`]!.region, k).toMatch(new RegExp(`toned whole in ${k}'s parent \\(its own source\\)`));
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
      "w.png": "c57f2be11046",
      "w.webp": "54a68c1e8341",
      "u.png": "2f8465ba5cc6",
      "u.webp": "9300c6646f06",
      "b.png": "6f1cbe774cf6",
      "b.webp": "4d0fcc96f4fb",
      "r.png": "388ac6152575",
      "r.webp": "2c391fc0723a",
      "g.png": "9a532a44a272",
      "g.webp": "9c8d689333d4",
      "m.png": "829a3f152888",
      "m.webp": "df449863321a",
      // c: the artifact frame standing in, untoned — the object of the first build.
      "c.png": "980b79391806",
      "c.webp": "43d339bc09c3",
      "wu.png": "00c12994f99f",
      "wu.webp": "35f613fb9586",
      "ub.png": "8e0538f0d34f",
      "ub.webp": "d67d5cfd94d3",
      "br.png": "f6c2fd3b26e5",
      "br.webp": "580f5b8d3195",
      "rg.png": "7f3cae7f8512",
      "rg.webp": "922cda298fbc",
      "gw.png": "b21ff2776ffa",
      "gw.webp": "cd770404f233",
      "wb.png": "51d19948c354",
      "wb.webp": "74cd9a0d0b62",
      "ur.png": "9c036a76b02d",
      "ur.webp": "c9815a28d889",
      "bg.png": "1127af2dad33",
      "bg.webp": "7eff6a8cea0b",
      "rw.png": "91c671f81089",
      "rw.webp": "423e5c0de39e",
      "gu.png": "6c4df44712b3",
      "gu.webp": "17abe51b131b",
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

  // #862's checks: the plain shift moved every pixel darker than the fill by
  // the fill's whole shift, which flipped the bar's shading — u's foot strip
  // mauve, r's slate, the gold one blue-grey — and its LIGHT bevels the same
  // way (the gold top highlight and end bevels cool white); and the pairs,
  // which took only the part of the bar m15/m shares, kept seams at their
  // ends and an untoned rim. No print read says any of that.
  const sources = ["m", ...SINGLE, ...PAIRS].map((key) => `m15/${key}.png`);
  const haveSources = have && sources.every((key) => bucketMaster(key) !== null);
  const W = 1500;
  const readRaw = async (key: string) => (await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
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
  const KEYS = ["m", ...SINGLE, ...PAIRS];

  it.skipIf(!haveSources)("keeps every clear lead of the bar: the rim, the top highlight, the strip, the end bevels — light and dark — and the fill (set FRAMES_BUILD_DIR if skipped)", async () => {
    for (const key of KEYS) {
      const src = await readRaw(`m15/${key}.png`);
      const out = await readRaw(`m15mutate/${key}.png`);
      const judged = { rim: 0, top: 0, strip: 0, lightEnds: 0, darkEnds: 0, fill: 0 };
      const flipped: string[] = [];
      const fill = meanLuma(src, FILL);
      for (let y = 1185; y <= 1299; y++) {
        for (let x = 91; x <= 1410; x++) {
          const o = (y * W + x) * 4;
          const l = luma(src, o);
          if (l <= 30) continue; // the outline's core: never the bar
          const before = strongest(src, o);
          if (before === null) continue;
          const end = x < 140 || x > 1360;
          const where = y === 1185 ? "rim" : y <= 1194 ? "top" : y >= STRIP[0] ? "strip" : end ? (l > fill ? "lightEnds" : "darkEnds") : "fill";
          judged[where]++;
          const after = [out[o]!, out[o + 1]!, out[o + 2]!].indexOf(Math.max(out[o]!, out[o + 1]!, out[o + 2]!));
          if (after !== before && flipped.length < 5) flipped.push(`${where} ${x},${y}: ${src[o]},${src[o + 1]},${src[o + 2]} → ${out[o]},${out[o + 1]},${out[o + 2]}`);
        }
      }
      expect(flipped, key).toEqual([]);
      // (w's and b's bars are near-grey: few pixels with a clear lead to judge.)
      if (key !== "b" && key !== "w") {
        expect(judged.top, `${key} ${JSON.stringify(judged)}`).toBeGreaterThan(300);
        expect(judged.lightEnds + judged.darkEnds, `${key} ${JSON.stringify(judged)}`).toBeGreaterThan(1000);
      }
    }
  });

  it.skipIf(!haveSources)("tones each bar CONTINUOUSLY: no two neighbours m15 draws within 4 levels of luminance end up more than 8 apart (set FRAMES_BUILD_DIR if skipped)", async () => {
    for (const key of KEYS) {
      const src = await readRaw(`m15/${key}.png`);
      const out = await readRaw(`m15mutate/${key}.png`);
      const seams: string[] = [];
      for (let y = 1183; y <= 1302; y++) {
        for (let x = 1; x < W - 1; x++) {
          const o = (y * W + x) * 4;
          for (const q of [o + 4, o + W * 4]) {
            if (Math.abs(luma(src, o) - luma(src, q)) > 4) continue;
            const d = Math.abs(luma(out, o) - luma(out, q));
            if (d > 8 && seams.length < 5) seams.push(`${x},${y} → ${q === o + 4 ? "right" : "below"}: ${d.toFixed(1)}`);
          }
        }
      }
      expect(seams, key).toEqual([]);
    }
  });

  it.skipIf(!haveSources)("tones the pairs' rim as m's: row 1185 within a few levels of the m master's (set FRAMES_BUILD_DIR if skipped)", async () => {
    const rim = (d: Buffer) => meanLuma(d, [1185, 1185]);
    const m = rim(await readRaw("m15mutate/m.png"));
    const mSource = rim(await readRaw("m15/m.png"));
    expect(m - mSource, "m's rim toned").toBeGreaterThan(20);
    for (const pair of PAIRS) {
      const toned = rim(await readRaw(`m15mutate/${pair}.png`));
      expect(Math.abs(toned - m), `${pair}: ${toned.toFixed(1)} against m's ${m.toFixed(1)}`).toBeLessThanOrEqual(8);
    }
  });

  it.skipIf(!haveSources)("keeps the strip's darkness against the fill, and tones it whole (set FRAMES_BUILD_DIR if skipped)", async () => {
    for (const key of KEYS) {
      const src = await readRaw(`m15/${key}.png`);
      const out = await readRaw(`m15mutate/${key}.png`);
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
      // …and its darkness against the fill, as m15's (±0.01).
      const ratio = (d: Buffer) => meanLuma(d, STRIP) / meanLuma(d, FILL);
      expect(Math.abs(ratio(out) - ratio(src)), `${key}: ${ratio(src).toFixed(3)} → ${ratio(out).toFixed(3)}`).toBeLessThanOrEqual(0.01);
    }
  });
});
