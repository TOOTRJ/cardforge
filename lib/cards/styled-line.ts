// ---------------------------------------------------------------------------
// A ONE-LINE band's italic words (lib/cards/text-markup.ts): a card's name
// and type line — and the nickname plate's italic name — with `*…*` spans.
//
// The display face (Beleren Bold) has NO italic master, and a browser's
// synthetic oblique is its own (Satori draws `font-style: italic` on it
// upright — the showcase finish's old finding, types/card.ts). So a styled
// word on the display face is SLANTED explicitly: `skewX` by SLANT_DEG, one
// constant both renderers set, about its BASELINE (its letters keep their
// place there; above it they lean right by SLANT_TAN of their height). SLANT_TAN is 0.21 (≈ 11.86°) on purpose: Satori writes
// a transform's matrix to two decimals, so an angle whose tangent IS two
// decimals draws the same slant in the bake as in the browser.
//
// A band set in the BODY face (MPlantin: the 1993 / 1997 / 2003 type lines,
// the nickname plate's name) has a real italic: a styled word is set in it
// — or, on a band that is italic already (the plate), set roman.
//
// ONE layout, both renderers (the small-caps name's rule, lib/cards/
// small-caps.ts): the line is RUNS — a word, or the piece of one a span
// starts or ends inside — each in a box of an EXPLICIT width (its advances,
// as the fits measure a name), a word's gap as its left margin, so every run
// starts at the same x in Satori and in a browser whatever either engine
// makes of a box of its own. Inside its box each engine draws the run as it
// draws any line (kerned; a run's inner spaces as no-break spaces, so it is
// one kerned run in Satori too), so a display run's box is its KERNED
// advance (lib/cards/display-kern-metrics.ts — every pair of the face). A slanted run touching an upright one after it
// (a span inside a word) keeps SLANT_CORRECTION_EM between them, and a line
// that ENDS slanted carries the lean's reach (slantReachEm) as the row's
// right margin — so the box the fit measured is the box both renderers lay
// out, and the ellipsizing span never clips the lean.
//
// A line with no span is never drawn here: its band draws the plain string
// exactly as it always did (a card without markup bakes byte-identical).
// ---------------------------------------------------------------------------

import { displayTextWidthEm, type LineFaceId } from "@/lib/cards/display-metrics";
import { markupSegments, type MarkupSegment } from "@/lib/cards/text-markup";
import { TYPE_FACES } from "@/lib/cards/type-faces";
import { DISPLAY_KERNING, DISPLAY_KERN_UNITS_PER_EM } from "@/lib/cards/display-kern-metrics";

/** The slant's tangent: two decimals exactly (see the header). */
export const SLANT_TAN = 0.21;
/** The slant in degrees (≈ 11.86°). */
export const SLANT_DEG = (Math.atan(SLANT_TAN) * 180) / Math.PI;
/** The slant as both renderers set it, about the run's BASELINE: a run's
 *  box is the display face's line box (its hhea ascent + descent; lineGap
 *  0), so the baseline is the ascent's share of it down from the top — the
 *  letters keep their place on the baseline and lean right above it, their
 *  descenders left below it (lib/cards/type-faces.ts's display face). */
export const SLANT_STYLE = {
  transform: `skewX(-${SLANT_DEG}deg)`,
  transformOrigin: `50% ${((TYPE_FACES.display.ascentEm / (TYPE_FACES.display.ascentEm + TYPE_FACES.display.descentEm)) * 100).toFixed(3)}%`,
} as const;
/** The room a slanted run keeps before an upright run it touches: its
 *  lean at a lower-case letter's height (half an em). */
export const SLANT_CORRECTION_EM = SLANT_TAN * 0.5;

/** The face a band is set in, as the runs need it. */
export type StyledFace = {
  /** "display": styled = slanted; "body": styled = the other of roman and
   *  italic from the band's own (`italic`). */
  id: "display" | "body";
  /** hhea ascent, em: the tallest a letter reaches above the baseline the
   *  slant leans about — its reach past the run's end is SLANT_TAN of it. */
  ascentEm: number;
};

export type StyledRunOptions = {
  face: StyledFace;
  letterSpacingEm?: number;
  uppercase?: boolean;
  /** The band is italic already (the nickname plate): a styled body run is
   *  set roman. */
  italic?: boolean;
};

