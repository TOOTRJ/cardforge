// Domain types for the cards system. The shape comes from the generated
// Database type in `types/supabase.ts` (regenerated whenever migrations
// change). This file narrows free-form columns (rarity, card_type, etc.)
// to safe enum unions that match the DB check constraints.

import type {
  Card as CardRow,
  CardInsert as CardRowInsert,
  CardUpdate as CardRowUpdate,
  CardComment as CardCommentRow,
  CardCommentInsert as CardCommentRowInsert,
  CardTemplate as CardTemplateRow,
  GameSystem as GameSystemRow,
  Profile as ProfileRow,
  Json,
} from "@/types/supabase";

// ---------------------------------------------------------------------------
// Enum unions — kept in sync with the cards table check constraints.
// ---------------------------------------------------------------------------

export const VISIBILITY_VALUES = ["private", "unlisted", "public"] as const;
export type Visibility = (typeof VISIBILITY_VALUES)[number];
/** The ONE copy source for a visibility's human label. */
export const VISIBILITY_LABELS: Record<Visibility, string> = {
  private: "Private",
  unlisted: "Unlisted",
  public: "Public",
};

export const RARITY_VALUES = [
  "common",
  "uncommon",
  "rare",
  "mythic",
] as const;
export type Rarity = (typeof RARITY_VALUES)[number];

export const RARITY_LABELS: Record<Rarity, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  mythic: "Mythic",
};

export const CARD_TYPE_VALUES = [
  "creature",
  "instant",
  "sorcery",
  "artifact",
  "enchantment",
  "land",
  "planeswalker",
  "battle",
  "token",
  // CR 114 (TODO 6.23, migration 0130): an emblem has no colour, cost, P/T
  // or rarity. Reached from the token kind's picker (the emblem kind); it
  // prints "Emblem" on the emblem frame (4.52).
  "emblem",
  // TODO 4.86 (migration 0220): a dungeon is a nontraditional card (CR
  // 309) — no colour, cost, P/T or rarity, no type line printed — whose
  // rooms are its rules text (lib/cards/dungeon.ts). Its own kind chip, the
  // dungeon frame alone.
  "dungeon",
  // Legacy value kept for backward compatibility with existing saved cards.
  // New cards should use 'instant' or 'sorcery' directly.
  "spell",
] as const;
export type CardType = (typeof CARD_TYPE_VALUES)[number];

// Display-friendly labels for each card type, used in select menus and previews.
export const CARD_TYPE_LABELS: Record<CardType, string> = {
  creature: "Creature",
  instant: "Instant",
  sorcery: "Sorcery",
  artifact: "Artifact",
  enchantment: "Enchantment",
  land: "Land",
  planeswalker: "Planeswalker",
  battle: "Battle",
  token: "Token",
  emblem: "Emblem",
  dungeon: "Dungeon",
  spell: "Spell (legacy)",
};

export const COLOR_IDENTITY_VALUES = [
  "white",
  "blue",
  "black",
  "red",
  "green",
  "colorless",
  "multicolor",
] as const;
export type ColorIdentity = (typeof COLOR_IDENTITY_VALUES)[number];

export const COLOR_IDENTITY_LABELS: Record<ColorIdentity, string> = {
  white: "White",
  blue: "Blue",
  black: "Black",
  red: "Red",
  green: "Green",
  colorless: "Colorless",
  multicolor: "Multicolor",
};

/** WUBRG letter (plus C) → color identity, for deck data that stores letters
 *  (deck_cards.colors, mana costs, the deck analytics buckets). */
export const COLOR_LETTER_IDENTITY = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colorless",
} as const satisfies Record<string, ColorIdentity>;
export type ColorLetter = keyof typeof COLOR_LETTER_IDENTITY;

// ---------------------------------------------------------------------------
// Narrowed row types — the DB stores enums as text, so we re-export rows with
// the enum unions baked in. Use these everywhere downstream (queries,
// preview components, server actions) so the rest of the app never has to
// guard against arbitrary strings.
// ---------------------------------------------------------------------------

export type Card = Omit<
  CardRow,
  | "visibility"
  | "rarity"
  | "card_type"
  | "color_identity"
  | "face_content"
  | "watermark"
  | "frame_preview"
  | "printed_types"
  | "nickname"
  | "title_markup"
  | "printed_subtypes"
> & {
  visibility: Visibility;
  rarity: Rarity | null;
  card_type: CardType | null;
  color_identity: ColorIdentity[];
  // Narrowed from the generated Json columns (migration 0050, present in
  // types/supabase.ts): the DB stores opaque jsonb, downstream code gets the
  // typed FaceContent / CardWatermark shapes. NULL on every legacy row.
  face_content?: FaceContent | null;
  watermark?: CardWatermark | null;
  /** An admin's frame preview (TODO 2.3, migration 0121) — always private.
   *  Optional: a row read before the migration lands has no such key, so
   *  test it with `=== true`. */
  frame_preview?: boolean;
  /** The Types field as its maker typed it (TODO 3b.16, migration 0137):
   *  the words printed left of the dash, in their order ("" = emptied).
   *  NULL / absent = the line is built from `supertype` + `card_type`
   *  (lib/cards/card-display.ts typeLineWords). Optional: a row read by a
   *  select that does not name the column has no such key. */
  printed_types?: string | null;
  /** The card's nickname / flavour name (TODO 6.3, migration 0141): printed
   *  in the title bar, `title` on a plate under it, on a frame that declares
   *  the plate (lib/cards/nickname.ts). NULL / absent = none. Optional: a
   *  row read by a select that does not name the column has no such key. */
  nickname?: string | null;
  /** The name as styled — `title` with its `*…*` spans (italic text,
   *  migration 0219, lib/cards/text-markup.ts): NULL unless it holds a span
   *  and strips to `title`; drawn only while it does (twinMarkup). Display
   *  only — every behaviour reads `title`. Optional: a row read by a select
   *  that does not name the column has no such key. */
  title_markup?: string | null;
  /** The subtypes as styled (their display twin, migration 0219): NULL
   *  unless it holds a span and strips to `subtypes` joined with spaces.
   *  Display only — every behaviour reads `subtypes`. Optional, as
   *  `title_markup`. */
  printed_subtypes?: string | null;
};

export type CardInsert = Omit<
  CardRowInsert,
  | "visibility"
  | "rarity"
  | "card_type"
  | "color_identity"
  | "face_content"
  | "watermark"
> & {
  visibility?: Visibility;
  rarity?: Rarity | null;
  card_type?: CardType | null;
  color_identity?: ColorIdentity[];
  face_content?: FaceContent | null;
  watermark?: CardWatermark | null;
};

export type CardUpdate = Omit<
  CardRowUpdate,
  | "visibility"
  | "rarity"
  | "card_type"
  | "color_identity"
  | "face_content"
  | "watermark"
> & {
  visibility?: Visibility;
  rarity?: Rarity | null;
  card_type?: CardType | null;
  color_identity?: ColorIdentity[];
  face_content?: FaceContent | null;
  watermark?: CardWatermark | null;
};

export type GameSystem = GameSystemRow;
export type CardTemplate = CardTemplateRow;
export type Profile = ProfileRow;

// ---------------------------------------------------------------------------
// JSON shapes — explicit so server actions and the renderer agree on layout.
// ---------------------------------------------------------------------------

export type ArtPosition = {
  /** 0–1, where 0.5 centers the focal point. */
  focalX?: number;
  focalY?: number;
  /** 1.0 = no zoom, >1 zooms in, <1 zooms out. */
  scale?: number;
  // `rotation` is NOT a field: neither renderer draws it and the uploader never
  // writes it. lib/validation/card.ts still accepts the key so the two legacy
  // rows that carry `rotation: 0` keep saving.
};

// Back-face content for double-faced cards (DFCs). Persisted as jsonb on
// the same `cards` row (no join table). Shared fields like rarity, finish,
// set symbol, the collector fields and the anatomy switches live on the
// front-card row and apply to both faces — the back face carries its
// per-face content and, since Phase 5 (TODO 5.0a, design 2026-10-02,
// owner decision Q1: ONE card holds both faces), its own BODY and colour.
export type CardBackFace = {
  title: string;
  /** The face's OWN nickname / flavour name (TODO 6.3b): printed in its
   *  title pill and its `title` on the plate hung from it, where the BACK's
   *  body declares the plate (the borderless transform and modal backs,
   *  lib/cards/nickname.ts) — with the card's one switch,
   *  `frame_style.nicknamePlate`. Never the front's `cards.nickname`, never
   *  blank (absent = none; the schema drops an empty one). A legacy back
   *  (no body) and a second part print none. */
  nickname?: string;
  cost?: string;
  card_type?: CardType;
  supertype?: string;
  /** The face's Types field as typed (TODO 3b.16) — absent = the built
   *  line; "" = emptied. Display only, as the front's `printed_types`. May
   *  hold `*…*` spans (lib/cards/text-markup.ts): every reader that is not
   *  a renderer strips them. */
  printed_types?: string;
  subtypes?: string[];
  /** The face's name as styled (`*…*` spans, lib/cards/text-markup.ts) —
   *  the display twin of `title`, as the front's `cards.title_markup`
   *  (migration 0219): present only when it holds a span and strips to
   *  `title`; drawn only while it still does (twinMarkup). */
  title_markup?: string;
  /** The face's subtypes as styled — the display twin of `subtypes`
   *  (joined with spaces), as the front's `cards.printed_subtypes`. */
  printed_subtypes?: string;
  rules_text?: string;
  flavor_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  defense?: string;
  artist_credit?: string;
  art_url?: string;
  art_position?: ArtPosition;
  /** The back's own BODY (Phase 5): a back-face template only — one whose
   *  profile declares `dfc.role === "back"` (lib/cards/dfc.ts; none exists
   *  until 5.1a). Absent on a LEGACY back (the 8 imported DFCs): the back
   *  draws on the FRONT's template and colour, as it always has
   *  (lib/cards/faces.ts). Written by the editor (5.2), the Q3 move and the
   *  import (5.4); re-derived at every save from the layout, the back's
   *  type and the card's icon family (`bodyFor`). */
  frame_style?: { template: FrameTemplate };
  /** The back's own frame colour, FrameStyle vocabulary. Absent = the
   *  front's (a legacy back). */
  color_identity?: ColorIdentity[];
};

/** The transform icon FAMILIES (TODO 5.0a, design 2026-10-02 §2.1 / §3.1):
 *  the printed pair of glyphs a transform card wears — `arrows` (today's
 *  ▲ / ▼, every transform printed since 2022-11; the default, owner
 *  decision Q5), `sunmoon` (SOI–VOW's sun / moon), `moon` (EMN's full moon /
 *  Emrakul), `compass` (XLN / RIX / LCI's compass / land) and `fan` (NEO's
 *  closed / open fan) and `spark` (TODO 5.13a: Magic Origins' walkers — the
 *  spark on the front, the planeswalker glyph in the back's left well; owner
 *  Q3: a walker back's alone, so no back face of another type wears it, and
 *  nothing offers it until a walker back body is published). The family is
 *  ONE card-level key (FrameStyle.dfcIcon) from which the back body is
 *  derived (`bodyFor`); the MDFC housing has no family. */
export const DFC_ICON_FAMILY_VALUES = ["arrows", "sunmoon", "moon", "compass", "fan", "spark"] as const;
export type DfcIconFamily = (typeof DFC_ICON_FAMILY_VALUES)[number];
/** Every family some transform back body exists for — the spark since the
 *  walker backs (TODO 5.13b: m15pwdfcbackspark; owner Q3: the spark's back
 *  is a planeswalker's alone): what a face DRAWS (lib/cards/faces.ts
 *  dfcIconOf). What a SAVE takes is lib/cards/walker-faces.ts
 *  SAVED_DFC_ICON_FAMILY_VALUES — the spark only once walker faces are
 *  savable (TODO 5.13d). tests/unit/cards/dfc-walker-plumbing.test.ts holds
 *  the list to lib/cards/dfc.ts bodyFor. */
export const SAVABLE_DFC_ICON_FAMILY_VALUES = ["arrows", "sunmoon", "moon", "compass", "fan", "spark"] as const satisfies readonly DfcIconFamily[];

