import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import signaturePrintings from "../scryfall/fixtures/signature-printings.json";
import treatmentPrintings from "../scryfall/fixtures/treatment-printings.json";
import tokenPrintings from "../scryfall/fixtures/token-printings.json";
import {
  CARD_TYPE_VALUES,
  FRAME_TEMPLATE_LABELS,
  FRAME_TEMPLATE_SET,
  FRAME_TEMPLATE_VALUES,
  type CardType,
  type ColorIdentity,
  type FrameTemplate,
} from "@/types/card";
import {
  CARD_KIND_VALUES,
  FRAME_COLOR_KEYS,
  baseFrameFor,
  framesForKind,
  planKindChange,
  skinVariantsFor,
  templateRefusesKind,
  templateSupportsKind,
  type FrameColorKey,
} from "@/lib/creator/card-kinds";
import { eraForTemplate } from "@/lib/creator/frame-picker";
import {
  basicOnlyFrameFallback,
  describeFrame,
  eraGroupFrameLabel,
  finalizeImportMatch,
  importFrameCandidates,
  remixFrameFor,
  resolveImportFrame,
  resolvePublishedFrame,
  setQualifiedFrameLabel,
} from "@/lib/creator/frame-resolve";
import { frameChoicesForType, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { importFramePlan, importedKindOf } from "@/lib/creator/import-frame-choice";
import { walkthroughKindFor } from "@/lib/creator/frame-preview";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import {
  mapScryfallToFormPatch,
  printingTreatmentNotice,
  type PrintingTreatment,
} from "@/lib/scryfall/import-mapper";
import { asBeforeSeedRefresh } from "../helpers/seed-refresh-2026-11-22";

// ---------------------------------------------------------------------------
// The frame picker's GROUPS (2026-10-13): extended art, the full-art basics
// and the textless frames left "Showcase & Universes Beyond" for the M15 era
// — general treatments of the 2015 frame that any set prints (Scryfall:
// `extendedart` 4,235 printings in 86 sets; black-bordered full-art basics
// 588 in 52; 2015-frame textless promos 78 in 24), offered as variations of
// the M15 standard like Borderless (frames plan 4.32).
//
// A CLASSIFICATION change: which group a frame sits in, and its label. What
// a card may wear, where an import, a remix or an AI card lands and what a
// save stores must not move. This file computes every frame decision the
// creator makes — the gallery per kind, the kind gate, the base of each
// frame, a kind change, the published-frame resolver, the import's
// candidates, landing and chooser, the remix's landing, the AI's pools — over
// every template × kind × colour, with production's verified list
// (supabase/seed.sql) and with everything verified, and holds it to
// `fixtures/frame-picker-groups-main.json`: what THIS FILE recorded on
// `origin/main` (00bc2ca7, after #544 — the commit this branch was last folded onto; first on c1c7b2e7 / a6d1a486). Everything is equal
// but the differences listed under "what changed", each asserted exactly.
// To re-record on a checkout of that commit:
//   FRAME_GROUPS_CAPTURE=<path/to/out.json> npx vitest run <this file>
// ---------------------------------------------------------------------------

/** The frames that moved, in gallery order. */
const MOVED: readonly FrameTemplate[] = [
  "extendedart",
  "m15fullartland",
  "fullartland",
  "m15textless",
  "m15textlessland",
];
const isMoved = (template: string) => (MOVED as readonly string[]).includes(template);

/** Templates ADDED after the recording (TODO 4.40 / 4.41: the older
 *  full-art basics, new and unverified). This file pins #556's
 *  classification, so it computes over the recording's templates: an added
 *  frame is left out of every policy ("all verified" included) and out of
 *  the variations lists — its own decisions are its own PR's tests'
 *  (tests/unit/creator/older-fullart-basics.test.ts). */
// …and the textured saga (TODO 4.5d), the saga frame's Variations skin.
// …and the Modern Horizons 2 sketch aftermath and saga (TODO 4.67 follow-
// ups), the aftermath and saga frames' Variations skins.
// …and the split frame's fuse dress (TODO 4.7's fuse), its Variations skin.
// …and the Room's borderless dress (TODO 4.27 Room PR 2b), its Variations
// skin (tests/unit/creator/room-kind.test.ts, tests/unit/scryfall/room-imports.test.ts).
const ADDED_SINCE: readonly FrameTemplate[] = ["m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb", "saganyx", "mh2sketchaftermath", "mh2sketchsaga", "fuse", "m15borderlessroom"];
const isAdded = (template: string) => (ADDED_SINCE as readonly string[]).includes(template);
const TEMPLATES = FRAME_TEMPLATE_VALUES.filter((t) => !isAdded(t));
/** Extended art's LAND dress (TODO 4.7, owner Round 63, 2026-10-14), made
 *  after the recording: `extendedart` split by kind — a land on extended art
 *  wears `extendedartland`, the pack's land frames. That changes WHICH
 *  template a land wears, not the picker's groups, so every comparison below
 *  reads the dump with the land dress folded back onto `extendedart`
 *  (asOneExtendedFrame). The split itself — the kind gate, the gallery, the
 *  import over every extended-art printing, the AI request, the own-card
 *  remix — is pinned in tests/unit/creator/extended-art-land.test.ts. */
const LAND_DRESS: FrameTemplate = "extendedartland";

/** The dump with the land dress folded onto `extendedart`: every VALUE that
 *  names it names `extendedart`; the kind gate's land answers for
 *  `extendedart` are the dress's; a resolver row for a land on the dress is
 *  the row a land on `extendedart` had (renamed); every other decision about
 *  the dress as a template of its own (its kind gate for other kinds, its
 *  base, label, kind change…) is new, and dropped. */
function asOneExtendedFrame(dump: Dump): Dump {
  const fold = (text: string) => text.split(`"${LAND_DRESS}"`).join('"extendedart"').split(`${LAND_DRESS}|`).join("extendedart|");
  const out: Dump = {};
  for (const [section, rows] of Object.entries(dump)) {
    out[section] = {};
    for (const [key, value] of Object.entries(rows)) {
      const parts = key.split("|");
      const folded = JSON.parse(fold(JSON.stringify(value ?? null))) as unknown;
      if (!parts.includes(LAND_DRESS)) {
        out[section][key] = value === undefined ? undefined : folded;
        continue;
      }
      if (section === "resolve") out[section][parts.map((p) => (p === LAND_DRESS ? "extendedart" : p)).join("|")] = folded;
    }
  }
  for (const section of ["refuses", "supports", "kindGate"]) {
    for (const face of ["land", "basic"]) {
      const own = dump[section][`${LAND_DRESS}|${face}`];
      if (own !== undefined) out[section][`extendedart|${face}`] = own;
    }
  }
  return out;
}

/** The Spacecraft's extended-art and borderless dresses (TODO 4.27a step 2),
 *  made after the recording: two NEW templates — pick-only subtype dresses
 *  a Spacecraft alone may wear. They change no group and no other frame's
 *  decision, so every comparison below reads the dump without them: every
 *  row about them dropped, every list that names them without their name.
 *  Their gate, follow, pool and import are pinned in
 *  tests/unit/creator/station-dresses.test.ts and
 *  tests/unit/scryfall/station-imports.test.ts. */
// …and the borderless double-faced bodies (TODO 5.7), new templates of
// their own the same way — pinned in tests/unit/creator/dfc-borderless.test.ts
// and tests/unit/scryfall/dfc-borderless-imports.test.ts.
const STATION_DRESSES: readonly string[] = [
  "extendedartstation",
  "m15borderlessstation",
  "m15borderlessdfcfront",
  "m15borderlessdfcback",
  "m15borderlessmdfcfront",
  "m15borderlessmdfcback",
  // …and the full-art token's Nyx dress (TODO 4.51), pinned in
  // tests/unit/creator/token-nyx-dress.test.ts and
  // tests/unit/scryfall/token-imports.test.ts.
  "m20tokennyx",
  "m20tokennyxtext",
  "m20tokennyxtall",
  "m20tokenartifactnyx",
  "m20tokenartifactnyxtext",
  "m20tokenartifactnyxtall",
  // …and the double-faced saga front (TODO 5.5 (b)) — pinned in
  // tests/unit/creator/saga-dfc-front.test.ts and the dfc import tests.
  "sagadfcfront",
  // …and its back (5.5 (b), PR 2) — pinned in
  // tests/unit/creator/saga-dfc-back.test.ts.
  "sagadfcback",
  // …and the arch token's tall box (TODO 4.55) — pinned in
  // tests/unit/creator/token-tall.test.ts and tests/unit/scryfall/token-imports.test.ts.
  "m15tokentall",
  "m15tokenartifacttall",
  // …and the Prepare frame AND kind (TODO 4.27): a new template and a new
  // kind, each the other's alone — every row naming either dropped, as
  // above; pinned in tests/unit/creator/prepare-kind.test.ts and
  // tests/unit/scryfall/prepare-imports.test.ts.
  "prepare",
  // …and the saga creature (TODO 4.5d): a new template, the Saga kind's
  // third layout frame — every row naming it dropped, as above; pinned in
  // tests/unit/creator/saga-creature-kind.test.ts and
  // tests/unit/scryfall/saga-creature-imports.test.ts.
  "sagacreature",
  // …and its double-faced back (TODO 4.5d, part B): a back body — pinned in
  // tests/unit/creator/saga-creature-back.test.ts and
  // tests/unit/scryfall/saga-creature-back-imports.test.ts.
  "sagacreaturedfcback",
  // …and the Ixalan parchment land back (TODO 5.8): a back body — pinned in
  // tests/unit/creator/ixalan-land-back.test.ts and
  // tests/unit/scryfall/ixalan-land-back-imports.test.ts.
  "ixalanlandback",
  // …and the textured saga (TODO 4.5d): a new template, the saga frame's
  // Variations skin — pinned in tests/unit/creator/saga-textured.test.ts and
  // tests/unit/scryfall/saga-textured-imports.test.ts.
  "saganyx",
  // …and its extended-art dress (TODO 4.27b): a new template, the Prepare
  // kind's alone — pinned in tests/unit/creator/prepare-kind.test.ts and
  // tests/unit/scryfall/prepare-imports.test.ts.
  "extendedartprepare",
  // …and the Omen frame AND kind (TODO 4.27): a new template and a new kind,
  // each the other's alone — every row naming either dropped, as the
  // Prepare frame's; pinned in tests/unit/creator/omen-kind.test.ts and
  // tests/unit/scryfall/omen-imports.test.ts.
  "omen",
  // …and the 2015 Expeditions (TODO 4.11 wave 1): a new template in the
  // Expeditions set — pinned in tests/unit/scryfall/expedition-imports.test.ts
  // (EXP's printings land there; read below as the one Expedition frame).
  "expeditionlandbfz",
  // …and the New Capenna Art Deco showcase (TODO 4.11 wave 2): a new
  // template in a new showcase set — pinned in
  // tests/unit/scryfall/snc-art-deco-imports.test.ts (SNC #296–340 and
  // #361–405 land there once verified) and
  // tests/unit/frames/snc-art-deco-importer.test.ts.
  "sncartdeco",
  // …and the D&D Sourcebook showcase (TODO 4.11 wave 2): a new template in
  // a new showcase set — pinned in
  // tests/unit/scryfall/dnd-sourcebook-imports.test.ts (AFR #299–349 and
  // CLB #375–450 land there once verified) and
  // tests/unit/frames/dnd-sourcebook-importer.test.ts.
  "dndsourcebook",
  // …and the MKM dossier showcase (TODO 4.11 wave 2): a new template in a
  // new showcase set — pinned in tests/unit/scryfall/mkm-dossier-imports.test.ts
  // (MKM's dossier printings land there once verified) and
  // tests/unit/frames/mkm-dossier-importer.test.ts.
  "dossier",
  // …and the Enchanting Tales showcase (TODO 4.11 wave 2): a new template in
  // a new showcase set — pinned in
  // tests/unit/scryfall/enchanting-tales-imports.test.ts (WOT #1–63 land
  // there once verified) and tests/unit/frames/enchanting-tales-importer.test.ts.
  "enchantingtales",
  // …and the Dominaria United Stained Glass showcase (TODO 4.11 wave 2): a
  // new template in a new showcase set — pinned in
  // tests/unit/scryfall/stained-glass-imports.test.ts (DMU #287–368 and
  // MUL's Dominaria legends land there once verified) and
  // tests/unit/frames/stained-glass-importer.test.ts.
  "stainedglass",
  // …and the Strixhaven Mystical Archive (TODO 4.11 wave 2): a new template
  // in a new showcase set — pinned in
  // tests/unit/scryfall/mystical-archive-imports.test.ts (STA #1–63 land
  // there once verified) and tests/unit/frames/mystical-archive-importer.test.ts.
  "mysticalarchive",
  // …and the Doctor Who TARDIS showcase (TODO 4.11 wave 2): a new template in
  // a new showcase set — pinned in tests/unit/scryfall/who-tardis-imports.test.ts
  // (WHO #535–564 / #1126–1155 land there once verified) and
  // tests/unit/frames/who-tardis-importer.test.ts.
  "tardis",
  // …and the OTJ Breaking News showcase (TODO 4.11 wave 2): a new template
  // in a new showcase set — pinned in
  // tests/unit/scryfall/otp-breaking-news-imports.test.ts (OTP #1–65 land
  // there once verified) and tests/unit/frames/otp-breaking-news-importer.test.ts.
  "breakingnews",
  // …and the Universes Beyond extended-art frames (TODO 4.25): two new
  // templates, extended art's Universes Beyond dress and its land — pinned
  // in tests/unit/creator/ub-extended-art-frame.test.ts (the kinds, the
  // gallery, the import over 30 printings) and
  // tests/unit/frames/ub-extended-art.test.ts.
  "extendedartub",
  "extendedartubland",
  // …and extended art's Nyx and snow dresses (TODO 4.72): two new
  // templates — pinned in tests/unit/creator/extended-nyx-snow-frame.test.ts
  // (the kinds, the follow, the gallery, the import) and
  // tests/unit/frames/extended-nyx-snow.test.ts.
  "extendedartnyx",
  "extendedartsnow",
  // …and the Innistrad: Double Feature frame and its land dress (TODO 5.9):
  // new templates in a new showcase set — pinned in
  // tests/unit/scryfall/dbl-double-feature-imports.test.ts (DBL's one-faced
  // printings land there once verified) and
  // tests/unit/frames/dbl-double-feature-importer.test.ts.
  "doublefeature",
  "doublefeatureland",
  // …and the borderless light box (TODO 4.37): a new skin of m15 in the
  // Borderless set — pinned in tests/unit/creator/borderless-light-frame
  // .test.ts (the kinds, the profile, the import of the six light-box
  // printings) and tests/unit/frames/borderless-light.test.ts.
  "m15borderlesslight",
  // …and the Universes Beyond full-art basic (TODO 4.25 / 4.39): a new
  // template in the Full Art set, basic lands only — pinned in
  // tests/unit/creator/fullart-basics-ub-snow.test.ts (the kinds, the
  // profile, the stamp, and the import of eight of its printings and of
  // the gaps beside it).
  "m15fullartlandub",
  // …and the borderless textless frame (TODO 4.37): a new template in the
  // Full Art set — pinned in tests/unit/creator/borderless-textless-frame
  // .test.ts (the kinds, the profile, the import of the borderless textless
  // printings) and tests/unit/frames/borderless-textless.test.ts — but
  // NEVER from an import's match or its chooser's first frames
  // (IMPORT_VISIBLE, below): those show the real chooser, which offers it
  // to a borderless textless printing alone.
  "m15borderlesstextless",
  // …and the Ravnica City showcase (TODO 4.61): a new template in the
  // Multiverse Legends set — pinned in
  // tests/unit/scryfall/ravnica-city-imports.test.ts (its printings land
  // there once verified) and tests/unit/frames/ravnica-city-importer.test.ts.
  "ravnicacity",
  // …and the source-material frame (TODO 4.36): a new template in the Full
  // Art set — pinned in tests/unit/creator/source-material-frame.test.ts
  // (the kinds, the profile, the import of the source-material printings)
  // and tests/unit/frames/source-material.test.ts; kept in an import's
  // match and first frames as the borderless textless frame (IMPORT_VISIBLE).
  "sourcematerial",
  // …and the Modern Horizons 2 sketch showcase and its artifact dress (TODO
  // 4.67): new templates in a new showcase set — pinned in
  // tests/unit/scryfall/mh2-sketch-imports.test.ts (the run's printings land
  // there once verified) and tests/unit/frames/mh2-sketch-importer.test.ts.
  "mh2sketch",
  "mh2sketchartifact",
  // …and its two layout skins (TODO 4.67 follow-ups) — pinned in
  // tests/unit/scryfall/mh2-sketch-layouts-imports.test.ts and
  // tests/unit/frames/mh2-sketch-layouts.test.ts.
  "mh2sketchaftermath",
  "mh2sketchsaga",
  // …and its walker (a 4.67 follow-up): a new template in the same showcase
  // set — pinned in tests/unit/scryfall/mh2-sketch-layouts-imports.test.ts
  // and tests/unit/frames/mh2-sketch-walker.test.ts.
  "mh2sketchpw",
  // …and the bordered tall walker (TODO 4.7's tall walker): a new template,
  // m15pw's row-dressed twin — pinned in
  // tests/unit/scryfall/walker-tall-imports.test.ts (the tall printings and
  // the row-box pins), tests/unit/creator/walker-rows-follow.test.ts (the
  // creator, the pickers, the AI and the chooser) and
  // tests/unit/frames/cc-importer.test.ts.
  "m15pwtall",
  // …and the Room frame AND kind (TODO 4.27): a new template and a new
  // kind, each the other's alone — every row naming either dropped, as the
  // Prepare's; pinned in tests/unit/creator/room-kind.test.ts and
  // tests/unit/scryfall/room-imports.test.ts.
  "room",
  // …and the dungeon frame AND kind (TODO 4.86): a new template and a new
  // kind, each the other's alone — every row naming either dropped, as the
  // Room's; pinned in tests/unit/creator/dungeon-kind.test.ts (no import
  // lands there before PR 3).
  "dungeon",
  // …and the leveler frame AND kind (TODO 4.5e): a new template and a new
  // kind, each the other's alone — every row naming either dropped, as the
  // Room's; pinned in tests/unit/cards/leveler.test.ts and
  // tests/unit/scryfall/leveler-imports.test.ts.
  "m15leveler",
  "leveler",
  // …and the Class and Case frames (TODO 4.5e): two new templates, looks of
  // the Enchantment kind a Class / Case subtype follows onto — every row
  // naming either dropped; pinned in tests/unit/creator/class-case-frame
  // .test.ts (the kinds, the follow, the gallery, the save) and
  // tests/unit/scryfall/class-case-imports.test.ts (the import).
  "class",
  "case",
  // …and their textured looks (TODO 4.5e PR 3), the same.
  "classnyx",
  "casenyx",
  // …and the mutate frame (TODO 4.7's mutate): a new creature dress under
  // M15's Variations — pinned in tests/unit/creator/mutate-follow.test.ts
  // (the kinds, the follow, the AI kept off) and
  // tests/unit/scryfall/mutate-imports.test.ts (its printings land there
  // once verified; main's landing until then).
  "m15mutate",
  // …and the futureshifted frame and its land (TODO 4.15): two new
  // templates in an era of their own ("Future Sight (2007)") — every row
  // naming either dropped; pinned in tests/unit/scryfall/future-sight-imports
  // .test.ts (the import of every frame:future printing, the AI's pools) and
  // tests/unit/render/future-sight-bake.test.tsx.
  "future",
  "futureland",
  // …and its textless body (TODO 4.15c): a new pick-only Variation of
  // Future Sight — every row naming it dropped; pinned in
  // tests/unit/scryfall/future-sight-imports.test.ts (the textless
  // printings land there once verified) and tests/unit/frames/future-followups.test.ts.
  "futuretextless",
  // …and its 2024 redrawing (TODO 4.15d): two new pick-only Variations of
  // Future Sight — every row naming either dropped; pinned in
  // tests/unit/scryfall/future-sight-imports.test.ts (the 2024 printings land
  // there once verified) and tests/unit/frames/future-reprint.test.ts.
  "futurereprint",
  "futurelandreprint",
  // …and the Prototype frame AND kind (TODO 4.7): a new template and a new
  // kind, each the other's alone — every row naming either dropped, as the
  // leveler's; pinned in tests/unit/cards/prototype.test.ts and
  // tests/unit/scryfall/prototype-imports.test.ts.
  "prototype",
  // …and the 1997 frame's reprint look (TODO 4.10e): two new templates,
  // pick-only Variations of Retro (1997) — every row naming either dropped;
  // pinned in tests/unit/cards/retro-reprint-profile.test.ts (the kinds,
  // the Variation, pick only) and tests/unit/scryfall/retro-reprint-imports
  // .test.ts (the 2021+ printings land there once verified).
  "retroreprint",
  "retrolandreprint",
  // …and the split frame's fuse dress (TODO 4.7's fuse): a new skin of the
  // split frame — pinned in tests/unit/scryfall/fuse-dress-imports.test.ts
  // (every fuse printing's landing once verified, main's until then) and
  // tests/unit/frames/fuse-recipe.test.ts.
  "fuse",
  // …and the Universes Beyond Vehicle (TODO 4.25 follow-up): a new
  // pick-only Vehicle dress under the artifact standard's Variations —
  // pinned in tests/unit/creator/ub-vehicle-frame.test.ts (the kinds, the
  // pick, the gate, the AI kept off) and tests/unit/scryfall/ub-vehicle
  // -imports.test.ts (its 44 printings land there once verified; main's
  // landing until then, and nothing else moves).
  "m15ubvehicle",
  // …and its extended-art dress (a 4.25 follow-up): a new pick-only Vehicle
  // dress of the Universes Beyond extended-art frame — pinned in
  // tests/unit/creator/ub-extended-vehicle-frame.test.ts and tests/unit/
  // scryfall/ub-extended-vehicle-imports.test.ts (its 14 printings land
  // there once verified; main's landing until then, and nothing else moves).
  "extendedartubvehicle",
  // …and the regular extended-art Vehicle (TODO 4.5f): a new pick-only
  // Vehicle dress of the extended-art frame — pinned in tests/unit/creator/
  // extended-vehicle-frame.test.ts and tests/unit/scryfall/extended-vehicle
  // -imports.test.ts (its 35 printings land there once verified; main's
  // landing until then, and nothing else moves).
  "extendedartvehicle",
  // …and the transform planeswalker bodies (TODO 5.13b): body templates no
  // kind's gallery lists until the editor (5.13d) — pinned in
  // tests/unit/cards/dfc-walker-plumbing.test.ts, dfc-walker-stored-main
  // .test.ts (no stored card moves) and tests/unit/creator/dfc-walker-chips
  // .test.ts (the creator offers no walker face yet).
  "m15pwdfcfront",
  "m15pwdfcbackspark",
  "m15pwdfcbackleft",
  "m15pwdfcback",
  // …and the modal walker bodies (TODO 5.13c): two new double-faced bodies
  // in no body table yet (the editor's walker faces, 5.13d, add the rows) —
  // pinned in tests/unit/cards/dfc-walker-plumbing.test.ts (declared, never
  // offered), tests/unit/creator/mdfc-walker-not-offered.test.ts and
  // tests/unit/scryfall/reference-preview-mdfc-walker.test.ts.
  "m15pwmdfcfront",
  "m15pwmdfcback",
  // …and the extended-art walker (TODO 4.5b b2): a new M15 treatment the
  // Planeswalker kind alone wears, a Variations pick — pinned in
  // tests/unit/creator/extended-walker-frame.test.ts and
  // tests/unit/scryfall/extended-walker-imports.test.ts (the two PUMA box
  // toppers land there once verified; main's landing until then).
  "extendedartpw",
  // …and the Tarkir ghostfire walker (TODO 4.5b b3): two new templates, the
  // ghostfire's planeswalker body and its row-dressed tall twin — every row
  // naming either dropped; pinned in tests/unit/frames/ghostfire-walker
  // .test.ts (the kinds, the kind change that keeps the treatment, the
  // profile) and tests/unit/scryfall/frame-signatures.test.ts (TDM #399 /
  // #401 land there once verified; m15pw until then).
  "tarkirghostfirepw",
  "tarkirghostfirepwtall",
  // …and the Tarkir: Dragonstorm clan showcase (TODO 4.36 part B): a new
  // template in the Tarkir: Dragonstorm set — pinned in
  // tests/unit/creator/tdm-clan-frame.test.ts (the kinds, the profile, the
  // import of TDM #327–376: exact on it once verified, by kind until then).
  "tdmclan",
];
/** New templates whose name an import row keeps in its match and its
 *  chooser's FIRST frames (`options`): only "Show all frames"
 *  (`moreOptions`), which every new template of the kind joins, drops it —
 *  so a frame offered where it shouldn't be (a black-bordered textless
 *  promo's first frames, TODO 4.37) fails here. */
const IMPORT_VISIBLE: readonly string[] = ["m15borderlesstextless", "sourcematerial"];
function withoutStationDresses(dump: Dump): Dump {
  const named = (text: string, keep: readonly string[]) =>
    STATION_DRESSES.some((t) => !keep.includes(t) && (text === t || text.startsWith(`${t}|`)));
  // (…recursing into an import row's plan: the chooser's more options list a
  // DFC kind's every front body, the borderless ones since TODO 5.7.)
  const strip = (value: unknown, keep: readonly string[]): unknown =>
    Array.isArray(value)
      ? value.filter((v) => !(typeof v === "string" && named(v, keep))).map((v) => strip(v, keep))
      : value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, strip(v, k === "moreOptions" ? [] : keep)]))
        : value;
  const out: Dump = {};
  for (const [section, rows] of Object.entries(dump)) {
    out[section] = {};
    for (const [key, value] of Object.entries(rows)) {
      if (key.split("|").some((part) => STATION_DRESSES.includes(part))) continue;
      out[section][key] = value === undefined ? undefined : strip(value, section === "imports" ? IMPORT_VISIBLE : []);
    }
  }
  return out;
}

function productionVerifiedKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "");
  if (!block) throw new Error("frame_reviews block missing from seed.sql");
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) {
    for (const colour of FRAME_COLOR_KEYS) out.add(frameComboKey(template as FrameTemplate, colour));
  }
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) {
    out.add(frameComboKey(template as FrameTemplate, colour));
  }
  return out;
}
const ALL = new Set(TEMPLATES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
/**
 * The combos production ticked AFTER the recording was made (the seed mirror
 * of 2026-10-14: the Nyx dress, the Universes Beyond trio and the station
 * pair — and every combo of the 2026-11-22 refresh, asBeforeSeedRefresh).
 * The recording computed "prod" against the 2026-10-13 list, so this
 * suite keeps reading that list: a data refresh is not a classification
 * change. Re-recording the fixture is the time to drop this.
 */
const TICKED_AFTER_RECORDING = new Set([
  ...["m15nyx", "m15ub", "m15ubartifact", "m15ubland", "m15station"].flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))),
  ...["w", "u", "b", "r", "g"].map((k) => frameComboKey("m15stationland", k)),
]);
const PROD = new Set([...asBeforeSeedRefresh(productionVerifiedKeys())].filter((key) => !TICKED_AFTER_RECORDING.has(key)));
/** Production's list plus every colour of the frames that moved (today
 *  production has only the two full-art basics ticked, in w u b r g c): the
 *  day they are all ticked. */
