// ---------------------------------------------------------------------------
// Double-faced cards (DFC) — the pure vocabulary (TODO 5.0a; design
// 2026-10-02, design-next/5/final.md §2.1, §3.1, D2, D6).
//
// A DFC has two printed FACES: a transform card (ISD, SOI, MID, BOT…) or a
// modal double-faced card (ZNR, KHM, STX…). ONE card row holds both (owner
// decision Q1): the front is the card, the back is `cards.back_face` with
// its own body (`frame_style.template`) and colour. A two-part layout (flip,
// split, aftermath, adventure) is ONE face whose master paints a second
// panel — not a DFC (templatePaintsSecondFace, lib/creator/card-kinds.ts).
//
// Bodies are profiles whose PROFILES entry declares `dfc` (FrameProfile.dfc,
// lib/cards/template-layout.ts): a FRONT body is a card's template, a BACK
// body is the back face's and is never a front. 5.1a brought the five
// transform bodies (`m15dfcfront`, `m15dfcback` — the ▼-right back, the
// default — `m15dfcbackleft` — the 2016–22 back — and the land pair);
// 5.1b the four modal ones (`m15mdfcfront` / `m15mdfcback` and their land
// pair — one back per face kind, whatever the family: the housing has
// none). Additions: no stored card's look changes.
//
// Pure and client-safe: the creator, the actions, the import, the remix and
// both renderers read these same functions.
// ---------------------------------------------------------------------------

import { isArtifactFrameType, type FrameTypeInfo } from "@/components/cards/frame-layer";
import { DFC_ICON_GLYPHS, dfcIconGlyph } from "@/lib/cards/dfc-icons";
import type { CardFace } from "@/lib/cards/card-face";
import { getFrameProfile, type DfcProfile } from "@/lib/cards/template-layout";
import { isTokenPairBack, isTokenPairFront } from "@/lib/cards/token-faces";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { landManaColorIdentity } from "@/lib/cards/land-mana-colour";
import { SAVED_DFC_ICON_FAMILY_VALUES, WALKER_FACES_SAVABLE } from "@/lib/cards/walker-faces";
import {
  DFC_ICON_FAMILY_VALUES,
  FRAME_TEMPLATE_VALUES,
  SAVABLE_DFC_ICON_FAMILY_VALUES,
  type CardType,
  type ColorIdentity,
  type DfcIconFamily,
  type FrameTemplate,
} from "@/types/card";

export { DFC_ICON_FAMILY_VALUES, DFC_ICON_GLYPHS, dfcIconGlyph, type DfcIconFamily, type DfcProfile };

export type DfcLayout = DfcProfile["layout"];
export type DfcRole = DfcProfile["role"];
/** A body's look (TODO 5.7): the bordered M15 bodies, or the dark
 *  borderless ones. A card's back follows its FRONT's look. */
export type DfcLook = "bordered" | "borderless";
export const DEFAULT_DFC_LOOK: DfcLook = "bordered";

/** The look of a DFC body (a front's decides its back's): `borderless` for
 *  the borderless bodies, `bordered` for every other template. */
export function dfcLookOf(template: FrameTemplate | string | null | undefined): DfcLook {
  return dfcBodyOf(template)?.look === "borderless" ? "borderless" : "bordered";
}

/** The face types a double-faced card's EITHER face may be: wave 1's six
 *  (TODO 5.2) and, since TODO 5.13a, the planeswalker — a face of its own
 *  KIND, drawn only on a walker body (dfcFaceKindOf; DfcProfile.walker). Sagas
 *  and battles are their own bodies (5.5). What the Card step's face-type row
 *  and the back-face panel's type chips offer and what the server's gates
 *  admit is the subset that HAS a body (dfcFaceTypeHasBody): no walker body
 *  exists until 5.13b / 5.13c, so a planeswalker face is offered nowhere and
 *  refused as before (and the kinds' LAYOUT_KIND_CARD_TYPES keep the six
 *  until a walker front gives their templates a loyalty slot). */
export const DFC_FACE_TYPES = ["creature", "artifact", "enchantment", "land", "instant", "sorcery", "planeswalker"] as const satisfies readonly CardType[];
export type DfcFaceType = (typeof DFC_FACE_TYPES)[number];

/** Wave 1's six face types — every face type but the planeswalker: what the
 *  AI designs on either face (owner Q10, TODO 5.13: the AI designs no walker
 *  face — lib/ai/dfc-design.ts) and what the Q3 move adopts (lib/cards/
 *  dfc-adopt.ts). */
export const DFC_NON_WALKER_FACE_TYPES = ["creature", "artifact", "enchantment", "land", "instant", "sorcery"] as const satisfies readonly DfcFaceType[];

export function isDfcFaceType(value: unknown): value is DfcFaceType {
  return typeof value === "string" && (DFC_FACE_TYPES as readonly string[]).includes(value);
}

/** The KIND of face a body dresses, by the face's card type: a land face
 *  wears the land bodies, a planeswalker face the walker bodies (TODO 5.13a),
 *  every other face the spell bodies — the key of the body tables below. */
export type DfcFaceKind = "land" | "spell" | "walker";

/** The face kind a card type is (see DfcFaceKind). */
export function dfcFaceKindOf(faceType: string | null | undefined): DfcFaceKind {
  if (faceType === "land") return "land";
  if (faceType === "planeswalker") return "walker";
  return "spell";
}

/** The face kind a BODY dresses (`DfcProfile.land` / `.walker`), or null
 *  when the template is no double-faced body. */
export function dfcBodyFaceKind(template: FrameTemplate | string | null | undefined): DfcFaceKind | null {
  const body = dfcBodyOf(template);
  if (!body) return null;
  return body.land ? "land" : body.walker ? "walker" : "spell";
}

