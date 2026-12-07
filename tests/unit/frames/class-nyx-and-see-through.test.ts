import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CLASS_NYX, composeClassNyx, sourceWeight, tokenNyxFile } from "@/scripts/lib/class-nyx.mjs";
import { REGIONS, SEE_THROUGH, applySeeThrough, fitSeeThrough, regionGeometry, seeThroughError } from "@/scripts/lib/case-see-through.mjs";
import { CC_TEMPLATES } from "@/scripts/lib/cc-frames.mjs";
import { CLASS_HOLO_STAMP, artLayersFor, getFrameProfile } from "@/lib/cards/template-layout";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { CLASS_SAMPLE_TEMPLATES } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 3 (owner decisions 11a and 12a, answers of 2026-12-06):
//   • the TEXTURED Class and Case — `classnyx`, `casenyx`: the plain masters
//     with the frame field the printed starfield (scripts/lib/class-nyx.mjs);
//   • the SEE-THROUGH Case — `case/c`: the transform that turns m15/w into
//     m15/c, laid on class/w (scripts/lib/case-see-through.mjs), ONE picture
//     under the whole frame.
// The published masters are read where they are on disk (FRAMES_BUILD_DIR,
// else .frames-build; CI fetches them).
// ---------------------------------------------------------------------------

type Entry = { sha256: string };
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const SOURCES = sourcesJson as Record<string, { source: string; converter: string; sourceFiles: string[]; colors: Record<string, unknown>; excluded?: Record<string, string> }>;
function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
const raw = async (bytes: Buffer) => sharp(bytes).ensureAlpha().raw().toBuffer();
const KEYS = ["w", "u", "b", "r", "g", "m", "c"];

describe("the textured Class and Case — profiles", () => {
  it("are the Class / Case body with the stamp notch and the collector line, no pairs and no crown", () => {
    for (const [template, plain] of [["classnyx", "class"], ["casenyx", "case"]] as const) {
      const p = getFrameProfile(template);
      const base = getFrameProfile(plain);
      expect(p.classText, template).toEqual(base.classText);
      expect(p.artSlot, template).toEqual(base.artSlot);
      expect(p.rules, template).toEqual(base.rules);
      expect(p.title, template).toEqual(base.title);
      expect(p.type, template).toEqual(base.type);
      expect(p.overlays, template).toEqual([CLASS_HOLO_STAMP]);
      expect(p.collector, template).toEqual(base.collector);
      expect(p.twoColorMasters ?? [], template).toEqual([]);
      expect(frameAnatomyOf(template).crown, template).toBe(false);
      expect(p.underFrameArt, template).toBeUndefined();
    }
  });

  it("the reference registry's Class / Case samples name exactly the profiles with a text column, each its sections", () => {
    const fromProfiles = Object.fromEntries(FRAME_TEMPLATE_VALUES.filter((t) => getFrameProfile(t).classText).map((t) => [t, getFrameProfile(t).classText!.sections]));
    expect(CLASS_SAMPLE_TEMPLATES).toEqual(fromProfiles);
  });

  it("publishes every key of both looks, the Case's the Class's bytes", () => {
    for (const k of KEYS) {
      for (const ext of ["png", "webp"]) {
        expect(MANIFEST[`classnyx/${k}.${ext}`], `classnyx/${k}.${ext}`).toBeDefined();
        expect(MANIFEST[`casenyx/${k}.${ext}`]?.sha256, `casenyx/${k}.${ext}`).toBe(MANIFEST[`classnyx/${k}.${ext}`]?.sha256);
      }
    }
  });

  it("records its provenance: PipGlyph's composite over the published masters and Card Conjurer's token Nyx", () => {
    for (const folder of ["classnyx", "casenyx"]) {
      const p = SOURCES[folder]!;
      expect(p.source).toBe("pipglyph");
      expect(p.converter).toBe("scripts/build-class-nyx-frames.mjs");
      expect(Object.keys(p.colors).sort()).toEqual([...KEYS].sort());
      for (const k of KEYS) {
        expect(p.sourceFiles).toContain(`class/${k}.png`);
        expect(p.sourceFiles).toContain(`m15nyx/${k}.png`);
        expect(p.sourceFiles).toContain(`cc:${tokenNyxFile(k)}`);
      }
    }
  });
});