/** One run: its text as typed (a band's text-transform upper-cases it in
 *  both renderers), whether it is styled, the gap before it, its box. */
export type StyledRun = {
  text: string;
  styled: boolean;
  /** The body face: whether the run is set in MPlantin's italic. */
  italic: boolean;
  gapBeforeEm: number;
  widthEm: number;
};

export type StyledLine = {
  runs: StyledRun[];
  /** The row's right margin: the lean of a line that ends slanted. */
  endEm: number;
  /** The whole row, em: what a fit measures. */
  widthEm: number;
};

/** The pieces of a band's line with markup — null when it has no span (the
 *  band draws its plain string). `cut` is the text the band draws (its fit's:
 *  the whole line, or cut with a "…"), whose characters keep the styles of
 *  the line's (segmentsOfCut). */
export function bandSegments(markup: string | null | undefined, cut?: string): MarkupSegment[] | null {
  if (!markup) return null;
  const segments = markup.split("\n").flatMap((line) => markupSegments(line));
  if (!segments.some((s) => s.styled)) return null;
  return cut === undefined ? segments : segmentsOfCut(segments, cut);
}

/**
 * The styles of a line's characters on `cut` — the line as a fit draws it:
 * the whole line, or the "…" cut (truncateDisplayLine: a prefix of the
 * line, trailing spaces and separators dropped, then "…"). Each character of
 * the kept prefix keeps its style; the "…" takes the style of the character
 * before it. A `cut` that is no prefix of the line (never from a fit) is one
 * unstyled piece.
 */
export function segmentsOfCut(segments: readonly MarkupSegment[], cut: string): MarkupSegment[] {
  const text = segments.map((s) => s.text).join("");
  if (cut === text) return segments.slice();
  const ellipsis = cut.endsWith("…") && !text.endsWith("…") ? "…" : "";
  const kept = ellipsis ? cut.slice(0, -1) : cut;
  if (!text.startsWith(kept)) return [{ text: cut, styled: false }];
  const out: MarkupSegment[] = [];
  let left = kept.length;
  for (const s of segments) {
    if (left <= 0) break;
    const piece = s.text.slice(0, left);
    left -= piece.length;
    if (piece) out.push({ text: piece, styled: s.styled });
  }
  if (ellipsis) {
    const last = out[out.length - 1];
    if (last) last.text += ellipsis;
    else out.push({ text: ellipsis, styled: false });
  }
  return out;
}

const SPACE = /[ \u00a0\t]/;

let kerningTable: Map<string, Map<string, number>> | null = null;

/** The display face's kerning between two drawn characters, em (0 for a
 *  pair it does not kern) — every pair, tightening ones included
 *  (lib/cards/display-kern-metrics.ts, generated from the face). */
function displayKernEm(left: string, right: string): number {
  if (!kerningTable) {
    kerningTable = new Map();
    for (const [l, items] of Object.entries(DISPLAY_KERNING)) {
      const row = new Map<string, number>();
      for (const item of items.split(" ")) {
        const [r] = Array.from(item);
        row.set(r, Number(item.slice(r.length)));
      }
      kerningTable.set(l, row);
    }
  }
  return (kerningTable.get(left)?.get(right) ?? 0) / DISPLAY_KERN_UNITS_PER_EM;
}

/** A display run's kerning, em: every pair of touching characters (a
 *  space — drawn as a no-break space — kerns with neither neighbour; a
 *  combining mark rides on its letter). */
function runKerningEm(text: string): number {
  let em = 0;
  let prev: string | null = null;
  for (const ch of Array.from(text)) {
    if (/\p{M}/u.test(ch)) continue;
    if (SPACE.test(ch)) {
      prev = null;
      continue;
    }
    if (prev !== null) em += displayKernEm(prev, ch);
    prev = ch;
  }
  return em;
}

function metricsFace(face: StyledFace, italic: boolean): LineFaceId {
  if (face.id === "display") return "display";
  return italic ? "bodyItalic" : "body";
}

