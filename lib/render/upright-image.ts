import "server-only";

import sharp from "sharp";
import { RENDER_THUMB_QUALITY } from "@/lib/cards/render-thumb";
import { UPRIGHT_TURN_DEGREES } from "@/lib/cards/upright";

// ---------------------------------------------------------------------------
// A stored FRONT bake of a landscape card turned upright, for /render-cdn's
// `turn=upright` copy (app/render-cdn/[...path]/route.ts) — the picture a
// play export hands to TTS, Cockatrice and Draftmancer (owner 2026-11-30).
// The same quarter turn anticlockwise as every download
// (lib/render/portrait-download.ts, lib/cards/upright.ts), in the stored
// object's own format: the HD PNG stays a lossless PNG (alpha and the round
// corner kept — 4.3 % of the short side is the same arc either way up), the
// tile WebP is re-encoded at the bake's own thumb quality. Light: sharp and
// two constants, no renderer.
// ---------------------------------------------------------------------------

/** A stored object larger than this isn't one of our bakes (an HD PNG is
 *  ~3 MB): turned, it would only hold the function's memory. */
export const UPRIGHT_MAX_SOURCE_BYTES = 25 * 1024 * 1024;

export class UprightImageError extends Error {}

/**
 * The stored bake `bytes` (its `contentType` as storage answered it) turned
 * upright, in the same format. Throws UprightImageError for a format that
 * isn't a bake's (PNG, WebP), bytes past the cap, or bytes sharp can't read
 * — the route answers 503 `no-store`, never a cached error.
 */
export async function turnStoredRenderUpright(
  bytes: Buffer,
  contentType: string,
): Promise<{ bytes: Buffer; contentType: "image/png" | "image/webp" }> {
  if (bytes.byteLength === 0 || bytes.byteLength > UPRIGHT_MAX_SOURCE_BYTES) {
    throw new UprightImageError(`source of ${bytes.byteLength} bytes`);
  }
  const type = contentType.split(";")[0].trim().toLowerCase();
  try {
    const turned = sharp(bytes).rotate(UPRIGHT_TURN_DEGREES);
    if (type === "image/png") return { bytes: await turned.png().toBuffer(), contentType: "image/png" };
    if (type === "image/webp") return { bytes: await turned.webp({ quality: RENDER_THUMB_QUALITY }).toBuffer(), contentType: "image/webp" };
  } catch (err) {
    throw new UprightImageError(err instanceof Error ? err.message : "unreadable image");
  }
  throw new UprightImageError(`not a bake's format: ${type}`);
}
