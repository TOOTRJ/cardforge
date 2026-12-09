import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { cardCornerRadiusPx } from "@/lib/cards/card-corner";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { WHITE_BORDER_PRINT_RGB, WHITE_BORDER_RGB } from "@/lib/cards/white-border";
import { renderCardImage, squareCornerFillsOf, type RenderPreset } from "@/lib/render/card-image";
import { renderCardPrint } from "@/lib/render/card-print";

// ---------------------------------------------------------------------------
// TODO 4.30b on REAL bakes — the 1993 masters are in git, so these bake the
// real `agclassic` / `alphaland` art (a generic cost and no colour symbol:
// nothing from the frames bucket). Unlimited's white border as the card
// draws it:
//   • the white (#ececea) from the PNG's edge to 7 px short of the frame,
//     the grey line (#272320) those 7 px, and inside the line the
//     black-bordered bake MOVED 6 px DOWN (3 at 750), pixel for pixel — the
//     frame, the art, every line of text: the face is one wrapper, nothing
//     in it changes;
//   • the pipglyph.com mark in the white band under the frame, in the dark
//     flat ink (on the black: its light ink, as ever), and a clean
//     download's footer text in the same dark ink;
//   • absent, "black", or a colour the pair doesn't draw: today's bake, byte
//     for byte;
//   • a square output's corners and a bleed white; a print file's white pure
//     #ffffff, its line the same grey; the full-resolution art composited
//     where the moved art window is;
//   • foil: the white takes the sheen.
// ---------------------------------------------------------------------------

const WHITE = [...WHITE_BORDER_RGB];
const PRINT_WHITE = [...WHITE_BORDER_PRINT_RGB];
const LINE = [0x27, 0x23, 0x20];
const INK_DARK = [0x17, 0x12, 0x0c];
type Raw = { data: Buffer; w: number; h: number; png: Buffer };

async function decode(png: Buffer): Promise<Raw> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, png };
}
async function bake(card: CardPreviewData, preset: RenderPreset, opts: { corners?: "round" | "square"; brandMark?: boolean; watermarkText?: string | null } = {}): Promise<Raw> {
  const res = await renderCardImage(card, preset, { brandMark: opts.brandMark ?? true, watermarkText: opts.watermarkText ?? null, corners: opts.corners ?? "round" });
  return decode(Buffer.from(await res.arrayBuffer()));
}
const px = (r: Raw, x: number, y: number) => [...r.data.subarray((y * r.w + x) * 4, (y * r.w + x) * 4 + 4)];
const rgb = (r: Raw, x: number, y: number) => px(r, x, y).slice(0, 3);

