import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BORDERLESS_LIGHT_PRINT_TONES,
  BORDERLESS_LIGHT_PT_FILE,
  BORDERLESS_LIGHT_SOURCE_TONES,
  BORDERLESS_LIGHT_STRUCTURE,
  CC_COMMIT,
  CC_TEMPLATES,
  borderlessLightLayers,
  borderlessLightPinline,
  checkSourceTone,
  sourceToneAlphaScale,
  sourceTonesOf,
  toneSourceRegions,
} from "../../../scripts/lib/cc-frames.mjs";
import { BORDERLESS_STAMP_FOLDERS } from "../../../scripts/lib/borderless-stamp.mjs";
import { M15BORDERLESSLIGHT_HOLO_STAMP } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.37 — the borderless LIGHT box (owner approval 2026-11-30): Card
// Conjurer's 'Borderless' pack (packGenericShowcase.js) — its white frame
// whole — its light fill toned onto print (owner decision 2026-12-01) —
// the key's pinline of the same pack on top, CC's regular silver
// plate under every key, and the oval notch lifted from its own masters —
// and, where the published objects are on disk (FRAMES_BUILD_DIR, else
// .frames-build; CI fetches them), their pixels against the dark frame's.
// Card Conjurer's files never enter git. (The template, the profile and the
// import: tests/unit/creator/borderless-light-frame.test.ts.)
// ---------------------------------------------------------------------------

