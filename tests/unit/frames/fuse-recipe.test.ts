import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import sourcesJson from "@/lib/cards/frame-sources.json";
import { FUSE_BAR_FADE_SLOTS, SPLIT_PART_SEAM } from "@/lib/cards/template-layout";
import {
  CC_TEMPLATES,
  COLORS,
  FUSE_BAR_FADE,
  FUSE_HALF_RECUT,
  SPLIT_HALF_RECUT,
  builtColors,
  cutFuseBarFade,
  describeBlockShift,
  fuseBarFadeBox,
  fuseBarFadeFindings,
  fuseBarFadeShare,
  outputSizeOf,
  shiftBlocksRgba8,
  spineOf,
} from "@/scripts/lib/cc-frames.mjs";
import { bucketMaster, haveBucketMasters } from "@/tests/stubs/bucket-masters";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse — the split frame's fuse dress in the CC importer
// (scripts/lib/cc-frames.mjs CC_TEMPLATES.fuse, scripts/import-cc-frames.mjs):
//   • Card Conjurer's 'Fuse' pack turned as split's, its halves moved by
//     split's two blocks (FUSE_HALF_RECUT) with the spine RESAMPLED row by
//     row (`resampleZones`): the pack's joined bars and fuse bar cross it;
//     a row of one colour across it comes out byte for byte the flat zone's;
//   • the fuse bar's fade pieces (FUSE_BAR_FADE): each key's master cut
//     beside the seam over the bar, its alpha × a linear ramp — two pieces
//     whose sum over two masters is the two lerped;
//   • the recipe held to the profile (the seam, the pieces' rects), the
//     provenance written down, and the published objects (the frames
//     bucket: FRAMES_BUILD_DIR, else .frames-build; CI fetches them).
// ---------------------------------------------------------------------------

type Def = (typeof CC_TEMPLATES)[keyof typeof CC_TEMPLATES] & Record<string, unknown>;
const fuse = CC_TEMPLATES.fuse as unknown as Def & { shift: typeof FUSE_HALF_RECUT; barFade: typeof FUSE_BAR_FADE };

/** A w × h RGBA image filled by `px(x, y)`. */
function image(w: number, h: number, px: (x: number, y: number) => readonly number[]): Buffer {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) buf.set(px(x, y), (y * w + x) * 4);
  return buf;
}
const at = (buf: Buffer, w: number, x: number, y: number) => Array.from(buf.subarray((y * w + x) * 4, (y * w + x) * 4 + 4));

describe("the fuse recipe (CC 'Fuse')", () => {
  it("is the pack's six frames turned as split's, `c` its artifact frame", () => {
    expect(fuse.orientation).toBe("landscape");
    expect(fuse.transform).toBe("rotate-cw");
    expect(fuse.pack).toBe("packFuse.js 'Fuse'");
    expect(outputSizeOf(fuse as never)).toEqual({ width: 2100, height: 1500 });
    expect(builtColors(fuse as never).sort()).toEqual([...COLORS].sort());
    const colors = fuse.colors as Record<string, { src: string }[]>;
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(colors[key]!.map((l) => l.src), key).toEqual([`img/frames/m15/split/fuse/${key}.png`]);
    expect(colors.c!.map((l) => l.src)).toEqual(["img/frames/m15/split/fuse/a.png"]);
    expect((fuse.notes as string[]).join(" ")).toMatch(/RENDER STAND-IN only/);
    for (const key of ["plates", "symbols", "shield", "strip", "ptCut", "recut", "recutUp", "halfMasks"]) expect(fuse[key], key).toBeUndefined();
  });

  it("moves split's two blocks, the spine resampled", () => {
    expect(fuse.shift).toBe(FUSE_HALF_RECUT);
    expect(FUSE_HALF_RECUT.blocks).toBe(SPLIT_HALF_RECUT.blocks);
    expect(FUSE_HALF_RECUT.resampleZones).toEqual([1]);
    // The spine: 1082–1117 in the pack, 1071–1114 on the master — the seam
    // (x 1092) inside it.
    expect(spineOf(FUSE_HALF_RECUT)).toEqual({ pack: { x0: 1082, x1: 1118 }, master: { x0: 1071, x1: 1115 } });
    const seam = Math.round((SPLIT_PART_SEAM.atPct / 100) * 2100);
    expect(seam).toBe(FUSE_BAR_FADE.seamX);
    expect(seam > 1071 && seam < 1114).toBe(true);
    // Split's own recipe asks for no resample (its 14 objects rebuild byte
    // for byte), and its provenance says so.
    expect((SPLIT_HALF_RECUT as { resampleZones?: unknown }).resampleZones).toBeUndefined();
    expect(describeBlockShift(SPLIT_HALF_RECUT, 2100, 1500).lossless).toMatch(/no resample, no blend/);
  });
});

