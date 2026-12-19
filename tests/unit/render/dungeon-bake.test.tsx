import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import oracle from "@/tests/unit/cards/fixtures/dungeon-oracle.json";
import { DUNGEON } from "@/lib/cards/dungeon";
import { dungeonLayout } from "@/lib/cards/dungeon-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { LINE_FACE_METRICS } from "@/lib/cards/font-metrics";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.86 — the DUNGEON in the Satori BAKE, on the REAL published masters
// (dungeon/<c u g b> and the floors dungeon/floor/<c u g b> at the
// manifest's sha256 — FRAMES_BUILD_DIR, else .frames-build; CI fetches
// them):
//   • the tone's master (FrameStyle.dungeonTone), its floor in the map when
//     the card has no picture, the maker's picture there when it has one;
//   • the walls, doorways and ▽ arrows the layout draws (one SVG piece);
//   • each room's name and effect where the layout puts them;
//   • the 750 px bake draws the same at half size.
// DUNGEON_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = ["c", "u", "g", "b"].flatMap((k) => [`dungeon/${k}.png`, `dungeon/floor/${k}.png`]);
const SAVE_DIR = process.env.DUNGEON_BAKE_SAVE_DIR ?? null;
const haveMasters = haveBucketMasters(KEYS);
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters(KEYS);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

const byName = (name: string) => oracle.dungeons.find((d) => d.name === name)!.oracle_text;
const LOST_MINE = byName("Lost Mine of Phandelver");
const TOMB = byName("Tomb of Annihilation");

