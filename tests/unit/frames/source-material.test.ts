import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  H,
  SOURCE_MATERIAL_BAR_RGB,
  SOURCE_MATERIAL_BAR_TOP_PX,
  SOURCE_MATERIAL_KEYS,
  SOURCE_MATERIAL_NOTCH_BOX,
  SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX,
  W,
  buildSourceMaterialMaster,
  buildSourceMaterialNotch,
  buildSourceMaterialTriangleNotch,
  domeTopAt,
} from "../../../scripts/lib/source-material.mjs";
import { sourceMaterialTriangleHalfWidthAt, SOURCE_MATERIAL_TRIANGLE_TOP_PX } from "@/lib/cards/holo-stamp";
import { cardCornerRadiusPx } from "@/lib/cards/card-corner";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.36 part A — the source-material frame's masters: PipGlyph's OWN
// drawing (scripts/lib/source-material.mjs, written by
// scripts/build-source-material-frames.mjs) — no Card Conjurer file, no MSE
// pack, no scan. The recipe as data, its provenance, its manifest entries,
// and — where the published objects are on disk (FRAMES_BUILD_DIR, else
// .frames-build; CI fetches them) — their pixels: exactly the recipe's, so
// the bucket holds what the data says. (The template, the profile and the
// import: tests/unit/creator/source-material-frame.test.ts; the bake:
// tests/unit/render/source-material-bake.test.tsx.)
// ---------------------------------------------------------------------------

