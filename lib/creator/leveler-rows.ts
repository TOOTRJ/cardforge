// The leveler frame's LEVEL editor, its data (TODO 4.5e). Pure: no form, no
// React (tests/unit/creator/leveler-rows.test.ts).
//
// ONE source. A leveler's text is the form's `rules_text` in Scryfall's own
// shape (lib/cards/leveler.ts): the top band, then "LEVEL N1-N2", that
// level's P/T and its abilities, then "LEVEL N3+", its P/T and abilities.
// The editor is a VIEW of that one field: it shows the top band and the two
// levels the text holds and writes every change back into it — nothing is
// carried beside the text (owner decision 8a: no `face_content`), so every
// other path that sets the rules text (an import, an AI fill, a kind change
// away and back) shows up as rows by itself, and a card that leaves the
// frame shows the same text in the ordinary rules box.
//
// Exactly TWO levels (owner decision 9a): the second range starts at the
// first's end + 1, written so by the editor. The card's own power /
// toughness is the TOP band's (its base); each level's is in its row.
//
// An EDIT never changes what its maker did not touch: nothing here writes on
// open — the rows are read from the text, and the text is only rewritten by
// a change to a row. A text with no level lines shows two empty rows that
// are written only once the maker fills one in.

import { LEVELER_LEVELS, LEVELER_MAX_LEVEL, parseLevelerText, type LevelerLevel } from "@/lib/cards/leveler";

/** One level row as the editor shows it. */
export type LevelerEditorLevel = {
  /** The range's numbers as the text holds them. */
  from: number;
  to: number | null;
  /** What the first row's number boxes show — the maker's keystrokes,
   *  which may not be numbers yet (never written until they are). */
  fromInput: string;
  toInput: string;
  power: string;
  toughness: string;
  text: string;
};

export type LevelerEditorRows = {
  intro: string;
  levels: LevelerEditorLevel[];
  /** False while the text holds no level line and no level row was
   *  touched: then the rows are written as nothing. */
  levelsWritten: boolean;
};

/** A new leveler's first range (the commonest printed: Knight of
 *  Cliffhaven, Beastbreaker of Bala Ged — 1-3, then 4+). */
export const DEFAULT_FIRST_RANGE = { from: 1, to: 3 } as const;

const rowOf = (level: Pick<LevelerLevel, "from" | "to" | "power" | "toughness" | "text">): LevelerEditorLevel => ({
  from: level.from,
  to: level.to,
  fromInput: String(level.from),
  toInput: level.to === null ? "" : String(level.to),
  power: level.power,
  toughness: level.toughness,
  text: level.text,
});

/** The rows a rules text holds, as the editor shows them: always two
 *  levels (empty ones where the text holds fewer). */
export function levelerRowsOfText(rulesText: string | null | undefined): LevelerEditorRows {
  const parsed = parseLevelerText(rulesText);
  const levels = parsed.levels.map(rowOf);
  const first = levels[0] ?? rowOf({ ...DEFAULT_FIRST_RANGE, power: "", toughness: "", text: "" });
  const secondFrom = (first.to ?? first.from) + 1;
  const second = levels[1] ?? rowOf({ from: secondFrom, to: null, power: "", toughness: "", text: "" });
  return { intro: parsed.intro, levels: [first, second], levelsWritten: parsed.levels.length > 0 };
}

/** A level row's number input → the number, or null when it is not one
 *  (1 … LEVELER_MAX_LEVEL − 1 for the first row's end, so the second row
 *  starts on a level a card can print). */
export function levelNumberOf(input: string, max: number = LEVELER_MAX_LEVEL): number | null {
  if (!/^\d{1,2}$/.test(input)) return null;
  const n = Number(input);
  return n >= 1 && n <= max ? n : null;
}

/** The rows with the first range set to `from`–`to` and the second range
 *  starting right after it (owner decision 9a). `to` below `from` is
 *  `from` (a one-level range, "LEVEL 3-3", as a maker may mean). */
export function withFirstRange(rows: LevelerEditorRows, from: number, to: number): LevelerEditorRows {
  const end = Math.max(from, to);
  const [first, second] = rows.levels;
  return {
    ...rows,
    levelsWritten: true,
    levels: [
      { ...first!, from, to: end, fromInput: String(from), toInput: String(end) },
      { ...second!, from: end + 1, to: null, fromInput: String(end + 1), toInput: "" },
    ],
  };
}

/** A level's P/T line, or "" while either value is empty (an incomplete
 *  P/T is never written: "2/" would read as an ability). */
function ptLine(level: Pick<LevelerEditorLevel, "power" | "toughness">): string {
  const power = level.power.trim();
  const toughness = level.toughness.trim();
  return power !== "" && toughness !== "" ? `${power}/${toughness}` : "";
}

/** The rules text of the editor's rows AS TYPED — the top band and every
 *  level's abilities untrimmed, so a space or a new line typed at the end of
 *  a box survives the round trip through the form (the save keeps what the
 *  maker typed; nothing here tidies a stored text). */
export function composeLevelerText(rows: LevelerEditorRows): string {
  if (!rows.levelsWritten) return rows.intro;
  const parts: string[] = [];
  if (rows.intro !== "") parts.push(rows.intro);
  rows.levels.slice(0, LEVELER_LEVELS).forEach((level, i) => {
    const second = i === 1;
    // The second range starts after the first's end, whatever the text said.
    const from = second ? (rows.levels[0]!.to ?? rows.levels[0]!.from) + 1 : level.from;
    parts.push(second ? `LEVEL ${from}+` : `LEVEL ${from}-${level.to ?? from}`);
    const pt = ptLine(level);
    if (pt !== "") parts.push(pt);
    if (level.text !== "") parts.push(level.text);
  });
  return parts.join("\n");
}

/** Lines past the second level that read as a level line: kept in the
 *  second level's text as typed (parseLevelerText) — the editor says so. */
export function extraLevelLines(rulesText: string | null | undefined): string[] {
  const parsed = parseLevelerText(rulesText);
  const last = parsed.levels[LEVELER_LEVELS - 1];
  if (!last) return [];
  return last.text.split("\n").filter((line) => /^\s*level\s+\d{1,2}\s*(?:[-–—]\s*\d{1,2}|\+)\s*$/i.test(line));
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
