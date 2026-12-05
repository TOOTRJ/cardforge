import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenance from "@/lib/cards/frame-sources.json";
import { TALL_WALKER_SHIFT_PCT } from "@/lib/cards/template-layout";
import {
  H,
  SKETCH_WALKER,
  TALL_SHIFT_PX,
  W,
  WALKER_KEYS,
  WALKER_PAIRS,
  composeSketchWalker,
  invertedShield,
  regularRowOf,
  seeThroughRun,
  tallWalkerShape,
} from "../../../scripts/lib/mh2-sketch-walker.mjs";

// ---------------------------------------------------------------------------
// TODO 4.67's follow-up — the Modern Horizons 2 sketch WALKER
// (`mh2sketchpw`: MH2 #363 Dakkon, #367 Geyadrone Dihada, #368 Grist):
// PipGlyph's own re-cut of the published sketch masters onto the TALL
// walker's geometry, the published m15pw master's alpha with its rows
// re-mapped (scripts/lib/mh2-sketch-walker.mjs). The pure helpers are held
// here; where the published masters are on disk at the manifest's sha256
// (FRAMES_BUILD_DIR — the unit job's .frames-cache — or .frames-build) every
// published master and plate is held to its recipe, pixel for pixel.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}
const raw = async (bytes: Buffer) => sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

describe("the sketch walker's helpers", () => {
  it("moves the type bar and the box's top by the tall walker's shift", () => {
    expect(TALL_SHIFT_PX).toBe(Math.round((TALL_WALKER_SHIFT_PCT / 100) * 2100));
    expect(SKETCH_WALKER.typeBar.from).toBe(SKETCH_WALKER.regular.typeBarTop - TALL_SHIFT_PX);
    expect(SKETCH_WALKER.box.from).toBe(SKETCH_WALKER.regular.boxTop - TALL_SHIFT_PX);
  });

  it("re-maps the regular walker's rows: the title as it is, the window at even steps, the bar moved, the foot as it is", () => {
    expect(regularRowOf(0)).toBe(0);
    expect(regularRowOf(211)).toBe(211);
    expect(regularRowOf(212)).toBe(212);
    expect(regularRowOf(1020)).toBeLessThan(SKETCH_WALKER.regular.typeBarTop);
    for (let y = 213; y < 1021; y += 1) expect(regularRowOf(y)).toBeGreaterThanOrEqual(regularRowOf(y - 1));
    expect(regularRowOf(1021)).toBe(1159);
    expect(regularRowOf(1175)).toBe(1313);
    expect(regularRowOf(1176)).toBe(1314);
    expect(regularRowOf(1300)).toBe(SKETCH_WALKER.regular.straightRow);
    expect(regularRowOf(1841)).toBe(1841);
    expect(regularRowOf(2099)).toBe(2099);
  });

  it("inverts the shield's luma and keeps its alpha", () => {
    const piece = Buffer.from([10, 20, 30, 255, 250, 250, 250, 128, 0, 0, 0, 0]);
    const out = invertedShield(piece);
    expect([...out.subarray(0, 4)]).toEqual([237, 237, 237, 255]);
    expect([...out.subarray(4, 8)]).toEqual([5, 5, 5, 128]);
    expect(out[11]).toBe(0);
    expect(piece[0]).toBe(10);
  });

  it("finds a row's see-through run", () => {
    const row = Buffer.alloc(8 * 4, 255);
    row[2 * 4 + 3] = 0;
    row[5 * 4 + 3] = 100;
    expect(seeThroughRun(row, 0, 8)).toEqual([2, 5]);
    expect(seeThroughRun(Buffer.alloc(8 * 4, 255), 0, 8)).toBeNull();
  });

  it("names its sources — the sketch masters, the pairs the hybrid ones, the shape and the shield m15pw's", () => {
    const record = (provenance as Record<string, { converter?: string; colors?: Record<string, string[]> }>).mh2sketchpw;
    expect(record?.converter).toBe("scripts/build-mh2-sketch-layout-frames.mjs");
    for (const key of WALKER_KEYS) {
      expect(record?.colors?.[key]?.[0]).toMatch(new RegExp(`^mh2sketch/${key}\\.png@`));
      expect(record?.colors?.[`loyalty/${key}`]?.[0]).toMatch(new RegExp(`^m15pw/loyalty/${key}\\.png@`));
    }
    for (const pair of WALKER_PAIRS) expect(record?.colors?.[pair]?.[0]).toMatch(new RegExp(`^mh2sketch/${pair}-h\\.png@`));
  });
});

const READY =
  Boolean(published("m15pw/m.png")) &&
  [...WALKER_KEYS, ...WALKER_PAIRS].every((k) => published(`mh2sketchpw/${k}.png`)) &&
  WALKER_KEYS.every((k) => published(`mh2sketch/${k}.png`) && published(`m15pw/loyalty/${k}.png`) && published(`mh2sketchpw/loyalty/${k}.png`)) &&
  WALKER_PAIRS.every((p) => published(`mh2sketch/${p}-h.png`));

describe.skipIf(!READY)("the published sketch walker", () => {
  it("is its recipe's output, pixel for pixel — its alpha the tall shape's, its title bar's top rows the sketch master's own", async () => {
    const shape = tallWalkerShape((await raw(published("m15pw/m.png")!)).data);
    for (const key of [...WALKER_KEYS, ...WALKER_PAIRS]) {
      const pair = (WALKER_PAIRS as readonly string[]).includes(key);
      const sketch = (await raw(published(pair ? `mh2sketch/${key}-h.png` : `mh2sketch/${key}.png`)!)).data;
      const piece = await raw(published(`m15pw/loyalty/${pair ? "m" : key}.png`)!);
      const master = (await raw(published(`mh2sketchpw/${key}.png`)!)).data;
      const { out } = composeSketchWalker(sketch, shape, invertedShield(piece.data), [piece.info.width, piece.info.height]);
      expect(Buffer.compare(out, master), key).toBe(0);
      for (let i = 3; i < master.length; i += 4) if (master[i] !== shape[i]) throw new Error(`${key}: alpha at px ${(i - 3) / 4}`);
      // The card's top border and field: the sketch card's rows, as drawn.
      const rows = 70 * W * 4;
      const rgb = (b: Buffer) => {
        const copy = Buffer.from(b.subarray(0, rows));
        for (let i = 0; i < copy.length; i += 4) {
          copy[i + 3] = 0;
          if (master[i + 3] !== 255) copy[i] = copy[i + 1] = copy[i + 2] = 0;
        }
        return copy;
      };
      expect(Buffer.compare(rgb(master), rgb(sketch)), `${key}: rows 0–69`).toBe(0);
    }
    expect(W * H).toBe(1500 * 2100);
  }, 180_000);

  it("draws the starting-loyalty plate as the m15pw shield with its luma inverted", async () => {
    for (const key of WALKER_KEYS) {
      const piece = await raw(published(`m15pw/loyalty/${key}.png`)!);
      const plate = await raw(published(`mh2sketchpw/loyalty/${key}.png`)!);
      expect([plate.info.width, plate.info.height]).toEqual([piece.info.width, piece.info.height]);
      expect(Buffer.compare(plate.data, invertedShield(piece.data)), key).toBe(0);
    }
  });
});
