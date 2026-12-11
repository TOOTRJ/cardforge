-- ---------------------------------------------------------------------------
-- 60_italic_text.sql — italic text (layout v81, migration 0219,
-- lib/cards/text-markup.ts), so a preview branch, the dev database and the
-- local stack have something to look at:
--
--   * Sisay's Wayfinder — a SLANTED name (its display twin, title_markup)
--     beside a long cost, slanted Types words and subtypes (printed_types /
--     printed_subtypes), rules with an italic span, one inside reminder text
--     set upright and an ability word set upright, and flavour with an
--     upright span;
--   * Gearwright's Ledger — a card as migration 0219 leaves one stored
--     before the change (`frame_style.markup: "literal"`): its stars print
--     as typed, and its editor offers "Print *…* as italic";
--   * Archivist of Vows — the 1997 frame: its MPlantin type line in the
--     real italic, its display-face name slanted.
--
-- Runs after the other card seeds (config.toml → [db.seed] sql_paths,
-- filename order). Never against production. Idempotent: fixed ids + ON
-- CONFLICT DO NOTHING. No credential in here (the repo is public). dev_pro's
-- cards, UNLISTED (as 22 / 24 / 25: the seeded public gallery stays on one
-- page). No stored render (the live preview, and the save bake on an edit).
-- Ids …6f1–…6f3 (tests/unit/devops/seed-card-ids.test.ts). Every twin is
-- live (holds a span, strips to its column) — the 0219 CHECKs hold.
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
  id, owner_id, game_system_id, title, title_markup, slug, cost, color_identity, supertype,
  printed_types, card_type, subtypes, printed_subtypes, rarity, rules_text, flavor_text, power, toughness,
  artist_credit, art_url, frame_style, visibility, created_at, updated_at
)
select
  c.id, 'd0000000-0000-4000-a000-000000000002'::uuid,
  (select id from public.game_systems order by created_at limit 1),
  c.title, c.title_markup, c.slug, c.cost, c.colors, c.supertype, c.printed_types, c.card_type, c.subtypes,
  c.printed_subtypes, c.rarity, c.rules_text, c.flavor_text, c.power, c.toughness,
  'PipGlyph Studio',
  'https://pipglyph.com/defaults/avatars/avatar-' || lpad(c.art::text, 2, '0') || '.webp',
  c.frame_style, 'unlisted',
  now() - (c.age_days || ' days')::interval,
  now() - (c.age_days || ' days')::interval
from (values
  ('c0000000-0000-4000-a000-0000000006f1'::uuid, 'Sisay''s Wayfinder of the Endless Skies', '*Sisay''s Wayfinder* of the Endless Skies',
     'sisays-wayfinder-of-the-endless-skies', '{X}{2}{G}{G}{W}', array['multicolor'], 'Legendary', '*Legendary* Creature', 'creature',
     array['Human', 'Scout'], 'Human *Scout*', 'mythic',
     E'Flying, *vigilance*\nLandfall — Whenever a land you control enters, put a +1/+1 counter on ~. (*This* is reminder text.)\n*Landfall* is upright here, and Un*believ*able {T}: Add *{G}{W}*.',
     E'"Every road is *a* road home."\n—*The Wayfarer''s Almanac*', '3', '4', 16,
     '{"template":"m15","finish":"regular"}'::jsonb, 1),
  ('c0000000-0000-4000-a000-0000000006f2'::uuid, 'Gearwright''s Ledger', null, 'gearwrights-ledger', '{2}', array['colorless'], null, null, 'artifact',
     array['Equipment'], null, 'uncommon',
     E'Equipped creature gets +1/+1 and has *flying*.\nEquip {2}', null, null, null, 17,
     '{"template":"m15","finish":"regular","markup":"literal"}'::jsonb, 1),
  ('c0000000-0000-4000-a000-0000000006f3'::uuid, 'Archivist of Vows', '*Archivist* of Vows', 'archivist-of-vows', '{1}{W}', array['white'], null, 'Creature', 'creature',
     array['Human', 'Cleric'], '*Human* Cleric', 'common',
     E'Lifelink\nWhen ~ enters, *scry 1*.', null, '2', '2', 18,
     '{"template":"retro","finish":"regular"}'::jsonb, 1)
) as c (id, title, title_markup, slug, cost, colors, supertype, printed_types, card_type, subtypes, printed_subtypes, rarity,
        rules_text, flavor_text, power, toughness, art, frame_style, age_days)
where exists (select 1 from public.profiles where id = 'd0000000-0000-4000-a000-000000000002'::uuid)
on conflict (id) do nothing;
