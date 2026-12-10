import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { plateKeyFor, resolveFrameOverlays, resolveTwoColor } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { WALKER_PAIR_MASK, walkerFrameFile, walkerPairLayers } from "@/scripts/lib/cc-frames.mjs";
import {
  CC_WALKER,
  NOTCH_RECT,
  PAIR_RAMP_OF,
  PAIR_RIM_PIECES,
  RIM_MASK_FEATHER,
  WALKER_PAIR_KEYS,
  WELL_RECT,
  mirrorRect,
  pairRimMask,
  pieceWeightAt,
} from "@/scripts/lib/dfc-walker.mjs";
import { PAIR_KEYS as MODAL_PAIR_KEYS, PAIR_RAMP_OF as MODAL_PAIR_RAMP_OF, isPairKey, toneKeyOf } from "@/scripts/lib/mdfc-walker.mjs";
import { PAIR_RAMPS, TWO_COLOR_PAIRS, rampShare } from "@/scripts/lib/pair-ramp.mjs";

// ---------------------------------------------------------------------------
// TODO 5.13g (2026-12-10): the two-colour PAIRS of the six double-faced
// walker bodies — print's gold dress on every two-colour walker DFC face
// (design-backup/walker-dfc-pairs: SOI / MID / V17 / INR Arlinn, V17 / INR
// Garruk, MH3's five, MOM Teferi, KHM Tibalt, each against the body's own
// masters):
//   • the TRANSFORM bodies: the walker pairs' recipe (walkerPairLayers, #892)
//     over each body's own published masters — the gold master whole, the
//     rim (the walker Pinline, the transform pack's own pinline in the
//     pieces' rects) split between the two colour masters: the first colour
//     round the left well, the second round the notch and the ▼ well;
//     split as the walker's rim on the front and the left backs, WIDE on
//     the ▼ back (PAIR_RAMPS.walkerDfcBackRim);
//   • the MODAL bodies: their own derivation over the m15pw gold-split pair
//     at the body's ramp with the modal pair master's gold housing (its rim
//     band the first colour) and gold strip;
//   • the split dress alone, each pair's own shield (pairPlates), the
//     front's pair notches;
//   • published, their provenance recorded, and — where local copies at the
//     manifest's sha256 are on disk (FRAMES_BUILD_DIR, CI) — their pixels
//     what the recipe says.
// ---------------------------------------------------------------------------

type Entry = { sha256: string; width: number; height: number };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const TRANSFORM = ["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"] as const;
const MODAL = ["m15pwmdfcfront", "m15pwmdfcback"] as const;
const BODIES = [...TRANSFORM, ...MODAL] as const;
const MONO = ["w", "u", "b", "r", "g", "m"] as const;
const PW = "img/frames/planeswalker";

/** A two-colour walker face, the switch on. */
const walker = (cost: string, colors: readonly string[] = ["white", "blue"]) => ({
  colors: colors as never,
  cost,
  cardType: "planeswalker",
  supertype: "Legendary",
  colorKey: "m",
  rarity: "rare",
});

