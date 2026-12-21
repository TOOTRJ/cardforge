import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenance from "@/lib/cards/frame-sources.json";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import {
  M15BORDERLESSPW_HOLO_STAMP,
  MH2SKETCHPW_HOLO_STAMP,
  TALL_WALKER_SHIFT_PCT,
  getFrameProfile,
  loyaltyBadgeAssetFor,
} from "@/lib/cards/template-layout";
import {
  MH2_SKETCH_WALKER_ARCH,
  MH2_SKETCH_WALKER_STAMP_FOLDERS,
  WALKER_ARCH,
  WALKER_ARCH_LIFT_PX,
  WALKER_BLACK_BAR_TOP,
  WALKER_NOTCH_BOX,
  buildBorderlessNotch,
} from "../../../scripts/lib/borderless-stamp.mjs";
import {
  BADGE_EDGE_PX,
  BADGE_RING_GAIN,
  H,
  SKETCH_WALKER,
  TALL_SHIFT_PX,
  W,
  WALKER_BADGES,
  WALKER_KEYS,
  WALKER_PAIRS,
  badgeFaceMask,
  composeSketchWalker,
  invertedShield,
  sketchBadge,
  regularRowOf,
  seeThroughRun,
  tallWalkerShape,
} from "../../../scripts/lib/mh2-sketch-walker.mjs";

// ---------------------------------------------------------------------------
// TODO 4.67's follow-up — the Modern Horizons 2 sketch WALKER
// (`mh2sketchpw`: MH2 #363 Dakkon, #367 Geyadrone Dihada, #368 Grist):
// PipGlyph's own re-cut of the published sketch masters onto the TALL
// walker's geometry, the published m15pw master's alpha with its rows
// re-mapped (scripts/lib/mh2-sketch-walker.mjs). The pure helpers are held
// here; where the published masters are on disk at the manifest's sha256
// (FRAMES_BUILD_DIR — the unit job's .frames-cache — or .frames-build) every
// published master and plate is held to its recipe, pixel for pixel.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}
const raw = async (bytes: Buffer) => sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

describe("the sketch walker's own loyalty-cost badges (4.5b b3)", () => {
  it("names its badges; every other walker keeps the M15 set", () => {
    const set = getFrameProfile("mh2sketchpw").loyaltyRows?.badgeSet;
    expect(set).toEqual({ up: "/frames/mh2sketchpw/loyaltyup.png", down: "/frames/mh2sketchpw/loyaltydown.png", zero: "/frames/mh2sketchpw/loyaltynaught.png" });
    expect(loyaltyBadgeAssetFor("+1", set)).toBe("/frames/mh2sketchpw/loyaltyup.png");
    expect(loyaltyBadgeAssetFor("−3", set)).toBe("/frames/mh2sketchpw/loyaltydown.png");
    expect(loyaltyBadgeAssetFor("0", set)).toBe("/frames/mh2sketchpw/loyaltynaught.png");
    // Every other walker: no set, the M15 badges as before — but the
    // ghostfire walker's two heights, which name their own (TODO 4.5b b3:
    // tests/unit/frames/ghostfire-walker.test.ts).
    const OWN_SETS = ["mh2sketchpw", "tarkirghostfirepw", "tarkirghostfirepwtall"];
    const others = FRAME_TEMPLATE_VALUES.filter((t) => !OWN_SETS.includes(t) && getFrameProfile(t).loyaltyRows);
    expect(others.length).toBeGreaterThan(0);
    for (const t of others) expect(getFrameProfile(t).loyaltyRows?.badgeSet, t).toBeUndefined();
    expect(loyaltyBadgeAssetFor("+1")).toBe("/frames/m15pw/loyaltyup.png");
    expect(loyaltyBadgeAssetFor("+1", null)).toBe("/frames/m15pw/loyaltyup.png");
    // Print's black digits on the white face.
    expect(getFrameProfile("mh2sketchpw").loyaltyRows?.badgeTextHex).toBe("#17120c");
  });

  it("names its badge pieces after the M15 set it inverts", () => {
    expect([...WALKER_BADGES]).toEqual(["loyaltyup", "loyaltydown", "loyaltynaught"]);
    const record = (provenance as Record<string, { colors?: Record<string, string[]> }>).mh2sketchpw;
    for (const name of WALKER_BADGES) expect(record?.colors?.[name]?.[0]).toMatch(new RegExp(`^public/frames/m15pw/${name}\\.png@`));
  });
});

