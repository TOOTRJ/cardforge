// Per-field AI generation ("fill") — the client-safe half. The creator's AI
// dialog lets the user tick exactly which fields the AI should generate;
// every unticked field is pinned as fixed context so the design stays
// coherent around it, and is never overwritten (owner decision 2026-09-16).
// Pure and React-free: shared by the dialog, the form, the job planner and
// the unit tests.

import {
  FRAME_TEMPLATE_VALUES,
  type CardType,
  type ColorIdentity,
  type FrameTemplate,
  type Rarity,
} from "@/types/card";
import { buildTypeLine } from "@/lib/cards/card-display";
import { stationFillNote } from "@/lib/ai/station-design";
import { levelerFillNote } from "@/lib/ai/leveler-design";
import { prototypeFillNote } from "@/lib/ai/prototype-design";
import { classCaseFillNote } from "@/lib/ai/class-case-design";
import { fuseFillNote } from "@/lib/ai/fuse-design";
import { ROOM_DOOR_FILL_NOTE } from "@/lib/ai/room-design";
import type { FillSecondPart, LockedSecondPart } from "@/lib/ai/layout-design";
import { keptPartFillNote, type KeptOtherPart } from "@/lib/ai/two-part-fill";
import { stripTextMarkup } from "@/lib/cards/text-markup";

export const CARD_FILL_FIELDS = [
  "title",
  "art",
  "card_type",
  "color_identity",
  "cost",
  "rarity",
  "rules_text",
  "flavor_text",
  "stats",
  "tags",
] as const;

export type CardFillField = (typeof CARD_FILL_FIELDS)[number];

/** Fields that only exist while CREATING a card — edit and remix lock the
 *  card's structure (lib/creator/revise.ts), so they are never offered. */
export const CREATE_ONLY_FILL_FIELDS: readonly CardFillField[] = [
  "card_type",
  "color_identity",
];

/** The fields an emblem has none of (CR 114, TODO 6.23): the fill dialog
 *  never offers them on an open emblem — the save would drop a generated
 *  cost or colour anyway, and a new emblem is common. */
export const EMBLEM_UNFILLED_FIELDS: readonly CardFillField[] = [
  "cost",
  "rarity",
  "color_identity",
  "stats",
];

/** The fields the fill dialog leaves out for a card of `kind` on
 *  `template`: an emblem's (EMBLEM_UNFILLED_FIELDS); none for any other
 *  card. (The Prototype frame's rules text is filled in its shape since the
 *  frame's AI PR, TODO 4.7: `prototype_text` — a Class's or a Case's since
 *  TODO 4.5e PR 4, owner Q6 (a): `class_text` / `case_text` — and the fuse
 *  dress's since its AI PR, TODO 4.7's fuse: `fuse_text`.) */
export function fillHiddenFieldsFor(kind: string | null | undefined, template: string | null | undefined): readonly CardFillField[] | undefined {
  void template;
  if (kind === "emblem") return EMBLEM_UNFILLED_FIELDS;
  return undefined;
}

export const FILL_FIELD_LABELS: Record<CardFillField, string> = {
  title: "Title",
  art: "Artwork",
  card_type: "Card type",
  color_identity: "Colors",
  cost: "Mana cost",
  rarity: "Rarity",
  rules_text: "Rules text",
  flavor_text: "Flavor text",
  stats: "Power / toughness",
  tags: "Tags",
};

/**
 * The frame a fill's request names for its ART (TODO 4.48b, the route's
 * `art_frame`): the creator's current template when the art is wanted and
 * the card type is kept — a fill that writes the type picks its own frame
 * with it. Only a known template is sent (a retired name on an older card
 * is left out; the route drops anything else too), and the job reads it for
 * the picture's shape alone.
 */
export function fillArtFrameOf(
  want: readonly CardFillField[],
  template: string | null | undefined,
): FrameTemplate | undefined {
  if (!want.includes("art") || want.includes("card_type")) return undefined;
  return template && (FRAME_TEMPLATE_VALUES as readonly string[]).includes(template)
    ? (template as FrameTemplate)
    : undefined;
}

/** Default tick-sets for each entry point. */
export const FILL_PRESETS = {
  /** The Start-with hero tile: everything. */
  all: [...CARD_FILL_FIELDS] as CardFillField[],
  /** "Generate AI artwork and title" beside Choose file (Identity step). */
  artAndTitle: ["title", "art"] as CardFillField[],
  /** The Text & stats step's button — that step's own fields. */
  textStep: ["cost", "rarity", "rules_text", "flavor_text", "stats"] as CardFillField[],
} as const;

