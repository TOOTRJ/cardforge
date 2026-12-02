import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  CC_OVERLAY_BANDS,
  CC_TEMPLATES,
  HOLO_STAMP_NOTCHES,
  RAVNICA,
  RAVNICA_CAPTURE_PX,
  RAVNICA_CROWN_BAND,
  RAVNICA_CROWN_RAMP,
  RAVNICA_FILL_MASKS,
  RAVNICA_GEM_MASKS,
  RAVNICA_NOTCH,
  RAVNICA_NOTCH_BOX,
  RAVNICA_PAIR_RAMP,
  RAVNICA_PLATE_GEMS,
  RAVNICA_PRINT_TONES,
  RAVNICA_PT,
  RAVNICA_PT_AT,
  RAVNICA_STAMP_OVAL_PX,
  blackoutAndCut,
  blackoutStampShape,
  capturePlane,
  cutInside,
  layThroughMasksAt,
  notchCutOf,
  notchSourceFiles,
  pieceNotchFindings,
  ravnicaCrownFindings,
  ravnicaCrownLayers,
  ravnicaMasterLayers,
  sourceFilesFor,
  sourceTonesOf,
  stampShapeBlackFindings,
} from "../../../scripts/lib/cc-frames.mjs";
import { TWO_COLOR_PAIRS } from "../../../scripts/lib/pair-ramp.mjs";
import { plateKeyFor, resolveFrameOverlays } from "@/lib/cards/anatomy";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { PLATE_INK } from "@/lib/cards/plate-ink";
import { fitStatSizePct } from "@/lib/cards/stat-fit";
import {
  M15_COLLECTOR,
  RAVNICACITY_COLLECTOR,
  RAVNICACITY_CROWN,
  RAVNICACITY_HOLO_STAMP,
  RAVNICACITY_HOLO_STAMP_OVAL,
  getFrameProfile,
} from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS, EDGE_CONTRACT_KNOWN_FAILURES } from "@/lib/frames/edge-contract";
import { ART_WINDOW_KNOWN_FAILURES } from "@/lib/frames/art-window";
import { SQUARE_CORNERS, squareCornerKind } from "@/lib/frames/square-corners";
import { BORDER_PENDING_TEMPLATES } from "@/lib/scryfall/frame-signatures";
import { FRAME_ERA_LABELS, FRAME_SET_ERA, FRAME_SET_LABELS, FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET } from "@/types/card";
import manifestJson from "@/lib/frames/frame-manifest.json";

// ---------------------------------------------------------------------------
// TODO 4.61: the RAVNICA CITY showcase (`ravnicacity`; Scryfall's
// `ravnicacity` promo type — MUL's Ravnica legends, MOM #303, MAT #90 /
// #219, MKM #317–323) from Card Conjurer's 'Ravnica City (MOM)' pack (1500 ×
// 2100 native) — a NEW template, an addition. The recipe (the colour frames
// under the GOLD file's parchment, `a` the artifact frame, the ten pairs
// lerped across print's ramp), the tone table (the rims, roofs, box, crowns
// and gems print reads ≥ 9 levels off), the crown band (cropped above the
// title bar's rim, its pairs split down the dome's rib), the plates (the
// gold plate's face, each colour's gems), the OVAL notch (the pack's capture
// blacked out, the prints' oval cut), the edges, the profile and, where the
// published objects are on disk at the manifest's sha256 (FRAMES_BUILD_DIR,
// else .frames-build; CI fetches them), their pixels.
// ---------------------------------------------------------------------------

type Layer = { src: string; right?: string; ramp?: number[]; mask?: string; replace?: boolean };
const def = (CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates: Record<string, string>; plateGems: Record<string, unknown> }>).ravnicacity;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { sha256: string; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}

const MASTER_KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const file = (dir: string, k: string) => `${RAVNICA}/${dir}${k}.png`;
const fills = [RAVNICA_FILL_MASKS.title, RAVNICA_FILL_MASKS.type, RAVNICA_FILL_MASKS.rules].map((mask) => ({ src: file("", "m"), mask, replace: true }));

