// ---------------------------------------------------------------------------
// Classes and Cases in the AI engine (TODO 4.5e, PR 4) — the pure half: what
// the designer is told on a Class / Case frame, what the lint holds a design
// there to, what the machine fix repairs, how a per-field fill of the rules
// text keeps the card's structure, and the guard a remix's renamed text
// passes. No model call, no React, no Supabase
// (tests/unit/ai/class-case-design.test.ts).
//
// The DATA is the card's one `rules_text` in Scryfall's own shape (owner
// decision 1, 2026-12-04; lib/cards/class-case.ts is the grammar — there is
// no `face_content.class` / `.case`). The model answers that text (owner Q7
// (a), 2026-12-09), linted and repaired here.
//
// THE PRINTED SHAPE (Scryfall `layout:class` / `layout:case`, 2026-12-04;
// tests/unit/scryfall/fixtures/class-case-printings.json):
//
//   A CLASS (35 cards, 73 printings):
//     (Gain the next level as a sorcery to add its ability.)   ← 35 / 35
//     <level 1's ability>
//     {1}{W}: Level 2                                          ← a level line
//     <level 2's ability>
//     {3}{W}: Level 3
//     <level 3's ability>
//   • "Enchantment — Class" (35 / 35), never a creature, never legendary.
//   • EXACTLY three levels (35 / 35; owner Q4 (a)): two level lines,
//     numbered 2 then 3; every level cost in the card's colours (35 / 35),
//     level 3's dearer than level 2's (30 / 35); 11 / 35 say "When this
//     Class becomes level N, …".
//   • 28 one colour, 7 two-colour (the gold-split pair: owner Q16 (a)).
//
//   A CASE (15 cards, 27 printings):
//     <its own ability>                                        ← 15 / 15
//     To solve — <condition> (If unsolved, solve at the beginning of your end step.)
//     Solved — <what it does once solved>
//   • "Enchantment — Case" (15 / 15), never a creature, never legendary.
//   • ONE colour or colourless (MKM #1): no two-colour Case is printed, so
//     none is designed (owner Q16 (a); `case/m` is a documented null).
//
// The DESIGNER is told this shape only on those frames (the AI dialog's
// Enchantment frames Class / Case and their textured looks — owner Q2 (a),
// the station's pattern: lib/ai/frame-brief.ts) or in a fill of the rules
// text of a card on one: every other prompt is what it always was. The
// lint's errors are those frames' alone (a slot's `classFrame`,
// lib/ai/card-design.ts); a generated card lands on a frame only with a
// text in print's grammar (resolveGeneratedFrame's generatedClassFrameFits,
// stricter than the creator's classFrameFits — the #893 check).
// ---------------------------------------------------------------------------

import {
  CASE_SECTION_HEADS,
  CASE_SOLVE_REMINDER,
  CLASS_REMINDER,
  caseDocOf,
  caseSectionLines,
  caseSectionsMissing,
  caseTextFits,
  classDocOf,
  classDocText,
  classLevelLine,
  classLevelLineOf,
  caseDocText,
  classTextFits,
  docPartText,
  hasSolveReminder,
  isClassReminderLine,
  parseCaseText,
  parseClassText,
  withDocPartText,
  withLevelCost,
  withSolveReminder,
  type CaseDocSection,
} from "@/lib/cards/class-case";
import { colorLettersFromWords, deriveColorLetters, parseManaCost, type LintIssue, type ParsedManaCost } from "@/lib/ai/mtg-rules";
import { customSymbolCodeOfInner, type SymbolMeanings } from "@/lib/symbols/symbol-token";
import { classFrameSections } from "@/lib/cards/class-frame";
import type { CardType, ColorIdentity } from "@/types/card";

/** Which of the two grammars a frame draws (classFrameSections). */
export type ClassCaseSections = "levels" | "solve";

/** The subtype each grammar's frames dress. */
const WORD_OF: Record<ClassCaseSections, "Class" | "Case"> = { levels: "Class", solve: "Case" };

// ---------------------------------------------------------------------------
// What the designer is told
// ---------------------------------------------------------------------------

/** A Class's shape, for the Class frames' brief (frameBrief) and the fill's
 *  note on one (classCaseFillNote). */