describe("the textured composite (pure)", () => {
  const W = 40;
  const H = 30;
  const plane = (fn: (x: number, y: number) => number) => {
    const p = new Float32Array(W * H);
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) p[y * W + x] = fn(x, y);
    return p;
  };
  const solid = (r: number, g: number, b: number) => {
    const buf = Buffer.alloc(W * H * 4);
    for (let i = 0; i < W * H; i += 1) buf.set([r, g, b, 255], i * 4);
    return buf;
  };
  // (A smaller conflict and feather for a 40 × 30 test plane.)
  const stamp = { ...CLASS_NYX, conflictPx: 2, featherPx: 1, mirrorLeftOfPx: 0, footShadow: { from: 1000, gains: [0.5], darkBelow: 180 } } as unknown as typeof CLASS_NYX;

  it("weighs a source 1 on its own frame field clear of a conflict, 0 off it", () => {
    const classFrame = plane((x) => (x < 20 ? 1 : 0));
    const source = plane((x) => (x < 10 ? 1 : 0));
    const w = sourceWeight(classFrame, source, W, H, stamp);
    expect(w[5 * W + 2]).toBe(1);
    expect(w[5 * W + 9]).toBeLessThan(1);
    expect(w[5 * W + 15]).toBe(0);
  });

  it("fills only the frame field, the token first, and leaves everything else the base's", () => {
    const classFrame = plane((x) => (x < 20 ? 1 : 0));
    const ones = plane(() => 1);
    const zeros = plane(() => 0);
    const { pixels, used } = composeClassNyx(
      { base: solid(10, 10, 10), token: solid(200, 0, 0), m15nyx: solid(0, 200, 0), saganyx: solid(0, 0, 200), classFrame, wToken: ones, wM15: zeros, shade: solid(255, 255, 255), width: W, height: H },
      stamp,
    );
    expect([...pixels.subarray((5 * W + 3) * 4, (5 * W + 3) * 4 + 3)]).toEqual([200, 0, 0]);
    expect([...pixels.subarray((5 * W + 30) * 4, (5 * W + 30) * 4 + 3)]).toEqual([10, 10, 10]);
    expect(used.token).toBe(20 * H);
    expect(used.saganyx).toBe(0);
  });

  it("lays the ring's shadow on the starfield only where the shading master draws its dark line", () => {
    const H2 = 4;
    const at = { ...stamp, footShadow: { from: 1, gains: [0.5], darkBelow: 180 } } as unknown as typeof CLASS_NYX;
    const full = new Float32Array(W * H2).fill(1);
    const shade = Buffer.alloc(W * H2 * 4, 255);
    for (let x = 0; x < 10; x += 1) shade.set([50, 50, 50, 255], (1 * W + x) * 4);
    const token = Buffer.alloc(W * H2 * 4);
    for (let i = 0; i < W * H2; i += 1) token.set([200, 100, 50, 255], i * 4);
    const { pixels } = composeClassNyx({ base: Buffer.alloc(W * H2 * 4), token, m15nyx: token, saganyx: token, classFrame: full, wToken: full, wM15: full, shade, width: W, height: H2 }, at);
    expect([...pixels.subarray((1 * W + 5) * 4, (1 * W + 5) * 4 + 4)]).toEqual([100, 50, 25, 255]);
    expect([...pixels.subarray((1 * W + 20) * 4, (1 * W + 20) * 4 + 3)]).toEqual([200, 100, 50]);
    expect([...pixels.subarray((2 * W + 5) * 4, (2 * W + 5) * 4 + 3)]).toEqual([200, 100, 50]);
  });
});

describe("the textured masters (published)", () => {
  it.skipIf(!published("classnyx/w.png") || !published("class/w.png"))("are class/w outside the frame field: the title bar, the text column and the border the same pixels", async () => {
    const nyx = await raw(published("classnyx/w.png")!);
    const plain = await raw(published("class/w.png")!);
    for (const [x, y] of [[750, 150], [1000, 1000], [750, 1850], [750, 2050], [400, 1000]]) {
      const o = (y! * 1500 + x!) * 4;
      expect([...nyx.subarray(o, o + 4)], `${x},${y}`).toEqual([...plain.subarray(o, o + 4)]);
    }
    // …and the frame field the starfield: the left margin no longer the
    // plain marble.
    let differ = 0;
    for (let y = 300; y < 1700; y += 10) {
      const o = (y * 1500 + 80) * 4;
      if (Math.abs(nyx[o]! - plain[o]!) + Math.abs(nyx[o + 1]! - plain[o + 1]!) + Math.abs(nyx[o + 2]! - plain[o + 2]!) > 30) differ += 1;
    }
    expect(differ).toBeGreaterThan(100);
  });
});

