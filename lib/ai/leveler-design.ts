// ---------------------------------------------------------------------------
// Levelers in the AI engine (TODO 4.5e, PR 2) — the pure half: what the
// designer is told, what the lint holds a designed leveler to, what the
// machine fix repairs, how a per-field fill of the rules text keeps the
// levels, and the guard a remix's renamed text passes. No model call, no
// React, no Supabase (tests/unit/ai/leveler-design.test.ts).
//
// THE PRINTED SHAPE (Scryfall `layout:leveler`, 2026-12-04: 26 cards, every
// creature one in the same shape — lib/cards/leveler.ts is the grammar):
//
//     Level up {cost} ({cost}: Put a level counter on this. Level up only as a sorcery.)
//     <anything else the card does at no level, rarely>
//     LEVEL N-M
//     P/T
//     <that level's abilities, none or more lines>
//     LEVEL M+1+
//     P/T
//     <that level's abilities>
//
//   • The Level up line opens every printed leveler (26 of 26); its cost is
//     {1} … {4} or a coloured cost ({1}{W}, {2}{U}, {R}, {W}{U}…).
//   • Exactly TWO levels (26 of 26): the first a range "LEVEL N-M" (N 1–5),
//     the second open-ended "LEVEL M+1+" — the second starts right after the
//     first ends on every card (owner decision 9a).
//   • Each level prints its power / toughness on the line under it (every
//     creature printing), rising with the levels; its abilities after it —
//     a level may have none (Caravan Escort's first).
//   • The card's own power / toughness is its base, with no level counters.
//
// The DESIGNER is told this shape only when it designs a leveler (the AI
// dialog's Leveler kind — layoutFrameBrief): every other design's prompt is
// what it always was. The lint's errors are the leveler kind's alone; a
// generated card lands on the leveler frame only when its text has the shape
// (the plan's fit refuses it otherwise, before anything is charged).
// ---------------------------------------------------------------------------

import {
  LEVELER_LEVELS,
  LEVELER_MAX_LEVEL,
  levelLineOf,
  levelerLinesOf,
  levelerSpansOf,
  parseLevelerText,
  ptLineOf,
  type LevelerLine,
} from "@/lib/cards/leveler";
import { levelUpLine } from "@/lib/creator/leveler-rows";

// ---------------------------------------------------------------------------
// What the designer is told
// ---------------------------------------------------------------------------

/** The leveler's shape, for the layout brief (layoutShapeRules). */
export const LEVELER_SHAPE_RULES = [
  'It is a LEVELER (a level-up creature, as Rise of the Eldrazi prints them): card_type "creature" with its power and toughness — its BASE, with no level counters.',
  `rules_text, top to bottom, one item per line: 1. the Level up line, word for word: "${levelUpLine("{2}")}" with the card's own level-up cost in place of {2} (print uses {1} to {4}, or a coloured cost such as {1}{W}); 2. exactly TWO levels, each its level line, then its power/toughness line, then its abilities, if any, one per line: "LEVEL N-M" (a range, N from 1 to 5) and then "LEVEL M+1+" (open-ended, starting right after the first range ends), for example "LEVEL 1-3", "3/3", "Flying", then "LEVEL 4+", "5/5", "Flying, vigilance".`,
  "Each level's power/toughness is a line of its own, like \"4/4\", and rises with the levels. A level may have no abilities of its own; the levels' abilities are short — under about 100 characters each. The card calls itself \"this creature\".",
].join(" ");

/** What the judge is told: the levels are not its to restyle. */
export const LEVELER_JUDGE_RULE =
  'A leveler keeps its level shape in rules_text: the Level up line first, then exactly two levels — "LEVEL N-M" and then "LEVEL M+1+" — each followed by its power/toughness line ("4/4") and then its abilities. Fix what the findings name and leave the rest of that shape exactly as it is.';

// ---------------------------------------------------------------------------
// Lint
// ---------------------------------------------------------------------------

