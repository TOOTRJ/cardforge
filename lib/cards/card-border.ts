// ---------------------------------------------------------------------------
// A card's printed COLOURED border — the ONE door every reader goes through:
// white (TODO 4.30, lib/cards/white-border.ts) and gold (TODO 4.69,
// lib/cards/gold-border.ts), each drawn only on a frame whose PROFILES entry
// declares it (`whiteBorder` / `goldBorder`: the 1997 and 2003 frames) and
// only when the card's `frame_style.border` names it. Both renderers, both
// finish masks, the square-corner fills, the gallery tile's backing, the
// save's normalisation and the creator's choice read this module, so the
// colours stay one list.
//
// A white border's bytes are the white border's own (resolveCardBorder
// hands back its slot, cardBorderDataUrl its data: URL): nothing a stored
// white-bordered card draws changes here.
//
// Client-safe: it imports only the two drawing modules (no imports of their
// own).
// ---------------------------------------------------------------------------

import { GOLD_BORDER_RGB, goldBorderDataUrl, resolveGoldBorder, type GoldBorderSlot } from "@/lib/cards/gold-border";
import {
  WHITE_BORDER_RECT,
  resolveWhiteBorder,
  whiteBorderDataUrl,
  whiteBorderRgb,
  type WhiteBorderMedium,
  type WhiteBorderSlot,
} from "@/lib/cards/white-border";

/** The coloured borders PipGlyph draws, in the creator's order (black, the
 *  default, is no border of its own: absent). */
export const CARD_BORDER_COLORS = ["white", "gold"] as const;
export type CardBorderColor = (typeof CARD_BORDER_COLORS)[number];

/** A profile's border slots. */
export type CardBorderProfile = { whiteBorder?: WhiteBorderSlot; goldBorder?: GoldBorderSlot };

/** The border a card draws, or null for the black one. */
export type DrawnCardBorder = { color: "white"; slot: WhiteBorderSlot } | { color: "gold"; slot: GoldBorderSlot };

/** A stored or form value that names a coloured border (anything else —
 *  absent, "black", a stray word — is the black border). */
export function isCardBorderColor(value: unknown): value is CardBorderColor {
  return value === "white" || value === "gold";
}

/** The coloured borders a profile draws, in CARD_BORDER_COLORS order. */
export function profileBorderColors(profile: CardBorderProfile): CardBorderColor[] {
  return CARD_BORDER_COLORS.filter((color) => (color === "white" ? profile.whiteBorder : profile.goldBorder) !== undefined);
}

/** True when `profile` draws the coloured border `value` names — the save's
 *  rule (normalizeAnatomy keeps the key exactly then). */
export function profileDrawsBorder(profile: CardBorderProfile, value: unknown): value is CardBorderColor {
  return isCardBorderColor(value) && profileBorderColors(profile).includes(value);
}

/** The border a card draws on a profile, or null: the profile declares the
 *  colour AND the card's `border` names it. */
export function resolveCardBorder(profile: CardBorderProfile, style: { border?: unknown } | null | undefined): DrawnCardBorder | null {
  const white = resolveWhiteBorder(profile, style);
  if (white) return { color: "white", slot: white };
  const gold = resolveGoldBorder(profile, style);
  if (gold) return { color: "gold", slot: gold };
  return null;
}

/** The border's inline SVG as a data: URL — the same bytes for the preview,
 *  the bake and both finish masks. `medium` picks the white's print white;
 *  the gold is one value in both. */
export function cardBorderDataUrl(border: DrawnCardBorder, landscape = false, medium: WhiteBorderMedium = "screen"): string {
  return border.color === "white" ? whiteBorderDataUrl(border.slot, landscape, medium) : goldBorderDataUrl(border.slot, landscape);
}

/** The colour a square corner of this border fills with. */
export function cardBorderRgb(border: DrawnCardBorder, medium: WhiteBorderMedium = "screen"): readonly [number, number, number] {
  return border.color === "white" ? whiteBorderRgb(medium) : GOLD_BORDER_RGB;
}

/** The Tailwind class behind a baked picture of this card (a gallery tile's
 *  backing): the border's own colour, so the soft corner edge of the bake
 *  never shows a dark arc round a coloured border. Written out as literals
 *  (Tailwind reads the class from the source); a test holds each to its
 *  hex (WHITE_BORDER_HEX, GOLD_BORDER_HEX). */
export function cardBorderBackdropClass(border: DrawnCardBorder): string {
  return border.color === "white" ? "bg-[#ececea]" : "bg-[#a7884b]";
}

/** The full-card rect the border image is stretched over. */
export const CARD_BORDER_RECT = WHITE_BORDER_RECT;
