import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  DUNGEON_KEYS,
  DUNGEON_TONES,
  FLOOR_BOX,
  FLOOR_GAIN,
  GRID_ALPHA,
  H,
  STONE_ANCHORS,
  STONE_MEASURED,
  W,
  WINDOW,
  stoneGainAt,
  toneDungeonFloor,
  toneDungeonMaster,
} from "@/scripts/lib/dungeon-2021.mjs";
import { DUNGEON_TONE_KEY } from "@/lib/cards/dungeon";
import { DUNGEON_ART_SLOT_PX, getFrameProfile } from "@/lib/cards/template-layout";
import { bucketMaster, haveBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.86 — the dungeon masters' recipe (scripts/build-dungeon-frames.mjs,
// its numbers scripts/lib/dungeon-2021.mjs): Card Conjurer's dungeon pack
// toned onto print's four stones. The data and the tone passes, and — where
// the published masters are on disk — that they hold print's measurements.
// ---------------------------------------------------------------------------

describe("the recipe's data", () => {
  it("builds the four tones, keyed as lib/cards/dungeon.ts keys them", () => {
    expect([...DUNGEON_KEYS].sort()).toEqual(["b", "c", "g", "u"]);
    for (const key of DUNGEON_KEYS) expect(DUNGEON_TONE_KEY[DUNGEON_TONES[key as keyof typeof DUNGEON_TONES] as keyof typeof DUNGEON_TONE_KEY]).toBe(key);
  });
  it("the stone's anchors are print ÷ the pack, row by row, down the card", () => {
    for (const key of DUNGEON_KEYS) {
      const anchors = STONE_ANCHORS[key];
      expect(anchors.map(([row]) => row)).toEqual([74, 251, 400, 800, 1200, 1600, 1740, 1875]);
      for (const [row, gain] of anchors) {
        const pack = STONE_MEASURED.pack[row as keyof typeof STONE_MEASURED.pack];
        const print = STONE_MEASURED.print[key as keyof typeof STONE_MEASURED.print][row as keyof typeof STONE_MEASURED.pack];
        gain.forEach((g: number, c: number) => expect(g * pack[c]!).toBeCloseTo(print[c]!, 6));
      }
    }
  });
  it("interpolates the gain between anchors and holds it past the ends", () => {
    const [[y0, g0], [y1, g1]] = STONE_ANCHORS.c;
    expect(stoneGainAt("c", 0)).toEqual(g0);
    expect(stoneGainAt("c", 3000)).toEqual(STONE_ANCHORS.c.at(-1)![1]);
    const mid = stoneGainAt("c", (y0 + y1) / 2);
    mid.forEach((g: number, c: number) => expect(g).toBeCloseTo((g0[c]! + g1[c]!) / 2, 9));
  });
  it("the floor's box is the profile's art slot", () => {
    expect(FLOOR_BOX).toEqual(DUNGEON_ART_SLOT_PX);
    const slot = getFrameProfile("dungeon").artSlot;
    expect(Math.round((slot.leftPct / 100) * 1500)).toBe(FLOOR_BOX.x0);
    expect(Math.round((slot.topPct / 100) * 2100)).toBe(FLOOR_BOX.y0);
  });
  it("the grid's darkness and the floor's gains are print's measures", () => {
    expect(GRID_ALPHA).toEqual({ c: 0.55, u: 0.6, g: 1.2, b: 0.55 });
    for (const key of DUNGEON_KEYS) {
      for (const g of FLOOR_GAIN[key]) {
        expect(g).toBeGreaterThan(0.9);
        expect(g).toBeLessThan(1.1);
      }
    }
  });
});

describe("the tone passes", () => {
  it("tones the stone where the mask says, the window's alpha by the grid's darkness, nothing else", () => {
    const rgba = new Uint8Array(W * H * 4);
    const mask = new Uint8Array(W * H * 4);
    const at = (x: number, y: number) => (y * W + x) * 4;
    // A stone pixel at the sides, a window pixel (the grid's α 95), a pill pixel.
    rgba.set([100, 100, 100, 255], at(70, 1000));
    mask[at(70, 1000) + 3] = 255;
    rgba.set([0, 0, 0, 95], at(190, 1000));
    rgba.set([40, 40, 40, 255], at(750, 160));
    const changed = toneDungeonMaster(rgba, mask, "u");
    expect(changed.stone).toBe(1);
    const gain = stoneGainAt("u", 1000);
    expect([...rgba.slice(at(70, 1000), at(70, 1000) + 3)]).toEqual(gain.map((g: number) => Math.round(100 * g)));
    expect(rgba[at(190, 1000) + 3]).toBe(Math.round(95 * GRID_ALPHA.u));
    expect([...rgba.slice(at(750, 160), at(750, 160) + 4)]).toEqual([40, 40, 40, 255]);
    expect(WINDOW).toEqual({ x0: 110, y0: 289, x1: 1390, y1: 1809 });
  });
  it("tones the floor and makes it opaque", () => {
    const floor = new Uint8Array([182, 182, 182, 200]);
    toneDungeonFloor(floor, "g");
    expect([...floor]).toEqual([...FLOOR_GAIN.g.map((g: number) => Math.round(182 * g)), 255]);
  });
});

const KEYS = DUNGEON_KEYS.flatMap((k) => [`dungeon/${k}.png`, `dungeon/floor/${k}.png`]);

describe.skipIf(!haveBucketMasters(KEYS))("the published masters (frames bucket)", () => {
  async function median(file: Buffer, x0: number, y0: number, x1: number, y1: number) {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const ch: number[][] = [[], [], []];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) ch[c]!.push(data[(y * info.width + x) * 4 + c]!);
    return ch.map((v) => v.sort((a, b) => a - b)[v.length >> 1]!);
  }
  it("each master's stone, mid-card, is its print's within 8 levels a channel; the window is clear between the grid lines", async () => {
    for (const key of DUNGEON_KEYS) {
      const master = bucketMaster(`dungeon/${key}.png`)!;
      const got = await median(master, 64, 1160, 84, 1240);
      const want = STONE_MEASURED.print[key as keyof typeof STONE_MEASURED.print][1200];
      got.forEach((v, c) => expect(Math.abs(v - want[c]!), `${key} channel ${c}`).toBeLessThanOrEqual(8));
      const { data } = await sharp(master).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect(data[(1049 * W + 790) * 4 + 3], `${key}: a cell's middle`).toBe(0);
    }
  });
  it("each floor is the art slot's size, opaque", async () => {
    for (const key of DUNGEON_KEYS) {
      const meta = await sharp(bucketMaster(`dungeon/floor/${key}.png`)!).metadata();
      expect([meta.width, meta.height]).toEqual([FLOOR_BOX.x1 - FLOOR_BOX.x0, FLOOR_BOX.y1 - FLOOR_BOX.y0]);
    }
  });
  it("frame-sources.json records the recipe for every key", () => {
    const provenance = JSON.parse(readFileSync("lib/cards/frame-sources.json", "utf8")).dungeon;
    expect(provenance.converter).toBe("scripts/build-dungeon-frames.mjs");
    expect(provenance.source).toBe("pipglyph");
    expect(Object.keys(provenance.colors).sort()).toEqual([...DUNGEON_KEYS, ...DUNGEON_KEYS.map((k) => `floor/${k}`)].sort());
  });
});
