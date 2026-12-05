import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import type { ColorIdentity } from "@/types/card";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { costArcPlacements } from "@/lib/cards/future-frame";
import { renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { haveBucketMasters, bucketKeysOf, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";
import { serveStandInFrames, type StandInFrames } from "@/tests/stubs/stand-in-frames";

// ---------------------------------------------------------------------------
// The futureshifted frame on REAL bakes (TODO 4.15): every text measure
// against the 2007 prints (18 FUT prints, lib/cards/typography.ts FUTURE_*):
//   • the name from 268 px on the 195 px baseline, the type line from 188 px
//     on 1258 px, the P/T CENTRED on 1261 px, the artist RIGHT-aligned
//     ending at 1109 px with the brush riding before it;
//   • the cost on its sockets down the art's arc — never in the title bar —
//     a ringed pip each; more than six spread along the arc and shrunk;
//   • the type icon in the disc at the top left: the card type's glyph,
//     dark on the white frame, light on the blue one.
// The first block bakes on a flat stand-in master (tests/stubs/stand-in-
// frames.ts: text, pips and marks are the only ink), so it runs everywhere;
// the last bakes the REAL bucket masters (FRAMES_BUILD_DIR, else
// .frames-build; CI fetches them).
// ---------------------------------------------------------------------------

const TONE = 128;
const HD_W = 1500;
/** A flat mid-grey picture (sum 480: neither the dark nor the light ink):
 *  the art shows through the title bar's lower half, the type bar and the
 *  box's top on this frame, so a test reads the text over it. */
let ART = "";
beforeAll(async () => {
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 160, g: 160, b: 160 } } }).png().toBuffer();
  ART = `data:image/png;base64,${png.toString("base64")}`;
});
const future = getFrameProfile("future");

