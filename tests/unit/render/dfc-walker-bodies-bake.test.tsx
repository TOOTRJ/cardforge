import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { COLOR_INDICATOR } from "@/lib/cards/color-indicator";
import { backPreviewData, frontPreviewData } from "@/lib/cards/faces";
import { resolveFrameOverlays } from "@/lib/cards/anatomy";
import { DFC_ICON_RIDER, DFC_WALKER_ICON_RIDER, getFrameProfile } from "@/lib/cards/template-layout";
import { frameAssetPathsFor } from "@/lib/render/card-image";

// ---------------------------------------------------------------------------
// TODO 5.13b on REAL bakes, at HD and at the 750 px default: the transform
// planeswalker bodies draw what the prints put on a walker face — the icon
// rider in the WALKER well (the M15 rider 27.6 px up: the walker's title bar
// sits 26–27 px above M15's), the name from the left icon face's inset (the
// prints' 246–254 px), no cost on a back, the back's ink by its bars (dark on
// the spark family's light back, white on the dark backs), the colour
// indicator on every back, the rows parsed from the back's rules text and
// its loyalty in the shield — and the spark family's riders as re-cut onto
// print (owner Q7): the spark per colour key on the creature front, the
// planeswalker glyph at print's size on the walker back. The masters live
// in the frames bucket (never in git): the bake is served a flat mid-grey
// card, a dark plate and a stand-in rider (a white square), so the text,
// the dot and the rider are the only marks on it.
// ---------------------------------------------------------------------------

const stand = vi.hoisted(() => ({ grey: "", plate: "", rider: "", black: "" }));

vi.mock("@/lib/render/card-frames", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/render/card-frames")>();
  return {
    ...real,
    preloadFrame: async () => {},
    preloadFrameAssets: async () => {},
    getFrameDataUrl: () => stand.grey,
    getPlateDataUrlForPath: () => stand.plate,
    getFrameOverlayDataUrl: () => stand.rider,
    getFrameAssetDataUrl: () => null,
  };
});

const BG = 128;