describe("the Ravnica City recipe", () => {
  it("is each colour's frame under the gold parchment, `a` the artifact frame, and the ten pairs lerped across print's ramp", () => {
    expect(RAVNICA).toBe("img/frames/ravnica");
    expect(Object.keys(def.colors).sort()).toEqual([...MASTER_KEYS, "a", ...TWO_COLOR_PAIRS].sort());
    expect(def.colors.m).toEqual([{ src: file("", "m") }]);
    for (const key of ["w", "u", "b", "r", "g", "c", "a"]) expect(def.colors[key], key).toEqual([{ src: file("", key) }, ...fills]);
    for (const pair of TWO_COLOR_PAIRS) {
      expect(def.colors[pair], pair).toEqual([{ src: file("", pair[0]), right: file("", pair[1]), ramp: [...RAVNICA_PAIR_RAMP] }, ...fills]);
    }
    expect(ravnicaMasterLayers("ur")).toEqual(def.colors.ur);
    expect(() => ravnicaMasterLayers("l")).toThrow();
    // Print's rims cross 10 / 50 / 90 % at 45.3 / 51.8 / 57.2 %W.
    expect([...RAVNICA_PAIR_RAMP]).toEqual([44, 58.5]);
    expect(sourceFilesFor(def as never).sort()).toEqual(
      [
        ...["w", "u", "b", "r", "g", "m", "a", "c"].map((k) => file("", k)),
        ...["w", "u", "b", "r", "g", "m", "a", "c"].map((k) => file("pt/", k)),
        RAVNICA_FILL_MASKS.title,
        RAVNICA_FILL_MASKS.type,
        RAVNICA_FILL_MASKS.rules,
        ...RAVNICA_GEM_MASKS,
      ].sort(),
    );
  });

  it("every plate is the gold plate with its colour's gems laid in through the Highlights masks", () => {
    for (const key of [...MASTER_KEYS, "a"]) expect(RAVNICA_PT[key as keyof typeof RAVNICA_PT], key).toBe(file("pt/", "m"));
    expect(Object.keys(RAVNICA_PLATE_GEMS).sort()).toEqual(["a", "b", "c", "g", "r", "u", "w"]);
    for (const [key, gems] of Object.entries(RAVNICA_PLATE_GEMS)) expect(gems, key).toEqual({ src: file("pt/", key), masks: RAVNICA_GEM_MASKS, at: RAVNICA_PT_AT });
    expect(def.plates).toBe(RAVNICA_PT);
    expect(def.plateGems).toBe(RAVNICA_PLATE_GEMS);
    // The lay-in: the masks' union is the layer's share, read at the plate's place.
    const w = 2;
    const h = 1;
    const base = Buffer.from([10, 10, 10, 255, 10, 10, 10, 255]);
    const layer = Buffer.from([200, 100, 0, 255, 200, 100, 0, 255]);
    const card = (alpha: number[]) => {
      const m = Buffer.alloc(4 * 4 * 4);
      alpha.forEach((a, i) => (m[i * 4 + 3] = a));
      return m;
    };
    // A 4 × 4 card, the plate at (1, 2): mask A covers its first pixel, B half its second.
    const a = card([0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 0]);
    const b = card([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 128, 0, 0, 0, 0, 0]);
    const out = layThroughMasksAt(base, layer, w, h, [a, b], 4, { x: 1, y: 2 });
    expect(Array.from(out)).toEqual([200, 100, 0, 255, 105, 55, 5, 255]);
  });

  it("tones what print reads ≥ 9 levels off, as each file loads — the bars, the gold plate's face and the colourless files as drawn", () => {
    for (const k of ["c", "a"]) {
      expect(sourceTonesOf(file("", k)), k).toBeNull();
      expect(sourceTonesOf(file("crowns/", k)), k).toBeNull();
      expect(sourceTonesOf(file("pt/", k)), k).toBeNull();
    }
    expect(sourceTonesOf(`${RAVNICA}/stamp.png`)).toBeNull();
    for (const k of ["w", "u", "b", "r", "g", "m"] as const) {
      const frame = RAVNICA_PRINT_TONES.frame[k] as Record<string, { from: number[]; to: number[] }>;
      const tone = sourceTonesOf(file("", k));
      expect(tone?.table, k).toBe(`RAVNICA_PRINT_TONES.frame.${k}`);
      for (const [region, t] of Object.entries(frame)) {
        expect(Math.max(...t.from.map((v, i) => Math.abs(v - t.to[i]))), `${k} ${region}`).toBeGreaterThanOrEqual(9);
      }
      // A rim is toned on both bars' rows, never inside the parchment.
      if (frame.rim) {
        expect(tone?.tones.rimTitle, k).toBe(frame.rim);
        expect(tone?.clip?.rimTitle, k).toEqual({ notMask: RAVNICA_FILL_MASKS.title });
        expect(tone?.clip?.rimType, k).toEqual({ notMask: RAVNICA_FILL_MASKS.type });
        expect(tone?.clip?.rimBox, k).toEqual({ notMask: RAVNICA_FILL_MASKS.rules });
      }
      expect(sourceTonesOf(file("crowns/", k))?.tones.crown, k).toBe(RAVNICA_PRINT_TONES.crown[k]);
      expect(sourceTonesOf(file("pt/", k))?.maskAt, k).toEqual({ x: 1152, y: 1855 });
      expect(sourceTonesOf(file("pt/", k))?.tones.gemsLeft, k).toBe(RAVNICA_PRINT_TONES.gems[k]);
    }
    // White's and black's roofs are within 7 levels: not toned.
    expect(RAVNICA_PRINT_TONES.frame.w).not.toHaveProperty("accent");
    expect(RAVNICA_PRINT_TONES.frame.b).not.toHaveProperty("accent");
    // The gold parchment: only its box (the bars within 4 levels of print).
    expect(sourceTonesOf(file("", "m"))?.masks).toEqual({ rules: RAVNICA_FILL_MASKS.rules });
  });

  it("the crown band publishes the profile's keys at the pack's bounds, cropped above the rim, its pairs split down the dome's rib", () => {
    expect([...RAVNICA_CROWN_BAND.keys]).toEqual(RAVNICACITY_CROWN.keys);
    expect(RAVNICACITY_CROWN.rect.heightPct).toBeCloseTo((RAVNICA_CROWN_BAND.rows / 2100) * 100, 12);
    expect(RAVNICACITY_CROWN.artifactKeyMap).toEqual({ c: "a" });
    expect(CC_OVERLAY_BANDS.ravnicacitycrown.band).toBe(RAVNICA_CROWN_BAND);
    expect(ravnicaCrownLayers("a")).toEqual([{ src: file("crowns/", "a"), at: { ...RAVNICA_CROWN_BAND.crown } }]);
    expect(ravnicaCrownLayers("rw")).toEqual([{ src: file("crowns/", "r"), at: { ...RAVNICA_CROWN_BAND.crown }, right: file("crowns/", "w"), ramp: [...RAVNICA_CROWN_RAMP] }]);
    expect(() => ravnicaCrownLayers("l")).toThrow();
    // The crown file is 91 rows; its last four are the title bar's rim (88–90).
    expect(RAVNICA_CROWN_BAND.rows).toBe(87);
    // The split sits on the dome's cream rib, 746–752 px.
    expect((RAVNICA_CROWN_RAMP[0] / 100) * 1500).toBeGreaterThanOrEqual(746);
    expect((RAVNICA_CROWN_RAMP[1] / 100) * 1500).toBeLessThanOrEqual(753);
  });

  it("the crown's findings: opaque inside its bounds, clear outside, nothing past the file's last row", () => {
    const W = 1500;
    const H = 2100;
    const buf = Buffer.alloc(W * H * 4);
    for (let y = 0; y < 91; y += 1) for (let x = 91; x <= 1408; x += 1) buf[(y * W + x) * 4 + 3] = 255;
    expect(ravnicaCrownFindings(buf, W, H, 87).failures).toEqual([]);
    buf[(40 * W + 60) * 4 + 3] = 9;
    expect(ravnicaCrownFindings(buf, W, H, 87).failures.join(" ")).toMatch(/outside the crown's bounds/);
  });

  it("the notch publishes the profile's keys at the importer's box, its oval the prints'", () => {
    expect([...RAVNICA_NOTCH.keys]).toEqual(RAVNICACITY_HOLO_STAMP.keys);
    expect(RAVNICACITY_HOLO_STAMP.rect).toEqual({
      leftPct: (RAVNICA_NOTCH_BOX.x / 1500) * 100,
      topPct: (RAVNICA_NOTCH_BOX.y / 2100) * 100,
      widthPct: (RAVNICA_NOTCH_BOX.width / 1500) * 100,
      heightPct: (RAVNICA_NOTCH_BOX.height / 2100) * 100,
    });
    // The piece (187 × 96 at 656 / 1886, 1:1) inside the box.
    const { x, y, width, height } = RAVNICA_NOTCH.placeAt;
    expect([x, y, width, height]).toEqual([656, 1886, 187, 96]);
    expect(RAVNICA_NOTCH_BOX.x).toBeLessThan(x);
    expect(RAVNICA_NOTCH_BOX.y).toBeLessThan(y);
    expect(RAVNICA_NOTCH_BOX.x + RAVNICA_NOTCH_BOX.width).toBeGreaterThan(x + width);
    // The prints' oval (130 × 67), its cut and black ring inside the box.
    expect(RAVNICA_STAMP_OVAL_PX).toEqual({ x: 685, y: 1922, width: 130, height: 67 });
    expect(RAVNICA_NOTCH_BOX.y + RAVNICA_NOTCH_BOX.height).toBeGreaterThanOrEqual(RAVNICA_STAMP_OVAL_PX.y + RAVNICA_STAMP_OVAL_PX.height + 2 + 2);
    // The pack paints its capture HIGHER than print sets the hologram: it is
    // blacked out, not cut (the cut is the prints').
    expect(RAVNICA_CAPTURE_PX.y).toBeLessThan(RAVNICA_STAMP_OVAL_PX.y);
    const n = HOLO_STAMP_NOTCHES.ravnicacityholostamp as unknown as { blackoutCapturePx: number; capture: { oval: boolean } };
    expect(n.blackoutCapturePx).toBe(2);
    expect(n.capture.oval).toBe(true);
    expect(notchCutOf(HOLO_STAMP_NOTCHES.ravnicacityholostamp)).toBe(RAVNICA_NOTCH.oval);
    expect(RAVNICACITY_HOLO_STAMP.anatomy === "holoStamp" && RAVNICACITY_HOLO_STAMP.stamp.shape).toBe("oval");
    for (const k of ["leftPct", "topPct", "widthPct", "heightPct"] as const) expect(RAVNICACITY_HOLO_STAMP_OVAL[k]).toBeCloseTo(RAVNICA_NOTCH.oval[k], 9);
    expect(notchSourceFiles(HOLO_STAMP_NOTCHES.ravnicacityholostamp)).toEqual([`${RAVNICA}/stamp.png`]);
  });
});

describe("the importer's notch piece", () => {
  const shape = RAVNICA_NOTCH.shape;
  const { width, height } = shape.size;
  const box = RAVNICA_NOTCH_BOX;
  /** A synthetic piece: the arch's light rim across the top, a black well,
   *  a bright "hologram" where the PACK paints it (RAVNICA_CAPTURE_PX, higher
   *  than the prints' oval). */
  function piece(): Buffer {
    const buf = Buffer.alloc(width * height * 4);
    const cx = RAVNICA_CAPTURE_PX.x + RAVNICA_CAPTURE_PX.width / 2 - box.x;
    const cy = RAVNICA_CAPTURE_PX.y + RAVNICA_CAPTURE_PX.height / 2 - box.y;
    for (let y = 0; y < 97; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const o = (y * width + x) * 4;
        const inHolo = ((x - cx) / (RAVNICA_CAPTURE_PX.width / 2)) ** 2 + ((y - cy) / (RAVNICA_CAPTURE_PX.height / 2)) ** 2 <= 1;
        const rim = y < 20;
        const v = inHolo ? 200 : rim ? 240 : 6;
        buf.set([v, v, v, 255], o);
      }
    }
    return buf;
  }

  it("blacks the capture out (never the arch's rim), cuts the prints' oval and rings it", () => {
    const placed = piece();
    const captured = capturePlane(placed, width, height, RAVNICA_NOTCH.capture);
    // The rim is lit but outside the capture's ellipse.
    expect(captured[10 * width + 95]).toBe(0);
    blackoutStampShape(placed, captured, width, height, 2);
    const out = blackoutAndCut(placed, shape, RAVNICA_NOTCH.oval, 2, 2);
    expect(pieceNotchFindings(out, shape, RAVNICA_NOTCH.oval, 2, 2).failures).toEqual([]);
    expect(stampShapeBlackFindings(out, captured, width, height).failures).toEqual([]);
    const inCut = cutInside(shape, RAVNICA_NOTCH.oval, 2);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (!captured[y * width + x] || inCut(x, y, 0)) continue;
        expect(out[(y * width + x) * 4], `(${x}, ${y})`).toBe(0);
      }
    }
    expect(out[(10 * width + 95) * 4]).toBe(240);
  });

  it("without the blackout the capture's top shows above the prints' oval — refused", () => {
    const placed = piece();
    const captured = capturePlane(placed, width, height, RAVNICA_NOTCH.capture);
    const out = blackoutAndCut(placed, shape, RAVNICA_NOTCH.oval, 2, 2);
    expect(pieceNotchFindings(out, shape, RAVNICA_NOTCH.oval, 2, 2, captured).failures.join(" ")).toMatch(/stamp shape/);
  });
});

