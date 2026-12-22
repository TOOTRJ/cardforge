import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { RENDER_PRESETS, frameAssetPathsFor, renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { bucketKeysOf, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.36 part A — the source-material frame in the Satori BAKE, on the
// REAL published masters (sourcematerial/* and the stamp's notch at the
// manifest's sha256 — FRAMES_BUILD_DIR, else .frames-build; CI fetches them)
// from a stubbed frames bucket:
//   • the art runs to the card's top and side edges, down to the master's
//     black bar (no title bar, type bar or text box);
//   • the name, the type line, the rules and the P/T are WHITE, each ringed
//     by the black on-art stroke (lib/cards/text-outline.ts) — a white
//     glyph sits in black, the art a stroke's width away untouched;
//   • no set symbol is drawn; the stamp's dome lifts the bar round the oval.
// SOURCE_MATERIAL_BAKE_SAVE_DIR keeps the PNGs; SOURCE_MATERIAL_BAKE_CASES
// (a JSON file of cases) bakes a review set there instead of asserting —
// local use only.
// ---------------------------------------------------------------------------

const SAVE_DIR = process.env.SOURCE_MATERIAL_BAKE_SAVE_DIR ?? null;
const CASES_FILE = process.env.SOURCE_MATERIAL_BAKE_CASES ?? null;

const KEYS = ["w", "u", "b", "r", "g", "m", "c"] as const;
const WANTED = [
  ...bucketKeysOf("sourcematerial"),
  ...bucketKeysOf("sourcematerialholostamp"),
  // FCA's triangle notch (TODO 4.36a).
  ...bucketKeysOf("sourcematerialtriangleholostamp"),
  // The frame a card lands on today, for the review set's side by side.
  ...KEYS.map((k) => `m15borderless/${k}.png`),
  ...bucketKeysOf("m15borderless/pt"),
  ...bucketKeysOf("m15borderlessholostamp"),
];
const haveMasters = haveBucketMasters(KEYS.map((k) => `sourcematerial/${k}.png`)) && haveBucketMasters(["sourcematerialholostamp/c.png"]);
const served = (): string[] => WANTED.filter((k) => haveBucketMasters([k]));

let bucket: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  bucket = serveBucketMasters(served());
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
}, 120_000);
afterAll(() => bucket?.restore());

// A light, busy art: the stroke must keep white text readable on it.
let lightArt: string | null = null;
async function lightArtUrl(): Promise<string> {
  if (lightArt) return lightArt;
  const w = 64;
  const raw = Buffer.alloc(w * w * 3);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 3;
    const v = 200 + ((x * 7 + y * 13) % 50);
    raw[o] = v;
    raw[o + 1] = v - 10;
    raw[o + 2] = v - 30;
  }
  lightArt = `data:image/png;base64,${(await sharp(raw, { raw: { width: w, height: w, channels: 3 } }).png().toBuffer()).toString("base64")}`;
  return lightArt;
}

/** MAR #24 Najeela (Spider-Gwen), as printed — a legendary creature with
 *  pips in its rules text and a P/T. */
function card(over: Partial<CardPreviewData> & { template?: string; frameStyle?: Record<string, unknown> } = {}): CardPreviewData {
  const { template = "sourcematerial", frameStyle, ...rest } = over;
  return {
    title: "Najeela, the Blade-Blossom",
    cost: "{2}{R}",
    cardType: "creature",
    supertype: "Legendary",
    subtypes: ["Human", "Warrior"],
    rarity: "mythic",
    colorIdentity: ["red"],
    rulesText:
      "Whenever a Warrior attacks, you may have its controller create a 1/1 white Warrior creature token that's tapped and attacking.\n{W}{U}{B}{R}{G}: Untap all attacking creatures. They gain trample, lifelink, and haste until end of turn. After this phase, there is an additional combat phase. Activate only during combat.",
    flavorText: null,
    power: "3",
    toughness: "2",
    loyalty: null,
    defense: null,
    artistCredit: "PipGlyph",
    artUrl: null,
    artPosition: {},
    frameStyle: { template, finish: "regular", stamp: "auto", collector: "2023", ...frameStyle },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...rest,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, preset: RenderPreset = "hd", name?: string): Promise<Baked> {
  const res = await renderCardImage({ ...source, artUrl: source.artUrl ?? (await lightArtUrl()) }, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  if (SAVE_DIR && name) fs.writeFileSync(path.join(SAVE_DIR, `${name}.png`), png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([RENDER_PRESETS[preset].width, RENDER_PRESETS[preset].height]);
  return { data, width: info.width, height: info.height };
}
const px = (img: Baked, x: number, y: number): [number, number, number] => {
  const i = (y * img.width + x) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
};
const luma = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
/** In a region: how many px are white ink, how many black stroke, how
 *  many neither (the art). */
function census(img: Baked, x0: number, y0: number, x1: number, y1: number) {
  let white = 0;
  let black = 0;
  let art = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const l = luma(px(img, x, y));
    if (l > 245) white++;
    else if (l < 20) black++;
    else art++;
  }
  return { white, black, art };
}
/** The test art's beige (its blue a good way under its red): never the
 *  stroke's black, the ink's white or the grey of their anti-aliased edge. */
const isArt = ([r, , b]: readonly number[]) => r! - b! > 15 && r! > 120;
/** White px in the region with the ART within 3 px on some side — none
 *  when the stroke rings the ink. */
function whiteIsRinged(img: Baked, x0: number, y0: number, x1: number, y1: number): number {
  let bare = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (luma(px(img, x, y)) <= 245) continue;
    for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]] as const) {
      if (isArt(px(img, x + dx, y + dy))) {
        bare++;
        break;
      }
    }
  }
  return bare;
}

