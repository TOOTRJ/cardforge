// Pure, React-free model for the KIND-FIRST creator flow: the user picks what
// they're making (a "card kind"), then a frame from every era that can dress
// that kind, then the frame's color.
//
// A kind is a WIZARD-LEVEL concept and is never persisted. Cards keep storing
// `card_type` + `frame_style.template`; `kindFromCard()` re-derives the kind
// on load, so drafts, edit mode, and legacy rows work with no migration and
// there is no second source of truth to fall out of sync.
//
// Standard kinds mirror CardType (minus the legacy "spell"). Layout kinds
// promote the structural M15 layouts (Saga, Adventure, Split, Aftermath,
// Flip) to first-class choices — they change the card's anatomy, so they ARE
// what the user is making. Skins (m15snow/m15devoid) are NOT kinds: a snow
// creature is still a creature; the gallery offers them as variants.
//
// Kept side-effect free + dependency-light so it's unit-testable and shared
// by the form, panels, and import mappers.

import {
  TEMPLATE_SKIN_VARIANTS,
  ERA_TYPE_FRAME,
  FRAME_ERA_LABELS,
  FRAME_ERA_VALUES,
  FRAME_SET_ERA,
  FRAME_TEMPLATE_LABELS,
  FRAME_TEMPLATE_SET,
  FRAME_TEMPLATE_VALUES,
  type CardType,
  type FrameEra,
  type FrameTemplate,
} from "@/types/card";
import { TALL_WALKER_MIN_ROWS, WALKER_ROW_TWINS, walkerRowCount, walkerRowTwinsOf } from "@/lib/cards/walker-row-twins";
import {
  DEFAULT_DFC_ICON,
  DEFAULT_DFC_LOOK,
  DFC_FACE_TYPES,
  DFC_NON_WALKER_FACE_TYPES,
  bodyFor,
  dfcBodyFaceKind,
  dfcBodyOf,
  dfcFaceKindOf,
  isSagaFront,
  type DfcLayout,
  type DfcLook,
} from "@/lib/cards/dfc";
import {
  TOKEN_TYPE_WORDS,
  hasRulesBoxText,
  normalizeFrameTemplate,
  supertypeHasWord,
  withSupertypeWord,
  withoutSupertypeWord,
  type TokenTypeWord,
} from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { profileDrawsKind } from "@/lib/cards/kind-anatomy";
import {
  tokenHeightForText,
  tokenHeightOf,
  tokenTemplate,
} from "@/lib/cards/token-height";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import {
  BASIC_LAND_NAME_BY_KEY,
  basicLandManaKey,
  basicLandNameForColorKey,
  basicSubtypeManaKey,
  hasBasicSupertype,
  isBasicLandTitle,
  type BasicLandFace,
} from "@/lib/cards/watermark";
import { eraForTemplate, isM15Treatment, isTreatmentBody, standardFrameFor } from "@/lib/creator/frame-picker";

// ---------------------------------------------------------------------------
// Kind taxonomy
// ---------------------------------------------------------------------------

export const CARD_KIND_VALUES = [
  // Standard kinds — mirror CardType, minus the legacy "spell".
  "creature",
  "instant",
  "sorcery",
  "artifact",
  "enchantment",
  "land",
  "planeswalker",
  "battle",
  "token",
  // The emblem (TODO 6.23): reached from the token kind's picker, never a
  // chip of its own in the kind picker (KIND_PICKER_KINDS), stored as its
  // own card type.
  "emblem",
  // The dungeon (TODO 4.86, owner decision Q1): a chip of its own, stored as
  // its own card type, on the dungeon frame alone.
  "dungeon",
  // Layout kinds — structural M15 layouts promoted to first-class picks.
  "saga",
  "adventure",
  // The Prepare card (TODO 4.27, Secrets of Strixhaven 2026): a creature
  // and the spell it can cast a copy of while prepared, on ONE frame — the
  // adventure's two parts with the spell's page on the right.
  "prepare",
  // The Omen card (TODO 4.27, Tarkir: Dragonstorm 2025): a creature and the
  // Omen spell it can be cast as, on ONE frame — the Prepare page mirrored,
  // the spell's page on the LEFT.
  "omen",
  // The leveler (TODO 4.5e, Rise of the Eldrazi 2010; the 2015 design): a
  // creature whose text box is three bands — its Level up ability and base
  // P/T, then two LEVEL bands, each with a level range, a P/T and its
  // abilities — on the `m15leveler` frame. Its text is Scryfall's own shape
  // in the one rules text (lib/cards/leveler.ts).
  "leveler",
  // The prototype creature (TODO 4.7; The Brothers' War 2022): an artifact
  // creature with a second cost and P/T it may be cast for, printed in an
  // inset band at the top of its text box in that cost's colour — on the
  // `prototype` frame. Its prototype is a line of the one rules text
  // ("Prototype {1}{W} — 2/2 (…)", Scryfall's shape: lib/cards/prototype.ts).
  "prototype",
  "split",
  "aftermath",
  // The Room (TODO 4.27, Duskmourn 2024): ONE enchantment with two doors —
  // each its own name, cost and text — under one picture, on the landscape
  // `room` frame (the left door the card, the right door its second part).
  "room",
  "flip",
  // The transform double-faced card (TODO 5.1a; its editor and the kind
  // picker's chip 5.2's): two printed faces, one card — the front on a
  // transform FRONT body (`m15dfcfront`, the land front), the back on the
  // body the card's icon family derives (lib/cards/dfc.ts bodyFor).
  "transform",
  // The modal double-faced card (TODO 5.2 names the kind; 5.1b brings its
  // bodies): a chip of the picker that stays dark — kindHasAvailableFrame —
  // until the modal front and back bodies exist and are verified.
  "mdfc",
] as const;
export type CardKind = (typeof CARD_KIND_VALUES)[number];

export type KindDef = {
  label: string;
  /** The card_type written when this kind is chosen. */
  cardType: CardType;
  /** Exact template family for layout kinds; null → standard kind whose
   *  frames come from ERA_TYPE_FRAME per era (+ skins + showcase). */
  layoutTemplates: readonly FrameTemplate[] | null;
  /** The frame paints an intrinsic second face (Adventure's storybook page,
   *  a flip/split/aftermath half) → the wizard force-enables has_back_face.
   *  DERIVED from the frame profile (templatePaintsSecondFace) — never
   *  hand-kept, so it can't drift from what the renderer actually paints. */
  inlineSecondFace: boolean;
  /** Representative template for the kind chip's thumbnail. */
  previewTemplate: FrameTemplate;
};

/** True when the template's profile paints an intrinsic second face drawn
 *  from back-face content (Adventure's storybook page, a flip/split/
 *  aftermath half). The ONE source of truth — steps.ts hasInlineBackFace and
 *  KIND_DEFS.inlineSecondFace both resolve through it. */
export function templatePaintsSecondFace(
  template: FrameTemplate | string | undefined,
): boolean {
  const p = getFrameProfile(normalizeFrameTemplate(template));
  return p.adventure != null || p.secondFace != null;
}

const RAW_KIND_DEFS: Record<CardKind, Omit<KindDef, "inlineSecondFace">> = {
  creature: {
    label: "Creature",
    cardType: "creature",
    layoutTemplates: null,
    previewTemplate: "m15",
  },
  instant: {
    label: "Instant",
    cardType: "instant",
    layoutTemplates: null,
    previewTemplate: "m15",
  },
  sorcery: {
    label: "Sorcery",
    cardType: "sorcery",
    layoutTemplates: null,
    previewTemplate: "m15",
  },
  artifact: {
    label: "Artifact",
    cardType: "artifact",
    layoutTemplates: null,
    previewTemplate: "m15artifact",
  },
  enchantment: {
    label: "Enchantment",
    cardType: "enchantment",
    layoutTemplates: null,
    previewTemplate: "m15",
  },
  land: {
    label: "Land",
    cardType: "land",
    layoutTemplates: null,
    previewTemplate: "m15land",
  },
  planeswalker: {
    label: "Planeswalker",
    cardType: "planeswalker",
    layoutTemplates: null,
    previewTemplate: "m15pw",
  },
  battle: {
    label: "Battle",
    cardType: "battle",
    layoutTemplates: null,
    previewTemplate: "battle",
  },
  token: {
    label: "Token",
    cardType: "token",
    layoutTemplates: null,
    previewTemplate: "m15token",
  },
  emblem: {
    label: "Emblem",
    cardType: "emblem",
    layoutTemplates: null,
    previewTemplate: "emblem",
  },
  // The dungeon (TODO 4.86): like the emblem, the M15 era's one frame
  // (ERA_TYPE_FRAME.m15.dungeon) and nothing else.
  dungeon: {
    label: "Dungeon",
    cardType: "dungeon",
    layoutTemplates: null,
    previewTemplate: "dungeon",
  },
  saga: {
    label: "Saga",
    cardType: "enchantment",
    // …and the double-faced saga front (TODO 5.5 (b)): a saga with a back
    // face of its own, picked on the Card step's Faces row (never the
    // kind's default).
    // …and the saga creature (TODO 4.5d): a saga whose type words say
    // Creature (FIN's "Summon:" cards) — a frame tile its card follows onto
    // (sagaCreatureFrameFor), never the kind's default.
    layoutTemplates: ["saga", "sagadfcfront", "sagacreature"],
    previewTemplate: "saga",
  },
  adventure: {
    label: "Adventure",
    cardType: "creature",
    layoutTemplates: ["adventure"],
    previewTemplate: "adventure",
  },
  prepare: {
    label: "Prepare",
    cardType: "creature",
    layoutTemplates: ["prepare"],
    previewTemplate: "prepare",
  },
  omen: {
    label: "Omen",
    cardType: "creature",
    layoutTemplates: ["omen"],
    previewTemplate: "omen",
  },
  leveler: {
    label: "Leveler",
    cardType: "creature",
    layoutTemplates: ["m15leveler"],
    previewTemplate: "m15leveler",
  },
  prototype: {
    label: "Prototype",
    cardType: "creature",
    layoutTemplates: ["prototype"],
    previewTemplate: "prototype",
  },
  split: {
    label: "Split",
    cardType: "instant",
    layoutTemplates: ["split"],
    previewTemplate: "split",
  },
  aftermath: {
    label: "Aftermath",
    cardType: "sorcery",
    layoutTemplates: ["aftermath"],
    previewTemplate: "aftermath",
  },
  room: {
    label: "Room",
    cardType: "enchantment",
    layoutTemplates: ["room"],
    previewTemplate: "room",
  },
  flip: {
    label: "Flip",
    cardType: "creature",
    layoutTemplates: ["flip"],
    previewTemplate: "flip",
  },
  transform: {
    label: "Transform",
    cardType: "creature",
    // …and the borderless front (TODO 5.7), never the kind's default: a
    // card wears it by its maker's pick or an import.
    layoutTemplates: ["m15dfcfront", "m15dfclandfront", "m15borderlessdfcfront"],
    previewTemplate: "m15dfcfront",
  },
  // The modal double-faced card (TODO 5.1b's bodies; 5.2's editor): the
  // front on a modal FRONT body (`m15mdfcfront`, the land front for a land
  // face), the back on the modal back body its type derives (bodyFor: the
  // housing has no family). The chip lights once a colour is verified on a
  // front body AND the default back body (kindHasAvailableFrame).
  mdfc: {
    label: "Modal double-faced",
    cardType: "creature",
    layoutTemplates: ["m15mdfcfront", "m15mdfclandfront", "m15borderlessmdfcfront"],
    previewTemplate: "m15mdfcfront",
  },
};

export const KIND_DEFS: Record<CardKind, KindDef> = Object.fromEntries(
  (Object.entries(RAW_KIND_DEFS) as [CardKind, Omit<KindDef, "inlineSecondFace">][]).map(
    ([kind, def]) => [
      kind,
      {
        ...def,
        // Standard kinds never paint a second face; layout kinds ask their
        // template's profile (saga's chapter rail is NOT a second face).
        inlineSecondFace: def.layoutTemplates?.[0]
          ? templatePaintsSecondFace(def.layoutTemplates[0])
          : false,
      },
    ],
  ),
) as Record<CardKind, KindDef>;

// ---------------------------------------------------------------------------
// The card types a layout kind's template can draw (TODO 1.21). A layout kind
// writes its own card type (KIND_DEFS[kind].cardType) on a kind change, but a
// real card on that layout may be another type: Virtue of Loyalty WOE #38 is
// an Enchantment adventurer, Commit // Memory AKH #211 an Instant aftermath,
// Beck // Call DGM #123 a Sorcery split card. The import keeps the printed
// type when the template can draw it (importedCardTypeForKind), so the P/T,
// loyalty and watermark gating follow the real card. The kind never changes:
// kindFromCard reads the layout template first, whatever the card type.
//
// Decided from the profiles and the masters (tests/unit/creator/
// layout-kind-card-types.test.ts holds the table to the profiles):
//   • adventure — the master (m15 + the storybook pages) paints no P/T box;
//     the P/T plate is M15's overlay, drawn only when the card type shows
//     P/T, and the cost hides only for a land (the FIN Towns have none). No
//     loyalty or defense slot. So every permanent and spell type draws:
//     Scryfall prints 22 non-creature adventurers (captured 2026-09-28) — 8
//     enchantments (the WOE Virtues), 8 artifacts (Equipment, a Book), 5 FIN
//     Town lands and 1 sorcery (Twice Upon a Time).
//   • flip — the P/T is ink on the cream band, drawn only for a P/T type; the
//     master paints no box. Kamigawa's flips are creatures. WOE's Role tokens
//     ("Token Enchantment — Aura Role") are Scryfall flip cards too, but
//     since TODO 1.23 they import on the TOKEN kind, front Role only (the
//     owner's override of B2 for Roles); a token typed on the flip frame by
//     hand stays drawable.
//   • saga — Saga is an enchantment subtype; the chapter rail replaces the
//     rules box and the profile has no P/T slot (a FIN Summon, "Enchantment
//     Creature — Saga Dragon", stays the enchantment with "Creature" in its
//     supertype: the line prints in that order since TODO 1.20, and its P/T
//     is kept in the row — the body draws none until 4.5c).
//   • split / aftermath — both halves are spells; Scryfall has no split card
//     of another type (the Rooms are split on Scryfall but import as the
//     Room kind, below).
//   • room — every Room is an "Enchantment — Room" (63 printings, Scryfall
//     2026-12-02): the enchantment alone; the frame draws no P/T, loyalty or
//     defense slot.
// ---------------------------------------------------------------------------

type LayoutKind = "saga" | "adventure" | "prepare" | "omen" | "leveler" | "prototype" | "split" | "aftermath" | "room" | "flip" | "transform" | "mdfc";

export { DFC_FACE_TYPES };

export const LAYOUT_KIND_CARD_TYPES: Readonly<Record<LayoutKind, readonly CardType[]>> = {
  saga: ["enchantment"],
  adventure: ["creature", "enchantment", "artifact", "land", "instant", "sorcery"],
  // Every printed Prepare card is a creature (124 printings, Scryfall
  // 2026-10-21) — and its reminder says "this creature": the creature alone
  // (3b.14 may open more).
  prepare: ["creature"],
  // Every printed Omen card is a creature (37 printings, Scryfall
  // 2026-12-02: every one a Dragon) — and its Omen spell shuffles "this
  // card" back: the creature alone.
  omen: ["creature"],
  //   • leveler — every printed leveler but one playtest land (MB2 #620,
  //     which imports as the land it is) is a creature (62 printings,
  //     Scryfall 2026-12-04): the creature alone; its P/Ts are its point.
  leveler: ["creature"],
  //   • prototype — every printed prototype is an artifact creature (49
  //     printings, Scryfall 2026-12-04): the creature alone; its two P/Ts
  //     are its point.
  prototype: ["creature"],
  split: ["instant", "sorcery"],
  aftermath: ["instant", "sorcery"],
  room: ["enchantment"],
  flip: ["creature", "enchantment", "token"],
  // The transform front (TODO 5.1a; design §4): every permanent and spell
  // type a 2015-frame transform printed — creatures, artifacts (LCI #60),
  // enchantments (XLN #22, the VOW auras), lands (INR #287 on the land
  // front), instants and sorceries. A planeswalker face (Garruk Relentless,
  // Arlinn Kord) is a double-faced face type since TODO 5.13a but wears only
  // a walker body, which is no layout template of the kind (the editor
  // reaches it by the face type, 5.13d — TEMPLATE_KIND): the kind's own
  // templates have no loyalty slot, so it is not listed here (the import's
  // and the registry's reading are 5.13e's).
  // Sagas and battles are their own bodies (5.5).
  transform: DFC_NON_WALKER_FACE_TYPES,
  // The modal front (5.2 names it, 5.1b draws it): the same six — ZNR's
  // spell // land, KHM's and STX's creatures and artifacts.
  mdfc: DFC_NON_WALKER_FACE_TYPES,
};

/**
 * The card types a HAND-MADE card of a layout kind picks from on the
 * Identity step (TODO 3b.14), in the chips' order; null when the kind offers
 * no choice (its own card type is the only one). The adventure takes every
 * type its template draws (LAYOUT_KIND_CARD_TYPES — a WOE Virtue is an
 * Enchantment, a FIN Town a Land, Twice Upon a Time a Sorcery); the flip its
 * creature and enchantment — not the token, which is the token kind's own
 * word (a Role imports on the token kind, TODO 1.23). The Prepare kind stays
 * a creature: every printing is one and its reminder says "this creature".
 * The kind never changes with the pick — kindFromCard reads the layout
 * template first — so the server's gates (the kind gate, the verification
 * gate) judge the card exactly as they judge an import of that type.
 */
export function layoutKindTypeChoices(kind: CardKind): readonly CardType[] | null {
  if (kind === "adventure") return LAYOUT_KIND_CARD_TYPES.adventure;
  if (kind === "flip") return LAYOUT_KIND_CARD_TYPES.flip.filter((type) => type !== "token");
  return null;
}

/** The card type an import writes for its kind (TODO 1.21): a layout kind
 *  keeps the printed card type when its template can draw it
 *  (LAYOUT_KIND_CARD_TYPES), else its own; a standard kind is its own card
 *  type. */
export function importedCardTypeForKind(
  kind: CardKind,
  patchCardType: CardType | null | undefined,
): CardType {
  const own = KIND_DEFS[kind].cardType;
  if (!patchCardType || !KIND_DEFS[kind].layoutTemplates) return own;
  const drawable = LAYOUT_KIND_CARD_TYPES[kind as LayoutKind] ?? [];
  return drawable.includes(patchCardType) ? patchCardType : own;
}

// Reverse map: layout template → its kind (saga → saga, adventure →
// adventure, …). Skins and standards are deliberately absent — they resolve
// through the card_type branch of kindFromCard.
// A layout template's skin (the Prepare frame's extended-art dress, TODO
// 4.27b: TEMPLATE_SKIN_VARIANTS.prepare) is that kind's too.
// …and the WALKER front bodies (TODO 5.13d: `m15pwdfcfront`,
// `m15pwmdfcfront`) their double-faced kind's — a card on one IS a Transform
// / Modal card whose front face is a planeswalker. They are not the kinds'
// layout templates (no gallery tile, never a kind's default or stand-in, no
// AI frame, no import landing until 5.13e): the Card step's Front face row
// reaches them by the face type (dfcFrontBodyFor).
const TEMPLATE_KIND: ReadonlyMap<FrameTemplate, CardKind> = new Map([
  ...(Object.entries(KIND_DEFS) as [CardKind, KindDef][]).flatMap(([kind, def]) =>
    (def.layoutTemplates ?? []).flatMap((t) => [t, ...(TEMPLATE_SKIN_VARIANTS[t] ?? [])].map((u) => [u, kind] as const)),
  ),
  ...FRAME_TEMPLATE_VALUES.flatMap((t) => {
    const body = dfcBodyOf(t);
    if (body?.role !== "front" || !body.walker) return [];
    return [[t, (body.layout === "modal" ? "mdfc" : "transform") as CardKind] as const];
  }),
]);

