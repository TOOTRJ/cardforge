import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import {
  EMBED_EXPIRY_BATCH_MAX,
  expireCardBakes,
  expireCardEmbeds,
  expireCardListings,
  expireCardTiles,
} from "@/lib/cache/card-page-embeds";
import { purgeCardCdnCache } from "@/lib/cards/cache-purge";
import { notifyIndexNow } from "@/lib/seo/indexnow";

// ---------------------------------------------------------------------------
// Cache invalidation for card mutations — shared by the owner's actions
// (lib/cards/actions.ts) and admin moderation (lib/moderation/actions.ts), so
// "hide" and "make private" purge exactly the same surfaces. Plain module, not
// "use server": these are helpers, not endpoints.
// ---------------------------------------------------------------------------

/**
 * Purge the ISR'd discovery pages (home trending/stats, challenges index,
 * every challenge detail). Card mutations are rare relative to reads, so
 * eager purging keeps those pages fresh without shrinking their
 * revalidate windows. Like-toggles deliberately do NOT purge — the ISR
 * window absorbs that churn.
 */
function revalidateDiscoverySurfaces() {
  revalidatePath("/");
  revalidatePath("/challenges");
  // Purges every /challenges/[slug] page — a published card may be an
  // entry in whichever challenge matches its tags; resolving which one
  // isn't worth a lookup when the purge is this cheap.
  revalidatePath("/challenges/[slug]", "page");
}

/**
 * The ISR'd list pages a card's TILE is drawn on, as their route files are
 * named — `revalidatePath(route, "page")` takes the file-system route, with
 * its route group (tests/unit/cards/revalidate-after-bake.test.ts holds each
 * to its `page.tsx`).
 */
export const BAKED_TILE_PAGE_ROUTES = [
  "/(marketing)",
  "/(marketing)/gallery",
  "/(marketing)/challenges",
  "/(marketing)/challenges/[slug]",
  "/(marketing)/frames",
] as const;

/**
 * What a deferred bake adds to its revalidation once the render is
 * persisted — from inside the action's `after()` callback (`afterBake`).
 * The plain paths again do NOTHING there: Next runs an after() callback's
 * revalidations only for tags the request has not already revalidated
 * (next/dist/server/revalidation-utils.js withExecuteRevalidates →
 * diffRevalidationState), and the action has just revalidated those very
 * paths. The PAGE form of the same routes is another tag (`<route>/page`,
 * one of the page's own implicit tags), so it is not dropped: the list pages
 * built while the bake ran — drawing the live preview
 * (lib/cards/bake-core.ts REBAKE_PENDING_RENDER) — are rebuilt with the
 * thumb as soon as it exists, not at the end of their ISR window (measured
 * on a production build, 2026-10-09: /gallery showed the new thumb 4.9 s
 * after the save instead of 5 min). Only the ISR'd LIST pages; profiles and
 * the dashboard render per request. The static card page is NOT one of them
 * — by route it would expire every card's page on every save — it gets its
 * own path once the bake is done (revalidateCardPaths `cardPageAfterBake`).
 * Best effort: correctness never depends on it (the live preview IS the
 * saved card).
 */
function revalidateBakedTilePages() {
  for (const route of BAKED_TILE_PAGE_ROUTES) revalidatePath(route, "page");
}

/** The list surfaces a card mutation touches (no per-card paths).
 *  `afterBake`: called from an after() callback once a deferred bake has
 *  persisted — see revalidateBakedTilePages.
 *  `privateCard`: the card is private after the change and was before it
 *  (a draft saved, edited or deleted) — no PUBLIC list ever drew it, so only
 *  the owner's own pages are refreshed. A draft's save used to expire the
 *  home page, the gallery, the frame gallery and every challenge page
 *  (2026-12 Vercel cost audit). A card that LEAVES public view is never
 *  `privateCard`: its caller purges through purgeHiddenCard(s). */
export function revalidateCardListSurfaces(options: { afterBake?: boolean; privateCard?: boolean } = {}) {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/cards");
  if (options.privateCard) return;
  revalidatePath("/gallery");
  // The frame gallery's examples (TODO NV8): a card made private, hidden or
  // deleted leaves its tile on the next request, not at the end of the
  // page's 5-minute ISR window.
  revalidatePath("/frames");
  revalidateDiscoverySurfaces();
  if (options.afterBake) revalidateBakedTilePages();
}

/**
 * The card page's route as its file is named (TODO CP2a: `force-static` +
 * ISR for a signed-out visitor). `revalidatePath(CARD_PAGE_ROUTE, "page")`
 * expires EVERY card's page — for a change that can't name the pages it
 * touches (a renamed handle, a card whose slug or owner is unknown). A card
 * that can be named is revalidated by its own path (revalidateCardPages).
 */
export const CARD_PAGE_ROUTE = "/(marketing)/card/[username]/[slug]";

/** A card whose static page a change must refresh: its id, and its slug and
 *  owner's handle where known. */
export type CardPageRef = { id: string; slug?: string | null; ownerUsername?: string | null };

/** Expire every card's static page (a renamed handle: its cards' pages under
 *  the old one must 404 now, not at the end of their ISR window). */
