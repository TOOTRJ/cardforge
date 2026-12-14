import "server-only";

import { revalidatePath } from "next/cache";
import { expireProfileEmbeds } from "@/lib/cache/card-page-embeds";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

// ---------------------------------------------------------------------------
// Owner-handle lookups. `owner_id` columns reference auth.users, not
// profiles, so PostgREST can't join the handle in — every path that needs
// `/card/[username]/…` or `/profile/[username]` after a write does this one
// small read. The signed-in user's OWN handle is `getCurrentUsername()` in
// lib/supabase/server.ts (cached per request).
// ---------------------------------------------------------------------------

/** Any server-side client: cookie-bound, public (anon) or service-role. */
export type ProfileClient = SupabaseClient<Database>;

/** profiles.username for a user id — null when unknown or on any read
 *  error. Callers treat the handle as optional: a path without it is still
 *  valid (the slug-only card URL redirects). */
export async function lookupUsername(
  supabase: ProfileClient,
  userId: string,
): Promise<string | null> {
  try {
    const { data } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", userId)
      .maybeSingle();
    return data?.username ?? null;
  } catch {
    return null;
  }
}

/** Bust the user's public profile page (ISR) after something it shows
 *  changed — pinned cards, avatar/banner, deck card counts. Best-effort. */
export async function revalidateProfilePage(
  supabase: ProfileClient,
  userId: string,
): Promise<void> {
  const username = await lookupUsername(supabase, userId);
  if (username) revalidatePath(`/profile/${username}`);
}

/** Everything that shows a user's avatar or banner: their settings and
 *  onboarding pages and their public profile. After "use a built-in image"
 *  (lib/profile/upload-server.ts) and the flagged-file rescan swapping a
 *  flagged avatar/banner for a built-in (lib/moderation/flagged-file.ts). */
export async function revalidateProfileMedia(
  supabase: ProfileClient,
  userId: string,
): Promise<void> {
  revalidatePath("/settings");
  revalidatePath("/onboarding");
  await revalidateProfilePage(supabase, userId);
  revalidateProfileEmbeds(userId);
}

/** The card pages that show this person — their own cards' creator box, and
 *  every page with a comment, a tile or a deck of theirs: static for a day
 *  for a signed-out visitor, so a changed name, bio, link or picture expires
 *  them now (lib/cache/card-page-embeds.ts). NOT for a change those pages
 *  never show (pinned cards, a deck's counts — revalidateProfilePage). */
export function revalidateProfileEmbeds(userId: string): void {
  expireProfileEmbeds([userId]);
}
