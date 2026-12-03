import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { getFrameProfile } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { RENDER_PRESETS, frameAssetPathsFor, renderCardImage, type RenderPreset } from "@/lib/render/card-image";

// ---------------------------------------------------------------------------
// TODO 4.27 — the Omen frame in the Satori BAKE, on the REAL published
// masters (omen/* at the manifest's sha256 — FRAMES_BUILD_DIR, else
// .frames-build; CI fetches them) from a stubbed frames bucket:
//   • the Omen spell's name and type line are WHITE on the page's bars, its
//     rules dark in the page's box on the LEFT, and the creature's rules dark
//     in the RIGHT box — each inside its own box, never across the page's
//     outline;
//   • the master's own pieces (the page's outline) come through untouched
//     where no text is set; the P/T plate is M15's on the creature's box;
//   • a spell of another colour draws its own page (the partPage overlay,
//     TODO 4.26's machinery: TDM #178's black page beside a green creature);
//   • a rare on "auto" draws the notch, its arch lifting the page's foot.
// OMEN_BAKE_SAVE_DIR keeps the PNGs; OMEN_BAKE_CASES (a JSON file of cases)
// bakes a review set there instead of asserting — local use only.
// ---------------------------------------------------------------------------

const ORIGIN = "https://frames.test";
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;
const SAVE_DIR = process.env.OMEN_BAKE_SAVE_DIR ?? null;
const CASES_FILE = process.env.OMEN_BAKE_CASES ?? null;

function real(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!REAL[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256 ? bytes : null;
}

const KEYS = ["w", "u", "b", "r", "g", "m", "c"] as const;
const WANTED = [
  ...Object.keys(REAL).filter((rel) => /^(omen\/[a-z]+|omen\/page\/[a-z]+|omenholostamp\/[a-z]+(\/page-[a-z])?|m15crown\/[a-z]+|m15\/pt\/[a-z]+)\.png$/.test(rel)),
  // (…and, for the review set, the adventure frame an import lands on before
  // the tick.)
  ...KEYS.map((k) => `adventure/${k}.png`),
];
const served = new Map<string, Buffer>();
for (const rel of WANTED) {
  const bytes = real(rel);
  if (bytes) served.set(rel, bytes);
}
const haveMasters = KEYS.every((k) => served.has(`omen/${k}.png`)) && served.has("omen/page/b.png") && served.has("omenholostamp/g.png") && served.has("omenholostamp/g/page-b.png") && served.has("m15/pt/g.png");

let restore: () => void = () => {};
beforeAll(async () => {
  const { frameObjectKey, setFrameStorageForTests } = await import("@/lib/frames/frame-url");
  const { resetFrameAssetCacheForTests } = await import("@/lib/render/card-frames");
  const files = Object.fromEntries([...served.keys()].map((rel) => [rel, REAL[rel]!]));
  const byUrl = new Map<string, Buffer>([...served].map(([rel, bytes]) => [`${ORIGIN}/${frameObjectKey(rel, REAL[rel]!.hash)}`, bytes]));
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const hit = byUrl.get(String(input));
    if (hit) return new Response(new Uint8Array(hit), { status: 200, headers: { "content-type": "image/png" } });
    if (String(input).startsWith(ORIGIN)) throw new Error(`unexpected frame fetch: ${String(input)}`);
    return realFetch(input as never, init);
  });
  restore = setFrameStorageForTests({ manifest: { version: 1, bucket: "frames", files }, origin: ORIGIN });
  resetFrameAssetCacheForTests();
  if (SAVE_DIR) fs.mkdirSync(SAVE_DIR, { recursive: true });
}, 120_000);
afterAll(() => {
  restore();
  vi.unstubAllGlobals();
});

const ART: [number, number, number] = [96, 160, 208];
let flatArt: string | null = null;
async function flatArtUrl(): Promise<string> {
  flatArt ??= `data:image/png;base64,${(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: ART[0], g: ART[1], b: ART[2] } } }).png().toBuffer()).toString("base64")}`;
  return flatArt;
}

