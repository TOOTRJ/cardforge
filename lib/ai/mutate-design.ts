// ---------------------------------------------------------------------------
// Mutate creatures in the AI engine (TODO 4.7's mutate, the frame's AI PR) —
// the pure half: what the designer is told on the mutate frame, what the
// lint holds a design there to, what the machine fix repairs, the gate a
// GENERATED card passes to land on the frame, and the guard a remix's
// renamed text passes. No model call, no React, no Supabase
// (tests/unit/ai/mutate-design.test.ts).
//
// The DATA is the card's one `rules_text` in Scryfall's own shape (owner
// answer 3, 2026-12-04; lib/cards/mutate.ts is the grammar — no
// `face_content`, no column): the model answers that text, linted and
// repaired here.
//
// THE PRINTED SHAPE (Scryfall `keyword:mutate`, 2026-12-04: 34 cards, 146
// printings — design-backup/mutate/research/data/mutate-prints.json):
//
//     Mutate {1}{G}{G} (If you cast this spell for its mutate cost, put it
//       over or under target non-Human creature you own. They mutate into
//       the creature on top plus all abilities from under it.)
//     Reach, trample
//     Whenever this creature mutates, destroy target artifact or …
//
//   • Every one is a CREATURE (34 / 34), never a Human (0 / 34: the mutate
//     target is "non-Human").
//   • Its FIRST line is the Mutate line with print's reminder word for word
//     (34 / 34) — the frame prints it in its band (splitMutateText).
//   • The mutate cost's colours are the card cost's (34 / 34); its mana
//     value within 2 of the card's (34 / 34).
//   • Under it, one to three abilities (51–213 characters on print); 29 / 34
//     say "Whenever this creature mutates, …".
//
// The DESIGNER is told this shape only on the mutate frame (the AI dialog's
// Creature frame "Mutate" — owner Q8 (a), 2026-12-09: lib/ai/frame-brief.ts):
// every other prompt is what it always was — a frame picked by name sticks
// (M15 picked = M15), and only a random / Surprise-me design that writes a
// Mutate line follows onto the frame where it is verified. The lint's
// ERRORS are the frame's needs (a Mutate line first, its cost mana, a
// creature, never a Human); print's habits are WARNINGS the judge reads,
// nothing refused (owner Q9 (a)). A generated card lands on the frame only
// with a text in the grammar (generatedMutateFrameFits, resolveGeneratedFrame).
// ---------------------------------------------------------------------------

