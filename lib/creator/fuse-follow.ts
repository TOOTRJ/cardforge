// ---------------------------------------------------------------------------
// The split frame's fuse dress in the creator (TODO 4.7's fuse; owner
// questions Q1 and Q3 of #873, answered "as recommended"):
//
//   * The follow (Q1). A NEW split card follows its Fuse line onto the fuse
//     dress: once either half's text holds a Fuse line (lib/cards/fuse.ts
//     fuseBarText — the bar's own reading, so the creator moves a card for
//     exactly the line the bar would print) a card on the split frame moves
//     onto the dress, and a card on the dress goes back to split when no
//     half does (fuseFollowFrameFor). Only where the move's SAVE passes the
//     save's own gates (fuseFollowSaveRefusal: the frame gate in the colour
//     frameGateColors names — the first part's own colour where the card
//     names one — the second part's colour gate while each part is in its
//     own colour, and the kind gate — createCardAction's three, in its
//     order): a card is never moved where its save would be refused, and a
//     card whose second part prints in its own colour is moved only where
//     BOTH parts are verified on the dress (the look it has, kept). The
//     creator runs it on the maker's typing alone
//     (components/creator/card-creator-form.tsx): a Variations pick sticks
//     (the token text box's rule, followTokenTextBox), an import, an AI
//     fill or an idea settles it where it lands (the AI never lands a card
//     on the dress — lib/cards/fuse-frame.ts withoutFuseFrames — and an
//     import lands where the import lands it), and an edit or a remix never
//     moves (stored cards keep their frame). An ADDITION: no bump, no sweep,
//     no badge; nothing is stored but the frame the maker saves.
//
//   * The note (Q3). On the dress the Text step says what the bar prints
//     (fuseBarNoteOf): ONE note, "The bar prints your card's Fuse line.", an
//     Add Fuse button while no half holds a Fuse line (withFuseLineAdded:
//     the canonical line appended to the FIRST half's text, an ordinary
//     edit), and one more sentence when the second half holds a DIFFERENT
//     Fuse line, which the bar never draws (it prints the first half's —
//     lib/cards/fuse.ts withFuseBarHalves).
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { frameGateError, partColorGateError } from "@/lib/cards/frame-availability";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { FUSE_LINE_TEXT, fuseBarText, isFuseLine } from "@/lib/cards/fuse";
import { drawsPartColor, frameGateColors } from "@/lib/cards/part-color";
import type { CardKind } from "@/lib/creator/card-kinds";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

/** The split frame and its fuse dress — the two frames the follow moves a
 *  new split card between (TEMPLATE_SKIN_VARIANTS.split; the dress is the
 *  profile with `fuseBar`, lib/cards/fuse-frame.ts isFuseFrame — a test
 *  holds the two together). */
export const FUSE_DRESS = { base: "split", template: "fuse" } as const satisfies {
  base: FrameTemplate;
  template: FrameTemplate;
};

/** True when either half's text holds a Fuse line: the bar would print one
 *  (fuseBarText). The second half counts only while the card has one. */
export function halvesHoldFuseLine(frontRules: string | null | undefined, backRules: string | null | undefined): boolean {
  return fuseBarText(frontRules, backRules) !== null;
}

/**
 * The frame a split card's halves pick (the follow's rule, Q1): on the split
 * frame, the fuse dress once a half holds a Fuse line; on the dress, the
 * split frame once no half does; any other kind or template as it is.
 */
export function fuseFollowFrameFor(kind: CardKind, template: FrameTemplate, holdsFuseLine: boolean): FrameTemplate {
  if (kind !== "split") return template;
  if (template === FUSE_DRESS.base && holdsFuseLine) return FUSE_DRESS.template;
  if (template === FUSE_DRESS.template && !holdsFuseLine) return FUSE_DRESS.base;
  return template;
}

/** What the follow reads of a card to judge its save on another frame — the
 *  fields createCardAction's gates read, in the form's shape. */
