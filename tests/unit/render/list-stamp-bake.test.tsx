import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { backPreviewData } from "@/lib/cards/faces";
import { listStampInkBox, type ListStampSlot } from "@/lib/cards/list-stamp";
import { M15_LIST_STAMP, MODERN_LIST_STAMP, RETRO_LIST_STAMP } from "@/lib/cards/template-layout";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { serveStandInFrames, type StandInFrames } from "@/tests/stubs/stand-in-frames";

// ---------------------------------------------------------------------------
// TODO 4.76 on REAL bakes (flat stand-in masters served from a stubbed
// bucket): The List's stamp as the card draws it —
//   • on the 2015 frame the glyph in its ink box, in the frame's white ink,
//     and nothing else moves: outside the box the bake is the plain bake,
//     pixel for pixel;
//   • on the 2003 and 1997 frames the black tab and the glyph on it, and
//     nothing outside the tab;
//   • above the foil sheen: the glyph's white is not tinted;
//   • off, absent, `false`, a non-boolean, a frame without the stamp, the
//     white or gold border, a back face: the bake is today's, byte for byte.
// ---------------------------------------------------------------------------

const TONE = 128;
type Raw = { data: Buffer; w: number; h: number; png: Buffer };

async function decode(png: Buffer): Promise<Raw> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, png };
}
async function bake(card: CardPreviewData, preset: RenderPreset = "hd"): Promise<Raw> {
  const res = await renderCardImage(card, preset, { brandMark: true, watermarkText: null });
  return decode(Buffer.from(await res.arrayBuffer()));
}
const rgb = (r: Raw, x: number, y: number) => [...r.data.subarray((y * r.w + x) * 4, (y * r.w + x) * 4 + 3)];
const hex = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));

function card(template: string, style: Record<string, unknown> = {}, over: Record<string, unknown> = {}): CardPreviewData {
  return {
    title: "Listed Sentinel",
    cost: "{2}{R}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Soldier"],
    rarity: "uncommon",
    colorIdentity: ["red"],
    rulesText: "Vigilance",
    flavorText: null,
    power: "2",
    toughness: "3",
    loyalty: null,
    defense: null,
    artistCredit: "A. Painter",
    artUrl: null,
    artPosition: {},
    frameStyle: { template, finish: "regular", ...style },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

/** The px (HD) where two bakes differ, as a bounding box — null when none. */
function diffBox(a: Raw, b: Raw): { x0: number; y0: number; x1: number; y1: number; n: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < a.h; y += 1) {
    for (let x = 0; x < a.w; x += 1) {
      const i = (y * a.w + x) * 4;
      if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2] || a.data[i + 3] !== b.data[i + 3]) {
        n += 1;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
  }
  return n ? { x0, y0, x1, y1, n } : null;
}
/** A px in the middle of the glyph's body (16, 20 in its 32-unit box). */
const bodyPx = (slot: ListStampSlot) => [Math.round(slot.glyph.leftPx + 16 * slot.glyph.scale), Math.round(slot.glyph.topPx + 20 * slot.glyph.scale)] as const;

let frames: StandInFrames;
beforeAll(async () => {
  frames = await serveStandInFrames([
    { template: "m15", keys: ["r"], tone: TONE },
    { template: "m15borderless", keys: ["r"], tone: TONE },
    { template: "modern", keys: ["r"], tone: TONE },
    { template: "retro", keys: ["r"], tone: TONE },
    { template: "m15dfcfront", keys: ["r"], tone: TONE },
    { template: "m15dfcback", keys: ["r"], tone: TONE },
  ]);
}, 120_000);
afterAll(() => frames.restore());

