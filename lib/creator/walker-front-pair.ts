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
// The same rule holds the card there AFTER the pick (#907's follow-up): a
// card whose front IS a walker body keeps a colour and a family only where
// its walker back saves — the Color row's chips and the cost prompt's
// "Switch" (walkerColourBlocker, through colorChoiceOf's `refusalFor`), the
// Transform icons' chips (walkerFamilyRefusal). Every one of them asks
// walkerFacesSave, the pair rule itself; never a second reading of it.
//
// Pure: no React, no form state.
// ---------------------------------------------------------------------------

import { DEFAULT_DFC_ICON, bodyFor, dfcBodyOf, dfcLookOf, isDfcIconFamily, wornDfcFamily, type DfcIconFamily, type DfcLook } from "@/lib/cards/dfc";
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
  return `${walkerColourWords(blocker)} — picking it switches the colour`;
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

/** The walker back body behind a walker FRONT body: the family's on a
 *  transform card (arrows → `m15pwdfcback`, the other left families →
 *  `m15pwdfcbackleft`; the spark reads as the arrows on a walker front —
 *  wornDfcFamily, #904 owner Q2), `m15pwmdfcback` on a modal one. Null where
 *  `front` is no walker front body (or, should a table ever say so, no
 *  walker back exists for it). */
export function walkerBackBehind(front: FrameTemplate | string | null | undefined, family: unknown): FrameTemplate | null {
  const body = dfcBodyOf(front);
  if (body?.role !== "front" || body.walker !== true) return null;
  const worn = isDfcIconFamily(family) ? family : DEFAULT_DFC_ICON;
  return bodyFor(body.layout, "back", "planeswalker", wornDfcFamily(worn, "planeswalker", front), dfcLookOf(front));
}

/** THE pair rule: with the card in `colorKey`, whether each walker face
 *  saves — the front there, the back in its OWN colour where it has one
 *  (`backColorKey`, walkerBackColorKeyOf) or, following the front, there
 *  too. Never colourless: a face in `c` saves nowhere, whatever a body has
 *  ticked in `c` or an admin previews (DFC_COLORLESS_WALKER). A missing back
 *  body saves nowhere either. */
export function walkerFacesSave(input: {
  front: FrameTemplate;
  back: FrameTemplate | null;
  colorKey: string;
  backColorKey: FrameColorKey | null;
  verifiedKeys: ReadonlySet<string>;
}): { front: boolean; back: boolean } {
  const backKey = input.backColorKey ?? input.colorKey;
  return {
    front: input.colorKey !== "c" && isFrameComboAvailable(input.front, input.colorKey, input.verifiedKeys),
    back: input.back !== null && backKey !== "c" && isFrameComboAvailable(input.back, backKey, input.verifiedKeys),
  };
}

/** What stops a FRONT colour on a card whose front is a walker body: the
 *  pair's blockers (WalkerSwitchBlocker) — and the back's own colour, which
 *  no front colour moves: colourless (`back-colourless`) or not verified
 *  (`back-colour`). */
export type WalkerColourBlocker = WalkerSwitchBlocker | "back-colour" | "back-colourless";

/**
 * Why the card can't wear the front colour `colorKey` (#907's follow-up: the
 * Color row's chip, the cost prompt's "Switch"), or null where both faces
 * save there — and null on any card whose front is no walker body. The pair
 * rule (walkerFacesSave): the walker front in `colorKey`, the walker back its
 * family derives (walkerBackBehind) in the back's own colour or, following
 * the front, in `colorKey` too. A back with a colour of its own is judged in
 * it, so the back's colour is the blocker there — no front colour would
 * help — before the front's.
 */
export function walkerColourBlocker(input: {
  /** The template the card's front wears. */
  front: FrameTemplate | string | null | undefined;
  /** The card's family (frame_style.dfcIcon); absent reads as the arrows. */
  family: unknown;
  colorKey: string;
  /** walkerBackColorKeyOf: the back's own colour, or null (follows). */
  backColorKey: FrameColorKey | null;
  verifiedKeys: ReadonlySet<string>;
}): WalkerColourBlocker | null {
  const body = dfcBodyOf(input.front);
  if (body?.role !== "front" || body.walker !== true) return null;
  if (input.colorKey === "c") return "colourless";
  if (input.backColorKey === "c") return "back-colourless";
  const faces = walkerFacesSave({
    front: input.front as FrameTemplate,
    back: walkerBackBehind(input.front, input.family),
    colorKey: input.colorKey,
    backColorKey: input.backColorKey,
    verifiedKeys: input.verifiedKeys,
  });
  if (faces.front && faces.back) return null;
  if (input.backColorKey !== null && !faces.back) return "back-colour";
  return !faces.front && !faces.back ? "faces" : !faces.front ? "front" : "back";
}

