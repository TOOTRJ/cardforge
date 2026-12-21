import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// The sitemap lists EVERY public card.
//
// Until 2026-12 it was one file whose card read asked for 5,000 rows and got
// the 1,000 the database API answers a read with: of 10,000+ public cards
// only the 1,000 edited last were listed, and only their owners' profiles.
// The database here answers like that API — never more than 1,000 rows a
// read, whatever was asked for — so a read that isn't paged fails these.
// ---------------------------------------------------------------------------

const API_MAX_ROWS = 1000;
const BASE = "https://www.pipglyph.com";
// Production's storage host: one of ours whatever the environment says.
const STORAGE = "https://zkwkisxoqdhdchqyjwdc.supabase.co/storage/v1/object/public/card-renders";

type Card = {
  id: string;
  slug: string;
  owner_id: string;
  visibility: "public" | "unlisted" | "private";
  created_at: string;
  updated_at: string;
  rendered_image_url: string | null;
};

const db = vi.hoisted(() => ({
  cards: [] as Card[],
  profiles: [] as Array<{ id: string; username: string | null }>,
  /** Fail the card read that starts at this row (a transient API error). */
  failCardReadAt: null as number | null,
  failCount: false,
  cardReads: [] as Array<{ from: number; to: number; columns: string }>,
}));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/site-url", () => ({ getSiteBaseUrl: () => "https://www.pipglyph.com" }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({
    from(table: string) {
      const state = {
        columns: "",
        head: false,
        eq: [] as Array<[string, unknown]>,
        ids: null as string[] | null,
        order: [] as Array<[string, boolean]>,
        range: null as [number, number] | null,
      };
      const run = () => {
        if (table === "profiles") {
          const ids = new Set(state.ids ?? []);
          return { data: db.profiles.filter((p) => ids.has(p.id)), error: null };
        }
        if (table !== "cards") throw new Error(`unexpected table ${table}`);
        const rows = db.cards.filter((card) =>
          state.eq.every(([column, value]) => (card as Record<string, unknown>)[column] === value),
        );
        if (state.head) {
          return db.failCount
            ? { data: null, count: null, error: { message: "count failed" } }
            : { data: null, count: rows.length, error: null };
        }
        rows.sort((a, b) => {
          for (const [column, ascending] of state.order) {
            const x = (a as Record<string, unknown>)[column] as string;
            const y = (b as Record<string, unknown>)[column] as string;
            if (x !== y) return (x < y ? -1 : 1) * (ascending ? 1 : -1);
          }
          return 0;
        });
        const [from, to] = state.range ?? [0, Number.MAX_SAFE_INTEGER];
        db.cardReads.push({ from, to, columns: state.columns });
        if (db.failCardReadAt === from) return { data: null, error: { message: "upstream timeout" } };
        // The API's cap: at most 1,000 rows a read, silently.
        return { data: rows.slice(from, Math.min(to + 1, from + API_MAX_ROWS)), error: null };
      };
      const builder = {
        select(columns: string, options?: { head?: boolean }) {
          state.columns = columns;
          state.head = options?.head === true;
          return builder;
        },
        eq(column: string, value: unknown) {
          state.eq.push([column, value]);
          return builder;
        },
        in(_column: string, ids: string[]) {
          state.ids = ids;
          return builder;
        },
        order(column: string, options?: { ascending?: boolean }) {
          state.order.push([column, options?.ascending !== false]);
          return builder;
        },
        range(from: number, to: number) {
          state.range = [from, to];
          return builder;
        },
        limit(count: number) {
          state.range = [0, count - 1];
          return builder;
        },
        then<T>(resolve: (value: ReturnType<typeof run>) => T, reject?: (reason: unknown) => T) {
          return Promise.resolve().then(run).then(resolve, reject);
        },
      };
      return builder;
    },
  }),
}));

import sitemapFile, { generateSitemaps } from "@/app/sitemaps/sitemap";
import { GET as sitemapIndex } from "@/app/sitemap.xml/route";
import {
  CARDS_PER_SITEMAP,
  cardSitemapNumber,
  cardSitemapRange,
  sitemapFilePath,
  sitemapIdsFor,
  SITEMAP_PAGES_PATH,
} from "@/lib/seo/sitemap-files";

const file = (id: string) => sitemapFile({ id: Promise.resolve(id) });
const pad = (n: number, width = 6) => String(n).padStart(width, "0");
const day = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString();

/** `count` public cards over `owners` makers, plus a few a visitor must never
 *  find in a sitemap (unlisted, private). Card n was made at minute n and
 *  last edited at minute 2n — so the edit order is not the creation order. */
