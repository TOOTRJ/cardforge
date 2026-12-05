import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { MUTATE_REMINDER } from "@/lib/cards/mutate";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { artLayersFor, getFrameProfile } from "@/lib/cards/template-layout";
import { haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — the mutate frame in the Satori BAKE, on the REAL
// published masters (m15mutate/* at the manifest's sha256 — FRAMES_BUILD_DIR,
// else .frames-build; CI fetches them), held to what the 2020 printings
// measure (design-backup/mutate/research; lib/cards/mutate.ts MUTATE):
//   • the Mutate line in the see-through band (rows 1316–1581), four lines
//     as print sets it, from M15's rules column (print's ink 128–134);
//   • every other line in the box under the separator, none over the plate;
//   • ONE size for both parts (print: the same line pitch in both);
//   • the art showing through the type bar and the band (a picture of
//     another colour moves their pixels; the box's are the master's);
//   • a card with no Mutate line: the band empty, every line in the box.
// MUTATE_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = [
  ...["w", "u", "b", "r", "g", "m", "c"].map((k) => `m15mutate/${k}.png`),
  "m15mutate/ur.png",
  // M15's own pieces the frame draws: the P/T plates, the stamp's notch and
  // the crown (opt-in).
  "m15/pt/g.png",
  "m15/pt/m.png",
  "m15holostamp/g.png",
  "m15holostamp/m.png",
  "m15crown/m.png",
];
const SAVE_DIR = process.env.MUTATE_BAKE_SAVE_DIR ?? null;
const haveMasters = haveBucketMasters(KEYS);
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters(KEYS);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

const flatArt = new Map<string, string>();
async function flatArtUrl(rgb: [number, number, number] = [96, 120, 150]): Promise<string> {
  const key = rgb.join(",");
  if (!flatArt.has(key)) {
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } } }).png().toBuffer();
    flatArt.set(key, `data:image/png;base64,${png.toString("base64")}`);
  }
  return flatArt.get(key)!;
}

/** IKO #155 Gemrazer, as the import lands it (its oracle text). */
export function mutateCard(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Gemrazer",
    cost: "{3}{G}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Beast"],
    rarity: "rare",
    colorIdentity: ["green"],
    rulesText: `Mutate {1}{G}{G} ${MUTATE_REMINDER}\nReach, trample\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.`,
    flavorText: null,
    power: "4",
    toughness: "4",
    loyalty: null,
    defense: null,
    artistCredit: "Svetlin Velinov",
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "m15mutate", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, name: string, preset: RenderPreset = "hd", art?: [number, number, number]): Promise<Baked> {
  const res = await renderCardImage({ ...source, artUrl: source.artUrl ?? (await flatArtUrl(art)) }, preset, {
    brandMark: false,
    watermarkText: null,
    corners: "square",
  });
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

/** The ink rows in a region (rows with at least `min` pixels darker than
 *  `dark`), as runs: one per text line. */
function inkLines(img: Baked, x0: number, y0: number, x1: number, y1: number, dark = 70, min = 6) {
  const rows: number[] = [];
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) if (luma(px(img, x, y)) < dark) n++;
    if (n >= min) rows.push(y);
  }
  const runs: { y0: number; y1: number }[] = [];
  for (const y of rows) {
    const last = runs[runs.length - 1];
    if (last && y - last.y1 <= 4) last.y1 = y;
    else runs.push({ y0: y, y1: y });
  }
  return runs.filter((r) => r.y1 - r.y0 >= 12);
}
function inkLeft(img: Baked, x0: number, y0: number, x1: number, y1: number, dark = 70): number | null {
  for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) if (luma(px(img, x, y)) < dark) return x;
  return null;
}

describe("the mutate frame's picture is ONE picture (#862's check)", () => {
  it("the window, the see-through type bar and the band show one crop: no second, separately cropped layer", () => {
    const profile = getFrameProfile("m15mutate");
    const rect = profile.underFrameArt!.rect;
    for (const key of ["w", "u", "b", "r", "g", "m", "c"]) {
      // One picture: the art slot IS the under rect (as the station frames
      // and m15pw/c) — the renderers draw no second layer.
      expect(artLayersFor(profile, key, true), key).toEqual({ slot: rect, under: null });
    }
    // From the window's top to the band's foot (x 90–1412, y 235–1584 px).
    expect(rect.topPct).toBeLessThanOrEqual((236 / 2100) * 100);
    expect(rect.topPct + rect.heightPct).toBeGreaterThanOrEqual((1581 / 2100) * 100);
  });
});

