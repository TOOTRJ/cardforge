import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { needsAck, type SiteUpdate } from "@/lib/updates/shared";
import { TAG_PURGED_CACHE_SECONDS } from "@/lib/cache/lifetimes";
import { shortenDegradedRender } from "@/lib/cache/render-health";
import { BUILD_ID } from "@/lib/build-id";

// ---------------------------------------------------------------------------
// Public reads (cookie-free, cached, tagged) for /news and the homepage
// banner; cookie-bound reads for the signed-in acknowledgement splash and
// the admin page. Release is enforced by RLS (is_published AND
// publish_at <= now()), so a scheduled row is public the moment its time
// passes — and reaches the site when the tag is expired: at once by an admin
// save, within ten minutes of a scheduled time by the cron
// (lib/cache/scheduled-purges.ts). The ribbon is drawn on every page, so the
// reads live a day (lib/cache/lifetimes.ts: a page lives no longer than the
// shortest read in it), keyed by the deployment — a new one reads afresh.
//
// A read that FAILS is never stored: the cached function throws (a throw is
// not cached), and its wrapper draws the fallback for this request and keeps
// the page being built to five minutes (lib/cache/render-health.ts) — a busy
// database must not empty the ribbon, or bring back a banner an admin
// switched off, for a day.
// ---------------------------------------------------------------------------

export const SITE_UPDATES_TAG = "site-updates";

const SELECT =
  "id, kind, title, summary, body, link_href, publish_at, is_published, show_in_banner, banner_scope, require_ack, ack_until, notified_at, notified_count, emailed_at, emailed_count, created_at, updated_at";

const loadReleasedUpdates = unstable_cache(
  async (): Promise<SiteUpdate[]> => {
    if (!isSupabaseConfigured()) return [];
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("site_updates")
      .select(SELECT)
      .order("publish_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(`site_updates could not be read: ${error.message}`);
    return (data ?? []) as SiteUpdate[];
  },
  [SITE_UPDATES_TAG, BUILD_ID],
  { revalidate: TAG_PURGED_CACHE_SECONDS, tags: [SITE_UPDATES_TAG] },
);

/** Every released row, newest first (RLS hides drafts + scheduled). None,
 *  for this request only, when they can't be read. */
const listReleasedUpdates = cache(async (): Promise<SiteUpdate[]> => {
  try {
    return await loadReleasedUpdates();
  } catch (error) {
    console.error(`[site-updates] ${error instanceof Error ? error.message : String(error)} (not cached)`);
    await shortenDegradedRender();
    return [];
  }
});

export type NewsFeed = { updates: SiteUpdate[]; upcoming: SiteUpdate[] };

export async function getNewsFeed(): Promise<NewsFeed> {
  const rows = await listReleasedUpdates();
  return {
    updates: rows.filter((r) => r.kind === "update"),
    upcoming: rows.filter((r) => r.kind === "upcoming"),
  };
}

type BannerSlice = {
  /** Newest released update flagged for the banner, if any. */
  headline: SiteUpdate | null;
  /** Released upcoming features flagged for the banner (newest first). */
  upcoming: SiteUpdate[];
};

export type BannerContent = {
  /** The admin's global switch (site_settings.updates_banner.enabled). */
  enabled: boolean;
  /** What the homepage ribbon shows: every banner-flagged update. */
  home: BannerSlice;
  /** What every other page shows: only updates scoped to the whole site. */
  site: BannerSlice;
};

function slice(rows: SiteUpdate[]): BannerSlice {
  return {
    headline: rows.find((r) => r.kind === "update") ?? null,
    upcoming: rows.filter((r) => r.kind === "upcoming").slice(0, 3),
  };
}

const loadBannerEnabled = unstable_cache(
  async (): Promise<boolean> => {
    if (!isSupabaseConfigured()) return true;
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("site_settings")
      .select("value")
      .eq("key", "updates_banner")
      .maybeSingle();
    if (error) throw new Error(`the banner switch could not be read: ${error.message}`);
    const value = (data?.value ?? {}) as { enabled?: unknown };
    return value.enabled !== false;
  },
  [SITE_UPDATES_TAG, "banner-enabled", BUILD_ID],
  { revalidate: TAG_PURGED_CACHE_SECONDS, tags: [SITE_UPDATES_TAG] },
);

/** The admin's switch; ON, for this request only, when it can't be read. */
export const isBannerEnabled = cache(async (): Promise<boolean> => {
  try {
    return await loadBannerEnabled();
  } catch (error) {
    console.error(`[site-updates] ${error instanceof Error ? error.message : String(error)} (not cached)`);
    await shortenDegradedRender();
    return true;
  }
});

export async function getBannerContent(): Promise<BannerContent> {
  const [rows, enabled] = await Promise.all([listReleasedUpdates(), isBannerEnabled()]);
  const flagged = rows.filter((r) => r.show_in_banner);
  return {
    enabled,
    home: slice(flagged),
    site: slice(flagged.filter((r) => r.banner_scope === "site")),
  };
}

/** Released, ack-required rows the signed-in viewer has not acknowledged. */
export async function listPendingAcks(): Promise<SiteUpdate[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("site_updates")
    .select(SELECT)
    .eq("require_ack", true)
    .order("publish_at", { ascending: false })
    .limit(20);
  const candidates = ((rows ?? []) as SiteUpdate[]).filter((r) => needsAck(r));
  if (candidates.length === 0) return [];
  const { data: acks } = await supabase
    .from("site_update_acks")
    .select("update_id")
    .in(
      "update_id",
      candidates.map((c) => c.id),
    );
  const acked = new Set((acks ?? []).map((a) => a.update_id as string));
  return candidates.filter((c) => !acked.has(c.id));
}

/** Admin: every row, drafts and scheduled included (RLS admin policy). */
export async function listAllUpdatesForAdmin(): Promise<SiteUpdate[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("site_updates")
    .select(SELECT)
    .order("publish_at", { ascending: false })
    .limit(200);
  return (data ?? []) as SiteUpdate[];
}
