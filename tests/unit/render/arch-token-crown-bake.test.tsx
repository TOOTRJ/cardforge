import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { crownKeyFor } from "@/lib/cards/crown";
import { ARCH_TOKEN_CROWN, getFrameProfile } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { resetFrameAssetCacheForTests } from "@/lib/render/card-frames";
import { frameAssetPathsFor, renderCardImage, type RenderPreset } from "@/lib/render/card-image";

// ---------------------------------------------------------------------------
// TODO 4.53b in the Satori BAKE, with the REAL published files (the arch
// masters, the m15tokencrown band and M15's plates at the manifest's sha256 —
// FRAMES_BUILD_DIR, else .frames-cache / .frames-build; CI fetches them) and
// flat art, from a stubbed frames bucket that serves those files only. An
// ADDITION (opt-in per card, no layout bump):
//   • a crowned arch token differs from the same card with the crown off
//     ONLY inside the band's rows (0–259 of 2100), where it IS the band
//     composited over the uncrowned card — the name, type line, rules, P/T
//     and art move 0 px; the one gold band whatever the colour;
//   • every card stored before it (no `crown` key) bakes byte-identical to
//     today: absent = off, and a non-legendary token never draws it.
// The live preview's twin: tests/unit/components/arch-token-crown-preview.test.tsx.
// ---------------------------------------------------------------------------

const ORIGIN = "https://frames.test";
const DIRS = [
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.join(process.cwd(), ".frames-cache"),
  path.join(process.cwd(), ".frames-build"),
];
type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const REAL = (manifestJson as { files: Record<string, Entry> }).files;

/** A published file at the manifest's sha256, or null. */
function realFile(rel: string): Buffer | null {
  if (!REAL[rel]) return null;
  for (const dir of DIRS) {
    const file = path.join(dir, rel);
    if (!fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") === REAL[rel].sha256) return bytes;
  }
  return null;
}
const NEEDED = [
  "m15tokentext/r.png",
  "m15tokentext/b.png",
  "m15token/g.png",
  "m15token/m.png",
  "m15tokenartifacttext/c.png",
  "m15tokencrown/m.png",
  ...["r", "b", "g", "m"].map((k) => `m15/pt/${k}.png`),
  "m15artifact/pt/c.png",
];
const files = Object.fromEntries(NEEDED.map((rel) => [rel, realFile(rel)]));
const available = Object.values(files).every((b) => b !== null);

const ART_RGB = [40, 160, 200] as const;
let artUrl = "";
let restore: () => void = () => {};
const fetched: string[] = [];

beforeAll(async () => {
  if (!available) return;
  const art = await sharp({ create: { width: 1500, height: 2100, channels: 4, background: { r: ART_RGB[0], g: ART_RGB[1], b: ART_RGB[2], alpha: 1 } } }).png().toBuffer();
  artUrl = `data:image/png;base64,${art.toString("base64")}`;
  const { frameObjectKey, setFrameStorageForTests } = await import("@/lib/frames/frame-url");
  const manifest = { version: 1 as const, bucket: "frames", files: Object.fromEntries(NEEDED.map((key) => [key, REAL[key]])) };
  const byUrl = new Map(NEEDED.map((key) => [`${ORIGIN}/${frameObjectKey(key, REAL[key].hash)}`, [key, files[key]!] as const]));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const hit = byUrl.get(String(input));
      if (!hit) throw new Error(`unexpected fetch: ${input}`);
      fetched.push(hit[0]);
      return new Response(new Uint8Array(hit[1]), { status: 200, headers: { "content-type": "image/png" } });
    }),
  );
  restore = setFrameStorageForTests({ manifest, origin: ORIGIN });
  resetFrameAssetCacheForTests();
}, 60_000);

afterAll(() => {
  restore();
  vi.unstubAllGlobals();
});

function token(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Karox Bladewing",
    cost: null,
    cardType: "token",
    supertype: "Legendary Creature",
    subtypes: ["Dragon"],
    rarity: "common",
    colorIdentity: ["red"],
    rulesText: "Flying",
    flavorText: null,
    power: "4",
    toughness: "4",
    loyalty: null,
    defense: null,
    artistCredit: "Probe",
    artUrl,
    artPosition: {},
    frameStyle: { template: "m15tokentext", finish: "regular", crown: true },
    setIconUrl: null,
    setIconCode: null,
    backFace: null,
    faceContent: null,
    watermark: null,
    ...over,
  } as CardPreviewData;
}

