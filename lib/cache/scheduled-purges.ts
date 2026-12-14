import "server-only";

import { revalidateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { CHALLENGE_NAV_TAG } from "@/lib/challenges/queries";
import { SITE_UPDATES_TAG } from "@/lib/updates/queries";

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
