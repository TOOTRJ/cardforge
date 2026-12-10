// ---------------------------------------------------------------------------
// The back face's gate (TODO 5.2; design 2026-10-02 §4.5, D2, D13) — the ONE
// rule createCardAction, updateCardAction and the Q3 move (dfc-adopt) run a
// back face through before it is stored, so the creator's form, a crafted
// payload, an import (5.4) and the AI deck remix all meet the same gate:
//
//   • a card whose front is NOT a double-faced front body carries no back
//     BODY (a legacy back — the 8 imported DFCs, every inline layout's
//     second panel — is untouched; lib/cards/dfc.ts backBodyError);
//   • a card on a DFC front body NEEDS its back face, typed one of the
//     face types a SAVE takes for the layout (DFC_FACE_TYPES with a body,
//     dfcFaceTypeSavable — wave 1's six and, since the walker faces' editor
//     (TODO 5.13d, lib/cards/walker-faces.ts), a planeswalker — and never a
//     combo print never made: a walker front's back is a walker, the saga
//     front's never one, no spark on the land front nor on a walker front
//     (dfcBackTypeRefusal, dfcFamilyFitsFront);
//   • its body is `bodyFor(layout, "back", back type, family)` — on a
//     create filled in when the payload names none and refused when it
//     names another; the stored template is always the derived one;
//   • on an UPDATE the STORED body wins (the body is structure, like the
//     front's template): a back whose type would derive another body is
//     refused, and only a change of the card's icon family (an edit's
//     `frame_anatomy.dfcIcon`) re-derives it — whatever body the patch
//     resent;
//   • its colour (the back's own, else the front's — stored explicitly) is
//     verified for that body (frameGateError — the front's gate, per
//     colour) and, on a spell body whose `c` is the artifact stand-in,
//     colourless only with "Artifact" on the type line (colorlessFaceFits,
//     design D2) — on a body whose `c` is the SEE-THROUGH frame (the modal
//     back, TODO 5.11a) without it too, once that `c` is ticked again
//     (colorlessFaceAllowed: the verification half); an update re-checks
//     only when the body or the colour changed, as the front's legacy pin;
//   • on an UPDATE of a card whose back HAS a body the STORED colour wins
//     too (owner 2026-10-05: the back's colour is locked like the front's —
//     a colour change moves the back onto another master, which is what the
//     lock exists for): a patch naming another is refused, verified or not
//     and under an admin's preview skip (structure, not verification); one
//     naming none keeps it; the family (frame_anatomy.dfcIcon) stays the ONE
//     look change an edit may make. A back with no stored body — a legacy
//     back, a half-moved row — and a create take the colour as sent;
//   • a transform back saves with no mana cost (withTransformBackShape);
//   • the SPARK icon family (TODO 5.13a, owner Q3) is a walker back's alone:
//     a card wearing it whose back is not a planeswalker is refused
//     (DFC_SPARK_NEEDS_WALKER_BACK) — no body exists for that back;
//   • a walker back body with two heights (WALKER_ROW_TWINS, owner Q5)
//     follows the back's PRINTED rows on every save: the regular box for
//     three rows or fewer, the tall one from four — the one exception to "the
//     stored body wins" (an edit that adds a fourth row moves a stored back
//     onto its tall twin, and back), and only onto a twin published in the
//     back's colour (else the body stays). No walker body has a twin yet.
//   • a BATTLE front (TODO 5.5, DfcProfile.battle) is a transform front
//     whose back is OPTIONAL: a battle with no back saves as one; a back
//     that names NO body — and none is stored — is a LEGACY back, kept as
//     sent (its content drawn on the battle frame, as every battle import
//     before 5.5 stored it); a back that names a body (or whose stored back
//     has one) is a back of its own and meets every rule above, on the
//     ▼ back (the battle wears no family: always the default) — a
//     PLANESWALKER back on the ▼ walker back (MOM #239, TODO 5.13d); one
//     that names no body is refused (never a new legacy back), but where the battle already holds
//     one as a legacy back (its stored back on an edit, its parent's in a
//     remix: an import from before the walker-face drop), which it keeps;
//   • the double-faced SAGA front (TODO 5.5 (b), DfcProfile.saga) is a
//     transform front like any other — its back required, on the body the
//     card's family derives — that dresses a saga (an enchantment) only;
//   • a Saga BACK (TODO 5.5 (b), PR 2: an enchantment back whose subtypes
//     say Saga, on the ▼ family and the bordered look) derives the saga
//     back (`backBodyFor` → `sagadfcback`) where it is published in the
//     colour the back wears, else its type's body as before; on an update
//     the stored body wins as for every back;
//   • a saga CREATURE back (TODO 4.5d, part B: a back whose subtypes say
//     Saga and whose type words say Creature — FIN's summons) derives the
//     saga creature back (`sagacreaturedfcback`) the same way, asked first;
//     short of it, exactly the body it derived before.
//
// Pure: no I/O. The caller fetches the verified keys and decides whether an
// admin's frame preview skips verification.
// ---------------------------------------------------------------------------

