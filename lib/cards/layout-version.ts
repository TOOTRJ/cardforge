import { hasZeroedKernPair } from "@/lib/cards/display-kerning";
import { hasFlavorMarkup } from "@/lib/cards/flavor-markup";
import { hasTextMarkup } from "@/lib/cards/text-markup";
import { hasCustomSymbol } from "@/lib/symbols/symbol-token";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { buildTypeLine, displayLine, normalizeFrameTemplate } from "@/lib/cards/card-display";
import { statLayoutChanged } from "@/lib/cards/stat-fit";
import { ROOM_DARK_KEYLINE_RARITIES, getFrameProfile, type TextSlot } from "@/lib/cards/template-layout";
import { fitTitleBand } from "@/lib/cards/title-band";
import { basicLandManaKey } from "@/lib/cards/watermark";
import { isColorIdentity, type CardType } from "@/types/card";

// ---------------------------------------------------------------------------
// CARD_LAYOUT_VERSION — stamped onto `cards.layout_version` every time a card
// render is baked (lib/cards/bake-render.ts, app/api/admin/rebake).
//
// BUMP THIS whenever a change alters baked output for existing cards:
//   * frame profile geometry/ink edits (lib/cards/template-layout.ts)
//   * renderer changes (lib/render/card-image.tsx) or shared text logic
//     (rules-text tokenizer, fit sizing, fonts)
//   * frame PNG asset replacements
//
// What happens to existing cards after a bump depends on its rollout policy
// (VERSION_ROLLOUT below — "sweep" for corrections, "opt-in" for taste):
//   * SWEEP bumps (and frame-geometry changes) are platform work. Owners
//     never see a badge or a notification for them (TODO 0.20, owner
//     decision 2026-09-25); the automatic re-bake (/api/cron/auto-rebake,
//     every 5 minutes on production — lib/cards/auto-rebake.ts) re-bakes
//     the affected cards after the deploy, and downloads keep serving the
//     stored bake until then only when no correction is pending
//     (lib/render/stored-render.ts).
//   * OPT-IN bumps: the OWNER sees a "newer look available" badge on each affected card
//     (dashboard tile + edit page), can compare the stored image with the
//     live preview, and re-bakes it — one card at a time in the dashboard
//     walkthrough or all of them, each behind a "this is permanent"
//     confirmation (lib/cards/render-actions.ts,
//     components/cards/render-update.tsx).
//   * The daily cron /api/cron/notify-render-updates tells each affected
//     owner ONCE per opt-in version (a `render_update` notification whose
//     link opens the walkthrough; keyed on latestOptInVersion). Trigger it
//     by hand right after a deploy that adds an opt-in bump:
//     curl -H "Authorization: Bearer $CRON_SECRET" .../api/cron/notify-render-updates
//   * Meanwhile the owner's older look is the card's look everywhere: the
//     gallery tile, the share image and a free (watermarked) download all
//     serve the stored bake (lib/render/stored-render.ts, TODO 0.21). Only a
//     paid clean download renders live, and the download modal says so.
//   * Sweep bumps are for corrections every card should get without asking
//     (text clipping, the 2026-09 land fix) — the automatic re-bake picks
//     them up on its own; `node scripts/rebake-renders.mjs` still drives the
//     same batch by hand (and the version / legacy-art scopes). Reserve
//     owner-driven updates for changes a user might reasonably prefer to
//     keep.
//
// If a bump only touches SOME frame templates, list them in
// TEMPLATE_SCOPED_VERSIONS below: cards on other templates are not marked
// stale by it (and the sweep / "update all" fast-forward their stamp
// without a render, because their stored PNG is already what the renderer
// would produce). A bump missing from the map touches every card. A card
// with no (or a retired) template is judged as the default template it is
// drawn on (normalizeFrameTemplate) — so changing DEFAULT_FRAME_TEMPLATE is
// itself an unscoped bump. If a bump only touches cards with some property
// (a rarity, a finish), add a VERSION_SCOPES predicate instead of — or as
// well as — a template list: the two compose (AND).
//
// DB-driven geometry (frame_profile_overrides, edited in /admin/frame-
// compare) does NOT bump this constant — the save action marks affected
// cards with `layout_version = null` ("a platform re-bake is owed"), and
// the compare page re-bakes them straight away through the "marked" scope
// of lib/cards/rebake-batch.ts. A null stamp is never an owner badge.
//
// History:
//   (null) — renders baked before versioning existed (pre 2026-06-09)
//   2      — creation-audit pass: Beleren/MPlantin-Italic, fit-based text
//            sizing, pip-size contract, M15-family geometry verification
//   3      — PipGlyph rebrand: footer brand line, compass-star default set
//            mark, watermark → pipglyph.com (2026-06-11)
//   4      — M15 type-line nudged down ~2px to true-center on the type bar
//   5      — M15 P/T value lifted ~2px (valueDyEm) to true-center on the plate
//   6      — M15 P/T value nudged ~2px right (valueDxEm) to true-center on the
//            plate horizontally
//   7      — M15 P/T value: a bit more right (valueDxEm 0.09 → 0.18)
//   8      — M15 title nudged down ~1px to true-center on the name bar
//   9      — M15 type line back up a hair (56.5 → 56.35); 56.5 read too low
// (Modern-2003 type nudge — no version bump: zero existing public cards use
//  that frame, so no stored render changed.)
//   10     — M15 measured against a real DOM scan via the frame-compare tool:
//            title/type left 8.5 → 7.9, row width 83 → 86.1 (pips end ~94%),
//            pip disc 0.04 → 0.0485, type size 0.034 → 0.0435 with new
//            single-line fit (fitSingleLineSizePct), type top 56.35 → 56.5
//   11     — M15 seven-color scan sweep: title/type left back to 8.5 (the
//            7.9 in v10 was a scan-window artifact; 7-card average is 8.55),
//            rules block vertically centered at 77.6% (matches all seven
//            prints), P/T plate reshaped to the real slim lozenge
//            (89.3–95.1%H, digits at 86%W/91.9%H, cap 3.75%W), footer moved
//            down+left onto the real artist line (96.2%H / 6.5%W)
//   12     — M15 title/type right edge 94 → 92.2%W: pips and set symbol were
//            ~1.8% too far right — the ~94% dark cluster is the bar's right
//            bevel shading, not the pip edge (confirmed on 4 scans)
//   13     — Frame PNG rebuilds from the correct Full-Magic-Pack sources:
//            m15land + saga from the dot-free sets ("375 m15 simple" lands /
//            "375 m15 saga") and m15pw from mainframe-planeswalker — the
//            "cut" module twins bake an MSE produced-mana indicator disc
//            into the title bar's top-left that real cards don't have.
//            Geometry unchanged (same frames minus the disc).
//   14     — m15pw starting-loyalty shield plate (the real MSE loyalty.png —
//            the drawn polygon was invisible on the black border); aftermath
//            bottom-half art window cut to alpha + secondFace.artSlot (user
//            art was silently dropped; the window was painted white).
//   15     — stat plates/shields lifted above the text layers (z22 — printed
//            cards draw them OVER the text box edge; the cream box was
//            covering the pw shield); loyalty ROW badges are the real MSE
//            shield assets (loyaltyup/down/naught.png) instead of drawn
//            polygons; saga gains the standard M15 footer (artist line was
//            missing entirely).
//   16     — Astral Rose rebrand reaches the card face: default set mark and
//            the free-tier watermark swap the old compass-star for the rose
//            star silhouette (geometry now imported from lib/brand/geometry
//            so preview and bake can't drift).
//   17     — default set mark bolded into a two-tone emblem: wider star in
//            the rarity ink over a contrast keyline + keyline gem (the thin
//            single-ink star was illegible on colored/dark frame bars).
//   18     — set mark gains the logo's ring (a minted-seal emblem, same
//            visual language as the Medallion treatment) — star r9.5 inside
//            ring r13.4, both keylined; geometry moved to SET_MARK_* in
//            lib/brand/geometry.
//   19     — the hardcoded "PipGlyph" footer text is gone (it doubled up
//            with the free-tier pipglyph.com overlay). The footer-right slot
//            now prints the OWNER's custom watermark text (paid perk,
//            profiles.export_watermark_text) or nothing.
//   20     — display is ALWAYS watermarked (owner decision 2026-09-15): the
//            stored bake, the OG share image and every live preview carry
//            the pipglyph.com mark whatever the owner's plan, and print no
//            custom footer text. The only clean output is a paid viewer's
//            download, which is also where the owner's custom footer text
//            now prints. Every previously-clean bake (paid owners) is stale
//            and must be swept, not offered as an optional update — run
//            scripts/rebake-renders.mjs right after the deploy.
//   21     — no renderer change. The v20 sweep was run from a local dev
//            server whose env had NEXT_PUBLIC_BILLING_ENABLED unset, so
//            isBillingEnabled() was false and every card baked CLEAN and was
//            stamped 20. Bumping invalidates those bakes so the sweep can be
//            re-run with the flag set. Lesson: the sweep server's env must
//            match production's billing flag (see scripts/rebake-renders.mjs).
//   22     — rules-text typography standard (lib/cards/typography.ts): every
//            frame's rules box starts at the printed size (9 pt MPlantin on a
//            full box, 8 / 7.5 pt on tokens, planeswalker rows, sagas, split /
//            flip / adventure halves, battles) and shrinks in half-point
//            steps; tighter print leading (≈1.15 em), half-line ability
//            gaps, inline pips at 0.86 em with a hairline between adjacent
//            pips, flavor text spaced in em with the M15 hairline only on
//            M15-family frames (retro / modern / classic use a gap); retro
//            and modern text blocks vertically centred like print.
//   23     — default set mark: every rarity draws the PipGlyph seal with the
//            same dark keyline outline (lib/brand/constants.ts
//            RARITY_SET_MARK); commons used a light keyline over black ink
//            and read as a different, thinner symbol beside an uncommon's.
//            Only COMMON cards on the default mark changed (VERSION_SCOPES);
//            every other bake is stamped current without a re-render.
//   24     — the M15 family re-sourced from Card Conjurer (frames plan 4.4,
//            owner-approved side-by-side before release): 2010×2814 masters
//            for m15 / m15artifact / m15land / m15snow / m15snowland /
//            m15devoid, CC's planeswalker and bordered-token masters; coloured
//            artifacts with CC's recipe (artifact frame, colour interior —
//            4.16); colourless M15, devoid and the colourless token see-through
//            with the art under the frame (4.17); the P/T plate at CC's own
//            box (4.18) — which also moves P/T on every template that uses the
//            M15 plate; CC's painted planeswalker shield (no plate). Template-
//            scoped, "sweep": a platform correction, never an owner badge.
//   25     — frame-review follow-ups (owner review of every production card,
//            2026-09-25): Alpha P/T moved off the text box's bevel into the
//            printed strip, artist line on the same line (agclassic, and
//            alphaland which clones it); the pipglyph.com brand mark moved
//            into the black border on every frame whose coloured edge it
//            straddled or touched (agclassic, alphaland, alphatoken, retro,
//            retroland, modern, modernland, extendedart, battle, split —
//            landscape marks now sized off the short side); Dragon Wing
//            (tarkirdragon) re-measured: black title ink, sizes, pips, art
//            window, MSE P/T plate. List derived from HD render diffs of a
//            probe card on all 37 templates. Template-scoped, "sweep".
//   26     — the etched finish: the bake wrapped its overlay in a Fragment,
//            which Satori lays out as a zero-width item, so the 3 % inset
//            border collapsed into an 18 px gold strip down the card's left
//            edge and the cross-hatch never painted. Both renderers now draw
//            one shared frame-masked texture (lib/cards/etched-finish.tsx).
//            Card-scoped to finish "etched" on any template (VERSION_SCOPES),
//            "sweep".
//   27     — owner decisions from the follow-up review (2026-09-25): the
//            Alpha frame re-cut to the printed proportions from its MSE
//            source, its lines redrawn the print's way (round 2: one thin
//            dark line on the non-land frame, the land print's coloured
//            lines on alphaland), with light embossed P/T + artist
//            lettering on non-white frames and (round 4) a smaller name +
//            pips, name and type line on one left margin (agclassic,
//            alphaland); two-colour Dragon Wing cards split their wings
//            (tarkirdragon); Ghostfire rebuilt with MSE's translucent boxes
//            + P/T ribbon, white ink (tarkirghostfire); round 4: planeswalker
//            mana cost 6 px and name 8 px lower at HD, placed in Card
//            Conjurer's taller title bar the way printed planeswalkers are
//            (m15pw, every finish).
//            List derived from HD render diffs on all 37 templates.
//            Template-scoped, "sweep".
//   28     — the foil finish: its bake overlay used `inset: 0` + blend modes,
//            which Satori ignores, so foil never reached a saved image. Both
//            renderers now draw one shared luminance-masked holographic sheen
//            (lib/cards/foil-finish.tsx), planeswalker ability stripes
//            included (owner decision, round-2 review). Card-scoped to finish
//            "foil" on any template (VERSION_SCOPES), "sweep".
//   29     — the round-5 leftovers of the owner's frame review (2026-09-25),
//            ONE platform correction. Card-scoped (VERSION_SCOPES[29] is the
//            OR of every track's scope below — no template list, since the
//            two compose with AND), "sweep". Each track was proven on real
//            HD bakes against v28 (0 changed renders outside its scope):
//            * display-font word spacing (4.31): Satori placed each word
//              after a space at the unkerned advances but drew it kerned, so
//              every gap grew by the kerning before it ("Jester's Mask").
//              Names, type lines and the "ART:" footer are one no-break run
//              in both renderers (displayLine), without Beleren's
//              space-pair kerns; token names and type lines centre on their
//              kerned width. EVERY card on the 25 templates whose footer is
//              set in the display face (V29_DISPLAY_FOOTER_TEMPLATES);
//              elsewhere a name or type line with a space in it, and a flip
//              / split back face's. 724 of 726 public production cards.
//            * planeswalker rows (3.13, 3.3): ability rows sized by their
//              text in one shared layout, one badge height, the last ability
//              wrapping short of the loyalty shield when its text would reach
//              it at the full width (4.19, that part); a long
//              name beside a detached cost shrinks to fit before the pips
//              (3.10 for these frames). m15pw (every card) and modern (long
//              names) — both inside the display-footer templates.
//            * Alpha print fidelity (4.31): embossed silver name + type line
//              on the black frame; a colourless ARTIFACT paints MSE's brown
//              artifact card (a.png) in the print's artifact grey. agclassic
//              key b, or key c and an artifact — inside the display-footer
//              templates.
//            * stat values (3.18): P/T, loyalty and defense shrink to keep
//              their ink on the plate and print on one centred line;
//              Draconic's P/T on MSE's plate. statLayoutChanged()
//              (lib/cards/stat-fit.ts), any template; 0 public cards.
//            * foil through translucent rules backdrops (4.31): foil cards
//              on m15pw, m15token, m15tokenartifact, alphatoken, bloomanime
//              and expeditionland (only bloomanime is outside the
//              display-footer templates); 0 public cards change.
//            * aftermath (0.22): the second half turns clockwise, its
//              sideways art fills its window in the bake, both halves print
//              at M15's sizes and the bottom name bar shrinks as one so a
//              long cost stays on it. Template aftermath, every card; 0 in
//              production.
//   30     — the full-art basic land frame re-sourced (frames plan 4.39):
//            `fullartland`'s masters are Card Conjurer's 'Fullart Basics
//            (2022)' frames without their Border mask (borderless, light
//            bars — owner decisions 4.35(a) and 2026-09-26), in the frames
//            bucket, replacing the 744 px MSE composite upscaled 2× that
//            lived in public/frames/fullartland. The bars move by < 1 % H
//            and the mana-symbol disc is painted. Its profile opts into
//            3.23 / 3.24's pieces in the same bump: a basic's symbol in
//            that disc (Card Conjurer's s?.png, no big watermark across the
//            art), the set symbol right-anchored on the type bar (92.13 %W,
//            centred 87.39 %H) at the print's size, Card Conjurer's title
//            and type-line boxes and sizes (measured on 17 prints), the
//            brand mark on its dark pill and the artist line in
//            ON_ART_OUTLINE (both on the art; the bake draws that outline
//            as offset copies — librsvg keeps only the last layer of a
//            multi-layer text-shadow). The masters erase the Card
//            Conjurer ring by subtracting its coverage, so no hairline of
//            its inner edge lies over the art (owner evidence 2026-09-26,
//            same bump). The new
//            templates of 4.32 / 4.39 (m15borderless,
//            m15borderlessartifact, m15fullartland) have no card baked
//            before v30, so they need no scope (the borderless pair's
//            white set-symbol keyline, setSymbolKeyline, is part of
//            them). Template-scoped to
//            fullartland, "sweep": 0 public production cards (anonymous
//            read, 2026-09-26); private rows need the owner's admin count
//            before the sweep.
//   31     — ONE corner radius (TODO 3.26, owner-approved 2026-09-27): 4.3 %
//            of the card's SHORT side (lib/cards/card-corner.ts — 64.5 px at
//            HD in portrait AND landscape, Scryfall's cut), the one constant
//            the CSS clip, the OG composite and the importer read too.
//            * the corner mask: every bake is cut to a transparent rounded
//              corner after rasterising (applyCardCornerMask, the importer's
//              1 px anti-aliased formula, alpha only), so the stored PNG, its
//              WebP thumb and every unclipped use of the URL show the card's
//              true shape. Print (card PDF, Letter/A4 sheets, the Pro deck
//              PDF + ZIP) and the download modal's "Square" PNG are square:
//              the round render squared again, the area outside the arc in
//              the card's border colour (lib/frames/square-corners.ts) — the
//              border black #000 (owner decision), the root's #101015 on a
//              ring whose see-through band IS that colour, or the art /
//              design where it runs into the corner — instead of the old
//              #101015 notch everywhere. A free Square PNG is the stored
//              round bake squared with the same fills.
//            * the Card Conjurer masters re-cut 39 → 64.5 px (frames bucket).
//            * Phase B: the MSE git masters' light paper outside the painted
//              corner, its grey fringe and the fringe's dark tail repainted
//              in the border as it runs beside them (the edge band's depth
//              profile), then cut at the constant — an allow-list (retro,
//              retroland, modern, modernland, saga, aftermath, extendedart,
//              fullart, m15textless, m15textlessland, flip, alphatoken;
//              expeditionland w/u/r/c/m), never a showcase family
//              (Bloomburrow, LOTR, Tarkir, Avatar, battle). Its changes stay
//              inside 96 × 96 px corner boxes: on retro/retroland/modern the
//              paper's anti-aliased edge runs along the card edge to ~77 px
//              from the corner (≤ 9 px from the edge), past the bake's
//              ceil(r)+3 = 68 px box.
//            Every template's bake changes (no template or card scope),
//            "sweep". VERIFICATION-NEUTRAL (VERIFICATION_NEUTRAL_VERSIONS,
//            owner decision): corner pixels move no slot, so a frame_reviews
//            tick from v29 / v30 stays fresh.
//   32     — ONE M15-era title / type size (TODO 4.20, owner-approved
//            2026-09-28): the M15 family (lib/cards/m15-family.ts) prints its
//            names and type lines at Card Conjurer's sizes, which match the
//            prints — lib/cards/typography.ts TITLE_SIZE_PCT 0.0533 W (75 →
//            80 px at HD on M15) and TYPE_SIZE_PCT 0.0453 W (65 → 68 px);
//            the adventure panel at ADVENTURE_PANEL_PCT with its pips at
//            ADVENTURE_PANEL_COST_PCT.
//            * each grown front-face slot keeps its baseline through
//              TextSlot.dy (the TEXT only — the rect, the pips and the set
//              symbol stay where v24–v31 verified them; second faces and
//              the adventure panel stay centred in their bars); the type
//              line's print correction (4.2 px up at HD) only on the Card
//              Conjurer profiles on M15's type bar, never on the M15 base
//              the MSE-framed spreads inherit nor on the tokens' pill; the
//              planeswalker's type line takes M15's slot and its name
//              stays centred on its plate (the v27 relation); the token's
//              type band is centred on Card Conjurer's pill (82.6 → 82.14
//              %H) with its text's dy keeping its baseline, so the bigger
//              set symbol sits in the pill, not on its bevel.
//            * planeswalker, saga and flip cost discs at COST_DISC_PCT
//              (M15's 0.0485), the detached-cost name room re-tuned against
//              print: the walker's cost box ends where the printed pips do
//              (92.2 %W, where M15's inline pips end; it stopped 15 px
//              short), and the name is measured by the box the bake lays it
//              out in, up to one band gap before the first disc
//              (DETACHED_COST_GAP_PCT = BAND_GAP_PCT, the inline cost's gap;
//              lib/cards/title-band.ts) — "Chandra, Torch of Defiance" at
//              78 px like KLD #110, the shorter printed walkers at 80.
//            * names and type lines fitted to the room their band really
//              leaves (TextSlot.fit "measured": fitTitleBand,
//              fitTypeLineBand) instead of the character estimate and an
//              ellipsis — a type line up to TYPE_SYMBOL_GAP_PCT (the
//              prints' 20 px) before the set symbol's INK as drawn, a
//              planeswalker's symbolRect included, the inline symbol pulled
//              over the band gap to give it that room — down to 5 pt of the
//              card's own orientation, and past it ONE "…" both renderers
//              draw; the bake sets a shrunk line at measuredLinePx (the whole
//              px below its fit, never below the floor's) and a shrunk
//              front-face line keeps its band's baseline (slotTextDy). The
//              adventure panel's name and type line too, and flip's
//              upside-down face (fitLines, as aftermath's). The full-art
//              basics keep the old fit path.
//            * the bake paints the rules backdrop under the title and type
//              bands (the preview's z-order): on Expedition, whose rules box
//              overlaps the type bar, it dimmed the bake's type line and
//              set symbol only.
//            * the set symbol in SET_SYMBOL_BOX_PCT (0.0574 W): the default
//              mark and an uploaded icon 72 → 86 px on M15 (the planeswalker
//              and saga in CC's 0.0533 W box, 80 px); a Keyrune glyph fitted
//              to the box by its own ink (font = the smallest of box ×
//              KEYRUNE_EM_PER_BOX, box ÷ the glyph's ink height in em and
//              0.12 W ÷ its ink width; lib/cards/set-symbol-size.ts, the
//              ink boxes in lib/cards/keyrune-metrics.ts) — on a profile with
//              the code-owned setSymbolFit "ink" (the family) only, so an
//              override's symbolSizePct never switches another frame.
//            Rules text is unchanged (its recalibration is its own item).
//            Split and battle are NOT in it (their slots sit off the MSE
//            masters' bars — TODO 4.21) and bake byte-identical, as does
//            every template outside the family. Template-scoped to the
//            FROZEN V32_M15_FAMILY_TEMPLATES, every card on them (every name
//            grows: no card predicate narrows it), "sweep".
//            VERIFICATION-NEUTRAL (owner decision 2026-09-28): the round-8
//            print sign-off stands in for re-ticking the family's combos.
//   33     — rules text laid out by its real lines at the prints' spacing
//            (TODO 3.29, owner-approved 2026-09-28). ONE pure layout,
//            lib/cards/rules-layout.ts, decides the size, every line break
//            (rules AND flavor) and every vertical position, and both
//            renderers draw its lines:
//            * the fit measures MPlantin's real advances (≈ 0.43 em a
//              letter, not the old 0.5 em average; each face's own glyph
//              through Latin Extended-A — «», ß, Œ, the italic ě… — a
//              character a face lacks budgeted a full em) with no safety
//              factor, breaking each line where it fits BOTH bakes — the
//              750 px and the HD, each with its own whole-px gaps and pips
//              (the HD geometry is the preview's, every preview word in the
//              ceiled box Satori gives it) — so the editor, the OG image and
//              the stored PNG draw the same lines, the words in the same
//              places (each bake rounds its own px: the 750 bake's pitch is
//              0.962–0.974 em, 1.0 from 42 to 50 px, against HD's 0.974–
//              0.986, its lines up to 6 HD px and a later word up to 20 HD
//              px from HD's halved);
//            * the prints' spacing: 0.98 em line pitch for rules, flavor and
//              attribution alike (was 1.06 + 0.09 = 1.15 em), a FIXED 24 HD px
//              between abilities (was 0.45 em + the bake's 0.09 em), 30 px
//              either side of the flavor hairline (42 px with none; was
//              0.55 em each side);
//            * an even HD-px ladder (lib/cards/typography.ts RULES_SIZE_PX):
//              ceilings 76 (the prints' 9 pt at 63 mm — was 75), 68 (8 pt —
//              was 66.67), 64 (7.5 pt — was 62.5; and every planeswalker's
//              text, whose prints set at most that — was 8 pt, 66.67 — while
//              any other card on the planeswalker frame keeps 68), steps of
//              2 px to the 42 px floor; tokens take the 76 px standard (the
//              prints set 9 pt);
//            * keep-outs: a size where a line's ink would run into a drawn
//              stat badge (the P/T plate's measured ink, lib/cards/
//              plate-ink.ts; a plain-box walker's loyalty shield — its old
//              0.78 / 0.88 fit rect is gone; the battle's defense disc)
//              steps down — judged glyph by glyph (a word with no
//              descender just above the plate is clear of it); a first
//              line's accented capital, and a line's first or last glyph
//              drawn past its advance (an italic f, j or p, a roman f, a
//              pip's shadow), get the headroom their ink needs, so the box's
//              clip never cuts a letter; a text that doesn't fit even at the
//              floor is set from the box's top, so the clip takes its tail,
//              never its first line (a centred box cut both ends);
//            * M15 and its skins print to the prints' margins (4 / 0 HD px,
//              was 9 / 18); every other box keeps 9 / 18 HD px on both
//              orientations (a landscape box's was 40 % more), the adventure
//              page 9 / 15, a second face 18 / 12; split's halves, whose
//              boxes hold the frame's textbox border, 24 / 16 HD px inside
//              that border (the MSE split style's margins — the first cut
//              set an italic "f" on the gold);
//            * the bake's flavor hairline is a 1 px box, not a border: Satori
//              clips a border with a clip path of its own, so on text
//              clipped at the floor the bar escaped the box and drew a line
//              across the frame below it (same pixels everywhere else);
//            * the tokenizer glues only what touches: "{B} equal" and
//              "(remix) deals" were drawn "ⓑequal", "(remix)deals" (54 of the
//              731 public cards measured), and "{T}:" inside a reminder now
//              stays whole (16 more); a lone em dash after a word ("choose
//              one —", "Landfall —") never starts a line — it breaks with
//              its word, as the vow-63 print sets "choose up to" / "one —"
//              (no current card had one);
//            * ability words refreshed from Scryfall's catalog (TODO 1.13,
//              the committed fixture of 2026-09-28: 48 → 69 words — Eerie,
//              Void, Survival… — "Descend 4" and a curly apostrophe read);
//            * planeswalker ability rows sized by each ability's real lines
//              (0.98 em, the 24 px gap, 10 HD px of row padding — whole px at
//              both bakes, no safety) on the ladder from 64 px: no row ever
//              overlaps the next (the old estimate's rows did, and clipped
//              long walkers at 5 pt); the row anatomy — badge, rail, padding
//              — keeps ONE size (46 px's ems: the text starts at x 275, the
//              walker prints' 274–276) whatever the text's; the last row
//              still wraps short of the loyalty shield only when its lines,
//              where their row puts them, would reach it (the 7 public
//              walkers: 5 → 5.5–6.7 pt, Jace 7.5 → 7.6 pt at 63 mm);
//            * saga chapter and intro text through the same line drawing at
//              TODAY'S size, rows and badges (real pips, reminder italics,
//              U+2212) — its geometry is TODO 4.21's; an intro too tall for
//              the rail (a saga typed with no chapter markers) is clipped
//              at the rail's foot instead of running over the type line.
//            Public cards (731 cached, real bakes): the main box's median
//            58 → 72 HD px; 569 of 706 grow ≥ 0.5 pt, 463 ≥ 1 pt; 336 print
//            at 76; none shrinks at either bake; 21 still clip at the floor
//            (15 token lands in the 12 %-high token box, 6 long M15 cards).
//            Every template draws rules text (no template scope). Card-scoped
//            (VERSION_SCOPES[33], v33PrintsText): a card whose bake prints
//            rules, flavor, loyalty or chapter text — rules_text /
//            flavor_text, face_content's loyalty abilities, saga chapters or
//            intro, a back face's text — never a card on a frame that prints
//            no text box (FrameProfile.textless; none at v33 — the "M15
//            Textless" frames print their text on the art) nor a basic
//            land's (it prints none). "sweep" (owner decision
//            2026-09-28). VERIFICATION-NEUTRAL (owner decision 2026-09-28): no
//            slot, bar or rect moves, but text inside the rules boxes does
//            (M15's box padding, walker row edges and badges, split's
//            halves padded past their border and the right one honouring
//            vAlign), so the alignment scores stored with frame_reviews
//            ticks would change on a re-score; the round-9
//            print sign-off stands in for re-ticking.
//   34     — the token release (owner decisions 2026-09-29), ONE bump for
//            two tracks:
//            * today's token frame against the 2014–19 arch prints (TODO 4.49
//              (a) + (d); lib/cards/template-layout.ts M15TOKEN): the P/T on
//              M15's plate — CC's plate box 75.73 / 88.48 / 18.8 × 7.33 moved
//              0.13 %H down onto the prints (88.61; TOKEN_PLATE_PRINT_DY_PCT),
//              the 4.18 value box, 0.05 W dark ink (was white ink on the
//              frame's edge at 0.0427 W) — m15/pt/{color} on m15token,
//              m15artifact/pt/{color} on m15tokenartifact (CC's silver plate
//              for `c`, the colour's own otherwise, as TC18 #7 prints); the
//              type line left-aligned from 8.54 %W to the symbol, its
//              baseline 1796 → 1800 HD px (TOKEN_TYPE_PRINT_DY; 15 prints
//              1797–1803, mean 1800.4); the set symbol in its own
//              symbolRect, right edge 92.13 %W. The 14 masters RE-CUT
//              (owner decision 2026-09-29, scripts/lib/cc-frames.mjs
//              TOKEN_TEXTLESS_RECUT; TOKEN_RECUT_PX): CC's window edge, type
//              pill and the pill's shadow 8 px lower, as the prints draw
//              them (CC's sat 8.2 px above the 15 pins; −0.9 … +1.6 after,
//              by edge), over the top of the texture below — the title bar,
//              texture, border and corners unmoved; the art slot 8 px
//              taller (69.0 → 69.38 %H, the art's cover fit +0.55 %), the
//              type band on the moved pill (the baseline stays at 1800),
//              the symbol box centred on the moved pill again, 84.77 %H
//              (CC's 84.39 + 8 px; tall glyphs sat on CC's bottom bevel).
//              Against the 15 textless pins (HD px, ours − print mean): P/T
//              digits' centre +0.6 x / −1.3 y, plate +0.7 (median −0.5; was
//              −2.7), symbol centre −0.1 (was −8.3), type baseline 1800 on
//              all 15 (prints 1800.4), type line +4 px from the left, symbol
//              right edge ±1 px (DOM, KLD); the symbol's ink 5–9 px clear of
//              the pill's bottom bevel (it reached 1–3 px into it); the
//              alignment score (lib/frames/align.ts) 94.47 → 94.99 %. Nothing above y 1640
//              moves (the name, rules scrim — 4.49 (b) and 4.53 are open)
//              but the art's scale. Every card on m15token /
//              m15tokenartifact changes (every one has a type line and a
//              symbol).
//            * "Token" first on the type line (TODO 3b.15; buildTypeLine):
//              "Basic Token — Wastes" → "Token Basic — Wastes", "Token —
//              Soldier" → "Token Creature — Soldier" once migration 0128 gives
//              a word-less P/T token its "Creature"; a token prints its P/T
//              only with Creature or a Vehicle / Spacecraft subtype
//              (printsPowerToughness — a stored word-less token keeps its
//              P/T), so a Treasure's stray 1/1 goes. That is buildTypeLine on
//              EVERY template a token can sit on (alphatoken, the showcases,
//              flip's Roles), so it is judged by the card, not a template
//              list (tokenTypeLineChanged).
//            Card-scoped (VERSION_SCOPES[34] = v34Changed: every card on the
//            two token frames, OR a token whose printed line changes on any
//            other template; no TEMPLATE_SCOPED_VERSIONS row — a list there
//            would AND away the tokens on alphatoken and the showcases).
//            Public production (anonymous read, 2026-09-29): 32 cards on
//            m15token, 0 on m15tokenartifact / alphatoken, 0 tokens on any
//            other template — all 32 re-bake; real HD bakes of all 731
//            cached public cards (v33 vs v34) change exactly those, and of a
//            40-template matrix with token rows on every template 244 of
//            1,080 change, exactly the 244 v34Changed selects. "sweep".
//            NOT verification-neutral (owner decision 7, 2026-09-29): the
//            frame's slots move, so a tick on m15token / m15tokenartifact
//            goes stale — the 14 legacy ticks included
//            (LEGACY_TICK_LAYOUT_VERSION) — and every other template's
//            stays fresh (VERIFICATION_TEMPLATE_SCOPES[34]: the wording alone
//            is verification-neutral). A stale tick is still verified: the
//            creator keeps offering the frames.
//   35     — the art-area corrections (owner decisions 2026-09-29), ONE bump
//            for every place the bake showed its #101015 ground where the
//            print shows art — found by 7.6's art-window check, each struck
//            from ART_WINDOW_KNOWN_FAILURES (lib/frames/art-window.ts).
//            Measured on the sha-checked masters (#101015 px a frame lets
//            ≥ 2 % through with no art beneath, per master):
//            * the CC M15 art slot (TODO 4.4 (2); CC_M15_ART_SLOT
//              7.67/11.25/84.76 × 44.33 on m15, m15land, m15snowland,
//              m15artifact, m15snow, m15devoid — was M15's MSE 7.8/11.4/
//              84.4 × 44.0): the masters' window 116–1384 × 238–1165 now has
//              0.95 / 2.45 / 1.75 / 2.18 px to spare; the 1–1.6 px hairline
//              on every side goes, 10,046 → 0 px per master. The MSE-framed
//              adventure keeps M15's slot.
//            * under-frame art from the border's inner edge (4.17a;
//              UNDER_FRAME_RECT 3.7/2.7/92.6 × 93.3, was 4/4/92 × 92): the
//              see-through body starts 58–59 px in, the art started at 84 —
//              a 25 px band above the title bar on m15/c, every m15devoid,
//              m15token/c and m15tokentext/c (every pixel α < 250 not fully
//              under art: 42,743 → 0 px on m15/c — 34,274 in the band above
//              the title bar, 8,469 down the sides —, 37,514–37,530 → 0 on
//              the token c's, 3,024 → 0 (sides) on the coloured devoids; the
//              prints' border ends 2.69–2.88 %H / 3.76–4.16 %W in, nine
//              prints).
//            * nyx: the art runs under the whole translucent text box, as on
//              the THB constellation prints (4.17b, owner decision; artSlot
//              height 70 → 81.8, to 93 %): 308,720 → 0 px — the box's last
//              241 px were #101015. fullart: artSlot 4/2.9/92 × 88.3 →
//              3.8/2.7/92.4 × 90.3 — to 93 % (the 31 px strip) and out to
//              whole pixels past the hedron ring's anti-aliased rim (α 128–
//              249 on rows 59–60, columns 59 / 1440–1441): 46,500 → 9 px, a
//              3 × 3 speck at α 246–249 just below the box (x 1401–1403,
//              y 1953–1955). m15pw/c: underFrameArt for "c" as ONE picture — its
//              window drawn in the under-frame rect too (UnderFrameArt
//              .artSlot): CC's colourless walker is translucent from the
//              border to the window with no outline down the ability box, so
//              M15PW's slot over a separately cropped under-frame layer (the
//              first build) seamed all round; 334,216 → 0 px, the window's
//              picture ~14 % larger than on the coloured walkers.
//            The art-window check (7.6) and the frame-compare save gate
//            gained two see-through rules in the same round: the window's
//            slot covers the window too, and meets the under-frame art on
//            the frame's opaque outline (or is one picture) — the colourless
//            tokens' seam, there since v34, is its known failure (4.17c).
//            Template-scoped (TEMPLATE_SCOPED_VERSIONS[35]) AND card-scoped
//            (VERSION_SCOPES[35] = v35Changed): every card on the eight
//            art-slot templates (V35_ART_SLOT_TEMPLATES — the empty-art box
//            moves too), and on m15token / m15tokentext / m15pw only a
//            colourless card with art (V35_SEE_THROUGH_C_TEMPLATES: the
//            under-frame layer is drawn only under art). Public production
//            (anonymous read, 2026-09-29): 740 of 827 public / unlisted cards
//            — m15 611, m15land 49, m15artifact 37, m15devoid 20, m15snow 13,
//            m15tokentext 9 of 33, m15pw 1 of 7, none on m15snowland,
//            m15token, nyx, fullart; re-baked, all 740 change, only inside
//            their art rects, and none outside the scope. The visual matrix
//            (tests/visual), 841 cases (after #429's 16 removals) against
//            v34: 162 stored cases change + 1 print-only one
//            (m15/w/creature-short@square, which the gate exempts), every
//            one inside the scope, and the scope selects no unchanged case;
//            8 no-art cases are new (the empty-art box on v35's slots, and
//            no under-frame change without art). "sweep". VERIFICATION-NEUTRAL (the
//            default for small art-edge fixes, as v31–v33): no text, bar,
//            pip, symbol or plate moves — see VERIFICATION_NEUTRAL_VERSIONS.
//   36     — the second correction round (owner rule 2026-09-29: looks
//            wrong against their own prints), ONE bump for three fixes,
//            each measured on the prints (Scryfall PNGs, 745 px, scaled to
//            the 1500 px card):
//            * inline rules pips on the capitals (TODO 3.31; lib/cards/
//              typography.ts RULES_TEXT, rules-layout.ts metricsFor
//              .pipTopPx): 37 inline discs on 14 prints (DOM #168, AER
//              #106, FIN #188, BFZ #223, MH1 #230, ELD #196, SOI #258, M20
//              #178, TDM #126, EOE #170, TFDN #22 / #23, TLCI #17, TMKM
//              #14; each disc circle-fitted, the em from its line's cap
//              height) centre 0.323–0.348 em above the baseline (mean
//              0.334, half the 0.682 em cap height — not the x-height) and
//              measure 0.754–0.812 em across (mean 0.785). Ours were
//              centred in the line box at 0.86 em: 21 px up and 65 px wide
//              at 76 px type where the prints put 25 px and 60 px. Now
//              pipDiscEm 0.785 (60 px) and pipCentreEm 0.334 (25 px up;
//              13 at the 750 bake's 38 px); both renderers draw the disc at
//              the layout's pipTopPx. The narrower disc can move a line
//              break or a size step on text with pips (the list is in the
//              PR); 3.17's flat pips are not part of it.
//            * Keyrune set symbols at their set's printed size (TODO 4.46;
//              lib/cards/set-symbol-prints.ts): a per-set table of the
//              prints' keyline-inclusive symbol boxes, 30 sets (33
//              measured — the creator's 12 presets, the 4.20 check's sets
//              and seven more — each on a rare and an uncommon; BFZ, WAR
//              and ZNR already drew at their print's size to the whole px,
//              so they stay on v32's fit — on the walker and saga bars
//              too, at 80 px where their prints set ~86: owner round 18,
//              later); the glyph fitted inside its set's box by its ink,
//              never past CC's 0.12 W but for the three core-set pills,
//              which print wider (M19 / M20 / M21, 187.5–189 px:
//              SET_SYMBOL_PRINTED_PAST_CAP, owner round 18). Ink height ÷
//              the print's, v35 → v36: NEO 0.64 → 0.97, DSK 0.64 → 1.00,
//              M20 / M21 / M19 0.47 → 0.91–0.92 (at the print's width;
//              Keyrune's pill is 9 % longer in proportion), OTJ 0.58 →
//              0.90, FDN 0.88 → 1.00 (keyline-inclusive, as measured —
//              owner round 18: kept), DOM 0.97 → 1.00; every set 0.47–1.03
//              → 0.88–1.00, never past the print's height or width; the
//              walker, saga and token prints print it at the regular size
//              (0.98–1.01), so the thin-bar box no longer shrinks a listed
//              glyph there. The full-art basics keep 4.39's size
//              (setSymbolFit "ink-box"), an unlisted set v32's ink fit. The
//              boxes are keyline-inclusive, so the borderless bars, which
//              draw a white keyline round the glyph (4.32), fit its ink AND
//              the ring (review of this round: the ink alone stood 8–15 px
//              past the box there, the core-set pill 198 px wide; now 85.5–
//              86 × 182–183, the print's height binding).
//            * the planeswalker's set symbol ends where M15's does (TODO
//              4.47; M15PW.symbolRect left 79 → 80.2 %W, right edge 1365 →
//              1383 px): seven walker prints put it where their set's
//              regular cards do (+0.1 px on average), 1380–1392 px. The
//              borderless walkers (4.33) spread m15pw's rect and move with
//              it (their prints: 1383–1393 but ELD #271's 1369; owner round
//              18: move them). A symbol wider than a 12 %W symbolRect (the
//              core-set pills) is never shrunk to it: it ends at the rect's
//              right edge in both renderers.
//            Card-scoped (VERSION_SCOPES[36] = v36Changed; no template list —
//            the pips reach every template): every card on m15pw,
//            m15borderlesspw, m15borderlesspwtall (every walker draws a
//            symbol, the mark when it has none); a card that may draw a
//            listed set's Keyrune glyph on a printed-size template
//            (its code is listed — an uploaded icon doesn't rule it out: the
//            renderers drop one they may not draw and draw the glyph); a card
//            whose printed text has an inline pip. "sweep".
//            VERIFICATION-NEUTRAL (owner round 18, 2026-09-30, on the
//            walker sheet; VERIFICATION_NEUTRAL_VERSIONS): the pips (text
//            inside the rules boxes, as v33) and the symbol sizes (as v32)
//            move no slot, and 4.47's walker symbolRect move — a scored
//            box, lib/frames/align.ts — follows v32, which moved
//            m15pw's costRect onto the prints and stayed neutral.
//   37     — nyx's type bar and text box darkened to the THB constellation
//            prints (TODO 4.17e; owner rounds 13 and 18, 2026-09-29/30 —
//            split out of v36 so v36 ships on its own): MSE's masters paint
//            both flat black at 50 %, and since v35 the art runs under both.
//            On #258 Daxos, #259 Heliod and #268 Klothys (Scryfall PNGs
//            scaled to 1500 px; median luminance without the text, over the
//            art window's bottom strip) the box lets 0.28–0.39 of the art
//            through (mean 0.33) and the type bar 0.36–0.46; ours let 0.50
//            through both. The seven masters are rebuilt from MSE's sources
//            (scripts/build-variation-frames.mjs --only nyx, scripts/lib/
//            nyx-tone.mjs): the box's black α 127.5 → 171 / 255 (0.33
//            through), the bar's → 150 (0.41, the range's middle), the
//            frame's anti-aliased edge within 3 px of each keeping its
//            colour and coverage over the darker black; 907,896 px per
//            master, rows 1197–1938, nothing else. Template-scoped
//            (TEMPLATE_SCOPED_VERSIONS[37] = nyx): every nyx card, art or
//            none (the bar and box draw over the ground too). Public
//            production (anonymous read, 2026-09-30): 0 cards on nyx. The
//            visual matrix: only the nyx cases change. "sweep".
//            VERIFICATION-NEUTRAL: no slot moves (a master's black only),
//            and nyx has no tick.
//   38     — the portrait layouts re-sourced from Card Conjurer (TODO
//            4.21a; design 2026-09-29, owner decisions 2026-09-29): flip,
//            adventure and aftermath leave their 241–375 px MSE composites
//            (git) for CC's native 1500×2100 masters (the frames bucket,
//            scripts/lib/cc-frames.mjs). Measured against the M15 prints
//            (Scryfall PNGs at 1500 × 2100):
//            * flip sat 30–80 px low from the title bar down against C18
//              #134 Budoka Gardener and CM2 #71 Nezumi Graverobber (the
//              only M15-frame flips): the title bar 105–215 px against the
//              prints' 71–177, the window 648–1393 against 626–1308, the
//              upside-down type bar 1417–1518 against 1338–1444. Every rect
//              is packFlip.js's; the art slot the masters' window + 0.1 %
//              (7.57/29.57/84.87 × 33.25 — CC's window, 623–1317: it drew
//              the bottom half as the top half turned, so its window ends
//              9 px below the prints' and its upside-down type bar sits
//              5 px below theirs, the master's own geometry); the top
//              name's and type line's dy and the pips onto the prints
//              (−9.2 / −4.9 / −9.6 px; the cost ending at 92.5 %W, the
//              prints' last disc at 1387 / 1388.5 px — the pack's mana box,
//              not its title box's 91.46), the
//              upside-down bars where the prints' text centres; the set
//              symbol in CC's box (right 78.4 %W, centred 26.0 %H). The P/T
//              plates (a CORRECTION — every printed M15 flip creature has one
//              per half; the vehicle plate's opt-in is the nearest rule, so
//              it was flagged and the owner called it): CC's two-plate image
//              cut per half (pt/<k>-top.png, pt/<k>-bottom.png), drawn only
//              when the half has a P/T; the bottom one upside-down as the
//              source draws it, unturned. Colourless = CC's see-through
//              frame with the art under it from the border (4.17a's
//              UNDER_FRAME_RECT). No crown. The artist credit (3.8's slice)
//              on M15's footer line.
//            * adventure: the CC master (M15's bars with the storybook) for
//              the MSE composite whose window ran 10 / 6 px narrow; the art
//              slot PINNED at the masters' window + 0.1 % (7.57/11.19/84.87
//              × 44.44, design D4: never M15's or CC_M15_ART_SLOT's again);
//              the panel's name and type line 8.14–48.14 %W centred on ELD
//              #115's (1367.3 / 1460.3 px), its cost to 48.14; the pages
//              8.54–48.01 × 73.58–88.58 and 52.67–91.34 × 65.0–88.58; the
//              type line and pips take the CC-framed M15 profiles' print
//              offsets (CC_M15_TYPE_DY, CC_M15_COST_DY).
//            * aftermath: the CC master (textured cream boxes) for the MSE
//              stack with flat white boxes; the art slots the windows +
//              0.1 % (7.57/11.19/84.87 × 22.44; the sideways one 44.63/
//              63.62/49.41 × 20.33); the set symbol in CC's box (right
//              92.13 %W, centred 37.1 %H); the artist credit on M15's
//              footer line. The text slots stay (print-matched in 0.22 /
//              v32).
//            Template-scoped (TEMPLATE_SCOPED_VERSIONS[38] = adventure, flip,
//            aftermath): every card on the three, art or none. Public
//            production (anonymous read, 2026-09-30): 0 cards on any of
//            them (private cards and previews: owner SQL). The visual
//            matrix: only their cases change. "sweep" (a correction, FRAMES.md
//            "Additions vs corrections"). NOT verification-neutral: their
//            slots move — but no tick exists to stale (adventure's 7 rows
//            and aftermath/w are unverified, flip has none), so the first
//            ticks are the owner's after the deploy (C18 #134 flip/g, CM2
//            #71 flip/b, the adventure and aftermath prints).
//   39     — flip's lower half and aftermath's cost onto the prints (TODO
//            4.21a follow-up; the independent check of #451, owner decision
//            round 22, 2026-10-02 — fixed before flip is verified):
//            * flip: CC drew the bottom half as the top half turned, and the
//              two printed M15 flips are not that symmetric. On C18 #134 and
//              CM2 #71 (Scryfall PNGs at 1500 × 2100, the master's profile
//              blurred to the scan, per-band correlation + half-level
//              crossings, both prints within 0.5 px) the window's inner line
//              and the upside-down type bar's dark top band sit 7 px higher
//              than the master's (the line centred 1311 against 1318.5),
//              the bar's bottom outline and the text box's top edge 5 px
//              higher (1444.7 / 1466.5 against 1449.7 / 1470.8), the
//              upside-down name bar where CC has it. The importer re-cuts
//              the masters' lower half in two pieces (scripts/lib/
//              cc-frames.mjs FLIP_LOWER_RECUT: rows 1290–1339 up 7, rows
//              1340–1499 up 5, split inside the bar's flat bevel plateau;
//              every row above 1283 and from 1500 on CC's byte for byte) —
//              seven new masters, the plates unchanged — and the profile
//              follows: the art slot's bottom (33.25 → 32.91 %H: the window
//              ends at 1310 px, was 1317) and the upside-down rules rect
//              (its box's paper from 1467 px, was 1472). The upside-down
//              type line keeps its print-matched baseline (the bar moves
//              under it), the name bar, the top half, the cost and the
//              plates do not move.
//            * aftermath: the top half's cost was never print-matched (the
//              same on the MSE master). AKH #210–214 and HOU #157 end the
//              last disc at 1383–1385 px (mean 1384.0) with the discs
//              centred 158–161 (mean 159.4); ours ended at 1357 and centred
//              168. The title rect runs to 92.3 %W (was 90.5) and costDy
//              lifts the discs 8.6 px; the name's baseline and left edge,
//              the type line and the set symbol do not move.
//            Template-scoped (TEMPLATE_SCOPED_VERSIONS[39] = aftermath,
//            flip): every card on the two, art or none. Public production
//            (anonymous read, 2026-10-02): 0 public or unlisted cards on
//            either. The visual matrix: only the 20 flip + 18 aftermath
//            cases change. "sweep" (a correction). NOT verification-neutral
//            (a master and slots move) — no tick exists on either to stale:
//            the owner walks flip/g (C18 #134) and flip/b (CM2 #71) and the
//            five AKH aftermath colours after the deploy.
//   40     — the modal backs' flipside strip toned onto the prints (TODO
//            5.1d; the 5.1b skeptic's finding, 2026-10-05): Card Conjurer's
//            light strip on the modal BACK masters read 14–44 luma darker
//            than every mono-colour print's (u 208 vs STX #147's 220 / MH3
//            #241's 231, b 175 vs STX #148 / KHM #112's 221 / ZNR #90's 212,
//            r 212 vs STX #159's 230 / ZNR #134's 228, g 201 vs STX #151's
//            229 / ZNR #189's 218) and 38 on the gold back (195 vs KHM
//            #168 The Prismatic Bridge's 233), so the importer multiplies
//            the whole tab through the pack's Flipside mask (scripts/lib/
//            cc-frames.mjs MDFC_BACK_TONES / MDFC_LAND_BACK_TONES `strip`:
//            one table per template, the spell backs on STX / KHM, the
//            land backs on ZNR / MH3; w within the prints' spread,
//            untouched; the ◀ and the outline stay dark) — ten re-cut
//            masters (m15mdfcback u b r g m, m15mdfclandback u b r g m;
//            the land back's gold key is the spell table's stand-in).
//            With it (the 5.1d skeptic, 2026-10-05) the transform FRONT's
//            reverse P/T became a rules FLOAT (DrawnStats.reversePt →
//            RulesLayoutInput.floats; lib/cards/stat-fit.ts
//            endAlignedStatKeepOut): 5.1a drew the back's P/T in the grey
//            tab but never set the rules lines round it, so a dense text
//            ran under the digits — a correction on the two front bodies
//            with the tab (m15dfcfront, m15dfclandfront), whose long bakes
//            change.
//            Template-scoped (TEMPLATE_SCOPED_VERSIONS[40] = the modal
//            faces: the two front templates a modal card is stored on,
//            whose BACK bake changes, and the two back bodies the visual
//            matrix bakes as faces — and the two transform front bodies,
//            whose rules layout changes): every card on them. Production
//            (2026-10-05): 0 cards on any DFC body — the bodies are not
//            ticked yet, nothing is offered — so the sweep re-bakes
//            nothing; the bump is the visual gate's record of a master
//            correction (v38 / v39's pattern), never a badge ("sweep").
//            NOT verification-neutral on the two modal back bodies (their
//            masters change) or the two transform front bodies (their rules
//            layout does) — no tick exists on any of them to stale
//            (VERIFICATION_TEMPLATE_SCOPES[40]); the modal front bodies'
//            masters and layout are untouched (the crown and the pairs of
//            5.1d are opt-in additions: new masters and overlays, no bump).
//   41     — the modal flipside strip RIDER (TODO 5.1c, 2026-10-06): on a
//            two-colour modal card the prints paint the strip in the colour
//            of the face it DESCRIBES (STX #147's green front a blue strip,
//            the pathways' fronts their back's, KHM #114's front the B/R
//            back's gold); the masters paint their own. Both renderers now
//            draw the OTHER face's tab — the masters' own tabs cut through
//            CC's Flipside mask, <template>/strip/<key> — over the strip,
//            under its texts, only when its key differs from the master's
//            own (lib/cards/anatomy.ts resolveFrameOverlays, faces.ts
//            stripKeyOf): a mono-colour card's bake is the master's bytes.
//            An ADDITION under the rollout rule, bumped only because the
//            visual gate refuses a changed existing case without one: the
//            matrix's two-colour-other-face modal cases (a B/R back under
//            the Tibalt word case, the gold and colourless land backs of
//            the wu / wub / c rows, the hybrid pair, the gold land pair)
//            change — 14 cases — while every mono case is unchanged.
//            Template-scoped (TEMPLATE_SCOPED_VERSIONS[41] = the four modal
//            faces). Production (2026-10-06): 0 cards on any modal body —
//            the sweep re-bakes nothing, badges nothing ("sweep", as v40:
//            never a badge; every other v40 card is stamped 41 unbaked).
//            NOT verification-neutral (the 5.1c skeptic): no master, slot or
//            text moves, but the registry's references for the spell BACKS
//            (STX's modal cards, one colour per face) and the land FRONTS
//            (the pathways) are two-colour cards, m15mdfcfront/m's is MH3
//            #252 (a hybrid front // a two-colour land) and the land back's
//            eight alternates are pathways — 12 of the 22 primary references
//            and 15 alternates draw a rider on the compare page now, so a
//            tick made there before v41 judged a look that no longer
//            renders. Every one of the four templates has such a reference
//            and a tick's scope is its template: the four faces' ticks are
//            judged by this bump's own scope (no narrower VERIFICATION_
//            TEMPLATE_SCOPES entry, as v38 / v39). A tick made before v41 is
//            KEPT (the creator goes on offering the face —
//            getVerifiedFrameKeys reads `verified` alone) and FLAGGED "needs
//            re-verification" on the admin checklist until it is ticked
//            again; nothing is dropped.
//   42     — the saga rebuilt from Card Conjurer (TODO 4.21c = 3.7; design
//            2026-09-29 §3.4, owner decisions 2026-09-29, built 2026-10-06).
//            A CORRECTION against the prints (Scryfall PNGs at 1500 × 2100:
//            DOM #21 / #38 / #42 / #90 / #102 / #122 / #173, THB #53 / #160 /
//            #170, 40K #126, LTC #58, WHO #99, LTR #174, MH2 #259 and 40
//            more — the rail measured on 54):
//            * the masters: CC's 'Regular Frames' saga pack 1:1 (w u b r g m
//              = sagaFrame<K>; c = its Land Frame, MH2 #259) for the 375 px
//              MSE cut — the chapter RIBBON is in the master now; the art
//              slot is the masters' window + 0.1 % (50.03/11.19/42.4 ×
//              72.68: the window is 752–1384 × 237–1758 px on every key; the
//              MSE slot started 26 px left of the prints' window); the cost
//              discs at the CC-framed M15 height (CC_M15_COST_DY: DOM #122's
//              centre 151.5 px, 40K #126's 153), the title rect to 92.2 %W
//              (the last disc ends 1383–1386); the type line's baseline on
//              the prints' 1855.3 px (+9.3 px, TextSlot.dy) from 8.5 %W; the
//              set symbol in CC's box (right 92.27 %W, centred 87.39 %H —
//              the prints end 1380–1384, centred 1835–1836.5).
//            * the rail (lib/cards/saga-rail.ts, one layout both renderers
//              draw): the reminder block in its own fixed box (62 px on a
//              62 px pitch: the prints' baselines 341 / 403 / 465 / 527; its
//              emphasis the text's own, where v33 set the whole block
//              italic; its lines out of the fold's corner; one the box
//              cannot hold at the ladder's floor — past ≈ 240 characters —
//              outgrows it: the floor size, the chapters' column, the rows
//              under it, as v41 drew every reminder in full); the rows from
//              the first divider at 621 px (the
//              prints' 619–621 on 50 of 54 scans; CC draws 608), or from the
//              rail's own top (237 px) when the saga has no reminder (owner
//              decision 2026-09-29); the chapter text at 64 px on the rules
//              ladder (v33: 43.5) in the column 203–728 px; rows sized by
//              their content — never shorter than their stack of chapter
//              badges — with the rail's leftover shared equally (the walker
//              rows' arithmetic, lib/cards/loyalty-rows.ts contentRowsAt;
//              v33 gave every chapter the same height); the pack's gold
//              hexagon (118 × 132 px) once per chapter numeral, stacked 160
//              px apart where the rows have room (DOM, THB, KHM, 40K, WOE,
//              PIP) down to 138 px where they do not (LTC #58 138.3 / 138.6,
//              WHO #99 138.0) — v33 drew ONE dark badge with the joined
//              marker ("II,III,IV"); the numerals in MPlantin at 72 px (the
//              prints' Plantin semibold is TODO 4.8); the pack's divider on
//              every row's top edge but the first row of a saga with no
//              reminder. Up to six badges stack in one row, as the prints do
//              (LTR #174 six, WHO #99 five); the combined marker ("I–III")
//              is drawn only where stacks cannot fit — alone (repeated
//              numerals) or beside the text at the ladder's floor (before a
//              chapter loses a line: v41 drew one marker a row) — or past
//              six. The reminder is one paragraph, as v41 drew it.
//            The walker rows moved onto the shared arithmetic and are
//            byte-identical (tests/unit/cards/loyalty-rows-pinned.test.ts,
//            tests/unit/render/pw-rows-pinned-bake.test.tsx).
//            Template-scoped (TEMPLATE_SCOPED_VERSIONS[42] = saga): every
//            card on it, art or none. Public production (anonymous read,
//            2026-10-06): 4 public sagas, one owner, none with a reminder
//            (3 gold, 1 blue; I/II/III, I–IV twice, I / II,III,IV / V / VI)
//            — re-baked by the sweep after the owner's before/after sheet
//            (round 34); unlisted and private ones: owner SQL (the sweep
//            re-bakes public and unlisted cards, a private one re-bakes on
//            its next save). The visual
//            matrix: only the saga cases change. "sweep" (a correction,
//            FRAMES.md "Additions vs corrections"), never a badge. NOT
//            verification-neutral: the masters, the art slot, the type line
//            and the whole rail move — production's seven saga ticks are
//            judged by this scope: KEPT (the creator goes on offering the
//            saga) and FLAGGED "needs re-verification" until the owner
//            ticks them again against the registry's references (saga/m is
//            40K #126 now, with LTC #58).
//   43     — the landscape layouts re-sourced from Card Conjurer (TODO
//            4.21b; design 2026-09-29, owner decisions 2026-09-29; built
//            2026-10-06): split and battle leave their MSE masters (git)
//            for CC's (the frames bucket, scripts/lib/cc-frames.mjs — the
//            first LANDSCAPE recipes, 2100 × 1500). Measured against the
//            prints (Scryfall PNGs turned a quarter turn clockwise at 2100 ×
//            1500, each edge registered by correlation):
//            * split: CC's 'Split' pack turned clockwise without a resample
//              (two half-cards with their own coloured body) for the MSE
//              composite of two half-frames on a black canvas. The pack's
//              collector border is 160 px where MH2 #123 / #60 and TSR #161
//              / #186 print 147–148, so the importer moves the left half 11
//              px left and the right half 3 px through the flat black
//              border and spine (SPLIT_HALF_RECUT: byte for byte): every
//              edge within 3.6 px of the four prints' mean (was up to 14.3).
//              The art slots are the windows + 0.1 %. The prints set a
//              split half SMALLER than a regular card on every line, so
//              split stays out of the M15 family with constants of its own
//              (lib/cards/typography.ts): the name 76 px (the design's 80
//              came out 4–6 % wide on ten names), the type line 53 px on
//              its 69 px bar (the design's 60, Card Conjurer's 0.0286 H,
//              set "Sorcery" 201 px wide against the prints' 177–178), the
//              pips 68 px, the set symbol fitted by its ink's HEIGHT to a
//              48 px box (setSymbolFit "ink-height"). Both halves are
//              `fit: "measured"` — the right one, an unturned second face,
//              drawn exactly as the front draws its own lines — and both
//              sit on the prints' baselines relative to their bars; the
//              rules at the 9 pt ladder top, centred as the prints centre
//              theirs. No coloured half-pair (TODO 4.26), no fuse.
//            * battle: CC's 'Battle' pack (2814 × 2010 → 2100 × 1500 in one
//              Lanczos pass) for the MSE master with no border, siege arc,
//              icon or shield. Nine MOM battles print the type bar, the
//              text box and the shield 2.5–5.5 px lower than the pack, so
//              the importer moves that block 4 px down through flat rows
//              (BATTLE_BLOCK_RECUT, then named BATTLE_LOWER_RECUT: within 1.5 px of their mean; the
//              prints' bars also end 8–11 px further right, which no block
//              move reaches — kept as the pack has them). ONE art rect for every colour,
//              from the border's inner edge to the bottom border (the
//              window runs on in a sliver beside the shield), which is also
//              the see-through colourless master's under-frame picture. The
//              battle JOINS the M15 family through `displayPct(…,
//              "landscape")`: an 80 px name with M15's tracking (it starts
//              right of the icon, 23 px into the pill — closes 3.28), a 68
//              px type line, the family's cost disc and symbol box, each
//              on the prints' baseline relative to its bar. The defense is
//              the value alone, white, in the shield the MASTER paints —
//              the drawn disc and its outline are gone — and that shield is
//              a rules keep-out on every battle.
//            * both: the artist credit down the left border, M15's footer
//              line turned with the card (FrameProfile.footerTurn — 3.8's
//              slice; the collector number, set and language beside it are
//              4.9d's); the brand mark centred in the new bottom border.
//            Template-scoped (TEMPLATE_SCOPED_VERSIONS[43] = battle, split):
//            every card on the two, art or none. Public production
//            (anonymous read, 2026-10-06): 0 public or unlisted cards on
//            either (private cards and previews: owner SQL). The visual
//            matrix: only their cases change. "sweep" (a correction,
//            FRAMES.md "Additions vs corrections"). NOT
//            verification-neutral: masters and every slot move — but no
//            tick exists on either template to stale (0 of 7 each), so the
//            first ticks are the owner's after the deploy.
//   44     — the 2003 frame's artist line in the prints' ink (TODO 4.23a;
//            era design 2026-10-06, step E1): `modern` and `modernland`
//            printed the footer in INK_DARK on every master — 1.1 : 1 on
//            the black frame and 2.2–2.3 : 1 on the brown band all seven
//            land keys share (only the brush painted into the MSE master
//            showed). Eighth Edition → Journey into Nyx print it black on
//            white, blue, red, green, gold and the artifact frame and WHITE
//            on black and on lands (M12 #81, #224; Card Conjurer's
//            pack8th.js). So: MODERN.footer.inkByColorKey = { b: white },
//            MODERNLAND's = white on all seven keys (footerInk, both
//            renderers; 16.2 : 1 and 8.1–8.5 : 1). No slot, size, master,
//            plate or symbol moves (those are 4.10b). A CORRECTION
//            ("sweep", FRAMES.md "Additions vs corrections"), never a
//            badge. Template-scoped (TEMPLATE_SCOPED_VERSIONS[44] = modern,
//            modernland) AND card-scoped (VERSION_SCOPES[44], v44Changed):
//            every `modernland` card, and a `modern` card that paints the
//            black master — every other `modern` card bakes byte for byte
//            as before and is stamped without a re-bake. Public production
//            (anonymous read, 2026-10-07): 7 `modern` cards on m ×4, c ×2,
//            g ×1, none on b, none on `modernland` — the sweep re-bakes
//            nothing. The visual matrix: only the `modern`/b and
//            `modernland` cases change. VERIFICATION-NEUTRAL: the frame a
//            tick verified is the same master with every slot where it
//            was; the owner signs the ink off on the round-37 sheet
//            instead of re-ticking the eight combos (4.10b re-opens all
//            fourteen 2003 ticks once).
//   45     — the battle's right side, top block and icon re-cut onto the
//            prints (TODO 4.21d; owner round 33, 2026-10-06: re-cut before
//            the first battle tick). ITS number lives in
//            BATTLE_RECUT_LAYOUT_VERSION below (built as 44 beside the 2003
//            footer ink, which merged first and holds that number). After v43's block move
//            Card Conjurer's 'Battle' master still left nine MOM prints
//            (#1, #21, #22, #63, #115, #147, #149, #190, #230) by: the name
//            pill's right end +10.0 px, the type bar's +8.6, the text box's
//            right edge +7.6, the shield +11.7 (the prints' lies over the
//            right border), the pill 2.5 / 1.4 px high, the icon's dark
//            disc r 54.6 against 52.0 and 3.9 px low. The importer now
//            (scripts/lib/cc-frames.mjs): moves the top block 2 px up
//            through the flat top border (BATTLE_BLOCK_RECUT), stretches
//            the pill's paper 10 px and the type bar's and text box's 8 px
//            right (recutColumns: a 24-column cross-fade inside each bar's
//            own paper), lifts the shield through the pack's Defense mask
//            and sets it 12 px right, over the border, and redraws the
//            icon's three rings at the prints' radii (BATTLE_RIGHT_RECUT,
//            BATTLE_ICON_RECUT). Every one of those edges within 1 px of
//            the nine prints' mean. The profile rides it: the name and the
//            art rect's top 2 px up (the name's feet were on row 158 where
//            the prints' are on 156–157; the cost stays on the prints'
//            rows: costDy), the cost's end 10 px right, the type line's
//            rect and the symbol 8 px, the shield's rect and the defense
//            value 12 px; the name starts 4 px further left (388 px: by
//            direct reads on the nine prints v43's stood 5.5 px right at
//            its first letter and 2.5 at the word's end — the skeptic
//            pass's one change). The rules box keeps the pack's column (the
//            prints wrap their lines round the shield; ours keep out of it
//            by size, and a wider column set four of nine references'
//            texts 2–6 px smaller than their prints).
//            Template-scoped (battle alone): every card on it. Public
//            production (anonymous read, 2026-10-07): 0 public or unlisted
//            battles. The visual matrix: only the battle cases change.
//            "sweep" (a correction). NOT verification-neutral: the masters
//            and every slot on the right move — no battle tick exists to
//            stale (the first ticks wait for this bump).
//   46     — the 1997 frame on the ORIGINAL cards (TODO 4.10a; era design
//            2026-10-06 step E4, owner round 38 of 2026-10-07). ITS number
//            lives in RETRO_1997_LAYOUT_VERSION below — the ONE constant;
//            CARD_LAYOUT_VERSION reads it while it is the latest. `retro`
//            and `retroland` drew MSE masters from 375 px JPEGs (edges
//            5.8 px soft, 3.5 px off the prints' shape), every line of text
//            in dark ink and M15's shadowed pips. Now: the MASTERS are Card
//            Conjurer's Seventh drawing re-cut edge by edge (a piecewise-
//            linear map per axis, the text box per colour) and toned region
//            by region (mean and contrast) onto the 1996–2003 prints — seven
//            keys of `retro`, all seven of `retroland`; gold keeps the MSE
//            artwork, cut with the same edge map (scripts/lib/print-cut.mjs,
//            seventh-1997.mjs; the frames bucket). The PROFILE: name, type
//            line, P/T and artist line white with the prints' hard black
//            shadow on every key; the type line and the artist line in
//            MPlantin (their printed face), names and P/T in Beleren, at the
//            prints' sizes (71 / 67 / 86 / 58 px), `fit: "measured"`; the
//            centred `Illus. <artist>` footer over the © slot
//            (FrameProfile.copyrightSlot: the pipglyph.com mark on display,
//            off the border; a clean download's footer text);
//            `symbolStyle: "1997"` — flat 73 px discs, the 1997 tap; the art
//            slot on the new window, one rules box fitted to the smallest
//            text box. A CORRECTION ("sweep"), never a badge.
//            Template-scoped (retro, retroland): every card on the pair.
//            Public production (anonymous read, 2026-10-07): 0 public or
//            unlisted cards on either — the sweep re-bakes nothing; the
//            bump is the visual gate's record. The visual matrix: only the
//            retro / retroland cases change. NOT verification-neutral:
//            masters and every slot move — no tick exists on the pair to
//            stale (first ticks follow the merge; `retroland`/m is a
//            stand-in and is not ticked).
//   47     — the 2003 frame, the ONE sweep (TODO 4.10b; era design
//            2026-10-06 step E5, owner 2026-10-07: the artwork swapped in
//            the same sweep as the text fix). ITS number lives in
//            MODERN_2003_LAYOUT_VERSION below — the ONE constant;
//            CARD_LAYOUT_VERSION reads it while it is the latest. `modern`
//            and `modernland` drew MSE masters from 375 px JPEGs (edges
//            6–7 px soft), a P/T plate 17 px too flat, names / type lines /
//            P/T 14–18 % small, an artist line under half the printed
//            size in capitals, 60 px pips with M15's shadow and the mark
//            on the border. Now: the MASTERS are Card Conjurer's 8th
//            drawing re-cut with one piecewise-linear map per axis (0.6–
//            1.2 px RMS on every key) and toned region by region onto the
//            2004–2014 prints (mean ΔE 1.2–4.8, was 6.0–10.1), the P/T
//            plates the pack's own at the printed box (scripts/lib/
//            eighth-2003.mjs; the frames bucket). The PROFILE: name 80 px,
//            type line 66, P/T 80 (centred on the plate's face, as the
//            prints set every value), `fit: "measured"`; the footer as the
//            prints' two left-aligned lines — the brush (our own path,
//            FrameProfile.footerBrush) and the artist at 50 px, mixed case,
//            over the © slot (the pipglyph.com mark on display, off the
//            border; a clean download's footer text), in v44's ink per
//            master; `symbolStyle: "2003"` — 66 px cost discs with a black
//            shadow 6 px down and 2 px left, flat pips in the rules text; the art
//            slot on the new window, the rules box on the printed column.
//            A CORRECTION ("sweep"), never a badge. Template-scoped
//            (modern, modernland): every card on the pair. Public
//            production (anonymous read, 2026-10-07): 8 cards on `modern`
//            (gold ×5, the artifact `c` ×2, green ×1), none on
//            `modernland` — each re-bakes once; the owner signed their
//            before / after (round 41). The visual matrix: only the modern
//            / modernland cases change. NOT verification-neutral: masters
//            and every slot move — the fourteen ticks on the pair are
//            flagged "needs re-verification" (they stay verified and
//            offered) and the owner re-ticks them once.
//   48     — the 1993 frame on its prints (TODO 4.10c; era design
//            2026-10-06 step E6). ITS number lives in
//            ALPHA_1993_LAYOUT_VERSION below — the ONE constant;
//            CARD_LAYOUT_VERSION reads it while it is the latest.
//            `agclassic` and `alphaland` set every line small and in
//            Beleren (a 59 px name that never shrank — the renderer's
//            ellipsis cut it —, a 45 px type line estimated at 0.56 em a
//            character, a 60 px P/T, the credit as `ART: NAME` in 24 px
//            capitals), 54 px pips with M15's shadow and today's symbols.
//            Now, measured on 118 Alpha / Beta prints (proof 3): name
//            Beleren 72 px and type line MPlantin 70 px, both
//            `fit: "measured"`, on the prints' baselines (171.5 / 1227.4
//            px); the printed credit `Illus. <artist>` in MPlantin 70 px,
//            mixed case, and the P/T in MPlantin 84 px set against its
//            right end, both on the strip's one line (baseline 1949 px), in
//            the 2026-09-25 embossed ink; `symbolStyle: "original"` — flat
//            72 px cost discs 84 px apart on row 142.5, the five colour
//            symbols as 1993 drew them (frames-bucket images,
//            `manaoriginal/*`), the tilted-T tap; a clean download's
//            footer text on the black border where the mark sits
//            (FrameProfile.copyrightSlot with `endPct`; it was set at the
//            end of the credit line). Masters, art slot, rules box, ink
//            colours and the left margins of the name and the type line
//            (the owner's round 4) do not move. A CORRECTION ("sweep"),
//            never a badge. Template-scoped (agclassic, alphaland): every
//            card on the pair. Public production (anonymous read,
//            2026-10-08): 4 cards on `agclassic` (white, red, the artifact
//            `a` and a colourless foil on `c`), none on `alphaland` — each
//            re-bakes once, after the owner's before / after sheet. The
//            visual matrix: only the agclassic / alphaland cases change.
//            NOT verification-neutral: every text slot moves — no tick
//            exists on the pair to stale (first ticks follow the merge).
//   49     — the symbols as printed (TODO 6.16b; owner round 43,
//            2026-10-08). ITS number lives in SYMBOLS_PRINT_LAYOUT_VERSION
//            below. Six corrections of a card's mana symbols against real
//            prints (Scryfall PNGs, 2006 → 2025; the numbers are data in
//            lib/cards/mana-gem.ts, the measurements in docs/FRAMES.md
//            "Symbols as printed"):
//              1. a pip in the RULES text is flat on the M15-era
//                 ("modern") style — the prints shadow the cost row alone
//                 (0.003 ± 0.010 of the disc under 31 text pips, 0.079
//                 under the same cards' cost discs); it carried the cost's
//                 shadow. "1997" and "2003" were flat already.
//              2. a Phyrexian symbol ({W/P}) sits on a disc ×1.2 of a plain
//                 pip's (print 1.175 ± 0.020 in a cost, 1.21 ± 0.08 in
//                 text) at 0.91 of that disc (print 0.90–0.91); it was a
//                 plain disc with the symbol 0.70 of it. The rules layout
//                 measures the larger disc (pipWidthPx / pipTopOf) and the
//                 cost row its room (costRowTerms).
//              3. the two-colour Phyrexian symbol ({G/U/P}) is DRAWN: the
//                 tokenizer's three-part form, the hybrid's split disc on
//                 the ×1.2 size with a Phyrexian symbol in each half. It
//                 drew nothing (no disc, no room).
//              4. untap ({Q}): a white arrow 0.63 of a near-black disc
//                 (#211f23); it was a dark arrow on the grey disc.
//              5. snow ({S}): a white flake with a thin dark outline, 0.92
//                 of its grey disc, as ONE inline SVG; it was mana-font's
//                 dark line drawing at 0.70.
//              6. energy ({E}): the bare symbol, no disc and no shadow,
//                 0.90 of a text pip's disc in a pip's own cell; it sat on
//                 a grey disc at 0.63.
//            #2–#6 are ONE look on every symbol style: each symbol was
//            first printed on the 2003 or the M15 frame in the drawing it
//            keeps (SHM 2008, NPH 2011, CSP 2006, KLD 2016, NEO 2022) and
//            the 1997 / 1993 frames never printed one — they take the
//            nearest printed look. NOT in it: the hybrid / twobrid disc
//            size, the plain cost disc.
//            A CORRECTION ("sweep"), never a badge, after the owner's
//            round-43 sheets. Card-scoped on ANY template (v49Changed): a
//            redrawn symbol wherever a pip is read, an inline pip in
//            printed text on a template that shadowed it, or a modal
//            double-faced body (its strip's pips); every other card is
//            stamped. Public production (anonymous read, 2026-10-08, 863
//            cards; replayed art-less at HD on v48's main and on this
//            commit): 356 are in scope and re-bake once — 353 change
//            pixels (349 by the flat pip alone; 4 carry a redrawn symbol:
//            three a {Q}, one a Phyrexian {W/P}), 3 re-bake to the same
//            pixels (their only pip is in a text the frame does not draw)
//            — and 507 are stamped, each byte-identical on both commits
//            (the 4 on `agclassic` among them: v48 is theirs); of 129
//            unlisted, 51 re-bake (49 change). No stored card changes its
//            rules size or a line break — the one with a Phyrexian pip
//            included. The visual matrix: 656 of 1451 cases change (650 by
//            the flat pip, the 6 "edge" cards by {Q} /
//            {B/P}), none outside the scope; one moves a line break — the
//            saga set past the floor, whose chapter column was inset 3 px
//            for the shadow of a pip that starts a line and no longer is
//            (sideInsetNeeded) — and none changes size or its clipped
//            state. Verification-neutral (no slot, master, size or plate
//            moves).
//   50     — the type line in its printed order, and the P/T of a land
//            that is also a creature (TODO 1.20). ITS number lives in
//            TYPE_LINE_ORDER_LAYOUT_VERSION below. Two corrections of
//            what a face prints, in the one helper both renderers read
//            (lib/cards/card-display.ts):
//              1. buildTypeLine put the supertype's words BEFORE the card
//                 type, whatever they were. The importer keeps every type
//                 word of a printed line but the card type's own in
//                 `supertype` (TODO 1.3), so a line whose card type is
//                 not its last word read another order: Dryad Arbor
//                 "Creature Land — Forest Dryad", Urza's Saga "Land
//                 Enchantment — Urza's Saga", a FIN Summon "Creature
//                 Enchantment — Saga Dragon", Bident of Thassa "Legendary
//                 Artifact Enchantment". Now the words left of the dash
//                 print in the order cards print them (typeLineWords:
//                 Basic, Legendary, Ongoing, Snow, World, Host / Elite,
//                 Kindred / Tribal, Enchantment, Artifact, Land,
//                 Planeswalker, Creature — "Land Creature", "Enchantment
//                 Land", "Enchantment Creature", "Legendary Enchantment
//                 Artifact"); a word the order does not know stays where
//                 its owner typed it and nothing moves across it. A
//                 token's words after "Token" follow the same order.
//              2. showsPowerToughness was false for any card type but
//                 creature and token, so a land whose words say Creature
//                 (Dryad Arbor's 1/1) had no P/T inputs and printed none.
//                 Now any face whose type words say Creature shows and
//                 prints one (never an emblem), on a frame that has the
//                 slot — the saga body still has none (4.5c).
//            A CORRECTION ("sweep"), never a badge. Card-scoped on ANY
//            template (v50Changed): a face — the card's or its
//            `back_face` — whose printed line changes or that newly
//            prints a P/T; every other card is stamped. Production
//            (anonymous read, 2026-10-08: 863 public + 129 unlisted
//            cards, 1,007 faces, old line and P/T rule against new): 0 in
//            scope — no visible stored card changes a pixel; the form
//            never stored a P/T for a type that hid its inputs, so no
//            stored land gains one. Private cards cannot be read; any in
//            scope re-bake once. The visual matrix: one case changes (the
//            saga Summon, "Creature Enchantment" → "Enchantment
//            Creature"), inside the scope; the land creature, Enchantment
//            Land and Enchantment Artifact cases are new.
//            Verification-neutral: no slot, master, size or plate moves.
//   51     — the art's zoom about a focal point of exactly 0 (found by
//            #497's review; owner decision 2026-10-09). Satori 0.25 keeps a
//            `transform-origin` component only when it is truthy, so `0%`
//            on an axis was dropped and that axis fell back to the CENTRE:
//            a card whose focal point is exactly 0 across (or down) with a
//            zoom other than 100 % was baked zoomed about the middle of its
//            art window on that axis — the picture's left (top) edge pushed
//            out of the window — while the live preview, the art positioner
//            and the print render (sharp, its own arithmetic) zoom about
//            the edge. The bake now names the edge (`left` / `top`,
//            lib/render/card-image.tsx satoriTransformOrigin), the one
//            spelling Satori reads as 0; every other position is the same
//            string, the same pixels. Both sites: the main art window (a
//            double-faced back body's bake too) and the split's second
//            window; aftermath's turned window is placed in px and was
//            right. A CORRECTION ("sweep"), never a badge, after the
//            owner's before / after sheet. Card-scoped on ANY template
//            (v51Changed): a face with art, a zoom ≠ 1 and focalX or
//            focalY exactly 0 (as the renderer clamps them) — the front's
//            `art_position`, or a back face's; every other card is
//            stamped. Public production (anonymous read, 2026-10-09): 3
//            public cards (`m15`, `m15devoid`, `aftermath`; zooms 1.05,
//            1.05, 1.1) and 1 unlisted (`m15borderless`, 1.3) re-bake: the
//            art moves by (zoom − 1) / 2 of its window on the zero axis —
//            2.5 %, 2.5 %, 5 % and 15 %; no back face is in scope. The
//            visual matrix: no case changes (none sets a focal of 0 with a
//            zoom).
//            Verification-neutral (no slot, master, size or plate moves).
//   52     — a name's room before a DETACHED cost of Phyrexian symbols
//            (TODO 6.16d; found by the check of #507, owner decision
//            2026-10-12). ITS number lives in
//            TITLE_ROOM_SCALED_PIPS_LAYOUT_VERSION below. Since v49 a
//            Phyrexian symbol — one colour or two — sits on a disc ×1.2
//            (lib/cards/mana-gem.ts pipScale), and the cost row beside an
//            INLINE name measured it so (costRowTerms); the name's room on
//            the frames that place the cost in a box of its own
//            (FrameProfile.costRect: `modern`, `m15pw`, `m15borderlesspw`,
//            `m15borderlesspwtall`) still counted every pip as one plain
//            disc (lib/cards/title-band.ts manaCostWidthPct), so a long
//            name was fitted to more room than the row left it. From the
//            end of the longest name the fit kept whole to the first disc,
//            at HD on a flat master, 1–10 pips: 39–53 px (`modern`) /
//            27–60 px (`m15pw`) before plain pips; before Phyrexian ones
//            39 / 19 px at one, 13 / 2 at three, −12 / −45 at five,
//            −42 / −67 at seven, −91 / −123 at ten (negative: the name ran
//            UNDER the discs; the two borderless walkers as `m15pw`). Each
//            pip now counts its own disc — pipScale, the one source — and
//            the longest name the fit keeps whole ends
//            36–56 / 23–52 px before the row at 1–10 such symbols. A
//            plain pip's factor is exactly 1, so a cost without a larger
//            disc measures to the same float: no other bake moves.
//            A CORRECTION ("sweep"), never a badge. Template-scoped (the
//            four above; V52_DETACHED_COST_TEMPLATES) AND card-scoped
//            (v52Changed): a front cost that holds a Phyrexian symbol —
//            every other card, and every card on any other template, is
//            stamped. A second face's cost is never in a detached box (no
//            second-face slot has one; a double-faced back body is a
//            template without one), so the front's cost alone is read.
//            Production (anonymous read, 2026-10-12): 17 public cards
//            are on the four templates (9 `modern`, 8 `m15pw`) and no
//            visible card on ANY template has a Phyrexian symbol in its
//            cost — 0 in scope, no visible stored card changes a pixel
//            (the 992 rows read on 2026-10-08 — 863 public, 129 unlisted
//            — replayed art-less at HD on main and on this commit: every
//            bake byte-identical).
//            Private cards cannot be read; any in scope re-bake once. The
//            visual matrix: no existing case changes (none sets a
//            Phyrexian symbol in a detached cost: the "edge" cards with
//            {B/P} are on inline-cost templates); the 3- and 5-symbol
//            cases on `modern` and `m15pw` are new.
//            Verification-neutral: no slot, master, size or plate moves.
//   53     — the LARGE pips as printed (TODO 3.21; owner round 49,
//            2026-10-12). ITS number lives in LARGE_PIPS_LAYOUT_VERSION
//            below. 279 Scryfall prints, 2005 → 2026, each disc a circle
//            fitted to its outer edge (−0.09 ± 0.08 px on our own bakes):
//            every hybrid, twobrid, Phyrexian and two-colour Phyrexian
//            symbol sits on ONE disc of about 85 HD px in a cost — on the
//            2003 frame (hybrid 84.9 ± 1.3, twobrid 85.0 ± 1.1, Phyrexian
//            84.8 ± 0.2 beside a 66.1 px plain pip: ×1.285) and on the M15
//            frame alike (85.1 ± 1.2 / 85.1 ± 1.6 / 84.6 ± 0.9 / 84.7 ± 0.2
//            beside a 70.2 px one: ×1.21) — and at 1.28 of the plain pip
//            beside it in rules text on both (median 1.283, 9 cards), on
//            the plain pips' centre line. A card drew a hybrid and a
//            twobrid disc at a plain pip's size, the Phyrexian ones ×1.2
//            everywhere. Now (lib/cards/mana-gem.ts isLargePip / pipScale,
//            the factor a SymbolStyleSpec's `largePipScale`, the text's
//            through inlineSymbolStyle): all four classes are large; a COST
//            draws them ×1.2 on "modern" (88 px beside 73), 85/66 on
//            "2003" (85 px beside 66), ×1.2 on "1997" and "original"
//            (frames that never printed one keep today's size: owner
//            decision 4); RULES text draws them ×1.28 on every style (77 px
//            beside 60 in 9-point text). The rules layout, the cost row
//            beside the name and a detached cost's width measure the same
//            disc (pipScale is the one answer), so a line breaks, and a
//            name is fitted, for the disc drawn.
//            A CORRECTION ("sweep"), never a badge, after the owner's
//            round-49 sheets. Card-scoped on ANY template (v53Changed): a
//            hybrid or twobrid symbol anywhere a pip is read; a Phyrexian
//            symbol in a TEXT (rules, a walker's rows, a saga's rail, a
//            second face's rules); a Phyrexian symbol in a COST only on
//            the 2003 frame's pair (V53_LARGER_COST_TEMPLATES) and on the
//            modal double-faced bodies, whose strip sets the other face's
//            cost as text pips. Every other card is stamped.
//            Production (a fresh anonymous read, 2026-10-12): 7 public
//            cards re-bake — six with a hybrid pip, one with a Phyrexian
//            pip in its text; all 7 change pixels, none its rules size,
//            one a line break — and 856 public cards are stamped (the 7
//            other rows of that read bake byte-identical on main and on
//            this commit); all 129 unlisted cards read on 2026-10-08 are
//            stamped. Private cards cannot be read; any in scope re-bake
//            once. The visual matrix: 340 of 1526 cases change, each with a
//            symbol in scope; three `@large-pips-hd` cases are new.
//            Verification-neutral: no slot, master, size or plate moves.
//   v54    — the station frame on print's band rule (TODO 4.27a, PR 2; the
//            independent check of #543 and owner round 55). `m15station`
//            and `m15stationland` alone, every card on them: the bands of
//            the text box (the same air round every band's text, floors
//            168 / 180 px, 22 px more under a stamped last tier — and the
//            holofoil stamp's keep-out counted, which PR 1's own table left
//            out), a two-digit badge numeral and a wide plate value at
//            print's heights, both 2 px right, the ring and the rim in the
//            printed ring's tone, and the ceiling (the bands never leave
//            the box; the badges give way before any text clips).
//            STATION_BANDS_LAYOUT_VERSION below — the ONE constant. A
//            CORRECTION ("sweep"), never a badge: the frame is not offered
//            to makers and has no tick. Production holds NO card on either
//            template (the frame is reachable only through
//            `?previewFrames=`); the dev database's three seeds re-bake.
//            The visual matrix: 51 of its 52 station cases change, no other
//            case of 1581. No verification scope: neither template has a
//            tick.
//   v55    — the Nyx Constellation frame's rim on its prints (owner Rounds
//            59 / 61). `nyx` alone, every card on it: the rim of the w b r
//            g masters toned onto the M15 family's tones, which THB
//            #258–268 wear once each scan is registered against the same
//            card's regular printing (white 252,254,255 → 244,243,236;
//            black 39,38,36 → 58,56,50; red 239,56,39 → 209,77,53; green
//            0,123,67 → 42,108,69; blue's family tone is MSE's own), and
//            the gold rim onto the gold crown's arm (246,210,98 →
//            233,212,125); scripts/lib/nyx-frame.mjs. The frame's crown
//            bands (nyxcrown/*) are those tones already and are not
//            touched: crown and rim one tone per colour. No slot, size,
//            window or plate moves; blue and colourless are unchanged.
//            NYX_PRINT_TONES_LAYOUT_VERSION below — the ONE constant (other
//            open PRs claim 55 too: renumbered at merge time, first in
//            keeps 55). A
//            CORRECTION ("sweep"), never a badge. Production holds NO card
//            on the template (never ticked; reachable only through
//            `?previewFrames=`), so nothing there re-bakes; the dev
//            database's cards on it do. The visual matrix: the `nyx` cases
//            of w b r g and gold change; no other case. Not
//            verification-neutral (the masters a tick
//            would judge change) — the frame has no tick.
//   v56    — the Universes Beyond triangle as printed (TODO 4.25 follow-up,
//            owner Round 57 decision 2). On `m15ub`, `m15ubartifact` and
//            `m15ubland` alone: `frame_style.stamp: "auto"` stamps EVERY
//            rarity (it stamped a rare or a mythic), the triangle of a
//            common or an uncommon is print's flat matte grey (95, 97, 96)
//            and the hologram of a rare or a mythic is toned to print's
//            level (a mean luminance of 151 in the bake where ours read 209; print 148) — 64
//            prints read 2026-10-14. UB_STAMP_TONES_LAYOUT_VERSION below —
//            the ONE constant. A CORRECTION ("sweep"), never a badge: the
//            look was wrong against the frame's own print. Card-scoped
//            (v56Changed): a card whose stamp switch is "auto", "oval" or
//            "triangle" and that is no token or emblem — every other card
//            on the three frames is stamped. The frames merged on
//            2026-10-14 and are reached by a pick or an import only, so few
//            stored cards can be in scope; production cannot be read from
//            here (the count shows on /admin/renders once deployed).
//            Verification-neutral: no slot, master, notch or plate moves —
//            only the stamp's own art, which no tick scores — so the ticks
//            the owner is making on these frames stay fresh. The notch and
//            its rules keep-out are unchanged: a card that drew the stamp
//            keeps every line; a common or uncommon on "auto" gains the
//            notch and with it the keep-out its "Always" twin always had.
// ---------------------------------------------------------------------------