export const CLASS_SHAPE_RULES = [
  'It is a CLASS (as Adventures in the Forgotten Realms prints them): card_type "enchantment", subtypes ["Class"], no "Creature" in its supertype and no power or toughness (null); never legendary.',
  `rules_text, one item per line: 1. print's reminder, word for word: "${CLASS_REMINDER}"; 2. level 1's ability; 3. the level line "{1}{W}: Level 2" — the cost to gain level 2 in place of {1}{W} — then level 2's ability on the next line; 4. the level line "{3}{W}: Level 3", then level 3's ability. EXACTLY three levels, so exactly two level lines.`,
  'The level costs are mana in the card\'s own color(s) (print: {1}{W}, {2}{U}, {3}{G}{G}), and level 3\'s costs more than level 2\'s. Each level is one short ability, under about 90 characters — a level may be "When this Class becomes level 2, …". The card calls itself "this Class".',
].join(" ");

/** A Case's shape, for the Case frames' brief and the fill's note on one. */
export const CASE_SHAPE_RULES = [
  'It is a CASE (as Murders at Karlov Manor prints them): card_type "enchantment", subtypes ["Case"], no "Creature" in its supertype and no power or toughness (null); never legendary. Its color is ONE color, or colorless — no two-color Case is printed.',
  `rules_text, one item per line: 1. the Case's own ability (print: "When this Case enters, …"); 2. "To solve — " then the condition its controller must meet, then print's reminder word for word: "${CASE_SOLVE_REMINDER}"; 3. "Solved — " then what the Case does once it is solved.`,
  'Each part is short, under about 100 characters. The card calls itself "this Case".',
].join(" ");

/** The shape rules of `sections`' frames. */
export function classCaseShapeRules(sections: ClassCaseSections): string {
  return sections === "levels" ? CLASS_SHAPE_RULES : CASE_SHAPE_RULES;
}

/** What the judge is told on a Class / Case frame: the shape is not its to
 *  restyle. */
export const CLASS_CASE_JUDGE_RULE =
  'A Class keeps its level shape in rules_text — print\'s reminder first, level 1\'s ability, then "{cost}: Level 2" and its ability, then "{cost}: Level 3" and its ability; a Case keeps its own ability, then "To solve — …" with its reminder, then "Solved — …". Fix what the findings name and leave the rest of that shape exactly as it is.';

// ---------------------------------------------------------------------------
// Lint
// ---------------------------------------------------------------------------

export type ClassCaseLintInput = {
  title?: string;
  cost?: string | null;
  card_type: CardType | string;
  supertype?: string | null;
  subtypes?: readonly string[] | null;
  color_identity?: readonly ColorIdentity[] | null;
  rules_text: string | null | undefined;
  power?: string | null;
  toughness?: string | null;
};

const issue = (field: LintIssue["field"], message: string): LintIssue => ({ field, message });

const lines = (text: string | null | undefined) => (text ?? "").split(/\r\n|\r|\n/);

const saysWord = (subtypes: readonly string[] | null | undefined, word: string) =>
  (subtypes ?? []).some((subtype) => subtype.trim().toLowerCase() === word.toLowerCase());

/** The type-line errors both grammars share: the Enchantment card type,
 *  never a creature (the frames print no power / toughness), the subtype. */
function typeProblems(card: ClassCaseLintInput, sections: ClassCaseSections): LintIssue[] {
  const word = WORD_OF[sections];
  const out: LintIssue[] = [];
  if (card.card_type !== "enchantment") {
    out.push(issue("supertype", `A ${word} is card_type "enchantment" — never ${card.card_type}.`));
  }
  if (/(^|\s)creature(\s|$)/i.test(card.supertype ?? "")) {
    out.push(issue("supertype", `A ${word} is never a creature: no "Creature" in its supertype (the frame prints no power or toughness).`));
  }
  if (!saysWord(card.subtypes, word)) out.push(issue("supertype", `Its subtypes must include "${word}".`));
  return out;
}

/** The level lines of a text, in order — every one, past the levels the
 *  frame draws too. */
function levelLinesOf(text: string | null | undefined) {
  return lines(text).flatMap((line) => {
    const level = classLevelLineOf(line);
    return level ? [{ line: line.trim(), ...level }] : [];
  });
}

/**
 * A level cost read as mana (the #893 re-check): with the OWNER's symbol
 * meanings where the caller holds them (the design lint, the fill's check,
 * the frame-first fit — lib/ai/own-symbols.ts designSymbolMeanings), so
 * `{1}{*EMBER}` counts as the maker's symbol; without them (the landing
 * gate, the notice) the owner's `{*CODE}` tokens are read as valid and the
 * rest as plain mana — whether a code is the owner's is the general lint's
 * and the save's question (unknownSymbolCodesIn, lib/symbols/card-check.ts),
 * never this grammar's.
 */
