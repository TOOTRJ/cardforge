// ---------------------------------------------------------------------------
// Fuse split cards in the AI engine (TODO 4.7's fuse, its AI PR — the
// owner's answers Q10–Q16 "as recommended", 2026-12-09; the design:
// design-backup/layout-ai/fuse-mutate-class-case.md §2) — the pure half: what
// the designer is told when the maker picks the Split kind's FUSE frame, what
// the lint holds a design there to, what the machine fix repairs, how a
// per-field fill of the rules text keeps a half's Fuse line, and the guard a
// remix's renamed text passes. No model call, no React, no Supabase
// (tests/unit/ai/fuse-design.test.ts).
//
// THE PRINTED SHAPE (22 cards, 46 printings — design-backup/mutate/research/
// data/fuse-prints.json):
//   • both halves the SAME card type (22 / 22: 12 instant pairs, 10 sorcery
//     pairs) — a pair of two types is legal, never printed: a WARNING (Q13
//     (b)), nothing repaired;
//   • Oracle ends EACH half with the Fuse line word for word (22 / 22) —
//     what the AI saves (Q11 (a): the import's text); the dress prints it
//     ONCE, in its bar (lib/cards/fuse.ts), plain split in both boxes, as an
//     import there does;
//   • each half one short effect — the dress's boxes are 96 px shorter than
//     split's (780 × 404 px);
//   • the colour is M2's, the whole card's (Q16 (a)); each half its own on
//     the dress (4.26's part colour), judged part by part where it lands
//     (lib/ai/layout-design.ts layoutFitOf).
//
// The DATA is each half's one `rules_text` (the front's and `back_face`'s):
// nothing new is stored. The model answers the split design (a first part
// and its `second_part`), linted and repaired here.
// ---------------------------------------------------------------------------

import { FUSE_LINE_TEXT, fuseBarText, isFuseLine } from "@/lib/cards/fuse";
import type { LintIssue } from "@/lib/ai/mtg-rules";

/** About how much effect a half of the dress holds above its Fuse line (the
 *  box: 780 × 404 px, the line printed in the bar). */
export const FUSE_HALF_BUDGET = 110;

/** What the designer is told when the maker picks the Fuse frame (the Split
 *  kind's frame row — owner Q10 (a)): print's shape, in place of split's
 *  (layoutFrameBrief). */
export const FUSE_SHAPE_RULES = [
  'It is a FUSE split card (as Dragon\'s Maze prints them): two spells side by side, read together ("Turn // Burn"), castable one at a time or BOTH together from the hand.',
  'The first part is the card\'s own fields: card_type "instant" or "sorcery".',
  "Write `second_part` with: title (its OWN original name, never the first part's), cost, card_type, supertype, subtypes, rules_text, power and toughness.",
  'The second part has the SAME card_type as the first (both instants or both sorceries), its own mana cost and no power / toughness (null).',
  `Each half's rules_text — the first part's and second_part's — is ONE short effect under about ${FUSE_HALF_BUDGET} characters, then, as its LAST line, word for word: "${FUSE_LINE_TEXT}" (the frame prints that line once, in the bar under the halves).`,
  "The two halves are a matched pair: one idea told two ways, each worth casting alone and better together.",
].join(" ");

/** What the judge is told on the Fuse frame: the Fuse lines are not its to
 *  restyle. */
export const FUSE_JUDGE_RULE = `A fuse split card keeps "${FUSE_LINE_TEXT}" word for word as the LAST line of each half's rules_text — the first part's and second_part's. Fix what the findings name and leave those lines exactly as they are.`;

// ---------------------------------------------------------------------------
// A half's text: its effect and its Fuse line
// ---------------------------------------------------------------------------

/** A Fuse line written at the END of a paragraph, after a sentence: "Draw a
 *  card. Fuse (…)" — group 1 the effect, group 2 the Fuse line. The keyword
 *  capitalised (a sentence's end before it): "…, then fuse." is no line. */
