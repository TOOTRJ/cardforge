import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  DARK_RATIO,
  DFC_WALKER_TEMPLATES,
  H,
  NOTCH_RECT,
  NOTCH_WASH,
  PLANESWALKER_GLYPH,
  RIDER_SIZE,
  SPARK_DISC_TINTS,
  SPARK_GLYPH,
  SPARK_RIDER_KEYS,
  V_DISC,
  W,
  WALKER_KEYS,
  WALKER_PAIR_KEYS,
  WELL_RECT,
  applyMap,
  composeRider,
  darkGains,
  glyphBoxCanvas,
  graftMap,
  mirrorRect,
  mirrorX,
  seamCount,
  toneThroughMask,
  washNotch,
} from "@/scripts/lib/dfc-walker.mjs";
import { DFC_BACK_TONES } from "@/scripts/lib/cc-frames.mjs";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";
import { DFC_ICON_PRINT_KEYS, SPARK_RIDER_COLOR_KEYS } from "@/lib/cards/dfc-icons";
import { DFC_ICON_RIDER, DFC_WALKER_ICON_RIDER, getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 5.13b — the transform planeswalker bodies' masters and the spark
// family's re-cut riders (scripts/build-dfc-walker-frames.mjs, the recipe in
// scripts/lib/dfc-walker.mjs): the pixel functions on synthetic canvases,
// the recipe's keys and the published objects, and — where a local copy of
// the published masters exists (FRAMES_BUILD_DIR, .frames-cache or
// .frames-build, at the manifest's sha256) — the masters themselves: m15pw's
// pixels wherever the recipe changes nothing, the well and the notch where
// Card Conjurer puts them, the dark bars darker, the WebP's alpha the PNG's.
// ---------------------------------------------------------------------------

type Entry = { sha256: string; width: number; height: number };
const files = (manifestJson as { files: Record<string, Entry> }).files;
const sources = sourcesJson as unknown as Record<string, { converter?: string; source?: string; colors?: Record<string, unknown> }>;
const TEMPLATES = Object.keys(DFC_WALKER_TEMPLATES);
const DIRS = [process.env.FRAMES_BUILD_DIR, ".frames-cache", ".frames-build"].filter(Boolean).map((d) => path.resolve(d as string));

/** A local copy of a published object at the manifest's sha256, or null. */
function local(key: string): string | null {
  const want = files[key]?.sha256;
  if (!want) return null;
  for (const dir of DIRS) {
    const file = path.join(dir, key);
    if (fs.existsSync(file) && createHash("sha256").update(fs.readFileSync(file)).digest("hex") === want) return file;
  }
  return null;
}
const raw = async (file: string) => sharp(file).ensureAlpha().raw().toBuffer();
const lum = (b: Buffer, o: number) => 0.2126 * b[o] + 0.7152 * b[o + 1] + 0.0722 * b[o + 2];

const canvas = (rgba: [number, number, number, number]) => {
  const b = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) b.set(rgba, i * 4);
  return b;
};
const at = (b: Buffer, x: number, y: number) => [...b.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];

