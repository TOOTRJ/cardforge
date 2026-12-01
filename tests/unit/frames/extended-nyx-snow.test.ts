import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BORDERLESS_CROWN,
  CC_COMMIT,
  CC_OVERLAY_BANDS,
  CC_TEMPLATES,
  EXTENDED_CROWN_BAND,
  EXTENDED_MASK,
  EXTENDED_NYX,
  EXTENDED_NYX_CROWN_BAND,
  EXTENDED_SNOW_TYPE_BAND_DILATE,
  dilateMaskRows,
  extendedCrownLayers,
  extendedFrameFile,
  extendedNyxCrownLayers,
  extendedPairLayers,
} from "../../../scripts/lib/cc-frames.mjs";
import { EXTENDED_CROWN, EXTENDED_NYX_CROWN } from "@/lib/cards/template-layout";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.72 — extended art in the Nyx and snow dresses (owner approval
// 2026-12-01): `extendedartnyx` and `extendedartsnow`, extendedart's master
// of each letter RECOLOURED in the dress's regions — the older 'Extended Art
// (Regular)' pack's starfield through the accurate Frame mask, the accurate
// snow pack through the Frame, Rules, Title and Pinline masks — and the Nyx
// dress's crown band with the starfield strip (`extendedartnyxcrown`). The
// recipe, the band, the edges, the provenance and, where the published
// objects are on disk (FRAMES_BUILD_DIR, else .frames-build; CI fetches
// them), their pixels: the extended frame's alpha and black type bar byte
// for byte. Card Conjurer's files never enter git. (The templates, the
// profiles, the follow and the import: tests/unit/creator/
// extended-nyx-snow-frame.test.ts.)
// ---------------------------------------------------------------------------

type Layer = { src: string; mask?: string; right?: string; ramp?: number[]; recolour?: true; at?: unknown };
const templates = CC_TEMPLATES as unknown as Record<string, { colors: Record<string, Layer[]>; plates?: unknown }>;
const PAIRS = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"];
const SNOW = "img/frames/m15/new/snow";
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
type Entry = { sha256: string; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const SOURCES = sourcesJson as Record<string, { commit?: string; colors?: Record<string, string[]>; sourceFiles?: string[]; notes?: string[] }>;

function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
async function rgba(bytes: Buffer) {
  const { data } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return data;
}
const recoloured = (src: string, mask: string) => ({ src, mask, recolour: true, opacity: undefined, lumaRamp: undefined });

describe("the recipe", () => {
  it("Nyx: extendedart's file of each letter with the older pack's starfield laid into its FRAME field only — c the artifact starfield", () => {
    const nyx = templates.extendedartnyx;
    expect(EXTENDED_NYX).toBe("img/frames/extended/regular/nyx");
    expect(Object.keys(nyx.colors).sort()).toEqual([...["b", "c", "g", "m", "r", "u", "w"], ...PAIRS].sort());
    for (const key of ["w", "u", "b", "r", "g", "m", "c"]) {
      const letter = key === "c" ? "a" : key;
      expect(nyx.colors[key], key).toEqual([{ src: extendedFrameFile(letter) }, recoloured(`${EXTENDED_NYX}/${letter}.png`, EXTENDED_MASK.frame)]);
    }
    // No hybrid dress (no hybrid extended Nyx card is printed) and no
    // plates of its own (M15's, as m15nyx's).
    for (const pair of PAIRS) {
      expect(nyx.colors[`${pair}-h`], pair).toBeUndefined();
      // The gold-split pair: extendedart's own pair recipe, then the GOLD
      // starfield in the frame field.
      expect(nyx.colors[pair], pair).toEqual([...extendedPairLayers(pair, "split", "m15"), recoloured(`${EXTENDED_NYX}/m.png`, EXTENDED_MASK.frame)]);
    }
    expect(nyx.plates).toBeUndefined();
  });

  it("snow: extendedart's file of each letter recoloured by the accurate snow pack through the Frame, Rules, Title and extended Pinline masks — never the Type mask (the bar's band is the extended file again)", () => {
    const snow = templates.extendedartsnow;
    expect(Object.keys(snow.colors).sort()).toEqual(["b", "c", "g", "m", "r", "u", "w"]);
    for (const key of ["w", "u", "b", "r", "g", "m", "c"]) {
      const letter = key === "c" ? "a" : key;
      expect(snow.colors[key], key).toEqual([
        { src: extendedFrameFile(letter) },
        ...[EXTENDED_MASK.frame, EXTENDED_MASK.rules, EXTENDED_MASK.title, EXTENDED_MASK.pinline].map((mask) => recoloured(`${SNOW}/${letter}.png`, mask)),
        // …and the extended file laid back IN PLACE over the type bar's whole
        // band: the Type mask grown up and down past the downscale's reach.
        { src: extendedFrameFile(letter), mask: EXTENDED_MASK.type, replace: true, maskDilateRows: EXTENDED_SNOW_TYPE_BAND_DILATE },
      ]);
      // The snow pack never reaches the bar: no recolour through the Type
      // mask, and the one layer that reads it is the extended file itself.
      expect(snow.colors[key].some((l) => l.mask === EXTENDED_MASK.type && "recolour" in l && l.recolour), key).toBe(false);
      expect(snow.colors[key].filter((l) => l.mask === EXTENDED_MASK.type).map((l) => l.src), key).toEqual([extendedFrameFile(letter)]);
    }
    expect(snow.plates).toBeUndefined();
  });
});

describe("the type bar band's mask", () => {
  it("grows a mask's alpha up and down by whole rows, never sideways, colour untouched", () => {
    const w = 3;
    const h = 9;
    const mask = Buffer.alloc(w * h * 4);
    const at = (x: number, y: number) => (y * w + x) * 4;
    mask[at(1, 4) + 3] = 200;
    mask[at(1, 4)] = 7;
    const out = dilateMaskRows(mask, w, h, 2);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) expect(out[at(x, y) + 3], `${x},${y}`).toBe(x === 1 && y >= 2 && y <= 6 ? 200 : 0);
    }
    expect(out[at(1, 4)]).toBe(7);
    expect(mask[at(1, 2) + 3]).toBe(0);
    expect(() => dilateMaskRows(mask, w, h, 0)).toThrow();
    // The reach: the downscale's Lanczos 3 at 1500 / 2010 reads ±4 pack rows.
    expect(EXTENDED_SNOW_TYPE_BAND_DILATE).toBeGreaterThanOrEqual(Math.ceil(3 / (1500 / 2010)));
  });
});

