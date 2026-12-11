import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { renderCardImage } from "@/lib/render/card-image";
import { serveStandInFrames, type StandInFrames } from "@/tests/stubs/stand-in-frames";

// ---------------------------------------------------------------------------
// Italic text on REAL bakes, every band a styled name or type line reaches
// beyond the front's (tests/unit/render/italic-text-bake.test.tsx): a split
// card's second half, flip's upside-down creature, aftermath's sideways
// half, a split type bar (the older full-art basics), the arch token's
// small-caps name — and the line-end lean. Plus the behavioural columns that
// never carry markup (the #910 check, R1): a stored `*Goblin*` subtype or a
// `*Legendary*` supertype word prints its stars as typed — the very bake of
// the same line through migration 0219's flagged path (its stars literal),
// which bakes byte-identical to main.
// ---------------------------------------------------------------------------

type Raw = { data: Buffer; w: number; h: number; png: Buffer };

async function bake(card: CardPreviewData, preset: "default" | "hd" = "hd"): Promise<Raw> {
  const res = await renderCardImage(card, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, png };
}

function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Probe",
    cost: "{2}{R}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Goblin"],
    rarity: "common",
    colorIdentity: ["red"],
    rulesText: "Haste",
    flavorText: null,
    power: "2",
    toughness: "2",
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

/** Ink: anything far from the flat stand-in master's grey (dark, white or gold text). */
const TONE = 128;
const ink = (r: Raw, x: number, y: number) => {
  const i = (y * r.w + x) * 3;
  return Math.max(Math.abs(r.data[i]! - TONE), Math.abs(r.data[i + 1]! - TONE), Math.abs(r.data[i + 2]! - TONE)) > 60;
};
const boxOf = (r: Raw, rect: { leftPct: number; topPct: number; widthPct: number; heightPct: number }) =>
  [
    Math.round((rect.leftPct / 100) * r.w),
    Math.round((rect.topPct / 100) * r.h),
    Math.round(((rect.leftPct + rect.widthPct) / 100) * r.w),
    Math.round(((rect.topPct + rect.heightPct) / 100) * r.h),
  ] as const;
/** How far right the band's ink leans: the mean x of its top half's ink less its bottom half's. */
function lean(r: Raw, [x0, y0, x1, y1]: readonly number[]): number {
  const rows: Array<{ y: number; xs: number[] }> = [];
  for (let y = y0; y < y1; y += 1) {
    const xs: number[] = [];
    for (let x = x0; x < x1; x += 1) if (ink(r, x, y)) xs.push(x);
    if (xs.length) rows.push({ y, xs });
  }
  const half = Math.floor(rows.length / 2);
  const mean = (part: typeof rows) => {
    const all = part.flatMap((row) => row.xs);
    return all.reduce((a, b) => a + b, 0) / all.length;
  };
  return mean(rows.slice(0, half)) - mean(rows.slice(rows.length - half));
}
function inkLeft(r: Raw, [x0, y0, x1, y1]: readonly number[]): number {
  for (let x = x0; x < x1; x += 1) for (let y = y0; y < y1; y += 1) if (ink(r, x, y)) return x;
  return -1;
}
function inkRight(r: Raw, [x0, y0, x1, y1]: readonly number[]): number {
  for (let x = x1 - 1; x >= x0; x -= 1) for (let y = y0; y < y1; y += 1) if (ink(r, x, y)) return x;
  return -1;
}

let frames: StandInFrames;
beforeAll(async () => {
  frames = await serveStandInFrames([
    { template: "m15", keys: ["r"], tone: 128 },
    { template: "split", keys: ["r"], tone: 128 },
    { template: "flip", keys: ["r"], tone: 128 },
    { template: "aftermath", keys: ["r"], tone: 128 },
    { template: "m15token", keys: ["c"], tone: 128 },
    { template: "m15fullartlandsnc", keys: ["g"], tone: 128 },
    { template: "emblem", keys: ["c"], tone: 128 },
    { template: "adventure", keys: ["g"], tone: 128 },
  ]);
}, 60_000);
afterAll(() => frames?.restore());

describe("the behavioural columns never carry markup (R1): their stars print as typed", () => {
  it("a stored `*Goblin*` subtype bakes as the same line through 0219's literal path", async () => {
    const subtype = await bake(card({ subtypes: ["*Goblin*", "Warrior"] }));
    const literal = await bake(
      card({ subtypes: [], printedTypes: "Creature — *Goblin* Warrior", frameStyle: { template: "m15", finish: "regular", markup: "literal" } }),
    );
    expect(subtype.png.equals(literal.png)).toBe(true);
  }, 60_000);

  it("a stored `*Legendary*` supertype word (no typed Types line) likewise", async () => {
    const supertype = await bake(card({ supertype: "*Legendary*", printedTypes: null, subtypes: ["Elf"] }));
    const literal = await bake(
      card({ supertype: null, printedTypes: "*Legendary* Creature", subtypes: ["Elf"], frameStyle: { template: "m15", finish: "regular", markup: "literal" } }),
    );
    expect(supertype.png.equals(literal.png)).toBe(true);
  }, 60_000);
});