/** The Variations skins of the layout kinds' frames (TODO 4.27b: the
 *  extended-art Prepare dress, TEMPLATE_SKIN_VARIANTS.prepare). */
const LAYOUT_SKINS: ReadonlySet<FrameTemplate> = new Set(
  (Object.values(KIND_DEFS) as KindDef[]).flatMap((def) =>
    (def.layoutTemplates ?? []).flatMap((t) => TEMPLATE_SKIN_VARIANTS[t] ?? []),
  ),
);

/** True for a layout template's Variations skin (the extended-art Prepare
 *  dress, TODO 4.27b). Such a skin is a PICK — the Variations section, an
 *  exact import, a fill or remix that keeps it — and never a default or a
 *  stand-in: firstAvailableFrame and resolvePublishedFrame's stand-in
 *  search pass over it, so a skin ticked in a colour the layout's own frame
 *  isn't never becomes the kind's frame by itself. */
export function isLayoutSkin(template: FrameTemplate | string | null | undefined): boolean {
  return Boolean(template) && LAYOUT_SKINS.has(template as FrameTemplate);
}

/** Derive the kind from persisted/form state. The template wins (a saga
 *  frame IS the saga kind, whatever card_type says); otherwise card_type
 *  maps 1:1. Legacy "spell" displays as sorcery WITHOUT rewriting the stored
 *  card_type — writes only happen on an explicit kind change. */
export function kindFromCard(
  cardType: CardType | "" | null | undefined,
  template: FrameTemplate | string | null | undefined,
): CardKind {
  const byTemplate = TEMPLATE_KIND.get(normalizeFrameTemplate(template));
  if (byTemplate) return byTemplate;
  const ct = (cardType || "creature") as CardType;
  return ct === "spell" ? "sorcery" : (ct as CardKind);
}

// ---------------------------------------------------------------------------
// Frame gallery — every frame that can dress a kind, across all eras
// ---------------------------------------------------------------------------

/** The 7-color PNG contract every template ships (frame-layer.tsx maps a
 *  ColorIdentity[] onto one of these via pickFrameColorKey). A template may
 *  ship an extra type-dressed master too — agclassic's colourless artifact
 *  card "a" (frameMasterKey) — which is not a colour and has no chip. */
export const FRAME_COLOR_KEYS = ["w", "u", "b", "r", "g", "c", "m"] as const;
export type FrameColorKey = (typeof FRAME_COLOR_KEYS)[number];

export type FrameChoice = {
  template: FrameTemplate;
  /** Groups/labels the gallery section this frame renders under. */
  era: FrameEra;
  group: "standard" | "skin" | "layout" | "showcase";
  /** Color keys the verification gate has published for this template.
   *  Empty → render the tile disabled with a Soon badge. */
  availableColorKeys: FrameColorKey[];
};

const SHOWCASE_TEMPLATES: readonly FrameTemplate[] =
  FRAME_TEMPLATE_VALUES.filter(
    (t) => FRAME_SET_ERA[FRAME_TEMPLATE_SET[t]] === "showcase",
  );

// ---------------------------------------------------------------------------
// The emblem (TODO 6.23 + 4.52). CR 114: an emblem is its own object — no
// colour, mana cost, types, rarity or stats — and every printed one sits on
// the emblem frame. So the emblem kind wears the emblem frame and nothing
// else (no other era, skin or showcase), and the emblem frame dresses
// nothing else: its trade dress (TREATMENT_KINDS, below) names the emblem
// alone and the emblem is an EXCLUSIVE kind, so templateRefusesKind refuses
// both ways, and the server's kind gate does too.
// ---------------------------------------------------------------------------

/** The kinds the Card step's kind picker lists as chips. The emblem is not
 *  one of them (owner 2026-09-29): the token kind's picker offers it. The
 *  two double-faced kinds (TODO 5.2) are chips that kindHasAvailableFrame
 *  keeps dark until a FRONT body and the DEFAULT back body are each
 *  verified in a colour — the Transform chip after the owner's ticks (5.3),
 *  the Modal chip after 5.1b's bodies exist and are ticked. */
export const KIND_PICKER_KINDS: readonly CardKind[] = CARD_KIND_VALUES.filter(
  (kind) => kind !== "emblem",
);

/** The kind-picker chip that stands for `kind`: an emblem sits under Token. */
export function kindPickerChip(kind: CardKind): CardKind {
  return kind === "emblem" ? "token" : kind;
}

/** The token and emblem kinds hide the rarity chips (owner 2026-09-29): a
 *  token prints a black set symbol and a T, an emblem an E (4.9), never a
 *  rarity — nor does a dungeon (TODO 4.86: no rarity, no set symbol). A new
 *  one (and a remix) saves as common; a stored one keeps its rarity. */
export function kindHidesRarity(kind: CardKind): boolean {
  return kind === "token" || kind === "emblem" || kind === "dungeon";
}

/** What a card becomes on entering the emblem kind (TODO 6.23): an emblem
 *  has no colour (the frame is silver whatever the walker's colour), cost,
 *  supertype, stats or rarity (common, the chips hidden). Its optional
 *  subtype ("Emblem — Kaito") starts off (owner 2026-09-29): a token's
 *  "Soldier" would print "Emblem — Soldier". The name, rules, art and set
 *  icon stay. */
export const EMBLEM_ENTRY_VALUES = {
  color_identity: ["colorless"],
  cost: "",
  supertype: "",
  subtypes_text: "",
  power: "",
  toughness: "",
  loyalty: "",
  defense: "",
  rarity: "common",
} as const;

/** What a card becomes on entering the dungeon kind (TODO 4.86): a dungeon
 *  has no colour (its stone's tone is frame data, FrameStyle.dungeonTone),
 *  cost, supertype, subtype printed, stats or rarity (CR 202.1b, 309; common,
 *  the chips hidden). The name, rules, art and artist stay; the rules text
 *  is its rooms (lib/cards/dungeon.ts). */
export const DUNGEON_ENTRY_VALUES = {
  color_identity: ["colorless"],
  cost: "",
  supertype: "",
  subtypes_text: "",
  power: "",
  toughness: "",
  loyalty: "",
  defense: "",
  rarity: "common",
  // (A deck picked stays: a dungeon joins it with the deck's dungeons —
  // TODO 4.86 PR 5.)
} as const;

/**
 * The title a card keeps on entering the emblem kind (TODO 6.23): an emblem
 * is named after its planeswalker, so a token's name that only restates its
 * subtypes — the one the token's name-follow wrote (`lastAuto`), or any
 * title equal to its subtypes' name ("Soldier", an import's, one typed to
 * match), case and spacing aside — would stay behind as a stale "Soldier"
 * over the emblem once its subtypes clear (owner evidence 2026-09-29). It
 * goes (""), and the Identity step asks for the walker's name; any other
 * name stays.
 */
export function titleEnteringEmblem(input: {
  title: string;
  subtypes: readonly string[];
  lastAuto: string | null;
}): string {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const title = norm(input.title);
  if (!title) return input.title;
  if (input.lastAuto !== null && input.title === input.lastAuto) return "";
  const subtypeName = norm(tokenNameFromSubtypes(input.subtypes));
  return subtypeName && title === subtypeName ? "" : input.title;
}

/** The colour key a kind's frame is resolved in (the creator's kind change):
 *  an emblem's frame is silver whatever the card's colour (CR 114), so the
 *  emblem kind resolves in `c` — entering it from a red token is no "isn't
 *  available in red" colour switch. Every other kind keeps the card's. */
export function frameColorKeyForKind(kind: CardKind, colorKey: FrameColorKey): FrameColorKey {
  // (A dungeon too, TODO 4.86: colourless — its stone is its tone's, which
  // the Card step's tone row picks; stone is `c`.)
  return kind === "emblem" || kind === "dungeon" ? "c" : colorKey;
}

// ---------------------------------------------------------------------------
// The kind gate (TODO 4.5.0): which kinds a template may dress. Two rules,
// and either refuses:
//
//  1. CAPABILITY — "the body draws what the kind needs"
//     (lib/cards/kind-anatomy.ts profileDrawsKind, read from the profile's
//     fields): on the showcase treatments and the Borderless skins, a
//     planeswalker needs the loyalty shield and the ability rows, a battle
//     the defense shield on the landscape card, a creature the P/T, a saga
//     the chapter rail, an adventure / split / aftermath / flip card its
//     page or second face. So the Zendikar Rising hedron (`fullart`), the
//     textless and extended-art frames (full-art research 2026-09-26, TODO
//     0.26) and the IP showcases — the Ring and Scroll (LTR), Avatar,
//     Bloomburrow woodland and anime, the three Tarkir frames (TODO 4.5a) —
//     which print P/T only, refuse planeswalkers, battles and every layout
//     kind, and a showcase added without the anatomy can't offer them
//     either. A treatment's walker is a NEW body template (TODO 4.5b:
//     `tarkirghostfirepw`, `extendedartpw`), never the anatomy added to the
//     template it has — that would re-dress every stored card of that kind
//     on it at its next bake (tests/unit/cards/kind-capability-baseline
//     .test.ts). A Ghostfire walker printing imports onto m15pw (`nearest`);
//     Anime walkers stay refused (owner decision 2026-09-29).
//     Border-era standards and layout templates are NOT judged: an off-kind
//     legacy card (an artifact on the plain m15 frame, a creature on the
//     saga frame) stays savable, and their galleries come from
//     ERA_TYPE_FRAME / the skins / a kind's layoutTemplates anyway.
//
//  2. TRADE DRESS — TREATMENT_KINDS: what a capability can't say, because
//     the body COULD draw the kind but the print is one kind's dress:
//       • real expeditions and full-art basics are land dress;
//       • the Nyx constellation frame is enchantment dress — which an
//         Enchantment Creature borrows (the Theros Beyond Death gods, owner
//         decision A3 2026-09-29; BORROWED_SHOWCASES below);
//       • the borderless M15 frame (4.32) is a SKIN of the M15 standard and
//         of the M15 artifact frame, so the gallery only offers it where
//         those are — but it is new (no legacy card sits on it), so the
//         server refuses it on any other kind: CC's pack has no token frame
//         (4.37). The artifact dress also serves an Artifact Creature,
//         borrowed like m15artifact (1.7). Its land (4.34) is a skin of the
//         M15 land frame and dresses the Land kind only;
//       • the borderless planeswalkers (4.33) are skins of m15pw, for
//         planeswalkers only;
//       • the emblem frame dresses the emblem alone, and the emblem is an
//         EXCLUSIVE kind: it wears only a template whose dress names it.
//     No row: the capability rule alone on a showcase, M15-treatment or
//     Borderless body, no refusal anywhere else.
//
// `basicOnly` (BASIC_ONLY_TEMPLATES, below) stays its own per-card check:
// the Land kind covers basics and nonbasics alike, so no kind rule can tell
// them apart. The full-art basics' land dress is here all the same.
// ---------------------------------------------------------------------------

/** The kinds a template's trade dress lets it dress (the capability rule
 *  still applies on top on a showcase, M15-treatment or Borderless body). */
