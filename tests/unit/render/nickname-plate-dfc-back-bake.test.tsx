import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { backPreviewData } from "@/lib/cards/faces";
import { BORDERLESS_NICKNAME_CROWN_RIM, BORDERLESS_NICKNAME_RIM, NICKNAME_CROWN_CUT_PX } from "@/lib/cards/nickname";
import { renderCardImage } from "@/lib/render/card-image";
import { bucketKeysOf, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";
import type { CardBackFace } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 6.3b — a double-faced card's BACK prints its OWN nickname on the
// borderless back bodies (LMAR #3 "Man-Wolf", SLD #1612 "KING OF WOLVES"):
// 6.3a's plate on 6.3c's rows, under the card's ONE switch
// (`frame_style.nicknamePlate`), on REAL bakes of the back face (the bucket
// masters: FRAMES_BUILD_DIR, else .frames-build):
//   • a back with a nickname and no switch — and a back without one, the
//     front's nickname and the switch on — bakes BYTE FOR BYTE what it
//     baked before;
//   • with the switch on, the rim in the pill's colour on 6.3a's rows;
//   • outside the plate a plated back is the back without one, pixel for
//     pixel (the well / housing on the RIGHT untouched);
//   • a crowned back: the crowned master above the cut, the plain below —
//     the fronts' one tail on the cut row, mirrored on the transform back
//     (x 1352–1366, its well on the right), where the front has it on the
//     modal back (x 134–148).
// ---------------------------------------------------------------------------

const PAIRS = [
  ["m15borderlessdfcfront", "m15borderlessdfcback"],
  ["m15borderlessmdfcfront", "m15borderlessmdfcback"],
] as const;
type Pair = readonly [(typeof PAIRS)[number][0], (typeof PAIRS)[number][1]];
// (…and the borderless P/T plates the backs draw their 4/4 on.)
const KEYS = [...PAIRS.flat(), "dfcicon", "m15borderless/pt"].flatMap((t) => bucketKeysOf(t));
const available = haveBucketMasters(KEYS);

let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (available) served = serveBucketMasters(KEYS);
});
afterAll(() => served?.restore());

/** A flat mid-grey picture under the whole frame (the art slot). */
const GREY = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2100"><rect width="1500" height="2100" fill="rgb(150,150,150)"/></svg>')}`;

type Over = { front?: Partial<CardPreviewData>; back?: Partial<CardBackFace>; style?: Record<string, unknown> };

/** The back face a bake writes (backPreviewData), of a card on `pair`. */
function back([front, body]: Pair, over: Over = {}): CardPreviewData {
  const modal = front === "m15borderlessmdfcfront";
  const card = {
    title: "Tovolar, Dire Overlord",
    cost: "{1}{R}{G}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Human", "Werewolf"],
    rarity: "mythic",
    colorIdentity: ["red"],
    rulesText: "Whenever a Wolf or Werewolf you control deals combat damage to a player, draw a card.",
    flavorText: null,
    power: "3",
    toughness: "3",
    loyalty: null,
    defense: null,
    artistCredit: "Edna",
    artUrl: GREY,
    artPosition: {},
    frameStyle: { template: front, finish: "regular", ...(over.style ?? {}) },
    setIconUrl: null,
    setIconCode: null,
    faceContent: null,
    watermark: null,
    backFace: {
      title: "Tovolar, the Midnight Scourge",
      ...(modal ? { cost: "{2}{R}" } : {}),
      card_type: "creature",
      supertype: "",
      subtypes: ["Werewolf"],
      rules_text: "Whenever a Wolf or Werewolf you control deals combat damage to a player, draw a card.\n{X}{R}{G}: Target Wolf or Werewolf you control gets +X/+0.",
      power: "4",
      toughness: "4",
      artist_credit: "Edna",
      art_url: GREY,
      art_position: {},
      frame_style: { template: body },
      ...(over.back ?? {}),
    },
    ...(over.front ?? {}),
  } as unknown as CardPreviewData;
  return backPreviewData(card)!;
}