/** The current form values the designer must respect — everything the user
 *  has NOT asked to regenerate. Strings are trimmed by the caller. */
export type CardFillLocked = {
  title?: string;
  cost?: string;
  card_type?: CardType;
  supertype?: string;
  subtypes?: string[];
  rarity?: Rarity;
  color_identity?: ColorIdentity[];
  rules_text?: string;
  flavor_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  defense?: string;
  tags?: string[];
  /** The card's CURRENT rules text when the rules text is being generated
   *  on a station frame and already has tiers (TODO 4.27a, PR 3) — never
   *  set otherwise, so every other fill's request is what it was. The
   *  designer is told the tiers; a tier left empty is the only thing
   *  written, every other line kept byte for byte (lib/ai/station-design.ts
   *  mergeStationFill). */
  station_text?: string;
  /** The card's CURRENT rules text when the rules text is being generated
   *  for a card on the leveler frame with its kind kept (TODO 4.5e, PR 2) —
   *  never set otherwise. The designer is told the leveler's shape and the
   *  card's two levels; the levels (their lines and power / toughness) are
   *  kept byte for byte and only the Level up line and each level's
   *  abilities are written (lib/ai/leveler-design.ts levelerFillText). */
  leveler_text?: string;
  /** The card's CURRENT rules text when the rules text is being generated
   *  for a card on the Prototype frame with its kind kept (TODO 4.7, the
   *  frame's AI PR) — never set otherwise. The designer is told the
   *  prototype's shape and the card's own Prototype line, which a fill keeps
   *  byte for byte (or, with none yet, a whole prototype's text is written —
   *  lib/ai/prototype-design.ts prototypeFillText). */
  prototype_text?: string;
  /** The card's CURRENT rules text when the rules text is being generated
   *  for a card on a CLASS frame (`class_text`) or a CASE frame
   *  (`case_text`) with its kind kept (TODO 4.5e PR 4, owner Q6 (a)) —
   *  never set otherwise. The designer is told print's shape and the card's
   *  own structure; the structure (a Class's reminder and level lines, a
   *  Case's section words) is kept byte for byte and only its parts are
   *  written (lib/ai/class-case-design.ts classCaseFillText), or the fill
   *  is refused at plan time. */
  class_text?: string;
  case_text?: string;
  /** The card's CURRENT rules text when the rules text is being generated
   *  for a card on the mutate frame with its kind kept whose text opens with
   *  a Mutate line (TODO 4.7's mutate) — never set otherwise. The fill keeps
   *  that line character for character and writes the box under it
   *  (lib/cards/mutate.ts mergeMutateFill), so the receipt of the fill is
   *  the text the creator receives (AI provenance). The designer is told
   *  nothing of it — unchanged by the frame's AI PR, which teaches the shape
   *  to a design for the frame picked (lib/ai/mutate-design.ts). */
  mutate_text?: string;
  /** The card's CURRENT rules text (its left half's) when the rules text is
   *  being generated for a card on the split frame's FUSE dress with its
   *  kind kept (TODO 4.7's fuse, its AI PR) — never set otherwise. The
   *  designer is told the half's shape (fuseFillNote); the SERVER keeps the
   *  half's own Fuse line byte for byte and writes the effect above it —
   *  print's line where it has none (lib/ai/fuse-design.ts mergeFuseFill),
   *  so the bar never empties and the receipt is the text the creator
   *  receives. */
  fuse_text?: string;
  /** True when the rules text is being generated for a Room's LEFT door with
   *  its kind kept (Room PR 2c) — never set otherwise. The designer is told
   *  it is a door (ROOM_DOOR_FILL_NOTE) and the SERVER takes the unlock
   *  reminder out of the text it wrote (withoutRoomReminder: the frame prints
   *  it once), so the receipt is the text the creator receives. */
  room_door?: true;
  /** A two-part card's SECOND part as the maker keeps it (the AI dialog,
   *  PR 2): sent only while the open card is already of the kind asked for,
   *  with the fields the fill is NOT writing. Absent on every other fill. */
  back_face?: LockedSecondPart;
  /** A split, aftermath or Room card's RIGHT part as the maker keeps it,
   *  sent only by a plain Colour or Cost fill (Card type unticked) of a card
   *  already of that kind (TODO 4.27's Room follow-up (e),
   *  lib/ai/two-part-fill.ts): context for the designer, and the colour the
   *  server adds to the card's whole colour. Absent on every other fill. */
  kept_part?: KeptOtherPart;
};