const TREATMENT_KINDS: Partial<Record<FrameTemplate, readonly CardKind[]>> = {
  expeditionland: ["land"],
  // The 2015 Expeditions (TODO 4.11 wave 1): lands only, as the 2020 look.
  expeditionlandbfz: ["land"],
  m15fullartland: ["land"],
  fullartland: ["land"],
  // The older full-art basic designs (TODO 4.40 / 4.41): basics only too.
  m15fullartlandzen: ["land"],
  m15fullartlandsnc: ["land"],
  m15fullartlandthb: ["land"],
  // …and the Universes Beyond one (TODO 4.25 / 4.39).
  m15fullartlandub: ["land"],
  m15textlessland: ["land"],
  // The borderless textless frame (TODO 4.37) is new — no stored card sits
  // on it — and dresses the spells its prints are: creatures (TRK #1701–1706,
  // TLA #359–362), artifacts (MSH #385, SPM #242) and the kinds the M15
  // standard dresses beside them. Never a land: Scryfall's one borderless
  // textless nonbasic land (SLD #806) is a design of its own, and a
  // borderless textless basic is the full-art basics' (1.18).
  m15borderlesstextless: ["creature", "instant", "sorcery", "enchantment", "artifact"],
  // The source-material frame (TODO 4.36) is new — no stored card sits on
  // it — and dresses what its 247 prints are: creatures, instants,
  // sorceries, enchantments, artifacts and nonbasic lands (TLE #56–61, FCA
  // #64, PZA #20) — never a walker, saga, battle, token or emblem (none
  // prints it; its body draws no loyalty, chapters or defense anyway).
  sourcematerial: ["creature", "instant", "sorcery", "enchantment", "artifact", "land"],
  // The Tarkir: Dragonstorm clan showcase (TODO 4.36 part B) is new — no
  // stored card sits on it — and dresses what its 50 prints are (TDM
  // #327–376): creatures, instants, sorceries, enchantments and artifacts.
  // Never a land (none prints it), a walker, saga, battle, token or emblem.
  tdmclan: ["creature", "instant", "sorcery", "enchantment", "artifact"],
  // The extended-art frame and its land dress (TODO 4.7, owner Round 63
  // 2026-10-14): a land on extended art prints the pack's LAND frames
  // (FDN #487, NEO #501–505), so the land kind wears `extendedartland`
  // alone and the spell frame every other kind its body draws. A land
  // stored on `extendedart` before the split keeps its frame and stays
  // editable (frameKindUpdateGateError's legacy pin).
  extendedart: ["creature", "instant", "sorcery", "enchantment", "artifact", "token"],
  extendedartland: ["land"],
  // The Universes Beyond extended-art frames (TODO 4.25) are new — no
  // stored card sits on them — and split by kind the same way: the land
  // frame for the land kind, the spell frame for every other kind its body
  // draws but the token (no Universes Beyond token prints extended art).
  extendedartub: ["creature", "instant", "sorcery", "enchantment", "artifact"],
  extendedartubland: ["land"],
  // …and its Vehicle (the 4.25 follow-up's extended-art leftover), new too:
  // an artifact whose subtype says Vehicle (SUBTYPE_DRESSES).
  extendedartubvehicle: ["artifact"],
  // …and the regular extended-art Vehicle (TODO 4.5f), new too: an artifact
  // whose subtype says Vehicle (SUBTYPE_DRESSES).
  extendedartvehicle: ["artifact"],
  // …and the extended-art planeswalker (TODO 4.5b b2), new too — no stored
  // card sits on it — the planeswalker kind's alone, as the m15pw it
  // re-dresses: a NEW body template, never the walker anatomy added to
  // `extendedart` (which keeps refusing a walker).
  extendedartpw: ["planeswalker"],
  // Extended art in the Nyx and snow dresses (TODO 4.72) are new — no stored
  // card sits on them. The Nyx dress dresses the kinds an enchantment can be,
  // as m15nyx does (ENCHANTMENT_DRESSES, below, is the per-card half: the
  // type words must say Enchantment; a creature and an artifact borrow it,
  // BORROWED_TREATMENTS). The snow dress the kinds m15snow re-dresses (a
  // skin of m15: creature, instant, sorcery, enchantment) — print's are
  // creatures, instants and sorceries (KHM #340–362); its land dress is not
  // built (one printing, KHM #371).
  extendedartnyx: ["creature", "enchantment", "artifact"],
  extendedartsnow: ["creature", "instant", "sorcery", "enchantment"],
  // The MKM dossier showcase (TODO 4.11 wave 2) is new — no stored card sits
  // on it. Print dresses creatures alone (MKM #336–389, #433), and the pack
  // draws no land frame: its pair masters are a SPELL frame's split, which a
  // land never wears (twoColorFits). So every kind its body draws but the
  // land.
  dossier: ["creature", "instant", "sorcery", "enchantment", "artifact", "token"],
  // The Doctor Who TARDIS showcase (TODO 4.11 wave 2) is new — no stored card
  // sits on it. Print dresses creatures and one artifact Vehicle (WHO
  // #535–564), and the pack's Land frame and crown 404: no land master, and
  // its pair masters are a SPELL frame's split, which a land never wears. So
  // every kind its body draws but the land.
  tardis: ["creature", "instant", "sorcery", "enchantment", "artifact", "token"],
  // The Ravnica City showcase (TODO 4.61) is new — no stored card sits on
  // it. Print dresses legendary creatures alone (MUL, MOM #303, MAT #90 /
  // #219, MKM #317–323), and the pack draws no land frame: its pair masters
  // are a SPELL frame's split, which a land never wears. So every kind its
  // body draws but the land, as the dossier.
  ravnicacity: ["creature", "instant", "sorcery", "enchantment", "artifact", "token"],
  // (The OTJ Breaking News showcase, TODO 4.11 wave 2, has NO row, on
  // purpose — the capability rule alone, as the scroll and the sourcebook:
  // OTP #1–65 print it on instants, sorceries, enchantments, artifacts — a
  // legend, a Vehicle with the pack's P/T box — and a land (the pack's land
  // master), and its dress is the card's colour, never a type word, so a
  // creature wears it as the Vehicle does, on the same box: no borrowed
  // word, as Nyx and Enchanting Tales write. No print has a creature on it.)
  // The Innistrad: Double Feature frame (TODO 5.9, one-faced) is new — no
  // stored card sits on it — and is two bodies, as the Universes Beyond
  // frames are: the spell frame for every kind DBL prints on it but the land
  // (creatures, instants, sorceries, enchantments and artifacts — every
  // artifact on the pack's artifact master, artifactMasterKeys), the land
  // frame for lands. DBL prints no token (nor a token frame in the pack).
  doublefeature: ["creature", "instant", "sorcery", "enchantment", "artifact"],
  doublefeatureland: ["land"],
  // The Modern Horizons 2 sketch showcase (TODO 4.67) is new — no stored card
  // sits on it — and is two bodies, as the Universes Beyond frames are: the
  // spell frame for the creatures, instants, sorceries and enchantments MH2
  // #327–380 print on it, the artifact dress for an artifact (the artifact
  // frame's field under the colour's bars: #328, #341, #362, #379) — which an
  // Artifact Creature borrows (BORROWED_SHOWCASES, below: #328, #341, #360,
  // #364). The pack draws no land frame (and no land prints it: Urza's Saga
  // is a saga) and no token.
  mh2sketch: ["creature", "instant", "sorcery", "enchantment"],
  mh2sketchartifact: ["artifact", "creature"],
  // …and its two layout skins (TODO 4.67's follow-ups): the Aftermath and
  // Saga kinds' alone, as the layout frames they re-dress.
  mh2sketchaftermath: ["aftermath"],
  mh2sketchsaga: ["saga"],
  mh2sketchpw: ["planeswalker"],
  // The Tarkir ghostfire walker bodies (TODO 4.5b b3) are new — no stored
  // card sits on them — and the planeswalker kind's alone: the ghostfire
  // treatment's walker (TREATMENT_KIND_BODIES), its two heights row twins.
  tarkirghostfirepw: ["planeswalker"],
  tarkirghostfirepwtall: ["planeswalker"],
  // The split frame's fuse dress (TODO 4.7's fuse) is new — no stored card
  // sits on it — and the Split kind's alone, as the split frame it
  // re-dresses.
  fuse: ["split"],
  m15borderless:["creature", "instant", "sorcery", "enchantment", "artifact"],
  m15borderlessartifact: ["artifact", "creature"],
  // The light box (TODO 4.37) dresses what its dark twin dresses: a new
  // template, no stored card sits on it.
  m15borderlesslight: ["creature", "instant", "sorcery", "enchantment", "artifact"],
  m15borderlessland: ["land"],
  m15borderlesspw: ["planeswalker"],
  m15borderlesspwtall: ["planeswalker"],
  // The bordered walker's tall box (TODO 4.7's tall walker) is new — no
  // stored card sits on it — and the planeswalker kind's alone, as m15pw.
  m15pwtall: ["planeswalker"],
  nyx: ["enchantment", "creature"],
  // The Wilds of Eldraine Enchanting Tales showcase (TODO 4.11 wave 2) is
  // enchantment dress like the constellation frame: WOT #1–63 are all
  // enchantments (Auras and a Kindred Enchantment among them), and an
  // Enchantment Creature borrows it (BORROWED_SHOWCASES, below: only one
  // whose words say Enchantment) — Card Conjurer's pack draws the P/T
  // plates for one; no print has one.
  enchantingtales: ["enchantment", "creature"],
  emblem: ["emblem"],
  // The dungeon frame (TODO 4.86) dresses the dungeon alone, and the
  // dungeon wears it alone (EXCLUSIVE_KINDS).
  dungeon: ["dungeon"],
  // The Vehicle frame (TODO 4.5c) is new — no legacy card sits on it — and
  // dresses an artifact whose subtype says Vehicle (SUBTYPE_DRESSES, below,
  // is the per-card half: the Artifact kind covers every artifact).
  m15vehicle: ["artifact"],
  // The mutate frame (TODO 4.7's mutate) is new — no stored card sits on it
  // — and dresses a creature: every printed mutate card is one (lib/creator/
  // mutate-follow.ts is the per-card half — a new creature follows its
  // Mutate line onto it; a creature without one may still wear it, its band
  // left empty, owner answer 4).
  m15mutate: ["creature"],
  // The Nyx dress (TODO 4.7) is new too, and dresses the kinds an
  // enchantment can be: the Enchantment kind itself, an Enchantment Creature
  // and an Enchantment Artifact (ENCHANTMENT_DRESSES, below, is the per-card
  // half: the type words must say Enchantment).
  m15nyx: ["creature", "enchantment", "artifact"],
  // …and the full-art token's Nyx dress (TODO 4.51), new too: the token
  // kind's alone (ENCHANTMENT_DRESSES: the words must say Enchantment).
  m20tokennyx: ["token"],
  m20tokennyxtext: ["token"],
  m20tokennyxtall: ["token"],
  m20tokenartifactnyx: ["token"],
  m20tokenartifactnyxtext: ["token"],
  m20tokenartifactnyxtall: ["token"],
  // The token frames newer than the 2014–19 arch's own pair (m15token /
  // m15tokenartifact, the legacy frames a card of another type may sit on
  // — never judged): the arch's text and tall boxes (TODO 4.49 (b), 4.55)
  // and the M20+ full-art design (4.48 / 4.50) dress the token kind alone.
  // Their "token" sits in the m15 set, so no capability rule judges them,
  // and without a row a planeswalker or a land saved on one. (0129 moved
  // stored cards WITH TEXT of any type but a land onto the text boxes —
  // production's public ones were all tokens; an edit of one that keeps
  // its frame stays editable, frameKindUpdateGateError's legacy pin.)
  m15tokentext: ["token"],
  m15tokenartifacttext: ["token"],
  m15tokentall: ["token"],
  m15tokenartifacttall: ["token"],
  m20token: ["token"],
  m20tokentext: ["token"],
  m20tokentall: ["token"],
  m20tokenartifact: ["token"],
  m20tokenartifacttext: ["token"],
  m20tokenartifacttall: ["token"],
  // The station frame (TODO 4.27a), new as well: an artifact whose subtype
  // says Spacecraft, a land whose subtype says Planet (SUBTYPE_DRESSES).
  m15station: ["artifact"],
  m15stationland: ["land"],
  // …and the Spacecraft's extended-art and borderless dresses (TODO 4.27a
  // step 2): artifacts too, and only a Spacecraft (SUBTYPE_DRESSES).
  extendedartstation: ["artifact"],
  m15borderlessstation: ["artifact"],
  // The Universes Beyond frames (TODO 4.25) are new — no legacy card sits
  // on them — and are skins of the M15 standard, the artifact frame and the
  // land frame, as the borderless three are: the spell frame for the kinds
  // m15 dresses, the artifact one for an artifact (an Artifact Creature
  // borrows it, 1.7), the land one for lands. Print restricts nothing more:
  // any card of the kind may wear the look.
  m15ub: ["creature", "instant", "sorcery", "enchantment"],
  m15ubartifact: ["artifact", "creature"],
  m15ubland: ["land"],
  // …and its Vehicle (TODO 4.25 follow-up), new too: an artifact whose
  // subtype says Vehicle (SUBTYPE_DRESSES), as the Vehicle frame it dresses.
  m15ubvehicle: ["artifact"],
  // The 1997 frame's reprint look (TODO 4.10e) is new — no stored card sits
  // on it — and a skin of the Retro standard and land frame: the kinds the
  // 1997 standard dresses (an artifact on the spell frame, its `a` master),
  // lands on the land frame. No token, planeswalker or layout kind (4.10g).
  retroreprint: ["creature", "instant", "sorcery", "enchantment", "artifact"],
  retrolandreprint: ["land"],
  // The Prepare frame (TODO 4.27) is new — no stored card sits on it — and
  // is the Prepare kind's alone, as the Prepare kind wears it alone
  // (EXCLUSIVE_KINDS): the adventure frame never dresses a Prepare card and
  // the Prepare frame never an adventure, though both draw the same
  // `adventure` page anatomy.
  prepare: ["prepare"],
  // The Omen frame (TODO 4.27) is new too, and the Omen kind's alone, as the
  // Omen kind wears it alone (EXCLUSIVE_KINDS): neither the adventure nor
  // the Prepare frame dresses an Omen card, and the Omen frame neither of
  // theirs, though all three draw the same `adventure` page anatomy.
  omen: ["omen"],
  // The saga creature (TODO 4.5d) is new — no stored card sits on it — and
  // the Saga kind's alone; SAGA_CREATURE_DRESS (below) is the per-card half:
  // the type words must say Creature.
  sagacreature: ["saga"],
  // The textured saga (TODO 4.5d) is new as well — no stored card sits on
  // it — and the Saga kind's alone, as the saga frame it re-dresses.
  saganyx: ["saga"],
  // …and its extended-art dress (TODO 4.27b), the Prepare kind's alone too.
  extendedartprepare: ["prepare"],
  // The Room frame (TODO 4.27) is new — no stored card sits on it — and the
  // Room kind's alone, as the Room kind wears it alone (EXCLUSIVE_KINDS):
  // the split frame never dresses a Room and the Room frame never a split
  // card, though both are two landscape halves.
  room: ["room"],
  // …and its borderless dress (TODO 4.27, Room PR 2b): new as well, the
  // Room kind's alone, as the Room frame it re-dresses.
  m15borderlessroom: ["room"],
  // The Class and Case frames (TODO 4.5e) are new — no stored card sits on
  // them — and the Enchantment kind's alone: every printed Class and Case is
  // "Enchantment — Class" / "Enchantment — Case" (100 of 100 printings,
  // Scryfall 2026-12-04); SUBTYPE_DRESSES (below) is the per-card half: the
  // subtypes must say Class / Case.
  class: ["enchantment"],
  case: ["enchantment"],
  // …and their textured (starfield) looks (TODO 4.5e PR 3), the same.
  classnyx: ["enchantment"],
  casenyx: ["enchantment"],
  // The leveler frame (TODO 4.5e) is new — no stored card sits on it — and
  // the Leveler kind's alone, as the Leveler kind wears it alone
  // (EXCLUSIVE_KINDS): no creature borrows its bands, no leveler another
  // frame's box.
  m15leveler: ["leveler"],
  // The Prototype frame (TODO 4.7) is new — no stored card sits on it — and
  // the Prototype kind's alone, as the kind wears it alone (EXCLUSIVE_KINDS):
  // no creature borrows its band, no prototype another frame's box.
  prototype: ["prototype"],
};

/** The extended-art frame's land dress (TODO 4.7, owner Round 63): the one
 *  treatment split by kind after cards were made on it. A LAND asked onto
 *  `extendedart` — a stored land's own-card remix, an AI request by name —
 *  means `extendedartland`, and any other kind asked onto the land dress
 *  means `extendedart`; every other template is itself. */
export function extendedArtDressFor(kind: CardKind, template: FrameTemplate): FrameTemplate {
  if (template === "extendedart" && kind === "land") return "extendedartland";
  if (template === "extendedartland" && kind !== "land") return "extendedart";
  // …and its Universes Beyond dress (TODO 4.25), split the same way.
  if (template === "extendedartub" && kind === "land") return "extendedartubland";
  if (template === "extendedartubland" && kind !== "land") return "extendedartub";
  return template;
}

/** Kinds that wear ONLY a template whose trade dress names them. */
const EXCLUSIVE_KINDS: ReadonlySet<CardKind> = new Set<CardKind>(["emblem", "dungeon", "prepare", "omen", "room", "leveler", "prototype"]);

/** True for a kind that wears only its own templates (EXCLUSIVE_KINDS: the
 *  emblem, the Prepare creature, the Omen creature, the Room): no resolve
 *  may stand another frame in for it (resolvePublishedFrame) — an Omen moved
 *  onto the adventure frame or M15 is a save the kind gate refuses. */
export function isExclusiveKind(kind: CardKind): boolean {
  return EXCLUSIVE_KINDS.has(kind);
}

/** The futureshifted pair (TODO 4.15, owner decision 5, 2026-12-05): NEW
 *  border-era templates — no stored card sits on them — that dress only the
 *  six card types Future Sight printed on the frame: `future` the creature,
 *  instant, sorcery, artifact and enchantment, `futureland` the land. Every
 *  other border-era standard is never judged (capabilityJudges): the 1993,
 *  1997 and 2003 frames keep their legacy cards of any kind. */
const NEW_ERA_FRAME_KINDS: Partial<Record<FrameTemplate, readonly CardKind[]>> = {
  future: ["creature", "instant", "sorcery", "artifact", "enchantment"],
  futureland: ["land"],
  // …and its full-art textless body (TODO 4.15c): the spell frame's kinds
  // (the eight printings are creatures; the body is the spell frame grown
  // down, so the kinds it dresses are `future`'s), never a land — no
  // futureshifted land prints without its box.
  futuretextless: ["creature", "instant", "sorcery", "artifact", "enchantment"],
  // …and its 2024 redrawing (TODO 4.15d): the same kinds, spell and land.
  futurereprint: ["creature", "instant", "sorcery", "artifact", "enchantment"],
  futurelandreprint: ["land"],
};

/** True for a frame a card wears only when it is ASKED for (the
 *  futureshifted pair, TODO 4.15, owner 2026-12-05): never a new card's
 *  default, never the AI's random draw (resolveGeneratedFrame) and never a
 *  stand-in for another frame (resolvePublishedFrame) — the maker picks its
 *  era, an import names it, an AI request names it. */
export function isAskOnlyFrame(template: FrameTemplate): boolean {
  return template in NEW_ERA_FRAME_KINDS;
}

/** True when the capability rule judges the template: a showcase, an M15
 *  treatment or a Borderless skin — the bodies whose anatomy decides their
 *  kinds. */
function capabilityJudges(template: FrameTemplate): boolean {
  // …and the M15 treatments (extended art, the full-art basics, the
  // textless frames): bodies of their own, judged as when the picker listed
  // them with the showcases.
  return isTreatmentBody(template) || FRAME_TEMPLATE_SET[template] === "borderless";
}

/** True when the template refuses this kind: its trade dress leaves the
 *  kind out, the kind is exclusive to other templates, or — on a showcase
 *  or Borderless body — the body doesn't draw the kind's anatomy (a
 *  planeswalker on the Zendikar Rising hedron frame, an artifact on Nyx, a
 *  land on the borderless M15 frame). Unlike `!templateSupportsKind`, it
 *  never refuses a border-era standard or a layout frame, so an off-kind
 *  legacy card (an artifact on the plain m15 frame) isn't caught. The
 *  server's frame gate uses this. */
export function templateRefusesKind(
  template: FrameTemplate,
  kind: CardKind,
): boolean {
  // A double-faced BACK body (TODO 5.1a: FrameProfile.dfc role "back") is
  // the back face's template and never a card's own: it refuses every kind
  // (the server's kind gate, lib/cards/frame-kind-gate.ts, reads this too).
  if (getFrameProfile(template).dfc?.role === "back") return true;
  // The futureshifted pair takes its six printed card types only (a walker,
  // a battle, a token or a layout kind would draw on a frame never printed
  // for it — the walker's glyph in the type disc).
  const eraKinds = NEW_ERA_FRAME_KINDS[template];
  if (eraKinds && !eraKinds.includes(kind)) return true;
  const dress = TREATMENT_KINDS[template];
  if (dress && !dress.includes(kind)) return true;
  if (EXCLUSIVE_KINDS.has(kind) && !dress?.includes(kind)) return true;
  return capabilityJudges(template) && !profileDrawsKind(getFrameProfile(template), kind);
}

/** The card types the kind gate lets a NEW layout frame dress — the ones
 *  no stored card of another type predates. kindFromCard reads a layout
 *  template first, whatever the card type, so templateRefusesKind sees
 *  their kind and never the type: the Prepare frame and its extended-art
 *  dress take the Prepare kind's creature (LAYOUT_KIND_CARD_TYPES — every
 *  printing is one); the saga creature the saga's enchantment with
 *  "Creature" in its words (FIN's "Enchantment Creature — Saga") or a
 *  creature with "Enchantment" in them — its words say Creature either
 *  way (sagaCreatureFrameFits, the per-card half). The older layout frames
 *  (saga, adventure, split, aftermath, flip) are not judged: legacy cards
 *  of another type sit on them; the double-faced fronts have their own
 *  type gate (dfcFrontTypeError). */
const LAYOUT_FRAME_CARD_TYPES: Partial<Record<FrameTemplate, readonly CardType[]>> = {
  prepare: LAYOUT_KIND_CARD_TYPES.prepare,
  extendedartprepare: LAYOUT_KIND_CARD_TYPES.prepare,
  // The Omen frame (TODO 4.27): the Omen kind's creature.
  omen: LAYOUT_KIND_CARD_TYPES.omen,
  sagacreature: [...LAYOUT_KIND_CARD_TYPES.saga, "creature"],
  // The textured saga (TODO 4.5d): the saga's own types — a saga whose
  // words say Creature prints on the saga creature body (FIN's summons).
  saganyx: LAYOUT_KIND_CARD_TYPES.saga,
  // The Modern Horizons 2 sketch layouts (TODO 4.67's follow-ups): their
  // layouts' own types — new, so no stored card of another type predates
  // them (a saga whose words say Creature prints on the saga creature body).
  mh2sketchaftermath: LAYOUT_KIND_CARD_TYPES.aftermath,
  mh2sketchsaga: LAYOUT_KIND_CARD_TYPES.saga,
  // The split frame's fuse dress (TODO 4.7's fuse): the split's own types
  // (every fuse half is an instant or a sorcery) — new, so no stored card of
  // another type predates it.
  fuse: LAYOUT_KIND_CARD_TYPES.split,
  // The Room (TODO 4.27): an enchantment, every printing — new, so no
  // stored card of another type predates it.
  room: LAYOUT_KIND_CARD_TYPES.room,
  // …and its borderless dress (Room PR 2b): the same.
  m15borderlessroom: LAYOUT_KIND_CARD_TYPES.room,
  // The leveler (TODO 4.5e): a creature, every printing it draws — new, so
  // no stored card of another type predates it.
  m15leveler: LAYOUT_KIND_CARD_TYPES.leveler,
  // The Prototype frame (TODO 4.7): a creature, every printing it draws —
  // new, so no stored card of another type predates it.
  prototype: LAYOUT_KIND_CARD_TYPES.prototype,
};

/** The card type a layout template judged by the kind gate refuses
 *  (LAYOUT_FRAME_CARD_TYPES), or null — null on every other template. A
 *  missing card type reads as kindFromCard's (a creature), the legacy
 *  "spell" as a sorcery. */
export function layoutFrameRefusedCardType(
  template: FrameTemplate,
  cardType: CardType | "" | null | undefined,
): CardType | null {
  const drawable = LAYOUT_FRAME_CARD_TYPES[template];
  if (!drawable) return null;
  const type = (cardType === "spell" ? "sorcery" : cardType || "creature") as CardType;
  return drawable.includes(type) ? null : type;
}

// ---------------------------------------------------------------------------
// Basic-only frames (TODO 0.26). `fullartland` paints a name bar and a type
// bar over edge-to-edge art and nothing else: on a nonbasic land (a
// shockland) the rules print in cream straight on the art with no backdrop.
// The kind restriction above can't catch that, because the Land kind covers
// basics and nonbasics alike, so these frames carry a per-template flag.
// Nonbasic edge-to-edge lands are 4.34's; the full-art basics of 4.39–4.41
// join this set (4.39's black-bordered m15fullartland is the first).
// ---------------------------------------------------------------------------

const BASIC_ONLY_TEMPLATES: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>([
  "m15fullartland",
  "fullartland",
  "m15fullartlandzen",
  "m15fullartlandsnc",
  "m15fullartlandthb",
  "m15fullartlandub",
]);

/** Why a basic-only frame's chip is disabled on any other card. */
export const BASIC_ONLY_FRAME_REASON = "Full-art basic frames are for basic lands";

/** True when the template dresses basic lands only. */
export function templateIsBasicOnly(template: FrameTemplate): boolean {
  return BASIC_ONLY_TEMPLATES.has(template);
}

/** True when the face is ONE basic land: the renderers' basic-land rule
 *  (`basicLandManaKey` — the big symbol, no rules text) with at most one
 *  basic land type, so a dual typed "Plains Island" stays out (3b.4).
 *  Wastes has none. */
export function isSingleBasicLand(face: BasicLandFace): boolean {
  if (basicLandManaKey(face) === null) return false;
  const basicTypes = (face.subtypes ?? []).filter(
    (subtype) => basicSubtypeManaKey([subtype]) !== null,
  );
  return basicTypes.length <= 1;
}

