import "server-only";

import type { MetadataRoute } from "next";
import { getSiteBaseUrl } from "@/lib/site-url";
import { shelvesOf, tagsOf } from "@/lib/content/articles";
import { listPublishedArticles } from "@/lib/content/article-catalog";
import {
  categoryForTagSlug,
  categoryPath,
  isIndexableCategory,
} from "@/lib/content/article-categories";
import { getCluster } from "@/lib/content/clusters";
import { HELP_PATH, HELP_SECTION_SLUGS, helpSectionPath } from "@/lib/content/help";
import { createPublicClient } from "@/lib/supabase/public";
import { getRequestedFrames } from "@/lib/frames/requested-frames-queries";
import { getFrameGalleryFrames } from "@/lib/frames/frame-gallery-queries";
import { FRAME_GALLERY_MIN_INDEXED, galleryEntries } from "@/lib/frames/frame-gallery";
import { listPublicCreators } from "@/lib/creators/queries";
import { REQUESTED_FRAMES_MIN_INDEXED } from "@/lib/frames/requested-frames";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isBillingEnabled } from "@/lib/billing/flags";
import {
  FORMAT_HUB_MIN_DECKS,
  isIndexableTagHub,
  listFormatHubs,
  listTagHubs,
  listTypeHubs,
  TYPE_HUB_MIN_CARDS,
} from "@/lib/cards/hubs";
import { isStoredRenderUrl, toRenderCdnUrl } from "@/lib/cards/render-cdn";
import { selectAllRows } from "@/lib/supabase/select-all-rows";
import { cardSitemapNumber, cardSitemapRange, SITEMAP_PROFILES_ID } from "@/lib/seo/sitemap-files";
import { listSitemapIds } from "@/lib/seo/sitemap-file-list";

// ---------------------------------------------------------------------------
// Sitemap
//
// SEVERAL FILES under one index (lib/seo/sitemap-files.ts): /sitemap.xml is
// the index (app/sitemap.xml/route.ts) and this module answers each file at
// /sitemaps/sitemap/<id>.xml — `pages`, `profiles`, and `cards-1`,
// `cards-2`… with CARDS_PER_SITEMAP public cards each. Until 2026-12 it was ONE file whose
// card read stopped at the API's 1,000 rows: of 10,000+ public cards only
// the 1,000 edited last were ever listed.
//
// Layers, in priority order:
//
//   1. Static product pages (home, the tool landing pages, /create, /gallery,
//      /decks, /challenges, /news, /roadmap, /learn + its indexable categories, /tools,
//      /help + its sections, guides + their indexable topic hubs, …), plus
//      /creators, /frames and /frames/requested while their own pages are
//      indexable.
//      They carry NO lastModified: stamping "now" on every hourly rebuild
//      taught crawlers the date was noise and made them ignore the real
//      ones on cards and guides.
//   2. Dynamic pages — only what is indexable: public cards whose owner has a
//      username (the canonical /card/[username]/[slug] URLs), profiles with
//      at least one public card, public decks with at least one entry, and
//      challenges. A public page that the app itself marks noindex (thin
//      profile, empty deck, unlisted anything) never appears here.
//
// A read of cards is a COMPLETE read: paged through selectAllRows, ordered by
// a unique key (created_at, then id). Never `.limit(n)` alone on a list that
// can pass 1,000 rows — the API answers the first 1,000 and says nothing.
//
// Deliberately NO query-string URLs (e.g. /gallery?color=…&rarity=…):
// Next's sitemap serializer does not XML-escape, so a raw "&" produces an
// invalid document Google Search Console rejects — and the gallery filters
// declare canonical=/gallery anyway, making them non-canonical duplicates a
// sitemap shouldn't list. Every URL here must stay query-free; card slugs
// and usernames are validation-constrained to XML-safe characters.
//
// Fail-soft: if Supabase isn't configured or the queries error, we still
// return the static layer (and a card or profile file what was read before
// the failure, logged). We don't want a transient DB hiccup to fail a build
// or drop the entire sitemap.
// ---------------------------------------------------------------------------

