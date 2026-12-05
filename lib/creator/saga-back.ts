// ---------------------------------------------------------------------------
// A Saga BACK face in the creator (TODO 5.5 (b), PR 2) — and every other
// back body a face derives where it is published (the saga creature back,
// TODO 4.5d part B; the Ixalan parchment land back, TODO 5.8).
//
// A transform card whose back face is a Saga — an enchantment back whose
// subtypes say Saga (MOM's praetors, LCI #189 Huatli) — draws its back on
// the double-faced saga back (`sagadfcback`: the saga's chapter rail under
// the ▼ back's dark bars) once that body is published in the colour the
// back wears; short of that, on the body its type derives, as before. A
// Saga back whose type words say Creature (FIN's summons, TODO 4.5d part B)
// draws on the saga creature back (`sagacreaturedfcback`) the same way.
// The server's gate decides the same way (lib/cards/dfc-gate.ts
// resolveDfcBackFace, `backBodyFor`), so the body the form derives — for the
// live preview and the save's payload — is the body the server stores.
//
// On an EDIT the stored body wins, as for every back: a back saved on the
// ▼ back before the saga back was published keeps it (and a saga back keeps
// its saga body) until the card's icon family changes, which re-derives it.
//
// Pure: no React, no form state.
// ---------------------------------------------------------------------------

import {
  IXALAN_LAND_BACK_BODY,
  SAGA_BACK_BODY,
  SAGA_CREATURE_BACK_BODY,
  backBodyFor,
  isDfcBackBody,
  ixalanLandBackBodyFor,
  sagaBackBodyFor,
  sagaCreatureBackBodyFor,
  type DfcIconFamily,
  type DfcLayout,
  type DfcLook,
} from "@/lib/cards/dfc";
import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

export function creatorBackBodyFor(input: {
  mode: "create" | "edit" | "remix";
  layout: DfcLayout;
  backType: string | null | undefined;
  /** The back's subtypes — the form's text or a stored list. */
  backSubtypes: readonly string[] | string | null | undefined;
  /** The back's supertype words ("Legendary Enchantment"): a Creature word
   *  there makes a Saga back a saga creature (TODO 4.5d, part B). */
  backSupertype?: string | null;
  family: DfcIconFamily;
  look: DfcLook;
  backColorIdentity: readonly ColorIdentity[] | null | undefined;
  frontColorIdentity: readonly ColorIdentity[] | null | undefined;
  /** The back's rules text — with the colour it wears, the Ixalan
   *  parchment's grey master is the colourless land's alone (TODO 5.8, the
   *  server gate's rule); left out, the family's answer alone. */
  backRulesText?: string | null;
  verifiedKeys: ReadonlySet<string>;
  /** The card being edited: its back's stored body and its family as saved. */
  storedBackTemplate?: string | null;
  storedFamily?: DfcIconFamily | null;
}): FrameTemplate | null {
  const face = { cardType: input.backType || null, supertype: input.backSupertype ?? null, subtypes: input.backSubtypes };
  const saga = sagaBackBodyFor(input.layout, face.cardType, input.backSubtypes, input.family, input.look);
  const sagaCreature = sagaCreatureBackBodyFor(input.layout, face, input.family, input.look);
  // …and the Ixalan parchment land back (TODO 5.8): a compass-family land
  // back saved on the plain land back before the parchment was published
  // keeps it, as the server's gate keeps it, until the family changes.
  const parchment = ixalanLandBackBodyFor(input.layout, face, input.family, input.look);
  const stored = input.storedBackTemplate;
  if (
    input.mode === "edit" &&
    stored &&
    isDfcBackBody(stored) &&
    (stored === SAGA_BACK_BODY ||
      stored === SAGA_CREATURE_BACK_BODY ||
      stored === IXALAN_LAND_BACK_BODY ||
      saga !== null ||
      sagaCreature !== null ||
      parchment !== null) &&
    (input.storedFamily ?? null) === input.family
  ) {
    return stored as FrameTemplate;
  }
  const colour =
    input.backColorIdentity && input.backColorIdentity.length > 0 ? input.backColorIdentity : input.frontColorIdentity;
  return backBodyFor(
    input.layout,
    input.backRulesText === undefined
      ? face
      : { ...face, colorIdentity: colour ? [...colour] : [], rulesText: input.backRulesText },
    input.family,
    input.look,
    (template) => isFrameComboAvailable(template, pickFrameColorKey(colour ? [...colour] : undefined), input.verifiedKeys),
  );
}
