// The Class and Case EDITORS, their data (TODO 4.5e). Pure: no form, no
// React (tests/unit/creator/class-rows.test.ts).
//
// ONE source (owner decision 1, 2026-12-04). A Class's or a Case's text is
// the form's `rules_text` in the grammar both renderers read (lib/cards/
// class-case.ts) — each editor is a VIEW of that one field: it shows the rows
// the text holds and writes every change back into it. Nothing is carried
// beside the text that could disagree with it, so every other path that sets
// the rules text (an AI fill, an import, a frame change away and back, a
// remix) shows up as rows by itself, and a card that leaves the frame shows
// the same text in the ordinary rules box.
//
// An EDIT never changes what its maker did not touch: nothing here writes on
// open — the rows are read from the text, and the text is only rewritten by
// a change to a row. A NEW card whose text is still empty shows print's
// shape to fill in (decisions 3 and 4: the reminder and three levels; a
// Case's two sections with the solve reminder) and writes it only when the
// maker types.

import {
  CLASS_MAX_LEVELS,
  CLASS_NEW_LEVELS,
  CLASS_REMINDER,
  classLevelLine,
  hasSolveReminder,
  parseCaseText,
  parseClassText,
  withSolveReminder,
} from "@/lib/cards/class-case";

export type ClassEditorLevel = { cost: string; text: string };
export type ClassEditorRows = {
  reminder: boolean;
  /** Level 1's text. */
  first: string;
  /** Level 2 onward, in order: each its cost and text (its number is its
   *  place: level 2, 3, 4). */
  levels: ClassEditorLevel[];
};

/** A new Class's rows: print's reminder and three levels, empty. */
export const NEW_CLASS_ROWS: ClassEditorRows = {
  reminder: true,
  first: "",
  levels: Array.from({ length: CLASS_NEW_LEVELS - 1 }, () => ({ cost: "", text: "" })),
};

/** The rows a rules text holds, as the editor shows them — print's shape
 *  for a text that is still empty. */
export function classRowsOfText(rulesText: string | null | undefined): ClassEditorRows {
  if (!(rulesText ?? "").trim()) return NEW_CLASS_ROWS;
  const parsed = parseClassText(rulesText);
  return {
    reminder: parsed.reminder,
    first: parsed.levels[0]!.text,
    levels: parsed.levels.slice(1).map((l) => ({ cost: l.cost, text: l.text })),
  };
}

/** The rules text of the editor's rows AS TYPED — nothing trimmed, so a
 *  space or a new line typed at the end of a box survives the round trip
 *  through the form (the save writes the canonical text). Each later level
 *  is numbered by its place. */
export function composeClassText(rows: ClassEditorRows): string {
  const out: string[] = [];
  if (rows.reminder) out.push(CLASS_REMINDER);
  if (rows.first !== "") out.push(rows.first);
  rows.levels.forEach((level, i) => {
    out.push(classLevelLine(level.cost, i + 2));
    if (level.text !== "") out.push(level.text);
  });
  return out.join("\n");
}

/** True while a level may be added (level 1 and up to three more). */
export function canAddClassLevel(rows: ClassEditorRows): boolean {
  return rows.levels.length + 1 < CLASS_MAX_LEVELS;
}

/** What a save says of level lines with no cost yet (the form asks for
 *  one before it saves, lib/creator/form-schema.ts). */
export function classLevelCostProblem(levels: readonly number[]): string {
  const named = levels.length === 1 ? `level ${levels[0]}` : `levels ${levels.slice(0, -1).join(", ")} and ${levels[levels.length - 1]}`;
  return `Pick a cost for ${named}, or remove ${levels.length === 1 ? "it" : "them"}.`;
}

/** Said when the maker asks for a fifth level. */
export const CLASS_LEVEL_LIMIT_NOTE = `A Class has up to ${CLASS_MAX_LEVELS} levels — print's have three.`;

// ---------------------------------------------------------------------------
// Case
// ---------------------------------------------------------------------------

export type CaseEditorRows = {
  /** The Case's own abilities. */
  text: string;
  /** What solves it, without the solve reminder. */
  toSolve: string;
  /** The solve reminder is printed after it. */
  solveReminder: boolean;
  /** What it does once solved. */
  solved: string;
};

/** A new Case's rows: both sections, the solve reminder on. */
export const NEW_CASE_ROWS: CaseEditorRows = { text: "", toSolve: "", solveReminder: true, solved: "" };

/** The rows a rules text holds, as the editor shows them — print's shape
 *  for a text that is still empty. A section the text has not got shows
 *  empty, and is written only once something is typed in it (or in a box
 *  before it). */
export function caseRowsOfText(rulesText: string | null | undefined): CaseEditorRows {
  if (!(rulesText ?? "").trim()) return NEW_CASE_ROWS;
  const parsed = parseCaseText(rulesText);
  const toSolve = parsed.toSolve ?? "";
  const reminder = parsed.toSolve === null ? true : hasSolveReminder(toSolve);
  return {
    text: parsed.text,
    toSolve: reminder && parsed.toSolve !== null ? withSolveReminder(toSolve, false) : toSolve,
    solveReminder: reminder,
    solved: parsed.solved ?? "",
  };
}

/** The rules text of the editor's rows AS TYPED (see composeClassText). */
export function composeCaseText(rows: CaseEditorRows): string {
  const toSolve = rows.solveReminder ? withSolveReminder(rows.toSolve, true) : rows.toSolve;
  return [rows.text === "" ? null : rows.text, `To solve — ${toSolve}`, `Solved — ${rows.solved}`]
    .filter((part): part is string => part !== null)
    .join("\n");
}
