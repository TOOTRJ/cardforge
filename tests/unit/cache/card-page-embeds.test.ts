import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------------------
// The static card page lives a DAY (2026-12 Vercel cost audit) — which is
// sound only while everything it draws that is not its own card expires it
// when that thing changes (lib/cache/card-page-embeds.ts):
//
//   * the page is tagged with each card, deck and person it draws — the
//     STATIC copy only, never the signed-in twin;
//   * a card's change expires the other pages that draw it; a card that
//     leaves public view always does;
//   * the row of OTHER people's newest cards — the same six on every page of
//     a type — is expired only by a card that leaves view or moves, never by
//     an edit or a bake (it would expire every page of the type, every few
//     minutes: production, 2026-12-14);
//   * a deck's change (not its entries') and a person's profile change
//     expire the card pages that show them;
//   * a draft's save purges no public list;
//   * nothing here is ever a site-wide purge.
// ---------------------------------------------------------------------------

const calls = vi.hoisted(() => ({
  paths: [] as Array<[string, string | undefined]>,
  tags: [] as Array<[string, unknown]>,
  cached: [] as Array<{ key: string[]; tags: string[]; revalidate: number }>,
  cdn: [] as string[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (route: string, type?: string) => void calls.paths.push([route, type]),
  revalidateTag: (tag: string, profile: unknown) => void calls.tags.push([tag, profile]),
  unstable_cache:
    <T,>(fn: () => Promise<T>, key: string[], options: { tags: string[]; revalidate: number }) =>
    () => {
      calls.cached.push({ key, tags: options.tags, revalidate: options.revalidate });
      return fn();
    },
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/cards/cache-purge", () => ({ purgeCardCdnCache: async (ids: string[]) => void calls.cdn.push(ids) }));
vi.mock("@/lib/seo/indexnow", () => ({ notifyIndexNow: vi.fn() }));

import {
  CARD_PAGE_EMBED_TAG_BUDGET,
  EMBED_EXPIRY_BATCH_MAX,
  UNTAGGED_CARD_PAGE_SECONDS,
  cardBakeTag,
  cardEmbedTag,
  cardListedTag,
  cardPageEmbedTags,
  deckEmbedTag,
  expireCardBakes,
  expireCardEmbeds,
  expireCardListings,
  expireCardTiles,
  expireDeckEmbeds,
  expireProfileEmbeds,
  profileEmbedTag,
  tagStaticCardPage,
} from "@/lib/cache/card-page-embeds";
import { TAG_PURGED_CACHE_SECONDS } from "@/lib/cache/lifetimes";
import {
  CARD_PAGE_ROUTE,
  expireRebakedCardPages,
  purgeHiddenCard,
  purgeHiddenCards,
  revalidateCardListSurfaces,
  revalidateCardPages,
  revalidateCardPaths,
} from "@/lib/cards/revalidate";
import { revalidateDeckPaths } from "@/lib/decks/revalidate";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const expired = () => calls.tags.map(([tag]) => tag);
const plain = () => calls.paths.filter(([, type]) => type === undefined).map(([route]) => route);
const everyCardPage = () => calls.paths.filter(([route, type]) => route === CARD_PAGE_ROUTE && type === "page").length;
/** The PUBLIC list pages a card's tile is drawn on. */
const PUBLIC_LISTS = ["/gallery", "/frames", "/", "/challenges"];

beforeEach(() => {
  for (const list of Object.values(calls)) list.length = 0;
});

describe("the tags of a card page", () => {
  it("names the page's own bake, then the cards, the decks and the people it draws", () => {
    const { tags, complete } = cardPageEmbedTags({
      cardId: "own",
      cards: ["c1", "c2"],
      decks: ["deck-a"],
      profiles: ["owner", "commenter"],
    });
    expect(tags).toEqual([
      cardBakeTag("own"),
      cardEmbedTag("c1"),
      cardEmbedTag("c2"),
      deckEmbedTag("deck-a"),
      profileEmbedTag("owner"),
      profileEmbedTag("commenter"),
    ]);
    expect(complete).toBe(true);
  });

  it("names each thing once, skips what is missing and never the page's own card as an embed", () => {
    const { tags } = cardPageEmbedTags({
      cardId: "own",
      cards: ["c1", null, "c1", undefined, "own"],
      decks: ["d", "d"],
      profiles: ["u", "u", null],
    });
    expect(tags).toEqual([cardBakeTag("own"), cardEmbedTag("c1"), deckEmbedTag("d"), profileEmbedTag("u")]);
  });

  it("the row of other people's cards is LISTED, not embedded — after the cards the page draws as its own", () => {
    const { tags, complete } = cardPageEmbedTags({
      cardId: "own",
      cards: ["mine"],
      listed: ["newest-1", "newest-2", null, "newest-1"],
      decks: ["deck-a"],
      profiles: ["owner"],
    });
    expect(tags).toEqual([
      cardBakeTag("own"),
      cardEmbedTag("mine"),
      cardListedTag("newest-1"),
      cardListedTag("newest-2"),
      deckEmbedTag("deck-a"),
      profileEmbedTag("owner"),
    ]);
    expect(complete).toBe(true);
  });

  it("a listed card the page also draws as its own keeps the embed's tag alone; the page's own card is never listed", () => {
    const { tags } = cardPageEmbedTags({
      cardId: "own",
      // The remix's parent is also one of the newest cards of its type.
      cards: ["parent"],
      listed: ["parent", "own", "newest"],
      decks: [],
      profiles: [],
    });
    expect(tags).toEqual([cardBakeTag("own"), cardEmbedTag("parent"), cardListedTag("newest")]);
  });

  it("a tag kind never reads as another", () => {
    const id = "a0000000-0000-4000-a000-000000000001";
    expect(
      new Set([cardEmbedTag(id), cardListedTag(id), cardBakeTag(id), deckEmbedTag(id), profileEmbedTag(id)]).size,
    ).toBe(5);
    // Next's own limits: 256 characters a tag (a deck's slug is the longest part).
    expect(deckEmbedTag("x".repeat(120)).length).toBeLessThan(256);
  });

  it("past the budget the cards are kept first and the page is told it is incomplete", () => {
    const many = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => `${prefix}${index}`);
    const { tags, complete } = cardPageEmbedTags({
      cardId: "own",
      cards: many("c", 40),
      decks: many("d", 6),
      profiles: many("u", 80),
    });
    expect(complete).toBe(false);
    expect(tags).toHaveLength(CARD_PAGE_EMBED_TAG_BUDGET);
    // Every card and deck — what can leave public view — made it in.
    for (const id of many("c", 40)) expect(tags).toContain(cardEmbedTag(id));
    for (const slug of many("d", 6)) expect(tags).toContain(deckEmbedTag(slug));
    // Room for the page's own path and layout tags and the header's reads
    // inside the 128 a cache entry holds.
    expect(CARD_PAGE_EMBED_TAG_BUDGET).toBeLessThanOrEqual(100);
  });

  it("what can leave public view always fits; only a page with many commenters falls back to five minutes", () => {
    // The page's real limits, read from the code that sets them — a raised
    // row limit must fail here, not silently push pages over the budget.
    const limit = (file: string, name: string) => {
      const found = new RegExp(`const ${name} = (\\d+);`).exec(read(file));
      expect(found, `${name} in ${file}`).not.toBeNull();
      return Number(found![1]);
    };
    const row = limit("components/gallery/card-row.tsx", "ROW_MAX");
    const decks = limit("lib/decks/queries.ts", "CARD_PAGE_DECKS_MAX");
    const fan = limit("lib/decks/tile-art.ts", "TILE_FAN_MAX");
    const commentPage = limit("components/cards/card-detail-content.tsx", "COMMENT_PAGE");
    // Three rows of tiles, the parent, the back, each deck's fan.
    const cards = 3 * row + 1 + 1 + decks * fan;
    // The creator (the "More from" row is all theirs), the other two rows'
    // owners, the decks' owners — before any comment.
    const people = 1 + 2 * row + decks;

    // The page's own bake tag, every card and every deck: always tagged, with
    // room to spare (they come first in the list).
    expect(1 + cards + decks).toBeLessThan(CARD_PAGE_EMBED_TAG_BUDGET - people);
    // A page with every row full keeps its day up to this many distinct
    // commenters…
    const commenters = CARD_PAGE_EMBED_TAG_BUDGET - (1 + cards + decks + people);
    expect(commenters).toBeGreaterThanOrEqual(30);
    // …and a full first page of comments by different people is past it: the
    // fallback below is real — such a page keeps the five-minute life.
    expect(commentPage).toBeGreaterThan(commenters);
  });
});

describe("tagStaticCardPage", () => {
  it("tags the page through one small cached entry per card, for a day", async () => {
    await tagStaticCardPage({ cardId: "own", cards: ["c1"], decks: [], profiles: ["owner"] });
    expect(calls.cached).toEqual([
      {
        key: ["card-page-embeds", "own"],
        tags: [cardBakeTag("own"), cardEmbedTag("c1"), profileEmbedTag("owner")],
        revalidate: TAG_PURGED_CACHE_SECONDS,
      },
    ]);
  });

  it("a page whose tags do not all fit keeps the five-minute life it had", async () => {
    await tagStaticCardPage({
      cardId: "own",
      cards: [],
      decks: [],
      profiles: Array.from({ length: 200 }, (_, index) => `u${index}`),
    });
    expect(calls.cached[0].revalidate).toBe(UNTAGGED_CARD_PAGE_SECONDS);
    expect(UNTAGGED_CARD_PAGE_SECONDS).toBe(300);
    expect(calls.cached[0].tags).toHaveLength(CARD_PAGE_EMBED_TAG_BUDGET);
  });
});

describe("expiring", () => {
  it("is at once, never stale-while-revalidate, and once per thing", () => {
    expireCardEmbeds(["a", "a", null, "b"]);
    expireCardBakes(["a"]);
    expireDeckEmbeds(["deck"]);
    expireProfileEmbeds(["user", undefined]);
    expect(calls.tags).toEqual([
      // In full: the pages that draw the card AND the pages that list it.
      [cardEmbedTag("a"), { expire: 0 }],
      [cardEmbedTag("b"), { expire: 0 }],
      [cardListedTag("a"), { expire: 0 }],
      [cardListedTag("b"), { expire: 0 }],
      [cardBakeTag("a"), { expire: 0 }],
      [deckEmbedTag("deck"), { expire: 0 }],
      [profileEmbedTag("user"), { expire: 0 }],
    ]);
    expect(calls.paths).toEqual([]);
  });
});

/** Everything that shows a card on another page: the pages that draw it as
 *  their own and the pages that list it. */
const inFull = (...ids: string[]) => [...ids.map(cardEmbedTag), ...ids.map(cardListedTag)];

describe("the three ways a card's other pages are expired", () => {
  it("a look alone: the pages that draw it as their own — never the pages that list it", () => {
    expireCardTiles(["a", "a", "b"]);
    expect(expired()).toEqual([cardEmbedTag("a"), cardEmbedTag("b")]);
  });

  it("an address alone: the pages that list it", () => {
    expireCardListings(["a"]);
    expect(expired()).toEqual([cardListedTag("a")]);
  });

  it("anything else — the default — both", () => {
    expireCardEmbeds(["a"]);
    expect(expired()).toEqual(inFull("a"));
  });

  it("the listed row's tag is expired by nothing that only changed a look", () => {
    // Every writer of a look: a save's bake, a re-bake outside a save, the
    // automatic re-bake, the safety net.
    revalidateCardPaths("slug", "u", { visibility: "public", afterBake: true, cardId: "a" });
    expireRebakedCardPages(["a"]);
    expect(expired()).not.toContain(cardListedTag("a"));
    for (const file of ["lib/cards/render-actions.ts", "app/api/admin/rebake/route.ts"]) {
      const source = read(file);
      expect(source, file).toMatch(/expireRebakedCardPages\((\[cardId\]|rebakedIdsOf\(result\))\);/);
      expect(source, file).not.toMatch(/expireCardEmbeds\(|expireCardListings\(/);
    }
    // The safety net names a PUBLIC card's change the same way (its own
    // tests hold what it does for one that left view).
    expect(read("lib/cache/scheduled-purges.ts")).toContain("expireRebakedCardPages(cardIds, { max: SAFETY_NET_CARDS_MAX });");
  });

  it("…but something taken OFF a card leaves its listings too — a pip or a symbol removed", () => {
    // By its owner or by moderation: the old picture must not stay on a
    // tile for the day a listing page lives.
    expireRebakedCardPages(["a"], { listings: true });
    expect(expired().sort()).toEqual([cardBakeTag("a"), cardEmbedTag("a"), cardListedTag("a")].sort());
    for (const file of ["lib/symbols/rebake.ts", "lib/pips/remove-pip.ts"]) {
      expect(read(file), file).toContain("expireRebakedCardPages(rebaked, { listings: true });");
    }
  });

  it("a caller's own limit decides when the cards are too many to name", () => {
    const ids = Array.from({ length: EMBED_EXPIRY_BATCH_MAX + 1 }, (_, index) => `c${index}`);
    expireRebakedCardPages(ids, { max: EMBED_EXPIRY_BATCH_MAX + 1 });
    expect(calls.paths).toEqual([]);
    expect(expired()).toHaveLength(2 * ids.length);
  });

  it("a renamed card expires the pages that list it in the request — its embeds wait for the bake", () => {
    revalidateCardPaths("new-name", "u", { visibility: "public", cardPageAfterBake: true, cardId: "a", addressMoved: true });
    // Never the embed tag there: the call after the bake expires it, and
    // Next drops, in after(), a tag the request already expired.
    expect(expired()).toEqual([cardListedTag("a")]);
    // …and a save that keeps its address expires nothing in the request.
    calls.tags.length = 0;
    revalidateCardPaths("same", "u", { visibility: "public", cardPageAfterBake: true, cardId: "a", addressMoved: false });
    expect(expired()).toEqual([]);
    // The edit says so, by the slug the row came back with.
    const actions = read("lib/cards/actions.ts");
    expect(actions).toMatch(/cardPageAfterBake: true,\n\s+cardId: row\.id,\n(\s+\/\/.*\n)+\s+addressMoved: existing\.slug !== row\.slug,/);
    expect(actions).not.toMatch(/expireCardEmbeds\(|expireCardTiles\(|expireCardListings\(/);
  });
});

describe("a card's change", () => {
  it("revalidateCardPages expires the other pages that show each card", () => {
    revalidateCardPages([
      { id: "a", slug: "one", ownerUsername: "u" },
      { id: "b", slug: "two", ownerUsername: "u" },
    ]);
    expect(expired()).toEqual(inFull("a", "b"));
    expect(everyCardPage()).toBe(0);
  });

  it("a big batch expires every card page once instead of a tag per card", () => {
    const cards = Array.from({ length: EMBED_EXPIRY_BATCH_MAX + 1 }, (_, index) => ({
      id: `c${index}`,
      slug: `s${index}`,
      ownerUsername: "u",
    }));
    revalidateCardPages(cards);
    expect(everyCardPage()).toBe(1);
    expect(expired()).toEqual([]);
  });

  it("a card it can't name expires every card page (no tag is needed then)", () => {
    revalidateCardPages([{ id: "a" }]);
    expect(everyCardPage()).toBe(1);
    expect(expired()).toEqual([]);
  });

  it("a save that bakes after the response leaves the other pages to the call after the bake", () => {
    revalidateCardPaths("slug", "u", { visibility: "public", cardPageAfterBake: true, cardId: "a" });
    expect(expired()).toEqual([]);
    revalidateCardPaths("slug", "u", { visibility: "public", afterBake: true, cardId: "a" });
    // …which also expires the card's OWN page by its bake tag: the request
    // expired its path, and Next drops that path in an after() callback.
    expect(expired()).toEqual([cardEmbedTag("a"), cardBakeTag("a")]);
  });

  it("the bake tag is expired nowhere but after a bake", () => {
    revalidateCardPaths("slug", "u", { visibility: "public", cardId: "a" });
    revalidateCardPages([{ id: "a", slug: "slug", ownerUsername: "u" }]);
    expect(expired()).not.toContain(cardBakeTag("a"));
  });

  it("a card that leaves public view expires the pages that draw it AND the pages that list it, at once", async () => {
    await purgeHiddenCard({ id: "a", slug: "slug" }, "u");
    expect(expired()).toEqual(inFull("a"));
    for (const list of PUBLIC_LISTS) expect(plain()).toContain(list);
    expect(plain()).toContain("/card/u/slug");
    expect(calls.cdn).toEqual([["a"]]);
  });

  it("…a card with no slug too", async () => {
    await purgeHiddenCard({ id: "a", slug: null }, "u");
    expect(expired()).toEqual(inFull("a"));
    expect(plain()).toContain("/gallery");
  });

  it("purgeHiddenCards does it for each card", async () => {
    await purgeHiddenCards([{ id: "a", slug: "one", ownerUsername: "u" }]);
    expect(expired()).toEqual(inFull("a"));
    expect(plain()).toContain("/gallery");
  });
});

describe("a card's picture baked again, nothing else changed", () => {
  it("expires the card's own page and the pages that draw its tile", () => {
    expireRebakedCardPages(["a", "b"]);
    expect(expired()).toEqual([cardBakeTag("a"), cardBakeTag("b"), cardEmbedTag("a"), cardEmbedTag("b")]);
    expect(calls.paths).toEqual([]);
  });

  it("a big sweep expires every card page once; no card, nothing", () => {
    expireRebakedCardPages(Array.from({ length: EMBED_EXPIRY_BATCH_MAX + 1 }, (_, index) => `c${index}`));
    expect(everyCardPage()).toBe(1);
    expect(expired()).toEqual([]);
    calls.paths.length = 0;
    expireRebakedCardPages([]);
    expect(calls.paths).toEqual([]);
    expect(expired()).toEqual([]);
  });

  it("every re-bake outside a save calls it — after the bake", () => {
    // The owner's "update the look" of one card.
    const own = read("lib/cards/render-actions.ts");
    expect(own).toMatch(/const url = await bakeAndPersistCardRender\(card\.id, user\.id\);[\s\S]{0,300}revalidateForCard\(card\.id, card\.slug,/);
    expect(own).toContain("expireRebakedCardPages([cardId]);");
    // The admin's re-bake script, batch by batch (the automatic re-bake's
    // SWEEP and the marked re-bake expire the whole site when they are done;
    // the automatic re-bake's everyday handful goes through the same call —
    // revalidateRebakedCards, tests/unit/cards/card-page-revalidation.test.ts).
    const route = read("app/api/admin/rebake/route.ts");
    expect(route).toContain("expireRebakedCardPages(rebakedIdsOf(result));");
    expect(route.indexOf("expireRebakedCardPages(rebakedIdsOf(result));")).toBeLessThan(route.indexOf("if (result.assetsUnavailable) {"));
    for (const sweep of ["lib/cards/auto-rebake.ts", "app/api/admin/rebake-marked/route.ts"]) {
      expect(read(sweep), sweep).toContain('revalidatePath("/", "layout")');
    }
  });
});

describe("a draft's save", () => {
  it("purges no public list — only the owner's own pages and the card's", () => {
    revalidateCardPaths("slug", "u", { visibility: "private", cardId: "a" });
    for (const list of PUBLIC_LISTS) expect(plain(), list).not.toContain(list);
    expect(plain()).toEqual(expect.arrayContaining(["/dashboard", "/dashboard/cards", "/card/u/slug", "/profile/u"]));
    expect(calls.paths.filter(([, type]) => type === "page")).toEqual([]);
  });

  it("…nor after its bake", () => {
    revalidateCardPaths("slug", "u", { visibility: "private", afterBake: true, cardId: "a" });
    expect(calls.paths.filter(([, type]) => type === "page")).toEqual([]);
  });

  it("a public or unlisted card's save purges them as before", () => {
    for (const visibility of ["public", "unlisted", undefined]) {
      calls.paths.length = 0;
      revalidateCardPaths("slug", "u", { visibility });
      for (const list of PUBLIC_LISTS) expect(plain(), `${visibility} ${list}`).toContain(list);
    }
  });

  it("a deleted draft keeps the public lists and still drops its own caches", async () => {
    await purgeHiddenCard({ id: "a", slug: "slug" }, "u", { wasPrivate: true });
    for (const list of PUBLIC_LISTS) expect(plain(), list).not.toContain(list);
    expect(plain()).toEqual(expect.arrayContaining(["/dashboard/cards", "/card/u/slug", "/api/cards/a/og"]));
    expect(calls.cdn).toEqual([["a"]]);
  });

  it("the list helper alone: private skips the public lists, nothing else does", () => {
    revalidateCardListSurfaces({ privateCard: true });
    expect(plain()).toEqual(["/dashboard", "/dashboard/cards"]);
    calls.paths.length = 0;
    revalidateCardListSurfaces();
    for (const list of PUBLIC_LISTS) expect(plain()).toContain(list);
  });

  it("only a caller that knows the card was private says so", () => {
    // Deleting a card: private all along, read from the row before the delete.
    expect(read("lib/cards/actions.ts")).toMatch(/wasPrivate: existing\.visibility === "private"/);
    // A card that just LEFT view is purged with no visibility (public lists too).
    const revalidate = read("lib/cards/revalidate.ts");
    expect(revalidate).toMatch(/privateCard: options\.visibility === "private"/);
    expect(read("lib/moderation/hide-card.ts")).toContain(
      "await purgeHiddenCard({ id: cardId, slug: card.slug }, await lookupUsername(admin, card.owner_id));",
    );
  });
});

describe("a deck's change", () => {
  it("expires the card pages that name it", () => {
    revalidateDeckPaths("my-deck", "u");
    expect(expired()).toEqual([deckEmbedTag("my-deck")]);
  });

  it("a change to its entries alone does not", () => {
    revalidateDeckPaths("my-deck", "u", { entriesOnly: true });
    expect(expired()).toEqual([]);
    expect(plain()).toContain("/deck/my-deck");
    expect(read("lib/decks/revalidate.ts")).toMatch(
      /revalidateDeckPaths\(slug, await lookupUsername\(supabase, ownerId\), \{ entriesOnly: true \}\);/,
    );
  });
});

describe("the page and its twin", () => {
  const PAGE = "app/(marketing)/card/[username]/[slug]/page.tsx";
  const TWIN = "app/(marketing)/card-member/[username]/[slug]/page.tsx";

  it("the static copy lives a day and is the tagged one", () => {
    const page = read(PAGE);
    expect(page).toMatch(new RegExp(`^export const revalidate = ${TAG_PURGED_CACHE_SECONDS};$`, "m"));
    expect(page).toContain("<CardDetailContent username={username} slug={slug} staticCopy />");
  });

  it("the signed-in twin is rendered per request and never tagged", () => {
    const twin = read(TWIN);
    expect(twin).toMatch(/^export const dynamic = "force-dynamic";$/m);
    expect(twin).toContain("<CardDetailContent username={username} slug={slug} />");
    expect(twin).not.toContain("staticCopy />");
  });

  it("the body tags only the static copy, with every read that draws someone else's thing", () => {
    const body = read("components/cards/card-detail-content.tsx");
    const block = body.slice(body.indexOf("if (staticCopy) {"), body.indexOf("// \"Build a deck around this card\""));
    expect(block).toContain("await tagStaticCardPage({");
    expect(body.match(/tagStaticCardPage\(/g)).toHaveLength(1);
    // The page's own two rows, the remix parent, the legacy back, the decks
    // and their fans, the creator, the comments' authors, the tiles' and
    // decks' owners — and the row of other people's cards, LISTED.
    expect(block).toContain("const ownTiles = [...moreFromOwner, ...topRemixes];");
    expect(block).toContain("listed: relatedCards.map((tile) => tile.id),");
    // …which is in no other list — its makers not tagged (a tile shows a
    // handle, and a new handle expires every card page) and its cards no
    // embeds, but the ones whose bake has not landed: drawn as the live
    // preview, they are what the bake's expiry must reach, or a page built
    // in those seconds keeps the preview for the day it lives.
    expect(block).toContain("const unbakedListed = relatedCards.filter((tile) => !isStoredRenderUrl(tile.rendered_image_url));");
    expect(block.match(/relatedCards/g)).toHaveLength(2);
    for (const read of [
      "ownTiles.map((tile) => tile.id)",
      "unbakedListed.map((tile) => tile.id)",
      // By the row's own pointers, readable today or not.
      "card.parent_card_id,",
      "card.back_card_id,",
      "deckTileArt.values()",
      "inDecks.map((deck) => deck.slug)",
      "deckTiles.map((deck) => deck.slug)",
      "card.owner_id",
      "comments.map((comment) => comment.author_id)",
      "ownTiles.map((tile) => tile.owner_id)",
      "deckTiles.map((deck) => deck.owner_id)",
    ]) {
      expect(block, read).toContain(read);
    }
  });
});

describe("a person's change", () => {
  it.each([
    ["the profile form", "app/(app)/settings/actions.ts", /revalidateProfileEmbeds\(user\.id\);/],
    ["the links and stores", "app/(app)/settings/link-actions.ts", /revalidateProfileEmbeds\(user\.id\);/],
    ["an uploaded picture", "lib/profile/upload-server.ts", /revalidateProfileEmbeds\(userId\);/],
    ["a built-in or moderated picture", "lib/profile/username.ts", /await revalidateProfilePage\(supabase, userId\);\n\s+revalidateProfileEmbeds\(userId\);/],
    ["onboarding's name and bio", "lib/onboarding/actions.ts", /revalidateProfileEmbeds\(user\.id\);/],
    // In the REQUEST: what a callback after the response expires is lost
    // with a stopped function, and the pages live a day.
    ["a deleted account, in the request", "lib/account/actions.ts", /if \(cards\.length > 0\) revalidateHiddenCards\(cards\);\n(\s+\/\/.*\n)+\s+if \(!owned\.complete\) revalidateEveryCardPage\(\);\n\s+expireProfileEmbeds\(\[user\.id\]\);\n\s+if \(cards\.length > 0\) \{\n[^\n]*\n\s+after\(/],
    ["a pip, in the request", "lib/pips/remove-pip.ts", /revalidatePath\("\/settings"\);\n[\s\S]{0,500}expireProfileEmbeds\(\[ownerId\]\);\n\n\s+after\(async \(\) => \{/],
    ["a symbol, once its sweep is over", "lib/symbols/rebake.ts", /console\.error\("\[custom-symbols\] rebake sweep failed", error\);\n\s+\}\n\s+expireProfileEmbeds\(\[ownerId\]\);\n(\s+\/\/.*\n)+\s+expireRebakedCardPages\(rebaked, \{ listings: true \}\);/],
  ])("%s expires the card pages that show them", (_name, file, pattern) => {
    expect(read(file)).toMatch(pattern);
  });

  it("a symbol's rename, removal and return do — after the response", () => {
    expect(read("lib/symbols/rebake.ts")).toMatch(
      /export function refreshSymbolOwnerPagesLater\(ownerId: string\): void \{\n\s+after\(\(\) => expireProfileEmbeds\(\[ownerId\]\)\);/,
    );
    expect(read("lib/symbols/actions.ts").match(/refreshSymbolOwnerPagesLater\(access\.userId\);/g)).toHaveLength(3);
  });

  it("a change the card pages never show (pinned cards, a deck's counts) expires none", () => {
    const helper = read("lib/profile/username.ts");
    const page = helper.slice(helper.indexOf("export async function revalidateProfilePage"), helper.indexOf("/** Everything that shows"));
    expect(page).not.toContain("expireProfileEmbeds");
    expect(page).not.toContain("revalidateProfileEmbeds");
  });
});