describe("the recipe", () => {
  it("walkerPairLayers keeps the walker's own ramp and Pinline by default (m15pw's pairs unchanged) and takes a body's", () => {
    expect(walkerPairLayers("ur", "split")).toEqual([
      { src: walkerFrameFile("m") },
      { src: walkerFrameFile("u"), right: walkerFrameFile("r"), ramp: [44.5, 56.25], mask: WALKER_PAIR_MASK.pinline },
    ]);
    expect(walkerPairLayers("ur", "split", (k) => `m15pwdfcback/${k}`, { ramp: PAIR_RAMPS.walkerDfcBackRim, pinline: "rim" })).toEqual([
      { src: "m15pwdfcback/m" },
      { src: "m15pwdfcback/u", right: "m15pwdfcback/r", ramp: [39.5, 61], mask: "rim" },
    ]);
  });

  it("each body's rim splits across the ramp print measures on it", () => {
    expect(PAIR_RAMP_OF).toEqual({ m15pwdfcfront: "walkerRim", m15pwdfcbackspark: "walkerRim", m15pwdfcbackleft: "walkerRim", m15pwdfcback: "walkerDfcBackRim" });
    expect(MODAL_PAIR_RAMP_OF).toEqual({ m15pwmdfcfront: "walkerRim", m15pwmdfcback: "walkerDfcBackRim" });
    // The print readings (10 / 50 / 90 %W, each print pixel de-shaded between
    // the body's own two colour masters): the front 46.1 / 50.5 / 55.0, the
    // 2016–22 left back 45.2 / 49.6 / 54.9, the ▼ back 41.6 / 50.3 / 58.9,
    // the modal back (KHM #114, tall) 43.0 / 50.6 / 58.2.
    const at = (ramp: readonly number[], share: number) => ramp[0]! + share * (ramp[1]! - ramp[0]!);
    const read: [keyof typeof PAIR_RAMPS, number[], number][] = [
      ["walkerRim", [46.1, 50.5, 55.0], 1.0],
      ["walkerRim", [45.2, 49.6, 54.9], 1.0],
      ["walkerDfcBackRim", [41.6, 50.3, 58.9], 1.0],
      ["walkerDfcBackRim", [43.0, 50.6, 58.2], 1.5],
    ];
    for (const [name, measured, tolerance] of read) {
      [0.1, 0.5, 0.9].forEach((share, i) => expect(Math.abs(at(PAIR_RAMPS[name] as readonly number[], share) - measured[i]!), `${name} ${share}`).toBeLessThanOrEqual(tolerance));
    }
  });

  it("the rim's mask: the walker Pinline, the transform pack's own pinline inside each body's pieces' rects (mirrored for the ▼ back)", () => {
    expect(CC_WALKER.regularPinline).toBe(WALKER_PAIR_MASK.pinline);
    expect(CC_WALKER.pinline).toBe(`${PW}/transform/pinline.svg`);
    expect(CC_WALKER.pinlineFront).toBe(`${PW}/transform/pinlineFront.svg`);
    expect(PAIR_RIM_PIECES.m15pwdfcfront).toEqual({ mask: "pinlineFront", mirror: false, rects: [WELL_RECT, NOTCH_RECT] });
    expect(PAIR_RIM_PIECES.m15pwdfcbackspark).toEqual({ mask: "pinline", mirror: false, rects: [WELL_RECT] });
    expect(PAIR_RIM_PIECES.m15pwdfcbackleft).toEqual({ mask: "pinline", mirror: false, rects: [WELL_RECT] });
    expect(PAIR_RIM_PIECES.m15pwdfcback).toEqual({ mask: "pinline", mirror: true, rects: [mirrorRect(WELL_RECT)] });
    expect(mirrorRect(WELL_RECT)).toEqual({ x0: 1250, y0: 40, x1: 1460, y1: 264 });
  });

  it("the switch between the two masks is feathered from each rect's edge", () => {
    const rects = [WELL_RECT];
    expect(RIM_MASK_FEATHER).toBe(8);
    expect(pieceWeightAt(39, 100, rects)).toBe(0);
    expect(pieceWeightAt(40, 100, rects)).toBe(1 / 8);
    expect(pieceWeightAt(43, 100, rects)).toBe(4 / 8);
    expect(pieceWeightAt(47, 100, rects)).toBe(1);
    expect(pieceWeightAt(249, 150, rects)).toBe(1 / 8);
    expect(pieceWeightAt(250, 150, rects)).toBe(0);
    // The mask: the regular one outside, the piece's deep inside, between on the edge band.
    const W = 1500;
    const H = 2100;
    const regular = Buffer.alloc(W * H * 4);
    const piece = Buffer.alloc(W * H * 4);
    for (let p = 0; p < W * H; p += 1) {
      regular[p * 4 + 3] = 255;
      piece[p * 4 + 3] = 0;
    }
    const mask = pairRimMask(regular, piece, rects);
    const a = (x: number, y: number) => mask[(y * W + x) * 4 + 3];
    expect(a(30, 100)).toBe(255);
    expect(a(400, 100)).toBe(255);
    expect(a(140, 140)).toBe(0);
    expect(a(43, 140)).toBe(128);
  }, 30_000);

  it("the modal bodies' pairs take the gold bars' tone and the modal pair master's pieces", () => {
    expect([...MODAL_PAIR_KEYS]).toEqual([...TWO_COLOR_PAIRS]);
    expect([...WALKER_PAIR_KEYS]).toEqual([...TWO_COLOR_PAIRS]);
    expect(isPairKey("br")).toBe(true);
    expect(isPairKey("b")).toBe(false);
    expect(toneKeyOf("br")).toBe("m");
    expect(toneKeyOf("c")).toBe("c");
  });
});

