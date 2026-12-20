import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import { EDGE_CONTRACTS } from "@/lib/frames/edge-contract";
import {
  ROOM_BORDERLESS_ART_RECT,
  ROOM_COLLECTOR,
  ROOM_HOLO_STAMP,
  ROOM_PART_SEAM,
  ROOM_RIM_FADE_SLOTS,
  artReachesCardEdge,
  getFrameProfile,
  type Rect,
} from "@/lib/cards/template-layout";
import { ROOM_BORDERLESS_RECIPE, boxAt, boxSourceAt, outlineAlpha, pillSourceCol } from "@/scripts/lib/room-borderless-2024.mjs";

// ---------------------------------------------------------------------------
// TODO 4.27, Room PR 2b — the Room's borderless dress (`m15borderlessroom`,
// DSK #334–343) is PipGlyph's own derivation of two published families
// (scripts/build-room-borderless-frames.mjs: room/<key> and
// m15borderless/<key>), every number DATA in
// scripts/lib/room-borderless-2024.mjs. This holds the recipe, the profile
// the renderers read and the published objects together:
//   • the profile is the plain Room's — its slots, seam, rims' ramp, stamp
//     and collector line, the names and the doors' text in white — with the
//     art from the left border's strip to the other three edges;
//   • every name sits on its door's pill, every door's text in its box, the
//     type bar and band in the block the recipe keeps from room/<key>;
//   • the masters (when the build or cache holds them, sha-checked): the
//     left border black, the art clear, the block room's own pixels.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as Record<string, { source: string; converter: string; colors: Record<string, string[]> }>;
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

const R = ROOM_BORDERLESS_RECIPE;
const room = getFrameProfile("room");
const dress = getFrameProfile("m15borderlessroom");

describe("the borderless Room's profile (Room PR 2b)", () => {
  it("is the plain Room's but for the art and the white names and doors' text", () => {
    expect(dress.orientation).toBe("landscape");
    expect(dress.label).toBe("Borderless Room");
    expect(dress.artSlot).toEqual(ROOM_BORDERLESS_ART_RECT);
    for (const slot of ["title", "rules"] as const) {
      expect({ ...dress[slot], colorHex: room[slot].colorHex }, slot).toEqual(room[slot]);
      expect(dress[slot].colorHex, slot).toBe("#ffffff");
      expect({ ...dress.secondFace![slot]!, colorHex: room.secondFace![slot]!.colorHex }, `right door ${slot}`).toEqual(room.secondFace![slot]);
      expect(dress.secondFace![slot]!.colorHex, `right door ${slot}`).toBe("#ffffff");
    }
    // The type line and the band's reminder keep the Room's own white (print:
    // 252 / 240 on the borderless ten, as on the plain Rooms).
    expect(dress.type).toEqual(room.type);
    expect(dress.reminderBand).toEqual(room.reminderBand);
    expect(dress.symbolRect).toEqual(room.symbolRect);
    expect(dress.footer).toEqual(room.footer);
    expect(dress.copyrightSlot).toEqual(room.copyrightSlot);
    expect(dress.partColorSeam).toEqual(ROOM_PART_SEAM);
    expect(dress.collector).toBe(ROOM_COLLECTOR);
    expect(dress.overlays).toEqual([...ROOM_RIM_FADE_SLOTS, ROOM_HOLO_STAMP]);
    expect(room.overlays).toEqual([...ROOM_RIM_FADE_SLOTS, ROOM_HOLO_STAMP]);
  });

  it("draws the art from the left border's strip to the top, right and bottom edges", () => {
    const art = px(dress.artSlot);
    expect(art.y0).toBe(0);
    expect(art.y1).toBeCloseTo(H, 6);
    expect(art.x1).toBeCloseTo(W, 6);
    // Under the strip's soft edge (the master's first clear column), never
    // more than 2 px into the black.
    expect(art.x0).toBeLessThanOrEqual(R.stripX);
    expect(art.x0).toBeGreaterThanOrEqual(R.stripX - 2);
    expect(artReachesCardEdge(dress)).toBe(true);
    // …which no other landscape frame does.
    for (const template of ["room", "split", "fuse", "battle"] as const) expect(artReachesCardEdge(getFrameProfile(template)), template).toBe(false);
  });

  it("states the left border and its art edges in the edge contract", () => {
    const contract = EDGE_CONTRACTS.m15borderlessroom!;
    expect(contract.left).toEqual({ kind: "border" });
    expect(contract.right).toEqual({ kind: "art" });
    for (const edge of ["top", "bottom"] as const) {
      const spec = contract[edge];
      expect(spec.kind, edge).toBe("art");
      const [[from, to]] = spec.kind === "art" ? spec.except! : [[NaN, NaN]];
      expect(from, edge).toBe(0);
      expect((to * W) / 100, edge).toBeGreaterThanOrEqual(R.stripX);
      expect((to * W) / 100, edge).toBeLessThan(R.stripX + 4);
    }
  });
});

