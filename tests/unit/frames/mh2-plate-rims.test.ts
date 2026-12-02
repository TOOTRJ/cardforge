import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CC_COMMIT, CC_TEMPLATES, MH2, MH2_PLATE_RIMS, MH2_PLATE_RIM_TRACE } from "../../../scripts/lib/cc-frames.mjs";
import { MARGIN, clearOutsideRimRgba8, insidePolygon, rimCoverage, simplifyPolygon, traceRimPolygon } from "../../../scripts/lib/plate-rim.mjs";
import { outlineBites, publishedSourceAlpha } from "../../../scripts/lib/plate-rim-check.mjs";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { PLATE_INK } from "@/lib/cards/plate-ink";

// ---------------------------------------------------------------------------
// TODO 4.67 (owner 2026-12-02): the MH2 sketch plates' paper cleared outside
// each plate's OWN rim. The outlines are data (MH2_PLATE_RIMS), traced on the
// pack's seven 'Power/Toughness' files by scripts/lib/plate-rim.mjs
// (scripts/trace-plate-rims.mjs prints them). Here: the data's shape and use
// everywhere. NO PIXEL OF THE OUTLINE LOSES ALPHA is judged by
// scripts/lib/plate-rim-check.mjs outlineBites, which reads pixels only and
// never calls the tracer: on the PUBLISHED plates wherever the frames are
// fetched (FRAMES_BUILD_DIR — the unit job's .frames-cache — else
// .frames-build, each file at the manifest's sha256), and on the pack's files
// cleared by the recorded outlines where this machine has the importer's
// source cache (~/.cache/pipglyph-cc/<commit>, CC_CACHE), where the outlines
// are also re-traced (recorded == traced) and each built plate held to the
// source's colour with alpha × the outline's coverage, byte for byte.
// ---------------------------------------------------------------------------

