// The Class and Case EDITORS, their data (TODO 4.5e). Pure: no form, no
// React (tests/unit/creator/class-case-frame.test.ts).
//
// ONE source (owner decision 1, 2026-12-04). A Class's or a Case's text is
// the form's `rules_text` in the grammar both renderers read (lib/cards/
// class-case.ts) — each editor is a VIEW of that one field: it shows the
// parts the text holds and writes every change back into it. Nothing is
// carried beside the text that could disagree with it, so every other path
// that sets the rules text (an import, a frame change away and back, a
// remix) shows up in the editor by itself, and a card that leaves the frame
// shows the same text in the ordinary rules box.
//
// An EDIT never changes what its maker did not touch (the #858 check): the
// editors hold the text as its parts AS STORED (ClassDoc / CaseDoc) and each
// change rewrites the ONE part it is about — a level's text, a level line's
// cost, the reminder line, one Case section — every other line keeps its
// characters. A level line keeps the number it holds ("Level 0" stays 0);
// levels are numbered by their place only when the maker adds or removes
// one. Nothing here writes on open. A NEW card whose text is still empty
// shows print's shape to fill in (decisions 3 and 4: the reminder and three
// levels; a Case's sections with the solve reminder on) and writes only
// what the maker types — a Case section the maker never typed in is never
// added.

import {
  CASE_SECTION_HEADS,
  CLASS_MAX_LEVELS,
  CLASS_NEW_LEVELS,
  CLASS_REMINDER,
  caseDocOf,
  caseSectionText,
  caseSectionsMissing,
  classDocOf,
  classLevelLine,
  docPartText,
  hasSolveReminder,
  withDocPartText,
  withLevelCost,
  withLevelNumber,
  withSolveReminder,
  type CaseDoc,
  type ClassDoc,
} from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// Class
// ---------------------------------------------------------------------------

/** A new Class's parts: print's reminder and three levels, empty. */
export const NEW_CLASS_DOC: ClassDoc = {
  eol: "\n",
  reminder: { text: CLASS_REMINDER, end: "\n" },
  first: null,
  levels: Array.from({ length: CLASS_NEW_LEVELS - 1 }, (_, i) => ({
    line: { text: classLevelLine("", i + 2), end: "\n" },
    cost: "",
    level: i + 2,
    text: null,
  })),
};

/** The parts a rules text holds, as the editor shows them — print's shape
 *  for a text that is still empty. */
export function classEditorDoc(rulesText: string | null | undefined): ClassDoc {
  return (rulesText ?? "") === "" ? NEW_CLASS_DOC : classDocOf(rulesText);
}

/** The reminder put on (the stored line kept, else print's) or taken off. */
export function withClassReminder(doc: ClassDoc, on: boolean): ClassDoc {
  return { ...doc, reminder: on ? (doc.reminder ?? { text: CLASS_REMINDER, end: doc.eol }) : null };
}

/** Level 1's text, as its box shows it. */
export function firstLevelText(doc: ClassDoc): string {
  return docPartText(doc.first);
}

/** A later level's text, as its box shows it. */
export function levelText(level: ClassDoc["levels"][number]): string {
  return docPartText(level.text);
}

/** Level 1's text as typed. */
export function withFirstLevelText(doc: ClassDoc, text: string): ClassDoc {
  return { ...doc, first: withDocPartText(doc.first, text, doc.eol) };
}

/** A later level's text as typed (`index` 0 = level 2's row). */
export function withLevelText(doc: ClassDoc, index: number, text: string): ClassDoc {
  return { ...doc, levels: doc.levels.map((level, i) => (i === index ? { ...level, text: withDocPartText(level.text, text, doc.eol) } : level)) };
}

/** A later level's cost: its line's cost rewritten, nothing else. */
export function withLevelCostAt(doc: ClassDoc, index: number, cost: string): ClassDoc {
  return {
    ...doc,
    levels: doc.levels.map((level, i) =>
      i === index ? { ...level, cost: cost.trim(), line: { ...level.line, text: withLevelCost(level.line.text, cost) } } : level,
    ),
  };
}

/** Levels numbered by their place (level 2, 3, 4) — only when the maker
 *  adds or removes one; a line already holding its place's number is left
 *  as it is. */
function numberedByPlace(levels: ClassDoc["levels"]): ClassDoc["levels"] {
  return levels.map((level, i) =>
    level.level === i + 2 ? level : { ...level, level: i + 2, line: { ...level.line, text: withLevelNumber(level.line.text, i + 2) } },
  );
}

/** One more level, empty, at the end. */
export function withAddedLevel(doc: ClassDoc): ClassDoc {
  const n = doc.levels.length + 2;
  return {
    ...doc,
    levels: numberedByPlace([...doc.levels, { line: { text: classLevelLine("", n), end: doc.eol }, cost: "", level: n, text: null }]),
  };
}

/** A level removed (`index` 0 = level 2's row). */
export function withoutLevel(doc: ClassDoc, index: number): ClassDoc {
  return { ...doc, levels: numberedByPlace(doc.levels.filter((_, i) => i !== index)) };
}