function levelCostOf(cost: string, meanings: SymbolMeanings | null | undefined): ParsedManaCost | null {
  if (meanings) return parseManaCost(cost, meanings);
  return parseManaCost(cost.replace(/\{([^{}]*)\}/g, (group, inner: string) => (customSymbolCodeOfInner(inner) ? "" : group)));
}

/** What is wrong with a Class's RULES TEXT against print's shape — the
 *  errors a fill's designed text is held to (classCaseFillText) as well as
 *  the design lint's. [] when the frame draws it as print does. `meanings`:
 *  the owner's symbols (levelCostOf). */
export function classTextProblems(rulesText: string | null | undefined, meanings?: SymbolMeanings | null): string[] {
  const levels = levelLinesOf(rulesText);
  if (levels.length === 0) {
    return [
      'A Class prints three levels: level 1\'s ability, then the level line "{1}{W}: Level 2" with level 2\'s ability under it, then "{3}{W}: Level 3" with level 3\'s ability.',
    ];
  }
  const problems: string[] = [];
  if (levels.length !== 2) {
    problems.push(`A Class has exactly three levels — two level lines, "{cost}: Level 2" and then "{cost}: Level 3" — and this text has ${levels.length} level line${levels.length === 1 ? "" : "s"}.`);
  }
  levels.forEach((level, i) => {
    if (level.cost.trim() === "") problems.push(`"${level.line}" needs its cost before it: "{2}{W}: Level ${i + 2}".`);
    else if (levelCostOf(level.cost, meanings) === null) problems.push(`The cost of "${level.line}" isn't valid mana — use curly-brace symbols such as {2}{W}.`);
    if (level.level !== i + 2) problems.push(`The level lines are numbered by their place: "Level ${i + 2}", not "Level ${level.level}".`);
  });
  for (const level of parseClassText(rulesText).levels) {
    if (level.text.trim() === "") {
      problems.push(level.level === 1 ? "Level 1 has no ability: write it before the first level line." : `Level ${level.level} has no ability: write it under its level line.`);
    }
  }
  return problems;
}

/** The Class's design ERRORS (the slot on a Class frame): its text, its
 *  type line. */
export function classDesignProblems(card: ClassCaseLintInput, meanings?: SymbolMeanings | null): LintIssue[] {
  return [...classTextProblems(card.rules_text, meanings).map((message) => issue("rules_text", message)), ...typeProblems(card, "levels")];
}

/** The Class's print-shape WARNINGS (the judge reads them; nothing is
 *  refused): the reminder (which the machine fix puts first anyway), a
 *  level cost in a colour the card's own cost doesn't name, a level 3 no
 *  dearer than level 2. */
export function classDesignWarnings(card: ClassCaseLintInput, meanings?: SymbolMeanings | null): LintIssue[] {
  const warnings: LintIssue[] = [];
  const text = lines(card.rules_text);
  if (!isClassReminderLine(text[0] ?? "")) {
    warnings.push(issue("rules_text", `A Class's text opens with print's reminder, word for word: "${CLASS_REMINDER}"`));
  }
  const levels = levelLinesOf(card.rules_text);
  const own = new Set(deriveColorLetters(card.cost ?? "", null, meanings));
  if (own.size > 0) {
    for (const [i, level] of levels.entries()) {
      const outside = (levelCostOf(level.cost, meanings)?.colorLetters ?? []).filter((letter) => !own.has(letter));
      if (outside.length > 0) {
        warnings.push(issue("rules_text", `Level ${i + 2}'s cost ${level.cost} names ${outside.join(", ")} — print's level costs are in the card's own colors.`));
      }
    }
  }
  if (levels.length === 2) {
    const [two, three] = levels.map((level) => levelCostOf(level.cost, meanings)?.manaValue ?? null);
    if (two != null && three != null && three <= two) {
      warnings.push(issue("balance", `Level 3 (mana value ${three}) costs no more than level 2 (${two}): print's level 3 is the dearer one.`));
    }
  }
  return warnings;
}

/** What is wrong with a Case's RULES TEXT against print's shape — the errors
 *  a fill's designed text is held to as well as the design lint's. */