// ---------------------------------------------------------------------------
// Structured FRONT-face content (cards.face_content, migration 0050).
// Loyalty ability rows and saga chapters as data instead of rules_text
// conventions. NULL/absent = legacy card → renderers fall back to parsing
// rules_text (lib/cards/face-content.ts owns the round-trip contract).
// ---------------------------------------------------------------------------

export type LoyaltyRowContent = {
  /** "+1" | "-3" | "0" | "X" — ASCII sign, uppercase X; null = static row. */
  cost: string | null;
  text: string;
};

export type SagaChapterContent = {
  /** Chapter numbers this row covers (real cards share text: "I, II —"). */
  numerals: number[];
  text: string;
};

/** One tier of a station card (TODO 4.27a; lib/cards/station.ts): the charge
 *  threshold its badge prints ("12+") and its text. `pt: true` on at most
 *  ONE tier — where the card's power / toughness print, on the plate. */
export type StationTierContent = {
  threshold: number;
  text: string;
  pt?: true;
};

export type FaceContent = {
  v: 1;
  loyalty?: { abilities: LoyaltyRowContent[] };
  saga?: { intro?: string | null; chapters: SagaChapterContent[] };
  /** A Spacecraft's / Planet's top band and its 0–3 tiers. */
  station?: { intro?: string | null; tiers: StationTierContent[] };
};

// Per-card design watermark (cards.watermark, migration 0050) — the faint
// mark behind the rules text. NULL = none (default). "large" is the
// basic-land treatment (big centered symbol filling the text box).
export type CardWatermark =
  | {
      kind: "mana";
      key: "w" | "u" | "b" | "r" | "g" | "c";
      opacity?: number;
      size?: "normal" | "large";
    }
  | { kind: "preset"; key: string; opacity?: number; size?: "normal" | "large" }
  | { kind: "custom"; url: string; opacity?: number; size?: "normal" | "large" };

// Card finish — a treatment layered on top of the base frame (every finish is
// free: PREMIUM_FINISHES below is empty). Default is "regular"; "foil" adds a
// holographic sheen, strongest on light areas (lib/cards/foil-finish.tsx),
// and "etched" a frame-masked cross-hatch + sheen
// (lib/cards/etched-finish.tsx), both drawn identically by the live preview
// and the bake. "showcase" italicises the title in the live preview only —
// the bake has no italic Beleren face and draws it upright, and neither
// renderer draws an ornament — so its chip stays "Soon" (TODO 6.5).
// Borderless is a frame treatment (its own templates), never a finish —
// Scryfall's finishes are nonfoil/foil/etched, and borderless printings come
// in all three.
export const CARD_FINISH_VALUES = [
  "regular",
  "foil",
  "etched",
  "showcase",
] as const;
export type CardFinish = (typeof CARD_FINISH_VALUES)[number];

// Retired finish values → the finish that draws the same pixels. The old
// "borderless" finish drew nothing after the MSE-schema rebuild (2026-06-01)
// and migration 0119 reset every stored row to "regular"; an old payload
// (a stale tab, a remix of an unmigrated row) still reads as "regular"
// instead of failing validation (lib/validation/card.ts,
// normalizeCardFinish in lib/cards/card-display.ts).
export const RETIRED_CARD_FINISHES: ReadonlyMap<string, CardFinish> = new Map([
  ["borderless", "regular"],
]);

