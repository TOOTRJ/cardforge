import "server-only";

import sharp from "sharp";
import { RENDER_THUMB_QUALITY } from "@/lib/cards/render-thumb";
import { UPRIGHT_MAX_SOURCE_BYTES, UPRIGHT_TURN_DEGREES } from "@/lib/cards/upright";

// ---------------------------------------------------------------------------
// A stored FRONT bake of a landscape card turned upright, for /render-cdn's
// `turn=upright` copy (app/render-cdn/[...path]/route.ts) — the picture a
// play export hands to TTS, Cockatrice and Draftmancer (owner 2026-11-30).
// The same quarter turn anticlockwise as every download
// (lib/render/portrait-download.ts, lib/cards/upright.ts), in the stored
// object's own format: the HD PNG stays a lossless PNG (alpha and the round
// corner kept — 4.3 % of the short side is the same arc either way up), the
// tile WebP is re-encoded at the bake's own thumb quality and options (a
// second lossy generation, accepted). Loaded by the route only on that path
// (a dynamic import: every other tile miss never loads sharp).
//
// Only a LANDSCAPE picture is turned. The row's template says the card is
// a Battle or Split, but the stored object can still be the portrait bake
// of the frame it was on before (a card moved onto split, its re-bake not
// landed yet): turned, it would be cached sideways for a year. Such bytes
// are refused (UprightImageError), and the route answers 503 `no-store` —
// asked again later, by when the landscape bake is there.
// ---------------------------------------------------------------------------

export class UprightImageError extends Error {}

/** The turned thumb's WebP options: the stored thumb's own
 *  (lib/cards/render-thumb.ts makeRenderThumb) — held together by
 *  tests/unit/render/upright-image.test.ts. */
export const UPRIGHT_THUMB_WEBP = { quality: RENDER_THUMB_QUALITY } as const;

/**
 * The stored bake `bytes` (its `contentType` as storage answered it) turned
 * upright, in the same format. Throws UprightImageError for a format that
 * isn't a bake's (PNG, WebP), bytes past the cap, bytes sharp can't read, or
 * a picture that isn't landscape (wider than tall) — never cached.
 */
export async function turnStoredRenderUpright(
  bytes: Buffer,
  contentType: string,
): Promise<{ bytes: Buffer; contentType: "image/png" | "image/webp" }> {
  if (bytes.byteLength === 0 || bytes.byteLength > UPRIGHT_MAX_SOURCE_BYTES) {
    throw new UprightImageError(`source of ${bytes.byteLength} bytes`);
  }
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (type !== "image/png" && type !== "image/webp") throw new UprightImageError(`not a bake's format: ${type}`);
  let size: { width?: number; height?: number };
  try {
    size = await sharp(bytes).metadata();
  } catch (err) {
    throw new UprightImageError(err instanceof Error ? err.message : "unreadable image");
  }
  if (!size.width || !size.height || size.width <= size.height) {
    throw new UprightImageError(`not a landscape picture (${size.width ?? "?"} × ${size.height ?? "?"})`);
  }
  try {
    const turned = sharp(bytes).rotate(UPRIGHT_TURN_DEGREES);
    return type === "image/png"
      ? { bytes: await turned.png().toBuffer(), contentType: "image/png" }
      : { bytes: await turned.webp(UPRIGHT_THUMB_WEBP).toBuffer(), contentType: "image/webp" };
  } catch (err) {
    throw new UprightImageError(err instanceof Error ? err.message : "unreadable image");
  }
}