/** True when the top band holds a Level up ability. */
const hasLevelUp = (intro: string) => /(^|\n)\s*level up\b/i.test(intro);

/**
 * What is wrong with a designed leveler's rules text against the printed
 * shape — each an ERROR of the leveler kind's lint (lib/ai/layout-design.ts
 * lintLayoutDesign): no Level up line; not exactly two LEVEL lines; a LEVEL
 * line with no power / toughness line; ranges that don't join up and rise.
 * [] when the text is in shape.
 */
export function levelerDesignProblems(rulesText: string | null | undefined): string[] {
  const text = rulesText ?? "";
  const spans = levelerSpansOf(text);
  const intro = spans.lines
    .slice(0, spans.introEnd)
    .map((line) => line.text)
    .join("\n");
  const problems: string[] = [];
  if (!hasLevelUp(intro)) {
    problems.push(`A leveler's text opens with its Level up line, word for word: "${levelUpLine("{2}")}" (its own cost in place of {2}).`);
  }
  const levelLines = levelerLinesOf(text).filter((line) => levelLineOf(line.text) !== null).length;
  if (levelLines !== LEVELER_LEVELS) {
    problems.push(`A leveler has exactly two LEVEL lines — "LEVEL N-M", then "LEVEL M+1+" — and this text has ${levelLines}.`);
  }
  const parsed = parseLevelerText(text);
  for (const level of spans.levels) {
    if (level.pt === null) problems.push(`"${spans.lines[level.line]!.text.trim()}" needs its power/toughness on the line under it ("4/4").`);
  }
  const [first, second] = parsed.levels;
  if (first && second) {
    if (first.to === null) problems.push(`The first level is a range: "LEVEL ${first.from}-${Math.max(first.from, second.from - 1)}", not "LEVEL ${first.from}+".`);
    else if (first.to < first.from) problems.push(`"LEVEL ${first.from}-${first.to}" runs down: a range rises ("LEVEL ${first.to}-${first.from}").`);
    if (second.to !== null) problems.push(`The second level is open-ended: "LEVEL ${second.from}+", not "LEVEL ${second.from}-${second.to}".`);
    const end = first.to ?? first.from;
    if (first.to !== null && first.to >= first.from && second.from !== end + 1) {
      problems.push(`The second level starts right after the first one ends: "LEVEL ${end + 1}+", not "LEVEL ${second.from}${second.to === null ? "+" : `-${second.to}`}".`);
    }
  }
  return problems;
}

/** True when a leveler's text is in the printed shape (no lint problem). */
export function isLevelerDesignShape(rulesText: string | null | undefined): boolean {
  return levelerDesignProblems(rulesText).length === 0;
}

// ---------------------------------------------------------------------------
// The machine fix — the last resort after the judge
// ---------------------------------------------------------------------------

/** A level line written another way: "Level 1-4:", "Levels 1 to 4",
 *  "LEVEL 5 or more", "Level 1-4 2/2" (its P/T on the same line). A range
 *  or an open end is what makes it one — a bare "Level 3" is not. A number
 *  is read whole or not at all: "Level 9 – 10 / X" is never "LEVEL 9-1" and
 *  a P/T of "0/X". */
const NEAR_LEVEL_LINE =
  /^\s*levels?\s+(\d{1,2})(?!\d)\s*(?:(?:-|–|—|to)\s*(\d{1,2})(?!\d)|(\+|\s+or\s+(?:more|higher)))\s*[:.]?\s*(?:([0-9X*+\-−]{1,4})\s*\/\s*([0-9X*+\-−]{1,4}))?\s*$/i;

/** The Level up line spelled another way ("level Up 2 (…)"): "Level up"
 *  as print sets it and a bare cost of one or two digits in braces; the
 *  rest of the line kept, its spaces too. A cost is read only right after
 *  "Level up" ("{2}{U}", or "2" standing alone — never the "10" of "100"),
 *  and the space before it goes only with it: "Level up — {2}" and "Level
 *  up (2)" keep theirs. */
