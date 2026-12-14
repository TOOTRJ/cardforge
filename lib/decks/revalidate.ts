import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { expireDeckEmbeds } from "@/lib/cache/card-page-embeds";
import { notifyIndexNow } from "@/lib/seo/indexnow";
import { lookupUsername, type ProfileClient } from "@/lib/profile/username";

// ---------------------------------------------------------------------------
// Cache invalidation for a deck mutation — shared by the owner's deck actions
// (lib/decks/actions.ts) and the flagged-file rescan clearing a deck cover
// (lib/moderation/flagged-file.ts). Plain module, not "use server": a helper,
// not an endpoint.
// ---------------------------------------------------------------------------

export function revalidateDeckPaths(
  slug: string,
  ownerUsername?: string | null,
  options: {
    /** Only the deck's ENTRIES changed (a card added, a count stepped): the
     *  card pages that name the deck keep their copy — its tile's count and
     *  fan catch up within the day (lib/cache/card-page-embeds.ts). Every
     *  other change (a rename, a cover, visibility, a delete) expires them:
     *  a deck made private must leave every card's page now. */
    entriesOnly?: boolean;
  } = {},
) {
  if (!options.entriesOnly) expireDeckEmbeds([slug]);
  revalidatePath("/dashboard/decks");
  revalidatePath("/decks"); // public browse (live from PR 2 of the decks series)
  // The home page draws "Featured themed decks" (0167): a featured deck made
  // private, unlisted or deleted must leave it now, not at the next ISR bake.
  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath(`/deck/${slug}`);
  revalidatePath(`/deck/${slug}/edit`);
  if (ownerUsername) {
    revalidatePath(`/profile/${ownerUsername}`);
  }
  // Tell IndexNow engines the deck URL changed (or now 404s) — best-effort,
  // off the request path. A private deck 404s for them, which is the point.
  after(() =>
    notifyIndexNow([
      `/deck/${slug}`,
      ...(ownerUsername ? [`/profile/${ownerUsername}`] : []),
    ]),
  );
}

/** After the deck page's own entry writes (TODO DK5.4, lib/decks/
 *  card-actions.ts): the deck's paths and its IndexNow ping (above), and
 *  My Cards — its tiles' "In N decks" chips (TODO DK9) count entries.
 *  Once per call, however many entries the call wrote. */
export async function revalidateDeckEntryChange(
  supabase: ProfileClient,
  ownerId: string,
  slug: string,
): Promise<void> {
  revalidateDeckPaths(slug, await lookupUsername(supabase, ownerId), { entriesOnly: true });
  revalidatePath("/dashboard/cards");
}