/** The Universes Beyond triangle as printed (TODO 4.25 follow-up): "auto"
 *  on every rarity, the matte triangle, the hologram's tone. ITS version
 *  lives here alone — CARD_LAYOUT_VERSION, the template and card scopes and
 *  the rollout below read this constant — so a bump that merges first moves
 *  it in one place. Frozen once it ships. */
export const UB_STAMP_TONES_LAYOUT_VERSION = 56;
export const UB_STAMP_TONES_TEMPLATES: readonly string[] = ["m15ub", "m15ubartifact", "m15ubland"];
//   v57    — the see-through colourless Universes Beyond spell frame (TODO
//            4.25 follow-up, owner Round 57 decision 3): `m15ub/c` was the
//            pack's artifact frame, borrowed (opaque); it is now print's
//            see-through frame (ACR #1, FIN #2, WHO #9) — m15/c's geometry
//            and alpha with the Universes Beyond paper — drawn with the art
//            under the frame (underFrameArt for "c", as m15), its own
//            colourless crown (`m15ubcrown/c`) and a white-rimmed notch
//            (`m15ubholostamp/c`). UB_SEE_THROUGH_C_LAYOUT_VERSION below —
//            the ONE constant. An ADDITION in all but name: `m15ub/c` was
//            never ticked and is offered nowhere (no stored card can be on
//            it but an admin's `?previewFrames=` save); the visual gate
//            records the master swap as a bump, so it is one, "sweep",
//            never a badge — as v41 was. Card-scoped (v57Changed): a card on
//            `m15ub` whose frame master is colourless; every other card on
//            the three frames bakes byte-identical. Verification-neutral: it
//            changes only the one combo no tick holds, and the owner's ticks
//            on the other colours of the frame stay fresh. (Taken as v55
//            in the PR, then v56; v55 went to the Nyx Constellation
//            correction and v56 to the triangle's tones, #558, first in.)
//   v58    — the extended-art and textless frames re-sourced from Card
//            Conjurer (TODO 4.7 / 4.35 / 4.42; owner Q6 2026-10-13).
//            `extendedart`, `m15textless` and `m15textlessland`, every card
//            on them: the masters (CC 'Extended Art Frames', CC 'Magic Fest
//            Promos'; the MSE masters leave git) and the slots that ride
//            them — extendedart takes the m15 entry's slots (cost lift, type
//            baseline, print margins, brand mark), CC's art window to the
//            side edges, white type ink, the colourless artifact's silver
//            master and the see-through colourless master's art under it;
//            its crown band's slot moves 10 px up onto CC's bounds. The
//            textless pair prints no type line and no rules (`textless`),
//            a white name on the dark title bar and CC's art window.
//            CC_RESOURCE_LAYOUT_VERSION below — the ONE constant (taken as
//            v56 in the PR; v56 went to the triangle's tones, #558, and v57
//            to the see-through colourless frame, #559, first in). A CORRECTION ("sweep"), never a badge: none of
//            the three is ticked in any colour, so no tick goes stale. The
//            dev database holds one card on them (a private extendedart
//            test card); production cannot be read from here.
// ---------------------------------------------------------------------------

