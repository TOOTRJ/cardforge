import { describe, expect, it } from "vitest";
import {
  BAND_KEYS,
  BOX_STEP_PX,
  BODY_SEAM_PX,
  CC_LAYOUT,
  COST_BOX_SIZES,
  COST_FOLDER,
  COST_PIECE,
  H,
  PROTOTYPE_KEYS,
  PROTOTYPE_PRINT_TONES,
  TEMPLATE,
  TONE_REGIONS,
  W,
  costBoxLeftPx,
  cutCostPiece,
  stretchCostBox,
  tonesFor,
} from "../../../scripts/lib/prototype-2022.mjs";
import { checkLumaTone, checkSourceTone } from "../../../scripts/lib/cc-frames.mjs";
import provenanceJson from "@/lib/cards/frame-sources.json";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { PROTOTYPE } from "@/lib/cards/prototype";
import { PROTOTYPE_BAND_KEYS } from "@/lib/cards/prototype-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 4.7 — the Prototype frame's masters and cost boxes are PipGlyph's own
// composite (scripts/build-prototype-frames.mjs: the published m15artifact/c
// under Card Conjurer's prototype band, plate and cost boxes, toned onto
// print), every number DATA in scripts/lib/prototype-2022.mjs. This holds the
// recipe, the profile the renderers read and the published objects
// together.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as Record<string, { source: string; converter: string; colors: Record<string, string[]>; sourceFiles: string[] }>;

describe("the Prototype recipe", () => {
  it("publishes a master of every key at 1500 x 2100 — `c` the artifact frame itself — and every cost box", () => {
    expect(PROTOTYPE_KEYS).toEqual(["w", "u", "b", "r", "g", "m", "c"]);
    for (const key of PROTOTYPE_KEYS) {
      for (const ext of ["png", "webp"]) {
        const entry = MANIFEST[`${TEMPLATE}/${key}.${ext}`];
        expect(entry, `${key}.${ext}`).toBeDefined();
        expect([entry!.width, entry!.height]).toEqual([W, H]);
      }
    }
    // `c` is m15artifact/c byte for byte (no band).
    expect(MANIFEST["prototype/c.png"]!.sha256).toBe(MANIFEST["m15artifact/c.png"]!.sha256);
    for (const key of BAND_KEYS) {
      for (const n of COST_BOX_SIZES) {
        const entry = MANIFEST[`${COST_FOLDER}/${key}-${n}.png`];
        expect(entry, `${key}-${n}`).toBeDefined();
        expect([entry!.width, entry!.height]).toEqual([COST_PIECE.width, COST_PIECE.height]);
        expect(MANIFEST[`${COST_FOLDER}/${key}-${n}.webp`], `${key}-${n}.webp`).toBeDefined();
      }
    }
    expect([...PROTOTYPE_BAND_KEYS]).toEqual([...BAND_KEYS]);
  });

  it("records its provenance: the converter, the base master and every Card Conjurer file it reads", () => {
    for (const folder of [TEMPLATE, COST_FOLDER]) {
      const record = PROVENANCE[folder];
      expect(record, folder).toBeDefined();
      expect(record!.source).toBe("pipglyph");
      expect(record!.converter).toBe("scripts/build-prototype-frames.mjs");
    }
    expect(PROVENANCE[TEMPLATE]!.sourceFiles).toContain("m15artifact/c.png");
    for (const key of BAND_KEYS) {
      expect(PROVENANCE[TEMPLATE]!.colors[key]!.join(" "), key).toMatch(/rules[WUBRGM]\.png/);
      expect(PROVENANCE[COST_FOLDER]!.colors[key]!.join(" "), key).toMatch(/manaCostLong[WUBRGM]\.png/);
    }
  });

  it("the profile reads the recipe's numbers: the cost piece, each box's left edge, the band", () => {
    expect({ ...PROTOTYPE.costPiece }).toEqual({ ...COST_PIECE });
    for (const box of PROTOTYPE.costBoxes) expect(costBoxLeftPx(box.symbols), String(box.symbols)).toBe(box.x0);
    expect(costBoxLeftPx(3)).toBe(CC_LAYOUT.longBox.x0);
    expect(costBoxLeftPx(2)).toBe(CC_LAYOUT.shortBox.x0);
    expect(PROTOTYPE.costBoxRows).toEqual({ y0: CC_LAYOUT.longBox.y0, y1: CC_LAYOUT.longBox.y1 });
    expect(PROTOTYPE.band.x0).toBe(CC_LAYOUT.band.x0);
    expect(PROTOTYPE.band.y0).toBe(CC_LAYOUT.band.y0);
    // The band's text sits inside the band's face, left of the long box.
    expect(PROTOTYPE.text.y0).toBeGreaterThanOrEqual(CC_LAYOUT.bandFace.y0);
    expect(PROTOTYPE.text.y1).toBeLessThanOrEqual(CC_LAYOUT.bandFace.y1);
    expect(PROTOTYPE.text.x1).toBeLessThanOrEqual(CC_LAYOUT.longBox.x0);
    // The prototype P/T's value box sits on the plate.
    const pt = getFrameProfile("prototype").pt!;
    const ptTop = PROTOTYPE.ptTop;
    const ptBottom = ptTop + (pt.rect.heightPct / 100) * H;
    expect(ptTop).toBeGreaterThan(CC_LAYOUT.plate.y0);
    expect(ptBottom).toBeLessThan(CC_LAYOUT.plate.y1);
    // The box under the band starts under the band's drop shadow.
    expect(PROTOTYPE.box.y0).toBeGreaterThan(CC_LAYOUT.band.y1);
    // The main plate is the artifact frame's one plate, never the band's colour.
    expect(pt.plateAssetPathTemplate).toBe("/frames/prototype/pt/{color}.png");
    for (const key of PROTOTYPE_KEYS) expect(MANIFEST[`prototype/pt/${key}.png`]!.sha256, key).toBe(MANIFEST["m15artifact/pt/c.png"]!.sha256);
  });

  it("names a region of a file for every tone, each a valid tone of its mode", () => {
    for (const [key, table] of Object.entries(PROTOTYPE_PRINT_TONES)) {
      for (const [region, tone] of Object.entries(table as Record<string, { mode?: string; from: number[]; to: number[] }>)) {
        expect(TONE_REGIONS[region as keyof typeof TONE_REGIONS], `${key}.${region}`).toBeDefined();
        if (tone.mode === "luma") checkLumaTone(`${key}.${region}`, tone);
        else checkSourceTone(`${key}.${region}`, tone);
      }
      const all = { ...tonesFor(key, "band"), ...tonesFor(key, "plate"), ...tonesFor(key, "box") };
      expect(Object.keys(all).sort(), key).toEqual(Object.keys(table).sort());
    }
    // Gold has no print: as drawn.
    expect(PROTOTYPE_PRINT_TONES).not.toHaveProperty("m");
  });
});

