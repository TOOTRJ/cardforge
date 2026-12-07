import fs from "node:fs";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { frameAssetPathsFor, renderCardImage } from "@/lib/render/card-image";
import { bucketKeysOf, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse — the split frame's fuse dress in the Satori BAKE, on the
// REAL published masters and fade pieces (fuse/* at the manifest's sha256 —
// FRAMES_BUILD_DIR, else .frames-build; CI fetches them), held to what the
// 2015-frame prints measure (design-backup/mutate/research; docs/FRAMES.md
// "The fuse dress"):
//   • the card's Fuse line prints ONCE, on the bar: centred near x 1093, its
//     F's stem 1364–1401 (the baseline 50 px below the master's paper top,
//     1351 — print's 1404 / 1405 under 1354), and each half's box draws its
//     text WITHOUT it — the boxes are the boxes of the same card with no
//     Fuse line;
//   • a card whose halves hold no Fuse line draws an empty bar;
//   • the bar fades from the first part's colour into the second's across
//     the seam only with the per-part colour on — Turn // Burn's blue paper
//     at x 1040, red at 1144, between them in the middle; the look off, the
//     card's own master all along;
//   • the bake preloads the fade pieces it draws (frameAssetPathsFor).
// FUSE_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = [...bucketKeysOf("fuse"), ...bucketKeysOf("split")];
const haveMasters = haveBucketMasters(KEYS) && KEYS.some((k) => k.startsWith("fuse/barfade/"));
const SAVE_DIR = process.env.FUSE_BAKE_SAVE_DIR ?? null;
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters(KEYS);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

const TURN = "Until end of turn, target creature loses all abilities and becomes a red Weird with base power and toughness 0/1.";
const BURN = "Burn deals 2 damage to any target.";

/** GK1 #45 Turn // Burn as the import lands it on the dress: Oracle's text,
 *  each half ending with the Fuse line; blue | red. */
function turnBurn(over: { rules?: string; back?: string; frameStyle?: Record<string, unknown>; template?: string } = {}): CardPreviewData {
  return {
    title: "Turn",
    cost: "{2}{U}",
    cardType: "instant",
    supertype: null,
    subtypes: [],
    rarity: "uncommon",
    colorIdentity: ["multicolor"],
    rulesText: over.rules ?? `${TURN}\n${FUSE_LINE_TEXT}`,
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: "Ryan Barger",
    artUrl: null,
    artPosition: {},
    frameStyle: { template: over.template ?? "fuse", finish: "regular", partColor: true, firstPartColor: ["blue"], ...(over.frameStyle ?? {}) },
    setIconUrl: null,
    setIconCode: null,
    backFace: { title: "Burn", cost: "{1}{R}", card_type: "instant", rules_text: over.back ?? `${BURN}\n${FUSE_LINE_TEXT}`, color_identity: ["red"] },
    faceContent: null,
    watermark: null,
  } as unknown as CardPreviewData;
}

type Raw = { data: Buffer; w: number; h: number };
async function bake(card: CardPreviewData, name: string): Promise<Raw> {
  const res = await renderCardImage(card, "hd", { brandMark: true, watermarkText: null, corners: "round" });
  const png = Buffer.from(await res.arrayBuffer());
  if (SAVE_DIR) fs.writeFileSync(`${SAVE_DIR}/${name}.png`, png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
const px = (r: Raw, x: number, y: number) => [...r.data.subarray((y * r.w + x) * 4, (y * r.w + x) * 4 + 3)];
const lum = (p: number[]) => 0.2126 * p[0]! + 0.7152 * p[1]! + 0.0722 * p[2]!;

/** The dark ink inside a box: its rows and columns. */
function ink(r: Raw, x0: number, x1: number, y0: number, y1: number, under = 90) {
  let L = Infinity;
  let R = -Infinity;
  let T = Infinity;
  let B = -Infinity;
  let n = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      if (lum(px(r, x, y)) < under) {
        n += 1;
        L = Math.min(L, x);
        R = Math.max(R, x);
        T = Math.min(T, y);
        B = Math.max(B, y);
      }
    }
  }
  return { n, L, R, T, B };
}
/** The same region of two bakes, pixel for pixel. */
function sameRegion(a: Raw, b: Raw, x0: number, x1: number, y0: number, y1: number): boolean {
  for (let y = y0; y < y1; y += 1) {
    const o = (y * a.w + x0) * 4;
    if (!a.data.subarray(o, o + (x1 - x0) * 4).equals(b.data.subarray(o, o + (x1 - x0) * 4))) return false;
  }
  return true;
}

describe.skipIf(!haveMasters)("the fuse dress in the bake (TODO 4.7's fuse)", () => {
  it("prints the Fuse line once, on the bar, where print sets it — and each box without it", async () => {
    const card = await bake(turnBurn(), "turn-burn");
    // The bar's line: centred, its F's stem where print's is (GK1 #45:
    // 1368–1405 under a paper top at 1354; ours 1364–1401 under 1351).
    const bar = ink(card, 230, 1975, 1356, 1424);
    expect(bar.n).toBeGreaterThan(5000);
    expect(Math.abs((bar.L + bar.R) / 2 - 1093)).toBeLessThanOrEqual(2);
    expect(bar.R - bar.L).toBeGreaterThan(1500);
    expect(bar.R - bar.L).toBeLessThan(1620);
    const stem = ink(card, bar.L, bar.L + 8, 1356, 1424);
    expect(stem.T).toBeGreaterThanOrEqual(1362);
    expect(stem.B).toBeLessThanOrEqual(1403);
    // The boxes are the boxes of the same card with no Fuse line.
    const without = await bake(turnBurn({ rules: TURN, back: BURN }), "turn-burn-no-fuse");
    expect(sameRegion(card, without, 160, 2040, 900, 1336)).toBe(true);
    // …which draws an empty bar.
    expect(ink(without, 230, 1975, 1356, 1424).n).toBe(0);
  }, 60_000);

  it("a Fuse line in one half alone is the bar's; the keyword alone prints alone", async () => {
    const back = await bake(turnBurn({ rules: TURN }), "turn-burn-back-only");
    expect(ink(back, 230, 1975, 1356, 1424).n).toBeGreaterThan(5000);
    const bare = await bake(turnBurn({ rules: `${TURN}\nFuse`, back: BURN }), "turn-burn-bare");
    const word = ink(bare, 230, 1975, 1356, 1424);
    expect(word.n).toBeGreaterThan(200);
    expect(word.R - word.L).toBeLessThan(160);
  }, 60_000);

  it("fades the bar from the first part's colour into the second's across the seam — only with the look on", async () => {
    const on = await bake(turnBurn(), "turn-burn");
    const off = await bake(turnBurn({ frameStyle: { partColor: false } }), "turn-burn-off");
    // Above the text (the paper's top rows), clear of the ink.
    const paper = (r: Raw, x: number) => {
      const rows = [1356, 1357, 1358, 1359].map((y) => px(r, x, y));
      return [0, 1, 2].map((k) => rows.reduce((s, p) => s + p[k]!, 0) / rows.length);
    };
    const blue = paper(on, 1040);
    const red = paper(on, 1144);
    expect(blue[2]! - blue[0]!).toBeGreaterThan(15); // blue paper
    expect(red[0]! - red[2]!).toBeGreaterThan(15); // red paper
    const mid = paper(on, 1092);
    for (let k = 0; k < 3; k += 1) {
      expect(mid[k]!).toBeGreaterThanOrEqual(Math.min(blue[k]!, red[k]!) - 6);
      expect(mid[k]!).toBeLessThanOrEqual(Math.max(blue[k]!, red[k]!) + 6);
    }
    // The look off: one gold master along the bar — no fade, no seam.
    const g1 = paper(off, 1040);
    const g2 = paper(off, 1144);
    for (let k = 0; k < 3; k += 1) expect(Math.abs(g1[k]! - g2[k]!)).toBeLessThan(12);
  }, 60_000);

  // The #873 check, L1: a Fuse line too long for the floor is ONE line cut
  // with "…" — its ink stays on the bar's paper, nothing on its rim or the
  // border under it (at 750 px and at HD).
  it("sets a line too long for the floor on the bar alone — never a second line over its rim", async () => {
    const LONG = "Fuse (You may cast one or both halves of this card from your hand, and if you cast both halves this turn, you may copy the second one and choose new targets.)";
    const long = await bake(turnBurn({ rules: `${TURN}\n${LONG}`, back: BURN }), "turn-burn-long");
    const plain = await bake(turnBurn({ rules: TURN, back: BURN }), "turn-burn-no-fuse");
    const bar = ink(long, 230, 1975, 1356, 1424);
    expect(bar.n).toBeGreaterThan(3000);
    expect(bar.T).toBeGreaterThanOrEqual(1356);
    // The bar's bottom rim and the border under it: the empty bar's pixels.
    expect(sameRegion(long, plain, 160, 2040, 1424, 1500)).toBe(true);
    expect(sameRegion(long, plain, 160, 2040, 1330, 1352)).toBe(true);
  }, 60_000);

  it("preloads exactly the fade pieces it draws", () => {
    expect(frameAssetPathsFor(turnBurn()).filter((p) => p.includes("barfade"))).toEqual(["/frames/fuse/barfade/in/r.png", "/frames/fuse/barfade/out/u.png"]);
    expect(frameAssetPathsFor(turnBurn({ frameStyle: { partColor: false } })).filter((p) => p.includes("barfade"))).toEqual([]);
    // Plain split draws none, its text in both boxes as before.
    expect(frameAssetPathsFor(turnBurn({ template: "split" })).filter((p) => p.includes("barfade"))).toEqual([]);
  });
});
