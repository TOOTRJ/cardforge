-- 0221 — dungeons in decks, listed beside the deck's tokens (TODO 4.86, PR 5
-- of the dungeon card; owner decision Q9, 2026-12-16).
--
-- CR 309.2: a dungeon is no part of a deck — it starts outside the game. v1
-- (0220) kept dungeons out of decks altogether. PR 5 lets one JOIN a deck,
-- where it is LISTED (beside the deck's tokens, and in a group of its own
-- after the maybeboard) and never COUNTED: not in the deck's size, its
-- format check, its curve, colours or cover.
--
-- 1. 0220's two guards go: deck_cards_guard_dungeon +
--    guard_deck_card_not_dungeon() (a dungeon's id refused on deck_cards) and
--    cards_guard_dungeon_in_deck + guard_card_dungeon_in_deck() (a card in a
--    deck refused as it became a dungeon). Dropped if present.
--
-- 2. The deck's counts leave the dungeons out: sync_deck_from_entries()
--    (0143, the ONE statement trigger that keeps decks.card_count /
--    linked_card_count) is replaced with `board not in ('maybe',
--    'dungeon')` — everything else as 0143 wrote it — BEFORE the board
--    exists (3.), so no row can stand on it while the old count would
--    still add it up. No backfill: no row was on the new board before this
--    migration (the CHECK refused it, and 0220 refused a dungeon's id).
--    The columns' comments say so (7.).
--
-- 3. A BOARD of its own, 'dungeon' ("Dungeons"): deck_cards_board_valid
--    (0055) is dropped and added again with it — 0130's pattern. Widening a
--    CHECK can't fail on existing rows (every stored board is in the old
--    list); adding it re-checks them under a brief lock on deck_cards (one
--    statement, no transaction needed). The app mirrors the list in
--    DECK_BOARD_VALUES (types/deck.ts; tests/unit/db/dungeons-in-decks-
--    migration.test.ts holds the two together).
--
-- 4. The board is the DATABASE's to decide, on every write path (both RPCs
--    of 0144, clone_deck of 0164, the service role, a direct write) —
--    route_deck_entry_dungeon(), a BEFORE trigger on deck_cards. What an
--    entry IS: a dungeon when its linked card's card_type is 'dungeon', else
--    (no card) when its PRINTING's type line starts with the word "Dungeon"
--    (Scryfall's "Dungeon", "Dungeon — Undercity // Card"); not one when its
--    card is another type or its printing's type line says something else;
--    with neither — a name-only line, or the entry of a deleted card, whose
--    type line is the CARD's as it was added (it may predate the card
--    becoming a dungeon) and is never read — unknown. Then:
--      - INSERT, or a change of card_id (a link, a re-link, a card deleted —
--        the foreign key's ON DELETE SET NULL is an update of card_id): a
--        dungeon goes onto 'dungeon' whatever board was asked; a known
--        non-dungeon asked onto 'dungeon' goes to 'main'; unknown keeps the
--        board asked (a deleted dungeon's entry stays with the dungeons).
--        ROUTED, never refused, so no caller changes.
--      - A change of board alone (a move): a dungeon moved off 'dungeon', or
--        a known non-dungeon moved onto it, is refused
--        (`dungeon_board_only`, check_violation) — the app offers neither.
--      - On 'dungeon' an entry is ONE copy and never a cover pick: quantity
--        1, featured_rank null (a merge or a step clamped, never refused).
--    The card is read FOR SHARE when card_id is set or changed: a concurrent
--    edit that turns the card into a dungeon (or out of one) waits for this
--    write — or this write waits for it and reads the new type — so the two
--    can never leave a dungeon counted (the race TODO 4.86 noted for v1's
--    two guards).
--
-- 5. A card's card_type change INTO or OUT OF 'dungeon' (an edit, or a
--    plain PATCH of the API — authenticated may update its own card):
--      - REFUSED while any deck its maker does NOT own links the card —
--        guard_card_dungeon_type_change(), a BEFORE UPDATE OF card_type
--        trigger on cards (`dungeon_in_others_decks — …`,
--        check_violation; the app says it in words). WHETHER, never how
--        many: those decks include other people's PRIVATE ones, and a
--        count would tell the maker of them (owner 2026-12-19) — the
--        message carries none, nor does the app's. 0220's rule, kept for other people's decks: a type change
--        would move their entries — 4 copies down to one, a commander /
--        sideboard line onto the dungeons and back onto the mainboard, a
--        cover pick cleared — and their history would say the card's maker
--        did it. The trigger runs on the card row the UPDATE has already
--        LOCKED (a BEFORE ROW trigger is fired on the locked tuple), so an
--        insert or link holding 4.'s FOR SHARE on the card finishes first
--        and is seen here, and one that starts later reads the new type.
--      - In the maker's OWN decks the entries move —
--        move_card_entries_on_dungeon_change(), an AFTER UPDATE OF
--        card_type trigger: onto 'dungeon' as the card becomes one (one
--        copy, off the cover — 4.), back to 'main' as it stops being one (a
--        line with the dungeons never had another board: 'main' is where it
--        goes, and the app says so). Held to the maker's decks in its own
--        WHERE as well. Each move is a deck_cards update like any other —
--        logged in the deck's history (0165) with the maker as its actor,
--        who owns the deck — and recounted (2.).
--    Both SECURITY DEFINER: another creator's deck that links a public card
--    is RLS-hidden from its maker.
--
-- 6. Entries written before this migration are routed once: a printing
--    whose type line says Dungeon (a decklist could import a real dungeon
--    onto any board before 0221 — only a dungeon CARD was refused) and, for
--    completeness, a dungeon card's entry (0220 left none) go onto
--    'dungeon' — one statement through 4.'s trigger (one copy, no cover
--    pick) and 2.'s recount; logged in the decks' history with no actor, as
--    any write of a migration. Only an entry with a printing is read by its
--    type line (4.). A second run finds nothing to move.
--
-- 7. decks.card_count's and linked_card_count's comments (0143) name the
--    dungeons beside the maybeboard.
--
-- Unchanged on purpose: public_deck_card_pairs (0149) reads board <>
-- 'maybe', so a public deck that holds a dungeon lists it under "Decks with
-- this card" and notifies its maker (deck_card_added) — the deck uses it;
-- list_similar_decks (0164) and the collection builder (0185) read 'main' /
-- 'commander' only; clone_deck copies the board (then 4. re-checks it);
-- import_deck_entries merges by (board, printing / name) as before (the app
-- routes a dungeon line onto 'dungeon' before it calls it). D3 (0144's
-- guard_deck_card_link) is untouched: a dungeon joins a deck on the same
-- terms as any card.
--
-- Grants: no table, view, column or policy is added; the API roles keep
-- exactly the privileges they have on deck_cards and cards (0097). The
-- trigger functions route_deck_entry_dungeon(),
-- guard_card_dungeon_type_change() and move_card_entries_on_dungeon_change()
-- (SECURITY DEFINER, search_path '') are triggers' alone: EXECUTE revoked
-- from public, anon and authenticated (0144's guard_deck_card_link the
-- same). sync_deck_from_entries() keeps 0143's revoke (stated again below:
-- create or replace keeps an existing function's privileges).
--
-- No composite key, no LOCK TABLE, no card row written (import fingerprints
-- untouched). Idempotent: every object is dropped if present and created
-- again, or replaced, so a second run ends in the same state.
--
-- Ships through a PR; never applied ad-hoc.