/** The family a transform card wears when its `frame_style.dfcIcon` names
 *  none — today's ▲ / ▼ with the ▼ at the right, every transform printed
 *  since 2022-11 (owner decision Q5, 2026-10-02). */
export const DEFAULT_DFC_ICON: DfcIconFamily = "arrows";

/** Whether a stored or sent `frame_style.dfcIcon` READS as a family on the
 *  SAVE side — one the save takes (lib/cards/walker-faces.ts
 *  SAVED_DFC_ICON_FAMILY_VALUES: the spark too since walker faces are
 *  savable, TODO 5.13d) — the gate's dfcFamilyOf, anatomy's normalizer, the
 *  creator and the AI ask this. What a face DRAWS asks
 *  isDrawnDfcIconFamily. */
export function isDfcIconFamily(value: unknown): value is DfcIconFamily {
  return typeof value === "string" && (SAVED_DFC_ICON_FAMILY_VALUES as readonly string[]).includes(value);
}

/** Whether a stored `frame_style.dfcIcon` DRAWS as a family: every family
 *  some back body exists for (SAVABLE_DFC_ICON_FAMILY_VALUES) — the spark
 *  since 5.13b (its riders are published: the admin compare page draws
 *  ORI's fronts with it). A row a direct write gave "spark" therefore draws
 *  the spark where it drew the ▲ before (lib/cards/faces.ts dfcIconOf). */
export function isDrawnDfcIconFamily(value: unknown): value is DfcIconFamily {
  return typeof value === "string" && (SAVABLE_DFC_ICON_FAMILY_VALUES as readonly string[]).includes(value);
}

/** The family only a WALKER back wears (TODO 5.13a, owner Q3): Magic Origins'
 *  spark / planeswalker pair is printed on no card whose back is not a
 *  planeswalker (ORI's five, M19's Bolas). */
export const WALKER_BACK_DFC_ICON: DfcIconFamily = "spark";

/** Every family a card whose back is NOT a planeswalker may wear — all but
 *  the spark (owner Q3). What the AI's jobs take (it designs no walker face,
 *  owner Q10). */
export const DFC_NON_WALKER_ICON_FAMILIES = ["arrows", "sunmoon", "moon", "compass", "fan"] as const satisfies readonly DfcIconFamily[];

/** Whether a transform card may wear `family` with a back face of
 *  `backFaceType` (owner Q3): the spark only over a planeswalker back; every
 *  other family over any back. The server's gate refuses the rest
 *  (lib/cards/dfc-gate.ts), the creator offers the spark only with a walker
 *  back (DfcIconFamilySection). */
export function dfcFamilyFitsBack(family: DfcIconFamily, backFaceType: string | null | undefined): boolean {
  return family !== WALKER_BACK_DFC_ICON || dfcFaceKindOf(backFaceType) === "walker";
}

/** Whether a transform card may wear `family` on its FRONT `frontTemplate`
 *  (TODO 5.13d — the combos print never made): the spark never on the LAND
 *  front, nor on a WALKER front (#904, owner Q2). Every spark front is a
 *  creature (ORI's five, M19's Bolas): on the land front — one master under
 *  every key — its rider would draw the artifact stand-in's tint
 *  (`dfcicon/spark/a`); a planeswalker front with the spark glyph over the
 *  spark back was never printed either. The gate refuses both
 *  (lib/cards/dfc-gate.ts: DFC_SPARK_NOT_ON_LAND_FRONT /
 *  DFC_SPARK_NOT_ON_WALKER_FRONT), the creator offers neither
 *  (DfcIconFamilySection), and wornDfcFamily reads a stored one as the
 *  default. */
export function dfcFamilyFitsFront(family: DfcIconFamily, frontTemplate: FrameTemplate | string | null | undefined): boolean {
  if (family !== WALKER_BACK_DFC_ICON) return true;
  const kind = dfcBodyFaceKind(frontTemplate);
  return kind !== "land" && kind !== "walker";
}

/** The family a transform card's BACK body is derived from: its own where
 *  it fits both faces (dfcFamilyFitsBack, dfcFamilyFitsFront), else the
 *  default — how the server's gate reads a stored spark an edit leaves
 *  alone (a direct API write over a creature back, #895's R1: the legacy
 *  pin, TODO 5.13d), so the creator's preview and payload derive the body
 *  the save keeps. What the face DRAWS in its well stays the stored key
 *  (lib/cards/faces.ts dfcIconOf). */
export function wornDfcFamily(
  family: DfcIconFamily,
  backFaceType: string | null | undefined,
  frontTemplate: FrameTemplate | string | null | undefined,
): DfcIconFamily {
  return dfcFamilyFitsBack(family, backFaceType) && dfcFamilyFitsFront(family, frontTemplate) ? family : DEFAULT_DFC_ICON;
}

/** Why a back face of `backFaceType` can't sit under a front on
 *  `frontTemplate`, or null (TODO 5.13d — the combos print never made,
 *  refused before the walker faces opened, #895's note):
 *  - `walker-front`: a WALKER front's back is a planeswalker too — every
 *    walker-front double-faced card printed is a walker on both faces
 *    (ISD / V17 / INR Garruk, SOI / MID Arlinn, ECL Oko, STX Rowan // Will);
 *  - `saga-front`: the double-faced SAGA front's back is never a
 *    planeswalker (NEO's sagas turn into creatures and artifacts).
 *  The server's gate (lib/cards/dfc-gate.ts), the creator's form schema and
 *  its back type chips read this one rule. */
