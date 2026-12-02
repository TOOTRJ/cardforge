import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CC_COMMIT, CC_TEMPLATES, MH2, MH2_GOLD_DOUBLE_RULE, MH2_GOLD_TOP_RIGHT_RUN, MH2_PLATE_RIMS, MH2_PLATE_RIM_TRACE } from "../../../scripts/lib/cc-frames.mjs";
import { MARGIN, clearOutsideRimRgba8, insidePolygon, rimCoverage, simplifyPolygon, traceRimPolygon } from "../../../scripts/lib/plate-rim.mjs";
import { edgeCuts, keptEdges, outlineBites, publishedSourceAlpha } from "../../../scripts/lib/plate-rim-check.mjs";
import edgesJson from "./fixtures/mh2-plate-kept-edges.json";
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
type Region = { readonly x: readonly number[]; readonly y: readonly number[]; readonly reason: string };
const rims = MH2_PLATE_RIMS as Record<string, Poly>;
/** A plate's allow-list for outlineBites: its trace input's regions cut over
 *  the frame's dark (the gold plate's top-right run), none elsewhere. */
const allowOf = (letter: string): Region[] => {
  const p = (MH2_PLATE_RIM_TRACE as Record<string, { overFrameDark?: readonly Region[]; top: { from: number; to: number; clip?: { row: number; reason: string } } }>)[letter]!;
  const clip = p.top.clip ? [{ x: [p.top.from, p.top.to + 1], y: [0, p.top.clip.row - 1], reason: p.top.clip.reason }] : [];
  return [...(p.overFrameDark ?? []), ...clip];
};
const ALLOWED = `allowed: ${MH2_GOLD_TOP_RIGHT_RUN.reason}; ${MH2_GOLD_DOUBLE_RULE.reason}`;
const edgeRecord = (edgesJson as { edges: Record<string, Record<string, (number | null)[]>> }).edges;
const inRegion = (r: Region, x: number, y: number) => x >= r.x[0]! && x <= r.x[1]! && y >= r.y[0]! && y <= r.y[1]!;

// Whole-plate pixel loops (seven 306 × 151 plates, coverage sampled 4 × 4):
// seconds each on a busy runner.
const SLOW = { timeout: 60_000 };

