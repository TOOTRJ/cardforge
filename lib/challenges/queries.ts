import { cache } from "react";
import { unstable_cache } from "next/cache";
import "server-only";

import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { TAG_PURGED_CACHE_SECONDS } from "@/lib/cache/lifetimes";
import { shortenDegradedRender } from "@/lib/cache/render-health";
import { BUILD_ID } from "@/lib/build-id";
import { listPublicCardsRich, type CardWithStats } from "@/lib/cards/queries";
import {
  isWinnerPlace,
  type ChallengeWin,
  type WinnerPlace,
} from "@/lib/challenges/winners-shared";

// ---------------------------------------------------------------------------
// Challenge reads (Community Phase 1). Challenges are admin-authored rows;
// ENTRIES are simply public cards wearing the challenge's tag, fetched with
// the existing listPublicCardsRich({ tag }) — no join table. All reads
// fail soft (empty/null) so a DB hiccup never breaks the marketing shell.
// All reads are viewer-independent, so they use the cookie-free public
// client — pages built on them stay static/ISR-cacheable.
// ---------------------------------------------------------------------------

export {
  daysLeft,
  isActive,
  type Challenge,
} from "@/lib/challenges/shared";

import type { Challenge } from "@/lib/challenges/shared";

/** All challenges, newest window first. */
export async function listChallenges(): Promise<Challenge[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("challenges")
      .select("*")
      .order("ends_at", { ascending: false })
      .limit(50);
    if (error || !data) return [];
    return data as Challenge[];
  } catch {
    return [];
  }
}

export const getChallengeBySlug = cache(async (
  slug: string,
): Promise<Challenge | null> => {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("challenges")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !data) return null;
    return data as Challenge;
  } catch {
    return null;
  }
});

/** The featured challenge currently in its window (gallery banner / hero).
 *  Soonest-closing wins when several are featured. */
export async function getFeaturedActiveChallenge(): Promise<Challenge | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = createPublicClient();
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from("challenges")
      .select("*")
      .eq("featured", true)
      .lte("starts_at", nowIso)
      .gt("ends_at", nowIso)
      .order("ends_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return data as Challenge;
  } catch {
    return null;
  }
}

export const CHALLENGE_NAV_TAG = "challenge-nav";

const loadNavChallenge = unstable_cache(
  async (): Promise<Pick<Challenge, "starts_at" | "ends_at"> | null> => {
    const supabase = createPublicClient();
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from("challenges")
      .select("starts_at, ends_at")
      .lte("starts_at", nowIso)
      .gt("ends_at", nowIso)
      .order("featured", { ascending: false })
      .order("ends_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    // A failed read is thrown, never stored as "no challenge" for a day.
    if (error) throw new Error(`the header's challenge could not be read: ${error.message}`);
    if (!data) return null;
    return data as Pick<Challenge, "starts_at" | "ends_at">;
  },
  [CHALLENGE_NAV_TAG, BUILD_ID],
  { revalidate: TAG_PURGED_CACHE_SECONDS, tags: [CHALLENGE_NAV_TAG] },
);

/** The window of the challenge getCurrentChallenge() picks, for the header's
 *  "Ends in N days" pill (TODO NV1). Cookie-free and cached like the
 *  what's-new ribbon, so every page that draws the header stays static: for
 *  a day (lib/cache/lifetimes.ts — the header is on every page, and a page
 *  lives no longer than the shortest read in it), expired by a challenge save
 *  and, when a window opens or closes on its own, by the ten-minute cron
 *  (lib/cache/scheduled-purges.ts). The pill counts the days in the
 *  browser and hides itself once the window has closed. React-cached: the
 *  header draws the pill twice (the Community panel and the drawer), one
 *  read per render. */
export const getNavChallenge = cache(async (): Promise<Pick<Challenge, "starts_at" | "ends_at"> | null> => {
  if (!isSupabaseConfigured()) return null;
  try {
    return await loadNavChallenge();
  } catch (error) {
    // No pill for this request, and the page being built lives five minutes
    // (lib/cache/render-health.ts): the failure is not cached anywhere.
    console.error(`[challenges] ${error instanceof Error ? error.message : String(error)} (not cached)`);
    await shortenDegradedRender();
    return null;
  }
});

/** The challenge the editor's "Enter the challenge" toggle targets: an
 *  active-window challenge, preferring featured, then soonest-closing. */
export async function getCurrentChallenge(): Promise<Challenge | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = createPublicClient();
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from("challenges")
      .select("*")
      .lte("starts_at", nowIso)
      .gt("ends_at", nowIso)
      .order("featured", { ascending: false })
      .order("ends_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return data as Challenge;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Winners (TODO NV12, migration 0172). Cookie-free reads: a winner row is
// readable only while its card is public (0172's select policy), so a card
// that left view drops off both pages by itself.
// ---------------------------------------------------------------------------

export type ChallengeWinner = { place: WinnerPlace; card: CardWithStats };

/** A challenge's winners, 1st first, each with the card its tile draws. */
export async function listChallengeWinners(challengeId: string): Promise<ChallengeWinner[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("challenge_winners")
      .select("place, card_id")
      .eq("challenge_id", challengeId)
      .order("place", { ascending: true });
    if (error || !data || data.length === 0) return [];
    const cards = await listPublicCardsRich({
      ids: data.map((row) => row.card_id),
      limit: data.length,
      anonymous: true,
    });
    const byId = new Map(cards.map((card) => [card.id, card]));
    return data.flatMap((row) => {
      const card = byId.get(row.card_id);
      return card && isWinnerPlace(row.place) ? [{ place: row.place, card }] : [];
    });
  } catch {
    return [];
  }
}

/** The challenges a card placed in, best place first, then newest. */
export const listCardChallengeWins = cache(async (cardId: string): Promise<ChallengeWin[]> => {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("challenge_winners")
      .select("place, challenges(slug, title, ends_at)")
      .eq("card_id", cardId);
    if (error || !data) return [];
    return data
      .flatMap((row) => {
        const challenge = row.challenges as { slug: string; title: string; ends_at: string } | null;
        return challenge && isWinnerPlace(row.place) ? [{ place: row.place, challenge }] : [];
      })
      .sort(
        (a, b) =>
          a.place - b.place || Date.parse(b.challenge.ends_at) - Date.parse(a.challenge.ends_at),
      )
      .map(({ place, challenge }) => ({
        place,
        challenge: { slug: challenge.slug, title: challenge.title },
      }));
  } catch {
    return [];
  }
});