// Frame templates correspond to one master per colour key (w/u/b/r/g/c/m;
// 1500×2100, the landscape battle 2100×1500), with the art window cut out to
// alpha=0 so the user's art renders behind the frame, plus a layout profile
// in lib/cards/template-layout.ts. The masters come from two sources
// (docs/FRAMES.md "Provenance and legal"): MSE's Full-Magic-Pack, in git
// under public/frames/{template}/, and Card Conjurer (the M15 family, the
// borderless frame, the full-art basics, the text-box tokens), in the frames
// storage bucket only — lib/frames/frame-manifest.json lists those.
//
// "m15"       — Magic 2015-era modern frame (the default).
// "m15land"   — M15 land frame (stone border, color-tinted text box, no cost).
// "m15token"  — M15 token frame (art-forward; dark title bar, no cost).
// "m15artifact" — M15 artifact frame (silver plates + textbox with the COLOR's
//               outer border, blended through MSE's artifact_blend mask —
//               scripts/build-artifact-blend.mjs; m15 geometry).
// "m15snow"   — M15 snow frame (frosty silver skin; m15 geometry).
// "m15devoid" — M15 devoid/Eldrazi frame (washed-out colorless; m15 geometry).
// "m15pw"     — M15 planeswalker frame (two art cut-outs + loyalty badge).
// "agclassic" — 1993 Alpha/Beta frame.
// "alphaland" — 1993 Alpha land frame (agclassic geometry, no cost).
// "battle"    — M15 Battle/Siege frame — the only LANDSCAPE (7:5) frame.
// "saga"      — M15 Saga frame (chapter rail on the left, art column on the right).
// "adventure" — M15 Adventure (Eldraine) frame — a creature whose lower text area
//               is split into an open "storybook": the adventure spell (its
//               name/type/cost/rules come from the card's back-face content) on
//               the LEFT page, the creature's own rules on the RIGHT page.
//
// Adding a frame (the full checklist: docs/FRAMES.md "Adding a frame"): add
// a value here, a label in FRAME_TEMPLATE_LABELS, a set in FRAME_TEMPLATE_SET
// (both exhaustive — the compiler will tell you), a picker mapping
// (ERA_TYPE_FRAME / TEMPLATE_SKIN_VARIANTS / an M15 treatment set / a
// showcase set / a kind's layoutTemplates in lib/creator/card-kinds.ts —
// docs/FRAMES.md "Which group a frame sits in"), and one profile entry in
// lib/cards/template-layout.ts. No renderer changes needed (landscape frames
// just set orientation: "landscape" in their profile). It stays hidden until
// each color is verified in /admin/frame-compare.
export const FRAME_TEMPLATE_VALUES = [
  "m15",
  "m15land",
  "m15token",
  "m15artifact",
  // The Vehicle frame (TODO 4.5c, Card Conjurer 'Vehicle Frame' + its brown
  // P/T plate, white digits): the artifact kind's variation for a card whose
  // subtype says Vehicle. A stored template of its own — never a render-time
  // pick from the subtype, which would re-dress every stored Vehicle.
  "m15vehicle",
  // The Nyx dress (TODO 4.7, Card Conjurer 'Nyx' of the accurate M15 pack):
  // the M15 frame with the starfield in its frame field — the printed
  // enchantment frame (enchantment creatures and artifacts since Theros,
  // every enchantment since Foundations 2024). A stored template of its own,
  // for a card whose type words say Enchantment; never a render-time pick
  // from the words, which would re-dress every stored enchantment. NOT the
  // `nyx` template below (the Theros Beyond Death constellation showcase).
  "m15nyx",
  // The station frame (TODO 4.27a, Edge of Eternities 2025): a Spacecraft's
  // (an artifact whose subtype says Spacecraft) and a Planet's (a land whose
  // subtype says Planet) — PipGlyph's own masters, cut from the published
  // m15artifact / m15land ones; the picture runs under the whole frame and
  // the see-through text box is banded into charge tiers
  // (lib/cards/station.ts). Stored templates of their own, as the Vehicle's.
  "m15station",
  "m15stationland",
  // The Universes Beyond frames (TODO 4.25, Card Conjurer 'Universes
  // Beyond' accurate pack): the smooth, streaked dress Universes Beyond
  // printed from 40K (2022-10) to Final Fantasy (2025-06) on M15's geometry —
  // three looks of their own (owner 2026-10-13), a skin each of the M15
  // standard, the artifact frame and the land frame. A card wears one only
  // by its maker's pick or an import; no new card starts on them.
  "m15ub",
  "m15ubartifact",
  "m15ubland",
  // The Universes Beyond Vehicle (TODO 4.25 follow-up, owner approval
  // 2026-12-07): the pack's bronze 'Vehicle Frame' and brown plate in the
  // streaked dress — the Vehicle frame's Universes Beyond look, for a card
  // whose subtype says Vehicle. A pick or an import only, never a new
  // card's frame (lib/creator/card-kinds.ts SUBTYPE_DRESSES `follow: false`).
  "m15ubvehicle",
  "m15snow",
  "m15snowland",
  "m15devoid",
  "m15pw",
  // The bordered planeswalker's TALL box (TODO 4.7's tall walker, Card
  // Conjurer 'Tall'): m15pw with the type bar and the ability window's top
  // 138 px higher, for four printed ability rows or more. Its twin: the
  // rows pick it (lib/cards/walker-row-twins.ts WALKER_ROW_TWINS), never a
  // pick of its own. An addition: no stored card sits on it.
  "m15pwtall",
  "m15tokenartifact",
  // The 2014–19 arch token with a text box (TODO 4.49 (b), Card Conjurer
  // 'Regular (Bordered M15)', re-cut onto the prints), and its artifact
  // dress: the token kind's text-box variations of m15token /
  // m15tokenartifact.
  "m15tokentext",
  "m15tokenartifacttext",
  // Its TALL text box (TODO 4.55): the same arch with the window shorter,
  // the type pill 238 px higher and the box twice the regular one's — Amonkhet
  // / Hour of Devastation's embalmed and eternalized cards, the SOI Clues,
  // TDOM #7, TC18 #4 / #10 / #19, TRIX #1, TUST #18. PipGlyph's own cut of
  // the text-box masters (Card Conjurer has none); the height follows the
  // text, as the full-art token's does.
  "m15tokentall",
  "m15tokenartifacttall",
  // The emblem (TODO 4.52, Card Conjurer 'Planeswalker Emblems'): the M20
  // design — the source's name in the dark title bar, the art in a
  // planeswalker-spark cut-out on a silver frame, a type bar reading
  // "Emblem". The emblem kind's one frame (6.23).
  "emblem",
  // The full-art token design, M20 (2019) → today (TODO 4.48 / 4.50, Card
  // Conjurer's 'Textless', 'Short' and 'Tall' token packs): the art to the
  // black ring, a name pill, a type pill and a translucent box. Three
  // printed heights — no box, the regular box, the tall box — and an
  // artifact template for each (owner 2026-09-29), the token kind's only.
  "m20token",
  "m20tokentext",
  "m20tokentall",
  "m20tokenartifact",
  "m20tokenartifacttext",
  "m20tokenartifacttall",
  // The full-art token's Nyx dress (TODO 4.51): the starfield in the name
  // pill an Enchantment token prints (TDSK #4, TEOC #13), at each height,
  // plain and artifact — the token kind's only.
  "m20tokennyx",
  "m20tokennyxtext",
  "m20tokennyxtall",
  "m20tokenartifactnyx",
  "m20tokenartifactnyxtext",
  "m20tokenartifactnyxtall",
  // The 2019+ borderless frame (frames plan 4.32, Card Conjurer 'Borderless
  // (Alt)'): art to the card edge, dark translucent bars and box, white ink.
  // Skins of the M15 standard and the M15 artifact frame, in the Borderless
  // set. The artifact skin paints Card Conjurer's A frame for colourless
  // artifacts; its coloured keys are the colour frames (a borderless frame
  // has no body for 4.16's artifact interior).
  "m15borderless",
  "m15borderlessartifact",
  // …and its LIGHT box (TODO 4.37, Card Conjurer 'Borderless' — the
  // GenericShowcase pack): the same bars, box and pinline on the same
  // geometry, the title bar, type bar and text box a light translucent fill
  // with dark ink, the pinline in the card's colour — the borderless light
  // look print sets on its light double-faced fronts (SLD #722, #1155–1157)
  // and pathways. A skin of the M15 standard in the Borderless set, a
  // Variations pick only: no new card starts on it.
  "m15borderlesslight",
  // …and its nonbasic land (frames plan 4.34): a skin of the M15 land frame
  // whose title bar, type bar AND text box wear the colour's tint, as the
  // borderless land prints do (MID #281, OTJ #304, CMM #659).
  "m15borderlessland",
  // The Spacecraft's borderless dress (TODO 4.27a step 2; EOC #1 / #2): the
  // borderless artifact frame's bars floating on the art over the station
  // frame's box. A Variations pick for a Spacecraft, never a new card's
  // default: a new Spacecraft follows its subtype onto the bordered station
  // frame only.
  "m15borderlessstation",
  // The borderless planeswalkers (frames plan 4.33, Card Conjurer
  // 'Borderless' and 'Tall Borderless' planeswalker packs): art to the card
  // edge under the planeswalker's light title and type bars, light ability
  // rows with dark ink. Skins of m15pw in the Borderless set; the tall one
  // (4 ability rows, the type bar 138 px higher) is picked by the card's
  // row count (lib/creator/card-kinds.ts walkerRowsFrameFor).
  "m15borderlesspw",
  "m15borderlesspwtall",
  // The transform bodies (TODO 5.1a, Card Conjurer 'Transform (Front)',
  // 'Transform (Back)' and 'Transform (Back) (New)'): a double-faced card's
  // two printed faces, one body each (FrameProfile.dfc, lib/cards/dfc.ts).
  // A FRONT body is a card's template (the Transform kind's); a BACK body
  // is the back face's (`back_face.frame_style.template`) and never a
  // card's own. `m15dfcback` is the ▼-right back every transform has
  // printed since 2022-11 (the default, owner decision Q5), `m15dfcbackleft`
  // the 2016–22 look (the sun / moon, moon / Emrakul, compass / land and
  // fan families, the icon at the left); the land pair is one master under
  // every key. Additions: no stored card changes.
  "m15dfcfront",
  "m15dfcback",
  "m15dfcbackleft",
  "m15dfclandfront",
  "m15dfclandback",
  // The transform PLANESWALKER bodies (TODO 5.13b; research 2026-12-05,
  // design-backup/dfc-walkers): a walker face of a transform card — the
  // published m15pw frame with Card Conjurer's walker 'Transform (Front)'
  // well (and, on the front, its rim notch), the back's bars by its icon
  // family (owner Q2): `m15pwdfcbackspark` the spark family's LIGHT bars
  // (ORI, M19's Bolas), `m15pwdfcbackleft` the 2016–22 dark bars with the
  // icon at the left (SOI / MID Arlinn, V17 Garruk), `m15pwdfcback` the dark
  // bars with the ▼ at the right (MH3, INR, MOM, ECL). PipGlyph's own
  // masters (scripts/build-dfc-walker-frames.mjs), w u b r g m only.
  // Additions: no stored card changes; nothing is offered until ticked.
  "m15pwdfcfront",
  "m15pwdfcbackspark",
  "m15pwdfcbackleft",
  "m15pwdfcback",
  // The Ixalan parchment land back (TODO 5.8, Card Conjurer 'Ixalan Maps'):
  // the transform LAND back Ixalan and Rivals of Ixalan print behind every
  // compass-family card (XLN / RIX 2017–18) — a parchment map with the land
  // icon at the left, the name in small caps over the art and the type line
  // on a scroll. A back body, never a card's own template. An addition: no
  // stored card changes.
  "ixalanlandback",
  // The modal bodies (TODO 5.1b, Card Conjurer 'Modal Regular'): a modal
  // double-faced card's two faces, the housing and the flipside strip in
  // the masters, the strip's two texts drawn from the other face
  // (lib/cards/faces.ts). A FRONT body is the Modal kind's template, a BACK
  // body the back face's; the land pair is a PipGlyph recipe over the 2015
  // land tints. Additions: no stored card changes.
  "m15mdfcfront",
  "m15mdfcback",
  "m15mdfclandfront",
  "m15mdfclandback",
  // The modal walker bodies (TODO 5.13c): a modal double-faced card's
  // PLANESWALKER faces (STX #156 Rowan // Will, STX #153 Mila // Lukka, KHM
  // #114 Valki // Tibalt) — the 2015 walker frame with the modal housing and
  // flipside strip (PipGlyph's own derivation over the published m15pw and
  // m15mdfc masters, scripts/lib/mdfc-walker.mjs). Declared walker bodies
  // with no row in lib/cards/dfc.ts's tables until the editor's walker faces
  // (5.13d): nothing offered. Additions: no stored card changes.
  "m15pwmdfcfront",
  "m15pwmdfcback",
  // The borderless double-faced bodies (TODO 5.7): the DARK (`inverted`)
  // borderless look of 98 of the 134 plain borderless transform / modal
  // printings — m15borderless's floating bars and dark box with the
  // double-faced pieces (the icon well, the ▼ well, the reverse-P/T tab,
  // the modal housing and strip) grafted from Card Conjurer's light packs
  // (scripts/lib/dfc-borderless.mjs). The FRONT bodies are skins of the
  // bordered fronts (Variations); the back follows the front's look
  // (bodyFor's `look`). No land pair, no 2016–22 left-well back yet.
  // Additions: no stored card changes.
  "m15borderlessdfcfront",
  "m15borderlessdfcback",
  "m15borderlessmdfcfront",
  "m15borderlessmdfcback",
  "agclassic",
  "alphaland",
  "battle",
  "saga",
  // The TEXTURED (Nyx) saga (TODO 4.5d, Card Conjurer 'Nyx Frames' saga pack,
  // packSagaNyx.js): the saga's print from Tarkir: Dragonstorm (2025-04) on —
  // the saga's geometry with the frame field a starfield. The saga frame's
  // Variations skin (TEMPLATE_SKIN_VARIANTS.saga); a NEW saga starts on it
  // where it is verified in its colour (lib/creator/saga-frame-auto.ts). An
  // addition: no stored card changes.
  "saganyx",
  // The double-faced saga's FRONT (TODO 5.5 (b), Card Conjurer 'Saga
  // (Transform)', packSagaDFC.js): Kamigawa: Neon Dynasty's transforming
  // Sagas — the saga body with the transform icon well in its title bar and
  // the back's P/T in the tab at the rail's foot. The Saga kind's frame for a
  // saga with a back face of its own (lib/cards/dfc.ts, DfcProfile.saga);
  // the back is a transform back body. An addition: no stored card changes.
  "sagadfcfront",
  // …and the double-faced saga's BACK (TODO 5.5 (b), PR 2): the back of a
  // card whose back face is a Saga (MOM's praetors, LCI #189) — PipGlyph's
  // own composite of the saga body and the ▼ back's bars. A back body, never
  // a card's own template. An addition: no stored card changes.
  "sagadfcback",
  // The SAGA CREATURE (TODO 4.5d): Final Fantasy's "Summon:" cards — the
  // textured saga with the reminder as a band across the top, the type bar
  // raised 173 px and M15's text box and P/T plate under it. PipGlyph's own
  // composite (scripts/build-saga-creature-frames.mjs): no Card Conjurer or
  // MSE source. An addition: no stored card changes.
  "sagacreature",
  // …and its double-faced BACK (TODO 4.5d, part B): FIN's Dominants' summons
  // — the saga creature body under the ▼ back's dark bars, PipGlyph's own
  // composite (scripts/build-saga-creature-back-frames.mjs). A back body,
  // never a card's own template. An addition: no stored card changes.
  "sagacreaturedfcback",
  "adventure",
  // The Prepare frame (TODO 4.27, Secrets of Strixhaven 2026): the M15
  // frame with the spell on a PAGE on the right — its own name, cost and
  // type bars and box — and the creature's rules in the box on the left.
  // PipGlyph's own derivation (scripts/build-prepare-frames.mjs): no Card
  // Conjurer or MSE source. An addition: no stored card changes.
  "prepare",
  // The Omen frame (TODO 4.27, Tarkir: Dragonstorm 2025): the Prepare page
  // MIRRORED — the Omen spell on a page on the LEFT (its name, cost and type
  // bars and its box, outlined all round, down to the box's foot), the
  // creature's rules in M15's box on the right. PipGlyph's own derivation
  // (scripts/build-prepare-frames.mjs --only omen): no Card Conjurer or MSE
  // source. An addition: no stored card changes.
  "omen",
  // The LEVELER frame (TODO 4.5e; Rise of the Eldrazi's level-up creatures,
  // the 2015 design: DDP 2015 → LCC 2023): the M15 frame with its text box
  // in three bands — the top band (Level up and the base P/T), then the two
  // LEVEL bands, each with its "LEVEL N-M" arrow and a P/T plate of its own.
  // Card Conjurer's 'Levelers' box over the published M15 masters
  // (scripts/lib/cc-frames.mjs, the CC importer). An addition: no stored
  // card changes.
  "m15leveler",
  // The MUTATE frame (TODO 4.7's mutate; owner 2026-12-04): Ikoria's 2020
  // design — the M15 frame with a see-through type bar and, at the top of
  // the text box, a see-through band holding the card's Mutate line. A
  // creature's dress of m15 (lib/creator/mutate-frame.ts), PipGlyph's own
  // derivation of the published M15 masters (scripts/build-mutate-frames.mjs).
  // An addition: no stored card changes.
  "m15mutate",
  // The PROTOTYPE frame (TODO 4.7; The Brothers' War's prototype creatures,
  // BRO 2022 / MH3 2024): the M15 artifact frame with an inset band in the
  // prototype cost's colour — the Prototype ability, the prototype's cost in
  // its own box and its P/T on its own plate (CR 719.1). The published
  // m15artifact/c master under Card Conjurer's prototype band and plate
  // (scripts/build-prototype-frames.mjs). An addition: no stored card
  // changes.
  "prototype",
  "flip",
  "split",
  // The split frame's FUSE dress (TODO 4.7's fuse; the 2015-frame fuse
  // printings — CMR #456 Wear // Tear, GK1 #45 Turn // Burn, DMC #174, MOC
  // #343, TMC #35): the split halves with shorter text boxes over a
  // full-width fuse bar, their name and type bars joined across the spine.
  // Card Conjurer's 'Fuse' pack moved onto the prints (scripts/lib/
  // cc-frames.mjs, the CC importer; frames bucket). The Split kind's
  // Variations skin (TEMPLATE_SKIN_VARIANTS.split). An addition: no stored
  // card changes.
  "fuse",
  "aftermath",
  // The Room (TODO 4.27, Duskmourn 2024): a LANDSCAPE enchantment with two
  // doors — each a name bar with its cost and a text box — under ONE
  // picture, with one type bar and a reminder band across the card.
  // PipGlyph's own derivation of the split masters
  // (scripts/build-room-frames.mjs). An addition: no stored card changes.
  "room",
  // …and its borderless dress (TODO 4.27, Room PR 2b; DSK #334–343, every
  // one "inverted"): the art from the left border to the other three edges,
  // each door's name on the borderless frame's floating bar, the type bar,
  // band and boxes outlined in black, the boxes the borderless frame's
  // translucent dark box — PipGlyph's own derivation of the published room
  // and m15borderless masters (scripts/build-room-borderless-frames.mjs).
  // The Room kind's Variations pick (TEMPLATE_SKIN_VARIANTS.room), never a
  // default. An addition: no stored card changes.
  "m15borderlessroom",
  // The DUNGEON (TODO 4.86, AFR 2021 / CLB 2022): the whole card a map — a
  // tinted stone surround, a dark title pill, rooms between drawn walls
  // with doorways and ▽ arrows, laid out from the rules text
  // (lib/cards/dungeon-layout.ts). Card Conjurer's dungeon pack toned onto
  // print's four stones (scripts/build-dungeon-frames.mjs; masters keyed
  // c u g b by tone). The dungeon kind's one frame; an addition.
  "dungeon",
  // The Class and Case frames (TODO 4.5e: AFR 2021 → today, MKM 2024 →
  // today): ONE body — the art in a tall column on the left, the text in a
  // column on the right — under two templates: `class` draws the level
  // headers, `case` the To solve / Solved dividers (lib/cards/class-layout
  // .ts). Card Conjurer's class pack with its paper toned to M15's. Looks
  // of the Enchantment kind a card's Class / Case subtype follows onto
  // (lib/creator/card-kinds.ts SUBTYPE_DRESSES). Additions: no stored card
  // changes.
  "class",
  "case",
  "classnyx",
  "casenyx",
  // Showcase set families (popular recent sets).
  "lotr",
  "lotrscroll",
  // The Strixhaven Mystical Archive showcase (TODO 4.11 wave 2, Card
  // Conjurer's 'Mystical Archive (STA)' pack, frames bucket): the gold
  // ornament over edge-to-edge art of STA #1–63 (2021, English). An
  // addition: no stored card sits on it.
  "mysticalarchive",
  // The Wilds of Eldraine Enchanting Tales showcase (TODO 4.11 wave 2, Card
  // Conjurer's 'Enchanting Tales' pack, frames bucket): the swirled
  // storybook frame of the bonus sheet WOT #1–63 (2023), borderless, the
  // art under its translucent text box. An addition: no stored card sits on
  // it.
  "enchantingtales",
  "avatar",
  "bloomburrow",
  "bloomanime",
  "tarkirdraconic",
  "tarkirghostfire",
  // …and its walker bodies (TODO 4.5b b3): MSE's ghostfire walker style,
  // regular and tall (the rows pick, WALKER_ROW_TWINS) — the planeswalker
  // kind's treatment, a pick. An addition: no stored card sits on them.
  "tarkirghostfirepw",
  "tarkirghostfirepwtall",
  // The Tarkir: Dragonstorm CLAN showcase (TODO 4.36 part B; PipGlyph's own
  // masters): art to the card's top and side edges fading into a black body
  // that carries the type line, the rules and the P/T, the name in plain
  // white on the art (TDM #327–376). A pick in the Tarkir: Dragonstorm set,
  // never a new card's default. An addition: no stored card sits on it.
  "tdmclan",
  // Multiverse Legends (MOM 2023) Tarkir frame. The key keeps its historical
  // "tarkir" prefix because it is stored in cards.frame_style, frame_reviews
  // and the frames bucket. Its set is "multiverselegends", not "tarkir".
  "tarkirdragon",
  // Streets of New Capenna (SNC 2022) — the ART DECO showcase of the five
  // families' three-colour cards (SNC #296–340) and their gilded-foil twins
  // (#361–405): black and gold filigree, the art under translucent bars and
  // text box. Card Conjurer's pack for it is 'Golden Age (SNC)'
  // (packSNCGilded.js; CC's 'Art Deco (SNC)' pack draws the Golden Age
  // cards #341–359 instead). An addition: no stored card sits on it.
  "sncartdeco",
  // Zendikar Rising (ZNR 2020) showcase — the hedron frame. It is not full
  // art (Scryfall flags none of those printings full_art), but the key keeps
  // its historical name because it is stored in cards.frame_style,
  // frame_reviews and the frames bucket. Its set is "zendikarrising".
  "fullart",
  // The Dungeons & Dragons Sourcebook showcase (TODO 4.11 wave 2, Card
  // Conjurer's 'D&D Sourcebook' pack, frames bucket): the parchment page of
  // Adventures in the Forgotten Realms (AFR #299–349, 2021) and Commander
  // Legends: Battle for Baldur's Gate (CLB #375–450, 2022) — one design for
  // every colour. An addition: no stored card sits on it.
  "dndsourcebook",
  // The Murders at Karlov Manor DOSSIER showcase (TODO 4.11 wave 2, Card
  // Conjurer's 'Dossier' pack, frames bucket): the case-file folder of MKM
  // #336–389 and #433 (Scryfall's `dossier` promo type, 55 printings) — a
  // photo clipped to the page, a colour accent per key. An addition: no
  // stored card sits on it.
  "dossier",
  // The Dominaria United Stained Glass showcase (TODO 4.11 wave 2, Card
  // Conjurer's 'Stained Glass (DMU)' pack, frames bucket): DMU #287–368 and
  // the Multiverse Legends Dominaria legends (MUL #5, #12, #19, #22, #24,
  // #55, #56, #58, #59 and their halo-foil / serialized twins). An
  // addition: no stored card sits on it.
  "stainedglass",
  // The Doctor Who TARDIS showcase (TODO 4.11 wave 2, Card Conjurer's
  // 'TARDIS' pack, frames bucket): the police box of WHO #535–564, their
  // serialized twins and their surge-foil twins #1126–1155 (73 printings) —
  // the blue doors round the art, a stripe and a brace in the card's colour.
  // An addition: no stored card sits on it.
  "tardis",
  // The RAVNICA CITY showcase (TODO 4.61, Card Conjurer's 'Ravnica City
  // (MOM)' pack, frames bucket): the city skyline of Multiverse Legends'
  // Ravnica legends (MUL #35, #45, #46, #53, #61 and their halo-foil /
  // serialized twins), MOM #303, MAT #90 / #219 and MKM #317–323 with their
  // serialized twins (Scryfall's `ravnicacity` promo type) — towers and domes
  // in the card's colour, one beige parchment for the bars and the box. An
  // addition: no stored card sits on it.
  "ravnicacity",
  // The Outlaws of Thunder Junction BREAKING NEWS showcase (TODO 4.11 wave 2,
  // Card Conjurer's 'Breaking News' pack, frames bucket): the front page of
  // "The Prosperity Post" on the bonus sheet OTP #1–65 — a borderless
  // newspaper page, a colour wash per key. An addition: no stored card sits
  // on it.
  "breakingnews",
  // The Innistrad: Double Feature frame (TODO 5.9, its one-faced part; Card
  // Conjurer's 'Double Feature (DBL)' pack, frames bucket): the
  // black-and-white "silver screen" dress of DBL 2022 (437 one-faced
  // printings) — dark bars and box, white ink, a thin field in the card's
  // colour — and its land dress (the grey stone, the pinline in the land's
  // colours). Additions: no stored card sits on either.
  "doublefeature",
  "doublefeatureland",
  // The Modern Horizons 2 SKETCH showcase (TODO 4.67, Card Conjurer's
  // 'Sketch Cards (MH2)' pack, frames bucket): the pencil-and-wash frame of
  // MH2 #327–380 (48 of its 54 printings: not the walkers, the aftermath
  // card, Urza's Saga or the Vehicle) — the spell frame, and its artifact
  // dress (the artifact frame's field under the colour's bars and box, as
  // MH2 #328 / #341 / #360 / #362 / #364 print a coloured artifact).
  // Additions: no stored card sits on either.
  "mh2sketch",
  "mh2sketchartifact",
  // …and the run's sketch drawing on two LAYOUTS (TODO 4.67's follow-ups,
  // frames bucket): the aftermath (MH2 #376 Road // Ruin) and the saga (MH2
  // #380 Urza's Saga) — PipGlyph's own re-cut of the published sketch
  // masters onto the aftermath and saga geometry. Variations skins of their
  // layout frames (TEMPLATE_SKIN_VARIANTS): a pick, never a default.
  // Additions: no stored card sits on either.
  "mh2sketchaftermath",
  "mh2sketchsaga",
  // …and its walker body (TODO 4.67 follow-up, owner 2026-12-05: the walker
  // rule lifted): MH2 #363 Dakkon, #367 Geyadrone Dihada, #368 Grist — the
  // sketch drawing on the TALL M15 walker's geometry, PipGlyph's own re-cut.
  // An addition: no stored card sits on it.
  "mh2sketchpw",
  // Variation treatments (2026-07): extended/full art, premium lands, Nyx.
  "extendedart",
  // Its land dress (TODO 4.7, owner Round 63): the pack's land frames, as
  // m15land is M15's.
  "extendedartland",
  // …and the Spacecraft's (TODO 4.27a step 2; EOE #321–355, EOC #27 / #34,
  // TRK #481): the extended-art bars and black type bar over the station
  // frame's box. A pick, like the borderless one.
  "extendedartstation",
  // …and the Prepare frame's (TODO 4.27b; SOS #309–342, SOC #63–98, FRA
  // #425–430): the extended-art bars and black type bar over the Prepare
  // frame's lower half — PipGlyph's merge of the two published masters. The
  // Prepare kind's variation (TEMPLATE_SKIN_VARIANTS.prepare), never a
  // default.
  "extendedartprepare",
  // The Universes Beyond extended-art frames (TODO 4.25, Card Conjurer
  // 'Universes Beyond (Extended art)', frames bucket): the streaked
  // Universes Beyond dress on the extended frame — the art to the side
  // edges, the black type bar — that WHO, PIP, FIN, FIC, LTR, LTC and ACR
  // print (1,120 printings, 2023–25). The spell frame and its land dress,
  // as extendedart / extendedartland. A card wears one only by its maker's
  // pick or an import; no new card starts on them.
  "extendedartub",
  "extendedartubland",
  // …and its VEHICLE (the 4.25 follow-up's extended-art leftover,
  // 2026-12-10): the pack's bronze 'Vehicle Frame' and m15ubvehicle's brown
  // plate in the extended dress — WHO, PIP, ACR and FIC's 14 extended-art
  // Vehicles. A pick or an import only, never a new card's frame
  // (lib/creator/card-kinds.ts SUBTYPE_DRESSES `follow: false`).
  "extendedartubvehicle",
  // …and the extended-art VEHICLE in the regular dress (TODO 4.5f,
  // 2026-12-10): the extended pack's bronze 'Vehicle Frame' and m15vehicle's
  // brown plate — the 35 extended-art Vehicles of NEC / NEO 2022 → HOB 2026
  // that aren't Universes Beyond's triangle-stamped ones. A pick or an
  // import only, never a new card's frame (lib/creator/card-kinds.ts
  // SUBTYPE_DRESSES `follow: false`).
  "extendedartvehicle",
  // …and the extended-art PLANESWALKER (TODO 4.5b b2, Card Conjurer's
  // 'Extended Art' planeswalker pack, frames bucket): m15pw's drawing with
  // the art to the side edges and see-through bars — PUMA #U2 Karn
  // Liberated and #U10 Liliana of the Veil (2018), the only extended-art
  // walker printings. A Variations pick or an import's landing, never a new
  // card's default frame (the AI's random draw may take it, as it takes the
  // borderless walker).
  "extendedartpw",
  // Extended art in the Nyx and snow dresses (TODO 4.72, owner 2026-12-01):
  // the printed enchantment frame's starfield in the extended frame's field
  // (THB 2020 → today, 116 plain printings) and Kaldheim's frosted snow
  // dress around its black type bar (KHM 2021) — extendedart's master of
  // each letter recoloured in the dress's regions (frames bucket). The Nyx
  // one follows the type words as m15nyx does (ENCHANTMENT_DRESSES); the
  // snow one is a pick, as m15snow is. Additions: no stored card sits on
  // either.
  "extendedartnyx",
  "extendedartsnow",
  // Full-art basic lands, Card Conjurer 'Fullart Basics (2022)' (frames plan
  // 4.39): the black-bordered frame of ONE / MOM / … (2023+) and the same
  // frame without its border (fullartland, borderless — owner decision
  // 4.35(a)). Basic lands only.
  "m15fullartland",
  "fullartland",
  // The older black-bordered full-art basic designs (TODO 4.40 / 4.41):
  // the Zendikar-style split type bar with a centred medallion on a stone
  // ring (BFZ, OGW, AKH, HOU, ZNR), the same bars with the art under a white
  // ring (SNC), and the plain "Basic Land — Plains" bar with no symbol (THB,
  // 2XM, DMU, SPM, SOS, PLG25). Card Conjurer packs re-cut onto the prints;
  // basic lands only. Additions: no stored card sits on them.
  "m15fullartlandzen",
  "m15fullartlandsnc",
  "m15fullartlandthb",
  // The Universes Beyond full-art basic (TODO 4.25 / 4.39): the 2022 design
  // in the Universes Beyond bars with the triangle stamp under the type bar
  // (LTR, PIP, ACR, FIN, FIC, REX, SLD). Card Conjurer's pack, basic lands
  // only. An addition: no stored card sits on it.
  "m15fullartlandub",
  "m15textless",
  "m15textlessland",
  // …and the BORDERLESS textless frame (TODO 4.37 / 4.35 (a), Card
  // Conjurer's 'Textless Generic Showcase', toned and re-cut onto the
  // borderless textless prints): art to the card's edge, a title bar and a
  // type bar over it, no text box, a black bottom bar — dark bars with the
  // colour on their rims (TRK #1701–1706, TLA #359–362, MSH #385). In the
  // Full Art set beside the textless promos' frame; a pick, never a new
  // card's default. Spells only: a borderless textless land keeps the
  // textless land frame.
  "m15borderlesstextless",
  // The source-material frame (TODO 4.36 part A; PipGlyph's own masters):
  // name, cost, type line, rules and P/T set straight on the art in white
  // with a round black stroke, no bars and no text box — only the black
  // bottom bar (MAR, FCA, TLE, PZA: every `promo_types: sourcematerial`
  // printing; Scryfall flags them full art). In the Full Art set beside the
  // borderless textless frame; a pick, never a new card's default.
  "sourcematerial",
  // The Zendikar Expeditions (TODO 4.11 wave 1, Card Conjurer, frames
  // bucket): the 2020 Zendikar Rising look (ZNE) and the 2015 Battle for
  // Zendikar look (EXP), each its own template.
  "expeditionland",
  "expeditionlandbfz",
  "nyx",
  // Border eras beyond Alpha/M15 (converted from the MSE old/new/future styles).
  "retro",
  "retroland",
  // The 1997 frame as its 2021+ REPRINTS print it (TODO 4.10e; owner
  // 2026-12-05): Card Conjurer's Seventh drawing in the reprints' colours on
  // the newest reprints' shape (Ravnica Remastered, MH3, Innistrad
  // Remastered), with the 2024 colourless (Eldrazi) frame. A skin of `retro`
  // / `retroland` under Variations — a pick, never a new card's default.
  "retroreprint",
  "retrolandreprint",
  "modern",
  "modernland",
  // The Future Sight era (TODO 4.15): the futureshifted frame of Future Sight
  // 2007 (Card Conjurer's 'Future Shifted' pack re-cut and toned onto the
  // 2007 prints, frames bucket) — spells, creatures, artifacts and
  // enchantments on `future`, lands on `futureland`.
  "future",
  "futureland",
  // Its full-art TEXTLESS body (TODO 4.15c): the art down to the type bar
  // and no text box (FUT #19 #49 #88 #114 #148) — PipGlyph's own derivation
  // of the published `future` masters. A Variation of the futureshifted
  // frame, a pick only.
  "futuretextless",
  // Its 2024 REDRAWING (TODO 4.15d): Mystery Booster 2 (2024) and everything
  // since — the same geometry, brighter colours, a blue-silver artifact
  // frame, the name and type line set lower and larger. 4.15's masters
  // toned onto the 2024 prints; a Variation of Future Sight, a pick only.
  "futurereprint",
  "futurelandreprint",
] as const;
export type FrameTemplate = (typeof FRAME_TEMPLATE_VALUES)[number];

