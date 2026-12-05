// ---------------------------------------------------------------------------
// The PROTOTYPE frame's text (TODO 4.7, the frame roadmap's block 20; owner
// decisions 2026-12-04) — The Brothers' War's prototype creatures (BRO 2022,
// MH3 2024). Pure and isomorphic: the text grammar and the measured
// constants. No renderer, scan or master is read here.
//
// DATA (owner decision 2: the text is the record). A prototype card is the
// ARTIFACT frame's card — its own cost, power and toughness are the card's
// (`cost`, `power`, `toughness`: what deck stats, search and mana value read,
// CR 719.4) — and its PROTOTYPE is ONE line of the one `rules_text`, in
// Scryfall's own oracle shape, so an import needs no rewrite and nothing is
// stored beside the text (no `back_face`, no `face_content`, no migration):
//
//     Prototype {1}{W} — 2/2 (You may cast this spell with different mana
//     cost, color, and size. It keeps its abilities and types.)
//     Vigilance
//     …
//
// The FIRST line of the shape "Prototype {cost} — P/T" (any case; the dash
// a hyphen, an en or an em dash; an optional reminder in parentheses to the
// line's end) is the band's: the frame draws its word and reminder as the
// band's text, its cost as discs in the band's cost box and its P/T on the
// band's plate. Every OTHER line is the box's, in order, byte for byte.
// Scryfall gives a prototype card no `card_faces` (0 of 49 printings): the
// line is the only record of its cost and P/T.
//
// The card's COLOUR is the band's (owner decision 3): the prototype cost's
// colour (prototypeBandColors) — the frame's colour key, Scryfall's colour
// identity and Commander's (CR 903.4 / 903.4e). The card's own frame is
// always the artifact frame.
// ---------------------------------------------------------------------------

// (No runtime import: lib/cards/template-layout.ts reads PROTOTYPE, and
// part-color → anatomy → template-layout would make the import a cycle.)
import type { ColorIdentity } from "@/types/card";

/** Print's reminder, word for word (CR 702.160a's; every paper printing). */
export const PROTOTYPE_REMINDER =
  "(You may cast this spell with different mana cost, color, and size. It keeps its abilities and types.)";

/** The line: "Prototype", a cost of one or more symbols, a dash, a P/T and
 *  an optional reminder. The value characters are a P/T's (digits, X, *,
 *  +, −). */
const PROTOTYPE_LINE = /^(\s*)(prototype)(\s+)((?:\{[^{}]+\})+)(\s*)([-–—])(\s*)([0-9X*+\-−]{1,4})(\s*\/\s*)([0-9X*+\-−]{1,4})(?:(\s+)(\(.*\)))?(\s*)$/i;

/** A P/T value the line reads (the line's own grammar): digits, X, *, +,
 *  − — one to four of them. Anything else never makes a line. */
export const PROTOTYPE_PT_VALUE = /^[0-9X*+\-−]{1,4}$/i;

export type PrototypeLine = {
  /** The word as typed ("Prototype"). */
  word: string;
  /** The prototype's mana cost ("{1}{W}"). */
  cost: string;
  power: string;
  toughness: string;
  /** The reminder with its parentheses, or "" when the line has none. */
  reminder: string;
};

/** A rules text's lines, each with the line end that follows it ("" for the
 *  last): `lines.map((l) => l.text + l.end).join("")` is the text, byte for
 *  byte. Lines end at "\n", "\r\n" or a lone "\r". */
export type PrototypeTextLine = { text: string; end: string };

/** `text` as its lines and their line ends. */
export function prototypeLinesOf(text: string): PrototypeTextLine[] {
  const out: PrototypeTextLine[] = [];
  const ends = /\r\n|\r|\n/g;
  let at = 0;
  for (let match = ends.exec(text); match; match = ends.exec(text)) {
    out.push({ text: text.slice(at, match.index), end: match[0] });
    at = match.index + match[0].length;
  }
  out.push({ text: text.slice(at), end: "" });
  return out;
}

/** A line's prototype, or null when the line is no Prototype line. */
export function prototypeLineOf(line: string): PrototypeLine | null {
  const m = PROTOTYPE_LINE.exec(line);
  if (!m) return null;
  return { word: m[2]!, cost: m[4]!, power: m[8]!.toUpperCase(), toughness: m[10]!.toUpperCase(), reminder: m[12] ?? "" };
}

