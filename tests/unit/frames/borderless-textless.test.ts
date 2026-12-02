import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BORDERLESS_TEXTLESS_ERASE,
  CC_COMMIT,
  CC_TEMPLATES,
  TEXTLESS_SHOWCASE,
  textlessShowcaseFile,
} from "../../../scripts/lib/cc-frames.mjs";
import {
  BORDERLESS_TEXTLESS_BAR_ROWS,
  BORDERLESS_TEXTLESS_BAR_TOP,
  BORDERLESS_TEXTLESS_ERASE_ROWS,
  BORDERLESS_TEXTLESS_TYPE_DY,
  CC_FACE,
  CC_TITLE_TO_TYPE_DY,
  FACE_ALPHA,
  FACE_HIGHLIGHT_CAP,
  PRINT_FACE,
  PRINT_TYPE_BAR_DY,
  faceShare,
  toneBorderlessTextlessBars,
} from "../../../scripts/lib/borderless-textless.mjs";
import { BORDERLESS_STAMP_FOLDERS } from "../../../scripts/lib/borderless-stamp.mjs";
import { BORDERLESS_TEXTLESS_TYPE_BAR_DY_PX, M15BORDERLESSTEXTLESS_HOLO_STAMP } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.37 — the BORDERLESS textless frame (owner approval 2026-12-01):
// Card Conjurer's 'Textless Generic Showcase' (packTextlessGenericShowcase
// .js) moved and toned onto the borderless textless prints
// (scripts/lib/borderless-textless.mjs): its type bar 32 px lower, its
// see-through strip and fins erased, the bars' face toned dark — and, where
// the published objects are on disk (FRAMES_BUILD_DIR, else .frames-build;
// CI fetches them), their pixels. Card Conjurer's files never enter git.
// (The template, the profile and the import:
// tests/unit/creator/borderless-textless-frame.test.ts.)
// ---------------------------------------------------------------------------

type Layer = { src: string; at?: Record<string, number>; erase?: boolean; dy?: number };
const templates = CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates?: Record<string, string>; masterPass?: unknown }>;
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { sha256: string; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const SOURCES = sourcesJson as unknown as Record<string, { commit?: string; colors?: Record<string, string[]>; notes?: string[]; masterPass?: string | string[] }>;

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
  it("per key: the pack's frame, its rows 237–1947 erased with CC's erase, the frame again 1644 px lower", () => {
    const def = templates.m15borderlesstextless;
    expect(Object.keys(def.colors).sort()).toEqual([...KEYS].sort());
    for (const key of KEYS) {
      const file = textlessShowcaseFile(key);
      expect(def.colors[key], key).toEqual([
        { src: file },
        { src: "img/black.png", at: BORDERLESS_TEXTLESS_ERASE, erase: true },
        { src: file, dy: BORDERLESS_TEXTLESS_TYPE_DY },
      ]);
    }
    // c = the pack's 'Artifact Frame' (the silver rim); its brown
    // 'Colorless Frame' (L) is never drawn.
    expect(textlessShowcaseFile("c")).toBe(`${TEXTLESS_SHOWCASE}/m15TextlessGenericShowcaseFrameA.png`);
    expect(JSON.stringify(def.colors)).not.toContain("FrameL.png");
    // No plates of its own (the dark borderless frame's), no crown, no pairs.
    expect(def.plates).toBeUndefined();
    expect(typeof def.masterPass).toBe("function");
  });

  it("the erase box is exactly the rows the module names, the full width", () => {
    expect(BORDERLESS_TEXTLESS_ERASE_ROWS).toEqual([237, 1948]);
    const px = (pct: number, size: number) => Math.round((pct / 100) * size);
    expect([px(BORDERLESS_TEXTLESS_ERASE.leftPct, 1500), px(BORDERLESS_TEXTLESS_ERASE.widthPct, 1500)]).toEqual([0, 1500]);
    expect(px(BORDERLESS_TEXTLESS_ERASE.topPct, 2100)).toBe(237);
    expect(px(BORDERLESS_TEXTLESS_ERASE.heightPct, 2100)).toBe(1948 - 237);
    expect(BORDERLESS_TEXTLESS_BAR_TOP).toBe(1948);
  });

  it("moves the type bar onto the prints: the pack's 1612 px plus print's 32 — and the profile's type line rides the same px", () => {
    expect(CC_TITLE_TO_TYPE_DY).toBe(1612);
    expect(PRINT_TYPE_BAR_DY).toBe(32);
    expect(BORDERLESS_TEXTLESS_TYPE_DY).toBe(1644);
    // The dark borderless frame's type bar is its title bar moved 1081 px.
    expect(BORDERLESS_TEXTLESS_TYPE_BAR_DY_PX).toBe(BORDERLESS_TEXTLESS_TYPE_DY - 1081);
    expect(BORDERLESS_TEXTLESS_BAR_ROWS).toEqual([
      [85, 237],
      [85 + 1644, 237 + 1644],
    ]);
  });

  it("its notch is the borderless arch lifted from its own masters — one piece the six others share", () => {
    const folder = (BORDERLESS_STAMP_FOLDERS as Record<string, { keys: Record<string, string>; sharedBy: Record<string, string[]> }>).m15borderlesstextlessholostamp;
    expect(folder.keys).toEqual({ c: "m15borderlesstextless/c" });
    expect(folder.sharedBy).toEqual({ c: ["w", "u", "b", "r", "g", "m"].map((k) => `m15borderlesstextless/${k}`) });
    expect(M15BORDERLESSTEXTLESS_HOLO_STAMP.keys).toEqual(["c"]);
    expect(M15BORDERLESSTEXTLESS_HOLO_STAMP.keyMap).toEqual({ w: "c", u: "c", b: "c", r: "c", g: "c", m: "c" });
  });
});

