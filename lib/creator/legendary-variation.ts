// ---------------------------------------------------------------------------
// The Variations section's "Legendary" entry (TODO 3b.17, owner 2026-10-09):
// "the legendary crown version of the selected frame". It is NOT a template
// and not a second value: it reads and writes the ONE crown switch,
// `frame_style.crown` (lib/cards/anatomy.ts — an addition, opt-in per card),
// and the word "Legendary" in the supertype. This file is the one place that
// answers, for the creator's form values:
//
//   • is the entry OFFERED — the frame the card is saved on declares a crown
//     (its PROFILES entry: an overlay band or crowned masters), and a face of
//     the card would draw it with the switch on and the word on its type
//     line (the card type prints one — never a planeswalker, battle or
//     emblem, and a token only on a frame whose crown is a token design's
//     own, the full-art token's, TODO 4.48, or the 2014–19 arch's gold one,
//     TODO 4.53b — and the crown is published in the colour it would paint);
//   • is it SELECTED — the switch is exactly `true` AND a face draws the
//     crown now (the word is there). So a card that is not legendary never
//     reads as selected, whatever its switch holds (a new card starts with
//     the switch on, NEW_CARD_ANATOMY);
//   • is the anatomy panel's "Legendary crown" switch SHOWN — the entry is
//     offered and a face has the word. While it shows, its on/off IS
//     `selected`: the two controls are one state and cannot disagree;
//   • which face takes the word when the entry is picked on a card with no
//     legendary face (prints: every crowned card is legendary) — on a NEW
//     card only: an edit's or a remix's type line is locked, so there the
//     entry is disabled on a card that is not legendary, and says why.
//
// Un-picking only turns the switch off: the word stays (a legendary card
// without the crown is every pre-2018 legendary print).
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { crownsTokens, frameAnatomyOf, qualifiesForCrown } from "@/lib/cards/anatomy";
import { supertypeHasWord, supertypeWords } from "@/lib/cards/card-display";
import { crownKeyFor } from "@/lib/cards/crown";
import { DEFAULT_DFC_ICON, bodyFor, dfcBodyOf, dfcLookOf, isDfcIconFamily } from "@/lib/cards/dfc";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { CardType, ColorIdentity, FrameTemplate } from "@/types/card";

/** The form values the entry is judged on (FormValues, reshaped). */
export type LegendaryVariationInput = {
  template: FrameTemplate | string | null | undefined;
  cardType: string | null | undefined;
  supertype: string | null | undefined;
  colorIdentity: readonly ColorIdentity[] | null | undefined;
  cost?: string | null;
  /** `frame_style.crown` as the form holds it. */
  crown: unknown;
  /** `frame_style.twoColor`: a pair drawn as its pair master wears the
   *  pair's crown. */
  twoColor?: unknown;
  /** A double-faced card's back face (the ONE crown switch serves both
   *  faces, TODO 5.1d): the family picks the back body. */
  dfcIcon?: unknown;
  backCardType?: string | null;
  backSupertype?: string | null;
  /** The body the FORM derives for the back — creatorBackBodyFor, the
   *  body the live preview draws and the save stores (a Saga back on the
   *  saga back, a saga creature back on its own body, TODO 5.5 (b) / 4.5d
   *  part B, where verified). Absent — and on a battle, whose back is the
   *  ▼ back whenever it is a face of its own (hasBackFace) — the body the
   *  back's type and the family derive (bodyFor). */
  backBody?: FrameTemplate | string | null;
  /** The form holds a back face (`has_back_face`). A BATTLE's back is
   *  optional (TODO 5.5): without one there is no face to crown. Unset
   *  reads as true — every other double-faced card always has its back. */
  hasBackFace?: boolean;
  /** An EDIT or a REMIX: the card's type line is locked (owner decision
   *  2026-09-16, lib/creator/revise.ts — the supertype never leaves the
   *  client), so the entry can't add the word: on a card with no legendary
   *  face it is disabled, with that reason. */
  typeLineLocked?: boolean;
};

export type LegendaryVariation = {
  /** The entry can be picked. */
  available: boolean;
  /** Why it can't, in plain words; null while it can. */
  reason: string | null;
  /** The crown is on and drawn: the entry's pressed state. */
  selected: boolean;
  /** The anatomy panel shows its "Legendary crown" switch (a face has the
   *  word on a frame that draws the crown). */
  switchShown: boolean;
  /** The face whose supertype takes the word "Legendary" when the entry is
   *  picked; null when a face already has it (or the entry is unavailable). */
  addsWordTo: "front" | "back" | null;
};

/** The reasons the entry is disabled with — one line, plain words. */
export const NO_CROWN_REASON = "This frame has no legendary crown";
export const NO_CROWN_COLOUR_REASON = "This frame has no legendary crown in this colour";
export const NOT_LEGENDARY_LOCKED_REASON = "Only a card created as Legendary prints the crown \u2014 rewording the type line here changes the printed words only";

