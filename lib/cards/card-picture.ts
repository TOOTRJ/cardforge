import { getFrameProfile } from "@/lib/cards/template-layout";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";

// ---------------------------------------------------------------------------
// "No artwork → no gallery": a public save of a card with no picture lands
// as a draft (private), the creator asks for artwork before a public save,
// and My Cards' bulk publish skips such a card. ONE answer to "does the
// card's front have its picture", read by all of them — the creator's save
// needs (lib/creator/save-needs.ts), the form schema's visibility, the
// submit's visibility, both card actions and the stored pre-flight
// (lib/cards/visibility-preflight.ts storedArtMissing, so bulk publish and a
// deck's "Make public").
//
// The card's own art — or a frame that paints its OWN picture in the
// window: the dungeon's stone floor (TODO 4.86, owner decision Q6: the floor
// is the default, the maker's picture an option), so a floor-only dungeon is
// publishable. Every other frame's rule is the art's alone, as before.
// ---------------------------------------------------------------------------

/** Whether a frame draws its own picture where a card's art goes. */
export function frameDrawsOwnPicture(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).dungeon);
}

/** Whether the card's front has its picture: its art, or its frame's own. */
export function frontHasPicture(artUrl: string | null | undefined, template: string | null | undefined): boolean {
  return Boolean(artUrl?.trim()) || frameDrawsOwnPicture(template);
}
