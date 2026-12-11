// ---------------------------------------------------------------------------
// Shared rules-text tokenizer — the single source of truth for how a card's
// rules text is broken into renderable runs, consumed by BOTH the live preview
// (components/cards/card-preview.tsx) and the Satori bake (lib/render/
// card-image.tsx) so the editor and the exported PNG render identical text.
//
// It produces, per line (paragraph), an ordered list of items:
//   • word   — a single whitespace-delimited word, optionally italicized as
//              "reminder" (parenthetical) or "ability" (an ability word).
//   • mana   — an inline mana symbol (a mana-font class suffix like "g", "tap",
//              "2", "wu"), rendered with the Mana font in both renderers.
//
// Items carry a `tight` flag when they abut the previous item with no
// whitespace in the source — "{T}:" or "({G}" — so renderers can keep the
// glyph and its punctuation glued together (real cards never set "⊕ :").
// `groupTightRuns` folds an item stream into those unbreakable runs; both
// renderers lay a paragraph out as a flex-wrap row of runs.
//
// Authentic emphasis (matches real cards):
//   • reminder text in (parentheses) → italic. Mana symbols INSIDE the
//     parentheses still render as real pips ("({T}: Add {G}.)" is the most
//     common reminder on real cards).
//   • ability WORDS (Landfall, Raid…) at the start of an ability, before the
//     em dash → italic. NOT keyword abilities (Flying, Trample…), which are
//     normal weight on real cards.
// ---------------------------------------------------------------------------

import { tokenize, tokenSuffix } from "@/components/cards/mana-cost-glyphs";
import { LITERAL_STAR, markupMask } from "@/lib/cards/text-markup";

// MTG ability words, lowercased for matching: Scryfall's catalog/ability-words
// as of the committed fixture (tests/unit/cards/fixtures/scryfall-ability-
// words.json, fetched 2026-09-28 — TODO 1.13, layout v33), which a test holds
// this list to. Refresh the two together. Missing one simply means it won't be
// italicized — graceful, never wrong. Keyword abilities (Flying, Trample, …)
// are not ability words: they print at normal weight on real cards.
export const ABILITY_WORDS: ReadonlySet<string> = new Set<string>([
  "adamant",
  "addendum",
  "alliance",
  "battalion",
  "bloodrush",
  "celebration",
  "channel",
  "chroma",
  "cohort",
  "constellation",
  "converge",
  "corrupted",
  "council's dilemma",
  "coven",
  "covercast",
  "delirium",
  "descend",
  "disappear",
  "domain",
  "eerie",
  "eminence",
  "enrage",
  "fateful hour",
  "fathomless descent",
  "ferocious",
  "flurry",
  "formidable",
  "grandeur",
  "hellbent",
  "hero's reward",
  "heroic",
  "imprint",
  "infusion",
  "inspired",
  "join forces",
  "kinfall",
  "kinship",
  "landfall",
  "landship",
  "legacy",
  "lieutenant",
  "magecraft",
  "metalcraft",
  "morbid",
  "opus",
  "pack tactics",
  "paradox",
  "parley",
  "radiance",
  "raid",
  "rally",
  "renew",
  "repartee",
  "revolt",
  "secret council",
  "spell mastery",
  "start your engines!",
  "strive",
  "survival",
  "sweep",
  "tempting offer",
  "threshold",
  "underdog",
  "undergrowth",
  "valiant",
  "vivid",
  "void",
  "will of the council",
  "will of the planeswalkers",
]);

/** Whether the text before an ability's em dash is an ability word: one of
 *  the catalog's, in any case, with a typographic apostrophe read as the
 *  catalog's straight one ("Council’s dilemma") and a trailing number
 *  dropped ("Descend 4" and "Descend 8" print; the catalog lists "Descend"). */
export function isAbilityWord(prefix: string): boolean {
  const key = prefix.trim().toLowerCase().replace(/[‘’]/g, "'");
  return ABILITY_WORDS.has(key) || ABILITY_WORDS.has(key.replace(/\s+\d+$/, ""));
}

/** How a word is set: an ability word or reminder text inside the rules,
 *  flavor text (lib/cards/rules-layout.ts sets each flavor line as runs of
 *  "flavor" words), or a word a `*…*` span set italic in upright rules text
 *  ("markup", lib/cards/text-markup.ts — the same span inside reminder text
 *  or an ability word sets its words UPRIGHT: no emphasis). Every emphasis
 *  is italic, in both renderers. */
export type RulesEmphasis = "ability" | "reminder" | "flavor" | "markup";