describe("the MH2 sketch plates' own rims (data)", SLOW, () => {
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

  it("the keep-out is the rims' union: PLATE_INK's left and top sit within a pixel of the outlines' own", () => {
    const minX = Math.min(...LETTERS.map((l) => Math.min(...rims[l]!.map(([x]) => x))));
    const minY = Math.min(...LETTERS.map((l) => Math.min(...rims[l]!.map(([, y]) => y))));
    const ink = PLATE_INK["/frames/mh2sketch/pt/{color}.png"]!;
    // (measure-plate-ink.mjs rounds the table outward to 1e-4; the ink box is
    // the half-opaque pixels INSIDE the outline, so it starts on the
    // outline's own first pixel or, where that one is the anti-aliasing, the
    // next.)
    expect(ink.left * W).toBeGreaterThanOrEqual(minX - 0.05);
    expect(ink.left * W).toBeLessThanOrEqual(minX + MARGIN + 1e-6);
    expect(ink.top * H).toBeGreaterThanOrEqual(minY - 0.05);
    expect(ink.top * H).toBeLessThanOrEqual(minY + MARGIN + 1e-6);
    // Clear of the old whole-patch keep-out (0 / 0): ≥ 36 px in (the black
    // plate's outline, where a stroke runs into it at rows 44–46), ≥ 7 down
    // (the gold plate's posts — the top a long text keeps 52 px under).
    expect(ink.left * W).toBeGreaterThanOrEqual(35.9);
    expect(ink.top * H).toBeGreaterThanOrEqual(6.9);
  });

  it("clearOutsideRimRgba8: alpha × the coverage within MARGIN px, inside the rim's own ink box and nothing past it; colour untouched", () => {
    const S = 12;
    const data = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i += 1) data.set([10, 20, 30, 200], i * 4);
    // A 9 × 9 rim with a notch cut into its left side (x 1–5, y 3.5–7.5).
    clearOutsideRimRgba8(data, S, S, [[1, 1], [10, 1], [10, 10], [1, 10], [1, 7.5], [5, 7.5], [5, 3.5], [1, 3.5]]);
    const a = (x: number, y: number) => data[(y * S + x) * 4 + 3];
    // Inside kept whole, and the MARGIN (1 px) by the notch's edges.
    expect([a(1, 1), a(9, 9), a(5, 5), a(4, 5)]).toEqual([200, 200, 200, 200]);
    // Anti-aliased where the margin covers part of a pixel; beyond it cleared.
    expect(a(2, 4)).toBeGreaterThan(0);
    expect(a(2, 4)).toBeLessThan(200);
    expect(a(2, 5)).toBe(0);
    // Past the rim's own ink box (x 1–9, y 1–9) the margin keeps nothing.
    expect([a(0, 5), a(10, 5), a(5, 0), a(5, 10), a(0, 0), a(11, 11)]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(Array.from(data.slice(0, 3))).toEqual([10, 20, 30]);
    expect(() => clearOutsideRimRgba8(new Uint8Array(3), 1, 1, [[0, 0], [1, 0], [1, 1]])).toThrow(/RGBA/);
  });

  it("the trace's own words are data with their reasons: the gold plate's top-right run cut over the frame's dark (owner 2026-12-02, option 2), its double rule clipped at row 7, b's soft top", () => {
    const trace = MH2_PLATE_RIM_TRACE as Record<string, { overFrameDark?: readonly Region[]; top: { clip?: unknown; soft?: boolean } }>;
    for (const letter of LETTERS) {
      if (letter !== "m") expect(trace[letter]!.overFrameDark, letter).toBeUndefined();
      if (letter !== "m") expect(trace[letter]!.top.clip, letter).toBeUndefined();
      expect(trace[letter]!.top.soft === true, letter).toBe(letter === "b");
    }
    expect(trace.m!.overFrameDark).toEqual([MH2_GOLD_TOP_RIGHT_RUN]);
    expect(MH2_GOLD_TOP_RIGHT_RUN.x).toEqual([280, 283]);
    expect(MH2_GOLD_TOP_RIGHT_RUN.y).toEqual([4, 12]);
    expect(MH2_GOLD_TOP_RIGHT_RUN.reason).toMatch(/pure black/);
    expect(trace.m!.top.clip).toBe(MH2_GOLD_DOUBLE_RULE);
    expect(MH2_GOLD_DOUBLE_RULE.row).toBe(7);
    expect(MH2_GOLD_DOUBLE_RULE.reason).toMatch(/double rule/);
    // The recorded gold outline: the top at row 7 along the rule (the upper
    // stroke between the posts kept), and at the region's foot over it.
    const cov = rimCoverage(W, H, rims.m!);
    for (const x of [100, 150, 212, 260]) {
      expect(cov[7 * W + x], `m ${x},7`).toBe(1);
      expect(cov[5 * W + x], `m ${x},5`).toBe(0);
    }
    for (let x = 281; x <= 283; x += 1) for (let y = 0; y <= 10; y += 1) expect(cov[y * W + x], `m ${x},${y}`).toBe(0);
  });
});

describe("outlineBites (scripts/lib/plate-rim-check.mjs): a cut into an outline, read from pixels alone", SLOW, () => {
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
    const cut: [number, number][] = [[123.8, 62.8], [W, 60.9], [W, H], [120.9, H]];
    const out = clearOutsideRimRgba8(new Uint8Array(d), W, H, cut);
    const bites = outlineBites(out, W, H, publishedSourceAlpha(out, W, rimCoverage(W, H, cut), { opaqueSource: false }), lenient);
    expect(bites.filter((b) => b.startsWith("row ")).length).toBeGreaterThan(5);
    expect(bites.filter((b) => b.startsWith("column ")).length).toBeGreaterThan(5);
    const kept = box(120, 60);
    const whole = clearOutsideRimRgba8(new Uint8Array(d), W, H, kept);
    expect(outlineBites(whole, W, H, publishedSourceAlpha(whole, W, rimCoverage(W, H, kept), { opaqueSource: false }), lenient)).toEqual([]);
  });

  it("an allowed region lets a bite go only when every pixel it lost lies inside it — never one reaching past it — and names its reason", () => {
    const out = clearOutsideRimRgba8(plate(), W, H, box(123, 63));
    const all = outlineBites(out, W, H, opaque, scan);
    // The region covers the top's cut on columns 200–210 (rows 60–61): those
    // eleven go, every other bite stays.
    const region = { x: [200, 210], y: [55, 62], reason: "test: over the frame's dark" };
    const left = outlineBites(out, W, H, opaque, { ...scan, allow: [region] });
    expect(all.length - left.length).toBe(11);
    expect(left.some((b) => /^column 20[0-9]:|^column 210:/.test(b))).toBe(false);
    // One pixel short of the cut's top row: nothing goes.
    expect(outlineBites(out, W, H, opaque, { ...scan, allow: [{ ...region, y: [61, 62] }] })).toEqual(all);
    expect(() => outlineBites(out, W, H, opaque, { ...scan, allow: [{ x: [0, 1], y: [0, 1], reason: "" }] })).toThrow(/reason/);
  });
});

