import { NextResponse, type NextRequest } from "next/server";
import { cardCacheTag } from "@/lib/cards/cache-purge";
import { bakeObjectCardId, isCanonicalUprightQuery, isFrontBakeObject } from "@/lib/cards/render-cdn";
import {
  isLandscapeTemplateName,
  UPRIGHT_MAX_SOURCE_BYTES,
  UPRIGHT_TURN_PARAM,
  UPRIGHT_TURN_VALUE,
} from "@/lib/cards/upright";
import { createPublicClient } from "@/lib/supabase/public";

// ---------------------------------------------------------------------------
// /render-cdn/<owner>/<cardId>.png|.thumb.webp|.back.png|.back.thumb.webp?v=…
// — a card's bake (either face) from the card-renders bucket behind an
// immutable cache header; `&turn=upright` on a landscape card's front is
// that bake turned upright (UPRIGHT, below).
//
// Supabase Storage's public endpoint answers browsers `cache-control:
// no-cache` (the object's own max-age is honoured edge-side only), so every
// gallery tile revalidated on every page view. This handler proxies the
// bucket and stamps a one-year immutable header — safe because every object
// under it is content-addressed by the `?v=` bake stamp — and `s-maxage`
// lets Vercel's CDN serve repeats without invoking the function.
// BakedCardThumbnail maps storage URLs onto this path (lib/cards/render-cdn.ts).
//
// Only a bake's four names are served (`bakeObjectCardId`: the front's PNG
// and thumb, the back face's `.back.*` pair — lib/cards/bake-core.ts
// renderObjectNames), and every image carries `Vercel-Cache-Tag:
// card-<cardId>` — ONE tag for both faces, the tag the card's share image
// already carries (/api/cards/[id]/og). Whatever takes a card out of public
// view (made private, deleted, hidden by moderation, the owner's account
// deleted, scripts/sweep-storage-orphans.mjs --private-renders) removes the
// objects and then calls purgeCardCdnCache (lib/cards/cache-purge.ts), which
// deletes every CDN copy under that tag — without it the CDN kept serving a
// private card's full image for a year from the old URL. The browser's own
// copy can't be recalled (immutable); the CDN's is what everyone else gets.
// Any other object in the bucket (a pre-0126 upload under another name)
// answers 404: it has no card to tag it with, so it could never be purged.
//
// The purge alone can't hold, so every MISS also asks the database (a
// cookie-free anonymous read — RLS shows public and unlisted cards only)
// whether that card is still shown, by that owner; a private, hidden or
// deleted card answers 404 without asking storage. Two reasons:
//   * Supabase's CDN keeps a removed object for up to 60 s — a request in
//     that window after the purge could refill Vercel's CDN from the stale
//     copy, for a year (until the next deploy) — Supabase docs, "Smart CDN";
//   * an object that outlived its card (an account deletion's storage
//     clean-up lists 1000 files per bucket; a remove that failed) must not
//     be served either.
//
// Read again after storage (2026-11-30). One read before storage is not
// enough on its own: a hide (lib/moderation/hide-card.ts: the visibility,
// then the objects, then the reports, then the purge) that commits just
// after that read, while storage is still answering, can run its purge
// BEFORE this answer reaches Vercel's CDN — which then keeps the hidden
// card's picture under that URL for a year (until the next deploy). So the
// card is read once more after storage has answered and before the picture
// goes out: gone by then → the short-cached 404, a database that can't say
// → the 503 nobody caches; either way storage's body is read out under the
// error bodies' cap (`dropBody`), never cancelled (below). What remains is
// the body's own streaming after that read — a thumb's few KB, a PNG's few
// MB — while the hide still has to remove the objects and mark the reports
// between its commit and its purge. Buffering the body to read the card
// after its last byte would close that too, at the cost of every 3 MB PNG
// sitting in memory before its first byte goes out; a thumb's body is too
// short for it to change anything. Not taken.
//
// Two primary-key reads per miss on the plain path (three when storage is
// tried twice, below); a CDN hit never reaches this function. A failed read is a 503 nobody
// caches.
//
// Storage that is BUSY is not storage that lacks the object (2026-11-10).
// Supabase's storage API answers 429 when it cannot get a database
// connection (its pooler full — that day, CI walking the whole frames
// bucket through a cold CDN); this handler turned every such answer into a
// 502 with the 60 s header a missing object gets, and a gallery kept its
// broken tiles until a reload. Now:
//   * "not found" — a 404, or Supabase's 400 whose body says "Object not
//     found" — keeps the short-cached 404;
//   * a 429 is a 503 `no-store` with `Retry-After` at once: storage has
//     said it is saturated, and a second knock from here would add to it;
//   * a 5xx, a timeout, a dropped connection or a 400 that does NOT say
//     "not found" is tried ONCE more after a short wait — after asking the
//     database again, because the wait and a second answer take seconds and
//     a card made private meanwhile must not be served from storage's CDN
//     copy — and is a 503 `no-store` if storage still has no answer;
//   * any other refusal is a 502 `no-store`.
// Nothing but an image and a real "not found" is ever cached, by a browser
// or a CDN, so the next request asks again (the page's own retry is
// components/cards/render-image-retry.tsx), and one log line names the
// status — which is how the next such day is read from Vercel's logs
// instead of Supabase's.
//
// UPRIGHT (owner 2026-11-30): `?v=…&turn=upright` on a landscape card's
// FRONT bake (`{id}.png`, `{id}.thumb.webp`) is that bake turned a quarter
// turn anticlockwise, as the card is printed — the picture a play export
// hands to TTS, Cockatrice and Draftmancer (lib/cards/render-cdn.ts
// uprightRenderCdnUrl). Nothing new is STORED: the copy is turned here, on a
// CDN miss, from the stored object (lib/render/upright-image.ts: the PNG
// stays a PNG, the WebP is re-encoded at the thumbs' quality), so
// renderObjectNames, isStoredRenderUrl, removeRenderObjects, the hide and the
// orphan sweep know nothing of it. It obeys every rule above: the same
// per-miss read — which also reads the card's template, and the turn is
// served only for a landscape one (lib/cards/upright.ts, the light set held
// to the profiles; never the frame profiles here) — the same busy-storage
// answers, the same one-year immutable header and `card-<id>` tag, so
// purgeCardCdnCache removes it with the stored copies. The CDN keys on the
// whole URL, query included (every `?v=` bust relies on it; Vercel's "Cache
// keys", vercel.com/docs/caching/cdn-cache/purge, ignores the query only for
// STATIC files — this is a function, force-dynamic), so the turned and the
// plain copy are two entries that never collide. Any other `turn`,
// `turn=upright` on a back face's name or a portrait card, or any query but
// the exact `?v=<stamp>&turn=upright` / `?turn=upright` uprightRenderCdnUrl
// builds — compared as SENT, so no encoded key or value, empty pair, other
// order or other key (each would be a new cache entry, and on this path a
// new turn's CPU) — is the short-cached 404. (The stamp's value is not the
// card's to check: an export's URL must outlive a re-bake — the plain
// path's hole of the same kind.) What the copy is
// turned FROM must be landscape too: a card just moved onto a landscape
// frame keeps its portrait bake until the re-bake lands, and those bytes are
// a 503 `no-store` (lib/render/upright-image.ts), never cached sideways —
// as is any turn that fails. The turned path reads the object's BODY under
// the busy rules too: one clock (UPSTREAM_TIMEOUT_MS) for the whole body, a
// stall or a dropped body is busy storage (tried once more, after the card
// is read again), and never past UPRIGHT_MAX_SOURCE_BYTES (a declared length
// over it is cancelled unread; an undeclared one is cut off there). And
// because a turn takes a few hundred ms more than a proxy, the card is read
// ONCE MORE after it, before the answer goes out: a hide whose purge ran
// while the picture was being turned must not be refilled into the CDN for
// a year (lib/moderation/hide-card.ts: visibility, then the objects, then
// the purge). sharp is loaded on this path only (a dynamic import): the
// plain path — every gallery tile's miss — never pays for it, and neither
// path loads the frame profiles.
//
// (The PLAIN path still keys extra query parameters as entries of their
// own — a pre-existing hole, cheap there: a proxy, no CPU.)
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The slowest answer this handler gives — the upright path's: two tries of
// storage's headers AND a clocked body (5 s each), two capped error bodies,
// the pause between them, three database reads and a turn of a bake-sized
// picture (under a second) — about 22 s; the plain path's is two waits for
// headers, two capped bodies (an error answer's, or a refused picture's),
// the pause and three reads.
export const maxDuration = 30;