// The frame used when a card has no explicit template (new cards + legacy rows
// that predate the picker, including the retired "regular" placeholder).
export const DEFAULT_FRAME_TEMPLATE: FrameTemplate = "m15";

// Retired frame templates → the frame a stored value READS as (TODO 4.54).
// `alphatoken` (a 1993-style token frame of our own; no such token was ever
// printed) left FRAME_TEMPLATE_VALUES on 2026-10-07 with 0 production cards
// on it. A row, draft, remix payload, URL parameter or stored override that
// still says it resolves to the M15 token — `bare` without rules or flavour
// text, `withText` with either (the text box follows the text, as on every
// token) — instead of falling to DEFAULT_FRAME_TEMPLATE, the creature frame.
// Read path only: nothing writes a retired value, and nothing rewrites a
// stored row until its owner saves it (the card actions then store the
// replacement: withRetiredFrameTemplate / retiredFrameStyleRewrite).
// Readers: normalizeFrameTemplate / retiredFrameTemplate
// (lib/cards/card-display.ts), getFrameProfile (the bare frame, for a reader
// handed the stored value raw), the validator's preprocess
// (lib/validation/card.ts), staleTemplateFilter. docs/FRAMES.md "Retiring a
// frame".
export const RETIRED_FRAME_TEMPLATES: ReadonlyMap<
  string,
  { bare: FrameTemplate; withText: FrameTemplate }
