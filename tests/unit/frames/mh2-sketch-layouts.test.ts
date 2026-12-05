import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenance from "@/lib/cards/frame-sources.json";
import {
  AFTERMATH_BOTTOM,
  AFTERMATH_TOP_ROWS,
  H,
  SAGA_BANNER_MASK,
  SAGA_OTHER_MASKS,
  SAGA_SKETCH,
  SAGA_SKETCH_SOURCE,
  SKETCH_LAYOUT_KEYS,
  W,
  composeSketchAftermath,
  composeSketchSaga,
  insideDistance,
  reflectInto,
  tiledOffsets,
  turnedSourceX,
} from "../../../scripts/lib/mh2-sketch-layouts.mjs";
import { CC_COMMIT } from "../../../scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// TODO 4.67's follow-ups — the Modern Horizons 2 sketch drawing on the
// aftermath and saga layouts (`mh2sketchaftermath`, `mh2sketchsaga`):
// PipGlyph's own re-cut of the published sketch masters onto the published
// layout masters' geometry (scripts/lib/mh2-sketch-layouts.mjs). The pure
// helpers are held here; where the published masters are on disk at the
// manifest's sha256 (FRAMES_BUILD_DIR — the unit job's .frames-cache — or
// .frames-build) every published master is held to its recipe: rebuilt from
// its sources, pixel for pixel; its alpha the layout master's; its top
// rows the sketch master's own.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const CC_CACHE = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}
const raw = async (bytes: Buffer | string) => sharp(bytes).ensureAlpha().raw().toBuffer();
const alphaOf = (rgba: Buffer) => {
  const plane = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i += 1) plane[i] = rgba[i * 4 + 3];
  return plane;
};
const ccFile = (rel: string) => {
  const file = path.join(CC_CACHE, rel);
  return fs.existsSync(file) ? file : null;
};

describe("the recipe's helpers", () => {
  it("mirrors a coordinate into a run with no seam", () => {
    expect([0, 1, 9, 10, 11, 20, 21].map((x) => reflectInto(x, 0, 10))).toEqual([0, 1, 9, 10, 9, 0, 1]);
    expect(reflectInto(-1, 0, 10)).toBe(1);
  });

  it("tiles a run with a cross-fade, never a mirror", () => {
    expect(tiledOffsets(0, 100, 20)).toEqual([-1, 0, 1]);
    expect(tiledOffsets(79, 100, 20)).toEqual([-1, 79, 1]);
    // The second repeat fades in over the 20 px it shares with the first.
    expect(tiledOffsets(80, 100, 20)).toEqual([80, 0, 0.5 / 20]);
    expect(tiledOffsets(99, 100, 20)).toEqual([99, 19, 19.5 / 20]);
    expect(tiledOffsets(100, 100, 20)).toEqual([-1, 20, 1]);
    // Every offset stays inside the run.
    for (let t = 0; t < 1000; t += 7) {
      const [a, b] = tiledOffsets(t, 100, 20);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(100);
      expect(a).toBeLessThan(100);
    }
  });

  it("cuts each turned piece in its straight middle, both ends kept", () => {
    const { bar, body } = AFTERMATH_BOTTOM.maps;
    // The bars run u 9–816 onto the sketch bar's caps (x 60…1436).
    expect(turnedSourceX(9, bar)).toBe(60);
    expect(turnedSourceX(816, bar)).toBe(1436);
    // The window's see-through from u 48 (print's 1184) to the sketch
    // window's last column at the layout master's last (u 781).
    expect(turnedSourceX(48, body)).toBe(112);
    expect(turnedSourceX(781, body)).toBe(1388);
    // The top half keeps its rows whole: three blocks end to end.
    expect(AFTERMATH_TOP_ROWS.map(({ dst }) => dst)).toEqual([0, 704, 1028]);
    expect(AFTERMATH_TOP_ROWS.at(-1)!.dst + AFTERMATH_TOP_ROWS.at(-1)!.to - AFTERMATH_TOP_ROWS.at(-1)!.from).toBe(1136);
  });

  it("measures a mask's inside distance (chamfer 3-4)", () => {
    const w = 9;
    const h = 7;
    const mask = Buffer.alloc(w * h);
    for (let y = 1; y < 6; y += 1) for (let x = 1; x < 8; x += 1) mask[y * w + x] = 255;
    const d = insideDistance(mask, w, h);
    expect(d[0]).toBe(0);
    expect(d[1 * w + 1]).toBe(1);
    expect(d[3 * w + 4]).toBe(3);
  });

  it("names its sources — the saga's c the sketch pack's land frame, never published as it is", () => {
    expect(SKETCH_LAYOUT_KEYS).toEqual(["w", "u", "b", "r", "g", "m", "c"]);
    expect(SAGA_SKETCH_SOURCE.c).toEqual({ cc: "img/frames/mh2/l.png" });
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(SAGA_SKETCH_SOURCE[key as "w"]).toEqual({ published: `mh2sketch/${key}` });
    const records = provenance as Record<string, { converter: string; colors: Record<string, string[]> }>;
    for (const template of ["mh2sketchaftermath", "mh2sketchsaga"]) {
      expect(records[template]?.converter, template).toBe("scripts/build-mh2-sketch-layout-frames.mjs");
      expect(Object.keys(records[template]!.colors).sort(), template).toEqual([...SKETCH_LAYOUT_KEYS].sort());
    }
    // The published masters: seven keys each, PNG and WebP.
    for (const template of ["mh2sketchaftermath", "mh2sketchsaga"]) {
      for (const key of SKETCH_LAYOUT_KEYS) {
        expect(REAL[`${template}/${key}.png`], `${template}/${key}.png`).toBeDefined();
        expect(REAL[`${template}/${key}.webp`], `${template}/${key}.webp`).toBeDefined();
      }
    }
  });
});

