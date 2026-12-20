import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.27, Room PR 2 — the Room's new pieces in the Satori BAKE, on the
// REAL published objects (room/*, room/rimfade/*, roomholostamp/k at the
// manifest's sha256 — FRAMES_BUILD_DIR, else .frames-build; CI fetches
// them):
//   • the rims' ramp (layout v83): a Room whose doors paint two masters
//     fades the three cross-door rims from one door's colour into the
//     other's across the gutter, where they switched at the seam;
//   • the holofoil stamp (an addition, `frame_style.stamp`): the black
//     border risen into the left body's field strip, the upright oval over
//     it — on a rare with "auto", never on a common;
//   • the collector line (an addition, `frame_style.collector`): both lines
//     and the © slot's mark turned down the left border, where the plain
//     credit ran.
// A card with neither switch reads no new object. ROOM_BAKE_SAVE_DIR keeps
// the PNGs (local use only).
// ---------------------------------------------------------------------------

const MASTERS = ["w", "u", "b", "r", "g", "m", "c"].map((k) => `room/${k}.png`);
const PIECES = [
  ...["in", "out"].flatMap((side) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `room/rimfade/${side}/${k}.png`)),
  "roomholostamp/k.png",
];
const SAVE_DIR = process.env.ROOM_BAKE_SAVE_DIR ?? null;
const haveMasters = haveBucketMasters([...MASTERS, ...PIECES]);
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters([...MASTERS, ...PIECES]);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

