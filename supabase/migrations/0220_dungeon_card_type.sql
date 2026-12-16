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
-- card_type as data, and card_capacity_for() (0104) counts every card. Decks
-- (TODO 4.86 PR 5: a deck lists its dungeons beside its tokens) need no
-- column here: deck_cards links any card.
--
-- NUMBERING: 0219 is the italic text's (#910). If a higher version merges
-- first, this file is renumbered past it before merge — Supabase's branching
-- refuses a migration older than one already applied.
--
-- Grants: none. This migration only replaces a CHECK constraint. It creates
-- no table or function and changes no grant, so the API roles keep exactly
-- the privileges they have on public.cards (0097).
--
-- Idempotent: the constraint is dropped if present and added again, so a
-- second run ends in the same state.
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