/** The supertype with "Legendary" FIRST, where the prints put it ("Legendary
 *  Artifact Creature", "Legendary Snow Land"); unchanged — its spacing
 *  normalised — when it already says the word. */
export function withLegendaryWord(supertype: string | null | undefined): string {
  const words = supertypeWords(supertype);
  return supertypeHasWord(supertype, "Legendary") ? words.join(" ") : ["Legendary", ...words].join(" ");
}

export function legendaryVariationOf(input: LegendaryVariationInput): LegendaryVariation {
  const profile = getFrameProfile(input.template ?? undefined);
  const anatomy = frameAnatomyOf(input.template);
  const frontType = input.cardType ?? null;
  // The save keeps the switch only on a template that draws the crown
  // (normalizeAnatomy reads the card's OWN template — the front body of a
  // double-faced card), so nothing is offered that the save would drop.
  if (!anatomy.crown) return unavailable(NO_CROWN_REASON);

  // The front: would it draw a crown, legendary and switched on? The ONE
  // overlay rule both renderers draw with answers (crownKeyFor): the card
  // type prints one and the key it would paint is published.
  const frontTypePrints = qualifiesForCrown({ cardType: frontType, supertype: "Legendary" }, crownsTokens(profile));
  const frontCanDraw =
    frontTypePrints &&
    crownKeyFor(
      {
        colorIdentity: input.colorIdentity,
        cost: input.cost ?? null,
        cardType: frontType,
        supertype: withLegendaryWord(input.supertype),
        frameStyle: { crown: true, twoColor: input.twoColor === true },
      },
      profile,
    ) !== null;

  // The back of a double-faced card wears the same switch by its own
  // supertype, on the body the form derives for it (`backBody`:
  // creatorBackBodyFor, the live preview's and the save's — a Saga back's
  // saga body draws no crown, a saga creature back's does), else the body
  // its type and the family derive (bodyFor); a back body that draws none
  // (the ▼ land back, the modal land pair, the saga back) never counts.
  // A battle (TODO 5.5) wears the crown on its back alone — once it has
  // one — and no family (its back is the ▼ back).
  const front = dfcBodyOf(input.template ?? undefined);
  const backBody =
    front?.role === "front" && !(front.battle && input.hasBackFace === false)
      ? input.backBody !== undefined && !front.battle
        ? input.backBody
        : bodyFor(
            front.layout,
            "back",
            input.backCardType || null,
            !front.battle && isDfcIconFamily(input.dfcIcon) ? input.dfcIcon : DEFAULT_DFC_ICON,
            dfcLookOf(input.template ?? undefined),
          )
      : null;
  const backType = (input.backCardType || null) as CardType | null;
  const backCanDraw =
    backBody !== null && frameAnatomyOf(backBody).crown && qualifiesForCrown({ cardType: backType, supertype: "Legendary" });

  if (!frontCanDraw && !backCanDraw) return unavailable(frontTypePrints ? NO_CROWN_COLOUR_REASON : NO_CROWN_REASON);

  const frontHasWord = frontCanDraw && supertypeHasWord(input.supertype, "Legendary");
  const backHasWord = backCanDraw && supertypeHasWord(input.backSupertype, "Legendary");
  const drawn = frontHasWord || backHasWord;
  if (!drawn && input.typeLineLocked === true) return unavailable(NOT_LEGENDARY_LOCKED_REASON);
  return {
    available: true,
    reason: null,
    selected: input.crown === true && drawn,
    switchShown: drawn,
    addsWordTo: drawn ? null : frontCanDraw ? "front" : "back",
  };
}

/**
 * The frame style the creator's LIVE PREVIEW draws: the form's, without a
 * crown switch the save would drop (normalizeAnatomy: the card's own
 * template draws no crown). The renderers gate the crown per FACE, on the
 * body that face draws on — so without this the one card whose back body
 * declares a crown while its own template declares none (a modal LAND front,
 * m15mdfclandfront, with a legendary nonland back on m15mdfcback) previewed
 * a crown on its back that the saved image never had: a new card's switch
 * starts on (NEW_CARD_ANATOMY), and the entry and the switch's row are both
 * off there, so nothing could turn it off. The input itself when the save
 * keeps the switch (every other card).
 */
export function previewFrameStyleOf<T extends { template?: FrameTemplate | string | null; crown?: unknown }>(frameStyle: T): T;
export function previewFrameStyleOf<T extends { template?: FrameTemplate | string | null; crown?: unknown }>(
  frameStyle: T | null | undefined,
): T | null | undefined;
export function previewFrameStyleOf<T extends { template?: FrameTemplate | string | null; crown?: unknown }>(
  frameStyle: T | null | undefined,
): T | null | undefined {
  if (!frameStyle || !("crown" in frameStyle) || frameAnatomyOf(frameStyle.template).crown) return frameStyle;
  const kept = { ...frameStyle };
  delete kept.crown;
  return kept;
}

function unavailable(reason: string): LegendaryVariation {
  return { available: false, reason, selected: false, switchShown: false, addsWordTo: null };
}
