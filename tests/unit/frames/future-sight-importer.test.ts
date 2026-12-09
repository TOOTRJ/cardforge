import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CC_TEMPLATES, builtColors } from "@/scripts/lib/cc-frames.mjs";
import { cutMaps, stretchRange } from "@/scripts/lib/print-cut.mjs";
import {
  FUTURE_CUT,
  FUTURE_MASTER_OF,
  FUTURE_RIM_FLATTEN_PX,
  FUTURE_TONES,
  flattenFutureRim,
  futureCut,
  futureMaps,
  futurePrintRecipe,
  futureRegions,
} from "@/scripts/lib/future-2007.mjs";
import { bucketMaster, haveBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// The futureshifted frame's recipes (TODO 4.15; scripts/lib/future-2007.mjs,
// built by scripts/import-cc-frames.mjs): Card Conjurer's 'Future Shifted'
// pack (744 px) upscaled once, its soft round corners and outer rim
// flattened onto black, RE-CUT onto Future Sight 2007's prints with one
// piecewise-linear map per axis and TONED per region (the title bar, the
// text box, the rest of the opaque frame) onto the per-pixel median of each
// colour's prints. The recipe half runs everywhere; the master half reads
// the published masters (FRAMES_BUILD_DIR, else .frames-build; CI fetches
// them) and skips without them.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const W = 1500;
const H = 2100;
type Def = {
  colors: Record<string, { src: string }[]>;
  printRecipe: (k: string) => unknown;
  plates?: Record<string, string>;
  workSize?: { width: number; height: number };
  masterPass?: unknown;
  notes: string[];
};
const defs = CC_TEMPLATES as unknown as Record<string, Def>;
const PACK = "img/frames/future/regular";

describe("the futureshifted recipes", { timeout: 30_000 }, () => {
  it("builds the spell frame's keys from the pack's masters — `c` the lilac colourless frame, `a` the artifact frame — and the land's `c` and `m` from its land frame", () => {
    expect(FUTURE_MASTER_OF.future).toEqual({ w: "W", u: "U", b: "B", r: "R", g: "G", c: "C", m: "M", a: "A" });
    expect(Object.values(FUTURE_MASTER_OF.futureland)).toEqual(KEYS.map(() => "L"));
    // The coloured lands (TODO 4.15b) are scripts/build-future-frames.mjs's.
    const built = { future: [...KEYS, "a"], futureland: ["c", "m"] };
    for (const template of ["future", "futureland"] as const) {
      const def = defs[template];
      expect(builtColors(def as never).sort(), template).toEqual([...built[template]].sort());
      expect(def.workSize, template).toEqual({ width: W, height: H });
      expect(typeof def.masterPass, template).toBe("function");
      for (const key of built[template]) {
        const master = FUTURE_MASTER_OF[template][key as "w"];
        expect(def.colors[key].map((l) => l.src), `${template}/${key}`).toEqual([`${PACK}/futureFrame${master}.png`]);
        expect(JSON.stringify(def.printRecipe(key)), `${template}/${key}`).toEqual(JSON.stringify(futurePrintRecipe(template, key)));
      }
    }
    // The P/T plates are the pack's, kept as drawn (the land's on c and m;
    // the artifact plate under `a`, the lilac one under `c`).
    for (const key of [...KEYS, "a"]) {
      expect(defs.future.plates?.[key], key).toBe(`${PACK}/futurePT${FUTURE_MASTER_OF.future[key as "w"]}.png`);
    }
    for (const key of KEYS) expect(defs.futureland.plates?.[key], key).toBe(`${PACK}/futurePTL.png`);
    expect(defs.future.plates?.c).toBe(`${PACK}/futurePTC.png`);
    expect(defs.future.plates?.a).toBe(`${PACK}/futurePTA.png`);
  });

  it("re-cuts with ONE cut for every key: the frame box 8 px thinner a side, the bars and the text box each onto their printed edges", () => {
    const cut = futureCut();
    for (const template of ["future", "futureland"] as const) {
      for (const key of KEYS) expect((futurePrintRecipe(template, key) as { cut: unknown }).cut, `${template}/${key}`).toEqual(cut);
    }
    // The outer frame: 62.7–1436.7 × 64–2036 in the drawing, 70.8–1429 ×
    // 71.4–2028.6 on the prints.
    expect([cut.xUpper[0], cut.xUpper.at(-1), cut.y[0], cut.y.at(-1)]).toEqual([[62.7, 70.8], [1436.7, 1429], [64, 71.4], [2036, 2028.6]]);
    // The art rows: the type icon's disc and the title bar's right end; the
    // text-box rows: the box's two edges, each 3 px in — the prints' box
    // sits 4 px further right of the bar's end than the drawing's.
    expect(cut.xUpper.slice(1, 3)).toEqual([[135, 136], [1396, 1389]]);
    expect(cut.xLower.slice(1, 3)).toEqual([[103, 106], [1411, 1408]]);
    const [barEnd, boxEnd] = [cut.xUpper[2], cut.xLower[2]];
    expect(boxEnd[1] - barEnd[1] - (boxEnd[0] - barEnd[0])).toBeCloseTo(4, 6);
    // Nothing is stretched past 1 %; the squeezes are the thin flat strips
    // the prints draw thinner — the border's inner rim above the title bar
    // (10 → 8.6 px) and beside the text box (40.3 → 35.2 px: 0.82).
    const stretch = [cut.y, cut.xUpper, cut.xLower].map((anchors) => stretchRange(anchors));
    for (const s of stretch) {
      expect(s.max).toBeLessThan(1.01);
      expect(s.min).toBeGreaterThan(0.8);
    }
    expect(stretch[0].min).toBeCloseTo(0.86, 6);
    // The maps: the art rows read the upper columns, the box rows the lower.
    const maps = futureMaps();
    expect(maps.share[1170]).toBe(0);
    expect(maps.share[1310]).toBe(1);
    expect(Object.isFrozen(FUTURE_CUT)).toBe(true);
    expect(cutMaps(cut, W, H).srcY).toEqual(maps.srcY);
  });

  it("tones every 2007 master region by region — the gold (no 2007 print) left as drawn", () => {
    expect(Object.keys(FUTURE_TONES).sort()).toEqual(["A", "B", "C", "G", "L", "R", "U", "W"]);
    for (const [master, regions] of Object.entries(FUTURE_TONES as Record<string, Record<string, { from: number[]; to: number[]; k?: number }>>)) {
      expect(Object.keys(regions).sort(), master).toEqual(["body", "text", "title"]);
      for (const [region, tone] of Object.entries(regions)) {
        expect(tone.from, `${master} ${region}`).toHaveLength(3);
        expect(tone.to, `${master} ${region}`).toHaveLength(3);
        // An offset (k 1) or a gain under × 1.35 — never a wild remap.
        if (tone.k === undefined) for (let c = 0; c < 3; c += 1) expect(tone.to[c] / tone.from[c], `${master} ${region}`).toBeLessThan(1.35);
        else expect(tone.k).toBe(1);
      }
    }
    const gold = futurePrintRecipe("future", "m") as Record<string, unknown>;
    expect(gold.tones).toBeUndefined();
    expect(gold.regions).toBeUndefined();
    const white = futurePrintRecipe("future", "w") as Record<string, unknown>;
    expect(white).toMatchObject({ squareCorners: true, tones: FUTURE_TONES.W });
    expect(typeof white.regions).toBe("function");
    // The lilac frame (TODO 4.15b) reads its see-through box as paper.
    expect(futurePrintRecipe("future", "c")).toMatchObject({ tones: FUTURE_TONES.C });
    expect(futurePrintRecipe("future", "a")).toMatchObject({ tones: FUTURE_TONES.A });
    expect((futurePrintRecipe("futureland", "u") as { tones: unknown }).tones).toBe(FUTURE_TONES.L);
  });

  it("reads the regions off the master itself: the title bar, the text box's opaque paper, the rest of the frame", () => {
    // A synthetic master: an opaque grey frame, a lighter title bar and a
    // white text box, each with a dark outline round it.
    const buf = new Uint8Array(W * H * 4);
    const fill = (x0: number, y0: number, x1: number, y1: number, v: number) => {
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const o = (y * W + x) * 4;
          buf[o] = buf[o + 1] = buf[o + 2] = v;
          buf[o + 3] = 255;
        }
      }
    };
    fill(0, 0, W, H, 0);
    fill(74, 75, 1426, 2025, 120);
    fill(250, 92, 1400, 252, 20);
    fill(254, 96, 1396, 248, 200);
    fill(96, 1316, 1412, 1872, 20);
    fill(100, 1320, 1408, 1868, 240);
    const regions = futureRegions(buf) as Record<string, Uint8Array>;
    const at = (name: string, x: number, y: number) => regions[name][y * W + x];
    expect(at("title", 760, 170)).toBe(255);
    expect(at("title", 760, 300)).toBe(0);
    expect(at("text", 700, 1600)).toBe(255);
    expect(at("text", 700, 1200)).toBe(0);
    expect(at("body", 700, 1200)).toBe(255);
    expect(at("body", 30, 30)).toBe(0);
    expect(() => futureRegions(new Uint8Array(16))).toThrow(/not 1500x2100/);
  });

  it("flattens the pack's soft outer rim onto black, and nothing inside it", () => {
    const [w, h] = [40, 50];
    const master = new Uint8Array(w * h * 4);
    for (let p = 0; p < w * h; p += 1) master.set([200, 100, 50, 128], p * 4);
    flattenFutureRim(master, w, h);
    const px = (x: number, y: number) => [...master.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
    expect(px(0, 0)).toEqual([100, 50, 25, 255]);
    expect(px(FUTURE_RIM_FLATTEN_PX - 1, 25)).toEqual([100, 50, 25, 255]);
    expect(px(FUTURE_RIM_FLATTEN_PX, 25)).toEqual([200, 100, 50, 128]);
    expect(px(w - 1, h - 1)[3]).toBe(255);
  });
});

const PUBLISHED = KEYS.flatMap((k) => [`future/${k}.png`, `futureland/${k}.png`]).concat("future/a.png");
const published = haveBucketMasters(PUBLISHED);

describe.runIf(published)("the published futureshifted masters", { timeout: 120_000 }, () => {
  it("are 1500 × 2100 with an opaque black border, the card's corner cut, and see-through inside the art window", async () => {
    for (const key of PUBLISHED) {
      const { data, info } = await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height], key).toEqual([W, H]);
      const px = (x: number, y: number) => [...data.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
      // (The card's round corner is cut into every master: its very corner
      // is clear.)
      expect(px(0, 0)[3], key).toBe(0);
      for (const [x, y] of [[W / 2, 3], [3, H / 2], [W - 4, H / 2], [W / 2, H - 4], [40, 1000], [1460, 1000], [750, 30], [750, 2070]]) {
        const [r, g, b, a] = px(x, y);
        expect(a, `${key} ${x},${y}`).toBe(255);
        expect(Math.max(r, g, b), `${key} ${x},${y}`).toBeLessThan(40);
      }
      // The round window's centre (751, 697) shows the art.
      expect(px(751, 697)[3], key).toBe(0);
    }
  });
});