describe("shiftBlocksRgba8's resampled zones", () => {
  // 12 × 3: a left block (2–5), a zone (6–7), a right block (8–10).
  const spec = { axis: "x" as const, blocks: [{ from: 2, to: 6, by: -1 }, { from: 8, to: 11, by: 0 }] };
  const W = 12;
  const H = 3;
  // Row 0 flat black across the zone; row 1 a ramp across it; row 2 flat red.
  const src = image(W, H, (x, y) => (y === 1 && x >= 6 && x < 8 ? [x === 6 ? 10 : 200, 20, 30, 255] : y === 2 ? [200, 0, 0, 255] : [0, 0, 0, 255]));

  it("refuses a non-flat zone that isn't listed — and names no zone that doesn't exist", () => {
    expect(() => shiftBlocksRgba8(src, W, H, spec)).toThrow(/is not flat/);
    expect(() => shiftBlocksRgba8(src, W, H, { ...spec, resampleZones: [7] })).toThrow(/no zone 7/);
  });

  it("stretches the zone row by row; a row of one colour comes out that colour, byte for byte", () => {
    const out = shiftBlocksRgba8(src, W, H, { ...spec, resampleZones: [1] });
    // The zone 6–7 (2 px) becomes 5–7 (3 px): the left block moved 1 left.
    for (const x of [5, 6, 7]) {
      expect(at(out, W, x, 0), `black ${x}`).toEqual([0, 0, 0, 255]);
      expect(at(out, W, x, 2), `red ${x}`).toEqual([200, 0, 0, 255]);
    }
    // The ramp row: its ends kept in order, the middle between them.
    const row = [5, 6, 7].map((x) => at(out, W, x, 1)[0]!);
    expect(row[0]!).toBeLessThan(row[1]!);
    expect(row[1]!).toBeLessThan(row[2]!);
    // The blocks byte for byte.
    for (let y = 0; y < H; y += 1) {
      for (let x = 2; x < 6; x += 1) expect(at(out, W, x - 1, y)).toEqual(at(src, W, x, y));
      for (let x = 8; x < 11; x += 1) expect(at(out, W, x, y)).toEqual(at(src, W, x, y));
    }
  });

  it("is the flat zone's answer on an image whose zone is flat", () => {
    // (Every zone flat: the border columns 0–1, the spine 6–7 and 11.)
    const flat = image(W, H, (x, y) => (x < 2 || (x >= 6 && x < 8) || x >= 11 ? [0, 0, 0, 255] : [x * 10, y * 30, 7, 255]));
    expect(shiftBlocksRgba8(flat, W, H, { ...spec, resampleZones: [1] }).equals(shiftBlocksRgba8(flat, W, H, spec))).toBe(true);
  });

  it("writes the resampled zone into the provenance", () => {
    const told = describeBlockShift(FUSE_HALF_RECUT, 2100, 1500);
    expect(told.zones).toEqual(["columns 0–159 (flat) → 149 px", "columns 1082–1117 (resampled line by line) → 44 px", "columns 2041–2099 (flat) → 62 px"]);
    expect(told.lossless).toMatch(/Lanczos-3/);
  });
});

