import { describe, expect, it } from "vitest";
import {
  CC_OVERLAY_BANDS,
  CC_TEMPLATES,
  MH2,
  MH2_CROWN_BAND,
  MH2_HYBRID_FIELD_RAMP,
  MH2_MASK,
  MH2_PAIR_RAMP,
  MH2_PLATE_RIM,
  MH2_PRINT_TONES,
  clearOutsidePolygonRgba8,
  mh2CrownLayers,
  mh2FrameFile,
  mh2PairLayers,
  sourceTonesOf,
} from "../../../scripts/lib/cc-frames.mjs";
import { MH2_SKETCH_ARCH, MH2_SKETCH_ARCH_LIFT_PX as BUILD_LIFT, MH2_SKETCH_NOTCH_BOX, MH2_SKETCH_STAMP_FOLDERS } from "../../../scripts/lib/borderless-stamp.mjs";
import { PAIR_RAMPS, TWO_COLOR_PAIRS } from "../../../scripts/lib/pair-ramp.mjs";
import { COLLECTOR_TEMPLATES } from "@/lib/cards/collector-line";
import { M15_HOLO_STAMP_OVAL, MH2_SKETCH_ARCH_LIFT_PX, MH2SKETCH_HOLO_STAMP_KEEP_OUT_SHAPE, mh2SketchArchLiftAt } from "@/lib/cards/holo-stamp";
import { M15_FAMILY_TEMPLATES } from "@/lib/cards/m15-family";
import { PLATE_INK } from "@/lib/cards/plate-ink";
import { getFrameProfile, MH2SKETCH_CROWN, MH2SKETCH_HOLO_STAMP } from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import { FRAME_SET_ERA, FRAME_TEMPLATE_LABELS, FRAME_TEMPLATE_SET } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.67: the Modern Horizons 2 sketch showcase — Card Conjurer's 'Sketch
// Cards (MH2)' pack (packMH2.js, 1500 × 2100 native) built by
// scripts/import-cc-frames.mjs into `mh2sketch` and its artifact dress
// `mh2sketchartifact`, the crown band `mh2sketchcrown`, and the stamp notch
// `mh2sketchholostamp` (the published masters' own foot lifted:
// scripts/build-borderless-stamp.mjs). The recipe, its print tones, its
// pieces' keys and boxes against the profiles, as data (the pixels are the
// dev bucket's, checked by the builds and the frames-published check).
// ---------------------------------------------------------------------------

type Layer = { src: string; mask?: string; right?: string; ramp?: number[]; at?: unknown };
const colors = (template: string) => (CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates: Record<string, string> }>)[template];

