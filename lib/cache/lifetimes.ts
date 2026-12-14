// ---------------------------------------------------------------------------
// How long a cached read lives when every change to its data PURGES it.
//
// A static page lives no longer than the shortest-lived cached read in its
// render (next/dist/server/web/spec-extension/unstable-cache.js lowers the
// page's own `revalidate` to the read's). The header draws on EVERY page —
// the what's-new ribbon, the challenge pill — so while those reads lived five
// minutes, every page of the site was rendered again every five minutes it
// was visited, Terms and Privacy included, whatever `revalidate` the page
// itself asked for (2026-12 Vercel cost audit).
//
// These reads change only when an admin saves something (the save expires
// the read's tag, and with it every page that drew it) or when a scheduled
// row's time comes (the ten-minute cron expires the tag then:
// lib/cache/scheduled-purges.ts). So the lifetime is a backstop for a change
// made outside the app — a row edited in the database by hand — never the
// way a change reaches the site. No imports: read by server modules and tests.
// ---------------------------------------------------------------------------

/** One day. A read that uses it MUST be tagged, and every writer of its data
 *  must expire that tag (tests/unit/cache/tag-purged-reads.test.ts). */
export const TAG_PURGED_CACHE_SECONDS = 86_400;

/** Five minutes: what every page lived before the header's reads went to a
 *  day. Kept for a render that could not be trusted for longer — one that
 *  saw a failed database read (lib/cache/render-health.ts), a card page
 *  whose tags did not all fit (lib/cache/card-page-embeds.ts). */
export const DEGRADED_RENDER_SECONDS = 300;
