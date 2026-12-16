// ---------------------------------------------------------------------------
// A card text's ONE markup: `*…*` (TODO 6.x italic text, owner-approved
// 2026-12-10 — user feedback). A span SWITCHES the style of the words in it:
//
//   * in upright text (rules text, a name, a type line) they print ITALIC —
//     the rules face's real italic; the display face (Beleren Bold, which has
//     no italic master) SLANTED (lib/cards/styled-line.ts);
//   * in text that is already italic — reminder text in parentheses, an
//     ability word, the flavour, the nickname plate's italic name — they
//     print UPRIGHT (flavour's spans since layout v71, lib/cards/
//     flavor-markup.ts, are this same rule).
//
// THE GRAMMAR, ONE place (this module), every field:
//
//   A span is a balanced pair on ONE source line: a star with a non-space,
//   non-star character after it, the NEAREST star on the line with a
//   non-space, non-star character before it, and no star between them. It
//   can start or end inside a word ("Un*believ*able"). Every other star —
//   alone, an odd one out, "**", "2 * 3", a pair split by a line break — is
//   plain text, printed as typed.
//
//   Every field but FLAVOUR adds one condition: the span holds at least one
//   letter or digit (Unicode letters, decimal digits — `[\p{L}\p{Nd}]`), so
//   `*/*`, `X * Y`, `**` and `*—*` print as typed. A `{…}` symbol counts as
//   a letter (it is a word of the card) and its insides are never read: the
//   star of an owner's symbol (`{*ABC}`) is no delimiter, and a span round a
//   symbol keeps it a symbol. So does `~` (the card's name, drawn as words —
//   lib/cards/self-name.ts): `*~*` is a span. Its "space" is ONE explicit
//   class, MARKUP_SPACE_CLASS, read the same by the database (JS's `\s` and
//   a locale's `[[:space:]]` disagree — U+0085, the no-break spaces).
//   Flavour keeps v71's grammar exactly (no letter rule, no symbols, `\s` —
//   its lines draw none): no stored flavour moves.
//
//   Print typography's leading `* ` bullet (lib/validation/print-
//   typography.ts) never opens a span — a space follows its star.
//
// WHO READS IT. Behaviour NEVER sees a star of a span:
//
//   * the rules layout (lib/cards/rules-text.ts tokenizeRulesText) and the
//     display bands (lib/cards/styled-line.ts) read the spans;
//   * every plain-text surface — the card page's details, its meta
//     description and JSON-LD, search, deck lists, exports, the AI's reading
//     of a card, the profanity detector — reads stripTextMarkup's words;
//   * the NAME and the SUBTYPES never hold one where behaviour reads them:
//     their markup lives in DISPLAY TWINS (cards.title_markup,
//     cards.printed_subtypes and the same keys in back_face — migration
//     0219), each written only when it holds a span AND strips to the
//     behavioural column, drawn only while it still does (twinMarkup).
//
// The SQL twin (migration 0219's flag of the stored cards; TEXT_MARKUP_SQL
// below) is held to this grammar by tests/unit/cards/text-markup.test.ts.
// ---------------------------------------------------------------------------

/** Which grammar a field reads: flavour's (v71, no letter rule) or every
 *  other field's. */
export type MarkupField = "flavor" | "text";

/**
 * A star the renderers must print AS TYPED whatever the grammar says: a
 * card migration 0219 flagged (`frame_style.markup: "literal"`, every star
 * of its rules areas — withLiteralMarkup) and the stars of a NAME drawn into
 * rules text by `~` (lib/cards/self-name.ts) are swapped for this private-use
 * character by the renderers' first step. The grammar reads it as a plain
 * character (never a delimiter) and hands it back as `*` in every piece it
 * returns, so nothing downstream ever draws or measures it. Never stored.
 */
export const LITERAL_STAR = "";

/** A star outside `{…}` → LITERAL_STAR (a symbol's own star stays: it is
 *  never a delimiter). */
export function literalStars<T extends string | null | undefined>(text: T): T {
  if (!text || !text.includes("*")) return text;
  return text.replace(/\{[^}\n]+\}|\*/g, (m) => (m === "*" ? LITERAL_STAR : m)) as T;
}

/**
 * The grammar's spaces (every field but flavour), as a regex CLASS BODY both
 * JavaScript and PostgreSQL read character for character: JS's `\s` and
 * NEL (U+0085). Never `\s` or `[[:space:]]` there — the database's locale
 * counts NEL as a space and JS does not, and some locales leave the no-break
 * spaces out: a text one side read as a span and the other not (TS and SQL
 * would flag and draw two different cards). Only escapes both dialects read
 * (`\t \n \v \f \r`, `\uXXXX`, ranges); tests/unit/cards/text-markup.test.ts
 * holds it to its character set and the migration to its spelling.
 */
