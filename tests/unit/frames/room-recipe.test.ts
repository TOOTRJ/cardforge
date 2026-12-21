import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import { ROOM_ART_RECT, ROOM_DOOR_DX_PX, ROOM_PART_SEAM, getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { BOX_PRINT, ROOM_HAIRLINE, ROOM_RECIPE as R } from "@/scripts/lib/room-2024.mjs";

// ---------------------------------------------------------------------------
// TODO 4.27 — the Room frame's masters are PipGlyph's own derivation
// (scripts/build-room-frames.mjs) of the published split masters, every
// number DATA in scripts/lib/room-2024.mjs, measured on print. This holds the
// recipe, the profile the renderers read and the published objects together:
//   • every text slot sits on the piece of the master it is printed on (the
//     doors' names on their bars, the type line on the shared bar, the
//     reminder in the band, each door's text in its box), and the art slot
//     spans the window and the translucent bar and band;
//   • the door seam lies in the gutter the recipe keeps black;
//   • provenance names every source the run reads, and the bucket holds a
//     PNG and a WebP of every key at 2100 × 1500;
//   • on the real masters (FRAMES_BUILD_DIR at the manifest's sha256): the
//     window is clear across the gutter, the bar's and the band's faces
//     translucent at the recipe's alpha, the bodies and the gutter opaque;
//     the left border black to 153 on every row (layout v84: no hairline).
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as Record<string, { source: string; converter: string; colors: Record<string, string[]>; sourceFiles: string[] }>;
const W = 2100;
const H = 1500;
const px = (rect: Rect) => ({ x0: (rect.leftPct * W) / 100, x1: ((rect.leftPct + rect.widthPct) * W) / 100, y0: (rect.topPct * H) / 100, y1: ((rect.topPct + rect.heightPct) * H) / 100 });
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  const entry = MANIFEST[rel];
  if (!entry || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === entry.sha256 ? bytes : null;
}
const KEYS = R.keys as readonly string[];
const haveMasters = KEYS.every((k) => published(`room/${k}.png`) !== null);

describe("the Room recipe", () => {
  const room = getFrameProfile("room");

  it("moves the left body's soft edge with the body — no hairline left in the border (layout v84)", () => {
    // split's left body starts on column 149 (its soft edge): the border's
    // unmoved pixels must end before it, or that column stays behind while
    // the body moves leftDx px right.
    expect(R.outerBorder.left).toBe(ROOM_HAIRLINE.x);
    expect(R.halves.leftDx).toBe(5);
    // From there the left half reads split's column x − leftDx: black to 153,
    // the body's soft edge on 154 (print's: black to 151–152, the body from
    // 152–157).
    expect(ROOM_HAIRLINE.blackTo).toBe(R.outerBorder.left + R.halves.leftDx - 1);
    expect(ROOM_HAIRLINE.rows).toEqual([72, 1270]);
  });

  it("builds the seven keys from the published split masters", () => {
    expect(KEYS).toEqual(["w", "u", "b", "r", "g", "m", "c"]);
    for (const key of KEYS) {
      expect(MANIFEST[`split/${key}.png`], key).toBeDefined();
      expect(MANIFEST[`room/${key}.png`], key).toMatchObject({ width: W, height: H });
      expect(MANIFEST[`room/${key}.webp`], key).toMatchObject({ width: W, height: H });
    }
    // Print shows the five colours alone: gold and colourless keep the pack's paper.
    expect(Object.keys(BOX_PRINT).sort()).toEqual(["b", "g", "r", "u", "w"]);
    const prov = PROVENANCE.room;
    expect(prov.source).toBe("pipglyph");
    expect(prov.converter).toBe("scripts/build-room-frames.mjs");
    expect(prov.sourceFiles).toEqual(KEYS.map((k) => `split/${k}.png`).sort());
    expect(Object.keys(prov.colors).sort()).toEqual([...KEYS].sort());
  });

  it("prints every text where the master paints its piece", () => {
    const within = (inner: ReturnType<typeof px>, outer: { x0: number; x1: number; y0: number; y1: number }, what: string) => {
      expect(inner.x0, `${what} left`).toBeGreaterThanOrEqual(outer.x0);
      expect(inner.x1, `${what} right`).toBeLessThanOrEqual(outer.x1);
      expect(inner.y0, `${what} top`).toBeGreaterThanOrEqual(outer.y0);
      expect(inner.y1, `${what} bottom`).toBeLessThanOrEqual(outer.y1);
    };
    // The name bars' faces (print 74–186), each door's.
    within(px(room.title.rect), { x0: 190, x1: 1045, y0: 70, y1: 190 }, "the left door's name");
    within(px(room.secondFace!.title.rect), { x0: 1150, x1: 2005, y0: 70, y1: 190 }, "the right door's name");
    // The shared type bar's face (812–886), the band (912–1029).
    within(px(room.type.rect), { x0: 190, x1: 2003, y0: R.typeBar.insideRows[0], y1: R.typeBar.insideRows[1] + 3 }, "the type line");
    within(px(room.reminderBand!.rules.rect), { x0: R.band.x0, x1: R.band.x1, y0: R.band.body.rows[0], y1: R.band.body.rows[1] }, "the reminder");
    // Each door's text inside its box's paper.
    const [left, right] = R.boxes.paper.cols;
    const rows = { y0: R.boxes.paper.rows[0], y1: R.boxes.paper.rows[1] };
    within(px(room.rules.rect), { x0: left[0], x1: left[1] + 1, ...rows }, "the left door's text");
    within(px(room.secondFace!.rules.rect), { x0: right[0], x1: right[1] + 1, ...rows }, "the right door's text");
    // The doors' slots are one door's apart.
    expect((room.secondFace!.title.rect.leftPct - room.title.rect.leftPct) * 21).toBeCloseTo(ROOM_DOOR_DX_PX, 6);
    // The art slot spans the window and the translucent bar and band.
    const art = px(ROOM_ART_RECT);
    expect(art.x0).toBeLessThanOrEqual(R.window.x0);
    expect(art.x1).toBeGreaterThanOrEqual(R.window.x1);
    expect(art.y0).toBeLessThanOrEqual(R.window.y0);
    expect(art.y1).toBeGreaterThan(R.band.body.rows[1]);
    // The doors' colour seam runs through the gutter the halves split at.
    expect((ROOM_PART_SEAM.atPct / 100) * W).toBe(R.halves.seamX);
    expect(R.halves.seamX).toBeGreaterThan(R.boxes.gutterCols[0]);
    expect(R.halves.seamX).toBeLessThan(R.boxes.gutterCols[1]);
  });

  it.skipIf(!haveMasters)("on the published masters: one clear window, the bar and band translucent, the bodies and the gutter opaque", async () => {
    const barAlpha = (y: number) => {
      const rows = Object.keys(R.typeBar.overlay).map(Number).sort((a, b) => a - b);
      const below = rows.filter((r) => r <= y).pop()!;
      return (R.typeBar.overlay as unknown as Record<number, [number, number]>)[below]![0];
    };
    for (const key of KEYS) {
      const { data } = await sharp(published(`room/${key}.png`)!).raw().toBuffer({ resolveWithObject: true });
      const alpha = (x: number, y: number) => data[(y * W + x) * 4 + 3]!;
      // The window across both doors and the gutter.
      for (const x of [300, 1096, 1900]) expect(alpha(x, 500), `${key} window at ${x}`).toBe(0);
      // The bar's face: the recipe's alpha, ±1 level, in the middle and at both ends.
      for (const x of [260, 1096, 1900]) expect(Math.abs(alpha(x, 850) - barAlpha(850) * 255), `${key} bar at ${x}`).toBeLessThanOrEqual(1);
      // The band's face.
      expect(Math.abs(alpha(1096, 980) - R.band.body.alpha * 255), `${key} band`).toBeLessThanOrEqual(1);
      // Opaque: the name bars, the bodies' fields, the gutter above and
      // below, the boxes, the rims across the gutter.
      for (const [x, y, what] of [
        [600, 130, "the left name bar"],
        [1500, 130, "the right name bar"],
        [170, 500, "the left field"],
        [2020, 500, "the right field"],
        [1096, 120, "the gutter above"],
        [1096, 1200, "the gutter below"],
        [600, 1200, "the left box"],
        [1500, 1200, "the right box"],
        [1096, 1043, "the rim under the band"],
        [1096, 803, "the bar's top rim"],
      ] as const) {
        expect(alpha(x, y), `${key}: ${what}`).toBe(255);
      }
    }
  });

  it.skipIf(!haveMasters)("on the published masters: the left border black to 153 on every row — the hairline on x 149 gone, the body's soft edge on 154", async () => {
    for (const key of KEYS) {
      const { data } = await sharp(published(`room/${key}.png`)!).raw().toBuffer({ resolveWithObject: true });
      let light = 0;
      for (let y = 0; y < H; y += 1)
        for (let x = 0; x <= ROOM_HAIRLINE.blackTo; x += 1) {
          const o = (y * W + x) * 4;
          if (data[o]! || data[o + 1]! || data[o + 2]!) light += 1;
        }
      expect(light, `${key}: non-black px left of ${ROOM_HAIRLINE.blackTo + 1}`).toBe(0);
      // The body's soft edge, on 154, all down the field (rows 100–1250).
      let edge = 0;
      for (let y = 100; y <= 1250; y += 1) {
        const o = (y * W + ROOM_HAIRLINE.blackTo + 1) * 4;
        if (Math.max(data[o]!, data[o + 1]!, data[o + 2]!) > 20) edge += 1;
      }
      expect(edge, `${key}: the soft edge on ${ROOM_HAIRLINE.blackTo + 1}`).toBeGreaterThan(900);
    }
  });
});
