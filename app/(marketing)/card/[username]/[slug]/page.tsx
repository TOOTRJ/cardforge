import type { Metadata, Viewport } from "next";
import { renderVersionOf } from "@/lib/cards/render-version";
import { notFound } from "next/navigation";
import { CardDetailContent } from "@/components/cards/card-detail-content";
import { getCardByOwnerAndSlug } from "@/lib/cards/queries";
import { cardPageFacesOf, cardPageName } from "@/lib/cards/emblem";
import { cardTitleWithNickname } from "@/lib/cards/nickname";
import { cardMetaDescription, cardPageTitle } from "@/lib/cards/card-meta";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { cardAccentColor } from "@/lib/og/card-accent";
import { CARD_SOCIAL_SIZE } from "@/lib/og/card-social";
import { getSiteBaseUrl } from "@/lib/site-url";

// ---------------------------------------------------------------------------
// Canonical public card detail page (Phase 11 chunk 11).
//
// URL: /card/[username]/[slug]
//
// The username-namespaced URL eliminates slug ambiguity — two different
// owners can each have a card named "lightning-bolt" without one
// hijacking the other's public link. The legacy `/card/<slug>` route is
// preserved as a 301 redirector at app/(marketing)/card/[username]/page.tsx
// (the folder must be named [username] for Next.js segment-name consistency;
// it treats the param as a slug).
//
// The body lives in CardDetailContent — the ONE card detail view. Every
// tile and link opens this page (no intercepting modal): one canonical URL
// that reads the same on a soft navigation, a reload and to a crawler.
//
// STATIC for signed-out visitors (TODO CP2a): `force-static` makes
// `cookies()` empty, so every read here — the cookie-bound clients included
// — runs as an anonymous visitor and the page is cached for a DAY (2026-12
// Vercel cost audit: at five minutes 93 % of its requests rebuilt it — a
// card's page is asked for two or three times a day). It is rebuilt at once
// by revalidateCardPaths, a like or a comment (which revalidate this path)
// and by a change to anything ELSE it draws — another card's tile, a deck,
// a person's name or picture — through the tags CardDetailContent puts on
// this copy (`staticCopy`, lib/cache/card-page-embeds.ts). What is left to
// the day: counts, the trending lines, and a new card or deck that would
// now appear in a row. The number below is the page's ceiling, not its
// lifetime: a cached read in its render with a shorter life shortens it
// (lib/cache/lifetimes.ts). A visitor with a session cookie
// never gets this copy: proxy.ts rewrites them to the dynamic twin,
// app/(marketing)/card-member/[username]/[slug], which renders THIS module
// with their session (Edit, their like, Follow, their plan, an owner's
// private card) — the /pricing → /pricing-member pattern, so no signed-in
// visitor sees the anonymous buttons first. A view is counted by the
// browser's ping (CardViewBeacon, migration 0168), never by a render.
// ---------------------------------------------------------------------------

export const dynamic = "force-static";
export const revalidate = 86400;

type Params = { username: string; slug: string };

function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((s) => (s ? s[0].toUpperCase() + s.slice(1) : ""))
    .join(" ");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { username, slug } = await params;
  if (!isSupabaseConfigured()) {
    return { title: titleFromSlug(slug) };
  }
  const card = await getCardByOwnerAndSlug(username, slug);
  // A missing/unreadable card is a real 404 (the segment layout throws the
  // same before the skeleton streams) — never a titled 200.
  if (!card) notFound();

  const isShareable =
    card.visibility === "public" || card.visibility === "unlisted";
  // An emblem's page is "<walker> Emblem", like Scryfall's (cardPageName); a
  // double-faced card on the DFC bodies is "Front // Back" (TODO 5.3).
  // A card with a nickname (TODO 6.3) is titled "Name (Nickname)"
  // (cardTitleWithNickname: the name first, as the H1 and the canonical).
  const name = cardTitleWithNickname(cardPageName(card.title, card.card_type, cardPageFacesOf(card)), card.nickname);
  // The search result's words (TODO CP2b, lib/cards/card-meta.ts): what the
  // card is and whose, then what it does — its type line, cost and rules,
  // CARDNAME / ~ as the name it prints, then the flavour.
  const title = cardPageTitle(name, card.card_type, username);
  const description = cardMetaDescription(card, username);

  // The 1200×630 landscape composite (whole card + name + creator on a
  // branded canvas). The raw portrait render crops on X, letterboxes on
  // Bluesky/Facebook, and exceeds WhatsApp's 600 KB preview cap — the
  // composite renders uncropped everywhere. `v` is a pure cache-buster so
  // an edited card re-unfurls instead of serving the CDN/scraper-cached
  // stale image forever (Discord in particular never refetches a URL).
  const version = renderVersionOf(card);
  const ogImageUrl = isShareable
    ? `/api/cards/${card.id}/og?variant=social${version ? `&v=${version}` : ""}`
    : undefined;
  const { width, height } = CARD_SOCIAL_SIZE;

  return {
    // Unlisted cards are reachable by link but shouldn't enter the index;
    // private renders only ever reach the owner, but belt-and-braces.
    robots: card.visibility !== "public" ? { index: false, follow: false } : undefined,
    title,
    description,
    openGraph: ogImageUrl
      ? {
          title: `${name} · PipGlyph`,
          description,
          type: "article",
          siteName: "PipGlyph",
          url: `/card/${username}/${card.slug}`,
          images: [
            {
              url: ogImageUrl,
              width,
              height,
              type: "image/jpeg",
              alt: `${name} card preview`,
            },
          ],
        }
      : undefined,
    twitter: ogImageUrl
      ? {
          card: "summary_large_image",
          title: `${name} · PipGlyph`,
          description,
          images: [ogImageUrl],
        }
      : undefined,
    alternates: {
      canonical: `/card/${username}/${card.slug}`,
      // oEmbed discovery — lets Discourse forums / WordPress blogs paste a
      // card URL and get a rich embed with a backlink.
      types: isShareable
        ? {
            "application/json+oembed": `/api/oembed?url=${encodeURIComponent(
              `${getSiteBaseUrl()}/card/${username}/${card.slug}`,
            )}&format=json`,
          }
        : undefined,
    },
  };
}

// Discord reads <meta name="theme-color"> as the embed's accent bar — tint
// it per card so PipGlyph unfurls are recognizable at a glance.
export async function generateViewport({
  params,
}: {
  params: Promise<Params>;
}): Promise<Viewport> {
  const { username, slug } = await params;
  if (!isSupabaseConfigured()) return {};
  // React cache()-deduped with the generateMetadata + page body calls.
  const card = await getCardByOwnerAndSlug(username, slug);
  if (!card) return {};
  return { themeColor: cardAccentColor(card.color_identity) };
}

export default async function CardDetailPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { username, slug } = await params;
  return <CardDetailContent username={username} slug={slug} staticCopy />;
}
