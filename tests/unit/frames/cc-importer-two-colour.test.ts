import { describe, expect, it } from "vitest";
import {
  CC_TEMPLATES,
  CROWN_BAND,
  OUT_H,
  OUT_W,
  builtColors,
  compositeLayers,
  cropRows,
  describeLayer,
  pairMasterLayers,
  sourceFilesFor,
  toRgba8,
  twoColorRecipe,
} from "@/scripts/lib/cc-frames.mjs";
import { PAIR_RAMPS, TWO_COLOR_PAIRS, lerpLayers, rampMask, rampName } from "@/scripts/lib/pair-ramp.mjs";
import { TWO_COLOR_PAIRS as REGISTRY_PAIRS } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 4.6.0 — the Card Conjurer importer's two-colour and crown additions
// (scripts/lib/cc-frames.mjs), additive: nothing builds with them until
// 4.6a / 4.6b. Design 2026-09-29: every split ramp untilted (the prints
// measure 0.00 ± 0.36 %W; CC's maskRightHalf.png tilts +1.35 %W), a pair is
// a premultiplied lerp (CC's stacking doubles the crown's shadow over the
// art: α 160 against 99), a mixed cost prints gold-split, and the regions
// follow CC's cardFrameProperties.
// ---------------------------------------------------------------------------

/** The ramp's share of the second colour at x (card %), read off a mask row. */
function shareAt(mask: Buffer, width: number, pct: number): number {
  const x = Math.min(width - 1, Math.floor((pct / 100) * width));
  return mask[x * 4 + 3] / 255;
}

/** Where a mask row first reaches `level` (card %). */
function crossing(mask: Buffer, width: number, level: number): number {
  for (let x = 0; x < width; x += 1) if (mask[x * 4 + 3] / 255 >= level) return ((x + 0.5) / width) * 100;
  return 100;
}

function solid(width: number, height: number, [r, g, b, a]: [number, number, number, number]): Buffer {
  const out = Buffer.alloc(width * height * 4);
  for (let o = 0; o < out.length; o += 4) {
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = a;
  }
  return out;
}

describe("the untilted ramp", () => {
  it.each(Object.entries(PAIR_RAMPS))("%s: 10/50/90 within ±0.5 %%W of the formula, the same on every row", (_name, ramp) => {
    const [from, to] = ramp as [number, number];
    const mask = rampMask(OUT_W, 8, [from, to]);
    for (const level of [0.1, 0.5, 0.9]) {
      expect(Math.abs(crossing(mask, OUT_W, level) - (from + level * (to - from)))).toBeLessThanOrEqual(0.5);
    }
    // Tilt 0: every row is the first row.
    const row = mask.subarray(0, OUT_W * 4);
    for (let y = 1; y < 8; y += 1) expect(mask.subarray(y * OUT_W * 4, (y + 1) * OUT_W * 4).equals(row)).toBe(true);
    expect(shareAt(mask, OUT_W, from - 1)).toBe(0);
    expect(shareAt(mask, OUT_W, to + 1)).toBe(1);
  });

  it("the design's ramps, measured on the prints", () => {
    // Re-measured 2026-09-29 (the 4.6 review): a hybrid's frame band is
    // steeper than its pinline; the text box and the crown sit where the
    // prints put them once each pixel is de-shaded (pair-ramp.mjs).
    // …and the borderless FLOATING crown's own split, 40→60 (4.6f, wave 2a:
    // FDN's crowned borderless pairs, de-shaded — wider than the band's).
    // …and the borderless land's own, 39→61, for its pinline AND its box
    // (TODO 4.56: the prints split both where the pinline does, a little
    // wider than the spells').
    expect(PAIR_RAMPS).toEqual({
      pinline: [40, 60],
      frame: [44, 57],
      rules: [45, 57],
      crown: [45, 55],
      crownFloating: [40, 60],
      borderlessLand: [39, 61],
      // The old frames (TODO 4.6h; tests/unit/frames/old-frame-pair-masters.test.ts).
      gold2003Pinline: [25, 71, "smooth"],
      gold2003PinlineNarrow: [42, 59],
      gold2003Rules: [25, 73, "smooth"],
      land2003: [42, 59],
      land1997: [40, 60],
      m20Token: [40, 60],
      // The 2015 planeswalker's rim (the walker pairs, 2026-12-09).
      walkerRim: [44.5, 56.25],
      // The double-faced walker backs that split wide (TODO 5.13g).
      walkerDfcBackRim: [39.5, 61],
    });
    expect(rampName([45, 57])).toBe("procedural:ramp(45→57 %W)");
    expect(() => rampMask(10, 1, [50, 50])).toThrow();
  });
});

