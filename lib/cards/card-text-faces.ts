import { buildTypeLine, buildTypeLineMarkup, normalizeFrameTemplate, printsPowerToughness } from "@/lib/cards/card-display";
import { cardTypeHasRarity } from "@/lib/cards/emblem";
import { rowHasBakedBack } from "@/lib/cards/faces";
import { cardPageRulesMarkup, cardPageRulesText } from "@/lib/cards/page-rules-text";
import { markupLiteral } from "@/lib/cards/markup-card";
import { frontDrawsPowerToughness, secondFaceDrawsPowerToughness } from "@/lib/cards/pt-drawn";
import { backRulesTextWithSelfName } from "@/lib/cards/self-name";
import type { NicknamePlateStyle, NicknameSlot } from "@/lib/cards/nickname";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { templatePaintsSecondFace } from "@/lib/creator/card-kinds";
import { secondPartWordsOfCard, type SecondPartWords } from "@/lib/creator/second-part";
import {
  COLOR_IDENTITY_LABELS,
  RARITY_LABELS,
  type CardBackFace,
  type CardType,
  type ColorIdentity,
  type FaceContent,
  type Rarity,
} from "@/types/card";
import { hasTextMarkup, literalStars, plainRulesText, stripTextMarkup, twinMarkup } from "@/lib/cards/text-markup";

// ---------------------------------------------------------------------------
// A stored card's faces as TEXT, the way its picture prints them (TODO
// CP2b) — the ONE answer for the card page's "Card details"
// (components/cards/card-detail-content.tsx CardDetails) and for every file
// that writes a card out as text (the play-surface exports,
// lib/tools/play-exports): the name, cost, the BUILT type line, the rarity,
// the rules with CARDNAME / ~ as the printed name, the flavour, the artist
// and the stats the frame draws.
//
//   front       always;
//   back        a back face with a BODY of its own (lib/cards/faces.ts
//               rowHasBakedBack) — the face a bake writes as `.back.png`;
//   secondPart  a two-part card that is ONE picture (split, aftermath,
//               adventure, flip, Prepare: templatePaintsSecondFace) with a
//               second part that says something, named in its own words
//               (`partWords`, "Right half").
//
// Every field is PLAIN words (an italic span's stars are never words —
// lib/cards/text-markup.ts): what the exports, the meta description and the
// JSON-LD read. The page's text block alone draws the spans (TODO 6.31
// follow-up): `styled` holds the texts WITH them, read as the renderers read
// them — the name and the subtypes from their display twins (twinMarkup: a
// stale twin is none), the Types words and the rules with their spans, a
// card migration 0219 flagged with every star as typed — and only where they
// say more than the plain field (a card without italic words has none).
// Pure: no rendering, no I/O.
// ---------------------------------------------------------------------------

export type CardTextFace = {
  name: string;
  cost: string | null;
  typeLine: string;
  /** The rarity's label; null where the card names none (an emblem). */
  rarity: string | null;
  /** Rules with CARDNAME / ~ already as the printed name (lib/cards/self-name.ts). */
  rulesText: string | null;
  flavorText: string | null;
  /** "9/9", "Loyalty 3", "Defense 5" — what the picture prints, else null. */
  stats: { value: string; label: string | null } | null;
  artist: string | null;
  /** A back face's colour in words ("Green") — the colour its body is drawn in. */
  colorLine?: string | null;
  /** The texts WITH their italic spans, for the page's text block alone
   *  (see the header) — each key only where it says more than its plain
   *  field; absent on a face without italic words. */
  styled?: CardTextStyled;
};

/** A face's texts with their `*…*` spans (lib/cards/text-markup.ts; a
 *  printed star as LITERAL_STAR): the name, the type line, the rules. */
export type CardTextStyled = { name?: string; typeLine?: string; rulesText?: string };