describe("the fuse bar's fade pieces (FUSE_BAR_FADE)", () => {
  it("are even boxes either side of the seam, over the bar's rows — the profile's rects", () => {
    expect(FUSE_BAR_FADE).toEqual({ seamX: 1092, x0: 1036, x1: 1148, y0: 1336, y1: 1444 });
    expect(fuseBarFadeBox(FUSE_BAR_FADE, "in")).toEqual({ x: 1036, y: 1336, width: 56, height: 108 });
    expect(fuseBarFadeBox(FUSE_BAR_FADE, "out")).toEqual({ x: 1092, y: 1336, width: 56, height: 108 });
    for (const [side, slot] of [["in", FUSE_BAR_FADE_SLOTS[0]!], ["out", FUSE_BAR_FADE_SLOTS[1]!]] as const) {
      const box = fuseBarFadeBox(FUSE_BAR_FADE, side);
      expect(slot.anatomy === "partBar" && slot.side).toBe(side);
      expect(slot.rect.leftPct * 21).toBeCloseTo(box.x, 9);
      expect(slot.rect.widthPct * 21).toBeCloseTo(box.width, 9);
      expect(slot.rect.topPct * 15).toBeCloseTo(box.y, 9);
      expect(slot.rect.heightPct * 15).toBeCloseTo(box.height, 9);
    }
  });

  it("ramp the alpha: in rising to ½ at the seam, out falling from it — the two always one", () => {
    for (let x = 1036; x < 1148; x += 1) expect(fuseBarFadeShare(FUSE_BAR_FADE, "in", x) + fuseBarFadeShare(FUSE_BAR_FADE, "out", x)).toBeCloseTo(1, 12);
    expect(fuseBarFadeShare(FUSE_BAR_FADE, "in", 1036)).toBeCloseTo(0.5 / 112, 12);
    expect(fuseBarFadeShare(FUSE_BAR_FADE, "in", 1091)).toBeCloseTo(55.5 / 112, 12);
    expect(fuseBarFadeShare(FUSE_BAR_FADE, "out", 1092)).toBeCloseTo(1 - 56.5 / 112, 12);
    expect(fuseBarFadeShare(FUSE_BAR_FADE, "out", 1147)).toBeCloseTo(0.5 / 112, 12);
  });

  it("over two opaque masters past the seam, the pieces read the two lerped", () => {
    const W = 2100;
    const H = 1500;
    const A = image(W, H, () => [200, 40, 20, 255]);
    const B = image(W, H, () => [20, 60, 220, 255]);
    const inB = cutFuseBarFade(B, W, H, FUSE_BAR_FADE, "in");
    const outA = cutFuseBarFade(A, W, H, FUSE_BAR_FADE, "out");
    expect(inB.box).toEqual(fuseBarFadeBox(FUSE_BAR_FADE, "in"));
    const over = (base: number[], piece: Buffer, w: number, px: number) => {
      const a = piece[px * 4 + 3]! / 255;
      return base.map((v, k) => (k < 3 ? v * (1 - a) + piece[px * 4 + k]! * a : 255));
    };
    for (const x of [1036, 1060, 1091, 1092, 1120, 1147]) {
      const t = fuseBarFadeShare(FUSE_BAR_FADE, "in", x);
      const lerp = [0, 1, 2].map((k) => [200, 40, 20][k]! * (1 - t) + [20, 60, 220][k]! * t);
      const drawn = x < 1092 ? over([200, 40, 20, 255], inB.piece, 56, x - 1036) : over([20, 60, 220, 255], outA.piece, 56, x - 1092);
      for (let k = 0; k < 3; k += 1) expect(Math.abs(drawn[k]! - lerp[k]!), `${x}`).toBeLessThanOrEqual(1);
    }
    expect(fuseBarFadeFindings(A, W, H, FUSE_BAR_FADE)).toEqual([]);
    const holed = Buffer.from(A);
    holed[(1400 * W + 1100) * 4 + 3] = 0;
    expect(fuseBarFadeFindings(holed, W, H, FUSE_BAR_FADE)).toEqual(["1 px of the bar's fade box (x 1036–1147, y 1336–1443) are not opaque"]);
  });
});

