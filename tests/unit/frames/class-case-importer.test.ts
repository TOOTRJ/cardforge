import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CC_SOURCE_TONES, CC_TEMPLATES, CLASS_DIR, CLASS_MASK_INPUTS, CLASS_PAIR_MASK, CLASS_PAIR_TEXT_RAMP, CLASS_PRINT_TONES, classPairLayers, sourceTonesOf } from "@/scripts/lib/cc-frames.mjs";
import { PAIR_RAMPS, TWO_COLOR_PAIRS } from "@/scripts/lib/pair-ramp.mjs";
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
  it("builds both templates from the same eight frames — the Class's c the artifact frame standing in, the Case's c built elsewhere (the see-through frame, PR 3)", () => {
    for (const template of ["class", "case"]) {
      const def = templates[template]!;
      for (const key of ["w", "u", "b", "r", "g", "m"]) expect(def.colors[key], `${template} ${key}`).toEqual([{ src: `${CLASS_DIR}/${key}.png` }]);
      expect(def.maskInputs).toBe(CLASS_MASK_INPUTS);
    }
    expect(templates.class!.colors.c).toEqual([{ src: `${CLASS_DIR}/a.png` }]);
    expect(templates.class!.notes.join(" ")).toMatch(/STANDING IN/);
    // The Case's `c` is the see-through Case (TODO 4.5e PR 3:
    // scripts/build-case-see-through.mjs) — never this pack's file.
    expect(templates.case!.colors.c).toBeUndefined();
    expect((templates.case as { excluded?: Record<string, string> }).excluded?.c).toMatch(/build-case-see-through\.mjs/);
    expect(templates.case!.notes.join(" ")).toMatch(/SEE-THROUGH/);
    // The six are the same recipe on both; the Class alone builds the ten
    // gold-split pairs (TODO 4.5e PR 2: no two-colour Case was printed).
    expect(Object.keys(templates.case!.colors).sort()).toEqual(KEYS.filter((k) => k !== "c").sort());
    expect(Object.keys(templates.class!.colors)).toEqual(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]);
    for (const key of KEYS.filter((k) => k !== "c")) expect(templates.class!.colors[key], key).toBe(templates.case!.colors[key]);
  });

  it("builds each Class pair as 4.6b's gold-split over the pack's own masks — the gold master, the paper split across 55→89 %W, the pinline across 40→60 %W", () => {
    expect([...CLASS_PAIR_TEXT_RAMP]).toEqual([55, 89]);
    expect(CLASS_PAIR_MASK).toEqual({ pinline: CLASS_MASK_INPUTS.Pinline, text: CLASS_MASK_INPUTS.Text });
    for (const pair of TWO_COLOR_PAIRS) {
      const [a, b] = pair.split("");
      expect(templates.class!.colors[pair], pair).toEqual([
        { src: `${CLASS_DIR}/m.png` },
        { src: `${CLASS_DIR}/${a}.png`, right: `${CLASS_DIR}/${b}.png`, ramp: [55, 89], mask: CLASS_MASK_INPUTS.Text },
        { src: `${CLASS_DIR}/${a}.png`, right: `${CLASS_DIR}/${b}.png`, ramp: [...PAIR_RAMPS.pinline], mask: CLASS_MASK_INPUTS.Pinline },
      ]);
      expect(templates.class!.colors[pair]).toEqual(classPairLayers(pair, "split"));
    }
    expect(() => classPairLayers("wu", "hybrid")).toThrow(/no hybrid dress/);
    expect(templates.class!.notes.join(" ")).toMatch(/two-colour pair masters on the Class/);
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

  it("are one body: case's masters are class's, byte for byte — but its see-through c (PR 3)", () => {
    for (const key of KEYS.filter((k) => k !== "c")) expect(MANIFEST[`case/${key}.png`]!.sha256, key).toBe(MANIFEST[`class/${key}.png`]!.sha256);
    expect(MANIFEST["case/c.png"]!.sha256).not.toBe(MANIFEST["class/c.png"]!.sha256);
  });

  it.skipIf(!published("class/rg.png"))("paint a pair as print does: the gold master but for the paper and the pinline, the paper from the first colour's to the second's, the pinline left and right", async () => {
    const pixels = async (rel: string) => (await sharp(published(rel)!).raw().toBuffer({ resolveWithObject: true })).data;
    const [rg, r, g, m] = await Promise.all(["class/rg.png", "class/r.png", "class/g.png", "class/m.png"].map(pixels));
    const at = (img: Buffer, x: number, y: number) => [0, 1, 2].map((c) => img[(y * 1500 + x) * 4 + c]!);
    const near = (p: number[], q: number[], tol: number) => p.every((v, i) => Math.abs(v - q[i]!) <= tol);
    // The gold body and bars: the gold master's own pixels (the frame
    // beside the art, the title bar's paper, the type bar's).
    for (const [x, y] of [[60, 1000], [1450, 1000], [400, 160], [400, 1830]] as const) expect(near(at(rg, x, y), at(m, x, y), 0), `${x},${y}`).toBe(true);
    // The paper: the first colour's left of the ramp, the second's right of it.
    expect(near(at(rg, 780, 1000), at(r, 780, 1000), 1)).toBe(true);
    expect(near(at(rg, 1370, 1000), at(g, 1370, 1000), 1)).toBe(true);
    // The pinline: the first colour's on the left line, the second's on the right.
    expect(near(at(rg, 105, 1000), at(r, 105, 1000), 1)).toBe(true);
    expect(near(at(rg, 1394, 1000), at(g, 1394, 1000), 1)).toBe(true);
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
