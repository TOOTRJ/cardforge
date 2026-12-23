// ---------------------------------------------------------------------------
// find-frame-references.mjs — candidate reference printings for every
// (template, colour) combination of the frame-compare tool.
//
// For each combo it runs a Scryfall search that describes the frame the
// template reproduces, keeps only printings the compare tool can use
// (`highres_scan`, has a non-foil version, not a promo, not digital,
// English), and reports two candidates: the printing with the SHORTEST
// rules text and the one with the LONGEST — the two ends of the fit ladder
// a single reference can't exercise. Combos whose signature no real printing
// carries (a white, black or green split card, 1993 tokens…) report `null`.
//
//   node scripts/find-frame-references.mjs [out.json]
//
// Output: a JSON report keyed template → colour → candidates, plus a
// summary on stdout. The report is REVIEWED by a human before anything
// lands in lib/cards/frame-references.json (some families — Bloomburrow
// woodland vs anime, Tarkir draconic vs dragon-wing — are only separable by
// collector-number range, so they are flagged `confirm`).
//
// Scryfall etiquette: one request every 600 ms (their search limit is
// ~2 req/s), a descriptive User-Agent, and the `q` is logged on failure.
// ---------------------------------------------------------------------------

import { writeFileSync } from "node:fs";

const API = "https://api.scryfall.com";
const UA = "PipGlyph-frame-references/1.0 (+https://www.pipglyph.com)";
const DELAY_MS = 600;
// Reprint products whose frames carry extra marks (The List planeswalker
// stamp, Secret Lair layouts, Mystery Booster test cards) or that are not
// sold in boosters are excluded up front; quality (scan resolution, foil-
// only, promo) is a TIER below, not a filter, because 2025+ sets and some
// showcase runs have no ideal printing at all.
const BASE = "lang:en -is:digital -set:plst -set:sld -set:mb1 -set:mb2 -set:unk -st:funny -st:memorabilia -st:promo";

const COLOR_KEYS = ["w", "u", "b", "r", "g", "c", "m"];

/** Colour clause for spells (by printed colour) and lands (by identity). */
function spellColor(key) {
  if (key === "c") return "c:c";
  if (key === "m") return "c>=2 -is:hybrid";
  return `c=${key}`;
}
function identityColor(key) {
  if (key === "c") return "id=c";
  if (key === "m") return "id>=2";
  return `id=${key}`;
}

const STANDARD_EXCLUSIONS =
  "-is:showcase -is:extended -is:borderless -is:fullart -is:textless -frame:legendary -is:dfc -is:split -is:adventure -t:saga";

