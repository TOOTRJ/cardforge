-- ---------------------------------------------------------------------------
-- 61_dungeons.sql — the dungeon card (TODO 4.86 PR 1, migration 0220,
-- lib/cards/dungeon.ts), so a preview branch, the dev database and the local
-- stack have dungeons to look at:
--
--   * The Drowned Archive — a 1-2-3-1 map on the default stone (no tone
--     stored), its floor the frame's (no picture of its own), PUBLIC;
--   * Catacombs of the Pale Choir — a room that STRETCHES down a level (its
--     every way out skips one, as Tomb of Annihilation's Oubliette), on the
--     amethyst stone (frame_style.dungeonTone), UNLISTED;
--   * The Sunken Vaults — a level of four rooms (the cap), on the moss
--     stone, with a picture of its maker's own behind the map and its
--     artist credited, UNLISTED.
--
-- PipGlyph's own rooms, never a printed dungeon's. Each is colourless,
-- common, with no cost, supertype, subtype or P/T (withEmblemShape — a
-- dungeon's fixed fields). The app never writes cards.layout, so neither
-- does this file. Runs after the other card seeds (config.toml → [db.seed]
-- sql_paths, filename order). Never against production. Idempotent: fixed
-- ids + ON CONFLICT DO NOTHING. No credential in here (the repo is public).
-- dev_artist's cards. No stored render (the live preview, and the save bake
-- on an edit). Ids …7d1–…7d3 (tests/unit/devops/seed-card-ids.test.ts).
-- ---------------------------------------------------------------------------

do $guard$
begin
  if (select count(*) from auth.users where email not like '%@dev.pipglyph.test'
                                        and email not like '%@pipglyph.test') > 25 then
    raise exception 'Refusing to seed dev data: this database has real users. Wrong target?';
  end if;
end
$guard$;

insert into public.cards (
  id, owner_id, game_system_id, title, slug, cost, color_identity, supertype,
  card_type, subtypes, rarity, rules_text, flavor_text, power, toughness,
  artist_credit, art_url, frame_style, visibility, tags, created_at, updated_at
)
select
  c.id, 'd0000000-0000-4000-a000-000000000004'::uuid,
  (select id from public.game_systems order by created_at limit 1),
  c.title, c.slug, null, array['colorless'], null,
  'dungeon', array[]::text[], 'common', c.rules_text, null, null, null,
  c.artist, c.art_url, c.frame_style, c.visibility, c.tags,
  now() - (c.age_days || ' days')::interval,
  now() - (c.age_days || ' days')::interval
from (values
  ('c0000000-0000-4000-a000-0000000007d1'::uuid, 'The Drowned Archive', 'the-drowned-archive',
     E'Flooded Stair — Scry 1. (Leads to: Ink-Black Pool, Reading Room)\nInk-Black Pool — Each opponent mills two cards. (Leads to: Shelf of Drowned Names, Bell Chamber)\nReading Room — Draw a card, then discard a card. (Leads to: Bell Chamber, Copyist’s Cell)\nShelf of Drowned Names — Return target creature card from your graveyard to your hand. (Leads to: The Silent Index)\nBell Chamber — Tap target creature. It doesn’t untap during its controller’s next untap step. (Leads to: The Silent Index)\nCopyist’s Cell — Create a 1/1 blue Spirit creature token with flying. (Leads to: The Silent Index)\nThe Silent Index — Draw two cards. You gain 2 life.',
     null, null::text,
     '{"template":"dungeon","finish":"regular"}'::jsonb, 'public', array['dungeons'], 2),
  ('c0000000-0000-4000-a000-0000000007d2'::uuid, 'Catacombs of the Pale Choir', 'catacombs-of-the-pale-choir',
     E'Ossuary Gate — Surveil 1. (Leads to: Choir Loft, Bone Garden)\nChoir Loft — Each opponent loses 1 life. (Leads to: Reliquary, Crypt of Echoes)\nBone Garden — Create a 2/2 black Zombie creature token. Then if you control three or more Zombies, draw a card. (Leads to: Hall of the Last Hymn)\nReliquary — Return target artifact card from your graveyard to your hand. (Leads to: Hall of the Last Hymn)\nCrypt of Echoes — Each player mills three cards. (Leads to: Hall of the Last Hymn)\nHall of the Last Hymn — Return up to two target creature cards from your graveyard to your hand. Each opponent loses 2 life and you gain 2 life.',
     null, null,
     '{"template":"dungeon","finish":"regular","dungeonTone":"amethyst"}'::jsonb, 'unlisted', array['dungeons'], 2),
  ('c0000000-0000-4000-a000-0000000007d3'::uuid, 'The Sunken Vaults', 'the-sunken-vaults',
     E'Tide Gate — Scry 1. (Leads to: West Cistern, Coral Hall, Brine Pit, East Cistern)\nWest Cistern — Create a Treasure token. (Leads to: Drowned Throne)\nCoral Hall — Put a +1/+1 counter on target creature. (Leads to: Drowned Throne)\nBrine Pit — Each opponent loses 2 life. (Leads to: Drowned Throne)\nEast Cistern — Draw a card, then discard a card. (Leads to: Drowned Throne)\nDrowned Throne — Return target creature card from your graveyard to the battlefield.',
     'PipGlyph Studio', 'https://pipglyph.com/defaults/avatars/avatar-07.webp',
     '{"template":"dungeon","finish":"regular","dungeonTone":"moss"}'::jsonb, 'unlisted', array['dungeons'], 1)
) as c (id, title, slug, rules_text, artist, art_url, frame_style, visibility, tags, age_days)
on conflict (id) do nothing;