export function dfcBackTypeRefusal(
  frontTemplate: FrameTemplate | string | null | undefined,
  backFaceType: string | null | undefined,
): "walker-front" | "saga-front" | null {
  const front = dfcBodyOf(frontTemplate);
  if (front?.role !== "front") return null;
  const backKind = dfcFaceKindOf(backFaceType);
  if (front.walker && backKind !== "walker") return "walker-front";
  if (front.saga && backKind === "walker") return "saga-front";
  return null;
}

/** The `dfc` declaration of a template's CODE profile, or null — an unknown
 *  or legacy template reads as m15, which declares none. */
export function dfcBodyOf(template: FrameTemplate | string | null | undefined): DfcProfile | null {
  return getFrameProfile(template ?? undefined).dfc ?? null;
}

/** A card on this FRONT template has a back face of its own: the template
 *  is a DFC front body. (The design's `profile.dfc != null`, narrowed to the
 *  front role: a back body is never a card's template, so the two agree on
 *  every legal card.) `templatePaintsSecondFace` stays the inline
 *  predicate — a DFC body paints no second panel, so the preview's flip
 *  keeps working on it. */
export function templateHasBackFace(template: FrameTemplate | string | null | undefined): boolean {
  return dfcBodyOf(template)?.role === "front";
}

/** A card on this template may carry a back BODY of its own: a double-faced
 *  FRONT body (TODO 5.2), or a token template — a double-sided token's back,
 *  another token in the front's design (TODO 5.5 (c),
 *  lib/cards/token-faces.ts). What the save reads the verified keys for and
 *  the remix paints a second picture on. */
export function templateTakesBackBody(template: FrameTemplate | string | null | undefined): boolean {
  return templateHasBackFace(template) || isTokenPairFront(template);
}

/** The template is the BATTLE front (TODO 5.5; DfcProfile.battle): a front
 *  whose back is optional — a battle saved without one, or with a legacy
 *  back, keeps it — and whose face is a battle. */
export function isBattleFront(template: FrameTemplate | string | null | undefined): boolean {
  return dfcBodyOf(template)?.battle === true;
}

/** The template is the double-faced SAGA front (TODO 5.5 (b);
 *  DfcProfile.saga): the Saga kind's frame for a saga with a back face of
 *  its own — a transform front (the back on the body the card's family
 *  derives), never a front of the Transform kind. */
export function isSagaFront(template: FrameTemplate | string | null | undefined): boolean {
  return dfcBodyOf(template)?.saga === true;
}

/** The template is a FRONT body that belongs to a kind of its own — the
 *  battle (5.5 (a)) or the double-faced saga (5.5 (b)) — never a front of
 *  the Transform kind: `frontBodyFor`, `dfcKindFor` and the kind anatomy's
 *  `dfcFront` leave it out. */
export function isOwnKindFront(template: FrameTemplate | string | null | undefined): boolean {
  const body = dfcBodyOf(template);
  return body?.role === "front" && (body.battle === true || body.saga === true);
}

/** The card on `frontTemplate` is TWO-FACED with this back: a DFC front
 *  body with a back — on the battle front (TODO 5.5, whose back is
 *  optional) only a back that names a BODY of its own; a legacy back there
 *  is the battle's old one-picture flip, never a second picture. What the
 *  remix prices and paints a second picture for. */
export function hasBackOfItsOwn(
  frontTemplate: FrameTemplate | string | null | undefined,
  back: { frame_style?: { template?: string } | null } | null | undefined,
): boolean {
  // A double-sided token (TODO 5.5 (c)): a token back with a body of its
  // own — a token template in the front's design (lib/cards/token-faces.ts).
  if (back && isTokenPairFront(frontTemplate)) return isTokenPairBack(frontTemplate, back.frame_style?.template);
  if (!back || !templateHasBackFace(frontTemplate)) return false;
  if (!isBattleFront(frontTemplate)) return true;
  return isDfcBackBody(back.frame_style?.template);
}

/** The template is a BACK body — what `back_face.frame_style.template` may
 *  name, and never a card's own template. */
export function isDfcBackBody(template: FrameTemplate | string | null | undefined): boolean {
  return dfcBodyOf(template)?.role === "back";
}

/**
 * The face the admin tools compare, score and walk a template on (TODO
 * 5.0b): a BACK body is always its reference printing's back face (the
 * printing's `card_faces[1]`, Scryfall's `/back/` scan — a back body never
 * dresses a front); any other template the face asked for — the compare
 * view's `?face=back`, which shows a printing's back as the preview draws a
 * legacy back today, on the front's own frame and colour — else the front.
 */
export function faceUnderTest(
  template: FrameTemplate | string | null | undefined,
  requested?: CardFace | null,
): CardFace {
  if (isDfcBackBody(template)) return "back";
  return requested === "back" ? "back" : "front";
}

/**
 * The FRONT body a back body pairs with — the card's own template when its
 * back wears `backTemplate`: `bodyFor` for the layout and the front face's
 * type (a land front wears the land pair), else the first declared front
 * body of the same layout keyed like the front face (the land one for a
 * land front, a non-land one otherwise), else any. The compare view and
 * the walk-through build the card this way (lib/cards/faces.ts draws a
 * back on its body only under a DFC front), both from the printing's
 * front type. Null when `backTemplate` is not a back body, or no front
 * body of its layout exists yet.
 */