/** Where a rules text's prototype sits: its line's index (null when the
 *  text holds none) and the line itself. */
export type PrototypeSpans = {
  lines: PrototypeTextLine[];
  /** The index of the Prototype line, or null. */
  at: number | null;
  line: PrototypeLine | null;
};

/** The text's lines and the FIRST Prototype line among them. */
export function prototypeSpansOf(rulesText: string | null | undefined): PrototypeSpans {
  const lines = prototypeLinesOf(rulesText ?? "");
  for (let i = 0; i < lines.length; i += 1) {
    const line = prototypeLineOf(lines[i]!.text);
    if (line) return { lines, at: i, line };
  }
  return { lines, at: null, line: null };
}

/** The text without its Prototype line — the box's text — every other line
 *  and line end as it is (the line's own end goes with it; a last line's
 *  END is taken from the line before, so no line end is left trailing). */
export function prototypeRestOf(spans: PrototypeSpans): string {
  const { lines, at } = spans;
  if (at === null) return lines.map((l) => l.text + l.end).join("");
  const kept = lines.filter((_, i) => i !== at);
  if (at === lines.length - 1 && kept.length > 0) kept[kept.length - 1] = { ...kept[kept.length - 1]!, end: "" };
  return kept.map((l) => l.text + l.end).join("");
}

export type PrototypeText = {
  /** The prototype (null when the text has no Prototype line). */
  prototype: PrototypeLine | null;
  /** Every other line: the box's text. */
  rest: string;
};

/** A rules text read as the band and the box (the grammar above). */
export function parsePrototypeText(rulesText: string | null | undefined): PrototypeText {
  const spans = prototypeSpansOf(rulesText);
  return { prototype: spans.line, rest: prototypeRestOf(spans) };
}

/** The band's TEXT: the line's word and its reminder ("Prototype (You may
 *  cast…)"), or the word alone (an Alchemy card prints no reminder). */
export function prototypeBandText(line: PrototypeLine): string {
  return line.reminder ? `${line.word} ${line.reminder}` : line.word;
}

/** A Prototype line in Scryfall's shape ("Prototype {1}{W} — 2/2 (…)"). */
export function serializePrototypeLine(line: Pick<PrototypeLine, "cost" | "power" | "toughness" | "reminder">): string {
  const pt = `${line.power.trim()}/${line.toughness.trim()}`;
  const head = `Prototype ${line.cost.trim()} — ${pt}`;
  return line.reminder ? `${head} ${line.reminder}` : head;
}

/**
 * `rulesText` with its BOX part (every line but the Prototype line) passed
 * through `rest`, and the Prototype line — its characters and its line end
 * — as it is. A part `rest` returns unchanged keeps its lines byte for byte.
 * What the server's print typography reads a prototype card's text by (lib/
 * validation/print-typography.ts): a save converts the part it changed,
 * never the Prototype line, which the creator writes in its canonical shape.
 */
export function mapPrototypeParts(rulesText: string, rest: (text: string) => string): string {
  const spans = prototypeSpansOf(rulesText);
  if (spans.at === null) return rest(rulesText);
  const { lines, at } = spans;
  const before = lines.slice(0, at);
  const after = lines.slice(at + 1);
  // A part is its lines joined WITHOUT their own line ends ("\n"), and a
  // rewritten part is split on any line end: a stored "\r\n" is never
  // handed to `rest` inside a line, nor doubled on the way back (each line
  // keeps its own end where the count holds — the leveler's and the Class /
  // Case parts' rule).
  const partOf = (part: PrototypeTextLine[]) => part.map((l) => l.text).join("\n");
  const mapPart = (part: PrototypeTextLine[]): PrototypeTextLine[] => {
    if (part.length === 0) return part;
    const text = partOf(part);
    const next = rest(text);
    if (next === text) return part;
    const fresh = next.split(/\r\n|\r|\n/);
    const lastEnd = part[part.length - 1]!.end;
    return fresh.map((line, i) => ({
      text: line,
      end: fresh.length === part.length ? part[i]!.end : i === fresh.length - 1 ? lastEnd : "\n",
    }));
  };
  return [...mapPart(before), lines[at]!, ...mapPart(after)].map((l) => l.text + l.end).join("");
}

