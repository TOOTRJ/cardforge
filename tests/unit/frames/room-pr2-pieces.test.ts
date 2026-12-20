import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import provenanceJson from "@/lib/cards/frame-sources.json";
import { HOLO_STAMP_OVAL_ART, HOLO_STAMP_OVAL_TURNED_ART, holoStampArtOf } from "@/lib/cards/holo-stamp-art";
import { ROOM_ARCH_LIFT_PX, ROOM_HOLO_STAMP_KEEP_OUT, ROOM_HOLO_STAMP_OVAL, holoStampArtRect } from "@/lib/cards/holo-stamp";
import { ROOM_HOLO_STAMP, ROOM_PART_SEAM, ROOM_RIM_FADE_SLOTS, getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { ROOM_RIM_FADE, ROOM_STAMP, buildRoomNotch, roomArchLiftAt, roomRimFadeBox, roomRimFadeShare } from "@/scripts/lib/room-2024.mjs";

// ---------------------------------------------------------------------------
// TODO 4.27, Room PR 2 — the Room's two new kinds of piece are PipGlyph's
// own (scripts/build-room-pieces.mjs), every number DATA in
// scripts/lib/room-2024.mjs, measured on print. This holds the recipe, the
// profile the renderers read and the published objects together:
//   • the rims' ramp (ROOM_RIM_FADE ↔ ROOM_RIM_FADE_SLOTS): the pieces'
//     boxes either side of the doors' seam, the ramp's share linear and
//     complementary, the pieces' ink on the three rims' rows only;
//   • the stamp (ROOM_STAMP ↔ ROOM_HOLO_STAMP, ROOM_ARCH_LIFT_PX): the
//     notch's box, the arch the app records, the oval turned upright where
//     the prints centre it, its art M15's oval moved a quarter turn, never
//     resampled;
//   • provenance names both, and the bucket holds a PNG and a WebP of each.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const MANIFEST = (manifestJson as { files: Record<string, Entry> }).files;
const PROVENANCE = provenanceJson as Record<string, { source: string; converter: string; colors: Record<string, string[]> }>;
const W = 2100;
const H = 1500;
const KEYS = ["w", "u", "b", "r", "g", "m", "c"];
const px = (rect: Rect) => ({ x0: (rect.leftPct * W) / 100, x1: ((rect.leftPct + rect.widthPct) * W) / 100, y0: (rect.topPct * H) / 100, y1: ((rect.topPct + rect.heightPct) * H) / 100 });
const BUILD = process.env.FRAMES_BUILD_DIR ? path.resolve(process.env.FRAMES_BUILD_DIR) : path.join(process.cwd(), ".frames-build");
function published(rel: string): Buffer | null {
  const file = path.join(BUILD, rel);
  const entry = MANIFEST[rel];
  if (!entry || !fs.existsSync(file)) return null;
  const bytes = fs.readFileSync(file);
  return createHash("sha256").update(bytes).digest("hex") === entry.sha256 ? bytes : null;
}

describe("the Room's rims ramped across the seam (layout v83)", () => {
  it("the profile's two pieces sit either side of the doors' seam, on the recipe's box", () => {
    const seam = (ROOM_PART_SEAM.atPct * W) / 100;
    expect(seam).toBeCloseTo(ROOM_RIM_FADE.seamX, 6);
    const [inSlot, outSlot] = ROOM_RIM_FADE_SLOTS;
    for (const [slot, side] of [[inSlot, "in"], [outSlot, "out"]] as const) {
      const box = roomRimFadeBox(side);
      const r = px(slot.rect);
      expect(r.x0, side).toBeCloseTo(box.x, 6);
      expect(r.x1, side).toBeCloseTo(box.x + box.width, 6);
      expect(r.y0, side).toBeCloseTo(box.y, 6);
      expect(r.y1, side).toBeCloseTo(box.y + box.height, 6);
      expect(slot.assetPathTemplate, side).toBe(`/frames/room/rimfade/${side}/{key}.png`);
      expect([...slot.keys].sort(), side).toEqual([...KEYS].sort());
      // Every edge whole at the 1050 px bake.
      for (const v of [box.x, box.y, box.width, box.height]) expect(v % 2, side).toBe(0);
    }
    // The in-piece draws the SECOND door's colour (the seam's right key)
    // over the left door, the out-piece the FIRST's over the right door.
    expect(inSlot.anatomy).toBe("partBar");
    expect(outSlot.anatomy).toBe("partBar");
    expect(getFrameProfile("room").overlays).toEqual(expect.arrayContaining([inSlot, outSlot]));
  });

  it("the share rises linearly from the ramp's start to its end, the two sides' summing to one", () => {
    expect(roomRimFadeShare("in", ROOM_RIM_FADE.x0 - 10)).toBe(0);
    expect(roomRimFadeShare("in", ROOM_RIM_FADE.x1 + 10)).toBe(1);
    const mid = (ROOM_RIM_FADE.x0 + ROOM_RIM_FADE.x1) / 2 - 0.5;
    expect(roomRimFadeShare("in", mid)).toBeCloseTo(0.5, 6);
    let last = -1;
    for (let x = ROOM_RIM_FADE.x0; x < ROOM_RIM_FADE.x1; x += 1) {
      const s = roomRimFadeShare("in", x);
      expect(s).toBeGreaterThan(last);
      expect(s + roomRimFadeShare("out", x)).toBeCloseTo(1, 9);
      last = s;
    }
    // Half-way where print's is (1088–1094 px) — the seam's side of it.
    expect(mid).toBeGreaterThanOrEqual(1088);
    expect(mid).toBeLessThanOrEqual(1094);
  });

  const rimPieces = KEYS.flatMap((k) => ["in", "out"].map((side) => `room/rimfade/${side}/${k}.png`));
  it.skipIf(!rimPieces.every((k) => published(k)))("each published piece holds ink on the three rims' rows only, at the ramp's alpha", async () => {
    for (const key of rimPieces) {
      const side = key.includes("/in/") ? "in" : "out";
      const box = roomRimFadeBox(side);
      const { data, info } = await sharp(published(key)!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height], key).toEqual([box.width, box.height]);
      let inked = 0;
      for (let y = 0; y < info.height; y += 1)
        for (let x = 0; x < info.width; x += 1) {
          const a = data[(y * info.width + x) * 4 + 3]!;
          if (a === 0) continue;
          inked += 1;
          const my = box.y + y;
          expect(ROOM_RIM_FADE.rims.some(([r0, r1]) => my >= r0 && my <= r1), `${key} row ${my}`).toBe(true);
          // Opaque master pixels × the share (the master's own α ≥ 248).
          const want = roomRimFadeShare(side, box.x + x) * 255;
          expect(a, `${key} ${box.x + x},${my}`).toBeLessThanOrEqual(Math.round(want) + 1);
          expect(a, `${key} ${box.x + x},${my}`).toBeGreaterThanOrEqual(Math.round((want * 248) / 255) - 1);
        }
      expect(inked, key).toBeGreaterThan(1000);
    }
  });

  it("provenance names the pieces, and the bucket holds a PNG and a WebP of each", () => {
    expect(PROVENANCE["room/rimfade"]?.converter).toBe("scripts/build-room-pieces.mjs");
    for (const key of rimPieces) {
      expect(MANIFEST[key], key).toBeDefined();
      expect(MANIFEST[key.replace(/\.png$/, ".webp")], key).toBeDefined();
    }
  });
});