export type RulesItem =
  | { t: "w"; v: string; em?: RulesEmphasis; tight?: boolean }
  | { t: "m"; suffix: string; tight?: boolean };

/** One paragraph (a single source line) as an ordered list of render items. An
 *  empty array represents a blank line — a paragraph break. */
export type RulesParagraph = RulesItem[];

// A mana token `{...}` or a reminder span `(...)`.
const SEGMENT = /(\{[^}]+\})|(\([^)]*\))/g;
// A mana token alone — used to re-scan INSIDE reminder spans.
const MANA_ONLY = /\{[^}]+\}/g;

/** The style a `*…*` span gives a word set `em` (text-markup.ts): italic in
 *  upright text, upright in italic text. */
function switched(em: RulesEmphasis | undefined, styled: boolean): RulesEmphasis | undefined {
  if (!styled) return em;
  return em ? undefined : "markup";
}

/** Where a piece of the line sits, and the line's span flags (null: the
 *  line has no span — every word exactly as before the markup). */
type At = { offset: number; styled: readonly boolean[] | null };

function pushWords(
  items: RulesItem[],
  text: string,
  em?: RulesEmphasis,
  tightFirst = false,
  at: At = { offset: 0, styled: null },
): void {
  // Only a word that really touches what came before is glued to it: a span
  // that opens with whitespace ("{B} equal", "(remix) deals") starts a new
  // run, whatever its caller saw before the span. Both renderers used to
  // draw "ⓑequal" and "(remix)deals" (layout v33).
  let first = !/^\s/.test(text);
  for (const m of text.matchAll(/\S+/g)) {
    const word = m[0];
    const start = at.offset + (m.index ?? 0);
    // A word a span starts or ends inside is pieces glued to each other,
    // each in its own style (the flavour's rule, rules-layout flavorRuns).
    const pieces: Array<{ v: string; styled: boolean }> = [];
    if (at.styled) {
      for (let i = 0; i < word.length; i += 1) {
        const on = Boolean(at.styled[start + i]);
        const last = pieces[pieces.length - 1];
        if (last && last.styled === on) last.v += word[i];
        else pieces.push({ v: word[i], styled: on });
      }
    } else {
      pieces.push({ v: word, styled: false });
    }
    pieces.forEach((piece, i) => {
      const style = switched(em, piece.styled);
      const item: RulesItem = style ? { t: "w", v: piece.v, em: style } : { t: "w", v: piece.v };
      if (i > 0 || (first && tightFirst)) item.tight = true;
      items.push(item);
    });
    first = false;
  }
}

function pushMana(items: RulesItem[], token: string, tight: boolean, at: At = { offset: 0, styled: null }): void {
  let first = true;
  let cursor = 0;
  for (const tk of tokenize(token)) {
    const suffix = tokenSuffix(tk);
    if (suffix) {
      const item: RulesItem = { t: "m", suffix };
      // Mark every glyph of a run: the first by source adjacency, the rest
      // because "{G}{G}" has no whitespace between the tokens.
      if (tight || !first) item.tight = true;
      items.push(item);
    } else if (tk.kind === "text") {
      // (A text token is trimmed: found again in the source for its place.)
      const i = Math.max(0, token.indexOf(tk.value, cursor));
      pushWords(items, tk.value, undefined, tight && first, { offset: at.offset + i, styled: at.styled });
      cursor = i + tk.value.length;
    }
    first = false;
  }
}

/** True when `source[index - 1]` exists and is not whitespace — the segment
 *  starting at `index` should stay glued to whatever came before it. */
function abutsPrevious(source: string, index: number): boolean {
  return index > 0 && !/\s/.test(source.charAt(index - 1));
}

/** Tokenize a span that may contain mana tokens, pushing word items with the
 *  given emphasis and mana items as real pips. */
function pushSpan(
  items: RulesItem[],
  span: string,
  em: RulesEmphasis | undefined,
  tightFirst: boolean,
  at: At = { offset: 0, styled: null },
): void {
  let cursor = 0;
  let firstSegment = true;
  const here = (i: number): At => ({ offset: at.offset + i, styled: at.styled });
  for (const m of span.matchAll(MANA_ONLY)) {
    const idx = m.index ?? 0;
    if (idx > cursor) {
      // Words between two pips glue to the one before them when they touch
      // it — "({T}: Add {G}.)" keeps "{T}:" together, as the trailing words
      // after the last pip always did (layout v33).
      pushWords(items, span.slice(cursor, idx), em, firstSegment ? tightFirst : abutsPrevious(span, cursor), here(cursor));
      firstSegment = false;
    }
    pushMana(
      items,
      m[0],
      firstSegment ? tightFirst : abutsPrevious(span, idx),
      here(idx),
    );
    firstSegment = false;
    cursor = idx + m[0].length;
  }
  if (cursor < span.length) {
    pushWords(
      items,
      span.slice(cursor),
      em,
      (firstSegment && tightFirst) || abutsPrevious(span, cursor),
      here(cursor),
    );
  }
}

