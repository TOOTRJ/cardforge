import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { OMEN_RECIPE as O, OMEN_STAMP } from "../../../scripts/lib/omen-2025.mjs";
import { PREPARE_STAMP } from "../../../scripts/lib/prepare-2026.mjs";
import { OMEN_ARCH, OMEN_STAMP_FOLDERS, buildBorderlessNotch, withPageOver } from "../../../scripts/lib/borderless-stamp.mjs";
import provenanceJson from "@/lib/cards/frame-sources.json";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { OMEN_HOLO_STAMP, OMEN_PAGE, getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { OMEN_HOLO_STAMP_KEEP_OUT_SHAPE, OMEN_LIFT_TOP_PX, PREPARE_ARCH_LIFT_PX } from "@/lib/cards/holo-stamp";

// ---------------------------------------------------------------------------
// TODO 4.27 — the Omen frame's masters are PipGlyph's own derivation
// (scripts/build-prepare-frames.mjs --only omen), every number DATA in
// scripts/lib/omen-2025.mjs, measured on print. This holds the recipe, the
// profile the renderers read and the published objects together:
//   • every text slot of the profile sits inside the piece of the master it
//     is printed on (the spell's name and type on their bars, its rules in
//     the page's box, the creature's rules in the right box);
//   • the recipe's pieces tile the page (bars inside the rim's rectangle,
//     the page box under the type bar, the creature's edge right of the
//     outline);
//   • provenance names every source the run reads, and the bucket holds a
//     PNG and a WebP of every key, its page and its notch;
//   • the stamp's arch is the Prepare arch, its box and lift rows the app's;
//   • on the real masters (FRAMES_BUILD_DIR at the manifest's sha256): the
//     page is opaque and its bars' fill is print's tone.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as Record<string, { source: string; converter: string; colors: Record<string, string[]>; sourceFiles: string[] }>;
const BASE = O.base as Record<string, string>;
const BARS = O.barSources as Record<string, string>;
const W = 1500;
const H = 2100;
const px = (rect: Rect) => ({ x0: (rect.leftPct * W) / 100, x1: ((rect.leftPct + rect.widthPct) * W) / 100, y0: (rect.topPct * H) / 100, y1: ((rect.topPct + rect.heightPct) * H) / 100 });

describe("the Omen recipe", () => {
  const profile = getFrameProfile("omen");
  const page = profile.adventure!;

  it("builds the seven keys from published masters", () => {
    expect(O.keys).toEqual(["w", "u", "b", "r", "g", "m", "c"]);
    for (const key of O.keys) {
      expect(MANIFEST[`${BASE[key]}.png`], BASE[key]).toBeDefined();
      expect(MANIFEST[`${BARS[key]}.png`], BARS[key]).toBeDefined();
    }
    // The colourless key is the artifact frame (m15/c is see-through).
    expect(O.base.c).toBe("m15artifact/c");
    // Print shows the five colours alone; m and c take the mean.
    expect(Object.keys(O.print).sort()).toEqual(["b", "g", "r", "u", "w"]);
    for (const [key, p] of Object.entries(O.print)) {
      expect(p.printings.length, key).toBeGreaterThanOrEqual(2);
      expect(p.creaturePrintings.length, key).toBeGreaterThanOrEqual(2);
      // The bevel ratios run from the bars' first inner rows to their last.
      expect(O.bars.name.topRow).toBe(O.bars.name.rows[0] + O.bars.outline);
      expect(O.bars.type.topRow).toBe(O.bars.type.rows[0] + O.bars.outline);
      expect(O.bars.name.bottomRow + p.nameBottom.length - 1, key).toBe(O.bars.name.rows[1] - O.bars.outline);
      expect(O.bars.type.bottomRow + p.typeBottom.length - 1, key).toBe(O.bars.type.rows[1] - O.bars.outline);
    }
  });

  it("prints every text where the master paints its piece", () => {
    const name = px(page.title.rect);
    const type = px(page.type.rect);
    const spell = px(page.rules.rect);
    const creature = px(profile.rules.rect);
    const centre = (r: { y0: number; y1: number }) => (r.y0 + r.y1) / 2;
    const [nameTop, nameBottom] = O.bars.name.rows;
    const [typeTop, typeBottom] = O.bars.type.rows;
    expect(centre(name)).toBeGreaterThan(nameTop + 20);
    expect(centre(name)).toBeLessThan(nameBottom - 20);
    expect(centre(type)).toBeGreaterThan(typeTop + 20);
    expect(centre(type)).toBeLessThan(typeBottom - 20);
    // The bars run from their curved left end (its flat part at x0) to the
    // square right end; the text inside both.
    for (const bar of [name, type]) {
      expect(bar.x0).toBeGreaterThan(O.bars.x0 + O.bars.outline + 20);
      expect(bar.x1).toBeLessThanOrEqual(O.bars.x1 - O.bars.outline);
    }
    // The spell's rules inside the page's box (clear of its shaded edges).
    expect(spell.x0).toBeGreaterThanOrEqual(O.pageBox.cols[0]);
    expect(spell.x1).toBeLessThanOrEqual(O.pageBox.right.from + 0.5);
    expect(spell.y0).toBeGreaterThanOrEqual(O.pageBox.top.through);
    expect(spell.y1).toBeLessThanOrEqual(O.pageBox.bottom.from);
    // The creature's rules right of the page's outline, in M15's box.
    expect(creature.x0).toBeGreaterThanOrEqual(O.creatureEdge.toCol + 4);
    expect(creature.y1).toBeLessThanOrEqual(O.creatureEdge.rows[1]);
  });

  it("tiles the page: the bars inside the rim, the box under the type bar, the creature's edge past the outline", () => {
    const rect = O.rim.rect;
    for (const bar of [O.bars.name, O.bars.type]) {
      expect(bar.rows[0]).toBeGreaterThan(rect.y0);
      expect(bar.rows[1]).toBeLessThan(O.pageBox.rows[0]);
    }
    expect(O.bars.name.rows[1]).toBeLessThan(O.bars.type.rows[0]);
    // The rim over the name bar is the rectangle's (print's 7.7 px; the
    // bars' 8.6 px dilation round their ends is clipped at its top), and
    // the bars' square ends sit inside its right edge.
    expect(O.bars.name.rows[0] - rect.y0).toBeGreaterThan(7);
    expect(O.bars.name.rows[0] - rect.y0).toBeLessThan(O.rim.rimWidth);
    expect(O.bars.x1 + O.rim.rimWidth).toBeLessThanOrEqual(rect.x1);
    // The page's box inside the rim; the creature's edge right of the thin
    // outline (its centre `thin.centre` past the rim).
    expect(O.pageBox.cols[0]).toBeGreaterThan(rect.x0);
    expect(O.pageBox.cols[1]).toBeLessThan(rect.x1);
    expect(O.pageBox.rows[1]).toBeLessThan(rect.y1);
    expect(O.creatureEdge.toCol).toBeGreaterThan(rect.x1 + O.outline.thin.centre);
    // The bar-end lift rises from 0 and covers the bars' half-heights.
    const lift = O.bars.endLift;
    for (let i = 1; i < lift.length; i++) expect(lift[i]!).toBeGreaterThanOrEqual(lift[i - 1]!);
    expect(lift.length - 1).toBeGreaterThanOrEqual((O.bars.name.rows[1] - O.bars.name.rows[0] + 1) / 2);
    // The page overlay holds every pixel the page paints.
    expect(O.page.cols[0]).toBeLessThan(O.bars.x0 - O.rim.rimWidth - 13.5);
    expect(O.page.cols[1]).toBeGreaterThanOrEqual(O.outline.cols[1]);
  });

  it("names its sources in provenance, and the bucket holds every key, page and notch", () => {
    const entry = PROVENANCE.omen!;
    expect(entry.source).toBe("pipglyph");
    expect(entry.converter).toBe("scripts/build-prepare-frames.mjs --only omen");
    expect(Object.keys(entry.colors).sort()).toEqual([...O.keys].sort());
    expect(entry.sourceFiles).toEqual([...new Set(O.keys.flatMap((k) => [`${BASE[k]}.png`, `${BARS[k]}.png`]))].sort());
    for (const key of O.keys) {
      for (const ext of ["png", "webp"]) {
        const file = MANIFEST[`omen/${key}.${ext}`];
        expect(file, `omen/${key}.${ext}`).toBeDefined();
        expect([file!.width, file!.height]).toEqual([W, H]);
        const overlay = MANIFEST[`omen/page/${key}.${ext}`];
        expect(overlay, `omen/page/${key}.${ext}`).toBeDefined();
        expect([overlay!.width, overlay!.height]).toEqual([O.page.cols[1] - O.page.cols[0] + 1, O.page.rows[1] - O.page.rows[0] + 1]);
        const notch = MANIFEST[`omenholostamp/${key}.${ext}`];
        expect(notch, `omenholostamp/${key}.${ext}`).toBeDefined();
        expect([notch!.width, notch!.height]).toEqual([OMEN_STAMP.box.width, OMEN_STAMP.box.height]);
      }
    }
    // The page overlay's rect is the profile's partPage slot, px for px —
    // even px, whole at the 750 bake.
    const slot = (profile.overlays ?? []).find((s) => s.anatomy === "partPage")!;
    expect(slot).toBe(OMEN_PAGE);
    const box = px(slot.rect);
    expect([box.x0, box.x1, box.y0, box.y1].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([O.page.cols[0], O.page.cols[1] + 1, O.page.rows[0], O.page.rows[1] + 1]);
    for (const v of [O.page.cols[0], O.page.cols[1] + 1, O.page.rows[0], O.page.rows[1] + 1]) expect(v % 2, String(v)).toBe(0);
  });

  it("the stamp's notch: the Prepare arch lifted from each side's own foot, the slot's box and keys", () => {
    expect([...OMEN_ARCH.lift]).toEqual([...PREPARE_STAMP.lift]);
    expect([...PREPARE_ARCH_LIFT_PX]).toEqual([...PREPARE_STAMP.lift]);
    expect({ ...OMEN_ARCH.liftTopBySide }).toEqual(OMEN_STAMP.liftTop);
    expect({ ...OMEN_LIFT_TOP_PX }).toEqual(OMEN_STAMP.liftTop);
    const r = OMEN_HOLO_STAMP.rect;
    const box = OMEN_STAMP.box;
    expect([r.leftPct, r.topPct, r.widthPct, r.heightPct]).toEqual([(box.x / 1500) * 100, (box.y / 2100) * 100, (box.width / 1500) * 100, (box.height / 2100) * 100]);
    // Every lifted pixel inside the box: the page's lifted foot's top row.
    expect(OMEN_STAMP.liftTop.page - PREPARE_STAMP.lift[0]!).toBeGreaterThanOrEqual(box.y);
    expect(box.y + box.height).toBe(OMEN_STAMP.barTop);
    for (const v of [box.x, box.y, box.width, box.height]) expect(v % 2, String(v)).toBe(0);
    const folder = OMEN_STAMP_FOLDERS.omenholostamp;
    expect(Object.keys(folder.keys)).toEqual([...OMEN_HOLO_STAMP.keys]);
    // The seven masters' own pieces, and each with each other colour's page
    // drawn on it at the page overlay's own place (the slot is page-keyed).
    expect(OMEN_HOLO_STAMP.anatomy === "holoStamp" && OMEN_HOLO_STAMP.pageKeyed).toBe(true);
    expect({ ...folder.pageAt }).toEqual({ x: O.page.cols[0], y: O.page.rows[0] });
    for (const [key, master] of Object.entries(folder.keys)) {
      const [own, page] = key.split("/page-");
      expect(master, key).toBe(`omen/${own}`);
      expect(folder.pageOver[key], key).toBe(page === undefined ? undefined : `omen/page/${page}`);
      if (page !== undefined) expect(page, key).not.toBe(own);
    }
    expect(Object.keys(folder.pageOver)).toHaveLength(7 * 6);
    for (const key of OMEN_HOLO_STAMP.keys) {
      for (const ext of ["png", "webp"]) {
        const notch = MANIFEST[`omenholostamp/${key}.${ext}`];
        expect(notch, `omenholostamp/${key}.${ext}`).toBeDefined();
        expect([notch!.width, notch!.height]).toEqual([box.width, box.height]);
      }
    }
    // The keep-out reaches both boxes: columns left of 750 down to the page's
    // rules rect, right of it to the creature's.
    const shape = OMEN_HOLO_STAMP_KEEP_OUT_SHAPE.map(px);
    const left = shape.filter((s) => s.x1 <= 750);
    const right = shape.filter((s) => s.x0 >= 750);
    expect(left.length).toBeGreaterThan(0);
    expect(right.length).toBeGreaterThan(0);
    expect(Math.max(...left.map((s) => s.y1))).toBeGreaterThanOrEqual(px(getFrameProfile("omen").adventure!.rules.rect).y1);
    expect(Math.max(...right.map((s) => s.y1))).toBeGreaterThanOrEqual(px(getFrameProfile("omen").rules.rect).y1);
  });
});

// The real masters, where a build of them is at hand (CI fetches the bucket).
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
function master(key: string): Buffer | null {
  const rel = `omen/${key}.png`;
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
const haveMasters = O.keys.every((k) => master(k) !== null);

describe.skipIf(!haveMasters)("the Omen masters", () => {
  it("are opaque over the page and the creature's box", async () => {
    // (One expect per key, not per pixel: the sweep is half a million reads.)
    for (const key of O.keys) {
      const { data } = await sharp(master(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const clear: string[] = [];
      for (let y = 1320; y <= 1930; y += 3) {
        for (let x = 98; x <= 1390; x += 3) if (data[(y * W + x) * 4 + 3] !== 255) clear.push(`${x},${y}`);
      }
      expect(clear.slice(0, 5), key).toEqual([]);
    }
  }, 30_000);

  it("paint the bars and the page's box in print's tone (the five measured keys, within 12 levels)", async () => {
    for (const [key, p] of Object.entries(O.print)) {
      const { data } = await sharp(master(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const median = (x0: number, x1: number, y0: number, y1: number) =>
        [0, 1, 2].map((c) => {
          const v: number[] = [];
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) v.push(data[(y * W + x) * 4 + c]!);
          return v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
        });
      const type = median(580, 720, 1445, 1500);
      for (let c = 0; c < 3; c++) expect(Math.abs(type[c]! - p.typeFill[c]!), `${key} type bar ${type} vs ${p.typeFill}`).toBeLessThanOrEqual(12);
      const box = median(130, 700, 1560, 1900);
      for (let c = 0; c < 3; c++) expect(Math.abs(box[c]! - p.pageBox[c]!), `${key} page box ${box} vs ${p.pageBox}`).toBeLessThanOrEqual(12);
    }
  });

  // The page runs down into the arch (the independent check of #856): over a
  // page of ANOTHER colour the master's own notch painted its own page's
  // foot; the page-keyed piece is the foot of the master and page the card
  // really paints, lifted.
  it("a page-keyed notch is the lifted foot of its master with the page drawn on it", async () => {
    const rgba = async (rel: string) => {
      const file = path.join(BUILD, rel);
      expect(MANIFEST[rel], rel).toBeDefined();
      const bytes = fs.readFileSync(file);
      expect(createHash("sha256").update(bytes).digest("hex"), rel).toBe(MANIFEST[rel]!.sha256);
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data, width: info.width };
    };
    const folder = OMEN_STAMP_FOLDERS.omenholostamp;
    const box = OMEN_STAMP.box;
    const over = (piece: Buffer, base: Buffer) => {
      const out = Buffer.from(base);
      for (let y = 0; y < box.height; y++) {
        for (let x = 0; x < box.width; x++) {
          const s = (y * box.width + x) * 4;
          const a = piece[s + 3]! / 255;
          const d = ((box.y + y) * W + box.x + x) * 4;
          for (let c = 0; c < 3; c++) out[d + c] = Math.round(piece[s + c]! * a + out[d + c]! * (1 - a));
        }
      }
      return out;
    };
    // TDM #178's look (a green creature, a black page) and three more.
    for (const [own, page] of [["g", "b"], ["w", "u"], ["m", "w"], ["c", "r"]] as const) {
      const key = `${own}/page-${page}`;
      const pageImage = await rgba(`omen/page/${page}.png`);
      const drawn = withPageOver((await rgba(`omen/${own}.png`)).data, W, pageImage.data, pageImage.width, folder.pageAt);
      const piece = (await rgba(`omenholostamp/${key}.png`)).data;
      expect(Buffer.compare(piece, buildBorderlessNotch(drawn, W, OMEN_ARCH).piece), key).toBe(0);
      // …and the master's own piece over the same card is the bug it fixes:
      // the page side painted in the creature's page colour.
      const wrong = over((await rgba(`omenholostamp/${own}.png`)).data, drawn);
      const right = over(piece, drawn);
      let differ = 0;
      for (let i = 0; i < right.length; i += 4) {
        if (Math.max(Math.abs(right[i]! - wrong[i]!), Math.abs(right[i + 1]! - wrong[i + 1]!), Math.abs(right[i + 2]! - wrong[i + 2]!)) > 8) differ += 1;
      }
      expect(differ, key).toBeGreaterThan(500);
    }
  }, 30_000);
});