describe("the Modern Horizons 2 sketch recipe", () => {
  it("the spell frame is the pack's frames whole — `c` its artifact frame — with its plates per key", () => {
    const def = colors("mh2sketch");
    for (const k of ["w", "u", "b", "r", "g", "m"]) expect(def.colors[k], k).toEqual([{ src: `${MH2}/${k}.png` }]);
    expect(def.colors.c).toEqual([{ src: `${MH2}/a.png` }]);
    expect(mh2FrameFile("c")).toBe(`${MH2}/a.png`);
    for (const k of ["w", "u", "b", "r", "g", "m"]) expect(def.plates[k], k).toBe(`${MH2}/${k}pt.png`);
    // The colourless key's plate, the hybrid dress's (#375): the artifact's silver.
    expect(def.plates.c).toBe(`${MH2}/apt.png`);
  });

  it("the artifact dress is the artifact frame with the colour's pinline, box and bars — the silver plate under every key", () => {
    const def = colors("mh2sketchartifact");
    expect(def.colors.c).toEqual([{ src: `${MH2}/a.png` }]);
    for (const k of ["w", "u", "b", "r", "g", "m"]) {
      expect(def.colors[k], k).toEqual([
        { src: `${MH2}/a.png` },
        { src: `${MH2}/${k}.png`, mask: MH2_MASK.pinline },
        { src: `${MH2}/${k}.png`, mask: MH2_MASK.title },
        { src: `${MH2}/${k}.png`, mask: MH2_MASK.type },
      ]);
    }
    for (const k of ["w", "u", "b", "r", "g", "c", "m"]) expect(def.plates[k], k).toBe(`${MH2}/apt.png`);
  });

  it("builds the pairs print shows: the gold-split and hybrid dresses on the spell frame, the gold-bar split on the artifact dress", () => {
    expect(MH2_PAIR_RAMP).toEqual([...PAIR_RAMPS.pinline]);
    expect(MH2_HYBRID_FIELD_RAMP).toEqual([...PAIR_RAMPS.frame]);
    const spell = colors("mh2sketch").colors;
    const art = colors("mh2sketchartifact").colors;
    for (const pair of TWO_COLOR_PAIRS) {
      const [a, b] = pair.split("");
      const split = { src: `${MH2}/${a}.png`, right: `${MH2}/${b}.png`, ramp: [...PAIR_RAMPS.pinline], mask: MH2_MASK.pinline };
      expect(spell[pair], pair).toEqual([{ src: `${MH2}/m.png` }, split]);
      expect(spell[`${pair}-h`], pair).toEqual([
        { src: `${MH2}/${a}.png`, right: `${MH2}/${b}.png`, ramp: [...PAIR_RAMPS.frame] },
        { src: `${MH2}/a.png`, mask: MH2_MASK.title },
        { src: `${MH2}/a.png`, mask: MH2_MASK.type },
        split,
      ]);
      expect(art[pair], pair).toEqual([{ src: `${MH2}/a.png` }, { src: `${MH2}/m.png`, mask: MH2_MASK.title }, { src: `${MH2}/m.png`, mask: MH2_MASK.type }, split]);
      expect(art[`${pair}-h`], pair).toBeUndefined();
    }
    expect(() => mh2PairLayers("wu", "hybrid", "artifact")).toThrow();
    // Never the pack's own right-half masks (print turns the box's foot at
    // ~740 px, where mh2/rightHalf.png turns it at 533).
    for (const def of [colors("mh2sketch"), colors("mh2sketchartifact")]) {
      for (const layers of Object.values(def.colors)) for (const l of layers) expect(l.mask ?? "", l.src).not.toMatch(/rightHalf/);
    }
  });

  it("tones the regions ≥ 9 levels off print as each FILE loads, through the pack's own masks", () => {
    expect(Object.keys(MH2_PRINT_TONES).sort()).toEqual(["b", "g", "m", "r"]);
    expect(Object.keys(MH2_PRINT_TONES.m).sort()).toEqual(["title", "type"]);
    // The gold title bar takes the type bar's tone (white paper on the pack: no gain from white).
    expect(MH2_PRINT_TONES.m.title).toEqual(MH2_PRINT_TONES.m.type);
    for (const [letter, tones] of Object.entries(MH2_PRINT_TONES)) {
      const entry = sourceTonesOf(mh2FrameFile(letter));
      expect(entry, letter).not.toBeNull();
      for (const region of Object.keys(tones)) expect(entry!.masks[region], `${letter} ${region}`).toBe(MH2_MASK[region as keyof typeof MH2_MASK]);
    }
    // The white, blue and artifact files are drawn as they are.
    for (const letter of ["w", "u", "a"]) expect(sourceTonesOf(mh2FrameFile(letter)), letter).toBeNull();
  });

  it("the crown band is the pack's crown at its bounds, 1:1, the slot's keys, a pair's two crowns lerped", () => {
    const band = (CC_OVERLAY_BANDS as unknown as Record<string, { keys: readonly string[] }>).mh2sketchcrown;
    expect(band.keys).toEqual(MH2_CROWN_BAND.keys);
    expect([...MH2SKETCH_CROWN.keys]).toEqual([...MH2_CROWN_BAND.keys]);
    expect(MH2SKETCH_CROWN.rect.heightPct).toBeCloseTo((MH2_CROWN_BAND.rows / 2100) * 100, 10);
    expect(MH2_CROWN_BAND.compositeSize).toEqual({ width: 1500, height: 2100 });
    expect(mh2CrownLayers("w")).toEqual([{ src: `${MH2}/crowns/w.png`, at: { ...MH2_CROWN_BAND.crown } }]);
    expect(mh2CrownLayers("rw")).toEqual([{ src: `${MH2}/crowns/r.png`, at: { ...MH2_CROWN_BAND.crown }, right: `${MH2}/crowns/w.png`, ramp: [...PAIR_RAMPS.pinline] }]);
    expect(() => mh2CrownLayers("l")).toThrow();
    expect(MH2SKETCH_CROWN.keyMap).toEqual({ c: "a" });
  });

  it("clears each plate's paper outside its rim — one outline, the plate image's px, both templates", () => {
    expect(CC_TEMPLATES.mh2sketch.plateRim).toBe(MH2_PLATE_RIM);
    expect(CC_TEMPLATES.mh2sketchartifact.plateRim).toBe(MH2_PLATE_RIM);
    expect(MH2_PLATE_RIM.size).toEqual({ width: 306, height: 151 });
    for (const [x, y] of MH2_PLATE_RIM.polygon) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(306);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(151);
    }
    // The plate's face and the digits' box are inside it (the pack's text
    // bounds, 0.796 / 0.9029 × 0.1367 / 0.0372 of the card, in plate px).
    const face = { x0: 0.796 * 1500 - 1122, y0: 0.9029 * 2100 - 1847.2, x1: (0.796 + 0.1367) * 1500 - 1122, y1: (0.9029 + 0.0372) * 2100 - 1847.2 };
    const probe = new Uint8Array(306 * 151 * 4).fill(255);
    clearOutsidePolygonRgba8(probe, 306, 151, MH2_PLATE_RIM.polygon, MH2_PLATE_RIM.samples);
    const alpha = (x: number, y: number) => probe[(Math.floor(y) * 306 + Math.floor(x)) * 4 + 3];
    for (const [x, y] of [[face.x0, face.y0], [face.x1, face.y0], [face.x0, face.y1], [face.x1, face.y1]]) expect(alpha(x!, y!)).toBe(255);
    // The paper above and left of the plate is gone, the corner's black too.
    for (const [x, y] of [[5, 5], [20, 60], [150, 4], [300, 5], [5, 148]]) expect(alpha(x!, y!)).toBe(0);
  });

  it("clearOutsidePolygonRgba8: alpha × coverage, colour untouched, anti-aliased on the edge", () => {
    const data = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i += 1) data.set([10, 20, 30, 200], i * 4);
    clearOutsidePolygonRgba8(data, 4, 4, [[1, 1], [3, 1], [3, 3], [1, 3]], 4);
    const a = (x: number, y: number) => data[(y * 4 + x) * 4 + 3];
    expect([a(1, 1), a(2, 2), a(0, 0), a(3, 3), a(0, 2)]).toEqual([200, 200, 0, 0, 0]);
    expect(Array.from(data.slice(0, 3))).toEqual([10, 20, 30]);
    const edge = new Uint8Array(2 * 1 * 4).fill(255);
    clearOutsidePolygonRgba8(edge, 2, 1, [[0, 0], [1.5, 0], [1.5, 1], [0, 1]], 4);
    expect([edge[3], edge[7]]).toEqual([255, 128]);
    expect(() => clearOutsidePolygonRgba8(new Uint8Array(3), 1, 1, [[0, 0], [1, 0], [1, 1]])).toThrow(/RGBA/);
  });

  it("the stamp's notch: the published masters' own foot lifted along print's arch, the slot's box and keys", () => {
    expect([...BUILD_LIFT]).toEqual([...MH2_SKETCH_ARCH_LIFT_PX]);
    const r = MH2SKETCH_HOLO_STAMP.rect;
    const box = MH2_SKETCH_NOTCH_BOX;
    expect([r.leftPct, r.topPct, r.widthPct, r.heightPct]).toEqual([(box.x / 1500) * 100, (box.y / 2100) * 100, (box.width / 1500) * 100, (box.height / 2100) * 100]);
    // Every lifted pixel inside the box: the lift is 0 at its outermost
    // columns, and the lifted foot's top row (liftTop − the centre's lift) is in it.
    expect(mh2SketchArchLiftAt(box.x)).toBe(0);
    expect(mh2SketchArchLiftAt(box.x + box.width - 1)).toBe(0);
    expect(MH2_SKETCH_ARCH.liftTop! - BUILD_LIFT[0]!).toBeGreaterThanOrEqual(box.y);
    expect(box.y + box.height).toBe(MH2_SKETCH_ARCH.barTop);
    const folder = MH2_SKETCH_STAMP_FOLDERS.mh2sketchholostamp;
    expect(Object.keys(folder.keys)).toEqual([...MH2SKETCH_HOLO_STAMP.keys]);
    for (const [key, master] of Object.entries(folder.keys)) expect(master, key).toBe(`mh2sketch/${key}`);
    for (const pair of TWO_COLOR_PAIRS) expect(folder.sharedBy[pair], pair).toEqual([`mh2sketch/${pair}-h`, `mh2sketchartifact/${pair}`]);
    expect(MH2SKETCH_HOLO_STAMP.anatomy === "holoStamp" ? MH2SKETCH_HOLO_STAMP.stamp.oval : null).toEqual(M15_HOLO_STAMP_OVAL);
    // The keep-out follows the arch: highest at the centre, nothing outside the piece.
    expect(MH2SKETCH_HOLO_STAMP_KEEP_OUT_SHAPE.length).toBeGreaterThan(30);
    for (const rect of MH2SKETCH_HOLO_STAMP_KEEP_OUT_SHAPE) {
      expect(rect.leftPct).toBeGreaterThanOrEqual((box.x / 1500) * 100 - 1e-9);
      expect(rect.leftPct + rect.widthPct).toBeLessThanOrEqual(((box.x + box.width) / 1500) * 100 + 1e-9);
    }
  });
});