/** Steering for fields that ARE being generated (the dialog's selects). */
export type CardFillSteer = {
  card_type?: CardType;
  rarity?: Rarity;
};

/** What comes back: only the wanted fields are present. Stats travel as a
 *  group. `art_url` / `artist_credit` arrive when artwork was wanted;
 *  `frame_template` when the card type was generated (create only). */
export type CardFillResult = {
  title?: string;
  cost?: string;
  card_type?: CardType;
  supertype?: string | null;
  subtypes?: string[];
  rarity?: Rarity;
  color_identity?: ColorIdentity[];
  rules_text?: string;
  flavor_text?: string | null;
  power?: string | null;
  toughness?: string | null;
  loyalty?: string | null;
  defense?: string | null;
  tags?: string[];
  art_url?: string;
  artist_credit?: string;
  frame_template?: string | null;
  /** Frame-first (the AI dialog): the card was kept on another frame than
   *  the one picked, and why ("Designed as an Enchantment Creature, so it's
   *  on Nyx.") — the creator tells the maker in its one toast. */
  frame_notice?: string;
  deck_id?: string | null;
  /** A two-part card (split, aftermath, adventure, flip, Prepare — the AI
   *  dialog, PR 2): its second part, poured into the creator's own
   *  `back_face.*` paths. Only the fields the frame draws. */
  back_face?: FillSecondPart;
  /** Each part in its own colour (TODO 4.26) on a frame that draws it:
   *  `frame_style.partColor` — on where both parts' colours are verified,
   *  off (the card's whole colour) where they are not. */
  part_color?: boolean;
  /** `frame_style.firstPartColor`: a split / aftermath first half's own
   *  colour where it is not the whole card's (M2). */
  first_part_color?: ColorIdentity[];
};

/** The designer's output shape (a superset of what we keep). */
export type DesignedLike = {
  title: string;
  cost: string;
  card_type: CardType;
  supertype: string | null;
  subtypes: string[];
  rarity: Rarity;
  color_identity: ColorIdentity[];
  rules_text: string;
  flavor_text: string | null;
  power: string | null;
  toughness: string | null;
  loyalty: string | null;
  defense: string | null;
  tags?: string[];
};

/** Keep only the fields the user asked for. Everything else is left to the
 *  form's existing values — the caller never even sees the designer's take
 *  on a pinned field. */
export function pickFillResult(
  designed: DesignedLike,
  want: readonly CardFillField[],
): CardFillResult {
  const has = (f: CardFillField) => want.includes(f);
  const out: CardFillResult = {};
  if (has("title")) out.title = designed.title;
  if (has("cost")) out.cost = designed.cost;
  if (has("card_type")) {
    out.card_type = designed.card_type;
    out.supertype = designed.supertype;
    out.subtypes = designed.subtypes;
  }
  if (has("rarity")) out.rarity = designed.rarity;
  if (has("color_identity")) out.color_identity = designed.color_identity;
  if (has("rules_text")) out.rules_text = designed.rules_text;
  if (has("flavor_text")) out.flavor_text = designed.flavor_text;
  if (has("stats")) {
    out.power = designed.power;
    out.toughness = designed.toughness;
    out.loyalty = designed.loyalty;
    out.defense = designed.defense;
  }
  if (has("tags")) out.tags = designed.tags ?? [];
  return out;
}

/** The prompt line that pins every unticked field. Written so the model
 *  reproduces the pinned values verbatim and designs the rest AROUND them. */