describe("a second face's styled name (SecondFaceBake)", () => {
  const second = (template: "split" | "flip" | "aftermath", titleMarkup: string | null) =>
    card({
      cardType: template === "flip" ? "creature" : "sorcery",
      subtypes: [],
      power: template === "flip" ? "2" : null,
      toughness: template === "flip" ? "2" : null,
      frameStyle: { template, finish: "regular" },
      backFace: {
        title: "Second Probe",
        title_markup: titleMarkup,
        cost: template === "flip" ? null : "{1}{R}",
        card_type: template === "flip" ? "creature" : "sorcery",
        subtypes: [],
        rules_text: "Draw a card.",
        ...(template === "flip" ? { power: "3", toughness: "3" } : {}),
      },
    } as Partial<CardPreviewData>);

  for (const template of ["split", "flip", "aftermath"] as const) {
    it(`${template}: draws the twin's words styled (the bake differs from the plain name's)`, async () => {
      const plain = await bake(second(template, null), "default");
      const styled = await bake(second(template, "*Second* Probe"), "default");
      expect(styled.png.equals(plain.png)).toBe(false);
      // A stale twin draws the plain name.
      const stale = await bake(second(template, "*Other* Probe"), "default");
      expect(stale.png.equals(plain.png)).toBe(true);
    }, 60_000);
  }
});

describe("the adventure page's styled name (AdventureBake: the back face's twin)", () => {
  const adventure = (titleMarkup: string | null) =>
    card({
      title: "Bonecrusher Giant",
      cost: "{2}{R}",
      subtypes: ["Giant"],
      colorIdentity: ["green"],
      power: "4",
      toughness: "3",
      frameStyle: { template: "adventure", finish: "regular" },
      backFace: {
        title: "Stomp",
        title_markup: titleMarkup,
        cost: "{1}{R}",
        card_type: "instant",
        subtypes: ["Adventure"],
        rules_text: "Damage can't be prevented this turn.",
      },
    } as Partial<CardPreviewData>);

  it("draws the twin's words styled on the page — and a stale twin as the plain name", async () => {
    const plain = await bake(adventure(null), "default");
    const styled = await bake(adventure("*Stomp*"), "default");
    expect(styled.png.equals(plain.png)).toBe(false);
    const stale = await bake(adventure("*Stamp*"), "default");
    expect(stale.png.equals(plain.png)).toBe(true);
  }, 60_000);
});

describe("a split type bar's styled Types words (SplitTypeBake)", () => {
  it("the left box draws them slanted", async () => {
    const basic = (printedTypes: string | null) =>
      card({
        title: "Forest",
        cost: null,
        cardType: "land",
        supertype: "Basic",
        printedTypes,
        subtypes: ["Forest"],
        colorIdentity: ["green"],
        rulesText: null,
        power: null,
        toughness: null,
        frameStyle: { template: "m15fullartlandsnc", finish: "regular" },
      });
    const plain = await bake(basic(null));
    const styled = await bake(basic("Basic *Land*"));
    const split = getFrameProfile("m15fullartlandsnc").type.split!;
    // (Dark text on the dark bar: the two bakes compared pixel for pixel.)
    const same = (box: readonly number[]) => {
      const [x0, y0, x1, y1] = box;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const i = (y * plain.w + x) * 3;
          if (plain.data[i] !== styled.data[i] || plain.data[i + 1] !== styled.data[i + 1] || plain.data[i + 2] !== styled.data[i + 2]) return false;
        }
      }
      return true;
    };
    // The left box ("Basic *Land*") moved; the right one ("Forest") did not.
    expect(same(boxOf(plain, split.leftRect))).toBe(false);
    expect(same(boxOf(plain, split.rightRect))).toBe(true);
  }, 60_000);
});

describe("the arch token's small-caps name", () => {
  it("slants its styled letters", async () => {
    const token = (titleMarkup: string | null) =>
      card({
        title: "Treasure",
        titleMarkup,
        cost: null,
        cardType: "token",
        supertype: "Artifact",
        subtypes: ["Treasure"],
        colorIdentity: [],
        power: null,
        toughness: null,
        frameStyle: { template: "m15token", finish: "regular" },
      } as Partial<CardPreviewData>);
    const plain = await bake(token(null));
    const styled = await bake(token("*Treasure*"));
    const name = boxOf(plain, getFrameProfile("m15token").title.rect);
    expect(lean(styled, name) - lean(plain, name)).toBeGreaterThan(1.5);
  }, 60_000);
});

describe("a name that ends slanted keeps its lean", () => {
  it("its last letter's top reaches past where the plain name ends", async () => {
    const plain = await bake(card({ title: "Grizzly Bears", cost: "{1}{G}" }));
    const styled = await bake(card({ title: "Grizzly Bears", titleMarkup: "Grizzly *Bears*", cost: "{1}{G}" } as Partial<CardPreviewData>));
    // The name's half of the band (the cost's discs sit at its right end).
    const rect = getFrameProfile("m15").title.rect;
    const name = boxOf(plain, { ...rect, widthPct: rect.widthPct * 0.6 });
    expect(inkRight(plain, name)).toBeGreaterThan(0);
    expect(inkRight(styled, name) - inkRight(plain, name)).toBeGreaterThan(3);
  }, 60_000);

  it("a CENTRED band centres the line with its lean (the row's right margin): it starts further left than the plain line", async () => {
    const emblem = (titleMarkup: string | null) =>
      card({
        title: "Treasure",
        titleMarkup,
        cost: null,
        cardType: "emblem",
        supertype: null,
        subtypes: [],
        colorIdentity: [],
        rulesText: "",
        power: null,
        toughness: null,
        frameStyle: { template: "emblem", finish: "regular" },
      } as Partial<CardPreviewData>);
    const plain = await bake(emblem(null));
    const styled = await bake(emblem("Trea*sure*"));
    const name = boxOf(plain, getFrameProfile("emblem").title.rect);
    expect(inkLeft(plain, name)).toBeGreaterThan(0);
    // The upright "Trea" moves left by half the lean the box now holds.
    expect(inkLeft(plain, name) - inkLeft(styled, name)).toBeGreaterThan(3);
  }, 60_000);
});