describe.skipIf(!haveMasters || CASES_FILE !== null)("the source-material frame, baked", () => {
  it("sets the name, type line, rules and P/T white in a black stroke on the art", async () => {
    const hd = await bake(card(), "hd", "r-najeela");
    // The art is there at the card's top corner area and beside the text.
    expect(census(hd, 600, 300, 900, 600).art, "the art under the frame").toBeGreaterThan(80_000);
    for (const [what, box] of [
      ["the name", [120, 120, 900, 210]],
      ["the type line", [120, 1212, 800, 1276]],
      ["the rules", [125, 1330, 1300, 1700]],
      ["the P/T", [1250, 1845, 1395, 1918]],
    ] as const) {
      const [x0, y0, x1, y1] = box;
      const c = census(hd, x0, y0, x1, y1);
      expect(c.white, `${what}: white ink`).toBeGreaterThan(400);
      expect(c.black, `${what}: its stroke`).toBeGreaterThan(c.white * 0.5);
      // A white px never meets the art within 3 px: the stroke rings it.
      expect(whiteIsRinged(hd, x0, y0, x1, y1), `${what}: unringed white`).toBe(0);
    }
    // The cost's discs: coloured, ringed in black.
    const cost = census(hd, 1200, 115, 1400, 205);
    expect(cost.black, "the cost's ring").toBeGreaterThan(2000);
    // The bar is the master's black under the collector line, and the
    // stamp's dome lifts it at the centre (the oval drawn over it).
    expect(luma(px(hd, 40, 2000)), "the bar").toBeLessThan(10);
    expect(luma(px(hd, 700, 1925)), "the dome beside the oval").toBeLessThan(10);
    expect(luma(px(hd, 600, 1925)), "the art beside the dome").toBeGreaterThan(150);
  }, 120_000);

  it("prints no set symbol beside the type line", async () => {
    const hd = await bake(card({ setIconCode: "mar", cardType: "instant", supertype: null, subtypes: [], power: null, toughness: null } as never), "hd", "r-no-symbol");
    const end = census(hd, 1150, 1200, 1400, 1290);
    expect(end.white + end.black, "nothing at the type line's end").toBe(0);
  }, 120_000);

  it("keeps the stroke at the 750 px bake (half the px)", async () => {
    const small = await bake(card(), "default", "r-najeela-750");
    const c = census(small, 62, 662, 650, 850);
    expect(c.white).toBeGreaterThan(200);
    expect(whiteIsRinged(small, 62, 662, 650, 850)).toBe(0);
  }, 120_000);

  it("warms the stamp's notch, and no plate", () => {
    const paths = frameAssetPathsFor(card());
    expect(paths).toContain("/frames/sourcematerialholostamp/c.png");
    expect(paths.some((p) => p.includes("/pt/"))).toBe(false);
    // FCA's triangle (TODO 4.36a): its own notch, never the dome's.
    const triangle = frameAssetPathsFor(card({ frameStyle: { stamp: "triangle" } }));
    expect(triangle).toContain("/frames/sourcematerialtriangleholostamp/c.png");
    expect(triangle).not.toContain("/frames/sourcematerialholostamp/c.png");
  });
});