describe("the Modern Horizons 2 sketch profiles", () => {
  it("are showcase frames of their own set, in the M15 family, on the collector line's list, black-bordered all round", () => {
    for (const t of ["mh2sketch", "mh2sketchartifact"] as const) {
      expect(FRAME_TEMPLATE_SET[t]).toBe("modernhorizons2");
      expect(M15_FAMILY_TEMPLATES).toContain(t);
      expect(COLLECTOR_TEMPLATES as readonly string[]).toContain(t);
      expect(EDGE_CONTRACTS[t], t).toBeDefined();
      expect(getFrameProfile(t).overlays?.map((o) => o.anatomy)).toEqual(["crown", "holoStamp"]);
    }
    expect(FRAME_SET_ERA.modernhorizons2).toBe("showcase");
    expect(FRAME_TEMPLATE_LABELS.mh2sketch).toBe("Sketch");
    expect(FRAME_TEMPLATE_LABELS.mh2sketchartifact).toBe("Sketch Artifact");
    expect(getFrameProfile("mh2sketch").twoColorMasters).toEqual(["split", "hybrid"]);
    expect(getFrameProfile("mh2sketchartifact").twoColorMasters).toEqual(["split"]);
  });

  it("draw the pack's plates at its bounds, a plate-ink entry for each", () => {
    for (const t of ["mh2sketch", "mh2sketchartifact"] as const) {
      const pt = getFrameProfile(t).pt!;
      expect(pt.plateAssetPathTemplate).toBe(`/frames/${t}/pt/{color}.png`);
      expect(pt.plateRect).toEqual({ leftPct: 74.8, topPct: 87.96, widthPct: 20.4, heightPct: 7.2 });
      expect(PLATE_INK[pt.plateAssetPathTemplate!], t).toBeDefined();
    }
  });

  it("keep the rules out of the plate's RIM, never the paper round it (the importer clears it: MH2_PLATE_RIM)", () => {
    // The ink starts where the outline does — its leftmost and topmost px,
    // half covered or more — so the table can't drift back to the patch.
    const xs = MH2_PLATE_RIM.polygon.map(([x]) => x);
    const ys = MH2_PLATE_RIM.polygon.map(([, y]) => y);
    const ink = PLATE_INK["/frames/mh2sketch/pt/{color}.png"]!;
    // (measure-plate-ink.mjs rounds outward to 1e-4.)
    const down = (v: number) => Math.floor(v * 1e4) / 1e4;
    expect(ink.left).toBe(down(Math.floor(Math.min(...xs)) / 306));
    expect(ink.top).toBe(down(Math.floor(Math.min(...ys)) / 151));
    expect(ink.left * 306 + 1122).toBeGreaterThan(1122 + 35);
    expect(ink.top * 151.2 + 1847.2).toBeGreaterThan(1847.2 + 10);
    // …and the artifact dress's silver plate, whose own alpha starts lower still.
    const art = PLATE_INK["/frames/mh2sketchartifact/pt/{color}.png"]!;
    expect(art.left).toBeGreaterThanOrEqual(ink.left);
    expect(art.top).toBeGreaterThanOrEqual(ink.top);
  });

  it("cover the pack's window, a px wider and taller than the accurate masters'", () => {
    const slot = getFrameProfile("mh2sketch").artSlot;
    const px = { left: (slot.leftPct / 100) * 1500, top: (slot.topPct / 100) * 2100, right: ((slot.leftPct + slot.widthPct) / 100) * 1500, bottom: ((slot.topPct + slot.heightPct) / 100) * 2100 };
    // The window 115–1384 × 237–1165 (inclusive) with the art-window check's 0.05 % to spare.
    expect(px.left).toBeLessThanOrEqual(115 - 0.75);
    expect(px.top).toBeLessThanOrEqual(237 - 1.05);
    expect(px.right).toBeGreaterThanOrEqual(1385 + 0.75);
    expect(px.bottom).toBeGreaterThanOrEqual(1166 + 1.05);
    expect(getFrameProfile("mh2sketchartifact").artSlot).toEqual(slot);
  });
});