export function fillPromptNote(
  locked: CardFillLocked,
  want: readonly CardFillField[],
): string {
  const has = (f: CardFillField) => want.includes(f);
  const pinned: string[] = [];
  if (!has("title") && locked.title) pinned.push(`title "${locked.title}"`);
  if (!has("card_type")) {
    // A token's line as it prints — "Token Artifact — Treasure" (TODO
    // 3b.15) — so the designer keeps its type words; an emblem's "Emblem"
    // (TODO 6.23).
    const typeLine =
      locked.card_type === "token" || locked.card_type === "emblem"
        ? buildTypeLine({ supertype: locked.supertype, cardType: locked.card_type, subtypes: locked.subtypes })
        : [
            locked.supertype,
            locked.card_type,
            locked.subtypes?.length ? `— ${locked.subtypes.join(" ")}` : null,
          ]
            .filter(Boolean)
            .join(" ");
    if (typeLine) pinned.push(`type line "${typeLine}"`);
  }
  if (!has("color_identity") && locked.color_identity?.length) {
    pinned.push(`color identity ${locked.color_identity.join("/")}`);
  }
  if (!has("cost") && locked.cost) pinned.push(`mana cost ${locked.cost}`);
  if (!has("rarity") && locked.rarity) pinned.push(`rarity ${locked.rarity}`);
  // (The words as printed: an italic span's stars — lib/cards/
  // text-markup.ts, flavour's upright ones too — are never the AI's to read.)
  if (!has("rules_text") && locked.rules_text) {
    pinned.push(`rules text "${stripTextMarkup(locked.rules_text)}"`);
  }
  if (!has("flavor_text") && locked.flavor_text) {
    pinned.push(`flavor text "${stripTextMarkup(locked.flavor_text, "flavor")}"`);
  }
  if (!has("stats")) {
    const stats = [
      locked.power && locked.toughness ? `${locked.power}/${locked.toughness}` : null,
      locked.loyalty ? `loyalty ${locked.loyalty}` : null,
      locked.defense ? `defense ${locked.defense}` : null,
    ].filter(Boolean);
    if (stats.length) pinned.push(`stats ${stats.join(", ")}`);
  }
  const generate = want
    .filter((f) => f !== "art")
    .map((f) => FILL_FIELD_LABELS[f].toLowerCase());
  const lines: string[] = [];
  if (pinned.length > 0) {
    lines.push(
      `This card already exists in part. Keep these EXACTLY as given, reproducing them verbatim in your output: ${pinned.join("; ")}.`,
    );
  }
  // An emblem (CR 114, TODO 6.23) has none of a card's other parts: the
  // designer writes only the lasting effect, never a cost, colour or stats.
  if (!has("card_type") && locked.card_type === "emblem") {
    lines.push(
      'It is an emblem (card_type "emblem"): the lasting effect a planeswalker\'s ability leaves behind, named after that planeswalker. An emblem has no mana cost (use "—"), no color (color_identity ["colorless"]) and no power, toughness, loyalty or defense (null).',
    );
  }
  // A station card whose text already has tiers (TODO 4.27a, PR 3): the
  // designer is told them — and, with a tier left empty, to write that one.
  if (has("rules_text") && locked.station_text) {
    const note = stationFillNote(locked.station_text);
    if (note) lines.push(note);
  }
  // A card on the leveler frame (TODO 4.5e, PR 2): the leveler's shape, and
  // the card's two levels to keep.
  if (has("rules_text") && locked.leveler_text !== undefined) lines.push(levelerFillNote(locked.leveler_text));
  // A card on the Prototype frame (TODO 4.7): the prototype's shape, and the
  // card's own Prototype line to keep.
  if (has("rules_text") && locked.prototype_text !== undefined) lines.push(prototypeFillNote(locked.prototype_text));
  // A card on a Class / Case frame (TODO 4.5e PR 4): print's shape, and the
  // card's own structure to keep.
  if (has("rules_text") && locked.class_text !== undefined) lines.push(classCaseFillNote(locked.class_text, "levels"));
  else if (has("rules_text") && locked.case_text !== undefined) lines.push(classCaseFillNote(locked.case_text, "solve"));
  // A card on the fuse dress (TODO 4.7's fuse): the half's shape — its Fuse
  // line kept by the server.
  if (has("rules_text") && locked.fuse_text !== undefined) lines.push(fuseFillNote(locked.fuse_text));
  // A Room's left door (Room PR 2c): a door's text, never the reminder.
  if (has("rules_text") && locked.room_door) lines.push(ROOM_DOOR_FILL_NOTE);
  // A plain Colour / Cost fill of a split, aftermath or Room card (TODO
  // 4.27's Room follow-up (e)): the left part alone, the right part kept.
  const keptPart = keptPartFillNote(locked, want);
  if (keptPart) lines.push(keptPart);
  if (generate.length > 0) {
    lines.push(
      `Design only: ${generate.join(", ")} — make them fit the kept parts naturally.`,
    );
  } else {
    lines.push(
      "Only the artwork is being generated: describe THIS card's illustration in art_prompt, matching its name and text.",
    );
  }
  return lines.join(" ");
}