export type FuseFollowCard = {
  cardType: string | null | undefined;
  supertype: string | null | undefined;
  subtypes: readonly string[] | null | undefined;
  title: string | null | undefined;
  rulesText: string | null | undefined;
  colorIdentity: readonly ColorIdentity[] | null | undefined;
  /** The card's anatomy switches the gate reads (the part-colour look, its
   *  first part's own colour, a plain-land master). */
  frameStyle:
    | {
        partColor?: boolean | null;
        firstPartColor?: readonly ColorIdentity[] | null;
        plainLandMaster?: boolean | null;
      }
    | null
    | undefined;
  /** The second part's own colour (`back_face.color_identity`; empty = the
   *  card's). */
  backColors: readonly ColorIdentity[] | null | undefined;
};

/**
 * Why a NEW card's save would be refused on `template` (null: it saves) —
 * createCardAction's own gates, in its order, on the card as it stands: the
 * frame gate in the colour the save reads (frameGateColors: the first
 * part's own colour where the look is on and the card names one, else the
 * card's; the look is a new card's default where the card names no switch),
 * the second part's colour gate while the look is on, and the kind gate.
 * What the follow asks before it moves a card either way.
 */
export function fuseFollowSaveRefusal(
  template: FrameTemplate,
  card: FuseFollowCard,
  verifiedKeys: ReadonlySet<string>,
): string | null {
  const partColor = card.frameStyle?.partColor ?? true;
  const style = {
    partColor,
    firstPartColor: card.frameStyle?.firstPartColor ? [...card.frameStyle.firstPartColor] : undefined,
    plainLandMaster: card.frameStyle?.plainLandMaster === true ? (true as const) : undefined,
  };
  const type = { cardType: card.cardType, supertype: card.supertype };
  return (
    frameGateError(template, frameGateColors(template, style, card.colorIdentity), verifiedKeys, type) ??
    (drawsPartColor(template) && partColor !== false ? partColorGateError(template, card.backColors, verifiedKeys) : null) ??
    frameKindGateError(template, {
      cardType: card.cardType,
      supertype: card.supertype,
      subtypes: card.subtypes,
      title: card.title,
      rulesText: card.rulesText,
      ...(card.colorIdentity !== undefined ? { colorIdentity: card.colorIdentity } : {}),
    })
  );
}

/** Every Fuse line of a text, trimmed, as typed (lib/cards/fuse.ts
 *  isFuseLine). */
function fuseLinesOf(text: string | null | undefined): string[] {
  return (text ?? "")
    .split("\n")
    .filter((line) => isFuseLine(line))
    .map((line) => line.trim());
}

/** What the dress's note says (Q3). */
export type FuseBarNoteState = {
  /** No half holds a Fuse line: the bar is empty, and Add Fuse is offered. */
  addFuse: boolean;
  /** The second half holds a Fuse line other than the first half's, which
   *  the bar prints: the second's is not drawn (withFuseBarHalves takes it
   *  out of its box all the same). */
  secondDropped: boolean;
};

/** The note's state for a card's halves (the second only while the card
 *  has one). */
export function fuseBarNoteOf(frontRules: string | null | undefined, backRules: string | null | undefined): FuseBarNoteState {
  const front = fuseLinesOf(frontRules);
  const back = fuseLinesOf(backRules);
  const bar = front[0];
  return {
    addFuse: front.length === 0 && back.length === 0,
    secondDropped: bar !== undefined && back.some((line) => line !== bar),
  };
}

/** The first half's rules text with the canonical Fuse line appended as its
 *  last paragraph (Add Fuse — the Card Ideas' way of keeping the line): the
 *  text's trailing blank lines dropped, nothing else touched. */
export function withFuseLineAdded(text: string | null | undefined): string {
  const kept = (text ?? "").trimEnd();
  return kept ? `${kept}\n${FUSE_LINE_TEXT}` : FUSE_LINE_TEXT;
}