function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Exmn",
    cost: "{2}{W}{W}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Edna"],
    rarity: "rare",
    colorIdentity: ["white"],
    rulesText: "Flying",
    flavorText: null,
    power: "3",
    toughness: "3",
    loyalty: null,
    defense: null,
    artistCredit: "Edna Edna",
    artUrl: ART || null,
    artPosition: {},
    frameStyle: { template: "future", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Raw = { data: Buffer; w: number; h: number };
async function bake(data: CardPreviewData, preset: RenderPreset): Promise<Raw> {
  const res = await renderCardImage(data, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const { data: raw, info } = await sharp(Buffer.from(await res.arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: raw, w: info.width, h: info.height };
}
const px = (r: Raw, x: number, y: number) => {
  const i = (y * r.w + x) * 3;
  return [r.data[i], r.data[i + 1], r.data[i + 2]];
};
const sum = (c: number[]) => c[0] + c[1] + c[2];
const isDark = (c: number[]) => sum(c) < 150;
const isLight = (c: number[]) => sum(c) > 600;
type Box = { x0: number; x1: number; y0: number; y1: number };
function inkBox(r: Raw, [x0, y0, x1, y1]: readonly number[], pred: (c: number[]) => boolean): Box | null {
  const k = r.w / HD_W;
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (let y = Math.ceil(y0 * k); y < Math.floor(y1 * k); y += 1) {
    for (let x = Math.ceil(x0 * k); x < Math.floor(x1 * k); x += 1) {
      if (!pred(px(r, x, y))) continue;
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y);
      b.y1 = Math.max(b.y1, y);
    }
  }
  return Number.isFinite(b.x0) ? { x0: b.x0 / k, x1: (b.x1 + 1) / k, y0: b.y0 / k, y1: (b.y1 + 1) / k } : null;
}
function diffBox(a: Raw, b: Raw, [x0, y0, x1, y1]: readonly number[], minDelta = 24): Box | null {
  const k = a.w / HD_W;
  const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (let y = Math.ceil(y0 * k); y < Math.floor(y1 * k); y += 1) {
    for (let x = Math.ceil(x0 * k); x < Math.floor(x1 * k); x += 1) {
      const [p, q] = [px(a, x, y), px(b, x, y)];
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < minDelta) continue;
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
    }
  }
  return Number.isFinite(box.x0) ? { x0: box.x0 / k, x1: (box.x1 + 1) / k, y0: box.y0 / k, y1: (box.y1 + 1) / k } : null;
}
// The bands each piece is alone in, HD px [x0, y0, x1, y1].
const NAME = [250, 110, 1000, 230];
const TYPE = [150, 1196, 1000, 1290];
const PT = [1150, 1880, 1385, 1995];
const FOOTER = [600, 1895, 1125, 1950];
const ICON = [95, 100, 175, 180];
const COST_COLUMN = [80, 270, 360, 1170];

describe("the futureshifted frame — text on the prints' places, in the prints' ink", () => {
  let frames: StandInFrames;
  beforeAll(async () => {
    frames = await serveStandInFrames([
      { template: "future", keys: ["w", "u", "c"], tone: TONE },
      { template: "futureland", keys: ["c"], tone: TONE },
    ]);
  });
  afterAll(() => frames.restore());

  for (const preset of ["hd", "default"] as const) {
    const tol = preset === "hd" ? 2 : 4;
    it(`${preset}: name on 195 px from 268, type line on 1258 px from 188 ("Exmn" / "Creature — Edna")`, async () => {
      const r = await bake(card({ cost: null }), preset);
      const name = inkBox(r, NAME, isDark)!;
      const type = inkBox(r, TYPE, isDark)!;
      expect(Math.abs(name.y1 - 195), `name ${JSON.stringify(name)}`).toBeLessThanOrEqual(tol + 1);
      expect(Math.abs(type.y1 - 1258), `type ${JSON.stringify(type)}`).toBeLessThanOrEqual(tol + 1);
      // A capital E's stem a bearing right of its pen; a C's bowl about as far.
      expect(Math.abs(name.x0 - 271), `name ${JSON.stringify(name)}`).toBeLessThanOrEqual(tol + 2);
      expect(Math.abs(type.x0 - 191), `type ${JSON.stringify(type)}`).toBeLessThanOrEqual(tol + 2);
      // Capitals 0.70 em: 53 px at 76 (the prints' 53–54).
      expect(Math.abs(name.y1 - name.y0 - 53), `name ${JSON.stringify(name)}`).toBeLessThanOrEqual(tol + 1);
    }, 60_000);

    it(`${preset}: the artist ends at 1109 px with the brush before it; the P/T centred on 1261 px`, async () => {
      const r = await bake(card(), preset);
      const footer = inkBox(r, FOOTER, isDark)!;
      expect(Math.abs(footer.x1 - 1109), `footer ${JSON.stringify(footer)}`).toBeLessThanOrEqual(tol + 2);
      const short = inkBox(await bake(card({ artistCredit: "Ed" }), preset), FOOTER, isDark)!;
      // Right-aligned: a shorter name ends where the longer one does, and its
      // brush starts further right (the brush rides the line).
      expect(Math.abs(short.x1 - footer.x1)).toBeLessThanOrEqual(tol);
      expect(short.x0).toBeGreaterThan(footer.x0 + 60);
      const pt = inkBox(r, PT, isDark)!;
      expect(Math.abs((pt.x0 + pt.x1) / 2 - 1261), `pt ${JSON.stringify(pt)}`).toBeLessThanOrEqual(tol + 2);
    }, 60_000);

    it(`${preset}: the cost on its sockets down the arc, never in the title bar`, async () => {
      const none = await bake(card({ cost: null }), preset);
      const three = await bake(card({ cost: "{2}{W}{W}" }), preset);
      // Nothing in the title bar moved.
      expect(diffBox(none, three, NAME)).toBeNull();
      const places = costArcPlacements(future.costArc!, 3);
      for (const place of places) {
        const cx = (place.xPct / 100) * HD_W;
        const cy = (place.yPct / 100) * 2100;
        const half = (place.discPct * HD_W) / 2;
        const box = diffBox(none, three, [cx - half - 6, cy - half - 6, cx + half + 6, cy + half + 6])!;
        expect(Math.abs((box.x0 + box.x1) / 2 - cx), JSON.stringify(box)).toBeLessThanOrEqual(tol + 1);
        expect(Math.abs((box.y0 + box.y1) / 2 - cy), JSON.stringify(box)).toBeLessThanOrEqual(tol + 1);
        expect(Math.abs(box.x1 - box.x0 - half * 2), JSON.stringify(box)).toBeLessThanOrEqual(tol + 2);
      }
      // Eight symbols stay in the column, shrunk.
      const eight = await bake(card({ cost: "{X}{X}{2}{G}{U}{U}{B/G}{W}" }), preset);
      const column = diffBox(none, eight, [0, 0, 1500, 2100])!;
      expect(column.x0).toBeGreaterThanOrEqual(COST_COLUMN[0]);
      expect(column.x1).toBeLessThanOrEqual(COST_COLUMN[2]);
      expect(column.y1).toBeLessThanOrEqual(COST_COLUMN[3]);
    }, 120_000);

    it(`${preset}: the type icon is the card type's glyph — dark on the white frame, light on the blue`, async () => {
      // A token has no icon: what a creature adds there is its glyph.
      const glyphOf = async (over: Partial<CardPreviewData>) => {
        const without = await bake(card({ cost: null, cardType: "token", power: null, toughness: null, ...over }), preset);
        const withIcon = await bake(card({ cost: null, ...over }), preset);
        const box = diffBox(without, withIcon, ICON)!;
        let dark = 0;
        let light = 0;
        const k = withIcon.w / HD_W;
        for (let y = Math.ceil(box.y0 * k); y < Math.floor(box.y1 * k); y += 1) {
          for (let x = Math.ceil(box.x0 * k); x < Math.floor(box.x1 * k); x += 1) {
            const [p, q] = [px(without, x, y), px(withIcon, x, y)];
            if (Math.abs(sum(p) - sum(q)) < 60) continue;
            if (isDark(q)) dark += 1;
            if (isLight(q)) light += 1;
          }
        }
        return { box, dark, light, bake: withIcon };
      };
      const white = await glyphOf({});
      expect(white.dark).toBeGreaterThan(white.light);
      const blue = await glyphOf({ colorIdentity: ["blue"] });
      expect(blue.light).toBeGreaterThan(blue.dark);
      // …centred in the disc (95–175 × 100–180 px).
      expect(Math.abs((white.box.x0 + white.box.x1) / 2 - 135), JSON.stringify(white.box)).toBeLessThanOrEqual(tol + 3);
      expect(Math.abs((white.box.y0 + white.box.y1) / 2 - 140), JSON.stringify(white.box)).toBeLessThanOrEqual(tol + 3);
      // Another type, another glyph; two card types the multitype diamond.
      const instant = await bake(card({ cost: null, cardType: "instant", power: null, toughness: null }), preset);
      const both = await bake(card({ cost: null, supertype: "Artifact" }), preset);
      expect(diffBox(white.bake, instant, ICON)).not.toBeNull();
      expect(diffBox(white.bake, both, ICON)).not.toBeNull();
      expect(diffBox(instant, both, ICON)).not.toBeNull();
    }, 120_000);
  }
});

describe("the futureshifted frame on its real masters", () => {
  const keys = [...bucketKeysOf("future"), ...bucketKeysOf("futureland")];
  const have = keys.length > 0 && haveBucketMasters(keys);
  let served: ServedBucketMasters;
  beforeAll(() => {
    if (have) served = serveBucketMasters(keys);
  });
  afterAll(() => served?.restore());

  it.skipIf(!have)("bakes every colour of both templates", async () => {
    for (const key of ["w", "u", "b", "r", "g", "c", "m"] as const) {
      const identity: ColorIdentity[] = ({ w: ["white"], u: ["blue"], b: ["black"], r: ["red"], g: ["green"], c: ["colorless"], m: ["white", "blue", "black"] } as Record<string, ColorIdentity[]>)[key];
      const r = await bake(card({ colorIdentity: identity, cost: key === "c" ? "{4}" : "{2}{W}" }), "hd");
      expect(r.w).toBe(1500);
    }
    const land = await bake(card({ cost: null, cardType: "land", colorIdentity: ["colorless"], power: null, toughness: null, frameStyle: { template: "futureland", finish: "regular" } } as Partial<CardPreviewData>), "hd");
    expect(land.h).toBe(2100);
  }, 240_000);
});