/** TDM #136 Bloomvine Regent // Claim Territory, as printed. */
function card(over: Partial<CardPreviewData> & { template?: string; finish?: string } = {}): CardPreviewData {
  const { template = "omen", finish = "regular", ...rest } = over;
  return {
    title: "Bloomvine Regent",
    cost: "{3}{G}{G}",
    cardType: "creature",
    supertype: null,
    subtypes: ["Dragon"],
    rarity: "rare",
    colorIdentity: ["green"],
    rulesText: "Flying\nWhenever this creature or another Dragon you control enters, you gain 3 life.",
    flavorText: null,
    power: "4",
    toughness: "5",
    loyalty: null,
    defense: null,
    artistCredit: "PipGlyph",
    artUrl: null,
    artPosition: {},
    frameStyle: { template, finish },
    setIconUrl: null,
    setIconCode: null,
    backFace: {
      title: "Claim Territory",
      cost: "{2}{G}",
      card_type: "sorcery",
      subtypes: ["Omen"],
      rules_text:
        "Search your library for up to two basic Forest cards, reveal them, put one onto the battlefield tapped and the other into your hand, then shuffle. (Also shuffle this card.)",
    },
    faceContent: null,
    watermark: null,
    ...rest,
  } as unknown as CardPreviewData;
}

type Baked = { data: Buffer; width: number; height: number };
async function bake(source: CardPreviewData, preset: RenderPreset = "hd", name?: string): Promise<Baked> {
  const res = await renderCardImage({ ...source, artUrl: source.artUrl ?? (await flatArtUrl()) }, preset, { brandMark: false, watermarkText: null, corners: "square" });
  const png = Buffer.from(await res.arrayBuffer());
  if (SAVE_DIR && name) fs.writeFileSync(path.join(SAVE_DIR, `${name}.png`), png);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([RENDER_PRESETS[preset].width, RENDER_PRESETS[preset].height]);
  return { data, width: info.width, height: info.height };
}
const px = (img: Baked, x: number, y: number): [number, number, number] => {
  const i = (y * img.width + x) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
};
const luma = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
function region(img: Baked, x0: number, y0: number, x1: number, y1: number) {
  let max = 0;
  let min = 255;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const l = luma(px(img, x, y));
    max = Math.max(max, l);
    min = Math.min(min, l);
  }
  return { max, min };
}
async function masterPixels(rel: string) {
  const data = await sharp(served.get(rel)!).ensureAlpha().raw().toBuffer();
  return (x: number, y: number) => {
    const i = (y * 1500 + x) * 4;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  };
}

