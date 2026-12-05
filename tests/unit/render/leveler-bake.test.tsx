import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.5e — the leveler frame in the Satori BAKE, on the REAL published
// masters (m15leveler/* at the manifest's sha256 — FRAMES_BUILD_DIR, else
// .frames-build; CI fetches them), held to what the 2015 printings measure
// (design-backup/leveler/research, measurements.json; lib/cards/leveler.ts
// LEVELER):
//   • each band's text dark in its own band, the level bands' past the
//     arrows (print's ink from 310–313), none over the plates;
//   • the three P/Ts on their plates, digits centred near 1416 / 1616 /
//     1822 (print), the top band's the card's own;
//   • each arrow's two labels, "LEVEL" over the range, centred near x 168,
//     ink centres near 1584 / 1630 (band 2) and 1799 / 1845 (band 3);
//   • a card on the frame with no levels in its text draws its top band
//     alone and leaves the plates empty.
// LEVELER_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = [
  ...["w", "u", "b", "r", "g", "m", "c"].map((k) => `m15leveler/${k}.png`),
  // The opt-in pieces the frame declares (M15's): the stamp's notch and the crown.
  "m15holostamp/g.png",
  "m15crown/g.png",
];
const SAVE_DIR = process.env.LEVELER_BAKE_SAVE_DIR ?? null;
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

/** CMA #40 Hada Spy Patrol, as the import lands it (its oracle text). */
export function levelerCard(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Hada Spy Patrol",
    cost: "{1}{U}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Human", "Rogue"],
    rarity: "uncommon",
    colorIdentity: ["blue"],
    rulesText:
      "Level up {2}{U} ({2}{U}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-2\n2/2\nThis creature can’t be blocked.\nLEVEL 3+\n3/3\nShroud (This creature can’t be the target of spells or abilities.)\nThis creature can’t be blocked.",
    flavorText: null,
    power: "1",
    toughness: "1",
    loyalty: null,
    defense: null,
    artistCredit: "Zoltan Boros & Gabor Szikszai",
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "m15leveler", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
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

/** The dark ink's box in a region (luma under `dark`): rows and columns
 *  holding at least two such pixels. Null when there is none. */
export function inkBox(img: Baked, x0: number, y0: number, x1: number, y1: number, dark = 70) {
  const rows: number[] = [];
  const cols = new Map<number, number>();
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) {
      if (luma(px(img, x, y)) < dark) {
        n++;
        cols.set(x, (cols.get(x) ?? 0) + 1);
      }
    }
    if (n >= 2) rows.push(y);
  }
  const xs = [...cols.entries()].filter(([, n]) => n >= 2).map(([x]) => x);
  if (rows.length === 0 || xs.length === 0) return null;
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: rows[0]!, y1: rows[rows.length - 1]! };
}
const centre = (a: number, b: number) => (a + b) / 2;

