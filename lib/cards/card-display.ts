// Pure, framework-free card-display helpers shared by BOTH the live preview
// (components/cards/card-preview.tsx, a client component) and the Satori bake
// (lib/render/card-image.tsx, server-only). No "use client" / "server-only"
// directive so either side can import it without crossing the boundary.
//
// Centralizing the "which stat does this card type show?" logic here is what
// keeps the editor preview and the exported PNG in agreement — previously each
// renderer defined its own copy and they drifted (e.g. the bake gated loyalty
// on rarity instead of card type).

import {
  CARD_FINISH_VALUES,
  DEFAULT_FRAME_TEMPLATE,
  FRAME_TEMPLATE_VALUES,
  RETIRED_CARD_FINISHES,
  RETIRED_FRAME_TEMPLATES,
  type CardFinish,
  type CardType,
  type FrameTemplate,
} from "@/types/card";
import { literalStars, stripTextMarkup, twinMarkup } from "@/lib/cards/text-markup";

/** The text a retired template's replacement depends on: a card or form
 *  face (camelCase) or a stored row (snake_case). */
export type FrameTextFace = {
  rulesText?: string | null;
  flavorText?: string | null;
  rules_text?: string | null;
  flavor_text?: string | null;
};

/**
 * The frame a RETIRED template reads as (RETIRED_FRAME_TEMPLATES in
 * types/card.ts; TODO 4.54), or null for any other value. With a `face`
 * that carries rules or flavour text the answer is the frame with a text
 * box; without one — or with no face to judge by (a URL parameter, a bare
 * frame_style) — the bare frame.
 */
export function retiredFrameTemplate(
  template: string | null | undefined,
  face?: FrameTextFace | null,
): FrameTemplate | null {
  const retired = template ? RETIRED_FRAME_TEMPLATES.get(template) : undefined;
  if (!retired) return null;
  const hasText =
    face != null &&
    Boolean((face.rulesText ?? face.rules_text)?.trim() || (face.flavorText ?? face.flavor_text)?.trim());
  return hasText ? retired.withText : retired.bare;
}

// Coerce a persisted frame template to a known one. A RETIRED template reads
// as its replacement (retiredFrameTemplate — pass the card's text when it is
// at hand, so a retired token frame with text lands on the text-box frame);
// older cards may also carry the retired "regular" placeholder (or an
// empty/unknown value): those resolve to the default frame, so the renderers
// never point at a deleted asset folder.
export function normalizeFrameTemplate(
  template: string | null | undefined,
  face?: FrameTextFace | null,
): FrameTemplate {
  if ((FRAME_TEMPLATE_VALUES as readonly string[]).includes(template ?? "")) {
    return template as FrameTemplate;
  }
  return retiredFrameTemplate(template, face) ?? DEFAULT_FRAME_TEMPLATE;
}

/**
 * A SAVE payload that still names a retired template, with the template
 * replaced by the frame the payload's own text asks for (TODO 4.54's
 * acceptance: "save on the token frame their text asks for") — run on the
 * raw payload BEFORE it is parsed: the validator's preprocess sees only the
 * field, so on its own it stores the bare frame. Anything else — a current
 * template, no frame_style, a non-object — is returned as it came.
 */
export function withRetiredFrameTemplate(payload: unknown): unknown {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const frameStyle = (payload as { frame_style?: unknown }).frame_style;
  if (frameStyle === null || typeof frameStyle !== "object" || Array.isArray(frameStyle)) return payload;
  const template = (frameStyle as { template?: unknown }).template;
  if (typeof template !== "string") return payload;
  const text = payload as { rules_text?: unknown; flavor_text?: unknown };
  const replacement = retiredFrameTemplate(template, {
    rules_text: typeof text.rules_text === "string" ? text.rules_text : null,
    flavor_text: typeof text.flavor_text === "string" ? text.flavor_text : null,
  });
  if (!replacement) return payload;
  return { ...payload, frame_style: { ...frameStyle, template: replacement } };
}