export function caseTextProblems(rulesText: string | null | undefined): string[] {
  const sections = caseSectionLines(rulesText);
  if (sections.toSolve === null || sections.solved === null) {
    return [
      `A Case prints three parts, one per line: its own ability, then "To solve — <condition> ${CASE_SOLVE_REMINDER}", then "Solved — <what it does once solved>".`,
    ];
  }
  const problems: string[] = [];
  const missing = caseSectionsMissing(rulesText);
  if (missing.includes("toSolve")) problems.push('"To solve —" has no condition: write what its controller must do.');
  if (missing.includes("solved")) problems.push('"Solved —" has no ability: write what the Case does once solved.');
  const heads = { toSolve: 0, solved: 0 };
  for (const line of lines(rulesText)) {
    if (/^\s*To solve\s*(?:—|–|-{1,2})/i.test(line)) heads.toSolve += 1;
    else if (/^\s*Solved\s*(?:—|–|-{1,2})/i.test(line)) heads.solved += 1;
  }
  if (heads.toSolve > 1 || heads.solved > 1) problems.push('A Case has ONE "To solve —" line and ONE "Solved —" line.');
  return problems;
}

/** The colour letters a card's colours name (WUBRG; colorless and the gold
 *  marker aside). */
const colourLetters = (colours: readonly ColorIdentity[] | null | undefined) => colorLettersFromWords([...(colours ?? [])]);

/** The Case's design ERRORS: its text, its type line, and its colour — one
 *  or none (owner Q16 (a): no two-colour Case is printed). */
export function caseDesignProblems(card: ClassCaseLintInput): LintIssue[] {
  const out = [...caseTextProblems(card.rules_text).map((message) => issue("rules_text", message)), ...typeProblems(card, "solve")];
  if (colourLetters(card.color_identity).length > 1) {
    out.push(issue("color_identity", "A Case is ONE color or colorless — no two-color Case is printed: keep its cost and text to one color's mana symbols."));
  }
  return out;
}

/** The Case's print-shape WARNINGS: its own ability before To solve, the
 *  solve reminder, print's order (the machine fix puts the last two right
 *  anyway). */
export function caseDesignWarnings(card: ClassCaseLintInput): LintIssue[] {
  const warnings: LintIssue[] = [];
  const sections = caseSectionLines(card.rules_text);
  const parsed = parseCaseText(card.rules_text);
  if (parsed.toSolve !== null && parsed.text.trim() === "") {
    warnings.push(issue("rules_text", 'A Case opens with its own ability (print: "When this Case enters, …"), before "To solve —".'));
  }
  if (parsed.toSolve !== null && !hasSolveReminder(parsed.toSolve)) {
    warnings.push(issue("rules_text", `"To solve —" ends with print's reminder, word for word: "${CASE_SOLVE_REMINDER}"`));
  }
  if (sections.order[0] === "solved" && sections.order.length === 2) {
    warnings.push(issue("rules_text", '"To solve —" comes before "Solved —".'));
  }
  return warnings;
}

/** The lint of a design on a Class / Case frame (lib/ai/card-design.ts,
 *  beside the one-faced lint). */
export function lintClassCaseDesign(
  card: ClassCaseLintInput,
  sections: ClassCaseSections,
  meanings?: SymbolMeanings | null,
): { errors: LintIssue[]; warnings: LintIssue[] } {
  return sections === "levels"
    ? { errors: classDesignProblems(card, meanings), warnings: classDesignWarnings(card, meanings) }
    : { errors: caseDesignProblems(card), warnings: caseDesignWarnings(card) };
}

// ---------------------------------------------------------------------------
// The machine fix — spelling and order, never a level, a cost, a section or
// an ability made up
// ---------------------------------------------------------------------------

/** A cost as written: brace symbols, or a bare run like "2W" / "1UU" / "3". */
const COST = String.raw`((?:\{[^{}\r\n]+\})+|\d{1,2}[WUBRGC]*|[WUBRGC]+)`;
/** A level line written another way: "Level 2 — {2}{W}", "Level 2: {2}{W}",
 *  "{2}{W} Level 2", "{2}{W} — level 2", "2W: Level 2". A cost is what
 *  makes it one: a bare "Level 2" is not. */
const NEAR_LEVEL_AFTER = new RegExp(String.raw`^\s*level\s+(\d{1,2})\s*(?:[—–:-]\s*)?${COST}\s*\.?\s*$`, "i");
const NEAR_LEVEL_BEFORE = new RegExp(String.raw`^\s*${COST}\s*(?:[—–:-]\s*)?level\s+(\d{1,2})\s*[.:]?\s*$`, "i");

