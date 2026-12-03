# Tests

Two-tier test layer:

- **Unit tests** (`tests/unit/`) — Vitest, run in Node. Cover `lib/`
  helpers, route handlers and a few components, grouped by area under
  `tests/unit/<area>/` (admin, ai, api, auth, billing, cards, content,
  creator, db, decks, devops, email, format, messages, moderation, mse,
  notifications, og, pips, render, routing, scryfall, seo, updates,
  validation). `npm run test:coverage` prints the coverage table and
  enforces the floors in `vitest.config.ts` for the money/auth areas.
- **End-to-end tests** (`tests/e2e/`) — Playwright, run against a live
  dev server. Marketing + a11y smoke run anywhere; the auth / create /
  custom-pips / Scryfall / decks / challenges / frame-editor / pricing
  specs run against the **local Supabase stack** (see below) and
  `test.skip()` cleanly when it isn't set up.

## Running locally

```bash
# unit
npm run test:unit              # one-shot
npm run test:unit:watch        # watch mode

# e2e — one-time setup
npx playwright install chromium

# e2e — run
npm run test:e2e

# both
npm test
```

## CI

### Tiers: what a run costs, and how to work with them

Actions minutes are billed (private repo; every job is rounded up to a whole
minute). The first job of every run, **Classify the change**
(`scripts/ci-classify-change.mjs`, rule in `scripts/lib/ci-docs-only.mjs`),
puts the run in one tier and says which, and why, on the run summary:

| Tier | When | Runs | Billed |
| --- | --- | --- | --- |
| **full** | a READY pull request; a merge to `main` that no green full PR run already tested; anything unclear | everything — the unit shards WITHOUT coverage on a PR, with coverage + the floors on `main` | ~61 min on a PR (measured 2026-10-16), ~73–80 on `main` |
| **draft** | a DRAFT pull request that changes code | typecheck + lint + build, and the notes tests | ~7 min (measured 2026-10-13) |
| **notes** | every changed file is notes (PR or merge to `main`) | the notes tests (`npm run test:docs`) | ~3 min |
| **verified** | a merge to `main` whose tree IS its PR head's tree (the branch held all of `main`) AND whose head has a GREEN FULL pull request run | the cache warm-up + Frames published (the objects the merge adds) | ~5 min (estimate) |
| **nightly** | the schedule (03:23 UTC), on `main` as it is | the six unit shards with coverage + the floors, the Frames published SWEEP of the whole bucket, and Preview parity's outline guard alone in Chromium + WebKit (no bake) | ~42 min (estimate; a cold CDN night adds up to 20) |
| **idle** | the schedule, when a run on that commit already passed the floors | the Frames published sweep only (the bucket can change with no commit) | ~5 min (estimate; up to 22 on a cold CDN night) |

**Working with it: open the pull request as a draft while you iterate, mark
it ready when you want the full checks.**

```bash
gh pr create --draft …     # every push: the draft tier
gh pr ready 123            # starts the FULL run on the same commit, no push needed
gh pr ready 123 --undo     # back to draft: the NEXT push runs the draft tier
```

- A draft cannot be merged (GitHub refuses it), and its gate reports as
  **Draft checks (typecheck, lint, build)** — the required name
  **Typecheck, lint, unit** stays "Expected — waiting for status" until a
  full run has finished. That is deliberate: the draft run leaves "skipped"
  on E2E, Frames published and Visual regression, and a skipped required
  check counts as satisfied. A green gate under the required name would
  still be on the commit in the minutes after "ready for review", before
  the full run had judged anything. The gate also waits for every other
  required job, so it is the last check to turn green.
- A pull request opened ready, and every push to a ready one, is a full run.
  A newer push (or "ready for review") cancels the run in flight for that
  pull request. Merges to `main` never cancel each other.
