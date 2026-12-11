// ---------------------------------------------------------------------------
// The Front face's Planeswalker pick on a Transform / Modal card (TODO 5.13d;
// #904's note on Q3, #907). A planeswalker front turns into a planeswalker —
// the pick types the back a planeswalker too — so the pick is good only
// where BOTH faces save: the walker front body in the colour the card will
// wear, AND the walker back body the card's choices put behind it in the
// colour the BACK will wear (its own where it has one, else the front's).
// Else the card lands on a back whose frame isn't verified, and can't save.
// And never colourless (DFC_COLORLESS_WALKER: no save takes a colourless
// walker face, whatever `c` is ticked or previewed — #907's round 3).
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
 *  walker back isn't verified there. */
export const WALKER_BACK_NOT_IN_BACK_COLOUR =
  "The planeswalker back isn't verified in the back face's colour yet — change the back face's colour";

/** …and where the back's own colour is COLOURLESS: a walker face is never
 *  colourless (DFC_COLORLESS_WALKER's words, said of the back — the chip
 *  is the front's). */
export const WALKER_BACK_COLOURLESS = `${DFC_COLORLESS_WALKER.replace(/\.$/, "")} for the back face.`;

/** What blocks the pick in the card's colour when another colour holds the
 *  pair — the face it names (#907's check: never "the faces" where only the
 *  front does). */
export type WalkerSwitchBlocker = "front" | "back" | "faces" | "colourless";

const SWITCH_SUBJECT: Record<Exclude<WalkerSwitchBlocker, "colourless">, string> = {
  front: "The planeswalker front isn't",
  back: "The planeswalker back isn't",
  faces: "The planeswalker faces aren't",
};

/** The chip's words where picking it switches the card's colour onto one the
 *  pair is verified in. */
export function walkerSwitchChipWords(blocker: WalkerSwitchBlocker): string {
  return blocker === "colourless"
    ? "A planeswalker face is never colourless — picking it switches the colour"
    : `${SWITCH_SUBJECT[blocker]} verified in this colour yet — picking it switches the colour`;
}

/** The pick's toast after that switch, with the colours' words. */
export function walkerSwitchToast(blocker: WalkerSwitchBlocker, fromWord: string, toWord: string): string {
  return blocker === "colourless"
    ? `A planeswalker face is never colourless — switched the colour to ${toWord}.`
    : `${SWITCH_SUBJECT[blocker]} verified in ${fromWord} yet — switched the colour to ${toWord}.`;
}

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
  /** …in another colour only: the pick switches the card to it — one of the
   *  card's own colours where one holds the pair, else the first in key
   *  order. `blocker` names what stops it in the card's colour. */
  | {
      status: "colour-switched";
      front: FrameTemplate;
      colorKey: FrameColorKey;
      fromColorKey: FrameColorKey;
      blocker: WalkerSwitchBlocker;
    }
  /** The back's own colour blocks it — colourless, or a colour its walker
   *  body isn't verified in while some colour is: the maker changes the
   *  back's colour; no card colour would help. */
  | { status: "back-colour"; message: string }
  /** No colour a walker may wear holds the pair. */
  | { status: "unavailable" };

/**
 * The Front face's Planeswalker pick for a card of `kind` (a double-faced
 * kind) in `colorKey`: the walker front body (`m15pwdfcfront` /
 * `m15pwmdfcfront`) and, behind it, the walker back body the card's family
 * derives on a transform card (arrows → `m15pwdfcback`, the other left
 * families → `m15pwdfcbackleft`; the spark reads as the arrows on a walker
 * front — wornDfcFamily, #904 owner Q2) or `m15pwmdfcback` on a modal one.
 * A walker face is NEVER colourless (DFC_COLORLESS_WALKER — every save
 * refuses it, whatever `c` a body has ticked or an admin previews): `c` holds
 * no pair, a colourless card switches off it, and a colourless back blocks.
 * Null where the kind has no walker front on this look (a borderless card —
 * the chip says so itself).
 */
export function walkerFrontPick(input: {
  kind: CardKind;
  look: DfcLook;
  /** The card's family (frame_style.dfcIcon); absent reads as the arrows. */
  family: unknown;
  colorKey: FrameColorKey;
  /** The card's colour identity: a switch prefers its own colours (a gold
   *  card's letters) where one holds the pair, before key order. */
  colorIdentity?: readonly ColorIdentity[] | null;
  /** walkerBackColorKeyOf: the back's own colour, or null (follows). */
  backColorKey: FrameColorKey | null;
  verifiedKeys: ReadonlySet<string>;
}): WalkerFrontPick | null {
  const layout = dfcLayoutForKind(input.kind);
  const front = dfcFrontBodyFor(input.kind, "planeswalker", input.look);
  if (!layout || !front) return null;
  const family = isDfcIconFamily(input.family) ? input.family : DEFAULT_DFC_ICON;
  const back = bodyFor(layout, "back", "planeswalker", wornDfcFamily(family, "planeswalker", front), input.look);
  // (Every family has a walker back on the look a walker front exists on: a
  // refusal, should a table ever say otherwise — never "exact".)
  if (!back) return { status: "unavailable" };
  // A colourless back: refused by every save, whatever is ticked.
  if (input.backColorKey === "c") return { status: "back-colour", message: WALKER_BACK_COLOURLESS };
  const verified = (template: FrameTemplate, key: string) => isFrameComboAvailable(template, key, input.verifiedKeys);
  // Both faces save with the card in `key`: never colourless; the front
  // there, the back in its own colour or — following the front — there too.
  const pairIn = (key: string) => key !== "c" && verified(front, key) && verified(back, input.backColorKey ?? key);
  if (pairIn(input.colorKey)) return { status: "exact", front, colorKey: input.colorKey };
  const walkerKeys = FRAME_COLOR_KEYS.filter((key) => key !== "c");
  // The back's own colour is the blocker: no card colour helps. Where the
  // front is verified in a colour and the walker back in one (not
  // necessarily the same: the back has a colour of its own), the maker
  // changes the back's.
  if (input.backColorKey !== null && !verified(back, input.backColorKey)) {
    const fixable = walkerKeys.some((key) => verified(front, key)) && walkerKeys.some((key) => verified(back, key));
    return fixable ? { status: "back-colour", message: WALKER_BACK_NOT_IN_BACK_COLOUR } : { status: "unavailable" };
  }
  // The switch: the card's own colours first — its letters (a gold card's
  // own key, `m`, is its colour: already asked above) — then key order.
  const own = input.colorIdentity ?? [];
  const preferred = walkerKeys.filter((key) => own.some((colour) => pickFrameColorKey([colour]) === key));
  const to = [...preferred, ...walkerKeys].find(pairIn);
  if (!to) return { status: "unavailable" };
  // What stops it in the card's colour: colourless, the front alone, the
  // back alone, or both.
  const frontIn = verified(front, input.colorKey);
  const backIn = verified(back, input.backColorKey ?? input.colorKey);
  const blocker: WalkerSwitchBlocker =
    input.colorKey === "c" ? "colourless" : !frontIn && backIn ? "front" : frontIn && !backIn ? "back" : "faces";
  return { status: "colour-switched", front, colorKey: to, fromColorKey: input.colorKey, blocker };
}