export function revalidateEveryCardPage() {
  revalidatePath(CARD_PAGE_ROUTE, "page");
}

/**
 * Refresh the static page of each card — its canonical path and the legacy
 * slug-only redirector — and the OTHER card pages that draw it (its tile in
 * their rows, its name as a remix's parent, its place in a deck's fan:
 * lib/cache/card-page-embeds.ts). A card whose page can't be named (no slug,
 * or no owner handle — a sweep that holds ids alone) expires every card page
 * once instead: never a public page left up after its card went out of
 * view. So does a call for more cards than EMBED_EXPIRY_BATCH_MAX (a big
 * library made private, an account deleted): one tag, not thousands.
 */
export function revalidateCardPages(cards: readonly CardPageRef[]) {
  let everyPage = cards.length > EMBED_EXPIRY_BATCH_MAX;
  for (const card of cards) {
    if (card.slug) revalidatePath(`/card/${card.slug}`);
    if (card.slug && card.ownerUsername) revalidatePath(`/card/${card.ownerUsername}/${card.slug}`);
    else everyPage = true;
  }
  if (everyPage) revalidateEveryCardPage();
  else expireCardEmbeds(cards.map((card) => card.id));
}

/**
 * Cards whose PICTURE was baked again with nothing else changed — the
 * owner's "update the look", a pip or symbol sweep, the admin's re-bake
 * script. A bake's address carries its version (`?v=`) and is served
 * immutable for a year, so a page built before the bake keeps showing the
 * old picture: the cards' own static pages (by their bake tag — an id is all
 * a sweep holds) and the pages that draw their tiles as their own are
 * expired — not the pages that only list them among other people's newest
 * cards (expireCardTiles: the card is where it was, and that row would
 * expire every page of its type). Called AFTER the bakes, never before them.
 *
 * `listings`: the old picture must not STAY anywhere — something was taken
 * OFF the cards (a custom pip or symbol removed or replaced, by its owner or
 * by moderation). The pages that list them are expired too.
 */
export function expireRebakedCardPages(
  cardIds: readonly string[],
  options: { max?: number; listings?: boolean } = {},
) {
  if (cardIds.length === 0) return;
  if (cardIds.length > (options.max ?? EMBED_EXPIRY_BATCH_MAX)) {
    revalidateEveryCardPage();
    return;
  }
  expireCardBakes(cardIds);
  if (options.listings) expireCardEmbeds(cardIds);
  else expireCardTiles(cardIds);
}

/**
 * Cards the PLATFORM re-baked outside any save — the automatic re-bake
 * (lib/cards/auto-rebake.ts) picking up a card whose own bake had not landed
 * yet, or the few a sweep left behind. Exactly what a save's own bake
 * refreshes, and nothing else: the cards' static pages and the pages that
 * draw their tiles (expireRebakedCardPages), and the ISR'd list pages a tile
 * is drawn on (BAKED_TILE_PAGE_ROUTES).
 *
 * The automatic re-bake used to expire the WHOLE site after any run that
 * baked a card. On production that was about 33 times a day, nearly always
 * for ONE card — a card saved seconds before the cron's tick, its own bake
 * still on its way — and a site expired every 45 minutes rebuilds a card
 * page on nearly every visit, however long the page may live (measured on
 * the day the card page went to a day, 2026-12-14). A real sweep still
 * expires everything (EXACT_REBAKE_PURGE_MAX).
 */
export function revalidateRebakedCards(cardIds: readonly string[]) {
  if (cardIds.length === 0) return;
  expireRebakedCardPages(cardIds);
  revalidateBakedTilePages();
}

/** Past this many cards re-baked in one run, the automatic re-bake is a
 *  sweep: it expires every page once it is done, as it always did. */
export const EXACT_REBAKE_PURGE_MAX = EMBED_EXPIRY_BATCH_MAX;