describe("the Nyx crown band", () => {
  it("is the extended crown's recipe with the older Nyx strip between the crown and the outline, keyed as the slot", () => {
    const def = (CC_OVERLAY_BANDS as unknown as Record<string, { band: unknown; keys: string[]; layers: (key: string) => Layer[] }>).extendedartnyxcrown;
    expect(def.band).toBe(EXTENDED_NYX_CROWN_BAND);
    expect([...def.keys]).toEqual([...EXTENDED_NYX_CROWN.keys]);
    expect(EXTENDED_NYX_CROWN.rect).toEqual(EXTENDED_CROWN.rect);
    expect(EXTENDED_NYX_CROWN.assetPathTemplate).toBe("/frames/extendedartnyxcrown/{key}.png");
    expect(EXTENDED_NYX_CROWN_BAND).toMatchObject({ cover: EXTENDED_CROWN_BAND.cover, crown: EXTENDED_CROWN_BAND.crown, outline: EXTENDED_CROWN_BAND.outline, rows: 260 });
    // CC's 'Inner Crown' bounds on the extended frame: 1008 × 50 at (246, 50), 1:1.
    expect(EXTENDED_NYX_CROWN_BAND.inner).toEqual({ leftPct: 16.4, topPct: 2.39, widthPct: 67.2, heightPct: 2.39 });
    // A colourless card's crown is extended art's grey C crown, no strip
    // (owner Round 67): no `a` key, and `c` is extendedcrown/c's own layers.
    expect(EXTENDED_NYX_CROWN_BAND.keys).not.toContain("a");
    expect(extendedNyxCrownLayers("c")).toEqual(extendedCrownLayers("c"));
    for (const key of ["w", "m"]) {
      const layers = extendedNyxCrownLayers(key);
      const plain = extendedCrownLayers(key);
      expect(layers.map((l) => l.src), key).toEqual([
        BORDERLESS_CROWN.eraseSrc,
        `img/frames/m15/crowns/m15Crown${key.toUpperCase()}Floating.png`,
        `img/frames/m15/innerCrowns/m15InnerCrown${key.toUpperCase()}Nyx.png`,
        BORDERLESS_CROWN.outlineSrc,
      ]);
      // The cover, the crown and the outline exactly where extendedcrown's are.
      expect([layers[0], layers[1], layers[3]].map((l) => l.at)).toEqual(plain.map((l) => (l as unknown as Layer).at));
    }
    const pair = extendedNyxCrownLayers("gw");
    expect(pair[1]).toMatchObject({ src: "img/frames/m15/crowns/m15CrownGFloating.png", right: "img/frames/m15/crowns/m15CrownWFloating.png", ramp: [...BORDERLESS_CROWN.ramp] });
    expect(pair[2]).toMatchObject({ src: "img/frames/m15/innerCrowns/m15InnerCrownGNyx.png", right: "img/frames/m15/innerCrowns/m15InnerCrownWNyx.png", ramp: [...BORDERLESS_CROWN.ramp] });
    expect(() => extendedNyxCrownLayers("a")).toThrow();
  });
});

