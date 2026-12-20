-- 0222_deck_card_pairs_by_card.sql — "the public decks that name a card"
-- finds a card's decks from the card (it paired every public deck with
-- every asked card first).
--
-- public_deck_card_pairs() (0149) is the ONE rule behind the gallery tile's
-- "In N decks" (public_deck_counts_for_cards, one call a page of cards), the
-- card page's "Decks with this card" (public_decks_containing_card) and the
-- deck_card_added notification. Read from production's API logs on
-- 2026-12-19 (about 62,000 calls of the count in 24 hours): one card took
-- 0.17 s at the median, a page of two dozen 0.63 s and never under 0.5 s —
-- and 384 calls were cancelled at the anonymous role's 3 s statement
-- timeout, 341 of them in the five production builds of that evening: a
-- build pre-renders about 125 gallery pages at once, each asks for its
-- counts, and half to two thirds of those calls ran out of time (a tile
-- built that way shows no count until its page is rebuilt). The same on
-- every production build the logs still held (seven days).
--
-- Why, read on a local database filled to production's size (PostgreSQL 17,
-- the generic plan a SQL function runs, the anonymous role): 0149's body is
-- one three-way join, and `(p_deck_id is null or d.id = p_deck_id)` makes
-- the planner expect ONE deck — so it starts from the decks, pairs every
-- public, non-empty deck with every asked card (250 decks x 24 cards) and
-- runs the join's own filter, whose `owner_is_creator` looks an owner's
-- public cards up, on each of those 6,000 pairs (85,803 buffers, 140 ms
-- there) before it asks whether the deck holds the card at all. The work
-- grew with every deck published.
--
-- Same answer, another shape (0196's): the asked cards by primary key, each
-- card's entries by `deck_cards_card_id_idx`, each entry's deck by primary
-- key — two lateral subqueries behind `offset 0`, which the planner cannot
-- flatten into a join it is free to re-order, inside a MATERIALIZED CTE,
-- which it cannot push the creator check into — and only then the check, on
-- the pairs that exist. On local data of that size: the same rows as
-- 0149's body for 5,608 cards (every card an entry names, and cards that
-- none does) — compared both ways as a visitor, as five signed-in owners
-- (an admin, a creator, one with no public card) and as the two roles that
-- skip row-level security (the notification's path), with and without a
-- deck named, and through the count and the list, order included — in 161
-- buffers and 0.4 ms for the two dozen cards. The work now grows with the
-- decks that hold the asked cards, not with the decks on the site.
--
-- Nothing else changes: the signature and the returned columns, SECURITY
-- INVOKER with an empty search_path (every table is still read under the
-- CALLER's row-level security, 0151 / 0152), every predicate word for word —
-- at most 200 card ids a call, the maybeboard out, a public deck with cards
-- in it, the card owner's own deck or, for a public card, a real creator's
-- (owner_is_creator, 0149: the creator clause still lives there alone) —
-- and the three readers and the notification that call it. No table, index,
-- policy or trigger is touched. Grants restated (0097). Idempotent. Ships
-- through a PR; never applied ad-hoc.

create or replace function public.public_deck_card_pairs(
  p_card_ids uuid[],
  p_deck_id uuid default null
)
returns table (card_id uuid, deck_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  with linked as materialized (
    select
      c.id as card_id,
      c.owner_id as card_owner,
      c.visibility as card_visibility,
      k.id as deck_id,
      k.owner_id as deck_owner
    from public.cards c
    -- The entries that name the card, found by the card.
    cross join lateral (
      select dc.deck_id
      from public.deck_cards dc
      where dc.card_id = c.id
        -- The maybeboard is not the deck (card_count, the tiles, the fans).
        and dc.board <> 'maybe'
      offset 0
    ) e
    -- Each entry's deck, found by its key.
    cross join lateral (
      select d.id, d.owner_id
      from public.decks d
      where d.id = e.deck_id
        and (p_deck_id is null or d.id = p_deck_id)
        and d.visibility = 'public'
        and d.card_count > 0
      offset 0
    ) k
    -- At most 200 card ids a call, whoever asks (anon included).
    where c.id = any((p_card_ids)[1:200])
  )
  select distinct l.card_id, l.deck_id
  from linked l
  where
    -- The card owner's own deck.
    l.deck_owner = l.card_owner
    -- Another user's: only while the card is public, and only from a
    -- real creator (no admin, a public card of their own — 0149).
    or (
      l.card_visibility = 'public'
      and public.owner_is_creator(l.deck_owner)
    );
$$;

comment on function public.public_deck_card_pairs(uuid[], uuid) is
  'The public decks that name each asked card (0149''s one rule; at most 200 ids a call): the card owner''s own deck, or for a public card a real creator''s. Since 0222 it reads card, then its entries, then each entry''s deck, and runs owner_is_creator last — keep that order: as one plain join the planner paired every public deck with every asked card.';

revoke all on function public.public_deck_card_pairs(uuid[], uuid) from public;
grant execute on function public.public_deck_card_pairs(uuid[], uuid) to anon, authenticated, service_role;
