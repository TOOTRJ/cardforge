import "server-only";

import { revalidateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { CHALLENGE_NAV_TAG } from "@/lib/challenges/queries";
import { SITE_UPDATES_TAG } from "@/lib/updates/queries";
import { expireCardBakes, expireCardEmbeds, expireCardListings, expireProfileEmbeds } from "@/lib/cache/card-page-embeds";
import { expireRebakedCardPages } from "@/lib/cards/revalidate";

// ---------------------------------------------------------------------------
// The header's two reads that change BY THE CLOCK, with no save to purge them:
//
//   * the what's-new ribbon and /news — a site update scheduled for later is
//     public (RLS) the moment its `publish_at` passes;
//   * the challenge pill — a challenge's window opens at `starts_at` and
//     closes at `ends_at`.
//
// Both reads live a day (lib/cache/lifetimes.ts), so the clock's changes are
// announced here: the ten-minute cron (/api/cron/publish-articles) expires a
// read's tag when one of its times fell inside the last two runs. Two, not
// one: a run Vercel skips or delays must not leave a release waiting for the
// day-long backstop, and the price is one purge more for an event that
// happens a few times a month. Expired at once (`expire: 0`), not "max" —
// stale-while-revalidate would show the first visitor of every page the old
// header once more, hours later on a quiet page.
//
// A save in the admin still purges by itself, at once
// (lib/updates/actions.ts, lib/challenges/actions.ts).
//
// The same run is the SAFETY NET of the static card page
// (expireRecentlyChangedCardPages, below). A card's change expires the pages
// that show it at once, from the request that made it — but part of that
// runs in a callback after the response (the bake comes first), and Next
// flushes such a callback's revalidations only when it ENDS: a function
// stopped before that (a sweep of forty bakes in a 60-second action, a bake
// that runs out of memory) loses them. While the page lived five minutes
// that healed by itself; at a day it would not. So every run expires again
// the pages of the cards whose row or picture changed since the last two
// runs. It is never the way a change reaches the site — only what bounds a
// lost one to minutes.
// ---------------------------------------------------------------------------

/** The cron's interval (vercel.json: every 10 minutes). */
export const SCHEDULED_PURGE_INTERVAL_MS = 10 * 60_000;

/** How far back a run looks: two intervals and a little slack for a run that
 *  starts late. */
export const SCHEDULED_PURGE_LOOKBACK_MS = 2 * SCHEDULED_PURGE_INTERVAL_MS + 2 * 60_000;

export type ScheduledPurgeResult = {
  /** A site update's release time passed: the ribbon and /news were purged. */
  siteUpdates: boolean;
  /** A challenge's window opened or closed: the header's pill was purged. */
  challengeNav: boolean;
};

type Client = SupabaseClient<Database>;

/**
 * Expire the header reads whose data changed by the clock since the last two
 * runs. Service role (the cron route): it must see a scheduled row the moment
 * its time passes, whatever RLS shows. A read that can't be checked is
 * logged and left for the next run — never a purge "to be safe" every ten
 * minutes, which is what the day-long lifetime replaced.
 */
export async function expireDueScheduledReads(
  admin: Client,
  now: Date = new Date(),
): Promise<ScheduledPurgeResult> {
  const until = now.toISOString();
  const since = new Date(now.getTime() - SCHEDULED_PURGE_LOOKBACK_MS).toISOString();

  const [updates, opened, closed] = await Promise.all([
    admin
      .from("site_updates")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true)
      .gt("publish_at", since)
      .lte("publish_at", until),
    admin
      .from("challenges")
      .select("id", { count: "exact", head: true })
      .gt("starts_at", since)
      .lte("starts_at", until),
    admin
      .from("challenges")
      .select("id", { count: "exact", head: true })
      .gt("ends_at", since)
      .lte("ends_at", until),
  ]);

  for (const [name, answer] of [
    ["site_updates", updates],
    ["challenges (opened)", opened],
    ["challenges (closed)", closed],
  ] as const) {
    if (answer.error) console.warn(`[scheduled-purges] ${name} could not be read: ${answer.error.message}`);
  }

  const siteUpdates = (updates.count ?? 0) > 0;
  const challengeNav = (opened.count ?? 0) > 0 || (closed.count ?? 0) > 0;
  if (siteUpdates) revalidateTag(SITE_UPDATES_TAG, { expire: 0 });
  if (challengeNav) revalidateTag(CHALLENGE_NAV_TAG, { expire: 0 });
  return { siteUpdates, challengeNav };
}

export type ChangedCardPurgeResult = {
  /** Cards whose row or picture changed inside the look-back. */
  cards: number;
  /** Too many to name: every card page was expired once instead. */
  everyCardPage: boolean;
  /** Cards that are PRIVATE now and whose row changed inside the look-back —
   *  among them the ones that just left view. */
  hidden: number;
  /** Owners whose own symbols changed inside the look-back. */
  symbolOwners: number;
};

