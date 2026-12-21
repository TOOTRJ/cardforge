import "server-only";

import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/public";
import { sitemapIdsFor } from "@/lib/seo/sitemap-files";

// ---------------------------------------------------------------------------
// Which sitemap files exist today (lib/seo/sitemap-files.ts): one count of
// the public cards, through the cookie-free public client. Read by the index
// (/sitemap.xml) and by app/sitemaps/sitemap.ts, which answers only for a
// file this lists.
// ---------------------------------------------------------------------------

/** How many public cards there are — null when the database can't say. */
async function countPublicCards(): Promise<number | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { count, error } = await createPublicClient()
      .from("cards")
      .select("id", { count: "exact", head: true })
      .eq("visibility", "public");
    if (error) {
      console.error(`[sitemap] public card count failed: ${error.message}`);
      return null;
    }
    return count ?? 0;
  } catch (error) {
    console.error(`[sitemap] public card count failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** The files the index lists and app/sitemaps/sitemap.ts answers for. Fail-soft: with
 *  no database, or a count that fails, the pages file alone — the index is
 *  read again within the hour. */
export async function listSitemapIds(): Promise<string[]> {
  return sitemapIdsFor((await countPublicCards()) ?? 0);
}