/**
 * The frame_style an EDIT stores for a row whose stored template is retired
 * (TODO 4.54), or null when it is not: the same style on the frame the row
 * reads as, judged by the text the row will HOLD after the edit. An edit
 * never sends its template (lib/creator/revise.ts), so without this a
 * retired value would stay in the row for good.
 */
export function retiredFrameStyleRewrite<T extends { template?: unknown }>(
  frameStyle: T | null | undefined,
  savedText: FrameTextFace,
): (Omit<T, "template"> & { template: FrameTemplate }) | null {
  const template = frameStyle?.template;
  const replacement = typeof template === "string" ? retiredFrameTemplate(template, savedText) : null;
  return replacement && frameStyle ? { ...frameStyle, template: replacement } : null;
}

// Coerce a persisted finish to a current one: a retired value maps to the
// finish that draws the same pixels (RETIRED_CARD_FINISHES in types/card.ts),
// and a missing or unknown value is "regular", so the creator never shows or
// re-submits a finish the validator would refuse.
export function normalizeCardFinish(finish: unknown): CardFinish {
  if (typeof finish !== "string") return "regular";
  if ((CARD_FINISH_VALUES as readonly string[]).includes(finish)) {
    return finish as CardFinish;
  }
  return RETIRED_CARD_FINISHES.get(finish) ?? "regular";
}

// Subtypes that print P/T without being creatures — Vehicles show their
// crewed stats, Spacecraft their stationed stats. Matched case-insensitively
// so hand-typed subtypes ("vehicle") behave like imported ones ("Vehicle").
const PT_SUBTYPES = new Set(["vehicle", "spacecraft"]);

// ---------------------------------------------------------------------------
// Token type words (TODO 3b.15). A token's card types ride in `supertype`
// ("Token Artifact Creature — Thopter" is card_type token with "Artifact
// Creature" in supertype — the importer's rule, TODO 1.3), so the P/T and
// the frame read them from there. Printed order: Enchantment, Artifact,
// Creature ("Token Enchantment Artifact Creature — Golem", TEOC #13).
// ---------------------------------------------------------------------------

/** The card-type words the token kind's picker toggles, in printed order. */
export const TOKEN_TYPE_WORDS = ["Enchantment", "Artifact", "Creature"] as const;
export type TokenTypeWord = (typeof TOKEN_TYPE_WORDS)[number];

/** The words of a supertype, as typed ("Legendary  Artifact" → two). */
export function supertypeWords(supertype: string | null | undefined): string[] {
  return (supertype ?? "").split(/\s+/).filter(Boolean);
}

/** True when the supertype holds `word` (case-insensitive, whole word). */
export function supertypeHasWord(
  supertype: string | null | undefined,
  word: string,
): boolean {
  const lower = word.toLowerCase();
  return supertypeWords(supertype).some((part) => part.toLowerCase() === lower);
}

/** True when the supertype names a token's card type (Creature, Artifact or
 *  Enchantment). A token with none prints a bare "Token" (a Copy, TFDN #26)
 *  — or is a legacy row from before the picker (see printsPowerToughness). */
export function hasTokenTypeWord(supertype: string | null | undefined): boolean {
  return TOKEN_TYPE_WORDS.some((word) => supertypeHasWord(supertype, word));
}