export function frontBodyFor(
  backTemplate: FrameTemplate | string | null | undefined,
  frontFaceType?: string | null,
  family: DfcIconFamily = DEFAULT_DFC_ICON,
): FrameTemplate | null {
  const body = dfcBodyOf(backTemplate);
  if (!body || body.role !== "back") return null;
  const look = dfcLookOf(backTemplate);
  const fronts = FRAME_TEMPLATE_VALUES.filter((template) => {
    const candidate = dfcBodyOf(template);
    return candidate?.layout === body.layout && candidate.role === "front" && !candidate.battle && !candidate.saga && dfcLookOf(template) === look;
  });
  // (A walker front — 5.13b's transform one through the table, 5.13c's
  // modal one by its face kind — pairs only with a walker front face; any
  // other face falls back to a non-walker front: the spell front.)
  const faceKind = dfcFaceKindOf(frontFaceType);
  const landFront = faceKind === "land";
  const notWalker = fronts.filter((template) => dfcBodyFaceKind(template) !== "walker");
  return (
    bodyFor(body.layout, "front", frontFaceType, family, look) ??
    fronts.find((template) => dfcBodyFaceKind(template) === faceKind) ??
    notWalker.find((template) => Boolean(dfcBodyOf(template)?.land) === landFront) ??
    notWalker[0] ??
    fronts[0] ??
    null
  );
}

type DfcBodyKey = `${DfcLayout}/${DfcRole}/${DfcFaceKind}`;

/** A body per (layout, role, face kind) — or, for the transform BACK, one
 *  per icon family: `arrows` → the ▼-right back (every transform printed
 *  since 2022-11), the four left families → the 2016–22 back (the icon in
 *  the left well). The transform rows are 5.1a's, the modal rows 5.1b's: a
 *  modal face's body follows its face kind alone (the housing's ▲ / ▲▼ is
 *  in the masters; no family). The spark family (owner Q3) has no spell or
 *  land back — it is a walker back's alone — so `bodyFor` answers null for
 *  it there. The WALKER rows (`…/walker`) are the transform walker bodies
 *  (5.13b; the modal ones are 5.13c's): a planeswalker face draws on them
 *  and nothing else does, never the spell body (it had one by accident
 *  before 5.13a — the key read every type but a land as a spell). */
const DFC_BODIES: Partial<Record<DfcBodyKey, FrameTemplate | Partial<Record<DfcIconFamily, FrameTemplate>>>> = {
  "transform/front/spell": "m15dfcfront",
  "transform/front/land": "m15dfclandfront",
  "transform/back/spell": {
    arrows: "m15dfcback",
    sunmoon: "m15dfcbackleft",
    moon: "m15dfcbackleft",
    compass: "m15dfcbackleft",
    fan: "m15dfcbackleft",
  },
  // Every family's land back — but the compass family's, which wears the
  // Ixalan parchment back where it is published (TODO 5.8,
  // ixalanLandBackBodyFor, asked first by backBodyFor). Lost Caverns of
  // Ixalan's parchment back (the arrows family) has no source: its imports
  // stay nearest here.
  "transform/back/land": "m15dfclandback",
  // The transform WALKER bodies (TODO 5.13b): a planeswalker face's — the
  // front one body, the back by family (owner Q2: the spark family's LIGHT
  // back, every other left family's dark left-well back, the arrows' ▼).
  "transform/front/walker": "m15pwdfcfront",
  "transform/back/walker": {
    arrows: "m15pwdfcback",
    sunmoon: "m15pwdfcbackleft",
    moon: "m15pwdfcbackleft",
    compass: "m15pwdfcbackleft",
    fan: "m15pwdfcbackleft",
    spark: "m15pwdfcbackspark",
  },
  // The modal bodies (TODO 5.1b): the spell pair and the land pair, by the
  // face's kind — a modal back keeps its cost and has no family.
  "modal/front/spell": "m15mdfcfront",
  "modal/front/land": "m15mdfclandfront",
  "modal/back/spell": "m15mdfcback",
  "modal/back/land": "m15mdfclandback",
  // The modal WALKER bodies (TODO 5.13c's masters; their rows came with the
  // editor's walker faces, 5.13d): STX's Rowan // Will and Mila // Lukka,
  // KHM's Valki // Tibalt.
  "modal/front/walker": "m15pwmdfcfront",
  "modal/back/walker": "m15pwmdfcback",
};

/** The borderless bodies (TODO 5.7): the spell faces only, and on the
 *  transform back only today's ▼-right look (`arrows`) — a land face, and
 *  a sun / moon, moon / Emrakul, compass or fan back, have no borderless
 *  body yet (null: the card stays on the bordered bodies). */
const DFC_BORDERLESS_BODIES: Partial<Record<DfcBodyKey, FrameTemplate | Partial<Record<DfcIconFamily, FrameTemplate>>>> = {
  "transform/front/spell": "m15borderlessdfcfront",
  "transform/back/spell": { arrows: "m15borderlessdfcback" },
  "modal/front/spell": "m15borderlessmdfcfront",
  "modal/back/spell": "m15borderlessmdfcback",
};

/** The icon family a printing's `frame_effects` name (frames.md §4.6): the
 *  sun / moon (SOI, EMN, MID, VOW), moon / Emrakul (EMN), compass / land
 *  (XLN, RIX, LCI), fan (NEO) and spark (`originpwdfc`: ORI's walkers and
 *  M19's Bolas — TODO 5.13a) families by their effect; `convertdfc` (BOT)
 *  and no effect at all (MOM, LCI, MH3, FIN, TLA, ECL, INR) are the plain
 *  ▲ / ▼. (Every `originpwdfc` printing has a planeswalker back: the import
 *  still drops it — droppedFaceOf's walker face — until 5.13e, so the spark
 *  lands on no card before then.) */
export function dfcIconFamilyFromEffects(effects: readonly string[] | null | undefined): DfcIconFamily {
  const set = new Set((effects ?? []).map((e) => e.toLowerCase()));
  if (set.has("sunmoondfc")) return "sunmoon";
  if (set.has("mooneldrazidfc")) return "moon";
  if (set.has("compasslanddfc")) return "compass";
  if (set.has("fandfc")) return "fan";
  if (set.has("originpwdfc")) return WALKER_BACK_DFC_ICON;
  return DEFAULT_DFC_ICON;
}