// template → { q(key) | null per colour, confirm?: string, note?: string }
const TEMPLATES = {
  m15: {
    note: "Plain M15 spell frame (artifacts → m15artifact). Booster-sold expansion/core printings only.",
    q: (k) =>
      `frame:2015 (st:expansion or st:core) is:booster (t:creature or t:instant or t:sorcery or t:enchantment) -t:artifact -t:land -t:token -t:planeswalker -t:battle -frame:snow -frame:devoid ${STANDARD_EXCLUSIONS} ${spellColor(k)}`,
  },
  m15artifact: {
    note: "Silver artifact frame; coloured artifacts carry the colour border blend. Non-legendary only (no crown).",
    q: (k) => `frame:2015 (st:expansion or st:core) is:booster t:artifact -t:land -t:token -frame:snow ${STANDARD_EXCLUSIONS} ${spellColor(k)}`,
  },
  m15land: {
    note: "M15 land frame: basics for w/u/b/r/g/c (Wastes), a five-colour nonbasic for m (single gold plate).",
    q: (k) =>
      k === "m"
        ? `frame:2015 (st:expansion or st:core or st:commander) t:land -t:basic -t:snow id=5 ${STANDARD_EXCLUSIONS}`
        : `frame:2015 (st:expansion or st:core) t:basic -t:snow -is:showcase -is:fullart -is:textless ${identityColor(k)}`,
  },
  m15snowland: {
    q: (k) =>
      k === "m"
        ? `frame:2015 t:snow t:land -t:basic id>=2 -is:showcase -is:fullart`
        : `frame:2015 t:snow t:basic -is:showcase -is:fullart ${identityColor(k)}`,
  },
  // The 2014–19 arch tokens only (TODO 4.49): M20 (2019-07-12) moved tokens
  // to the full-art design (4.48 / 4.50). Keep the TEXTLESS prints by eye —
  // the text-box ones are 4.49 (b)'s m15tokentext / m15tokenartifacttext.
  m15token: {
    q: (k) => `t:token -t:artifact -t:emblem frame:2015 date<2019-07-12 -is:fullart -is:showcase -set:tunf -set:tund ${spellColor(k)}`,
  },
  m15tokenartifact: {
    q: (k) => `t:token t:artifact frame:2015 date<2019-07-12 -is:fullart -is:showcase ${spellColor(k)}`,
  },
  // 4.49 (b): the same arch with a text box — the prints with rules or
  // flavour text. Keep the REGULAR box by eye (type bar at ~67 %H): the tall
  // box (type bar at ~56 %H: TSOI #11 Clue, TAKH #1, TDOM #7) is 4.55's
  // m15tokentall / m15tokenartifacttall.
  m15tokentext: {
    note: "Text-box arch prints only (released before M20); drop the tall box (type bar ~56 %H) by eye.",
    q: (k) => `t:token -t:artifact -t:emblem frame:2015 date<2019-07-12 (o:/./ or ft:/./) -is:fullart -is:showcase -set:tunf -set:tund ${spellColor(k)}`,
  },
  m15tokenartifacttext: {
    note: "Text-box arch artifact prints only (released before M20); drop the tall box by eye.",
    q: (k) => `t:token t:artifact frame:2015 date<2019-07-12 (o:/./ or ft:/./) -is:fullart -is:showcase ${spellColor(k)}`,
  },
  // TODO 4.55: the arch's TALL box — the pinned tall-box printings only
  // (TALL_BOX_TOKEN_PINS in lib/scryfall/frame-signatures.ts: type bar at
  // ~56 %H). The query is the text-box one; keep the pinned prints.
  m15tokentall: {
    note: "Tall-box arch prints only — the pinned TALL_BOX_TOKEN_PINS (type bar ~56 %H).",
    q: (k) => `t:token -t:artifact -t:emblem frame:2015 date<2019-07-12 (o:/./ or ft:/./) -is:fullart -is:showcase -set:tunf -set:tund ${spellColor(k)}`,
  },
  m15tokenartifacttall: {
    note: "Tall-box arch artifact prints only — the pinned Clues (TSOI #11–16, TC18 #19, TUST #18).",
    q: (k) => `t:token t:artifact frame:2015 date<2019-07-12 (o:/./ or ft:/./) -is:fullart -is:showcase ${spellColor(k)}`,
  },
  // TODO 4.48 / 4.50: the full-art token design (M20, 2019-07-12 → today).
  // Scryfall has no field for the printed height, so every candidate is
  // MEASURED on its PNG (the type pill at ~81, ~67 or ~56 %H) before it
  // lands on a height; mono-colour and non-legendary only (two colours print
  // a gradient and legends a crown, 4.6), m = three or more colours.
  m20token: {
    note: "Full-art (M20+) token prints with no text; measure the height (type pill ~81 %H).",
    q: (k) => `t:token -t:artifact -t:legendary -t:emblem frame:2015 date>=2019-07-12 border:black -o:/./ -ft:/./ -set:plst ${k === "m" ? "c>=3" : spellColor(k)}`,
  },
  m20tokentext: {
    note: "Full-art (M20+) token prints with text; keep the REGULAR box by measurement (type pill ~67 %H).",
    q: (k) => `t:token -t:artifact -t:legendary -t:emblem frame:2015 date>=2019-07-12 border:black (o:/./ or ft:/./) -set:plst ${k === "m" ? "c>=3" : spellColor(k)}`,
  },
  m20tokentall: {
    note: "Full-art (M20+) token prints with long text; keep the TALL box by measurement (type pill ~56 %H).",
    q: (k) => `t:token -t:artifact -t:legendary -t:emblem frame:2015 date>=2019-07-12 border:black o:/.{120,}/ -set:plst ${k === "m" ? "c>=3" : spellColor(k)}`,
  },
  m20tokenartifact: {
    note: "Full-art (M20+) artifact token prints with no text; measure the height.",
    q: (k) => `t:token t:artifact -t:legendary frame:2015 date>=2019-07-12 border:black -o:/./ -ft:/./ -set:plst ${k === "m" ? "c>=3" : spellColor(k)}`,
  },
  m20tokenartifacttext: {
    note: "Full-art (M20+) artifact token prints with text; keep the REGULAR box by measurement. Drop the Feathers (TIKO #9, TMOC #23): they tint their box.",
    q: (k) => `t:token t:artifact -t:legendary frame:2015 date>=2019-07-12 border:black (o:/./ or ft:/./) -set:plst ${k === "m" ? "c>=3" : spellColor(k)}`,
  },
  m20tokenartifacttall: {
    note: "Full-art (M20+) artifact token prints with the TALL box (Maps, MKM's Clues) — measure the height.",
    q: (k) => `t:token t:artifact -t:legendary frame:2015 date>=2019-07-12 border:black (o:/./ or ft:/./) -set:plst ${k === "m" ? "c>=3" : spellColor(k)}`,
  },
  m15snow: {
    q: (k) => `frame:2015 frame:snow -t:land -t:token ${STANDARD_EXCLUSIONS} ${spellColor(k)}`,
  },
  m15devoid: {
    note: "Devoid cards are colourless by rule; the frame colour follows the identity.",
    q: (k) => (k === "m" ? `frame:devoid -t:land id>=2` : `frame:devoid -t:land ${identityColor(k)}`),
  },
  // The bordered walker's two boxes (TODO 4.7's tall walker): split the
  // candidates by PRINTED rows (walkerRowCount: a run of statics is one
  // row) — three or fewer on m15pw, four or more on m15pwtall — and check
  // each scan's type bar (Gideon Blackblade WAR #13 prints its two statics
  // in two rows on the tall box: WALKER_ROW_BOX_PINS). m = three colours
  // (two-colour walkers split the frame, 4.6's walker pairs).
  m15pw: {
    confirm: "Keep printings with three printed rows or fewer, the type bar at the regular height.",
    q: (k) => `t:planeswalker frame:2015 (st:expansion or st:core) is:booster -is:showcase -is:borderless -is:extended -is:dfc ${spellColor(k)}`,
  },
  m15pwtall: {
    confirm: "Keep printings with four printed rows or more, the type bar 138 px higher than m15pw's.",
    q: (k) => `t:planeswalker frame:2015 (st:expansion or st:core) is:booster -is:showcase -is:borderless -is:extended -is:dfc ${spellColor(k)}`,
  },
  // The 2019+ borderless frame (4.32). No crown until 4.6. m = three
  // colours: two-colour prints split the pinline (4.6), our master's is gold.
  // Curate by eye (print review 2026-09-26): drop Godzilla-series, Lesson
  // and devoid printings, and prefer commons/uncommons — rares and mythics
  // print the holo stamp in an arch of the rules-box pinline (4.9).
  m15borderless: {
    q: (k) =>
      `border:borderless frame:2015 -is:showcase -frame:legendary -is:dfc -is:textless (t:creature or t:instant or t:sorcery or t:enchantment) -t:artifact -t:land -t:token -t:planeswalker ${k === "m" ? "c>=3 -is:hybrid" : spellColor(k)}`,
  },
  m15borderlessartifact: {
    confirm: "Coloured borderless artifacts print the colour's bars (FDN, FRA) or silver artifact bars (SNC, SLC) — confirm the thumbnail.",
    q: (k) =>
      `border:borderless frame:2015 -is:showcase -frame:legendary -is:dfc -is:textless t:artifact -t:land -t:token -t:vehicle ${spellColor(k)}`,
  },
  // The borderless nonbasic land (4.34). A land's frame colour follows the
  // mana it makes: c = colourless lands, m = three and more colours (two
  // split the pinline and box on grey bars: the pair masters, whose own
  // references are the entry's `pairs` in frame-references.json — 4.56,
  // curated by hand from the tinted-look sets, never found by this query).
  // No crown or nickname line until 4.6 / 6.3. Curate by eye: drop the
  // prints of the spells' look — a DARK type bar and text box under the
  // colour's title bar (TDM, WOE, ACR, EOE, FIC, many 2024+ SLD drops; the
  // registry pins them, BORDERLESS_LAND_DARK_PINS), a dark type bar alone
  // over the tinted box (FRA #380–381, a few SLD drops;
  // BORDERLESS_LAND_DARK_TYPE_BAR_PINS), the see-through box with a shadow
  // behind the text (2025's runs: SPG #109–118, MSH, SOS, ECL;
  // BORDERLESS_LAND_SHADOW_BOX_PINS) and the short box (the SNC triomes,
  // UNF's shock lands): the master tints the type bar and the box. Also drop scans
  // whose bars let the art through (SLD #230 / #301 / #304, owner round 15:
  // u and g keep their one MH3 reference rather than take them). w keeps
  // Monumental Henge MH3 #354 alone too (owner round 16: not Ancient Den
  // SLD #300, an offset scan of Secret Lair's centred one-line print).
  m15borderlessland: {
    confirm: "Keep prints whose type bar AND text box wear the title bar's tint; drop a dark type bar, with or without a dark box (BORDERLESS_LAND_DARK_PINS, BORDERLESS_LAND_DARK_TYPE_BAR_PINS), a see-through box with a shadow behind the text (BORDERLESS_LAND_SHADOW_BOX_PINS) and the short box.",
    q: (k) =>
      `border:borderless frame:2015 t:land -t:basic -is:showcase -frame:legendary -is:dfc -is:textless -is:flavorname -t:creature ${k === "m" ? "produces>=3 -produces:c" : `produces=${k}`}`,
  },
  // The borderless planeswalkers (4.33): the light look (no `inverted`
  // flag, whose scans print the same rows but stay nearest by the owner's
  // 2026-09-26 decision). Split the candidates by PRINTED rows
  // (walkerRowCount: a run of statics is one row) — three or fewer on
  // m15borderlesspw, four or more on m15borderlesspwtall — and keep b to the
  // light-barred prints (LIGHT_BLACK_WALKER_PINS; most black walkers print
  // dark bars). m = three colours (two-colour walkers split the frame, 4.6).
  m15borderlesspw: {
    confirm: "Keep printings with three printed rows; b only the light-barred ones (dark ink: MED #GR2, MED #RA3 — not BLC #78, whose ink is white).",
    q: (k) =>
      `t:planeswalker border:borderless frame:2015 -is:showcase -is:dfc -frame:inverted -is:textless ${k === "m" ? "c>=3 -is:hybrid" : spellColor(k)}`,
  },
  m15borderlesspwtall: {
    confirm: "Keep printings with four printed rows; b only the light-barred ones (dark ink: AFR #284, STX #276, CMR #512).",
    q: (k) =>
      `t:planeswalker border:borderless frame:2015 -is:showcase -is:dfc -frame:inverted -is:textless ${k === "m" ? "c>=3 -is:hybrid" : spellColor(k)}`,
  },
  battle: {
    note: "Every printed battle is a transform DFC; the front face is the landscape siege.",
    q: (k) => `t:battle ${spellColor(k)}`,
  },
  saga: {
    confirm:
      "Keep only prints on the regular saga frame (TODO 4.21c): not DMU's read-ahead sagas (their reminder box is 97 px taller), not a saga creature (FIN's Summons), and for m not a two-colour print (the pair frame, TODO 4.6f) — see frame-references.json's note.",
    q: (k) => `t:saga frame:2015 (st:expansion or st:core) is:booster -is:showcase -is:dfc -is:borderless -is:extended ${spellColor(k)}`,
  },
  adventure: {
    q: (k) => (k === "c" ? null : `is:adventure frame:2015 (st:expansion or st:core) is:booster -is:showcase -is:borderless -is:extended ${spellColor(k)}`),
  },
  split: {
    note:
      "The M15 split frame as printed since 2018 (the collector line down the left border): mono-red and mono-blue only (MH2, TSR, WHO). Rooms are their own frame.",
    confirm:
      "m: keep only a GOLD // GOLD printing (C16 #239 Trial // Error, in the frame's 2016 arrangement) — a split whose halves differ in colour (GRN's hybrid // gold, DMR's mono // mono) needs TODO 4.26, never a reference.",
    q: (k) =>
      k === "c"
        ? null
        : `is:split -kw:aftermath frame:2015 -is:showcase -t:room ${k === "m" ? "c>=2" : spellColor(k)}`,
  },
  aftermath: {
    q: (k) => (k === "c" ? null : `kw:aftermath ${spellColor(k)}`),
  },
  flip: {
    note: "Printed flip cards are 2003-frame (Kamigawa); our frame is the MSE modernisation — expect an era warning.",
    q: (k) => (k === "c" || k === "m" ? null : `is:flip ${spellColor(k)}`),
  },
  // The 1993 and 1997 frames are referenced to BLACK-bordered printings
  // (TODO 4.10.0): the white-bordered core sets and starters (ITP, RQS, 4ED,
  // SUM; 6ED, 7ED) print another border, which is its own switch (4.30).
  agclassic: {
    note: "Black-bordered printings only (LEA / LEB / ARN / LEG / ICE / ALL).",
    q: (k) => `frame:1993 border:black -t:land -t:token ${spellColor(k)}`,
  },
  alphaland: {
    note: "Black-bordered printings only.",
    q: (k) =>
      k === "m"
        ? `frame:1993 border:black t:land id>=2`
        : k === "c"
          ? `frame:1993 border:black t:land -t:basic id=c`
          : `frame:1993 border:black t:basic ${identityColor(k)}`,
  },
  // The 1997 frame reproduces the ORIGINAL cards of 1996–2003 (owner round
  // 36, 2026-10-07), in their later layout: the centred footer of Exodus
  // (1998-06) on. The reprints on this frame since 2021 (TSR, MH2, DMR, INR,
  // MH3…) carry lighter colours and are not its references (TODO 4.10e), and
  // Time Spiral's timeshifted cards (2006) are alternates at most.
  retro: {
    note: "Black-bordered originals, Exodus (1998) → Scourge (2003).",
    q: (k) =>
      `frame:1997 border:black date>=1998-06-01 date<=2003-07-01 -t:land -t:token -is:showcase (st:expansion or st:core) ${spellColor(k)}`,
  },
  retroland: {
    note:
      "Black-bordered originals, Exodus (1998) → Scourge (2003). m: a two-colour land prints a blend this frame does not draw yet (TODO 4.6h) — look, never verify.",
    q: (k) =>
      k === "m"
        ? `frame:1997 border:black date>=1998-06-01 date<=2003-07-01 t:land id>=2 -is:showcase`
        : k === "c"
          ? `frame:1997 border:black date>=1998-06-01 date<=2003-07-01 t:land -t:basic id=c -is:showcase`
          : `frame:1997 border:black date>=1998-06-01 date<=2003-07-01 t:basic ${identityColor(k)}`,
  },
  modern: {
    q: (k) => `frame:2003 -t:land -t:token -t:planeswalker -is:showcase (st:expansion or st:core) ${spellColor(k)}`,
  },
  modernland: {
    q: (k) =>
      k === "m"
        ? `frame:2003 t:land id>=2 -is:showcase`
        : k === "c"
          ? `frame:2003 t:land -t:basic id=c -is:showcase`
          : `frame:2003 t:basic ${identityColor(k)}`,
  },
  extendedart: {
    q: (k) => `is:extended frame:2015 -is:showcase -t:land -t:token (st:expansion or st:core) ${spellColor(k)}`,
  },
  // A land's frame follows the mana it makes: a utility land that taps for
  // {C} is the grey `l`, a land that taps for any colour the gold `lm`.
  extendedartland: {
    q: (k) =>
      k === "m"
        ? `is:extended frame:2015 t:land -t:basic produces=wubrg`
        : k === "c"
          ? `is:extended frame:2015 t:land -t:basic produces=c`
          : `is:extended frame:2015 t:land -t:basic produces=${k}`,
  },
  fullart: {
    confirm: "ZNR showcase (hedron) frame — check the thumbnail is the hedron treatment, not a full-art land.",
    q: (k) => `set:znr is:showcase -t:land ${spellColor(k)}`,
  },
  // Full-art basics with the title bar + left-disc type bar (4.39). Pinned by
  // set list, never by date: SPM and SOS (2025–26) print the plain bar. The
  // references are the 2024–25 printings the master matches within 2 px
  // (print review 2026-09-26); ONE / MOM (2023) print an older bar geometry.
  // c: FIN #309, the one printed left-disc Wastes.
  m15fullartland: {
    q: (k) =>
      k === "m"
        ? null
        : `t:basic is:fullart border:black frame:2015 -is:textless (set:fdn or set:dsk or set:dft or set:tdm or set:fin or set:hob) ${identityColor(k)}`,
  },
  // Owner decision 4.35 (2026-09-26): FRA #382–396, the only borderless run
  // with these bars (dark ones — geometry only, `nearest`).
  fullartland: {
    q: (k) => (k === "m" || k === "c" ? null : `set:fra t:basic is:fullart border:borderless ${identityColor(k)}`),
  },
  // The black-bordered textless promos (TODO 4.42, 2026-11-30): never a
  // borderless printing (MSH / TRK / TLA / FIN print their own designs) —
  // and check the rim by eye: a colourless card that isn't an artifact
  // prints a grey rim (SCH #32), a serialized headliner its own (FRA #402).
  m15textless: {
    q: (k) => `is:textless frame:2015 border:black -t:land -t:token ${spellColor(k)}`,
  },
  // Its land frame: the one land printed in the design is Urza's Saga SCH
  // #29 (the other textless lands print a title bar and a Land type bar, the
  // borderless textless basics their sets' own designs).
  m15textlessland: {
    note: "c = SCH #29 Urza's Saga alone; no land of a colour was printed in the design.",
    q: (k) => (k === "c" ? "is:textless frame:2015 border:black t:land t:saga" : null),
  },
  // The borderless textless frame (TODO 4.37): measured on the Star Trek
  // headliner autograph cards (TRK #1701–1706 / #1701D) — the one run of the
  // look in the colour's rim; the Infinity Stones (gold rim) and the Avatar
  // run (neon rims) are designs of their own, no b / c / m reference.
  m15borderlesstextless: {
    note: "TRK's headliner autograph cards only (their rims in the card's colour): w u r g; b, c and m have none.",
    q: (k) => (["w", "u", "r", "g"].includes(k) ? `is:textless border:borderless set:trk -t:land ${spellColor(k)}` : null),
  },
  // The source-material frame (TODO 4.36): one design in every colour — its
  // booster printings (MAR / TLE / PZA: the oval stamp, no flavour name;
  // FCA's triangle, the flavour names' italic line and the media inserts are
  // the import's gaps).
  sourcematerial: {
    note: "The booster source-material printings (MAR / TLE / PZA, oval, no flavour name): the frame has no colour, so every key's look is the same.",
    q: (k) => `is:sourcematerial stamp:oval -has:flavorname (set:mar or set:tle or set:pza) ${k === "c" ? "c:c" : k === "m" ? "c>=2" : `c=${k}`}`,
  },
  // The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B): one design in
  // every colour, TDM #327–376 — mono-coloured or three-colour gold, no
  // colourless printing (`c` has none).
  tdmclan: {
    note: "TDM #327–376 only: the frame has no colour, so every key's look is the same; c has none.",
    q: (k) => (k === "c" ? null : `set:tdm cn>=327 cn<=376 ${spellColor(k)}`),
  },
  // The Expeditions (TODO 4.11 wave 1): ZNE on expeditionland, EXP on
  // expeditionlandbfz. The frame colour follows the mana the land makes
  // (import-mapper landFrameColors): {C} → c, any colour → m; a land of two
  // colours prints a split pinline (a pair master, not built), so `m` asks
  // for the any-colour lands alone. Mono: ZNE #29 Valakut (r) only.
  expeditionland: {
    note: "ZNE only. c = the lands that tap for {C}; m = the any-colour lands (Cavern of Souls, Prismatic Vista), never a two-colour land (its pinline prints both colours); r = Valakut.",
    q: (k) =>
      k === "c"
        ? `set:zne t:land produces=c -produces=w -produces=u -produces=b -produces=r -produces=g`
        : k === "m"
          ? `set:zne t:land produces=wubrg`
          : k === "r"
            ? `set:zne t:land produces=r -produces=c -produces=w -produces=u -produces=b -produces=g`
            : null,
  },
  expeditionlandbfz: {
    note: "EXP only. c = the lands that tap for {C} alone (Kor Haven among them); m = the any-colour lands (Forbidden Orchard, Mana Confluence); no mono-colour printing exists.",
    q: (k) =>
      k === "c"
        ? `set:exp t:land produces=c -produces=w -produces=u -produces=b -produces=r -produces=g`
        : k === "m"
          ? `set:exp t:land produces=wubrg`
          : null,
  },
  nyx: {
    q: (k) => `set:thb is:showcase ${spellColor(k)}`,
  },
  lotr: {
    confirm: "LTR ring frame = showcase + borderless; scroll = showcase + black border.",
    q: (k) => `set:ltr is:showcase border:borderless ${spellColor(k)}`,
  },
  lotrscroll: {
    q: (k) => `set:ltr is:showcase border:black ${spellColor(k)}`,
  },
  // The Strixhaven Mystical Archive (TODO 4.11 wave 2): STA #1–63 (#64–126
  // are the Japanese alternate art, another frame; SOA's 2026 archive is
  // inverted). Instants and sorceries only: 'c' has no print, 'm' is the
  // two-colour pair dress.
  mysticalarchive: {
    confirm: "STA English Mystical Archive (#1–63) — confirm the thumbnail is the gold ornament with a cream title bar, not the Japanese vertical-title art (#64–126) or SOA's navy boxes.",
    q: (k) => `set:sta cn<=63 lang:en ${spellColor(k)}`,
  },
  avatar: {
    q: (k) => `set:tla is:showcase border:borderless ${spellColor(k)}`,
  },
  bloomburrow: {
    confirm: "BLB woodland vs anime showcase share the same Scryfall flags; only the collector-number range separates them — confirm the thumbnail is the woodland frame.",
    q: (k) => `set:blb is:showcase border:borderless cn<=315 ${spellColor(k)}`,
  },
  bloomanime: {
    confirm: "See bloomburrow — confirm the thumbnail is the anime frame.",
    q: (k) => `set:blb is:showcase border:borderless cn>=316 cn<=336 ${spellColor(k)}`,
  },
  // Dragon Wing is the Multiverse Legends (MOM 2023) Tarkir frame: MUL #1
  // (W) and #60 (W/U) are its only printings.
  // The New Capenna Art Deco showcase (TODO 4.11 wave 2): SNC #296–340 and
  // the gilded twins #361–405 (#341–359 are the Golden Age frame). Every
  // card is three colours: only `m` finds a printing.
  sncartdeco: {
    confirm: "SNC Art Deco showcase — confirm the black-and-gold filigree (#296–340, gilded #361–405), not the pale Golden Age frame (#341–359).",
    q: (k) => `set:snc ((cn>=296 cn<=340) or (cn>=361 cn<=405)) ${spellColor(k)}`,
  },
  tarkirdragon: {
    q: (k) => `set:mul (cn:1 or cn:60) ${spellColor(k)}`,
  },
  // The D&D Sourcebook showcase (TODO 4.11 wave 2): AFR #299–349 and CLB
  // #375–450 (AFR #350–358 are the 'Dungeon Module' lands, another design).
  // One parchment page for every colour; `c` the colourless artifacts.
  dndsourcebook: {
    confirm: "AFR / CLB showcase — confirm the thumbnail is the parchment sourcebook page, not the orange 'Dungeon Module' cover (AFR #350–358).",
    q: (k) => `((set:afr cn>=299 cn<=349) or (set:clb cn>=375 cn<=450)) ${spellColor(k)}`,
  },
  // The MKM dossier showcase (TODO 4.11 wave 2): Scryfall's `dossier` promo
  // type in MKM (#336–389, #433) — NOT the Secret Lair's navy-bordered four
  // (SLD #1566–1569) and not MKM's 'magnified' showcase. `m` a two-colour
  // card (the pair masters ride the gold key) and the five-colour Niv-Mizzet.
  // The Ravnica City showcase (TODO 4.61): Scryfall's `ravnicacity` promo
  // type — MUL's Ravnica legends, MOM #303, MAT #90 / #219, MKM #317–323.
  // Every printing is two colours or more: only `m` finds one (the pair
  // masters ride the gold key).
  ravnicacity: {
    confirm: "Ravnica City showcase — confirm the thumbnail is the city skyline (towers and domes round the art, the domed roofline over the title bar), not MUL's etched frame.",
    q: (k) => `is:ravnicacity ${spellColor(k)}`,
  },
  dossier: {
    confirm: "MKM dossier showcase — confirm the thumbnail is the case-file folder with the photo clipped to it (not the round 'magnified' frame, MKM #287–316).",
    q: (k) => `set:mkm is:dossier ${spellColor(k)}`,
  },
  // The Doctor Who TARDIS showcase (TODO 4.11 wave 2): WHO #535–564 (the
  // serialized and surge-foil twins are the same frame under a finish), every
  // one borderless. No mono-green print (green only in pairs); `c` the
  // colourless artifact creature; `m` a three-colour card or a pair.
  tardis: {
    confirm: "WHO showcase — confirm the thumbnail is the TARDIS police-box frame (borderless, #535–564), not the regular, extended-art or etched frame.",
    q: (k) => (k === "g" ? null : `set:who border:borderless cn>=535 cn<=564 ${spellColor(k)}`),
  },
  // The Enchanting Tales showcase (TODO 4.11 wave 2): the bonus sheet WOT
  // #1–63 (#64–103 are the anime-style borderless reprints, another
  // design). Mono-coloured enchantments only: no colourless or gold print.
  enchantingtales: {
    confirm: "WOT showcase — confirm the thumbnail is the swirled Enchanting Tales storybook frame (#1–63), not the anime-style borderless reprint (#64–103).",
    q: (k) => (k === "c" || k === "m" ? null : `set:wot cn<=63 ${spellColor(k)}`),
  },
  // The Dominaria United Stained Glass showcase (TODO 4.11 wave 2): DMU
  // #287–368 and MUL's Dominaria legends (#5 … #59; #135 … #189 their
  // halo-foil twins). No colourless, artifact or land printing; no mono-green.
  stainedglass: {
    confirm: "DMU / MUL stained-glass showcase — confirm the thumbnail is the leaded-glass frame, not DMU #369–371 (the Phyrexian-script Sheoldred, the Ajani walkers) or MUL's etched twins.",
    q: (k) => `((set:dmu cn>=287 cn<=368) or (set:mul (cn:5 or cn:12 or cn:19 or cn:22 or cn:24 or cn:55 or cn:56 or cn:58 or cn:59))) ${spellColor(k)}`,
  },
  // The OTJ Breaking News showcase (TODO 4.11 wave 2): OTP #1–65 — NOT the
  // textured-foil reprints #66–80, the split #39 or the walker #50. `c` the
  // land or an artifact, `m` a three-colour card or a pair (the pair masters
  // ride the gold key).
  breakingnews: {
    confirm: "OTP Breaking News — confirm the thumbnail is the 'Prosperity Post' newspaper page (not the textured-foil reprint, OTP #66–80).",
    q: (k) => `set:otp cn<=65 -t:planeswalker -is:split ${spellColor(k)}`,
  },
  // The Innistrad: Double Feature frame (TODO 5.9, one-faced): DBL's
  // one-faced spells (every artifact, any colour, prints the artifact
  // master: `c` is the colourless artifacts'); its land dress the lands
  // (no mono-colour land printed: the duals ride `m`, and so does #534
  // Voldaren Estate — colourless identity, but it taps for any colour and
  // prints the gold land: the mapper reads produced_mana, and so does this).
  doublefeature: {
    confirm: "DBL — confirm the thumbnail is the black-and-white frame, a one-faced printing (not a transform card, not a walker, not #427 Honeymoon Hearse).",
    q: (k) => `set:dbl -is:dfc -t:land -t:planeswalker -t:vehicle ${k === "c" ? "t:artifact c:c" : spellColor(k)}`,
  },
  doublefeatureland: {
    confirm: "DBL lands — the grey stone frame (c), the duals' split pinline and the gold land (m).",
    q: (k) =>
      k === "c"
        ? "set:dbl t:land id=c -produces:w -produces:u -produces:b -produces:r -produces:g"
        : k === "m"
          ? "set:dbl t:land (id>=2 or produces>=2)"
          : null,
  },
  // The Modern Horizons 2 sketch showcase (TODO 4.67): MH2 #327–380 but the
  // walkers, the aftermath card, the saga and the Vehicle (other sketch
  // designs). The spell frame its non-artifacts (no colourless one: `c` is
  // the artifact dress's); the artifact dress its artifacts and Artifact
  // Creatures (w, u, the colourless #379; `m` the two-colour ones).
  mh2sketch: {
    confirm: "MH2 sketch showcase — confirm the thumbnail is the pencil-and-wash frame (#327–380), not a walker, Road // Ruin, Urza's Saga or Dermotaxi.",
    q: (k) => (k === "c" ? null : `set:mh2 is:showcase -t:artifact -t:planeswalker -t:saga -is:split ${spellColor(k)}`),
  },
  mh2sketchartifact: {
    confirm: "MH2 sketch showcase — an artifact on the artifact frame's grey field under the colour's bars (not #378 Dermotaxi, the brown Vehicle).",
    q: (k) => `set:mh2 is:showcase t:artifact -t:vehicle ${spellColor(k)}`,
  },
  tarkirdraconic: {
    confirm: "TDM black-border showcase run (#292–326) — confirm the thumbnail shows the draconic clan treatment.",
    q: (k) => `set:tdm is:showcase border:black ${spellColor(k)}`,
  },
  tarkirghostfire: {
    q: (k) => `set:tdm border:white ${spellColor(k)}`,
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(q) {
  const url = `${API}/cards/search?${new URLSearchParams({ q, unique: "prints", order: "released", dir: "desc" })}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  await sleep(DELAY_MS);
  if (res.status === 404) return []; // no matches
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`  ! ${res.status} for q=${q}\n    ${body.slice(0, 160)}`);
    return null;
  }
  const body = await res.json();
  // One page (≤175) is plenty; we only need extremes.
  return body.data ?? [];
}

/** Quality tier of a printing as a compare reference: 0 = ideal (highres
 *  scan, non-foil, not a promo), 1 = low-res scan only, 2 = foil-only or
 *  promo (scans of foils distort), null = unusable (placeholder/missing
 *  image, digital, non-English). */
function tier(card) {
  if (card.digital || card.lang !== "en") return null;
  if (card.image_status !== "highres_scan" && card.image_status !== "lowres") return null;
  let t = 0;
  if (card.image_status === "lowres") t = Math.max(t, 1);
  if (!(card.finishes ?? []).includes("nonfoil") || card.promo) t = Math.max(t, 2);
  return t;
}

function textLength(card) {
  const face = card.card_faces?.[0];
  const text = (face?.oracle_text ?? card.oracle_text ?? "") + (face?.flavor_text ?? card.flavor_text ?? "");
  return text.length;
}

function summarise(card) {
  return {
    name: card.name,
    set: card.set,
    cn: card.collector_number,
    scryfallId: card.id,
    frame: card.frame,
    effects: card.frame_effects ?? [],
    border: card.border_color,
    textLen: textLength(card),
  };
}

async function main() {
  const out = process.argv[2] ?? "frame-references-report.json";
  const report = {};
  let queries = 0;
  for (const [template, def] of Object.entries(TEMPLATES)) {
    report[template] = { note: def.note ?? null, confirm: def.confirm ?? null, colors: {} };
    for (const key of COLOR_KEYS) {
      const q = def.q(key);
      if (!q) {
        report[template].colors[key] = null;
        continue;
      }
      queries += 1;
      const cards = await search(`${q} ${BASE}`);
      if (cards === null) {
        report[template].colors[key] = { error: q };
        continue;
      }
      const graded = cards.map((c) => ({ c, t: tier(c) })).filter((x) => x.t !== null);
      if (graded.length === 0) {
        report[template].colors[key] = { none: true, q, raw: cards.length };
        console.log(`${template}/${key}: no usable printing (${cards.length} raw)`);
        continue;
      }
      const bestTier = Math.min(...graded.map((x) => x.t));
      const ok = graded.filter((x) => x.t === bestTier).map((x) => x.c);
      const byLen = [...ok].sort((a, b) => textLength(a) - textLength(b));
      const short = byLen[0];
      const long = byLen[byLen.length - 1];
      const picks = short.id === long.id ? [short] : [short, long];
      const tierLabel = ["ideal", "LOWRES", "FOIL/PROMO"][bestTier];
      report[template].colors[key] = { q, usable: ok.length, tier: bestTier, picks: picks.map(summarise) };
      console.log(
        `${template}/${key}: ${ok.length} ${tierLabel} — ${picks.map((c) => `${c.name} (${c.set.toUpperCase()} #${c.collector_number}, ${textLength(c)} ch)`).join(" | ")}`,
      );
    }
  }
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`\n${queries} queries → ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
