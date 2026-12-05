// The leveler frame's LEVEL editor, its data (TODO 4.5e). Pure: no form, no
// React (tests/unit/creator/leveler-rows.test.ts).
//
// ONE source. A leveler's text is the form's `rules_text` in Scryfall's own
// shape (lib/cards/leveler.ts): the top band, then "LEVEL N1-N2", that
// level's P/T and its abilities, then "LEVEL N3+", its P/T and abilities.
// The editor is a VIEW of that one field: it shows the top band and the two
// levels the text holds — read again from the text on every change, so a
// paste, a fill, an import or a reset shows up as rows by itself — and
// writes every change back into it. Nothing is carried beside the text
// (owner decision 8a: no `face_content`), and a card that leaves the frame
// shows the same text in the ordinary rules box.
//
// An EDIT never changes what its maker did not touch: nothing here writes on
// open, and a change rewrites ONLY its own part of the text
// (applyLevelerEdit, by line — lib/cards/leveler.ts levelerSpansOf): the top
// band, a level's P/T line, a level's abilities, or the first range. Every
// other line keeps its characters — its case, its spaces, its line end, the
// range lines a stored card holds (a "LEVEL 5+" after a "LEVEL 1-2", a
// third level's "LEVEL 3-5") included. The ranges show as the text holds
// them.
//
// Exactly TWO levels (owner decision 9a): the second range starts at the
// first's end + 1 — written so when the maker edits the first range, or
// when a card with no levels gets its first (a new card). The card's own
// power / toughness is the TOP band's (its base); each level's is in its
// row.

import {
  LEVELER_LEVELS,
  LEVELER_MAX_LEVEL,
  levelLineOf,
  levelerSpansOf,
  ptLineOf,
  type LevelerLine,
} from "@/lib/cards/leveler";

/** One level row as the editor shows it. */
export type LevelerEditorLevel = {
  /** The range as the text holds it (a new card's default where it holds
   *  none): `to` null for an "N+" level. */
  from: number;
  to: number | null;
  /** The P/T the text names ("" when none). */
  power: string;
  toughness: string;
  /** The level's abilities as the text holds them (its lines joined). */
  text: string;
  /** The text holds this level (its level line). */
  inText: boolean;
};

export type LevelerEditorRows = {
  /** The top band as the text holds it. */
  intro: string;
  /** Always two rows: the levels the text holds, then empty ones. */
  levels: [LevelerEditorLevel, LevelerEditorLevel];
};

/** A new leveler's first range (the commonest printed: Knight of
 *  Cliffhaven, Beastbreaker of Bala Ged — 1-3, then 4+). */
export const DEFAULT_FIRST_RANGE = { from: 1, to: 3 } as const;

const joined = (lines: readonly LevelerLine[], start: number, end: number) =>
  lines
    .slice(start, end)
    .map((line) => line.text)
    .join("\n");

/** The rows a rules text holds, as the editor shows them: always two
 *  levels (empty ones where the text holds fewer). */
export function levelerRowsOfText(rulesText: string | null | undefined): LevelerEditorRows {
  const { lines, introEnd, levels } = levelerSpansOf(rulesText);
  const read = levels.map((level): LevelerEditorLevel => {
    const pt = level.pt === null ? null : ptLineOf(lines[level.pt]!.text);
    return { from: level.from, to: level.to, power: pt?.power ?? "", toughness: pt?.toughness ?? "", text: joined(lines, level.bodyStart, level.bodyEnd), inText: true };
  });
  const first = read[0] ?? { ...DEFAULT_FIRST_RANGE, power: "", toughness: "", text: "", inText: false };
  const second = read[1] ?? { from: (first.to ?? first.from) + 1, to: null, power: "", toughness: "", text: "", inText: false };
  return { intro: joined(lines, 0, introEnd), levels: [first, second] };
}

/** One change the maker makes in the editor. */
export type LevelerEdit =
  | { part: "intro"; text: string }
  | { part: "abilities"; level: 0 | 1; text: string }
  | { part: "pt"; level: 0 | 1; power: string; toughness: string }
  | { part: "range"; from: number; to: number };

/** A level's P/T line, or "" while either value is empty (an incomplete
 *  P/T is never written: "2/" would read as an ability). */
function ptLine(power: string, toughness: string): string {
  return power.trim() !== "" && toughness.trim() !== "" ? `${power.trim()}/${toughness.trim()}` : "";
}

const textOf = (lines: readonly LevelerLine[]) => lines.map((line) => line.text + line.end).join("");

/** `lines` with [start, end) replaced by `text`'s lines — null removes them.
 *  The lines around keep their line ends; the new ones end in "\n", the last
 *  in what the last replaced line ended in. */
function splice(lines: readonly LevelerLine[], start: number, end: number, text: string | null): LevelerLine[] {
  const head = lines.slice(0, start);
  const tail = lines.slice(end);
  if (text === null) {
    if (tail.length === 0 && head.length > 0) head[head.length - 1] = { ...head[head.length - 1]!, end: "" };
    return [...head, ...tail];
  }
  const fresh = text.split("\n");
  const lastEnd = end > start ? lines[end - 1]!.end : tail.length > 0 ? "\n" : "";
  if (end === start && tail.length === 0 && head.length > 0) head[head.length - 1] = { ...head[head.length - 1]!, end: "\n" };
  return [...head, ...fresh.map((line, i) => ({ text: line, end: i === fresh.length - 1 ? lastEnd : "\n" })), ...tail];
}

