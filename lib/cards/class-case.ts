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
// first that starts "Solved —" the Solved section, in whichever order the
// text has them (a typed hyphen or two reads as the dash: print typography
// turns them into it on the save). Print sets the two words roman, in the
// text.
//
// An EDIT never changes what its maker did not touch: nothing here writes;
// the editors write the text only when a field changes — one part at a time,
// every other line and line end as stored (the documents below) — and an
// edit saves the text as the editor holds it. The CANONICAL text
// (serializeClassText / serializeCaseText) is written for a new card or a
// remix only (lib/creator/structured-rules.ts); the server's print
// typography converts only the parts an edit changed (mapClassCaseParts,
// lib/validation/print-typography.ts).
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
  /** That line as stored (trimmed) — what the frame draws and a save
   *  writes: print = stored, a case or spacing variant included. Absent on
   *  a text built by hand: print's own words. */
  reminderLine?: string;
  /** Level 1 first, then one entry per level line, in the text's order. */
  levels: ClassLevel[];
};

const folded = (line: string) => line.replace(/\s+/g, " ").trim().toLowerCase();
const REMINDER_FOLDED = folded(CLASS_REMINDER);

/** True when the line is print's Class reminder (spacing and case aside). */
export function isClassReminderLine(line: string): boolean {
  return folded(line) === REMINDER_FOLDED;
}

/** A line read as a level line (the grammar's LEVEL_LINE, whatever its place
 *  in the text): its cost as written ("" when it has none yet) and the
 *  number it holds — or null for any other line. The AI's lint, its fill
 *  and the remix's guard read a Class's level lines through it
 *  (lib/ai/class-case-design.ts). */
export function classLevelLineOf(line: string): { cost: string; level: number } | null {
  const match = LEVEL_LINE.exec(line.trim());
  return match ? { cost: match[1] ?? "", level: Number(match[2]) } : null;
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
  return {
    reminder,
    ...(reminder ? { reminderLine: lines[0]!.trim() } : {}),
    levels: levels.map((l) => ({ level: l.level, cost: l.cost, text: l.lines.join("\n").trim() })),
  };
}

/** The reminder line a Class draws and writes: the stored one, else
 *  print's (CLASS_REMINDER). */
