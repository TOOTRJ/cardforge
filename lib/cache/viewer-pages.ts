import "server-only";

import { updateTag } from "next/cache";

// ---------------------------------------------------------------------------
// "The signed-in viewer changed" — a sign-in, a sign-out, a finished
// onboarding step.
//
// What has to happen then is in the BROWSER: the pages it already holds were
// drawn for the viewer as they were (signed out, not onboarded, the old
// handle), so the router must drop every copy and ask again. Nothing has to
// happen on the SERVER: a page that depends on who is looking is rendered per
// request and never cached, and a cached page is the same for everyone (the
// marketing chrome reads no cookie; a visitor with a session is rewritten to
// a dynamic twin by proxy.ts).
//
// These actions used to call `revalidatePath("/", "layout")`. It does the
// browser's half — and it also expires EVERY cached page of the site on the
// server, because every page carries the root layout's tag: each sign-in,
// sign-up and sign-out made every static page, list page and card page be
// rendered again on its next visit (2026-12 Vercel cost audit: about a
// hundred site-wide purges a day).
//
// So the signal is a tag no cache entry carries. Expiring a tag from a Server
// Action is what tells Next's router to drop its whole cache
// (next/dist/server/app-render/action-handler.js: a tag expired with no
// profile → `x-action-revalidated`, "static and dynamic" — exactly what the
// path purge sent), and with nothing tagged, nothing on the server is touched.
// A sign-in or sign-out also sets cookies, which sends the same signal by
// itself; the tag makes it explicit, and covers the steps that set none.
//
// tests/unit/cache/no-site-wide-purge.test.ts keeps the path purge from
// coming back.
// ---------------------------------------------------------------------------

/** Carried by NO cached page or cached read — never tag anything with it. */
export const VIEWER_PAGES_TAG = "viewer-pages";

/**
 * Make the browser drop every page it holds and fetch what it shows again.
 * Server Actions only (`updateTag` throws anywhere else): the signal travels
 * on the action's own response.
 */
export function refreshViewerPages(): void {
  updateTag(VIEWER_PAGES_TAG);
}