const AFTERMATH_READY = SKETCH_LAYOUT_KEYS.every((k) => published(`mh2sketchaftermath/${k}.png`) && published(`mh2sketch/${k}.png`) && published(`aftermath/${k}.png`)) && published("aftermath/w.png");

describe.skipIf(!AFTERMATH_READY)("the published sketch aftermath", () => {
  it("is its recipe's output, pixel for pixel — its alpha the aftermath master's, its top rows the sketch master's own", async () => {
    const shape = await raw(published("aftermath/w.png")!);
    for (const key of SKETCH_LAYOUT_KEYS) {
      const sketch = await raw(published(`mh2sketch/${key}.png`)!);
      const master = await raw(published(`mh2sketchaftermath/${key}.png`)!);
      const layout = await raw(published(`aftermath/${key}.png`)!);
      const { out } = composeSketchAftermath(sketch, shape);
      expect(Buffer.compare(out, master), key).toBe(0);
      expect(Buffer.compare(alphaOf(master), alphaOf(layout)), `${key}: alpha`).toBe(0);
      // The title bar and the window's top: the sketch card's rows, as drawn.
      const rows = 237 * W * 4;
      expect(Buffer.compare(master.subarray(0, rows), sketch.subarray(0, rows)), `${key}: rows 0–236`).toBe(0);
    }
  }, 120_000);
});

const SAGA_READY =
  ["w", "u", "b", "r", "g", "m"].every((k) => published(`mh2sketch/${k}.png`)) &&
  SKETCH_LAYOUT_KEYS.every((k) => published(`mh2sketchsaga/${k}.png`) && published(`saga/${k}.png`)) &&
  Boolean(ccFile(SAGA_BANNER_MASK)) &&
  SAGA_OTHER_MASKS.every((rel) => ccFile(rel)) &&
  Boolean(ccFile("img/frames/mh2/l.png"));

describe.skipIf(!SAGA_READY)("the published sketch saga", () => {
  it("is its recipe's output, pixel for pixel — its alpha the saga master's, its title bar the sketch master's own", async () => {
    const banner = alphaOf(await raw(ccFile(SAGA_BANNER_MASK)!));
    const others = await Promise.all(SAGA_OTHER_MASKS.map(async (rel) => alphaOf(await raw(ccFile(rel)!))));
    const shape = await raw(published("saga/w.png")!);
    for (const key of SKETCH_LAYOUT_KEYS) {
      const src = SAGA_SKETCH_SOURCE[key as "w"] as { published?: string; cc?: string };
      const sketch = await raw(src.published ? published(`${src.published}.png`)! : ccFile(src.cc!)!);
      const layout = await raw(published(`saga/${key}.png`)!);
      const master = await raw(published(`mh2sketchsaga/${key}.png`)!);
      const { out } = composeSketchSaga(sketch, layout, banner, shape, others);
      expect(Buffer.compare(out, master), key).toBe(0);
      expect(Buffer.compare(alphaOf(master), alphaOf(layout)), `${key}: alpha`).toBe(0);
      const rows = SAGA_SKETCH.titleRows * W * 4;
      const titleRows = (b: Buffer) => {
        // (The colour where the master is opaque: the card's corners are the
        // saga master's alpha.)
        const copy = Buffer.from(b.subarray(0, rows));
        for (let i = 0; i < copy.length; i += 4) {
          copy[i + 3] = 0;
          if (master[i + 3] !== 255) copy[i] = copy[i + 1] = copy[i + 2] = 0;
        }
        return copy;
      };
      expect(Buffer.compare(titleRows(master), titleRows(sketch)), `${key}: the title bar's rows`).toBe(0);
    }
  }, 120_000);
});