// ---------------------------------------------------------------------------
// Subtype dresses (TODO 4.5c). A frame that dresses the cards of ONE subtype
// of its kind: the Vehicle frame, an artifact whose subtype says Vehicle
// (the bronze frame and the brown P/T plate with white digits, Kaladesh 2016
// → today). The kind rule above can't say it — the Artifact kind covers
// every artifact — so, like the basic-only frames, it is a per-card check:
// the chip is disabled on any other card, the server refuses the save, and
// a random or stand-in pick never lands on it. It is the dress of a BASE
// frame with the same slots (m15artifact), so a NEW card follows its subtype
// between the two (subtypeFrameFor: the creator's effect, the AI jobs) —
// while a stored card keeps its template until its owner picks the other
// (owner 2026-09-29: an addition; never a render-time pick from the subtype,
// which would re-dress every stored Vehicle). Spacecraft print another frame
// (EOE 2025's station layout, TODO 4.27) and are not Vehicles.
// ---------------------------------------------------------------------------

const SUBTYPE_DRESSES: Partial<Record<FrameTemplate, { subtype: string; plural: string; base: FrameTemplate; look: string; follow?: false }>> = {
  m15vehicle: { subtype: "Vehicle", plural: "Vehicles", base: "m15artifact", look: "bronze, with white numbers on a brown plate" },
  // The station frame (TODO 4.27a; owner 2026-10-13, Q1): a Spacecraft is an
  // artifact, a Planet a land — the Vehicle's pattern, twice. ("Spacecraft"
  // is its own plural.)
  m15station: { subtype: "Spacecraft", plural: "Spacecraft", base: "m15artifact", look: "the picture under the whole frame, tiers in the text box" },
  m15stationland: { subtype: "Planet", plural: "Planets", base: "m15land", look: "the picture under the whole frame, tiers in the text box" },
  // The Spacecraft's other printed dresses (TODO 4.27a step 2): the same
  // gate, but a PICK, never followed (`follow: false`) — a new Spacecraft
  // follows its subtype onto the bordered station frame only. Each one's
  // base is the frame it re-dresses, where a card goes back when its
  // subtypes stop saying Spacecraft (extended art, the borderless artifact
  // frame), never the M15 artifact frame.
  extendedartstation: { subtype: "Spacecraft", plural: "Spacecraft", base: "extendedart", look: "extended art, tiers in the text box", follow: false },
  m15borderlessstation: { subtype: "Spacecraft", plural: "Spacecraft", base: "m15borderlessartifact", look: "borderless, tiers in the text box", follow: false },
  // The Vehicle frame's Universes Beyond dress (TODO 4.25 follow-up, owner
  // approval 2026-12-07): the same gate, a PICK, never followed — the
  // Universes Beyond frames are no new card's frame (a stored skin, reached
  // by a pick or an import). Its base is the frame it re-dresses, the
  // Universes Beyond artifact frame: a card whose subtypes stop saying
  // Vehicle goes back there, never to the M15 artifact frame.
  m15ubvehicle: { subtype: "Vehicle", plural: "Vehicles", base: "m15ubartifact", look: "Universes Beyond's streaked bars over bronze, with white numbers on a brown plate", follow: false },
  // …and its extended-art dress (the 4.25 follow-up's extended-art
  // leftover, 2026-12-10): the same gate, a pick, never followed; its base
  // the Universes Beyond extended-art frame it re-dresses.
  extendedartubvehicle: { subtype: "Vehicle", plural: "Vehicles", base: "extendedartub", look: "extended art, Universes Beyond's streaked bars over bronze, with white numbers on a brown plate", follow: false },
  // …and the Vehicle's extended-art dress in the regular look (TODO 4.5f,
  // 2026-12-10): the same gate, a pick, never followed (as the Spacecraft's
  // extended-art dress beside it); its base the extended-art frame it
  // re-dresses, where a card goes back when its subtypes stop saying
  // Vehicle.
  extendedartvehicle: { subtype: "Vehicle", plural: "Vehicles", base: "extendedart", look: "extended art, bronze, with white numbers on a brown plate", follow: false },
  // The Class and Case frames (TODO 4.5e; owner decision 2, 2026-12-04):
  // looks of the Enchantment kind — a NEW enchantment whose subtypes say
  // Class (or Case) follows onto its frame where it is verified in the
  // card's colour, from the M15 frame or the Nyx dress a new enchantment
  // starts on (SUBTYPE_DRESS_FROM); "Standard" in Variations is the way
  // back, and the Nyx follow takes a card that leaves them onward.
  class: { subtype: "Class", plural: "Classes", base: "m15", look: "the picture in a tall column, the levels beside it" },
  case: { subtype: "Case", plural: "Cases", base: "m15", look: "the picture in a tall column, To solve and Solved beside it" },
  // …and their textured (starfield) looks (TODO 4.5e PR 3, owner decision
  // 11a: every Class and Case printed in 2026): the same gate, and never a
  // follow's destination themselves (`follow: false`) — the follow lands a
  // NEW card on the plain Class / Case and the creator's default switch
  // takes it on to the textured look where that is verified in its colour
  // (owner answers N1–N3, lib/creator/class-frame-auto.ts).
  classnyx: { subtype: "Class", plural: "Classes", base: "m15", look: "the starfield frame, the picture in a tall column, the levels beside it", follow: false },
  casenyx: { subtype: "Case", plural: "Cases", base: "m15", look: "the starfield frame, the picture in a tall column, To solve and Solved beside it", follow: false },
};

/** Frames a subtype dress's base stands for besides itself: a NEW
 *  enchantment starts on the Nyx dress where it is verified (TODO 4.7), so a
 *  Class / Case typed on one follows from there as from M15 (TODO 4.5e). A
 *  card on one that no dress applies to stays where it is. */
const SUBTYPE_DRESS_FROM: Partial<Record<FrameTemplate, FrameTemplate>> = {
  m15nyx: "m15",
};

/** What a subtype dress's chip says of the frame once the card may wear it
 *  ("The printed Vehicle frame: bronze, …") — each dress its OWN look: the
 *  station pair is not bronze and a Planet has no plate (the independent
 *  check of #549 read the Vehicle's words on all three chips). */
export function subtypeDressHint(template: FrameTemplate): string | null {
  const dress = SUBTYPE_DRESSES[template];
  return dress ? `The printed ${dress.subtype} frame: ${dress.look}` : null;
}

/** Every subtype word a dress follows ("Vehicle", "Spacecraft", "Planet") —
 *  what the creator's follow effect watches come and go. */
export const SUBTYPE_DRESS_WORDS: readonly string[] = [...new Set(Object.values(SUBTYPE_DRESSES).map((dress) => dress.subtype))];

/** The subtype a template dresses ("Vehicle" for the Vehicle frame), or
 *  null for a frame any card of its kind may wear. */
export function subtypeDressOf(template: FrameTemplate): string | null {
  return SUBTYPE_DRESSES[template]?.subtype ?? null;
}

/** True when the subtypes say `word`, whatever its case ("vehicle" typed by
 *  hand reads as the imported "Vehicle", as PT_SUBTYPES does). */
export function subtypesSay(subtypes: readonly string[] | null | undefined, word: string): boolean {
  const lower = word.toLowerCase();
  return (subtypes ?? []).some((subtype) => subtype.trim().toLowerCase() === lower);
}

/** True when this card may wear the template as far as its subtype goes: a
 *  frame with no subtype dress, or a card whose subtypes say the dress's
 *  word (a Vehicle on the Vehicle frame — never a Sol Ring). */
export function subtypeFrameFits(
  template: FrameTemplate,
  subtypes: readonly string[] | null | undefined,
): boolean {
  const word = subtypeDressOf(template);
  return word === null || subtypesSay(subtypes, word);
}

/** Why a subtype dress's chip is disabled on any other card. */
export function subtypeDressReason(template: FrameTemplate): string | null {
  const dress = SUBTYPE_DRESSES[template];
  return dress ? `The ${FRAME_TEMPLATE_LABELS[template]} frame is for ${dress.plural}` : null;
}

/**
 * The frame the subtypes pick for a card on `template`: on a subtype
 * dress's base (m15artifact) the dress when the subtypes say its word (a
 * Vehicle → m15vehicle), on the dress itself the base when they don't; any
 * other template as it is (a Vehicle on the 2003 frame or a showcase keeps
 * it). What a NEW card follows; a stored card is never moved by it.
 *
 * `available` (the caller's own test: published in the card's colour, in
 * the pool…) narrows the DRESSES: one the card cannot wear yet is never
 * picked, so a card whose subtype names it goes to — or stays on — the
 * base. Without it a Vehicle retyped as a Spacecraft was sent to the
 * unpublished station frame, which the creator's follow effect then
 * dropped: the card stayed on the Vehicle frame the server refuses, where
 * it used to go back to the Artifact frame. The base is never tested.
 *
 * Two dresses of one base (m15artifact: the Vehicle frame and the station
 * frame): a card already ON a dress its subtypes still say keeps it — an
 * artifact that is both a Vehicle and a Spacecraft is never flipped between
 * the two by a word typed elsewhere; from the base, the first dress in the
 * table whose word is said (the Vehicle frame), the other one a Variations
 * pick.
 */
export function subtypeFrameFor(
  template: FrameTemplate,
  subtypes: readonly string[] | null | undefined,
  available?: (dress: FrameTemplate) => boolean,
): FrameTemplate {
  // A base may have several dresses (m15artifact: the Vehicle frame and the
  // station frame, TODO 4.27a): the family is the base and every dress of it.
  // …and a frame that stands for a base (the Nyx dress for M15, TODO 4.5e:
  // SUBTYPE_DRESS_FROM) follows as the base does, but stays when no dress
  // applies.
  const base = SUBTYPE_DRESSES[template]?.base ?? SUBTYPE_DRESS_FROM[template] ?? template;
  const family = (Object.entries(SUBTYPE_DRESSES) as [FrameTemplate, { subtype: string; base: FrameTemplate; follow?: false }][]).filter(
    ([, dress]) => dress.base === base,
  );
  if (family.length === 0) return template;
  const worn = SUBTYPE_DRESSES[template];
  if (worn && subtypesSay(subtypes, worn.subtype) && (available?.(template) ?? true)) return template;
  // A pick-only dress (the Spacecraft's extended-art and borderless ones,
  // `follow: false`) is never a card's destination — only kept while worn.
  const next = family.find(([dress, { subtype, follow }]) => follow !== false && subtypesSay(subtypes, subtype) && (available?.(dress) ?? true))?.[0];
  return next ?? (worn ? base : template);
}

/** True when the template is a subtype dress its card only ever PICKS (the
 *  Spacecraft's extended-art and borderless dresses, TODO 4.27a step 2):
 *  no new card follows its subtype onto it and no random pick lands on it
 *  — a frame named by its maker, an import or an AI request by name. */
export function isPickOnlyDress(template: FrameTemplate): boolean {
  return SUBTYPE_DRESSES[template]?.follow === false;
}

/** True when the template is a subtype dress (the Vehicle frame): never a
 *  stand-in or a random pick for a card that isn't its subtype. */
export function isSubtypeDress(template: FrameTemplate): boolean {
  return subtypeDressOf(template) !== null;
}

// ---------------------------------------------------------------------------
// Enchantment dresses (TODO 4.7). A frame that dresses the cards whose TYPE
// WORDS say Enchantment: the Nyx dress, `m15nyx` — the M15 frame with the
// starfield in its frame field, the printed enchantment frame. The prints
// (Scryfall `frame:nyxtouched`, 2026-10-13: 983 plain black-bordered
// printings on the 2015 frame): every enchantment creature since Theros
// Beyond Death 2020 (344 of 344 in paper sets; the 2015–19 reprints of
// Theros cards too), every enchantment artifact, and — since Foundations,
// November 2024 — every enchantment at all (591 plain enchantments and
// Auras, 0 on the plain frame in any premier set since). So the frame may
// dress any card whose words say Enchantment, in the three kinds such a card
// can be (TREATMENT_KINDS): the Enchantment kind, a creature ("Enchantment
// Creature": the creature card type with the word in its supertype, as the
// importer and the creator write it) and an artifact.
//
// Like the Vehicle frame it is a per-card check on top of the kind rule —
// the server refuses it on a card that is not an enchantment, a random or
// stand-in pick never lands on it by accident — and the dress of a BASE
// frame with the same slots, which a NEW card FOLLOWS onto
// (enchantmentFrameFor: the creator's effect, the AI jobs) while a stored
// card keeps its template until its owner picks the other. EVERY new card
// whose words say Enchantment follows (owner decision 1, Round 56,
// 2026-10-13: a plain enchantment and an Aura too, as print does since
// Foundations) — in the three kinds that have a base here, so never a land,
// a token, a saga or a double-faced face — except the enchantments that
// print on a body of their own (ENCHANTMENT_DRESS_OWN_BODY_SUBTYPES: a
// Saga, a Class, a Case, a Room typed as a subtype of a plain enchantment),
// which are offered the frame and never moved (followsEnchantmentDress,
// docs/FRAMES.md "The Nyx dress"). A creature and an artifact BORROW it under their own
// standard (BORROWED_VARIATIONS, owner decisions A3 / A4: picking it writes
// "Enchantment" into the type line, as the artifact frame writes
// "Artifact"); the Enchantment kind wears it as a skin of its own
// (KIND_SKIN_VARIANTS). The token kind's Nyx is 4.51's dress of the token
// frames, and the `nyx` template is the Theros Beyond Death constellation
// SHOWCASE — neither is this.
// ---------------------------------------------------------------------------

const ENCHANTMENT_DRESSES: Partial<Record<FrameTemplate, { bases: Partial<Record<CardKind, FrameTemplate>> }>> = {
  m15nyx: { bases: { creature: "m15", enchantment: "m15", artifact: "m15artifact" } },
  // Extended art's Nyx dress (TODO 4.72): the starfield in the extended
  // frame's field — 116 plain printings, every enchantment creature on
  // extended art since Theros Beyond Death (2020) and every enchantment since
  // Foundations (2024), as on the bordered frame. ONE base for the three
  // kinds, the extended-art frame itself: a NEW card on extended art whose
  // words say Enchantment follows onto it where it is verified, and back
  // when they stop saying it; "Extended Art" in Variations is the way back.
  extendedartnyx: { bases: { creature: "extendedart", enchantment: "extendedart", artifact: "extendedart" } },
  // The full-art token's Nyx dress (TODO 4.51): an Enchantment TOKEN's — the
  // starfield in the name pill (TDSK #4 Glimmer, TEOC #13 Golem, TSOC #3
  // Contract), one dress per full-art template. The token kind's only; the
  // height and the Artifact word move between them as they move the plain
  // ones (tokenHeightFrameFor keeps the dress, TYPE_WORD_DRESSES).
  m20tokennyx: { bases: { token: "m20token" } },
  m20tokennyxtext: { bases: { token: "m20tokentext" } },
  m20tokennyxtall: { bases: { token: "m20tokentall" } },
  m20tokenartifactnyx: { bases: { token: "m20tokenartifact" } },
  m20tokenartifactnyxtext: { bases: { token: "m20tokenartifacttext" } },
  m20tokenartifactnyxtall: { bases: { token: "m20tokenartifacttall" } },
};

/** The enchantment subtypes that print on a BODY OF THEIR OWN, never on the
 *  plain enchantment frame (a Saga's rail, a Class's levels, a Case, a
 *  Room's two doors — 0 of them among the plain Nyx printings): a new card
 *  that says one is never moved onto an enchantment dress. It may still
 *  wear it — the gate reads the type words alone. */
const ENCHANTMENT_DRESS_OWN_BODY_SUBTYPES: readonly string[] = ["Saga", "Class", "Case", "Room"];

/** A card's type words as far as an enchantment dress reads them: the card
 *  type and the supertype words — never `printed_types`, which is display
 *  only. `subtypes` is read by the FOLLOW alone (followsEnchantmentDress),
 *  never by the gate. */
export type TypeWordsFace = { cardType?: string | null; supertype?: string | null; subtypes?: readonly string[] | null };

/** True when the template is an enchantment dress (the Nyx frame): never a
 *  stand-in or a random pick for a card that isn't an enchantment. */
export function isEnchantmentDress(template: FrameTemplate): boolean {
  return ENCHANTMENT_DRESSES[template] !== undefined;
}

/** True when this card may wear the template as far as its type words go: a
 *  frame that is no enchantment dress, or a card whose words say
 *  Enchantment (an Enchantment Creature on Nyx — never Llanowar Elves). */
export function enchantmentFrameFits(template: FrameTemplate, type: TypeWordsFace): boolean {
  return !isEnchantmentDress(template) || typeLineHasWord(type, "Enchantment");
}

/** Why an enchantment dress is refused on any other card. */
export function enchantmentDressReason(template: FrameTemplate): string | null {
  return isEnchantmentDress(template) ? `The ${FRAME_TEMPLATE_LABELS[template]} frame is for enchantments` : null;
}

/** True when a NEW card with these words starts on an enchantment dress:
 *  every card whose words say Enchantment (owner decision 1, Round 56,
 *  2026-10-13 — an Enchantment Creature, an Enchantment Artifact, a plain
 *  enchantment, an Aura), but one whose subtypes name a body of its own. */
export function followsEnchantmentDress(type: TypeWordsFace): boolean {
  return (
    typeLineHasWord(type, "Enchantment") &&
    !ENCHANTMENT_DRESS_OWN_BODY_SUBTYPES.some((word) => subtypesSay(type.subtypes, word))
  );
}

/** The frame colour keys a token FOLLOWS onto the Nyx dress in (TODO 4.51,
 *  owner Round 74): one colour, or colourless — never gold (`m`: two or
 *  more colours, which keep 4.48's split). */
const TOKEN_NYX_FOLLOW_KEYS: ReadonlySet<string> = new Set(["w", "u", "b", "r", "g", "c"]);

/** True when a token in this frame colour key follows onto the Nyx dress. */
export function followsTokenNyxDressIn(colorKey: string | null | undefined): boolean {
  return colorKey != null && TOKEN_NYX_FOLLOW_KEYS.has(colorKey);
}

/**
 * The frame the type words pick for a card of `kind` on `template`: on an
 * enchantment dress's base for that kind (m15 for a creature or an
 * enchantment, m15artifact for an artifact) the dress when the words say
 * Enchantment (followsEnchantmentDress: not a Saga, Class, Case or Room);
 * on the dress itself the base when they no longer say Enchantment (the
 * server refuses it there); any other template as it is — an enchantment
 * on the 2003 frame or a showcase keeps that, and a kind with no base here
 * (a land, a token, a saga, a double-faced face) is never moved. What a NEW
 * card follows; a stored card is never moved by it.
 *
 * The full-art TOKEN's dress (TODO 4.51, owner Round 74) is followed by a
 * SINGLE-colour token only (`colorKey`, the card's frame colour key: w u b
 * r g or c — every Nyx token printed is one colour): a two-colour (or
 * three-colour) Enchantment token keeps its plain full-art frame with
 * 4.48's split and pair crown, and wears the dress — gold, `m` — only when
 * its maker picks it under Variations. Without `colorKey` a token never
 * follows onto it. Leaving the dress (the words stop saying Enchantment)
 * reads no colour.
 */
export function enchantmentFrameFor(kind: CardKind, template: FrameTemplate, type: TypeWordsFace, colorKey?: string): FrameTemplate {
  for (const [dress, { bases }] of Object.entries(ENCHANTMENT_DRESSES) as [FrameTemplate, { bases: Partial<Record<CardKind, FrameTemplate>> }][]) {
    const base = bases[kind];
    if (!base) continue;
    if (template === base && followsEnchantmentDress(type) && (kind !== "token" || followsTokenNyxDressIn(colorKey))) return dress;
    if (template === dress && !typeLineHasWord(type, "Enchantment")) return base;
  }
  return template;
}