/**
 * The static card page's safety net (see the header): expire again, by their
 * tags, the pages of every card whose ROW (`updated_at`: an edit, a change
 * of visibility — never a like, a view or a render write, migration 0162's
 * trigger) or PICTURE (`rendered_at`: a save's bake, a sweep, the automatic
 * re-bake between its batches) changed since the last two runs — the card's
 * own page and the pages that draw it as their own (expireRebakedCardPages:
 * never the pages that only list it among other people's newest cards — the
 * card is in view at its address, and that row is on every page of its
 * type). More than SAFETY_NET_CARDS_MAX (a renderer sweep in full flow)
 * expires every card page once.
 *
 * And the owners whose own symbols changed: their change expires their
 * pages after the response by design (lib/symbols/rebake.ts), behind a sweep
 * that can be stopped.
 *
 * A card that LEFT VIEW is purged by its own request — but a request can be
 * stopped between the write and the purge, and its page is someone's
 * "nobody but me". So the private rows that changed are read too, and every
 * tag a page could still hold one under is expired (its own page, its tile
 * on its owner's pages, its place in a listing); a card that went unlisted
 * loses its place in the listings the same way. Neither costs a rebuild
 * unless a page really was left behind: no page built since names a private
 * card, or lists an unlisted one. A draft is one of those rows (nothing says
 * a private card was ever public), so this read never falls back to "every
 * card page": past SAFETY_NET_HIDDEN_MAX the newest are named.
 *
 * What it cannot see is a row that is GONE (a deleted card, a deleted
 * account, a symbol deleted for good): those writers expire in the request.
 * A read that fails is logged and left to the next run.
 */
/** The cards that HAVE a static page, or a tile on someone else's: a private
 *  card has neither. Without this the safety net counted every draft saved —
 *  the busiest writes of all — toward "too many to name", and past
 *  EMBED_EXPIRY_BATCH_MAX of them it expired EVERY card page, every ten
 *  minutes (production, the day it shipped, 2026-12-14). The private rows
 *  are read apart, and never count toward that. */
const PAGED_VISIBILITIES = ["public", "unlisted"];

/** How many changed cards a run names by their tags (two tags a card).
 *  Several times a busy twenty minutes of public saves (14 cards at the
 *  measured hour), so what falls to "every card page" is a renderer sweep —
 *  which expires every page when it is done anyway. */
export const SAFETY_NET_CARDS_MAX = 100;

/** How many private cards a run names (three tags a card), newest first. */
export const SAFETY_NET_HIDDEN_MAX = 100;

export async function expireRecentlyChangedCardPages(
  admin: Client,
  now: Date = new Date(),
): Promise<ChangedCardPurgeResult> {
  const since = new Date(now.getTime() - SCHEDULED_PURGE_LOOKBACK_MS).toISOString();
  // One row past the limit says "too many to name" without reading them all.
  const limit = SAFETY_NET_CARDS_MAX + 1;

  const [edited, baked, hidden, symbols] = await Promise.all([
    admin
      .from("cards")
      .select("id, visibility")
      .in("visibility", PAGED_VISIBILITIES)
      .gt("updated_at", since)
      .limit(limit),
    admin.from("cards").select("id").in("visibility", PAGED_VISIBILITIES).gt("rendered_at", since).limit(limit),
    admin
      .from("cards")
      .select("id")
      .eq("visibility", "private")
      .gt("updated_at", since)
      .order("updated_at", { ascending: false })
      .limit(SAFETY_NET_HIDDEN_MAX),
    admin.from("custom_symbols").select("owner_id").gt("updated_at", since).limit(200),
  ]);
  for (const [name, answer] of [
    ["cards (edited)", edited],
    ["cards (baked)", baked],
    ["cards (private)", hidden],
    ["custom_symbols", symbols],
  ] as const) {
    if (answer.error) console.warn(`[scheduled-purges] ${name} could not be read: ${answer.error.message}`);
  }

  const cardIds = [...new Set([...(edited.data ?? []), ...(baked.data ?? [])].map((row) => row.id))];
  const everyCardPage = cardIds.length > SAFETY_NET_CARDS_MAX;
  // Past the limit it expires every card page once (expireRebakedCardPages).
  expireRebakedCardPages(cardIds, { max: SAFETY_NET_CARDS_MAX });

  // The cards that may have LEFT a page behind (see above). With every card
  // page expired there is none left to name.
  const hiddenIds = [...new Set((hidden.data ?? []).map((row) => row.id))];
  if (!everyCardPage) {
    expireCardListings((edited.data ?? []).filter((row) => row.visibility === "unlisted").map((row) => row.id));
    expireCardBakes(hiddenIds);
    expireCardEmbeds(hiddenIds);
  }

  const owners = [...new Set((symbols.data ?? []).map((row) => row.owner_id))];
  expireProfileEmbeds(owners);

  return {
    cards: cardIds.length,
    everyCardPage,
    hidden: hiddenIds.length,
    symbolOwners: owners.length,
  };
}
