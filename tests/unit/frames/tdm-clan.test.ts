import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { H, W, buildTdmClanMaster } from "../../../scripts/lib/tdm-clan.mjs";
import { TDM_CLAN_BODY_RGB, TDM_CLAN_BODY_TOP_PX, TDM_CLAN_KEYS } from "@/lib/cards/tdm-clan";
import { cardCornerRadiusPx } from "@/lib/cards/card-corner";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.36 part B — the Tarkir: Dragonstorm clan showcase's masters:
// PipGlyph's OWN drawing (scripts/lib/tdm-clan.mjs from the numbers in
// lib/cards/tdm-clan.ts, written by scripts/build-tdm-clan-frames.mjs) — no
// Card Conjurer file, no MSE pack, no scan. The recipe, its provenance, its
// manifest entries, and — where the published objects are on disk
// (FRAMES_BUILD_DIR, else .frames-build; CI fetches them) — their pixels:
// exactly the recipe's, the WebP's alpha the PNG's. (The template, the
// profile and the import: tests/unit/creator/tdm-clan-frame.test.ts; the ink
// wash: tests/unit/cards/ink-wash.test.ts.)
// ---------------------------------------------------------------------------

const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { sha256: string; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const SOURCES = sourcesJson as unknown as Record<string, { source?: string; converter?: string; sourceFiles?: string[] }>;

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
async function rgba(bytes: Buffer): Promise<Buffer> {
  return (await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
}

describe("the recipe", () => {
  const master = buildTdmClanMaster();
  const at = (x: number, y: number) => {
    const o = (y * W + x) * 4;
    return [master[o], master[o + 1], master[o + 2], master[o + 3]];
  };

  it("is clear art over a black body: every row above it α 0, every row of it opaque black (the corners aside)", () => {
    expect([W, H]).toEqual([1500, 2100]);
    // Even, so the body's edge is a whole px at the 750 px bake.
    expect(TDM_CLAN_BODY_TOP_PX % 2).toBe(0);
    const r = Math.ceil(cardCornerRadiusPx(W, H));
    for (const y of [0, 200, 600, 1000, TDM_CLAN_BODY_TOP_PX - 1]) for (const x of [0, 400, 750, 1100, W - 1]) expect(at(x, y)[3], `${x},${y}`).toBe(0);
    for (const y of [TDM_CLAN_BODY_TOP_PX, 1600, 2000, H - r - 1]) for (const x of [0, 400, 750, 1100, W - 1]) expect(at(x, y), `${x},${y}`).toEqual([...TDM_CLAN_BODY_RGB, 255]);
    // The card corner cut at the foot (the top corners are clear anyway).
    expect(at(0, H - 1)[3]).toBe(0);
    expect(at(W - 1, H - 1)[3]).toBe(0);
    expect(at(750, H - 1)[3]).toBe(255);
  });

  it("holds no colour: one drawing for every key, every opaque pixel the body's black", () => {
    expect([...TDM_CLAN_KEYS]).toEqual(["w", "u", "b", "r", "g", "m", "c"]);
    for (let o = 0; o < master.length; o += 4) {
      if (master[o + 3] === 0) continue;
      if (master[o] !== TDM_CLAN_BODY_RGB[0] || master[o + 1] !== TDM_CLAN_BODY_RGB[1] || master[o + 2] !== TDM_CLAN_BODY_RGB[2]) {
        throw new Error(`pixel ${(o / 4) % W},${Math.floor(o / 4 / W)} is not the body's black`);
      }
    }
  });
});

describe("its provenance and the manifest", () => {
  it("records the drawing as PipGlyph's own, from no source file", () => {
    expect(SOURCES.tdmclan?.source).toBe("pipglyph");
    expect(SOURCES.tdmclan?.converter).toBe("scripts/build-tdm-clan-frames.mjs");
    expect(SOURCES.tdmclan?.sourceFiles).toEqual([]);
  });

  it("lists every key's master and WebP — and no notch of its own (the source-material frame's piece, by reference)", () => {
    for (const key of TDM_CLAN_KEYS) {
      for (const ext of ["png", "webp"]) expect(MANIFEST[`tdmclan/${key}.${ext}`], `${key}.${ext}`).toMatchObject({ width: W, height: H });
    }
    expect(Object.keys(MANIFEST).filter((k) => k.startsWith("tdmclan/"))).toHaveLength(TDM_CLAN_KEYS.length * 2);
    expect(Object.keys(MANIFEST).filter((k) => k.startsWith("tdmclan") && !k.startsWith("tdmclan/"))).toEqual([]);
    // Every key the same bytes: one drawing.
    const shas = new Set(TDM_CLAN_KEYS.map((k) => MANIFEST[`tdmclan/${k}.png`]!.sha256));
    expect(shas.size).toBe(1);
  });
});

const masters = TDM_CLAN_KEYS.map((k) => [k, published(`tdmclan/${k}.png`), published(`tdmclan/${k}.webp`)] as const);
describe.skipIf(masters.some(([, png]) => !png))("the published objects", () => {
  it("every key's master is the recipe's drawing, pixel for pixel", async () => {
    const want = buildTdmClanMaster();
    for (const [key, png] of masters) expect((await rgba(png!)).equals(want), key).toBe(true);
  });

  // (The fetched cache holds the PNGs alone; a local build holds both.)
  it.skipIf(masters.some(([, , webp]) => !webp))("every WebP's alpha is the PNG's exactly (the preview reads the WebP, the bake the PNG)", async () => {
    const want = buildTdmClanMaster();
    for (const [key, , webp] of masters) {
      const lossy = await rgba(webp!);
      for (let i = 3; i < want.length; i += 4) {
        if (lossy[i] !== want[i]) throw new Error(`${key}.webp: alpha ${lossy[i]} at ${((i - 3) / 4) % W},${Math.floor((i - 3) / 4 / W)}, the PNG's ${want[i]}`);
      }
    }
  });
});