describe.skipIf(!haveMasters)("the leveler frame, baked", () => {
  it("sets each band's text in its own band, past the arrows and short of the plates", async () => {
    const hd = await bake(levelerCard(), "u-hada-spy-patrol");
    expect([hd.width, hd.height]).toEqual([1500, 2100]);
    const top = inkBox(hd, 120, 1330, 1150, 1505);
    const level1 = inkBox(hd, 300, 1525, 1150, 1705);
    const level2 = inkBox(hd, 300, 1730, 1150, 1925);
    expect(top, "the top band's text").not.toBeNull();
    expect(level1, "the first level's text").not.toBeNull();
    expect(level2, "the second level's text").not.toBeNull();
    // Print's ink starts at 131–134 (top band) and 310–313 (level bands).
    expect(top!.x0).toBeGreaterThanOrEqual(128);
    expect(top!.x0).toBeLessThanOrEqual(138);
    expect(level1!.x0).toBeGreaterThanOrEqual(306);
    expect(level1!.x0).toBeLessThanOrEqual(318);
    // Never into the plates (from 1165).
    for (const band of [top!, level1!, level2!]) expect(band.x1).toBeLessThan(1160);
  }, 120_000);

  it("prints the three P/Ts on their plates and each arrow's LEVEL and range", async () => {
    const hd = await bake(levelerCard(), "u-values");
    // The P/Ts: digits centred on the plates (print 1416 / 1616 / 1822, ±8).
    const targets = [1416, 1616, 1822];
    for (const [i, cy] of targets.entries()) {
      const ink = inkBox(hd, 1225, cy - 38, 1360, cy + 40, 60);
      expect(ink, `plate ${i + 1}'s value`).not.toBeNull();
      expect(Math.abs(centre(ink!.y0, ink!.y1) - cy), `plate ${i + 1}'s digits' centre ${centre(ink!.y0, ink!.y1)}`).toBeLessThanOrEqual(8);
      expect(Math.abs(centre(ink!.x0, ink!.x1) - 1291), `plate ${i + 1}'s digits across`).toBeLessThanOrEqual(10);
    }
    // The labels: "LEVEL" and the range on each arrow (print: 1584 / 1630,
    // 1799 / 1845; x centre 168).
    for (const [word, range] of [
      [1584, 1630],
      [1799, 1845],
    ] as const) {
      const w = inkBox(hd, 112, word - 16, 226, word + 14, 60);
      const r = inkBox(hd, 112, range - 28, 226, range + 28, 60);
      expect(w, "LEVEL").not.toBeNull();
      expect(r, "the range").not.toBeNull();
      expect(Math.abs(centre(w!.y0, w!.y1) - word), `LEVEL's centre ${centre(w!.y0, w!.y1)}`).toBeLessThanOrEqual(6);
      expect(Math.abs(centre(r!.y0, r!.y1) - range), `the range's centre ${centre(r!.y0, r!.y1)}`).toBeLessThanOrEqual(6);
      expect(Math.abs(centre(w!.x0, w!.x1) - 168), "LEVEL across").toBeLessThanOrEqual(8);
      expect(Math.abs(centre(r!.x0, r!.x1) - 168), "the range across").toBeLessThanOrEqual(10);
    }
  }, 120_000);

  it("keeps the last band's text off the holofoil stamp and draws M15's crown (opt-in pieces print has: MH1 #168)", async () => {
    const hd = await bake(
      levelerCard({
        title: "Hexdrinker",
        cost: "{G}",
        colorIdentity: ["green"],
        supertype: "Legendary",
        rarity: "mythic",
        power: "2",
        toughness: "1",
        rulesText:
          "Level up {1} ({1}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 3-7\n4/4\nProtection from instants\nLEVEL 8+\n6/6\nProtection from everything. Whenever this creature attacks, you may pay {G}. If you do, it gets +2/+2 until end of turn and gains trample.",
        frameStyle: { template: "m15leveler", finish: "regular", stamp: "auto", crown: true },
      } as never),
      "g-stamped-crowned",
    );
    // The last band has its text…
    expect(inkBox(hd, 300, 1730, 1150, 1925), "the last band's text").not.toBeNull();
    // …and none of it over the stamp's arch (its keep-out, 655–845 ×
    // 1905–1924 at HD): there the card is the card with no last-band text.
    const bare = await bake(
      levelerCard({
        colorIdentity: ["green"],
        supertype: "Legendary",
        rarity: "mythic",
        rulesText: "Level up {1}\nLEVEL 3-7\n4/4\nProtection from instants\nLEVEL 8+\n6/6",
        frameStyle: { template: "m15leveler", finish: "regular", stamp: "auto", crown: true },
      } as never),
      "g-stamped-bare",
    );
    let differ = 0;
    for (let y = 1905; y < 1925; y++) for (let x = 655; x < 845; x++) if (luma(px(hd, x, y)) !== luma(px(bare, x, y))) differ++;
    expect(differ, "text over the stamp's arch").toBe(0);
    // The stamp's notch: its rim arches up into the box (print: ~1905 at x 750).
    expect(luma(px(hd, 750, 1910)), "the notch's rim").toBeLessThan(140);
    // The crown (M15's band, opt-in per card): its top over the border at
    // row 52, where an uncrowned M15 master's border is still black (its
    // frame starts at row 60).
    expect(luma(px(hd, 750, 52)), "the crown").toBeGreaterThan(40);
  }, 120_000);

  it("draws a card with no levels as its top band alone, the level plates empty", async () => {
    const hd = await bake(levelerCard({ rulesText: "Flying" }), "u-no-levels");
    expect(inkBox(hd, 120, 1330, 1150, 1505), "the top band's text").not.toBeNull();
    expect(inkBox(hd, 300, 1525, 1150, 1925), "no level text").toBeNull();
    // (Plate 2's face, inside its bevel.)
    expect(inkBox(hd, 1230, 1580, 1350, 1650, 60), "plate 2 empty").toBeNull();
    // (The arrows' faces, inside their bevels.)
    expect(inkBox(hd, 112, 1566, 220, 1662, 60), "no label on arrow 2").toBeNull();
    expect(inkBox(hd, 112, 1780, 220, 1876, 60), "no label on arrow 3").toBeNull();
  }, 120_000);
});
