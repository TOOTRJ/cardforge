import type { CardPreviewData } from "@/components/cards/card-preview";
import { buildTypeLineMarkup } from "@/lib/cards/card-display";
import { literalStars, twinMarkup } from "@/lib/cards/text-markup";
import type { CardBackFace, FaceContent, FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// Italic text (lib/cards/text-markup.ts) on the card both renderers draw.
//
//   withLiteralMarkup — a card migration 0219 flagged
//   (`frame_style.markup: "literal"`: stored before the markup with a span in
//   its rules areas or its Types words) keeps printing its stars as typed:
//   every star of those texts becomes LITERAL_STAR, which the grammar never
//   reads as a delimiter and hands back as `*`. Both renderers call it on the
//   card they are handed — ONE step, beside withSelfNames, before anything
//   reads a text — so every rules area (the rules, a walker's / saga's /
//   station's rows, a back's or second part's rules) and the type line are
//   covered at once, whatever layout draws them.
//
//   titleMarkupOf / backTitleMarkupOf / drawnTypeLine — what the title and
//   type bands draw: a display twin only while it still strips to its
//   behavioural column (twinMarkup — a stale twin is never drawn).
// ---------------------------------------------------------------------------

/** Whether a card's stars print as typed (migration 0219's flag). */
export function markupLiteral(frameStyle: Pick<FrameStyle, "markup"> | null | undefined): boolean {
  return frameStyle?.markup === "literal";
}

function faceContentLiteral(content: FaceContent | null | undefined): FaceContent | null | undefined {
  if (!content) return content;
  const next: FaceContent = { ...content };
  if (content.loyalty) next.loyalty = { abilities: content.loyalty.abilities.map((row) => ({ ...row, text: literalStars(row.text) })) };
  if (content.saga) next.saga = { ...content.saga, intro: literalStars(content.saga.intro), chapters: content.saga.chapters.map((row) => ({ ...row, text: literalStars(row.text) })) };
  if (content.station) next.station = { ...content.station, intro: literalStars(content.station.intro), tiers: content.station.tiers.map((row) => ({ ...row, text: literalStars(row.text) })) };
  return next;
}

/** The card a renderer draws, its stars as typed where migration 0219
 *  flagged it; the very same object for every other card. */
export function withLiteralMarkup<T extends CardPreviewData>(card: T): T {
  if (!markupLiteral(card.frameStyle)) return card;
  const back = card.backFace;
  return {
    ...card,
    rulesText: literalStars(card.rulesText),
    printedTypes: literalStars(card.printedTypes),
    faceContent: faceContentLiteral(card.faceContent),
    ...(back
      ? {
          backFace: {
            ...back,
            ...(back.rules_text !== undefined ? { rules_text: literalStars(back.rules_text) } : {}),
            ...(back.printed_types !== undefined ? { printed_types: literalStars(back.printed_types) } : {}),
          },
        }
      : {}),
  };
}

/** The front's name as the title band draws it: its styled twin while it
 *  strips to `title`, else null (the plain title). */
export function titleMarkupOf(card: Pick<CardPreviewData, "title" | "titleMarkup">): string | null {
  return twinMarkup(card.titleMarkup, card.title);
}

/** A second face's / back's name as drawn (its back_face twin). */
export function backTitleMarkupOf(back: Pick<CardBackFace, "title" | "title_markup"> | null | undefined): string | null {
  return back ? twinMarkup(back.title_markup, back.title) : null;
}

/** The front's type line as both renderers draw it (with its spans). */
export function drawnTypeLine(card: Pick<CardPreviewData, "supertype" | "cardType" | "subtypes" | "printedTypes" | "printedSubtypes">): string {
  return buildTypeLineMarkup({
    supertype: card.supertype,
    cardType: card.cardType,
    subtypes: card.subtypes,
    printedTypes: card.printedTypes,
    printedSubtypes: card.printedSubtypes,
  });
}

/** A second face's / back's type line as drawn. */
export function drawnBackTypeLine(back: Pick<CardBackFace, "supertype" | "card_type" | "subtypes" | "printed_types" | "printed_subtypes">): string {
  return buildTypeLineMarkup({
    supertype: back.supertype,
    cardType: back.card_type,
    subtypes: back.subtypes,
    printedTypes: back.printed_types,
    printedSubtypes: back.printed_subtypes,
  });
}