// …and extended art's LAND dress (TODO 4.7, owner Round 63, after the
// recording): the land half of a moved frame, ticked the same day.
const PROD_PLUS_MOVED = new Set([...PROD, ...[...MOVED, LAND_DRESS].flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)))]);
const VERIFIED: Record<string, ReadonlySet<string>> = { prod: PROD, prodPlusMoved: PROD_PLUS_MOVED, all: ALL };

const IDENTITY: Record<FrameColorKey, ColorIdentity[]> = {
  w: ["white"],
  u: ["blue"],
  b: ["black"],
  r: ["red"],
  g: ["green"],
  c: ["colorless"],
  m: ["white", "blue"],
};

const fixtures = { ...signaturePrintings, ...treatmentPrintings, ...tokenPrintings } as Record<string, unknown>;

type Dump = Record<string, Record<string, unknown>>;

function compute(): Dump {
  const out: Dump = {
    gallery: {},
    refuses: {},
    supports: {},
    base: {},
    skins: {},
    kindChange: {},
    resolve: {},
    candidates: {},
    pools: {},
    requested: {},
    imports: {},
    labels: {},
    walkthrough: {},
    notice: {},
    ownRemix: {},
    kindGate: {},
    basicFallback: {},
    aiChoices: {},
  };

  for (const [name, keys] of Object.entries(VERIFIED)) {
    for (const kind of CARD_KIND_VALUES) {
      out.gallery[`${name}|${kind}`] = framesForKind(kind, keys).filter((c) => !isAdded(c.template)).map(
        (c) => `${c.template}|${c.era}|${c.group}|${c.availableColorKeys.join("")}`,
      );
    }
    for (const cardType of CARD_TYPE_VALUES) {
      out.aiChoices[`${name}|${cardType}`] = frameChoicesForType(cardType, keys)
        .map((c) => c.template)
        .filter((t) => !isAdded(t));
    }
  }

  for (const template of TEMPLATES) {
    for (const kind of CARD_KIND_VALUES) {
      out.refuses[`${template}|${kind}`] = templateRefusesKind(template, kind);
      out.supports[`${template}|${kind}`] = templateSupportsKind(template, kind);
      out.base[`${template}|${kind}`] = baseFrameFor(kind, template);
      // A kind change from a card on `template`.
      const plan = planKindChange(kind, { cardType: "creature", template });
      out.kindChange[`${template}|${kind}`] =
        `${plan.action}|${plan.patch.template}|${plan.patch.card_type}|${plan.patch.has_back_face ?? ""}`;
    }
    out.labels[template] = {
      era: eraForTemplate(template),
      label: FRAME_TEMPLATE_LABELS[template],
      describe: describeFrame(template),
      eraGroup: eraGroupFrameLabel(template),
      setQualified: setQualifiedFrameLabel(template),
    };
    out.walkthrough[template] = walkthroughKindFor(template);
    for (const treatment of ["borderless", "showcase", "extendedart", "fullart", "textless"] as PrintingTreatment[]) {
      out.notice[`${template}|${treatment}`] = / the bordered /.test(printingTreatmentNotice(treatment, template));
    }
  }
  for (const kind of CARD_KIND_VALUES) {
    for (const base of TEMPLATES) {
      // (A base whose only variations are dropped below — Retro (1997)'s
      // reprint look, TODO 4.10e — lists none, as on main.)
      const skins = skinVariantsFor(kind, base).filter((t) => !isAdded(t) && !STATION_DRESSES.includes(t));
      if (skins.length > 0) out.skins[`${kind}|${base}`] = skins;
    }
  }

  // The published-frame resolver: every frame a kind may wear, each colour,
  // both policies, alone and with the kind's M15 standard behind it.
  for (const [name, keys] of Object.entries(VERIFIED)) {
    for (const kind of CARD_KIND_VALUES) {
      const standard = framesForKind(kind, ALL).find((c) => c.era === "m15")?.template;
      for (const wanted of TEMPLATES) {
        if (!templateSupportsKind(wanted, kind)) continue;
        for (const colorKey of FRAME_COLOR_KEYS) {
          for (const prefer of ["frame", "colour"] as const) {
            const one = resolvePublishedFrame({ kind, candidates: [wanted], colorKey, verifiedKeys: keys, prefer });
            const two = resolvePublishedFrame({
              kind,
              candidates: standard ? [wanted, standard] : [wanted],
              colorKey,
              verifiedKeys: keys,
              prefer,
            });
            const text = (r: typeof one) =>
              r.status === "unavailable" ? "unavailable" : `${r.status}|${r.template}|${r.colorKey}`;
            out.resolve[`${name}|${kind}|${wanted}|${colorKey}|${prefer}`] = `${text(one)} / ${text(two)}`;
          }
        }
      }
    }
    for (const template of MOVED) {
      for (const colorKey of FRAME_COLOR_KEYS) {
        out.basicFallback[`${name}|${template}|${colorKey}`] = basicOnlyFrameFallback(template, colorKey, keys);
      }
    }
  }

  // The import's candidates.
  for (const wanted of TEMPLATES) {
    for (const cardType of CARD_TYPE_VALUES) {
      for (const supertype of ["", "Artifact", "Enchantment"]) {
        for (const rulesText of ["", "Flying"]) {
          out.candidates[`${wanted}|${cardType}|${supertype}|${rulesText}`] = importFrameCandidates({
            wanted,
            cardType,
            supertype,
            rulesText,
          });
        }
      }
    }
  }

  // The AI's frame: the random pool (every member, in pool order) and a
  // request for each frame by name, per type × colour × the faces that gate
  // a frame.
  type Face = NonNullable<Parameters<typeof resolveGeneratedFrame>[0]["face"]>;
  const faces: Record<string, (cardType: CardType) => Face | undefined> = {
    none: () => undefined,
    plain: (cardType) => ({ cardType, title: "Test Card", rulesText: "Flying", subtypes: [] }),
    basic: (cardType) =>
      cardType === "land"
        ? { cardType, title: "Forest", supertype: "Basic", subtypes: ["Forest"], rulesText: "" }
        : undefined,
    artifactWord: (cardType) => ({ cardType, title: "Test Card", supertype: "Artifact", rulesText: "Flying", subtypes: [] }),
    enchantmentWord: (cardType) => ({ cardType, title: "Test Card", supertype: "Enchantment", rulesText: "Flying", subtypes: [] }),
    vehicle: (cardType) =>
      cardType === "artifact"
        ? { cardType, title: "Test Card", subtypes: ["Vehicle"], rulesText: "Crew 2", power: "3", toughness: "3" }
        : undefined,
    textless: (cardType) => ({ cardType, title: "Test Card", rulesText: "", flavorText: "", subtypes: [] }),
    fourRows: (cardType) =>
      cardType === "planeswalker"
        ? { cardType, title: "Test Card", rulesText: "+1: A.\n0: B.\n−2: C.\n−7: D.", subtypes: [] }
        : undefined,
  };
  for (const [name, keys] of Object.entries(VERIFIED)) {
    for (const cardType of CARD_TYPE_VALUES) {
      for (const colorKey of FRAME_COLOR_KEYS) {
        for (const [faceName, faceOf] of Object.entries(faces)) {
          const face = faceOf(cardType);
          if (faceName !== "none" && face === undefined) continue;
          const pool: string[] = [];
          for (let i = 0; i < 400; i += 1) {
            const picked = resolveGeneratedFrame({
              cardType,
              requested: "random",
              colorIdentity: IDENTITY[colorKey],
              verifiedKeys: keys,
              face,
              random: () => i / 400,
            });
            const value = picked ?? "null";
            if (pool[pool.length - 1] !== value) pool.push(value);
          }
          out.pools[`${name}|${cardType}|${colorKey}|${faceName}`] = pool;
          for (const requested of [...MOVED, "m15borderless", "nyx", "lotr", "expeditionland"] as FrameTemplate[]) {
            out.requested[`${name}|${cardType}|${colorKey}|${faceName}|${requested}`] = resolveGeneratedFrame({
              cardType,
              requested,
              colorIdentity: IDENTITY[colorKey],
              verifiedKeys: keys,
              face,
              random: () => 0,
            });
          }
        }
      }
    }
  }

  // Imports: every captured printing through the real mapper and the
  // route's verification step — the match, the landing, the chooser, the
  // remix's landing.
  for (const [name, keys] of Object.entries(VERIFIED)) {
    for (const key of Object.keys(fixtures)) {
      const parsed = scryfallCardSchema.safeParse(fixtures[key]);
      if (!parsed.success) continue;
      const patch = finalizeImportMatch(mapScryfallToFormPatch(parsed.data), keys);
      const kind = importedKindOf(patch);
      const landing = kind
        ? resolveImportFrame({
            patch,
            kind,
            current: { template: "m15", cardType: patch.card_type ?? null, colors: patch.color_identity ?? [] },
            verifiedKeys: keys,
          }).resolution
        : null;
      const plan = importFramePlan(patch, keys, "m15");
      const remix = remixFrameFor(patch, keys);
      out.imports[`${name}|${key}`] = {
        kind,
        frame_template: patch.frame_template ?? null,
        match: patch.frame_match
          ? [patch.frame_match.status, patch.frame_match.template, patch.frame_match.landOn ?? null]
          : null,
        landing:
          landing === null
            ? null
            : landing.status === "unavailable"
              ? "unavailable"
              : `${landing.status}|${landing.template}|${landing.colorKey}`,
        plan:
          plan.mode === "choose"
            ? {
                options: plan.options.map((o) => `${o.template}${o.nearest ? "*" : ""}`),
                moreOptions: plan.moreOptions.map((o) => o.template),
                keepCurrent: plan.keepCurrent.available,
                preselected: plan.preselected,
              }
            : plan.mode,
        remix: remix.ok ? `${remix.template}|${remix.card_type ?? ""}` : "unavailable",
      };
    }
  }

  // The server's kind gate and the remix of an own card, for a card stored
  // on each moved frame (and the frames that stayed).
  const stored: FrameTemplate[] = [...MOVED, LAND_DRESS, "nyx", "expeditionland", "fullart", "lotr", "m15borderless"];
  const storedFaces: Record<string, { card_type: CardType; supertype: string; subtypes: string[]; title: string; rules_text: string }> = {
    creature: { card_type: "creature", supertype: "", subtypes: ["Elf"], title: "Test Card", rules_text: "Flying" },
    enchantment: { card_type: "enchantment", supertype: "", subtypes: [], title: "Test Card", rules_text: "Flying" },
    artifact: { card_type: "artifact", supertype: "", subtypes: [], title: "Test Card", rules_text: "Flying" },
    instant: { card_type: "instant", supertype: "", subtypes: [], title: "Test Card", rules_text: "Draw a card." },
    land: { card_type: "land", supertype: "", subtypes: [], title: "Test Tower", rules_text: "{T}: Add {C}." },
    basic: { card_type: "land", supertype: "Basic", subtypes: ["Forest"], title: "Forest", rules_text: "" },
    token: { card_type: "token", supertype: "Creature", subtypes: ["Elf"], title: "Elf", rules_text: "" },
    planeswalker: { card_type: "planeswalker", supertype: "Legendary", subtypes: ["Test"], title: "Test", rules_text: "+1: A." },
  };
  for (const template of stored) {
    for (const [faceName, face] of Object.entries(storedFaces)) {
      out.kindGate[`${template}|${faceName}`] =
        frameKindGateError(template, {
          cardType: face.card_type,
          supertype: face.supertype,
          subtypes: face.subtypes,
          title: face.title,
          rulesText: face.rules_text,
        }) === null;
      for (const [name, keys] of Object.entries(VERIFIED)) {
        for (const colorKey of ["g", "c", "m"] as const) {
          out.ownRemix[`${name}|${template}|${faceName}|${colorKey}`] =
            ownCardRemixFrame(
              { ...face, frame_style: { template }, color_identity: IDENTITY[colorKey], back_face: null },
              keys,
            ).frame_template ?? null;
        }
      }
    }
  }
  return JSON.parse(JSON.stringify(out)) as Dump;
}

