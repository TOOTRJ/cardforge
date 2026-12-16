import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { ARCH_TOKEN_CROWN, M20_TOKEN_CROWN, getFrameProfile } from "@/lib/cards/template-layout";
import { ARCH_TOKEN_CROWN_RECIPE, archCrownBodyTone, toneArchTokenCrown } from "@/scripts/lib/token-arch-crown.mjs";
import { M20_TOKEN_PILL_HOLE } from "@/scripts/lib/cc-frames.mjs";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.53b — the legendary 2014–19 arch token's crown: ONE gold band,
// `m15tokencrown/m`, PipGlyph's own tone of the full-art token's published
// gold crown (scripts/build-token-arch-crown.mjs, the numbers in
// scripts/lib/token-arch-crown.mjs), drawn on the six arch PROFILES entries
// (ARCH_TOKEN_CROWN). The recipe runs on coded bands here; the published
// band is checked against its parent when local copies at the manifest's
// sha256 are on disk (FRAMES_BUILD_DIR, else .frames-cache / .frames-build;
// CI fetches them).
// ---------------------------------------------------------------------------

type Entry = { sha256: string; width: number; height: number };
const files = (manifestJson as { files: Record<string, Entry> }).files;
const DIRS = [
  ...(process.env.FRAMES_BUILD_DIR ? [path.resolve(process.env.FRAMES_BUILD_DIR)] : []),
  path.join(process.cwd(), ".frames-cache"),
  path.join(process.cwd(), ".frames-build"),
];
const ARCH = ["m15token", "m15tokentext", "m15tokentall", "m15tokenartifact", "m15tokenartifacttext", "m15tokenartifacttall"] as const;
const { width: W, rows: H, tone } = ARCH_TOKEN_CROWN_RECIPE;

