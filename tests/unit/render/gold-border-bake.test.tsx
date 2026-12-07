import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { cardCornerRadiusPx } from "@/lib/cards/card-corner";
import { GOLD_BORDER_RGB } from "@/lib/cards/gold-border";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { MPC_BLEED_IN } from "@/lib/cards/print-export";
import { renderCardImage, squareCornerFillsOf, type RenderPreset } from "@/lib/render/card-image";
import { renderCardPrint } from "@/lib/render/card-print";
import { serveStandInFrames, type StandInFrames } from "@/tests/stubs/stand-in-frames";

// ---------------------------------------------------------------------------
// TODO 4.69 on REAL bakes (flat stand-in masters served from a stubbed
// bucket): the gold border as the card draws it, and through every output
// that reads the border —
//   • the gold (#a7884b) from the PNG's edge to the frame box and NOTHING
//     else — no keyline: inside the box the bake is the black-bordered bake,
//     pixel for pixel;
//   • the round corner still cut into the alpha, with gold under the arc;
//   • "gold" on a frame that declares no gold border draws nothing (absent,
//     "black" and stray values: white-border-bake.test.tsx);
//   • a square output fills its corners GOLD; a print file is the display
//     Square, pixel for pixel (ONE gold — no print gold of its own); a bleed
//     (1/8 in, MakePlayingCards', 800 ppi) extends GOLD on every edge;
//   • foil and etched: the sheens are masked with the border too.
// ---------------------------------------------------------------------------

const TONE = 128;
const GOLD = [...GOLD_BORDER_RGB];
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
    { template: "retroland", keys: ["c"], tone: TONE },
    { template: "modern", keys: ["r"], tone: TONE },
    { template: "modernland", keys: ["c"], tone: TONE },
    { template: "m15", keys: ["r"], tone: TONE },
  ]);
}, 120_000);
afterAll(() => frames.restore());

describe.each(["retro", "retroland", "modern", "modernland"])("%s with the gold border", (template) => {
  const { insetPx } = getFrameProfile(template).goldBorder!;

  it("HD: the gold to the frame box, no keyline, the black-bordered bake inside it", async () => {
    const [gold, black] = await Promise.all([bake(card(template, "gold"), "hd"), bake(card(template), "hd")]);
    expect([gold.w, gold.h]).toEqual([1500, 2100]);
    for (let x = 0; x < insetPx.left; x += 1) expect(px(gold, x, 1050), `left ${x}`).toEqual([...GOLD, 255]);
    for (let x = 1500 - insetPx.right; x < 1500; x += 1) expect(px(gold, x, 1050), `right ${x}`).toEqual([...GOLD, 255]);
    for (let y = 0; y < insetPx.top; y += 1) expect(px(gold, 750, y), `top ${y}`).toEqual([...GOLD, 255]);
    for (let y = 2100 - insetPx.bottom; y < 2100; y += 1) expect(px(gold, 750, y), `bottom ${y}`).toEqual([...GOLD, 255]);
    // No keyline: the first pixel inside the gold is the frame's own.
    expect(px(gold, insetPx.left, 1050)).toEqual(px(black, insetPx.left, 1050));
    expect(px(gold, 750, insetPx.top)).toEqual(px(black, 750, insetPx.top));
    // Inside the box nothing moved and nothing changed colour.
    let differing = 0;
    for (let y = insetPx.top; y < 2100 - insetPx.bottom; y += 1) {
      const from = (y * 1500 + insetPx.left) * 4;
      const to = (y * 1500 + 1500 - insetPx.right) * 4;
      if (!gold.data.subarray(from, to).equals(black.data.subarray(from, to))) differing += 1;
    }
    expect(differing).toBe(0);
    // The round corner is still cut into the alpha, with the gold under it.
    expect(px(gold, 0, 0)[3]).toBe(0);
    expect(gold.data.filter((_, i) => i % 4 === 3).every((a, i) => a === black.data[i * 4 + 3])).toBe(true);
    const r = Math.ceil(cardCornerRadiusPx(1500, 2100));
    expect(px(gold, r, 8)).toEqual([...GOLD, 255]);
    expect(px(gold, 8, r)).toEqual([...GOLD, 255]);
  }, 120_000);

  it("the default bake: the gold to the box at half the px", async () => {
    const gold = await bake(card(template, "gold"), "default");
    expect([gold.w, gold.h]).toEqual([750, 1050]);
    for (let x = 0; x < Math.floor(insetPx.left / 2); x += 1) expect(px(gold, x, 525), `left ${x}`).toEqual([...GOLD, 255]);
    expect(px(gold, 0, 0)[3]).toBe(0);
  }, 120_000);

  it("a square bake fills its four corners with the gold", async () => {
    const c = card(template, "gold");
    expect(squareCornerFillsOf(c)).toEqual([GOLD, GOLD, GOLD, GOLD]);
    expect(squareCornerFillsOf(c, "print")).toEqual([GOLD, GOLD, GOLD, GOLD]);
    const square = await bake(c, "hd", "square");
    for (const [x, y] of [[0, 0], [1499, 0], [0, 2099], [1499, 2099], [3, 3], [20, 4]]) {
      expect(px(square, x, y), `${x},${y}`).toEqual([...GOLD, 255]);
    }
  }, 120_000);
});

