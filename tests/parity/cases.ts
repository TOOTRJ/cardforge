import type { CardRowForBake } from "@/lib/cards/bake-core";
import { visualCases, type VisualCase, type VisualFace } from "../visual/matrix";
import { parityFileName } from "./shared";

// ---------------------------------------------------------------------------
// The preview ⇄ bake parity matrix (TODO 3.11): the cards BOTH renderers draw
// — components/cards/card-preview.tsx in headless Chromium and
// lib/render/card-image.tsx through Satori — and tests/parity compares, at
// 750 px and at HD.
//
// Every case is a row of tests/visual/matrix.ts, taken BY ID (a renamed or
// removed case fails here, so the two harnesses cannot drift apart), a few of
// them with fields laid over the row for what the hash matrix has no reason
// to hold: the prints' symbols in one cost and one rules box, and art away
// from its default position. One case per template FAMILY and per feature
// that has drifted between the renderers before — not every template: the
// hash gate (7.1) already holds every bake still; this suite holds the
// preview to the bake.
//
// Adding a case costs about 3 s of CI. Add one in the PR that adds a new
// rendering feature to both renderers (a new overlay, a new slot, a new
// symbol kind).
// ---------------------------------------------------------------------------

export type ParityCase = {
  /** Stable id (file names, thresholds, the report). */
  id: string;
  /** Which face both renderers draw. */
  face: VisualFace;
  /** The stored row (lib/cards/bake-core.ts rowToPreviewData). */
  row: CardRowForBake;
  /** What the case is there to hold (the report prints it). */
  why: string;
  /** The art both renderers are given instead of the coded PNG (TODO 3.14):
   *  "tagged-jpeg" — a JPEG stored sideways with EXIF Orientation 6, as a
   *  row saved before 3.14 holds it (Chrome turns it; the bake must too);
   *  "uploaded-jpeg" — the same photo through prepareUploadBytes, as every
   *  upload is stored today (upright pixels, no tag). */
  /** "stripes" — a high-contrast picture (TODO 4.27a): black, white and
   *  saturated bars down the whole card, under the station frame's
   *  see-through box — where a blend that differs between the renderers
   *  would show in every band. */
  art?: "tagged-jpeg" | "uploaded-jpeg" | "stripes";
};

/** A name with its first word in a span (the v81 picks' twin). */
const styledFirstWord = (title: string | null | undefined): string | null => (title?.trim() ? title.trim().replace(/^(\S+)/, "*$1*") : null);

type Pick = {
  /** The visual matrix case whose row this is. */
  from: string;
  why: string;
  /** A suffix for the id when the row is changed (`row`). */
  as?: string;
  row?: (row: CardRowForBake) => Partial<CardRowForBake>;
  art?: ParityCase["art"];
};

/** Every symbol kind lib/cards/mana-gem.ts draws its own way (layout v49),
 *  in ONE cost: a generic, X, a hybrid, a two-generic hybrid, a Phyrexian
 *  (×1.2 disc), a two-colour Phyrexian, snow, colourless and a colour. */
const SYMBOL_COST = "{X}{2}{W/U}{2/B}{R/P}{G/U/P}{S}{C}{G}";
/** …and in rules text: tap, untap, energy (no disc), the same hybrids and
 *  Phyrexian symbols inline, a loyalty-free plain line and a dash. */
/** ~1,200 characters: a box past the 42 px floor on any frame (the source
 *  material's clip at the floor, TODO 4.36). */
const FLOOR_RULES =
  "Flying, vigilance, lifelink, first strike, ward {2}\nWhenever this creature attacks, choose one or more — • Draw a card, then discard a card. • Create a 1/1 white Spirit creature token with flying. • Put a +1/+1 counter on each other creature you control. • Scry 2.\nWhenever another creature you control dies, you may pay {1}{W/U}. If you do, return that card to the battlefield under its owner's control at the beginning of the next end step, tapped and attacking.\n{2}{W/U}, {T}: Look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order. Activate only as a sorcery.\nAt the beginning of your upkeep, if you control seven or more creatures, you win the game unless an opponent controls an artifact or enchantment that was cast this turn from anywhere other than their hand. Then each opponent loses 2 life and you gain 2 life for each creature you control with power 4 or greater.";

const SYMBOL_RULES =
  "{T}, {Q}: Add {W/U}{2/B} or {R/P}{G/U/P}. You get {E}{E}.\n{S}{C}, {T}: Draw a card — then discard a card unless you pay {X}{G}.\nFlying, trample";

/** DTK #224 Kolaghan's Command's Oracle text (TODO 3.16's acceptance case):
 *  "Choose two —" and four bullet modes, two of them two lines. */
const KOLAGHANS_COMMAND =
  "Choose two —\n• Return target creature card from your graveyard to your hand.\n• Target player discards a card.\n• Destroy target artifact.\n• Kolaghan’s Command deals 2 damage to any target.";