const TRAILING_FUSE = /^(.*[.!?)"”’])[ \t]+(Fuse(?:[ \t]*\([^()\n]*\))?\.?)[ \t]*$/;
/** …or at its START, with its reminder, before a sentence: "Fuse (…) Draw a
 *  card." — group 1 the Fuse line, group 2 the effect. */
const LEADING_FUSE = /^[ \t]*(Fuse[ \t]*\([^()\n]*\)\.?)[ \t]+(\S.*)$/;

/** A half's text taken apart: its effect (every Fuse line out — a paragraph
 *  that IS one, or one written inside a paragraph; blank runs closed up, the
 *  ends trimmed) and the Fuse lines found, as written. */
export function splitFuseHalf(text: string | null | undefined): { effect: string; fuseLines: string[] } {
  const fuseLines: string[] = [];
  const kept: string[] = [];
  for (const line of (text ?? "").split(/\r\n|\r|\n/)) {
    if (isFuseLine(line)) {
      fuseLines.push(line.trim());
      continue;
    }
    const trailing = TRAILING_FUSE.exec(line);
    if (trailing) {
      kept.push(trailing[1]!);
      fuseLines.push(trailing[2]!.trim());
      continue;
    }
    const leading = LEADING_FUSE.exec(line);
    if (leading) {
      fuseLines.push(leading[1]!.trim());
      kept.push(leading[2]!);
      continue;
    }
    kept.push(line);
  }
  const effect = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { effect, fuseLines };
}

/**
 * A half's text in print's shape: its effect, then ONE Fuse line in print's
 * words (FUSE_LINE_TEXT) as its own last line — a Fuse line written another
 * way ("Fuse.", "Fuse (Cast both.)"), inside a paragraph, before the effect
 * or twice is respelt and moved there. With none: as it is — or, with `add`
 * (the autofix: the kind's own keyword, its one right value), print's line
 * appended. Never an effect's word changed. A text already in shape comes
 * back as it is (the very same string).
 */
export function repairFuseHalf(text: string, options: { add?: boolean } = {}): string {
  const { effect, fuseLines } = splitFuseHalf(text);
  if (fuseLines.length === 0 && !options.add) return text;
  const repaired = effect ? `${effect}\n${FUSE_LINE_TEXT}` : FUSE_LINE_TEXT;
  return repaired === text ? text : repaired;
}

/** The non-empty lines of a text, as stored. */
const linesOf = (text: string | null | undefined) => (text ?? "").split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");

/** Why a half's text is not in print's shape, or null: it ends with ONE Fuse
 *  line (a paragraph that IS one — print's words or not, as the bar draws
 *  it) and has an effect above it. */
export function fuseHalfProblem(text: string | null | undefined): "none" | "not-last" | "no-effect" | null {
  const lines = linesOf(text);
  const fuse = lines.filter(isFuseLine);
  if (fuse.length === 0) return "none";
  if (fuse.length > 1 || !isFuseLine(lines[lines.length - 1]!)) return "not-last";
  if (lines.length === 1) return "no-effect";
  return null;
}

// ---------------------------------------------------------------------------
// Lint — a design on the Fuse frame (the slot's `fuse`)
// ---------------------------------------------------------------------------

export type FuseLintInput = {
  card_type: string;
  rules_text: string;
  second_part?: { card_type: string; rules_text: string } | null;
};

const issue = (field: LintIssue["field"], message: string): LintIssue => ({ field, message });

/** The fuse frame's errors and warnings for a design (on top of split's —
 *  lintLayoutDesign — which already holds the second part's presence, types,
 *  cost and M2's colour). */
export function lintFuseDesign(card: FuseLintInput): { errors: LintIssue[]; warnings: LintIssue[] } {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];
  const halves: [string, string | null | undefined][] = [
    ["The first part's", card.rules_text],
    ...(card.second_part ? ([["second_part's", card.second_part.rules_text]] as [string, string][]) : []),
  ];
  for (const [who, text] of halves) {
    const problem = fuseHalfProblem(text);
    if (problem === "none" || problem === "not-last") {
      errors.push(issue("rules_text", `${who} rules_text must end with ONE line, word for word: "${FUSE_LINE_TEXT}" — a fuse card's Oracle text ends each half with it.`));
    } else if (problem === "no-effect") {
      errors.push(issue("rules_text", `${who} rules_text needs its own effect above its Fuse line.`));
    } else {
      const { effect, fuseLines } = splitFuseHalf(text);
      if (fuseLines.some((line) => line !== FUSE_LINE_TEXT)) {
        warnings.push(issue("rules_text", `${who} Fuse line is print's, word for word: "${FUSE_LINE_TEXT}".`));
      }
      if (effect.length > FUSE_HALF_BUDGET) {
        warnings.push(issue("balance", `${who} effect is long for the fuse frame's shorter box: keep it under about ${FUSE_HALF_BUDGET} characters.`));
      }
    }
  }
  // Two card types: legal, never printed (22 / 22 match) — a nudge, nothing
  // repaired (owner Q13 (b)).
  if (card.second_part && card.second_part.card_type !== card.card_type) {
    warnings.push(issue("rules_text", "Both halves of a fuse card are the same card type — print's are both instants or both sorceries."));
  }
  return { errors, warnings };
}

/** The autofix's repair (the last resort, after the judge): each half's Fuse
 *  line in print's words as its last line, appended where it has none
 *  (repairFuseHalf with `add`). Never an effect's word changed, never a type
 *  changed (owner Q13 (b): two types are no error). */
export function autofixFuseHalves<T extends { rules_text: string; second_part?: { rules_text: string } | null }>(card: T): T {
  const rules_text = repairFuseHalf(card.rules_text, { add: true });
  const second = card.second_part;
  const secondRules = second ? repairFuseHalf(second.rules_text, { add: true }) : undefined;
  if (rules_text === card.rules_text && (!second || secondRules === second.rules_text)) return card;
  return { ...card, rules_text, ...(second ? { second_part: { ...second, rules_text: secondRules! } } : {}) };
}

/** Always, before the lint: each half's Fuse line respelt and moved to its
 *  end — none added (the lint names a missing one; the judge, then the
 *  autofix, mends it). */