describe("the sketch walker's stamp notch (a 4.67 follow-up)", () => {
  it("lifts its foot along the walkers' arch, in their box, over their bar (the walkers' arch itself); the borderless walkers' keep-out", () => {
    expect(MH2_SKETCH_WALKER_ARCH).toBe(WALKER_ARCH);
    expect(MH2_SKETCH_WALKER_ARCH.lift).toBe(WALKER_ARCH_LIFT_PX);
    expect(MH2_SKETCH_WALKER_ARCH.box).toBe(WALKER_NOTCH_BOX);
    expect(MH2_SKETCH_WALKER_ARCH.barTop).toBe(WALKER_BLACK_BAR_TOP);
    expect(WALKER_BLACK_BAR_TOP).toBe(1937);
    // The box ends on the rim's last row (1936), the bar's top one past it.
    expect(MH2_SKETCH_WALKER_ARCH.box.y + MH2_SKETCH_WALKER_ARCH.box.height).toBe(1938);
    const slot = MH2SKETCHPW_HOLO_STAMP;
    expect(slot.rect).toEqual(M15BORDERLESSPW_HOLO_STAMP.rect);
    expect(slot.anatomy === "holoStamp" && M15BORDERLESSPW_HOLO_STAMP.anatomy === "holoStamp" ? [slot.stamp.keepOut, slot.stamp.keepOutShape] : null).toEqual(
      M15BORDERLESSPW_HOLO_STAMP.anatomy === "holoStamp" ? [M15BORDERLESSPW_HOLO_STAMP.stamp.keepOut, M15BORDERLESSPW_HOLO_STAMP.stamp.keepOutShape] : null,
    );
    const folder = MH2_SKETCH_WALKER_STAMP_FOLDERS.mh2sketchpwholostamp;
    expect(Object.keys(folder.keys)).toEqual([...slot.keys]);
    for (const [key, master] of Object.entries(folder.keys)) expect(master, key).toBe(`mh2sketchpw/${key}`);
    expect(getFrameProfile("mh2sketchpw").overlays?.map((o) => o.anatomy)).toEqual(["holoStamp"]);
  });
});

