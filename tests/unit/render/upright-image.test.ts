import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { makeRenderThumb, RENDER_THUMB_QUALITY } from "@/lib/cards/render-thumb";
import { UPRIGHT_MAX_SOURCE_BYTES, UPRIGHT_TURN_DEGREES } from "@/lib/cards/upright";
import { turnStoredRenderUpright, UprightImageError, UPRIGHT_THUMB_WEBP } from "@/lib/render/upright-image";

// ---------------------------------------------------------------------------
// The turn behind /render-cdn's upright copy (lib/render/upright-image.ts,
// owner 2026-11-30): the stored front bake turned a quarter turn
// anticlockwise in its own format — the PNG losslessly, the tile WebP at
// the STORED THUMB's own encoder options (a quality mutation must fail
// here) — and only a landscape picture: the portrait bake a card had before
// it moved onto a landscape frame is refused, never cached sideways.
// ---------------------------------------------------------------------------

async function picture(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // A smooth, asymmetric picture: a lossy encoder's settings show in it.
      data.set([(x * 3) & 255, (y * 5) & 255, ((x + y) * 2) & 255, 255], (y * width + x) * 4);
    }
  }
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

describe("turnStoredRenderUpright", () => {
  it("turns a PNG losslessly, anticlockwise: the same pixels as sharp's 270, alpha kept", async () => {
    const png = await picture(70, 50);
    const turned = await turnStoredRenderUpright(png, "image/png");
    expect(turned.contentType).toBe("image/png");
    const [a, b] = await Promise.all([
      sharp(turned.bytes).raw().toBuffer({ resolveWithObject: true }),
      sharp(png).rotate(270).raw().toBuffer({ resolveWithObject: true }),
    ]);
    expect([a.info.width, a.info.height, a.info.channels]).toEqual([50, 70, 4]);
    expect(a.data.equals(b.data)).toBe(true);
    expect(UPRIGHT_TURN_DEGREES).toBe(270);
  });

  it("re-encodes the tile WebP with the stored thumb's own options — byte for byte what makeRenderThumb's encoder writes", async () => {
    // The stored thumb as the bake writes it (a source small enough that no
    // resize rule touches it — today's width rule or a short-side one).
    const source = await picture(560, 400);
    const thumb = await makeRenderThumb(source);
    expect(thumb.equals(await sharp(source).webp(UPRIGHT_THUMB_WEBP).toBuffer())).toBe(true);
    expect(UPRIGHT_THUMB_WEBP).toEqual({ quality: RENDER_THUMB_QUALITY });
    // …and the turned copy is that encoder over the turned pixels.
    const turned = await turnStoredRenderUpright(thumb, "image/webp; charset=binary");
    expect(turned.contentType).toBe("image/webp");
    expect(turned.bytes.equals(await sharp(thumb).rotate(270).webp({ quality: RENDER_THUMB_QUALITY }).toBuffer())).toBe(true);
    // Any other quality is another file.
    expect(turned.bytes.equals(await sharp(thumb).rotate(270).webp({ quality: RENDER_THUMB_QUALITY + 10 }).toBuffer())).toBe(false);
    const meta = await sharp(turned.bytes).metadata();
    expect([meta.width, meta.height]).toEqual([400, 560]);
  });

  it("refuses a picture that isn't landscape — the portrait bake of a card's old frame, or a square — never turned", async () => {
    for (const [w, h] of [[50, 70], [60, 60]] as const) {
      await expect(turnStoredRenderUpright(await picture(w, h), "image/png")).rejects.toThrow(UprightImageError);
      await expect(turnStoredRenderUpright(await picture(w, h), "image/png")).rejects.toThrow(/not a landscape picture/);
    }
  });

  it("refuses what isn't a bake: another format, unreadable bytes, nothing, or past the cap", async () => {
    const png = await picture(70, 50);
    await expect(turnStoredRenderUpright(png, "image/gif")).rejects.toThrow(/not a bake's format/);
    await expect(turnStoredRenderUpright(Buffer.from("not a png"), "image/png")).rejects.toThrow(UprightImageError);
    await expect(turnStoredRenderUpright(Buffer.alloc(0), "image/png")).rejects.toThrow(UprightImageError);
    await expect(turnStoredRenderUpright(Buffer.alloc(UPRIGHT_MAX_SOURCE_BYTES + 1), "image/png")).rejects.toThrow(/source of/);
  });
});
