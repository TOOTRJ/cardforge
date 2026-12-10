// ---------------------------------------------------------------------------
// The split frame's fuse dress in the creator (TODO 4.7's fuse; owner
// questions Q1 and Q3 of #873, answered "as recommended"):
//
//   * The follow (Q1). A NEW split card follows its Fuse line onto the fuse
//     dress: while either half's text holds a Fuse line (lib/cards/fuse.ts
//     fuseBarText — the bar's own reading, so the creator moves a card for
//     exactly the line the bar would print) the card wears the dress, and
//     the split frame while no half does — each only where its SAVE passes
//     the save's own gates (fuseFollowSaveRefusal: the frame gate in the
//     colour frameGateColors names — the first part's own colour where the
//     card names one — the second part's colour gate while each part is in
//     its own colour, and the kind gate — createCardAction's three, in its
//     order). The answer is a function of the card as it stands
//     (fuseFollowTarget): the same card lands on the same frame whatever
//     order its text, cost and colours were typed in. A card whose second
//     part prints in its own colour wears the dress only where BOTH parts
//     are verified there — the colour its cost asks for, never a dress that
//     would quietly draw that half in the card's colour instead (the look
//     it has, kept: the protective reading of Q1) — and a card the gates
//     keep off both frames stays where it is. The creator runs it on the
//     maker's typing alone (components/creator/card-creator-form.tsx), one
//     step at a time (fuseFollowStep, the token text box's rule,
//     followTokenTextBox): it moves only a frame it would itself have chosen
//     for the inputs before the edit, so a frame an import, an idea or an AI
//     fill settled on (an AI fill where its plan landed it — the dress or,
//     short of it, split: lib/ai/fuse-design.ts — and an import where the
//     import lands it) stands until the maker's own edits change the
//     answer to it, and an edit undone (the inputs back to the settled ones)
//     never moves anything. A Variations pick sticks; an edit or a remix
//     never moves (stored cards keep their frame); and while the maker types
//     in a box the follow waits (FUSE_FOLLOW_SETTLE_MS after the last
//     keystroke, or the box's blur), so the frame never flips under the
//     caret. An ADDITION: no bump, no sweep, no badge; nothing is stored but
//     the frame the maker saves.
//
//   * The note (Q3). On the dress the Text step says what the bar prints
//     (fuseBarNoteOf): ONE note, "The bar prints your card's Fuse line.", an
//     Add Fuse button while no half holds a Fuse line (withFuseLineAdded:
//     the canonical line appended to the FIRST half's text, an ordinary
//     edit), and one more sentence naming every Fuse line the bar never
//     draws (it prints ONE line — the first half's first, else the second
//     half's first — and lib/cards/fuse.ts withFuseBarHalves takes every
//     Fuse line out of the boxes).
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { frameGateError, isFrameComboAvailable, partColorGateError } from "@/lib/cards/frame-availability";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import { FUSE_LINE_TEXT, fuseBarText, isFuseLine } from "@/lib/cards/fuse";
import { drawsPartColor, frameGateColors, partColorFromCost } from "@/lib/cards/part-color";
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

/** How long the follow waits after the last change of the halves' text
 *  before it moves the card (L2 of #877's check and re-check): typing the
 *  line key by key passes through "Fuse" (a Fuse line), "Fuse (" (none) and
 *  the whole line (one again), and the frame must never flip while the
 *  maker is still typing — so EVERY keystroke restarts a wait that is
 *  pending, a pause of this long ends it, and a field losing focus, or any
 *  other input of the follow changing, acts at once. */
export const FUSE_FOLLOW_SETTLE_MS = 400;

/** True when either half's text holds a Fuse line: the bar would print one
 *  (fuseBarText). The second half counts only while the card has one. */
export function halvesHoldFuseLine(frontRules: string | null | undefined, backRules: string | null | undefined): boolean {
  return fuseBarText(frontRules, backRules) !== null;
}

/**
 * The frame a split card's halves ask for (the follow's rule, Q1): on the
 * split frame, the fuse dress once a half holds a Fuse line; on the dress,
 * the split frame once no half does; any other kind or template as it is.
 * What the halves ASK; fuseFollowTarget is what the card lands on.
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
 *
 * `verifiedKeys` is the creator's pickable set — in an admin's frame
 * preview, verified ∪ previewed: a frame combo only previewed saves as a
 * flagged frame preview, which the server does not gate. The second part's
 * colour is judged on `partColorKeys` (default `verifiedKeys`): the set
 * createCardAction itself gates it with — the PUBLISHED one when the save is
 * no preview (L1 of #877's check: a save whose frame combo is published is
 * no preview, and the server refuses a second part's colour that is only
 * previewed).
 */