type Layer = { src: string; mask?: string };
const templates = CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates?: Record<string, string> }>;
const GS = "img/frames/m15/genericShowcase";
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { sha256: string; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const SOURCES = sourcesJson as Record<string, { commit?: string; colors?: Record<string, string[]>; notes?: string[]; derivedFrom?: unknown }>;

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
async function rgba(bytes: Buffer) {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
const at = (img: { data: Buffer; width: number }, x: number, y: number) => {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
};

describe("the recipe", () => {
  it("is the pack's white frame whole, the key's pinline of the same pack through its Pinline mask — c 'Borderless (Alt)''s grey colourless pinline", () => {
    const light = templates.m15borderlesslight;
    expect(Object.keys(light.colors).sort()).toEqual([...KEYS].sort());
    expect(BORDERLESS_LIGHT_STRUCTURE).toBe(`${GS}/m15GenericShowcaseFrameW.png`);
    expect(light.colors.w).toEqual([{ src: `${GS}/m15GenericShowcaseFrameW.png` }]);
    for (const key of ["u", "b", "r", "g", "m"]) {
      expect(light.colors[key], key).toEqual([
        { src: `${GS}/m15GenericShowcaseFrameW.png` },
        { src: `${GS}/m15GenericShowcaseFrame${key.toUpperCase()}.png`, mask: `${GS}/m15GenericShowcaseMaskPinline.png` },
      ]);
      expect(borderlessLightLayers(key), key).toEqual(light.colors[key]);
    }
    expect(borderlessLightPinline("c")).toBe("img/frames/m15/borderless/m15GenericShowcaseFrameC.png");
    expect(light.colors.c[1]).toEqual({ src: "img/frames/m15/borderless/m15GenericShowcaseFrameC.png", mask: `${GS}/m15GenericShowcaseMaskPinline.png` });
    // Never the pack's 'Artifact Frame' (its rings one row lower) or its
    // per-colour fills.
    expect(JSON.stringify(light.colors)).not.toContain("FrameA.png");
  });

  it("tones the white structure's fill onto print as the FILE loads: one tint in the three regions, the box's alpha raised, off the pinline", () => {
    const fill = [252, 254, 255];
    const tint = [203, 211, 231];
    expect(BORDERLESS_LIGHT_PRINT_TONES).toEqual({
      title: { from: fill, to: tint },
      type: { from: fill, to: tint },
      rules: { from: fill, to: tint, alpha: { from: 191, to: 226 } },
    });
    // The FILE is toned (every master and the notch drawn from it follow),
    // through the regular M15 pack's masks, never on the Pinline mask's ring.
    const tone = sourceTonesOf(BORDERLESS_LIGHT_STRUCTURE);
    expect(tone).toBe(BORDERLESS_LIGHT_SOURCE_TONES[BORDERLESS_LIGHT_STRUCTURE]);
    expect(tone.masks).toEqual({ title: "img/frames/m15/regular/m15MaskTitle.png", type: "img/frames/m15/regular/m15MaskType.png", rules: "img/frames/m15/regular/m15MaskRules.png" });
    for (const region of ["title", "type", "rules"]) expect(tone.clip[region], region).toEqual({ notMask: `${GS}/m15GenericShowcaseMaskPinline.png` });
    // No other file of the pack is toned: the pinlines are the colour frames'.
    for (const key of ["u", "b", "r", "g", "m"]) expect(sourceTonesOf(`${GS}/m15GenericShowcaseFrame${key.toUpperCase()}.png`), key).toBeNull();
    expect(sourceTonesOf(borderlessLightPinline("c"))).toBeNull();
    // On the pack's pixels: the bars' fill (α 230 kept), the box's fill
    // (α 191 → 226), a box bevel (its transparency × 29 / 64), the black
    // outline and a clear pixel untouched.
    const px = Buffer.from([252, 254, 255, 230, 252, 254, 255, 191, 254, 255, 255, 235, 0, 0, 0, 255, 252, 254, 255, 0]);
    const all = new Uint8Array(5).fill(255);
    const bar = toneSourceRegions(px, 5, 1, { type: all }, { type: BORDERLESS_LIGHT_PRINT_TONES.type });
    expect([...bar.subarray(0, 4)]).toEqual([203, 211, 231, 230]);
    const box = toneSourceRegions(px, 5, 1, { rules: all }, { rules: BORDERLESS_LIGHT_PRINT_TONES.rules });
    expect([...box.subarray(4, 8)]).toEqual([203, 211, 231, 226]);
    expect(box[11]).toBe(Math.round(255 - (255 - 235) * (29 / 64)));
    expect([...box.subarray(12, 16)]).toEqual([0, 0, 0, 255]);
    expect([...box.subarray(16, 20)]).toEqual([252, 254, 255, 0]);
  });

  it("an alpha tone only ever raises alpha: one that would lower a drawn pixel's is refused before any pixel is touched", () => {
    // This frame's: transparency × 29 / 64, never over 1.
    expect(sourceToneAlphaScale(BORDERLESS_LIGHT_PRINT_TONES.rules.alpha)).toBeCloseTo(29 / 64, 10);
    expect(checkSourceTone("rules", BORDERLESS_LIGHT_PRINT_TONES.rules)).toBe(BORDERLESS_LIGHT_PRINT_TONES.rules);
    const fill = [252, 254, 255];
    const tint = [203, 211, 231];
    // `to` below `from` scales transparency UP (× 64 / 29 here): refused.
    const lowering = { from: fill, to: tint, alpha: { from: 226, to: 191 } };
    expect(() => checkSourceTone("rules", lowering)).toThrow(/would lower drawn pixels' alpha/);
    const px = Buffer.from([252, 254, 255, 226, 254, 255, 255, 250]);
    const all = new Uint8Array(2).fill(255);
    expect(() => toneSourceRegions(px, 2, 1, { rules: all }, { rules: lowering })).toThrow(/would lower drawn pixels' alpha/);
    // An unchanged alpha (× 1) is allowed and leaves alpha as drawn.
    const same = toneSourceRegions(px, 2, 1, { rules: all }, { rules: { from: fill, to: tint, alpha: { from: 191, to: 191 } } });
    expect([same[3], same[7]]).toEqual([226, 250]);
    // Over every alpha level this frame's tone never lowers one, and a clear pixel stays clear.
    const levels = Buffer.alloc(256 * 4);
    for (let a = 0; a < 256; a += 1) levels.set([252, 254, 255, a], a * 4);
    const toned = toneSourceRegions(levels, 256, 1, { rules: new Uint8Array(256).fill(255) }, { rules: BORDERLESS_LIGHT_PRINT_TONES.rules });
    for (let a = 0; a < 256; a += 1) expect(toned[a * 4 + 3], `alpha ${a}`).toBeGreaterThanOrEqual(a);
    expect(toned[3]).toBe(0);
    // Alpha is a gain tone's alone: a shifted or luminance tone with one is refused.
    expect(() => checkSourceTone("rules", { from: fill, to: tint, shift: true, alpha: { from: 191, to: 226 } })).toThrow(/gain tone's alone/);
    expect(() => toneSourceRegions(px, 2, 1, { rules: all }, { rules: { from: fill, to: tint, mode: "luma", alpha: { from: 191, to: 226 } } })).toThrow(/gain tone's alone/);
  });

  it("draws CC's regular silver artifact plate under every key", () => {
    expect(BORDERLESS_LIGHT_PT_FILE).toBe("img/frames/m15/regular/m15PTA.png");
    expect(templates.m15borderlesslight.plates).toEqual(Object.fromEntries(KEYS.map((k) => [k, BORDERLESS_LIGHT_PT_FILE])));
  });

  it("its notch is the borderless arch lifted from its own seven masters", () => {
    const folder = (BORDERLESS_STAMP_FOLDERS as Record<string, { keys: Record<string, string>; sharedBy: Record<string, string[]> }>).m15borderlesslightholostamp;
    expect(folder.keys).toEqual(Object.fromEntries(["w", "u", "b", "r", "g", "m", "c"].map((k) => [k, `m15borderlesslight/${k}`])));
    expect(folder.sharedBy).toEqual({});
    expect(M15BORDERLESSLIGHT_HOLO_STAMP.keys).toEqual(Object.keys(folder.keys));
  });
});

describe("the provenance", () => {
  it("names the pinned commit, every key's files and the stand-ins", () => {
    const entry = SOURCES.m15borderlesslight;
    expect(entry.commit).toBe(CC_COMMIT);
    expect(Object.keys(entry.colors ?? {}).sort()).toEqual([...KEYS].sort());
    expect(entry.notes?.join(" ")).toMatch(/documented stand-in/);
    expect(entry.notes?.join(" ")).toMatch(/toned onto print/);
    expect(Object.keys((entry as { sourceTones?: Record<string, unknown> }).sourceTones ?? {})).toEqual([BORDERLESS_LIGHT_STRUCTURE]);
    expect(SOURCES.m15borderlesslightholostamp).toBeDefined();
  });

  it("the manifest holds the seven masters, their plates and notches, each with its WebP", () => {
    for (const key of KEYS) {
      for (const rel of [`m15borderlesslight/${key}`, `m15borderlesslight/pt/${key}`, `m15borderlesslightholostamp/${key}`]) {
        expect(MANIFEST[`${rel}.png`], rel).toBeDefined();
        expect(MANIFEST[`${rel}.webp`], rel).toBeDefined();
      }
      expect(MANIFEST[`m15borderlesslight/${key}.png`]).toMatchObject({ width: 1500, height: 2100 });
    }
    // One plate: m15artifact's silver `c`, byte for byte.
    for (const key of KEYS) expect(MANIFEST[`m15borderlesslight/pt/${key}.png`].sha256).toBe(MANIFEST["m15artifact/pt/c.png"].sha256);
  });
});

describe("the published masters", () => {
  // Rows on the centre column (x 750): the title bar's fill, the type bar's,
  // the box's, and a pinline row of each ring.
  const TITLE = 160;
  const TYPE_BAR = 1240;
  const BOX = 1600;
  const PINLINES = [95, 1175, 1308, 1942];

  // The pack's pinline per key (c: 'Borderless (Alt)''s colourless grey).
  // Red is the 'Borderless' pack's own 201/71/37, not 'Borderless (Alt)''s
  // 239/56/39: the light red prints (Cragcrown / Needleverge Pathway ZNR
  // #287 / #288, SLU #16 / #19) read 204–245 / 67–88 / 42–60 on the title
  // bar's ring, nearer the pack's.
  const PINLINE: Record<string, number[]> = {
    w: [252, 254, 255, 255],
    u: [0, 117, 190, 255],
    b: [39, 38, 36, 255],
    r: [201, 71, 37, 255],
    g: [0, 123, 67, 255],
    m: [246, 210, 98, 255],
    c: [192, 191, 188, 255],
  };

  it.each(KEYS)("%s: light bars (α 230) and box (α 226) in print's tint on the dark frame's geometry, its pinline in the key's colour", async (key) => {
    const light = published(`m15borderlesslight/${key}.png`);
    const dark = published("m15borderless/w.png");
    if (!light || !dark) return; // no local copy of the published masters
    const l = await rgba(light);
    const d = await rgba(dark);
    // The pack's white 252, 254, 255 toned onto print (BORDERLESS_LIGHT_PRINT_TONES).
    expect(at(l, 750, TITLE)).toEqual([203, 211, 231, 230]);
    expect(at(l, 750, TYPE_BAR)).toEqual([203, 211, 231, 230]);
    expect(at(l, 750, BOX)).toEqual([203, 211, 231, 226]);
    // The dark frame's box is black α 128 there.
    expect(at(d, 750, BOX)).toEqual([0, 0, 0, 128]);
    // The same outline as the dark white master ('Borderless (Alt)''s rows,
    // the white frames of both packs agree): every opaque ring row of it is
    // opaque on the light one, down the centre column and both sides of the
    // box, and every fully clear pixel there is clear.
    for (const [x, y0, y1] of [[750, 0, 2099], [104, 1200, 2000], [1395, 1200, 2000]] as const) {
      for (let y = y0; y <= y1; y += 1) {
        const da = at(d, x, y)[3];
        if (da === 255) expect(at(l, x, y)[3], `${key} ${x},${y}`).toBe(255);
        if (da === 0) expect(at(l, x, y)[3], `${key} ${x},${y}`).toBe(0);
      }
    }
    for (const y of PINLINES) expect(at(l, 750, y), `${key} ${y}`).toEqual(PINLINE[key]);
  });

  it("each WebP's alpha equals its PNG's (the preview reads the WebP, the bake the PNG)", async () => {
    for (const key of KEYS) {
      for (const rel of [`m15borderlesslight/${key}`, `m15borderlesslightholostamp/${key}`]) {
        const png = published(`${rel}.png`);
        const webp = published(`${rel}.webp`);
        if (!png || !webp) continue;
        const a = await rgba(png);
        const b = await rgba(webp);
        let worst = 0;
        for (let i = 3; i < a.data.length; i += 4) worst = Math.max(worst, Math.abs(a.data[i] - b.data[i]));
        expect(worst, rel).toBe(0);
      }
    }
  });
});
