// ---------------------------------------------------------------------------
// Sagas and the two-part cards in the AI engine (the AI dialog redesign,
// PR 2) — the pure half: the kinds and their one frame, the design fields
// the model writes (a saga's chapter ROWS, a two-part card's SECOND PART),
// what the designer is told, what the lint enforces, what the autofix
// repairs, the plan-time fit (every gate the creator's save runs, read here
// before any credit is reserved) and the fill the creator pours into its
// own form paths. No model call, no React, no Supabase
// (tests/unit/ai/layout-design.test.ts).
//
// THE PRINTED SHAPES the rules follow:
//   • Saga — "Enchantment — Saga", no power / toughness; chapters I … VI
//     (most print three), a row may cover two ("I, II — …"); the reminder
//     "(As this Saga enters and after your draw step, add a lore counter.
//     Sacrifice after III.)" sits above the chapters.
//   • Split — two instants / sorceries side by side, each its own name, cost
//     and rules (Fire // Ice).
//   • Aftermath — the same, the lower half beginning "Aftermath (Cast this
//     spell only from your graveyard. Then exile it.)" (Cut // Ribbons).
//   • Room (Room PR 2c, TODO 4.27) — ONE enchantment with two DOORS side by
//     side under one picture (DSK #227 Bottomless Pool // Locker Room, #230,
//     #235): "Enchantment — Room", one type line for both — the right
//     door's type is the left door's, derived at the save (sharedTypeLineOf;
//     the AI never writes it: the door's design is its name, cost and rules
//     text, roomDoorDesignSchema) — each door its own name, mana cost and
//     rules text, no power / toughness. The unlock reminder is printed ONCE,
//     by the frame's band: never in a door's text (the import drops it from
//     each door; normalize, the lint and the autofix here too).
//   • Adventure — a creature, and an instant or sorcery "— Adventure" on its
//     storybook page (Bonecrusher Giant // Stomp).
//   • Prepare — a creature that "enters prepared", and the instant or
//     sorcery on its page it may cast a copy of (SOS #109).
//   • Omen (TODO 4.27, the frame's AI step) — a creature, and the instant or
//     sorcery "— Omen" on its page on the LEFT, cast instead of the creature
//     and then shuffled back into its owner's library (TDM #136 Bloomvine
//     Regent // Claim Territory).
//   • Flip — a (legendary) creature and the flipped (legendary) creature,
//     each with a power / toughness; the flipped side has no mana cost.
//   • Leveler (TODO 4.5e, PR 2) — a creature whose ONE rules text is the
//     Level up line and two levels, each its "LEVEL" line, its power /
//     toughness and its abilities (lib/ai/leveler-design.ts): no field of
//     its own beside the text, no second part.
//   • Prototype (TODO 4.7, the frame's AI PR) — an artifact creature whose
//     ONE rules text opens with its Prototype line, "Prototype {1}{W} — 2/2
//     (reminder)", the card's colour its prototype's
//     (lib/ai/prototype-design.ts): no field of its own beside the text, no
//     second part.
//   • Fuse (TODO 4.7's fuse, its AI PR — owner Q10–Q16, 2026-12-09) — the
//     Split kind on its FUSE frame (a Variations skin the designer is taught,
//     AI_LAYOUT_SKINS): split's two halves, the same card type, each half's
//     rules text ending with Oracle's Fuse line (lib/ai/fuse-design.ts); the
//     dress prints the line once, in its bar.
//
// A second part's field the frame NEVER draws is never written (the
// creator's own rule, lib/creator/second-part-fields.ts): no flavour, artist,
// loyalty or defense on any second part, a power / toughness on a flip side
// only. The card is ONE painting (one credit): split and aftermath show it
// in BOTH halves' windows (owner 2026-10-28, secondHalfSharesPicture); an
// adventure's or Prepare's page, a flip side and a Room's right door have
// no window of their own (the Room's one picture spans both doors).
//
// THE COLOURS. Split, aftermath, Room and flip: the WHOLE card's colour
// covers both parts (owner decision M2 — Fire // Ice is red and blue), each
// half / door in its own colour where both are verified (4.26's part
// colour, as the Room import lands it), else the look off. The PAGE
// kinds — adventure, Prepare, Omen (LAYOUT_PAGE_KINDS) — as their imports
// keep them (owner 2026-12-06, #878's Q1): the card is its CREATURE's
// colour, and the spell on its page is printed in its own, its mana cost's
// (4.26's part colour, `back_face.color_identity`) — TDM #178 Disruptive
// Stormbrood, a green creature with a black Omen, is green with a black
// page. The fit puts the page in its own colour where both are verified,
// else the look off and the spell held to the creature's colour.
// ---------------------------------------------------------------------------