// All reads are viewer-independent public rows, so they use the cookie-free
// public client — cookies would force the route dynamic, regenerating the
// whole sitemap on every crawler hit. ISR instead: the profiles and cards
// files are rebuilt at most hourly, the pages file as often as the guides'
// list it reads (5 minutes).
export const revalidate = 3600;

const MAX_DYNAMIC_DECKS = 500;
const MAX_CHALLENGES = 100;
const OWNER_LOOKUP_CHUNK = 200;

type Entry = MetadataRoute.Sitemap[number];
type Frequency = NonNullable<Entry["changeFrequency"]>;

function staticEntry(
  baseUrl: string,
  path: string,
  changeFrequency: Frequency,
  priority: number,
): Entry {
  return { url: `${baseUrl}${path}`, changeFrequency, priority };
}

/** The files this module answers for, one `/sitemaps/sitemap/<id>.xml` each (the
 *  build prerenders them; a file the card count adds later is rendered on
 *  its first request). */
export async function generateSitemaps(): Promise<Array<{ id: string }>> {
  return (await listSitemapIds()).map((id) => ({ id }));
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;
  const baseUrl = getSiteBaseUrl();
  const cardFile = cardSitemapNumber(id);
  if (cardFile !== null) return fetchCardEntries(baseUrl, cardFile);
  if (id === SITEMAP_PROFILES_ID) return fetchProfileEntries(baseUrl);
  return pageEntries(baseUrl);
}