function seed(count: number, owners: number): void {
  db.profiles = Array.from({ length: owners }, (_, i) => ({
    id: `owner-${pad(i, 4)}`,
    // One maker has no handle: no card address, no profile entry.
    username: i === 3 ? null : `maker${i}`,
  }));
  db.cards = Array.from({ length: count }, (_, n) => {
    const owner = `owner-${pad(n % owners, 4)}`;
    const id = `card-${pad(n)}`;
    return {
      id,
      slug: `card-${n}`,
      owner_id: owner,
      visibility: "public" as const,
      created_at: day(n),
      updated_at: day(count * 2 - n),
      // Every other card has a stored bake of its own.
      rendered_image_url: n % 2 === 0 ? `${STORAGE}/${owner}/${id}.png?v=7` : null,
    };
  });
  db.cards.push(
    { ...db.cards[0], id: "card-unlisted", slug: "unlisted", visibility: "unlisted" },
    { ...db.cards[0], id: "card-private", slug: "private", visibility: "private" },
  );
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  db.failCardReadAt = null;
  db.failCount = false;
  db.cardReads = [];
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("the sitemap's files", () => {
  it("names one pages file, one profiles file and a cards file per 5,000 public cards", () => {
    expect(sitemapIdsFor(0)).toEqual(["pages"]);
    expect(sitemapIdsFor(1)).toEqual(["pages", "profiles", "cards-1"]);
    expect(sitemapIdsFor(CARDS_PER_SITEMAP)).toEqual(["pages", "profiles", "cards-1"]);
    expect(sitemapIdsFor(CARDS_PER_SITEMAP + 1)).toEqual(["pages", "profiles", "cards-1", "cards-2"]);
    expect(sitemapIdsFor(12_345)).toEqual(["pages", "profiles", "cards-1", "cards-2", "cards-3"]);
    // A file stays far inside the protocol's 50,000 URLs.
    expect(CARDS_PER_SITEMAP).toBeLessThanOrEqual(10_000);
  });

  it("reads a cards file's number from its id and nothing else as one", () => {
    expect(cardSitemapNumber("cards-1")).toBe(1);
    expect(cardSitemapNumber("cards-12")).toBe(12);
    for (const id of ["pages", "profiles", "cards-", "cards-0", "cards-01", "cards-1x", "cards--1", "cards-1.5"]) {
      expect(cardSitemapNumber(id), id).toBeNull();
    }
    expect(cardSitemapRange(1)).toEqual({ from: 0, to: CARDS_PER_SITEMAP - 1 });
    expect(cardSitemapRange(3)).toEqual({ from: 2 * CARDS_PER_SITEMAP, to: 3 * CARDS_PER_SITEMAP - 1 });
  });

  it("puts every file under /sitemaps/sitemap/, the guides' file among them", () => {
    expect(sitemapFilePath("cards-2")).toBe("/sitemaps/sitemap/cards-2.xml");
    expect(SITEMAP_PAGES_PATH).toBe("/sitemaps/sitemap/pages.xml");
  });
});

describe("every public card is listed", () => {
  it("lists 12,345 public cards once each across three files, though a read answers 1,000 rows", async () => {
    seed(12_345, 40);
    const ids = (await generateSitemaps()).map((entry) => entry.id);
    expect(ids).toEqual(["pages", "profiles", "cards-1", "cards-2", "cards-3"]);

    const files = await Promise.all(ids.filter((id) => id.startsWith("cards-")).map(file));
    expect(files.map((entries) => entries.length <= CARDS_PER_SITEMAP)).toEqual([true, true, true]);

    const urls = files.flat().map((entry) => entry.url);
    // Owner 3 has no handle: its cards have no address to list.
    const reachable = db.cards.filter((card) => card.visibility === "public" && card.owner_id !== "owner-0003");
    expect(urls).toHaveLength(reachable.length);
    expect(new Set(urls).size).toBe(urls.length);
    expect(new Set(urls)).toEqual(
      new Set(reachable.map((card) => `${BASE}/card/maker${Number(card.owner_id.slice(-4))}/${card.slug}`)),
    );
    // Never a card a visitor can't find in a list.
    expect(urls.some((url) => /\/(unlisted|private)$/.test(url))).toBe(false);
  });

  it("reads a file in pages of the rows it owns — never past its last row", async () => {
    seed(12_345, 40);
    await file("cards-2");
    expect(db.cardReads.map(({ from, to }) => [from, to])).toEqual([
      [5000, 5999],
      [6000, 6999],
      [7000, 7999],
      [8000, 8999],
      [9000, 9999],
    ]);
    // The last file ends where the cards do: its short page, then the empty one.
    db.cardReads = [];
    const last = await file("cards-3");
    expect(last.length).toBeGreaterThan(2000);
    expect(db.cardReads.map(({ from }) => from)).toEqual([10_000, 11_000, 12_000, 12_345]);
  });

  it("files cards oldest first, so a new card lands in the last file", async () => {
    seed(5_001, 10);
    const first = await file("cards-1");
    const second = await file("cards-2");
    expect(first[0].url).toBe(`${BASE}/card/maker0/card-0`);
    expect(second.map((entry) => entry.url)).toEqual([`${BASE}/card/maker0/card-5000`]);
  });

  it("dates a card by its last edit and lists its own stored picture", async () => {
    seed(4, 10);
    const [first, second] = await file("cards-1");
    expect(first).toEqual({
      url: `${BASE}/card/maker0/card-0`,
      lastModified: new Date(day(8)),
      changeFrequency: "weekly",
      priority: 0.7,
      images: [`${BASE}/render-cdn/owner-0000/card-000000.png?v=7`],
    });
    // No bake: no image entry.
    expect(second).toEqual({
      url: `${BASE}/card/maker1/card-1`,
      lastModified: new Date(day(7)),
      changeFrequency: "weekly",
      priority: 0.7,
    });
  });

  it("never lists a picture that is not the card's own object", async () => {
    seed(2, 10);
    db.cards[0].rendered_image_url = `${STORAGE}/owner-0001/card-000001.png`;
    const [first] = await file("cards-1");
    expect(first.images).toBeUndefined();
  });

  it("keeps the cards read before a failed page, logged, and never throws", async () => {
    seed(3_500, 10);
    db.failCardReadAt = 2000;
    const entries = await file("cards-1");
    // Two pages of 1,000, less the cards of the maker with no handle.
    expect(entries).toHaveLength(2000 - 200);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("cards file 1 stopped after 2000 rows"));
  });

  it("answers an empty file for a number past the last card", async () => {
    seed(10, 2);
    expect(await file("cards-2")).toEqual([]);
  });
});

