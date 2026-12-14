import "server-only";

import { unstable_cache } from "next/cache";
import { DEGRADED_RENDER_SECONDS } from "@/lib/cache/lifetimes";

// ---------------------------------------------------------------------------
// A page built while the database could not be read must not be kept long.
//
// Most reads on a page swallow a failure and draw "nothing": a card that
// "does not exist" (a 404), no comments, an empty row, the default pips, a
// frame without its admin override. While every page lived five minutes —
// the header's reads kept it there, whatever `revalidate` the page asked for
// — such a page healed by itself on the next rebuild. A page that lives an
// hour or a day does not: one 429 from a busy database at the moment a
// crawler rebuilds a public card's page would be a 404 for a day
// (the 2026-12 cache change's independent check, finding 1).
//
// So the rule is the old lifetime for a render that saw a failed read:
//
//   * every database request of the cookie-free and the cookie-bound server
//     clients goes through `readHealthFetch` (lib/supabase/public.ts,
//     lib/supabase/server.ts); an answer that says "busy" or "down" — 429,
//     408, any 5xx, no answer at all — calls `shortenDegradedRender()`;
//   * `shortenDegradedRender()` reads a five-minute `unstable_cache` entry.
//     In a STATIC render that lowers the page's own lifetime to five minutes
//     (unstable-cache.js: a page lives no longer than the shortest cached
//     read in its render) — a 404 the render then answers included. In a
//     per-request render it changes nothing.
//
// A 4xx is not a failure here: a missing column, a refused row or a
// "no rows" answer fails the same way on every retry. The database client
// tries a read again by itself after a 503 or no answer (three more times);
// a render whose second try got through is kept five minutes all the same —
// the hook sees each try, and errs on the short side.
//
// One place the request-level hook cannot reach: a read made INSIDE another
// `unstable_cache` callback (the header's day-long reads). Next runs a
// nested cached read uncached and outside the page's scope, so those reads
// throw on a failure — a throw is never stored — and their wrapper calls
// `shortenDegradedRender()` itself, from the page's scope
// (lib/updates/queries.ts, lib/challenges/queries.ts, lib/creator/lab.ts,
// lib/cards/frame-profile-overrides.ts).
// ---------------------------------------------------------------------------

// Made on first use, inside the try: this module is imported by both
// database clients, i.e. by nearly everything — nothing may throw at import.
let shortLife: (() => Promise<number>) | null = null;

/**
 * This render could not read something it draws: if it is a static page's,
 * keep the page five minutes, not its usual lifetime. Never throws — outside
 * a render (a script, a test with no cache) there is nothing to shorten.
 */
export async function shortenDegradedRender(): Promise<void> {
  try {
    shortLife ??= unstable_cache(async () => 0, ["degraded-render"], {
      revalidate: DEGRADED_RENDER_SECONDS,
    });
    await shortLife();
  } catch {
    // No cache to read from: not a render.
  }
}

/** An answer that means "try again later", not "no". */
export function isTransientFailureStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * `fetch` for the server's database clients: the same request, and a render
 * that gets a transient failure for an answer is marked short-lived before
 * the caller sees it. The caller's own handling (an error object, a thrown
 * network error) is unchanged.
 */
export const readHealthFetch: typeof fetch = async (input, init) => {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    await shortenDegradedRender();
    throw error;
  }
  if (isTransientFailureStatus(response.status)) await shortenDegradedRender();
  return response;
};