const SEGMENT = /^[A-Za-z0-9_\-.]+$/;
const IMMUTABLE = "public, max-age=31536000, s-maxage=31536000, immutable";
const NOT_FOUND_CACHE = "public, max-age=60";

/** Storage may take this long to START answering (its headers). Storage
 *  gives up on its own database queue after about two seconds; past this a
 *  hung socket would hold the function for its whole budget. On the PLAIN
 *  path the body has no clock: it streams at the reader's pace, and a slow
 *  phone taking a 3 MB PNG must not have it cut off. The UPRIGHT path reads
 *  the whole body itself before it turns it, on this same clock
 *  (readSource): there a stall is busy storage, not a slow reader. */
const UPSTREAM_TIMEOUT_MS = 5_000;
/** An error answer's body (a line of JSON) may take this long to read. */
const ERROR_BODY_TIMEOUT_MS = 1_000;

const notFound = () =>
  new NextResponse("Not found", { status: 404, headers: { "Cache-Control": NOT_FOUND_CACHE } });

/** Storage (or the database) had no answer: nobody caches it, ask again. */
const unavailable = () =>
  new NextResponse("Unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" } });

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type StorageAnswer =
  /** The bake. */
  | { kind: "ok"; response: Response }
  /** Storage says the object is not there. */
  | { kind: "missing" }
  /** Storage had no answer about the object; `retry` = worth one more try. */
  | { kind: "busy"; status: string; retry: boolean }
  /** Any other final refusal (a 401, a 403…). */
  | { kind: "refused"; status: string };

