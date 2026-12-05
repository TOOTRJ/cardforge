// ---------------------------------------------------------------------------
// A NEW transform card's LAND back colour (TODO 5.8, owner 2026-12-05).
//
// The plain land back (`m15dfclandback`) is one master under every key, so
// a land back saves colourless (the editor's rule since 5.2, unchanged). The
// Ixalan parchment land back a COMPASS-family land back wears (lib/cards/
// dfc.ts ixalanLandBackBodyFor) is one master per colour, its rims the
// colour of the mana the land makes: there the back's colour FOLLOWS its own
// "Add …" sentences (lib/cards/land-mana-colour.ts — the import's rule, one
// rule) where the parchment is published in that colour, and is colourless —
// the plain land back, exactly as before — where it is not. The follow ends
// the first time the colour changes under anything else (the maker's pick,
// as every creator follow ends at a pick); leaving the land type or the
// compass family starts it again. A new card only: an edit keeps the stored
// colour (the back's colour is locked, owner 2026-10-05) and a remix's is
// its parent's. The hook is components/creator/use-land-back-colour.ts;
// these are its pure parts.
// ---------------------------------------------------------------------------

import { ixalanLandBackBodyFor, type DfcIconFamily, type DfcLayout, type DfcLook } from "@/lib/cards/dfc";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { landManaColorIdentity } from "@/lib/cards/land-mana-colour";
import type { ColorIdentity } from "@/types/card";

/**
 * The colour a new card's land back is set to: on a COMPASS-family
 * transform card's LAND back, the parchment's colour (the land's own mana)
 * where the Ixalan parchment back is published in it, else colourless (the
 * plain land back's, what the land type sets). Null for any other back —
 * another family's land back (the plain land back, as before), a modal land
 * back, a spell back, no double-faced layout: the follow leaves it alone.
 */
export function landBackColourFor(input: {
  layout: DfcLayout | null;
  backType: string | null | undefined;
  family: DfcIconFamily;
  look: DfcLook;
  rulesText: string | null | undefined;
  verifiedKeys: ReadonlySet<string>;
}): ColorIdentity[] | null {
  if (input.layout !== "transform" || input.backType !== "land") return null;
  const parchment = ixalanLandBackBodyFor("transform", { cardType: "land" }, input.family, input.look);
  if (!parchment) return null;
  const colour = landManaColorIdentity(input.rulesText);
  return isFrameComboAvailable(parchment, pickFrameColorKey(colour), input.verifiedKeys) ? colour : ["colorless"];
}

export type LandBackColourFollow = {
  /** False once the colour changed under something other than the follow. */
  following: boolean;
  /** The colour the follow last saw or wrote (its key); null = not read
   *  since the back became a land back. */
  seen: string | null;
};

export const NEW_LAND_BACK_COLOUR_FOLLOW: LandBackColourFollow = Object.freeze({ following: true, seen: null }) as LandBackColourFollow;

const keyOf = (colour: readonly ColorIdentity[] | null | undefined): string => JSON.stringify([...(colour ?? [])].sort());

/**
 * One step of the follow for the back's current colour and the colour the
 * rule asks for (landBackColourFor; null = not a land back the follow
 * owns): the next state, and the colour to write (null = leave it alone).
 * At its start the follow takes a colour that is still the land type's own
 * (colourless, what the type sets) or already the rule's; any other colour —
 * "follows the front" (nothing) included — is a pick, and the follow never
 * starts over it.
 */
export function stepLandBackColourFollow(
  state: LandBackColourFollow,
  current: readonly ColorIdentity[] | null | undefined,
  wanted: readonly ColorIdentity[] | null,
): { state: LandBackColourFollow; write: ColorIdentity[] | null } {
  if (wanted === null) return { state: NEW_LAND_BACK_COLOUR_FOLLOW, write: null };
  const now = keyOf(current);
  if (!state.following) return { state: { following: false, seen: now }, write: null };
  if (state.seen === null) {
    const untouched = now === keyOf(["colorless"]) || now === keyOf(wanted);
    if (!untouched) return { state: { following: false, seen: now }, write: null };
  } else if (now !== state.seen) {
    return { state: { following: false, seen: now }, write: null };
  }
  if (now === keyOf(wanted)) return { state: { following: true, seen: now }, write: null };
  return { state: { following: true, seen: keyOf(wanted) }, write: [...wanted] };
}