/** Whether a face type has a body on ANY look and family for this layout
 *  and role — the gates' type question (TODO 5.13a): a face type with none
 *  (the planeswalker, until 5.13b / 5.13c publish the walker bodies) is
 *  refused as a TYPE, with the words it always had; a face type with a body
 *  somewhere but not on this card's look or family is the body question
 *  (`bodyFor` → null: "No back-face frame exists for this card yet"). */
export function dfcFaceTypeHasBody(layout: DfcLayout, role: DfcRole, faceType: string | null | undefined): boolean {
  if (!isDfcFaceType(faceType)) return false;
  const key: DfcBodyKey = `${layout}/${role}/${dfcFaceKindOf(faceType)}`;
  return [DFC_BODIES[key], DFC_BORDERLESS_BODIES[key]].some(
    (entry) => entry !== undefined && (typeof entry === "string" || Object.keys(entry).length > 0),
  );
}

/** Whether the CREATOR offers a planeswalker face on the double-faced kinds.
 *  The walker bodies exist since TODO 5.13b (transform) and 5.13c (modal);
 *  their editor — the front's rows keyed by the face type, the back's
 *  loyalty and its row view of the rules text (owner Q4) — is 5.13d, which
 *  turned this on with the save's WALKER_FACES_SAVABLE (lib/cards/
 *  walker-faces.ts): never one without the other. */
export const WALKER_FACES_IN_CREATOR: boolean = true;

/** The face types a SAVE takes for a layout and role — the server's gates
 *  (lib/cards/dfc-gate.ts dfcFrontTypeError, resolveDfcBackFace): the types
 *  with a body (dfcFaceTypeHasBody), the planeswalker while walker faces are
 *  savable (lib/cards/walker-faces.ts WALKER_FACES_SAVABLE, on since TODO
 *  5.13d; off, a walker face is refused on every body in main's words). */
export function dfcFaceTypeSavable(layout: DfcLayout, role: DfcRole, faceType: string | null | undefined): boolean {
  if (!dfcFaceTypeHasBody(layout, role, faceType)) return false;
  return WALKER_FACES_SAVABLE || dfcFaceKindOf(faceType) !== "walker";
}

/** The face types the creator's chip rows offer for a layout and role: the
 *  types with a body (dfcFaceTypeHasBody), the planeswalker while its editor
 *  is on (WALKER_FACES_IN_CREATOR, TODO 5.13d). */
export function dfcFaceTypeOffered(layout: DfcLayout, role: DfcRole, faceType: string | null | undefined): boolean {
  if (!dfcFaceTypeHasBody(layout, role, faceType)) return false;
  return WALKER_FACES_IN_CREATOR || dfcFaceKindOf(faceType) !== "walker";
}

/** The templates `bodyFor` can answer: the declared bodies. A template that
 *  only DECLARES `dfc` on its profile (a test fixture, a wave-2 body not yet
 *  in the table) is a body by role but has no row here. */
export function isDeclaredDfcBody(template: FrameTemplate | string | null | undefined): boolean {
  if (!template) return false;
  // The double-faced saga's front (TODO 5.5 (b)): declared, but no row of
  // the table — the Saga kind picks it, never a face type.
  if (template === "sagadfcfront") return true;
  // …and its back (5.5 (b), PR 2): no row either — a Saga back face picks
  // it (sagaBackBodyFor), never a face type alone.
  if (template === SAGA_BACK_BODY) return true;
  // …and the saga creature's back (TODO 4.5d, part B): no row either — a
  // Saga back whose type words say Creature picks it (sagaCreatureBackBodyFor).
  if (template === SAGA_CREATURE_BACK_BODY) return true;
  // …and the Ixalan parchment land back (TODO 5.8): no row either — a
  // compass-family land back picks it (ixalanLandBackBodyFor).
  if (template === IXALAN_LAND_BACK_BODY) return true;
  for (const entry of [...Object.values(DFC_BODIES), ...Object.values(DFC_BORDERLESS_BODIES)]) {
    if (typeof entry === "string" ? entry === template : Object.values(entry).includes(template as FrameTemplate)) return true;
  }
  return false;
}

/** The back body a transform card's family derives — the ONE place the
 *  creator's family chips, the save and the import ask which back the card
 *  wears (bodyFor's transform/back/spell row), or null for a land back
 *  (which is the land back whatever the family). */
export function transformBackBodyFor(
  family: DfcIconFamily,
  backFaceType: string | null | undefined,
  look: DfcLook = DEFAULT_DFC_LOOK,
): FrameTemplate | null {
  return bodyFor("transform", "back", backFaceType, family, look);
}

/** The FIRST icon family whose transform back is `template` (`arrows` for
 *  the ▼-right back, `sunmoon` for the 2016–22 back), or null when no
 *  family derives it — the land back, which every family shares, or a
 *  template that is not a transform back. The admin walk-through of a back
 *  body (TODO 5.0b / 5.2) sets the card's family from it so the live
 *  preview draws the body under test. */
export function dfcIconFamilyForBackBody(template: FrameTemplate | string | null | undefined): DfcIconFamily | null {
  if (!template) return null;
  // The Ixalan parchment land back (TODO 5.8) is the compass family's alone.
  if (template === IXALAN_LAND_BACK_BODY) return "compass";
  const look = dfcLookOf(template);
  // (A walker back — TODO 5.13b — is found by a planeswalker face's row.)
  const faceType = dfcBodyFaceKind(template) === "walker" ? "planeswalker" : "creature";
  return DFC_ICON_FAMILY_VALUES.find((family) => bodyFor("transform", "back", faceType, family, look) === template) ?? null;
}

