// ---------------------------------------------------------------------------
// The MUTATE frame's text (TODO 4.7's mutate; owner 2026-12-04, answers
// 1–13) — Ikoria's mutate creatures, the 2020 bordered design (IKO, C20,
// the Ikoria promos, PL22, DMC, MOC). Pure and isomorphic: the text grammar
// and the measured constants. No renderer, scan or master is read here.
//
// DATA. The text is the ONE `rules_text`, in Scryfall's own oracle shape —
// an import needs no rewrite and nothing is stored beside it (no
// `face_content`, no column, no migration):
//
//     Mutate {1}{G}{G} (If you cast this spell for its mutate cost, put it
//       over or under target non-Human creature you own. They mutate into
//       the creature on top plus all abilities from under it.)
//     Reach, trample
//     Whenever this creature mutates, destroy target artifact or …
//
// The frame draws the FIRST line in its see-through mutate band when that
// line is a mutate line (MUTATE_LINE: the word "Mutate", any case, then a
// cost of one or more {…} symbols, then — optionally — a reminder in
// parentheses) and every later line in the box below, both at ONE size
// (print's rule: band and box share a size on every printed card). Every
// printed mutate card opens so (34 of 34 cards, Scryfall 2026-12-04). A text
// whose first line is no mutate line leaves the band empty (owner answer
// 4): every line goes in the box, and the creator says why.
//
// The creator edits the line through a "Mutate cost" control and a
// reminder tick (owner answer 3): views of the first line that rewrite only
// its cost or its reminder (`withMutateCost`, `withMutateReminder`) — every
// other character of the text, line ends included, is kept byte for byte.
// ---------------------------------------------------------------------------

import { KEYWORD_REMINDERS } from "@/lib/cards/keyword-reminders";
import { RULES_SIZE_PX } from "@/lib/cards/typography";

/** The reminder text print sets after the cost (34 of 34 cards; CR
 *  702.140), brackets included — the keyword list's, the one source. */
export const MUTATE_REMINDER = `(${KEYWORD_REMINDERS.find((k) => k.name === "Mutate")!.reminder})`;

/** A mutate line: its word, its cost, its reminder (the parenthetical, if
 *  any) — each captured with the spaces around it so a rewrite keeps them. */
const MUTATE_LINE = /^(\s*)(mutate)(\s+)((?:\{[^{}\s]+\})+)(?:(\s+)(\([^()]*\)))?(\s*)$/i;

export type MutateLine = {
  /** The cost as typed ("{1}{G}{G}"). */
  cost: string;
  /** The parenthetical after the cost, brackets included, or null. */
  reminder: string | null;
};

/** The line's parts, or null when it is no mutate line. */
export function mutateLineOf(line: string): MutateLine | null {
  const match = MUTATE_LINE.exec(line);
  return match ? { cost: match[4]!, reminder: match[6] ?? null } : null;
}

/** The text's first line and the line end after it ("" when it is the only
 *  line); the rest starts after that end. Lines end at "\n", "\r\n" or a
 *  lone "\r". */
function firstLineOf(text: string): { line: string; end: string; rest: string } {
  const at = /\r\n|\r|\n/.exec(text);
  if (!at) return { line: text, end: "", rest: "" };
  return { line: text.slice(0, at.index), end: at[0], rest: text.slice(at.index + at[0].length) };
}

export type MutateText = {
  /** The band's line (the whole first line, as typed), or null. */
  band: string | null;
  /** Its parts, or null. */
  mutate: MutateLine | null;
  /** The box's text: every line after the mutate line, or the whole text
   *  when the first line is no mutate line. */
  box: string;
};

/** The ONE reading of a mutate card's text (the grammar above). */
export function splitMutateText(rulesText: string | null | undefined): MutateText {
  const text = rulesText ?? "";
  const { line, rest } = firstLineOf(text);
  const mutate = mutateLineOf(line);
  return mutate ? { band: line, mutate, box: rest } : { band: null, mutate: null, box: text };
}