async function solid(v: number, w = 16, h = 16): Promise<string> {
  const png = await sharp({ create: { width: w, height: h, channels: 4, background: { r: v, g: v, b: v, alpha: 1 } } })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

beforeAll(async () => {
  stand.grey = await solid(BG);
  stand.plate = await solid(40, 64, 32);
  stand.rider = await solid(255, 32, 32);
  stand.black = await solid(0);
});

type Colour = "white" | "blue" | "black" | "red" | "green";
type Back = {
  title: string;
  cost: string;
  card_type: "creature" | "planeswalker";
  supertype: string | null;
  subtypes: string[];
  rules_text: string;
  loyalty: string | null;
  power: string | null;
  toughness: string | null;
  frame_style: { template: string };
  color_identity: Colour[];
};
const WALKER_BACK: Back = {
  title: "HHHH",
  cost: "",
  card_type: "planeswalker",
  supertype: "Legendary",
  subtypes: ["Gideon"],
  rules_text: "+2: Up to one target creature an opponent controls attacks this turn.\n+1: Untap target creature.\n0: Until end of turn, this becomes a 4/4 creature.",
  loyalty: "3",
  power: null,
  toughness: null,
  frame_style: { template: "m15pwdfcback" },
  color_identity: ["white"],
};

/** A transform card: a walker front over a walker back (Garruk Relentless),
 *  or — `over.frameStyle` on m15dfcfront — a creature front over one (ORI). */
function card(over: Partial<CardPreviewData> = {}, back: Partial<Back> = {}): CardPreviewData {
  return {
    title: "HHHH",
    cost: "{3}{G}",
    cardType: "planeswalker",
    supertype: "Legendary",
    subtypes: ["Garruk"],
    rarity: "mythic",
    colorIdentity: ["green"],
    rulesText: "0: Deal 3 damage to target creature.\n0: Create a 2/2 green Wolf creature token.",
    flavorText: null,
    power: null,
    toughness: null,
    loyalty: "3",
    defense: null,
    artistCredit: null,
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "m15pwdfcfront", finish: "regular" },
    setIconUrl: stand.black,
    setIconCode: null,
    backFace: { ...WALKER_BACK, color_identity: ["green"], ...back },
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Baked = { rgb: Buffer; lum: Float32Array; w: number; h: number };

async function bake(face: CardPreviewData, preset: "hd" | "default"): Promise<Baked> {
  const { renderCardImage } = await import("@/lib/render/card-image");
  const png = Buffer.from(await (await renderCardImage(face, preset, { brandMark: false, watermarkText: null })).arrayBuffer());
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const lum = new Float32Array(info.width * info.height);
  for (let i = 0; i < lum.length; i += 1) lum[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
  return { rgb: data, lum, w: info.width, h: info.height };
}

type Box = { x0: number; y0: number; x1: number; y1: number };

function inkBox(b: Baked, area: Box, hit: (l: number, i: number) => boolean): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = Math.max(0, Math.floor(area.y0)); y < Math.min(b.h, area.y1); y += 1) {
    for (let x = Math.max(0, Math.floor(area.x0)); x < Math.min(b.w, area.x1); x += 1) {
      const i = y * b.w + x;
      if (!hit(b.lum[i], i)) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = Math.max(y1, y + 1);
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

const dark = (l: number) => l < 60;
const white = (l: number) => l > 200;
const PRESETS = [
  ["hd", 1],
  ["default", 0.5],
] as const;
/** The left icon well's box (the name starts at 246 px, outside it). */
const WELL = (s: number): Box => ({ x0: 0, x1: 240 * s, y0: 0, y1: 280 * s });

/** The rider a face draws, through the ONE resolver the renderers share. */
function riderPaths(face: CardPreviewData): string[] {
  return frameAssetPathsFor(face).filter((p) => p.startsWith("/frames/dfcicon/"));
}

describe("the transform planeswalker bodies on real bakes (TODO 5.13b)", () => {
  it("the riders as re-cut onto print (owner Q7): the spark per colour on the front — a pair's first colour, an artifact's `a` — the planeswalker glyph at print's size on the spark back, the family's own glyph elsewhere", () => {
    // ORI: a creature front over a walker back, the spark family.
    const ori = card(
      { frameStyle: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" }, cardType: "creature", supertype: "Legendary", power: "2", toughness: "1", loyalty: null, colorIdentity: ["white"] },
      { frame_style: { template: "m15pwdfcbackspark" }, color_identity: ["white"] },
    );
    expect(riderPaths(frontPreviewData(ori))).toEqual(["/frames/dfcicon/spark/w.png"]);
    expect(riderPaths(backPreviewData(ori)!)).toEqual(["/frames/dfcicon/planeswalker/print.png"]);
    for (const [colour, key] of [["blue", "u"], ["black", "b"], ["red", "r"], ["green", "g"]] as const) {
      expect(riderPaths(frontPreviewData(card({ frameStyle: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" }, cardType: "creature", colorIdentity: [colour] }, { frame_style: { template: "m15pwdfcbackspark" } }))), colour).toEqual([`/frames/dfcicon/spark/${key}.png`]);
    }
    // M19's Bolas: a three-colour front, gold.
    expect(riderPaths(frontPreviewData(card({ frameStyle: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" }, cardType: "creature", colorIdentity: ["blue", "black", "red"] }, { frame_style: { template: "m15pwdfcbackspark" } })))).toEqual(["/frames/dfcicon/spark/m.png"]);
    // A two-colour front drawn as its PAIR: the rim round the well is the
    // first colour's on the pair masters.
    const pair = card({ frameStyle: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark", twoColor: true }, cardType: "creature", cost: "{R}{G}", colorIdentity: ["red", "green"] }, { frame_style: { template: "m15pwdfcbackspark" } });
    expect(riderPaths(frontPreviewData(pair))).toEqual(["/frames/dfcicon/spark/r.png"]);
    // A colourless artifact front: the artifact stand-in's tint.
    const artifact = card({ frameStyle: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" }, cardType: "artifact", supertype: "Legendary", colorIdentity: ["colorless"] }, { frame_style: { template: "m15pwdfcbackspark" } });
    expect(riderPaths(frontPreviewData(artifact))).toEqual(["/frames/dfcicon/spark/a.png"]);
    // Every other family keys by the glyph, as before 5.13b: the walker
    // front's ▲, the sun on a sun / moon front, the moon in the dark left
    // back's well; the ▼ back draws none (its ▼ is the master's).
    expect(riderPaths(frontPreviewData(card()))).toEqual(["/frames/dfcicon/default.png"]);
    const sunmoon = card({ frameStyle: { template: "m15pwdfcfront", finish: "regular", dfcIcon: "sunmoon" } }, { frame_style: { template: "m15pwdfcbackleft" } });
    expect(riderPaths(frontPreviewData(sunmoon))).toEqual(["/frames/dfcicon/sun.png"]);
    expect(riderPaths(backPreviewData(sunmoon)!)).toEqual(["/frames/dfcicon/moon.png"]);
    expect(riderPaths(backPreviewData(card())!)).toEqual([]);
  });

  it("the overlays: the walker rider on the left-well faces, the holofoil stamp's notch on the front alone", () => {
    expect(getFrameProfile("m15pwdfcfront").overlays?.map((o) => o.anatomy)).toEqual(["dfcIcon", "holoStamp"]);
    expect(getFrameProfile("m15pwdfcbackspark").overlays?.map((o) => o.anatomy)).toEqual(["dfcIcon"]);
    expect(getFrameProfile("m15pwdfcbackleft").overlays?.map((o) => o.anatomy)).toEqual(["dfcIcon"]);
    expect(getFrameProfile("m15pwdfcback").overlays ?? []).toEqual([]);
    for (const t of ["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft"]) {
      expect(getFrameProfile(t).overlays?.find((o) => o.anatomy === "dfcIcon")?.rect, t).toEqual(DFC_WALKER_ICON_RIDER.rect);
    }
    // A mythic walker front with the stamp switched on draws the notch.
    const stamped = resolveFrameOverlays(getFrameProfile("m15pwdfcfront"), { stamp: "auto" }, { cardType: "planeswalker", supertype: "Legendary", colors: ["green"], colorKey: "g", rarity: "mythic", dfc: { icon: "arrows", role: "front" } } as never);
    expect(stamped.map((o) => o.anatomy)).toEqual(["dfcIcon", "holoStamp"]);
  });

  it.each(PRESETS)("@%s: the walker front — the rider in the walker well (27.6 px above M15's), the name from the prints' 246–254 px, the cost drawn", async (preset, s) => {
    const b = await bake(frontPreviewData(card()), preset);
    const r = DFC_WALKER_ICON_RIDER.rect;
    const rider = inkBox(b, WELL(s), white)!;
    expect(rider, "rider drawn").not.toBeNull();
    expect(Math.abs(rider.x0 - (r.leftPct / 100) * b.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(rider.x1 - ((r.leftPct + r.widthPct) / 100) * b.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(rider.y0 - (r.topPct / 100) * b.h)).toBeLessThanOrEqual(1);
    expect(Math.abs(rider.y1 - ((r.topPct + r.heightPct) / 100) * b.h)).toBeLessThanOrEqual(1);
    // …27.6 px above the M15 rider's place.
    expect(((DFC_ICON_RIDER.rect.topPct - r.topPct) / 100) * 2100).toBeCloseTo(27.6, 6);
    const name = inkBox(b, { x0: 230 * s, x1: 900 * s, y0: 70 * s, y1: 200 * s }, dark)!;
    expect(name, "name drawn").not.toBeNull();
    expect(name.x0 / s).toBeGreaterThanOrEqual(246 - 1 / s);
    expect(name.x0 / s).toBeLessThanOrEqual(254 + 1 / s);
    const cost = inkBox(b, { x0: 1200 * s, x1: 1420 * s, y0: 70 * s, y1: 200 * s }, dark);
    expect(cost, "cost drawn").not.toBeNull();
  }, 90_000);

  it.each(PRESETS)("@%s: the spark back — no cost, DARK name from the inset on the light bars, the planeswalker rider, the dot, the rows and the shield's loyalty", async (preset, s) => {
    const ori = card(
      { frameStyle: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" }, cardType: "creature", power: "2", toughness: "1", loyalty: null, colorIdentity: ["white"] },
      { frame_style: { template: "m15pwdfcbackspark" }, color_identity: ["white"] },
    );
    const b = await bake(backPreviewData(ori)!, preset);
    expect(inkBox(b, WELL(s), white), "rider drawn").not.toBeNull();
    const name = inkBox(b, { x0: 230 * s, x1: 900 * s, y0: 70 * s, y1: 200 * s }, dark)!;
    expect(name, "dark name").not.toBeNull();
    expect(name.x0 / s).toBeGreaterThanOrEqual(246 - 1 / s);
    expect(name.x0 / s).toBeLessThanOrEqual(254 + 1 / s);
    expect(inkBox(b, { x0: 1200 * s, x1: 1420 * s, y0: 70 * s, y1: 200 * s }, dark), "no cost").toBeNull();
    expect(getFrameProfile("m15pwdfcbackspark").hideCost).toBe(true);
    // The dot (white, the module's place) — its dark ring around it.
    const centre = { x: (COLOR_INDICATOR.centre.xPct / 100) * b.w, y: (COLOR_INDICATOR.centre.yPct / 100) * b.h };
    const i = Math.round(centre.y) * b.w + Math.round(centre.x);
    expect(b.lum[i], "the white dot").toBeGreaterThan(220);
    // The rows (parsed from the back's rules text) print dark ink in the box,
    // the shield's loyalty white on the stand-in plate.
    expect(inkBox(b, { x0: 200 * s, x1: 1350 * s, y0: 1330 * s, y1: 1950 * s }, dark), "rows").not.toBeNull();
    const shield = getFrameProfile("m15pwdfcbackspark").loyalty!.rect;
    const digits = inkBox(b, { x0: (shield.leftPct / 100) * b.w, x1: ((shield.leftPct + shield.widthPct) / 100) * b.w, y0: (shield.topPct / 100) * b.h - 10 * s, y1: ((shield.topPct + shield.heightPct) / 100) * b.h + 10 * s }, white);
    expect(digits, "loyalty").not.toBeNull();
  }, 90_000);

  it.each(PRESETS)("@%s: the dark backs — WHITE name and type ink; the left back from the inset with its rider, the ▼ back from M15's 8.5 %% with none", async (preset, s) => {
    const left = await bake(backPreviewData(card({ frameStyle: { template: "m15pwdfcfront", finish: "regular", dfcIcon: "sunmoon" } }, { frame_style: { template: "m15pwdfcbackleft" } }))!, preset);
    expect(inkBox(left, WELL(s), white), "left rider").not.toBeNull();
    const leftName = inkBox(left, { x0: 230 * s, x1: 900 * s, y0: 70 * s, y1: 200 * s }, white)!;
    expect(leftName.x0 / s).toBeGreaterThanOrEqual(246 - 1 / s);
    expect(leftName.x0 / s).toBeLessThanOrEqual(254 + 1 / s);
    const v = await bake(backPreviewData(card())!, preset);
    const vName = inkBox(v, { x0: 100 * s, x1: 900 * s, y0: 70 * s, y1: 200 * s }, white)!;
    expect(vName, "white name").not.toBeNull();
    expect(vName.x0 / s).toBeGreaterThanOrEqual(126);
    expect(vName.x0 / s).toBeLessThanOrEqual(136);
    // No rider at the left well (white runs there would be the stand-in's).
    expect(inkBox(v, { x0: 0, x1: 120 * s, y0: 0, y1: 280 * s }, white)).toBeNull();
    // The type line in white past the dot (13.4 %W).
    for (const b of [left, v]) {
      const type = inkBox(b, { x0: 185 * s, x1: 900 * s, y0: 1190 * s, y1: 1295 * s }, white)!;
      expect(type, "white type line").not.toBeNull();
      expect(type.x0 / s).toBeGreaterThanOrEqual(199);
      expect(type.x0 / s).toBeLessThanOrEqual(206);
    }
  }, 90_000);
});
