// Shared form-state shapes for the card creator. Extracted from
// components/creator/card-creator-form.tsx so the pure step model
// (lib/creator/steps.ts) can reference `FormValues` without importing the
// client component (which would create a cycle + drag React into the test).

import { fitArtToWindow } from "@/lib/cards/art-fit";
import type {
  ArtPosition,
  CardType,
  ColorIdentity,
  FrameStyle,
  Rarity,
  Visibility,
} from "@/types/card";

// Structured row editors (planeswalker loyalty abilities / saga chapters).
// Strings at the form boundary; runSubmit trims + converts to the
// FaceContent shape and dual-writes a serialized rules_text alongside
// (lib/cards/face-content.ts owns the round-trip).
export type LoyaltyRowFormValues = {
  /** "+1" | "-3" | "0" | "X" | "" — empty = static (unbadged) row. */
  cost: string;
  text: string;
};

export type SagaChapterFormValues = {
  /** Chapter numbers this row covers (1-based; rows may share: "I, II —"). */
  numerals: number[];
  text: string;
  /** The row's chapter marker AS STORED ("II,I", "I,XI"), on a row whose
   *  numbers alone would not give it back — another order, a numeral the
   *  editor has no toggle for (lib/cards/face-content.ts storedMarkerOf).
   *  Kept, and saved, for as long as `numerals` are the marker's; absent on
   *  every ordinary row and on a row added here. */
  marker?: string;
};

// Back-face form values mirror the front-face fields the back face stores.
// Doubles as the Adventure spell's content on Adventure frames. A
// double-faced card's back (TODO 5.2) adds its own COLOUR; its BODY is never
// form state — the submit and the live preview derive it from the kind, the
// back's type and the card's icon family (lib/cards/dfc.ts bodyFor), the
// server re-derives it at every save (lib/cards/dfc-gate.ts).
export type BackFaceFormValues = {
  title: string;
  /** The face's OWN nickname (TODO 6.3b; `back_face.nickname`): "" or
   *  absent = none. Optional so a face written before it — every blank
   *  face of the kinds, a stored back without one — reads as none. */
  nickname?: string;
  cost: string;
  card_type: CardType | "";
  supertype: string;
  /** The face's Types field as typed (TODO 3b.16); null = not edited. */
  printed_types: string | null;
  subtypes_text: string;
  /** Italic text's display twins (migration 0219, lib/creator/
   *  markup-fields.ts): the name / the Subtypes field's text WITH their
   *  `*…*` spans ("" or absent = none). Shown and saved only while they are
   *  still `title` / `subtypes_text` word for word. */
  title_markup?: string;
  subtypes_markup?: string;
  rules_text: string;
  flavor_text: string;
  power: string;
  toughness: string;
  loyalty: string;
  defense: string;
  artist_credit: string;
  art_url: string;
  art_position: ArtPosition;
  /** The back's own frame colour (a double-faced card); empty = the
   *  front's, which the submit sends explicitly. Ignored on an inline
   *  second face. */
  color_identity: ColorIdentity[];
};

