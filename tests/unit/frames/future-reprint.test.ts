import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import rimData from "@/scripts/lib/future-2024-rim.json";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { FrameMasterKey } from "@/lib/cards/frame-reference-registry";
import { plateKeyFor, resolveTwoColor } from "@/lib/cards/anatomy";
import { colorlessIsArtifactFrame, isPickOnlyFrame } from "@/lib/creator/card-kinds";
import { FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET, TEMPLATE_SKIN_VARIANTS } from "@/types/card";
import { CC_TEMPLATES } from "@/scripts/lib/cc-frames.mjs";
import { FUTURE_TONES, futureCut } from "@/scripts/lib/future-2007.mjs";
import {
  FUTURE_PLATE_TONES_2024,
  FUTURE_REPRINT_MASTER_OF,
  FUTURE_REPRINT_PAIR_RECIPE,
  FUTURE_TONES_2024,
  futureReprintPrintRecipe,
  futureRimFirstWeight,
  tonedChannel,
} from "@/scripts/lib/future-2024.mjs";
import { bucketMaster, haveBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// The futureshifted frame's 2024 REDRAWING (TODO 4.15d; owner 2026-12-06: its
// own frame, a pick-only Variation of Future Sight): `futurereprint` and
// `futurelandreprint` — 4.15's cut toned onto the 2024 prints — and its two
// colours (TODO 4.15b's 2024 part): the gold card with its rim in the pair's
// colours and the hybrid split, PipGlyph's own derivation of the published
// masters (scripts/build-future-frames.mjs --only reprint-pairs). The recipe
// half runs everywhere; the master half reads the published masters
// (FRAMES_BUILD_DIR, else .frames-build) and skips without them.
// ---------------------------------------------------------------------------

const W = 1500;
const H = 2100;
const manifest = (manifestJson as { files: Record<string, { sha256: string }> }).files;
const provenance = provenanceJson as Record<string, { converter?: string; colors?: Record<string, string[]>; template?: string; sourceFiles?: string[] }>;
const PAIRS = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"];
const luma = (c: readonly number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("the 2024 redrawing's masters (TODO 4.15d)", () => {
  it("are 4.15's pack on 4.15's cut: `c` the artifact frame, the land the plain land under every key", () => {
    expect(FUTURE_REPRINT_MASTER_OF.futurereprint).toEqual({ w: "W", u: "U", b: "B", r: "R", g: "G", m: "M", c: "A" });
    expect(new Set(Object.values(FUTURE_REPRINT_MASTER_OF.futurelandreprint))).toEqual(new Set(["L"]));
    for (const template of ["futurereprint", "futurelandreprint"] as const) {
      const def = CC_TEMPLATES[template] as { colors: Record<string, unknown>; plates: Record<string, string> };
      expect(Object.keys(def.colors).sort(), template).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
      for (const key of Object.keys(def.colors)) expect(futureReprintPrintRecipe(template, key).cut, `${template}/${key}`).toEqual(futureCut());
    }
    // The spell frame's plates are the derivation's (toned), the land's the importer's.
    expect((CC_TEMPLATES.futurereprint as { plates?: unknown }).plates).toBeUndefined();
    expect(Object.keys((CC_TEMPLATES.futurelandreprint as { plates: Record<string, string> }).plates).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
  });

  it("tones every region onto the 2024 prints by 4.15's rule: from the drawing's mean (4.15's own), the offset where print is darker, the gain where lighter and under × 1.35", () => {
    for (const [master, regions] of Object.entries(FUTURE_TONES_2024)) {
      for (const [region, tone] of Object.entries(regions as Record<string, { from: number[]; to: number[]; k?: number }>)) {
        const at = `${master}.${region}`;
        // The drawing's mean is 4.15's (the gold, which 4.15 kept as drawn, its
        // published master's).
        const own = (FUTURE_TONES as Record<string, Record<string, { from: number[] }>>)[master]?.[region]?.from;
        if (own) expect(tone.from, at).toEqual(own);
        const darker = luma(tone.to) < luma(tone.from);
        const gainOk = tone.to.every((v, c) => v / tone.from[c]! <= 1.35);
        expect(tone.k === 1, at).toBe(darker || !gainOk);
      }
    }
    // The 2024 prints are brighter: the artifact frame blue-silver, the
    // field of every colour but black's lighter or as light.
    const A = FUTURE_TONES_2024.A.title.to;
    expect(A[2]).toBeGreaterThan(A[0]);
    for (const m of ["W", "U", "R", "G", "A", "L"] as const) expect(luma(FUTURE_TONES_2024[m].body.to), m).toBeGreaterThan(luma(FUTURE_TONES_2024[m].body.from) - 1);
  });

  it("tones the pack's plates onto the 2024 prints' plates by the same rule: blue's cyan, red's red, the artifact's blue-silver", () => {
    for (const [master, tone] of Object.entries(FUTURE_PLATE_TONES_2024) as [string, { from: number[]; to: number[]; k?: number }][]) {
      const darker = luma(tone.to) < luma(tone.from);
      const gainOk = tone.to.every((v, c) => v / tone.from[c]! <= 1.35);
      expect(tone.k === 1, master).toBe(darker || !gainOk);
      // The plate's face lands on print's.
      for (let c = 0; c < 3; c += 1) expect(Math.abs(tonedChannel(tone, c, tone.from[c]!) - tone.to[c]!), `${master} ${c}`).toBeLessThanOrEqual(1);
    }
    expect(FUTURE_PLATE_TONES_2024.A.to[2]).toBeGreaterThan(FUTURE_PLATE_TONES_2024.A.to[0]);
    expect(FUTURE_PLATE_TONES_2024.R.to[0]).toBeGreaterThan(FUTURE_PLATE_TONES_2024.R.from[0]);
  });

  it("is a pick-only Variation of Future Sight (2007), spell and land, the colourless spell frame an artifact frame", () => {
    expect(TEMPLATE_SKIN_VARIANTS.future).toContain("futurereprint");
    expect(TEMPLATE_SKIN_VARIANTS.futureland).toEqual(["futurelandreprint"]);
    for (const t of ["futurereprint", "futurelandreprint"] as const) {
      expect(isPickOnlyFrame(t), t).toBe(true);
      expect(FRAME_TEMPLATE_SET[t], t).toBe("future");
    }
    expect([FRAME_TEMPLATE_LABELS.futurereprint, FRAME_TEMPLATE_LABELS.futurelandreprint]).toEqual(["2024 Reprints", "2024 Reprints Land"]);
    expect(colorlessIsArtifactFrame("futurereprint")).toBe(true);
    const profile = getFrameProfile("futurereprint");
    expect(profile.underFrameArt).toBeUndefined();
    expect(profile.artifactMasterKeys).toBeUndefined();
    expect(profile.pt?.plateAssetPathTemplate).toBe("/frames/futurereprint/pt/{color}.png");
    expect(getFrameProfile("futurelandreprint").pt?.plateAssetPathTemplate).toBe("/frames/futurelandreprint/pt/{color}.png");
  });

  it("sets the name, type line, artist, © and P/T where the 2024 prints do — the rest is the 2007 frame's", () => {
    const old = getFrameProfile("future");
    const p = getFrameProfile("futurereprint");
    const px = (pct: number, of: number) => (pct / 100) * of;
    expect(px(p.title.rect.topPct - old.title.rect.topPct, H)).toBeCloseTo(11.5, 6);
    expect(px(p.type.rect.topPct - old.type.rect.topPct, H)).toBeCloseTo(7.5, 6);
    expect(px(p.footer!.rect.topPct - old.footer!.rect.topPct, H)).toBeCloseTo(6, 6);
    expect(px(p.copyrightSlot!.baselinePct, H)).toBeCloseTo(1987, 6);
    expect(px(p.pt!.rect.topPct - old.pt!.rect.topPct, H)).toBeCloseTo(8, 6);
    expect(p.title.sizePct * W).toBeCloseTo(82, 6);
    expect(p.type.sizePct * W).toBeCloseTo(68, 6);
    expect(p.footer!.sizePct * W).toBeCloseTo(56, 6);
    expect(p.pt!.sizePct).toBe(old.pt!.sizePct);
    for (const key of ["costArc", "typeIcon", "rules", "symbolRect", "artSlot"] as const) {
      if (key === "typeIcon") expect(p.typeIcon?.rect, key).toEqual(old.typeIcon?.rect);
      else expect(p[key], key).toEqual(old[key]);
    }
    // The land: the same rows on its tan bars, no ink map.
    const land = getFrameProfile("futurelandreprint");
    expect(land.title.rect).toEqual(p.title.rect);
    expect([land.title.inkByColorKey, land.type.inkByColorKey, land.rules.inkByColorKey, land.twoColorMasters]).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe("its two colours (TODO 4.15b's 2024 part)", () => {
  it("are the rim split and the hybrid split, each on its OWN plate (pt/<masterKey>)", () => {
    const profile = getFrameProfile("futurereprint");
    expect(profile.twoColorMasters).toEqual(["split", "hybrid"]);
    expect(profile.pairPlates).toBe(true);
    const on = { template: "futurereprint", finish: "regular", twoColor: true } as never;
    // Hogaak (MB2 #136): its pale grey-olive plate inside the green rim.
    const hybrid = resolveTwoColor(profile, on, { colors: ["black", "green"], cost: "{5}{B/G}{B/G}", cardType: "creature" });
    expect(hybrid).toEqual({ pair: "bg", dress: "hybrid", masterKey: "bg-h", plateKey: "bg-h" });
    expect(plateKeyFor("m", hybrid, profile)).toBe("bg-h");
    // Hostage Taker (MB2 #137): the gold face inside the black rim.
    const split = resolveTwoColor(profile, on, { colors: ["blue", "black"], cost: "{2}{U}{B}", cardType: "creature" });
    expect(split).toEqual({ pair: "ub", dress: "split", masterKey: "ub", plateKey: "ub" });
    expect(plateKeyFor("m", split, profile)).toBe("ub");
    // The switch off: the gold plate.
    expect(plateKeyFor("m", null, profile)).toBe("m");
    // Every other profile's hybrid keeps the grey plate.
    expect(plateKeyFor("m", resolveTwoColor(getFrameProfile("m15"), { template: "m15", finish: "regular", twoColor: true } as never, { colors: ["black", "green"], cost: "{B/G}", cardType: "creature" }), getFrameProfile("m15"))).toBe("c");
  });

  it("colours the rim's left arc in the cost's FIRST colour and the rest in its second, by the angle round the window's centre", () => {
    const { cx, cy } = FUTURE_REPRINT_PAIR_RECIPE.centre;
    expect([cx, cy]).toEqual([751, 697]);
    const at = (deg: number, r = 600) => futureRimFirstWeight(cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180));
    // The left arc and the title bar's left half: the first colour.
    for (const deg of [100, 135, 180, 220]) expect(at(deg), `${deg}°`).toBeCloseTo(1, 6);
    // The title bar's right half and end, the box's right tube, the type
    // bar's outline from its left end on: the second.
    for (const deg of [10, 45, 80, 240, 300, 340]) expect(at(deg), `${deg}°`).toBeCloseTo(0, 6);
    // Half way through each ramp.
    expect(at(90)).toBeCloseTo(0.5, 6);
    expect(at(228)).toBeCloseTo(0.5, 6);
  });

  it("reads its rim from data (scripts/lib/future-2024-rim.json), the hybrid's ramp from Hogaak's field", () => {
    expect([rimData.width, rimData.height, rimData.rows.length]).toEqual([750, 1050, 1050]);
    let px = 0;
    for (const runs of rimData.rows as number[][][]) {
      let last = -1;
      for (const [x0, x1] of runs) {
        expect(x0).toBeGreaterThan(last);
        expect(x1).toBeGreaterThan(x0);
        expect(x1).toBeLessThanOrEqual(750);
        last = x1;
        px += x1 - x0;
      }
    }
    // A band round the frame: a few percent of the card, never the window.
    expect(px).toBeGreaterThan(15_000);
    expect(px).toBeLessThan(40_000);
    expect((rimData.rows as number[][][])[350]!.some(([x0]) => x0 < 60)).toBe(true);
    expect(FUTURE_REPRINT_PAIR_RECIPE.hybridRamp).toEqual([640, 860]);
    expect(FUTURE_REPRINT_PAIR_RECIPE.land).toBe("futurelandreprint/c");
  });

  it("prints the name and type line dark on the hybrid's tan bars, light on the gold — and the hybrid's P/T dark on its pale plate", () => {
    const p = getFrameProfile("futurereprint");
    const dark = getFrameProfile("future").pt!.inkByColorKey!.w!.colorHex;
    expect(luma(hexRgb(dark))).toBeLessThan(60);
    expect(luma(hexRgb(p.title.colorHex!))).toBeGreaterThan(200);
    for (const pair of PAIRS) {
      expect(p.title.inkByColorKey?.[`${pair}-h` as FrameMasterKey]?.colorHex, pair).toBe(dark);
      expect(p.type.inkByColorKey?.[`${pair}-h` as FrameMasterKey]?.colorHex, pair).toBe(dark);
      expect(p.title.inkByColorKey?.[pair as never], pair).toBeUndefined();
      // Hogaak's 8/8 prints BLACK on its grey-olive plate; a rim pair's
      // digits stay light on the gold face (MB2 #137, #250–#253).
      expect(p.pt!.inkByColorKey?.[`${pair}-h` as FrameMasterKey]?.colorHex, `${pair}-h`).toBe(dark);
      expect(p.pt!.inkByColorKey?.[pair as never], pair).toBeUndefined();
    }
    expect(luma(hexRgb(p.pt!.colorHex!))).toBeGreaterThan(200);
  });
});

const KEYS = ["w", "u", "b", "r", "g", "m", "c"];
const DERIVED = PAIRS.flatMap((pair) => [`futurereprint/${pair}.png`, `futurereprint/${pair}-h.png`]);
const PLATES = [...KEYS, ...PAIRS.flatMap((pair) => [pair, `${pair}-h`])].map((k) => `futurereprint/pt/${k}.png`);
const PUBLISHED = [...KEYS.map((k) => `futurereprint/${k}.png`), "futurelandreprint/c.png", ...DERIVED, ...PLATES];
const published = haveBucketMasters(PUBLISHED);
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

describe.runIf(published)("the published 2024 masters", { timeout: 240_000 }, () => {
  const raw = async (key: string) => {
    const { data, info } = await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height], key).toEqual([W, H]);
    return data;
  };
  const px = (d: Buffer, x: number, y: number) => [...d.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
  const near = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]!) <= tol);

  it("are the manifest's bytes", () => {
    for (const key of PUBLISHED) expect(sha(bucketMaster(key)!), key).toBe(manifest[key].sha256);
  });

  it("a rim pair is the gold card with its left arc the first colour's and its right tube the second's — the WHOLE run", async () => {
    const [ub, u, b, m, br, r] = await Promise.all(["ub", "u", "b", "m", "br", "r"].map((k) => raw(`futurereprint/${k}.png`)));
    // Every pixel of the rim's run at the left arc (row 700), and of the
    // box's right tube from its first run to its last at rows 1400, 1600
    // and 1780 — the tube's highlight between them included (#886's check:
    // the field's flood had cut it, leaving a gold tube with a thin line) —
    // 3 px in from each feathered end.
    const span = (row: number, side: "left" | "right"): [number, number] => {
      const runs = (rimData.rows as number[][][])[row / 2]!;
      if (side === "left") return [runs[0]![0]! * 2, runs[0]![1]! * 2];
      const tube = runs.filter(([x0]) => x0! * 2 > 1300);
      return [tube[0]![0]! * 2, tube[tube.length - 1]![1]! * 2];
    };
    const whole = (img: Buffer, want: Buffer, row: number, [x0, x1]: [number, number], label: string) => {
      for (let x = x0 + 3; x < x1 - 3; x++) expect(near(px(img, x, row), px(want, x, row), 2), `${label} ${x},${row}`).toBe(true);
    };
    whole(ub, u, 700, span(700, "left"), "left");
    for (const row of [1400, 1600, 1780]) {
      const [x0, x1] = span(row, "right");
      expect(x1 - x0, `the tube at ${row}`).toBeGreaterThanOrEqual(24);
      whole(ub, b, row, [x0, x1], "right");
      whole(br, r, row, [x0, x1], "right (Xantcha's red)");
    }
    // The field and the box: the gold card's.
    expect(px(ub, 700, 1990)).toEqual(px(m, 700, 1990));
    expect(px(ub, 700, 1600)).toEqual(px(m, 700, 1600));
  });

  it("a rim pair's bottom border, under the P/T plate, is the gold card's — every pixel (#886's re-check: a stray row of the selection painted a dotted line there)", async () => {
    const m = await raw("futurereprint/m.png");
    const { bottomY } = FUTURE_REPRINT_PAIR_RECIPE.rim;
    expect(bottomY).toBe(2013);
    for (const pair of PAIRS) {
      const img = await raw(`futurereprint/${pair}.png`);
      let differ = 0;
      for (let y = bottomY; y < H; y++) for (let x = 0; x < W; x++) if (px(img, x, y).some((v, c) => v !== px(m, x, y)[c])) differ++;
      expect(differ, pair).toBe(0);
    }
  });

  it("the pair plates: the gold face inside the SECOND colour's rim, the hybrid's pale grey-olive face inside the same rim", async () => {
    const plate = async (key: string) => {
      const { data, info } = await sharp(bucketMaster(`futurereprint/pt/${key}.png`)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data, w: info.width };
    };
    const at = (p: { data: Buffer; w: number }, x: number, y: number) => [...p.data.subarray((y * p.w + x) * 4, (y * p.w + x) * 4 + 4)];
    const [m, b, r, g, ub, br, bgh] = await Promise.all(["m", "b", "r", "g", "ub", "br", "bg-h"].map(plate));
    // The face (the centre band) is the gold plate's, the rim (the thick
    // right edge, the bottom) the second colour's.
    for (const [pair, second] of [[ub, b], [br, r]] as const) {
      expect(at(pair, 64, 40)).toEqual(at(m, 64, 40));
      expect(at(pair, 124, 40)).toEqual(at(second, 124, 40));
      expect(at(pair, 64, 76)).toEqual(at(second, 64, 76));
    }
    // Hogaak's plate: the green rim, the face toned onto the print's
    // grey-olive (MB2 #136: 157/161/136 beside the digits; the plate's own
    // face 164/164/139, a little lighter than the card reads through its
    // 92 % opacity).
    expect(at(bgh, 124, 40)).toEqual(at(g, 124, 40));
    const face = at(bgh, 64, 40);
    expect(face.slice(0, 3).map((v, c) => Math.abs(v - [164, 164, 139][c]!)).every((d) => d <= 3), String(face)).toBe(true);
    expect(face[3]).toBe(at(m, 64, 40)[3]);
  });

  it("a hybrid split is its first colour on the left, its second on the right, the land's tan title bar", async () => {
    const [bgh, b, g, land] = [await raw("futurereprint/bg-h.png"), await raw("futurereprint/b.png"), await raw("futurereprint/g.png"), await raw("futurelandreprint/c.png")];
    expect(px(bgh, 300, 1990)).toEqual(px(b, 300, 1990));
    expect(px(bgh, 1200, 1990)).toEqual(px(g, 1200, 1990));
    expect(near(px(bgh, 700, 170), px(land, 700, 170), 2)).toBe(true);
  });

  it("are recorded in provenance by their build", () => {
    expect(provenance.futurereprintpairs?.converter).toBe("scripts/build-future-frames.mjs --only reprint-pairs");
    expect(provenance.futurereprintpairs?.template).toBe("futurereprint");
    expect(Object.keys(provenance.futurereprintpairs?.colors ?? {}).sort()).toEqual(PAIRS.flatMap((p) => [p, `${p}-h`]).sort());
    expect(provenance.futurereprint?.converter).toMatch(/import-cc-frames/);
    expect(provenance.futurereprintplates?.converter).toBe("scripts/build-future-frames.mjs --only reprint-plates");
    expect(Object.keys((provenance.futurereprintplates as { plates?: Record<string, string> })?.plates ?? {}).sort()).toEqual([...KEYS, ...PAIRS.flatMap((p) => [p, `${p}-h`])].sort());
  });
});
