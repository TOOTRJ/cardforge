import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cronRouteGuard } from "@/lib/api/cron-auth";
import { announceDueArticles } from "@/lib/content/article-publish";
import { expireDueScheduledReads, expireRecentlyChangedCardPages } from "@/lib/cache/scheduled-purges";

// ---------------------------------------------------------------------------
// /api/cron/publish-articles — the scheduled release of composer articles
// (migration 0160). Every 10 minutes (vercel.json). A scheduled article is
// already PUBLIC the moment its publish_at passes (RLS: is_published AND
// publish_at <= now(); the cached reads catch up within 5 minutes); this run
// is what makes it land everywhere at once — the article, the hubs, the
// sitemap, /llms.txt and the RSS feed purged, IndexNow told — and stamps
// `announced_at` so each release is announced once.
//
// The same run announces the header's two reads that change by the clock — a
// site update whose scheduled time passed, a challenge whose window opened
// or closed (lib/cache/scheduled-purges.ts): those reads live a day, so this
// is how a scheduled release reaches the ribbon and the pill. It runs even
// when the articles' half fails, and its own failure never fails the run.
//
// And it is the static card page's safety net: the pages of the cards that
// changed since the last two runs are expired again, for a change whose own
// expiry was lost with a stopped function (same file). Its failure never
// fails the run either.
//
// Idempotent; safe to call by hand:
//
//   curl https://www.pipglyph.com/api/cron/publish-articles \
//        -H "Authorization: Bearer $CRON_SECRET"
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = cronRouteGuard(request);
  if (denied) return denied;
  const admin = createAdminClient();
  // First, and on its own: a failed article release must not hold the
  // header's scheduled changes back, nor the other way round.
  let scheduled: Awaited<ReturnType<typeof expireDueScheduledReads>> | { error: string };
  try {
    scheduled = await expireDueScheduledReads(admin);
  } catch (err) {
    scheduled = { error: err instanceof Error ? err.message : "Unknown error" };
    console.warn(`[scheduled-purges] ${scheduled.error}`);
  }
  let changedCards: Awaited<ReturnType<typeof expireRecentlyChangedCardPages>> | { error: string };
  try {
    changedCards = await expireRecentlyChangedCardPages(admin);
    // One line a run that expired something: what the safety net names is
    // otherwise only in a response nobody reads.
    if (changedCards.cards > 0 || changedCards.hidden > 0 || changedCards.symbolOwners > 0) {
      console.log(
        `[scheduled-purges] changed cards: cards=${changedCards.cards} everyCardPage=${changedCards.everyCardPage} hidden=${changedCards.hidden} symbolOwners=${changedCards.symbolOwners}`,
      );
    }
  } catch (err) {
    changedCards = { error: err instanceof Error ? err.message : "Unknown error" };
    console.warn(`[scheduled-purges] changed cards: ${changedCards.error}`);
  }
  try {
    const result = await announceDueArticles(admin);
    return NextResponse.json({ ok: true, ...result, scheduled, changedCards });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error", scheduled, changedCards },
      { status: 500 },
    );
  }
}
