import { getSiteBaseUrl } from "@/lib/site-url";
import { sitemapFilePath } from "@/lib/seo/sitemap-files";
import { listSitemapIds } from "@/lib/seo/sitemap-file-list";

// ---------------------------------------------------------------------------
// /sitemap.xml — the sitemap INDEX. The address robots.txt names and Search
// Console holds stays what it always was; it now lists the files
// app/sitemaps/sitemap.ts generates at /sitemaps/sitemap/<id>.xml
// (lib/seo/sitemap-files.ts says why one file no longer holds the site). A crawler reads an index and
// a plain sitemap at the same address alike.
//
// No <lastmod> on a file: the honest date would be "the newest change of
// anything in it", which nothing here knows without reading every file.
//
// Viewer-independent (one public count through the cookie-free client), so
// it is ISR like the files it lists.
// ---------------------------------------------------------------------------

export const revalidate = 3600;

export async function GET(): Promise<Response> {
  const base = getSiteBaseUrl();
  const ids = await listSitemapIds();
  // Ids are code-owned ([a-z0-9-]), so the addresses need no XML escaping.
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...ids.map((id) => `<sitemap>\n<loc>${base}${sitemapFilePath(id)}</loc>\n</sitemap>`),
    "</sitemapindex>",
    "",
  ].join("\n");
  return new Response(xml, {
    headers: {
      "content-type": "application/xml",
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
}