describe("the edges and corners", () => {
  it("the printed black border all round — on no pending list", () => {
    const border = { kind: "border" };
    expect(EDGE_CONTRACTS.ravnicacity).toEqual({ top: border, right: border, bottom: border, left: border });
    expect(EDGE_CONTRACT_KNOWN_FAILURES.ravnicacity).toBeUndefined();
    expect(ART_WINDOW_KNOWN_FAILURES.ravnicacity).toBeUndefined();
    expect(BORDER_PENDING_TEMPLATES.has("ravnicacity")).toBe(false);
    expect(SQUARE_CORNERS.ravnicacity).toBeUndefined();
    expect(["tl", "tr", "bl", "br"].map((c) => squareCornerKind("ravnicacity", "w", c as never))).toEqual(["border", "border", "border", "border"]);
  });
});

describe("the profile", () => {
  const p = getFrameProfile("ravnicacity");

  it("is a Multiverse Legends showcase, Multiverse Legends — Ravnica City", () => {
    expect(FRAME_TEMPLATE_LABELS.ravnicacity).toBe("Ravnica City");
    expect(FRAME_TEMPLATE_SET.ravnicacity).toBe("multiverselegends");
    expect(FRAME_SET_LABELS.multiverselegends).toBe("Multiverse Legends");
    expect(FRAME_ERA_LABELS[FRAME_SET_ERA.multiverselegends]).toBe("Showcase & Universes Beyond");
  });

  it("is an M15-era family member on M15's slots, the pack's window and plate, and the run's collector line", () => {
    const m15 = getFrameProfile("m15");
    expect(M15_FAMILY_TEMPLATES).toContain("ravnicacity");
    expect(COLLECTOR_TEMPLATES).toContain("ravnicacity");
    expect(p.title.fit).toBe("measured");
    expect(p.type.fit).toBe("measured");
    expect(p.symbolStyle).toBeUndefined();
    expect(p.costSizePct).toBeCloseTo(70 / 1500, 12);
    expect(p.title.rect).toEqual(m15.title.rect);
    expect(p.type.rect).toEqual(m15.type.rect);
    expect(p.rules).toEqual(m15.rules);
    // The window (α < 250 on 108–1389 × 237–1166) inside the slot with the
    // art-window check's 0.05 % to spare.
    const a = p.artSlot;
    expect((a.leftPct / 100) * 1500).toBeCloseTo(107, 9);
    expect(((a.leftPct + a.widthPct) / 100) * 1500).toBeCloseTo(1391, 9);
    expect((a.topPct / 100) * 2100).toBeCloseTo(236, 9);
    expect(((a.topPct + a.heightPct) / 100) * 2100).toBeCloseTo(1168, 9);
    expect(p.underFrameArt).toBeUndefined();
    expect(p.artifactMasterKeys).toEqual({ c: "a" });
    expect(p.pt?.plateAssetPathTemplate).toBe("/frames/ravnicacity/pt/{color}.png");
    expect(p.pt?.plateRect).toEqual({ topPct: (1855 / 2100) * 100, leftPct: (1152 / 1500) * 100, widthPct: (287 / 1500) * 100, heightPct: (145 / 2100) * 100 });
    expect(PLATE_INK["/frames/ravnicacity/pt/{color}.png"]).toBeDefined();
    // The plate follows the master drawn (artifactPlateKeys beside
    // artifactMasterKeys): a colourless artifact pt/a, any other colourless
    // card pt/c — tests/unit/render/ravnica-city-plate.test.tsx.
    expect(p.artifactPlateKeys).toEqual({ c: "a" });
    expect(p.colorlessPlateKey).toBeUndefined();
    expect(plateKeyFor("c", null, p, { cardType: "artifact" })).toBe("a");
    expect(plateKeyFor("c", null, p, { cardType: "creature" })).toBe("c");
    expect(plateKeyFor("u", null, p, { cardType: "artifact" })).toBe("u");
    // The ink span is this plate's own face (measured below on the published
    // plates), never M15's, which sits 3.5 px left of this digit box: the box
    // centred on it, and 100/100 as large as M15 sets it.
    const span = p.pt!.inkSpanPct!;
    expect((span.leftPct / 100) * 1500).toBeCloseTo(1191, 9);
    expect((span.rightPct / 100) * 1500).toBeCloseTo(1400, 9);
    const centre = ((p.pt!.rect.leftPct + p.pt!.rect.widthPct / 2) / 100) * 1500;
    expect(Math.abs(centre - 1191 - (1400 - centre))).toBeLessThan(1);
    expect(fitStatSizePct(p.pt!, "100/100")).toBeGreaterThanOrEqual(fitStatSizePct(m15.pt!, "100/100"));
    expect(p.collector).toBe(RAVNICACITY_COLLECTOR);
    expect({ ...RAVNICACITY_COLLECTOR, line1BaselinePct: 0, line2BaselinePct: 0 }).toEqual({ ...M15_COLLECTOR, line1BaselinePct: 0, line2BaselinePct: 0 });
    expect((RAVNICACITY_COLLECTOR.line1BaselinePct / 100) * 2100).toBeCloseTo((M15_COLLECTOR.line1BaselinePct / 100) * 2100 - 3, 9);
    expect((RAVNICACITY_COLLECTOR.line2BaselinePct / 100) * 2100).toBeCloseTo((M15_COLLECTOR.line2BaselinePct / 100) * 2100 - 3, 9);
    expect(p.twoColorMasters).toEqual(["split"]);
    expect(p.twoColorSplit).toBeUndefined();
    expect(p.overlays?.map((o) => o.anatomy)).toEqual(["crown", "holoStamp"]);
  });

  it("keys the crown and the stamp by the colour, the pair or the artifact", () => {
    const keysOf = (style: Record<string, unknown>, facts: Record<string, unknown>) =>
      resolveFrameOverlays(p, { template: "ravnicacity", crown: true, stamp: "auto", ...style } as never, { colors: [], rarity: "rare", supertype: "Legendary", cardType: "creature", ...facts, colorKey: facts.colorKey as string } as never).map((o) => `${o.anatomy}:${o.key}`);
    expect(keysOf({}, { colorKey: "w", colors: ["white"] })).toEqual(["crown:w", "holoStamp:w"]);
    expect(keysOf({ twoColor: true }, { colorKey: "m", colors: ["red", "white"] })).toEqual(["crown:rw", "holoStamp:rw"]);
    expect(keysOf({}, { colorKey: "m", colors: ["red", "white"] })).toEqual(["crown:m", "holoStamp:m"]);
    expect(keysOf({}, { colorKey: "c", colors: [], cardType: "artifact" })).toEqual(["crown:a", "holoStamp:c"]);
    expect(keysOf({}, { colorKey: "c", colors: [] })).toEqual(["crown:c", "holoStamp:c"]);
    // "auto" is a rare or mythic, as the run prints it (MUL #46 Juri, the
    // one uncommon, has none).
    expect(keysOf({}, { colorKey: "b", colors: ["black"], rarity: "uncommon" })).toEqual(["crown:b"]);
  });
});

