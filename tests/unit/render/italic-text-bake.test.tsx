import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { renderCardImage } from "@/lib/render/card-image";
import { serveStandInFrames, type StandInFrames } from "@/tests/stubs/stand-in-frames";

// ---------------------------------------------------------------------------
// Italic text on REAL bakes (layout v81; flat stand-in masters — the text and
// the pips are the only ink):
//   • a card WITHOUT markup bakes byte for byte as it did, whatever twin or
//     flag it carries that it can't draw (a stale twin, the 0219 flag with no
//     star) — the rollout rule: no stored card changes;
//   • a span in the rules draws (the words move: italic is narrower), and a
//     card migration 0219 flagged draws it as typed — not the italic bake;
//   • a SLANTED name leans past where the plain name ends, and still ends
//     before the cost's first disc — the fit counts the lean;
//   • a styled type line draws, and a stale subtypes twin does not.
// ---------------------------------------------------------------------------

const HD_W = 1500;
type Raw = { data: Buffer; w: number; h: number; png: Buffer };

async function bake(card: CardPreviewData): Promise<Raw> {
  const res = await renderCardImage(card, "hd", { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, png };
}

function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Sisay, Captain of the Endless",
    cost: "{X}{X}{2}{G}{G}{G}{G}",
    cardType: "creature",
    supertype: "Legendary",
    subtypes: ["Human", "Soldier"],
    rarity: "rare",
    colorIdentity: ["green"],
    rulesText: "Flying, vigilance",
    flavorText: null,
    power: "3",
    toughness: "3",
    loyalty: null,
    defense: null,
    artistCredit: null,
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "m15", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

const TONE = 128;
/** Dark ink (text / disc outlines) against the flat grey master. */
const ink = (r: Raw, x: number, y: number) => {
  const i = (y * r.w + x) * 3;
  return r.data[i]! < 60 && r.data[i + 1]! < 60 && r.data[i + 2]! < 60;
};
/** The rightmost / leftmost inked column of a box (HD px), or -1. */
function inkColumns(r: Raw, [x0, y0, x1, y1]: readonly number[]): { first: number; last: number } {
  let first = -1;
  let last = -1;
  for (let x = x0; x < x1; x += 1) {
    for (let y = y0; y < y1; y += 1) {
      if (!ink(r, x, y)) continue;
      if (first < 0) first = x;
      last = x;
      break;
    }
  }
  return { first, last };
}
const differs = (a: Raw, b: Raw, [x0, y0, x1, y1]: readonly number[]) => {
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) if (ink(a, x, y) !== ink(b, x, y)) return true;
  return false;
};

const m15 = getFrameProfile("m15");
const box = (rect: { leftPct: number; topPct: number; widthPct: number; heightPct: number }) =>
  [Math.round((rect.leftPct / 100) * HD_W), Math.round((rect.topPct / 100) * 2100), Math.round(((rect.leftPct + rect.widthPct) / 100) * HD_W), Math.round(((rect.topPct + rect.heightPct) / 100) * 2100)] as const;
const TITLE = box(m15.title.rect);
const TYPE = box(m15.type.rect);
const RULES = box(m15.rules.rect);

let frames: StandInFrames;
beforeAll(async () => {
  frames = await serveStandInFrames([{ template: "m15", keys: ["g"], tone: TONE }]);
}, 60_000);
afterAll(() => frames?.restore());

describe("a card without markup bakes byte for byte as it did", () => {
  it("whatever twin or flag it carries that it can't draw", async () => {
    const plain = await bake(card());
    const staleTwins = await bake(card({ titleMarkup: "*Gerrard*, Captain", printedSubtypes: "*Elf* Soldier" }));
    const flaggedNoStar = await bake(card({ frameStyle: { template: "m15", finish: "regular", markup: "literal" } }));
    const literalStarsNoSpan = await bake(card({ rulesText: "Flying, vigilance" }));
    expect(staleTwins.png.equals(plain.png)).toBe(true);
    expect(flaggedNoStar.png.equals(plain.png)).toBe(true);
    expect(literalStarsNoSpan.png.equals(plain.png)).toBe(true);
  }, 60_000);
});

