import type { CardPreviewData } from "@/components/cards/card-preview";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { backBodyOf } from "@/lib/cards/faces";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// Which way up a saved card's box is, and the display corner class for it
// (TODO 3.26). Pure and client-safe — display surfaces (tiles, the render-
// update compare view, the creator's overlays, the marketing strips) import
// it; the Satori renderer keeps its own isLandscapeTemplate beside the bake.
//
// The corner classes live in app/globals.css (the CSS twin of
// lib/cards/card-corner.ts): `.card-corners` is circular ONLY on a 5:7 box
// and `.card-corners-landscape` only on a 7:5 box. A percentage radius on
// any other box draws an ellipse, so only put these on an exact card box.
// ---------------------------------------------------------------------------

/** True for a frame whose card is 7:5 (Battle, Split), from a `frame_style`
 *  column or any object carrying `template`. Profile overrides never change
 *  a frame's orientation, so the base profile answers. */
export function isLandscapeFrame(frameStyle: unknown): boolean {
  const template =
    frameStyle && typeof frameStyle === "object" && "template" in frameStyle
      ? (frameStyle as { template?: unknown }).template
      : undefined;
  return (
    getFrameProfile(
      normalizeFrameTemplate(typeof template === "string" ? template : undefined),
    ).orientation === "landscape"
  );
}

/** Whether the live preview (components/cards/card-preview.tsx) draws the
 *  face it is asked for in a LANDSCAPE box — the face actually SHOWN, not
 *  the one a URL names (the card page's Rotate toggle, owner 2026-11-30):
 *
 *  - a card with no flippable back (no back at all, an adventure, a
 *    two-part frame — split) always shows its front;
 *  - a battle's back with a body of its own (TODO 5.5) is a PORTRAIT card:
 *    the box takes the back's shape;
 *  - any other back (a legacy back, a referenced card) is drawn in the
 *    front's box.
 *
 *  CardPreview's own `showFlip` / `swapsShape`, restated as a pure answer;
 *  tests/unit/cards/shown-face-shape.test.tsx holds the two together. */
export function shownFaceIsLandscape(
  card: Pick<CardPreviewData, "frameStyle" | "backFace" | "backCard">,
  face: "front" | "back",
): boolean {
  const front = getFrameProfile(normalizeFrameTemplate(card.frameStyle?.template));
  const frontLandscape = front.orientation === "landscape";
  const flips = Boolean(card.backCard || card.backFace) && !front.adventure && !front.secondFace;
  if (face === "front" || !flips || card.backCard) return frontLandscape;
  const body = backBodyOf(card);
  if (!body) return frontLandscape;
  return getFrameProfile(normalizeFrameTemplate(body.template)).orientation === "landscape";
}

/** The corner class for an exact card box: 5:7 portrait or 7:5 landscape. */
export function cardCornersClass(
  landscape: boolean,
): "card-corners" | "card-corners-landscape" {
  return landscape ? "card-corners-landscape" : "card-corners";
}