const ALL_KEYS = [...MASTER_KEYS, ...TWO_COLOR_PAIRS];
const masters = [...ALL_KEYS, "a"].map((k) => [k, published(`ravnicacity/${k}.png`)] as const);
const plates = [...MASTER_KEYS, "a"].map((k) => [k, published(`ravnicacity/pt/${k}.png`)] as const);
const crowns = [...ALL_KEYS, "a"].map((k) => [k, published(`ravnicacitycrown/${k}.png`)] as const);
const notches = ALL_KEYS.map((k) => [k, published(`ravnicacityholostamp/${k}.png`)] as const);
const available = [...masters, ...plates, ...crowns, ...notches].every(([, b]) => b !== null);

describe.skipIf(!available)("the published objects (set FRAMES_BUILD_DIR if skipped)", () => {
  const read = async (rel: string) => sharp(published(rel)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (d: Buffer, w: number, x: number, y: number) => Array.from(d.subarray((y * w + x) * 4, (y * w + x) * 4 + 4));

  it("one notch piece under every key and pair", () => {
    expect(new Set(ALL_KEYS.map((k) => MANIFEST[`ravnicacityholostamp/${k}.png`].sha256)).size).toBe(1);
  });

  it("ravnicacity: 1500 × 2100, the black border, the corners cut, the window clear, one parchment, a pair's first colour left", async () => {
    const [w, u, r, m, ur] = await Promise.all(["w", "u", "r", "m", "ur"].map((k) => read(`ravnicacity/${k}.png`)));
    expect([w.info.width, w.info.height]).toEqual([1500, 2100]);
    for (const [x, y] of [[750, 8], [6, 1050], [1495, 1050], [750, 2090]]) {
      const [rr, gg, bb, a] = px(w.data, 1500, x, y);
      expect(a, `(${x}, ${y})`).toBe(255);
      expect(rr + gg + bb, `(${x}, ${y})`).toBeLessThan(30);
    }
    expect([px(w.data, 1500, 0, 0)[3], px(w.data, 1500, 1499, 0)[3], px(w.data, 1500, 0, 2099)[3], px(w.data, 1500, 1499, 2099)[3]]).toEqual([0, 0, 0, 0]);
    expect(px(w.data, 1500, 750, 700)[3]).toBe(0);
    // The title bar, the type bar and the box: the gold file's parchment on every key.
    for (const [x, y] of [[400, 160], [400, 1240], [400, 1600]]) {
      expect(px(u.data, 1500, x, y), `(${x}, ${y})`).toEqual(px(m.data, 1500, x, y));
      expect(px(r.data, 1500, x, y), `(${x}, ${y})`).toEqual(px(m.data, 1500, x, y));
    }
    // The ur pair: u's rims on the left, r's on the right.
    expect(px(ur.data, 1500, 300, 95)).toEqual(px(u.data, 1500, 300, 95));
    expect(px(ur.data, 1500, 1200, 95)).toEqual(px(r.data, 1500, 1200, 95));
  });

  it("ravnicacity plates: the gold plate's face on every key, the colour's gems", async () => {
    const [m, u] = await Promise.all([read("ravnicacity/pt/m.png"), read("ravnicacity/pt/u.png")]);
    expect([m.info.width, m.info.height]).toEqual([RAVNICA_PT_AT.width, RAVNICA_PT_AT.height]);
    // The face's centre: the same beige.
    expect(px(u.data, m.info.width, 143, 72)).toEqual(px(m.data, m.info.width, 143, 72));
    // A gem: blue on the blue plate (more blue than red), gold on the gold.
    let gem = -1;
    for (let i = 0; i < m.info.width * m.info.height && gem < 0; i += 1) {
      const o = i * 4;
      if (u.data[o + 3] === 255 && u.data[o + 2] > u.data[o] + 60) gem = i;
    }
    expect(gem).toBeGreaterThanOrEqual(0);
    expect(m.data[gem * 4]).toBeGreaterThan(m.data[gem * 4 + 2]);
  });

  it("ravnicacity plates: the face's half-way line on the digits' rows is the profile's ink span", async () => {
    // The face (~205) inside its dark outline: walk out from the plate's
    // centre column while the luminance stays ≥ 120, over the digits' rows
    // (1899–1958 px), and average each side's last light column.
    const span = getFrameProfile("ravnicacity").pt!.inkSpanPct!;
    for (const key of [...MASTER_KEYS, "a"]) {
      const plate = await read(`ravnicacity/pt/${key}.png`);
      const w = plate.info.width;
      const lum = (x: number, y: number) => {
        const [r, g, b, a] = px(plate.data, w, x, y);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) * (a / 255);
      };
      let lefts = 0;
      let rights = 0;
      let rows = 0;
      for (let y = 1899 - RAVNICA_PT_AT.y; y <= 1958 - RAVNICA_PT_AT.y; y += 1) {
        let l = 143;
        while (lum(l - 1, y) >= 120) l -= 1;
        let r = 143;
        while (lum(r + 1, y) >= 120) r += 1;
        lefts += l + RAVNICA_PT_AT.x;
        rights += r + 1 + RAVNICA_PT_AT.x;
        rows += 1;
      }
      expect(Math.abs(lefts / rows - (span.leftPct / 100) * 1500), key).toBeLessThanOrEqual(0.5);
      expect(Math.abs(rights / rows - (span.rightPct / 100) * 1500), key).toBeLessThanOrEqual(0.5);
    }
  });

  it("ravnicacityholostamp: its oval cut and ringed", async () => {
    const notch = await read("ravnicacityholostamp/w.png");
    expect([notch.info.width, notch.info.height]).toEqual([RAVNICA_NOTCH_BOX.width, RAVNICA_NOTCH_BOX.height]);
    expect(pieceNotchFindings(notch.data, RAVNICA_NOTCH.shape, RAVNICA_NOTCH.oval, 2, 2).failures).toEqual([]);
  });

  it("ravnicacitycrown: 1500 × 87, opaque over its bounds, a pair split down the dome's rib", async () => {
    const [b, r, br] = await Promise.all(["b", "r", "br"].map((k) => read(`ravnicacitycrown/${k}.png`)));
    expect([br.info.width, br.info.height]).toEqual([1500, 87]);
    expect(px(br.data, 1500, 600, 60)).toEqual(px(b.data, 1500, 600, 60));
    expect(px(br.data, 1500, 900, 60)).toEqual(px(r.data, 1500, 900, 60));
    expect(px(br.data, 1500, 50, 40)[3]).toBe(0);
  });
});
