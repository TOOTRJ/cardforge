import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { ROOM_REMINDER_TEXT } from "@/lib/cards/room";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.27 — the Room frame in the Satori BAKE, on the REAL published
// masters (room/* at the manifest's sha256 — FRAMES_BUILD_DIR, else
// .frames-build; CI fetches them):
//   • each door's name dark on its own name bar, its cost at its bar's end;
//   • ONE type line, white on the shared bar — the right door draws none of
//     its own (FrameProfile.secondFace.sharedType);
//   • the frame's own words in the band (the unlock reminder), white,
//     centred, on the two lines print sets them;
//   • each door's text dark in its own box, never across the gutter;
//   • a two-colour Room draws each door in its own colour (TODO 4.26's seam).
// ROOM_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = [
  ...["w", "u", "b", "r", "g", "m", "c"].map((k) => `room/${k}.png`),
  // A two-colour Room's rims, ramped across the seam (layout v83).
  ...["in", "out"].flatMap((side) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `room/rimfade/${side}/${k}.png`)),
];
const SAVE_DIR = process.env.ROOM_BAKE_SAVE_DIR ?? null;
const haveMasters = haveBucketMasters(KEYS);
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters(KEYS);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

let flatArt: string | null = null;
async function flatArtUrl(): Promise<string> {
  flatArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 96, g: 120, b: 150 } } }).png().toBuffer()).toString("base64")}`;
  return flatArt;
}

/** DSK #43 Bottomless Pool // Locker Room, as the import lands it. */
function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Bottomless Pool",
    cost: "{U}",
    cardType: "enchantment",
    supertype: null,
    subtypes: ["Room"],
    rarity: "uncommon",
    colorIdentity: ["blue"],
    rulesText: "When you unlock this door, return up to one target creature to its owner’s hand.",
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: "Diana Franco",
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "room", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: {
      title: "Locker Room",
      cost: "{4}{U}",
      card_type: "enchantment",
      subtypes: ["Room"],
      rules_text: "Whenever one or more creatures you control deal combat damage to a player, draw a card.",
    },
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, name: string, preset: RenderPreset = "hd"): Promise<Baked> {
  const res = await renderCardImage({ ...source, artUrl: source.artUrl ?? (await flatArtUrl()) }, preset, { brandMark: false, watermarkText: null, corners: "square" });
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

describe.skipIf(!haveMasters)("the Room frame, baked", () => {
  it("draws two doors, one type line, the band's reminder and each door's text in its own box", async () => {
    const hd = await bake(card(), "u-bottomless-pool");
    expect([hd.width, hd.height]).toEqual([2100, 1500]);
    // Each door's name: dark ink on its own name bar (print: 229–754, 1189–1623).
    expect(region(hd, 225, 96, 760, 152).min, "the left door's name").toBeLessThan(70);
    expect(region(hd, 1186, 96, 1640, 152).min, "the right door's name").toBeLessThan(70);
    // The shared type line: white on the dark bar, from print's 223 px.
    expect(region(hd, 222, 838, 700, 872).max, "the type line").toBeGreaterThanOrEqual(220);
    // The band's reminder: white, its two lines across the band's middle.
    expect(region(hd, 330, 925, 1870, 960).max, "the reminder's first line").toBeGreaterThanOrEqual(220);
    expect(region(hd, 520, 975, 1680, 1010).max, "the reminder's second line").toBeGreaterThanOrEqual(220);
    // …centred: nothing white at the band's ends.
    expect(region(hd, 230, 920, 300, 1020).max, "the band's left end").toBeLessThan(160);
    expect(region(hd, 1900, 920, 1975, 1020).max, "the band's right end").toBeLessThan(160);
    // Each door's text: dark ink in its own box, none in the gutter.
    expect(region(hd, 222, 1080, 1008, 1420).min, "the left door's text").toBeLessThan(80);
    expect(region(hd, 1183, 1080, 1969, 1420).min, "the right door's text").toBeLessThan(80);
    expect(region(hd, 1082, 1100, 1110, 1400).max, "the gutter").toBeLessThan(40);
  }, 120_000);

  it("prints ONE type line — the right door's words are never drawn", async () => {
    const hd = await bake(
      card({
        subtypes: [],
        backFace: { title: "Locker Room", cost: "{4}{U}", card_type: "creature", subtypes: ["Zombie", "Horror", "Werewolf", "Scarecrow"], rules_text: "Draw a card." },
      } as never),
      "u-one-type-line",
    );
    // "Enchantment" ends near 520 px; the right door's long type line would
    // run past 1000 if it were drawn on the shared bar.
    expect(region(hd, 222, 838, 520, 872).max).toBeGreaterThanOrEqual(220);
    expect(region(hd, 700, 838, 1700, 872).max, "no second type line").toBeLessThan(170);
  }, 120_000);

  it("draws each door in its own colour", async () => {
    const hd = await bake(
      card({
        title: "Restricted Office",
        cost: "{2}{W}{W}",
        colorIdentity: ["multicolor"],
        frameStyle: { template: "room", finish: "regular", partColor: true, firstPartColor: ["white"] },
        backFace: { title: "Lecture Hall", cost: "{5}{U}{U}", card_type: "enchantment", subtypes: ["Room"], rules_text: "Other permanents you control have hexproof.", color_identity: ["blue"] },
      } as never),
      "wu-restricted-office",
    );
    // The type bar's top rim: white over the left door, blue over the right.
    const left = px(hd, 600, 803);
    const right = px(hd, 1600, 803);
    expect(luma(left), `left rim ${left}`).toBeGreaterThan(200);
    expect(right[2] - right[0], `right rim ${right}`).toBeGreaterThan(120);
    // The doors' fields: the left body cream, the right body blue.
    expect(luma(px(hd, 170, 500))).toBeGreaterThan(150);
    const field = px(hd, 2020, 500);
    expect(field[2] - field[0]).toBeGreaterThan(60);
  }, 120_000);

  // The seam crosses the TRANSLUCENT bar and band, whose faces are the same
  // pixels in every key: a two-colour Room must draw them there exactly as a
  // one-colour Room does. The left half running 1 px under the right
  // (FRAME_SPLIT_OVERLAP_PX / the masks' SPLIT_OVERLAP) doubled that
  // column's alpha — a dark line down the bar and band (luma 43 against 61
  // at the 1050 px bake, in every finish). PartColorSeam.exact.
  describe.each([
    ["hd", "regular"],
    ["hd", "foil"],
    ["hd", "etched"],
    ["default", "regular"],
    ["default", "foil"],
    ["default", "etched"],
  ] as const)("the two-colour seam at %s, %s", (preset, finish) => {
    it("draws the bar and the band across the seam as a one-colour Room does", async () => {
      const office = (two: boolean) =>
        card({
          title: "Restricted Office",
          cost: "{2}{W}{W}",
          colorIdentity: two ? ["multicolor"] : ["white"],
          frameStyle: two
            ? { template: "room", finish, partColor: true, firstPartColor: ["white"] }
            : { template: "room", finish },
          backFace: {
            title: "Lecture Hall",
            cost: "{5}{U}{U}",
            card_type: "enchantment",
            subtypes: ["Room"],
            rules_text: "Other permanents you control have hexproof.",
            ...(two ? { color_identity: ["blue"] } : {}),
          },
        } as never);
      const two = await bake(office(true), `seam-${preset}-${finish}-wu`, preset);
      const one = await bake(office(false), `seam-${preset}-${finish}-w`, preset);
      const k = two.width / 2100;
      const seam = Math.round((two.width * 1096) / 2100);
      let worst = { diff: 0, at: "" };
      // The bar's face (812–886 HD) and the band's (912–1029 HD), inside
      // their rims, three columns either side of the seam.
      for (const [from, to] of [[812, 886], [912, 1029]] as const) {
        for (let y = Math.ceil(from * k) + 1; y < Math.floor(to * k) - 1; y++) {
          for (let x = seam - 3; x <= seam + 3; x++) {
            const diff = Math.abs(luma(px(two, x, y)) - luma(px(one, x, y)));
            if (diff > worst.diff) worst = { diff, at: `${x},${y}` };
          }
        }
      }
      expect(worst.diff, `the seam's column against a one-colour Room (worst at ${worst.at})`).toBeLessThanOrEqual(2);
      // …and the halves really are two colours: the bar's top rim.
      const rimY = Math.round(803 * k);
      expect(luma(px(two, Math.round(600 * k), rimY))).toBeGreaterThan(190);
      const right = px(two, Math.round(1600 * k), rimY);
      expect(right[2] - right[0]).toBeGreaterThan(100);
    }, 240_000);
  });

  it("is landscape, reads only the doors' masters, and says the reminder once", () => {
    const room = getFrameProfile("room");
    expect(room.orientation).toBe("landscape");
    expect(room.secondFace?.sharedType).toBe(true);
    expect(room.secondFace?.artSlot).toBeUndefined();
    expect(room.reminderBand?.text).toBe(ROOM_REMINDER_TEXT);
    // The bakes above read the two doors' masters from the bucket — and the
    // two-colour Rooms' rim ramp (layout v83): the right door's colour
    // fading in, the left door's fading out.
    expect(new Set(served?.fetched)).toEqual(new Set(["room/u.png", "room/w.png", "room/rimfade/in/u.png", "room/rimfade/out/w.png"]));
  });
});