describe("the pair layer: a premultiplied lerp", () => {
  const ramp = rampMask(100, 1, [40, 60]);

  it("equals CC's stacking where both colours are opaque", () => {
    const left = solid(100, 1, [200, 30, 30, 255]);
    const right = solid(100, 1, [30, 30, 200, 255]);
    const lerped = lerpLayers(left, right, ramp);
    const stacked = toRgba8(
      compositeLayers([{ data: left }, { data: right, mask: ramp }], 100, 1),
    );
    for (let o = 0; o < lerped.length; o += 1) expect(Math.abs(lerped[o] - stacked[o])).toBeLessThanOrEqual(1);
  });

  it("keeps a translucent edge's alpha, where stacking raises it (the crown's shadow: 99, not 160)", () => {
    const shadow = 99;
    const left = solid(100, 1, [0, 0, 0, shadow]);
    const right = solid(100, 1, [0, 0, 0, shadow]);
    const lerped = lerpLayers(left, right, ramp);
    const stacked = toRgba8(compositeLayers([{ data: left }, { data: right, mask: ramp }], 100, 1));
    for (let x = 0; x < 100; x += 1) expect(lerped[x * 4 + 3]).toBe(shadow);
    expect(stacked[99 * 4 + 3]).toBe(160);
  });
});

describe("a layer through several masks", () => {
  it("multiplies their alphas — CC's intersection — and names them in provenance", () => {
    const data = solid(2, 1, [10, 20, 30, 255]);
    const half = solid(2, 1, [0, 0, 0, 128]);
    const quarter = solid(2, 1, [0, 0, 0, 64]);
    const out = compositeLayers([{ data, mask: [half, quarter] }], 2, 1);
    expect(out[3]).toBeCloseTo((128 / 255) * (64 / 255), 6);
    expect(describeLayer({ src: "img/frames/m15/new/u.png", mask: ["img/frames/m15/new/pinline.png", rampName([40, 60])] })).toBe(
      "img/frames/m15/new/u.png through img/frames/m15/new/pinline.png ∩ procedural:ramp(40→60 %W)",
    );
    // A ramp is no Card Conjurer file.
    const files = sourceFilesFor({
      colors: { m: [{ src: "a.png", mask: ["pinline.png", rampName([40, 60])] }] },
      notes: [],
    } as never);
    expect(files).toEqual(["a.png", "pinline.png"]);
  });
});

describe("twoColorRecipe — CC's cardFrameProperties, corrected", () => {
  it("the pairs are the registry's, first colour on the left", () => {
    expect([...TWO_COLOR_PAIRS]).toEqual([...REGISTRY_PAIRS]);
    for (const pair of TWO_COLOR_PAIRS) {
      const recipe = twoColorRecipe(pair, "split", "m15");
      expect([recipe.pinline.left, recipe.pinline.right]).toEqual(pair.split(""));
    }
    expect(() => twoColorRecipe("uw", "split", "m15")).toThrow();
  });

  it("gold-split: the gold frame and bars, a split pinline, text box and crown, the gold plate", () => {
    expect(twoColorRecipe("ur", "split", "m15")).toEqual({
      frame: { left: "m", right: null },
      pinline: { left: "u", right: "r", ramp: [40, 60] },
      rules: { left: "u", right: "r", ramp: [45, 57] },
      typeTitle: "m",
      pt: "m",
      crown: { left: "u", right: "r", ramp: [45, 55] },
    });
  });

  it("hybrid: the split outer frame, grey bars and the grey plate", () => {
    expect(twoColorRecipe("ur", "hybrid", "m15")).toEqual({
      frame: { left: "u", right: "r", ramp: [44, 57] },
      pinline: { left: "u", right: "r", ramp: [40, 60] },
      rules: { left: "u", right: "r", ramp: [45, 57] },
      typeTitle: "l",
      pt: "c",
      crown: { left: "u", right: "r", ramp: [45, 55] },
    });
  });

  it("a land: the land frame and bars, the split in land tints, no plate", () => {
    expect(twoColorRecipe("wu", "split", "land")).toEqual({
      frame: { left: "l", right: null },
      pinline: { left: "wl", right: "ul", ramp: [40, 60] },
      rules: { left: "wl", right: "ul", ramp: [45, 57] },
      typeTitle: "l",
      pt: null,
      crown: { left: "w", right: "u", ramp: [45, 55] },
    });
  });

  it("an artifact: the artifact frame, gold bars and plate — also for a hybrid cost (no hybrid artifact plate yet)", () => {
    const split = twoColorRecipe("gw", "split", "artifact");
    expect(split).toMatchObject({ frame: { left: "a", right: null }, typeTitle: "m", pt: "m" });
    expect(twoColorRecipe("gw", "hybrid", "artifact")).toEqual(split);
  });
});