/** The sections that must be IDENTICAL and are large (every kind × frame ×
 *  colour × policy): the fixture holds one hash per group of cases (the
 *  first two parts of a case's key) instead of 1.4 MB of rows. A mismatch
 *  names the group; the rows come from a full recording
 *  (FRAME_GROUPS_CAPTURE_FULL=<path>) of both commits. The AI's pools are
 *  hashed SORTED: a pool is drawn from uniformly, its order is the
 *  gallery's. An import's "Show all frames" list is in gallery order too. */
const HASHED = ["resolve", "candidates", "requested", "pools", "imports", "ownRemix"] as const;
function condense(dump: Dump): Dump {
  const out: Dump = { ...dump };
  for (const section of HASHED) {
    const groups = new Map<string, string[]>();
    for (const key of Object.keys(dump[section]).sort()) {
      let value = dump[section][key];
      if (section === "pools") value = [...(value as string[])].sort();
      if (section === "imports") {
        const row = value as { plan: unknown };
        if (typeof row.plan === "object" && row.plan !== null) {
          const plan = row.plan as { moreOptions: string[] };
          value = { ...row, plan: { ...plan, moreOptions: [...plan.moreOptions].sort() } };
        }
      }
      const group = key.split("|").slice(0, 2).join("|");
      groups.set(group, [...(groups.get(group) ?? []), `${key}=${JSON.stringify(value)}`]);
    }
    out[section] = Object.fromEntries(
      [...groups].map(([group, rows]) => [
        group,
        `${rows.length}:${createHash("sha256").update(rows.join("\n")).digest("hex").slice(0, 16)}`,
      ]),
    );
  }
  return out;
}

