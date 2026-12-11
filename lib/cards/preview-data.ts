import type { ArtPosition, Card, FrameStyle } from "@/types/card";
import type { CardPreviewData } from "@/components/cards/card-preview";
import type { FrameProfileOverridesMap } from "@/lib/cards/profile-override";
import { drawableCardMedia } from "@/lib/cards/drawable-media";

// Map a persisted Card row to the flat props <CardPreview> consumes. Used
// wherever a whole card needs to render — notably the v2 back face, where a
// referenced card is drawn on the flip with its OWN frame/colour/rarity/art.
//
// It reads the columns below and nothing else — a narrower read that names
// them all (the deck page's DeckPageCard, lib/decks/queries.ts) is enough.
export type PreviewCardColumns = Pick<
  Card,
  | "title"
  | "nickname"
  | "cost"
  | "card_type"
  | "supertype"
  | "printed_types"
  | "title_markup"
  | "printed_subtypes"
  | "subtypes"
  | "rarity"
  | "color_identity"
  | "rules_text"
  | "flavor_text"
  | "power"
  | "toughness"
  | "loyalty"
  | "defense"
  | "artist_credit"
  | "art_url"
  | "art_position"
  | "frame_style"
  | "set_icon_url"
  | "set_icon_code"
  | "face_content"
  | "watermark"
  | "set_code"
  | "collector_number"
  | "lang"
>;

export function cardToPreviewData(
  card: PreviewCardColumns,
  profileOverrides: FrameProfileOverridesMap | null = null,
): CardPreviewData {
  // Only the pictures CardPreview would draw (lib/cards/drawable-media.ts).
  return drawableCardMedia({
    profileOverrides,
    title: card.title,
    ...(typeof card.nickname === "string" ? { nickname: card.nickname } : {}),
    cost: card.cost,
    cardType: card.card_type,
    supertype: card.supertype,
    ...(typeof card.printed_types === "string" ? { printedTypes: card.printed_types } : {}),
    // Only a card with italic words carries the keys (migration 0219).
    ...(typeof card.title_markup === "string" ? { titleMarkup: card.title_markup } : {}),
    ...(typeof card.printed_subtypes === "string" ? { printedSubtypes: card.printed_subtypes } : {}),
    subtypes: card.subtypes,
    rarity: card.rarity,
    colorIdentity: card.color_identity,
    rulesText: card.rules_text,
    flavorText: card.flavor_text,
    power: card.power,
    toughness: card.toughness,
    loyalty: card.loyalty,
    defense: card.defense,
    artistCredit: card.artist_credit,
    artUrl: card.art_url,
    artPosition: (card.art_position as ArtPosition) ?? {},
    frameStyle: (card.frame_style as FrameStyle) ?? {},
    setIconUrl: card.set_icon_url,
    setIconCode: card.set_icon_code,
    faceContent: card.face_content ?? null,
    watermark: card.watermark ?? null,
    // The collector fields (migration 0133, TODO 4.9a) — carried, not drawn
    // (4.9b). `Card` requires the three columns, so a caller whose select
    // lacks them fails typecheck rather than silently handing over nothing;
    // rowToPreviewData (lib/cards/bake-core.ts) maps the same three.
    setCode: card.set_code,
    collectorNumber: card.collector_number,
    lang: card.lang,
  });
}