let redArt: string | null = null;
async function redArtUrl(): Promise<string> {
  redArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 40, b: 40 } } }).png().toBuffer()).toString("base64")}`;
  return redArt;
}

function card(rulesText: string, over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Lost Mine of Phandelver",
    cost: null,
    cardType: "dungeon",
    supertype: null,
    subtypes: [],
    rarity: "common",
    colorIdentity: ["colorless"],
    rulesText,
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: null,
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "dungeon", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, name: string, preset: RenderPreset = "hd"): Promise<Baked> {
  const res = await renderCardImage(source, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  if (SAVE_DIR) fs.writeFileSync(path.join(SAVE_DIR, `${name}.png`), png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
const px = (img: Baked, x: number, y: number): [number, number, number] => {
  const k = img.width / 1500;
  const i = (Math.round(y * k) * img.width + Math.round(x * k)) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
};
const luma = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
function dark(img: Baked, x0: number, y0: number, x1: number, y1: number): number {
  const k = img.width / 1500;
  let n = 0;
  for (let y = Math.round(y0 * k); y < Math.round(y1 * k); y++)
    for (let x = Math.round(x0 * k); x < Math.round(x1 * k); x++) {
      const i = (y * img.width + x) * 4;
      if (luma([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!]) < 70) n++;
    }
  return n;
}

describe.skipIf(!haveMasters)("the dungeon, baked", () => {
  it("draws Lost Mine on its stone: the floor, the walls and doors where the layout puts them, every room's text", async () => {
    const hd = await bake(card(LOST_MINE), "stone-lost-mine");
    expect([hd.width, hd.height]).toEqual([1500, 2100]);
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: LOST_MINE });
    // The floor in the map: light stone where no wall or text is.
    expect(luma(px(hd, 140, 330))).toBeGreaterThan(140);
    // A wall: dark across the row edge under the first row, away from doors.
    const edge = laid.rows[0]!.y1;
    expect(luma(px(hd, 600, edge))).toBeLessThan(80);
    // Each door: the white ▽ in the gap.
    for (const arrow of laid.geometry.arrows) expect(luma(px(hd, arrow.cx, arrow.top + 8)), `▽ at ${arrow.cx}`).toBeGreaterThan(220);
    // Every room's name and effect: ink inside its box.
    for (const room of laid.rooms) {
      expect(dark(hd, room.box.x0, room.box.y0 + 10, room.box.x1, room.box.y1 - 10), `room ${room.index}`).toBeGreaterThan(800);
    }
    // The outer wall's entry gap at the top centre: print's black band runs
    // on across it (PR 4: AFR #21), the floor under it — no wall's stone.
    expect(luma(px(hd, 750, DUNGEON.map.y0 - 10))).toBeLessThan(40);
    expect(luma(px(hd, 750, DUNGEON.map.y0 + 14))).toBeGreaterThan(110);
    // …and the exit gap at the bottom likewise, the floor above the band.
    expect(luma(px(hd, 750, DUNGEON.map.y1 + 10))).toBeLessThan(40);
    expect(luma(px(hd, 750, DUNGEON.map.y1 - 14))).toBeGreaterThan(110);
  }, 120_000);

  it("the walls are granite (PR 4): the body's luma varies along a wall, light flecks and dark", async () => {
    const hd = await bake(card(LOST_MINE), "stone-lost-mine-grain");
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: LOST_MINE });
    // Along the outer left wall’s body (x 108–127), mid-card.
    const values: number[] = [];
    for (let y = 900; y < 1100; y++) values.push(luma(px(hd, 117, y)));
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    expect(sd, "a flat wall has none").toBeGreaterThan(4);
    expect(mean).toBeLessThan(110);
    expect(laid.geometry.vWalls.length + laid.geometry.hWalls.length).toBeGreaterThan(0);
  }, 120_000);

  it("Undercity's Oracle text (PR 4): the entry line's ink on the stone between the name and the map, the map moved down", async () => {
    const UNDERCITY = byName("Undercity");
    const amethyst = { template: "dungeon", finish: "regular", dungeonTone: "amethyst" } as const;
    const hd = await bake(card(UNDERCITY, { title: "Undercity", frameStyle: amethyst }), "amethyst-undercity-entry");
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: UNDERCITY });
    const entry = laid.entry!;
    // The words: dark ink in the band, on its two lines.
    expect(dark(hd, 230, 240, 1270, entry.bandBottom), "the entry line's words").toBeGreaterThan(4000);
    // The stone beside them: the master's tone, light — no black band, no window.
    expect(luma(px(hd, 150, 300))).toBeGreaterThan(110);
    expect(luma(px(hd, 1350, entry.bandBottom - 20))).toBeGreaterThan(90);
    // The outer wall's band where the map's top moved to.
    expect(luma(px(hd, 400, entry.mapTop - 12))).toBeLessThan(60);
    expect(entry.mapTop).toBeGreaterThan(DUNGEON.map.y0 + 60);
  }, 120_000);

  it("Mad Mage (PR 4): a short room's name and effect share ONE line", async () => {
    const MAD_MAGE = byName("Dungeon of the Mad Mage");
    const slate = { template: "dungeon", finish: "regular", dungeonTone: "slate" } as const;
    const hd = await bake(card(MAD_MAGE, { title: "Dungeon of the Mad Mage", frameStyle: slate }), "slate-mad-mage");
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: MAD_MAGE });
    const inline = laid.rooms.filter((r) => r.inlineName);
    expect(inline).toHaveLength(4);
    for (const room of inline) {
      const band = [room.nameTop, room.nameTop + laid.nameSizePx] as const;
      expect(dark(hd, room.inlineName!.x0, band[0], room.inlineName!.x1, band[1]), "the name").toBeGreaterThan(400);
      expect(dark(hd, room.inlineName!.x1 + 20, band[0], room.box.x1, band[1]), "the effect, on the name's line").toBeGreaterThan(200);
      // Nothing under that line in the room.
      expect(dark(hd, room.box.x0 + 20, band[1] + 16, room.box.x1 - 20, room.box.y1 - 4), "no second line").toBe(0);
    }
  }, 120_000);

  it("paints each tone's own master and floor", async () => {
    const stone = await bake(card(LOST_MINE), "stone-plain");
    const slate = await bake(card(LOST_MINE, { frameStyle: { template: "dungeon", finish: "regular", dungeonTone: "slate" } }), "slate-plain");
    const amethyst = await bake(card(LOST_MINE, { frameStyle: { template: "dungeon", finish: "regular", dungeonTone: "amethyst" } }), "amethyst-plain");
    // The surround beside the map, mid-card: slate bluer than stone, amethyst purpler.
    const [sr, , sb] = px(stone, 72, 1000);
    const [ur, , ub] = px(slate, 72, 1000);
    const [ar, ag, ab] = px(amethyst, 72, 1000);
    expect(ub - ur).toBeGreaterThan(sb - sr);
    expect(ab).toBeGreaterThan(ag);
    expect(ar).toBeGreaterThan(ag);
  }, 120_000);

  it("draws the maker's picture in the map instead of the floor, under washes behind the rooms", async () => {
    const moss = { template: "dungeon", finish: "regular", dungeonTone: "moss" } as const;
    const hd = await bake(card(TOMB, { title: "Tomb of Annihilation", frameStyle: moss, artUrl: await redArtUrl(), artistCredit: "Ada Lovelace" }), "moss-tomb-art");
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: TOMB, artUrl: "x" });
    // In a doorway beside its ▽ the picture shows as it is…
    const arrow = laid.geometry.arrows[0]!;
    const [dr, dg] = px(hd, arrow.cx - 55, arrow.top + 13);
    expect(dr - dg, "the picture in a doorway").toBeGreaterThan(100);
    // …and in a room under its wash: lighter, still red.
    const room = laid.rooms[0]!.box;
    const [r, g] = px(hd, room.x0 + 12, room.y0 + 12);
    expect(r - g, "the picture under a room's wash").toBeGreaterThan(20);
    expect(g, "the wash lightens it").toBeGreaterThan(100);
    // The artist's credit in the border, bottom left: light ink on black.
    const plain = await bake(card(TOMB, { frameStyle: moss, artUrl: await redArtUrl() }), "moss-tomb-art-no-artist");
    const light = (img: Baked) => {
      let n = 0;
      for (let y = 1990; y < 2050; y++) for (let x = 92; x < 700; x++) if (luma(px(img, x, y)) > 150) n++;
      return n;
    };
    expect(light(hd), "the credit").toBeGreaterThan(500);
    expect(light(plain), "no artist, no credit").toBe(0);
    // …and no picture, no credit, whatever the artist field says: the floor
    // is the frame's (decision Q6).
    const floorOnly = await bake(card(TOMB, { frameStyle: moss, artistCredit: "Ada Lovelace" }), "moss-tomb-floor-artist");
    expect(light(floorOnly), "the floor credits no one").toBe(0);
  }, 120_000);

  it("centres a kerned name as the browser does (StatSlot.kernedRun)", async () => {
    // "Jester’s Mask": Beleren kerns ’ + s by −224/2048 em — Satori's box
    // alone set the ink ≈ 4 px left of the preview's at HD.
    const text = "Jester’s Mask — Scry 1. (Leads to: Vault)\nVault — Draw a card.";
    const hd = await bake(card(text, { title: "Kerning" }), "stone-kerned-name");
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: text });
    const room = laid.rooms[0]!;
    // The name's ink, row by row, inside the room's padding.
    let [l, r] = [Infinity, -Infinity];
    for (let y = room.nameTop; y < room.nameTop + laid.nameSizePx; y++) {
      for (let x = room.box.x0 + 20; x < room.box.x1 - 20; x++) {
        if (luma(px(hd, x, y)) < 70) [l, r] = [Math.min(l, x), Math.max(r, x)];
      }
    }
    // The kerned run is centred on the room's centre (750); its ink's
    // centre sits off that by half the difference of J's left and k's right
    // side bearings (Beleren's own numbers, lib/cards/font-metrics.ts).
    const { statGlyphs, unitsPerEm } = LINE_FACE_METRICS.display;
    const bearings = ((statGlyphs.J![1] - statGlyphs.k![2]) / 2) * (laid.nameSizePx / unitsPerEm);
    expect(Math.abs((l + r + 1) / 2 - (750 + bearings)), `ink ${l}–${r}`).toBeLessThanOrEqual(1.5);
  }, 120_000);

  it("draws the same map at the 750 px bake", async () => {
    const small = await bake(card(LOST_MINE), "stone-lost-mine-750", "default");
    expect([small.width, small.height]).toEqual([750, 1050]);
    const laid = dungeonLayout(getFrameProfile("dungeon"), { rulesText: LOST_MINE });
    expect(luma(px(small, 600, laid.rows[0]!.y1))).toBeLessThan(90);
    for (const room of laid.rooms) expect(dark(small, room.box.x0, room.box.y0 + 10, room.box.x1, room.box.y1 - 10)).toBeGreaterThan(150);
  }, 120_000);
});