describe("the recipe", () => {
  it("builds four bodies in w u b r g m — no colourless or artifact walker double-faced card was printed", () => {
    expect(TEMPLATES).toEqual(["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"]);
    expect(WALKER_KEYS).toEqual(["w", "u", "b", "r", "g", "m"]);
    for (const t of TEMPLATES) {
      for (const key of WALKER_KEYS) {
        for (const ext of ["png", "webp"]) {
          const entry = files[`${t}/${key}.${ext}`];
          expect(entry, `${t}/${key}.${ext}`).toBeDefined();
          expect([entry.width, entry.height]).toEqual([W, H]);
        }
      }
      for (const key of ["c", "a"]) expect(files[`${t}/${key}.png`], `${t}/${key}`).toBeUndefined();
      expect(sources[t]?.converter, t).toBe("scripts/build-dfc-walker-frames.mjs");
      expect(sources[t]?.source, t).toBe("pipglyph");
      // …and the ten split pairs (TODO 5.13g, tests/unit/frames/walker-dfc-pair-masters.test.ts).
      expect(Object.keys(sources[t]?.colors ?? {}).sort(), t).toEqual([...WALKER_KEYS, ...WALKER_PAIR_KEYS].sort());
    }
  });

  it("each piece where it belongs: the well on the left-well bodies, the notch on the front alone, the dark bars on the two dark backs, the ▼ well on the ▼ back", () => {
    expect(DFC_WALKER_TEMPLATES.m15pwdfcfront).toMatchObject({ well: true, notch: true, dark: null, vWell: false, ownShield: true });
    expect(DFC_WALKER_TEMPLATES.m15pwdfcbackspark).toMatchObject({ well: true, notch: false, dark: null, vWell: false, ownShield: false });
    expect(DFC_WALKER_TEMPLATES.m15pwdfcbackleft).toMatchObject({ well: true, notch: false, dark: "left", vWell: false, ownShield: false });
    expect(DFC_WALKER_TEMPLATES.m15pwdfcback).toMatchObject({ well: false, notch: false, dark: "right", vWell: true, ownShield: false });
    // Each body's dfc block agrees with its masters.
    expect(getFrameProfile("m15pwdfcfront").dfc).toEqual({ layout: "transform", role: "front", well: "left", walker: true });
    expect(getFrameProfile("m15pwdfcbackspark").dfc).toEqual({ layout: "transform", role: "back", well: "left", walker: true });
    expect(getFrameProfile("m15pwdfcbackleft").dfc).toEqual({ layout: "transform", role: "back", well: "left", walker: true });
    expect(getFrameProfile("m15pwdfcback").dfc).toEqual({ layout: "transform", role: "back", well: "right", walker: true });
  });

  it("only the front publishes a shield of its own (a back's cut is m15pw's to the byte, which its profile draws)", () => {
    for (const key of WALKER_KEYS) {
      expect(files[`m15pwdfcfront/loyalty/${key}.png`], key).toBeDefined();
      for (const t of ["m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"]) expect(files[`${t}/loyalty/${key}.png`], `${t}/${key}`).toBeUndefined();
    }
    expect(getFrameProfile("m15pwdfcfront").loyalty?.plateAssetPathTemplate).toBe("/frames/m15pwdfcfront/loyalty/{color}.png");
    for (const t of ["m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"]) {
      expect(getFrameProfile(t).loyalty?.plateAssetPathTemplate, t).toBe(getFrameProfile("m15pw").loyalty?.plateAssetPathTemplate);
    }
  });

  it("the dark gains are Card Conjurer's own dark ratio times the transform backs' bars tone onto print", () => {
    for (const key of WALKER_KEYS) {
      const gains = darkGains(key, DFC_BACK_TONES[key as keyof typeof DFC_BACK_TONES].bars);
      expect(gains).toHaveLength(3);
      gains.forEach((g: number, c: number) => expect(g).toBeCloseTo(DARK_RATIO[key as keyof typeof DARK_RATIO][c] * DFC_BACK_TONES[key as keyof typeof DFC_BACK_TONES].bars, 12));
      for (const g of gains) expect(g).toBeGreaterThan(0.1);
      for (const g of gains) expect(g).toBeLessThan(1);
    }
    expect(() => darkGains("c", 1)).toThrow();
  });

  it("the ▼ disc moves straight up onto the mirrored well (the walker's title bar 27.5 px above M15's)", () => {
    expect(V_DISC.from[0]).toBe(V_DISC.centre[0]);
    expect(V_DISC.from[1] - V_DISC.centre[1]).toBe(27.5);
    // The mirrored front well's disc centre: Card Conjurer's (143.5, 133.5).
    expect(W - 1 - V_DISC.centre[0]).toBe(143.5);
  });
});