describe.skipIf(!haveMasters || CASES_FILE !== null)("the Omen frame, baked", () => {
  it("draws the spell on the LEFT page — white on its bars, dark in its box — and the creature's rules in the right box", async () => {
    const hd = await bake(card({ rarity: "uncommon" } as never), "hd", "g-bloomvine");
    const master = await masterPixels("omen/g.png");
    // The page's name and type line: white ink on the bars.
    expect(region(hd, 128, 1340, 520, 1398).max, "the spell's name").toBeGreaterThanOrEqual(230);
    expect(region(hd, 128, 1445, 520, 1497).max, "the spell's type line").toBeGreaterThanOrEqual(230);
    // Its rules: dark ink in the page's box.
    expect(region(hd, 121, 1545, 733, 1913).min, "the spell's rules").toBeLessThan(80);
    // The creature's rules: dark ink in the right box.
    expect(region(hd, 778, 1335, 1372, 1880).min, "the creature's rules").toBeLessThan(80);
    // The master's own pieces where no text is set: the page's outline, the
    // rim between the bars, the creature box's bevel.
    for (const [x, y, what] of [
      [750, 1650, "the page's outline"],
      [744, 1600, "the page's rim"],
      [400, 1422, "the rim between the bars"],
      [754, 1700, "the creature box's bevel"],
    ] as const) {
      const got = px(hd, x, y);
      const want = master(x, y);
      for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - want[i]!), `${what}: ${got} against ${want}`).toBeLessThanOrEqual(2);
    }
    // The P/T plate is M15's, on the creature's box: its digits dark.
    expect(region(hd, 1220, 1890, 1380, 1960).min, "the P/T digits").toBeLessThan(80);
  }, 120_000);

  it("keeps each text in its own box at 750 px too", async () => {
    const small = await bake(card({ rarity: "uncommon" } as never), "default", "g-750");
    // The page's outline column stays the master's black from top to bottom.
    for (const y of [700, 760, 820, 900, 950]) expect(luma(px(small, 375, y)), `the outline at y ${y}`).toBeLessThan(40);
  }, 120_000);

  it("draws a spell of another colour on its own page (TDM #178: a black page beside a green creature)", async () => {
    const stormbrood = card({
      title: "Disruptive Stormbrood",
      cost: "{4}{G}",
      rarity: "uncommon",
      power: "3",
      toughness: "3",
      rulesText: "Flying\nWhen this creature enters, destroy up to one target artifact or enchantment.",
      frameStyle: { template: "omen", finish: "regular", partColor: true },
      backFace: { title: "Petty Revenge", cost: "{1}{B}", card_type: "sorcery", subtypes: ["Omen"], rules_text: "Destroy target creature with power 3 or less. (Then shuffle this card into its owner's library.)", color_identity: ["black"] },
    } as never);
    const hd = await bake(stormbrood, "hd", "g-stormbrood-b-page");
    const blackPage = await masterPixels("omen/b.png");
    const green = await masterPixels("omen/g.png");
    // The page is the black master's where no text is set (the rim between
    // the bars, the page's box corner); the creature's box the green one's.
    for (const [x, y] of [[400, 1422], [700, 1900], [744, 1600]] as const) {
      const got = px(hd, x, y);
      const want = blackPage(x, y);
      for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - want[i]!), `page ${x},${y}: ${got} against ${want}`).toBeLessThanOrEqual(2);
    }
    for (const [x, y] of [[1395, 1500], [40, 1600]] as const) {
      const got = px(hd, x, y);
      const want = green(x, y);
      for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - want[i]!), `frame ${x},${y}: ${got} against ${want}`).toBeLessThanOrEqual(2);
    }
    // Off (a stored card names no switch): the creature's own page.
    const off = await bake({ ...stormbrood, frameStyle: { template: "omen", finish: "regular" } } as never, "hd");
    const got = px(off, 400, 1422);
    const want = green(400, 1422);
    for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - want[i]!)).toBeLessThanOrEqual(2);
  }, 120_000);

  it("a rare on auto draws the notch: the page's foot lifted over the oval", async () => {
    const stamped = await bake(card({ frameStyle: { template: "omen", finish: "regular", stamp: "auto" } } as never), "hd", "g-bloomvine-stamped");
    const plain = await bake(card({ frameStyle: { template: "omen", finish: "regular" } } as never), "hd");
    // Over the oval's top the straight foot is gone — the black under the
    // lifted pinline (and the oval's art) — where the plain card keeps it.
    expect(luma(px(stamped, 720, 1925))).not.toBeCloseTo(luma(px(plain, 720, 1925)), 0);
    // Far from the arch the two are the same card.
    const a = px(stamped, 300, 1925);
    const b = px(plain, 300, 1925);
    for (let i = 0; i < 3; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThanOrEqual(1);
  }, 120_000);

  // The independent check of #856: the page runs down into the arch, and the
  // green master's own notch painted ITS page's foot over the black page
  // (2,634 px). The notch keyed by both colours lifts the foot the card
  // really paints — the black page's, M15's pinline in green under it.
  it("a stamped card whose spell's page is another colour lifts THAT page's foot", async () => {
    const stormbrood = card({
      rarity: "rare",
      frameStyle: { template: "omen", finish: "regular", partColor: true, stamp: "auto" },
      backFace: { title: "Petty Revenge", cost: "{1}{B}", card_type: "sorcery", subtypes: ["Omen"], rules_text: "Destroy target creature with power 3 or less.", color_identity: ["black"] },
    } as never);
    const hd = await bake(stormbrood, "hd", "g-stormbrood-b-page-stamped");
    const rgba = async (rel: string) => sharp(served.get(rel)!).ensureAlpha().raw().toBuffer();
    // The card's frame where the notch sits: the green master, the black
    // page on it, then a notch piece.
    const green = await rgba("omen/g.png");
    const page = await rgba("omen/page/b.png");
    const at = (piece: Buffer, x: number, y: number): [number, number, number] => {
      const m = (y * 1500 + x) * 4;
      let c: [number, number, number] = [green[m]!, green[m + 1]!, green[m + 2]!];
      if (x >= 54 && x < 754 && y >= 1300 && y < 1942) {
        const p = ((y - 1300) * 700 + (x - 54)) * 4;
        if (page[p + 3] === 255) c = [page[p]!, page[p + 1]!, page[p + 2]!];
      }
      const n = ((y - 1878) * 192 + (x - 654)) * 4;
      const a = piece[n + 3]! / 255;
      return [0, 1, 2].map((i) => piece[n + i]! * a + c[i]! * (1 - a)) as [number, number, number];
    };
    const right = await rgba("omenholostamp/g/page-b.png");
    const wrong = await rgba("omenholostamp/g.png");
    let checked = 0;
    let likeWrong = 0;
    // The page's side of the notch, clear of the oval and its margin.
    for (let y = 1878; y < 1950; y++) {
      for (let x = 654; x < 750; x++) {
        if (x >= 676 && y >= 1918) continue;
        const got = px(hd, x, y);
        const want = at(right, x, y);
        for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - want[i]!), `${x},${y}: ${got} against ${want.map(Math.round)}`).toBeLessThanOrEqual(2);
        const old = at(wrong, x, y);
        if ([0, 1, 2].some((i) => Math.abs(got[i]! - old[i]!) > 8)) likeWrong += 1;
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(4000);
    // …where the creature's own notch would have painted a green page.
    expect(likeWrong).toBeGreaterThan(500);
  }, 120_000);

  it("warms M15's plate, the page and the notch; the page's own words", () => {
    const paths = frameAssetPathsFor(card({ frameStyle: { template: "omen", finish: "regular", stamp: "auto", partColor: true }, backFace: { title: "x", cost: "{1}{B}", card_type: "sorcery", subtypes: ["Omen"], rules_text: "", color_identity: ["black"] } } as never));
    expect(paths.some((p) => p.startsWith("/frames/m15/pt/"))).toBe(true);
    expect(paths).toContain("/frames/omen/page/b.png");
    // The notch keyed by both colours (the page is drawn in its own).
    expect(paths).toContain("/frames/omenholostamp/g/page-b.png");
    expect(paths).not.toContain("/frames/omenholostamp/g.png");
    expect(getFrameProfile("omen").adventure?.placeholderName).toBe("Omen");
  });
});

// The review set (local): OMEN_BAKE_CASES=<json> OMEN_BAKE_SAVE_DIR=<dir>.
type ReviewCase = { id: string; card: Record<string, unknown>; art?: string; presets?: RenderPreset[] };
describe.skipIf(CASES_FILE === null || SAVE_DIR === null)("review bakes", () => {
  it("bakes the cases", async () => {
    const cases = JSON.parse(fs.readFileSync(CASES_FILE!, "utf8")) as ReviewCase[];
    for (const c of cases) {
      const artUrl = c.art ? `data:image/${c.art.endsWith(".png") ? "png" : "jpeg"};base64,${fs.readFileSync(c.art).toString("base64")}` : await flatArtUrl();
      const source = { ...card(c.card as never), artUrl } as CardPreviewData;
      for (const preset of c.presets ?? ["hd"]) {
        const res = await renderCardImage(source, preset, { brandMark: false, watermarkText: null, corners: "round" });
        fs.writeFileSync(path.join(SAVE_DIR!, `${c.id}${preset === "hd" ? "" : "-750"}.png`), Buffer.from(await res.arrayBuffer()));
      }
    }
  }, 1_800_000);
});