describe("provenance (lib/cards/frame-sources.json)", () => {
  const provenance = sourcesJson as Record<string, Record<string, unknown>>;
  it("records the recipe: its size, transform, block move with its resampled spine, the fade and the inputs", () => {
    expect(provenance.fuse).toMatchObject({
      source: "cardconjurer",
      pack: "packFuse.js 'Fuse'",
      output: "2100x1500, corners rounded to 64.5px, webp q90",
      orientation: "landscape",
      transform: "rotate-cw",
    });
    expect(provenance.fuse!.shift).toEqual(JSON.parse(JSON.stringify(describeBlockShift(FUSE_HALF_RECUT, 2100, 1500))));
    expect((provenance.fuse!.barFade as Record<string, unknown>).x0).toBe(1036);
    expect(provenance.fuse!.notes).toEqual(fuse.notes);
    expect(provenance.fuse!.halfMasks).toBeUndefined();
  });
});

describe("published to the frames bucket", () => {
  const manifest = manifestJson as { files: Record<string, { width: number; height: number; sha256: string }> };
  const keys = Object.keys(manifest.files).filter((key) => key.startsWith("fuse/"));

  it("lists the seven masters at 2100 × 1500 and the fourteen fade pieces at 56 × 108, each with its WebP — nothing else", () => {
    const masters = COLORS.flatMap((k) => [`fuse/${k}.png`, `fuse/${k}.webp`]);
    const pieces = ["in", "out"].flatMap((side) => COLORS.flatMap((k) => [`fuse/barfade/${side}/${k}.png`, `fuse/barfade/${side}/${k}.webp`]));
    expect([...keys].sort()).toEqual([...masters, ...pieces].sort());
    for (const key of masters) expect([manifest.files[key]!.width, manifest.files[key]!.height], key).toEqual([2100, 1500]);
    for (const key of pieces) expect([manifest.files[key]!.width, manifest.files[key]!.height], key).toEqual([56, 108]);
  });

  const KEYS = COLORS.flatMap((k) => [`fuse/${k}.png`, `split/${k}.png`, `fuse/barfade/in/${k}.png`, `fuse/barfade/out/${k}.png`]);
  it.skipIf(!haveBucketMasters(KEYS))("each master: split's black spine on every row but the joints' and the bar's, its pieces its own pixels ramped", async () => {
    for (const k of COLORS) {
      const raw = async (key: string) => (await sharp(bucketMaster(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;
      const master = await raw(`fuse/${k}.png`);
      const split = await raw(`split/${k}.png`);
      const W = 2100;
      const bands = [[133, 191], [829, 876], [1336, 1444]];
      const inBand = (y: number) => bands.some(([a, b]) => y >= a! && y < b!);
      // The spine on the master: 1071–1114 — black, as split's, outside the
      // three bands (corner rows aside, where the card's rounded corner
      // reaches nothing here).
      for (let y = 70; y < 1430; y += 7) {
        if (inBand(y) || (y >= 1320 && y < 1336)) continue;
        for (const x of [1071, 1080, 1092, 1100, 1114]) expect(at(master, W, x, y), `${k} ${x},${y}`).toEqual(at(split, W, x, y));
      }
      // …and the joints really cross it.
      expect(at(master, W, 1092, 160)).not.toEqual(at(split, W, 1092, 160));
      // The pieces: the master's colour, the alpha ramped.
      for (const side of ["in", "out"] as const) {
        const piece = await raw(`fuse/barfade/${side}/${k}.png`);
        const box = fuseBarFadeBox(FUSE_BAR_FADE, side);
        for (const [x, y] of [[0, 20], [27, 54], [55, 100]] as const) {
          const p = at(piece, box.width, x, y);
          const m = at(master, W, box.x + x, box.y + y);
          expect(p[3], `${k} ${side} ${x},${y}`).toBe(Math.round(m[3]! * fuseBarFadeShare(FUSE_BAR_FADE, side, box.x + x)));
          if (p[3]! > 0) expect(p.slice(0, 3), `${k} ${side} ${x},${y}`).toEqual(m.slice(0, 3));
        }
      }
    }
  }, 60_000);
});