- A cancelled DRAFT run's gate passes with "superseded" on its summary, so
  "Draft checks" is not left red after `gh pr ready` or a newer push: it is
  not required, and the run that cancelled it judges the commit (the
  **Cancelled-run marker** job runs only in a cancelled run — "skipping"
  everywhere else — and tells the gate so). A draft run that fails for real
  is red as before. A cancelled run of any other tier still FAILS
  "Typecheck, lint, unit" — a passing or skipped required check there could
  let a commit merge unjudged — so a superseded ready push shows red on its
  old commit (not on the pull request's head).
- `--undo` starts no run (`converted_to_draft` is not a trigger): the commit
  keeps the results it has, and a full run already in flight finishes —
  cancel it by hand if you want the minutes back.
- A full run that is not needed is the expensive mistake: marking ready and
  then pushing three fixes costs three full runs. Push the fixes as a draft.
- **Re-run the FAILED jobs, never the whole run** — after `frames:promote`
  turns "Frames published" green, or after a runner hiccup:
  `gh run rerun <run> --failed -R TOOTRJ/cardforge` (the page's "Re-run
  failed jobs"). It re-runs the failed jobs and the gate behind them
  (~5 min) and keeps every passed job's result; "Re-run all jobs" is a
  second full run (~70 min). In 2026-10-02 → 16, 25 whole-run re-runs —
  most of them after a promote — cost ~1,300 billed minutes.
- **WebKit is installed only where it can catch something.** Preview
  parity runs the on-art outline's guard
  (`tests/parity/outline-engines.parity.spec.ts`, TODO 4.36) in Chromium on
  every run, and installs WebKit for it — ~138 MB of apt against
  Chromium's 21.5 MB: ~48 minutes on a slow-mirror day, past the required
  job's timeout — only when the classifier's `webkit` output says so
  (`webkitFor` in `scripts/lib/ci-docs-only.mjs`): a pull request that
  touches the outline's code or its guard (`OUTLINE_WEBKIT_FILES`), a full
  run on `main`, and the nightly run, where the job runs the guard alone
  (`node scripts/parity.mjs --outline-only`). A new file the outline is
  drawn by joins `OUTLINE_WEBKIT_FILES`.
- **A new or moved parity case: record the linux half while still a
  draft.** Run `gh workflow run parity-record.yml --ref <branch>` (the
  commands are at the top of `.github/workflows/parity-record.yml`), commit
  the `parity-baseline` artifact's files next to your `darwin/` ones, THEN
  `gh pr ready`. The first full run is then green instead of red on Preview
  parity and `parity-matrix.test.ts`, and the second full run that only
  committed the linux files is gone (~6 minutes instead of ~70).
- `main`'s ruleset does NOT require a branch to be up to date before
  merging, and every pull request run already tests the merge with the
  `main` of that moment. Merge `main` in when it conflicts (or a change on
  `main` is one your pull request must be tested against), not as a routine
  step before merging: each merge is another full run.

**Notes** are an allow-list — a pull request is notes-only when EVERY changed
file is on it:

| On the list (`.md` only) | Never on it |
| --- | --- |
| root `*.md` (`TODO.md`, `CLAUDE.md`, `README.md`, `BILLING_SETUP.md`, …) | `*.mdx` anywhere — `content/articles/*.mdx` are pages |
| `docs/**/*.md` | `supabase/**` (even its README: it starts a Supabase preview branch) |
| `.claude/**/*.md` | `.github/**` |
| `tests/README.md`, `tests/parity/README.md` | `app/`, `lib/`, `components/`, `content/`, `public/`, `scripts/`, `types/`, everything else under `tests/`, every `.txt`, `docs/*.json`, a bare `LICENSE` |

`npm run test:docs` is the unit tests that READ a notes file —
`frames-doc.test.ts` (docs/FRAMES.md, CLAUDE.md's section titles) and
`art-window-coverage.test.ts` (TODO.md's item numbers; its bucket-master
checks report "unavailable" there, no masters are fetched) — because a
notes-only PR can break exactly those. **A unit test that starts to read a
Markdown file joins `DOCS_READING_TESTS` and the `test:docs` script**;
`tests/unit/devops/ci-docs-only.test.ts` fails until it does (it scans every
unit-test source for a string naming a `.md`, `docs/`, `.claude`, README or
LICENSE), and fails too if app code starts to read a `.md`. The coverage
floors do not apply where no shard runs (notes, draft).

The **verified** tier (owner 2026-10-16) rests on two facts, each proven or
the run is full:

1. **Same tree** — git alone: the merge's tree equals its second parent's
   (the PR head), and its first parent is an ancestor of the second (the
   branch held all of `main`). Since the ruleset refuses non-fast-forward
   pushes, every earlier tip of `main` is an ancestor of the head too, so
   every PR run of that head tested exactly the head's tree.
2. **A green FULL run of it** — the GitHub API, with the run's own
   read-only token (`actions: read`; `scripts/lib/ci-runs.mjs`): a
   `pull_request` run of `ci.yml` on that head sha, in this repository,
   completed and successful, whose latest attempt's "Typecheck, lint,
   unit", "E2E (local Supabase)", "Visual regression", "Frames published"
   and "Preview parity" all SUCCEEDED (a draft or notes run is green with
   them skipped), and no job failed.

Fail-safe: `main` moved under the PR, no such run, a missing token, an API
error or timeout (one retry), an unexpected answer, a classifier crash — all
run the **full** tier, with coverage. The verified tier still runs the
**Warm the caches** job, because `main`'s run is what SAVES the caches every
PR restores (a PR can read only its base branch's caches): `frames-<hash>`
(the unit shards' `.frames-cache`), `visual-frames-<hash>` (visual bakes,
parity, `parity-record.yml`) and setup-node's npm cache — each looked up
first and filled only on a miss (a moved manifest, or the 10 GB limit's
eviction) — and **Frames published**. The manifest no longer forces a full
run on `main`.

**Frames published never walks the whole bucket on a pull request or a
merge** (2026-11-10). Those runs look up only the manifest objects they add
or change (`frames-check.mjs --incremental`, against the pull request's base
or the commit before the push) — nothing on the runs that leave the manifest
alone. The whole bucket is the nightly **sweep**'s (`--sweep`). Every lookup
goes at the pace of `createLookupPacer` (`scripts/lib/frame-objects.mjs`):
fast while the CDN answers from its cache, about one a second when it does
not, a minute's pause on a 429. A pull request is compared with `main`'s
tip whatever branch it targets (a stacked pull request must not skip its
base's frames), and what a run ADDS must all be verified — its budget grows
with the count (13 to 22 minutes). Why: ~30 full walks a day, two of them through a
cold CDN, exhausted production's storage connections and the site's
thumbnails, uploads and bakes were refused for 45 minutes. A sweep the slow
pace keeps from finishing is GREEN with the count it left (its starting
point moves on each night); only an object that is MISSING is red.

**Coverage runs off a pull request only.** A PR's six shards run plain
`npm run test:unit:shard` (no V8 counters); a failing test still fails its
shard and the gate. `main`'s full runs and the **nightly** schedule record
coverage and `Unit coverage` holds the floors. A red `Unit coverage` on
`main` (a floor dropped, or a unit test failed) fails `main`'s run AND opens
one issue, "CI: unit coverage is red on main" (`coverage-alert`: commented
on by the next red run, closed by the next green one). The floor that
dropped came from a merge since the last green coverage run — at most a day
of merges. `npm run test:coverage` locally checks the same floors before you
push, if you touched an area with one (`lib/billing`, `lib/stripe`,
`lib/auth`, `lib/seo`, `lib/ai`).

**Rolling back** both is one revert of the pull request that brought them
(`ci: skip main's re-test of a verified tree; coverage off pull requests`):
the classifier, the gate's table and the tests move together.

Rules for whoever edits the workflow:

- Never a workflow-level `paths-ignore` (or `paths`): a workflow that does
  not start leaves the required checks "Waiting for status to be reported"
  and the PR cannot merge. A job skipped by its own `if` reports "skipped",
  which a required check accepts.
- A new job takes its group's condition, `needs: changes` and
  `if: ${{ !cancelled() && needs.changes.outputs.<group> != 'false' }}`
  (`static`, `unit`, `coverage`, `heavy`, `frames`, `warm`) — so a FAILED
  classifier runs it — and is added to the test's `GROUP_JOBS`.
- A renamed full-tier job (`FULL_RUN_JOBS` in `scripts/lib/ci-runs.mjs`)
  is renamed there too, or every merge silently runs the full suite again
  (`ci-docs-only.test.ts` holds the names to the workflow).
- The gate accepts exactly one shape per tier (the table in the workflow);
  "skipped" passes only where the classifier put it, and a failed or
  cancelled classifier is red.
- Artifacts: 3 days for a run's diagnostics (`coverage`, `playwright-report`,
  `visual-results-*`, `parity-report`, `parity-differences`), 7 for the two a
  contributor fetches to commit (`visual-baseline`, `parity-baseline`), 1 for
  the shards' blobs (read by the same run only). Nothing reads an artifact
  of another run.

`.github/workflows/ci.yml` runs on every PR, on `main` and nightly: typecheck,
lint, unit tests (coverage floors on `main`), `next build`, and the **full** Playwright
suite against a Supabase stack booted inside the runner (its keys are
generated per run; no secrets involved; the paid layer is switched on so the
pricing specs run). A red e2e job is a real signal — in 2026-09 the suite had
drifted to 12 failures locally and two of them were production bugs. The
job summary lists every skipped test and every test that only passed on a
retry (`scripts/e2e-summary.mjs`) — a flake that keeps appearing there is a
bug to fix, not noise.

The required **Typecheck, lint, unit** check is a gate over the jobs its
tier runs (the table in the workflow): in the full tier `static`
(typecheck, lint, `next build`) and `unit` (the unit suite in six shards —
vitest's `--shard`, a hash of each file's path, so there is no file list to
keep), plus, off a pull request, `coverage`, which merges the shards' blob
reports (`npm run test:coverage:merge`) and holds the coverage floors of
`vitest.config.ts` to the WHOLE suite. A covering shard only records
coverage (`VITEST_COVERAGE_SHARD=1`: its share of the tests could never meet
a floor); nothing else may set that variable. One machine's
`npm run test:coverage` is unchanged and checks the same floors.
`tests/unit/devops/ci-unit-shards.test.ts` pins the shape.

A shard is never faster than its slowest FILE (vitest runs a file on one
worker), so a file that takes minutes is split by a rule, not by a list: the
per-master art-window check runs in `art-window-coverage-<1..4>.test.ts`
(`tests/unit/render/art-window-masters.ts` — under coverage its pixel loops
run ~9× slower, and V8's coverage cannot be switched off for one file) and
the title-room bakes in `title-room-scaled-pips-bake-<1..4>.test.ts`
(`title-room-scaled-pips.ts`). Each part file is three lines; the first file
of each holds the proof that the parts are, together, exactly what the one
file checked — a part can be added or removed, never silently lost.

The **Visual regression** jobs gate the renderer's
pixels (next section) and **Preview parity** holds the browser preview to
the bake (the section after).

## Visual regression (renderer pixels, TODO 7.1)

The **Visual regression** job bakes a fixed card matrix through the real
Satori bake and compares each card's pixel hash with the committed
`tests/visual/baseline.json`:

- `tests/visual/matrix.ts` — every frame template (published or not) × 8
  colours (the seven frame keys, gold as three colours, plus a two-colour
  card) × a short and a long card of the template's first kind; every other
  kind the template hosts once; foil and etched on a spread of frames; the
  HD preset (the stored bake's size) for every template's long card; square
  print corners on a few; an "edge" card (100/100, a four-mode Command,
  reversed-hybrid and unknown symbols) on one frame per family. A new
  template, kind or colour joins by itself; a new rendering feature (a crown,
  a new finish) gets a case here in the PR that adds it.
- `tests/visual/bake.visual.ts` — the bake, with the stored bake's contract
  (brand mark, no footer text, round corners). Hermetic: generated art, the
  committed/locked fonts, and the frames bucket objects read from a local
  cache (`tmp/visual/frames/`, gitignored) that the script fills by manifest
  key and checks against the manifest's sha256 — on a local run from the
  machine's [shared frame cache](#the-shared-frame-cache). Card Conjurer-derived frames
  never enter git: the baseline holds 16-hex hashes of the decoded pixels,
  nothing else.
- `scripts/visual-regression.mjs` + `scripts/lib/visual-gate.mjs` — fetch,
  shard, gate, report. The fetch (`scripts/lib/visual-frames.mjs`) takes a
  quick pass and then retries, one at a time, whatever storage refused (a
  429, a 5xx, a hang, a 400 for an object that is there).

```bash
npm run test:visual                # bake + gate (dev bucket locally)
npm run test:visual -- --update    # rewrite tests/visual/baseline.json
npm run test:visual -- --only m15/r/ --save   # a few cases, PNGs in tmp/visual/renders/
```

What CI does with a changed hash:

| The PR… | Result |
| --- | --- |
| changes pixels, no `CARD_LAYOUT_VERSION` bump | ❌ `unbumped-change` — bump it (+ `VERSION_ROLLOUT`, + a scope when only some cards change) |
| bumps, baseline not regenerated | ❌ `regenerate` — the diff list and the regenerate command; commit the new baseline |
| bumps, a changed case outside the bump's scope (judged at the base branch's version, before and after regenerating) | ❌ `outside-bump-scope` — the sweep would stamp that card without re-baking it |
| regenerates the baseline without a bump | ❌ `unbumped-regeneration` |
| adds, removes or redefines matrix cases (a case's row, preset or corners changed in `matrix.ts` — its input fingerprint moved) | ❌ `cases-changed` — regenerate; no bump needed |
| changes only print-only cases (square corners: the PDF and the Square download are rendered live, never stored) | ❌ `print-changed` — regenerate; no bump needed, never "outside the scope" |
| bumps with the regenerated baseline | ✅ |

Each baseline entry is `<pixel hash>:<input fingerprint>`: the same input
drawing different pixels is a renderer change; a new input is a matrix edit.
A change to the harness itself (the generated art or the render contract in
`bake.visual.ts`) raises `VISUAL_HARNESS` in `matrix.ts`, which redefines
every case — never raise it to get a renderer change past the gate.

"Bumped" is judged against the base branch (`--base HEAD^1` on CI's merge
commit), never against the baseline file. The bake runs in three parallel
jobs of four shards each; the gate job merges their hashes and uploads the
baseline it would write as the `visual-baseline` artifact —
`gh run download <run> -n visual-baseline -D tests/visual` takes it when
regenerating locally isn't convenient. The pipeline is deterministic across
platforms for the pinned sharp/libvips (2026-09-29: the baseline made on
darwin-arm64 / Node 25 matched all 849 cases on CI's linux-x64 / Node 24
runner, and a 3-shard local run matched the 4-shard baseline); if every case
changes at once with no code change, the report names the tool or input
that moved. `tests/unit/render/visual-matrix.test.ts` also fails the fast
unit run when the baseline no longer matches the matrix or the layout
version. DB frame-profile overrides are outside the suite (their saves null
the stamps and the platform re-bakes).

### The shared frame cache

The frame PNGs (1,629 objects, about 1.3 GB) are downloaded ONCE per machine,
not once per checkout: every agent worktree fetching its own copy took the
org past Supabase's cached-egress quota (2026-10-22). On a local run,
`npm run test:visual`, `npm run test:parity` and `node scripts/frames-fetch.mjs`
all go through one store (`scripts/lib/frame-cache.mjs`):

- **Where:** `~/.cache/pipglyph/frames`, the bucket objects by their
  content-addressed key (`m15/w.<hash>.png`). It is outside every checkout
  and never committed.
- **The checkout's folders stay:** `tmp/visual/frames/` (object keys) and
  `.frames-cache/` (manifest keys, for `FRAMES_BUILD_DIR`) are still there
  and still pruned to this checkout's manifest. They are filled from the
  store by a hard link, so there is no second copy on disk (a plain copy
  when the store is on another volume). A download lands in the store
  first. Every store file is read-only (0444), and its links share the mode,
  so an in-place write to any of them (`sharp().toFile`, `writeFileSync`)
  fails with EACCES instead of changing every worktree's copy. The scripts
  only ever write a new file and rename it over the old name (or unlink
  one), which needs the folder writable, not the file. The store may not
  sit inside a checkout's folder, nor a folder inside the store: a sync
  refuses that, so a prune can never reach a store object. A `*.part` temp
  file left by a sync that died is swept by the next sync once it is an
  hour old; a fresh one is another process's write and is left alone.
- **Safe to share:** a store file is used only when its bytes hash to the
  manifest's sha256. A corrupt or half-written one is fetched again and
  replaced. Every write, to the store or a checkout, is a temp file renamed
  into place, so several agents can sync at once. One checkout never prunes
  the store, because another worktree's manifest may still need an older
  object.
- **Which bucket:** locally the DEV bucket. `--origin <public bucket base>`
  names another, production's included. CI reads production's first, then
  dev's for a frame not promoted yet. When a local `frames-fetch` finds
  objects missing from the dev bucket, it says how to fix that:
  `npm run frames:restore-dev`, or `--origin` with production's public
  bucket for that run.
- **CI is unchanged:** with `CI` set there is no store. The folders are
  `actions/cache` entries keyed by the manifest's hash, as before.
- **Env vars:** `PIPGLYPH_FRAMES_CACHE=<dir>` moves the store (`~/` works).
  `PIPGLYPH_FRAMES_CACHE=off` skips it, so each checkout fetches on its own
  as before.
- **Clearing it:** `rm -rf ~/.cache/pipglyph/frames` (or your
  `PIPGLYPH_FRAMES_CACHE`). It only grows, by the new objects each frame
  change publishes. The next run fetches what a checkout needs. The disk
  comes back once the worktrees' `tmp/visual/frames` and `.frames-cache`
  links are gone too (removing a worktree removes them).
- **Seeding it without a download:** copy an older worktree's
  `tmp/visual/frames` into it, `cp -c -R <worktree>/tmp/visual/frames/ ~/.cache/pipglyph/frames/`
  (`-c` clones on APFS, so it costs no disk). A worktree's own checked
  copies also seed an empty store by themselves on its next sync.

## Preview parity (the browser preview ⇄ the bake, TODO 3.11)

The card a person edits is drawn by `components/cards/card-preview.tsx` in
their browser; the card that is stored, shared and downloaded is drawn by
`lib/render/card-image.tsx` through Satori. The **Preview parity** job draws
the same cards in both and compares them — what a reviewer used to do by hand
with a throwaway page.

```bash
npx playwright install chromium webkit # once (WebKit: the outline guard)
npm run test:parity                    # frames → bake → Chromium → compare (≈ 1½ min)
PARITY_OUTLINE_WEBKIT=0 npm run test:parity        # the same, WebKit left out
npm run test:parity -- --outline-only  # the on-art outline's guard alone, Chromium + WebKit (≈ 30 s)
npm run test:parity -- --only m15pw,saga --save   # a few cases; pictures in tmp/parity/out/
npm run test:parity -- --update        # re-record THIS platform's offsets — only the cases that moved
```

No database, no account, no `.env`: the suite starts its **own** `next dev`
on port 3187 with `PARITY_HARNESS=1` and never reuses a running server, and
the page's storage and frame requests are answered from local files. Next
allows one dev server per checkout: stop a `npm run dev` running in the SAME
checkout first (one in another worktree is fine).

- `tests/parity/cases.ts` — the matrix: rows of `tests/visual/matrix.ts`
  taken **by id** (the two harnesses cannot drift), one per template family
  and per feature that has drifted before (every symbol kind in cost and
  rules, a walker, a saga, split / aftermath / adventure / flip / battle,
  both faces of a transform and a modal card, tokens, an emblem, the 1993 /
  1997 / 2003 frames, borderless, crown + stamp + pair, the Vehicle frame's
  brown plate and its pair + crown, the Universes Beyond frame's triangle
  stamp and plate, the collector line,
  centred rules, art off its default position incl. focal 0 with zoom, foil
  and etched, an EXIF orientation-6 photo as stored and as uploaded, 3.24's
  Plains and textless cases). A new rendering feature of BOTH renderers gets
  a case here in the PR that adds it (≈ 3 s of CI each).
- `tests/parity/bake.parity.ts` (vitest) bakes each case at 750 px and HD
  with the stored bake's contract; `tests/parity/preview.parity.spec.ts`
  (Playwright, Chromium) mounts the **same data** in the real `CardPreview`
  on `/dev/parity` and screenshots it at the same pixel size (750 CSS px at
  1× and at 2×). The preview is given the PNG masters the bake read (it asks
  for the `.webp` siblings), so the comparison is of the renderers, not of
  the WebP encode.
- `/dev/parity` (`app/dev/parity/page.parity.tsx`) exists **only** on that
  server: `.parity.tsx` is a page extension only when `next.config.ts`'s
  `parityHarnessEnabled()` says so (development + the flag). A production
  build never compiles it (`tests/unit/devops/parity-harness-route.test.ts`).
- `tests/parity/compare.ts` — per **region** (the profile's own slots: title,
  cost, art, type, set symbol, rules, stat plate, footer, strip, an unturned
  second face…): `shift` (has the ink moved, by how many px), `mad` (mean
  absolute difference) and `hot` (share of the region that is another
  picture); and per 25 px **tile** of the whole card, so one inline pip out
  of place, a crown or a stamp is seen too.

Two rasterisers never agree to the pixel, so "the same" is three layers
(`tests/parity/thresholds.ts`):

1. `LIMITS` — what any region may measure (an offset of one CSS pixel or so,
   and the difference anti-aliasing leaves).
2. `KNOWN_DIFFERENCES` — the measurements over a limit **today**: each a
   real, described difference between the renderers with its numbers and
   bounds. They are findings. Fixing one means striking it (an entry nothing
   needs fails the run). `WITHIN_LIMIT_DIFFERENCES` beside them describes
   the systematic offsets that are inside the limits (zoomed art, TODO
   3.37): the unit run fails once a named case no longer records one.
3. `tests/parity/baseline/<platform>/<case>.json` — every region's offset
   as recorded per platform, one file per case (`tests/parity/README.md`
   has the format, why it is files, and the re-record sequence) (Chromium draws text differently on linux and macOS; `linux` is
   CI's and the one that gates a PR). Today's offset must be within ±1 px of
   it, either way — a preview nudged 2 px *towards* the bake fails like one
   nudged away — and no region or tile may differ much more than recorded.

When the job is red:

| What it says | What to do |
| --- | --- |
| a region "sits at x,y — it was x,y", or tiles "differ more than recorded" | One renderer moved without the other. Look at `tmp/parity/out/<case>@<size>.{preview,bake,diff}.png` (CI: the `parity-differences` artifact) and fix the renderer that is wrong. |
| the same, and BOTH renderers were changed on purpose (the numbers moved a little with them) | Re-record — `tests/parity/README.md` "Re-recording": `npm run test:parity -- --update` for your platform, push, then paste the script the red **Preview parity** run prints for linux, push again. Only the cases that moved change. Say in the PR what moved. |
| "over the limit and no known difference names it" | A new real difference. Fix it — or, if it stays, describe it in `KNOWN_DIFFERENCES` with its measured numbers and bounds. Never raise a `LIMIT` to make a case pass. |
| "known difference … is no longer measured anywhere" | It was fixed: strike the entry. |
| a new case is "not in tests/parity/baseline/ for this platform" | Record it (the same sequence: one new file per platform). Until `linux/` has it, **Preview parity** and the unit test `parity-matrix.test.ts` are both red. |
| "The parity baseline cannot be read" | A case file is not the text an update writes: a hand edit, a line doubled by a merge, a file under another case's name, a conflict's leftovers, or #514's `baseline.json` come back from an older branch. Take either side's file whole (or delete it) and re-record. |

An update refuses to record a value over a limit that no known difference
names, so the baseline cannot quietly absorb a regression; it never touches
a limit, and it leaves every case that is still inside its recorded
tolerance byte for byte (`--update --all` re-records them all, and says so). No retries: a
case that passes only sometimes is a finding.

## Full e2e coverage (local Supabase stack)

E2E tests create and wipe data, so they **only** run against the local Docker
stack — never the shared `dev` branch (other previews and your own local
session are using it) and never production. `scripts/seed-e2e.mjs` refuses any
non-local URL.

The stack comes up already seeded (`supabase/seed.sql` +
`supabase/seeds/10_dev_data.sql`): five `dev_*` accounts, 26 cards, decks,
challenges. Specs may read that content, but must not depend on its exact
counts — assert on what the spec itself created. The e2e user is separate
(`e2e_forger`, an admin) and is wiped on every `seed-e2e` run; a second,
plain FREE account (`e2e_free`, the main email with a `+free` tag, same
password — override with `SUPABASE_E2E_FREE_USER_EMAIL`) exists for the
billing specs, because an admin is fully unlocked and never sees what a
customer sees on `/pricing`. `signIn(page, { as: "free" })` picks it.

The auth / create / custom-pips / Scryfall / decks / challenges /
frame-editor / pricing specs need a database they can freely write to. That's the local stack — never production:

```bash
# one-time
supabase start                  # boots the stack + applies supabase/migrations/*
                                # (needs a container runtime, e.g. `brew install
                                # colima docker && colima start --memory 4`)
cp .env.e2e.example .env.e2e    # then paste the publishable + secret keys
                                # printed by `supabase status` into it
node scripts/seed-e2e.mjs       # creates the e2e user (idempotent); also re-opens the
                                # "Arcane Frontiers" challenge the challenge specs use

# every run
npx playwright test             # the full suite (every spec)
```

When `.env.e2e` exists, `playwright.config.ts` boots its **own** dev
server on **port 3100** with those values (explicit env beats
`.env.local` inside the spawned server), so your normal `:3000` dev
server and the real project are untouched. One caveat: Next 16 allows a
single `next dev` per project directory — stop your `:3000` server
before running the suite.

Without `.env.e2e`, behavior is unchanged: port 3000, marketing + a11y
smoke only, cred-gated specs skip with a documented reason.

The password-reset flow reads the emailed link from the local stack's
**Mailpit** inbox (`E2E_MAILPIT_URL`, default `http://127.0.0.1:54324`) and
skips when it isn't reachable. After a `supabase db reset`, run
`node scripts/seed-e2e.mjs` again — the reset wipes the e2e user.

## Conventions

- One file per logical area under `tests/unit/<area>/` (e.g.
  `cards/validation.test.ts`, `scryfall/import-mapper.test.ts`).
- Use `describe` blocks for the function under test; individual `it`
  cases assert one behavior each.
- Don't spin up a database in unit tests. Pure `lib/` helpers are tested
  directly; DB-touching billing logic (webhook handlers, refill, reconcile)
  is tested against a minimal recording stub of the admin client (see
  `tests/unit/billing/`). E2E tests run against the real (local) stack.
- Sign in through `tests/e2e/helpers/sign-in.ts` — never paste the login
  form's selectors into a spec.
- E2E specs that depend on env vars should `test.skip` (with a
  documented reason) when the vars are absent, so a contributor without
  the setup sees a clear skip rather than a confusing failure.
- Prefer step-rail navigation over walking "Next" in editor specs: the
  sticky bar swaps Next → Save in place on the last transition, and a
  click racing that swap can submit early.