/** True when the text holds a Prototype line. */
export function isPrototypeShaped(rulesText: string | null | undefined): boolean {
  return prototypeSpansOf(rulesText).line !== null;
}

/**
 * The band's colour, as the prototype cost says (owner decision 3 / 8): one
 * colour → that colour; two or more → gold (["multicolor"]: the frame draws
 * no two-colour band); none (a cost of generic mana alone, none printed) →
 * [] — the card keeps the colour its maker picked. Hybrid and Phyrexian
 * symbols name their colours (partColorFromCost's reading).
 */
export function prototypeBandColors(cost: string | null | undefined): ColorIdentity[] {
  const letters = new Set<string>();
  for (const [, inner] of (cost ?? "").matchAll(/\{([^{}]+)\}/g)) {
    for (const part of inner!.toUpperCase().split("/")) {
      const letter = part.trim();
      if (letter in BAND_COLOR) letters.add(letter);
    }
  }
  if (letters.size === 0) return [];
  if (letters.size > 1) return ["multicolor"];
  return [BAND_COLOR[[...letters][0]!]!];
}

/** A mana letter's colour (partColorFromCost's reading, lib/cards/
 *  part-color.ts: a hybrid {W/U} names both, a twobrid {2/W} and a
 *  Phyrexian {W/P} their one colour; generic, {X}, {C} and {S} none). */
const BAND_COLOR: Readonly<Record<string, ColorIdentity>> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };

// ---------------------------------------------------------------------------
// Measured constants (HD px, a 1500 × 2100 card) — 2026-12-04: the 42 plain
// printings of layout:prototype, Scryfall PNGs resampled to 1500 × 2100
// (design-backup/prototype/research, measurements.json). The band, its cost
// box and its plate are the master's pixels and the box piece's (Card
// Conjurer's pack: scripts/lib/prototype-2022.mjs CC_LAYOUT; a unit test
// holds the two together); only the text, the discs and the digits are
// laid out.
// ---------------------------------------------------------------------------