-- ===========================================================================
-- 1. 0220's two guards go
-- ===========================================================================

drop trigger if exists deck_cards_guard_dungeon on public.deck_cards;
drop function if exists public.guard_deck_card_not_dungeon();

drop trigger if exists cards_guard_dungeon_in_deck on public.cards;
drop function if exists public.guard_card_dungeon_in_deck();

-- ===========================================================================
-- 2. The deck's counts leave the dungeons out (0143's function, one filter)
-- ===========================================================================

create or replace function public.sync_deck_from_entries()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deck_ids uuid[];
begin
  -- Each trigger declares only the transition tables its event has; a
  -- branch that names the other one is never planned for that trigger.
  if tg_op = 'INSERT' then
    select array_agg(distinct n.deck_id order by n.deck_id) into v_deck_ids
    from new_entries n;
  elsif tg_op = 'UPDATE' then
    select array_agg(distinct x.deck_id order by x.deck_id) into v_deck_ids
    from (
      select n.deck_id from new_entries n
      union
      select o.deck_id from old_entries o
    ) x;
  else
    select array_agg(distinct o.deck_id order by o.deck_id) into v_deck_ids
    from old_entries o;
  end if;

  if v_deck_ids is null then
    return null;
  end if;

  -- Lock first (id order: no deadlock between two multi-deck statements),
  -- then count with a fresh snapshot: a concurrent writer's committed rows
  -- are seen, never overwritten by a stale sum. NO KEY UPDATE — the lock
  -- the UPDATE below takes anyway — so a foreign-key check on the deck (a
  -- like, a new entry) never waits for this transaction.
  perform 1
  from public.decks d
  where d.id = any (v_deck_ids)
  order by d.id
  for no key update;

  -- A deck's cards: every board but the maybeboard and the dungeons
  -- (0221: CR 309.2, a dungeon is no part of a deck).
  update public.decks d
  set card_count = s.card_count,
      linked_card_count = s.linked_card_count,
      updated_at = now()
  from (
    select ids.deck_id,
           coalesce(sum(dc.quantity) filter (where dc.board not in ('maybe', 'dungeon')), 0)::integer as card_count,
           coalesce(sum(dc.quantity) filter (where dc.board not in ('maybe', 'dungeon') and dc.card_id is not null), 0)::integer
             as linked_card_count
    from unnest(v_deck_ids) as ids(deck_id)
    left join public.deck_cards dc on dc.deck_id = ids.deck_id
    group by ids.deck_id
  ) s
  where d.id = s.deck_id;

  return null;