describe("the see-through Case", () => {
  it("is the Case's `c` only — the importer leaves it out, the Class keeps its artifact stand-in", () => {
    const caseRecipe = (CC_TEMPLATES as Record<string, { colors: Record<string, unknown>; excluded?: Record<string, string> }>).case!;
    expect(Object.keys(caseRecipe.colors)).not.toContain("c");
    expect(caseRecipe.excluded?.c).toMatch(/build-case-see-through\.mjs/);
    const classRecipe = (CC_TEMPLATES as Record<string, { colors: Record<string, unknown> }>).class!;
    expect(Object.keys(classRecipe.colors)).toContain("c");
    expect(SOURCES.caseseethrough?.converter).toBe("scripts/build-case-see-through.mjs");
    expect(SOURCES.case?.excluded?.c).toMatch(/caseseethrough/);
  });

  it("draws ONE picture under the whole frame on `c` (artSlot = the under-frame rect), the column elsewhere", () => {
    const p = getFrameProfile("case");
    expect(p.underFrameArt?.colors).toEqual(["c"]);
    expect(p.underFrameArt?.artSlot).toEqual(p.underFrameArt?.rect);
    const onC = artLayersFor(p, "c", true);
    expect(onC.slot).toEqual(p.underFrameArt!.rect);
    expect(onC.under).toBeNull();
    for (const k of ["w", "u", "b", "r", "g", "m"]) expect(artLayersFor(p, k, true)).toEqual({ slot: p.artSlot, under: null });
    // The art-window check looks for the window in the column (the one
    // picture's centre is the opaque divider at 750 px).
    const seed = p.artWindowSeed!;
    const [sx, sy] = [(seed.leftPct / 100) * 1500, (seed.topPct / 100) * 2100];
    expect(sx).toBeGreaterThan(115);
    expect(sx).toBeLessThan(747);
    expect(sy).toBeGreaterThan(237);
    expect(sy).toBeLessThan(1758);
    expect(getFrameProfile("class").underFrameArt).toBeUndefined();
    expect(artLayersFor(getFrameProfile("class"), "c", true)).toEqual({ slot: getFrameProfile("class").artSlot, under: null });
  });

  it("reads a transform back from a pair of masters and lays it on another (pure)", () => {
    const W = 24;
    const H = 24;
    const n = W * H;
    // One region holds every pixel: the "text".
    const masks: Record<string, Float32Array> = {};
    for (const r of REGIONS) if (r !== "lines") masks[r] = new Float32Array(n);
    masks.text!.fill(1);
    const geo = regionGeometry(masks as never, W, H);
    const from = Buffer.alloc(n * 4);
    const to = Buffer.alloc(n * 4);
    for (let i = 0; i < n; i += 1) {
      const v = i % 2 ? 200 : 100;
      from.set([v, v, v, 255], i * 4);
      to.set([v - 20, v - 20, v - 20, 180], i * 4);
    }
    const tables = fitSeeThrough(from, to, geo, W, H);
    const back = applySeeThrough(from, tables, geo, W, H);
    expect(seeThroughError(back, to, W, H).composite).toBeLessThan(0.5);
    // The window: a base pixel with no alpha stays clear.
    const onto = Buffer.from(from);
    onto[3] = 0;
    expect(applySeeThrough(onto, tables, geo, W, H)[3]).toBe(0);
  });

  it.skipIf(!published("case/c.png") || !published("class/w.png"))("is see-through where print is: the column clear, the veil, the box, the bars, the border opaque", async () => {
    const c = await raw(published("case/c.png")!);
    const w = await raw(published("class/w.png")!);
    const alpha = (x: number, y: number) => c[(y * 1500 + x) * 4 + 3]!;
    // The art column: class/w's window, clear.
    expect(alpha(400, 1000)).toBe(0);
    expect(w[(1000 * 1500 + 400) * 4 + 3]).toBe(0);
    // The text column: m15/c's box (alpha 179–180).
    expect(alpha(1000, 1000)).toBeGreaterThanOrEqual(170);
    expect(alpha(1000, 1000)).toBeLessThanOrEqual(190);
    // The title and type bars: translucent.
    expect(alpha(750, 150)).toBeGreaterThan(180);
    expect(alpha(750, 150)).toBeLessThan(240);
    expect(alpha(750, 1830)).toBeGreaterThan(180);
    expect(alpha(750, 1830)).toBeLessThan(240);
    // The frame field: the veil.
    expect(alpha(75, 1000)).toBeLessThan(60);
    // The border: opaque black.
    expect([...c.subarray((2050 * 1500 + 750) * 4, (2050 * 1500 + 750) * 4 + 4)]).toEqual([0, 0, 0, 255]);
    // The bound the build held the transform to.
    expect(SEE_THROUGH.fit.composite).toBeLessThanOrEqual(1.5);
  });
});
