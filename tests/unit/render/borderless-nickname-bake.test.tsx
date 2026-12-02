import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { BORDERLESS_NICKNAME_CROWN_RIM, BORDERLESS_NICKNAME_RIM } from "@/lib/cards/nickname";
import { renderCardImage } from "@/lib/render/card-image";
import { bucketKeysOf, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 6.3a — the borderless nickname plate on REAL bakes (the bucket
// masters: FRAMES_BUILD_DIR, else .frames-build; CI fetches them):
//   • a stored borderless card with a nickname and no switch bakes BYTE FOR
//     BYTE what it baked before 6.3a — the same card without the nickname;
//   • with the switch on, the plate's rim sits on 6.3's centre line in the
//     pill's colour (the bottom rim on row 297.5, the side through
//     (193.5, 260)), the wash below the pill's keyline;
//   • a crowned card is cut under the plate: the crowned master's skirt
//     (rows 236–257 at x 200–400) is gone where the plate hangs, the crown's
//     band above row 236 and its feet beside the plate stay.
// ---------------------------------------------------------------------------

const KEYS = [...bucketKeysOf("m15borderless"), ...bucketKeysOf("m15borderlessholostamp")];
const available = haveBucketMasters(KEYS);

let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (available) served = serveBucketMasters(KEYS);
});
afterAll(() => served?.restore());

/** A flat mid-grey picture under the whole frame (the art slot). */
const GREY = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1937"><rect width="1500" height="1937" fill="rgb(150,150,150)"/></svg>')}`;

function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Lightning Bolt",
    cost: "{R}",
    cardType: "instant",
    supertype: null,
    subtypes: [],
    rarity: "common",
    colorIdentity: ["red"],
    rulesText: "Lightning Bolt deals 3 damage to any target.",
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artistCredit: "Edna",
    artUrl: GREY,
    artPosition: {},
    frameStyle: { template: "m15borderless", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Raw = { data: Buffer; w: number };
async function bakeRaw(data: CardPreviewData): Promise<{ png: Buffer; raw: Raw }> {
  const res = await renderCardImage(data, "hd", { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  const { data: raw, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { png, raw: { data: raw, w: info.width } };
}
const px = (r: Raw, x: number, y: number) => {
  const i = (y * r.w + x) * 3;
  return [r.data[i]!, r.data[i + 1]!, r.data[i + 2]!];
};
const near = (c: number[], want: readonly number[], tol: number) => c.every((v, i) => Math.abs(v - want[i]!) <= tol);

describe.skipIf(!available)("the borderless nickname plate, baked (set FRAMES_BUILD_DIR if skipped)", () => {
  it("a stored card with a nickname and no switch bakes byte for byte as the card without one", async () => {
    const before = await bakeRaw(card());
    const stored = await bakeRaw(card({ nickname: "Hadoken" }));
    expect(stored.png.equals(before.png)).toBe(true);
    const off = await bakeRaw(card({ nickname: "Hadoken", frameStyle: { template: "m15borderless", finish: "regular", nicknamePlate: false } }));
    expect(off.png.equals(before.png)).toBe(true);
  }, 60_000);

  it("with the switch on: the rim on 6.3's centre line in the pill's colour, the wash under the pill", async () => {
    const { raw } = await bakeRaw(card({ nickname: "Hadoken", frameStyle: { template: "m15borderless", finish: "regular", nicknamePlate: true } }));
    // The bottom rim (rows 293–302) under the name line, and the side rim.
    for (const x of [300, 750, 1200]) expect(near(px(raw, x, 297), BORDERLESS_NICKNAME_RIM.r, 12), `x ${x}`).toBe(true);
    expect(near(px(raw, 193, 260), BORDERLESS_NICKNAME_RIM.r, 24)).toBe(true);
    expect(near(px(raw, 1306, 260), BORDERLESS_NICKNAME_RIM.r, 24)).toBe(true);
    // The wash over the grey art: 150 → 150 × 0.33 + 16 × 0.67 ≈ 60.
    const wash = px(raw, 260, 288);
    expect(wash[0]).toBeGreaterThan(48);
    expect(wash[0]).toBeLessThan(72);
    // Outside the plate the art is untouched.
    expect(near(px(raw, 120, 280), [150, 150, 150], 3)).toBe(true);
  }, 60_000);

  it("a crowned card: the skirt cut where the plate hangs, the band and the feet kept", async () => {
    const crowned = { cardType: "creature", supertype: "Legendary", power: "3", toughness: "2" } as Partial<CardPreviewData>;
    const plain = await bakeRaw(card({ ...crowned, frameStyle: { template: "m15borderless", finish: "regular", crown: true } }));
    const plate = await bakeRaw(card({ ...crowned, nickname: "Eivor", frameStyle: { template: "m15borderless", finish: "regular", crown: true, nicknamePlate: true } }));
    // The crowned master's skirt under the pill at x 300: crown colour
    // without the plate (row 236), the cut's keyline and the plate's wash
    // with it.
    expect(near(px(plain.raw, 300, 236), BORDERLESS_NICKNAME_CROWN_RIM.r, 30)).toBe(true);
    expect(px(plate.raw, 300, 236)).toEqual([0, 0, 0]);
    const cut = px(plate.raw, 300, 242);
    expect(cut[0]).toBeLessThan(80);
    expect(Math.abs(cut[0]! - cut[2]!)).toBeLessThan(10);
    // The crown's band above the cut is the master's either way.
    expect(px(plate.raw, 600, 226)).toEqual(px(plain.raw, 600, 226));
    // The foot left of the plate stays the crown's colour.
    expect(near(px(plate.raw, 120, 244), BORDERLESS_NICKNAME_CROWN_RIM.r, 30)).toBe(true);
    // The plate's rim in the crown's tone.
    expect(near(px(plate.raw, 750, 297), BORDERLESS_NICKNAME_CROWN_RIM.r, 12)).toBe(true);
  }, 60_000);
});