/** A published object's local copy at the manifest's sha256, or null. */
function real(rel: string): Buffer | null {
  if (!files[rel]) return null;
  for (const dir of DIRS) {
    const file = path.join(dir, rel);
    if (!fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") === files[rel].sha256) return bytes;
  }
  return null;
}
const raw = async (buf: Buffer) => sharp(buf).ensureAlpha().raw().toBuffer();

/** A coded band: a gold body in `body` (its ring a darker outline), clear
 *  everywhere else — the shape the recipe reads. */
function codedBand(body: readonly number[]): Buffer {
  const buf = Buffer.alloc(W * H * 4);
  for (let y = 30; y < 250; y++) {
    for (let x = 40; x < 1460; x++) {
      if (y >= 100 && y < 222 && x >= 100 && x < 1400) continue; // the pill's hole
      const edge = y < 34 || y > 245 || x < 44 || x > 1455;
      buf.set(edge ? [40, 32, 20, 255] : [...body, 255], (y * W + x) * 4);
    }
  }
  return buf;
}

describe("the arch crown's recipe (scripts/lib/token-arch-crown.mjs)", () => {
  it("is one gold band, the full-art token's gold crown toned, the size of the slot's rect", () => {
    expect(ARCH_TOKEN_CROWN_RECIPE).toMatchObject({ folder: "m15tokencrown", from: "m20tokencrown", fromKey: "m", width: 1500, rows: 260 });
    expect([...ARCH_TOKEN_CROWN_RECIPE.keys]).toEqual([...ARCH_TOKEN_CROWN.keys]);
    expect([...ARCH_TOKEN_CROWN.keys]).toEqual(["m"]);
    expect(ARCH_TOKEN_CROWN.assetPathTemplate).toBe(`/frames/${ARCH_TOKEN_CROWN_RECIPE.folder}/{key}.png`);
    expect(ARCH_TOKEN_CROWN.rect).toEqual({ topPct: 0, leftPct: 0, widthPct: 100, heightPct: (H / 2100) * 100 });
    // The parent's slot is the same band size over the same rows.
    expect(ARCH_TOKEN_CROWN.rect).toEqual(M20_TOKEN_CROWN.rect);
    expect(M20_TOKEN_CROWN.keys).toContain(ARCH_TOKEN_CROWN_RECIPE.fromKey);
    // Print's gold is deeper than Card Conjurer's: every channel down, blue most.
    expect([...tone.from]).toEqual([243, 219, 132]);
    expect([...tone.to]).toEqual([239, 199, 83]);
    // The hole it keeps clear is the full-art token's pill interior.
    expect({ ...ARCH_TOKEN_CROWN_RECIPE.hole }).toEqual({ ...M20_TOKEN_PILL_HOLE });
  });

  it("tones the gold body onto print's and never touches alpha", () => {
    const band = codedBand(tone.from);
    expect(archCrownBodyTone(band).rgb).toEqual([...tone.from]);
    const { out, changed, body } = toneArchTokenCrown(band);
    expect(body).toEqual([...tone.from]);
    expect(changed).toBeGreaterThan(0);
    // ONE expect for the alpha plane, never one per pixel: 390,000 expect
    // calls took over 5 s on a busy CI runner and timed the test out.
    let firstAlphaMoved = -1;
    for (let p = 0; p < W * H; p++) {
      if (out[p * 4 + 3] !== band[p * 4 + 3]) {
        firstAlphaMoved = p;
        break;
      }
    }
    expect(firstAlphaMoved, "the first pixel whose alpha moved").toBe(-1);
    const toned = archCrownBodyTone(out).rgb;
    for (let c = 0; c < 3; c++) expect(Math.abs(toned[c] - tone.to[c]), `channel ${c}`).toBeLessThanOrEqual(1);
    // A clear pixel stays clear and black: nothing is painted.
    expect([...out.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
  });

  it("refuses a band it wasn't measured on: another gold, or ink over the pill", () => {
    expect(() => toneArchTokenCrown(codedBand([235, 220, 160]))).toThrow(/not the band the recipe was measured on/);
    const inked = codedBand(tone.from);
    inked.set([255, 255, 255, 1], (150 * W + 750) * 4);
    expect(() => toneArchTokenCrown(inked)).toThrow(/over the name pill's interior/);
    expect(() => toneArchTokenCrown(Buffer.alloc(16))).toThrow(/expected 1500×260/);
  });
});

describe("the slot the arch profiles draw (ARCH_TOKEN_CROWN)", () => {
  it("is a token design's own crown, every colour mapped to the one gold band", () => {
    expect(ARCH_TOKEN_CROWN).toMatchObject({ anatomy: "crown", tokens: true });
    expect(ARCH_TOKEN_CROWN.keyMap).toEqual({ w: "m", u: "m", b: "m", r: "m", g: "m", c: "m" });
  });

  it("is on the six arch entries only, as their one overlay — no pairs, no stamp", () => {
    for (const t of ARCH) {
      expect(getFrameProfile(t).overlays, t).toEqual([ARCH_TOKEN_CROWN]);
      expect(getFrameProfile(t).twoColorMasters, t).toBeUndefined();
    }
    for (const t of FRAME_TEMPLATE_VALUES) {
      if ((ARCH as readonly string[]).includes(t)) continue;
      for (const slot of getFrameProfile(t).overlays ?? []) expect(slot.assetPathTemplate, t).not.toContain("m15tokencrown");
    }
  });
});

// sharp decodes and re-encodes whole bands here — about 1.5 s on a laptop for
// the WebP check, past vitest's 5 s default on a busy CI runner (#917's full
// run, 2026-12-16). CPU, not network: the files are on disk.
describe("the published band (frames bucket)", { timeout: 30_000 }, () => {
  const band = real("m15tokencrown/m.png");
  const parent = real("m20tokencrown/m.png");

  it.skipIf(!band || !parent)("is its parent toned by the recipe, pixel for pixel; alpha the parent's", async () => {
    const [b, p] = [await raw(band!), await raw(parent!)];
    expect(files["m15tokencrown/m.png"]).toMatchObject({ width: W, height: H });
    const { out } = toneArchTokenCrown(p);
    expect(Buffer.compare(out, b)).toBe(0);
    let alphaDiffers = 0;
    for (let i = 0; i < W * H; i++) if (b[i * 4 + 3] !== p[i * 4 + 3]) alphaDiffers += 1;
    expect(alphaDiffers).toBe(0);
    const toned = archCrownBodyTone(b).rgb;
    for (let c = 0; c < 3; c++) expect(Math.abs(toned[c] - tone.to[c]), `channel ${c}`).toBeLessThanOrEqual(2);
  });

  // The WebP sibling (what the browser preview draws) must carry the bake's
  // PNG alpha exactly. CI's frame fetch brings the PNGs only, so this
  // encodes the published PNG with the build's own settings
  // (ARCH_TOKEN_CROWN_RECIPE.webp: lossless alpha) and decodes it, its
  // alpha against the PNG's — and, where the published WebP is on disk too,
  // that file's decoded alpha against the PNG's as well (alpha only: the
  // colours are lossy).
  it.skipIf(!band)("its WebP sibling carries the PNG's alpha exactly", async () => {
    expect(ARCH_TOKEN_CROWN_RECIPE.webp).toMatchObject({ alphaQuality: 100 });
    const png = await raw(band!);
    const encoded = await sharp(band!).webp({ ...ARCH_TOKEN_CROWN_RECIPE.webp }).toBuffer();
    const decoded = await raw(encoded);
    let differs = 0;
    for (let i = 0; i < W * H; i++) if (decoded[i * 4 + 3] !== png[i * 4 + 3]) differs += 1;
    expect(differs, "the re-encoded WebP's alpha against the PNG's").toBe(0);
    const published = real("m15tokencrown/m.webp");
    if (published) {
      const fromBucket = await raw(published);
      for (let i = 0; i < W * H; i++) if (fromBucket[i * 4 + 3] !== png[i * 4 + 3]) differs += 1;
      expect(differs, "the published WebP's alpha against the PNG's").toBe(0);
    }
  });

  it.skipIf(!band)("never draws over an arch master's window — on every height, dress and colour", async () => {
    const b = await raw(band!);
    let checked = 0;
    for (const t of ARCH) {
      for (const key of ["w", "u", "b", "r", "g", "c", "m"]) {
        const master = real(`${t}/${key}.png`);
        if (!master) continue;
        const m = await sharp(master).ensureAlpha().extract({ left: 0, top: 0, width: W, height: H }).raw().toBuffer();
        let over = 0;
        for (let i = 0; i < W * H; i++) if (b[i * 4 + 3] > 0 && m[i * 4 + 3] === 0) over += 1;
        expect(over, `${t}/${key}`).toBe(0);
        checked += 1;
      }
    }
    expect(checked === 0 || checked === 42).toBe(true);
  });

  it("has PipGlyph's provenance: the published parent, the tone, no Card Conjurer file", () => {
    const provenance = JSON.parse(fs.readFileSync("lib/cards/frame-sources.json", "utf8")) as Record<string, { source: string; converter: string; kind: string; sourceFiles: string[]; colors: Record<string, string[]> }>;
    const entry = provenance.m15tokencrown;
    expect(entry).toMatchObject({ source: "pipglyph", converter: "scripts/build-token-arch-crown.mjs", kind: "overlay" });
    expect(entry.sourceFiles).toEqual(["m20tokencrown/m.png"]);
    expect(Object.keys(entry.colors)).toEqual(["m"]);
    expect(entry.colors.m.join(" ")).toContain(`${tone.from.join(", ")} → ${tone.to.join(", ")}`);
  });
});
