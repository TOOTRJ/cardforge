import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { backPreviewData, bakedBackOf } from "@/lib/cards/faces";
import { frameAssetPathsFor } from "@/lib/render/card-image";

// ---------------------------------------------------------------------------
// TODO 5.8 on REAL bakes, at HD and at the 750 px default: the Ixalan
// parchment land back (`ixalanlandback`) sets what Ixalan and Rivals of
// Ixalan print on their land backs (Scryfall's PNGs scaled to 1500 × 2100,
// read 2026-12-05 — XLN #22 / #74 / #250, RIX #158):
//   • the name in DARK ink, CENTRED on the card (the prints' 747–752), its
//     baseline at 175–176 px, no cost;
//   • the set symbol CENTRED under the name, over the art's torn edge (Card
//     Conjurer's box about 750, 244);
//   • the type line in dark ink, centred, its baseline at 1261–1262 px (ink
//     1213–1274 on XLN #74's "Legendary Land");
//   • the rules in the column 175–1325 px;
//   • no P/T, whatever the back's text says (a land back prints none).
// The masters live in the frames bucket: the bake is served a flat light
// card, so the text and the symbol are the only marks on it.
// ---------------------------------------------------------------------------

const stand = vi.hoisted(() => ({ light: "", black: "" }));

vi.mock("@/lib/render/card-frames", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/render/card-frames")>();
  return {
    ...real,
    preloadFrame: async () => {},
    preloadFrameAssets: async () => {},
    getFrameDataUrl: () => stand.light,
    getPlateDataUrlForPath: () => stand.light,
    getFrameOverlayDataUrl: () => stand.light,
    getFrameAssetDataUrl: () => null,
  };
});

async function solid(v: number, w = 16, h = 16): Promise<string> {
  const png = await sharp({ create: { width: w, height: h, channels: 4, background: { r: v, g: v, b: v, alpha: 1 } } })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

beforeAll(async () => {
  stand.light = await solid(220);
  stand.black = await solid(0);
});

const AZCANTA_RULES =
  "(Transforms from Search for Azcanta.)\n{T}: Add {U}.\n{2}{U}, {T}: Look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in any order.";

function card(back: Record<string, unknown> = {}): CardPreviewData {
  return {
    title: "Search for Azcanta",
    cost: "{1}{U}",
    cardType: "enchantment",
    supertype: "Legendary",
    subtypes: [],
    rarity: "rare",
    colorIdentity: ["blue"],
    rulesText: "At the beginning of your upkeep, look at the top card of your library. You may put it into your graveyard.",
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: null,
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "m15dfcfront", finish: "regular", dfcIcon: "compass" },
    setIconUrl: stand.black,
    setIconCode: null,
    backFace: {
      title: "Azcanta, the Sunken Ruin",
      cost: "",
      card_type: "land",
      supertype: "Legendary",
      subtypes: [],
      rules_text: AZCANTA_RULES,
      // A land back prints no P/T, whatever its fields hold.
      power: "9",
      toughness: "9",
      frame_style: { template: "ixalanlandback" },
      color_identity: ["blue"],
      ...back,
    },
    faceContent: null,
    watermark: null,
  } as unknown as CardPreviewData;
}

type Baked = { lum: Float32Array; w: number; h: number };

async function bake(face: CardPreviewData, preset: "hd" | "default"): Promise<Baked> {
  const { renderCardImage } = await import("@/lib/render/card-image");
  const png = Buffer.from(await (await renderCardImage(face, preset, { brandMark: false, watermarkText: null })).arrayBuffer());
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const lum = new Float32Array(info.width * info.height);
  for (let i = 0; i < lum.length; i += 1) lum[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
  return { lum, w: info.width, h: info.height };
}

type Box = { x0: number; y0: number; x1: number; y1: number };

function inkBox(b: Baked, area: Box, hit: (l: number) => boolean): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = Math.max(0, Math.floor(area.y0)); y < Math.min(b.h, area.y1); y += 1) {
    for (let x = Math.max(0, Math.floor(area.x0)); x < Math.min(b.w, area.x1); x += 1) {
      if (!hit(b.lum[y * b.w + x])) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = Math.max(y1, y + 1);
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

const dark = (l: number) => l < 60;

const PRESETS = [
  ["hd", 1],
  ["default", 0.5],
] as const;

describe("the Ixalan parchment land back on real bakes (TODO 5.8)", () => {
  it("bakes as the card's back (a body of its own) and preloads no rider and no plate", () => {
    const back = bakedBackOf(card());
    expect(back?.frameStyle?.template).toBe("ixalanlandback");
    const paths = frameAssetPathsFor(back!);
    expect(paths.some((p) => p.includes("/dfcicon/"))).toBe(false);
    expect(paths.some((p) => p.includes("/pt/"))).toBe(false);
  });

  it.each(PRESETS)("@%s: the name centred on its baseline, the set symbol centred under it, the type line centred, the rules in the column, no P/T", async (preset, s) => {
    const b = await bake(backPreviewData(card())!, preset);
    // The name: dark ink above the symbol's box, centred on the card.
    const name = inkBox(b, { x0: 200 * s, x1: 1300 * s, y0: 90 * s, y1: 196 * s }, dark)!;
    expect(name, "name drawn").not.toBeNull();
    expect(Math.abs((name.x0 + name.x1) / 2 / s - 750)).toBeLessThanOrEqual(6);
    // (Its capitals' foot — the baseline — at the prints' 175–176 px; the
    // comma's tail runs below it.)
    expect(name.y0 / s).toBeGreaterThanOrEqual(114);
    expect(name.y0 / s).toBeLessThanOrEqual(124);
    // The set symbol (a black icon): centred under the name.
    const symbol = inkBox(b, { x0: 600 * s, x1: 900 * s, y0: 198 * s, y1: 300 * s }, dark)!;
    expect(symbol, "set symbol drawn").not.toBeNull();
    expect(Math.abs((symbol.x0 + symbol.x1) / 2 / s - 750)).toBeLessThanOrEqual(3);
    expect(Math.abs((symbol.y0 + symbol.y1) / 2 / s - 244)).toBeLessThanOrEqual(3);
    // The type line: centred, its ink on the prints' rows.
    const type = inkBox(b, { x0: 300 * s, x1: 1200 * s, y0: 1190 * s, y1: 1300 * s }, dark)!;
    expect(type, "type line drawn").not.toBeNull();
    expect(Math.abs((type.x0 + type.x1) / 2 / s - 750)).toBeLessThanOrEqual(6);
    // ("Legendary Land": the capitals from 1213 px, the descenders to 1274 —
    // XLN #74's ink.)
    expect(Math.abs(type.y0 / s - 1213)).toBeLessThanOrEqual(4);
    expect(Math.abs(type.y1 / s - 1274)).toBeLessThanOrEqual(4);
    // The rules: inside the column.
    const rules = inkBox(b, { x0: 100 * s, x1: 1400 * s, y0: 1330 * s, y1: 1950 * s }, dark)!;
    expect(rules, "rules drawn").not.toBeNull();
    expect(rules.x0 / s).toBeGreaterThanOrEqual(174);
    expect(rules.x1 / s).toBeLessThanOrEqual(1326);
    // No P/T: nothing at M15's plate.
    expect(inkBox(b, { x0: 1150 * s, x1: 1420 * s, y0: 1930 * s, y1: 1990 * s }, dark)).toBeNull();
  }, 90_000);
});