export function classReminderLine(text: Pick<ClassText, "reminderLine">): string {
  return text.reminderLine?.trim() || CLASS_REMINDER;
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
  if (text.reminder) out.push(classReminderLine(text));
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
 *  included — what the frame draws (print sets the words in the text) —
 *  and the order the two sections come in. The FIRST line that starts "To
 *  solve —" opens that section and the first that starts "Solved —" the
 *  other, in whichever order the text has them (print's is To solve first;
 *  a text typed the other way round keeps its order, and neither line is
 *  ever read twice). */
export function caseSectionLines(
  rulesText: string | null | undefined,
): Record<CaseSection, string[] | null> & { order: ("toSolve" | "solved")[] } {
  const lines = (rulesText ?? "").split(LINE_BREAK);
  const out: Record<CaseSection, string[] | null> & { order: ("toSolve" | "solved")[] } = { text: [], toSolve: null, solved: null, order: [] };
  let open: CaseSection = "text";
  for (const line of lines) {
    const trimmed = line.trim();
    if (out.toSolve === null && TO_SOLVE.test(trimmed)) {
      open = "toSolve";
      out.toSolve = [line];
      out.order.push("toSolve");
    } else if (out.solved === null && SOLVED.test(trimmed)) {
      open = "solved";
      out.solved = [line];
      out.order.push("solved");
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

/** The Case sections a save asks for (TODO 4.5e: an empty To solve or
 *  Solved on a new or edited text blocks it — never an untouched edit):
 *  each one absent, or with nothing in it but its words and the solve
 *  reminder. */
export function caseSectionsMissing(rulesText: string | null | undefined): ("toSolve" | "solved")[] {
  const parsed = parseCaseText(rulesText);
  const missing: ("toSolve" | "solved")[] = [];
  if (parsed.toSolve === null || !withSolveReminder(parsed.toSolve, false).trim()) missing.push("toSolve");
  if (parsed.solved === null || !parsed.solved.trim()) missing.push("solved");
  return missing;
}

// ---------------------------------------------------------------------------
// The editors' DOCUMENTS (TODO 4.5e, the #858 checks) — the text AS STORED,
// part by part and LINE BY LINE, each line with its own line end ("\n",
// "\r\n", "\r"), so an EDIT rewrites only the part its maker changed: every
// other line keeps its characters and its line end ("{W}: level 2" stays
// lower-case, a "Level 0" stays 0, a blank line and a CRLF stay).
// `…DocOf` reads a text and `…DocText` writes it back byte for byte; the
// creator's editors (lib/creator/class-rows.ts) change one part at a time,
// and the server's print typography converts only the parts a save changed
// (mapClassCaseParts).
// ---------------------------------------------------------------------------

/** One line of a text and the line end after it (the last line's is ""). */
export type DocLine = { text: string; end: string };

/** A text as its lines, each with its own line end. */
export function docLinesOf(text: string): DocLine[] {
  const out: DocLine[] = [];
  const ends = /\r\n|\r|\n/g;
  let at = 0;
  for (let match = ends.exec(text); match; match = ends.exec(text)) {
    out.push({ text: text.slice(at, match.index), end: match[0] });
    at = match.index + match[0].length;
  }
  out.push({ text: text.slice(at), end: "" });
  return out;
}

/** The line end a document writes where it adds a line: the text's own
 *  first one, else "\n". */
function eolOf(text: string): string {
  return /\r\n|\r|\n/.exec(text)?.[0] ?? "\n";
}

/** A part's text as its editor box shows it: its lines joined by "\n". */
export function docPartText(lines: readonly DocLine[] | null): string {
  return lines ? lines.map((line) => line.text).join("\n") : "";
}

/** A part's lines with its text changed to `value` (a box's text, lines by
 *  "\n"): line for line where the count holds — each keeping its own line
 *  end — else new lines ending in `eol`, the last in the part's own end.
 *  Null for an empty value (no line). */
export function withDocPartText(lines: readonly DocLine[] | null, value: string, eol: string): DocLine[] | null {
  if (value === "") return null;
  const fresh = value.split(/\r\n|\r|\n/);
  if (lines && fresh.length === lines.length) return fresh.map((text, i) => ({ text, end: lines[i]!.end }));
  const lastEnd = lines?.[lines.length - 1]?.end ?? eol;
  return fresh.map((text, i) => ({ text, end: i === fresh.length - 1 ? lastEnd : eol }));
}

/** Lines back into a text: every line but the last ends (a line that had
 *  none — the old last line, a new one — takes `eol`), the last has none. */
function joinDocLines(lines: readonly DocLine[], eol: string): string {
  return lines.map((line, i) => line.text + (i === lines.length - 1 ? "" : line.end || eol)).join("");
}

/** One level line and its lines, as stored. */
export type ClassDocLevel = {
  /** The level line as stored ("{2}{W}: Level 2") and its line end. */
  line: DocLine;
  cost: string;
  /** The number the line holds — never its place. */
  level: number;
  /** Its lines as stored; null when it has none. */
  text: DocLine[] | null;
};
export type ClassDoc = {
  /** The line end the text writes where a line is added. */
  eol: string;
  /** The reminder line as stored, or null. */
  reminder: DocLine | null;
  /** Level 1's lines as stored; null when it has none. */
  first: DocLine[] | null;
  levels: ClassDocLevel[];
};

const linesOrNull = (lines: DocLine[]): DocLine[] | null => (lines.length === 0 ? null : lines);

/** A Class's text as its parts, as stored (the grammar above). */
export function classDocOf(rulesText: string | null | undefined): ClassDoc {
  if (!rulesText) return { eol: "\n", reminder: null, first: null, levels: [] };
  const lines = docLinesOf(rulesText);
  const reminder = isClassReminderLine(lines[0]!.text) ? lines[0]! : null;
  const groups: { head: Omit<ClassDocLevel, "text"> | null; lines: DocLine[] }[] = [{ head: null, lines: [] }];
  for (const line of lines.slice(reminder === null ? 0 : 1)) {
    const match = groups.length < CLASS_MAX_LEVELS ? LEVEL_LINE.exec(line.text.trim()) : null;
    if (match) groups.push({ head: { line, cost: match[1] ?? "", level: Number(match[2]) }, lines: [] });
    else groups[groups.length - 1]!.lines.push(line);
  }
  return {
    eol: eolOf(rulesText),
    reminder,
    first: linesOrNull(groups[0]!.lines),
    levels: groups.slice(1).map((group) => ({ ...group.head!, text: linesOrNull(group.lines) })),
  };
}

/** The parts back into the text, byte for byte. */
export function classDocText(doc: ClassDoc): string {
  const lines: DocLine[] = [];
  if (doc.reminder !== null) lines.push(doc.reminder);
  if (doc.first !== null) lines.push(...doc.first);
  for (const level of doc.levels) {
    lines.push(level.line);
    if (level.text !== null) lines.push(...level.text);
  }
  return joinDocLines(lines, doc.eol);
}

/** A level line with its cost changed and nothing else ("{W}: level 2" →
 *  "{1}{W}: level 2"). */
export function withLevelCost(line: string, cost: string): string {
  const match = /^(\s*)((?:\{[^{}\r\n]*\})*)([\s\S]*)$/.exec(line)!;
  return `${match[1]}${cost.trim()}${match[3]}`;
}

/** A level line with its number changed and nothing else. */
export function withLevelNumber(line: string, level: number): string {
  return line.replace(/(Level\s+)\d{1,2}/i, `$1${level}`);
}

/** One Case section as stored: its words (the line's start up to and with
 *  the dash and one space, "To solve — ") and its lines — the first one
 *  the rest of the words' line. */
export type CaseDocSection = { head: string; lines: DocLine[] };
export type CaseDoc = {
  /** The line end the text writes where a line is added. */
  eol: string;
  /** The Case's own lines as stored; null when it has none. */
  text: DocLine[] | null;
  toSolve: CaseDocSection | null;
  solved: CaseDocSection | null;
  /** The order the text has the two sections in. */
  order: ("toSolve" | "solved")[];
};

const HEAD_OF: Record<"toSolve" | "solved", RegExp> = {
  toSolve: /^(\s*To solve\s*(?:—|–|-{1,2})\s?)/i,
  solved: /^(\s*Solved\s*(?:—|–|-{1,2})\s?)/i,
};
/** A section the text has not got, as the editor writes it. */
export const CASE_SECTION_HEADS: Record<"toSolve" | "solved", string> = { toSolve: "To solve — ", solved: "Solved — " };

/** A Case's text as its parts, as stored (caseSectionLines' reading). */
export function caseDocOf(rulesText: string | null | undefined): CaseDoc {
  if (!rulesText) return { eol: "\n", text: null, toSolve: null, solved: null, order: [] };
  const out: CaseDoc = { eol: eolOf(rulesText), text: null, toSolve: null, solved: null, order: [] };
  const text: DocLine[] = [];
  let open: DocLine[] = text;
  for (const line of docLinesOf(rulesText)) {
    const trimmed = line.text.trim();
    const key = out.toSolve === null && TO_SOLVE.test(trimmed) ? "toSolve" : out.solved === null && SOLVED.test(trimmed) ? "solved" : null;
    if (key) {
      const head = HEAD_OF[key].exec(line.text)![1]!;
      const section: CaseDocSection = { head, lines: [{ text: line.text.slice(head.length), end: line.end }] };
      out[key] = section;
      out.order.push(key);
      open = section.lines;
    } else {
      open.push(line);
    }
  }
  out.text = linesOrNull(text);
  return out;
}

/** The parts back into the text, byte for byte. */
export function caseDocText(doc: CaseDoc): string {
  const lines: DocLine[] = [...(doc.text ?? [])];
  for (const key of doc.order) {
    const section = doc[key];
    if (!section) continue;
    const [first, ...rest] = section.lines;
    lines.push({ text: section.head + (first?.text ?? ""), end: first?.end ?? "" }, ...rest);
  }
  return joinDocLines(lines, doc.eol);
}

/** A Case section's text as its box shows it (its lines after the words). */
export function caseSectionText(section: CaseDocSection | null): string {
  return section ? docPartText(section.lines) : "";
}

/**
 * `rulesText` with each of its PARTS — the boxes of the Class / Case editor:
 * level 1's text and each level's (a Class), the Case's own text and its
 * two sections after their words (a Case; To solve without its solve
 * reminder) — passed through `part`, and every other line or words (the
 * reminders, a level line, a section's words) and every line end as it is. A part `part` returns unchanged keeps its lines byte for
 * byte. What the server's print typography reads a Class's or a Case's text
 * by (lib/validation/print-typography.ts): a save converts the parts it
 * changed, never the whole text.
 */
export function mapClassCaseParts(rulesText: string, sections: "levels" | "solve", part: (text: string) => string): string {
  const each = (lines: DocLine[] | null, eol: string): DocLine[] | null => {
    if (!lines) return lines;
    const text = docPartText(lines);
    const next = part(text);
    return next === text ? lines : (withDocPartText(lines, next, eol) ?? lines);
  };
  if (sections === "levels") {
    const doc = classDocOf(rulesText);
    return classDocText({ ...doc, first: each(doc.first, doc.eol), levels: doc.levels.map((level) => ({ ...level, text: each(level.text, doc.eol) })) });
  }
  const doc = caseDocOf(rulesText);
  const section = (s: CaseDocSection | null): CaseDocSection | null => (s ? { ...s, lines: each(s.lines, doc.eol) ?? s.lines } : null);
  // To solve's box is its text WITHOUT the solve reminder — the reminder is
  // a part of its own, as the Class reminder is (the #858 check, round 4):
  // ticking it off or on changes the reminder's words alone, never the
  // box's characters; the reminder passes as stored.
  const toSolve = (s: CaseDocSection | null): CaseDocSection | null => {
    if (!s) return null;
    const body = docPartText(s.lines);
    const box = hasSolveReminder(body) ? withSolveReminder(body, false) : body;
    const next = part(box);
    if (next === box) return s;
    return { ...s, lines: withDocPartText(s.lines, next + body.slice(box.length), doc.eol) ?? s.lines };
  };
  return caseDocText({ ...doc, text: each(doc.text, doc.eol), toSolve: toSolve(doc.toSolve), solved: section(doc.solved) });
}
