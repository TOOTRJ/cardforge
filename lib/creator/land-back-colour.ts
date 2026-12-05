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
// compass family starts it again. An edit keeps the stored colour (the
// back's colour is locked, owner 2026-10-05). A REMIX is a new card: a back
// it MOVES onto the parchment (its source saved on the plain land back)
// takes its land's colour the same way — the creator's remix through the
// same follow, the deck AI's through remixLandBackColour — while a back
// already on the parchment keeps its parent's. The hook is
// components/creator/use-land-back-colour.ts; these are its pure parts.
// ---------------------------------------------------------------------------

import { IXALAN_LAND_BACK_BODY, ixalanLandBackBodyFor, type DfcIconFamily, type DfcLayout, type DfcLook } from "@/lib/cards/dfc";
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

/**
 * A REMIX's land-back colour (TODO 5.8): a remix is a NEW card, so a
 * compass land back it MOVES onto the Ixalan parchment — its source's back
 * saved on another body (the plain land back, colourless) — takes its land's
 * own mana colour from its text, where the parchment is published in it, as
 * an import and a new card do; never the grey parchment behind a blue land.
 * Null = the colour the source was saved with: a back already on the
 * parchment (its colour its maker's), any other back, or a land whose colour
 * the parchment isn't published in (a colourless back of a coloured land
 * then keeps the plain land back, as saved — the grey master is the
 * colourless land's alone, ixalanLandBackBodyFor). The deck AI's own-card
 * remix (lib/ai/remix-mechanics.ts ownCardRemixFrame) asks it; the
 * creator's remix runs the follow above, which gives the same answer.
 */
export function remixLandBackColour(input: {
  layout: DfcLayout | null;
  backType: string | null | undefined;
  family: DfcIconFamily;
  look: DfcLook;
  rulesText: string | null | undefined;
  storedBackTemplate: string | null | undefined;
  verifiedKeys: ReadonlySet<string>;
}): ColorIdentity[] | null {
  if (input.storedBackTemplate === IXALAN_LAND_BACK_BODY) return null;
  // (Not a compass-family transform LAND back: nothing to move.)
  if (!landBackColourFor(input)) return null;
  const colour = landManaColorIdentity(input.rulesText);
  return isFrameComboAvailable(IXALAN_LAND_BACK_BODY, pickFrameColorKey(colour), input.verifiedKeys) ? colour : null;
}

export type LandBackColourFollow = {
  /** False once the colour changed under something other than the follow. */
  following: boolean;
  /** The colour the follow last saw or wrote (its key); null = not read
   *  since the back became a land back. */
  seen: string | null;
  /** What the follow gives back when the back leaves the compass family
   *  with the follow's colour still on it: colourless for a transform land
   *  back (the plain land back's one colour), else the colour it took. */
  origin?: ColorIdentity[] | null;
};

export const NEW_LAND_BACK_COLOUR_FOLLOW: LandBackColourFollow = Object.freeze({ following: true, seen: null, origin: null }) as LandBackColourFollow;

const keyOf = (colour: readonly ColorIdentity[] | null | undefined): string => JSON.stringify([...(colour ?? [])].sort());

/**
 * One step of the follow for the back's current colour and the colour the
 * rule asks for (landBackColourFor; null = not a land back the follow
 * owns): the next state, and the colour to write (null = leave it alone).
 * At its start the follow takes a colour that is still the land type's own
 * (colourless, what the type sets) or already the rule's; any other colour —
 * "follows the front" (nothing) included — is a pick, and the follow never
 * starts over it.
 *
 * A transform LAND back that leaves the compass family (`restoreOnLeave`:
 * Arrows, the borderless look) leaves the parchment for the plain land back,
 * published on `c` alone: a colour the follow wrote or kept (an import's or
 * an AI fill's land colour is the rule's) and nobody changed since goes back
 * to colourless, the plain land back's one colour. A colour the maker picked
 * stays theirs.
 */
export function stepLandBackColourFollow(
  state: LandBackColourFollow,
  current: readonly ColorIdentity[] | null | undefined,
  wanted: readonly ColorIdentity[] | null,
  options: { restoreOnLeave?: boolean } = {},
): { state: LandBackColourFollow; write: ColorIdentity[] | null } {
  const now = keyOf(current);
  if (wanted === null) {
    const origin = state.origin;
    const wrote = state.following && state.seen !== null && now === state.seen && origin != null && keyOf(origin) !== now;
    return { state: NEW_LAND_BACK_COLOUR_FOLLOW, write: options.restoreOnLeave && wrote ? [...origin!] : null };
  }
  if (!state.following) return { state: { following: false, seen: now, origin: null }, write: null };
  let origin = state.origin ?? null;
  if (state.seen === null) {
    const untouched = now === keyOf(["colorless"]) || now === keyOf(wanted);
    if (!untouched) return { state: { following: false, seen: now, origin: null }, write: null };
    // A TRANSFORM land back's starting colour is the plain land back's own,
    // colourless — never the colour already on it: an import or an AI fill
    // writes the land type and its land's colour together, and Arrows then
    // left that colour on a body published on `c` alone.
    origin = options.restoreOnLeave ? ["colorless"] : [...(current ?? [])];
  } else if (now !== state.seen) {
    // (A colour written by something else that IS the rule's — the AI
    // fill's land colour — is no departure: the follow keeps it, and gives
    // back what it took when the back leaves the compass.)
    if (now === keyOf(wanted)) return { state: { following: true, seen: now, origin }, write: null };
    return { state: { following: false, seen: now, origin: null }, write: null };
  }
  if (now === keyOf(wanted)) return { state: { following: true, seen: now, origin }, write: null };
  return { state: { following: true, seen: keyOf(wanted), origin }, write: [...wanted] };
}

export type OffParchmentColour = {
  /** True while the colourless on the back is the form's own write. */
  wrote: boolean;
};

export const NEW_OFF_PARCHMENT_COLOUR: OffParchmentColour = Object.freeze({ wrote: false }) as OffParchmentColour;

/**
 * An EDIT or a REMIX of a back SAVED on the Ixalan parchment (TODO 5.8,
 * owner decision 6: "Arrows is the way back"). Leaving the compass family
 * (`leaving`: a transform land back whose icons or look no longer wear the
 * parchment) puts it on the plain land back, published on `c` alone, so the
 * form sets the back colourless — on an edit the one colour change the
 * server's back-colour lock allows (lib/cards/dfc-gate.ts) — and gives the
 * saved colour back when the icons return to the compass. Nothing for any
 * other back, or a colour that is already colourless.
 */
export function stepOffParchmentColour(
  state: OffParchmentColour,
  input: {
    storedBackTemplate: string | null | undefined;
    storedColour: readonly ColorIdentity[] | null | undefined;
    leaving: boolean;
    current: readonly ColorIdentity[] | null | undefined;
  },
): { state: OffParchmentColour; write: ColorIdentity[] | null } {
  if (input.storedBackTemplate !== IXALAN_LAND_BACK_BODY) return { state: NEW_OFF_PARCHMENT_COLOUR, write: null };
  const stored = [...(input.storedColour ?? [])];
  const now = keyOf(input.current);
  if (input.leaving) {
    if (!state.wrote && now === keyOf(stored) && pickFrameColorKey(stored) !== "c") {
      return { state: { wrote: true }, write: ["colorless"] };
    }
    return { state, write: null };
  }
  if (state.wrote && now === keyOf(["colorless"])) return { state: NEW_OFF_PARCHMENT_COLOUR, write: stored };
  return { state: NEW_OFF_PARCHMENT_COLOUR, write: null };
}
