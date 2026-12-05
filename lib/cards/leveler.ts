// ---------------------------------------------------------------------------
// The LEVELER frame's text (TODO 4.5e) — Rise of the Eldrazi's level-up
// creatures, the 2015 design (DDP 2015 → LCC 2023). Pure and isomorphic: the
// text grammar and the measured constants. No renderer, scan or master is
// read here.
//
// DATA. A leveler is a creature whose text box is THREE bands: the TOP band
// (its Level up ability and anything else the card does at no level) and two
// LEVEL bands, each a level range ("LEVEL 1-4", "LEVEL 5+"), a power /
// toughness and the abilities the card has at that level. The top band's
// P/T is the card's OWN power / toughness (its base, with no level
// counters) — what deck stats, search and the AI read. The rest is the ONE
// `rules_text`, in Scryfall's own oracle shape — so an import needs no
// rewrite, and nothing is stored beside the text (owner 2026-12-04,
// decision 8a: no `face_content`, no migration):
//
//     <top band, any number of lines>
//     LEVEL N1-N2
//     P1/T1
//     <that level's abilities, one per line>
//     LEVEL N3+
//     P2/T2
//     <that level's abilities>
//
// A line opens a level when it is "LEVEL" (any case), a range "N-M" (a
// hyphen, an en or an em dash) or "N+", and nothing else (LEVEL_LINE): a
// "Level up {2}" line or a sentence that mentions levels never does. The
// first non-blank line after it is that level's P/T when it is one (PT_LINE:
// "LEVEL 1-2", "", "2/2" names its P/T); every later line belongs to the
// level until the next level line. Every line before the first level line
// is the top band.
//
// Exactly TWO levels (owner decision 9a: every printing, Card Conjurer and
// MSE): a third level line stays in the second level's text as typed —
// nothing is dropped, nothing is drawn as a fourth band (the editor says
// so). The second range starts at the first's end + 1 (all 26 cards); the
// editor writes it so, the drawing prints what the text says.
// ---------------------------------------------------------------------------

/** A card has two levels (CR 107.8's two forms: a range and an "N+"). */
export const LEVELER_LEVELS = 2;
/** The largest level a range prints: two digits fit the arrow. */
export const LEVELER_MAX_LEVEL = 99;

const LEVEL_LINE = /^\s*level\s+(\d{1,2})\s*(?:[-–—]\s*(\d{1,2})|\+)\s*$/i;
const PT_LINE = /^\s*([0-9X*+\-−]{1,4})\s*\/\s*([0-9X*+\-−]{1,4})\s*$/i;

export type LevelerLevel = {
  /** The first level of the range. */
  from: number;
  /** The last level of the range; null for an "N+" level. */
  to: number | null;
  /** The level's power / toughness as printed ("" when the text names none). */
  power: string;
  toughness: string;
  /** The level's abilities (its lines after the P/T). */
  text: string;
};

export type LevelerText = {
  /** The top band's text ("" when the card starts with a level). */
  intro: string;
  levels: LevelerLevel[];
};

/** A level line's range, or null when the line is no level line. */
export function levelLineOf(line: string): { from: number; to: number | null } | null {
  const match = LEVEL_LINE.exec(line);
  if (!match) return null;
  const from = Number(match[1]);
  const to = match[2] === undefined ? null : Number(match[2]);
  if (from < 1 || (to !== null && to < 1)) return null;
  return { from, to };
}

/** A P/T line's two values, or null. */
export function ptLineOf(line: string): { power: string; toughness: string } | null {
  const match = PT_LINE.exec(line);
  return match ? { power: match[1]!.toUpperCase(), toughness: match[2]!.toUpperCase() } : null;
}

/** "1-4" / "5+": the range a level's TEXT writes (Scryfall's hyphen). */
export function levelRangeText(level: Pick<LevelerLevel, "from" | "to">): string {
  return level.to === null ? `${level.from}+` : `${level.from}-${level.to}`;
}

/** "1–4" / "5+": the range a level's ARROW prints — an en dash, as print
 *  sets it (its "1–2" 80 px wide on CMA #40 where a hyphen's is 74). */
export function levelRangeLabel(level: Pick<LevelerLevel, "from" | "to">): string {
  return level.to === null ? `${level.from}+` : `${level.from}\u2013${level.to}`;
}