/** The see-through colourless Universes Beyond spell frame (TODO 4.25
 *  follow-up): `m15ub` cards that paint the colourless master. ITS version
 *  lives here alone — CARD_LAYOUT_VERSION, the template and card scopes,
 *  the rollout and the verification list read this constant — so a bump
 *  that merges first moves it in one place. Frozen once it ships. */
export const UB_SEE_THROUGH_C_LAYOUT_VERSION = 57;
export const UB_SEE_THROUGH_C_TEMPLATES: readonly string[] = ["m15ub"];
//   v59    — the 2014–19 arch token on its prints, the rest of the match
//            (TODO 4.53, after 4.49's v34). On `m15token`, `m15tokentext`,
//            `m15tokenartifact` and `m15tokenartifacttext`, every card:
//            (c) the name GOLD (#fde367, CC's; the 49 prints' ink median
//            254,222,102) in small caps synthesized from Beleren Bold
//            (TextSlot.smallCaps — capitals at 90 px, lower-case letters
//            as capitals at 0.78, tracking 0.047 em, kerned; no font file is
//            added: Beleren Small Caps stays parked with 4.8e) on the
//            prints' baseline (192.5 px), where it was light Beleren Bold
//            at 80 px; (e) the art slot onto the prints' window — the
//            window + 7.6's overscan (114–1386 × 261–1707 px; the see-
//            through `c` and the coloured artifact dresses 110–1390 ×
//            257–1711; the text box ends 300 px higher), where it was
//            6.5 / 12 / 87 × 69.4, 17 px wider each side, which drew
//            every picture 2.7 % larger than print. Strikes 4.53 (e) from
//            ART_WINDOW_KNOWN_FAILURES (the artifact dress's flush bottom).
//            TOKEN_ARCH_PRINT_LAYOUT_VERSION below — the ONE constant (v58
//            is #566's extended-art re-source, merged first; another bump
//            merging before this one renumbers it: this constant, the
//            test's `V` and the docs move together). A CORRECTION ("sweep"), never a badge: the look
//            was wrong against the frame's own print (docs/FRAMES.md
//            "Additions vs corrections"). Template-scoped: every card on
//            the four frames re-bakes (every card draws a name; the empty
//            art box moves with the slot), every other template bakes
//            byte-identical. NOT verification-neutral: the name and the
//            art slot are what a tick judges, so the arch tokens' ticks go
//            stale and are re-made once (4.53 "Rollout": as 4.49's did).
// ---------------------------------------------------------------------------

/** The 2014–19 arch token on its prints (TODO 4.53): the gold small-caps
 *  name and the art slot on the window. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. Frozen
 *  once it ships. */
export const TOKEN_ARCH_PRINT_LAYOUT_VERSION = 59;
export const TOKEN_ARCH_PRINT_TEMPLATES: readonly string[] = [
  "m15token",
  "m15tokentext",
  "m15tokenartifact",
  "m15tokenartifacttext",
];
//   v60    — the planeswalker's cost row and name on its prints (the walker
//            showcase read, owner-approved 2026-10-21). On `m15pw`,
//            `m15borderlesspw` and `m15borderlesspwtall` alone (the two
//            borderless profiles spread M15PW's title and costDy): the pips
//            4 HD px up (costDy 0.004 → 2/1500: centre 132.0 → 128.0 px;
//            every walker print since 2023 centres them at 127.3–127.7, the
//            earlier ones mostly 124.7–127.6) and the name's text 4 HD px up
//            with them (title dy −4/1500: baseline ~161 → ~157, capitals
//            101 → 97; print ~156–158 / ~97–100). No rect, size, disc,
//            master or plate moves. WALKER_COST_ROW_LAYOUT_VERSION below —
//            the ONE constant (another open PR, the M15 family's cost row
//            (3.34), takes a number too: whichever merges second renumbers,
//            this constant, the test's `V` and the docs together). A
//            CORRECTION ("sweep"), never a badge: the look was wrong against
//            the frame's own prints. Template-scoped: every card on the three
//            re-bakes (every card draws a name), every other template bakes
//            byte-identical. Verification-neutral (as v32 moved m15pw's cost
//            box and v36 its symbol box and stayed neutral): the owner signs
//            the move off on the before / after sheet, and production's
//            m15pw ticks stay fresh.
// ---------------------------------------------------------------------------

/** The planeswalker's cost row and name on its prints: every card on the
 *  three walker templates. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table, the rollout and the verification
 *  list read this constant — so a bump that merges first moves it in one
 *  place. Frozen once it ships. */
