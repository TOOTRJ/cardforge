import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { frameManifestEntry } from "@/lib/frames/frame-url";
import { CC_TEMPLATES, REPRINT_RECIPE_OF, builtColors, describePrintRecipe, oldFramePairLayers, reprintPrintRecipe, seventhPrintRecipe } from "@/scripts/lib/cc-frames.mjs";
import { cutMaps, stretchRange } from "@/scripts/lib/print-cut.mjs";
import { SEVENTH_BOX_BY_COLOUR, SEVENTH_EDGES, cutBetween } from "@/scripts/lib/seventh-1997.mjs";
import { REPRINT_AS_DRAWN, REPRINT_TONES, reprintCut, reprintEdgesFor } from "@/scripts/lib/seventh-reprint.mjs";
import { bucketMaster, haveBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// The 1997 frame's 2021+ reprint look (TODO 4.10e; scripts/lib/seventh-
// reprint.mjs, built by scripts/import-cc-frames.mjs): Card Conjurer's
// Seventh drawing re-cut onto the 2024 reprints, as drawn but for blue, black,
// gold and the basic lands' boxes, which are toned onto them. The recipe half
// runs everywhere; the master half reads the published masters
// (FRAMES_BUILD_DIR, else .frames-build; CI fetches them) and skips without.
// ---------------------------------------------------------------------------

type Def = { colors: Record<string, { src?: string; built?: string }[]>; printRecipe: (k: string) => unknown; builtSideRecipe?: (k: string, c: string) => unknown; workSize?: unknown };
const defs = CC_TEMPLATES as unknown as Record<string, Def>;
const SEVENTH = "img/frames/seventh/regular";
const PAIRS = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"];
type Recipe = { cut: { y: number[][]; xUpper: number[][]; xLower: number[][] }; tones?: Record<string, { from: number[]; to: number[]; k?: number }>; byColour?: boolean; regionsOnly?: boolean; rings?: string };

describe("the reprint recipes", () => {
  it("builds the spell frame's eight keys and the land frame's seven plus its ten pairs, every one from the Seventh pack", () => {
    expect(builtColors(defs.retroreprint as never).sort()).toEqual(["a", "b", "c", "g", "m", "r", "u", "w"]);
    expect(builtColors(defs.retrolandreprint as never).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w", ...PAIRS].sort());
    expect(REPRINT_RECIPE_OF.retroreprint).toEqual({ w: "w", u: "u", b: "b", r: "r", g: "g", m: "m", a: "a", c: "c" });
    expect(REPRINT_RECIPE_OF.retrolandreprint).toEqual({ w: "wl", u: "ul", b: "bl", r: "rl", g: "gl", c: "l", m: "ml" });
    // `c` is the pack's 2024 COLOURLESS frame, `a` its artifact frame; gold is
    // the pack's own drawing (the originals' retro/m keeps the MSE artwork).
    expect(defs.retroreprint.colors.c.map((l) => l.src)).toEqual([`${SEVENTH}/c.png`]);
    expect(defs.retroreprint.colors.a.map((l) => l.src)).toEqual([`${SEVENTH}/a.png`]);
    expect(defs.retroreprint.colors.m.map((l) => l.src)).toEqual([`${SEVENTH}/m.png`]);
    // c.png is drawn at 2010 × 2814: worked at the master's size.
    expect(defs.retroreprint.workSize).toEqual({ width: 1500, height: 2100 });
    for (const pair of PAIRS) expect(defs.retrolandreprint.colors[pair], pair).toEqual(oldFramePairLayers("retroland", pair));
    expect(() => reprintPrintRecipe("retro", "w")).toThrow(/no reprint master/);
  });

  it("re-cuts every key onto the 2024 reprints: one outer frame and art window, the key's own text box", () => {
    for (const recipe of ["w", "u", "b", "r", "g", "m", "a", "c", "l", "wl", "ul", "bl", "rl", "gl", "ml"]) {
      const cut = reprintCut(recipe) as Recipe["cut"];
      expect(cut, recipe).toEqual(cutBetween(SEVENTH_EDGES, reprintEdgesFor(recipe)));
      const e = reprintEdgesFor(recipe);
      // The frame centred where the originals' is (749.7 px), its left side
      // 9 px left of the drawing's, the art window 7.7 px — the drawing's one
      // misfit on the reprints.
      expect((e["outer-L"] + e["outer-R"]) / 2, recipe).toBeCloseTo(749.71, 1);
      expect(SEVENTH_EDGES["outer-L"] - e["outer-L"], recipe).toBeCloseTo(9.1, 1);
      expect(SEVENTH_EDGES["art-L"] - e["art-L"], recipe).toBeCloseTo(7.73, 1);
      // A gentle re-cut, but where a box differs from the drawing's one line:
      // blue's, 9 px deeper and 5 px wider, squeezes the footer 5 % and the
      // frame right of it 7.5 %; the lands' boxes, 16 px wider, squeeze
      // their side strips 8.5 %; green's plank (no drawn line: its box is
      // cut by colour, as the originals' 4.10a recipe does) 11.5 px narrower
      // on the right stretches that strip 12.7 %.
      for (const axis of [cut.y, cut.xUpper, cut.xLower]) {
        const { min, max } = stretchRange(axis);
        expect(min, recipe).toBeGreaterThan(0.9);
        expect(max, recipe).toBeLessThan(1.13);
      }
      expect(() => cutMaps(cut, 1500, 2100)).not.toThrow();
    }
  });

  it("tones blue, black, gold and the basic boxes only — the rest as drawn — the drawing's texture kept", () => {
    expect(Object.keys(REPRINT_TONES).sort()).toEqual(["b", "bl", "gl", "m", "rl", "u", "ul", "wl"]);
    for (const [key, recipe] of Object.entries(REPRINT_RECIPE_OF.retroreprint)) {
      const r = reprintPrintRecipe("retroreprint", key) as Recipe;
      expect(Boolean(r.tones), key).toBe(["u", "b", "m"].includes(recipe));
      if (r.tones) {
        expect(r.tones.body.k, key).toBe(1);
        expect(r.tones.text.k, key).toBe(1);
        expect(r.byColour, key).toBe(SEVENTH_BOX_BY_COLOUR.includes(recipe));
      }
      expect(r.regionsOnly, key).toBeUndefined();
    }
    for (const key of ["w", "r", "g", "a", "c", "l", "ml"]) expect(REPRINT_AS_DRAWN, key).toContain(key);
    // The land frame: its regions read for the pairs (the rings their own,
    // as retroland's), the basic boxes' text alone moved.
    for (const key of ["c", "w", "u", "b", "r", "g", "m"]) {
      const r = reprintPrintRecipe("retrolandreprint", key) as Recipe;
      expect(r.regionsOnly, key).toBe(true);
      expect(r.rings, key).toBe(`${SEVENTH}/pinline.svg`);
      if (key === "c" || key === "m") expect(r.tones, key).toBeUndefined();
      else {
        const moved = Object.entries(r.tones!).filter(([, t]) => JSON.stringify(t.from) !== JSON.stringify(t.to));
        expect(moved.map(([name]) => name), key).toEqual(["text"]);
      }
    }
    // A pair's side: the coloured land on the PLAIN land's cut, its own tone.
    const side = defs.retrolandreprint.builtSideRecipe!("u", "c") as Recipe;
    expect(side.cut).toEqual((reprintPrintRecipe("retrolandreprint", "c") as Recipe).cut);
    expect(side.tones).toEqual((reprintPrintRecipe("retrolandreprint", "u") as Recipe).tones);
    // The originals' recipes are untouched.
    expect((seventhPrintRecipe("retro", "w") as Recipe).tones).toBeDefined();
    expect(describePrintRecipe(reprintPrintRecipe("retrolandreprint", "c"))).toHaveProperty("regions");
  });
});

const MASTERS = [
  ...["w", "u", "b", "r", "g", "m", "a", "c"].map((k) => `retroreprint/${k}.png`),
  ...["w", "u", "b", "r", "g", "m", "c", ...PAIRS].map((k) => `retrolandreprint/${k}.png`),
];

describe.skipIf(!haveBucketMasters(MASTERS))("the published reprint masters", () => {
  it("are listed in the manifest at 1500 × 2100, each with its WebP twin", () => {
    for (const key of MASTERS) {
      expect(frameManifestEntry(`/frames/${key}`), key).toMatchObject({ width: 1500, height: 2100 });
      expect(frameManifestEntry(`/frames/${key.replace(/\.png$/, ".webp")}`), key).not.toBeNull();
    }
  });

  it("open the art window the profile's slot covers: 174–1328 × 211–1136 px on every key (the colourless frame's left edge 1 px in)", async () => {
    for (const key of MASTERS) {
      const { data, info } = await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let x0 = info.width, x1 = 0, y0 = info.height, y1 = 0;
      for (let y = 300; y < 1800; y += 1) {
        for (let x = 0; x < info.width; x += 1) {
          if (data[(y * info.width + x) * 4 + 3] >= 16) continue;
          if (y > 1150) continue;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
        }
      }
      for (let y = 0; y < info.height; y += 1) if (data[(y * info.width + 750) * 4 + 3] < 16) { y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
      expect([x0, x1, y0, y1], key).toEqual([key === "retroreprint/c.png" ? 175 : 174, 1328, 211, 1136]);
    }
  });
});