describe("the edge contract", () => {
  it("is extendedart's: the alpha is the extended file's", () => {
    for (const t of ["extendedartnyx", "extendedartsnow"] as const) expect(EDGE_CONTRACTS[t], t).toEqual(EDGE_CONTRACTS.extendedart);
  });
});

describe("the provenance", () => {
  it("names the pinned commit and every key for every new folder", () => {
    for (const folder of ["extendedartnyx", "extendedartsnow", "extendedartnyxcrown"]) {
      const entry = SOURCES[folder];
      expect(entry, folder).toBeDefined();
      expect(entry.commit, folder).toBe(CC_COMMIT);
    }
    expect(Object.keys(SOURCES.extendedartnyx.colors ?? {})).toHaveLength(17);
    expect(Object.keys(SOURCES.extendedartsnow.colors ?? {})).toHaveLength(7);
    expect(Object.keys(SOURCES.extendedartnyxcrown.colors ?? {})).toHaveLength(17);
  });
});

// The published objects, read where they are on disk at the manifest's sha256.
describe("the published masters", () => {
  const NYX = ["w", "u", "b", "r", "g", "c", "m", ...PAIRS];
  const SNOWKEYS = ["w", "u", "b", "r", "g", "c", "m"];
  const base = (key: string) => (key === "c" ? "a" : key);

  it("every master and crown band is in the manifest at its size, with its WebP — 82 objects", () => {
    for (const key of NYX) expect(MANIFEST[`extendedartnyx/${key}.png`], key).toMatchObject({ width: 1500, height: 2100 });
    for (const key of SNOWKEYS) expect(MANIFEST[`extendedartsnow/${key}.png`], key).toMatchObject({ width: 1500, height: 2100 });
    for (const key of EXTENDED_NYX_CROWN.keys) expect(MANIFEST[`extendedartnyxcrown/${key}.png`], key).toMatchObject({ width: 1500, height: 260 });
    const added = Object.keys(MANIFEST).filter((k) => /^extendedart(nyx|snow|nyxcrown)\//.test(k));
    for (const rel of added.filter((k) => k.endsWith(".png"))) expect(MANIFEST[rel.replace(/\.png$/, ".webp")], rel).toBeDefined();
    expect(added).toHaveLength(82);
    // No plates of their own (M15's / m15snow's); the colourless crown is
    // extendedcrown/c's bytes under the Nyx band's name (owner Round 67).
    expect(added.filter((k) => k.includes("/pt/"))).toEqual([]);
    expect(MANIFEST["extendedartnyxcrown/a.png"]).toBeUndefined();
    for (const ext of ["png", "webp"]) expect(MANIFEST[`extendedartnyxcrown/c.${ext}`]?.sha256, ext).toBe(MANIFEST[`extendedcrown/c.${ext}`]?.sha256);
  });

  it("each master's alpha is the extended master's of its letter, byte for byte — the art still runs to the side edges", async () => {
    let checked = 0;
    for (const [template, keys] of [["extendedartnyx", NYX], ["extendedartsnow", SNOWKEYS]] as const) {
      for (const key of keys) {
        const mine = published(`${template}/${key}.png`);
        const twin = published(`extendedart/${base(key)}.png`);
        if (!mine || !twin) continue;
        const a = await rgba(mine);
        const b = await rgba(twin);
        let differ = 0;
        for (let p = 3; p < a.length; p += 4) if (a[p] !== b[p]) differ += 1;
        expect(differ, `${template}/${key}`).toBe(0);
        checked += 1;
      }
    }
    if (checked === 0) console.warn("extended-nyx-snow: no published master on disk (FRAMES_BUILD_DIR) — pixel checks skipped");
  });

  it("the type bar's black face is extendedart's in both dresses", async () => {
    const region = (data: Buffer, y0: number, y1: number, x0: number, x1: number) => {
      const out: number[] = [];
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) out.push((y * 1500 + x) * 4);
      return out;
    };
    const maxDiff = (a: Buffer, b: Buffer, at: number[]) => Math.max(...at.map((o) => Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2])));
    for (const key of ["w", "b", "g"]) {
      const nyx = published(`extendedartnyx/${key}.png`);
      const snow = published(`extendedartsnow/${key}.png`);
      const twin = published(`extendedart/${key}.png`);
      if (!nyx || !snow || !twin) continue;
      const [n, s, e] = [await rgba(nyx), await rgba(snow), await rgba(twin)];
      // The type bar's black face (rows 1230–1280) and, for the Nyx dress,
      // the title bar's paper and the box's paper: untouched.
      expect(maxDiff(n, e, region(e, 1230, 1280, 300, 1200)), `nyx ${key} type bar`).toBe(0);
      expect(maxDiff(s, e, region(e, 1230, 1280, 300, 1200)), `snow ${key} type bar`).toBe(0);
    }
  });

  it("the snow type bar's WHOLE band is extendedart's, every channel of every pixel — its edge rows and the pinline ring round it included, only the frame field beside its caps the snow's", async () => {
    let checked = 0;
    for (const key of ["w", "u", "b", "r", "g", "c", "m"]) {
      const snow = published(`extendedartsnow/${key}.png`);
      const twin = published(`extendedart/${key === "c" ? "a" : key}.png`);
      if (!snow || !twin) continue;
      const [s, e] = [await rgba(snow), await rgba(twin)];
      // Rows 1176–1309: the bar (1178–1307 with its anti-aliased edges, the
      // Type mask's 1180.6–1304.5) and a row of air either side; x 100–1400:
      // inside its rounded caps (the Type mask's 85.8–1414.9).
      const differ: string[] = [];
      for (let y = 1176; y < 1310; y += 1) {
        for (let x = 100; x < 1400; x += 1) {
          const o = (y * 1500 + x) * 4;
          if (s[o] !== e[o] || s[o + 1] !== e[o + 1] || s[o + 2] !== e[o + 2] || s[o + 3] !== e[o + 3]) differ.push(`${x},${y}`);
        }
      }
      expect(differ.slice(0, 5), `snow ${key}: ${differ.length} pixels of the bar's band differ`).toEqual([]);
      // Beside the caps the frame field is the snow pack's (the dress).
      let field = 0;
      for (let y = 1200; y < 1290; y += 1) for (let x = 60; x < 84; x += 1) if (s[(y * 1500 + x) * 4] !== e[(y * 1500 + x) * 4]) field += 1;
      expect(field, `snow ${key} field beside the cap`).toBeGreaterThan(100);
      checked += 1;
    }
    if (checked === 0) console.warn("extended-nyx-snow: no published master on disk (FRAMES_BUILD_DIR) — the type bar's band skipped");
  });

  it("the Nyx frame field stays the dress (the bars and box above are its twin's)", async () => {
    const region = (data: Buffer, y0: number, y1: number, x0: number, x1: number) => {
      const out: number[] = [];
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) out.push((y * 1500 + x) * 4);
      return out;
    };
    const maxDiff = (a: Buffer, b: Buffer, at: number[]) => Math.max(...at.map((o) => Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2])));
    const meanDiff = (a: Buffer, b: Buffer, at: number[]) => at.reduce((s, o) => s + Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2]), 0) / at.length / 3;
    for (const key of ["w", "b", "g"]) {
      const nyx = published(`extendedartnyx/${key}.png`);
      const snow = published(`extendedartsnow/${key}.png`);
      const twin = published(`extendedart/${key}.png`);
      if (!nyx || !snow || !twin) continue;
      const [n, s, e] = [await rgba(nyx), await rgba(snow), await rgba(twin)];
      expect(maxDiff(n, e, region(e, 120, 190, 300, 1200)), `nyx ${key} title bar`).toBe(0);
      expect(maxDiff(n, e, region(e, 1400, 1800, 300, 1200)), `nyx ${key} box`).toBe(0);
      // The frame field beside the box (x 60–88 at row 1600) is the dress.
      expect(meanDiff(n, e, region(e, 1350, 1850, 60, 88)), `nyx ${key} field`).toBeGreaterThan(10);
      expect(meanDiff(s, e, region(e, 1350, 1850, 60, 88)), `snow ${key} field`).toBeGreaterThan(10);
      // …and the snow box is the snow pack's.
      expect(meanDiff(s, e, region(e, 1400, 1800, 300, 1200)), `snow ${key} box`).toBeGreaterThan(3);
    }
  });

  it("the Nyx crown band is extendedcrown's but for the starfield strip", async () => {
    for (const key of ["w", "g", "gw"]) {
      const mine = published(`extendedartnyxcrown/${key}.png`);
      const plain = published(`extendedcrown/${key}.png`);
      if (!mine || !plain) continue;
      const [a, b] = [await rgba(mine), await rgba(plain)];
      let outside = 0;
      let inside = 0;
      for (let y = 0; y < 260; y += 1) {
        for (let x = 0; x < 1500; x += 1) {
          const o = (y * 1500 + x) * 4;
          const d = Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2]) + Math.abs(a[o + 3] - b[o + 3]);
          if (!d) continue;
          // The strip's box (246, 50, 1008 × 50), its anti-aliased edge included.
          if (x >= 244 && x < 1256 && y >= 48 && y < 102) inside += 1;
          else outside += 1;
        }
      }
      expect(outside, key).toBe(0);
      expect(inside, key).toBeGreaterThan(1000);
    }
  });

  it("every WebP's alpha is its PNG's", async () => {
    for (const rel of ["extendedartnyx/w.png", "extendedartnyx/gw.png", "extendedartsnow/u.png", "extendedartnyxcrown/c.png"]) {
      const png = published(rel);
      const webp = published(rel.replace(/\.png$/, ".webp"));
      if (!png || !webp) continue;
      const a = await rgba(png);
      const b = await rgba(webp);
      let differ = 0;
      for (let p = 3; p < a.length; p += 4) if (a[p] !== b[p]) differ += 1;
      expect(differ, rel).toBe(0);
    }
  });
});