> = new Map([["alphatoken", { bare: "m15token", withText: "m15tokentext" }]]);

// Display labels for the template picker. These are shown UNDER a frame-set
// chip (Magic 2015 / Alpha), which supplies the family — so the labels are
// set-relative ("Standard", "Land", …) rather than repeating the set name.
export const FRAME_TEMPLATE_LABELS: Record<FrameTemplate, string> = {
  m15: "Standard",
  m15land: "Land",
  // The 2014–19 arch, named for its years (owner decision 2026-09-29) now
  // that new tokens default to the full-art design once it is verified.
  m15token: "Token (2014–2019)",
  m15artifact: "Artifact",
  m15vehicle: "Vehicle",
  m15nyx: "Nyx",
  m15station: "Spacecraft",
  m15stationland: "Planet",
  extendedartstation: "Extended Art Spacecraft",
  extendedartprepare: "Extended Art Prepare",
  m15borderlessstation: "Borderless Spacecraft",
  m15ub: "Universes Beyond",
  m15ubartifact: "Universes Beyond Artifact",
  m15ubland: "Universes Beyond Land",
  m15ubvehicle: "Universes Beyond Vehicle",
  m15snow: "Snow",
  m15snowland: "Snow Land",
  m15devoid: "Devoid",
  m15tokenartifact: "Artifact Token (2014–2019)",
  m15tokentext: "Token (2014–2019), text box",
  m15tokenartifacttext: "Artifact Token (2014–2019), text box",
  m15tokentall: "Token (2014–2019), tall text box",
  m15tokenartifacttall: "Artifact Token (2014–2019), tall text box",
  emblem: "Emblem",
  // The full-art design (TODO 4.48) is what a token IS now that it is
  // verified (4.48a, owner round 14b; every colour verified 2026-09-30):
  // plain "Token", beside the arch's "Token (2014–2019)". Alpha's token is
  // "Token" too, under its own era — describeFrame reads "M15 (2015) Token"
  // and "Classic (1993) Token", and the admin pages show the template key.
  m20token: "Token",
  m20tokentext: "Token, text box",
  m20tokentall: "Token, tall text box",
  m20tokenartifact: "Artifact Token",
  m20tokenartifacttext: "Artifact Token, text box",
  m20tokenartifacttall: "Artifact Token, tall text box",
  m20tokennyx: "Nyx Token",
  m20tokennyxtext: "Nyx Token, text box",
  m20tokennyxtall: "Nyx Token, tall text box",
  m20tokenartifactnyx: "Nyx Artifact Token",
  m20tokenartifactnyxtext: "Nyx Artifact Token, text box",
  m20tokenartifactnyxtall: "Nyx Artifact Token, tall text box",
  m15borderless: "Borderless",
  m15borderlessartifact: "Borderless Artifact",
  m15borderlesslight: "Borderless Light Box",
  m15borderlessland: "Borderless Land",
  m15borderlesspw: "Borderless Planeswalker",
  m15borderlesspwtall: "Borderless Planeswalker, 4+ abilities",
  // The transform bodies (TODO 5.1a): the admin pages and describeFrame
  // show the template key beside these.
  m15dfcfront: "Transform front",
  m15dfcback: "Transform back (2022–)",
  m15dfcbackleft: "Transform back (2016–2022)",
  m15dfclandfront: "Transform land front",
  m15dfclandback: "Transform land back",
  // The transform planeswalker bodies (TODO 5.13b).
  m15pwdfcfront: "Transform planeswalker front",
  m15pwdfcbackspark: "Transform planeswalker back (2015–2018 spark)",
  m15pwdfcbackleft: "Transform planeswalker back (2016–2022)",
  m15pwdfcback: "Transform planeswalker back (2022–)",
  ixalanlandback: "Transform land back (Ixalan)",
  // The modal bodies (TODO 5.1b).
  m15mdfcfront: "Modal front",
  m15mdfcback: "Modal back",
  m15mdfclandfront: "Modal land front",
  m15mdfclandback: "Modal land back",
  // The modal walker bodies (TODO 5.13c).
  m15pwmdfcfront: "Modal walker front",
  m15pwmdfcback: "Modal walker back",
  // The borderless double-faced bodies (TODO 5.7).
  m15borderlessdfcfront: "Borderless transform front",
  m15borderlessdfcback: "Borderless transform back",
  m15borderlessmdfcfront: "Borderless modal front",
  m15borderlessmdfcback: "Borderless modal back",
  m15pw: "Planeswalker",
  m15pwtall: "Planeswalker, 4+ abilities",
  agclassic: "Standard",
  alphaland: "Land",
  battle: "Battle (Siege)",
  saga: "Saga",
  saganyx: "Saga (textured)",
  sagadfcfront: "Saga (transform front)",
  sagadfcback: "Saga (transform back)",
  sagacreature: "Saga creature",
  sagacreaturedfcback: "Saga creature (transform back)",
  adventure: "Adventure",
  prepare: "Prepare",
  omen: "Omen",
  m15leveler: "Leveler",
  m15mutate: "Mutate",
  prototype: "Prototype",
  flip: "Flip",
  split: "Split",
  fuse: "Fuse",
  aftermath: "Aftermath",
  room: "Room",
  m15borderlessroom: "Borderless Room",
  dungeon: "Dungeon",
  class: "Class",
  case: "Case",
  classnyx: "Class (textured)",
  casenyx: "Case (textured)",
  lotr: "Ring",
  lotrscroll: "Scroll",
  // Set-relative: the picker prints "Strixhaven — Mystical Archive".
  mysticalarchive: "Mystical Archive",
  // Set-relative: the picker prints "Wilds of Eldraine — Enchanting Tales".
  enchantingtales: "Enchanting Tales",
  avatar: "Elemental",
  bloomburrow: "Woodland",
  bloomanime: "Anime",
  // Owner decision 2026-09-25: this label names its set. Set-qualified copy
  // (describeFrame, setQualifiedFrameLabel) shows it as-is rather than
  // adding the set name again.
  tarkirdragon: "Dragon Wing (Multiverse Legends)",
  tarkirdraconic: "Draconic",
  tarkirghostfire: "Ghostfire",
  tarkirghostfirepw: "Ghostfire Planeswalker",
  tarkirghostfirepwtall: "Ghostfire Planeswalker, 4+ abilities",
  tdmclan: "Clan Showcase",
  // Set-relative: the picker prints "Streets of New Capenna — Art Deco".
  sncartdeco: "Art Deco",
  // Set-relative: the picker prints "Murders at Karlov Manor — Dossier".
  dossier: "Dossier",
  // Set-relative: the picker prints "Dominaria United — Stained Glass".
  stainedglass: "Stained Glass",
  // Set-relative: the picker prints "Doctor Who — TARDIS".
  tardis: "TARDIS",
  // Set-relative: the picker prints "Multiverse Legends — Ravnica City".
  ravnicacity: "Ravnica City",
  // Set-relative: the picker prints "Outlaws of Thunder Junction — Breaking News".
  breakingnews: "Breaking News",
  // Set-relative: the picker prints "Innistrad: Double Feature — Double Feature".
  doublefeature: "Double Feature",
  doublefeatureland: "Double Feature Land",
  // Set-relative: the picker prints "Modern Horizons 2 — Sketch".
  mh2sketch: "Sketch",
  mh2sketchartifact: "Sketch Artifact",
  mh2sketchaftermath: "Sketch Aftermath",
  mh2sketchsaga: "Sketch Saga",
  mh2sketchpw: "Sketch Planeswalker",
  extendedart: "Extended Art",
  extendedartland: "Extended Art Land",
  extendedartub: "Extended Art Universes Beyond",
  extendedartubland: "Extended Art Universes Beyond Land",
  extendedartubvehicle: "Extended Art Universes Beyond Vehicle",
  extendedartvehicle: "Extended Art Vehicle",
  extendedartpw: "Extended Art Planeswalker",
  extendedartnyx: "Extended Art Nyx",
  extendedartsnow: "Extended Art Snow",
  // Set-relative like the other showcase labels: the picker prints
  // "Zendikar Rising — Hedron" (setQualifiedFrameLabel).
  fullart: "Hedron",
  // Set-relative: the picker prints "Dungeons & Dragons — Sourcebook".
  dndsourcebook: "Sourcebook",
  // Two full-art basics in the Full Art set: the black-bordered print (the
  // common one, 263 printings) and the borderless one (FRA #382–396). They
  // are variations of the M15 land frame (the picker's groups, 2026-10-13),
  // so their chips carry no set name: the label says "Full-Art" itself.
  m15fullartland: "Full-Art Basic Land",
  fullartland: "Borderless Full-Art Basic Land",
  m15fullartlandzen: "Zendikar Full-Art Basic Land",
  m15fullartlandsnc: "New Capenna Full-Art Basic Land",
  m15fullartlandthb: "Plain-Bar Full-Art Basic Land",
  m15fullartlandub: "Universes Beyond Full-Art Basic Land",
  m15textless: "Textless",
  m15textlessland: "Textless Land",
  m15borderlesstextless: "Borderless Textless",
  sourcematerial: "Source Material",
  expeditionland: "Land",
  expeditionlandbfz: "2015 Land",
  nyx: "Constellation",
  retro: "Standard",
  retroland: "Land",
  retroreprint: "2021 Reprints",
  retrolandreprint: "2021 Reprints Land",
  modern: "Standard",
  modernland: "Land",
  future: "Futureshifted",
  futureland: "Futureshifted Land",
  futuretextless: "Futureshifted Textless",
  futurereprint: "2024 Reprints",
  futurelandreprint: "2024 Reprints Land",
};

