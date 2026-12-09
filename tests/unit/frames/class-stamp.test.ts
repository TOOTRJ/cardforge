import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CLASS_STAMP, buildClassNotch, classArchLiftAt } from "@/scripts/lib/class-stamp.mjs";
import { CLASS_ARCH_LIFT_PX, CLASS_HOLO_STAMP_OVAL, M15_HOLO_STAMP_OVAL } from "@/lib/cards/holo-stamp";
import { CLASS_HOLO_STAMP, getFrameProfile } from "@/lib/cards/template-layout";
import { resolveFrameOverlays } from "@/lib/cards/anatomy";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 2 — the holofoil stamp's notch on the Class and Case frames
// (owner decision 10a, 2026-12-04: an addition each card opts into):
//   • print does not arch the pinline here — the black border RISES into the
//     frame's foot over the oval (the arch: scripts/lib/class-stamp.mjs,
//     measured on 21 stamped prints; the app's copy in lib/cards/
//     holo-stamp.ts);
//   • ONE piece for every master — black, each pixel's alpha the share the
//     risen border covers — so every colour and pair maps onto `k`;
//   • the oval 6 px above M15's.
// The published piece is read where it is on disk (FRAMES_BUILD_DIR, else
// .frames-build; CI fetches it).
// ---------------------------------------------------------------------------

type Entry = { sha256: string };
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  if (!MANIFEST[rel] || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === MANIFEST[rel].sha256 ? bytes : null;
}
const KEYS = ["w", "u", "b", "r", "g", "m", "c"];
const PAIRS = ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"];

describe("the arch and the slot", () => {
  it("holds the build's arch and the app's copy equal, and the slot's rect to the piece's box", () => {
    expect([...CLASS_STAMP.lift]).toEqual([...CLASS_ARCH_LIFT_PX]);
    const { box } = CLASS_STAMP;
    expect(CLASS_HOLO_STAMP.rect.leftPct).toBeCloseTo((box.x / 1500) * 100, 9);
    expect(CLASS_HOLO_STAMP.rect.topPct).toBeCloseTo((box.y / 2100) * 100, 9);
    expect(CLASS_HOLO_STAMP.rect.widthPct).toBeCloseTo((box.width / 1500) * 100, 9);
    expect(CLASS_HOLO_STAMP.rect.heightPct).toBeCloseTo((box.height / 2100) * 100, 9);
    // Even px: the 750 bake halves it exactly.
    for (const v of [box.x, box.y, box.width, box.height]) expect(v % 2).toBe(0);
  });

  it("rises from |x − 750| = 66 to the strip's whole height at the centre, symmetric", () => {
    expect(classArchLiftAt(749)).toBeCloseTo(17, 1);
    expect(classArchLiftAt(750 + 30)).toBeGreaterThan(13.5);
    expect(classArchLiftAt(750 + 50)).toBeGreaterThan(7.5);
    expect(classArchLiftAt(750 + 69)).toBe(0);
    for (let d = 0; d < 70; d += 1) expect(classArchLiftAt(750 + d), `${d}`).toBeCloseTo(classArchLiftAt(749 - d), 9);
  });

  it("puts the oval 6 px above M15's, the same ellipse", () => {
    expect(CLASS_HOLO_STAMP_OVAL.topPct).toBeCloseTo(M15_HOLO_STAMP_OVAL.topPct - (6 / 2100) * 100, 9);
    expect(CLASS_HOLO_STAMP_OVAL.leftPct).toBe(M15_HOLO_STAMP_OVAL.leftPct);
    expect(CLASS_HOLO_STAMP_OVAL.widthPct).toBe(M15_HOLO_STAMP_OVAL.widthPct);
    expect(CLASS_HOLO_STAMP_OVAL.heightPct).toBe(M15_HOLO_STAMP_OVAL.heightPct);
    const slot = CLASS_HOLO_STAMP;
    if (slot.anatomy !== "holoStamp") throw new Error("CLASS_HOLO_STAMP is not a holoStamp slot");
    expect(slot.stamp.oval).toBe(CLASS_HOLO_STAMP_OVAL);
    expect(slot.stamp.shape).toBe("oval");
  });

  it("is declared on both frames (and their textured looks, PR 3), every colour and the Class's pairs drawing the one piece", () => {
    for (const template of ["class", "case", "classnyx", "casenyx"] as const) {
      expect(getFrameProfile(template).overlays).toEqual([CLASS_HOLO_STAMP]);
      for (const key of KEYS) {
        const drawn = resolveFrameOverlays(getFrameProfile(template), { stamp: "oval" }, { colorKey: key, rarity: "common" } as never);
        expect(drawn.map((o) => o.path), `${template} ${key}`).toEqual(["/frames/classholostamp/k.png"]);
      }
      // "auto": a rare or a mythic.
      expect(resolveFrameOverlays(getFrameProfile(template), { stamp: "auto" }, { colorKey: "w", rarity: "rare" } as never)).toHaveLength(1);
      expect(resolveFrameOverlays(getFrameProfile(template), { stamp: "auto" }, { colorKey: "w", rarity: "uncommon" } as never)).toHaveLength(0);
    }
    for (const pair of PAIRS) {
      const [a, b] = pair.split("");
      const names: Record<string, string> = { w: "white", u: "blue", b: "black", r: "red", g: "green" };
      const drawn = resolveFrameOverlays(getFrameProfile("class"), { stamp: "oval", twoColor: true }, { colorKey: "m", colors: [names[a!], names[b!]], rarity: "rare" } as never);
      expect(drawn.map((o) => o.path), pair).toEqual(["/frames/classholostamp/k.png"]);
    }
  });
});