describe("every profile with a public card is listed", () => {
  it("lists each maker once, dated by their newest public card, from a complete scan", async () => {
    seed(12_345, 40);
    const profiles = await file("profiles");
    // 40 makers, one without a handle.
    expect(profiles).toHaveLength(39);
    expect(new Set(profiles.map((entry) => entry.url)).size).toBe(39);
    // Maker 0's cards are 0, 40, 80…: the OLDEST (card 0) was edited last.
    expect(profiles.find((entry) => entry.url === `${BASE}/profile/maker0`)).toEqual({
      url: `${BASE}/profile/maker0`,
      lastModified: new Date(day(12_345 * 2)),
      changeFrequency: "weekly",
      priority: 0.5,
    });
    // The scan read two short columns, in pages, to the end.
    const scan = db.cardReads.filter((read) => read.columns === "owner_id, updated_at");
    expect(scan.map(({ from }) => from)).toEqual([
      0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10_000, 11_000, 12_000, 12_345,
    ]);
  });

  it("lists a maker whose only public card is older than the newest 1,000", async () => {
    seed(3_000, 40);
    // One more maker, with one card made before every other.
    db.profiles.push({ id: "owner-early", username: "early" });
    db.cards.push({
      ...db.cards[0],
      id: "card-early",
      slug: "early-card",
      owner_id: "owner-early",
      created_at: day(-10),
      updated_at: day(-10),
    });
    const profiles = await file("profiles");
    expect(profiles.map((entry) => entry.url)).toContain(`${BASE}/profile/early`);
    const cards = await file("cards-1");
    expect(cards[0].url).toBe(`${BASE}/card/early/early-card`);
  });
});

describe("/sitemap.xml is the index over the files", () => {
  it("lists every file by its absolute address", async () => {
    seed(12_345, 40);
    const response = await sitemapIndex();
    expect(response.headers.get("content-type")).toBe("application/xml");
    const xml = await response.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex ')).toBe(true);
    expect([...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1])).toEqual([
      `${BASE}/sitemaps/sitemap/pages.xml`,
      `${BASE}/sitemaps/sitemap/profiles.xml`,
      `${BASE}/sitemaps/sitemap/cards-1.xml`,
      `${BASE}/sitemaps/sitemap/cards-2.xml`,
      `${BASE}/sitemaps/sitemap/cards-3.xml`,
    ]);
    expect(xml).not.toContain("<urlset");
    expect(xml).not.toContain("&");
  });

  it("falls back to the pages file alone when the card count fails, logged", async () => {
    seed(12_345, 40);
    db.failCount = true;
    expect(await generateSitemaps()).toEqual([{ id: "pages" }]);
    const xml = await (await sitemapIndex()).text();
    expect([...xml.matchAll(/<loc>/g)]).toHaveLength(1);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("public card count failed"));
  });
});