/** A cost in braces and capitals ("2W" → "{2}{W}", "{1}{w}" → "{1}{W}"). */
function bracedCost(cost: string): string {
  if (cost.includes("{")) return cost.replace(/\{([^{}]+)\}/g, (group, inner: string) => (inner.startsWith("*") ? group : `{${inner.toUpperCase()}}`));
  const match = /^(\d*)([A-Za-z]*)$/.exec(cost)!;
  return `${match[1] ? `{${Number(match[1])}}` : ""}${[...match[2]!.toUpperCase()].map((letter) => `{${letter}}`).join("")}`;
}

/** The cost a line reads as a level line, strictly or near it — null for
 *  any other line. */
function nearLevelCost(line: string): string | null {
  const strict = classLevelLineOf(line);
  if (strict) return strict.cost;
  const after = NEAR_LEVEL_AFTER.exec(line);
  if (after) return bracedCost(after[2]!);
  const before = NEAR_LEVEL_BEFORE.exec(line);
  return before ? bracedCost(before[1]!) : null;
}

/** A Class reminder written another way ("(gain the next level as a
 *  sorcery to add its ability)"): print's own, or its first words. */
const isNearClassReminder = (line: string) => isClassReminderLine(line) || /^\s*\(\s*gain the next level\b[^)]*\)?\s*$/i.test(line);

/**
 * A Class's text put into print's spelling by machine (owner Q7 (a)): every
 * line that reads as a level line — strictly or near it ("Level 2 —
 * {2}{W}", "{2}{W} Level 2", "2W: Level 2") — written "{cost}: Level N",
 * numbered by its place (2, 3…), and print's reminder put first, word for
 * word (moved there, or added: the frame's own words, pinned in its band).
 * Never a level line, a cost or an ability made up, never a line dropped:
 * a text with no level line comes back as it was (and then never lands on
 * the frame). Idempotent.
 */
export function repairClassText(rulesText: string): string {
  const all = lines(rulesText);
  if (!all.some((line) => nearLevelCost(line) !== null)) return rulesText;
  let place = 1;
  const body = all
    .filter((line) => !isNearClassReminder(line))
    .map((line) => {
      const cost = nearLevelCost(line);
      if (cost === null) return line;
      place += 1;
      return classLevelLine(cost === "" ? "" : bracedCost(cost.trim()), place);
    });
  // (The blank lines that only stood before the levels go with the old
  // reminder's place.)
  while (body.length > 0 && body[0]!.trim() === "") body.shift();
  return [CLASS_REMINDER, ...body].join("\n");
}

const NEAR_TO_SOLVE = /^\s*to\s+solve\s*(?:—|–|-{1,2}|:)\s*/i;
const NEAR_SOLVED = /^\s*solved\s*(?:—|–|-{1,2}|:)\s*/i;

/**
 * A Case's text put into print's spelling by machine: its section words
 * respelt "To solve — " / "Solved — " (a colon, a hyphen, a capital), the
 * sections in print's order (its own ability, To solve, Solved) and the
 * solve reminder at the end of To solve, word for word. Never a section or
 * an ability made up, never a line dropped: a text without both sections
 * comes back as it was. Idempotent.
 */
export function repairCaseText(rulesText: string): string {
  let toSolve = false;
  let solved = false;
  const respelt = lines(rulesText).map((line) => {
    if (!toSolve && NEAR_TO_SOLVE.test(line)) {
      toSolve = true;
      return `${CASE_SECTION_HEADS.toSolve}${line.replace(NEAR_TO_SOLVE, "")}`;
    }
    if (!solved && NEAR_SOLVED.test(line)) {
      solved = true;
      return `${CASE_SECTION_HEADS.solved}${line.replace(NEAR_SOLVED, "")}`;
    }
    return line;
  });
  const text = respelt.join("\n");
  if (!caseTextFits(text)) return rulesText;
  const sections = caseSectionLines(text);
  const own = (sections.text ?? []).join("\n").replace(/\s+$/, "");
  const solveText = sections.toSolve!.join("\n");
  const reminded = hasSolveReminder(solveText) ? solveText : withSolveReminder(solveText, true);
  return [own || null, reminded.replace(/\s+$/, ""), sections.solved!.join("\n").replace(/\s+$/, "")].filter((part): part is string => part !== null).join("\n");
}

/** The machine fix of `sections`' grammar. */
export function repairClassCaseText(rulesText: string, sections: ClassCaseSections): string {
  return sections === "levels" ? repairClassText(rulesText) : repairCaseText(rulesText);
}

