// ---------------------------------------------------------------------------
// Which cards may JOIN a deck at all (TODO 4.86, owner decision Q9): every
// card but a DUNGEON. A dungeon is never in a deck (CR 309.2); v1 offers no
// way to put one there, and PR 5 lists a deck's dungeons BESIDE its tokens.
//
// ONE rule, read by every surface that offers "add to a deck" (the
// creator's box, My Cards' picker and chips, the card page's button, the
// deck add box's search) and by every server path that links a card
// (createCardAction's deck_id, changeDeckMembershipAction — so the add box's
// addToDeckAction / addManyToDeckAction — and linkDeckCardAction), and
// mirrored by the database's guard (migration 0220,
// `deck_cards_guard_dungeon`: a dungeon's id refused on deck_cards from
// any role, `dungeon_not_in_decks`).
//
// PR 5 lifts it HERE (cardCanJoinDeck) and drops that trigger in a
// migration of its own. Client-safe: no server imports.
// ---------------------------------------------------------------------------

/** The typed refusal every server path returns for a dungeon. */
export const DUNGEON_NOT_IN_DECKS = "DUNGEON_NOT_IN_DECKS" as const;
export type DungeonNotInDecks = typeof DUNGEON_NOT_IN_DECKS;

/** Its words, wherever it is said. */
export const DUNGEON_NOT_IN_DECKS_MESSAGE = "Dungeons can't be added to decks yet.";

/** Whether a card may join a deck: anything but a dungeon. A row read
 *  without its card type (undefined) is not refused here — the database's
 *  guard still is. */
export function cardCanJoinDeck(card: { card_type?: string | null } | null | undefined): boolean {
  return card?.card_type !== "dungeon";
}

/** The database's refusal (migration 0220's guard), read from an RPC or a
 *  deck_cards write's error. */
export function isDungeonNotInDecksError(error: { message?: string | null } | null | undefined): boolean {
  return Boolean(error?.message?.includes("dungeon_not_in_decks"));
}