describe("the sketch walker's helpers", () => {
  it("moves the type bar and the box's top by the tall walker's shift", () => {
    expect(TALL_SHIFT_PX).toBe(Math.round((TALL_WALKER_SHIFT_PCT / 100) * 2100));
    expect(SKETCH_WALKER.typeBar.from).toBe(SKETCH_WALKER.regular.typeBarTop - TALL_SHIFT_PX);
    expect(SKETCH_WALKER.box.from).toBe(SKETCH_WALKER.regular.boxTop - TALL_SHIFT_PX);
  });

  it("re-maps the regular walker's rows: the title as it is, the window at even steps, the bar moved, the foot as it is", () => {
    expect(regularRowOf(0)).toBe(0);
    expect(regularRowOf(211)).toBe(211);
    expect(regularRowOf(212)).toBe(212);
    expect(regularRowOf(1020)).toBeLessThan(SKETCH_WALKER.regular.typeBarTop);
    for (let y = 213; y < 1021; y += 1) expect(regularRowOf(y)).toBeGreaterThanOrEqual(regularRowOf(y - 1));
    expect(regularRowOf(1021)).toBe(1159);
    expect(regularRowOf(1175)).toBe(1313);
    expect(regularRowOf(1176)).toBe(1314);
    expect(regularRowOf(1300)).toBe(SKETCH_WALKER.regular.straightRow);
    expect(regularRowOf(1841)).toBe(1841);
    expect(regularRowOf(2099)).toBe(2099);
  });

  it("inverts the shield's luma and keeps its alpha", () => {
    const piece = Buffer.from([10, 20, 30, 255, 250, 250, 250, 128, 0, 0, 0, 0]);
    const out = invertedShield(piece);
    expect([...out.subarray(0, 4)]).toEqual([237, 237, 237, 255]);
    expect([...out.subarray(4, 8)]).toEqual([5, 5, 5, 128]);
    expect(out[11]).toBe(0);
    expect(piece[0]).toBe(10);
  });

  it("draws a badge by rule D: the face inverted, the ring at 0.6, a 2 px black line on both its sides", () => {
    // A 19 × 17 piece: a 5 × 3 black face in the middle, a 6 px light ring
    // round it, a 1 px clear border.
    const W2 = 19;
    const H2 = 17;
    const piece = Buffer.alloc(W2 * H2 * 4, 0);
    for (let y = 1; y < H2 - 1; y += 1) {
      for (let x = 1; x < W2 - 1; x += 1) {
        const o = (y * W2 + x) * 4;
        const isFace = x >= 7 && x <= 11 && y >= 7 && y <= 9;
        piece.fill(isFace ? 0 : 200, o, o + 3);
        piece[o + 3] = 255;
      }
    }
    expect(BADGE_EDGE_PX).toBe(2);
    expect(BADGE_RING_GAIN).toBe(0.6);
    const out = sketchBadge(piece, W2, H2);
    const at = (x: number, y: number) => [...out.subarray((y * W2 + x) * 4, (y * W2 + x) * 4 + 4)];
    // Along the centre row, from the face out: white, two black, two ring
    // grey (200 × 0.6), two black, then the clear border.
    expect([11, 12, 13, 14, 15, 16, 17, 18].map((x) => at(x, 8))).toEqual([
      [255, 255, 255, 255],
      [0, 0, 0, 255],
      [0, 0, 0, 255],
      [120, 120, 120, 255],
      [120, 120, 120, 255],
      [0, 0, 0, 255],
      [0, 0, 0, 255],
      [0, 0, 0, 0],
    ]);
    expect([...badgeFaceMask(piece, W2, H2)].reduce((a, b) => a + b, 0)).toBe(15);
    expect(piece[(8 * W2 + 9) * 4]).toBe(0); // pure: the input is untouched
  });

  it("finds a row's see-through run", () => {
    const row = Buffer.alloc(8 * 4, 255);
    row[2 * 4 + 3] = 0;
    row[5 * 4 + 3] = 100;
    expect(seeThroughRun(row, 0, 8)).toEqual([2, 5]);
    expect(seeThroughRun(Buffer.alloc(8 * 4, 255), 0, 8)).toBeNull();
  });

  it("names its sources — the sketch masters, the pairs the hybrid ones, the shape and the shield m15pw's", () => {
    const record = (provenance as Record<string, { converter?: string; colors?: Record<string, string[]> }>).mh2sketchpw;
    expect(record?.converter).toBe("scripts/build-mh2-sketch-layout-frames.mjs");
    for (const key of WALKER_KEYS) {
      expect(record?.colors?.[key]?.[0]).toMatch(new RegExp(`^mh2sketch/${key}\\.png@`));
      expect(record?.colors?.[`loyalty/${key}`]?.[0]).toMatch(new RegExp(`^m15pw/loyalty/${key}\\.png@`));
    }
    for (const pair of WALKER_PAIRS) expect(record?.colors?.[pair]?.[0]).toMatch(new RegExp(`^mh2sketch/${pair}-h\\.png@`));
  });
});

