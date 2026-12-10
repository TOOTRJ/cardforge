import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { backPreviewData, frontPreviewData } from "@/lib/cards/faces";
import { layoutProfileLoyaltyRows, loyaltyBadgesDrawing, loyaltyRowsFootRect } from "@/lib/cards/loyalty-rows";
import { resolveLoyaltyRows } from "@/lib/cards/face-content";
import { MDFC_FLIPSIDE_FRONT, getFrameProfile } from "@/lib/cards/template-layout";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { bucketKeysOf, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 5.13c in the Satori BAKE, on the REAL published masters
// (m15pwmdfcfront / m15pwmdfcback at the manifest's sha256 — FRAMES_BUILD_DIR,
// else .frames-build; CI fetches them):
//   • the ability rows end at the strip's top (owner Q6): every line and
//     every badge above it, the strip's tab the master's (or the rider's)
//     pixels — no stripe over it;
//   • the last stripe's FOOT under the frame: right of the strip's chevron
//     the window down to 1921 px shows the last row's stripe over the art,
//     as print's does, never the bare art;
//   • the strip rider in the other face's colour (a blue Will under a red
//     Rowan; a white Mila over a red Lukka), the back flipped;
//   • the 750 px bake draws the same at half size.
// MDFC_WALKER_BAKE_SAVE_DIR keeps the PNGs (local use only: the review
// sheet's renders).
// ---------------------------------------------------------------------------

const KEYS = [
  ...bucketKeysOf("m15pwmdfcfront"),
  ...bucketKeysOf("m15pwmdfcback"),
  ...["w", "u", "b", "r", "g", "m", "c"].map((k) => `m15pw/loyalty/${k}.png`),
  "m15mdfcfront/strip/u.png",
  "m15mdfcback/strip/w.png",
];
const SAVE_DIR = process.env.MDFC_WALKER_BAKE_SAVE_DIR ?? null;
const haveMasters = KEYS.length > 4 && haveBucketMasters(KEYS);
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters(KEYS);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

const ART: [number, number, number] = [40, 160, 70];
let flatArt: string | null = null;
async function flatArtUrl(): Promise<string> {
  flatArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: ART[0], g: ART[1], b: ART[2] } } }).png().toBuffer()).toString("base64")}`;
  return flatArt;
}

const ROWAN = [
  "Instant and sorcery spells you cast cost {1} less to cast.",
  "+1: Rowan, Scholar of Sparks deals 1 damage to each opponent. If you've drawn three or more cards this turn, she deals 3 damage to each opponent instead.",
  "−4: You get an emblem with \"Whenever you cast an instant or sorcery spell, you may pay {2}. If you do, copy that spell. You may choose new targets for the copy.\"",
].join("\n");
const LUKKA = [
  "+1: You may discard a card. If you do, draw a card. If a creature card was discarded this way, draw two cards instead.",
  "−2: Return target creature card from your graveyard to the battlefield. It gains haste. Exile it at the beginning of your next upkeep.",
  "−7: You get an emblem with \"Whenever a creature enters the battlefield under your control, it deals damage equal to its power to any target.\"",
].join("\n");

async function rowanWill(): Promise<CardPreviewData> {
  const art = await flatArtUrl();
  return {
    title: "Rowan, Scholar of Sparks",
    cost: "{2}{R}",
    cardType: "planeswalker",
    supertype: "Legendary",
    subtypes: ["Rowan"],
    rarity: "mythic",
    colorIdentity: ["red"],
    rulesText: ROWAN,
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: "2",
    defense: null,
    artistCredit: "Magali Villeneuve",
    artUrl: art,
    artPosition: {},
    frameStyle: { template: "m15pwmdfcfront", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    faceContent: null,
    watermark: null,
    backFace: {
      title: "Will, Scholar of Frost",
      cost: "{4}{U}",
      card_type: "planeswalker",
      supertype: "Legendary",
      subtypes: ["Will"],
      loyalty: "4",
      rules_text: "+1: Up to one target creature has base power and toughness 0/2 until your next turn.\n−3: Draw two cards.",
      frame_style: { template: "m15pwmdfcback" },
      color_identity: ["blue"],
      art_url: art,
    },
  } as unknown as CardPreviewData;
}

async function milaLukka(): Promise<CardPreviewData> {
  const art = await flatArtUrl();
  return {
    title: "Mila, Crafty Companion",
    cost: "{1}{W}{W}",
    cardType: "creature",
    supertype: "Legendary",
    subtypes: ["Fox"],
    rarity: "mythic",
    colorIdentity: ["white"],
    rulesText: "Whenever an opponent attacks one or more planeswalkers you control, put a loyalty counter on each planeswalker you control.",
    flavorText: null,
    power: "2",
    toughness: "3",
    loyalty: null,
    defense: null,
    artistCredit: "Kieran Yanner",
    artUrl: art,
    artPosition: {},
    frameStyle: { template: "m15mdfcfront", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    faceContent: null,
    watermark: null,
    backFace: {
      title: "Lukka, Wayward Bonder",
      cost: "{4}{R}{R}",
      card_type: "planeswalker",
      supertype: "Legendary",
      subtypes: ["Lukka"],
      loyalty: "5",
      rules_text: LUKKA,
      frame_style: { template: "m15pwmdfcback" },
      color_identity: ["red"],
      art_url: art,
    },
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; w: number; h: number };
async function bake(card: CardPreviewData, preset: RenderPreset, name: string): Promise<Baked> {
  const png = Buffer.from(await (await renderCardImage(card, preset, { brandMark: false, watermarkText: null })).arrayBuffer());
  if (SAVE_DIR) fs.writeFileSync(path.join(SAVE_DIR, `${name}-${preset}.png`), png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
const px = (b: Baked, x: number, y: number) => {
  const o = (Math.round(y) * b.w + Math.round(x)) * 4;
  return [b.data[o], b.data[o + 1], b.data[o + 2]];
};
/** An rgba() stripe laid over the flat art. */
function over(rgba: string): number[] {
  const [r, g, bl, a] = rgba.replace(/rgba\(|\)/g, "").split(",").map(Number);
  return [r, g, bl].map((c, i) => Math.round(c * a + ART[i] * (1 - a)));
}
const close = (a: number[], b: number[], tol = 4) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

const run = haveMasters ? it : it.skip;

describe("the modal walker bodies' rows in the bake (TODO 5.13c)", () => {
  it("the layout: the rows end at the strip's top, every badge above it, and the foot is the slot's rest", () => {
    for (const template of ["m15pwmdfcfront", "m15pwmdfcback"] as const) {
      const profile = getFrameProfile(template);
      const abilities = resolveLoyaltyRows(null, template === "m15pwmdfcfront" ? ROWAN : LUKKA);
      const layout = layoutProfileLoyaltyRows(profile, abilities, 7 / 5);
      const rect = layout.text[0]!.input.rect;
      expect(rect.topPct + rect.heightPct, template).toBeCloseTo(MDFC_FLIPSIDE_FRONT.keepOut.topPct, 9);
      expect(layout.clipped, template).toBe(false);
      const stripTopHd = 1866;
      for (const badge of loyaltyBadgesDrawing(layout, abilities, "hd")) expect(badge.rim.bottom, `${template} row ${badge.row}`).toBeLessThan(stripTopHd);
      const foot = loyaltyRowsFootRect(profile)!;
      expect(foot.topPct).toBeCloseTo(rect.topPct + rect.heightPct, 9);
    }
  });

  for (const preset of ["hd", "default"] as const) {
    run(`a red Rowan over a blue Will (${preset}): the foot right of the chevron, the strip clear of the stripes, the blue rider`, async () => {
      const card = frontPreviewData(await rowanWill());
      const b = await bake(card, preset, "rowan-front");
      const s = b.w / 1500;
      const stripes = getFrameProfile("m15pwmdfcfront").loyaltyRows!;
      // Three rows: the last is stripe A. Right of the chevron, below the
      // rows' box (1862 px) and above the window's bottom (1921): the foot.
      expect(close(px(b, 1000 * s, 1895 * s), over(stripes.stripeAHex)), `${px(b, 1000 * s, 1895 * s)} vs ${over(stripes.stripeAHex)}`).toBe(true);
      expect(close(px(b, 1000 * s, 1895 * s), ART, 20)).toBe(false);
      // Above the strip's top outline, left of the chevron: the foot too.
      expect(close(px(b, 400 * s, 1864 * s), over(stripes.stripeAHex), 8)).toBe(true);
      // The strip's tab: the blue rider (the other face's colour), never
      // washed by a stripe — read where the strip's texts are not.
      const tab = px(b, 560 * s, 1880 * s);
      expect(tab[2], `${tab}`).toBeGreaterThan(tab[0] + 60);
      // The stripes start at the window's inner edge (180 px): on the first
      // row (a static ability: no badge) the red rim at 150 px is the
      // master's own red, untinted, and the window from 184 px is striped.
      const rim = px(b, 150 * s, 1345 * s);
      expect(close(rim, [239, 56, 39], 6), `${rim}`).toBe(true);
      expect(close(px(b, 186 * s, 1345 * s), over(stripes.stripeAHex)), `${px(b, 186 * s, 1345 * s)}`).toBe(true);
    }, 120_000);

    run(`foil (${preset}): the foot below the rows carries the stripe's sheen, as the stripe above it`, async () => {
      const plain = await bake(frontPreviewData(await rowanWill()), preset, "rowan-front");
      const card = await rowanWill();
      const foil = await bake(frontPreviewData({ ...card, frameStyle: { ...card.frameStyle!, finish: "foil" } } as CardPreviewData), preset, "rowan-front-foil");
      const s = foil.w / 1500;
      // Right of the chevron, the foot's colour moves off the flat stripe at
      // least as far as the stripe's just above it (its own sheen runs on
      // into it — without it the foot moved half as far: only the card-wide
      // sheen over the art).
      const moved = (x: number, y: number) => {
        const a = px(plain, x * s, y * s);
        const f = px(foil, x * s, y * s);
        return Math.abs(a[0] - f[0]) + Math.abs(a[1] - f[1]) + Math.abs(a[2] - f[2]);
      };
      const cols = [900, 1000, 1100, 1200];
      const stripe = cols.reduce((sum, x) => sum + moved(x, 1858), 0);
      const foot = cols.reduce((sum, x) => sum + moved(x, 1870), 0);
      expect(stripe).toBeGreaterThan(20);
      expect(foot, `foot ${foot} vs stripe ${stripe}`).toBeGreaterThanOrEqual(0.8 * stripe);
    }, 120_000);

    run(`a white Mila over a red Lukka, the back (${preset}): the dark bars' white name, the foot, the white rider`, async () => {
      const back = backPreviewData(await milaLukka())!;
      expect(back.frameStyle?.template).toBe("m15pwmdfcback");
      const b = await bake(back, preset, "lukka-back");
      const s = b.w / 1500;
      const stripes = getFrameProfile("m15pwmdfcback").loyaltyRows!;
      expect(close(px(b, 1000 * s, 1895 * s), over(stripes.stripeAHex)), `${px(b, 1000 * s, 1895 * s)}`).toBe(true);
      // The white tab of Mila's colour on the red back.
      const tab = px(b, 560 * s, 1880 * s);
      expect(Math.min(...tab), `${tab}`).toBeGreaterThan(200);
      // The bars are dark red (the modal back's tone), the name on them white.
      const bar = px(b, 1100 * s, 150 * s);
      expect(bar[0]).toBeGreaterThan(bar[1] + 80);
      expect(0.2126 * bar[0] + 0.7152 * bar[1] + 0.0722 * bar[2]).toBeLessThan(120);
    }, 120_000);
  }

  // The review sheet's renders (local use only: MDFC_WALKER_BAKE_SAVE_DIR):
  // every colour of both bodies, a walker over a walker back of its own
  // colour, and a walker back under a creature front of its own colour.
  (haveMasters && SAVE_DIR ? it : it.skip)("writes every colour of both bodies for the review sheet", async () => {
    const IDENTITY: Record<string, string[]> = { w: ["white"], u: ["blue"], b: ["black"], r: ["red"], g: ["green"], m: ["white", "blue"], c: [] };
    for (const [key, colours] of Object.entries(IDENTITY)) {
      const front = await rowanWill();
      const card = { ...front, colorIdentity: colours, backFace: { ...front.backFace!, color_identity: colours } } as CardPreviewData;
      await bake(frontPreviewData(card), "hd", `sheet-front-${key}`);
      const mila = await milaLukka();
      const back = backPreviewData({ ...mila, colorIdentity: colours, backFace: { ...mila.backFace!, color_identity: colours } } as CardPreviewData)!;
      await bake(back, "hd", `sheet-back-${key}`);
    }
  }, 600_000);
});
