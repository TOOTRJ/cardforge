import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { frameAssetPathsFor, renderCardImage, type RenderPreset } from "@/lib/render/card-image";
import { bucketMaster, haveBucketMasters, serveBucketMasters, type ServedBucketMasters } from "@/tests/stubs/bucket-masters";
import { PROTOTYPE, PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import { cardPrototype } from "@/lib/cards/prototype-layout";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 4.7 — the Prototype frame in the Satori BAKE, on the REAL published
// masters and cost boxes (prototype/*, prototypecost/* at the manifest's
// sha256 — FRAMES_BUILD_DIR, else .frames-build; CI fetches them), held to
// what the printings measure (design-backup/prototype/research,
// measurements.json; lib/cards/prototype.ts PROTOTYPE):
//   • the band's text dark in the band, from M15's column (print's ink from
//     132), short of the cost box and the plate;
//   • the prototype's cost in its box (the box's length the cost's), its
//     discs ending near x 1376, centred near y 1367;
//   • the prototype's P/T WHITE on the band's plate (print: 1294, 1486), the
//     card's own P/T dark on the artifact plate, the main box's text under
//     the band;
//   • a card on the frame with no Prototype line draws an empty band.
// PROTOTYPE_BAKE_SAVE_DIR keeps the PNGs (local use only).
// ---------------------------------------------------------------------------

const KEYS = [
  ...["w", "u", "b", "r", "g", "m", "c"].map((k) => `prototype/${k}.png`),
  ...["w", "u", "b", "r", "g", "m", "c"].map((k) => `prototype/pt/${k}.png`),
  ...["w", "u", "b", "r", "g", "m"].flatMap((k) => [2, 3, 4, 5].map((n) => `prototypecost/${k}-${n}.png`)),
  // The opt-in pieces the frame declares (M15 artifact's): the stamp's notch and the crown.
  "m15holostamp/a.png",
  "m15crown/a.png",
];
const SAVE_DIR = process.env.PROTOTYPE_BAKE_SAVE_DIR ?? null;
const haveMasters = haveBucketMasters(KEYS);
let served: ServedBucketMasters | null = null;
beforeAll(() => {
  if (!haveMasters) return;
  served = serveBucketMasters(KEYS);
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
});
afterAll(() => served?.restore());

let flatArt: string | null = null;
async function flatArtUrl(): Promise<string> {
  flatArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 96, g: 120, b: 150 } } }).png().toBuffer()).toString("base64")}`;
  return flatArt;
}

/** BRO #75 Arcane Proxy, as the import lands it on the frame (its oracle
 *  text, the band's colour). */
export function prototypeCard(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Arcane Proxy",
    cost: "{7}",
    cardType: "creature",
    supertype: "Artifact",
    subtypes: ["Wizard"],
    rarity: "mythic",
    colorIdentity: ["blue"],
    rulesText: `Prototype {1}{U}{U} — 2/1 ${PROTOTYPE_REMINDER}\nWhen this creature enters, if you cast it, exile target instant or sorcery card with mana value less than or equal to this creature’s power from your graveyard. Copy that card. You may cast the copy without paying its mana cost.`,
    flavorText: null,
    power: "4",
    toughness: "3",
    loyalty: null,
    defense: null,
    artistCredit: "Kekai Kotaki",
    artUrl: null,
    artPosition: {},
    frameStyle: { template: "prototype", finish: "regular" },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, name: string, preset: RenderPreset = "hd"): Promise<Baked> {
  const res = await renderCardImage({ ...source, artUrl: source.artUrl ?? (await flatArtUrl()) }, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  if (SAVE_DIR) fs.writeFileSync(path.join(SAVE_DIR, `${name}.png`), png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
const px = (img: Baked, x: number, y: number): [number, number, number] => {
  const i = (y * img.width + x) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
};
const luma = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;

/** The box of the pixels `hit` picks in a region: rows and columns holding at
 *  least two. Null when there is none. */
function box(img: Baked, x0: number, y0: number, x1: number, y1: number, hit: (l: number) => boolean) {
  const rows: number[] = [];
  const cols = new Map<number, number>();
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) {
      if (hit(luma(px(img, x, y)))) {
        n++;
        cols.set(x, (cols.get(x) ?? 0) + 1);
      }
    }
    if (n >= 2) rows.push(y);
  }
  const xs = [...cols.entries()].filter(([, n]) => n >= 2).map(([x]) => x);
  if (rows.length === 0 || xs.length === 0) return null;
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: rows[0]!, y1: rows[rows.length - 1]! };
}
const dark = (l: number) => l < 70;
const centre = (a: number, b: number) => (a + b) / 2;

describe("the cost box a bake warms", () => {
  it("is the piece of the length the band's cost needs, keyed by the band's colour", () => {
    expect(frameAssetPathsFor(prototypeCard())).toContain("/frames/prototypecost/u-3.png");
    expect(frameAssetPathsFor(prototypeCard({ rulesText: "Prototype {1}{W} — 2/2", colorIdentity: ["white"] }))).toContain("/frames/prototypecost/w-2.png");
    expect(frameAssetPathsFor(prototypeCard({ rulesText: "Prototype {1}{R}{R}{R} — 2/2", colorIdentity: ["red"] }))).toContain("/frames/prototypecost/r-4.png");
    // The card's own plate: the frame's own folder (the artifact's plate).
    expect(frameAssetPathsFor(prototypeCard())).toContain("/frames/prototype/pt/u.png");
    // No line, no box.
    expect(frameAssetPathsFor(prototypeCard({ rulesText: "Flying" })).filter((p) => p.includes("prototypecost"))).toEqual([]);
  });
});

describe("the prototype's P/T ink", () => {
  it("is white on a band; the text's ink on `c`, the master with no band", () => {
    const profile = getFrameProfile("prototype");
    const ink = (key: string) => cardPrototype(profile, { rulesText: "Prototype {1}{W} — 2/2" }, key)!.drawing.values[0]!.slot.colorHex;
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(ink(key), key).toBe(profile.prototype!.digitColorHex);
    expect(ink("c")).toBe(profile.prototype!.textColorHex);
    // …and `c` warms no cost box (none is published for it).
    expect(cardPrototype(profile, { rulesText: "Prototype {1}{W} — 2/2" }, "c")!.drawing.pieces).toEqual([]);
  });
});

describe.skipIf(!haveMasters)("the Prototype frame, baked", () => {
  it("sets the band's text in the band, the cost's discs in its box and both P/Ts on their plates", async () => {
    const hd = await bake(prototypeCard(), "u-arcane-proxy");
    expect([hd.width, hd.height]).toEqual([1500, 2100]);
    // The band's text: print's ink from 132, short of the long box (1148).
    const band = box(hd, 120, 1335, 1145, 1530, dark);
    expect(band, "the band's text").not.toBeNull();
    expect(band!.x0).toBeGreaterThanOrEqual(128);
    expect(band!.x0).toBeLessThanOrEqual(138);
    expect(band!.x1).toBeLessThan(1146);
    // The discs: light faces in the box, the last ending near 1376 (print
    // 1373–1377), centred near 1367 (print 1365–1368).
    const discs = box(hd, 1150, 1330, 1392, 1410, (l) => l > 175);
    expect(discs, "the discs").not.toBeNull();
    expect(Math.abs(discs!.x1 - 1374), `the last disc ends at ${discs!.x1}`).toBeLessThanOrEqual(4);
    expect(Math.abs(centre(discs!.y0, discs!.y1) - 1367), `the discs' centre ${centre(discs!.y0, discs!.y1)}`).toBeLessThanOrEqual(5);
    // The prototype's P/T: WHITE digits on the band's plate (print 1294, 1486).
    const proto = box(hd, 1220, 1446, 1370, 1528, (l) => l > 215);
    expect(proto, "the prototype's P/T").not.toBeNull();
    expect(Math.abs(centre(proto!.y0, proto!.y1) - 1486), `its centre ${centre(proto!.y0, proto!.y1)}`).toBeLessThanOrEqual(6);
    expect(Math.abs(centre(proto!.x0, proto!.x1) - 1292), "across").toBeLessThanOrEqual(10);
    // The card's own P/T: dark on the artifact plate.
    expect(box(hd, 1225, 1895, 1360, 1975, dark), "the card's P/T").not.toBeNull();
    // The box under the band: its text, from 1566.
    const rest = box(hd, 120, 1566, 1370, 1880, dark);
    expect(rest, "the box's text").not.toBeNull();
    expect(rest!.y0).toBeGreaterThanOrEqual(1566);
  }, 120_000);

  it("a two-symbol cost sits in the short box; a four-symbol cost in the run-on box, the band's text breaking short of it", async () => {
    const short = await bake(prototypeCard({ rulesText: `Prototype {1}{U} — 2/1 ${PROTOTYPE_REMINDER}` }), "u-short");
    const long = await bake(prototypeCard({ rulesText: `Prototype {1}{U}{U}{U} — 2/1 ${PROTOTYPE_REMINDER}` }), "u-four");
    // The box: the four-symbol one covers the band's face from 1080 (its
    // dark navy), where the short box (from 1216) leaves the band's light
    // face; both cover 1240.
    const at = (img: Baked, x: number) => luma(px(img, x, 1395));
    expect(at(short, 1110), "the band's face left of the short box").toBeGreaterThan(150);
    expect(at(long, 1110), "the four-symbol box").toBeLessThan(130);
    expect(at(short, 1240), "the short box").toBeLessThan(130);
    // The band's first line stops short of the four-symbol box.
    const firstLine = box(long, 120, 1335, 1080, 1400, dark);
    expect(firstLine!.x1).toBeLessThan(1072);
  }, 120_000);

  it("the longest box's fill starts at costFillInnerPx; five symbols with two large pips start on it, three would not (#863 round 4)", async () => {
    const { x: pieceX, y: pieceY } = PROTOTYPE.costPiece;
    const piece = async (key: string) => {
      const { data, info } = await sharp(bucketMaster(`prototypecost/${key}-5.png`)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return (x: number, y: number) => {
        const i = ((y - pieceY) * info.width + (x - pieceX)) * 4;
        return { rgb: [data[i]!, data[i + 1]!, data[i + 2]!] as const, a: data[i + 3]! };
      };
    };
    // The masters: on the discs' centre row the fill begins (past the dark
    // border — gold's rim has a light outer line — the first column at 60 %
    // of the fill's light) at 1021 on w u b r g and 1023 on gold — never
    // right of costFillInnerPx, gold's on it.
    const row = PROTOTYPE.cost.cyPx;
    const edges: number[] = [];
    for (const key of ["w", "u", "b", "r", "g", "m"]) {
      const at = await piece(key);
      const fill = [...Array(120).keys()].map((i) => luma(at(1080 + i, row).rgb)).sort((a, b) => a - b)[60]!;
      let x = pieceX;
      while (at(x, row).a === 0) x++;
      while (luma(at(x, row).rgb) >= 0.3 * fill) x++;
      while (luma(at(x, row).rgb) < 0.6 * fill) x++;
      edges.push(x);
    }
    expect(Math.max(...edges), `the fills' inner edges ${edges.join(" ")}`).toBe(PROTOTYPE.costFillInnerPx);
    // The bakes: left of the fill, over the discs' rows, the border is the
    // master's own pixels with two large pips (no disc, no shadow on it) —
    // and is not with three, which the save refuses.
    const red = await piece("r");
    const borderTouched = (img: Baked) => {
      let n = 0;
      for (let y = 1330; y <= 1406; y++) {
        for (let x = pieceX; x < PROTOTYPE.costFillInnerPx; x++) {
          const m = red(x, y);
          if (m.a < 255) continue;
          const b = px(img, x, y);
          if (Math.max(...b.map((v, i) => Math.abs(v - m.rgb[i]!))) > 12) n++;
        }
      }
      return n;
    };
    const red2 = { colorIdentity: ["red"] } as Partial<CardPreviewData>;
    const two = await bake(prototypeCard({ ...red2, rulesText: `Prototype {R/P}{R/P}{1}{R}{R} — 2/2 ${PROTOTYPE_REMINDER}` }), "r-two-large");
    const three = await bake(prototypeCard({ ...red2, rulesText: `Prototype {R/P}{R/P}{R/P}{1}{R} — 2/2 ${PROTOTYPE_REMINDER}` }), "r-three-large");
    expect(borderTouched(two), "two large pips: the border untouched").toBe(0);
    expect(borderTouched(three), "three large pips: over the border").toBeGreaterThan(50);
  }, 240_000);

  it("draws a card with no Prototype line on an empty band", async () => {
    const hd = await bake(prototypeCard({ rulesText: "Flying" }), "u-no-line");
    expect(box(hd, 120, 1335, 1145, 1530, dark), "no band text").toBeNull();
    expect(box(hd, 1220, 1446, 1370, 1528, (l) => l > 215), "no prototype P/T").toBeNull();
    expect(box(hd, 120, 1566, 1370, 1880, dark), "the box's text").not.toBeNull();
  }, 120_000);

  it("draws the artifact's crown and stamp notch under every band (opt-in pieces)", async () => {
    const hd = await bake(
      prototypeCard({ supertype: "Legendary Artifact", frameStyle: { template: "prototype", finish: "regular", stamp: "auto", crown: true } } as never),
      "u-crowned-stamped",
    );
    // The crown: its top over the border at row 52 (an uncrowned master's
    // border is black there).
    expect(luma(px(hd, 750, 52)), "the crown").toBeGreaterThan(40);
    // The stamp: the notch over the box's foot and the oval in it (the
    // artifact's silver rim; an unstamped card is the border's black there).
    const plain = await bake(prototypeCard({ rarity: "common", frameStyle: { template: "prototype", finish: "regular", stamp: "auto" } } as never), "u-unstamped");
    expect(luma(px(hd, 750, 1955)), "the oval").toBeGreaterThan(120);
    expect(luma(px(plain, 750, 1955)), "no oval on a common").toBeLessThan(40);
  }, 120_000);
});