describe.skipIf(!haveMasters)("the mutate frame, baked", () => {
  it("sets the Mutate line in the band — four lines from M15's rules column — and the rest in the box", async () => {
    const hd = await bake(mutateCard(), "g-gemrazer");
    expect([hd.width, hd.height]).toEqual([1500, 2100]);
    const band = inkLines(hd, 125, 1318, 1375, 1580);
    const box = inkLines(hd, 125, 1594, 1150, 1930);
    expect(band, "the band's four lines").toHaveLength(4);
    expect(box.length, "the box's lines").toBeGreaterThanOrEqual(3);
    const left = inkLeft(hd, 110, 1330, 200, 1570);
    expect(left).toBeGreaterThanOrEqual(126);
    expect(left).toBeLessThanOrEqual(136);
  }, 120_000);

  it("sets both parts at ONE size: the band's and the box's line pitch agree", async () => {
    const hd = await bake(
      mutateCard({
        rulesText: `Mutate {2}{G} ${MUTATE_REMINDER}\nWhenever this creature mutates, other creatures you control get +X/+X until end of turn, where X is the number of times this creature has mutated.`,
      }),
      "g-pitch",
    );
    const pitch = (runs: { y0: number; y1: number }[]) => (runs[runs.length - 1]!.y1 - runs[0]!.y1) / (runs.length - 1);
    const band = inkLines(hd, 125, 1318, 1375, 1580);
    const box = inkLines(hd, 125, 1594, 1150, 1930);
    expect(box.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs(pitch(band) - pitch(box)), `band ${pitch(band)} / box ${pitch(box)}`).toBeLessThanOrEqual(4);
    // Print's pitch: 56–63 px (62 px type at the ladder's 0.98 em: 60.8).
    expect(pitch(band)).toBeGreaterThanOrEqual(54);
    expect(pitch(band)).toBeLessThanOrEqual(64);
  }, 120_000);

  it("shows the picture through the type bar and the band, never through the box", async () => {
    const card = mutateCard({ rulesText: "", power: null, toughness: null } as never);
    const blue = await bake(card, "g-art-blue", "hd", [40, 60, 200]);
    const red = await bake(card, "g-art-red", "hd", [200, 40, 40]);
    const differs = (x: number, y: number) => {
      const a = px(blue, x, y);
      const b = px(red, x, y);
      return Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]);
    };
    expect(differs(750, 1240), "the type bar").toBeGreaterThan(40);
    expect(differs(750, 1450), "the band").toBeGreaterThan(40);
    expect(differs(750, 1750), "the box").toBe(0);
  }, 120_000);

  it("a card with no Mutate line leaves the band empty and sets every line in the box", async () => {
    const hd = await bake(mutateCard({ rulesText: "Reach, trample\nWhenever this creature attacks, draw a card." }), "g-no-mutate-line");
    expect(inkLines(hd, 125, 1330, 1375, 1575), "the band").toHaveLength(0);
    expect(inkLines(hd, 125, 1594, 1150, 1930).length, "the box").toBeGreaterThanOrEqual(2);
  }, 120_000);

  it("draws M15's crown and the gold-split pair (IKO #190 / #194 dress)", async () => {
    const crowned = await bake(
      mutateCard({
        title: "Illuna, Apex of Wishes",
        cost: "{2}{G}{U}{R}",
        colorIdentity: ["multicolor"],
        supertype: "Legendary",
        rarity: "mythic",
        frameStyle: { template: "m15mutate", finish: "regular", stamp: "auto", crown: true },
      } as never),
      "m-crowned",
    );
    // The crown's band over the border at row 52 (an uncrowned M15 master is
    // black there).
    expect(luma(px(crowned, 750, 52)), "the crown").toBeGreaterThan(40);
    const pair = await bake(
      mutateCard({
        title: "Lore Drakkis",
        cost: "{1}{U}{R}",
        colorIdentity: ["blue", "red"],
        frameStyle: { template: "m15mutate", finish: "regular", twoColor: true },
      } as never),
      "ur-pair",
    );
    // The split pinline: blue on the left of the box, red on the right.
    const left = px(pair, 102, 1700);
    const right = px(pair, 1396, 1700);
    expect(left[2], "blue pinline").toBeGreaterThan(left[0]);
    expect(right[0], "red pinline").toBeGreaterThan(right[2]);
  }, 120_000);
});