const W = 306;
const H = 151;
const LETTERS = ["w", "u", "b", "r", "g", "m", "a"] as const;
const cacheDir = process.env.CC_CACHE ?? path.join(os.homedir(), ".cache", "pipglyph-cc", CC_COMMIT);
const sourceOf = (letter: string) => path.join(cacheDir, `${MH2}/${letter}pt.png`);
const haveSource = LETTERS.every((l) => fs.existsSync(sourceOf(l)));
const raw = async (file: string) => new Uint8Array((await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data);
type Poly = readonly (readonly [number, number])[];
const rims = MH2_PLATE_RIMS as Record<string, Poly>;

describe("the MH2 sketch plates' own rims (data)", () => {
  it("one outline per plate of the pack, inside its 306 × 151 image; each template's keys draw their plate's", () => {
    expect(Object.keys(rims).sort()).toEqual([...LETTERS].sort());
    for (const letter of LETTERS) {
      expect(rims[letter]!.length, letter).toBeGreaterThan(20);
      for (const [x, y] of rims[letter]!) {
        expect(x >= 0 && x <= W && y >= 0 && y <= H, `${letter} ${x},${y}`).toBe(true);
      }
    }
    const spell = CC_TEMPLATES.mh2sketch.plateRims as Record<string, Poly>;
    const artifact = CC_TEMPLATES.mh2sketchartifact.plateRims as Record<string, Poly>;
    for (const k of ["w", "u", "b", "r", "g", "m"]) expect(spell[k], k).toBe(rims[k]);
    expect(spell.c).toBe(rims.a);
    for (const k of ["w", "u", "b", "r", "g", "c", "m"]) expect(artifact[k], k).toBe(rims.a);
  });

  it("every outline holds its plate's face and the digits' box whole, and clears the patch's corners", () => {
    // The pack's text bounds (0.796 / 0.9029 × 0.1367 / 0.0372 of the card)
    // in plate px.
    const face = { x0: 0.796 * 1500 - 1122, y0: 0.9029 * 2100 - 1847.2, x1: (0.796 + 0.1367) * 1500 - 1122, y1: (0.9029 + 0.0372) * 2100 - 1847.2 };
    for (const letter of LETTERS) {
      const cov = rimCoverage(W, H, rims[letter]!);
      const at = (x: number, y: number) => cov[Math.floor(y) * W + Math.floor(x)];
      for (let y = Math.floor(face.y0); y <= face.y1; y += 1) for (let x = Math.floor(face.x0); x <= face.x1; x += 1) expect(at(x, y), `${letter} ${x},${y}`).toBe(1);
      for (const [x, y] of [[2, 2], [20, 60], [150, 3], [303, 4], [3, 148], [303, 148]]) expect(at(x!, y!), `${letter} ${x},${y}`).toBe(0);
    }
  });

  it("the keep-out is the rims' union: PLATE_INK's left and top sit within a pixel of the outlines' own, MARGIN out", () => {
    const minX = Math.min(...LETTERS.map((l) => Math.min(...rims[l]!.map(([x]) => x))));
    const minY = Math.min(...LETTERS.map((l) => Math.min(...rims[l]!.map(([, y]) => y))));
    const ink = PLATE_INK["/frames/mh2sketch/pt/{color}.png"]!;
    // (measure-plate-ink.mjs rounds the table outward to 1e-4.)
    expect(ink.left * W).toBeGreaterThanOrEqual(Math.floor(minX - MARGIN) - 0.05);
    expect(ink.left * W).toBeLessThanOrEqual(minX + 1e-6);
    expect(ink.top * H).toBeGreaterThanOrEqual(Math.floor(minY - MARGIN) - 0.05);
    expect(ink.top * H).toBeLessThanOrEqual(minY + 1e-6);
    // Clear of the old whole-patch keep-out (0 / 0): ≥ 35 px in (the black
    // plate's outline, where a stroke runs into it at rows 44–46), ≥ 4 down
    // (the gold plate's top-right, where its outline meets the patch's black).
    expect(ink.left * W).toBeGreaterThanOrEqual(34.9);
    expect(ink.top * H).toBeGreaterThanOrEqual(3.9);
  });

  it("clearOutsideRimRgba8: alpha × the coverage within MARGIN px, colour untouched", () => {
    const data = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 64; i += 1) data.set([10, 20, 30, 200], i * 4);
    clearOutsideRimRgba8(data, 8, 8, [[3, 3], [5, 3], [5, 5], [3, 5]]);
    const a = (x: number, y: number) => data[(y * 8 + x) * 4 + 3];
    // Inside and the MARGIN (1 px) round it kept whole; beyond it cleared.
    expect([a(3, 3), a(4, 4), a(2, 4), a(4, 2), a(5, 3)]).toEqual([200, 200, 200, 200, 200]);
    expect([a(0, 0), a(6, 4), a(7, 4), a(4, 7)]).toEqual([0, 0, 0, 0]);
    // A corner of the margin is anti-aliased.
    expect(a(2, 2)).toBeGreaterThan(0);
    expect(a(2, 2)).toBeLessThan(200);
    expect(Array.from(data.slice(0, 3))).toEqual([10, 20, 30]);
    expect(() => clearOutsideRimRgba8(new Uint8Array(3), 1, 1, [[0, 0], [1, 0], [1, 1]])).toThrow(/RGBA/);
  });
});