/** The lint's text errors of `sections`' grammar (`meanings`: the owner's
 *  symbols, levelCostOf). */
export function classCaseTextProblems(rulesText: string | null | undefined, sections: ClassCaseSections, meanings?: SymbolMeanings | null): string[] {
  return sections === "levels" ? classTextProblems(rulesText, meanings) : caseTextProblems(rulesText);
}

/** True when a GENERATED card may land on `template` as far as the Class /
 *  Case frames go (TODO 4.5e PR 4, the #893 check): any other frame, or a
 *  Class / Case frame for a text in PRINT's grammar — no error of the lint
 *  (classCaseTextProblems: exactly two level lines, each with its cost and
 *  number, every level with its ability; a Case's two sections, once each,
 *  each filled in). Stricter than classFrameFits (lib/cards/class-frame.ts:
 *  a level line, or both section words), which stays the creator's and the
 *  import's: a maker on the frame sees the editor and its notes, a job
 *  saves with nobody looking — the station's stationFrameFits pattern.
 *  resolveGeneratedFrame (the card job, the deck AI, a fill, the frame-first
 *  fit) reads it. */
export function generatedClassFrameFits(template: string | null | undefined, rulesText: string | null | undefined): boolean {
  const sections = classFrameSections(template);
  return !sections || classCaseTextProblems(rulesText, sections).length === 0;
}

// ---------------------------------------------------------------------------
// The per-field fill of the rules text on a card on a Class / Case frame
// ---------------------------------------------------------------------------

/**
 * A card's structure as a fill of its rules text finds it (owner Q6 (a)):
 * NONE yet (the fill writes a whole text in print's shape), print's KEPT
 * (a Class with exactly two level lines; a Case with both its sections —
 * kept byte for byte, the parts written round them), or a shape the fill
 * won't guess at — one level line, three or more (the AI writes print's
 * three levels, owner Q4 (a)), a Case with one section of the two — which
 * is refused before the AI is asked (classCaseFillRefusal).
 */
export type ClassCaseFillShape = { kind: "none" } | { kind: "kept" } | { kind: "odd"; problem: string };

export function classCaseFillShapeOf(current: string | null | undefined, sections: ClassCaseSections): ClassCaseFillShape {
  if (sections === "levels") {
    const count = levelLinesOf(current).length;
    if (count === 0) return { kind: "none" };
    if (count === 2) return { kind: "kept" };
    return {
      kind: "odd",
      problem: `it has ${count === 1 ? "one level line" : `${count} level lines`}, and the AI writes print's three levels (two level lines).`,
    };
  }
  const parsed = parseCaseText(current);
  if (parsed.toSolve === null && parsed.solved === null) return { kind: "none" };
  if (parsed.toSolve !== null && parsed.solved !== null) return { kind: "kept" };
  return { kind: "odd", problem: parsed.toSolve === null ? 'it has "Solved —" but no "To solve —".' : 'it has "To solve —" but no "Solved —".' };
}

/** What a fill of the rules text says, before anything is asked or charged,
 *  when the card's structure is a shape it won't guess at; null when the
 *  fill can go ahead. */
export function classCaseFillRefusal(current: string | null | undefined, sections: ClassCaseSections, others = false): string | null {
  const shape = classCaseFillShapeOf(current, sections);
  if (shape.kind !== "odd") return null;
  const what = sections === "levels" ? "levels" : "sections";
  return `Fix this ${WORD_OF[sections]}'s ${what} first: ${shape.problem} The AI keeps a ${WORD_OF[sections]}'s ${sections === "levels" ? "level lines" : "To solve and Solved words"} exactly as they are, so it won't guess at them. ${others ? "Nothing was applied and nothing was charged." : "Nothing was charged."}`;
}

/** The fill's prompt note for a card on a Class / Case frame: write the text
 *  in print's shape — keeping the card's own structure where it has one. */
export function classCaseFillNote(current: string | null | undefined, sections: ClassCaseSections): string {
  const shape = `${classCaseShapeRules(sections)} `;
  const word = WORD_OF[sections];
  if (classCaseFillShapeOf(current, sections).kind !== "kept") {
    return `${shape}This card is on the ${word} frame: write the WHOLE rules_text in that shape.`;
  }
  if (sections === "levels") {
    const levels = levelLinesOf(current);
    const kept = levels.map((level) => `"${level.line}"`).join(" and ");
    const bare = levels.some((level) => level.cost.trim() === "");
    return `${shape}This card is on the Class frame and already has its level lines: ${kept}. Keep them${bare ? ", giving a cost only to a level line that has none," : ""} exactly as they are; write print's reminder and each level's ability.`;
  }
  return `${shape}This card is on the Case frame and already has its "To solve —" and "Solved —" lines: keep those words; write its own ability, the To solve condition and what it does once solved.`;
}