describe("the recipe holds the Room's text", () => {
  const pillSpan = (door: (typeof R.pill.doors)[number]) => {
    const cols = Array.from({ length: door.x1 - door.x0 + 1 }, (_, i) => door.x0 + i).filter((x) => pillSourceCol(x, door) !== null);
    return { x0: Math.min(...cols), x1: Math.max(...cols) };
  };

  it("puts each door's name and pips on its pill", () => {
    const titles = [px(dress.title.rect), px(dress.secondFace!.title!.rect)];
    R.pill.doors.forEach((door, i) => {
      const span = pillSpan(door);
      const title = titles[i]!;
      expect(title.x0, `door ${i}`).toBeGreaterThan(span.x0);
      expect(title.x1, `door ${i}`).toBeLessThan(span.x1);
      expect(title.y0, `door ${i}`).toBeGreaterThan(R.pill.rows[0]);
      expect(title.y1, `door ${i}`).toBeLessThan(R.pill.rows[1]);
    });
    // The two pills never meet: the gutter's seam is art between them.
    const seam = (ROOM_PART_SEAM.atPct * W) / 100;
    expect(pillSpan(R.pill.doors[0]!).x1).toBeLessThan(seam);
    expect(pillSpan(R.pill.doors[1]!).x0).toBeGreaterThan(seam);
  });

  it("reads the pill's curved ends and one straight column between them", () => {
    const [left] = R.pill.doors;
    expect(pillSourceCol(left!.x0 + 10, left!)).toBe(left!.x0 + 10 - left!.leftDx);
    expect(pillSourceCol(600, left!)).toBe(R.pill.middleCol);
    expect(pillSourceCol(1000, left!)).toBe(1000 - left!.rightDx);
    // Past the bar's right end (m15borderless's column 1440) and outside
    // the door: clear.
    expect(pillSourceCol(left!.x1, left!)).toBeNull();
    expect(pillSourceCol(left!.x0 - 1, left!)).toBeNull();
  });

  it("puts each door's text in its box, and the type bar and band in the block", () => {
    const rules = [px(dress.rules.rect), px(dress.secondFace!.rules!.rect)];
    rules.forEach((rect, i) => {
      const box = R.boxes[i]!;
      expect(rect.x0, `door ${i}`).toBeGreaterThanOrEqual(box.x0);
      expect(rect.x1, `door ${i}`).toBeLessThanOrEqual(box.x1);
      expect(rect.y0, `door ${i}`).toBeGreaterThanOrEqual(box.y0);
      expect(rect.y1, `door ${i}`).toBeLessThanOrEqual(box.y1);
      expect(boxAt(Math.round((rect.x0 + rect.x1) / 2), Math.round((rect.y0 + rect.y1) / 2)), `door ${i}`).toBe(i);
    });
    expect(px(dress.type.rect).y0).toBeGreaterThan(R.block.fromRow);
    expect(px(dress.reminderBand!.rules.rect).y0).toBeGreaterThan(R.block.fromRow);
  });

  it("reads the borderless box's bevels at their own distance and its flat middle", () => {
    const [box] = R.boxes;
    expect(boxSourceAt(box!.x0, 1200, box!)).toEqual([R.boxFace.left, R.boxFace.middle[1]]);
    expect(boxSourceAt(box!.x1, box!.y1, box!)).toEqual([R.boxFace.right, R.boxFace.bottom]);
    expect(boxSourceAt(600, 1200, box!)).toEqual([...R.boxFace.middle]);
    expect(outlineAlpha(1)).toBe(1);
    expect(outlineAlpha(4)).toBe(0.5);
    expect(outlineAlpha(5)).toBe(0);
  });
});

describe("the published masters", () => {
  it("are in the manifest, PNG and WebP, for every key, with provenance", () => {
    for (const key of R.keys) {
      for (const ext of ["png", "webp"]) {
        const entry = MANIFEST[`m15borderlessroom/${key}.${ext}`];
        expect(entry, `${key}.${ext}`).toBeDefined();
        expect([entry!.width, entry!.height]).toEqual([W, H]);
      }
      expect(MANIFEST[`room/${key}.png`], key).toBeDefined();
    }
    const source = PROVENANCE.m15borderlessroom!;
    expect(source.source).toBe("pipglyph");
    expect(source.converter).toBe("scripts/build-room-borderless-frames.mjs");
    expect(Object.keys(source.colors).sort()).toEqual([...R.keys].sort());
  });

  const masters = R.keys.map((key) => [key, published(`m15borderlessroom/${key}.png`), published(`room/${key}.png`)] as const);
  it.skipIf(masters.some(([, dress, room]) => !dress || !room))("keep the left border black, the art clear and the block the Room's own pixels", async () => {
    for (const [key, dressBytes, roomBytes] of masters) {
      const [a, b] = await Promise.all(
        [dressBytes!, roomBytes!].map((bytes) => sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })),
      );
      expect([a!.info.width, a!.info.height], key).toEqual([W, H]);
      const at = (img: { data: Buffer }, x: number, y: number) => [...img.data.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
      // The left border: black and opaque off the corners.
      for (const y of [100, 750, 1400]) expect(at(a!, 60, y), `${key} border at y ${y}`).toEqual([0, 0, 0, 255]);
      // The art: clear in the window, the gutter, the field strips and past
      // the boxes.
      for (const [x, y] of [[600, 500], [1096, 500], [1096, 1300], [180, 1000], [2050, 1000], [600, 1480], [2050, 30]]) {
        expect(at(a!, x!, y!)[3], `${key} art at (${x}, ${y})`).toBe(0);
      }
      // The block: the Room master's own pixels (the bar's face, the band's,
      // the three rims at the gutter).
      for (const [x, y] of [[600, 850], [600, 960], [1096, 803], [1096, 896], [1096, 1043], [1500, 850]]) {
        expect(at(a!, x!, y!), `${key} block at (${x}, ${y})`).toEqual(at(b!, x!, y!));
      }
    }
  });
});