export const WALKER_COST_ROW_LAYOUT_VERSION = 60;
export const WALKER_COST_ROW_TEMPLATES: readonly string[] = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"];
//   v61    — the cost row as CURRENT print draws it (the 2023 pip move +
//            TODO 3.34, owner 2026-10-22: "match current cards"). On the 36
//            templates that drew the Card Conjurer M15 lift (every profile
//            spreading template-layout's CC_M15_COST): the discs 70 px (73),
//            so the pitch 78 (82) and a large pip 84 (88); their centre 5 px
//            LOWER, on 157.0 px at HD (152.0 before; June-2023+ prints sit
//            4.6 below the old row, 2014–April 2023 prints ~1 below), and
//            the row's right end 2 px further right (costDx). And on the
//            three walker templates (owner 2026-10-22): the same 70 px disc,
//            78 pitch and 84 large pip, the row's end 4 px further right
//            (their print's last disc), their place (#597's, centre 128)
//            untouched. COST_ROW_PRINT_TEMPLATES, 39. Measured on 338
//            Scryfall PNGs against our own bakes of the same names and costs
//            (docs/FRAMES.md "The cost row as printed since 2023"). Flip,
//            aftermath, the old frames and the MSE-framed showcases (nyx,
//            fullart, expeditionland, lotr, tarkir…: TODO 4.11) keep
//            theirs. COST_ROW_PRINT_LAYOUT_VERSION below — the ONE
//            constant (taken as v60 in the PR; v60 went to the walker cost
//            row, #597, first in). A CORRECTION ("sweep"), never a badge, after the
//            owner's before / after sheet. Card-scoped (v61Changed): a card
//            on the 39 that DRAWS a cost — its front's, or the back's of a
//            double-faced body (a modal back prints one) — and with it every
//            name beside a cost, whose room the narrower row widens; a card
//            with no cost bakes byte-identical. Verification-neutral (owner
//            2026-10-22, as v32 / v36 / v60): no slot, master or plate moves
//            — the discs inside the title band and cost box a tick verified;
//            the owner signs the row off on the before / after sheet, and
//            every tick stays fresh.
//   v62    — the Lord of the Rings scroll showcase re-sourced from Card
//            Conjurer (TODO 4.11, showcase rebuild wave 1). `lotrscroll`,
//            every card on it: the masters (CC 'Scroll', 2010 px, downscaled
//            once; the 646 px MSE drawing leaves git) with the printed black
//            border (4.35: it baked a #101015 ring) and the round card
//            corner the importer cuts; the colourless artifact's light-blue
//            master `a`, `c` the brown land frame; the pack's scroll P/T
//            plates; and the slots that ride them — the M15 pack's text
//            layout (the M15-era family's sizes, `fit: "measured"` names,
//            the CC M15 cost row: 70 px discs, 78 pitch, the row ending at
//            1385), the name 4 px left of M15's, the masters' art window.
//            LOTR_SCROLL_LAYOUT_VERSION below — the ONE constant (taken as
//            v63 at PR time; the Expedition and Zendikar Rising re-sources
//            take one each, and whichever merges first moves this constant,
//            the test's `V` and the docs together). A CORRECTION ("sweep"),
//            never a badge: the look was wrong against its own prints and
//            no colour is ticked, so no tick goes stale. The crown band, the
//            triangle stamp's notch and the collector line are ADDITIONS a
//            card switches on (no stored card names them).
//   v65    — the Lord of the Rings RING showcase re-sourced from Card
//            Conjurer (TODO 4.11, showcase rebuild wave 1). `lotr`, every
//            card on it: the masters (CC 'Ring', 1500 px native; the 646 px
//            MSE drawing leaves git) with the frame field to the top and
//            side edges and the black border's shoulders (7.7's `design`
//            edges; 4.35's transparent band is gone), the round window on
//            the pack's own art bounds; the colourless artifact's master
//            `a`, `c` the brown land frame; the pack's P/T plates; and the
//            slots that ride them — the M15 pack's text layout (the M15-era
//            family's sizes, `fit: "measured"` names, the CC M15 cost row:
//            70 px discs, 78 pitch) on the pack's title bar, white name and
//            type line; its text-box paper (and the r / g field) toned
//            onto the prints (owner 2026-10-22; its geometry kept as drawn).
//            LOTR_RING_LAYOUT_VERSION below — the ONE constant (v65: the
//            Zendikar Rising hedron took v63, #603, and the Expedition
//            lands take v64, #602, merged first). A CORRECTION ("sweep"), never a badge:
//            no colour is ticked. The crown band, the triangle stamp's notch
//            and the collector line are ADDITIONS a card switches on.
//   v67    — the Multiverse Legends TARKIR "Dragon Wing" showcase re-sourced
//            from Card Conjurer (TODO 4.11). `tarkirdragon`, every card on
//            it: the masters (CC 'Tarkir', "Tarkir Sketch (MOM)", 1500 px
//            native; the 646 px MSE drawing leaves git) with the printed
//            black border all round (4.35's #101015 ring is gone), the
//            colourless card on the pack's artifact frame, the w and u wings,
//            the text box and the w plate's ends toned onto MUL #1 / #60 (the
//            ring's rule: ≥ 9 levels off), the art slot on the pack's window, the
//            pack's P/T plates; and the slots that ride them — the M15
//            pack's text layout (the M15-era family's sizes, `fit:
//            "measured"` names, the CC M15 cost row) laid on the pack's own
//            bars as the prints lay it on theirs: the name and cost row 7 px
//            up, the name 2 px and the type band 5 px left, the type band
//            (its line and set symbol) 4.5 px up, white rules on a box that
//            ends at 1911 px, the P/T where print sets it on the plate (1.2
//            px above M15's box); M15's footer, which the MSE profile lacked. The
//            two-colour split wings stay. TARKIR_DRAGON_LAYOUT_VERSION below
//            — the ONE constant (taken as v67 at PR time: v65 is the Lord of
//            the Rings ring's, #607, and v66 the Theros constellation's
//            text, #609 — whichever merges later renumbers its constant, its
//            test's `V` and its docs together; a number skipped would leave a
//            version with no scope, which re-bakes every card). A CORRECTION
//            ("sweep"), never a badge: no colour is ticked. The crown band,
//            the oval stamp's notch and the collector line are ADDITIONS a
//            card switches on.
//   v68    — the Tarkir: Dragonstorm showcases on their MSE masters (TODO
//            4.11 / 4.35, the MSE-only showcase step). `tarkirdraconic` and
//            `tarkirghostfire`, every card on them: the black border MSE
//            paints at render time painted UNDER each master
//            (scripts/lib/mse-showcase-borders.mjs: the draconic's band below
//            and beside its dragons, the ghostfire's 77–79 px ring and footer
//            — 4.35's #101015 band and ring are gone); the draconic on M15's
//            slots at the M15-era family's sizes (`fit: "measured"`, the CC
//            M15 cost row: 70 px discs where it drew 57 — print 70.4 —, the
//            type line 2 px under the CC M15 baseline on MSE's lower type
//            bar) and its art slot on the master's window (the dragons'
//            gaps showed the root's #101015 68–84 px past the old slot); the
//            ghostfire's own slots at the family's sizes (its name and type
//            line `fit: "measured"`, the 70 px disc, the type line 2 px up)
//            and its art slot inside the ring. TARKIR_MSE_LAYOUT_VERSION
//            below — the ONE constant (taken as v68 at PR time: v67 is the
//            MUL Tarkir dragon wings', #610). A CORRECTION ("sweep"), never a
//            badge: no colour of either frame is ticked. The draconic's oval
//            stamp notch and both frames' collector line are ADDITIONS a card
//            switches on.
//   v69    — the Avatar elemental and Bloomburrow woodland showcases on
//            their MSE masters (TODO 4.11 / 4.35, the MSE-only showcase step,
//            PR 2). `avatar` and `bloomburrow`, every card on them: what MSE
//            paints at render time built into the masters
//            (scripts/build-showcase-frames.mjs, scripts/lib/mse-showcase-
//            borders.mjs) — the Avatar's ornate title bar (every print wears
//            it; the masters had none) and black footer, the woodland's
//            footer in the colour's own tone (4.35's transparent bottom band
//            is gone); the Avatar's colourless key on MSE's silver artifact
//            drawing (every colourless print is an artifact); MSE's P/T
//            boxes; and the M15 text layout both print — the name moved off
//            the type bar to the title bar, M15's slots at the M15-era
//            family's sizes (`fit: "measured"`, the CC M15 cost row: 70 px
//            discs where they drew 51), white name and type ink — with their
//            art slots on their windows (to the top and side edges / to the
//            side edges). AVATAR_BLOOMBURROW_LAYOUT_VERSION below — the ONE
//            constant (taken as v69 at PR time: v68 is the Tarkir:
//            Dragonstorm pair's, #613). A CORRECTION ("sweep"), never a
//            badge: no colour of either frame is ticked. The woodland's crown
//            band and oval stamp notch and both frames' collector line are
//            ADDITIONS a card switches on.
//   v70 — the Bloomburrow anime showcase (BLB #343–355) on ONE MSE master
//            in print's look (TODO 4.11 / 4.35; scripts/build-showcase-
//            frames.mjs `layered`, the numbers in scripts/lib/mse-showcase-
//            borders.mjs ANIME_*): MSE's recolour template's flat red
//            strokes in print's flat tone (35,31,12, the raw median of the
//            registered scans) with its copper rim on their upper edges, the dark slate name and text boxes MSE draws
//            at render (the masters had none) at print's opacity (0.78 /
//            0.80), the footer through MSE's border mask in print's own tone
//            (15,20,16) and the P/T box's outline as a plate; its own layout
//            measured per scan on M15's slots at the family's sizes (the
//            name 25 px up, the CC M15 disc on print's row, the rules in
//            print's rect, white ink) and full-bleed art (the slot was inset
//            2.5 / 3.5 / 93 × 92 with a #101015 ring). ANIME_LAYOUT_VERSION
//            below — the ONE constant (taken as v70 at PR time: v69 is the
//            Avatar / woodland pair's, #615). A CORRECTION ("sweep"), never
//            a badge: no colour is ticked. The crown, the oval stamp notch
//            and the collector line are ADDITIONS a card switches on.
//   v71 — flavour text's upright spans (owner 2026-10-28): Scryfall marks
//            the words a card prints ROMAN inside its italic flavour with
//            `*…*` ("—*Heroics: A Book of Fables*", "Are *we* the wrong
//            sort of people?") and both renderers drew the stars. The rules
//            layout now sets a balanced pair's words upright, measured in
//            the roman face, and never draws its stars
//            (lib/cards/flavor-markup.ts, rules-layout.ts flavorRuns). The
//            stored text keeps the markup: no migration. Any template, a
//            card scope alone (flavorMarkupChanged): a card whose flavour —
//            or its back face's — holds a balanced pair; every other card
//            bakes byte-identical (a line with no span is the runs it always
//            was). FLAVOR_MARKUP_LAYOUT_VERSION below — the ONE constant
//            (taken as v71 at PR time: v70 is the Bloomburrow anime's,
//            #616). A CORRECTION ("sweep"), never a badge: the stars were
//            never the look of any print. Verification-neutral: no slot,
//            master or plate moves, and a reference's compare render
//            changes only in its flavour's words.
//   v72 — the display face's collision-guard kerns (2026-10-28): Beleren
//            Bold kerns 21 pairs APART where the ink would touch (K→y
//            +0.25 em, R→j +0.33 em, f→l +0.14 em, f→i +0.09 em…) and both
//            renderers apply it, so "Kylox" baked as "K ylox" and
//            "Snuffler" as "Snuff ler"; every print sets those pairs tight.
//            The committed font carries their positive kerns at 0
//            (lib/cards/display-kerning.ts, scripts/fix-beleren-kerning.mjs;
//            the metric tables regenerated) — every other pair, every
//            glyph and every advance as before. Any template, a card scope
//            alone (kerningGuardsChanged): a card whose name, nickname, type
//            words or artist credit — or its back face's — holds a pair;
//            every other card bakes byte-identical. DISPLAY_KERNING_LAYOUT_
//            VERSION below — the ONE constant (taken as v72 at PR time: v71
//            is flavour's upright spans, #625). A CORRECTION ("sweep"),
//            never a badge: the gap was never the look of any print.
//            Verification-neutral: no slot, master or plate moves; only the
//            letters of those pairs close up.
//   v73 — two frame corrections against their own prints, in one bump
//            (owner 2026-10-28): (a) the adventure's LEFT page's paper
//            toned onto print (TODO 4.26a) — Card Conjurer's masters painted
//            it 30–54 levels a channel darker than every print, on every
//            colour; the paper inside `bookLeft`, below the type bar and
//            between the page's outlines, toned per key to the raw scan
//            medians (scripts/lib/cc-frames.mjs ADVENTURE_PAPER_TONES), the
//            page pieces re-cut from the new masters; `adventure/c` (no
//            print) and every bar unchanged, so Prepare's masters — whose
//            page bars are read from these — rebuild byte for byte. (b) The
//            Nyx Constellation's lower half on print (TODO 4.17f) — the
//            masters re-sourced from Card Conjurer's 'Nyx Showcase' into the
//            frames bucket (they leave public/frames/nyx), v37's darkness
//            and v55's rim kept as recipe steps, the type band 4 px up with
//            its bar (NYX_TYPE_DOWN_PX 10 → 6). ADVENTURE_NYX_LAYOUT_VERSION
//            below — the ONE constant (taken as v73 at merge time: v72 is
//            #626's). A CORRECTION ("sweep"), never a badge.
//            Verification: the adventure's ticks stay fresh (no slot moves:
//            the masters' paper only — the owner signs the sheet); `nyx`'s
//            would go stale (its type slot moves) — none exists.
//   v74 — rendering corrections, round 1 (owner 2026-10-28: ONE bump, ONE
//            before / after sheet, ONE card-scoped sweep — the union of each
//            part's own scope, v74Changed). RENDERING_CORRECTIONS_1_LAYOUT_
//            VERSION below — the ONE constant (taken as v74 at PR time: v72
//            is #626's, Beleren's kerns; v73 is #631's). A CORRECTION ("sweep"), never a
//            badge. The parts:
//            * 3.19 the flavour bar as printed: ≈ 0.2 % of the card's height
//              (4 HD px, 2 at 750; it was 1 px at every target — a quarter
//              of the preview's share of the card in the HD bake), 96 % of
//              the column, centred, its ends faded (lib/cards/flavor-bar.ts:
//              one SVG for both renderers), on the old hairline's centre
//              line — no flavour line moves. A card that draws rules and
//              flavour text (v74FlavorBarChanged).
//            * 3.16 modal bullets: a "•" mode hangs its wrapped lines where
//              its first word starts and sits the prints' bullet gap (12 px)
//              below the line before it, not an ability's 24 (DTK #224, STX,
//              MH3 #11); the fit counts both. Spree's "+" modes stay as they
//              are (OTJ #125 hangs nothing). A card with a bullet mode
//              (v74BulletModesChanged).
//            * 3.22 the land frames' title band ends at M15's 92.2 %W: m15land
//              83.8 % (it kept 77.5 when its left edge moved to 8.4), the
//              snow land 83.1, and the three frames that take M15LAND's band
//              (extendedartland, m15stationland, m15ubland). A card on them
//              whose name the old band shrank or cut
//              (v74TitleBandChanged). The band is a SLOT: those five
//              templates' ticks are re-verified (VERIFICATION_TEMPLATE_
//              SCOPES).
//            * 3.25 / 3.5 shadows in card-width px (cardPx: 1 px at 750, 2 at
//              HD — the bake drew them at half the preview's share of the
//              card) and the four-way outline (OUTLINE_SHADOW: the walkers'
//              starting loyalty, tarkirghostfire's name, type line and P/T)
//              drawn as copies of its text, where the bake kept only the
//              outline's last layer (a one-sided up-left shadow). A card on
//              those frames, or on adventure / prepare / fullart / nyx
//              (v74ShadowsChanged).
//   v75 — the walker's loyalty badges on print (TODO 4.19's badge rail,
//            owner 2026-10-28) and the long name at the 750 px bake (3.37
//            (d)). WALKER_BADGES_LAYOUT_VERSION below — the ONE constant.
//            A CORRECTION ("sweep"), never a badge. The parts:
//            * the badges where 13 printings put them
//              (lib/cards/loyalty-rows.ts LOYALTY_BADGE_PRINT): the black
//              face at x 89–218 straddling the frame's edge (it was a
//              106 × 69 px badge inside the rules box at x 146–252), each
//              shape's height and its place on its row as printed, the
//              numeral in Beleren at 62 px with the long minus, the colon
//              after it, a static ability's text at x 208 (it kept the
//              ability margin, 275); a row with a badge is never shorter
//              than the badge. A planeswalker that draws ability rows on
//              the three walker bodies (v75WalkerRowsChanged). The rail is
//              a SLOT: their ticks are re-verified.
//            * 3.37 (d): a measured line its fit shrinks is set, at the
//              750 px bake, at the stored HD bake's px ÷ 2 — the preview's
//              size. No stored bake is 750 px, so it re-bakes nothing
//              (LIVE_RENDER_SCOPES: the visual matrix's 750 px cases only).
//   v76 — the card owner's own mana symbols (beta tool `custom-symbols`,
//            migration 0193; owner 2026-11-09): `{*CODE}` in a cost or a
//            rules-style text draws the owner's symbol's picture at a plain
//            pip's size and place, or — a code the owner has no symbol by —
//            a placeholder, a plain colourless disc with the pip's shadow.
//            Until v76 the tokenizer read it as an unknown symbol and
//            neither renderer drew anything there. Any template, a card
//            scope alone (customSymbolsChanged): a card whose cost, rules
//            text, rows or back face names `{*CODE}` — or whose name or
//            nickname does (a `~` draws it into the rules); every other card
//            bakes byte-identical. CUSTOM_SYMBOLS_LAYOUT_VERSION below — the ONE
//            constant. "sweep" in the table — no badge — for a scope with no
//            public or unlisted card in it at merge (owner 2026-11-09: no
//            existing card changes); a private one that names a code is
//            re-baked by the platform to draw what its text says.
//            Verification-neutral: no slot, master or plate moves.
//   v77 — the pipglyph.com mark on split and battle where print sets the
//            legal line (owner 2026-11-30): down the LEFT border, turned
//            with the card like the artist credit beside it, in the column
//            of the collector line's first line — its baseline 102.5 px
//            from the left edge, its end 1403 px down (the prints'
//            "™ & © … Wizards of the Coast": 1395–1401 px; MH2 #123, MOM
//            #149) — where it lay flat in the bottom border (split: right
//            3.5 %, bottom 0.57 %; battle: right 11 %, bottom 0.47 %).
//            `copyrightSlot: LANDSCAPE_COPYRIGHT` (CopyrightSlot.turn) on
//            both, so a paid clean download's footer text moves there too
//            (it followed the artist name down the border; now cut at the
//            prints' © line's 500 px). The turned artist credit's band ends
//            24 px before the slot can start (879.1 px; it ran to 1402.5),
//            so a long credit is cut there, never beside the mark; a credit
//            that fits draws as before. A CORRECTION
//            ("sweep"), never a badge; template-scoped to the two
//            (V77_LANDSCAPE_TEMPLATES): every stored bake on them carries
//            the mark. Verification-neutral: no slot, master, plate or text
//            box moves — the mark is PipGlyph's, not the frame's.
//            LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION below — the ONE constant.
//   v78 — the MH2 sketch walker's own loyalty-cost badges (TODO 4.5b b3 /
//            4.67 follow-up, the owner's #866 answers, 2026-12-05): print's
//            WHITE badges with black digits (`mh2sketchpw/loyalty{up,down,
//            naught}`, loyaltyRows.badgeSet) where the frame drew the M15
//            set's dark ones. Template-scoped to `mh2sketchpw`
//            (V78_MH2_SKETCH_WALKER_TEMPLATES); every other walker bakes
//            byte-identical (no badgeSet: the M15 set). "sweep", never a
//            badge — and it re-bakes NOTHING: the frame's colours were never
//            ticked before this version merged (the owner ticks it after),
//            and an unticked frame saves no card (the save's verification
//            gate), so no stored card is on it. The bump exists because the
//            visual gate holds main's baseline: the 21 sketch-walker cases
//            change hash. Its stamp notch (the same PR) is an addition,
//            opt-in per card. Not verification-neutral: a tick on
//            `mh2sketchpw` is judged at v78 (the badges are its look).
//            MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION below — the ONE constant.
//   v79 — the see-through colourless Case (TODO 4.5e PR 3, owner decision
//            12a and answer 7, 2026-12-06): `case/c` was the class pack's
//            artifact frame standing in (opaque); it is now the SEE-THROUGH
//            frame MKM #1 Case of the Shattered Pact prints
//            (scripts/build-case-see-through.mjs: m15/w → m15/c's transform
//            on class/w), drawn with ONE picture under the whole frame
//            (underFrameArt for "c", artSlot = the rect). An ADDITION in all
//            but name, as v57 was: `case/c` was the stand-in (its reference
//            a documented null until this version). Production ticked it on
//            2026-12-07 at v78 — on the stand-in, with every other Class /
//            Case colour — and holds no public or unlisted Class / Case card
//            at merge (private ones: the owner's to say). The visual gate
//            records the master swap as a bump, so it is one: "sweep", never
//            a badge, template-scoped to `case`
//            (V79_CASE_SEE_THROUGH_TEMPLATES) and card-scoped (v79Changed):
//            a card that paints the colourless master is re-baked onto the
//            see-through frame; every other Case colour bakes
//            byte-identical. Verification: neutral for every other Case
//            colour; `case/c` is judged AT v79 — a tick from before verified
//            the stand-in, so it is stale and publishes nothing until the
//            row is ticked again (lib/cards/frame-verification-state.ts
//            REPLACED_COLORLESS_MASTER_SINCE, the way 5.11a judged the modal
//            bodies' see-through `c`).
//            CASE_SEE_THROUGH_C_LAYOUT_VERSION below — the ONE constant.
//   v80 — the Future Sight frame's follow-ups (TODO 4.15b / 4.15c, #882):
//            the masters of two looks that production had TICKED by eye on
//            their stand-ins (2026-12-07, at v78) change — a CORRECTION of a
//            ticked look, so a bump, "sweep" (the owner signs off the
//            before / after: the PR's sheets), never a badge. Card-scoped
//            (v80Changed) on the two templates (V80_FUTURE_TEMPLATES):
//            (a) a card on `futureland` painting `w` `u` `b` `r` or `g` —
//            the land in ONE colour (FUT #174 Dryad Arbor: the colour's
//            spell master over the land's rock and box) where those keys
//            drew the plain land, and its plate the colour's spell plate
//            where they drew the land's; (b) a COLOURLESS card on `future`
//            that is no artifact — the pack's LILAC see-through frame
//            (FUT #115 Ghostfire), the art one picture under the whole
//            frame, where `c` drew the artifact frame (a colourless
//            artifact paints `a`, the very bytes `c` held: byte-identical).
//            Every other card on the two — the 2007 spell colours, the
//            plain land, `futureland/m` — bakes byte-identical; the textless
//            body (`futuretextless`) and the land's pairs are additions (no
//            stored card is on them). VERIFICATION-NEUTRAL here: the ticks
//            that judged the old looks (`futureland/<w u b r g m>` — `m`
//            publishes the new pairs — and `future/c`'s lilac) go stale by
//            their own rule, lib/cards/future-ticks.ts (a tick before v80
//            publishes nothing of what changed; the 5.11a way), and the
//            other colours' ticks stay fresh.
//            FUTURE_FOLLOWUPS_LAYOUT_VERSION below — the ONE constant.
//   v81 — italic text (owner-approved 2026-12-10, user feedback;
//            lib/cards/text-markup.ts): a `*…*` span SWITCHES its words' style
//            — italic in upright text, upright inside italic text (reminder
//            text, an ability word, the nickname plate's name) — in the rules
//            areas (rules, a walker's / saga's / station's rows, a back's or
//            second part's rules: lib/cards/rules-text.ts) and on the type
//            line's Types words; a name's and the subtypes' styled DISPLAY
//            TWINS (cards.title_markup / printed_subtypes, migration 0219)
//            draw SLANTED on the display face (lib/cards/styled-line.ts) and
//            in MPlantin's italic on a body-face band. Both renderers, at
//            once. Migration 0219 flags every stored card whose rules areas
//            or Types words held a span (`frame_style.markup: "literal"`: its
//            stars print as typed, lib/cards/markup-card.ts
//            withLiteralMarkup); every other card bakes byte-identical (a
//            line with no span is the items / string it always was; the
//            visual gate holds every case still). Card-scoped to the display
//            TWINS alone (italicTextChanged — no stored card has one, the
//            columns are new): never a rules-area span, so the sweep never
//            draws a stored card's stars italic, even on a database 0219 has
//            not reached yet — it re-bakes nothing (it stamps). An ADDITION: "sweep" only for its bookkeeping, never a
//            badge (owner Q4). Verification-neutral: no slot, master or plate
//            moves. ITALIC_TEXT_LAYOUT_VERSION below — the ONE constant.
//   v82 — the dungeon on its prints (TODO 4.86 PR 4, owner decisions Q11 /
//            Q12; lib/cards/dungeon-layout.ts, lib/cards/dungeon-art.ts):
//            (a) the ENTRY LINE — a dungeon text's first line that reads as
//            no room (Undercity's "You can't enter this dungeon unless you
//            …") prints between the name and the map on the stone (CLB #20),
//            the map moved down by its band; (b) ONE-LINE ROOMS — a room the
//            two-line layout gives under two and a half cells sets its name
//            and effect on one line (AFR #20: "Yawning Portal  You gain 1
//            life."); (c) the walls in print's granite (a seeded vector grain
//            in the ONE walls SVG, no new frame object), the keyline band
//            across the top and bottom gaps as print draws it, the outer
//            wall's light edge on its inner side. Template-scoped to
//            `dungeon` (V82_DUNGEON_TEMPLATES): every card on it re-bakes
//            (the walls are on every one); every other template bakes
//            byte-identical. "sweep", never a badge — a correction of our own
//            drawing against the prints, after the owner's before / after
//            sheet. NOT verification-neutral: the walls and the room text
//            are the frame's look, so a dungeon tone ticked before v82 is
//            stale and publishes nothing until it is ticked again.
//            DUNGEON_PRINT_LAYOUT_VERSION below — the ONE constant.
//   v83 — the Room's rims across the doors' seam (TODO 4.27, Room PR 2;
//            owner decision 3): a Room whose two doors paint two DIFFERENT
//            masters (each door in its own colour, TODO 4.26) fades the three
//            rims that run across both doors — the type bar's top rim, the
//            rim between the bar and the band, the rim under the band — from
//            one door's colour into the other's across the gutter, as print
//            does (DSK #227 / #230 / #235), where they switched at the seam
//            (ROOM_RIM_FADE_SLOTS: two pieces per key, `room/rimfade/…`, the
//            fuse bar's mechanism). Template-scoped to `room`
//            (V83_ROOM_TEMPLATES) and card-scoped (v83Changed) to the cards
//            that draw the ramp: every other Room — one colour, or both doors
//            on one master — bakes byte-identical, and so does every other
//            template. "sweep", never a badge — a correction of our own
//            seam against the prints, after the owner's before / after sheet.
//            VERIFICATION-NEUTRAL: no master, slot or plate moves (the ramp
//            is two overlays over the masters' own rims).
//            ROOM_RIM_FADE_LAYOUT_VERSION below — the ONE constant.
//   v84 — the Room's left border without its hairline (TODO 4.27, "Room
//            follow-ups" (a)): every room/<key> master carried a light column
//            down x = 149, rows 72–1270, black on both sides of it — split's
//            own soft edge column of the left body, read unmoved while the
//            body moved 5 px right (scripts/lib/room-2024.mjs
//            ROOM_RECIPE.outerBorder.left 150 → 149, ROOM_HAIRLINE). No
//            printed Room has it (the 51 plain paper printings: the border
//            black to 151–152, the body from 152–157). The seven masters are
//            rebuilt; that ONE column is the only pixel that changes (black
//            now, alpha unchanged; the WebP siblings re-encoded). Template-
//            scoped to `room` (V84_ROOM_TEMPLATES): EVERY card on it re-bakes
//            (the column is in the left border of every key, under every
//            card) — no card scope; the borderless dress (m15borderlessroom),
//            the ramp pieces (room/rimfade) and the stamp's notch
//            (roomholostamp/k) read the room masters but none of that column:
//            rebuilt byte for byte, and every other template bakes
//            byte-identical. "sweep", never a badge — a correction of our own
//            master against the prints, after the owner's before / after
//            sheet. VERIFICATION-NEUTRAL: the frame's look the verifier ticked
//            is unchanged but for one column of the black border no tick
//            judged (owner question; a non-neutral bump would publish no
//            Room until every colour is ticked again).
//            ROOM_HAIRLINE_LAYOUT_VERSION below — the ONE constant.
//   v85 — the Room's door names at print size and its set symbol's dark
//            keyline (TODO 4.27, "Room follow-ups" (c) and (d); owner
//            decision 2026-12-21). (c) Print sets EVERY door name at the
//            full 76 px (the 51 plain paper printings and the ten
//            borderless): ours kept the landscape band's 2 % gap (42 px)
//            before the cost and set ten long names 1–13 % small
//            (Porcelain Gallery {4}{W}{W} 66 px, Restricted Office
//            {2}{W}{W} 67). A door's title band keeps no gap of its own now
//            (ROOM_TITLE `bandGapPct: 0`, read by the fit's room and both
//            renderers' band gap): every printed door name but three is set
//            at 76 px, those three at 71–74 (print's cost row is tighter;
//            ours keeps its shadow, its rounding and the measure's 2 %
//            headroom, so any card name ever printed keeps at least 18.5 px
//            of air before the first disc — print's own least is 20). (d)
//            The set symbol's keyline on the dark bar: print outlines a
//            common's black symbol in white and an uncommon's, a rare's and
//            a mythic's in BLACK (every such Room, plain and borderless);
//            ours was white on all four (FrameProfile.setSymbolKeylineByRarity,
//            ROOM_DARK_KEYLINE_RARITIES, the same 0.05 em ring).
//            Template-scoped to `room` and `m15borderlessroom`
//            (V85_ROOM_TEMPLATES) and card-scoped (v85Changed) to a Room
//            whose door name the fit now sets differently, or whose Keyrune
//            set symbol is an uncommon's, a rare's or a mythic's: every
//            other Room bakes byte-identical, and so does every other
//            template. "sweep", never a badge — a correction of our own fit
//            and keyline against the prints, after the owner's before /
//            after sheet. VERIFICATION-NEUTRAL: no master, slot, plate or
//            text box moves (owner question; the name's size and the
//            keyline's colour are what the sheet signs off).
//            ROOM_DOOR_NAMES_LAYOUT_VERSION below — the ONE constant.
// ---------------------------------------------------------------------------

/** The Lord of the Rings scroll showcase re-sourced from Card Conjurer
 *  (TODO 4.11): every card on `lotrscroll`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. Frozen
 *  once it ships. */
export const LOTR_SCROLL_LAYOUT_VERSION = 62;
export const LOTR_SCROLL_TEMPLATES: readonly string[] = ["lotrscroll"];

/** The Lord of the Rings RING showcase re-sourced from Card Conjurer
 *  (TODO 4.11): every card on `lotr`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. v65: the
 *  Zendikar Rising hedron is v63 (#603) and the Expedition lands v64 (#602,
 *  which merges before this; until it does, v64 is the gap it fills — a
 *  version with no scope re-bakes every card, so this never merges first).
 *  Frozen once it ships. */
export const LOTR_RING_LAYOUT_VERSION = 65;
export const LOTR_RING_TEMPLATES: readonly string[] = ["lotr"];

/** The Multiverse Legends Tarkir "Dragon Wing" showcase re-sourced from Card
 *  Conjurer (TODO 4.11): every card on `tarkirdragon`. ITS version lives
 *  here alone — CARD_LAYOUT_VERSION, the scoped table and the rollout below
 *  read this constant — so a bump that merges first moves it in one place.
 *  v67: v66 is the Theros constellation's text (#609, merged before this).
 *  Frozen once it ships. */
export const TARKIR_DRAGON_LAYOUT_VERSION = 67;
export const TARKIR_DRAGON_TEMPLATES: readonly string[] = ["tarkirdragon"];

/** The Tarkir: Dragonstorm showcases on their MSE masters with the printed
 *  border painted (TODO 4.11 / 4.35): every card on `tarkirdraconic` and
 *  `tarkirghostfire`. ITS version lives here alone — CARD_LAYOUT_VERSION,
 *  the scoped table and the rollout below read this constant — so a bump
 *  that merges first moves it in one place. v68: v67 is the MUL Tarkir
 *  dragon wings' (#610, which merges before this; until it does, v67 is the
 *  gap it fills — a version with no scope re-bakes every card, so this
 *  never merges first). Frozen once it ships. */
export const TARKIR_MSE_LAYOUT_VERSION = 68;
export const TARKIR_MSE_TEMPLATES: readonly string[] = ["tarkirdraconic", "tarkirghostfire"];

/** The Avatar elemental and Bloomburrow woodland showcases on their MSE
 *  masters with what MSE paints at render time built in (TODO 4.11 / 4.35):
 *  every card on `avatar` and `bloomburrow`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. v69: v68 is
 *  the Tarkir: Dragonstorm pair's (#613, which merges before this; until it
 *  does, v68 is the gap it fills — a version with no scope re-bakes every
 *  card, so this never merges first). Frozen once it ships. */
export const AVATAR_BLOOMBURROW_LAYOUT_VERSION = 69;
export const AVATAR_BLOOMBURROW_TEMPLATES: readonly string[] = ["avatar", "bloomburrow"];

/** The Bloomburrow anime showcase on ONE MSE master in print's look (TODO
 *  4.11 / 4.35): every card on `bloomanime`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. v70: v69 is
 *  the Avatar / woodland pair's (#615, which merges before this; until it
 *  does, v69 is the gap it fills — a version with no scope re-bakes every
 *  card, so this never merges first). Frozen once it ships. */
export const ANIME_LAYOUT_VERSION = 70;
export const ANIME_TEMPLATES: readonly string[] = ["bloomanime"];

/** The cost row as current print draws it (the 2023 pip move + TODO 3.34):
 *  the CC-framed M15 family's disc, centre and right end. ITS version lives
 *  here alone — CARD_LAYOUT_VERSION, the scoped tables, the card scope and
 *  the rollout below read this constant — so a bump that merges first moves
 *  it in one place (this constant, the test's `V` and the docs move
 *  together). Frozen once it ships. */
export const COST_ROW_PRINT_LAYOUT_VERSION = 61;
/** v61 — every template whose profile drew CC_M15_COST_DY at v60, and the
 *  three walkers (a test holds it to the profiles while v61 is the latest).
 *  Frozen. */
export const COST_ROW_PRINT_TEMPLATES: readonly string[] = [
  "m15", "m15artifact", "m15vehicle", "m15nyx", "m15station", "m15ub", "m15ubartifact", "m15snow", "m15devoid",
  "m15borderless", "m15borderlessartifact", "m15borderlessland", "m15borderlessstation",
  "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15dfclandback",
  "m15mdfcfront", "m15mdfcback", "m15mdfclandfront", "m15mdfclandback",
  "m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback",
  "saga", "sagadfcfront", "sagadfcback", "adventure", "extendedart", "extendedartland", "extendedartstation",
  "m15textless", "m15textlessland", "prepare",
  "m15pw", "m15borderlesspw", "m15borderlesspwtall",
];
//   v63    — the Zendikar Rising hedron showcase re-sourced from Card
//            Conjurer (TODO 4.11, wave 1; owner-approved 2026-10-22).
//            `fullart`, every card on it: the masters (CC 'Zendikar Rising',
//            1500 native, frames bucket; MSE's 375 px `zendikar` masters
//            leave the repo) and the slots that ride them — the type line on
//            the painted bar (56.4–62.7 %H; it printed at 73.6 %, inside the
//            box) at the 2014–22 prints' baseline, the CC-framed M15 title,
//            rules box, set symbol box (with the prints' white keyline) and
//            plate bounds, the name and type line black on the white key's
//            ivory bars and white with a shadow on the rest, white rules,
//            the pack's P/T plates (black digits on the light w / m / c
//            plates, white on u b r g), the art under the whole frame on
//            CC's art bounds, and the cost row on the prints' (70 px discs,
//            78 pitch, centred 153.6 px: it sat at 165.2 with 72.75 px
//            discs). The crown band, the stamp notch and the collector line
//            arrive with it as ADDITIONS (opt-in per card: a stored card
//            names none of them, so its bake shows none).
//            ZNR_HEDRON_LAYOUT_VERSION below — the ONE constant (taken as
//            v62 in the PR; v62 went to the Lord of the Rings scroll, #604,
//            first in; the Expedition lands' re-source, #602, takes v64
//            after this one — whichever merges later renumbers its
//            constant, its test's `V` and its docs together; a number
//            skipped would leave a version with no scope, which re-bakes
//            every card). A CORRECTION ("sweep"), never a badge: the look was
//            wrong against its own prints and no colour of the frame is
//            ticked, so no tick goes stale (not verification-neutral: the
//            masters a tick would judge change).
// ---------------------------------------------------------------------------

/** The Zendikar Rising hedron showcase re-sourced from Card Conjurer (TODO
 *  4.11, wave 1): every card on `fullart`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. Frozen
 *  once it ships. */
export const ZNR_HEDRON_LAYOUT_VERSION = 63;
export const ZNR_HEDRON_TEMPLATES: readonly string[] = ["fullart"];
//   v64    — the Zendikar Expeditions re-sourced from Card Conjurer (TODO
//            4.11 wave 1, owner-approved 2026-10-21). On `expeditionland`
//            alone, every card on it: the masters (CC 'ZNR Expeditions
//            (2020)', the ZNE look every reference printing wears — the
//            light translucent rules panel and dark ink — where the 375 px
//            MSE masters drew the 2015 BFZ look 4× upscaled, b and g broken;
//            they leave git), the bars RE-CUT onto the prints through flat
//            zones (the name 4 px up, the type bar and everything under it
//            11 px down), and the slots that ride them — the art slot on
//            CC's window + panel (59–1441 × 224–1724 px), the name and the
//            type line in dark ink (the type line on its own band at
//            1805 px), the set symbol in its own box at the prints' right
//            end, the rules box on the panel in dark ink with no backdrop.
//            A two-colour Expedition draws the plain land master `c` (the
//            pinline pairs are TODO 4.11); its colour stays its own. The
//            collector line (4.9b) is declared too: opt-in per card, no
//            stored card draws it. The new 2015 look, `expeditionlandbfz`,
//            is an ADDITION (no card sits on it): not in the scope.
//            EXPEDITION_CC_LAYOUT_VERSION below — the ONE constant (taken as
//            v61 in the PR; v61 went to the M15 family's cost row, #598, v62
//            to the scroll, #604, v63 to Zendikar Rising, #603 — another
//            bump merging first renumbers this constant, the test's `V` and
//            the docs together). The cost
//            row's v61 never touched `expeditionland` (it draws no cost). A
//            CORRECTION ("sweep"), never a badge: the look was
//            wrong against the frame's own prints. Not verification-neutral
//            (the masters a tick judges change), but no colour is ticked,
//            so no tick goes stale.
// ---------------------------------------------------------------------------

/** The Zendikar Expeditions re-sourced from Card Conjurer (TODO 4.11 wave
 *  1): every card on `expeditionland`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. Frozen
 *  once it ships. */
export const EXPEDITION_CC_LAYOUT_VERSION = 64;
export const EXPEDITION_CC_TEMPLATES: readonly string[] = ["expeditionland"];
//   v66    — the Theros constellation showcase's text on its prints (TODO
//            4.11, owner-approved 2026-10-22). `nyx`, every card on it: the
//            cost row on the prints' (70 px discs at the 78 px pitch,
//            centred 8.8 px above the title bar's middle — 152.5 px, drawn
//            on whole px at 750 and HD at 152.0; it sat at 164.1 with
//            72.75 px discs — and ending 1388 px, drawn 1388.5), the name
//            2 px up, the type band (its line and the inline set symbol) 10
//            px down and ending 6 px further left, where THB #258–268 set
//            them on their own bars. No master moves: registered on the same
//            cards' regular printings the title bar is within 1.3 px of
//            print, the "8 px" being the scans' crop (docs/FRAMES.md "The
//            constellation frame's text on its prints").
//            NYX_GEOMETRY_LAYOUT_VERSION below — the ONE constant (taken as
//            v66 at PR time: v65 is the Lord of the Rings ring's, #607 —
//            whichever merges later renumbers its constant, its test's `V`
//            and its docs together; a number skipped would leave a version
//            with no scope, which re-bakes every card). A CORRECTION
//            ("sweep"), never a badge: the text was wrong against the
//            frame's own prints and no colour of the frame is ticked, so no
//            tick goes stale (not verification-neutral: the type slot a tick
//            would judge moves).
// ---------------------------------------------------------------------------