/** Spacing and case aside — hasSolveReminder's reading. */
const foldSpaces = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/** A To solve section's text as its CONDITION and the solve reminder that
 *  ends it (with the space before it), read as hasSolveReminder reads it —
 *  spacing and case aside — so a reminder with odd inner spacing is never
 *  taken for the condition and dropped; `reminder` "" when it has none. */
export function splitSolveReminder(body: string): { condition: string; reminder: string } {
  const target = foldSpaces(CASE_SOLVE_REMINDER);
  for (let at = body.lastIndexOf("("); at >= 0; at = at === 0 ? -1 : body.lastIndexOf("(", at - 1)) {
    if (foldSpaces(body.slice(at)) === target) {
      const condition = body.slice(0, at).replace(/\s+$/, "");
      return { condition, reminder: body.slice(condition.length) };
    }
  }
  return { condition: body, reminder: "" };
}

/** A section's text as the merge writes it after the section's words: a
 *  space between them where the words end without one ("Solved —" at a
 *  line's end), never "Solved —NEW". The words themselves are kept. */
const afterHead = (head: string, text: string) => (text && !/\s$/.test(head) && !/^\s/.test(text) ? ` ${text}` : text);

/** A part's lines with its text set to `value` — the part kept as it was
 *  when the value is its own text. */
const partWith = (part: ReturnType<typeof classDocOf>["first"], value: string, eol: string) =>
  docPartText(part) === value ? part : withDocPartText(part, value, eol);

/**
 * The rules text a fill SAVES into the form for a card on a Class / Case
 * frame (the designed text repaired by machine first, repairClassCaseText,
 * and in print's shape — classCaseTextProblems):
 *   • the card's own structure is print's (classCaseFillShapeOf `kept`) →
 *     it is KEPT byte for byte — a Class's reminder line (or none) and its
 *     two level lines with their costs (a level line with NO cost yet takes
 *     the designed one: a gap its maker left), a Case's "To solve —" and
 *     "Solved —" words, its order and its solve reminder (or none) — and
 *     every line end; the designed parts are written into their places
 *     (level 1, 2 and 3's abilities by place; the Case's own ability, its
 *     condition, what it does once solved);
 *   • it has none yet → the designed text whole.
 * Null when the card's structure is one the fill won't guess at (the plan
 * refuses those before the AI is asked) or the designed text is out of
 * print's shape: the fill is then refused, before anything is charged
 * (ClassCaseTextUnfitError) — never a plain text poured onto the column,
 * never a line of the card's structure rewritten or dropped.
 */
export function classCaseFillText(
  current: string | null | undefined,
  sections: ClassCaseSections,
  designed: string,
  /** The owner's symbols (levelCostOf): a level cost may name them. */
  meanings?: SymbolMeanings | null,
): string | null {
  const shape = classCaseFillShapeOf(current, sections);
  if (shape.kind === "odd") return null;
  const repaired = repairClassCaseText(designed, sections);
  if (classCaseTextProblems(repaired, sections, meanings).length > 0) return null;
  if (shape.kind === "none") return repaired;
  const now = current ?? "";
  if (sections === "levels") {
    const doc = classDocOf(now);
    const got = parseClassText(repaired).levels;
    const out = classDocText({
      ...doc,
      first: partWith(doc.first, got[0]!.text, doc.eol),
      levels: doc.levels.map((level, i) => {
        const designedLevel = got[i + 1]!;
        const line = level.cost.trim() === "" ? { ...level.line, text: withLevelCost(level.line.text, designedLevel.cost) } : level.line;
        return { ...level, line, text: partWith(level.text, designedLevel.text, doc.eol) };
      }),
    });
    return classTextFits(out) ? out : null;
  }
  const doc = caseDocOf(now);
  const got = parseCaseText(repaired);
  // A Case whose stored text has its own ability keeps one: an answer with
  // none would empty the maker's lines — refused (the #893 check).
  if (docPartText(doc.text).trim() !== "" && got.text.trim() === "") return null;
  // To solve's box is its condition WITHOUT the solve reminder: the card's
  // own reminder (or none) is part of its structure and passes as stored —
  // with ONE space between it and a condition written before it (an empty
  // stored condition: "To solve — (If unsolved…)" → "To solve — X. (If
  // unsolved…)", never "X.(If").
  const toSolve = (section: CaseDocSection | null): CaseDocSection | null => {
    if (!section) return section;
    const { condition, reminder } = splitSolveReminder(docPartText(section.lines));
    const next = splitSolveReminder(got.toSolve ?? "").condition.trim();
    if (next === condition) return section;
    const text = reminder === "" ? next : /^\s/.test(reminder) ? next + reminder : `${next} ${reminder}`;
    return { ...section, lines: withDocPartText(section.lines, afterHead(section.head, text), doc.eol) ?? section.lines };
  };
  const solved = (section: CaseDocSection | null): CaseDocSection | null =>
    section ? { ...section, lines: partWith(section.lines, afterHead(section.head, got.solved ?? ""), doc.eol) ?? section.lines } : section;
  const out = caseDocText({ ...doc, text: partWith(doc.text, got.text, doc.eol), toSolve: toSolve(doc.toSolve), solved: solved(doc.solved) });
  return caseTextFits(out) ? out : null;
}

