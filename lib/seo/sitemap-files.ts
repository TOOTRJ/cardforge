// ---------------------------------------------------------------------------
// The sitemap's FILES.
//
// /sitemap.xml is a sitemap INDEX (app/sitemap.xml/route.ts) over the files
// app/sitemaps/sitemap.ts generates at /sitemaps/sitemap/<id>.xml:
//
//   pages      every static page, the hubs, challenges and public decks
//   profiles   every profile with a public card
//   cards-N    the public cards, CARDS_PER_SITEMAP a file, oldest first
//
// One file could not hold them. The database API hands back at most 1,000
// rows a read, so the single file listed only the 1,000 cards edited last
// (of 10,000+ on 2026-12-21); and with every card in it that file would be
// about 4.5 MB today — Vercel's limit for a function's response body — and
// past the sitemap protocol's 50,000 URLs within months.
//
// Cards are filed OLDEST FIRST (created_at, then id): a new card lands in the
// last file and the older files only change when one of their cards does.
//
// The files live under /sitemaps/ because Next refuses an index route at
// /sitemap.xml beside a root app/sitemap.ts ("conflicting route and
// metadata"), whichever addresses that file's sitemaps answer at.
//
// This module is the files' names and arithmetic — no imports; the one read
// that says how many card files there are is lib/seo/sitemap-file-list.ts.
// ---------------------------------------------------------------------------

export const SITEMAP_PAGES_ID = "pages";
export const SITEMAP_PROFILES_ID = "profiles";
const CARDS_ID_PREFIX = "cards-";

/** Cards a `cards-N` file lists: about 1.9 MB of XML with each card's image
 *  entry (366 bytes a card, measured on production), a tenth of the
 *  protocol's 50,000 URLs. */
export const CARDS_PER_SITEMAP = 5000;

/** The site-relative address of one sitemap file. */
export function sitemapFilePath(id: string): string {
  return `/sitemaps/sitemap/${id}.xml`;
}

/** The file the guides, hubs and static pages are in: what a publish that
 *  changes one of them revalidates. */
export const SITEMAP_PAGES_PATH = sitemapFilePath(SITEMAP_PAGES_ID);

/** `cards-3` → 3 (files count from 1); anything else → null. */
export function cardSitemapNumber(id: string): number | null {
  if (!id.startsWith(CARDS_ID_PREFIX)) return null;
  const digits = id.slice(CARDS_ID_PREFIX.length);
  if (!/^[1-9]\d*$/.test(digits)) return null;
  return Number(digits);
}

/** The rows (0-based, inclusive) of the oldest-first public cards that
 *  `cards-N` lists. */
export function cardSitemapRange(fileNumber: number): { from: number; to: number } {
  const from = (fileNumber - 1) * CARDS_PER_SITEMAP;
  return { from, to: from + CARDS_PER_SITEMAP - 1 };
}

/** Every sitemap file for a site with this many public cards. No public
 *  card: no profile has one either, so the pages file stands alone. */
export function sitemapIdsFor(publicCards: number): string[] {
  if (!(publicCards > 0)) return [SITEMAP_PAGES_ID];
  const cardFiles = Math.ceil(publicCards / CARDS_PER_SITEMAP);
  return [
    SITEMAP_PAGES_ID,
    SITEMAP_PROFILES_ID,
    ...Array.from({ length: cardFiles }, (_, i) => `${CARDS_ID_PREFIX}${i + 1}`),
  ];
}