type Raw = { data: Buffer; w: number };
async function bakeRaw(data: CardPreviewData, preset: "hd" | "default" = "hd"): Promise<{ png: Buffer; raw: Raw }> {
  const res = await renderCardImage(data, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  const { data: raw, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { png, raw: { data: raw, w: info.width } };
}
const px = (r: Raw, x: number, y: number) => {
  const i = (y * r.w + x) * 3;
  return [r.data[i]!, r.data[i + 1]!, r.data[i + 2]!];
};
const near = (c: number[], want: readonly number[], tol: number) => c.every((v, i) => Math.abs(v - want[i]!) <= tol);

const PLATE_PATH = "M148 227 C177 251 192 240 212 297.5 L1288 297.5 C1308 240 1323 251 1352 227";

/** Every pixel outside the plate (its path ± the stroke) that differs by
 *  more than 2 levels between two bakes. */
async function differOutsidePlate(a: Raw, b: Raw, w: number, stroke: number): Promise<{ x: number; y: number; a: number[]; b: number[] }[]> {
  const h = (w * 2100) / 1500;
  const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1500 2100"><path d="${PLATE_PATH} Z" fill="white" stroke="white" stroke-width="${stroke}" stroke-linejoin="round"/></svg>`;
  const mask = (await sharp(Buffer.from(maskSvg)).greyscale().raw().toBuffer()) as Buffer;
  const out: { x: number; y: number; a: number[]; b: number[] }[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (mask[y * w + x]! > 0) continue;
      const p = px(a, x, y);
      const q = px(b, x, y);
      if (Math.max(Math.abs(p[0]! - q[0]!), Math.abs(p[1]! - q[1]!), Math.abs(p[2]! - q[2]!)) > 2) out.push({ x, y, a: p, b: q });
    }
  }
  return out;
}

const ON = { nicknamePlate: true };

describe.skipIf(!available)("the back face's own nickname on the borderless back bodies, baked (set FRAMES_BUILD_DIR if skipped)", () => {
  it.each(PAIRS)("%s → %s: no switch, or no back nickname, bakes the back byte for byte as before", async (...pair) => {
    const before = await bakeRaw(back(pair));
    // A back nickname with the switch absent or off.
    expect((await bakeRaw(back(pair, { back: { nickname: "KING OF WOLVES" } }))).png.equals(before.png)).toBe(true);
    expect((await bakeRaw(back(pair, { back: { nickname: "KING OF WOLVES" }, style: { nicknamePlate: false } }))).png.equals(before.png)).toBe(true);
    // The FRONT's nickname, the switch on, no back nickname: the back as before.
    expect((await bakeRaw(back(pair, { front: { nickname: "NOT A WOLF" }, style: ON }))).png.equals(before.png)).toBe(true);
  }, 90_000);

  it.each(PAIRS)("%s → %s: with the switch on, the back's plate — the rim in the pill's colour on 6.3a's rows, the wash under the pill", async (...pair) => {
    const { raw } = await bakeRaw(back(pair, { back: { nickname: "KING OF WOLVES" }, style: ON }));
    for (const x of [300, 750, 1200]) expect(near(px(raw, x, 297), BORDERLESS_NICKNAME_RIM.r, 12), `x ${x}`).toBe(true);
    expect(near(px(raw, 193, 260), BORDERLESS_NICKNAME_RIM.r, 24)).toBe(true);
    expect(near(px(raw, 1306, 260), BORDERLESS_NICKNAME_RIM.r, 24)).toBe(true);
    const wash = px(raw, 260, 288);
    expect(wash[0]).toBeGreaterThan(48);
    expect(wash[0]).toBeLessThan(72);
    expect(near(px(raw, 750, 330), [150, 150, 150], 3)).toBe(true);
  }, 60_000);

  it.each(
    PAIRS.flatMap((pair) => [
      [pair[0], pair[1], "hd", 1500, 18],
      [pair[0], pair[1], "default", 750, 20],
    ] as const),
  )("%s → %s: a plated back is the back without one everywhere but the plate (%s)", async (front, body, preset, w, stroke) => {
    const pair = [front, body] as Pair;
    // The nickname is the name, so the pill prints the same words either way.
    const without = await bakeRaw(back(pair, { style: ON }), preset);
    const withPlate = await bakeRaw(back(pair, { back: { nickname: "Tovolar, the Midnight Scourge" }, style: ON }), preset);
    expect(await differOutsidePlate(without.raw, withPlate.raw, w, stroke)).toEqual([]);
  }, 60_000);

  it.each(
    PAIRS.flatMap((pair) => [
      [pair[0], pair[1], "hd", 1500, 18],
      [pair[0], pair[1], "default", 750, 20],
    ] as const),
  )("%s → %s: a crowned back (SLD #1612) — the skirt cut where the plate hangs, the band and the feet its crowned master's (%s)", async (front, body, preset, w, stroke) => {
    const pair = [front, body] as Pair;
    const crowned: Over["back"] = { supertype: "Legendary", title: "KING OF WOLVES" };
    const style = { crown: true };
    const without = await bakeRaw(back(pair, { back: crowned, front: { supertype: "Legendary" }, style }), preset);
    const withPlate = await bakeRaw(
      back(pair, { back: { ...crowned, nickname: "KING OF WOLVES" }, front: { supertype: "Legendary" }, style: { ...style, ...ON } }),
      preset,
    );
    const scale = w / 1500;
    if (preset === "hd") {
      expect(near(px(withPlate.raw, 750, 297), BORDERLESS_NICKNAME_CROWN_RIM.r, 12)).toBe(true);
      expect(near(px(without.raw, 1200, 236), BORDERLESS_NICKNAME_CROWN_RIM.r, 30)).toBe(true);
      expect(px(withPlate.raw, 1200, 236)).toEqual([0, 0, 0]);
    }
    const differ = await differOutsidePlate(without.raw, withPlate.raw, w, stroke);
    // The fronts' one exception (nickname-plate-walkers-dfc-bake): the
    // anti-aliased tail of the crowned master's edge on the cut row, darker
    // at HD, mixed either way at 750 px — on the TRANSFORM back mirrored
    // with its well (x 1352–1366), on the MODAL back where the front has it
    // (x 134–148: its crowned master's left side is the front's, the housing
    // glyph aside). Measured on these bakes, not assumed.
    const [from, to] = body === "m15borderlessdfcback" ? [1352, 1366] : [134, 148];
    const tail = (d: { x: number; y: number; a: number[]; b: number[] }) =>
      Math.abs(d.y - NICKNAME_CROWN_CUT_PX * scale) <= 1 &&
      d.x >= Math.floor(from * scale) &&
      d.x <= Math.ceil(to * scale) &&
      (preset !== "hd" || d.b.every((v, i) => v <= d.a[i]!));
    expect(differ.filter((d) => !tail(d))).toEqual([]);
    expect(differ.length).toBeLessThanOrEqual(preset === "hd" ? 9 : 5);
  }, 60_000);
});
