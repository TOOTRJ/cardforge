-- 0219_italic_text.sql — italic text (owner-approved 2026-12-10, user
-- feedback): a `*…*` span in a card's text SWITCHES its words' style —
-- italic in upright text, upright inside text that is already italic
-- (reminder text, an ability word, the flavour, the nickname plate's name).
-- ONE grammar, lib/cards/text-markup.ts (flavour's of layout v71, plus one
-- condition for every field but flavour: the span holds a letter or a
-- digit). Layout v81 draws it in both renderers.
--
-- 3. Two DISPLAY TWINS (last). Behaviour never sees a star of a span: the name
--    (`title`) feeds the slug, page titles, search, typed matching, deck
--    entry names, the import fingerprint's name, CARDNAME…, and the
--    subtypes drive frames, P/T, tribes, tags and hubs — so neither ever
--    holds one. Their styled forms live beside them:
--
--      title_markup       the name WITH its spans ("*Sisay*, Captain…")
--      printed_subtypes   the subtypes WITH their spans, joined with spaces
--
--    Each is NULL unless the text holds a span and strips to its column
--    (lib/cards/text-markup.ts twinMarkup — the app writes nothing else, and
--    drops a twin that no longer strips to its column: a stale twin is never
--    drawn). The rules text, flavour, structured rows and the Types words
--    (`printed_types`, display only since 0137) keep their spans INLINE: they
--    are display texts, and every plain reader strips them. A second face's /
--    part's twins are the same keys inside `back_face` (no column).
--
--    The CHECKs below are the database's floor, deliberately WEAKER than the
--    app's rule so they can never refuse a write the app makes: a twin holds
--    a star and differs from its column by stars alone (the exact grammar is
--    the app's; SQL can't run it without a function per write).
--
-- 1. The stored cards keep their look (owner Q2; first). A card saved BEFORE this
--    whose rules areas or Types words already held a span printed its stars;
--    drawn as italic now it would change without its owner touching it. So
--    every such row is flagged, once, as 0142 flagged a literal `~`:
--
--      frame_style.markup = "literal"   the renderers print its stars as
--                                       typed (lib/cards/markup-card.ts
--                                       withLiteralMarkup); the Text step
--                                       offers its owner "Print *…* as
--                                       italic" (an edit's
--                                       frame_anatomy.markup: "italic",
--                                       which removes the key).
--
--    What counts: rules_text, the structured rows (every string VALUE of
--    face_content — decoded, 0142's rule), printed_types, and a second face's
--    / back's rules_text and printed_types. Flavour is untouched (its spans
--    have been read since v71); no stored name or subtypes has a twin (the
--    columns are new). The predicate is lib/cards/text-markup.ts
--    TEXT_MARKUP_SQL, held to the TS grammar by
--    tests/unit/cards/text-markup.test.ts: every `{…}` masked to `{x}` (a
--    symbol is a letter of the text, its own star — `{*CODE}` — no
--    delimiter), then a balanced pair on one line holding a letter, a digit
--    or `~` (the card's name). Its spaces are ONE explicit class, the TS
--    grammar's (MARKUP_SPACE_CLASS: JS's \s and NEL — never [[:space:]],
--    which a locale reads differently); its letters the locale's [[:alnum:]]
--    (\p{L} and \p{Nd} of the database's Unicode version).
--
--    Read on the dev database 2026-12-10 (read-only): see the PR. Production
--    was not read (the owner counts it — the PR's SQL); this statement flags
--    whatever is there, and nothing when nothing is.
--
--    Only `frame_style` is written on a flagged row. Not a render column
--    (0126's guard) nor a search column; the stored bake stays exact (it
--    already shows the stars). The updated_at trigger is switched off for
--    this one statement (0119's way): the flag is no edit, so a flagged
--    row's updated_at stays its owner's. Nothing re-bakes: v81's card scope
--    (lib/cards/layout-version.ts italicTextChanged) is the display twins
--    alone, never a rules-area span. A row already carrying the key is left
--    alone (idempotent).
--
--    It runs FIRST, before the ALTERs: in this one transaction an ALTER's
--    ACCESS EXCLUSIVE lock is held to the commit, so the full-table read
--    goes before it (holding only row locks and the trigger switch's SHARE
--    ROW EXCLUSIVE, which leaves reads alone) and the ALTERs come last.
--
--    A card the OLD deployment saves with a span after this ran (the deploy
--    gap) is not flagged: its bake keeps the stars it was drawn with until
--    its owner's next save. No sweep touches it.
--
-- 2. Search reads the words: the search vector's rules and flavour drop every
--    star (`Un*believ*able` is found as "unbelievable"; a literal star was
--    never a searchable word — the English parser reads it as a separator).
--    0141's definition otherwise, the trigger unchanged. Existing rows'
--    vectors are recomputed on their next write only (a row without a star is
--    what it was).
--
-- Grants: `cards` is granted at TABLE level (0097: select to anon, select /
-- insert / update / delete to authenticated, all to service_role), which
-- covers the two new columns on every project; RLS is row-level and
-- unchanged. The search trigger function is replaced in place: `create or
-- replace` keeps its ACL as 0097 / 0141 left it.
--
-- Ships through a PR; never applied ad-hoc. Idempotent.

-- 1. The stored cards whose spans printed as typed (first) -------------------
do $$
declare
  flagged integer;
begin
  alter table public.cards disable trigger cards_set_updated_at;

  -- import-fingerprint: exempt — an UNTOUCHED import holds Scryfall's own
  -- text, which has no star outside its flavour (lib/cards/flavor-markup.ts),
  -- so a row this flags either has no fingerprint or no longer matches it
  -- (already Edited): no untouched import turns Edited. (The PR's SQL counts
  -- the fingerprinted rows it would flag.)
  update public.cards
  set frame_style = coalesce(frame_style, '{}'::jsonb) || '{"markup": "literal"}'::jsonb
  where not (coalesce(frame_style, '{}'::jsonb) ? 'markup')
    and (
      regexp_replace(coalesce(rules_text, ''), '\{[^}\n]+\}', '{x}', 'g') ~ '\*(?=[^*\n]*[[:alnum:]~])[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*]([^*\n]*[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*])?\*'
      or regexp_replace(coalesce(printed_types, ''), '\{[^}\n]+\}', '{x}', 'g') ~ '\*(?=[^*\n]*[[:alnum:]~])[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*]([^*\n]*[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*])?\*'
      or regexp_replace(coalesce(back_face ->> 'rules_text', ''), '\{[^}\n]+\}', '{x}', 'g') ~ '\*(?=[^*\n]*[[:alnum:]~])[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*]([^*\n]*[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*])?\*'
      or regexp_replace(coalesce(back_face ->> 'printed_types', ''), '\{[^}\n]+\}', '{x}', 'g') ~ '\*(?=[^*\n]*[[:alnum:]~])[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*]([^*\n]*[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*])?\*'
      or exists (
        select 1
        from jsonb_path_query(coalesce(face_content, 'null'::jsonb), 'strict $.** ? (@.type() == "string")') as row_text(value)
        where regexp_replace(row_text.value #>> '{}', '\{[^}\n]+\}', '{x}', 'g') ~ '\*(?=[^*\n]*[[:alnum:]~])[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*]([^*\n]*[^\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff*])?\*'
      )
    );
  get diagnostics flagged = row_count;

  alter table public.cards enable trigger cards_set_updated_at;

  raise notice '0219: % card(s) flagged (frame_style.markup = literal)', flagged;
end;
$$;

-- 2. Search reads the words (0141's definition, the stars dropped) ----------
create or replace function public.cards_search_vector_refresh()
returns trigger
language plpgsql
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('english', coalesce(new.title, '') || ' ' || coalesce(new.nickname, '')), 'A') ||
    setweight(to_tsvector('simple',
      coalesce(new.supertype, '') || ' ' || coalesce(new.card_type, '') || ' ' ||
      coalesce(array_to_string(new.subtypes, ' '), '') || ' ' ||
      coalesce(array_to_string(new.tags, ' '), '')), 'B') ||
    setweight(to_tsvector('english', replace(coalesce(new.rules_text, ''), '*', '')), 'C') ||
    setweight(to_tsvector('english', replace(coalesce(new.flavor_text, ''), '*', '')), 'D');
  return new;
end;
$$;

-- 3. The display twins (last: the ALTERs' lock is held to the commit) ------
alter table public.cards
  add column if not exists title_markup text,
  add column if not exists printed_subtypes text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cards_title_markup_twin'
      and conrelid = 'public.cards'::regclass
  ) then
    alter table public.cards
      add constraint cards_title_markup_twin
      check (
        title_markup is null
        or (
          char_length(title_markup) <= 240
          and strpos(title_markup, '*') > 0
          and replace(title_markup, '*', '') = replace(title, '*', '')
        )
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'cards_printed_subtypes_twin'
      and conrelid = 'public.cards'::regclass
  ) then
    alter table public.cards
      add constraint cards_printed_subtypes_twin
      check (
        printed_subtypes is null
        or (
          char_length(printed_subtypes) <= 600
          and strpos(printed_subtypes, '*') > 0
          and replace(printed_subtypes, '*', '') = replace(array_to_string(subtypes, ' '), '*', '')
        )
      );
  end if;
end $$;

comment on column public.cards.title_markup is
  'Italic text (0219): the name WITH its `*…*` spans — the display twin of `title`, NULL unless it holds a span and strips to `title` (lib/cards/text-markup.ts). Display only: every behaviour reads `title`.';
comment on column public.cards.printed_subtypes is
  'Italic text (0219): the subtypes WITH their `*…*` spans, joined with spaces — the display twin of `subtypes`, NULL unless it holds a span and strips to them. Display only: every behaviour reads `subtypes`.';
