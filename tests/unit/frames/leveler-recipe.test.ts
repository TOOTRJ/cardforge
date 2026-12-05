import { describe, expect, it } from "vitest";
import {
  CC_TEMPLATES,
  LEVELER_MASK,
  LEVELER_PINLINE_ROWS,
  LEVELER_PRINT_TONES,
  LEVELER_PT_AT,
  LEVELER_WORK_SIZE,
  clipMaskToRect,
  describeLayer,
  levelerFrameFile,
  levelerPlateFile,
  rectPx,
  sourceTonesOf,
} from "@/scripts/lib/cc-frames.mjs";

// ---------------------------------------------------------------------------
// TODO 4.5e — the leveler frame's Card Conjurer recipe (scripts/lib/
// cc-frames.mjs): the published M15 recipe's master with the 'Levelers'
// pack's box, its pinline beside the box's right edge, its two arrows and
// its three-plate sheet over it, at the pack's native 1500 × 2100 (no
// resample of the box); the blue arrows and plates and the white plates
// toned onto print (owner decision 6a), and the white arrows and the green
// first two plates (owner Q11).
// ---------------------------------------------------------------------------

type Layer = { src: string; mask?: string; at?: { leftPct: number; topPct: number; widthPct: number; heightPct: number }; within?: { x: number; y: number; width: number; height: number } };
const recipe = (CC_TEMPLATES as Record<string, { colors: Record<string, Layer[]>; workSize?: { width: number; height: number }; notes: string[] }>).m15leveler!;