describe("the crown band", () => {
  it("is CC's new crowns over the black cover, cropped to the rows the overlay covers", () => {
    expect(CROWN_BAND.rows).toBe(Math.ceil((OUT_H * 19.52) / 100));
    expect(CROWN_BAND.keys).toEqual(["w", "u", "b", "r", "g", "m", "a", "l", "c"]);
    expect(CROWN_BAND.crown).toEqual({ leftPct: 2.19, topPct: 1.88, widthPct: 95.62, heightPct: 17.52 });
    const img = solid(3, 5, [1, 2, 3, 255]);
    expect(cropRows(img, 3, 2).length).toBe(3 * 2 * 4);
  });
});

// ---------------------------------------------------------------------------
// TODO 4.6b — the pair masters the importer builds (pairMasterLayers): each
// template's pair masters are drawn the way its verified masters are, over
// the SAME Card Conjurer files (m15 / m15land: CC's whole image; m15artifact:
// regions only, like its coloured artifacts), each split region's two files
// blended across its untilted ramp.
// ---------------------------------------------------------------------------

const NEW = "img/frames/m15/new";
const PAIR = (l: string, r: string, ramp: [number, number], mask?: string) => ({
  src: `${NEW}/${l}.png`,
  right: `${NEW}/${r}.png`,
  ramp,
  ...(mask ? { mask: `${NEW}/${mask}.png` } : {}),
});
const WHOLE = (k: string, mask?: string) => ({ src: `${NEW}/${k}.png`, ...(mask ? { mask: `${NEW}/${mask}.png` } : {}) });