const NEAR_LEVEL_UP = /^(\s*)level\s+up\b(?:\s*(\{[^}]*\}(?:\{[^}]*\})*|\d{1,2}(?!\w)))?/i;

/**
 * A leveler's text put into the printed spelling by machine: each level
 * line as print sets it ("LEVEL N-M" / "LEVEL N+", a hyphen, capitals —
 * "Level 1–4", "Levels 1 to 4" and a P/T on the level line's own row
 * included), each P/T line "P/T", the Level up line's "Level up {N}", and
 * the two levels' ranges joined up (the second starts right after the
 * first ends, the editor's rule — owner decision 9a). Never a level
 * invented, a line dropped or a number made up: a text with fewer than two
 * levels stays as short as it was, and then never lands on the frame.
 */
export function repairLevelerText(rulesText: string): string {
  const out: LevelerLine[] = [];
  for (const line of levelerLinesOf(rulesText)) {
    const near = NEAR_LEVEL_LINE.exec(line.text);
    const upTo = near && near[2] !== undefined ? Number(near[2]) : null;
    if (near && Number(near[1]) >= 1 && (upTo === null || upTo >= 1)) {
      const range = upTo !== null ? `LEVEL ${Number(near[1])}-${upTo}` : `LEVEL ${Number(near[1])}+`;
      if (near[4] !== undefined && near[5] !== undefined) {
        out.push({ text: range, end: "\n" });
        out.push({ text: `${near[4].toUpperCase()}/${near[5].toUpperCase()}`, end: line.end });
      } else {
        out.push({ text: range, end: line.end });
      }
      continue;
    }
    const pt = ptLineOf(line.text);
    if (pt) {
      out.push({ text: `${pt.power}/${pt.toughness}`, end: line.end });
      continue;
    }
    const up = NEAR_LEVEL_UP.exec(line.text);
    if (up) {
      const cost = up[2] === undefined ? "" : /^\d/.test(up[2]) ? ` {${Number(up[2])}}` : ` ${up[2]}`;
      out.push({ text: `${up[1]}Level up${cost}${line.text.slice(up[0].length)}`, end: line.end });
      continue;
    }
    out.push(line);
  }
  // The second range follows the first (the editor's rule): a first open
  // range closes on the line before the second; the second opens right
  // after the first's end.
  const respelled = out.map((line) => line.text + line.end).join("");
  const spans = levelerSpansOf(respelled);
  const [a, b] = spans.levels;
  if (!a || !b) return respelled;
  const lines = spans.lines.slice();
  let firstTo = a.to;
  if (firstTo === null && b.from > a.from) {
    firstTo = b.from - 1;
    lines[a.line] = { ...lines[a.line]!, text: `LEVEL ${a.from}-${firstTo}` };
  }
  // (Never past the last level a level line can name: "LEVEL 100+" would be
  // no level line at all, and the text would read differently each pass.)
  if (firstTo !== null && firstTo >= a.from && firstTo + 1 <= LEVELER_MAX_LEVEL) {
    lines[b.line] = { ...lines[b.line]!, text: `LEVEL ${firstTo + 1}+` };
  }
  return lines.map((line) => line.text + line.end).join("");
}

// ---------------------------------------------------------------------------
// The per-field fill of the rules text on a card on the leveler frame
// ---------------------------------------------------------------------------

/**
 * A card's levels as a fill of its rules text finds them (the card on the
 * leveler frame): NONE yet (the fill writes a whole leveler's text), its
 * TWO levels each with its P/T line under it (kept byte for byte, the rest
 * written round them), or a shape the fill won't guess at — one LEVEL line,
 * three or more, a LEVEL line with no P/T line — which is refused before
 * the AI is asked, with what to fix (levelerFillRefusal). Every LEVEL line
 * of the text counts, past the two the drawing reads.
 */