describe("the profiles", () => {
  it("each body declares the split dress and its pairs' own shields — no hybrid, no crown", () => {
    for (const t of BODIES) {
      const p = getFrameProfile(t);
      expect(p.twoColorMasters, t).toEqual(["split"]);
      expect(p.pairPlates, t).toBe(true);
      expect((p.overlays ?? []).some((slot) => slot.anatomy === "crown"), t).toBe(false);
    }
    expect(getFrameProfile("m15pw").twoColorMasters).toEqual(["split", "hybrid"]);
  });

  it("a two-colour walker face paints its pair master and its own shield; a hybrid cost the split dress (none other printed); off, the gold", () => {
    for (const t of BODIES) {
      const profile = getFrameProfile(t);
      const gold = resolveTwoColor(profile, { twoColor: true }, walker("{3}{W}{U}"));
      expect(gold, t).toEqual({ pair: "wu", dress: "split", masterKey: "wu", plateKey: "wu" });
      expect(plateKeyFor("m", gold, profile), t).toBe("wu");
      expect(resolveTwoColor(profile, { twoColor: true }, walker("{2}{W/U}")), t).toMatchObject({ dress: "split", masterKey: "wu" });
      // A back has no cost.
      expect(resolveTwoColor(profile, { twoColor: true }, walker("")), t).toMatchObject({ masterKey: "wu" });
      expect(resolveTwoColor(profile, {}, walker("{3}{W}{U}")), t).toBeNull();
    }
  });

  it("the shield a pair paints: the front's own cut, a back's and the modal bodies' m15pw's", () => {
    expect(getFrameProfile("m15pwdfcfront").loyalty?.plateAssetPathTemplate).toBe("/frames/m15pwdfcfront/loyalty/{color}.png");
    for (const t of ["m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback", ...MODAL] as const) {
      expect(getFrameProfile(t).loyalty?.plateAssetPathTemplate, t).toBe("/frames/m15pw/loyalty/{color}.png");
    }
  });

  it("a rare front's notch is the pair's (m15pw's pair notches), the gold one with the switch off; a back has none", () => {
    const stampOf = (t: string, style: Record<string, unknown>) =>
      resolveFrameOverlays(getFrameProfile(t), { stamp: "auto", ...style }, walker("{3}{W}{U}")).find((o) => o.anatomy === "holoStamp");
    expect(stampOf("m15pwdfcfront", { twoColor: true })?.path).toBe("/frames/m15pwholostamp/wu.png");
    expect(stampOf("m15pwdfcfront", {})?.path).toBe("/frames/m15pwholostamp/m.png");
    for (const t of ["m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback", ...MODAL]) expect(stampOf(t, { twoColor: true }), t).toBeUndefined();
  });

  it("a modal pair paints the gold tab: the other face's colour draws over it, a gold other face draws none", () => {
    for (const t of MODAL) {
      const stripOf = (stripKey: string) =>
        resolveFrameOverlays(getFrameProfile(t), { twoColor: true }, { ...walker("{3}{B}{R}", ["black", "red"]), dfc: { role: t.endsWith("front") ? "front" : "back", stripKey } } as never).find((o) => o.anatomy === "mdfcStrip")?.key;
      expect(stripOf("b"), t).toBe("b");
      expect(stripOf("m"), t).toBeUndefined();
    }
  });
});