export type FormValues = {
  title: string;
  /** The name WITH its `*…*` spans (italic text, migration 0219): the
   *  display twin of `title`, which always holds the plain words — the Name
   *  field is a view of the two (components/creator/markup-fields.tsx).
   *  "" / absent = none; shown and saved only while it strips to `title`. */
  title_markup?: string;
  /** The Subtypes field's text WITH its `*…*` spans — the twin of
   *  `subtypes_text`, as `title_markup` is the name's. */
  subtypes_markup?: string;
  /** The card's nickname (TODO 6.3; cards.nickname): "" = none. Optional
   *  so a values object written before it reads as none. */
  nickname?: string;
  slug: string;
  game_system_id: string;
  cost: string;
  color_identity: ColorIdentity[];
  supertype: string;
  /** The Types field as the maker typed it (TODO 3b.16; cards.printed_types):
   *  the words printed left of the dash. null = the maker has not edited the
   *  field — it shows, and the card prints, the line built from `supertype`
   *  and `card_type`. `supertype` keeps the typed words but the card type's
   *  own (components/creator/types-field.tsx). */
  printed_types: string | null;
  card_type: CardType | "";
  subtypes_text: string;
  tags_text: string;
  rarity: Rarity | "";
  rules_text: string;
  /** Planeswalker loyalty rows — the Text step's editor when the kind is
   *  planeswalker. Empty for every other kind. */
  loyalty_abilities: LoyaltyRowFormValues[];
  /** Saga intro line + chapter rows — the Text step's editor for sagas. */
  saga_intro: string;
  saga_chapters: SagaChapterFormValues[];
  /** The saga CREATURE's second box (TODO 4.5d): the creature's own
   *  abilities, written after the last chapter in the rules text — what the
   *  body draws in its box (lib/cards/saga-creature.ts). Shown and saved on
   *  the saga creature frame only; "" / absent = none. */
  saga_creature_text?: string;
  /** The station frame's tier that carries the power / toughness (TODO
   *  4.27a): an index into the tiers the rules text holds; null = as the
   *  text says (the tier its reminder names, else the last). The tiers
   *  themselves ARE the rules text (lib/creator/station-rows.ts). */
  station_pt_tier?: number | null;
  flavor_text: string;
  power: string;
  toughness: string;
  loyalty: string;
  defense: string;
  artist_credit: string;
  art_url: string;
  art_position: ArtPosition;
  frame_style: FrameStyle;
  visibility: Visibility;
  /** Publish-step "Save as a draft" checkbox (owner decision 2026-09-16):
   *  checked = the card saves PRIVATE and needs only a title; unchecked =
   *  the visibility choice applies and artwork is required. Client-only —
   *  it maps onto `visibility` at submit and never reaches the server. */
  save_as_draft: boolean;
  has_back_face: boolean;
  back_face: BackFaceFormValues;
  source_scryfall_id: string;
  /** Direct set-symbol override (Set icon step): an uploaded image URL OR a
   *  preset Keyrune code. Mutually exclusive — setting one clears the other;
   *  both empty = the default PipGlyph mark. */
  set_icon_url: string;
  set_icon_code: string;
  /** The collector fields (migration 0133, TODO 4.9a; the "Set & collector
   *  info" step): the PRINTED set code ("DMU", upper-cased at submit; a
   *  "Use DMU" suggestion reads the Keyrune code above but never writes
   *  it), the collector number ("107/281", "1") and the printing's
   *  language (one of the 18 codes; "en" by default). Content, so
   *  editable on an existing card; the Scryfall import fills them. */
  set_code: string;
  collector_number: string;
  lang: string;
  /** A deck this card is added to on create (empty = none) — becomes a
   *  custom-only mainboard entry. Create mode only; hidden on edit. */
  deck_id: string;
  /** Design watermark behind the rules text. kind "" = none (default). */
  watermark: WatermarkFormValues;
  /** Subscriber footer mark for this card (Subscriber step). "" = none.
   *  A stored NULL ("use my profile default") opens as that default's
   *  text; an edit sends the field only when it differs from what it
   *  opened with (card-creator-form.tsx), so the NULL survives. */
  footer_text: string;
};

export type WatermarkFormValues = {
  kind: "" | "mana" | "preset" | "custom";
  /** Mana color key (w/u/b/r/g/c) or preset key; unused for custom. */
  key: string;
  /** Uploaded image URL — custom only. */
  url: string;
  /** "large" = the basic-land big-symbol treatment. */
  size: "normal" | "large";
  /** Ink opacity 0.04–0.9; null = the size's default (0.14 / 0.85). */
  opacity: number | null;
};

export const EMPTY_WATERMARK: WatermarkFormValues = {
  kind: "",
  key: "",
  url: "",
  size: "normal",
  opacity: null,
};

// Empty back-face values — used when the user toggles on "has back face" from a
// freshly-created card, or when there's no persisted back face.
export const EMPTY_BACK_FACE: BackFaceFormValues = {
  title: "",
  cost: "",
  card_type: "creature",
  supertype: "",
  printed_types: null,
  subtypes_text: "",
  rules_text: "",
  flavor_text: "",
  power: "",
  toughness: "",
  loyalty: "",
  defense: "",
  artist_credit: "",
  art_url: "",
  art_position: fitArtToWindow(),
  color_identity: [],
};