// ---------------------------------------------------------------------------
// Frame sets — group the templates into families so the creator can offer a
// two-step picker: choose a set, then a frame within it. Every template must
// map to a set (the Record below is exhaustive, so adding a frame is a compile
// error until it's assigned a set).
// ---------------------------------------------------------------------------
export const FRAME_SET_VALUES = [
  "m15",
  "borderless",
  "alpha",
  "lotr",
  "eldraine",
  "avatar",
  "bloomburrow",
  "tarkir",
  "dominariaunited",
  "multiverselegends",
  "strixhaven",
  "newcapenna",
  "zendikarrising",
  "dnd",
  "karlov",
  "doctorwho",
  "thunderjunction",
  "doublefeatureset",
  "modernhorizons2",
  "extended",
  "fullartset",
  "expeditions",
  "nyxset",
  "retro",
  "modern",
  "future",
] as const;
export type FrameSet = (typeof FRAME_SET_VALUES)[number];

export const FRAME_SET_LABELS: Record<FrameSet, string> = {
  m15: "Magic 2015 (modern)",
  borderless: "Borderless",
  alpha: "Alpha (1993)",
  lotr: "The Lord of the Rings",
  // Wilds of Eldraine (WOE 2023) and its bonus sheet, Enchanting Tales (WOT).
  eldraine: "Wilds of Eldraine",
  avatar: "Avatar: The Last Airbender",
  bloomburrow: "Bloomburrow",
  tarkir: "Tarkir: Dragonstorm",
  // Dominaria United (DMU 2022) — its Stained Glass showcase, which the
  // Multiverse Legends Dominaria legends (MUL 2023) print too.
  dominariaunited: "Dominaria United",
  multiverselegends: "Multiverse Legends",
  // The Strixhaven Mystical Archive (STA 2021).
  strixhaven: "Strixhaven",
  newcapenna: "Streets of New Capenna",
  zendikarrising: "Zendikar Rising",
  // Adventures in the Forgotten Realms (AFR 2021) and Commander Legends:
  // Battle for Baldur's Gate (CLB 2022): the Dungeons & Dragons sets.
  dnd: "Dungeons & Dragons",
  // Murders at Karlov Manor (MKM 2024): the Dossier showcase.
  karlov: "Murders at Karlov Manor",
  // Doctor Who (WHO 2023): the TARDIS showcase.
  doctorwho: "Doctor Who",
  // Outlaws of Thunder Junction (OTJ 2024): its Breaking News bonus sheet (OTP).
  thunderjunction: "Outlaws of Thunder Junction",
  // Innistrad: Double Feature (DBL 2022): every card in the black-and-white frame.
  doublefeatureset: "Innistrad: Double Feature",
  // Modern Horizons 2 (MH2 2021): its sketch showcase.
  modernhorizons2: "Modern Horizons 2",
  extended: "Extended Art",
  fullartset: "Full Art",
  expeditions: "Expeditions",
  nyxset: "Nyx",
  retro: "Retro (1997)",
  modern: "Modern border (2003)",
  future: "Future Sight (2007)",
};

export const FRAME_TEMPLATE_SET: Record<FrameTemplate, FrameSet> = {
  m15: "m15",
  m15land: "m15",
  m15token: "m15",
  m15artifact: "m15",
  m15vehicle: "m15",
  m15nyx: "m15",
  m15station: "m15",
  m15stationland: "m15",
  extendedartstation: "extended",
  extendedartprepare: "extended",
  m15borderlessstation: "borderless",
  m15ub: "m15",
  m15ubartifact: "m15",
  m15ubland: "m15",
  m15ubvehicle: "m15",
  m15snow: "m15",
  m15snowland: "m15",
  m15devoid: "m15",
  m15pw: "m15",
  m15pwtall: "m15",
  m15tokenartifact: "m15",
  m15tokentext: "m15",
  m15tokenartifacttext: "m15",
  m15tokentall: "m15",
  m15tokenartifacttall: "m15",
  emblem: "m15",
  m20token: "m15",
  m20tokentext: "m15",
  m20tokentall: "m15",
  m20tokenartifact: "m15",
  m20tokenartifacttext: "m15",
  m20tokenartifacttall: "m15",
  m20tokennyx: "m15",
  m20tokennyxtext: "m15",
  m20tokennyxtall: "m15",
  m20tokenartifactnyx: "m15",
  m20tokenartifactnyxtext: "m15",
  m20tokenartifactnyxtall: "m15",
  m15borderless: "borderless",
  m15borderlessartifact: "borderless",
  m15borderlesslight: "borderless",
  m15borderlessland: "borderless",
  m15borderlesspw: "borderless",
  m15borderlesspwtall: "borderless",
  m15dfcfront: "m15",
  m15dfcback: "m15",
  m15dfcbackleft: "m15",
  m15dfclandfront: "m15",
  m15dfclandback: "m15",
  m15pwdfcfront: "m15",
  m15pwdfcbackspark: "m15",
  m15pwdfcbackleft: "m15",
  m15pwdfcback: "m15",
  ixalanlandback: "m15",
  m15mdfcfront: "m15",
  m15mdfcback: "m15",
  m15mdfclandfront: "m15",
  m15mdfclandback: "m15",
  m15pwmdfcfront: "m15",
  m15pwmdfcback: "m15",
  m15borderlessdfcfront: "m15",
  m15borderlessdfcback: "m15",
  m15borderlessmdfcfront: "m15",
  m15borderlessmdfcback: "m15",
  battle: "m15",
  saga: "m15",
  saganyx: "m15",
  sagadfcfront: "m15",
  sagadfcback: "m15",
  sagacreature: "m15",
  sagacreaturedfcback: "m15",
  adventure: "m15",
  prepare: "m15",
  omen: "m15",
  m15leveler: "m15",
  m15mutate: "m15",
  prototype: "m15",
  flip: "m15",
  split: "m15",
  fuse: "m15",
  aftermath: "m15",
  room: "m15",
  m15borderlessroom: "borderless",
  dungeon: "m15",
  class: "m15",
  case: "m15",
  classnyx: "m15",
  casenyx: "m15",
  lotr: "lotr",
  lotrscroll: "lotr",
  mysticalarchive: "strixhaven",
  enchantingtales: "eldraine",
  avatar: "avatar",
  bloomburrow: "bloomburrow",
  bloomanime: "bloomburrow",
  tarkirdraconic: "tarkir",
  tarkirghostfire: "tarkir",
  tarkirghostfirepw: "tarkir",
  tarkirghostfirepwtall: "tarkir",
  tdmclan: "tarkir",
  stainedglass: "dominariaunited",
  tarkirdragon: "multiverselegends",
  sncartdeco: "newcapenna",
  dossier: "karlov",
  tardis: "doctorwho",
  ravnicacity: "multiverselegends",
  breakingnews: "thunderjunction",
  doublefeature: "doublefeatureset",
  doublefeatureland: "doublefeatureset",
  mh2sketch: "modernhorizons2",
  mh2sketchartifact: "modernhorizons2",
  mh2sketchaftermath: "modernhorizons2",
  mh2sketchsaga: "modernhorizons2",
  mh2sketchpw: "modernhorizons2",
  extendedart: "extended",
  extendedartland: "extended",
  extendedartub: "extended",
  extendedartubland: "extended",
  extendedartubvehicle: "extended",
  extendedartvehicle: "extended",
  extendedartpw: "extended",
  extendedartnyx: "extended",
  extendedartsnow: "extended",
  fullart: "zendikarrising",
  dndsourcebook: "dnd",
  m15fullartland: "fullartset",
  fullartland: "fullartset",
  m15fullartlandzen: "fullartset",
  m15fullartlandsnc: "fullartset",
  m15fullartlandthb: "fullartset",
  m15fullartlandub: "fullartset",
  m15textless: "fullartset",
  m15textlessland: "fullartset",
  m15borderlesstextless: "fullartset",
  sourcematerial: "fullartset",
  expeditionland: "expeditions",
  expeditionlandbfz: "expeditions",
  nyx: "nyxset",
  agclassic: "alpha",
  alphaland: "alpha",
  retro: "retro",
  retroland: "retro",
  retroreprint: "retro",
  retrolandreprint: "retro",
  modern: "modern",
  modernland: "modern",
  future: "future",
  futureland: "future",
  futuretextless: "future",
  futurereprint: "future",
  futurelandreprint: "future",
};

// ---------------------------------------------------------------------------
// Frame ERAS — the top tier of the creator's frame picker. An era is a border
// generation (the visual trade-dress family), NOT a play format. Play formats
// (Modern, Pioneer…) span multiple borders, so they can't group frames; border
// years can. The kind-first picker flow is: pick a card KIND → the gallery
// shows every era's frame for it (ERA_TYPE_FRAME inverted by framesForKind in
// lib/creator/card-kinds.ts, plus skins and showcase treatments) → pick the
// frame's color.
//
// Eras group the existing FrameSets: alpha→classic, m15→m15, and the
// Universes Beyond / showcase sets — a frame ONE set or one crossover printed
// (lotr/avatar/bloomburrow/tarkir/multiverselegends/zendikarrising, the
// Zendikar Expeditions, Theros Beyond Death's constellation frame)→showcase.
// A TREATMENT of the 2015 frame that any set prints — Borderless, extended
// art, the full-art basics, the textless promos — is M15-era
// (M15_TREATMENT_SETS, below).
// ---------------------------------------------------------------------------
export const FRAME_ERA_VALUES = ["classic", "retro", "modern", "future", "m15", "showcase"] as const;
export type FrameEra = (typeof FRAME_ERA_VALUES)[number];

export const FRAME_ERA_LABELS: Record<FrameEra, string> = {
  classic: "Classic (1993)",
  retro: "Retro (1997)",
  modern: "Modern border (2003)",
  future: "Future Sight (2007)",
  m15: "M15 (2015)",
  showcase: "Showcase & Universes Beyond",
};

// Friendly one-liners shown under each era chip.
export const FRAME_ERA_HINTS: Record<FrameEra, string> = {
  classic: "Alpha / Beta — the original border",
  retro: "Mirage–Scourge old border",
  modern: "8th Edition–M14, the pre-2015 frame",
  future: "The futureshifted frame",
  m15: "The current Magic frame",
  showcase: "Modern IP crossovers & alt-art frames",
};

// Which era each FrameSet belongs to. Exhaustive → adding a set is a compile
// error until it's assigned an era.
export const FRAME_SET_ERA: Record<FrameSet, FrameEra> = {
  alpha: "classic",
  retro: "retro",
  modern: "modern",
  future: "future",
  m15: "m15",
  // The borderless M15 frame is M15-era trade dress offered as a skin of
  // the M15 standard (TEMPLATE_SKIN_VARIANTS), not a showcase treatment:
  // a kind change keeps the M15 era (frames plan 4.32).
  borderless: "m15",
  // Extended art, the full-art basics and the textless frames (the picker's
  // groups, 2026-10-13): treatments of the 2015 frame that every set prints
  // — Scryfall 2026-10-13: `extendedart` on 4,235 printings in 86 sets since
  // 2018, black-bordered full-art basics on 588 in 52, 2015-frame textless
  // promos on 78 in 24 — never one set's showcase. Variations of the M15
  // standard like Borderless (M15_TREATMENT_SETS, below).
  extended: "m15",
  fullartset: "m15",
  lotr: "showcase",
  // The Enchanting Tales showcase (WOT #1–63).
  eldraine: "showcase",
  avatar: "showcase",
  bloomburrow: "showcase",
  tarkir: "showcase",
  // The Stained Glass showcase (DMU #287–368, MUL's Dominaria legends).
  dominariaunited: "showcase",
  multiverselegends: "showcase",
  // The Strixhaven Mystical Archive (STA #1–63).
  strixhaven: "showcase",
  // The Art Deco showcase (SNC #296–340, #361–405).
  newcapenna: "showcase",
  zendikarrising: "showcase",
  // The D&D Sourcebook showcase (AFR #299–349, CLB #375–450).
  dnd: "showcase",
  // The Murders at Karlov Manor Dossier showcase (MKM #336–389, #433).
  karlov: "showcase",
  // The Doctor Who TARDIS showcase (WHO #535–564, #1126–1155).
  doctorwho: "showcase",
  // The Breaking News showcase (OTP #1–65, OTJ's bonus sheet).
  thunderjunction: "showcase",
  // The Double Feature frame (DBL 2022: one product in its own dress, as a
  // showcase is — Scryfall flags it `inverted`, not `showcase`).
  doublefeatureset: "showcase",
  // The sketch showcase (MH2 #327–380).
  modernhorizons2: "showcase",
  // One block's masterpiece series (BFZ / OGW 2015–16, 45 printings).
  expeditions: "showcase",
  // Theros Beyond Death's constellation SHOWCASE (THB #258–268: Scryfall
  // `showcase`, black border, 11 printings) — not the printed enchantment
  // frame (m15nyx, an M15 variation) and not a borderless frame.
  nyxset: "showcase",
};