describe("pairMasterLayers — the pair masters, over the verified masters' files", () => {
  it("m15 gold-split: the whole gold image, the split text box and pinline over it (bars stay gold)", () => {
    expect(pairMasterLayers("ur", "split", "m15")).toEqual([
      WHOLE("m"),
      PAIR("u", "r", [45, 57], "rules"),
      PAIR("u", "r", [40, 60], "pinline"),
    ]);
  });

  it("m15 hybrid: the two colours' whole images across the frame ramp, grey bars, the split box and pinline", () => {
    expect(pairMasterLayers("ur", "hybrid", "m15")).toEqual([
      PAIR("u", "r", [44, 57]),
      PAIR("u", "r", [45, 57], "rules"),
      WHOLE("l", "title"),
      WHOLE("l", "type"),
      PAIR("u", "r", [40, 60], "pinline"),
    ]);
  });

  it("m15land: the land frame whole, the split in the two land tints", () => {
    expect(pairMasterLayers("wu", "split", "land")).toEqual([
      WHOLE("l"),
      PAIR("lw", "lu", [45, 57], "rules"),
      PAIR("lw", "lu", [40, 60], "pinline"),
    ]);
  });

  it("m15artifact: regions only, as its coloured artifacts — artifact frame + border, split box, gold bars, split pinline", () => {
    expect(pairMasterLayers("gw", "split", "artifact")).toEqual([
      WHOLE("a", "border"),
      WHOLE("a", "frame"),
      PAIR("g", "w", [45, 57], "rules"),
      WHOLE("m", "title"),
      WHOLE("m", "type"),
      PAIR("g", "w", [40, 60], "pinline"),
    ]);
    // Its mono coloured artifacts use the same masks in the same order.
    const artifactColors = CC_TEMPLATES.m15artifact.colors as Record<string, { mask?: string }[]>;
    expect(artifactColors.g.map((l) => l.mask)).toEqual(
      pairMasterLayers("gw", "split", "artifact").map((l: { mask?: string }) => l.mask),
    );
  });

  it("the templates build every pair of every dress their profile declares, in printed order", () => {
    const pairs = [...TWO_COLOR_PAIRS];
    expect(builtColors(CC_TEMPLATES.m15)).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((p) => `${p}-h`)]);
    expect(builtColors(CC_TEMPLATES.m15artifact)).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
    expect(builtColors(CC_TEMPLATES.m15land)).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
    expect(CC_TEMPLATES.m15.colors["gw-h"]).toEqual(pairMasterLayers("gw", "hybrid", "m15"));
    // The mono masters are untouched by the pair recipe.
    expect(CC_TEMPLATES.m15.colors.w).toEqual([WHOLE("w")]);
    // The borderless frames build theirs too (4.6f, wave 2a: the pinline
    // split, m15borderless's hybrid dress, and every master's crowned twin —
    // tests/unit/frames/legendary-masters.test.ts); no other template builds
    // a pair (the rest of wave 2 is 4.6f's).
    const twins = (keys: string[]) => keys.map((k) => `${k}-legendary`);
    const borderless = ["w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((p) => `${p}-h`)];
    expect(builtColors(CC_TEMPLATES.m15borderless)).toEqual([...borderless, ...twins(borderless)]);
    const artifact = ["w", "u", "b", "r", "g", "c", "m", ...pairs];
    expect(builtColors(CC_TEMPLATES.m15borderlessartifact)).toEqual([...artifact, ...twins(artifact)]);
    // The snow pair build the split dress only (4.6f, wave 2c; no hybrid
    // snow print exists) — tests/unit/frames/snow-pair-masters.test.ts.
    expect(builtColors(CC_TEMPLATES.m15snow)).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
    expect(builtColors(CC_TEMPLATES.m15snowland)).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
    // The borderless land builds its ten split pairs beside the monos (TODO
    // 4.56; no hybrid land, no crowned twin) —
    // tests/unit/frames/borderless-land-pair-masters.test.ts.
    expect(builtColors(CC_TEMPLATES.m15borderlessland)).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
    // …and the double-faced spell faces since 5.1d (tests/unit/frames/
    // dfc-crowns-pairs.test.ts); the land pair none.
    for (const [template, def] of Object.entries(CC_TEMPLATES)) {
      // …and the old frames' ten each, made of their own finished masters
      // (TODO 4.6h; tests/unit/frames/old-frame-pair-masters.test.ts).
      // (…and the 1997 land frame's reprint look's, TODO 4.10e, built as
      // retroland's — tests/unit/frames/retro-reprint-importer.test.ts.)
      if (["modern", "modernland", "retroland", "retrolandreprint"].includes(template)) {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the New Capenna Art Deco (TODO 4.11 wave 2): no pair, but every
      // master's crowned twin — its pack's 'Legendary Frame'
      // (tests/unit/frames/snc-art-deco-importer.test.ts).
      if (template === "sncartdeco") {
        const keys = ["w", "u", "b", "r", "g", "c", "m"];
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual([...keys, ...twins(keys)]);
        continue;
      }
      // …and the Vehicle frame's ten (TODO 4.5c): m15artifact's recipe over
      // the bronze frame (tests/unit/creator/vehicle-frame.test.ts).
      if (template === "m15vehicle") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the Universes Beyond frames (TODO 4.25): their M15 twins'
      // dresses over the UB pack's files.
      if (template === "m15ub") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((pair) => `${pair}-h`)]);
        continue;
      }
      // (…and the Universes Beyond Vehicle, a 4.25 follow-up: m15ubartifact's
      // split over the pack's bronze frame.)
      if (template === "m15ubartifact" || template === "m15ubland" || template === "m15ubvehicle") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the full-art tokens' ten each (TODO 4.48's central split;
      // tests/unit/frames/m20-token-anatomy-frames.test.ts).
      if (template.startsWith("m20token")) {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the adventure's twenty (TODO 4.6f): 4.6b's two dresses carried
      // onto the pack's own masks — each storybook page split about its own
      // centre (tests/unit/frames/adventure-crown-pairs.test.ts).
      if (template === "adventure") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((pair) => `${pair}-h`)]);
        continue;
      }
      // …and the Nyx dress's twenty (TODO 4.7): m15's two dresses over the
      // starfield masters (tests/unit/creator/nyx-frame.test.ts).
      if (template === "m15nyx") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(builtColors(CC_TEMPLATES.m15));
        continue;
      }
      // …and the extended-art frame's (TODO 4.7 follow-up, owner Round 63):
      // m15's two dresses over the extended pack, the land's split on its
      // land dress (tests/unit/frames/extended-art-importer.test.ts).
      if (template === "extendedart") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["a", "w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((pair) => `${pair}-h`)]);
        continue;
      }
      // …and the Class's ten (TODO 4.5e PR 2): 4.6b's split recipe carried
      // onto the class pack's own masks — the paper and the pinline split
      // (tests/unit/frames/class-case-importer.test.ts); the Case none.
      if (template === "class") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the Strixhaven Mystical Archive's ten (TODO 4.11 wave 2): the
      // gold frame with the two colours' lines through the pack's Pinline
      // masks (tests/unit/frames/mystical-archive-importer.test.ts).
      if (template === "mysticalarchive") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["a", "w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the 2015 planeswalker's twenty (the walker pairs, 2026-12-09):
      // the gold-split and hybrid dresses on the walker pack's own masks
      // (tests/unit/frames/walker-pair-masters.test.ts).
      if (template === "m15pw") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((pair) => `${pair}-h`)]);
        continue;
      }
      if (template === "extendedartland") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and their Universes Beyond dress (TODO 4.25): the same dresses over
      // the Universes Beyond extended pack (tests/unit/frames/ub-extended-art.test.ts).
      if (template === "extendedartub") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((pair) => `${pair}-h`)]);
        continue;
      }
      // (…and its Vehicle's extended-art dress, a 4.25 follow-up: the split
      // over the pack's bronze frame — tests/unit/creator/ub-extended-vehicle-frame.test.ts.)
      // (…and the regular extended-art Vehicle, TODO 4.5f: the same split
      // over the extended pack's bronze frame — tests/unit/creator/extended-vehicle-frame.test.ts.)
      if (template === "extendedartubland" || template === "extendedartubvehicle" || template === "extendedartvehicle") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and extended art's Nyx dress (TODO 4.72): the gold-split over the
      // gold starfield, no hybrid (tests/unit/frames/extended-nyx-snow.test.ts).
      if (template === "extendedartnyx") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the MKM dossier's ten (TODO 4.11 wave 2): the pack's two colour
      // frames lerped across print's ramp (tests/unit/frames/mkm-dossier-importer.test.ts);
      // …and the Doctor Who TARDIS's ten: its frames and braces lerped
      // (tests/unit/frames/who-tardis-importer.test.ts).
      if (template === "dossier" || template === "tardis") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the Ravnica City's ten (TODO 4.61): its colour frames lerped
      // across print's ramp under the gold parchment, `a` its artifact frame
      // (tests/unit/frames/ravnica-city-importer.test.ts).
      if (template === "ravnicacity") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["a", "w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the Dominaria United stained glass's ten (TODO 4.11 wave 2;
      // tests/unit/frames/stained-glass-importer.test.ts).
      if (template === "stainedglass") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the OTJ Breaking News' ten (TODO 4.11 wave 2): the pack's two
      // colour frames lerped across print's split, `a` its artifact frame
      // (tests/unit/frames/otp-breaking-news-importer.test.ts).
      if (template === "breakingnews") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["a", "w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the saga's ten (TODO 4.6f): 4.6b's gold-split carried onto the
      // pack's own masks, the ribbon in its two colours — no hybrid dress
      // (tests/unit/frames/saga-crown-pairs.test.ts).
      // (…and the textured saga's, TODO 4.5d: the same dress over the
      // textured files.)
      if (template === "saga" || template === "saganyx") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      // …and the Innistrad: Double Feature land's ten (TODO 5.9): the stone
      // with the pinline lerped between two land tints; its spell frame has
      // none (every two-colour DBL card prints gold), `a` its artifact frame
      // (tests/unit/frames/dbl-double-feature-importer.test.ts).
      if (template === "doublefeatureland") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      if (template === "doublefeature") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["a", "w", "u", "b", "r", "g", "c", "m"]);
        continue;
      }
      // …and the Modern Horizons 2 sketch's (TODO 4.67): both dresses on the
      // spell frame, the gold-bar split on its artifact dress, through the
      // pack's own masks (tests/unit/frames/mh2-sketch-importer.test.ts).
      if (template === "mh2sketch") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs, ...pairs.map((p) => `${p}-h`)]);
        continue;
      }
      if (template === "mh2sketchartifact") {
        expect(builtColors(def as Parameters<typeof builtColors>[0]), template).toEqual(["w", "u", "b", "r", "g", "c", "m", ...pairs]);
        continue;
      }
      if (["m15", "m15artifact", "m15land", "m15borderless", "m15borderlessartifact", "m15borderlessland", "m15snow", "m15snowland", "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15mdfcfront", "m15mdfcback"].includes(template)) continue;
      expect(Object.keys((def as { colors: object }).colors).filter((k) => k.length > 1), template).toEqual([]);
    }
  });

  it("provenance names both files and the ramp; the ramp is no source file", () => {
    expect(describeLayer(PAIR("u", "r", [40, 60], "pinline"))).toBe(
      `(${NEW}/u.png | ${NEW}/r.png across procedural:ramp(40→60 %W)) through ${NEW}/pinline.png`,
    );
    const files = sourceFilesFor({ colors: { ur: pairMasterLayers("ur", "hybrid", "m15") }, notes: [] } as never);
    expect(files).toEqual([`${NEW}/l.png`, `${NEW}/pinline.png`, `${NEW}/r.png`, `${NEW}/rules.png`, `${NEW}/title.png`, `${NEW}/type.png`, `${NEW}/u.png`]);
  });
});
