import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { frameMasterKey } from "@/components/cards/frame-layer";
import { plateKeyFor } from "@/lib/cards/anatomy";
import { getFrameProfile, rulesInkHex } from "@/lib/cards/template-layout";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { serveStandInFrames, type StandInFrames } from "@/tests/stubs/stand-in-frames";

// ---------------------------------------------------------------------------
// The futureshifted frame's follow-ups on REAL bakes (TODO 4.15b / 4.15c),
// over flat stand-in masters (tests/stubs/stand-in-frames.ts: the text, the
// pips and the marks are the only ink), so they run everywhere:
//   • the textless body: the type line 546 px lower in its moved bar, no
//     rules box, the footer 33 px lower, the P/T where it was;
//   • the coloured land's pairs: the rules WHITE on the dark pairs, dark on
//     the light ones (rulesInkHex, both renderers);
//   • the lilac colourless frame: a colourless card's art under the WHOLE
//     frame, an artifact's on the artifact frame `a`, in its window only.
// ---------------------------------------------------------------------------

const TONE = 128;
const HD_W = 1500;
let ART = "";
beforeAll(async () => {
  // A saturated picture (a red no ink and no stand-in master is).
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 230, g: 20, b: 20 } } }).png().toBuffer();
  ART = `data:image/png;base64,${png.toString("base64")}`;
});