describe("the Room's holofoil stamp on the left border", () => {
  it("the profile's notch is the recipe's box, keyed `k` under every colour", () => {
    const r = px(ROOM_HOLO_STAMP.rect);
    const { box } = ROOM_STAMP;
    expect(r.x0).toBeCloseTo(box.x, 6);
    expect(r.x1).toBeCloseTo(box.x + box.width, 6);
    expect(r.y0).toBeCloseTo(box.y, 6);
    expect(r.y1).toBeCloseTo(box.y + box.height, 6);
    for (const v of [box.x, box.y, box.width, box.height]) expect(v % 2).toBe(0);
    expect(ROOM_HOLO_STAMP.assetPathTemplate).toBe("/frames/roomholostamp/{key}.png");
    expect([...ROOM_HOLO_STAMP.keys]).toEqual(["k"]);
    for (const k of KEYS) expect(ROOM_HOLO_STAMP.keyMap?.[k], k).toBe("k");
    if (ROOM_HOLO_STAMP.anatomy !== "holoStamp") throw new Error("the Room's stamp slot is a holoStamp overlay");
    expect(ROOM_HOLO_STAMP.stamp.shape).toBe("oval");
    expect(ROOM_HOLO_STAMP.stamp.turned).toBe(true);
    expect(getFrameProfile("room").overlays).toContain(ROOM_HOLO_STAMP);
  });

  it("the app's record of the arch is the build's, and the arch follows print's circle", () => {
    expect([...ROOM_ARCH_LIFT_PX]).toEqual([...ROOM_STAMP.lift]);
    // lift = √(121.5² − d²) − 81.68 on the flanks (0.25 px rms on print),
    // capped where the risen black meets the window's rim.
    for (const d of [48, 56, 64, 72, 80, 84]) {
      const circle = Math.sqrt(121.5 ** 2 - d ** 2) - 81.68;
      expect(Math.abs(roomArchLiftAt(ROOM_STAMP.centerY - 0.5 + d) - circle), `d ${d}`).toBeLessThan(0.6);
    }
    expect(roomArchLiftAt(ROOM_STAMP.centerY - 0.5 + 92)).toBe(0);
    // The notch never paints outside its box, and the keep-out holds it.
    const { piece, outside } = buildRoomNotch();
    expect(outside).toBe(0);
    const k = px(ROOM_HOLO_STAMP_KEEP_OUT);
    let first = Infinity;
    let last = -Infinity;
    const { box } = ROOM_STAMP;
    for (let y = 0; y < box.height; y += 1)
      for (let x = 0; x < box.width; x += 1)
        if (piece[(y * box.width + x) * 4 + 3]! > 0) {
          first = Math.min(first, box.y + y);
          last = Math.max(last, box.y + y + 1);
        }
    expect(k.y0).toBeLessThanOrEqual(first);
    expect(k.y1).toBeGreaterThanOrEqual(last);
    expect(k.x0).toBeCloseTo(ROOM_STAMP.box.x, 6);
    expect(k.x1).toBeGreaterThanOrEqual(ROOM_STAMP.maxX);
    // …and no text of the card comes near it: the doors' rules start at
    // 222 px, the band's reminder further right.
    expect(k.x1).toBeLessThan(222);
  });

  it("the oval is M15's turned upright, centred where the prints centre their silver", () => {
    const o = px(ROOM_HOLO_STAMP_OVAL);
    expect((o.x0 + o.x1) / 2).toBeCloseTo(146.0, 1);
    expect((o.y0 + o.y1) / 2).toBeCloseTo(751.0, 1);
    // M15's 134.1 × 67.2 ellipse, turned.
    expect(o.x1 - o.x0).toBeCloseTo(67.2, 1);
    expect(o.y1 - o.y0).toBeCloseTo(134.1, 1);
    // The art rect: the oval grown by 3 HD px on the LANDSCAPE card.
    const art = px(holoStampArtRect(ROOM_HOLO_STAMP_OVAL, true));
    expect(art.x0).toBeCloseTo(o.x0 - 3, 6);
    expect(art.y1).toBeCloseTo(o.y1 + 3, 6);
  });

  it("the turned art is M15's oval moved a quarter turn clockwise, never resampled", async () => {
    expect(holoStampArtOf("oval", "holo", undefined, true)).toBe(HOLO_STAMP_OVAL_TURNED_ART);
    expect(holoStampArtOf("oval", "holo")).toBe(HOLO_STAMP_OVAL_ART);
    const decode = async (uri: string) => sharp(Buffer.from(uri.split(",")[1]!, "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const upright = await decode(HOLO_STAMP_OVAL_ART.dataUri);
    const turned = await decode(HOLO_STAMP_OVAL_TURNED_ART.dataUri);
    expect([turned.info.width, turned.info.height]).toEqual([upright.info.height, upright.info.width]);
    expect([HOLO_STAMP_OVAL_TURNED_ART.width, HOLO_STAMP_OVAL_TURNED_ART.height]).toEqual([HOLO_STAMP_OVAL_ART.height, HOLO_STAMP_OVAL_ART.width]);
    const { width: w, height: h } = upright.info;
    // Clockwise: the upright pixel (x, y) lands at (h − 1 − y, x).
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        const a = (y * w + x) * 4;
        const b = (x * h + (h - 1 - y)) * 4;
        for (let c = 0; c < 4; c += 1) if (upright.data[a + c] !== turned.data[b + c]) throw new Error(`pixel ${x},${y} channel ${c}`);
      }
  });

  it.skipIf(!published("roomholostamp/k.png"))("the published notch: black, clear outside the arch, every row's ink from the border's edge", async () => {
    const { data, info } = await sharp(published("roomholostamp/k.png")!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { box } = ROOM_STAMP;
    expect([info.width, info.height]).toEqual([box.width, box.height]);
    for (let y = 0; y < info.height; y += 1) {
      const lift = roomArchLiftAt(box.y + y);
      for (let x = 0; x < info.width; x += 1) {
        const o = (y * info.width + x) * 4;
        if (data[o + 3] === 0) continue;
        expect([data[o], data[o + 1], data[o + 2]], `${box.x + x},${box.y + y}`).toEqual([0, 0, 0]);
        expect(lift, `${box.x + x},${box.y + y}`).toBeGreaterThan(0);
        expect(box.x + x, `${box.x + x},${box.y + y}`).toBeLessThan(Math.min(ROOM_STAMP.maxX, ROOM_STAMP.edgeX + lift));
      }
    }
    // Its first and last rows clear (the arch fades in inside the box).
    for (const y of [0, info.height - 1]) for (let x = 0; x < info.width; x += 1) expect(data[(y * info.width + x) * 4 + 3]).toBe(0);
  });

  it("provenance names the notch, and the bucket holds a PNG and a WebP", () => {
    expect(PROVENANCE.roomholostamp?.converter).toBe("scripts/build-room-pieces.mjs");
    expect(MANIFEST["roomholostamp/k.png"]).toBeDefined();
    expect(MANIFEST["roomholostamp/k.webp"]).toBeDefined();
  });
});
