// ---------------------------------------------------------------------------
// A card's printed COLOURED border — the ONE door every reader goes through:
// white (TODO 4.30, lib/cards/white-border.ts), gold (TODO 4.69,
// lib/cards/gold-border.ts) and silver (TODO 4.78, lib/cards/silver-border.ts),
// each drawn only on a frame whose PROFILES entry declares it (`whiteBorder` /
// `goldBorder`: the 1997 and 2003 frames; `silverBorder`: those and the 2015
// frame's m15 / m15artifact / m15land) and only when the card's
// `frame_style.border` names it. Both renderers, both
// finish masks, the square-corner fills, the gallery tile's backing, the
// save's normalisation and the creator's choice read this module, so the
// colours stay one list.
//
// A white border's bytes are the white border's own (resolveCardBorder
// hands back its slot, cardBorderDataUrl its data: URL): nothing a stored
// white-bordered card draws changes here.
//
// Client-safe: it imports only the three drawing modules (and silver's
// generated path data — no other imports).
// ---------------------------------------------------------------------------

import { GOLD_BORDER_RGB, goldBorderDataUrl, resolveGoldBorder, type GoldBorderSlot } from "@/lib/cards/gold-border";
import {
  SILVER_BORDER_RGB,
  resolveSilverBorder,
  silverBorderCorners,
  silverBorderDataUrl,
  type SilverBorderSlot,
} from "@/lib/cards/silver-border";
import {
  WHITE_BORDER_RECT,
  resolveWhiteBorder,
  whiteBorderDataUrl,
  whiteBorderFrameDyPx,
  whiteBorderRgb,
  type WhiteBorderMedium,
  type WhiteBorderSlot,
} from "@/lib/cards/white-border";

/** The coloured borders PipGlyph draws, in the creator's order (black, the
 *  default, is no border of its own: absent). */
export const CARD_BORDER_COLORS = ["white", "gold", "silver"] as const;
export type CardBorderColor = (typeof CARD_BORDER_COLORS)[number];

/** A profile's border slots. */
export type CardBorderProfile = { whiteBorder?: WhiteBorderSlot; goldBorder?: GoldBorderSlot; silverBorder?: SilverBorderSlot };

/** The border a card draws, or null for the black one. */
export type DrawnCardBorder =
  | { color: "white"; slot: WhiteBorderSlot }
  | { color: "gold"; slot: GoldBorderSlot }
  | { color: "silver"; slot: SilverBorderSlot };

/** A stored or form value that names a coloured border (anything else —
 *  absent, "black", a stray word — is the black border). */
export function isCardBorderColor(value: unknown): value is CardBorderColor {
  return value === "white" || value === "gold" || value === "silver";
}

/** The coloured borders a profile draws, in CARD_BORDER_COLORS order. */
export function profileBorderColors(profile: CardBorderProfile): CardBorderColor[] {
  const slots: Record<CardBorderColor, unknown> = { white: profile.whiteBorder, gold: profile.goldBorder, silver: profile.silverBorder };
  return CARD_BORDER_COLORS.filter((color) => slots[color] !== undefined);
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
  const silver = resolveSilverBorder(profile, style);
  if (silver) return { color: "silver", slot: silver };
  return null;
}

/** The border's inline SVG as a data: URL — the same bytes for the preview,
 *  the bake and both finish masks. `medium` picks the white's print white;
 *  the gold and the silver are one value in both. `crowned`: the card draws
 *  its legendary crown (the 2015 frame's silver follows its outline; no
 *  other shape reads it). */
export function cardBorderDataUrl(border: DrawnCardBorder, landscape = false, medium: WhiteBorderMedium = "screen", crowned = false): string {
  if (border.color === "white") return whiteBorderDataUrl(border.slot, landscape, medium);
  if (border.color === "gold") return goldBorderDataUrl(border.slot, landscape);
  return silverBorderDataUrl(border.slot, landscape, crowned);
}

/** The colour a square corner of this border fills with. */
export function cardBorderRgb(border: DrawnCardBorder, medium: WhiteBorderMedium = "screen"): readonly [number, number, number] {
  return border.color === "white" ? whiteBorderRgb(medium) : border.color === "gold" ? GOLD_BORDER_RGB : SILVER_BORDER_RGB;
}

/** Which of the card's corners ([tl, tr, bl, br]) the border reaches: all
 *  four but on the 2015 frame's silver, whose bottom corners stay the black
 *  of its foot. */
export function cardBorderCorners(border: DrawnCardBorder): readonly [boolean, boolean, boolean, boolean] {
  return border.color === "silver" ? silverBorderCorners(border.slot) : [true, true, true, true];
}

/** The Tailwind class behind a baked picture of this card (a gallery tile's
 *  backing): the border's own colour, so the soft corner edge of the bake
 *  never shows a dark arc round a coloured border — and on the 2015 frame's
 *  silver, whose bottom corners keep the black of its foot (TODO 4.78),
 *  silver over the top half and the card black below. Written out as
 *  literals (Tailwind reads the class from the source); a test holds each
 *  to its hex (WHITE_BORDER_HEX, GOLD_BORDER_HEX, SILVER_BORDER_HEX). */
export function cardBorderBackdropClass(border: DrawnCardBorder): string {
  if (border.color === "white") return "bg-[#ececea]";
  if (border.color === "gold") return "bg-[#a7884b]";
  return border.slot.shape === "m15" ? "bg-[linear-gradient(#a2adb6_50%,#101015_50%)]" : "bg-[#a2adb6]";
}

/** The full-card rect the border image is stretched over. */
export const CARD_BORDER_RECT = WHITE_BORDER_RECT;

/** How far DOWN the card's frame — and everything drawn on it: art, text,
 *  finishes — is drawn under this border, in HD px of the card's width
 *  (1500 on a portrait card): the 1993 frame's white border moves it 6 px
 *  (TODO 4.30b, `WhiteBorderSlot.frameDyPx`); 0 for every other border and
 *  for none. Both renderers draw the border itself where it is. */
export function cardBorderFrameDyPx(border: DrawnCardBorder | null): number {
  return border?.color === "white" ? whiteBorderFrameDyPx(border.slot) : 0;
}

/** The rect the border image is stretched over INSIDE a face moved `dyPct`
 *  % of the card's height down (cardBorderFrameDyPx): the card itself, so
 *  the border stays where it is. The very CARD_BORDER_RECT when nothing
 *  moves. */
export function cardBorderRectIn(dyPct: number): { topPct: number; leftPct: number; widthPct: number; heightPct: number } {
  return dyPct ? { ...CARD_BORDER_RECT, topPct: -dyPct } : CARD_BORDER_RECT;
}