describe("the pixel functions", () => {
  it("graftMap takes the front's pixels where it differs from the regular frame, dilated, inside the rect only, never over the base's corner cut", () => {
    const regular = canvas([10, 20, 30, 255]);
    const front = Buffer.from(regular);
    // A 4 × 4 difference in the well rect and one outside it.
    for (let y = 100; y < 104; y++) for (let x = 100; x < 104; x++) front.set([200, 200, 200, 255], (y * W + x) * 4);
    front.set([200, 200, 200, 255], (1000 * W + 1000) * 4);
    // A difference of 6 levels is no difference.
    front.set([16, 20, 30, 255], (120 * W + 120) * 4);
    const base = Buffer.from(regular);
    base.set([0, 0, 0, 0], (98 * W + 98) * 4); // a "corner cut" pixel of the base
    const map = graftMap(front, regular, base, WELL_RECT);
    expect(map[101 * W + 101]).toBe(1);
    expect(map[97 * W + 97]).toBe(1); // dilated 3 px
    expect(map[96 * W + 96]).toBe(0);
    expect(map[98 * W + 98]).toBe(0); // the base's own cut kept
    expect(map[1000 * W + 1000]).toBe(0); // outside the rect
    expect(map[120 * W + 120]).toBe(0);
    const out = Buffer.from(base);
    expect(applyMap(out, front, map)).toBeGreaterThan(16);
    expect(at(out, 101, 101)).toEqual([200, 200, 200, 255]);
    expect(at(out, 98, 98)).toEqual([0, 0, 0, 0]);
  });

  it("toneThroughMask multiplies the colour through the mask's alpha, alpha untouched", () => {
    const out = canvas([200, 100, 50, 255]);
    const mask = canvas([0, 0, 0, 0]);
    mask.set([255, 255, 255, 255], (10 * W + 10) * 4);
    mask.set([255, 255, 255, 128], (10 * W + 11) * 4);
    toneThroughMask(out, mask, [0.5, 0.5, 0.5]);
    expect(at(out, 10, 10)).toEqual([100, 50, 25, 255]);
    expect(at(out, 11, 10)[0]).toBeGreaterThan(100);
    expect(at(out, 11, 10)[0]).toBeLessThan(200);
    expect(at(out, 12, 10)).toEqual([200, 100, 50, 255]);
  });

  it("washNotch paints the box's wash on the rows where the front cuts the window into the point, from the stripes' end, under the front's own edge", () => {
    const base = canvas([0, 0, 0, 255]);
    base.set([0, 0, 0, 0], (1800 * W + 1382) * 4); // m15pw's own window edge (the art bare)
    base.set([0, 0, 0, 0], (1700 * W + 1382) * 4); // …on a row the point doesn't reach
    const out = Buffer.from(base);
    out.set([0, 0, 0, 0], (1800 * W + 1405) * 4); // the window cut into the point
    out.set([255, 0, 0, 128], (1800 * W + 1406) * 4); // an anti-aliased edge
    out.set([0, 0, 0, 0], (1800 * W + 1379) * 4); // the stripes' own column: left alone
    out.set([0, 0, 0, 0], (100 * W + 100) * 4); // outside the notch: left alone
    expect(washNotch(out, base)).toBe(3);
    expect(at(out, 1405, 1800)).toEqual([...NOTCH_WASH.rgb, Math.round(NOTCH_WASH.alpha * 255)]);
    expect(at(out, 1382, 1800)).toEqual([...NOTCH_WASH.rgb, Math.round(NOTCH_WASH.alpha * 255)]);
    const edge = at(out, 1406, 1800);
    expect(edge[3]).toBeGreaterThan(128);
    expect(edge[0]).toBeGreaterThan(edge[1]);
    expect(at(out, 1379, 1800)).toEqual([0, 0, 0, 0]);
    expect(at(out, 1382, 1700)).toEqual([0, 0, 0, 0]);
    expect(at(out, 100, 100)).toEqual([0, 0, 0, 0]);
  });

  it("mirrorX and mirrorRect mirror left ↔ right", () => {
    const b = canvas([0, 0, 0, 255]);
    b.set([9, 8, 7, 255], (5 * W + 3) * 4);
    expect(at(mirrorX(b), W - 1 - 3, 5)).toEqual([9, 8, 7, 255]);
    expect(mirrorRect({ x0: 40, y0: 1, x1: 250, y1: 2 })).toEqual({ x0: W - 250, y0: 1, x1: W - 40, y1: 2 });
  });

  it("seamCount finds a step the graft made, never the base's own edge", () => {
    const base = canvas([100, 100, 100, 255]);
    const out = Buffer.from(base);
    const map = new Uint8Array(W * H);
    for (let y = 50; y < 60; y++) for (let x = 50; x < 60; x++) {
      map[y * W + x] = 1;
      out.set([250, 250, 250, 255], (y * W + x) * 4);
    }
    expect(seamCount(out, base, map)).toBeGreaterThan(0);
    // The same step where the base has it too: no seam.
    const edged = Buffer.from(out);
    expect(seamCount(out, edged, map)).toBe(0);
  });

  it("composeRider: the rider's disc alpha, a tinted inner disc, the white glyph", () => {
    const disc = new Uint8Array(RIDER_SIZE * RIDER_SIZE).fill(255);
    const glyph = { alpha: new Uint8Array(4).fill(255), w: 2, h: 2, left: 109, top: 109 };
    const out = composeRider({ disc, tint: [10, 20, 30], tintRadius: 52, glyph });
    const px = (x: number, y: number) => [...out.subarray((y * RIDER_SIZE + x) * 4, (y * RIDER_SIZE + x) * 4 + 4)];
    expect(px(110, 110)).toEqual([255, 255, 255, 255]); // the glyph
    expect(px(110, 60)).toEqual([10, 20, 30, 255]); // the tint (50 drawn px from the centre... 25 drawn)
    expect(px(110, 2)).toEqual([0, 0, 0, 255]); // the black line inside the ring
    const black = composeRider({ disc, tint: null, glyph });
    expect([...black.subarray((60 * RIDER_SIZE + 110) * 4, (60 * RIDER_SIZE + 110) * 4 + 4)]).toEqual([0, 0, 0, 255]);
  });

  it("the glyph boxes are print's (the spark ~18 % smaller each way than Card Conjurer's; the planeswalker ~30 % less area)", () => {
    expect(glyphBoxCanvas(SPARK_GLYPH)).toEqual({ w: 135, h: 124, left: 43, top: 60 });
    expect(glyphBoxCanvas(PLANESWALKER_GLYPH)).toEqual({ w: 128, h: 160, left: 48, top: 35 });
  });
});