// TODO 4.36a — FCA's triangle in its own notch: the bar raised into the
// round-cornered trapezoid, the Universes Beyond triangle in it (matte grey
// on an uncommon, as FCA #4 prints), drawn only on a card that says
// "triangle"; TODO 4.36b — the flavour-named prints' own name line: the
// card's name under the nickname, white MPlantin italic in the black stroke,
// left on the name's edge, no plate.
describe.skipIf(!haveMasters || !haveBucketMasters(["sourcematerialtriangleholostamp/c.png"]) || CASES_FILE !== null)("FCA's triangle and the name line, baked", () => {
  it("raises the bar into the trapezoid round the triangle — the dome's corners clear of it — on an uncommon, matte", async () => {
    const counterspell = card({
      title: "Counterspell",
      cost: "{U}{U}",
      cardType: "instant",
      supertype: null,
      subtypes: [],
      rarity: "uncommon",
      colorIdentity: ["blue"],
      rulesText: "Counter target spell.",
      power: null,
      toughness: null,
      frameStyle: { stamp: "triangle" },
    } as never);
    const hd = await bake(counterspell, "hd", "u-triangle-uncommon");
    // The trapezoid's corner, where the dome is no higher than the bar's
    // edge: black only under the triangle's notch.
    expect(luma(px(hd, 670, 1915)), "the trapezoid's left shoulder").toBeLessThan(10);
    expect(luma(px(hd, 830, 1915)), "…its right one").toBeLessThan(10);
    expect(luma(px(hd, 750, 1903)), "its flat top").toBeLessThan(10);
    expect(luma(px(hd, 660, 1915)), "the art beside it").toBeGreaterThan(150);
    expect(luma(px(hd, 750, 1898)), "the art above it").toBeGreaterThan(150);
    // The triangle's face: the matte grey of an uncommon (holoStampToneOf).
    const face = px(hd, 750, 1945);
    expect(luma(face)).toBeGreaterThan(70);
    expect(luma(face)).toBeLessThan(130);
    expect(Math.max(...face) - Math.min(...face), "grey, no hue").toBeLessThan(8);
    // "auto" on the same uncommon: no stamp, the bar's straight edge.
    const plain = await bake({ ...counterspell, frameStyle: { ...(counterspell.frameStyle as object), stamp: "auto" } } as never, "hd");
    expect(luma(px(plain, 750, 1930)), "no notch under auto").toBeGreaterThan(150);
  }, 120_000);

  it("sets the card's own name under the nickname: white italic in the stroke, left on the name's edge, on the art", async () => {
    const najeela = card({ nickname: "Spider-Gwen, Web-Warrior" } as never);
    const hd = await bake(najeela, "hd", "r-najeela-nickname");
    // The line's box: from the name's left edge, under the band.
    const line = census(hd, 120, 240, 900, 290);
    expect(line.white, "the line's ink").toBeGreaterThan(400);
    expect(line.black, "its stroke").toBeGreaterThan(line.white * 0.5);
    expect(whiteIsRinged(hd, 120, 240, 900, 290), "unringed white").toBe(0);
    // Left-aligned: the ink starts at the name's edge and stops well short
    // of the card's right half ("Najeela, the Blade-Blossom" at 52 px).
    expect(census(hd, 120, 240, 160, 290).white, "ink at the left edge").toBeGreaterThan(20);
    expect(census(hd, 760, 240, 1400, 290).white + census(hd, 760, 240, 1400, 290).black, "nothing past it").toBe(0);
    // No plate: the art between the words' lines.
    expect(census(hd, 900, 240, 1380, 290).art, "the art beside the line").toBeGreaterThan(20_000);
    // Without a nickname, the same rows are the art.
    const plain = await bake(card(), "hd");
    expect(census(plain, 120, 240, 900, 290).white, "no line without a nickname").toBe(0);
    // …and at the stored bake's size, the stroke kept.
    const small = await bake(najeela, "default", "r-najeela-nickname-750");
    expect(census(small, 60, 120, 450, 145).white).toBeGreaterThan(100);
    expect(whiteIsRinged(small, 60, 120, 450, 145)).toBe(0);
  }, 120_000);
});

// The review set (local): SOURCE_MATERIAL_BAKE_CASES=<json> SOURCE_MATERIAL_BAKE_SAVE_DIR=<dir>.
type ReviewCase = { id: string; card: Record<string, unknown>; art?: string; presets?: RenderPreset[] };
describe.skipIf(CASES_FILE === null || SAVE_DIR === null)("review bakes", () => {
  it("bakes the cases", async () => {
    const cases = JSON.parse(fs.readFileSync(CASES_FILE!, "utf8")) as ReviewCase[];
    for (const c of cases) {
      const artUrl = c.art ? `data:image/${c.art.endsWith(".png") ? "png" : "jpeg"};base64,${fs.readFileSync(c.art).toString("base64")}` : await lightArtUrl();
      const source = { ...card(c.card as never), artUrl } as CardPreviewData;
      for (const preset of c.presets ?? ["hd"]) {
        const res = await renderCardImage(source, preset, { brandMark: false, watermarkText: null, corners: "round" });
        fs.writeFileSync(path.join(SAVE_DIR!, `${c.id}${preset === "hd" ? "" : "-750"}.png`), Buffer.from(await res.arrayBuffer()));
      }
    }
  }, 1_800_000);
});