end;
$$;

revoke all on function public.sync_deck_from_entries() from public, anon, authenticated;

-- ===========================================================================
-- 3. The dungeons' board (after 2.: no row can reach it before the count
--    that leaves it out)
-- ===========================================================================

alter table public.deck_cards
  drop constraint if exists deck_cards_board_valid;

alter table public.deck_cards
  add constraint deck_cards_board_valid
    check (board in ('main', 'side', 'maybe', 'commander', 'companion', 'dungeon'));

-- ===========================================================================
-- 4. The board is the database's to decide
-- ===========================================================================

create or replace function public.route_deck_entry_dungeon()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card_type text;
  v_card_found boolean := false;
  -- true = a dungeon, false = known not to be one, null = unknown.
  v_dungeon boolean;
  v_routes boolean;
begin
  -- INSERT, or a new card behind the line: the board is decided here.
  v_routes := tg_op = 'INSERT' or new.card_id is distinct from old.card_id;

  -- A copies or cover-pick write that moves nothing: the dungeons' one rule.
  if not v_routes and new.board is not distinct from old.board then
    if new.board = 'dungeon' then
      new.quantity := 1;
      new.featured_rank := null;
    end if;
    return new;
  end if;

  if new.card_id is not null then
    if v_routes then
      -- FOR SHARE: a concurrent card_type edit waits for this write, or this
      -- write waits for it and reads the type it committed.
      select c.card_type, true into v_card_type, v_card_found
      from public.cards c
      where c.id = new.card_id
      for share;
    else
      select c.card_type, true into v_card_type, v_card_found
      from public.cards c
      where c.id = new.card_id;
    end if;
  end if;

  if v_card_found then
    v_dungeon := v_card_type is not distinct from 'dungeon';
  elsif new.card_id is null
    and new.scryfall_id is not null
    and nullif(btrim(new.type_line), '') is not null then
    -- A printing's type line only: a card-brought entry's (no printing) is
    -- its card's as it was added — a deleted dungeon's may still say
    -- "Creature" — and stays unknown.
    v_dungeon := new.type_line ~* '^\s*dungeon\M';
  end if;

  if v_routes then
    if v_dungeon then
      new.board := 'dungeon';
    elsif v_dungeon = false and new.board = 'dungeon' then
      new.board := 'main';
    end if;
  else
    if (v_dungeon and new.board <> 'dungeon')
       or (v_dungeon = false and new.board = 'dungeon') then
      raise exception 'dungeon_board_only: a dungeon stays with the deck''s dungeons, and only a dungeon goes there'
        using errcode = 'check_violation';
    end if;
  end if;

  -- With the dungeons: one copy, never on the cover.
  if new.board = 'dungeon' then
    new.quantity := 1;
    new.featured_rank := null;
  end if;

  return new;
