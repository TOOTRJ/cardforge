import "server-only";
import sharp from "sharp";

// ---------------------------------------------------------------------------
// Gallery thumbnails for baked renders.
//
// The stored bake is the HD PNG (1500×2100, ~3 MB) because paid HD downloads
// serve those bytes untouched. Every gallery-style tile was pulling that same
// 3 MB object (through next/image, or raw in the featured-creators strip), so
// a gallery of 30 cards moved ~100 MB. The bake now also writes a WebP
// thumbnail next to the PNG — 600 px on its SHORT side (2× the widest tile),
// ~40 KB — and the tiles use it directly with a plain <img>, no optimizer hop.
//
// The short side, not the width: a portrait card's thumb is 600×840 as it
// always was, and a LANDSCAPE card's (split, battle: a 2100×1500 bake) is
// 840×600 — every tile stands it UPRIGHT (owner 2026-11-30,
// components/cards/upright-card.tsx), where its short side is the tile's
// width, so it needs the portrait thumb's pixels across the tile, not
// 600×429 (soft once turned into a 280 px tile on a 2× screen).
//
// Path: card-renders/{owner}/{card}.thumb.webp, upserted alongside the PNG and
// cache-busted with the same ?v= stamp. Cards baked before this existed have
// a null rendered_thumb_url and keep the next/image path until their next
// bake (or the one-off scripts/backfill-render-thumbs.mjs, which sizes them
// the same way).
// ---------------------------------------------------------------------------

/** The thumb's SHORT side in px: its width on a portrait card, its height on
 *  a landscape one. */
export const RENDER_THUMB_SHORT_SIDE = 600;
export const RENDER_THUMB_QUALITY = 78;

export function renderThumbPath(renderPath: string): string {
  return renderPath.replace(/\.png$/, "") + ".thumb.webp";
}

/** Downscale a baked PNG to the tile-sized WebP: RENDER_THUMB_SHORT_SIDE on
 *  its short side (`fit: "outside"` of a square — the long side follows the
 *  card's shape), never enlarged. */
export async function makeRenderThumb(png: ArrayBuffer | Buffer): Promise<Buffer> {
  return sharp(Buffer.from(png as ArrayBuffer))
    .resize({
      width: RENDER_THUMB_SHORT_SIDE,
      height: RENDER_THUMB_SHORT_SIDE,
      fit: "outside",
      withoutEnlargement: true,
    })
    .webp({ quality: RENDER_THUMB_QUALITY })
    .toBuffer();
}