describe("the piece", () => {
  it("is black, its alpha the risen border's share of each pixel, and nothing outside its box", () => {
    const { piece, outside } = buildClassNotch();
    expect(outside).toBe(0);
    const { box, barTop } = CLASS_STAMP;
    for (let i = 0; i < box.width * box.height; i += 1) expect([piece[i * 4]!, piece[i * 4 + 1]!, piece[i * 4 + 2]!]).toEqual([0, 0, 0]);
    // The centre column: clear above the risen edge (1916), solid to the border.
    const col = (x: number) => Array.from({ length: box.height }, (_, y) => piece[(y * box.width + (x - box.x)) * 4 + 3]!);
    const centre = col(750);
    expect(centre.slice(0, 1916 - box.y)).toEqual(new Array(1916 - box.y).fill(0));
    expect(centre.slice(1916 - box.y, barTop - box.y)).toEqual(new Array(barTop - 1916).fill(255));
    // The feet stand on the border: the outermost columns are clear.
    expect(col(box.x).every((a) => a === 0)).toBe(true);
    expect(col(box.x + box.width - 1).every((a) => a === 0)).toBe(true);
  });

  it.skipIf(!published("classholostamp/k.png"))("is published as built, and its provenance names our own recipe", async () => {
    const { piece } = buildClassNotch();
    const { data, info } = await sharp(published("classholostamp/k.png")!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([CLASS_STAMP.box.width, CLASS_STAMP.box.height]);
    expect(Buffer.compare(Buffer.from(data), piece)).toBe(0);
    const p = (sourcesJson as unknown as Record<string, { source: string; converter: string; sourceFiles: string[] }>).classholostamp;
    expect(p.source).toBe("pipglyph");
    expect(p.converter).toBe("scripts/build-class-stamp.mjs");
    // …the textured looks' masters too (TODO 4.5e PR 3: the same piece over
    // the starfield foot, the see-through Case's veil).
    expect(p.sourceFiles).toEqual([...[...KEYS.flatMap((k) => [`class/${k}.png`, `case/${k}.png`, `classnyx/${k}.png`, `casenyx/${k}.png`]), ...PAIRS.map((pair) => `class/${pair}.png`)].sort()]);
  });

  it.skipIf(!published("class/w.png") || !published("class/rg.png"))("over a master, is that master's black border risen and nothing else", async () => {
    const { piece } = buildClassNotch();
    const { box, barTop } = CLASS_STAMP;
    for (const rel of ["class/w.png", "case/u.png", "class/rg.png"]) {
      const { data } = await sharp(published(rel)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let y = box.y; y < box.y + box.height; y += 1) {
        for (let x = box.x; x < box.x + box.width; x += 1) {
          const a = piece[((y - box.y) * box.width + (x - box.x)) * 4 + 3]! / 255;
          const o = (y * 1500 + x) * 4;
          // Composited: the master darkened by the piece's alpha.
          for (let c = 0; c < 3; c += 1) {
            const out = data[o + c]! * (1 - a);
            expect(out).toBeLessThanOrEqual(data[o + c]!);
          }
          // Where the border already is, the piece is clear.
          if (y >= barTop) expect(a).toBe(0);
        }
        // Row barTop is the black border on every master.
      }
      for (let x = box.x; x < box.x + box.width; x += 1) expect(data[(barTop * 1500 + x) * 4]!, `${rel} ${x}`).toBeLessThanOrEqual(8);
    }
  });
});