describe("published to the frames bucket", () => {
  it("lists every pair master of the six bodies and the front's pair shields, PNG and WebP, at their sizes", () => {
    for (const t of BODIES) {
      for (const pair of TWO_COLOR_PAIRS) {
        for (const ext of ["png", "webp"]) {
          const master = REAL[`${t}/${pair}.${ext}`];
          expect(master, `${t}/${pair}.${ext}`).toBeDefined();
          expect([master!.width, master!.height]).toEqual([1500, 2100]);
        }
        // No hybrid master on a body.
        expect(REAL[`${t}/${pair}-h.png`], `${t}/${pair}-h`).toBeUndefined();
      }
    }
    for (const pair of TWO_COLOR_PAIRS) {
      for (const ext of ["png", "webp"]) {
        const shield = REAL[`m15pwdfcfront/loyalty/${pair}.${ext}`];
        expect(shield, `m15pwdfcfront/loyalty/${pair}.${ext}`).toBeDefined();
        expect([shield!.width, shield!.height]).toEqual([240, 154]);
        // The backs' and the modal bodies' are m15pw's (#892).
        expect(REAL[`m15pw/loyalty/${pair}.${ext}`], `m15pw/loyalty/${pair}.${ext}`).toBeDefined();
        expect(REAL[`m15pwholostamp/${pair}.${ext}`], `m15pwholostamp/${pair}.${ext}`).toBeDefined();
      }
    }
  });

  it("records each pair's recipe in provenance", () => {
    const provenance = JSON.parse(fs.readFileSync("lib/cards/frame-sources.json", "utf8"));
    for (const t of BODIES) {
      const record = provenance[t];
      expect(Object.keys(record.colors), t).toEqual(expect.arrayContaining([...TWO_COLOR_PAIRS]));
      for (const pair of TWO_COLOR_PAIRS) {
        const said = record.colors[pair].join(" ");
        const rampName = TRANSFORM.includes(t as never) ? PAIR_RAMP_OF[t as keyof typeof PAIR_RAMP_OF] : MODAL_PAIR_RAMP_OF[t as keyof typeof MODAL_PAIR_RAMP_OF];
        expect(said, `${t}/${pair}`).toContain(rampName);
        expect(said, `${t}/${pair}`).toContain(TRANSFORM.includes(t as never) ? `${t}/m.png@` : "m15pw/m.png@");
      }
      expect(record.notes.join(" "), t).toMatch(/TODO 5\.13g/);
    }
  });
});

