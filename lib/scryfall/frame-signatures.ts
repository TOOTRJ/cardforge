import type { ScryfallCard } from "@/lib/scryfall/client";
import type { DfcImportBlock, DfcImportFacts } from "@/lib/scryfall/import-mapper";
import {
  FRAME_TEMPLATE_VALUES,
  type CardType,
  type FrameEra,
  type FrameTemplate,
} from "@/types/card";
import {
  KIND_DEFS,
  borrowedTypeWord,
  dfcFrontDressesKind,
  isEnchantmentDress,
  subtypeDressOf,
  subtypeFrameFits,
  colorlessFrameFits,
  colorlessFrameReason,
  templateIsBasicOnly,
  templateSupportsKind,
  walkerRowCount,
  walkerRowsFrameFor,
  TALL_WALKER_MIN_ROWS,
  type CardKind,
} from "@/lib/creator/card-kinds";
import { standardFrameFor } from "@/lib/creator/frame-picker";
import { describeFrame } from "@/lib/creator/frame-resolve";
import { artReachesCardEdge, getFrameProfile } from "@/lib/cards/template-layout";
import { frameAnatomyOf, twoColorDressOf } from "@/lib/cards/anatomy";
import { profileDrawsBorder } from "@/lib/cards/card-border";
import { IXALAN_LAND_BACK_SIGNATURE, SAGA_CREATURE_BACK_SIGNATURE, templateHasBackFace } from "@/lib/cards/dfc";
import { ARCH_TOKEN_TEMPLATES, isArchTallTokenTemplate, isM20NyxTokenTemplate, m20TokenTemplate, m20TokenTwinWithoutNyx, tokenHeightForText } from "@/lib/cards/token-height";
import { isTexturedClassLook, plainClassLookOf } from "@/lib/cards/class-frame";

// ---------------------------------------------------------------------------
// The frame signature registry (TODO 1.4, with 1.17's borderless families and
// 1.19's full-art / textless families). Every Scryfall printing has a
// SIGNATURE — its frame year, border colour, frame effects, promo types, set
// and collector number — and this table says which PipGlyph frame reproduces
// it (`exact`), which one comes nearest and why (`nearest`), or that PipGlyph
// has no frame for it (`unsupported`, with the nearest one to offer).
//
// One ORDERED rule table; the first rule whose match holds wins. The order
// is the TODO's: 1.19's substitutes and for-good refusals, 1.17's borderless
// families, the rest of 1.19 (Japan showcase, old tokens), 1.23's 2015-frame
// tokens (Roles, other token types, the M20 design), the rest of 1.19
// (full-art basics, textless), the look-alikes (ZNR showcase, Expeditions),
// then 1.4's general
// signatures (pinned showcase runs, Future Sight, extended art, Nyx, coloured
// artifacts on the old frames, layout kinds, and each border era with its
// anatomy gaps).
//
// Static: `exact` means a template reproduces the signature. Whether that
// template is VERIFIED in the card's colour is the creator's question
// (withVerification in lib/creator/frame-resolve.ts); an unverified frame
// is never exact to a user.
//
// Pure and client-safe: a type-only import of ScryfallCard, no `server-only`.
// The facts that need the importer's type-line and colour rules
// (PrintingFacts) come from lib/scryfall/import-mapper.ts, which owns them.
// ---------------------------------------------------------------------------

export type FrameMatchStatus = "exact" | "nearest" | "unsupported";

/** What the importer knows about THIS printing's frame (ScryfallImportPatch
 *  .frame_match). */
export type FrameMatch = {
  status: FrameMatchStatus;
  /** The PipGlyph frame that reproduces the printing (exact), or the nearest
   *  one (nearest / unsupported). */
  template: FrameTemplate;
  /** Copy naming what the printing IS ("Bloomburrow anime showcase"). */
  exactLabel: string;
  /** Why it is not exact, in copy; null when exact. */
  reason: string | null;
  /** The signature id of the rule that matched (FRAME_SIGNATURE_KEYS). */
  signature: string;
  /** Where the import lands instead of `template`: a bordered frame when the
   *  matched frame's art reaches the card edge and Scryfall only has the
   *  window-cropped art (1.18's owner decision), or the kind's standard when
   *  PipGlyph's frame can't dress this kind of card yet. */
  landOn?: FrameTemplate;
  /** Not a playable card (a double-faced substitute): refuse the import. */
  reject?: true;
  /** PipGlyph will never build this frame (artist-lettered posters, The
   *  Zeta Set's frameless cards). */
  forGood?: true;
  /** The TODO item that would make this exact ("4.35", "4.6", …). */
  blockedBy?: string;
  /** The frame the registry names instead once it is verified in the
   *  card's colour: a 2003-frame textless promo names the 2003 frame while
   *  the textless frame isn't verified (owner decision A9, 2026-09-29).
   *  withVerification (lib/creator/frame-resolve.ts) swaps it in. */
  onceVerified?: FrameTemplate;
  /** What the match says once `onceVerified` takes over, when that differs
   *  from the answer before it: the M20 token design (TODO 1.23 / 4.48) is
   *  `nearest` on the 2014–19 arch until its own template is verified in the
   *  card's colour, then `exact` on it — or `nearest` for a gap the full-art
   *  template doesn't draw either (the crown, two colours, the Nyx dress),
   *  its reason, item and gaps (C1 applies: it is the printing's own frame
   *  by then). withVerification applies it with the swap. Absent: the
   *  swap keeps the status, reason and item (a 2003-frame textless promo,
   *  A9: nearest either way). */
  onceVerifiedMatch?: {
    status: FrameMatchStatus;
    reason: string | null;
    blockedBy?: string;
    gaps?: readonly FrameGap[];
  };
  /** The frame the import LANDS on instead once it is verified in the card's
   *  colour, the match still naming the printing's own frame (`template`)
   *  and still `nearest`: a borderless or extended-art Vehicle prints the
   *  brown plate on a dress PipGlyph has no Vehicle plate for, and lands on
   *  the silver artifact frame until the bordered Vehicle frame is verified
   *  in its colour, then on that (TODO 4.5c, owner 2026-10-12, round 48).
   *  Only ever a stand-in landing's replacement: withVerification
   *  (lib/creator/frame-resolve.ts) leaves a printing on its OWN frame where
   *  that one is verified in the colour and its art fits it. `reason` is
   *  what the match says after the swap — null keeps the reason it had (a
   *  gap named before the plate: the nickname line). Where the match names
   *  a frame once verified that would be EXACT (`onceVerified` +
   *  `onceVerifiedMatch` exact: the extended-art Vehicle frames, TODO 4.5f)
   *  the stand-in waits only for that frame's tick, so the swapped match is
   *  marked `unverified` (the request log's "Not yet verified", never
   *  "Missing frames"). `overOwnFrame`: the
   *  landing replaces the printing's own frame too, verified or not — the
   *  station frame's stand-in (TODO 4.27a step 2, owner Round 66): the
   *  extended-art frame draws a Spacecraft's tiers as plain lines, so a
   *  verified `extendedart` is no landing for one. */
  landOnOnceVerified?: { template: FrameTemplate; reason: string | null; overOwnFrame?: true };
  /** The frame named once verified when `onceVerified` itself isn't yet,
   *  with what the match is there (TODO 4.51): an M20+ Nyx token names the
   *  Nyx dress of its full-art template; until that dress is verified in
   *  the card's colour the plain full-art template stands in where IT is —
   *  nearest, the starfield its gap — as it did before the dress existed.
   *  withVerification applies it only when `onceVerified` isn't verified.
   *  `waits`: the frame named once verified is BUILT and only waits for its
   *  tick (the Universes Beyond Vehicle's fallback, TODO 4.25 follow-up — a
   *  rule's own `Outcome.onceVerifiedFallback`): the stand-in's answer says
   *  that frame isn't verified in the colour yet and is marked `unverified`
   *  (the request log's "Not yet verified", never "Missing frames"). The
   *  Nyx token's derived fallback has no `waits`: its answer is the gap's. */
  onceVerifiedFallback?: {
    template: FrameTemplate;
    match: NonNullable<FrameMatch["onceVerifiedMatch"]>;
    waits?: true;
  };
  /** Set by withVerification only: the registry answered `exact`, but that
   *  frame isn't verified in the card's colour yet, so the match was
   *  downgraded to `nearest`. The frame request log files it under "Not yet
   *  verified" instead of "Missing frames" (TODO 1.6, owner decision D1
   *  2026-09-29). Never set by a registry rule. */
  unverified?: true;
  /** Every anatomy gap of the printing — a piece PipGlyph doesn't draw yet
   *  (the legendary crown, a colour indicator, the Vehicle plate, …) — most
   *  visible first: the first names `reason`. Absent when the rule that
   *  matched has none. The import dialog reads it to skip its frame chooser
   *  when the only gaps are details no PipGlyph frame draws (owner decision
   *  C1, 2026-09-29). */
  gaps?: readonly FrameGap[];
};

/** The facts the registry reads that need the importer's own rules — the
 *  kind (kindFromScryfall), the front face's type words and its frame
 *  colours (frontFaceColors). Built by printingFacts in
 *  lib/scryfall/import-mapper.ts. */
export type PrintingFacts = {
  /** The derived kind; undefined when the type line has no card type
   *  PipGlyph makes (an Emblem, a Plane, a Scheme). */
  kind: CardKind | undefined;
  /** Every card-type word on the front face's type line. */
  cardTypes: ReadonlySet<CardType>;
  /** The front face's supertype words ("Legendary", "Basic", "Snow"). */
  supertypes: ReadonlySet<string>;
  /** The front face's subtypes ("Plains", "Vehicle", "Room"). */
  subtypes: readonly string[];
  /** The front face is ONE basic land (isSingleBasicLand). */
  singleBasic: boolean;
  /** The front face's frame colours as WUBRG letters (frontFaceColors). */
  colors: readonly string[];
  /** The front face prints a colour-indicator dot. */
  colorIndicator: boolean;
  /** The second face is an Omen (Tarkir: Dragonstorm, layout "adventure"). */
  omen: boolean;
  /** The second face's card type (the back of a transform / modal printing,
   *  the second half of a two-part layout), or undefined with one face. */
  backType: CardType | undefined;
  /** The second face's subtypes ("Vehicle" on a BOT back). */
  backSubtypes: readonly string[];
  /** Where a transform / modal printing lands (TODO 5.4, the mapper's
   *  dfcImportOf): the bodies each face wears, or what blocks the landing;
   *  null for any other layout. */
  dfc: DfcImportFacts | null;
  /** A Room read as the registry read it BEFORE the Room frame (TODO 4.27):
   *  an unmodelled layout — the `layout` gap ("PipGlyph has no Room layout
   *  yet"), the borderless ones `borderless/layout`. Only the mapper's
   *  record of main's import sets it (frameMatchFromScryfall's
   *  `roomAsBefore`: ScryfallImportPatch.printed_room_fallback), so a Room
   *  short of the frame imports exactly as before it. */
  roomBeforeFrame?: true;
  /** A DUNGEON printing's Oracle text as its import stores it (TODO 4.86
   *  PR 3; whole since PR 4 — Undercity's entry line included, drawn on the
   *  stone above the map): `drawable` — it makes a map the card draws (the
   *  save's dungeonTextError); absent with no Oracle text to judge;
   *  `knownTone` — PipGlyph knows the stone it is printed in (the mapper's
   *  DUNGEON_PRINTED_TONES: the four official dungeons). Absent on any
   *  other card. */
  dungeon?: { drawable?: boolean; knownTone: boolean };
};

// ---------------------------------------------------------------------------
// Set lists and runs, each checked on Scryfall (searches 2026-09-28, and the
// borderless / full-art surveys of 2026-09-25/26).
// ---------------------------------------------------------------------------

/** Sets whose black-bordered full-art basics print the 2022 design — a
 *  title bar, then "Basic Land — Plains" with the symbol in a disc at its
 *  left end (frames plan 4.39's list, checked by eye; pinned by set, never
 *  by date: SPM and SOS (2025–26) print the plain bar, 4.41). ONE and MOM
 *  (2023) print an older bar geometry and resolve `nearest`. */
export const FULL_ART_BASIC_2022_SETS: ReadonlySet<string> = new Set([
  "one", "mom", "ltr", "woe", "mkm", "otj", "mh3", "acr", "pip", "blb", "dsk",
  "fdn", "dft", "tdm", "fin", "fic", "tla", "ecl", "tmt", "msh", "hob", "p23",
  "pl24", "pl25", "pl26", "pss4", "slp",
]);

/** The 2023 printings of the 2022 design, with an older bar geometry
 *  (bars 6–13 px off, colours up to 43 levels: the 4.39 print review). */
const FULL_ART_BASIC_OLDER_BARS = ["one", "mom"] as const;

/** Zendikar-style split type bar with a centred medallion (4.40), by look —
 *  each checked on every printing (Scryfall PNGs, 2026-10-14):
 *  the stone ring (`m15fullartlandzen`'s own: 52 printings), */
const SPLIT_BAR_STONE_BASIC_SETS = ["bfz", "ogw", "akh", "hou", "znr"] as const;
/** …the same design on MH1's snow basics, "Basic Snow Land" (MH1 #250–254):
 *  the stone ring's own bars — measured 2026-11-30 (the tone pass's method)
 *  within 8 levels a channel of `m15fullartlandzen`'s masters on the title
 *  and type bars of every colour (the white type bar's blue 16 under), and
 *  closer to them than BFZ's own printings; the geometry within 1–3 px, as
 *  AKH / HOU print it. Card Conjurer's 'Fullart Snow Basics' is NOT this
 *  look (a snow field round the window where MH1 prints the stone, frosted
 *  bars 30–55 levels lighter on U / B / G). */
const SPLIT_BAR_SNOW_BASIC_SETS = ["mh1"] as const;
/** …the white ring round the art, no stone (`m15fullartlandsnc`'s own: SNC
 *  #272–281), */
const SPLIT_BAR_RING_BASIC_SETS = ["snc"] as const;
/** …BRO's (#278–287): the art to the black border with no ring and the bars
 *  ~80 px lower, */
const SPLIT_BAR_BRO_BASIC_SETS = ["bro"] as const;
/** …and Innistrad's dark "Eternal Night" bars on the ring's shape (MID
 *  #268–277, VOW #268–277 and #408–412). */
const SPLIT_BAR_DARK_BASIC_SETS = ["mid", "vow"] as const;
/** The same design on the 2003 frame (4.40 on 4.43's border). */
const SPLIT_BAR_BASIC_2003_SETS = ["zen", "j14"] as const;
/** A title bar and a plain "Basic Land — Plains" bar, no symbol (4.41;
 *  `m15fullartlandthb`'s own: 31 printings). */
const PLAIN_BAR_BASIC_SETS = ["thb", "2xm", "dmu", "spm", "sos", "plg25"] as const;
/** Per-set full-art basic designs (4.11). */
const PER_SET_BASIC_SETS = ["ugl", "unh", "und", "neo", "lci"] as const;
/** The Universes Beyond full-art basics, by printing (`m15fullartlandub`'s
 *  own: 87, each read 2026-11-30): every LTR, PIP, ACR, FIN, FIC and REX
 *  full-art basic the triangle stamps, and the Secret Lair's that print the
 *  disc — SLD #795★ (a Wastes) and #1939–1943. An ALLOW-list: a Secret Lair
 *  drop not read yet keeps the generic rule's nearest landing until it is
 *  read (#448–452, #704–706 and #1088–1092 print no disc). */
const UB_BASIC_SETS = ["ltr", "pip", "acr", "fin", "fic", "rex"] as const;
const UB_BASIC_SLD_RUNS: Readonly<Record<string, readonly Range[]>> = {
  sld: [[795, 795], [1939, 1943]],
};
/** The Secret Lair Universes Beyond basics that print the Universes Beyond
 *  bars with NO symbol disc (2022: SLD #448–452, #704–706 the Wastes,
 *  #1088–1092 — 13 printings, checked by eye 2026-11-30): not the
 *  'Fullart Basics (Universes Beyond)' design. */
const UB_NO_DISC_BASIC_RUNS: Readonly<Record<string, readonly Range[]>> = {
  sld: [[448, 452], [704, 706], [1088, 1092]],
};
/** The 2022 design with SNOW-covered bars and disc — frosted white, tinted
 *  by the colour (SLD #1473–1477 and their ★, 2023; MH3 #309 Snow-Covered
 *  Wastes, 2024: 11 printings, checked by eye 2026-11-30). Card Conjurer's
 *  'Fullart Snow Basics' carries the same frost (its title bars within 5
 *  levels of SLD's on w, u, b and g) but on the Zendikar geometry — a
 *  medallion, not the 2022 design's disc — so no pack draws them. */
const SNOW_2022_BASIC_RUNS: Readonly<Record<string, readonly Range[]>> = {
  sld: [[1473, 1477]],
  mh3: [[309, 309]],
};

/** The day Core Set 2020 was released. Tokens printed from then on wear the
 *  full-art token design (frames plan 4.48); the `frame: 2015` tokens before
 *  it (M15 2014-07-18 → MH1 2019-05-30) wear the 2014–19 arch that
 *  `m15token` draws (TODO 1.23). Scryfall has no field for the design:
 *  `full_art` is set on 57 of the 58 vanilla tokens of M20's first year but
 *  on only 4 token printings in all of 2024, so the date decides. */
export const M20_TOKEN_DESIGN_FROM = "2019-07-12";

/** The List (`plst`) reprints tokens and emblems under their original set's
 *  collector prefix ("TXLN-10") in that set's design, while its
 *  `released_at` is The List's own. These are the prefix sets released
 *  before M20: 11 sets, 22 of The List's 71 token and emblem printings
 *  (Scryfall 2026-09-28). tests/unit/scryfall/fixtures/
 *  plst-token-prefixes.json holds the list to Scryfall's release dates. */
export const PLST_PRE_M20_PREFIX_SETS: ReadonlySet<string> = new Set([
  "takh", "tbng", "tc17", "tgrn", "tisd", "tnph", "tori", "tshm", "tsoi", "tuma", "txln",
]);

/** True when a printing wears the design M20 introduced (TODO 1.23): released
 *  on or after 2019-07-12, or a `plst` reprint whose collector prefix names a
 *  set that isn't one of PLST_PRE_M20_PREFIX_SETS (plst TKHM-19 yes, plst
 *  TXLN-10 no). A printing with no release date (an older cached payload)
 *  isn't: it keeps the answer it had. Emblems follow the same rule (4.52). */
export function isM20DesignPrinting(
  card: Pick<ScryfallCard, "set" | "collector_number" | "released_at">,
): boolean {
  if ((card.set ?? "").trim().toLowerCase() === "plst") {
    const prefix = /^([a-z0-9]+)-/i.exec((card.collector_number ?? "").trim())?.[1];
    if (prefix) return !PLST_PRE_M20_PREFIX_SETS.has(prefix.toLowerCase());
  }
  const released = (card.released_at ?? "").trim();
  return released !== "" && released >= M20_TOKEN_DESIGN_FROM;
}

/** Nyx tokens Scryfall doesn't flag with the `enchantment` frame effect
 *  (frames plan 4.51, checked by eye 2026-09-29): Glimmer TDSK #4, Horror
 *  TDSK #10 and Shrine SLD #1835 print the starfield in their name pill. */
const NYX_TOKEN_PINS: Readonly<Record<string, readonly string[]>> = {
  tdsk: ["4", "10"],
  sld: ["1835"],
};

/** Nyx printings whose frame is their own, not the starfield of their
 *  colour key (the "nyx-own-frame" gap; owner decision 4, Round 56):
 *  Faceless One, CLB #1 — a tan frame on a colourless card. */
export const NYX_OWN_FRAME_PINS: Readonly<Record<string, readonly string[]>> = {
  clb: ["1"],
};

/** The 2014–19 arch tokens that print the TALL text box — the type pill at
 *  ~56–62 %H over a box twice the regular one's, not m15tokentext's pill at
 *  67–73.5 %H (TODO 4.55: no Card Conjurer source, P3 by the 1.6 log).
 *  Scryfall has no field for the box height and text length doesn't tell
 *  (the SOI Clue's 39 characters print tall), so they are pinned: every
 *  black-bordered pre-M20 arch token with rules text (316 printings, the
 *  List's pre-M20 prefixes included; Scryfall 2026-09-29) measured against
 *  m15tokentext's master — the regular box within 12 px, these 21 about
 *  238 px higher — and checked by eye. */
export const TALL_BOX_TOKEN_PINS: Readonly<Record<string, readonly string[]>> = {
  takh: ["1", "5", "6", "12", "15"],
  thou: ["2", "3", "4", "6"],
  tc18: ["4", "10", "19"],
  tsoi: ["11", "12", "13", "14", "15", "16"],
  tdom: ["7"],
  trix: ["1"],
  tust: ["18"],
};

/** What each pinned tall-box printing wears on the tall box (TODO 4.55,
 *  measured 2026-10-18): the template — the artifact dress for the Clues —
 *  and the colour key. Read by the request log (legacyTallBoxAnswered): a
 *  row logged as `era/2015+tall-box` before 4.55 is answered once the tall
 *  box is verified in every colour its set's pins print. A unit test holds
 *  it to TALL_BOX_TOKEN_PINS key for key. */
export const TALL_BOX_TOKEN_PIN_COMBOS: Readonly<Record<string, Readonly<Record<string, readonly [FrameTemplate, string]>>>> = {
  takh: { "1": ["m15tokentall", "w"], "5": ["m15tokentall", "w"], "6": ["m15tokentall", "w"], "12": ["m15tokentall", "w"], "15": ["m15tokentall", "w"] },
  thou: { "2": ["m15tokentall", "b"], "3": ["m15tokentall", "b"], "4": ["m15tokentall", "b"], "6": ["m15tokentall", "b"] },
  tc18: { "4": ["m15tokentall", "w"], "10": ["m15tokentall", "r"], "19": ["m15tokenartifacttall", "c"] },
  tsoi: Object.fromEntries(["11", "12", "13", "14", "15", "16"].map((n) => [n, ["m15tokenartifacttall", "c"] as const])),
  tdom: { "7": ["m15tokentall", "b"] },
  trix: { "1": ["m15tokentall", "r"] },
  tust: { "18": ["m15tokenartifacttall", "c"] },
};

/** Whether a request-log row logged as `era/2015+tall-box` (before TODO 4.55
 *  drew the tall box) is answered today: its set's pinned printings import
 *  EXACT on the tall box — the tall box is verified in every colour (and
 *  dress) that set's pins print. Rows are per signature and set, so the
 *  set's combos decide (TC18: white, red and the Clue's colourless artifact
 *  dress). Any other signature, or a set with no pin: false. */
export function legacyTallBoxAnswered(signature: string, setCode: string | null | undefined, verifiedKeys: ReadonlySet<string>): boolean {
  if (signature !== "era/2015+tall-box" || !setCode) return false;
  const pins = TALL_BOX_TOKEN_PIN_COMBOS[setCode.toLowerCase()];
  if (!pins) return false;
  return Object.values(pins).every(([template, colour]) => verifiedKeys.has(`${template}/${colour}`));
}

/** Borderless nonbasic lands that print the SPELLS' look — the colour's
 *  title bar over a DARK type bar and text box, m15borderless's master —
 *  not the tinted type bar and box of 4.34's m15borderlessland. Scryfall
 *  can't tell the two apart (both carry `inverted`), so they are pinned:
 *  every borderless nonbasic land the registry resolved `exact` (117
 *  printings, Scryfall 2026-09-29) was read against its print by eye (31
 *  are dark), plus the two-colour runs of the sets that print the dark look
 *  throughout (ACR, WOE: a grey title bar over a dark type bar and box —
 *  re-read on 2026-10-06 for 4.56, type-bar luminance 16–70 against the
 *  title bar's 103–157). FRA #397–401 left this list with 4.56: their type
 *  bar is the title bar's grey and only the box is dark
 *  (BORDERLESS_LAND_SHADOW_BOX_PINS). Not pinned: the crowned and
 *  nicknamed LTC / LTR / HOC lands, most of them dark too — their crown and
 *  nickname gaps already make them `nearest` (4.6 / 6.3 re-check them). */
export const BORDERLESS_LAND_DARK_PINS: Readonly<Record<string, readonly string[]>> = {
  acr: ["111", "112", "114", "115", "116"],
  eoe: ["316"],
  fic: ["462"],
  fra: ["379"],
  hob: ["207"],
  hoc: ["8", "97"],
  lci: ["410a", "410b", "410c", "410d", "410e", "410f"],
  pmei: ["2026-13"],
  sld: ["914", "917", "1994", "2310", "2626", "2652", "2699", "2818", "7063", "7064", "7067", "7097", "7104"],
  tdm: ["393", "394", "395", "396", "397"],
  woe: ["303", "304", "305", "306", "307"],
};

/** Borderless nonbasic lands that print a third look: the colour's title
 *  bar and TINTED text box of 4.34's m15borderlessland, but a DARK type bar
 *  between them (a black gradient under the colour's pinline). Found by the
 *  second skeptic pass (2026-09-29), reading the title, type and box bands
 *  of every `exact` borderless nonbasic land side by side: Roiling Canopy
 *  FRA #380, Theorist's Sanctum FRA #381 (both had been references), Path
 *  of Ancestry SLD #250, Command Tower SLD #1989, Mystic Sanctuary SLD
 *  #2143 and the bonus Rogue's Passage SLD #7112. Pinned like the others:
 *  Scryfall carries `inverted` on all three looks. */
export const BORDERLESS_LAND_DARK_TYPE_BAR_PINS: Readonly<Record<string, readonly string[]>> = {
  fra: ["380", "381"],
  sld: ["250", "1989", "2143", "7112"],
};

/** Borderless nonbasic lands that print the SHORT text box (4.37's short
 *  and mid boxes: the type bar at ~70 %H, not 56 %H) among the ones the
 *  registry resolved `exact` (checked by eye, 2026-09-29): the SNC triomes
 *  and SLD #469–472 — and, since the two-colour gap closed (TODO 4.56,
 *  read by eye and measured 2026-10-06: the type bar's top ring about 1459
 *  of 2100 px down, the regular box's at 1175), the 25 two-colour ones:
 *  Unfinity's shock lands (#277–286 and their galaxy-foil twins #528–537,
 *  which print dark bars too) and the Secret Lair check lands SLD #456–460. */
export const BORDERLESS_LAND_SHORT_BOX_PINS: Readonly<Record<string, readonly string[]>> = {
  snc: ["291", "292", "293", "294", "295"],
  sld: ["456", "457", "458", "459", "460", "469", "470", "471", "472"],
  unf: [
    "277", "278", "279", "280", "281", "282", "283", "284", "285", "286",
    "528", "529", "530", "531", "532", "533", "534", "535", "536", "537",
  ],
};

/** Borderless nonbasic lands that print a FOURTH look, 2025's: the title
 *  and type bars of the land (grey on a two-colour land), the split pinline
 *  — and a SEE-THROUGH text box with a dark shadow behind the text (a soft
 *  glow in the frame's colours at its rim, a smoky centre), where 4.34's
 *  master and 4.56's pair masters draw a flat tinted box. Found reading
 *  the title, type and box bands of all 192 two-colour borderless nonbasic
 *  lands side by side before the two-colour gap closed (TODO 4.56, Scryfall
 *  2026-10-06): every two-colour run released from Tarkir: Dragonstorm's
 *  Special Guests on — the SPG fetch lands #109–118, the ECL shock lands
 *  #347–351, SOS #301–305, MSH #380–384, the Secret Lair SLD #2440 — and
 *  FRA #397–401, pinned as "dark" until 4.56 (their type bar is the title
 *  bar's grey: luminance 104–150 on the 31, where ACR and WOE's dark type
 *  bars read 16–70). The box's centre reads half as bright as its edges on
 *  them (median 0.5; luminance 12–45 on SPG, ECL, SOS and FRA) against as
 *  bright (1.1; 48–128) on the 119 that print the flat tinted box. No
 *  Scryfall field tells the looks apart (`inverted` on all of them). Two
 *  prints on a SINGLE master — both five-colour lands on the gold `m` —
 *  wear the same box and still resolve exact, the owner's call:
 *  Multiversal Passage SPM #206 and Avengers Tower MSH #334, `m`'s second
 *  reference (4.37; the only exact ones among the 87 printings on this
 *  rule released since 2025-04 beside FIN #355, which prints the flat
 *  box). The four lists are held to a census fixture
 *  (tests/unit/scryfall/borderless-land-census.test.ts): a pin added or
 *  removed here changes it. */
export const BORDERLESS_LAND_SHADOW_BOX_PINS: Readonly<Record<string, readonly string[]>> = {
  ecl: ["347", "348", "349", "350", "351"],
  fra: ["397", "398", "399", "400", "401"],
  msh: ["380", "381", "382", "383", "384"],
  sld: ["2440"],
  sos: ["301", "302", "303", "304", "305"],
  spg: ["109", "110", "111", "112", "113", "114", "115", "116", "117", "118"],
};

/** Posters Scryfall doesn't flag `poster`: The Lonely Mountain HOB #284 is
 *  the surge-foil twin of HOB #248's artist-lettered book cover (checked by
 *  eye 2026-09-29), which carries the promo type. */
const UNFLAGGED_POSTER_PINS: Readonly<Record<string, readonly string[]>> = {
  hob: ["284"],
};

/** The borderless printings that are ONE-OFF DESIGNS (owner decision
 *  2026-12-01, #845): Secret Lair drops, Marvel's comic-book covers and a
 *  serialized card, each a design of its own on no frame PipGlyph draws or
 *  will make — Scryfall flags them neither `poster` nor `showcase`, and
 *  none `inverted`, so until this pin the registry read them as the light
 *  text box (`light-box`, or the nickname gap before it). Read by eye on
 *  the Scryfall scans, 2026-11-30 (every borderless, non-`inverted`,
 *  one-faced printing the `light-box` gap held, TODO 4.37):
 *    • LTR #0 The One Ring (the serialized Elvish card);
 *    • MSH #389–401 — the Marvel comic-book covers;
 *    • SLC #56–114 — the Secret Lair Countdown comic, poster and
 *      text-on-art drops;
 *    • SLD — Arcane Signet's sketch,
 *      the TMNT club (#2368–2376), the black-and-white sketch run
 *      (#2562–2571), Garfield (#2663–2672, #7164 / #7165), the treefolk
 *      drop (#2763–2767), Stardew Valley (#2801–2807, #923, #7188 / #7189),
 *      the Japanese text-on-art bonus cards (#7023–7026) and the parchment
 *      Slip Out the Back (#7115).
 *  They import where they always did — the borderless frame named, the
 *  bordered frame landed on (1.18) — under an honest name. FRC #2 is not
 *  here: it prints the dark box (UNFLAGGED_DARK_BOX_PINS); nor are the
 *  Zndrsplt / Okaun thick cards, which are textless
 *  (BORDERLESS_TEXTLESS_UNFLAGGED_PINS). */
export const BORDERLESS_ONE_OFF_PINS: Readonly<Record<string, readonly string[]>> = {
  ltr: ["0"],
  msh: ["389", "393", "395", "396", "397", "398", "400", "401"],
  slc: ["56", "57", "70", "73", "75", "78", "83", "87", "88", "101", "104", "106", "109", "114"],
  sld: [
    "820", "820★", "923",
    "2368", "2369", "2370", "2371", "2372", "2373", "2374", "2375", "2376",
    "2562", "2563", "2564", "2565", "2566", "2567", "2568", "2569", "2570", "2571",
    "2663", "2664", "2665", "2666", "2667", "2668", "2669", "2670", "2671", "2672",
    "2763", "2764", "2765", "2766", "2767",
    "2801", "2802", "2803", "2804", "2805", "2806", "2807",
    "7023", "7025", "7026", "7115", "7164", "7165", "7188", "7189",
  ],
};

/** Borderless printings that print NO type bar and NO text box — the
 *  textless borderless look (TODO 4.35) — though Scryfall doesn't flag them
 *  `textless` (read by eye, 2026-11-30, TODO 4.37): SLD #379★ Zndrsplt, Eye
 *  of Wisdom and #380★ Okaun, Eye of Chaos, the reversible thick cards — the
 *  dark borderless title bar and the P/T plate over the art, nothing else.
 *  `borderless/textless/unflagged` names the textless frame for them and
 *  keeps the landing they always had. */
export const BORDERLESS_TEXTLESS_UNFLAGGED_PINS: Readonly<Record<string, readonly string[]>> = {
  sld: ["379★", "380★"],
};

/** Borderless printings that print the DARK box though Scryfall doesn't
 *  flag them `inverted` (read by eye, 2026-11-30, TODO 4.37): FRC #2 Nissa,
 *  Leyline Tamer — the dark translucent box with white ink, the borderless
 *  frame's own look. The `light-box` gap holds on none of them. */
export const UNFLAGGED_DARK_BOX_PINS: Readonly<Record<string, readonly string[]>> = {
  frc: ["2"],
};

/** The one-faced borderless spells that print a LIGHT type bar and text box
 *  with dark ink (TODO 4.37; read by eye on every borderless, non-`inverted`
 *  one-faced spell Scryfall lists, 2026-11-30 — the 84 the `light-box` gap
 *  held: the rest are one-off designs, comic covers and posters Scryfall
 *  doesn't flag, and FRC #2, a dark box): Secret Lair's 2026 run SLD #2387
 *  Duty Beyond Death (w), #2388 Spell Pierce (u), #2389 Zombify (b), #2390
 *  Abrade (r), #2391 Shared Roots (g) and its bonus card #7080 Return the
 *  Favor (r). They set the light box under the dark frame's coloured title
 *  bar (a white name), the type bar narrower and the box apart from it, the
 *  bottom bar with no fins — the borderless light box (`m15borderlesslight`,
 *  light from the title bar down on the dark frame's geometry) is the
 *  nearest frame PipGlyph draws, never exact. No Scryfall field tells them
 *  apart, so they are pinned. */
export const BORDERLESS_LIGHT_BOX_PINS: Readonly<Record<string, readonly string[]>> = {
  sld: ["2387", "2388", "2389", "2390", "2391", "7080"],
};

/** The mono-black borderless planeswalkers that print Card Conjurer's
 *  light black dress — light grey name and type bars with dark ink, the
 *  m15borderlesspw / m15borderlesspwtall `b` masters (4.33). Most black
 *  borderless walkers print dark bars with white ink instead (M21 #282, DMU
 *  #373, VOW #278, INR #322, FDN #359, FRA #303, 2X2 #333, WOE #297, SOS
 *  #282; checked by eye on the Scryfall scans 2026-09-29), and no Scryfall
 *  field tells them apart (`inverted` doesn't: FDN #359 and M21 #282 carry
 *  none), so the light ones are pinned and every other mono-black walker is
 *  the `dark-bars` gap. Every mono-black borderless walker's title ink was
 *  checked on the scans (2026-09-29): these six print dark ink on light
 *  bars. BLC #78 is NOT one — its dark bars print white ink over pale art,
 *  so they only look light. SLD #1593 is the nickname gap's either way. */
export const LIGHT_BLACK_WALKER_PINS: Readonly<Record<string, readonly string[]>> = {
  afr: ["284"],
  stx: ["276"],
  cmr: ["512"],
  med: ["RA3", "GR2"],
  sld: ["1593"],
};

/** Vehicles on the plain 2015 frame that do NOT print the brown plate with
 *  white digits (TODO 4.5c; owner 2026-10-12: the silver plate is not
 *  offered): Dominaria's Weatherlight — the bronze frame with a SILVER plate
 *  and dark digits, the one exception among the plain Vehicle prints read
 *  (KLD 2016 → 2026; DOM #237, its prerelease stamp and its List reprint
 *  are the same plate). They stay off `vehicle/2015`: the Vehicle frame is
 *  never "exact" for them, and the import lands where it did before the
 *  frame shipped (the artifact frame, `nearest`, the `vehicle` gap). */
export const SILVER_PLATE_VEHICLE_PINS: Readonly<Record<string, readonly string[]>> = {
  dom: ["237"],
  pdom: ["237s"],
  plst: ["DOM-237"],
};

/** Borderless planeswalkers outside mono-black that print the dark dress —
 *  dark name and type bars with white ink — with no `inverted` flag: the
 *  SDCC 2019 Nicol Bolas, Dragon-God (PS19 #207, gold rims). Found by a
 *  title- and type-bar luminance sweep of every borderless walker scan,
 *  checked by eye (4.33 skeptic, 2026-09-29). */
export const DARK_BAR_WALKER_PINS: Readonly<Record<string, readonly string[]>> = {
  ps19: ["207"],
};

/** Borderless planeswalkers whose PRINTED ability box is not the one their
 *  rows pick (walkerRowCount, TALL_WALKER_MIN_ROWS): Gideon Blackblade MED
 *  #WS2 sets its two statics in two rows on the tall box, Comet, Stellar
 *  Pup UNF #275 / #526 its die-roll table on the tall box, and Nicol Bolas,
 *  Dragon-God PS19 #207 four rows (a static + three abilities) on the
 *  regular one. The type-bar height of every borderless walker scan was
 *  checked against the pick (4.33 skeptic, 2026-09-29): 206 of the 210 the
 *  borderless/planeswalker rule matches print the box it picks; these four
 *  don't. The creator follows the rows (no pick to pin), so they are
 *  `nearest`, never a pinned box. */
export const WALKER_ROW_BOX_PINS: Readonly<Record<string, readonly string[]>> = {
  med: ["WS2"],
  // (…and #166 / #452, bordered: below.)
  unf: ["275", "526", "166", "452"],
  ps19: ["207"],
  // …and on the plain BORDERED 2015 frame (TODO 4.7's tall walker: the
  // type bar of all 999 black-bordered one-faced 2015-frame walker
  // printings read on Scryfall's scans, 2026-12-09 — every plain one prints
  // the box its rows pick but these): Gideon Blackblade sets its two
  // statics in two rows on the TALL box (WAR #13 and its Japanese-art
  // twin, the promos, SLD #503, RVR #20) — as its borderless MED #WS2
  // does — and Comet, Stellar Pup its die-roll table (UNF #166 / #452).
  war: ["13", "13★"],
  pwar: ["13p", "13s", "13s★"],
  sld: ["503"],
  rvr: ["20"],
};

/** Borderless planeswalkers that letter the card's name across the art in
 *  place of a name bar (Secret Lair: Tezzeret the Seeker SLD #1619, Nicol
 *  Bolas, Planeswalker SLD #1622) — no Scryfall field says so (no `poster`
 *  promo, no frame effect). */
export const LETTERED_NAME_WALKER_PINS: Readonly<Record<string, readonly string[]>> = {
  sld: ["1619", "1622"],
};

/** The double-faced frame marks (Phase 5). */
const DFC_EFFECTS = [
  "sunmoondfc",
  "compasslanddfc",
  "originpwdfc",
  "mooneldrazidfc",
  "waxingandwaningmoondfc",
  "fandfc",
  "upsidedowndfc",
  "convertdfc",
] as const;

/** Frame marks PipGlyph doesn't draw (4.7's marks). */
const MARK_EFFECTS = ["miracle", "companion", "lesson", "spree", "tombstone", "draft"] as const;

/** Layouts PipGlyph has no layout for yet; they import as a standard kind.
 *  (`prepare` left with TODO 4.27: its printings are the Prepare kind — but
 *  a TEXTLESS one, FRA #402 / SOS #306, keeps the creature kind on the
 *  textless frames, whose own gap names it, as on main.) */
const UNMODELLED_LAYOUTS = ["class", "case", "mutate", "meld", "host", "augment"] as const;
/** A leveler the leveler frame doesn't draw (TODO 4.5e; the `leveler` gap,
 *  4.5e's): the one non-creature leveler, the playtest land MB2 #620, which
 *  keeps its own kind. A creature leveler is the Leveler kind, a layout kind
 *  (LAYOUT_KINDS): `layout/2015`, `leveler/older`, `borderless/layout`. */
const UNDRAWN_LEVELER: Match = { layouts: ["leveler"], notKinds: ["leveler", "creature"] };
/** A creature leveler read as main read every leveler before the leveler
 *  frame (`levelerAsBefore`: the creature kind) — main's own record, the
 *  `layout` gap's (4.27, as main named it), which the remixes and the
 *  landing short of the frame replay (ScryfallImportPatch
 *  .printed_leveler_main). Never a printing's own match. */
const LEVELER_AS_BEFORE: Match = { layouts: ["leveler"], kinds: ["creature"] };
/** A prototype read as main read every prototype before the Prototype frame
 *  (`prototypeAsBefore`: the creature kind) — main's own record, the
 *  `layout` gap's (4.27, as main named it), which the remixes and the
 *  landing short of the frame replay (ScryfallImportPatch
 *  .printed_prototype_main). Never a printing's own match. (A prototype is
 *  the Prototype kind, a layout kind: `layout/2015`, `prototype/extended`.) */
const PROTOTYPE_AS_BEFORE: Match = { layouts: ["prototype"], kinds: ["creature"] };
// (Room left with TODO 4.27: its printings are the Room kind, on the Room
// frame.)
const UNMODELLED_SUBTYPES = ["Class", "Case"] as const;

/** The templates whose border isn't true yet, capped at `nearest` so
 *  verifying one can never make it exact:
 *   • a transparent outer ring plus an inset art slot that bakes a flat
 *     #101015 "border" (TODO 4.35): bloomanime (battle left the list with
 *     TODO 4.21b, and lotrscroll and tarkirdragon with TODO 4.11: their Card
 *     Conjurer masters have the printed black border — and tarkirghostfire
 *     with 4.11's layout v68: the ring MSE paints at render time is painted
 *     under its masters);
 *   • a transparent outer band at the bottom and lower sides, found by 7.7's
 *     edge contract (owner decision A8, 2026-09-29): avatar, bloomburrow
 *     (lotr left with TODO 4.11: Card Conjurer's 'Ring' masters are opaque
 *     to every edge — the frame field's design edges and the black border's
 *     shoulders; and tarkirdraconic with v68, its border painted the same
 *     way).
 *  Each is a known failure in lib/frames/edge-contract.ts; a test holds the
 *  two lists together, so fixing a master (and striking it from the known
 *  failures) lifts its cap here too. */
export const BORDER_PENDING_TEMPLATES: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>([
  // (bloomanime left with TODO 4.11 / 4.35's layout v70: one master in
  // print's look, its footer drawn, full-bleed art. None today.)
]);

/** Single colour masters whose border isn't true yet (owner decision A8).
 *  None today: expeditionland's black and green, where the black flood fill
 *  leaked through the MSE master's dark stone (4.35 (3)), left with TODO
 *  4.11 wave 1 — Card Conjurer's masters print the black border on every
 *  colour. */
export const BORDER_PENDING_COLOURS: ReadonlyMap<FrameTemplate, ReadonlySet<string>> = new Map<
  FrameTemplate,
  ReadonlySet<string>
>([]);

/** True when `template`'s border isn't true yet in this colour key. */
export function isBorderPending(template: FrameTemplate, colorKey: string): boolean {
  return (
    borderPending.templates.has(template) ||
    Boolean(borderPending.colours.get(template)?.has(colorKey))
  );
}

/** What isBorderPending reads: the two tables above, unless a test swaps
 *  them (setBorderPendingForTests). */
let borderPending: {
  templates: ReadonlySet<FrameTemplate>;
  colours: ReadonlyMap<FrameTemplate, ReadonlySet<string>>;
} = { templates: BORDER_PENDING_TEMPLATES, colours: BORDER_PENDING_COLOURS };

/** Tests only: cap these templates / colours as border-pending, so the cap's
 *  paths stay covered while both tables are empty (since the Bloomburrow
 *  anime's layout v70, TODO 4.11 / 4.35). Returns the restore function. */
export function setBorderPendingForTests(
  templates: Iterable<FrameTemplate>,
  colours: ReadonlyMap<FrameTemplate, ReadonlySet<string>> = new Map(),
): () => void {
  const before = borderPending;
  borderPending = { templates: new Set(templates), colours };
  return () => {
    borderPending = before;
  };
}

// ---------------------------------------------------------------------------
// Rule shape
// ---------------------------------------------------------------------------

type Range = readonly [number, number];

/** A declarative match. Every constraint given must hold. */
type Match = {
  /** `frame` in the list ("1993" | "1997" | "2003" | "2015" | "future"). */
  frames?: readonly string[];
  /** The SECOND face's page prints another colour than the card (TODO
   *  4.26's per-part colour; partColourDiffers): a hybrid spell's grey page,
   *  or a spell of other colours. */
  partColourDiffers?: boolean;
  /** `border_color` in the list. */
  borders?: readonly string[];
  effectsAll?: readonly string[];
  effectsAny?: readonly string[];
  effectsNone?: readonly string[];
  promosAny?: readonly string[];
  sets?: readonly string[];
  notSets?: readonly string[];
  setTypes?: readonly string[];
  /** Per-set collector ranges on the leading number; the set must be a key. */
  collectors?: Readonly<Record<string, readonly Range[]>>;
  /** Per-set exact collector numbers ("UGL-84" on The List). */
  collectorIds?: Readonly<Record<string, readonly string[]>>;
  /** …and the printings NOT among these. */
  notCollectorIds?: Readonly<Record<string, readonly string[]>>;
  /** A printing on The List (set `plst`) whose collector number names one
   *  of these sets as the card's SOURCE ("TMP-280" → TMP; listSourceOf). */
  listSources?: readonly string[];
  /** The front face's frame colours are exactly these WUBRG letters. */
  colorsExactly?: readonly string[];
  kinds?: readonly CardKind[];
  notKinds?: readonly CardKind[];
  /** The kind is undefined (no card type PipGlyph makes). */
  noKind?: true;
  typeWordsAny?: readonly CardType[];
  subtypesAny?: readonly string[];
  /** A Room read as before its frame (PrintingFacts.roomBeforeFrame). */
  roomBeforeFrame?: true;
  /** A dungeon printing whose Oracle rooms make a map the card draws
   *  (PrintingFacts.dungeon.drawable) — or, `false`, don't. */
  dungeonDrawable?: boolean;
  /** A dungeon printing whose printed stone PipGlyph knows
   *  (PrintingFacts.dungeon.knownTone) — or, `false`, doesn't. */
  dungeonKnownTone?: boolean;
  /** Scryfall's `keywords` holds one of these ("Station"), whatever the
   *  case. */
  keywordsAny?: readonly string[];
  layouts?: readonly string[];
  /** Scryfall's `security_stamp` is in the list ("triangle": the
   *  Universes Beyond stamp, TODO 4.25). */
  stamps?: readonly string[];
  /** `full_art`, or the `fullart` frame effect. */
  fullArt?: boolean;
  textless?: boolean;
  /** The printing wears the design M20 introduced (isM20DesignPrinting). */
  m20Design?: boolean;
  /** `released_at` is this day or later ("2021-01-01"); a printing with no
   *  date never matches. */
  releasedFrom?: string;
  /** `released_at` is BEFORE this day; a printing with no date never
   *  matches. */
  releasedBefore?: string;
  /** `type_line` is exactly "Card" (a double-faced substitute). */
  typeLineCard?: true;
  singleBasic?: boolean;
  flavorName?: true;
  colorIndicator?: true;
  omen?: true;
  colorCount?: { min?: number; max?: number };
  /** The front face's PRINTED ability rows (walkerRowCount: a loyalty
   *  ability is a row, a run of statics shares one) are at least `min` —
   *  the walker's tall box (TODO 4.7's tall walker). */
  walkerRows?: { min: number };
  /** The front face's cost is print's HYBRID dress (twoColorDressOf, TODO
   *  4.6.0): every coloured pip a two-colour hybrid, or a nonland with no
   *  coloured pip — `false` for any other (the gold-split dress). */
  hybridCost?: boolean;
  /** The second face's card type is in the list (a transform printing with
   *  a LAND back). */
  backTypes?: readonly CardType[];
  /** The second face carries one of these subtypes ("Vehicle"). */
  backSubtypesAny?: readonly string[];
  /** A transform / modal printing that does NOT land on the double-faced
   *  bodies for one of these reasons (PrintingFacts.dfc.blocked, TODO 5.4). */
  dfcBlocked?: readonly DfcImportBlock[];
  /** The look of the bodies the printing lands on (PrintingFacts.dfc.look,
   *  TODO 5.7): `bordered` also for a printing that isn't double-faced. */
  dfcLook?: "bordered" | "borderless";
  /** The kind the printing lands on as a double-faced card
   *  (PrintingFacts.dfc.kind): `saga` for a transforming Saga on the
   *  double-faced saga front (TODO 5.5 (b)). */
  dfcKinds?: readonly NonNullable<DfcImportFacts["kind"]>[];
  /** NOT a printing that lands on one of these BACK bodies (PrintingFacts.
   *  dfc.backBody, set only when nothing blocks the landing): a piece of
   *  the printing the back body draws itself (TODO 4.5d part B: the saga
   *  creature back's Nyx starfield). */
  notDfcBackBodies?: readonly FrameTemplate[];
  /** A printing that lands on one of these BACK bodies (PrintingFacts.dfc.
   *  backBody, nothing blocking the landing): FIN's summons on the saga
   *  creature back (TODO 4.5d part B). */
  dfcBackBodies?: readonly FrameTemplate[];
  anyOf?: readonly Match[];
  allOf?: readonly Match[];
  /** None of these holds (TODO 4.25: the Universes Beyond extended-art
   *  printings the frame doesn't draw — a Vehicle, a coloured artifact, a
   *  see-through colourless card). */
  noneOf?: readonly Match[];
};

/** A family of templates picked by kind (and dress). */
type Family = "m15" | "ub" | "borderless" | "modern" | "retro" | "retroreprint" | "alpha" | "future" | "futuretextless" | "futurereprint" | "textless" | "borderlesstextless" | "extended" | "ubextended" | "m20" | "dfc" | "station" | "tokentall" | "doublefeature";

type TemplateSpec = FrameTemplate | { family: Family };

type Text = string | ((ctx: Ctx) => string);

/** The TODO item that would make a match exact — a string, or a function of
 *  the frame the printing lands on where the item depends on it (the layout
 *  frames' two-colour gap: 4.26's per-part colour on split and aftermath,
 *  4.6f's dress on the rest). The request log resolves it by the logged
 *  row's template (lib/frames/frame-requests.ts signatureBlockedBy). */
export type BlockedBy = string | ((template: FrameTemplate | null) => string);

/** A gap's TODO item for this printing: the gap's own, but a GOLD or SILVER
 *  border's gap names that colour's own item, never the white border's 4.30
 *  — gold's TODO 4.69, silver's 4.78 (the frames it isn't drawn on yet:
 *  tokens, walkers, the other 2015 skins). A gold printing of the 1993
 *  FRAME names 4.30c (owner 2026-12-10): the Pro Tour Collector Set, the
 *  1993 frame's only gold, is printed on Fourth Edition's drawing — its gold
 *  comes with that drawing's masters, and 4.69's 1993 part is closed unbuilt
 *  (TODO 4.30c / 4.69; #902's follow-up). */
function gapItemFor(gap: GapKey | null | undefined, item: BlockedBy | undefined, ctx: Pick<Ctx, "border" | "frame">): BlockedBy | undefined {
  if (gap !== "border") return item;
  if (ctx.border === "gold") return ctx.frame === "1993" ? "4.30c" : "4.69";
  return ctx.border === "silver" ? "4.78" : item;
}

/** The `era/1993+border` gap's item, whatever the 1993 printing lands on
 *  (the rule's `withGaps` override: TODO 4.30c). */
const ERA_1993_BORDER_ITEM: BlockedBy = () => "4.30c";

/** `blockedBy` for the frame a match landed on. */
export function blockedByOn(item: BlockedBy | undefined, template: FrameTemplate | null): string | undefined {
  return typeof item === "function" ? item(template) : item;
}

type Outcome = {
  status: FrameMatchStatus;
  template: TemplateSpec;
  reason?: Text;
  reject?: true;
  forGood?: true;
  blockedBy?: BlockedBy;
  /** FrameMatch.landOn, named by the rule: where the import lands instead
   *  of `template` — a double-faced printing whose colourless face can't
   *  wear its body yet (5.11) is the body's frame, landing on the standard. */
  landOn?: TemplateSpec;
  /** FrameMatch.onceVerified: the frame named instead once verified. */
  onceVerified?: TemplateSpec;
  /** Once `onceVerified` takes over the match is `exact` on it — `nearest`
   *  only for a gap that frame doesn't draw either (FrameMatch
   *  .onceVerifiedMatch; the M20 token design, TODO 4.48). */
  exactOnceVerified?: true;
  /** What a match that stays NEAREST says once `onceVerified` takes over,
   *  where its reason and item differ on that frame (FrameMatch
   *  .onceVerifiedMatch, status `nearest`): the borderless textless spells
   *  (TODO 4.37) lack a type bar and a borderless edge on the textless
   *  promo frame (4.37's), and only their own design on the borderless
   *  textless frame (4.11's). */
  nearestOnceVerified?: { reason: Text; blockedBy?: BlockedBy };
  /** FrameMatch.onceVerifiedFallback, named by the rule: while `onceVerified`
   *  isn't verified in the card's colour, the frame `family` picks stands in
   *  where IT is — nearest, with the first of `gaps` that holds there (the
   *  futureshifted frame's 2024 redrawing, TODO 4.15d: until
   *  `futurereprint` is verified a 2024 printing lands where main landed it,
   *  the 2007 `future`, nearest with the `future-redrawn` reason). */
  fallbackOnceVerified?: { family: Family; gaps: readonly GapKey[] };
  /** FrameMatch.onceVerifiedFallback, named by the rule: the frame that
   *  stands in for `onceVerified` while that one isn't verified in the
   *  card's colour and this one is — judged by the rule's
   *  `gapsOnceVerified` there (the first that holds says why it is
   *  `nearest`). The Universes Beyond Vehicle (TODO 4.25 follow-up): the
   *  Vehicle frame, where the import landed before the dress existed. (The
   *  M20+ Nyx token's plain twin is derived, TODO 4.51.) */
  onceVerifiedFallback?: FrameTemplate;
  /** FrameMatch.landOnOnceVerified: the frame the import lands on once it is
   *  verified, for the printings `match` holds on — `template` stays the
   *  printing's own frame and the status its own. A match whose reason is
   *  `gap`'s (the piece that landing draws) says `reason` after the swap;
   *  one a gap before it named keeps its reason. `answersRows`: the
   *  printing's own dress exists, as a creator pick that is never an
   *  import's landing (an edge-to-edge frame, 1.18: the borderless
   *  Spacecraft) — so a request row of `gap` logged on this landing, which
   *  draws the piece, is answered (signatureDrawnOn). */
  landOnOnceVerified?: { template: FrameTemplate; match: Match; gap: GapKey; reason: Text; overOwnFrame?: true; answersRows?: true };
};

type Rule = {
  /** Stable signature id ('borderless/standard/dark'). */
  key: string;
  /** Copy naming what the printing is. */
  exactLabel: Text;
  match: Match;
  outcome: Outcome;
  /** A gap rule's gaps (withGaps): its own first — it holds when the rule
   *  matches — then the base's later ones, which may hold too. */
  gaps?: readonly GapKey[];
  /** The same list on a gap rule whose `nearest` base becomes exact once its
   *  `onceVerified` frame is verified (Outcome.exactOnceVerified): the gaps
   *  the match records after the swap. */
  gapsOnceVerified?: readonly GapKey[];
  /** The item a gap waits on for this family's frames, where it isn't the
   *  gap's own (withGaps' `blockedByOverride`: the token crown is 4.48's pill
   *  crown, not 4.6f; the layout frames' two-colour gap follows the frame
   *  the printing lands on) — named after the swap too. */
  gapBlockedBy?: Partial<Record<GapKey, BlockedBy>>;
  /** Pieces the landing does NOT draw although the frame the match names
   *  does (gapDrawnBy reads that frame alone): a double-faced landing whose
   *  BACK body lacks them — the saga creature back has no pair masters, so a
   *  two-colour summon's back wears gold (TODO 4.5d part B); or a stand-in
   *  that draws them while the frame named once verified doesn't — the M15
   *  standard for a two-colour textless promo, whose textless frame wears
   *  gold (TODO 4.42). */
  undrawnGaps?: readonly GapKey[];
};

type Ctx = {
  card: ScryfallCard;
  facts: PrintingFacts;
  frame: string;
  border: string;
  set: string;
  setType: string;
  effects: ReadonlySet<string>;
  promos: ReadonlySet<string>;
  collector: string;
  collectorNumber: number | null;
  fullArt: boolean;
  m20Design: boolean;
};

const lower = (list: readonly string[] | null | undefined) =>
  new Set((list ?? []).map((value) => value.toLowerCase()));

function contextOf(card: ScryfallCard, facts: PrintingFacts): Ctx {
  const effects = lower(card.frame_effects);
  const collector = (card.collector_number ?? "").trim();
  const leading = /^(\d+)/.exec(collector);
  return {
    card,
    facts,
    frame: (card.frame ?? "").trim().toLowerCase(),
    border: (card.border_color ?? "").trim().toLowerCase(),
    set: (card.set ?? "").trim().toLowerCase(),
    setType: (card.set_type ?? "").trim().toLowerCase(),
    effects,
    promos: lower(card.promo_types),
    collector,
    collectorNumber: leading ? Number(leading[1]) : null,
    fullArt: card.full_art === true || effects.has("fullart"),
    m20Design: isM20DesignPrinting(card),
  };
}

const hasAny = (set: ReadonlySet<string>, list: readonly string[]) =>
  list.some((value) => set.has(value));

/** A number on The List (`plst`) split into its SOURCE's code and number:
 *  Scryfall numbers each List printing after the printing it reprints
 *  ("TMP-280", "UGL-84", "TSB-119", "M19-185j"), the code as that set's
 *  own, the number everything after the first hyphen. Null for any other
 *  set or a number without a code. The ONE parser of a List number: the
 *  registry's `listSources` (listSourceOf, below) and the import's collector
 *  line (lib/scryfall/import-mapper.ts listSourceOfPrinting) both read it. */
export function listNumberParts(set: string, collector: string): { code: string; number: string } | null {
  if (set.trim().toLowerCase() !== "plst") return null;
  const parts = /^([A-Za-z0-9]+)-([\s\S]*)$/.exec(collector.trim());
  return parts ? { code: parts[1]!, number: parts[2]! } : null;
}

/** The SOURCE set of a printing on The List (`plst`), upper-case
 *  (listNumberParts' code). Null for any other set or a number without one. */
export function listSourceOf(set: string, collector: string): string | null {
  return listNumberParts(set, collector)?.code.toUpperCase() ?? null;
}

/** True when the front face's cost prints the hybrid two-colour dress
 *  (lib/cards/anatomy.ts twoColorDressOf — the renderers' rule). */
function isHybridCost({ card, facts }: Ctx): boolean {
  const cost = card.card_faces?.[0]?.mana_cost ?? card.mana_cost ?? null;
  const cardType = facts.kind === "land" || facts.kind === "token" ? facts.kind : "nonland";
  return twoColorDressOf(cost, cardType) === "hybrid";
}

/** The coloured letters of a cost, and whether any symbol is a two-colour
 *  hybrid ({W/B}; {2/W} and Phyrexian {W/P} are one colour). */
function costColours(cost: string | null | undefined): { letters: Set<string>; hybrid: boolean } {
  const letters = new Set<string>();
  let hybrid = false;
  for (const [, sym] of (cost ?? "").matchAll(/\{([^}]*)\}/g)) {
    const coloured = sym.toUpperCase().split("/").filter((part) => "WUBRG".includes(part) && part.length === 1);
    if (coloured.length >= 2) hybrid = true;
    for (const c of coloured) letters.add(c);
  }
  return { letters, hybrid };
}

/** A two-part printing whose second face's page prints another colour than
 *  the card's frame (TODO 4.26's per-part colour). Print colours the Prepare
 *  page by its SPELL (SOS #170 Abigale: a W/B creature, a {W/B} hybrid spell
 *  on a grey page; FRA #3: a white creature, a {G/W} spell on a grey page);
 *  PipGlyph paints it in the card's one colour. */
function partColourDiffers({ card }: Ctx): boolean {
  const front = costColours(card.card_faces?.[0]?.mana_cost);
  const back = costColours(card.card_faces?.[1]?.mana_cost);
  if (back.hybrid && !front.hybrid) return true;
  if (back.letters.size === 0) return false;
  return back.letters.size !== front.letters.size || [...back.letters].some((c) => !front.letters.has(c));
}

function matches(match: Match, ctx: Ctx): boolean {
  const { card, facts } = ctx;
  if (match.frames && !match.frames.includes(ctx.frame)) return false;
  if (match.partColourDiffers !== undefined && partColourDiffers(ctx) !== match.partColourDiffers) return false;
  if (match.borders && !match.borders.includes(ctx.border)) return false;
  if (match.effectsAll && !match.effectsAll.every((e) => ctx.effects.has(e))) return false;
  if (match.effectsAny && !hasAny(ctx.effects, match.effectsAny)) return false;
  if (match.effectsNone && hasAny(ctx.effects, match.effectsNone)) return false;
  if (match.promosAny && !hasAny(ctx.promos, match.promosAny)) return false;
  if (match.sets && !match.sets.includes(ctx.set)) return false;
  if (match.notSets && match.notSets.includes(ctx.set)) return false;
  if (match.setTypes && !match.setTypes.includes(ctx.setType)) return false;
  if (match.collectors) {
    const ranges = match.collectors[ctx.set];
    const n = ctx.collectorNumber;
    if (!ranges || n === null || !ranges.some(([lo, hi]) => n >= lo && n <= hi)) return false;
  }
  if (match.collectorIds) {
    const ids = match.collectorIds[ctx.set];
    if (!ids || !ids.includes(ctx.collector)) return false;
  }
  if (match.notCollectorIds?.[ctx.set]?.includes(ctx.collector)) return false;
  if (match.listSources) {
    const source = listSourceOf(ctx.set, ctx.collector);
    if (source === null || !match.listSources.includes(source)) return false;
  }
  if (match.colorsExactly) {
    const want = [...match.colorsExactly].sort().join("");
    if ([...facts.colors].sort().join("") !== want) return false;
  }
  if (match.noKind && facts.kind !== undefined) return false;
  if (match.kinds && (!facts.kind || !match.kinds.includes(facts.kind))) return false;
  if (match.notKinds && facts.kind && match.notKinds.includes(facts.kind)) return false;
  if (match.typeWordsAny && !match.typeWordsAny.some((t) => facts.cardTypes.has(t))) return false;
  if (match.subtypesAny && !match.subtypesAny.some((s) => facts.subtypes.includes(s))) return false;
  if (match.roomBeforeFrame && !facts.roomBeforeFrame) return false;
  if (match.dungeonDrawable !== undefined && (!facts.dungeon || facts.dungeon.drawable !== match.dungeonDrawable)) return false;
  if (match.dungeonKnownTone !== undefined && (facts.dungeon?.knownTone ?? false) !== match.dungeonKnownTone) return false;
  if (match.keywordsAny) {
    const keywords = lower(card.keywords);
    if (!match.keywordsAny.some((keyword) => keywords.has(keyword.toLowerCase()))) return false;
  }
  if (match.layouts && !match.layouts.includes((card.layout ?? "").toLowerCase())) return false;
  if (match.stamps && !match.stamps.includes((card.security_stamp ?? "").trim().toLowerCase())) return false;
  if (match.fullArt !== undefined && ctx.fullArt !== match.fullArt) return false;
  if (match.textless !== undefined && (card.textless === true) !== match.textless) return false;
  if (match.m20Design !== undefined && ctx.m20Design !== match.m20Design) return false;
  if (match.releasedFrom !== undefined) {
    const released = (card.released_at ?? "").trim();
    if (released === "" || released < match.releasedFrom) return false;
  }
  if (match.releasedBefore !== undefined) {
    const released = (card.released_at ?? "").trim();
    if (released === "" || released >= match.releasedBefore) return false;
  }
  if (match.typeLineCard && (card.type_line ?? "").trim() !== "Card") return false;
  if (match.singleBasic !== undefined && facts.singleBasic !== match.singleBasic) return false;
  // A flavour name on the printing — or, on a multi-face printing (a
  // reversible Secret Lair card, a double-faced one), on its FRONT face,
  // the one the import takes (TODO 6.3a: SLD #1612 and LMAR #3 read exact
  // on a body that prints no plate).
  if (match.flavorName && !card.flavor_name && !card.card_faces?.[0]?.flavor_name) return false;
  if (match.colorIndicator && !facts.colorIndicator) return false;
  if (match.omen && !facts.omen) return false;
  if (match.hybridCost !== undefined && isHybridCost(ctx) !== match.hybridCost) return false;
  if (match.backTypes && (!facts.backType || !match.backTypes.includes(facts.backType))) return false;
  if (match.backSubtypesAny && !match.backSubtypesAny.some((s) => facts.backSubtypes.includes(s))) return false;
  if (match.dfcBlocked && (!facts.dfc?.blocked || !match.dfcBlocked.includes(facts.dfc.blocked))) return false;
  if (match.dfcLook && (facts.dfc?.look ?? "bordered") !== match.dfcLook) return false;
  if (match.dfcKinds && (!facts.dfc?.kind || !match.dfcKinds.includes(facts.dfc.kind))) return false;
  if (match.notDfcBackBodies && facts.dfc?.kind && facts.dfc.backBody && match.notDfcBackBodies.includes(facts.dfc.backBody)) return false;
  if (match.dfcBackBodies && (!facts.dfc?.kind || !facts.dfc.backBody || !match.dfcBackBodies.includes(facts.dfc.backBody))) return false;
  if (match.walkerRows && walkerRowCount({ rulesText: frontOracleText(card) }) < match.walkerRows.min) return false;
  if (match.colorCount) {
    const n = facts.colors.length;
    if (match.colorCount.min !== undefined && n < match.colorCount.min) return false;
    if (match.colorCount.max !== undefined && n > match.colorCount.max) return false;
  }
  if (match.allOf && !match.allOf.every((m) => matches(m, ctx))) return false;
  if (match.anyOf && !match.anyOf.some((m) => matches(m, ctx))) return false;
  if (match.noneOf && match.noneOf.some((m) => matches(m, ctx))) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Families: the template a kind takes inside one trade dress.
// ---------------------------------------------------------------------------

/** The template a layout kind fixes: a double-faced kind's FRONT BODY for
 *  the printing's front type (the land front for a land — TODO 5.4, the
 *  mapper's dfcImportOf), else the kind's one layout template. */
const layoutTemplateOf = (facts: PrintingFacts): FrameTemplate | null => {
  if (facts.dfc?.kind) return facts.dfc.frontBody;
  return facts.kind ? (KIND_DEFS[facts.kind].layoutTemplates?.[0] ?? null) : null;
};

const isArtifactCreature = (facts: PrintingFacts) =>
  facts.kind === "creature" && facts.cardTypes.has("artifact");

/** True when the printing's front face prints rules or flavour text — a
 *  2014–19 token with a text box (TODO 4.49 (b): TDOM #2 "Vigilance", TXLN
 *  #7 Treasure), where a vanilla one prints none (TDOM #3 Soldier). */
export function printsTokenTextBox(card: Pick<ScryfallCard, "oracle_text" | "flavor_text" | "card_faces">): boolean {
  const face = card.card_faces?.[0];
  const text = (face ? face.oracle_text : card.oracle_text) ?? "";
  const flavor = (face ? face.flavor_text : card.flavor_text) ?? "";
  return text.trim() !== "" || flavor.trim() !== "";
}

/** The front face's rules text (a planeswalker's ability rows, 4.33). */
function frontOracleText(card: Pick<ScryfallCard, "oracle_text" | "card_faces">): string {
  const face = card.card_faces?.[0];
  return (face ? face.oracle_text : card.oracle_text) ?? "";
}

/** The full-art token template a printing wears (TODO 4.48 / 4.50): the
 *  artifact template for an Artifact, at the height its text asks for —
 *  Scryfall has no field for the printed height, so 4.48's rule decides it
 *  from the front face's rules and flavour text and its P/T
 *  (lib/cards/token-height.ts: the regular box while it holds the text at
 *  M20_TOKEN_REGULAR_MIN_PX (72 px) or more, the tall box otherwise, no box
 *  without text). */
function m20TokenFrame(ctx: Ctx): FrameTemplate {
  const face = ctx.card.card_faces?.[0];
  const power = face ? face.power : ctx.card.power;
  const toughness = face ? face.toughness : ctx.card.toughness;
  const artifact = ctx.facts.cardTypes.has("artifact");
  const height = tokenHeightForText({
    rulesText: face ? face.oracle_text : ctx.card.oracle_text,
    flavorText: face ? face.flavor_text : ctx.card.flavor_text,
    printsPowerToughness: Boolean(power || toughness),
    artifact,
  });
  // The Nyx dress (TODO 4.51): a printing the `nyx-dress` gap names — the
  // `enchantment` frame effect, or one of NYX_TOKEN_PINS — wears the
  // starfield pill of the same height.
  return m20TokenTemplate(height, artifact, matches(GAPS["nyx-dress"].match, ctx));
}

/** The 2014–19 arch token a token printing wears: its artifact dress for an
 *  Artifact (1.3), and the text-box variation when it prints text (4.49
 *  (b)). */
function archTokenFrame(ctx: Ctx): FrameTemplate {
  const artifact = ctx.facts.cardTypes.has("artifact");
  const text = printsTokenTextBox(ctx.card);
  if (artifact) return text ? "m15tokenartifacttext" : "m15tokenartifact";
  return text ? "m15tokentext" : "m15token";
}

/** The kinds the Universes Beyond spell frame dresses (TODO 4.25). */
const UB_SPELL_KINDS: readonly CardKind[] = ["creature", "instant", "sorcery", "enchantment"];

/** The kinds the 1997 reprint frame dresses (TODO 4.10e): a spell, a
 *  creature, an artifact, an enchantment and a land — never a planeswalker,
 *  a battle, a token or a layout kind (4.10g). */
const RETRO_REPRINT_KINDS: readonly CardKind[] = ["creature", "instant", "sorcery", "enchantment", "artifact", "land"];

/** The kinds the futureshifted textless body dresses (TODO 4.15c; the
 *  spell frame's, lib/creator/card-kinds.ts NEW_ERA_FRAME_KINDS). */
const FUTURE_TEXTLESS_KINDS: readonly CardKind[] = ["creature", "instant", "sorcery", "artifact", "enchantment"];

/** The kinds the futureshifted frame's 2024 redrawing dresses (TODO 4.15d:
 *  `futurereprint`'s five spell kinds and `futurelandreprint`'s land). */
const FUTURE_REPRINT_KINDS: readonly CardKind[] = ["creature", "instant", "sorcery", "artifact", "enchantment", "land"];

const FAMILIES: Record<
  Family,
  { produces: readonly FrameTemplate[]; pick: (ctx: Ctx) => FrameTemplate }
> = {
  // The Innistrad: Double Feature frame (TODO 5.9, one-faced): the land frame
  // for a land, the spell frame for every other kind the
  // `double-feature/one-faced` rule keeps to (an artifact of any colour
  // paints the frame's artifact master there — FrameProfile.
  // artifactMasterKeys — verified for a coloured one only with `c` too:
  // artifactMasterReviewKey, applied by finalizeImportMatch).
  doublefeature: {
    produces: ["doublefeatureland", "doublefeature"],
    pick: ({ facts }) => (facts.kind === "land" ? "doublefeatureland" : "doublefeature"),
  },
  // The 2014–19 arch's tall text box (TODO 4.55): its artifact dress for an
  // Artifact (a Clue), the plain one otherwise.
  tokentall: {
    produces: ["m15tokentall", "m15tokenartifacttall"],
    pick: ({ facts }) => (facts.cardTypes.has("artifact") ? "m15tokenartifacttall" : "m15tokentall"),
  },
  // The station frame (TODO 4.27a): a Planet's is the land master's, every
  // other station card's (a Spacecraft) the artifact master's.
  station: {
    produces: ["m15station", "m15stationland"],
    pick: ({ facts }) => (facts.kind === "land" ? "m15stationland" : "m15station"),
  },
  // M15: the era standard for the kind, dressed by the printing's snow /
  // devoid effect and its artifact word (the 1.3 rules, unchanged): a snow
  // land is the snow land frame, a snow spell or snow ARTIFACT the snow frame
  // (Replicating Ring KHM #244 prints it; the Artifact kind can't take it
  // yet, so the kind check lands it on m15artifact), an Artifact Creature
  // the artifact frame, an artifact token the artifact token frame — and a
  // token that prints text the text-box token frame (4.49 (b)).
  m15: {
    produces: [
      "saga", "adventure", "prepare", "omen", "m15leveler", "prototype", "split", "aftermath", "room", "flip", "m15token",
      "m15tokenartifact", "m15tokentext", "m15tokenartifacttext", "m15land",
      "m15snowland", "m15pw", "battle", "m15snow", "m15devoid", "m15artifact",
      "m15",
    ],
    pick: (ctx) => {
      const { facts, effects } = ctx;
      const layout = layoutTemplateOf(facts);
      if (layout) return layout;
      switch (facts.kind) {
        case "token":
          return archTokenFrame(ctx);
        case "land":
          return effects.has("snow") ? "m15snowland" : "m15land";
        case "planeswalker":
          return "m15pw";
        case "battle":
          return "battle";
        default:
          break;
      }
      if (effects.has("snow")) return "m15snow";
      if (facts.kind === "artifact") return "m15artifact";
      if (effects.has("devoid")) return "m15devoid";
      if (isArtifactCreature(facts)) return "m15artifact";
      return "m15";
    },
  },
  // The Universes Beyond frames (TODO 4.25): the land frame for a land, the
  // artifact frame for an artifact or an Artifact Creature, the spell frame
  // for the rest — named only by the rule whose match keeps to those kinds
  // (`ub/2015`); anything else takes its M15 frame.
  ub: {
    produces: ["m15ubland", "m15ubartifact", "m15ub"],
    pick: (ctx) => {
      const { facts } = ctx;
      if (facts.kind === "land") return "m15ubland";
      if (facts.kind === "artifact" || isArtifactCreature(facts)) return "m15ubartifact";
      if (facts.kind && UB_SPELL_KINDS.includes(facts.kind) && !layoutTemplateOf(facts)) return "m15ub";
      return FAMILIES.m15.pick(ctx);
    },
  },
  // The 2019+ borderless dress (4.32, the planeswalkers 4.33, and 4.34's
  // land) where it exists; the bordered M15 standard for the kinds it can't
  // dress yet (4.35–4.38). A planeswalker takes the tall box for four
  // ability rows or more (walkerRowsFrameFor), as the prints do.
  borderless: {
    produces: [
      "saga", "adventure", "prepare", "omen", "m15leveler", "prototype", "split", "aftermath", "room", "flip", "m15token",
      "m15borderlessland", "m15borderlesspwtall", "m15borderlesspw", "battle",
      "m15borderlessartifact", "m15borderless",
    ],
    pick: ({ card, facts }) => {
      const layout = layoutTemplateOf(facts);
      if (layout) return layout;
      switch (facts.kind) {
        case "token":
          return "m15token";
        case "land":
          return "m15borderlessland";
        case "planeswalker":
          return walkerRowsFrameFor(
            "planeswalker",
            "m15borderlesspw",
            walkerRowCount({ rulesText: frontOracleText(card) }),
          );
        case "battle":
          return "battle";
        default:
          break;
      }
      return facts.kind === "artifact" || isArtifactCreature(facts)
        ? "m15borderlessartifact"
        : "m15borderless";
    },
  },
  modern: {
    produces: ["saga", "adventure", "prepare", "omen", "m15leveler", "prototype", "split", "aftermath", "room", "flip", "modernland", "m15token", "m15pw", "battle", "modern"],
    pick: ({ facts }) => eraPick(facts, "modern", "modernland"),
  },
  // The futureshifted frame (TODO 4.15): `futureland` for a land, `future`
  // for every other kind it prints (creature, instant, sorcery, artifact,
  // enchantment); the layouts, tokens, walkers and battles it never printed
  // take their M15 frames (eraPick), never named by its rule.
  future: {
    produces: ["saga", "adventure", "prepare", "omen", "m15leveler", "split", "aftermath", "room", "flip", "futureland", "m15token", "m15pw", "battle", "future"],
    pick: ({ facts }) => eraPick(facts, "future", "futureland"),
  },
  // Its full-art textless body (TODO 4.15c): the five spell kinds the frame
  // dresses (the printings are creatures); a land or any other kind keeps
  // the textless promo frames (no futureshifted land prints without its
  // box).
  futuretextless: {
    produces: ["m15textlessland", "m15textless", "futuretextless"],
    pick: ({ facts }) =>
      facts.kind === "land" ? "m15textlessland" : facts.kind && FUTURE_TEXTLESS_KINDS.includes(facts.kind) ? "futuretextless" : "m15textless",
  },
  // Its 2024 redrawing (TODO 4.15d): the land frame for a land, the spell
  // frame for every other kind it dresses; a layout, token, walker or
  // battle takes the 2007 family's pick (the M15 frames), as before.
  futurereprint: {
    produces: ["futurelandreprint", "futurereprint"],
    pick: (ctx) => {
      const { facts } = ctx;
      if (layoutTemplateOf(facts)) return FAMILIES.future.pick(ctx);
      if (facts.kind === "land") return "futurelandreprint";
      if (facts.kind && FUTURE_REPRINT_KINDS.includes(facts.kind)) return "futurereprint";
      return FAMILIES.future.pick(ctx);
    },
  },
  retro: {
    produces: ["saga", "adventure", "prepare", "omen", "m15leveler", "prototype", "split", "aftermath", "room", "flip", "retroland", "m15token", "m15pw", "battle", "retro"],
    pick: ({ facts }) => eraPick(facts, "retro", "retroland"),
  },
  // The 1997 frame's reprint look (TODO 4.10e): the land frame for a land,
  // the spell frame for every other kind it dresses — named only by the
  // `retro/reprint` rules, whose match keeps to those kinds; anything else
  // takes the originals' retro family.
  retroreprint: {
    produces: ["retrolandreprint", "retroreprint"],
    pick: (ctx) => {
      const { facts } = ctx;
      if (layoutTemplateOf(facts)) return FAMILIES.retro.pick(ctx);
      if (facts.kind === "land") return "retrolandreprint";
      if (facts.kind && RETRO_REPRINT_KINDS.includes(facts.kind)) return "retroreprint";
      return FAMILIES.retro.pick(ctx);
    },
  },
  alpha: {
    // No 1993-frame token was ever printed, and PipGlyph's own "alphatoken"
    // was retired (TODO 4.54): a token is `token/old-frame`'s, on the M15
    // family, before this family is asked — eraPick's token answer is the
    // same frame.
    produces: ["saga", "adventure", "prepare", "omen", "m15leveler", "prototype", "split", "aftermath", "room", "flip", "alphaland", "m15token", "m15pw", "battle", "agclassic"],
    pick: ({ facts }) => eraPick(facts, "agclassic", "alphaland"),
  },
  textless: {
    produces: ["m15textlessland", "m15textless"],
    pick: ({ facts }) => (facts.kind === "land" ? "m15textlessland" : "m15textless"),
  },
  // The borderless textless frame (TODO 4.37): named once verified in the
  // place of the textless promo frame for a spell (`borderless/textless`);
  // a land keeps the textless land frame — no land prints the look.
  borderlesstextless: {
    produces: ["m15textlessland", "m15borderlesstextless"],
    pick: ({ facts }) => (facts.kind === "land" ? "m15textlessland" : "m15borderlesstextless"),
  },
  // The extended-art frame and its land dress (TODO 4.7, owner Round 63):
  // a land prints the pack's land frames (FDN #487, NEO #501–505), every
  // other kind the spell frame.
  // …and the Prepare kind its own dress (TODO 4.27b: SOS #309–342, SOC
  // #63–98, FRA #425–430), exact once verified in the card's colour — short
  // of it the Prepare frame where that is (nearest), else the creature on
  // the extended-art frame (lib/creator/frame-resolve.ts finalizeImportMatch).
  extended: {
    produces: ["extendedartland", "extendedartprepare", "extendedart"],
    pick: ({ facts }) => (facts.kind === "land" ? "extendedartland" : facts.kind === "prepare" ? "extendedartprepare" : "extendedart"),
  },
  // The Universes Beyond extended-art frames (TODO 4.25): the land frame for
  // a land, the spell frame for the rest — named only by the rule whose
  // match keeps to the printings they draw (`ub/extendedart`).
  ubextended: {
    produces: ["extendedartubland", "extendedartub"],
    pick: ({ facts }) => (facts.kind === "land" ? "extendedartubland" : "extendedartub"),
  },
  // The full-art token design, M20 → today (TODO 4.48 / 4.50).
  m20: {
    produces: [
      "m20token", "m20tokentext", "m20tokentall",
      "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
      // …and their Nyx dress (TODO 4.51).
      "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall",
      "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
    ],
    pick: (ctx) => m20TokenFrame(ctx),
  },
  // The double-faced FRONT bodies (TODO 5.1a / 5.4; lib/cards/dfc.ts
  // bodyFor): the body the mapper's dfcImportOf put the printing's front
  // face on — the land front for a land, the spell front for every other;
  // the transform bodies (5.1a) and the modal bodies (5.1b) alike (the back
  // body rides on the patch: the printing's family and the back's type
  // through bodyFor). A printing that doesn't land on the bodies (a blocked
  // face) takes its kind's standard instead, as kindFallback does.
  dfc: {
    produces: ["m15dfclandfront", "m15dfcfront", "m15mdfclandfront", "m15mdfcfront", "m15borderlessdfcfront", "m15borderlessmdfcfront", "sagadfcfront"],
    pick: (ctx) => ctx.facts.dfc?.frontBody ?? kindFallback(ctx),
  },
};

function eraPick(
  facts: PrintingFacts,
  standard: FrameTemplate,
  land: FrameTemplate,
): FrameTemplate {
  const layout = layoutTemplateOf(facts);
  if (layout) return layout;
  switch (facts.kind) {
    case "land":
      return land;
    case "token":
      return "m15token";
    case "planeswalker":
      return "m15pw";
    case "battle":
      return "battle";
    default:
      return standard;
  }
}

const ERA_OF_FRAME: Record<string, FrameEra> = {
  "1993": "classic",
  "1997": "retro",
  "2003": "modern",
  "2015": "m15",
};

/** Where a card lands when the matched frame can't take its kind: the
 *  kind's standard in the printing's own era, else the M15 standard (an
 *  Artifact Creature the M15 artifact frame); a layout kind its layout. */
function kindFallback(ctx: Ctx): FrameTemplate {
  const { facts } = ctx;
  const layout = layoutTemplateOf(facts);
  if (layout) return layout;
  const cardType = facts.kind ? KIND_DEFS[facts.kind].cardType : "creature";
  const era = ERA_OF_FRAME[ctx.frame] ?? "m15";
  const standard =
    standardFrameFor(era, cardType) ?? standardFrameFor("m15", cardType) ?? "m15";
  return standard === "m15" && isArtifactCreature(facts) ? "m15artifact" : standard;
}

/** The bordered frame an edge-to-edge frame lands on, because Scryfall only
 *  has the art cropped to the classic window (1.18). Any other kind lands on
 *  its M15 standard (kindFallback): a borderless basic on the land frame,
 *  whose window fits that crop, with the borderless full-art basic OFFERED
 *  once verified (4.39) — not on m15fullartland, whose ~92 × 89 % window
 *  would blow the 626 × 457 crop up the same way. */
const BORDERED_EQUIVALENT: Partial<Record<FrameTemplate, FrameTemplate>> = {
  m15borderless: "m15",
  m15borderlessartifact: "m15artifact",
  // The light box (TODO 4.37): the dark frame's geometry, the same window.
  m15borderlesslight: "m15",
  m15borderlessland: "m15land",
  // The bordered walker has the regular rows' window; with four rows or
  // more its rows are just shorter (3.13).
  m15borderlesspw: "m15pw",
  m15borderlesspwtall: "m15pw",
  // The borderless textless frame (TODO 4.37): the textless promo frame,
  // whose window is the nearest to its art (no type bar, no box).
  m15borderlesstextless: "m15textless",
  // The source-material frame (TODO 4.36): the M15 frame — an import of its
  // printings lands where the borderless frame's would, by kind
  // (EDGE_FRAME_LANDINGS).
  sourcematerial: "m15",
  // The Room's borderless dress (TODO 4.27, Room PR 2b): the Room frame —
  // Scryfall's art_crop of a Room is the plain Room's window (808 × 280 on
  // the borderless ten as on the plain ones), never the dress's.
  m15borderlessroom: "room",
};

/** An edge-to-edge frame named once verified that stands in for SEVERAL
 *  bordered landings (resolveFrameSignature's `landsWhereItWould`): the
 *  source-material frame (TODO 4.36) dresses spells, artifacts and lands
 *  alike, so its import lands on whichever the borderless frame would — M15,
 *  the M15 artifact frame or the M15 land frame. Every other such frame
 *  stands in for its BORDERED_EQUIVALENT alone. */
const EDGE_FRAME_LANDINGS: Partial<Record<FrameTemplate, readonly FrameTemplate[]>> = {
  sourcematerial: ["m15", "m15artifact", "m15land"],
};

/** The bordered frame an import of this edge-to-edge one lands on (1.18),
 *  or undefined — the frame a request row of its printing names. */
export function borderedLandingOf(template: FrameTemplate): FrameTemplate | undefined {
  return BORDERED_EQUIVALENT[template];
}

// ---------------------------------------------------------------------------
// Anatomy gaps: pieces of a printing PipGlyph doesn't draw yet. A rule that
// can be exact lists the gaps that make it `nearest` (owner question 1's
// default: a missing piece is not an exact match).
// ---------------------------------------------------------------------------

export type FrameGap = GapKey;

/** A printing in the Universes Beyond dress (TODO 4.25; see the
 *  `universes-beyond` gap): the triangle stamp, from the 2021-11 drops on
 *  (the 2020 Secret Lair prints with the stamp wear the M15 frame). */
const UB_DRESS: Match = { stamps: ["triangle"], releasedFrom: "2021-11-01" };

type GapKey =
  | "crown"
  | "two-colour"
  | "two-colour-hybrid"
  | "colour-indicator"
  | "vehicle"
  | "station"
  | "universes-beyond"
  | "dfc"
  | "parchment-land-back"
  | "layout"
  | "leveler"
  | "omen"
  | "etched"
  | "border"
  | "later-white-1993"
  | "marks"
  | "colourshifted"
  | "timeshifted-frame"
  | "reprint-colours"
  | "two-line-footer"
  | "nickname"
  | "nyx-dress"
  | "nyx"
  | "nyx-inverted"
  | "nyx-own-frame"
  | "light-box"
  | "dark-type-and-box"
  | "dark-type-bar"
  | "shadow-box"
  | "short-box"
  | "inverted"
  | "dark-bars"
  | "lettered-name"
  | "row-box"
  | "tall-box"
  | "znr-type-line"
  | "borderless-dfc-face"
  | "marvel-variant-face"
  | "nyx-saga-front"
  | "dfc-token-transform"
  | "part-colour"
  | "grey-rim"
  | "future-redrawn"
  | "source-material-name"
  | "source-material-triangle"
  | "source-material-insert"
  | "fuse"
  | "playtest";

const BORDER_WORD: Record<string, string> = {
  white: "white",
  silver: "silver",
  gold: "gold",
  yellow: "yellow",
};

/** The first day a printing on the 1997 frame counts as a REPRINT in the
 *  reprints' colours (the "reprint-colours" gap): 2021 — Time Spiral
 *  Remastered was released on 2021-03-19; nothing on the frame was printed
 *  between Time Spiral (2006) and it but for promos in the old colours. */
export const RETRO_REPRINT_COLOURS_FROM = "2021-01-01";

/** The first day a printing on the 1997 frame counts as a REDRAWN old frame
 *  (the "timeshifted-frame" gap): 2006 — Time Spiral's timeshifted sheet was
 *  released on 2006-10-06; the last original, Scourge, on 2003-05-26. */
export const RETRO_TIMESHIFTED_FROM = "2006-01-01";

/** The sets the ORIGINAL 1997 frame was printed in, Mirage 1996 → Scourge
 *  2003 (Scryfall `frame:1997 date<2004`: the expansions, core sets,
 *  starters and boxed sets — never a promo), in Scryfall's codes as The
 *  List numbers its reprints ("TMP-280"). A List copy of one of them is
 *  that original card reprinted as it was, its frame in the originals'
 *  colours (2026-12-05: 45 List copies of 23 of these sets, dated 2019 →
 *  2024 — 43 nearer the retro masters than the 2021+ reprints, and the two
 *  that aren't, ONS #104 and LGN #95, as near their OWN late originals,
 *  whose blue and red print brighter: seven copies set beside their own
 *  original printing read ΔE 0.5–0.9 on the frame body and the box; the
 *  List's copies of Time Spiral Remastered reprints are the reprint look),
 *  so it lands like the original
 *  whatever its `released_at`: The List dates its copies 2019 → 2026, which
 *  the date-only gaps below read as a timeshifted card or a 2021+ reprint. */
export const RETRO_ORIGINAL_SETS: readonly string[] = [
  "MIR", "VIS", "5ED", "POR", "WTH", "TMP", "STH", "EXO", "P02", "UGL", "USG", "ATH", "ULG", "6ED", "PTK",
  "UDS", "S99", "MMQ", "BRB", "NEM", "S00", "PCY", "BTD", "INV", "PLS", "7ED", "APC", "ODY", "DKM", "TOR",
  "JUD", "ONS", "LGN", "SCG",
];

/** Time Spiral's timeshifted sheet, as The List numbers its copies
 *  ("TSB-119"): the 2006 redrawing, whatever the copy's date. */
const RETRO_TIMESHIFTED_LIST_SOURCES: readonly string[] = ["TSB"];

/** The first day a printing on the futureshifted frame is the 2024
 *  REDRAWING (the "future-redrawn" gap, TODO 4.15d): Mystery Booster 2's
 *  release, 2024-08-02 (Scryfall's `released_at`). Every futureshifted
 *  printing since — MB2, Mystery Booster Commander 2026, the MagicFest
 *  promos 2025–27 — is the redrawing (brighter colours, a blue-silver
 *  artifact frame, the name and type line set lower); every one before it
 *  — Future Sight 2007, its promos, The List and Magic Online reprints, the
 *  30th Anniversary Japanese promo of 2022 — prints the 2007 drawing. */
export const FUTURE_REDRAWN_FROM = "2024-08-02";

/** The first day a printing on the 1993 frame counts as its LATER printing
 *  (the "two-line-footer" gap), INCLUSIVE — and it must stay Scryfall's own
 *  date for Fallen Empires, `released_at` 1994-11-01 (the set reached the
 *  shops on 1994-11-15, but an import reads Scryfall's field): a later day
 *  here would land every Fallen Empires printing as `exact`. The last set
 *  with the one-line credit, The Dark, is Scryfall's 1994-08-01. */
export const ALPHA_TWO_LINE_FOOTER_FROM = "1994-11-01";

/** The sets whose WHITE border on the 1993 frame PipGlyph draws (the
 *  `later-white-1993` gap, TODO 4.30b): Unlimited alone. The 1993 frame's
 *  white border is UNLIMITED's (owner 2026-12-09: the Alpha drawing with a
 *  white border, 2ED, all 302 printings — the one drawing today's masters
 *  are); every other white-bordered printing on the frame is a later one —
 *  Revised and Summer Magic flat with no bevel, Fourth Edition, Chronicles,
 *  the starter sets and the 1995 media promos a third on a larger box
 *  (era-e8 proof, sheet 7; Scryfall 2026-12-09: 1,250 printings) — and keeps
 *  landing NEAREST, black there as before (lib/scryfall/import-mapper.ts
 *  printedBorderOf marks only an Unlimited printing `printed_border_unlimited`,
 *  and the pair draws an imported white only from one; every other
 *  printing's white stays on every other frame that draws one). By set, never by date:
 *  a trimmed fixture or a future reprint carries no date to read. */
export const ALPHA_WHITE_BORDER_SETS: readonly string[] = ["2ed"];

const GAPS: Record<GapKey, { match: Match; reason: Text; blockedBy: string }> = {
  // The legendary crown and the two-colour dresses (TODO 4.6a / 4.6b): a gap
  // only where the frame the card lands on doesn't draw it — derived from the
  // profile (gapDrawnBy), never a second hand-kept list.
  // The STANDARD crown: a showcase printing (LTR ring, TDM draconic, BLB
  // woodland …) carries Scryfall's `legendary` effect but prints no standard
  // crown, and imports with the crown off (crownSwitchFromPrinting) — no gap.
  // m15, m15artifact and m15land draw it (TODO 4.6a), m15borderless and
  // m15borderlessartifact the floating crown (4.6f, wave 2a), extendedart
  // its band (wave 2b), m15snow and m15snowland the standard band (wave
  // 2c); devoid draws none by the owner's call (round 20: the one crowned
  // devoid printing, M3C #4, is another frame); every other frame's crown —
  // adventure, saga, the borderless land (no crowned twin of its masters) —
  // is still 4.6f's.
  crown: {
    match: { effectsAny: ["legendary"], effectsNone: ["showcase"] },
    reason: "PipGlyph doesn't draw the legendary crown on this frame yet",
    blockedBy: "4.6f",
  },
  // 4.6b draws the pairs on m15 (split + hybrid), m15artifact and m15land
  // (split), 4.6f (wave 2a) on m15borderless (split + hybrid) and
  // m15borderlessartifact (split), wave 2c on m15snow and m15snowland
  // (split): there these gaps drop — and on m15devoid the gold-split gap
  // is no gap at all (GOLD_PAIR_TEMPLATES: its two-colour printings ARE the
  // gold frame); 4.56 draws the borderless land's (m15borderlessland: the
  // grey bars, the pinline and box split); 4.6h draws the old frames'
  // (modern: the 2003 gold card of Ravnica 2005 on; modernland and
  // retroland: the two-colour lands of 2003 and of 1999 on — a printing
  // from before its look began imports without the switch, or as the plain
  // land: lib/scryfall/import-mapper.ts printsTwoColorFrame /
  // landFrameColors) and `retro`'s gold-split is no gap at all (the 1997
  // frame printed one gold card: GOLD_PAIR_TEMPLATES); the walker pairs
  // (2026-12-09) draw both dresses on m15pw, the 2015 planeswalker (its rim
  // split, the hybrid's frame field too). What is left is the
  // rest of wave 2 (4.6f: extended art, sagas / adventures) — and the tails
  // it names (the hybrid artifact dress 4.6e, token pairs 4.48, the 2003
  // frame's HYBRID cards, whose print splits the frame body).
  "two-colour": {
    match: { colorCount: { min: 2, max: 2 }, hybridCost: false },
    reason: "two-colour cards print a split frame, and PipGlyph uses its gold one",
    blockedBy: "4.6f",
  },
  "two-colour-hybrid": {
    match: { colorCount: { min: 2, max: 2 }, hybridCost: true },
    // Where this gap holds the frame draws either plain gold (wave 2, 4.6f)
    // or — m15artifact, with its switch on — the gold two-colour pair (no
    // hybrid plate yet): "uses its gold one" was wrong there (4.6 review).
    reason: "two-colour hybrid cards print a split hybrid frame, which PipGlyph doesn't draw on this frame yet",
    blockedBy: "4.6f",
  },
  // The Prepare page's own colour (TODO 4.27 → 4.26): print colours the
  // spell's page by the SPELL — a hybrid spell's grey page, another
  // colour's page — and PipGlyph paints it in the card's one colour. The
  // adventure's storybook page too (WOE #221: a red page beside a black
  // frame) — drawn since 4.26's adventure pages, so no gap on the frame.
  // The Omen's page (TODO 4.27; filed as an adventure, a future "omen"
  // layout value too — isOmenCard) is drawn on the Omen frame.
  "part-colour": {
    match: { layouts: ["prepare", "adventure", "omen"], partColourDiffers: true },
    reason: "its spell's page prints the spell's own colour, and PipGlyph paints it in the card's",
    blockedBy: "4.26",
  },
  // The futureshifted frame (TODO 4.15, owner 2026-12-05): PipGlyph's is the
  // 2007 drawing — Future Sight's own printings. Its 2024 redrawing (Mystery
  // Booster 2 on, FUTURE_REDRAWN_FROM) lands on it as its NEAREST and says
  // why (4.15d) — as the 1997 frame's reprints do.
  "future-redrawn": {
    match: { frames: ["future"], releasedFrom: FUTURE_REDRAWN_FROM },
    reason: "PipGlyph's Future Sight frame is the 2007 printing; this reprint is the 2024 redrawing (brighter colours, the name and type line set lower)",
    blockedBy: "4.15d",
  },
  // The textless promos' colourless rim (TODO 4.42): a colourless card that
  // is neither an artifact nor a land prints a GREY rim (SCH #32, SLP #52),
  // and the `c` master is the artifacts' silver (PF26 #1, SLD #2783).
  "grey-rim": {
    match: { colorCount: { max: 0 }, notKinds: ["land"], noneOf: [{ typeWordsAny: ["artifact"] }] },
    reason: "this printing's colourless rim is grey, and PipGlyph's colourless textless frame is the artifacts' silver",
    blockedBy: "4.42",
  },
  "colour-indicator": {
    match: { colorIndicator: true },
    reason: "PipGlyph doesn't draw the colour indicator yet",
    blockedBy: "4.6",
  },
  // The Universes Beyond dress (TODO 4.25): the smooth, streaked frame
  // Universes Beyond printed from the 2021-11 Secret Lair drops and 40K
  // (2022-10) to Final Fantasy (2025-06), always with the triangle stamp —
  // Scryfall's `security_stamp` is the one field that names it (219 of 224
  // triangle-stamped plain prints read wear it; from Marvel's Spider-Man,
  // 2025-09, Universes Beyond prints the M15 frame with the oval or no
  // stamp). PipGlyph draws it on the plain spell, artifact and land frames
  // (`ub/2015`), on extended art's spell and land frames
  // (`ub/extendedart`, 4.25 — never a coloured artifact, a see-through
  // colourless card, a Vehicle or the Nyx field) and on its Vehicle frame
  // (`ub/vehicle`, a 4.25 follow-up: the plain Vehicles); on any other body —
  // a saga, an adventure, an extended-art or borderless Vehicle, a
  // double-faced card, those extended-art printings — the printing keeps
  // its frame as the nearest. (The words below still say "plain … frames
  // only": unchanged by 4.25 and its follow-ups.)
  "universes-beyond": {
    match: UB_DRESS,
    reason: "this printing wears the Universes Beyond dress, which PipGlyph draws on its plain spell, artifact and land frames only",
    blockedBy: "4.25",
  },
  vehicle: {
    // On either face: a BOT convert's Vehicle back (5.10) prints the plate
    // the back body doesn't draw either.
    match: { anyOf: [{ subtypesAny: ["Vehicle"] }, { backSubtypesAny: ["Vehicle"] }] },
    reason: "PipGlyph doesn't draw the Vehicle P/T plate yet",
    blockedBy: "4.6",
  },
  // The station frame (TODO 4.27a, step 0): Edge of Eternities' Spacecraft
  // and Planets print a frame of their own — the picture under the whole
  // card, a see-through text box cut into bands, a "N+" badge per tier and a
  // black P/T plate inside the tier that makes the card a creature. Scryfall
  // has no layout for it (`layout: normal`): the Station keyword is the one
  // field that names it, on every such printing and on nothing else (91 of
  // 91, Scryfall 2026-10-13 — Doctor Who's "Plane — Spacecraft" cards carry
  // no keyword and no PipGlyph card type). The gap is the DRESSES': the
  // bordered printings have their own rule (`station/2015`, below); the
  // extended-art ones a frame of their own once verified, the borderless and
  // showcase ones the bordered frame as their landing (stationDress; TODO
  // 4.27a step 2) — "this printing's" frame is the dress PipGlyph lacks.
  station: {
    match: { keywordsAny: ["Station"] },
    reason: "PipGlyph doesn't draw this printing's Station frame yet",
    blockedBy: "4.27a",
  },
  // The double-faced marks on a frame that isn't a double-faced body (TODO
  // 5.4): what is left once the transform / modal printings land on their
  // bodies — the saga fronts (NEO's transforming Sagas) and backs (the MOM
  // praetors), the battle fronts and the double-faced tokens (5.5). A
  // walker face (5.13), a colourless face without the Artifact word (5.11)
  // and a modal printing before 5.1b have rules of their own. 5.5 built
  // those bodies; what held the gap last (frames audit 2026-11-22) were
  // FIN's transform cards whose back is a Saga creature — 4.5d's part B,
  // which lands them on the transform front and the saga creature back
  // (`transform/2015`, the borderless ones `borderless/dfc`). Its item
  // stays 4.5d: the `era/2015+dfc` rows logged before part B are FIN's.
  // The extended-art ones keep the `extendedart+dfc` rule (5.7b).
  dfc: {
    match: {
      anyOf: [{ layouts: ["transform", "modal_dfc"] }, { effectsAny: DFC_EFFECTS }],
    },
    reason: "PipGlyph doesn't draw the double-faced marks on this frame yet",
    blockedBy: "4.5d",
  },
  // Lost Caverns of Ixalan's parchment land back (TODO 5.8b, split from 5.8
  // on 2026-12-05): LCI's transform land backs print a parchment frame of
  // their own (the ▼ at the right, cave paintings) that no source has, so
  // the import lands nearest on the plain land back. Ixalan's and Rivals of
  // Ixalan's (the compass family's) land on the Ixalan parchment land back
  // under `transform/parchment/2015` (5.8), which names no such gap.
  // A dark borderless double-faced printing (TODO 5.7) whose face has no
  // borderless body yet — a land face (SLD #1502, SLD #2655's backs) or a
  // sun / moon back (VOW #332–341) — lands on the bordered bodies.
  // Marvel Super Heroes' variant borderless legends (TODO 5.7, the #578
  // check): #355–363 print no title bar (the name floats on the art) and
  // #388–399's backs are comic covers — neither is the borderless title bar
  // the bodies draw; #328–350 are.
  "marvel-variant-face": {
    match: { collectors: { msh: [[355, 363], [388, 399]] } },
    reason: "this Marvel printing's faces aren't the borderless title bar (a floating name, a comic-cover back)",
    blockedBy: "5.7d",
  },
  // Avatar: the Last Airbender's transforming Sagas (TLA #27 / #61 / #117 /
  // #145 / #186 and their promos) print the double-faced saga front under
  // the Nyx starfield (TODO 5.5 (b), measured 2026-10-16); Kamigawa: Neon
  // Dynasty's — which Scryfall marks `enchantment` too — print it plain.
  "nyx-saga-front": {
    match: { sets: ["tla", "ptla"], effectsAny: ["enchantment"] },
    reason: "this saga's front wears the Nyx starfield, which PipGlyph's double-faced saga front doesn't draw",
    blockedBy: "5.5",
  },
  // The transforming double-sided token (TODO 5.5 (c), owner Round 76):
  // MOM's Incubator // Phyrexian (TMOM #16–18, TEOC #15, TFRC #13) prints
  // the ▲ well on its front, the ▼ on its back and the back's 0/0 on the
  // front's text box — PipGlyph draws the plain full-art pair (two tokens
  // back to back) meanwhile; the transform-token body is TODO 5.5 (d).
  "dfc-token-transform": {
    match: { layouts: ["double_faced_token"], subtypesAny: ["Incubator"] },
    reason: "this token transforms: its faces print the transform icons and the back's power and toughness on the front, which PipGlyph's token frames don't draw",
    blockedBy: "5.5d",
  },
  "borderless-dfc-face": {
    match: { dfcLook: "bordered" },
    reason: "PipGlyph's borderless double-faced frames don't have this face yet (a land face, or the 2016–22 icons), so it lands on the bordered frame",
    blockedBy: "5.7",
  },
  "parchment-land-back": {
    match: {
      layouts: ["transform"],
      backTypes: ["land"],
      sets: ["lci"],
    },
    reason: "the Lost Caverns of Ixalan land back prints its own parchment frame, and PipGlyph draws the plain land back",
    blockedBy: "5.8b",
  },
  layout: {
    match: {
      // (…and a Room read as before its frame: main's import, TODO 4.27.)
      // (…and a creature leveler read as before its frame: main's record,
      // TODO 4.5e.)
      // (…and a prototype read as before its frame: main's record, TODO 4.7.)
      anyOf: [{ layouts: UNMODELLED_LAYOUTS }, { subtypesAny: UNMODELLED_SUBTYPES }, { roomBeforeFrame: true }, LEVELER_AS_BEFORE, PROTOTYPE_AS_BEFORE],
    },
    reason: ({ card, facts }) => {
      const room = facts.roomBeforeFrame ? "Room" : facts.subtypes.find((s) => (UNMODELLED_SUBTYPES as readonly string[]).includes(s));
      return `PipGlyph has no ${room ?? card.layout ?? "layout"} layout yet`;
    },
    blockedBy: "4.27",
  },
  // A leveler the leveler frame doesn't draw (TODO 4.5e): the one
  // non-creature leveler, MB2 #620's playtest land, on main's landing (the
  // 2015 era's) — its item is 4.5e's, no longer 4.27's `layout` gap.
  leveler: {
    match: UNDRAWN_LEVELER,
    reason: "PipGlyph's leveler frame draws creatures only",
    blockedBy: "4.5e",
  },
  // The Omen page (TODO 4.27): drawn on the bordered Omen frame (gapDrawnBy)
  // — a gap only where a printing lands elsewhere (the borderless reversible
  // printings, TDM #378–381, on the borderless frame).
  omen: {
    match: { omen: true },
    reason: "an Omen prints its spell on a page of its own, which PipGlyph draws on the bordered Omen frame only",
    blockedBy: "4.27",
  },
  etched: {
    match: { effectsAny: ["etched"] },
    reason: "PipGlyph doesn't have the foil-etched frame yet",
    blockedBy: "4.28",
  },
  // The border (TODO 4.30): white — and since TODO 4.69 gold — is drawn on
  // the 1997 and 2003 frames, silver (4.78) on those and m15 / m15artifact /
  // m15land, and since 4.30b white on the 1993 frame (Unlimited's: a later
  // white drawing there keeps the `later-white-1993` gap) — no gap there
  // (gapDrawnBy) — and nowhere else yet (the 1993 frame's gold, the Pro Tour
  // Collector Set on Fourth Edition's drawing, is 4.30c's: gapItemFor);
  // yellow is 4.15's.
  border: {
    match: { borders: Object.keys(BORDER_WORD) },
    reason: ({ border }) =>
      border === "white" || border === "gold" || border === "silver"
        ? `PipGlyph doesn't print a ${border} border on this frame yet`
        : `PipGlyph doesn't print a ${BORDER_WORD[border] ?? border} border yet`,
    blockedBy: "4.30",
  },
  // The 1993 frame's white border is Unlimited's (TODO 4.30b): drawn on
  // agclassic / alphaland since then (the `border` gap drops there,
  // gapDrawnBy), so a LATER white-bordered printing on the frame — Revised,
  // Summer Magic, Fourth Edition, Chronicles, the starter sets — needs this
  // gap of its own to stay where it landed: nearest, its own flatter
  // drawing not built (the owner's call, 2026-12-09), and imported black.
  "later-white-1993": {
    match: { frames: ["1993"], borders: ["white"], notSets: ALPHA_WHITE_BORDER_SETS },
    reason: "PipGlyph's white-bordered 1993 frame is Unlimited's; this printing is a later, flatter drawing of the frame (Revised, Fourth Edition, Chronicles), which isn't built",
    blockedBy: "4.30c",
  },
  marks: {
    match: { effectsAny: MARK_EFFECTS },
    reason: "PipGlyph doesn't draw this printing's frame mark yet",
    blockedBy: "4.7",
  },
  colourshifted: {
    match: { effectsAny: ["colorshifted"] },
    reason: "PipGlyph doesn't have the colour-shifted frame",
    blockedBy: "4.11",
  },
  // The 1997 frame is the ORIGINAL cards' (TODO 4.10a; owner 2026-10-07, era
  // design D14): from Time Spiral Remastered (2021-03) on, the printings on
  // it carry lighter colours (a white frame at 208 luma against the
  // originals' 157; red, green, artifact and land likewise) on a frame box
  // 3–6 px wider — sixteen white reprints of eight sets, 2021 → 2025.
  // Time Spiral's timeshifted cards (2006) are a REDRAWING of the old frame,
  // not the originals' (21 prints, three per key, against the 4.10a masters:
  // the art window's top sits 9–11 px lower on every key and the text box
  // ends 5–14 px higher, where the originals are within 1–2 px; white, black
  // and green keep the old colours — ΔE 2–3 — but blue is a different,
  // violet blue — ΔE 13 — and red and gold are 7 off). So they land on the
  // frame as its NEAREST, like the 2021+ reprints, and say why.
  // Both gaps read the date, and The List (`plst`) dates its copies 2019 →
  // 2026: a List copy of an ORIGINAL (RETRO_ORIGINAL_SETS) is the original
  // reprinted, so neither gap holds; a List copy of a timeshifted card
  // (TSB-…) is the timeshifted gap's on any date from 2006 — never with no
  // date, as no date gap matches a printing without one.
  "timeshifted-frame": {
    match: {
      frames: ["1997"],
      anyOf: [
        {
          releasedFrom: RETRO_TIMESHIFTED_FROM,
          releasedBefore: RETRO_REPRINT_COLOURS_FROM,
          noneOf: [{ listSources: RETRO_ORIGINAL_SETS }],
        },
        { listSources: RETRO_TIMESHIFTED_LIST_SOURCES, releasedFrom: RETRO_TIMESHIFTED_FROM },
      ],
    },
    reason: "PipGlyph's 1997 frame is the original 1996–2003 printing; the timeshifted frame is a later redrawing (its art sits lower, its blue differs)",
    blockedBy: "4.10e",
  },
  "reprint-colours": {
    match: {
      frames: ["1997"],
      releasedFrom: RETRO_REPRINT_COLOURS_FROM,
      noneOf: [{ listSources: [...RETRO_ORIGINAL_SETS, ...RETRO_TIMESHIFTED_LIST_SOURCES] }],
    },
    reason: "PipGlyph's 1997 frame is the original 1996–2003 printing; this reprint's frame is lighter",
    blockedBy: "4.10e",
  },
  // The 1993 frame is the printing of Alpha → The Dark (TODO 4.10c, proof
  // 3): ONE line in the strip — `Illus. © <artist>` at 70 px beside the P/T
  // — the 1993 symbol drawings and no tap symbol before Revised's tilted T.
  // From Fallen Empires (1994-11) the strip holds two lines, a smaller
  // credit over a Wizards © line (FEM, 4ED, ICE, CHR, HML, ALL read), and
  // from Fourth Edition (1995-04) the sun is today's and {T} the turned
  // arrow. Those printings — and every later one on the frame — land on it
  // as its NEAREST and say why.
  "two-line-footer": {
    match: { frames: ["1993"], releasedFrom: ALPHA_TWO_LINE_FOOTER_FROM },
    reason: "PipGlyph's 1993 frame is the 1993–94 printing (Alpha to The Dark); from Fallen Empires on the frame prints a smaller credit over a second line, and from Fourth Edition today's symbols",
    blockedBy: "4.10h",
  },
  // The nickname plate (TODO 6.3 / 6.3a / 6.3c / 6.3b): drawn by every
  // frame that declares a `nickname` slot (gapDrawnBy) — the bordered M15
  // skeleton since 6.3, the borderless spell, artifact and land frames
  // since 6.3a, the borderless walkers and double-faced fronts since 6.3c,
  // and on their backs the back face's own since 6.3b (a borderless front's
  // back is borderless: the landing's slot is both faces'). What still
  // names it: a borderless double-faced printing whose face has no
  // borderless body yet (`borderless-dfc-face` — SLD #1502, VOW's Dracula
  // series): it lands on the bordered bodies, which print no plate, until
  // 5.7 gives that face its borderless body. (`blockedBy` names 5.7 because
  // those are the only printings that reach the gap today: a rule that lands
  // a flavour-name printing on another frame with no slot changes it.)
  nickname: {
    match: { flavorName: true },
    reason: "PipGlyph prints the nickname plate on its borderless frames, but not on the frame this printing lands on",
    blockedBy: "5.7",
  },
  // The source-material frame's gaps (TODO 4.36 part A): what its prints
  // set that the frame didn't draw. A flavour-named printing (MAR, FCA,
  // TLE, PZA) prints the card's own name in italics under the flavour name,
  // on the art in the same stroke — no plate (not 6.3a's borderless plate);
  // an FCA printing stamps Final Fantasy's Universes Beyond TRIANGLE in a
  // trapezoid notch; the two PMEI media inserts set the type line and text
  // from the bottom up (the boosters' hang from a fixed type line). The
  // first two are DRAWN since 4.36b / 4.36a (gapDrawnBy: the frame's on-art
  // nickname line, its `namedOnly` triangle slot), so they no longer hold a
  // match back once the frame is verified; the insert's still does.
  "source-material-name": {
    match: { flavorName: true },
    reason: "this printing sets the card's own name in italics under its flavour name, which PipGlyph's source-material frame doesn't print yet",
    blockedBy: "4.36",
  },
  "source-material-triangle": {
    match: { stamps: ["triangle"] },
    reason: "this printing stamps the Universes Beyond triangle in its own notch, and PipGlyph's source-material frame draws the oval's",
    blockedBy: "4.36",
  },
  "source-material-insert": {
    match: { promosAny: ["mediainsert"] },
    reason: "this media-insert printing sets its type line and text from the card's foot up, and PipGlyph's source-material frame hangs them from a fixed type line as the booster printings do",
    blockedBy: "4.36",
  },
  // A token's Nyx is a dress of the token frames (4.51: the starfield in the
  // name pill on the M20 design, a textured frame on the 2014–19 one), not
  // the non-token m15nyx frame 4.7 builds — so the token kind names 4.51.
  "nyx-dress": {
    match: {
      kinds: ["token"],
      anyOf: [{ effectsAny: ["enchantment"] }, { collectorIds: NYX_TOKEN_PINS }],
    },
    reason: "PipGlyph doesn't draw the Nyx dress on its token frames yet",
    blockedBy: "4.51",
  },
  // The arch token's tall text box (TODO 4.55, P3 — split out of 4.49 (b),
  // owner 2026-09-29): until 4.55 the import landed on the regular box, the
  // text shrinking to fit (3.29), and the 1.6 log counted the demand. The
  // tall box draws it now (gapDrawnBy) and the `token/tall-box` rule names
  // it once verified; the gap stays for the rows the log holds.
  // Zendikar Rising's full-art basics (TODO 4.40, owner Round 64): the
  // stone-ring design, but every ZNR printing sets its subtype 22–28 px
  // further right than `m15fullartlandzen` (BFZ's) and its bars and name
  // 3–5 px off — NEAREST on that frame even once it is verified.
  "znr-type-line": {
    match: { sets: ["znr"] },
    reason: "Zendikar Rising sets this design's type line further right than PipGlyph's Zendikar full-art basic",
    blockedBy: "4.40",
  },
  "tall-box": {
    match: { kinds: ["token"], collectorIds: TALL_BOX_TOKEN_PINS },
    reason: "PipGlyph doesn't have the tall text box of this token frame yet",
    blockedBy: "4.55",
  },
  // (FIN's Dominants print the `enchantment` effect for their BACK, a saga
  // creature on the textured saga — its starfield the saga creature back's
  // own masters (TODO 4.5d part B): no gap where the printing lands there.)
  nyx: {
    match: { effectsAny: ["enchantment"], notKinds: ["token"], notDfcBackBodies: ["sagacreaturedfcback"] },
    reason: "PipGlyph doesn't draw the Nyx starfield on this frame yet",
    blockedBy: "4.7",
  },
  // Two groups of Nyx printings the Nyx frame (`m15nyx`) doesn't match
  // (owner decision 4, Round 56, 2026-10-13): gaps of the frame the match
  // takes ONCE VERIFIED (nyxOnceVerified), so they land on it, with the
  // starfield, as its NEAREST and say why. Neither is a gap rule of its own
  // (no signature key) and neither is listed before the swap.
  //   • Scryfall's `inverted` effect beside `enchantment` on the plain 2015
  //     frame: ten printings on 2026-10-13 with no other gap — seven promo
  //     packs (THB #353, NEO #508 / #510, DSK #415, TDM #420 / #421 / #424),
  //     PRM #79863, SLD #340 and SCH #45 — and nine more a gap before it
  //     already names (six foil-etched, three yellow-bordered). The flags
  //     suffice: no id is pinned.
  "nyx-inverted": {
    match: { effectsAll: ["enchantment", "inverted"], notKinds: ["token"] },
    reason: "Scryfall marks this printing's frame inverted, which PipGlyph's Nyx frame doesn't claim to match yet",
    blockedBy: "4.7",
  },
  //   • Faceless One (CLB #1, its one printing) prints a tan frame of its
  //     own (189/173/127 on the scan) where the frame's colourless key is
  //     the silver starfield Eldrazi Conscription wears (SOC #131). No
  //     Scryfall field tells the two apart — both colourless, black-
  //     bordered, `enchantment` — so it is pinned.
  "nyx-own-frame": {
    match: { collectorIds: NYX_OWN_FRAME_PINS },
    reason: "this printing has a Nyx frame of its own colour, and PipGlyph's Nyx frame draws the silver one for a colourless card",
    blockedBy: "4.7",
  },
  // The light box (TODO 4.37): a borderless printing Scryfall doesn't flag
  // `inverted` — but a one-off design (BORDERLESS_ONE_OFF_PINS, its own
  // rule before) or a dark box Scryfall left unflagged
  // (UNFLAGGED_DARK_BOX_PINS). The six one-faced light-box printings print
  // their own look (borderless/light-box); this gap is for a light-box
  // printing the registry hasn't pinned yet.
  "light-box": {
    match: { effectsNone: ["inverted"], notCollectorIds: UNFLAGGED_DARK_BOX_PINS },
    reason: "this printing has the light text box, and PipGlyph's has the dark one",
    blockedBy: "4.37",
  },
  // The borderless land's print variations the registry can't read from
  // Scryfall's fields (4.34's skeptic passes): pinned.
  "dark-type-and-box": {
    match: { kinds: ["land"], collectorIds: BORDERLESS_LAND_DARK_PINS },
    reason: "this printing's type bar and text box are dark, and PipGlyph's Borderless Land tints them",
    blockedBy: "4.37",
  },
  "dark-type-bar": {
    match: { kinds: ["land"], collectorIds: BORDERLESS_LAND_DARK_TYPE_BAR_PINS },
    reason: "this printing's type bar is dark, and PipGlyph's Borderless Land tints it",
    blockedBy: "4.37",
  },
  "shadow-box": {
    match: { kinds: ["land"], collectorIds: BORDERLESS_LAND_SHADOW_BOX_PINS },
    reason: "this printing's text box is see-through with a shadow behind the text, and PipGlyph's Borderless Land tints it",
    blockedBy: "4.37",
  },
  "short-box": {
    match: { kinds: ["land"], collectorIds: BORDERLESS_LAND_SHORT_BOX_PINS },
    reason: "this printing has the short text box, and PipGlyph's has the regular one",
    blockedBy: "4.37",
  },
  // The borderless planeswalker's two (4.33). `inverted` (46 of the 245
  // non-showcase printings) stays the light frame's nearest, as the owner
  // decided on 2026-09-26 — although the scans checked (WOE #297, ECL
  // #284, FRA #291 / #300 / #303, SOS #282, 2X2 #333, MKM #335, DSK #328,
  // TDM #398, EOE #287) print the same light rows as the rest; BLC's
  // raised-foil inverted walkers (#93 blue, #94 black, #96 green) print dark
  // name and type bars with white ink in any colour. And a mono-black
  // walker off the pinned light ones prints dark name and type bars with
  // white ink (LIGHT_BLACK_WALKER_PINS).
  inverted: {
    match: { effectsAny: ["inverted"] },
    reason: "Scryfall marks this printing's frame inverted, which PipGlyph's borderless planeswalker doesn't claim to match yet",
    blockedBy: "4.33",
  },
  "dark-bars": {
    match: {
      anyOf: [
        { colorsExactly: ["B"], notCollectorIds: LIGHT_BLACK_WALKER_PINS },
        { collectorIds: DARK_BAR_WALKER_PINS },
      ],
    },
    reason: "this printing has dark name and type bars with white ink, and PipGlyph's borderless planeswalker has light ones",
    blockedBy: "4.33",
  },
  // Two more the scans found that no Scryfall field names: a name lettered
  // across the art (LETTERED_NAME_WALKER_PINS), and an ability box that
  // isn't the one the rows pick (WALKER_ROW_BOX_PINS).
  "lettered-name": {
    match: { collectorIds: LETTERED_NAME_WALKER_PINS },
    reason: "this printing letters its name across the art, and PipGlyph's borderless planeswalker has a name bar",
    blockedBy: "4.33",
  },
  "row-box": {
    match: { collectorIds: WALKER_ROW_BOX_PINS },
    reason: "this printing sets its abilities on the other ability box (regular or tall) than the one PipGlyph picks for its rows",
    blockedBy: "4.33",
  },
  // The fuse bar (TODO 4.7's fuse; the `fuse/2015` rule's): a full-width bar
  // under a fuse split card's halves, which the split frame doesn't draw —
  // its fuse dress does (gapDrawnBy: FrameProfile.fuseBar).
  fuse: {
    match: { kinds: ["split"], keywordsAny: ["Fuse"] },
    reason: "PipGlyph's split frame doesn't draw the fuse bar yet",
    blockedBy: "4.7",
  },
  // Mystery Booster's playtest frame (TODO 4.15's Card Conjurer note; the
  // roadmap's P3 tail): listed by the fuse rule alone — the other playtest
  // printings keep their landing until that item.
  playtest: {
    match: { promosAny: ["playtest"] },
    reason: "a playtest card prints its own playtest frame, which PipGlyph doesn't draw",
    blockedBy: "4.15",
  },
};

/** The base rule, preceded by one `nearest` rule per gap ('era/2015+crown').
 *  A gap rule names the item that finishes the match (its `blockedBy`).
 *  When the base is itself only `nearest` (the M20 token design on the arch
 *  frame, TODO 1.23), the gap rule keeps the base's reason before its own,
 *  and records no FrameMatch.gaps: the frame is a stand-in whatever the
 *  gaps, so the import dialog must still ask (C1 reads the gaps). */
function withGaps(
  base: Rule,
  gaps: readonly GapKey[],
  /** A gap this family's frames wait on another item for (the token
   *  crown: 4.48's pill crown, not 4.6f; the layout frames' two-colour gap:
   *  4.26 on split and aftermath, 4.6f on the rest). */
  blockedByOverride: Partial<Record<GapKey, BlockedBy>> = {},
): Rule[] {
  const exactBase = base.outcome.status === "exact";
  const baseReason = base.outcome.reason;
  return [
    ...gaps.map((gap, index): Rule => {
      const gapReason = GAPS[gap].reason;
      return {
        key: `${base.key}+${gap}`,
        exactLabel: base.exactLabel,
        match: { allOf: [base.match, GAPS[gap].match] },
        outcome: {
          ...base.outcome,
          status: exactBase ? "nearest" : base.outcome.status,
          reason:
            exactBase || baseReason === undefined
              ? gapReason
              : (ctx: Ctx) => `${textOf(baseReason, ctx)}; ${textOf(gapReason, ctx)}`,
          blockedBy: blockedByOverride[gap] ?? GAPS[gap].blockedBy,
        },
        // The earlier gaps didn't hold (first match wins); the later ones are
        // checked at resolve time (FrameMatch.gaps).
        ...(exactBase ? { gaps: gaps.slice(index) } : {}),
        // …and after the swap on a base that is exact once verified.
        ...(!exactBase && base.outcome.exactOnceVerified ? { gapsOnceVerified: gaps.slice(index) } : {}),
        ...(Object.keys(blockedByOverride).length > 0 ? { gapBlockedBy: blockedByOverride } : {}),
        ...(base.undrawnGaps ? { undrawnGaps: base.undrawnGaps } : {}),
      };
    }),
    base,
  ];
}

/**
 * The Universes Beyond extended-art printings the two Universes Beyond
 * extended-art frames draw (TODO 4.25; Scryfall 2026-11-25: 1,120 printings
 * carry `frame:extendedart stamp:triangle` — WHO, PIP, FIN, FIC, LTR, LTC,
 * ACR, 2023–25): a plain black-bordered spell, artifact or land in the dress
 * (UB_DRESS), but none the frames don't draw —
 *   • a Vehicle (its brown plate: the Universes Beyond Vehicle frame is a
 *     follow-up — 14 printings) or a Station printing (its tiers);
 *   • a coloured ARTIFACT, which prints the artifact frame's silver field
 *     with its colour's bars and box (PIP #921, WHO #1065 — the spell frame
 *     paints the colour's frame);
 *   • a colourless card that is neither an artifact nor a land, which prints
 *     a see-through frame (FIN #421, WHO #923 / #332 — the spell frame's
 *     colourless master is the artifact frame);
 *   • the Nyx starfield (the `enchantment` effect: FIC's 13 enchantments),
 *     a foil-etched or inverted dress, a layout or a double-faced card.
 * Those keep the extended-art rule and its `universes-beyond` gap.
 */
const UB_EXTENDED_DRAWS: Match = {
  frames: ["2015"],
  borders: ["black"],
  effectsAny: ["extendedart"],
  effectsNone: ["etched", "inverted", "enchantment"],
  kinds: ["land", "artifact", ...UB_SPELL_KINDS],
  layouts: ["normal"],
  allOf: [UB_DRESS],
  noneOf: [
    GAPS.vehicle.match,
    GAPS.station.match,
    { typeWordsAny: ["artifact"], colorCount: { min: 1 } },
    { colorCount: { max: 0 }, notKinds: ["land"], noneOf: [{ typeWordsAny: ["artifact"] }] },
  ],
};

/**
 * The extended-art printings the extended-art NYX frame draws (TODO 4.72;
 * Scryfall 2026-12-01: 140 printings carry `frame:extendedart
 * frame:nyxtouched` — THB 2020 → TRC 2026): a plain black-bordered,
 * one-faced creature, enchantment or artifact on the 2015 frame, the
 * starfield in the extended frame's field (116 of the 140: DSK #368, FDN
 * #449, MSC #301, CMM #772…). Never a Universes Beyond TRIANGLE printing —
 * FIC's six print the streaked dress with the starfield, which neither the
 * Nyx nor the Universes Beyond extended frame draws (they keep the
 * extended-art rule and its `universes-beyond` gap) — nor a foil-etched or
 * inverted dress, a Vehicle, a Station card, a layout (2 adventures) or a
 * double-faced card (16): those keep the extended-art rule and its gaps.
 */
const EXTENDED_NYX_DRAWS: Match = {
  frames: ["2015"],
  borders: ["black"],
  effectsAll: ["extendedart", "enchantment"],
  effectsNone: ["etched", "inverted"],
  kinds: ["creature", "enchantment", "artifact"],
  layouts: ["normal"],
  noneOf: [UB_DRESS, GAPS.vehicle.match, GAPS.station.match],
};

/**
 * The extended-art printings the extended-art SNOW frame draws (TODO 4.72;
 * Scryfall 2026-12-01: 9 printings carry `frame:extendedart frame:snow`, all
 * Kaldheim 2021 — KHM #340 w, #341 / #344 / #345 u, #348 / #351 b, #361 r,
 * #362 g and the snow land #371): a plain black-bordered, one-faced
 * creature, instant, sorcery or enchantment on the 2015 frame in the snow
 * dress. The snow LAND (KHM #371 Faceless Haven) has no frame of its own
 * here (not built): it keeps the extended-art rule and its landing.
 */
const EXTENDED_SNOW_DRAWS: Match = {
  frames: ["2015"],
  borders: ["black"],
  effectsAll: ["extendedart", "snow"],
  effectsNone: ["etched", "inverted"],
  kinds: ["creature", "instant", "sorcery", "enchantment"],
  layouts: ["normal"],
  noneOf: [UB_DRESS],
};

// Most visible first: the first gap that holds names the reason.
const M15_ERA_GAPS: readonly GapKey[] = [
  "layout",
  "dfc",
  "tall-box",
  "nyx-dress",
  "nyx",
  "etched",
  "border",
  "colourshifted",
  "universes-beyond",
  "crown",
  "vehicle",
  "colour-indicator",
  "two-colour",
  "two-colour-hybrid",
  "marks",
];

const OLD_ERA_GAPS: readonly GapKey[] = [
  "layout",
  "dfc",
  "etched",
  "border",
  "colourshifted",
  "marks",
  "two-colour",
  "two-colour-hybrid",
];

/** A Vehicle that prints the brown plate with white digits (TODO 4.5c): the
 *  Artifact kind on the 2015 frame with the subtype on its front face, off
 *  the one silver-plated print (SILVER_PLATE_VEHICLE_PINS). */
const BROWN_PLATE_VEHICLE: Match = {
  frames: ["2015"],
  kinds: ["artifact"],
  subtypesAny: ["Vehicle"],
  notCollectorIds: SILVER_PLATE_VEHICLE_PINS,
};

/**
 * The Universes Beyond Vehicles the Universes Beyond Vehicle frame draws
 * (TODO 4.25 follow-up, owner approval 2026-12-07; Scryfall 2026-12-06: 44
 * printings — 40K #156–167's seven and their surge foils, LTR #89, PF23 #4,
 * WHO #93 / #171 / #177 / #179 / #187 and their surge foils, PIP #22 / #128
 * / #141 and #550 / #656 / #669, ACR #58 / #68, FIN #24 / #47 / #60 / #64 /
 * #110 / #252 / #267, FIC #45, PFIN #60s / #267s): a brown-plate Vehicle on
 * the plain black-bordered 2015 frame in the Universes Beyond dress, layout
 * `normal` — never a foil-etched or inverted dress (ACR #239 / #252), a
 * double-faced card (FIN #73 / #272's Vehicle backs) or a printing an
 * earlier rule takes (extended art, borderless, the showcases). Every one
 * prints the pack's bronze 'Vehicle Frame' with the colour's streaked bars
 * and box and the brown plate with white digits.
 */
const UB_VEHICLE_DRAWS: Match = {
  ...BROWN_PLATE_VEHICLE,
  borders: ["black"],
  layouts: ["normal"],
  effectsNone: ["etched", "inverted"],
  allOf: [UB_DRESS],
};

/**
 * The extended-art Universes Beyond Vehicles the extended-art Universes
 * Beyond Vehicle frame draws (the 4.25 follow-up's extended-art leftover,
 * 2026-12-10; Scryfall: `t:vehicle frame:extendedart stamp:triangle`, 14
 * printings — WHO #389 / #455 / #458 and their surge foils #980 / #1046 /
 * #1049, PIP #370 / #431 / #436 and #898 / #959 / #964, ACR #167, FIC
 * #116): a brown-plate Vehicle in the Universes Beyond dress on the
 * extended frame, layout `normal`, no etched or inverted dress. Every one
 * prints the extended pack's bronze 'Vehicle Frame' with the colour's
 * streaked bars and box and the brown plate with white digits. (The 2026
 * Marvel / Hobbit / TMNT extended Vehicles carry the oval stamp: no dress.)
 */
const UB_EXTENDED_VEHICLE_DRAWS: Match = {
  ...BROWN_PLATE_VEHICLE,
  borders: ["black"],
  layouts: ["normal"],
  effectsAny: ["extendedart"],
  effectsNone: ["etched", "inverted"],
  allOf: [UB_DRESS],
};

/**
 * The extended-art Vehicles the REGULAR extended-art Vehicle frame draws
 * (TODO 4.5f, 2026-12-10; Scryfall: `t:vehicle frame:extendedart
 * -stamp:triangle`, 35 printings — NEC #39 / #49 / #76, NEO #448 / #458 /
 * #497 / #499 / #500, NCC #158 / #184, SNC #408 / #424 / #438 / #440, CLB
 * #598, MOC #108, LCC #43, LCI #365 / #376 / #384, MKC #338, MKM #417, OTC
 * #66, M3C #56, BLC #71, DFT #423, and the 2026 oval-stamped Universes
 * Beyond runs TMT #278, MSC #321 / #347 / #426 / #433 / #444 / #458, MSH
 * #404, HOB #291): a brown-plate Vehicle on the extended frame, black
 * bordered, layout `normal`, no etched or inverted dress — the Universes
 * Beyond TRIANGLE dress's are UB_EXTENDED_VEHICLE_DRAWS', whose rule comes
 * first (`ub/extendedart/vehicle`). Every one
 * prints the extended pack's bronze 'Vehicle Frame' with the colour's bars
 * and box and the brown plate with white digits; NEC #49, NEO #458 and SNC
 * #438 print the extended frame's SHORT box, which the registry has never
 * read on the extended frame (4.70's 'Extended Art (Shorter Textbox)'):
 * they import as their tall-box twins do.
 */
const EXTENDED_VEHICLE_DRAWS: Match = {
  ...BROWN_PLATE_VEHICLE,
  borders: ["black"],
  layouts: ["normal"],
  effectsAny: ["extendedart"],
  effectsNone: ["etched", "inverted"],
};

/** The gap rule of the Nyx starfield, naming the Nyx frame once it is
 *  verified (TODO 4.7): `<base>+nyx` keeps its match, status, reason and
 *  gaps, and gains `onceVerified: "m15nyx"`, exact after the swap unless a
 *  later gap of the base still holds there (`gapsOnceVerified`: the rule's
 *  own list — its first, the starfield, is drawn on that frame). */
function nyxOnceVerified(rules: Rule[]): Rule[] {
  return rules.map((rule) =>
    rule.gaps?.[0] === "nyx"
      ? {
          ...rule,
          outcome: { ...rule.outcome, onceVerified: "m15nyx", exactOnceVerified: true },
          gapsOnceVerified: [...rule.gaps, ...NYX_FRAME_GAPS],
        }
      : rule,
  );
}

/** What the Nyx frame doesn't match of a printing it draws the starfield
 *  for (GAPS): read after the swap only, and LAST — a gap of the base that
 *  still holds there (foil-etched, a yellow border) keeps naming the
 *  reason. */
const NYX_FRAME_GAPS: readonly GapKey[] = ["nyx-inverted", "nyx-own-frame"];

/** Where such a Vehicle lands when its printing wears a dress PipGlyph has
 *  no Vehicle plate for (borderless, extended art — 7 of 7 and 8 of 8 read
 *  print the brown plate; owner 2026-10-12, round 48): the bordered Vehicle
 *  frame once it is verified in the card's colour, still `nearest` — the
 *  silver artifact frame until then, as before. `dress` names the print. */
const vehicleStandIn = (dress: string): NonNullable<Outcome["landOnOnceVerified"]> => ({
  template: "m15vehicle",
  match: BROWN_PLATE_VEHICLE,
  gap: "vehicle",
  reason: `this printing is ${dress}, and PipGlyph draws the Vehicle plate on its bordered Vehicle frame only`,
});

/** …and the stand-in of a rule whose OWN Vehicle dress exists and only
 *  waits for its tick in the card's colour (the extended-art Vehicle frames,
 *  TODO 4.5f): the same landing, its words saying so — the request log's
 *  "Not yet verified" (withVerification marks it). `frame` names the dress. */
const vehicleDressStandIn = (frame: string): NonNullable<Outcome["landOnOnceVerified"]> => ({
  ...vehicleStandIn("extended art"),
  reason: `PipGlyph's ${frame} frame isn't verified in this colour yet, so the card lands on the bordered Vehicle frame for now`,
});

/** Where a station printing in a dress lands when that dress has no
 *  station frame of its own to land on (TODO 4.27a step 2, as the Vehicle's
 *  stand-in above): the bordered station frame once it is verified in the
 *  card's colour, still `nearest` — the dress's own landing until then.
 *  `template` is the bordered frame of the printings the dress has: the
 *  Spacecraft's (extended art, borderless, TRK #557's showcase) or the
 *  Planet's (the viewport Planets, a showcase of their own). `dress` names
 *  the print, `why` says why the print's own frame is not the landing. */
const stationStandIn = (
  dress: string,
  why: string,
  template: "m15station" | "m15stationland" = "m15station",
): NonNullable<Outcome["landOnOnceVerified"]> => ({
  template,
  match: { allOf: [GAPS.station.match, template === "m15stationland" ? { kinds: ["land"] } : { notKinds: ["land"] }] },
  gap: "station",
  reason: `this printing is ${dress}, and ${why}`,
  // A frame that draws no tiers (extended art, the borderless artifact
  // frame, a showcase stand-in) is never kept over the station frame, even
  // verified (owner Round 66): the tiers would print as plain lines.
  overOwnFrame: true,
});

/** The gap rule of the station frame on a DRESS (TODO 4.27a step 2): `<base>
 *  +station` keeps its match, status, reason and gaps, and gains
 *    • `standIn` — the bordered station frame as its stand-in LANDING once
 *      verified (`landOnOnceVerified`), where the rule's frame is the print's
 *      own dress or an edge-to-edge one (extended art, borderless, the
 *      borderless viewport Planets);
 *    • `own` — the frame named INSTEAD once verified (`onceVerified`): the
 *      extended-art station frame, exact (`exact`) unless a later gap of the
 *      base still holds there (`gapsOnceVerified`: the rule's own list — its
 *      first, the tiers, is drawn on that frame, gapDrawnBy); or, on a
 *      black-bordered showcase whose frame is only the M15 stand-in (TRK
 *      #557), the bordered station frame, still nearest (the showcase's
 *      reason and item stand).
 *  The dress's own verified frame wins over the stand-in (withVerification).
 *  A gap rule of a `nearest` base (the showcases) records no gaps: it is
 *  found by its key. `reason` / `blockedBy` replace the gap's own words and
 *  item where the dress has nothing left to build (the borderless
 *  Spacecraft: its frame exists as a pick, 1.18 keeps it off the landing). */
function stationDress(
  rules: Rule[],
  dress: { standIn?: NonNullable<Outcome["landOnOnceVerified"]>; own?: TemplateSpec; exact?: true; reason?: string; blockedBy?: string },
): Rule[] {
  const { standIn, own, exact, reason, blockedBy } = dress;
  return rules.map((rule) =>
    rule.key.endsWith("+station")
      ? {
          ...rule,
          outcome: {
            ...rule.outcome,
            ...(standIn ? { landOnOnceVerified: standIn } : {}),
            ...(own ? { onceVerified: own } : {}),
            ...(own && exact ? { exactOnceVerified: true as const } : {}),
            ...(reason ? { reason } : {}),
            ...(blockedBy ? { blockedBy } : {}),
          },
          ...(own && exact ? { gapsOnceVerified: rule.gaps } : {}),
        }
      : rule,
  );
}

/** The item a showcase station printing waits on: its own showcase frame
 *  (4.11) — the `station` gap there only says what else the print has. */
const STATION_SHOWCASE: Partial<Record<GapKey, BlockedBy>> = { station: "4.11" };

const showcaseLabel = ({ card, set }: Ctx) =>
  `${card.set_name ?? set.toUpperCase()} showcase`;

const LAYOUT_KINDS: readonly CardKind[] = ["saga", "adventure", "prepare", "omen", "leveler", "prototype", "split", "aftermath", "room", "flip"];

/** The M15-era gaps on a double-faced BODY (TODO 5.4): every M15-era gap but
 *  the double-faced marks, which the body draws (gapDrawnBy). */
const DFC_BODY_GAPS: readonly GapKey[] = M15_ERA_GAPS.filter((gap) => gap !== "dfc");

/** The layout frames whose two parts each print their own colour (TODO
 *  4.26's per-part colour): a two-colour printing on them is not the
 *  two-colour dress (4.6f) the other layout frames wait on. The Room's
 *  doors (TODO 4.27) too: every two-colour Room prints two one-colour doors
 *  (DSK #227 w|u, #230 r|u, #235 r|u). */
const PER_PART_COLOUR_TEMPLATES: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>(["split", "fuse", "aftermath", "room"]);

/** The gap rule of the fuse bar, naming the fuse dress once it is verified
 *  (TODO 4.7's fuse): `fuse/2015+fuse` — every fuse printing on the 2015
 *  frame but a playtest card reaches it — keeps its match, status, reason
 *  and gaps, and gains `onceVerified: "fuse"`, exact after the swap unless
 *  a later gap still holds there (`gapsOnceVerified`: the rule's own list —
 *  its first, the bar, is drawn on that frame, gapDrawnBy; the Universes
 *  Beyond dress of WHO / PIP is not). The playtest rule keeps main's
 *  landing: the playtest frame is a portrait card of its own. */
function fuseOnceVerified(rules: Rule[]): Rule[] {
  return rules.map((rule) =>
    rule.key === "fuse/2015+fuse"
      ? { ...rule, outcome: { ...rule.outcome, onceVerified: "fuse", exactOnceVerified: true }, gapsOnceVerified: rule.gaps }
      : rule,
  );
}
const LAYOUT_TWO_COLOUR_ITEM: BlockedBy = (template) => (template && PER_PART_COLOUR_TEMPLATES.has(template) ? "4.26" : "4.6f");

/** The anatomy gaps of a layout frame on the 2015 border (`layout/2015`),
 *  and the items its two-colour gaps wait on — shared with the fuse rule
 *  (`fuse/2015`, TODO 4.7), whose gaps after its own are these. */
const LAYOUT_2015_GAPS: readonly GapKey[] = [
  "omen",
  "dfc",
  "etched",
  "border",
  "universes-beyond",
  "crown",
  "two-colour",
  "two-colour-hybrid",
  "part-colour",
];
const LAYOUT_2015_GAP_ITEMS: Partial<Record<GapKey, BlockedBy>> = {
  "two-colour": LAYOUT_TWO_COLOUR_ITEM,
  "two-colour-hybrid": LAYOUT_TWO_COLOUR_ITEM,
};

/** The 2014–19 arch token's frames (lib/cards/token-height.ts
 *  ARCH_TOKEN_TEMPLATES: every height, plain and artifact). */
const ARCH_TOKEN_FRAMES: ReadonlySet<FrameTemplate> = new Set(
  Object.values(ARCH_TOKEN_TEMPLATES).flatMap(({ plain, artifact }) => [plain, artifact]),
);

/** The item the 2015 frame's crown gap waits on, per landing frame: a
 *  legendary arch token's crown (GS1 #T1, TGK1 #11; always gold, TDOM #10)
 *  is its own item, 4.53b (frames audit 2026-11-22) — 4.6f's crowns never
 *  reach a token; every other frame keeps the gap's own item. */
const ERA_CROWN_ITEM: BlockedBy = (template) => (template && ARCH_TOKEN_FRAMES.has(template) ? "4.53b" : GAPS.crown.blockedBy);

// ---------------------------------------------------------------------------
// The rules, in order. First match wins.
// ---------------------------------------------------------------------------

/** A 2021+ reprint on the 1997 frame (TODO 4.10e): the base match of the
 *  `retro/reprint` rules. */
const RETRO_REPRINT_MATCH: Match = {
  frames: ["1997"],
  releasedFrom: RETRO_REPRINT_COLOURS_FROM,
  borders: ["black"],
  layouts: ["normal"],
  kinds: RETRO_REPRINT_KINDS,
  notSets: ["plst", "sld", "slc"],
};

/** The four `retro/reprint` rules: each keeps the landing its printings had
 *  before the frame existed (`template`) and names the reprint frame once it
 *  is verified. */
function retroReprintRules(): Rule[] {
  const rule = (key: string, match: Match, template: TemplateSpec): Rule[] =>
    withGaps(
      {
        key,
        exactLabel: "Retro (1997) frame, 2021 reprints",
        match: { allOf: [RETRO_REPRINT_MATCH, match] },
        outcome: {
          status: "nearest",
          template,
          onceVerified: { family: "retroreprint" },
          exactOnceVerified: true,
          reason: "PipGlyph's Retro (2021 reprints) frame isn't verified in this colour yet",
          blockedBy: "4.10e",
        },
      },
      OLD_ERA_GAPS,
    );
  return [
    // The Brothers' War Retro Artifacts (BRR #1–126, Scryfall `masterpiece`):
    // the retro artifact frame, the schematics' art in it.
    ...rule("retro/reprint/masterpiece", { setTypes: ["masterpiece"] }, { family: "m15" }),
    // The Aftermath's six retro showcases (MAT #70–99, Scryfall `showcase`).
    ...rule("retro/reprint/showcase", { effectsAny: ["showcase"] }, { family: "m15" }),
    // A coloured artifact prints its colour's frame on the reprints (owner
    // answer 6: BRC #68, MH3 #401 …); the M15 artifact frame until then.
    ...rule(
      "retro/reprint/coloured-artifact",
      { typeWordsAny: ["artifact"], kinds: ["artifact", "creature"], colorCount: { min: 1 } },
      "m15artifact",
    ),
    ...rule("retro/reprint", {}, { family: "retro" }),
  ];
}

export const FRAME_SIGNATURE_RULES: readonly Rule[] = [
  // --- 1.19 steps 1–2: not a card; unsupported for good -------------------
  {
    key: "substitute-card",
    exactLabel: "Double-faced substitute card",
    match: { typeLineCard: true },
    outcome: {
      status: "unsupported",
      template: "m15",
      reason: "this is a substitute card, not a playable card",
      reject: true,
      forGood: true,
    },
  },
  {
    key: "art-series",
    exactLabel: "Art card",
    match: { layouts: ["art_series"] },
    outcome: {
      status: "unsupported",
      template: "m15",
      reason: "this is an art card, not a playable card",
      reject: true,
      forGood: true,
    },
  },
  {
    key: "no-card-type",
    exactLabel: "Card without a PipGlyph card type",
    match: { noKind: true },
    outcome: {
      status: "unsupported",
      template: "m15",
      reason: "PipGlyph doesn't make this kind of card (planes, schemes, vanguards)",
    },
  },

  // --- 6.23 / 4.52: emblems (layout `emblem`, the emblem kind) -------------
  // 141 printed (Scryfall `t:emblem`, 2026-09-29). The one-offs PipGlyph
  // won't build (4.52's "not planned", logged for 1.6): the Universes
  // Beyond full-bleed emblems (TACR #7, TFIN #24, WFIN #1), The Ring's two
  // faces (TLTR #H13, `double_faced_token`) and the Mystery Booster playtest
  // card (MB2 #513). They import on the emblem kind, nearest its frame.
  {
    key: "emblem/one-off",
    exactLabel: ({ card }) =>
      (card.layout ?? "").toLowerCase() === "double_faced_token"
        ? "Double-faced emblem"
        : (card.promo_types ?? []).includes("playtest")
          ? "Playtest emblem"
          : "Universes Beyond full-bleed emblem",
    match: {
      kinds: ["emblem"],
      anyOf: [{ layouts: ["double_faced_token"] }, { promosAny: ["universesbeyond", "playtest"] }],
    },
    outcome: {
      status: "unsupported",
      template: "emblem",
      reason: "PipGlyph doesn't make this one-off emblem design; the import uses its emblem frame",
    },
  },
  // The first emblems (DKA 2012 → BNG / MD1 2014; 13 printings) print a
  // gold-rimmed "EMBLEM" plaque on the 2003 frame: 4.43 with the old
  // borders (4.52, P3).
  {
    key: "emblem/old-frame",
    exactLabel: ({ frame }) => `${frame} frame emblem`,
    match: { kinds: ["emblem"], frames: ["1993", "1997", "2003"] },
    outcome: {
      status: "nearest",
      template: "emblem",
      reason: "PipGlyph has no emblem frame for this border era yet",
      blockedBy: "4.43",
    },
  },
  // M15 → MH1 (2014-07-18 → 2019-05-30, and The List's pre-M20 prefixes:
  // isM20DesignPrinting, the tokens' rule) print a black "EMBLEM" bar and
  // "Emblem — Ajani": 4.52's later variant (P3, only if people ask).
  {
    key: "emblem/2014-19",
    exactLabel: "2014–19 emblem frame",
    match: { kinds: ["emblem"], frames: ["2015"], m20Design: false },
    outcome: {
      status: "nearest",
      template: "emblem",
      reason: "PipGlyph draws today's emblem frame, not the 2014–19 one with the EMBLEM bar",
      blockedBy: "4.52",
    },
  },
  // M20 on (2019-07-12): today's emblem — the source's name in the dark
  // bar, the spark cut-out, "Emblem" on the type bar. This is 4.52's frame.
  {
    key: "emblem/m20",
    exactLabel: "Emblem frame",
    match: { kinds: ["emblem"], frames: ["2015"], m20Design: true },
    outcome: { status: "exact", template: "emblem" },
  },
  {
    key: "emblem/other",
    exactLabel: ({ frame }) => (frame ? `${frame} frame emblem` : "Emblem"),
    match: { kinds: ["emblem"] },
    outcome: {
      status: "nearest",
      template: "emblem",
      reason: "Scryfall reports a frame PipGlyph doesn't know",
    },
  },

  // --- 4.86: dungeons (type line "Dungeon", the dungeon kind) -------------
  // Five dungeons are printed (Scryfall `t:dungeon`, 2026-12-15), all on the
  // 2015 frame, black-bordered: AFR's three (TAFR #20–22, their oversized
  // twins OAFR #20–22 — the same design bigger), Undercity (TCLB #20, OCLB
  // #20: `double_faced_token`, the Initiative's reminder card on its back —
  // the import takes the dungeon alone) and Baldur's Gate Wilderness (TCLB
  // #0). Each lands on the one dungeon frame in its printing's stone
  // (`printed_dungeon_tone`: stone `c`, slate `u`, moss `g`, amethyst `b`),
  // verified per tone like a colour (finalizeImportMatch — never exact
  // before its tick). Its rules are Oracle's whole text — Undercity's entry
  // line included, which PR 4 draws on the stone above the map.
  // Baldur's Gate Wilderness — an oversized event card with nineteen rooms —
  // has no "Leads to" in Oracle: its paths are only printed, so its rooms
  // make no map the card draws (the save's check refuses them). It imports
  // on the dungeon kind as every dungeon does, the request log counting it.
  {
    key: "dungeon/unmapped",
    exactLabel: "Oversized event dungeon",
    match: { kinds: ["dungeon"], dungeonDrawable: false },
    outcome: {
      status: "unsupported",
      template: "dungeon",
      reason:
        "this dungeon's paths are only printed on the card — its Oracle text doesn't say which room leads where (an oversized event card), so PipGlyph can't draw its map",
    },
  },
  // A dungeon on the 2015 frame whose printed stone PipGlyph doesn't know
  // (none today but Baldur's Gate Wilderness, caught above; a dungeon
  // printed after these) lands on the default stone, or the creator's
  // published one — never called exact for a stone it may not wear. (The
  // reason says only what is known: where it lands is the creator's.)
  {
    key: "dungeon/unknown-stone",
    exactLabel: "Dungeon frame",
    match: { kinds: ["dungeon"], frames: ["2015"], dungeonKnownTone: false },
    outcome: {
      status: "nearest",
      template: "dungeon",
      reason: "PipGlyph doesn't know which stone this dungeon is printed in",
    },
  },
  // The four official dungeons (TAFR / OAFR #20–22: Lost Mine of
  // Phandelver, Dungeon of the Mad Mage, Tomb of Annihilation; TCLB / OCLB
  // #20 Undercity, its entry line drawn since PR 4) — and any other dungeon
  // whose stone the mapper's table knows: the frame itself, exact once the
  // printing's stone is verified.
  {
    key: "dungeon/2015",
    exactLabel: "Dungeon frame",
    match: { kinds: ["dungeon"], frames: ["2015"], dungeonKnownTone: true },
    outcome: { status: "exact", template: "dungeon" },
  },
  {
    key: "dungeon/other",
    exactLabel: ({ frame }) => (frame ? `${frame} frame dungeon` : "Dungeon"),
    match: { kinds: ["dungeon"] },
    outcome: {
      status: "nearest",
      template: "dungeon",
      reason: "Scryfall reports a frame PipGlyph doesn't know",
    },
  },
  {
    key: "frameless/slz",
    exactLabel: "The Zeta Set frameless typeset card",
    match: { sets: ["slz"] },
    outcome: {
      status: "unsupported",
      template: { family: "m15" },
      reason: "The Zeta Set's frameless typeset design",
      forGood: true,
    },
  },
  {
    key: "poster/black",
    exactLabel: "Artist-lettered poster",
    match: { promosAny: ["poster"], borders: ["black"] },
    outcome: {
      status: "unsupported",
      template: { family: "m15" },
      reason: "an artist-lettered poster is a one-off design",
      forGood: true,
    },
  },

  // --- 1.17: border_color borderless ---------------------------------------
  {
    key: "borderless/poster",
    exactLabel: "Artist-lettered borderless poster",
    match: {
      borders: ["borderless"],
      anyOf: [{ promosAny: ["poster"] }, { collectorIds: UNFLAGGED_POSTER_PINS }],
    },
    outcome: {
      status: "unsupported",
      template: { family: "borderless" },
      reason: "an artist-lettered poster is a one-off design",
      forGood: true,
    },
  },
  // A one-off borderless design (owner decision 2026-12-01, #845;
  // BORDERLESS_ONE_OFF_PINS: Secret Lair drops, Marvel's comic-book covers,
  // a serialized card): no frame PipGlyph draws or will make. It imports
  // where it always did — `nearest` on the borderless frame its kind picks,
  // landing on the bordered frame (1.18) — under its own name, never the
  // light-box gap it used to be read as. `forGood`, as the posters: the
  // import's words never promise a frame ("…yet"; lib/creator/
  // import-frame-choice.ts), and the request log files it with the
  // families PipGlyph won't build — off the public list.
  {
    key: "borderless/one-off",
    exactLabel: "One-off borderless design",
    match: { borders: ["borderless"], collectorIds: BORDERLESS_ONE_OFF_PINS },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      reason: "this printing is a one-off design PipGlyph doesn't have",
      forGood: true,
    },
  },
  // The source-material printings (TODO 4.36 part A; Scryfall 2026-12-02:
  // 247 — MAR #1–100, FCA #1–64, TLE #1–61, PZA #1–20 and two PMEI media
  // inserts), one design: every text on the art in a black stroke, a black
  // bottom bar. Until the source-material frame is verified in the card's
  // colour the borderless frame is the nearest (main's answer); once it is,
  // this rule names it (`onceVerified`) and is exact (`exactOnceVerified`) —
  // the import still LANDS where the borderless frame's would (1.18: the
  // art_crop is the bordered window, 626 × 457, or FCA's 625 × 682), and the
  // creator offers the frame (printingTreatmentOffer). Its gaps name what
  // the frame didn't draw: the flavour-named printings' italic name line
  // and FCA's triangle stamp (both drawn since 4.36b / 4.36a — exact once
  // verified), the media inserts' bottom-up text (still nearest).
  ...withGaps(
    {
      key: "borderless/sourcematerial",
      exactLabel: "Source-material frame (text on the art)",
      match: { borders: ["borderless"], promosAny: ["sourcematerial"] },
      outcome: {
        status: "nearest",
        template: { family: "borderless" },
        onceVerified: "sourcematerial",
        exactOnceVerified: true,
        reason: "PipGlyph's source-material frame isn't verified in this colour yet",
        blockedBy: "4.36",
      },
    },
    ["source-material-insert", "source-material-name", "source-material-triangle"],
  ),
  // The Strixhaven Mystical Archive (TODO 4.11 wave 2; Card Conjurer's
  // 'Mystical Archive (STA)' pack): STA #1–63, the English run — 58
  // mono-colour and 5 two-colour instants and sorceries, every one
  // borderless, single-faced, on the 2015 frame, none legendary (Scryfall
  // 2026-10-27). Exact once verified (withVerification). No gap: the five
  // two-colour printings split their colour lines (the template's pair
  // masters, the import's two-colour switch), no crown prints, the oval
  // stamp and the collector line are the template's own. NOT STA #64–126
  // (the Japanese alternate art: a vertical name panel, no title bar —
  // another frame) nor SOA (the 2026 archive inverts the boxes: navy, white
  // text); both stay on the rule below.
  {
    key: "borderless/mystical-archive/sta",
    exactLabel: "Strixhaven Mystical Archive frame",
    match: { borders: ["borderless"], collectors: { sta: [[1, 63]] } },
    outcome: { status: "exact", template: "mysticalarchive" },
  },
  {
    key: "borderless/mystical-archive",
    exactLabel: "Mystical Archive frame",
    match: { borders: ["borderless"], sets: ["sta", "soa"] },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      reason: "PipGlyph doesn't have the Mystical Archive frame yet",
      blockedBy: "4.11",
    },
  },
  {
    key: "borderless/stellar-sights",
    exactLabel: "Stellar Sights borderless frame",
    match: { borders: ["borderless"], sets: ["eos"] },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      reason: "PipGlyph doesn't have the Stellar Sights frame yet",
      blockedBy: "4.11",
    },
  },
  {
    key: "borderless/unsupported-set",
    exactLabel: ({ card, set }) => `${card.set_name ?? set.toUpperCase()} borderless frame`,
    // UST's five textless basics are 1.17's textless borderless basics.
    match: { borders: ["borderless"], sets: ["mp2", "ust", "bot"], singleBasic: false },
    outcome: {
      status: "unsupported",
      template: { family: "borderless" },
      reason: "this set's borderless frame is a one-off design",
    },
  },
  // Bloomburrow: ONE woodland run in WUBRG + gold order, #295–336 (checked
  // by eye 2026-09-28: #315 and #316 print the same vine frame, so 1.17's
  // split at #316 was wrong), and the raised-foil anime legends #343–355
  // (black bars with vine flourishes at their corners: the bloomanime
  // master). #282–294 are the standard borderless run.
  // Exact once verified since TODO 4.11 (layout v69: the footer MSE paints
  // at render time painted under the masters — off BORDER_PENDING_TEMPLATES).
  // A two-colour printing (the eight two-colour legends #327–330 and
  // #333–336; #331 / #332 are three-colour, gold) prints its two colours
  // split down the frame, which the template doesn't draw yet: nearest
  // (two-colour gap), on the gold master. A double-faced printing is nearest
  // too: the frame draws neither a face's triangle nor the back's P/T (dfc).
  ...withGaps(
    {
      key: "showcase/blb/woodland",
      exactLabel: "Bloomburrow woodland showcase",
      match: { borders: ["borderless"], collectors: { blb: [[295, 336]] } },
      outcome: { status: "exact", template: "bloomburrow" },
    },
    ["dfc", "two-colour", "two-colour-hybrid"],
    { dfc: "4.11", "two-colour": "4.11", "two-colour-hybrid": "4.11" },
  ),
  {
    key: "showcase/blb/anime",
    exactLabel: "Bloomburrow anime showcase",
    match: { borders: ["borderless"], collectors: { blb: [[343, 355]] } },
    outcome: { status: "exact", template: "bloomanime" },
  },
  // Exact once verified since TODO 4.11 (Card Conjurer's 'Ring' masters are
  // opaque to every edge: off BORDER_PENDING_TEMPLATES). A two-colour
  // printing (24 of the 60: LTR #316, #318–327, #330 and their twins)
  // prints the colour frames split down the card (the pack's
  // maskRightHalf.png), which the template doesn't draw yet: nearest.
  ...withGaps(
    {
      key: "showcase/ltr/ring",
      exactLabel: "The Lord of the Rings ring showcase",
      match: { borders: ["borderless"], collectors: { ltr: [[302, 331], [794, 823]] } },
      outcome: { status: "exact", template: "lotr" },
    },
    ["two-colour", "two-colour-hybrid"],
    { "two-colour": "4.11", "two-colour-hybrid": "4.11" },
  ),
  // The Doctor Who TARDIS showcase (TODO 4.11 wave 2; Card Conjurer's
  // 'TARDIS' pack): WHO #535–564, their serialized twins #552z–564z (the
  // "z" reads as its number) and their surge-foil twins #1126–1155 — 73
  // printings, every one single-faced and borderless on the 2015 frame,
  // every one a creature but #551 / #1142 TARDIS (an artifact Vehicle), each
  // with the Universes Beyond triangle stamp (Scryfall 2026-10-28). The
  // serial and the surge foil are finishes over the same frame. Exact once
  // verified (withVerification). No gap: the template draws the two-colour
  // dress (its pair masters — print gives a pair's left stripe and brace its
  // first colour, the right ones its second; 21 of the 30 base printings),
  // the triangle stamp and the collector line; the brace the pack calls its
  // crown is on every print, so the masters draw it. No land prints in the
  // run (and the pack's Land frame 404s): none can land here. #551 / #1142
  // TARDIS land here too — their art (the police box's open doors) fills the
  // window past the brace, which the frame draws, as for every other card.
  {
    key: "showcase/who/tardis",
    exactLabel: "Doctor Who TARDIS showcase",
    match: { borders: ["borderless"], collectors: { who: [[535, 564], [1126, 1155]] } },
    outcome: { status: "exact", template: "tardis" },
  },
  // The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B): TDM #327–376,
  // 50 printings, every one borderless, single-faced, on the 2015 frame, a
  // creature, instant, sorcery, enchantment or artifact (no land, walker,
  // saga or token), mono-coloured or three-colour gold, rare or mythic with
  // the oval stamp, no flavour name (Scryfall 2026-12-22). One design: white
  // text with no stroke over the clan's black ink-wash, which runs on into
  // the black body under the type line. Until the clan frame is verified in
  // the card's colour the borderless frame is the nearest (main's answer,
  // its landing by kind); once it is, this rule names it (`onceVerified`)
  // and is exact (`exactOnceVerified`) — and the import LANDS on it: its
  // window (1500 × 1178, the art out of the top and side edges) is wider
  // than tall, which Scryfall's 626 × 457 art_crop fills as it fills the
  // Avatar elemental showcase's (artReachesCardEdge: no edge-to-edge frame,
  // so no bordered landing — resolveFrameSignature's `ownLandingOnceVerified`).
  // No gap: the frame draws every piece of the run (no crown — none prints
  // one —, the oval stamp, the collector line, the set symbol).
  {
    key: "showcase/tdm/clan",
    exactLabel: "Tarkir: Dragonstorm clan showcase",
    match: { borders: ["borderless"], collectors: { tdm: [[327, 376]] } },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      onceVerified: "tdmclan",
      exactOnceVerified: true,
      reason: "PipGlyph's Tarkir: Dragonstorm clan showcase frame isn't verified in this colour yet",
      blockedBy: "4.36",
    },
  },
  // Exact once verified since TODO 4.11 (layout v69: the title bar and the
  // black footer MSE paints at render time built into the masters — off
  // BORDER_PENDING_TEMPLATES). A two-colour printing (#348 Bumi R/G, #351
  // Katara W/U) prints its two colours split down the frame, which the
  // template doesn't draw yet: nearest (two-colour gap), on the gold master.
  // A double-faced printing (#346 Aang, at the Crossroads and #347, transform)
  // is nearest too: the frame draws neither the transform triangle nor the
  // back's P/T (dfc).
  ...withGaps(
    {
      key: "showcase/tla/avatar",
      exactLabel: "Avatar: The Last Airbender elemental showcase",
      // TLE #305–317 (the Eternal-legal companion set) print the same frame,
      // including its only colourless printings (Arcane Signet TLE #315).
      match: { borders: ["borderless"], collectors: { tla: [[336, 353]], tle: [[305, 317]] } },
      outcome: { status: "exact", template: "avatar" },
    },
    ["dfc", "two-colour", "two-colour-hybrid"],
    { dfc: "4.11", "two-colour": "4.11", "two-colour-hybrid": "4.11" },
  ),
  // The Wilds of Eldraine ENCHANTING TALES showcase (TODO 4.11 wave 2; Card
  // Conjurer's 'Enchanting Tales' pack): the bonus sheet WOT #1–63 — 63
  // printings, every one borderless, single-faced, mono-coloured, on the
  // 2015 frame with the `showcase` effect, every one an enchantment (seven
  // Auras, Fraying Sanity's an Aura Curse, and Bitterblossom a Kindred
  // Enchantment — all on the same frame: none needs a body of its own), none
  // legendary (Scryfall 2026-10-27). NOT WOT #64–83 and their confetti-foil
  // twins #84–103: the anime-style borderless reprints of twenty of the same
  // cards (no `showcase` effect) are another design and keep their landing.
  // Exact once verified (withVerification). No gap: the run prints no
  // two-colour, double-faced, crowned or creature card.
  {
    key: "showcase/wot/enchanting-tales",
    exactLabel: "Wilds of Eldraine Enchanting Tales showcase",
    match: { borders: ["borderless"], collectors: { wot: [[1, 63]] } },
    outcome: { status: "exact", template: "enchantingtales" },
  },
  // The Outlaws of Thunder Junction BREAKING NEWS showcase (TODO 4.11 wave 2;
  // Card Conjurer's 'Breaking News' pack): OTJ's bonus sheet, OTP #1–65 —
  // the front page of "The Prosperity Post", borderless on Scryfall, on the
  // 2015 frame (Scryfall 2026-10-28). 63 of the 65 are single-bodied
  // spells, artifacts (a legend, a Vehicle) and a land: exact once verified
  // (withVerification). No gap among them: the template draws the run's
  // two-colour dress (its pair masters — print splits a two-colour page from
  // its first colour to its second, 21 printings), its gold page (four
  // three-colour cards), the crown its one legend wears (#63 Mindslaver:
  // CROWNED_SHOWCASE_SIGNATURES, its own frame's crown only), the oval
  // stamp and the Vehicle's P/T on the pack's box (#64: print draws the
  // same box). Two printings are other bodies on the same page, which the
  // template doesn't draw — nearest, their own gaps, on the borderless frame
  // they landed on before (the split, the planeswalker): #39 Crime //
  // Punishment (a split card, turned) and #50 Oko, Thief of Crowns (a
  // planeswalker). NOT OTP #66–80, the textured-foil reprints of fifteen of
  // the run, which print a borderless frame of their own (`borderless/
  // standard`, unchanged).
  {
    key: "showcase/otp/breaking-news/split",
    exactLabel: "Outlaws of Thunder Junction Breaking News showcase",
    match: { borders: ["borderless"], collectors: { otp: [[1, 65]] }, layouts: ["split"] },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      reason: "PipGlyph's Breaking News frame has no split layout yet",
      blockedBy: "4.11",
    },
  },
  {
    key: "showcase/otp/breaking-news/planeswalker",
    exactLabel: "Outlaws of Thunder Junction Breaking News showcase",
    match: { borders: ["borderless"], collectors: { otp: [[1, 65]] }, kinds: ["planeswalker"] },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      reason: "PipGlyph's Breaking News frame has no planeswalker body yet",
      blockedBy: "4.11",
    },
  },
  {
    key: "showcase/otp/breaking-news",
    exactLabel: "Outlaws of Thunder Junction Breaking News showcase",
    match: { borders: ["borderless"], collectors: { otp: [[1, 65]] } },
    outcome: { status: "exact", template: "breakingnews" },
  },
  // Edge of Eternities' ten "viewport" Planets (EOE #277–285, #372–380) are
  // station cards on a showcase of their own: they keep this rule's landing
  // and item, and say the station frame is missing too (STATION_SHOWCASE).
  // Since TODO 4.27a step 2 their import lands on the bordered Planet frame
  // once that is verified in the card's colour (stationDress: the tiers
  // drawn, still nearest — the viewport design itself is 4.11's).
  ...stationDress(
    withGaps(
      {
        key: "borderless/showcase",
        exactLabel: (ctx) => `${showcaseLabel(ctx)} (borderless)`,
        match: { borders: ["borderless"], effectsAny: ["showcase"] },
        outcome: {
          status: "nearest",
          template: { family: "borderless" },
          reason: "PipGlyph doesn't have this set's showcase frame yet",
          blockedBy: "4.11",
        },
      },
      ["station"],
      STATION_SHOWCASE,
    ),
    { standIn: stationStandIn("a showcase", "PipGlyph draws the tiers on its bordered Planet frame", "m15stationland") },
  ),
  // The borderless TEXTLESS basics (Scryfall 2026-11-30: 50 printings) land
  // where the borderless basics do (`borderless/basic`: the borderless
  // full-art basic, the import on the land frame — 1.18), never on the
  // textless land frame, which is the black-bordered promos' look (TODO
  // 4.42: a black ring and a coloured rim). One design is a family of its
  // own and a candidate frame (TODO 4.37): Edge of Eternities' — the name
  // in a pill at the foot, the mana symbol in a disc at its left end — on
  // EOE #262–266 / #367–371 and SLD #2418–2420 / #2441–2442 / #2754–2758
  // (20, checked by eye). The other 30 are each their set's own design:
  // ONE #365–369, SLD #1950–1954, UNF #235–244 / #491–495, UST #212–216.
  {
    key: "borderless/basic/textless/eoe",
    exactLabel: "Edge of Eternities borderless textless basic land",
    match: {
      borders: ["borderless"],
      singleBasic: true,
      textless: true,
      collectors: { eoe: [[262, 266], [367, 371]], sld: [[2418, 2420], [2441, 2442], [2754, 2758]] },
    },
    outcome: {
      status: "nearest",
      template: "fullartland",
      reason: "this printing is Edge of Eternities' borderless textless basic (the name in a pill with the mana disc), which PipGlyph doesn't have yet",
      blockedBy: "4.37",
    },
  },
  {
    key: "borderless/basic/textless",
    exactLabel: "Textless borderless basic land",
    match: { borders: ["borderless"], singleBasic: true, textless: true },
    outcome: {
      status: "nearest",
      template: "fullartland",
      reason: "each set prints its own borderless textless basic design",
      blockedBy: "4.11",
    },
  },
  {
    key: "borderless/basic/two-bar",
    exactLabel: "Borderless full-art basic land (title bar + type bar)",
    match: { borders: ["borderless"], singleBasic: true, collectors: { fra: [[382, 396]] } },
    outcome: {
      status: "nearest",
      template: "fullartland",
      reason: "this printing's bars are dark, and PipGlyph's are light (owner decision)",
      blockedBy: "4.39",
    },
  },
  {
    key: "borderless/basic",
    exactLabel: "Borderless full-art basic land",
    match: { borders: ["borderless"], singleBasic: true },
    outcome: {
      status: "nearest",
      template: "fullartland",
      reason: "each set prints its own borderless basic design",
      blockedBy: "4.11",
    },
  },
  // The borderless textless spells and lands (Scryfall 2026-11-30: MSH #385,
  // SPM #242, TRK #1701–1706 and #1701D, TLA #359–362, FIN #551f, SLD #806): each a
  // headliner or showcase design of its own — a title bar and a type bar
  // over art to the card's edge, no text box. Their nearest is PipGlyph's
  // BORDERLESS textless frame once it is verified in the card's colour
  // (TODO 4.37: the textless look those designs share, measured on them —
  // nearest, as none is that design), the textless promo frame until then
  // (no text drawn either). The import LANDS on the textless promo frame
  // both ways (1.18: thirteen of the fifteen crop to the 626 × 457 window;
  // MSH #385 and FIN #551f crop tall), and the creator offers the borderless
  // textless frame (printingTreatmentOffer). A land keeps the textless land
  // frame (the family's pick): SLD #806 Command Tower is a design of its own.
  // What the match SAYS follows the frame it names: on the textless promo
  // frame, main's difference (its black border, no type bar) and 4.37 —
  // the item whose frame, once verified, takes over; on the borderless
  // textless frame, the printing's own design and 4.11
  // (`nearestOnceVerified`, swapped in with the frame). The land, which no
  // frame of 4.37 takes over, waits on 4.11 from the start.
  // OTHER_DESIGN_SIGNATURES: once the borderless frame is named, the toast
  // and the chooser name the printing's own design, never a cropped window.
  {
    key: "borderless/textless",
    exactLabel: "Borderless textless showcase frame",
    match: { borders: ["borderless"], textless: true },
    outcome: {
      status: "nearest",
      template: { family: "textless" },
      onceVerified: { family: "borderlesstextless" },
      reason: "this printing is borderless with a type bar, and PipGlyph's textless frame is the black-bordered promos' (a black border and a coloured rim, no type bar)",
      blockedBy: (template) => (template === "m15textlessland" ? "4.11" : "4.37"),
      nearestOnceVerified: {
        reason: "this printing's borderless textless design is its own (a headliner or showcase run), which PipGlyph doesn't have",
        blockedBy: "4.11",
      },
    },
  },
  // …and the textless borderless printings Scryfall doesn't flag `textless`
  // (BORDERLESS_TEXTLESS_UNFLAGGED_PINS: the Zndrsplt / Okaun thick cards):
  // the same two states, in words of their own — they print NO type bar,
  // only the title bar and the P/T plate over the art, so they stay nearest
  // on the borderless textless frame too (its type bar is the difference;
  // their design is their own, 4.11) — and the landing they always had kept
  // (`landOn`: the kind's M15 standard, where the borderless frame's 1.18
  // landing put them) in both states, never moved onto either textless
  // frame by a relabel (keepsRuleLanding in resolveFrameSignature).
  // OTHER_DESIGN_SIGNATURES, as `borderless/textless`.
  {
    key: "borderless/textless/unflagged",
    exactLabel: "Borderless textless showcase frame",
    match: { borders: ["borderless"], collectorIds: BORDERLESS_TEXTLESS_UNFLAGGED_PINS },
    outcome: {
      status: "nearest",
      template: { family: "textless" },
      onceVerified: { family: "borderlesstextless" },
      landOn: { family: "m15" },
      reason: "this printing is borderless with only its title bar and P/T plate over the art, and PipGlyph's textless frame is the black-bordered promos' (a black border and a coloured rim)",
      blockedBy: "4.37",
      nearestOnceVerified: {
        reason: "this printing's borderless textless design is its own (a thick card: its title bar and P/T plate over the art, no type bar), which PipGlyph doesn't have",
        blockedBy: "4.11",
      },
    },
  },
  // A transform / modal printing with a PLANESWALKER face (TODO 5.4; owner
  // 2026-10-02, Q2: the walker faces wait — 5.13, ask first): the front
  // imports alone on its standard frame, the back is dropped
  // (droppedFaceOf), and this row in the request log counts the ask.
  // Before the borderless rules: a borderless walker DFC waits on 5.13 first.
  {
    key: "dfc/walker",
    exactLabel: "Double-faced planeswalker",
    match: { dfcBlocked: ["walker-face"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph's double-faced planeswalker frames aren't built yet — the front face imports on its own",
      blockedBy: "5.13",
    },
  },
  // A colourless face without the Artifact word on a TRANSFORM body (EMN's
  // Eldrazi backs, TLA's Aang backs): the printing's frame IS the
  // double-faced body (a front-body row may be verified against its front),
  // but the body's `c` is the artifact master standing in (design D2) and
  // the see-through frame is 5.11, so the import LANDS on the standard
  // (`landOn`: today's landing, a legacy back) rather than giving the face
  // a colour the print doesn't have. STX #6 Wandering Archaic, the modal
  // card, left this rule with TODO 5.11a: the modal bodies' `c` IS the
  // see-through frame, so `modal/2015` names it exact, once its `c` rows
  // are ticked again (finalizeImportMatch).
  {
    key: "dfc/colourless-face",
    exactLabel: "Double-faced card with a colourless face",
    match: { dfcBlocked: ["colourless-face"] },
    outcome: {
      status: "nearest",
      template: { family: "dfc" },
      landOn: { family: "m15" },
      reason: "a colourless double-faced face without the Artifact word prints the see-through frame, which PipGlyph doesn't draw yet",
      blockedBy: "5.11",
    },
  },
  // The borderless transform / modal faces (TODO 5.7). The DARK look
  // (`inverted`: 98 of the 134 plain printings — ECL, FIN, TLA, MSH, SPM …)
  // is exact on the borderless bodies the mapper puts the faces on
  // (dfcImportOf: both faces need one) once both are verified in their
  // colours (finalizeImportMatch: until then the import lands on the
  // bordered bodies, as before 5.7); a face with no borderless body (a land
  // face, a sun / moon back) lands on the bordered bodies with the
  // `borderless-dfc-face` gap. The LIGHT look (ZNR / KHM pathways, SLD
  // #1155–1212, STX's walkers) stays nearest on the bordered bodies.
  ...withGaps(
    {
      key: "borderless/dfc",
      exactLabel: "Borderless double-faced card",
      match: {
        borders: ["borderless"],
        effectsAny: ["inverted"],
        anyOf: [{ layouts: ["transform", "modal_dfc"] }, { effectsAny: DFC_EFFECTS }],
      },
      outcome: { status: "exact", template: { family: "dfc" } },
    },
    // (…and the nickname plate, read off the front face since 6.3a and
    // drawn by both borderless fronts since 6.3c — LMAR #3 and SLD #1612
    // are exact on them; SLD #1502 and VOW's Dracula series keep it beside
    // their `borderless-dfc-face` gap, on the bordered bodies they land on.
    // Since 6.3b the borderless BACKS print the back face's own nickname
    // too — LMAR #3's "Man-Wolf", SLD #1612's "KING OF WOLVES" — so those
    // two are exact on both faces; every printing whose back has a flavour
    // name names one on its front as well (Scryfall, 2026-12-22), so the
    // front's stays the gap's test.)
    ["marvel-variant-face", "borderless-dfc-face", "nickname", ...DFC_BODY_GAPS.filter((gap) => gap !== "border" && gap !== "universes-beyond")],
  ),
  {
    key: "borderless/dfc/light",
    exactLabel: "Borderless double-faced card (light)",
    match: {
      borders: ["borderless"],
      anyOf: [{ layouts: ["transform", "modal_dfc"] }, { effectsAny: DFC_EFFECTS }],
    },
    outcome: {
      status: "nearest",
      template: { family: "dfc" },
      reason: "PipGlyph doesn't draw the light borderless double-faced look yet",
      blockedBy: "5.7",
    },
  },
  // The light borderless planeswalker (4.33; 199 of the 245 non-showcase
  // printings: Oko ELD #271, Basri Ket M21 #280), regular or tall by its
  // ability rows. Like every edge-to-edge frame it lands on its bordered
  // twin, m15pw (1.18), and is exact only once verified in the card's colour
  // (withVerification). `inverted` printings (Ashiok WOE #297, Ajani ECL
  // #284) are the light frame's nearest (owner decision 2026-09-26), the
  // dark-barred black walkers too (LIGHT_BLACK_WALKER_PINS; PS19 #207 in
  // gold), a two-colour walker's split frame (Oko, Saheeli BRO #294) is
  // 4.6's, and — last, so no earlier key moves — a lettered name (SLD #1619
  // / #1622) and a printed box the rows don't pick (MED #WS2, UNF #275 /
  // #526, PS19 #207). A flavour-name walker (SLD #807, #1585–#1598) prints
  // its nickname on 6.3c's plate under the pill: its `nickname` gap is
  // drawn there (gapDrawnBy), exact once verified.
  ...withGaps(
    {
      key: "borderless/planeswalker",
      exactLabel: "Borderless planeswalker",
      match: { borders: ["borderless"], kinds: ["planeswalker"] },
      outcome: { status: "exact", template: { family: "borderless" } },
    },
    ["inverted", "dark-bars", "etched", "nickname", "colour-indicator", "two-colour", "two-colour-hybrid", "lettered-name", "row-box"],
  ),
  // A nonbasic land (4.34): the borderless land frame — exact once it is
  // verified in the card's colour (withVerification: `nearest`, "not yet
  // verified", until then), and like the spells' frame its art reaches the
  // card edge, so the import lands on the bordered land frame (1.18) with
  // Borderless Land offered once verified. The two-colour lands — MID #281,
  // OTJ #304, the RVR shocks, the MKM surveil lands, the MH3 fetch lands:
  // 119 of the 192 on Scryfall 2026-10-06 — print a split pinline and box
  // on grey bars, which the frame draws since 4.56 (its pair masters, riding
  // the `m` tick): their `two-colour` gap is no gap any more (gapDrawnBy),
  // and they are exact like the mono lands, the pair and the switch on the
  // import patch. Four print variations are pinned `nearest` (Scryfall has
  // no field for any): the spells' dark type bar and box (TDM, WOE, ACR,
  // EOE, many SLD drops), a dark type bar alone over the tinted box (FRA
  // #380–381, four SLD drops), 2025's shadow box under the land's own bars
  // (every two-colour run from the SPG fetch lands on: ECL, SOS, MSH, FRA
  // #397–401) and the short box (the SNC triomes, UNF's shock lands, SLD
  // #456–460) — 4.37's variants. The crowned and nicknamed ones (LTR #343 /
  // #754, HOC #50 / #90, LTC's Bag End) keep their crown / nickname gap: no
  // crowned twin of the land masters exists.
  ...withGaps(
    {
      key: "borderless/land",
      exactLabel: "Borderless land",
      match: { borders: ["borderless"], kinds: ["land"] },
      outcome: { status: "exact", template: { family: "borderless" } },
    },
    ["etched", "nickname", "crown", "nyx", "two-colour", "two-colour-hybrid", "short-box", "dark-type-and-box", "dark-type-bar", "shadow-box", "light-box"],
  ),
  // The borderless Rooms (TODO 4.27, Room PR 2b; DSK #334–343, every one
  // `inverted`, Scryfall 2026-12-02 — no other borderless Room exists):
  // until the Room's borderless dress is verified in each door's colour
  // (finalizeImportMatch: a layout skin drawn in each part's colour), the
  // Room frame, nearest; once it is, this rule names the dress
  // (`onceVerified`) and is exact (`exactOnceVerified`) — the import still
  // LANDS on the Room frame (1.18: Scryfall's art_crop is the plain Room's
  // window, 808 × 280) and the creator offers the dress. Main's record of a
  // Room short of the frame (`roomBeforeFrame`, kind enchantment) is
  // `borderless/layout`'s, below, as before.
  {
    key: "borderless/room",
    exactLabel: "Borderless Room",
    match: { borders: ["borderless"], kinds: ["room"] },
    outcome: {
      status: "nearest",
      template: "room",
      onceVerified: "m15borderlessroom",
      exactOnceVerified: true,
      reason: "PipGlyph's borderless Room isn't verified in this colour yet",
      blockedBy: "4.27",
    },
  },
  {
    key: "borderless/layout",
    exactLabel: "Borderless layout card",
    match: {
      borders: ["borderless"],
      anyOf: [
        { kinds: LAYOUT_KINDS },
        { layouts: UNMODELLED_LAYOUTS },
        { subtypesAny: UNMODELLED_SUBTYPES },
        { roomBeforeFrame: true },
        // The Secret Lair levelers (TODO 4.5e: SLD #1222, #1281): the
        // Leveler kind (LAYOUT_KINDS) lands on the leveler frame, and its
        // record of main's landing — the creature kind — where main did.
        { layouts: ["leveler"] },
        // (…and a prototype, TODO 4.7 — none is printed borderless.)
        { layouts: ["prototype"] },
      ],
    },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      reason: "PipGlyph doesn't have the borderless layout frames yet",
      blockedBy: "4.38",
    },
  },
  {
    key: "borderless/token",
    exactLabel: "Borderless token",
    match: { borders: ["borderless"], kinds: ["token"] },
    outcome: {
      status: "nearest",
      // The bordered 2014–19 arch the printing's type words and text pick
      // (archTokenFrame): the artifact dress for a Treasure, the text box
      // for a token that prints text (4.49 (b), owner decision 5) — never
      // its text on the textless arch's scrim.
      template: { family: "m15" },
      // …and, once the full-art token design is verified in the card's
      // colour (1.23, token design 4: every borderless token is an M20+
      // printing — WONE, WMOM, SLD, 19 of 19 on Scryfall 2026-09-29), that
      // design at the height its text asks for: still `nearest` (the
      // borderless dress is 4.37), but the bordered design it prints.
      onceVerified: { family: "m20" },
      reason: "PipGlyph doesn't have the borderless token frame yet",
      blockedBy: "4.37",
    },
  },
  // A borderless Vehicle (63 printings + 4 nicknamed, Scryfall 2026-10-12)
  // prints the brown plate on no frame at all: it stays `nearest` on the
  // borderless artifact frame (the `vehicle` gap — no borderless Vehicle
  // plate exists), and its bordered landing (1.18) is the Vehicle frame once
  // that is verified in its colour, the silver artifact frame until then
  // (`landOnOnceVerified`; the gap rules inherit it).
  // A borderless Spacecraft (EOC #1 Hearthhull, #2 Inspirit) floats the
  // station frame's bands, badges and plate over the art: the `station`
  // gap first — the most visible miss. PipGlyph draws that dress since TODO
  // 4.27a step 2 (`m15borderlessstation`), but as every edge-to-edge frame
  // it is no import's landing (Scryfall's art crop is the window: 1.18), so
  // the import lands on the BORDERED station frame once that is verified in
  // the card's colour (stationDress, as the borderless Vehicle does), the
  // artifact frame before. Nothing is left to build (frames audit
  // 2026-11-22): the words say where it lands and where the borderless
  // frame is, the item is 1.18's landing rule, and a request row logged on
  // the bordered Station frame is answered (`answersRows`).
  // The light-box spells (TODO 4.37, BORDERLESS_LIGHT_BOX_PINS: Secret
  // Lair's 2026 run) — the light type bar and box under a coloured title
  // bar — are `nearest` on the borderless frame, the `light-box` gap's
  // landing, until the borderless light box is verified in the card's
  // colour; then the match names that frame (`onceVerified`), still
  // `nearest`: its title bar is light. Like every edge-to-edge frame both
  // land on the bordered frame (1.18), with the light box offered once
  // verified. Every other borderless printing without `inverted` keeps the
  // `light-box` gap below.
  {
    key: "borderless/light-box",
    exactLabel: "Borderless frame with the light text box",
    match: { borders: ["borderless"], layouts: ["normal"], collectorIds: BORDERLESS_LIGHT_BOX_PINS },
    outcome: {
      status: "nearest",
      template: { family: "borderless" },
      onceVerified: "m15borderlesslight",
      reason: "this printing sets its light type bar and text box under a title bar in its colour, and each of PipGlyph's borderless frames is dark or light from the title bar down",
      blockedBy: "4.37",
    },
  },
  ...stationDress(
    withGaps(
      {
        key: "borderless/standard",
        exactLabel: "Borderless frame",
        match: { borders: ["borderless"] },
        outcome: { status: "exact", template: { family: "borderless" }, landOnOnceVerified: vehicleStandIn("borderless") },
      },
      // (The Omen page first, TODO 4.27: a borderless reversible Omen
      // printing, TDM #378–381, imports its creature on the borderless frame
      // — its Omen page is no part of that frame.)
      ["omen", "station", "etched", "nickname", "crown", "nyx", "vehicle", "colour-indicator", "two-colour", "two-colour-hybrid", "light-box"],
    ),
    {
      standIn: {
        ...stationStandIn("borderless", "it lands on the bordered Station frame; the borderless Station frame can be picked in the creator"),
        answersRows: true,
      },
      reason: "a borderless Spacecraft lands on the bordered Station frame once that is verified in its colour; the borderless Station frame can be picked in the creator",
      blockedBy: "1.18",
    },
  ),

  // --- 1.19 steps 3–7: the other full-art and textless printings ----------
  {
    key: "japan-showcase",
    exactLabel: "Japan showcase",
    match: { promosAny: ["japanshowcase"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: ({ border }) =>
        border === "white"
          ? "PipGlyph doesn't have the Japan showcase frame or a white border yet"
          : "PipGlyph doesn't have the Japan showcase frame yet",
      blockedBy: "4.36",
    },
  },
  {
    key: "token/old-frame",
    exactLabel: ({ frame }) => `${frame} frame token`,
    // 1993 too since TODO 4.54 retired "alphatoken" (no such print exists:
    // only a hand-built or mislabelled printing reaches it).
    match: { frames: ["1993", "1997", "2003"], kinds: ["token"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph has no token frame for this border era yet",
      blockedBy: "4.43",
    },
  },
  // --- 1.23: the 2015-frame tokens ------------------------------------------
  // WOE's Role cards (TWOE #15–17, TWOC #1–2, plst TWOE-17) are Scryfall's
  // `flip` layout: two Roles, one upside down. The import takes the front
  // Role on the token kind (the owner's override of 1.21's B2, for Roles
  // only) and logs the printing; no two-Role layout is planned (4.51).
  {
    key: "token/role",
    exactLabel: "Role token card (two Roles, one upside down)",
    match: { kinds: ["token"], layouts: ["flip"] },
    outcome: {
      status: "unsupported",
      template: { family: "m15" },
      reason: "PipGlyph doesn't make a card with two Roles; the import takes the front Role",
    },
  },
  // Token types the token frames don't print (logged for 1.6): "Token
  // Planeswalker — Jace" (TFRA #5, loyalty abilities), "Token Land" (TDSK
  // #16, TECL #11) and "Token Land Creature" (TBRO #3, TM3C #19, TFRA #9).
  {
    key: "token/other-type",
    exactLabel: ({ facts }) =>
      facts.cardTypes.has("planeswalker") ? "Planeswalker token" : "Land token",
    match: { kinds: ["token"], typeWordsAny: ["planeswalker", "land"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: ({ facts }) =>
        facts.cardTypes.has("planeswalker")
          ? "PipGlyph's token frames don't print a planeswalker token's loyalty yet"
          : "PipGlyph's token frames don't print a land token yet",
    },
  },
  // Every token from Core Set 2020 on wears the full-art token design (4.48 /
  // 4.50): its template at the height the text asks for, the artifact one
  // for an Artifact (the "m20" family). Until that template is verified in
  // the card's colour the 2014–19 arch (m15token, or its text box or
  // artifact dress) is the nearest; once it is, this rule names it instead
  // (`onceVerified`) and is exact (`exactOnceVerified`), a gap still naming
  // the item that finishes the match. The earlier 2015-frame tokens ARE the
  // arch: era/2015, exact.
  ...withGaps(
    {
      key: "token/m20",
      exactLabel: "M20 full-art token frame",
      match: { frames: ["2015"], kinds: ["token"], m20Design: true },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: { family: "m20" },
        exactOnceVerified: true,
        reason: "PipGlyph's full-art token frame isn't verified yet",
        blockedBy: "4.48",
      },
    },
    ["dfc-token-transform", "nyx-dress", "border", "crown", "two-colour", "two-colour-hybrid"],
    // The M20 token's crown is its own floating crown round the name pill
    // (TFDN #13) and its two-colour look a central split (TMKM #10) —
    // never the arch's (4.6f): 4.48's, drawn by the m20token* templates
    // since its last pieces (M20_TOKEN_CROWN, the `<pair>` masters). Until
    // the full-art template is verified in the card's colour the arch stands
    // in and the gap names 4.48; after, the gap is drawn there (gapDrawnBy:
    // onceVerifiedMatch is exact). No token prints the hybrid dress (no cost).
    { crown: "4.48", "two-colour": "4.48", "two-colour-hybrid": "4.48" },
  ),
  // The 2014–19 arch tokens that print the TALL text box (TODO 4.55: the 21
  // pinned printings, TALL_BOX_TOKEN_PINS — Scryfall can't tell the height
  // and the text length doesn't: the SOI Clue's 39 characters print tall).
  // Until the arch's tall box is verified in the card's colour the regular
  // box is the nearest — where the import always landed (the `tall-box`
  // gap's answer before 4.55: the text shrinks to fit); once it is, this
  // rule names the tall box instead (`onceVerified`) and is exact
  // (`exactOnceVerified`), every other M15-era gap still naming its item.
  ...withGaps(
    {
      key: "token/tall-box",
      exactLabel: "2014–19 token, tall text box",
      match: { frames: ["2015"], kinds: ["token"], collectorIds: TALL_BOX_TOKEN_PINS },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: { family: "tokentall" },
        exactOnceVerified: true,
        reason: "PipGlyph's tall text box token frame isn't verified yet",
        blockedBy: "4.55",
      },
    },
    M15_ERA_GAPS.filter((gap) => gap !== "tall-box"),
  ),
  {
    key: "fullart/basic/coloured-border",
    exactLabel: "Full-art basic land with a coloured border",
    match: { fullArt: true, singleBasic: true, borders: ["yellow", "white", "silver", "gold"] },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      reason: ({ border }) => `PipGlyph doesn't print a ${border} border yet`,
      blockedBy: "4.30",
    },
  },
  {
    key: "fullart/basic/per-set",
    exactLabel: ({ card, set }) => `${card.set_name ?? set.toUpperCase()} full-art basic land`,
    match: {
      fullArt: true,
      singleBasic: true,
      anyOf: [
        { sets: PER_SET_BASIC_SETS },
        { collectors: { unf: [[486, 490]] } },
        { frames: ["1997"] },
        { collectorIds: { plst: ["UGL-84", "UNH-139"] } },
      ],
    },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      reason: "this set prints its own full-art basic design",
      blockedBy: "4.11",
    },
  },
  // The older full-art basic designs (TODO 4.40 / 4.41). Each lands where it
  // always did — the 2022 design, `m15fullartland` — until its own template
  // is verified in the card's colour; then the rule names it
  // (`onceVerified`): exact for the looks it reproduces (the stone ring, the
  // SNC ring, the plain bar), still nearest for the ones it only comes
  // closest to (MH1's snow bars, BRO, MID / VOW's dark bars, ZEN / J14 on
  // the 2003 frame) — their reasons hold on either frame.
  {
    key: "fullart/basic/split-bar/2003",
    exactLabel: "Zendikar full-art basic land (2003 frame)",
    match: { fullArt: true, singleBasic: true, sets: SPLIT_BAR_BASIC_2003_SETS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandzen",
      reason: "PipGlyph doesn't have this full-art basic on the 2003 border yet",
      blockedBy: "4.43",
    },
  },
  // ZNR is the same design with its type line set further right (owner
  // Round 64): `fullart/basic/split-bar+znr-type-line`, nearest on the
  // stone ring before and after it is verified.
  ...withGaps(
    {
      key: "fullart/basic/split-bar",
      exactLabel: "Zendikar-style full-art basic land (split type bar)",
      match: { fullArt: true, singleBasic: true, sets: SPLIT_BAR_STONE_BASIC_SETS },
      outcome: {
        status: "nearest",
        template: "m15fullartland",
        onceVerified: "m15fullartlandzen",
        exactOnceVerified: true,
        reason: "PipGlyph's Zendikar full-art basic isn't verified yet",
        blockedBy: "4.40",
      },
    },
    ["znr-type-line"],
  ),
  // MH1's snow basics print the stone ring's own bars (measured 2026-11-30,
  // SPLIT_BAR_SNOW_BASIC_SETS): exact on it once verified in the colour —
  // "Basic Snow Land" is the split type line's left half.
  {
    key: "fullart/basic/split-bar/snow",
    exactLabel: "Zendikar-style full-art snow basic land (split type bar)",
    match: { fullArt: true, singleBasic: true, sets: SPLIT_BAR_SNOW_BASIC_SETS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandzen",
      exactOnceVerified: true,
      reason: "PipGlyph's Zendikar full-art basic isn't verified yet",
      blockedBy: "4.40",
    },
  },
  {
    key: "fullart/basic/split-bar/ring",
    exactLabel: "Full-art basic land (split type bar, ringed art)",
    match: { fullArt: true, singleBasic: true, sets: SPLIT_BAR_RING_BASIC_SETS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandsnc",
      exactOnceVerified: true,
      reason: "PipGlyph's New Capenna full-art basic isn't verified yet",
      blockedBy: "4.40",
    },
  },
  {
    key: "fullart/basic/split-bar/bro",
    exactLabel: "The Brothers' War full-art basic land (split type bar)",
    match: { fullArt: true, singleBasic: true, sets: SPLIT_BAR_BRO_BASIC_SETS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandsnc",
      reason: "PipGlyph doesn't have this set's lower bars yet",
      blockedBy: "4.40",
    },
  },
  {
    key: "fullart/basic/split-bar/dark",
    exactLabel: "Innistrad full-art basic land (dark split type bar)",
    match: { fullArt: true, singleBasic: true, sets: SPLIT_BAR_DARK_BASIC_SETS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandsnc",
      reason: "PipGlyph doesn't have this set's dark bars yet",
      blockedBy: "4.40",
    },
  },
  {
    key: "fullart/basic/plain-bar",
    exactLabel: "Full-art basic land (plain type bar)",
    match: { fullArt: true, singleBasic: true, sets: PLAIN_BAR_BASIC_SETS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandthb",
      exactOnceVerified: true,
      reason: "PipGlyph's plain-bar full-art basic isn't verified yet",
      blockedBy: "4.41",
    },
  },
  // The Universes Beyond full-art basic (TODO 4.25 / 4.39): the 2022 design
  // in the Universes Beyond bars with the triangle stamp under the type bar
  // — the 87 printings read (UB_BASIC_SETS, UB_BASIC_SLD_RUNS: LTR, PIP,
  // ACR, FIN, FIC, REX and SLD #795★ / #1939–1943), triangle-stamped
  // (UB_DRESS). An allow-list: a Secret Lair drop not read yet keeps the
  // generic rule's landing. Until `m15fullartlandub` is verified in the
  // card's colour the 2022 design is its landing, as it always was —
  // nearest now, the dress it doesn't draw (it read exact before); once it
  // is, exact there.
  {
    key: "fullart/basic/ub",
    exactLabel: "Universes Beyond full-art basic land",
    match: {
      fullArt: true,
      singleBasic: true,
      borders: ["black"],
      allOf: [UB_DRESS],
      anyOf: [{ sets: UB_BASIC_SETS }, { collectors: UB_BASIC_SLD_RUNS }],
    },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      onceVerified: "m15fullartlandub",
      exactOnceVerified: true,
      reason: "PipGlyph's Universes Beyond full-art basic isn't verified yet",
      blockedBy: "4.25",
    },
  },
  {
    key: "fullart/basic/ub/no-disc",
    exactLabel: "Universes Beyond full-art basic land (no symbol disc)",
    match: { fullArt: true, singleBasic: true, borders: ["black"], collectors: UB_NO_DISC_BASIC_RUNS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      reason: "this printing's Universes Beyond bars carry no symbol disc, and PipGlyph's Universes Beyond full-art basic does",
      blockedBy: "4.25",
    },
  },
  // The 2022 design with snow-covered bars (SNOW_2022_BASIC_RUNS): no Card
  // Conjurer pack draws it; the 2022 design is its landing.
  {
    key: "fullart/basic/2022/snow",
    exactLabel: "Full-art snow basic land",
    match: { fullArt: true, singleBasic: true, borders: ["black"], collectors: SNOW_2022_BASIC_RUNS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      reason: "PipGlyph doesn't print this design's snow-covered bars yet",
      blockedBy: "4.39",
    },
  },
  {
    key: "fullart/basic/2022/older-bars",
    exactLabel: "Full-art basic land (2023 bars)",
    match: { fullArt: true, singleBasic: true, sets: FULL_ART_BASIC_OLDER_BARS },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      reason: "the 2023 printings place their bars a little differently",
      blockedBy: "4.39",
    },
  },
  {
    key: "fullart/basic/2022",
    exactLabel: "Full-art basic land",
    match: { fullArt: true, singleBasic: true, sets: [...FULL_ART_BASIC_2022_SETS] },
    outcome: { status: "exact", template: "m15fullartland" },
  },
  {
    key: "fullart/basic",
    exactLabel: "Full-art basic land",
    match: { fullArt: true, singleBasic: true },
    outcome: {
      status: "nearest",
      template: "m15fullartland",
      reason: "this printing's full-art basic design isn't in PipGlyph yet",
      blockedBy: "4.39",
    },
  },
  {
    key: "textless/trk-lcars",
    exactLabel: "Star Trek LCARS textless land",
    match: { textless: true, collectors: { trk: [[392, 401], [487, 496]] } },
    outcome: {
      status: "unsupported",
      template: { family: "m15" },
      reason: "the LCARS lands are a one-off design",
    },
  },
  // The black-bordered 2015-frame textless printings (Scryfall 2026-11-30:
  // 44 once the LCARS lands, the poster and the basics are out). Most wear
  // the promos' design `m15textless` / `m15textlessland` draw (TODO 4.42,
  // Card Conjurer's 'Magic Fest Promos', layout v58): MagicFest PF19–PF27,
  // the Store Championships (SCH), PL22, PLG24, PSPL, PLST PF19-1, SLD
  // #2783, SLP #52 and FDN #718 — `textless/2015` below. Three groups don't,
  // and are taken first:
  //   • a serialized headliner (FRA #402, a two-part Prepare card with a
  //     foil rim of its own) — 4.27c's;
  //   • SLD #758 Command Tower, a one-off (a pixel-art window);
  //   • the other textless LANDS (PF23 #3 Reliquary Tower, PW25 #17 and SLD
  //     #744 / #2794 / #7012 / #7029 / #7179 / #7191 Command Tower): a title
  //     bar and a "Land" type bar over the art — the full-art basic design,
  //     which PipGlyph draws on basic lands only (BASIC_ONLY_TEMPLATES).
  //     Their nearest stays the textless land frame (no text drawn, the
  //     art to the foot), its type bar the gap.
  // The design's one land is Urza's Saga (SCH #29): the import reads a
  // textless Saga whose type words say Land as the land kind (the textless
  // frame shows no chapter), so it lands on the textless land frame.
  {
    key: "textless/2015/headliner",
    exactLabel: "Black-bordered textless headliner",
    match: { frames: ["2015"], textless: true, borders: ["black"], notKinds: ["token"], promosAny: ["headliner"] },
    outcome: {
      status: "nearest",
      template: { family: "textless" },
      reason: "this printing is a serialized headliner with a frame of its own",
      blockedBy: "4.27c",
    },
  },
  {
    key: "textless/2015/one-off",
    exactLabel: "Black-bordered textless one-off",
    match: { frames: ["2015"], textless: true, borders: ["black"], collectorIds: { sld: ["758"] } },
    outcome: {
      status: "nearest",
      template: { family: "textless" },
      reason: "this printing is a one-off design (a pixel-art window)",
    },
  },
  {
    key: "textless/2015/land",
    exactLabel: "Black-bordered textless land (title and type bars)",
    match: {
      frames: ["2015"],
      textless: true,
      borders: ["black"],
      kinds: ["land"],
      singleBasic: false,
      noneOf: [{ subtypesAny: ["Saga"] }],
    },
    outcome: {
      status: "nearest",
      template: "m15textlessland",
      reason: "this printing's title bar and Land type bar are the full-art basic design's, which PipGlyph draws on basic lands only",
      blockedBy: "4.42",
    },
  },
  // The promos' design: exact on the textless frames once they are verified
  // in the card's colour (TODO 4.42a); until then the M15 standard stands in
  // (`onceVerified` + `exactOnceVerified`, as the older full-art basics). A
  // colourless card that isn't an artifact (SCH #32 Void Winnower, SLP #52
  // Kozilek's Command) prints a GREY rim — smooth on SCH #32, an Eldrazi
  // pattern on SLP #52 — where the `c` master is the artifacts' silver
  // (PF26 #1, SLD #2783): nearest there, the `grey-rim` gap. A TWO-colour
  // promo (PF26 #15 Tana R|G, PF26 #16 Tymna W|B, PL22 #2 Jedit W|U) prints
  // its pair's SPLIT pinline, where `m15textless/m` is gold (its crown is
  // split by `pairCrownOnGold`, the rim isn't): nearest, the two-colour
  // gaps (4.6f), as on every M15-era rule. The stand-in (the M15 standard)
  // draws the pairs, so the rule names them `undrawnGaps`: the frame they
  // are judged on is the textless one.
  ...withGaps(
    {
      key: "textless/2015",
      exactLabel: "Black-bordered textless promo",
      match: { frames: ["2015"], textless: true, borders: ["black"], notKinds: ["token"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: { family: "textless" },
        exactOnceVerified: true,
        reason: "PipGlyph's textless promo frame isn't verified yet",
        blockedBy: "4.42",
      },
      undrawnGaps: ["two-colour", "two-colour-hybrid"],
    },
    ["grey-rim", "two-colour", "two-colour-hybrid"],
  ),
  // The 2003-frame textless promos (Player Rewards P05–P11, e.g. Wrath of
  // God P07 #1) name the verified 2003 frame as their nearest until the
  // textless frame is verified in their colour, then the textless frame,
  // whose no-box layout fits their tall 619×808 art_crop (owner decision A9,
  // 2026-09-29; withVerification makes the swap).
  {
    key: "textless/old-frame",
    exactLabel: "2003 frame textless promo",
    match: { frames: ["2003"], textless: true, notKinds: ["token"] },
    outcome: {
      status: "nearest",
      template: { family: "modern" },
      onceVerified: { family: "textless" },
      reason: "PipGlyph doesn't have this old-frame textless design yet",
      blockedBy: "4.43",
    },
  },
  // The futureshifted frame's full-art textless body (TODO 4.15c): FUT's
  // five land on it once it is verified in the card's colour, exact; the
  // 2024 redrawing's three (MB2 #194 #206 #228) nearest there with its
  // reason (4.15d); until then on the textless promo frame, where they
  // always landed.
  ...withGaps(
    {
      key: "textless/future",
      exactLabel: "Future Sight textless frame",
      match: { frames: ["future"], textless: true, notKinds: ["token"] },
      outcome: {
        status: "nearest",
        template: { family: "textless" },
        onceVerified: { family: "futuretextless" },
        exactOnceVerified: true,
        reason: "PipGlyph's Future Sight textless frame isn't verified in this colour yet",
        blockedBy: "4.15c",
      },
    },
    ["future-redrawn"],
  ),
  {
    key: "fullart/one-off",
    exactLabel: "Full-art one-off",
    match: { fullArt: true, notKinds: ["token"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "full-art one-off",
    },
  },

  // --- Look-alikes that are never full art --------------------------------
  {
    key: "showcase/znr/hedron",
    exactLabel: "Zendikar Rising showcase (hedron)",
    match: { collectors: { znr: [[290, 313]] } },
    outcome: { status: "exact", template: "fullart" },
  },
  // The Expeditions (TODO 4.11 wave 1): two looks, two frames — the 2020
  // Zendikar Rising Expeditions (ZNE) on `expeditionland`, the 2015 Battle
  // for Zendikar / Oath Expeditions (EXP) on `expeditionlandbfz`. Both are
  // exact once verified (withVerification), but for a two-colour land
  // (the duals and the fetch lands): its pinline prints its two colours,
  // which neither frame draws yet — 4.11's pair masters. Until then it lands
  // on the frame's plain land master `c` (twoColourLandOnPlainFrame, owner
  // 2026-10-22), nearest through this gap.
  ...withGaps(
    {
      key: "expedition",
      exactLabel: "Zendikar Rising Expedition",
      match: { setTypes: ["masterpiece"], sets: ["zne"] },
      outcome: { status: "exact", template: "expeditionland" },
    },
    ["two-colour"],
    { "two-colour": "4.11" },
  ),
  ...withGaps(
    {
      key: "expedition/bfz",
      exactLabel: "Battle for Zendikar Expedition",
      match: { setTypes: ["masterpiece"], sets: ["exp"] },
      outcome: { status: "exact", template: "expeditionlandbfz" },
    },
    ["two-colour"],
    { "two-colour": "4.11" },
  ),

  // --- 1.4: pinned showcase runs -------------------------------------------
  // The commander set's scroll printings, LTC #411–490 (80: Scryfall's
  // `scroll` promo type on every one, and the scroll frame by eye on #411,
  // #465, #485 and #490, 2026-10-21) print the same frame as LTR's run.
  // Exact once verified since TODO 4.11 (Card Conjurer's 'Scroll' masters
  // have the printed black border: off BORDER_PENDING_TEMPLATES). A
  // two-colour printing (80 of the 359: LTR #642–686, LTC #449–484) prints
  // the colour halves under gold bars, which the template doesn't draw yet
  // (the pack's 'Multicolored Bars' dress, a 4.11 follow-up): nearest.
  ...withGaps(
    {
      key: "showcase/ltr/scroll",
      exactLabel: "The Lord of the Rings scroll showcase",
      match: { collectors: { ltr: [[452, 712], [723, 730]], ltc: [[411, 490]] } },
      outcome: { status: "exact", template: "lotrscroll" },
    },
    ["two-colour", "two-colour-hybrid"],
    { "two-colour": "4.11", "two-colour-hybrid": "4.11" },
  ),
  // The Streets of New Capenna ART DECO showcase (TODO 4.11 wave 2; Card
  // Conjurer's 'Golden Age (SNC)' pack, `sncartdeco`): the five families'
  // three-colour cards, SNC #296–340, and their gilded-foil twins #361–405 —
  // 90 printings, every one single-faced, black-bordered, on the 2015 frame,
  // none a walker, a token or a layout card (Scryfall 2026-10-27); the
  // gilded twins print the same frame (the gold an embossed foil). Exact
  // once verified (withVerification). No gap: every card of the run is three
  // colours and prints the one gold frame, its 30 legends the arch (the
  // template's crowned twin: CROWNED_SHOWCASE_SIGNATURES), its rares and
  // mythics the oval stamp. NOT #341–359 / #441–449: the pale Golden Age
  // frame (the angels, the walkers, the lands; Card Conjurer's 'Art Deco
  // (SNC)' pack), another design — nor #360, the Phyrexian Urabrask; they
  // stay `showcase`.
  {
    key: "showcase/snc/art-deco",
    exactLabel: ({ promos }) => (promos.has("gilded") ? "Streets of New Capenna Art Deco showcase (gilded foil)" : "Streets of New Capenna Art Deco showcase"),
    match: { collectors: { snc: [[296, 340], [361, 405]] } },
    outcome: { status: "exact", template: "sncartdeco" },
  },
  // The Murders at Karlov Manor DOSSIER showcase (TODO 4.11 wave 2; Card
  // Conjurer's 'Dossier' pack): every printing Scryfall gives the `dossier`
  // promo type in MKM — #336–376 and their invisible-ink twins #377–389 and
  // #433, 55 printings, every one a single-faced, black-bordered creature on
  // the 2015 frame (Scryfall 2026-10-27). The invisible ink is a finish
  // printed over the same frame, so the twins land here too. Exact once
  // verified (withVerification). No gap: the template draws the two-colour
  // dress (its pair masters — print ramps a two-colour card's accents from
  // its first colour to its second, 28 printings), the crown (every
  // legendary printing wears it: CROWNED_SHOWCASE_SIGNATURES) and the oval
  // stamp. NOT MKM's 'magnified' showcase (#287–316: another design, MSE
  // only), which stays `showcase`, or its Ravnica City legends (#317–323:
  // `showcase/ravnica-city`, TODO 4.61) —
  // and NOT the Secret Lair's four dossier legends (SLD #1566–1569 and their
  // rainbow-foil twins, also `dossier` on Scryfall): the same page on a
  // NAVY border (0,21,34 on every one, where MKM's reads 0,0,0) with their
  // own blue and black accents, so they keep their landing.
  // The Modern Horizons 2 SKETCH showcase (TODO 4.67; Card Conjurer's 'Sketch
  // Cards (MH2)' pack): MH2 #327–380 (`set:mh2 frame:showcase`, 54
  // printings), every one black-bordered on the 2015 frame. 48 are this
  // frame: the creatures, instants, sorceries and enchantments on the spell
  // frame (`mh2sketch`), the artifacts — and the Artifact Creatures — on its
  // artifact dress (`mh2sketchartifact`: the artifact frame's field under the
  // colour's bars, #328, #341, #360, #362, #364, #379). Each names its frame
  // once verified in the card's colour (`onceVerified`, exact: the crown —
  // CROWNED_SHOWCASE_SIGNATURES —, the two-colour dresses and the oval stamp
  // are drawn there) and, until then, lands where it always did, nearest,
  // logging an "unverified" row — under keys of their OWN: the rows the
  // generic `showcase` rule logged before this frame are the run's other
  // six printings' as much as these. Those six are other sketch designs,
  // each on a rule of its own below: the walkers #363 / #367 / #368 (the
  // sketch walker body), #378 Dermotaxi (a sketch Vehicle frame: riveted
  // brown — the pack's Vehicle frame 404s; the Vehicle frame stands in), and
  // the aftermath card and the saga, whose sketch layouts are built (TODO
  // 4.67's follow-ups): #376 Road // Ruin names the sketch aftermath
  // (`mh2sketchaftermath`) and #380 Urza's Saga the sketch saga
  // (`mh2sketchsaga`) once verified in the card's colour — exact there (the
  // aftermath's two part colours drawn, as on the aftermath frame) — and,
  // until then, land where they always did (the aftermath and saga frames),
  // nearest, under keys of their own.
  ...withGaps(
    {
      key: "showcase/mh2/sketch/aftermath",
      exactLabel: "Modern Horizons 2 sketch showcase (aftermath)",
      match: { collectors: { mh2: [[327, 380]] }, frames: ["2015"], kinds: ["aftermath"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "mh2sketchaftermath",
        exactOnceVerified: true,
        reason: "PipGlyph's Modern Horizons 2 sketch frame isn't verified yet",
        blockedBy: "4.67",
      },
    },
    // (A two-colour aftermath prints each part in its own colour — 4.26's
    // per-part colour, drawn here as on the aftermath frame — never the
    // two-colour dress: no two-colour gap.)
    ["etched", "border", "crown", "part-colour"],
  ),
  ...withGaps(
    {
      key: "showcase/mh2/sketch/saga",
      exactLabel: "Modern Horizons 2 sketch showcase (saga)",
      match: { collectors: { mh2: [[327, 380]] }, frames: ["2015"], layouts: ["saga"], kinds: ["saga"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "mh2sketchsaga",
        exactOnceVerified: true,
        reason: "PipGlyph's Modern Horizons 2 sketch frame isn't verified yet",
        blockedBy: "4.67",
      },
    },
    ["etched", "border", "crown", "two-colour", "two-colour-hybrid"],
  ),
  // …and the three walkers (#363 / #367 / #368): the sketch walker body
  // (`mh2sketchpw`, the TALL walker), exact once verified in the card's
  // colour (Grist's gold B/G its two-colour dress, the hybrid drawing),
  // nearest on main's walker landing until then.
  {
    key: "showcase/mh2/sketch/walker",
    exactLabel: "Modern Horizons 2 sketch showcase (planeswalker)",
    match: { collectors: { mh2: [[327, 380]] }, frames: ["2015"], layouts: ["normal"], kinds: ["planeswalker"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "mh2sketchpw",
      exactOnceVerified: true,
      reason: "PipGlyph's Modern Horizons 2 sketch frame isn't verified yet",
      blockedBy: "4.67",
    },
  },
  // …and #378 Dermotaxi, the run's sketch Vehicle (owner 2026-12-05, the
  // #864 answers): no sketch Vehicle frame is built (its riveted brown
  // drawing is a frame of its own; the pack's Vehicle frame 404s), so it
  // lands NEAREST on the Vehicle frame — print's brown riveted field and
  // its brown plate with white digits are its most visible look — once that
  // is verified in the card's colour (`onceVerified` without
  // `exactOnceVerified`: still nearest, the ask still logged), and where it
  // always did until then (the artifact frame). The remix follows.
  {
    key: "showcase/mh2/sketch/vehicle",
    exactLabel: "Modern Horizons 2 sketch showcase (Vehicle)",
    match: { collectors: { mh2: [[327, 380]] }, frames: ["2015"], layouts: ["normal"], kinds: ["artifact"], subtypesAny: ["Vehicle"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "m15vehicle",
      reason: "PipGlyph doesn't have the Modern Horizons 2 sketch Vehicle frame",
      blockedBy: "4.67",
    },
  },
  {
    key: "showcase/mh2/sketch/artifact",
    exactLabel: "Modern Horizons 2 sketch showcase (artifact)",
    match: {
      collectors: { mh2: [[327, 380]] },
      frames: ["2015"],
      layouts: ["normal"],
      kinds: ["artifact", "creature"],
      typeWordsAny: ["artifact"],
      noneOf: [{ subtypesAny: ["Vehicle"] }],
    },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "mh2sketchartifact",
      exactOnceVerified: true,
      reason: "PipGlyph's Modern Horizons 2 sketch frame isn't verified yet",
      blockedBy: "4.67",
    },
  },
  {
    key: "showcase/mh2/sketch",
    exactLabel: "Modern Horizons 2 sketch showcase",
    match: {
      collectors: { mh2: [[327, 380]] },
      frames: ["2015"],
      layouts: ["normal"],
      kinds: ["creature", "instant", "sorcery", "enchantment"],
    },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "mh2sketch",
      exactOnceVerified: true,
      reason: "PipGlyph's Modern Horizons 2 sketch frame isn't verified yet",
      blockedBy: "4.67",
    },
  },
  {
    key: "showcase/mkm/dossier",
    exactLabel: "Murders at Karlov Manor dossier showcase",
    match: { sets: ["mkm"], promosAny: ["dossier"] },
    outcome: { status: "exact", template: "dossier" },
  },
  {
    key: "showcase/tdm/draconic",
    exactLabel: "Tarkir: Dragonstorm draconic showcase",
    match: { collectors: { tdm: [[292, 326]] } },
    outcome: { status: "exact", template: "tarkirdraconic" },
  },
  // The black run's walkers (TODO 4.5b b3; #399 Ugin, Eye of the Storms,
  // #401 Elspeth, Storm Slayer): the ghostfire walker body, exact once
  // verified in the card's colour — the TALL one for four printed rows or
  // more (both prints: a static run over three loyalty rows), named
  // directly because an exact match on the regular box never moves to its
  // twin (finalizeImportMatch); the regular one otherwise (no print yet).
  // Until then main's landing: m15pw, and its tall twin where that is
  // verified (finalizeImportMatch), as before. The white halo-foil run
  // (#409 / #411) keeps the white-border rule below (4.30).
  {
    key: "showcase/tdm/ghostfire/walker/tall",
    exactLabel: "Tarkir: Dragonstorm ghostfire showcase (planeswalker)",
    match: { collectors: { tdm: [[399, 408]] }, kinds: ["planeswalker"], walkerRows: { min: TALL_WALKER_MIN_ROWS } },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "tarkirghostfirepwtall",
      exactOnceVerified: true,
      reason: "PipGlyph's Tarkir: Dragonstorm Ghostfire planeswalker frame isn't verified yet",
      blockedBy: "4.5b",
    },
  },
  {
    key: "showcase/tdm/ghostfire/walker",
    exactLabel: "Tarkir: Dragonstorm ghostfire showcase (planeswalker)",
    match: { collectors: { tdm: [[399, 408]] }, kinds: ["planeswalker"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "tarkirghostfirepw",
      exactOnceVerified: true,
      reason: "PipGlyph's Tarkir: Dragonstorm Ghostfire planeswalker frame isn't verified yet",
      blockedBy: "4.5b",
    },
  },
  {
    key: "showcase/tdm/ghostfire",
    exactLabel: "Tarkir: Dragonstorm ghostfire showcase",
    match: { collectors: { tdm: [[399, 408]] } },
    outcome: { status: "exact", template: "tarkirghostfire" },
  },
  {
    key: "showcase/tdm/ghostfire/white",
    exactLabel: "Tarkir: Dragonstorm ghostfire showcase (white border)",
    match: { collectors: { tdm: [[409, 418]] } },
    outcome: {
      status: "nearest",
      template: "tarkirghostfire",
      reason: "PipGlyph doesn't print a white border yet",
      blockedBy: "4.30",
    },
  },
  // The Dominaria United Stained Glass showcase (TODO 4.11 wave 2; Card
  // Conjurer's 'Stained Glass (DMU)' pack): DMU #287–368 (41 legends and
  // their 41 textured-foil twins) and the nine Multiverse Legends Dominaria
  // legends that print the same leaded-glass frame (checked by eye
  // 2026-10-27): Kwende #5, Tetsuko Umezawa #12, Yargle #19, Squee #22,
  // Valduk #24, Radha #55, Raff #56, Rona #58, Shanna #59 and their
  // halo-foil twins #135, #142, #149, #152, #154, #185, #186, #188, #189 (the
  // serialized "z" printings too) — 109 printings, every one a black-bordered
  // legendary creature on the 2015 frame. NOT their etched twins (MUL #70,
  // #77 …: the etched frame), nor DMU #369 (the Phyrexian-script Sheoldred)
  // and #370 / #371 (the two Ajani walkers: another design) — those stay
  // `showcase`. Exact once verified (withVerification). No gap: the
  // template draws the run's two-colour dress (gold bars, the box split —
  // its pair masters) and the crown every printing carries; none is
  // colourless, a hybrid, a walker or double-faced.
  {
    key: "showcase/dmu/stained-glass",
    exactLabel: ({ set }) => (set === "mul" ? "Multiverse Legends Dominaria showcase (stained glass)" : "Dominaria United stained-glass showcase"),
    match: {
      collectors: {
        dmu: [[287, 368]],
        mul: [[5, 5], [12, 12], [19, 19], [22, 22], [24, 24], [55, 56], [58, 59], [135, 135], [142, 142], [149, 149], [152, 152], [154, 154], [185, 186], [188, 189]],
      },
    },
    outcome: { status: "exact", template: "stainedglass" },
  },
  // Exact once verified since TODO 4.11 (Card Conjurer's 'Tarkir' masters
  // have the printed black border: off BORDER_PENDING_TEMPLATES). Its one
  // two-colour printing (#60 / #190 Taigam, W/U) is the frame's own split
  // wings (FrameProfile.twoColorSplit), so no two-colour gap.
  {
    key: "showcase/mul/tarkir",
    exactLabel: "Multiverse Legends Tarkir showcase (Dragon Wing)",
    match: { collectors: { mul: [[1, 1], [60, 60], [131, 131], [190, 190]] } },
    outcome: { status: "exact", template: "tarkirdragon" },
  },
  // The RAVNICA CITY showcase (TODO 4.61; Card Conjurer's 'Ravnica City
  // (MOM)' pack, `ravnicacity`): every printing Scryfall gives the
  // `ravnicacity` promo type — Multiverse Legends' five Ravnica legends
  // (MUL #35, #45, #46, #53, #61), their halo-foil twins (#165, #175, #176,
  // #183, #191) and the serialized "z" printings, March of the Machine #303,
  // The Aftermath #90 / #219 and MKM #317–323 / #317z — plus MKM #318z–#323z,
  // the serialized twins Scryfall leaves without the promo type (the same
  // frame by eye). 32 printings (Scryfall 2026-12-01), every one a
  // black-bordered legendary creature on the 2015 frame, two colours or more;
  // print IS the pack's drawing, MKM's 2024 run the same as MUL's 2023 one
  // (each scan registers on the pack within 1.5 px). NOT MUL's etched twins
  // of the same legends (the etched frame, `showcase/mul`). The promo type
  // is held to the run's own shape (black border, the 2015 frame), so a
  // later printing Scryfall tags in another dress keeps its own landing.
  // They land on the kind's M15 frame, nearest — where 26 of them always
  // did — until the frame is verified in the card's colour, and the ask is
  // logged (a frame request) until then; then the rule names it
  // (`onceVerified`) and is exact (`exactOnceVerified`): the crown
  // (CROWNED_SHOWCASE_SIGNATURES), the two-colour split (its pair masters),
  // the oval stamp and the collector line are drawn there. MKM #318z–#323z
  // MOVED (the one change to an existing landing): with no promo type they
  // read as the plain 2015 frame (`era/2015`, exact on M15 with its crown
  // ON); they are Ravnica City prints, so they now land as #317–323 do —
  // nearest on M15, the crown off on that stand-in (it is on only on the
  // frame itself), the request logged until the colour is ticked. A
  // two-colour printing's P/T plate prints its two colours' gems; the pair
  // master paints the gold plate's — a detail, no gap (a follow-up, 4.61a).
  {
    key: "showcase/ravnica-city",
    exactLabel: ({ set }) =>
      set === "mkm" ? "Murders at Karlov Manor Ravnica City showcase" : set === "mul" ? "Multiverse Legends Ravnica City showcase" : "Ravnica City showcase",
    match: { anyOf: [{ promosAny: ["ravnicacity"], borders: ["black"], frames: ["2015"] }, { collectors: { mkm: [[317, 323]] } }] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "ravnicacity",
      exactOnceVerified: true,
      reason: "PipGlyph's Ravnica City showcase frame isn't verified yet",
      blockedBy: "4.61",
    },
  },
  // The Dungeons & Dragons Sourcebook showcase (TODO 4.11 wave 2; Card
  // Conjurer's 'D&D Sourcebook' pack): Adventures in the Forgotten Realms
  // #299–349 and Battle for Baldur's Gate #375–450 — 127 printings, every
  // one single-faced, black-bordered, on the 2015 frame, none a walker, a
  // token or a layout card (Scryfall 2026-10-27). NOT AFR #350–358: the
  // nine lands of the same showcase run print the 'Dungeon Module' cover,
  // another design (they stay `showcase`). Exact once verified
  // (withVerification). No gap: print draws ONE parchment page for every
  // colour (a sourcebook card's colour is its art's background), so a
  // two-colour or a three-colour legend prints the same frame as a mono
  // one; none of the run's legends prints a crown (the template draws
  // none); the oval stamp and the collector line are the template's own.
  {
    key: "showcase/afr/sourcebook",
    exactLabel: ({ set }) =>
      set === "clb" ? "Battle for Baldur's Gate D&D Sourcebook showcase" : "Adventures in the Forgotten Realms D&D Sourcebook showcase",
    match: { collectors: { afr: [[299, 349]], clb: [[375, 450]] } },
    outcome: { status: "exact", template: "dndsourcebook" },
  },
  // Multiverse Legends' three Theros demigods print the same constellation
  // frame, crown included (checked by eye against THB #259 / #262,
  // 2026-10-21): Daxos #2, Tymaret #18, Renata #28 and their halo-foil
  // twins #132, #148, #158 (the serialized "z" printings too). Not their
  // etched twins (#67, #83, #93: the etched frame, other art), nor the
  // plane's three two-colour legends (Arixmethes #32, Atris #34, Kroxa #49
  // and twins), which print a starless frame with a split pinline — they
  // stay `showcase/mul`.
  {
    key: "showcase/thb/constellation",
    exactLabel: ({ set }) =>
      set === "mul" ? "Multiverse Legends Theros showcase (constellation)" : "Theros Beyond Death constellation showcase",
    match: {
      collectors: {
        thb: [[258, 268]],
        mul: [[2, 2], [18, 18], [28, 28], [132, 132], [148, 148], [158, 158]],
      },
    },
    outcome: { status: "exact", template: "nyx" },
  },
  {
    key: "showcase/mul",
    exactLabel: "Multiverse Legends showcase",
    match: { sets: ["mul"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph doesn't have this plane's Multiverse Legends frame yet",
      blockedBy: "4.11",
    },
  },
  // Two whole sets in a frame of their own that Scryfall flags as no more
  // than `inverted` (no `showcase` effect), so `era/2015` called them exact
  // on M15 and nothing reached the request log (the showcase survey,
  // 2026-10-21). They land where they always did — the kind's M15 frame,
  // a transform card on its double-faced front body, the one Vehicle on
  // the Vehicle frame once that is verified — as its nearest, and each
  // import logs the ask. Not `showcase/…` keys: both print the standard
  // legendary crown in their own tones (DBL #1, #240, #512; SS2 #8), so a
  // legendary one keeps importing with the crown on (crownSwitchFromPrinting
  // turns it off on a showcase signature).
  //   • Innistrad: Double Feature (DBL, 2022; 535 printings): every card in
  //     the black-and-white "silver screen" frame.
  //   • Signature Spellbook (SS1 2018, SS2 2019, SS3 2020; 24 printings):
  //     the Spellbook frame — the art behind a translucent text box.
  // Since TODO 5.9's one-faced part PipGlyph draws the DBL frame
  // (`doublefeature`, its land dress `doublefeatureland`): a one-faced
  // printing of a kind it dresses — the creatures, instants, sorceries,
  // enchantments and artifacts (any colour: the frame's artifact master) and
  // the lands, 431 of the 437 — names it once it is verified in the card's
  // colour (`onceVerified`, exact: the crown, the stamp and the duals' split
  // pinline are drawn there) and, until then, lands where it always did,
  // nearest — under a key and a label of its OWN
  // (`double-feature/one-faced`): the frame_requests rows logged before it
  // under `double-feature` are the walkers', the transform cards' and the
  // Hearse's as much as these, and must not read as answered once this
  // frame is verified. The rest keep the old rule below, under its old key
  // (`double-feature`): the 98 transform cards (5.9's double-faced part),
  // the walkers (5.13: no walker body in the frame) and #427 Honeymoon
  // Hearse, the one Vehicle, whose field prints red over the artifact
  // pattern (no such master in the pack; 5.9 too).
  {
    key: "double-feature/one-faced",
    exactLabel: "Innistrad: Double Feature black-and-white frame (one-faced)",
    match: {
      sets: ["dbl"],
      layouts: ["normal"],
      kinds: ["creature", "instant", "sorcery", "enchantment", "artifact", "land"],
      notCollectorIds: { dbl: ["427"] },
    },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: { family: "doublefeature" },
      exactOnceVerified: true,
      reason: "PipGlyph's Double Feature frame isn't verified yet",
      blockedBy: "5.9",
    },
  },
  {
    key: "double-feature",
    exactLabel: "Innistrad: Double Feature black-and-white frame",
    match: { sets: ["dbl"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph doesn't have Double Feature's black-and-white frame yet",
      // Per landing: a walker (it lands on a walker frame) waits for 5.13's
      // walker body; the transform cards and the Hearse for 5.9's other
      // part (the transform pack, the Vehicle's red field).
      blockedBy: (template) => (template !== null && getFrameProfile(template).loyaltyRows ? "5.13" : "5.9"),
      // The M15 frame here is a stand-in itself: a verified artifact frame
      // is never kept over the Vehicle frame (Honeymoon Hearse DBL #427).
      landOnOnceVerified: { ...vehicleStandIn("in Double Feature's black-and-white frame"), overOwnFrame: true },
    },
  },
  {
    key: "signature-spellbook",
    exactLabel: "Signature Spellbook frame",
    match: { sets: ["ss1", "ss2", "ss3"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph doesn't have the Signature Spellbook frame yet",
      blockedBy: "4.11",
    },
  },
  // The 1997 frame's 2021+ REPRINT look (TODO 4.10e; owner 2026-12-05): a
  // black-bordered spell, creature, artifact, enchantment or land on the
  // frame, released from 2021, lands on the reprint frame once that is
  // verified in the card's colour (`onceVerified`, exact) — every other
  // old-frame gap still naming its own item (the tombstone mark, a hybrid
  // cost …). Until then it lands where it always did: the originals' retro
  // frame — or, for The Brothers' War Retro Artifacts (a "masterpiece" set),
  // the Aftermath's retro showcases and a coloured artifact, the M15 frame
  // they landed on. Secret Lair's drops (mixed designs), The List's copies
  // and Time Spiral's timeshifted cards are not this look and never reach it.
  ...retroReprintRules(),
  // An extended-art PLANESWALKER (TODO 4.5b b2): Scryfall lists two, both
  // Ultimate Masters box toppers (PUMA #U2 Karn Liberated, #U10 Liliana of
  // the Veil, 2018 — a `masterpiece` set, so this rule stands before that
  // one) — Card Conjurer's 'Extended Art' planeswalker pack, PipGlyph's
  // `extendedartpw`, the oval stamp in its notch and the 2015 collector
  // line drawn there. Once it is verified in the card's colour the rule
  // names it and is exact; until then the import lands where main landed
  // it, m15pw (the family's walker), nearest. A two-colour one (none
  // printed) keeps its gold frame with the gap: the frame draws no pairs.
  {
    key: "planeswalker/extendedart",
    exactLabel: "Extended-art planeswalker frame",
    match: { effectsAny: ["extendedart"], kinds: ["planeswalker"], layouts: ["normal"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "extendedartpw",
      exactOnceVerified: true,
      reason: "PipGlyph's extended-art planeswalker frame isn't verified yet",
      blockedBy: "4.5b",
    },
    gapsOnceVerified: ["two-colour", "two-colour-hybrid"],
  },
  {
    key: "masterpiece",
    exactLabel: ({ card, set }) => `${card.set_name ?? set.toUpperCase()} masterpiece`,
    match: { setTypes: ["masterpiece"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph doesn't have this masterpiece frame yet",
      blockedBy: "4.11",
    },
  },
  // A showcase station printing (TRK #557 U.S.S. Enterprise-D) says both —
  // and since TODO 4.27a step 2 lands on the bordered Spacecraft frame once
  // that is verified in its colour (stationDress: the tiers drawn, still
  // nearest — the one-off design is 4.11's).
  ...stationDress(
    withGaps(
      {
        key: "showcase",
        exactLabel: showcaseLabel,
        match: { effectsAny: ["showcase"] },
        outcome: {
          status: "nearest",
          template: { family: "m15" },
          reason: ({ border }) =>
            border === "white"
              ? "PipGlyph doesn't have this set's showcase frame or a white border yet"
              : "PipGlyph doesn't have this set's showcase frame yet",
          blockedBy: "4.11",
        },
      },
      ["station"],
      STATION_SHOWCASE,
    ),
    // The frame here is the M15 stand-in itself, so the station frame is
    // named instead (a landing would never replace a verified stand-in).
    { own: { family: "station" } },
  ),

  // --- 1.4: Future Sight, extended art, Nyx, coloured artifacts -----------
  // The futureshifted frame (TODO 4.15, owner 2026-12-05): the 2007
  // printings land on PipGlyph's Future Sight frame once it is verified in
  // the card's colour (`onceVerified`, exact there: FUT's plain spells,
  // creatures, artifacts and Zoetic Cavern, and — since TODO 4.15b — the
  // lilac colourless Ghostfire on `future/c`, Dryad Arbor on the green land
  // and the five duals on the land's pairs, the two-colour switch on
  // (printsTwoColorFrame): all 93 with a text box, and Magic Online's three
  // renders); until then on the M15 frame, where they always landed, as its
  // nearest. The 2024 redrawing and a two-colour SPELL (the redrawing's
  // alone) keep that landing with their own reason (the gaps below, first
  // match wins); the textless printings are `textless/future`'s (above).
  // Its key stays `future`, so the request log keeps counting the ask.
  //
  // The 2024 REDRAWING (TODO 4.15d, owner 2026-12-06: its own frame, a
  // pick-only Variation of Future Sight): a printing released on or after
  // FUTURE_REDRAWN_FROM names `futurereprint` (or its land) once that is
  // verified in the card's colour — exact there, the two-colour rim and the
  // hybrid split drawn (its pairs, the `m` tick); until then it lands where
  // main landed it: on the 2007 frame where THAT is verified, nearest with
  // the `future-redrawn` reason (`fallbackOnceVerified`), else on M15. A
  // layout, a double-faced or an etched printing keeps its gap, as on 2007.
  ...withGaps(
    {
      key: "future/reprint",
      exactLabel: "Future Sight frame, 2024 reprints",
      match: { frames: ["future"], releasedFrom: FUTURE_REDRAWN_FROM },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: { family: "futurereprint" },
        exactOnceVerified: true,
        fallbackOnceVerified: { family: "future", gaps: ["future-redrawn", "layout", "dfc", "etched", "two-colour", "two-colour-hybrid"] },
        reason: "PipGlyph's Future Sight (2024 reprints) frame isn't verified in this colour yet",
        blockedBy: "4.15d",
      },
    },
    ["layout", "dfc", "etched", "two-colour", "two-colour-hybrid"],
  ),
  ...withGaps(
    {
      key: "future",
      exactLabel: "Future Sight frame",
      match: { frames: ["future"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: { family: "future" },
        exactOnceVerified: true,
        reason: "PipGlyph's Future Sight frame isn't verified yet",
        blockedBy: "4.15",
      },
    },
    ["future-redrawn", "layout", "dfc", "etched", "two-colour", "two-colour-hybrid"],
  ),
  // A Universes Beyond extended-art printing (TODO 4.25; UB_EXTENDED_DRAWS:
  // the plain spells, colourless artifacts and lands of WHO, PIP, FIN, FIC,
  // LTR, LTC and ACR, 2023–25) prints the streaked Universes Beyond dress on
  // the extended frame. Until its template is verified in the card's colour
  // the extended-art frame is the nearest — where the import always landed;
  // once it is, this rule names it (`onceVerified`) and is exact
  // (`exactOnceVerified`): the crown, both pair dresses and the triangle
  // stamp are drawn there. Every other Universes Beyond extended-art
  // printing keeps the extended-art rule below and its `universes-beyond`
  // gap.
  // An extended-art Universes Beyond VEHICLE (the 4.25 follow-up's
  // extended-art leftover, 2026-12-10; UB_EXTENDED_VEHICLE_DRAWS: 14
  // printings, WHO / PIP 2023–24, ACR #167, FIC #116) prints the Vehicle
  // frame in the Universes Beyond extended dress — the bronze 'Vehicle
  // Frame', the streaked bars and box, the brown plate with white digits.
  // Once `extendedartubvehicle` is verified in the card's colour this rule
  // names it and is exact (the floating crown, the split and the triangle
  // stamp are drawn there). Until then the import lands where it did before
  // (the `extendedart` rule, as `ub/extendedart` below): the extended-art
  // frame, nearest — and, where THAT isn't verified in the colour, the
  // bordered Vehicle frame once it is (`landOnOnceVerified`, the extended-art
  // Vehicles' stand-in).
  {
    key: "ub/extendedart/vehicle",
    exactLabel: "Universes Beyond extended-art Vehicle frame (2023–25)",
    match: UB_EXTENDED_VEHICLE_DRAWS,
    outcome: {
      status: "nearest",
      template: { family: "extended" },
      onceVerified: "extendedartubvehicle",
      exactOnceVerified: true,
      landOnOnceVerified: vehicleDressStandIn("Universes Beyond extended-art Vehicle"),
      reason: "PipGlyph's Universes Beyond extended-art Vehicle frame isn't verified yet",
      blockedBy: "4.25",
    },
    gapsOnceVerified: ["crown", "two-colour", "two-colour-hybrid"],
  },
  {
    key: "ub/extendedart",
    exactLabel: "Universes Beyond extended-art frame (2023–25)",
    match: UB_EXTENDED_DRAWS,
    outcome: {
      status: "nearest",
      template: { family: "extended" },
      onceVerified: { family: "ubextended" },
      exactOnceVerified: true,
      reason: "PipGlyph's Universes Beyond extended-art frame isn't verified yet",
      blockedBy: "4.25",
    },
    gapsOnceVerified: ["crown", "two-colour", "two-colour-hybrid"],
  },
  // An extended-art Nyx or snow printing (TODO 4.72; EXTENDED_NYX_DRAWS,
  // EXTENDED_SNOW_DRAWS) prints the starfield in the extended frame's field,
  // or Kaldheim's frosted bars and box around its black type bar. Until the
  // dress is verified in the card's colour the extended-art frame is the
  // nearest — where the import always landed (as `exact`: the dress went
  // unread); once it is, the rule names it (`onceVerified`) and is exact
  // (`exactOnceVerified`): the Nyx dress draws the crown (its starfield
  // strip) and the gold-split pairs, the snow dress the crown; a hybrid
  // Nyx card (none printed) and a two-colour snow card (none printed) stay
  // `nearest` there for their gap.
  {
    key: "nyx/extendedart",
    exactLabel: "Extended-art Nyx frame",
    match: EXTENDED_NYX_DRAWS,
    outcome: {
      status: "nearest",
      template: { family: "extended" },
      onceVerified: "extendedartnyx",
      exactOnceVerified: true,
      reason: "PipGlyph's extended-art Nyx frame isn't verified yet",
      blockedBy: "4.72",
    },
    gapsOnceVerified: ["crown", "two-colour", "two-colour-hybrid"],
  },
  {
    key: "snow/extendedart",
    exactLabel: "Extended-art snow frame",
    match: EXTENDED_SNOW_DRAWS,
    outcome: {
      status: "nearest",
      template: { family: "extended" },
      onceVerified: "extendedartsnow",
      exactOnceVerified: true,
      reason: "PipGlyph's extended-art snow frame isn't verified yet",
      blockedBy: "4.72",
    },
    gapsOnceVerified: ["crown", "two-colour", "two-colour-hybrid"],
  },
  // An extended-art Vehicle (49 printings, Scryfall 2026-12-10) prints the
  // brown plate too, and the extended-art frame has none (the `vehicle`
  // gap): while that frame isn't verified in the card's colour the import
  // lands on the Vehicle frame once THAT is, instead of the silver artifact
  // frame (`landOnOnceVerified`). The 14 in the Universes Beyond triangle
  // dress have their own rule above (`ub/extendedart/vehicle`); the other
  // 35 (TODO 4.5f; EXTENDED_VEHICLE_DRAWS: NEC / NEO 2022 → HOB 2026, the
  // 2026 oval-stamped Marvel, TMNT and Hobbit runs among them) print the
  // extended pack's bronze 'Vehicle Frame' in the regular dress. Once
  // `extendedartvehicle` is verified in the card's colour `extendedart/
  // vehicle` names it and is exact (the floating crown, the split, the oval
  // stamp and the collector line are drawn there). Until then the import
  // lands where it did before (the `extendedart` rule's `vehicle` gap): the
  // extended-art frame, nearest — and, where THAT isn't verified in the
  // colour, the bordered Vehicle frame once it is (the same
  // `landOnOnceVerified`). Its old `extendedart+vehicle` rows are answered
  // once the frame is verified in every printed colour
  // (lib/frames/frame-requests.ts TAKEN_OVER).
  {
    key: "extendedart/vehicle",
    exactLabel: "Extended-art Vehicle frame",
    match: EXTENDED_VEHICLE_DRAWS,
    outcome: {
      status: "nearest",
      template: { family: "extended" },
      onceVerified: "extendedartvehicle",
      exactOnceVerified: true,
      landOnOnceVerified: vehicleDressStandIn("extended-art Vehicle"),
      reason: "PipGlyph's extended-art Vehicle frame isn't verified yet",
      blockedBy: "4.5f",
    },
    gapsOnceVerified: ["crown", "two-colour", "two-colour-hybrid"],
  },
  // An extended-art Spacecraft (13 printings: EOE #321–355, EOC #27 / #34,
  // TRK #481) prints the station frame without the art window's rails: the
  // `station` gap, before the pieces the extended-art frame lacks. Its own
  // frame exists since TODO 4.27a step 2 (`extendedartstation`): once that
  // is verified in the card's colour the gap rule names it and is exact
  // (stationDress) — the oracle text is already the tiers' grammar; until
  // then the bordered station frame is its landing once THAT is verified,
  // the extended-art frame before (still nearest either way).
  // …and a Universes Beyond extended-art printing the `ub/extendedart` rule
  // above leaves out (a Vehicle, a coloured artifact, a see-through
  // colourless card, the Nyx starfield, a layout or a double-faced card)
  // the streaked dress the extended-art frame doesn't draw (TODO 4.25).
  // An extended-art PROTOTYPE (TODO 4.7: BRO #309–377, the seven booster-fun
  // printings) prints the Prototype frame's band on the extended-art frame,
  // which PipGlyph doesn't draw yet (the frame's PR 3, owner decision 11):
  // NEAREST on the bordered Prototype frame once it is verified in the
  // band's colour — the band is the card's mechanic — main's extended-art
  // creature until then (finalizeImportMatch: printed_prototype_main).
  {
    key: "prototype/extended",
    exactLabel: "Extended-art Prototype frame",
    match: { effectsAny: ["extendedart"], kinds: ["prototype"] },
    outcome: {
      status: "nearest",
      template: "prototype",
      reason: "PipGlyph's Prototype frame has no extended-art dress yet",
      blockedBy: "4.7",
    },
  },
  ...stationDress(
    withGaps(
      {
        key: "extendedart",
        exactLabel: "Extended-art frame",
        match: { effectsAny: ["extendedart"] },
        outcome: { status: "exact", template: { family: "extended" }, landOnOnceVerified: vehicleStandIn("extended art") },
      },
      ["layout", "dfc", "station", "etched", "border", "universes-beyond", "crown", "vehicle", "two-colour", "two-colour-hybrid"],
      // An extended-art double-faced printing (60 transform, 24 modal) waits
      // on its own faces, 5.7b — not the standard frame's dfc item.
      { dfc: "5.7b" },
    ),
    {
      standIn: stationStandIn("extended art", "PipGlyph's extended-art Station frame isn't verified in its colour yet"),
      own: "extendedartstation",
      exact: true,
    },
  ),
  {
    key: "nyx/2003",
    exactLabel: "Nyx frame (2003)",
    match: { frames: ["2003"], effectsAny: ["enchantment"] },
    outcome: {
      status: "nearest",
      template: "nyx",
      reason: "PipGlyph's Nyx frame is the 2015 constellation showcase",
      blockedBy: "4.7",
    },
  },
  {
    key: "era/1997/coloured-artifact",
    exactLabel: "Coloured artifact frame (1997)",
    match: {
      frames: ["1997"],
      typeWordsAny: ["artifact"],
      kinds: ["artifact", "creature"],
      colorCount: { min: 1 },
    },
    outcome: {
      status: "nearest",
      template: "m15artifact",
      reason: "PipGlyph has no coloured artifact frame for this border era",
      blockedBy: "4.10g",
    },
  },
  {
    key: "era/2003/coloured-artifact",
    exactLabel: "Coloured artifact frame (2003)",
    match: {
      frames: ["2003"],
      typeWordsAny: ["artifact"],
      kinds: ["artifact", "creature"],
      colorCount: { min: 1 },
    },
    outcome: {
      status: "nearest",
      template: "m15artifact",
      reason: "PipGlyph has no coloured artifact frame for this border era",
      blockedBy: "4.10g",
    },
  },

  // --- 5.4: the double-faced kinds -------------------------------------------
  // A transform / modal printing whose faces land on the double-faced bodies
  // (the mapper's dfcImportOf: the Transform kind since 5.1a, the Modal kind
  // since 5.1b) is EXACT on its front body — the `dfc` gap is drawn there
  // (gapDrawnBy) — and the creator's verification (withVerification,
  // finalizeImportMatch) says "not yet verified" until the front body is
  // ticked in the front's colour AND the back body in the back's; a
  // 2003-frame one (ISD / DKA / AVR) is nearest on the M15 bodies, a devoid
  // or snow one (MH3 #253 Drowner of Truth, KHM #179 Jorn) nearest on the
  // body for its dress and landing on the era's dress frame (5.11: no devoid
  // or snow double-faced body exists). The walker, colourless-face and
  // borderless rules above take theirs first.
  {
    key: "dfc/2003",
    exactLabel: "Transform frame (2003)",
    match: { frames: ["2003"], kinds: ["transform"] },
    outcome: {
      status: "nearest",
      template: { family: "dfc" },
      reason: "PipGlyph's transform frames are M15-era",
      blockedBy: "4.10g",
    },
  },
  // A devoid or snow double-faced printing (MH3's five devoid MDFCs, KHM
  // #179 Jorn): the printing's frame IS the body, nearest for its dress,
  // and the import LANDS on the era's dress frame with a legacy back
  // (dfcImportOf blocks it as "dress"; `landOn` the m15 family's pick, which
  // reads the effects: m15devoid / m15snow) — today's landing, never the
  // plain body as a look the print doesn't have (5.1b skeptic: without the
  // block `modal/2015` judged Jorn EXACT on the plain modal front, and an
  // unverified Drowner fell to plain m15).
  {
    key: "dfc/devoid",
    exactLabel: "Devoid double-faced card",
    match: { dfcBlocked: ["dress"], effectsAny: ["devoid"] },
    outcome: {
      status: "nearest",
      template: { family: "dfc" },
      landOn: { family: "m15" },
      reason: "a devoid double-faced card prints the devoid frame, which PipGlyph's double-faced bodies don't dress yet",
      blockedBy: "5.11",
    },
  },
  {
    key: "dfc/snow",
    exactLabel: "Snow double-faced card",
    match: { dfcBlocked: ["dress"], effectsAny: ["snow"] },
    outcome: {
      status: "nearest",
      template: { family: "dfc" },
      landOn: { family: "m15" },
      reason: "a snow double-faced card prints the snow frame, which PipGlyph's double-faced bodies don't dress yet",
      blockedBy: "5.11",
    },
  },
  ...withGaps(
    {
      key: "modal/2015",
      exactLabel: "M15 (2015) modal double-faced frame",
      match: { frames: ["2015"], kinds: ["mdfc"] },
      outcome: { status: "exact", template: { family: "dfc" } },
    },
    DFC_BODY_GAPS,
  ),
  // --- 4.5d part B: the saga creature's back ---------------------------------
  // A transform printing whose BACK is a saga creature (FIN's Dominants'
  // summons: dfcImportOf puts the back on `sagacreaturedfcback`) — the
  // transform front and the saga creature back, verified on both faces like
  // every double-faced landing. A rule of its own so that, while the back
  // body waits for its tick, the import names IT (finalizeImportMatch:
  // "Not yet verified", this signature, 4.5d) — never the Universes Beyond
  // dress every FIN printing also wears, which is its first gap once both
  // faces land. Its two-colour summons' backs wear gold (the body has no pair
  // masters): the `two-colour` gap holds although the front draws its pairs.
  ...withGaps(
    {
      key: SAGA_CREATURE_BACK_SIGNATURE,
      exactLabel: "Saga creature (transform back) frame",
      match: { frames: ["2015"], kinds: ["transform"], dfcBackBodies: ["sagacreaturedfcback"] },
      outcome: { status: "exact", template: { family: "dfc" }, blockedBy: "4.5d" },
      undrawnGaps: ["two-colour"],
    },
    ["layout", "parchment-land-back", ...DFC_BODY_GAPS.filter((gap) => gap !== "layout")],
  ),
  // --- 5.8: the Ixalan parchment land back ----------------------------------
  // A compass-family transform printing (Ixalan, Rivals of Ixalan and their
  // prerelease, Buy-a-Box, From the Vault, Judge and The List twins: 54
  // printings, every one with a LAND back) lands its back on the Ixalan
  // parchment land back (dfcImportOf → ixalanLandBackBodyFor) — the
  // printing's own frame, verified on both faces like every double-faced
  // landing. A rule of its own so that, while the back body waits for its
  // tick in the back's colour, the import names IT (finalizeImportMatch: "Not
  // yet verified", this signature, 5.8) and lands where it did before (the
  // plain land back, colourless). Its gaps are the M15 era's but the
  // parchment: the body draws it. Lost Caverns of Ixalan's parchment back
  // (the arrows family) has no source and keeps `transform/2015` with the
  // `parchment-land-back` gap.
  ...withGaps(
    {
      key: IXALAN_LAND_BACK_SIGNATURE,
      exactLabel: "Ixalan parchment land back (transform) frame",
      match: { frames: ["2015"], kinds: ["transform"], dfcBackBodies: ["ixalanlandback"] },
      outcome: { status: "exact", template: { family: "dfc" }, blockedBy: "5.8" },
    },
    ["layout", ...DFC_BODY_GAPS.filter((gap) => gap !== "layout")],
  ),
  ...withGaps(
    {
      key: "transform/2015",
      exactLabel: "M15 (2015) transform frame",
      match: { frames: ["2015"], kinds: ["transform"] },
      outcome: { status: "exact", template: { family: "dfc" } },
    },
    // The Ixalan parchment land back (5.8) is the most visible miss after an
    // unmodelled layout; the rest are the M15 era's.
    ["layout", "parchment-land-back", ...DFC_BODY_GAPS.filter((gap) => gap !== "layout")],
  ),

  // --- 5.5 (b): the transforming Saga -----------------------------------------
  // A transforming Saga the mapper puts on the double-faced saga front
  // (dfcImportOf: kind `saga` — NEO's 23 and their promos, TLA #117) is
  // EXACT on it (the `dfc` gap is drawn there), verified on both faces like
  // every double-faced landing (finalizeImportMatch: short of either it
  // lands on the one-faced saga frame with a legacy back, as before). A
  // Saga BACK (MOM's praetors, LCI #189, FIN's summons) and a colourless
  // Avatar back keep their rules (`layout/2015` + the `dfc` gap;
  // `dfc/colourless-face`).
  ...withGaps(
    {
      key: "saga/dfc/2015",
      exactLabel: "Saga (transform front) frame",
      match: { frames: ["2015"], kinds: ["saga"], dfcKinds: ["saga"] },
      outcome: { status: "exact", template: { family: "dfc" } },
    },
    ["nyx-saga-front", "etched", "border", "universes-beyond", "crown", "two-colour", "two-colour-hybrid"],
  ),

  // --- 4.5d: the saga creature -------------------------------------------------
  // A one-faced saga whose type line says Creature (FIN / FIC / PFIN's
  // "Summon:" cards, 2025 — 29 black-bordered printings, Scryfall
  // 2026-10-28; every one Universes Beyond's triangle stamp) prints the saga
  // creature body: the textured saga with its type bar raised, a second box
  // and a P/T plate. Until `sagacreature` is verified in the card's colour
  // the saga frame is the nearest — where the import always landed; once it
  // is, this rule names it (`onceVerified`) and is exact (the triangle
  // stamp, the `universes-beyond` gap, is drawn there). The borderless
  // printings are named by `borderless/layout` above and stay (4.38).
  ...withGaps(
    {
      key: "saga/creature/2015",
      exactLabel: "Saga creature frame",
      match: { frames: ["2015"], borders: ["black"], kinds: ["saga"], layouts: ["saga"], typeWordsAny: ["creature"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "sagacreature",
        exactOnceVerified: true,
        reason: "PipGlyph's saga creature frame isn't verified yet",
        blockedBy: "4.5d",
      },
    },
    ["omen", "dfc", "etched", "border", "crown", "two-colour", "two-colour-hybrid"],
  ),

  // --- 4.5d: the TEXTURED saga ---------------------------------------------
  // Every black-bordered one-faced saga printed from Tarkir: Dragonstorm
  // (2025-04) on prints the textured (Nyx) saga — Scryfall's `enchantment`
  // frame effect on `layout:saga` (2026-11-30: 72 black-bordered printings
  // — 42 one-colour, 15 two-colour, TDM / PTDM's fifteen three-colour gold
  // sagas; SPM / PSPM, TLA, TLE, MSC, MSH, HOB, TRC, TRK, TMT, EOC, ECC, FDC
  // and PLST EOC-52; nothing before TDM carries the effect on a plain saga). Until `saganyx` is verified in the card's
  // colour the saga frame is the nearest — where the import always landed;
  // once it is, this rule names it (`onceVerified`) and is exact. Its gold-
  // split pairs are drawn on both frames (15 two-colour printings: EOC #52
  // …), so the two-colour dress is no gap here (a nearest rule's gap rules
  // are not judged by the frame they land on); no legendary textured saga
  // is printed, so the crown is a gap of the textured frame alone (none
  // holds today), as is a hybrid dress (none printed). A saga creature (FIN's
  // summons) is `saga/creature/2015`'s, above; the borderless and showcase
  // printings are named by `borderless/*` (4.38) and stay.
  ...withGaps(
    {
      key: "saga/nyx/2015",
      exactLabel: "Saga (textured) frame",
      match: { frames: ["2015"], borders: ["black"], kinds: ["saga"], layouts: ["saga"], effectsAny: ["enchantment"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "saganyx",
        exactOnceVerified: true,
        reason: "PipGlyph's textured saga frame isn't verified yet",
        blockedBy: "4.5d",
      },
    },
    ["omen", "dfc", "etched", "border", "universes-beyond", "crown", "two-colour-hybrid"],
  ),

  // --- 4.5e: the Class and Case frames ------------------------------------
  // Every black-bordered Class (AFR 2021 → today, layout:class) and Case (MKM
  // 2024 → today, layout:case) prints the Class / Case body (Scryfall
  // 2026-12-04: 62 plain Class printings, 24 plain Case printings; the eight
  // 2026 ones — TMT, SOC, MBC — the textured dress, Scryfall's `enchantment`
  // effect). Until `class` / `case` is verified in the card's colour the
  // M15 frame is the nearest — where the import always landed, main's
  // landing (TODO 4.27's rule); once it is, this rule names it
  // (`onceVerified`) and is exact. What the frame doesn't draw yet stays a
  // gap there. The borderless printings are `borderless/layout`'s (4.38)
  // and stay.
  //
  // The TEXTURED printings (TODO 4.5e PR 3; owner decision 11a): the
  // textured looks (`classnyx`, `casenyx`) once verified in the colour,
  // exact; until then the plain Class / Case where THAT is verified,
  // nearest, the starfield its gap (FrameMatch.onceVerifiedFallback, the
  // token Nyx dress's stand-in); else main's M15.
  //
  // The COLOURLESS Case (MKM #1 Case of the Shattered Pact: no colour, no
  // Artifact word) prints the SEE-THROUGH frame — `case/c` since PR 3
  // (scripts/build-case-see-through.mjs), so `case/2015` names it exact
  // once `case/c` is verified (the artifact frame stood in there before, and
  // `case/colourless` kept it off). A colourless Class was never printed.
  ...withGaps(
    {
      key: "class/nyx/2015",
      exactLabel: "Class (textured) frame",
      match: { frames: ["2015"], borders: ["black"], layouts: ["class"], effectsAny: ["enchantment"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "classnyx",
        exactOnceVerified: true,
        reason: "PipGlyph's textured Class frame isn't verified yet",
        blockedBy: "4.5e",
      },
      // The plain Class's stand-in names the starfield as 4.5e's.
      gapBlockedBy: { nyx: "4.5e" },
    },
    ["omen", "dfc", "etched", "border", "universes-beyond", "crown", "two-colour", "two-colour-hybrid"],
    { "two-colour": "4.5e", "two-colour-hybrid": "4.5e", nyx: "4.5e" },
  ),
  ...withGaps(
    {
      key: "case/nyx/2015",
      exactLabel: "Case (textured) frame",
      match: { frames: ["2015"], borders: ["black"], layouts: ["case"], effectsAny: ["enchantment"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "casenyx",
        exactOnceVerified: true,
        reason: "PipGlyph's textured Case frame isn't verified yet",
        blockedBy: "4.5e",
      },
      // The plain Case's stand-in names the starfield as 4.5e's.
      gapBlockedBy: { nyx: "4.5e" },
    },
    ["omen", "dfc", "etched", "border", "universes-beyond", "crown", "two-colour", "two-colour-hybrid"],
    { "two-colour": "4.5e", "two-colour-hybrid": "4.5e", nyx: "4.5e" },
  ),
  ...withGaps(
    {
      key: "class/2015",
      exactLabel: "Class frame",
      match: { frames: ["2015"], borders: ["black"], layouts: ["class"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "class",
        exactOnceVerified: true,
        reason: "PipGlyph's Class frame isn't verified yet",
        blockedBy: "4.5e",
      },
    },
    ["omen", "dfc", "etched", "border", "universes-beyond", "crown", "two-colour", "two-colour-hybrid"],
    { "two-colour": "4.5e", "two-colour-hybrid": "4.5e" },
  ),
  ...withGaps(
    {
      key: "case/2015",
      exactLabel: "Case frame",
      match: { frames: ["2015"], borders: ["black"], layouts: ["case"] },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "case",
        exactOnceVerified: true,
        reason: "PipGlyph's Case frame isn't verified yet",
        blockedBy: "4.5e",
      },
    },
    ["omen", "dfc", "etched", "border", "universes-beyond", "crown", "two-colour", "two-colour-hybrid"],
    { "two-colour": "4.5e", "two-colour-hybrid": "4.5e" },
  ),

  // --- 1.4: layout kinds ---------------------------------------------------
  // A FUSE split card on the 2015 frame (TODO 4.7's fuse; research
  // 2026-12-04, design-backup/mutate/research): GK1 #45, CMR #456, DMC #174,
  // MOC #343, WHO #131 / #736, PIP #222 / #750 and TMC #35 — and Magic
  // Online's ten — print their two halves over a full-width fuse bar ("Fuse
  // (You may cast one or both halves of this card from your hand.)", each
  // half's colour fading into the other's at the seam), each half's box
  // about 85 px shorter than the plain split's. PipGlyph's split frame draws
  // no bar: `nearest` there (the `fuse` gap). A Mystery Booster PLAYTEST fuse
  // card (UNK, five) prints its own playtest frame — one portrait box with
  // both halves written in it — so its gap is `playtest`, named first. Main
  // named twenty of them exact (the Universes Beyond four nearest, for their
  // dress). Until the fuse dress is verified their landing is main's: the
  // gap moves the match's status, signature and item, never the frame
  // (fuse-gap-main.test.ts). Since the fuse dress (TODO 4.7's fuse) the
  // `+fuse` rule names it once verified in the printing's colour — exact
  // there, but for a later gap it doesn't draw either: the Universes Beyond
  // four keep that dress's gap, nearest on it (fuseOnceVerified); the
  // playtest cards keep main's landing.
  // The base is never reached: every fuse printing has the bar (the `+fuse`
  // rule). Its later gaps are `layout/2015`'s, so a Universes Beyond fuse
  // card still names that dress.
  ...fuseOnceVerified(
    withGaps(
      {
        key: "fuse/2015",
        exactLabel: "Fuse split card",
        match: { frames: ["2015"], kinds: ["split"], keywordsAny: ["Fuse"] },
        outcome: { status: "exact", template: { family: "m15" } },
      },
      ["playtest", "fuse", ...LAYOUT_2015_GAPS],
      LAYOUT_2015_GAP_ITEMS,
    ),
  ),
  ...withGaps(
    {
      key: "layout/2015",
      exactLabel: ({ facts }) => `${facts.kind ? KIND_DEFS[facts.kind].label : "Layout"} frame`,
      match: { frames: ["2015"], kinds: LAYOUT_KINDS },
      outcome: { status: "exact", template: { family: "m15" } },
    },
    // The layout frames' crown and two-colour pieces (TODO 4.6.0) are drawn
    // family by family (4.6f, a family per PR): the adventure's crown and
    // both pair dresses (WOE #220 Beluna's crown, MKM #212's pair) and the
    // saga's crown and gold-split pairs (DSK #75's crown, KHM #201's pair; no
    // hybrid saga was printed) drop out there by themselves (gapDrawnBy) —
    // and a two-colour split or aftermath
    // (HOU #157 Driven // Despair g|b) prints each part in its own colour:
    // that is 4.26's per-part colour, not the two-colour dress, so the gap's
    // item follows the frame the printing lands on (as the registry's
    // aftermath/m note says).
    // A Universes Beyond saga (254 printings), adventure or split wears
    // the streaked dress the layout frames have no twin for (TODO 4.25).
    // A Prepare printing whose spell's page is another colour (TODO 4.27):
    // the per-part colour, 4.26.
    LAYOUT_2015_GAPS,
    LAYOUT_2015_GAP_ITEMS,
  ),
  // --- 4.5e: the leveler's older printings ----------------------------------
  // Rise of the Eldrazi's levelers on the 2003 frame (ROE 2010, its promos,
  // DDG, C13 and The List's: 45 printings) print the 2003 design, which
  // PipGlyph doesn't draw yet (TODO 4.5e's PR 3) — they land on the 2015
  // leveler frame, nearest, once it is verified in their colour (owner
  // decision 2a), main's 2003 creature frame until then
  // (finalizeImportMatch).
  {
    key: "leveler/older",
    exactLabel: ({ frame }) => `Leveler frame (${frame})`,
    match: { kinds: ["leveler"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph's leveler frame is the 2015 design; this printing wears the 2003 one",
      blockedBy: "4.5e",
    },
  },
  // The fuse split cards on the 2003 frame (TODO 4.7's fuse: Dragon's Maze
  // #121–135 2013, its prerelease promo, Magic Online's PRM #48586 and The
  // List's DGM reprints — 21 printings) print the full-width fuse bar under
  // the 2003 frame's halves: they land on the fuse dress, NEAREST, once it
  // is verified in their colour (owner decision, 2026-12-05) — the bar is
  // theirs, the 2003 border isn't — and, until then, where `layout/older`
  // landed them (the split frame), its words and item: only the key is
  // their own.
  {
    key: "fuse/older",
    exactLabel: ({ frame }) => `Fuse split card (${frame} frame)`,
    match: { kinds: ["split"], keywordsAny: ["Fuse"] },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "fuse",
      reason: "PipGlyph's layout frames are M15-era",
      blockedBy: "4.10g",
    },
  },
  {
    key: "layout/older",
    exactLabel: ({ facts, frame }) =>
      `${facts.kind ? KIND_DEFS[facts.kind].label : "Layout"} frame (${frame})`,
    match: { kinds: LAYOUT_KINDS },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "PipGlyph's layout frames are M15-era",
      blockedBy: "4.10g",
    },
  },

  // --- 1.4: the border eras, with their anatomy gaps -----------------------
  ...withGaps(
    {
      key: "era/1993",
      exactLabel: "Alpha (1993) frame",
      match: { frames: ["1993"] },
      outcome: { status: "exact", template: { family: "alpha" } },
    },
    ["border", "later-white-1993", "marks", "two-line-footer"],
    // A border the 1993 frame doesn't draw waits on the later 1993 drawings
    // (4.30c): the Pro Tour Collector Set's gold, on Fourth Edition's drawing
    // (owner 2026-12-10), and the Revised-era whites logged under this key
    // before 4.30b gave them their own gap — so the request log's item for an
    // `era/1993+border` row is 4.30c, not the white border's done 4.30. An
    // item of the landing (a function), never the string form: a string
    // override reads "waits on another item" and keeps the gap undrawn on the
    // rule's own frames (gapDrawnOnOwnFrame), which would re-open the 2ED
    // rows the pair draws.
    { border: ERA_1993_BORDER_ITEM },
  ),
  {
    key: "era/1997/planeswalker",
    exactLabel: "Planeswalker (1997 frame)",
    match: { frames: ["1997"], kinds: ["planeswalker", "battle"] },
    outcome: {
      status: "nearest",
      template: { family: "retro" },
      reason: "PipGlyph has no planeswalker frame for this border era",
      blockedBy: "4.10g",
    },
  },
  ...withGaps(
    {
      key: "era/1997",
      exactLabel: "Retro (1997) frame",
      match: { frames: ["1997"] },
      outcome: { status: "exact", template: { family: "retro" } },
    },
    [...OLD_ERA_GAPS, "timeshifted-frame", "reprint-colours"],
  ),
  {
    key: "era/2003/planeswalker",
    exactLabel: "Planeswalker (2003 frame)",
    match: { frames: ["2003"], kinds: ["planeswalker", "battle"] },
    outcome: {
      status: "nearest",
      template: { family: "modern" },
      reason: "PipGlyph has no planeswalker frame for this border era",
      blockedBy: "4.10g",
    },
  },
  ...withGaps(
    {
      key: "era/2003",
      exactLabel: "Modern (2003) frame",
      match: { frames: ["2003"] },
      outcome: { status: "exact", template: { family: "modern" } },
    },
    OLD_ERA_GAPS,
  ),
  // A Spacecraft or a Planet on the plain 2015 frame (TODO 4.27a, step 0;
  // Edge of Eternities 2025 → today: 65 of the 91 station printings, Scryfall
  // 2026-10-13) prints the STATION frame, which PipGlyph doesn't draw: the
  // import lands where it always did — the artifact frame for a Spacecraft,
  // the land frame for a Planet, its tiers as plain rules text — but as that
  // frame's NEAREST, and the request log counts the ask (before this rule
  // `era/2015` called them exact and nothing was logged). Since the build
  // (4.27a step 1) the station frame exists: once `m15station` /
  // `m15stationland` is verified in the card's colour this rule names it
  // instead (`onceVerified`, as the Vehicle rule below) and is exact — the
  // oracle text is already the tiers' grammar (lib/cards/station.ts), so the
  // import draws its bands as it lands. Until then: the same landing as
  // before, saying the frame isn't verified.
  {
    key: "station/2015",
    exactLabel: ({ facts }) => (facts.kind === "land" ? "Station frame (Planet)" : "Station frame (Spacecraft)"),
    match: { frames: ["2015"], ...GAPS.station.match },
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: { family: "station" },
      exactOnceVerified: true,
      reason: "PipGlyph's Station frame isn't verified yet",
      blockedBy: GAPS.station.blockedBy,
    },
  },
  // A Vehicle on the plain 2015 frame (TODO 4.5c; Kaladesh 2016 → today)
  // prints the Vehicle frame: the bronze frame and the brown P/T plate with
  // white digits. Until `m15vehicle` is verified in the card's colour the
  // artifact frame is the nearest, as before; once it is, this rule names it
  // instead (`onceVerified`) and is exact (`exactOnceVerified`) — the plate
  // gap is drawn there (gapDrawnBy), every other M15-era gap still names
  // the item that finishes the match (a two-colour Vehicle prints the split,
  // DFT #188–220: the frame's ten pair masters draw it). A Vehicle BACK face
  // (BOT's converts), the extended-art and borderless Vehicles and the one
  // silver-plated print (SILVER_PLATE_VEHICLE_PINS) keep the `vehicle` gap —
  // the extended-art and borderless ones LANDING on the Vehicle frame once
  // it is verified (their rules' `landOnOnceVerified`), still `nearest`.
  // A Universes Beyond Vehicle on the plain 2015 frame (TODO 4.25
  // follow-up, owner approval 2026-12-07; UB_VEHICLE_DRAWS: 44 printings,
  // 40K 2022 → FIN 2025) prints the Vehicle frame in the Universes Beyond
  // dress — the pack's bronze 'Vehicle Frame', the streaked bars and box,
  // the brown plate with white digits. Once `m15ubvehicle` is verified in
  // the card's colour this rule names it (`onceVerified`) and is exact
  // (`exactOnceVerified`: the crown, the two-colour split and the triangle
  // stamp are drawn there). Until then the import lands where it did before
  // the frame existed (the `vehicle/2015` rule's `universes-beyond` gap):
  // the Vehicle frame where IT is verified in the colour
  // (`onceVerifiedFallback`), nearest, the dress its gap; else the artifact
  // frame. Every other Universes Beyond Vehicle (extended art, borderless,
  // the etched run, a Vehicle back) keeps its rule and gap.
  {
    key: "ub/vehicle",
    exactLabel: "Universes Beyond Vehicle frame (2022–25)",
    match: UB_VEHICLE_DRAWS,
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      onceVerified: "m15ubvehicle",
      exactOnceVerified: true,
      onceVerifiedFallback: "m15vehicle",
      reason: "PipGlyph's Universes Beyond Vehicle frame isn't verified yet",
      blockedBy: "4.25",
    },
    gapsOnceVerified: M15_ERA_GAPS.filter((gap) => gap !== "vehicle"),
  },
  ...withGaps(
    {
      key: "vehicle/2015",
      exactLabel: "Vehicle frame (2015)",
      match: BROWN_PLATE_VEHICLE,
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "m15vehicle",
        exactOnceVerified: true,
        reason: "PipGlyph's Vehicle frame isn't verified yet",
        blockedBy: "4.5c",
      },
    },
    M15_ERA_GAPS.filter((gap) => gap !== "vehicle"),
  ),
  // A Universes Beyond printing on the plain 2015 frame (TODO 4.25; the
  // 2021-11 Secret Lair drops and 40K 2022 → Final Fantasy 2025: 3,784
  // printings, Scryfall 2026-10-13) prints the Universes Beyond frame.
  // Until its template is verified in the card's colour the M15 frame is
  // the nearest — where the import always landed; once it is, this rule
  // names it (`onceVerified`) and is exact (`exactOnceVerified`), every
  // other M15-era gap still naming its own item. Spells, artifacts and
  // lands only: a Vehicle keeps the Vehicle rule above (the bronze frame
  // is the closer one). A colourless NON-artifact spell (ACR #1, FIN #2,
  // WHO #9 / #614) takes the rule too since the spell frame's colourless
  // master is print's see-through frame (TODO 4.25 follow-up, owner Round
  // 57): the see-through `m15/c` is its nearest until `m15ub/c` is ticked.
  ...withGaps(
    {
      key: "ub/2015",
      exactLabel: "Universes Beyond frame (2021–25)",
      match: {
        frames: ["2015"],
        borders: ["black"],
        kinds: ["land", "artifact", ...UB_SPELL_KINDS],
        layouts: ["normal"],
        // The foil-etched and "inverted" Universes Beyond printings (ACR's
        // etched run, 40K's, the Fallout serials) are dresses of their own:
        // they stay where they landed.
        effectsNone: ["etched", "inverted"],
        allOf: [UB_DRESS],
      },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: { family: "ub" },
        exactOnceVerified: true,
        reason: "PipGlyph's Universes Beyond frame isn't verified yet",
        blockedBy: "4.25",
      },
    },
    M15_ERA_GAPS.filter((gap) => gap !== "universes-beyond"),
  ),
  // An enchantment on the plain 2015 frame that prints the Nyx dress (TODO
  // 4.7; Scryfall's `enchantment` frame effect — `frame:nyxtouched`: every
  // enchantment creature and enchantment artifact, C15 2015 → today, and
  // every enchantment since Foundations 2024; 983 plain black-bordered
  // printings on 2026-10-13) is `era/2015+nyx`, as it always was: the
  // kind's M15 frame, `nearest`, the starfield its gap. That rule now names
  // `m15nyx` once it is verified in the card's colour (nyxOnceVerified:
  // `onceVerified`, exact — the starfield is drawn there, gapDrawnBy; a
  // legendary one wears the Nyx crown, a two-colour one the frame's pair
  // masters, both drawn; any later gap that still holds keeps it nearest).
  // Until then NOTHING about the match changes — signature, reason, gaps,
  // landing. Only where the Nyx frame dresses the card as it stands
  // (kindMisfit): the Enchantment kind, a creature or an artifact whose face
  // says Enchantment. A saga (4.5d), a class, a case and an adventure (the
  // `layout` gap), a double-faced printing (`dfc`: the flag is the card's,
  // only one face is the enchantment — FIN's Dominants, NEO's sagas) and a
  // token (4.51's `nyx-dress`) never reach it, and the borderless,
  // extended-art and showcase printings are named by earlier rules.
  // A legendary arch token's crown is 4.53b's, not 4.6f's (ERA_CROWN_ITEM).
  // --- 4.7's mutate: the 2020 bordered design ----------------------------
  // A mutate creature on the plain black-bordered 2015 frame (IKO, C20 and
  // its oversized #12, the Ikoria promos, PL22, DMC, MOC, The List — 60
  // paper printings, Scryfall 2026-12-04; Magic Online's promos of the
  // design too) prints the mutate frame: M15 with a see-through type bar
  // and a see-through band at the top of the text box holding the Mutate
  // line. Until `m15mutate` is verified in the card's colour the M15 frame is
  // the nearest — where the import always landed, its text in one box; once
  // it is, this rule names it (`onceVerified`) and is exact
  // (`exactOnceVerified`) — the crown and the gold-split pair are drawn there
  // (gapDrawnBy), every other M15-era gap still naming its item. The IKO
  // showcase, the borderless Ikoria / Godzilla printings and the Fallout
  // Pip-Boy print no band (no reminder, the line in one box): earlier rules
  // keep them (4.11, 4.38), as do Magic Online's `inverted` promos — owner
  // answer 7. Every remix of one lands where its import lands (the frame's
  // AI PR, owner Q14 (a)).
  ...withGaps(
    {
      key: "mutate/2015",
      exactLabel: "Mutate frame (2020)",
      match: {
        frames: ["2015"],
        borders: ["black"],
        layouts: ["mutate"],
        kinds: ["creature"],
        effectsNone: ["showcase", "inverted", "extendedart", "fullart"],
      },
      outcome: {
        status: "nearest",
        template: { family: "m15" },
        onceVerified: "m15mutate",
        exactOnceVerified: true,
        reason: "PipGlyph's mutate frame isn't verified yet",
        blockedBy: "4.7",
      },
    },
    M15_ERA_GAPS.filter((gap) => gap !== "layout" && gap !== "vehicle" && gap !== "tall-box"),
  ),
  // --- 4.7's tall walker: the bordered planeswalker's tall box -----------
  // A planeswalker on the plain 2015 frame with four printed ability rows or
  // more (walkerRowCount — a loyalty ability is a row, a run of statics
  // shares one; Teferi, Master of Time M21 #75, Liliana, Dreadhorde General
  // WAR #97, The Wandering Emperor NEO #42) prints the TALL box: the type
  // bar and the box's top 138 px higher. The type bar of all 999
  // black-bordered one-faced 2015-frame walker printings was read on
  // Scryfall's scans (2026-12-09): every plain one prints the box its rows
  // pick but Gideon Blackblade and Comet, Stellar Pup (WALKER_ROW_BOX_PINS:
  // tall on fewer rows — the era rule's `row-box` gap). Until `m15pwtall` is
  // verified in the card's colour the regular box STANDS IN: the match is
  // main's — exact on m15pw under the era rule's own label, its rows set
  // shorter, no chooser and no request row (the #896 check, R3); a request
  // row a gap writes names this signature. Once it is verified this rule names
  // the tall box (`onceVerified`) and is exact there, every M15-era gap
  // still naming its item before and after the swap (gapsOnceVerified). A
  // two-colour walker keeps the era rule (m15pw's pair masters, the walker
  // pairs; the tall box's pairs are a later step), and a playtest printing
  // (Mystery Booster's, Unknown Event's: their own frame, 4.15) main's
  // landing; the showcases, the extended-art, borderless, Double Feature
  // and Signature Spellbook ones are named by earlier rules (their bordered
  // landing takes the tall twin where it is verified: finalizeImportMatch).
  ...withGaps(
    {
      key: "planeswalker/tall/2015",
      // The era rule's label: the printing IS the 2015 frame, and the
      // regular box stands in until the tall one is verified.
      exactLabel: "M15 (2015) frame",
      match: {
        frames: ["2015"],
        kinds: ["planeswalker"],
        walkerRows: { min: TALL_WALKER_MIN_ROWS },
        noneOf: [{ promosAny: ["playtest"] }, { colorCount: { min: 2, max: 2 } }],
      },
      outcome: { status: "exact", template: { family: "m15" }, onceVerified: "m15pwtall" },
    },
    M15_ERA_GAPS,
    { crown: ERA_CROWN_ITEM },
    // (The exact base needs no `exactOnceVerified`: exact before the swap,
    // exact after it — and a first pass's "not yet verified" on the stand-in
    // reads back as exact (withoutPreviousVerdicts). Its gap rules do: they
    // name their gaps after the swap too.)
  ).map((rule): Rule => (rule.gaps ? { ...rule, outcome: { ...rule.outcome, exactOnceVerified: true }, gapsOnceVerified: rule.gaps } : rule)),
  ...nyxOnceVerified(
    withGaps(
      {
        key: "era/2015",
        exactLabel: "M15 (2015) frame",
        match: { frames: ["2015"] },
        outcome: { status: "exact", template: { family: "m15" } },
      },
      // (…and a leveler the leveler frame doesn't draw, TODO 4.5e: MB2
      // #620, the one non-creature leveler, prints on the 2015 frame.)
      // (…and a walker that prints the other ability box than its rows
      // pick, TODO 4.7's tall walker: WALKER_ROW_BOX_PINS' bordered ones.)
      ["leveler", "row-box", ...M15_ERA_GAPS],
      { crown: ERA_CROWN_ITEM, "row-box": "4.7" },
    ),
  ),
  {
    key: "unknown-frame",
    exactLabel: ({ frame }) => (frame ? `${frame} frame` : "Unknown frame"),
    match: {},
    outcome: {
      status: "nearest",
      template: { family: "m15" },
      reason: "Scryfall reports a frame PipGlyph doesn't know",
    },
  },
];

/** Every signature id, in rule order — the vocabulary 1.6's request log
 *  stores. */
export const FRAME_SIGNATURE_KEYS: readonly string[] = FRAME_SIGNATURE_RULES.map((r) => r.key);

const SIGNATURE_KEY_SET: ReadonlySet<string> = new Set(FRAME_SIGNATURE_KEYS);

export function isKnownFrameSignature(key: string | null | undefined): boolean {
  return typeof key === "string" && SIGNATURE_KEY_SET.has(key);
}

/** The templates a rule can produce (for the completeness check). */
export function templatesOfRule(rule: Rule): readonly FrameTemplate[] {
  const of = (spec: TemplateSpec) => (typeof spec === "string" ? [spec] : FAMILIES[spec.family].produces);
  const later = rule.outcome.onceVerified;
  return later ? [...of(rule.outcome.template), ...of(later)] : of(rule.outcome.template);
}

/** The BACK bodies a rule's printings land on (`Match.dfcBackBodies`, its
 *  own match and its `allOf` parts — never an `anyOf` branch): the saga
 *  creature back of `saga/creature/dfc/2015` (TODO 4.5d part B). The
 *  outcome names the FRONT body only; an import of such a printing is exact
 *  only once the back body is verified too (finalizeImportMatch), so a
 *  reader of "where does this frame stand" counts these with
 *  templatesOfRule (lib/frames/requested-frames.ts exactFramesOfSignature). */
export function dfcBackBodiesOfRule(rule: Rule): readonly FrameTemplate[] {
  const of = (match: Match): FrameTemplate[] => [...(match.dfcBackBodies ?? []), ...(match.allOf ?? []).flatMap(of)];
  return [...new Set(of(rule.match))];
}

const RULE_BY_KEY: ReadonlyMap<string, Rule> = new Map(FRAME_SIGNATURE_RULES.map((rule) => [rule.key, rule]));

/** The frames a signature's own rule NAMES — the template its printing is
 *  drawn on where the registry sends it (and the one it names once
 *  verified), concrete templates only: a rule whose outcome is a family
 *  ("the borderless frame for the card") names none. A gap signature
 *  ("…+two-colour") names its base's frame — the gap only makes it nearest.
 *  The import's crown reads it (lib/scryfall/import-mapper.ts
 *  ownCrownFramesOf): a crowned showcase's crown is ITS frame's, on no
 *  other landing. Empty for an unknown signature. */
export function ownFramesOfSignature(signature: string): readonly FrameTemplate[] {
  const rule = RULE_BY_KEY.get(signature);
  if (!rule) return [];
  return [rule.outcome.template, rule.outcome.onceVerified].filter((spec): spec is FrameTemplate => typeof spec === "string");
}

/**
 * Whether a gap signature logged before its piece shipped ("era/2015+crown",
 * "…+two-colour" — frame_requests rows keep their signature) is drawn today
 * by `template`, the frame the logged import landed on (4.6 review
 * 2026-09-29): the same printing imports exact now, so the admin page lists
 * the row as answered, not as open and blocked by an item. Only when that
 * frame is one the signature's own rule names (or stands for one: below)
 * and draws the gap's
 * piece (gapDrawnBy — for a family that waits on another item for it, only
 * on the frame the rule names once verified: the M20 token's crown and pairs
 * on the full-art templates, never on the arch). A "two-colour" row logged before the hybrid dress
 * had its own gap may be a hybrid printing: it counts only where the frame
 * draws both dresses, or only lands (a land's split is never hybrid), or
 * where the frame's gold-split printings are its gold master
 * (GOLD_PAIR_TEMPLATES: devoid's one hybrid printing is an MDFC, logged
 * under the dfc gap, never this one). A split-only frame that hosts
 * creatures (m15artifact, m15snow) keeps such a row open: it can't tell a
 * hybrid printing from a gold one — but only for the rules whose gap is
 * older than its hybrid twin (TWO_COLOUR_OLDER_THAN_HYBRID): every other
 * rule's "+two-colour" rows were never hybrid.
 *
 * Where a row was logged (frames audit 2026-11-22) — the frame it names:
 *   • a frame of the signature's own rule that dresses a kind the rule
 *     holds to (framesOfRuleKinds: never a fall-forward — a layout or
 *     walker printing logged on the plain frame);
 *   • the BORDERED landing of an edge-to-edge frame the rule names (1.18:
 *     an import's picture is the window's, so a borderless printing logs
 *     the frame it landed on — m15 for m15borderless): drawn when every
 *     such borderless twin of that landing draws the piece
 *     ("borderless/standard+crown" logged on m15, drawn since 4.6f);
 *   • the stand-in landing of a dress PipGlyph offers only as a pick
 *     (`landOnOnceVerified.answersRows`: the borderless Spacecraft on the
 *     bordered Station frame).
 * A per-frame item (a function of the landing frame: the layout frames'
 * two-colour gap, 4.26 on split and aftermath, 4.6f on the rest) names who
 * draws the piece ON that frame, so gapDrawnBy answers it frame by frame; a
 * family-wide one (the token crown: 4.48's) waits on the frame the rule
 * names once verified. `border` is the printed border where the caller
 * knows it (the admin page reads it off the row's set,
 * lib/frames/frame-requests.ts): only a white one is drawn, and only on
 * the 1997 and 2003 frames — without it a "+border" row stays open.
 */
export function signatureDrawnOn(signature: string, template: string | null | undefined, border?: string): boolean {
  const rule = RULE_BY_KEY.get(signature);
  const plus = signature.lastIndexOf("+");
  if (!rule || !template || plus < 0) return false;
  const gap = signature.slice(plus + 1);
  if (!Object.prototype.hasOwnProperty.call(GAPS, gap)) return false;
  const key = gap as GapKey;
  const on = template as FrameTemplate;
  const standIn = rule.outcome.landOnOnceVerified;
  if (standIn?.answersRows && standIn.gap === key && standIn.template === on) return gapDrawnBy(key, on, border);
  const own = framesOfRuleKinds(rule);
  const worn = own.includes(on) ? [on] : own.filter((frame) => BORDERED_EQUIVALENT[frame] === on);
  return worn.length > 0 && worn.every((frame) => gapDrawnOnOwnFrame(rule, key, frame, border));
}

/** Every `kinds` list a match requires (its own and its `allOf` parts' —
 *  a gap rule is `allOf: [base, gap]`; never an `anyOf` branch). */
function requiredKindLists(match: Match): (readonly CardKind[])[] {
  return [...(match.kinds ? [match.kinds] : []), ...(match.allOf ?? []).flatMap(requiredKindLists)];
}

const framesOfRuleKindsMemo = new Map<string, readonly FrameTemplate[]>();
/** The frames a rule names that dress a kind its match holds to — the
 *  frames its printings WEAR. A family names more (`layout/2015`'s m15
 *  family names m15, m15land…; `borderless/planeswalker`'s names
 *  m15borderless), and a row logged on one of those is a fall-forward: the
 *  creator logs the frame the form landed on (`landedTemplate`), the plain
 *  frame where the layout or walker frame wasn't published in the colour
 *  (KHM #201's saga, MH3 #196's adventure, DMU #375's walker on m15) — and
 *  the printing still lands on its own frame, where the gap holds. Such a
 *  row is never answered (frames audit 2026-11-22, the independent check). */
function framesOfRuleKinds(rule: Rule): readonly FrameTemplate[] {
  let frames = framesOfRuleKindsMemo.get(rule.key);
  if (!frames) {
    const lists = requiredKindLists(rule.match);
    frames = templatesOfRule(rule).filter((frame) =>
      lists.every((kinds) => kinds.some((kind) => templateSupportsKind(frame, kind))),
    );
    framesOfRuleKindsMemo.set(rule.key, frames);
  }
  return frames;
}

/** The rules whose `two-colour` gap is older than its hybrid twin: TODO
 *  4.6.0 split `two-colour-hybrid` off on 2026-09-29, the request log began
 *  the day before, so a "+two-colour" row of theirs may be a hybrid
 *  printing. Every later rule's gap — the layout frames', the Vehicle's,
 *  Universes Beyond's — was born beside the hybrid one: its rows never are. */
const TWO_COLOUR_OLDER_THAN_HYBRID: ReadonlySet<string> = new Set([
  "era/2015",
  "era/1997",
  "era/2003",
  "borderless/standard",
  "extendedart",
  "token/m20",
]);

/** signatureDrawnOn on one frame the rule names. */
function gapDrawnOnOwnFrame(rule: Rule, key: GapKey, on: FrameTemplate, border: string | undefined): boolean {
  // A gap the family waits on another item for counts as drawn only on the
  // frame the rule names once verified (the M20 token's crown and pairs on
  // the full-art templates, TODO 4.48) — never on its stand-in, and only
  // where that frame is EXACT once verified (`exactOnceVerified`): a
  // showcase station printing on the bordered Spacecraft frame is still
  // nearest, its row open on 4.11.
  const later = rule.outcome.onceVerified;
  const onLater =
    later !== undefined &&
    rule.outcome.exactOnceVerified === true &&
    (typeof later === "string" ? [later] : FAMILIES[later.family].produces).includes(on);
  // A gap the rule says its frames never draw (`undrawnGaps`: the saga
  // creature back's two colours — the FRONT body draws its pairs, the back
  // wears gold) is never drawn on them.
  if (rule.undrawnGaps?.includes(key)) return false;
  if ((typeof rule.gapBlockedBy?.[key] === "string" && !onLater) || !gapDrawnBy(key, on, border)) return false;
  const base = rule.key.slice(0, rule.key.indexOf("+"));
  if (key === "two-colour" && TWO_COLOUR_OLDER_THAN_HYBRID.has(base) && !gapDrawnBy("two-colour-hybrid", on)) {
    // …nor a token's (no cost: a token never prints the hybrid dress — the
    // M20 token's pairs on the full-art templates, TODO 4.48).
    return (
      GOLD_PAIR_TEMPLATES.has(on) ||
      (templateSupportsKind(on, "land") && !templateSupportsKind(on, "creature")) ||
      (templateSupportsKind(on, "token") && !templateSupportsKind(on, "creature"))
    );
  }
  return true;
}

/** Templates no printed signature resolves to exact or nearest: the
 *  transform (TODO 5.1a) and modal (5.1b) BACK bodies — a printing resolves
 *  to its FRONT template; its back wears the body the family and the back's
 *  type derive (lib/cards/dfc.ts bodyFor, the mapper's business in 5.4),
 *  never a signature of its own. And the Spacecraft's BORDERLESS dress
 *  (TODO 4.27a step 2): its two printings (EOC #1 / #2) resolve to the
 *  borderless artifact frame and land on the bordered station frame — as
 *  every edge-to-edge frame, it is never an import's landing (Scryfall's art
 *  crop is the window, 1.18): a maker's pick only. (The double-faced saga
 *  BACK, TODO 5.5 (b) PR 2, is a back body like the others: a Saga back's
 *  printing resolves to its front.) The transform PLANESWALKER bodies (TODO
 *  5.13b): the three backs as every back body; the FRONT because the import
 *  still drops a printing's walker face (droppedFaceOf's `walker-face`) and
 *  lands a walker front where it always has, until the walker import, TODO
 *  5.13e, gives it its signature. (The modal walker bodies, TODO 5.13c, the
 *  same: the back as every back body, the front until 5.13e.) (The DUNGEON,
 *  TODO 4.86, left the list with its import, PR 3: `dungeon/2015`.) */
export const TEMPLATES_WITHOUT_PRINTED_SIGNATURE: readonly FrameTemplate[] = ["m15dfcback", "m15dfcbackleft", "m15dfclandback", "m15mdfcback", "m15mdfclandback", "m15borderlessstation", "m15borderlessdfcback", "m15borderlessmdfcback", "sagadfcback", "sagacreaturedfcback", "ixalanlandback", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback", "m15pwdfcfront", "m15pwmdfcfront", "m15pwmdfcback"];

/** Signatures whose edge-to-edge frame is ANOTHER design than the
 *  printing's own (2026-11-30): the borderless textless basics, nearest the
 *  borderless full-art basic (which prints a name bar and a type bar they
 *  don't) — their import lands on the land frame like every borderless
 *  basic, but the import message says PipGlyph doesn't have the printing's
 *  design, never that the art is "cropped to the bordered window" as if the
 *  frame were there (lib/creator/import-frame-choice.ts
 *  importSubstitutionMessage). Every other edge-to-edge family keeps the
 *  cropped-art wording (FRA #382's two-bar basics ARE `fullartland`). */
// (…and the borderless textless spells, TODO 4.37: once the borderless
// textless frame is verified the match names it, landing on the textless
// promo frame — the printing's design is still its own, never that frame's
// art "cropped".)
export const OTHER_DESIGN_SIGNATURES: ReadonlySet<string> = new Set([
  "borderless/basic/textless",
  "borderless/basic/textless/eoe",
  "borderless/textless",
  // The Zndrsplt / Okaun thick cards (TODO 4.37), as their sibling.
  "borderless/textless/unflagged",
]);

const textOf = (text: Text | undefined, ctx: Ctx): string | null =>
  text === undefined ? null : typeof text === "string" ? text : text(ctx);

const kindWord = (kind: CardKind) => {
  const label = KIND_DEFS[kind].label.toLowerCase();
  return label.endsWith("y") ? `${label.slice(0, -1)}ies` : `${label}s`;
};

/**
 * Resolve a printing's frame signature: the first matching rule's outcome,
 * then three checks the table can't express by itself:
 *   1. the kind — a frame that can't dress this kind of card (a Snow
 *      ARTIFACT on the snow frame; an Omen on the draconic frame), or a frame
 *      the kind borrows for a type the card isn't (Nyx on a creature that
 *      isn't an Enchantment Creature, owner decision A3), is at best
 *      `nearest`, and the import lands on the kind's standard (`landOn`);
 *   2. the border — a template whose border isn't true yet (4.35, and 7.7's
 *      edge contract: isBorderPending, owner decision A8) is capped at
 *      `nearest`;
 *   3. the art — an edge-to-edge frame lands on its bordered equivalent,
 *      because Scryfall's art_crop is the 626×457 window (1.18's owner
 *      decision). That holds on `full_art` borderless printings too, so the
 *      flag doesn't exempt them: measured 2026-09-28, FRA #382, CMM #702,
 *      SPG #119 and TLE #1 crop to 626×457 and MH3 #326 to 571×460 (the
 *      taller full-art crops are the black-bordered basics' and UNF's).
 */
export function resolveFrameSignature(card: ScryfallCard, facts: PrintingFacts): FrameMatch {
  const ctx = contextOf(card, facts);
  const templateOf = (candidate: Rule): FrameTemplate => {
    const spec = candidate.outcome.template;
    return typeof spec === "string" ? spec : FAMILIES[spec.family].pick(ctx);
  };
  // A gap rule is no gap where the frame it lands on draws that piece (the
  // crown, a two-colour dress — gapDrawnBy): the next rule decides. (A
  // piece the rule's landing never draws — Rule.undrawnGaps — is a gap
  // whatever the frame it names draws.)
  const drawnOn = (candidate: Rule, gap: GapKey, on: FrameTemplate) =>
    !candidate.undrawnGaps?.includes(gap) && gapDrawnBy(gap, on, ctx.border);
  const rule =
    FRAME_SIGNATURE_RULES.find(
      (candidate) =>
        matches(candidate.match, ctx) &&
        !(candidate.gaps && drawnOn(candidate, candidate.gaps[0], templateOf(candidate))),
    ) ?? FRAME_SIGNATURE_RULES[FRAME_SIGNATURE_RULES.length - 1];
  const template = templateOf(rule);

  let status = rule.outcome.status;
  let reason = status === "exact" ? null : textOf(rule.outcome.reason, ctx);
  const ownGapKey = rule.key.includes("+") ? (rule.key.slice(rule.key.indexOf("+") + 1) as GapKey) : null;
  let blockedBy = blockedByOn(gapItemFor(ownGapKey, rule.outcome.blockedBy, ctx), template);
  let landOn: FrameTemplate | undefined;

  // A gap rule whose own gap the rule names `undrawnGaps` for the frame it
  // is judged on once verified, sitting on a stand-in that DOES draw it —
  // textless/2015's two-colour gaps on the M15 standard, which draws the
  // pairs (a two-colour promo lands there with its split on): no reason on
  // the stand-in. The base rule's reason and item stand until the swap,
  // which names the gap (onceVerifiedMatch).
  const plus = rule.key.indexOf("+");
  const ruleGap = plus < 0 ? null : (rule.key.slice(plus + 1) as GapKey);
  if (
    ruleGap &&
    status !== "exact" &&
    rule.outcome.onceVerified !== undefined &&
    rule.undrawnGaps?.includes(ruleGap) &&
    gapDrawnBy(ruleGap, template, ctx.border)
  ) {
    const base = FRAME_SIGNATURE_RULES.find((candidate) => candidate.key === rule.key.slice(0, plus));
    if (base) {
      reason = textOf(base.outcome.reason, ctx);
      blockedBy = blockedByOn(base.outcome.blockedBy, template);
    }
  }

  const kind = facts.kind;
  const misfit = kind ? kindMisfit(template, kind, ctx) : null;
  if (misfit) {
    landOn = kindFallback(ctx);
    reason = reason ? `${reason}; ${misfit}` : misfit;
    if (status === "exact") status = "nearest";
  }

  if (status === "exact" && isBorderPending(template, colorKeyOf(facts))) {
    status = "nearest";
    reason = `PipGlyph's ${describeFrame(template)} frame doesn't have the printed border yet`;
    blockedBy = "4.35";
  }

  if (!landOn && artReachesCardEdge(getFrameProfile(template))) {
    landOn = BORDERED_EQUIVALENT[template] ?? kindFallback(ctx);
  }
  // A rule that names its own landing (a double-faced printing whose
  // colourless face can't wear the body yet, 5.11): the import lands there.
  const ruleLanding = rule.outcome.landOn;
  const ruleLandingTemplate = ruleLanding
    ? typeof ruleLanding === "string"
      ? ruleLanding
      : FAMILIES[ruleLanding.family].pick(ctx)
    : undefined;
  if (!landOn && ruleLandingTemplate) {
    landOn = ruleLandingTemplate;
  }

  // The frame named instead once verified: only one that dresses this card
  // as it stands, on no other frame (no kind or edge landing to redo) — or
  // an EDGE-TO-EDGE frame whose bordered landing is the frame this import
  // lands on already (the borderless textless frame in the place of the
  // textless promo frame, TODO 4.37): the import keeps landing there
  // (withVerification, lib/creator/frame-resolve.ts) and the creator offers
  // the frame.
  const laterSpec = rule.outcome.onceVerified;
  const later = laterSpec
    ? typeof laterSpec === "string"
      ? laterSpec
      : FAMILIES[laterSpec.family].pick(ctx)
    : undefined;
  const landsWhereItWould = (frame: FrameTemplate) =>
    artReachesCardEdge(getFrameProfile(frame)) &&
    (EDGE_FRAME_LANDINGS[frame] ?? [BORDERED_EQUIVALENT[frame]]).includes(landOn ?? template) &&
    (!landOn || landOn === BORDERED_EQUIVALENT[template]);
  // …or an EDGE-TO-EDGE frame in the place of a frame whose landing the RULE
  // names (`outcome.landOn`: the Zndrsplt / Okaun thick cards, TODO 4.37 —
  // the borderless textless frame named, the landing they always had, the
  // M15 standard, kept): the import keeps the rule's landing, as above.
  const keepsRuleLanding = (frame: FrameTemplate) =>
    artReachesCardEdge(getFrameProfile(frame)) && ruleLandingTemplate !== undefined && landOn === ruleLandingTemplate;
  // …or a frame whose window is NO edge-to-edge one, named in the place of
  // an edge-to-edge frame whose import lands on its bordered twin (the TDM
  // clan showcase, TODO 4.36 part B: the art out of the top edge in a
  // window wider than tall, which the classic art_crop fills — the Avatar
  // elemental showcase's case): once verified it IS the landing
  // (withVerification drops the bordered one), until then the bordered
  // landing stands.
  const ownLandingOnceVerified = (frame: FrameTemplate) =>
    !artReachesCardEdge(getFrameProfile(frame)) &&
    artReachesCardEdge(getFrameProfile(template)) &&
    landOn !== undefined &&
    landOn === BORDERED_EQUIVALENT[template];
  const onceVerified =
    later &&
    later !== template &&
    !(kind && kindMisfit(later, kind, ctx)) &&
    ((!landOn && !artReachesCardEdge(getFrameProfile(later))) ||
      landsWhereItWould(later) ||
      keepsRuleLanding(later) ||
      ownLandingOnceVerified(later))
      ? later
      : undefined;

  // The frame the import lands on instead once verified, the match keeping
  // its own frame and status (a borderless or extended-art Vehicle on the
  // bordered Vehicle frame): only for the printings the rule names, only a
  // frame that dresses this card as it stands and holds the cropped art.
  // (Its words: `standInSpeaks`, below.)
  const standIn = rule.outcome.landOnOnceVerified;
  const standInLanding =
    standIn &&
    status !== "exact" &&
    standIn.template !== (landOn ?? template) &&
    matches(standIn.match, ctx) &&
    !(kind && kindMisfit(standIn.template, kind, ctx)) &&
    !artReachesCardEdge(getFrameProfile(standIn.template))
      ? {
          template: standIn.template,
          ...(standIn.overOwnFrame ? { overOwnFrame: true as const } : {}),
        }
      : undefined;

  // Every anatomy gap that holds: the matched gap rule's own, then the
  // base's later ones (FrameMatch.gaps).
  // A gap the frame it lands on draws (the crown, a two-colour dress —
  // gapDrawnBy) is no gap there.
  // A gap rule's OWN gap — first in its lists, the `+<gap>` of its key —
  // holds whenever the rule matched; every other gap, and every gap of a
  // rule that is no gap rule (`ub/extendedart`'s gapsOnceVerified, TODO
  // 4.25), holds only where the printing matches it.
  const ownGap = (gap: GapKey, index: number) => index === 0 && rule.key.endsWith(`+${gap}`);
  const holding = (list: readonly GapKey[] | undefined, on: FrameTemplate) =>
    list
      ? list.filter((gap, index) => (ownGap(gap, index) || matches(GAPS[gap].match, ctx)) && !drawnOn(rule, gap, on))
      : [];
  const gaps = holding(rule.gaps, template);

  // What the match says after the swap, on a rule exact once verified: the
  // first gap that still holds (or the later frame's border) keeps it
  // nearest, with its own reason and item; nothing → exact.
  let onceVerifiedMatch: FrameMatch["onceVerifiedMatch"];
  if (onceVerified && rule.outcome.exactOnceVerified) {
    const laterGaps = holding(rule.gapsOnceVerified, onceVerified);
    if (laterGaps.length > 0) {
      const first = GAPS[laterGaps[0]!];
      onceVerifiedMatch = {
        status: "nearest",
        reason: textOf(first.reason, ctx),
        blockedBy: blockedByOn(gapItemFor(laterGaps[0], rule.gapBlockedBy?.[laterGaps[0]!] ?? first.blockedBy, ctx), onceVerified),
        gaps: laterGaps,
      };
    } else if (isBorderPending(onceVerified, colorKeyOf(facts))) {
      onceVerifiedMatch = {
        status: "nearest",
        reason: `PipGlyph's ${describeFrame(onceVerified)} frame doesn't have the printed border yet`,
        blockedBy: "4.35",
      };
    } else {
      onceVerifiedMatch = { status: "exact", reason: null };
    }
  }
  // …and a match that stays nearest but says something else there (the
  // borderless textless spells, TODO 4.37: their own design, 4.11).
  const nearestAfter = rule.outcome.nearestOnceVerified;
  if (onceVerified && !onceVerifiedMatch && nearestAfter) {
    const item = blockedByOn(nearestAfter.blockedBy, onceVerified);
    onceVerifiedMatch = { status: "nearest", reason: textOf(nearestAfter.reason, ctx), ...(item ? { blockedBy: item } : {}) };
  }

  // The Nyx dress's stand-in (TODO 4.51): a Nyx token names the dress of its
  // full-art template once verified; until the dress is, the plain template
  // — nearest, with whatever of the rule's gaps it doesn't draw (the
  // starfield first) — where that one is verified, as before the dress.
  // …and the textured Class / Case (TODO 4.5e PR 3): the plain Class / Case
  // stands in, the starfield its first gap. The rule may also name such a
  // stand-in itself (the Universes Beyond Vehicle's: the Vehicle frame,
  // TODO 4.25 follow-up) — only one that dresses this card as it stands.
  let onceVerifiedFallback: FrameMatch["onceVerifiedFallback"];
  const namedFallback = rule.outcome.onceVerifiedFallback;
  const texturedClass = onceVerified ? plainClassLookOf(onceVerified) : null;
  const plainFrame =
    onceVerified && rule.outcome.exactOnceVerified
      ? isM20NyxTokenTemplate(onceVerified)
        ? m20TokenTwinWithoutNyx(onceVerified)
        : texturedClass
          ? texturedClass
          : namedFallback && !(kind && kindMisfit(namedFallback, kind, ctx))
            ? namedFallback
            : undefined
      : undefined;
  if (plainFrame) {
    const plain = plainFrame;
    const plainGaps = holding(texturedClass ? ["nyx", ...(rule.gapsOnceVerified ?? [])] : rule.gapsOnceVerified, plain);
    if (plainGaps.length > 0) {
      const first = GAPS[plainGaps[0]!];
      onceVerifiedFallback = {
        template: plain,
        match: {
          status: "nearest",
          reason: textOf(first.reason, ctx),
          blockedBy: blockedByOn(gapItemFor(plainGaps[0], rule.gapBlockedBy?.[plainGaps[0]!] ?? first.blockedBy, ctx), plain),
          gaps: plainGaps,
        },
        // A fallback the RULE names stands in for a frame that is built and
        // only waits for its tick (FrameMatch.onceVerifiedFallback.waits).
        ...(plain === namedFallback ? { waits: true as const } : {}),
      };
    }
  }

  // …and a rule's own stand-in for its once-verified frame (TODO 4.15d: the
  // 2007 futureshifted frame for the 2024 redrawing), where the frame it
  // picks differs — nearest there, with the first of its gaps that holds.
  const fallbackSpec = rule.outcome.fallbackOnceVerified;
  if (!onceVerifiedFallback && onceVerified && rule.outcome.exactOnceVerified && fallbackSpec) {
    const plain = FAMILIES[fallbackSpec.family].pick(ctx);
    if (plain !== onceVerified && plain !== template && !(kind && kindMisfit(plain, kind, ctx))) {
      const plainGaps = holding(fallbackSpec.gaps, plain);
      if (plainGaps.length > 0) {
        const first = GAPS[plainGaps[0]!];
        onceVerifiedFallback = {
          template: plain,
          match: {
            status: "nearest",
            reason: textOf(first.reason, ctx),
            blockedBy: blockedByOn(rule.gapBlockedBy?.[plainGaps[0]!] ?? first.blockedBy, plain),
            gaps: plainGaps,
          },
        };
      }
    }
  }

  // The stand-in's words replace the match's where the piece it draws is
  // what the match is about: a gap rule's own gap — or, on a rule that is no
  // gap rule, the frame it names once verified (`onceVerified`, the frame
  // withVerification reads), where the match would be EXACT: that frame
  // only waits for its tick (the extended-art Vehicles' `extendedart/vehicle`
  // and `ub/extendedart/vehicle`, TODO 4.5f — their stand-in says so, as the
  // request log's "Not yet verified" does). A gap named before the piece
  // keeps its own reason (null: the nickname line), and so does a match
  // still nearest on its own frame (a hybrid Vehicle: that frame is no
  // answer to it either).
  const standInSpeaks = rule.gaps ? rule.gaps[0] === standIn?.gap : onceVerifiedMatch?.status === "exact";
  const landOnOnceVerified: FrameMatch["landOnOnceVerified"] =
    standIn && standInLanding ? { ...standInLanding, reason: standInSpeaks ? textOf(standIn.reason, ctx) : null } : undefined;

  return {
    status,
    template,
    exactLabel: textOf(rule.exactLabel, ctx) ?? rule.key,
    reason: status === "exact" ? null : reason,
    signature: rule.key,
    ...(landOn && landOn !== template ? { landOn } : {}),
    ...(rule.outcome.reject ? { reject: true as const } : {}),
    ...(rule.outcome.forGood ? { forGood: true as const } : {}),
    ...(status !== "exact" && blockedBy ? { blockedBy } : {}),
    ...(onceVerified ? { onceVerified } : {}),
    ...(onceVerifiedMatch ? { onceVerifiedMatch } : {}),
    ...(onceVerifiedFallback ? { onceVerifiedFallback } : {}),
    ...(landOnOnceVerified ? { landOnOnceVerified } : {}),
    ...(gaps.length > 0 ? { gaps } : {}),
  };
}

/**
 * Frames whose two-colour (gold-split) printings carry NO split at all: the
 * gold master IS the printed look, so the `two-colour` gap is no gap there.
 * Devoid (TODO 4.6f, wave 2c; measured 2026-10-02): every two-colour devoid
 * printing on the devoid frame — BFZ #199–207, OGW #148–150, MH3 #177 /
 * #204 / #206 / #208 and their reprints (DDP, M3C, PLST, the prerelease
 * stamps, MH3 #517 / #518): 29 of the 31 two-colour printings Scryfall lists
 * for the keyword — prints the UNIFORM gold devoid frame: the title ring
 * reads gold (R − B 65–119) at every x on the eight checked (OGW #148 /
 * #149 / #150, BFZ #200 / #203 / #206, MH3 #177 / #204; the review
 * re-measured thirteen more — BFZ #199 / #201 / #202 / #204 / #205 / #207,
 * MH3 #206 / #208 / #517 / #518, M3C #272 / #275, DDP #64 — gold at both
 * ends of the body and the bar, R − B +78 … +119), where a mono devoid
 * print's ring is its colour. m15devoid's `m` tick is referenced to three
 * of them (Void Grafter, Flayer Drone, Abstruse Appropriation). The other
 * two: the one HYBRID devoid printing (MH3 #253, an MDFC) prints the split
 * hybrid dress, so `two-colour-hybrid` stays a gap; MH3 #342 is a
 * borderless `inverted` showcase, not the devoid frame at all (the
 * borderless rules take it).
 * The 1997 frame (`retro`; TODO 4.6h, measured 2026-10-08): its two-colour
 * gold cards print ONE gold frame — no pinline exists to split, and the
 * text box and its ring read the same at both ends as our gold master's do
 * (12 of 12: MIR #280, VIS #137, TMP #273, INV #226 / #264 / #282, PLS
 * #106 / #116, APC #114 / #121 / #126, ODY #290; left against right 10.5
 * in the box where the master's own shading gives 17.5). The frame's
 * two-colour LANDS are `retroland`'s pair masters, never this set.
 * …and its 2021+ reprint look (`retroreprint`; TODO 4.10e, measured
 * 2026-12-05 on the #870 check): its two-colour gold cards print ONE gold
 * frame as well — left against right 2.5–6.1 in the box (the gold master's
 * own shading: 3.1) and 0–5.4 in the frame body on 21 of them (TSR #370 /
 * #372, H1R #25 / #27, MH2 #418 / #419, 30A #9 / #14 / #23, DMR #354 / #356,
 * MAT #83, RVR #356–358, H2R #16, MH3 #431–433, INR #426 / #427), the
 * newest family's box within 1.1–3.2 of the gold master's. The one HYBRID
 * reprint read (RVR #363 Deathrite Shaman) splits its frame body black |
 * green over a parchment box: `two-colour-hybrid` stays a gap. Its land
 * frame's two-colour lands are `retrolandreprint`'s pair masters.
 */
const GOLD_PAIR_TEMPLATES: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>(["m15devoid", "retro", "retroreprint"]);

/** True when `template` draws the anatomy a gap names — its PROFILES entry
 *  declares the crown overlay or the two-colour dress (lib/cards/anatomy.ts,
 *  TODO 4.6.0): each gap drops where the landing frame draws it, with
 *  nothing to keep in step here (m15, m15artifact and m15land draw the
 *  crown, 4.6a, and the pairs, 4.6b; the borderless, extended-art and snow
 *  frames theirs, 4.6f) — or, for the gold-split gap, where the frame's
 *  two-colour printings are its plain gold master (GOLD_PAIR_TEMPLATES). */
const UB_TEMPLATES: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>(["m15ub", "m15ubartifact", "m15ubland", "m15ubvehicle", "extendedartub", "extendedartubland", "extendedartubvehicle"]);

function gapDrawnBy(gap: GapKey, template: FrameTemplate, border?: string): boolean {
  switch (gap) {
    // The border gap is ONE gap for white, silver, gold and yellow (TODO
    // 4.30): a WHITE (4.30) or GOLD (4.69) border is drawn, and only by a
    // frame whose profile declares that colour (the 1997 and 2003 frames;
    // white on the 1993 frame too, 4.30b — Unlimited's, the later drawings
    // held by their own gap, `later-white-1993`).
    // A caller that doesn't know the printing's border (signatureDrawnOn
    // without one: a logged "+border" row may be a silver-bordered Unglued
    // card) gets false; the admin page reads it off the row's set
    // (lib/frames/frame-requests.ts printedBorderOfRowSet).
    case "border":
      return profileDrawsBorder(getFrameProfile(template), border);
    case "crown":
      return frameAnatomyOf(template).crown;
    case "two-colour":
      // …and on split and aftermath (TODO 4.26), where a two-colour printing
      // is two one-colour halves (HOU #157 Driven // Despair g|b), not the
      // two-colour dress: drawn where each part draws its own colour.
      return (
        frameAnatomyOf(template).twoColor.includes("split") ||
        GOLD_PAIR_TEMPLATES.has(template) ||
        (PER_PART_COLOUR_TEMPLATES.has(template) && frameAnatomyOf(template).partColor === true)
      );
    // The fuse bar (TODO 4.7's fuse): every frame whose profile declares
    // it (FrameProfile.fuseBar — the split frame's fuse dress).
    case "fuse":
      return getFrameProfile(template).fuseBar !== undefined;
    // The Prepare page in its spell's own colour (TODO 4.26): the frames
    // whose profile declares a part in its own colour.
    case "part-colour":
      return frameAnatomyOf(template).partColor === true;
    // The Omen page (TODO 4.27): the Omen frame draws it.
    case "omen":
      return template === "omen";
    case "two-colour-hybrid":
      return frameAnatomyOf(template).twoColor.includes("hybrid");
    // The double-faced marks (TODO 5.1a): a transform FRONT body draws them
    // (the icon well, the grey tab; the back body the card's back wears).
    case "dfc":
      return templateHasBackFace(template);
    // The Vehicle plate (TODO 4.5c): the Vehicle frame draws it.
    case "vehicle":
      return subtypeDressOf(template) === "Vehicle";
    // The Nyx starfield (TODO 4.7): the Nyx frame draws it.
    case "nyx":
      return (isEnchantmentDress(template) && !isM20NyxTokenTemplate(template)) || isTexturedClassLook(template);
    // The token's Nyx dress (TODO 4.51): the starfield pill templates.
    case "nyx-dress":
      return isM20NyxTokenTemplate(template);
    // The Universes Beyond dress (TODO 4.25): its three frames draw it, its
    // two extended-art frames and its Vehicle (a 4.25 follow-up).
    case "universes-beyond":
      return UB_TEMPLATES.has(template);
    // The arch token's tall box (TODO 4.55): its two templates draw it.
    case "tall-box":
      return isArchTallTokenTemplate(template);
    // The station frame's tiers (TODO 4.27a): every frame that lays them
    // out (FrameProfile.tiers — the bordered pair and its dresses).
    case "station":
      return getFrameProfile(template).tiers !== undefined;
    // The borderless nickname plate (TODO 6.3a / 6.3c): every frame that
    // declares a nickname slot — the borderless spell, artifact and land
    // frames since 6.3a, the borderless walkers and double-faced FRONTS
    // since 6.3c (their floating plate, a new card's switch on); never a
    // back body.
    case "nickname":
      return getFrameProfile(template).nickname !== undefined;
    // The source-material frame's flavour-name line (TODO 4.36b): the frame
    // whose nickname slot is the on-art line (no plate).
    case "source-material-name":
      return getFrameProfile(template).nickname?.onArt !== undefined;
    // …and FCA's triangle in its own notch (TODO 4.36a): a frame with a
    // TRIANGLE stamp slot beside its oval.
    case "source-material-triangle":
      return (getFrameProfile(template).overlays ?? []).some((slot) => slot.anatomy === "holoStamp" && slot.stamp.shape === "triangle" && slot.stamp.namedOnly === true);
    default:
      return false;
  }
}

/** Why `template` can't dress this printing's kind, or null when it can: a
 *  frame whose kind restriction leaves the kind out, a basic-only frame on
 *  anything but one basic land, or a frame the kind borrows from another
 *  type (the artifact frame, Nyx) on a card whose type line doesn't say it. */
function kindMisfit(template: FrameTemplate, kind: CardKind, ctx: Ctx): string | null {
  const { facts } = ctx;
  // A transform FRONT body (5.1a) dresses the printing's front kind when
  // the Transform kind draws that card type (dfcFrontDressesKind): the
  // creator's gallery never lists it under that kind.
  if ((!templateSupportsKind(template, kind) && !dfcFrontDressesKind(template, kind)) || (templateIsBasicOnly(template) && !facts.singleBasic)) {
    return `PipGlyph's ${describeFrame(template)} frame doesn't dress ${kindWord(kind)} yet`;
  }
  // A subtype dress (the Vehicle frame, TODO 4.5c) for its subtype only.
  if (!subtypeFrameFits(template, facts.subtypes)) {
    return `PipGlyph's ${describeFrame(template)} frame dresses ${subtypeDressOf(template)}s only`;
  }
  // A frame whose colourless `c` is the artifact frame (COLORLESS_ARTIFACT_
  // FRAMES — the 2024 futureshifted frame, TODO 4.15d) dresses a colourless
  // card only as an artifact, as the save's kind gate does
  // (colorlessFrameFits): never an import or a remix landing the save
  // refuses after its art (#886's check).
  if (!colorlessFrameFits(template, colorKeyOf(facts), { cardType: facts.cardTypes.has("artifact") ? "artifact" : null, supertype: null })) {
    return colorlessFrameReason(template)!;
  }
  const word = borrowedTypeWord(kind, template);
  if (word && !facts.cardTypes.has(word.toLowerCase() as CardType)) {
    const label = KIND_DEFS[kind].label.toLowerCase();
    return `PipGlyph's ${describeFrame(template)} frame dresses a ${label} only when it is an ${word.toLowerCase()}`;
  }
  return null;
}

/** The frame colour key the creator verifies this printing in — the facts'
 *  colours through pickFrameColorKey's rule (none → c, one → its letter,
 *  two or more → m). */
function colorKeyOf(facts: PrintingFacts): string {
  if (facts.colors.length === 0) return "c";
  if (facts.colors.length > 1) return "m";
  return facts.colors[0]!.toLowerCase();
}

/** Every template the registry can resolve to, for the completeness test. */
export function templatesReachedByRegistry(): ReadonlySet<FrameTemplate> {
  return new Set(FRAME_SIGNATURE_RULES.flatMap((rule) => templatesOfRule(rule)));
}

/** True when every FrameTemplate is reachable or listed as having no
 *  printed signature. */
export function registryCoversEveryTemplate(): boolean {
  const reached = templatesReachedByRegistry();
  return FRAME_TEMPLATE_VALUES.every(
    (t) => reached.has(t) || TEMPLATES_WITHOUT_PRINTED_SIGNATURE.includes(t),
  );
}

// ---------------------------------------------------------------------------
// Land frame colours the data can't predict (TODO 1.2's LAND_FRAME_OVERRIDES,
// moved here with 1.4). Scryfall has no field for a land's frame colour; the
// importer reads the mana a land PRODUCES (landFrameColors in the mapper),
// and these are the lands where that rule is wrong, each checked on its scan.
// ---------------------------------------------------------------------------

const WUBRG = ["W", "U", "B", "R", "G"] as const;

// By Oracle name (Scryfall's `name`, English on every printing):
//   • "identity" — the Vivid lands tap for their colour plus, with a charge
//     counter, any colour, and print their own colour (Vivid Crag LRW #275
//     and C17 #289 red, Vivid Meadow NCC #446 white), unlike the Thriving
//     lands and the CLB Gates, which print gold for the same mana;
//   • "colorless" — produced_mana lists colours these print grey for: a
//     one-shot or conditional any-colour ability beside a {C} tap (Crumbling
//     Vestige OGW #170, Gemstone Caverns TSP #274, Mirrex ONE #254,
//     Springjack Pasture C13 #326), and Urborg UMA #254, whose Swamp-granting
//     text Scryfall counts as {B} (Yavimaya MH2 #261, its Forest twin, does
//     print green); Riftstone Portal (JUD #143, its one printing) taps for
//     {C} alone — the {G} and {W} Scryfall lists are what it grants other
//     lands from the graveyard — and prints the plain land's orange box
//     (looked at 2026-10-08, TODO 4.6h);
//   • "gold" — fetch lands for "a basic land card" that print the gold land
//     frame although Scryfall lists no mana and no identity (Fabled Passage
//     ELD #244, Prismatic Vista MH1 #244; checked 2026-09-28). Evolving Wilds
//     (MSC #240) prints the grey colourless frame and needs no entry. So
//     does Multiversal Passage — "choose a basic land type", no mana listed
//     — on every printing (SPM #180, OM1 #181, the borderless SPM #206;
//     checked 2026-09-29, 4.34's survey: it was the one borderless land the
//     registry called exact in the wrong colour).
const LAND_FRAME_OVERRIDES: ReadonlyMap<string, "identity" | "colorless" | "gold"> = new Map([
  ["Vivid Crag", "identity"],
  ["Vivid Creek", "identity"],
  ["Vivid Grove", "identity"],
  ["Vivid Marsh", "identity"],
  ["Vivid Meadow", "identity"],
  ["Crumbling Vestige", "colorless"],
  ["Gemstone Caverns", "colorless"],
  ["Mirrex", "colorless"],
  ["Springjack Pasture", "colorless"],
  ["Riftstone Portal", "colorless"],
  ["Urborg, Tomb of Yawgmoth", "colorless"],
  ["Fabled Passage", "gold"],
  ["Prismatic Vista", "gold"],
  ["Multiversal Passage", "gold"],
]);

const BASIC_TYPE_LETTER: Record<string, string> = {
  Plains: "W",
  Island: "U",
  Swamp: "B",
  Mountain: "R",
  Forest: "G",
};

// "Search your library for a Plains or Island card" (the Onslaught /
// Zendikar / Khans fetch lands and their reprints).
const FETCH_TWO_TYPES =
  /search your library for an? (?:basic )?(Plains|Island|Swamp|Mountain|Forest) or (Plains|Island|Swamp|Mountain|Forest) card/i;

/** The Zendikar Expeditions' sets (TODO 4.11 wave 1): ZNE 2020 on
 *  `expeditionland`, EXP 2015 on `expeditionlandbfz` — Scryfall's
 *  `masterpiece` set type in both (the registry's two `expedition` rules). */
export const EXPEDITION_SETS: Readonly<Record<string, FrameTemplate>> = Object.freeze({ zne: "expeditionland", exp: "expeditionlandbfz" });

/**
 * True when a printing's TWO frame colours land on the plain land master
 * (`c`) instead of the gold one (owner 2026-10-22, TODO 4.11): a two-colour
 * Zendikar Expedition — the duals and the fetch lands, whose pinline prints
 * their two colours — while its frame draws no two-colour pinline pair
 * (`frameAnatomyOf(template).twoColor`). Both Expedition frames' plain land
 * master is their nearest look (the gold frame is the any-colour lands');
 * the `two-colour` gap still names it nearest and logs its request row.
 * The import (lib/scryfall/import-mapper.ts) reads it as FRAME data —
 * `printed_plain_land_master`, stored as FrameStyle.plainLandMaster — while
 * the card's `color_identity` stays its own (owner 2026-10-22: a frame
 * stand-in never rewrites a card's colour); the frame is drawn, gated and
 * verified in `c` (lib/cards/part-color.ts frameGateColors).
 */
export function twoColourLandOnPlainFrame(card: ScryfallCard, colors: readonly string[]): boolean {
  if (colors.length !== 2) return false;
  if ((card.set_type ?? "").trim().toLowerCase() !== "masterpiece") return false;
  const template = EXPEDITION_SETS[(card.set ?? "").trim().toLowerCase()];
  return template !== undefined && !frameAnatomyOf(template).twoColor.includes("split");
}

/**
 * The land frame colours the produced-mana rule can't read, as WUBRG
 * letters, or "identity" (dress by colour identity), or null (no override).
 *   • LAND_FRAME_OVERRIDES by Oracle name;
 *   • a fetch land — no produced mana and no identity, Oracle text searching
 *     for two basic land types — prints those two colours (Flooded Strand
 *     KTK #233 prints white and blue; Arid Mesa ZEN #211 red and white).
 * The 1993/1997 frames never reach this: they dress every land by identity.
 */
export function landFrameColorRule(card: ScryfallCard): readonly string[] | "identity" | null {
  const override = LAND_FRAME_OVERRIDES.get(card.name);
  if (override === "identity") return "identity";
  if (override === "colorless") return [];
  if (override === "gold") return WUBRG;
  const producesNothing = !card.produced_mana || card.produced_mana.length === 0;
  const noIdentity = !card.color_identity || card.color_identity.length === 0;
  if (producesNothing && noIdentity) {
    const fetch = FETCH_TWO_TYPES.exec(card.oracle_text ?? "");
    if (fetch) {
      const letters = [BASIC_TYPE_LETTER[fetch[1]!], BASIC_TYPE_LETTER[fetch[2]!]];
      return WUBRG.filter((letter) => letters.includes(letter));
    }
  }
  return null;
}