end;
$$;

revoke all on function public.route_deck_entry_dungeon() from public, anon, authenticated;

drop trigger if exists deck_cards_route_dungeon on public.deck_cards;
create trigger deck_cards_route_dungeon
  before insert or update of board, card_id, quantity, featured_rank on public.deck_cards
  for each row execute function public.route_deck_entry_dungeon();

-- ===========================================================================
-- 5. A card's type change into or out of 'dungeon': refused while another
--    person's deck links the card; in the maker's own decks, its entries move
-- ===========================================================================

create or replace function public.guard_card_dungeon_type_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(old.card_type = 'dungeon', false) = coalesce(new.card_type = 'dungeon', false) then
    return new;
  end if;
  -- The UPDATE has locked this card row before its BEFORE ROW triggers run:
  -- an entry written meanwhile under 4.'s FOR SHARE is committed (and seen
  -- by this fresh read) or waits and reads the new type.
  -- (Whether, never how many: the decks of other people include PRIVATE
  -- ones, and the message reaches the maker — owner 2026-12-19.)
  if exists (
    select 1
    from public.deck_cards dc
    join public.decks d on d.id = dc.deck_id
    where dc.card_id = new.id
      and d.owner_id is distinct from new.owner_id
  ) then
    raise exception 'dungeon_in_others_decks — this card is in other people''s decks, so it can''t become a dungeon or stop being one'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_card_dungeon_type_change() from public, anon, authenticated;

drop trigger if exists cards_guard_dungeon_type_change on public.cards;
create trigger cards_guard_dungeon_type_change
  before update of card_type on public.cards
  for each row execute function public.guard_card_dungeon_type_change();

create or replace function public.move_card_entries_on_dungeon_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was boolean := coalesce(old.card_type = 'dungeon', false);
  v_is boolean := coalesce(new.card_type = 'dungeon', false);
begin
  if v_was = v_is then
    return null;
  end if;
  -- The maker's own decks only (the guard above refused the change while
  -- anyone else's deck links the card).
  if v_is then
    update public.deck_cards dc
    set board = 'dungeon'
    where dc.card_id = new.id
      and dc.board <> 'dungeon'
      and exists (select 1 from public.decks d where d.id = dc.deck_id and d.owner_id = new.owner_id);
  else
    update public.deck_cards dc
    set board = 'main'
    where dc.card_id = new.id
      and dc.board = 'dungeon'
      and exists (select 1 from public.decks d where d.id = dc.deck_id and d.owner_id = new.owner_id);
  end if;
  return null;
end;
$$;

revoke all on function public.move_card_entries_on_dungeon_change() from public, anon, authenticated;

drop trigger if exists cards_move_dungeon_entries on public.cards;
create trigger cards_move_dungeon_entries
  after update of card_type on public.cards
  for each row execute function public.move_card_entries_on_dungeon_change();

-- ===========================================================================
-- 6. Entries written before this migration, routed once
-- ===========================================================================

update public.deck_cards dc
set board = 'dungeon'
where dc.board <> 'dungeon'
  and (
    (dc.card_id is null and dc.scryfall_id is not null and dc.type_line ~* '^\s*dungeon\M')
    or exists (
      select 1 from public.cards c
      where c.id = dc.card_id
        and c.card_type = 'dungeon'
    )
  );

-- ===========================================================================
-- 7. The counts' comments
-- ===========================================================================

comment on column public.decks.card_count is
  'Physical cards in the deck: deck_cards quantities summed, maybeboard and dungeons excluded (0221: a dungeon is no part of a deck). Kept by sync_deck_from_entries (0143); API roles cannot write it.';
comment on column public.decks.linked_card_count is
  'card_count''s share whose entry links one of the owner''s cards (card_id set) — maybeboard and dungeons excluded as card_count. Kept by sync_deck_from_entries (0143); API roles cannot write it.';