import type { SymbolMeanings } from "@/lib/symbols/symbol-token";
import { z } from "zod";
import { colorWord } from "@/components/cards/frame-layer";
import {
  colorLettersFromWords,
  colorWordsFromLetters,
  deriveColorLetters,
  isNoCost,
  parseManaCost,
  withDrawableSymbols,
  type ColorLetter,
  type LintIssue,
} from "@/lib/ai/mtg-rules";
import { supertypeHasWord, withSupertypeWord, withoutSupertypeWord } from "@/lib/cards/card-display";
import { serializeSaga, sagaFromRulesText } from "@/lib/cards/face-content";
import { frameGateError } from "@/lib/cards/frame-availability";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { cardFieldsFace, frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { drawsPartColor, frameGateColors, partColorFromCost, partColourKeysMissing, partColourVerdict } from "@/lib/cards/part-color";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_COLOR_KEYS, KIND_DEFS, framesForKind } from "@/lib/creator/card-kinds";
import { neverDrawnSecondPartUnits } from "@/lib/creator/second-part-fields";
import { undrawableSymbols, undrawableSymbolsMessage } from "@/lib/validation/card-glyphs";
import { LEVELER_SHAPE_RULES, levelerDesignProblems, repairLevelerText } from "@/lib/ai/leveler-design";
import {
  PROTOTYPE_SHAPE_RULES,
  prototypeDesignProblems,
  prototypeDesignWarnings,
  prototypeFillColors,
  prototypeTextProblems,
  repairPrototypeText,
} from "@/lib/ai/prototype-design";
import { prototypeColorsOfText } from "@/lib/creator/prototype-rows";
import { FUSE_SHAPE_RULES, autofixFuseHalves, fuseTextMiss, lintFuseDesign, normalizeFuseHalves } from "@/lib/ai/fuse-design";
import { isFuseFrame } from "@/lib/cards/fuse-frame";
import { ROOM_REMINDER_TEXT, roomDoorText } from "@/lib/cards/room";
import { roomDoorTypeOf, roomReminderProblem, withoutRoomReminder } from "@/lib/ai/room-design";
import { fuseBarText, isFuseLine } from "@/lib/cards/fuse";
import { FRAME_TEMPLATE_LABELS, TEMPLATE_SKIN_VARIANTS, type CardType, type ColorIdentity, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The kinds
// ---------------------------------------------------------------------------

/** The layout kinds the AI dialog can make, in the creator's chip order.
 *  (The double-faced kinds — and the double-faced saga front — are PR 3;
 *  the leveler, TODO 4.5e PR 2; the Omen and the prototype, their frames'
 *  AI PR — TODO 4.27 / 4.7; the Room, Room PR 2c.) */
export const AI_LAYOUT_KINDS = ["saga", "adventure", "prepare", "omen", "leveler", "prototype", "split", "aftermath", "room", "flip"] as const;
export type AiLayoutKind = (typeof AI_LAYOUT_KINDS)[number];

export function isAiLayoutKind(value: unknown): value is AiLayoutKind {
  return typeof value === "string" && (AI_LAYOUT_KINDS as readonly string[]).includes(value);
}

/** The ONE frame each layout kind is designed on — the kind's first layout
 *  template (never the double-faced saga front). */
export const LAYOUT_TEMPLATE: Readonly<Record<AiLayoutKind, FrameTemplate>> = {
  saga: "saga",
  adventure: "adventure",
  prepare: "prepare",
  omen: "omen",
  leveler: "m15leveler",
  prototype: "prototype",
  split: "split",
  aftermath: "aftermath",
  // The Room (Room PR 2c): the bordered frame only — its borderless dress
  // (m15borderlessroom) is a PICK, never a landing: a fill KEEPS a card
  // already on it where it fits there (layoutSkinOf), and it is no taught
  // skin (AI_LAYOUT_SKINS).
  room: "room",
  flip: "flip",
};

/** The Variations skins of a layout kind's frame the designer is TAUGHT
 *  (TODO 4.7's fuse, owner Q10 (a)): offered on the AI dialog's frame row
 *  beside the kind's own frame — "Split | Fuse" — and designed for by name
 *  (layoutDesignTemplate). Any other skin (the extended-art Prepare dress,
 *  the textured saga, the sketch aftermath) is never offered: a fill only
 *  KEEPS a card already on one where it fits there (layoutSkinOf). */
export const AI_LAYOUT_SKINS: Readonly<Partial<Record<AiLayoutKind, readonly FrameTemplate[]>>> = {
  split: ["fuse"],
};

/**
 * The frame a layout fill is DESIGNED for: a taught skin (AI_LAYOUT_SKINS)
 * the maker picked in the dialog — or, with no frame picked ("Surprise me"),
 * the taught skin the card already wears (a fill keeps it where it fits:
 * layoutFrameFitOf); else the kind's own frame, its prompt what it always
 * was (the Split frame picked on a fuse card included: the maker's pick).
 */
export function layoutDesignTemplate(
  kind: AiLayoutKind,
  picked: string | null | undefined,
  current: string | null | undefined,
): FrameTemplate {
  const taught: readonly string[] = AI_LAYOUT_SKINS[kind] ?? [];
  if (picked && taught.includes(picked)) return picked as FrameTemplate;
  if ((!picked || picked === "random") && current && taught.includes(current)) return current as FrameTemplate;
  return LAYOUT_TEMPLATE[kind];
}

/** The card types the FIRST part may be (what the AI designs). */
export const LAYOUT_FRONT_TYPES: Readonly<Record<AiLayoutKind, readonly CardType[]>> = {
  saga: ["enchantment"],
  adventure: ["creature"],
  prepare: ["creature"],
  omen: ["creature"],
  leveler: ["creature"],
  prototype: ["creature"],
  split: ["instant", "sorcery"],
  aftermath: ["instant", "sorcery"],
  room: ["enchantment"],
  flip: ["creature"],
};

/** The card types the SECOND part may be; none for a saga, a leveler or a
 *  prototype. (A Room's right door is the left door's type — derived, never
 *  designed: normalizeLayoutDesign.) */
export const LAYOUT_SECOND_TYPES: Readonly<Partial<Record<AiLayoutKind, readonly CardType[]>>> = {
  adventure: ["instant", "sorcery"],
  prepare: ["instant", "sorcery"],
  omen: ["instant", "sorcery"],
  split: ["instant", "sorcery"],
  aftermath: ["instant", "sorcery"],
  room: ["enchantment"],
  flip: ["creature"],
};

/** The front's card type the dialog steers to, where the kind has one. */
export function layoutSteerType(kind: AiLayoutKind): CardType | undefined {
  const types = LAYOUT_FRONT_TYPES[kind];
  return types.length === 1 ? types[0] : undefined;
}

export function layoutHasSecondPart(kind: AiLayoutKind): boolean {
  return LAYOUT_SECOND_TYPES[kind] !== undefined;
}

/** The PAGE kinds: a creature and the spell on its page, the page printed in
 *  the spell's own colour (a `partPage` overlay — never a seam). Their card
 *  is the CREATURE's colour, as their imports keep it (owner 2026-12-06,
 *  #878's Q1); split and aftermath keep M2, the whole card's colour. */
export const LAYOUT_PAGE_KINDS = ["adventure", "prepare", "omen"] as const satisfies readonly AiLayoutKind[];

/** True for a page kind (LAYOUT_PAGE_KINDS): the card in its creature's
 *  colour, the spell's page in its own. */
export function layoutColoursEachPart(kind: AiLayoutKind): boolean {
  return (LAYOUT_PAGE_KINDS as readonly AiLayoutKind[]).includes(kind);
}

/** True when the second part prints a mana cost (a flip side has none). */
export function secondPartDrawsCost(kind: AiLayoutKind): boolean {
  const profile = getFrameProfile(LAYOUT_TEMPLATE[kind]);
  return Boolean(profile.adventure?.costSizePct ?? profile.secondFace?.costSizePct);
}

/** True when the second part prints a power / toughness (a flip side). */
export function secondPartDrawsPt(kind: AiLayoutKind): boolean {
  return !neverDrawnSecondPartUnits(getFrameProfile(LAYOUT_TEMPLATE[kind])).has("pt");
}

/** The colour keys the kind's frame is published in — or a taught skin's
 *  (the fuse dress, TODO 4.7's fuse: the colours a half may be there). */
export function layoutColorKeys(kind: AiLayoutKind, verifiedKeys: ReadonlySet<string>, template: FrameTemplate = LAYOUT_TEMPLATE[kind]): string[] {
  return [...(framesForKind(kind, verifiedKeys).find((choice) => choice.template === template)?.availableColorKeys ?? [])];
}

/** The same colours as the words the designer's colour hint takes. */
export function layoutColorHints(kind: AiLayoutKind, verifiedKeys: ReadonlySet<string>, template: FrameTemplate = LAYOUT_TEMPLATE[kind]): ColorIdentity[] {
  const byKey: Record<string, ColorIdentity> = { w: "white", u: "blue", b: "black", r: "red", g: "green", c: "colorless", m: "multicolor" };
  return layoutColorKeys(kind, verifiedKeys, template).map((key) => byKey[key]!).filter(Boolean);
}

// ---------------------------------------------------------------------------
// The design fields
// ---------------------------------------------------------------------------

const clamped = (max: number, min = 1) =>
  z
    .string()
    .min(min)
    .transform((value) => value.trim().slice(0, max));

/** The saga's rows as the model writes them. Lenient on the numbers (the
 *  autofix brings them into I–VI); the limits of faceContentSchema — six
 *  rows, 600 characters a row, a 400-character intro — are the clamps. */
export const sagaDesignSchema = z
  .object({
    intro: clamped(400, 0)
      .nullable()
      .describe("The saga's reminder line, or null for the standard lore-counter reminder."),
    chapters: z
      .array(
        z
          .object({
            numerals: z
              .array(z.number().int())
              .min(1)
              .max(6)
              .describe("The chapter numbers this row covers: [1] for I, [2, 3] for 'II, III'."),
            text: clamped(600).describe("The chapter's effect, templated rules text."),
          })
          .strict(),
      )
      .min(1)
      .max(8)
      .describe("The chapter rows in order, I first."),
  })
  .strict();

/** A two-part card's second part as the model writes it. */
export const secondPartDesignSchema = z
  .object({
    title: clamped(80).describe("The second part's own original name."),
    cost: z.string().max(40).describe("Its curly-brace mana cost; '' for a flipped side (it has none)."),
    card_type: z.enum(["instant", "sorcery", "creature"]),
    supertype: clamped(64, 0).nullable().describe("Legendary etc., or null."),
    subtypes: z
      .array(clamped(40, 0))
      .transform((values) => values.filter(Boolean).slice(0, 6))
      .describe("Subtypes, e.g. ['Adventure'] for an adventure spell; [] when none."),
    rules_text: clamped(600).describe("The second part's templated rules text."),
    power: clamped(8, 0).nullable().describe("Only a flipped creature side has power / toughness; else null."),
    toughness: clamped(8, 0).nullable(),
  })
  .strict();

/** A Room's right door as the model writes it (Room PR 2c): its own name,
 *  mana cost and rules text — nothing else. Its type line is the left
 *  door's (the frame prints one for both), filled in by normalizeLayoutDesign
 *  as the creator's save derives it (sharedTypeLineOf); a door draws no
 *  power / toughness. Every other kind's second part is
 *  secondPartDesignSchema, unchanged. */
export const roomDoorDesignSchema = z
  .object({
    title: clamped(80).describe("The right door's own original name."),
    cost: z.string().max(40).describe("The right door's own curly-brace mana cost."),
    rules_text: clamped(600).describe("The right door's own templated rules text — never the unlock reminder (the frame prints it once)."),
  })
  .strict();

/** The second part's schema the kind's design asks for: a Room's door
 *  (roomDoorDesignSchema), else secondPartDesignSchema. */
export function secondPartSchemaFor(kind: AiLayoutKind): typeof secondPartDesignSchema | typeof roomDoorDesignSchema {
  return kind === "room" ? roomDoorDesignSchema : secondPartDesignSchema;
}

export type SagaDesign = z.infer<typeof sagaDesignSchema>;
/** A Room's right door as the model writes it (roomDoorDesignSchema). */
export type RoomDoorDesign = z.infer<typeof roomDoorDesignSchema>;
/** A second part as the layout code reads it — a Room's door with the type
 *  normalizeLayoutDesign gives it (the left door's "enchantment"). */
export type SecondPartDesign = Omit<z.infer<typeof secondPartDesignSchema>, "card_type"> & {
  card_type: z.infer<typeof secondPartDesignSchema>["card_type"] | "enchantment";
};

/** The extra field a layout's design schema carries. */
/** The design field a layout kind writes beside the one-faced card: a
 *  saga's rows, a two-part card's second part — none for a leveler, whose
 *  levels are its rules text, nor a prototype, whose Prototype line is. */
export function layoutDesignPart(kind: AiLayoutKind): "saga" | "second_part" | null {
  return kind === "saga" ? "saga" : layoutHasSecondPart(kind) ? "second_part" : null;
}

/** The design card's layout fields (on top of the one-faced design). */
export type LayoutDesignFields = {
  saga?: SagaDesign | null;
  second_part?: SecondPartDesign | null;
};

/** The design as the layout code reads it: the one-faced card and its
 *  layout fields. */
export type LayoutDesignCard = {
  title: string;
  cost: string;
  card_type: CardType;
  supertype: string | null;
  subtypes: string[];
  color_identity: ColorIdentity[];
  rules_text: string;
  power: string | null;
  toughness: string | null;
  loyalty: string | null;
  defense: string | null;
} & LayoutDesignFields;

// ---------------------------------------------------------------------------
// What the designer is told
// ---------------------------------------------------------------------------

const AFTERMATH_LINE = "Aftermath (Cast this spell only from your graveyard. Then exile it.)";
const PREPARE_LINE = "This creature enters prepared. (While it's prepared, you may cast a copy of its spell. Doing so unprepares it.)";
/** The Omen spell's reminder, as Tarkir: Dragonstorm prints it (every paper
 *  Omen but those whose effect already shuffles, which print "(Also shuffle
 *  this card.)" — TDM #136, #157). */
export const OMEN_REMINDER = "(Then shuffle this card into its owner's library.)";
/** …and the one print uses where the spell's effect already shuffles the
 *  library (TDM #136 Claim Territory, #157 Roost Seek). */
export const OMEN_ALSO_REMINDER = "(Also shuffle this card.)";
/** A parenthetical — one level of parentheses inside it allowed ("(Then
 *  shuffle this card (and its counters) into …)"). */
const OMEN_PARENTHETICAL = /\((?:[^()]|\([^()]*\))*\)/g;
/** A word about shuffling, misspelt or not (shuffle, shufle, shuffel…). */
const OMEN_SHUFFLE_WORD = /\bsh[uo]f+[a-z]*\b/i;
/** …about THIS card: the card, the Omen, the spell. */
const OMEN_THIS_CARD = /\bthis\s+(?:card|omen|spell)\b/i;
/** One of print's two reminders, a whole parenthetical (its wording read
 *  loosely: a missing full stop, a curly apostrophe, "owners"). */
const OMEN_STRICT_REMINDER = /^\((?:then|also) shuffle this card\b[^()]*\)$/i;
/** The reminder written OUT of brackets, as a sentence: shuffling this card
 *  / the Omen / the spell (never "it" — out of brackets an "it" may be an
 *  effect's target). */
const OMEN_WRITTEN_SHUFFLE = /\bsh[uo]f+[a-z]*[ \t]+this[ \t]+(?:card|omen|spell)\b/i;
/** …as the LAST sentence of a text: "Then shuffle this card into its
 *  owner's library." — group 1 what ends the sentence before it, group 2
 *  the sentence. */
const OMEN_FINAL_WRITTEN =
  /(^|[.!?]["”’)]?[ \t]+|\r\n|\r|\n)((?:then[ \t]+|also[ \t]+)?sh[uo]f+[a-z]*[ \t]+this[ \t]+(?:card|omen|spell)\b[^.!?\r\n]*[.!?]?)[ \t]*$/i;

/** The text's parentheticals about shuffling, with where each sits. */
function shuffleParentheticals(text: string): { at: number; text: string }[] {
  return [...text.matchAll(OMEN_PARENTHETICAL)].filter((m) => OMEN_SHUFFLE_WORD.test(m[0])).map((m) => ({ at: m.index!, text: m[0] }));
}

/** A parenthetical about shuffling that is a shuffle REMINDER — about this
 *  card / the Omen / the spell, or "it" into its owner's library: print's
 *  two, and their near misses ("(Then shufle this card …)", "(Then shuffle
 *  this Omen …)", "(Then shuffle it into its owner's library.)", "(Shuffle
 *  this card …)"). One about shuffling something else ("(Then shuffle your
 *  library.)") is not — it could be an effect's. */
function isOmenReminderLike(parenthetical: string): boolean {
  if (!OMEN_SHUFFLE_WORD.test(parenthetical)) return false;
  return OMEN_THIS_CARD.test(parenthetical) || (/\bit\b/i.test(parenthetical) && /\blibrary\b/i.test(parenthetical));
}

/** The text with its parentheticals blanked out: what is written out of
 *  brackets. */
const outOfBrackets = (text: string) => text.replace(OMEN_PARENTHETICAL, " ");

/** What is wrong with an Omen spell's reminder against print: none in
 *  print's wording; two or more (a second parenthetical about shuffling, or
 *  one written out as a sentence); one that something follows (print ends
 *  the text with it). Null when the text ends with exactly ONE — print's —
 *  and holds no other. */
export function omenReminderProblem(rulesText: string | null | undefined): string | null {
  const text = (rulesText ?? "").trim();
  const parens = shuffleParentheticals(text);
  const strict = parens.filter((p) => OMEN_STRICT_REMINDER.test(p.text));
  if (parens.length > 1) return "The Omen spell has ONE shuffle reminder.";
  if (strict.length === 0) {
    return `The Omen spell's rules end with print's reminder "${OMEN_REMINDER}" — or "${OMEN_ALSO_REMINDER}" when its effect already shuffles the library.`;
  }
  if (!text.endsWith(strict[0]!.text)) return "The Omen spell's shuffle reminder ends its rules text: nothing comes after it.";
  if (OMEN_WRITTEN_SHUFFLE.test(outOfBrackets(text))) return "The Omen spell has ONE shuffle reminder.";
  return null;
}

/** Spaces a removal left: two in a row, at a line's end or start, at the
 *  text's ends. Never a word. */
const tidyOmenText = (text: string) =>
  text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+(\r\n|\r|\n)/g, "$1")
    .replace(/(\r\n|\r|\n)[ \t]+/g, "$1")
    .trim();

/**
 * An Omen spell's text with ONE reminder at its end, in print's wording —
 * the autofix's: never two reminders, never an effect's word rewritten.
 *   • Every parenthetical that is a shuffle reminder — print's, or a near
 *     miss ("(Then shufle …)", "(… this Omen …)", "(Then shuffle it …)", one
 *     with a parenthesis inside) — and the reminder written out as the LAST
 *     sentence ("Then shuffle this card into its owner's library.") are
 *     taken out, a stray full stop after one with it, and ONE reminder goes
 *     at the end: the first of print's wording as written, else print's own
 *     for the first one found ("Also" where it said "also", else
 *     OMEN_REMINDER).
 *   • With none, print's is added: "(Also shuffle this card.)" where the
 *     effect already shuffles the library, else OMEN_REMINDER.
 *   • Where a reminder can't be told from an effect — a parenthetical about
 *     shuffling something else, or a sentence about shuffling this card
 *     that isn't the last — the text comes back AS IT IS, and the lint's
 *     error stands (the judge is asked again; the plan refuses it).
 * A text already in shape comes back as it is.
 */
export function withOmenReminder(rulesText: string): string {
  if (omenReminderProblem(rulesText) === null) return rulesText;
  const text = rulesText.trim();
  const parens = shuffleParentheticals(text);
  if (parens.some((p) => !isOmenReminderLike(p.text))) return rulesText;
  // Every bracketed reminder out (last first), a stray full stop after it
  // with it.
  let effect = text;
  for (const p of [...parens].reverse()) {
    const end = p.at + p.text.length;
    const stray = /^[ \t]*\.(?=\s|$)/.exec(effect.slice(end));
    effect = `${effect.slice(0, p.at)} ${effect.slice(end + (stray ? stray[0].length : 0))}`;
  }
  effect = tidyOmenText(effect);
  // …and the reminder written out as the last sentence — only the last: one
  // anywhere else can't be told from an effect.
  let written: string | null = null;
  const final = OMEN_FINAL_WRITTEN.exec(effect);
  if (final) {
    written = final[2]!;
    effect = tidyOmenText(effect.slice(0, final.index + final[1]!.length));
  }
  if (OMEN_WRITTEN_SHUFFLE.test(effect)) return rulesText;
  const first = parens[0]?.text ?? written;
  const asPrinted = parens.find((p) => OMEN_STRICT_REMINDER.test(p.text))?.text;
  const reminder =
    asPrinted ??
    (first !== null
      ? /\balso\b/i.test(first)
        ? OMEN_ALSO_REMINDER
        : OMEN_REMINDER
      : /\bshuffle\b/i.test(effect)
        ? OMEN_ALSO_REMINDER
        : OMEN_REMINDER);
  return effect ? `${effect} ${reminder}` : reminder;
}

/** The saga's standard reminder for its last chapter. */
export function sagaReminder(lastChapter: number): string {
  const roman = ["I", "II", "III", "IV", "V", "VI"][Math.min(Math.max(lastChapter, 1), 6) - 1];
  return `(As this Saga enters and after your draw step, add a lore counter. Sacrifice after ${roman}.)`;
}

const SECOND_PART_FIELDS =
  'Write `second_part` with: title (its OWN original name, never the first part\'s), cost, card_type, supertype, subtypes, rules_text, power and toughness.';

/** What the designer is told about the kind's shape (one paragraph). */
export function layoutShapeRules(kind: AiLayoutKind): string {
  switch (kind) {
    case "saga":
      return [
        'It is a SAGA: card_type "enchantment", subtypes include "Saga", supertype without "Creature", no power or toughness.',
        "Write `saga`: `chapters` — two to four rows (never more than six), chapter numbers I, II, III… in order from I with no gap or repeat, a row may cover two chapters ([1, 2] prints \"I, II —\"); each chapter ONE short effect under about 120 characters, building a small story; `intro` null (the frame prints the lore-counter reminder).",
        'rules_text: the same chapters as lines "I — effect".',
      ].join(" ");
    case "split":
      return [
        "It is a SPLIT card: two spells side by side, read together (\"Fire // Ice\").",
        'The first part is the card\'s own fields: card_type "instant" or "sorcery".',
        SECOND_PART_FIELDS,
        'The second part is an "instant" or "sorcery" with its own mana cost and no power / toughness (null). Each half: one short effect, under about 150 characters.',
        "The two halves are a matched pair: one idea told two ways, each castable on its own.",
      ].join(" ");
    case "aftermath":
      return [
        "It is an AFTERMATH card: the top half is cast from the hand, the aftermath half from the graveyard (\"Cut // Ribbons\").",
        'The first part is the card\'s own fields: card_type "instant" or "sorcery".',
        SECOND_PART_FIELDS,
        `The second part is an "instant" or "sorcery" with its own mana cost and no power / toughness (null); its rules_text begins with the line "${AFTERMATH_LINE}". Each half: under about 150 characters.`,
      ].join(" ");
    case "room":
      return [
        'It is a ROOM card (as Duskmourn prints them): ONE enchantment with two doors side by side under one picture, its type line "Enchantment — Room" printed once for both; a player casts either door, and the other can be unlocked later.',
        'The first part is the LEFT door — the card\'s own fields: card_type "enchantment", subtypes ["Room"], supertype null, no power or toughness (null).',
        "Write `second_part` — the RIGHT door — with: title (its OWN original name, never the left door's), cost and rules_text; it has no type line of its own (the left door's prints for both).",
        'Each door has its own mana cost, never empty, and one or two short abilities under about 150 characters — often one that triggers "When you unlock this door, …"; the right door is usually the costlier, stronger one.',
        `Never write the unlock reminder "${ROOM_REMINDER_TEXT}" in either door's rules_text: the frame prints it once, in its band.`,
        "The two doors are a matched pair: two rooms of one place.",
      ].join(" ");
    case "adventure":
      return [
        "It is an ADVENTURE card: a creature, and the adventure spell on its storybook page (\"Bonecrusher Giant // Stomp\").",
        'The first part is the creature: card_type "creature" with its power and toughness.',
        SECOND_PART_FIELDS,
        'The second part is an "instant" or "sorcery" whose subtypes are ["Adventure"], with its own mana cost and no power / toughness (null); its rules_text one short effect under about 120 characters.',
      ].join(" ");
    case "prepare":
      return [
        "It is a PREPARE card: a creature, and the spell on its page it can cast a copy of while it is prepared.",
        `The first part is the creature: card_type "creature" with its power and toughness; its rules_text says how it becomes prepared — usually the line "${PREPARE_LINE}"`,
        SECOND_PART_FIELDS,
        'The second part is an "instant" or "sorcery" with its own mana cost, no subtypes and no power / toughness (null); its rules_text one short effect under about 120 characters.',
      ].join(" ");
    case "omen":
      return [
        "It is an OMEN card (as Tarkir: Dragonstorm prints them): a creature, and the Omen spell on a page beside it — cast instead of the creature, after which the card is shuffled back into its owner's library.",
        'The first part is the creature: card_type "creature" with its power and toughness.',
        SECOND_PART_FIELDS,
        `The second part is an "instant" or "sorcery" whose subtypes are ["Omen"], with its own mana cost and no power / toughness (null); its rules_text one short effect under about 120 characters, ending with the reminder "${OMEN_REMINDER}" — or "${OMEN_ALSO_REMINDER}" when the effect itself already shuffles your library.`,
      ].join(" ");
    case "leveler":
      return LEVELER_SHAPE_RULES;
    case "prototype":
      return PROTOTYPE_SHAPE_RULES;
    case "flip":
      return [
        "It is a FLIP card: a creature that flips into another when a condition is met (the flipped side is printed upside down).",
        'The first part is the creature: card_type "creature" with its power and toughness; its rules_text ends with the condition that flips it ("…, flip it.").',
        SECOND_PART_FIELDS,
        'The second part is the flipped side: card_type "creature", usually supertype "Legendary", cost "" (a flipped side has no mana cost), its OWN power and toughness, rules_text under about 120 characters.',
      ].join(" ");
  }
}

/** The page kinds' colour rule, as the designer is told it (it replaces
 *  M2's "covers BOTH parts" on those kinds). */
export const PAGE_KIND_COLOR_RULE =
  "color_identity is the CREATURE's color: the mana symbols of the first part's own cost and rules text, never the spell's. The spell on its page is printed in its own color — its mana cost's — whether or not that is the creature's.";

/**
 * The frame brief for a layout kind (the frame-first brief of
 * lib/ai/frame-brief.ts, for the one frame the kind is made on).
 * `colorKeys`: the colours the frame is published in when the card's colour
 * is FREE — every part is held to them; omit when the colour is pinned.
 * `pageColorKeys`: a page kind's (LAYOUT_PAGE_KINDS) — the colours its page
 * is published in, told for the SPELL where the card's colour is pinned (a
 * free colour's line above holds every part already) — and the fuse dress's
 * for each HALF where the card's colour is pinned (TODO 4.7's fuse: each
 * half its own colour there, judged part by part).
 * `template`: a taught skin the design is for (layoutDesignTemplate — the
 * fuse dress: FUSE_SHAPE_RULES in place of split's); the kind's own frame
 * otherwise, its brief what it always was.
 */
export function layoutFrameBrief(
  kind: AiLayoutKind,
  colorKeys?: readonly string[],
  pageColorKeys?: readonly string[],
  template: FrameTemplate = LAYOUT_TEMPLATE[kind],
): string {
  const fuse = kind === "split" && isFuseFrame(template);
  const parts = [
    `FRAME (the maker picked it — design the card FOR it): "${FRAME_TEMPLATE_LABELS[template]}", the modern frame (2015 on).`,
    fuse ? FUSE_SHAPE_RULES : layoutShapeRules(kind),
  ];
  const someKeys = (keys: readonly string[] | undefined): keys is readonly string[] =>
    Boolean(keys && keys.length > 0 && !FRAME_COLOR_KEYS.every((key) => keys.includes(key)));
  if (someKeys(colorKeys)) {
    parts.push(
      !layoutHasSecondPart(kind)
        ? `Its color must be ${colorKeys.map(colorWord).join(" or ")} — the frame is published in no other.`
        : `Each part's color must be ${colorKeys.map(colorWord).join(" or ")} — the frame is published in no other.`,
    );
  } else if (layoutColoursEachPart(kind) && !colorKeys && someKeys(pageColorKeys)) {
    parts.push(`The spell's color (its mana cost's) must be ${pageColorKeys.map(colorWord).join(" or ")}, or the creature's — its page is published in no other.`);
  } else if (fuse && !colorKeys && someKeys(pageColorKeys)) {
    parts.push(`Each half's own color (its mana cost's) must be ${pageColorKeys.map(colorWord).join(" or ")} — the Fuse frame is published in no other.`);
  }
  if (layoutColoursEachPart(kind)) parts.push(PAGE_KIND_COLOR_RULE);
  else if (layoutHasSecondPart(kind)) {
    parts.push("color_identity covers BOTH parts' mana symbols (the whole card).");
  }
  return parts.join(" ");
}

/** The prompt line that pins the second part's kept fields. */
export function secondPartPinNote(locked: LockedSecondPart | undefined): string | null {
  if (!locked) return null;
  const pinned: string[] = [];
  if (locked.title) pinned.push(`title "${locked.title}"`);
  if (locked.cost) pinned.push(`mana cost ${locked.cost}`);
  if (locked.rules_text) pinned.push(`rules text "${locked.rules_text}"`);
  if (locked.power && locked.toughness) pinned.push(`stats ${locked.power}/${locked.toughness}`);
  return pinned.length > 0
    ? `Its second part already exists in part. Keep these EXACTLY as given in second_part, verbatim: ${pinned.join("; ")}.`
    : null;
}

/** The second part's fields the maker keeps (the fill's `locked.back_face`):
 *  only those the fill is NOT writing are sent. */
export type LockedSecondPart = {
  title?: string;
  cost?: string;
  rules_text?: string;
  power?: string;
  toughness?: string;
};

// ---------------------------------------------------------------------------
// Normalize (always) — a saga's rules text IS its rows
// ---------------------------------------------------------------------------

/** The design with its saga rows written into rules_text (canonical, what
 *  the creator's saga editor reads back into the same rows) and the empty
 *  intro the standard reminder — and a prototype's Prototype line in print's
 *  spelling, first (TODO 4.7: repairPrototypeText, which invents nothing).
 *  Every other design: untouched. */
export function normalizeLayoutDesign<T extends LayoutDesignCard>(card: T, kind: AiLayoutKind | undefined, options: { fuse?: boolean } = {}): T {
  // A fuse card (TODO 4.7's fuse): each half's Fuse line in print's words,
  // its own last line — none added (the lint names a missing one).
  if (kind === "split" && options.fuse) return normalizeFuseHalves(card);
  // A Room (Room PR 2c): each door without the line that IS the unlock
  // reminder (the import's rule, roomDoorText — the frame prints it once),
  // and the right door the left door's type, as the save derives it.
  if (kind === "room") return normalizeRoomDesign(card);
  if (kind === "prototype") {
    const rules_text = repairPrototypeText(card.rules_text);
    return rules_text === card.rules_text ? card : { ...card, rules_text };
  }
  if (kind !== "saga") return card;
  // No rows but chapter lines in the text: those are its rows (the editor
  // reads them the same way).
  const rows = card.saga ?? (() => {
    const parsed = sagaFromRulesText(card.rules_text);
    return parsed.chapters.length > 0 ? parsed : null;
  })();
  if (!rows) return card;
  const chapters = rows.chapters.map((row) => ({ numerals: [...row.numerals], text: row.text.trim() }));
  const last = Math.max(0, ...chapters.flatMap((row) => row.numerals));
  const intro = rows.intro?.trim() || (last > 0 ? sagaReminder(last) : null);
  const saga = { intro, chapters };
  return { ...card, saga, rules_text: serializeSaga(intro, chapters) };
}

/** A Room's design normalized (normalizeLayoutDesign): the reminder's own
 *  line out of each door, the right door typed as the left. A door the
 *  model wrote is its name, cost and rules text alone (roomDoorDesignSchema);
 *  the fields it lacks are given here. */
function normalizeRoomDesign<T extends LayoutDesignCard>(card: T): T {
  const rules_text = roomDoorText(card.rules_text) ?? card.rules_text;
  const door = card.second_part;
  if (!door) return rules_text === card.rules_text ? card : { ...card, rules_text };
  return {
    ...card,
    rules_text,
    second_part: {
      title: door.title,
      cost: door.cost,
      rules_text: roomDoorText(door.rules_text) ?? door.rules_text,
      ...roomDoorTypeOf(card),
    },
  };
}

// ---------------------------------------------------------------------------
// Lint
// ---------------------------------------------------------------------------

/** The saga's chapter numbers, flattened in row order. */
function chapterNumbers(chapters: readonly { numerals: readonly number[] }[]): number[] {
  return chapters.flatMap((row) => [...row.numerals]);
}

/** Problems with a saga's rows (errors): none, too many, a number outside
 *  I–VI, a gap or a repeat, an empty row. */
export function sagaRowProblems(saga: { chapters: readonly { numerals: readonly number[]; text: string }[] } | null | undefined): string[] {
  const out: string[] = [];
  const chapters = saga?.chapters ?? [];
  if (chapters.length === 0) return ["A saga needs chapter rows (I, II, III…)."];
  if (chapters.length > 6) out.push("A saga has at most six chapter rows.");
  const numbers = chapterNumbers(chapters);
  if (numbers.some((n) => n < 1 || n > 6)) out.push("Chapter numbers run from I to VI.");
  const expected = numbers.map((_, index) => index + 1);
  if (numbers.join(",") !== expected.join(",")) {
    out.push("Chapter numbers must run I, II, III… in order, with no gap or repeat.");
  }
  if (chapters.some((row) => !row.text.trim())) out.push("Every chapter row needs its effect.");
  return out;
}

const issue = (field: LintIssue["field"], message: string): LintIssue => ({ field, message });

/** Colour letters as words ("black and green"; none → "colorless"). */
function lettersInWords(letters: readonly ColorLetter[]): string {
  return letters.length === 0 ? "colorless" : letters.map((letter) => colorWordsFromLetters([letter])[0]!).join(" and ");
}

/**
 * True when a card's colour covers `letters`: its colour words name every
 * one — or it is the creator's bare gold, `["multicolor"]` with no colour of
 * its own (a two-colour card kept in the single-select model), which covers
 * any (M2's rule).
 */
function colourCovers(colors: readonly ColorIdentity[], letters: readonly ColorLetter[]): boolean {
  const declared = colorLettersFromWords([...colors]);
  if (declared.length === 0 && colors.includes("multicolor")) return true;
  return letters.every((letter) => declared.includes(letter));
}

/**
 * A page kind's card colour against its creature (LAYOUT_PAGE_KINDS — the
 * card is its creature's colour, the spell's page its own): the error when
 * the card's colour names a colour ONLY the spell's symbols name (M2's whole
 * card, which these kinds no longer are) — a colour letter of the spell's
 * the creature lacks, or gold where the creature names fewer than two. Null
 * when the card is its creature's colour. `meanings`: the maker's own
 * symbols, which the creature's cost may name (a second part never does).
 */
export function pageKindColourProblem(card: LayoutDesignCard, kind: AiLayoutKind, meanings?: SymbolMeanings | null): string | null {
  const second = card.second_part;
  if (!layoutColoursEachPart(kind) || !second) return null;
  const creature = deriveColorLetters(card.cost, card.rules_text, meanings ?? null);
  const spellOnly = deriveColorLetters(second.cost, second.rules_text).filter((letter) => !creature.includes(letter));
  if (spellOnly.length === 0) return null;
  const declared = colorLettersFromWords(card.color_identity);
  const goldFromSpell = card.color_identity.includes("multicolor") && creature.length < 2;
  if (!goldFromSpell && !spellOnly.some((letter) => declared.includes(letter))) return null;
  const label = KIND_DEFS[kind].label;
  return `${/^[aeiou]/i.test(label) ? "An" : "A"} ${label} card is its creature's color (${lettersInWords(creature)}): the spell on its page is printed in its own color, its mana cost's — so color_identity names the creature's mana symbols only, never the spell's ${lettersInWords(spellOnly)}.`;
}

/**
 * The layout's own errors and warnings for a design (on top of
 * lintCardDesign, which reads the first part). Split, aftermath and flip:
 * the whole card's colours must cover BOTH parts' symbols (M2). A page kind
 * (adventure, Prepare, Omen): the card is its creature's colour, never the
 * spell's (pageKindColourProblem) — `creatureColour: false` leaves that out
 * (the plan's fit, whose colour may be the maker's own: layoutFitOf).
 * `symbolMeanings`: the maker's own symbols (new pips PR 6), which the
 * first part may name. `fuse`: a split design for the FUSE frame (TODO
 * 4.7's fuse) — each half's Fuse line, its effect and both halves' types
 * too (lintFuseDesign). A Room (Room PR 2c): "Enchantment — Room", no
 * stats — and, where `roomPrint` is not false, print's shape the save does
 * not gate: the left door's own mana cost, and the unlock reminder in
 * neither door (the plan's fit sets it false and judges the reminder in the
 * doors the AI wrote alone: layoutFitOf).
 */
export function lintLayoutDesign(
  card: LayoutDesignCard,
  kind: AiLayoutKind,
  options: { symbolMeanings?: SymbolMeanings | null; creatureColour?: boolean; fuse?: boolean; roomPrint?: boolean } = {},
): { errors: LintIssue[]; warnings: LintIssue[] } {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];
  if (!LAYOUT_FRONT_TYPES[kind].includes(card.card_type)) {
    errors.push(issue("rules_text", `A ${KIND_DEFS[kind].label} card's first part is ${LAYOUT_FRONT_TYPES[kind].join(" or ")}, never ${card.card_type}.`));
  }
  if (kind === "saga") {
    if (!(card.subtypes ?? []).some((subtype) => subtype.trim().toLowerCase() === "saga")) {
      errors.push(issue("supertype", 'A saga\'s subtypes include "Saga".'));
    }
    if (supertypeHasWord(card.supertype, "Creature") || card.power != null || card.toughness != null) {
      errors.push(issue("power", "The saga frame draws no power / toughness: no Creature word, no stats."));
    }
    for (const message of sagaRowProblems(card.saga)) errors.push(issue("rules_text", message));
    if (card.saga?.intro && !/lore counter/i.test(card.saga.intro)) {
      warnings.push(issue("rules_text", "The saga's intro is not the lore-counter reminder."));
    }
    return { errors, warnings };
  }
  // A leveler (TODO 4.5e, PR 2): its levels are its rules text.
  if (kind === "leveler") {
    for (const message of levelerDesignProblems(card.rules_text)) errors.push(issue("rules_text", message));
    if (card.power == null || card.toughness == null || !card.power.trim() || !card.toughness.trim()) {
      errors.push(issue("power", "A leveler is a creature: it needs its base power and toughness."));
    }
    return { errors, warnings };
  }
  // A prototype (TODO 4.7, the frame's AI PR): its Prototype line is its
  // rules text's first line, and its colour the prototype's.
  if (kind === "prototype") {
    for (const message of prototypeDesignProblems(card)) {
      errors.push(issue(/color_identity/.test(message) ? "color_identity" : /supertype/.test(message) ? "supertype" : "rules_text", message));
    }
    if (card.power == null || card.toughness == null || !card.power.trim() || !card.toughness.trim()) {
      errors.push(issue("power", "A prototype is a creature: it needs its own power and toughness."));
    }
    for (const message of prototypeDesignWarnings(card)) warnings.push(issue(/mana cost is generic/.test(message) ? "cost" : "balance", message));
    return { errors, warnings };
  }
  // A Room (Room PR 2c): "Enchantment — Room", printed once for both doors;
  // the frame draws no power / toughness.
  const roomPrint = kind === "room" && options.roomPrint !== false;
  if (kind === "room") {
    if (!(card.subtypes ?? []).some((subtype) => subtype.trim().toLowerCase() === "room")) {
      errors.push(issue("supertype", 'A Room\'s subtypes include "Room" — it prints "Enchantment — Room".'));
    }
    if (supertypeHasWord(card.supertype, "Creature") || card.power != null || card.toughness != null) {
      errors.push(issue("power", "The Room frame draws no power / toughness: no Creature word, no stats."));
    }
    if (roomPrint) {
      if (isNoCost(card.cost)) errors.push(issue("cost", "Each door has its own mana cost: the left door's is the card's cost."));
      const reminder = roomReminderProblem(card.rules_text);
      if (reminder) errors.push(issue("rules_text", reminder.replace("a door's", "the left door's")));
    }
  }
  const second = card.second_part;
  if (!second) {
    errors.push(issue("rules_text", "A two-part card needs its second_part."));
    return { errors, warnings };
  }
  if (!second.title.trim()) errors.push(issue("rules_text", "The second part needs its own name."));
  else if (second.title.trim().toLowerCase() === card.title.trim().toLowerCase()) {
    errors.push(issue("rules_text", "The second part needs a name of its own, not the first part's."));
  }
  const allowed = LAYOUT_SECOND_TYPES[kind] ?? [];
  if (!allowed.includes(second.card_type)) {
    errors.push(issue("rules_text", `The second part is ${allowed.join(" or ")}, never ${second.card_type}.`));
  }
  if (secondPartDrawsCost(kind)) {
    if (parseManaCost(second.cost) === null) {
      errors.push(issue("cost", `The second part's mana cost "${second.cost}" isn't valid curly-brace notation.`));
    } else if (isNoCost(second.cost)) {
      errors.push(issue("cost", "The second part needs a mana cost."));
    }
    const undrawn = undrawableSymbols(second.cost);
    if (undrawn.length > 0) errors.push(issue("cost", `${undrawableSymbolsMessage(undrawn)} — use a symbol the card has a pip for.`));
  } else if (!isNoCost(second.cost)) {
    errors.push(issue("cost", "A flipped side has no mana cost — use \"\"."));
  }
  const undrawnRules = undrawableSymbols(second.rules_text);
  if (undrawnRules.length > 0) errors.push(issue("rules_text", `${undrawableSymbolsMessage(undrawnRules)} — use a symbol the card has a pip for.`));
  if (!second.rules_text.trim()) errors.push(issue("rules_text", "The second part needs its rules text."));
  if (secondPartDrawsPt(kind)) {
    if (second.power == null || second.toughness == null || !second.power.trim() || !second.toughness.trim()) {
      errors.push(issue("power", "The flipped side is a creature: it needs both power and toughness."));
    }
  } else if (second.power != null || second.toughness != null) {
    errors.push(issue("power", "The second part has no power / toughness on this frame — use null."));
  }
  if (kind === "adventure" && !second.subtypes.some((subtype) => subtype.trim().toLowerCase() === "adventure")) {
    errors.push(issue("supertype", 'An adventure spell\'s subtypes are ["Adventure"].'));
  }
  // The Omen spell (TODO 4.27): "— Omen", never "— Adventure", and print's
  // reminder at the end of its text.
  if (kind === "omen") {
    const words = second.subtypes.map((subtype) => subtype.trim().toLowerCase());
    if (!words.includes("omen") || words.includes("adventure")) {
      errors.push(issue("supertype", 'An Omen spell\'s subtypes are ["Omen"] (never "Adventure").'));
    }
    const reminder = omenReminderProblem(second.rules_text);
    if (reminder) errors.push(issue("rules_text", reminder));
  }
  if (kind === "aftermath" && !/^aftermath\b/i.test(second.rules_text.trim())) {
    errors.push(issue("rules_text", `The aftermath half's rules begin with "${AFTERMATH_LINE}".`));
  }
  // …and a Room's right door: never the unlock reminder (Room PR 2c).
  if (roomPrint) {
    const reminder = roomReminderProblem(second.rules_text);
    if (reminder) errors.push(issue("rules_text", reminder.replace("a door's", "the right door's")));
  }
  // A page kind (owner 2026-12-06, #878's Q1): the card is its creature's
  // colour, the spell's page its own — never M2's whole card.
  if (layoutColoursEachPart(kind)) {
    const problem = options.creatureColour === false ? null : pageKindColourProblem(card, kind, options.symbolMeanings);
    if (problem) errors.push(issue("color_identity", problem));
    return { errors, warnings };
  }
  // The whole card's colour covers both parts (owner decision M2). The
  // creator holds a card of two or more colours as gold ("multicolor", its
  // single-select model — a Fire // Ice import too): gold covers any
  // colours.
  const declared = new Set(colorLettersFromWords(card.color_identity));
  const gold = card.color_identity.includes("multicolor");
  const missing = gold ? [] : deriveColorLetters(second.cost, second.rules_text).filter((letter) => !declared.has(letter));
  if (missing.length > 0) {
    errors.push(issue("color_identity", `The second part's mana symbols use ${missing.join(", ")} but the card's color_identity doesn't include them.`));
  }
  // A fuse card (TODO 4.7's fuse): each half ends with its Fuse line, and a
  // pair of two card types is a nudge (owner Q13 (b)).
  if (kind === "split" && options.fuse) {
    const own = lintFuseDesign(card);
    errors.push(...own.errors);
    warnings.push(...own.warnings);
  }
  return { errors, warnings };
}

// ---------------------------------------------------------------------------
// Autofix — the last resort, after the judge: only what has one right value
// ---------------------------------------------------------------------------

/** The saga's rows put in order: numbers into I–VI, each once, from I, in
 *  rows of the sizes written; empty rows and a seventh row dropped. Never a
 *  row invented. */
export function repairSagaRows(chapters: readonly { numerals: readonly number[]; text: string }[]): { numerals: number[]; text: string }[] {
  const rows = chapters
    .map((row) => ({ size: Math.max(1, new Set(row.numerals).size), first: row.numerals.length > 0 ? Math.min(...row.numerals) : 99, text: row.text.trim() }))
    .filter((row) => row.text)
    .sort((a, b) => a.first - b.first);
  const out: { numerals: number[]; text: string }[] = [];
  let next = 1;
  for (const row of rows) {
    if (next > 6) break;
    const numerals: number[] = [];
    for (let i = 0; i < row.size && next <= 6; i += 1) numerals.push(next++);
    out.push({ numerals, text: row.text });
  }
  return out;
}

/** Pre-repair of the first part, before the one-faced autofix runs: a type
 *  the kind can't take becomes its first one; a saga gets its Saga subtype
 *  and loses a Creature word. */
export function autofixLayoutFront<T extends LayoutDesignCard>(card: T, kind: AiLayoutKind): T {
  const fixed = { ...card };
  if (!LAYOUT_FRONT_TYPES[kind].includes(fixed.card_type)) fixed.card_type = LAYOUT_FRONT_TYPES[kind][0]!;
  // A prototype is an Artifact Creature (every printing; the kind's own
  // word, owner decision 5).
  if (kind === "prototype" && !supertypeHasWord(fixed.supertype, "Artifact")) fixed.supertype = withSupertypeWord(fixed.supertype, "Artifact");
  if (kind === "saga") {
    if (!fixed.subtypes.some((subtype) => subtype.trim().toLowerCase() === "saga")) fixed.subtypes = [...fixed.subtypes, "Saga"];
    // (…and no "Enchantment" word of its own: that is its card type.)
    for (const word of ["Creature", "Enchantment"]) {
      if (supertypeHasWord(fixed.supertype, word)) fixed.supertype = withoutSupertypeWord(fixed.supertype, word) || null;
    }
  }
  // A Room (Room PR 2c): "Enchantment — Room" — its Room subtype, no
  // Creature word (the frame draws no P/T) and no "Enchantment" of its own.
  if (kind === "room") {
    if (!fixed.subtypes.some((subtype) => subtype.trim().toLowerCase() === "room")) fixed.subtypes = ["Room", ...fixed.subtypes];
    for (const word of ["Creature", "Enchantment"]) {
      if (supertypeHasWord(fixed.supertype, word)) fixed.supertype = withoutSupertypeWord(fixed.supertype, word) || null;
    }
  }
  return fixed;
}

/** Repair of the layout fields after the one-faced autofix: the saga's rows
 *  (and its text from them), the second part's shape, and the card's
 *  colours — the whole card's from both parts (M2: split, aftermath, flip),
 *  a page kind's from its creature alone.
 *  `symbolMeanings` = the maker's own symbols (new pips PR 6): the FRONT's
 *  colours count them (a second part never names one). `fuse`: a fuse
 *  card's halves end with print's Fuse line (TODO 4.7's fuse,
 *  autofixFuseHalves: the kind's own keyword, its one right value). */
export function autofixLayoutParts<T extends LayoutDesignCard>(
  card: T,
  kind: AiLayoutKind,
  symbolMeanings?: SymbolMeanings | null,
  options: { fuse?: boolean } = {},
): T {
  const fixed = { ...card };
  if (kind === "saga") {
    fixed.power = null;
    fixed.toughness = null;
    if (!fixed.saga) return fixed;
    // The standard reminder is written again for the rows as repaired (its
    // "Sacrifice after N" follows the last chapter); a maker-style intro of
    // the model's own stays.
    const intro = /^\(As this Saga enters/.test(fixed.saga.intro ?? "") ? null : fixed.saga.intro;
    return normalizeLayoutDesign({ ...fixed, saga: { intro, chapters: repairSagaRows(fixed.saga.chapters) } }, kind);
  }
  // A leveler (TODO 4.5e, PR 2): its levels' spelling, never a level made up.
  if (kind === "leveler") return { ...fixed, rules_text: repairLevelerText(fixed.rules_text) };
  // A prototype (TODO 4.7): its Prototype line's spelling and place, never a
  // line made up — and the card's colour, which is its prototype's (owner
  // decision 3: one right value).
  if (kind === "prototype") {
    const rules_text = repairPrototypeText(fixed.rules_text);
    return { ...fixed, rules_text, color_identity: prototypeFillColors(rules_text, fixed.color_identity) };
  }
  // A Room (Room PR 2c): no stats, and the left door without the unlock
  // reminder (the frame prints it once).
  if (kind === "room") {
    fixed.power = null;
    fixed.toughness = null;
    fixed.rules_text = withoutRoomReminder(fixed.rules_text);
  }
  const second = fixed.second_part;
  if (!second) return fixed;
  const part = { ...second, subtypes: [...second.subtypes] };
  const allowed = LAYOUT_SECOND_TYPES[kind] ?? [];
  if (!allowed.includes(part.card_type)) part.card_type = allowed[0] as SecondPartDesign["card_type"];
  if (!secondPartDrawsCost(kind)) part.cost = "";
  else part.cost = withDrawableSymbols(part.cost);
  part.rules_text = withDrawableSymbols(part.rules_text);
  if (secondPartDrawsPt(kind)) {
    if (!part.power?.trim()) part.power = "2";
    if (!part.toughness?.trim()) part.toughness = "2";
  } else {
    part.power = null;
    part.toughness = null;
  }
  if (kind === "adventure" && !part.subtypes.some((subtype) => subtype.trim().toLowerCase() === "adventure")) {
    part.subtypes = ["Adventure", ...part.subtypes];
  }
  if (kind === "aftermath" && !/^aftermath\b/i.test(part.rules_text.trim())) {
    part.rules_text = `${AFTERMATH_LINE}\n${part.rules_text.trim()}`;
  }
  // The Omen spell (TODO 4.27): "Omen" its subtype — never "Adventure" —
  // and print's reminder after its effect.
  if (kind === "omen") {
    part.subtypes = ["Omen", ...part.subtypes.filter((subtype) => !["omen", "adventure"].includes(subtype.trim().toLowerCase()))];
    part.rules_text = withOmenReminder(part.rules_text);
  }
  // A Room's right door (Room PR 2c): the left door's type as repaired, and
  // never the unlock reminder.
  if (kind === "room") {
    Object.assign(part, roomDoorTypeOf(fixed));
    part.rules_text = withoutRoomReminder(part.rules_text);
  }
  fixed.second_part = part;
  // A page kind's card is its CREATURE's colour (owner 2026-12-06, #878's
  // Q1) — the first part's own symbols, the maker's own included, as the
  // one-faced autofix reads them (none: colourless); the spell's page is
  // its own colour, read from its cost by the fit (partColorFromCost).
  if (layoutColoursEachPart(kind)) {
    fixed.color_identity = colorWordsFromLetters(deriveColorLetters(fixed.cost, fixed.rules_text, symbolMeanings ?? null));
    return fixed;
  }
  // The whole card's colours: both parts' symbols (M2).
  const letters = new Set<ColorLetter>([
    ...deriveColorLetters(fixed.cost, fixed.rules_text, symbolMeanings ?? null),
    ...deriveColorLetters(part.cost, part.rules_text),
  ]);
  if (letters.size > 0) fixed.color_identity = colorWordsFromLetters([...letters].sort());
  return kind === "split" && options.fuse ? autofixFuseHalves(fixed) : fixed;
}

// ---------------------------------------------------------------------------
// The fit — every gate the creator's save runs, at plan time
// ---------------------------------------------------------------------------

/** The card as the creator will hold it once filled (the designed fields
 *  over the pinned ones). */
export type LayoutFace = {
  card_type: CardType;
  supertype: string | null | undefined;
  subtypes: readonly string[] | undefined;
  title: string | null | undefined;
  cost: string | null | undefined;
  rules_text: string | null | undefined;
  color_identity: readonly ColorIdentity[];
  power: string | null | undefined;
  toughness: string | null | undefined;
  second_part?: SecondPartDesign | null;
  /** The second part's cost is the MAKER's (a fill with Cost unticked on a
   *  card that holds one: secondPartCostKept) — no design can change it. */
  second_part_cost_kept?: boolean;
  /** The card's colour is the MAKER's (a fill with Colors unticked). */
  color_kept?: boolean;
  /** Each half's rules text is the MAKER's (a fill with Rules text unticked
   *  on a card that holds one): read on the fuse dress (TODO 4.7's fuse) —
   *  a kept half is the maker's, as the creator takes it; a half the AI
   *  wrote must end with its Fuse line (fuseTextMiss) — and on a Room (Room
   *  PR 2c): a door the AI wrote never holds the unlock reminder. */
  rules_kept?: boolean;
  second_part_rules_kept?: boolean;
};

export type LayoutPartColour = {
  /** frame_style.partColor: on where the frame draws each part in its own
   *  colour and both are verified; false where it draws it and they are
   *  not (the look off — the card's colour, never a refused save; a page
   *  kind's spell is held to it, layoutFitOf); absent where the frame draws
   *  no part colour. */
  on?: boolean;
  /** frame_style.firstPartColor (a split / aftermath half's own). */
  first?: ColorIdentity[];
  /** back_face.color_identity: the second part's colour ([] = the card's). */
  second?: ColorIdentity[];
};

export type LayoutFit = {
  ok: boolean;
  /** Why not, for the log. */
  reason: string | null;
  partColour: LayoutPartColour;
  /** The card's colour the fit settled on where it is not the face's: a
   *  page kind whose KEPT spell cost can't print on its own page — main's
   *  answer (M2), the card's colour covering both parts, the look off. */
  colors?: ColorIdentity[];
  /** No design can mend the refusal: it is the maker's kept spell cost
   *  (its words name it — what the plan tells the maker). */
  keptCost?: true;
  /** The fuse dress refused the card's TEXT (a half the AI wrote without
   *  its Fuse line or its effect, a bar with no words — TODO 4.7's fuse):
   *  redesigned once, then REFUSED at plan time — never the split fallback,
   *  which is a colour miss's alone (owner Q12 (a); the #899 check, F4). */
  fuseText?: true;
};

/** A split / aftermath half's own colour where it is not the whole card's
 *  key (the import's rule, firstPartColorOf). */
function firstPartColorOf(template: FrameTemplate, cost: string | null | undefined, whole: readonly ColorIdentity[]): ColorIdentity[] | undefined {
  if (getFrameProfile(template).partColorSeam === undefined) return undefined;
  const first = partColorFromCost(cost);
  if (first.length === 0) return undefined;
  return pickFrameColorKey(first) === pickFrameColorKey([...whole]) ? undefined : first;
}

/**
 * Whether the filled card saves on the kind's frame: its types, its rows or
 * second part (the layout lint), the kind gate, each part's colour (on where
 * both are verified, else off) and the published-frame gate in the colour
 * the frame is verified in. Pure: the plan reads it before any credit is
 * reserved, so nothing can fail after the art.
 *
 * A page kind (adventure, Prepare, Omen — owner 2026-12-06, #878's Q1) is
 * judged as its import lands: the card in its own (the creature's) colour,
 * the page in the spell's own (its cost's) where both are verified — else
 * the look is OFF and the page prints in the card's colour, so the spell is
 * HELD to it: a spell whose cost names a colour the card's doesn't cover
 * (the maker's bare gold covers any, M2's rule) is no fit, and the redo is
 * told why. The card's colour is not judged against the spell's here (it
 * may be the maker's own; a designed one passed pageKindColourProblem in
 * the design's lint, with the maker's own symbols).
 */
export function layoutFitOf(
  kind: AiLayoutKind,
  face: LayoutFace,
  verifiedKeys: ReadonlySet<string>,
  template: FrameTemplate = LAYOUT_TEMPLATE[kind],
): LayoutFit {
  const no = (reason: string): LayoutFit => ({ ok: false, reason, partColour: {} });
  const saga = kind === "saga" ? sagaFromRulesText(face.rules_text) : null;
  const lint = lintLayoutDesign(
    {
      title: face.title ?? "",
      cost: face.cost ?? "",
      card_type: face.card_type,
      supertype: face.supertype ?? null,
      subtypes: [...(face.subtypes ?? [])],
      color_identity: [...face.color_identity],
      rules_text: face.rules_text ?? "",
      power: face.power?.trim() ? face.power : null,
      toughness: face.toughness?.trim() ? face.toughness : null,
      loyalty: null,
      defense: null,
      ...(saga ? { saga: { intro: saga.intro, chapters: saga.chapters } } : {}),
      second_part: face.second_part ?? null,
    },
    kind,
    // (A Room's print shape beyond the save's gates — the left door's cost,
    // the reminder — is the design's lint's; the doors the AI wrote are
    // judged for the reminder below, the maker's own never: Room PR 2c.)
    kind === "room" ? { creatureColour: false, roomPrint: false } : { creatureColour: false },
  );
  if (lint.errors.length > 0) return no(lint.errors.map((e) => e.message).join(" "));
  if (kind === "room") {
    const doors: [string | null | undefined, boolean | undefined, string][] = [
      [face.rules_text, face.rules_kept, "the left door's"],
      [face.second_part?.rules_text, face.second_part_rules_kept, "the right door's"],
    ];
    for (const [text, kept, which] of doors) {
      const reminder = kept ? null : roomReminderProblem(text);
      if (reminder) return no(reminder.replace("a door's", which));
    }
  }
  const kindError = frameKindGateError(
    template,
    cardFieldsFace({ card_type: face.card_type, supertype: face.supertype, subtypes: face.subtypes, title: face.title, rules_text: face.rules_text }),
  );
  if (kindError) return no(kindError);
  // The fuse dress (TODO 4.7's fuse, owner Q11 (a)): a half the AI wrote
  // ends with its Fuse line, and the bar has words — no AI path lands a card
  // there out of print's shape or with an empty bar.
  const fuseDress = kind === "split" && isFuseFrame(template);
  if (fuseDress) {
    const miss = fuseTextMiss({
      front: face.rules_text,
      back: face.second_part?.rules_text,
      frontKept: Boolean(face.rules_kept),
      backKept: Boolean(face.second_part_rules_kept),
    });
    if (miss) return { ...no(miss.reason), fuseText: true as const };
  }
  const whole = [...face.color_identity];
  const pageKind = layoutColoursEachPart(kind);
  let partColour: LayoutPartColour = {};
  if (drawsPartColor(template)) {
    const second = partColorFromCost(face.second_part?.cost);
    const first = firstPartColorOf(template, face.cost, whole);
    const verdict = partColourVerdict(template, whole, first, second, verifiedKeys);
    partColour = verdict.ok ? { on: true, ...(first ? { first } : {}), second } : { on: false, second: [] };
    // The fuse dress is judged PART BY PART, as its import is (TODO 4.7's
    // fuse): both halves' colours verified there, never the card's whole
    // colour with the look off — short of it, the split frame (owner Q12
    // (a): layoutFrameFitOf), the maker told which colour it waits for.
    if (fuseDress && !verdict.ok) {
      const missing = partColourKeysMissing(template, whole, first, second, verifiedKeys);
      const keys = missing.length > 0 ? missing : [pickFrameColorKey(whole)];
      return no(`The Fuse frame isn't published in ${keys.map(colorWord).join(" and ")} yet`);
    }
  }
  const gateColours = frameGateColors(template, { partColor: partColour.on, firstPartColor: partColour.first }, whole);
  const gate = frameGateError(template, gateColours, verifiedKeys);
  if (gate) return no(gate);
  // The look OFF on a page kind: the page prints in the card's colour, so
  // the spell is held to it.
  if (pageKind && partColour.on === false) {
    const spell = deriveColorLetters(face.second_part?.cost, null);
    if (!colourCovers(whole, spell)) {
      const own = colorWord(pickFrameColorKey(partColorFromCost(face.second_part?.cost)));
      const label = KIND_DEFS[kind].label;
      if (!face.second_part_cost_kept) {
        return no(
          `The spell's own color (${own}) isn't published on the ${label} frame's page yet, so the spell would be printed in the creature's color (${colorWord(pickFrameColorKey(whole))}): give the spell a mana cost of the creature's color.`,
        );
      }
      // The spell's cost is the MAKER's, so no design can give it the
      // creature's colour: main's answer (M2) where its frame is verified —
      // the card's colour covering both parts, the look off.
      const cost = face.second_part?.cost ?? "";
      const keptNo = (reason: string): LayoutFit => ({ ok: false, reason, partColour: {}, keptCost: true });
      if (face.color_kept) {
        return keptNo(
          `The spell's mana cost you kept (${cost}) is ${own}: the ${label} frame's page isn't published in ${own} yet, and the card's color you kept (${colorWord(pickFrameColorKey(whole))}) doesn't cover it.`,
        );
      }
      const second = face.second_part!;
      const both = colorWordsFromLetters(
        [...new Set([...colorLettersFromWords(whole), ...deriveColorLetters(second.cost, second.rules_text)])].sort(),
      );
      if (frameGateError(template, both, verifiedKeys) === null) {
        return { ok: true, reason: null, partColour: { on: false, second: [] }, colors: both };
      }
      return keptNo(
        `The spell's mana cost you kept (${cost}) is ${own}: the ${label} frame's page isn't published in ${own} yet, and the frame isn't published in both parts' colors (${colorWord(pickFrameColorKey(both))}) either.`,
      );
    }
  }
  return { ok: true, reason: null, partColour };
}

/** The Variations skin of the kind's frame (TEMPLATE_SKIN_VARIANTS — the
 *  extended-art Prepare dress, TODO 4.27b; the fuse dress, TODO 4.7's fuse)
 *  that `current` names, or null: the frame a fill keeps the card on where
 *  it fits there. */
export function layoutSkinOf(kind: AiLayoutKind, current: string | null | undefined): FrameTemplate | null {
  const skins: readonly FrameTemplate[] = TEMPLATE_SKIN_VARIANTS[LAYOUT_TEMPLATE[kind]] ?? [];
  return current && skins.includes(current as FrameTemplate) ? (current as FrameTemplate) : null;
}

/**
 * The fit a layout fill is planned on, and the frame it saves on: a card
 * sitting on a Variations skin of the kind's frame (layoutSkinOf: the
 * extended-art Prepare dress) KEEPS it wherever the filled card passes every
 * gate there — the skin verified in the card's colour included — and else
 * the kind's own frame, as before (TODO 4.27b: a fill used to move the card
 * back to `prepare` without a word). A card on no skin: layoutFitOf alone.
 * The fuse dress (TODO 4.7's fuse — the skin a fill is designed for when
 * the maker picks it, layoutDesignTemplate): short of it, the split frame,
 * the Fuse line printed in each half's box as an import there does (owner
 * Q12 (a)), and `skinMiss` says why — the maker is told (fuseMoveNotice);
 * `skinMiss.text` marks a miss for the card's TEXT, which the plan never
 * lands on split (it redesigns, then refuses: the #899 check, F4).
 */
export function layoutFrameFitOf(
  kind: AiLayoutKind,
  face: LayoutFace,
  verifiedKeys: ReadonlySet<string>,
  current?: string | null,
): LayoutFit & { template: FrameTemplate; skinMiss?: { reason: string; text: boolean } } {
  const skin = layoutSkinOf(kind, current);
  if (skin) {
    const onSkin = layoutFitOf(kind, face, verifiedKeys, skin);
    if (onSkin.ok) return { ...onSkin, template: skin };
    if (isFuseFrame(skin)) {
      return {
        ...layoutFitOf(kind, face, verifiedKeys),
        template: LAYOUT_TEMPLATE[kind],
        skinMiss: { reason: onSkin.reason ?? "It can't be put on the Fuse frame", text: Boolean(onSkin.fuseText) },
      };
    }
  }
  return { ...layoutFitOf(kind, face, verifiedKeys), template: LAYOUT_TEMPLATE[kind] };
}

/** What the maker is told when a fuse design missed the Fuse frame (owner
 *  Q12 (a)): why, in the fit's own words, and where it is — with the Fuse
 *  line in each half's box where both halves hold one (as an import of a
 *  fuse printing draws on split). */
export function fuseMoveNotice(
  miss: { reason: string },
  landed: FrameTemplate,
  halves: { front: string | null | undefined; back: string | null | undefined },
): string {
  const both = fuseHalfHolds(halves.front) && fuseHalfHolds(halves.back);
  return `${miss.reason}, so it's on ${FRAME_TEMPLATE_LABELS[landed]}${both ? ", its Fuse line printed in each half's box" : ""}.`;
}

/** True when a half's text holds a Fuse line. */
const fuseHalfHolds = (text: string | null | undefined) => (text ?? "").split(/\r\n|\r|\n/).some(isFuseLine);

// ---------------------------------------------------------------------------
// The fill — what the creator pours into its back_face.* paths
// ---------------------------------------------------------------------------

/** A second part as the fill hands it to the creator: the `back_face.*`
 *  fields the frame draws, only those the fill was asked for. */
export type FillSecondPart = {
  title?: string;
  cost?: string;
  card_type?: CardType;
  supertype?: string | null;
  subtypes?: string[];
  rules_text?: string;
  power?: string | null;
  toughness?: string | null;
  /** The second part's own colour (TODO 4.26); [] = the card's. */
  color_identity?: ColorIdentity[];
  /** A split / aftermath half's own window: the SAME stored picture as the
   *  card's (owner 2026-10-28 — still one picture, one credit). Set by the
   *  step once the picture is painted (secondHalfSharesPicture). A
   *  double-faced card's back (PR 3, lib/ai/dfc-design.ts): its OWN
   *  picture, painted by the back's step. */
  art_url?: string;
  /** A double-faced card's back (PR 3): its flavour, and the credit of its
   *  own picture. Never on a two-part card's second part (never drawn). */
  flavor_text?: string | null;
  artist_credit?: string;
};

/** True when the frame paints the second half in a window of its own (split,
 *  aftermath): the fill puts the card's one picture there too. */
export function secondHalfSharesPicture(template: FrameTemplate | string | null | undefined): boolean {
  // Read from the PROFILE (the #899 check, F6): a frame that paints its
  // halves across a seam with a window each — split, aftermath and their
  // skins (the fuse dress, the MH2 sketch aftermath); never a template list,
  // which missed a skin (the Room's seam has one window).
  if (!template) return false;
  const profile = getFrameProfile(template as FrameTemplate);
  return profile.partColorSeam !== undefined && Boolean(profile.secondFace?.artSlot);
}

/** The second part's units the fill may write, and the front tick each
 *  follows. */
type SecondPartUnit = "title" | "cost" | "rules_text" | "stats";
const UNIT_FIELD: Record<SecondPartUnit, string> = { title: "title", cost: "cost", rules_text: "rules_text", stats: "stats" };

/** The unit's value the maker KEEPS, or undefined: kept only when its tick
 *  is off AND the card holds one (a second part with no name keeps none). */
function keptUnit(unit: SecondPartUnit, want: readonly string[], locked: LockedSecondPart | undefined): boolean {
  if (want.includes(UNIT_FIELD[unit])) return false;
  if (unit === "stats") return Boolean(locked?.power?.trim() || locked?.toughness?.trim());
  return Boolean(locked?.[unit]?.trim());
}

/** True when a fill keeps the maker's second-part cost (Cost unticked on a
 *  card that holds one, a frame that draws it) — the fit's
 *  `second_part_cost_kept`. */
export function secondPartCostKept(kind: AiLayoutKind, want: readonly string[], locked: LockedSecondPart | undefined): boolean {
  return secondPartDrawsCost(kind) && keptUnit("cost", want, locked);
}

/** True when a fill keeps the maker's second-part rules text (Rules text
 *  unticked on a card that holds one) — the fit's `second_part_rules_kept`
 *  (TODO 4.7's fuse). */
export function secondPartRulesKept(want: readonly string[], locked: LockedSecondPart | undefined): boolean {
  return keptUnit("rules_text", want, locked);
}

/** Whether the frame draws the unit on the second part. */
function drawsUnit(kind: AiLayoutKind, unit: SecondPartUnit): boolean {
  if (unit === "cost") return secondPartDrawsCost(kind);
  if (unit === "stats") return secondPartDrawsPt(kind);
  return true;
}

/**
 * The designed second part as the fill hands it: every unit the frame draws
 * that the maker does not KEEP — a ticked one, and one the card holds no
 * value for (a card that becomes split has no right half to keep: the AI
 * writes its name even with Title unticked). The ONE rule mergedSecondPart
 * reads too, so the plan's fit judges exactly the card the fill makes.
 * (The fill is only offered with the card type written, so the type words
 * always come with it.)
 */
export function fillSecondPartOf(
  kind: AiLayoutKind,
  second: SecondPartDesign,
  want: readonly string[],
  locked?: LockedSecondPart,
): FillSecondPart {
  const writes = (unit: SecondPartUnit) => drawsUnit(kind, unit) && !keptUnit(unit, want, locked);
  const out: FillSecondPart = {
    card_type: second.card_type,
    supertype: second.supertype,
    subtypes: [...second.subtypes],
  };
  if (writes("title")) out.title = second.title;
  if (writes("cost")) out.cost = second.cost;
  if (writes("rules_text")) out.rules_text = second.rules_text;
  if (writes("stats")) {
    out.power = second.power;
    out.toughness = second.toughness;
  }
  return out;
}

/** The second part as the card will hold it: what the fill writes
 *  (fillSecondPartOf) over what the maker keeps. */
export function mergedSecondPart(
  kind: AiLayoutKind,
  designed: SecondPartDesign | null | undefined,
  want: readonly string[],
  locked: LockedSecondPart | undefined,
): SecondPartDesign | null {
  if (!designed) return null;
  const kept = (unit: SecondPartUnit) => keptUnit(unit, want, locked);
  return {
    ...designed,
    title: kept("title") ? locked!.title! : designed.title,
    cost: !secondPartDrawsCost(kind) ? "" : kept("cost") ? locked!.cost! : designed.cost,
    rules_text: kept("rules_text") ? locked!.rules_text! : designed.rules_text,
    power: !secondPartDrawsPt(kind) ? null : kept("stats") ? (locked?.power ?? null) : designed.power,
    toughness: !secondPartDrawsPt(kind) ? null : kept("stats") ? (locked?.toughness ?? null) : designed.toughness,
  };
}

/**
 * The pins a layout fill reads: the front's stats only where its kind
 * draws them. A saga, a split or an aftermath card prints no power /
 * toughness on its first part, but a new card's form still holds the
 * default stats — pinned, they refused every saga ("no stats") and told the
 * designer to keep a 1/1 on a spell. Loyalty and defense never apply.
 */
export function layoutLockedOf<T extends { card_type?: CardType; power?: string; toughness?: string; loyalty?: string; defense?: string }>(
  locked: T,
  kind: AiLayoutKind,
): T {
  const { loyalty: _loyalty, defense: _defense, ...rest } = locked;
  void _loyalty;
  void _defense;
  if (LAYOUT_FRONT_TYPES[kind].includes("creature")) return rest as T;
  const { power: _power, toughness: _toughness, ...spell } = rest;
  void _power;
  void _toughness;
  return spell as T;
}

/**
 * Why a fill must be refused BEFORE any model call, or null: a kept saga
 * text that is no saga (the designer may not touch it), a kept colour the
 * kind's frame isn't published in. A split / aftermath card kept gold may
 * still land on its first half's own colour (4.26), so a gold seam frame is
 * left to the fit.
 */
export function layoutPrecheckError(input: {
  kind: AiLayoutKind;
  want: readonly string[];
  lockedRules: string | null | undefined;
  lockedColors: readonly ColorIdentity[] | null | undefined;
  verifiedKeys: ReadonlySet<string>;
  /** The frame the design is made for (layoutDesignTemplate): a taught skin
   *  — the fuse dress, TODO 4.7's fuse — or the kind's own (the default). */
  template?: FrameTemplate;
  /** The second part's rules text the maker keeps (a fuse design: its bar's
   *  words may be there). */
  lockedSecondRules?: string | null;
}): string | null {
  const { kind, want, verifiedKeys } = input;
  const template = input.template ?? LAYOUT_TEMPLATE[kind];
  const fuse = kind === "split" && isFuseFrame(template);
  // …and a fuse design whose kept rules text gives the bar no words (TODO
  // 4.7's fuse, the #899 check F4): no design can mend the maker's text,
  // and the dress would print an empty bar.
  if (fuse && !want.includes("rules_text") && fuseBarText(input.lockedRules, input.lockedSecondRules) === null) {
    return `The rules text you kept has no Fuse line for the Fuse frame's bar. Tick Rules text so the AI writes each half's, or add Fuse on the Text step, or pick the Split frame. No credits were used.`;
  }
  if (kind === "saga" && !want.includes("rules_text")) {
    const rows = sagaFromRulesText(input.lockedRules);
    const problems = sagaRowProblems(rows);
    if (problems.length > 0) {
      return `The rules text you kept can't be a saga's chapters — ${problems[0]} Tick Rules text so the AI writes them, or write them as "I — …", "II — …". No credits were used.`;
    }
  }
  // …and a kept text that is no leveler's levels (TODO 4.5e, PR 2).
  if (kind === "leveler" && !want.includes("rules_text")) {
    const problems = levelerDesignProblems(input.lockedRules);
    if (problems.length > 0) {
      return `The rules text you kept can't be a leveler's levels — ${problems[0]} Tick Rules text so the AI writes them, or write them as "LEVEL 1-3" and "LEVEL 4+", each with its power/toughness. No credits were used.`;
    }
  }
  // …and a kept text that is no prototype's (TODO 4.7) — or one whose
  // prototype is another colour than the colour kept: the card is its
  // prototype's colour (owner decision 3), so no design can mend it.
  if (kind === "prototype" && !want.includes("rules_text")) {
    const problems = prototypeTextProblems(input.lockedRules);
    if (problems.length > 0) {
      return `The rules text you kept can't be a prototype's — ${problems[0]} Tick Rules text so the AI writes it, or fill in the Prototype row on the Text step. No credits were used.`;
    }
    const band = prototypeColorsOfText(input.lockedRules);
    const kept = input.lockedColors ?? [];
    if (!want.includes("color_identity") && kept.length > 0 && band.length > 0 && pickFrameColorKey(band) !== pickFrameColorKey([...kept])) {
      return `The prototype you kept is ${colorWord(pickFrameColorKey(band))}, and a prototype card is its prototype's color. Tick Colors so the AI follows it, or change the prototype's cost. No credits were used.`;
    }
  }
  if (!want.includes("color_identity") && input.lockedColors && input.lockedColors.length > 0 && verifiedKeys.size > 0) {
    const key = pickFrameColorKey([...input.lockedColors]);
    const seamGold = key === "m" && getFrameProfile(template).partColorSeam !== undefined;
    // (A fuse design lands on the dress or, short of it, on split — owner
    // Q12 (a): a kept colour either is published in is no refusal; the
    // #899 check, F3.)
    const keys = fuse ? [...layoutColorKeys(kind, verifiedKeys, template), ...layoutColorKeys(kind, verifiedKeys)] : layoutColorKeys(kind, verifiedKeys);
    if (!seamGold && !keys.includes(key)) {
      return fuse
        ? `Neither the Fuse frame nor the Split frame is published in ${colorWord(key)} yet. Tick Colors so the AI picks one they are. No credits were used.`
        : `The ${KIND_DEFS[kind].label} frame isn't published in ${colorWord(key)} yet. Tick Colors so the AI picks one it is, or pick another kind. No credits were used.`;
    }
  }
  return null;
}