/** A rules text's lines, each with the line end that follows it ("" for the
 *  last): `lines.map((l) => l.text + l.end).join("")` is the text, byte for
 *  byte. Lines end at "\n", "\r\n" or a lone "\r". */
export type LevelerLine = { text: string; end: string };

/** Where each part of a leveler's text sits, by line (the grammar above):
 *  the top band is lines [0, introEnd); each level is its level line, its
 *  P/T line (null when it names none — the first non-blank line after the
 *  level line, blank lines before it skipped) and its abilities, lines
 *  [bodyStart, bodyEnd). What the editor rewrites part by part
 *  (lib/creator/leveler-rows.ts): a part the maker didn't touch keeps its
 *  characters. */
export type LevelerSpans = {
  lines: LevelerLine[];
  introEnd: number;
  levels: { line: number; from: number; to: number | null; pt: number | null; bodyStart: number; bodyEnd: number }[];
};

/** `text` as its lines and their line ends. */
export function levelerLinesOf(text: string): LevelerLine[] {
  const out: LevelerLine[] = [];
  const ends = /\r\n|\r|\n/g;
  let at = 0;
  for (let match = ends.exec(text); match; match = ends.exec(text)) {
    out.push({ text: text.slice(at, match.index), end: match[0] });
    at = match.index + match[0].length;
  }
  out.push({ text: text.slice(at), end: "" });
  return out;
}

/** The parts of a rules text, by line (LevelerSpans). More than
 *  LEVELER_LEVELS level lines: the extra lines are the last level's. */
export function levelerSpansOf(rulesText: string | null | undefined): LevelerSpans {
  const lines = levelerLinesOf(rulesText ?? "");
  const opens: { line: number; from: number; to: number | null }[] = [];
  for (let i = 0; i < lines.length && opens.length < LEVELER_LEVELS; i += 1) {
    const range = levelLineOf(lines[i]!.text);
    if (range) opens.push({ line: i, ...range });
  }
  return {
    lines,
    introEnd: opens[0]?.line ?? lines.length,
    levels: opens.map((open, k) => {
      const end = opens[k + 1]?.line ?? lines.length;
      let first = open.line + 1;
      while (first < end && lines[first]!.text.trim() === "") first += 1;
      const pt = first < end && ptLineOf(lines[first]!.text) ? first : null;
      return { ...open, pt, bodyStart: pt === null ? open.line + 1 : pt + 1, bodyEnd: end };
    }),
  };
}

/**
 * `rulesText` with each of its PARTS — the top band and each level's
 * abilities, the boxes of the leveler editor — passed through `part`, and
 * every other line (a level line, a P/T line) and every line end as it is.
 * A part's text is its lines joined by "\n", as the editor shows it; a part
 * `part` returns unchanged keeps its lines byte for byte. What the server's
 * print typography reads a leveler's text by (lib/validation/
 * print-typography.ts): a save converts the parts it changed, never the
 * whole text.
 */
export function mapLevelerParts(rulesText: string, part: (text: string) => string): string {
  const { lines, introEnd, levels } = levelerSpansOf(rulesText);
  const ranges = [[0, introEnd], ...levels.map((level) => [level.bodyStart, level.bodyEnd])].filter(([start, end]) => end! > start!) as [number, number][];
  const out: LevelerLine[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    out.push(...lines.slice(at, start));
    const before = lines.slice(start, end);
    const text = before.map((line) => line.text).join("\n");
    const next = part(text);
    if (next === text) out.push(...before);
    else {
      const fresh = next.split("\n");
      const lastEnd = before[before.length - 1]!.end;
      // Line for line where the count holds (each keeps its own line end);
      // else new lines ending in "\n", the last in the part's own end.
      out.push(
        ...fresh.map((line, i) => ({
          text: line,
          end: fresh.length === before.length ? before[i]!.end : i === fresh.length - 1 ? lastEnd : "\n",
        })),
      );
    }
    at = end;
  }
  out.push(...lines.slice(at));
  return out.map((line) => line.text + line.end).join("");
}

/**
 * Plain rules text → the top band and the levels (the grammar above). More
 * than LEVELER_LEVELS level lines: the extra lines stay in the last level's
 * text as typed. Lines end at "\n", "\r\n" or a lone "\r".
 */