// ---- the pixels (local copies at the manifest's sha256) ----------------------
function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}
const rels = [
  ...BODIES.flatMap((t) => [...MONO, ...TWO_COLOR_PAIRS].map((k) => `${t}/${k}.png`)),
  ...[...MONO, ...TWO_COLOR_PAIRS].map((k) => `m15pw/${k}.png`),
  ...TWO_COLOR_PAIRS.flatMap((k) => [`m15pwdfcfront/loyalty/${k}.png`, `m15pw/loyalty/${k}.png`]),
];
const have = rels.every((rel) => published(rel) !== null);
const cache = new Map<string, Buffer>();
async function img(rel: string) {
  if (!cache.has(rel)) cache.set(rel, (await sharp(published(rel)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data);
  const data = cache.get(rel)!;
  const width = rel.includes("/loyalty/") ? 240 : 1500;
  return (x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
}
const close = (got: number[], want: number[], tolerance = 0) => got.every((v, c) => Math.abs(v - want[c]!) <= tolerance);

describe.skipIf(!have)("the published pair masters (set FRAMES_BUILD_DIR if skipped)", () => {
  it("every body: the stone and both bars the gold master's, the rim beside the window the side's colour", async () => {
    for (const t of BODIES) {
      const gold = await img(`${t}/m.png`);
      for (const pair of TWO_COLOR_PAIRS) {
        const [a, b] = pair.split("");
        const [p, ma, mb] = await Promise.all([img(`${t}/${pair}.png`), img(`${t}/${a}.png`), img(`${t}/${b}.png`)]);
        for (const [x, y, where] of [
          [76, 1000, "stone left"],
          [1424, 1000, "stone right"],
          [400, 120, "title bar"],
          [1100, 150, "title bar right"],
          [400, 1230, "type bar"],
        ] as const) {
          expect(p(x, y), `${t}/${pair} ${where}`).toEqual(gold(x, y));
        }
        expect(p(103, 1000), `${t}/${pair} left rim`).toEqual(ma(103, 1000));
        expect(p(1396, 1000), `${t}/${pair} right rim`).toEqual(mb(1396, 1000));
      }
    }
  }, 300_000);

  it("the rim splits across the body's ramp: each top-rim pixel the ramp's share of the second colour", async () => {
    for (const t of BODIES) {
      const rampName = TRANSFORM.includes(t as never) ? PAIR_RAMP_OF[t as keyof typeof PAIR_RAMP_OF] : MODAL_PAIR_RAMP_OF[t as keyof typeof MODAL_PAIR_RAMP_OF];
      const ramp = PAIR_RAMPS[rampName as keyof typeof PAIR_RAMPS];
      for (const pair of TWO_COLOR_PAIRS) {
        const [a, b] = pair.split("");
        const [p, ma, mb] = await Promise.all([img(`${t}/${pair}.png`), img(`${t}/${a}.png`), img(`${t}/${b}.png`)]);
        for (let x = 580; x <= 920; x += 10) {
          const s = rampShare(((x + 0.5) / 1500) * 100, ramp);
          const want = [0, 1, 2].map((c) => ma(x, 69)[c]! * (1 - s) + mb(x, 69)[c]! * s);
          expect(close(p(x, 69).slice(0, 3), want, 1), `${t}/${pair} x ${x}`).toBe(true);
        }
      }
    }
  }, 300_000);

  it("the transform bodies are the m15pw pair outside their pieces (the walker's own pair on the walker's ramp)", async () => {
    for (const t of ["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft"] as const) {
      for (const pair of TWO_COLOR_PAIRS) {
        const [p, pw] = await Promise.all([img(`${t}/${pair}.png`), img(`m15pw/${pair}.png`)]);
        for (const [x, y] of [[103, 1000], [1396, 1000], [130, 1500], [700, 69], [760, 1932], [1100, 300], [300, 2050]] as const) {
          expect(p(x, y), `${t}/${pair} ${x},${y}`).toEqual(pw(x, y));
        }
      }
    }
  }, 300_000);

  it("the rim round each piece: the left well's the first colour's, the notch's and the ▼ well's the second's; where the regular rim was, the gold master's", async () => {
    const PIECES: Record<string, { side: "a" | "b"; rim: [number, number][]; body: [number, number][] }[]> = {
      // Points on the transform pack's pinline and off the regular one where
      // the six colour masters all differ (the rim round the piece), and on
      // the regular pinline and off the pack's (the piece's own body: the
      // stone beside the well, the box's wash in the notch).
      m15pwdfcfront: [
        { side: "a", rim: [[177, 80], [205, 119], [200, 163], [176, 188]], body: [[74, 169], [83, 189], [90, 199], [111, 213]] },
        { side: "b", rim: [[1412, 1768], [1431, 1796], [1440, 1816], [1416, 1841]], body: [[1392, 1777], [1405, 1798], [1398, 1814], [1394, 1833]] },
      ],
      m15pwdfcbackspark: [{ side: "a", rim: [[177, 80], [205, 119], [200, 163], [176, 188]], body: [[74, 169], [83, 189], [90, 199], [111, 213]] }],
      m15pwdfcbackleft: [{ side: "a", rim: [[177, 80], [205, 119], [200, 163], [176, 188]], body: [[74, 169], [83, 189], [90, 199], [111, 213]] }],
      m15pwdfcback: [{ side: "b", rim: [[1309, 80], [1286, 119], [1291, 163], [1318, 188]], body: [[1425, 169], [1413, 189], [1409, 198], [1389, 212]] }],
    };
    for (const [t, pieces] of Object.entries(PIECES)) {
      const gold = await img(`${t}/m.png`);
      for (const pair of TWO_COLOR_PAIRS) {
        const p = await img(`${t}/${pair}.png`);
        for (const piece of pieces) {
          const side = await img(`${t}/${piece.side === "a" ? pair[0] : pair[1]}.png`);
          for (const [x, y] of piece.rim) {
            expect(p(x, y), `${t}/${pair} rim ${x},${y}`).toEqual(side(x, y));
            expect(close(side(x, y), gold(x, y), 20), `${t}/${pair} rim ${x},${y} is a colour of its own`).toBe(false);
          }
          for (const [x, y] of piece.body) expect(p(x, y), `${t}/${pair} body ${x},${y}`).toEqual(gold(x, y));
        }
      }
    }
  }, 300_000);

  it("the front's bottom rim under the stamp's notch is the m15pw pair's (m15pwholostamp/<pair> lies on it)", async () => {
    for (const pair of TWO_COLOR_PAIRS) {
      const [p, pw] = await Promise.all([img(`m15pwdfcfront/${pair}.png`), img(`m15pw/${pair}.png`)]);
      for (let x = 659; x < 841; x += 3) for (const y of [1932, 1935]) expect(p(x, y), `${pair} ${x},${y}`).toEqual(pw(x, y));
    }
  }, 300_000);

  it("the modal bodies: the housing gold with its rim band the first colour's, the strip the gold master's tab", async () => {
    for (const t of MODAL) {
      const gold = await img(`${t}/m.png`);
      for (const pair of TWO_COLOR_PAIRS) {
        const [p, ma] = await Promise.all([img(`${t}/${pair}.png`), img(`${t}/${pair[0]}.png`)]);
        // The drop's rim band (centre 141.5, 133.5; r 61.5–72), at its top.
        expect(close(p(141, 67), ma(141, 67), 2), `${t}/${pair} housing band`).toBe(true);
        // The drop's face, gold.
        expect(close(p(110, 133), gold(110, 133), 2), `${t}/${pair} housing face`).toBe(true);
        // The strip's tab.
        for (const [x, y] of [[300, 1910], [500, 1905], [150, 1912]] as const) expect(p(x, y), `${t}/${pair} strip ${x},${y}`).toEqual(gold(x, y));
      }
    }
  }, 300_000);

  it("the shields: the front's cut out of its own pair master; every other body's is m15pw's pair shield, which its master's cut is", async () => {
    for (const pair of TWO_COLOR_PAIRS) {
      const [shield, master] = await Promise.all([img(`m15pwdfcfront/loyalty/${pair}.png`), img(`m15pwdfcfront/${pair}.png`)]);
      for (const [sx, sy] of [[120, 80], [40, 60], [200, 60], [120, 140], [225, 30]] as const) {
        const s = shield(sx, sy);
        if (s[3] !== 255) continue;
        expect(s.slice(0, 3), `front ${pair} ${sx},${sy}`).toEqual(master(1194 + sx, 1841 + sy).slice(0, 3));
      }
      for (const t of ["m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback", ...MODAL]) {
        const [pw, m] = await Promise.all([img(`m15pw/loyalty/${pair}.png`), img(`${t}/${pair}.png`)]);
        for (const [sx, sy] of [[120, 80], [40, 60], [200, 60], [120, 140], [225, 30]] as const) {
          const s = pw(sx, sy);
          if (s[3] !== 255) continue;
          expect(s.slice(0, 3), `${t} ${pair} ${sx},${sy}`).toEqual(m(1194 + sx, 1841 + sy).slice(0, 3));
        }
      }
    }
  }, 300_000);
});