// ---------------------------------------------------------------------------
// The snow dresses' follow (owner 2026-12-01). Since Kaldheim (2021) a plain
// snow card prints on the snow frame: 86 snow spells and 42 snow lands on
// the 2015 frame wear it (KHM, CLB, J22, DMR, MB2, MH3…; the snow printings
// that don't are full-art, borderless, older or a few Commander reprints),
// as the registry already reads a printing (a snow land → m15snowland, a
// snow spell → m15snow) and the AI deck already lands its snow cards
// (resolveDeckCardFrame). So a NEW card whose type words say Snow — the word
// in `supertype`, never `printed_types` (no card type is Snow) — follows
// onto the snow dress of its frame where that dress is verified in its
// colour: m15 → m15snow, extended art → its snow dress (4.72), the land
// frame → m15snowland. An ADDITION: no bump, no sweep, no badge; a stored
// card keeps its frame.
//
// Unlike the Nyx dress the snow dresses dress ANY card of their kinds (no
// gate: a maker may put a non-snow card on them), so the follow only moves
// a card back to its base when the FOLLOW put it there — the creator keeps
// that memory (components/creator/card-creator-form.tsx); a snow dress
// picked by hand, asked for by name or brought by an import is never moved.
// And where a card's words say Snow AND Enchantment, the SNOW dress wins
// (owner 2026-12-01: print's three snow enchantments, KHM #171 and J22
// #319 / #374, all wear the snow frame) wherever it is verified in the
// card's colour; where only the Nyx dress is, the Nyx follow takes the card
// as before (`wordDressFor`: snow first, then the enchantment dress — the
// one answer the creator, resolveGeneratedFrame and the AI deck give).
// ---------------------------------------------------------------------------

/** Each snow dress and the frame it re-dresses, per kind: the kinds the
 *  dress is offered to (framesForKind), never the artifact kind's frame (the
 *  Artifact kind can't take m15snow, and a creature on the artifact frame
 *  wears a word that frame wrote — leaving it would take the word out). */
const SNOW_DRESSES: Partial<Record<FrameTemplate, { bases: Partial<Record<CardKind, FrameTemplate>> }>> = {
  m15snow: { bases: { creature: "m15", instant: "m15", sorcery: "m15", enchantment: "m15" } },
  extendedartsnow: { bases: { creature: "extendedart", instant: "extendedart", sorcery: "extendedart", enchantment: "extendedart" } },
  m15snowland: { bases: { land: "m15land" } },
};

/** True when the template is a snow dress (m15snow, m15snowland, extended
 *  art's snow dress). */
export function isSnowDress(template: FrameTemplate): boolean {
  return SNOW_DRESSES[template] !== undefined;
}

/** True when a card's type words say Snow: a `supertype` word ("Snow",
 *  "Legendary Snow", "Basic Snow") — never `printed_types`. */
export function saysSnow(type: Pick<TypeWordsFace, "supertype">): boolean {
  return supertypeHasWord(type.supertype, "Snow");
}

/** The snow dress a NEW card of `kind` on `template` follows onto — the
 *  dress when the template is its base for the kind and the words say Snow,
 *  whatever else they say (Snow wins over Enchantment, owner 2026-12-01);
 *  else the template as it is. The follow's way ON only: a card is never
 *  moved off a snow dress by its words (snowDressBaseOf is the way back,
 *  for the creator's own follow alone). Where the snow dress isn't verified
 *  in the card's colour the Nyx dress may still take the card:
 *  wordDressFor. */
export function snowFrameFor(kind: CardKind, template: FrameTemplate, type: TypeWordsFace): FrameTemplate {
  if (!saysSnow(type)) return template;
  for (const [dress, { bases }] of Object.entries(SNOW_DRESSES) as [FrameTemplate, { bases: Partial<Record<CardKind, FrameTemplate>> }][]) {
    if (bases[kind] === template) return dress;
  }
  return template;
}

/** The frame a snow dress re-dresses for `kind` (m15snow → m15), or null
 *  when the template is no snow dress of that kind. */
export function snowDressBaseOf(kind: CardKind, template: FrameTemplate): FrameTemplate | null {
  return SNOW_DRESSES[template]?.bases[kind] ?? null;
}

/** The frame an enchantment dress re-dresses for `kind` (m15nyx → m15 for a
 *  creature, m15artifact for an artifact), or null when the template is no
 *  enchantment dress of that kind. */
export function enchantmentDressBaseOf(kind: CardKind, template: FrameTemplate): FrameTemplate | null {
  return ENCHANTMENT_DRESSES[template]?.bases[kind] ?? null;
}

/**
 * The dress a NEW card's type words take it to from `template`, in the
 * owner's order (2026-12-01): the SNOW dress where the words say Snow and it
 * is published (`available`: verified in the card's colour), else the
 * enchantment dress where the words say Enchantment and IT is published,
 * else the template. The ONE precedence the creator's follows,
 * resolveGeneratedFrame and the AI deck share — a Snow Enchantment Creature
 * lands on the snow frame where both are verified, on Nyx where only Nyx
 * is, on its base where neither is. (On an enchantment dress whose words no
 * longer say Enchantment it is enchantmentFrameFor's way back.)
 */
export function wordDressFor(
  kind: CardKind,
  template: FrameTemplate,
  type: TypeWordsFace,
  available: (template: FrameTemplate) => boolean,
  colorKey?: string,
): FrameTemplate {
  const snow = snowFrameFor(kind, template, type);
  if (snow !== template && available(snow)) return snow;
  const nyx = enchantmentFrameFor(kind, template, type, colorKey);
  if (nyx !== template && available(nyx)) {
    // The Nyx follow's way back (a Nyx dress whose words no longer say
    // Enchantment) lands on its base — and a base the words dress in snow
    // goes on to the snow dress (a Snow creature asked onto Nyx by name).
    if (!isEnchantmentDress(nyx)) {
      const snowOfBase = snowFrameFor(kind, nyx, type);
      if (snowOfBase !== nyx && available(snowOfBase)) return snowOfBase;
    }
    return nyx;
  }
  return template;
}

/** True when the kind has a snow dress at all (creature, instant, sorcery,
 *  enchantment, land): the kinds the snow follow ever moves. */
export function kindHasSnowDress(kind: CardKind): boolean {
  return Object.values(SNOW_DRESSES).some((dress) => dress?.bases[kind] !== undefined);
}

// ---------------------------------------------------------------------------
// The saga creature (TODO 4.5d). Final Fantasy's "Summon:" cards (FIN / FIC
// / PFIN 2025, every one-faced saga that prints a P/T) are sagas whose type
// words say Creature ("Enchantment Creature — Saga Knight": the enchantment
// card type with "Creature" in its supertype, as the importer and the
// creator write it), printed on a body of their own: the textured saga with
// the type bar raised, a second box and the P/T plate (`sagacreature`).
// Like the Nyx dress it is a per-card check on top of the kind rule — the
// server refuses it on a saga whose words don't say Creature, a random or
// stand-in pick never lands there by accident — and the dress of a BASE
// (the saga frame) a NEW card FOLLOWS onto (sagaCreatureFrameFor: the
// creator's effect, the AI jobs) where it is verified in the card's colour,
// while a stored saga keeps its frame. An ADDITION: no bump, no sweep.
// ---------------------------------------------------------------------------

/** The saga creature body and the frame it re-dresses. */
const SAGA_CREATURE_DRESS = { template: "sagacreature", base: "saga" } as const satisfies { template: FrameTemplate; base: FrameTemplate };

/** True when the template is the saga creature body: never a stand-in or a
 *  random pick for a saga whose words don't say Creature. */
export function isSagaCreatureDress(template: FrameTemplate): boolean {
  return template === SAGA_CREATURE_DRESS.template;
}

/** The TEXTURED saga (TODO 4.5d): the saga's look, printed on plain sagas
 *  only — every saga whose words say Creature prints the saga creature body
 *  (FIN's summons), so it is the inverse half of the saga creature's rule. */
const TEXTURED_SAGA = "saganyx" as const satisfies FrameTemplate;
/** The saga's LOOKS for plain sagas — the textured saga and the Modern
 *  Horizons 2 sketch saga (TODO 4.67 follow-up): neither draws a P/T, so a
 *  saga whose words say Creature prints the saga creature body instead. */
const PLAIN_SAGA_LOOKS: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>([TEXTURED_SAGA, "mh2sketchsaga"]);

/** Frames that are a PICK only — asked for by name alone: never a random
 *  frame (resolveGeneratedFrame's draw), never the kind's first frame
 *  (firstAvailableFrame) and never another frame's stand-in
 *  (resolvePublishedFrame's fallback, beside its "no showcase" rule, owner
 *  2026-12-05). The MH2 sketch walker (TODO 4.67 follow-up): one set's
 *  showcase whose box is the tall walker's alone (it drew three-row walkers
 *  onto four rows' room). The 1997 frame's reprint look (TODO 4.10e, owner
 *  2026-12-05): two Variations of Retro (1997), not showcases — the #870
 *  check: with only `retroreprint/u` ticked, a blue creature wanting M15
 *  came back on it. The futureshifted frame's textless body (TODO 4.15c)
 *  and its 2024 redrawing (TODO 4.15d, owner 2026-12-06): Variations of
 *  Future Sight (2007). */
export const PICK_ONLY_FRAMES: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>(["mh2sketchpw", "retroreprint", "retrolandreprint", "futuretextless", "futurereprint", "futurelandreprint"]);
export function isPickOnlyFrame(template: FrameTemplate): boolean {
  return PICK_ONLY_FRAMES.has(template);
}

/** True for a saga LOOK for plain sagas (the textured saga, the MH2 sketch
 *  saga): a look a saga's Creature word can't stay on. */
export function isPlainSagaLook(template: FrameTemplate | string | null | undefined): boolean {
  return PLAIN_SAGA_LOOKS.has(template as FrameTemplate);
}

/** True when this card may wear the template as far as its type words go —
 *  the saga bodies' per-card half, both ways: the saga creature body only
 *  for a card whose words say Creature, the textured saga (TODO 4.5d) only
 *  for one whose words DON'T — the card type or a supertype word (never
 *  `printed_types`); any other frame, any card. The server's kind gate, the
 *  Frame chips, the import chooser, the reference validator and the deck
 *  AI read it. */
export function sagaCreatureFrameFits(template: FrameTemplate, type: TypeWordsFace): boolean {
  // (An emblem never says a word — its save drops them, withEmblemShape.)
  const creature = type.cardType !== "emblem" && typeLineHasWord(type, "Creature");
  if (PLAIN_SAGA_LOOKS.has(template)) return !creature;
  return !isSagaCreatureDress(template) || creature;
}

/** Why a saga body is refused on a card (sagaCreatureFrameFits). */
export function sagaCreatureDressReason(template: FrameTemplate): string | null {
  if (PLAIN_SAGA_LOOKS.has(template)) return `The ${FRAME_TEMPLATE_LABELS[template]} frame is for sagas that are not creatures — a saga creature prints on the Saga creature frame`;
  return isSagaCreatureDress(template) ? `The ${FRAME_TEMPLATE_LABELS[template]} frame is for sagas that are creatures` : null;
}

/** True when this card may wear the template as far as its type words go —
 *  the Class and Case frames' per-card half (TODO 4.5e; the #858 check):
 *  never a card whose words say Creature — the card type or a supertype
 *  word, never `printed_types`. No Class or Case was ever printed a
 *  creature, and the frames draw no power / toughness, so an "Enchantment
 *  Creature — Class" would save with its P/T silently undrawn. Every other
 *  frame, any card. The server's kind gate, the Frame chips, the import
 *  chooser, the reference validator, the generated-frame pool and the
 *  creator's subtype follow read it. */
export function classCaseFrameFits(template: FrameTemplate, type: TypeWordsFace): boolean {
  if (!getFrameProfile(template).classText) return true;
  return !(type.cardType !== "emblem" && typeLineHasWord(type, "Creature"));
}

/** Why a Class or Case frame is refused on a card (classCaseFrameFits). */
export function classCaseFrameReason(template: FrameTemplate): string | null {
  return getFrameProfile(template).classText
    ? `The ${FRAME_TEMPLATE_LABELS[template]} frame prints no power / toughness — it is for enchantments that are not creatures`
    : null;
}

// ---------------------------------------------------------------------------
// Colourless on an ARTIFACT frame (TODO 4.25): a template whose colourless
// `c` master is the pack's artifact frame, with no see-through colourless
// master beside it, dresses a colourless card only when its type words say
// Artifact — the card type or a supertype word, never `printed_types`. Print
// never puts a colourless creature, instant, sorcery or enchantment on the
// silver artifact frame there (FIN #421, WHO #923 / #332 print a see-through
// frame, not built). The import rule leaves those printings out
// (`ub/extendedart`); this is the same rule on every other way onto the
// frame: the server's kind gate (lib/cards/frame-kind-gate.ts), the
// creator's frame and colour chips, resolveGeneratedFrame's pool and the
// remix landings (through the kind gate). A coloured card, and every other
// template, is untouched. The MH2 sketch spell frame (TODO 4.67) is the same
// case: its `c` is the pack's Artifact Frame (the pack draws no colourless
// frame, and the run's one colourless printing, #379 Kaldra Compleat, is an
// artifact), so a colourless Eldrazi creature never wears it. So is the
// futureshifted frame (TODO 4.15, owner decision 6) WAS: its `c` was the
// ARTIFACT frame (Darksteel Garrison, Whetwheel) until TODO 4.15b built the
// pack's lilac colourless frame for Ghostfire (FUT #115, the one colourless
// non-artifact printing): since then `future/c` is the lilac frame and an
// artifact paints `a` (artifactMasterKeys), so the spell frame dresses any
// colourless card. Its full-art TEXTLESS body (TODO 4.15c) keeps the rule:
// its `c` is the artifact frame grown down (no colourless textless card was
// printed). Its land is no such case: the plain land IS the colourless land.
// Its 2024 REDRAWING (TODO 4.15d) is one: its `c` is the 2024 artifact frame
// (blue-silver), no lilac frame — every colourless 2024 printing is an
// artifact. The MUTATE frame (TODO 4.7's mutate, owner answer 8; its AI PR,
// owner 2026-12-09): its `c` is the silver artifact frame — no colourless
// mutate card is printed, an artifact creature would wear it — so a
// colourless creature with no Artifact word stays off it, in the creator,
// the save and every AI path.
// ---------------------------------------------------------------------------

/** The templates whose colourless `c` is an artifact frame only. */
const COLORLESS_ARTIFACT_FRAMES: readonly FrameTemplate[] = ["extendedartub", "extendedartubvehicle", "extendedartvehicle", "mh2sketch", "futuretextless", "futurereprint", "m15mutate"];

/** True when the template's colourless `c` dresses artifacts only. */
export function colorlessIsArtifactFrame(template: FrameTemplate): boolean {
  return COLORLESS_ARTIFACT_FRAMES.includes(template);
}

/** True when a card of frame colour key `colorKey` (pickFrameColorKey) and
 *  these type words may wear the template as far as its colourless frame
 *  goes: a coloured card, a frame whose `c` is not an artifact frame only,
 *  or a card whose words say Artifact. */
export function colorlessFrameFits(template: FrameTemplate, colorKey: string, type: TypeWordsFace): boolean {
  return colorKey !== "c" || !colorlessIsArtifactFrame(template) || typeLineHasWord(type, "Artifact");
}

/** Why a colourless card that is no artifact can't wear the template (the
 *  frame chip's and the `c` colour chip's reason, the gate's words), or null
 *  on any other template. */
export function colorlessFrameReason(template: FrameTemplate): string | null {
  return colorlessIsArtifactFrame(template)
    ? `A colourless card wears the ${FRAME_TEMPLATE_LABELS[template]} frame only as an artifact: its colourless frame is the artifact frame`
    : null;
}

/**
 * The frame the type words pick for a card of `kind` on `template`: a SAGA
 * on the saga frame — or its textured or sketch look (TODO 4.5d,
 * `saganyx`; TODO 4.67, `mh2sketchsaga`) — takes
 * the saga creature body when its words say Creature, and a card on the
 * body goes back to a saga look when they no longer do (the server refuses
 * it there): `returnTo`, the look it came from (the creator passes the
 * default switch's answer, or the look the maker picked —
 * lib/creator/saga-frame-auto.ts sagaLookToReturnTo), else the saga frame;
 * any other kind or template as it is (a saga on its two-faced front keeps
 * it). What a NEW card follows; a stored card is never moved by it.
 */
export function sagaCreatureFrameFor(
  kind: CardKind,
  template: FrameTemplate,
  type: TypeWordsFace,
  returnTo: FrameTemplate = SAGA_CREATURE_DRESS.base,
): FrameTemplate {
  if (kind !== "saga") return template;
  const creature = typeLineHasWord(type, "Creature");
  if ((template === SAGA_CREATURE_DRESS.base || PLAIN_SAGA_LOOKS.has(template)) && creature) return SAGA_CREATURE_DRESS.template;
  if (template === SAGA_CREATURE_DRESS.template && !creature) return returnTo;
  return template;
}

/**
 * The frame an ARTIFACT CREATURE's type words pick on the creature's M15
 * standard: the artifact frame it borrows (TODO 1.7 — print's Artifact
 * Creatures, Solemn Simulacrum M21 #239), as the import already lands them.
 * Read by resolveGeneratedFrame alone (owner 2026-10-14: an AI card — a deck
 * card or a single generated card — saves there wherever it is published in
 * the card's colour); the creator's pick stays the maker's. Any other kind,
 * template or type line as it is.
 */
export function artifactCreatureFrameFor(kind: CardKind, template: FrameTemplate, type: TypeWordsFace): FrameTemplate {
  return kind === "creature" && template === "m15" && typeLineHasWord(type, "Artifact") ? "m15artifact" : template;
}

// ---------------------------------------------------------------------------
// Borrowed variations (TODO 1.7). A frame that is one kind's standard can
// also dress another kind as a variation of that kind's standard, when both
// share the geometry. The M15 artifact frame is the Artifact kind's
// standard; an Artifact Creature is a CREATURE (the P/T box and inputs are
// gated on card_type) printed on the artifact frame — Solemn Simulacrum M21
// #239 is the curated m15artifact/c reference. m15artifact is the M15
// profile with its own P/T plates, so it dresses a creature as a skin of
// m15. Keyed by kind, then by the base frame the variation re-dresses.
// ---------------------------------------------------------------------------

const BORROWED_VARIATIONS: Partial<
  Record<CardKind, Partial<Record<FrameTemplate, readonly FrameTemplate[]>>>
> = {
  // …and the borderless artifact dress (4.32), a skin of m15artifact that
  // an Artifact Creature borrows the same way.
  // …and the Nyx dress (TODO 4.7, owner decision A4): an Enchantment
  // Creature's frame, borrowed like the artifact frame — and an Enchantment
  // Artifact's, under the artifact standard.
  // …and the Universes Beyond artifact frame (4.25), the last.
  creature: { m15: ["m15artifact", "m15borderlessartifact", "m15nyx", "m15ubartifact"] },
  artifact: { m15artifact: ["m15nyx"] },
};