export const PROTOTYPE = {
  /** The band's edges: Card Conjurer's band (outline outer edges 1314 /
   *  1550, its drop shadow to 1557), within 3 px of print. */
  band: { x0: 100, y0: 1314, x1: 1400, y1: 1551 },
  /** The band's text box: M15's rules column (print's ink from 132) to
   *  short of the long cost box and the plate (print's first line ends at
   *  ≤ 1137 for a two- and a three-symbol box alike), the face's rows; the
   *  block centred (print: 1433 on 14 prints, the face's middle 1431.5). */
  text: { x0: 128, y0: 1332, x1: 1146, y1: 1534 },
  /** Print sets the band at 62 px (line pitch 60.5 on its three lines,
   *  every printing) — and the box under it at 62 px too, even a lone
   *  "Haste" (BRO #158), where an ordinary BRO creature takes M15's 76 px
   *  (owner decision 13). The ceiling of both ladders. */
  ceilingPx: 62,
  /** The box under the band: M15's rules column and bottom edge (1923.6),
   *  from under the band (print's first ink at 1571 on a full box, the
   *  block centred down to 1926). */
  box: { x0: 127.5, y0: 1566, x1: 1372.5, y1: 1923.6 },
  /** The prototype cost's discs: 60 px across (print's light faces read
   *  56–58 px, ours 2 px inside the disc), 66 px apart (a 6 px gap; print
   *  65–66.5), the row's right end at 1376 and its centre at 1368 (print:
   *  the last face ending 1373–1377, centred 1365–1368 — fitted on bakes
   *  against MH3 #120 and BRO #78 / #80 / #158 / #204). Disc, gap and the
   *  disc's top (1338) all EVEN (#863 round 3): whole px in the 750 px bake
   *  too — 59 / 7 drew half-px discs there, each a fraction off the
   *  preview's, and a five-symbol cost's left disc 3 px off (parity's
   *  `prototype.cost` region); the pitch is the same 66. */
  cost: { discPx: 60, gapPx: 6, rightPx: 1376, cyPx: 1368 },
  /** The cost box piece (prototypecost/<k>-<n>, scripts/lib/prototype-2022
   *  .mjs COST_PIECE): every length on one canvas. */
  costPiece: { x: 1000, y: 1320, width: 400, height: 104 },
  /** Each box's left edge (its alpha's) and the symbols it holds: Card
   *  Conjurer's short box (two — and one), its long box (three), and the
   *  long box's body run on 68 px a symbol (four, five; owner decision 7). */
  costBoxes: [
    { symbols: 2, x0: 1216 },
    { symbols: 3, x0: 1148 },
    { symbols: 4, x0: 1080 },
    { symbols: 5, x0: 1012 },
  ],
  /** The boxes' rows (their alpha's). */
  costBoxRows: { y0: 1325, y1: 1419 },
  /** The longest box's FILL on the discs' centre row: its border's inner
   *  edge, the widest of every key's (1021 on w u b r g, 1023 on gold `m`;
   *  prototypecost/<k>-5: past the dark border, the first column at 60 % of
   *  the fill's light — tests/unit/render/prototype-bake.test.tsx reads the
   *  masters). */
  costFillInnerPx: 1023,
  /** The air the first disc keeps from that edge: its shadow (the cost
   *  row's, 0.06 of a disc to the LEFT — 4.3 px on a large pip's 72) stays
   *  on the fill. */
  costFillAirPx: 5,
  /** The prototype P/T's value box: M15's (205 × 78) moved up onto the
   *  band's plate — the digits' ink centred on 1485–1486.5 on print (about
   *  444 px above the main P/T's 1930.5; the plates are 446.5 apart in Card
   *  Conjurer), white, the main P/T's size (ink 59–61 px tall on both). */
  ptTop: 1451,
  /** The plate's face on the digits' rows (Card Conjurer's plate, x 1165–
   *  1415 with its bevels): the main plate's face span. */
  ptInk: { x0: 1185, x1: 1395 },
} as const;

/** The drawn width (HD px) a cost box of `symbols` holds: that many plain
 *  discs and their gaps, and 2 px to spare. */
function costBoxHolds(symbols: number): number {
  const { discPx, gapPx } = PROTOTYPE.cost;
  return discPx * symbols + gapPx * (symbols - 1) + 2;
}

/** The cost box a prototype cost of drawn width `widthPx` (HD px) needs:
 *  the smallest of print's lengths whose discs hold it, else the longest. A
 *  cost of LARGE pips (hybrid, Phyrexian: wider discs) takes the next box
 *  up — the box follows the drawn width, never the count. */
export function prototypeCostBoxFor(widthPx: number): (typeof PROTOTYPE.costBoxes)[number] {
  for (const box of PROTOTYPE.costBoxes) {
    if (widthPx <= costBoxHolds(box.symbols)) return box;
  }
  return PROTOTYPE.costBoxes[PROTOTYPE.costBoxes.length - 1]!;
}

/** The widest drawn cost (HD px) print's longest box holds: its discs,
 *  ending at the row's right end, start on the box's fill — the first disc
 *  and its shadow right of the fill's inner edge (costFillInnerPx +
 *  costFillAirPx): 348 px, i.e. five symbols with up to two large pips
 *  (324 / 336 / 348). */
export const PROTOTYPE_COST_MAX_WIDTH_PX = PROTOTYPE.cost.rightPx - PROTOTYPE.costFillInnerPx - PROTOTYPE.costFillAirPx;

/** True when a cost of drawn width `widthPx` fits print's longest box: its
 *  first disc starts on the box's fill (PROTOTYPE_COST_MAX_WIDTH_PX). A
 *  wider one would run out of the box over the band's text — six symbols
 *  (390 px and up), five with three or more large pips (360 and up; five
 *  hybrids 384) — and is never saved on the frame (#863 rounds 3–4: the
 *  drawn width, never a count; the box CHOICE below the longest still asks
 *  for plain discs' room, prototypeCostBoxFor). */
export function prototypeCostFitsBox(widthPx: number): boolean {
  return widthPx <= PROTOTYPE_COST_MAX_WIDTH_PX;
}