/** The `pages` file: every static page, the hubs, challenges and decks. */
async function pageEntries(baseUrl: string): Promise<MetadataRoute.Sitemap> {
  // The MDX guides and the released composer articles (fail-soft: a database
  // hiccup leaves the files).
  const articles = await listPublishedArticles();

  const staticPages: MetadataRoute.Sitemap = [
    staticEntry(baseUrl, "/", "weekly", 1),
    staticEntry(baseUrl, "/mtg-card-maker", "monthly", 0.95),
    staticEntry(baseUrl, "/ai-mtg-card-generator", "monthly", 0.9),
    staticEntry(baseUrl, "/mana-pip-editor", "monthly", 0.9),
    staticEntry(baseUrl, "/best-mtg-card-makers", "monthly", 0.9),
    // The guest creator is a real, self-canonical landing page (ISR, cookie-
    // free) — it belongs here AND must stay crawlable in robots.ts.
    staticEntry(baseUrl, "/create", "monthly", 0.85),
    staticEntry(baseUrl, "/gallery", "daily", 0.9),
    // The bare browse pages (every public card / deck, paged) are the one
    // self-canonical variant; every filtered/searched/paged URL under them
    // canonicalizes back and is noindex.
    staticEntry(baseUrl, "/gallery/browse", "daily", 0.7),
    staticEntry(baseUrl, "/decks", "daily", 0.8),
    staticEntry(baseUrl, "/decks/browse", "daily", 0.6),
    staticEntry(baseUrl, "/challenges", "weekly", 0.8),
    // The help centre (/faq 308s to it): the hub, then every section — each
    // is indexed and self-canonical.
    staticEntry(baseUrl, HELP_PATH, "monthly", 0.85),
    ...HELP_SECTION_SLUGS.map((slug) => staticEntry(baseUrl, helpSectionPath(slug), "monthly", 0.75)),
    // The /learn hub, the tools directory and the glossary, then the
    // category shelves that are indexable (CATEGORY_MIN_ARTICLES guides — a thinner one is noindex
    // on its own page, so it stays out of here too).
    staticEntry(baseUrl, "/learn", "weekly", 0.85),
    staticEntry(baseUrl, "/tools", "monthly", 0.8),
    staticEntry(baseUrl, "/glossary", "monthly", 0.75),
    ...shelvesOf(articles)
      .filter((shelf) => isIndexableCategory(shelf.articles.length))
      .map((shelf) => staticEntry(baseUrl, categoryPath(shelf.category.slug), "weekly", 0.75)),
    staticEntry(baseUrl, "/articles", "weekly", 0.85),
    // The guides themselves — the MDX files (a new one lands on the same
    // deploy) and the released composer articles (a publish revalidates this
    // route). These DO carry a date: the guide's own published / honestly
    // updated date (frontmatter, or a composer revision), never the build's.
    ...articles.map(
      (article): Entry => ({
        url: `${baseUrl}/articles/${article.slug}`,
        lastModified: new Date(article.updated ?? article.date),
        changeFrequency: "monthly",
        priority: 0.8,
      }),
    ),
    // Tag/cluster hubs — the substantive topic pages (defined clusters or any
    // tag with 2+ guides). One-off single-article tags are noindex, so they're
    // kept out of the sitemap too, and so are the four hubs that became /learn
    // categories (they 308 there). Tag slugs are [a-z0-9-] only, so XML-safe.
    ...tagsOf(articles)
      .filter((tag) => !categoryForTagSlug(tag.slug))
      .filter((tag) => getCluster(tag.slug) !== null || tag.count >= 2)
      .map((tag) => staticEntry(baseUrl, `/articles/tag/${tag.slug}`, "weekly", 0.7)),
    staticEntry(baseUrl, "/news", "weekly", 0.6),
    staticEntry(baseUrl, "/roadmap", "monthly", 0.5),
    // /pricing calls notFound() while billing is off — never advertise a 404.
    ...(isBillingEnabled() ? [staticEntry(baseUrl, "/pricing", "monthly", 0.8)] : []),
    staticEntry(baseUrl, "/about", "monthly", 0.5),
    staticEntry(baseUrl, "/press", "monthly", 0.3),
    staticEntry(baseUrl, "/disclaimer", "monthly", 0.3),
    staticEntry(baseUrl, "/terms", "monthly", 0.3),
    staticEntry(baseUrl, "/privacy", "monthly", 0.3),
    staticEntry(baseUrl, "/login", "yearly", 0.2),
    staticEntry(baseUrl, "/signup", "yearly", 0.2),
  ];

  const [challengePages, deckPages, hubPages, communityPages] = await Promise.all([
    fetchChallengeEntries(baseUrl),
    fetchPublicDeckEntries(baseUrl),
    fetchHubEntries(baseUrl),
    fetchCommunityEntries(baseUrl),
  ]);

  return [
    ...staticPages,
    ...communityPages,
    ...hubPages,
    ...challengePages,
    ...deckPages,
  ];
}

// ---------------------------------------------------------------------------
// DB reads — gathered in batch queries so we don't fan out per row.
// ---------------------------------------------------------------------------

type PublicClient = ReturnType<typeof createPublicClient>;

/** The handles of these owners. Chunked: one `.in()` over thousands of ids
 *  is a URL-length gamble on PostgREST, and its error used to be thrown away
 *  — every card URL then silently vanished from the sitemap. A failed chunk
 *  is logged and only its owners are skipped. */
async function usernamesOf(supabase: PublicClient, ownerIds: string[]): Promise<Map<string, string>> {
  const usernameById = new Map<string, string>();
  for (let i = 0; i < ownerIds.length; i += OWNER_LOOKUP_CHUNK) {
    const chunk = ownerIds.slice(i, i + OWNER_LOOKUP_CHUNK);
    const { data: owners, error } = await supabase
      .from("profiles")
      .select("id, username")
      .in("id", chunk);
    if (error) {
      console.error(`[sitemap] owner lookup failed for ${chunk.length} ids: ${error.message}`);
      continue;
    }
    for (const owner of owners ?? []) {
      if (owner.username) usernameById.set(owner.id, owner.username);
    }
  }
  return usernameById;
}

type CardRow = {
  id: string;
  slug: string;
  owner_id: string;
  updated_at: string;
  rendered_image_url: string | null;
};