/** True while a level may be added (level 1 and up to three more). */
export function canAddClassLevel(doc: Pick<ClassDoc, "levels">): boolean {
  return doc.levels.length + 1 < CLASS_MAX_LEVELS;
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

/** What the Case editor's boxes show. */
export type CaseEditorView = {
  /** The Case's own abilities. */
  text: string;
  /** What solves it, without the solve reminder. */
  toSolve: string;
  /** The solve reminder is printed after it. */
  solveReminder: boolean;
  /** What it does once solved. */
  solved: string;
};

/** The view of a Case's parts — a section the text has not got shows
 *  empty, the solve reminder on (print's shape). */
export function caseEditorView(doc: CaseDoc): CaseEditorView {
  const toSolve = caseSectionText(doc.toSolve);
  const reminder = doc.toSolve === null ? true : hasSolveReminder(toSolve);
  return {
    text: docPartText(doc.text),
    toSolve: doc.toSolve === null ? "" : reminder ? withSolveReminder(toSolve, false) : toSolve,
    solveReminder: reminder,
    solved: caseSectionText(doc.solved),
  };
}

/** One box's text as typed. A section the text has not got is written
 *  only now — To solve before a Solved the text has, Solved at the end —
 *  and with the solve reminder as the view has it. */
export function withCaseBox(doc: CaseDoc, key: "text" | "toSolve" | "solved", value: string, solveReminder: boolean): CaseDoc {
  if (key === "text") return { ...doc, text: withDocPartText(doc.text, value, doc.eol) };
  const body = key === "toSolve" && solveReminder ? withSolveReminder(value, true) : value;
  const section = doc[key];
  const lines = withDocPartText(section?.lines ?? null, body, doc.eol) ?? [{ text: "", end: section?.lines[section.lines.length - 1]?.end ?? doc.eol }];
  if (section) return { ...doc, [key]: { ...section, lines } };
  const order = key === "toSolve" ? (["toSolve", ...doc.order] as CaseDoc["order"]) : ([...doc.order, "solved"] as CaseDoc["order"]);
  return { ...doc, [key]: { head: CASE_SECTION_HEADS[key], lines }, order };
}

/** The solve reminder put on or taken off a To solve section the text has
 *  (one it has not got is written with the reminder as the view says, once
 *  something is typed in it). */
export function withCaseReminder(doc: CaseDoc, on: boolean): CaseDoc {
  if (!doc.toSolve) return doc;
  const lines = withDocPartText(doc.toSolve.lines, withSolveReminder(caseSectionText(doc.toSolve), on), doc.eol) ?? [{ text: "", end: doc.toSolve.lines[doc.toSolve.lines.length - 1]!.end }];
  return { ...doc, toSolve: { ...doc.toSolve, lines } };
}

/** The parts a rules text holds, as the editor holds them. */
export function caseEditorDoc(rulesText: string | null | undefined): CaseDoc {
  return caseDocOf(rulesText);
}

/** What a save says of a Case section with nothing in it (lib/creator/
 *  form-schema.ts; lib/cards/class-case.ts caseSectionsMissing). */
export function caseSectionProblem(missing: readonly ("toSolve" | "solved")[]): string {
  if (missing.length === 2) return "Write what solves the Case (To solve) and what it does once solved (Solved).";
  return missing[0] === "toSolve" ? "Write what solves the Case (To solve)." : "Write what the Case does once solved (Solved).";
}

// ---------------------------------------------------------------------------
// A blocked save (the #858 check, round 3): the ONE box that needs fixing
// ---------------------------------------------------------------------------

/** The anchor (`data-field-anchor`, lib/creator/focus-field.ts) of a Class
 *  level's cost group, by its row's place (2 = the first later level). Under
 *  `rules_text.` so the field's step is the rules text's. */
export const classLevelCostAnchor = (place: number) => `rules_text.level_${place}_cost`;
/** The anchors of a Case's two section boxes. */
export const CASE_SECTION_ANCHORS = { toSolve: "rules_text.case_to_solve", solved: "rules_text.case_solved" } as const;

/** Why a new or edited Class / Case text can't be saved, and the box that
 *  needs fixing: a level with no cost (the first such row), a Case with
 *  nothing in To solve (else Solved) — the form's message (lib/creator/
 *  form-schema.ts), the focus a blocked save moves to, and the box the
 *  editor puts the message under. Null when the text can be saved; a Case
 *  with no text at all is asked nothing. */
export function classCaseBlocked(sections: "levels" | "solve", rulesText: string | null | undefined): { field: string; message: string } | null {
  if (sections === "levels") {
    const missing = classDocOf(rulesText)
      .levels.map((level, i) => ({ level: level.level, place: i + 2, cost: level.cost.trim() }))
      .filter((row) => row.cost === "");
    return missing.length === 0 ? null : { field: classLevelCostAnchor(missing[0]!.place), message: classLevelCostProblem(missing.map((row) => row.level)) };
  }
  if (!(rulesText ?? "").trim()) return null;
  const missing = caseSectionsMissing(rulesText);
  return missing.length === 0 ? null : { field: CASE_SECTION_ANCHORS[missing[0]!], message: caseSectionProblem(missing) };
}