describe("the tone pass", () => {
  it("weights a pixel by how much of the translucent face it is: all at the pack's α 229–230, none opaque or clear", () => {
    expect(FACE_ALPHA).toBe(230);
    expect(faceShare(0)).toBe(0);
    expect(faceShare(255)).toBe(0);
    expect(faceShare(229)).toBe(1);
    expect(faceShare(FACE_ALPHA)).toBe(1);
    expect(faceShare(242.5)).toBeCloseTo(0.5, 6);
    // A black outline's anti-aliasing (α under the face) counts as face —
    // and stays black, its luminance 0.
    expect(faceShare(120)).toBe(1);
  });

  it("puts each key's face on print's dark face, keeps the bevel's shading, leaves the rims, the bar and alpha alone", () => {
    for (const key of KEYS) {
      const face = CC_FACE[key as keyof typeof CC_FACE];
      // A 3-row strip in the title bar's rows: the face, a light bevel
      // pixel, the rim (opaque) and a clear pixel; then the same in a row
      // outside both bars.
      const width = 4;
      const height = 2100;
      const buf = Buffer.alloc(width * height * 4);
      const put = (x: number, y: number, p: number[]) => buf.set(p, (y * width + x) * 4);
      const light = face.map((v) => Math.min(255, v + 40));
      put(0, 150, [...face, 229]);
      put(1, 150, [...light, 229]);
      put(2, 150, [239, 56, 39, 255]);
      put(3, 150, [12, 34, 56, 0]);
      put(0, 1800, [...face, 229]);
      put(0, 1000, [...face, 229]);
      const before = Buffer.from(buf);
      toneBorderlessTextlessBars(buf, width, height, key);
      expect(at({ data: buf, width }, 0, 150), key).toEqual([...PRINT_FACE, 229]);
      expect(at({ data: buf, width }, 0, 1800), key).toEqual([...PRINT_FACE, 229]);
      const bevel = at({ data: buf, width }, 1, 150);
      expect(bevel[3]).toBe(229);
      for (let c = 0; c < 3; c += 1) {
        expect(bevel[c], `${key} bevel ${c}`).toBeGreaterThanOrEqual(PRINT_FACE[c]);
        expect(bevel[c], `${key} bevel ${c}`).toBeLessThanOrEqual(Math.round(PRINT_FACE[c] * FACE_HIGHLIGHT_CAP));
      }
      expect(at({ data: buf, width }, 2, 150), key).toEqual([239, 56, 39, 255]);
      // A clear pixel's colour is zeroed, its alpha kept.
      expect(at({ data: buf, width }, 3, 150), key).toEqual([0, 0, 0, 0]);
      // Outside the bars' rows nothing is toned.
      expect(at({ data: buf, width }, 0, 1000), key).toEqual(at({ data: before, width }, 0, 1000));
    }
  });

  it("refuses a key it has no face for", () => {
    expect(() => toneBorderlessTextlessBars(Buffer.alloc(4 * 2100 * 4), 4, 2100, "a")).toThrow(/no face/);
  });
});