export function parseLevelerText(rulesText: string | null | undefined): LevelerText {
  const { lines, introEnd, levels } = levelerSpansOf(rulesText);
  const part = (start: number, end: number) =>
    lines
      .slice(start, end)
      .map((line) => line.text)
      .join("\n")
      .trim();
  return {
    intro: part(0, introEnd),
    levels: levels.map((level) => {
      const pt = level.pt === null ? null : ptLineOf(lines[level.pt]!.text);
      return { from: level.from, to: level.to, power: pt?.power ?? "", toughness: pt?.toughness ?? "", text: part(level.bodyStart, level.bodyEnd) };
    }),
  };
}

/** The top band and the levels → canonical rules text (Scryfall's shape).
 *  A level with no P/T writes no P/T line. */
export function serializeLeveler(intro: string | null | undefined, levels: readonly LevelerLevel[]): string {
  const parts: string[] = [];
  if (intro?.trim()) parts.push(intro.trim());
  for (const level of levels) {
    parts.push(`LEVEL ${levelRangeText(level)}`);
    if (level.power.trim() !== "" || level.toughness.trim() !== "") parts.push(`${level.power.trim()}/${level.toughness.trim()}`);
    if (level.text.trim()) parts.push(level.text.trim());
  }
  return parts.join("\n");
}

/** True when the text holds the leveler's shape: two level lines. */
export function isLevelerShaped(rulesText: string | null | undefined): boolean {
  return parseLevelerText(rulesText).levels.length === LEVELER_LEVELS;
}

// ---------------------------------------------------------------------------
// Measured constants (HD px, a 1500 × 2100 card) — 2026-12-04: the 14
// black-bordered 2015-frame printings and MB2 #23, Scryfall PNGs resampled
// to 1500 × 2100 (design-backup/leveler/research, measurements.json).
// The bands, arrows and plates are the MASTER's pixels (Card Conjurer's
// 'Levelers' box; fixed on every print whatever the text, owner decision
// 3a); only the text and the values are laid out.
// ---------------------------------------------------------------------------

export const LEVELER = {
  /** The text box's own edges, top band to last: the pack's box, rows
   *  1314–1936 (the pinline the recipe draws beside it — cc-frames.mjs
   *  LEVELER_PINLINE_ROWS). */
  box: { top: 1314, bottom: 1937 },
  /** The bands' edges: print 1512 / 1714 (CC's box 1511.8 / 1716). */
  bandEdges: [1512, 1714],
  /** Each band's text box, inside its band: the right edge short of the
   *  plates (print's ink ends ≤ 1139, the plates start at 1165); the top
   *  band's left edge is M15's rules column (ink from 132), the level
   *  bands' past the arrows (ink from 310–313). The block is centred in its
   *  box; print sets it a few px below its band's middle (the top band's
   *  two reminder lines centred at 1423–1428 on 10 prints; the level bands'
   *  −10…+17 px about theirs), so the boxes start a little below each band's
   *  top edge. */
  textRects: [
    { x0: 128, y0: 1330, x1: 1152, y1: 1512 },
    { x0: 306, y0: 1520, x1: 1152, y1: 1714 },
    { x0: 306, y0: 1724, x1: 1152, y1: 1932 },
  ],
  /** The P/T value's box on each plate (M15's slot — 205 × 78 — moved onto
   *  the leveler's plates): the digits' ink centres on print 1416 / 1616 /
   *  1822 (about 60 px tall — M15's own size, 58 in the bake). */
  ptTops: [1382, 1582, 1788],
  /** The plate's face on the digits' rows (Card Conjurer's plate sheet). */
  ptInk: { x0: 1182, x1: 1384 },
  /** The LEVEL arrows' labels: "LEVEL" (cap height 19 px — Beleren Bold at
   *  28 px) over the range (44 px digits — 63 px), both centred on x 168;
   *  ink centres on print: LEVEL 1584 / 1799, the range 1630 / 1845. */
  label: { cx: 168, wordCy: [1584, 1799], rangeCy: [1630, 1845], wordPx: 28, rangePx: 63, rangeInk: { x0: 100, x1: 236 } },
  /** The rules size's ceiling: print sets the top band and the two LEVEL
   *  bands at 62–68 px (line pitch 60–67 on the band's two lines; owner
   *  decision 4a). */
  ceilingPx: 68,
} as const;