describe("edgeCuts (scripts/lib/plate-rim-check.mjs): every line's kept edge held to its record — deep cuts, light rims, the black side", SLOW, () => {
  // A light plate (luma 230, outline and all — outlineBites never judges
  // it) from column 60 / row 30 to the patch's black at column 250.
  const plate = () => {
    const d = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const v = x >= 250 ? 0 : x >= 60 && y >= 30 ? 230 : 245;
        d.set([v, v, v, 255], (y * W + x) * 4);
      }
    }
    return d;
  };
  const cut = (x0: number, y0: number, x1 = 250): [number, number][] => [[x0, y0], [x1, y0], [x1, H], [x0, H]];
  const record = keptEdges(clearOutsideRimRgba8(plate(), W, H, cut(60, 30)), W, H);

  it("the plate as recorded has no cut; a light rim cut 3 px in, or a whole band (12 px), is one on every line of the side", () => {
    expect(edgeCuts(clearOutsideRimRgba8(plate(), W, H, cut(60, 30)), W, H, record)).toEqual([]);
    const three = edgeCuts(clearOutsideRimRgba8(plate(), W, H, cut(63, 30)), W, H, record);
    expect(three.filter((c) => c.startsWith("left "))).toHaveLength(101 - 30 + 1);
    const band = edgeCuts(clearOutsideRimRgba8(plate(), W, H, cut(72, 42)), W, H, record);
    expect(band.filter((c) => c.startsWith("left ")).length).toBeGreaterThan(50);
    expect(band.filter((c) => c.startsWith("top ")).length).toBeGreaterThan(100);
  });

  it("the paper side has PAPER_SIDE_SLACK (2 px) of slack; the black side none — a single column short of the black is a cut", () => {
    expect(edgeCuts(clearOutsideRimRgba8(plate(), W, H, cut(62, 30)), W, H, record).filter((c) => c.startsWith("left "))).toEqual([]);
    expect(edgeCuts(clearOutsideRimRgba8(plate(), W, H, cut(60, 32)), W, H, record).filter((c) => c.startsWith("top "))).toEqual([]);
    const notch = clearOutsideRimRgba8(plate(), W, H, cut(60, 30));
    for (let y = 50; y <= 53; y += 1) notch[(y * W + 249) * 4 + 3] = 0;
    expect(edgeCuts(notch, W, H, record)).toEqual(["right 50: kept to 248, recorded to 249 (1 px in)", "right 51: kept to 248, recorded to 249 (1 px in)", "right 52: kept to 248, recorded to 249 (1 px in)", "right 53: kept to 248, recorded to 249 (1 px in)"]);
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
// The masters that draw the gold plate: m and the ten gold-split pairs
// (plateKeyFor: a split pair's plate is m; the hybrid dress draws the
// silver c).
const GOLD_PLATE_MASTERS = ["m", "wu", "ub", "br", "rg", "gw", "wb", "ur", "bg", "rw", "gu"] as const;
const masterFile = (key: string) => {
  const rel = `mh2sketch/${key}.png`;
  const file = path.join(buildDir, rel);
  if (!fs.existsSync(file) || !manifest.files[rel]) return null;
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex") === manifest.files[rel]!.sha256 ? file : null;
};
const mastersBuilt = builtAll && GOLD_PLATE_MASTERS.every((k) => masterFile(k));
/** A plate over a master in region `r`, as both renderers draw it (its box
 *  at 1122 / 1847 px): the master's luma and how far the plate moves each
 *  pixel (the largest channel difference). */
const underRegion = async (master: string, plate: Uint8Array, r: Region) => {
  const { data, info } = await sharp(masterFile(master)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px: { x: number; y: number; luma: number; diff: number }[] = [];
  for (let y = r.y[0]!; y <= r.y[1]!; y += 1) {
    for (let x = r.x[0]!; x <= r.x[1]!; x += 1) {
      const o = ((1847 + y) * info.width + 1122 + x) * 4;
      const s = (y * W + x) * 4;
      const a = plate[s + 3]! / 255;
      let diff = 0;
      for (let c = 0; c < 3; c += 1) diff = Math.max(diff, Math.abs(plate[s + c]! * a - data[o + c]! * a));
      px.push({ x, y, luma: 0.299 * data[o]! + 0.587 * data[o + 1]! + 0.114 * data[o + 2]!, diff });
    }
  }
  return px;
};

describe.skipIf(!builtAll)("the PUBLISHED MH2 sketch plates (FRAMES_BUILD_DIR, at the manifest's sha256)", SLOW, () => {
  it(`no pixel of a plate's outline lost alpha (outlineBites, the source alpha read back from the file and its recorded outline; ${ALLOWED})`, async () => {
    for (const [template, letterOf] of TEMPLATES) {
      for (const key of KEYS) {
        const letter = letterOf(key);
        const out = await raw(built(key, template)!);
        const opaqueSource = letter !== "m" && letter !== "a";
        const srcAlpha = publishedSourceAlpha(out, W, rimCoverage(W, H, rims[letter]!), { opaqueSource });
        expect(outlineBites(out, W, H, srcAlpha, { ...(opaqueSource ? {} : { minLost: 1, lostBelow: 128 }), allow: allowOf(letter) }), `${template}/pt/${key}`).toEqual([]);
      }
    }
  });

  it("no line of any plate is kept short of its record (edgeCuts: deep cuts, light rims, the black side and its corners)", async () => {
    for (const [template, letterOf] of TEMPLATES) {
      for (const key of KEYS) {
        const out = await raw(built(key, template)!);
        expect(edgeCuts(out, W, H, edgeRecord[letterOf(key)]!), `${template}/pt/${key}`).toEqual([]);
      }
    }
  });

  it("…so the silver plate's corner notch (x 284, rows 15–18, cleared as 4b12b7ba2 did) is a cut on the black side", async () => {
    const out = await raw(built("c")!);
    for (let y = 15; y <= 18; y += 1) for (let x = 284; x < W; x += 1) out[(y * W + x) * 4 + 3] = 0;
    expect(edgeCuts(out, W, H, edgeRecord.a!).map((c) => c.split(":")[0])).toEqual(["right 15", "right 16", "right 17", "right 18"]);
  });

  it("the gold plate's double rule is kept whole from row 7 (the upper stroke between the posts), nothing above it; b's top keeps its blur", async () => {
    const m = await raw(built("m")!);
    const am = (x: number, y: number) => m[(y * W + x) * 4 + 3]!;
    for (let x = 209; x <= 216; x += 1) expect(am(x, 7), `m ${x},7`).toBe(255);
    for (let y = 0; y <= 6; y += 1) for (let x = 53; x <= 283; x += 1) expect(am(x, y), `m ${x},${y}`).toBe(0);
    const b = await raw(built("b")!);
    for (let x = 100; x <= 118; x += 1) for (const y of [18, 19]) expect(b[(y * W + x) * 4 + 3], `b ${x},${y}`).toBe(255);
    // …continuous: the slit the soft rule had left at x 244 is closed.
    for (let y = 11; y <= 16; y += 1) expect(b[(y * W + 244) * 4 + 3], `b 244,${y}`).toBe(255);
  });

  it("the corner carries the top LINE only: no pale row above it over the master's frame column (w row 17, u row 14)", async () => {
    const w = await raw(built("w")!);
    for (let x = 254; x <= 283; x += 1) expect(w[(17 * W + x) * 4 + 3], `w ${x},17`).toBe(0);
    const u = await raw(built("u")!);
    for (const x of [259, 260, 261, 270, 271, 272, 273]) expect(u[(14 * W + x) * 4 + 3], `u ${x},14`).toBe(0);
  });

  it("no 1 px slit: no pixel darker than paper cleared below half between two kept ones (the five opaque plates — every pixel there the pack drew; the gold and silver ones against their pack files below)", async () => {
    for (const [template, letterOf] of TEMPLATES) {
      for (const key of KEYS) {
        if (letterOf(key) === "m" || letterOf(key) === "a") continue;
        const out = await raw(built(key, template)!);
        const a = (x: number, y: number) => out[(y * W + x) * 4 + 3]!;
        const slits: string[] = [];
        for (let y = 1; y < H - 1; y += 1) {
          for (let x = 1; x < W - 1; x += 1) {
            const o = (y * W + x) * 4;
            if (a(x, y) >= 128 || 0.299 * out[o]! + 0.587 * out[o + 1]! + 0.114 * out[o + 2]! >= 200) continue;
            if ((a(x - 1, y) >= 128 && a(x + 1, y) >= 128) || (a(x, y - 1) >= 128 && a(x, y + 1) >= 128)) slits.push(`${x},${y}`);
          }
        }
        expect(slits, `${template}/pt/${key}`).toEqual([]);
      }
    }
  });

  it.skipIf(!mastersBuilt)(`the region cut over the frame's dark IS over it: every master that draws the gold plate is pure black there, and the published plate changes nothing on it (${MH2_GOLD_TOP_RIGHT_RUN.reason})`, async () => {
    const plate = await raw(built("m")!);
    for (const master of GOLD_PLATE_MASTERS) {
      const px = await underRegion(master, plate, MH2_GOLD_TOP_RIGHT_RUN);
      expect(px.filter((p) => p.luma > 0.5).map((p) => `${p.x},${p.y}`), `mh2sketch/${master} under the region`).toEqual([]);
      expect(Math.max(...px.map((p) => p.diff)), `mh2sketch/${master}: the published plate over it`).toBeLessThanOrEqual(4);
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

describe.skipIf(!haveSource)("the MH2 sketch plates' rims, held to the pack's files (the importer's source cache)", SLOW, () => {
  it("each recorded outline is its plate traced (scripts/trace-plate-rims.mjs --check)", async () => {
    for (const letter of LETTERS) {
      const data = await raw(sourceOf(letter));
      const p = (MH2_PLATE_RIM_TRACE as Record<string, unknown>)[letter];
      const traced = simplifyPolygon(traceRimPolygon(data, W, H, p).polygon);
      expect(JSON.stringify(traced), letter).toBe(JSON.stringify(rims[letter]));
    }
  });

  it(`no pixel of an outline loses alpha — each pack file cleared by its recorded outline, judged by outlineBites against the source's own alpha (${ALLOWED})`, async () => {
    for (const letter of LETTERS) {
      const src = await raw(sourceOf(letter));
      const out = clearOutsideRimRgba8(new Uint8Array(src), W, H, rims[letter]!);
      expect(outlineBites(out, W, H, (x, y) => src[(y * W + x) * 4 + 3]!, { allow: allowOf(letter) }), letter).toEqual([]);
    }
  });

  it("the allowance is used and hides nothing else: without it the gold plate's only bites lie in the region; every other plate has none", async () => {
    for (const letter of LETTERS) {
      const src = await raw(sourceOf(letter));
      const out = clearOutsideRimRgba8(new Uint8Array(src), W, H, rims[letter]!);
      const bites = outlineBites(out, W, H, (x, y) => src[(y * W + x) * 4 + 3]!);
      if (letter !== "m") {
        expect(bites, letter).toEqual([]);
        continue;
      }
      expect(bites.length).toBeGreaterThan(0);
      for (const b of bites) {
        const lost = [...b.matchAll(/\((\d+),(\d+)\) luma \d+ α (\d+)→(\d+)/g)].filter((m) => Number(m[4]) < Number(m[3]));
        expect(lost.length, b).toBeGreaterThan(0);
        for (const m of lost) expect(allowOf("m").some((r) => inRegion(r, Number(m[1]), Number(m[2]))), b).toBe(true);
      }
    }
  });

  it("with the allowance, the gold outline nudged 3 px into the rim anywhere else still fails — on the left, and on the top away from the region", async () => {
    const src = await raw(sourceOf("m"));
    const srcAlpha = (x: number, y: number) => src[(y * W + x) * 4 + 3]!;
    const nudged = (move: (p: readonly [number, number]) => [number, number]) => clearOutsideRimRgba8(new Uint8Array(src), W, H, rims.m!.map(move));
    const left = nudged(([x, y]) => [x < 80 && y >= 20 && y <= 100 ? x + 3 : x, y]);
    const top = nudged(([x, y]) => [x, x >= 53 && x <= 280 && y < 40 ? y + 3 : y]);
    expect(outlineBites(left, W, H, srcAlpha, { allow: allowOf("m") }).length).toBeGreaterThan(20);
    // The top: the double rule's upper stroke stands apart from the main line (clear between), so outlineBites never judges it — edgeCuts does.
    expect(edgeCuts(top, W, H, edgeRecord.m!).filter((c) => c.startsWith("top ")).length).toBeGreaterThan(20);
  });

  it("no 1 px slit on any plate: no pixel the pack drew (half opaque or more, darker than paper) cleared below half between two kept ones", async () => {
    for (const letter of LETTERS) {
      const src = await raw(sourceOf(letter));
      const out = clearOutsideRimRgba8(new Uint8Array(src), W, H, rims[letter]!);
      const a = (x: number, y: number) => out[(y * W + x) * 4 + 3]!;
      const slits: string[] = [];
      for (let y = 1; y < H - 1; y += 1) {
        for (let x = 1; x < W - 1; x += 1) {
          const o = (y * W + x) * 4;
          if (a(x, y) >= 128 || src[o + 3]! < 128 || 0.299 * src[o]! + 0.587 * src[o + 1]! + 0.114 * src[o + 2]! >= 200) continue;
          if ((a(x - 1, y) >= 128 && a(x + 1, y) >= 128) || (a(x, y - 1) >= 128 && a(x, y + 1) >= 128)) slits.push(`${x},${y}`);
        }
      }
      expect(slits, letter).toEqual([]);
    }
  });

  it("the kept-edge record is each pack file cleared by its recorded outline (node scripts/trace-plate-rims.mjs --edges)", async () => {
    for (const letter of LETTERS) {
      const out = clearOutsideRimRgba8(await raw(sourceOf(letter)), W, H, rims[letter]!);
      expect(keptEdges(out, W, H), letter).toEqual(edgeRecord[letter]);
    }
  });

  it("edgeCuts fails each deep cut the independent check found outlineBites blind to: the left guide moved in — gold +9, green +12, blue +9, red +12", async () => {
    for (const [letter, shift] of [["m", 9], ["g", 12], ["u", 9], ["r", 12]] as const) {
      const src = await raw(sourceOf(letter));
      const p = structuredClone((MH2_PLATE_RIM_TRACE as unknown as Record<string, { left: { guide: [number, number][] } }>)[letter]!);
      p.left.guide = p.left.guide.map(([y, x]) => [y, x + shift]);
      const out = clearOutsideRimRgba8(new Uint8Array(src), W, H, simplifyPolygon(traceRimPolygon(src, W, H, p).polygon));
      expect(edgeCuts(out, W, H, edgeRecord[letter]!).filter((c) => c.startsWith("left ")).length, `${letter} +${shift}`).toBeGreaterThan(50);
    }
  });

  it.skipIf(!mastersBuilt)("the pack's own run over every master that draws the gold plate: within 6 levels of the master but at its anti-aliased tip (280,5), within 28", async () => {
    const src = await raw(sourceOf("m"));
    for (const master of GOLD_PLATE_MASTERS) {
      const px = await underRegion(master, src, MH2_GOLD_TOP_RIGHT_RUN);
      expect(px.filter((p) => p.diff > 6).map((p) => `${p.x},${p.y}`), `mh2sketch/${master}`).toEqual(["280,5"]);
      expect(Math.max(...px.map((p) => p.diff)), `mh2sketch/${master}`).toBeLessThanOrEqual(28);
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
