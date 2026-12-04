// ---------------------------------------------------------------------------
// The Class and Case TEXT (TODO 4.5e; owner decisions 2026-12-04). Pure and
// isomorphic: the grammar both renderers, the creator's editors, the save,
// the import and the AI guard read. No renderer, form or database import.
//
// DATA (owner decision 1): the card's ONE `rules_text`, in Scryfall's own
// shape — no `face_content`, no migration. An imported Class or Case already
// holds exactly this text, so it draws on its frame the day it moves there.
//
// A CLASS (AFR 2021 → today):
//
//     (Gain the next level as a sorcery to add its ability.)   ← the reminder
//     <level 1: any lines>
//     {2}{W}: Level 2                                          ← a LEVEL LINE
//     <level 2: any lines>
//     {4}{W}: Level 3
//     <level 3: any lines>
//
// The reminder is the FIRST line when it is print's reminder word for word
// (CLASS_REMINDER; the frame pins it in a band of its own, decision 4) — any
// other first line is level 1's. A level line is a cost (brace symbols, or
// none while the maker has not picked one yet) then ": Level N". Every line
// after a level line belongs to that level until the next one; a level line
// past the last level a card draws (CLASS_MAX_LEVELS: level 1 and up to
// three more, decision 3) stays in the last level's text as typed — nothing
// is dropped, nothing drawn as a fifth section.
//
// A CASE (MKM 2024 → today):
//
//     <the Case's own abilities: any lines>
//     To solve — <condition> (If unsolved, solve at the beginning of your end step.)
//     Solved — <what it does once solved>
//
// The first line that starts "To solve —" opens the To solve section, the
// first that starts "Solved —" after the Case's own text the Solved section
// (a typed hyphen or two reads as the dash: print typography turns them
// into it on the save). Print sets the two words roman, in the text.
//
// An EDIT never changes what its maker did not touch: nothing here writes;
// the editors write the text only when a field changes, and the save writes
// the CANONICAL text (serializeClassText / serializeCaseText) only for a new
// card, a remix or a text that was edited (lib/creator/structured-rules.ts).
// ---------------------------------------------------------------------------

/** Print's Class reminder, word for word (every printed Class). */
export const CLASS_REMINDER = "(Gain the next level as a sorcery to add its ability.)";
/** Print's solve reminder, at the end of a Case's To solve section. */
export const CASE_SOLVE_REMINDER = "(If unsolved, solve at the beginning of your end step.)";
/** The most levels a Class draws: level 1 and up to three level lines (owner
 *  decision 3: print's three, up to four — Card Conjurer's four). */
export const CLASS_MAX_LEVELS = 4;
/** The levels a NEW Class starts with (print's three). */
export const CLASS_NEW_LEVELS = 3;

const LINE_BREAK = /\r\n|\r|\n/;
/** A level line: a cost of brace symbols (none yet is still a level line,
 *  so the editor's row survives the round trip), ": Level", a number. */
const LEVEL_LINE = /^((?:\{[^{}\r\n]*\})*)\s*:\s*Level\s+(\d{1,2})\s*$/i;
const TO_SOLVE = /^To solve\s*(?:—|–|-{1,2})\s?/i;
const SOLVED = /^Solved\s*(?:—|–|-{1,2})\s?/i;

/** One level: level 1 has no cost and no line of its own. */
export type ClassLevel = { level: number; cost: string; text: string };
export type ClassText = {
  /** The text starts with print's reminder line. */
  reminder: boolean;
  /** Level 1 first, then one entry per level line, in the text's order. */
  levels: ClassLevel[];
};

const folded = (line: string) => line.replace(/\s+/g, " ").trim().toLowerCase();
const REMINDER_FOLDED = folded(CLASS_REMINDER);

/** True when the line is print's Class reminder (spacing and case aside). */
export function isClassReminderLine(line: string): boolean {
  return folded(line) === REMINDER_FOLDED;
}

/** Rules text → the reminder and the levels (the grammar above). */
export function parseClassText(rulesText: string | null | undefined): ClassText {
  const lines = (rulesText ?? "").split(LINE_BREAK);
  let start = 0;
  const reminder = lines.length > 0 && isClassReminderLine(lines[0]!);
  if (reminder) start = 1;
  const levels: { level: number; cost: string; lines: string[] }[] = [{ level: 1, cost: "", lines: [] }];
  for (let i = start; i < lines.length; i++) {
    const line = lines[i]!;
    const match = levels.length < CLASS_MAX_LEVELS ? LEVEL_LINE.exec(line.trim()) : null;
    if (match) {
      levels.push({ level: Number(match[2]), cost: match[1] ?? "", lines: [] });
    } else {
      levels[levels.length - 1]!.lines.push(line);
    }
  }
  return { reminder, levels: levels.map((l) => ({ level: l.level, cost: l.cost, text: l.lines.join("\n").trim() })) };
}

/** A level line as the canonical text writes it ("{2}{W}: Level 2"). */
export function classLevelLine(cost: string, level: number): string {
  return `${cost.trim()}: Level ${level}`;
}

