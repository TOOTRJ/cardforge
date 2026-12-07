import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER } from "@/lib/cards/class-case";
import { cardClassCase } from "@/lib/cards/class-layout";
import { getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Class and Case frames in the Satori BAKE, on the REAL
// published masters (class/* and case/* at the manifest's sha256 —
// FRAMES_BUILD_DIR, else .frames-build; CI fetches them):
//   • the art in its tall column on the left, the text column's paper toned
//     to M15's;
//   • a Class: print's reminder in italics and its bar at 416–420, each level
//     header's rule, chevron and shade, its cost and "Level N" on its row,
//     each level's text in its own box — the layout's (lib/cards/
//     class-layout.ts) boxes, only drawn;
//   • a Case: its three sections and the two bars between them;
//   • the 750 px bake draws the same at half size.
// CLASS_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = [
  ...["class", "case"].flatMap((t) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `${t}/${k}.png`)),
  // TODO 4.5e PR 2: the Class's gold-split pairs and the stamp's notch.
  ...["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"].map((p) => `class/${p}.png`),
  "classholostamp/k.png",
];
const SAVE_DIR = process.env.CLASS_BAKE_SAVE_DIR ?? null;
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
  flatArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 40, b: 40 } } }).png().toBuffer()).toString("base64")}`;
  return flatArt;
}

/** BLB #6 Caretaker's Talent, its oracle text. */
const CARETAKER = [
  CLASS_REMINDER,
  "Whenever one or more tokens you control enter, draw a card. This ability triggers only once each turn.",
  "{W}: Level 2",
  "When this Class becomes level 2, create a token that's a copy of target token you control.",
  "{3}{W}: Level 3",
  "Creature tokens you control get +2/+2.",
].join("\n");
/** MKM #10 Case of the Uneaten Feast, its oracle text. */
const UNEATEN_FEAST = [
  "Whenever a creature you control enters, you gain 1 life.",
  `To solve — You've gained 5 or more life this turn. ${CASE_SOLVE_REMINDER}`,
  "Solved — Sacrifice this Case: Creature cards in your graveyard gain \"You may cast this card from your graveyard\" until end of turn.",
].join("\n");