/**
 * `rulesText` with its mutate line's cost set to `cost` — the "Mutate cost"
 * control. Only the cost's characters change. With no mutate line, a
 * non-empty cost opens the text with one (`Mutate <cost> <reminder>`, the
 * reminder as print sets it unless `reminder` is false), on its own line
 * before the text as it was; an empty cost removes the mutate line and its
 * line end, nothing else.
 */
export function withMutateCost(rulesText: string | null | undefined, cost: string, reminder = true): string {
  const text = rulesText ?? "";
  const { line, end, rest } = firstLineOf(text);
  const match = MUTATE_LINE.exec(line);
  const want = cost.trim();
  if (!match) {
    if (want === "") return text;
    const opened = `Mutate ${want}${reminder ? ` ${MUTATE_REMINDER}` : ""}`;
    return text === "" ? opened : `${opened}\n${text}`;
  }
  if (want === "") return rest;
  const [, lead, word, gap, , rGap, rText, tail] = match;
  return `${lead}${word}${gap}${want}${rText ? `${rGap}${rText}` : ""}${tail}${end}${rest}`;
}

/** `rulesText` with its mutate line's reminder on (print's words, added only
 *  where the line has none — a reminder of the maker's own is kept) or off
 *  (the parenthetical and the space before it removed). No mutate line: the
 *  text as it is. */
export function withMutateReminder(rulesText: string | null | undefined, on: boolean): string {
  const text = rulesText ?? "";
  const { line, end, rest } = firstLineOf(text);
  const match = MUTATE_LINE.exec(line);
  if (!match) return text;
  const [, lead, word, gap, cost, , rText, tail] = match;
  if (on === Boolean(rText)) return text;
  return `${lead}${word}${gap}${cost}${on ? ` ${MUTATE_REMINDER}` : ""}${tail}${end}${rest}`;
}

/**
 * `rulesText` with each of its PARTS — the band's line and the box's text —
 * passed through `part`; the line end between them kept. A part `part`
 * returns unchanged keeps its characters. What the server's print
 * typography reads a mutate card's text by: an edit converts the part it
 * changed, never the other one.
 */
export function mapMutateParts(rulesText: string, part: (text: string) => string): string {
  const { line, end, rest } = firstLineOf(rulesText);
  if (!mutateLineOf(line)) return part(rulesText);
  return `${part(line)}${end}${part(rest)}`;
}

// ---------------------------------------------------------------------------
// Measured constants (HD px, a 1500 × 2100 card) — 2026-12-04: the 60 paper
// printings of the 2020 bordered design, Scryfall PNGs resampled to
// 1500 × 2100 (design-backup/mutate/research; scripts/lib/mutate-2020.mjs).
// The band, the separator and the box are the MASTER's pixels (fixed on
// every print whatever the text); only the text is laid out.
// ---------------------------------------------------------------------------

export const MUTATE = {
  /** The see-through band (the box's top rows) and the box under the
   *  separator: the master's rows (scripts/lib/mutate-2020.mjs). */
  band: { top: 1314, bottom: 1581 },
  box: { top: 1590, bottom: 1937 },
  /** Each part's text box, in M15's rules columns (ink 131–1373 on print).
   *  Print centres the band's four lines about 9 px below the band's middle
   *  (first baseline 1382, last 1562 on the prints' median, in the M15
   *  master's rows) and a short box text a few px below the paper's middle
   *  (Gemrazer's three lines 1711 / 1795 / 1855): the rects are centred
   *  there — 1456 and 1763 — the box's foot at M15's own (print's full-box
   *  ink ends by 1927). Fitted on the bake against IKO #155 / #37 / #114. */
  textRects: [
    { x0: 127.5, y0: 1324, x1: 1372.5, y1: 1588 },
    { x0: 127.5, y0: 1598, x1: 1372.5, y1: 1928 },
  ],
  /** ONE size for both parts, the largest rung that holds them both, capped
   *  at print's usual size (owner answer 6: pitch 60 px on most prints —
   *  56–63 in all — which is 61–62 px at the ladder's 0.98 em). */
  ceilingPx: RULES_SIZE_PX.mutate,
} as const;