export type LevelerFillShape = { kind: "none" } | { kind: "two" } | { kind: "odd"; problem: string };

export function levelerFillShapeOf(current: string | null | undefined): LevelerFillShape {
  const text = current ?? "";
  const count = levelerLinesOf(text).filter((line) => levelLineOf(line.text) !== null).length;
  if (count === 0) return { kind: "none" };
  if (count === 1) return { kind: "odd", problem: "it has one LEVEL line, and a leveler has two." };
  if (count > LEVELER_LEVELS) return { kind: "odd", problem: `it has ${count} LEVEL lines, and a leveler has two.` };
  const spans = levelerSpansOf(text);
  const bare = spans.levels.find((level) => level.pt === null);
  if (bare) return { kind: "odd", problem: `"${spans.lines[bare.line]!.text.trim()}" has no power/toughness line under it.` };
  return { kind: "two" };
}

/** What a fill of the rules text says, before anything is asked or
 *  charged, when the card's levels are in a shape it won't guess at
 *  (levelerFillShapeOf); null when the fill can go ahead. */
export function levelerFillRefusal(current: string | null | undefined, others = false): string | null {
  const shape = levelerFillShapeOf(current);
  if (shape.kind !== "odd") return null;
  return `Fix this card's levels first: ${shape.problem} The AI keeps a leveler's LEVEL and power/toughness lines exactly as they are, so it won't guess at them. ${others ? "Nothing was applied and nothing was charged." : "Nothing was charged."}`;
}

/** The fill's prompt note for a card on the leveler frame: write the text in
 *  the leveler's shape — keeping the card's two levels (their ranges and
 *  power / toughness) where the text has them. */
export function levelerFillNote(current: string | null | undefined): string {
  const parsed = parseLevelerText(current);
  const shape = `${LEVELER_SHAPE_RULES} `;
  if (levelerFillShapeOf(current).kind !== "two") {
    return `${shape}This card is on the leveler frame: write the WHOLE rules_text in that shape.`;
  }
  const kept = parsed.levels
    .map((level) => `"LEVEL ${level.from}${level.to === null ? "+" : `-${level.to}`}"${level.power || level.toughness ? ` with ${level.power}/${level.toughness}` : ""}`)
    .join(" and ");
  return `${shape}This card is on the leveler frame and already has its two levels: ${kept}. Keep those level lines and power/toughness lines exactly; write the Level up line and each level's abilities.`;
}

/**
 * The rules text a fill SAVES into the form for a card on the leveler frame
 * (the designed text repaired by machine first, repairLevelerText):
 *   • the card's text holds its two levels, each with its P/T line → every
 *     LEVEL line and P/T line is KEPT byte for byte (and every line end),
 *     and the designed top band and each designed level's abilities are
 *     written into their places;
 *   • it holds no LEVEL line (a new card, a text the maker never levelled)
 *     → the designed text whole.
 * Null when the card's own levels are in a shape the fill won't guess at
 * (levelerFillShapeOf: one, three or more, a LEVEL line with no P/T — the
 * plan refuses those before the AI is asked, levelerFillRefusal), or when
 * the designed text is not a leveler's (fewer than two levels, or the
 * shape's errors): the fill is then refused, before anything is charged
 * (LevelerTextUnfitError) — never a plain text poured onto the frame's
 * bands, never a line of the card's levels rewritten or dropped.
 */