/** The reminder and the levels → canonical rules text (Scryfall's shape):
 *  no blank lines, a level's text under its line, an empty level 1 left
 *  out. */
export function serializeClassText(text: ClassText): string {
  const out: string[] = [];
  if (text.reminder) out.push(CLASS_REMINDER);
  text.levels.forEach((level, i) => {
    if (i > 0) out.push(classLevelLine(level.cost, level.level));
    const body = level.text.trim();
    if (body) out.push(body);
  });
  return out.join("\n");
}

/** True when a text draws as a Class: it holds at least one level line —
 *  what the AI guard asks before a generated card lands on the frame. */
export function classTextFits(rulesText: string | null | undefined): boolean {
  return parseClassText(rulesText).levels.length > 1;
}

/** The levels whose line has no cost yet (the editor's new rows): a save
 *  asks for one first (lib/creator/form-schema.ts). */
export function classLevelsWithoutCost(rulesText: string | null | undefined): number[] {
  return parseClassText(rulesText)
    .levels.slice(1)
    .filter((level) => level.cost.trim() === "")
    .map((level) => level.level);
}

/** Lines that look like a level line but stay in the last level's text
 *  because the card already draws CLASS_MAX_LEVELS levels. */
export function extraClassLevelLines(rulesText: string | null | undefined): string[] {
  const lines = (rulesText ?? "").split(LINE_BREAK);
  let seen = 0;
  const extra: string[] = [];
  for (const line of lines) {
    if (!LEVEL_LINE.test(line.trim())) continue;
    seen += 1;
    if (seen >= CLASS_MAX_LEVELS) extra.push(line);
  }
  return extra;
}

// ---------------------------------------------------------------------------
// Case
// ---------------------------------------------------------------------------

export type CaseText = {
  /** The Case's own abilities ("" when none). */
  text: string;
  /** The To solve section's text after its words ("" when empty), or null
   *  when the text has none. */
  toSolve: string | null;
  /** The Solved section's text after its words, or null. */
  solved: string | null;
};

type CaseSection = "text" | "toSolve" | "solved";

/** The lines of each section AS STORED, the To solve / Solved line
 *  included — what the frame draws (print sets the words in the text). */
export function caseSectionLines(rulesText: string | null | undefined): Record<CaseSection, string[] | null> {
  const lines = (rulesText ?? "").split(LINE_BREAK);
  const out: Record<CaseSection, string[] | null> = { text: [], toSolve: null, solved: null };
  let open: CaseSection = "text";
  for (const line of lines) {
    const trimmed = line.trim();
    if (out.toSolve === null && out.solved === null && TO_SOLVE.test(trimmed)) {
      open = "toSolve";
      out.toSolve = [line];
    } else if (out.solved === null && SOLVED.test(trimmed)) {
      open = "solved";
      out.solved = [line];
    } else {
      out[open]!.push(line);
    }
  }
  return out;
}

/** Rules text → the Case's own text and its two sections (the grammar). */
export function parseCaseText(rulesText: string | null | undefined): CaseText {
  const sections = caseSectionLines(rulesText);
  const body = (lines: string[] | null, words: RegExp): string | null =>
    lines === null ? null : [lines[0]!.trim().replace(words, ""), ...lines.slice(1)].join("\n").trim();
  return {
    text: (sections.text ?? []).join("\n").trim(),
    toSolve: body(sections.toSolve, TO_SOLVE),
    solved: body(sections.solved, SOLVED),
  };
}

/** The Case's text and sections → canonical rules text (Scryfall's shape). */
export function serializeCaseText(text: CaseText): string {
  return [
    text.text.trim() || null,
    text.toSolve === null ? null : `To solve — ${text.toSolve.trim()}`.trimEnd(),
    text.solved === null ? null : `Solved — ${text.solved.trim()}`.trimEnd(),
  ]
    .filter((part): part is string => part !== null)
    .join("\n");
}

/** True when a text draws as a Case: both sections are there — what the AI
 *  guard asks before a generated card lands on the frame. */
export function caseTextFits(rulesText: string | null | undefined): boolean {
  const parsed = parseCaseText(rulesText);
  return parsed.toSolve !== null && parsed.solved !== null;
}

/** True when a To solve section ends with print's solve reminder. */
export function hasSolveReminder(toSolve: string | null | undefined): boolean {
  return folded(toSolve ?? "").endsWith(folded(CASE_SOLVE_REMINDER));
}

/** A To solve section with the solve reminder put on or taken off its end. */
export function withSolveReminder(toSolve: string, on: boolean): string {
  const trimmed = toSolve.replace(/\s+$/, "");
  if (on) return hasSolveReminder(trimmed) ? toSolve : trimmed ? `${trimmed} ${CASE_SOLVE_REMINDER}` : CASE_SOLVE_REMINDER;
  if (!hasSolveReminder(trimmed)) return toSolve;
  const at = trimmed.toLowerCase().lastIndexOf("(if unsolved");
  return at >= 0 ? trimmed.slice(0, at).replace(/\s+$/, "") : trimmed;
}