// Variations ONE kind wears under a base other kinds share (TODO 4.7): the
// Nyx dress is the Enchantment kind's own skin of m15 — never offered to an
// instant or a sorcery, whose standard is m15 too (TEMPLATE_SKIN_VARIANTS is
// keyed by base alone). Not borrowed: the kind IS the word the frame dresses.
const KIND_SKIN_VARIANTS: Partial<
  Record<CardKind, Partial<Record<FrameTemplate, readonly FrameTemplate[]>>>
> = {
  // …and the Class and Case frames (TODO 4.5e): subtype dresses of the
  // Enchantment kind (SUBTYPE_DRESSES), offered to a card whose subtypes say
  // Class / Case.
  // …and their textured looks (TODO 4.5e PR 3), each beside its plain one.
  enchantment: { m15: ["m15nyx", "class", "classnyx", "case", "casenyx"] },
  // The mutate frame (TODO 4.7's mutate, owner answer 1): the Creature
  // kind's own dress of m15 — never offered to an instant or a sorcery,
  // whose standard is m15 too.
  creature: { m15: ["m15mutate"] },
};

// Showcase frames a kind borrows the same way (owner decision A3,
// 2026-09-29): the Nyx constellation frame is the Enchantment kind's
// showcase, and an ENCHANTMENT Creature — the Theros Beyond Death
// constellation gods, THB #258–268 — prints on it. NYX is the M15 profile
// with its P/T plate, so it dresses a creature as it is; the Variations
// section lists it with the other showcase treatments.
// The Enchanting Tales showcase (TODO 4.11 wave 2, owner 2026-10-27: "also
// creatures" — Enchantment Creatures, as on Nyx) is the same: WOT #1–63 are
// all enchantments, and a creature wears it only as an Enchantment Creature
// (picking it writes "Enchantment"; a random or stand-in pick skips it
// unless the card says so).
// The Modern Horizons 2 sketch showcase's artifact dress (TODO 4.67) too: an
// ARTIFACT Creature prints on it (MH2 #328 Esper Sentinel, #341 Thought
// Monitor, #360 Arcbound Shikari, #364 Ethersworn Sphinx), so a creature
// wears it only as an Artifact Creature (picking it writes "Artifact", as the
// M15 artifact frame does).
const BORROWED_SHOWCASES: Partial<Record<CardKind, readonly FrameTemplate[]>> = {
  creature: ["nyx", "enchantingtales", "mh2sketchartifact"],
};

// M15 treatments a kind borrows the same way (TODO 4.72): extended art's Nyx
// dress is the printed enchantment frame on extended art, which an
// Enchantment Creature and an Enchantment Artifact print on (DSK #368, THB
// #299 — no enchantment artifact on extended art yet; on the bordered frame
// C15 #86). Picking it on a creature or an artifact writes "Enchantment", as
// m15nyx does under their standards; the Variations section lists it with
// the other treatments (m15TreatmentsFor), so it is named here and never
// added to a base's skins.
const BORROWED_TREATMENTS: Partial<Record<CardKind, readonly FrameTemplate[]>> = {
  creature: ["extendedartnyx"],
  artifact: ["extendedartnyx"],
};

/** The card-type word a borrowed frame dresses the card as. */
export type BorrowedTypeWord = "Artifact" | "Enchantment";

const BORROWED_TYPE_WORD: Partial<Record<FrameTemplate, BorrowedTypeWord>> = {
  m15artifact: "Artifact",
  m15borderlessartifact: "Artifact",
  m15ubartifact: "Artifact",
  mh2sketchartifact: "Artifact",
  nyx: "Enchantment",
  m15nyx: "Enchantment",
  enchantingtales: "Enchantment",
  extendedartnyx: "Enchantment",
};

// The M15 TREATMENTS (the picker's groups, 2026-10-13): extended art, the
// full-art basics and the textless frames — general treatments of the 2015
// frame, so variations of the M15 standard like Borderless, not showcases.
// Each is ONE body several kinds wear, so it is a variation of whichever M15
// standard the kind has (m15 for a creature, m15artifact for an artifact,
// m15land for a land, m15token for a token) rather than a skin keyed by one
// base — and WHICH kinds is still the body's own answer (templateRefusesKind:
// the capability rule and the trade dress, as when they were listed with the
// showcases), never a list kept here.
const M15_TREATMENT_TEMPLATES: readonly FrameTemplate[] = FRAME_TEMPLATE_VALUES.filter(isM15Treatment);

/** The M15 treatments `kind` wears under `base`: all the kind's body draws,
 *  under its M15 standard alone (a card on the 1997 frame is offered none —
 *  picking one would change its era, which the Frame section owns). */
function m15TreatmentsFor(kind: CardKind, base: FrameTemplate): FrameTemplate[] {
  const def = KIND_DEFS[kind];
  if (def.layoutTemplates || base !== standardFrameFor("m15", def.cardType)) return [];
  return M15_TREATMENT_TEMPLATES.filter((template) => !templateRefusesKind(template, kind));
}

/** The variations the Variations section offers under `base` for this
 *  kind: the base's skins (TEMPLATE_SKIN_VARIANTS) plus the frames the kind
 *  borrows for it (the artifact frame under a creature's M15 standard), then
 *  the M15 treatments its body draws (extended art, the textless frames, a
 *  land's full-art basics). */
export function skinVariantsFor(
  kind: CardKind,
  base: FrameTemplate,
): FrameTemplate[] {
  return [
    ...(TEMPLATE_SKIN_VARIANTS[base] ?? []),
    ...(KIND_SKIN_VARIANTS[kind]?.[base] ?? []),
    ...(BORROWED_VARIATIONS[kind]?.[base] ?? []),
    ...m15TreatmentsFor(kind, base),
  ];
}

/** True when the template is a frame this kind borrows from another kind
 *  (the artifact frame or the Nyx showcase on a creature). It dresses the
 *  card as that other type too, so a RANDOM frame pick skips it unless the
 *  card says so (resolveGeneratedFrame). */
export function isBorrowedVariation(
  kind: CardKind,
  template: FrameTemplate,
): boolean {
  return (
    Object.values(BORROWED_VARIATIONS[kind] ?? {}).some((list) =>
      (list ?? []).includes(template),
    ) ||
    (BORROWED_SHOWCASES[kind] ?? []).includes(template) ||
    (BORROWED_TREATMENTS[kind] ?? []).includes(template)
  );
}

/** The word a frame this kind borrows dresses the card as ("Artifact" for
 *  the artifact frame on a creature, "Enchantment" for Nyx), or null when
 *  the kind doesn't borrow the template. */
export function borrowedTypeWord(
  kind: CardKind,
  template: FrameTemplate,
): BorrowedTypeWord | null {
  return isBorrowedVariation(kind, template)
    ? (BORROWED_TYPE_WORD[template] ?? null)
    : null;
}

/** The type word a KIND writes on a new card of its own (TODO 4.7, owner
 *  decision 5: every printed prototype is an Artifact Creature, so the
 *  Prototype kind's pick writes "Artifact" — a word the maker may remove,
 *  and one the card loses again when it leaves the kind, as a borrowed
 *  frame's word: components/creator/borrowed-words.tsx). Null for every
 *  other kind. */
const KIND_TYPE_WORD: Partial<Record<CardKind, BorrowedTypeWord>> = { prototype: "Artifact" };
export function kindTypeWord(kind: CardKind): BorrowedTypeWord | null {
  return KIND_TYPE_WORD[kind] ?? null;
}

/** A subtype a KIND writes on a new card of its own (Room PR 2c). */
export type KindSubtypeWord = "Room";

/** The SUBTYPE a kind writes on a new card of its own (Room PR 2c, owner
 *  decision 5 of 2026-12-02: every printed Room is an "Enchantment — Room",
 *  so the Room kind's pick writes "Room" into the subtypes — a word the
 *  maker may remove, and one the card loses again when it leaves the kind,
 *  as the Prototype kind's "Artifact": the subtype twin of the memory in
 *  components/creator/borrowed-words.tsx). Null for every other kind. */
const KIND_SUBTYPE_WORD: Partial<Record<CardKind, KindSubtypeWord>> = { room: "Room" };
export function kindSubtypeWord(kind: CardKind): KindSubtypeWord | null {
  return KIND_SUBTYPE_WORD[kind] ?? null;
}

/** True when the subtypes text (the form's comma-separated field) names
 *  `word`, in any case. */
export function subtypesHaveWord(subtypesText: string | null | undefined, word: string): boolean {
  return (subtypesText ?? "")
    .split(/[,\n]/)
    .some((piece) => piece.trim().toLowerCase() === word.toLowerCase());
}

/** The subtypes text with `word` after its other words ("" → "Room",
 *  "Haunt" → "Haunt, Room"); a text that already names it is returned as
 *  it is. */
export function withSubtypeWord(subtypesText: string | null | undefined, word: KindSubtypeWord): string {
  const text = subtypesText ?? "";
  if (subtypesHaveWord(text, word)) return text;
  const pieces = text
    .split(/[,\n]/)
    .map((piece) => piece.trim())
    .filter(Boolean);
  return [...pieces, word].join(", ");
}

/** The subtypes text without `word` (every other subtype kept, in order) —
 *  undoes withSubtypeWord. A text that doesn't name it is returned as it
 *  is. */
export function withoutSubtypeWord(subtypesText: string | null | undefined, word: KindSubtypeWord): string {
  const text = subtypesText ?? "";
  if (!subtypesHaveWord(text, word)) return text;
  return text
    .split(/[,\n]/)
    .map((piece) => piece.trim())
    .filter((piece) => piece && piece.toLowerCase() !== word.toLowerCase())
    .join(", ");
}

/** True when the type line says `word`: the card type itself, or the word
 *  among the supertype words (an "Enchantment Creature — God" is the
 *  creature type with "Enchantment" in its supertype, as the importer and
 *  the creator write it). */
export function typeLineHasWord(
  type: { cardType?: string | null; supertype?: string | null },
  word: BorrowedTypeWord | "Creature",
): boolean {
  const lower = word.toLowerCase();
  if (type.cardType === lower) return true;
  return (type.supertype ?? "")
    .split(/\s+/)
    .some((part) => part.toLowerCase() === lower);
}

/** True when this card may wear the template as far as borrowing goes: the
 *  kind doesn't borrow it, or the type line says the word it dresses (an
 *  Artifact Creature on the artifact frame, an Enchantment Creature on
 *  Nyx) — never Llanowar Elves on either. */
export function borrowedFrameFits(
  kind: CardKind,
  template: FrameTemplate,
  type: { cardType?: string | null; supertype?: string | null },
): boolean {
  const word = borrowedTypeWord(kind, template);
  return word === null || typeLineHasWord(type, word);
}

/** A creature's supertype once it takes a frame it borrows: `word` after
 *  its other words ("Legendary" → "Legendary Artifact"), so the type line
 *  reads "Legendary Artifact Creature". A supertype that already says the
 *  word is returned unchanged. */
export function withTypeWord(
  supertype: string | null | undefined,
  word: BorrowedTypeWord,
): string {
  const words = (supertype ?? "").split(/\s+/).filter(Boolean);
  if (words.some((part) => part.toLowerCase() === word.toLowerCase())) return words.join(" ");
  return [...words, word].join(" ");
}

/** The supertype without `word` (every other word kept, in order) — undoes
 *  withTypeWord. */
export function withoutTypeWord(
  supertype: string | null | undefined,
  word: BorrowedTypeWord,
): string {
  return (supertype ?? "")
    .split(/\s+/)
    .filter((part) => part && part.toLowerCase() !== word.toLowerCase())
    .join(" ");
}

// ---------------------------------------------------------------------------
// The token kind's type picker (TODO 3b.15). A token's card types are words
// in its supertype ("Token Artifact Creature — Thopter", the importer's 1.3
// rule), and the picker toggles them: Creature · Artifact · Enchantment, plus
// Legendary. Each toggle writes or removes only its own word, in printed
// order (withSupertypeWord), and keeps every other word (Snow, Land, an
// import's Basic). None on is allowed — the bare "Token" of a Copy (TFDN
// #26, owner 2026-09-29). Creature is on for a new token.
//
// The "Emblem" choice sits here too (TODO 6.23, owner 2026-09-29: inside
// the Token kind, next to the types — not its own kind chip): it switches
// the card to the emblem kind (KIND_PICKER_KINDS leaves it out of the kind
// chips, kindPickerChip lights Token for it), which stores its own card
// type; turning it off returns to the token kind. It is a kind change, not a
// word: TOKEN_PICKER_WORDS stays the four type words.
// ---------------------------------------------------------------------------

/** The picker's toggles, in display order (the type chips, then Legendary). */
export const TOKEN_PICKER_WORDS = ["Creature", "Artifact", "Enchantment", "Legendary"] as const;
export type TokenPickerWord = (typeof TOKEN_PICKER_WORDS)[number];

/** Which picker toggles the supertype lights (an import lights its own). */
export function tokenPickerWordsOf(
  supertype: string | null | undefined,
): TokenPickerWord[] {
  return TOKEN_PICKER_WORDS.filter((word) => supertypeHasWord(supertype, word));
}

/** The supertype after a picker toggle: `word` added in printed order when
 *  `on`, removed otherwise; nothing else moves. */
export function toggleTokenWord(
  supertype: string | null | undefined,
  word: TokenPickerWord,
  on: boolean,
): string {
  return on ? withSupertypeWord(supertype, word) : withoutSupertypeWord(supertype, word);
}

// The token's free Supertype field (tokenOtherWordsOf / withTokenOtherWords)
// is gone with TODO 3b.16: the Identity step's Types field holds ALL the
// token's words after a fixed "Token", and the toggles above write into it
// (components/creator/types-field.tsx useTypesFieldSync).

/** The supertype a card carries INTO the token kind: "Creature" is on for a
 *  new token (a creature turned token stays a creature). */
export function supertypeEnteringToken(supertype: string | null | undefined): string {
  return withSupertypeWord(supertype, "Creature");
}

/** The supertype a token carries OUT of the token kind: the picker's type
 *  words are the token's own ("Creature" on a creature card would print
 *  "Creature Creature"), so they go; Legendary and every other word stay. */
export function supertypeLeavingToken(supertype: string | null | undefined): string {
  return TOKEN_TYPE_WORDS.reduce<string>(
    (acc, word) => withoutSupertypeWord(acc, word),
    supertype ?? "",
  );
}

/** A printed token's name follows its subtypes ("Soldier", "Rabbit
 *  Knight") unless it has a proper name (TMKM #13 Voja Fenstalker). */
export function tokenNameFromSubtypes(subtypes: readonly string[]): string {
  return subtypes.map((s) => s.trim()).filter(Boolean).join(" ");
}

/**
 * The title a token's name-follow writes (TODO 3b.15), or null to leave it:
 * the name follows the subtypes while it is empty or still the last name it
 * wrote (`lastAuto`); once the user types their own, it stops.
 */
export function followTokenName(input: {
  title: string;
  lastAuto: string | null;
  subtypes: readonly string[];
}): string | null {
  const following = input.title.trim() === "" || input.title === input.lastAuto;
  if (!following) return null;
  const next = tokenNameFromSubtypes(input.subtypes);
  return next === input.title ? null : next;
}

// Frames a kind wears BY TYPE WORD rather than as a pick (TODO 3b.15, 4.50):
// the artifact token frame dresses an Artifact token — the picker's Artifact
// toggle writes the word and the frame follows — so the "Artifact Token"
// chip is no longer a choice of its own (stored cards keep their template).
// Keyed by kind, then by the base frame the word re-dresses. Enchantment's
// Nyx dress joins here with 4.51. The text-box token (4.49 (b)) has its own
// artifact dress, as the textless one does, and so does each height of the
// full-art token (4.48 / 4.50).
const TYPE_WORD_DRESSES: Partial<
  Record<CardKind, Partial<Record<FrameTemplate, { word: TokenTypeWord; template: FrameTemplate }>>>
> = {
  token: {
    m15token: { word: "Artifact", template: "m15tokenartifact" },
    m15tokentext: { word: "Artifact", template: "m15tokenartifacttext" },
    // …and its tall box (TODO 4.55).
    m15tokentall: { word: "Artifact", template: "m15tokenartifacttall" },
    // The full-art tokens' artifact templates (TODO 4.50), one per height.
    m20token: { word: "Artifact", template: "m20tokenartifact" },
    m20tokentext: { word: "Artifact", template: "m20tokenartifacttext" },
    m20tokentall: { word: "Artifact", template: "m20tokenartifacttall" },
    // …and the Nyx dress's (TODO 4.51): an Enchantment Artifact token (TEOC
    // #13 Golem) wears the artifact template's slate pill with the stars.
    m20tokennyx: { word: "Artifact", template: "m20tokenartifactnyx" },
    m20tokennyxtext: { word: "Artifact", template: "m20tokenartifactnyxtext" },
    m20tokennyxtall: { word: "Artifact", template: "m20tokenartifactnyxtall" },
  },
};

/** True when the template is a frame this kind wears by type word (the
 *  artifact token frame on a token): the frame pickers don't offer it. */
export function isTypeWordDress(kind: CardKind, template: FrameTemplate): boolean {
  return Object.values(TYPE_WORD_DRESSES[kind] ?? {}).some(
    (dress) => dress?.template === template,
  );
}

/**
 * The frame the type words pick for a card on `template`: on a base with a
 * type-word dress (m15token, m15tokentext) or on the dress itself, the dress
 * when the supertype says its word (an Artifact token → m15tokenartifact,
 * m15tokenartifacttext) and the base otherwise; any other template is
 * returned as it is (a token on the Classic or a showcase frame keeps it).
 */
export function typeWordFrameFor(
  kind: CardKind,
  template: FrameTemplate,
  supertype: string | null | undefined,
): FrameTemplate {
  const dresses = TYPE_WORD_DRESSES[kind] ?? {};
  for (const [base, dress] of Object.entries(dresses) as [FrameTemplate, { word: TokenTypeWord; template: FrameTemplate }][]) {
    if (template !== base && template !== dress.template) continue;
    return supertypeHasWord(supertype, dress.word) ? dress.template : base;
  }
  return template;
}

/** True when the template is the one the type words pick (typeWordFrameFor)
 *  — a random or requested frame never dresses a creature token as an
 *  artifact, nor a Treasure on the plain token frame. */
export function typeWordFrameFits(
  kind: CardKind,
  template: FrameTemplate,
  supertype: string | null | undefined,
): boolean {
  return typeWordFrameFor(kind, template, supertype) === template;
}

/** The base a type-word dress re-dresses (m15tokenartifact → m15token,
 *  m15tokenartifacttext → m15tokentext); any other template as it is — what
 *  the setup panel's Variations compare against, so the Artifact word never
 *  hides which variation the card wears. */
export function typeWordBaseFor(kind: CardKind, template: FrameTemplate): FrameTemplate {
  for (const [base, dress] of Object.entries(TYPE_WORD_DRESSES[kind] ?? {}) as [FrameTemplate, { template: FrameTemplate }][]) {
    if (template === dress.template) return base;
  }
  return template;
}