export function normalizeFuseHalves<T extends { rules_text: string; second_part?: { rules_text: string } | null }>(card: T): T {
  const rules_text = repairFuseHalf(card.rules_text);
  const second = card.second_part;
  const secondRules = second ? repairFuseHalf(second.rules_text) : undefined;
  if (rules_text === card.rules_text && (!second || secondRules === second.rules_text)) return card;
  return { ...card, rules_text, ...(second ? { second_part: { ...second, rules_text: secondRules! } } : {}) };
}

// ---------------------------------------------------------------------------
// The fit — a card the AI lands on the dress (lib/ai/layout-design.ts)
// ---------------------------------------------------------------------------

/**
 * Why a filled card can't land on the fuse dress for its TEXT, or null. A
 * half the AI wrote must be in print's shape (fuseHalfProblem: its effect,
 * then one Fuse line — owner Q11 (a)); a half the MAKER kept is theirs, as the
 * creator takes it; and the bar must have words (a Fuse line in either half,
 * fuseBarText): no AI path lands a card on the dress with an empty bar.
 * Every such miss is the plan's to redesign, then refuse — never the split
 * fallback, which is a colour miss's alone (the #899 check, F4).
 */
export function fuseTextMiss(input: {
  front: string | null | undefined;
  back: string | null | undefined;
  frontKept: boolean;
  backKept: boolean;
}): { reason: string } | null {
  const halves: [string, string | null | undefined, boolean][] = [
    ["left half", input.front, input.frontKept],
    ["right half", input.back, input.backKept],
  ];
  for (const [which, text, kept] of halves) {
    if (kept) continue;
    const problem = fuseHalfProblem(text);
    if (problem === "no-effect") return { reason: `Its ${which} has no effect above its Fuse line` };
    if (problem) return { reason: `Its ${which}'s rules text doesn't end with the Fuse line` };
  }
  if (fuseBarText(input.front, input.back) === null) return { reason: "Its rules text has no Fuse line for the bar" };
  return null;
}

// ---------------------------------------------------------------------------
// The per-field fill of the rules text on the dress (`locked.fuse_text`)
// ---------------------------------------------------------------------------

/** The designer's note for a fill of the rules text of a card on the dress
 *  (fillPromptNote): the half's shape — the line is the card's, kept by the
 *  server (mergeFuseFill). */
export function fuseFillNote(current: string | null | undefined): string {
  const own = splitFuseHalf(current).fuseLines[0];
  return [
    "This card is the LEFT HALF of a FUSE split card (both halves castable together):",
    `its rules_text is ONE short effect under about ${FUSE_HALF_BUDGET} characters, then the line "${FUSE_LINE_TEXT}" as its last line — the frame prints that line once, in the bar under the halves.`,
    own ? `The card keeps its own Fuse line ("${own}"): write the effect above it.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * A fill's rules text on the dress (`locked.fuse_text` — the creator sends
 * the card's own text when it fills the rules text of a card on the fuse
 * dress, its kind kept): the card's own Fuse line(s) stay as typed, byte for
 * byte, as the last line(s), and the fill's EFFECT is written above them —
 * any Fuse line of the fill's own dropped. A half with none yet ends with
 * print's (FUSE_LINE_TEXT: Oracle's text, owner Q11 (a)), so a fill never
 * empties the bar. Run by the SERVER (lib/ai/card-fill.ts), so the fill's
 * receipt is the text the creator receives (AI provenance).
 */
export function mergeFuseFill(current: string | null | undefined, filled: string): string {
  const own = (current ?? "").split(/\r\n|\r|\n/).filter(isFuseLine);
  const end = /\r\n/.test(current ?? "") ? "\r\n" : "\n";
  const { effect } = splitFuseHalf(filled);
  return [effect, ...(own.length > 0 ? own : [FUSE_LINE_TEXT])].filter((part) => part !== "").join(end);
}

// ---------------------------------------------------------------------------
// The remix's renamed text (owner Q14 (a))
// ---------------------------------------------------------------------------

/** A line of a half's text that holds no name: its Fuse line. A remix's
 *  renaming leaves it as it is (applyRemixNames' `keepLine` / `keepBackLine`):
 *  a card titled "Fuse" never renames its reminder. */
export function isFuseStructureLine(line: string): boolean {
  return isFuseLine(line);
}

/** The Fuse lines of a text, as stored and in order. */
const fuseLinesOf = (text: string | null | undefined) => linesOf(text).filter(isFuseLine);

/** True when a remix's renamed halves still hold their source's Fuse lines,
 *  character for character and in the same order — the guard that a new
 *  name never made, unmade or rewrote one. A source whose bar has no words
 *  has nothing to keep on the dress: false (a remix lands there only with
 *  one). */
export function sameFuseShape(
  before: { front: string | null | undefined; back: string | null | undefined },
  after: { front: string | null | undefined; back: string | null | undefined },
): boolean {
  if (fuseBarText(before.front, before.back) === null) return false;
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);
  return same(fuseLinesOf(before.front), fuseLinesOf(after.front)) && same(fuseLinesOf(before.back), fuseLinesOf(after.back));
}
