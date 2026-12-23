# PipGlyph (MTGCardForge)

Custom MTG-style card creator. Next.js 16 App Router + Supabase + Tailwind v4
(CSS-first tokens in `app/globals.css`, dark default). Full environment story:
`docs/ENVIRONMENTS.md`.

## Environments (full story: `docs/ENVIRONMENTS.md`)

- **Production** = Vercel Production + the prod Supabase project. Nothing else
  may touch it.
- **Dev database** = the persistent Supabase branch `dev`
  (`znipzaxgpaiandwiqabn`), seeded with test data. It backs **local
  `npm run dev`** AND every **Vercel preview** that has no per-PR branch.
  Writes there are fine — it's what it's for. Test logins:
  `{admin,pro,free,artist,new}@dev.pipglyph.test`, password =
  `DEV_SEED_PASSWORD` in `.env.local` (`npm run seed:dev` sets it).
- **Local Docker stack** (`npm run db:start`) = migration work + e2e only.
- `npm run dev` REFUSES to start against production
  (`scripts/check-dev-env.mjs`; every script shares
  `scripts/lib/prod-guard.mjs`). `npm run dev:prod` is the deliberate, loud
  exception (reads `.env.prod-peek`). Never weaken these guards, never put
  production keys back in `.env.local`, never use `--with-data` branching.
  An owner-run script reads production's key ONLY through `promptHidden()`
  (`scripts/lib/hidden-prompt.mjs`) — a `_writeToOutput` filter echoed it.
- The repo is **public**: no credentials in seeds, fixtures or docs — not even
  test passwords.

## Shipping workflow (Supabase branching is live)

1. Branch → PR. **If the PR touches `supabase/`**, the GitHub integration
   creates a preview branch (own DB: migrations + `supabase/seed.sql`
   applied) and the Vercel preview is wired to it automatically.
2. Test on the Vercel preview URL. A failing migration fails the PR's
   "Supabase Preview" check — fix it there, never on prod.
3. Merge to `main` → Vercel deploys AND Supabase applies new migrations to
   production automatically. No manual `db push` in the normal flow.

Rules and gotchas:

- **Schema changes = a new numbered file in `supabase/migrations/` (next
  `NNNN_name.sql`), shipped through a PR. NEVER apply migrations to prod
  via the Supabase MCP/dashboard** — ad-hoc applies write timestamped
  versions into the migration history and break the integration (this
  happened once; repaired 2026-07-09). Never edit an already-merged
  migration file — stale header comments are corrected in
  `supabase/migrations/README.md` (errata) instead.
- Preview branches are created **when the PR opens** — pushes to an
  already-open PR won't create one; close/reopen the PR instead.
- "Supabase changes only" is ON: PRs without `supabase/` changes get no
  preview branch; their Vercel previews use Preview-scoped env vars.
- Seeds never run against prod. `supabase/seed.sql` = baseline rows the app
  needs (the verified `frame_reviews` combos — frame verification is the
  creator's only gate; the list mirrors production, never runs ahead of it).
  `supabase/seeds/*.sql` = synthetic test data (5 accounts, cards, decks,
  challenges…) for branches, the dev DB and local resets. Both are
  idempotent. New feature with new tables → add seed rows so previews can
  exercise it.
- **Every migration states its grants.** Prod is an old Supabase project that
  auto-grants new `public` objects to the API roles; NEW projects (every
  branch) do not. 0097 made the existing schema explicit — never replace it
  with a blanket `grant all on all tables` (that undoes the 0073/0074/0088
  lockdowns). Forgotten grants = `permission denied` (42501) on a branch whose
  Supabase check is green.
- **A composite primary key over two foreign keys is a many-to-many link to
  the API.** PostgREST reads a table whose PRIMARY KEY holds foreign keys to
  two tables as a link between them; if those two already have a foreign key
  between them, every embedded read that names none is refused (PGRST201).
  0209's `deck_reart_prompts (deck_id, entry_id)` did it to decks ↔
  deck_cards on production: every deck tile lost its colours and fan, Bulk
  Customize and Re-art read no entry (2026-11-13; 0210 keyed the table on
  `entry_id`). Unit tests mock the client and never see it. So: key such a
  table on ONE column and keep the pair UNIQUE; a later migration with a
  composite primary key says `-- api-junction: checked — <why>`
  (`deck-reart-prompts-key-migration.test.ts`); an embedded read between
  `decks` and `deck_cards` names `!deck_cards_deck_id_fkey`
  (`deck-entry-embeds.test.ts`); and a read that FAILS is logged, never
  passed off as "nothing there".
- The `dev` git branch is machine-owned (`sync-dev.yml` fast-forwards it to
  `main`; Supabase migrates the dev DB from it). Never commit to it.
- Supabase's branch runner fails silently sometimes (hung check, empty DB,
  "Capacity is unavailable"). Runbook: `docs/ENVIRONMENTS.md` §4.
- Manual fallback only: `npm run db:push:prod` (guard-railed, see
  `scripts/db-push.mjs`).

## Commands

- `npm run dev` / `npm run build` / `npm run lint` / `npm run typecheck`
- `npm run test:unit` (vitest, fast — run before pushing)
- `npm run test:e2e` (Playwright; full suite needs the local Supabase stack
  + `.env.e2e` — see `tests/README.md`; without it only marketing/a11y
  specs run)
- `npm run db:start` / `npm run db:reset` (local Docker stack)
- `npm run db:push:dev` / `npm run db:seed:dev` / `npm run seed:dev` (the
  shared dev branch — target-verified, see `scripts/db-dev.mjs`)
- CI (`.github/workflows/ci.yml`) runs typecheck + lint + unit + the full e2e
  suite on every PR. Keep it green — a red e2e may be a real bug, not drift.
  Minutes are BILLED (private repo) and CI runs in TIERS
  (`scripts/lib/ci-docs-only.mjs`, `tests/README.md` "Tiers"): open a PR as
  a DRAFT while iterating (typecheck + lint + build + the notes tests,
  ~7 min) and `gh pr ready <n>` when it needs the FULL run (~67 min; that
  starts it on the same commit — `--undo` goes back). A NOTES-ONLY change
  (every file on the allow-list: root `*.md`, `docs/**/*.md`,
  `.claude/**/*.md`, the two tests READMEs — never `.mdx`, `supabase/**`,
  `.github/**`) runs `npm run test:docs` alone; a unit test that starts to
  read a Markdown file joins that script
  (`tests/unit/devops/ci-docs-only.test.ts` fails until it does). A new job
  goes behind the `changes` condition, never behind a workflow-level
  `paths-ignore`; a draft's gate is named "Draft checks" on purpose.
  PR unit shards run WITHOUT coverage (owner 2026-10-16): the floors are
  held on `main`'s full runs and the nightly schedule, and a red
  `Unit coverage` there fails `main`'s run and opens ONE issue ("CI: unit
  coverage is red on main") — run `npm run test:coverage` yourself when a
  change touches a floored area. A merge whose tree is its PR head's AND
  whose head has a green FULL PR run (`scripts/lib/ci-runs.mjs`, read-only
  token) is the `verified` tier on `main`: only the cache warm-up (the frame
  and npm caches PRs restore from `main`) and Frames published; any doubt
  is the full run. A renamed full-tier job is renamed in `FULL_RUN_JOBS` too.
  **Frames published** never walks the whole frames bucket on a PR or a
  merge (2026-11-10): those runs look up only the manifest objects they add
  (`frames-check.mjs --incremental`, `FRAMES_CHECK_BASE_SHA` = `main`'s
  tip on a PR, whatever branch it targets), all of which must be verified;
  the whole bucket is the nightly `--sweep`'s (green with a count when a
  cold CDN keeps it from finishing; a MISSING object is red), and every
  lookup goes at `createLookupPacer`'s pace (`scripts/lib/frame-objects.mjs`:
  one at a time once the CDN stops answering from its cache, a minute's
  pause on a 429; the exit codes are `scripts/lib/frames-check-run.mjs`). ~30 full walks a day exhausted production's storage
  connections and the site's thumbnails, uploads and bakes were refused
  meanwhile — never read many production storage objects in parallel
  without that pacer.

## Conventions

- PR-based flow; merge commits (`gh pr merge --merge`). Conventional-commit
  titles (`feat(cards): …`, `perf: …`, `fix(validation): …`). Every PR whose
  change is visible in the app ends with a **"## Manual testing (preview)"**
  section: preview URL, which `dev_*` account, the exact clicks, the expected
  result (and the old wrong behaviour when that helps), plus what can't be
  tested on a preview. Docs/test-only/refactor PRs say so in one line.
- Validation: zod schemas shared client+server (`lib/validation/*`,
  `lib/auth/schemas.ts`) mirroring DB CHECK constraints; server actions
  `safeParse` and return typed field errors. URL fields must be
  https-gated (`HTTPS_URL_BASE` / `isSafeImageUrl`) — bare `z.url()`
  accepts `javascript:` schemes.
- Strong language (owner policy 2026-10-28): violence and mild words
  ("damn", "hell") are fine; a card whose TEXT holds strong profanity or a
  slur is saved PRIVATE, never refused, and its maker is told why. ONE
  detector, `lib/moderation/profanity.ts` (`containsProfanity`,
  `profaneFields` over every text field of both faces, rows, tags and the
  stats / collector line; per-word (plus prefix stems no English word
  starts with), so "Cockatrice" / "Scunthorpe" pass; a match needs a real
  letter, so "600k" does not; the list ROT13'd — the repo is public) and
  ONE rule, `languageForcesPrivate`, applied in BOTH
  card actions on the row as written (every save path: creator, AI jobs,
  deck remix, imports) with a typed `forcedPrivate` notice, in My Cards'
  bulk publish (left as it was, `skippedLanguage`) and by the creator
  (`lib/creator/strong-language.ts`: the Publish step's one polite note,
  Public / Unlisted aria-disabled, the save sends private, one toast). An
  edit of a card already in view is left alone only while every flagged
  field's text is UNCHANGED (its normalised words) and it widens nothing
  (no retroactive change); a forced edit leaves view through the existing
  private path (purge + private bake), never a second hide. A public deck
  shows such a card's entry as "Private card" to everyone but its owner
  (`lib/decks/private-card-name.ts`), and so does the API (0152): a
  HIDDEN entry — no printing, and a linked card the deck doesn't show a
  visitor, or a card-brought entry whose card was deleted
  (`deck_entry_hidden`, `isPrivateForViewer`) — is the deck OWNER's row
  alone (`deck_cards` read policy); a surface that LISTS a deck's rows for
  anyone reads them through `deck_entries_for_viewer` (`readDeckItems`:
  masked "Private card", a deleted card "No longer available" — 0153,
  `hiddenEntryName`) — the table hands a visitor none of them. A
  hidden entry adds nothing to the default cover's colours for ANY viewer,
  owner included (`lib/decks/cover.ts`), so the tiles and the share image
  (which read the table) and the page draw one cover for everyone. The
  database trigger is TODO 7.17.
- Auth: `profiles.username` is NOT NULL + unique (0094) — the signup trigger
  mints a generated handle (`ember_sphinx_4821`) when none/invalid/taken is
  supplied and NEVER derives one from the email. Reserved handles live in
  `is_reserved_username()` AND `lib/auth/usernames.ts` (a unit test keeps them
  in sync). Post-auth redirects go through `safeRedirectPath()` only. Auth
  errors stay generic (anti-enumeration) except codes that can't leak account
  existence (`weak_password`, rate limits, `email_not_confirmed` — GoTrue
  checks the password first). `/reset-password` accepts only a session from a
  RECENT recovery link (`lib/auth/recovery-session.ts`, JWT `amr`); a plain
  signed-in session changes its password in Settings with the current one.
  OAuth (Google, Discord — TODO HM6, `docs/AUTH.md`): ONE button
  (`components/auth/oauth-sign-in-button.tsx`), ONE provider list
  (`enabledOAuthProviders()`; Discord only where `NEXT_PUBLIC_AUTH_DISCORD=1`),
  ONE callback (`/auth/callback`; a provider's refusal → a calm `/login`
  message, `lib/auth/oauth-callback-error.ts`).
- The proxy's session check (2026-12 Vercel cost audit; `updateSession`,
  `lib/supabase/middleware.ts`): on a request with a session cookie the
  proxy reads the cookie's session (`getSession()`: it refreshes a token
  about to run out — never read `session.user` from it; nobody verified it)
  and asks Supabase whether it is real (`getUser()`: a network call, a
  median 118 ms and a billed outbound call) at most once per access token
  per five minutes per instance (`lib/supabase/verified-sessions.ts`: keyed
  by the WHOLE token, written only AFTER a `getUser()` answered with a user
  for it) — on EVERY path, public pages and API routes too: `getUser()` is
  what clears a session revoked elsewhere, and a public page that reads
  through the cookie's client (the owner's private card or deck) would draw
  for it until the token runs out (an hour). So a revoked session can pass
  the proxy for five minutes; a protected page's own check
  (`getCurrentUser`) still ends it on that click. A sign-in page (`/login`,
  `/signup`) ALWAYS asks: it sends a signed-in visitor away, and a revoked
  session remembered as live would bounce between /login and the page that
  sent it there. The proxy routes, it is never the only gate: a new
  signed-in-only page, route or action still checks for itself, a new
  redirect that turns on "is this visitor signed in" asks as the sign-in
  pages do, and no path skips the check.
- Email: ONE shell, `lib/email/layout.ts` (dependency-free; BRAND hexes).
  Supabase auth templates are GENERATED from it
  (`npm run email:build-auth-templates` → `supabase/templates/`, never
  hand-edited) and link to `/auth/confirm?token_hash=…` (button-press verify;
  works cross-device). `config.toml` templates reach local + preview branches
  only — production needs `npm run email:push-auth-templates`. App emails
  (welcome, team message, weekly digest, newsletter) are built in
  `lib/email/messages.ts`, sent by `lib/email/send.ts` (Resend REST, batch
  ≤100), gated by `email_preferences` (0095: newsletter is OPT-IN, consent
  stamped by trigger) and always carry RFC 8058 one-click unsubscribe headers.
  Never email `site_update` rows outside the newsletter list. Details +
  owner setup: `docs/EMAIL.md`.
- Onboarding: `profiles.onboarded_at` NULL → the (app) layout redirects to
  `/onboarding` (its own route group, so no loop). Every profile always has an
  avatar + banner: the DB deals a random built-in pair at insert (0095,
  `public/defaults`, site-relative paths — use `absoluteProfileMediaUrl()`
  for OG/JSON-LD/email), "Remove" swaps in another built-in, and
  `chooseDefaultProfileMediaAction` only accepts paths `isDefaultProfileMedia`
  recognises. The seeded e2e user is pre-onboarded (`scripts/seed-e2e.mjs`).
- Uploads: every server action that stores a user's file passes it through
  `prepareUploadBytes()` (`lib/media/upload-bytes.ts`) — upright
  (`lib/media/orientation.ts`, TODO 3.14) and with no camera metadata
  (`lib/media/strip-metadata.ts`, TODO 3.14a: EXIF/GPS, XMP, IPTC, text
  chunks… dropped at the container level, pixels + ICC kept byte-exact). A
  new upload path does the same; a client-side strip never counts. It also
  calls `checkUploadRateLimit()` first (30 per 60 s, 350 per 24 h, sliding;
  60 / 600 on a paid plan — `hasPaidPlan`, `lib/billing/paid-plan.ts`, as
  the Scryfall art import's 100 / 600 against 10 / 150; admins exempt;
  fail-closed), and a picture URL column only takes the
  caller's own storage objects (0127 `media_url_allowed`; a remix copies its
  parent's) on an origin in `storage_origins` — production's in the
  migration, every other database's own registered by the app
  (`lib/media/storage-origin.ts`; never list another host or a wildcard) —
  draw one only through `isAllowedMediaUrl()` / `profileMediaSrc()`
  (`lib/media/media-urls.ts`). A cap a Function's 4.5 MB body can't carry
  goes through the staging bucket (`lib/media/staged-upload.ts`: start →
  PUT → finish, purpose-bound names; counted at the start); a FormData
  upload action only for a cap ≤ 4 MB, the same check on the client first.
- Viewer-independent server reads use `createPublicClient()` (cookie-free,
  keeps routes ISR-eligible); cookie-bound reads via `createClient()` make
  a route dynamic. The CARD PAGE (`/card/<user>/<slug>`, TODO CP2a) is
  `force-static` + ISR — `cookies()` is empty there, so every read runs as
  an anonymous visitor — and a visitor with a session cookie is rewritten by
  `proxy.ts` to its dynamic twin `app/(marketing)/card-member/…` (the same
  module; the `/pricing-member` pattern; never the editor's `/card/<slug>/edit`).
  Nothing on it may count or write per render: a view is the browser's
  ping (`CardViewBeacon` → `POST /api/cards/[id]/view`, 0168 — once per
  viewer, card and UTC day, never a crawler, a prefetch or the owner). `lib/supabase/admin.ts` bypasses RLS — webhook/cron,
  credit grants/refunds, protected billing columns, is_admin-gated tooling,
  storage writes into the caller's own folder via
  `lib/media/user-storage.ts` (users have no storage write policy since
  0126; card renders through `lib/cards/bake-core.ts`, which takes an
  owner + card ids, never a path), a remix's copies of its parent owner's
  symbols (`lib/symbols/remix-copy.ts`), and a card's render pointer
  (`cards_guard_render_columns`, 0126: an API role may only CLEAR
  `rendered_*` / `layout_version`; draw one only if `isStoredRenderUrl()`)
  only; every non-cron caller checks auth itself.
- Watermark policy (layout v20): every DISPLAY surface — stored bake,
  gallery tile, OG image, live preview — carries the pipglyph.com mark and
  no custom footer text, whatever the owner's plan. Only a paid VIEWER's
  download renders clean (`downloadBrandMark`); never make display
  viewer-dependent (the stored PNG is one public URL).
- Card preview and the server Satori bake must stay pixel-identical: the
  `.ttf`/PNG masters in `public/` feed the bake — browser-side asset
  optimizations must not touch what the bake reads. CI's **Preview parity**
  check holds them together (`npm run test:parity`, `tests/parity/`,
  `tests/README.md`): a change to ONE renderer that moves a region 2 px
  fails it — fix the renderer; re-record `tests/parity/baseline/` (one file
  per case per platform, `tests/parity/README.md`; `--update` rewrites only
  the cases that moved) only
  when both were changed on purpose, never raise a limit, and give a new
  rendering feature of both renderers a case in `tests/parity/cases.ts`.
  Frames listed in `lib/frames/frame-manifest.json` live in the `frames`
  storage bucket, not git (content-addressed; `frameUrl()` resolves every
  preview + bake path; publish → preview → owner `frames:promote` → merge,
  `docs/FRAMES.md`, which also holds "Adding a frame" and the verification
  SOP) — Card Conjurer-derived frames NEVER enter the repo.
  `public/frames` is excluded from function tracing (`next.config.ts`) —
  the bake fetches frames from the deployment's own CDN and memoizes them
  (`lib/render/card-frames.ts`); any new `public/frames` asset the renderer
  reads synchronously must be added to `frameAssetPathsFor()` in
  `lib/render/card-image.tsx` or it renders as a transparent pixel on
  Vercel. A free (watermarked) PNG download serves the stored bake unless a
  platform correction is pending (`hasServableStoredRender`, 0.21: a card
  downloads the way it looks); paid clean PNG/PDF render live; the OG share
  image serves any bake (`accept: "any"`). A renderer change still needs
  the `CARD_LAYOUT_VERSION` bump + a `VERSION_ROLLOUT` policy: only
  "opt-in" bumps badge owners (`hasNewerLook`); "sweep" bumps and
  frame-override saves (null stamp) are re-baked by the platform — the
  compare page does it right after a save (`/api/admin/rebake-marked`).
  WHICH rollout (owner rule 2026-09-29): an ADDITION or new look (crown,
  two-colour frame, full-art token design, Nyx, collector line, vehicle
  plate, colour indicator, new frames) is OPT-IN PER CARD — new cards get it
  by default with an off switch, existing cards keep their look until the
  owner switches it on, imports follow the printing; it is card data
  (`frame_style`), never a sweep of stored cards, and never badges. A
  CORRECTION of a look that is wrong against its own print is a "sweep",
  after the owner's before/after sign-off. Flag borderline cases
  (`docs/FRAMES.md` "Additions vs corrections"). Every bake also writes a
  600 px WebP thumbnail beside the HD PNG (`cards.rendered_thumb_url`,
  `lib/cards/render-thumb.ts`) — gallery-style tiles MUST use
  `BakedCardThumbnail` with `renderedThumbUrl`, never the 3 MB PNG;
  `scripts/backfill-render-thumbs.mjs` fills thumbs for older bakes.
  Taking a card out of public view (private, moderation hide — ONE function,
  `lib/moderation/hide-card.ts` — delete, account deletion) removes its
  render objects and THEN purges tag `card-<id>` (`purgeHiddenCard(s)` /
  `purgeCardCdnCache`: delete, never invalidate): the tag is on the share
  image AND the one-year immutable `/render-cdn` bake, which serves only a
  bake's names — and, with `&turn=upright` on a landscape card's FRONT, that
  bake turned upright for the play exports (`uprightRenderCdnUrl`; never
  stored, never a render name; the same read, tag, purge and busy rules) —
  and on a CDN miss only while the card is public or
  unlisted under that owner (one read before storage: Supabase's CDN keeps
  a removed object up to 60 s, which could refill ours after the purge;
  and one more after storage answers, before the picture goes out: a hide
  committed meanwhile purges before that answer reaches the CDN — the
  picture still streams, a refused body is read out, never cancelled).
  Storage that is BUSY is not storage that lacks the bake: a 429, a 5xx or
  a timeout is tried once more, then answered 503 `no-store` with one log
  line — never the short-cached 404 — and `RenderImageRetry` (root layout,
  ONE document listener) asks for a failed `/render-cdn` picture twice more.
  A card's render names are FOUR (5.0a, migration 0134): the front's
  `{id}.png` + `.thumb.webp` and the back face's `{id}.back.png` +
  `.back.thumb.webp` — `renderObjectNames` (`lib/cards/bake-core.ts`) is the
  ONE list every reader derives from (`isStoredRenderUrl`, `/render-cdn`,
  `removeRenderObjects`, the hide, the orphan sweep's `renderCardId`), the
  0126 guard lists all six render columns — the FIVE pointers of
  `CLEARED_RENDER_POINTERS` (what every out-of-view path clears) plus
  `layout_version` (cleared by the bake paths only) — and
  `lib/cards/faces.ts` is the one source of a double-faced card's cross-face
  data (`frontPreviewData` / `backPreviewData`; derived at render, never
  stored — a body-less `back_face` draws on the front's frame as today).
  A double-faced face is one of THREE kinds (TODO 5.13a, owner round
  2026-12-05): land, spell or WALKER (`dfcFaceKindOf`; a body says which it
  dresses — `DfcProfile.land` / `.walker`, `dfcBodyFaceKind`), and `bodyFor`
  keys its tables by the kind — never read every non-land type as a spell
  (a planeswalker face derived the spell body by accident before 5.13a).
  `DFC_FACE_TYPES` holds the planeswalker; what a gate admits is
  `dfcFaceTypeSavable` — a body (`dfcFaceTypeHasBody`, any look or family)
  AND, for a walker face, `WALKER_FACES_SAVABLE` (`lib/cards/walker-faces.ts`:
  ON since the walker editor, 5.13d, with the creator's
  `WALKER_FACES_IN_CREATOR` — never one without the other: a walker face the
  server took that the creator can't open is un-editable). The TRANSFORM
  walker bodies are 5.13b's (`m15pwdfcfront`; the backs by family,
  owner Q2: `m15pwdfcbackspark` the spark's LIGHT bars, `m15pwdfcbackleft`
  the other left families' dark bars, `m15pwdfcback` the ▼; PipGlyph's own
  masters, `scripts/build-dfc-walker-frames.mjs`, w u b r g m only — a
  walker face is never colourless, `DFC_COLORLESS_WALKER`), the modal ones
  5.13c's (`m15pwmdfcfront` / `m15pwmdfcback`, `bodyFor`'s `modal/*/walker`
  rows since 5.13d — offered by the editor alone, `mdfc-walker-not-offered
  .test.ts`); a chip offers `dfcFaceTypeOffered`. 5.13d (`docs/FRAMES.md`
  "The walker faces' editor"): the combos print never made are refused
  first by ONE rule (`dfcBackTypeRefusal` / `dfcFamilyFitsFront`, gate +
  form + chips: a walker front's back is a walker, the saga front's never
  one, no spark on the land front); a walker FRONT body is its double-faced
  kind's (`TEMPLATE_KIND`) but no layout template of it (no tile, default,
  AI frame or import landing); the front's rows are keyed by the FACE TYPE
  (`rowsKindOf` / `rowsKindFromCard`: `panelConfigFor`, `submittedRulesOf`,
  the form schema, hydration, the scan — never `kind === "planeswalker"`
  alone); a walker BACK's rows are a VIEW of `back_face.rules_text` (owner
  Q4, `lib/creator/back-walker-rows.ts`: nothing written on open, a changed
  row rewrites its line alone), with its Loyalty field; a remix of a
  walker-faced DFC keeps its front alone (owner Q10, `ownCardRemixFrame`);
  the crafted saves are `dfc-walker-open.test.ts`. A walker
  body dresses a planeswalker face only (`dfcFrontTypeError`,
  `resolveDfcBackFace`); a BATTLE's planeswalker back that names no body is
  refused (never a new legacy back) but where the battle already holds one
  as a legacy back (its stored back on an edit; in a remix the parent's,
  when the parent IS a battle and the sent back is that very back, its words
  folded: `DfcBackGateInput.parent`), which it keeps. The AI never designs a walker face and the Q3 move
  never adopts one (`DFC_NON_WALKER_FACE_TYPES`, owner Q10). The `spark`
  family (ORI's `originpwdfc`, `dfcIconFamilyFromEffects`) is a walker
  back's ALONE (owner Q3, `dfcFamilyFitsBack`): no spell or land back for it
  in `bodyFor`, the gate refuses it over another back
  (`DFC_SPARK_NEEDS_WALKER_BACK`), the creator's icon row offers it only with
  a planeswalker back, the save takes only `SAVED_DFC_ICON_FAMILY_VALUES`
  (`lib/cards/walker-faces.ts`: the six since the flag) and the AI jobs
  never (`DFC_NON_WALKER_ICON_FAMILIES`); every SAVE-side reader of the key
  goes through `isDfcIconFamily` (that list: the gate's `dfcFamilyOf`, the
  anatomy normalizer, the creator's `savedDfcIconOf`) — a stored "spark"
  over another back (a direct write) that an edit leaves alone reads as
  `arrows` at the gate, never a new refusal; what a face DRAWS reads
  `isDrawnDfcIconFamily` (`SAVABLE_DFC_ICON_FAMILY_VALUES`, every family a
  back body exists for — a test holds it to `bodyFor`; `faces.ts
  dfcIconOf`): that row draws the spark. Its glyphs draw RE-CUT onto print (owner Q7): the
  spark on a disc toned per colour key (`dfcicon/spark/<key>`, a pair's
  first colour, an artifact's `a`) and the walker back's planeswalker glyph
  at print's size (`dfcicon/planeswalker/print`) — the rider slot's
  `glyphKeys` (`DFC_ICON_PRINT_GLYPH_KEYS`), never Card Conjurer's own
  `spark` / `planeswalker`; a walker body's rider is
  `DFC_WALKER_ICON_RIDER` (the M15 rider 27.6 px up). A walker box's two
  heights are TWINS keyed by TEMPLATE (`lib/cards/walker-row-twins.ts`
  `WALKER_ROW_TWINS`, owner Q5; the creator's kind-keyed `ROW_DRESSES` is
  derived from it): the back gate moves a STORED back body onto the height
  its printed rows pick (`walkerRowCount` of the back's rules text, 4+ =
  tall) on every save — the ONE exception to "the stored body wins" — and
  only onto a twin published in the back's colour. A walker frame's rows may
  END above the rules slot (`loyaltyRows.rowsBottomPct`, owner Q6: the modal
  walker bodies stop at the flipside strip) — read through
  `loyaltyRowsRect` / `LoyaltyRowsInput.rowsBottomPct`; declare it only
  with BOTH renderers' row boxes reading `loyaltyRowsRect` (a test refuses a
  declaration until then).
  The transform bodies (5.1a: `m15dfcfront`, `m15dfcback`, `m15dfcbackleft`
  and the land pair) draw their icon rider, reverse P/T and colour dot from
  that `dfc` block — never from the `dfcIcon` switch (off for an absent
  key, which reads as `arrows`); a BACK body is never a card's own template
  (`templateRefusesKind`), and nothing on them is offered until each colour
  of the front AND the default back is ticked (after 5.3). A double-sided
  TOKEN (5.5 (c), owner Round 76) is no DFC body: two tokens back to back,
  its back another TOKEN template in the front's design (arch with arch,
  full-art with full-art) derived from the back's own words and text —
  a dress or height only where verified in its colour, as a new token's
  front (`tokenBackBodyFor`, `lib/creator/token-back.ts`; the vocabulary
  `lib/cards/token-faces.ts`) — through the same gate. The modal bodies
  (5.1b: `m15mdfcfront`, `m15mdfcback` and the land pair) draw the flipside
  strip's two TEXTS from that same block (`FrameProfile.flipside`,
  `lib/cards/flipside-strip.ts`: the other face's LAST type word + its cost
  or mana line, white on a front, dark on a back) — the housing, the ◀ and
  the strip are in the masters, painted in the master's OWN colour, and
  since 5.1c a two-colour card's strip takes the OTHER face's colour as
  the prints do, through the `mdfcStrip` overlay (`<template>/strip/<key>`:
  the masters' own tabs cut through CC's Flipside mask, keyed by
  `dfc.otherFace.stripKey` — `lib/cards/faces.ts` `stripKeyOf`: a letter,
  gold `m` for a two-colour spell, the land grey `l` for a two-colour land
  or a hybrid-dressed front — and drawn only when it differs from the
  master's own: a mono-colour card's bake is the master's bytes; never a
  master "fix"); the painted strip is a rules keep-out
  (`FlipsideSlots.keepOut` → `DrawnStats.strip`), and the transform
  front's reverse P/T digits are a rules FLOAT (`DrawnStats.reversePt` →
  `RulesLayoutInput.floats`, `endAlignedStatKeepOut`): the lines whose
  rows meet them break short of them, never a plain keep-out (the digits
  sit too far up the box for a size step to clear). Since 5.1d every DFC body
  with a printed legendary face declares the crown — `m15dfccrown` /
  `m15dfccrownright` / `m15mdfccrown`, the m15crown band CUT round the
  well or housing through CC's twin's alpha (never the twin's older flat
  art) — and the five spell faces the split pair masters (the prints split
  a BACK's rings and box over its gold bars too: MOM #43, MID #246), the
  modal front the hybrid dress as well; opt-in per card like m15's, the
  rider drawn after the crown; the land pair and the ▼ land back draw
  neither (no print). The DARK borderless bodies (5.7:
  `m15borderlessdfcfront` / `…dfcback` / `…mdfcfront` / `…mdfcback`) are
  PipGlyph's own masters (`scripts/build-dfc-borderless-frames.mjs`:
  m15borderless's with Card Conjurer's light DFC pieces grafted, moved onto
  print); `bodyFor`'s `look` makes a borderless front's back borderless
  (spell faces, the arrows only — a face with no borderless body is refused,
  never drawn on the other look), and an `inverted` borderless import lands
  there only once BOTH combos are verified, the bordered bodies until then. A back face's
  body and colour pass ONE gate on every save (5.2, `lib/cards/dfc-gate.ts`
  `resolveDfcBackFace`: the body is `bodyFor(layout, "back", type, family)`
  — the STORED one wins on an edit, re-derived only by `frame_anatomy.dfcIcon`,
  and so does the stored COLOUR (owner 2026-10-05: locked like the front's;
  a changed `back_face.color_identity` is refused, `DFC_BACK_COLOR_SET`, no
  preview skip) — verified per colour, `c` only with an Artifact word, a
  transform back with no cost; a public DFC needs both arts), and the FRONT its own
  (`dfcFrontTypeError`: a wave-1 face type on the body its type derives —
  the kind gate can't see it, a card on a front body IS the kind —
  `dfcFrontColorError`: `c` only with an Artifact word); the retired
  `back_card_id` is accepted only to CLEAR (its removal is 5.0c, after
  5.4); the 8 imported DFCs move onto the bodies only by their owner's
  click (`adoptDfcBodiesAction`, `lib/cards/dfc-adopt.ts`; onto the ONE
  layout the back's shape derives — a costed back is a modal card, onto
  the modal pair (5.1b) and never Transform; a cost-less LAND back is
  transform only with the printed sign of one, "(Transforms from …)" or
  "transform" on either face, else modal — `cards.layout` is never written
  before 5.4; a TRANSFORM land back goes colourless — that pair is verified
  on `c` alone — while the modal land back keeps the front's colour, one
  tint per colour).
  In the creator a Transform / Modal card has ONE Front face | Back face
  switch above every step (Face tabs, 5.14 part 1: `face-switch.tsx`, words
  from `SECOND_PART_WORDS`; a battle's back is optional, 5.5 (a); a saga is
  two-faced on the double-faced saga front `sagadfcfront`, 5.5 (b) — the
  Saga kind's own frame, `DfcProfile.saga`, picked on the Card step's Faces
  row, its back required; `dfcLayoutForCard` is the one "is this card
  double-faced" for a kind with a two-faced frame; a transform BACK that is
  an enchantment Saga — MOM's praetors, LCI #189 — wears `sagadfcback`, 5.5
  (b) PR 2, and one whose type words say Creature — FIN's summons —
  `sagacreaturedfcback`, 4.5d part B (asked first; it reads the back's
  SUPERTYPE too), each where it is published in the back's colour, else the
  body it derived before: `backBodyFor` in `lib/cards/dfc.ts` is the answer
  the gate, the creator and the import share) —
  the tab is the one source of "which face": each back field sits on the
  step of its front twin (`panels/back-face-panels.tsx`, `BACK_FIELD_STEP`
  in `lib/creator/face-tabs.ts`; the same `back_face.*` paths), the preview
  shows that face large with the other small and never turns by itself.
  A "still needed" link or a server error on a back field selects its tab
  as well as its step; one-faced cards render no switch.
  The four two-part kinds that are ONE picture — split, aftermath,
  adventure, flip — have the same switch in their own words (5.14 part 2,
  "Left half | Right half"): the second part's fields per step in
  `panels/second-part-panels.tsx` (`PART_FIELD_STEP`: its card type is on
  Identity, editable on an edit — it picks no frame; all nine type chips
  stay), a field the card NEVER DRAWS for the part HIDDEN WHILE EMPTY and
  shown whenever it holds a value (owner round 52, 2026-10-13;
  `lib/creator/second-part-fields.ts` reads "never drawn" from the profile
  — loyalty, defense, flavour and the artist credit on every second part,
  power / toughness without `secondFace.pt`, the art box without
  `secondFace.artSlot` — held to both renderers by
  `tests/unit/render/second-part-never-drawn.test.tsx`; once shown a field
  stays until Start over or another card, `use-second-part-fields.ts`; a
  hidden field is not rendered, its value stays in the form, so a save is
  unchanged; never a "show more" control — a stored or arriving value, or a
  server error, is what shows one),
  ONE preview with a ring on the part being edited (`part-outline.tsx`,
  boxes from the profile via `lib/creator/part-outline.ts`: creator chrome
  beside `CardPreview`, never inside it or any renderer), and a part with
  no picture of its own (adventure spell, flip side) is never asked for
  artwork. A save's payload is pinned to `origin/main`'s by
  `creator-face-tabs-payload.test.tsx` — a moved field keeps its path.
  A card on a DFC body (a back with a body: `bakedBackOf`, 5.3) bakes TWO
  PNGs + TWO thumbs — the back's `{id}.back.png` / `.back.thumb.webp`
  through `renderBackFace` in both bake paths, the four pointers in ONE
  write; a back failure fails the whole bake; a legacy back stays
  single-bake — `?face=back` serves it (png / pdf) and opens the page
  flipped (the client island only), `?faces=both` (png, 5.3c) serves BOTH
  faces side by side in ONE PNG — each half what `face=` serves, a
  transparent gutter between, the modal's default on a two-faced card,
  never a print variant or a JPEG (400) — the page is "Front // Back"
  (`cardPageName`), and the OG image stays the front.
  A two-faced TILE (5.15, owner 2026-10-12 — it replaces 5.3's "nothing
  moves on hover"): a card with a back PICTURE (`tileBackThumbOf` /
  `hasBackPicture`, `lib/cards/tile-faces.ts` — a stored back thumb beside
  the front's, portrait; the ONE answer for every surface) gets a labelled
  "2 faces" button, bottom-LEFT, 44 px tall, named "Show back / front face
  of <title>" (`components/cards/baked-card-flip.tsx`, inside
  `BakedCardThumbnail` — never a second implementation), and ALSO turns
  when a mouse rests on it for `HOVER_REST_MS` (333) — only under
  `(hover: hover) and (pointer: fine)`, never under
  `prefers-reduced-motion: reduce` (there the button cross-fades), back to
  the front when the pointer leaves; a click still opens the card. The
  rest starts with a real pointer MOVE on the tile — never on
  pointerenter: a browser fires that (and no pointermove) on whatever a
  wheel scroll or a page load slides under a still cursor, and the grid
  turned its cards while the reader only scrolled. The turning stage
  (`.tile-flip-stage`) takes NO pointer events: inside `CardHoverEffect`'s
  3D tilt a browser hit-tests by depth, and the faces took the button's
  clicks (never "fix" it by lifting the button with translateZ — its hit
  area then leaves its drawn box). The button is NEVER inside the tile's
  link or `role="button"` (5.17: a control in a control is invalid HTML,
  axe "nested-interactive"): every gallery-style tile is nested by ONE
  component, `CardTile` (`components/cards/card-tile.tsx`) — a one-faced
  tile's link wraps the picture as it always did; a two-faced tile's link
  (or My Cards' role="button") is an EMPTY element UNDER the picture,
  first child of `.card-hover-effect` (`CardHoverEffect`'s `under`; the
  very box the wrapping link was, focus ring included), the tilt's rotor
  takes no pointer events so the pointer falls through the picture to it,
  and the button alone is `pointer-events-auto` — keyboard order link →
  "2 faces" → what follows. The hover-rest is therefore heard on
  `.card-hover-effect` (native listeners), never on the picture. A
  `BakedCardThumbnail` draws the button only with `backFaceButton`, which
  `CardTile` alone sets: a new tile surface uses `CardTile`, never a
  hand-nested `Link` + `CardHoverEffect` + thumbnail
  (`card-tile-structure.test.tsx` scans for it). A pointermove "really
  moved" the mouse only against its last place ANYWHERE on the page — one
  passive document listener (`trackMouse`, `components/ui/real-mouse-move.ts`), never a
  place remembered per tile: WebKit sends a pointermove at the unchanged
  px on every wheel notch, and a mouse parked beside the grid turned the
  tiles that scrolled under it. The deck pop-up's picture
  link opens the face it shows (`?face=back`) and closing the pop-up
  returns the focus to the row that opened it — once more when a backdrop
  click is over (its mousedown blurs the row), and to the row that took
  its place when the entry is gone (removed, filtered away), never
  `<body>`. The back's 600 px thumb is mounted only
  on intent (the pointer moving on a tile that can hover-turn, the
  button's focus or press) — never at rest, never the HD PNG; a hover
  turns only once it has arrived, and a back that fails to load (removed
  by an edit after the list was built) leaves the front with no button.
  An older two-faced card with no back picture shows
  NOTHING, and neither does a card mid-save (pointers cleared: the live
  front, no button — `cardToPreviewData` carries no back). Where the
  picture is too small to turn (the deck list's rows, My Cards' list view,
  the pinned-cards picker) the same cards carry the `TwoFacesMark` text,
  and the deck pop-up a Front / Back switch (one face at a time).
  Imports follow the printing PER FACE (5.4; `dfcImportOf` in the mapper):
  a transform / modal printing lands on the bodies — the front body by the
  front's type, the back body by the back's type and the printing's family
  (`printed_dfc_icon` from `frame_effects`), the back's own colour (a land
  face colourless on the TRANSFORM land bodies, its mana's colour on the
  modal ones) — only when BOTH combos are verified
  (`lib/scryfall/dfc-import.ts`, `finalizeImportMatch`), else as before
  (standard frame + legacy back); a walker face imports the front alone
  (toast + a `dfc/walker` request row), a colourless face without an
  Artifact word on a TRANSFORM body and a devoid / snow dress keep today's
  landing (5.11, `dfc/colourless-face` / `dfc/devoid` / `dfc/snow`). The
  modal spell bodies' `c` is the SEE-THROUGH frame (5.11a, STX #6 Wandering
  Archaic: `scripts/build-mdfc-colourless-frames.mjs`), offered to a face
  with no Artifact word only once its `c` row is ticked at
  `SEE_THROUGH_COLORLESS_SINCE_LAYOUT_VERSION` or later — the older ticks
  verified the artifact stand-in (`seeThroughTickKeys`; every gate reads
  `colorlessFaceAllowed(template, face, verifiedKeys)`, the mapper and the
  references `colorlessFaceFits`). The AI deck remix of such an
  entry costs 2 credits (two pictures), priced at plan time
  (`lib/ai/remix-estimate.ts`, `/api/ai/remix-estimate` — the deck's owner
  only, behind the AI rate limit: it calls Scryfall) and shown in the
  estimate before anyone pays; the step reserves what the plan priced.
  The remix lands where the IMPORT lands: `remixFrameFor` finalizes the
  mapper's static landing with the database's verified combos through
  `finalizeImportMatch` (the function `/api/scryfall/named` runs), so a
  frame the registry names "once verified" (`onceVerified`,
  `landOnOnceVerified`: Vehicles on `m15vehicle`, M20+ tokens on the
  full-art design) is taken by a remix the day it is ticked — never read a
  mapped patch's `frame_template` for a landing without it, and never copy
  its rules.
  A remix of the user's OWN card (a deck entry's `card_id`, read before its
  printing) keeps the source's FRAME (owner 2026-10-13): its template with
  the stored anatomy switches (`storedAnatomyOf`; never the finish) where
  the save's own gates pass it — `ownCardRemixFrame`
  (`lib/ai/remix-mechanics.ts`: published in the card's colour, the kind
  gate — judged again on the NEW name before the art — a two-part frame
  with its second half, a double-faced body with its back on a verified
  body, priced 2 by the estimate through the same function) — else no
  template: the default landing, one face. A fallback, never a refused
  save after the art; a token's height still follows the saved text.
  A remix never SAVES a text on a frame that draws none (TODO 1.24): where
  both paths save, `remixSavedFrame` (`lib/creator/frame-resolve.ts`) takes
  a landing whose PROFILE is `textless` (`frameHidesRulesBoxText` — the
  renderers' flag and `hasRulesBoxText`; today the full-art token's two
  textless heights, the textless promo pair and the borderless textless
  frame, TODO 4.37) off it once the final text is known — a printing onto
  its landing with the textless frames read as unverified
  (`withoutTextlessFrames`, the registry's own stand-in, `text_stand_in`),
  an own token onto the 2014–19 arch its type words pick, else an own card
  onto the default landing, where the save's gates pass it
  (`ownCardTextStandIn`) — and leaves it where the card saves with no text
  or nothing else is published in the colour; `resolveGeneratedFrame`'s
  random pool and a frame it is asked for by name read the same test. The "M15 Textless" frames ARE textless
  profiles since layout v58 (the black-bordered textless promos, CC 'Magic
  Fest Promos') — the guard reads the flag; never test a template's name.
  An EMBLEM is never remixed (owner 2026-10-13; it prints its walker's
  name, and a remix renames each card by itself): left out at plan time —
  `remixableDeckItems` for an own emblem, a 0 in the estimate's
  `creditsByEntry` for a printed one; `emblems` in the estimate, one line
  in the dialog, no step, no charge — and an older plan's emblem step
  fails with `REMIX_EMBLEM_LEFT_OUT` before any AI call (an own one before
  the reserve: no ledger row).
  Owner-run scripts reach the app for such work through
  `POST /api/admin/storage-sweep` (cron bearer; `scripts/lib/app-endpoint.mjs`).
- Automatic re-bake (migration 0120, `docs/FRAMES.md` "Re-bakes after a
  deploy" + "Re-bake runbook"): `/api/cron/auto-rebake` (`vercel.json`,
  every 5 min, production only; `lib/cards/auto-rebake.ts`) re-bakes what a
  "sweep" bump or a null stamp left behind — `runRebakeBatch` scope `sweep`,
  ≤240 s per run, never without `NEXT_PUBLIC_BILLING_ENABLED`; idle = one
  head count below `latestSweepVersion()`. ONE lease (`render_sweep_state`, service-role only —
  it names unlisted cards; `lib/cards/sweep-lease.ts`) is shared with
  `POST /api/admin/rebake` (the script, which still works) and
  `/api/admin/rebake-marked`: a manual call makes the cron yield after its
  batch and parks the lease between calls; still busy after 2 min → 503 +
  Retry-After, never 409. A card failing 3 runs goes on the poison list
  (skipped until "Retry"; dropped once it no longer owes a re-bake); a run
  that dies (maxDuration, OOM) is detected by the next one, which strikes the
  batch it left in `in_flight`. A frame asset that won't load is an outage
  (no strike, a failing run) — a git/CDN one always; only a frames-bucket
  object can be one card's own: set aside, retried, struck from its 3rd run
  (`ASSET_STOP_RUNS`). The breaker (whole batch / 10 new failures /
  hung batch / batch query failing 3 runs / 2 dead runs / a run pushing the
  poison list past 50) pauses it and sends every admin a
  `render_sweep_paused` notification; `/admin/renders` = status + Pause /
  Resume / Retry. A migration that nulls stamps for a CODE fix ships with a
  sweep bump (or pause first): the old deployment's cron can re-bake them
  with the old code before the new deploy is live.
- Shadows (layout v74, TODO 3.5 / 3.25): a shadow or outline length on a
  profile is CARD-WIDTH px — `cardPx(n)` (n px of a
  750 px card, written in `cqw`), never a CSS px literal: the preview draws
  `cqw` natively, the bake through `bakeShadowCss` / `textShadowCopies` at
  its own width (a raw `cqw` reaching Satori is dropped). A shadow of two or
  more zero-blur layers (`OUTLINE_SHADOW`, `ON_ART_OUTLINE`) is drawn by the
  bake as offset COPIES of its text (librsvg keeps a merged filter's last
  layer only — a one-sided shadow) and belongs to its TEXT in both
  renderers (`shadowDrawsAsCopies`: `bandTextStyle` sets it on the name /
  type line, never the band); never put `textShadow: undefined` in a Satori
  style (it throws) — drop the key.
- The art's zoom (layout v51): a Satori `transform-origin` built from a
  number goes through `satoriTransformOrigin()` (`lib/render/card-image.tsx`)
  — Satori drops a ZERO component (`0%`) and zooms about the centre on that
  axis; `left` / `top` are read as 0. `docs/FRAMES.md` "Art under and around
  the frame".
- ONE card corner (layout v31, TODO 3.26): `lib/cards/card-corner.ts`
  (`CARD_CORNER_OF_SHORT_SIDE` 0.043 of the SHORT side — 64.5 px at HD in
  both orientations, never `Math.round`ed; no imports). The bake cuts it
  into the PNG's alpha (`applyCardCornerMask` via `renderPng`'s
  `cornerRadiusPx`), so every stored bake, thumb and OG image is ROUND;
  display boxes use `.card-corners` / `.card-corners-landscape`
  (`cardCornersClass()`, only on an exact 5:7 / 7:5 box) — never a fixed px
  or `rounded-*` radius on a card image. Print always passes
  `corners: "square"` (PDF card + sheets, the Pro deck export's
  `corners=square`): the round render squared again, each corner in the
  border's colour from `lib/frames/square-corners.ts` (#000, #101015 on a
  ring, or the art/design) — a test holds that table to every master.
  `/api/cards/[id]/png` defaults to SQUARE (old links, stale export tabs);
  the download modal asks `corners=round` or `square` by name, a free
  Square is the stored round bake squared with the same fills, and
  `corners` is in the ETag. The CC importer cuts masters at the constant;
  the allow-listed MSE masters are normalised by Phase B
  (`scripts/lib/frame-corners.mjs`, run by the builders too) — `docs/FRAMES.md`.