export const MARKUP_SPACE_CLASS =
  "\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff";

/** Flavour's span (v71 — its own grammar, `\s` and all; untouched). */
const FLAVOR_SPAN = /\*([^\s*](?:[^*\n]*[^\s*])?)\*/g;
/** Every other field's: the same pair, holding a letter, a digit or `~`,
 *  its edges no space of MARKUP_SPACE_CLASS. Read on the line with each
 *  `{…}` masked (maskSymbols). */
const TEXT_SPAN = new RegExp(
  `\\*(?=[^*\\n]*[\\p{L}\\p{Nd}~])([^${MARKUP_SPACE_CLASS}*](?:[^*\\n]*[^${MARKUP_SPACE_CLASS}*])?)\\*`,
  "gu",
);
/** A `{…}` symbol on one line (the rules tokenizer's, per line). */
const SYMBOL = /\{[^}\n]+\}/g;

/** The line with each symbol's insides as letters (same length): its star
 *  is no delimiter, and the symbol counts as a letter. */
function maskSymbols(line: string): string {
  return line.includes("{") ? line.replace(SYMBOL, (m) => `{${"x".repeat(m.length - 2)}}`) : line;
}

const unescape = (s: string) => (s.includes(LITERAL_STAR) ? s.replaceAll(LITERAL_STAR, "*") : s);

/** One piece of a line: its text (a span's stars removed, LITERAL_STAR as
 *  `*`) and whether a span holds it. */
export type MarkupSegment = { text: string; styled: boolean };

/** The spans of one source line, as [start, end) of the raw line INCLUDING
 *  their two stars. */
function spansOf(line: string, field: MarkupField): Array<[number, number]> {
  if (!line.includes("*")) return [];
  const re = field === "flavor" ? FLAVOR_SPAN : TEXT_SPAN;
  const source = field === "flavor" ? line : maskSymbols(line);
  re.lastIndex = 0;
  const out: Array<[number, number]> = [];
  for (const m of source.matchAll(re)) {
    const at = m.index ?? 0;
    out.push([at, at + m[0].length]);
  }
  return out;
}

/** One source line as its pieces, in order. A line with no span is one
 *  unstyled piece (none if empty). */
export function markupSegments(line: string, field: MarkupField = "text"): MarkupSegment[] {
  const out: MarkupSegment[] = [];
  let cursor = 0;
  for (const [start, end] of spansOf(line, field)) {
    if (start > cursor) out.push({ text: unescape(line.slice(cursor, start)), styled: false });
    out.push({ text: unescape(line.slice(start + 1, end - 1)), styled: true });
    cursor = end;
  }
  if (cursor < line.length) out.push({ text: unescape(line.slice(cursor)), styled: false });
  return out;
}

/** A line's words as printed (its spans' stars dropped) with each
 *  character's style, and where each character sits in the RAW line. */
export type MarkupMask = { text: string; styled: boolean[]; rawIndex: number[] };

export function markupMask(line: string, field: MarkupField = "text"): MarkupMask {
  let text = "";
  const styled: boolean[] = [];
  const rawIndex: number[] = [];
  let cursor = 0;
  const plain = (from: number, to: number, on: boolean) => {
    for (let i = from; i < to; i += 1) {
      text += line[i] === LITERAL_STAR ? "*" : line[i];
      styled.push(on);
      rawIndex.push(i);
    }
  };
  for (const [start, end] of spansOf(line, field)) {
    plain(cursor, start, false);
    plain(start + 1, end - 1, true);
    cursor = end;
  }
  plain(cursor, line.length, false);
  return { text, styled, rawIndex };
}

/** Whether a text holds at least one span (any line). */
export function hasTextMarkup(text: string | null | undefined, field: MarkupField = "text"): boolean {
  if (!text || !text.includes("*")) return false;
  return text.split("\n").some((line) => spansOf(line, field).length > 0);
}

/** A text as plain words — each span's stars dropped, every other character
 *  kept (a LITERAL_STAR as `*`) — for every surface that prints or reads it
 *  without styles. The ONE strip helper. Never stored (but for a display
 *  twin's behavioural column, which is this of the twin). */
