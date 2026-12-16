-- 0220 — the dungeon card type (TODO 4.86, PR 1 of the dungeon card).
--
-- CR 309: a dungeon is a nontraditional card — never in a deck, no mana
-- cost, colour, power / toughness or rarity, and no type line printed. Its
-- rooms are its rules text in Scryfall's Oracle shape (lib/cards/dungeon.ts;
-- owner decision Q2, 2026-12-16: no face_content, nothing else stored), its
-- frame the dungeon frame alone (the dungeon kind, a chip of its own — Q1),
-- its stone's tone frame data (frame_style.dungeonTone, Q5). It is stored as
-- its own card type: cards.card_type = 'dungeon'. The app mirrors the list
-- in CARD_TYPE_VALUES (types/card.ts), which the zod enum in
-- lib/validation/card.ts reads; a unit test holds this CHECK to it
-- (tests/unit/db/dungeon-card-type-migration.test.ts).
--
-- cards_card_type_valid (0018, last widened by 0130 for 'emblem') is dropped
-- and added again with 'dungeon' — 0130's pattern. Widening a CHECK can't
-- fail on existing rows: every stored card_type is in the old list, which is
-- inside the new one. Adding the constraint re-checks them under a brief
-- lock on public.cards (one statement; the runner sends statements one at a
-- time and needs no transaction for it). The list keeps 0130's order with
-- 'dungeon' after 'emblem'.
--
-- cards.layout is left alone: the app never writes it (a dungeon keeps
-- 'normal', as a token and an emblem do); card_type is what every reader —
-- the kind, the frame gate, the type line, the hubs — goes by.
--
-- Nothing else here reads the value: the gallery's card-type filter
-- (list_gallery_cards, 0086 / 0091) and the type hub counts (0108) take any
-- card_type as data, and card_capacity_for() (0104) counts every card.
--
-- NOT IN DECKS (owner decision Q9): a dungeon is never in a deck (CR 309.2),
-- and v1 offers no way to put one there — TODO 4.86's PR 5 lists a deck's
-- dungeons BESIDE its tokens. The app refuses it on every path
-- (lib/decks/deck-joinable.ts cardCanJoinDeck, DUNGEON_NOT_IN_DECKS); the
-- trigger below refuses it on public.deck_cards itself, for EVERY role — the
-- API's own insert or link (0144's add_custom_deck_entry, import_deck_entries,
-- clone_deck, a direct write) and the service role's alike: a dungeon's id
-- never lands in deck_cards.card_id (`dungeon_not_in_decks`). Its own
-- function and trigger beside 0144's guard_deck_card_link (left untouched), so
-- PR 5 lifts it with one `drop trigger` + `drop function` (and the second
-- guard below, cards_guard_dungeon_in_deck: a card in a deck never becomes
-- a dungeon). No row is affected: there is no dungeon before this migration.
--
-- NUMBERING: 0219 is the italic text's (#910). If a higher version merges
-- first, this file is renumbered past it before merge — Supabase's branching
-- refuses a migration older than one already applied.
--
-- Grants: the CHECK changes no grant — the API roles keep exactly the
-- privileges they have on public.cards (0097). The trigger functions
-- guard_deck_card_not_dungeon() and guard_card_dungeon_in_deck() (SECURITY
-- DEFINER, search_path '') are triggers' alone: EXECUTE revoked from public,
-- anon and authenticated (0144's guard_deck_card_link the same); a trigger
-- runs whatever its caller may execute. No table, view or policy.
--
-- Idempotent: the constraint is dropped if present and added again, the
-- function replaced and the trigger dropped if present and created again, so
-- a second run ends in the same state.
--
-- Ships through a PR; never applied ad-hoc.

alter table public.cards
  drop constraint if exists cards_card_type_valid;

alter table public.cards
  add constraint cards_card_type_valid check (
    card_type is null
    or card_type in (
      'creature',
      'instant',
      'sorcery',
      'artifact',
      'enchantment',
      'land',
      'planeswalker',
      'battle',
      'token',
      'emblem',
      'dungeon',
      -- Legacy value — kept for backward compatibility
      'spell'
    )
  );

-- ===========================================================================
-- A dungeon never joins a deck (owner decision Q9, until TODO 4.86's PR 5)
-- ===========================================================================

create or replace function public.guard_deck_card_not_dungeon()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.card_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.card_id is not distinct from old.card_id then
    return new;
  end if;
  -- SECURITY INVOKER: an API caller's RLS on cards applies — another
  -- creator's card it can't see is refused by 0144's guard_deck_card_link.
  if exists (
    select 1
    from public.cards c
    where c.id = new.card_id
      and c.card_type = 'dungeon'
  ) then
    raise exception 'dungeon_not_in_decks: a dungeon can''t be added to a deck yet'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_deck_card_not_dungeon() from public, anon, authenticated;

drop trigger if exists deck_cards_guard_dungeon on public.deck_cards;
create trigger deck_cards_guard_dungeon
  before insert or update of card_id on public.deck_cards
  for each row execute function public.guard_deck_card_not_dungeon();

-- …and a card already in a deck never BECOMES a dungeon (an edit can change
-- a card's type): refused while any deck links it — every deck's, not only
-- the caller's (SECURITY DEFINER: another creator's deck that links a public
-- card is RLS-hidden from its maker). The function reads deck_cards and
-- nothing else, and EXECUTE is the trigger's alone.

create or replace function public.guard_card_dungeon_in_deck()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.card_type is distinct from 'dungeon' or old.card_type is not distinct from 'dungeon' then
    return new;
  end if;
  if exists (select 1 from public.deck_cards dc where dc.card_id = new.id) then
    raise exception 'dungeon_not_in_decks: a card in a deck can''t become a dungeon yet'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_card_dungeon_in_deck() from public, anon, authenticated;

drop trigger if exists cards_guard_dungeon_in_deck on public.cards;
create trigger cards_guard_dungeon_in_deck
  before update of card_type on public.cards
  for each row execute function public.guard_card_dungeon_in_deck();
