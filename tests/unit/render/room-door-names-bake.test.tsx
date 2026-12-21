import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { renderCardImage } from "@/lib/render/card-image";
import { haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// Layout v85 (TODO 4.27, "Room follow-ups" (c) and (d)) in the Satori BAKE,
// on the REAL published masters (FRAMES_BUILD_DIR, else .frames-build):
//   • (c) a long door name before a three-pip cost is set at print's size —
//     DSK #4's Porcelain Gallery {4}{W}{W}: print's name ink is 1189–1747
//     (558 px wide, 21 px before the first disc); ours was 495 px wide (the
//     2 % band gap, 66 px) and is ~532 now (71 px) — and still never meets
//     the cost;
//   • (d) the set symbol's keyline on the dark bar: white round a common's
//     black symbol, BLACK round an uncommon's, a rare's and a mythic's, as
//     every printed Room draws them, on the plain Room and the borderless.
// ROOM_V85_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = ["room/w.png", "m15borderlessroom/w.png"];
const SAVE_DIR = process.env.ROOM_V85_SAVE_DIR ?? null;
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

/** DSK #4 Dollmaker's Shop // Porcelain Gallery, a Keyrune set symbol. */
function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Dollmaker's Shop",
    cost: "{1}{W}",
    cardType: "enchantment",
    supertype: null,
    subtypes: ["Room"],
    rarity: "mythic",
    colorIdentity: ["white"],
    rulesText: "Whenever one or more non-Toy creatures you control attack a player, create a 1/1 white Toy artifact creature token.",
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: "Jodie Muir",
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "room", finish: "regular" },
    setIconUrl: null,
    setIconCode: "dsk",
    backFace: {
      title: "Porcelain Gallery",
      cost: "{4}{W}{W}",
      card_type: "enchantment",
      subtypes: ["Room"],
      rules_text: "Creatures you control have base power and toughness each equal to the number of creatures you control.",
    },
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, name: string): Promise<Baked> {
  const res = await renderCardImage({ ...source, artUrl: source.artUrl ?? (await flatArtUrl()) }, "hd", { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  if (SAVE_DIR) fs.writeFileSync(path.join(SAVE_DIR, `${name}.png`), png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
const luma = (img: Baked, x: number, y: number) => {
  const i = (y * img.width + x) * 4;
  return 0.2126 * img.data[i]! + 0.7152 * img.data[i + 1]! + 0.0722 * img.data[i + 2]!;
};
/** The columns of x0…x1 with ink (luma under `dark`, or over `light`) on
 *  two or more of the name bar's rows 95–170. */
function inkColumns(img: Baked, x0: number, x1: number, test: (l: number) => boolean): number[] {
  const cols: number[] = [];
  for (let x = x0; x < x1; x++) {
    let n = 0;
    for (let y = 95; y < 170; y++) if (test(luma(img, x, y))) n++;
    if (n >= 2) cols.push(x);
  }
  return cols;
}
/** The set symbol's box on the type bar: the white keyline's pixels and the
 *  near-black ones. */
function symbolBox(img: Baked) {
  let white = 0;
  let black = 0;
  for (let y = 825; y < 885; y++)
    for (let x = 1790; x < 1980; x++) {
      const l = luma(img, x, y);
      if (l > 230) white++;
      if (l < 15) black++;
    }
  return { white, black };
}

describe.skipIf(!haveMasters)("the Room's door names and set-symbol keyline, baked (layout v85)", () => {
  it("sets a long door name before a three-pip cost near print's size, and never on the cost", async () => {
    for (const template of ["room", "m15borderlessroom"]) {
      const hd = await bake(card({ frameStyle: { template, finish: "regular" } } as never), `${template}-porcelain-gallery`);
      // The right door's name bar: the name from 1189, the cost's first disc
      // (its dark rim) from ~1763; the name's ink is the ink left of it.
      const borderless = template === "m15borderlessroom";
      const ink = inkColumns(hd, 1160, 1755, borderless ? (l) => l > 225 : (l) => l < 80);
      const name = ink.filter((x) => x < 1755);
      const start = name[0]!;
      const end = name.at(-1)!;
      // Print: 558 px wide. Before v85: 495. Now ~532 (71 px).
      expect(end - start, `${template}: the name's width`).toBeGreaterThan(520);
      expect(start, `${template}: the name starts where print's does`).toBeLessThan(1195);
      // …and keeps at least print's air (~20 px) before the first disc's rim.
      expect(end, `${template}: the name's end`).toBeLessThan(1763 - 18);
    }
  }, 240_000);

  it("outlines an uncommon's, a rare's and a mythic's symbol in black, a common's in white", async () => {
    for (const template of ["room", "m15borderlessroom"]) {
      for (const rarity of ["common", "uncommon", "rare", "mythic"]) {
        const hd = await bake(card({ rarity, frameStyle: { template, finish: "regular" } } as never), `${template}-keyline-${rarity}`);
        const { white, black } = symbolBox(hd);
        if (rarity === "common") {
          expect(white, `${template} ${rarity}: the white keyline`).toBeGreaterThan(400);
        } else {
          expect(white, `${template} ${rarity}: no white keyline`).toBeLessThan(20);
          expect(black, `${template} ${rarity}: the black keyline`).toBeGreaterThan(400);
        }
      }
    }
  }, 480_000);
});
