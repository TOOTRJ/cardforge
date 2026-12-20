import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { BORDERLESS_NICKNAME_CROWN_RIM, BORDERLESS_NICKNAME_RIM, NICKNAME_CROWN_CUT_PX, NICKNAME_LINE_BOX, WALKER_NICKNAME_PILL } from "@/lib/cards/nickname";
import { renderCardImage } from "@/lib/render/card-image";
import { bucketKeysOf, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 6.3c — the borderless nickname plate on the WALKERS and the
// double-faced FRONTS, on REAL bakes (the bucket masters: FRAMES_BUILD_DIR,
// else .frames-build; CI fetches them):
//   • a stored card with a nickname and no switch bakes BYTE FOR BYTE what
//     the same card without the nickname bakes, on all four frames;
//   • with the switch on, the plate's rim sits in the pill's colour — on a
//     walker 26 px higher (the bottom rim on row 271.5), on a front on 6.3a's
//     rows (297.5);
//   • a walker's name line (risen 24, not the plate's 26 — owner
//     2026-12-19) clears the pill's keyline (rows 208–211): its first ink
//     row is 212 or below at HD, 106 or below at 750 px;
//   • outside the plate a plated card is the card without one, pixel for
//     pixel — so the walker's rows and the front's rules box, the art, the
//     icon well and a crowned front's band and feet are untouched (a crowned
//     front's one exception: the icon well's anti-aliased tail on the cut
//     row, x 134–148, darker at HD, mixed either way at 750 px —
//     tests/unit/cards/nickname-borderless).
// ---------------------------------------------------------------------------

const TEMPLATES = ["m15borderlesspw", "m15borderlesspwtall", "m15borderlessdfcfront", "m15borderlessmdfcfront"] as const;
type Template = (typeof TEMPLATES)[number];
const KEYS = [...TEMPLATES, "m15borderlessdfcback", "m15borderlessmdfcback", "m15borderlesspwholostamp", "dfcicon"].flatMap((t) => bucketKeysOf(t));
const available = haveBucketMasters(KEYS);

let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (available) served = serveBucketMasters(KEYS);
});
afterAll(() => served?.restore());

/** A flat mid-grey picture under the whole frame (the art slot). */
const GREY = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="2100"><rect width="1500" height="2100" fill="rgb(150,150,150)"/></svg>')}`;

const isWalker = (template: Template) => template === "m15borderlesspw" || template === "m15borderlesspwtall";