function card(template: "class" | "case", over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: template === "class" ? "Caretaker's Talent" : "Case of the Uneaten Feast",
    cost: template === "class" ? "{2}{W}" : "{W}",
    cardType: "enchantment",
    supertype: null,
    subtypes: [template === "class" ? "Class" : "Case"],
    rarity: "rare",
    colorIdentity: ["white"],
    rulesText: template === "class" ? CARETAKER : UNEATEN_FEAST,
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: "Sample Artist",
    artUrl: null,
    artPosition: {},
    frameStyle: { template, finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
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
  const k = img.width / 1500;
  let max = 0;
  let min = 255;
  let dark = 0;
  for (let y = Math.round(y0 * k); y < Math.round(y1 * k); y++)
    for (let x = Math.round(x0 * k); x < Math.round(x1 * k); x++) {
      const l = luma(px(img, x, y));
      max = Math.max(max, l);
      min = Math.min(min, l);
      if (l < 90) dark++;
    }
  return { max, min, dark };
}
const hdBox = (r: Rect) => ({ x0: (r.leftPct / 100) * 1500, y0: (r.topPct / 100) * 2100, x1: ((r.leftPct + r.widthPct) / 100) * 1500, y1: ((r.topPct + r.heightPct) / 100) * 2100 });

describe.skipIf(!haveMasters)("the Class frame, baked", () => {
  it("draws the art column, the reminder and its bar, each header and each level's text", async () => {
    const hd = await bake(card("class"), "w-caretaker");
    expect([hd.width, hd.height]).toEqual([1500, 2100]);
    // The art: the flat red picture in its tall column on the left.
    const art = px(hd, 430, 1000);
    expect(art[0] - art[1], `the art column ${art}`).toBeGreaterThan(120);
    // The text column's paper beside it: no art, light.
    expect(luma(px(hd, 1360, 260))).toBeGreaterThan(220);
    // The reminder: italic ink on print's rows (its two lines 279–384).
    expect(region(hd, 762, 279, 1370, 330).dark, "the reminder's first line").toBeGreaterThan(200);
    expect(region(hd, 762, 335, 1370, 385).dark, "the reminder's second line").toBeGreaterThan(200);
    // The bar under it: a faint line at the column's centre, faded ends.
    expect(region(hd, 1000, 416, 1140, 420).max, "the bar").toBeLessThan(215);
    expect(region(hd, 765, 416, 775, 420).min, "the bar's faded end").toBeGreaterThan(220);

    const laid = cardClassCase(getFrameProfile("class"), { rulesText: CARETAKER })!;
    const headers = laid.drawing.pieces.filter((p) => p.kind === "header").map((p) => hdBox(p.rect));
    expect(headers).toHaveLength(2);
    for (const h of headers) {
      // The rule: black across the column, the chevron dipping at its centre.
      expect(region(hd, 780, h.y0 + 1, 1000, h.y0 + 4).max, `the rule at ${h.y0}`).toBeLessThan(60);
      expect(region(hd, 1064, h.y0 + 20, 1072, h.y0 + 24).min, `the chevron at ${h.y0}`).toBeLessThan(60);
      // The shade at the header's foot: the paper darkened, not black.
      const foot = luma(px(hd, 1000, Math.round(h.y0 + 92)));
      expect(foot, `the shade at ${h.y0}`).toBeLessThan(225);
      expect(foot).toBeGreaterThan(150);
      // "Level N": ink at the right of the header's row, ending by 1356.
      expect(region(hd, 1170, h.y0 + 30, 1356, h.y0 + 72).dark, `Level N at ${h.y0}`).toBeGreaterThan(300);
      expect(region(hd, 1360, h.y0 + 30, 1380, h.y0 + 72).dark).toBe(0);
      // The cost: a symbol at the left of the row.
      expect(region(hd, 764, h.y0 + 30, 830, h.y0 + 72).dark, `the cost at ${h.y0}`).toBeGreaterThan(50);
    }
    // Each level's text: dark ink in its box, between the headers — and none
    // of it past the column's text measure (the paper to 1385, the frame's
    // right rim the master's, from 1386).
    for (const text of laid.sectionTexts) {
      const box = hdBox(text!.input.rect);
      expect(region(hd, 762, box.y0, 1370, box.y1).dark).toBeGreaterThan(1000);
      expect(region(hd, 1372, box.y0, 1382, box.y1).dark, `past the column at ${box.y0}`).toBe(0);
    }
  }, 120_000);

  it("draws the same at the 750 px bake", async () => {
    const small = await bake(card("class"), "w-caretaker-750", "default");
    expect([small.width, small.height]).toEqual([750, 1050]);
    expect(region(small, 762, 279, 1370, 330).dark).toBeGreaterThan(40);
    const laid = cardClassCase(getFrameProfile("class"), { rulesText: CARETAKER })!;
    const h = hdBox(laid.drawing.pieces.find((p) => p.kind === "header")!.rect);
    expect(region(small, 780, h.y0 + 1, 1000, h.y0 + 4).max).toBeLessThan(120);
  }, 120_000);

  it("draws no reminder and no bar for a Class without one", async () => {
    const hd = await bake(card("class", { rulesText: "Draw a card.\n{2}{W}: Level 2\nGain 2 life." }), "w-no-reminder");
    expect(region(hd, 1000, 410, 1140, 426).max, "no bar").toBeGreaterThan(225);
  }, 120_000);
});

describe.skipIf(!haveMasters)("the Case frame, baked", () => {
  it("draws its three sections and the two bars between them", async () => {
    const hd = await bake(card("case"), "w-uneaten-feast");
    const laid = cardClassCase(getFrameProfile("case"), { rulesText: UNEATEN_FEAST })!;
    const bars = laid.drawing.pieces.filter((p) => p.kind === "bar").map((p) => hdBox(p.rect));
    expect(bars).toHaveLength(2);
    for (const bar of bars) {
      expect(region(hd, 1000, bar.y0, 1140, bar.y1).max, `the bar at ${bar.y0}`).toBeLessThan(215);
    }
    for (const text of laid.sectionTexts) {
      const box = hdBox(text!.input.rect);
      expect(region(hd, 762, box.y0, 1370, box.y1).dark).toBeGreaterThan(1000);
    }
    // No header on a Case.
    expect(laid.drawing.pieces.some((p) => p.kind === "header")).toBe(false);
    expect(laid.drawing.values).toEqual([]);
  }, 120_000);

});

describe.skipIf(!haveMasters)("the Class's pairs and the stamp, baked (TODO 4.5e PR 2)", () => {
  it("draws a two-colour Class on its gold-split pair: the paper from the first colour's to the second's, the pinline left and right", async () => {
    const pair = await bake(card("class", { colorIdentity: ["green", "blue"], cost: "{2}{G}{U}", frameStyle: { template: "class", finish: "regular", twoColor: true } }), "gu-pair");
    const green = await bake(card("class", { colorIdentity: ["green"], cost: "{2}{G}" }), "g-mono");
    const blue = await bake(card("class", { colorIdentity: ["blue"], cost: "{2}{U}" }), "u-mono");
    const same = (a: Baked, b: Baked, x: number, y: number) => px(a, x, y).every((v, i) => Math.abs(v - px(b, x, y)[i]!) <= 2);
    // The pinline's outer lines: green on the left, blue on the right.
    expect(same(pair, green, 105, 1000)).toBe(true);
    expect(same(pair, blue, 1394, 1000)).toBe(true);
    // The paper: green's at the column's left (before 55 %W), blue's at its right (after 89 %W).
    expect(same(pair, green, 790, 1745)).toBe(true);
    expect(same(pair, blue, 1370, 1745)).toBe(true);
    // The frame beside the art: gold, neither colour's.
    expect(same(pair, green, 60, 1000) || same(pair, blue, 60, 1000)).toBe(false);
  }, 120_000);

  it("draws the stamp: the black border risen into the frame's foot and the oval over it — none without it", async () => {
    const stamped = await bake(card("class", { rarity: "rare", frameStyle: { template: "class", finish: "regular", stamp: "auto" } }), "w-stamp");
    const plain = await bake(card("class", { rarity: "rare", frameStyle: { template: "class", finish: "regular" } }), "w-no-stamp");
    // The foot at the centre: the strip on the plain card, black (the risen
    // border) above the oval on the stamped one.
    expect(luma(px(plain, 750, 1919))).toBeGreaterThan(150);
    expect(luma(px(stamped, 750, 1919))).toBeLessThan(20);
    // The silver oval (our art) inside the black, 6 px above M15's.
    expect(region(stamped, 700, 1940, 800, 1970).max).toBeGreaterThan(150);
    expect(region(plain, 700, 1940, 800, 1970).max).toBeLessThan(40);
    // Beside the arch the foot is untouched.
    expect(px(stamped, 600, 1925)).toEqual(px(plain, 600, 1925));
    expect(px(stamped, 900, 1925)).toEqual(px(plain, 900, 1925));
  }, 120_000);

  it("reads only the class and case masters and the notch it draws", () => {
    expect(new Set(served?.fetched)).toEqual(new Set(["class/w.png", "case/w.png", "class/gu.png", "class/g.png", "class/u.png", "classholostamp/k.png"]));
  });
});