export function revalidateCardPaths(
  slug: string,
  ownerUsername?: string | null,
  options: {
    /** The card's visibility after the mutation. Private cards are never
     *  announced to search engines; anything else (including a card that just
     *  became private or was deleted — pass nothing) is, so engines recrawl
     *  the URL and see the new page or its 404. */
    visibility?: string | null;
    /** Called from an after() callback once the deferred bake has persisted:
     *  also rebuild the ISR'd list pages by their PAGE tag (the plain paths
     *  are skipped there — revalidateBakedTilePages). */
    afterBake?: boolean;
    /** A save that bakes after the response: leave the static card page to
     *  the call after the bake (`afterBake`). Next drops, in an after()
     *  callback, a path the request already revalidated — so a page
     *  revalidated now would be rebuilt with the live preview during the bake
     *  and keep it for its whole ISR window. Left alone, a signed-out visitor
     *  sees the card as it was for the seconds the bake takes, then the baked
     *  card. The caller's after() must call again in every outcome. */
    cardPageAfterBake?: boolean;
    /** The card's id: the OTHER card pages that draw it are expired with its
     *  own (lib/cache/card-page-embeds.ts) — left to the call after the bake
     *  with `cardPageAfterBake`, like the card's page — and, `afterBake`,
     *  the card's own page by its bake tag, which Next never drops. The call
     *  after a bake refreshes the pages that draw the card as their own; a
     *  call with no bake (a card that left view) the pages that only list it
     *  too. A caller that holds the id passes it. */
    cardId?: string;
    /** The card's ADDRESS moved while it stays in view (an edit gave it a
     *  new slug): the pages that only LIST it link to the old one, and
     *  nothing else a save does refreshes them. Expired now, in the request,
     *  by the listing's tag alone — the embeds wait for the bake, and a tag
     *  expired here would be dropped there. Needs `cardId`. */
    addressMoved?: boolean;
  } = {},
) {
  // Private after the change: no public list drew it (a card that LEFT
  // public view is purged by purgeHiddenCard, which passes no visibility).
  revalidateCardListSurfaces({ afterBake: options.afterBake, privateCard: options.visibility === "private" });
  if (options.cardId) {
    if (options.afterBake) {
      // A save's bake has landed: the card's LOOK changed. A card that also
      // left view, came into it or moved was expired in full by its request
      // (purgeHiddenCard; a new slug: expireCardListings).
      expireCardTiles([options.cardId]);
      expireCardBakes([options.cardId]);
    } else if (!options.cardPageAfterBake) {
      // No bake follows: a card that left view or was deleted — every page
      // that shows it, the ones that only list it too.
      expireCardEmbeds([options.cardId]);
    }
    if (options.addressMoved) expireCardListings([options.cardId]);
  }
  // Legacy slug-only path still serves as the redirector — busting its
  // cache keeps stale redirects from sticking after a slug edit.
  revalidatePath(`/card/${slug}`);
  if (ownerUsername) {
    revalidatePath(`/profile/${ownerUsername}`);
    // Canonical public detail URL (Phase 11 chunk 11).
    if (!options.cardPageAfterBake) revalidatePath(`/card/${ownerUsername}/${slug}`);
    if (options.visibility !== "private") {
      // Off the request path — IndexNow is best-effort and never delays a save.
      after(() =>
        notifyIndexNow([`/card/${ownerUsername}/${slug}`, `/profile/${ownerUsername}`]),
      );
    }
  } else if (cardPageIsUnnamed(options)) {
    revalidateEveryCardPage();
  }
}

/**
 * The owner's handle could not be read (a failed lookup: both readers answer
 * null on any error), so the card's own page has no path to revalidate — and
 * the page lives a day. Every card page is expired once instead, as the bulk
 * form does for a card it cannot name: never a card that was hidden, made
 * private or deleted left up until tomorrow. By ROUTE, not by the card's bake
 * tag: a tag expired here would be dropped from the after() of a save that
 * bakes (expireCardBakes). Not for a call that leaves the page to the bake
 * (`cardPageAfterBake`; the call after it expires the page by tag, which
 * needs no handle), and not for a card that is private before and after — it
 * has no public page.
 */
function cardPageIsUnnamed(options: { visibility?: string | null; afterBake?: boolean; cardPageAfterBake?: boolean }) {
  return !options.cardPageAfterBake && !options.afterBake && options.visibility !== "private";
}

/**
 * A card stopped being publicly visible (made private, deleted, or hidden by
 * an admin): drop every cache that could still show it — the Next caches of
 * its pages AND the CDN copy of its share image.
 */
export async function purgeHiddenCard(
  card: { id: string; slug: string | null },
  ownerUsername: string | null | undefined,
  options: {
    /** The card was PRIVATE all along (a draft deleted): no public list or
     *  other card's page ever drew it. Its own caches are still dropped. */
    wasPrivate?: boolean;
  } = {},
): Promise<void> {
  if (card.slug) {
    revalidateCardPaths(card.slug, ownerUsername, {
      cardId: card.id,
      ...(options.wasPrivate ? { visibility: "private" } : {}),
    });
  } else {
    revalidateCardListSurfaces({ privateCard: options.wasPrivate });
    expireCardEmbeds([card.id]);
  }
  revalidatePath(`/api/cards/${card.id}/og`);
  await purgeCardCdnCache([card.id]);
}

/**
 * The Next half of purgeHiddenCards: the lists, each card's static page
 * (revalidateCardPages: by its path where the ref names it), the pages that
 * draw it, its share image's route. Nothing awaited, nothing that can fail —
 * a caller whose CDN purge runs after the response (account deletion: a big
 * library is many purge calls) makes THIS call in the request, where a
 * stopped function cannot lose it.
 */
export function revalidateHiddenCards(cards: readonly CardPageRef[]): void {
  revalidateCardListSurfaces();
  revalidateCardPages(cards);
  for (const card of cards) revalidatePath(`/api/cards/${card.id}/og`);
}

/** Bulk form of purgeHiddenCard for the multi-select actions and the storage
 *  sweep: revalidateHiddenCards, then the CDN's copies. */
export async function purgeHiddenCards(cards: readonly CardPageRef[]): Promise<void> {
  revalidateHiddenCards(cards);
  await purgeCardCdnCache(cards.map((card) => card.id));
}