export function stripTextMarkup(text: string, field?: MarkupField): string;
export function stripTextMarkup(text: string | null | undefined, field?: MarkupField): string | null | undefined;
export function stripTextMarkup(text: string | null | undefined, field: MarkupField = "text"): string | null | undefined {
  if (!text || (!text.includes("*") && !text.includes(LITERAL_STAR))) return text;
  return text
    .split("\n")
    .map((line) => markupSegments(line, field).map((s) => s.text).join(""))
    .join("\n");
}

/** `stripTextMarkup` for a nullable value that should come back the same
 *  type (a row's column). */
export function plainText<T extends string | null | undefined>(text: T, field: MarkupField = "text"): T {
  return stripTextMarkup(text, field) as T;
}

// ---------------------------------------------------------------------------
// Display twins (cards.title_markup / printed_subtypes, back_face's keys).
// ---------------------------------------------------------------------------

/**
 * A display twin as it may be stored and drawn: the twin when it holds a
 * span AND its words are exactly the behavioural column's (`plain`, trimmed
 * both sides) — else null (no twin; the column draws as it is). A STALE twin
 * (the column renamed by anything that did not rewrite it) is therefore
 * never drawn and never saved.
 */
export function twinMarkup(twin: string | null | undefined, plain: string | null | undefined): string | null {
  // LITERAL_STAR is the renderers' escape, never stored: a twin holding one
  // strips to a `*` the database's CHECK (0219) cannot see as a star.
  if (!twin || twin.includes(LITERAL_STAR) || !hasTextMarkup(twin)) return null;
  return stripTextMarkup(twin).trim() === (plain ?? "").trim() ? twin.trim() : null;
}

/** A Name / Subtypes field as typed (stars and all) → what the save writes:
 *  the behavioural column (its words) and the twin (null without a span). */
export function splitTwin(typed: string): { plain: string; markup: string | null } {
  const plain = stripTextMarkup(typed);
  return { plain, markup: twinMarkup(typed, plain) };
}

// ---------------------------------------------------------------------------
// The SQL twin — migration 0219. A text holds a span when, line by line with
// every `{…}` masked to `{x}` (a letter), this regex finds one. Its spaces
// are MARKUP_SPACE_CLASS, the very characters the TS grammar reads (read on
// PostgreSQL over the whole BMP, 2026-12-11: the same 26). Its letters are
// the database's UTF-8 locale's `[[:alnum:]]` (plus `~`): PostgreSQL has no
// `\p{L}`, and the locale's class is the letters and decimal digits of ITS
// Unicode version. en_US.UTF-8 on the local stack, read over EVERY code
// point (2026-12-11): never a character `[\p{L}\p{Nd}]` leaves out, but it
// misses 16 BMP letters Unicode 16 (2024) added AND about 9,020 astral-plane
// code points JS counts as `\p{L}` / `\p{Nd}` (historic scripts, CJK
// extensions, mathematical letters). A span whose only letters are such is
// the one text the SQL reads differently: it is NOT flagged, so a stored
// card holding one would draw it italic on its next bake. None on a card
// (the dev database: 0).
// tests/unit/cards/text-markup.test.ts holds the two together and to the
// migration's text.
// ---------------------------------------------------------------------------

export const TEXT_MARKUP_SQL = {
  /** regexp_replace(<text>, symbol, '{x}', 'g') — every symbol a letter. */
  symbol: "\\{[^}\\n]+\\}",
  /** <masked text> ~ span. */
  span: `\\*(?=[^*\\n]*[[:alnum:]~])[^${MARKUP_SPACE_CLASS}*]([^*\\n]*[^${MARKUP_SPACE_CLASS}*])?\\*`,
} as const;

/** The Name / Upright / Italic buttons' and the shortcut's toggle on a text
 *  field's value (components/creator/markup-button.tsx). See toggleMarkup. */
export type MarkupToggle = { value: string; start: number; end: number };

/**
 * The I button (Ctrl/⌘ I) on `value` with [start, end) selected:
 *
 *   * nothing selected: `**` at the caret, the caret between;
 *   * otherwise the selected words SWITCH as one: every printed character
 *     the selection covers (a span's stars are not characters) becomes
 *     styled — or, when all of them already are ("pressed again on the same
 *     words"), unstyled — and each line is written back with the fewest
 *     stars: one pair round each styled run, a space at a run's edge left
 *     outside it (a pair lives on one line, so a selection across lines gets
 *     a pair on each). A symbol is never cut: a selection edge inside `{…}`
 *     takes the whole symbol.
 *
 * The selection afterwards covers the same words (inside the new stars), so
 * a second press undoes the first.
 */