/** One `cards-N` file: the public cards in its rows of the oldest-first
 *  list, every one of them (the API answers 1,000 rows a read, so the file
 *  is read in pages). */
async function fetchCardEntries(baseUrl: string, fileNumber: number): Promise<MetadataRoute.Sitemap> {
  if (!isSupabaseConfigured()) return [];

  try {
    const supabase = createPublicClient();
    const file = cardSitemapRange(fileNumber);
    const { data: rows, error } = await selectAllRows<CardRow>((from, to) => {
      // Past the file's last row: an empty page ends the read.
      if (file.from + from > file.to) return Promise.resolve({ data: [], error: null });
      return supabase
        .from("cards")
        .select("id, slug, owner_id, updated_at, rendered_image_url")
        .eq("visibility", "public")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(file.from + from, Math.min(file.from + to, file.to));
    });
    if (error) {
      console.error(`[sitemap] cards file ${fileNumber} stopped after ${rows.length} rows: ${error.message}`);
    }
    if (rows.length === 0) return [];

    const usernameById = await usernamesOf(supabase, Array.from(new Set(rows.map((c) => c.owner_id))));

    const cards: MetadataRoute.Sitemap = [];
    // A card that moved between two page reads is listed once.
    const seen = new Set<string>();
    for (const card of rows) {
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      const username = usernameById.get(card.owner_id);
      // Cards owned by profiles without a username aren't reachable via the
      // canonical /card/[username]/[slug] URL, so they're omitted entirely.
      if (!username) continue;
      // The card's picture as an image entry (TODO CP2b): its stored bake
      // through this site's /render-cdn path — the URL the page itself draws
      // and Google Images can index — only while the row names the card's
      // OWN object.
      const bake = isStoredRenderUrl(card.rendered_image_url, { ownerId: card.owner_id, cardId: card.id })
        ? toRenderCdnUrl(card.rendered_image_url)
        : null;
      cards.push({
        url: `${baseUrl}/card/${username}/${card.slug}`,
        lastModified: new Date(card.updated_at),
        changeFrequency: "weekly",
        priority: 0.7,
        ...(bake ? { images: [`${baseUrl}${bake}`] } : {}),
      });
    }
    return cards;
  } catch (error) {
    console.error(`[sitemap] cards file ${fileNumber} failed: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

/** The `profiles` file: every profile that owns a public card, dated by its
 *  newest one. Profiles earn a sitemap slot by publishing: a handle-only
 *  profile is noindex on its own page
 *  (app/(marketing)/profile/[username]/page.tsx), so listing it would only
 *  advertise a page we ask crawlers to skip. One scan of the public cards'
 *  owners, complete (two short columns a row). */
async function fetchProfileEntries(baseUrl: string): Promise<MetadataRoute.Sitemap> {
  if (!isSupabaseConfigured()) return [];

  try {
    const supabase = createPublicClient();
    const { data: rows, error } = await selectAllRows<{ owner_id: string; updated_at: string }>((from, to) =>
      supabase
        .from("cards")
        .select("owner_id, updated_at")
        .eq("visibility", "public")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );
    if (error) {
      console.error(`[sitemap] profiles file stopped after ${rows.length} cards: ${error.message}`);
    }

    // The newest public card of each owner, whatever order the rows came in.
    const newestByOwner = new Map<string, number>();
    for (const row of rows) {
      const updated = Date.parse(row.updated_at);
      const newest = newestByOwner.get(row.owner_id);
      if (newest === undefined || updated > newest) newestByOwner.set(row.owner_id, updated);
    }
    if (newestByOwner.size === 0) return [];

    const usernameById = await usernamesOf(supabase, [...newestByOwner.keys()]);
    const profiles: MetadataRoute.Sitemap = [];
    for (const [ownerId, updated] of newestByOwner) {
      const username = usernameById.get(ownerId);
      if (!username) continue;
      profiles.push({
        url: `${baseUrl}/profile/${username}`,
        lastModified: new Date(updated),
        changeFrequency: "weekly",
        priority: 0.5,
      });
    }
    return profiles;
  } catch (error) {
    console.error(`[sitemap] profiles file failed: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

async function fetchChallengeEntries(
  baseUrl: string,
): Promise<MetadataRoute.Sitemap> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = createPublicClient();
    const { data } = await supabase
      .from("challenges")
      .select("slug, created_at")
      .order("created_at", { ascending: false })
      .limit(MAX_CHALLENGES);
    return (data ?? []).map((c) => ({
      url: `${baseUrl}/challenges/${c.slug}`,
      lastModified: new Date(c.created_at),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch {
    return [];
  }
}

async function fetchPublicDeckEntries(
  baseUrl: string,
): Promise<MetadataRoute.Sitemap> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = createPublicClient();
    // Only decks with cards: an empty deck page is noindex (see
    // app/(marketing)/deck/[slug]/page.tsx). `card_count` is the stored
    // count (migration 0143) every public list and hub count reads — and
    // filtering in the query means the cap counts indexable decks only.
    const { data } = await supabase
      .from("decks")
      .select("slug, updated_at")
      .eq("visibility", "public")
      .gt("card_count", 0)
      .order("updated_at", { ascending: false })
      .limit(MAX_DYNAMIC_DECKS);
    return (data ?? [])
      .map((d) => ({
        url: `${baseUrl}/deck/${d.slug}`,
        lastModified: new Date(d.updated_at),
        changeFrequency: "weekly" as const,
        priority: 0.6,
      }));
  } catch {
    return [];
  }
}

/** The browse hubs that are indexable today (lib/cards/hubs.ts thresholds) —
 *  a hub below its bar is noindex on its own page and stays out of here. */
async function fetchHubEntries(baseUrl: string): Promise<MetadataRoute.Sitemap> {
  if (!isSupabaseConfigured()) return [];
  try {
    const [types, tags, formats] = await Promise.all([listTypeHubs(), listTagHubs(), listFormatHubs()]);
    return [
      ...types
        .filter((hub) => hub.count >= TYPE_HUB_MIN_CARDS)
        .map((hub) => staticEntry(baseUrl, `/gallery/type/${hub.type}`, "weekly", 0.75)),
      ...tags
        .filter(isIndexableTagHub)
        .map((hub) => staticEntry(baseUrl, `/gallery/tag/${hub.slug}`, "weekly", 0.65)),
      ...formats
        .filter((hub) => hub.count >= FORMAT_HUB_MIN_DECKS)
        .map((hub) => staticEntry(baseUrl, `/decks/format/${hub.format}`, "weekly", 0.65)),
    ];
  } catch {
    return [];
  }
}

/** The community pages that are indexable today, on the answers their own
 *  pages read: /creators while it lists a creator (its /creators/browse
 *  views are noindex and canonicalize there), /frames/requested once it
 *  lists REQUESTED_FRAMES_MIN_INDEXED frames. Below its bar — the directory
 *  missing included — each is noindex on its own page, so it stays out. */
async function fetchCommunityEntries(baseUrl: string): Promise<MetadataRoute.Sitemap> {
  try {
    const [directory, frames, roadmap] = await Promise.all([
      listPublicCreators("cards", 1),
      getFrameGalleryFrames(),
      getRequestedFrames(),
    ]);
    return [
      ...(directory.error === null && directory.creators.length > 0
        ? [staticEntry(baseUrl, "/creators", "daily", 0.6)]
        : []),
      ...(frames.error === null && galleryEntries(frames.sections).length >= FRAME_GALLERY_MIN_INDEXED
        ? [staticEntry(baseUrl, "/frames", "weekly", 0.7)]
        : []),
      ...(roadmap.error === null && roadmap.frames.length >= REQUESTED_FRAMES_MIN_INDEXED
        ? [staticEntry(baseUrl, "/frames/requested", "weekly", 0.5)]
        : []),
    ];
  } catch {
    return [];
  }
}
