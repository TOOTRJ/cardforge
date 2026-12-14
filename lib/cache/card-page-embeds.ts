import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";
import { DEGRADED_RENDER_SECONDS, TAG_PURGED_CACHE_SECONDS } from "@/lib/cache/lifetimes";

// ---------------------------------------------------------------------------
// What a card's STATIC page draws that is not its own card — and how each of
// those things, when it changes, expires exactly the pages that draw it.
//
// The static card page (app/(marketing)/card/[username]/[slug], the copy a
// signed-out visitor and a crawler get) lives a day. Its own card's changes
// expire it by PATH (lib/cards/revalidate.ts). But it also draws other
// people's things: the tiles of three rows of cards, the card it was remixed
// from, the decks it is in and their fans, the creator's box, the comments'
// authors. At five minutes those went stale and nobody cared; at a day, a
// card made private would keep its title on other cards' pages until
// tomorrow. So the page is TAGGED with each thing it draws, and the writer
// of that thing expires the tag:
//
//   card-embed:<card id>      a card drawn on ANOTHER card's page
//   card-bake:<card id>       the page's OWN card — expired once a deferred
//                             bake has landed (see expireCardBakes)
//   deck-embed:<deck slug>    a deck's tile
//   profile-embed:<user id>   a person's name, picture, bio, pips or symbols
//
// Nothing here is site-wide: a change expires the few pages that show it.
// What is NOT tagged goes stale for up to a day on the signed-out copy, by
// design — counts (likes, views, remixes, decks), the trending and
// most-liked lines, and a NEW card or deck that would now appear in a row
// (a signed-in visitor gets the dynamic twin, always fresh).
//
// A page's tags are attached through an unstable_cache call (the only way to
// tag a static page without Cache Components): the call's `tags` join the
// page's own, and its `revalidate` caps the page's lifetime.
// ---------------------------------------------------------------------------

export const cardEmbedTag = (cardId: string) => `card-embed:${cardId}`;
export const cardBakeTag = (cardId: string) => `card-bake:${cardId}`;
export const deckEmbedTag = (deckSlug: string) => `deck-embed:${deckSlug}`;
export const profileEmbedTag = (userId: string) => `profile-embed:${userId}`;

/**
 * How many of these tags one page may carry. A cache entry holds 128 tags in
 * all — the page's own path and layout tags and the header's reads included —
 * so this leaves room. The rows' limits keep a page far below it (three rows
 * of six tiles, six decks with three fan cards each, fifty comments).
 */
export const CARD_PAGE_EMBED_TAG_BUDGET = 96;

/** The lifetime of a page whose tags did not all fit: five minutes, as every
 *  card page had before — what it could not be tagged with goes stale no
 *  longer than it used to. */
export const UNTAGGED_CARD_PAGE_SECONDS = DEGRADED_RENDER_SECONDS;

type Ids = Iterable<string | null | undefined>;

export type CardPageEmbeds = {
  /** The page's own card. */
  cardId: string;
  /** Every other card it draws: the rows' tiles, the remix parent, the
   *  legacy back card, the deck tiles' fans. */
  cards: Ids;
  /** The slugs of the decks it names. */
  decks: Ids;
  /** The page's creator first, then everyone else whose name or picture it
   *  shows (the comments' authors, the tiles' and decks' owners). */
  profiles: Ids;
};

const distinct = (ids: Ids, not?: string): string[] => {
  const seen = new Set<string>();
  for (const id of ids) if (id && id !== not) seen.add(id);
  return [...seen];
};

/**
 * The tags of a card page, most important first — a card that can leave
 * public view before a deck, a deck before a name — and whether they all fit.
 */
export function cardPageEmbedTags(embeds: CardPageEmbeds): { tags: string[]; complete: boolean } {
  const all = [
    cardBakeTag(embeds.cardId),
    ...distinct(embeds.cards, embeds.cardId).map(cardEmbedTag),
    ...distinct(embeds.decks).map(deckEmbedTag),
    ...distinct(embeds.profiles).map(profileEmbedTag),
  ];
  return { tags: all.slice(0, CARD_PAGE_EMBED_TAG_BUDGET), complete: all.length <= CARD_PAGE_EMBED_TAG_BUDGET };
}

/**
 * Tag the static card page being rendered with what it draws. Call it from
 * the STATIC copy's render only: on the signed-in twin (rendered per request,
 * never cached) it would be a cache read and write for nothing.
 */
export async function tagStaticCardPage(embeds: CardPageEmbeds): Promise<void> {
  const { tags, complete } = cardPageEmbedTags(embeds);
  // One small entry per card: its value means nothing — the call is made for
  // the tags and the lifetime it hands the page.
  await unstable_cache(async () => tags.length, ["card-page-embeds", embeds.cardId], {
    tags,
    revalidate: complete ? TAG_PURGED_CACHE_SECONDS : UNTAGGED_CARD_PAGE_SECONDS,
  })();
}

/** Past this many cards in one call, the caller expires every card page
 *  instead (lib/cards/revalidate.ts): one tag, not thousands. */
export const EMBED_EXPIRY_BATCH_MAX = 50;

// Expired AT ONCE, in a server action and a route alike — never "max":
// stale-while-revalidate would hand the next visitor of each page the old
// copy once more, and on a page visited twice a day that is hours later.
const expire = (tags: string[]) => {
  for (const tag of new Set(tags)) revalidateTag(tag, { expire: 0 });
};

/** A card changed, left public view or was deleted: the OTHER pages that draw
 *  it (its tile, its name as a remix's parent, its place in a deck's fan). */
export function expireCardEmbeds(cardIds: Ids): void {
  expire(distinct(cardIds).map(cardEmbedTag));
}

/**
 * A card's bake has landed: its own static page. AFTER the bake only, never
 * before it in the same request: a save bakes in its after() callback, and
 * Next drops, there, every tag the request itself already expired
 * (revalidation-utils withExecuteRevalidates) — the card's path among them.
 * This tag is expired at no other moment, so it always runs: a page built
 * while the bake ran (drawing the live preview) is rebuilt with the picture,
 * not a day later.
 */
export function expireCardBakes(cardIds: Ids): void {
  expire(distinct(cardIds).map(cardBakeTag));
}

/**
 * A card's own static page by its ID — for a change whose writer cannot name
 * the page (the owner's handle could not be read) and bakes nothing: a
 * comment posted, edited or removed. It is the bake's tag, the one tag a
 * card's own page always carries, so the same rule holds: never in a request
 * that bakes afterwards — the expiry after the bake would be dropped. A
 * request that does bake expires every card page instead
 * (lib/cards/revalidate.ts revalidateCardPaths).
 */
export function expireCardOwnPage(cardIds: Ids): void {
  expire(distinct(cardIds).map(cardBakeTag));
}

/** A deck was renamed, re-covered, made private or unlisted, or deleted: the
 *  card pages that name it. */
export function expireDeckEmbeds(deckSlugs: Ids): void {
  expire(distinct(deckSlugs).map(deckEmbedTag));
}

/** A person's public profile changed (name, bio, links, picture), their own
 *  pips or symbols did, or the account is gone: the card pages that show
 *  them — their own cards' and the ones they commented on. */
export function expireProfileEmbeds(userIds: Ids): void {
  expire(distinct(userIds).map(profileEmbedTag));
}