import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import {
  DEFAULT_DFC_ICON,
  IXALAN_LAND_BACK_BODY,
  backBodyFor,
  bodyFor,
  colorlessFaceAllowed,
  colorlessFaceFits,
  dfcBodyFaceKind,
  dfcBodyOf,
  dfcFaceKindOf,
  dfcBackTypeRefusal,
  dfcFaceTypeSavable,
  dfcFamilyFitsBack,
  dfcFamilyFitsFront,
  dfcLookOf,
  isBattleFront,
  isDfcBackBody,
  isDfcFaceType,
  isDfcIconFamily,
  withTransformBackShape,
  type DfcIconFamily,
  type DfcLayout,
} from "@/lib/cards/dfc";
import { walkerRowCount, walkerRowTwinBase, walkerRowsTwinFor } from "@/lib/cards/walker-row-twins";
import { typedForMatching } from "@/lib/validation/typed-forms";
import { frameGateError, isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { isTokenPairBack, isTokenPairFront, tokenDesignOf } from "@/lib/cards/token-faces";
import { tokenBackBodyFor } from "@/lib/creator/token-back";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { isArtifactFrameType } from "@/lib/cards/anatomy";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

/** A back face as the actions see it: the 0015 content plus, since 5.0a,
 *  the back's body and colour (lib/validation/card.ts backFaceSchema). */
export type DfcBackFacePayload = {
  title?: string | null;
  cost?: string | null;
  card_type?: string | null;
  supertype?: string | null;
  art_url?: string | null;
  frame_style?: { template?: string } | null;
  color_identity?: readonly ColorIdentity[] | null;
} & Record<string, unknown>;

export type DfcBackGateField =
  | "back_face.frame_style"
  | "back_face.card_type"
  | "back_face.color_identity"
  /** The card's own family on its front (TODO 5.13d: the spark on the land
   *  front, or on a walker front). */
  | "frame_style";

export type DfcBackGateResult =
  | {
      ok: true;
      /** The back face to store: the payload with its derived body, its
       *  explicit colour and its shape (a transform back with no cost); the
       *  payload itself when the card has no DFC front. */
      back: DfcBackFacePayload | null;
      /** The DFC layout the front is, or null for any other card. */
      layout: DfcLayout | null;
      /** A double-sided token's back of its own (TODO 5.5 (c)). */
      tokenPair?: true;
    }
  | {
      ok: false;
      field: DfcBackGateField;
      message: string;
      /** The one refusal an admin's frame preview may override. */
      code?: "unverified";
    };

export type DfcBackGateInput = {
  /** The card's template as it will be stored. */
  frontTemplate: FrameTemplate | string | null | undefined;
  /** The back face as it will be stored (the patch, or the stored one when
   *  an update leaves it alone). */
  back: DfcBackFacePayload | null | undefined;
  /** The card's icon family as it will be stored (frame_style.dfcIcon). */
  family: DfcIconFamily | string | null | undefined;
  /** The card's colour as it will be stored — a back with no colour of its
   *  own takes it. */
  frontColorIdentity: readonly ColorIdentity[] | null | undefined;
  verifiedKeys: ReadonlySet<string>;
  /** An admin's frame preview: the verification gate doesn't apply. */
  skipVerification?: boolean;
  /** An UPDATE: the stored back (its body wins) and whether the family
   *  changed in this patch (the one change that re-derives the body). */
  stored?: {
    back: DfcBackFacePayload | null | undefined;
    familyChanged: boolean;
    /** The card's FRONT template as stored (TODO 5.13d): the legacy pin of a
     *  stored spark holds only while the front stays where it is — an edit
     *  that moves the front (onto the land front) is judged. Absent: the
     *  front is taken as unchanged. */
    frontTemplate?: FrameTemplate | string | null;
  };
  /** A CREATE that remixes a card (its `parent_card_id`): the parent's
   *  template and back as stored — its back's text through the save's
   *  typography, as the sent back's is. A remix of a BATTLE keeps the
   *  parent's LEGACY walker back (a planeswalker back with no body, imported
   *  before the walker-face drop — TODO 5.13a, below) when it sends that
   *  very back; nothing else reads it. */
  parent?: {
    template: FrameTemplate | string | null | undefined;
    back: DfcBackFacePayload | null | undefined;
  } | null;
};

export const DFC_FRONT_HAS_NO_BACK = "This frame has no back face of its own.";
export const DFC_NOT_A_BACK_BODY = "Not a back-face frame.";
export const DFC_NEEDS_BACK_FACE = "A double-faced card needs its back face.";
export const DFC_BACK_TYPE_REFUSED =
  "A back face can be a creature, artifact, enchantment, land, instant, sorcery or planeswalker.";
export const DFC_BACK_BODY_MISMATCH =
  "The back face's frame doesn't match its type and the card's icon family.";
export const DFC_BACK_BODY_SET =
  "The back face's frame is set — its type can't move it onto another frame.";
export const DFC_BACK_COLOR_SET =
  "The back face's colour is set when the card is created, like the front's — to change it, forge a new card.";
export const DFC_NO_BACK_BODY_YET = "No back-face frame exists for this card yet.";
/** An edit that moves a double-faced card's front onto the other look
 *  (borderless / bordered) while its back keeps its stored body (TODO 5.7). */
export const DFC_LOOK_MISMATCH =
  "This card's back face is on the other look's frame — a borderless front needs a borderless back, and a bordered front a bordered one. Keep the front's look, or make a new card.";
export const DFC_COLORLESS_NEEDS_ARTIFACT =
  "A colourless back face needs “Artifact” on its type line — pick a colour.";
export const DFC_COLORLESS_FRONT_NEEDS_ARTIFACT =
  "A colourless double-faced card needs “Artifact” on its type line — pick a colour.";
/** A colourless face on a WALKER body (TODO 5.13b): no colourless or
 *  artifact walker double-faced card was printed, and the bodies have no
 *  colourless master. */
export const DFC_COLORLESS_WALKER = "A planeswalker face on a double-faced card is never colourless — pick a colour.";
/** A colourless face with no Artifact word on a body whose `c` is the
 *  see-through frame (TODO 5.11a) while that frame isn't published yet. */
export const DFC_SEE_THROUGH_UNVERIFIED =
  "The see-through colourless frame isn't available on this double-faced frame yet — pick a colour, or add “Artifact” to the type line.";
export const DFC_FRONT_TYPE_REFUSED =
  "A double-faced card's front can be a creature, artifact, enchantment, land, instant, sorcery or planeswalker.";
export const DFC_BATTLE_FRONT_TYPE_REFUSED = "The battle frame dresses battles only.";
export const DFC_SAGA_FRONT_TYPE_REFUSED = "The double-faced saga frame dresses sagas only.";
/** A double-sided token's back face is a token too (TODO 5.5 (c)). */
export const TOKEN_BACK_TYPE_REFUSED = "A token's back face is a token too.";
export const DFC_FRONT_BODY_MISMATCH =
  "This double-faced frame doesn't dress that card type — the land frame is for lands, the other for everything else.";
/** A planeswalker face on a spell or land body, or another face on a walker
 *  body (TODO 5.13a — reachable once a walker body exists). */
export const DFC_FRONT_WALKER_MISMATCH =
  "This double-faced frame doesn't dress that card type — a planeswalker face has a frame of its own.";
/** The spark icon family over a back that is no planeswalker (owner Q3). */
export const DFC_SPARK_NEEDS_WALKER_BACK =
  "The spark icons are printed only on a card whose back face is a planeswalker — pick another icon pair.";
/** The never-printed combos (TODO 5.13d, #895's note; lib/cards/dfc.ts
 *  dfcBackTypeRefusal / dfcFamilyFitsFront). */
export const DFC_WALKER_FRONT_NEEDS_WALKER_BACK =
  "A planeswalker front turns into a planeswalker — its back face is a planeswalker too.";
export const DFC_SAGA_FRONT_NO_WALKER_BACK =
  "A transforming saga's back face can't be a planeswalker — pick another type.";
export const DFC_SPARK_NOT_ON_LAND_FRONT =
  "The spark icons are never printed on a land front — pick another icon pair, or another front type.";
/** …nor on a PLANESWALKER front (#904, owner Q2): ORI's and M19's spark
 *  fronts are creatures; a walker front over the spark back was never
 *  printed. */
export const DFC_SPARK_NOT_ON_WALKER_FRONT =
  "The spark icons are never printed on a planeswalker front — pick another icon pair, or another front type.";

/** The words of a back type the front refuses (dfcBackTypeRefusal). */
export function dfcBackTypeRefusalMessage(refusal: "walker-front" | "saga-front"): string {
  return refusal === "walker-front" ? DFC_WALKER_FRONT_NEEDS_WALKER_BACK : DFC_SAGA_FRONT_NO_WALKER_BACK;
}

/**
 * The FRONT face's type rule (TODO 5.2): a card on a DFC front body is one
 * of the face types a save takes for its layout (DFC_FACE_TYPES with a
 * body, dfcFaceTypeSavable — the Card step's face-type chips offer nothing
 * else; a planeswalker since walker faces are savable, TODO 5.13d), and on
 * the body its type derives (the land front dresses lands only, a walker
 * front planeswalkers only, the spell front everything else:
 * dfcFrontDressesKind's rule, dfcFaceKindOf). The kind gate can't judge
 * this: a card on a front body IS the double-faced kind whatever its
 * card_type says (kindFromCard — the template wins), so a crafted
 * planeswalker, saga, token or battle front, or a creature on the land
 * front, would pass it. Null when the card may wear the body, else the
 * `frame_style` field error. Any other template: null.
 */
export function dfcFrontTypeError(
  frontTemplate: FrameTemplate | string | null | undefined,
  cardType: string | null | undefined,
): string | null {
  const front = normalizeFrameTemplate(frontTemplate);
  const body = dfcBodyOf(front);
  if (body?.role !== "front") return null;
  // The battle front (TODO 5.5) dresses a battle and nothing else — what
  // the kind gate says of it already (KIND_REQUIRES: the defense shield on
  // the landscape card), said here too so the two never disagree.
  if (body.battle) return cardType === "battle" ? null : DFC_BATTLE_FRONT_TYPE_REFUSED;
  // …and the double-faced saga front (TODO 5.5 (b)) a saga — the Saga
  // kind's card type (LAYOUT_KIND_CARD_TYPES.saga: an enchantment).
  if (body.saga) return cardType === "enchantment" ? null : DFC_SAGA_FRONT_TYPE_REFUSED;
  // (A face type the save doesn't take for the layout — dfcFaceTypeSavable:
  // one with no body — is refused as a type, as it always was.)
  if (!isDfcFaceType(cardType) || !dfcFaceTypeSavable(body.layout, "front", cardType)) return DFC_FRONT_TYPE_REFUSED;
  const faceKind = dfcFaceKindOf(cardType);
  const bodyKind = dfcBodyFaceKind(front);
  if (faceKind !== bodyKind) {
    return faceKind === "walker" || bodyKind === "walker" ? DFC_FRONT_WALKER_MISMATCH : DFC_FRONT_BODY_MISMATCH;
  }
  return null;
}

/**
 * The FRONT face's colourless rule (design D2, the same as the back's): a
 * card on a DFC front body may be colourless only with "Artifact" on its
 * type line, where the body's `c` is the artifact master standing in
 * (colorlessFaceAllowed; the land front has one master under every key and
 * takes any land) — or, on a body whose `c` is the SEE-THROUGH frame (the
 * modal front, TODO 5.11a), without it once that `c` is ticked
 * (seeThroughColorlessKey in `verifiedKeys`; null = verification skipped,
 * an admin's frame preview). Null when the card may wear its colour, else
 * the `color_identity` field error. Any other template: null.
 */
export function dfcFrontColorError(
  frontTemplate: FrameTemplate | string | null | undefined,
  face: { cardType?: string | null; supertype?: string | null },
  colorIdentity: readonly ColorIdentity[] | null | undefined,
  verifiedKeys: ReadonlySet<string> | null,
): string | null {
  const front = normalizeFrameTemplate(frontTemplate);
  if (dfcBodyOf(front)?.role !== "front") return null;
  if (pickFrameColorKey(colorIdentity) !== "c") return null;
  if (colorlessFaceAllowed(front, face, verifiedKeys)) return null;
  if (dfcBodyOf(front)?.walker) return DFC_COLORLESS_WALKER;
  return colorlessFaceFits(front, face) ? DFC_SEE_THROUGH_UNVERIFIED : DFC_COLORLESS_FRONT_NEEDS_ARTIFACT;
}

/** Why a face may NOT wear `c` on `template` (the colour chips' reason), or
 *  null when it may: the Artifact word it lacks, or — on a see-through `c`
 *  (TODO 5.11a) — the frame not ticked yet. */
export function dfcColorlessRefusal(
  template: FrameTemplate | string | null | undefined,
  face: { cardType?: string | null; supertype?: string | null },
  verifiedKeys: ReadonlySet<string> | null,
  role: "front" | "back",
): string | null {
  if (colorlessFaceAllowed(template, face, verifiedKeys)) return null;
  if (dfcBodyOf(template)?.walker) return DFC_COLORLESS_WALKER;
  if (colorlessFaceFits(template, face)) return DFC_SEE_THROUGH_UNVERIFIED;
  return role === "front" ? DFC_COLORLESS_FRONT_NEEDS_ARTIFACT : DFC_COLORLESS_NEEDS_ARTIFACT;
}

/** The family as stored: a named one, else the default (`arrows`). */
export function dfcFamilyOf(value: unknown): DfcIconFamily {
  return isDfcIconFamily(value) ? value : DEFAULT_DFC_ICON;
}

/** The back's own colour, or the front's when it names none. */
function backColourOf(
  back: DfcBackFacePayload | null | undefined,
  frontColorIdentity: readonly ColorIdentity[] | null | undefined,
): ColorIdentity[] {
  const own = back?.color_identity;
  return own && own.length > 0 ? [...own] : [...(frontColorIdentity ?? [])];
}

/** The same colour identity as a SET — a pair resent in another order is
 *  the same colour (updateCardAction's reading of the front's). */
function sameColorIdentity(a: readonly ColorIdentity[], b: readonly ColorIdentity[]): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

/** A back face with its body and colour taken off — what a card keeps of
 *  its back when its front leaves a DFC body (a crafted frame_style patch):
 *  the content, drawn as a legacy back on the new front. */
export function stripBackBody<T extends DfcBackFacePayload>(back: T): Omit<T, "frame_style" | "color_identity"> {
  const { frame_style: _body, color_identity: _colour, ...content } = back;
  void _body;
  void _colour;
  return content;
}

export function resolveDfcBackFace(input: DfcBackGateInput): DfcBackGateResult {
  const front = normalizeFrameTemplate(input.frontTemplate);
  if (isTokenPairFront(front)) return resolveTokenBackFace(input, front);
  const body = dfcBodyOf(front);
  const layout = body?.role === "front" ? body.layout : null;
  const back = input.back ?? null;

  if (!layout) {
    // No back face of its own: a legacy or inline back is untouched; a body
    // on it is refused, whatever it names (lib/cards/dfc.ts backBodyError's
    // rule: the front first).
    if (back?.frame_style?.template) {
      return { ok: false, field: "back_face.frame_style", message: DFC_FRONT_HAS_NO_BACK };
    }
    return { ok: true, back, layout: null };
  }

  // The battle's back is optional (TODO 5.5): none, or a legacy back (no
  // body sent and none stored), is kept as it is — the card stays what it
  // was, one face or a legacy back on the battle frame.
  if (body?.battle) {
    if (!back) return { ok: true, back: null, layout };
    const storedBattleBody = input.stored?.back?.frame_style?.template;
    if (!back.frame_style?.template && !(storedBattleBody && isDfcBackBody(storedBattleBody))) {
      // A body-less PLANESWALKER back is refused here, with the words it
      // always had (TODO 5.13a) — before 5.13a the creator named the ▼ back
      // for it (the spell body, bodyFor's old key) and this gate refused
      // that; with no body named it would have slipped through as a legacy
      // back. Since the walker bodies (5.13b) a walker back that NAMES its
      // body takes the path below like any back; one that names none is
      // still a legacy back, never a new one. A battle that already HAS such
      // a back (imported before the walker-face drop) keeps it on an edit
      // and in a remix, as it always did.
      if (isWalkerFaceType(back.card_type) && !keepsLegacyWalkerBack(input, back)) {
        return { ok: false, field: "back_face.card_type", message: DFC_BACK_TYPE_REFUSED };
      }
      // (Its colour is never drawn — a legacy back draws on the battle's
      // frame and colour — and never stored: as every battle before 5.5.)
      return { ok: true, back: stripBackBody(back) as DfcBackFacePayload, layout: null };
    }
  }
  if (!back) return { ok: false, field: "back_face.frame_style", message: DFC_NEEDS_BACK_FACE };
  const backType = back.card_type ?? null;
  // (A face type the save doesn't take for the layout — dfcFaceTypeSavable:
  // one with no body — is refused as a type, as it always was.)
  if (!isDfcFaceType(backType) || !dfcFaceTypeSavable(layout, "back", backType)) {
    return { ok: false, field: "back_face.card_type", message: DFC_BACK_TYPE_REFUSED };
  }

  // The combos print never made (TODO 5.13d): a walker front over any back
  // but a walker, a walker back under the double-faced saga front.
  const backRefusal = dfcBackTypeRefusal(front, backType);
  if (backRefusal) {
    return { ok: false, field: "back_face.card_type", message: dfcBackTypeRefusalMessage(backRefusal) };
  }

  // A battle wears no family (every battle printed is the plain ▲ / ▼): its
  // back is the default's whatever the key says.
  let family = body?.battle ? DEFAULT_DFC_ICON : dfcFamilyOf(input.family);
  // The spark family is a walker back's alone (TODO 5.13a, owner Q3), and
  // never on the land front (TODO 5.13d) nor on a walker front (#904, owner
  // Q2). A STORED spark an edit leaves where it is — a row a direct API
  // write gave it over another back, or on the land front, before 5.13d; a
  // walker front saved with it between #904 and its refusal — reads as the
  // default family, as it did then (the legacy pin: an edit that touches
  // neither the family nor the front is never newly refused; its face still
  // DRAWS the spark, 5.13b, and its back keeps its stored body below). A
  // create, an edit that sets the family, and an edit that MOVES the front
  // (a crafted frame_style patch onto the land or the walker front, keeping
  // the spark) are judged.
  const frontStays =
    input.stored !== undefined &&
    (input.stored.frontTemplate === undefined || normalizeFrameTemplate(input.stored.frontTemplate) === front);
  if (layout === "transform" && (!dfcFamilyFitsBack(family, backType) || !dfcFamilyFitsFront(family, front))) {
    if (input.stored && !input.stored.familyChanged && frontStays) {
      family = DEFAULT_DFC_ICON;
    } else if (!dfcFamilyFitsBack(family, backType)) {
      return { ok: false, field: "back_face.frame_style", message: DFC_SPARK_NEEDS_WALKER_BACK };
    } else {
      return {
        ok: false,
        field: "frame_style",
        message: dfcBodyFaceKind(front) === "walker" ? DFC_SPARK_NOT_ON_WALKER_FRONT : DFC_SPARK_NOT_ON_LAND_FRONT,
      };
    }
  }
  // The back follows the front's look (TODO 5.7): a borderless front's back
  // is borderless — none yet for a land back or a 2016–22 family.
  const storedBody = input.stored?.back?.frame_style?.template;
  const storedHasBody = Boolean(input.stored && storedBody && isDfcBackBody(storedBody));
  // A Saga back (TODO 5.5 (b), PR 2) derives the saga back where it is
  // published in the colour the back will wear (the stored one on an edit
  // of a back with a body, else its own, else the front's) — or, under an
  // admin's frame preview, wherever it exists; short of that, the body every
  // other back of its type derives (today's), so nothing is refused that was
  // saved before.
  const wornColour = storedHasBody ? backColourOf(input.stored?.back, input.frontColorIdentity) : backColourOf(back, input.frontColorIdentity);
  const storedWins = storedHasBody && !input.stored?.familyChanged;
  // A stored body that stays — the same family, the same back type — is
  // kept whatever is published (below): its derivation never asks the
  // verified list, so an edit that leaves the back alone reads none (a
  // frame-list outage never refuses it; withVerifiedKeysIfConsulted).
  const typeChanged = (input.stored?.back?.card_type ?? null) !== backType;
  const keepsStoredBody = storedWins && !typeChanged;
  // A BATTLE's back is always the ▼ back its type derives (TODO 5.5: the
  // creator's battleBackBodyFor, the remix and the import all name
  // `bodyFor`'s) — never a saga body, whatever its subtypes say: a battle
  // with a Saga back saved on the ▼ back once a saga body was published
  // otherwise met a body it never sent (the independent check of #833).
  const derived = body?.battle
    ? bodyFor(layout, "back", backType, family, dfcLookOf(front))
    : backBodyFor(
        layout,
        {
          cardType: backType,
          supertype: back.supertype,
          subtypes: back.subtypes as readonly string[] | string | null | undefined,
          // (The parchment's GREY master is the colourless land's alone —
          // TODO 5.8: a colourless back whose text adds coloured mana keeps
          // the plain land back.)
          colorIdentity: wornColour,
          rulesText: (back.rules_text as string | null | undefined) ?? null,
        },
        family,
        dfcLookOf(front),
        (template) =>
          keepsStoredBody || Boolean(input.skipVerification) || isFrameComboAvailable(template, pickFrameColorKey(wornColour), input.verifiedKeys),
      );
  if (!derived) return { ok: false, field: "back_face.frame_style", message: DFC_NO_BACK_BODY_YET };

  let template: FrameTemplate;
  if (storedWins && dfcLookOf(storedBody) !== dfcLookOf(front)) {
    // A front moved onto a body of the OTHER look (TODO 5.7: the borderless
    // front over a stored bordered back, or back) would draw two looks on one
    // card: refused — the back's body is structure and stays.
    return { ok: false, field: "back_face.frame_style", message: DFC_LOOK_MISMATCH };
  }
  if (storedWins) {
    // The stored body is structure: a type that would derive another body
    // is refused; the same type keeps the body as stored.
    // (A type its plain body would keep on the stored body — a creature
    // back retyped as a Saga on the ▼ back — is not a move, whether or not
    // the saga back is published: the stored body stays, as the creator
    // draws it.)
    // (A walker back's two heights are one body — owner Q5: its stored
    // height is the rows', below.)
    const sameBody = (a: FrameTemplate | null) => a !== null && walkerRowTwinBase(a) === walkerRowTwinBase(storedBody as FrameTemplate);
    if (typeChanged && !sameBody(derived) && !sameBody(bodyFor(layout, "back", backType, family, dfcLookOf(front)))) {
      return { ok: false, field: "back_face.card_type", message: DFC_BACK_BODY_SET };
    }
    template = storedBody as FrameTemplate;
  } else {
    // A create: the payload's body is the derived one or none (a crafted
    // other is refused). An update that re-derives (the family changed, or
    // the stored back had no body) takes the derived body whatever the
    // patch resent — the server decides, as it does for the stored one.
    const sent = back.frame_style?.template;
    // (Either height of a walker back with two is the derived body — owner
    // Q5: the rows pick it below, whatever was sent.)
    if (!input.stored && sent && walkerRowTwinBase(sent as FrameTemplate) !== walkerRowTwinBase(derived)) {
      return {
        ok: false,
        field: "back_face.frame_style",
        message: isDfcBackBody(sent) ? DFC_BACK_BODY_MISMATCH : DFC_NOT_A_BACK_BODY,
      };
    }
    template = derived;
  }

  // A walker back body with two heights follows the back's PRINTED rows on
  // every save, the stored one included (owner Q5: the one exception to
  // "the stored body wins") — onto a twin published in the colour the back
  // wears (or any, under an admin's preview), else it stays where it is. No
  // walker body has a twin yet (WALKER_ROW_TWINS): nothing moves.
  const rowsTwin = walkerRowsTwinFor(template, walkerRowCount({ rulesText: (back.rules_text as string | null | undefined) ?? null }));
  if (
    rowsTwin !== template &&
    (Boolean(input.skipVerification) || isFrameComboAvailable(rowsTwin, pickFrameColorKey(wornColour), input.verifiedKeys))
  ) {
    template = rowsTwin;
  }

  // The colour: on an UPDATE of a card whose back HAS a body the STORED one
  // wins, as the body does (owner 2026-10-05: locked like the front's) — a
  // patch naming another is refused whatever the verified set says, one
  // naming none keeps it. Else the back's own, or the front's.
  let colour: ColorIdentity[];
  if (storedHasBody) {
    const storedColour = backColourOf(input.stored?.back, input.frontColorIdentity);
    const sent = back.color_identity;
    // The ONE exception (TODO 5.8, owner decision 6 — "Arrows is the way
    // back"): a back that leaves the Ixalan parchment for the plain land
    // back — its family changed off the compass — may be set colourless,
    // the one key that body is published in; the lock holds every other
    // colour change.
    const leavesParchment =
      layout === "transform" &&
      storedBody === IXALAN_LAND_BACK_BODY &&
      template !== IXALAN_LAND_BACK_BODY &&
      template === bodyFor(layout, "back", "land", family, dfcLookOf(front));
    if (leavesParchment && sent && sameColorIdentity(sent, ["colorless"])) {
      colour = ["colorless"];
    } else if (sent && sent.length > 0 && !sameColorIdentity(sent, storedColour)) {
      return { ok: false, field: "back_face.color_identity", message: DFC_BACK_COLOR_SET };
    } else {
      colour = storedColour;
    }
  } else {
    colour = backColourOf(back, input.frontColorIdentity);
  }
  const colourless = pickFrameColorKey(colour) === "c";
  const typeWords = { cardType: backType, supertype: back.supertype };
  if (colourless && !colorlessFaceFits(template, typeWords)) {
    return { ok: false, field: "back_face.color_identity", message: dfcBodyOf(template)?.walker ? DFC_COLORLESS_WALKER : DFC_COLORLESS_NEEDS_ARTIFACT };
  }
  if (!input.skipVerification) {
    // An update re-checks only a changed body or colour (the front's
    // legacy-pin rule: a card on a since-withdrawn combo stays editable).
    const storedColour = input.stored
      ? backColourOf(input.stored.back, input.frontColorIdentity)
      : null;
    // On `c` the master a face wears follows its Artifact word (the modal
    // bodies' see-through `c`, TODO 5.11a — an artifact face wears `a`):
    // a back that gains or loses the word moves onto the other master, so
    // it is a change (the front's seeThroughPinned rule).
    const storedArtifact = input.stored
      ? isArtifactFrameType({ cardType: input.stored.back?.card_type ?? null, supertype: input.stored.back?.supertype ?? null })
      : false;
    const unchanged =
      input.stored !== undefined &&
      storedBody === template &&
      storedColour !== null &&
      pickFrameColorKey(storedColour) === pickFrameColorKey(colour) &&
      (!colourless || storedArtifact === isArtifactFrameType(typeWords));
    if (!unchanged) {
      const gateError = frameGateError(template, colour, input.verifiedKeys);
      if (gateError) {
        return { ok: false, field: "back_face.color_identity", message: gateError, code: "unverified" };
      }
      // A colourless back with no Artifact word on a see-through `c` (the
      // modal back, TODO 5.11a): only once that `c` is ticked again.
      if (colourless && !colorlessFaceAllowed(template, typeWords, input.verifiedKeys)) {
        return { ok: false, field: "back_face.color_identity", message: DFC_SEE_THROUGH_UNVERIFIED, code: "unverified" };
      }
    }
  }

  return {
    ok: true,
    layout,
    back: withTransformBackShape(
      { ...back, frame_style: { template }, color_identity: colour },
      layout,
    ),
  };
}

/** A face typed as a planeswalker (TODO 5.13a). */
function isWalkerFaceType(cardType: unknown): boolean {
  return typeof cardType === "string" && dfcFaceKindOf(cardType) === "walker";
}

/** A body-less planeswalker back — a legacy walker back. */
function isLegacyWalkerBack(back: DfcBackFacePayload | null | undefined): back is DfcBackFacePayload {
  return Boolean(back && !back.frame_style?.template && typeof back.card_type === "string" && dfcFaceKindOf(back.card_type) === "walker");
}

/** A face's words, folded for a comparison: trimmed, runs of white space
 *  as one, the printed quotes and dashes as typed (typedForMatching), an
 *  empty value as none; subtypes as one line, a list or a text. */
function faceWords(back: DfcBackFacePayload): string[] {
  const text = (value: unknown) => typedForMatching(typeof value === "string" ? value : value == null ? "" : String(value)).replace(/\s+/g, " ").trim();
  const subtypes = back.subtypes;
  return [
    text(back.card_type),
    text(back.title),
    text(back.supertype),
    text(Array.isArray(subtypes) ? subtypes.join(" ") : subtypes),
    text(back.rules_text),
    text(back.loyalty),
  ];
}

/** A battle keeps a legacy walker back it already HOLDS (TODO 5.13a): on an
 *  edit, its stored back is one; in a remix, the parent is a battle whose
 *  stored back is one and the sent back is that very back — its card type
 *  and words. */
function keepsLegacyWalkerBack(input: DfcBackGateInput, back: DfcBackFacePayload): boolean {
  if (input.stored) return isLegacyWalkerBack(input.stored.back);
  const parent = input.parent;
  if (!parent || !isBattleFront(normalizeFrameTemplate(parent.template)) || !isLegacyWalkerBack(parent.back)) return false;
  const sent = faceWords(back);
  return faceWords(parent.back).every((word, i) => word === sent[i]);
}

/** A double-sided token's back (TODO 5.5 (c)): see the header. */
function resolveTokenBackFace(input: DfcBackGateInput, front: FrameTemplate): DfcBackGateResult {
  const back = input.back ?? null;
  if (!back) return { ok: true, back: null, layout: null };
  const storedBody = input.stored?.back?.frame_style?.template;
  const storedHasBody = Boolean(input.stored && storedBody && isTokenPairBack(front, storedBody));
  const sent = back.frame_style?.template;
  // No body sent and none stored: a body-less back, kept as it came — what
  // the `!layout` path keeps on any other front.
  if (!sent && !storedHasBody) return { ok: true, back, layout: null };
  // (A body sent for the OTHER design is no refusal: the front moved there
  // — a remix's textless guard puts a full-art token onto the arch — and
  // the body below is derived for the front as it is stored.)
  if (sent && !storedHasBody && tokenDesignOf(sent) === null) {
    return { ok: false, field: "back_face.frame_style", message: DFC_NOT_A_BACK_BODY };
  }
  if ((back.card_type ?? null) !== "token") {
    return { ok: false, field: "back_face.card_type", message: TOKEN_BACK_TYPE_REFUSED };
  }
  // The colour: on an update of a back with a body the STORED one wins (the
  // lock, as every back's); else its own, or the front's.
  let colour: ColorIdentity[];
  if (storedHasBody) {
    const storedColour = backColourOf(input.stored?.back, input.frontColorIdentity);
    const sentColour = back.color_identity;
    if (sentColour && sentColour.length > 0 && !sameColorIdentity(sentColour, storedColour)) {
      return { ok: false, field: "back_face.color_identity", message: DFC_BACK_COLOR_SET };
    }
    colour = storedColour;
  } else {
    colour = backColourOf(back, input.frontColorIdentity);
  }
  // The body: the stored one on an update (structure, like the front's
  // template, which an edit never sends); else the one the back's words and
  // text derive in the front's design — whatever was sent.
  const template = storedHasBody
    ? (storedBody as FrameTemplate)
    : tokenBackBodyFor(front, {
        supertype: back.supertype as string | null | undefined,
        subtypes: back.subtypes as readonly string[] | string | null | undefined,
        rulesText: back.rules_text as string | null | undefined,
        flavorText: back.flavor_text as string | null | undefined,
        power: back.power as string | null | undefined,
        toughness: back.toughness as string | null | undefined,
        colorIdentity: colour,
      }, input.skipVerification ? null : input.verifiedKeys);
  if (!template) return { ok: false, field: "back_face.frame_style", message: DFC_NO_BACK_BODY_YET };
  if (!input.skipVerification) {
    // An update re-checks only a changed body or colour (the legacy pin).
    const unchanged =
      storedHasBody &&
      storedBody === template &&
      pickFrameColorKey(backColourOf(input.stored?.back, input.frontColorIdentity)) === pickFrameColorKey(colour);
    if (!unchanged) {
      const gateError = frameGateError(template, colour, input.verifiedKeys);
      if (gateError) {
        return { ok: false, field: "back_face.color_identity", message: gateError, code: "unverified" };
      }
    }
  }
  // A token prints no mana cost: the back saves with none.
  const { cost: _cost, ...content } = back;
  void _cost;
  return {
    ok: true,
    layout: null,
    tokenPair: true,
    back: { ...content, frame_style: { template }, color_identity: colour },
  };
}

/** True when a public save of this card would have an empty back window —
 *  a DFC front whose back has no art (design D13: the front's "no artwork →
 *  no gallery" rule on both faces; a legacy back keeps today's rule). */
export function dfcBackArtMissing(
  frontTemplate: FrameTemplate | string | null | undefined,
  back: DfcBackFacePayload | null | undefined,
): boolean {
  const front = normalizeFrameTemplate(frontTemplate);
  // A double-sided token (TODO 5.5 (c)): a back of its own needs its picture.
  if (isTokenPairFront(front)) return isTokenPairBack(front, back?.frame_style?.template) && !back?.art_url;
  const body = dfcBodyOf(front);
  if (body?.role !== "front") return false;
  // A battle's back is optional (TODO 5.5): only a back of its own — one
  // with a body — must have its picture; none, or a legacy back, keeps
  // today's rule (the front's art alone).
  if (body.battle && !(back?.frame_style?.template && isDfcBackBody(back.frame_style.template))) return false;
  return !back?.art_url;
}