type Raw = { data: Buffer; width: number; height: number };
async function bake(data: CardPreviewData, preset: RenderPreset): Promise<Raw> {
  const res = await renderCardImage({ ...data, artUrl }, preset, { brandMark: false, watermarkText: null, corners: "round" });
  const { data: px, info } = await sharp(Buffer.from(await res.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: px, width: info.width, height: info.height };
}

function differingRows(a: Raw, b: Raw): number[] {
  const rows = new Set<number>();
  for (let i = 0; i < a.data.length; i += 1) if (a.data[i] !== b.data[i]) rows.add(Math.floor(i / 4 / a.width));
  return [...rows].sort((x, y) => x - y);
}

/** How far a crowned bake's band rows are from the band composited (straight
 *  alpha, `over`) onto the uncrowned bake, the band resized to the output's
 *  own slot box. */
async function offComposite(crowned: Raw, plain: Raw) {
  const W = crowned.width;
  const rows = Math.round((ARCH_TOKEN_CROWN.rect.heightPct / 100) * crowned.height);
  const { data: band } = await sharp(files["m15tokencrown/m.png"]!).resize(W, rows, { fit: "fill", kernel: "lanczos3" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let max = 0;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const o = (y * W + x) * 4;
      if (plain.data[o + 3] < 255) continue; // the corner cut
      const a = band[o + 3] / 255;
      for (let c = 0; c < 3; c += 1) {
        const want = band[o + c] * a + plain.data[o + c] * (1 - a);
        const d = Math.abs(crowned.data[o + c] - want);
        if (d > max) max = d;
        sum += d;
        n += 1;
      }
    }
  }
  return { max, mean: sum / n };
}

const off = (data: CardPreviewData): CardPreviewData => ({ ...data, frameStyle: { ...data.frameStyle, crown: false } });
const crownCases: Array<[string, Partial<CardPreviewData>]> = [
  ["red, the text box (TDOM #10)", {}],
  ["black, the text box (TMH1 #6)", { colorIdentity: ["black"], title: "Marit Lage", subtypes: ["Avatar"], rulesText: "Flying, indestructible", power: "20", toughness: "20" }],
  ["green, textless (GS1 #T1)", { colorIdentity: ["green"], title: "Mowu", subtypes: ["Dog"], rulesText: null, power: "3", toughness: "3", frameStyle: { template: "m15token", finish: "regular", crown: true } }],
  ["a pair drawn gold (TWAR #17)", { colorIdentity: ["green", "white"], title: "Voja, Friend to Elves", subtypes: ["Wolf"], rulesText: null, power: "3", toughness: "3", frameStyle: { template: "m15token", finish: "regular", crown: true } }],
  [
    "colourless artifact (TCM2 #15)",
    { colorIdentity: ["colorless"], title: "Tuktuk the Returned", supertype: "Legendary Artifact Creature", subtypes: ["Goblin", "Golem"], rulesText: "Tuktuk the Returned is legendary.", power: "5", toughness: "5", frameStyle: { template: "m15tokenartifacttext", finish: "regular", crown: true } },
  ],
];
/** The band's rows at each output: 0–259 of 2100 → 0–129 of 1050. */
const SLOT = { default: 130, hd: 260 } as const;

describe.skipIf(!available)("the arch token's crown in the bake — the real files (set FRAMES_BUILD_DIR if skipped)", () => {
  it.each(crownCases)("%s: the gold band, inside its rows only, at 750", async (_label, over) => {
    const crowned = token(over);
    const template = crowned.frameStyle!.template!;
    expect(crownKeyFor({ ...crowned, colorIdentity: crowned.colorIdentity as never }, getFrameProfile(template))).toBe("m");
    expect(frameAssetPathsFor(crowned)).toContain("/frames/m15tokencrown/m.png");
    resetFrameAssetCacheForTests();
    fetched.length = 0;
    const [a, b] = [await bake(crowned, "default"), await bake(off(crowned), "default")];
    expect(fetched).toContain("m15tokencrown/m.png");
    const rows = differingRows(a, b);
    expect(rows.length).toBeGreaterThan(40);
    expect(rows.at(-1)!).toBeLessThan(SLOT.default);
    const cmp = await offComposite(a, b);
    expect(cmp.mean, `mean ${cmp.mean.toFixed(2)}`).toBeLessThan(1.5);
  }, 90_000);

  it("at HD the band is composited 1:1 over the uncrowned card", async () => {
    const crowned = token();
    const [a, b] = [await bake(crowned, "hd"), await bake(off(crowned), "hd")];
    const rows = differingRows(a, b);
    expect(rows[0]).toBeGreaterThanOrEqual(30);
    expect(rows.at(-1)!).toBeLessThan(SLOT.hd);
    const cmp = await offComposite(a, b);
    expect(cmp.max, `max ${cmp.max}`).toBeLessThanOrEqual(3);
    expect(cmp.mean).toBeLessThan(0.5);
  }, 150_000);

  it("every stored card bakes as today: absent = off, and a non-legendary token never draws it", async () => {
    const stored = token({ frameStyle: { template: "m15tokentext", finish: "regular" } });
    expect(differingRows(await bake(off(token()), "default"), await bake(stored, "default"))).toEqual([]);
    expect(frameAssetPathsFor(stored).some((p) => p.includes("m15tokencrown/"))).toBe(false);
    const notLegendary = { supertype: "Creature" };
    expect(
      differingRows(
        await bake(token({ ...notLegendary }), "default"),
        await bake(token({ ...notLegendary, frameStyle: { template: "m15tokentext", finish: "regular" } }), "default"),
      ),
    ).toEqual([]);
  }, 150_000);
});