const textOf = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** The styled texts that say more than their plain fields: a span, or a
 *  star the plain field leaves out (a flagged card's Types words). Null
 *  when none does. */
function styledOf(texts: Array<[keyof CardTextStyled, string | null | undefined, string | null]>): CardTextStyled | null {
  const out: CardTextStyled = {};
  for (const [key, markup, plain] of texts) {
    if (!markup) continue;
    if (hasTextMarkup(markup) || stripTextMarkup(markup) !== (plain ?? "")) out[key] = markup;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** A face's type line as the renderers draw it (buildTypeLineMarkup): the
 *  Types words with their spans — every star as typed on a flagged card —
 *  and the subtypes' live twin. */
function typeLineMarkupOf(
  face: {
    supertype?: string | null;
    card_type?: string | null;
    subtypes?: readonly string[] | null;
    printed_types?: string | null;
    printed_subtypes?: string | null;
  },
  literal: boolean,
): string {
  return buildTypeLineMarkup({
    supertype: face.supertype,
    cardType: (face.card_type ?? null) as CardType | null,
    subtypes: face.subtypes ?? [],
    printedTypes: literal ? literalStars(face.printed_types) : face.printed_types,
    printedSubtypes: face.printed_subtypes,
  });
}

/** The stored columns the text faces read — a `Card` has them all. */
export type CardTextColumns = {
  title: string;
  cost: string | null;
  card_type: string | null;
  supertype: string | null;
  printed_types?: string | null;
  nickname?: string | null;
  subtypes: string[] | null;
  /** The name's and the subtypes' display twins (migration 0219): drawn by
   *  the page's text block only while live. (`unknown`: a row read for an
   *  export may not name them — a string, else none.) */
  title_markup?: unknown;
  printed_subtypes?: unknown;
  rarity: string | null;
  color_identity: string[] | null;
  power: string | null;
  toughness: string | null;
  loyalty: string | null;
  defense: string | null;
  artist_credit: string | null;
  rules_text?: string | null;
  flavor_text?: string | null;
  face_content?: unknown;
  frame_style?: unknown;
  back_face?: unknown;
};

export type CardTextFaces = {
  front: CardTextFace;
  back: CardTextFace | null;
  secondPart: CardTextFace | null;
  /** The two parts' words ("Left half" / "Right half") with `secondPart`. */
  partWords: SecondPartWords | null;
};

/** One face's stats, as the picture prints them: the P/T only where the
 *  frame draws it and the type prints one (lib/cards/pt-drawn.ts,
 *  printsPowerToughness: a Treasure token with a stray P/T, a saga whose
 *  type says Creature, a station card with no tier print none — the stored
 *  values are untouched); else the loyalty, else the defense. */
export function faceStats(
  drawsPt: boolean,
  face: {
    card_type: string | null;
    supertype: string | null;
    subtypes: string[] | null;
    power: string | null;
    toughness: string | null;
    loyalty: string | null;
    defense: string | null;
  },
): CardTextFace["stats"] {
  if (
    drawsPt &&
    printsPowerToughness({
      cardType: face.card_type as CardType | null,
      supertype: face.supertype,
      subtypes: face.subtypes ?? [],
      power: face.power,
      toughness: face.toughness,
    })
  ) {
    return { value: `${face.power ?? "?"}/${face.toughness ?? "?"}`, label: "Power and toughness" };
  }
  if (face.loyalty != null) return { value: `Loyalty ${face.loyalty}`, label: null };
  if (face.defense != null) return { value: `Defense ${face.defense}`, label: null };
  return null;
}

/** The colour words of a stored colour list ("Blue, Red"). */
export function colorWords(colors: readonly string[]): string {
  return colors.map((c) => COLOR_IDENTITY_LABELS[c as ColorIdentity] ?? c).join(", ");
}

export function cardTextFacesOf(card: CardTextColumns): CardTextFaces {
  const frontTemplate = (card.frame_style as { template?: string | null } | null | undefined)?.template;
  const faceContent = (card.face_content ?? null) as FaceContent | null;
  const selfName = card.frame_style as ({ selfName?: string } & NicknamePlateStyle) | null;
  const front: CardTextFace = {
    name: card.title,
    cost: card.cost,
    typeLine: buildTypeLine({
      supertype: card.supertype,
      cardType: card.card_type as CardType | null,
      subtypes: card.subtypes ?? [],
      printedTypes: card.printed_types,
    }),
    // An emblem has no rarity (CR 114): none for its stored "common".
    rarity: cardTypeHasRarity(card.card_type) && card.rarity ? RARITY_LABELS[card.rarity as Rarity] ?? card.rarity : null,
    // Its text or its rows, CARDNAME / ~ as the name the title bar prints
    // (TODO 6.2) — the meta description's and the JSON-LD's one answer.
    rulesText: cardPageRulesText({ ...card, rules_text: card.rules_text ?? null }),
    flavorText: card.flavor_text ?? null,
    stats: faceStats(frontDrawsPowerToughness(frontTemplate, { rulesText: card.rules_text ?? null, faceContent }), card),
    artist: card.artist_credit?.trim() || null,
  };
  const literal = markupLiteral(card.frame_style as { markup?: "literal" | "italic" } | null);
  const frontStyled = styledOf([
    ["name", twinMarkup(textOf(card.title_markup), card.title), front.name],
    ["typeLine", typeLineMarkupOf({ ...card, printed_subtypes: textOf(card.printed_subtypes) }, literal), front.typeLine],
    ["rulesText", cardPageRulesMarkup({ ...card, rules_text: card.rules_text ?? null }), front.rulesText],
  ]);
  if (frontStyled) front.styled = frontStyled;

  // The back face with a body of its own (lib/cards/faces.ts): never a
  // legacy back's (the page flips to it, but the bake and the downloads are
  // the front's). Its colour is its own, else the front's — the colour its
  // body is drawn in (backPreviewData).
  const colors = card.color_identity ?? [];
  const backRow = rowHasBakedBack({ frame_style: card.frame_style, back_face: card.back_face ?? null })
    ? ((card.back_face as CardBackFace | null) ?? null)
    : null;
  // The body the back is drawn on (its nickname plate, TODO 6.3b).
  const backLayout = backRow?.frame_style?.template ? getFrameProfile(backRow.frame_style.template) : null;
  const back: CardTextFace | null = backRow
    ? {
        name: backRow.title?.trim() || "Back face",
        cost: backRow.cost ?? null,
        typeLine: buildTypeLine({
          supertype: backRow.supertype,
          cardType: backRow.card_type ?? null,
          subtypes: backRow.subtypes ?? [],
          printedTypes: backRow.printed_types,
        }),
        rarity: null,
        // Its rules with CARDNAME / ~ as ITS printed name (TODO 6.2) — its
        // own nickname where its body prints it (TODO 6.3b) — as the back
        // draws.
        rulesText: plainRulesText(backRulesTextWithSelfName(backRow, selfName, false, backLayout), card.frame_style) ?? null,
        flavorText: backRow.flavor_text ?? null,
        // Its body's own P/T slot (a land back body has none).
        stats: faceStats(secondFaceDrawsPowerToughness(frontTemplate, backRow.frame_style?.template), {
          card_type: backRow.card_type ?? null,
          supertype: backRow.supertype ?? null,
          subtypes: backRow.subtypes ?? null,
          power: backRow.power ?? null,
          toughness: backRow.toughness ?? null,
          loyalty: backRow.loyalty ?? null,
          defense: backRow.defense ?? null,
        }),
        artist: backRow.artist_credit?.trim() || null,
        colorLine: colorWords(backRow.color_identity ?? colors) || "Colorless",
      }
    : null;
  if (back && backRow) {
    const backStyled = partStyledOf(backRow, back, selfName, literal, backLayout);
    if (backStyled) back.styled = backStyled;
  }

  // A two-part card that is ONE picture (templatePaintsSecondFace): the
  // second part the frame draws, in its own words — its name, cost, type
  // line and rules (with ~ as its own name); never a flavour or an artist
  // (no second part prints one), its P/T only where the frame draws one
  // (flip).
  const second =
    !backRow && templatePaintsSecondFace(frontTemplate ?? undefined)
      ? ((card.back_face as CardBackFace | null) ?? null)
      : null;
  const partWords = second ? secondPartWordsOfCard(card.card_type as CardType | null, frontTemplate) : null;
  const template = normalizeFrameTemplate(frontTemplate, { rulesText: card.rules_text ?? null });
  const secondPart: CardTextFace | null =
    second && partWords && (second.title?.trim() || second.cost?.trim() || second.rules_text?.trim())
      ? {
          name: second.title?.trim() || partWords.second,
          cost: second.cost ?? null,
          typeLine: buildTypeLine({
            supertype: second.supertype,
            cardType: second.card_type ?? null,
            subtypes: second.subtypes ?? [],
            printedTypes: second.printed_types,
          }),
          rarity: null,
          rulesText: plainRulesText(backRulesTextWithSelfName(second, selfName), card.frame_style) ?? null,
          flavorText: null,
          stats: faceStats(getFrameProfile(template).secondFace?.pt != null, {
            card_type: second.card_type ?? null,
            supertype: second.supertype ?? null,
            subtypes: second.subtypes ?? null,
            power: second.power ?? null,
            toughness: second.toughness ?? null,
            loyalty: null,
            defense: null,
          }),
          artist: null,
        }
      : null;

  if (secondPart && second) {
    const partStyled = partStyledOf(second, secondPart, selfName, literal);
    if (partStyled) secondPart.styled = partStyled;
  }

  return { front, back, secondPart: secondPart && partWords ? secondPart : null, partWords: secondPart ? partWords : null };
}

/** A back face's / second part's styled texts (see the header): its own
 *  name's twin, its type line, its rules with `~` as ITS name. */
function partStyledOf(
  row: CardBackFace,
  face: CardTextFace,
  selfName: ({ selfName?: string } & NicknamePlateStyle) | null,
  literal: boolean,
  /** A back BODY's profile (its own nickname, TODO 6.3b); none for a part. */
  layout: { nickname?: NicknameSlot } | null = null,
): CardTextStyled | null {
  const rules = backRulesTextWithSelfName(row, selfName, true, layout) ?? null;
  return styledOf([
    ["name", twinMarkup(row.title_markup, row.title), face.name],
    ["typeLine", typeLineMarkupOf(row, literal), face.typeLine],
    ["rulesText", literal ? literalStars(rules) : rules, face.rulesText],
  ]);
}