/** A transform back saves with NO mana cost (TODO 5.2, design §2.2: the
 *  back prints none — `hideCost` on every transform back body), whatever
 *  the payload says — as an emblem's shape is enforced (lib/cards/emblem.ts);
 *  a modal back keeps its cost (KHM / STX / MSH backs carry one). Returns
 *  the input itself when nothing is dropped. */
export function withTransformBackShape<T extends { cost?: string | null }>(back: T, layout: DfcLayout): T {
  if (layout !== "transform" || !("cost" in back)) return back;
  const { cost: _cost, ...rest } = back;
  void _cost;
  return rest as T;
}

/**
 * The ONE table the creator, the server gate, the import and the remix read:
 * the body a face draws on, from the card's layout, the face's role, its
 * card type (a land face wears the land pair, whatever the family — the
 * compass family's parchment land back is asked first by backBodyFor, TODO
 * 5.8 — and a planeswalker face the walker bodies, TODO 5.13a:
 * dfcFaceKindOf) and, for a transform
 * back, the card's icon family (D6: the icon side is the body, the glyph the
 * rider) and the LOOK (TODO 5.7: a borderless front's back is borderless —
 * dfcLookOf(the front's template)). null when no body exists for that face
 * yet — on the borderless look, a land face and the left-well families; a
 * planeswalker face anywhere until the walker bodies (5.13b / 5.13c); a
 * spell or land back of the spark family (owner Q3: a walker back's alone).
 */
export function bodyFor(
  layout: DfcLayout,
  role: DfcRole,
  faceType: string | null | undefined,
  family: DfcIconFamily = DEFAULT_DFC_ICON,
  look: DfcLook = DEFAULT_DFC_LOOK,
): FrameTemplate | null {
  const table = look === "borderless" ? DFC_BORDERLESS_BODIES : DFC_BODIES;
  const kind = dfcFaceKindOf(faceType);
  const entry = table[`${layout}/${role}/${kind}`];
  if (!entry) return null;
  // (The spark family's back is a walker's alone, owner Q3 — never the land
  // back, which every other family shares.)
  if (role === "back" && layout === "transform" && !dfcFamilyFitsBack(family, faceType)) return null;
  if (typeof entry === "string") return entry;
  return entry[family] ?? null;
}

/** The double-faced saga BACK (TODO 5.5 (b), PR 2): the body of a transform
 *  BACK face that is a Saga — MOM's praetors, LCI #189 — the saga's rail
 *  under the ▼ back's dark bars. */
export const SAGA_BACK_BODY: FrameTemplate = "sagadfcback";

/** True when a face's subtypes name a Saga — an array (a stored back) or
 *  the form's comma- / space-separated text. */
export function namesSagaSubtype(subtypes: readonly string[] | string | null | undefined): boolean {
  const words = typeof subtypes === "string" ? subtypes.split(/[\s,]+/) : (subtypes ?? []);
  return words.some((word) => word.trim().toLowerCase() === "saga");
}

/**
 * The saga back a transform back face wears, or null: an ENCHANTMENT back
 * whose subtypes say Saga, on today's ▼ (`arrows` — every printed Saga back
 * is MOM's or LCI's plain ▲ / ▼) and the bordered look. A Saga back of
 * another family or the borderless look has no saga body: it stays on the
 * body `bodyFor` gives it (today's). A saga CREATURE back (FIN's summons,
 * a P/T plate) is another body — TODO 4.5d, sagaCreatureBackBodyFor, which
 * backBodyFor asks first.
 */
export function sagaBackBodyFor(
  layout: DfcLayout,
  faceType: string | null | undefined,
  subtypes: readonly string[] | string | null | undefined,
  family: DfcIconFamily = DEFAULT_DFC_ICON,
  look: DfcLook = DEFAULT_DFC_LOOK,
): FrameTemplate | null {
  if (layout !== "transform" || family !== "arrows" || look !== "bordered") return null;
  if (faceType !== "enchantment" || !namesSagaSubtype(subtypes)) return null;
  return SAGA_BACK_BODY;
}

/** The saga creature's BACK (TODO 4.5d, part B): the body of a transform
 *  BACK face that is a Saga whose type words say Creature — FIN's
 *  Dominants' summons — the saga creature body (`sagacreature`: the band,
 *  the raised type bar, the second box, the P/T) under the ▼ back's dark
 *  bars. */
export const SAGA_CREATURE_BACK_BODY: FrameTemplate = "sagacreaturedfcback";

/** The frame signature of a transform printing whose back lands on it
 *  (lib/scryfall/frame-signatures.ts, the rule's base key) — what
 *  finalizeImportMatch names while that back body waits for its tick. */
export const SAGA_CREATURE_BACK_SIGNATURE = "saga/creature/dfc/2015";

/** True when a face's type words say `word` — its card type or a word of
 *  its supertype (never `printed_types`), as the creator's typeLineHasWord
 *  reads them. */
function faceSaysWord(face: { cardType?: string | null; supertype?: string | null }, word: string): boolean {
  const wanted = word.toLowerCase();
  if ((face.cardType ?? "").toLowerCase() === wanted) return true;
  return (face.supertype ?? "").split(/\s+/).some((part) => part.trim().toLowerCase() === wanted);
}

/**
 * The saga CREATURE back a transform back face wears, or null: a back whose
 * subtypes say Saga and whose type words say Creature — the card type or a
 * supertype word (FIN's summons import as the creature card type with
 * "Enchantment" in front: "Legendary Enchantment Creature — Saga Dragon") —
 * on today's ▼ (`arrows`: every printed one is FIN's plain ▲ / ▼) and the
 * bordered look. Short of that (another family, the borderless look) the
 * back keeps the body it derived before its body existed (backBodyFor).
 */