describe("the 2015 frame", () => {
  it("HD: the glyph in its ink box, the frame's white, and nothing else moves", async () => {
    const [on, off] = await Promise.all([bake(card("m15", { listStamp: true })), bake(card("m15"))]);
    const box = diffBox(on, off)!;
    const ink = listStampInkBox(M15_LIST_STAMP);
    expect(box.x0).toBeGreaterThanOrEqual(Math.floor(ink.left) - 1);
    expect(box.x1).toBeLessThanOrEqual(Math.ceil(ink.right) + 1);
    expect(box.y0).toBeGreaterThanOrEqual(Math.floor(ink.top) - 1);
    expect(box.y1).toBeLessThanOrEqual(Math.ceil(ink.bottom) + 1);
    expect(box.n).toBeGreaterThan(600);
    const [x, y] = bodyPx(M15_LIST_STAMP);
    expect(rgb(on, x, y)).toEqual(hex(M15_LIST_STAMP.fillHex));
  }, 120_000);

  it("the default bake draws it too, at half the px", async () => {
    const [on, off] = await Promise.all([bake(card("m15", { listStamp: true }), "default"), bake(card("m15"), "default")]);
    const box = diffBox(on, off)!;
    expect(box.x1).toBeLessThanOrEqual(Math.ceil(listStampInkBox(M15_LIST_STAMP).right / 2) + 1);
    expect(box.y0).toBeGreaterThanOrEqual(Math.floor(listStampInkBox(M15_LIST_STAMP).top / 2) - 1);
  }, 120_000);

  it("above the foil sheen: the glyph keeps its white", async () => {
    const [on, off] = await Promise.all([bake(card("m15", { listStamp: true, finish: "foil" })), bake(card("m15", { finish: "foil" }))]);
    const box = diffBox(on, off)!;
    expect(box.x1).toBeLessThanOrEqual(Math.ceil(listStampInkBox(M15_LIST_STAMP).right) + 1);
    const [x, y] = bodyPx(M15_LIST_STAMP);
    expect(rgb(on, x, y)).toEqual(hex(M15_LIST_STAMP.fillHex));
  }, 120_000);
});

describe.each([
  ["modern", MODERN_LIST_STAMP],
  ["retro", RETRO_LIST_STAMP],
] as const)("the %s frame", (template, slot) => {
  it("HD: the black tab and the glyph on it — nothing outside the tab moves", async () => {
    const [on, off] = await Promise.all([bake(card(template, { listStamp: true })), bake(card(template))]);
    const tab = slot.tab!;
    const box = diffBox(on, off)!;
    expect(box.x1).toBeLessThanOrEqual(Math.ceil(tab.rightPx));
    expect(box.y0).toBeGreaterThanOrEqual(Math.floor(tab.topPx));
    // The tab: black where the stand-in's grey was (its straight right part
    // and its corner's inside), the glyph's white on it.
    for (const [x, y] of [[Math.floor(tab.rightPx) - 4, 2010], [Math.floor(tab.rightPx - tab.radiusPx), Math.ceil(tab.topPx) + 3]] as const) {
      expect(rgb(off, x, y), `off ${x},${y}`).toEqual([TONE, TONE, TONE]);
      expect(rgb(on, x, y), `on ${x},${y}`).toEqual([0, 0, 0]);
    }
    const [x, y] = bodyPx(slot);
    expect(rgb(on, x, y)).toEqual(hex(slot.fillHex));
    // Outside the corner's arc, the frame as it was.
    expect(rgb(on, Math.floor(tab.rightPx) - 2, Math.ceil(tab.topPx) + 2)).toEqual([TONE, TONE, TONE]);
  }, 120_000);
});

describe("no other card changes", () => {
  it("off, absent, `false` and any other value bake today's card, byte for byte", async () => {
    for (const template of ["m15", "modern"]) {
      const base = await bake(card(template));
      for (const value of [false, "true", 1, null]) {
        const other = await bake(card(template, { listStamp: value }));
        expect(other.png.equals(base.png), `${template} ${String(value)}`).toBe(true);
      }
    }
  }, 240_000);

  it("a frame that declares no stamp draws nothing", async () => {
    const [base, on] = await Promise.all([bake(card("m15borderless")), bake(card("m15borderless", { listStamp: true }))]);
    expect(on.png.equals(base.png)).toBe(true);
  }, 120_000);

  it("the white border: no stamp (The List printed none)", async () => {
    const [white, both] = await Promise.all([bake(card("retro", { border: "white" })), bake(card("retro", { border: "white", listStamp: true }))]);
    expect(both.png.equals(white.png)).toBe(true);
  }, 120_000);

  it("the gold border: no stamp (The List printed none)", async () => {
    const [gold, both] = await Promise.all([bake(card("modern", { border: "gold" })), bake(card("modern", { border: "gold", listStamp: true }))]);
    expect(both.png.equals(gold.png)).toBe(true);
  }, 120_000);

  it("a transform card's back: the front's stamp only", async () => {
    const back = { title: "Back", card_type: "creature", color_identity: ["red"], power: "4", toughness: "4", frame_style: { template: "m15dfcback" } };
    const front = (style: Record<string, unknown>) => card("m15dfcfront", { dfcIcon: "sun", ...style }, { backFace: back });
    const [plain, listed] = [backPreviewData(front({}))!, backPreviewData(front({ listStamp: true }))!];
    const [a, b] = await Promise.all([bake(plain), bake(listed)]);
    expect(b.png.equals(a.png)).toBe(true);
    const [frontOn, frontOff] = await Promise.all([bake(front({ listStamp: true })), bake(front({}))]);
    expect(diffBox(frontOn, frontOff)).not.toBeNull();
  }, 240_000);
});
