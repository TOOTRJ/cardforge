import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { M15PW_HOLO_STAMP, getFrameProfile } from "@/lib/cards/template-layout";
import { importedAnatomy, plateKeyFor, resolveFrameOverlays, resolveTwoColor } from "@/lib/cards/anatomy";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { WALKER_PAIR_PRINTINGS as printings } from "./walker-pair-printings";
import manifestJson from "@/lib/frames/frame-manifest.json";
import {
  CC_TEMPLATES,
  HOLO_STAMP_NOTCHES,
  WALKER_HYBRID_BAR_TONE,
  WALKER_PAIR_MASK,
  describeLayer,
  scaleRgbRgba8,
  sourceFilesFor,
  walkerFrameFile,
  walkerPairLayers,
} from "@/scripts/lib/cc-frames.mjs";
import { PAIR_RAMPS, TWO_COLOR_PAIRS, rampShare } from "@/scripts/lib/pair-ramp.mjs";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// The walker pairs (the prerequisite of TODO 5.13g; 2026-12-09): the
// two-colour pair masters of the 2015 planeswalker, `m15pw/<pair>`
// (gold-split) and `m15pw/<pair>-h` (hybrid), as the 316 two-colour
// black-bordered 2015-frame walker printings print them —
//   • gold-split: the gold master with its RIM (the pack's Pinline region:
//     round the bars, down the window and the ability box) split, the first
//     colour on the left, across the walker's own ramp (44.5 → 56.25 %W);
//   • hybrid (WAR #227–236): the two colour masters split WHOLE across the
//     same ramp (the frame field too), the bars the artifact walker's grey
//     lifted opaque and toned onto print;
//   • each pair paints its OWN shield (pairPlates: loyalty/<pair>.png) and,
//     on a rare, its own stamp notch (m15pwholostamp/<pair>);
//   • published, their provenance recorded, and — where local copies at the
//     manifest's sha256 are on disk (FRAMES_BUILD_DIR, CI) — their pixels
//     what the recipe says. design-backup/walker-pairs/ holds the print
//     readings (never in git).
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const PW = "img/frames/planeswalker/regular";
const MONO = ["w", "u", "b", "r", "g", "m", "c"] as const;
const HYBRID = TWO_COLOR_PAIRS.map((pair) => `${pair}-h`);

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}
const raw = async (bytes: Buffer) => (await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
const px = (buf: Buffer, width: number, x: number, y: number) => [...buf.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

/** A walker the pair applies to: two colours, the switch on. */
const walker = (cost: string) => ({
  colors: ["white", "blue"] as const,
  cost,
  cardType: "planeswalker",
  supertype: "Legendary",
  colorKey: "m",
  rarity: "rare",
});

describe("the recipe", () => {
  it("builds both dresses of every pair beside the seven one-colour masters, which keep their one layer", () => {
    const colors = CC_TEMPLATES.m15pw.colors as Record<string, unknown[]>;
    // (The importer's colour order: w u b r g c m.)
    expect(Object.keys(colors)).toEqual(["w", "u", "b", "r", "g", "c", "m", ...TWO_COLOR_PAIRS, ...HYBRID]);
    for (const key of MONO) expect(colors[key], key).toEqual([{ src: walkerFrameFile(key) }]);
    for (const pair of TWO_COLOR_PAIRS) {
      expect(colors[pair], pair).toEqual(walkerPairLayers(pair, "split"));
      expect(colors[`${pair}-h`], `${pair}-h`).toEqual(walkerPairLayers(pair, "hybrid"));
    }
    expect(walkerFrameFile("c")).toBe(`${PW}/planeswalkerFrameA.png`);
    expect(() => walkerPairLayers("wu", "land")).toThrow(/no land dress/);
    expect(() => walkerPairLayers("uw", "split")).toThrow(/not a pair/);
  });

  it("gold-split: the gold file whole, the rim through the pack's Pinline split across the walker's ramp", () => {
    expect(walkerPairLayers("ur", "split")).toEqual([
      { src: `${PW}/planeswalkerFrameM.png` },
      { src: `${PW}/planeswalkerFrameU.png`, right: `${PW}/planeswalkerFrameR.png`, ramp: [44.5, 56.25], mask: `${PW}/planeswalkerMaskPinline.png` },
    ]);
    expect(PAIR_RAMPS.walkerRim).toEqual([44.5, 56.25]);
    // The print readings: 10 / 50 / 90 % at 45.7 / 50.4 / 55.1 %W.
    const at = (share: number) => PAIR_RAMPS.walkerRim[0] + share * (PAIR_RAMPS.walkerRim[1] - PAIR_RAMPS.walkerRim[0]);
    expect([at(0.1), at(0.5), at(0.9)].map((v) => +v.toFixed(1))).toEqual([45.7, 50.4, 55.1]);
  });

  it("hybrid: the two colour files lerped whole across the same ramp, the artifact walker's bars lifted opaque and toned onto print's grey", () => {
    expect(walkerPairLayers("wb", "hybrid")).toEqual([
      { src: `${PW}/planeswalkerFrameW.png`, right: `${PW}/planeswalkerFrameB.png`, ramp: [44.5, 56.25] },
      { src: `${PW}/planeswalkerFrameA.png`, mask: WALKER_PAIR_MASK.title, gain: 255 / 191, rgbGain: [0.913, 0.886, 0.858] },
      { src: `${PW}/planeswalkerFrameA.png`, mask: WALKER_PAIR_MASK.type, gain: 255 / 191, rgbGain: [0.913, 0.886, 0.858] },
    ]);
    expect(WALKER_PAIR_MASK).toEqual({
      pinline: `${PW}/planeswalkerMaskPinline.png`,
      title: `${PW}/planeswalkerMaskTitle.png`,
      type: `${PW}/planeswalkerMaskType.png`,
    });
    // The artifact walker's bar (206,211,214 at α 191) toned onto the
    // prints' grey read in master terms (188,187,184).
    expect([206, 211, 214].map((v, i) => Math.round(v * WALKER_HYBRID_BAR_TONE.rgbGain[i]!))).toEqual([188, 187, 184]);
    // The bars' α 191 lifted to 1 (to the last float bit: 255 once rounded).
    expect(Math.round(Math.min(1, (191 / 255) * WALKER_HYBRID_BAR_TONE.lift) * 255)).toBe(255);
  });

  it("scaleRgbRgba8 multiplies the colour per channel and keeps the alpha", () => {
    const buf = Buffer.from([200, 100, 50, 191, 255, 255, 255, 0]);
    expect([...scaleRgbRgba8(buf, [0.5, 1, 2])]).toEqual([100, 100, 100, 191, 128, 255, 255, 0]);
    // A new buffer: the source is untouched.
    expect([...buf]).toEqual([200, 100, 50, 191, 255, 255, 255, 0]);
    expect(() => scaleRgbRgba8(buf, [1, 1] as never)).toThrow();
    expect(describeLayer(walkerPairLayers("wu", "hybrid")[1] as never)).toBe(
      `${PW}/planeswalkerFrameA.png with its colour × 0.913 / 0.886 / 0.858 through ${PW}/planeswalkerMaskTitle.png with its alpha ×1.3351 (clamped at 1)`,
    );
  });

  it("lists the masks as source files", () => {
    const files = sourceFilesFor(CC_TEMPLATES.m15pw);
    for (const file of Object.values(WALKER_PAIR_MASK)) expect(files, file).toContain(file);
  });
});

describe("the profile", () => {
  it("declares both dresses and the pairs' own shields on the m15pw entry only — no crown", () => {
    const profile = getFrameProfile("m15pw");
    expect(profile.twoColorMasters).toEqual(["split", "hybrid"]);
    expect(profile.pairPlates).toBe(true);
    expect(profile.twoColorForLands).toBeUndefined();
    expect((profile.overlays ?? []).some((slot) => slot.anatomy === "crown")).toBe(false);
    // The other walker bodies spread M15PW, never the entry: none gains pairs
    // here — but the double-faced walker bodies, which declare their OWN
    // split pairs since TODO 5.13g (tests/unit/frames/walker-dfc-pair-masters.test.ts).
    const DFC_WALKER_BODIES: readonly string[] = ["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback", "m15pwmdfcfront", "m15pwmdfcback"];
    for (const t of FRAME_TEMPLATE_VALUES) {
      if (t === "m15pw") continue;
      const p = getFrameProfile(t);
      if (p.loyalty?.plateAssetPathTemplate !== "/frames/m15pw/loyalty/{color}.png") continue;
      if (DFC_WALKER_BODIES.includes(t)) expect(p.twoColorMasters, t).toEqual(["split"]);
      else expect(p.twoColorMasters, t).toBeUndefined();
    }
  });

  it("a gold two-colour walker paints its pair master and its own shield; an all-hybrid one the hybrid's", () => {
    const profile = getFrameProfile("m15pw");
    const gold = resolveTwoColor(profile, { twoColor: true }, walker("{3}{W}{U}"));
    expect(gold).toEqual({ pair: "wu", dress: "split", masterKey: "wu", plateKey: "wu" });
    expect(plateKeyFor("m", gold, profile)).toBe("wu");
    const hybrid = resolveTwoColor(profile, { twoColor: true }, walker("{2}{W/U}"));
    expect(hybrid).toEqual({ pair: "wu", dress: "hybrid", masterKey: "wu-h", plateKey: "wu-h" });
    expect(plateKeyFor("m", hybrid, profile)).toBe("wu-h");
    // Off (a stored card names no switch): the gold master and the gold shield.
    expect(resolveTwoColor(profile, {}, walker("{3}{W}{U}"))).toBeNull();
    expect(plateKeyFor("m", null, profile)).toBe("m");
  });

  it("a rare's notch is the pair's in either dress (one piece per pair), the gold one with the switch off", () => {
    const profile = getFrameProfile("m15pw");
    const stampOf = (style: Record<string, unknown>, cost: string) =>
      resolveFrameOverlays(profile, { stamp: "auto", ...style }, walker(cost)).find((o) => o.anatomy === "holoStamp")?.key;
    expect(stampOf({ twoColor: true }, "{3}{W}{U}")).toBe("wu");
    expect(stampOf({ twoColor: true }, "{2}{W/U}")).toBe("wu");
    expect(stampOf({}, "{3}{W}{U}")).toBe("m");
  });

  it("the notch slot's keys are the importer's: the colour keys and the ten pairs, each pair tinted per column off its gold-split master, checked against its hybrid one", () => {
    const notch = HOLO_STAMP_NOTCHES.m15pwholostamp as {
      keys: string[];
      barOf: Record<string, string>;
      rampKeys: string[];
      barSharedBy: Record<string, string[]>;
    };
    expect([...M15PW_HOLO_STAMP.keys]).toEqual(notch.keys);
    expect(notch.keys).toEqual([...MONO, ...TWO_COLOR_PAIRS]);
    expect(notch.rampKeys).toEqual([...TWO_COLOR_PAIRS]);
    for (const pair of TWO_COLOR_PAIRS) {
      expect(notch.barOf[pair], pair).toBe(`m15pw/${pair}`);
      expect(notch.barSharedBy[pair], pair).toEqual([`m15pw/${pair}-h`]);
    }
  });
});

describe("imports follow the printing", () => {
  const printing = (key: "war-211" | "war-231") => scryfallCardSchema.parse(printings[key]) as ScryfallCard;

  it("a gold two-colour walker (WAR #211 Ral, Storm Conduit) lands exact on m15pw with its pair and the switch on — drawn as the gold-split pair", () => {
    const patch = mapScryfallToFormPatch(printing("war-211"));
    expect(patch.frame_template).toBe("m15pw");
    expect(patch.frame_match).toMatchObject({ status: "exact", template: "m15pw" });
    expect(patch.frame_match?.gaps).toBeUndefined();
    expect(patch).toMatchObject({ color_pair: "ur", printed_two_color: true });
    const { style, colorIdentity } = importedAnatomy(patch, "m15pw");
    const look = resolveTwoColor(getFrameProfile("m15pw"), style, { colors: colorIdentity, cost: patch.cost ?? null, cardType: patch.card_type ?? null });
    expect(look).toMatchObject({ masterKey: "ur", plateKey: "ur" });
  });

  it("a hybrid one (WAR #231 Kaya, Bane of the Dead) lands exact and draws the hybrid pair", () => {
    const patch = mapScryfallToFormPatch(printing("war-231"));
    expect(patch.frame_match).toMatchObject({ status: "exact", template: "m15pw" });
    expect(patch).toMatchObject({ color_pair: "wb", printed_two_color: true });
    const { style, colorIdentity } = importedAnatomy(patch, "m15pw");
    const look = resolveTwoColor(getFrameProfile("m15pw"), style, { colors: colorIdentity, cost: patch.cost ?? null, cardType: patch.card_type ?? null });
    expect(look).toMatchObject({ masterKey: "wb-h", plateKey: "wb-h" });
  });
});

describe("published to the frames bucket", () => {
  it("lists every pair master, its shield and its notch, PNG and WebP, at their sizes", () => {
    for (const key of [...TWO_COLOR_PAIRS, ...HYBRID]) {
      for (const ext of ["png", "webp"]) {
        const master = REAL[`m15pw/${key}.${ext}`];
        expect(master, `m15pw/${key}.${ext}`).toBeDefined();
        expect([master!.width, master!.height]).toEqual([1500, 2100]);
        const shield = REAL[`m15pw/loyalty/${key}.${ext}`];
        expect(shield, `m15pw/loyalty/${key}.${ext}`).toBeDefined();
        expect([shield!.width, shield!.height]).toEqual([240, 154]);
      }
    }
    for (const pair of TWO_COLOR_PAIRS) {
      for (const ext of ["png", "webp"]) expect(REAL[`m15pwholostamp/${pair}.${ext}`], `m15pwholostamp/${pair}.${ext}`).toBeDefined();
    }
    // A hybrid notch is never published: one piece per pair serves both dresses.
    expect(Object.keys(REAL).filter((k) => /^m15pwholostamp\/[a-z]+-h\./.test(k))).toEqual([]);
  });

  it("records the recipe in provenance", () => {
    const provenance = JSON.parse(fs.readFileSync("lib/cards/frame-sources.json", "utf8"));
    const m15pw = provenance.m15pw;
    for (const key of [...TWO_COLOR_PAIRS, ...HYBRID]) {
      const [pair, h] = key.split("-");
      expect(m15pw.colors[key], key).toEqual(walkerPairLayers(pair, h ? "hybrid" : "split").map(describeLayer));
    }
    expect(m15pw.notes.join(" ")).toMatch(/two-colour pair masters \(the walker pairs/);
  });
});

// ---- the pixels (local copies at the manifest's sha256) -----------------------
const KEYS = [...MONO, ...TWO_COLOR_PAIRS, ...HYBRID];
const masters = Object.fromEntries(KEYS.map((k) => [k, published(`m15pw/${k}.png`)]));
const haveMasters = Object.values(masters).every((b) => b !== null);
const shields = Object.fromEntries([...TWO_COLOR_PAIRS, ...HYBRID].map((k) => [k, published(`m15pw/loyalty/${k}.png`)]));
const haveShields = Object.values(shields).every((b) => b !== null);

describe.skipIf(!haveMasters)("the published pair masters (set FRAMES_BUILD_DIR if skipped)", () => {
  const cache = new Map<string, Buffer>();
  const at = async (key: string) => {
    if (!cache.has(key)) cache.set(key, await raw(masters[key]!));
    const data = cache.get(key)!;
    return (x: number, y: number) => px(data, 1500, x, y);
  };

  it("gold-split: the frame field, both bars and the gold beside the rim are the gold master's; the rim and the ability box's rail the pair's two colours", async () => {
    const gold = await at("m");
    for (const pair of TWO_COLOR_PAIRS) {
      const [a, b] = pair.split("");
      const [p, ma, mb] = await Promise.all([at(pair), at(a!), at(b!)]);
      for (const [x, y, where] of [
        [76, 1000, "field left of the window"],
        [1424, 1000, "field right of the window"],
        [400, 120, "title bar"],
        [400, 1230, "type bar"],
      ] as const) {
        expect(p(x, y), `${pair} ${where}`).toEqual(gold(x, y));
      }
      // The rim beside the window, the rail beside the ability rows.
      expect(p(103, 1000), `${pair} left rim`).toEqual(ma(103, 1000));
      expect(p(1396, 1000), `${pair} right rim`).toEqual(mb(1396, 1000));
      expect(p(130, 1500), `${pair} rail`).toEqual(ma(130, 1500));
      // The rim over the title bar: the first colour left of the ramp, the second right of it.
      expect(p(600, 69), `${pair} top rim left`).toEqual(ma(600, 69));
      expect(p(900, 69), `${pair} top rim right`).toEqual(mb(900, 69));
    }
  }, 120_000);

  it("the rim splits where print splits it: each top-rim pixel the ramp's share of the second colour", async () => {
    for (const pair of TWO_COLOR_PAIRS) {
      const [a, b] = pair.split("");
      const [p, ma, mb] = await Promise.all([at(pair), at(a!), at(b!)]);
      for (let x = 660; x <= 850; x += 10) {
        const t = rampShare(((x + 0.5) / 1500) * 100, PAIR_RAMPS.walkerRim);
        const want = [0, 1, 2].map((c) => ma(x, 69)[c]! * (1 - t) + mb(x, 69)[c]! * t);
        const got = p(x, 69);
        for (let c = 0; c < 3; c += 1) expect(Math.abs(got[c]! - want[c]!), `${pair} x ${x}`).toBeLessThanOrEqual(1);
      }
    }
  }, 120_000);

  it("hybrid: the frame field and the rim the two colours', the bars opaque grey — the artifact walker's toned", async () => {
    const c = await at("c");
    for (const pair of TWO_COLOR_PAIRS) {
      const [a, b] = pair.split("");
      const [h, ma, mb] = await Promise.all([at(`${pair}-h`), at(a!), at(b!)]);
      expect(h(76, 1000), `${pair}-h field left`).toEqual(ma(76, 1000));
      expect(h(1424, 1000), `${pair}-h field right`).toEqual(mb(1424, 1000));
      expect(h(103, 1000), `${pair}-h left rim`).toEqual(ma(103, 1000));
      expect(h(1396, 1000), `${pair}-h right rim`).toEqual(mb(1396, 1000));
      for (const [x, y] of [[400, 120], [1100, 150], [400, 1230], [1000, 1260]] as const) {
        const grey = c(x, y);
        expect(grey[3], `c bar alpha ${x},${y}`).toBe(191);
        const want = [0, 1, 2].map((i) => Math.round(grey[i]! * WALKER_HYBRID_BAR_TONE.rgbGain[i]!));
        const got = h(x, y);
        expect(got[3], `${pair}-h bar alpha ${x},${y}`).toBe(255);
        for (let i = 0; i < 3; i += 1) expect(Math.abs(got[i]! - want[i]!), `${pair}-h bar ${x},${y}`).toBeLessThanOrEqual(1);
      }
    }
  }, 120_000);

  it("both dresses lay the same bottom rim under the notch (one notch piece per pair)", async () => {
    for (const pair of TWO_COLOR_PAIRS) {
      const [p, h] = await Promise.all([at(pair), at(`${pair}-h`)]);
      for (let x = 659; x < 841; x += 1) for (const y of [1932, 1933, 1934, 1935]) expect(h(x, y), `${pair} ${x},${y}`).toEqual(p(x, y));
    }
  }, 120_000);
});

describe.skipIf(!haveMasters || !haveShields)("the published pair shields (set FRAMES_BUILD_DIR if skipped)", () => {
  it("are cut out of their own pair master: the shield's face and rim the master's pixels", async () => {
    for (const key of [...TWO_COLOR_PAIRS, ...HYBRID]) {
      const [shield, master] = await Promise.all([raw(shields[key]!), raw(masters[key]!)]);
      // The shield box: 1194, 1841 + 240 × 154 (SHIELD_BOX).
      for (const [sx, sy] of [[120, 80], [40, 60], [200, 60], [120, 140]] as const) {
        const s = px(shield, 240, sx, sy);
        if (s[3] !== 255) continue;
        expect(s.slice(0, 3), `${key} ${sx},${sy}`).toEqual(px(master, 1500, 1194 + sx, 1841 + sy).slice(0, 3));
      }
    }
  }, 120_000);
});
