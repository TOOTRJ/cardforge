// ---------------------------------------------------------------------------
// The Front face's Planeswalker pick on a Transform / Modal card (TODO 5.13d;
// #904's note on Q3, #907). A planeswalker front turns into a planeswalker —
// the pick types the back a planeswalker too — so the pick is good only
// where BOTH faces save: the walker front body in the colour the card will
// wear, AND the walker back body the card's choices put behind it in the
// colour the BACK will wear (its own where it has one, else the front's).
// Else the card lands on a back whose frame isn't verified, and can't save.
//
// ONE answer for the chip (on, off and its reason — DfcFaceTypeSection) and
// the pick (exact, or a switch of the card's colour onto a colour where the
// PAIR is verified — handleDfcFaceTypePick): never a switch onto a colour
// whose back can't save. The pick never goes through resolvePublishedFrame:
// the walker front is no gallery frame, so that resolver can't switch its
// colour — and its stand-in is the SPELL front, a planeswalker on the wrong
// body (#907's check).
//
// Pure: no React, no form state.
// ---------------------------------------------------------------------------

import { DEFAULT_DFC_ICON, bodyFor, isDfcIconFamily, wornDfcFamily, type DfcLook } from "@/lib/cards/dfc";
import { DFC_COLORLESS_WALKER } from "@/lib/cards/dfc-gate";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { FRAME_COLOR_KEYS, dfcFrontBodyFor, dfcLayoutForKind, type CardKind, type FrameColorKey } from "@/lib/creator/card-kinds";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

/** Why the chip is off where the back's OWN colour is what blocks it: the
 *  walker back isn't verified there (a colourless back says
 *  DFC_COLORLESS_WALKER — a walker face is never colourless). */
export const WALKER_BACK_NOT_IN_BACK_COLOUR =
  "The planeswalker back isn't verified in the back face's colour yet — change the back face's colour";

/** The chip's words where picking it switches the card's colour onto one the
 *  pair is verified in. */
export const WALKER_FACES_SWITCH_COLOUR =
  "The planeswalker faces aren't verified in this colour yet — picking it switches the colour";

/** The colour key the BACK wears once a planeswalker front types it a
 *  planeswalker: its own colour — but a TRANSFORM land back's colourless,
 *  which that pick hands back to the front (a transform land back body has
 *  one master, verified on `c` alone) — else null (it follows the front).
 *  A MODAL land back keeps a colour of its own (one land tint per colour). */
export function walkerBackColorKeyOf(
  kind: CardKind,
  backType: string | null | undefined,
  backColorIdentity: readonly ColorIdentity[] | null | undefined,
): FrameColorKey | null {
  if (!backColorIdentity || backColorIdentity.length === 0) return null;
  if (dfcLayoutForKind(kind) === "transform" && backType === "land") return null;
  return pickFrameColorKey([...backColorIdentity]) as FrameColorKey;
}

export type WalkerFrontPick =
  /** The pair is verified in the card's colour: the pick keeps it. */
  | { status: "exact"; front: FrameTemplate; colorKey: FrameColorKey }
  /** …in another colour only: the pick switches the card to the first one. */
  | { status: "colour-switched"; front: FrameTemplate; colorKey: FrameColorKey; fromColorKey: FrameColorKey }
  /** The back's own colour blocks it (the pair is verified elsewhere): the
   *  maker changes the back's colour — no card colour would help. */
  | { status: "back-colour"; message: string }
  /** The pair is verified in no colour at all. */
  | { status: "unavailable" };

/**
 * The Front face's Planeswalker pick for a card of `kind` (a double-faced
 * kind) in `colorKey`: the walker front body (`m15pwdfcfront` /
 * `m15pwmdfcfront`) and, behind it, the walker back body the card's family
 * derives on a transform card (arrows → `m15pwdfcback`, the other left
 * families → `m15pwdfcbackleft`; the spark reads as the arrows on a walker
 * front — wornDfcFamily, #904 owner Q2) or `m15pwmdfcback` on a modal one.
 * Null where the kind has no walker front on this look (a borderless card —
 * the chip says so itself).
 */
export function walkerFrontPick(input: {
  kind: CardKind;
  look: DfcLook;
  /** The card's family (frame_style.dfcIcon); absent reads as the arrows. */
  family: unknown;
  colorKey: FrameColorKey;
  /** walkerBackColorKeyOf: the back's own colour, or null (follows). */
  backColorKey: FrameColorKey | null;
  verifiedKeys: ReadonlySet<string>;
}): WalkerFrontPick | null {
  const layout = dfcLayoutForKind(input.kind);
  const front = dfcFrontBodyFor(input.kind, "planeswalker", input.look);
  if (!layout || !front) return null;
  const family = isDfcIconFamily(input.family) ? input.family : DEFAULT_DFC_ICON;
  const back = bodyFor(layout, "back", "planeswalker", wornDfcFamily(family, "planeswalker", front), input.look);
  if (!back) return { status: "unavailable" };
  const verified = (template: FrameTemplate, key: string) => isFrameComboAvailable(template, key, input.verifiedKeys);
  // Both faces save with the card in `key`: the front there, the back in its
  // own colour or — following the front — there too.
  const pairIn = (key: string) => verified(front, key) && verified(back, input.backColorKey ?? key);
  if (pairIn(input.colorKey)) return { status: "exact", front, colorKey: input.colorKey };
  // The back's own colour is the blocker: no card colour helps; where the
  // pair is verified together somewhere, the maker changes the back's.
  if (input.backColorKey !== null && !verified(back, input.backColorKey)) {
    const elsewhere = FRAME_COLOR_KEYS.some((key) => verified(front, key) && verified(back, key));
    if (!elsewhere) return { status: "unavailable" };
    return { status: "back-colour", message: input.backColorKey === "c" ? DFC_COLORLESS_WALKER : WALKER_BACK_NOT_IN_BACK_COLOUR };
  }
  const to = FRAME_COLOR_KEYS.find(pairIn);
  return to ? { status: "colour-switched", front, colorKey: to, fromColorKey: input.colorKey } : { status: "unavailable" };
}
