-- ---------------------------------------------------------------------------
-- 62_dungeons_in_decks.sql — a deck that ventures into a dungeon (TODO 4.86
-- PR 5, migration 0221), so a preview branch, the dev database and the local
-- stack have one to look at:
--
--   * dev_artist's PUBLIC deck "Artificer's Arsenal" (27_deck_tiles_trending)
--     lists dev_artist's PUBLIC dungeon "The Drowned Archive" (61_dungeons)
--     with its dungeons — one copy, never counted: the deck's 28 cards stay
--     28, and the page's "Tokens & emblems" lists the dungeon beside the
--     Spirit token its rooms make.
--
-- Written on the 'dungeon' board as 0221's route trigger would put it there
-- anyway (the card IS a dungeon). Runs after 27 and 61 (config.toml →
-- [db.seed] sql_paths, filename order) and only where both rows exist.
-- Never against production. Idempotent: a fixed id + ON CONFLICT DO NOTHING.
-- No credential in here (the repo is public).
-- ---------------------------------------------------------------------------

do $guard$
begin
  if (select count(*) from auth.users where email not like '%@dev.pipglyph.test'
                                        and email not like '%@pipglyph.test') > 25 then
    raise exception 'Refusing to seed dev data: this database has real users. Wrong target?';
  end if;
end
$guard$;

insert into public.deck_cards (
  id, deck_id, board, quantity, position, card_id, source, scryfall_id, name,
  set_code, collector_number, type_line, mana_cost, mana_value, color_identity,
  rarity, image_url
)
select 'a0000000-0000-4000-a000-0000000007e1'::uuid, d.id, 'dungeon', 1, 7,
       c.id, 'creator', null, c.title, null, null, 'Dungeon', null, 0::numeric,
       array[]::text[], 'common', null
from public.decks d
join public.cards c on c.id = 'c0000000-0000-4000-a000-0000000007d1'::uuid
where d.id = 'b0000000-0000-4000-a000-000000000004'::uuid
  and d.owner_id = c.owner_id
  and c.card_type = 'dungeon'
on conflict (id) do nothing;