describe("the provenance", () => {
  it("names the pinned commit, every key's layers and the pass", () => {
    const entry = SOURCES.m15borderlesstextless;
    expect(entry.commit).toBe(CC_COMMIT);
    expect(Object.keys(entry.colors ?? {}).sort()).toEqual([...KEYS].sort());
    expect(String(entry.masterPass)).toMatch(/toned by its luminance onto the prints. dark face 44, 39, 40/);
    expect(entry.notes?.join(" ")).toMatch(/no print wears the pack's drawing whole/);
    expect(SOURCES.m15borderlesstextlessholostamp).toBeDefined();
  });

  it("the manifest holds the seven masters and the one notch piece, each with its WebP — no plate of its own", () => {
    for (const key of KEYS) {
      expect(MANIFEST[`m15borderlesstextless/${key}.png`], key).toMatchObject({ width: 1500, height: 2100 });
      expect(MANIFEST[`m15borderlesstextless/${key}.webp`], key).toBeDefined();
    }
    expect(MANIFEST["m15borderlesstextlessholostamp/c.png"]).toMatchObject({ width: 180, height: 52 });
    expect(MANIFEST["m15borderlesstextlessholostamp/c.webp"]).toBeDefined();
    const own = Object.keys(MANIFEST).filter((k) => k.startsWith("m15borderlesstextless/") || k.startsWith("m15borderlesstextlessholostamp/"));
    expect(own).toHaveLength(16);
    // The plates it draws are the dark borderless frame's, already published.
    for (const key of KEYS) expect(MANIFEST[`m15borderlessartifact/pt/${key}.png`], key).toBeDefined();
  });
});

const MASTERS = KEYS.map((k) => `m15borderlesstextless/${k}.png`);
const HAVE = MASTERS.every((rel) => published(rel) !== null);

describe.skipIf(!HAVE)("the published masters", () => {
  it("the art shows from the title bar to the black bar — no strip, no fins — the bar opaque black from row 1948", async () => {
    for (const key of KEYS) {
      const img = await rgba(published(`m15borderlesstextless/${key}.png`)!);
      expect([img.width, img.height]).toEqual([1500, 2100]);
      // The erased rows, but the moved type bar's: clear, colour 0.
      for (const y of [240, 1000, 1700, 1890, 1947]) {
        for (const x of [5, 40, 100, 750, 1400, 1460, 1494]) expect(at(img, x, y), `${key} ${x},${y}`).toEqual([0, 0, 0, 0]);
      }
      // The black bar, edge to edge (inside the corners).
      for (const y of [1948, 2000, 2030]) {
        for (const x of [0, 30, 750, 1470, 1499]) expect(at(img, x, y), `${key} ${x},${y}`).toEqual([0, 0, 0, 255]);
      }
    }
  });

  it("the bars: print's dark face inside the colour's rim and black outlines, the type bar the title bar 1644 px lower", async () => {
    for (const key of KEYS) {
      const img = await rgba(published(`m15borderlesstextless/${key}.png`)!);
      // The face (centre column, a flat row of it): print's dark, α 229/230.
      for (const y of [160, 160 + 1644]) {
        const p = at(img, 750, y);
        expect(p.slice(0, 3), `${key} face ${y}`).toEqual([...PRINT_FACE]);
        expect(p[3], `${key} face ${y}`).toBeGreaterThanOrEqual(229);
      }
      // The rim (rows 89–99) is the pack's colour, opaque; the outlines black.
      const rim = at(img, 750, 95);
      expect(rim[3]).toBe(255);
      expect(at(img, 750, 95 + 1644)).toEqual(rim);
      expect(at(img, 750, 86)).toEqual([0, 0, 0, 255]);
      expect(at(img, 750, 86 + 1644)).toEqual([0, 0, 0, 255]);
      // Row for row, the type bar is the title bar.
      for (let y = 80; y < 242; y += 1) {
        for (const x of [80, 400, 750, 1100, 1420]) expect(at(img, x, y + 1644), `${key} ${x},${y}`).toEqual(at(img, x, y));
      }
    }
  });

  it("each WebP's alpha equals its PNG's", async () => {
    for (const key of KEYS) {
      const png = await rgba(published(`m15borderlesstextless/${key}.png`)!);
      const file = path.join(BUILD, `m15borderlesstextless/${key}.webp`);
      if (!fs.existsSync(file)) continue;
      const webp = await rgba(fs.readFileSync(file));
      let worst = 0;
      for (let i = 3; i < png.data.length; i += 4) worst = Math.max(worst, Math.abs(png.data[i] - webp.data[i]));
      expect(worst, key).toBeLessThanOrEqual(1);
    }
  });
});
