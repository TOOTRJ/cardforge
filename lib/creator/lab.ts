import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { TAG_PURGED_CACHE_SECONDS } from "@/lib/cache/lifetimes";
import { shortenDegradedRender } from "@/lib/cache/render-health";
import { BUILD_ID } from "@/lib/build-id";
import {
  DEFAULT_CREATOR_LAB_MODE,
  isCreatorLabMode,
  type CreatorLabMode,
} from "@/lib/creator/lab-shared";

/** Cache tag for the lab switch (site_settings.creator_lab). */
export const CREATOR_LAB_TAG = "creator-lab";

const loadCreatorLabMode = unstable_cache(
  async (): Promise<CreatorLabMode> => {
    if (!isSupabaseConfigured()) return DEFAULT_CREATOR_LAB_MODE;
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("site_settings")
      .select("value")
      .eq("key", "creator_lab")
      .maybeSingle();
    // A failed read is thrown, never stored as "off" for a day.
    if (error) throw new Error(`the creator lab switch could not be read: ${error.message}`);
    const value = (data?.value ?? {}) as { mode?: unknown };
    return isCreatorLabMode(value.mode) ? value.mode : DEFAULT_CREATOR_LAB_MODE;
  },
  [CREATOR_LAB_TAG, BUILD_ID],
  { revalidate: TAG_PURGED_CACHE_SECONDS, tags: [CREATOR_LAB_TAG] },
);

/** The admin's switch for the hidden canvas walkthrough. Public-client
 *  read (site_settings is readable by everyone) so /create stays cacheable.
 *  The default, for this request only, when it can't be read — and the page
 *  being built then lives five minutes (lib/cache/render-health.ts). */
export const getCreatorLabMode = cache(async (): Promise<CreatorLabMode> => {
  try {
    return await loadCreatorLabMode();
  } catch (error) {
    console.error(`[creator-lab] ${error instanceof Error ? error.message : String(error)} (not cached)`);
    await shortenDegradedRender();
    return DEFAULT_CREATOR_LAB_MODE;
  }
});