/** Tokenize a card's rules text into per-paragraph render items. Pure + shared
 *  by both renderers. A `*…*` span (lib/cards/text-markup.ts) switches the
 *  style of its words — italic in upright text, upright in reminder text or
 *  an ability word — and its stars are never items; a line with no span
 *  gives exactly the items it always did. */
export function tokenizeRulesText(raw: string): RulesParagraph[] {
  const paragraphs: RulesParagraph[] = [];

  for (const source of raw.split(/\n/)) {
    const items: RulesItem[] = [];
    // The line as printed (its spans' stars dropped) and each character's
    // span flag — null for a line with none.
    const mask = source.includes("*") || source.includes(LITERAL_STAR) ? markupMask(source) : null;
    const line = mask ? mask.text : source;
    const styled = mask && mask.styled.some(Boolean) ? mask.styled : null;
    let rest = line;
    let base = 0;

    // Ability-word prefix: "<AbilityWord> —" at the very start → italic (the
    // ability word and its em dash). Guarded by the ABILITY_WORDS set so a
    // normal sentence containing an em dash isn't misdetected.
    const dash = rest.indexOf("—");
    if (dash > 0) {
      if (isAbilityWord(rest.slice(0, dash))) {
        pushWords(items, rest.slice(0, dash).trimEnd(), "ability", false, { offset: 0, styled });
        const style = switched("ability", Boolean(styled?.[dash]));
        items.push(style ? { t: "w", v: "—", em: style } : { t: "w", v: "—" });
        rest = rest.slice(dash + 1);
        base = dash + 1;
      }
    }

    let cursor = 0;
    for (const m of rest.matchAll(SEGMENT)) {
      const idx = m.index ?? 0;
      if (idx > cursor) {
        pushSpan(
          items,
          rest.slice(cursor, idx),
          undefined,
          abutsPrevious(rest, cursor) && items.length > 0,
          { offset: base + cursor, styled },
        );
      }
      if (m[1]) {
        pushMana(items, m[1], abutsPrevious(rest, idx) && items.length > 0, { offset: base + idx, styled });
      } else if (m[2]) {
        // Reminder span — italic words, but mana tokens inside still render
        // as pips (real cards print "({T}: Add {G}.)" with real symbols).
        pushSpan(
          items,
          m[2],
          "reminder",
          abutsPrevious(rest, idx) && items.length > 0,
          { offset: base + idx, styled },
        );
      }
      cursor = idx + m[0].length;
    }
    if (cursor < rest.length) {
      pushSpan(
        items,
        rest.slice(cursor),
        undefined,
        abutsPrevious(rest, cursor) && items.length > 0,
        { offset: base + cursor, styled },
      );
    }

    paragraphs.push(items);
  }

  return paragraphs;
}

/** Fold an item stream into unbreakable runs: a run is an item plus every
 *  following item marked `tight`. Renderers wrap between runs, never inside
 *  one — keeping "({T}:" or "{2}{U}" on one line like a printed card. */
export function groupTightRuns(items: RulesItem[]): RulesItem[][] {
  const runs: RulesItem[][] = [];
  for (const item of items) {
    if (item.tight && runs.length > 0) {
      runs[runs.length - 1].push(item);
    } else {
      runs.push([item]);
    }
  }
  return runs;
}

/** Tint key for an inline mana glyph: single-color pips tint to their color,
 *  phyrexian pips to their color's disc; everything else (generic numbers,
 *  tap/snow/energy) renders as a neutral colorless gem — matching the
 *  cost-pip behavior. Hybrid pips are handled separately (split disc). */
export function inlineManaTintKey(suffix: string): string {
  if (/^[wubrgc]$/.test(suffix)) return suffix;
  if (/^[wubrgc]p$/.test(suffix)) return suffix.charAt(0);
  return "c";
}

/** A hybrid/twobrid suffix ("wu", "2g", "wup") split into its two halves for
 *  the divided gem disc, or null when the suffix isn't hybrid. */
export function hybridHalves(
  suffix: string,
): { top: string; bottom: string } | null {
  const m = /^([wubrg2c])([wubrg])p?$/.exec(suffix);
  if (!m || m[1] === m[2]) return null;
  return { top: m[1], bottom: m[2] };
}