export function sagaCreatureBackBodyFor(
  layout: DfcLayout,
  face: { cardType: string | null | undefined; supertype?: string | null; subtypes?: readonly string[] | string | null },
  family: DfcIconFamily = DEFAULT_DFC_ICON,
  look: DfcLook = DEFAULT_DFC_LOOK,
): FrameTemplate | null {
  if (layout !== "transform" || family !== "arrows" || look !== "bordered") return null;
  // (A LAND back keeps the land back whatever its other words say — the
  // body bodyFor keys on the land card type.)
  if (face.cardType === "emblem" || face.cardType === "land") return null;
  if (!namesSagaSubtype(face.subtypes) || !faceSaysWord(face, "Creature")) return null;
  return SAGA_CREATURE_BACK_BODY;
}

/** The Ixalan parchment land back (TODO 5.8, owner 2026-12-05): the LAND
 *  back Ixalan and Rivals of Ixalan print behind every compass-family card —
 *  the land icon at the left, the name in small caps, a scroll banner and a
 *  parchment page (Card Conjurer's 'Ixalan Maps'). */
export const IXALAN_LAND_BACK_BODY: FrameTemplate = "ixalanlandback";

/** The frame signature of a transform printing whose back lands on it
 *  (lib/scryfall/frame-signatures.ts, the rule's base key) — what
 *  finalizeImportMatch names while that back body waits for its tick. */
export const IXALAN_LAND_BACK_SIGNATURE = "transform/parchment/2015";

/**
 * The parchment land back a transform back face wears, or null: a LAND back
 * of the COMPASS family on the bordered look — every compass-family card
 * prints it (54 of 54 printings, Scryfall 2026-12-05). Short of that (another
 * family, the borderless look, a face that is not a land) the back keeps the
 * body it derived before (backBodyFor). Lost Caverns of Ixalan's parchment
 * back — the arrows family, the same family as Final Fantasy's plain land
 * back — is not this drawing and has no source (it stays nearest on the plain
 * land back).
 *
 * The GREY parchment is the colourless land's (Treasure Cove, Spires of
 * Orazca): it is never drawn behind a land whose own text adds coloured
 * mana. A caller that knows the colour the back WEARS and its rules text
 * (the server's gate, the creator) passes both, and a colourless back whose
 * "Add …" sentences say a colour keeps the plain land back — what it wore
 * before 5.8 (a remix of a card saved colourless on it, a family switched
 * on an edit, a colour the parchment isn't published in yet). Without them
 * (the import, the reference checks — the colour is the text's there) the
 * answer is the family's alone.
 */
export function ixalanLandBackBodyFor(
  layout: DfcLayout,
  face: { cardType: string | null | undefined; colorIdentity?: readonly ColorIdentity[] | null; rulesText?: string | null },
  family: DfcIconFamily = DEFAULT_DFC_ICON,
  look: DfcLook = DEFAULT_DFC_LOOK,
): FrameTemplate | null {
  if (layout !== "transform" || family !== "compass" || look !== "bordered") return null;
  if (face.cardType !== "land") return null;
  if (
    face.colorIdentity !== undefined &&
    face.rulesText !== undefined &&
    pickFrameColorKey(face.colorIdentity) === "c" &&
    pickFrameColorKey(landManaColorIdentity(face.rulesText)) !== "c"
  ) {
    return null;
  }
  return IXALAN_LAND_BACK_BODY;
}

/**
 * The BACK body a face derives, the saga backs included — the ONE answer the
 * server's gate, the creator, the import and the remix ask: the saga
 * creature back (sagaCreatureBackBodyFor), then the saga back
 * (sagaBackBodyFor) and then the Ixalan parchment land back
 * (ixalanLandBackBodyFor), each where `offered` says it may be worn (the
 * caller's verification: published in the back's colour), else `bodyFor`'s —
 * exactly today's body for every other back, and for any of these while its
 * body isn't published (an unoffered body derives what it did before it
 * existed).
 */
export function backBodyFor(
  layout: DfcLayout,
  face: {
    cardType: string | null | undefined;
    supertype?: string | null;
    subtypes?: readonly string[] | string | null;
    /** The colour the back wears and its rules text — together, for the
     *  parchment's grey master (ixalanLandBackBodyFor); either left out,
     *  the family's answer alone. */
    colorIdentity?: readonly ColorIdentity[] | null;
    rulesText?: string | null;
  },
  family: DfcIconFamily = DEFAULT_DFC_ICON,
  look: DfcLook = DEFAULT_DFC_LOOK,
  offered: (template: FrameTemplate) => boolean = () => true,
): FrameTemplate | null {
  const creature = sagaCreatureBackBodyFor(layout, face, family, look);
  if (creature && offered(creature)) return creature;
  const saga = sagaBackBodyFor(layout, face.cardType, face.subtypes, family, look);
  if (saga && offered(saga)) return saga;
  // The Ixalan parchment land back (TODO 5.8): a compass-family land back,
  // where it is published in the colour the back wears; short of it, the
  // plain land back, exactly as before.
  const parchment = ixalanLandBackBodyFor(layout, face, family, look);
  if (parchment && offered(parchment)) return parchment;
  return bodyFor(layout, "back", face.cardType, family, look);
}

