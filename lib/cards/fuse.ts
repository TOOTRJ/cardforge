// ---------------------------------------------------------------------------
// The fuse bar (TODO 4.7's fuse): a fuse split card prints its Fuse line
// ONCE, in the full-width bar under its two halves — "Fuse (You may cast one
// or both halves of this card from your hand.)" on every 2015-frame print
// (GK1 #45, CMR #456, DMC #174, MOC #343, TMC #35) — while Scryfall's Oracle
// text repeats it as the last line of EACH half.
//
// The rules text stays the one record. Nothing here is stored and no save
// changes a text: at RENDER time, on a frame whose profile has a fuse bar
// (FrameProfile.fuseBar — the `fuse` dress), both renderers hand the bar the
// card's Fuse line (fuseBarText: the first half's, else the second's, as
// typed — the keyword roman, a parenthesised reminder italic, as the rules
// layout sets every reminder) and draw each half's box without its Fuse
// lines (withFuseBarHalves). On every other frame the text draws as it
// always did — plain split prints the line in both boxes, as main did. A
// card whose halves hold no Fuse line draws an empty bar.
//
// Pure; no imports beyond the types the renderers hand it.
// ---------------------------------------------------------------------------

/** The Fuse line every print sets in the bar, word for word (CR 702.102;
 *  CMR #456), as rules text: the parentheses set the reminder italic. */
export const FUSE_LINE_TEXT = "Fuse (You may cast one or both halves of this card from your hand.)";

/** A paragraph that IS a Fuse line: the keyword alone, or the keyword and
 *  ONE parenthesised reminder, with an optional full stop — whitespace
 *  round it ignored, the keyword's case too ("fuse" alone on a line is the
 *  keyword). "Fuse" inside a sentence, or a line with more after the
 *  reminder, is not one. */
const FUSE_LINE = /^fuse(?:\s*\([^()\n]*\))?\.?$/i;

/** True when `paragraph` is a Fuse line (see FUSE_LINE). */
export function isFuseLine(paragraph: string): boolean {
  return FUSE_LINE.test(paragraph.trim());
}

/** The first Fuse line of a rules text (trimmed, as typed), or null. */
export function fuseLineOf(text: string | null | undefined): string | null {
  if (!text) return null;
  for (const line of text.split("\n")) if (isFuseLine(line)) return line.trim();
  return null;
}

/**
 * A rules text without its Fuse lines: every paragraph that is one removed,
 * a run of blank lines that leaves behind closed up, the ends trimmed. A
 * text that holds none is returned as it was (the very same string).
 */
export function withoutFuseLines<T extends string | null | undefined>(text: T): T {
  if (!text) return text;
  const lines = text.split("\n");
  const kept = lines.filter((line) => !isFuseLine(line));
  if (kept.length === lines.length) return text;
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() as T;
}

/** The bar's words: the first half's Fuse line, else the second half's, or
 *  null when neither half holds one (the bar draws empty). */
export function fuseBarText(frontRules: string | null | undefined, backRules: string | null | undefined): string | null {
  return fuseLineOf(frontRules) ?? fuseLineOf(backRules);
}

/** The text pieces of a card a fuse frame reads (CardPreviewData's). */
type FuseCard = {
  rulesText?: string | null;
  backFace?: ({ rules_text?: string | null } & object) | null;
};

/**
 * The card both renderers draw on a frame with a fuse bar (`fuseBar` on the
 * profile): each half's rules without its Fuse lines, which the bar prints
 * once (fuseBarText). Every other frame — and a card with no Fuse line —
 * the very same object.
 */
export function withFuseBarHalves<T extends FuseCard>(card: T, layout: { fuseBar?: unknown } | null | undefined): T {
  if (!layout?.fuseBar) return card;
  const rulesText = withoutFuseLines(card.rulesText);
  const back = card.backFace;
  const backRules = back ? withoutFuseLines(back.rules_text) : undefined;
  if (rulesText === card.rulesText && (!back || backRules === back.rules_text)) return card;
  return {
    ...card,
    rulesText,
    ...(back && backRules !== back.rules_text ? { backFace: { ...back, rules_text: backRules } } : {}),
  };
}

/** The bar's words for a card on a frame with a fuse bar, read from the
 *  text the card holds BEFORE its halves lose their Fuse lines; null on
 *  every other frame and where neither half holds one. */
export function cardFuseBarText(card: FuseCard, layout: { fuseBar?: unknown } | null | undefined): string | null {
  if (!layout?.fuseBar) return null;
  return fuseBarText(card.rulesText, card.backFace?.rules_text);
}