import { MUTATE_REMINDER, mutateLineOf, splitMutateText } from "@/lib/cards/mutate";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { MUTATE_BASE, MUTATE_DRESS } from "@/lib/creator/mutate-follow";
import { parseManaCost, type LintIssue, type ParsedManaCost } from "@/lib/ai/mtg-rules";
import { customSymbolCodeOfInner, type SymbolMeanings } from "@/lib/symbols/symbol-token";
import type { CardKind } from "@/lib/creator/card-kinds";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import type { CardType, ColorIdentity, FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// What the designer is told
// ---------------------------------------------------------------------------

/** About how much text the box under the band holds at print's size: the
 *  longest printed box is 213 characters (Auspicious Starrix). */
export const MUTATE_BOX_BUDGET = 210;

/** Print's Mutate line for the brief's example (Gemrazer, IKO #155). */
const EXAMPLE_LINE = `Mutate {1}{G}{G} ${MUTATE_REMINDER}`;

/** The mutate card's shape, for the mutate frame's brief (frameBrief). */
export const MUTATE_SHAPE_RULES = [
  'It is a MUTATE creature (as Ikoria prints them): card_type "creature", never a Human (its subtypes must NOT include "Human" — it mutates onto non-Human creatures).',
  `rules_text: its FIRST line is the Mutate line, word for word: "${EXAMPLE_LINE}" — with the card's own mutate cost in place of {1}{G}{G}: mana in the card's own color(s), its mana value within 2 of the card's (print: one less, most often). Then one or two short abilities, one per line, usually one "Whenever this creature mutates, …".`,
  `The abilities under the Mutate line must fit the box under it: under about ${MUTATE_BOX_BUDGET} characters in all. The card calls itself "this creature".`,
].join(" ");

/** Told on the mutate frame when the design may be colourless (frameBrief):
 *  the frame's `c` is the silver artifact frame (owner answer 8 — no
 *  colourless mutate card is printed), so a colourless one is an Artifact
 *  Creature, or it stays off the frame (COLORLESS_ARTIFACT_FRAMES, owner
 *  2026-12-09). */
export const MUTATE_COLORLESS_RULE =
  'A colorless one is an Artifact Creature: its supertype must include "Artifact" (the frame\'s colorless look is the artifact frame).';

/** What the judge is told on the mutate frame: the Mutate line is not its to
 *  restyle. */
export const MUTATE_JUDGE_RULE =
  'A mutate creature keeps its shape in rules_text: the Mutate line first — "Mutate {cost}" followed by print\'s reminder word for word — then its abilities. Fix what the findings name and leave the rest of that shape exactly as it is.';

// ---------------------------------------------------------------------------
// Lint
// ---------------------------------------------------------------------------

export type MutateLintInput = {
  title?: string;
  cost?: string | null;
  card_type: CardType | string;
  supertype?: string | null;
  subtypes?: readonly string[] | null;
  color_identity?: readonly ColorIdentity[] | null;
  rules_text: string | null | undefined;
};

const issue = (field: LintIssue["field"], message: string): LintIssue => ({ field, message });

const lines = (text: string | null | undefined) => (text ?? "").split(/\r\n|\r|\n/);

/** True when a card of these colours and type words is colourless with no
 *  Artifact word — the card the frame's artifact-only `c` never dresses
 *  (colorlessFrameFits, COLORLESS_ARTIFACT_FRAMES). */
export function colourlessNonArtifact(colours: readonly ColorIdentity[] | null | undefined, supertype: string | null | undefined, cardType?: string | null): boolean {
  return pickFrameColorKey([...(colours ?? [])]) === "c" && cardType !== "artifact" && !/(^|\s)artifact(\s|$)/i.test(supertype ?? "");
}

/** True when the subtypes say Human, whatever its case. */
export function saysHuman(subtypes: readonly string[] | null | undefined): boolean {
  return (subtypes ?? []).some((subtype) => subtype.trim().toLowerCase() === "human");
}

/**
 * A mutate cost read as mana: with the OWNER's symbol meanings where the
 * caller holds them (the design lint, the frame-first fit — lib/ai/
 * own-symbols.ts designSymbolMeanings), so `{1}{*EMBER}` counts as the
 * maker's symbol; without them (the landing gate, the notice) the owner's
 * `{*CODE}` tokens are read as valid and the rest as plain mana — whether a
 * code is the owner's is the general lint's and the save's question
 * (unknownSymbolCodesIn), never this grammar's. (The Class levels' rule,
 * lib/ai/class-case-design.ts levelCostOf.)
 */
function mutateCostOf(cost: string, meanings: SymbolMeanings | null | undefined): { parsed: ParsedManaCost; custom: boolean } | null {
  const custom = /\{\*[^{}]*\}/.test(cost) && [...cost.matchAll(/\{([^{}]*)\}/g)].some((group) => customSymbolCodeOfInner(group[1]!) !== null);
  if (meanings) {
    const parsed = parseManaCost(cost, meanings);
    return parsed ? { parsed, custom } : null;
  }
  const plain = cost.replace(/\{([^{}]*)\}/g, (group, inner: string) => (customSymbolCodeOfInner(inner) ? "" : group));
  if (plain.trim() === "") return custom ? { parsed: { symbols: [], manaValue: 0, colorLetters: [] }, custom } : null;
  const parsed = parseManaCost(plain);
  return parsed ? { parsed, custom } : null;
}

/** The lines of a text that read as Mutate lines, in order. */
function mutateLinesOf(text: string | null | undefined): string[] {
  return lines(text).filter((line) => mutateLineOf(line) !== null);
}

/**
 * What is wrong with a mutate card's RULES TEXT against the frame's grammar
 * — the ERRORS a design on the frame is held to and the landing gate reads
 * (generatedMutateFrameFits): no Mutate line, or not the first line (the
 * band would print empty); a mutate cost that isn't mana or names none; a
 * second Mutate line (it prints in the box). [] when the frame draws the
 * text as print does. `meanings`: the owner's symbols (mutateCostOf).
 */
export function mutateTextProblems(rulesText: string | null | undefined, meanings?: SymbolMeanings | null): string[] {
  const split = splitMutateText(rulesText);
  if (!split.mutate) {
    return mutateLinesOf(rulesText).length > 0
      ? [`The Mutate line is the FIRST line of a mutate card's text — the frame prints it in its band above the box: "${EXAMPLE_LINE}" (its own mutate cost), then the abilities.`]
      : [`A mutate card's rules text opens with its Mutate line, word for word: "${EXAMPLE_LINE}" (its own mutate cost), then its abilities.`];
  }
  const problems: string[] = [];
  const cost = mutateCostOf(split.mutate.cost, meanings);
  if (cost === null) {
    problems.push(`The mutate cost ${split.mutate.cost} isn't valid mana — use curly-brace mana symbols such as {2}{G}.`);
  } else if (!cost.custom && cost.parsed.manaValue === 0 && cost.parsed.colorLetters.length === 0) {
    problems.push(`The mutate cost ${split.mutate.cost} names no mana — give it the mana it costs, such as {2}{G}.`);
  }
  if (mutateLinesOf(rulesText).length > 1) problems.push("A mutate card has ONE Mutate line, the first.");
  return problems;
}

/** The mutate design's ERRORS (a slot on the mutate frame): its text, and
 *  its type line — a creature, never a Human. */
export function mutateDesignProblems(card: MutateLintInput, meanings?: SymbolMeanings | null): LintIssue[] {
  const out = mutateTextProblems(card.rules_text, meanings).map((message) => issue("rules_text", message));
  if (card.card_type !== "creature") out.push(issue("supertype", `A mutate card is card_type "creature" — never ${card.card_type}.`));
  if (saysHuman(card.subtypes)) {
    out.push(issue("supertype", 'A mutate creature is never a Human (it mutates onto non-Human creatures): its subtypes must NOT include "Human".'));
  }
  // (Only where the design says its colours: a colourless one is an Artifact
  // Creature — the frame's `c` is the artifact frame.)
  if (card.color_identity && colourlessNonArtifact(card.color_identity, card.supertype, card.card_type)) {
    out.push(issue("supertype", 'A colorless mutate creature is an Artifact Creature (the frame\'s colorless look is the artifact frame): put "Artifact" in its supertype, or give it a color.'));
  }
  return out;
}

/**
 * The mutate design's print-shape WARNINGS (owner Q9 (a): the judge reads
 * them, nothing is refused): the reminder not print's (which the machine fix
 * puts right anyway), a mutate cost in other colours than the card's own
 * cost, its mana value more than 2 from the card's, no "mutates" trigger,
 * the box over its budget. Every cost is read with the owner's symbols.
 */
export function mutateDesignWarnings(card: MutateLintInput, meanings?: SymbolMeanings | null): LintIssue[] {
  const split = splitMutateText(card.rules_text);
  if (!split.mutate) return [];
  const warnings: LintIssue[] = [];
  if (split.mutate.reminder !== MUTATE_REMINDER) {
    warnings.push(issue("rules_text", `The Mutate line ends with print's reminder, word for word: "${MUTATE_REMINDER}"`));
  }
  const mutate = mutateCostOf(split.mutate.cost, meanings)?.parsed ?? null;
  const own = (card.cost ?? "").trim() === "" ? null : (mutateCostOf(card.cost ?? "", meanings)?.parsed ?? null);
  if (mutate && own) {
    const ownLetters = new Set(own.colorLetters);
    const mutateLetters = new Set(mutate.colorLetters);
    const same = ownLetters.size === mutateLetters.size && [...ownLetters].every((letter) => mutateLetters.has(letter));
    if (!same) {
      warnings.push(
        issue("rules_text", `The mutate cost ${split.mutate.cost} names ${mutateLetters.size > 0 ? [...mutateLetters].join(", ") : "no color"} — print's mutate costs are in the card's own colors (${ownLetters.size > 0 ? [...ownLetters].join(", ") : "none"}).`),
      );
    }
    if (Math.abs(mutate.manaValue - own.manaValue) > 2) {
      warnings.push(issue("balance", `The mutate cost (mana value ${mutate.manaValue}) is more than 2 from the card's own (${own.manaValue}): print's are within 2, most often one less.`));
    }
  }
  if (!/\bmutates\b/i.test(split.box)) {
    warnings.push(issue("rules_text", 'Most printed mutate creatures (29 of 34) have a "Whenever this creature mutates, …" ability.'));
  }
  if (split.box.trim().length > MUTATE_BOX_BUDGET) {
    warnings.push(issue("rules_text", `The abilities under the Mutate line run ${split.box.trim().length} characters — the box holds about ${MUTATE_BOX_BUDGET}: shorten them.`));
  }
  return warnings;
}

/** The lint of a design on the mutate frame (lib/ai/card-design.ts, beside
 *  the one-faced lint). */
export function lintMutateDesign(card: MutateLintInput, meanings?: SymbolMeanings | null): { errors: LintIssue[]; warnings: LintIssue[] } {
  return { errors: mutateDesignProblems(card, meanings), warnings: mutateDesignWarnings(card, meanings) };
}

// ---------------------------------------------------------------------------
// The machine fix — spelling and place, never a mutate cost made up
// ---------------------------------------------------------------------------

/** A cost as written: brace symbols, or a bare run like "2G" / "1UU". */
const COST = String.raw`((?:\{[^{}\s]+\})+|\d{1,2}[WUBRGC]*|[WUBRGC]+)`;
/** A Mutate line written another way: a colon or a dash after the word, no
 *  braces round the cost, a paraphrased reminder or none, a full stop —
 *  "mutate: {1}{g}{g}", "Mutate 1GG.", "Mutate {2}{U} (Put it on a
 *  creature.)". A cost is what makes it one: a bare "Mutate" is not. */
// (Case-sensitive but for the word: a bare cost is capitals — "Mutate bug"
// is no cost.)
const NEAR_MUTATE_LINE = new RegExp(String.raw`^\s*(?:[Mm]utate|MUTATE)\s*(?:[:—–-]\s*)?${COST}\s*\.?\s*(\([^()]*\))?\s*\.?\s*$`);

/** A cost in braces and capitals ("1GG" → "{1}{G}{G}", "{1}{g}" →
 *  "{1}{G}"); an owner's symbol ({*CODE}) is left as written. */
function bracedCost(cost: string): string {
  if (cost.includes("{")) return cost.replace(/\{([^{}]+)\}/g, (group, inner: string) => (inner.startsWith("*") ? group : `{${inner.toUpperCase()}}`));
  const match = /^(\d*)([A-Za-z]*)$/.exec(cost)!;
  return `${match[1] ? `{${Number(match[1])}}` : ""}${[...match[2]!.toUpperCase()].map((letter) => `{${letter}}`).join("")}`;
}

/** The cost a line reads as a Mutate line, strictly or near it — null for
 *  any other line. */
function nearMutateCost(line: string): string | null {
  const strict = mutateLineOf(line);
  if (strict) return strict.cost;
  const near = NEAR_MUTATE_LINE.exec(line);
  return near ? near[1]! : null;
}

/**
 * A mutate card's text put into the printed shape by machine: its FIRST line
 * that reads as a Mutate line — strictly or near it ("mutate: 1GG", "Mutate
 * {2}{u} (Put it on a creature.)") — written as print sets it ("Mutate", the
 * cost in braces and capitals, print's reminder word for word) and moved to
 * the top, every other line's text as it was. Never a Mutate line invented,
 * a cost made up or a line dropped: a text with none stays as it is, and then
 * never lands on the frame. Idempotent. A text it REWRITES comes back with
 * "\n" line ends throughout (a "\r\n" or lone "\r" becomes "\n": an AI
 * design's own text, never a maker's); one whose first line is print's
 * already comes back byte for byte. A bare cost is read in CAPITALS only
 * ("Mutate 1GG"): "mutate 1gg" is no cost, by design (never "Mutate bug").
 */
export function repairMutateText(rulesText: string): string {
  const all = lines(rulesText);
  const at = all.findIndex((line) => nearMutateCost(line) !== null);
  if (at < 0) return rulesText;
  const canonical = `Mutate ${bracedCost(nearMutateCost(all[at]!)!.trim())} ${MUTATE_REMINDER}`;
  // Print's line already first: the text as it is, its line ends included.
  if (at === 0 && all[0] === canonical) return rulesText;
  const rest = all.filter((_, index) => index !== at);
  // (The blank lines that only stood before the line go with its old place.)
  while (rest.length > 0 && rest[0]!.trim() === "" && at > 0) rest.shift();
  return [canonical, ...rest].join("\n");
}

// ---------------------------------------------------------------------------
// The landing — the gate a GENERATED card passes, and the follow
// ---------------------------------------------------------------------------

/**
 * True when a GENERATED card may land on `template` as far as the mutate
 * frame goes (owner Q8 (a); the #893 lesson: no AI path lands a design out
 * of the grammar): any other frame, or the mutate frame for a text with no
 * error of the grammar (mutateTextProblems: the Mutate line first, its cost
 * mana, one such line) on a card that is no Human. Stricter than the
 * creator's follow (saysMutateKeyword — a maker sees the band and its note;
 * a job saves with nobody looking). resolveGeneratedFrame (the card job, the
 * deck AI, a fill, the frame-first fit) reads it.
 */
export function generatedMutateFrameFits(
  template: string | null | undefined,
  rulesText: string | null | undefined,
  subtypes?: readonly string[] | null,
): boolean {
  return !isMutateFrame(template) || (mutateTextProblems(rulesText).length === 0 && !saysHuman(subtypes));
}

/**
 * The frame a generated creature takes as far as the mutate dress goes —
 * the creator's follow (stepMutateFollow) for the AI (owner Q8 (a)): on the
 * dress's base (M15) the dress when the card's text is in the grammar
 * (generatedMutateFrameFits) and `available` (the caller's pool) has it; on
 * the dress, the base when the card is out of it or the dress isn't
 * available; any other template, kind or card as it is. A RANDOM draw reads
 * it from the base (`follow`); a frame asked for BY NAME only off the dress
 * (M15 picked = M15).
 */
export function mutateDressFor(
  kind: CardKind | undefined,
  template: FrameTemplate,
  face: { rulesText?: string | null; subtypes?: readonly string[] | null } | undefined,
  available: (template: FrameTemplate) => boolean,
  options: { follow: boolean },
): FrameTemplate {
  if (kind !== "creature") return template;
  const fits = generatedMutateFrameFits(MUTATE_DRESS, face?.rulesText, face?.subtypes);
  if (isMutateFrame(template)) return fits && available(template) ? template : MUTATE_BASE;
  if (options.follow && template === MUTATE_BASE && fits && available(MUTATE_DRESS)) return MUTATE_DRESS;
  return template;
}

/** Why a design for the mutate frame picked was kept elsewhere — in its own
 *  words, in the order the gates read them: its card type, a Human, a
 *  colourless card with no Artifact word (the frame's `c` is the artifact
 *  frame), its text's grammar, then the frame's colours. Null when none applies (the
 *  generic notice). The sentence is the redo's note too. */
export function mutateMoveReason(input: {
  cardType: CardType | string;
  supertype?: string | null;
  subtypes?: readonly string[] | null;
  rulesText?: string | null;
  /** The card's frame colour key (pickFrameColorKey). */
  colorKey?: string | null;
  /** The frame isn't published in the card's colour: its word ("green"). */
  unpublishedColour?: string | null;
  where: string;
}): string | null {
  const { where } = input;
  if (input.cardType !== "creature") return `A mutate card is a creature, ${where}`;
  if (saysHuman(input.subtypes)) return `A mutate creature is never a Human, ${where}`;
  if (input.colorKey === "c" && !/(^|\s)artifact(\s|$)/i.test(input.supertype ?? "")) return `A colorless mutate creature is an Artifact Creature, ${where}`;
  const split = splitMutateText(input.rulesText);
  if (!split.mutate) {
    return mutateLinesOf(input.rulesText).length > 0 ? `Its Mutate line isn't its first line, ${where}` : `Its text doesn't open with a Mutate line, ${where}`;
  }
  const problems = mutateTextProblems(input.rulesText);
  if (problems.length > 0) {
    return mutateLinesOf(input.rulesText).length > 1 ? `It has more than one Mutate line, ${where}` : `Its mutate cost isn't mana, ${where}`;
  }
  if (input.unpublishedColour) return `The Mutate frame isn't published in ${input.unpublishedColour} yet, ${where}`;
  return null;
}

// ---------------------------------------------------------------------------
// The remix's renamed text (owner Q14 (a))
// ---------------------------------------------------------------------------

/** A line of a mutate card's text that holds no name: a Mutate line (lib/
 *  cards/mutate.ts' grammar). A remix's renaming leaves it as it is
 *  (applyRemixNames' `keepLine`): a card titled "Mutate" or "1" never
 *  rewrites its band. */
export function isMutateStructureLine(line: string): boolean {
  return mutateLineOf(line) !== null;
}

/** True when a remix's renamed text still has its source's Mutate line,
 *  character for character, FIRST, and no Mutate line made or unmade
 *  elsewhere — the guard that a new name never touched the band (the remix
 *  copies the rules and only swaps the card's names in them). A source with
 *  NO Mutate line first has no band to keep on the frame: false (a remix
 *  only lands there with one). */
export function sameMutateShape(before: string | null | undefined, after: string | null | undefined): boolean {
  const band = splitMutateText(before).band;
  if (band === null || splitMutateText(after).band !== band) return false;
  const a = mutateLinesOf(before);
  const b = mutateLinesOf(after);
  return a.length === b.length && a.every((line, i) => line === b[i]);
}