/** The runs of a styled line, their widths and the row's. A run is a
 *  maximal piece of ONE style: the spaces inside it stay in it (drawn as
 *  no-break spaces on the display face — displayLine's rule, so each engine
 *  draws the run kerned from its first glyph), a space where the style
 *  changes is the next run's gap. */
export function styledLine(segments: readonly MarkupSegment[], options: StyledRunOptions): StyledLine {
  const { face, letterSpacingEm = 0, uppercase = false, italic: bandItalic = false } = options;
  // Characters with their style, the line trimmed and every run of spaces
  // one space (displayLine's rule for a band's plain line).
  const chars: Array<{ ch: string; styled: boolean }> = [];
  for (const s of segments) for (const ch of Array.from(s.text)) chars.push({ ch, styled: s.styled });
  while (chars.length && SPACE.test(chars[0].ch)) chars.shift();
  while (chars.length && SPACE.test(chars[chars.length - 1].ch)) chars.pop();

  const drafts: Array<{ text: string; styled: boolean; spaced: boolean }> = [];
  let spaces = 0;
  for (const { ch, styled } of chars) {
    if (SPACE.test(ch)) {
      spaces += 1;
      continue;
    }
    const last = drafts[drafts.length - 1];
    if (last && last.styled === styled) last.text += spaces > 0 ? ` ${ch}` : ch;
    else drafts.push({ text: ch, styled, spaced: spaces > 0 });
    spaces = 0;
  }
  const runItalic = (styled: boolean) => (face.id === "body" ? bandItalic !== styled : false);
  const gapEm = (italicRun: boolean) =>
    displayTextWidthEm(" ", { letterSpacingEm, face: metricsFace(face, italicRun) });
  const runs: StyledRun[] = drafts.map((draft, i) => {
    const italic = runItalic(draft.styled);
    const before = drafts[i - 1];
    // A slanted run leans over an upright one it touches: its correction.
    // (Never before a mark that sits low — a comma, a full stop: the lean
    // is above it.)
    const correction =
      face.id === "display" && before && !draft.spaced && before.styled && !draft.styled && /^[\p{L}\p{N}]/u.test(draft.text)
        ? SLANT_CORRECTION_EM
        : 0;
    return {
      text: face.id === "display" ? draft.text.replaceAll(" ", "\u00a0") : draft.text,
      styled: draft.styled,
      italic,
      gapBeforeEm: (draft.spaced ? gapEm(runItalic(before?.styled ?? false)) : 0) + correction,
      // The run's box: its advances (and tracking) — and, on the display
      // face, its kerning, which each engine draws inside the box.
      widthEm:
        displayTextWidthEm(draft.text, { letterSpacingEm, uppercase, face: metricsFace(face, italic) }) +
        (face.id === "display" ? runKerningEm(uppercase ? draft.text.toUpperCase() : draft.text) : 0),
    };
  });
  const last = runs[runs.length - 1];
  const endEm = face.id === "display" && last?.styled ? SLANT_TAN * face.ascentEm : 0;
  const widthEm = runs.reduce((em, run) => em + run.gapBeforeEm + run.widthEm, 0) + endEm;
  return { runs, endEm, widthEm };
}

/** What a line's markup adds to its width, em: the slant's corrections and
 *  reach (the display face) or the italic / roman advances' difference (the
 *  body face) — styledLine's row less the same characters' unstyled row.
 *  Never negative (a fit only ever gets more conservative). */
export function styledExtraEm(segments: readonly MarkupSegment[], options: StyledRunOptions): number {
  const styled = styledLine(segments, options).widthEm;
  const plain = styledLine([{ text: segments.map((s) => s.text).join(""), styled: false }], options).widthEm;
  return Math.max(0, styled - plain);
}

/**
 * A fit's measure with a band line's markup counted: `measure` (the fit's
 * own — its headroom, its rounding, the kerning it allows for) of the plain
 * words, plus what the markup adds (styledExtraEm) on the same cut. The very
 * same function when the line has no span.
 */
export function withMarkupMeasure(
  measure: (s: string) => number,
  segments: readonly MarkupSegment[] | null | undefined,
  options: StyledRunOptions,
): (s: string) => number {
  if (!segments) return measure;
  return (s: string) => measure(s) + styledExtraEm(segmentsOfCut(segments, s), options);
}
