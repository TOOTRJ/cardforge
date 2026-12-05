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
// The editors' DOCUMENTS (TODO 4.5e, the #858 check) — the text AS STORED,
// part by part, so an EDIT rewrites only the part its maker changed: every
// other line keeps its characters ("{W}: level 2" stays lower-case, a
// "Level 0" stays 0, a blank line stays). `…DocOf` reads a text and
// `…DocText` writes it back byte for byte (line breaks as "\n"); the
// creator's editors (lib/creator/class-rows.ts) change one part at a time.
// ---------------------------------------------------------------------------

/** One level line and its lines, as stored. */
export type ClassDocLevel = {
  /** The level line as stored ("{2}{W}: Level 2"). */
  line: string;
  cost: string;
  /** The number the line holds — never its place. */
  level: number;
  /** Its lines as stored, joined; null when it has none. */
  text: string | null;
};
export type ClassDoc = {
  /** The reminder line as stored, or null. */
  reminder: string | null;
  /** Level 1's lines as stored, joined; null when it has none. */
  first: string | null;
  levels: ClassDocLevel[];
};

const joined = (lines: string[]): string | null => (lines.length === 0 ? null : lines.join("\n"));

/** A Class's text as its parts, as stored (the grammar above). */
export function classDocOf(rulesText: string | null | undefined): ClassDoc {
  if (!rulesText) return { reminder: null, first: null, levels: [] };
  const lines = rulesText.split(LINE_BREAK);
  const reminder = isClassReminderLine(lines[0]!) ? lines[0]! : null;
  const groups: { head: ClassDocLevel | null; lines: string[] }[] = [{ head: null, lines: [] }];
  for (const line of lines.slice(reminder === null ? 0 : 1)) {
    const match = groups.length < CLASS_MAX_LEVELS ? LEVEL_LINE.exec(line.trim()) : null;
    if (match) groups.push({ head: { line, cost: match[1] ?? "", level: Number(match[2]), text: null }, lines: [] });
    else groups[groups.length - 1]!.lines.push(line);
  }
  return {
    reminder,
    first: joined(groups[0]!.lines),
    levels: groups.slice(1).map((group) => ({ ...group.head!, text: joined(group.lines) })),
  };
}

/** The parts back into the text, byte for byte. */
export function classDocText(doc: ClassDoc): string {
  const out: string[] = [];
  if (doc.reminder !== null) out.push(doc.reminder);
  if (doc.first !== null) out.push(doc.first);
  for (const level of doc.levels) {
    out.push(level.line);
    if (level.text !== null) out.push(level.text);
  }
  return out.join("\n");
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
 *  the dash and one space, "To solve — ") and the rest. */
export type CaseDocSection = { head: string; body: string };
export type CaseDoc = {
  /** The Case's own lines as stored, joined; null when it has none. */
  text: string | null;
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
  if (!rulesText) return { text: null, toSolve: null, solved: null, order: [] };
  const sections = caseSectionLines(rulesText);
  const section = (key: "toSolve" | "solved"): CaseDocSection | null => {
    const lines = sections[key];
    if (lines === null) return null;
    const head = HEAD_OF[key].exec(lines[0]!)![1]!;
    return { head, body: [lines[0]!.slice(head.length), ...lines.slice(1)].join("\n") };
  };
  return { text: joined(sections.text ?? []), toSolve: section("toSolve"), solved: section("solved"), order: sections.order };
}

/** The parts back into the text, byte for byte. */
export function caseDocText(doc: CaseDoc): string {
  const out: string[] = [];
  if (doc.text !== null) out.push(doc.text);
  for (const key of doc.order) {
    const section = doc[key];
    if (section) out.push(`${section.head}${section.body}`);
  }
  return out.join("\n");
}