/** The Theros constellation showcase's text on its prints (TODO 4.11):
 *  every card on `nyx`. ITS version lives here alone — CARD_LAYOUT_VERSION,
 *  the scoped table and the rollout below read this constant — so a bump
 *  that merges first moves it in one place. Frozen once it ships. */
export const NYX_GEOMETRY_LAYOUT_VERSION = 66;
export const NYX_GEOMETRY_TEMPLATES: readonly string[] = ["nyx"];

/** The station frame on print's band rule (TODO 4.27a, PR 2): every card
 *  on `m15station` and `m15stationland`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. Frozen
 *  once it ships. */
export const STATION_BANDS_LAYOUT_VERSION = 54;
export const STATION_BANDS_TEMPLATES: readonly string[] = ["m15station", "m15stationland"];

/** The Nyx Constellation frame's rim on its prints (owner Rounds 59 / 61):
 *  every card on `nyx`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped table and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. Frozen
 *  once it ships. */
export const NYX_PRINT_TONES_LAYOUT_VERSION = 55;
export const NYX_PRINT_TONES_TEMPLATES: readonly string[] = ["nyx"];

/** The extended-art and textless frames re-sourced from Card Conjurer (TODO
 *  4.7 / 4.35 / 4.42): every card on `extendedart`, `m15textless` and
 *  `m15textlessland`. ITS version lives here alone — CARD_LAYOUT_VERSION,
 *  the scoped table and the rollout below read this constant — so a bump
 *  that merges first moves it in one place. Frozen once it ships. */
export const CC_RESOURCE_LAYOUT_VERSION = 58;
export const CC_RESOURCE_TEMPLATES: readonly string[] = ["extendedart", "m15textless", "m15textlessland"];

/** The 1993 frame on its prints (TODO 4.10c): every text slot and the
 *  symbols of `agclassic` and `alphaland`. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped tables and the rollout below read this
 *  constant — so a bump that merges first moves it in one place. Frozen
 *  like the lists below once it ships. */
export const ALPHA_1993_LAYOUT_VERSION = 48;
export const ALPHA_1993_TEMPLATES: readonly string[] = ["agclassic", "alphaland"];

/** The 2003 frame's one sweep (TODO 4.10b): the masters of `modern` and
 *  `modernland` and every slot on them. ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the scoped tables and the rollout below read this
 *  constant. Frozen like the lists below: v47 is history. */
export const MODERN_2003_LAYOUT_VERSION = 47;
export const MODERN_2003_TEMPLATES: readonly string[] = ["modern", "modernland"];

/** The 1997 frame rebuilt on the original cards (TODO 4.10a): the masters
 *  of `retro` and `retroland` and every slot on them. ITS version lives
 *  here alone — CARD_LAYOUT_VERSION, the scoped tables and the rollout below
 *  read this constant. Frozen like the lists below: v46 is history. */
export const RETRO_1997_LAYOUT_VERSION = 46;
export const RETRO_1997_TEMPLATES: readonly string[] = ["retro", "retroland"];

/** Five symbols on the prints' drawings and flat rules-text pips (TODO
 *  6.16b, owner round 43): ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the card scope and the rollout below read this
 *  constant. */
export const SYMBOLS_PRINT_LAYOUT_VERSION = 49;

/** The type line in its printed order + the P/T of a land creature (TODO
 *  1.20): ITS version lives here alone — CARD_LAYOUT_VERSION, the card
 *  scope and the rollout below read this constant. */
export const TYPE_LINE_ORDER_LAYOUT_VERSION = 50;

/** The art's zoom about a focal point of exactly 0 (Satori dropped a zero
 *  `transform-origin`): ITS version lives here alone — CARD_LAYOUT_VERSION,
 *  the card scope and the rollout below read this constant. */
export const ART_FOCAL_ZERO_LAYOUT_VERSION = 51;

/** Flavour text's upright `*…*` spans (owner 2026-10-28): ITS version lives
 *  here alone — CARD_LAYOUT_VERSION, the card scope, the verification list
 *  and the rollout below read this constant — so a bump that merges first
 *  moves it in one place (this constant and the test's `V` move together).
 *  v71: v70 is the Bloomburrow anime's (#616). Frozen once it ships. */
export const FLAVOR_MARKUP_LAYOUT_VERSION = 71;

/** The display face's collision-guard kerns at 0 (lib/cards/display-
 *  kerning.ts): ITS version lives here alone — CARD_LAYOUT_VERSION, the card
 *  scope, the verification list and the rollout below read this constant —
 *  so a bump that merges first moves it in one place (this constant and the
 *  test's `V` move together). v72: v71 is flavour's upright spans (#625).
 *  Frozen once it ships. */
export const DISPLAY_KERNING_LAYOUT_VERSION = 72;

/** A name's room before a detached cost of Phyrexian symbols (TODO 6.16d):
 *  ITS version lives here alone — CARD_LAYOUT_VERSION, the template and
 *  card scopes and the rollout below read this constant. */
export const TITLE_ROOM_SCALED_PIPS_LAYOUT_VERSION = 52;
/** v52 — every template that draws its cost in a box of its own
 *  (FrameProfile.costRect, cost not hidden) and so fits the name against
 *  the measured row. Frozen: v52 is history once it ships (a test holds the
 *  list to the profiles while it is the latest). */
export const V52_DETACHED_COST_TEMPLATES: readonly string[] = ["modern", "m15pw", "m15borderlesspw", "m15borderlesspwtall"];

/** The large pips as printed (TODO 3.21, owner round 49): hybrid and
 *  twobrid discs drawn large, the large pip's factor per symbol style and
 *  place. ITS version lives here alone — CARD_LAYOUT_VERSION, the card scope
 *  and the rollout below read this constant. */
export const LARGE_PIPS_LAYOUT_VERSION = 53;
/** v53 — the templates whose symbol style draws a large COST pip at
 *  another factor than v52's ×1.2 ("2003": 85/66). Frozen: v53 is history
 *  once it ships (a test holds the list to the profiles while it is the
 *  latest). */
export const V53_LARGER_COST_TEMPLATES: readonly string[] = ["modern", "modernland"];

/** The adventure's left-page paper and the Nyx Constellation's lower half
 *  on their prints (TODO 4.26a + 4.17f): every card on `adventure` and
 *  `nyx`. ITS version lives here alone — CARD_LAYOUT_VERSION, the scoped
 *  tables and the rollout below read this constant — so a bump that merges
 *  first moves it in one place (this constant, the test's `V` and the docs
 *  move together). v73: v72 is #626's (the display face's kerns) —
 *  never shipped over a gap.
 *  Frozen once it ships. */
export const ADVENTURE_NYX_LAYOUT_VERSION = 73;
export const ADVENTURE_NYX_TEMPLATES: readonly string[] = ["adventure", "nyx"];
/** v73's templates whose SLOTS move (the nyx type band): the ticks it
 *  stales. The adventure's change is its masters' paper — no slot moves. */
export const ADVENTURE_NYX_VERIFICATION_TEMPLATES: readonly string[] = ["nyx"];

/** Rendering corrections, round 1 (TODO 3.5 / 3.16 / 3.19 / 3.22 / 3.25,
 *  owner 2026-10-28): ITS version lives here alone — CARD_LAYOUT_VERSION,
 *  the card scope, the verification list and the rollout below read this
 *  constant — so a bump that merges first moves it in one place (this
 *  constant and the test's `V` move together). v74: v72 is #626's
 *  (Beleren's kerns), v73 #631's. Frozen once it ships. */
export const RENDERING_CORRECTIONS_1_LAYOUT_VERSION = 74;
/** v74's title-band part (TODO 3.22): the templates whose title band is
 *  M15LAND's, and the band's width before v74 (its right edge 85.9 %W on
 *  m15land, 86.6 on the snow land). Frozen with v74. */
export const V74_TITLE_BAND_TEMPLATES: readonly string[] = ["m15land", "m15snowland", "extendedartland", "m15stationland", "m15ubland"];
const V74_OLD_TITLE_BAND_WIDTH_PCT = 77.5;
/** v74's shadow part (TODO 3.25 / 3.5): every template whose profile
 *  declared a px shadow — OUTLINE_SHADOW (the walkers' starting loyalty,
 *  tarkirghostfire's bands and P/T), ADV_SHADOW (the adventure page's name
 *  and type line), SHOWCASE_SHADOW (fullart's, nyx's). Frozen with v74. */
export const V74_SHADOW_TEMPLATES: readonly string[] = [
  "m15pw", "m15borderlesspw", "m15borderlesspwtall", "tarkirghostfire", "adventure", "prepare", "fullart", "nyx",
];
/** …of which the walkers draw it on the starting loyalty alone. */
const V74_LOYALTY_SHADOW_TEMPLATES: readonly string[] = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"];

/** The walker's loyalty badges on print, and the long name at the 750 px
 *  bake (TODO 4.19's badge rail + 3.37 (d), owner 2026-10-28): ITS version
 *  lives here alone — CARD_LAYOUT_VERSION, the scopes, the verification list
 *  and the rollout below read this constant — so a bump that merges first
 *  moves it in one place (this constant and the test's `V` move together).
 *  Frozen once it ships. */
export const WALKER_BADGES_LAYOUT_VERSION = 75;
/** v75's stored part: every walker body that draws ability rows. Frozen
 *  with v75 (a walker body added later is born on the new rail). */
export const V75_WALKER_TEMPLATES: readonly string[] = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"];

/** The card owner's own mana symbols drawn (beta tool `custom-symbols`,
 *  owner 2026-11-09): ITS version lives here alone — CARD_LAYOUT_VERSION,
 *  the card scope and the rollout below read this constant — so a bump that
 *  merges first moves it in one place (this constant and the test's `V`
 *  move together). Frozen once it ships. */
export const CUSTOM_SYMBOLS_LAYOUT_VERSION = 76;

/** The pipglyph.com mark on split and battle in print's legal-line column
 *  (owner 2026-11-30; lib/cards/template-layout.ts LANDSCAPE_COPYRIGHT):
 *  ITS version lives here alone — CARD_LAYOUT_VERSION, the template scope,
 *  the verification list and the rollout below read this constant — so a
 *  bump that merges first moves it in one place (this constant and the
 *  test's `V` move together). Frozen once it ships. */
export const LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION = 77;
/** v77's templates: EVERY card on them re-bakes (every stored bake carries
 *  the mark). Frozen with v77. */
export const V77_LANDSCAPE_TEMPLATES: readonly string[] = ["split", "battle"];

/** The MH2 sketch walker's own white loyalty badges (TODO 4.5b b3 / 4.67
 *  follow-up, owner 2026-12-05): ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the template scope and the rollout below read this
 *  constant — so a bump that merges first moves it in one place (this
 *  constant and the test's `V` move together). Frozen once it ships. */
export const MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION = 78;
/** v78's template: every card on it — none at merge (the frame was never
 *  ticked: an unticked frame saves no card). Frozen with v78. */
export const V78_MH2_SKETCH_WALKER_TEMPLATES: readonly string[] = ["mh2sketchpw"];

/** The see-through colourless Case (TODO 4.5e PR 3): `case` cards that
 *  paint the colourless master — none public or unlisted on production at
 *  merge (`case/c` was ticked at v78, on the stand-in: that tick publishes
 *  nothing at v79, frame-verification-state.ts).
 *  ITS version lives here alone — CARD_LAYOUT_VERSION, the scopes, the
 *  verification list and the rollout below read this constant — so a bump
 *  that merges first moves it in one place (this constant and the test's
 *  `V` move together). Frozen once it ships. */
export const CASE_SEE_THROUGH_C_LAYOUT_VERSION = 79;
/** v79's template. Frozen with v79. */
export const V79_CASE_SEE_THROUGH_TEMPLATES: readonly string[] = ["case"];

/** The Future Sight frame's follow-ups (TODO 4.15b / 4.15c, #882): ITS
 *  version lives here alone — CARD_LAYOUT_VERSION, the template and card
 *  scopes, the rollout, the verification list and the tick rules
 *  (lib/cards/future-ticks.ts) read this constant — so a bump that merges
 *  first moves it in one place (this constant and the test's `V` move
 *  together). Frozen once it ships. */
export const FUTURE_FOLLOWUPS_LAYOUT_VERSION = 80;
/** v80's templates, card-scoped by v80Changed. Frozen with v80. */
export const V80_FUTURE_TEMPLATES: readonly string[] = ["future", "futureland"];

/** Italic text (`*…*`, lib/cards/text-markup.ts; owner-approved 2026-12-10):
 *  ITS version lives here alone — CARD_LAYOUT_VERSION, the card scope, the
 *  rollout and the verification list read this constant — so a bump that
 *  merges first moves it in one place (this constant and the test's `V` move
 *  together). Frozen once it ships. */
export const ITALIC_TEXT_LAYOUT_VERSION = 81;

/** The dungeon on its prints (TODO 4.86 PR 4: the entry line, one-line
 *  rooms, the walls' granite and gaps): ITS version lives here alone —
 *  CARD_LAYOUT_VERSION, the template scope and the rollout below read this
 *  constant — so a bump that merges first moves it in one place (this
 *  constant and the test's `V` move together). Frozen once it ships. */
export const DUNGEON_PRINT_LAYOUT_VERSION = 82;
/** v82's template: every card on it. Frozen with v82. */
export const V82_DUNGEON_TEMPLATES: readonly string[] = ["dungeon"];

/** The Room's rims ramped across the doors' seam (TODO 4.27, Room PR 2):
 *  ITS version lives here alone — CARD_LAYOUT_VERSION, the template and
 *  card scopes, the rollout and the verification list read this constant —
 *  so a bump that merges first moves it in one place (this constant and the
 *  test's `V` move together). Frozen once it ships. */
export const ROOM_RIM_FADE_LAYOUT_VERSION = 83;
/** v83's template, card-scoped by v83Changed. Frozen with v83. */
export const V83_ROOM_TEMPLATES: readonly string[] = ["room"];

/** The Room's left border without its hairline (TODO 4.27, "Room
 *  follow-ups" (a)): ITS version lives here alone — CARD_LAYOUT_VERSION, the
 *  template scope, the rollout and the verification list read this constant
 *  — so a bump that merges first moves it in one place (this constant and
 *  the test's `V` move together). Frozen once it ships. */
export const ROOM_HAIRLINE_LAYOUT_VERSION = 84;
/** v84's template: every card on it. Frozen with v84. */
export const V84_ROOM_TEMPLATES: readonly string[] = ["room"];

/** The Room's door names at print size and its set symbol's dark keyline
 *  (TODO 4.27, "Room follow-ups" (c) and (d)): ITS version lives here alone
 *  — CARD_LAYOUT_VERSION, the template and card scopes, the rollout and the
 *  verification list read this constant — so a bump that merges first moves
 *  it in one place (this constant and the test's `V` move together). Frozen
 *  once it ships. */
export const ROOM_DOOR_NAMES_LAYOUT_VERSION = 85;
/** v85's templates — the plain Room and its borderless dress, which shares
 *  its door names' slot and its keyline — card-scoped by v85Changed. Frozen
 *  with v85. */
export const V85_ROOM_TEMPLATES: readonly string[] = ["room", "m15borderlessroom"];

export const CARD_LAYOUT_VERSION = ROOM_DOOR_NAMES_LAYOUT_VERSION;

/** The first layout whose stored bakes are ROUND (v31, TODO 3.26). An older
 *  stamp — or a null one, whose bake may predate it — is a square bake with
 *  the frame's corner as it was (lib/og/card-social.tsx keeps its old clip
 *  for those until the sweep re-bakes them). */
export const ROUND_BAKE_LAYOUT_VERSION = 31;

/** True when a stored bake stamped `layoutVersion` is already round. */
export function isRoundBake(layoutVersion: number | null | undefined): boolean {
  return layoutVersion != null && layoutVersion >= ROUND_BAKE_LAYOUT_VERSION;
}

// v32 — the M15-era family (lib/cards/m15-family.ts M15_FAMILY_TEMPLATES) as
// it stood at v32: every card on these templates re-bakes. A LITERAL, frozen
// like V29_DISPLAY_FOOTER_TEMPLATES: v32 is history once it ships, so a
// template that joins the family later must not make its cards stamped below
// 32 owe v32 retroactively — it brings its own bump. A test pins the family
// to this list; when the family changes, that test records the change and
// the bump that ships it, never this list.
export const V32_M15_FAMILY_TEMPLATES: readonly string[] = [
  "m15", "m15land", "m15snowland", "m15artifact", "m15snow", "m15devoid", "m15borderless", "m15borderlessartifact",
  "m15pw", "m15token", "m15tokenartifact", "saga", "adventure", "flip", "aftermath", "extendedart",
  "expeditionland", "nyx", "fullart", "m15textless", "m15textlessland", "m15fullartland", "fullartland",
];

// v38 — the portrait layouts 4.21a re-sourced from Card Conjurer (their
// masters, art slots and text slots). Frozen like the lists below: v38 is
// history once it ships (4.21b's split and battle — v43 — and 4.21c's saga
// bring their own bumps).
export const V38_PORTRAIT_LAYOUT_TEMPLATES: readonly string[] = ["adventure", "aftermath", "flip"];

// v39 — flip's lower half and aftermath's cost onto the prints (the 4.21a
// follow-up). Frozen like the lists above: v39 is history once it ships.
export const V39_FLIP_AFTERMATH_TEMPLATES: readonly string[] = ["aftermath", "flip"];
/** v40 — the modal faces (TODO 5.1d: the backs' strip toned): the two front
 *  templates a modal card is stored on and the two back bodies (the visual
 *  matrix's back-face cases, the ticks) — and the two transform FRONT
 *  bodies with the reverse-P/T tab, whose rules lines wrap round the
 *  digits since 5.1d. Frozen like v38's. */
export const V40_TEMPLATES: readonly string[] = ["m15mdfcfront", "m15mdfclandfront", "m15mdfcback", "m15mdfclandback", "m15dfcfront", "m15dfclandfront"];
/** v40's verification scope: the two modal BACK bodies' masters change and
 *  the two transform FRONT bodies' rules layout does; the modal fronts'
 *  ticks — none yet — would stay fresh. */
export const V40_VERIFICATION_TEMPLATES: readonly string[] = ["m15mdfcback", "m15mdfclandback", "m15dfcfront", "m15dfclandfront"];
/** v41 — the modal strip rider (TODO 5.1c): the four modal faces, whose
 *  two-colour cards gain the other face's tab. Frozen like v40's; the
 *  verification scope too (every one of the four has references whose
 *  compare render changes), so there is no V41_VERIFICATION_TEMPLATES. */
export const V41_TEMPLATES: readonly string[] = ["m15mdfcfront", "m15mdfclandfront", "m15mdfcback", "m15mdfclandback"];
/** The saga's rebuild (TODO 4.21c): the masters from Card Conjurer and the
 *  printed rail. ITS version lives here alone — the scoped table and the
 *  rollout below key their entries by this constant — because 4.21b (split
 *  and battle) was built beside it: whichever of the two merges second takes
 *  the next number by changing this constant (and CARD_LAYOUT_VERSION, when
 *  it becomes the latest). Frozen like the lists above once it ships. */
export const SAGA_RAIL_LAYOUT_VERSION = 42;
export const SAGA_RAIL_TEMPLATES: readonly string[] = ["saga"];
/** v43 — the landscape layouts 4.21b re-sourced from Card Conjurer (their
 *  masters, art slots and every text slot). Frozen like v38's: v43 is
 *  history once it ships (4.21c's saga brings its own bump). */
export const V43_LANDSCAPE_LAYOUT_TEMPLATES: readonly string[] = ["battle", "split"];
/** v44 — the 2003 pair whose artist line took the prints' white (4.23a).
 *  Frozen like the lists above: v44 is history once it ships (4.10b's swap
 *  of the same pair brings its own bump). */
export const V44_FOOTER_INK_TEMPLATES: readonly string[] = ["modern", "modernland"];
/** The battle's re-cut onto the prints (TODO 4.21d): its masters' right
 *  side, top block and icon, and the slots that ride them. ITS version
 *  lives here alone — the scoped table and the rollout below key their
 *  entries by this constant — because another bump was built beside it:
 *  whichever of the two merges second takes the next number by changing
 *  this constant (and CARD_LAYOUT_VERSION, when it becomes the latest).
 *  Frozen like the lists above once it ships. */
export const BATTLE_RECUT_LAYOUT_VERSION = 45;
export const BATTLE_RECUT_TEMPLATES: readonly string[] = ["battle"];

/**
 * Bumps that changed the output of only some frame templates, keyed by the
 * version they introduced (v24 and v25 so far; every earlier bump touched
 * every card). List EVERY template whose output changed — including the ones
 * that inherit a changed profile by spread (alphaland ← agclassic,
 * modernland ← modern). Template keys match `frame_style.template`
 * (types/card.ts FRAME_TEMPLATE_VALUES). The retired "alphatoken" (TODO
 * 4.54) stays in v25's list and v29's two as history, and is inert there: a
 * row that still carries it is judged on the frame it now DRAWS
 * (normalizeFrameTemplate → m15token / m15tokentext), never by that name.
 */
const TEMPLATE_SCOPED_VERSIONS: Readonly<Record<number, readonly string[]>> = {
  // v24: the Card Conjurer M15 swap + everything that draws the M15 P/T plate.
  24: [
    "m15", "m15artifact", "m15land", "m15snow", "m15snowland", "m15devoid", "m15pw", "m15token", "m15tokenartifact",
    "adventure", "extendedart", "fullart", "fullartland", "m15textless", "m15textlessland", "expeditionland", "nyx",
  ],
  // v25: frame-review follow-ups — Alpha P/T, the brand mark into the black
  // border where it straddled the frame edge, Dragon Wing re-measured.
  25: [
    "agclassic", "alphaland", "alphatoken", "retro", "retroland", "modern", "modernland", "extendedart",
    "battle", "split", "tarkirdragon",
  ],
  // v27: owner decisions — Alpha re-cut + light ink, Dragon Wing split,
  // Ghostfire rebuilt, planeswalker mana cost and name lowered.
  27: ["agclassic", "alphaland", "tarkirdragon", "tarkirghostfire", "m15pw"],
  // (v29 is card-scoped only: see VERSION_SCOPES[29].)
  // v30: fullartland re-sourced from Card Conjurer, with its symbol slot,
  // pill and outlined footer (4.39).
  30: ["fullartland"],
  // (v31, the one corner radius, changes every template's bake: unscoped.)
  // v32: one M15-era title / type size (4.20) — the M15 family as it stood.
  32: V32_M15_FAMILY_TEMPLATES,
  // (v33, the rules layout, reaches every template that prints text: no
  // template list — VERSION_SCOPES[33] narrows it by what the card prints.)
  // (v34, the token release: no template list either — VERSION_SCOPES[34]
  // holds the two token frames' every card AND a token's wording on any
  // template; a list here would AND the second half away.)
  // v35: the art-area corrections — the templates whose art slot or
  // under-frame art moved (VERSION_SCOPES[35] narrows the three whose only
  // change is the see-through colourless master's under-frame art).
  35: [
    "m15", "m15artifact", "m15land", "m15snow", "m15snowland", "m15devoid", "nyx", "fullart",
    "m15token", "m15tokentext", "m15pw",
  ],
  // (v36, the second correction round: no template list — its inline pips
  // reach every template; VERSION_SCOPES[36] holds the walkers, the
  // printed-size set symbols and the cards with an inline pip.)
  // v37: nyx's darker type bar and text box (4.17e) — its masters only.
  37: ["nyx"],
  // v38: the portrait layouts re-sourced from Card Conjurer (4.21a) — their
  // masters, art slots and text slots; every card on them.
  38: V38_PORTRAIT_LAYOUT_TEMPLATES,
  // v39: flip's re-cut masters + art slot and rules rect, aftermath's cost
  // (the 4.21a follow-up); every card on the two.
  39: V39_FLIP_AFTERMATH_TEMPLATES,
  // v40: the modal backs' strip toned (5.1d) — every card on the modal
  // faces (its back bake changes), the back bodies for the matrix, and the
  // transform fronts (the reverse-P/T float).
  40: V40_TEMPLATES,
  // v41: the modal strip rider (5.1c) — the four modal faces; a tick on
  // them is judged by this scope too (each has references whose compare
  // render gains the rider): kept, flagged for a re-check.
  41: V41_TEMPLATES,
  // The saga rebuilt from Card Conjurer (4.21c): its masters, art slot,
  // type line and the whole chapter rail; every card on it. A tick on it is
  // judged by this scope too: kept, flagged for a re-check.
  [SAGA_RAIL_LAYOUT_VERSION]: SAGA_RAIL_TEMPLATES,
  // v43: the landscape layouts re-sourced from Card Conjurer (4.21b) —
  // their masters, art slots and text slots; every card on the two. No
  // narrower verification scope: neither has a tick.
  43: V43_LANDSCAPE_LAYOUT_TEMPLATES,
  // v44: the 2003 footer ink (4.23a) — the pair; VERSION_SCOPES[44] narrows
  // `modern` to the cards on the black master.
  44: V44_FOOTER_INK_TEMPLATES,
  // The battle re-cut onto the prints (4.21d): its masters and the slots on
  // its right side and top block; every card on it. No narrower
  // verification scope: the battle has no tick.
  [BATTLE_RECUT_LAYOUT_VERSION]: BATTLE_RECUT_TEMPLATES,
  // The 1997 frame on the original cards (4.10a): the pair's masters and
  // every slot; every card on it (none stored). No narrower verification
  // scope: neither template has a tick.
  [RETRO_1997_LAYOUT_VERSION]: RETRO_1997_TEMPLATES,
  // The 2003 frame's one sweep (4.10b): the pair's masters and every slot;
  // every card on it (8 stored on `modern`). No narrower verification
  // scope: all fourteen ticks on the pair go stale and are re-made once.
  [MODERN_2003_LAYOUT_VERSION]: MODERN_2003_TEMPLATES,
  // The 1993 frame on its prints (4.10c): every text slot and the symbols
  // of the pair; every card on it (4 stored on `agclassic`). No narrower
  // verification scope: neither template has a tick.
  [ALPHA_1993_LAYOUT_VERSION]: ALPHA_1993_TEMPLATES,
  // (v49 is not here: any template — a card scope, v49Changed.)
  // (v50 is not here: any template — a card scope, v50Changed.)
  // (v51 is not here: any template — a card scope, v51Changed.)
  // v52 — the name's room before a detached cost (6.16d): only the four
  // templates that place the cost in its own box — and on them only a card
  // whose cost holds a Phyrexian symbol (v52Changed). Verification-neutral.
  [TITLE_ROOM_SCALED_PIPS_LAYOUT_VERSION]: V52_DETACHED_COST_TEMPLATES,
  // (v53 is not here: any template — a card scope, v53Changed.)
  // (v71 is not here: any template — a card scope, flavorMarkupChanged.)
  // (v72 is not here: any template — a card scope, kerningGuardsChanged.)
  // (v76 is not here: any template — a card scope, customSymbolsChanged.)
  // The station frame on print's band rule (4.27a, PR 2): the pair's tier
  // layout and drawn pieces; every card on it (none stored in production).
  // No narrower verification scope: neither template has a tick.
  [STATION_BANDS_LAYOUT_VERSION]: STATION_BANDS_TEMPLATES,
  // The Nyx Constellation frame's rim on its prints (Rounds 59 / 61):
  // every card on `nyx` (none stored in production).
  [NYX_PRINT_TONES_LAYOUT_VERSION]: NYX_PRINT_TONES_TEMPLATES,
  // The Universes Beyond triangle as printed (4.25 follow-up): the three
  // Universes Beyond frames — and on them only a card that draws, or now
  // gains, the stamp (v56Changed). Verification-neutral.
  [UB_STAMP_TONES_LAYOUT_VERSION]: UB_STAMP_TONES_TEMPLATES,
  // The see-through colourless Universes Beyond spell frame (4.25
  // follow-up): `m15ub` — and on it only a card that paints the colourless
  // master (v57Changed). Verification-neutral.
  [UB_SEE_THROUGH_C_LAYOUT_VERSION]: UB_SEE_THROUGH_C_TEMPLATES,
  // The extended-art and textless frames re-sourced from Card Conjurer
  // (4.7 / 4.35 / 4.42): the masters and the slots that ride them; every
  // card on the three. No narrower verification scope: none has a tick.
  [CC_RESOURCE_LAYOUT_VERSION]: CC_RESOURCE_TEMPLATES,
  // The 2014–19 arch token on its prints (4.53): the four arch templates'
  // name and art slot; every card on them. Not verification-neutral: the
  // arch tokens' ticks are judged by this scope and re-made once.
  [TOKEN_ARCH_PRINT_LAYOUT_VERSION]: TOKEN_ARCH_PRINT_TEMPLATES,
  // The planeswalker's cost row and name on its prints: the three walker
  // templates' pips and name text; every card on them. Verification-neutral.
  [WALKER_COST_ROW_LAYOUT_VERSION]: WALKER_COST_ROW_TEMPLATES,
  // The cost row as current print draws it (the 2023 pip move + 3.34): the
  // 36 CC-framed M15 templates and the three walkers — and on them only a
  // card that draws a cost (v61Changed). Verification-neutral.
  [COST_ROW_PRINT_LAYOUT_VERSION]: COST_ROW_PRINT_TEMPLATES,
  // The Lord of the Rings scroll re-sourced from Card Conjurer (4.11): the
  // masters, plates and the slots that ride them; every card on it. No
  // narrower verification scope: no colour has a tick.
  [LOTR_SCROLL_LAYOUT_VERSION]: LOTR_SCROLL_TEMPLATES,
  // The Lord of the Rings ring re-sourced from Card Conjurer (4.11): the
  // masters, plates and the slots that ride them; every card on it. No
  // narrower verification scope: no colour has a tick.
  [LOTR_RING_LAYOUT_VERSION]: LOTR_RING_TEMPLATES,
  // The MUL Tarkir dragon-wing showcase re-sourced from Card Conjurer (4.11):
  // the masters, plates and the slots that ride them; every card on
  // `tarkirdragon`. No narrower verification scope: no colour has a tick.
  [TARKIR_DRAGON_LAYOUT_VERSION]: TARKIR_DRAGON_TEMPLATES,
  // The Tarkir: Dragonstorm showcases on their MSE masters (4.11 / 4.35):
  // the painted border, the slots and art slots; every card on
  // `tarkirdraconic` and `tarkirghostfire`. No narrower verification scope:
  // no colour has a tick.
  [TARKIR_MSE_LAYOUT_VERSION]: TARKIR_MSE_TEMPLATES,
  // The Avatar and the Bloomburrow woodland on their MSE masters (4.11 /
  // 4.35): the masters, plates, slots and art slots; every card on `avatar`
  // and `bloomburrow`. No narrower verification scope: no colour has a tick.
  [AVATAR_BLOOMBURROW_LAYOUT_VERSION]: AVATAR_BLOOMBURROW_TEMPLATES,
  // The Bloomburrow anime on one MSE master in print's look (4.11 / 4.35):
  // the master, its plate, slots and art slot; every card on `bloomanime`.
  // No narrower verification scope: no colour has a tick.
  [ANIME_LAYOUT_VERSION]: ANIME_TEMPLATES,
  // The Zendikar Rising hedron showcase re-sourced from Card Conjurer
  // (4.11, wave 1): the masters and the slots that ride them; every card on
  // `fullart`. No narrower verification scope: no colour has a tick.
  [ZNR_HEDRON_LAYOUT_VERSION]: ZNR_HEDRON_TEMPLATES,
  // The Zendikar Expeditions re-sourced from Card Conjurer (4.11 wave 1):
  // the masters and the slots that ride them; every card on
  // `expeditionland`. No narrower verification scope: none has a tick.
  [EXPEDITION_CC_LAYOUT_VERSION]: EXPEDITION_CC_TEMPLATES,
  // The Theros constellation showcase's text on its prints (4.11): the cost
  // row, the name and the type band; every card on `nyx`. No narrower
  // verification scope: no colour has a tick.
  [NYX_GEOMETRY_LAYOUT_VERSION]: NYX_GEOMETRY_TEMPLATES,
  // The adventure's left-page paper and the Nyx Constellation's lower half
  // on their prints (4.26a + 4.17f): the adventure masters and page pieces,
  // the nyx masters and type band; every card on the two. Verification
  // narrower (VERIFICATION_TEMPLATE_SCOPES): `nyx` alone.
  [ADVENTURE_NYX_LAYOUT_VERSION]: ADVENTURE_NYX_TEMPLATES,
  // The walker's loyalty badges on print (4.19's badge rail): the three
  // walker bodies — card-scoped below to a planeswalker that draws ability
  // rows (v75WalkerRowsChanged).
  [WALKER_BADGES_LAYOUT_VERSION]: V75_WALKER_TEMPLATES,
  // The pipglyph.com mark in the landscape cards' legal-line column: every
  // card on split and battle (no card scope — every stored bake carries the
  // mark). Verification-neutral (VERIFICATION_NEUTRAL_VERSIONS).
  [LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION]: V77_LANDSCAPE_TEMPLATES,
  // The MH2 sketch walker's own white loyalty badges: every card on
  // `mh2sketchpw` — none at merge (never ticked before v78).
  [MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION]: V78_MH2_SKETCH_WALKER_TEMPLATES,
  // The see-through colourless Case: `case` — card-scoped below to a card
  // that paints the colourless master (v79Changed); none public or unlisted
  // at merge. Verification-neutral (VERIFICATION_NEUTRAL_VERSIONS) but for
  // `case/c`, judged at v79 (REPLACED_COLORLESS_MASTER_SINCE).
  [CASE_SEE_THROUGH_C_LAYOUT_VERSION]: V79_CASE_SEE_THROUGH_TEMPLATES,
  // The Future Sight frame's follow-ups: `future` and `futureland` —
  // card-scoped below (v80Changed). Verification-neutral
  // (VERIFICATION_NEUTRAL_VERSIONS): its ticks go stale by their own rule.
  [FUTURE_FOLLOWUPS_LAYOUT_VERSION]: V80_FUTURE_TEMPLATES,
  // The dungeon on its prints (entry line, one-line rooms, the walls):
  // every card on `dungeon`. Not verification-neutral: a tone is judged at
  // v82 (the walls and the room text are its look).
  [DUNGEON_PRINT_LAYOUT_VERSION]: V82_DUNGEON_TEMPLATES,
  // The Room's rims ramped across the doors' seam: `room` — card-scoped
  // below to a Room whose doors paint two masters (v83Changed).
  // Verification-neutral (VERIFICATION_NEUTRAL_VERSIONS).
  [ROOM_RIM_FADE_LAYOUT_VERSION]: V83_ROOM_TEMPLATES,
  // The Room's left border without its hairline: every card on `room` (the
  // column is in every key's left border). Verification-neutral
  // (VERIFICATION_NEUTRAL_VERSIONS).
  [ROOM_HAIRLINE_LAYOUT_VERSION]: V84_ROOM_TEMPLATES,
  // The Room's door names at print size and its set symbol's dark keyline:
  // `room` and `m15borderlessroom` — card-scoped below (v85Changed).
  // Verification-neutral (VERIFICATION_NEUTRAL_VERSIONS).
  [ROOM_DOOR_NAMES_LAYOUT_VERSION]: V85_ROOM_TEMPLATES,
};

