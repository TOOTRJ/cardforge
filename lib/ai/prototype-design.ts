// ---------------------------------------------------------------------------
// Prototype creatures in the AI engine (TODO 4.7, the frame's AI PR) — the
// pure half: what the designer is told, what the lint holds a designed
// prototype to, what the machine fix repairs, how a per-field fill of the
// rules text keeps the card's Prototype line, and the guard a remix's
// renamed text passes. No model call, no React, no Supabase
// (tests/unit/ai/prototype-design.test.ts).
//
// THE PRINTED SHAPE (Scryfall `is:prototype`, 2026-12-04: 21 cards, 49
// printings — lib/cards/prototype.ts is the grammar):
//
//     Prototype {1}{W} — 2/2 (You may cast this spell with different mana
//     cost, color, and size. It keeps its abilities and types.)
//     <the card's abilities, one per line>
//
//   • Every prototype is an ARTIFACT CREATURE whose own mana cost is generic
//     ({5} … {10}) and whose own power / toughness is the big one.
//   • Its Prototype line is the FIRST line of its text (49 of 49): a cost of
//     two to six mana in ONE colour ({1}{W}, {2}{U}{U}, {3}{G}{G}), at most
//     three symbols on paper, and a smaller power / toughness. Every paper
//     printing carries print's reminder word for word.
//   • The card's colour is the prototype's (owner decision 3): the band is
//     drawn in it, and the frame is gated in it.
//
// The DESIGNER is told this shape only when it designs a prototype (the AI
// dialog's Prototype kind — layoutFrameBrief) or fills the rules text of a
// card on the Prototype frame: every other design's prompt is what it always
// was. The lint's errors are the Prototype kind's alone; a generated card
// lands on the frame only when its text has the shape (the plan's fit
// refuses it otherwise, before anything is charged).
// ---------------------------------------------------------------------------