describe("the rules", () => {
  it("a span draws its words italic; a card 0219 flagged draws the same text as typed", async () => {
    const italic = await bake(card({ rulesText: "Flying, *vigilance*" }));
    const flagged = await bake(card({ rulesText: "Flying, *vigilance*", frameStyle: { template: "m15", finish: "regular", markup: "literal" } }));
    const plain = await bake(card());
    expect(differs(italic, plain, RULES)).toBe(true);
    expect(differs(flagged, italic, RULES)).toBe(true);
    // As typed: the stars are drawn — ink past the plain words' end on the
    // first line (the line's own rows, left of the P/T plate).
    const firstLine = [RULES[0], RULES[1], Math.round(RULES[0] + (RULES[2] - RULES[0]) * 0.75), RULES[3] - 60] as const;
    expect(inkColumns(flagged, firstLine).last).toBeGreaterThan(inkColumns(plain, firstLine).last);
  }, 60_000);
});

describe("the slanted name", () => {
  it("leans past where the plain name ends, and ends before the cost", async () => {
    const plain = await bake(card({ title: "Sisay, Captain" }));
    const slanted = await bake(card({ title: "Sisay, Captain", titleMarkup: "Sisay, *Captain*" }));
    const nameBox = [TITLE[0], TITLE[1], Math.round(TITLE[0] + (TITLE[2] - TITLE[0]) * 0.55), TITLE[3]] as const;
    expect(differs(slanted, plain, nameBox)).toBe(true);
    expect(inkColumns(slanted, nameBox).last).toBeGreaterThan(inkColumns(plain, nameBox).last);
  }, 60_000);

  it("a long slanted name never meets the cost's first disc", async () => {
    const title = "Sisay, Captain of the Endless Weatherlight Skies Beyond";
    const slanted = await bake(card({ title, titleMarkup: `Sisay, Captain of the Endless *Weatherlight Skies Beyond*` }));
    const plainCostOnly = await bake(card({ title: "S" }));
    // The cost's first inked column (the bake with a one-letter name).
    const cost = inkColumns(plainCostOnly, [Math.round(TITLE[0] + (TITLE[2] - TITLE[0]) * 0.4), TITLE[1], TITLE[2], TITLE[3]]).first;
    // The name's last ink: columns left of the cost with ink, scanned from the band's start.
    let last = -1;
    for (let x = TITLE[0]; x < cost - 1; x += 1) {
      for (let y = TITLE[1]; y < TITLE[3]; y += 1) if (ink(slanted, x, y)) last = x;
    }
    expect(cost).toBeGreaterThan(0);
    expect(last).toBeGreaterThan(0);
    // A gap between the name's lean and the cost row.
    let gap = 0;
    for (let x = last + 1; x < cost; x += 1) {
      let any = false;
      for (let y = TITLE[1]; y < TITLE[3]; y += 1) if (ink(slanted, x, y)) any = true;
      if (!any) gap += 1;
    }
    expect(gap).toBeGreaterThan(10);
  }, 60_000);
});

describe("the type line", () => {
  it("a styled Types word draws; a stale subtypes twin does not", async () => {
    const plain = await bake(card());
    const styled = await bake(card({ printedTypes: "*Legendary* Creature" }));
    const subtypes = await bake(card({ printedSubtypes: "Human *Soldier*" }));
    const stale = await bake(card({ printedSubtypes: "Human *Wizard*" }));
    expect(differs(styled, plain, TYPE)).toBe(true);
    expect(differs(subtypes, plain, TYPE)).toBe(true);
    expect(stale.png.equals(plain.png)).toBe(true);
  }, 60_000);
});