/** A storage answer's body, read OUT rather than cancelled (cancelling a
 *  storage answer's body hung the request under Next's fetch) — and never
 *  waited on for long: `fallback` when it does not come. */
async function readOut<T>(reading: Promise<T>, fallback: T): Promise<T> {
  let clock: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      reading,
      new Promise<T>((resolve) => {
        clock = setTimeout(() => resolve(fallback), ERROR_BODY_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(clock);
  }
}

/** An error answer's body (a line of JSON); "" when it does not come. */
const errorBody = (response: Response) => readOut(response.text().catch(() => ""), "");

/** An image answer this handler then refuses (the card left view while
 *  storage answered): its body read out and dropped, under the same cap. */
const dropBody = (response: Response) =>
  readOut(
    response.arrayBuffer().then(
      () => undefined,
      () => undefined,
    ),
    undefined,
  );

/** One request to storage for the bake, and what its answer means. */
async function askStorage(target: string): Promise<StorageAnswer> {
  // Not AbortSignal.timeout(): that would also end a body still streaming.
  const waiting = new AbortController();
  const clock = setTimeout(() => waiting.abort(new DOMException("storage did not answer in time", "TimeoutError")), UPSTREAM_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(target, { cache: "no-store", signal: waiting.signal });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { kind: "busy", status: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network", retry: true };
  } finally {
    clearTimeout(clock);
  }
  if (response.ok) return { kind: "ok", response };
  const body = await errorBody(response);
  if (response.status === 404) return { kind: "missing" };
  // Supabase answers a missing object 400 with "Object not found" in its
  // body. A 400 that says anything else — a full connection pool has
  // answered that way, and "Bucket not found" or a tenant that is not found
  // are storage's trouble, not the object's — says nothing about it.
  if (response.status === 400) return /object not found/i.test(body) ? { kind: "missing" } : { kind: "busy", status: "400", retry: true };
  if (response.status === 429) return { kind: "busy", status: "429", retry: false };
  if (response.status >= 500) return { kind: "busy", status: String(response.status), retry: true };
  return { kind: "refused", status: String(response.status) };
}

/** Is this card still shown to anyone (public or unlisted) and owned by
 *  `ownerId`? `false` when it isn't, null when the database couldn't say.
 *  For an upright copy the same read also names the card's template, and
 *  the answer says whether its frame is landscape. */
async function cardIsShown(
  cardId: string,
  ownerId: string,
  readTemplate = false,
): Promise<{ landscape: boolean } | false | null> {
  try {
    const { data, error } = await createPublicClient()
      .from("cards")
      .select(readTemplate ? "id, frame_style" : "id")
      .eq("id", cardId)
      .eq("owner_id", ownerId)
      .in("visibility", ["public", "unlisted"])
      .maybeSingle();
    if (error) return null;
    if (data === null) return false;
    const frameStyle = readTemplate ? (data as { frame_style?: unknown }).frame_style : null;
    const template = frameStyle && typeof frameStyle === "object" ? (frameStyle as { template?: unknown }).template : undefined;
    return { landscape: isLandscapeTemplateName(template) };
  } catch {
    return null;
  }
}

/** What reading the object for an upright copy came to. */
type UprightSource =
  | { kind: "ok"; bytes: Buffer; type: string }
  /** Not an image: a 404 like the plain path's. */
  | { kind: "not-image" }
  /** Past UPRIGHT_MAX_SOURCE_BYTES: no bake of ours. */
  | { kind: "too-big"; size: string }
  | Exclude<StorageAnswer, { kind: "ok" }>;

/** An image answer's body, whole, on ONE clock and never past the cap: a
 *  declared length over it is cancelled unread; an undeclared one is cut
 *  off at it; a stall or a dropped body is busy storage (worth one more
 *  try). A cancel is never awaited (a cancelled storage body has hung a
 *  request under Next's fetch — the header). */
async function readSource(response: Response): Promise<UprightSource> {
  const type = response.headers.get("content-type") ?? "application/octet-stream";
  const body = response.body;
  if (!body) return { kind: "busy", status: "no body", retry: true };
  if (!type.startsWith("image/")) {
    void body.cancel().catch(() => {});
    return { kind: "not-image" };
  }
  const declared = response.headers.get("content-length");
  if (declared !== null && Number(declared) > UPRIGHT_MAX_SOURCE_BYTES) {
    void body.cancel().catch(() => {});
    return { kind: "too-big", size: declared };
  }
  const reader = body.getReader();
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    clock = setTimeout(() => resolve("late"), UPSTREAM_TIMEOUT_MS);
  });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const next = await Promise.race([reader.read(), late]);
      if (next === "late") {
        void reader.cancel().catch(() => {});
        return { kind: "busy", status: "body timeout", retry: true };
      }
      if (next.done) break;
      total += next.value.byteLength;
      if (total > UPRIGHT_MAX_SOURCE_BYTES) {
        void reader.cancel().catch(() => {});
        return { kind: "too-big", size: `over ${UPRIGHT_MAX_SOURCE_BYTES}` };
      }
      chunks.push(next.value);
    }
  } catch {
    return { kind: "busy", status: "body dropped", retry: true };
  } finally {
    clearTimeout(clock);
  }
  return { kind: "ok", bytes: Buffer.concat(chunks), type };
}