// v34 — the token frames 4.49 re-measured: EVERY card on them re-bakes (the
// type line and the set symbol move on all of them, the P/T plate appears
// where there is a P/T). Frozen like the v29 / v32 / v33 lists: v34 is history
// once it ships, and a token template added later (4.48's m20token…, 4.49's
// m15tokentext) is new — no card was baked on it before v34.
export const V34_TOKEN_FRAME_TEMPLATES: readonly string[] = ["m15token", "m15tokenartifact"];

// v35 — the art-area corrections (TODO 4.4 (2), 4.17a, 4.17b). Frozen like
// the lists above: v35 is history once it ships.
//   * EVERY card on these templates re-bakes: the Card Conjurer M15 family's
//     art slot (m15 — the legacy templates drawn as m15 included —,
//     m15artifact, m15land, m15snow, m15snowland, m15devoid; with no art the
//     empty-art box moves with it), the under-frame art of m15/c and every
//     m15devoid master, and the nyx / fullart slots that now run under the
//     whole translucent text box.
//   * On these, only a card that paints the see-through colourless master
//     ("c") AND has art: their slot is unchanged, the under-frame layer
//     (drawn only under art) is what moved or appeared.
export const V35_ART_SLOT_TEMPLATES: readonly string[] = [
  "m15", "m15artifact", "m15land", "m15snow", "m15snowland", "m15devoid", "nyx", "fullart",
];
export const V35_SEE_THROUGH_C_TEMPLATES: readonly string[] = ["m15token", "m15tokentext", "m15pw"];

// v36 — the second correction round (TODO 3.31, 4.46, 4.47). Frozen
// like the lists above: v36 is history once it ships.
//   * EVERY card on these templates re-bakes: the planeswalkers' set symbol
//     moved (4.47; every card draws one — the default mark when it has no
//     icon or set).
export const V36_EVERY_CARD_TEMPLATES: readonly string[] = ["m15pw", "m15borderlesspw", "m15borderlesspwtall"];
//   * The templates that draw a Keyrune glyph at its set's printed size
//     (4.46, setSymbolFit "ink"): the M15-era family as it stood at v36,
//     the full-art basics excepted ("ink-box").
export const V36_PRINTED_SYMBOL_TEMPLATES: readonly string[] = [
  "m15", "m15land", "m15snowland", "m15artifact", "m15snow", "m15devoid", "m15borderless", "m15borderlessartifact",
  "m15pw", "m15borderlesspw", "m15borderlesspwtall", "m15token", "m15tokenartifact", "m15tokentext",
  "m15tokenartifacttext", "m15borderlessland", "emblem", "m20token", "m20tokentext", "m20tokentall",
  "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall", "saga", "adventure", "flip", "aftermath",
  "extendedart", "expeditionland", "nyx", "fullart", "m15textless", "m15textlessland",
];
//   * The sets whose printed size the table held at v36
//     (lib/cards/set-symbol-prints.ts SET_SYMBOL_PRINTED_PX): a card draws
//     one through the Keyrune glyph its code selects.
export const V36_PRINTED_SYMBOL_SETS: readonly string[] = [
  "afr", "blb", "dmu", "dom", "dsk", "eld", "eoe", "fdn", "fin", "grn", "iko", "khm", "ktk", "ltr", "m19", "m20",
  "m21", "mh3", "mid", "mkm", "neo", "one", "otj", "snc", "spm", "stx", "tdm", "thb", "tla", "woe",
];
//   * Every set code whose Keyrune glyph is one of those sets' at v36 — the
//     sets themselves and the four codes keyrune draws with one of their
//     glyphs (gk1, xdnd, xkld, xssm) — as set-symbol-size.ts's
//     keyruneCodepointFor looks a code up (lower case, "ss-" dropped; an
//     unknown code draws the default glyph, which is not listed). Literal,
//     so this module (imported by client code) never pulls in the keyrune
//     tables; a test holds it to them.
export const V36_PRINTED_SYMBOL_CODES: readonly string[] = [
  "afr", "blb", "dmu", "dom", "dsk", "eld", "eoe", "fdn", "fin", "gk1", "grn", "iko", "khm", "ktk", "ltr", "m19",
  "m20", "m21", "mh3", "mid", "mkm", "neo", "one", "otj", "snc", "spm", "stx", "tdm", "thb", "tla", "woe", "xdnd",
  "xkld", "xssm",
];
/** Whether a set code draws a v36-listed set's glyph (V36_PRINTED_SYMBOL_CODES). */
export function v36PrintedSymbolCode(setCode: string): boolean {
  return V36_PRINTED_SYMBOL_CODES.includes(setCode.toLowerCase().replace(/^ss-/, ""));
}
//   * Where a card's text draws its inline pips (3.31) at v36: nowhere on a
//     frame that prints no text (FrameProfile.textless); a back face's rules
//     text only on the adventure page and the second faces; face_content's
//     chapters only on the saga rail (the walkers' rows are on the
//     every-card templates above).
export const V36_TEXTLESS_TEMPLATES: readonly string[] = ["m20token", "m20tokenartifact"];
export const V36_BACK_FACE_TEXT_TEMPLATES: readonly string[] = ["adventure", "flip", "split", "aftermath"];

/**
 * v56 — the Universes Beyond triangle as printed (the template scope holds
 * it to the three frames): a card whose `frame_style.stamp` asks for a
 * stamp ("auto", "oval" or "triangle" — every drawn triangle changes its
 * tone, and "auto" now draws one on a common and an uncommon) and whose
 * type prints one (never a token or an emblem). "none", an absent key and
 * the stampless types bake to the same pixels. A row without `frame_style`
 * or `card_type` can't be judged → conservative.
 */
function v56Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const stamp = card.frame_style && typeof card.frame_style === "object" ? (card.frame_style as { stamp?: unknown }).stamp : undefined;
  if (stamp !== "auto" && stamp !== "oval" && stamp !== "triangle") return false;
  if (card.card_type === undefined) return true;
  return card.card_type !== "token" && card.card_type !== "emblem";
}

/**
 * Bumps whose frame SLOTS move on fewer templates than their stored bakes
 * change on: frame verification judges a tick by this list instead of the
 * card scope. v34's wording (3b.15, a token's line on any template) moves no
 * slot and alone would be verification-neutral; its frame half (4.49) moves
 * the P/T, type line and symbol on the two token frames, so only their ticks
 * go stale (owner decision 7, 2026-09-29).
 */
const VERIFICATION_TEMPLATE_SCOPES: Readonly<Record<number, readonly string[]>> = {
  34: V34_TOKEN_FRAME_TEMPLATES,
  // (v36 is not here: verification-neutral, VERIFICATION_NEUTRAL_VERSIONS.)
  // v40: the two modal BACK bodies' masters change (their strip) and the
  // two transform FRONT bodies' rules layout (the reverse-P/T float); the
  // modal fronts' ticks — none yet — would stay fresh.
  40: V40_VERIFICATION_TEMPLATES,
  // v73: the adventure's masters change their left page's PAPER only (no
  // slot, bar, plate or text box moves — its seven ticks stay fresh; the
  // owner signs the before / after sheet); the nyx type band moves, so a
  // nyx tick (none yet) would be re-judged.
  [ADVENTURE_NYX_LAYOUT_VERSION]: ADVENTURE_NYX_VERIFICATION_TEMPLATES,
  // v74: only the land title band moves a SLOT (TODO 3.22: the band's right
  // edge, on the five templates that take M15LAND's band). The flavour bar,
  // the bullets and the shadows move no slot, master or plate — text and
  // ink inside the slots a tick verified, as v33 / v36 / v49 — so every
  // other template's ticks stay fresh.
  [RENDERING_CORRECTIONS_1_LAYOUT_VERSION]: V74_TITLE_BAND_TEMPLATES,
  // v75: the walker's badge rail moves (the badges out to the frame's edge,
  // larger, with the colon; a static ability's column 67 px left) — a slot a
  // tick verified, on the three walker bodies. Nothing else moves a slot.
  [WALKER_BADGES_LAYOUT_VERSION]: V75_WALKER_TEMPLATES,
};

/**
 * Bumps that don't cost the owner a frame VERIFICATION: a tick in
 * /admin/frame-compare (frame_reviews.verified_layout_version) survives them.
 * v31 only cuts the card's corner — no slot, bar or text moves — so the
 * owner's existing ticks stay fresh (owner decision, TODO 3.26). v32 does
 * move text (the M15 family's name, type line and set-symbol sizes), but
 * the owner signs it off on the round-8 print comparison instead of
 * re-ticking every family combo (owner decision 2026-09-28, TODO 4.20).
 * v33 moves no slot either, only text inside the rules boxes (the rules
 * layout, TODO 3.29) — the alignment scores a tick stored would change on a
 * re-score — and the owner signs it off on the round-9 print comparison
 * (owner decision 2026-09-28). v34 is NOT here: 4.49 moves the token frames'
 * slots, so their ticks are re-verified (VERIFICATION_TEMPLATE_SCOPES).
 * v35 is (the default for small art-edge fixes, as v31–v33): no title, type
 * line, pip, symbol, rules box or plate moves — only where the ART is
 * painted: the CC M15 family's slot by 0.95–2.45 px outward to cover the
 * master's own window, the art under the see-through masters from the
 * border's inner edge, nyx / fullart's art on down under their translucent
 * text box, and m15pw/c's as one picture (its window's crop ~14 % larger —
 * the one verified combo whose look changes beyond an art edge; the owner
 * may re-tick it by hand after the sheet). The frame a tick verified
 * against its prints is the same master in the same place; the owner signs
 * the art off on the v35 before/after sheet instead of re-ticking.
 * v36 is (owner round 18, 2026-09-30, on the walker sheet): the inline pips
 * move text inside the rules boxes (as v33), the printed set-symbol sizes
 * move no slot (as v32), and 4.47 moves the walkers' symbolRect — a scored
 * box — onto the prints, as v32 moved
 * m15pw's costRect and stayed neutral. Production's seven m15pw ticks
 * (legacy) stay fresh; the owner signed the walkers off on the sheet.
 * v37 is: it darkens the black of nyx's type bar and text box on the
 * masters (4.17e) and moves no slot — and nyx has no tick.
 * v44 is (era design D9, TODO 4.23a): only the INK of the 2003 artist line
 * changes, on `modern`/b and the seven `modernland` keys — no slot, size,
 * master or plate moves, so no alignment score a tick stored would change.
 * Production's fourteen 2003 ticks stay fresh; the owner signs the ink off
 * on the round-37 sheet (black frame, land), and 4.10b re-opens them once.
 * v49 is (owner round 43): no slot, master, size or plate moves — a pip
 * in the rules text loses its shadow and five symbols change their drawing
 * inside the pip's own cell (as v36's inline pips); a Phyrexian symbol's
 * larger disc moves text only on a card that carries one. The owner signed
 * the symbols off on the round-43 sheets.
 * v50 is (TODO 1.20): the words of a type line change their order inside
 * the type slot and a land creature prints its P/T on the plate the frame
 * already has — no slot, master, size or plate moves.
 * v51 is: the art moves inside its own window on a card whose focal point
 * is exactly 0 with a zoom — no slot, master, size or plate moves, and a
 * reference card (focal 0.5, zoom 1) bakes to the same pixels.
 * v52 is (TODO 6.16d): a name before a detached cost of Phyrexian symbols
 * is fitted to the room their larger discs leave — no slot, master, size
 * or plate moves, and a card without such a cost bakes to the same pixels
 * (as v49, which drew those discs larger and stayed neutral).
 * v53 is (TODO 3.21): a hybrid, a twobrid and a Phyrexian symbol are drawn
 * on the prints' larger disc inside the cost and rules slots a frame
 * already has — no slot, master, size or plate moves, and a card without
 * one bakes to the same pixels.
 * v56 is (TODO 4.25 follow-up): only the triangle stamp's own art changes
 * on the three Universes Beyond frames (its tone; its presence on a common
 * or uncommon under "auto") — no slot, master, notch piece or plate moves,
 * and no tick scores the stamp.
 * v57 is (TODO 4.25 follow-up): only `m15ub/c` changes — a combo no tick
 * holds and that could not be ticked before (its master was the borrowed
 * artifact frame) — so every tick on the frame's other colours stays fresh.
 * v60 is (the walker cost-row correction, owner 2026-10-21): the pips and
 * the name's text move 4 HD px up on the three walker templates — inside
 * the cost box and the title rect a tick verified, which stay put, as v32
 * moved m15pw's cost box and v36 its symbol box and stayed neutral. The
 * owner signs it off on the before / after sheet; the m15pw ticks stay
 * fresh.
 * v61 is (the cost row as current print draws it, owner 2026-10-22): the
 * discs shrink 73 → 70 px and move inside the title band or cost box a
 * tick verified (5 px down and 2 px right on the CC-framed M15 family, 4 px
 * right on the walkers) — no slot, master, plate or text box moves, as
 * v32 / v36 / v60 changed pips and boxes and stayed neutral. The owner
 * signs it off on the before / after sheet; every tick stays fresh.
 * v71 is (flavour text's upright spans, owner 2026-10-28): only the words of
 * a flavour that holds a `*…*` pair change — set roman, without their stars
 * — on any template; no slot, master, plate or text box moves, and a tick
 * judges the frame, not a reference's flavour. Every tick stays fresh.
 * v72 is (the display face's collision-guard kerns at 0): only the spacing
 * of 21 letter pairs in names, type lines and credits closes up, on any
 * template; no slot, master, plate or text box moves. Every tick stays
 * fresh.
 * v77 is (the pipglyph.com mark on split and battle in print's legal-line
 * column, owner 2026-11-30): only the brand mark — PipGlyph's, not the
 * frame's — moves, from the bottom border to the left border, on the two
 * landscape templates; no slot, master, plate or text box moves. The owner
 * signs it off on the before / after sheet; every tick stays fresh.
 * v79 is (the see-through colourless Case, TODO 4.5e PR 3) for every Case
 * colour but `c`: only the colourless master changes — no other master,
 * slot, plate or text box moves. The `c` tick is judged AT v79 instead
 * (lib/cards/frame-verification-state.ts REPLACED_COLORLESS_MASTER_SINCE):
 * it verified the stand-in, so it is stale and publishes nothing until the
 * row is ticked again. The owner signs the `case/c` before / after off.
 * Stored bakes still owe these bumps: this list is read by frame
 * verification only, never by the stale / sweep / download rules.
 */
export const VERIFICATION_NEUTRAL_VERSIONS: readonly number[] = [
  31, 32, 33, 35, 36, 37, 44, 49, TYPE_LINE_ORDER_LAYOUT_VERSION, ART_FOCAL_ZERO_LAYOUT_VERSION,
  TITLE_ROOM_SCALED_PIPS_LAYOUT_VERSION,
  LARGE_PIPS_LAYOUT_VERSION,
  UB_STAMP_TONES_LAYOUT_VERSION,
  UB_SEE_THROUGH_C_LAYOUT_VERSION,
  WALKER_COST_ROW_LAYOUT_VERSION,
  COST_ROW_PRINT_LAYOUT_VERSION,
  FLAVOR_MARKUP_LAYOUT_VERSION,
  DISPLAY_KERNING_LAYOUT_VERSION,
  CUSTOM_SYMBOLS_LAYOUT_VERSION,
  LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION,
  CASE_SEE_THROUGH_C_LAYOUT_VERSION,
  FUTURE_FOLLOWUPS_LAYOUT_VERSION,
  ITALIC_TEXT_LAYOUT_VERSION,
  ROOM_RIM_FADE_LAYOUT_VERSION,
  ROOM_HAIRLINE_LAYOUT_VERSION,
  ROOM_DOOR_NAMES_LAYOUT_VERSION,
];

/** TEMPLATE_SCOPED_VERSIONS with VERIFICATION_TEMPLATE_SCOPES laid over it
 *  (v34: only the token frames' ticks) and every verification-neutral bump
 *  scoped to no template — the map lib/cards/frame-verification-state.ts
 *  judges a tick by. */
export const VERIFICATION_SCOPED_VERSIONS: Readonly<Record<number, readonly string[]>> = {
  ...TEMPLATE_SCOPED_VERSIONS,
  ...VERIFICATION_TEMPLATE_SCOPES,
  ...Object.fromEntries(VERIFICATION_NEUTRAL_VERSIONS.map((version) => [version, [] as readonly string[]])),
};

/** The card fields a scoped bump can look at — `cards` columns, as stored.
 *  Optional so partial rows work — a predicate treats a missing column as
 *  "can't tell" and answers conservatively (affected), the same as passing
 *  no card at all. A caller that builds one from a row should select them
 *  all (lib/cards/bake-core.ts BAKE_SELECT_COLUMNS has them). */
export type ScopeCard = {
  rarity?: string | null;
  set_icon_url?: string | null;
  set_icon_code?: string | null;
  /** The raw `frame_style` jsonb — finish-scoped bumps read `.finish`.
   *  `undefined` = not selected (can't tell); null/{} = a regular card. */
  frame_style?: unknown;
  /** v35: which frame master the card paints (pickFrameColorKey of the
   *  identities the bake keeps) and whether it has art. */
  color_identity?: readonly string[] | null;
  art_url?: string | null;
  // v29: the display lines (word spacing) and the printed stats (3.18).
  title?: string | null;
  /** v72: the nickname the title bar prints (TODO 6.3). */
  nickname?: string | null;
  supertype?: string | null;
  /** v72: the type words as the maker typed them (TODO 3b.16). */
  printed_types?: string | null;
  /** v81: the name's and the subtypes' styled display twins (migration
   *  0219). */
  title_markup?: string | null;
  printed_subtypes?: string | null;
  /** v72: the artist credit (set in the display face on most footers). */
  artist_credit?: string | null;
  card_type?: string | null;
  subtypes?: readonly string[] | null;
  power?: string | null;
  toughness?: string | null;
  loyalty?: string | null;
  defense?: string | null;
  /** The raw `back_face` jsonb (a flip card's P/T; a flip / split back
   *  face's name and type line; v33: a back face's rules and flavor text). */
  back_face?: unknown;
  // v33: the text a bake prints in its rules box, walker rows or saga rail.
  rules_text?: string | null;
  flavor_text?: string | null;
  /** The raw `face_content` jsonb (loyalty abilities, saga chapters). */
  face_content?: unknown;
  /** v49: the mana cost (a redrawn symbol in it). */
  cost?: string | null;
  /** v51: the raw `art_position` jsonb ({ focalX, focalY, scale }); a back
   *  face's is read from `back_face`. */
  art_position?: unknown;
};

// v29 — the templates on which EVERY card's bake changed: their footer is
// set in the display face and prints "ART: …", whose T + colon the kerned
// display lines re-space (the word-spacing track; each template's
// `footer.font` was "display" at v29). Frozen: v29 is history, a later
// footer change is its own bump.
const V29_DISPLAY_FOOTER_TEMPLATES: readonly string[] = [
  "m15", "m15land", "m15token", "m15artifact", "m15snow", "m15snowland", "m15devoid", "m15pw", "m15tokenartifact",
  "agclassic", "alphaland", "alphatoken", "saga", "adventure", "extendedart", "fullart", "fullartland",
  "m15textless", "m15textlessland", "expeditionland", "nyx", "retro", "retroland", "modern", "modernland",
];
// v29 — the templates whose rules backdrop now carries the foil sheen.
const V29_FOIL_BACKDROP_TEMPLATES: readonly string[] = [
  "m15pw", "m15token", "m15tokenartifact", "alphatoken", "bloomanime", "expeditionland",
];
// v29 — the templates that draw a rotated second face (FrameProfile
// .secondFace), whose back-face name and type line are display lines too.
const V29_SECOND_FACE_TEMPLATES: readonly string[] = ["flip", "split", "aftermath"];

/** A single-line display text the v29 renderer re-spaces: one with a space
 *  between two words (displayLine joins them into one no-break run). */
function v29Respaced(text: string): boolean {
  return displayLine(text) !== text;
}

/** buildTypeLine from a card row or a back_face jsonb, as the bake builds it. */
function v29TypeLine(face: { supertype?: unknown; card_type?: unknown; subtypes?: unknown }): string {
  return buildTypeLine({
    supertype: typeof face.supertype === "string" ? face.supertype : null,
    cardType: (typeof face.card_type === "string" ? face.card_type : null) as CardType | null,
    subtypes: Array.isArray(face.subtypes) ? face.subtypes.filter((s): s is string => typeof s === "string") : undefined,
  });
}

/**
 * Whether layout v29 changed a card's bake: the OR of the six round-5
 * tracks' scopes (see the history above). Templates are judged as DRAWN
 * (normalizeFrameTemplate: {} / null / a retired value is m15). Any column a
 * term needs that the row doesn't carry → affected.
 */
function v29Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  // Word spacing on every display-face footer. This also holds the
  // planeswalker rows + names (m15pw, modern), Alpha's ink and artifact card
  // (agclassic) and five of the six foil-backdrop templates.
  if (V29_DISPLAY_FOOTER_TEMPLATES.includes(template)) return true;
  // Aftermath's turned second half + print sizes: every card.
  if (template === "aftermath") return true;
  // Foil through translucent rules backdrops.
  if (finishOfFrameStyle(card.frame_style) === "foil" && V29_FOIL_BACKDROP_TEMPLATES.includes(template)) {
    return true;
  }
  // Stat values that shrink, or print on one centred line now; Draconic P/T.
  // (Conservative on its own for a row missing any stat column.)
  if (statLayoutChanged(card)) return true;
  // Word spacing on the footer-less templates: a name or type line with a
  // space in it — the front face's, and a flip / split back face's.
  if ([card.title, card.supertype, card.card_type, card.subtypes, card.back_face].some((v) => v === undefined)) {
    return true;
  }
  if (v29Respaced(card.title?.trim() || "Untitled Card") || v29Respaced(v29TypeLine(card))) return true;
  const back = card.back_face;
  if (!V29_SECOND_FACE_TEMPLATES.includes(template) || !back || typeof back !== "object") return false;
  const backTitle = (back as { title?: unknown }).title;
  return (
    v29Respaced((typeof backTitle === "string" ? backTitle.trim() : "") || "Untitled") ||
    v29Respaced(v29TypeLine(back as { supertype?: unknown; card_type?: unknown; subtypes?: unknown }))
  );
}

// v33 — the templates that print no rules box, rows or rail at v33
// (FrameProfile.textless: none yet — the "M15 Textless" frames print their
// text straight on the art), and those that draw a saga's chapter rail
// (FrameProfile.chapters) in its place. Frozen like the v29 / v32 lists: v33
// is history once it ships (a test pins them to the profiles as they stand).
const V33_TEXTLESS_TEMPLATES: readonly string[] = [];
const V33_CHAPTER_TEMPLATES: readonly string[] = ["saga"];

function v33HasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/** Whether a `face_content` jsonb holds something the v33 layout draws: a
 *  loyalty ability (its row and badge are sized by the rules text size, so
 *  one with no text changes too), a saga chapter's text or the saga's
 *  intro. A chapter with no text keeps today's row, badge and size. */
function v33FaceContentPrints(faceContent: unknown): boolean {
  if (!faceContent || typeof faceContent !== "object") return false;
  const { loyalty, saga } = faceContent as { loyalty?: unknown; saga?: unknown };
  const abilities = loyalty && typeof loyalty === "object" ? (loyalty as { abilities?: unknown }).abilities : undefined;
  if (Array.isArray(abilities) && abilities.length > 0) return true;
  if (!saga || typeof saga !== "object") return false;
  const { intro, chapters } = saga as { intro?: unknown; chapters?: unknown };
  return (
    v33HasText(intro) ||
    (Array.isArray(chapters) &&
      chapters.some((ch) => Boolean(ch) && typeof ch === "object" && v33HasText((ch as { text?: unknown }).text)))
  );
}

/**
 * Whether layout v33 (the rules layout, TODO 3.29) changed a card's bake:
 * it prints rules, flavor, loyalty or chapter text — its rules_text or
 * flavor_text in the rules box, walker rows or saga rail; face_content's
 * loyalty abilities, saga chapters or intro; a back face's rules or flavor
 * text (the adventure page, a flip / split / aftermath half). Never a card
 * on a frame that prints no text box (V33_TEXTLESS_TEMPLATES), nor a basic
 * land's text (the rules box prints none for it — a saga's chapter rail
 * still would). Any column a term needs that the row doesn't carry →
 * affected.
 */
function v33PrintsText(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (V33_TEXTLESS_TEMPLATES.includes(template)) return false;
  if ([card.rules_text, card.flavor_text, card.face_content, card.back_face].some((v) => v === undefined)) return true;
  if (v33FaceContentPrints(card.face_content)) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  if (back && (v33HasText(back.rules_text) || v33HasText(back.flavor_text))) return true;
  if (!v33HasText(card.rules_text) && !v33HasText(card.flavor_text)) return false;
  if (V33_CHAPTER_TEMPLATES.includes(template)) return true;
  if ([card.card_type, card.supertype, card.subtypes, card.title].some((v) => v === undefined)) return true;
  // The renderers' isBasicLand (lib/cards/watermark.ts): its text is never drawn.
  return (
    basicLandManaKey({
      cardType: card.card_type,
      supertype: card.supertype,
      subtypes: card.subtypes,
      title: card.title,
      rulesText: card.rules_text,
    }) === null
  );
}

/**
 * TODO 3b.15's card scope — v34's wording half (v34Changed). Whether a
 * card's bake changes with the token wording: a token whose supertype is not
 * empty (a word: the line now prints "Token" first — "Basic Token — Wastes"
 * → "Token Basic — Wastes"; a Treasure's stray P/T goes too; a blank one of
 * spaces is trimmed away), and a token with a P/T
 * and no word, which migration 0128 gives "Creature" ("Token — Soldier" → "Token
 * Creature — Soldier") — counted whether the sweep reaches the row before or
 * after the migration, so it is never stamped current on the old line. A
 * back face typed token with a non-empty supertype is its own line too. Any token template
 * (m15token, m15tokenartifact, alphatoken, a showcase, flip): no template
 * list. A token with neither a word nor a P/T ("Token" / "Token — Boar")
 * prints what it did. Any column it needs that the row doesn't carry →
 * affected.
 */
export function tokenTypeLineChanged(card: ScopeCard): boolean {
  if ([card.card_type, card.supertype, card.power, card.toughness, card.back_face].some((v) => v === undefined)) {
    return true;
  }
  // Any non-empty supertype, spaces included: the old line kept a blank
  // supertype's spaces before "Token" ("   Token — Boar"), the new one trims
  // it, so a blank-but-not-empty supertype is a changed line too.
  if (card.card_type === "token" && (Boolean(card.supertype) || Boolean(card.power || card.toughness))) {
    return true;
  }
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  return (
    back !== null &&
    back.card_type === "token" &&
    typeof back.supertype === "string" &&
    back.supertype.length > 0
  );
}

/**
 * Whether layout v34 (the token release) changed a card's bake: EVERY card
 * on the two token frames 4.49 re-measured (V34_TOKEN_FRAME_TEMPLATES — the
 * P/T plate, the type line and the set symbol; drawn template, so a {}
 * frame_style is m15 and not one of them), OR a token whose printed line
 * changes with 3b.15's wording on any other template (tokenTypeLineChanged:
 * alphatoken, a showcase, flip's Roles). A non-token card anywhere else is
 * untouched. A row without frame_style → affected (conservative).
 */
function v34Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (V34_TOKEN_FRAME_TEMPLATES.includes(template)) return true;
  return tokenTypeLineChanged(card);
}

/**
 * Whether layout v35 (the art-area corrections) changed a card's bake: every
 * card on V35_ART_SLOT_TEMPLATES (drawn template: a {} frame_style is m15),
 * and on V35_SEE_THROUGH_C_TEMPLATES a card that paints the colourless
 * master — the bake's own pick, pickFrameColorKey of the identities it
 * keeps (none of the three dresses a colour by type) — and has art (the
 * under-frame layer is drawn only under art). Any column it needs that the
 * row doesn't carry → affected.
 */
function v35Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (V35_ART_SLOT_TEMPLATES.includes(template)) return true;
  if (!V35_SEE_THROUGH_C_TEMPLATES.includes(template)) return false;
  if (card.color_identity === undefined || card.art_url === undefined) return true;
  const identities = (card.color_identity ?? []).filter(isColorIdentity);
  return pickFrameColorKey(identities) === "c" && Boolean(card.art_url);
}

/**
 * v57 — the see-through colourless Universes Beyond spell frame (the
 * template scope holds it to `m15ub`): a card whose frame master is the
 * colourless one — pickFrameColorKey of the identities it keeps, the
 * bake's own pick (`m15ub` dresses no colour by type) — art or none (the
 * master, its crown and notch changed under an empty art box too). Every
 * other colour bakes byte-identical. A row without its identities can't be
 * judged → conservative.
 */
function v57Changed(card: ScopeCard): boolean {
  if (card.color_identity === undefined) return true;
  return pickFrameColorKey((card.color_identity ?? []).filter(isColorIdentity)) === "c";
}

/** Whether layout v79 (the see-through colourless Case) changed a card's
 *  bake, on `case` (the template scope): the card paints the colourless
 *  master — v57's rule on its own frame. A row without its identities →
 *  conservative. */
function v79Changed(card: ScopeCard): boolean {
  return v57Changed(card);
}

/**
 * Whether layout v61 (the cost row as current print draws it) changed a
 * card's bake, on a template the template scope lets through
 * (COST_ROW_PRINT_TEMPLATES, the walkers included): the card DRAWS a cost
 * — its own, or, on a double-faced body, its back's (a modal back prints its cost on its own
 * bake; a transform back has none, so a back cost there re-bakes to the
 * same pixels — read wider than drawn). A name beside a cost gains room
 * with the narrower row, so it is in scope with its cost. A card with no
 * cost on either face bakes byte-identical. A row that doesn't carry the
 * cost (or, on a double-faced body, the back) → affected.
 */
function v61Changed(card: ScopeCard): boolean {
  if (card.cost === undefined) return true;
  const drawn = (v: unknown) => typeof v === "string" && v.trim() !== "";
  if (drawn(card.cost)) return true;
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (!template.includes("dfc")) return false;
  if (card.back_face === undefined) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  return drawn(back?.cost);
}

/**
 * v81 — italic text (lib/cards/text-markup.ts): the cards the platform owes a
 * re-bake — those with a styled DISPLAY TWIN (a name or subtypes, the
 * front's or its back face's: cards.title_markup / printed_subtypes, which
 * only this layout's code writes). Read wider than drawn: a stale twin
 * re-bakes to the same pixels.
 *
 * A span in the rules areas or the Types words is NOT in scope, flagged or
 * not, although the renderer draws an unflagged one italic now:
 *
 *   * every stored card with one is flagged by migration 0219 (its stars
 *     print as typed) — none would change;
 *   * the sweep must never be what draws a stored card's stars italic: on a
 *     database 0219 has not reached yet (Supabase's runner lags or fails
 *     silently, docs/ENVIRONMENTS.md §4) such a card is not flagged YET, and
 *     a re-bake then would be one 0219 cannot undo (owner Q2: no stored card
 *     changes its look);
 *   * a card the OLD deployment saved with a span after 0219 ran (the deploy
 *     gap) keeps the bake it was given, stars as typed, until its owner's
 *     next save — the PR's known limit.
 *
 * So on every database the sweep re-bakes only a twin's card (none at merge:
 * the columns are new, and this code bakes every card it saves at v81) and
 * stamps the rest. A row that doesn't carry a twin column (or the back face)
 * → affected, as every scope reads a column it can't see (the readers'
 * selectBakeColumns / selectScopeColumns give a missing late column as NULL).
 */
export function italicTextChanged(card: ScopeCard): boolean {
  if (card.title_markup === undefined || card.printed_subtypes === undefined || card.back_face === undefined) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  return [card.title_markup, card.printed_subtypes, text(back?.title_markup), text(back?.printed_subtypes)].some((t) => hasTextMarkup(t));
}

/**
 * Whether layout v71 (flavour text's upright spans) changed a card's bake:
 * its flavour, or its `back_face`'s, holds a balanced `*…*` pair
 * (hasFlavorMarkup — the predicate the owner's SQL count mirrors). Any
 * template: a frame that draws no flavour is re-baked to the same pixels
 * (read wider than drawn). Every other card bakes byte-identical. A row
 * that doesn't carry the flavour or the back face → affected.
 */
export function flavorMarkupChanged(card: ScopeCard): boolean {
  if (card.flavor_text === undefined || card.back_face === undefined) return true;
  if (hasFlavorMarkup(card.flavor_text)) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  return typeof back?.flavor_text === "string" && hasFlavorMarkup(back.flavor_text);
}

/** The columns of one face the display face sets that can hold a letter
 *  pair: the name, the nickname the title bar prints, the type words (the
 *  card type's own word never holds a zeroed pair) and the artist credit. */
const V72_FACE_TEXT_COLUMNS = ["title", "nickname", "supertype", "printed_types", "artist_credit"] as const;

function faceHoldsZeroedKernPair(face: Record<string, unknown>): boolean {
  for (const column of V72_FACE_TEXT_COLUMNS) {
    const value = face[column];
    if (typeof value === "string" && hasZeroedKernPair(value)) return true;
  }
  const subtypes = Array.isArray(face.subtypes) ? face.subtypes : [];
  return subtypes.some((s) => typeof s === "string" && hasZeroedKernPair(s));
}

