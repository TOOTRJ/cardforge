import { ownStorageHosts } from "@/lib/media/storage-hosts";
import { UPRIGHT_TURN_PARAM, UPRIGHT_TURN_VALUE } from "@/lib/cards/upright";
// ---------------------------------------------------------------------------
// render-cdn — map a stored card-render URL (Supabase Storage, `card-renders`
// bucket) onto this deployment's `/render-cdn/<owner>/<object>?v=…` path,
// which the route handler at app/render-cdn/[...path]/route.ts proxies to the
// bucket and serves with an immutable one-year Cache-Control (the storage
// host answers browsers `no-cache`).
// Only URLs on our own storage hosts are mapped; anything else is returned
// untouched so a foreign or malformed value can never be proxied.
//
// `isStoredRenderUrl` is the display-side twin of migration 0126's
// cards_guard_render_columns (only the service role may point a card at a
// render): a surface that shows `rendered_image_url` / `rendered_thumb_url`
// as a picture checks the value is really a bake in our card-renders bucket
// — not an outside host (a tracking pixel, an unmoderated picture), not an
// upload in card-art — before it draws it, and otherwise falls back to the
// live preview. Rows written before 0126 could hold anything.
// ---------------------------------------------------------------------------

const RENDER_CDN_PREFIX = "/render-cdn";

const BUCKET_PATH = "/storage/v1/object/public/card-renders/";

/** The object key inside the card-renders bucket (`{owner}/{file}`) when
 *  `url` is a public URL of that bucket on one of our storage hosts; null
 *  for anything else (another host, another bucket, a malformed key). */
export function storedRenderObject(url: string | null | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (!parsed.pathname.startsWith(BUCKET_PATH)) return null;
  if (!ownStorageHosts().has(parsed.host)) return null;
  const object = parsed.pathname.slice(BUCKET_PATH.length);
  if (!/^[A-Za-z0-9_\-./]+$/.test(object) || object.includes("..")) return null;
  return object;
}

/** The suffixes a bake's object names end in, after `{cardId}` — the four
 *  names of lib/cards/bake-core.ts renderObjectNames (TODO 5.0a): the
 *  front's PNG and thumb, the back face's PNG and thumb. */
export const RENDER_NAME_SUFFIXES = [".png", ".thumb.webp", ".back.png", ".back.thumb.webp"] as const;

/**
 * True when `url` is a bake in our card-renders bucket. With `card`, it must
 * also be THAT card's own object — one of `{ownerId}/{cardId}` +
 * RENDER_NAME_SUFFIXES (lib/cards/bake-core.ts renderObjectNames) — so a
 * row can't borrow another card's render either.
 */
export function isStoredRenderUrl(
  url: string | null | undefined,
  card?: { ownerId: string; cardId: string },
): url is string {
  const object = storedRenderObject(url);
  if (!object) return false;
  if (!card) return true;
  const base = `${card.ownerId}/${card.cardId}`;
  return RENDER_NAME_SUFFIXES.some((suffix) => object === `${base}${suffix}`);
}

const BAKE_OBJECT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.back)?\.(?:png|thumb\.webp)$/i;

/**
 * The card a card-renders object key belongs to — `{ownerId}/{cardId}` +
 * one of RENDER_NAME_SUFFIXES (`.png`, `.thumb.webp`, `.back.png`,
 * `.back.thumb.webp`: the only names a bake writes, lib/cards/bake-core.ts
 * renderObjectNames) — lower-cased; null for any other key. The /render-cdn
 * route serves only these, tagged `card-<cardId>` (lib/cards/cache-purge.ts)
 * — ONE tag for both faces — so every copy the CDN holds can be purged when
 * its card leaves public view.
 */
export function bakeObjectCardId(objectKey: string): string | null {
  const match = BAKE_OBJECT.exec(objectKey);
  return match ? match[1].toLowerCase() : null;
}

export function toRenderCdnUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const object = storedRenderObject(url);
  if (!object) return url;
  return `${RENDER_CDN_PREFIX}/${object}${new URL(url).search}`;
}

const FRONT_BAKE_OBJECT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(?:png|thumb\.webp)$/i;

/** True for a FRONT bake's key (`{ownerId}/{cardId}.png` or
 *  `.thumb.webp`) — the only names /render-cdn turns upright: a back face
 *  is never landscape (a battle's ▼ back is portrait; a legacy back is
 *  never baked). */
export function isFrontBakeObject(objectKey: string): boolean {
  return FRONT_BAKE_OBJECT.test(objectKey);
}

/**
 * A landscape card's stored FRONT bake (its HD PNG or tile WebP) as the
 * UPRIGHT copy /render-cdn serves — `/render-cdn/<owner>/<id>.png?v=…&
 * turn=upright` (owner 2026-11-30: what a play export hands to TTS,
 * Cockatrice and Draftmancer). The stored name and its `?v=` stamp are
 * kept, so a re-bake is a new URL, and the copy is tagged `card-<id>` like
 * the stored one (purgeCardCdnCache removes both). NOTHING new is stored:
 * the copy is turned from the stored object on a CDN miss, and the turned
 * and plain copies are two cache entries because the CDN keys on the whole
 * URL, query included — as every `?v=` bust already relies on. Null for
 * anything that isn't a front bake in our bucket. Only ask it for a
 * landscape card (lib/cards/upright.ts isLandscapeTemplateName): the route
 * answers 404 for any other.
 */
export function uprightRenderCdnUrl(url: string | null | undefined): string | null {
  const object = storedRenderObject(url);
  if (!object || !isFrontBakeObject(object)) return null;
  // The stored URL's query as it is (its `?v=` verbatim), the turn after it.
  const search = new URL(url as string).search;
  return `${RENDER_CDN_PREFIX}/${object}${search ? `${search}&` : "?"}${UPRIGHT_TURN_PARAM}=${UPRIGHT_TURN_VALUE}`;
}

/** The one query an upright copy is asked with, as uprightRenderCdnUrl
 *  builds it: `?v=<stamp>&turn=upright` (the bake's stamp — `Date.now()`
 *  digits, unreserved characters only) or `?turn=upright`. */
const CANONICAL_UPRIGHT_QUERY = new RegExp(`^\\?(?:v=[0-9A-Za-z._~-]+&)?${UPRIGHT_TURN_PARAM}=${UPRIGHT_TURN_VALUE}$`);

/**
 * True when a request's RAW query (`URL.search`, as sent — never the parsed
 * parameters) is exactly the canonical upright query. Every other spelling
 * of the same parameters — an encoded key or value (`tur%6E`, `v=%31`), an
 * empty pair (`&&`, a trailing `&`), another order, another key — would be
 * a cache entry of its own and, on a miss, a turn's worth of CPU: the route
 * answers them the short-cached 404 before any read. The stamp's VALUE is
 * not checked against the card's (owner decision 2026-11-30: an export's
 * URL must outlive a re-bake), the plain path's hole of the same kind.
 */
export function isCanonicalUprightQuery(search: string): boolean {
  return CANONICAL_UPRIGHT_QUERY.test(search);
}

