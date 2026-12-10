// A double-faced card's planeswalker BACK — its ability rows, the data (TODO
// 5.13d, owner Q4). Pure: no form, no React
// (tests/unit/creator/back-walker-rows.test.ts).
//
// ONE source. A back face has no `face_content` (owner Q4: no schema change):
// its abilities are `back_face.rules_text`, one line a row — a loyalty cost
// and its text ("+1: Draw a card.") or a static line — exactly what both
// renderers parse (lib/cards/card-display.ts parseLoyaltyAbilities: every
// imported walker draws that way). The back's row editor is a VIEW of that
// one text, as the station frame's tier editor is of the front's
// (lib/creator/station-rows.ts): the rows are read from the text and every
// change is written back into it, so nothing beside the text can disagree
// with it, and every other way a text arrives (a type switch, a remix, a
// stored card) shows up as rows by itself.
//
// An EDIT never changes what its maker did not touch: nothing here writes on
// open, and a change to one row rewrites that row's LINE alone — every other
// line keeps its characters (a stored "−2:" stays "−2:", a line the parser
// reads as static stays as typed). A row whose text is empty writes an empty
// line, which no renderer draws and the save trims: a row just added draws
// nothing until it says something, as the front's editor saves no empty row.

import { parseLoyaltyAbilities } from "@/lib/cards/card-display";

export type BackWalkerRow = {
  /** The loyalty cost as typed ("+1", "−2", "X") — "" for a static line. */
  cost: string;
  /** The ability's text, one line. */
  text: string;
  /** The text's own line for this row — kept until the row is changed, so
   *  an untouched row is written back exactly as it stood. */
  line?: string;
};

/** The rows a back's rules text holds, as the editor shows them: one per
 *  line with any text, each carrying its line. */
export function backWalkerRowsOfText(rulesText: string | null | undefined): BackWalkerRow[] {
  return (rulesText ?? "")
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const [ability] = parseLoyaltyAbilities(line);
      return { cost: ability?.cost ?? "", text: ability?.text ?? line.trim(), line };
    });
}

/** One row's line: its own while untouched, else "cost: text" (a static
 *  row its text alone), and empty while it has no text. */
export function backWalkerRowLine(row: BackWalkerRow): string {
  if (row.line !== undefined) return row.line;
  const text = row.text.replace(/\r\n|\r|\n/g, " ");
  if (text.trim() === "") return "";
  const cost = row.cost.trim();
  return cost ? `${cost}: ${text}` : text;
}

/** The rules text of the editor's rows. */
export function composeBackWalkerText(rows: readonly BackWalkerRow[]): string {
  return rows.map(backWalkerRowLine).join("\n");
}

/** The rows with row `index` changed (its line dropped: it is written from
 *  its cost and text from now on). */
export function withBackWalkerRow(
  rows: readonly BackWalkerRow[],
  index: number,
  patch: Partial<Pick<BackWalkerRow, "cost" | "text">>,
): BackWalkerRow[] {
  return rows.map((row, at) => {
    if (at !== index) return row;
    const { line: _line, ...rest } = row;
    void _line;
    return { ...rest, ...patch, ...(patch.text !== undefined ? { text: patch.text.replace(/\r\n|\r|\n/g, " ") } : {}) };
  });
}

/** The abilities the back DRAWS from these rows — what the crowding note
 *  lays out: the text the renderers parse. */
export function backWalkerDrawnRows(rows: readonly BackWalkerRow[]) {
  return parseLoyaltyAbilities(composeBackWalkerText(rows));
}

/** The cost a NEW row starts with — the front editor's: "+1", then "−2",
 *  then none. */
export function nextBackWalkerCost(rows: readonly unknown[]): string {
  return rows.length === 0 ? "+1" : rows.length === 1 ? "-2" : "";
}

/** The rows a back's editor ADDS up to — the front's (Urza, Planeswalker is
 *  the printed extreme). A stored text with more lines shows them all. */
export const BACK_WALKER_MAX_ROWS = 6;