export function levelerFillText(current: string | null | undefined, designed: string): string | null {
  const shape = levelerFillShapeOf(current);
  if (shape.kind === "odd") return null;
  const repaired = repairLevelerText(designed);
  if (!isLevelerDesignShape(repaired)) return null;
  if (shape.kind === "none") return repaired;
  const had = levelerSpansOf(current ?? "");
  const got = levelerSpansOf(repaired);
  const part = (spans: typeof got, start: number, end: number) =>
    spans.lines
      .slice(start, end)
      .map((line) => line.text)
      .join("\n");
  const pieces: { start: number; end: number; text: string }[] = [
    { start: 0, end: had.introEnd, text: part(got, 0, got.introEnd) },
    ...had.levels.map((level, i) => ({ start: level.bodyStart, end: level.bodyEnd, text: part(got, got.levels[i]!.bodyStart, got.levels[i]!.bodyEnd) })),
  ];
  // Back to front, so each piece's lines are where the spans say.
  let lines = had.lines.slice();
  for (const piece of [...pieces].sort((x, y) => y.start - x.start)) {
    const fresh = piece.text === "" ? [] : piece.text.split("\n");
    const head = lines.slice(0, piece.start);
    const tail = lines.slice(piece.end);
    const lastEnd = piece.end > piece.start ? lines[piece.end - 1]!.end : tail.length > 0 ? "\n" : "";
    if (fresh.length === 0) {
      if (tail.length === 0 && head.length > 0) head[head.length - 1] = { ...head[head.length - 1]!, end: "" };
      lines = [...head, ...tail];
      continue;
    }
    if (piece.end === piece.start && tail.length === 0 && head.length > 0) head[head.length - 1] = { ...head[head.length - 1]!, end: "\n" };
    lines = [...head, ...fresh.map((text, i) => ({ text, end: i === fresh.length - 1 ? lastEnd : "\n" })), ...tail];
  }
  return lines.map((line) => line.text + line.end).join("");
}

/** What the fill dialog says when a fill of a leveler's rules text came
 *  back out of the leveler's shape — nothing was charged, nothing in the
 *  form moved. */
export function levelerTextUnfitMessage(others = false): string {
  return others
    ? "The AI couldn't write this leveler's levels, so nothing was applied and nothing was charged. Try again or write them yourself."
    : "The AI couldn't write this leveler's levels — nothing was charged. Try again or write them yourself.";
}

/** Thrown by designCardFill (lib/ai/card-fill.ts) when a leveler's rules
 *  text came back out of shape. createCardFillJob turns it into a refused
 *  plan: no job row, no step, no spend. */
export class LevelerTextUnfitError extends Error {
  readonly code = "LEVELER_TEXT_UNFIT" as const;
  /** `message`: the words when the card's own levels are the reason
   *  (levelerFillRefusal); the AI's answer is otherwise. */
  constructor(others = false, message?: string) {
    super(message ?? levelerTextUnfitMessage(others));
    this.name = "LevelerTextUnfitError";
  }
}

// ---------------------------------------------------------------------------
// The remix's renamed text
// ---------------------------------------------------------------------------

/** A line of a leveler's text that holds no name: a LEVEL line, a P/T line
 *  or a Level up line (lib/cards/leveler.ts' grammar). A remix's renaming
 *  leaves these lines as they are (applyRemixNames' `keepLine`): a card
 *  titled "3" never turns "3/3", "LEVEL 1-3" or "Level up {3}" into its new
 *  name. */
export function isLevelerStructureLine(line: string): boolean {
  return levelLineOf(line) !== null || ptLineOf(line) !== null || /^\s*level\s+up\b/i.test(line);
}

/** True when a remix's renamed text still has the source's levels: the
 *  same LEVEL lines, P/T lines and Level up lines (isLevelerStructureLine),
 *  character for character, in the same order. (The remix copies the rules
 *  and only swaps the card's names in them, never on those lines — the
 *  guard that a new name never made, unmade or rewrote one.) */
export function sameLevelerShape(before: string | null | undefined, after: string | null | undefined): boolean {
  const structure = (text: string | null | undefined) =>
    levelerLinesOf(text ?? "")
      .map((line) => line.text)
      .filter(isLevelerStructureLine);
  const a = structure(before);
  const b = structure(after);
  return a.length === b.length && a.every((line, i) => line === b[i]);
}