const READY =
  Boolean(published("m15pw/m.png")) &&
  [...WALKER_KEYS, ...WALKER_PAIRS].every((k) => published(`mh2sketchpw/${k}.png`)) &&
  WALKER_KEYS.every((k) => published(`mh2sketch/${k}.png`) && published(`m15pw/loyalty/${k}.png`) && published(`mh2sketchpw/loyalty/${k}.png`)) &&
  WALKER_PAIRS.every((p) => published(`mh2sketch/${p}-h.png`));

describe.skipIf(!READY)("the published sketch walker", () => {
  it("is its recipe's output, pixel for pixel — its alpha the tall shape's, its title bar's top rows the sketch master's own", async () => {
    const shape = tallWalkerShape((await raw(published("m15pw/m.png")!)).data);
    for (const key of [...WALKER_KEYS, ...WALKER_PAIRS]) {
      const pair = (WALKER_PAIRS as readonly string[]).includes(key);
      const sketch = (await raw(published(pair ? `mh2sketch/${key}-h.png` : `mh2sketch/${key}.png`)!)).data;
      const piece = await raw(published(`m15pw/loyalty/${pair ? "m" : key}.png`)!);
      const master = (await raw(published(`mh2sketchpw/${key}.png`)!)).data;
      const { out } = composeSketchWalker(sketch, shape, invertedShield(piece.data), [piece.info.width, piece.info.height]);
      expect(Buffer.compare(out, master), key).toBe(0);
      for (let i = 3; i < master.length; i += 4) if (master[i] !== shape[i]) throw new Error(`${key}: alpha at px ${(i - 3) / 4}`);
      // The card's top border and field: the sketch card's rows, as drawn.
      const rows = 70 * W * 4;
      const rgb = (b: Buffer) => {
        const copy = Buffer.from(b.subarray(0, rows));
        for (let i = 0; i < copy.length; i += 4) {
          copy[i + 3] = 0;
          if (master[i + 3] !== 255) copy[i] = copy[i + 1] = copy[i + 2] = 0;
        }
        return copy;
      };
      expect(Buffer.compare(rgb(master), rgb(sketch)), `${key}: rows 0–69`).toBe(0);
    }
    expect(W * H).toBe(1500 * 2100);
  }, 180_000);

  it("draws its loyalty-cost badges from the M15 set by rule D, pixel for pixel — print's white face, black line, grey ring, black outline", async () => {
    const lumaAt = (d: Buffer, o: number) => 0.299 * d[o]! + 0.587 * d[o + 1]! + 0.114 * d[o + 2]!;
    for (const name of WALKER_BADGES) {
      const m15 = await raw(fs.readFileSync(path.join(process.cwd(), "public/frames/m15pw", `${name}.png`)));
      const bytes = published(`mh2sketchpw/${name}.png`);
      expect(bytes, name).not.toBeNull();
      const piece = await raw(bytes!);
      const { width: w, height: h } = piece.info;
      expect([w, h]).toEqual([m15.info.width, m15.info.height]);
      expect(Buffer.compare(piece.data, sketchBadge(m15.data, w, h)), name).toBe(0);
      // Its structure along the centre row, from the middle out on both
      // sides: the face (m15pw's inverted: white), a black line (2–3 px),
      // the ring at 0.6 of m15pw's own value, a black outline (2 px; more
      // on the shadow's side), then clear.
      const face = badgeFaceMask(m15.data, w, h);
      const y = Math.floor(h / 2);
      for (const step of [-1, 1]) {
        const runs: { cls: string; n: number; ratio: number[] }[] = [];
        for (let x = Math.floor(w / 2); x >= 0 && x < w; x += step) {
          const o = (y * w + x) * 4;
          const L = lumaAt(piece.data, o);
          const cls = face[y * w + x] ? "face" : piece.data[o + 3]! < 200 ? "clear" : Math.round(L) === 0 ? "black" : "ring";
          const last = runs[runs.length - 1];
          if (last && last.cls === cls) last.n += 1;
          else runs.push({ cls, n: 1, ratio: [] });
          if (cls === "face") expect(Math.abs(L - (255 - lumaAt(m15.data, o))), `${name} face at ${x}`).toBeLessThanOrEqual(1);
          if (cls === "ring") expect(Math.abs(L - BADGE_RING_GAIN * lumaAt(m15.data, o)), `${name} ring at ${x}`).toBeLessThanOrEqual(1);
          if (cls === "clear") break;
        }
        expect(runs.map((r) => r.cls), `${name} ${step}`).toEqual(["face", "black", "ring", "black", "clear"]);
        expect(runs[0]!.n, `${name} ${step}`).toBeGreaterThan(40);
        // The face is white at its centre (m15pw's is black there).
        expect(Math.round(lumaAt(piece.data, (y * w + Math.floor(w / 2)) * 4)), name).toBeGreaterThanOrEqual(250);
        expect(runs[1]!.n, `${name} ${step}`).toBeGreaterThanOrEqual(2);
        expect(runs[1]!.n, `${name} ${step}`).toBeLessThanOrEqual(3);
        expect(runs[2]!.n, `${name} ${step}`).toBeGreaterThanOrEqual(5);
        // (Wider on the shadow's side, where the M15 badge's opaque shadow
        // at 0.6 is black too.)
        expect(runs[3]!.n, `${name} ${step}`).toBeGreaterThanOrEqual(2);
        expect(runs[3]!.n, `${name} ${step}`).toBeLessThanOrEqual(6);
      }
    }
  });

  it("draws every master's foot as the borderless walkers' do: the outline 1922–1925, an 11-row rim 1926–1936, the black bar from 1937", async () => {
    const folder = MH2_SKETCH_WALKER_STAMP_FOLDERS.mh2sketchpwholostamp;
    for (const masterRel of Object.values(folder.keys)) {
      const { data, info } = await raw(published(`${masterRel}.png`)!);
      const black = (y: number) => {
        for (let x = WALKER_NOTCH_BOX.x; x < WALKER_NOTCH_BOX.x + WALKER_NOTCH_BOX.width; x += 1) {
          const i = (y * info.width + x) * 4;
          if (data[i + 3] !== 255 || data[i]! > 8 || data[i + 1]! > 8 || data[i + 2]! > 8) return false;
        }
        return true;
      };
      const rows = Array.from({ length: 1945 - 1918 }, (_, i) => 1918 + i);
      expect(rows.filter(black), masterRel).toEqual([1922, 1923, 1924, 1925, ...rows.filter((y) => y >= WALKER_BLACK_BAR_TOP)]);
    }
  }, 180_000);

  it("publishes each stamp notch as its master's foot lifted along the arch, pixel for pixel", async () => {
    const folder = MH2_SKETCH_WALKER_STAMP_FOLDERS.mh2sketchpwholostamp;
    for (const [key, masterRel] of Object.entries(folder.keys)) {
      const master = await raw(published(`${masterRel}.png`)!);
      const bytes = published(`mh2sketchpwholostamp/${key}.png`);
      expect(bytes, key).not.toBeNull();
      const piece = await raw(bytes!);
      const { piece: want } = buildBorderlessNotch(master.data, master.info.width, MH2_SKETCH_WALKER_ARCH);
      expect([piece.info.width, piece.info.height]).toEqual([WALKER_NOTCH_BOX.width, WALKER_NOTCH_BOX.height]);
      expect(Buffer.compare(piece.data, want), key).toBe(0);
    }
  }, 180_000);

  it("draws the starting-loyalty plate as the m15pw shield with its luma inverted", async () => {
    for (const key of WALKER_KEYS) {
      const piece = await raw(published(`m15pw/loyalty/${key}.png`)!);
      const plate = await raw(published(`mh2sketchpw/loyalty/${key}.png`)!);
      expect([plate.info.width, plate.info.height]).toEqual([piece.info.width, piece.info.height]);
      expect(Buffer.compare(plate.data, invertedShield(piece.data)), key).toBe(0);
    }
  });
});