/**
 * Whether layout v72 (the display face's collision-guard kerns at 0)
 * changed a card's bake: a text the display face sets — the name, the
 * nickname, the type words, the artist credit — of the card or of its
 * `back_face` (a second part, a back face; a double-faced body also prints
 * the OTHER face's last type word) holds a zeroed pair (hasZeroedKernPair).
 * Any template: a slot set in MPlantin (the 1993 / 1997 type lines, a body
 * footer) or a name in synthesized small caps is re-baked to the same pixels
 * (read wider than drawn). Every other card bakes byte-identical. A row that
 * doesn't carry one of those columns or the back face → affected.
 */
export function kerningGuardsChanged(card: ScopeCard): boolean {
  if (V72_FACE_TEXT_COLUMNS.some((column) => card[column] === undefined) || card.subtypes === undefined || card.back_face === undefined) {
    return true;
  }
  if (faceHoldsZeroedKernPair(card as Record<string, unknown>)) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  return back !== null && faceHoldsZeroedKernPair(back);
}

const nonBlank = (v: unknown): boolean => typeof v === "string" && v.trim().length > 0;
const backFaceOf = (card: ScopeCard): Record<string, unknown> | null =>
  card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;

/**
 * v74's flavour-bar part (TODO 3.19): a card whose front — or back face —
 * holds a flavour text after rules text (or structured rows), so a frame
 * that prints the bar draws it. Any template: a frame without the bar
 * re-bakes to the same pixels (read wider than drawn). A row that doesn't
 * carry the columns → affected.
 */
export function v74FlavorBarChanged(card: ScopeCard): boolean {
  if (card.rules_text === undefined || card.flavor_text === undefined || card.back_face === undefined || card.face_content === undefined) {
    return true;
  }
  if (nonBlank(card.flavor_text) && (nonBlank(card.rules_text) || (card.face_content != null && typeof card.face_content === "object"))) return true;
  const back = backFaceOf(card);
  return Boolean(back && nonBlank(back.flavor_text) && nonBlank(back.rules_text));
}

/** A rules line that opens a bullet mode (rules-layout.ts isBulletRun): the
 *  "•" as a word of its own, text after it. */
const BULLET_MODE_LINE = /(?:^|\n)[^\S\n]*•[^\S\n]+\S/;

/**
 * v74's bullet part (TODO 3.16): a card whose rules text — or its back
 * face's, or its structured rows' (a walker's, a saga's, a station's) —
 * holds a bullet mode. Every other card bakes byte-identical. A row that
 * doesn't carry the columns → affected.
 */
export function v74BulletModesChanged(card: ScopeCard): boolean {
  if (card.rules_text === undefined || card.back_face === undefined || card.face_content === undefined) return true;
  if (typeof card.rules_text === "string" && BULLET_MODE_LINE.test(card.rules_text)) return true;
  const back = backFaceOf(card);
  if (back && typeof back.rules_text === "string" && BULLET_MODE_LINE.test(back.rules_text)) return true;
  return card.face_content != null && JSON.stringify(card.face_content).includes("•");
}

/**
 * v74's title-band part (TODO 3.22): a card on a template whose band is
 * M15LAND's (V74_TITLE_BAND_TEMPLATES) whose name the old 77.5 % band set
 * smaller or cut (fitTitleBand: these bands are `fit: "measured"` and
 * print no cost) — a name that fits both is drawn at the same place and
 * size. A card with a nickname is affected whatever it says (the plate's
 * frames print it in the bar). A row without the columns → affected.
 */
export function v74TitleBandChanged(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (!V74_TITLE_BAND_TEMPLATES.includes(template)) return false;
  if (card.title === undefined || card.nickname === undefined) return true;
  if (nonBlank(card.nickname)) return true;
  const profile = getFrameProfile(template);
  const name = (typeof card.title === "string" ? card.title.trim() : "") || "Untitled Card";
  const old = { ...profile, title: { ...profile.title, rect: { ...profile.title.rect, widthPct: V74_OLD_TITLE_BAND_WIDTH_PCT } } };
  const was = fitTitleBand(old, name, null);
  const now = fitTitleBand(profile, name, null);
  return was?.sizePct !== now?.sizePct || was?.text !== now?.text;
}

/**
 * v74's shadow part (TODO 3.25 / 3.5): a card on a template that declared
 * a px shadow (V74_SHADOW_TEMPLATES) — on a walker frame, only one that
 * prints a starting loyalty (the one value with the outline). A row
 * without the columns → affected.
 */
export function v74ShadowsChanged(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (!V74_SHADOW_TEMPLATES.includes(template)) return false;
  if (!V74_LOYALTY_SHADOW_TEMPLATES.includes(template)) return true;
  return card.loyalty === undefined || nonBlank(card.loyalty);
}

/**
 * Whether layout v75 (the walker's loyalty badges on print, TODO 4.19's
 * badge rail) changed a card's bake, on a template the template scope lets
 * through (V75_WALKER_TEMPLATES): a planeswalker — the renderers' rows are
 * a planeswalker's (showsLoyalty) — whose rows hold anything: its stored
 * rows (`face_content`) or its rules text (resolveLoyaltyRows reads the
 * rows first, the text as the fallback). Every row moves: a badge to the
 * print's place and size, a static ability's text 67 px left — and with it
 * the rows' heights. A walker with no text draws the plain box, as before;
 * a card of another type on a walker body draws the plain box too. A row
 * without the columns → affected.
 */
export function v75WalkerRowsChanged(card: ScopeCard): boolean {
  if (card.card_type === undefined || card.rules_text === undefined || card.face_content === undefined) return true;
  if (card.card_type !== "planeswalker") return false;
  if (typeof card.rules_text === "string" && card.rules_text.trim()) return true;
  const content = card.face_content && typeof card.face_content === "object" ? (card.face_content as { loyalty?: { abilities?: unknown } }) : null;
  return Array.isArray(content?.loyalty?.abilities) && content.loyalty.abilities.length > 0;
}

/**
 * Whether layout v76 (the owner's own mana symbols) changed a card's bake:
 * its cost, rules text, rows (`face_content`) or back face names a custom
 * symbol, `{*CODE}` (hasCustomSymbol — the renderers' own reading) — or its
 * name or nickname does, which a `~` / CARDNAME in the rules draws as text
 * the rules tokenizer then reads (withSelfNames runs before either layout;
 * the back face's name rides its JSON). Any template: a frame that draws no
 * rules text, or a name no `~` names, is re-baked to the same pixels (read
 * wider than drawn). A row without the columns → affected.
 */
export function customSymbolsChanged(card: ScopeCard): boolean {
  if (
    card.cost === undefined ||
    card.rules_text === undefined ||
    card.face_content === undefined ||
    card.back_face === undefined ||
    card.title === undefined ||
    card.nickname === undefined
  ) {
    return true;
  }
  return (
    hasCustomSymbol(card.title) ||
    hasCustomSymbol(card.nickname) ||
    hasCustomSymbol(card.cost) ||
    hasCustomSymbol(card.rules_text) ||
    (card.face_content != null && hasCustomSymbol(JSON.stringify(card.face_content))) ||
    (card.back_face != null && hasCustomSymbol(JSON.stringify(card.back_face)))
  );
}

/**
 * Whether layout v74 (rendering corrections, round 1) changed a card's
 * bake: the union of its parts, each scoped as narrowly as its own
 * predicate allows (owner 2026-10-28).
 */
export function v74Changed(card: ScopeCard): boolean {
  return v74FlavorBarChanged(card) || v74BulletModesChanged(card) || v74TitleBandChanged(card) || v74ShadowsChanged(card);
}

/**
 * Whether layout v44 (the 2003 footer ink, TODO 4.23a) changed a card's
 * bake: every `modernland` card (white on all seven keys), and a `modern`
 * card that paints the BLACK master — the bake's own pick: `modern` has no
 * pair, crowned or artifact-dressed master, so frameMasterKey is
 * pickFrameColorKey of the identities the card keeps. Every other `modern`
 * card (white, blue, red, green, gold, the artifact `c`) prints the same
 * dark ink as before, byte for byte. Any column it needs that the row
 * doesn't carry → affected.
 */
function v44Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style));
  if (template === "modernland") return true;
  if (template !== "modern") return false;
  if (card.color_identity === undefined) return true;
  return pickFrameColorKey((card.color_identity ?? []).filter(isColorIdentity)) === "b";
}

/** A mana token the rules tokenizer draws as a disc: braces around
 *  anything but whitespace (lib/cards/rules-text.ts tokenizeRulesText —
 *  every such token has a pip suffix; "{ }" draws nothing). A regex, not
 *  the tokenizer, so this module stays free of the components tree; a test
 *  holds the two to the same answer. */
const V36_PIP_TOKEN = /\{[^}]*[^}\s][^}]*\}/;

/** Whether a rules text holds an inline pip. */
export function v36HasPip(value: unknown): boolean {
  return typeof value === "string" && V36_PIP_TOKEN.test(value);
}

/** Whether a `face_content` jsonb holds a pip the rows or the rail draw: a
 *  loyalty ability's text, a saga chapter's text or its intro. */
function v36FaceContentHasPip(faceContent: unknown): boolean {
  if (!faceContent || typeof faceContent !== "object") return false;
  const { loyalty, saga } = faceContent as { loyalty?: unknown; saga?: unknown };
  const abilities = loyalty && typeof loyalty === "object" ? (loyalty as { abilities?: unknown }).abilities : undefined;
  if (
    Array.isArray(abilities) &&
    abilities.some((a) => Boolean(a) && typeof a === "object" && v36HasPip((a as { text?: unknown }).text))
  ) {
    return true;
  }
  if (!saga || typeof saga !== "object") return false;
  const { intro, chapters } = saga as { intro?: unknown; chapters?: unknown };
  return (
    v36HasPip(intro) ||
    (Array.isArray(chapters) &&
      chapters.some((ch) => Boolean(ch) && typeof ch === "object" && v36HasPip((ch as { text?: unknown }).text)))
  );
}

/**
 * Whether layout v36 (the second correction round) changed a card's bake:
 * every card on V36_EVERY_CARD_TEMPLATES (the walkers' moved symbol); a
 * card that may draw a listed set's Keyrune glyph (a code in
 * V36_PRINTED_SYMBOL_CODES) on a printed-size template (4.46) — with or
 * without an uploaded icon: the renderers drop an icon URL they may not draw
 * (lib/cards/drawable-media.ts; a pre-0127 row can name an outside host, and
 * which host is "ours" is the deployment's), and then draw the code's glyph,
 * so an icon never rules the glyph out here (a drawable one re-bakes to the
 * same pixels); a card whose PRINTED text has an inline pip (3.31): its
 * rules text unless it is a basic land's or the frame prints none, a saga's
 * chapters, a back face's rules text on the templates that draw it —
 * flavor draws none. Templates are judged as drawn (a {} frame_style is
 * m15). Any column it needs that the row doesn't carry → affected.
 */
function v36Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (V36_EVERY_CARD_TEMPLATES.includes(template)) return true;
  if (card.set_icon_code === undefined) return true;
  if (
    typeof card.set_icon_code === "string" &&
    card.set_icon_code &&
    V36_PRINTED_SYMBOL_TEMPLATES.includes(template) &&
    v36PrintedSymbolCode(card.set_icon_code)
  ) {
    return true;
  }
  if (V36_TEXTLESS_TEMPLATES.includes(template)) return false;
  if ([card.rules_text, card.face_content, card.back_face].some((v) => v === undefined)) return true;
  if (V33_CHAPTER_TEMPLATES.includes(template)) {
    return v36FaceContentHasPip(card.face_content) || v36HasPip(card.rules_text);
  }
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  if (V36_BACK_FACE_TEXT_TEMPLATES.includes(template) && back && v36HasPip(back.rules_text)) return true;
  if (!v36HasPip(card.rules_text)) return false;
  if ([card.card_type, card.supertype, card.subtypes, card.title].some((v) => v === undefined)) return true;
  // The renderers' isBasicLand (lib/cards/watermark.ts): its text is never drawn.
  return (
    basicLandManaKey({
      cardType: card.card_type,
      supertype: card.supertype,
      subtypes: card.subtypes,
      title: card.title,
      rulesText: card.rules_text,
    }) === null
  );
}

/** v49 — the symbols whose drawing changed wherever a card draws them (a
 *  cost or a text, any template, any style): {Q}, {S}, {E}, a Phyrexian
 *  symbol ({W/P}) and the two-colour Phyrexian one ({G/U/P}, drawn for the
 *  first time). Case and inner spaces as the tokenizer reads them. */
const V49_REDRAWN_SYMBOL = /\{\s*(?:[QSE]|[WUBRG]\/P|[WUBRG]\/[WUBRG]\/P)\s*\}/i;

/** Whether a text holds one of v49's redrawn symbols. */
export function v49HasRedrawnSymbol(value: unknown): boolean {
  return typeof value === "string" && V49_REDRAWN_SYMBOL.test(value);
}

/** v49 — the templates whose symbol style already set a rules-text pip flat
 *  ("1997", "2003", and "original" since v48): an inline pip on them is the
 *  same pixels. Every other template drew M15's shadow under it at v48.
 *  Frozen: v49 is history. */
export const V49_FLAT_INLINE_TEMPLATES: readonly string[] = ["retro", "retroland", "modern", "modernland", "agclassic", "alphaland"];

/** v49 — the modal double-faced bodies: each face's flipside strip sets the
 *  OTHER face's cost or mana line as rules-text pips. */
export const V49_FLIPSIDE_TEMPLATES: readonly string[] = ["m15mdfcfront", "m15mdfclandfront", "m15mdfcback", "m15mdfclandback"];

/** Every text of a `face_content` jsonb a walker's rows or a saga's rail
 *  may draw. */
function v49FaceContentTexts(faceContent: unknown): unknown[] {
  if (!faceContent || typeof faceContent !== "object") return [];
  const { loyalty, saga } = faceContent as { loyalty?: unknown; saga?: unknown };
  const out: unknown[] = [];
  const abilities = loyalty && typeof loyalty === "object" ? (loyalty as { abilities?: unknown }).abilities : undefined;
  if (Array.isArray(abilities)) for (const a of abilities) if (a && typeof a === "object") out.push((a as { text?: unknown }).text);
  if (saga && typeof saga === "object") {
    const { intro, chapters } = saga as { intro?: unknown; chapters?: unknown };
    out.push(intro);
    if (Array.isArray(chapters)) for (const ch of chapters) if (ch && typeof ch === "object") out.push((ch as { text?: unknown }).text);
  }
  return out;
}

/**
 * Whether layout v49 (the symbols as printed) changed a card's bake:
 *
 *   - a redrawn symbol (V49_REDRAWN_SYMBOL) anywhere a pip is read — the
 *     cost, the rules text, a walker's rows, a saga's intro and chapters, a
 *     second face's cost and rules text — on ANY template;
 *   - or an inline pip in PRINTED text on a template that shadowed it
 *     (every template but V49_FLAT_INLINE_TEMPLATES): the rules text unless
 *     it is a basic land's (never drawn), a walker's rows, a saga's rail, a
 *     second face's rules text;
 *   - or a modal double-faced body (its strip's pips).
 *
 * Read wider than what is drawn where telling costs more than a re-bake
 * (a redrawn symbol in a text the frame does not print re-bakes to the
 * same pixels). Templates are judged as drawn (a {} frame_style is m15).
 * Any column it needs that the row doesn't carry → affected.
 */
function v49Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  if ([card.cost, card.rules_text, card.face_content, card.back_face].some((v) => v === undefined)) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  const rowTexts = v49FaceContentTexts(card.face_content);
  if ([card.cost, card.rules_text, back?.cost, back?.rules_text, ...rowTexts].some(v49HasRedrawnSymbol)) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (V49_FLIPSIDE_TEMPLATES.includes(template)) return true;
  if (V49_FLAT_INLINE_TEMPLATES.includes(template)) return false;
  if (rowTexts.some(v36HasPip) || v36HasPip(back?.rules_text)) return true;
  if (!v36HasPip(card.rules_text)) return false;
  if ([card.card_type, card.supertype, card.subtypes, card.title].some((v) => v === undefined)) return true;
  // The renderers' isBasicLand (lib/cards/watermark.ts): its text is never drawn.
  return (
    basicLandManaKey({
      cardType: card.card_type,
      supertype: card.supertype,
      subtypes: card.subtypes,
      title: card.title,
      rulesText: card.rules_text,
    }) === null
  );
}

// v50 — the type line in its printed order (TODO 1.20). The order is FROZEN
// here (v50 is history once it ships): a later change to the live order in
// lib/cards/card-display.ts is its own bump, and a test holds the two equal
// while v50 is the latest.
const V50_TYPE_WORD_RANK: Readonly<Record<string, number>> = {
  basic: 0,
  legendary: 1,
  ongoing: 2,
  snow: 3,
  world: 4,
  host: 5,
  elite: 5,
  kindred: 6,
  tribal: 6,
  enchantment: 7,
  artifact: 8,
  land: 9,
  planeswalker: 10,
  creature: 11,
};
const V50_PT_SUBTYPES: readonly string[] = ["vehicle", "spacecraft"];

/** v50's order of a face's words: every unbroken run of ranked words in
 *  rank order (stable), an unranked word where it was. */
function v50Ordered(words: readonly string[]): string[] {
  const out: string[] = [];
  let run: Array<{ word: string; rank: number }> = [];
  const flush = () => {
    out.push(...run.sort((a, b) => a.rank - b.rank).map((entry) => entry.word));
    run = [];
  };
  for (const word of words) {
    const rank = V50_TYPE_WORD_RANK[word.toLowerCase()];
    if (rank === undefined) {
      flush();
      out.push(word);
    } else {
      run.push({ word, rank });
    }
  }
  flush();
  return out;
}

/**
 * Whether layout v50 changed what ONE face prints (the card's own columns,
 * or a `back_face` jsonb): its type line — what v49 printed left of the
 * dash, CHARACTER FOR CHARACTER (the supertype as stored, then the card
 * type; "Token", then the trimmed supertype, on a token), is not what v50
 * prints (the words, split at any whitespace, in printed order). That is a
 * changed order, and also a supertype stored with a double space, a tab or
 * a no-break space between two words: v49 printed the gap as typed and v50
 * prints one space, which moves the line on the bands that do not re-space
 * it (review: flip, split and the full-art basics changed pixels) — or its
 * P/T — a value on a face that is neither a creature nor a token (nor an
 * emblem), has no Vehicle / Spacecraft subtype, and whose supertype says
 * "Creature": v49 printed none.
 */
export function v50FaceChanged(face: {
  card_type?: unknown;
  supertype?: unknown;
  subtypes?: unknown;
  power?: unknown;
  toughness?: unknown;
}): boolean {
  const cardType = typeof face.card_type === "string" ? face.card_type : null;
  if (cardType === "emblem") return false;
  const supertype = typeof face.supertype === "string" ? face.supertype : "";
  const words = supertype.split(/\s+/).filter(Boolean);
  const typeWord = cardType === null || cardType === "token" ? null : cardType.charAt(0).toUpperCase() + cardType.slice(1);
  const v49 = (cardType === "token" ? ["Token", supertype.trim()] : [supertype, typeWord]).filter(Boolean).join(" ");
  const v50 = (cardType === "token" ? ["Token", ...v50Ordered(words)] : v50Ordered(typeWord ? [...words, typeWord] : words)).join(" ");
  if (v49 !== v50) return true;
  if (cardType === "creature" || cardType === "token") return false;
  if (!face.power && !face.toughness) return false;
  if (!words.some((word) => word.toLowerCase() === "creature")) return false;
  const subtypes = Array.isArray(face.subtypes) ? face.subtypes : [];
  return !subtypes.some((s) => typeof s === "string" && V50_PT_SUBTYPES.includes(s.trim().toLowerCase()));
}

/**
 * Whether layout v50 (TODO 1.20) changed a card's bake: v50FaceChanged of
 * the card or of its `back_face` (a second face prints its own type line and
 * P/T; a double-faced body also prints the OTHER face's last type word and
 * P/T, so either face re-bakes both). Any template: no template list. Any
 * column it needs that the row doesn't carry → affected.
 */
function v50Changed(card: ScopeCard): boolean {
  if ([card.card_type, card.supertype, card.subtypes, card.power, card.toughness, card.back_face].some((v) => v === undefined)) {
    return true;
  }
  if (v50FaceChanged(card)) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  return back !== null && v50FaceChanged(back);
}

/** One face's art as v51 reads it: drawn zoomed (≠ 1) about a focal point
 *  that is exactly 0 on an axis — the renderer's own clamps (focal 0–1,
 *  default 0.5; scale 0.5–4, default 1). No art → never. */
function v51FaceChanged(artUrl: unknown, artPosition: unknown): boolean {
  if (typeof artUrl !== "string" || !artUrl) return false;
  const position = artPosition && typeof artPosition === "object" ? (artPosition as Record<string, unknown>) : {};
  const num = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
  const clamped = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const scale = clamped(num(position.scale, 1), 0.5, 4);
  if (scale === 1) return false;
  return clamped(num(position.focalX, 0.5), 0, 1) === 0 || clamped(num(position.focalY, 0.5), 0, 1) === 0;
}

/**
 * Whether layout v51 (the art's zoom about a focal point of exactly 0)
 * changed a card's bake: the front's art, or a back face's (the split's
 * second window, a double-faced back body's own bake), is drawn with a zoom
 * other than 100 % about a focal point that is 0 across or down. Read wider
 * than what is drawn where telling costs more than a re-bake (a back face
 * whose art the frame does not draw re-bakes to the same pixels). Any
 * column it needs that the row doesn't carry → affected.
 */
function v51Changed(card: ScopeCard): boolean {
  if ([card.art_url, card.art_position, card.back_face].some((v) => v === undefined)) return true;
  if (v51FaceChanged(card.art_url, card.art_position)) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  return back !== null && v51FaceChanged(back.art_url, back.art_position);
}

/** v52 — a symbol whose disc is larger than a plain pip's (pipScale ≠ 1 at
 *  v52): a Phyrexian symbol ({W/P}) or the two-colour one ({G/U/P}; two
 *  DIFFERENT colours — the tokenizer reads {G/G/P} as an unknown symbol on
 *  a plain disc, and {C/P} has no symbol) — and the SLASH-LESS spelling a
 *  cost typed by hand may hold ({WP}, {rp}, {WPx}): the tokenizer keeps an
 *  unknown symbol's first two letters, "wp" is the Phyrexian symbol's own
 *  suffix, and both renderers draw it on the larger disc. Case and outer
 *  spaces as the tokenizer reads them. A regex, not the tokenizer, so this
 *  module stays free of the components tree; a test holds it to pipScale
 *  while v52 is the latest. Frozen: a later change of a disc's size is its
 *  own bump. */
const V52_LARGER_DISC = /\{\s*(?:[WUBRG]\/P\s*\}|([WUBRG])\/(?!\1)[WUBRG]\/P\s*\}|[WUBRG]P[^}]*\})/i;

/** Whether a cost holds a symbol v52 measures wider than a plain pip. */
export function v52HasLargerDisc(value: unknown): boolean {
  return typeof value === "string" && V52_LARGER_DISC.test(value);
}

/**
 * Whether layout v52 (a name's room before a detached cost of Phyrexian
 * symbols, TODO 6.16d) changed a card's bake, on a template the template
 * scope lets through (V52_DETACHED_COST_TEMPLATES): its own cost holds a
 * symbol on a larger disc. Read wider than what moves — a short name keeps
 * its size and place whatever the cost, and re-bakes to the same pixels —
 * where telling would mean running the fit. A back face's cost is never
 * drawn in a detached box. A row that doesn't carry the cost → affected.
 */
function v52Changed(card: ScopeCard): boolean {
  if (card.cost === undefined) return true;
  return v52HasLargerDisc(card.cost);
}

/** v53 — a SPLIT disc that is not a Phyrexian one, as the tokenizer reads a
 *  symbol (components/cards/mana-cost-glyphs.tsx classifyInner →
 *  lib/cards/rules-text.ts hybridHalves): a hybrid of two DIFFERENT colours
 *  ({W/U}; {W/W} is an unknown symbol on a plain disc), the twobrid {2/W}
 *  (no other number has a split disc), and the slash-less spellings a hand
 *  may type — an unknown symbol keeps its first two characters, and "wu",
 *  "2w" and "cw" are split discs' own suffixes ({WU}, {2W}, {CW}, {WUP}).
 *  v53 drew them LARGE for the first time. Case and outer spaces as the
 *  tokenizer reads them. A regex, not the tokenizer, so this module stays
 *  free of the components tree; a test holds both regexes to isLargePip
 *  while v53 is the latest. Frozen. */
const V53_SPLIT_DISC = /\{\s*(?:([WUBRG])\/(?!\1)[WUBRG]\s*\}|2\/[WUBRG]\s*\}|([WUBRG2C])(?!\2)[WUBRG][^}]*\})/i;
/** v53 — a Phyrexian symbol, one colour or two, and its slash-less spelling
 *  ({W/P}, {G/U/P}, {WP}): large since v49, on v53's factors since v53. */
const V53_PHYREXIAN_DISC = /\{\s*(?:[WUBRG]\/P\s*\}|([WUBRG])\/(?!\1)[WUBRG]\/P\s*\}|[WUBRG]P[^}]*\})/i;

/** Whether a text holds a hybrid or twobrid symbol as v53 reads it. */
export function v53HasSplitDisc(value: unknown): boolean {
  return typeof value === "string" && V53_SPLIT_DISC.test(value);
}
/** Whether a text holds a Phyrexian symbol as v53 reads it. */
export function v53HasPhyrexianDisc(value: unknown): boolean {
  return typeof value === "string" && V53_PHYREXIAN_DISC.test(value);
}

/**
 * Whether layout v53 (the large pips as printed, TODO 3.21) changed a
 * card's bake, on ANY template:
 *
 *   - a hybrid or twobrid symbol anywhere a pip is read — the cost, the
 *     rules text, a walker's rows, a saga's intro and chapters, a second
 *     face's cost and rules text: its disc grew from a plain pip's;
 *   - or a Phyrexian symbol in a TEXT (the rules text, the rows, the rail,
 *     a second face's rules text): ×1.2 → ×1.28;
 *   - or a Phyrexian symbol in a COST (the card's or a second face's) on a
 *     template that draws it at another factor than before — the 2003
 *     frame's pair (V53_LARGER_COST_TEMPLATES: 79 → 85 px) and the modal
 *     double-faced bodies (V49_FLIPSIDE_TEMPLATES: the strip sets the other
 *     face's cost as text pips). In every other cost it keeps ×1.2.
 *
 * Read wider than what is drawn where telling costs more than a re-bake (a
 * symbol in a text the frame does not print re-bakes to the same pixels).
 * Templates are judged as drawn (a {} frame_style is m15). Any column it
 * needs that the row doesn't carry → affected.
 */
function v53Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  if ([card.cost, card.rules_text, card.face_content, card.back_face].some((v) => v === undefined)) return true;
  const back = card.back_face && typeof card.back_face === "object" ? (card.back_face as Record<string, unknown>) : null;
  const costs = [card.cost, back?.cost];
  const texts = [card.rules_text, back?.rules_text, ...v49FaceContentTexts(card.face_content)];
  if ([...costs, ...texts].some(v53HasSplitDisc)) return true;
  if (texts.some(v53HasPhyrexianDisc)) return true;
  if (!costs.some(v53HasPhyrexianDisc)) return false;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  return V53_LARGER_COST_TEMPLATES.includes(template) || V49_FLIPSIDE_TEMPLATES.includes(template);
}

/** The frozen v33 template lists, for the test that pins them to the
 *  profiles. */
export const V33_SCOPE_TEMPLATES = {
  textless: V33_TEXTLESS_TEMPLATES,
  chapters: V33_CHAPTER_TEMPLATES,
} as const;

/**
 * Whether layout v80 (the Future Sight frame's follow-ups) changed a card's
 * bake, on a template the template scope lets through (`future`,
 * `futureland`): a card on `futureland` painting `w` `u` `b` `r` or `g`
 * (the land in one colour, its plate the colour's), or a COLOURLESS card on
 * `future` whose type words say no Artifact (the lilac see-through frame).
 * A colourless artifact paints `a` — the bytes `c` held — and every other
 * key either master as before. A row that doesn't carry what this reads →
 * affected.
 */
function v80Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined || card.color_identity === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  const key = pickFrameColorKey((card.color_identity ?? []).filter(isColorIdentity));
  if (template === "futureland") return ["w", "u", "b", "r", "g"].includes(key);
  if (template !== "future" || key !== "c") return false;
  if (card.card_type === undefined || card.supertype === undefined) return true;
  const artifact =
    card.card_type === "artifact" || (card.supertype ?? "").split(/\s+/).some((word) => word.toLowerCase() === "artifact");
  return !artifact;
}

/**
 * Whether layout v83 (the Room's rims ramped across the doors' seam) changed
 * a card's bake, on `room` (the template scope): its two doors paint two
 * DIFFERENT masters — components/cards/frame-layer.tsx partColorSplitFor's
 * rule, which the ramp's pieces draw on (AnatomyFacts.partSeam): the switch
 * on (`frame_style.partColor === true`), the first door's colours
 * (`frame_style.firstPartColor`, else the card's) and the second's
 * (`back_face.color_identity`, else the first door's) picking two keys
 * (pickFrameColorKey — the Room dresses no master by type). Every other
 * Room bakes byte-identical. A row without what this reads → affected.
 */
function v83Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined || card.color_identity === undefined || card.back_face === undefined) return true;
  const style = (card.frame_style ?? {}) as { partColor?: unknown; firstPartColor?: unknown };
  if (style.partColor !== true) return false;
  const list = (value: unknown) => (Array.isArray(value) && value.length > 0 && value.every(isColorIdentity) ? value : null);
  const first = list(style.firstPartColor);
  const second = list((card.back_face as { color_identity?: unknown } | null)?.color_identity);
  if (!first && !second) return false;
  const own = pickFrameColorKey((card.color_identity ?? []).filter(isColorIdentity));
  const leftKey = first ? pickFrameColorKey(first) : own;
  const rightKey = second ? pickFrameColorKey(second) : leftKey;
  return leftKey !== rightKey;
}

/**
 * Whether layout v85 (the Room's door names at print size, its set symbol's
 * dark keyline) changed a card's bake, on `room` or `m15borderlessroom` (the
 * template scope):
 *   * the keyline — a Keyrune set symbol (`set_icon_code`) on an uncommon,
 *     a rare or a mythic (ROOM_DARK_KEYLINE_RARITIES): outlined in black now.
 *     Read wider than drawn: an uploaded icon (`set_icon_url`), which wins
 *     over the code and wears no keyline, is not ruled out;
 *   * a door's name — the front's (`title`, `cost`) or the second door's
 *     (`back_face.title`, `.cost`) — whose fit (fitTitleBand) sets it at
 *     another size or cuts it otherwise once its band keeps no gap before
 *     the cost (ROOM_TITLE `bandGapPct`). A name that fitted the old room
 *     at the same size draws at the same place: the band's gap only spaces
 *     a name and a cost that fill it. A name with italic words
 *     (`title_markup`, the back face's) is affected whatever it says.
 * Every other Room bakes byte-identical. A row without what this reads →
 * affected.
 */
function v85Changed(card: ScopeCard): boolean {
  if (card.frame_style === undefined) return true;
  const template = normalizeFrameTemplate(templateOfFrameStyle(card.frame_style), card);
  if (!V85_ROOM_TEMPLATES.includes(template)) return false;
  if (card.rarity === undefined || card.set_icon_code === undefined) return true;
  if (nonBlank(card.set_icon_code) && (ROOM_DARK_KEYLINE_RARITIES as readonly string[]).includes(card.rarity ?? "common")) return true;
  if (card.title === undefined || card.cost === undefined || card.title_markup === undefined || card.back_face === undefined) return true;
  const profile = getFrameProfile(template);
  const doorChanged = (slot: TextSlot, name: string, cost: unknown, markup: unknown): boolean => {
    if (!nonBlank(cost)) return false;
    if (typeof markup === "string" && hasTextMarkup(markup)) return true;
    const layout = { title: slot, costSizePct: profile.costSizePct, symbolStyle: profile.symbolStyle };
    const was = fitTitleBand({ ...layout, title: { ...slot, bandGapPct: undefined } }, name, cost as string, "landscape");
    const now = fitTitleBand(layout, name, cost as string, "landscape");
    return was?.sizePct !== now?.sizePct || was?.text !== now?.text;
  };
  const front = (typeof card.title === "string" ? card.title.trim() : "") || "Untitled Card";
  if (doorChanged(profile.title, front, card.cost, card.title_markup)) return true;
  const back = backFaceOf(card);
  const secondSlot = profile.secondFace?.title;
  if (!back || !secondSlot) return false;
  const second = (typeof back.title === "string" ? back.title.trim() : "") || "Untitled";
  return doorChanged(secondSlot, second, back.cost, back.title_markup);
}

/**
 * Bumps that changed the output of only SOME cards regardless of template,
 * keyed by the version they introduced: the predicate says whether a card's
 * bake actually changed. Cards it returns false for are stamped current by
 * the sweep / update flow without a re-render, and never see the "newer
 * look" badge. Template scoping (above) and card scoping compose: a version
 * affects a card only when both say so.
 */