/** A level's lines in Scryfall's shape: its level line, its P/T, its
 *  abilities (the empty ones left out). */
function levelBlock(range: string, power: string, toughness: string, abilities: string): string {
  return [range, ptLine(power, toughness), abilities].filter((line) => line !== "").join("\n");
}

/** A level row the text does not hold yet, with the edit applied. */
function editedRow(row: LevelerEditorLevel, edit: LevelerEdit): LevelerEditorLevel {
  if (edit.part === "pt") return { ...row, power: edit.power, toughness: edit.toughness };
  if (edit.part === "abilities") return { ...row, text: edit.text };
  return row;
}

/**
 * The rules text with ONE change made — only its own part rewritten (the
 * module's header): the top band's lines, a level's P/T line (inserted,
 * replaced, or removed while incomplete), a level's ability lines, or the
 * first range's line with the second's following it. A level the text does
 * not hold is ADDED: both levels in Scryfall's shape after the top band on
 * a card with none (the first at its range — DEFAULT_FIRST_RANGE until the
 * maker types one — the second right after it); the second after the first
 * on a card with one (a first "N+" becomes "N-N": a range must end before
 * the next one starts).
 */
export function applyLevelerEdit(rulesText: string | null | undefined, edit: LevelerEdit): string {
  const text = rulesText ?? "";
  const { lines, introEnd, levels } = levelerSpansOf(text);
  if (edit.part === "intro") {
    if (levels.length === 0) return edit.text;
    return textOf(splice(lines, 0, introEnd, edit.text === "" ? null : edit.text));
  }
  if (levels.length === 0) {
    // A card with no levels yet (a new card): both, after the top band.
    const rows = levelerRowsOfText(text);
    const first = edit.part === "range" ? { ...rows.levels[0], from: edit.from, to: Math.max(edit.from, edit.to) } : rows.levels[0];
    const [a, b] = [edit.part !== "range" && edit.level === 0 ? editedRow(first, edit) : first, edit.part !== "range" && edit.level === 1 ? editedRow(rows.levels[1], edit) : rows.levels[1]];
    const end = a.to ?? a.from;
    const block = [levelBlock(`LEVEL ${a.from}-${end}`, a.power, a.toughness, a.text), levelBlock(`LEVEL ${end + 1}+`, b.power, b.toughness, b.text)].join("\n");
    if (text.trim() === "") return block;
    return /(\r\n|\r|\n)$/.test(text) ? `${text}${block}` : `${text}\n${block}`;
  }
  if (edit.part === "range") {
    const end = Math.max(edit.from, edit.to);
    const out = lines.slice();
    out[levels[0]!.line] = { ...out[levels[0]!.line]!, text: `LEVEL ${edit.from}-${end}` };
    // The second range follows the first the maker changed (decision 9a).
    if (levels[1]) out[levels[1].line] = { ...out[levels[1].line]!, text: `LEVEL ${end + 1}+` };
    return textOf(out);
  }
  const level = levels[edit.level];
  if (!level) {
    // The second level, on a card whose text holds the first alone.
    const first = levels[0]!;
    const out = lines.slice();
    if (first.to === null) out[first.line] = { ...out[first.line]!, text: `LEVEL ${first.from}-${first.from}` };
    const row = editedRow(levelerRowsOfText(text).levels[1], edit);
    const end = first.to ?? first.from;
    return textOf(splice(out, out.length, out.length, levelBlock(`LEVEL ${end + 1}+`, row.power, row.toughness, row.text)));
  }
  if (edit.part === "pt") {
    const value = ptLine(edit.power, edit.toughness);
    if (level.pt !== null) return textOf(splice(lines, level.pt, level.pt + 1, value === "" ? null : value));
    return value === "" ? text : textOf(splice(lines, level.line + 1, level.line + 1, value));
  }
  return textOf(splice(lines, level.bodyStart, level.bodyEnd, edit.text === "" ? null : edit.text));
}

/** A level row's number input → the number, or null when it is not one
 *  (1 … LEVELER_MAX_LEVEL − 1 for the first row's end, so the second row
 *  starts on a level a card can print). */
export function levelNumberOf(input: string, max: number = LEVELER_MAX_LEVEL): number | null {
  if (!/^\d{1,2}$/.test(input)) return null;
  const n = Number(input);
  return n >= 1 && n <= max ? n : null;
}

/** Lines past the second level that read as a level line (the grammar's
 *  own test, levelLineOf): kept in the second level's text as typed — the
 *  editor says so. */
export function extraLevelLines(rulesText: string | null | undefined): string[] {
  const { lines, levels } = levelerSpansOf(rulesText);
  const last = levels[LEVELER_LEVELS - 1];
  if (!last) return [];
  return lines
    .slice(last.bodyStart, last.bodyEnd)
    .map((line) => line.text)
    .filter((line) => levelLineOf(line) !== null);
}

/** The editor's line under the first row when its numbers aren't valid. */
export const LEVEL_RANGE_NOTE = "A level is 1 to 98 — the second level starts right after the first one ends.";

/** The Level up line every printed leveler opens with (CR 702.87's reminder,
 *  Scryfall's oracle wording): what the editor's button adds. */
export function levelUpLine(cost: string = "{1}"): string {
  return `Level up ${cost} (${cost}: Put a level counter on this. Level up only as a sorcery.)`;
}

/** True when the top band holds a Level up ability. */
export function hasLevelUpLine(intro: string): boolean {
  return /(^|\n)\s*level up\b/i.test(intro);
}