/** What the fill dialog says when a fill of a Class's / Case's rules text
 *  came back out of print's shape — nothing was charged, nothing in the
 *  form moved. */
export function classCaseTextUnfitMessage(sections: ClassCaseSections, others = false): string {
  const what = sections === "levels" ? "this Class's levels" : "this Case's sections";
  return others
    ? `The AI couldn't write ${what}, so nothing was applied and nothing was charged. Try again or write them yourself.`
    : `The AI couldn't write ${what} — nothing was charged. Try again or write them yourself.`;
}

/** Thrown by designCardFill (lib/ai/card-fill.ts) when a Class's / Case's
 *  rules text came back out of shape, or the card's own structure is one
 *  the fill won't guess at. createCardFillJob turns it into a refused plan:
 *  no job row, no step, no spend. */
export class ClassCaseTextUnfitError extends Error {
  readonly code = "CLASS_CASE_TEXT_UNFIT" as const;
  /** `message`: the words when the card's own structure is the reason
   *  (classCaseFillRefusal); the AI's answer is otherwise. */
  constructor(sections: ClassCaseSections, others = false, message?: string) {
    super(message ?? classCaseTextUnfitMessage(sections, others));
    this.name = "ClassCaseTextUnfitError";
  }
}

// ---------------------------------------------------------------------------
// The remix's renamed text (owner Q14 (a))
// ---------------------------------------------------------------------------

/** A line of a Class's text that holds no name: its reminder or a level line
 *  (lib/cards/class-case.ts' grammar). A remix's renaming leaves these lines
 *  as they are (applyRemixNames' `keepLine`): a card titled "2" never turns
 *  "{2}{W}: Level 2" into its new name. (A Case's section words share their
 *  line with its text, which may name the card: they are held by the guard
 *  alone, sameClassCaseShape.) */
export function isClassStructureLine(line: string): boolean {
  return isClassReminderLine(line) || classLevelLineOf(line) !== null;
}

/** The structure a remix keeps, as stored: a Class's reminder line and level
 *  lines; a Case's section words in their order and whether To solve ends
 *  with print's reminder. */
function structureOf(text: string | null | undefined, sections: ClassCaseSections): string[] {
  if (sections === "levels") return lines(text).filter(isClassStructureLine);
  const doc = caseDocOf(text);
  return doc.order.map((key) => {
    const section = doc[key]!;
    return `${key}:${section.head}${key === "toSolve" && hasSolveReminder(docPartText(section.lines)) ? "+reminder" : ""}`;
  });
}

/** True when a remix's renamed text still has its source's Class / Case
 *  structure, character for character and in the same order — the guard
 *  that a new name never made, unmade or rewrote a level line, the reminder
 *  or a section's words. A source outside the grammar has no structure to
 *  keep on the frame: false (a remix only lands there with one). */
export function sameClassCaseShape(before: string | null | undefined, after: string | null | undefined, sections: ClassCaseSections): boolean {
  const fits = sections === "levels" ? classTextFits : caseTextFits;
  if (!fits(before)) return false;
  const a = structureOf(before, sections);
  const b = structureOf(after, sections);
  return a.length === b.length && a.every((line, i) => line === b[i]);
}