/** A blocker's words: a chip's (no colour named — the chip is the colour),
 *  or, with the colour's word, a sentence (the cost prompt's "Switch"). */
export function walkerColourWords(blocker: WalkerColourBlocker, colourWord?: string): string {
  const words =
    blocker === "colourless"
      ? "A planeswalker face is never colourless"
      : blocker === "back-colourless"
        ? WALKER_BACK_COLOURLESS
        : blocker === "back-colour"
          ? WALKER_BACK_NOT_IN_BACK_COLOUR
          : `${SWITCH_SUBJECT[blocker]} verified in ${colourWord ?? "this colour"} yet`;
  return colourWord === undefined || words.endsWith(".") ? words : `${words}.`;
}

/** Why a Transform icons chip is off on a card whose front is a walker body:
 *  the walker back that family derives isn't verified in the colour the back
 *  wears — the card's, or the back's own. */
export const WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR = "The planeswalker back with these icons isn't verified in the card's colour yet";
export const WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR = "The planeswalker back with these icons isn't verified in the back face's colour yet";

/**
 * Why the Transform icons chip `family` is off (#907's follow-up), or null:
 * on a card whose front is a walker body, the family picks the walker back
 * behind it (walkerBackBehind), which must save in the colour the back
 * wears — the pair rule's back (walkerFacesSave): its own colour, else the
 * card's; never colourless. The front doesn't move with the family, so it
 * is never this chip's reason. On an EDIT, a family that derives the stored
 * back body again keeps it, ticked or not — the save re-checks only a
 * changed body or colour (resolveDfcBackFace's `unchanged`; the colour is
 * locked there). Null on any other front.
 */
export function walkerFamilyRefusal(input: {
  front: FrameTemplate | string | null | undefined;
  family: DfcIconFamily;
  colorKey: string;
  backColorKey: FrameColorKey | null;
  verifiedKeys: ReadonlySet<string>;
  /** An edit's stored back body (null on a new card or a remix, which the
   *  save judges whole). */
  storedBack?: FrameTemplate | string | null;
}): string | null {
  const body = dfcBodyOf(input.front);
  if (body?.role !== "front" || body.walker !== true) return null;
  const back = walkerBackBehind(input.front, input.family);
  if (back !== null && input.storedBack != null && back === input.storedBack) return null;
  const worn = input.backColorKey ?? input.colorKey;
  if (worn === "c") return input.backColorKey === "c" ? WALKER_BACK_COLOURLESS : DFC_COLORLESS_WALKER;
  const faces = walkerFacesSave({
    front: input.front as FrameTemplate,
    back,
    colorKey: input.colorKey,
    backColorKey: input.backColorKey,
    verifiedKeys: input.verifiedKeys,
  });
  if (faces.back) return null;
  return input.backColorKey !== null ? WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR : WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR;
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
  const back = walkerBackBehind(front, input.family);
  // (Every family has a walker back on the look a walker front exists on: a
  // refusal, should a table ever say otherwise — never "exact".)
  if (!back) return { status: "unavailable" };
  // A colourless back: refused by every save, whatever is ticked.
  if (input.backColorKey === "c") return { status: "back-colour", message: WALKER_BACK_COLOURLESS };
  const verified = (template: FrameTemplate, key: string) => isFrameComboAvailable(template, key, input.verifiedKeys);
  // Both faces save with the card in `key` (the pair rule, walkerFacesSave):
  // never colourless; the front there, the back in its own colour or —
  // following the front — there too.
  const facesIn = (key: string) =>
    walkerFacesSave({ front, back, colorKey: key, backColorKey: input.backColorKey, verifiedKeys: input.verifiedKeys });
  const pairIn = (key: string) => {
    const faces = facesIn(key);
    return faces.front && faces.back;
  };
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
  const { front: frontIn, back: backIn } = facesIn(input.colorKey);
  const blocker: WalkerSwitchBlocker =
    input.colorKey === "c" ? "colourless" : !frontIn && backIn ? "front" : frontIn && !backIn ? "back" : "faces";
  return { status: "colour-switched", front, colorKey: to, fromColorKey: input.colorKey, blocker };
}