import {
  PROTOTYPE_REMINDER,
  prototypeBandColors,
  prototypeLineOf,
  prototypeLinesOf,
  prototypeRestOf,
  prototypeSpansOf,
  serializePrototypeLine,
  type PrototypeLine,
} from "@/lib/cards/prototype";
import { applyPrototypeEdit, prototypeCostFits, prototypeRowsOfText } from "@/lib/creator/prototype-rows";
import type { ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// What the designer is told
// ---------------------------------------------------------------------------

/** Print's Prototype line for the brief's example (Autonomous Assembler,
 *  BRO #34). */
const EXAMPLE_LINE = serializePrototypeLine({ cost: "{1}{W}", power: "2", toughness: "2", reminder: PROTOTYPE_REMINDER });

/** The prototype's shape, for the layout brief (layoutShapeRules) and the
 *  fill's note on the Prototype frame (prototypeFillNote). */
export const PROTOTYPE_SHAPE_RULES = [
  'It is a PROTOTYPE creature (as The Brothers\' War prints them): card_type "creature", supertype "Artifact" (an Artifact Creature), its own mana cost GENERIC only (print uses {5} to {10}) and its own big power and toughness.',
  `rules_text: its FIRST line is the Prototype line, word for word: "${EXAMPLE_LINE}" — with the card's own prototype cost and power/toughness in place of {1}{W} and 2/2: a smaller, cheaper version of the same creature, its cost two to six mana with colored mana of ONE color (print: {1}{W}, {2}{U}{U}, {3}{G}{G}; at most five symbols, plain ones), its power/toughness below the card's. Then the card's abilities, if any, one per line — short, under about 100 characters each. The card calls itself "this creature".`,
  "color_identity is the prototype cost's color (the band is printed in it); the card's own cost names no color.",
].join(" ");

/** What the judge is told: the Prototype line is not its to restyle. */
export const PROTOTYPE_JUDGE_RULE =
  'A prototype keeps its shape in rules_text: the Prototype line first — "Prototype {cost} — P/T" followed by print\'s reminder — then its abilities, and color_identity the prototype cost\'s color. Fix what the findings name and leave the rest of that shape exactly as it is.';

// ---------------------------------------------------------------------------
// Lint
// ---------------------------------------------------------------------------

/** The text's lines that read as Prototype lines, in order (the grammar's
 *  first is the band's; any other stays in the box as typed). */
function prototypeLineIndexes(rulesText: string): number[] {
  return prototypeLinesOf(rulesText)
    .map((line, index) => (prototypeLineOf(line.text) ? index : -1))
    .filter((index) => index >= 0);
}

/**
 * What is wrong with a prototype's RULES TEXT — each an ERROR of the
 * Prototype kind's lint, and what a kept text (layoutPrecheckError) and a
 * fill of the rules text (prototypeFillText) are held to: no Prototype line
 * (an empty band); two of them (the second prints in the box); a prototype
 * cost that names no colour (the band has none to be drawn in) or is too
 * wide for print's longest cost box (it runs over the band's text). [] when
 * the frame draws the text as print does. (Where the line sits and its
 * reminder are a DESIGN's spelling, which the engine puts right before the
 * lint — normalizeLayoutDesign, repairPrototypeText; a maker's own text may
 * keep them as typed, as the creator's editor does.)
 */
export function prototypeTextProblems(rulesText: string | null | undefined): string[] {
  const text = rulesText ?? "";
  const line = prototypeSpansOf(text).line;
  if (!line) {
    return [`A prototype's rules text opens with its Prototype line, word for word: "${EXAMPLE_LINE}" (its own cost and power/toughness).`];
  }
  const problems: string[] = [];
  if (prototypeLineIndexes(text).length > 1) {
    problems.push("A prototype has ONE Prototype line.");
  }
  if (prototypeBandColors(line.cost).length === 0) {
    problems.push(`The prototype's cost ${line.cost} names no color: give it colored mana of one color ({1}{W}, {2}{U}{U}) — the band is printed in that color.`);
  }
  if (!prototypeCostFits(line.cost)) {
    problems.push(`The prototype's cost ${line.cost} is too wide for print's longest cost box: at most five symbols, no more than two of them hybrid or Phyrexian.`);
  }
  return problems;
}

/** The colours `a` and `b` name, as sets. */
function sameColours(a: readonly ColorIdentity[], b: readonly ColorIdentity[]): boolean {
  return a.length === b.length && a.every((colour) => b.includes(colour));
}

/** The supertype word every printed prototype has (owner decision 5: the
 *  kind's own word, kindTypeWord). */
const ARTIFACT_WORD = /(^|\s)artifact(\s|$)/i;

/**
 * What is wrong with a designed prototype against the printed shape — the
 * Prototype kind's lint ERRORS (lib/ai/layout-design.ts lintLayoutDesign):
 * its rules text (prototypeTextProblems), the Artifact word, and the card's
 * colour, which is its prototype's (owner decision 3: the frame draws the
 * band and is gated in it). [] when the design is in shape.
 */
export function prototypeDesignProblems(card: {
  supertype: string | null | undefined;
  color_identity: readonly ColorIdentity[];
  rules_text: string | null | undefined;
}): string[] {
  const problems = prototypeTextProblems(card.rules_text);
  if (!ARTIFACT_WORD.test(card.supertype ?? "")) {
    problems.push('A prototype is an Artifact Creature: its supertype says "Artifact".');
  }
  const line = prototypeSpansOf(card.rules_text).line;
  const band = line ? prototypeBandColors(line.cost) : [];
  if (band.length > 0 && !sameColours(band, card.color_identity)) {
    problems.push(`A prototype card is its prototype's color: color_identity ${JSON.stringify(band)} (the band is printed in it).`);
  }
  return problems;
}

/** A cost's mana value, or null for a cost that isn't plain braces. */
function plainManaValue(cost: string | null | undefined): number | null {
  const groups = (cost ?? "").trim().match(/\{[^{}]*\}/g) ?? [];
  if (groups.join("") !== (cost ?? "").replace(/\s+/g, "")) return null;
  let value = 0;
  for (const group of groups) {
    const inner = group.slice(1, -1).toUpperCase();
    if (/^\d+$/.test(inner)) value += Number(inner);
    else if (inner === "X") continue;
    else value += /^2\//.test(inner) ? 2 : 1;
  }
  return value;
}

/** True when a cost names a coloured symbol (a W, U, B, R or G anywhere in
 *  a brace). */
const hasColouredSymbol = (cost: string | null | undefined) => /\{[^{}]*[WUBRG][^{}]*\}/i.test(cost ?? "");

/**
 * The prototype's print-shape WARNINGS (the judge reads them; nothing is
 * refused): a card cost that names a colour (print's are generic) and a
 * prototype that isn't cheaper than the card.
 */
export function prototypeDesignWarnings(card: { cost: string | null | undefined; rules_text: string | null | undefined }): string[] {
  const warnings: string[] = [];
  if (hasColouredSymbol(card.cost)) {
    warnings.push("A prototype's own mana cost is generic, as print's ({7}): its color is the prototype's.");
  }
  const line = prototypeSpansOf(card.rules_text).line;
  const own = plainManaValue(card.cost);
  const proto = line ? plainManaValue(line.cost) : null;
  if (own !== null && proto !== null && proto >= own) {
    warnings.push(`The prototype (mana value ${proto}) is the cheaper way to cast the card: its cost is below the card's own (${own}).`);
  }
  return warnings;
}

// ---------------------------------------------------------------------------
// The machine fix — the last resort after the judge
// ---------------------------------------------------------------------------

/** A Prototype line written another way: a colon after the word, a comma
 *  or no dash before the P/T, the reminder missing or paraphrased —
 *  "Prototype: {1}{W}, 2/2", "prototype {1}{w} 2/2 (…)". The cost must be
 *  braces and the P/T a P/T's characters: nothing else is read as one. */
const NEAR_PROTOTYPE_LINE =
  /^\s*prototype\s*:?\s*((?:\{[^{}]+\})+)\s*(?:[-–—,:]\s*)?([0-9X*+\-−]{1,4})\s*\/\s*([0-9X*+\-−]{1,4})\s*(\(.*\))?\s*$/i;

/** A line read as a Prototype line, strictly (the grammar) or near it. */
function nearPrototypeLine(text: string): Pick<PrototypeLine, "cost" | "power" | "toughness"> | null {
  const strict = prototypeLineOf(text);
  if (strict) return strict;
  const near = NEAR_PROTOTYPE_LINE.exec(text);
  return near ? { cost: near[1]!, power: near[2]!.toUpperCase(), toughness: near[3]!.toUpperCase() } : null;
}

/** A cost's mana letters in capitals ({1}{w} → {1}{W}); an owner's symbol
 *  ({*CODE}) is left as written. */
function upperCost(cost: string): string {
  return cost.replace(/\{([^{}]+)\}/g, (group, inner: string) => (inner.startsWith("*") ? group : `{${inner.toUpperCase()}}`));
}

/**
 * A prototype's text put into the printed shape by machine: its FIRST line
 * that reads as a Prototype line — strictly or near it ("Prototype:
 * {1}{w}, 2/2") — written as print sets it (Scryfall's shape, the cost's
 * letters in capitals, print's reminder word for word) and moved to the top,
 * every other line and line end as it was. Never a Prototype line invented,
 * a cost or a number made up, or a line dropped: a text with none stays as
 * it is, and then never lands on the frame. Idempotent.
 */
export function repairPrototypeText(rulesText: string): string {
  const lines = prototypeLinesOf(rulesText);
  const at = lines.findIndex((line) => nearPrototypeLine(line.text) !== null);
  if (at < 0) return rulesText;
  const near = nearPrototypeLine(lines[at]!.text)!;
  const canonical = serializePrototypeLine({
    cost: upperCost(near.cost.trim()),
    power: near.power,
    toughness: near.toughness,
    reminder: PROTOTYPE_REMINDER,
  });
  // On the first line already: its own line end kept.
  if (at === 0) {
    return [{ ...lines[0]!, text: canonical }, ...lines.slice(1)].map((line) => line.text + line.end).join("");
  }
  // Moved to the top: the rest as it was, without the blank lines that only
  // stood before it.
  const rest = prototypeRestOf({ lines, at, line: null }).replace(/^(?:[ \t]*(?:\r\n|\r|\n))+/, "");
  return rest === "" ? canonical : `${canonical}\n${rest}`;
}

// ---------------------------------------------------------------------------
// The per-field fill of the rules text on a card on the Prototype frame
// ---------------------------------------------------------------------------

/** The fill's prompt note for a card on the Prototype frame: write the text
 *  in the prototype's shape — keeping the card's own Prototype line where
 *  it has one. */
export function prototypeFillNote(current: string | null | undefined): string {
  const { line, at } = prototypeSpansOf(current);
  const shape = `${PROTOTYPE_SHAPE_RULES} `;
  if (!line || at === null) {
    return `${shape}This card is on the Prototype frame: write the WHOLE rules_text in that shape, the Prototype line first.`;
  }
  const kept = prototypeLinesOf(current ?? "")[at]!.text.trim();
  return `${shape}This card is on the Prototype frame and already has its prototype: "${kept}". Keep that line exactly as it is, first; write the card's abilities under it.`;
}

/**
 * The rules text a fill SAVES into the form for a card on the Prototype
 * frame (the designed text repaired by machine first, repairPrototypeText):
 *   • the card's text holds a Prototype line → that line is KEPT byte for
 *     byte (its characters, its line end and its place), and the designed
 *     text's abilities — every line but its own Prototype line — are written
 *     as the box (applyPrototypeEdit: that part alone);
 *   • it holds none (a new card on the frame, a text with no prototype yet)
 *     → the designed text whole, which must be in the shape
 *     (prototypeTextProblems).
 * Null when the designed text can't be put on the frame (no Prototype line
 * where the card has none, or one out of shape): the fill is then refused,
 * before anything is charged (PrototypeTextUnfitError) — never a plain text
 * poured onto the band, never the card's own Prototype line rewritten.
 */
export function prototypeFillText(current: string | null | undefined, designed: string): string | null {
  const repaired = repairPrototypeText(designed);
  if (prototypeSpansOf(current).line) {
    const text = applyPrototypeEdit(current ?? "", { part: "rest", text: prototypeRowsOfText(repaired).rest });
    // (A second Prototype line the AI wrote into the box would print there.)
    return prototypeLineIndexes(text).length > prototypeLineIndexes(current ?? "").length ? null : text;
  }
  return prototypeTextProblems(repaired).length === 0 ? repaired : null;
}

/** The card's colour as a fill leaves it on the Prototype frame (owner
 *  decision 3): the band's colour where the final text's prototype names
 *  one, else `colours` as they are. */
export function prototypeFillColors(rulesText: string | null | undefined, colours: ColorIdentity[]): ColorIdentity[] {
  const line = prototypeSpansOf(rulesText).line;
  const band = line ? prototypeBandColors(line.cost) : [];
  return band.length > 0 ? band : colours;
}

/** What the fill dialog says when a fill of a prototype's rules text came
 *  back out of the prototype's shape — nothing was charged, nothing in the
 *  form moved. */
export function prototypeTextUnfitMessage(others = false): string {
  return others
    ? "The AI couldn't write this prototype's Prototype line, so nothing was applied and nothing was charged. Try again or fill in the Prototype row yourself."
    : "The AI couldn't write this prototype's Prototype line — nothing was charged. Try again or fill in the Prototype row yourself.";
}

/** Thrown by designCardFill (lib/ai/card-fill.ts) when a prototype's rules
 *  text came back out of shape. createCardFillJob turns it into a refused
 *  plan: no job row, no step, no spend. */
export class PrototypeTextUnfitError extends Error {
  readonly code = "PROTOTYPE_TEXT_UNFIT" as const;
  constructor(others = false) {
    super(prototypeTextUnfitMessage(others));
    this.name = "PrototypeTextUnfitError";
  }
}

// ---------------------------------------------------------------------------
// The remix's renamed text
// ---------------------------------------------------------------------------

/** A line of a prototype's text that holds no name: a Prototype line (lib/
 *  cards/prototype.ts' grammar). A remix's renaming leaves it as it is
 *  (applyRemixNames' `keepLine`): a card titled "2" never turns "2/2" or
 *  "{2}" into its new name. */
export function isPrototypeStructureLine(line: string): boolean {
  return prototypeLineOf(line) !== null;
}

/** True when a remix's renamed text still has the source's Prototype lines,
 *  character for character, in the same order — the guard that a new name
 *  never made, unmade or rewrote one (the remix copies the rules and only
 *  swaps the card's names in them, never on that line). A source with NO
 *  Prototype line has no shape to keep on the frame: false (the band would
 *  print empty — a remix only lands there with one, keptOwnFrame). */
export function samePrototypeShape(before: string | null | undefined, after: string | null | undefined): boolean {
  const structure = (text: string | null | undefined) =>
    prototypeLinesOf(text ?? "")
      .map((line) => line.text)
      .filter(isPrototypeStructureLine);
  const a = structure(before);
  const b = structure(after);
  return a.length > 0 && a.length === b.length && a.every((line, i) => line === b[i]);
}