// Printed order of the words left of a type line's dash: the supertypes
// (Basic, Legendary, Ongoing, Snow, World, then Unstable's Host / Elite),
// then the card types (Kindred, Enchantment, Artifact, Land, Planeswalker,
// Creature) — "Legendary Snow Artifact Creature", "Legendary Enchantment
// Artifact" (Bident of Thassa), "Artifact Land", "Enchantment Land" (Urza's
// Saga), "Land Creature" (Dryad Arbor), "Host Artifact Creature" (UST #139).
// Held to Scryfall's type lines by tests/unit/cards/type-line-order.test.ts
// (survey 2026-10-08: no black-bordered printing reads another order).
// Instant, Sorcery and Battle are NOT ranked: a printed line never sets a
// ranked word after them ("Kindred Instant"), so as a card type they print
// last, where a word nobody ranked prints.
const TYPE_WORD_RANK: Readonly<Record<string, number>> = {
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

/**
 * Type words in the order cards print them (TODO 1.20): every unbroken run
 * of words TYPE_WORD_RANK knows is put in rank order (words of one rank keep
 * their typed order — "Kindred" and "Tribal" are one word in two eras), and
 * a word it does not know stays exactly where it was typed, with nothing
 * moved across it — "Land - Artifact" (a hand-drawn dash) and "Legendary
 * Comedic Saga" print as their owner wrote them.
 */
function inPrintedOrder(words: readonly string[]): string[] {
  const out: string[] = [];
  let run: Array<{ word: string; rank: number }> = [];
  const flush = () => {
    // Array.prototype.sort is stable: equal ranks keep their typed order.
    out.push(...run.sort((a, b) => a.rank - b.rank).map((entry) => entry.word));
    run = [];
  };
  for (const word of words) {
    const rank = TYPE_WORD_RANK[word.toLowerCase()];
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
 * The supertype with `word` added in printed order (TYPE_WORD_RANK): before
 * the first word that prints after it, else last; a word the rank doesn't
 * know ("Emblem") goes last. Every other word is kept where it is, and a
 * supertype that already says the word comes back unchanged (its spacing
 * normalised). A token's picker toggles write through this (TODO 3b.15):
 * "Legendary" + Artifact → "Legendary Artifact"; "Artifact" + Enchantment →
 * "Enchantment Artifact"; "Land" + Creature → "Land Creature".
 */
export function withSupertypeWord(
  supertype: string | null | undefined,
  word: string,
): string {
  const words = supertypeWords(supertype);
  if (supertypeHasWord(supertype, word)) return words.join(" ");
  const rank = TYPE_WORD_RANK[word.toLowerCase()];
  const at =
    rank === undefined
      ? -1
      : words.findIndex((part) => (TYPE_WORD_RANK[part.toLowerCase()] ?? -1) > rank);
  return (at < 0 ? [...words, word] : [...words.slice(0, at), word, ...words.slice(at)]).join(" ");
}

/** The supertype without `word` (any case); every other word kept, in
 *  order — undoes withSupertypeWord. */
export function withoutSupertypeWord(
  supertype: string | null | undefined,
  word: string,
): string {
  const lower = word.toLowerCase();
  return supertypeWords(supertype)
    .filter((part) => part.toLowerCase() !== lower)
    .join(" ");
}

/**
 * Whether the card type shows a P/T: a creature; any other card whose type
 * words say "Creature" — a token ("Token Artifact — Treasure" has none, TODO
 * 3b.15), and a land that is also a creature (Dryad Arbor, "Land Creature —
 * Forest Dryad": the importer makes it a land with "Creature" in supertype,
 * TODO 1.3 / 1.20); any card with a Vehicle or Spacecraft subtype. Never an
 * emblem (CR 114: no types). The creator's P/T inputs and the AI's stat
 * rules follow this; the renderers print through printsPowerToughness,
 * which adds the stored tokens from before the picker.
 */
export function showsPowerToughness(
  cardType: CardType | null | undefined,
  subtypes?: readonly string[] | null,
  supertype?: string | null,
): boolean {
  if (cardType === "creature") return true;
  if (cardType !== "emblem" && cardType !== "dungeon" && supertypeHasWord(supertype, "Creature")) return true;
  return (subtypes ?? []).some((s) => PT_SUBTYPES.has(s.trim().toLowerCase()));
}

/** A face as far as its printed P/T goes. */
export type PowerToughnessFace = {
  cardType?: CardType | null;
  subtypes?: readonly string[] | null;
  supertype?: string | null;
  power?: string | null;
  toughness?: string | null;
};

/**
 * Whether a face PRINTS its P/T — both renderers (and the stat-fit scope)
 * gate on this: it has a value and its type shows one (showsPowerToughness).
 * A token with a value and no type word at all also prints it: before the
 * picker (TODO 3b.15) every token was a creature, so a stored one written
 * then keeps its P/T. Migration 0128 gives those rows "Creature"; this keeps
 * one written by an older client after it (or before it ran) printing too.
 */
export function printsPowerToughness(face: PowerToughnessFace): boolean {
  if (!face.power && !face.toughness) return false;
  if (showsPowerToughness(face.cardType, face.subtypes, face.supertype)) return true;
  return face.cardType === "token" && !hasTokenTypeWord(face.supertype);
}

/**
 * Whether a face has text for its rules box: rules or flavour text that isn't
 * blank (String.prototype.trim — its whitespace, no other character). Both
 * renderers draw the box's text (and a translucent box's backdrop) only then,
 * and the token frame's text box follows it (TODO 4.49 (b): the creator, the
 * AI jobs and migration 0129, whose SQL mirrors this trim). The frame still
 * decides whether it prints it: a basic land's, and a textless frame's, never.
 */
export function hasRulesBoxText(face: { rulesText?: string | null; flavorText?: string | null }): boolean {
  return Boolean(face.rulesText?.trim() || face.flavorText?.trim());
}

export function showsLoyalty(cardType: CardType | null | undefined): boolean {
  return cardType === "planeswalker";
}

export function showsDefense(cardType: CardType | null | undefined): boolean {
  return cardType === "battle";
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
}

// ---------------------------------------------------------------------------
// Saga chapters. The Saga frame has no normal text box — its rules are a
// vertical list of chapters down the left rail. We parse the card's rules text
// into chapters by their Roman-numeral markers ("I — …", "II, III — …",
// "IV: …"). Lines without a marker continue the previous chapter; lines before
// the first marker are dropped (sagas put the lore-counter reminder in the
// frame, not the text). Shared by the preview + bake so both render the same.
// ---------------------------------------------------------------------------

export type SagaChapter = { marker: string; text: string };

const CHAPTER_LINE =
  /^\s*([ivx]+(?:\s*,\s*[ivx]+)*)\s*[—:–-]\s*(.+)$/i;

/** A line that opens a chapter ("I — …", "II, III — …", "IV: …"). */
export function isChapterLine(line: string): boolean {
  return CHAPTER_LINE.test(line.trim());
}

export function parseChapters(
  rulesText: string | null | undefined,
): SagaChapter[] {
  if (!rulesText?.trim()) return [];
  const out: SagaChapter[] = [];
  for (const raw of rulesText.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = CHAPTER_LINE.exec(line);
    if (match) {
      out.push({
        marker: match[1].toUpperCase().replace(/\s+/g, ""),
        text: match[2].trim(),
      });
    } else if (out.length > 0) {
      out[out.length - 1].text += ` ${line}`;
    }
  }
  return out;
}

/** Lines before the first chapter marker — the saga's intro/reminder text
 *  ("(As this Saga enters …)"), printed above chapter I on real cards. */
export function parseSagaIntro(
  rulesText: string | null | undefined,
): string | null {
  if (!rulesText?.trim()) return null;
  const intro: string[] = [];
  for (const raw of rulesText.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    if (CHAPTER_LINE.test(line)) break;
    intro.push(line);
  }
  return intro.length > 0 ? intro.join(" ") : null;
}

// ---------------------------------------------------------------------------
// Planeswalker loyalty abilities. Real M15 planeswalkers print each ability as
// its own row with a loyalty-cost badge (+1 / −3 / 0) in a left rail and
// alternating row shading. We parse the card's rules text by leading loyalty
// costs; lines without one (static abilities) render as unbadged rows. Shared
// by the preview + bake so both render the same.
// ---------------------------------------------------------------------------

export type LoyaltyAbility = { cost: string | null; text: string };

const LOYALTY_LINE = /^\s*([+\-−–]?)\s*(\d+|X)\s*:\s*(.+)$/i;

/** One rules line as the renderers read a walker's row
 *  (parseLoyaltyAbilities): its loyalty-cost prefix AS SENT ("+2: ", "−3:
 *  ") and the ability's text after it — or, for a static line, no prefix
 *  and the whole line. prefix + text is the line. */
export function loyaltyLineParts(line: string): { prefix: string; text: string } {
  const match = LOYALTY_LINE.exec(line);
  if (!match) return { prefix: "", text: line };
  const text = match[3]!;
  return { prefix: line.slice(0, line.length - text.length), text };
}

export function parseLoyaltyAbilities(
  rulesText: string | null | undefined,
): LoyaltyAbility[] {
  if (!rulesText?.trim()) return [];
  const out: LoyaltyAbility[] = [];
  for (const raw of rulesText.split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = LOYALTY_LINE.exec(line);
    if (match) {
      // Normalize the sign to ASCII so the Satori bake (whose fonts lack
      // U+2212) and the browser render the identical glyph.
      const sign = match[1] === "+" ? "+" : match[1] ? "-" : "";
      out.push({
        cost: `${sign}${match[2].toUpperCase()}`,
        text: match[3].trim(),
      });
    } else {
      out.push({ cost: null, text: line });
    }
  }
  return out;
}

/**
 * The words LEFT of a type line's dash (TODO 1.20 + 3b.16).
 *
 * WITHOUT `printedTypes` (null / absent — every card saved before 3b.16, and
 * every card whose maker left the Types field as it was pre-filled, an AI
 * card, an import that reads as the built line) the line is BUILT:
 * `supertype` holds every type word but the card type's own (the importer's
 * rule, TODO 1.3), so the card type's word is added to them and the line is
 * put in printed order (inPrintedOrder): "Legendary Enchantment Creature",
 * "Artifact Creature", "Enchantment Land" (Urza's Saga: an enchantment with
 * "Land"), "Land Creature" (Dryad Arbor: a land with "Creature"), "Legendary
 * Enchantment Artifact" (Bident of Thassa), "Kindred Instant".
 *
 * WITH `printedTypes` (a string — the Types field as its maker typed it,
 * cards.printed_types, migration 0137; "" is a maker who emptied it) the
 * line is those words AS TYPED: their order, with or without the card type's
 * word (owner 2026-10-09: the maker's own order wins). What the card IS —
 * its frame, its P/T, its hubs — never reads this: that stays `card_type` +
 * `supertype`.
 *
 * A token prints "Token" FIRST either way (TODO 3b.15, the M15-on wording:
 * a fixed prefix, never part of the field): "Token Creature", "Token
 * Legendary Artifact Creature", a bare "Token" for a Copy (TFDN #26). An
 * emblem prints "Emblem" alone (CR 114: no supertypes), whatever is stored.
 */
export function typeLineWords({
  supertype,
  cardType,
  printedTypes,
}: {
  supertype?: string | null;
  cardType?: CardType | null;
  printedTypes?: string | null;
}): string[] {
  // The Types words as PRINTED: a `*…*` span's stars are display markup
  // (lib/cards/text-markup.ts) — no reader of the words sees them.
  return typeLineWordsOf({ supertype, cardType, printedTypes: stripTextMarkup(printedTypes) });
}

function typeLineWordsOf({
  supertype,
  cardType,
  printedTypes,
}: {
  supertype?: string | null;
  cardType?: CardType | null;
  printedTypes?: string | null;
}): string[] {
  if (cardType === "emblem") return ["Emblem"];
  // A dungeon (TODO 4.86): "Dungeon" (+ its optional subtype, "Dungeon —
  // Undercity"), Scryfall's type line — what its page, lists and exports
  // say. Its CARD prints no type line (the renderers hide the band on the
  // dungeon frame), and it has no supertypes (CR 309).
  if (cardType === "dungeon") return ["Dungeon"];
  if (typeof printedTypes === "string") {
    const typed = supertypeWords(printedTypes);
    return cardType === "token" ? ["Token", ...typed] : typed;
  }
  const words = supertypeWords(supertype);
  if (cardType === "token") return ["Token", ...inPrintedOrder(words)];
  return inPrintedOrder(cardType ? [...words, capitalize(cardType)] : words);
}

type TypeLineFace = {
  supertype?: string | null;
  cardType?: CardType | null;
  subtypes?: readonly string[] | null;
  printedTypes?: string | null;
};

// Builds the "Supertype Type — Subtype Subtype" line shown in the type bar:
// typeLineWords, then the subtypes as typed ("Emblem — Kaito" with an
// emblem's optional subtype, TODO 6.23). The card page's details and
// JSON-LD, the OG image and every list print this one string — PLAIN: a
// Types word's `*…*` span is markup, never here (buildTypeLineMarkup is the
// renderers' line, with it).
// A maker who emptied the Types field (`printedTypes: ""`) prints the
// subtypes alone, with no dash — or nothing at all; "Type" is only the
// placeholder of a face with no type yet (the creator's first paint).
export function buildTypeLine({ supertype, cardType, subtypes, printedTypes }: TypeLineFace): string {
  return assembleTypeLine(
    typeLineWords({ supertype, cardType, printedTypes }).join(" "),
    subtypes?.filter(Boolean).join(" ") ?? "",
    printedTypes,
  );
}

function assembleTypeLine(left: string, right: string, printedTypes: string | null | undefined): string {
  if (left && right) return `${left} — ${right}`;
  if (left || right) return left || right;
  return typeof printedTypes === "string" ? "" : "Type";
}

/**
 * The type line as BOTH renderers draw it: buildTypeLine's words with their
 * `*…*` spans (lib/cards/text-markup.ts) — the Types words as typed
 * (`printed_types` is display only and keeps them) and the subtypes'
 * display twin (`printed_subtypes`) where it still strips to the subtypes
 * (twinMarkup). The BEHAVIOURAL columns never carry markup: words built from
 * `supertype` (no typed Types line) and the plain `subtypes` (no live twin)
 * print every star as typed (literalStars), as they did before 0219 — a
 * stored `*Elf*` subtype is no span. stripTextMarkup of it is buildTypeLine
 * exactly.
 */
export function buildTypeLineMarkup(face: TypeLineFace & { printedSubtypes?: string | null }): string {
  const subtypes = face.subtypes?.filter(Boolean).join(" ") ?? "";
  const words = typeLineWordsOf(face).join(" ");
  return assembleTypeLine(
    typeof face.printedTypes === "string" ? words : literalStars(words),
    twinMarkup(face.printedSubtypes, subtypes) ?? literalStars(subtypes),
    face.printedTypes,
  );
}

/** A type line split at its em dash, for a frame that prints it in two boxes
 *  (TextSlot.split, TODO 3.24): "Basic Land — Forest" → ["Basic Land",
 *  "Forest"]. A line with no dash ("Basic Land" on Wastes) prints whole in
 *  the left box. */
export function splitTypeLine(typeLine: string): [string, string] {
  const at = typeLine.indexOf("\u2014");
  if (at < 0) return [typeLine.trim(), ""];
  return [typeLine.slice(0, at).trim(), typeLine.slice(at + 1).trim()];
}

// A single-line display-font (Beleren) text — title, type line, the display
// footer — with every inner run of spaces joined into ONE no-break space.
// Satori places each word after a space at the sum of the preceding
// characters' UNKERNED advances but draws each word kerned, so every word
// started late by the kerning inside the words before it: "Jester's Mask"
// baked a word gap nearly twice the browser's (Beleren kerns ' + s alone by
// −224/2048 em). A no-break space keeps the line one run that Satori
// draws kerned from its first glyph. Both renderers print the same string,
// so both also drop Beleren's space-pair kerns (space + A, comma + space…),
// which the bake never applied. MPlantin has no kerning; body text keeps
// its spaces (it wraps). Satori still SIZES the run unkerned, which only
// shows where the line isn't at its band's start — the bake's centred bands
// correct for it (alignedText, lib/render/card-image.tsx).
export function displayLine(text: string): string {
  return text.replace(/(\S)[ \t\n]+(?=\S)/g, "$1\u00a0");
}

/** displayLine for a slot set in either face (TextSlot.font: the footer is
 *  body text unless its profile says "display"). */
export function slotLine(font: "display" | "body" | undefined, text: string): string {
  return font === "display" ? displayLine(text) : text;
}

/** What a footer's artist line starts with unless its profile says
 *  otherwise (TextSlot.prefix, TODO 4.8.0). */
export const FOOTER_PREFIX = "Art: ";

/** A footer's artist line as BOTH renderers print it: the profile's prefix
 *  (FOOTER_PREFIX when it names none — "Illus. " on the 1993–2003 prints,
 *  4.10a–c) and the credit, or "Unknown" for a card without one — or NULL
 *  on a footer that says `noArtist: "omit"` (the 1993 frame, owner
 *  2026-10-08): no artist, no credit line, and neither renderer draws the
 *  footer. */
export function footerArtistLine(
  footer: { prefix?: string; noArtist?: "omit" } | null | undefined,
  artistCredit: string | null | undefined,
): string | null {
  const prefix = footer?.prefix ?? FOOTER_PREFIX;
  if (artistCredit?.trim()) return `${prefix}${artistCredit}`;
  return footer?.noArtist === "omit" ? null : `${prefix}Unknown`;
}

// ---------------------------------------------------------------------------
// Mana cost as words — the plain-text twin of the pips a crawler can't read
// from the rendered card. "{2}{U}{U}" → "2 generic, 2 blue"; hybrid,
// Phyrexian, snow, energy and X symbols spelled out. Unknown tokens are
// passed through verbatim rather than dropped.
// ---------------------------------------------------------------------------

const MANA_WORDS: Record<string, string> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colorless",
  S: "snow",
  E: "energy",
  X: "X",
  Y: "Y",
  Z: "Z",
};

export function describeManaCost(cost: string | null | undefined): string {
  if (!cost) return "";
  const tokens = [...cost.matchAll(/\{([^}]+)\}/g)].map((m) => m[1].toUpperCase());
  if (tokens.length === 0) return "";
  const parts: string[] = [];
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  for (const [token, n] of counts) {
    if (/^\d+$/.test(token)) {
      parts.push(`${Number(token) * n} generic`);
      continue;
    }
    const halves = token.split("/");
    let word: string;
    if (halves.length === 3 && halves[2] === "P") {
      // A two-colour Phyrexian symbol ({W/U/P}): either colour, or 2 life.
      word = `${MANA_WORDS[halves[0]] ?? halves[0]} or ${MANA_WORDS[halves[1]] ?? halves[1]} or 2 life`;
    } else if (halves.length === 2 && halves[1] === "P") {
      word = `${MANA_WORDS[halves[0]] ?? halves[0]} or 2 life`;
    } else if (halves.length === 2 && /^\d+$/.test(halves[0])) {
      word = `${halves[0]} generic or ${MANA_WORDS[halves[1]] ?? halves[1]}`;
    } else if (halves.length === 2) {
      word = `${MANA_WORDS[halves[0]] ?? halves[0]} or ${MANA_WORDS[halves[1]] ?? halves[1]}`;
    } else {
      word = MANA_WORDS[token] ?? token;
    }
    parts.push(n > 1 ? `${n} ${word}` : word);
  }
  return parts.join(", ");
}