export function fuseFollowSaveRefusal(
  template: FrameTemplate,
  card: FuseFollowCard,
  verifiedKeys: ReadonlySet<string>,
  partColorKeys: ReadonlySet<string> = verifiedKeys,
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
    (drawsPartColor(template) && partColor !== false ? partColorGateError(template, card.backColors, partColorKeys) : null) ??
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

/** The card's second part as the follow reads its colour. */
export type FuseFollowSecondPart = {
  /** `back_face.color_identity` as the form holds it now. */
  colors: readonly ColorIdentity[];
  /** `back_face.cost`. */
  cost: string | null | undefined;
  /** The colour is still the cost's to fill (useSecondPartColorFollow:
   *  untouched by the maker, not an import's or a stored one): on any frame
   *  it becomes the cost's colour where that colour is verified there, else
   *  the card's own (empty). */
  followsCost: boolean;
};

/** The second part's colour the card ASKS for: its cost's while the colour
 *  follows the cost, else the one it holds. */
export function intendedSecondPartColors(part: FuseFollowSecondPart | null): readonly ColorIdentity[] | null {
  if (!part) return null;
  return part.followsCost ? partColorFromCost(part.cost) : part.colors;
}

/** The second part's colour the card would carry on `template`: the cost's
 *  where it follows the cost and that colour is verified there, else none —
 *  what useSecondPartColorFollow fills, on its own set (`fillKeys`). */
function secondPartColorsOn(
  template: FrameTemplate,
  part: FuseFollowSecondPart | null,
  fillKeys: ReadonlySet<string>,
): readonly ColorIdentity[] | null {
  if (!part) return null;
  if (!part.followsCost) return part.colors;
  const fromCost = partColorFromCost(part.cost);
  return fromCost.length > 0 && isFrameComboAvailable(template, pickFrameColorKey([...fromCost]), fillKeys) ? fromCost : [];
}

/** The follow's view of a card (fuseFollowTarget). */
export type FuseFollowState = {
  kind: CardKind;
  /** The frame the card wears. */
  template: FrameTemplate;
  /** Either half's text holds a Fuse line (halvesHoldFuseLine). */
  holdsFuseLine: boolean;
  card: Omit<FuseFollowCard, "backColors">;
  /** The second part; null when the card has none. */
  secondPart: FuseFollowSecondPart | null;
};

/** The verified sets the follow judges with. */
export type FuseFollowKeys = {
  /** The creator's pickable set (in a frame preview, verified ∪ previewed):
   *  the frame gate's, and the one the colour follow fills from. */
  pickable: ReadonlySet<string>;
  /** The set createCardAction gates a save that is no frame preview with
   *  (the published one; the same set outside a frame preview). */
  published: ReadonlySet<string>;
  /** Whether `card`'s save on `template` would carry the FRAME PREVIEW
   *  flag (the creator's own answer, previewSaveFor / isFramePreviewSave —
   *  the payload's `frame_preview`, which the server trusts for an admin):
   *  createCardAction gates no verification on such a save, so both gates
   *  read the pickable set there; every other save is gated on the
   *  published set. Asked of the card BEING JUDGED — its own colour and
   *  frame style — never the form's card of the moment: a step judges the
   *  inputs before an edit too (the #877 re-check's PREV). Absent: never
   *  (every account but an admin's preview, where the two sets are one). */
  previewSave?: (template: FrameTemplate, card: FuseFollowState["card"]) => boolean;
};

/**
 * The frame a NEW split card lands on (Q1) — a function of the card as it
 * stands, so the order it was typed in never matters (M1 of #877's check):
 *
 *   – while a half holds a Fuse line: the dress, where its save passes with
 *     the second part in the colour it ASKS for (intendedSecondPartColors:
 *     its cost's while it follows the cost — the dress never draws that
 *     half in the card's colour instead), judged on the published set;
 *   – otherwise (no line, or the dress refused): the split frame, where its
 *     save passes with the second part as the colour follow would leave it
 *     there (the cost's colour where split is verified in it, else none);
 *   – neither: the frame the card wears.
 *
 * Any other kind, or a split-kind card on another frame (a pick of the
 * maker's or an import's), as it is.
 */
export function fuseFollowTarget(state: FuseFollowState, keys: FuseFollowKeys): FrameTemplate {
  const { kind, template } = state;
  if (kind !== "split" || (template !== FUSE_DRESS.base && template !== FUSE_DRESS.template)) return template;
  // Both gates on the set the action will gate with (L1 of #877's check
  // and its re-check): a save the creator flags as a frame preview is not
  // gated at all — the pickable set, so the creator's own offer — and any
  // other save is gated on the PUBLISHED set, in the colours the action
  // reads (frameGateColors: the first part's own colour where the card
  // names one).
  const saves = (on: FrameTemplate, backColors: readonly ColorIdentity[] | null) => {
    const gateKeys = keys.previewSave?.(on, state.card) ? keys.pickable : keys.published;
    return fuseFollowSaveRefusal(on, { ...state.card, backColors }, gateKeys, gateKeys) === null;
  };
  if (state.holdsFuseLine && saves(FUSE_DRESS.template, intendedSecondPartColors(state.secondPart))) return FUSE_DRESS.template;
  if (saves(FUSE_DRESS.base, secondPartColorsOn(FUSE_DRESS.base, state.secondPart, keys.pickable))) return FUSE_DRESS.base;
  return template;
}

/** The follow's view of a card without its frame — what fuseFollowStep
 *  compares across an edit. */
export type FuseFollowInputs = Omit<FuseFollowState, "template">;

/**
 * Where ONE change of the card's inputs moves it (the follow's step, N1 of
 * #877's re-check — the token text box's rule, followTokenTextBox): the
 * follow moves only a frame it would itself have chosen for the inputs the
 * frame was last judged on (`previous`). A frame it did not choose — one an
 * import, an idea or an AI fill settled on, or a Frame-section pick that
 * disagrees with the halves — stands until the maker's own edits change the
 * follow's answer to the frame it wears; from then on it follows. And a
 * net-zero round trip never moves anything: while the inputs are back to the
 * ones the card was settled with (`settledHere`), the frame stays.
 *
 * For a card the maker typed the frame always agrees (every step moves it
 * where the follow says), so the answer is fuseFollowTarget's on the inputs
 * as they stand: the order of the typing never matters (M1).
 */
export function fuseFollowStep(
  input: { template: FrameTemplate; previous: FuseFollowInputs; next: FuseFollowInputs; settledHere: boolean },
  keys: FuseFollowKeys,
): FrameTemplate {
  const { template } = input;
  if (input.settledHere) return template;
  if (fuseFollowTarget({ ...input.previous, template }, keys) !== template) return template;
  return fuseFollowTarget({ ...input.next, template }, keys);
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
  /** The half whose Fuse line the bar prints (its first one), or null. */
  barHalf: "first" | "second" | null;
  /** How many Fuse lines of each half the bar never draws: every one but
   *  the bar's own words (withFuseBarHalves takes them all out of the
   *  boxes; a line that says exactly what the bar prints is drawn there). */
  undrawn: { first: number; second: number };
};

/** The note's state for a card's halves (the second only while the card
 *  has one). */
export function fuseBarNoteOf(frontRules: string | null | undefined, backRules: string | null | undefined): FuseBarNoteState {
  const front = fuseLinesOf(frontRules);
  const back = fuseLinesOf(backRules);
  const bar = front[0] ?? back[0];
  return {
    addFuse: bar === undefined,
    barHalf: front.length > 0 ? "first" : back.length > 0 ? "second" : null,
    undrawn: {
      first: front.filter((line) => line !== bar).length,
      second: back.filter((line) => line !== bar).length,
    },
  };
}

/** The first half's rules text with the canonical Fuse line appended as its
 *  last paragraph (Add Fuse — the Card Ideas' way of keeping the line): the
 *  text's trailing blank lines dropped, nothing else touched. */
export function withFuseLineAdded(text: string | null | undefined): string {
  const kept = (text ?? "").trimEnd();
  return kept ? `${kept}\n${FUSE_LINE_TEXT}` : FUSE_LINE_TEXT;
}