// The M15-era TREATMENT sets that left the showcase era on 2026-10-13. Each
// frame in them is a body of its own that several kinds wear — one
// `extendedart` for a creature, an artifact, a land and a token, where
// Borderless has a template per kind — so the picker offers them as
// variations of whichever M15 standard the kind has
// (lib/creator/card-kinds.ts skinVariantsFor), and everything that judged
// them as a showcase BODY still does (lib/creator/frame-picker.ts
// isTreatmentBody: the kind-capability rule, the import's candidates and its
// treatment notice). Only the group and the labels moved: FRAME_TEMPLATE_SET
// is untouched, so the admin's treatment batches and the import chooser's
// families are too.
export const M15_TREATMENT_SETS: readonly FrameSet[] = ["extended", "fullartset"];

// The standard / type-specific frame for a BORDER era + card type. The showcase
// era is intentionally absent — its frames are chosen by a set→treatment
// sub-picker, not derived from type. A missing card-type entry means the era
// has no frame for that type (e.g. Classic has no planeswalker or battle —
// those card types postdate the 1993 border), which the picker surfaces by
// disabling the era chip for that type.
export const ERA_TYPE_FRAME: Partial<
  Record<FrameEra, Partial<Record<CardType, FrameTemplate>>>
> = {
  classic: {
    creature: "agclassic",
    instant: "agclassic",
    sorcery: "agclassic",
    artifact: "agclassic",
    enchantment: "agclassic",
    spell: "agclassic",
    land: "alphaland",
  },
  retro: {
    creature: "retro",
    instant: "retro",
    sorcery: "retro",
    artifact: "retro",
    enchantment: "retro",
    spell: "retro",
    land: "retroland",
  },
  modern: {
    creature: "modern",
    instant: "modern",
    sorcery: "modern",
    artifact: "modern",
    enchantment: "modern",
    spell: "modern",
    land: "modernland",
  },
  // The futureshifted frame (TODO 4.15): the six card types Future Sight and
  // its reprints printed on it — never a planeswalker, battle or token
  // (owner 2026-12-05).
  future: {
    creature: "future",
    instant: "future",
    sorcery: "future",
    artifact: "future",
    enchantment: "future",
    spell: "future",
    land: "futureland",
  },
  m15: {
    creature: "m15",
    instant: "m15",
    sorcery: "m15",
    // Real M15 artifacts use the silver-blue artifact frame, not the plain
    // spell frame (which doubles as our colorless "c" variant).
    artifact: "m15artifact",
    enchantment: "m15",
    spell: "m15",
    land: "m15land",
    token: "m15token",
    // TODO 6.23 / 4.52: the emblem kind's one frame; no other era prints
    // today's emblem (the 2003 plaque and the 2014–19 "EMBLEM" bar are P3).
    emblem: "emblem",
    // TODO 4.86: the dungeon kind's one frame (no era but M15's prints one).
    dungeon: "dungeon",
    planeswalker: "m15pw",
    battle: "battle",
  },
};

// SKIN variants — alternate dressings that keep their BASE template's
// geometry wholesale (m15snow reuses the m15 profile, m15snowland the
// m15land profile, …). Unlike layout templates these are NOT kinds: a snow
// creature is still a creature, so the gallery offers them as variants
// under whichever era standard they re-dress. Keyed by base template;
// order = display order in the picker.
export const TEMPLATE_SKIN_VARIANTS: Partial<
  Record<FrameTemplate, FrameTemplate[]>
> = {
  // …and the Universes Beyond dress of each standard (TODO 4.25), and the
  // borderless frame's light box beside it (TODO 4.37).
  m15: ["m15snow", "m15devoid", "m15borderless", "m15borderlesslight", "m15ub"],
  // The artifact kind's own borderless dress (frames plan 4.32), and the
  // Vehicle frame (TODO 4.5c) — offered to a card whose subtype says Vehicle
  // (lib/creator/card-kinds.ts templateSubtypeDress).
  // …and the station frame (TODO 4.27a), a Spacecraft's, with its
  // borderless dress (step 2; the extended-art one is an M15 treatment,
  // offered through its set).
  // …and the Universes Beyond Vehicle (TODO 4.25 follow-up), last: a pick
  // for a Vehicle, never followed.
  m15artifact: ["m15borderlessartifact", "m15vehicle", "m15station", "m15borderlessstation", "m15ubartifact", "m15ubvehicle"],
  // The planeswalker kind's tall box (TODO 4.7's tall walker) and its
  // borderless dresses (frames plan 4.33): each tall one follows the
  // ability rows (walkerRowsFrameFor), never offered as a pick.
  m15pw: ["m15pwtall", "m15borderlesspw", "m15borderlesspwtall"],
  // The land kind's own borderless dress (frames plan 4.34).
  // …and the station frame (TODO 4.27a), a Planet's.
  m15land: ["m15snowland", "m15borderlessland", "m15stationland", "m15ubland"],
  // The 1997 frame as its 2021+ reprints print it (TODO 4.10e): a Variation
  // of the Retro (1997) standard and land frame, a pick only.
  retro: ["retroreprint"],
  retroland: ["retrolandreprint"],
  // The futureshifted frame's full-art textless body (TODO 4.15c): a
  // Variation of Future Sight (2007), a pick only.
  // …and its 2024 redrawing (TODO 4.15d), spell and land: a pick only.
  future: ["futuretextless", "futurereprint"],
  futureland: ["futurelandreprint"],
  // The Prepare frame's extended-art dress (TODO 4.27b): the Prepare kind's
  // one variation (its frame is its layout template — lib/creator/
  // card-kinds.ts framesForKind lists a layout template's skins).
  prepare: ["extendedartprepare"],
  // The textured saga (TODO 4.5d): the Saga kind's one variation — a NEW
  // saga starts on it where it is verified in its colour (lib/creator/
  // saga-frame-auto.ts), and the saga frame is the way back.
  // …and the Modern Horizons 2 sketch saga (TODO 4.67 follow-up, MH2
  // #380): a pick, never followed.
  saga: ["saganyx", "mh2sketchsaga"],
  // The Modern Horizons 2 sketch aftermath (TODO 4.67 follow-up, MH2 #376):
  // the Aftermath kind's one variation, a pick.
  aftermath: ["mh2sketchaftermath"],
  // The split frame's fuse dress (TODO 4.7's fuse): the Split kind's one
  // variation.
  split: ["fuse"],
  // The Room's borderless dress (TODO 4.27, Room PR 2b): the Room kind's
  // one variation, a pick.
  room: ["m15borderlessroom"],
  // The text-box variations (TODO 4.49 (b)); the artifact ones are dressed
  // by the Artifact type word (lib/creator/card-kinds.ts TYPE_WORD_DRESSES).
  // The full-art token design (TODO 4.48) and its heights, variations of the
  // token kind — a NEW token starts on them where they are verified in its
  // colour (lib/creator/token-frame-auto.ts newTokenFrame); the artifact
  // templates are dressed by the Artifact word (4.50).
  m15token: [
    "m15tokenartifact",
    "m15tokentext",
    "m15tokenartifacttext",
    // The arch's tall box (TODO 4.55): a height of the arch, as the
    // full-art design's tall box is of its own.
    "m15tokentall",
    "m15tokenartifacttall",
    "m20token",
    "m20tokentext",
    "m20tokentall",
    "m20tokenartifact",
    "m20tokenartifacttext",
    "m20tokenartifacttall",
    // The Nyx dress (TODO 4.51): an Enchantment token's, followed by its
    // type words (lib/creator/card-kinds.ts ENCHANTMENT_DRESSES); the
    // heights and the artifact dress follow the text and the Artifact word.
    "m20tokennyx",
    "m20tokennyxtext",
    "m20tokennyxtall",
    "m20tokenartifactnyx",
    "m20tokenartifactnyxtext",
    "m20tokenartifactnyxtall",
  ],
};


/** A card's rules-text alignment as the creator's form holds it (TODO
 *  4.21e); a stored frame_style names "center" only. */
export const RULES_ALIGN_VALUES = ["left", "center"] as const;
export type RulesAlign = (typeof RULES_ALIGN_VALUES)[number];

/** A card's border colour as the creator's form holds it (TODO 4.30 white,
 *  4.69 gold, 4.78 silver); a stored frame_style names "white", "gold" or
 *  "silver" only — absent is the black border. */
export const CARD_BORDER_VALUES = ["black", "white", "gold", "silver"] as const;
export type CardBorder = (typeof CARD_BORDER_VALUES)[number];