describe("outlineBites (scripts/lib/plate-rim-check.mjs): a cut into an outline, read from pixels alone", () => {
  // 306 × 151 of paper (luma 240) with a plate from column 120 / row 60 on:
  // its outline 3 px of black (luma 20) on the left and the top, its face
  // luma 150 inside — opaque everywhere, as the pack's five opaque plates.
  const plate = () => {
    const d = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const inPlate = x >= 120 && y >= 60;
        const outline = inPlate && (x < 123 || y < 63);
        const v = !inPlate ? 240 : outline ? 20 : 150;
        d.set([v, v, v, 255], (y * W + x) * 4);
      }
    }
    return d;
  };
  const opaque = () => 255;
  const box = (x0: number, y0: number): [number, number][] => [[x0, y0], [W, y0], [W, H], [x0, H]];
  const scan = { rows: [70, 140] as [number, number], cols: [130, 290] as [number, number], fromX: 200, fromY: 100 };

  it("an outline kept whole (the cut 1 px past it, in the paper) is no bite", () => {
    expect(outlineBites(clearOutsideRimRgba8(plate(), W, H, box(120, 60)), W, H, opaque, scan)).toEqual([]);
  });

  it("an outline cut 3 px in (the margin keeping its inner pixel) is a bite on every row and column of it — the left side and the top alike", () => {
    const bites = outlineBites(clearOutsideRimRgba8(plate(), W, H, box(123, 63)), W, H, opaque, scan);
    expect(bites.filter((b) => b.startsWith("row "))).toHaveLength(71);
    expect(bites.filter((b) => b.startsWith("column "))).toHaveLength(161);
    // …and so read back from the published file alone.
    const out = clearOutsideRimRgba8(plate(), W, H, box(123, 63));
    const readBack = publishedSourceAlpha(out, W, rimCoverage(W, H, box(123, 63)), { opaqueSource: true });
    expect(outlineBites(out, W, H, readBack, scan)).toEqual(bites);
  });

  it("a cut that leaves the outline whole and takes a stroke standing apart from it (paper between) is no bite", () => {
    const d = plate();
    for (let y = 70; y <= 140; y += 1) for (const x of [112, 113]) d.set([20, 20, 20, 255], (y * W + x) * 4);
    expect(outlineBites(clearOutsideRimRgba8(d, W, H, box(120, 60)), W, H, opaque, scan)).toEqual([]);
  });

  it("the gold and silver plates (clear on the paper): a cut into the outline through the margin's soft edge, read back from the file, is a bite", () => {
    // Read back, such a plate's source alpha is known only where coverage is
    // left (alpha ÷ coverage): a cut shows where the margin left an opaque
    // outline pixel less than half drawn — here, slanted edges off the pixel
    // grid, inside the plate's own ink box (a fringe past it is cleared).
    const d = plate();
    for (let i = 0; i < W * H; i += 1) if (d[i * 4] === 240) d[i * 4 + 3] = 0;
    const lenient = { ...scan, minLost: 1, lostBelow: 128 };
    const cut: [number, number][] = [[122.8, 62.8], [W, 61.9], [W, H], [121.9, H]];
    const out = clearOutsideRimRgba8(new Uint8Array(d), W, H, cut);
    const bites = outlineBites(out, W, H, publishedSourceAlpha(out, W, rimCoverage(W, H, cut), { opaqueSource: false }), lenient);
    expect(bites.filter((b) => b.startsWith("row ")).length).toBeGreaterThan(5);
    expect(bites.filter((b) => b.startsWith("column ")).length).toBeGreaterThan(20);
    const kept = box(120, 60);
    const whole = clearOutsideRimRgba8(new Uint8Array(d), W, H, kept);
    expect(outlineBites(whole, W, H, publishedSourceAlpha(whole, W, rimCoverage(W, H, kept), { opaqueSource: false }), lenient)).toEqual([]);
  });
});

const manifest = manifestJson as { files: Record<string, { sha256: string }> };
const buildDir = process.env.FRAMES_BUILD_DIR ?? path.join(process.cwd(), ".frames-build");
const built = (key: string, template = "mh2sketch") => {
  const rel = `${template}/pt/${key}.png`;
  const file = path.join(buildDir, rel);
  if (!fs.existsSync(file) || !manifest.files[rel]) return null;
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex") === manifest.files[rel]!.sha256 ? file : null;
};
const KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
const TEMPLATES = [
  ["mh2sketch", (k: string) => (k === "c" ? "a" : k)],
  ["mh2sketchartifact", () => "a"],
] as const;
const builtAll = KEYS.every((k) => built(k) && built(k, "mh2sketchartifact"));

describe.skipIf(!builtAll)("the PUBLISHED MH2 sketch plates (FRAMES_BUILD_DIR, at the manifest's sha256)", () => {
  it("no pixel of a plate's outline lost alpha (outlineBites, the source alpha read back from the file and its recorded outline)", async () => {
    for (const [template, letterOf] of TEMPLATES) {
      for (const key of KEYS) {
        const letter = letterOf(key);
        const out = await raw(built(key, template)!);
        const opaqueSource = letter !== "m" && letter !== "a";
        const srcAlpha = publishedSourceAlpha(out, W, rimCoverage(W, H, rims[letter]!), { opaqueSource });
        expect(outlineBites(out, W, H, srcAlpha, opaqueSource ? {} : { minLost: 1, lostBelow: 128 }), `${template}/pt/${key}`).toEqual([]);
      }
    }
  });

  it("nothing drawn lies outside the plate's keep-out (PLATE_INK): no faint fringe past it", async () => {
    for (const [template] of TEMPLATES) {
      const ink = PLATE_INK[`/frames/${template}/pt/{color}.png`]!;
      for (const key of KEYS) {
        const out = await raw(built(key, template)!);
        const outside: string[] = [];
        for (let y = 0; y < H; y += 1) {
          for (let x = 0; x < W; x += 1) {
            if (out[(y * W + x) * 4 + 3] === 0) continue;
            if (x + 1 <= ink.left * W || x >= ink.right * W || y + 1 <= ink.top * H || y >= ink.bottom * H) outside.push(`${x},${y}`);
          }
        }
        expect(outside, `${template}/pt/${key}`).toEqual([]);
      }
    }
  });
});