/** One try of storage for an upright copy: its headers, then its body. */
async function fetchSource(target: string): Promise<UprightSource> {
  const answer = await askStorage(target);
  return answer.kind === "ok" ? readSource(answer.response) : answer;
}

/** The card, read for an upright copy: still shown and still landscape, or
 *  the answer to give instead (the short-cached 404, or a 503 when the
 *  database couldn't say). */
async function stillUpright(cardId: string, ownerId: string): Promise<NextResponse | null> {
  const shown = await cardIsShown(cardId, ownerId, true);
  if (shown === null) return unavailable();
  if (shown === false || !shown.landscape) return notFound();
  return null;
}

/** The upright copy of a landscape card's front bake (the header's
 *  UPRIGHT): the card read before storage, before a second try and after
 *  the turn; the object read under the busy rules; sharp loaded here only. */
async function serveUpright(target: string, cardId: string, ownerId: string, label: string): Promise<NextResponse> {
  const refused = await stillUpright(cardId, ownerId);
  if (refused) return refused;
  let source = await fetchSource(target);
  if (source.kind === "busy" && source.retry) {
    await wait(250 + Math.random() * 350);
    const gone = await stillUpright(cardId, ownerId);
    if (gone) return gone;
    source = await fetchSource(target);
  }
  if (source.kind === "missing") return notFound();
  if (source.kind === "not-image") return new NextResponse("Not found", { status: 404 });
  if (source.kind === "busy") {
    console.warn(`[render-cdn] storage had no answer for ${label}: ${source.status}`);
    return unavailable();
  }
  if (source.kind === "refused") {
    console.warn(`[render-cdn] storage refused ${label}: ${source.status}`);
    return new NextResponse("Bad gateway", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  if (source.kind === "too-big") {
    console.warn(`[render-cdn] could not turn ${label} upright: source of ${source.size} bytes`);
    return unavailable();
  }
  let turned: { bytes: Buffer; contentType: string };
  try {
    const { turnStoredRenderUpright } = await import("@/lib/render/upright-image");
    turned = await turnStoredRenderUpright(source.bytes, source.type);
  } catch (err) {
    console.warn(`[render-cdn] could not turn ${label} upright: ${err instanceof Error ? err.message : "error"}`);
    return unavailable();
  }
  // Once more, now the turn is done (the header: a hide's purge may have
  // run meanwhile, and this answer would refill the CDN for a year).
  const hidden = await stillUpright(cardId, ownerId);
  if (hidden) return hidden;
  return new NextResponse(new Uint8Array(turned.bytes), {
    status: 200,
    headers: {
      "Content-Type": turned.contentType,
      "Cache-Control": IMMUTABLE,
      "Vercel-Cache-Tag": cardCacheTag(cardId),
      "Content-Length": String(turned.bytes.byteLength),
    },
  });
}

export async function GET(request: NextRequest, context: { params: Promise<unknown> }) {
  const { path } = ((await context.params) ?? {}) as { path?: string[] };
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base || !Array.isArray(path) || path.length === 0) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (path.some((seg) => !SEGMENT.test(seg) || seg === "." || seg === "..")) {
    return new NextResponse("Not found", { status: 404 });
  }
  const cardId = bakeObjectCardId(path.join("/"));
  if (!cardId) return notFound();
  // An upright copy (the header): only `turn=upright`, only on a FRONT bake.
  const turn = request.nextUrl.searchParams.get(UPRIGHT_TURN_PARAM);
  if (turn !== null && (turn !== UPRIGHT_TURN_VALUE || !isFrontBakeObject(path.join("/")))) return notFound();
  const upright = turn === UPRIGHT_TURN_VALUE;
  // …asked in the ONE spelling uprightRenderCdnUrl builds, compared as sent
  // (lib/cards/render-cdn.ts isCanonicalUprightQuery): any other spelling is
  // another cache entry and another turn, so the short-cached 404, unread.
  if (upright && !isCanonicalUprightQuery(request.nextUrl.search)) return notFound();
  const version = request.nextUrl.searchParams.get("v");
  const target = `${base}/storage/v1/object/public/card-renders/${path.join("/")}${
    version ? `?v=${encodeURIComponent(version)}` : ""
  }`;
  // The upright copy has its own path (the header): the card read before,
  // between and after, the body under the busy rules, sharp loaded there.
  if (upright) return serveUpright(target, cardId, path[0].toLowerCase(), path.join("/"));
  // The database first, storage only for a card that is still shown — not
  // both at once: cancelling the body of a storage answer we then refused
  // hung the request under Next's fetch (local smoke test, 2026-09-29).
  const shown = await cardIsShown(cardId, path[0].toLowerCase());
  if (shown === false) return notFound();
  if (shown === null) return unavailable();
  let answer = await askStorage(target);
  if (answer.kind === "busy" && answer.retry) {
    await wait(250 + Math.random() * 350);
    // The database again, right before storage is asked again (the header).
    const still = await cardIsShown(cardId, path[0].toLowerCase());
    if (still === false) return notFound();
    if (still === null) return unavailable();
    answer = await askStorage(target);
  }
  if (answer.kind === "missing") return notFound();
  if (answer.kind === "busy") {
    console.warn(`[render-cdn] storage had no answer for ${path.join("/")}: ${answer.status}`);
    return unavailable();
  }
  if (answer.kind === "refused") {
    // Not ours to explain — and never one to cache.
    console.warn(`[render-cdn] storage refused ${path.join("/")}: ${answer.status}`);
    return new NextResponse("Bad gateway", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  const upstream = answer.response;
  if (!upstream.body) return unavailable();
  const type = upstream.headers.get("content-type") ?? "application/octet-stream";
  if (!type.startsWith("image/")) {
    return new NextResponse("Not found", { status: 404 });
  }
  // The database ONCE MORE, now storage has answered and before the picture
  // goes out (the header, "Read again after storage"): a hide that committed
  // while storage was answering has purged, or is about to purge, the tag
  // this answer would refill.
  const stillShown = await cardIsShown(cardId, path[0].toLowerCase());
  if (stillShown === false || stillShown === null) {
    await dropBody(upstream);
    return stillShown === false ? notFound() : unavailable();
  }
  const headers = new Headers({
    "Content-Type": type,
    "Cache-Control": IMMUTABLE,
    "Vercel-Cache-Tag": cardCacheTag(cardId),
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  const etag = upstream.headers.get("etag");
  if (etag) headers.set("ETag", etag);
  return new NextResponse(upstream.body, { status: 200, headers });
}
