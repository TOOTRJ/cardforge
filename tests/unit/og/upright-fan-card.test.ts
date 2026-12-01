import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { fetchImageAsDataUri, turnCardUpright } from "@/lib/og/shell";

// ---------------------------------------------------------------------------
// The deck share image's fan stands a split or battle UPRIGHT, as the deck
// page's fan does (owner 2026-11-30): its 7:5 thumb is turned before Satori
// draws it — 90° ANTICLOCKWISE, the way print turns it (the title up the
// left edge, a split's first half at the bottom; card-print's MPC turn and
// the PDFs' cardSlotPlacement go the same way).
// ---------------------------------------------------------------------------

/** A 7 × 5 landscape picture: red at its top-left (where a card's title
 *  starts), blue at its top-right, the rest grey, opaque. */
async function landscapeProbe(): Promise<Buffer> {
  const w = 7;
  const h = 5;
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i += 1) data.set([128, 128, 128, 255], i * 4);
  data.set([255, 0, 0, 255], 0); // (0, 0)
  data.set([0, 0, 255, 255], (w - 1) * 4); // (6, 0)
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

async function pixel(png: Buffer, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * info.channels;
  return [...data.subarray(at, at + 3)];
}

describe("turnCardUpright — a landscape card's picture, upright", () => {
  it("turns 7:5 into 5:7, anticlockwise: the top-left (the title's start) lands bottom-left, the top-right top-left", async () => {
    const turned = await turnCardUpright(await landscapeProbe());
    const meta = await sharp(turned).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 5, 7]);
    expect(await pixel(turned, 0, 6)).toEqual([255, 0, 0]);
    expect(await pixel(turned, 0, 0)).toEqual([0, 0, 255]);
  });

  it("keeps a round bake's transparent corners (a PNG with alpha)", async () => {
    const data = Buffer.alloc(7 * 5 * 4, 255);
    data.set([0, 0, 0, 0], 0);
    const webp = await sharp(data, { raw: { width: 7, height: 5, channels: 4 } }).webp({ lossless: true }).toBuffer();
    const turned = await turnCardUpright(webp);
    const { data: px, info } = await sharp(turned).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    // The transparent top-left is now the bottom-left.
    expect(px[(6 * info.width + 0) * 4 + 3]).toBe(0);
    expect(px[(0 * info.width + 0) * 4 + 3]).toBe(255);
  });
});

describe("fetchImageAsDataUri({ upright })", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("hands Satori the turned picture for a landscape card, the stored one otherwise", async () => {
    const host = "https://auth.pipglyph.com";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", host);
    const probe = await landscapeProbe();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array(probe), { headers: { "content-type": "image/png" } })),
    );
    const url = `${host}/storage/v1/object/public/card-renders/owner-1/card.thumb.webp?v=1`;
    const sizeOf = async (dataUri: string | null) => {
      expect(dataUri).toMatch(/^data:image\//);
      const meta = await sharp(Buffer.from(dataUri!.split(",")[1], "base64")).metadata();
      return [meta.width, meta.height];
    };
    expect(await sizeOf(await fetchImageAsDataUri(url, { upright: true }))).toEqual([5, 7]);
    expect(await sizeOf(await fetchImageAsDataUri(url))).toEqual([7, 5]);
  });
});