describe("the riders (owner Q7)", () => {
  it("the spark per colour key and the planeswalker at print's size, all published, on the rider slots of every body that draws the family", () => {
    expect([...SPARK_RIDER_KEYS]).toEqual([...SPARK_RIDER_COLOR_KEYS]);
    expect(Object.keys(SPARK_DISC_TINTS)).toEqual([...SPARK_RIDER_COLOR_KEYS]);
    for (const key of DFC_ICON_PRINT_KEYS) {
      for (const ext of ["png", "webp"]) {
        const entry = files[`dfcicon/${key}.${ext}`];
        expect(entry, `dfcicon/${key}.${ext}`).toBeDefined();
        expect([entry.width, entry.height]).toEqual([RIDER_SIZE, RIDER_SIZE]);
      }
    }
    for (const slot of [DFC_ICON_RIDER, DFC_WALKER_ICON_RIDER]) {
      for (const key of DFC_ICON_PRINT_KEYS) expect(slot.keys, key).toContain(key);
    }
    expect(sources["dfcicon/spark"]?.converter).toBe("scripts/build-dfc-walker-frames.mjs");
    expect(Object.keys(sources["dfcicon/spark"]?.colors ?? {})).toEqual([...SPARK_RIDER_COLOR_KEYS]);
    expect(sources["dfcicon/planeswalker"]?.converter).toBe("scripts/build-dfc-walker-frames.mjs");
    expect(Object.keys(sources["dfcicon/planeswalker"]?.colors ?? {})).toEqual(["print"]);
  });

  it("the walker rider is the M15 rider 27.6 px up (the walker's title bar), the same size", () => {
    expect(DFC_WALKER_ICON_RIDER.rect.leftPct).toBe(DFC_ICON_RIDER.rect.leftPct);
    expect(DFC_WALKER_ICON_RIDER.rect.widthPct).toBe(DFC_ICON_RIDER.rect.widthPct);
    expect(DFC_WALKER_ICON_RIDER.rect.heightPct).toBe(DFC_ICON_RIDER.rect.heightPct);
    expect((DFC_ICON_RIDER.rect.topPct - DFC_WALKER_ICON_RIDER.rect.topPct) * 21).toBeCloseTo(27.6, 9);
  });

  it.runIf(Boolean(local("dfcicon/spark/w.png")))("each published spark is toned to its colour inside the black line, its glyph white", async () => {
    for (const key of SPARK_RIDER_COLOR_KEYS) {
      const b = await raw(local(`dfcicon/spark/${key}.png`)!);
      const o = (30 * RIDER_SIZE + 110) * 4; // above the glyph, inside the tint
      expect([b[o], b[o + 1], b[o + 2]], key).toEqual([...SPARK_DISC_TINTS[key as keyof typeof SPARK_DISC_TINTS]]);
      const c = (150 * RIDER_SIZE + 110) * 4; // the glyph's fan
      expect(lum(b, c), key).toBeGreaterThan(240);
    }
  });
});

const masters = TEMPLATES.flatMap((t) => WALKER_KEYS.map((key) => ({ t, key, file: local(`${t}/${key}.png`), pw: local(`m15pw/${key}.png`) })));
const available = masters.filter((m) => m.file && m.pw);