describe.skipIf(!haveSource)("the MH2 sketch plates' rims, held to the pack's files (the importer's source cache)", () => {
  it("each recorded outline is its plate traced (scripts/trace-plate-rims.mjs --check)", async () => {
    for (const letter of LETTERS) {
      const data = await raw(sourceOf(letter));
      const p = (MH2_PLATE_RIM_TRACE as Record<string, unknown>)[letter];
      const traced = simplifyPolygon(traceRimPolygon(data, W, H, p).polygon);
      expect(JSON.stringify(traced), letter).toBe(JSON.stringify(rims[letter]));
    }
  });

  it("no pixel of an outline loses alpha — each pack file cleared by its recorded outline, judged by outlineBites against the source's own alpha", async () => {
    for (const letter of LETTERS) {
      const src = await raw(sourceOf(letter));
      const out = clearOutsideRimRgba8(new Uint8Array(src), W, H, rims[letter]!);
      expect(outlineBites(out, W, H, (x, y) => src[(y * W + x) * 4 + 3]!), letter).toEqual([]);
    }
  });

  it("the tracer's own reading: every pixel inside its staircase (and the black side's) is kept whole, on all seven plates", async () => {
    for (const letter of LETTERS) {
      const data = await raw(sourceOf(letter));
      const p = (MH2_PLATE_RIM_TRACE as Record<string, unknown>)[letter];
      const { polygon: staircase, black } = traceRimPolygon(data, W, H, p);
      const cov = rimCoverage(W, H, rims[letter]!);
      const lost: string[] = [];
      let rim = 0;
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          if (!insidePolygon(staircase, x + 0.5, y + 0.5)) continue;
          rim += 1;
          if (cov[y * W + x]! < 1) lost.push(`${x},${y}`);
        }
      }
      expect(lost, letter).toEqual([]);
      expect(rim, letter).toBeGreaterThan(30_000);
      // The black side, on its own terms: below the box foot (row 104 on)
      // every pixel the black flood doesn't reach, between the black on
      // either side, is the plate's — none of them loses alpha either.
      for (let y = 104; y < H; y += 1) {
        let x0 = 0;
        while (x0 < W && (black[y * W + x0] || data[(y * W + x0) * 4 + 3]! < 128)) x0 += 1;
        let x1 = W - 1;
        while (x1 >= 0 && (black[y * W + x1] || data[(y * W + x1) * 4 + 3]! < 128)) x1 -= 1;
        for (let x = x0; x <= x1; x += 1) expect(cov[y * W + x], `${letter} black side ${x},${y}`).toBe(1);
      }
    }
  });

  it("the independent check's bevel pixels are whole again (w's white bevel, the gold plate's)", () => {
    const keep = (letter: string, x: number, y: number) => rimCoverage(W, H, rims[letter]!)[y * W + x];
    for (const [x, y] of [[54, 118], [55, 121], [56, 124], [58, 128]] as const) expect(keep("w", x, y), `w ${x},${y}`).toBe(1);
    expect(keep("m", 56, 125)).toBe(1);
  });

  it.skipIf(!builtAll)("each published plate is its source's colour with alpha × its own outline's coverage (the local build, at the manifest's sha256)", async () => {
    for (const [template, keyOf] of TEMPLATES) {
      for (const key of KEYS) {
        const letter = keyOf(key);
        const src = await raw(sourceOf(letter));
        const out = await raw(built(key, template)!);
        const expected = clearOutsideRimRgba8(new Uint8Array(src), W, H, rims[letter]!);
        expect(Buffer.from(out).equals(Buffer.from(expected)), `${template}/pt/${key}`).toBe(true);
      }
    }
  });
});