export type FrameStyle = {
  /** Premium treatment layered on the base frame (foil / etched / showcase). */
  finish?: CardFinish;
  /** Which frame PNG asset to layer behind the card sections. */
  template?: FrameTemplate;
  /** The printed legendary crown (TODO 4.6a) — an ADDITION, so it is opt-in
   *  per card (owner rule 2026-09-29, docs/FRAMES.md "Additions vs
   *  corrections"): the renderers draw it only when this is `true`, the
   *  card is Legendary and its template draws one (lib/cards/anatomy.ts).
   *  Absent = off: every card stored before the crown shipped keeps its
   *  look. A new card starts `true`; the save drops the switch where its
   *  template can't draw a crown (normalizeAnatomy), so a template that
   *  gains the crown later never changes a stored card. */
  crown?: boolean;
  /** The printed two-colour frame (TODO 4.6b): split pinline + text box on
   *  the gold frame, or the hybrid frame when every coloured pip is hybrid.
   *  Opt-in per card like `crown`; drawn only for a stored colour PAIR
   *  (exactly two WUBRG words in color_identity) on a template with pair
   *  masters — for a land, only a land frame's (twoColorFits; the save drops
   *  it elsewhere). Absent = off = the gold frame, as before. */
  twoColor?: boolean;
  /** The printed collector line (TODO 4.9b): an ADDITION, opt-in per card.
   *  "2015" draws the M15 → ONE style ("107/281   M" over "DMU • EN"),
   *  "2023" the style printed from 2023-03-26 ("R 0009"); "off" is the
   *  owner's explicit off (no editor hint); absent = a card stored before
   *  the line shipped, which keeps its look (the editor hints at the
   *  switch). Drawn only on a template whose PROFILES entry has a collector
   *  slot (lib/cards/collector-line.ts COLLECTOR_TEMPLATES); the save drops
   *  it elsewhere (normalizeAnatomy). A new card starts "2023"; an import
   *  takes its printing's style, or "off" for a pre-2015-frame printing. */
  collector?: "2015" | "2023" | "off";
  /** The foil-printing ★ (TODO 4.9b, owner 2026-09-29): the collector
   *  line's separator is the ★ instead of the • — a flag, no sheen, free
   *  for every plan (a Foil FINISH prints the ★ too). `true` or absent:
   *  an import sets it for a foil-only printing (`finishes` = ["foil"]). */
  star?: true;
  /** The holofoil security stamp (TODO 4.9c): an ADDITION, opt-in per card.
   *  "auto" draws the oval on a rare or mythic (a new card's default on a
   *  frame with the notch); "oval" / "triangle" always draw the frame's own
   *  stamp (the owner's "Always", or an import following its printing's
   *  `security_stamp`); "none" is the owner's "Never"; absent = a card saved
   *  before the stamp shipped, which keeps its look (cards saved between
   *  4.9b and 4.9c included). Drawn only on a template whose PROFILES entry
   *  declares a `holoStamp` overlay (lib/cards/holo-stamp.ts), never on a
   *  token or an emblem; the save drops it elsewhere (normalizeAnatomy). */
  stamp?: "auto" | "oval" | "triangle" | "none";
  /** The transform icon family (TODO 5.0a, DFC_ICON_FAMILY_VALUES): the
   *  glyph pair a transform card wears and, with it, which BACK body the
   *  card's back face draws on (`arrows` → the ▼-right back; the four
   *  left-icon families → the 2016–22 back; a land back its own, whatever
   *  the family — lib/cards/dfc.ts bodyFor). ONE card-level key, written
   *  only by a transform save (5.1a+): the save drops it on any template
   *  whose profile is not a transform FRONT body (normalizeAnatomy), so no
   *  stored card can carry it until those bodies exist. Absent on a
   *  transform card = `arrows` (owner decision Q5, 2026-10-02). */
  dfcIcon?: DfcIconFamily;
  /** The rules text's alignment (TODO 4.21e): an ADDITION, opt-in per card,
   *  on every kind of card (owner 2026-10-07). "center" sets every line of
   *  the card's plain rules boxes — rules, reminder and flavour; every face
   *  and half alike — centred on its box, as MH2 #123 and TSR #186 print
   *  their halves; absent = left, today's look (the stored key is "center"
   *  or absent — the owner's "Left" removes it). A NEW card starts left, an
   *  import stays left. Drawn on every template with plain rules boxes
   *  (lib/cards/template-layout.ts profileOffersRulesAlign: not the saga's
   *  chapter rows, a walker frame's ability rows or a textless frame); the
   *  save drops it anywhere else (lib/cards/anatomy.ts normalizeAnatomy). */
  rulesAlign?: RulesAlign;
  /** The card's border colour (TODO 4.30, 4.69): an ADDITION, opt-in per
   *  card. "white" draws the printed white border of the core sets up to
   *  Ninth Edition — the white over the frame's black border and the black
   *  keyline round the frame box (lib/cards/white-border.ts); "gold" the
   *  World Championship decks' gold border, the gold over the frame's black
   *  border and no keyline (lib/cards/gold-border.ts); "silver" the
   *  Un-sets' silver border (lib/cards/silver-border.ts — on the 2015 frame
   *  the bottom border stays black); absent = black,
   *  today's look (the stored key is "white", "gold", "silver" or absent — the
   *  owner's "Black" removes it). A NEW card starts black: a coloured
   *  border is a printing choice, not a default; an import follows its
   *  printing's `border_color`. Drawn only on a template whose PROFILES
   *  entry declares that colour (`whiteBorder` / `goldBorder`: the 1997 and
   *  2003 frames; `silverBorder`: those and m15 / m15artifact / m15land); the
   *  save drops it anywhere else (lib/cards/anatomy.ts normalizeAnatomy). */
  border?: CardBorder;
  /** CARDNAME / `~` (TODO 6.2, lib/cards/self-name.ts): absent = they draw
   *  as the card's name (every new card). "literal" = a card stored before
   *  it with a literal `~` / CARDNAME in its text (migration 0142 flags
   *  them): it keeps printing what it printed until its owner switches the
   *  name on (an edit's `frame_anatomy.selfName: "name"` removes the key). */
  selfName?: "literal";
  /** Italic text (`*…*`, lib/cards/text-markup.ts): absent = a span in the
   *  rules areas and the Types words switches its words' style (every new
   *  card). "literal" = a card stored before it whose rules areas or Types
   *  words already held a span (migration 0219 flags them): its stars keep
   *  printing as typed until its owner switches the markup on (an edit's
   *  `frame_anatomy.markup: "italic"` removes the key; the Text step's
   *  note). */
  /** "italic" = a card SAVED by this code whose rules areas or Types words
   *  hold a span (lib/cards/markup-twins.ts withItalicStamp): drawn as an
   *  absent key draws, and migration 0219 — should it reach the database
   *  after the save (the deploy window) — never flags it literal. */
  markup?: "literal" | "italic";
  /** Each part in its own colour (TODO 4.26): an ADDITION, opt-in per card.
   *  `true` draws the SECOND part in its own colour (`back_face.
   *  color_identity`) — split's right half and aftermath's lower half as
   *  that colour's master past a hard seam (FrameProfile.partColorSeam),
   *  the Prepare spell's page as that colour's page (a `partPage` overlay
   *  slot); absent and `false` are today's look, the card's one colour, so
   *  no stored card changes. A NEW card starts on (NEW_CARD_ANATOMY), an
   *  import follows its printing (on); every save drops it on a template
   *  that declares neither (lib/cards/anatomy.ts normalizeAnatomy). */
  partColor?: boolean;
  /** The FIRST part's own frame colour where it is not the card's (TODO
   *  4.26, owner decision M2): a split or aftermath card's `color_identity`
   *  stays the WHOLE card's colours (Fire // Ice is red and blue, gold on
   *  the card page, the filters and the deck stats), and this names the
   *  colour its first half's master paints with `partColor` on (Fire's
   *  red). FrameStyle colour words, as `color_identity`. Absent = the
   *  card's colour paints the first part (every creator card: its picked
   *  colour IS the first part's). Written by an import and the AI paths;
   *  dropped at the save on a frame without a seam (normalizeAnatomy).
   *  Frame data only — never read for behaviour. */
  firstPartColor?: ColorIdentity[];
  /** The frame paints its PLAIN LAND master (`c`) for this gold-keyed card
   *  (TODO 4.11, owner 2026-10-22): a two-colour Zendikar Expedition — a
   *  dual or a fetch land, whose pinline prints its two colours — on a frame
   *  that draws no two-colour pinline yet (FrameProfile.plainLandStandIn).
   *  The card's `color_identity` stays what the import stores (its
   *  "multicolor": the card page, the filters, the decks); the frame draws
   *  and is gated / verified in `c` (lib/cards/part-color.ts
   *  frameGateColors). Written by an import of such a printing (and kept by
   *  an edit and a remix); dropped at the save on a frame that declares no
   *  stand-in (normalizeAnatomy). Frame data only — never read for
   *  behaviour. */
  plainLandMaster?: true;
  /** The borderless nickname plate (TODO 6.3a): an ADDITION, opt-in per
   *  card. `true` prints a card's nickname in the floating title pill and
   *  its own name on the plate hung from the pill (lib/cards/nickname.ts
   *  floatingNicknamePlateArt) — on a frame whose PROFILES entry declares a
   *  floating `nickname` slot (the borderless spell, artifact and land
   *  frames); absent and `false` are today's look there, the card's name in
   *  the pill, so a borderless card stored with a nickname before the plate
   *  never changes. A NEW card starts on where its frame draws it
   *  (anatomyDefaults; the creator's useNicknamePlateFollow), an import of
   *  a flavour-name printing too; every save drops it on any other frame
   *  (normalizeAnatomy). The bordered frames' plate (6.3) has no switch. */
  nicknamePlate?: boolean;
  /** The List's stamp (TODO 4.76): an ADDITION, opt-in per card. `true`
   *  prints the white planeswalker symbol The List prints in the
   *  bottom-left corner of its reprints (on the 1997, 2003 and Future Sight
   *  frames over a black tab cut into the frame's corner; lib/cards/
   *  list-stamp.ts) — on a frame whose PROFILES entry declares `listStamp`,
   *  the front face only, never with the white border. Stored as `true` or
   *  not at all (the creator's form and an edit's patch also say `false`):
   *  a NEW card starts off, an import of a `plst` printing turns it on, a
   *  remix keeps its parent's; every save drops it on a frame that declares
   *  none (normalizeAnatomy). */
  listStamp?: boolean;
  /** The DUNGEON's stone (TODO 4.86, owner decision Q5): one of print's four
   *  tones — "stone" (Lost Mine), "slate" (Mad Mage), "moss" (Tomb),
   *  "amethyst" (Undercity). Frame data, never the card's colour (a dungeon
   *  is colourless): the master the frame paints and the frame_reviews tick
   *  it is gated on are the tone's key (lib/cards/dungeon.ts
   *  DUNGEON_TONE_KEY: stone c, slate u, moss g, amethyst b). Stored only
   *  for a tone other than stone (absent = stone; the creator's form and an
   *  edit's patch also say "stone", never stored), on the dungeon frame
   *  only (normalizeAnatomy drops it elsewhere). */
  dungeonTone?: "stone" | "slate" | "moss" | "amethyst";
};

// ---------------------------------------------------------------------------
// Premium gating (subscriptions).
//
// IP-safe rule: we ONLY ever gate our OWN technology — the rendered finishes
// (foil/etched/showcase are our own shader code) and any ORIGINAL PipGlyph
// frames. WotC-derived frame trade dress (m15/alpha/lotr/avatar/bloomburrow/
// tarkir) is NEVER paywalled — it stays free for everyone.
// ---------------------------------------------------------------------------

// Finishes that require a paid plan. NONE: every finish is free (owner
// decision 2026-07-10; the paid tease is "premium custom frames", tracked in
// PREMIUM_FRAME_TEMPLATES below). Foil and etched are selectable in the
// creator since TODO 6.5 shipped (2026-09-26); showcase is still a disabled
// "Soon" chip (components/creator/panels/effects-panel.tsx). The gating
// plumbing stays wired so adding an entry here re-paywalls instantly.
export const PREMIUM_FINISHES: ReadonlySet<CardFinish> = new Set<CardFinish>();

// Original premium frame templates (none yet). Add ONLY original PipGlyph
// frames here — never WotC trade dress. Wired up so gating is ready the moment
// original premium frames ship.
export const PREMIUM_FRAME_TEMPLATES: ReadonlySet<FrameTemplate> =
  new Set<FrameTemplate>([]);

export function isPremiumFinish(finish: CardFinish | null | undefined): boolean {
  return finish != null && PREMIUM_FINISHES.has(finish);
}

export function isPremiumFrameTemplate(
  template: FrameTemplate | null | undefined,
): boolean {
  return template != null && PREMIUM_FRAME_TEMPLATES.has(template);
}

/** True if a frame style uses any premium (paid) treatment. */
export function frameStyleRequiresPremium(
  frameStyle: FrameStyle | null | undefined,
): boolean {
  if (!frameStyle) return false;
  return (
    isPremiumFinish(frameStyle.finish) ||
    isPremiumFrameTemplate(frameStyle.template)
  );
}

// Roadmap ERAS — border generations not yet converted, shown as disabled "Soon"
// chips in the era tier so users see what's coming. The MSE pack has all three
// (magic-old / magic-new / magic-future); to ship one, convert its frames, add
// the era to FRAME_ERA_VALUES + an ERA_TYPE_FRAME row, and remove it here.
export type ComingSoonEra = { key: string; label: string; hint: string };
// (Future Sight, the last one, shipped as the `future` era: TODO 4.15.)
export const COMING_SOON_ERAS: ComingSoonEra[] = [];

// ---------------------------------------------------------------------------
// Composed types for queries that join cards with related tables.
// ---------------------------------------------------------------------------

export type CardWithOwner = Card & {
  owner: Pick<Profile, "username" | "display_name" | "avatar_url"> | null;
};

// ---------------------------------------------------------------------------
// Comments on public cards (Phase v2)
// ---------------------------------------------------------------------------

export type CardComment = CardCommentRow;
export type CardCommentInsert = CardCommentRowInsert;

export type CardCommentWithAuthor = CardComment & {
  author: Pick<Profile, "username" | "display_name" | "avatar_url"> | null;
};

// ---------------------------------------------------------------------------
// Narrowing helpers — runtime guards so unknown DB rows can be safely used as
// the narrowed Card type. Useful when reading cards via a Supabase client
// configured against the raw Database type (e.g. realtime payloads).
// ---------------------------------------------------------------------------

export function isVisibility(value: unknown): value is Visibility {
  return typeof value === "string" && (VISIBILITY_VALUES as readonly string[]).includes(value);
}

export function isRarity(value: unknown): value is Rarity {
  return typeof value === "string" && (RARITY_VALUES as readonly string[]).includes(value);
}

export function isCardType(value: unknown): value is CardType {
  return typeof value === "string" && (CARD_TYPE_VALUES as readonly string[]).includes(value);
}

export function isColorIdentity(value: unknown): value is ColorIdentity {
  return (
    typeof value === "string" &&
    (COLOR_IDENTITY_VALUES as readonly string[]).includes(value)
  );
}

export type { Json };
