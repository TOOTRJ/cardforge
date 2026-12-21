import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { frameAssetPathsFor, renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { bucketMaster, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.27, Room PR 2b — the Room's BORDERLESS dress (`m15borderlessroom`)
// in the Satori BAKE, on the REAL published objects (m15borderlessroom/*,
// room/*, room/rimfade/*, roomholostamp/k at the manifest's sha256 —
// FRAMES_BUILD_DIR, else .frames-build; CI fetches them):
//   • the art runs from the left border to the other three edges, under the
//     translucent bars, band and boxes — wherever the master is clear the
//     bake IS the art;
//   • the names and the doors' text are white (the plain Room's are dark);
//   • the left border is the plain Room's, byte for byte — with the
//     collector line turned down it — and Room PR 2's pieces (the rims'
//     ramp, the stamp's notch) are drawn on the dress as on the Room;
//   • a card on the plain Room reads no object of the dress.
// ROOM_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "m", "c"];
const MASTERS = KEYS.flatMap((k) => [`m15borderlessroom/${k}.png`, `room/${k}.png`]);
const PIECES = [...["in", "out"].flatMap((side) => KEYS.map((k) => `room/rimfade/${side}/${k}.png`)), "roomholostamp/k.png"];
const SAVE_DIR = process.env.ROOM_BAKE_SAVE_DIR ?? null;
const haveMasters = haveBucketMasters([...MASTERS, ...PIECES]);
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters([...MASTERS, ...PIECES]);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

const ART: [number, number, number] = [96, 120, 150];
let flatArt: string | null = null;
async function flatArtUrl(): Promise<string> {
  flatArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: ART[0], g: ART[1], b: ART[2] } } }).png().toBuffer()).toString("base64")}`;
  return flatArt;
}

/** DSK #342 Restricted Office // Lecture Hall (rare: W | U) — the
 *  borderless printing of DSK #227, each door in its own colour. */
function office(template: "room" | "m15borderlessroom", over: Partial<CardPreviewData> = {}, frame: Record<string, unknown> = {}): CardPreviewData {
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
    frameStyle: { template, finish: "regular", partColor: true, firstPartColor: ["white"], ...frame },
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
/** True when the two bakes are the same pixels across the rect. */
function sameIn(a: Baked, b: Baked, x0: number, y0: number, x1: number, y1: number): boolean {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * a.width + x) * 4;
      if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) return false;
    }
  return true;
}
const blueness = (p: readonly number[]) => p[2]! - p[0]!;

describe("frameAssetPathsFor — Room PR 2's pieces on the dress, as on the Room", () => {
  it("warms the rims' ramp and the stamp's notch (the masters go through frameUrl, as every frame's)", () => {
    const paths = frameAssetPathsFor(office("m15borderlessroom", {}, { stamp: "auto" }));
    expect(paths, JSON.stringify(paths)).toEqual(expect.arrayContaining(["/frames/room/rimfade/in/u.png", "/frames/room/rimfade/out/w.png", "/frames/roomholostamp/k.png"]));
    expect(paths).toEqual(frameAssetPathsFor(office("room", {}, { stamp: "auto" })));
  });
});

describe.skipIf(!haveMasters)("the Room's borderless dress, baked", () => {
  it("is the art wherever its master is clear — to the top, right and bottom edges", async () => {
    const hd = await bake(office("m15borderlessroom", { colorIdentity: ["white"], backFace: { title: "Prop Room", cost: "{2}{W}", card_type: "enchantment", subtypes: ["Room"], rules_text: "Untap each creature you control." } } as never, { partColor: undefined, firstPartColor: undefined }), "w-borderless");
    const { data, info } = await sharp(bucketMaster("m15borderlessroom/w.png")!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([hd.width, hd.height]);
    let clear = 0;
    const off: string[] = [];
    for (let y = 0; y < info.height; y += 7)
      for (let x = 0; x < info.width; x += 7) {
        if (data[(y * info.width + x) * 4 + 3] !== 0) continue;
        clear += 1;
        const p = px(hd, x, y);
        if (p.some((v, i) => Math.abs(v - ART[i]!) > 1)) off.push(`${x},${y}: ${p.join(" ")}`);
      }
    // (Ink — names, the type line, text — is drawn over a few clear pixels.)
    expect(clear).toBeGreaterThan(20_000);
    expect(off.length, off.slice(0, 5).join(" | ")).toBeLessThan(clear * 0.03);
    // The four corners of the art: the top-right and bottom-right corners
    // of the CARD (the art to both edges), and beside the left border.
    for (const [x, y] of [[2099, 0], [2099, 1499], [2060, 20], [160, 20], [160, 1480]] as const) {
      expect(px(hd, x, y), `${x},${y}`).toEqual(ART);
    }
    // The left border: black above and below the credit turned down it.
    expect(region(hd, 0, 0, 150, 60).max).toBeLessThan(30);
    expect(region(hd, 0, 1440, 150, 1500).max).toBeLessThan(30);
  }, 120_000);

  it("prints the doors' names and text in white — the plain Room's ink is dark", async () => {
    const dress = await bake(office("m15borderlessroom"), "wu-borderless");
    const room = await bake(office("room"), "wu-room");
    const unnamed = await bake(office("m15borderlessroom", { title: "", rulesText: "" } as never), "wu-borderless-unnamed");
    // Where the name and the text drew (they differ from the bake without
    // them), the dress's brightest ink is white; the Room's is not.
    let whitest = 0;
    let changed = 0;
    for (let y = 0; y < dress.height; y += 1)
      for (let x = 0; x < 1100; x += 1) {
        const i = (y * dress.width + x) * 4;
        if (dress.data[i] === unnamed.data[i] && dress.data[i + 1] === unnamed.data[i + 1] && dress.data[i + 2] === unnamed.data[i + 2]) continue;
        changed += 1;
        whitest = Math.max(whitest, Math.min(dress.data[i]!, dress.data[i + 1]!, dress.data[i + 2]!));
      }
    expect(changed).toBeGreaterThan(2_000);
    expect(whitest).toBe(255);
    // The plain Room's name sits on its opaque bar, dark ink on the colour.
    expect(sameIn(dress, room, 154, 0, 1100, 260)).toBe(false);
  }, 120_000);

  it("keeps the plain Room's left border and collector line, byte for byte", async () => {
    const lined = { setCode: "DSK", collectorNumber: "342", lang: "en" } as never;
    const dress = await bake(office("m15borderlessroom", lined, { collector: "2023" }), "wu-borderless-collector", "hd", true);
    const room = await bake(office("room", lined, { collector: "2023" }), "wu-room-collector", "hd", true);
    expect(sameIn(dress, room, 0, 0, 149, 1500)).toBe(true);
    // (…but the plain Room's masters' stray light hairline on x 149, rows
    // 72–1270 — no print has it, the dress leaves it out: black there.)
    expect(region(dress, 149, 0, 150, 1500).max).toBeLessThan(30);
    expect(region(room, 149, 72, 150, 1270).max).toBeGreaterThan(150);
    // (…the line drew: line 1's capitals on x 110.5.)
    expect(region(dress, 113, 98, 134, 200).max, "line 1").toBeGreaterThan(200);
  }, 120_000);

  it("draws Room PR 2's rim ramp and stamp on the dress", async () => {
    const stamped = await bake(office("m15borderlessroom", {}, { stamp: "auto" }), "wu-borderless-stamp");
    const plain = await bake(office("m15borderlessroom"), "wu-borderless-unstamped");
    // The ramp on the type bar's top rim (803): the white door's colour
    // before it, the blue door's after it, half-way at its middle.
    const white = blueness(px(plain, 600, 803));
    const blue = blueness(px(plain, 1600, 803));
    expect(blue - white).toBeGreaterThan(40);
    expect(Math.abs(blueness(px(plain, 1020, 803)) - white)).toBeLessThanOrEqual(2);
    expect(Math.abs(blueness(px(plain, 1166, 803)) - blue)).toBeLessThanOrEqual(2);
    expect(Math.abs(blueness(px(plain, 1093, 803)) - (white + blue) / 2)).toBeLessThan(0.12 * (blue - white));
    // The stamp: the black border risen over the art at the arch's crown,
    // the oval's silver on the border.
    expect(region(stamped, 182, 735, 189, 765).max, "the arch's crown").toBeLessThan(50);
    expect(region(plain, 182, 735, 189, 765).min, "the art there, unstamped").toBeGreaterThan(90);
    expect(region(stamped, 140, 720, 152, 780).min, "the oval's silver").toBeGreaterThan(120);
    expect(served?.fetched).toEqual(expect.arrayContaining(["room/rimfade/in/u.png", "room/rimfade/out/w.png", "roomholostamp/k.png"]));
  }, 120_000);
});