// The token text box follows the text (TODO 4.49 (b), owner decision 5,
// 2026-09-29): on the token kind the 2014–19 arch wears its text-box
// variation when the card has rules or flavour text (hasRulesBoxText — the
// renderers' test) and the textless one when it has none, as the prints do.
// Keyed by kind, then textless frame → its text-box variation; the Artifact
// type word dresses both (TYPE_WORD_DRESSES), so the two rules compose.
//
// Automatic until the user picks a variation by hand: the creator's follow
// (followTokenTextBox) switches the frame only while it is the one the text
// picked, the import and the AI jobs land on the one the text picks
// (lib/scryfall/frame-signatures.ts archTokenFrame, resolveGeneratedFrame,
// autoTokenTextBoxFrame), and migration 0129 moved the stored cards with text
// off the textless frames. The textless frame keeps its scrim for a card
// that carries text anyway (a manual pick, an older client's save): the
// text never lands straight on the art, nor disappears.
const TEXT_BOX_DRESSES: Partial<Record<CardKind, Partial<Record<FrameTemplate, FrameTemplate>>>> = {
  token: {
    m15token: "m15tokentext",
    m15tokenartifact: "m15tokenartifacttext",
  },
};

/** True when the template is a text-box variation the kind's text picks
 *  (m15tokentext, m15tokenartifacttext on a token). */
export function isTextBoxDress(kind: CardKind, template: FrameTemplate): boolean {
  return Object.values(TEXT_BOX_DRESSES[kind] ?? {}).includes(template);
}

/**
 * The frame the text picks for a card on `template`: on a textless frame
 * with a text-box variation, or on that variation, the variation when the
 * card has text and the textless frame otherwise; any other template (a
 * token on Alpha's frame or a showcase, every other kind) as it is. It never
 * changes the Artifact dress.
 */
export function textBoxFrameFor(kind: CardKind, template: FrameTemplate, hasText: boolean): FrameTemplate {
  for (const [textless, boxed] of Object.entries(TEXT_BOX_DRESSES[kind] ?? {}) as [FrameTemplate, FrameTemplate][]) {
    if (template !== textless && template !== boxed) continue;
    return hasText ? boxed : textless;
  }
  return template;
}

/** True when the template is the one the text picks (textBoxFrameFor) — a
 *  random or requested frame never puts a token's text on the textless arch,
 *  nor an empty text box under a vanilla token. */
export function textBoxFrameFits(kind: CardKind, template: FrameTemplate, hasText: boolean): boolean {
  return textBoxFrameFor(kind, template, hasText) === template;
}

/** A token face as far as its automatic frame goes: the type words, the
 *  text, and whether it prints a P/T (the plate keeps the rules out, so it
 *  can take a full-art token to the tall box). Unknown P/T: a Creature
 *  token prints one. */
export type TokenFrameFace = {
  supertype?: string | null;
  rulesText?: string | null;
  flavorText?: string | null;
  printsPowerToughness?: boolean;
};

/**
 * The token's height (TODO 4.48, owner decisions 2026-09-29; the 2014–19
 * arch's since TODO 4.55): on the token kind, a full-art or arch template
 * at the height its text asks for on that design (tokenHeightForText — no
 * text → no box, the regular box while it holds the text at 72 px or more,
 * else the tall box); any other template, and every other kind's, as it is.
 * It never changes the design nor the Artifact dress.
 */
export function tokenHeightFrameFor(kind: CardKind, template: FrameTemplate, face: TokenFrameFace): FrameTemplate {
  const of = kind === "token" ? tokenHeightOf(template) : null;
  if (!of) return template;
  const height = tokenHeightForText(
    {
      rulesText: face.rulesText,
      flavorText: face.flavorText,
      printsPowerToughness: face.printsPowerToughness ?? supertypeHasWord(face.supertype, "Creature"),
      artifact: of.artifact,
    },
    of.design,
  );
  // The Nyx dress (TODO 4.51) is the type words': the height keeps it.
  return tokenTemplate(of.design, height, of.artifact, of.nyx);
}

/** Every one of the token's automatic frame rules at once: the type words'
 *  dress (typeWordFrameFor), the text's box on the 2014–19 arch
 *  (textBoxFrameFor) and the text's height on the full-art design
 *  (tokenHeightFrameFor). */
export function tokenFrameFor(kind: CardKind, template: FrameTemplate, face: TokenFrameFace): FrameTemplate {
  return tokenHeightFrameFor(
    kind,
    textBoxFrameFor(kind, typeWordFrameFor(kind, template, face.supertype), hasRulesBoxText(face)),
    face,
  );
}

/** True when the template is the one the token's rules pick (tokenFrameFor)
 *  — a random or requested frame never puts a token on another dress, box
 *  or height than its words and text ask for. Every other kind: true. */
export function tokenFrameFits(kind: CardKind, template: FrameTemplate, face: TokenFrameFace): boolean {
  return tokenFrameFor(kind, template, face) === template;
}

/** True when the template is one of a token design's text heights (the
 *  regular or the tall box, plain or artifact — the full-art design's, and
 *  the arch's since TODO 4.55): the text picks it, as it picks the arch's
 *  text box (isTextBoxDress) — a frame list that lets the text decide
 *  leaves them out. */
export function isTokenHeightDress(kind: CardKind, template: FrameTemplate): boolean {
  const height = kind === "token" ? tokenHeightOf(template)?.height : null;
  return height === "regular" || height === "tall";
}

/**
 * The creator's text-box follow (owner decision 5): when the card's text
 * comes or goes (`hasText` is the new state), the frame the text now picks,
 * or null to leave the frame alone. It follows only while the frame is the
 * one the text picked before the edit: a frame that disagreed with the text
 * (the textless arch over text, an empty text box) is a choice the user
 * made, and it sticks — so does one made by hand this session (`manual`),
 * which the caller remembers.
 */
export function followTokenTextBox(input: {
  kind: CardKind;
  template: FrameTemplate;
  hasText: boolean;
  manual: boolean;
}): FrameTemplate | null {
  const { kind, template, hasText, manual } = input;
  if (manual) return null;
  if (textBoxFrameFor(kind, template, !hasText) !== template) return null;
  const next = textBoxFrameFor(kind, template, hasText);
  return next === template ? null : next;
}

// The borderless planeswalker's tall box follows the ability rows (frames
// plan 4.33): Card Conjurer's 'Tall Borderless' master moves the type bar
// and the ability window's top 138 px up for FOUR rows, as the prints do
// (Teferi, Master of Time M21 #281; Liliana, Dreadhorde General FDN #359;
// Ajani, Sleeper Agent DMU #375), and three or fewer print on the regular
// one. The rows are the PRINTED ones (walkerRowCount): every loyalty
// ability is a row, and a run of static abilities shares one — The
// Wandering Emperor NEO #303 (Flash + a static + three abilities) prints
// four rows on the tall frame, Jace, Mirror Mage ZNR #281 and Vivien,
// Monsters' Advocate IKO #277 (two statics + two abilities) three on the
// regular one (checked on the scans of all 210 printings the registry's
// borderless/planeswalker rule matches, 2026-09-29: 206 print the box this
// count picks; Gideon Blackblade MED #WS2 sets its two statics in two rows
// and Comet UNF #275 / #526 its die-roll table on the tall box, and Nicol
// Bolas, Dragon-God PS19 #207 four rows on the regular one — the registry's
// WALKER_ROW_BOX_PINS, `nearest`). Keyed by kind, then the regular frame →
// its tall dress.
//
// Always automatic, in every path: the tall frame is no choice of its own
// (the picker's one Borderless Planeswalker chip stands for both, like the
// Artifact type word's token frame), the creator follows the rows as they
// change (followWalkerRows), a Frame or Variations pick lands on the one
// the rows pick, and the import (lib/scryfall/frame-signatures.ts), the
// import chooser (frameFitsImport) and the AI's frame pick
// (lib/creator/frame-random.ts) take the same rule. An unverified tall
// frame never replaces a verified one: the card keeps its frame and the
// creator says so, as the token text box does.
//
// The twins themselves are keyed by TEMPLATE (TODO 5.13a,
// lib/cards/walker-row-twins.ts WALKER_ROW_TWINS: the double-faced walker
// bodies have twins too, and a BACK body has no kind); a card follows its
// rows here only on the template of its OWN kind — the planeswalker kind's
// regular frame; a walker FRONT body's (5.13b+) the double-faced kind's
// (dfcKindFor) — so a card of another kind on one of these frames is left
// alone, as before.
export { TALL_WALKER_MIN_ROWS, walkerRowCount };

/** The kind whose cards wear a twin's regular template as their own: a
 *  double-faced FRONT body's kind, no kind for a back body (no card's
 *  template), else the planeswalker kind. */
function rowTwinKind(template: FrameTemplate): CardKind | null {
  const body = dfcBodyOf(template);
  if (body) return body.role === "front" ? dfcKindFor(template) : null;
  return "planeswalker";
}

/** The kind's row dresses, regular → tall (read lazily: dfcKindFor's
 *  tables are declared further down this module). */
let rowDresses: Partial<Record<CardKind, Partial<Record<FrameTemplate, FrameTemplate>>>> | null = null;
function rowDressesOf(kind: CardKind): Partial<Record<FrameTemplate, FrameTemplate>> {
  if (!rowDresses) {
    rowDresses = {};
    for (const [regular, tall] of Object.entries(WALKER_ROW_TWINS) as [FrameTemplate, FrameTemplate][]) {
      const owner = rowTwinKind(regular);
      if (owner) rowDresses[owner] = { ...rowDresses[owner], [regular]: tall };
    }
  }
  return rowDresses[kind] ?? {};
}

/** True when the template is a frame the kind wears by its row count (the
 *  tall borderless planeswalker): the pickers don't offer it. */
export function isRowDress(kind: CardKind, template: FrameTemplate): boolean {
  return Object.values(rowDressesOf(kind)).includes(template);
}

/** True when the template has a row dress (the regular borderless
 *  planeswalker): the Variations section says the box follows the rows. */
export function hasRowDress(kind: CardKind, template: FrameTemplate): boolean {
  return rowDressesOf(kind)[template] !== undefined;
}

/** The frame a row dress re-dresses (m15borderlesspwtall →
 *  m15borderlesspw); any other template as it is — what the Variations
 *  chips compare against. */
export function rowDressBaseFor(kind: CardKind, template: FrameTemplate): FrameTemplate {
  for (const [base, tall] of Object.entries(rowDressesOf(kind)) as [FrameTemplate, FrameTemplate][]) {
    if (template === tall) return base;
  }
  return template;
}

/**
 * The frame the ability rows pick for a card on `template`: on the regular
 * borderless planeswalker or its tall dress, the tall one for
 * TALL_WALKER_MIN_ROWS rows or more (walkerRowCount) and the regular one
 * otherwise; any other template (m15pw, a showcase, every other kind) as it
 * is.
 */
export function walkerRowsFrameFor(kind: CardKind, template: FrameTemplate, rows: number): FrameTemplate {
  for (const [base, tall] of Object.entries(rowDressesOf(kind)) as [FrameTemplate, FrameTemplate][]) {
    if (template !== base && template !== tall) continue;
    return rows >= TALL_WALKER_MIN_ROWS ? tall : base;
  }
  return template;
}

/** True when the template is the one the rows pick (walkerRowsFrameFor). */
export function walkerRowsFrameFits(kind: CardKind, template: FrameTemplate, rows: number): boolean {
  return walkerRowsFrameFor(kind, template, rows) === template;
}

/**
 * walkerRowsFrameFits where the tall box may not be published: the REGULAR
 * twin also fits four rows or more while its tall twin isn't `available`
 * (published / verified in the card's colour) — the box the card wore before
 * the tall one existed, its rows set shorter, as the creator keeps it ("an
 * unverified tall frame never replaces a verified one"; TODO 4.7's tall
 * walker: m15pw is every walker's standard and the import's landing, so it
 * may never become unreachable for a four-row walker while m15pwtall waits
 * for its ticks). Never the other way: a tall box stands in for nothing.
 */
export function walkerRowsFrameFitsWhere(
  kind: CardKind,
  template: FrameTemplate,
  rows: number,
  available: (template: FrameTemplate) => boolean,
): boolean {
  const picked = walkerRowsFrameFor(kind, template, rows);
  if (picked === template) return true;
  return rowDressBaseFor(kind, picked) === template && !available(picked);
}

/**
 * The frame the rows pick on `template` where the tall box may not be
 * `available` (published / verified in the card's colour): walkerRowsFrameFor,
 * the REGULAR twin standing in for a tall one that isn't — what the card
 * wore before the tall box existed, its rows set shorter (TODO 4.7's tall
 * walker: never a refusal, so nothing is said). Any other template as
 * walkerRowsFrameFor answers. The creator's follow, the frame pickers, the
 * colour chips and the import's landing read it.
 */
export function walkerRowsFrameWhere(
  kind: CardKind,
  template: FrameTemplate,
  rows: number,
  available: (template: FrameTemplate) => boolean,
): FrameTemplate {
  const picked = walkerRowsFrameFor(kind, template, rows);
  const regular = rowDressBaseFor(kind, picked);
  return regular !== picked && !available(picked) ? regular : picked;
}

/** The regular twin a TALL walker box stands in with (m15pwtall →
 *  m15pw, m15borderlesspwtall → m15borderlesspw, TODO 4.7's tall walker);
 *  null for any other template. */
export function walkerTallStandIn(template: FrameTemplate): FrameTemplate | null {
  const twins = walkerRowTwinsOf(template);
  return twins && twins.tall === template ? twins.regular : null;
}

/**
 * The creator's row follow: when the walker's rows change, the frame they
 * now pick, or null to leave the frame alone (not a row-dressed frame, or
 * already the right one). Unlike the token text box there is no manual pick
 * to respect — the tall box has no chip of its own.
 */
export function followWalkerRows(input: {
  kind: CardKind;
  template: FrameTemplate;
  rows: number;
  /** Where the tall box may not be published (walkerRowsFrameWhere): the
   *  regular twin stands in for it, silently. Absent: every frame is. */
  available?: (template: FrameTemplate) => boolean;
}): FrameTemplate | null {
  const next = walkerRowsFrameWhere(input.kind, input.template, input.rows, input.available ?? (() => true));
  return next === input.template ? null : next;
}

/** withTypeWord for the artifact frame a creature borrows (TODO 1.7). */
export function withArtifactWord(supertype: string | null | undefined): string {
  return withTypeWord(supertype, "Artifact");
}

/** withoutTypeWord for the artifact frame — undoes withArtifactWord. */
export function withoutArtifactWord(supertype: string | null | undefined): string {
  return withoutTypeWord(supertype, "Artifact");
}

/** All frames offered for a kind, across every era, in gallery display
 *  order: border-era standards (+ their skin variants — under the M15
 *  standard, the M15 treatments last) oldest→newest, then layout
 *  templates, then showcase treatments. There is deliberately NO
 *  fallback here — an era with no frame for the kind simply doesn't appear,
 *  which removes the picker's dead ends by construction. */
export function framesForKind(
  kind: CardKind,
  verifiedKeys: ReadonlySet<string>,
): FrameChoice[] {
  const def = KIND_DEFS[kind];
  const colors = (t: FrameTemplate) =>
    FRAME_COLOR_KEYS.filter((k) => isFrameComboAvailable(t, k, verifiedKeys));

  // Layout kinds are exactly their template family (all M15-era today) —
  // each with its skins, the Variations section's (the Prepare frame's
  // extended-art dress, TODO 4.27b).
  if (def.layoutTemplates) {
    return def.layoutTemplates.flatMap((t) => [
      { template: t, era: eraForTemplate(t), group: "layout" as const, availableColorKeys: colors(t) },
      ...(TEMPLATE_SKIN_VARIANTS[t] ?? []).map((skin) => ({
        template: skin,
        era: eraForTemplate(t),
        group: "skin" as const,
        availableColorKeys: colors(skin),
      })),
    ]);
  }
  // The emblem (TODO 6.23) comes out of this loop as the M15 era's one
  // emblem frame alone: no other era prints today's emblem, it has no
  // skins, and as an exclusive kind it refuses every showcase.
  const out: FrameChoice[] = [];
  for (const era of FRAME_ERA_VALUES) {
    if (era === "showcase") continue; // appended below, after border eras
    const standard = ERA_TYPE_FRAME[era]?.[def.cardType];
    if (!standard) continue;
    out.push({
      template: standard,
      era,
      group: "standard",
      availableColorKeys: colors(standard),
    });
    // Skins re-dress a specific BASE frame with identical geometry
    // (m15snow → m15, m15snowland → m15land, m15tokenartifact → m15token),
    // so each era standard brings exactly its own variants — plus the
    // frames this kind borrows for it (m15artifact under a creature's m15).
    for (const skin of skinVariantsFor(kind, standard)) {
      out.push({
        template: skin,
        era,
        group: "skin",
        availableColorKeys: colors(skin),
      });
    }
  }
  // Showcase treatments dress a standard kind their body draws (stats still
  // gate on type), except where their trade dress says otherwise; the
  // emblem, an exclusive kind, takes none (templateRefusesKind).
  for (const t of SHOWCASE_TEMPLATES) {
    if (templateRefusesKind(t, kind)) continue;
    out.push({
      template: t,
      era: "showcase",
      group: "showcase",
      availableColorKeys: colors(t),
    });
  }
  return out;
}

// Reverse skin map: variant → its base (m15snow → m15). Built from
// TEMPLATE_SKIN_VARIANTS so the two can't drift.
const SKIN_BASE: ReadonlyMap<FrameTemplate, FrameTemplate> = new Map(
  (Object.entries(TEMPLATE_SKIN_VARIANTS) as [FrameTemplate, FrameTemplate[]][]).flatMap(
    ([base, skins]) => (skins ?? []).map((s) => [s, base] as const),
  ),
);

/** The FRAME-section template a stored template maps to: a skin resolves to
 *  its base, a frame the kind borrows to the standard it re-dresses (the
 *  artifact frame on a creature → m15; on an artifact it IS the standard), a
 *  showcase treatment to the kind's M15 standard (showcase is M15-era trade
 *  dress), everything else to itself. The Variations section owns the
 *  difference between this and the actual template. */
export function baseFrameFor(
  kind: CardKind,
  template: FrameTemplate,
): FrameTemplate {
  // A frame the kind borrows maps to the standard it re-dresses FIRST: the
  // borderless artifact dress is m15artifact's skin, but a creature borrows
  // it under its own M15 standard.
  for (const [base, borrowed] of Object.entries(BORROWED_VARIATIONS[kind] ?? {})) {
    if ((borrowed ?? []).includes(template)) return base as FrameTemplate;
  }
  // …and a kind's own skin of a shared base (the Nyx dress on an
  // enchantment, TODO 4.7).
  for (const [base, skins] of Object.entries(KIND_SKIN_VARIANTS[kind] ?? {})) {
    if ((skins ?? []).includes(template)) return base as FrameTemplate;
  }
  const skinBase = SKIN_BASE.get(template);
  if (skinBase) return skinBase;
  // …and an M15 treatment (extended art, the textless frames, a full-art
  // basic) to the same standard: it is that standard's variation.
  if (isTreatmentBody(template)) {
    return standardFrameFor("m15", KIND_DEFS[kind].cardType) ?? template;
  }
  return template;
}

// Every (template, colour) key — the "everything is published" set used to
// ask which kinds a template can dress at all, independent of verification.
const ALL_COMBO_KEYS: ReadonlySet<string> = new Set(
  FRAME_TEMPLATE_VALUES.flatMap((t) =>
    FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)),
  ),
);