/**
 * The layout version the modal spell bodies' SEE-THROUGH `c` shipped at
 * (TODO 5.11a, no bump: CARD_LAYOUT_VERSION when it merged — v75, the
 * walker badges, #640). Their `c` combo
 * was ticked before (production, 2026-10-06, at v41) against the ARTIFACT
 * stand-in — STX #154 Pestilent Cauldron, whose face wears `a` — so that
 * tick never looked at the see-through master: a colourless face with no
 * Artifact word is offered on the body only once its `c` is ticked AGAIN at
 * this version or later (seeThroughTickKeys), and the admin checklist asks
 * for it (lib/cards/frame-verification-state.ts).
 */
export const SEE_THROUGH_COLORLESS_SINCE_LAYOUT_VERSION = 75;

/** Whether `template` is a double-faced body whose `c` master is the
 *  SEE-THROUGH colourless frame (TODO 5.11a: the modal spell bodies) — the
 *  profile dresses a colourless ARTIFACT face in `a` and draws the art
 *  under the frame for `c` (underFrameArt). */
export function hasSeeThroughColorless(template: FrameTemplate | string | null | undefined): boolean {
  if (!dfcBodyOf(template)) return false;
  const profile = getFrameProfile(template ?? undefined);
  return profile.artifactMasterKeys?.c === "a" && (profile.underFrameArt?.colors ?? []).includes("c");
}

/** The verified-key entry that publishes a body's see-through `c` to a
 *  colourless face with no Artifact word (seeThroughTickKeys). Never a
 *  frame_reviews row of its own: derived from the `c` row's tick. */
export function seeThroughColorlessKey(template: string): string {
  return `${template}/c:see-through`;
}

/**
 * The see-through keys a set of frame_reviews rows publishes: one per
 * see-through body whose `c` row is verified at
 * SEE_THROUGH_COLORLESS_SINCE_LAYOUT_VERSION or later (a tick made while
 * the master was the artifact stand-in — or before ticks recorded their
 * version — publishes nothing). The verified-key readers append these
 * (lib/cards/frame-reviews.ts).
 */
export function seeThroughTickKeys(
  rows: readonly { template: string; color_key: string; verified?: boolean | null; verified_layout_version?: number | null }[],
): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.color_key !== "c" || row.verified === false) continue;
    if ((row.verified_layout_version ?? -1) < SEE_THROUGH_COLORLESS_SINCE_LAYOUT_VERSION) continue;
    if (!hasSeeThroughColorless(row.template)) continue;
    out.push(seeThroughColorlessKey(row.template));
  }
  return out;
}

/**
 * Whether a face's type line lets it wear the colourless `c` key on
 * `template` AT ALL — the structure, not the verification (D2, design
 * 2026-10-02): on a DFC body whose `c` is the ARTIFACT master standing in
 * (the profile dresses `c` as `a`, FrameProfile.artifactMasterKeys) only a
 * face whose type line says Artifact; on a body whose `c` is the
 * SEE-THROUGH frame (TODO 5.11a: the modal spell bodies) any face. The land
 * pair (5.1a) has ONE master under every key and no stand-in, so its `c` is
 * any land face's. On any other template, true. The import mapper and the
 * reference registry read this; every gate reads colorlessFaceAllowed.
 */
export function colorlessFaceFits(
  template: FrameTemplate | string | null | undefined,
  face: FrameTypeInfo | null | undefined,
): boolean {
  return colorlessFaceAllowed(template, face, null);
}

/**
 * Whether a face may wear the colourless `c` key on `template` — the gate
 * (the server's, the creator's, the AI's): colorlessFaceFits, and on a
 * see-through body a face with no Artifact word only once the see-through
 * `c` is ticked (seeThroughColorlessKey in `verifiedKeys`). `verifiedKeys`
 * null = verification doesn't apply (an admin's frame preview, the
 * structural question). The transform bodies keep refusing such a face
 * (their `c` is the stand-in: TODO 5.11).
 */
export function colorlessFaceAllowed(
  template: FrameTemplate | string | null | undefined,
  face: FrameTypeInfo | null | undefined,
  verifiedKeys: ReadonlySet<string> | null,
): boolean {
  const body = dfcBodyOf(template);
  if (!body) return true;
  // A WALKER body (TODO 5.13b) has no colourless master at all: no
  // colourless or artifact walker double-faced card was printed.
  if (body.walker) return false;
  if (getFrameProfile(template ?? undefined).artifactMasterKeys?.c !== "a") return true;
  if (isArtifactFrameType(face)) return true;
  if (!hasSeeThroughColorless(template)) return false;
  return verifiedKeys === null || verifiedKeys.has(seeThroughColorlessKey(String(template)));
}

/**
 * Why a back face's BODY can't be stored on a card whose front is
 * `frontTemplate`, or null when it can — the server's gate (createCardAction /
 * updateCardAction, field error `back_face.frame_style`): a card whose front
 * has no back face carries no back body, and a body must be a back body. A
 * back face WITHOUT a body (the 8 imported DFCs, every inline layout) is
 * always fine. 5.2 adds the finer rule — the body must equal
 * `bodyFor(layout, "back", back type, family)` and be verified in the back's
 * colour.
 */
export function backBodyError(
  frontTemplate: FrameTemplate | string | null | undefined,
  backFace: ({ frame_style?: { template?: string } | null } & Record<string, unknown>) | null | undefined,
): string | null {
  const body = backFace?.frame_style?.template;
  if (!body) return null;
  // A double-sided token's back (TODO 5.5 (c)) is a token template in the
  // front's design — never a double-faced back body.
  if (isTokenPairFront(frontTemplate)) return isTokenPairBack(frontTemplate, body) ? null : "Not a back-face frame.";
  if (!templateHasBackFace(frontTemplate)) return "This frame has no back face of its own.";
  if (!isDfcBackBody(body)) return "Not a back-face frame.";
  return null;
}