describe("the run-on cost box (owner decision 7)", () => {
  /** A synthetic long box: each row one tone, its left end (34 px) its own,
   *  1148–1388 × 1325–1418 — Card Conjurer's box's shape. */
  function syntheticLong(): Buffer {
    const out = Buffer.alloc(W * H * 4);
    for (let y = CC_LAYOUT.longBox.y0; y < CC_LAYOUT.longBox.y1; y += 1) {
      for (let x = CC_LAYOUT.longBox.x0; x < CC_LAYOUT.longBox.x1; x += 1) {
        const o = (y * W + x) * 4;
        const cap = x < CC_LAYOUT.longBox.x0 + 34;
        out[o] = cap ? 10 : y % 256;
        out[o + 1] = cap ? 20 : (y * 3) % 256;
        out[o + 2] = cap ? 30 : 40;
        out[o + 3] = 255;
      }
    }
    return out;
  }
  const alphaLeft = (buf: Buffer) => {
    for (let x = 0; x < W; x += 1) if (buf[(1370 * W + x) * 4 + 3] > 0) return x;
    return -1;
  };

  it("moves the left end 68 px a symbol, the body filled from its own flat columns", () => {
    const long = syntheticLong();
    expect(stretchCostBox(long, 3).equals(long)).toBe(true);
    for (const n of [2, 4, 5]) {
      const box = stretchCostBox(long, n);
      expect(alphaLeft(box), String(n)).toBe(CC_LAYOUT.longBox.x0 - (n - 3) * BOX_STEP_PX);
      // The left end keeps its own pixels; the right of the seam is the long box's.
      const at = (buf: Buffer, x: number, y = 1370) => [...buf.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
      expect(at(box, alphaLeft(box) + 2)).toEqual([10, 20, 30, 255]);
      expect(at(box, BODY_SEAM_PX + 10)).toEqual(at(long, BODY_SEAM_PX + 10));
    }
    // The piece holds the longest box.
    expect(() => cutCostPiece(stretchCostBox(long, 5))).not.toThrow();
    expect(() => stretchCostBox(long, 6)).toThrow();
  });
});