- PRINT exports (TODO 6.10 / 6.1a / 6.1b / 6.15 / 6.1): the PDF (card + sheets),
  the 800 ppi / 1/8″ bleed PNGs (`?ppi=800`, `?bleed=1`), MakePlayingCards'
  file (`?bleed=mpc` — MPC's own bleed per axis, `MPC_BLEED_IN`, always
  portrait; the MPC ZIP image size) and the Pro
  exports' 600 ppi print render (`?print=1` — every deck/selection PDF card
  and HD ZIP image, `exportCardHref` in `lib/decks/export-client.ts`) render
  through `lib/render/card-print.ts` — Satori draws the HD layout WITHOUT the art
  (`renderCardImage` `printLayer`, CardImage `omitArt`; `outputWidth`
  re-renders the vectors at 800 ppi) and sharp composites the ORIGINAL art
  under it with the same fit (the boxes come from Satori's `onNodeDetected`),
  then squares it; the bleed extends each edge by `EDGE_CONTRACTS`
  (`lib/frames/edge-contract.ts`). Always live and square (the images PNG
  only); the bleed and `print=1` follow the clean download, 800 ppi
  `PRINT_800_PPI_PAID_ONLY` (`lib/cards/print-export.ts`). Never route a
  stored bake, thumb or OG image through it. Every print surface (My Cards'
  selection, the deck export, the download modal's PDF tab) shares the sheet
  options UI (`components/cards/print-sheet-options.tsx`) and the remembered
  settings (`lib/cards/print-selection.ts`); a card PDF link is built by
  `lib/cards/card-pdf-link.ts`.
- ONE M15-era display size (layout v32, TODO 4.20): the family
  (`M15_FAMILY_TEMPLATES`, `lib/cards/m15-family.ts`; v32's scope is the
  frozen literal in `layout-version.ts`) prints names, type lines, pips and
  the set symbol at the constants in `lib/cards/typography.ts`
  (`TITLE_SIZE_PCT`, `TYPE_SIZE_PCT`, `COST_DISC_PCT`, `SET_SYMBOL_BOX_PCT`…)
  — never a profile literal. The 36 CC-framed M15 profiles' cost row is ONE
  spread, `CC_M15_COST` (layout v61: `CC_M15_COST_DISC_PCT` 70 px, the
  2023+ prints' place, `costDx` a translate that never moves the name's
  room); the walkers take the 70 px disc and their own `costDx` (place
  kept); flip, aftermath and the MSE showcases keep 72.75. A slot with `fit: "measured"` takes its size,
  text (ONE "…" past the 5 pt floor) and width from `fitTitleBand` /
  `fitTypeLineBand` in BOTH renderers (bake: `measuredLinePx`; preview: the
  HD bake's px); `TextSlot.dy` moves the text only; the set symbol's size and
  drawn width come from `setSymbolSize()` (the ink fit only with the
  code-owned `setSymbolFit: "ink"`; a Keyrune glyph of a set in
  `lib/cards/set-symbol-prints.ts` draws at that set's PRINTED size, v36 —
  keyline-inclusive boxes, so a `setSymbolKeyline` bar fits ink + ring;
  never past CC's 0.12 W but the core-set pills `SET_SYMBOL_PRINTED_PAST_CAP`,
  which a symbolRect never shrinks; adding or re-measuring a set is a bump;
  the full-art basics' "ink-box" never reads the table). Frames outside the
  family keep the old paths byte-for-byte — bringing one in is its own
  layout bump (`docs/FRAMES.md`).
- The landscape pair (layout v43, TODO 4.21b): `split` and `battle` are Card
  Conjurer masters in the bucket at 2100 × 1500 — the importer's
  `orientation: "landscape"` recipes (split turned a quarter turn clockwise
  with no resample, battle downscaled once). A recipe's `shift` moves whole
  blocks onto the prints through FLAT zones only (`shiftBlocksRgba8` throws
  otherwise; `SPLIT_HALF_RECUT`, `BATTLE_BLOCK_RECUT`), and the profile
  writes its rects in the PACK's px and rides the moves (`SPLIT_RECUT_PX`,
  `BATTLE_LOWER_RECUT_PX`; a unit test holds recipe and profile together).
  What no block reaches on the battle is re-cut after the shift (layout
  v45, TODO 4.21d, the recipe's `printRecut`): the bars' paper stretched
  right (`recutColumns`, `BATTLE_RIGHT_RECUT` — it throws unless the
  window columns it covers are one colour a row), the shield set 12 px
  right through the pack's Defense mask, source-over (`BATTLE_SHIELD.dx`),
  the icon's rings REDRAWN at the prints' radii (`BATTLE_ICON_RECUT`:
  flat geometry, said so in provenance); the slots ride
  `BATTLE_TOP_RECUT_PX` / `BATTLE_RIGHT_RECUT_PX` — the name moves up
  with its pill, the cost keeps the prints' rows (`costDy`). The bump is
  `BATTLE_RECUT_LAYOUT_VERSION`.
  Battle is in the M15 family through `displayPct(…, "landscape")`; split
  is NOT — a half prints smaller (`SPLIT_*` in `lib/cards/typography.ts`,
  `setSymbolFit: "ink-height"`) — yet both its halves are `fit: "measured"`
  (an unturned second face is fitted as a front band is). The battle's
  defense is the value alone in the shield the MASTER paints
  (`StatSlot.paintedRect`: a rules keep-out on every battle; never a drawn
  badge), and both print the artist credit down the left border
  (`FrameProfile.footerTurn`, both renderers through `unturnedRect`; the
  collector line there is 4.9d's). The split's half masks and the battle's
  Defense mask are importer inputs, never published. `docs/FRAMES.md` "The
  landscape layouts".
  On every card display that is not a reading surface a split or battle
  stands UPRIGHT (owner 2026-11-30): turned 90° anticlockwise as print
  turns it (the PDFs' and MPC's direction) — ONE geometry, `.card-upright`
  / `components/cards/upright-card.tsx`: CardTile always
  (BakedCardThumbnail `upright`, a battle's flip `frontUpright`), the deck
  fans, the sample hand, the home hero pair and the featured creators'
  fan, list rows' pictures (`RowCardImage`), Stacks with an aria-hidden
  name label on the pile's strip; the deck share image's fan turns a thumb
  wider than tall (`fetchImageAsDataUri` `portrait`). READING surfaces
  keep it sideways and whole (the deck pop-up, the preview pane, the
  creator); the card page opens sideways with a Rotate toggle
  (aria-pressed, read from the face SHOWN — `shownFaceIsLandscape`; a
  battle's portrait back has none). Every caller is listed in
  `landscape-upright-tiles.test.tsx` (the admin tools are its exceptions).
  Display only: never the bake, the OG image or a stored row; a landscape
  thumb is 600 px on its SHORT side (840 × 600).
- The Room frame (`room`; TODO 4.27): Duskmourn's two-door enchantment,
  LANDSCAPE — two door bodies (name bar + cost, text box) under ONE picture,
  ONE type bar across the card ("Enchantment — Room", white on a
  TRANSLUCENT dark face the art runs under) and a translucent reminder band
  where the unlock reminder prints once. Masters: OUR OWN derivation of the
  published `split` masters (`scripts/build-room-frames.mjs`, numbers
  `scripts/lib/room-2024.mjs`; bucket only): split's halves moved onto
  print, one window across the gutter, split's type-bar ends joined, the
  bar's and the band's faces flat greys at a per-row alpha fitted on print.
  Profile `ROOM`: the right door is `secondFace` (rotation 0) with NO art and
  `sharedType` — both renderers draw the front's type line alone, and the
  door's type is the left door's, derived at every save (`sharedTypeLineOf`,
  `lib/creator/shared-type-line.ts`; its tab shows no type fields) — never a
  value of its own; the band is `FrameProfile.reminderBand`, the FRAME's
  words (`ROOM_REMINDER_TEXT`, `lib/cards/room.ts`) through the one rules
  layout (`reminderBandLayout`, every line centred) — never a door's rules
  text: every view of a printing on the frame drops the reminder Scryfall
  repeats under each door (`withRoomDoorTexts`: `finalizeImportMatch` on the
  Room landing, `/admin/frame-compare` and the scorer's
  `buildFrameComparePayload`; the deck remix finalizes a Room first). Kind
  `room`: an enchantment, EXCLUSIVE (`TREATMENT_KINDS.room`; the save's gate
  takes an enchantment alone, `LAYOUT_FRAME_CARD_TYPES.room`), "Left door |
  Right door". Each door in its own colour through `partColorSeam` (the
  gutter, 1096 px; a two-colour Room's colour is both doors', M2, its first
  door's on `firstPartColor`) — an EXACT seam (`PartColorSeam.exact`): it
  crosses the translucent bar and band, so the halves meet with no overlap
  (the 1 px `FRAME_SPLIT_OVERLAP_PX` / masks' `SPLIT_OVERLAP` doubled that
  column's alpha: a dark line) — the bake's whole-px cut, the preview's
  complementary hard-stop masks (`frameSplitHalfStyles`), crisp rects in
  both finish masks (`seamCut`); never give a seam over translucent pixels
  an overlap. Landscape everywhere through `LANDSCAPE_TEMPLATES`; its mana
  value the doors' sum (CR 709.4) on the card page, the deck views and the
  play exports — ONE list, `SPLIT_MANA_VALUE_TEMPLATES`
  (`lib/cards/part-mana-value.ts`). Short of the frame verified in its
  first door's colour the import is main's EXACTLY, match and chooser
  included: the mapper records what main wrote (`printed_room_fallback`,
  `frameMatchFromScryfall(card, { roomAsBefore: true })`) and the fallback
  finalizes that patch (`roomMainPatch`) —
  `tests/unit/scryfall/room-fallback-main.test.ts` holds every path to a
  recording on main; the printings grid finalizes a Room (and a Prepare or
  Omen creature, a split / aftermath card in each half's colour) as the import
  does. An ADDITION: no bump, no sweep. `docs/FRAMES.md` "The Room frame
  (4.27)".
- ONE rules layout (layout v33, TODO 3.29): `lib/cards/rules-layout.ts`
  decides the size (the even HD-px ladder `RULES_SIZE_PX` 76 / 68 / 64 → 42;
  profiles use `rulesPxToPct(RULES_SIZE_PX.*)`, never a pt literal), every
  line break (MPlantin's real advances, `lib/cards/rules-metrics.ts`, checked
  at BOTH the 750 and HD bakes, no safety factor; a lone " —" breaks with its
  word) and every position (0.98 em pitch, 24 HD px between abilities,
  12 before a "•" mode, whose wrapped lines HANG where its first word
  starts — `hangIndentPx`, never spree's "+"; 29 + 4 + 28 around the flavor
  bar, 96 % of the column with faded ends, ONE SVG in both renderers,
  `lib/cards/flavor-bar.ts` — layout v74, TODO 3.16 / 3.19) of rules,
  flavor, walker rows and the saga rail; the token height rule measures
  modes as plain paragraphs (`bulletModes: "plain"`, its answers held to
  the pre-v74 layout's). Both renderers only DRAW its lines (`rulesDraw` → `RulesBox` /
  `RulesBoxBake`, `RulesLines*`: nowrap rows, word gaps as `marginLeft`, each
  preview word at its ceiled `wordWidthPx`) — never a box that wraps. An
  inline pip is a 0.785 em disc centred 0.334 em above the baseline (on the
  capitals, v36), drawn at the layout's `pipTopPx` in a run the line box tall
  — never centred by flexbox — and FLAT on every symbol style (v49: the
  shadow is the cost row's alone); a LARGE pip — a hybrid, a twobrid, a
  Phyrexian and a two-colour Phyrexian symbol (`isLargePip`, v53) — sits on
  the prints' larger disc on the same centre: ×1.28 in rules text on every
  frame, and in a cost the symbol style's `largePipScale` (×1.2; 85 px
  beside 66 on the 2003 frame) (`pipScale` in `lib/cards/mana-gem.ts`, read
  with the style of the PLACE — the frame's for a cost, `inlineSymbolStyle`'s
  for text — the ONE answer the layout's `pipWidthPx` / `pipTopOf`, `costRowTerms`, the
  detached cost's `manaCostWidthPct` — v52: a name's room before a
  `costRect` cost counts each pip's own disc — and both renderers read; a
  new measure of a cost row reads it too, never a disc per pip). WHAT a pip
  is — the prints' untap, Phyrexian, two-colour
  Phyrexian, snow (an SVG flake) and disc-less energy since v49 — is
  `manaGemSpec` alone (`docs/FRAMES.md` "Symbols as printed").
  `TextSlot.padPx` pads past any textbox border the rect holds (split).
  Keep-outs = the stat badges the card DRAWS (`statKeepOuts`; plate ink in
  `lib/cards/plate-ink.ts` — a new or replaced plate needs
  `scripts/measure-plate-ink.mjs` + the test's `MEASURED_ON`), judged glyph
  by glyph. Walkers ≤ `walkerSizePct`, row anatomy at `LOYALTY_ROW_SIZE_PX`;
  the saga's rail (4.21c) is `lib/cards/saga-rail.ts` — the reminder block
  (its fixed box, its lines out of the fold's corner, `intro.keepOuts`; one
  the box can't hold at the floor outgrows it into the chapters' column,
  the rows under it — never a clip while the rows can give way), rows sized
  by the walkers' `contentRowsAt` (never shorter than their badge stack;
  stacks that cannot fit — alone, or beside the text at the floor — become
  the combined marker before any text clips; past the floor a row keeps
  its badge, `rowFractionsPastFloor`), the reminder ONE paragraph,
  badges and dividers as frame pieces under the finishes.
  `tests/unit/render/rules-no-clip.test.tsx` holds real bakes to the layout.
- Tokens (layout v34, TODO 4.49 + 3b.15): a token's card types are WORDS in
  `supertype` (Creature / Artifact / Enchantment / Legendary, printed order,
  `withSupertypeWord`; none = a Copy's bare "Token"); `buildTypeLine` prints
  "Token" first on every template. P/T: `showsPowerToughness(type, subtypes,
  supertype)` for inputs and the AI (a token needs Creature or a Vehicle /
  Spacecraft subtype), `printsPowerToughness` in both renderers (keeps a
  stored word-less token's P/T; 0128 gave them "Creature" + a null stamp,
  and gave it to P/T tokens saying Artifact / Enchantment without Creature
  or a Vehicle / Spacecraft subtype; `formSupertypeOf` reads the same word).
  The Artifact word picks `m15tokenartifact` (`typeWordFrameFor`; no
  "Artifact Token" chip); new tokens AND a token's remix save as common
  (creator AND AI jobs), chips hidden. `m15token` / `m15tokenartifact` = the
  2014–19 arch prints only (M20+ = 4.48): masters RE-CUT 8 px onto the prints
  (`TOKEN_TEXTLESS_RECUT` in the CC importer; the profile rides it through
  `TOKEN_RECUT_PX`), P/T on M15's plates, type line left from 8.54 %W, own
  `symbolRect` centred on the moved pill; on all four arch frames (4.53,
  layout v59) the name is GOLD in small caps SYNTHESIZED from Beleren Bold
  (`TextSlot.smallCaps`, `lib/cards/small-caps.ts`: runs with explicit
  widths on the row's bottom in both renderers — never a flex baseline,
  never the engine's own run box; no font file) and the art slot is the
  masters' window + 7.6's overscan (`TOKEN_ART_SLOT` /
  `TOKEN_WIDE_ART_SLOT`, the see-through `c` its own). `m15tokentext` /
  `m15tokenartifacttext` (4.49 (b)) = the same arch with a text box (CC
  'Regular (Bordered M15)' re-cut 64 px down onto the prints,
  `TOKEN_REGULAR_RECUT` — its own band, symbol and type band from CC's
  (`TOKEN_CC_*`), never M15TOKEN's re-cut ones); `rules.alignSingleLine:
  "center"` centres ONE rules line (the layout places it, both renderers
  draw its indent). The text box FOLLOWS THE TEXT (owner decision 5):
  `textBoxFrameFor` / `tokenFrameFor` on `hasRulesBoxText` (the renderers'
  test) — the creator (`followTokenTextBox`: automatic until a Variations
  pick, which sticks, as does a stored frame that disagrees with its text),
  the registry (unverified → `TEXT_BOX_TOKEN_FALLBACK`), `resolveGeneratedFrame` and the
  remix (`autoTokenTextBoxFrame`); 0129 moved stored non-land, non-preview
  cards with text off the textless pair (null stamp, no bump). The textless pair's
  scrim is ONLY the fallback for text left on them. The arch's TALL box
  (4.55: `m15tokentall` / `m15tokenartifacttall`, PipGlyph's own cut of the
  published text-box masters — `scripts/build-token-tall-frames.mjs`, the
  pill / box top / window edge 238 px up, `TOKEN_TALL_UP_PX` held to the
  recipe) makes the arch three heights like the full-art design
  (`ARCH_TOKEN_TEMPLATES`, `tokenHeightForText(text, "arch")` against the
  arch's own regular box, through `tokenFrameFor` in every writer); where it
  isn't verified in the colour the regular box STANDS IN
  (`archTallStandIn`), never the textless scrim; its import stays pinned
  (`TALL_BOX_TOKEN_PINS`, rule `token/tall-box`: nearest the regular box,
  exact on the tall box once verified — the SOI Clue's 39 characters print
  tall, so never the text rule). A
  later bump whose slots move on fewer templates than its bakes change on
  lists them in `VERIFICATION_TEMPLATE_SCOPES`; legacy ticks
  are judged at `LEGACY_TICK_LAYOUT_VERSION` (33) (`docs/FRAMES.md`
  "Tokens"). M20+ tokens (4.48 / 4.50) = six NEW templates `m20token` /
  `m20tokentext` / `m20tokentall` + `m20tokenartifact…` (CC's 'Textless' —
  re-cut 5 px, `M20_TOKEN_TEXTLESS_RECUT` — 'Short' and 'Tall' packs; never
  CC's 'Regular'; the importer's `finish` composites darken the colourless
  and artifact type pills to the prints and make every type pill solid, and
  the artifact name pill slate and solid): the textless height is 3.24's
  `textless` with `textlessTypeLine`; the height follows the text
  (`tokenHeightForText`, `lib/cards/token-height.ts`: the regular box down
  to 72 px — the import's rule too; `tokenFrameFor` applies it for the
  pickers, AI jobs and remix); `token/m20` is exact on them once verified
  (`onceVerified` + `exactOnceVerified` → `FrameMatch.onceVerifiedMatch`,
  applied by `withVerification`; `borderless/token` names them too, still
  nearest). The tall box squeezes its paragraph gaps before its size steps
  down (`TextSlot.paragraphGapMinPx`, that box only). A NEW token starts on
  the full-art design only where its template/colour is VERIFIED, else on
  round 11's arch ("Token (2014–2019)") — re-applied when a colour is
  picked after the type, until a frame pick (`defaultTokenFrameIn`) — and
  its height follows the text until a Variations pick
  (`lib/creator/token-frame-auto.ts`, wired into the form's round-11 effect;
  `docs/FRAMES.md` "Full-art tokens"). Its crown and two-colour split are
  ADDITIONS (4.48's last pieces): CC's floating crown band
  (`M20_TOKEN_CROWN`, `tokens: true` — a crown a Legendary token qualifies
  for, `qualifiesForCrown(facts, tokens)`) and `<pair>` masters whose P/T is
  the grey `c` plate (`FrameProfile.twoColorPlate`). The 2014–19 arch's crown
  (4.53b, an ADDITION) is ONE gold band on all six arch entries
  (`ARCH_TOKEN_CROWN`, `m15tokencrown/m`, `tokens: true`, every colour key
  mapped to `m` — print's arch crown is gold whatever the colour; never a band
  per colour, never a pair): PipGlyph's own TONE of the published
  `m20tokencrown/m` onto print's deeper gold
  (`scripts/build-token-arch-crown.mjs`, the numbers in
  `scripts/lib/token-arch-crown.mjs`; bucket only), its place the band's as
  drawn. A legendary token printed WITHOUT a crown (every one before
  Dominaria) imports with the switch OFF (`crownSwitchFromPrinting` judges
  tokens as crowned: both token designs draw one) — never the new-card
  default. `docs/FRAMES.md` "The arch token's crown (4.53b)". The Nyx
  dress (4.51, an ADDITION): six more STORED templates `m20tokennyx…` /
  `m20tokenartifactnyx…` — the starfield in the NAME PILL only, PipGlyph's
  composite over the published masters (`scripts/build-token-nyx.mjs`;
  never a CC file), keys w u b r g c m, no pairs — an enchantment dress
  (`ENCHANTMENT_DRESSES` `token` bases; the token kind's alone): the height
  and the Artifact word keep it (`m20TokenTemplate(height, artifact, nyx)`),
  a NEW Enchantment token starts on (and follows onto) it where verified —
  in ONE colour only (owner Round 74, `followsTokenNyxDressIn`: a
  two-colour token keeps 4.48's split; picked by hand it wears gold `m`) —
  a stored one keeps its frame; the import names it once verified and, until then, the plain
  template where that is (`FrameMatch.onceVerifiedFallback`, applied by
  `withVerification` only). `docs/FRAMES.md` "The full-art token's Nyx
  dress".
- The type line (layout v50, TODO 1.20): `supertype` holds every word left
  of the dash but the card type's own (the importer's rule, 1.3) and
  `typeLineWords` / `buildTypeLine` (`lib/cards/card-display.ts`) put the
  card type back in PRINTED order at build time — Basic, Legendary, Ongoing,
  Snow, World, Host / Elite, Kindred / Tribal, Enchantment, Artifact, Land,
  Planeswalker, Creature ("Legendary Enchantment Creature", "Enchantment
  Land", "Land Creature"); Instant / Sorcery / Battle print last; a word the
  order doesn't know stays where it was typed and nothing moves across it.
  Never store the order, never build a type line by hand. A face whose words
  say Creature shows and prints a P/T whatever its card type (Dryad Arbor: a
  land with "Creature"; `showsPowerToughness`), never an emblem. The table
  and its Scryfall sample are `tests/unit/cards/type-line-order.test.ts`;
  changing the order is a layout bump (`v50FaceChanged` is frozen).
  That BUILT line is what prints while `cards.printed_types` is NULL (every
  card saved before TODO 3b.16 / migration 0137, AI cards, nearly every
  import). The creator's Types field (`components/creator/types-field.tsx`,
  pre-filled with the built line) lets the maker reorder the words, type
  round the card type's word or remove it: `printed_types` (a second face:
  `back_face.printed_types`) then holds the words AS TYPED and
  `typeLineWords` prints them unordered ("" = emptied: the subtypes alone, no
  dash) — stored only when it differs from the built line
  (`resolvePrintedTypes`, `lib/cards/type-line-field.ts`). It is DISPLAY
  only: what a card IS reads `card_type` (frame, P/T inputs, hubs, stats, AI
  lint) and `supertype`, which the field writes as the typed words minus the
  card type's own (`supertypeFromTypes`) — never read `printed_types` to
  decide behaviour, never write it without the helpers. A token's "Token" is
  a fixed prefix outside it; an emblem never has one. On an edit / remix the
  field changes the printed words ONLY (`supertype` stays locked). Each word
  of a type-line part is capitalised by `printTypography(…, "type")`
  (`capitalizeTypeWords`: the Types field, supertype and subtypes). A DASH
  typed in the field moves the words after it to Subtypes on blur
  (`splitTypedDash`; the card draws the dash itself — not on an edit, whose
  subtypes are locked), and a card-type change swaps the old type's word in
  a typed line for the new one (`typesAfterCardTypeChange`). The type line an
  IMPORT writes stands as written (4.53b's check): `handleScryfallImport`
  holds it per face (`useWrittenTypesHold`) and the Types-field sync skips
  exactly that state, once — a printing whose `supertype` holds a word its
  line doesn't print (T2XM #28 / TCM2 #15's "Legendary",
  `legendaryTokenSupertype`) lost it to the re-read and saved crownless. The
  words such a line leaves out on purpose (`wordsLineLeavesOut`, remembered
  from the hold) stay out of the line and on the card through every later sync
  (a type word on / off, the Legendary chip, a Types-field edit, a card-type
  change); they stop being left out when typed into the line and are forgotten
  with the text. A card with no such word syncs exactly as before. The bake's
  reads go through `selectBakeColumns` (`lib/cards/bake-select.ts`: the same
  read without `printed_types` on a database 0137 has not reached — remove
  it once 0137 is on production and dev).
- Emblems (TODO 4.52 + 6.23, migration 0130): `card_type` 'emblem' and the
  `emblem` kind, reached ONLY through the token kind's Emblem choice
  (`KIND_PICKER_KINDS` leaves it out of the kind chips; `kindPickerChip`
  lights Token). The kind wears the `emblem` frame alone and the frame
  dresses nothing else (`templateRefusesKind` both ways, so the server's
  kind gate too); every save is colourless with no cost, supertype or stats
  (`withEmblemShape` / `withEmblemUpdateShape`, `lib/cards/emblem.ts`), new
  ones common, rarity chips hidden (`kindHidesRarity`); `buildTypeLine`
  prints "Emblem" (+ " — subtype"). The frame is CC's one master in every
  colour key (only `c` is referenced), its name pill, silver, type pill
  and text box toned onto the prints (`EMBLEM_TONES`) and its spark's
  centre ray bridged over above the art (`EMBLEM_RAY_BRIDGE`, CC
  importer); its art window is
  Scryfall's emblem `art_crop` box EXACTLY (a crop of the printed card, at
  the prints' scale — never grown), CC's tall artBounds the `underFrameArt`
  layer the spark's 80 % tail shows. Its page and new slug say "Emblem"
  (`cardPageName`: "Kaito, Cunning Infiltrator Emblem", …-emblem, like
  Scryfall) while the card prints the walker's name. Imports: "Emblem"
  is the emblem card type (title minus " Emblem", subtype only on the
  2014–19 look / AFR); registry `emblem/m20` exact, `emblem/2014-19` /
  `emblem/old-frame` nearest, `emblem/one-off` unsupported. Emblems stay out
  of the AI's design types AND its output enum (`designedCardsSchema`: a
  fill may only PIN one); the lint errors on an emblem's cost or colour.
  An emblem names no rarity on its card page (`cardTypeHasRarity`).
- Dungeons (TODO 4.86, migrations 0220 + 0221): `card_type` 'dungeon' and the
  `dungeon` kind (its own chip, exclusive: the `dungeon` frame alone, both
  ways), saved like an emblem (`withEmblemShape`: colourless, no cost,
  supertype or stats; common, chips hidden; no rarity named). Its ROOMS are
  the one `rules_text` in Oracle's shape — `Name — effect (Leads to: A, B)`,
  one line per room, the last with no "Leads to" (no `face_content`), and an
  optional ENTRY LINE first (PR 4: the first non-blank line, with no spaced
  dash or "Leads to" and a line after it — `dungeonEntryOf`; Undercity's
  band; a writer closes a dash-less first room with " —") — read
  ONLY through `lib/cards/dungeon.ts` (`dungeonMap`: levels, the stretched
  room, spans, doors and the typed problems; the caps 4 a level / 12 rooms /
  8 levels and the 2-cell door rule, measured). The creator's ROOM EDITOR
  (PR 2: `components/creator/panels/dungeon-room-editor.tsx`, its data
  `lib/creator/dungeon-rooms.ts`) is a VIEW of that one text, as the
  station's tier editor is — the levels `dungeonMap`'s, each room's links
  checkboxes (one the map can't draw `aria-disabled`, its reason in its
  name), a change rewriting only its rooms' lines (a removal says what it
  re-wired: `dungeonRewiring`, a polite status), the plain text one fold
  away. ONE typography rule for a room, editor and server alike
  (`dungeonRulesTypography` over `mapDungeonRooms`): its name set as a NAME
  (never a list bullet; "--" an unspaced dash), its effect as rules text,
  every link following a name it sets; an edit sets only the BOXES it
  changed (a name, an effect — each against the stored card,
  `dungeonKeptBoxesOf`). A typed name takes a link to a name no room had
  only when its box is left (`commitDungeonRoom`); the text keeps a room's
  last name of its own while its box is empty or another room's
  (`dungeonTextNames`), and the save waits meanwhile, on that box
  (`dungeonNameGaps`; the doc is the form's, `createDungeonDraftStore`).
  Both renderers only draw
  `lib/cards/dungeon-layout.ts` (one size for every room, the walls ONE
  inline SVG with a fixed vector grain, `lib/cards/dungeon-art.ts`; the
  entry line's band moves the map's top — `DungeonLayout.entry.mapTop`, ONE
  measurement — and a room whose two-line row is under 200 px is set
  "Name  effect" on one line where it fits, a LAYOUT decision, never the
  text: layout v82, a sweep scoped to `dungeon`) through the station's contract. The
  stone is FRAME data, `frame_style.dungeonTone` (stone c, slate u, moss g,
  amethyst b: the master, its floor and the `frame_reviews` tick —
  `dungeonMasterKey` / `dungeonGateColors`), never the card's colour.
  `buildTypeLine` says "Dungeon"; the card prints no type line. No AI on a
  dungeon (Q10). IN A DECK it is LISTED, never COUNTED (Q9, PR 5, migration
  0221; CR 309.2): it joins through every way a card joins (v1's
  `cardCanJoinDeck` is gone) and lands on a board of its own, `dungeon`
  ("Dungeons", `DUNGEON_BOARD`) — the DATABASE decides that on every write
  (`route_deck_entry_dungeon`: a dungeon card, or with no card a PRINTING —
  `scryfall_id` set — whose type line starts with "Dungeon", goes there
  whatever was asked; a card-brought line's copied type line is never read;
  a known other card asked there goes to `main`; a MOVE across the line is
  refused `dungeon_board_only`; one copy, never a cover pick). A card's
  type change INTO or OUT OF dungeon is REFUSED while a deck of ANOTHER
  person links it (`cards_guard_dungeon_type_change`,
  `dungeon_in_others_decks` → the save's typed `DUNGEON_IN_OTHERS_DECKS`
  refusal, `dungeonInOthersDecksMessage` — WHETHER, never how many, in the
  database's message or the app's: other people's decks include PRIVATE
  ones, owner 2026-12-19) — never a move in someone else's deck; in the MAKER's own decks the entries move
  (`cards_move_dungeon_entries`, out of the dungeons onto `main`) and the
  save says which (`UpdateCardSuccess.dungeonDeckMoves` → one toast,
  `dungeonDeckMovesMessage`). A card that crossed while on two boards of one
  deck leaves two dungeon lines (never merged by a trigger: that would write
  remove history); they count nothing and are listed once — the owner
  removes one. `lib/decks/deck-dungeons.ts` is the app's mirror (the add
  box's and the import's board, `importBoardOf`; a link never across the
  line, `dungeonLinkError`; 0220's `dungeon_not_in_decks` and 0221's
  `dungeon_board_only` in words, `dungeonDeckWriteError`) — never a second
  rule. The owner's writes leave a dungeon line out BEFORE the write and
  name it (`updateDeckEntriesAction`'s `kept` / `note`, a version restore's
  `plan.kept`, the cover picks; a client may never ask for the dungeons'
  board — the schemas take `PLACEABLE_BOARD_VALUES`), so one dungeon never
  fails a batch. An undo of a dungeons' line is staged where the commit
  routes its printing and links its card FIRST (`stagedLineKeys`, the
  database then routes it). Customize on a dungeons' line (a printing, no
  card) is offered only once the dungeon frame is published in ANY stone
  (`dungeonFramePublished`, `lib/decks/dungeon-customize.ts`: the creator
  moves an import onto a published stone, and with none can't save it) —
  `entryCustomizable` reads the owner's page's mark, `markDungeonCustomize`
  over the VERIFIED LIST alone, read only for a deck with such a line, an
  unread list marking nothing; no Scryfall call for Customize (the page's
  streamed Tokens & emblems batch is main's). Bulk Customize skips it in
  words before a charge (`dungeonCustomizeRefusal`: that rule, then a
  planned import that is no dungeon) and is STRICTER than one Customize: it
  goes through #921's remix rule, so a printing whose OWN stone isn't
  published is skipped ("The dungeon frame isn't published in <stone>
  yet.") where the creator would move it onto another stone. A dungeon's
  own Scryfall parts are its fellow dungeons, never dungeons it ventures
  into (`isDungeonSource`). A deck is
  counted through `countsInDeck(board)` (`types/deck.ts`: not the maybeboard,
  not the dungeons — `card_count`, analytics, charts, the format check, the
  cover, the fan, status counts, the text decklists), never `!== "maybe"`; a
  menu, select or drop offers `PLACEABLE_BOARD_VALUES` (every board but the
  dungeons'). The deck LISTS its dungeons in "Tokens & emblems" (kind
  `dungeon`, "In this deck · never counted") and in a "Dungeons" group after
  the maybeboard (no stepper, no Move to, no drag). `~` names the card in a room's DRAWN name / effect only —
  the map is read once from the typed text. The stone floor is the card's
  picture (`frontHasPicture`, `lib/cards/card-picture.ts`): a floor-only
  dungeon may be public. A frame row's key is its tone in the compare tool,
  sign-off and walkthrough (`withDungeonRowTone`). An import (PR 3) lands
  on `dungeon/2015` — exact only once the PRINTING's stone is verified
  (`printed_dungeon_tone`: Lost Mine Stone, Mad Mage Slate, Tomb Moss,
  Undercity Amethyst; a remix is judged in it too; a stone the table
  doesn't know is nearest), no picture on any path (`importTakesArt`),
  Undercity's dungeon face alone with Oracle's text WHOLE (its entry line
  drawn on the stone, PR 4 — every reader of the import sees that one
  text), Baldur's Gate Wilderness unsupported (its paths are only printed). `docs/FRAMES.md`
  "The dungeon card".
- Art windows (TODO 7.6, layout v35): every art slot covers its master's
  see-through window with 0.05 % to spare and every translucent part the art
  shows through (`lib/frames/art-window.ts`; CI checks every template ×
  colour master, the bucket ones fetched by sha; a known failure is listed
  with its TODO item and a `maxMissPx` it may not exceed — fixing one means
  striking it). See-through masters (`underFrameArt`: m15/c, every devoid,
  the colourless tokens and planeswalker) draw the art under the frame from
  the border's inner edge (`UNDER_FRAME_RECT`); their window's slot must
  cover the window too and meet that separately cropped layer on the frame's
  OPAQUE outline — or be ONE picture (`underFrameArt.artSlot` = the rect,
  m15pw/c); both renderers and the foil mask read `artLayersFor()`. The
  CC-framed M15 profiles use `CC_M15_ART_SLOT`, never M15's MSE slot
  (adventure keeps that). A frame-compare save that moves an `artSlot`
  passes the same check on the bake's own masters or is refused
  (`lib/frames/art-window-override.ts`).
- Printed pieces a card SWITCHES ON (crown, two-colour; 4.6 — the collector
  line and its ★, 4.9b): `frame_style.crown` / `twoColor`, drawn only
  `=== true`, `frame_style.collector` (`"2015"` / `"2023"` / `"off"`; drawn
  for a style) and `star` (`true` or absent) (`lib/cards/anatomy.ts`); new
  cards start on — but the collector line, which starts `"off"` (owner
  2026-10-30; an import follows its printing) — every save runs `normalizeAnatomy`, an edit sends only
  `frame_anatomy`, and a piece is declared on a `PROFILES` entry only — the
  old frames' pairs too (4.6h: `modern`, `modernland`, `retroland`; masters
  SYNTHESISED from the template's own finished masters, `oldFramePairLayers`,
  never a scan; `retro` none — the 1997 frame printed one gold; an import
  names the switch only where the print has the look, `printsTwoColorFrame`)
  (`FrameProfile.collector` = `M15_COLLECTOR` on the wave-1 entries,
  `COLLECTOR_TEMPLATES`) — `docs/FRAMES.md` "Printed pieces". The crown has
  TWO controls on ONE state (3b.17): the Variations section's "Legendary"
  chip and the anatomy panel's switch both read `legendaryVariationOf`
  (`lib/creator/legendary-variation.ts`) and write `frame_style.crown` —
  never a template; the chip is a NEW card's (it adds the word "Legendary"
  there; an edit or a remix has the switch alone, plus one line of reason
  for a non-legendary card on a crowned frame), disabled with its reason
  where the card's own template declares no crown — and the Variations
  section shows only when it has something to pick (never the dead chip
  alone). The live preview reads the style through `previewFrameStyleOf`. On a card
  with the line the pipglyph.com mark sits in its © slot (line 2 with a
  drawn stat plate, else line 1 — m15pw's `markLine: 2` keeps it off the
  empty loyalty shield; `lib/cards/collector-layout.ts`) and a clean
  download prints `footer_text` there (cut with one "…" past
  `MARK_TEXT_MAX_WIDTH_PCT`); the collector face
  (`public/fonts/Montserrat-Medium.ttf`, OFL, subset ⊆ MPlantin's cmap) is
  registered after MPlantin and BEFORE Keyrune, never last: Satori draws a
  character no font has with the LAST registered font (its `.notdef` and
  advance), so a new face at the end changes stored bakes
  (`collector-font.test.ts` pins the order) — and never add a glyph
  MPlantin lacks. The holofoil stamp (4.9c) is `frame_style.stamp`
  (`"auto"` = the oval on a rare or mythic, `"oval"` / `"triangle"` =
  always the frame's own shape, `"none"`; absent = unstamped — cards saved
  before it included): our own silver oval (`lib/cards/holo-stamp-art.ts`,
  a generated bitmap drawn ABOVE the sheens at `holoStampArtRect`) over
  CC's notch with its hologram region cut clear (`m15holostamp/*`,
  `m15pwholostamp/*`: bucket only, `HOLO_STAMP_NOTCHES`), declared as the
  `holoStamp` overlay on the seven wave-1 entries (`lib/cards/holo-stamp.ts`,
  `resolveHoloStamp`); never on a token or an emblem, the FRONT face only;
  a card drawn as its PAIR master takes the pair's notch
  (`m15holostamp/<pair>`: the same arch with its rim tinted PER COLUMN to
  the pair master's bar across the 40→60 %W pinline ramp — one piece per
  pair for the split, hybrid, artifact, land, snow and snow-land masters,
  whose bar under it is the same pixels; the importer refuses a drift); its
  arch is a
  glyph-level rules keep-out (`DrawnStats.stamp`) — the rules rect never
  shrinks.
- The Vehicle frame (`m15vehicle`; TODO 4.5c): a STORED template of its
  own, picked under Variations beside the Artifact frame — never a
  render-time pick from the subtype and not a `frame_style` switch (owner
  2026-09-29). Card Conjurer's bronze 'Vehicle Frame' under m15artifact's
  bars, box and pinline (the importer's own recipe, the ten split pairs
  too), m15artifact's slots, crown, stamp notch and collector line, and ONE
  brown plate under every colour key with WHITE digits, toned onto the
  prints with its hue kept (`VEHICLE_PLATE_TONE`: never a per-channel gain,
  which turns the bevel lavender). It dresses a card whose subtypes say
  Vehicle and nothing else (`SUBTYPE_DRESSES` / `subtypeFrameFits` in
  `lib/creator/card-kinds.ts`: the chip, the server's kind gate, random and
  stand-in picks, the import chooser, reference pins); Spacecraft are 4.27.
  An ADDITION: a new Vehicle follows its subtype onto it where it is
  verified (`subtypeFrameFor`: the creator's effect, `resolveGeneratedFrame`),
  a stored Vehicle keeps its frame, an import names it once verified
  (`vehicle/2015`, `onceVerified`) — a plain Universes Beyond Vehicle names
  `m15ubvehicle` instead (`ub/vehicle`, the rule before it; the Universes
  Beyond bullet) — no bump, no sweep, no badge. The saga
  body still draws no P/T: the printed saga creature (FIN 2025) is another
  body, 4.5d's. Its EXTENDED-ART dress (`extendedartvehicle`, TODO 4.5f,
  2026-12-10) is the Universes Beyond one's recipe over the regular
  extended pack — ONE function, `extendedVehicleRecipe` (the pack's `v.png`
  drawn whole, the colour's interior replacing it), never a second — with
  m15vehicle's plate (no plates of its own), extended art's crown,
  m15vehicle's notch and M15's collector line, a pick-only dress of
  `extendedart`; its import `extendedart/vehicle` (35 printings, every
  extended-art Vehicle outside the triangle dress) is exact once verified
  and main's landing until then. `docs/FRAMES.md` "The Vehicle frame" and
  "The extended-art Vehicle".
- The Nyx dress (`m15nyx`; TODO 4.7): the printed ENCHANTMENT frame — the
  M15 frame with a starfield in its frame field (every enchantment creature
  and artifact since 2020, every enchantment since Foundations 2024). A
  STORED template of its own, never a render-time pick from the type words;
  not the `nyx` template (the THB constellation showcase) and not the
  token's Nyx (4.51). Card Conjurer's seven 'Nyx' masters whole (bars, box,
  pinline and border are M15's own pixels; `c` is the pack's silver
  starfield, no art under the frame), m15's twenty pair masters over them,
  m15's slots, plates, stamp notch and collector line, and its OWN crown
  band (`M15_NYX_CROWN`, `m15nyxcrown/*`: the m15 crown with the starfield
  strip inside it — one band, never two overlays). It dresses a card whose
  type words say Enchantment — `card_type` or a `supertype` word, never
  `printed_types` — in the creature, enchantment and artifact kinds
  (`ENCHANTMENT_DRESSES` / `enchantmentFrameFits` in
  `lib/creator/card-kinds.ts`: the server's kind gate, random and stand-in
  picks, the import chooser). A creature and an artifact BORROW it (picking
  it writes "Enchantment", as the artifact frame writes "Artifact" — a word
  a pick WROTE is remembered by the FORM, never by the Card step's panel
  (`components/creator/borrowed-words.tsx`: it comes out when the card
  leaves that frame, on any step; a hand edit of the front Types field makes
  the words the maker's, and another card — an import, an AI fill, an idea,
  Start over — forgets; a new card only, and a new writer of `supertype`
  calls `forgetBorrowedWords()`); the
  Enchantment kind wears it as its own skin (`KIND_SKIN_VARIANTS` — never
  `TEMPLATE_SKIN_VARIANTS.m15`, which an instant shares). An ADDITION: a
  new card whose words say Enchantment follows them onto it where it is
  verified (`enchantmentFrameFor`: the creator's effect,
  `resolveGeneratedFrame`) — a PLAIN enchantment and an Aura too (owner
  2026-10-13, as print does since Foundations), never a land, a token, a
  saga or a double-faced face (no base for those kinds), never a Saga /
  Class / Case / Room subtype (`followsEnchantmentDress`: a body of its
  own in print — offered, not moved); a
  stored card keeps its frame; an import names it once verified
  (`era/2015+nyx` keeps its key and gains `onceVerified`,
  `nyxOnceVerified`) — no bump, no sweep, no badge. Borderless Nyx
  printings stay where they land (no frame field, no starfield on the
  print); extended-art Nyx printings DO print the starfield in the frame
  field and the crown's strip, and have their own dress since TODO 4.72
  (`extendedartnyx`, followed as `m15nyx` is, with `extendedart` as its
  base). The snow dresses follow the Snow word (owner 2026-12-01,
  `snowFrameFor`): a NEW card whose `supertype` says Snow moves `m15` →
  `m15snow`, `extendedart` → `extendedartsnow`, `m15land` → `m15snowland`
  where verified in its colour — never off the artifact frame, the snow
  dress winning over Nyx where the words also say Enchantment (owner
  2026-12-01, `wordDressFor`: Nyx only where the snow dress isn't verified
  in the colour; the creator, the AI card and the AI deck give one answer),
  and only the follow's own move undone when the word goes. `docs/FRAMES.md` "The Nyx dress",
  "The snow follow".
- The constellation crown (template `nyx`, owner 2026-10-13): every print of
  the Theros constellation showcase (THB #258–268, all legendary) wears the
  STANDARD 2015 crown in the card's colour with the Nyx starfield strip
  inside it — never one dark / silver crown. `NYX_CONSTELLATION_CROWN` on
  the `nyx` entry only (never the NYX base; `keyMap` c → a), bands
  `nyxcrown/<w u b r g m a>`: PipGlyph's own cut of the published
  `m15nyxcrown` bands (`scripts/build-nyx-crown.mjs`, numbers in
  `scripts/lib/nyx-crown.mjs`; bucket only) whose ONE cut is the arms
  fading out over rows 372–408 — alpha only, never a colour — because the
  MSE masters' side rim is 3 px narrower than the crown's arm, and whose ONE
  tint (owner Round 59) is the colourless card's `a`: its silver toned onto
  the colourless master's bronze (`RECIPE.tint`, `tintNyxCrownBand`: hue
  kept toward white, the starfield strip — where the band differs from the
  plain `m15crown/a` — left alone, alpha never). No pairs (a
  two-colour card wears gold on the gold master), no stamp, no collector
  line. An ADDITION: opt-in per card, no bump, no sweep; a stored card on
  the frame keeps its look. One of the showcases whose import names the
  crown ON (`CROWNED_SHOWCASE_SIGNATURES`, `lib/scryfall/import-mapper.ts`;
  with the LOTR scroll and the ZNR hedron, TODO 4.11) — every
  other legendary showcase still imports with it off. Since v55 the
  masters' RIM wears the M15 FAMILY's tones (owner Rounds 59 / 61: print
  read per card against the same card's regular printing — never a raw
  scan colour; `scripts/lib/nyx-frame.mjs` `toneNyxRim`: w b r g, blue's
  is the pack's own, gold onto the gold crown's arm, colourless onto MSE's
  bronze), so the untinted bands match it — crown = rim per key. Since
  layout v73 (TODO 4.17f) the masters are Card Conjurer's 'Nyx Showcase'
  in the frames BUCKET (never back in `public/frames/nyx`; `CC_TEMPLATES.nyx`,
  the rim and v37's bar / box darkness as the importer's `masterPass`): its
  lower half on print, never re-cut; the type band rides its bar.
  `docs/FRAMES.md` "The constellation crown", "The constellation frame
  on its prints" and "The constellation frame's lower half on print".
- The station frame (`m15station`, `m15stationland`; TODO 4.27a): Edge of
  Eternities' Spacecraft (an artifact whose subtype says Spacecraft) and
  Planets (a land whose subtype says Planet) — `SUBTYPE_DRESSES`, the
  Vehicle's gate, nothing else. Masters are OUR OWN derivation
  (`scripts/build-station-frames.mjs`, numbers in
  `scripts/lib/station-2025.mjs`: the published m15artifact / m15land
  masters with the frame field at α 0 and the text box at × 0.68; bucket
  only; each WebP's alpha must equal its PNG's). The picture is ONE picture
  under the whole frame (`underFrameArt.artSlot`). The text box is a top
  band over 0–3 TIERS (`FrameProfile.tiers`): plain text in Scryfall's shape
  (`N+ | text` opens a tier) or `face_content.station` rows, read first
  (`resolveStationTiers`, `lib/cards/station.ts`); the P/T is on a drawn
  plate on ONE tier (the one the reminder names, else the last; rows may
  name another; never the top band, never without a printed P/T) — these
  profiles have NO `pt` slot and no text-alignment switch. ONE layout,
  `cardStation()` (`lib/cards/station-layout.ts`): one size for the box,
  the bands by PRINT'S RULE (`stationBands`, layout v54 — PR 2): the SAME
  air above and below every band's text, a tier never under its floor
  (168 / 180 px), 22 px more under a STAMPED last tier, whose text sits
  above the arch — the holofoil stamp's keep-out is part of the fit, never
  measure a band without it; lines by the rules layout, the plate a float;
  both renderers only draw it. The box is the box: before any text clips
  the bands give up their floor (never print's 14 px of air), then the
  badge and the plate are drawn smaller, and past the smallest size the
  bands share the box by their text — never a band over the type bar
  (`rules-no-clip.test.tsx` holds every band). Bands, badge discs and the
  plate are our own inline SVGs
  (`lib/cards/station-art.ts`: the same `data:` URL in preview, bake and
  finish masks; the ring and rim in the PRINTED ring's tone) drawn right
  after the frame, UNDER both finishes; numerals and digits go through the
  stat fit. Every piece's box is EVEN in HD px (whole px at 750) — never a
  half-px band edge, never `opacity` / blend modes on the washes. A
  correction of the look is a bump scoped to the pair
  (`STATION_BANDS_LAYOUT_VERSION`). In the creator the TIER EDITOR
  (`panels/station-editor.tsx`, on any frame with `tiers`:
  `isStationFrame`) is a VIEW of the ONE `rules_text` — the top band and
  0–3 tier rows read from the text, every change written back into it
  (`lib/creator/station-rows.ts`); never a second copy of the tiers in the
  form. The one thing the text cannot always say, the P/T on another tier,
  is `station_pt_tier` (null = as the text says). A save
  (`submittedRulesOf`, `stationFrame`): UNTOUCHED = the stored text byte
  for byte and `face_content` not sent (a plain-text card is given no rows
  by a retitle); EDITED / new / remix = the rows the text holds with the
  plate on the maker's tier, beside the canonical text — an edit never
  drops the rows (PR 1 did: one word typed moved the plate); a fourth tier
  line stays in the third tier's text and is named, a tier with no text or
  numbers that do not rise are asked for first. The server's typography
  pass reads the top band and each tier as boxes of their own. A card with
  a P/T and NO tier prints none: `frontDrawsPowerToughness(template,
  text)` (the note under the inputs, the card page). A NEW artifact /
  land follows its subtype onto the frame where it is verified
  (`SUBTYPE_DRESS_WORDS`, `subtypeFrameFor`: a card on a dress its
  subtypes still say keeps it); "Standard" is the way back.
  The AI (PR 3, `lib/ai/station-design.ts`): the designer is told print's
  shape and the lint holds an artifact that says Spacecraft / a land that
  says Planet to it as ERRORS (a tier line, at most three, rising numbers,
  the Station line word for word as the top band's last line); the autofix
  repairs spelling and order and never invents a tier, so
  `resolveGeneratedFrame` keeps a text with no tier OFF the frame
  (`stationFrameFits` — never weaken it: the frame prints a P/T on a tier
  only). A job that saves on the frame writes rows (`stationSaveFields`);
  a remix keeps its source's tiers and P/T tier; a fill of the rules text
  writes only a tier left empty (`mergeStationFill`) and keeps the P/T
  choice with its tier — and is refused at PLAN time, before any charge,
  when that tier comes back empty (`stationGapsLeftEmpty`). A new AI path that writes rules text goes through
  `designCards`, or it knows nothing of tiers. What every OTHER card saves
  through the AI jobs is pinned to main (`job-payloads-pinned.test.ts`).
  The tier editor's notes (`lib/creator/station-fit.ts`: text really cut,
  a band over the 600-character row limit) read the layout and the save's
  rule; nothing reads them back.
  Its Spacecraft DRESSES (step 2, PR 4): `extendedartstation` (the
  published extended-art masters with the same two cuts — the pack is M15's
  pixels below the type bar) and `m15borderlessstation` (the borderless
  artifact masters and crowned twins with m15station's box swapped in) —
  same `cardStation()`, never a second tier layout. A PICK, never followed
  (`SUBTYPE_DRESSES` `follow: false`, `isPickOnlyDress`: no new card, random
  pool or deck lands there; a card on one goes back to the frame it
  re-dresses); imports: extended art names its own frame once verified
  (exact), else the bordered one as its landing; borderless and the
  showcases land on the bordered frame once verified (`stationDress`), an
  edge-to-edge frame never being an import's landing. No dress for Planets
  (none printed); the viewport Planets / TRK #557 showcases stay 4.11's.
  `docs/FRAMES.md` "The Station frame".
- The leveler frame (`m15leveler`; TODO 4.5e, owner decisions 1a–10a and
  Q11–Q14, 2026-12-04): Rise of the Eldrazi's level-up creatures on the 2015
  design (DDP 2015 → LCC 2023; the 2003 design is PR 3, optional). No
  `m15leveler` colour was ticked before PR 2 (the AI, #861) merged (Q13).
  Masters:
  the published M15 recipe's master with Card Conjurer's 'Levelers' box, its
  right-edge pinline, two arrows and three-plate sheet over it at the pack's
  1500 × 2100 (`CC_TEMPLATES.m15leveler`: `workSize`, a layer's `within`;
  bucket only), the blue and white arrows and plates and the green first two
  plates toned onto print as the pack FILE loads (`LEVELER_PRINT_TONES`;
  after a tick a tone change is a correction); `c` = the pack's artifact box
  over m15artifact; b r m c have no 2015 print (judged by eye, null
  references). The text box is THREE FIXED bands — never text-driven, never
  `stationBands`: `lib/cards/leveler.ts` (`LEVELER`: the geometry;
  `parseLevelerText` / `levelerSpansOf`: Scryfall's oracle shape, `LEVEL
  1-4` / its P/T line / its abilities, by line, byte for byte both ways) and
  `lib/cards/leveler-layout.ts` (`cardLeveler`: each band a box of the ONE
  rules layout, the top band its own size, the two LEVEL bands one shared
  size, ≤ 68 px; a stamped last band the arch would push down is set from
  its top, the arch a float, before the shared size steps down; text no band
  holds at the floor is set from the band's top and clipped, and the editor
  says so only when text really is cut) returning the station's drawing,
  which both renderers draw through the station's path — never a second
  drawing path, never an edit of a station file for it. Data: the
  `rules_text` alone (no `face_content`, no migration); the base P/T is the
  card's own power / toughness; exactly two levels. The "Leveler" kind (a
  creature; `TREATMENT_KINDS` + `EXCLUSIVE_KINDS`, capability `levels`); the
  Text step's `LevelerEditor` is a VIEW of the one `rules_text`, read again
  on every change (a paste or a fill shows up as rows), its ranges as the
  text holds them; a change rewrites ONLY its own lines
  (`applyLevelerEdit`, `lib/creator/leveler-rows.ts`: every other line keeps
  its characters; the second range follows the first only when the maker
  edits the first range or a card gets its first levels), print typography
  only on a box the maker typed in — never "opened" text read from
  `formState.defaultValues` — and on the server only on the parts a save
  changed (`mapLevelerParts` through `storedKindOf` in
  `lib/validation/print-typography.ts`; the LEVEL and P/T lines never); on
  the frame the P/T inputs read "Base power / toughness". M15's crown
  (opt-in), stamp notch and collector line. Imports: the 14 black-bordered
  2015 printings exact once verified (`layout/2015`), the 2003 ones
  (`leveler/older`), MB2 #23 and the Secret Lair borderless pair nearest,
  main's landing short of verification; the playtest land keeps its kind
  (the `leveler` gap, 4.5e). The AI (PR 2, `lib/ai/leveler-design.ts`):
  "Leveler" is an AI dialog layout kind (`AI_LAYOUT_KINDS` →
  `m15leveler`), and print's grammar goes to the designer and the judge for
  that kind ONLY (`LEVELER_SHAPE_RULES` / `LEVELER_JUDGE_RULE`; every other
  call's system prompt, schema and prompt are main's —
  `job-judge-pinned.test.ts`, with the judge and the repair run — and so is
  every payload, `job-payloads-pinned.test.ts`). The lint's errors (no Level
  up line, not exactly two LEVEL lines, a LEVEL line with no P/T line,
  ranges that don't join up and rise) keep a generated card OFF the frame
  unless its text has the shape (`layoutFitOf`: `frame_unfit` at plan time,
  nothing charged); the machine fix (`repairLevelerText`) respells and joins
  the ranges, reads a number whole, never past "LEVEL 99+", and never
  invents a level. A per-field rules-text fill on the frame never removes or
  rewrites a LEVEL or P/T line: two levels with their P/Ts are kept byte for
  byte (`locked.leveler_text`, `levelerFillText`), and one, three or more, or
  a LEVEL line with no P/T is refused before the AI is asked
  (`levelerFillRefusal`, `LEVELER_TEXT_UNFIT`). A remix lands where the
  import lands (`finalizeImportMatch`; the finalized patch keeps
  `printed_leveler_main` for a second pass, and a patch that already fell
  back is left alone; `tests/unit/scryfall/leveler-fallback-main.test.ts`
  holds main's outcomes where the frame is unverified); an own card keeps
  the frame where the gates pass. On the frame the renaming never touches a LEVEL, P/T or
  Level up line (`applyRemixNames` `keepLine`, `isLevelerStructureLine`),
  and a new name that changes one fails the step, refunded once
  (`sameLevelerShape`, `REMIX_LEVELER_SHAPE_LOST`). An ADDITION: no bump, no
  sweep, no badge. `docs/FRAMES.md` "The leveler frame (4.5e)".
- The Prepare frame (`prepare`; TODO 4.27): Secrets of Strixhaven's Prepare
  creatures — M15 with the SPELL on a page on the RIGHT, the creature's
  rules in the left box. It is the `adventure` capability on its own rects
  (both renderers draw the page from `profile.adventure`; `placeholderName`
  / `rulesHint` are the page's code-owned words), and the Prepare KIND, a
  creature: `TREATMENT_KINDS.prepare` + `EXCLUSIVE_KINDS` keep it and the
  adventure frame apart (same anatomy, never each other's cards). The spell
  is the second part ("Creature | Prepare spell", no picture of its own).
  Masters: PipGlyph's own derivation (`scripts/build-prepare-frames.mjs`,
  numbers `scripts/lib/prepare-2026.mjs`; the published m15 masters with the
  adventure master's page bars; bucket only). Imports: the Prepare kind
  keeps the spell, exact once verified — short of the frame in the card's
  colour, main's import (the creature kind on M15 / extended art, a legacy
  back: `finalizeImportMatch`); a textless printing keeps the
  creature kind; a spell page of another colour is the `part-colour` gap
  (4.26). An ADDITION: no bump, no sweep. Since 4.27b (additions, opt-in
  per card): the oval stamp's notch `prepareholostamp/<key>` (each master's
  own foot LIFTED along print's arch, `PREPARE_STAMP`; keyed by the MASTER
  drawn, `keyByMaster` — the two pair dresses' strips differ under the
  arch), M15's collector line, and the extended-art dress
  `extendedartprepare` (a MERGE of the published extendedart top and
  prepare bottom, `PREPARE_EXTENDED`; the Prepare kind's Variations pick —
  `TEMPLATE_SKIN_VARIANTS.prepare`, a layout template's skin is its kind's,
  never a default or stand-in — `isLayoutSkin`; an AI fill keeps it where it
  fits, `layoutFrameFitOf`; imports exact on it once verified, else
  `prepare`, else the creature on `extendedart`); the stamp's rules
  keep-out follows the arch (`PREPARE_HOLO_STAMP_KEEP_OUT_SHAPE`). `docs/FRAMES.md` "The Prepare frame (4.27)" and "…stamp,
  collector line and extended-art dress (4.27b)".
- The Prototype frame (`prototype`; TODO 4.7, owner decisions 1–13,
  2026-12-04): The Brothers' War's prototype creatures (CR 719) — the
  artifact frame with an inset BAND across the top of the text box in the
  prototype's colour: "Prototype" and its reminder, the prototype's cost in
  a box at the band's right end, its P/T on the band's plate. Masters are
  OUR OWN composite (`scripts/build-prototype-frames.mjs`, numbers as data
  in `scripts/lib/prototype-2022.mjs`: the published m15artifact/c under
  Card Conjurer's band and plate, the off colours toned onto print —
  `PROTOTYPE_PRINT_TONES`, a correction once ticked; `c` = m15artifact/c
  byte for byte, NO band, never verified; gold `m` = CC's gold band, judged
  by eye; bucket only); the cost boxes are pieces of their own
  (`prototypecost/<k>-<n>`: print's short box for ≤ 2 symbols, its long box
  for 3, the long box run on 68 px a symbol for 4–5); the card's own plate
  is the artifact's (`prototype/pt/<k>`). The prototype's cost, colour and
  P/T are the FIRST line of the ONE `rules_text`, in Scryfall's shape
  (`Prototype {1}{W} — 2/2 (reminder)`, `lib/cards/prototype.ts` — no
  column, no `face_content`, no migration); the card's MANA VALUE is its own
  cost's (CR 719.4: never read the line for a count) and its COLOUR is the
  band's (one colour, gold for two or more — Commander's identity; the
  import's `importColorsFromScryfall`, which the reference check and the
  compare page read too). ONE layout, `cardPrototype`
  (`lib/cards/prototype-layout.ts`: the band's text a box of the ONE rules
  layout at ≤ 62 px with the cost box as a float, the cost the cost row's
  discs, the P/T white on the band's plate — the text's ink on `c`) returning
  the station's drawing (`StationPiece` kind `box` with a bucket `path`,
  `StationDrawing.costs`), which both renderers draw through the station's
  path after station, leveler and Class/Case — never a second drawing path;
  the box under the band is the plain rules box at 62 px. The Prototype kind
  (a creature, the frame's alone: `TREATMENT_KINDS` + `EXCLUSIVE_KINDS`,
  capability `prototype`); a new one starts "Artifact Creature", the word a
  pick wrote (`kindTypeWord`, borrowed-words.tsx: it leaves with the kind);
  a NEW card's colour follows the line's cost (`usePrototypeColorFollow`)
  when the cost or the frame changes — never by itself on opening — only into
  a colour the frame is verified in, until the maker PICKS one on the Card
  step's colour chips (`onColorPicked` → `markPicked` — never a frame pick's
  automatic colour switch); a generic-only cost or an emptied row is nothing
  to follow and never re-arms it; an import or Start over is another card
  (`reset`); an edit, a remix or a guest's kept card put back
  (`noteOpening`) keeps its colour, and the note says why. The Text step's
  `PrototypeEditor` is a VIEW of `rules_text` that rewrites only its own part
  (`applyPrototypeEdit`, `lib/creator/prototype-rows.ts`), tidies only a box
  the maker typed in that no longer reads as it opened (`openedRulesText`,
  never `formState.defaultValues`), and a save waits — the message on the
  field, the focus there, never an untouched edit (`prototypeBlocked`) — for
  a missing line, a row left INCOMPLETE (an emptied cost, power or
  toughness, or a power / toughness the line can't hold: the row's draft,
  in the form's subscribable store, which the save reads and an import or
  Start over empties; never the line the row no longer shows, never an
  unreadable line written) and a cost too wide for print's longest box
  (`prototypeCostFits`: the DRAWN width, its first disc and shadow on the
  box's fill — `PROTOTYPE_COST_MAX_WIDTH_PX`, 348 px: five symbols with up
  to two large pips save, three or more don't; large pips take the next
  box up);
  the server converts only the box (`mapPrototypeParts` through
  `storedKindOf`, its parts joined without line ends — a stored "\r\n"
  stays one; the line never). M15
  artifact's crown (opt-in), stamp notch and collector line; no nickname
  plate, no centred-text switch. Imports: the 42 plain printings exact once
  verified (`layout/2015`), the 7 extended-art ones nearest
  (`prototype/extended`, until PR 3's dress); short of verification main's
  LANDING (frame, kind, colour, text: `printed_prototype_main`,
  `prototypeMainPatch`; `tests/unit/scryfall/prototype-fallback-main.test.ts`)
  while the match names the Prototype frame, not yet verified in the band's
  colour (extended art too, its missing dress said; "missing" only once
  verified), `landOn` main's frame (as the leveler's) — the printings grid
  and the request log agree; a fallen-back patch is final. The AI writes
  the Prototype line since the frame's AI PR (#878,
  `lib/ai/prototype-design.ts`): the AI dialog's **Prototype** kind
  (`AI_LAYOUT_KINDS`, `LAYOUT_TEMPLATE` → `prototype`; no second part, no
  field beside the text; the only way an AI DESIGN reaches the frame —
  owner 2026-12-06, a plain creature with a Prototype line never moves onto
  it; a printing's remix and an own card's remix reach it too, below) is
  told print's shape (`PROTOTYPE_SHAPE_RULES`: an Artifact Creature, a
  generic cost, the line FIRST and word for word, a cost in ONE colour, the
  card's colour the prototype's) and its judge `PROTOTYPE_JUDGE_RULE` —
  every other design's prompts are main's; a design's line is respelt
  BEFORE the lint (`repairPrototypeText` in `normalizeLayoutDesign`: the
  cost's letters, print's reminder, the line on top — never a line
  invented, idempotent); the lint's ERRORS (no line, two lines, a cost with
  no colour or too wide for print's longest box, no Artifact word, a colour
  that isn't the prototype's, no P/T) and WARNINGS (a coloured card cost, a
  prototype not the cheaper cast); the autofix the kind's word and the
  prototype's colour; it lands only where it fits and is verified
  (`layoutFitOf`; a kept text with no line, or a kept colour that isn't the
  prototype's, refused before the model — `layoutPrecheckError`), and
  `resolveGeneratedFrame` takes the frame only for a text it draws
  (`prototypeFrameFits`; the kind gate keeps every other design off it). A
  per-field fill of the rules text on the frame (`locked.prototype_text`,
  sent by the creator there only, with the card type kept) keeps the card's
  own line byte for byte — its characters, line end and place — and writes
  the box under it, or a whole prototype's text where there is none
  (`prototypeFillText`); out of shape it is `PROTOTYPE_TEXT_UNFIT`, 422,
  nothing charged, on every fill path (`textShapeRefusal`, with the
  station's and the leveler's); a colour it writes is the prototype's. An
  idea is still designed without the frame: its rules text with no line goes
  into the box, the card's line kept. Every remix of a printing lands where
  its IMPORT lands (`scryfallRemixMechanics` finalizes a prototype's patch
  first, as a Room's; `remixFrameFor` → `finalizeImportMatch`): the frame in
  the band's colour once verified, main's landing exactly short of it
  (`prototypeMainPatch`, the import's fallback — held to main by
  `prototype-fallback-main.test.ts`); an own card's remix keeps the frame
  only where the save's gates pass AND its text is a line the frame draws
  (`keptOwnFrame` → `prototypeFrameFits`, as a Class's `classFrameFits`),
  its Prototype line never renamed (`isPrototypeStructureLine` as
  `keepLine`), a name that made, unmade or rewrote one — or a text with
  none — failing the step before the art, refunded (`samePrototypeShape`,
  `REMIX_PROTOTYPE_SHAPE_LOST`). Every landing of a design of another kind
  is held to `tests/unit/ai/fixtures/prototype-ai-main.json`. An ADDITION:
  no bump, no sweep, no badge. `docs/FRAMES.md` "The Prototype frame (4.7)".
- The Omen frame (`omen`; TODO 4.27, the layout family's first step, owner
  Round 79: Omen before Room): Tarkir: Dragonstorm's Omen cards — a creature
  and the Omen spell it can be cast as instead (the spell shuffles the card
  back) — the PREPARE page MIRRORED: the spell on a page on the LEFT (light
  name bar with its cost, dark type bar, darker box), the creature's rules in
  M15's box on the right. It is the `adventure` capability on its own rects
  (`OMEN`, both renderers draw the page from `profile.adventure`), and the
  Omen KIND, a creature: `TREATMENT_KINDS.omen` + `EXCLUSIVE_KINDS` keep it,
  the Prepare frame and the adventure frame apart (same anatomy, never each
  other's cards). The spell is the second part ("Creature | Omen spell", no
  picture of its own). Print is NOT a pure mirror: the page runs down to the
  box's foot (no frame-field strip; the P/T plate is the creature box's) and
  is outlined ALL ROUND, its bars' left ends a curve of print's past the
  pinline; both boxes print at most 64 px (`RULES_SIZE_PX.compact`).
  Masters: PipGlyph's own derivation (`scripts/build-prepare-frames.mjs
  --only omen`, numbers `scripts/lib/omen-2025.mjs`: the published m15
  masters with the adventure master's page bars, the outline drawn by the
  distance from the rim's edge; bucket only). The page in the spell's colour
  is 4.26's `partPage` (`omen/page/<key>`, every pixel the page build
  painted, clear elsewhere — the outline over the frame field is the
  creature master's; a two-colour spell gold, `keyMap`); the notch `omenholostamp/<key>` lifts each master's own foot along the
  PREPARE arch from each side's own row (`ArchSpec.liftTopBySide`: the page's
  1915, the creature box's 1927 — `OMEN_LIFT_TOP_PX`), the keep-out reaching
  BOTH boxes (`omenArchKeepOut`). The page runs down INTO the arch, so the
  slot is `pageKeyed`: where the page overlay is drawn in another colour
  (`drawnPartPageKey`, the one answer the page and the notch share) the notch
  is `omenholostamp/<key>/page-<page>` — built over the master WITH that page
  drawn on it (`OMEN_STAMP_FOLDERS.pageOver`, `withPageOver`: the page's foot
  in the page's colour, M15's pinline under it in the creature's); never the
  master's own piece over another colour's page (it painted the creature's
  page foot there, #856's check); M15's collector line and crown (opt-in; no Omen is
  legendary in print); no pair masters (no paper two-colour Omen creature).
  Imports: an Omen printing (layout "adventure", its second face an Omen —
  `isOmenCard`) is the Omen kind, EXACT on `omen` once verified in the card's
  colour; short of it main's landing, field for field — the ADVENTURE kind on the
  adventure frame, the page in the spell's colour judged on the ADVENTURE
  frame, never the Omen frame's verdict (`finalizeImportMatch`; held to
  main's own output by `fixtures/omen-main-landings.json`); a future "omen"
  layout value is read the same everywhere (`isOmenCard`); the draconic showcase nearest on `omen`, the
  borderless reversible printings (a `reversible_card`: the creature alone)
  nearest with the `omen` gap. The AI designs Omen cards since #878 (owner
  2026-12-06): the AI dialog's **Omen** kind (`AI_LAYOUT_KINDS`,
  `LAYOUT_TEMPLATE` → `omen`), told print's shape — the spell an instant or
  sorcery whose subtypes are ["Omen"], its own cost, no P/T, ending with
  ONE of print's reminders, `OMEN_REMINDER` or `OMEN_ALSO_REMINDER` (where
  the effect already shuffles) — the lint's errors ("Omen" its subtype,
  never "Adventure"; `omenReminderProblem`: ONE reminder in print's wording,
  ending the text, and no other parenthetical or sentence about shuffling
  this card) and the autofix (`withOmenReminder`: every shuffle reminder —
  print's or a near miss, in brackets, or written out as the last sentence
  — out, and ONE in print's wording at the end; where a reminder can't be
  told from an effect the text is left and the lint's error stands; never
  two reminders, never an effect's word changed); the judge the shared
  two-part rule; the
  fit and the colours every two-part kind's (M2: the whole card's colour
  covers both parts, so a Stormbrood-shaped design is gold and lands only
  where `omen/m` is verified — the page kinds keeping each part's colour as
  imports do is a TODO 4.27 follow-up, owner 2026-12-06). A remix of an Omen
  printing lands where its import lands; an own Omen's remix keeps the frame
  and its spell. An ADDITION: no bump, no sweep.
  `docs/FRAMES.md` "The Omen frame (4.27)".
- The mutate frame (`m15mutate`; TODO 4.7's mutate, owner 2026-12-04):
  Ikoria's 2020 bordered design — M15 with a see-through type bar and a
  see-through BAND at the top of the box for the Mutate line, the art under
  both as ONE picture (`underFrameArt.artSlot` = the rect). Masters are OUR OWN derivation of the published
  M15 masters and pairs (`scripts/build-mutate-frames.mjs`, numbers in
  `scripts/lib/mutate-2020.mjs`; `c` the artifact frame; bucket only) —
  never Card Conjurer's older 'Mutate' pack. Every colour's see-through
  type bar is toned onto print ON ITS SOURCE (`MUTATE_RECIPE.typeBarTones`,
  shifted: m15/m's gold bar's for `m` and every pair, m15/<k>'s for w u b
  r g; `c` untoned — no colourless print; print read per card in
  `MUTATE_MEASURED.typeBars`, each read clamped to 255 before the median),
  each key's WHOLE bar toned by it (never a pasted region: what a pair
  shares with m15/m comes out identical, its ends and rim follow), its
  SHADING KEPT (`keepShade`, cc-frames.mjs `SHADE_KEPT`: only the flat fill
  takes the shift — each source's OWN measured luminance band,
  `keepShade.fill` / `fillBand`, the share falling to nothing at black
  below it; never a hue test, which flecked r's own mottling, and never a
  distance ramp at the ends, which drew a tinted line inside the outline —
  held back where the bar's own shading lies by its place (`zone`: the rim
  row and a smoothstep hand-over onto the foot's strip, over pixels darker
  than the fill alone); what it leaves keeps its hue on the fill's
  luminance curve (anchored on the fill's own mean, `keepShade.anchor`, the
  scale capped at 255); a channel the shift would carry past a pixel's lead
  is HELD under it where print's own read keeps that order
  (`keepShade.order`, the colour scaled back to its luminance), a pair's
  pixel that is m15/m's toned as m's colour for colour (its alpha its own
  flood fill's), the shift FITTED so each fill reads print's value READ AS
  PRINT WAS (per-column means, their median; the tone RETURNED is measured
  again and the build throws unless it lands), and the alpha cut read on the
  UNTONED parent — never one master, and a tone change after a tick is a
  correction. ONE `rules_text`: its FIRST
  line, when a Mutate line, is the band's (`splitMutateText`,
  `lib/cards/mutate.ts`), the rest the box's; no `face_content`. ONE layout,
  `cardMutate` (`lib/cards/mutate-layout.ts`): both parts at ONE size ≤
  `RULES_SIZE_PX.mutate` on the leveler's `fitTogether`, drawn through the
  station's path — never a second rules box. A creature dress under
  Variations (`KIND_SKIN_VARIANTS.creature`); a NEW creature follows the
  Mutate KEYWORD on where verified and off only the frame the follow chose
  (`stepMutateFollow`, `saysMutateKeyword` — no flicker mid-typing); any
  hand pick ends the follow, and an import / guest draft / AI fill that
  names its frame settles it (`settleMutateFollow`) — the frame a card
  arrives with stands; a rules-only AI fill moves nothing, a Card Idea
  follows like typing;
  the Text step's Mutate cost / Reminder tick are VIEWS of the first line
  (`MutateControl`). Print typography by PART on an edit
  (`mutatePartsTypeset` against the OPENED text, `mapMutateParts` on the
  server, "the same part" by `sameStoredText` in both). Import `mutate/2015`: nearest on M15, exact once verified; every
  other mutate printing keeps main's. The AI (its PR, owner Q8 / Q9 / Q14
  2026-12-09; `lib/ai/mutate-design.ts`): "Mutate" a Creature frame in the
  dialog, its brief alone tells the shape (`DesignSlot.mutateFrame`:
  `repairMutateText` — respell / move, never a cost made up — the frame's
  needs as lint ERRORS, print's habits as WARNINGS the judge reads); a
  generated card lands there only in the grammar (`generatedMutateFrameFits`,
  every AI path — never a design out of it); a frame NAMED sticks (M15
  picked = M15, no other brief names Mutate), a Surprise-me / deck design
  with its line follows from M15 — only from M15 — where verified
  (`mutateDressFor`) — a Surprise-me fill / card job's line respelt as
  print's before its plan and receipt (a deck card's not: framed at the
  step, after its receipt); its `c` is the artifact frame, so
  a colourless non-artifact creature never wears it
  (`COLORLESS_ARTIFACT_FRAMES`: creator, save, AI); every
  remix of a printing lands where its import lands (no `mutateMainPatch` /
  `printed_mutate_main` any more), an own card keeps the frame with its
  line, the renaming never touches it (`REMIX_MUTATE_SHAPE_LOST`). A rules
  fill keeps the card's Mutate line — merged on the SERVER
  (`locked.mutate_text`, `mergeMutateFill`, told nothing of the shape) so
  its receipt is the text the creator claims. The box's
  corner is the leveler's rule (from the top, else round the plate and the
  arch, before a size step). An
  ADDITION: no bump, no sweep. `docs/FRAMES.md` "The mutate frame (4.7's
  mutate)".
- The saga creature (`sagacreature`; TODO 4.5d): FIN / FIC's "Summon:"
  cards — a saga whose type words say Creature (the card type or a
  supertype word, never `printed_types`), the Saga kind's third layout frame
  (`TREATMENT_KINDS` + ONE gate, `sagaCreatureFrameFits` in
  `lib/creator/card-kinds.ts`: the server's kind gate, the Frame tile, the
  import chooser, the reference validator, stand-in picks). Masters: OUR OWN
  composite (`scripts/build-saga-creature-frames.mjs`, numbers in
  `scripts/lib/saga-creature.mjs`: Card Conjurer's textured saga read from
  the pinned commit — never published as it is — rows cut, the reminder
  widened into a band, m15nyx's rows from the box down; bucket only). The
  profile is the saga's rail raised with its type bar 173 px, m15nyx's
  plates, and a SECOND box (`ChapterSlot.creatureBox`): the plain rules box,
  its text the lines AFTER the last chapter (`lib/cards/saga-creature.ts`,
  both renderers — a "•" line stays with its chapter; every other saga reads
  its text as before) and the flavour, ONE line centred on print's row
  (`alignSingleLine: "centerAny"`, `singleLinePadPx`), the plate a float
  (`TextSlot.ptFloat`). In the creator that text is the saga editor's
  **Creature abilities** field on this frame only (`saga_creature_text`,
  form-only; `submittedRulesOf` `sagaCreatureFrame` writes it after the
  chapters — never a field of its own in the row). Its PROFILES entry adds
  the Universes Beyond triangle stamp and M15's collector line (opt-in). An
  ADDITION: a new saga follows its Creature word onto it where verified
  (`sagaCreatureFrameFor`: the creator's effect, the AI deck), a stored saga
  keeps its frame; imports `saga/creature/2015`, exact once verified, the
  borderless printings nearest as before. The ▼-back variant and the
  colourless see-through are part B. `docs/FRAMES.md` "The saga creature".
- The Class and Case frames (`class`, `case`, their textured looks `classnyx`,
  `casenyx`; TODO 4.5e, owner decisions
  2026-12-04): STORED templates, looks of the Enchantment kind
  (`TREATMENT_KINDS`, `KIND_SKIN_VARIANTS` after `m15nyx`) — the art in a
  tall column on the left, the text in a column on the right. ONE body:
  Card Conjurer's class pack through the importer (`CC_TEMPLATES.class` /
  `.case`, the same masters byte for byte; bucket only), the text
  column's paper toned to M15's through the pack's Text mask
  (`CLASS_PRINT_TONES`), the Class's `c` the pack's artifact frame STANDING IN
  — never verified (no colourless, artifact or land Class: decision 12); the
  Case's `c` the SEE-THROUGH frame MKM #1 prints (PR 3, below; the importer
  leaves it out, `CASE_SEE_THROUGH_EXCLUDED`). M15's
  name bar and cost, the saga's type bar and symbol, M15's collector line;
  no crown, no centred-text switch, no P/T — never a card whose words say
  Creature (`classCaseFrameFits`: the kind gate, chips, import chooser,
  references, the generated-frame pool, the subtype follow) — and no
  `face_content`: the RULES TEXT is the card (`lib/cards/class-case.ts`: a
  Class = an optional reminder line, DRAWN AS STORED, level 1's text, then
  `{cost}: Level N` lines — the number the line holds — each followed by
  its text; a Case = its text, `To solve — …`, `Solved — …`, each read once
  in whichever order; Scryfall's oracle text as it is). ONE layout,
  `cardClassCase()` (`lib/cards/class-layout.ts`), drawn by both renderers
  through the station's drawing contract: the reminder PINNED at 58 px with
  its bar, each level header our own SVG (`lib/cards/class-art.ts`: rule,
  chevron, shade; cost 52 px, "Level N" 58 px MPlantin regular — bold is
  4.8's), every section's text at ONE size with equal air round it
  (`minAirPx`, fitted to 33 prints); a Case's sections with two bars on
  print's line. The creator's editors (`panels/class-editor.tsx`) are a
  VIEW of the one `rules_text` holding it part by part and line by line AS
  STORED (`ClassDoc` / `CaseDoc`, `lib/cards/class-case.ts`; the edits
  `lib/creator/class-rows.ts`): a change rewrites the ONE part it is about —
  every other line keeps its characters and its own line end (CRLF too);
  levels are renumbered by place only when one is added or removed; a Case
  section is written only once typed in. A new Class starts with three
  levels, four at most, its reminder on and removable; a level with no
  cost, or a new / edited Case with an empty To solve or Solved, blocks the
  save — never an untouched edit — and the focus and the message go to the
  box to fix (the level's cost group, the section's box:
  `data-field-anchor`, ONE reading, `classCaseBlocked`). A box still
  holding its opened text is left alone on blur — the opened text is the
  form's `openedRulesText` (the station editor's too), NEVER
  `formState.defaultValues`, which reads as nothing once another field is
  dirty. An edit saves the text as the editor holds it and the server's
  print typography converts only the boxes it changed (`mapClassCaseParts`,
  reached by the STORED card's frame — `storedClassSectionsOf` /
  `classFrameSections`, never `storedKindOf`, which reads a Class as an
  enchantment — beside the leveler's parts and a walker's rows; each
  reminder its own part, passed as stored); a new card / remix saves
  the canonical text (`submittedRulesOf` `classFrame`), converted whole.
  An ADDITION: a new Enchantment follows its Class / Case subtype onto the
  frame where verified (`SUBTYPE_DRESSES`, "Standard" the way back; the Nyx
  follow leaves them alone), a stored card keeps its frame; imports
  `class/2015` / `case/2015` exact once verified (the two-colour Classes on
  their pairs, the switch and the stamp as printed; the Arena hybrid YSOS #13
  nearest on it — the hybrid drawn on its gold-split pair, `resolveTwoColor`'s
  split fallback), main's M15 until then; the textured 2026 printings
  `class/nyx/2015` / `case/nyx/2015` — exact on the textured look once
  verified, the plain Class / Case meanwhile where THAT is (nearest, the
  starfield its gap: `FrameMatch.onceVerifiedFallback`), else main's M15; the
  colourless Case (MKM #1) exact on the see-through `case/c` once verified
  (`case/2015`). The AI (PR 4, owner Q1–Q16 2026-12-09,
  `lib/ai/class-case-design.ts`): the four frames are the Enchantment kind's
  FRAMES in the dialog, in print's colours (`classLookColourFits`: no gold
  Case, a textured look one colour); print's grammar is told in THEIR brief
  alone, and a slot on one (`DesignSlot.classFrame`) is spelt
  (`repairClassCaseText` — never a level, cost or section made up), linted
  and judged in it — every other slot's prompt is main's; another frame's
  brief names Class / Case only where the word would really move the card
  (an enchantment on M15 / Nyx, the dress published in a colour it may
  have). `resolveGeneratedFrame` / `remixFrameFor` read them like any frame
  (a GENERATED text only in print's grammar — `generatedClassFrameFits`,
  no lint error, stricter than the creator's `classFrameFits` — no Creature
  word, print's colours; the frame-first fill redoes a text out of it with
  its problems, then keeps it off the frame with the reason; a new card on the
  textured look where verified, a plain look asked for by name sticks;
  a printing's remix where its import lands); the rules fill keeps the
  structure byte for byte (`class_text` / `case_text`, an odd one refused at
  plan time: `CLASS_CASE_TEXT_UNFIT`), the remix's renaming never touches it
  (`REMIX_CLASS_CASE_SHAPE_LOST`). A Card Idea with free text still moves a
  new card to the base frame — never free text as level 1. Every AI landing
  that moved from main's is held to a move onto a Class / Case look
  (`tests/unit/ai/class-case-ai.test.ts`). No bump, no sweep, no badge. PR 2 (additions each card
  opts into, decision 10a): the Class's ten gold-split pairs
  (`class/<pair>`, `twoColorMasters: ["split"]` on the class entry alone;
  `classPairLayers` in `scripts/lib/cc-frames.mjs`: the gold master, the
  pinline 40→60 %W, the column's paper 55→89 %W, measured on the 21
  printings) riding the `m` tick, referenced to BLC #36 / AFR #217 — no
  hybrid dress (a hybrid cost draws its split pair, as on every split-only
  frame) and no Case pair (`case/m` a documented null: none printed); and
  the holofoil stamp on both (`CLASS_HOLO_STAMP`, `frame_style.stamp`):
  print raises the BLACK BORDER into the frame's foot and never arches the
  pinline — ONE black piece, `classholostamp/k`, for every key and pair
  (`scripts/build-class-stamp.mjs`, print's arch in
  `scripts/lib/class-stamp.mjs`; it keeps print's 17 px rise over our 15 px
  strip, so its crown paints the dark line's bevel rows 1916–1917 black),
  the oval 6 px above M15's; its keep-out is inert (the text column is
  `cardClassCase`'s, which takes none) and `CLASS_ARCH_LIFT_PX` is a record
  no renderer reads. PR 3 (owner answers N1–N8, 2026-12-06, as recommended):
  The textured looks `classnyx` / `casenyx` are STORED templates. They are
  Variations picks of the Enchantment kind beside the plain ones
  (`KIND_SKIN_VARIANTS`), and subtype dresses with `follow: false`
  (`SUBTYPE_DRESSES`). Profile: the Class / Case profile with the stamp notch,
  the collector line, no pairs and no crown. Masters: PipGlyph's composite
  (`scripts/build-class-nyx-frames.mjs`, numbers in
  `scripts/lib/class-nyx.mjs`). It is the plain `class/<k>` with the class
  pack's Frame mask filled by the starfield the prints lay at the same place:
  Card Conjurer's TEXTLESS TOKEN Nyx texture where its own frame field covers,
  then m15nyx's, then saganyx's. The ring's shadow is laid at print's row
  gains (`CLASS_NYX.footShadow`). There is no tone pass. `casenyx/<k>` =
  `classnyx/<k>` byte for byte, and `m` / `c` are unreferenced stand-ins. A
  NEW Class / Case starts on its textured look where that is verified in its
  colour, never gold, two-colour or colourless
  (`lib/creator/class-frame-auto.ts`): the subtype follow lands it, and
  `classLookAvailable` lets it through where only the textured look is
  verified; a colour picked afterwards moves it while the switch holds
  (`defaultClassFrameIn`). The follow is an EFFECT on `color_identity`,
  whoever writes it — never the colour chips' handler alone: the cost prompt's
  "Switch" (`pips-panel.tsx`) writes the colour itself. The saga and token
  switches follow it the same way (TODO 3b.39), and that "Switch" reads the
  chips' rule (`colorChoiceOf`, `lib/creator/color-choice.ts`): a colour the
  frame the card wears (or the switch's frame there, or a two-faced saga's
  back that takes the front's colour) isn't published in is aria-disabled
  with its reason, naming the frame that colour needs — a picked frame stays
  the maker's, never a recolour the save refuses. A Class retyped as a
  Case (and back) keeps its look (`classLookFor`): the textured look while the
  switch holds or the card wore it, the plain look where the maker picked
  that, and never a look the save refuses. A hand pick (the plain frame in
  Variations), an import, an AI fill that names its frame, Start over, and
  leaving the Enchantment kind end the switch. Coming back to the Enchantment
  kind re-arms it (the follow lands the card again). Stored cards never move.
  The subtype follow's key is ONE shape, `subtypeDressKeyOf` (the kind + the
  dress words), written by the follow and by `settleTokenTextFollow` alike.
  Main's settle wrote `subtypesSay(…, "Vehicle")` alone, so every import or
  fill whose subtypes said a dress word was followed again, off its landing.
  The see-through Case `case/c` (`scripts/build-case-see-through.mjs`, numbers
  in `scripts/lib/case-see-through.mjs`) applies the transform that turns
  m15/w into m15/c, read region by region, laid on `class/w` through the class
  pack's masks. Each region has a luma table; the frame field's is keyed by
  luma and the distance from its edges. The black outlines are kept as drawn.
  It is ONE picture under the whole frame (`underFrameArt.artSlot` = the rect,
  as m15pw/c). The swap is layout v79 (`CASE_SEE_THROUGH_C_LAYOUT_VERSION`:
  the visual gate refuses a changed case hash without a bump). It is a
  "sweep", never a badge, as v57 / v78 were: template-scoped to `case`,
  card-scoped by `v79Changed`, so only a colourless Case is re-baked.
  Production ticked `case/c` at v78, on the artifact stand-in. A `c` tick made
  before its template's colourless master was REPLACED is judged at the
  replacing version (`REPLACED_COLORLESS_MASTER_SINCE` in
  `lib/cards/frame-verification-state.ts`: `case` → v79), the way 5.11a judged
  the modal bodies' see-through `c`. It is stale on the admin pages and
  publishes NOTHING: `verifiedKeysOfRows` leaves it out, so no creator, save
  gate, import landing or AI reads `case/c` until it is ticked again. The
  template sign-off judges a SCORE the same way (`signOffStatus` passes the
  colour), so Publish never re-ticks a replaced master on the old one's score.
  v79 is verification-neutral for every other Case colour. They are Class /
  Case frames by profile (`classText`), so the AI reads them with the plain
  ones (PR 4, above). `docs/FRAMES.md`
  "The Class and
  Case frames (4.5e)".
- The Ixalan parchment land back (`ixalanlandback`; TODO 5.8, owner
  2026-12-05): the transform LAND back Ixalan and Rivals of Ixalan print
  behind every compass-family card. Card Conjurer's 'Ixalan Maps'
  (`packIxalan.js`, bucket only), colour-matched onto print before the
  first tick (`IXALAN_PRINT_TONES` in `scripts/lib/cc-frames.mjs`: the
  regions read off the masters themselves — the parchment where a file is
  the same as its reference file, a gain; the rim where it differs, a
  shift — never a scan; the grey land `c` as drawn). The land icon is in
  the masters; the name centred in synthesized small caps (0.75); the
  card's own set symbol CENTRED under the name with a black keyline
  (`FrameProfile.symbolAlign: "center"`, code-owned, both renderers); the
  type line centred on the banner; M15's collector line; no cost, P/T,
  crown, pairs or stamp. ONE derivation, `ixalanLandBackBodyFor`
  (`lib/cards/dfc.ts`), asked by `backBodyFor`: a TRANSFORM LAND back of
  the COMPASS family on the bordered look wears it where it is published
  in the colour the back wears, else the plain ▼ land back as before
  (`bodyFor`'s table is unchanged; a stored body wins on an edit until the
  family changes — cards saved on the plain land back keep their look, no
  button). The GREY master is the colourless land's alone: every caller
  that knows the worn colour and the back's text (the gate, the creator,
  the AI fill's fit) passes both, and a colourless back whose text adds a
  colour keeps the plain land back — never grey behind a coloured land.
  The back's colour is the land's own mana — `landManaColorIdentity`
  (`lib/cards/land-mana-colour.ts`: the back's "Add …" sentences; gold for
  any colour or two — "the color of your choice", "any of … colors" too —
  grey for {C} or none; a reminder, nested or not, is nothing; never a
  cost, never Scryfall's `produced_mana`) — in the import, the creator
  (a NEW compass land back follows its text until the maker picks a
  colour, `lib/creator/land-back-colour.ts`) and the AI fill (`dfcFitOf`).
  The plain land back is published on `c` alone, so a land back never
  leaves the compass with a colour it can't save in: a colour the follow
  wrote or kept — an import's or an AI fill's land colour too — goes back to
  colourless when the icons leave; and the back-colour
  lock has ONE exception (owner decision 6, "Arrows is the way back"): an
  edit that moves a back off the parchment onto the plain land back (the
  TRANSFORM layout only) may set it colourless (`resolveDfcBackFace`; the creator's
  `useOffParchmentColour` writes it and gives the saved colour back if the
  icons return) — every other colour change on an edit is still refused.
  A REMIX is a new card: a compass land back it MOVES onto the parchment
  (saved on the plain land back) takes its land's colour where the
  parchment is published in it — the creator's remix through the follow
  (marking nothing dirty), the deck AI's own-card remix through
  `remixLandBackColour`; else its saved colour, on the plain land back. A
  PRINTING's remix (deck remix, Bulk Customize, the estimate —
  `scryfallRemixMechanics`) takes its back from the import's LANDING
  (`finalizeImportMatch`), never the mapped patch, which names the
  parchment verified or not. "(Transforms from …)" is plain text, never
  derived or rewritten. Imports: `transform/parchment/2015`, exact once
  both combos are verified; short of the parchment's tick, main's landing
  byte for byte (`withPlainLandBack`: the plain land back, colourless),
  "Not yet verified", 5.8. Lost Caverns' own parchment back (▼ on the
  right, no source) stays on the plain land back, nearest (the
  `parchment-land-back` gap, 5.8b). An ADDITION: no bump, no sweep, no
  badge. `docs/FRAMES.md` "The Ixalan parchment land back (5.8)".
- The textured saga (`saganyx`; TODO 4.5d): every black-bordered one-faced
  saga printed from Tarkir: Dragonstorm (2025-04) on — Card Conjurer's
  'Nyx Frames' saga pack through the importer (bucket only; u b g m toned
  onto print, `SAGA_NYX_PRINT_TONES`), the saga's profile with its
  gold-split pairs and NO crown (no legendary one printed). The saga frame's
  Variations skin, the Saga kind's alone and never a saga whose words say
  Creature (`sagaCreatureFrameFits`, both ways: the server's kind gate, the
  deck AI). An ADDITION: a NEW saga starts on it where it is verified in its
  colour (`lib/creator/saga-frame-auto.ts`: the default switch, the colour
  and Legendary follow, "Standard" the way back, the look a saga comes back
  to) — never a Legendary or a colourless one — the deck AI's and an AI
  fill's new sagas too; stored sagas keep theirs; imports `saga/nyx/2015`
  (nearest on `saga` until verified, then exact). `docs/FRAMES.md` "The
  textured saga (4.5d)".
- The Universes Beyond frames (`m15ub`, `m15ubartifact`, `m15ubland` and
  the Vehicle's `m15ubvehicle`; TODO 4.25): STORED templates of their own
  (owner 2026-10-13), skins of m15 /
  m15artifact / m15land under Variations — never a render-time pick, never
  a new card's default, never an era standard. Card Conjurer's accurate
  'Universes Beyond' pack (the M15 pack's geometry and masks, smooth
  streaked art), so each profile is its M15 twin's slots with the pack's
  masters, pair masters and plates, the Universes Beyond crown band
  (`UB_CROWN`, `m15ubcrown/*`: no `c` key) and the TRIANGLE stamp's notch
  (`M15UB_HOLO_STAMP`, `m15ubholostamp/*`: CC's piece resampled once, the
  triangle cut clear, our own triangle art from `holoStampArtOf`). On a
  TRIANGLE frame `"auto"` stamps EVERY rarity, as print does (owner Round
  57; layout v56, a sweep scoped to the three frames): `holoStampWanted`
  reads the slot's shape, and the face's tone is `holoStampToneOf` — the
  flat MATTE grey on a common or uncommon, our silver at the hologram's
  printed level on a rare or mythic, whatever "on" value asks for it; an
  oval frame's rule (a rare or mythic) and its one oval are untouched. The
  pack's colourless frame is missing from Card Conjurer's tree: `m15ub/c`
  is print's SEE-THROUGH frame all the same (owner Round 57; layout v57,
  scoped to that one master) — the accurate pack's see-through `new/c.png`
  (m15/c's edges and ALPHA, value for value) with the older Universes
  Beyond pack's paper as colour only, paper onto paper
  (`UB_SEE_THROUGH_LAYERS`), `underFrameArt` for `c` as m15, its own
  colourless crown and notch keys; the artifact and land frames keep their
  opaque colourless masters (keyMap c → a / l). Three
  of the pack's tones are TONED onto print before the first tick (owner
  Round 57): the green bars, the gold bars and gold box, the land-grey
  bars and box — `UB_PRINT_TONES`, applied to the pack FILE as the importer
  loads it (`CC_SOURCE_TONES`: g / lg, m / lm, l), so every master drawn
  from one follows; never tone one master of a family by itself, and once
  a colour is ticked a tone change is a correction (bump + sweep).
  `frame_style.stamp` keeps its meaning on them — "auto" is a rare or
  mythic although print stamps every rarity there; every "on" value draws
  the frame's own shape. An ADDITION: no bump, no sweep, no badge; an
  import names one only once verified in the colour (`ub/2015`:
  `security_stamp: triangle`, released 2021-11-01 or later, a plain
  black-bordered spell, artifact or land — never a layout or the etched
  run, which keep their frame with the `universes-beyond` gap; a colourless
  non-artifact spell takes it on the see-through `m15ub/c`; a Vehicle has a
  frame of its own, below). `docs/FRAMES.md` "The Universes Beyond
  frames". Their EXTENDED-ART dress (`extendedartub`, `extendedartubland`;
  4.25, 2026-11-25) is extendedart / extendedartland's slots over Card
  Conjurer's 1500-native UB extended pack (the REGULAR M15 masks,
  `UB_EXTENDED_MASK`; the spell frame's `c` = its ARTIFACT frame, no
  see-through, so a colourless card wears it only with an Artifact word —
  `colorlessFrameFits`, read by the kind gate, the creator's chips and
  `resolveGeneratedFrame`), the UB plates (the spell frame's own set: a
  colourless card paints the silver artifact plate `a`,
  `colorlessPlateKey`; the grey `c` is the hybrid dress's), its own
  floating crown band (`extendedartubcrown`, no `c`: c → a / c → l) and
  triangle notch on the pack's own piece (`extendedartubholostamp` — never
  m15ubholostamp: its foot is 2 px lower), the bordered family's tones
  plus the blue title (`UB_EXTENDED_PRINT_TONES`) and the pack's seams
  sealed outside the art slot (`sealUbExtendedSeams`). An import takes it
  only through `ub/extendedart` once verified (`UB_EXTENDED_DRAWS`: never a
  coloured artifact, a colourless non-artifact non-land, a Vehicle, a
  Station card, the Nyx field, an etched or inverted printing, a layout or
  a double-faced card); `docs/FRAMES.md` "The Universes Beyond extended-art
  frames". Their VEHICLE (`m15ubvehicle`, a 4.25 follow-up, owner
  2026-12-07) is `m15vehicle`'s recipe over the pack (its bronze `v.png`
  under the colour's bars, box and pinline; the ten split pairs) with the
  pack's ONE brown plate (`m15/ub/pt/v.png`) under every key, TONED onto
  print before the first tick (`UB_VEHICLE_PLATE_TONE`, the Vehicle plate's
  hue-keeping method) and white digits, on `m15ubartifact`'s profile (the
  UB crown and triangle notch, c → a). A subtype dress that is a PICK
  (`SUBTYPE_DRESSES` `follow: false`, base `m15ubartifact`): no new Vehicle
  follows onto it, no random or AI draw lands there. Its import is
  `ub/vehicle` (`UB_VEHICLE_DRAWS`: the 44 plain triangle-stamped
  Vehicles, the rule before `vehicle/2015`), exact on it once verified in
  the colour; until then MAIN'S landing — the Vehicle frame where that is
  verified — through the rule's own `Outcome.onceVerifiedFallback`. A rule
  may now name the frame that stands in for its `onceVerified` one; the
  M20+ Nyx token's fallback stays derived. A named fallback `waits`: the
  frame is built and only waits for its tick, so the answer says "isn't
  verified in <colour> yet" and is `unverified` (the request log's "Not yet
  verified") — never the plain "not yet verified in …", which a second
  finalize pass reads as an exact match downgraded. The rows the 44 logged
  before (`vehicle/2015+universes-beyond`) are answered once the frame is
  verified in every printed colour (`TAKEN_OVER`,
  `lib/frames/frame-requests.ts`). Its EXTENDED-ART dress
  (`extendedartubvehicle`, a 4.25 follow-up, 2026-12-10) is the extended
  pack's bronze `v.png` drawn WHOLE with the colour's interior REPLACING it
  through `UB_EXTENDED_MASK` (never Card Conjurer's Border / Frame masks:
  they drop the extended files' shade over the art, and a see-through type
  bar drawn over another doubles), the split pairs, NO plates of its own
  (`m15ubvehicle`'s), extendedartub's floating crown (c → a) and notch, a
  pick-only Vehicle dress (base `extendedartub`); its import
  `ub/extendedart/vehicle` (14 printings) is exact once verified and main's
  landing until then — the extended-art frame, the `vehicleStandIn` where
  that isn't verified. The borderless, etched and double-faced UB Vehicles
  keep their rules; `docs/FRAMES.md` "The Universes Beyond Vehicle" and
  "The extended-art Universes Beyond Vehicle".
- The source-material frame (`sourcematerial`; TODO 4.36 part A): every
  `promo_types: sourcematerial` printing's look (MAR, TLE, FCA, PZA) — the
  name, cost, type line, rules and P/T on edge-to-edge art in white with a
  round black stroke, only the black bottom bar (collector line, the stamp's
  dome). Masters are PipGlyph's own drawing from data
  (`scripts/build-source-material-frames.mjs`, numbers in
  `scripts/lib/source-material.mjs`; bucket only). The stroke is ONE
  description, `lib/cards/text-outline.ts` (`TextSlot.outline` /
  `StatSlot.outline`, card px of 750). The BAKE draws stroked copies of the
  text under its ink (`WebkitTextStroke` at four widths — one leaves cairo's
  holes round an i's dot) and grown black discs under the pips
  (`PipSilhouetteDisc`: the pip's disc plus twice the ring, never a
  box-shadow spread); `renderPng` drops Satori's per-group mask (the fill
  box ± 10 %, which cut the stroke flat round every word at the 42 px
  floor) from a group holding only a stroked text (`unmaskStrokedText`,
  `lib/render/satori-png.ts`), so a stroked copy is clipped only where its
  ink is, by the box's clip path. The PREVIEW draws ONE copy of the slot one
  layer down (`[data-outline-layer]`): its text in the outline's colour with
  rings of zero-blur text-shadows (`outlineTextShadowCss`, every length in
  `cqw`) and grown discs under the pips; the `[data-outline-layer]` rule in
  `app/globals.css` forces the colour, the shadows and `overflow: visible`
  on every descendant. Never a CSS `drop-shadow()` chain (Chromium floors
  each offset to a whole CSS px), an SVG filter (WebKit misplaces an
  `objectBoundingBox` filter at DPR ≥ 2, and it repaints slowly),
  `feMorphology` (radius rounded to device px) or the browser's own text
  stroke (Chromium mitres every corner: a spike on every V);
  `tests/parity/outline-engines.parity.spec.ts` (projects `outline-chromium`
  / `outline-webkit`) holds the outline on its text at DPR 1, 2 and 3 in
  both engines. CI's Preview parity job runs it in Chromium on every run and
  installs WebKit only where the classifier's `webkit` output says so
  (`webkitFor`, `scripts/lib/ci-docs-only.mjs`): a pull request touching
  `OUTLINE_WEBKIT_FILES`, a full run on main, and the nightly run, which
  runs the guard alone (`node scripts/parity.mjs --outline-only`). Never
  install it on every pull request: WebKit's ~138 MB of apt takes the
  required job past its timeout on a slow-mirror day. A new file the
  outline is drawn by joins `OUTLINE_WEBKIT_FILES`. A disc-less pip
  ({E}) on an outlined slot takes the slot's light ink in both renderers
  (`bareInk`); the untap symbol keeps its black disc. The flavour bar is
  never outlined. `noSetSymbol` (neither renderer draws one; the type line
  gets the band), `symbolStyle: "flat"` (M15's discs, no cost shadow), the
  rules hanging from the type line at 68 px in print's column, a plate-less
  end-aligned P/T, the dome a glyph-level keep-out. Imports:
  `borderless/sourcematerial` exact once verified, landing by kind on M15 /
  the artifact / the land frame (`EDGE_FRAME_LANDINGS`, 1.18), gaps for the
  italic real-name line, FCA's triangle and the media inserts. An ADDITION:
  no bump, no sweep. `docs/FRAMES.md` "The source-material frame (4.36)".
- The Modern Horizons 2 sketch on two layouts (TODO 4.67 follow-ups):
  `mh2sketchaftermath` (MH2 #376 Road // Ruin) and `mh2sketchsaga` (MH2
  #380 Urza's Saga) are PipGlyph's own RE-CUT of the published
  `mh2sketch/<k>` masters onto the published `aftermath` / `saga` masters'
  geometry. The saga's `c` is the pack's land frame, `mh2/l.png` from the
  pinned commit. The recipe is `scripts/build-mh2-sketch-layout-frames.mjs`,
  its numbers in `scripts/lib/mh2-sketch-layouts.mjs`:
  - every pixel is the sketch master's, moved, turned or mirrored, never
    resampled;
  - each master's alpha IS its layout master's, pixel for pixel
    (`tests/unit/frames/mh2-sketch-layouts.test.ts` rebuilds every
    published master).
  They are Variations skins of their layouts: a pick, never a default
  (`isLayoutSkin`). The sketch saga, like the textured one, refuses a saga
  whose words say Creature (`PLAIN_SAGA_LOOKS`).
  Imports go through `showcase/mh2/sketch/aftermath` and `…/saga`: exact
  once verified, nearest on main's landing until then. A part-coloured skin
  is named only where the card can be SAVED on it: `finalizeImportMatch`
  judges the parts' verdict on the skin itself, never on the layout frame
  the match names, and on the skin's own ticks alone. The sketch aftermath
  is verified part by part: a two-part printing references either part's
  colour there (`PART_BY_PART_REFERENCE_TEMPLATES`, this frame alone;
  Road // Ruin on g and r, each with a note). The sketch saga is a look the
  creator comes back to (`isSagaLookToReturnTo`), as the textured saga is.
  #378 Dermotaxi's riveted Vehicle frame is NOT built: it is a drawing of
  its own. `docs/FRAMES.md` "The Modern Horizons 2 sketch aftermath and
  saga".
- The Modern Horizons 2 sketch walker (TODO 4.67 follow-up, owner
  2026-12-05: the walker rule lifted): `mh2sketchpw` (MH2 #363 Dakkon, #367
  Geyadrone Dihada, #368 Grist) is a chip in the Frame section's Modern
  Horizons 2 showcase group, beside `mh2sketch`, never an `m15pw` skin, on
  the TALL walker. It is a pick only (`PICK_ONLY_FRAMES`): never a stand-in
  (`resolvePublishedFrame`'s fallback) and never a random frame
  (`resolveGeneratedFrame`'s draw).
  All three print a static ability over three loyalty rows, so the type bar
  and the box's top sit `TALL_WALKER_SHIFT_PCT` higher; the profile is
  `M15PW` with that shift and m15pw's art slot. The slot's centre falls on
  the tall type bar, so `FrameProfile.artWindowSeed` (code-owned, read by
  the art-window check alone) names a point in the window — never move the
  slot to suit the check.
  Its masters are PipGlyph's own re-cut
  (`scripts/build-mh2-sketch-layout-frames.mjs --only walker`, numbers in
  `scripts/lib/mh2-sketch-walker.mjs`):
  - the SHAPE is the published `m15pw/m` alpha with its rows re-mapped
    (`tallWalkerShape`): no bordered tall walker master exists;
  - the pixels are the sketch master's, moved and never resampled;
  - the pairs are the pack's HYBRID drawing, because Grist is gold and
    prints it (`twoColorMasters: ["split"]` over those masters);
  - the shield is the `m15pw` piece's luma inverted, published as
    `mh2sketchpw/loyalty/<k>`, with dark digits and no outline (drop the
    `shadowCss` key, never `undefined`).
  Its loyalty-cost badges are its OWN white set (`walkerAnatomy({ badges })`
  → `LoyaltyRowsSlot.badgeSet`, read through `loyaltyBadgeAssetFor(cost,
  set)` in both renderers and the bake preload; no set = MSE's M15 badges,
  so every other walker is unchanged): m15pw's badges by rule D (owner
  2026-12-05: the face inverted, the ring at 0.6 of m15pw's, a 2 px black
  line on both its sides — `sketchBadge`, `scripts/lib/mh2-sketch-walker.mjs`),
  and the oval stamp's notch (`mh2sketchpwholostamp/<7 keys + 10 pairs>`,
  the walker master's own foot along the walkers' arch, `WALKER_ARCH`;
  opt-in, "auto" = rare or mythic). Both came with layout v78
  (`MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION`, a sweep scoped to
  `mh2sketchpw`: it re-bakes nothing — the frame was unticked, so no card
  was on it; the cron only re-stamps the other published cards); tick
  `mh2sketchpw` only once v78 is deployed. Print's pencil row divider is
  not drawn. `showcase/mh2/sketch/walker` is exact once verified, nearest on
  `m15pw` until then. `docs/FRAMES.md` "The Modern Horizons 2 sketch walker".
- The older full-art basics (`m15fullartlandzen`, `m15fullartlandsnc`,
  `m15fullartlandthb`; TODO 4.40 / 4.41): STORED templates of their own in
  the Full Art set, basic lands only (`BASIC_ONLY_TEMPLATES`), from Card
  Conjurer's ZEN, SNC and THB basic packs (bucket only) — measured on every
  printing first: the ZEN bar re-cut 7 px down and the stone the pack's own
  colourless frame under every colour (`ZEN_BASIC_RECUT`), the SNC bar 13 px
  and its medallion 18 px up (`SNC_BASIC_RECUT`, `recutBarAndMedallion` in
  `scripts/lib/cc-frames.mjs`); the slots ride the same px
  (`ZEN_BASIC_BAR_DY_PCT`, `SNC_BASIC_*_DY_PCT`). The split bar is 3.24's
  `type.split`, the medallion's symbol the template's own image
  (`SPLIT_BAR_SYMBOL_RECT`), the plain bar's symbol slot `"none"`. An
  ADDITION: no bump, no sweep, no badge; imports keep landing on
  `m15fullartland` until a template is verified in the colour
  (`onceVerified`: exact on the stone ring, SNC, the plain bar; nearest for
  MH1's snow bars, BRO, MID / VOW's dark bars and ZEN / J14).
  `docs/FRAMES.md` "The older full-art basics". MH1's snow basics are the
  stone ring's own (measured 2026-11-30): exact on `m15fullartlandzen` once
  verified; Card Conjurer's 'Fullart Snow Basics' is no printing's look and
  is not built (the 2022 design's frosted bars — SLD #1473–1477, MH3 #309 —
  have no pack: nearest).
- The Universes Beyond full-art basic (`m15fullartlandub`; TODO 4.25 /
  4.39): a STORED template in the Full Art set, basic lands only — Card
  Conjurer's 'Fullart Basics (Universes Beyond)', the 2022 design's alpha
  value for value (`m15fullartland`'s slots and discs), its files toned onto
  print (`UB_BASIC_PRINT_TONES`), and the triangle stamp under the type bar
  on the pack's one black notch piece (`m15fullartlandubholostamp`, the
  capture blacked out, `UB_STAMP_HOLE` cut). An ADDITION: no bump, no
  sweep; imports `fullart/basic/ub` (an ALLOW-list of the 87 printings
  read: LTR, PIP, ACR, FIN, FIC, REX, SLD #795★ / #1939–1943; a Secret Lair
  drop not read yet keeps the generic landing) land on `m15fullartland`
  until it is verified in the colour, then exact. `docs/FRAMES.md` "The Universes
  Beyond and snow full-art basics".
- The 1997 frame (`retro`, `retroland`; TODO 4.10a, layout v46) is the
  ORIGINAL cards of 1996–2003, never the 2006 timeshifted redrawing or the
  2021+ reprints (imports of those are `nearest`: the `timeshifted-frame`
  and `reprint-colours` gaps). Masters: the frames bucket —
  Card Conjurer's Seventh drawing re-cut edge by edge PER KEY and toned
  region by region (`scripts/lib/print-cut.mjs`, the numbers in
  `scripts/lib/seventh-1997.mjs` as DATA: no scan is read by a build), gold
  from the MSE file `scripts/frame-inputs/retro-m-mse.png` cut with the same
  edge map. Text: white with a hard shadow as PER-KEY ink (`inkByColorKey`,
  never a band's `shadowCss`: it would emboss the pips), sizes from
  `RETRO_*` in `lib/cards/typography.ts`, the type line and the artist line
  in MPlantin — no font file is added for an era; the P/T is set against its
  RIGHT edge as printed (`align: "end"` + `endKerned`: two digits grow to
  the left at full size), never centred. A CENTRED footer declares
  `FrameProfile.copyrightSlot` (`lib/cards/copyright-slot.ts`): the mark
  sits there on display (not on the border) and a paid clean download
  prints the card's `footer_text` there — without the slot that text is
  dropped. A frame's era symbols are `symbolStyle` (`"1997"`: flat discs,
  `tap-4ed`), a correction, never a per-card switch. A List copy (`plst`,
  numbered after its source, `listSourceOf`) of an ORIGINAL
  (`RETRO_ORIGINAL_SETS`) lands like the original — the two date gaps never
  read it; a List copy of a TSB card is the timeshifted gap's on any date
  from 2006 (never undated). `docs/FRAMES.md` "The 1997 frame".
- The 1997 frame's REPRINT look (`retroreprint`, `retrolandreprint`; TODO
  4.10e, owner 2026-12-05): the 2021+ reprints (TSR → RVR / MH3 / INR), the
  newest family's design, as a Variation of Retro (1997) — a PICK only
  (`PICK_ONLY_FRAMES`: never a new card's default or a kind's first frame,
  never a random or AI pick, never another frame's stand-in, never the import
  chooser's preselection unless the printing names it; by name it is
  honoured). Masters: the frames bucket — Card Conjurer's Seventh drawing
  (the reprints' own) re-cut onto the 2024 prints
  (`scripts/lib/seventh-reprint.mjs`, `reprintPrintRecipe`; 4.10a's steps,
  `regionsOnly` for the land frame's pairs), AS DRAWN on w r g, `a`, `c` and
  the plain land, TONED (recipe A, the texture kept) on blue, black, gold and
  the basics' boxes; `c` is the 2024 COLOURLESS (Eldrazi) frame and a
  colourless artifact paints `a` (`artifactMasterKeys`); the land frame's
  pairs as retroland's, each side AS DRAWN (the layer's `untoned`: the
  basics' box tone is the five basic masters' alone), its `m` the PLAIN land
  — the same drawing as `c`, never retroland's gold-box stand-in (the
  reprints' three-colour lands print it: BRC #173 / #179) — ticked with the
  other keys (the pairs ride it). Profile = RETRO's slots with its own art slot and three
  measured nudges; no white border, one gold. Imports: `retro/reprint*`
  (before `masterpiece`, `showcase` and the 1997 era rules) exact once
  verified — a two-colour gold card too (`GOLD_PAIR_TEMPLATES`: one gold
  frame on the prints; a hybrid stays nearest) — main's landing until then
  (retro, or M15 for BRR, MAT's showcases and a coloured artifact); never
  Secret Lair, The List, TSB, walkers, tokens or double-faced cards. An
  addition: no bump, no sweep.
- The 2003 frame (`modern`, `modernland`; TODO 4.10b, layout v47) is the
  frame's LATER drawing, CHK 2004 → JOU 2014 (8ED → 5DN draw the title bar
  6–8 px differently: no second master, no import gap). Masters: the frames
  bucket — Card Conjurer's 8th drawing re-cut with ONE piecewise-linear cut
  for all fourteen and toned through the pack's own five masks
  (`scripts/lib/eighth-2003.mjs`, DATA: no scan is read by a build), its
  P/T plates on a gain per colour at the printed box (`pt.plateRect`); `c`
  is the artifact frame, `m` the three-colour look (two-colour gold is
  4.6h). Text: dark, no shadow, `MODERN_*` sizes (EVEN at HD — an odd size
  rounds wide at 750 px); the P/T is CENTRED on the plate's face as printed
  (never the 1997 frame's `align: "end"`). The footer is two left-aligned
  lines: the brush (`FrameProfile.footerBrush`, our own path in
  `lib/cards/footer-brush.ts`) and the bare credit over a `copyrightSlot`
  with `startPct` — a profile with a © slot never prints the custom footer
  text on line 1; the footer's ink map (white on the black frame and on
  lands, v44) covers the brush and the slot. `symbolStyle: "2003"` shadows
  the COST discs (66 px; 6 px down, 2 px left) and leaves rules pips flat
  (`inlineSymbolStyle`: an inline pip never reads a style's shadow
  directly). `docs/FRAMES.md` "The 2003 frame".
- The 1993 frame (`agclassic`, `alphaland`; TODO 4.10c, layout v48) is the
  ALPHA / BETA printing (proof 3: 118 scans), text and symbols only — its
  MSE masters stay in git, untouched. Sizes are `ALPHA_*` in
  `lib/cards/typography.ts`: the name in Beleren, the type line, the credit
  and the P/T in MPlantin (their printed face; no font file is added), the
  P/T set against its RIGHT end as 1997's. The name and the type line
  START where the prints start them (owner 2026-10-08: ink at 109 and
  155 px — `ALPHA_TITLE_LEFT_PX` / `ALPHA_TYPE_LEFT_PX` are pen positions,
  EVEN, and the name band ends on 90.999 %: the 750 px bake rounds left
  and width apart, and anything else moves the cost row or the set symbol
  a pixel there), and the set symbol's box is PINNED (`ALPHA_SET_SYMBOL_BOX_PCT`,
  49.5 px — it does not follow the type line). The credit is the printed
  `Illus. <artist>` — never a © of our making, never a Wizards line — and a
  card with NO artist prints no credit at all (`footer.noArtist: "omit"`:
  `footerArtistLine` → null, neither renderer draws the footer; this pair
  only, and only beside a `copyrightSlot`). It shares ONE
  line with the P/T, so the © slot is the black border under the frame
  (`copyrightSlot.endPct`: the mark where it always sat, a clean download's
  `footer_text` there). `symbolStyle: "original"`: flat discs with their own
  gap (`costGapDiscs`), and the five COLOUR symbols as the 1993 drawings —
  frames-bucket IMAGES (`manaoriginal/*`, Card Conjurer's: never git), a
  whole pip each (`symbolImages` → `manaGemSpec` `kind: "image"`), which
  `frameAssetPathsFor()` warms through `symbolImagePathsIn()` (an unwarmed
  one bakes as a transparent pixel; a missing one fails the bake); an
  owner's custom pip still wins. A test that bakes the pair offline with a
  colour pip serves `serveStandInSymbols()`. Imports from Fallen Empires on
  are `nearest` (the `two-line-footer` gap). `docs/FRAMES.md` "The 1993
  frame".
- The Future Sight frame (`future`, `futureland`; TODO 4.15, owner
  2026-12-05): the futureshifted frame of 2007 — STORED templates in their
  own era ("Future Sight (2007)", between Modern (2003) and M15:
  `ERA_TYPE_FRAME.future`), a frame a card wears only when ASKED for
  (`isAskOnlyFrame`, `lib/creator/card-kinds.ts`: never a new card's
  default, never the AI's random draw — `resolveGeneratedFrame`; a request
  by name lands there — never another frame's stand-in —
  `resolvePublishedFrame`, never the import chooser's first offer to a
  printing that doesn't name it — `importFramePlan`), and only on the six
  card types Future Sight
  printed it on: the server's kind gate refuses every other kind on both
  (`NEW_ERA_FRAME_KINDS` in `templateRefusesKind`; the older eras keep their
  legacy cards of any kind). Masters: Card Conjurer's 'Future Shifted' pack
  upscaled once, its corners and soft rim flattened onto black, RE-CUT and
  TONED region by region onto the 2007 prints as DATA
  (`scripts/lib/future-2007.mjs`: `FUTURE_CUT`, `FUTURE_TONES`, the regions
  read off the master itself; no scan is read by a build), bucket only;
  `c` the pack's LILAC colourless frame (TODO 4.15b, FUT #115 Ghostfire):
  SEE-THROUGH, one picture under the whole frame (`underFrameArt` with
  `artSlot` the rect), its title bar and box toned onto the one print; a
  colourless ARTIFACT paints `a`, the artifact frame — the very bytes `c`
  held before 4.15b (`artifactMasterKeys` / `artifactPlateKeys`
  `{ c: "a" }`), so a stored artifact bakes as before. `m` the pack's gold
  as drawn. `futureland`: `c` the plain land, `m` its stand-in for three
  colours or more (its tick also publishes the pairs, 4.6h's rule), `w u b
  r g` the land in ONE colour (FUT #174 Dryad Arbor: the colour's spell
  master — bars, rim, disc — over the plain land's rock and box, its plate
  the colour's spell plate, the same bytes) and the ten pairs (FUT
  #175–179: the plain land with the rim and box blended left to right
  through the two colours, one smoothstep 240 → 1380 px): PipGlyph's OWN
  derivation of the published masters, never the importer's
  (`scripts/build-future-frames.mjs`, `FUTURE_LAND_RECIPE`; the rock read
  off the lines every master shares). A pair's rules print WHITE on a dark
  box (`rules.inkByColorKey`, read by both renderers through `rulesInkHex`
  — absent on every other profile). The import turns `twoColor` on for a
  futureshifted land (`printsTwoColorFrame`) only where the card LANDS on
  `futureland` (`printed_two_color_frames`): a dual short of the tick keeps
  main's gold M15 land. Four pieces, both renderers:
  the cost on SOCKETS down the art window's arc (`FrameProfile.costArc`,
  ONE placement — `costArcPlacements`, `lib/cards/future-frame.ts`: more
  than six spread along the arc and shrunk, never in the title bar —
  `costInTitle`); a socketed pip (`symbolStyle: "future"`,
  `SymbolStyleSpec.costRing`: the ring ONE inline SVG, `futureRingHref`,
  the same string in both; a one-colour pip's own ring, any other the
  frame's — `ringKey`; an owner's own PICTURE in the socket too,
  `pictureSocket`; rules pips stay flat through `inlineSymbolStyle`); the
  card type's ICON (`FrameProfile.typeIcon`, the Mana font's glyph from
  `typeIconSuffix` — `card_type` and the supertype's card-type words, never
  `printed_types`; two or more types the multitype diamond); the footer
  RIGHT-aligned against the P/T with its brush in its own row
  (`footerBrush.inline`, `copyrightSlot.endPct`; a long line cut ONCE for
  both renderers against the SMALLER of the HD and 750 bakes' rooms,
  `inlineBrushFooterLine`). Parity compares the arc, the
  icon and the round window's inside in regions of their own
  (`tests/parity/regions.ts`). Imports: the `future` rule — main's M15
  landing (nearest) until verified in the colour, then exact on the 2007
  drawing's plain cards — Ghostfire on the lilac `c`, Dryad Arbor on the
  green land, the five duals on their pairs (4.15b); a printing released
  on or after `FUTURE_REDRAWN_FROM` (2024-08-02) is the 2024 redrawing's
  (below). Its full-art TEXTLESS body (TODO 4.15c):
  `futuretextless`, a pick-only Variation of Future Sight (2007)
  (`TEMPLATE_SKIN_VARIANTS.future`, `PICK_ONLY_FRAMES`, ask-only with the
  frame's five spell kinds) — the published spell masters grown down 546 px
  (`FUTURE_TEXTLESS_RECIPE`: one socket period tiled and straightened onto
  the window's circle), `textless` + `textlessTypeLine`, nine sockets, the
  footer 33 px lower; its `c` the artifact frame grown down
  (`COLORLESS_ARTIFACT_FRAMES`). Imports: `textless/future` names it once
  verified — FUT's five exact, MB2's three nearest (`future-redrawn`); the
  textless promo frame until then. The base frame is an ADDITION (no bump);
  its 4.15b follow-ups are a CORRECTION under layout v80
  (`FUTURE_FOLLOWUPS_LAYOUT_VERSION`, "sweep", card-scoped by `v80Changed`:
  a card on `futureland` painting `w u b r g`, a colourless non-artifact on
  `future`) because production had ticked every colour of both by eye at
  v78 (2026-12-07) on the stand-ins — never redefine visual rows to dodge
  such a gate. Those ticks publish nothing of what changed until made again
  at v80 (`lib/cards/future-ticks.ts`, the 5.11a way): a `future/c` tick
  before v80 publishes the artifact frame alone — the lilac needs the
  derived `future/c:see-through` (`FUTURE_LILAC_KEY`), which every gate asks
  of a colourless card that is no artifact (`lilacReviewKey` in
  `isFrameComboAvailable` and `verifiedKeysForType`); `futureland/<w u b r g
  m>` before v80 are left out of the verified set (`futureStaleTickKeys` in
  `verifiedKeysOfRows`); the admin checklist marks them stale
  (`futureTickStaleReason`). Its 2024 REDRAWING (TODO 4.15d, owner
  2026-12-06: its own frame): `futurereprint` / `futurelandreprint`, a
  pick-only Variation of Future Sight (2007)
  (`TEMPLATE_SKIN_VARIANTS.future` / `.futureland`, `PICK_ONLY_FRAMES`,
  ask-only with the 2007 kinds) — Card Conjurer's pack on 4.15's cut toned
  onto the per-pixel median of the 2024 prints (`scripts/lib/future-2024.mjs`
  `FUTURE_TONES_2024`; the translucent type bar takes the title bar's tone,
  `futureReprintRegions`), its plates toned the same way
  (`FUTURE_PLATE_TONES_2024`, `--only reprint-plates`), `c` the blue-silver
  ARTIFACT frame (`COLORLESS_ARTIFACT_FRAMES`: every colourless 2024
  printing is an artifact — no lilac). `futurelandreprint` is the plain land
  under every key: `c` and `m` are printed (a land tapping for every colour
  imports as `m` and prints plain), `w u b r g` are stand-ins with no print
  and no reference — a tick of them, whenever made, publishes nothing
  (`FUTURE_LAND_REPRINT_STAND_IN_KEYS` in `lib/cards/future-ticks.ts`; a
  coloured build would otherwise be a correction of a look ticked by eye,
  as 4.15b's 2007 land became at v80). The
  name 82 px, type line 68 px, artist 56 px set lower (`FUTURE_REPRINT_*`),
  the P/T lower, the © at a WHOLE px (a half-px baseline is placed apart by
  the two renderers); the set symbol's box stays 2007's
  (`FUTURE_REPRINT_SET_SYMBOL_BOX_PCT` as `symbolSizePct`: `setSymbolBoxPct`
  follows the type size, and the larger type line grew the mark into its
  ring). Its two colours (4.15b's 2024 part, PipGlyph's own
  derivation, `--only reprint-pairs`; the pairs ride `m`'s tick): `<pair>`
  the gold card with its RIM in the two colours — the rim is DATA read off
  MB2 #137 #250–253 once (`scripts/lib/future-2024-rim.json`, never a scan at
  build time), EVERY pixel of it closed by 6 px and widened only outside the
  field (the field's flood reaches the box's right tube, which print colours
  whole), the cost's FIRST colour on the left arc and the second elsewhere by
  the angle round the window's centre (`futureRimFirstWeight`) — and
  `<pair>-h` the HYBRID split (MB2 #136 Hogaak: the two colours left to
  right, 640 → 860 px, the land's TAN bars). Each pair paints its OWN plate
  (`FrameProfile.pairPlates` → `plateKeyFor` gives `<pair>` / `<pair>-h`; the
  pair keys are FRAME_PLATE_KEYS, or the bake falls back to `c`): the gold
  face inside the SECOND colour's rim, and Hogaak's pale grey-olive face
  (`FUTURE_REPRINT_HYBRID_PLATE_TONE`) inside it with DARK digits on every
  hybrid key. Imports: the
  `future/reprint` rule (before `future`) names the 2024 frame once
  verified, exact there (all 149 with a text box, the two-colour switch on
  through `printed_two_color_frames`); until then the landing main gave
  them — the 2007 frame where THAT is verified, nearest with the
  `future-redrawn` reason (`Outcome.fallbackOnceVerified` →
  `FrameMatch.onceVerifiedFallback`), else M15 (MB2's three textless
  printings stay `textless/future`'s); a colourless card that is no
  artifact never lands or remixes there (the registry's kind misfit asks
  `colorlessFrameFits`, as the save's gate does). The request log: the old
  `future+future-redrawn` rows are TAKEN OVER (answered once the 2024 frame
  for the row's kind is verified, `lib/frames/frame-requests.ts`), and a gap
  row logged on the 2007 fallback is answered as its M15 row is
  (`signatureAnsweredOnceVerified` reads `fallbackOnceVerified`). An
  ADDITION: no bump, no sweep (no card is stored on it; its first ticks are
  v80's). `docs/FRAMES.md` "The
  Future Sight frame (4.15)", "The lilac colourless frame (4.15b)", "The
  futureshifted land in its colours (4.15b)", "The futureshifted textless
  body (4.15c)", "The futureshifted frame's 2024 redrawing (4.15d)".
- The coloured borders (TODO 4.30 white, 4.69 gold, 4.78 silver):
  `frame_style.border` (`"white"`, `"gold"`, `"silver"` or absent = black;
  the form and an edit's patch also say `"black"`, never stored) — a card's
  own choice on the frames whose `PROFILES` entry declares the colour
  (`whiteBorder` / `goldBorder`: `retro`, `retroland`, `modern`,
  `modernland`; `whiteBorder` also on the 1993 pair, UNLIMITED's (TODO
  4.30b, owner 2026-12-09 — never Revised / Fourth Edition / Chronicles,
  other drawings: their imports keep landing nearest and black there, gap
  `later-white-1993`, read by SET — `ALPHA_WHITE_BORDER_SETS`; the white is
  judged PER LANDING: the import marks an Unlimited printing alone
  `printed_border_unlimited`, the pair's slot draws an imported white only
  from one (`importedOnlyFrom`, `importedWhiteDrawn` — `importedAnatomy` and
  the compare preview), so every other printing's white stays on the 1997 /
  2003 frames as before);
  `silverBorder`: the four and `m15`, `m15artifact`, `m15land`; never the
  reprint look). ONE door, `lib/cards/card-border.ts`
  (`resolveCardBorder`, `cardBorderDataUrl`, `cardBorderRgb`,
  `cardBorderCorners`, `cardBorderBackdropClass`, `profileDrawsBorder`,
  `CARD_BORDER_COLORS`): both renderers, both finish masks, the corner
  fills, the tile's backing, `normalizeAnatomy` and the creator read it — a
  new colour is added there, never as another `=== "white"`. A NEW card
  starts BLACK (with the text alignment, the other anatomy key no default
  stamps), an import follows `border_color` (`printedBorderOf`). Each colour
  is ONE inline SVG, the same `data:` URL in the preview, the bake and both
  finish masks: the white (`lib/cards/white-border.ts`) over the master's
  own black border with a black keyline — 3 px on 1997, 4 px on 2003 —
  drawn INSIDE the frame box; the gold (`lib/cards/gold-border.ts`, the
  World Championship decks') ONE ring over the black border AND its
  anti-aliased edge pixel (82 / 74 / 81 / 74 px on 1997, 72 on 2003) with
  NO keyline — the decks print none; the silver
  (`lib/cards/silver-border.ts`, the Un-sets') the white's ring and keyline
  in silver on the old frames, and on the 2015 frame a traced shape — the
  black border eroded by 4 px, the bottom border left black on a curved
  foot, a crowned variant when the card draws its crown (both renderers
  pass `crowned`) — GENERATED by `scripts/build-silver-border-path.mjs`
  into `lib/cards/silver-border-m15.ts` (never hand-edited; re-run it when
  the m15 master or the crown band is re-sourced: the unit suite's
  `--check` fails until then). The generator pins the outline's corners on
  the canvas edge (unpinned, the left edge was a dark sliver) and judges
  the rasterised paths over all 61 masters of m15 / m15artifact / m15land,
  plain and under each one's crown key: no frame pixel touched, the 4 px
  line kept, the border silver to the card's edge, the foot black — it
  refuses to write otherwise. The 1993 frame's white is its own recipe
  (`ALPHA_WHITE_BORDER`): the white to 7 px short of the frame and a GREY
  line (`#272320`, `keylineHex`) OUTSIDE it, and the frame with EVERYTHING
  on it — art, text, finishes — 6 px DOWN (`frameDyPx`;
  `cardBorderFrameDyPx` is the one answer): the bake draws the face in ONE
  wrapper that far down (`shiftedFace`: every other card's tree never
  passes through it), the preview translates the face's root, and the
  border (its image and its finish-mask rect, `cardBorderRectIn`) is drawn
  that far back up; its © slot is ON the border, so on the white the mark
  and a clean download's text take ONE flat dark ink
  (`CopyrightSlot.whiteBorderInkHex`, `copyrightSlotLayout`'s `border`).
  Square corners fill the border's colour
  where it reaches (`squareCornerFillsOf`, `cardBorderCorners`: every
  corner but the 2015 silver's bottom two), a bleed copies it out, and a
  tile backs the picture with it (`cardBorderBackdropClass`:
  `bg-[#ececea]` / `bg-[#a7884b]` / `bg-[#a2adb6]`, the 2015 silver over
  the card black; held to the hexes by tests). TWO whites (owner
  2026-10-12): `#ececea` on every DISPLAY
  surface (stored bake, thumb, OG, preview, the plain PNG round or square —
  the free Square too) and pure `#ffffff` in a PRINT file, i.e. everything
  `lib/render/card-print.ts` makes (ring, squared corners, bleed) — the
  `"print"` medium is passed by that path alone (`renderCardImage`'s
  `printLayer`, `squareCornerFillsOf(card, "print")`); never read a white
  as a literal. ONE gold, `#a7884b`, and ONE silver, `#a2adb6`, on screen
  and in print (Scryfall's templates' means; ink, not bare stock: a print
  file is the display Square pixel for pixel). The keyline is the same
  black in both whites and the silver ring. The creator offers them as ONE
  chip row ("Border", only the colours the frame draws,
  `frameBorderColorsOf`: Black | White | Gold | Silver on the old frames,
  Black | Silver on the 2015 frame). A re-picked chip is no edit: the
  chip SHOWN as picked writes nothing (the form may hold a colour the
  frame doesn't draw — a white or gold printing landed on the 2015 frame,
  shown as Black), Black (or the alignment row's Left) on a card that
  opened with no such key takes the key back OUT (`frameStyleWithPick`),
  and the import baseline reads the border and the alignment as the SAVE
  stores them (`withoutImplicitAnatomy`: "black", "left" and a colour the
  template doesn't draw are no key) — a click on the row never marks an
  untouched import Edited (an exact copy that saves).
  A printing whose frame draws no such colour keeps its landing, its
  border gap naming the colour's own item (`gapItemFor`: white 4.30, gold
  4.69, silver 4.78); the AI paths that save a real printing (Re-art's
  `border: "keep"`, the deck remix's mechanics) follow it as the import
  does. No ink sits on the 1997 / 2003 frames' borders: a profile may
  declare white or gold only beside a © slot inside the frame (a test
  holds it; their silver is the white's own ring) — or, the 1993 pair, a
  slot on the border that declares its white ink (held by
  `white-border-1993.test.ts`); on the 2015 frame the mark and
  the collector line sit in the bottom border, which the silver leaves
  black. The player's signature on a World Championship card's art is the
  picture's, never drawn. Never a sweep or a bump; `docs/FRAMES.md` "The
  white border", "The white border on the 1993 frame (4.30b)", "The gold
  border (4.69)" and "The silver border (4.78)".
- The List's stamp (TODO 4.76): `frame_style.listStamp` (`true` or absent; an
  edit's patch also says `false`) — the white planeswalker symbol The List
  (`set:plst`) prints in the bottom-left corner of its reprints, on the 1997 /
  2003 / Future Sight frames over a black tab cut into the frame's corner. An
  ADDITION: a new card starts OFF (never a default), an import of a `plst`
  printing turns it on (`printed_list_stamp`, `listStampOfPrinting`), a remix
  keeps its parent's; every save keeps it only on a template that declares it.
  ONE module, `lib/cards/list-stamp.ts`: the glyph is mana-font's
  `planeswalker` path (never a Card Conjurer file), ONE inline SVG the preview
  and the bake draw from the same `data:` URL ABOVE both sheens (with the
  holofoil oval), the FRONT face only (`withoutListStamp` for a back:
  `backPreviewData`, the preview's back props), never with a coloured border —
  white, gold or silver, `resolveCardBorder` (`resolveListStamp`). Declared
  through its lists (set right after the PROFILES literal in
  template-layout.ts): `LIST_STAMP_M15_TEMPLATES` (every portrait front of the
  black-bordered 2015 frame — a test holds each master #000 under the stamp),
  `LIST_STAMP_TAB_TEMPLATES` (the old frames' looks) — every other template in
  `LIST_STAMP_LEFT_OUT` with its reason: a NEW template is a decision (the
  test fails on one in no list). The Mystery Booster List's own look
  (2019-11-07 / 2020-03-13 printings) and the landscape cards are not built.
  Its COLLECTOR LINE is the SOURCE's (the 4.76 follow-up): Scryfall numbers
  a List printing `<source code>-<source number>` and the card prints the
  source's line ("174/285 C" over "KHM • EN", the 2015 style) — so its
  collector fields and style are the import of the source printing's, read
  from the SOURCE set (`listSourceOfPrinting`; `collectorSetCodeOf` names the ONE
  set an import fetches — never `card.set` for the line), never "PLST",
  the List number or the List date's style; the language and the ★ stay
  the List printing's own; no source set → no fields, and a style only
  where the List date settles it. A test holding outcomes to an origin/main
  recording maps through `tests/unit/scryfall/list-line-main.ts`.
  `docs/FRAMES.md` "The List's stamp (4.76)".
- Text alignment (TODO 4.21e): `frame_style.rulesAlign` (`"center"` or
  absent = left; the form and an edit's patch also say `"left"`, never
  stored) — a card's own choice on EVERY frame with plain rules boxes
  (`profileOffersRulesAlign`: not `textless`, the saga's `chapters`, a
  walker frame's `loyaltyRows`; a profile opts out with `rulesAlignSwitch:
  false`). A NEW card starts LEFT, an import stays left (owner 2026-10-07)
  — the one anatomy key no default stamps. Centred = every line of every
  rules box of the card (rules, reminder, flavour; halves and faces alike)
  on its box's centre: `RulesLayoutInput.align`, a whole-px indent per line
  per target, at EXACTLY the size, breaks and vertical positions of the
  left-aligned layout (`fitRulesLayout` fits the left twin first). A line
  whose centred place would land on a drawn keep-out or float (plate,
  stamp arch, shield, strip, reverse P/T) is HELD SHORT of it
  (`heldLineIndentPx`: the nearest clear indent, `HELD_LINE_AIR_PX` of air
  where there is room) — never a size step: Centred never sets a text
  smaller than Left and never clips one Left fits (owner 2026-10-07).
  Both renderers pass the card's value through `rulesAlignOf` and only
  draw the indents. A new template offers
  it by default — `rules-align.test.ts` names the ones that don't (the station pair, the textless promo pair and the borderless textless frame among them). Never a sweep or a bump; `docs/FRAMES.md` "The text alignment".
- The nickname (TODO 6.3, migration 0141): `cards.nickname` (NULL = none,
  never blank — BLANK_IS_NULL_TEXTS; Scryfall's `flavor_name`, the front
  face's on a multi-face printing) prints in the title bar and the card's
  own `title` in MPlantin italic on a dark plate hanging from the art
  window, as every black-bordered flavour-name printing does — ONE module,
  `lib/cards/nickname.ts` (`resolveNickname`: the plate is our own inline
  SVG, rim = the master's pinline colour, a pair's two over the 40 → 60 %W
  ramp, drawn with the frame and in both finish masks; the name line steps
  down in even HD px, then one "…"). Declared per PROFILES entry
  (`FrameProfile.nickname`: the M15-skeleton frames whose window opens at
  238 px — never devoid, station, tokens), the FRONT's `nickname` (a
  double-faced back's own is 6.3b's, below). The BORDERLESS plate (TODO 6.3a) is the
  same shape hung from the floating pill (`nickname.floating` on
  m15borderless / m15borderlessartifact / m15borderlessland — never the
  M15BORDERLESS base — and since 6.3c the borderless walkers, their pill
  higher so the plate rises 26 px with it and its name line 24 — 2 px
  under print's, its letters clear of the pill's keyline; even px
  (`WALKER_NICKNAME_PILL`, `lineRise`) — and the borderless double-faced
  FRONTS — and since 6.3b their two BACK bodies, `m15borderlessdfcback` /
  `m15borderlessmdfcback`, under the card's ONE switch): the pill's
  rim colours, and a crowned card drawn
  with its crowned master above row 236 and its plain master below
  (`nicknameCrownSplitFor`, the frame-split seam), the crown's two feet the
  crowned master's own pixels through windows beside the plate
  (`NICKNAME_CROWN_FOOT_WINDOWS`: `FrameWindowLayer` / `FrameWindowBake`,
  first in both finish masks) — outside the plate a plated crowned card is
  its crowned master pixel for pixel (a front's icon-well tail on the cut
  row aside — ≤ 9 anti-aliased px that change, darker at HD); never redraw a foot. An ADDITION,
  opt-in per card: drawn only with
  `frame_style.nicknamePlate === true` (an anatomy switch: new cards on
  where the frame draws it — `anatomyDefaults`, `useNicknamePlateFollow` —
  a stored borderless card keeps its look until its owner switches it on,
  under the Nickname field; 79 public / unlisted ones on production on
  2026-12-02). `frameDrawsNickname(layout, frameStyle)` is the ONE "does
  this card print its nickname" (the field's helper, the page's "Printed
  as", `~`); an import's short-form `~` counts only a frame that ALWAYS
  prints it (`frameAlwaysDrawsNickname`: a plate its owner can switch off
  never licenses the short form); a borderless double-faced face that
  lands on the bordered bodies (`borderless-dfc-face`: SLD #1502, VOW's
  Dracula series) keeps the `nickname` gap until 5.7 gives it a borderless
  body. A double-faced BACK's own nickname (TODO 6.3b) is
  `back_face.nickname` (jsonb, no column; a blank never stored): kept only
  on a back WITH a body (the save and the import — each face's
  `flavor_name` its own), printed only where that body declares the plate
  (`backPreviewData` hands it on there, never to a body-less back, a second
  part or a token's back), with its own field on the Back face tab and its
  own page line ("Back face printed as / also known as",
  `backNicknamePageLine`); not searched yet. A card
  without one draws byte for byte as before: a preview / row / patch names
  the key only when it holds one, a new card's insert only then, and an
  edit sends it only when the field changed (`nicknameBaseline`, the
  footer's rule). `title` stays the card's name everywhere else (slug, H1,
  canonical, decks, hubs, AI); the page `<title>` is "Name (Nickname):
  custom MTG <type> by @user" (`cardTitleWithNickname` inside
  `cardPageTitle`, `lib/cards/card-meta.ts`: the handle, then the type,
  dropped to fit 60 characters — never the name), the JSON-LD `alternateName`, the line under
  the H1 "Printed as" only where the frame prints it, else "Also known as"
  (`nicknamePageLine`); an idea or an AI fill that names a new card or a
  REMIX forgets the nickname of the card before it, and a remix renamed by
  hand clears it ONCE on leaving the title (`clearRemixNicknameOnRename`;
  an edit keeps it); gallery search
  (search_vector weight A + the ILIKE half) and My Cards' search read it. A
  print-typography "name" field (both faces).
- CARDNAME / `~` (TODO 6.2): `~` and the capitalised word CARDNAME in rules
  text draw as the name the title bar PRINTS (the nickname where its frame
  draws it, else `title`; a second face / back its own name — a back's own
  nickname where its body prints it, `backBodyLayoutOf`) — at RENDER
  time, never at save (the stored text keeps the token, so a rename
  follows): ONE function, `withSelfNames` (`lib/cards/self-name.ts`), called
  on the card each renderer is handed before any layout reads the text
  (rules, walker / saga / station rows, the back's rules; never flavour);
  the card page's description reads `storedRulesTextWithSelfName`. A card
  stored before it with a literal token is flagged by migration 0142
  (`frame_style.selfName: "literal"`, drawn as typed); EVERY rules area
  holding a token (rules, walker / saga rows, station tiers, a back's /
  second part's rules) offers "Print ~ as the card's name"
  (`SelfNameLiteralNote`: one way — an edit's `frame_anatomy.selfName:
  "name"` — and it hands the focus on as it goes). Every new card has no
  key. A face with no name keeps its `~`. An imported FLAVOUR-NAME
  printing writes its own name as `~` (`oracleSelfNamesAsTokens`: the whole name; a legendary's short form only
  where the printing's AND the landing frame print the plate; never a rules
  word or keyword — `lib/cards/card-names.ts`, shared with the AI remix;
  a plain import keeps Oracle's name). CARDNAME is a word: no letter, digit or
  underscore on either side (Unicode's in TS; 0142 the same as
  `(?<![[:alnum:]_])CARDNAME(?![[:alnum:]_])`). The rules
  toolbar's words row (`RulesSymbolToolbar selfReference`): `~`, the
  card's "this …" (`selfReferenceFor`) and the keywords with their reminder
  text only when ticked — `lib/cards/keyword-reminders.ts` is DATA, the CR
  rule numbers sourced and dated (`CR_SOURCE`).
- Each part in its own colour (TODO 4.26): `frame_style.partColor` (an
  addition, drawn only `=== true`; a new card on split / aftermath /
  prepare starts on through `useSecondPartColorFollow` — never
  NEW_CARD_ANATOMY — an import follows the printing, a stored card keeps
  its look) with the second part's colour on `back_face.color_identity`
  (`partColorFromCost`, `lib/cards/part-color.ts`; empty = the card's).
  A split / aftermath card's `color_identity` stays the WHOLE card's (M2:
  Fire // Ice is red + blue); its first half's frame colour is
  `frame_style.firstPartColor` (frame data, never read for behaviour; the
  gate reads `frameGateColors`). Imports and AI remixes take the look on
  only where both parts are verified (`partColourVerdict`, M1) — else off,
  never a refused save after the art. The AI dialog's PAGE kinds
  (adventure, Prepare, Omen — `LAYOUT_PAGE_KINDS`, owner 2026-12-06) are
  never M2: the card is its CREATURE's colour, the spell's page its own, as
  an import keeps them (`pageKindColourProblem`; the fit holds the spell to
  the card's colour where its page isn't verified).
  Split / aftermath draw the second part's master past a hard seam in the
  masters' black gutter (`partColorSeam`, `cardFrameSplit` — the
  twoColorSplit machinery on an axis, both renderers, both finish masks,
  the preload); the Prepare spell's page is a `partPage` overlay
  (`prepare/page/<key>`, `partPageKeyOf`) over the creature's master or its
  pair master. The second colour is gated in its own colour
  (`partColorGateError`). The creator's import resolve reads the same gate
  colour (`importFrameColorKey`: the first part's wherever the import keeps
  the look on — never the gold `m`, which no part paints), an import's kind
  change is judged in it where its frame has it, and a resolve never stands
  an EXCLUSIVE kind (emblem, Prepare, Omen, Room — `isExclusiveKind`) in on a
  frame it refuses. Adventure and flip: not built (owner decision).
  A frame drawn in each part's colour past a seam — split, aftermath, the
  Room, the MH2 sketch aftermath (`PART_BY_PART_REFERENCE_TEMPLATES`,
  `lib/cards/frame-reference-validation.ts`: every profile with a
  `partColorSeam`, a test holds the two equal) — is verified PART BY PART
  (owner 2026-12-05): a two-part printing (Scryfall `split` or `aftermath`
  layout) references either part's colour there, or its whole card's — a
  PART's colour only from a printing of EXACTLY that frame
  (`exactOnTemplate`: never a Fuse split on split, never the sketch Road //
  Ruin on the plain aftermath). On every row of every frame a reference
  whose match there is `nearest` or carries a gap is a WARNING, never a
  refusal. The Prepare and Omen pages keep the whole colour.
- No SHOWCASE frame is any kind's stand-in (owner 2026-12-05):
  `resolvePublishedFrame`'s "any frame of the kind in this colour" fallback
  skips the Frame section's showcase group (`FrameChoice.group ===
  "showcase"`), and so does `firstAvailableFrame` (the kind chips, the AI
  dialog's kinds, the frame gallery read it through
  `kindHasAvailableFrame`): a showcase is worn only where it is ASKED for (a
  pick, an import or a remix naming it, a candidate by name, a stored
  frame); with nothing else the asked frame moves colour or the answer is
  `unavailable`, and a kind with only showcases ticked stays dark.
  `PICK_ONLY_FRAMES` (the MH2 sketch walker) also keeps a frame out of the
  random draw. The creator's import lands only in the card's own colour on
  a frame (`importFrameColorKey`, as the import chooser and `remixFrameFor`).
- The fuse dress (`fuse`; TODO 4.7's fuse): the split frame's Variations
  skin for fuse cards — Card Conjurer's 'Fuse' pack moved onto the prints
  as split's (`FUSE_HALF_RECUT`: split's two blocks, the spine RESAMPLED
  row by row through `shiftBlocksRgba8`'s `resampleZones` — the joined name
  and type bars and the fuse bar cross it; every black row byte for byte
  split's; bucket only), split's slots with each box ending at 1331 px, and
  the full-width fuse bar (`FrameProfile.fuseBar`, 56 px, centred). The
  bar's words are the CARD's, read at RENDER time and never stored
  (`lib/cards/fuse.ts`: `cardFuseBarText` — the first half's Fuse line,
  else the second's, as typed; every other Fuse line is dropped, the
  creator's note says which — and `withFuseBarHalves` beside
  `withSelfNames` in both
  renderers: each box drawn without its Fuse lines); the bar is ONE line
  (`fuseBarLayout`: the ladder to the floor, then one "…", "…)" inside a
  reminder — never past the rim); every other frame draws the text as
  before, and no Fuse line is an empty bar. A Card Idea on the dress with
  no Fuse line keeps the card's (the Prototype's way). Each half in its own
  colour as split's, the bar FADING across the seam as print does: pre-cut
  pieces `fuse/barfade/in|out/<key>` (`FUSE_BAR_FADE`) through the
  `partBar` overlay, keyed by `AnatomyFacts.partSeam` (`partColorSplitFor`'s
  two masters) — never a blend in a renderer. An ADDITION: no bump, no
  sweep. Imports: judged PART BY PART — on the dress only with BOTH halves'
  colours verified there (`partColourVerdict`, each half's own: no 2015
  print on `fuse/m`, a 2003 gold // gold one there nearest), else
  main's landing with "not yet verified in <the missing halves' colours>"
  (`partColourKeysMissing`; the Universes Beyond four then their dress's
  gap, 4.25); `fuse/2015+fuse` exact there (`fuseOnceVerified`; the
  Universes Beyond four nearest), DGM's 2003 printings nearest
  (`fuse/older`), the playtest cards unchanged. Every pass on a match
  naming the dress keeps the STATIC match beside it (`printed_fuse_main`,
  on the dress or short of it); a second finalize — every remix, the Bulk
  Customize / Re-art planner — restarts from it (`fuseMainPatch`) and lands
  as a first pass would, the part colour judged again. The AI (its own PR,
  owner Q10–Q16 "as recommended", `lib/ai/fuse-design.ts`): the dialog's
  Split kind offers "Split | Fuse" (`AI_LAYOUT_SKINS`, the taught skins of
  a layout kind's frame; `layoutDesignTemplate`: the Fuse pick, or Surprise
  me on a card wearing it — a Split pick is split's prompt byte for byte;
  Fuse offered only in colours split is published in, the Split chip judged
  on split alone);
  the text saved is Oracle's, the Fuse line ENDING EACH half (lint errors,
  the normalize respells and moves, the autofix appends; two card types a
  WARNING); the fit is part by part and a half the AI wrote must end with
  its line, the bar never empty (`fuseTextMiss`; a kept half is the
  maker's); short of it for a COLOUR, split with the line in each box and
  the maker told (`skinMiss` → `fuseMoveNotice` → `frame_notice`, never
  redone) — a TEXT miss is never put on split: redone once, then refused,
  and a kept text with no Fuse line is refused before the model
  (`layoutPrecheckError`, which judges a kept colour on the dress or split);
  the creator never re-tries a SEAM skin the plan fell back from
  (`skinBeforeFill`: no `partColorSeam` skin) and judges a part-coloured
  fill in its first half's colour (the save's gate: `fuse/m` need not be
  ticked); `secondHalfSharesPicture` reads the profile (seam + second
  window); a rules fill on the dress
  sends `fuse_text` (`mergeFuseFill`: the half's own line kept, print's
  where none); a printing's remix lands where its import lands (with no
  Fuse line in its text: split), an own one keeps the dress only where its
  part verdict passes and a half holds its line (else split, both halves),
  the renaming never touches
  a Fuse line on either half (`keepBackLine`) and `sameFuseShape` →
  `REMIX_FUSE_SHAPE_LOST` before the art. No ONE-FACED design lands on it
  (`withoutFuseFrames` in `resolveGeneratedFrame`). References part by
  part (`PART_BY_PART_REFERENCE_TEMPLATES`); a `digital` printing (Magic
  Online / Arena) warns on every row, never refused. A NEW split card
  FOLLOWS its Fuse line (owner Q1, `lib/creator/fuse-follow.ts`): while
  either half holds one (`fuseBarText`, the bar's own reading) it wears the
  dress, else split — each only where its save passes the save's own gates
  (`fuseFollowSaveRefusal`: createCardAction's frame gate in
  `frameGateColors`' colour, its second-part colour gate while each part
  is in its own colour, its kind gate — held to the action case for case),
  else it stays. ONE answer for the card as it stands (`fuseFollowTarget`),
  asked again on every input change — the Fuse line, the kind, the card's
  colour, the first part's own colour, the part-colour switch, the second
  part's cost or colour — and taken one step at a time (`fuseFollowStep`,
  the token text box's rule): it moves only a frame it would itself have
  chosen for the inputs it last judged, so typing order never matters for
  a card the maker typed, a frame an import, an idea or an AI fill settled
  on stands until the maker's own edits change the answer to it, and an
  edit undone (inputs back to the settled ones, the card still on the
  settled frame — a kind round trip too) never moves, while a card moved
  off that frame (a pick, a kind round trip) follows; on the dress the
  second part is judged in the colour it ASKS for
  (`intendedSecondPartColors`: the cost's while it follows the cost — a
  red // {W} card waits for `fuse/w` beside `fuse/r`, never a dress that
  draws that half red). Both gates read the set the action gates with: the
  published one in `frameGateColors`' colour, the pickable one only for a
  save the creator flags as a frame preview (`frame_preview`, ungated —
  the flag asked of the card being judged, before an edit as after). The
  text waits `FUSE_FOLLOW_SETTLE_MS` (400 ms) after the LAST keystroke
  (each one restarts it) or a blur — never a flip while typing; the wait
  dies with the form. A Variations pick sticks (`fusePinnedRef`; another
  kind is automatic again); an import, an AI fill or an idea SETTLES it
  (`settleFuseFollow`: an import lands where the import lands it and saves
  untouched, an AI fill where its plan landed it); an edit or a remix never
  moves; the walk-through pins its combo. On the
  dress alone the Text step shows ONE note under each half's rules toolbar
  (`components/creator/fuse-bar-note.tsx`, never a live region): "The bar
  prints your card's Fuse line.", Add Fuse while no half holds one
  (`withFuseLineAdded`: the canonical line on the FIRST half's text, an
  ordinary edit; the button hands the focus to the half's rules box), and
  one sentence naming every Fuse line the bar never draws
  (`fuseBarNoteOf` / `undrawnSentence`); every other frame renders nothing
  of it. `docs/FRAMES.md` "The fuse dress".
- The art's automatic fit (TODO 3b.18): a picture that lands on a card
  (upload, a real card's art, an import, an AI picture) takes
  `fitArtToWindow()` (`lib/cards/art-fit.ts`: fill the window, show the
  centre) — never three literal numbers — and is "untouched" exactly while
  its position EQUALS that fit (`isArtFitted`; no flag, no column). Only an
  untouched picture is re-fitted on a frame / kind / colour / face change; a
  hand-set one is carried (3.23) or left alone, and a stored card's numbers
  are never rewritten by opening it. A zoom-out STOPS AT 100 % (owner
  2026-10-12: under it the window is part empty on the card): every hand
  zoom goes through `stepArtZoom` (floor = `min(current zoom, 1)`, so a
  stored zoom under 100 % opens as stored, never goes lower and only climbs)
  — a creator rule; the validator, the database and the renderers keep
  0.5 – 4, and no automatic path (landing = the fit, carry = the maker's
  zoom) makes one.
- The owner's own mana symbols (beta tool `custom-symbols`, 0193; drawn
  since layout v76): `{*CODE}` in a cost or rules-style text is the CARD
  OWNER's symbol for every viewer — ONE reading, `lib/symbols/symbol-token.ts`
  (the tokenizer's `custom` token, the suffix `*code`, the key `*CODE` in the
  owner's `PipOverrides`, which `getPipOverrides` fills from `custom_symbols`
  too, removed ones included). Its picture draws as a custom pip's; a code
  with no picture draws the placeholder (`manaGemSpec` `kind: "blank"`), never
  nothing; an unknown `*…` token's suffix never reads as a code. The bake
  fetches only the codes a card names (`pipOverridesNamedIn`); a symbol made
  or re-pictured re-bakes the cards that name it (`lib/symbols/rebake.ts`).
  A symbol's name and code are public: no strong language (refused on the
  field, `lib/symbols/actions.ts`) — and only the SERVER writes them (0205,
  owner 2026-11-11: no API role inserts a symbol or updates its `name`, so
  the check can't be skipped through the database API; the insert and the
  edit go through `wordsClient()` — the service role, after the tool's gate
  and the words' check, every statement held to the caller's own
  `owner_id` — while the picture, remove and restore stay the owner's own
  role under RLS; never teach the database the word list for this). What it MEANS (PR 3) is its maker's
  declaration, read through the owner's `SymbolMeanings` (`getSymbolMeanings`,
  the same read as the pictures; removed ones included): `manaValueOfCost` /
  `deriveColorIdentity` / the AI's `parseManaCost` take the map — without it
  a `{*CODE}` counts 0 and no colour. A code the owner has NO symbol for is
  refused where it is ADDED: the creator's field error (`cardFormSchemaFor`'s
  symbol context) and both card actions (`lib/symbols/card-check.ts`, every
  caller; an edit never about a code its stored card already named); the
  AI's lint refuses any code it wasn't given. The delete guard's in-use
  check reads the name and nickname too (0195). PR 4: the creator's cost
  picker and rules toolbar offer the maker's live symbols only while the
  tool is open to them (`listOwnSymbolChoices` → `OwnSymbolsProvider`); a
  list of OTHER people's cards reads each card owner's symbols in ONE batch
  (`readOwnerSymbolsOf` → `DeckItem.ownerSymbols`, the play exports'
  `BuildContext.symbols`) — never a code's letters as colours; the deck
  add box's results too (`AddCandidate.ownerSymbols`, PR 6). PR 5: a
  remix of ANOTHER maker's card brings the parent owner's symbols it names
  (codes the remix DRAWS or prints through `~` that its parent names too,
  `carriedSymbolCodes`) into the
  remixer's set before the save's symbol check (`adoptRemixSymbols`,
  `lib/symbols/remix-copy.ts`: a new picture in their folder, one upload
  counted, the row written by the service role whatever their tool access;
  kept REMOVED at 20 live, refused at 60 rows, taken back when the card
  isn't saved — but one another card of theirs names by then); a code the remixer already has stays THEIRS, and the
  creator shows the remix that way (`withRemixParentSymbols`) and says so
  (`remixSymbolsMessage`). PR 6: the AI
  designer is told the maker's LIVE symbols only while the tool is open to
  them (`designSymbolsFor` → `DesignBatchInput.ownSymbols`, the card job and
  the fills; never another user's, never a removed one) and may use them on
  the front face / first part; none = main's prompt and payloads. Every
  other `{*CODE}` a design holds after the judge is replaced — on a back
  face or second part every code (`withoutUnknownSymbols`,
  `lib/ai/own-symbols.ts`) — and the card job's step refuses one deleted for
  good since the plan BEFORE the paid picture (`generatedCardSaveRefusal`;
  the paused deck remix builds its own payload and is not covered).
  `docs/FRAMES.md` "The owner's own symbols".
- Print typography (TODO 6.11): `printTypography(text, field)`
  (`lib/validation/print-typography.ts`, pure, idempotent) turns what a plain
  keyboard types into what a card prints — curly quotes and apostrophes
  (`'90s`, `{T}'s`), ` - ` / `--` → an em dash, a rules line's leading `- ` /
  `* ` → `•`, a flavor line's leading `-` → the attribution's `—` — and never
  reads inside `{…}` or a URL. It runs in the creator when a text field loses
  focus (one `onBlur` on the form; an AI fill, an idea and a Scryfall import
  land converted through `printTypographyPatch`) and on the server in BOTH
  card actions: a new card whole, an EDIT only in the fields whose text the
  save changes (`withPrintTypographyUpdate` — a stored card never changes
  where it wasn't edited; never a migration, bump or sweep); an italic twin
  is never converted on its own but WITH its words (`twinTypography`: the
  words converted, the twin's style carried onto them by `restyleOnto`, so
  it always strips back to them — the server, a patch and the field's blur
  alike; words left as they were leave its characters too). A character it
  may introduce is listed in `PRINT_TYPOGRAPHY_CHARACTERS` and must have INK
  in every face that draws that field (a test reads the font files) — so no
  U+2212: MPlantin's is an EMPTY glyph, rules text sets it as a hyphen. A new
  text field of the card is added to `typographyFieldOf` and the server
  helpers together. Stored text now holds ’ “ ” — where people TYPE ' " -:
  anything that matches a typed string against a title or a name folds both
  sides with `typedForMatching()` (My Cards' search, the deck's card picker,
  the deck copy-limit names) — the gallery's SQL title search folds the same
  six characters (migration 0136; a test holds the two tables together).
  Never compare a query with a stored title character for character.
- Automatic tags (owner 2026-10-30): a NEW card's Tags field follows what
  its rules text and subtypes suggest — every face's and part's (the back,
  a split card's second half), its NAME never ("Wrath of God" is no God) —
  ONE function, `autoTagsFor` (`lib/cards/auto-tags.ts`: a fixed vocabulary
  of plural tribes, CR keywords and themes, never a word the maker typed; a
  tribe from rules text only in a tribal phrase — "Goblin creature token",
  "Elves you control", "other Merfolk", "Dragon spells"; reminder text read
  as nothing; ≤ 6) — until the field changes under anything else (the
  maker, a challenge toggle, an AI fill that writes tags;
  `stepAutoTagsFollow`, `lib/creator/auto-tags-follow.ts`, wired by
  `useAutoTagsFollow`, which reads the field through `getValues` — a
  StrictMode re-run must not end it); Start over starts it again. Create
  mode only and never a deck-card proxy (`/create?deckCard=`, whose
  "unchanged" baseline is the reset after its import): an edit never
  rewrites a stored card's tags, a remix keeps its parent's, and the AI
  jobs and the deck remix save what they did (no server-side tagging — it
  would put back a tag the maker removed). A creator import is a new card:
  it follows.
- Exact copies (owner 2026-11-06, migration 0183): a card still EXACTLY
  the real card it was imported from — ONE test, `isExactCopyOfImport`
  (`lib/cards/exact-copy.ts`: `importEditStateOf === "unchanged"`, the
  deck's "Imported") — is never saved new and never public. The creator
  disables Save on an untouched import (`ExactCopyNotice`: add the real
  card to a deck as its printing, no card slot) and `createCardAction`
  refuses one (`EXACT_COPY`); an edit that leaves a public card an exact
  copy saves it UNLISTED (`exactCopyUnlisted`); My Cards' bulk publish
  skips them (`skippedExactCopy`); the hourly `/api/cron/exact-copies`
  (`unlistPublicExactCopies`) moves any public one to unlisted and tells
  its owner once (`exact_copy_unlisted`). No list function changed: the
  gallery, hubs, trending, sitemap and profiles already leave unlisted
  cards out. A card with no fingerprint (from scratch, a remix, an import
  changed before its first save, one saved before 0144) is customised.
- AI provenance (TODO CP1, migration 0162): `cards.ai_fields` = the PARTS
  whose current content AI wrote (`title`, `cost`, `type_line`,
  `rules_text`, `flavor_text`, `stats`, `art` and `back.…`;
  `lib/cards/ai-provenance.ts` is the ONE vocabulary and the page's rule —
  "Card generated with AI" = every text part the card has is AI's, "AI
  helped with parts" = some, "Art generated with AI" on its own). The
  database keeps it honest (`cards_track_ai_fields`): an API role never
  writes the list (insert naming a part / update changing it →
  insufficient_privilege), an API role's edit that CHANGES a part's columns
  drops that part (never guessed from text; the rules part is `rules_text`
  AND rows `face_content` already held — NULL → rows is an untouched edit's
  dual write and drops nothing; `printed_types`' NULL and "" are two
  values), and the
  ART parts are derived
  on every write from the picture's address — only `persistGeneratedArt`
  names a `card-art/<user>/ai-…` object (a remix copy keeps the prefix,
  `remix-media.ts`); never give another writer that prefix. Text parts are
  added by the service role alone (`add_card_ai_fields`, through
  `lib/cards/ai-provenance-server.ts`): the AI jobs for the cards they write
  (never in the card action's payload — the pinned payloads stay main's), and
  the card actions for the creator's CLAIMS (`ai_fields` on the payload, sent
  only when non-empty: the parts an AI fill / idea wrote that the field still
  holds), each kept only where a server-written `card_ai_receipts` row holds
  the same text — written when the SERVER plans it (the fill job, the card /
  deck job's design, every ideas batch), never from a job row's `plan`,
  which its owner may insert (0059); a remix inherits its parent's unchanged
  AI parts (a deck remix's names are made in its step). A new AI path that
  writes card text records a receipt at plan time or marks its card from
  server-held output; page data only — no renderer or bake reads it.
- Flavour's upright words (layout v71): a balanced `*…*` pair on one line of
  FLAVOUR text is Scryfall's markup for words the print sets ROMAN inside the
  italic — stored as typed (no migration), read ONLY through
  `lib/cards/flavor-markup.ts` (`flavorSegments` → the rules layout's
  `flavorRuns`, measured in the roman face; the stars never drawn;
  `stripFlavorMarkup` for a plain-text surface; `hasFlavorMarkup` = the
  sweep's scope, mirrored by the owner's SQL). Any other star is printed;
  rules text has no markup. Print typography never converts a star and
  reads a quote through them.
- Italic text (layout v81, migration 0219; owner-approved 2026-12-10): ONE
  markup, `*…*`, ONE module, `lib/cards/text-markup.ts` — flavour's v71 pair
  (balanced, one line, nearest star, a non-space non-star inside each edge)
  plus, in every field but flavour, a letter or digit inside (`*/*`, `X * Y`,
  `**` print as typed); a `{…}` symbol and `~` are letters, a symbol never a
  delimiter (`{*CODE}`); its spaces are ONE explicit class both TS and SQL
  read (`MARKUP_SPACE_CLASS`: JS's `\s` + NEL — never `\s` /
  `[[:space:]]` there). A span SWITCHES the style: italic in upright text,
  upright in reminder text / an ability word / flavour / the nickname
  plate's name.
  BEHAVIOUR NEVER SEES A STAR: rules, flavour, rows and the Types words
  (`printed_types`, display only) keep their spans inline and every plain
  reader strips them (`stripTextMarkup` / `plainRulesText`: the card page's
  meta, JSON-LD and `<title>`, search's vector, tags, keywords, tokens,
  exports, the AI's reading, the profanity detector — restyling a word is
  no edit of it; the page's "Card details" block alone DRAWS them, from
  `cardTextFacesOf`'s `styled` texts — every other field of a face stays
  plain — by the same grammar, `<em>` / upright inside reminder text; `typeLineWords` /
  `buildTypeLine` and the Types derivations read the words, the renderers
  `buildTypeLineMarkup`); the NAME and the SUBTYPES never hold one — their
  styled forms are DISPLAY TWINS (`cards.title_markup`,
  `cards.printed_subtypes`, the same keys in `back_face`), stored only while
  they hold a span AND strip to their column (`twinMarkup`,
  `lib/cards/markup-twins.ts` in both actions: a stale twin is dropped,
  never drawn; a rename clears one) — never read a twin for behaviour, never
  write one past those helpers; the behavioural columns themselves
  (`subtypes`, `supertype`-built words) print their stars as typed
  (`buildTypeLineMarkup`'s literalStars). The creator's Name / Subtypes
  fields are VIEWS of the words and the twin
  (`components/creator/markup-fields.tsx`); on an edit or a remix the
  Subtypes field is READ-ONLY (`locked`): its I button changes the stars,
  never the words, an edit sends `printed_subtypes` only when the styling
  changed, and the update action takes it ONLY as the stars of the STORED
  subtypes (`printedSubtypesEditRefusal`: else the typed field error
  `SUBTYPES_WORDS_LOCKED` — a twin beside `subtypes` that differ from the
  stored ones ITEM BY ITEM too, so a twin's save never changes the array;
  the server never locked `subtypes` otherwise); the I button
  (`markup-button.tsx`: NAMED for its field — "Italic, Title", "Italic,
  Rules text", flavour's "Upright, Flavor text" — aria-keyshortcuts, the
  field's focus kept; a keyboard press
  reads the selection the field had BEFORE its blur's typography —
  `lib/creator/selection-map.ts`) and Ctrl / ⌘ I in that field only — the
  rules toolbar's routes through `insertToken(MARKUP_TOGGLE)` into the box
  the maker was LAST in (`use-focused-box.ts` in every multi-box editor);
  a mode's list mark stays outside the stars.
  The display face has no italic: a styled run is SLANTED
  (`lib/cards/styled-line.ts`: `skewX` at SLANT_TAN 0.21, Satori's two
  decimals, about the baseline; runs at explicit KERNED widths —
  `lib/cards/display-kern-metrics.ts`, generated — a correction before an
  upright letter, the lean as the row's right margin) and EVERY fit of a
  band line counts it (`withMarkupMeasure`: the name, the type line, a
  second face's bars, the nickname plate, small caps); a body-face band
  (1993 / 1997 / 2003 type lines, the plate) uses MPlantin's real italic. A
  line with no span draws its plain string as ever. Stored cards keep their
  look: 0219 flagged every card whose rules areas or Types words held a
  span (`frame_style.markup: "literal"` → `withLiteralMarkup`, every star
  as LITERAL_STAR; the editor's one switch "Print *…* as italic", an edit's
  `frame_anatomy.markup: "italic"`; the flag moves no `updated_at`), and
  both card actions STAMP `markup: "italic"` on any row they write whose
  rules areas / Types words hold a span (`withItalicStamp`,
  `lib/cards/markup-twins.ts`: never on a card without one) so 0219, should
  it run after a save of this code, skips it; `~`
  draws the PLAIN name with its stars literal (`withSelfNames`). v81's card
  scope is the display TWINS alone (`italicTextChanged`): a rules-area span
  is never what the sweep draws italic, so a database 0219 has not reached
  re-bakes nothing — and `selectBakeColumns` hands a missing late column on
  as NULL (an ABSENT one reads "affected" to every scope); so do the
  exact-copy reads (`selectExactCopyColumns`) and the download's
  `hasServableStoredRender`, and a twin save on such a database is refused
  in words (`ITALIC_TWINS_UNAVAILABLE`), never saved without it. The import fingerprint is v2 (the twins), a
  stored v1 still matching a card with none. `docs/FRAMES.md` "Italic
  text".
- The display face is Beleren Bold P1.01 with its 21 collision-guard kerns
  (K→y, R→j, f→l, f→i…) at 0 (layout v72; print sets them tight): the pairs
  are DATA in `lib/cards/display-kerning.ts`, written into BOTH
  `public/fonts/Beleren-Bold.ttf` and `.woff2` by
  `scripts/fix-beleren-kerning.mjs`, then `generate-font-metrics.mjs`. A
  re-import of the font goes through that script (the unpatched pack file
  fails `tests/unit/cards/display-kerning.test.ts`); a pair joins the list
  only with print evidence, as its own bump. An accented right letter is its
  own record, zeroed only where listed (fí; fì / fî / fï keep the font's
  wider kerns). A scan that judges stored bakes against the card scopes
  without baking selects `SCOPE_CARD_COLUMNS` through `selectScopeColumns`
  (`lib/cards/bake-select.ts`): a scope column it leaves out reads as
  "owes the bump" on every card.
- An EDIT never changes a field its maker did not touch (#524 + its
  follow-up; `tests/unit/components/creator-clear-fields-save.test.tsx`,
  `creator-footer-and-create-clears.test.tsx`). The editor resends the
  revisable fields as stored; an EMPTIED optional text travels as `null`
  (`updateCardSchema`), which clears the column — omitted leaves it alone,
  and a blank `""` sent to either card action is NULL in the row
  (`withBlankTexts`, `BLANK_IS_NULL_TEXTS`; never `printed_types` or
  `footer_text`, where "" and NULL mean two things). `footer_text` has THREE
  values (migration 0090): NULL = the profile default, resolved at download
  time; "" = explicitly none; a text = the card's own — the field shows the
  default on a NULL row, so an edit sends it ONLY when it differs from what
  it opened with (`footerBaseline`: what the form last SET the field to —
  it follows a save of the session, never prop churn). A walker's / saga's rows save through `submittedRulesOf`
  (`lib/creator/structured-rules.ts`, the preview's rules text too): the
  hidden textarea's copy of the rows never travels once they are all
  removed (new card, remix and edit alike), and on an edit rows that still
  read as the rows the form OPENED with keep the stored text byte for byte
  (the rows serialize canonically — "-2:", "I, II —" — and a text spelled
  "−2:", or the NULL of a card stored with its rows alone, must not be
  rewritten by a retitle). "Read as they opened" counts EVERY row that
  holds a text — a saga row with no chapter number too (a marker the editor
  can't read, "XI —"): removing or editing it is an edit, and so is
  dropping the stored marker a row carries (below). The one write an
  untouched edit still makes is the dual write: a walker / saga stored as
  plain text gains `face_content` — which the renderers read BEFORE
  `rules_text` (`resolveLoyaltyRows` / `resolveSagaChapters`), so it is
  skipped where the rows cannot say all the text does (that unnumbered
  row): the card stays plain text and draws as it did. The dual write is
  made only where the rows pass the server's `faceContentSchema` (6 rows,
  chapters I–VI, a three-digit cost, 600 characters a row, a 400-character
  intro — limits that are NOT raised for it) AND resolve to what the stored
  card draws today; else `keepsStored`: the text byte for byte and
  `face_content` NOT SENT (a seven-line walker, a chapter VII, "I, XI —",
  "II, I —", which the rows would re-order) — main refused the first two
  whole and redrew the last two on a retitle. `face_content` is left out
  only until a save of the session has gone out for that card
  (`savedUnderKey`: until the refresh lands "untouched" is read against the
  card as it OPENED, so the opened value is sent), and an edit's form schema
  (`cardFormSchemaFor(opened)`) checks nothing about rows that read as they
  opened. EDITED (or new — a remix) past the limits, a card saves as PLAIN
  TEXT: the rows serialized, `face_content` null, which both renderers
  parse back into the same rows (the editors say so under the rows); the
  server still reads each line as a row — one the stored card holds keeps
  its characters (`plainTextRows`, `lib/validation/print-typography.ts`).
  A saga row with a text and no chapter number is never dropped by a save:
  `sagaRowsNeedingNumber` puts "Pick a chapter number for this row, or
  remove it." on it and the save waits — never on an untouched edit. A
  save a row's chapter numbers blocked moves the focus to the first such
  row's chapter group (`data-field-anchor` `saga_chapters.N.numerals`,
  through `goToField`) and lists the rows above Save as links
  (`SaveBlockedRowsLine` — never a live region: the row's `role="alert"` is
  the one announcement). An EDITED saga save keeps the MARKER of every row
  whose numbers were not changed (the 3b.25 follow-up): the editor holds a
  chapter as numbers and writes them ascending, so a row whose stored
  marker says more — an order ("II, I —"), a numeral with no toggle
  ("I, XI —", "XI —") — CARRIES it (`SagaChapterFormValues.marker`, set by
  `sagaEditorRows`, `lib/cards/face-content.ts`, only where the numbers
  alone would not give it back; an ordinary row has none) and
  `submittedRulesOf` writes it while the numbers are still the marker's own
  (`keepsStoredMarker`), whatever else was edited — the row's text
  included: "II, I" as `face_content` numerals `[2, 1]` (the renderers read
  the array's order), a marker the rows cannot hold as PLAIN TEXT
  (`serializeSagaMarkers`; the server's `plainTextRows` reads it by marker).
  Numbers CHANGED on a marker that mixes numerals the toggles show with one
  they can't ("I, XI") are never saved short of it without a word:
  `sagaRowsLosingMarker` blocks on the row until they are put back or the
  maker presses "Drop XI" (the row's `marker` cleared — an edit by itself);
  changed on an order-only marker, or picked on one with no readable
  numeral ("XI —"), the numbers picked are the row's — and a row a save
  wrote from its numbers FORGETS its marker in that save (onSubmit, before
  its `reset`), never only at the refresh: put back inside that window, the
  numbers wrote the opened marker again ("XI —" back on a row just saved as
  "II —"). The keyed same-card reset keeps field errors (`keepErrors`): the
  refresh of the save before must not wipe a blocked Save's message. Never write a saga
  row's line from its numbers alone — `sagaRowsOut` is the one answer (a
  kind switch and the AI's context read it too; a kind switch keeps a held
  row's unreadable numeral too, `sagaRowsForKindSwitch`, TODO 3b.30). A walker whose loyalty
  badges touch on its frame gets a note under its rows
  (`lib/creator/walker-crowding.ts`: read from `layoutProfileLoyaltyRows`,
  never a count compared — 9 one-line rows on `m15pw`, 11 on the tall
  borderless box; nothing is blocked, no renderer reads it). A frame whose
  rows END above its rules slot (`loyaltyRows.rowsBottomPct`: the modal
  walker bodies, at the flipside strip's top — TODO 5.13c, owner Q6) is
  laid out, drawn and judged in `loyaltyRowsRect` alone — both renderers'
  row boxes and the note — and the last stripe runs on under the frame
  beside the strip (`loyaltyRowsFootRect`); never size a row box from
  `rules.rect` directly.
- Creator fields and chips for a keyboard and a screen reader (TODO 3b.10 /
  3b.19 / 3b.24): a `FieldGroup` (`components/creator/field-group.tsx`) has
  ONE of three shapes, all the same look. `field` (default): one text input /
  select / textarea in a `<label>` — its NAME is the caption alone, the
  helper or the error that replaces it is its DESCRIPTION (`aria-describedby`,
  an error also `aria-invalid`), given to a plain first child automatically
  and to anything else through a function child (`{(aria) => …}`); never let
  the helper back into the name. `control`: ONE control with a role of its
  own (a chip row, the rules editor under its toolbar) — NO role on the
  wrapper, the control named for the field: a group around one control says
  the field twice. `group`: a SET of controls with names of their own (the
  cost picker, chips beside an uploader). A field error is never an alert of
  its own — a blocked save focuses the refused field, a server refusal is the
  form's one alert. A `ChipGroup` chip that cannot be picked is
  `aria-disabled`, never `disabled` (reachable, its reason in its name; unit
  tests ask `chipOff()`, `tests/unit/helpers/chip.ts`, which also refuses an
  off chip that still has a click handler — `aria-disabled` alone stops
  nothing, so never give an off chip an `onClick`); a single-select row
  is one tab stop whose arrow keys move the focus and never pick (owner
  2026-10-13: Space / Enter picks; the stop is the focused chip while the
  focus is in the row, the picked one otherwise). A control that removes
  itself hands the focus on (`useRowFocus`; the Publish step's deck
  quick-create both ways) — and a button inside a `<label>` that removes
  itself on click cancels that click (`preventDefault`), or WebKit forwards
  it to the label's control. The Power /
  Toughness inputs are described by the "frame draws no P/T" note while it
  shows (`usePtNotDrawnNoteId`).
- Beta tools record what happens in `tool_events` (0182; the 2026-11-10
  tools audit, `lib/tools/events.ts`): an action's OUTCOME — the success
  under its name with what it made and, for a paid one, `credits`; a refusal
  or failure under `<name>_failed` with a `reason` code and `refunded` /
  `refund_pending` (never `credits`) — through `recordToolEventLater` (after
  the response, never awaited). Reasons share ONE vocabulary (`invalid`,
  `ai_unavailable`, `rate_limited`, `capacity`, `insufficient_credits`, an
  AI failure kind; `toolReasonOfCode`). A page's visit is `openTool` →
  `recordToolOpen`: ONE `open` per 30 minutes (a tool page renders again
  after every action and refresh), and any other event a page RENDER records
  goes through `recordToolEventOncePerVisit`. A moment only the browser sees
  goes through `trackToolEvent` (`lib/tools/track-client.ts`: a beacon to
  `POST /api/tools/usage` — never a server action, which Next queues ahead
  of the tool's own actions), is kept only if the tool lists its name in
  `TOOL_CLIENT_EVENTS`, and its `credits` is stored as `credits_seen`: a
  tool's cost is the server's rows and the credit ledger, never what a
  browser reports. Props are counts, codes and booleans with snake_case keys
  (at most 12; a camelCase key is dropped) — never a name, a prompt or typed
  text; one user writes at most 120 rows a minute per tool from an instance.
  WHAT COUNTS AS A USE is `TOOL_USE_EVENTS` (`lib/tools/catalog.ts`), handed
  to the admin readers as `p_uses` (0199) and read at query time — a new
  success event is added there in the same change, or it counts as nothing;
  never restate the list in SQL. An event that is a user's ACTION is never
  named `…_failed` / `_refused` / `_lost` (those suffixes ARE the failure
  kind). A paid call that saves nothing puts its request on record
  (`collection_ai_results`, 0198, `withCollectionAiRecord`): `running`
  BEFORE anything is charged (a call that can't be recorded is refused),
  the answer `done` BEFORE the credit is settled (only a kept answer is
  settled), `refused` / `failed` otherwise — so the page that lost its
  response asks (`recoverAiAnswer`) and says exactly what happened, and "no
  record" can only mean "never reached us, nothing charged". Only an ask
  the server answered with a state decides anything there; never read a
  verdict from a stale answer, a 5xx or a page that is not ours.
  Settle-then-respond alone loses a paid answer with a dropped connection.
  Re-bake sweeps of one subject go through `coalesceSweep`
  (`lib/cards/sweep-coalesce.ts`: one at a time per instance; the newest
  change waits, then sweeps in its own request). A route that draws a card for a tool counts each call
  with `hitKeyedLimit` (`lib/api/keyed-limit.ts`, no table of its own).
- The admin's numbers are ONE page, `/admin/analytics` (2026-11; they sat
  one under the other on `/admin/users`, each with its own hard-coded
  windows): tabs Overview, Funnel, Revenue, Credits and AI, Referrals,
  Tools, Content. The ADDRESS is the state (`lib/admin/analytics/params.ts`:
  `tab`, `days` 7 / 30 / 90, `admins=1`, a tab's own `tool` / `user` /
  `page`; `analyticsHref`, and `analyticsPeriod` = the last N UTC days and
  the same length before it) — tabs and filters are links, and the page
  renders ONE tab, an async server component that reads its own data, so
  only the open tab's queries run; never load a tab's data in the page.
  Every reader takes the period as `[p_since, p_until)` and, where it means
  something, `p_include_admins` (default false: in beta the team is most of
  the activity; Revenue and Referrals count everyone). A new number goes on
  a tab, never back on the Users page (which keeps the directory, the user
  detail with "Tools used", and the on-demand billing health check).
  Charts are the pieces in `components/admin/analytics/charts.tsx`,
  server-rendered: ONE hue (`--color-chart-1`), a second measure is a
  second chart (never two axes, never a colour per category or by value), a
  single number is a `KpiTile`, and every chart sits in a `ChartCard` with
  its table twin. "Revenue" is money TAKEN, refunds beside it, on every tab
  (`revenue-one-definition.test.ts`); a tool's COST is the credit ledger's
  by reason (`CREDIT_REASON_TOOLS`, `lib/admin/analytics/credits.ts` — a new
  tool with its own AI label adds a row), never an event prop; a funnel
  RATE is a cohort (`admin_funnel_cohort`: of the people who signed up in
  the period, who reached each step), never one event count over another;
  a trial is measured over its own length. A list of people on an admin
  page links each to `/admin/users?u=<id>`; a public title only for public
  content.
- The home page's "cards forged" is EVERY saved card, whatever its
  visibility (owner 2026-11-11) — and so is its "+N this week": ONE read,
  `getSavedCardCounts()` → `saved_card_counts()` (0207: two totals and
  nothing else, callable by anon because the page is static and reads no
  cookie; an admin's `frame_preview` rows left out). Never count `cards`
  through the API for a site total: a signed-out read is RLS's public and
  unlisted rows. Creators and decks on that page stay the PUBLIC ones (what
  a visitor can go and see). The PGRST202 fallback to the public counts is
  for a deploy that lands before the migration — remove it once 0207 is on
  production and dev.
- Feedback is answered IN THE CONVERSATION (owner 2026-11-11: no dialog):
  the inbox's Reply is a link (`FeedbackReplyButton`) to
  `/admin/messages/feedback/<id>` — the user's whole message with the reply
  box under it — or to the thread a submission already has. Opening that
  page makes NO thread (`getFeedbackConversationStart` only reads): the
  first reply does (`ReplyForm`'s `feedbackId` →
  `adminReplyToFeedbackAction`), so a user never finds an empty
  conversation; the page then is the thread's (`/admin/messages/<id>`).
- A creator's UNLISTED cards are LISTED by one page of the app, for ADMINS
  ONLY and for debugging (owner 2026-11-11: a frame report on a card nobody
  could find): a section under the public cards on `/profile/<user>`
  (`components/admin/profile-unlisted-cards.tsx`). ONE reader,
  `listUnlistedCardsForAdmin` (`lib/admin/unlisted-cards.ts`), whose gate is
  its OWN (the database's `viewer_is_admin()` first — one call, for the
  non-admins — then `requireAdminClient`; null for anyone else, and a null
  answer is no section at all, not an empty one); the page mounts it only
  for a signed-in viewer, in its own Suspense, so a signed-out visitor costs
  no read. It READS as a signed-out visitor (`createPublicClient`), never
  the service role: RLS hands an unlisted card to anyone and keeps every
  PRIVATE one out — never list a private card there (the maker's "nobody
  but me"). A page past the last card is PostgREST's PGRST103, read as an
  empty page, never as a failure.
- Notifications are push, not pull: `notifications` is on the
  `supabase_realtime` publication (migration 0075) and
  `components/notifications/realtime-alerts.tsx` subscribes to the signed-in
  user's rows (toast + bell badge + debounced `router.refresh()`; polls the
  unread count if the socket fails). Anything that should alert a user or
  admin in real time just needs a `notifications` row — DB triggers for the
  social/feedback/message kinds, `notifyUser()` in `lib/admin/user-actions.ts`
  for credit grants, comp plans and card-limit overrides. New kinds go in the
  type CHECK + `lib/notifications/describe.ts` (the ONE copy source for bell,
  page and toast). ONE stream per user per tab: every mounted `RealtimeAlerts`
  queues through `lib/notifications/stream-claim.ts` and only the holder
  subscribes — the browser client hands back the channel a topic already has,
  so a second `.on("postgres_changes")` throws once the first has subscribed
  (and binds twice, toasting twice, before that). Nothing in that effect may
  throw (it reaches the root error boundary and replaces the page). A stream
  that is down — it can't be set up or joined, or the server closed it —
  polls, and looks again after a pause (30 s doubling to 5 min): a freshly
  read session token for the socket, and a fresh channel only if it holds
  none (never a replacement for one the client is still retrying). The
  server closes a channel whose token expired — any tab left in the
  background past the token's lifetime — and the client never rejoins a
  closed channel by itself.
- AI image generation goes through the **Vercel AI Gateway ONLY** (FLUX for
  text-to-image, Gemini for the "AI remix" i2i) — `lib/ai/image-gen.ts` has no
  direct-OpenAI path. `AI_GATEWAY_API_KEY` is required for any image flow; a
  missing key returns a clear error, never a silent gpt-image-1 fallback.
  Text-to-image is HEDGED by ONE backup gateway model (owner 2026-10-28:
  `bfl/flux-2-pro`, started at 60 s or on the default's failure, once per
  picture, inside the caller's budget — `generatePlainImage`); one credit per
  picture whichever model paints, `image_model` on the step. Every art prompt
  carries the "fully clothed" line (added at that one door), and violence is
  allowed in art — the ladder softens nudity / sexual words only.
  `OPENAI_API_KEY` is moderation-only (the omni-moderation scan on human
  uploads, and on every AI picture's BYTES before it is stored, with the
  SEXUAL categories alone and one 10 s cap, no retries — `persistGeneratedArt`:
  flagged → never stored, `art_blocked`, refunded once; fail open). AI batch jobs (deck/set/card) step through `patch_job_step`
  (atomic per-step write); the client runs a few steps in parallel, so never
  reintroduce a whole-`steps`-array overwrite. A job's text is designed at
  PLAN time and paid for at its STEP, so its `plan` is server-only (0163:
  no API role reads the column — an owner-session read names
  `OWNER_JOB_COLUMNS`, never `*`) and a card / card_fill step's designed
  title waits in `plan.step_labels` until the step is done
  (`lib/ai/job-privacy.ts`). Credit settlement (0106):
  `patch_job_step` stamps `credit_ledger.settled_at` (via `settle_spend`) in
  the same transaction as a step's done-write and the sync idea routes call
  `settleSpend()`; the reconcile cron refunds every aged UNSETTLED `spend:`
  row and never reads job rows — a new charged flow that forgets to settle
  its ref hands the credit back to the user a day later.
- Shared helpers — never re-implement: `isUuid`/`randomId` (`lib/ids.ts`),
  `rateLimitedResponse` + `cronRouteGuard` (`lib/api/*`), date strings
  (`lib/format/dates.ts`; a BILLING date a subscriber sees is `<LocalDate>` /
  `<LocalDateText>`, `components/ui/local-date.tsx` — the viewer's own day, as
  Stripe's portal shows it; an admin page prints `formatUtcDate`, labelled; in a
  component that HYDRATES a relative time is `<RelativeTime>` and a sentence
  with a date names its zone (`useViewerTimeZone`, as `describeNotification`'s
  `timeZone`) — never `formatRelativeTime` / `formatShortDate` /
  `toLocaleString()` as bare text there: the server is UTC, English and
  earlier, the browser the reader's zone, locale and now, and a text that
  differs is React's #418, the tree rendered twice — production's
  /notifications did it on every load; a list sorted in one names
  `SORT_LOCALE`; `tests/unit/content/hydration-safe-text.test.ts`), `lookupUsername`/`revalidateProfilePage`
  (`lib/profile/username.ts`) + `getCurrentUsername()` for handles,
  `narrowCard` (`lib/cards/narrow.ts`), `useSearchParamPatch` for browse
  filters (always resets `page`), `RARITY_LABELS`/`COLOR_IDENTITY_LABELS`/
  `COLOR_LETTER_IDENTITY` in `types/card.ts`, OG chrome in
  `lib/og/chrome.tsx` (edge-safe; the sharp pre-fetch lives in
  `lib/og/shell.tsx`), like toggles through `lib/social/like-toggle.ts`,
  render upload/delete through `lib/cards/bake-core.ts`, a card's or deck's
  COLOURS on the UI through `ColorPip` / `ColorPips`
  (`components/cards/color-pip.tsx`, TODO UI1: the card's own pips over
  `CardPip` / `manaGemSpec`, {C} for colourless, the five-way split disc
  for multicolour — never a coloured dot; `color-pip-surfaces.test.ts`;
  COSTS and symbols off the card — the cost picker, the rules toolbar,
  `InlinePips`, the custom-pips manager — still draw mana-font's
  `.ms-cost` look, a second look until they are moved too).
- Sets (`card_sets` / `card_set_items` / `set_likes`, the `/sets` and
  `/set/[slug]` routes, the AI "set" job kind) were REMOVED on 2026-09-22 —
  app in #337, schema in migration 0105 (owner-confirmed; 8 sets from 5
  owners were dropped). The `set-covers` bucket keeps its historical name
  because deck covers and card set icons live there. A card's printed set
  symbol (`set_icon_url` / `set_icon_code`, the Set icon step) is a rendering
  feature and stays.
- Referrals (migrations 0177 + 0180, `docs/BILLING.md` "Referrals v2"): ONE
  code per user (`my_referral_code()`), the link `/?ref=<code>` rides the
  first-touch attribution (sessionStorage → hidden `attr_ref` → the signup's
  `app_metadata.referral_code`; a Google sign-up's from the tab at
  onboarding) — never a cookie. The CODE alone is also kept past the tab
  (owner 2026-11-11: `localStorage`, 30 days, the code and the day —
  `keepReferralCode`; forgotten once the account is onboarded), and ONE
  reader answers "which code did this visitor arrive with":
  `storedReferralCode()` (`lib/analytics/attribution-client.ts`: the tab's,
  else the address being looked at, else the kept one) — the sign-up form's
  hidden field, the join note and onboarding all ask it, never
  sessionStorage directly. A redirect that drops the query carries a valid
  `ref` across (`referralSearch`, `lib/referrals/rules.ts`: the three 308s
  in `proxy.ts`, the legacy card address, a renamed deck; the sign-in
  redirect puts it on `/login` itself) — a new redirect that clears the
  query calls it. A NEW account can also TYPE a friend's code or paste
  their link ("Have a referral code?" at onboarding; "Joined because of a
  friend?" on the Refer a friend page — `claimReferralCodeAction`, rate
  limited, one counter with onboarding's claim): the same
  `recordReferralSignup`, the same rules — the account at most
  `REFERRAL_CLAIM_WINDOW_DAYS` (14) old and never subscribed, whatever cards
  it has. A typed code wins over a remembered one, and one that cannot be
  used (no code in it, nobody has it, their own, too many tries) STOPS the
  onboarding step with its words (`onboardingCodeError`,
  `referralCodeRefused`: the field shown, marked and focused; "Finish" and
  "Skip" alike; emptying it is always a way on) — NEVER a fallback to the
  link the browser remembered: an account has one referral for good, so a
  typo must not credit somebody else. The onboarding field shows only while
  the program is on. Never for an established
  account (it has its cards: both sides would be rewarded for bringing in
  nobody) — and the account's AGE is `auth.users.created_at`, never
  `profiles.created_at`: a user can update their own profile row and that
  column is not pinned, so nothing that pays may trust it. The referral
  row is written at
  ONBOARDING, the first step with a CONFIRMED email (never at signup: GoTrue
  hands an unconfirmed address the same user id). A referral QUALIFIES on
  the friend's CARDS ALONE (owner 2026-11-11, migration 0208 — until then it
  also took a plan with a card on file, and 2 % of sign-ups ever met that):
  the friend saves `activation.cardsRequired` cards (5), EACH WITH ARTWORK
  OF ITS OWN, within `activation.windowDays` (30) — EVERY save, and an edit
  that puts a new picture on a card, runs `advanceReferral` in `after()`
  (`lib/cards/actions.ts`). ONE count, in the database:
  `referral_qualifying_cards(owner)` (0208) = the different pictures on the
  friend's cards in their own `card-art/<id>/` folder — never count `cards`
  rows or "any `art_url`" for the bar (a built-in image, or one upload on
  five cards, is not five cards made); the app (failing closed: an error
  counts 0), `referrals_stranded_signups` and `admin_referred_friends` all
  call it (`cards_saved_at`, status `cards_saved` = 0177's `first_card`).
  Never bring
  a plan or a card back as a condition without the owner: a banked day can
  only be used by starting a plan, which asks for the card.
  `card_on_file_at` is a FACT (`noteReferralPlan`, on a subscription
  created or updated into a card-on-file state: how many friends became
  subscribers), gates nothing, and is NOT readable by a user (0208 revoked
  the column: a referrer must not learn that a friend subscribed). Then the
  reward at once: both emails confirmed — the one
  identity check left, kept; a lookup that FAILS is a wait (`check_failed`),
  never "unconfirmed" — the fraud rules, one email one referral ever
  (`lib/referrals/fraud.ts`, the keyed fingerprint under
  `REFERRAL_EMAIL_HASH_KEY`, fail closed), no two accounts referring each
  other (`recordReferralSignup`: `reciprocal`), the claim
  `claim_referral_reward_v2` (the friends cap ONLY — every rewarded row of
  the month counts, 0208 — and the referrer's LADDER STEP under the named
  lock `hashtext('pipglyph.referrals')`). Rewards are DAYS INTO THE BANK
  (`bankDays`: the friend `friend.days` under `referral:<id>:referee`, the
  referrer the ladder's step N under `referral-step:<referrer>:<step>` —
  1: 7d, 2: 5 credits, 3: 7d, 4: 10cr, 5: 14d, 6: 20cr, 7: 21d, 8: 50cr,
  9: 21d, 10: 30d, then the tail 7d each; credits through `grant_credits`
  under the same key) — never a tier, never credits with days, no money
  ever. Both sides' days are banked at the claim, i.e. when the cards are
  saved: a first checkout after that applies them; days that arrive later
  wait for the user's own Apply (nothing is pre-banked at a checkout any
  more). The cap and the tail are what bound made-up friends now
  (`docs/BILLING.md` "What stands between…"). WHAT each side
  gets is a SETTING (`site_settings` key `referrals`, v2 shape:
  `activation`, `friend {days}`, `ladder[]`, `tail`, `caps
  {friendsPerMonth}`; edited on `/admin/analytics` (the Referrals tab), read
  at grant time).
  Every surface says "free days", never "a free month". Users read their
  rows through a COLUMN grant (the stamps and the step; no fraud reason, no
  Stripe detail — the app reads the cards stamp only, never whether a
  friend went on to subscribe); writes are the service role's. The admin
  panel ("Referrals and the days bank", `admin_referral_stats` v2) shows
  the chain, per-day counts, the ladder's distribution and the bank's
  ledger. Nothing runs with billing off. The user's page
  (`/dashboard/referrals`, owner 2026-11-11) is the WIDE dashboard frame —
  never `readable` again: from `xl` the ladder and the friends on the left
  and a rail on the right (the link, how it works, the bank); below it one
  column with the link FIRST. Its ladder is `ReferralLadder` over
  `buildLadderView` (`lib/referrals/ladder-view.ts`): a staircase from 32rem
  of its own width (a container query), rows under the thin bar on a phone —
  ONE `<ol>` either way, whose words say what the picture shows. ONE measure
  on the axis, the free days banked by each step; AI credits are a label on
  their step, never a second scale. Motion is `motion-safe:` only, and an
  element runs one animation (the next step breathes, the others rise). The
  Referred friends table's
  "Rewards" column (owner 2026-11-11; `admin_referred_friends`, 0202 widened
  by 0206) says what each side was given or WHY a side has nothing yet:
  `referralRewardWords` (`lib/admin/analytics/referral-rewards.ts`, pure) is
  the reward step's own conditions in its order (billing off first —
  nothing moves and no sweep runs — then the cards with artwork inside the
  window (artwork of their own), the program's switch, both emails, the
  hash key; then a
  failed grant, a side recorded `none`) — a condition added to or taken
  from `rewardReferral` / `advanceReferral` changes there in the same PR.
  It says "the hourly check does it" only of what `sweepReferralRewards`
  really picks up, a friend whose account is gone is an end (`none`), and a
  row whose cards have stood for over two hours reads as FAILING, never fine.
  An admin page names a fraud reason; the referrer's dashboard never does.
- Saved-card capacity is enforced in the DATABASE (migration 0104:
  `card_capacity_for()` + the `cards_enforce_capacity` trigger, advisory-locked
  per owner) and mirrored in the app: `CARD_CAPACITY` in `lib/billing/plans.ts`
  (a unit test keeps the SQL in sync), `getCardCapacity()` +
  `describeCapacity()` feed the `CapacityNotice` warnings (creator, in-deck
  AI panel, My Cards meter), the jobs route refuses an
  over-cap batch with `code: "CARD_CAPACITY"`, and `createCardAction` maps the
  trigger's `card_capacity_exceeded` to the upgrade prompt. A batch step that
  hits a plan limit fails with `error_code` (`CARD_CAPACITY` /
  `INSUFFICIENT_CREDITS`); the runner stops on it and opens the matching
  modal, and retries check `/api/me`'s `cardCapacity` before the credit
  confirm. Change the caps in both places together. Decks are unlimited on
  every plan (owner 2026-10-29, after shipping and removing a private-deck
  cap: 0145 added it, 0147 drops it; `tests/unit/decks/no-deck-cap.test.ts`
  holds it) — paid conversion is saved-card capacity; never reintroduce a
  deck cap without the owner. A deck's 500 entries (0143) are a safety
  limit, not a plan cap.
- SEO contract for public pages: a missing or unreadable entity answers a
  real HTTP 404 — call `notFound()` BEFORE any Suspense/loading boundary (the
  global `loading.tsx` lives in `app/(app)/` for exactly this reason; the card
  route checks existence in its segment `layout.tsx` so its skeleton can still
  stream) and again in `generateMetadata` (detail queries are React `cache()`d,
  so it costs nothing). Next draws that 404 INSIDE the route group's layout,
  so every group has its own `not-found.tsx` — `NotFoundContent`, no shell;
  only `app/not-found.tsx` (unmatched URLs, root layout alone) wraps it in
  `AppShell`. A group without one falls back to the root file inside its own
  layout: two headers, ribbons and footers, and two headers' worth of client
  islands (`tests/unit/content/not-found-chrome.test.ts`). Every public
  detail page sets a self-canonical,
  OG/Twitter, JSON-LD, and `robots: noindex` for anything unlisted or THIN (a
  handle-only profile, an empty deck). The sitemap lists only what is
  indexable (public cards, profiles with a public card, non-empty public
  decks) and never a `?` URL or a "now" lastmod. It is SEVERAL FILES
  (2026-12, `lib/seo/sitemap-files.ts`): `/sitemap.xml` is the INDEX
  (`app/sitemap.xml/route.ts`) over `/sitemaps/sitemap/<id>.xml`
  (`app/sitemaps/sitemap.ts`: `pages`, `profiles`, `cards-N` with 5,000
  public cards each, oldest first) — one file listed only the 1,000 cards
  edited last, because the API answers 1,000 rows a read: a card or profile
  read there is paged (`selectAllRows`), never `.limit(n)` alone. Never put
  a `sitemap.ts` back at the app root (Next refuses the index route beside
  it), and a new kind of page goes in the `pages` file or a file of its own
  in `sitemapIdsFor`. `app/robots.ts` never
  disallows a page that carries its own noindex (crawlers can't read it
  otherwise) — `/create` stays crawlable; its one rule that is not an
  auth-only surface is `/go/scryfall/`, a redirect off the site that calls
  Scryfall's API on every hit (never all of `/go/`: `/go/card/<id>` leads to
  our own card pages). Card/deck mutations announce their
  URLs to Bing & co. through `revalidateCardPaths()` / `revalidateDeckPaths()`
  (`lib/seo/indexnow.ts`, production only, `INDEXNOW_KEY`). `/llms.txt` is
  generated by `app/llms.txt/route.ts` — never hand-write it. A removed public
  route gets a 308 in `proxy.ts` (like `/sets` → `/decks`), never a 404.
  Browse hubs (`/gallery/tag/[tag]`, `/gallery/type/[type]`,
  `/decks/format/[format]`, `lib/cards/hubs.ts`) are ISR pages built from
  migration 0108's public count functions; a hub renders for any real key but
  is indexed (and sitemapped) only above its threshold — link tags to
  `/gallery/tag/<slug>` (`tagSlug`), never to `/gallery?tag=`. The public card
  page carries a text "Card details" block and a CreativeWork with
  ImageObject/keywords/isPartOf — keep those in step with what the render
  shows. A render write is NOT an edit: `updated_at` ignores the render
  columns (0108) and the OG cache-buster is `renderVersionOf()`
  (`max(updated_at, rendered_at)`), never `updated_at` alone. An EDIT that
  a deferred re-bake follows clears the row's render pointers and stamp in
  its OWN update (`REBAKE_PENDING_RENDER`, `lib/cards/bake-core.ts`): until
  the bake lands every surface draws the live preview of the saved row,
  never the bake of the card as it was, and the save bake therefore always
  removes a one-faced card's `.back.*` names. The revalidation an `after()`
  callback asks for is SKIPPED by Next for every path the action already
  revalidated, so a deferred bake revalidates with `afterBake: true`
  (`lib/cards/revalidate.ts`): the ISR'd tile pages by their PAGE tag
  (`BAKED_TILE_PAGE_ROUTES` — file-system routes, route group included; a
  new ISR page that draws card tiles joins the list), which is not skipped —
  best effort, never relied on for correctness.
- Articles (migration 0160, `docs/research/article-seo-2026-10.md`): the MDX
  guides in `content/articles/` stay files; admins ALSO compose articles in
  `public.articles` at `/admin/articles` (draft → scheduled → live; RLS: the
  public reads `is_published AND publish_at <= now()`, writes are
  `viewer_is_admin()`). Every public article surface — `/articles` + tag
  hubs, `/learn` + shelves, the homepage's latest guides, the sitemap,
  `/llms.txt`, the RSS feed, `/articles/[slug]` + its OG image — reads ONE
  list, `lib/content/article-catalog.ts` (files win a slug clash; never read
  `listArticles()` for a public list). The page draws through ONE component,
  `ArticleView` (the composer's preview too). A release is announced ONCE by
  `/api/cron/publish-articles` (every 10 min; `announceDueArticles`:
  purge, then IndexNow, + `announced_at`) or "Publish now". The purge
  EXPIRES `ARTICLES_TAG` — `updateTag` in a server action,
  `revalidateTag(tag, { expire: 0 })` in the cron route, never `"max"`
  (stale-while-revalidate kept an unpublished article up). ONE release gate,
  `articleReleaseBlock` (`lib/content/article-release-gate.ts`: the
  checklist's ERRORS — alt text on every picture, our media only, a
  category, a real body, safe links, the body guard — and a compile of the
  stored body), refuses a schedule, a publish and an edit of a SCHEDULED or
  LIVE article; the cron puts a due row that fails it back to a draft and
  logs why. A composer BODY is Markdown + `Mana` / `Callout` / `CardRow` /
  `CardScan` / `Figure` with their own attributes only — never another
  element, raw HTML, import / export, a `{…}` expression or an unsafe link
  (`remarkArticleBodyGuard`, `lib/content/article-body-guard.ts`, first in
  `composerArticleMdxOptions`: blockJS alone let `<script>`, `<iframe
  srcdoc>`, `<form>`… through); every surface compiles it through
  `compileArticleBody` (the page 404s a refused body, the preview shows
  why) — the git guides keep `articleMdxOptions`. `content_updated_at`
  (dateModified, sitemap lastmod) moves only on an edit marked a revision;
  the slug is locked once `first_published_at` is set (0160's trigger: the
  first write that sees the row public — published with `publish_at`
  passed, or announced — never cleared; an unpublish keeps it). A composer
  body's component attributes are quoted strings, and `CardScan` `src` /
  `href` and `Mana` `cost` are required (`ARTICLE_BODY_REQUIRED`): the gate
  compiles without rendering, so a value the components can't draw would
  pass it and 500 the page; the components draw nothing for a non-string.
  The public LIST
  cache holds no bodies (2 MB `unstable_cache` limit; the page reads its own
  by slug). Pictures: the moderated `set-covers` upload
  (`purpose: "article-image"`), or a diagram under `public/article-media/`
  (`media_url_allowed('article-image')`); never WotC art. Drafts shipped in
  git live in `content/article-drafts/` (never public; "Import drafts" loads
  them on production as drafts).
- Cache lifetimes (2026-12 Vercel cost audit, `lib/cache/*`): a static page
  lives no longer than the SHORTEST-lived `unstable_cache` read in its
  render, whatever its own `revalidate` says. The header's reads (the
  what's-new ribbon, the challenge pill) are in EVERY page, the frame
  overrides in every card page, the Creator Lab switch in the creator: at
  five minutes each they made the whole site five-minute pages. They live a
  day (`TAG_PURGED_CACHE_SECONDS`), which is sound only because each is
  TAGGED, keyed by `BUILD_ID` (a deployment never starts on an old copy)
  and EVERY writer of its data expires the tag AT ONCE — `updateTag` in a
  server action, `revalidateTag(tag, { expire: 0 })` in a route, never
  `"max"` (stale-while-revalidate hands a quiet page's next visitor the old
  header hours later). The two that change by the clock — a scheduled site
  update, a challenge's window — are expired by the ten-minute cron
  (`lib/cache/scheduled-purges.ts`, run by `/api/cron/publish-articles`).
  A new cached read in the shell or the card page follows the same rule
  and joins `tests/unit/cache/tag-purged-reads.test.ts`; a row changed by
  hand in the database shows within a day, or at once after any save on
  its admin page. NOTHING a user does expires the whole site:
  `revalidatePath("/", "layout")` is the re-bake SWEEPS' alone
  (`no-site-wide-purge.test.ts` — sign-ins did it about a hundred times a
  day), i.e. of a RUN that re-baked more than `EXACT_REBAKE_PURGE_MAX` (50)
  cards and of the runs after it until the sweep is done: the automatic
  re-bake's everyday run — ONE card, saved seconds before the cron's tick,
  its own bake still on its way; about 33 runs a day, each of which
  expired the site until 2026-12-14 — refreshes exactly what it baked
  (`revalidateRebakedCards`: the cards' pages, the pages that draw them,
  the list pages by page tag), and so does a slow sweep, run by run; a
  refresh that throws is owed as the full one, never the run's state or
  lease lost to it. Sign-in, sign-up, sign-out and onboarding need only the BROWSER to
  drop its copies: `refreshViewerPages()` (`lib/cache/viewer-pages.ts` —
  `updateTag` of a tag nothing carries: the same signal to the router, no
  page expired; never tag an entry with it). The static CARD PAGE lives a
  day too (`revalidate = 86400`: at five minutes 93 % of its requests
  rebuilt it) and is TAGGED — the static copy only (`staticCopy`), never
  the signed-in twin — with everything it draws that is not its own card
  (`lib/cache/card-page-embeds.ts`): `card-embed:<id>` (a tile of the
  page's OWN rows — the creator's other cards, the card's remixes — the
  remix parent, a deck's fan card), `card-listed:<id>` (the "More like
  this" row), `deck-embed:<slug>`, `profile-embed:<user id>` (the
  creator, the comments' authors, the own rows' and decks' owners) and its
  own `card-bake:<id>`. The LISTED row is other people's newest cards of
  the page's type: the SAME six on every page of the type, and the cards
  being edited right now — tagged as embeds, each save of one expired
  every creature page, and no such page outlived ten minutes (production,
  2026-12-14). So a look alone never expires it: `expireCardTiles` (a
  bake landed, a re-bake, the safety net) is `card-embed` only;
  `expireCardEmbeds` — the default, for a card that left view, was
  deleted, or a writer that is not sure — is BOTH tags; a new slug
  expires the listings in the request (`revalidateCardPaths`
  `addressMoved` → `expireCardListings`; a new handle expires every card
  page). A listed tile may show a card as it was for a day; a card that
  leaves view still leaves every page at once. Two exceptions, both
  because the OLD picture must not stay: a listed card whose bake has not
  landed is drawn as the live preview, so the page tags it as an EMBED
  (the bake's expiry then reaches the pages built in those seconds), and
  something taken OFF a card — a pip or a symbol removed or replaced, by
  its owner or by moderation — expires its listings too
  (`expireRebakedCardPages(ids, { listings: true })`). A new row that is
  the same on many pages is LISTED, never embedded, and its makers are not
  tagged (a tile shows a handle alone) — so a writer that cannot name its
  cards (account deletion whose card read failed) expires every card page
  once. The WRITER of
  each thing expires it: a card's every mutation through
  `revalidateCardPaths` (pass `cardId`), `revalidateCardPages` or
  `purgeHiddenCard(s)`; a deck's own change through `revalidateDeckPaths`
  (never its entries': `entriesOnly`); a person's through
  `revalidateProfileEmbeds` (name, bio, links, picture, pips, symbols, a
  deleted account). A new read on the card page that draws someone else's
  card, deck or name joins the tag list AND its writer's expiry
  (`tests/unit/cache/card-page-embeds.test.ts`). WHERE an expiry is made
  matters: what an `after()` callback revalidates is flushed only when the
  callback ENDS, so a function stopped before that (a sweep of forty bakes
  in a 60-second action, a bake out of memory) loses it — and Next drops,
  in the callback, a tag or path the request already expired. So: what can
  be expired in the REQUEST is (account deletion's pages —
  `revalidateHiddenCards`, the CDN purge alone waits — a pip change's
  owner pages); only what must FOLLOW deferred work (a bake, a sweep) waits
  for the callback, by a tag the request did not expire — which is why the
  card's own page has `card-bake:<id>`, expired only after a bake; and the
  ten-minute cron is the SAFETY NET (`expireRecentlyChangedCardPages`,
  `lib/cache/scheduled-purges.ts`): it expires again the pages of every
  PUBLIC or UNLISTED card whose `updated_at` or `rendered_at` moved since
  its last two runs (a draft has no page: counted, the busiest writes
  pushed it to "every card page" every ten minutes), by `card-bake` and
  `card-embed` — never the listings — up to `SAFETY_NET_CARDS_MAX`, and of
  owners whose symbols changed. A card that LEFT view while its request
  was stopped before the purge is the one it reads apart: the PRIVATE rows
  that changed (a draft is one — nothing says a card was ever public — so
  this read never falls back to every page; the newest
  `SAFETY_NET_HIDDEN_MAX`) are expired by all three tags, and an unlisted
  one by its listing's — tags no page built since holds, so nothing is
  rebuilt unless a page was left behind. Production only; it bounds a lost
  expiry to minutes and is never how a change reaches the site. A page
  that can't be NAMED is still expired: both handle readers answer null on
  any error, so `revalidateCardPaths` without a handle expires every card
  page once (never by the bake tag there), and a comment's writers expire
  the page by the card's id (`expireCardOwnPage`). A re-bake OUTSIDE a save
  (the owner's "update the look", a pip or symbol sweep, the admin's
  re-bake script) calls `expireRebakedCardPages(ids)` after its bakes: a
  bake's address carries its version, so a page built before it keeps
  showing the old picture. Left to the day on the signed-out copy, by
  design: counts, the trending and most-liked lines, a NEW card or deck
  that would now appear in a row, and a deck's entry changes (its tile's
  count and fan, a card's "In decks" list). A draft's save (private
  before and after) purges no public list (`revalidateCardListSurfaces`
  `privateCard`); a card that LEAVES view is purged by
  `purgeHiddenCard(s)`, which never says private. A page built while the
  database could NOT be read keeps the old five minutes
  (`lib/cache/render-health.ts`, `DEGRADED_RENDER_SECONDS`): most reads
  swallow a failure and draw "nothing" (a 404 for a card that exists, no
  comments, an empty row), which healed by itself at five minutes and
  would not at a day. Both server clients (`createPublicClient`,
  `createClient`) send their requests through `readHealthFetch`: a 408,
  429, 5xx or no answer calls `shortenDegradedRender()` — a five-minute
  `unstable_cache` read, which lowers a static page's lifetime (a 404 it
  then answers included) and does nothing in a per-request render. It
  cannot reach a read INSIDE an `unstable_cache` callback, so a day-long
  cached read THROWS on a failed read (a throw is never stored) and its
  wrapper draws the fallback and calls `shortenDegradedRender()` itself
  (`day-long-read-failures.test.ts`) — never `const { data } = await …`
  with the error ignored in one.
- Theme: the `cardforge-theme` cookie (dark / light / system; none = dark).
  The root layout reads NO cookies (every route stays static/ISR-eligible):
  server HTML is always `data-theme="dark"` and the `<head>` no-flash script
  corrects it before paint. An inline `<script>` in a layout only runs in
  HTML the SERVER sent: a document React renders in the browser — every
  `notFound()` above the Suspense boundaries (Next answers an empty
  `<html id="__next_error__">` shell), an error thrown there, a root
  hydration React gives up on — gets the layout's "dark" and a script that
  is never executed, so `<ThemeRestore>` (`components/layout/theme-restore.tsx`;
  a LAYOUT effect: same commit, before paint) re-applies the saved theme.
  ONE resolution in two forms, `noFlashScript()` and `resolveSavedTheme()`
  (`lib/theme-shared.ts`), held together case for case by
  `tests/unit/lib/theme-resolution.test.ts` — never read the cookie or
  `prefers-color-scheme` anywhere else.
- Fonts are SELF-HOSTED as OFL variable woff2 files under `app/fonts/*` with
  their licences: Geist Sans/Mono subset to latin + latin-ext
  (`scripts/subset-geist.mjs` regenerates them from the `geist` package),
  Cinzel from google/fonts; card/OG fonts are committed `.ttf`s under
  `public/`. Never import `next/font/google` — it
  fetches fonts.googleapis.com at BUILD time and the 2026-09-22 production
  deploy of a green merge failed inside that loader
  (`tests/unit/content/fonts-self-hosted.test.ts` guards it). Same rule at
  RENDER time: Node Satori renders (the bake, node OG images) go through
  `lib/render/satori-png.ts` / `lib/og/image-response.ts`, never next/og's
  `ImageResponse` (it fetches Google Fonts + Twemoji for any character the
  registered fonts lack) — only the edge brand images keep next/og. Missing
  characters resolve in `lib/render/fallback-assets.ts` (bundled Noto Sans
  subset; emoji stripped; other scripts draw blank or boxes) and the creator
  warns (`lib/validation/card-glyphs.ts`, per-face tables with an ink check —
  MPlantin maps Č/°/×/→ to EMPTY glyphs); `satori` is pinned to next/og's bundled
  version (`tests/unit/render/satori-pipeline.test.ts`).
- Billing storefront: `/pricing` and the upgrade modal pick every button from
  `pricingCtaFor()` (`components/billing/pricing-cta.ts`) fed by a
  `BillingViewer` (`lib/billing/viewer.ts`: `hasBillingAccount`,
  `hasLiveSubscription`, `hasSubscribed`, effective `tier`). `/pricing` is
  the static ANONYMOUS storefront; `proxy.ts` rewrites a visitor with a
  session cookie to the dynamic `app/(marketing)/pricing-member` twin, which
  resolves the viewer on the server and passes `initialViewer` — so the HTML
  carries the right buttons and nothing flashes (a client-side /api/me swap
  is only for the upgrade modal). PAID accounts (live Plus/Pro, comp, admin)
  never see the storefront: `/pricing` redirects them to `/dashboard/billing`
  (plan + dates, the same PricingPlans grid for in-place Plus↔Pro /
  monthly↔annual switches, credits + packs, card + invoices via
  `lib/billing/subscription-details.ts`, portal deep links via
  `createPortalSessionAction(flow)`) and the header/mobile nav hide Pricing.
  Checkout resolves prices from Stripe's catalog by LOOKUP KEY
  (`lib/stripe/prices.ts`; `STRIPE_PRICE_*` is only a fallback) — a stale env
  id silently broke every live pack purchase until 2026-09-22 — and every
  Stripe error in `lib/stripe/actions.ts` is logged, never just toasted. Full
  picture, env matrix, sandbox ids and the standards comparison:
  `docs/BILLING.md`. `isPaid` is NOT "has a subscription" —
  admins and comped accounts are paid with no Stripe customer, and offering
  them "Manage plan" opened a portal that doesn't exist (2026-09-22). A COMP
  IS BANKED DAYS (owner 2026-11-06, 0179): `adminBankDaysAction` → `bankDays`
  (source `admin`, 2 … 730 days, no tier, no credits, the `banked_days`
  notification; revoke only what is still banked) — the dated 30-day grant
  is REFUSED to admins (`units: null`, staff "no end" access, is the one
  comp left on `grantFreeDays`), and the overlay comps given before that
  date run out on their dates (no conversion). The FREE-DAYS mechanism
  underneath (owner 2026-11-05, migration 0176 `plan_grants`): N units
  of exactly 30 × 86 400 s of a tier with its normal credits — ONE decision,
  `planFreeDays` (`lib/billing/free-days.ts`), ONE writer, `grantFreeDays`
  (`free-days-apply.ts`; the referral reward will call it too). On a live,
  renewing plan or trial the days are ADDED to the time paid for (`trial_end`
  = period end + days, `proration_behavior: none` — never a balance credit or
  a coupon: no money moves for free days); otherwise the perks overlay
  (`comp_tier` / `comp_expires_at`) from the later of now and its end; a
  grant below the plan paid for is recorded and changes nothing; "no end"
  is staff only (no Stripe plan). Credits are the grant's own — one
  allotment per 30 days (`grant:<id>:<k>`, `free-days-credits.ts`, run by
  the refill cron), never the calendar month's. Every surface says "free
  days", never "a free month"; the end is exact to the second, printed with
  its time (`<LocalDate format="stampYear">`). Revoke = the newest grant
  only (`planRevoke`). THE
  DAYS BANK is the free period (owner 2026-11-06, migration 0179,
  `lib/billing/day-bank.ts`, `docs/BILLING.md` "The days bank"): every new
  account gets 7 SIGNUP days in `day_bank_entries` (written at onboarding,
  or lazily at the first checkout), the referral program banks more, and a
  fresh subscription's Checkout applies the WHOLE bank as `trial_end` —
  CARD REQUIRED (2026-09-24; never reintroduce `payment_method_collection:
  if_required`) — after `prepareCheckoutBank` has judged the signup days
  owed by the one-free-period rule (never subscribed on this account AND
  no Stripe history under the email, `isTrialEligible`; not owed → the
  entry is revoked) and RESERVED every banked day under a batch
  (`bank_batch` in the session metadata: `checkout.session.completed`
  spends it, `.expired` returns it, a session that can't be created returns
  it at once, an abandoned OPEN session is expired and reclaimed by the next
  checkout — `reclaimOpenCheckouts`, the session stamped on the batch — and
  a stale reservation is released after 25 h by the refill cron, its batch
  kept for a late completed event). `isTrialEligible` is TRI-STATE: an
  unreadable Stripe history REFUSES the checkout, never revokes the signup
  days. The bank goes to Stripe as `trial_period_days` (whole days from
  completion; one banked day checks out, `MIN_BANK_DAYS_AT_CHECKOUT` = 1),
  and a comp that holds the first charge past the bank's end leaves the days
  banked (`skipIfEndsBefore`). Days earned
  later are applied by the USER (`applyBankedDaysAction` → `applyBankToPlan`:
  a HOLD on a live plan only — `grantFreeDays` with `days`, `grantsCredits:
  false`, `holdOnly` — never an overlay; no live plan → /pricing). The bank
  is TIER-LESS; banked days carry NO credits — the first free period's
  `FREE_PERIOD_CREDITS` and the first paid invoice's `PLAN_CREDITS_ONCE` are
  the one-time rules below (an old `trial_grant` row counts as served); a
  card-backed trial switches plans through the portal confirm flow, a legacy
  no-card one is superseded by a checkout that carries `trial_end` over
  (≥48 h left, Stripe's minimum). A trial that ends unconverted
  (`isUnconvertedTrial`) gets ONE `trial_lapsed` notification + win-back
  email (0111); checkout applies coupon `TRIAL_WINBACK_COUPON_ID` for 30
  days from that row (MONTHLY plans only, once — the paying checkout stamps
  the row `redeemedAt`; a cancelled PAYER gets the same one offer, `reason:
  "cancelled"`, one win-back per account ever), never a client-supplied
  code. One trial per EMAIL: `isTrialEligible` asks every Stripe customer
  under the address (a deleted account's customer keeps its history), and
  every free-period Checkout carries the trial terms under its button
  (`trialTermsLine`, `custom_text.submit`). Active plans:
  an UPGRADE switches in place through the portal confirm flow (prorated,
  charged now); a DOWNGRADE (`isPlanDowngrade` in `lib/billing/plan-change.ts`: lower tier, or
  annual → monthly) is scheduled for the end of the paid period with a subscription
  schedule (`scheduleDowngrade`; "Keep {Plan}" =
  `cancelScheduledPlanChangeAction` releases it; the billing page reads
  `pendingChange` from the expanded schedule) — never through the portal,
  whose `schedule_at_period_end` only works within one product. A CANCELLED
  plan is read ONLY through `subscriptionEndsAt()` / `endsByPeriodEnd()`
  (`lib/billing/subscription-ending.ts`: `cancel_at_period_end`, the
  portal's `cancel_at` date, a schedule ending in "cancel") and the plan
  card's copy + buttons come from `planStatusOf()`
  (`lib/billing/plan-status.ts`: ending is decided BEFORE trial / renews;
  "Resume", never "Cancel plan") — never read the boolean alone. Every
  OTHER page that names the plan (dashboard notice + badges, Settings, the
  avatar menu, the upgrade modal, the plan grid, `/admin/users` list +
  detail) says "cancelled, ends <date>" from the PROFILE through ONE reader,
  `planEndingOf()` (`lib/billing/plan-ending.ts`: `subscription_ends_at` /
  `subscription_canceled_at`, migration 0135, written by the sync; the flag
  + period end only as the pre-0135 fallback) — a new surface that prints a
  tier uses it. "Resume {Plan}" is IN-APP (`ResumePlanButton` → confirm with
  the date + price from `getResumePreviewAction` → `resumeSubscriptionAction`,
  funnel `subscription_resumed`, portal only as `fallback: "portal"`);
  un-cancelling goes through `clearCancellation` (`cancel_at: ""` for the
  portal's dated shape, `cancel_at_period_end: false` for the flag — NEVER
  both in one call, Stripe refuses it), which `scheduleDowngrade` runs first
  too; an upgrade on an ending plan goes to the portal confirm untouched
  (Stripe renews it on confirm). Stripe's
  `trial_will_end` becomes ONE `trial_ending` notification + "account" email
  per subscription (migration 0109; honest about whether a card is on file).
  `invoice.paid` writes ONE `billing_payments` row per invoice (0110) and a
  PAID pack session ONE `billing_pack_payments` row (0138, keyed by the
  session like its grant, `on conflict do nothing` — a pack has no invoice);
  the admin Revenue panel reads both, counts only money taken (a $0 trial
  invoice is listed as "Trial start", never totalled) and totals per
  currency. `invoice.paid` also resyncs the subscription, and
  notifies `payment_received` only when money was taken; a
  `checkout.session.expired` session becomes ONE `checkout_reminder`
  notification + email per user per 30 days, skipped once the plan/pack was
  bought — every Checkout session carries `purchase_kind`/`tier`/`period`
  metadata for it. Every event must be subscribed on every webhook
  endpoint (live + sandbox). Events arrive in ANY order and more than once:
  `syncSubscriptionForUser` writes Stripe's CURRENT state (the event's
  subscription re-read by id + the customer's list), never the event's
  snapshot — pass a webhook object as `eventSub`, an object you just read or
  wrote as `currentSub`; only `deleted` is taken from the event
  (`docs/BILLING.md` "a late event"). AI CREDITS ARE ONE-TIME (owner
  2026-11-06; before it a monthly allotment): `SIGNUP_CREDITS` (5, the
  `profiles.credits` default) once at signup; `PLAN_CREDITS_ONCE` {plus 60,
  pro 120} ONCE per account and tier with the FIRST PAID invoice
  (`invoice.paid`, `amount_paid > 0`, create / cycle / update —
  `grantPlanCreditsOnce`, key `plan-once:<user>:<tier>`; Pro after Plus the
  DIFFERENCE, a downgrade or a resubscribe nothing); `FREE_PERIOD_CREDITS`
  (10) ONCE per account when the first free period starts (the subscription
  created `trialing`, or the first Apply of banked days —
  `grantFreePeriodCredits`, key `free-period:<user>`; an old `trial_grant`
  counts as served). No cron refill, no calendar month, no shortfall
  arithmetic; the refill cron keeps only the old dated free-days grants'
  allotments (`LEGACY_FREE_DAYS_ALLOTMENT`; staff "no end" access gets
  nothing automatic). Copy says "with your first payment" / "to start",
  never "a month"; `isLowCredits(balance, isPaid)` is ≤ 3 paid / ≤ 1 free. Three packs (`PACK_ORDER` mini/small/large,
  lookup keys `pack_<key>`), listed inside the out-of-credits modal;
  ACTIVE subscribers get coupon `PACK_SUBSCRIBER_COUPON_ID` applied by the
  checkout action (never client-supplied). FUNNEL: every money step writes
  a `funnel_events` row (0112) via `recordFunnelEvent()` — server steps in
  the checkout action/webhook, browser steps through `trackFunnelEvent()` →
  POST `/api/steps` (`FUNNEL_STEPS_ENDPOINT`; allow-listed names in
  `lib/analytics/funnel-events.ts`, allow-listed scalar props, anonymous
  rows carry NO identifier; it was `/api/events` until 2026-11, a path
  EasyPrivacy's `/api/events|$ping,~third-party` cancels for a site's own
  beacons — the old path still answers for open tabs, and a browser endpoint
  is never named events / collect / track / analytics / log or the like); a new CTA
  passes `surface`, a new gate opens the upgrade modal (that IS the
  `upgrade_modal_open` event); product activity goes through
  `recordActivity()` (card_saved / ai_generation / download + the
  once-per-user `first_*` milestones the prune never deletes); signup
  attribution is first-touch sessionStorage → hidden fields → a `signup`
  row for real new users only, never a cookie; the admin Funnel panel reads
  `admin_funnel_counts()` + `admin_trial_engagement()`. Since 0197 (the
  2026-11-10 analytics audit): `signup` and the three firsts are ONE row a
  user (a partial unique index; the writers read the conflict as "already
  recorded"); an account made with Google or Discord gets its `signup` row
  at `/auth/callback` (`recordSignup`, prop `method`) and the tab's first
  touch joins that row at onboarding — the email form is not the only way
  in, and a row 0197 backfilled reads "not recorded" in the source lists,
  never "direct"; the admin counts leave admins out unless
  `p_include_admins`; and a tracking write on a user path runs AFTER the
  response (`afterResponse`, `lib/api/after-response.ts`: card save,
  downloads, AI job start, deck events) — never awaited there. An admin read
  of ROWS that must be complete pages with `selectAllRows`: an un-ranged
  read stops at 1,000 rows whatever `.limit()` says. `trial_converted` asks
  the subscription itself whether its trial was a payer's free-days hold
  (`wasHeldPayingPlan`), never an event's `previous_attributes`. The month's
  credit top-up is measured against EVERY refill row of the month
  (`refill:<user>:<period>%`), never the base row alone. The seeded e2e user
  is an ADMIN (unlocked) — billing specs sign in as the free `e2e_free` user
  (`signIn(page, { as: "free" })`).
- Links: every in-app link is `Link` from `components/ui/link.tsx`, never
  `next/link` (ESLint refuses it). next/link prefetches every link that comes
  within 200 px of the screen, about four requests each: 1.89 of 3.12 million
  production requests in six days, each through the proxy, for about 35,000
  page views (2026-12-08 → 12-13). Ours prefetches once the reader means it:
  the mouse really MOVES on it (`isRealMouseMove`; never mouseenter, which a
  wheel scroll fires on every tile under a resting mouse), keyboard focus,
  touch. `prefetch="auto"` brings next/link's own
  behaviour back, for a page's ONE most usual next step: the header's "Create
  a card" and the owner's "Edit card" on their card page are the two. Never on
  a link that repeats, in the footer or in a menu. `prefetch="tile"` is for a
  link to a card in a grid or a list (`card-tile-structure.test.tsx` holds the
  tiles to it): on a touch device it loads when it comes into view (there the
  tap itself is the first sign of intent, and Next uses a prefetch only once
  it has ANSWERED), elsewhere on intent. My Cards' tile body is no link: it
  takes the same signals from `useLinkIntent`.
- Browse surfaces: `/gallery` and `/decks` are static (ISR) LANDINGS — search
  box + hub chips on top, curated rows below — that never read
  `searchParams`. Every search/filter/sort/page control lives on the VISIBLE
  dynamic siblings `/gallery/browse` and `/decks/browse` and navigates within
  them (`useSearchParamPatch`, `buildHref`/`pageHref`, `BrowseSearchBox`).
  Never link to `/gallery?…` or `/decks?…` (`proxy.ts` 308s known params to
  the sibling) and never bring back a hidden rewrite: Next's client router
  reuses the cached static tree for a same-path query change and never calls
  the server, so the URL changed while the grid stayed frozen (2026-09-22).
- Page width (TODO WD1, WD3, WD4, WD8, WD10): every page frame is
  `<PageContainer>` (`components/layout/page-container.tsx`;
  `page-container-structure.test.ts` fails on a hand-written
  `mx-auto … max-w-7xl px-4`), and EVERY page is WIDE (1920; owner
  2026-10-30) — `wide` is the default, so the header, footer, ribbon (D7)
  and every page root share one left edge. `size="standard"` (1280) is the
  creator's alone (`/create`, the card editor, `/create-guest`: WD7 is on
  hold with its redesign) and the test refuses it anywhere else; `full` is
  for a workspace. Extra width is more columns or a rail, never wider tiles
  or longer lines: card grids are `CardGrid` / `CARD_GRID_CLASS` (2 / 3 / 4
  / 5 / 6 by CONTAINER width — the grid sits in an `@container`; the
  five-column step keeps 1440–1536 px laptops near 260–280 px tiles (owner
  2026-10-29)), one-row strips `ROW_GRID_CLASS` + `rowTileClass` (the card
  page's rows too), deck grids `DeckGrid` (1 / 2 / 3 / 4). A tile drawn
  from a bigger file than its thumbnail asks for its FRAME's `sizes`
  (`CARD_GRID_SIZES` / `DECK_GRID_SIZES` on a wide page, the `DASHBOARD_*`
  lists in the dashboard; `card-grid.test.ts` holds each to its tile) — the
  thumbnail's default is the generous window-grid answer. Running text keeps
  its measure INSIDE the wide frame (WD6): `<Measure>` / `MEASURE_CLASS`
  (38rem) and `READING_TEXT_CLASS` (16 px, 18 px from sm), or ONE layout
  for a reading page, `ReadingLayout` (`components/layout/reading-layout.tsx`:
  a 38rem "measure" or 48rem "column" main, a sticky RAIL from lg — the
  page's action, related pages, "On this page" — and an optional left list
  from 2xl) with the rail's pieces `RailCta` / `RailLinks`
  (`components/marketing/rail-cta.tsx`): the legal shell, help sections,
  the SEO landings and every article (`ArticleView`). A page of forms caps
  its column (`DashboardShell readable`: 1024); a centred card (auth,
  unsubscribe) stays centred. Nothing past 320 px scrolls sideways: a grid
  whose columns can meet a wide child is `grid-cols-1` / `minmax(0,…)`
  (an implicit column sizes to its min-content), a table scrolls in its
  own box, and an sr-only element inside a scroller needs a `relative`
  ancestor inside it.
- Decks (2026-10-28 plan, TODO DK0–DK2; owner decisions D1–D13): a deck
  STORES `card_count` / `linked_card_count` (0143: physical cards,
  maybeboard out — and the dungeons, 0221; kept by ONE statement trigger, `sync_deck_from_entries`,
  which also touches `updated_at`) — tiles, lists, hubs and robots read
  them, never the entry rows (PostgREST's 1000-row cap). Counters
  (`likes_count`, `view_count`, the two counts, `created_at`; cards' too)
  are the SERVER's: 0143's guards revert an API role's write. Entry INSERTS
  go through the RPCs — `import_deck_entries` (the decklist commit, ONE
  transaction, merge-or-insert) and `add_custom_deck_entry` (a card added to
  a deck) — under the per-deck advisory lock and the 500-entry cap. Deck AI
  is PAUSED (`lib/ai/deck-ai-pause.ts`, `DECK_AI_PAUSED`: every new deck job,
  remix, estimate, idea and guide refused before any charge; running jobs
  finish, D6); the creator's card AI is untouched (D5). Vocabulary: proxy =
  any card made on PipGlyph; an entry is Imported (a real card, unchanged),
  Edited, Remix, Original or Not found — ONE `deckEntryStatus(entry, card)`
  (`lib/decks/entry-status.ts`) every surface reads, never a second
  derivation; "No longer available" is `deckEntryUnavailable`. Where an entry
  came from is `deck_cards.source` (0144: both RPCs write it; NULL = an older
  row; descriptive, never a gate). A card's import provenance is
  `cards.import_scryfall_id` + `import_fingerprint` (0144): INSERT-ONLY (the
  0126-style guard refuses an API role's change), written by
  createCardAction's insert — never a trigger, never an edit — the
  fingerprint the ONE hash of `lib/cards/import-fingerprint.ts`. "Edited" is
  ANY change to the card (owner 2026-10-29): it covers every field a maker
  can set — text, colour, rarity, frame + every `frame_style` switch, art +
  crop, collector fields, watermark, footer, `face_content`,
  `printed_types`, the whole `back_face` — and leaves out only what isn't
  the card (ids, owner, slug, visibility, tags, render pointers, stamps,
  counters, timestamps); its two lists name every `cards` column (a test
  reads `types/supabase.ts`), so a new column is a decision. Its field list
  is a version (v1 was widened before production stored one; the next
  change is `v2`, never a silent one). It is stored only when the creator
  says the card is still the import's (`lib/creator/import-baseline.ts`:
  form values against the import AFTER its own automatic steps — art fit,
  frame follows, part colour, anatomy — re-taken on every value change while
  the SETTLE WINDOW is open; it shuts on a quiet spell (150 ms, capped at
  500 ms), on any user gesture anywhere on the page (window capture,
  `IMPORT_SETTLE_GESTURES`: a drag-pan, a wheel zoom, a drop or a paste
  never pass the form's own events) and in every writer the maker sets off
  without one — a new one (an AI fill, an idea, a toast action) calls
  `closeImportBaseline()` first; a value the form held before the import
  and the import doesn't write (footer, watermark, set icon, finish) starts
  the card changed, `preImportChanges`; every fixture printing proves an
  untouched save, `creator-import-unchanged-printings.test.tsx`, and
  `creator-import-settle-window.test.tsx` the maker's changes). A
  PLATFORM rewrite of a fingerprinted field (a frame sweep, a typography
  fix) re-fingerprints the untouched imports it changes, in the same UPDATE
  on the trusted path (the guard allows it): `fingerprintAfterRewrite(before,
  after)`. SQL can't compute the hash (the canonical text is that module's
  JSON), so a SQL migration rewrites only rows `where import_fingerprint is
  null` and leaves the fingerprinted ones to a service-role script that
  calls the helper — else every untouched import it touches reads Edited
  (`tests/unit/db/import-fingerprint-migrations.test.ts` fails a migration
  after 0144 that doesn't, short of a `-- import-fingerprint: exempt` note).
  An entry's type line, cost, colours and
  mana value are `effectiveEntryFields` (`lib/decks/effective-entry.ts`: the
  printing is the authority for an unchanged import of it and for any card
  with no provenance linked onto a printing; else the card's own win — but
  a card's `color_identity` is its FRAME colour, so the entry's real
  letters win over a gold / colourless / land frame, and a split or
  aftermath card sums both halves' costs). D3: a deck holds its owner's
  own cards at any visibility or ANOTHER creator's PUBLIC card, on BOTH
  sides — the write (the insert policy and `deck_cards_guard_card_link`, a
  NEW `card_id` only, so an entry whose card stopped being public stays
  editable) and the read (`listDeckCards`, the one deck read every surface
  and export uses, withholds another creator's card that isn't public: RLS
  hands an unlisted card to anyone; a surface that reads its own rows —
  the share image, the tiles' cover colours — goes through
  `withDeckVisibleCards`, and the hero's fan, `featuredCardsOf`, takes the
  deck's owner); `canLinkIntoDeck` is the one rule — never widen either
  side to unlisted. A card's PAGE names the owner's own public, non-empty
  decks, and another user's only from a real creator — no admin, at least
  one public card of their own, and only while the card is public
  (0144 `public_decks_containing_card`, read by `listPublicDecksContaining`;
  "In decks", the "Decks with this card" tiles and the JSON-LD `isPartOf`
  are that one list, never a second read). Since 0149 "a real creator" is
  ONE function, `owner_is_creator(owner)` (no admin, a public card of their
  own — the anti-spam rule; trending and /creators' `list_public_creators`
  read it too, never a restated
  predicate), and the rule lives in ONE
  function, `public_deck_card_pairs`, which that list, the gallery tile's
  batched "In N decks" (`public_deck_counts_for_cards` →
  `publicDeckCountsForCards`, `CardWithStats.public_deck_count`) and the
  `deck_card_added` notification all read — a count, a list or a
  notification about "decks with this card" goes through it, never a
  restated predicate. It reads card → its entries → each entry's deck and
  runs `owner_is_creator` LAST, behind `offset 0` fences (0222; never one
  plain join again: the planner paired every public deck with every asked
  card, and a production build's ~125 pages ran their counts into the 3 s
  timeout). Another creator's card is credited
  ("by @handle", `DeckItem.cardOwner`) and linked at its maker's card page;
  its downloads are the card routes' (the viewer's plan). A gone card reads
  "No longer available" and never says why.
  Every deck LIST draws ONE tile, `DeckTile` (`components/decks/deck-tile.tsx`,
  TODO DK8.1: /decks + browse, format hubs, trending rows, profiles, My
  decks, a card's decks — never a tile of its own), fed by `listDeckTileArt`
  (`lib/decks/tile-art.ts`: ONE embedded read per page of decks — the
  colours and the first three of the page's own fan, by the page's rules: a
  private card nowhere, another creator's only while public, thumbs only).
  Its title is its one link, stretched over it; the author and the heart are
  siblings. Trending decks follow the GALLERY's trending rules (owner
  2026-11-04): `list_trending_decks_by_range` (0167) is 0166's
  `list_trending_cards` over deck likes — the same ranges, windows and
  half-lives (`lib/cards/trending.ts`; a test holds the two functions' range
  block equal), the owner's own like never, public, non-empty, real
  creators' decks only (`owner_is_creator`), one deck per creator, ties
  ending on the newest DECK, no padding — read by `listTrendingDecksByRange`
  (0149's `list_trending_decks` is no longer called), cookie-free on /decks
  and the gallery (both stay ISR); /decks'
  controls live on /decks/browse alone (sort, ChipGroup formats, `?owner=`).
  /decks' top (owner 2026-11-03, 0167) is "Featured themed decks" (also on
  the home page, ABOVE its trending cards: admin THEMES in /admin/featured,
  `deck_themes` / `deck_theme_decks` service-role only, read through ONE
  function, `list_featured_deck_themes`) and trending as the gallery's hero
  block with its Week / Month / Year / All time switch, opening on the
  month (`TrendingDecksRanges`: the gallery's `TrendingRangeSwitch`, never a
  second one; the gallery's plain decks row reads the week);
  its bottom is "Discover" (`list_discover_decks`: the gallery's weighted
  draw, 10+ cards ×3, likes / views damped, `lib/decks/discover.ts`) — never
  a list ordered by `updated_at` and called "newest" (every edit moves it).
  Both pools are trending's: public, `card_count > 0`, `owner_is_creator`.
  Deck notifications (DK8.6, 0149): `deck_like` (a public deck, never the
  owner's own like, once per liker and deck — never retracted, so a like
  loop can't toast again) and `deck_card_added` (ONE row per recipient and
  deck, never per card — payload `cardIds` / `count`; later cards MERGE
  into it, unread again only when the set grew, and an UPDATE raises no
  toast — a DEFERRED constraint trigger judged at commit, when 0143's
  statement trigger has stored `card_count`, and when a deck turns public);
  neither trigger can fail the write that fired it. The maybeboard is not
  the deck there either: `public_deck_card_pairs` leaves it out, as
  `card_count`, the tiles and the fans do.
  A deck's fan (`featuredCardsOf`: the hero, the tiles, the share image) is
  the commanders, then the owner's "Feature on cover" picks
  (`deck_cards.featured_rank`, 0150: 1–5, one entry per rank and deck,
  written by `set_deck_featured_entries` — the WHOLE list, rank 1 first,
  under the entry lock — or the owner's own UPDATE), then the seeded fill;
  a pick obeys the fan's rules (no private card for anyone, another
  creator's only while public). `decks.cover_url` may also hold one of the
  sixteen built-in backgrounds ("Shuffle" / a pick in the cover editor):
  0150's ONE `media_url_allowed` branch, site-relative and anchored, never
  a host — the app's twin `isDefaultDeckCover`
  (`lib/decks/default-covers.ts`); `deckCoverOf` draws a stored one as a
  default, never as an upload.
  A SAVED card joins or leaves the owner's decks from My Cards, the
  creator's edit and another creator's card page (TODO DK9) through ONE
  picker (`components/decks/deck-membership-picker.tsx`: checkboxes, a
  one-card row's board / copies, "＋ New deck" with its visibility ON SHOW
  as the card creator's Publish control — "Keep it private" over Unlisted /
  Public, Public picked (owner 2026-10-29); decks are unlimited) and
  ONE writer, `changeDeckMembershipAction` (`lib/decks/membership-actions.ts`:
  one deck, ≤ `MAX_MEMBERSHIP_BATCH` cards, `add_custom_deck_entry` per card
  with source `link`, D3 refused before the RPC, the 500 cap in words —
  `deckFullMessage` — a result per card, ONE revalidation). A removal deletes
  only an entry whose source SAYS the card brought it (no printing) and
  unlinks every other — a printing, an import / manual source, or NO source
  (unknown: in doubt the line stays). The creator's
  "Add to a deck" box (`creator-deck-box.tsx`, under the live preview) gives
  a NEW card / remix the save's `deck_id` — the payload main sends, pinned;
  never a remix's "change something" (`hasMeaningfulChange`) — and acts AT
  ONCE on an edit (D13), never touching the form; never for a
  guest or a frame preview; a deck that refuses the new card comes back as
  `deckEntryError` (the card is saved).
  The deck PAGE (TODO DK5, part 1) is one wide screen (`WIDE_FRAME_CLASS`):
  hero, the owner's bar, the CARDS first, then the breakdown and the guide.
  It reads `listDeckPageCards` — `listDeckCards`' rules (D3 filter, credits)
  with only `DECK_PAGE_CARD_COLUMNS` (identity, render pointers, provenance
  and every fingerprinted field; a late column missing on a database is
  dropped on 42703) — never `cards.*`. Views (Stacks / Grid / List / Table),
  grouping, sorting and the status filter are `lib/decks/deck-view.ts`
  (rows built on `deckEntryStatus` + `effectiveEntryFields`; rarity through
  `effectiveEntryRarity`), the view / group / sort remembered in ONE cookie
  (`pg_deck_view`, path `/deck`; no cookie = List on a phone UA, else
  Stacks). Every opener carries `data-deck-entry` (the pop-up's focus
  hand-back) and a name with its quantity and status (`deckRowLabel`);
  custom cards draw through `DeckEntryTile` → `CardTile`, printings on their
  own 5:7 tile (Scryfall "normal"), list rows at Scryfall "small"
  (`entryPrintingImage`). A visitor never reads a private card's title:
  `publicDeckItems` hides the entry name of a card they can't read unless
  the entry stands for a printing (then it is the REAL card's name), and the
  views draw a "Private card" tile — no art; the owner gets
  `DeckPrivateCardsNotice` ("Make public" is `updateCardsVisibilityAction`,
  its strong-language rule included). The sticky summary bar's format check
  and "Edit next" are the owner's. The page's status numbers — the filter
  chips, the bar's composition, the breakdown's "Card status" — are ONE
  count, `deckStatusCountsOf` (the deck's cards: the maybeboard and the
  dungeons never count — `countsInDeck`; each card under the badge it wears, "No longer available" its
  own); never a second count. Group by "None" keeps the sideboard, the
  maybeboard and the dungeons apart from the deck. Every group stays in the accessibility
  tree: no `content-visibility` or windowing on the card area (it hid
  off-screen groups from screen readers and made the page jump).
  The OWNER's page is the deck's editor (DK5 part 2): ONE provider,
  `DeckEditorProvider` (`components/decks/use-deck-editor.tsx`), makes every
  edit — steppers, Move to, Remove, the selection's bulk bar, the add box —
  draws it at once (useOptimistic over the server's rows; every edit is the
  VALUE it wants, `lib/decks/entry-ops.ts`) and sends it through the write
  queue (`lib/decks/entry-queue.ts`: one line per entry, a waiting edit
  replaced by a newer one of its kind, a failure cancelling the edits on top
  of it). The writes are the batch actions of `lib/decks/card-actions.ts`
  (`updateDeckEntriesAction` / `removeDeckEntriesAction`: one deck a call,
  every statement held to `deck_id`, ONE revalidation —
  `revalidateDeckEntryChange`: the deck's paths with IndexNow and My Cards'
  chips); their revalidation brings the page back with the answer — never a
  `router.refresh()` per edit (only after a request that never answered,
  or a `stale` refusal: the entries are gone, removed in another tab).
  A refusal rolls back and is SAID (toast + the live region); leaving with a
  write on its way asks first. A Move NEVER merges: two rows of one printing
  on one board are legitimate (your version beside the real card, a cover
  pick), so nothing may assume one row per key. A removal's Undo (the toast,
  the phone bar, ⌘Z) is `restoreDeckEntriesAction` — the lines back through
  the paths cards come in by, NEVER a direct insert, and each removed entry
  a NEW row of its own: `stageRestoreLines` (`lib/decks/entry-batch.ts`)
  writes each line onto a board where no row has its key (its own, else a
  free one, then moved home), since `import_deck_entries` merges a line into
  the first row with its key; only that new row gets the entry's board, card
  (D3 judged again) and cover pick (`featured_rank`); a line merged after all
  (another tab) is taken back out and said. A card alone comes back through
  `changeDeckMembershipAction`; what can't come back says why. The add box
  (`deck-add-box.tsx`, an ARIA combobox, "/" outside a field) searches My
  cards and other creators' public cards through GET `/api/decks/add-search`
  (a route, not an action: cancellable, never queued behind edits; no rate
  limit of its own yet — every limiter is a table with a label CHECK, a
  migration) and real cards through `/api/scryfall/search` (`order=edhrec`,
  its quota; ranked by `rankRealCards`: an exact word beats a longer word);
  `addToDeckAction` lands a card where `addTargetEntry` says (one copy more
  on the board's row, the real card's before your version — never a second
  line for the same card) or brings it in through the membership writer / a
  ONE-LINE decklist commit. Several at once (TODO DK5.17): results are
  TICKED while the list stays open (Space once the arrows moved the
  highlight — before that it types a space —, a click on the tick box; the
  listbox `aria-multiselectable`, `aria-selected` = the tick, the highlight
  the input's active descendant) and "Add N" / Ctrl ⌘ Enter sends them in
  ONE `addManyToDeckAction` (≤ `MAX_ADD_BATCH`: each lands as one add —
  PipGlyph cards in one membership call, each real card its own one-line
  commit on `named` —, a result per card, ONE revalidation; the editor's
  `addMany` draws them as one `batch` op with one undo); Enter still adds
  the highlighted one alone. The commit's core is `commitImportLines`
  (`lib/decks/import-commit.ts`): a decklist import spends
  `deck_import_commit`, the add box's add and an undo the single-card
  `named` quota — the caller's choice, never the browser's. The bulk bar
  is a `next/dynamic` chunk (`deck-owner-parts.tsx`; under vitest
  `tests/stubs/next-dynamic.tsx`, `dynamicReady()`) — only a part NOT on
  screen at load may be: a lazy part's controls are dead until its chunk
  loads and hydrates (a row's "⋯" clicked after a reload never opened).
  A card DRAGS onto another board (TODO DK5.15; Stacks, Grid, List): native
  HTML drag, ONE hook (`components/decks/use-board-drag.tsx`, rules in
  `lib/decks/board-drag.ts`) — on a fine pointer only (`BOARD_DRAG_QUERY`;
  touch keeps its long-press select and its scroll), never from a control
  beside the card, a picked card carrying the selection; a group is the
  board it stands for (`boardOfGroup`: `main-*` / "deck" = the mainboard),
  a drop target only where the menus offer the board (`moveTargets`), plus
  a tray of the format's boards while a card is held; a drop IS the
  editor's `move` (one write, said, undoable, focus held) — never a second
  move path, and no judgment of a card for the commander zone the menus
  don't make. Every entry's Edit is
  `entryEditTarget` (`lib/decks/return-to.ts`) with a `returnTo` the
  creator and the editor follow only through `deckReturnPath` (a deck page,
  our `#entry-` / `#next-` anchor, nothing else — the card editor only to
  one of the user's OWN decks, `ownDeckReturnPath`); "Edit next" comes back
  to `#next-<id>` with the focus on the next one. A row's keys (+ − M S) act
  only on a focused opener; selection is Select / Shift + click / a long
  press (touch), and its Done hands the focus to the card picked last (else
  the Select toggle), never `<body>`; the pop-up is a bottom sheet on touch;
  the large preview pane mounts from 1280 px only (its picture the 600 px
  thumb, never the HD PNG) and follows the focus at once but a pointer only
  once it RESTS (`HOVER_REST_MS`), holding while its menu is open — its
  buttons never act on a card the pointer only crossed.
  Undo / redo and the change history (TODO DK5.13): the editor keeps ONE
  stack (`lib/decks/undo-history.ts`) — every edit is recorded as its
  REVERSE, and a reverse hands back its own reverse, which is the redo; the
  toolbar's Undo · Redo (`deck-history-controls.tsx`), ⌘Z / ⇧⌘Z / Ctrl Y, a
  removal's toast and the phone bar all run it. A new editor edit records
  its reverse there, never a second stack. The SERVER's history is
  `deck_entry_changes` (0165), written by ONE row trigger on `deck_cards`
  (every write path, once; append-only for every API role; the owner reads
  it through RLS) — never insert into it from code. The plan gate is
  `historyAccessFor` on `getEntitlements` in `lib/decks/history-actions.ts`
  (Pro full, Plus 30 days, free locked: session undo only); the weekly
  prune cron calls `prune_deck_entry_changes` — an owner whose Pro ENDS
  keeps the older rows 30 days more (owner 2026-11-02), from when Pro ended
  as `deck_history_pro_ends` records it (a `profiles` trigger stamps the
  write that ends it; a comp run out by the clock is its
  `comp_expires_at`), never from "now"; a deck keeps at most its newest
  `DECK_HISTORY_MAX_ROWS` (10,000). "Restore this version"
  (`planRestore`) writes ONLY through the batch actions — removals, updates
  and `restoreDeckEntriesAction` (D3 judged again) — never a direct insert,
  after `claim_deck_restore` (the entry lock, the plan's head re-read, one
  restore per deck at a time).
  The breakdown's charts (TODO DK7, free for everyone) are
  `computeDeckCharts` (`lib/decks/deck-charts.ts`, over `deckRowsOf`: the
  effective fields, the maybeboard and the dungeons never counted; its curve adds up to
  `computeDeckAnalytics`' card for card), both over the VIEWER's rows
  (`viewerDeckBreakdown`: through `publicDeckItems`, so a visitor's
  counts never name the type a "Private card" tile hides): ONE curve bucket,
  `manaValueSlot`, shared with the list's "Group by mana value". The curve,
  the average / median mana value, Card types and the lands count the main
  deck and the commander only, never the sideboard or a companion
  (`countsTowardDeckStats`: also the summary bar, the report PDF and the AI
  deck brief / guide) (owner 2026-10-29). The TOTAL mana value (TODO DK11
  (b): `DeckAnalytics.totalManaValue`, mana value × copies over those same
  cards, lands 0) is in the summary bar and the breakdown with ONE info box
  (`TotalManaValueTip`) linking the guide
  `content/articles/total-mana-value-mtg-decks.mdx`. Every help box on the
  page — the boards, each breakdown part, the format issues' list — is
  `InfoTip` (`components/ui/info-tip.tsx`: a resting mouse or a KEYBOARD
  focus shows it and takes no focus, a press pins it and moves the focus
  in, Escape hands it back; a portal, so no `overflow` clips it) and its
  words are `lib/decks/deck-help.ts`, held to the counting code by
  `tests/unit/decks/deck-help.test.ts` — change a counting rule and its
  words together. A format issue about a card (`DeckWarning.entryIds`,
  validateDeck given the entries' ids) links to that card's row: the list's
  `goToEntry` lifts a filter, the curve filter or a folded group, then
  scrolls, marks and focuses it. A curve
  bar FILTERS the list above through `DeckCurveFilterProvider`
  (`components/decks/deck-curve-filter.tsx`, around both sections; it
  holds the picked column only — the ids come from the page's latest
  curve), and the focus goes to the list's notice and back. Every chart
  has a table twin (`DeckChartCard`'s "Table" switch); the series are
  `--color-chart-1` / `-2` (validated pair; a mana colour only where it
  means a colour). The playtest (draw odds, the sample hand:
  `lib/decks/draw-odds.ts`, `lib/decks/sample-hand.ts`) shuffles the
  MAINBOARD and reads the viewer's rows (`publicDeckItems`); its pictures
  are the list's (600 px thumbs, printings on 5:7 tiles, a "Private card"
  face). Turn order comes from `lib/decks/format-rules.ts`
  (`formatIsMultiplayer`: Commander / Oathbreaker are on the draw with no
  play / draw choice, CR 103.8c — Brawl is 1v1). The sample hand has NO
  mulligan (owner 2026-10-30, TODO DK11 (f)): seven cards, then draws; a
  hand the reader doesn't like is a New hand — never bring the London
  mulligan back without the owner. Keywords read only the rules text a PipGlyph card carries
  (`lib/decks/keyword-frequency.ts`; deck_cards stores no Oracle text).
  What the API hands out matches the page (TODO DK0.11, migration 0151).
  An UNLISTED deck is link-only: the decks policy admits it only to a
  request that NAMES it — its slug or id in the `x-pipglyph-deck` header,
  `viaDeckLink` (`lib/decks/deck-link.ts`) — so no list holds it, and its
  entries, likes and feedback follow (their policies ask the decks policy,
  never a visibility list of their own). A read or write that reaches an
  unlisted deck as a visitor names it (the page's deck by slug and rows by
  id, the share image, the like, the deck feedback); without it the deck
  reads as missing. A deck GUIDE is read through ONE function,
  `deck_guide_for_viewer` (`getDeckGuide`): the text only for a Pro viewer
  (`viewer_is_pro()`, held to entitlements.ts by a test), redacted for
  anyone but the owner — a card the visitor's list hides reads "Private
  card", or its printing's name — and `withheld` (the teaser) otherwise; no
  API role reads `deck_guides`, and the stored text is never rewritten. The
  redaction matches names FOLDED (`guide_name_fold`: typedForMatching's
  six, accents, æ / œ / ß, spaces) in ONE pass of ONE longest-first
  pattern built once per guide, each match named by its fold in a jsonb
  map (one the map can't name reads "Private card": fail closed), the shown
  names that hold a hidden one as guards kept whole — never a chain of
  replaces (a replacement was read again), never a regex per name per
  match; past 150 hidden names (or 400 in all) a visitor gets the teaser. A
  VIEW counts once per viewer, deck and UTC day (`recordDeckView`,
  `lib/decks/views.ts` → `record_deck_view`, service role only): never the
  owner, a crawler (isbot), an empty user agent or a prefetch; the viewer is
  an HMAC of the user id, else the network + agent, re-keyed in the database
  by a SHA-256 under the day's salt, which it drops after the day — no
  address, id or cookie is stored. `deck_views_by_day` is the owner's
  per-day read (DK7.4's data); the weekly prune cron keeps 400 days.
  Unlisted CARDS are still listable through the API (the same shape; a
  follow-up). The app shipped BEFORE 0151 (#679): `getDeckGuide` and
  `recordDeckView` fall back to main's calls on PGRST202 — remove both once
  0151 is on production and dev.
  A deck is COPIED (TODO DK5.16, migration 0164) through ONE database call,
  `clone_deck` (`cloneDeckAction`, `lib/decks/clone.ts`): a PRIVATE copy of
  a deck the caller may open, never its description or cover, no card made;
  each entry by the deck rules — a card that can't be linked loses its link,
  an entry with no printing whose card can't come along (or is gone) is
  SKIPPED, a kept printing the page masks for the caller (strong language)
  is copied as "Private card" (`maskedCloneEntryIds`: SQL can't run the
  detector) — ≤ 500 rows. "Copy deck" shows only when the copy would hold
  an entry (`cloneableEntryCount`). Lineage is its own table,
  `deck_remix_sources` (a deck id is its LINK: never a column on `decks`),
  no API role's, read only through `deck_remix_credit` (the source named
  while public or the viewer's own, else "another deck"); a copy of the
  caller's OWN deck ("Duplicate") writes no lineage and no `deck_cloned`
  (once per cloner and deck). "Similar decks" is `list_similar_decks`
  (public decks only, real creators, the same commander or the same colours
  and ≥ 4 shared cards that aren't STAPLES — in more than 10 % and 20 of the
  public decks, `lib/decks/similar-decks.ts` — matched by what every visitor
  reads), read cookie-free and cached an hour (`listSimilarDecks`). "Tokens &
  emblems" (`lib/decks/deck-tokens*.ts`) is display only: Scryfall
  `all_parts` through the shared client with a timeout, a success cached a
  day and a failure minutes, logged as `deck_tokens` on a signed-in viewer.
- A deck is started through ONE dialog (TODO DK4; the four-step wizard is
  gone): `NewDeckDialog` (`components/decks/new-deck-dialog.tsx`), opened
  from any page by `useNewDeck().openNewDeck({ format?, cardId? })` /
  `NewDeckButton` (`NewDeckProvider` sits in the root layout; the dialog's
  code loads on first use); `/dashboard/decks/new` (the header's link) opens
  it over My Decks. Visibility is PUBLIC by default and private is the
  maker's choice — "change" opens the card creator's Publish control in deck
  words (a "Keep it private" box over Unlisted | Public). It reads the
  viewer from GET `/api/me` (never a server action), makes the deck FIRST
  and then imports a pasted list through the deck page's resolve → commit
  with NO review step — so only an EXACT match goes in as its card; a best
  guess is committed as the name typed (a placeholder) and the toast names
  it and the skipped lines. Never twice: a refused list keeps the deck and
  offers the list again under the commit's `firstImportOnly` (refused once
  the deck holds an imported entry), and a press after a lost create
  answer sends `reuseRecentTwin` (the same deck made in the last minute
  comes back). An empty deck opens as `/deck/<slug>?new=1`
  (`useFocusAddOnNewDeck` focuses the empty deck's "Paste a decklist" door —
  else the owner bar's Import decklist — and drops the flag under the rule
  below; the addresses are `lib/decks/new-deck-paths.ts`, kept
  free of the parser); a signed-out visitor's input waits in
  sessionStorage for the trip through sign-in (`lib/decks/new-deck.ts`,
  never the URL; sign-up returns through onboarding's own `next`). Closed,
  the focus goes back to its opener; a render that throws (a chunk that
  won't load) is caught by the provider, never Next's whole-page error.

- A router navigation a component makes BY ITSELF (an effect's
  `router.replace`, e.g. dropping `?import=1`) runs ONCE (a ref: StrictMode
  runs effects twice in dev) and the component's own server actions wait
  for it (`useTransition`
  around the navigation, the button disabled while it is pending): Next
  16.2's router queue loses an action dispatched while a navigation that
  pre-empted another is pending — it is chained after the pre-empted node
  (`components/decks/import-decklist-dialog.tsx`; e2e `decks.spec.ts`).