describe("no other card changes", () => {
  it("\"gold\" on a frame that declares no gold border draws nothing", async () => {
    const [base, gold] = await Promise.all([bake(card("m15"), "hd"), bake(card("m15", "gold"), "hd")]);
    expect(gold.png.equals(base.png)).toBe(true);
    expect(squareCornerFillsOf(card("m15", "gold"))).toEqual(squareCornerFillsOf(card("m15")));
  }, 120_000);
});

describe("print", () => {
  it("ONE gold: a print file is the display Square, pixel for pixel", async () => {
    for (const template of ["retro", "modern"]) {
      const c = card(template, "gold");
      const screen = await bake(c, "hd", "square");
      const print = await decode(await renderCardPrint(c, { ppi: 600, bleed: false, brandMark: true, watermarkText: null }));
      expect([print.w, print.h]).toEqual([screen.w, screen.h]);
      let differing = 0;
      for (let y = 0; y < 2100; y += 1) {
        for (let x = 0; x < 1500; x += 1) {
          const s = rgb(screen, x, y);
          const p = rgb(print, x, y);
          if (s[0] !== p[0] || s[1] !== p[1] || s[2] !== p[2]) differing += 1;
        }
      }
      expect(differing, template).toBe(0);
      expect(rgb(print, 10, 1050)).toEqual(GOLD);
    }
  }, 480_000);

  it("the free Square — the stored round bake squared with the display fills — matches its own gold border", async () => {
    const { flattenStoredCorners } = await import("@/lib/render/stored-render");
    const c = card("retro", "gold");
    const round = await bake(c, "hd");
    const free = await decode(await flattenStoredCorners(round.png, squareCornerFillsOf(c)));
    const live = await bake(c, "hd", "square");
    for (const [x, y] of [[0, 0], [1499, 0], [0, 2099], [1499, 2099], [10, 10], [30, 1050], [750, 30]]) {
      expect(rgb(free, x, y), `${x},${y}`).toEqual(GOLD);
      expect(rgb(free, x, y)).toEqual(rgb(live, x, y));
    }
  }, 240_000);

  it("600 ppi with the 1/8 in bleed: gold corners, and gold copied out on every edge", async () => {
    const c = card("modern", "gold");
    const trim = await decode(await renderCardPrint(c, { ppi: 600, bleed: false, brandMark: true, watermarkText: null }));
    const bleed = await decode(await renderCardPrint(c, { ppi: 600, bleed: true, brandMark: true, watermarkText: null }));
    expect([bleed.w, bleed.h]).toEqual([1650, 2250]);
    for (let y = 0; y < bleed.h; y += 1) {
      for (let x = 0; x < bleed.w; x += x >= 75 && x < bleed.w - 75 && y >= 75 && y < bleed.h - 75 ? bleed.w - 150 : 1) {
        if (x >= 75 && x < bleed.w - 75 && y >= 75 && y < bleed.h - 75) continue;
        if ((x + y) % 7 !== 0) continue;
        expect(rgb(bleed, x, y), `${x},${y}`).toEqual(GOLD);
      }
    }
    for (const [x, y] of [[0, 1000], [100, 100], [750, 80], [1400, 2000]]) expect(rgb(bleed, x + 75, y + 75)).toEqual(rgb(trim, x, y));
  }, 240_000);

  it("MakePlayingCards' file and 800 ppi: gold to the last pixel", async () => {
    const c = card("retro", "gold");
    const mpc = await decode(await renderCardPrint(c, { ppi: 600, bleed: "mpc", brandMark: true, watermarkText: null }));
    expect(mpc.w).toBe(1500 + 2 * Math.round(MPC_BLEED_IN.x * 600));
    for (const [x, y] of [[0, 0], [mpc.w - 1, 0], [0, mpc.h - 1], [mpc.w - 1, mpc.h - 1], [5, Math.round(mpc.h / 2)], [Math.round(mpc.w / 2), 5]]) {
      expect(rgb(mpc, x, y), `${x},${y}`).toEqual(GOLD);
    }
    const hi = await decode(await renderCardPrint(c, { ppi: 800, bleed: true, brandMark: true, watermarkText: null }));
    expect([hi.w, hi.h]).toEqual([2200, 3000]);
    for (const [x, y] of [[0, 0], [2199, 2999], [50, 1500], [1100, 50], [150, 1500]]) expect(rgb(hi, x, y), `${x},${y}`).toEqual(GOLD);
  }, 240_000);
});

describe("finishes", () => {
  it.each(["foil", "etched"] as const)("%s: the sheen's mask holds the border, so the gold takes the finish like the frame", async (finish) => {
    const plain = await bake(card("modern", "gold"), "hd");
    const finished = await bake(card("modern", "gold", { frameStyle: { template: "modern", finish, border: "gold" } }), "hd");
    let changed = 0;
    for (let y = 100; y < 2000; y += 3) if (!rgb(finished, 30, y).every((v, i) => v === rgb(plain, 30, y)[i])) changed += 1;
    expect(changed).toBeGreaterThan(0);
  }, 240_000);
});