function card(template: Template, over: Partial<CardPreviewData> = {}): CardPreviewData {
  const shape: Partial<CardPreviewData> = isWalker(template)
    ? {
        title: "Chandra, Flamecaller",
        cost: "{4}{R}{R}",
        cardType: "planeswalker",
        supertype: "Legendary",
        subtypes: ["Chandra"],
        rulesText: "+1: Create two 3/1 red Elemental creature tokens with haste.\n0: Discard all the cards in your hand, then draw that many cards plus one.\n−X: Chandra deals X damage to each creature.",
        loyalty: "4",
      }
    : {
        title: "Tovolar, Dire Overlord",
        cost: "{1}{R}{G}",
        cardType: "creature",
        supertype: null,
        subtypes: ["Human", "Werewolf"],
        rulesText: "Whenever a Wolf or Werewolf you control deals combat damage to a player, draw a card.\nAt the beginning of your upkeep, if you control three or more Wolves and/or Werewolves, it becomes night.",
        power: "3",
        toughness: "3",
      };
  return {
    title: "",
    cost: null,
    cardType: "creature",
    supertype: null,
    subtypes: [],
    rarity: "common",
    colorIdentity: ["red"],
    rulesText: "",
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: "Edna",
    artUrl: GREY,
    artPosition: {},
    frameStyle: { template, finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...shape,
    ...over,
  } as unknown as CardPreviewData;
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

/** Every pixel outside the plate (its path ± the stroke, risen with the
 *  walker's pill) that differs by more than 2 levels between two bakes. */
async function differOutsidePlate(a: Raw, b: Raw, w: number, rise: number, stroke: number): Promise<{ x: number; y: number; a: number[]; b: number[] }[]> {
  const h = (w * 2100) / 1500;
  const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1500 2100"><path d="${PLATE_PATH} Z" transform="translate(0 ${-rise})" fill="white" stroke="white" stroke-width="${stroke}" stroke-linejoin="round"/></svg>`;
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

describe.skipIf(!available)("the nickname plate on the borderless walkers and double-faced fronts, baked (set FRAMES_BUILD_DIR if skipped)", () => {
  it.each(TEMPLATES)("%s: a stored card with a nickname and no switch bakes byte for byte as the card without one", async (template) => {
    const before = await bakeRaw(card(template));
    const stored = await bakeRaw(card(template, { nickname: "NOT A WOLF" }));
    expect(stored.png.equals(before.png)).toBe(true);
    const off = await bakeRaw(card(template, { nickname: "NOT A WOLF", frameStyle: { template, finish: "regular", nicknamePlate: false } }));
    expect(off.png.equals(before.png)).toBe(true);
  }, 60_000);

  it.each(TEMPLATES)("%s: with the switch on, the rim in the pill's colour on its own rows, the wash under the pill", async (template) => {
    const rise = isWalker(template) ? WALKER_NICKNAME_PILL.rise : 0;
    const { raw } = await bakeRaw(card(template, { nickname: "NOT A WOLF", frameStyle: { template, finish: "regular", nicknamePlate: true } }));
    // The bottom rim (row 297.5 on 6.3a's rows), the side rim through
    // (193.5, 260) — both risen with a walker's pill.
    for (const x of [300, 750, 1200]) expect(near(px(raw, x, 297 - rise), BORDERLESS_NICKNAME_RIM.r, 12), `x ${x}`).toBe(true);
    expect(near(px(raw, 193, 260 - rise), BORDERLESS_NICKNAME_RIM.r, 24)).toBe(true);
    expect(near(px(raw, 1306, 260 - rise), BORDERLESS_NICKNAME_RIM.r, 24)).toBe(true);
    // The wash over the grey art: 150 → 150 × 0.33 + 16 × 0.67 ≈ 60.
    const wash = px(raw, 260, 288 - rise);
    expect(wash[0]).toBeGreaterThan(48);
    expect(wash[0]).toBeLessThan(72);
    // Under the plate the art is untouched.
    expect(near(px(raw, 750, 330 - rise), [150, 150, 150], 3)).toBe(true);
  }, 60_000);

  it.each(
    TEMPLATES.flatMap((template) => [
      [template, "hd", 1500, 18],
      [template, "default", 750, 20],
    ] as const),
  )("%s: a plated card is the card without one everywhere but the plate — the rows, the rules box and the art untouched (%s)", async (template, preset, w, stroke) => {
    // The nickname is the name, so the pill prints the same words either way.
    const title = isWalker(template) ? "Chandra, Flamecaller" : "Tovolar, Dire Overlord";
    const without = await bakeRaw(card(template), preset);
    const withPlate = await bakeRaw(card(template, { nickname: title, frameStyle: { template, finish: "regular", nicknamePlate: true } }), preset);
    const rise = isWalker(template) ? WALKER_NICKNAME_PILL.rise : 0;
    expect(await differOutsidePlate(without.raw, withPlate.raw, w, rise, stroke)).toEqual([]);
  }, 60_000);

  // The first row the name line inks: where the plated card with the name
  // differs from the same card whose name is a lone "." (its ink on the
  // baseline, far below), over the line's own columns.
  async function firstInkRow(template: Template, title: string, preset: "hd" | "default", w: number): Promise<number> {
    const style = { template, finish: "regular", nicknamePlate: true } as const;
    const named = await bakeRaw(card(template, { title, nickname: "MEIKO, Explosive Entertainer", frameStyle: style }), preset);
    const dot = await bakeRaw(card(template, { title: ".", nickname: "MEIKO, Explosive Entertainer", frameStyle: style }), preset);
    const scale = w / 1500;
    const [x0, x1] = [Math.floor(NICKNAME_LINE_BOX.x * scale), Math.ceil((NICKNAME_LINE_BOX.x + NICKNAME_LINE_BOX.w) * scale)];
    for (let y = Math.floor(170 * scale); y < Math.ceil(300 * scale); y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const p = px(named.raw, x, y);
        const q = px(dot.raw, x, y);
        if (Math.max(Math.abs(p[0]! - q[0]!), Math.abs(p[1]! - q[1]!), Math.abs(p[2]! - q[2]!)) > 2) return y;
      }
    }
    return Number.POSITIVE_INFINITY;
  }

  it.each(
    (["m15borderlesspw", "m15borderlesspwtall"] as const).flatMap((template) => [
      [template, "hd", 1500, 212],
      [template, "default", 750, 106],
    ] as const),
  )("%s: the name line clears the walker pill's keyline — its first ink row at or below the keyline's last + 1 (%s)", async (template, preset, w, clear) => {
    // The line rises 24, the plate 26: two px under print's line, so the
    // tallest letters stop on the wash as they do on the spells (first ink
    // 237, under their keyline 233–236).
    expect(WALKER_NICKNAME_PILL.lineRise).toBe(24);
    for (const title of ["Chandra, Flamecaller", "Kenrith, the Returned King"]) {
      const row = await firstInkRow(template, title, preset, w);
      expect(row, title).toBeGreaterThanOrEqual(clear);
      expect(row, title).toBeLessThan(Number.POSITIVE_INFINITY);
    }
  }, 120_000);

  it.each(
    (["m15borderlessdfcfront", "m15borderlessmdfcfront"] as const).flatMap((template) => [
      [template, "hd", 1500, 18],
      [template, "default", 750, 20],
    ] as const),
  )("%s: a crowned front — the skirt cut where the plate hangs, the band and the feet its crowned master's (%s)", async (template, preset, w, stroke) => {
    const crowned = { supertype: "Legendary", title: "NOT A WOLF" } as Partial<CardPreviewData>;
    const without = await bakeRaw(card(template, { ...crowned, frameStyle: { template, finish: "regular", crown: true } }), preset);
    const withPlate = await bakeRaw(card(template, { ...crowned, nickname: "NOT A WOLF", frameStyle: { template, finish: "regular", crown: true, nicknamePlate: true } }), preset);
    const scale = w / 1500;
    // The plate's rim in the crown's tone, the crowned skirt gone under it.
    if (preset === "hd") {
      expect(near(px(withPlate.raw, 750, 297), BORDERLESS_NICKNAME_CROWN_RIM.r, 12)).toBe(true);
      expect(near(px(without.raw, 300, 236), BORDERLESS_NICKNAME_CROWN_RIM.r, 30)).toBe(true);
      expect(px(withPlate.raw, 300, 236)).toEqual([0, 0, 0]);
    }
    const differ = await differOutsidePlate(without.raw, withPlate.raw, w, 0, stroke);
    // …but for the icon well's anti-aliased tail on the cut row, drawn a
    // touch darker at HD (once per half of the cut: never lighter); at
    // 750 px that row is half a pixel, so its few pixels there
    // only mix differently.
    const tail = (d: { x: number; y: number; a: number[]; b: number[] }) =>
      Math.abs(d.y - NICKNAME_CROWN_CUT_PX * scale) <= 1 &&
      d.x >= Math.floor(134 * scale) &&
      d.x <= Math.ceil(148 * scale) &&
      (preset !== "hd" || d.b.every((v, i) => v <= d.a[i]!));
    expect(differ.filter((d) => !tail(d))).toEqual([]);
    expect(differ.length).toBeLessThanOrEqual(preset === "hd" ? 9 : 5);
  }, 60_000);
});