export const VERSION_SCOPES: Readonly<Record<number, (card: ScopeCard) => boolean>> = {
  // v23 — the default set mark's COMMON colourway changed; uncommon / rare /
  // mythic and any card with a custom icon render exactly as before.
  // A row that doesn't carry `rarity` can't be judged → conservative.
  23: (card) =>
    card.rarity === undefined ||
    (!card.set_icon_url && !card.set_icon_code && card.rarity === "common"),
  // v26 — only the ETCHED finish's overlay changed, on any template. A row
  // that doesn't carry frame_style can't be judged → conservative.
  26: (card) => card.frame_style === undefined || finishOfFrameStyle(card.frame_style) === "etched",
  // v28 — only the FOIL finish's overlay changed, on any template.
  28: (card) => card.frame_style === undefined || finishOfFrameStyle(card.frame_style) === "foil",
  // v29 — the round-5 leftovers: every track's scope, OR'd (v29Changed).
  29: v29Changed,
  // v33 — the rules layout: every card that prints text (v33PrintsText).
  33: v33PrintsText,
  // v34 — the token release: every card on the two token frames (4.49) and
  // a token's changed wording on any template (3b.15) — v34Changed.
  34: v34Changed,
  // v35 — the art-area corrections: every card on the templates whose art
  // slot moved, and a colourless card with art on the three whose
  // see-through master gained or moved its under-frame art — v35Changed.
  35: v35Changed,
  // v36 — the second correction round: every walker card, a listed
  // set's printed-size glyph, an inline pip — v36Changed.
  36: v36Changed,
  // v44 — the 2003 footer ink: every `modernland` card and a `modern` card
  // on the black master — v44Changed.
  44: v44Changed,
  // v49 — the symbols as printed: a redrawn symbol anywhere, or an inline
  // pip that lost M15's shadow — v49Changed.
  [SYMBOLS_PRINT_LAYOUT_VERSION]: v49Changed,
  // v50 — the type line in its printed order + a land creature's P/T
  // (1.20): a face whose line or P/T changes — v50Changed.
  [TYPE_LINE_ORDER_LAYOUT_VERSION]: v50Changed,
  // v51 — the art's zoom about a focal point of exactly 0: a face with
  // art, a zoom ≠ 1 and focalX or focalY 0 — v51Changed.
  [ART_FOCAL_ZERO_LAYOUT_VERSION]: v51Changed,
  // v52 — a name's room before a detached cost of Phyrexian symbols
  // (6.16d): on the four detached-cost templates (the template scope), a
  // cost that holds a larger disc — v52Changed.
  [TITLE_ROOM_SCALED_PIPS_LAYOUT_VERSION]: v52Changed,
  // v53 — the large pips as printed (3.21): a hybrid or twobrid symbol
  // anywhere, a Phyrexian one in a text, or in a cost on the 2003 pair and
  // the modal bodies — v53Changed.
  [LARGE_PIPS_LAYOUT_VERSION]: v53Changed,
  // v56 — the Universes Beyond triangle as printed: on the three frames
  // (the template scope), a card whose stamp switch asks for one —
  // v56Changed.
  [UB_STAMP_TONES_LAYOUT_VERSION]: v56Changed,
  // v57 — the see-through colourless Universes Beyond spell frame: on
  // `m15ub` (the template scope), a card that paints the colourless master
  // — v57Changed.
  [UB_SEE_THROUGH_C_LAYOUT_VERSION]: v57Changed,
  // v61 — the cost row as current print draws it: on the 39 templates (the
  // template scope), a card that draws a cost — v61Changed.
  [COST_ROW_PRINT_LAYOUT_VERSION]: v61Changed,
  // v71 — flavour text's upright spans: on any template, a card whose
  // flavour (or its back face's) holds a `*…*` pair — flavorMarkupChanged.
  [FLAVOR_MARKUP_LAYOUT_VERSION]: flavorMarkupChanged,
  // v72 — the display face's collision-guard kerns at 0: on any template, a
  // card whose name, nickname, type words or credit (or its back face's)
  // holds a zeroed pair — kerningGuardsChanged.
  [DISPLAY_KERNING_LAYOUT_VERSION]: kerningGuardsChanged,
  // v74 — rendering corrections, round 1: the union of its parts —
  // v74Changed.
  [RENDERING_CORRECTIONS_1_LAYOUT_VERSION]: v74Changed,
  // v75 — the walker's badges on print: on the three walker bodies (the
  // template scope), a planeswalker that draws ability rows —
  // v75WalkerRowsChanged. (Its 750 px part never reaches a stored bake:
  // LIVE_RENDER_SCOPES.)
  [WALKER_BADGES_LAYOUT_VERSION]: v75WalkerRowsChanged,
  // v76 — the owner's own mana symbols: on any template, a card whose cost,
  // rules text, rows, back face, name or nickname names `{*CODE}` —
  // customSymbolsChanged.
  [CUSTOM_SYMBOLS_LAYOUT_VERSION]: customSymbolsChanged,
  // v79 — the see-through colourless Case: on `case` (the template scope), a
  // card that paints the colourless master — v79Changed.
  [CASE_SEE_THROUGH_C_LAYOUT_VERSION]: v79Changed,
  // v80 — the Future Sight frame's follow-ups: on `future` and `futureland`
  // (the template scope), a land painting one colour, or a colourless card
  // that is no artifact on the spell frame — v80Changed.
  [FUTURE_FOLLOWUPS_LAYOUT_VERSION]: v80Changed,
  // v81 — italic text: on any template, a card with a styled display twin
  // (a name or subtypes) — italicTextChanged. Never a rules-area span: the
  // sweep must not draw a stored card's stars italic (migration 0219).
  [ITALIC_TEXT_LAYOUT_VERSION]: italicTextChanged,
  // v83 — the Room's rims ramped across the doors' seam: on `room` (the
  // template scope), a Room whose doors paint two masters — v83Changed.
  [ROOM_RIM_FADE_LAYOUT_VERSION]: v83Changed,
  // v85 — the Room's door names at print size and its set symbol's dark
  // keyline: on `room` and `m15borderlessroom` (the template scope), a Room
  // whose door name the fit now sets differently, or an uncommon, rare or
  // mythic with a Keyrune set symbol — v85Changed.
  [ROOM_DOOR_NAMES_LAYOUT_VERSION]: v85Changed,
};

/**
 * Bumps whose change reached ONLY the live 750 px render — never a stored
 * bake, which is always the HD preset (lib/cards/bake-render.ts,
 * rebake-batch.ts; the 600 px thumb and every 750 px surface that has a
 * bake are that PNG downscaled, lib/render/stored-render.ts
 * fitStoredRender). The sweep never reads this table: there is nothing
 * stored to re-bake. What reads it is the visual matrix's bake
 * (tests/visual/bake.visual.ts), whose 750 px cases are Satori renders:
 * a 750 px case the probe names counts as in its bump's scope.
 *
 *   "measured-line" — v75 (TODO 3.37 (d)): a measured name or type line
 *   whose fit SHRINKS it, set at the stored HD bake's px ÷ 2 instead of its
 *   own floored px (lib/cards/render-tiers.ts measuredLinePx) — exactly the
 *   renders the probe (probeLiveShrunkLines) sees take that path, on every
 *   template and face: the front's name and type line, the adventure page's,
 *   a `fitLines` second face's, an unturned measured second face's.
 */
export const LIVE_RENDER_SCOPES: Readonly<Record<number, "measured-line">> = {
  [WALKER_BADGES_LAYOUT_VERSION]: "measured-line",
};

/** The live-only scopes a render stamped `stampedVersion` has missed since
 *  (versions above it, up to `currentVersion`). */
export function liveRenderScopesSince(stampedVersion: number, currentVersion: number = CARD_LAYOUT_VERSION): Array<"measured-line"> {
  return Object.entries(LIVE_RENDER_SCOPES)
    .filter(([v]) => Number(v) > stampedVersion && Number(v) <= currentVersion)
    .map(([, scope]) => scope);
}

/** `frame_style.finish` from the jsonb column, or null when absent (= regular). */
export function finishOfFrameStyle(frameStyle: unknown): string | null {
  if (!frameStyle || typeof frameStyle !== "object") return null;
  const finish = (frameStyle as { finish?: unknown }).finish;
  return typeof finish === "string" && finish ? finish : null;
}

/** `frame_style.template` from the jsonb column, or null when absent. */
export function templateOfFrameStyle(frameStyle: unknown): string | null {
  if (!frameStyle || typeof frameStyle !== "object") return null;
  const template = (frameStyle as { template?: unknown }).template;
  return typeof template === "string" && template ? template : null;
}

/**
 * True when a stored render baked at `layoutVersion` no longer matches what
 * the current renderer would produce for a card on `template`.
 *
 *   null version → stale (never versioned, or marked stale by a frame-profile
 *   override save). A version at or above the current one → current. In
 *   between → stale only if some later bump touched every template or this
 *   one (an unknown template is treated as touched — conservative).
 */
export function isRenderStale(
  layoutVersion: number | null | undefined,
  template: string | null | undefined,
  scoped: Readonly<Record<number, readonly string[]>> = TEMPLATE_SCOPED_VERSIONS,
  current: number = CARD_LAYOUT_VERSION,
  card?: ScopeCard,
  scopes: Readonly<Record<number, (card: ScopeCard) => boolean>> = VERSION_SCOPES,
): boolean {
  if (layoutVersion == null || !Number.isFinite(layoutVersion)) return true;
  return pendingVersions(layoutVersion, template, card, { scoped, scopes, current }).length > 0;
}

/**
 * The bumps between a card's baked version and `current` that actually
 * changed ITS output — template scope and card scope both have to say so.
 * Empty = the stored bake still matches the current renderer.
 */
function pendingVersions(
  layoutVersion: number,
  template: string | null | undefined,
  card: ScopeCard | undefined,
  opts: {
    scoped?: Readonly<Record<number, readonly string[]>>;
    scopes?: Readonly<Record<number, (card: ScopeCard) => boolean>>;
    current?: number;
  } = {},
): number[] {
  const scoped = opts.scoped ?? TEMPLATE_SCOPED_VERSIONS;
  const scopes = opts.scopes ?? VERSION_SCOPES;
  const current = opts.current ?? CARD_LAYOUT_VERSION;
  // Judge by the template the card is DRAWN on when we can tell: a known
  // template, a RETIRED one read as its replacement (retiredFrameTemplate,
  // TODO 4.54 — with the card's text when the row carries it), or a
  // frame_style that was read ({} or an unknown value draws
  // DEFAULT_FRAME_TEMPLATE — the rule lib/cards/frame-override-stale.ts
  // uses; 272 production cards carry frame_style = {}). A caller that didn't
  // supply frame_style can't tell → conservative (touched), as
  // lib/render/stored-render.ts documents.
  const drawn =
    template != null || (card !== undefined && card.frame_style !== undefined)
      ? normalizeFrameTemplate(template, card)
      : null;
  const pending: number[] = [];
  for (let version = layoutVersion + 1; version <= current; version += 1) {
    const templates = scoped[version];
    const templateHit = !templates || drawn === null || templates.includes(drawn);
    const predicate = scopes[version];
    // No card to judge by → conservative (affected).
    const cardHit = !predicate || !card || predicate(card);
    if (templateHit && cardHit) pending.push(version);
  }
  return pending;
}

// ---------------------------------------------------------------------------
// Rollout policy — WHO gets to trigger the re-bake for a bump.
//
//   "sweep"  — the platform refreshes every affected card centrally (the
//              automatic re-bake cron; scripts/rebake-renders.mjs by hand).
//              For changes that must not linger: watermark policy, a broken
//              bake, a wrong emblem.
//   "opt-in" — the owner decides, through the "newer look" badge and the
//              update walkthrough. For taste changes (typography, spacing).
//
// The sweep never re-bakes, and never stamps, a card whose only pending
// bumps are opt-in — stamping would erase the badge the owner is meant to
// see. This is what the v22 decision ("don't sweep; let users decide")
// looked like in a conversation until a later sweep for v23 re-rendered
// 329 cards that were still on v21 (2026-09-16). Policy now lives here.
// Versions not listed are historical and count as "sweep".
// ---------------------------------------------------------------------------

export type RolloutPolicy = "sweep" | "opt-in";

export const VERSION_ROLLOUT: Readonly<Record<number, RolloutPolicy>> = {
  [ROOM_DOOR_NAMES_LAYOUT_VERSION]: "sweep", // the Room's door names at print size and its set symbol's dark keyline (TODO 4.27, "Room follow-ups" (c) and (d); owner decision 2026-12-21): print sets every door name at the full 76 px where ours kept the landscape band's 42 px gap before the cost and set ten long names 1–13 % small, and outlines an uncommon's, a rare's and a mythic's set symbol in black where ours drew white — a correction of our own fit and keyline against the prints after the owner's before / after sheet, template-scoped to `room` and `m15borderlessroom` and card-scoped (v85Changed), never a badge
  [ROOM_HAIRLINE_LAYOUT_VERSION]: "sweep", // the Room's left border without its hairline (TODO 4.27, "Room follow-ups" (a)): every room/<key> master carried a light column down x 149 (rows 72–1270) that no printed Room has — split's soft edge column read unmoved while the left body moved 5 px right; the masters rebuilt with that one column black. A correction of our own master against the prints after the owner's before / after sheet, template-scoped to `room` (every card on it), never a badge
  [DUNGEON_PRINT_LAYOUT_VERSION]: "sweep", // the dungeon on its prints (TODO 4.86 PR 4): the entry line on the stone above the map (CLB #20 Undercity), a short room's name and effect on one line (AFR #20 Mad Mage), the walls in print's granite and the keyline band across the gaps — a correction of our own drawing against the prints after the owner's before / after sheet, template-scoped to `dungeon` (an unticked tone saves no card: no public or unlisted dungeon unless a tone was ticked before merge), never a badge
  [ROOM_RIM_FADE_LAYOUT_VERSION]: "sweep", // the Room's rims ramped across the doors' seam (TODO 4.27, Room PR 2; owner decision 3): a two-colour Room whose doors paint two masters fades its three cross-door rims from one door's colour into the other's as print does (DSK #227 / #230 / #235), where they switched at the seam — a correction of our own seam against the prints after the owner's before / after sheet, template-scoped to `room` and card-scoped (v83Changed: none public or unlisted on production at merge), never a badge
  [ITALIC_TEXT_LAYOUT_VERSION]: "sweep", // italic text (`*…*` spans, owner-approved 2026-12-10): an ADDITION that changes no stored card — migration 0219 flags every stored card whose rules areas or Types words held a span (its stars keep printing as typed). Card-scoped to the display twins alone (italicTextChanged: none stored at merge), so on ANY database — 0219 applied or not yet — the sweep stamps and re-bakes nothing. "sweep", not "opt-in": an opt-in bump badges, and a new opt-in version re-notifies every owner still holding a v22 newer look (render-update-notify keys on latestOptInVersion); never a badge
  [CASE_SEE_THROUGH_C_LAYOUT_VERSION]: "sweep", // the see-through colourless Case MKM #1 prints (4.5e PR 3) where `case/c` was the artifact frame standing in — ticked on production at v78 on the stand-in (that tick publishes nothing now), no public or unlisted Class / Case card at merge: the visual gate records the master swap as a bump; re-bakes a colourless Case only
  [FUTURE_FOLLOWUPS_LAYOUT_VERSION]: "sweep", // the Future Sight frame's follow-ups (TODO 4.15b / 4.15c, #882): the land in one colour (Dryad Arbor's build) where futureland w u b r g drew the plain land, and the lilac see-through frame for a colourless non-artifact on future where c drew the artifact frame — a correction of looks production had ticked by eye on their stand-ins (2026-12-07, v78), card-scoped (v80Changed); no public or unlisted card on either at merge; the owner signs off the before / after (the PR's sheets) — never a badge
  [MH2_SKETCH_WALKER_BADGES_LAYOUT_VERSION]: "sweep", // the MH2 sketch walker's own white loyalty badges (print's, the M15 badges inverted; owner 2026-12-05) where it drew the M15 set's dark ones — template-scoped to mh2sketchpw, which no card is saved on at merge (never ticked before it: an unticked frame saves no card), so the sweep re-bakes nothing; never a badge
  [LANDSCAPE_LEGAL_LINE_LAYOUT_VERSION]: "sweep", // the pipglyph.com mark on split and battle down the left border in print's legal-line column, turned with the card (owner 2026-11-30), where it lay flat in the bottom border; a paid clean download's footer text there too — a correction of what both renderers drew against the prints (MH2 #123, MOM #149), template-scoped to the two (no public or unlisted card on either at merge), never a badge
  [CUSTOM_SYMBOLS_LAYOUT_VERSION]: "sweep", // the card owner's own mana symbols ({*CODE}: the symbol's picture, else a placeholder disc; owner 2026-11-09) — where both renderers drew nothing; card-scoped to texts that name a code (no public or unlisted card at merge), never a badge
  [WALKER_BADGES_LAYOUT_VERSION]: "sweep", // the walker's loyalty badges on print (4.19's badge rail, owner 2026-10-28): the badge at the frame's edge at the print's size with the colon, the long minus, a static ability's text at the print's margin — a correction of what both renderers drew against every walker print, card-scoped to walkers that draw ability rows, never a badge; plus 3.37 (d), the long name at the 750 px live render, which re-bakes nothing (LIVE_RENDER_SCOPES)
  [ADVENTURE_NYX_LAYOUT_VERSION]: "sweep", // the adventure's left-page paper toned onto print (4.26a) and the Nyx Constellation's lower half re-sourced from Card Conjurer onto print, its type band with its bar (4.17f) — corrections of two looks against their own prints after the owner's before / after sheet, never a badge
  [DISPLAY_KERNING_LAYOUT_VERSION]: "sweep", // Beleren's collision-guard kerns at 0 (K→y, R→j, f→l, f→i… — 21 pairs): the letters set tight as every print sets them, no more "K ylox" / "Snuff ler" — a correction of what both renderers printed; card-scoped to the names, type words and credits that hold a pair, never a badge
  [RENDERING_CORRECTIONS_1_LAYOUT_VERSION]: "sweep", // rendering corrections round 1 (3.5 / 3.16 / 3.19 / 3.22 / 3.25, owner 2026-10-28): the flavour bar, modal bullets, the land title band, card-relative shadows and the four-way outline — corrections of what both renderers drew against the prints, one sweep, never a badge
  [FLAVOR_MARKUP_LAYOUT_VERSION]: "sweep", // flavour text's upright `*…*` spans (owner 2026-10-28): the words set roman, the stars never drawn — a correction of what both renderers printed, against every print that marks them; card-scoped to the flavours that hold a pair, never a badge
  20: "sweep", // display always watermarked — must not linger
  21: "sweep", // re-do of the v20 sweep with the billing flag set
  22: "opt-in", // rules-text typography standard — owner's call
  23: "sweep", // default set mark for commons — one emblem across a set
  24: "sweep", // Card Conjurer M15 swap — a platform correction, owner-approved
  25: "sweep", // frame-review follow-ups (Alpha P/T, brand mark, Dragon Wing)
  26: "sweep", // etched finish — the baked left-edge strip was a bug, not a look
  27: "sweep", // owner decisions: Alpha re-cut + ink, Dragon Wing split, Ghostfire, pw title bar
  28: "sweep", // foil finish — it never reached a saved image
  29: "sweep", // round-5 leftovers: word spacing, pw rows, Alpha ink, stats, foil backdrops, aftermath
  30: "sweep", // fullartland re-sourced from Card Conjurer (4.39) — a frame swap, never an owner badge
  31: "sweep", // one corner radius (3.26): the bake's rounded corner, every card — a correction, never a badge
  32: "sweep", // one M15-era title / type size (4.20): the family's print sizes — a platform correction, never a badge
  33: "sweep", // rules text by its real lines at the prints' spacing (3.29) — a measurement correction, never a badge
  34: "sweep", // token release: P/T plate, type line + symbol on the token frames (4.49), "Token" first (3b.15) — a platform correction
  35: "sweep", // art-area corrections: CC M15 art slot (4.4 (2)), under-frame art from the border (4.17a), nyx / fullart / m15pw-c (4.17b)
  36: "sweep", // correction round 2: inline pips on the capitals (3.31), printed set-symbol sizes (4.46), walker symbol (4.47)
  37: "sweep", // nyx's type bar + text box darkened to the THB prints (4.17e) — a correction, never a badge
  38: "sweep", // the portrait layouts re-sourced from Card Conjurer (4.21a) — a frame swap, never a badge
  39: "sweep", // flip's lower half re-cut + aftermath's cost onto the prints (4.21a follow-up) — a correction, never a badge
  40: "sweep", // the modal backs' flipside strip toned onto the prints + the transform front's reverse P/T made a rules float (5.1d) — corrections on bodies no card uses yet, never a badge
  41: "sweep", // the modal strip rider (5.1c): an addition the visual gate records as a bump on the four modal faces — 0 cards on them, never a badge
  [SAGA_RAIL_LAYOUT_VERSION]: "sweep", // the saga rebuilt from Card Conjurer (4.21c): the ribbon in the master, the printed rail — a correction after the owner's sheet, never a badge
  43: "sweep", // the landscape layouts re-sourced from Card Conjurer (4.21b): split and battle — a frame swap on two templates no public card uses, never a badge
  44: "sweep", // the 2003 artist line white on the black frame and on lands (4.23a) — a legibility correction against the prints on combos no stored card uses, never a badge
  [RETRO_1997_LAYOUT_VERSION]: "sweep", // the 1997 frame on the original cards (4.10a): masters, ink, footer, sizes, symbols — a correction on a pair no stored card uses, never a badge
  [MODERN_2003_LAYOUT_VERSION]: "sweep", // the 2003 frame's one sweep (4.10b): masters, P/T box, sizes, footer, symbols — a correction of a live pair against its prints after the owner's before / after sign-off, never a badge
  [ALPHA_1993_LAYOUT_VERSION]: "sweep", // the 1993 frame on its prints (4.10c): sizes, faces, the `Illus.` credit, the P/T, the original symbols — a correction of a pair against Alpha / Beta after the owner's before / after sheet (4 stored cards), never a badge
  [TYPE_LINE_ORDER_LAYOUT_VERSION]: "sweep", // the type line in its printed order + the P/T of a land creature (1.20) — a correction of what a face prints; 0 public or unlisted stored cards in scope, never a badge
  [TITLE_ROOM_SCALED_PIPS_LAYOUT_VERSION]: "sweep", // a name's room before a detached cost of Phyrexian symbols (6.16d) — a correction of a fit that ran the name under the pips; 0 public or unlisted stored cards in scope, never a badge
  [STATION_BANDS_LAYOUT_VERSION]: "sweep", // the station frame on print's band rule, numeral sizes and ring tone (4.27a, PR 2) — a correction on a frame not offered yet
  [NYX_PRINT_TONES_LAYOUT_VERSION]: "sweep", // the Nyx Constellation frame's rim on the family's tones THB #258–268 wear (owner Rounds 59 / 61) — a correction of a look against its own print on a frame never ticked, never a badge
  [UB_STAMP_TONES_LAYOUT_VERSION]: "sweep", // the Universes Beyond triangle as printed (4.25 follow-up): "auto" on every rarity, the matte triangle of a common / uncommon, the hologram's tone — a correction of the stamp against the frame's own print on three frames a day old, never a badge
  [UB_SEE_THROUGH_C_LAYOUT_VERSION]: "sweep", // the see-through colourless Universes Beyond spell frame (4.25 follow-up): an addition the visual gate records as a bump on a combo no card can be on (never ticked, offered nowhere) — never a badge
  [TOKEN_ARCH_PRINT_LAYOUT_VERSION]: "sweep", // the 2014–19 arch token on its prints (4.53): the gold small-caps name and the art slot on the window — a correction of the four arch frames against their own prints, never a badge
  [WALKER_COST_ROW_LAYOUT_VERSION]: "sweep", // the planeswalker's cost row and name on its prints (pips 132 → 128 px, the name 4 px up) — a correction of the three walker frames against their own prints, never a badge
  [TARKIR_DRAGON_LAYOUT_VERSION]: "sweep", // the MUL Tarkir dragon-wing showcase re-sourced from Card Conjurer (4.11): its masters with the printed black border, the pack's plates and the M15 pack's text layout on the pack's own bars — a correction of the look against its own prints on a frame never ticked, never a badge
  [TARKIR_MSE_LAYOUT_VERSION]: "sweep", // the Tarkir: Dragonstorm draconic and ghostfire showcases (4.11 / 4.35): the printed black border painted under their MSE masters, the draconic on M15's slots, both at the M15-era family's sizes with their art slots on the window — a correction of two looks against their own prints on frames never ticked, never a badge
  [AVATAR_BLOOMBURROW_LAYOUT_VERSION]: "sweep", // the Avatar elemental and Bloomburrow woodland showcases (4.11 / 4.35): the title bar and footers MSE paints at render time built into their masters, the M15 text layout both print (the name off the type bar), MSE's P/T boxes, art slots to the edges — a correction of two looks against their own prints on frames never ticked, never a badge
  [ANIME_LAYOUT_VERSION]: "sweep", // the Bloomburrow anime showcase (4.11 / 4.35): one MSE master in print's look — the strokes in print's flat tone, the slate name and text boxes, the footer and the P/T outline MSE paints at render time — its own measured layout at the M15-era family's sizes and full-bleed art — a correction of the look against its own prints on a frame never ticked, never a badge
  [LOTR_RING_LAYOUT_VERSION]: "sweep", // the Lord of the Rings ring re-sourced from Card Conjurer (4.11): its masters with the frame field to the top and side edges and the black border's shoulders, the ring plates and the M15 pack's text layout under the lower title bar — a correction of the look against its own prints on a frame never ticked, never a badge
  [LOTR_SCROLL_LAYOUT_VERSION]: "sweep", // the Lord of the Rings scroll re-sourced from Card Conjurer (4.11): its masters with the printed black border, the scroll plates and the M15 pack's text layout — a correction of the look against its own prints on a frame never ticked, never a badge
  [COST_ROW_PRINT_LAYOUT_VERSION]: "sweep", // the cost row as current print draws it (the 2023 pip move + 3.34): 70 px discs, 78 pitch, 5 px lower and 2 px right on the 36 CC-framed M15 templates; the walkers' 70 px discs, 4 px right — a correction against the frames' own current print after the owner's before / after sheet, never a badge
  [ZNR_HEDRON_LAYOUT_VERSION]: "sweep", // the Zendikar Rising hedron showcase re-sourced from Card Conjurer (4.11, wave 1): masters, type line on the bar, inks, plates, cost row — a correction of the look against its own prints on a frame never ticked, never a badge
  [EXPEDITION_CC_LAYOUT_VERSION]: "sweep", // expeditionland re-sourced from Card Conjurer (4.11 wave 1): the ZNE look its prints wear — a correction of the frame against its own prints on a frame never ticked, never a badge
  [NYX_GEOMETRY_LAYOUT_VERSION]: "sweep", // the Theros constellation showcase's text on its prints (4.11): the 70 px cost row 12 px up and 6 px right, the name 2 px up, the type line and set symbol 10 px down — a correction against the frame's own prints on a frame never ticked, never a badge
  [CC_RESOURCE_LAYOUT_VERSION]: "sweep", // extendedart and the textless pair re-sourced from Card Conjurer (4.7 / 4.35 / 4.42; owner Q6) — a correction of three looks against their own prints on frames never ticked, never a badge
  [LARGE_PIPS_LAYOUT_VERSION]: "sweep", // hybrid and twobrid discs large, the large pip's factor per frame and place (3.21) — a correction against the prints after the owner's round-49 sheets, never a badge
  [SYMBOLS_PRINT_LAYOUT_VERSION]: "sweep", // five symbols on the prints' drawings + flat rules-text pips (6.16b) — a correction against the prints after the owner's round-43 sheets, never a badge
  [ART_FOCAL_ZERO_LAYOUT_VERSION]: "sweep", // the art's zoom about a focal point of exactly 0 (Satori dropped a zero transform-origin) — a correction of the bake against the preview after the owner's before / after sheet, never a badge
  [BATTLE_RECUT_LAYOUT_VERSION]: "sweep", // the battle's right side, top block and icon re-cut onto the prints (4.21d) — a correction on a template no public card uses, never a badge
};

export function rolloutPolicy(version: number, rollout = VERSION_ROLLOUT): RolloutPolicy {
  return rollout[version] ?? "sweep";
}

export type SweepRow = ScopeCard & {
  layout_version: number | null;
  rendered_image_url: string | null;
  frame_style: unknown;
};

export type SweepVerdict =
  | "current" // already at the current version
  | "rebake" // a sweep-policy bump changed this card's output — re-render
  | "stamp" // nothing pending changed this card — stamp it current, no render
  | "opt-in"; // only opt-in bumps pending — leave it (and its badge) alone

/**
 * What a sweep may do to a card.
 *
 *   `targetVersion` — sweep ONE bump: re-bake only cards that bump changed
 *   (and only if its policy is "sweep"); otherwise stamp/opt-in as usual.
 *   No target — re-bake cards with ANY pending sweep-policy bump.
 *
 * A re-bake always renders with the current renderer, so any opt-in bumps
 * pending on THAT card come along — unavoidable, and the reason a sweep
 * must be as narrow as the bump that needs it. Never-baked or unversioned
 * cards are re-baked (there is no render to leave alone).
 */
export function classifyForSweep(
  row: SweepRow,
  targetVersion?: number,
  opts: {
    rollout?: Readonly<Record<number, RolloutPolicy>>;
    current?: number;
    scoped?: Readonly<Record<number, readonly string[]>>;
    scopes?: Readonly<Record<number, (card: ScopeCard) => boolean>>;
  } = {},
): SweepVerdict {
  const current = opts.current ?? CARD_LAYOUT_VERSION;
  const rollout = opts.rollout ?? VERSION_ROLLOUT;
  if (row.layout_version == null || !Number.isFinite(row.layout_version) || !row.rendered_image_url) {
    return "rebake";
  }
  if (row.layout_version >= current) return "current";
  const pending = pendingVersions(row.layout_version, templateOfFrameStyle(row.frame_style), row, {
    scoped: opts.scoped,
    scopes: opts.scopes,
    current,
  });
  if (pending.length === 0) return "stamp";
  const sweepPending = pending.filter((v) => rolloutPolicy(v, rollout) === "sweep");
  if (targetVersion !== undefined) {
    return sweepPending.includes(targetVersion) ? "rebake" : "opt-in";
  }
  return sweepPending.length > 0 ? "rebake" : "opt-in";
}

/** The newest owner opt-in version at or below `current` — the version an
 *  owner's "newer look" notification is keyed on — or null when there is
 *  none. A sweep bump never re-notifies owners. */
export function latestOptInVersion(
  rollout: Readonly<Record<number, RolloutPolicy>> = VERSION_ROLLOUT,
  current: number = CARD_LAYOUT_VERSION,
): number | null {
  let latest: number | null = null;
  for (let version = 1; version <= current; version += 1) {
    if (rolloutPolicy(version, rollout) === "opt-in") latest = version;
  }
  return latest;
}

/** The newest SWEEP-policy version at or below `current` (versions missing
 *  from the rollout map count as sweep). A stamp at or above it owes no
 *  platform correction: every bump after it is owner opt-in. The automatic
 *  re-bake's cheap "anything pending?" count reads cards stamped below it
 *  (lib/cards/auto-rebake.ts). */
export function latestSweepVersion(
  rollout: Readonly<Record<number, RolloutPolicy>> = VERSION_ROLLOUT,
  current: number = CARD_LAYOUT_VERSION,
): number {
  for (let version = current; version >= 1; version -= 1) {
    if (rolloutPolicy(version, rollout) === "sweep") return version;
  }
  return 0;
}

type PolicyOptions = {
  rollout?: Readonly<Record<number, RolloutPolicy>>;
  current?: number;
  scoped?: Readonly<Record<number, readonly string[]>>;
  scopes?: Readonly<Record<number, (card: ScopeCard) => boolean>>;
};

/**
 * True when the platform still owes this card a re-bake: the stamp is null
 * (a frame-geometry change marked it, or it predates versioning) or a
 * SWEEP-policy bump since its stamp changed its output. Such a bake is not
 * what the renderer means the card to look like, so downloads render live
 * instead of serving it (lib/render/stored-render.ts); the sweep and the
 * compare page's re-bake clear it.
 */
export function hasPendingCorrection(
  card: { layout_version: number | null | undefined; frame_style: unknown } & ScopeCard,
  opts: PolicyOptions = {},
): boolean {
  if (card.layout_version == null || !Number.isFinite(card.layout_version)) return true;
  const rollout = opts.rollout ?? VERSION_ROLLOUT;
  return pendingVersions(card.layout_version, templateOfFrameStyle(card.frame_style), card, opts).some(
    (version) => rolloutPolicy(version, rollout) === "sweep",
  );
}

/**
 * Owner-facing "a newer look is available" — the badge, the dashboard
 * count, the update walkthrough and the daily notification. Only a
 * PUBLISHED card with a STORED render can have a newer look: a private
 * card never carries a render, and a public card whose bake hasn't landed
 * yet (an AI card between publish and bake) or failed is "not baked", not
 * "out of date" — flagging it sent freshly generated cards straight into
 * the update prompt (2026-09-16).
 *
 * And only an OPT-IN bump is the owner's call (TODO 0.20, 2026-09-25): a
 * sweep bump or a frame-geometry change (null stamp) is a correction the
 * platform re-bakes itself — one override save used to badge 176 of the
 * dev database's 189 cards. A card that ALSO owes a correction gets no
 * badge either: the sweep re-renders it with the current renderer, opt-in
 * look included, so the badge would offer a choice the owner doesn't have.
 */
export function hasNewerLook(
  card: {
    visibility: string | null | undefined;
    layout_version: number | null | undefined;
    rendered_image_url: string | null | undefined;
    frame_style: unknown;
  } & ScopeCard,
  opts: PolicyOptions = {},
): boolean {
  if (card.visibility === "private") return false;
  if (!card.rendered_image_url) return false;
  if (card.layout_version == null || !Number.isFinite(card.layout_version)) return false;
  const rollout = opts.rollout ?? VERSION_ROLLOUT;
  const pending = pendingVersions(card.layout_version, templateOfFrameStyle(card.frame_style), card, opts);
  return (
    pending.some((version) => rolloutPolicy(version, rollout) === "opt-in") &&
    !pending.some((version) => rolloutPolicy(version, rollout) === "sweep")
  );
}

/**
 * True when a card's stored image predates what the current renderer draws
 * for it (any pending bump, or a null stamp). A live render — a paid
 * viewer's clean PNG or PDF, which cannot come from the watermarked bake —
 * then looks different from the gallery image, and the download modal says
 * so (TODO 0.21).
 */
export function storedLookIsOlder(
  card: {
    rendered_image_url: string | null | undefined;
    layout_version: number | null | undefined;
    frame_style: unknown;
  } & ScopeCard,
  opts: PolicyOptions = {},
): boolean {
  if (!card.rendered_image_url) return false;
  return isRenderStale(
    card.layout_version,
    templateOfFrameStyle(card.frame_style),
    opts.scoped ?? TEMPLATE_SCOPED_VERSIONS,
    opts.current ?? CARD_LAYOUT_VERSION,
    card,
    opts.scopes ?? VERSION_SCOPES,
  );
}

/**
 * Whether THIS viewer's download differs from the card's stored (gallery)
 * image. A paid viewer's clean download always renders live, so it differs
 * whenever the stored look is older; a free viewer's watermarked download
 * serves the stored bake unless a platform correction is pending
 * (lib/render/stored-render.ts), when it renders live too.
 */
export function downloadDiffersFromGallery(
  card: {
    rendered_image_url: string | null | undefined;
    layout_version: number | null | undefined;
    frame_style: unknown;
  } & ScopeCard,
  viewerIsPaid: boolean,
  opts: PolicyOptions = {},
): boolean {
  if (!card.rendered_image_url) return false;
  return viewerIsPaid ? storedLookIsOlder(card, opts) : hasPendingCorrection(card, opts);
}