const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { sha256: string; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const SOURCES = sourcesJson as unknown as Record<string, { source?: string; converter?: string; sourceFiles?: string[]; notes?: string[] }>;

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
async function rgba(bytes: Buffer): Promise<Buffer> {
  return (await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
}

describe("the recipe", () => {
  const master = buildSourceMaterialMaster();
  const at = (x: number, y: number) => {
    const o = (y * W + x) * 4;
    return [master[o], master[o + 1], master[o + 2], master[o + 3]];
  };

  it("is the black bar under clear art: every row above it α 0, every row of it opaque black (the corners aside)", () => {
    const r = Math.ceil(cardCornerRadiusPx(W, H));
    for (const y of [0, 500, 1000, 1500, SOURCE_MATERIAL_BAR_TOP_PX - 1]) for (const x of [0, 400, 750, 1100, W - 1]) expect(at(x, y)[3], `${x},${y}`).toBe(0);
    for (const y of [SOURCE_MATERIAL_BAR_TOP_PX, 2000, H - r - 1]) for (const x of [0, 400, 750, 1100, W - 1]) expect(at(x, y), `${x},${y}`).toEqual([...SOURCE_MATERIAL_BAR_RGB, 255]);
    // The card corner cut at the bottom.
    expect(at(0, H - 1)[3]).toBe(0);
    expect(at(W - 1, H - 1)[3]).toBe(0);
    expect(at(750, H - 1)[3]).toBe(255);
  });

  it("the notch lifts the bar into the dome: black under the dome's edge, clear above it", () => {
    const notch = buildSourceMaterialNotch();
    const box = SOURCE_MATERIAL_NOTCH_BOX;
    const alpha = (x: number, y: number) => notch[((y - box.y) * box.width + (x - box.x)) * 4 + 3];
    for (const x of [690, 720, 750, 780, 810]) {
      const top = domeTopAt(x + 0.5);
      expect(alpha(x, Math.ceil(top) + 2), `x ${x} under the edge`).toBe(255);
      expect(alpha(x, Math.floor(top) - 2), `x ${x} above the edge`).toBe(0);
    }
    // Clear beside the dome, black on the bar's rows.
    expect(alpha(box.x, SOURCE_MATERIAL_BAR_TOP_PX - 1)).toBe(0);
    expect(alpha(box.x, SOURCE_MATERIAL_BAR_TOP_PX)).toBe(255);
    // The dome's top: 46 px above the bar at the centre.
    expect(SOURCE_MATERIAL_BAR_TOP_PX - domeTopAt(750)).toBeCloseTo(46.1, 1);
  });

  it("the triangle notch (TODO 4.36a) raises the bar into the trapezoid: black inside it, clear outside, symmetric about x 750", () => {
    const notch = buildSourceMaterialTriangleNotch();
    const box = SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX;
    expect(notch.length).toBe(box.width * box.height * 4);
    const alpha = (x: number, y: number) => notch[((y - box.y) * box.width + (x - box.x)) * 4 + 3];
    for (const y of [1905, 1915, 1930, 1945]) {
      const hw = sourceMaterialTriangleHalfWidthAt(y + 0.5);
      expect(alpha(Math.floor(750 - hw) + 2, y), `left inside ${y}`).toBe(255);
      expect(alpha(Math.floor(750 - hw) - 2, y), `left outside ${y}`).toBe(0);
      expect(alpha(Math.ceil(750 + hw) - 3, y), `right inside ${y}`).toBe(255);
      expect(alpha(Math.ceil(750 + hw) + 1, y), `right outside ${y}`).toBe(0);
    }
    // Mirror about x 750 (the columns 749 and 750 straddle it).
    for (let j = 0; j < box.height; j++) for (let i = 0; i < box.width; i++) expect(alpha(box.x + i, box.y + j)).toBe(alpha(box.x + box.width - 1 - i, box.y + j));
    // Clear above its top, the bar's black from its first row; every pixel black or clear in colour.
    expect(alpha(750, Math.floor(SOURCE_MATERIAL_TRIANGLE_TOP_PX) - 1)).toBe(0);
    for (let i = 0; i < box.width; i++) expect(alpha(box.x + i, SOURCE_MATERIAL_BAR_TOP_PX)).toBe(255);
    for (let o = 0; o < notch.length; o += 4) if (notch[o + 3]) expect([notch[o], notch[o + 1], notch[o + 2]]).toEqual([...SOURCE_MATERIAL_BAR_RGB]);
  });
});

describe("its provenance and the manifest", () => {
  it("records the drawing as PipGlyph's own, from no source file", () => {
    for (const folder of ["sourcematerial", "sourcematerialholostamp", "sourcematerialtriangleholostamp"]) {
      expect(SOURCES[folder]?.source, folder).toBe("pipglyph");
      expect(SOURCES[folder]?.converter, folder).toBe("scripts/build-source-material-frames.mjs");
      expect(SOURCES[folder]?.sourceFiles, folder).toEqual([]);
    }
  });

  it("lists every key's master and WebP, and the one notch piece — and the one triangle piece (TODO 4.36a)", () => {
    for (const key of SOURCE_MATERIAL_KEYS) {
      for (const ext of ["png", "webp"]) expect(MANIFEST[`sourcematerial/${key}.${ext}`], `${key}.${ext}`).toMatchObject({ width: W, height: H });
    }
    expect(MANIFEST["sourcematerialholostamp/c.png"]).toMatchObject({ width: SOURCE_MATERIAL_NOTCH_BOX.width, height: SOURCE_MATERIAL_NOTCH_BOX.height });
    expect(Object.keys(MANIFEST).filter((k) => k.startsWith("sourcematerialholostamp/"))).toEqual(["sourcematerialholostamp/c.png", "sourcematerialholostamp/c.webp"]);
    expect(MANIFEST["sourcematerialtriangleholostamp/c.png"]).toMatchObject({
      width: SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX.width,
      height: SOURCE_MATERIAL_TRIANGLE_NOTCH_BOX.height,
    });
    expect(Object.keys(MANIFEST).filter((k) => k.startsWith("sourcematerialtriangleholostamp/"))).toEqual([
      "sourcematerialtriangleholostamp/c.png",
      "sourcematerialtriangleholostamp/c.webp",
    ]);
  });
});

const masters = SOURCE_MATERIAL_KEYS.map((k) => [k, published(`sourcematerial/${k}.png`)] as const);
const notchFile = published("sourcematerialholostamp/c.png");
const triangleFile = published("sourcematerialtriangleholostamp/c.png");
describe.skipIf(masters.some(([, b]) => !b) || !notchFile || !triangleFile)("the published objects", () => {
  it("every key's master is the recipe's drawing, pixel for pixel", async () => {
    const want = buildSourceMaterialMaster();
    for (const [key, bytes] of masters) expect((await rgba(bytes!)).equals(want), key).toBe(true);
  });

  it("the notch is the recipe's dome, pixel for pixel", async () => {
    expect((await rgba(notchFile!)).equals(buildSourceMaterialNotch())).toBe(true);
  });

  it("the triangle notch is the recipe's trapezoid, pixel for pixel", async () => {
    expect((await rgba(triangleFile!)).equals(buildSourceMaterialTriangleNotch())).toBe(true);
  });
});