/** True when the template is in the kind's gallery at all (any era, skin
 *  or showcase treatment), ignoring the verification gate. Used to refuse a
 *  reference printing whose kind the frame can't render (a creature pinned
 *  on the saga frame). */
export function templateSupportsKind(
  template: FrameTemplate,
  kind: CardKind,
): boolean {
  return framesForKind(kind, ALL_COMBO_KEYS).some(
    (choice) => choice.template === template,
  );
}

/** True when the template has at least one PUBLISHED color. */
export function templateHasAvailableColor(
  template: FrameTemplate,
  verifiedKeys: ReadonlySet<string>,
): boolean {
  return FRAME_COLOR_KEYS.some((k) =>
    isFrameComboAvailable(template, k, verifiedKeys),
  );
}

/** The first gallery frame for a kind with any published color, or null when
 *  the whole kind is unpublished. Kind selection falls back through this so
 *  picking a card type can never land on an unverified frame. */
export function firstAvailableFrame(
  kind: CardKind,
  verifiedKeys: ReadonlySet<string>,
): FrameChoice | null {
  return (
    framesForKind(kind, verifiedKeys).find(
      // A layout skin is never the default (isLayoutSkin, TODO 4.27b), nor
      // is a frame that is a pick only (PICK_ONLY_FRAMES: the MH2 sketch
      // walker alone never lights the Planeswalker chip, TODO 4.67) — nor
      // any SHOWCASE frame (owner 2026-12-05): no showcase is a kind's
      // stand-in (resolvePublishedFrame), so none lights its chip either, or
      // a lit chip led to "unavailable".
      (f) => f.availableColorKeys.length > 0 && !isLayoutSkin(f.template) && !isPickOnlyFrame(f.template) && f.group !== "showcase",
    ) ?? null
  );
}

/** True when the kind has at least one published frame — drives the kind
 *  chips' enable/disable in the creator. A double-faced kind (TODO 5.1a)
 *  needs a colour verified on a FRONT body AND on the DEFAULT back body
 *  the kind's default family derives (bodyFor with DEFAULT_DFC_ICON — a
 *  front with no verified back could not be saved with its back): until
 *  both are ticked the chip stays dark ("Frames awaiting verification"). */
export function kindHasAvailableFrame(
  kind: CardKind,
  verifiedKeys: ReadonlySet<string>,
): boolean {
  if (firstAvailableFrame(kind, verifiedKeys) === null) return false;
  const dfc = DFC_KIND_LAYOUT[kind];
  if (!dfc) return true;
  const back = bodyFor(dfc, "back", "creature", DEFAULT_DFC_ICON);
  return back !== null && templateHasAvailableColor(back, verifiedKeys);
}

/** The double-faced kinds and their layout (lib/cards/dfc.ts): the
 *  Transform kind (5.1a) and the Modal kind (named by 5.2, its bodies
 *  5.1b's). */
const DFC_KIND_LAYOUT: Partial<Record<CardKind, DfcLayout>> = { transform: "transform", mdfc: "modal" };

/** The layout of a double-faced kind, or null for every other kind — the
 *  ONE place the creator asks "does this kind have a back face of its own"
 *  (the forced back face, the back-face panel, the derived back body). */
export function dfcLayoutForKind(kind: CardKind): DfcLayout | null {
  return DFC_KIND_LAYOUT[kind] ?? null;
}

/** Whether a NEW saga may have two faces (TODO 5.5 (b), the Card step's
 *  Faces row): the double-faced saga front is published in some colour AND
 *  so is the default back body (bodyFor with DEFAULT_DFC_ICON — a front
 *  with no verified back could not be saved with its back), as the
 *  Transform kind's chip asks (kindHasAvailableFrame). */
export function sagaTwoFacesAvailable(verifiedKeys: ReadonlySet<string>): boolean {
  if (!templateHasAvailableColor("sagadfcfront", verifiedKeys)) return false;
  const back = bodyFor("transform", "back", "creature", DEFAULT_DFC_ICON);
  return back !== null && templateHasAvailableColor(back, verifiedKeys);
}

/** The double-faced layout of a CARD of `kind` on `template`: its kind's
 *  (Transform, Modal) — or, on the Saga kind, the double-faced saga front's
 *  (TODO 5.5 (b)): a saga on `sagadfcfront` is a transform front with a back
 *  of its own, a saga on `saga` has none. (The battle's optional back is
 *  lib/creator/battle-back.ts's.) */
export function dfcLayoutForCard(kind: CardKind, template: FrameTemplate | string | null | undefined): DfcLayout | null {
  const own = dfcLayoutForKind(kind);
  if (own) return own;
  return kind === "saga" && isSagaFront(template) ? "transform" : null;
}

/** The kind whose structured ROWS a card's FRONT edits and saves (TODO
 *  5.13d): a double-faced card whose front face is a PLANESWALKER (Garruk
 *  Relentless, Rowan // Will) edits loyalty rows as the Planeswalker kind
 *  does — keyed by the FRONT face's type, never by `kind === "planeswalker"`
 *  alone — and every other card its own kind. The row editor, the save
 *  (submittedRulesOf), the form's checks and the hydration of an edit read
 *  it; what the card IS stays `kind`. */
export function rowsKindOf(kind: CardKind, cardType: string | null | undefined): CardKind {
  return dfcLayoutForKind(kind) !== null && dfcFaceKindOf(cardType) === "walker" ? "planeswalker" : kind;
}

/** rowsKindOf from a card's type and template (kindFromCard first). */
export function rowsKindFromCard(
  cardType: CardType | "" | null | undefined,
  template: FrameTemplate | string | null | undefined,
): CardKind {
  return rowsKindOf(kindFromCard(cardType, template), cardType);
}

/** The front BODY a double-faced kind's card wears for a face type (the
 *  land front for a land, the spell front otherwise), or null for a kind
 *  with no bodies (none since 5.1b's modal pair; a wave-2 kind until its
 *  rows exist) — what the Card step's face-type row writes beside the
 *  type. A borderless card (TODO 5.7: `look`) stays borderless: null where
 *  that look has no body for the type (a land front). */
export function dfcFrontBodyFor(
  kind: CardKind,
  cardType: CardType | "" | null | undefined,
  look: DfcLook = DEFAULT_DFC_LOOK,
): FrameTemplate | null {
  const layout = dfcLayoutForKind(kind);
  return layout ? bodyFor(layout, "front", cardType || null, DEFAULT_DFC_ICON, look) : null;
}

/** True when a double-faced FRONT body (TODO 5.1a) dresses a card of
 *  `kind` as that kind's card type: the Transform kind draws the types in
 *  LAYOUT_KIND_CARD_TYPES.transform (a creature, an artifact, an
 *  enchantment, a land, an instant, a sorcery — a 2015-frame transform
 *  printing's front face as kindFromScryfall reads it today), on the land
 *  front only a land, on the spell front everything else. The creator's
 *  gallery never lists the body under those kinds (a card on it IS the
 *  Transform kind, kindFromCard), so templateSupportsKind says no; the
 *  signature registry and the reference pin check ask this instead. */
export function dfcFrontDressesKind(template: FrameTemplate, kind: CardKind): boolean {
  const body = dfcBodyOf(template);
  if (body?.role !== "front") return false;
  const dfcKind = dfcKindFor(template);
  if (!dfcKind || !KIND_DEFS[dfcKind].layoutTemplates?.includes(template)) return false;
  const cardType = KIND_DEFS[kind].cardType;
  if (KIND_DEFS[kind].layoutTemplates) return false;
  if (!(LAYOUT_KIND_CARD_TYPES[dfcKind as LayoutKind] ?? []).includes(cardType)) return false;
  // The land front a land, a walker front (TODO 5.13a) a planeswalker, the
  // spell front everything else.
  return dfcBodyFaceKind(template) === dfcFaceKindOf(cardType);
}

/** The double-faced kind a BODY belongs to — a front body's own kind, or
 *  the kind whose cards a BACK body dresses the back of (a back body is
 *  never a card's template, so templateSupportsKind says no: the
 *  walkthrough and the admin tools start a back body's card on this kind
 *  and flip to the back, TODO 5.0b). Null for every other template. */
export function dfcKindFor(template: FrameTemplate): CardKind | null {
  const body = dfcBodyOf(template);
  // (The battle front is the Battle kind's own frame, the double-faced saga
  // front the Saga kind's — TODO 5.5.)
  const layout = body && !body.battle && !body.saga ? body.layout : null;
  if (!layout) return null;
  return (Object.entries(DFC_KIND_LAYOUT) as [CardKind, DfcLayout][]).find(([, l]) => l === layout)?.[0] ?? null;
}

// ---------------------------------------------------------------------------
// Basic-land auto-identity — picking the Land kind starts you on a real
// basic (name + Basic supertype + subtype), which is what makes the big
// mana symbol render immediately. The seed follows the frame color while
// untouched and is cleared when the user leaves the Land kind, so it can
// never overwrite a name the user typed.
//
// The seed must never OUTLIVE the user's intent either: a land renamed to
// anything but a basic's name becomes a nonbasic (the Basic supertype and
// the seed's subtype are dropped so the rules text box appears), and an
// import always writes its own supertype/subtypes over the seed. Before
// this, "Command Tower" typed over a seeded Plains kept "Basic — Plains"
// and printed a big symbol with no text (feedback, 2026-09-14).
// ---------------------------------------------------------------------------

export type BasicLandSeed = {
  title: string;
  supertype: string;
  subtypes_text: string;
};

/** The identity the creator seeds for a land of the given frame color
 *  ("c" → Wastes, which is "Basic Land" with NO land type). "m" has no
 *  basic — multicolor lands are nonbasics the user names themselves — so it
 *  returns null. */
export function basicLandSeedForColorKey(key: string): BasicLandSeed | null {
  const name = basicLandNameForColorKey(key);
  if (!name) return null;
  return {
    title: name,
    supertype: "Basic",
    subtypes_text: name === "Wastes" ? "" : name,
  };
}

/** True when the identity fields are untouched (all empty) or still exactly
 *  match one of the auto-seeds — the only states the creator is allowed to
 *  rewrite (color-follow, or cleanup on leaving the Land kind). */
export function isSeedableLandIdentity(v: BasicLandSeed): boolean {
  const title = v.title.trim();
  const supertype = v.supertype.trim();
  const subtypes = v.subtypes_text.trim();
  if (!title && !supertype && !subtypes) return true;
  return Object.values(BASIC_LAND_NAME_BY_KEY).some(
    (name) =>
      title === name &&
      supertype === "Basic" &&
      // Wastes seeds no subtype; a legacy draft may still carry "Wastes".
      (subtypes === name || (name === "Wastes" && subtypes === "")),
  );
}

/** Split the creator's comma/newline subtype field (mirrors parseSubtypes
 *  without the React-free module needing to import it). */
function splitSubtypes(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((piece) => piece.trim())
    .filter(Boolean);
}

/** True when the identity still carries the seed's basic-ness — a Basic
 *  supertype with, at most, ONE subtype that is itself a basic land type
 *  (the seed's own). A user-typed "Forest Island" or "Legendary" is not a
 *  seed residue and is left alone. */
export function landIdentityHasBasicSeed(v: BasicLandSeed): boolean {
  if (!hasBasicSupertype(v.supertype)) return false;
  const parts = splitSubtypes(v.subtypes_text);
  if (parts.length === 0) return true;
  return parts.length === 1 && basicSubtypeManaKey(parts) !== null;
}

/** The identity of the same card as a NONBASIC land: "Basic" leaves the
 *  supertype, and a lone seed subtype (Plains/…/Wastes) is dropped —
 *  anything the user typed themselves survives. */
export function toNonbasicLandIdentity(v: BasicLandSeed): BasicLandSeed {
  const supertype = v.supertype
    .replace(/\bbasic\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const parts = splitSubtypes(v.subtypes_text);
  const subtypes_text =
    parts.length === 1 && basicSubtypeManaKey(parts) !== null
      ? ""
      : parts.join(", ");
  return { title: v.title, supertype, subtypes_text };
}

/** The identity of the same card as a BASIC land of the given frame color:
 *  "Basic" joins the supertype and, when no basic land type is present yet,
 *  the color's basic type becomes the subtype (none for Wastes). Returns
 *  null for the multicolor key — no basic is multicolor. */
export function toBasicLandIdentity(
  v: BasicLandSeed,
  colorKey: string,
): BasicLandSeed | null {
  const name = basicLandNameForColorKey(colorKey);
  if (!name) return null;
  const supertype = hasBasicSupertype(v.supertype)
    ? v.supertype.trim()
    : ["Basic", v.supertype.trim()].filter(Boolean).join(" ");
  const parts = splitSubtypes(v.subtypes_text);
  const subtypes_text =
    basicSubtypeManaKey(parts) !== null || name === "Wastes"
      ? parts.join(", ")
      : [name, ...parts].join(", ");
  return { title: v.title, supertype, subtypes_text };
}

/** Should the creator drop the seed because the user renamed the land?
 *  Only for a non-empty title that isn't a basic's name, on an identity
 *  that still carries the seed. */
export function shouldClearBasicSeedForTitle(v: BasicLandSeed): boolean {
  if (!v.title.trim() || isBasicLandTitle(v.title)) return false;
  return landIdentityHasBasicSeed(v);
}

// ---------------------------------------------------------------------------
// Kind changes — the ONLY writer of frame_style.template in the new flow
// ---------------------------------------------------------------------------

export type KindChangePatch = {
  card_type: CardType;
  template: FrameTemplate;
  /** Present (true) when entering a kind whose frame paints an intrinsic
   *  second face — the form force-enables the back-face editor. */
  has_back_face?: true;
};

export type KindChangePlan =
  | {
      action: "apply";
      patch: KindChangePatch;
      /** True where the plan keeps a TREATMENT across the change
       *  (treatmentFrameForKindChange): the creator takes it only where that
       *  frame is published in the card's colour, else plans again with
       *  `keepTreatment: false` — never a silent stand-in. */
      treatment?: true;
    }
  | {
      action: "confirm";
      reason: "era-lacks-kind";
      /** User-facing prompt copy for the confirm dialog. */
      message: string;
      patch: KindChangePatch;
    };

/** A treatment's body of its own for a kind its base frame can't dress
 *  (TODO 4.5b): base → kind → body. A showcase that prints walkers gets its
 *  walker as a NEW template (never the anatomy added to the base, the
 *  kind gate's rule 1), and the creator's kind change keeps the treatment
 *  across the two (treatmentFrameForKindChange). A body with row twins is
 *  named by its REGULAR height (the rows pick the tall one). */
export const TREATMENT_KIND_BODIES: Readonly<Partial<Record<FrameTemplate, Partial<Record<CardKind, FrameTemplate>>>>> = {
  // The Tarkir ghostfire walker (TODO 4.5b b3): TDM #399 / #401.
  tarkirghostfire: { planeswalker: "tarkirghostfirepw" },
};

/** The kinds a treatment's body goes back to its BASE for: the kinds a
 *  spell showcase prints (TDM's ghostfire run: creatures and enchantments,
 *  and the base dresses the other spells as M15 does). A land, a token or
 *  any other kind made from the body is planned as from the base itself
 *  (the era rule: confirm the M15 frame) — never the full treatment on a
 *  kind no print wears it on. */
const TREATMENT_BASE_RETURN_KINDS: ReadonlySet<CardKind> = new Set<CardKind>([
  "creature",
  "instant",
  "sorcery",
  "artifact",
  "enchantment",
]);

/**
 * The frame a kind change keeps a TREATMENT on (TODO 4.5b): from the
 * treatment's base onto its body for the new kind (a ghostfire creature
 * made a planeswalker → the ghostfire walker), and from a body (either
 * height) back onto the base, or onto another of its bodies, when that
 * dresses the new kind (the ghostfire walker made a creature → the
 * ghostfire) for a spell kind (TREATMENT_BASE_RETURN_KINDS). Null otherwise
 * — a change between two kinds the base itself dresses, into a land, a
 * token or any kind the treatment has nothing for, is planned as before
 * (planKindChange).
 */
export function treatmentFrameForKindChange(template: FrameTemplate, next: CardKind): FrameTemplate | null {
  const regular = walkerTallStandIn(template) ?? template;
  for (const [base, bodies] of Object.entries(TREATMENT_KIND_BODIES) as [FrameTemplate, Partial<Record<CardKind, FrameTemplate>>][]) {
    const bodyList = Object.values(bodies);
    if (template === base) return bodies[next] ?? null;
    if (!bodyList.includes(regular)) continue;
    const body = bodies[next];
    if (body) return body === regular ? template : body;
    return TREATMENT_BASE_RETURN_KINDS.has(next) && !templateRefusesKind(base, next) ? base : null;
  }
  return null;
}

/** Plan the state transition for an explicit kind change. Stays in the
 *  current frame's era when it has an equivalent frame for the new kind
 *  (m15 creature → m15pw); otherwise returns a CONFIRM plan that falls
 *  forward to the M15 era only if the user accepts — never silently.
 *  A treatment with a body of its own for the new kind keeps the card on
 *  it (treatmentFrameForKindChange, TODO 4.5b: the ghostfire ↔ its walker),
 *  marked `treatment` — the creator takes it only where it is published in
 *  the card's colour and else asks again with `keepTreatment: false`.
 *  Everything not in the patch is untouched by design: title, text, art,
 *  cost, and colors always survive a kind change. */
export function planKindChange(
  next: CardKind,
  current: {
    cardType: CardType | "" | null | undefined;
    template: FrameTemplate | string | null | undefined;
  },
  opts: { keepTreatment?: boolean } = {},
): KindChangePlan {
  const def = KIND_DEFS[next];
  const backFace = def.inlineSecondFace ? { has_back_face: true as const } : {};

  // Layout kinds are deterministic — one template family. A kind whose
  // family is EMPTY (none since 5.1b's modal pair; a wave-2 kind before its
  // bodies) keeps the card's own template: its chip is dark, and a
  // programmatic pick lands on "frames not published" in the creator rather
  // than on nothing.
  if (def.layoutTemplates) {
    return {
      action: "apply",
      patch: {
        card_type: def.cardType,
        template: def.layoutTemplates[0] ?? normalizeFrameTemplate(current.template),
        ...backFace,
      },
    };
  }

  const treatment = opts.keepTreatment === false ? null : treatmentFrameForKindChange(normalizeFrameTemplate(current.template), next);
  if (treatment) {
    return { action: "apply", patch: { card_type: def.cardType, template: treatment, ...backFace }, treatment: true };
  }

  const era = eraForTemplate(normalizeFrameTemplate(current.template));
  const sameEra = standardFrameFor(era, def.cardType);
  if (sameEra) {
    return {
      action: "apply",
      patch: { card_type: def.cardType, template: sameEra, ...backFace },
    };
  }

  // The era can't frame this kind (Classic has no planeswalker; showcase has
  // no type mapping). M15 frames every kind — but switching era is the
  // user's call, not ours.
  const fallback = standardFrameFor("m15", def.cardType);
  return {
    action: "confirm",
    reason: "era-lacks-kind",
    message: `${FRAME_ERA_LABELS[era]} has no ${def.label} frame — switch to the M15 ${def.label} frame?`,
    // M15 covers every card type, so fallback can't be null; the ?? only
    // satisfies the type system.
    patch: {
      card_type: def.cardType,
      template: fallback ?? "m15",
      ...backFace,
    },
  };
}