const FIXTURE = path.join(__dirname, "fixtures", "frame-picker-groups-main.json");
const capturePath = process.env.FRAME_GROUPS_CAPTURE;
const fullCapturePath = process.env.FRAME_GROUPS_CAPTURE_FULL;

describe("the frame picker's groups: a classification change only", () => {
  if (capturePath || fullCapturePath) {
    it("records every decision (run on the commit before the move)", () => {
      const dump = compute();
      if (capturePath) fs.writeFileSync(capturePath, `${JSON.stringify(condense(dump), null, 1)}\n`);
      if (fullCapturePath) fs.writeFileSync(fullCapturePath, `${JSON.stringify(dump)}\n`);
    }, 300_000);
    return;
  }
  const main = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as Dump;
  const raw = withoutStationDresses(asOneExtendedFrame(compute()));
  const branch = condense(raw);

  /** The keys of a section whose value differs from main's. */
  const changed = (section: string): string[] =>
    [...new Set([...Object.keys(main[section]), ...Object.keys(branch[section])])]
      .filter((key) => JSON.stringify(main[section][key]) !== JSON.stringify(branch[section][key]))
      .sort();

  it("computes the same cases as the recording", () => {
    expect(Object.keys(branch).sort()).toEqual(Object.keys(main).sort());
    for (const section of Object.keys(main)) {
      expect(Object.keys(branch[section]).sort(), section).toEqual(Object.keys(main[section]).sort());
    }
  });

  // --- what did NOT change -------------------------------------------------
  // The kind gate: identical but for the token frames past the 2014–19
  // arch's own pair (the text boxes, 4.49 (b), and the M20+ full-art
  // design, 4.48 / 4.50), which dress the token kind ALONE since the
  // rendering-safety fix — as the Nyx dress (4.51) and the tall boxes (4.55,
  // both dropped from the dump) already did. Main let a planeswalker, a land
  // or an instant save on them; the picker never offered one (`supports`,
  // below, is main's). Every changed row is such a frame refusing a kind it
  // took on main; none of them refuses a token.
  it("refuses — which kinds a frame refuses: main's, but the newer token frames refuse every kind but the token", () => {
    const tokenFrames = [
      "m15tokentext",
      "m15tokenartifacttext",
      "m20token",
      "m20tokentext",
      "m20tokentall",
      "m20tokenartifact",
      "m20tokenartifacttext",
      "m20tokenartifacttall",
    ];
    const moved = changed("refuses");
    expect(moved.length).toBeGreaterThan(0);
    for (const key of moved) {
      const [template, kind] = key.split("|");
      expect(tokenFrames, key).toContain(template);
      expect(kind, key).not.toBe("token");
      expect([main.refuses[key], branch.refuses[key]], key).toEqual([false, true]);
    }
    for (const template of tokenFrames) {
      expect(branch.refuses[`${template}|token`], template).toBe(false);
      for (const kind of CARD_KIND_VALUES) {
        const key = `${template}|${kind}`;
        if (kind !== "token" && key in branch.refuses) expect(branch.refuses[key], key).toBe(true);
      }
    }
  });

  it.each([
    ["supports", "which kinds a frame is offered to"],
    ["base", "the Frame-section base of every frame, per kind"],
    ["resolve", "the published-frame resolver, every kind × frame × colour × policy"],
    ["candidates", "the import's candidate frames"],
    ["walkthrough", "the kind a frame's walk-through opens as"],
    ["notice", "the 'bordered' word of an import's treatment notice"],
    ["ownRemix", "the frame a remix of an own card keeps"],
    ["kindGate", "the server's kind gate for a stored card"],
    ["basicFallback", "where a basic-only frame's card goes when it stops being a basic"],
  ])("%s — %s: identical to origin/main", (section) => {
    expect(changed(section)).toEqual([]);
  });

  // Every captured printing's import: identical but for TODO 4.48's last
  // pieces — the M20 token's crown and its two-colour split are drawn by the
  // full-art templates now, so TMKM #13 (a crowned G|W token) and TMKM #10
  // (a W|U token) are EXACT on them wherever they are verified (production's
  // ticks and every verified policy), where main left them nearest with the
  // crown / two-colour gap. Their frame, kind and landing are main's.
  // …and the arch's tall-box printings (TODO 4.55: TAKH #1, TSOI #11), exact
  // on the tall box where it is verified — "all" alone: production has not
  // ticked it; until then they land where main lands them.
  it("imports — every captured printing's match, landing, chooser and remix landing: the same, but the crowned and two-colour M20 tokens exact (4.48), the Nyx tokens (4.51) and the tall-box arch tokens (4.55) exact once verified", () => {
    // …and TODO 4.11: the Lord of the Rings scroll's border is true (its Card
    // Conjurer masters), so LTR #482 is EXACT on it once verified (only
    // "all" verifies it); production lands it where main does.
    expect(raw.imports["all|ltr-482"]).toMatchObject({ frame_template: "lotrscroll", match: ["exact", "lotrscroll", null] });
    // …and the ring's (LTR #306, TODO 4.11 too), the same way.
    expect(raw.imports["all|ltr-306"]).toMatchObject({ frame_template: "lotr", match: ["exact", "lotr", null] });
    // …and the MUL Tarkir dragon wings' (MUL #1 / #60, TODO 4.11 too).
    expect(raw.imports["all|mul-1"]).toMatchObject({ frame_template: "tarkirdragon", match: ["exact", "tarkirdragon", null] });
    expect(raw.imports["all|mul-60"]).toMatchObject({ frame_template: "tarkirdragon", match: ["exact", "tarkirdragon", null] });
    // …and the Tarkir: Dragonstorm draconic and ghostfire (TDM #303 / #400,
    // TODO 4.11 layout v68: the border MSE paints at render time painted
    // under their masters).
    expect(raw.imports["all|tdm-303"]).toMatchObject({ frame_template: "tarkirdraconic", match: ["exact", "tarkirdraconic", null] });
    expect(raw.imports["all|tdm-400"]).toMatchObject({ frame_template: "tarkirghostfire", match: ["exact", "tarkirghostfire", null] });
    // …and a draconic-showcase Omen (TDM #320, TODO 4.27): the Omen kind on
    // the Omen frame once verified (the dump drops the new frame's name from
    // its lists: the landing reads `omen` here), main's adventure landing
    // where it isn't.
    expect(raw.imports["all|tdm-320"]).toMatchObject({ kind: "omen", match: ["nearest", "tarkirdraconic"], landing: "exact|omen|w", remix: "omen|creature" });
    for (const policy of ["prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|tdm-320`], policy).toMatchObject({ kind: "adventure", match: ["nearest", "tarkirdraconic", "adventure"], landing: "exact|adventure|w", remix: "adventure|creature" });
    }
    // …and the Bloomburrow woodland and Avatar elemental (BLB #295 / #316,
    // TLA #338, TLE #315; TODO 4.11 layout v69: the footers and title bar MSE
    // paints at render time built into their masters) — on their own frame
    // as before, exact once verified.
    for (const [key, template] of [["blb-295", "bloomburrow"], ["blb-316", "bloomburrow"], ["tla-338", "avatar"], ["tle-315", "avatar"]] as const) {
      expect(raw.imports[`all|${key}`], key).toMatchObject({ frame_template: template, match: ["exact", template, null] });
    }
    // …and the Bloomburrow anime (BLB #343; TODO 4.11 / 4.35 layout v70): its
    // border is true (one master in print's look) and its art full bleed, so
    // it is EXACT once verified and lands on the standard frame (1.18:
    // Scryfall's art_crop is the classic window) under every policy, the
    // anime offered.
    for (const policy of ["all", "prodPlusMoved", "prod"]) {
      // Exact once verified ("all"); nearest where it isn't ticked (production).
      expect(raw.imports[`${policy}|blb-343`], policy).toMatchObject({ frame_template: "m15", match: [policy === "all" ? "exact" : "nearest", "bloomanime", "m15"] });
    }
    expect(raw.imports["all|blb-343"]).toMatchObject({ plan: { options: ["m15*", "bloomanime", "bloomburrow"] } });
    // …and the borderless textless spells (TODO 4.37): MSH #385 names the
    // borderless textless frame once verified, its landing main's, the
    // frame among its first choices beside the textless promo frame (the
    // dump keeps its name there: IMPORT_VISIBLE). A black-bordered textless
    // promo (SCH #3, PF19 #1, below) is never offered it.
    expect(raw.imports["all|msh-385"]).toMatchObject({
      frame_template: "m15textless",
      match: ["nearest", "m15borderlesstextless", "m15textless"],
      plan: { options: ["m15textless*", "m15borderlesstextless", "m15artifact"] },
    });
    // …and the borderless nickname plate (TODO 6.3a): the flavour-name
    // printings on the borderless spell and land frames (IKO #275 Godzilla,
    // LTC #361 / #366) name their frame EXACT now — the plate drawn there —
    // under every policy; the landing (1.18), the chooser and the remix are
    // main's.
    for (const policy of ["all", "prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|iko-275`], policy).toMatchObject({ frame_template: "m15", match: ["exact", "m15borderless", "m15"], remix: "m15|creature" });
      for (const key of ["ltc-361", "ltc-366"]) {
        expect(raw.imports[`${policy}|${key}`], `${policy}|${key}`).toMatchObject({ frame_template: "m15land", match: ["exact", "m15borderlessland", "m15land"], remix: "m15land|land" });
      }
    }
    // …and the source-material printings (TODO 4.36): TLE #1, a
    // source-material instant, is EXACT on the source-material frame once it
    // is verified ("all" alone), the import landing on the M15 standard
    // (1.18: an edge-to-edge frame is never a landing) with the frame among
    // its first choices (the dump keeps its name there: IMPORT_VISIBLE) —
    // tests/unit/creator/source-material-frame.test.ts holds the rest.
    expect(raw.imports["all|tle-1"]).toMatchObject({
      frame_template: "m15",
      match: ["exact", "sourcematerial", "m15"],
      plan: { options: ["m15*", "sourcematerial"] },
    });
    // …and the Tarkir: Dragonstorm clan showcase (TODO 4.36 part B): TDM #327
    // Anafenza is EXACT on the clan showcase once it is verified ("all" alone),
    // the import landing there (its art window is no edge-to-edge one) with
    // no chooser; under production's list main's M15 landing, unchanged —
    // tests/unit/creator/tdm-clan-frame.test.ts holds the rest.
    expect(raw.imports["all|tdm-327"]).toMatchObject({ frame_template: "tdmclan", match: ["exact", null], plan: "none", remix: "tdmclan|creature" });
    expect(raw.imports["prod|tdm-327"]).toMatchObject({ frame_template: "m15", match: ["nearest", "m15borderless", "m15"] });
    expect(changed("imports")).toEqual([
      // The borderless walkers with FOUR printed rows (TODO 4.7's tall
      // walker: AFR #284, CMR #512, FDN #359, M21 #281, NEO #303, PS19
      // #207, WOE #297) land on m15pw as on main (1.18), and where the
      // bordered tall box is verified ("all" alone) the chooser takes it
      // instead of m15pw (the rows pick it; the dump drops its name) —
      // tests/unit/scryfall/walker-tall-imports.test.ts holds those plans.
      // (DMU #375 Ajani prints the two-colour frame: m15pw's pair dress,
      // as main.)
      "all|afr-284",
      "all|blb-295",
      "all|blb-316",
      "all|blb-343",
      "all|cmr-512",
      // DSK #334 Dazzling Theater // Prop Room, a borderless Room (TODO
      // 4.27): the Room kind on the Room frame where it is verified ("all"
      // alone; below).
      "all|dsk-334",
      "all|fdn-359",
      // FUT #18 Aven Mindcensor, a futureshifted printing (TODO 4.15): exact
      // on the Future Sight frame once it is verified ("all"); where it isn't
      // (production) nearest on main's M15 landing — unsupported before
      // PipGlyph drew the frame: the match's status moved, the landing,
      // chooser and remix didn't (below).
      "all|fut-18",
      // FUT #19 Blade of the Sixth Pride, a futureshifted TEXTLESS printing
      // (TODO 4.15c): exact on the textless body once it is verified ("all"
      // alone: the dump keeps the template's name in a row's landing);
      // production's landing is main's.
      "all|fut-19",
      "all|iko-275",
      "all|ltc-361",
      "all|ltc-366",
      "all|ltr-306",
      "all|ltr-482",
      "all|m21-281",
      // MB2 #194 Kobolds of Kher Keep, the same (the fixture holds no
      // release date, so the 2024 redrawing's gap doesn't read it).
      "all|mb2-194",
      // MSH #385 The Mind Stone, a borderless textless headliner: NAMES the
      // borderless textless frame once it is verified (TODO 4.37, "all"
      // alone) — nearest, landing on the textless promo frame as on main.
      "all|msh-385",
      "all|mul-1",
      // MUL #5 Kwende, a Dominaria legend: on the Stained Glass frame since
      // TODO 4.11 wave 2 (exact once verified; nearest on it until then) —
      // tests/unit/scryfall/stained-glass-imports.test.ts.
      "all|mul-5",
      "all|mul-60",
      "all|neo-303",
      "all|pf19-1",
      "all|ps19-207",
      "all|sch-3",
      "all|sta-1",
      "all|takh-1",
      "all|tdm-303",
      // TDM #320 Twinmaw Stormbrood, a draconic-showcase Omen: the Omen kind
      // on the Omen frame once that is verified (TODO 4.27, "all" alone) —
      // still nearest, the showcase frame named; where it isn't (production)
      // main's adventure landing, unchanged.
      "all|tdm-320",
      // TDM #327 Anafenza, Unyielding Lineage, a clan-showcase legend: EXACT on the
      // clan showcase once it is verified (TODO 4.36 part B, "all" alone).
      "all|tdm-327",
      // TDM #399 Ugin / #401 Elspeth, the black ghostfire run's walkers
      // (TODO 4.5b b3): the ghostfire WALKER body names them — exact on it
      // once verified ("all"; the trimmed fixture holds no rules text, so
      // the regular height's rule), and under every other policy the match
      // names m15pw instead of the ghostfire with m15pw as its landing (the
      // landing, chooser and remix are main's — below).
      "all|tdm-399",
      "all|tdm-400",
      "all|tdm-401",
      "all|tdsk-10", "all|tdsk-4", "all|teoc-13",
      "all|tla-338",
      // TLE #1, a source-material printing: EXACT on the source-material
      // frame once it is verified (TODO 4.36, "all" alone).
      "all|tle-1",
      "all|tle-315",
      "all|tmkm-10", "all|tmkm-13", "all|tmom-16", "all|tsoi-11",
      "all|unf-235",
      // UNH #120 Who // What // When // Where // Why, a split printing of
      // two colours and more: the same split landing, judged in its FIRST
      // part's colour (w) where the import keeps each part's colour on — the
      // save's gate (TODO 4.27's re-check: importFrameColorKey; it read the
      // gold "m", which every policy but "all" leaves unticked).
      "all|unh-120",
      "all|woe-297",
      "all|zne-1",
      "prodPlusMoved|blb-343", "prodPlusMoved|fut-18", "prodPlusMoved|iko-275", "prodPlusMoved|ltc-361", "prodPlusMoved|ltc-366", "prodPlusMoved|mul-5", "prodPlusMoved|pf19-1", "prodPlusMoved|sch-3", "prodPlusMoved|sta-1", "prodPlusMoved|tdm-399", "prodPlusMoved|tdm-401", "prodPlusMoved|tmkm-10", "prodPlusMoved|tmkm-13", "prodPlusMoved|tmom-16", "prodPlusMoved|unf-235",
      "prod|blb-343", "prod|fut-18", "prod|iko-275", "prod|ltc-361", "prod|ltc-366", "prod|mul-5", "prod|pf19-1", "prod|sch-3", "prod|sta-1", "prod|tdm-399", "prod|tdm-401", "prod|tmkm-10", "prod|tmkm-13", "prod|tmom-16", "prod|unf-235",
    ]);
    // …and the black ghostfire walkers (TODO 4.5b b3): where the walker body
    // isn't verified (production) the import is main's but for the frame its
    // match NAMES — m15pw, the landing it always had, instead of the
    // ghostfire with m15pw as its landOn: that row with main's match is the
    // recording's, hash for hash; where it is ("all") exact on the body.
    for (const [key, colour] of [["tdm-399", "c"], ["tdm-401", "w"]] as const) {
      for (const policy of ["prod", "prodPlusMoved"]) {
        const k = `${policy}|${key}`;
        const row = raw.imports[k] as { match: unknown; plan: { moreOptions: string[] } };
        expect(row, k).toMatchObject({ frame_template: "m15pw", match: ["nearest", "m15pw", null], landing: `exact|m15pw|${colour}`, remix: "m15pw|planeswalker" });
        const asMain = { ...row, match: ["nearest", "tarkirghostfire", "m15pw"], plan: { ...row.plan, moreOptions: [...row.plan.moreOptions].sort() } };
        expect(`1:${createHash("sha256").update(`${k}=${JSON.stringify(asMain)}`).digest("hex").slice(0, 16)}`, k).toBe(main.imports[k]);
      }
      expect(raw.imports[`all|${key}`], key).toMatchObject({
        kind: "planeswalker",
        frame_template: "tarkirghostfirepw",
        // (the dump drops the new template's name from the match's list)
        match: ["exact", null],
        landing: `exact|tarkirghostfirepw|${colour}`,
        plan: "none",
        remix: "tarkirghostfirepw|planeswalker",
      });
    }
    expect(raw.imports["all|fut-18"]).toMatchObject({ frame_template: "future", match: ["exact", null] });
    expect(raw.imports["all|fut-19"]).toMatchObject({ frame_template: "futuretextless", match: ["exact", null], landing: "exact|futuretextless|w", remix: "futuretextless|creature" });
    expect(raw.imports["all|mb2-194"]).toMatchObject({ frame_template: "futuretextless", match: ["exact", null], landing: "exact|futuretextless|r" });
    for (const policy of ["prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|fut-18`], policy).toMatchObject({ frame_template: "m15", match: ["nearest", "m15", null] });
      expect((raw.imports[`${policy}|fut-18`] as { landing: string }).landing, policy).toMatch(/^exact\|m15\|w$/);
    }
    // …and the Room (TODO 4.27): DSK #334 is the Room kind on the Room frame
    // where that is verified ("all": nearest — the borderless dress is
    // 4.38's — the chooser offering the Room frame alone, the remix there);
    // where it isn't (production) the import is main's EXACTLY — its match,
    // chooser, landing and remix (unchanged above;
    // tests/unit/scryfall/room-fallback-main.test.ts holds every path).
    expect(raw.imports["all|dsk-334"]).toMatchObject({ kind: "room", landing: "exact|room|w", plan: { options: ["room*"], preselected: { template: "room" } }, remix: "room|enchantment" });
    // …and the textless printings (TODO 4.42a, owner 2026-11-30): a
    // black-bordered promo of the textless frames' design (SCH #3, PF19 #1)
    // is EXACT on the textless frame where it is verified ("all" and
    // "prodPlusMoved" verify it), with no chooser; where it isn't
    // (production) the M15 standard stands in — the frame main's import was
    // switched to, now asked for — and the chooser offers what main's did.
    for (const key of ["sch-3", "pf19-1"]) {
      for (const policy of ["all", "prodPlusMoved"]) {
        expect(raw.imports[`${policy}|${key}`], `${policy}|${key}`).toMatchObject({ frame_template: "m15textless", match: ["exact", "m15textless", null], plan: "none" });
      }
      expect(raw.imports[`prod|${key}`], key).toMatchObject({ frame_template: "m15", match: ["nearest", "m15", null], plan: { options: ["m15*"], preselected: { template: "m15" } } });
      expect((raw.imports[`prod|${key}`] as { landing: string }).landing, key).toMatch(/^exact\|m15\|/);
    }
    // A borderless TEXTLESS basic (UNF #235) is nearest the borderless
    // full-art basic as `borderless/basic` is — the import on the land frame
    // (1.18), under every policy — no longer the promos' textless land frame.
    for (const policy of ["all", "prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|unf-235`], policy).toMatchObject({ frame_template: "m15land", match: ["nearest", "fullartland", "m15land"], landing: "exact|m15land|w", remix: "m15land|land" });
    }
    // …and TODO 4.11 wave 2: the Strixhaven Mystical Archive (STA #1) names
    // its own frame under every policy — EXACT on it once verified ("all"),
    // nearest where it isn't ticked (production), and there it lands where
    // main lands it: the standard frame (frame-switched to m15, the chooser
    // offering M15).
    expect(raw.imports["all|sta-1"]).toMatchObject({ frame_template: "mysticalarchive", match: ["exact", null], landing: "exact|mysticalarchive|w", remix: "mysticalarchive|sorcery" });
    for (const policy of ["prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|sta-1`], policy).toMatchObject({ frame_template: "mysticalarchive", match: ["nearest", null], landing: "frame-switched|m15|w", remix: "m15|sorcery" });
    }
    // …and TODO 4.11 wave 1: a two-colour Expedition (ZNE #1 Flooded
    // Strand, white and blue) prints a split pinline the frame doesn't draw
    // yet — on its own frame still, NEAREST through the two-colour gap even
    // with every combo verified ("all"), and there dressed in, gated in and
    // offered in the frame's PLAIN land master `c`, not the gold one (owner
    // 2026-10-22; importFrameColorKey). Where the Expedition frame isn't
    // ticked (production) it lands where main lands it — m15land in its
    // gold, the chooser offering the same frames — so only "all" differs.
    for (const policy of ["all", "prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|zne-1`], policy).toMatchObject({ frame_template: "expeditionland", match: ["nearest", "expeditionland", null] });
    }
    expect(raw.imports["all|zne-1"]).toMatchObject({
      landing: "exact|expeditionland|c",
      plan: { preselected: { template: "expeditionland" } },
      remix: "expeditionland|land",
    });
    for (const policy of ["prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|zne-1`], policy).toMatchObject({ landing: "frame-switched|m15land|m", remix: "m15land|land" });
    }
    // …and TODO 5.5 (c): MOM's transforming Incubator // Phyrexian lands on
    // the same full-art frame, NEAREST (the `dfc-token-transform` gap: the
    // plain pair has no transform icons) — the rest of it main's.
    for (const policy of ["all", "prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|tmom-16`], policy).toMatchObject({ kind: "token", frame_template: "m20tokenartifacttext", match: ["nearest", "m20tokenartifacttext", null] });
    }
    for (const policy of ["all", "prodPlusMoved", "prod"]) {
      expect(raw.imports[`${policy}|tmkm-10`], policy).toMatchObject({ kind: "token", frame_template: "m20token", match: ["exact", "m20token", null] });
      expect(raw.imports[`${policy}|tmkm-13`], policy).toMatchObject({ kind: "token", frame_template: "m20tokentext", match: ["exact", "m20tokentext", null] });
    }
    // …and TODO 4.51: the Nyx tokens land EXACT on the Nyx dress once it is
    // verified (only "all" verifies it); until then main's landing, the
    // plain full-art template, nearest with the starfield gap.
    expect(raw.imports["all|tdsk-4"]).toMatchObject({ kind: "token", frame_template: "m20tokennyx", match: ["exact", null] });
    expect(raw.imports["all|tdsk-10"]).toMatchObject({ kind: "token", frame_template: "m20tokennyx", match: ["exact", null] });
    expect(raw.imports["all|teoc-13"]).toMatchObject({ kind: "token", frame_template: "m20tokenartifactnyx", match: ["exact", null] });
    expect(raw.imports["all|takh-1"]).toMatchObject({ kind: "token", frame_template: "m15tokentall", match: ["exact", null] }); // (the dump drops the tall templates from its lists)
    expect(raw.imports["all|tsoi-11"]).toMatchObject({ kind: "token", frame_template: "m15tokenartifacttall", match: ["exact", null] });
  });

  // The AI's random pools: identical but for layout v58 (TODO 4.35 / 4.42),
  // which made the textless pair TEXTLESS profiles — `resolveGeneratedFrame`
  // never draws one for a card with text while another frame it fits is
  // published (TODO 1.24). Recorded in full on origin/main (da0b9d1b) and
  // here: the 350 pools that differ differ ONLY by m15textless /
  // m15textlessland leaving a face that carries text (plain, artifactWord,
  // enchantmentWord, vehicle, fourRows); the textless and basic faces are unchanged.
  it("pools — the frames in the AI's random pool: the same, but the textless pair never offered to a card with text (v58)", () => {
    // Only where the pair is verified (production verifies neither), and only
    // the kinds the pair dresses.
    const kinds = ["artifact", "creature", "enchantment", "instant", "land", "sorcery", "spell", "token"];
    // …and the planeswalker's where the bordered tall box is verified ("all"
    // alone, TODO 4.7's tall walker): a four-row face's pool holds m15pwtall
    // in m15pw's place (the dump drops its name) — walker-rows-follow.test.ts.
    expect(changed("pools")).toEqual(
      ["all", "prodPlusMoved"].flatMap((policy) => [...kinds, ...(policy === "all" ? ["planeswalker"] : [])].sort().map((kind) => `${policy}|${kind}`)),
    );
    for (const [key, pool] of Object.entries(raw.pools) as [string, string[]][]) {
      const face = key.split("|")[3];
      if (face === "textless" || face === "none" || face === "basic") continue;
      expect(pool.filter((t) => t === "m15textless" || t === "m15textlessland"), key).toEqual([]);
    }
  });

  // An AI card asked for a frame by name: identical but for the textless
  // pair (layout v58): a request for m15textless / m15textlessland is
  // honoured only for a face with no rules or flavour text — a face with
  // some is given the pool's pick, as a random request is (TODO 1.24).
  // Recorded in full on origin/main (a6415e5e) and here: the 392 decisions
  // that differ are all a request for the pair on a face that carries text
  // (plain, artifactWord, enchantmentWord, vehicle), each now off the pair.
  it("requested — an AI card asked for a frame by name: the same, but the textless pair never given to a card with text (v58)", () => {
    const kinds = ["artifact", "creature", "enchantment", "instant", "land", "sorcery", "spell", "token"];
    // …and the planeswalker's where the bordered tall box is verified ("all"
    // alone, TODO 4.7's tall walker): a four-row face asked for m15pw lands
    // on m15pwtall — walker-rows-follow.test.ts.
    expect(changed("requested")).toEqual(
      ["all", "prodPlusMoved"].flatMap((policy) => [...kinds, ...(policy === "all" ? ["planeswalker"] : [])].sort().map((kind) => `${policy}|${kind}`)),
    );
    for (const [key, frame] of Object.entries(raw.requested) as [string, string | null][]) {
      const parts = key.split("|");
      const face = parts[3];
      const requested = parts[parts.length - 1];
      if (requested !== "m15textless" && requested !== "m15textlessland") continue;
      if (face === "textless" || face === "none" || face === "basic") continue;
      expect(frame === "m15textless" || frame === "m15textlessland", key).toBe(false);
    }
  });

  it("a kind's gallery holds the same frames in the same colours, the frames that stayed in the same order", () => {
    const parse = (row: string) => {
      const [template, era, group, colours] = row.split("|");
      return { template, era, group, colours };
    };
    for (const key of Object.keys(main.gallery)) {
      const before = (main.gallery[key] as string[]).map(parse);
      const after = (branch.gallery[key] as string[]).map(parse);
      const colours = (rows: typeof before) => rows.map((r) => `${r.template}|${r.colours}`).sort();
      expect(colours(after), key).toEqual(colours(before));
      const stayed = (rows: typeof before) =>
        rows.filter((r) => !isMoved(r.template)).map((r) => `${r.template}|${r.era}|${r.group}`);
      expect(stayed(after), key).toEqual(stayed(before));
    }
  });

  it("the AI options dialog is offered the same frames per card type", () => {
    for (const key of Object.keys(main.aiChoices)) {
      expect([...(branch.aiChoices[key] as string[])].sort(), key).toEqual([...(main.aiChoices[key] as string[])].sort());
    }
  });

  it("the frames that were NOT moved keep their group: the constellation showcase and the Expeditions stay showcases", () => {
    // Owner decisions pending (PR body): Theros Beyond Death's constellation
    // frame (THB #258–268: Scryfall `showcase`, black border) is one set's
    // showcase, not a borderless Nyx frame; the Zendikar Expeditions are one
    // block's masterpiece series.
    expect(eraForTemplate("nyx")).toBe("showcase");
    expect(eraForTemplate("expeditionland")).toBe("showcase");
    expect(eraForTemplate("m15nyx")).toBe("m15");
  });

  // --- what changed, exactly -----------------------------------------------
  it("the five frames sit in the M15 era as variations, after the kind's other M15 variations and before the showcases", () => {
    for (const key of Object.keys(branch.gallery)) {
      const rows = (branch.gallery[key] as string[]).map((row) => row.split("|"));
      const before = (main.gallery[key] as string[]).map((row) => row.split("|"));
      for (const [template, era, group] of rows) {
        if (!isMoved(template)) continue;
        expect([era, group], `${key} ${template}`).toEqual(["m15", "skin"]);
        expect(before.find((r) => r[0] === template)?.slice(1, 3), `${key} ${template}`).toEqual(["showcase", "showcase"]);
      }
      const firstShowcase = rows.findIndex((r) => r[2] === "showcase");
      const lastMoved = rows.map((r) => isMoved(r[0])).lastIndexOf(true);
      if (firstShowcase !== -1 && lastMoved !== -1) expect(lastMoved, key).toBeLessThan(firstShowcase);
      // …in the order they had among themselves.
      expect(rows.filter((r) => isMoved(r[0])).map((r) => r[0]), key).toEqual(
        before.filter((r) => isMoved(r[0])).map((r) => r[0]),
      );
    }
  });

  it("no frame is left in or added to the showcase group but by the move", () => {
    const showcase = (dump: Dump) =>
      TEMPLATES.filter((t) => (dump.labels[t] as { era: string } | undefined)?.era === "showcase");
    // (The land dress, folded away, is an M15 variation like extendedart.)
    expect(eraForTemplate(LAND_DRESS)).toBe("m15");
    expect(showcase(main).filter((t) => !showcase(branch).includes(t))).toEqual([...MOVED]);
    expect(showcase(branch).filter((t) => !showcase(main).includes(t))).toEqual([]);
    // Their frame SETS (the admin's treatment batches, the import's
    // families) are untouched.
    expect(MOVED.map((t) => FRAME_TEMPLATE_SET[t])).toEqual(["extended", "fullartset", "fullartset", "fullartset", "fullartset"]);
  });

  it("only the moved frames' labels changed", () => {
    expect(changed("labels")).toEqual([...MOVED].sort());
    expect(Object.fromEntries(MOVED.map((t) => [t, branch.labels[t]]))).toEqual({
      extendedart: {
        era: "m15",
        label: "Extended Art",
        describe: "M15 (2015) Extended Art",
        eraGroup: "Extended Art",
        setQualified: "Extended Art",
      },
      m15fullartland: {
        era: "m15",
        label: "Full-Art Basic Land",
        describe: "M15 (2015) Full-Art Basic Land",
        eraGroup: "Full-Art Basic Land",
        setQualified: "Full-Art Basic Land",
      },
      fullartland: {
        era: "m15",
        label: "Borderless Full-Art Basic Land",
        describe: "M15 (2015) Borderless Full-Art Basic Land",
        eraGroup: "Borderless Full-Art Basic Land",
        setQualified: "Borderless Full-Art Basic Land",
      },
      m15textless: {
        era: "m15",
        label: "Textless",
        describe: "M15 (2015) Textless",
        eraGroup: "Textless",
        setQualified: "Textless",
      },
      m15textlessland: {
        era: "m15",
        label: "Textless Land",
        describe: "M15 (2015) Textless Land",
        eraGroup: "Textless Land",
        setQualified: "Textless Land",
      },
    });
  });

  it("a kind change on a card wearing a moved frame keeps the M15 era without asking — the same frame as before", () => {
    // …and a ghostfire card made a planeswalker keeps the treatment on its
    // walker body (TODO 4.5b b3, treatmentFrameForKindChange), where main
    // asked to move it to m15pw — tests/unit/frames/ghostfire-walker.test.ts.
    expect(main.kindChange["tarkirghostfire|planeswalker"]).toBe("confirm|m15pw|planeswalker|");
    expect(branch.kindChange["tarkirghostfire|planeswalker"]).toBe("apply|tarkirghostfirepw|planeswalker|");
    const keys = changed("kindChange").filter((key) => key !== "tarkirghostfire|planeswalker");
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      const [template] = key.split("|");
      expect(isMoved(template), key).toBe(true);
      const [beforeAction, ...beforePatch] = (main.kindChange[key] as string).split("|");
      const [afterAction, ...afterPatch] = (branch.kindChange[key] as string).split("|");
      expect([beforeAction, afterAction], key).toEqual(["confirm", "apply"]);
      expect(afterPatch, key).toEqual(beforePatch);
    }
  });

  it("the variations listed under a base gained the moved frames, and nothing else moved", () => {
    for (const key of changed("skins")) {
      const before = (main.skins[key] as string[] | undefined) ?? [];
      const after = (branch.skins[key] as string[] | undefined) ?? [];
      expect(after.slice(0, before.length), key).toEqual(before);
      expect(after.slice(before.length).every(isMoved), key).toBe(true);
    }
  });
});