function card(template: "agclassic" | "alphaland", border?: string, over: Record<string, unknown> = {}): CardPreviewData {
  const land = template === "alphaland";
  return {
    title: "Northern Paladin",
    cost: land ? "" : "{2}",
    cardType: land ? "land" : "creature",
    supertype: null,
    subtypes: land ? [] : ["Human", "Knight"],
    rarity: "rare",
    colorIdentity: land ? ["green"] : ["red"],
    rulesText: land ? "{T}: Add {C}." : "{T}: Destroy target black permanent.",
    flavorText: land ? null : "\"Look to the north; there you will find aid and comfort.\"",
    power: land ? null : "3",
    toughness: land ? null : "3",
    loyalty: null,
    defense: null,
    artistCredit: "Douglas Shuler",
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

/** Rows of `a` from `y0` to `y1` (exclusive) and columns `x0`–`x1` against
 *  the same box of `b` moved `dy` rows up: the number of rows that differ. */
function rowsDiffering(a: Raw, b: Raw, [x0, y0, x1, y1]: readonly number[], dy: number): number {
  let differing = 0;
  for (let y = y0; y < y1; y += 1) {
    const from = (y * a.w + x0) * 4;
    const to = (y * a.w + x1) * 4;
    const bFrom = ((y - dy) * b.w + x0) * 4;
    const bTo = ((y - dy) * b.w + x1) * 4;
    if (!a.data.subarray(from, to).equals(b.data.subarray(bFrom, bTo))) differing += 1;
  }
  return differing;
}

describe.each(["agclassic", "alphaland"] as const)("%s with Unlimited's white border", (template) => {
  const { insetPx, keylinePx } = getFrameProfile(template).whiteBorder!;

  it("HD: the white to the line, the grey line to the frame, and inside it the black-bordered card 6 px lower, pixel for pixel", async () => {
    const [white, black] = await Promise.all([bake(card(template, "white"), "hd"), bake(card(template), "hd")]);
    expect([white.w, white.h]).toEqual([1500, 2100]);
    for (let x = 0; x < insetPx.left; x += 1) expect(px(white, x, 1050), `left ${x}`).toEqual([...WHITE, 255]);
    for (let x = insetPx.left; x < insetPx.left + keylinePx; x += 1) expect(rgb(white, x, 1050), `left line ${x}`).toEqual(LINE);
    for (let x = 1500 - insetPx.right; x < 1500; x += 1) expect(px(white, x, 1050), `right ${x}`).toEqual([...WHITE, 255]);
    for (let x = 1500 - insetPx.right - keylinePx; x < 1500 - insetPx.right; x += 1) expect(rgb(white, x, 1050), `right line ${x}`).toEqual(LINE);
    for (let y = 0; y < insetPx.top; y += 1) expect(px(white, 750, y), `top ${y}`).toEqual([...WHITE, 255]);
    for (let y = insetPx.top; y < insetPx.top + keylinePx; y += 1) expect(rgb(white, 750, y), `top line ${y}`).toEqual(LINE);
    for (let y = 2100 - insetPx.bottom - keylinePx; y < 2100 - insetPx.bottom; y += 1) expect(rgb(white, 750, y), `bottom line ${y}`).toEqual(LINE);
    for (let y = 2100 - insetPx.bottom; y < 2100; y += 1) expect(px(white, 400, y), `bottom ${y}`).toEqual([...WHITE, 255]);
    // Inside the line: the black-bordered card, moved down 6 px — frame,
    // art window, name, cost, type line, rules, credit and P/T.
    const box = [insetPx.left + keylinePx, insetPx.top + keylinePx, 1500 - insetPx.right - keylinePx, 2100 - insetPx.bottom - keylinePx];
    expect(rowsDiffering(white, black, box, 6)).toBe(0);
    // …and that is the black card's frame box (its black border 87 / 98 px),
    // moved: the line is the black border's rest.
    expect([box[1] - 6, 2100 - (box[3] - 6)]).toEqual([87, 98]);
    // The round corner is still cut into the alpha, with the white under it.
    expect(px(white, 0, 0)[3]).toBe(0);
    const r = Math.ceil(cardCornerRadiusPx(1500, 2100));
    expect(px(white, r, 8)).toEqual([...WHITE, 255]);
    expect(px(white, 8, r)).toEqual([...WHITE, 255]);
  }, 120_000);

  it("the default bake: the same card at half the px — 3 px lower, pixel for pixel inside the line", async () => {
    const [white, black] = await Promise.all([bake(card(template, "white"), "default"), bake(card(template), "default")]);
    expect([white.w, white.h]).toEqual([750, 1050]);
    expect(px(white, 10, 525)).toEqual([...WHITE, 255]);
    // The line's 3.5 px: its middle pixels are the grey.
    expect(rgb(white, 37, 525)).toEqual(LINE);
    expect(rgb(white, 375, 45)).toEqual(LINE);
    const box = [39, 47, 711, 1003];
    expect(rowsDiffering(white, black, box, 3)).toBe(0);
  }, 120_000);
});

describe("the mark and a clean download's footer text on the white", () => {
  /** Pixels of a box (HD px) within `tol` of `c`. */
  const count = (r: Raw, [x0, y0, x1, y1]: readonly number[], c: number[], tol = 18) => {
    let n = 0;
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) if (rgb(r, x, y).every((v, i) => Math.abs(v - c[i]) <= tol)) n += 1;
    return n;
  };
  // The band the © slot sits in: under the line, right of the card's middle.
  const BAND = [700, 2016, 1480, 2098];

  it("display: the mark in the dark flat ink on the white — on the black, its light ink as ever", async () => {
    const [white, black] = await Promise.all([bake(card("agclassic", "white"), "hd"), bake(card("agclassic"), "hd")]);
    expect(count(white, BAND, INK_DARK)).toBeGreaterThan(300);
    // Nothing light but the white itself there: no white mark, no shadow.
    let off = 0;
    for (let y = BAND[1]; y < BAND[3]; y += 1) {
      for (let x = BAND[0]; x < BAND[2]; x += 1) {
        const c = rgb(white, x, y);
        const isWhite = c.every((v, i) => v === WHITE[i]);
        const darkish = c[0] < 200;
        if (!isWhite && !darkish && c.some((v, i) => Math.abs(v - WHITE[i]) > 40)) off += 1;
      }
    }
    expect(off).toBeLessThan(400);
    // On the black border the light mark is where it always was.
    expect(count(black, [700, 2030, 1480, 2075], [209, 209, 209], 30)).toBeGreaterThan(100);
  }, 120_000);

  it("a paid clean download: the card's footer text in the same dark ink on the white", async () => {
    const white = await bake(card("agclassic", "white"), "hd", { brandMark: false, watermarkText: "Proxy — not for sale" });
    expect(count(white, [300, 2016, 1480, 2098], INK_DARK, 30)).toBeGreaterThan(200);
  }, 120_000);
});

describe("no other card changes", () => {
  it("absent, \"black\", and a colour the pair doesn't draw bake today's card, byte for byte", async () => {
    for (const template of ["agclassic", "alphaland"] as const) {
      const base = await bake(card(template), "hd");
      for (const border of ["black", "gold", "silver", "yellow", "White"]) {
        const other = await bake(card(template, border), "hd");
        expect(other.png.equals(base.png), `${template} ${border}`).toBe(true);
      }
      expect(squareCornerFillsOf(card(template, "gold"))).toEqual(squareCornerFillsOf(card(template)));
    }
  }, 240_000);
});

describe("print, corners, finishes", () => {
  it("a square bake fills its corners white; a print file draws pure white and the same grey line", async () => {
    const c = card("agclassic", "white");
    expect(squareCornerFillsOf(c)).toEqual([WHITE, WHITE, WHITE, WHITE]);
    expect(squareCornerFillsOf(c, "print")).toEqual([PRINT_WHITE, PRINT_WHITE, PRINT_WHITE, PRINT_WHITE]);
    const square = await bake(c, "hd", { corners: "square" });
    for (const [x, y] of [[0, 0], [1499, 0], [0, 2099], [1499, 2099], [3, 3]]) expect(px(square, x, y), `${x},${y}`).toEqual([...WHITE, 255]);
    const print = await decode(await renderCardPrint(c, { ppi: 600, bleed: false, brandMark: true, watermarkText: null }));
    expect([print.w, print.h]).toEqual([1500, 2100]);
    for (const [x, y] of [[0, 0], [1499, 2099], [30, 1050], [750, 40], [400, 2080]]) expect(rgb(print, x, y), `${x},${y}`).toEqual(PRINT_WHITE);
    for (const [x, y] of [[74, 1050], [750, 89], [750, 2011]]) expect(rgb(print, x, y), `${x},${y}`).toEqual(LINE);
    // Inside the line the print file is the screen's square, pixel for pixel.
    expect(rowsDiffering(print, square, [78, 93, 1423, 2008], 0)).toBe(0);
    // A bleed copies the white out on every edge.
    const bleed = await decode(await renderCardPrint(c, { ppi: 600, bleed: true, brandMark: true, watermarkText: null }));
    expect([bleed.w, bleed.h]).toEqual([1650, 2250]);
    for (const [x, y] of [[0, 0], [1649, 0], [0, 2249], [1649, 2249], [5, 1125], [825, 5], [825, 2244]]) expect(rgb(bleed, x, y), `${x},${y}`).toEqual(PRINT_WHITE);
  }, 240_000);

  it("the full-resolution art lands in the MOVED window: a print file's art edge on the screen's row", async () => {
    const w = 400;
    const h = 300;
    const data = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data.set(y < h / 2 ? [200, 40, 40] : [20, 160, 60], (y * w + x) * 3);
    const artUrl = `data:image/png;base64,${(await sharp(data, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()).toString("base64")}`;
    const edgeRow = (r: Raw) => {
      for (let y = 250; y < 1300; y += 1) {
        const [red, green] = rgb(r, 750, y);
        if (green > 100 && red < 100) return y;
      }
      return -1;
    };
    const rows: Record<string, number[]> = {};
    for (const border of [undefined, "white"]) {
      const c = card("agclassic", border, { artUrl });
      const screen = await bake(c, "hd", { corners: "square" });
      const print = await decode(await renderCardPrint(c, { ppi: 600, bleed: false, brandMark: true, watermarkText: null }));
      rows[border ?? "black"] = [edgeRow(screen), edgeRow(print)];
    }
    // The art's own edge in each: the print within a pixel of the screen, and
    // the white card's 6 px below the black card's.
    for (const [screen, print] of Object.values(rows)) expect(Math.abs(screen - print)).toBeLessThanOrEqual(1);
    expect(rows.white[0] - rows.black[0]).toBe(6);
    expect(rows.white[1] - rows.black[1]).toBe(6);
  }, 240_000);

  it("foil: the white takes the sheen like the frame", async () => {
    const plain = await bake(card("agclassic", "white"), "hd");
    const foil = await bake(card("agclassic", "white", { frameStyle: { template: "agclassic", finish: "foil", border: "white" } }), "hd");
    let changed = 0;
    for (let y = 100; y < 2000; y += 3) if (!rgb(foil, 30, y).every((v, i) => v === rgb(plain, 30, y)[i])) changed += 1;
    expect(changed).toBeGreaterThan(0);
  }, 240_000);
});