function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Exmn",
    cost: "{2}{W}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Edna"],
    rarity: "rare",
    colorIdentity: ["white"],
    rulesText: "Flying\nWhen this enters, draw a card.",
    flavorText: null,
    power: "3",
    toughness: "3",
    loyalty: null,
    defense: null,
    artistCredit: "Edna Edna",
    artUrl: ART || null,
    artPosition: {},
    frameStyle: { template: "futuretextless", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Raw = { data: Buffer; w: number; h: number };
async function bake(data: CardPreviewData, preset: RenderPreset = "hd"): Promise<Raw> {
  const res = await renderCardImage(data, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const { data: raw, info } = await sharp(Buffer.from(await res.arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: raw, w: info.width, h: info.height };
}
const sum = (c: number[]) => c[0] + c[1] + c[2];
const isDark = (c: number[]) => sum(c) < 150;
const isLight = (c: number[]) => sum(c) > 600;
type Box = { x0: number; x1: number; y0: number; y1: number };
function inkBox(r: Raw, [x0, y0, x1, y1]: readonly number[], pred: (c: number[]) => boolean): Box | null {
  const k = r.w / HD_W;
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (let y = Math.ceil(y0 * k); y < Math.floor(y1 * k); y += 1) {
    for (let x = Math.ceil(x0 * k); x < Math.floor(x1 * k); x += 1) {
      const i = (y * r.w + x) * 3;
      if (!pred([r.data[i], r.data[i + 1], r.data[i + 2]])) continue;
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y);
      b.y1 = Math.max(b.y1, y);
    }
  }
  return Number.isFinite(b.x0) ? { x0: b.x0 / k, x1: (b.x1 + 1) / k, y0: b.y0 / k, y1: (b.y1 + 1) / k } : null;
}

describe("the futureshifted textless body (TODO 4.15c)", () => {
  let frames: StandInFrames;
  beforeAll(async () => {
    frames = await serveStandInFrames([
      { template: "futuretextless", keys: ["w"], tone: TONE },
      { template: "future", keys: ["w"], tone: TONE },
    ]);
  });
  afterAll(() => frames.restore());

  it("sets the type line 546 px lower (and 4 in its bar), prints no rules, the footer 33 px lower, the P/T where the regular frame's is", async () => {
    // The stand-in master is opaque: the art never shows, the ink is all the
    // text. The white frame's ink is dark.
    const regular = await bake(card({ frameStyle: { template: "future", finish: "regular" } }));
    const textless = await bake(card());
    const typeRegular = inkBox(regular, [150, 1196, 1000, 1290], isDark)!;
    const typeTextless = inkBox(textless, [150, 1742, 1000, 1836], isDark)!;
    expect(Math.abs(typeTextless.y1 - typeRegular.y1 - 550), `type ${JSON.stringify([typeRegular, typeTextless])}`).toBeLessThanOrEqual(2);
    // The regular frame's rules print; the textless body's box rows are bare.
    expect(inkBox(regular, [160, 1330, 1340, 1700], isDark)).not.toBeNull();
    expect(inkBox(textless, [160, 1330, 1340, 1700], isDark)).toBeNull();
    // The footer: the artist's line 33 px lower, ending where it ended.
    const footRegular = inkBox(regular, [600, 1895, 1125, 1950], isDark)!;
    const footTextless = inkBox(textless, [600, 1928, 1125, 1983], isDark)!;
    expect(Math.abs(footTextless.y1 - footRegular.y1 - 33)).toBeLessThanOrEqual(2);
    expect(Math.abs(footTextless.x1 - footRegular.x1)).toBeLessThanOrEqual(2);
    // The P/T: where it was.
    const ptRegular = inkBox(regular, [1150, 1880, 1385, 1995], isDark)!;
    const ptTextless = inkBox(textless, [1150, 1880, 1385, 1995], isDark)!;
    expect(ptTextless).toEqual(ptRegular);
  }, 120_000);

  it("is textless with its type line, an artifact plate under a colourless artifact", () => {
    const profile = getFrameProfile("futuretextless");
    expect([profile.textless, profile.textlessTypeLine]).toEqual([true, true]);
    const artifact = { cardType: "artifact" as const, supertype: null };
    expect(frameMasterKey(profile, ["colorless"], artifact)).toBe("c");
    expect(plateKeyFor("c", null, profile, artifact)).toBe("a");
  });
});

describe("the futureshifted land's pairs (TODO 4.15b): the rules ink follows the box", () => {
  it("prints white on the dark pairs and dark on the light ones — and every other profile's single colour", () => {
    const land = getFrameProfile("futureland");
    const light = rulesInkHex(land.rules, "ub");
    const dark = rulesInkHex(land.rules, "wu");
    expect(light).not.toBe(dark);
    expect(dark).toBe(land.rules.colorHex);
    for (const key of ["c", "m", "w", "u", "b", "r", "g", "gw", "rw"]) expect(rulesInkHex(land.rules, key), key).toBe(dark);
    for (const key of ["wb", "ub", "ur", "br", "bg", "rg", "gu"]) expect(rulesInkHex(land.rules, key), key).toBe(light);
    // A profile without the field: its one colour on every master.
    const m15 = getFrameProfile("m15");
    for (const key of ["w", "c", "wu", "a"]) expect(rulesInkHex(m15.rules, key), key).toBe(m15.rules.colorHex);
  });

  let frames: StandInFrames;
  beforeAll(async () => {
    frames = await serveStandInFrames([{ template: "futureland", keys: ["ub", "wu"], tone: TONE }]);
  });
  afterAll(() => frames.restore());

  it("bakes the pair's rules in that ink (both renderers read rulesInkHex)", async () => {
    const land = (colorIdentity: string[]) =>
      card({
        cost: null,
        cardType: "land",
        subtypes: [],
        power: null,
        toughness: null,
        colorIdentity,
        rulesText: "Tap: Add one mana of either colour to your mana pool.",
        frameStyle: { template: "futureland", finish: "regular", twoColor: true },
      } as Partial<CardPreviewData>);
    const ub = await bake(land(["blue", "black"]));
    const wu = await bake(land(["white", "blue"]));
    const box = [160, 1330, 1340, 1860];
    expect(inkBox(ub, box, isLight), "ub").not.toBeNull();
    expect(inkBox(ub, box, isDark), "ub").toBeNull();
    expect(inkBox(wu, box, isDark), "wu").not.toBeNull();
    expect(inkBox(wu, box, isLight), "wu").toBeNull();
  }, 120_000);
});

describe("the lilac colourless frame (TODO 4.15b)", () => {
  it("a colourless card paints `c` and its art runs under the whole frame; a colourless artifact paints `a`, its art in the window alone", () => {
    const profile = getFrameProfile("future");
    expect(frameMasterKey(profile, ["colorless"], { cardType: "instant", supertype: null })).toBe("c");
    expect(frameMasterKey(profile, ["colorless"], { cardType: "artifact", supertype: null })).toBe("a");
    expect(frameMasterKey(profile, ["colorless"], { cardType: "creature", supertype: "Artifact" })).toBe("a");
    expect(plateKeyFor("c", null, profile, { cardType: "artifact", supertype: null })).toBe("a");
    expect(plateKeyFor("c", null, profile, { cardType: "creature", supertype: null })).toBe("c");
    // …and the art under the whole frame, as one picture, on `c` alone.
    expect(profile.underFrameArt?.colors).toEqual(["c"]);
    expect(profile.underFrameArt?.artSlot).toEqual(profile.underFrameArt?.rect);
  });
});