describe("the leveler recipe", () => {
  it("builds all seven keys at the pack's native size", () => {
    expect(Object.keys(recipe.colors).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
    expect(recipe.workSize).toEqual(LEVELER_WORK_SIZE);
    expect(LEVELER_WORK_SIZE).toEqual({ width: 1500, height: 2100 });
  });

  it("is M15's master with the pack's box, right-edge pinline, arrows and plate sheet over it, in that order", () => {
    for (const key of ["w", "u", "b", "r", "g", "m"]) {
      expect(recipe.colors[key]!.map((l) => [l.src, l.mask ?? null])).toEqual([
        [`img/frames/m15/new/${key}.png`, null],
        [`img/frames/levelers/regular/${key}.png`, LEVELER_MASK.box],
        [`img/frames/levelers/regular/${key}.png`, LEVELER_MASK.pinline],
        [`img/frames/levelers/regular/${key}.png`, LEVELER_MASK.levelMid],
        [`img/frames/levelers/regular/${key}.png`, LEVELER_MASK.levelBottom],
        [`img/frames/levelers/regular/pt/${key}.png`, null],
      ]);
    }
    // Colourless: the artifact frame and the pack's artifact box.
    expect(recipe.colors.c!.map((l) => l.src)).toEqual([
      "img/frames/m15/new/a.png",
      ...Array(4).fill("img/frames/levelers/regular/a.png"),
      "img/frames/levelers/regular/pt/a.png",
    ]);
    expect(levelerFrameFile("c")).toBe(levelerFrameFile("a"));
    expect(levelerPlateFile("c")).toBe(levelerPlateFile("a"));
  });

  it("keeps the pack's pinline to the box's right edge, and draws the plate sheet at the pack's bounds, unresampled", () => {
    const pinline = recipe.colors.w![2]!;
    expect(pinline.within).toEqual(LEVELER_PINLINE_ROWS);
    expect(LEVELER_PINLINE_ROWS).toEqual({ x: 1380, y: 1314, width: 120, height: 623 });
    expect(describeLayer(pinline)).toContain("within 1380,1314 120×623 px");
    const sheet = recipe.colors.w![5]!;
    expect(sheet.at).toEqual(LEVELER_PT_AT);
    // 282 × 560: the sheet's own size (pt/<k>.png), so no resample.
    expect(rectPx(LEVELER_PT_AT, 1500, 2100)).toEqual({ x: 1136, y: 1347, width: 282, height: 560 });
  });

  it("tones the blue and white arrows and plates and the green first two plates — the pack's file, wherever it is drawn — and nothing else", () => {
    expect(Object.keys(LEVELER_PRINT_TONES).sort()).toEqual(["g", "u", "w"]);
    expect(Object.keys(LEVELER_PRINT_TONES.u).sort()).toEqual(["arrow2", "arrow3", "plate1", "plate2", "plate3"]);
    expect(Object.keys(LEVELER_PRINT_TONES.w).sort()).toEqual(["arrow2", "arrow3", "plate1", "plate2", "plate3"]);
    // Green: its first two plates (Δ 7 / 8); its arrows and third plate are
    // left as drawn.
    expect(Object.keys(LEVELER_PRINT_TONES.g).sort()).toEqual(["plate1", "plate2"]);
    for (const key of ["u", "w"]) {
      expect(sourceTonesOf(levelerFrameFile(key))?.masks, key).toEqual({ arrow2: LEVELER_MASK.levelMid, arrow3: LEVELER_MASK.levelBottom });
      expect(Object.keys(sourceTonesOf(levelerPlateFile(key))!.box!).sort(), key).toEqual(["plate1", "plate2", "plate3"]);
    }
    expect(Object.keys(sourceTonesOf(levelerPlateFile("g"))!.box!).sort()).toEqual(["plate1", "plate2"]);
    expect(Object.keys(sourceTonesOf(levelerPlateFile("g"))!.tones).sort()).toEqual(["plate1", "plate2"]);
    // No whole-card mask on the plate sheet: it is drawn at its bounds.
    expect(sourceTonesOf(levelerPlateFile("u"))!.masks).toBeUndefined();
    for (const key of ["b", "r", "g", "m", "a"]) expect(sourceTonesOf(levelerFrameFile(key)), key).toBeNull();
    for (const key of ["b", "r", "m", "a"]) expect(sourceTonesOf(levelerPlateFile(key)), key).toBeNull();
    // The tones are the print-read values (design-backup/leveler/research
    // paper-tones.json): the blue arrows 12 / 10 levels greyer in the pack,
    // the white arrows 14 / 8 colder, the green plates 7 / 8 darker.
    expect(LEVELER_PRINT_TONES.u.arrow2).toEqual({ from: [151, 187, 210], to: [128, 182, 219] });
    expect(LEVELER_PRINT_TONES.w.plate1).toEqual({ from: [244, 245, 238], to: [237, 230, 218] });
    expect(LEVELER_PRINT_TONES.w.arrow2).toEqual({ from: [230, 221, 210], to: [222, 210, 187] });
    expect(LEVELER_PRINT_TONES.g.plate2).toEqual({ from: [168, 190, 179], to: [179, 198, 185] });
  });

  it("clips a layer's mask to a rectangle (or makes the rectangle its mask)", () => {
    const w = 4;
    const h = 3;
    const mask = Buffer.alloc(w * h * 4, 200);
    const clipped = clipMaskToRect(mask, w, h, { x: 1, y: 1, width: 2, height: 1 });
    const alpha = (b: Buffer) => Array.from({ length: w * h }, (_, i) => b[i * 4 + 3]);
    expect(alpha(clipped)).toEqual([0, 0, 0, 0, 0, 200, 200, 0, 0, 0, 0, 0]);
    expect(alpha(clipMaskToRect(undefined, w, h, { x: 0, y: 2, width: 4, height: 1 }))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255]);
    expect(() => clipMaskToRect(mask, w, h, { x: 3, y: 0, width: 2, height: 1 })).toThrow(/leaves/);
  });

  it("says what it is in provenance", () => {
    expect(recipe.notes.join(" ")).toMatch(/published recipe's M15 master/);
    expect(recipe.notes.join(" ")).toMatch(/owner decision 6a/);
  });
});