const PICKS: readonly Pick[] = [
  // --- M15 and its symbols -------------------------------------------------
  { from: "m15/b/creature-edge", why: "100/100, a four-mode Command, reversed-hybrid and unknown symbols" },
  {
    from: "m15/r/creature-long",
    as: "@command",
    why: "a four-mode Command (DTK #224): its modes hung where their first word starts, the bullet gap apart, and the flavour bar under them — 96 % of the column, faded ends (3.16 / 3.19, v74)",
    row: () => ({ rules_text: KOLAGHANS_COMMAND, flavor_text: "“Hesitation is a sign of weakness.”\n—Kolaghan" }),
  },
  {
    from: "m15/g/creature-long",
    as: "@symbols",
    why: "a nine-pip cost and every symbol kind in cost and rules (v49)",
    row: () => ({ cost: SYMBOL_COST, rules_text: SYMBOL_RULES, flavor_text: null }),
  },
  { from: "m15/c/creature-long", why: "the see-through colourless master: art under the frame" },
  { from: "m15/w/creature-long@centred", why: "centred rules (held lines, per-line indents)" },
  {
    from: "m15/g/creature-long@flavor-upright",
    why: "flavour's upright *…* spans: roman words inside the italic, glued pieces of a word, no stars (v71)",
  },
  // --- italic text (layout v81, lib/cards/text-markup.ts): both renderers ---
  {
    from: "m15/r/creature-short@italic-rules",
    why: "v81: rules spans italic, a span inside reminder text and on an ability word upright, a span inside a word (glued pieces) and round symbols — no stars drawn",
  },
  {
    from: "m15/g/creature-long@italic-name",
    why: "v81: the SLANTED name (skewX, one constant) beside a long cost — its runs at explicit kerned widths, the lean counted by the fit, cut with a slanted \"…\"",
  },
  { from: "m15/u/creature-long@italic-type", why: "v81: a slanted Types word and slanted subtypes on the type line before the set symbol" },
  {
    from: "retro/b/creature-long@italic-type",
    why: "v81: the 1997 frame's MPlantin type line in its REAL italic (no slant), beside a slanted display-face name",
  },
  { from: "m15/g/creature-long@italic-nickname", why: "v81: the nickname plate's italic name with an upright (roman) span" },
  { from: "m15token/c/token-long@italic-name", why: "v81: the arch token's small-caps name with a styled span — slanted runs of explicit widths on the row's bottom" },
  { from: "adventure/g/adventure-short@italic-part", why: "v81: the adventure page's styled name and spell text (the back face's twins), beside a styled creature name" },
  {
    from: "tarkirghostfire/b/creature-long",
    as: "@italic-name",
    row: (row) => ({ title_markup: styledFirstWord(row.title) }),
    why: "v81: an OUTLINED name (OUTLINE_SHADOW, drawn as copies by the bake) slanted — the copies are the same runs",
  },
  {
    from: "m15dfcback/g/transform-long",
    as: "@italic-back",
    row: (row) => ({ back_face: { ...(row.back_face as object), title_markup: styledFirstWord((row.back_face as { title?: string } | null)?.title) } as CardRowForBake["back_face"] }),
    why: "v81: a double-faced card's BACK face's styled name (back_face.title_markup) on its own body",
  },
  {
    from: "split/r/split-long",
    as: "@italic-halves",
    row: (row) => ({
      title_markup: styledFirstWord(row.title),
      back_face: { ...(row.back_face as object), title_markup: styledFirstWord((row.back_face as { title?: string } | null)?.title) } as CardRowForBake["back_face"],
    }),
    why: "v81: both turned halves' styled names on the landscape master (the second through SecondFaceBake's twin)",
  },
  {
    from: "m15/g/creature-short",
    as: "@symbol-placeholder",
    // The parity rows carry no owner's map: every code is one with no
    // picture. A picture draws through the custom pip's <img>, as {W}…{C}
    // always did (tests/unit/render/custom-symbols-bake.test.tsx).
    why: "v76: the owner's own symbol with no picture — the placeholder disc (plain, colourless, nothing on it) in the cost beside real pips and inline in rules text, glued to its punctuation",
    row: () => ({ cost: "{1}{*ABC}{G}", rules_text: "{*abc}, {T}: Add {G}{*ABC}.\nFlying" }),
  },
  { from: "m15/g/creature-long@collector", why: "the collector line and the © slot's mark" },
  { from: "m15/wu/creature-long@stamp-pair-crown", why: "crown + holofoil stamp + the two-colour pair, one card" },
  // --- the nickname (TODO 6.3): the plate, its rim and the name on it -------
  { from: "m15/g/creature-long@nickname", why: "the nickname in the title bar, the name on its plate (a long name)" },
  { from: "m15/wu/creature-short@nickname-pair", why: "the nickname plate's rim in the pair's two colours" },
  { from: "m15land/c/land-short@nickname", why: "the nickname plate on the land frame (the land grey)" },
  // --- the borderless nickname plate (TODO 6.3a): hung from the floating pill
  { from: "m15borderless/g/creature-long@nickname-plate", why: "the borderless plate under the floating pill, the name on it (a long name)" },
  { from: "m15borderless/r/creature-long@nickname-plate-crown", why: "the crowned master cut under the plate (the frame's horizontal seam) with the crown's feet shown from the crowned master" },
  { from: "m15borderlessland/wu/land-short@nickname-plate-pair", why: "the borderless land's plate rim over its pair's 585 → 915 ramp" },
  { from: "m15borderless/wu/creature-long@nickname-plate-crown-pair", why: "a crowned PAIR under the plate: the pair's crowned master cut, its feet from that master, the rim over the ramp" },
  // --- …on the borderless walkers and double-faced fronts (TODO 6.3c) ------
  { from: "m15borderlesspw/g/planeswalker-long@nickname-plate", why: "the walker's plate, risen 26 px with its pill (plate and name line), over the walker's art" },
  { from: "m15borderlesspwtall/c/planeswalker-short@nickname-plate", why: "the tall walker's plate in the colourless silver (keyMap c → a)" },
  { from: "m15borderlessdfcfront/r/transform-long@nickname-plate-crown", why: "a crowned transform front cut under the plate beside its icon well, the crown's feet from its crowned master" },
  { from: "m15borderlessmdfcfront/wu/mdfc-long@nickname-plate-crown-pair", why: "a crowned PAIR modal front under the plate: its crowned pair master cut, the rim over the ramp" },
  // --- …and a back face's OWN nickname on the borderless backs (TODO 6.3b) --
  { from: "m15borderlessdfcback/g/transform-long@nickname-plate", why: "the transform back's own nickname: the plate under its floating pill, the well on the right, through the flip" },
  { from: "m15borderlessdfcback/r/transform-long@nickname-plate-crown", why: "a crowned transform back cut under the plate beside its right-hand well (SLD #1612's KING OF WOLVES)" },
  { from: "m15borderlessmdfcback/wu/mdfc-long@nickname-plate-crown-pair", why: "a crowned PAIR modal back under the plate: its crowned pair master cut beside the housing, the rim over the ramp" },
  {
    from: "m15borderlessmdfcback/g/mdfc-long@nickname-plate",
    as: "@selfname",
    // (On a GREEN modal back, not the colourless transform back first
    // tried: there the HD text rise (−3 px, the known "hd-text-rise") of
    // the title, type line and three rules lines over the full-card art
    // region moved the ART region dy −3, which no known difference covers —
    // the same text with no nickname measures −1,−2. Not a divergence.)
    why: "~ on the modal back drawn as the BACK's own nickname (laid out by both renderers), the plate beside the housing",
    row: (row) => ({
      back_face: { ...(row.back_face as NonNullable<CardRowForBake["back_face"]>), rules_text: "Whenever this creature transforms into ~, ~ deals 2 damage to target opponent." },
    }),
  },
  // --- The List's stamp (TODO 4.76): one inline SVG in both renderers -----
  { from: "m15/w/creature-long@list-collector", why: "The List's planeswalker symbol in the bottom-left border, beside the 2015 collector line" },
  { from: "modern/r/creature-short@list-foil", why: "the 2003 frame's black tab and the symbol on it, above the foil sheen" },
  { from: "retro/g/creature-long@list-hd", why: "the 1997 frame's tab (higher, wider) and the symbol" },
  // --- CARDNAME / ~ (TODO 6.2): substituted before either layout -----------
  { from: "m15/g/creature-short@selfname-nickname", why: "~ and CARDNAME drawn as the nickname, laid out by both renderers" },
  { from: "m15/r/creature-short@foil", why: "foil: the sheen and its art mask" },
  { from: "m15/u/creature-long@etched", why: "etched: the frame-only sheen" },
  // --- the Vehicle frame (TODO 4.5c): its own plate, white digits -----------
  { from: "m15vehicle/c/artifact-short@wide", why: "Vehicle: the brown plate under white digits at their widest (12/12), the bronze frame" },
  { from: "m15vehicle/wu/artifact-long@pair-crown", why: "Vehicle: the two-colour pair master and the crown over the bronze frame" },
  // --- the Nyx dress (TODO 4.7): the starfield masters, their own crown band --
  { from: "m15nyx/w/creature-short", why: "Nyx: the starfield master under M15's slots and plate" },
  { from: "m15nyx/wu/creature-long@pair-crown", why: "Nyx: the two-colour pair master and the Nyx crown band (the starfield strip inside the crown)" },
  // --- the Nyx Constellation frame's crown (owner 2026-10-13) ---------------
  {
    from: "nyx/g/creature-long@crown",
    as: "@three-pips",
    // A three-pip cost: the long card's five-pip row is the M15 cost row's
    // own 750 px difference ("750-cost-row-width", struck at layout v61), not this frame's.
    why: "Nyx Constellation: the crown band over the starfield master (Card Conjurer's 'Nyx Showcase' since 4.17f), its arms faded into the master's rim, light ink on the translucent bars",
    row: () => ({ cost: "{2}{G}" }),
  },
  // The constellation's text on its prints (TODO 4.11, layout v66): the
  // five-pip row at the CC-framed family's 70 px disc and 78 px pitch, the
  // name 2 px up, the type band (line + inline set symbol) 10 px down.
  { from: "nyx/u/creature-long", why: "v66 Nyx Constellation: the 70 px cost row on print's, the name on its baseline, the type line and set symbol low in their bar" },
  // --- Beleren's ligatures: ffi and ffl, all its GSUB 'liga' holds ----------
  // A browser sets them by default on a line with no letter-spacing (M15's
  // type line; its name is tracked 0.01 em, which switches them off by
  // itself); Satori never forms one, so the preview switches them off
  // (font-variant-ligatures: none on CardPreview's root). Found by the
  // independent check of #542 on "Enchantment Creature — Griffin" (a worst
  // HD tile of 75.5 against 65, then a known difference; "Shuffler" measured
  // 82). These two cases fail again if the preview ever forms either.
  {
    from: "m15/w/creature-short",
    as: "@ffi-ligature",
    why: "a type line with \"ffi\" (Griffin): the preview sets f, f, i as the bake does, never Beleren's ffi ligature",
    row: () => ({ supertype: "Enchantment", subtypes: ["Griffin"] }),
  },
  {
    from: "m15/w/creature-short",
    as: "@ffl-ligature",
    why: "a type line with \"ffl\" (Shuffler), and a name with it twice (Baffling Scuffle): the preview sets f, f, l as the bake does, never Beleren's ffl ligature",
    row: () => ({ title: "Baffling Scuffle", subtypes: ["Shuffler"] }),
  },
  // --- the station frame (TODO 4.27a): stacked translucency, drawn pieces ---
  {
    from: "m15station/u/artifact-short",
    as: "@stripes",
    why: "station: the see-through box and two tier washes over black / white / saturated bars (blue key), badges, the plate",
    art: "stripes",
    row: () => ({}),
  },
  {
    from: "m15station/r/artifact-short@tiers-three",
    as: "@stripes",
    why: "station: three tiers (0.25 / 0.57 / 0.78) over the bars on the red key, the plate on the middle tier",
    art: "stripes",
    row: () => ({}),
  },
  { from: "m15station/u/artifact-short@tiers-one", why: "station: one tier, the plate and the reminder's top band over the coded picture" },
  {
    from: "m15station/g/artifact-long@crown",
    as: "@full-box",
    // A three-pip cost: the long card's five-pip row is the M15 cost row's
    // own 750 px difference ("750-cost-row-width", struck at layout v61), not this frame's.
    why: "station: the crown over the cut master, a fuller box (a two-paragraph plated tier, 10/10 on the plate)",
    row: () => ({ cost: "{2}{G}" }),
  },
  { from: "m15station/r/artifact-short@foil", why: "station: the foil sheen over the box, the bands and the drawn pieces — ink above it" },
  { from: "m15stationland/g/land-short", why: "station: a Planet — the land master, one tier, no plate" },
  // --- its Spacecraft dresses (TODO 4.27a step 2) ----------------------------
  // (The coded picture, not the stripes: on this frame's 1500 px wide picture
  // the stripes are cropped top and bottom, and the art region's shift
  // estimate aliases on their period — dy −3 at HD with the pixels agreeing,
  // mean difference 1.0. The box over the stripes is m15station's case: the
  // same master pixels from row 1320 down.)
  {
    from: "extendedartstation/u/artifact-short",
    why: "extended-art station: the art to the side edges, the see-through box and two tier washes over the coded picture, the black type bar's white ink",
  },
  { from: "extendedartstation/w/artifact-long@crown", why: "extended-art station: the extended-art crown band over the cut master, a fuller box" },
  {
    from: "m15borderlessstation/r/artifact-short@tiers-three",
    as: "@stripes",
    why: "borderless station: the floating bars, the station box swapped in, three tiers over the bars, the plate on the middle tier",
    art: "stripes",
    row: () => ({}),
  },
  { from: "m15borderlessstation/wub/artifact-long@crown", why: "borderless station: the crowned twin (its key `m-legendary`: the bands in gold), white title ink" },
  // --- the Universes Beyond frames (TODO 4.25): the triangle stamp ----------
  { from: "m15ub/wu/creature-long@stamp-pair-crown", why: "Universes Beyond: the triangle stamp's notch and art (a new shape in both renderers), the pair master and the split crown band" },
  { from: "m15ub/g/creature-short@wide", why: "Universes Beyond: the pack's own plate under 12/12" },
  // …and their extended-art dress (TODO 4.25): the UB extended pack's masters
  // under the extended frame's slots, its floating crown band and its own
  // triangle notch.
  { from: "extendedartub/wu/creature-long@stamp-pair-crown", why: "Universes Beyond extended art: the gold-split pair master, the split floating UB crown band and the pack's own triangle notch, white type ink on the black bar" },
  // …and extended art's Nyx and snow dresses (TODO 4.72): extendedart's
  // masters recoloured in the dress's regions, the Nyx crown band with its
  // starfield strip.
  { from: "extendedartnyx/wu/creature-long@pair-crown", why: "extended art's Nyx dress: the gold-starfield pair master under the split floating crown with the starfield strip, white type ink on the black bar" },
  { from: "extendedartsnow/u/creature-short@wide", why: "extended art's snow dress: the frosted title bar and box around the black type bar, m15snow's plate under 12/12" },
  { from: "extendedartubland/c/land-long@crown", why: "Universes Beyond extended art: the grey land master (toned), no cost, the land grey floating crown" },
  // --- art away from its default position (a coded picture) ----------------
  {
    from: "m15/r/creature-short",
    as: "@art-zero",
    why: "focal exactly 0 with zoom (#506): the art's left edge on the window's",
    row: () => ({ art_position: { focalX: 0, focalY: 0.3, scale: 1.3 } }),
  },
  {
    from: "m15/r/creature-short",
    as: "@art-zoom",
    why: "an off-centre focal point at zoom 1.6",
    row: () => ({ art_position: { focalX: 0.8, focalY: 0.2, scale: 1.6 } }),
  },
  {
    from: "m15/r/creature-short",
    as: "@art-zoom-3",
    why: "zoom 3 about the centre: the zoomed art's offset (3.37) where it is largest in the matrix",
    row: () => ({ art_position: { focalX: 0.5, focalY: 0.5, scale: 3 } }),
  },
  // --- an EXIF-turned photo as art (TODO 3.14) ------------------------------
  {
    from: "m15/r/creature-short",
    as: "@exif6-stored",
    why: "an orientation-6 JPEG as stored before 3.14: Chrome obeys the tag, the bake follows",
    art: "tagged-jpeg",
    row: () => ({ art_position: { focalX: 0.3, focalY: 0.4, scale: 1.2 } }),
  },
  {
    from: "m15/r/creature-short",
    as: "@exif6-upload",
    why: "the same photo through prepareUploadBytes: both renderers read the uprighted bytes",
    art: "uploaded-jpeg",
    row: () => ({ art_position: { focalX: 0.3, focalY: 0.4, scale: 1.2 } }),
  },
  // --- the other bodies ----------------------------------------------------
  { from: "m15pw/g/planeswalker-long", why: "walker: loyalty rows, badges, the shield" },
  { from: "saga/g/saga-long", why: "saga: the rail, chapter badges, the reminder block" },
  // TODO 4.6f (owner 2026-11-25): the saga's legendary crown (the m15crown
  // band with its arms faded onto the masters' pinline — DSK #75) and its
  // gold-split pair master (the ribbon in its two colours with the
  // pinstripe on the seam, the paper and the pinline split — KHM #201).
  { from: "saga/u/saga-long@crown", why: "saga crown (4.6f): the faded crown band over a mono master, the title above the band's bar" },
  { from: "saga/wu/saga-long@pair-crown", why: "saga pair (4.6f): the gold-split pair master (the ribbon split, the paper split), the split crown band" },
  { from: "saga/wu/saga-short@pair", why: "saga pair (4.6f): the gold-split master under three one-line chapters, the badges on the split ribbon" },
  // The saga creature (TODO 4.5d): the reminder as a band, the rail and the
  // type bar raised, and its second box — one line centred on print's row,
  // a longer text beside the plate (a float) — with the triangle stamp.
  { from: "sagacreature/w/saga-short", why: "saga creature: the band, a four-badge stack, ONE centred line in the second box, the P/T" },
  { from: "sagacreature/g/saga-long", why: "saga creature: two abilities and a flavour in the second box, the plate a float beside them" },
  { from: "sagacreature/u/saga-short@stamp", why: "saga creature: the Universes Beyond triangle stamp over its M15 bar" },
  { from: "split/r/split-long", why: "split: two turned halves (landscape master)" },
  // The Room (TODO 4.27): one picture under the window and the translucent
  // bar and band, the doors' names and costs, ONE white type line, the
  // frame's own words in the band (the reminder, centred), each door's box.
  { from: "room/u/room-short", why: "room: one picture across the doors, ONE type line, the band's centred reminder, each door's text" },
  { from: "room/b/room-long", why: "room: long names before the doors' pips, two full doors" },
  { from: "room/r/room-short@part-u", why: "part colour: the right door blue past the gutter's seam, the bar's and the band's rims ramped red → blue across the gutter (v83)" },
  // Room PR 2 (TODO 4.27): the holofoil stamp on the left border (the black
  // border risen into the left body's field strip, the oval UPRIGHT) and
  // the collector line TURNED down the left border, the © slot's mark on
  // line 1's column.
  { from: "room/u/room-short@stamp", why: "room: the stamp's notch on the left border, the oval turned upright over it" },
  { from: "room/g/room-long@collector", why: "room: the collector line and the © slot's mark turned down the left border" },
  // Room PR 2b: its borderless dress — the art to the edges right of the
  // left border, the names and doors' text in white on the dark pills and
  // boxes, the seam past the gutter on the dress's own masters.
  { from: "m15borderlessroom/u/room-short", why: "borderless room: art edge to edge right of the left border, white names and doors' text on the dark pills and boxes" },
  { from: "m15borderlessroom/r/room-short@part-u", why: "borderless room: the right door blue past the gutter's seam, the rims ramped red → blue" },
  // The leveler frame (TODO 4.5e): three FIXED bands' text on their own
  // rects, each arrow's "LEVEL" and range, the levels' P/Ts on the master's
  // plates (the base P/T in the profile's own slot).
  { from: "m15leveler/u/leveler-short", why: "leveler: three bands' text, the LEVEL labels and three P/Ts on the master's plates" },
  { from: "m15leveler/r/leveler-long", why: "leveler: full bands — the two LEVEL bands at one shared size, a long name before the pips" },
  { from: "m15leveler/u/leveler-short@stamp", why: "leveler: the oval stamp's notch over the last band, its text clear of the arch" },
  // The Class and Case frames (TODO 4.5e): the tall art column, the pinned
  // reminder and its bar, the level headers (rule, chevron, shade), each
  // header's cost and "Level N", the levels at one size; a Case's three
  // sections between two bars.
  { from: "class/w/enchantment-short", why: "class: the pinned reminder and its bar, two level headers with their costs and Level N, three levels at one size" },
  { from: "class/g/enchantment-long", why: "class: four full levels — three headers, the levels' size stepped down with the same air round each" },
  { from: "case/u/enchantment-short", why: "case: the Case's text, To solve and Solved between two bars, the block on print's centre row" },
  { from: "case/b/enchantment-long", why: "case: three long sections filling the column, the bars between them" },
  {
    from: "class/r/enchantment-short",
    as: "@no-reminder",
    why: "class: the reminder taken off — no band, no bar; level 1 from the column's top",
    row: (row) => ({ rules_text: (row.rules_text ?? "").split("\n").slice(1).join("\n") }),
  },
  // The DUNGEON (TODO 4.86): the map laid out from the rules text — the
  // walls, doorways and ▽ arrows ONE inline SVG (the same data URL in both
  // renderers), each room's name a value in the display face (one run, no-
  // break spaces), each effect a centred rules box at the card's ONE size;
  // the stone floor in the art slot, or the maker's picture under washes.
  { from: "dungeon/c/dungeon-short", why: "dungeon: a 1-2-3-1 map on the stone, its floor, nine doors centred on the overlaps, every room at one size" },
  { from: "dungeon/c/dungeon-short@wide", why: "dungeon: a level at the cap — four rooms of 4 cells, the text stepped down" },
  { from: "dungeon/b/dungeon-long", why: "dungeon: a room stretched down a level (no wall across it), the amethyst stone" },
  { from: "dungeon/g/dungeon-long@own-art", why: "dungeon: the maker's picture behind the map, the rooms' washes, the artist in the border" },
  { from: "dungeon/b/dungeon-short@entry", why: "dungeon (PR 4): the entry line's band on the stone between the name and the map, the map moved down by it" },
  { from: "dungeon/u/dungeon-short@one-line", why: "dungeon (PR 4): Mad Mage's shape — four short rooms' name and effect on ONE line, on one baseline" },
  // The mutate frame (TODO 4.7's mutate): the Mutate line in the see-through
  // band, the rest in the box under it, both at ONE size; the art ONE
  // picture under the window and the see-through bars.
  { from: "m15mutate/g/creature-short", why: "mutate: the Mutate line in the band, the box's lines, one size, the art under the bars" },
  { from: "m15mutate/wub/creature-long", why: "mutate: a full band and box at one shared size, a long legendary name before the pips" },
  { from: "m15mutate/u/creature-short@stamp", why: "mutate: the oval stamp's notch under the box, the box's lines clear of the arch" },
  // TODO 4.5e PR 2: the two-colour Class (the gold master, the pinline split
  // 40→60 %W, the column's paper 55→89 %W) and the holofoil stamp's notch
  // on both frames (the black border risen into the foot, the oval 6 px
  // above M15's).
  { from: "class/wu/enchantment-short@pair", why: "class pair: the gold master, the outline split left / right, the column's paper from the first colour to the second" },
  { from: "class/wu/enchantment-short@stamp-pair-split", why: "class: the stamp's one black notch piece over the pair master's foot, the oval in it" },
  { from: "case/u/enchantment-short@stamp", why: "case: the stamp's notch over the Case's foot, the oval 6 px above M15's" },
  // TODO 4.5e PR 3: the textured looks (the plain body with the frame field
  // the printed starfield) and the see-through colourless Case (ONE picture
  // under the whole frame).
  { from: "classnyx/u/enchantment-short@stamp", why: "textured Class: the starfield frame field and its ring shadow, the stamp's notch over the starfield foot" },
  { from: "casenyx/u/enchantment-short", why: "textured Case: the starfield frame field round the Case's sections" },
  { from: "case/c/enchantment-short", why: "see-through Case: the picture under the whole frame (artSlot = the rect), the translucent column, bars and frame field" },
  // The Prototype frame (TODO 4.7): the band's text on its fixed rect, the
  // prototype's cost as the cost row's discs in its box (a bucket piece),
  // its P/T white on the band's plate; the plain rules box under the band.
  { from: "prototype/w/prototype-short", why: "prototype: the band's text, a two-symbol cost in the short box, the white P/T on the band's plate, the box under the band" },
  { from: "prototype/r/prototype-long", why: "prototype: the run-on box (four symbols), the band's first line short of it, a long name, a full box with flavour" },
  { from: "prototype/wub/prototype-long@crown", why: "prototype: the gold band, M15 artifact's crown over the master" },
  { from: "prototype/u/prototype-short@stamp", why: "prototype: the oval stamp's notch under the box, its text clear of the arch" },
  // (#863 round 2: the longest box — five symbols, the long box run on
  // twice — and `c`, the master with no band: the band's words on the plain
  // box, the prototype's P/T in the text's dark ink.)
  {
    from: "prototype/r/prototype-long",
    as: "@five-symbols",
    why: "prototype: five symbols in the longest box (the long box run on twice), the band's lines on its rows short of it",
    row: (row) => ({ rules_text: (row.rules_text ?? "").replace(/^Prototype \{1\}\{R\}\{R\}\{R\}/, "Prototype {1}{R}{R}{R}{R}") }),
  },
  { from: "prototype/c/prototype-short", why: "prototype: `c`, the artifact frame with no band — the band's words on the plain box, the P/T in the text's dark ink, no cost box" },
  { from: "aftermath/b/aftermath-long", why: "aftermath: the turned second half and its art" },
  { from: "adventure/g/adventure-long", why: "adventure: the inline page" },
  // The Prepare frame (TODO 4.27): the adventure's page anatomy on its own
  // rects — the spell's page on the RIGHT, white ink on its bars, the
  // creature's rules in the left box.
  { from: "prepare/r/prepare-short", why: "prepare: the spell's page on the right (name, cost and type on its bars, rules in its box), the creature's box on the left" },
  { from: "prepare/b/prepare-long", why: "prepare: a long name before the page's pips, two full boxes" },
  { from: "prepare/wub/prepare-long@crown", why: "prepare: M15's crown over the Prepare master, gold" },
  // Each part in its own colour (TODO 4.26): the page overlay in the
  // spell's colour over the creature's master, the two-colour Prepare's pair
  // master under a hybrid page, and the seam on split (vertical) and
  // aftermath (horizontal).
  { from: "prepare/r/prepare-short@part-u", why: "part colour: the spell's blue page over a red Prepare master (the page overlay)" },
  { from: "prepare/w/prepare-short@part-gw-h", why: "part colour: a hybrid spell's grey page, its box ramped green → white" },
  { from: "prepare/wu/prepare-long@pair-part-hybrid", why: "part colour: the two-colour Prepare (its pair master, the crown) under a hybrid page" },
  // The Prepare frame's stamp, collector line and extended-art dress (TODO
  // 4.27b): the lifted-foot notch over the creature's box and the strip, the
  // hybrid dress's own piece, the collector line beside the plate, and the
  // extended-art dress (the extended-art top over the Prepare master's lower
  // half) with its page in another colour.
  { from: "prepare/g/prepare-long@stamp-collector-hd", why: "prepare: the lifted-foot arch across the box and the strip, the oval, the collector line with the mark on line 2 beside the plate" },
  { from: "prepare/wu/prepare-short@stamp-pair-hybrid", why: "prepare: the hybrid pair master's own notch piece (its strip under the arch's edge)" },
  // (At the default size, as extended art's own cases: at HD the art
  // region's shift estimate reads the full-width coded picture 3 px off with
  // the pixels agreeing, as on the Spacecraft's extended-art dress.)
  { from: "extendedartprepare/u/prepare-short@stamp", why: "extended-art prepare: the art to the side edges, the black type bar's white ink, the Prepare page and the same notch" },
  { from: "extendedartprepare/u/prepare-short@collector-2015", why: "extended-art prepare: the 2015 collector line under the Prepare page, the mark beside the plate" },
  { from: "extendedartprepare/r/prepare-short@part-u", why: "extended-art prepare: the spell's blue page overlay over the red dress" },
  // The Omen frame (TODO 4.27): the Prepare page mirrored — the Omen spell's
  // page on the LEFT (white ink on its bars, its rules in its box, the page
  // outlined down to the box's foot), the creature's rules in the right box;
  // the page in the spell's colour; the notch lifting both feet.
  { from: "omen/g/omen-short", why: "omen: the Omen page on the left (name, cost and type on its bars, rules in its box), the creature's box on the right" },
  { from: "omen/u/omen-long", why: "omen: a long name before the page's pips, two full boxes at the 64 px ceiling" },
  { from: "omen/g/omen-short@part-b", why: "part colour: the Omen spell's black page over a green Omen master (the page overlay, the outline all round)" },
  { from: "omen/g/omen-long@stamp-collector-hd", why: "omen: the arch lifting the page's foot and the creature box's, the oval, the collector line beside the plate" },
  { from: "omen/g/omen-short@part-b-stamp", why: "omen: a stamped card whose spell's black page sits on a green master — the notch keyed by both colours, the page's foot lifted in the page's colour" },
  { from: "split/r/split-long@part-u-hd", why: "part colour: split's right half in its own colour, a vertical seam (the long card: the short split's turned footer sits 3 px off at 750 on main already)" },
  { from: "aftermath/r/aftermath-short@part-b", why: "part colour: aftermath's lower part in its own colour, a horizontal seam" },
  // The split frame's fuse dress (TODO 4.7's fuse): the halves' shorter boxes
  // without their Fuse lines, the bar's one centred line (the keyword roman,
  // the reminder italic) and the bar's fade pieces across the seam — CMR
  // #456 Wear // Tear's red | white at HD; a card whose halves hold no Fuse
  // line (the bar empty).
  { from: "fuse/r/split-long@part-w-hd", why: "fuse: the bar's one centred line from the halves' Fuse lines, the shorter boxes, the bar fading red | white across the seam (CMR #456)" },
  { from: "fuse/wu/split-short@part-r", why: "fuse: a gold card's first half from firstPartColor, blue | red, the fade pieces keyed by both masters (GK1 #45)" },
  { from: "fuse/r/split-short@nofuse", why: "fuse: no Fuse line in either half — an empty bar, the boxes as typed" },
  // The Modern Horizons 2 sketch on the aftermath and saga layouts (TODO 4.67
  // follow-ups): the re-cut masters under the aftermath's slots (its top
  // half's name, type line and rules moved onto the sketch's bars and box)
  // and the saga's — Road // Ruin's green over red, Urza's Saga's
  // colourless land frame.
  { from: "mh2sketchaftermath/g/aftermath-short@part-r", why: "sketch aftermath: the top half's name, type and rules on the sketch's bars and box, the turned red half past the seam (MH2 #376)" },
  { from: "mh2sketchaftermath/b/aftermath-long", why: "sketch aftermath: a long name and a dense turned half on the re-cut masters" },
  { from: "mh2sketchsaga/c/saga-long", why: "sketch saga: the chapters, the reminder and the badges on the re-cut land frame (MH2 #380)" },
  { from: "mh2sketchpw/wub/planeswalker-long", why: "sketch walker: the tall box's rows and the inverted shield's dark digits (MH2 #363 / #367, the gold m)" },
  // TODO 4.5b b3: the ghostfire walker — its own shield and badges, their
  // digits on print's row (loyaltyRows.badgeNumeralDyPx, both renderers),
  // the tall box's rows over the see-through ghostfire box.
  { from: "tarkirghostfirepwtall/c/planeswalker-short@badges", why: "ghostfire walker: print's shape (a static over three rows, the tall box), its teal-rimmed badges with the naught, the digits on print's row, its own shield (TDM #399 Ugin)" },
  { from: "tarkirghostfirepw/b/planeswalker-long", why: "ghostfire walker: the regular box's rows and the long name over the ghostfire's bars" },
  // …and the adventure's storybook page in its spell's colour (owner
  // decision 2026-10-22: the pre-cut `adventure/page/<key>` through the
  // same partPage slot — WOE #221's red page beside a black frame).
  { from: "adventure/b/adventure-short@part-r", why: "part colour: the adventure spell's red page over a black master (the page overlay, bookLeft's soft edge)" },
  // TODO 4.6f (owner 2026-11-22): the adventure's legendary crown (the
  // m15crown band with its arms faded onto the masters' pinline) and its
  // two-colour pair masters — each storybook page split about its own
  // centre (MKM #212), the hybrid's grey bars, grey spell page and plate
  // (ELD #212).
  { from: "adventure/r/adventure-long@crown", why: "adventure crown (4.6f): the faded crown band over a mono master, the title above the band's bar" },
  { from: "adventure/wu/adventure-long@pair-crown", why: "adventure pair (4.6f): the gold-split pair master (each page split), the split crown band, the gold plate" },
  { from: "adventure/wu/adventure-short@pair-hybrid", why: "adventure hybrid (4.6f): the two frames split, grey bars and a grey spell page under the white page ink, the grey plate" },
  // …and owner decision M2 (N3): the card's colour the WHOLE card's (gold),
  // its first half's on frame_style.firstPartColor — the left half red from
  // it, the right blue (the long split: the short one's turned footer is
  // 3 px off at 750 on main already, TODO 3.37 (c)).
  {
    from: "split/r/split-long@part-u-hd",
    as: "@first-part",
    why: "part colour (M2): a gold card's first half from firstPartColor, red | blue",
    row: (row) => ({ color_identity: ["multicolor"], frame_style: { ...(row.frame_style as Record<string, unknown>), firstPartColor: ["red"] } as never }),
  },
  { from: "flip/u/flip-long", why: "flip: the upside-down second face" },
  { from: "battle/g/battle-long", why: "battle: landscape, the painted defense shield, the turned credit" },
  { from: "m15dfcfront/g/transform-long", why: "transform front: icon rider, reverse P/T float" },
  { from: "m15dfcback/g/transform-long", why: "transform back: its own body, through the flip" },
  { from: "battle/w/battle-short@back", why: "battle with a back of its own (5.5): the back's P/T in the master's tab, a rules float" },
  { from: "m15dfcback/b/battle-long@crown-battle", why: "a battle's back (5.5): the portrait ▼ back behind a landscape front, its legendary crown" },
  { from: "sagadfcfront/g/saga-long@fan", why: "double-faced saga front (5.5 (b)): the fan rider, the rail ending at the tab, the back's P/T left-aligned in it" },
  { from: "sagadfcfront/r/saga-short@fan-wide-pt", why: "double-faced saga front (5.5 (b)): a two-digit reverse P/T left-aligned at the tab" },
  { from: "sagadfcback/u/transform-short", why: "double-faced saga back (5.5 (b) PR 2): the saga rail from plain text under the ▼ back's white name and type line, the colour dot on the saga's type row" },
  { from: "sagadfcback/wub/transform-long", why: "double-faced saga back (5.5 (b) PR 2): four chapters, a long name before the well, the dot in three wedges" },
  { from: "sagacreaturedfcback/w/transform-short", why: "saga creature back (4.5d part B): the band and the rail from plain text under the ▼ back's white name, the dot on the raised type bar, ONE centred line in the second box, the P/T on the toned dark plate" },
  { from: "sagacreaturedfcback/r/transform-short@crown", why: "saga creature back (4.5d part B): the Nyx crown cut round the ▼ well" },
  { from: "sagacreaturedfcback/g/transform-long", why: "saga creature back (4.5d part B): four chapters (a three-badge stack), two abilities and a flavour in the second box beside the plate (an 8/8: no kerned pair)" },
  // The Ixalan parchment land back (TODO 5.8): the name centred in small
  // caps, the set symbol CENTRED in its box (symbolAlign) with a black
  // keyline over the art's torn edge, the type line centred on the banner.
  { from: "ixalanlandback/u/transform-short", why: "Ixalan parchment land back (5.8): the centred small-caps name, the set symbol centred under it with a black keyline, the centred banner type line, through the flip" },
  { from: "ixalanlandback/wub/transform-long", why: "Ixalan parchment land back (5.8): the gold rims of an any-colour land, a long legendary name, dense rules and a flavour line" },
  // The transform planeswalker bodies (TODO 5.13b): the walker rider 27.6 px
  // above the M15 one, the left icon face's name band, the rows from plain
  // text on every face, a back's indicator, white or dark band ink by its
  // bars — and the spark family's glyphs re-cut onto print (owner Q7).
  { from: "m15pwdfcfront/g/transform-long", why: "transform walker front (5.13b): the walker rider, the inset name, four rows and the shield, the box's wash into the rim notch" },
  { from: "m15pwdfcbackspark/w/transform-short", why: "spark walker back (5.13b): the light bars' dark ink, the planeswalker glyph at print's size, the indicator, the rows from the back's text, through the flip" },
  { from: "m15pwdfcbackleft/g/transform-long", why: "2016–22 walker back (5.13b): white ink on the dark bars, the moon in the left well, a long name from the inset" },
  { from: "m15pwdfcback/wu/transform-short", why: "▼ walker back (5.13b): the name band to the well, the two-colour indicator, white ink on the dark gold bars" },
  { from: "m15dfcfront/r/transform-short@spark", why: "the spark re-cut onto print (5.13b, owner Q7): its disc toned per colour on ORI's creature front" },
  { from: "m15mdfcfront/w/mdfc-long@strip-u", why: "modal front: the flipside strip in the other face's colour" },
  { from: "m15mdfcback/g/mdfc-long", why: "modal back: the strip on a back, through the flip" },
  // The colourless modal card (TODO 5.11a, STX #6 Wandering Archaic): the
  // see-through `c` — the art drawn under the frame on both faces, the
  // housing's ▲ / ▲▼ over the bar's fill — and the `c` strip piece on a
  // coloured face.
  { from: "m15mdfcfront/c/mdfc-short", why: "colourless modal front (5.11a): the see-through c, the art under the frame, the housing over the bar's fill" },
  { from: "m15mdfcback/c/mdfc-short", why: "colourless modal back (5.11a): the darker see-through bars and box, through the flip" },
  { from: "m15mdfcfront/w/mdfc-short@strip-c", why: "a coloured modal front beside a colourless back (5.11a): the see-through c's warm grey tab as the strip" },
  // The borderless double-faced bodies (TODO 5.7): the grafted masters'
  // crowned twin under the borderless rider (6 px right, × 0.95) and the
  // borderless reverse P/T; the ▼ back's indicator and white ink; the modal
  // pair's split pinline with the floating crown and the strip's texts.
  { from: "m15borderlessdfcfront/r/transform-long@crown", why: "borderless transform front: the crowned twin, the moved rider, the borderless reverse P/T" },
  { from: "m15borderlessdfcback/u/transform-long", why: "borderless transform back: the ▼ well in the master, the indicator, white ink on the dark bars" },
  { from: "m15borderlessmdfcfront/wu/mdfc-long@pair-crown", why: "borderless modal front: the split pinline's crowned twin, the housing, the strip's white texts" },
  { from: "m15borderlessmdfcback/g/mdfc-long", why: "borderless modal back: its own cost, the light strip's dark texts, through the flip" },
  // The modal walker bodies (TODO 5.13c): the ability rows end at the strip's
  // top (loyaltyRowsRect, owner Q6) and the last stripe's FOOT runs on under
  // the frame beside the strip (loyaltyRowsFootRect) — both renderers.
  { from: "m15pwmdfcfront/r/planeswalker-long", why: "modal walker front (5.13c): the housing on the walker bar, the rows ending at the strip's top, the last stripe's foot under the frame, the strip's white texts" },
  { from: "m15pwmdfcback/r/mdfc-short@strip-w", why: "modal walker back (5.13c): white ink on the dark bars, the rows' foot, the strip rider in the front's colour, through the flip" },
  { from: "m15tokentext/g/token-long", why: "token with a text box" },
  // Double-sided tokens (TODO 5.5 (c)): the back on its own token template
  // and colour, in the front's design — through the flip.
  { from: "m15tokentext/w/token-short@two-sided", why: "double-sided token (5.5 (c)): the back on its own arch token template and colour, through the flip" },
  { from: "m20tokenartifacttext/c/token-short@two-sided", why: "double-sided token (5.5 (c)): a full-art artifact token's back behind a red full-art front, through the flip" },
  // The arch's tall box (TODO 4.55): the pill, the symbol and the type line
  // 238 px up, the taller box's rules centred clear of the plate — and its
  // artifact dress (a Clue's silver frame).
  { from: "m15tokentall/w/token-long", why: "4.55: the arch token's tall text box — the moved pill, the taller box" },
  { from: "m15tokenartifacttall/c/token-short", why: "4.55: the tall box's artifact dress (a Clue's silver frame)" },
  // The arch token's gold small-caps name (TODO 4.53, v59): the runs on one
  // baseline, a word gap, the see-through c's own art slot; and a name all
  // in lower case — every run small, each lifted onto the full-size baseline.
  {
    from: "m15token/c/token-long",
    as: "@small-caps",
    why: "4.53: two words in synthesized small caps, the see-through c's own window slot",
    row: () => ({ title: "Eldrazi Scion" }),
  },
  {
    from: "m15tokenartifact/u/token-long",
    as: "@small-caps-lower",
    why: "4.53: a name typed all in lower case — every run small, lifted onto the full-size baseline",
    row: () => ({ title: "thopter" }),
  },
  // The kerning (owner Round 65): a pair kerned inside a run ("-W", −0.198
  // em), the capital → small pair across runs (W·A, V·A: −0.22 em at the
  // small size, a negative margin in both renderers), a capital the line
  // tables don't list (Æ).
  {
    from: "m15tokentext/w/token-long",
    as: "@small-caps-kerned",
    why: "4.53: kerned runs and the capital→small pair across runs (a negative margin), Æ's own advance",
    row: () => ({ title: "Æther Vampire Long-Winded" }),
  },
  { from: "m20tokentall/g/token-long", why: "M20 token, tall box (squeezed paragraph gaps)" },
  // TODO 4.48's last pieces: the full-art token's floating crown band and
  // its two-colour pair master with the grey colourless plate.
  { from: "m20token/u/token-short@crown", why: "4.48: the full-art token's floating crown round the name pill (a Legendary token)" },
  { from: "m20tokentext/wu/token-short@pair-crown", why: "4.48: a crowned two-colour token — the pair master, the pair's crown, the grey plate" },
  { from: "m20tokenartifact/c/token-short@crown", why: "4.48: the artifact template's colourless crown, CC's silver A (keyMap c → a)" },
  // TODO 4.53b: the 2014–19 arch token's gold crown band round its name pill
  // (every colour key mapped to the one gold band), over the gold small-caps
  // name — TDOM #10 Karox Bladewing's look.
  { from: "m15tokentext/r/token-short@crown", why: "4.53b: the arch token's gold crown round the name pill (keyMap → m), over the gold small-caps name" },
  { from: "m20tokennyx/w/token-short@token-nyx", why: "4.51: the Nyx dress — the starfield in a white name pill, dark name ink (TDSK #4 Glimmer)" },
  { from: "m20tokennyxtext/w/token-short@token-nyx-aura", why: "4.51: the Nyx dress at the regular box, an Aura with no P/T (TSOC #3 Contract)" },
  { from: "m20tokenartifactnyx/c/token-short@token-nyx-artifact", why: "4.51: the artifact Nyx dress — the starry slate pill (TEOC #13 Golem)" },
  { from: "emblem/g/emblem-long", why: "emblem: the toned master, the walker's name, no cost or stats" },
  // 3.24's cases, by name — the Zendikar split type line since 4.40, the
  // first profile to use `type.split`.
  { from: "fullartland/w/land-short", why: "3.24: the full-art Plains — the basic symbol disc, footer on the art" },
  { from: "m15fullartlandzen/w/land-short", why: "3.24 / 4.40: the Zendikar split type line — \"Basic Land\" left, the subtype centred right — and the medallion's symbol" },
  { from: "m15fullartlandsnc/u/land-short", why: "4.40: the split bar and the medallion moved apart onto SNC's prints (the symbol box rides the medallion)" },
  { from: "m15fullartlandthb/g/land-short", why: "4.41: the plain bar — a basic's symbol slot that draws nothing, no watermark on the art" },
  { from: "m15fullartlandub/g/land-short@stamp-auto-common", why: "4.25 / 4.39: the Universes Beyond full-art basic — the 2022 disc, and the matte triangle in its black notch under the type bar (\"auto\" on a common)" },
  { from: "m15fullartlandub/c/land-short@stamp-c", why: "4.25 / 4.39: the Universes Beyond full-art basic's Wastes — the toned land grey, the colourless disc, the stamp on its own key" },
  { from: "m15land/w/land-short", why: "3.24: the m15land Plains — its watermark, unchanged by the disc slot" },
  { from: "m15textless/g/creature-long", why: "3.24: a textless creature — rules kept in the data, hidden in both renderers" },
  // The extended-art frame from Card Conjurer (TODO 4.7, layout v58).
  { from: "extendedart/w/creature-long@crown", why: "v58 extended art: the window to the side edges, white type ink + keyline, the crown at CC's bounds" },
  { from: "extendedart/c/creature-long", why: "v58 extended art: the see-through colourless master, the art under it as one picture" },
  { from: "extendedart/c/artifact-short", why: "v58 extended art: a colourless artifact paints the silver `a` master (artifactMasterKeys)" },
  // Its follow-ups (owner Round 63): the two-colour pair and the textless crown.
  { from: "extendedart/wu/creature-long@pair-crown", why: "extended art: the gold-split pair master and the split floating crown (4.7 follow-up)" },
  { from: "m15textless/u/creature-long@crown", why: "textless promo: the standard crown band over the promo master (4.35 follow-up)" },
  // The Lord of the Rings scroll from Card Conjurer (TODO 4.11, layout v62).
  { from: "lotrscroll/w/creature-long@crown", why: "v62 LOTR scroll: CC's 'Scroll' master, the M15 pack's slots on the scroll, its own crown band, the scroll plate" },
  { from: "lotrscroll/c/artifact-long@stamp-c", why: "v62 LOTR scroll: the pack's own triangle notch per key over the `a` master, the matte or silver triangle art in its cut" },
  // The Lord of the Rings ring from Card Conjurer (TODO 4.11, layout v65).
  { from: "lotr/w/creature-long@crown", why: "v65 LOTR ring: CC's 'Ring' master, the M15 pack's slots under its lower title bar (the cost row centred on it), its scalloped crown band, the ring plate with its digits on the face" },
  // The MUL Tarkir dragon wings from Card Conjurer (TODO 4.11, layout v67).
  { from: "tarkirdragon/wu/creature-long@crown", why: "v67 MUL Tarkir: CC's 'Tarkir' masters split at the seam, the M15 pack's slots on the pack's own bars (name and cost row 7 px up, the type band 4.5 px up and 5 px left), the pair's ramped crown band over the halves, the gold plate with its digits on the face" },
  // The Tarkir: Dragonstorm showcases on their MSE masters (TODO 4.11 / 4.35, layout v68).
  { from: "tarkirdraconic/u/creature-short@stamp", why: "v68 Tarkir draconic: the black border painted under the MSE master, M15's slots at the family's sizes, the CC M15 cost row, the serpent plate, MSE's own oval notch with our oval" },
  { from: "tarkirghostfire/g/creature-long@collector", why: "v68 Tarkir ghostfire: the painted black ring and footer, its own bars at the family's sizes (the name and type line measured), the 70 px disc, the art inside the ring, the collector line on the footer" },
  // The Avatar elemental and Bloomburrow woodland showcases on their MSE masters (TODO 4.11 / 4.35, layout v69).
  { from: "avatar/g/creature-long@collector", why: "v69 Avatar elemental: MSE's title bar and the black footer built into the master, M15's slots at the family's sizes in white, the CC M15 cost row, art from the top edge, MSE's plate, the collector line on the footer" },
  { from: "bloomburrow/g/creature-long@crown", why: "v69 Bloomburrow woodland: the footer in the colour's own tone, M15's slots in white, the art across the card, MSE's crown band (opt-in)" },
  { from: "bloomburrow/u/creature-short@stamp", why: "v69 Bloomburrow woodland: MSE's own stamp notch with its rim per colour and our oval in its well, MSE's plate" },
  // The Bloomburrow anime on one MSE master in print's look (TODO 4.11 / 4.35, layout v70).
  { from: "bloomanime/g/creature-long@crown", why: "v70 Bloomburrow anime: the strokes in print's flat tone, the slate name and text boxes at print's opacity over full-bleed art, its own layout on M15's slots in white, the CC M15 disc on print's row, MSE's flourish (opt-in)" },
  { from: "bloomanime/u/creature-short@stamp", why: "v70 Bloomburrow anime: the footer in print's tone, MSE's P/T outline as the plate, MSE's stamp notch on the footer's well with our oval" },
  // The New Capenna Art Deco showcase from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "sncartdeco/wub/creature-long@stamp-crown", why: "New Capenna Art Deco: CC's 'Golden Age' gold toned onto print, the art under the translucent bars and box (underFrameArt) beside the window's own layer, the crowned twin (the arch), our lifted-rim notch with our oval, white ink, the CC M15 row 8 px lower" },
  { from: "sncartdeco/u/creature-short@collector-2015", why: "New Capenna Art Deco: one gold master under a mono colour key, the pack's plate with white digits, the name 1 px up and the type line 4.5 px under the CC baseline, M15's collector line" },
  // The Enchanting Tales showcase from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "enchantingtales/u/enchantment-long@stamp", why: "Enchanting Tales: the art under the whole frame and its translucent box, white rules in CC's rect 3 px up with the moved lower block, the name riding the pack's bar, the CC M15 row 3 px right, the pack's oval notch per colour with our oval and no black ring" },
  { from: "enchantingtales/g/creature-long@collector", why: "Enchanting Tales: the matrix's creature row (its primary kind; the renderers draw any card — the kind gate keeps the frame to Enchantment Creatures) on the pack's plate (3 px up), the 2023 collector line on the run's rows (1990 / 2029) in the colour's footer" },
  // The Zendikar Rising hedron showcase from Card Conjurer (TODO 4.11, layout v63).
  { from: "fullart/w/creature-short", why: "v63 ZNR hedron: black name and type ink on the white key's ivory bars, the art under the whole frame, the light plate's dark digits" },
  { from: "fullart/wu/creature-long@crown", why: "v63 ZNR hedron: white ink with its shadow on the gold bars, the pair's split crown band over the gold master (pairCrownOnGold)" },
  { from: "fullart/u/creature-short@stamp", why: "v63 ZNR hedron: the notch split off CC's master drawn back over the plain one, our oval in its cut, white digits on the blue plate" },
  // The Expeditions from Card Conjurer (TODO 4.11 wave 1, layout v64).
  { from: "expeditionland/g/land-long@collector", why: "v64 Expedition (ZNE): the art under the light rules panel, dark ink, the re-cut bars (the type band on 1805), the set symbol's own box, the collector line on ZNE's rows" },
  { from: "expeditionlandbfz/u/land-short@collector-2015", why: "2015 Expedition (EXP): the panel under the arched window, the 2015 collector line 6.5 px above M15's rows" },
  // The D&D Sourcebook showcase from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "dndsourcebook/u/creature-short@collector-2015", why: "D&D Sourcebook: CC's one parchment master under every key, M15's slots on the page's own lines (the name 1.5 px up, the cost row 3 px up and 10 px right, the type band 7 px down), the rules box ending above the page's rounded foot, the parchment plate, the 2015 collector line 4 px below M15's rows" },
  { from: "dndsourcebook/wub/creature-long@stamp-m", why: "D&D Sourcebook: the pack's one oval notch over the page's foot with our oval in its cut, a three-colour legend on the one page" },
  // The MKM dossier showcase from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "dossier/u/creature-short@collector-2015", why: "MKM dossier: CC's folder masters downscaled once, M15's slots on the folder's bands (the name 2 px up, the cost row 38 px in from the clip and 19 px down, the set symbol 17 px left, the type line 4 px down), the paper tag, the collector line 4–5 px above M15's rows" },
  { from: "dossier/wu/creature-long@pair-crown", why: "MKM dossier: a two-colour legend — the pair master lerped across print's ramp under the crown band's lerped pair" },
  // The Strixhaven Mystical Archive from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "mysticalarchive/r/instant-long@stamp", why: "Mystical Archive: CC's 2010 px masters downscaled once and toned onto print, the art under the frame edge to edge, M15's slots on the run's own lines (the name 5 px up, the cost row 6 px up and 4 px right, the type line 1 px down, the rules block 3 px up), our own black arch with the oval in its cut" },
  { from: "mysticalarchive/wu/instant-long@pair", why: "Mystical Archive: the pair master on an instant — the gold frame with the two colours' lines split right of centre — the type pen 5 px left, the set symbol on M15's box" },
  // The Dominaria United Stained Glass showcase from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "stainedglass/u/creature-short@collector-2015", why: "Stained Glass: CC's leaded-glass master (the arch split off: the box's foot straight), M15's slots on the pack's bars (the name 4.5 px up, the cost row 1 px up and 9.5 px right, the type line 1 px down), the box 8.5 px shorter at each end, white ink, the pack's plate, the 2015 collector line 4 px below M15's rows" },
  { from: "stainedglass/wu/creature-long@pair-crown", why: "Stained Glass: the pair master (gold frame, the box split across 46→57 %W) under the pair's crown (the gold dome split across 47→53 %W)" },
  { from: "stainedglass/wub/creature-long@stamp-m", why: "Stained Glass: the arch split off the gold master, laid back over its straight foot, our oval in its cut" },
  // The Doctor Who TARDIS showcase from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "tardis/u/creature-short@collector-2015", why: "Doctor Who TARDIS: CC's police-box masters with the brace drawn in, white ink on M15's slots on the pack's bars (the name 3 px up, the cost row 4 px down, the type line 2 px down, the set symbol centred in the ring), the pack's P/T box, the collector line 6 / 5 px above M15's rows" },
  { from: "tardis/wub/creature-long@stamp-m", why: "Doctor Who TARDIS: the pack's trapezoid notch with our triangle in the Universes Beyond hole, a three-colour legend on the gold master" },
  // The Ravnica City showcase from Card Conjurer (TODO 4.61, an addition).
  { from: "ravnicacity/u/creature-short@collector-2015", why: "Ravnica City: CC's city masters under the gold parchment, M15's slots (the name 2 px up, the type line 2 px down), the gold plate with the colour's gems (the digits 3.5 px right), the collector line 3 px above M15's rows" },
  { from: "ravnicacity/wu/creature-long@pair-crown", why: "Ravnica City: a two-colour legend — the pair master lerped across print's ramp under the roofline band split down the dome's rib" },
  // The Innistrad: Double Feature frame from Card Conjurer (TODO 5.9, one-faced; an addition).
  { from: "doublefeature/u/creature-short@collector-2015", why: "Double Feature: CC's black-and-white masters toned onto print, white ink on the CC M15 slots (the name 2 px up, the type line 5 px down), the pack's plate, the collector line's second row 4 px up" },
  { from: "doublefeature/w/creature-long@crown", why: "Double Feature: the crown band — the card's whole top in the field's tone over the white master" },
  { from: "doublefeature/wub/creature-long@stamp-m", why: "Double Feature: the pack's arch notch with our oval at M15's place, a three-colour card on the gold master" },
  { from: "doublefeature/w/artifact-short@artifact", why: "Double Feature: a WHITE artifact paints the artifact master (artifactMasterKeys: every colour key)" },
  { from: "doublefeatureland/c/land-short@stamp-c", why: "Double Feature land: the grey stone master, the land type line 5 px down, the oval notch" },
  // The OTJ Breaking News showcase from Card Conjurer (TODO 4.11 wave 2, an addition).
  { from: "breakingnews/u/creature-short@collector-2015", why: "OTJ Breaking News: CC's page masters downscaled once, the name CENTRED in capitals on its own band under the masthead, the cost in a box of its own in the masthead (off the name's rows: the name keeps its band), the type line in capitals, the set symbol in its box, the page's rules box, the P/T box, the collector line in the charcoal strip" },
  { from: "breakingnews/wu/creature-long@pair-crown", why: "OTJ Breaking News: a two-colour legend — the pair master lerped across print's split under the crown band's lerped pair (the notched rule at the page's top); its five-pip cost slides right to the masthead's end, the chevron's paper piece over the chevron (lib/cards/masthead.ts)" },
  { from: "breakingnews/wub/sorcery-short@masthead-shift-foil", why: "OTJ Breaking News: the seven-pip masthead under the foil — both pieces inside the finish mask, the paper clipped to its window, so the sheen follows the slid wordmark in both renderers" },
  { from: "breakingnews/wub/sorcery-short@masthead-shift-etched", why: "OTJ Breaking News: the seven-pip masthead etched — the same pieces and window in the etched mask" },
  { from: "breakingnews/wub/sorcery-short@masthead-shift", why: "OTJ Breaking News: a seven-pip cost — the row slid right, the wordmark piece slid 156 px left over the cut icon box and the paper piece in a window that follows it (OTP #40; both renderers clip the same images at the same even px)" },
  { from: "m15borderless/b/creature-long", why: "borderless: art to the edge, white ink, the keylined set symbol" },
  // --- the borderless stamp and collector line (TODO 4.9d) -----------------
  { from: "m15borderless/r/creature-long@stamp-collector-hd", why: "borderless: the lifted-pinline arch, the oval over the black, the collector line with the mark on line 2 beside the plate" },
  { from: "m15borderless/b/instant-short@stamp-collector-2015", why: "borderless: the 2015 style's letter column and, with no plate, the mark on line 1 beside the arch" },
  { from: "m15borderlessland/wu/land-short@stamp-pair-split", why: "borderless land: the pair's own piece (the box and pinline split across the ramp) under the stamp" },
  { from: "m15borderlessstation/u/artifact-short@stamp", why: "borderless station: the arch over the station box, the tier washes over it as on m15station" },
  // --- the borderless light box (TODO 4.37) --------------------------------
  { from: "m15borderlesslight/r/creature-long@stamp-hd", why: "borderless light box: DARK ink on a borderless frame (name, type line, rules, flavour bar), no set-symbol keyline, M15's silver plate at M15's box, the light bevel's own arch" },
  { from: "m15borderlesslight/w/instant-short@stamp-collector-2015", why: "borderless light box: the collector line and mark in the black bottom bar beside the arch, with no plate" },
  // --- the borderless textless frame (TODO 4.37) ----------------------------
  { from: "m15borderlesstextless/u/creature-long@stamp-hd", why: "borderless textless: a textless frame that keeps its type line on a SPELL (textlessTypeLine, until now the full-art token's alone) — no rules or flavour, the type line and the keylined set symbol 563 px lower on the moved bar, the dark borderless plate hanging over the bar's lower rim, the black bar's dome over the oval" },
  // --- the source-material frame (TODO 4.36 part A) -------------------------
  // The on-art outline doubles the contrast of every place the two renderers
  // set a text differently: the matrix's long box at 750 px (the 750 bake's
  // own whole-px line pitch drifts from the preview's HD positions — the
  // shared rules layout, ~0.5 px a line at 48 px) and a full-size type line
  // at HD (the preview's text sits 3 px above the bake's on every borderless
  // frame, "hd-text-rise") — the KNOWN_DIFFERENCES entries named
  // "source-material-…" in tests/parity/thresholds.ts, with their bounds.
  {
    from: "sourcematerial/r/creature-long@stamp-hd",
    as: "@print",
    why: "source material, a print's length of text (MAR #41, TLE #53): every text on the art in the black on-art stroke (lib/cards/text-outline.ts) — the bake's stroked copies against the preview's rings of text-shadows — the name and its cost's discs grown, the type line with no set symbol, the rules hanging from it with a grown pip, the plate-less P/T, the dome over the oval on the black bar",
    row: () => ({
      supertype: null,
      subtypes: ["Human", "Soldier"],
      rules_text: "Flying, lifelink\nWhenever this creature attacks, put a +1/+1 counter on each other creature you control.\n{2}{W/U}, {T}: Scry 2.",
      flavor_text: "\"The sky remembers every wing that crossed it.\"",
    }),
  },
  {
    from: "sourcematerial/r/creature-long@stamp-hd",
    why: "source material, the matrix's long box under a long legendary type line (49 of the 247 prints are legendary creatures): the outline on every line, the 750 bake's line pitch and the HD type line's rise at the outline's contrast (known differences)",
  },
  {
    from: "sourcematerial/r/creature-long@stamp-hd",
    as: "@centred",
    why: "source material, Centred: every line of the long box on the column's centre, the outline with it, the P/T and the dome's keep-outs held",
    row: (row) => ({ frame_style: { ...(row.frame_style as Record<string, unknown>), rulesAlign: "center" } as never }),
  },
  {
    from: "sourcematerial/r/creature-long@stamp-hd",
    as: "@floor",
    why: "source material at the floor: ~1,200 characters clip at 42 px — the bake's stroke cut at the box by its clip path, round, never boxed per word (renderPng's unmaskStrokedText); the preview's outline clipped with its ink",
    row: () => ({ rules_text: FLOOR_RULES }),
  },
  // TODO 4.36a / 4.36b (additions): FCA's triangle in its own notch, and the
  // flavour-named prints' own name line on the art.
  {
    from: "sourcematerial/w/creature-long@stamp-triangle-hd",
    why: "source material, FCA's triangle (TODO 4.36a): the bar raised into the round-cornered trapezoid (its own piece, sourcematerialtriangleholostamp) with the Universes Beyond triangle in it on a rare — the second stamp slot, drawn only when the card says triangle",
  },
  {
    from: "sourcematerial/r/creature-long@nickname-hd",
    why: "source material, the flavour-named prints' name line (TODO 4.36b): the nickname in the name band, the card's own name LEFT under it in MPlantin italic, white in the on-art stroke — no plate (the bake's stroke copies against the preview's outline layer)",
  },
  {
    from: "sourcematerial/u/instant-short@stamp",
    as: "@symbols",
    why: "source material: every symbol kind in the outline, in the cost and inline — the discs grown under the text, the disc-less {E} in the slot's light ink (its dark ink merged into the black outline), the cost row's flat discs",
    row: () => ({ cost: SYMBOL_COST, rules_text: SYMBOL_RULES }),
  },
  // --- the Tarkir: Dragonstorm clan showcase (TODO 4.36 part B) -----------
  {
    from: "tdmclan/r/creature-long@stamp-hd",
    why: "TDM clan showcase: the INK WASH both renderers draw (lib/cards/ink-wash.ts: the art faded into the black body over its last 256 px, the ground behind the name — the same SVG data URLs in the preview, the bake and the finish masks), the name plain white with one soft drop shadow, the long box centred on the body in M15's column, the plate-less P/T in the rules' face, the source-material frame's dome over the oval on the body",
  },
  {
    from: "tdmclan/g/creature-long@stamp-collector-hd",
    why: "TDM clan showcase: the collector line and the mark on the black body beside the dome, the set symbol in its rarity's black ring",
  },
  // --- the borderless walkers' stamp and collector line (TODO 4.9d, owner Round 70)
  { from: "m15borderlesspw/u/planeswalker-long@stamp-arch", why: "borderless walker: the window's arch drawn ABOVE the rows, the last row's text held up over it (its bottom padding)" },
  { from: "m15borderlesspw/r/planeswalker-long@stamp-collector-hd", why: "borderless walker: the arch, the oval and the collector line with the mark on line 2 beside the shield" },
  { from: "m15borderlesspwtall/r/planeswalker-long@stamp-hd", why: "tall borderless walker: the same piece under the tall window's four rows" },
  { from: "m15borderlesspw/w/planeswalker-short@stamp-foil", why: "borderless walker foil: the notch's own sheen over the stripes' (as a plate's)" },
  { from: "m15borderlesspw/g/planeswalker-short@stamp-etched", why: "borderless walker etched: the frame's hatch over the notch drawn above the rows (owner Round 72)" },
  // --- the extended-art walker (TODO 4.5b b2) --------------------------------
  { from: "extendedartpw/b/planeswalker-long@stamp-arch", why: "extended-art walker: the art to the side edges under the see-through bars, the white type line and keyline, the neutral stripes, the shield cut from its own master, its own notch over m15pw's arch" },
  // --- the old frames (era symbol styles, footers, © slots) ----------------
  { from: "agclassic/g/creature-long", why: "1993: image pips, the Illus. line, right-set P/T" },
  { from: "retro/r/creature-long", why: "1997: shadowed white ink, flat discs, centred © slot" },
  { from: "modern/g/creature-long", why: "2003: shadowed cost discs, the brush, two-line footer" },
  { from: "modern/wu/creature-short@pair", why: "the synthesised old-frame pair master" },
  // --- the gold border (TODO 4.69): one inline SVG ring in both renderers
  { from: "retro/w/creature-short@gold", why: "1997 gold border: the gold ring over the black border and its edge pixel, no keyline, the frame's bevel right inside it" },
  { from: "modern/c/creature-short@gold", why: "2003 gold border: the gold ring to 72 px, straight into the frame" },
  // --- the white border on the 1993 frame (TODO 4.30b): one ring, and the face moved 6 px down under it
  { from: "agclassic/r/creature-short@white", why: "1993 white border (Unlimited): the white to 7 px short of the frame, the grey line, and the frame with the art and every line of text 6 px lower in both renderers (the preview's translate, the bake's wrapper); the mark in the dark ink on the white" },
  { from: "alphaland/g/land-short@white", why: "1993 white border on the land frame: the same ring over its coloured line, the land's lines 6 px lower" },
  // --- the silver border (TODO 4.78): the white border's ring in silver; the 2015 frame's traced shape
  { from: "retro/b/creature-short@silver", why: "1997 silver border: the white border's ring and keyline in silver" },
  { from: "m15/g/creature-long@crown-silver", why: "2015 silver border: the traced shape round a legendary crown, the bottom foot left black" },
  // --- the futureshifted frame (TODO 4.15): its four pieces in both renderers
  { from: "future/g/creature-long", why: "Future Sight: the cost on its sockets down the art's arc (ringed pips), the type icon, the right-aligned artist with the brush riding it, the P/T plate" },
  { from: "future/w/creature-short", why: "Future Sight's dark ink on the white frame: the type icon, the name, the footer and the pips' cream rings" },
  {
    from: "future/u/instant-short",
    as: "@arc-8",
    why: "Future Sight: eight symbols — more than the six sockets — spread along the arc and shrunk; a hybrid and a generic pip inside the frame's blue ring",
    row: () => ({ cost: "{X}{X}{2}{G}{U}{U}{B/G}{W}" }),
  },
  { from: "futureland/c/land-short", why: "Future Sight's plain land: the land icon, no cost, the light footer" },
  // …and its follow-ups (TODO 4.15b / 4.15c)
  { from: "future/c/creature-short", why: "Future Sight's lilac colourless frame for a colourless creature (4.15b, layout v80): see-through, ONE picture under the whole frame; the dark ink" },
  { from: "futureland/g/land-short", why: "Future Sight's green land (4.15b, Dryad Arbor's build, layout v80): the green bars over the rock, the light glyph and name" },
  {
    from: "futureland/wu/land-short@pair",
    as: "@pair-ub",
    why: "Future Sight's two-colour land (4.15b): the rim and box blended left to right, the rules WHITE on the dark box (rulesInkHex)",
    row: (row) => ({ color_identity: ["blue", "black"], frame_style: { ...(row.frame_style as Record<string, unknown>), twoColor: true } as never }),
  },
  { from: "futuretextless/w/creature-short", why: "Future Sight's textless body (4.15c): no box, the type line 546 px lower, the footer 33 px lower, the P/T where it was" },
  // …and its 2024 redrawing (TODO 4.15d)
  { from: "futurereprint/r/creature-short", why: "Future Sight 2024: the name, type line, artist, © and P/T at the 2024 prints' sizes and rows" },
  { from: "futurereprint/wu/creature-short@pair", why: "Future Sight 2024's two-colour card: the gold card, its rim in the two colours, its own plate (the gold face inside the second colour's rim)" },
  { from: "futurereprint/wu/creature-short@pair-hybrid", why: "Future Sight 2024's hybrid split: the dark name and type line on the land's tan bars, its own pale plate with dark digits" },
  { from: "futurelandreprint/c/land-short", why: "Future Sight 2024's plain land: the dark name and glyph on its tan bars, the light footer" },
  {
    from: "future/r/creature-short",
    as: "@cost-1",
    why: "Future Sight: one generic pip alone on the arc's first socket; the art region the round window's inside, the name and type bars out of it",
    row: () => ({ cost: "{1}" }),
  },
  {
    from: "future/b/sorcery-short",
    as: "@no-cost",
    why: "Future Sight with no cost: no socket drawn, the sorcery icon, the name's band alone",
    row: () => ({ cost: null }),
  },
  // --- a name fitted against a DETACHED cost of ×1.2 discs (TODO 6.16d, v52) -
  // The walker's twin (TODO 3.37): at 750 px its row of five ×1.2 discs is
  // the widest cost row of the matrix; the two renderers disagreed about it
  // by more than a limit (the "750-walker-phyrexian-cost" known differences,
  // struck at layout v61, whose 70 px disc is a whole 35 px at 750).
  { from: "m15pw/w/planeswalker-long@phyrexian-cost-5", why: "v52: a long name's room before five Phyrexian discs in the walker's detached cost (and 3.37's cost-row difference at its largest)" },
  { from: "m15/u/creature-short@large-pips-hd", why: "v53: the large pips on the M15 frame — a hybrid, a twobrid and a Phyrexian disc at 88 px in the cost, 77 px in rules text" },
  { from: "modern/u/creature-short@large-pips-hd", why: "v53: the large pips on the 2003 frame — 85 px discs in a detached cost, ×1.28 in rules text" },
  { from: "retro/u/creature-short@large-pips-hd", why: "v53: the large pips on the 1997 frame — ×1.2 kept in the cost, ×1.28 in rules text, flat discs" },
  { from: "modern/w/creature-long@phyrexian-cost-5", why: "v52: a long name's room before five Phyrexian discs in a detached cost (2003 frame)" },
];

export { parityFileName };

/** The matrix, in order. Throws when a pick names no visual case. */
export function parityCases(): ParityCase[] {
  const byId = new Map<string, VisualCase>(visualCases().map((c) => [c.id, c]));
  const out: ParityCase[] = [];
  const seen = new Set<string>();
  for (const pick of PICKS) {
    const source = byId.get(pick.from);
    if (!source) throw new Error(`tests/parity/cases.ts: no visual case "${pick.from}" in tests/visual/matrix.ts`);
    if (pick.row && !pick.as) throw new Error(`tests/parity/cases.ts: "${pick.from}" changes its row — give it an "as" suffix`);
    const id = `${pick.from}${pick.as ?? ""}`;
    if (seen.has(id)) throw new Error(`tests/parity/cases.ts: duplicate case "${id}"`);
    seen.add(id);
    out.push({
      id,
      face: source.face,
      row: { ...source.row, ...(pick.row ? pick.row(source.row) : {}) },
      why: pick.why,
      ...(pick.art ? { art: pick.art } : {}),
    });
  }
  return out;
}
