import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CC_SOURCE_TONES, CC_TEMPLATES, CLASS_DIR, CLASS_MASK_INPUTS, CLASS_PRINT_TONES, sourceTonesOf } from "@/scripts/lib/cc-frames.mjs";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Class and Case masters (owner decisions 2026-12-04): Card
// Conjurer's class pack through the importer, ONE body under two templates:
//   • w u b r g m the pack's frames whole (packClass.js and packCase.js load
//     the same eight files), `c` its artifact frame standing in — never
//     verified (decision 12);
//   • the text column's paper toned to OUR m15 masters' (decision 7:
//     CLASS_PRINT_TONES, through the pack's Text mask as the file loads) —
//     nothing else touched;
//   • the pack's masks inputs only, never published; the black border whole.
// The published objects are read where they are on disk (FRAMES_BUILD_DIR,
// else .frames-build; CI fetches them).
// ---------------------------------------------------------------------------

type Entry = { sha256: string };
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
const templates = CC_TEMPLATES as unknown as Record<string, { colors: Record<string, { src: string }[]>; maskInputs?: Record<string, string>; notes: string[] }>;
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];

describe("the recipe", () => {
  it("builds both templates from the same eight frames — c the artifact frame standing in", () => {
    for (const template of ["class", "case"]) {
      const def = templates[template]!;
      expect(Object.keys(def.colors).sort(), template).toEqual([...KEYS].sort());
      for (const key of ["w", "u", "b", "r", "g", "m"]) expect(def.colors[key], `${template} ${key}`).toEqual([{ src: `${CLASS_DIR}/${key}.png` }]);
      expect(def.colors.c).toEqual([{ src: `${CLASS_DIR}/a.png` }]);
      expect(def.maskInputs).toBe(CLASS_MASK_INPUTS);
      expect(def.notes.join(" ")).toMatch(/STANDING IN/);
    }
    expect(templates.class!.colors).toBe(templates.case!.colors);
  });

  it("tones the six frames' text column to M15's paper through the pack's Text mask, and nothing else of the pack", () => {
    const toned = Object.keys(CC_SOURCE_TONES).filter((file) => file.startsWith(`${CLASS_DIR}/`)).sort();
    expect(toned).toEqual(["b", "g", "m", "r", "u", "w"].map((k) => `${CLASS_DIR}/${k}.png`));
    for (const key of ["w", "u", "b", "r", "g", "m"] as const) {
      const tone = sourceTonesOf(`${CLASS_DIR}/${key}.png`) as { masks: Record<string, string>; tones: Record<string, { from: number[]; to: number[] }> };
      expect(tone.masks).toEqual({ text: `${CLASS_DIR}/text.svg` });
      expect(tone.tones).toBe(CLASS_PRINT_TONES[key]);
      // Toward the prints: every channel darker or equal (the pack's paper
      // is lighter than print on every colour).
      for (const c of [0, 1, 2]) expect(tone.tones.text!.to[c]!, `${key} ${c}`).toBeLessThanOrEqual(tone.tones.text!.from[c]!);
    }
    expect(sourceTonesOf(`${CLASS_DIR}/a.png`)).toBeNull();
  });

  it("records its provenance and keeps the black border whole", () => {
    const sources = (sourcesJson as Record<string, unknown>) as Record<string, { colors?: Record<string, string[]>; maskInputs?: Record<string, string> } | undefined>;
    for (const template of ["class", "case"]) {
      const p = sources[template];
      expect(p, template).toBeDefined();
      expect(p!.colors?.w).toEqual([`${CLASS_DIR}/w.png`]);
      expect(p!.maskInputs?.output).toMatch(/^not published/);
      expect(EDGE_CONTRACTS[template as "class"]).toBeDefined();
    }
  });
});

describe.skipIf(!published("class/w.png"))("the published masters", () => {
  /** The median of the text column's paper (the pixels at or above the 40th
   *  luma percentile of 770–1370 × 260–1740 — ink left out). */
  async function paper(rel: string): Promise<number[]> {
    const { data, info } = await sharp(published(rel)!).raw().toBuffer({ resolveWithObject: true });
    const px: number[][] = [];
    for (let y = 260; y < 1740; y += 3)
      for (let x = 770; x < 1370; x += 3) {
        const i = (y * info.width + x) * info.channels;
        px.push([data[i]!, data[i + 1]!, data[i + 2]!]);
      }
    const luma = (p: number[]) => 0.2126 * p[0]! + 0.7152 * p[1]! + 0.0722 * p[2]!;
    const sorted = [...px].sort((a, b) => luma(a) - luma(b));
    const kept = sorted.slice(Math.floor(sorted.length * 0.4));
    return [0, 1, 2].map((c) => {
      const v = kept.map((p) => p[c]!).sort((a, b) => a - b);
      return v[Math.floor(v.length / 2)]!;
    });
  }

  it("paint the text column's paper within 2 levels of M15's on every colour", async () => {
    for (const key of ["w", "u", "b", "r", "g", "m"] as const) {
      const got = await paper(`class/${key}.png`);
      const want = CLASS_PRINT_TONES[key].text.to;
      for (const c of [0, 1, 2]) expect(Math.abs(got[c]! - want[c]!), `${key} channel ${c}: ${got} against ${want}`).toBeLessThanOrEqual(2);
    }
  });

  it("are one body: case's masters are class's, byte for byte", () => {
    for (const key of KEYS) expect(MANIFEST[`case/${key}.png`]!.sha256, key).toBe(MANIFEST[`class/${key}.png`]!.sha256);
  });

  it("cut the art column clear and keep the text column opaque", async () => {
    const { data, info } = await sharp(published("class/w.png")!).raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3]!;
    expect(alpha(430, 1000)).toBe(0);
    expect(alpha(116, 240)).toBe(0);
    expect(alpha(746, 1756)).toBe(0);
    expect(alpha(1000, 1000)).toBe(255);
    expect(alpha(750, 1000)).toBe(255);
  });
});