let flatArt: string | null = null;
async function flatArtUrl(): Promise<string> {
  flatArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 96, g: 120, b: 150 } } }).png().toBuffer()).toString("base64")}`;
  return flatArt;
}

/** DSK #227 Restricted Office // Lecture Hall (rare: W | U), as the import
 *  lands it — each door in its own colour. */
function office(over: Partial<CardPreviewData> = {}, frame: Record<string, unknown> = {}): CardPreviewData {
  return {
    title: "Restricted Office",
    cost: "{2}{W}{W}",
    cardType: "enchantment",
    supertype: null,
    subtypes: ["Room"],
    rarity: "rare",
    colorIdentity: ["multicolor"],
    rulesText: "When you unlock this door, destroy all creatures with power 3 or greater.",
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: "Josu Hernaiz",
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "room", finish: "regular", partColor: true, firstPartColor: ["white"], ...frame },
    setIconUrl: null,
    setIconCode: null,
    backFace: {
      title: "Lecture Hall",
      cost: "{5}{U}{U}",
      card_type: "enchantment",
      subtypes: ["Room"],
      rules_text: "Other permanents you control have hexproof.",
      color_identity: ["blue"],
    },
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, name: string, preset: RenderPreset = "hd", brandMark = false): Promise<Baked> {
  const res = await renderCardImage({ ...source, artUrl: source.artUrl ?? (await flatArtUrl()) }, preset, { brandMark, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  if (SAVE_DIR) fs.writeFileSync(path.join(SAVE_DIR, `${name}.png`), png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
const px = (img: Baked, x: number, y: number): [number, number, number] => {
  const i = (y * img.width + x) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
};
const luma = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
function region(img: Baked, x0: number, y0: number, x1: number, y1: number) {
  let max = 0;
  let min = 255;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const l = luma(px(img, x, y));
      max = Math.max(max, l);
      min = Math.min(min, l);
    }
  return { max, min };
}
/** Blue's lead over red at a pixel: ≈ 0 on the white door's rim, high on the
 *  blue door's. */
const blueness = (p: readonly number[]) => p[2]! - p[0]!;

describe.skipIf(!haveMasters)("the Room's rims, stamp and collector line, baked", () => {
  it("fades the three cross-door rims from one door's colour into the other's across the gutter", async () => {
    const hd = await bake(office(), "wu-ramp");
    // The type bar's top rim (803), the rim between the bar and the band
    // (896) and the rim under the band (1043).
    for (const y of [803, 896, 1043]) {
      const before = blueness(px(hd, 1020, y));
      const quarter = blueness(px(hd, 1060, y));
      const middle = blueness(px(hd, 1093, y));
      const three = blueness(px(hd, 1126, y));
      const after = blueness(px(hd, 1166, y));
      const blue = blueness(px(hd, 1600, y));
      const white = blueness(px(hd, 600, y));
      // White door's colour before the ramp, the blue door's after it…
      expect(Math.abs(before - white), `row ${y}: before the ramp`).toBeLessThanOrEqual(2);
      expect(Math.abs(after - blue), `row ${y}: after the ramp`).toBeLessThanOrEqual(2);
      // …and rising steadily between them (the seam no longer switches).
      expect(quarter, `row ${y}`).toBeGreaterThan(before + 0.1 * (blue - white));
      expect(middle, `row ${y}`).toBeGreaterThan(quarter);
      expect(Math.abs(middle - (white + blue) / 2), `row ${y}: half-way at the ramp's middle`).toBeLessThan(0.12 * (blue - white));
      expect(three, `row ${y}`).toBeGreaterThan(middle);
      expect(three, `row ${y}`).toBeLessThan(blue - 0.1 * (blue - white));
    }
    // The bar's and the band's translucent faces between the rims are left
    // as the masters draw them (the seam test in room-bake.test.tsx holds
    // them to a one-colour Room's): the ramp reads only the rims.
    expect(served?.fetched).toEqual(expect.arrayContaining(["room/rimfade/in/u.png", "room/rimfade/out/w.png"]));
  }, 120_000);

  it("draws no ramp on a one-colour Room", async () => {
    const before = served?.fetched.length ?? 0;
    const hd = await bake(
      office({ colorIdentity: ["blue"], backFace: { title: "Lecture Hall", cost: "{5}{U}{U}", card_type: "enchantment", subtypes: ["Room"], rules_text: "Draw a card." } } as never, {
        partColor: undefined,
        firstPartColor: undefined,
      }),
      "u-no-ramp",
    );
    expect(blueness(px(hd, 1060, 803))).toBe(blueness(px(hd, 1130, 803)));
    expect(served?.fetched.slice(before).filter((k) => k.includes("rimfade") || k.startsWith("roomholostamp"))).toEqual([]);
  }, 120_000);

  it("stamps a rare on \"auto\": the black border risen over the field strip, the upright oval over it", async () => {
    const stamped = await bake(office({}, { stamp: "auto" }), "wu-stamp");
    const plain = await bake(office(), "wu-unstamped");
    // The arch: the field strip (154–193) black where the border rose — at
    // its crown (x 182–189 beside the oval's middle) and at its shoulders
    // past the oval's ends, where the unstamped Room shows its field.
    for (const [x0, y0, x1, y1, what] of [
      [182, 735, 189, 765, "the arch's crown"],
      [166, 686, 175, 694, "its upper shoulder"],
      [168, 800, 175, 806, "its lower shoulder"],
    ] as const) {
      expect(region(stamped, x0, y0, x1, y1).max, what).toBeLessThan(50);
      expect(region(plain, x0, y0, x1, y1).max, `${what}, unstamped`).toBeGreaterThan(190);
    }
    // The oval's silver, upright on the left border.
    expect(region(stamped, 140, 720, 152, 780).min, "the oval's silver").toBeGreaterThan(120);
    // Away from the arch the stamped Room is the unstamped one, pixel for pixel.
    for (const [x0, y0, x1, y1] of [[0, 0, 2100, 640], [0, 860, 2100, 1500], [200, 640, 2100, 860]] as const) {
      let same = true;
      for (let y = y0; y < y1 && same; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * stamped.width + x) * 4;
          if (stamped.data[i] !== plain.data[i] || stamped.data[i + 1] !== plain.data[i + 1] || stamped.data[i + 2] !== plain.data[i + 2]) {
            same = false;
            break;
          }
        }
      expect(same, `${x0},${y0}–${x1},${y1}`).toBe(true);
    }
    expect(served?.fetched).toEqual(expect.arrayContaining(["roomholostamp/k.png"]));
  }, 120_000);

  it("leaves a common unstamped on \"auto\" — the Room without the switch, byte for byte", async () => {
    const auto = await bake(office({ rarity: "common" } as never, { stamp: "auto" }), "wu-common-auto");
    const none = await bake(office({ rarity: "common" } as never), "wu-common");
    expect(auto.data.equals(none.data)).toBe(true);
  }, 120_000);

  it("turns the collector line down the left border: line 1 and the mark on one column, line 2 nearer the edge", async () => {
    const lined = office({ setCode: "DSK", collectorNumber: "227", lang: "en" } as never, { collector: "2023" });
    const hd = await bake(lined, "wu-collector", "hd", true);
    // Line 1 (R 0227): capitals 25 px tall standing on x 110.5 (the unturned
    // card's 1989.5), from 97 px down.
    expect(region(hd, 113, 98, 134, 200).max, "line 1").toBeGreaterThan(200);
    // Line 2 (DSK • EN, the brush, the artist): on x 71.9, nearer the edge.
    expect(region(hd, 74, 98, 96, 200).max, "line 2's set code").toBeGreaterThan(200);
    expect(region(hd, 74, 340, 96, 600).max, "line 2's artist").toBeGreaterThan(200);
    // Nothing between the two lines' columns, nothing left of line 2.
    expect(region(hd, 99, 98, 108, 600).max, "between the lines").toBeLessThan(90);
    // (Line 2's "J" descends to x 65, toward the card's edge.)
    expect(region(hd, 30, 98, 62, 600).max, "left of line 2").toBeLessThan(90);
    // The brand mark in the © slot: line 1's column, ending 1403 px down.
    expect(region(hd, 110, 1150, 136, 1400).max, "the mark").toBeGreaterThan(150);
    expect(region(hd, 100, 1410, 140, 1440).max, "past the mark's end").toBeLessThan(90);
  }, 120_000);
});