describe.runIf(available.length > 0)("the published masters", () => {
  it.each(available)("$t/$key: m15pw's pixels outside the pieces, the pieces where Card Conjurer puts them", async ({ t, key, file, pw }) => {
    const def = DFC_WALKER_TEMPLATES[t as keyof typeof DFC_WALKER_TEMPLATES];
    const out = await raw(file!);
    const base = await raw(pw!);
    // Outside the bars (above the title bar's outline… below the type bar),
    // the well, the notch and the ▼ well, every pixel is m15pw's.
    const wellRect = def.vWell ? mirrorRect(WELL_RECT) : WELL_RECT;
    const inRect = (x: number, y: number, r: { x0: number; y0: number; x1: number; y1: number }) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
    let changedOutside = 0;
    for (let y = 0; y < H; y += 3) {
      for (let x = 0; x < W; x += 3) {
        if ((def.well || def.vWell) && inRect(x, y, wellRect)) continue;
        if (def.notch && inRect(x, y, NOTCH_RECT)) continue;
        // The bars (the dark backs): the title bar 60–210, the type bar 1170–1310.
        if (def.dark && ((y >= 60 && y < 212) || (y >= 1168 && y < 1312))) continue;
        const o = (y * W + x) * 4;
        if (out[o] !== base[o] || out[o + 1] !== base[o + 1] || out[o + 2] !== base[o + 2] || out[o + 3] !== base[o + 3]) changedOutside += 1;
      }
    }
    expect(changedOutside).toBe(0);
    // The well's disc is black where Card Conjurer's walker well has it
    // (143.5, 133.5) — or its mirror (1355.5, 133.5) on the ▼ back.
    const wx = def.vWell ? 1355 : 143;
    if (def.well || def.vWell) {
      const o = (110 * W + wx) * 4; // inside the disc, above the ▼
      expect(lum(out, o), `${t}/${key} well`).toBeLessThan(20);
      // …inside its white ring (r ≈ 58).
      const ring = (133 * W + (def.vWell ? wx + 58 : wx - 58)) * 4;
      expect(lum(out, ring), `${t}/${key} ring`).toBeGreaterThan(230);
    } else {
      // No well: m15pw's bar there.
      expect(at(out, 143, 133)).toEqual(at(base, 143, 133));
    }
    // The ▼ in the ▼ well (white, its centre).
    if (def.vWell) expect(lum(out, (125 * W + 1356) * 4)).toBeGreaterThan(220);
    // The notch: the rim's point out into the border (1440, 1800 — black on
    // m15pw), on the front only.
    if (def.notch) expect(at(out, 1440, 1800)).not.toEqual(at(base, 1440, 1800));
    else expect(at(out, 1440, 1800)).toEqual(at(base, 1440, 1800));
    // The bars: darker on the dark backs, m15pw's on the light faces (the
    // title bar's face at x 700, the type bar's at x 700).
    for (const y of [150, 1250]) {
      const o = (y * W + 700) * 4;
      if (def.dark) expect(lum(out, o), `${t}/${key} bar ${y}`).toBeLessThan(lum(base, o) * 0.9);
      else expect(at(out, 700, y), `${t}/${key} bar ${y}`).toEqual(at(base, 700, y));
    }
    // The alpha is m15pw's everywhere but the notch: the front's window cut
    // into its point, washed with the box's first stripe (NOTCH_WASH — never
    // left bare, never fully clear).
    let alphaChanged = 0;
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        const o = (y * W + x) * 4 + 3;
        if (out[o] === base[o]) continue;
        if (def.notch && inRect(x, y, NOTCH_RECT)) {
          expect(out[o], `${x},${y}`).toBeGreaterThanOrEqual(Math.round(NOTCH_WASH.alpha * 255) - 1);
          continue;
        }
        alphaChanged += 1;
      }
    }
    expect(alphaChanged).toBe(0);
    if (def.notch) {
      // The wash in the point (1405, 1800): the stripe's cream, translucent.
      const o = (1800 * W + 1405) * 4;
      expect([out[o], out[o + 1], out[o + 2]]).toEqual([...NOTCH_WASH.rgb]);
      expect(out[o + 3]).toBe(Math.round(NOTCH_WASH.alpha * 255));
    }
  });

  it.each(available)("$t/$key: the WebP's alpha is the PNG's", async ({ t, key, file }) => {
    const webp = local(`${t}/${key}.webp`);
    if (!webp) return;
    const a = await raw(file!);
    const b = await raw(webp);
    let differs = 0;
    for (let i = 3; i < a.length; i += 4) if (a[i] !== b[i]) differs += 1;
    expect(differs).toBe(0);
  });
});