/** A line's list mark: the "• " of a mode, or the "- " / "* " print
 *  typography turns into one. Never inside a span — the rules layout lays a
 *  mode out by its PLAIN bullet (lib/cards/rules-layout.ts isBulletRun: the
 *  12 px before it, its hanging indent), so the I button leaves it outside
 *  the stars, as it leaves a selection's edge spaces. */
const LIST_MARK = /^[•*-] /;

export function toggleMarkup(value: string, start: number, end: number, field: MarkupField = "text"): MarkupToggle {
  const from = Math.max(0, Math.min(start, end, value.length));
  const to = Math.min(value.length, Math.max(start, end, 0));
  if (from === to) return { value: `${value.slice(0, from)}**${value.slice(from)}`, start: from + 1, end: from + 1 };

  // Every line, with its offset in the value.
  const lines = value.split("\n");
  const offsets: number[] = [];
  let at = 0;
  for (const line of lines) {
    offsets.push(at);
    at += line.length + 1;
  }
  const masks = lines.map((line) => markupMask(line, field));
  // The printed characters the selection covers (a symbol whole), by line.
  const picked = masks.map((mask, li) => {
    const line = lines[li];
    const base = offsets[li];
    const symbols: Array<[number, number]> = [];
    for (const m of line.matchAll(SYMBOL)) symbols.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
    const out = new Set<number>();
    const marked = LIST_MARK.test(mask.text);
    mask.rawIndex.forEach((raw, i) => {
      if (i === 0 && marked) return;
      const sym = symbols.find(([s, e]) => raw >= s && raw < e);
      const [s, e] = sym ?? [raw, raw + 1];
      if (base + e > from && base + s < to && !/\s/.test(mask.text[i])) out.add(i);
    });
    return out;
  });
  const all = picked.flatMap((set, li) => [...set].map((i) => masks[li].styled[i]));
  if (all.length === 0) return { value, start: from, end: to };
  const style = !all.every(Boolean);

  // Each line written back; where each picked character lands.
  // (A toggled line's list mark is written unstyled, whatever it was.)
  const written = masks.map((mask, li) =>
    writeLine(
      mask.text,
      mask.styled.map((on, i) => (i === 0 && picked[li].size > 0 && LIST_MARK.test(mask.text) ? false : picked[li].has(i) ? style : on)),
    ),
  );
  let first = -1;
  let last = -1;
  let base = 0;
  written.forEach((line, li) => {
    for (const i of picked[li]) {
      const pos = base + line.starts[i];
      if (first < 0 || pos < first) first = pos;
      if (pos + 1 > last) last = pos + 1;
    }
    base += line.text.length + 1;
  });
  return { value: written.map((line) => line.text).join("\n"), start: first, end: last };
}

/** A line's printed characters with their styles, written as markup with the
 *  fewest stars (toggleMarkup's writer). */
export function writeStyled(text: string, styled: readonly boolean[]): string {
  return writeLine(text, styled).text;
}

/** The largest table restyleOnto aligns (the middle the two texts do not
 *  share). */
const RESTYLE_MAX_CELLS = 1_000_000;

/**
 * A one-line styled text's STYLE carried onto `words` — the same words
 * REWRITTEN (print typography: a quote curled, ` - ` or `--` set as one
 * dash, a word capitalised). Each character the rewrite kept keeps its
 * style; in a run of changed characters, the ones it put in take the
 * styles of the ones it removed, one for one (`'"` → `‘“`), the last
 * removed one's past them, and a pure insertion the style of the character
 * before it; letters are compared in one case, so a re-cased word keeps
 * each letter's style (`*WIZARD* a` → `*Wizard* A`). Written with
 * the fewest stars (writeStyled), so the result strips to `words` exactly —
 * null where it would not (a printed star of the words pairing with the new
 * ones), or the texts are more than one line or too long to align.
 *
 * Why: a display twin and its words converted separately go out of step
 * wherever a rule reads a word whole and a star splits it (`*Fire -* Ice`,
 * `'T*is*` — the twin's `‘`, the words' `’`), and a stale twin is dropped.
 * Converting the WORDS and carrying the style onto them never can
 * (lib/validation/print-typography.ts twinTypography). Pure.
 */
