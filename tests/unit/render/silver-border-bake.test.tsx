import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { SILVER_BORDER_RGB } from "@/lib/cards/silver-border";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { renderCardImage, squareCornerFillsOf, type RenderPreset } from "@/lib/render/card-image";
import { renderCardPrint } from "@/lib/render/card-print";
import { serveStandInFrames, type StandInFrames } from "@/tests/stubs/stand-in-frames";

// ---------------------------------------------------------------------------
// TODO 4.78 on REAL bakes (flat stand-in masters served from a stubbed
// bucket): the silver border as the card draws it —
//   • on the 1997 / 2003 frames the white border's ring and black keyline,
//     in silver; inside the keyline the black-bordered bake, pixel for pixel;
//   • on the 2015 frame the traced shape: silver on the top and the sides,
//     the bottom border (the foot) the black-bordered bake's; a crowned card
//     keeps the crown's apex clear of the silver;
//   • square corners: silver where the silver reaches — every corner of a
//     ring, the top two on the 2015 frame (its bottom two keep the border
//     black); a print file is the display Square, pixel for pixel (one
//     silver); "silver" on a frame that declares none draws nothing.
// ---------------------------------------------------------------------------

const TONE = 128;
const SILVER = [...SILVER_BORDER_RGB];
type Raw = { data: Buffer; w: number; h: number; png: Buffer };

async function decode(png: Buffer): Promise<Raw> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, png };
}
async function bake(card: CardPreviewData, preset: RenderPreset, corners: "round" | "square" = "round"): Promise<Raw> {
  const res = await renderCardImage(card, preset, { brandMark: true, watermarkText: null, corners });
  return decode(Buffer.from(await res.arrayBuffer()));
}
const px = (r: Raw, x: number, y: number) => [...r.data.subarray((y * r.w + x) * 4, (y * r.w + x) * 4 + 4)];
const rgb = (r: Raw, x: number, y: number) => px(r, x, y).slice(0, 3);

function card(template: string, border?: string, over: Record<string, unknown> = {}): CardPreviewData {
  const land = template.endsWith("land");
  return {
    title: "Border Sentinel",
    cost: land ? "" : "{2}{R}",
    cardType: land ? "land" : "creature",
    supertype: null,
    subtypes: land ? [] : ["Soldier"],
    rarity: "uncommon",
    colorIdentity: land ? ["colorless"] : ["red"],
    rulesText: "Vigilance",
    flavorText: null,
    power: land ? null : "2",
    toughness: land ? null : "3",
    loyalty: null,
    defense: null,
    artistCredit: "A. Painter",
    artUrl: null,
    artPosition: {},
    frameStyle: { template, finish: "regular", ...(border ? { border } : {}) },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

let frames: StandInFrames;
beforeAll(async () => {
  frames = await serveStandInFrames([
    { template: "retro", keys: ["r"], tone: TONE },
    { template: "modernland", keys: ["c"], tone: TONE },
    { template: "m15", keys: ["r"], tone: TONE, pieces: { "/frames/m15crown/r.png": { rgb: [200, 60, 60], width: 1500, height: 410 } } },
    { template: "m15land", keys: ["c"], tone: TONE },
    { template: "m15borderless", keys: ["r"], tone: TONE },
  ]);
}, 120_000);
afterAll(() => frames.restore());

describe.each(["retro", "modernland"])("%s with the silver border: the white border's ring, in silver", (template) => {
  it("silver to the frame box, the black keyline inside it, the black-bordered bake inside that", async () => {
    const { insetPx, keylinePx } = getFrameProfile(template).whiteBorder!;
    const [silver, black] = await Promise.all([bake(card(template, "silver"), "hd"), bake(card(template), "hd")]);
    for (let x = 0; x < insetPx.left; x += 1) expect(px(silver, x, 1050), `left ${x}`).toEqual([...SILVER, 255]);
    for (let x = insetPx.left; x < insetPx.left + keylinePx; x += 1) expect(px(silver, x, 1050), `keyline ${x}`).toEqual([0, 0, 0, 255]);
    for (let y = 2100 - insetPx.bottom; y < 2100; y += 1) expect(px(silver, 750, y), `bottom ${y}`).toEqual([...SILVER, 255]);
    let differing = 0;
    for (let y = insetPx.top + keylinePx; y < 2100 - insetPx.bottom - keylinePx; y += 1) {
      const from = (y * 1500 + insetPx.left + keylinePx) * 4;
      const to = (y * 1500 + 1500 - insetPx.right - keylinePx) * 4;
      if (!silver.data.subarray(from, to).equals(black.data.subarray(from, to))) differing += 1;
    }
    expect(differing).toBe(0);
    expect(squareCornerFillsOf(card(template, "silver"))).toEqual([SILVER, SILVER, SILVER, SILVER]);
  }, 120_000);
});

describe.each(["m15", "m15land"])("%s with the silver border: the traced shape", (template) => {
  it("silver on the top and the sides, the bottom border the black-bordered bake's, nothing else changed", async () => {
    const [silver, black] = await Promise.all([bake(card(template, "silver"), "hd"), bake(card(template), "hd")]);
    for (const [x, y] of [[10, 1050], [53, 1050], [1450, 900], [750, 10], [750, 54], [120, 30], [5, 1500]]) expect(px(silver, x, y), `${x},${y}`).toEqual([...SILVER, 255]);
    // The foot and the 4 px line are the black-bordered card's.
    for (const [x, y] of [[54, 1050], [57, 1050], [750, 56], [10, 1700], [40, 1800], [5, 2000], [750, 2050], [1490, 1900]]) expect(px(silver, x, y), `${x},${y}`).toEqual(px(black, x, y));
    // Every changed pixel is silver, or an edge pixel of the shape.
    let changed = 0;
    let notSilver = 0;
    for (let i = 0; i < silver.data.length; i += 4) {
      if (silver.data.subarray(i, i + 4).equals(black.data.subarray(i, i + 4))) continue;
      changed += 1;
      if (silver.data[i] !== SILVER[0] || silver.data[i + 1] !== SILVER[1] || silver.data[i + 2] !== SILVER[2]) notSilver += 1;
    }
    expect(changed).toBeGreaterThan(220_000);
    expect(notSilver / changed).toBeLessThan(0.02);
    // Square: the top corners silver, the bottom ones the border black.
    const fills = squareCornerFillsOf(card(template, "silver"));
    expect(fills.slice(0, 2)).toEqual([SILVER, SILVER]);
    expect(fills.slice(2)).toEqual(squareCornerFillsOf(card(template)).slice(2));
    const square = await bake(card(template, "silver"), "hd", "square");
    expect(rgb(square, 0, 0)).toEqual(SILVER);
    expect(rgb(square, 1499, 0)).toEqual(SILVER);
    expect(rgb(square, 0, 2099)).toEqual([...(fills[2] ?? [0, 0, 0])]);
  }, 180_000);
});

describe("the 2015 shape reaches the card's edge (#883's check, H1)", () => {
  // The traced outline used to start at (1, 0) and its simplification cut
  // the left edge to a slant from (1, 0) to (0, 1586): column 0 was a dark
  // sliver (the HD bake's x = 0 read the master's black, the 600 ppi and MPC
  // left bleeds were dark down to the foot) while the right edge was silver.
  // The generator now pins the outline's corners on the canvas edge.
  const rows = Array.from({ length: 76 }, (_, k) => 70 + k * 20); // 70 … 1570: above the foot
  it.each([false, true])("the HD bake's first and last three columns are silver above the foot (crowned: %s)", async (crowned) => {
    const over = crowned ? { supertype: "Legendary", frameStyle: { template: "m15", finish: "regular", crown: true, border: "silver" } } : {};
    for (const corners of ["round", "square"] as const) {
      const r = await bake(card("m15", "silver", over), "hd", corners);
      for (const y of rows)
        for (const x of [0, 1, 2, 1497, 1498, 1499]) expect(rgb(r, x, y), `${corners} ${x},${y}`).toEqual(SILVER);
    }
  }, 240_000);

  it.each(["bleed", "mpc"] as const)("the %s file's left and right bleed are silver above the foot, as the trim edge is", async (kind) => {
    const c = card("m15", "silver");
    const file = await decode(await renderCardPrint(c, { ppi: 600, bleed: kind === "mpc" ? "mpc" : true, brandMark: true, watermarkText: null }));
    // The trim box sits centred in the file; its 1500 × 2100 card at 600 ppi.
    const left = Math.round((file.w - 1500) / 2);
    const top = Math.round((file.h - 2100) / 2);
    expect(left, "a bleed on each side").toBeGreaterThan(0);
    for (const y of rows) {
      for (const x of [0, Math.floor(left / 2), left - 1, left, left + 2]) expect(rgb(file, x, top + y), `left ${x},${top + y}`).toEqual(SILVER);
      for (const x of [file.w - 1, file.w - 1 - Math.floor(left / 2), left + 1499]) expect(rgb(file, x, top + y), `right ${x},${top + y}`).toEqual(SILVER);
    }
  }, 240_000);
});

describe("a crowned 2015 card", () => {
  it("keeps the crown's apex clear: the silver follows the crowned outline", async () => {
    const legendary = { supertype: "Legendary", frameStyle: { template: "m15", finish: "regular", crown: true, border: "silver" } };
    const crowned = await bake(card("m15", undefined, legendary), "hd");
    const plain = await bake(card("m15", "silver"), "hd");
    expect(px(plain, 750, 40)).toEqual([...SILVER, 255]);
    expect(rgb(crowned, 750, 40)).toEqual([200, 60, 60]);
    expect(px(crowned, 100, 30)).toEqual([...SILVER, 255]);
  }, 120_000);
});

describe("print and the frames without the piece", () => {
  it("ONE silver: a print file is the display Square, pixel for pixel", async () => {
    for (const template of ["retro", "m15"]) {
      const c = card(template, "silver");
      const screen = await bake(c, "hd", "square");
      const print = await decode(await renderCardPrint(c, { ppi: 600, bleed: false, brandMark: true, watermarkText: null }));
      let differing = 0;
      for (let i = 0; i < screen.data.length; i += 4) if (screen.data[i] !== print.data[i] || screen.data[i + 1] !== print.data[i + 1] || screen.data[i + 2] !== print.data[i + 2]) differing += 1;
      expect(differing, template).toBe(0);
    }
  }, 240_000);

  it("\"silver\" on a frame that declares none draws nothing", async () => {
    const [base, silver] = await Promise.all([bake(card("m15borderless"), "hd"), bake(card("m15borderless", "silver"), "hd")]);
    expect(silver.png.equals(base.png)).toBe(true);
  }, 120_000);
});