export function restyleOnto(styled: string, words: string): string | null {
  if (styled.includes("\n") || words.includes("\n")) return null;
  const { text, styled: flags } = markupMask(styled);
  const b = words;
  // Compared letter by letter in one case: a word print typography
  // re-cased (`WIZARD` → `Wizard`, `goblin` → `Goblin`) is the same
  // letters, each keeping its own style.
  const lower = (s: string) => Array.from(s.split(""), (ch) => (ch.toLowerCase().length === 1 ? ch.toLowerCase() : ch)).join("");
  const a = lower(text);
  const fold = lower(b);
  const out = new Array<boolean>(b.length).fill(false);
  const shorter = Math.min(a.length, b.length);
  let head = 0;
  while (head < shorter && a[head] === fold[head]) {
    out[head] = flags[head];
    head += 1;
  }
  let tail = 0;
  while (tail < shorter - head && a[a.length - 1 - tail] === fold[fold.length - 1 - tail]) {
    out[b.length - 1 - tail] = flags[a.length - 1 - tail];
    tail += 1;
  }
  const n = a.length - head - tail;
  const m = b.length - head - tail;
  if (m > 0) {
    if ((n + 1) * (m + 1) > RESTYLE_MAX_CELLS) return null;
    // Longest common subsequence of the middles, from their ends; one walk
    // keeps every shared character, a replaced one's removal before what
    // replaces it (lib/creator/selection-map.ts's walk).
    const width = m + 1;
    const lcs = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        lcs[i * width + j] =
          a[head + i] === fold[head + j] ? lcs[(i + 1) * width + j + 1] + 1 : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
      }
    }
    // A run of changed characters between two kept ones: the characters it
    // removed, in order, and how many it has put in. The n-th character put
    // in takes the style of the n-th removed (a curled quote the quote's, a
    // re-cased letter its letter's); past them, the last removed one's; a
    // pure insertion, the character before it.
    let i = 0;
    let j = 0;
    let removed: boolean[] = [];
    let putIn = 0;
    let before = head > 0 ? out[head - 1] : false;
    while (i < n || j < m) {
      if (i < n && j < m && a[head + i] === fold[head + j]) {
        out[head + j] = flags[head + i];
        before = out[head + j];
        removed = [];
        putIn = 0;
        i += 1;
        j += 1;
      } else if (i < n && (j >= m || lcs[(i + 1) * width + j] >= lcs[i * width + j + 1])) {
        removed.push(flags[head + i]);
        i += 1;
      } else {
        out[head + j] = putIn < removed.length ? removed[putIn] : removed.length > 0 ? removed[removed.length - 1] : before;
        before = out[head + j];
        putIn += 1;
        j += 1;
      }
    }
  }
  const written = writeStyled(b, out);
  return stripTextMarkup(written) === b ? written : null;
}

/** A line's printed characters written back with the fewest stars: one pair
 *  round each run of styled characters, the run's edge spaces left outside
 *  it. `starts[i]` = where character i lands. A printed `*` is written as it
 *  is (it may break a span it sits in: it prints, then, as typed). */
/** One character of the grammar's spaces (MARKUP_SPACE_CLASS — JS's `\s`
 *  and NEL): a span never opens or closes on one, so the writer leaves
 *  them outside its stars. */
const MARKUP_SPACE = new RegExp(`^[${MARKUP_SPACE_CLASS}]$`);
const isMarkupSpace = (ch: string) => MARKUP_SPACE.test(ch);

function writeLine(text: string, styled: readonly boolean[]): { text: string; starts: number[] } {
  let out = "";
  const starts: number[] = [];
  let i = 0;
  while (i < text.length) {
    if (!styled[i] || isMarkupSpace(text[i])) {
      starts.push(out.length);
      out += text[i];
      i += 1;
      continue;
    }
    // A styled run: up to the next unstyled character; spaces at its end
    // go back outside it.
    let j = i;
    while (j < text.length && (styled[j] || isMarkupSpace(text[j]))) j += 1;
    let k = j;
    while (k > i && isMarkupSpace(text[k - 1])) k -= 1;
    out += "*";
    for (let n = i; n < k; n += 1) {
      starts.push(out.length);
      out += text[n];
    }
    out += "*";
    i = k;
  }
  return { text: out, starts };
}

/** A rules-area text (rules, rows, a back's rules) or Types words as a
 *  plain surface says it: its spans' stars dropped — unless its card prints
 *  them as typed (`frame_style.markup: "literal"`, migration 0219), whose
 *  stars are the words it prints. */
export function plainRulesText<T extends string | null | undefined>(text: T, frameStyle?: unknown): T {
  if (!text) return text;
  if ((frameStyle as { markup?: unknown } | null | undefined)?.markup === "literal") return text;
  return stripTextMarkup(text) as T;
}
