// ---------------------------------------------------------------------------
// Frame anatomy — the printed pieces a card switches on one by one (TODO
// 4.6.0): the legendary crown (4.6a), the two-colour frame (4.6b), since
// TODO 4.9b the collector line (`collector`: a printed style or "off") with
// its foil-printing ★ (`star`), since TODO 4.9c the holofoil stamp
// (`stamp`: "auto" — the oval on a rare or mythic — "oval" / "triangle",
// "none"; lib/cards/holo-stamp.ts) and, since TODO 5.0a, a transform card's
// icon FAMILY (`dfcIcon`: which glyph pair it wears and, with it, which back
// body — lib/cards/dfc.ts; drawn by nothing until 5.1a's bodies exist) and,
// since TODO 4.21e, the rules text's ALIGNMENT (`rulesAlign`: "center" or
// absent — every line of the card's rules boxes centred, on any frame with
// plain rules boxes (owner 2026-10-07: every kind of card may choose it; the
// one switch a new card starts OFF on — left) and, since TODO 4.30, the
// card's BORDER (`border`: "white", "gold", "silver" or absent — the printed
// white border of the core sets up to Ninth Edition, 4.30, since TODO 4.69
// the World Championship decks' gold border and since 4.78 the Un-sets'
// silver, each on a frame whose profile declares it, lib/cards/card-border.ts; a new card starts BLACK — a
// coloured border is a printing choice, never a default — and an import
// follows its printing) and, since TODO 4.76, The List's stamp
// (`listStamp`: `true` or absent — the white planeswalker symbol The List
// prints in the bottom-left corner of its reprints, lib/cards/list-stamp.ts;
// a new card starts OFF and an import of a `plst` printing turns it on).
//
// THE OWNER RULE (2026-09-29, docs/FRAMES.md "Additions vs corrections"):
// these are ADDITIONS, so each is OPT-IN PER CARD, stored as card data in
// `frame_style` (FrameStyle.crown / FrameStyle.twoColor):
//   • the renderers draw a piece only when its switch is `true` — absent and
//     `false` are both today's look, so no card stored before a piece
//     shipped ever changes (no layout sweep, no badge);
//   • a NEW card starts with every switch on but the collector line, which
//     starts "off" (owner 2026-10-30) (NEW_CARD_ANATOMY in the creator;
//     createCardAction stamps a payload that names none — the AI jobs),
//     with an off switch;
//   • an import follows the printing, and names only what the printing
//     says (owner round 17, 2026-09-30; importedAnatomy): the crown for a
//     Legendary printing (on with the `legendary` frame effect, off without
//     it and on any showcase), the two-colour frame and its pair only for a
//     two-colour printing — any other switch is left to the new-card
//     default, so a card made Legendary or given a pair later starts on;
//   • every save drops a switch the saved template can't draw for the card
//     (normalizeAnatomy), so a template that gains a piece later (4.6f
//     wave 2) never changes a card stored on it before — and a LAND keeps
//     the two-colour switch only on a land frame (twoColorFits).
//
// A template draws a piece when its PROFILES entry declares it
// (FrameProfile.overlays for the crown band, FrameProfile.crownMasters for a
// crown baked into `-legendary` masters, FrameProfile.twoColorMasters for
// the pairs). The crown band is declared on m15, m15artifact and m15land
// (4.6a, template-layout.ts M15_CROWN); the pairs came with 4.6b; the
// borderless frames draw the floating crown from their crowned twins and
// the pinline-only pair (4.6f, wave 2a); the borderless LAND its own pairs —
// grey bars, the pinline and the box split — and no crown (4.56). A card
// draws a piece only with its switch on, so a declaration changes no stored
// card.
//
// The colour PAIR is card data too (owner decision 2026-09-29): exactly two
// WUBRG words in `color_identity`, in any order, the "multicolor" token
// ignored (the AI writes ["blue","white","multicolor"]). It is picked in the
// creator's "Two colours" row, pre-filled from the cost, and written by the
// AI and the import — never derived from the cost at render time. The DRESS
// (gold-split or hybrid) is what print does for the card's cost, derived at
// render (twoColorDressOf).
//
// Pure and client-safe: the preview, the bake, the creator, the actions and
// the import mapper all read these same functions.
// ---------------------------------------------------------------------------

import { normalizeFrameTemplate, supertypeHasWord } from "@/lib/cards/card-display";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { isCollectorStyle, isCollectorSwitch, type CollectorSwitch } from "@/lib/cards/collector-line";
import {
  holoStampArtRect,
  holoStampToneOf,
  holoStampWanted,
  isHoloStampSwitch,
  stampValueForFrame,
  type HoloStampArt,
  type HoloStampShape,
  type HoloStampTone,
  type HoloStampSwitch,
} from "@/lib/cards/holo-stamp";
import { canonicalColorSequence } from "@/lib/cards/mana-order";
import { TWO_COLOR_PAIRS, type FrameColorKey, type TwoColorPair } from "@/lib/cards/frame-reference-registry";
import { legendaryMasterKey } from "@/lib/cards/master-key";
import {
  getFrameProfile,
  profileOffersRulesAlign,
  type FrameOverlaySlot,
  type FrameProfile,
  type Rect,
  type TwoColorDress,
} from "@/lib/cards/template-layout";
import { SAVED_DFC_ICON_FAMILY_VALUES } from "@/lib/cards/walker-faces";
import {
  RULES_ALIGN_VALUES,
  type ColorIdentity,
  type DfcIconFamily,
  type FrameStyle,
  type FrameTemplate,
  type RulesAlign,
  type CardBorder,
} from "@/types/card";
import { dfcIconGlyph, type DfcIconRole } from "@/lib/cards/dfc-icons";
import { isCardBorderColor, profileBorderColors, profileDrawsBorder, type CardBorderColor } from "@/lib/cards/card-border";
import { wantsListStamp } from "@/lib/cards/list-stamp";
import { DEFAULT_DUNGEON_TONE, isDungeonTone, type DungeonTone } from "@/lib/cards/dungeon";
import { importedWhiteDrawn } from "@/lib/cards/white-border";

/** The transform family a card wears when it names none (lib/cards/dfc.ts
 *  DEFAULT_DFC_ICON — repeated here, not imported: dfc.ts reads
 *  components/cards/frame-layer.tsx, which reads this module; a unit test
 *  holds the two equal). */
const DEFAULT_DFC_ICON: DfcIconFamily = "arrows";

export { TWO_COLOR_PAIRS, type TwoColorPair, type TwoColorDress };

/** The per-card anatomy switches, in FrameStyle: the booleans of 4.6.0, the
 *  collector line's two keys (4.9b) — `collector` holds a printed style or
 *  "off", `star` is `true` or absent (lib/cards/collector-line.ts) — the
 *  holofoil stamp's (4.9c: "auto" / "oval" / "triangle" / "none",
 *  lib/cards/holo-stamp.ts) and the transform icon family (5.0a) —
 *  `dfcIcon` holds one of DFC_ICON_FAMILY_VALUES or is absent — and the
 *  rules text's alignment (4.21e) — `rulesAlign` is "center" or absent in a
 *  stored style ("left" only in the creator's form and an edit's patch) —
 *  and the border (4.30, 4.69, 4.78) — `border` is "white", "gold",
 *  "silver" or absent in a stored style ("black" only in the creator's form
 *  and an edit's patch) — and The List's stamp (4.76) — `listStamp` is
 *  `true` or absent in a stored style (`false` only in an edit's patch). */
export const FRAME_ANATOMY_KEYS = ["crown", "twoColor", "collector", "star", "stamp", "dfcIcon", "rulesAlign", "border", "partColor", "nicknamePlate", "listStamp"] as const;
export type FrameAnatomyKey = (typeof FRAME_ANATOMY_KEYS)[number];

/** The form-only values that MEAN the absent key — the black border (4.30)
 *  and left-aligned text (4.21e): a card never stores them. */
const IMPLICIT_ANATOMY = { border: "black", rulesAlign: "left" } as const;
type ImplicitAnatomyKey = keyof typeof IMPLICIT_ANATOMY;

/** A frame_style read for COMPARISON, its border, text alignment and a
 *  dungeon's stone as the SAVE stores them (normalizeAnatomy's rule for the
 *  three keys; the stone only as a tone other than Stone on a frame that
 *  draws the map, TODO 4.86 PR 3): the
 *  border only where it is a colour the style's template DRAWS — "black",
 *  and a colour the frame doesn't offer (a white or gold printing landed on
 *  the 2015 frame keeps `border: "white"` / "gold" in the form, drawn
 *  nowhere), are the black border, no key — and the alignment only as a
 *  "center" the template offers. So a form whose chip re-picked the card's
 *  own look equals the card (#883's checks, H2 and its residual). The
 *  import baseline reads the form through it
 *  (lib/creator/import-baseline.ts); never a writer's input. */
export function withoutImplicitAnatomy<T>(style: T): T {
  if (!style || typeof style !== "object") return style;
  const record = style as Record<string, unknown>;
  const profile = getFrameProfile(typeof record.template === "string" ? record.template : undefined);
  const keepBorder = profileDrawsBorder(profile, record.border);
  const keepAlign = record.rulesAlign === "center" && frameAnatomyOfProfile(profile).rulesAlign;
  // (A dungeon's stone as the save stores it — TODO 4.86 PR 3: the Stone
  // chip re-picked is the absent key, normalizeAnatomy's rule.)
  const keepTone = Boolean(profile.dungeon) && isDungeonTone(record.dungeonTone) && record.dungeonTone !== DEFAULT_DUNGEON_TONE;
  if (
    (keepBorder || !("border" in record)) &&
    (keepAlign || !("rulesAlign" in record)) &&
    (keepTone || !("dungeonTone" in record))
  ) {
    return style;
  }
  const out: Record<string, unknown> = { ...record };
  if (!keepBorder) delete out.border;
  if (!keepAlign) delete out.rulesAlign;
  if (!keepTone) delete out.dungeonTone;
  return out as T;
}

/** The frame style the creator's chip row for `key` writes: the picked
 *  value — but where the pick means the absent key and the form opened
 *  without one (`opened`: the form's default value for the key), the key
 *  taken back OUT, so re-picking the card's own choice leaves the form
 *  exactly as it opened (not dirty — RHF compares key counts —, no
 *  "change" for a remix or an edit, the import untouched). The style
 *  without the key is the one the form opened with, so every reader
 *  already reads it. */
export function frameStyleWithPick<T extends object>(style: T, key: ImplicitAnatomyKey, picked: string, opened: unknown): T {
  const out: Record<string, unknown> = { ...(style as Record<string, unknown>) };
  const implicit = IMPLICIT_ANATOMY[key];
  if (picked === implicit && opened === undefined) delete out[key];
  else out[key] = picked;
  return out as T;
}
/** …and the first part's own frame colour (TODO 4.26, M2: FrameStyle.
 *  firstPartColor — colour DATA beside the `partColor` switch, not a switch
 *  of its own, so not in FRAME_ANATOMY_KEYS; it rides wherever the switches
 *  do: the save's normalisation, a remix, an import). …and the plain-land
 *  stand-in (TODO 4.11: FrameStyle.plainLandMaster — frame data, not a
 *  switch, riding the same way). */
export type FrameAnatomyStyle = Pick<FrameStyle, FrameAnatomyKey | "firstPartColor" | "plainLandMaster" | "dungeonTone">;

const COLOR_WORDS: ReadonlySet<string> = new Set(["white", "blue", "black", "red", "green", "colorless", "multicolor"]);

/** A first-part colour a stored frame_style or a payload may name: a
 *  non-empty list of FrameStyle colour words. */
export function isPartColorList(value: unknown): value is ColorIdentity[] {
  return Array.isArray(value) && value.length > 0 && value.every((c) => typeof c === "string" && COLOR_WORDS.has(c));
}

/** What a template can draw: the crown, the two-colour dresses it has
 *  pair masters for, the collector line (FrameProfile.collector — the ★
 *  rides on it), the holofoil stamp (a `holoStamp` overlay: the notch) and
 *  the transform icon family (a transform FRONT body, FrameProfile.dfc —
 *  the back body follows the family) — and whether it offers the text
 *  alignment choice (profileOffersRulesAlign, 4.21e) and a coloured border
 *  (FrameProfile.whiteBorder, 4.30; FrameProfile.goldBorder, 4.69;
 *  FrameProfile.silverBorder, 4.78 — which colours: lib/cards/card-border.ts
 *  profileBorderColors). */
export type FrameAnatomy = {
  crown: boolean;
  twoColor: readonly TwoColorDress[];
  collector: boolean;
  stamp: boolean;
  dfcIcon: boolean;
  rulesAlign: boolean;
  border: boolean;
  /** Each part in its own colour (TODO 4.26): a seam (split, aftermath —
   *  FrameProfile.partColorSeam) or a page overlay (Prepare — a
   *  `partPage` slot) — named only where drawn, so every other
   *  template's anatomy reads as it did. */
  partColor?: true;
  /** The borderless nickname plate (TODO 6.3a): a floating `nickname`
   *  slot — named only where declared, as `partColor`. */
  nicknamePlate?: true;
  /** The List's stamp (TODO 4.76): FrameProfile.listStamp — named only
   *  where declared, so every other template's anatomy reads as it did. */
  listStamp?: true;
};

type AnatomyProfile = Pick<
  FrameProfile,
  | "overlays"
  | "twoColorMasters"
  | "twoColorForLands"
  | "twoColorPlate"
  | "pairPlates"
  | "crownMasters"
  | "collector"
  | "dfc"
  | "rulesAlignSwitch"
  | "textless"
  | "chapters"
  | "loyaltyRows"
  | "whiteBorder"
  | "goldBorder"
  | "silverBorder"
  | "partColorSeam"
  | "artifactMasterKeys"
  | "nickname"
  | "listStamp"
>;

/** The switches a NEW card starts with (the creator's create and remix
 *  forms): every piece on but the collector line — "off" (owner
 *  2026-10-30: a new card names no set, number or language, so the line
 *  starts off; an import follows its printing, importedAnatomy) — and the
 *  holofoil stamp on "auto" (the oval on a rare or mythic, 4.9c). "off"
 *  draws exactly what an absent key draws, so no stored card moves (no
 *  bump, no sweep). The ★ is never a default (it follows a foil finish or an
 *  import's foil-only printing). The renderers draw only what the template
 *  can, and the save drops the rest (normalizeAnatomy), so the new-card
 *  preview is exactly what the saved bake draws on any template. No
 *  `dfcIcon` here: the transform family's default (`arrows`, owner decision
 *  Q5) is the Transform KIND's — the Card step's chips set it on entering
 *  the kind, and the save stamps it on a transform front that names none
 *  (anatomyDefaults, TODO 5.2); every other template drops it. */
export const NEW_CARD_ANATOMY: Readonly<Required<Pick<FrameAnatomyStyle, "crown" | "twoColor" | "collector" | "stamp">>> =
  Object.freeze({
    crown: true,
    twoColor: true,
    collector: "off",
    stamp: "auto",
  });
// (Each part in its own colour, TODO 4.26, is on for a new card too — but
// only on a frame that draws it: the creator switches it on when the card
// is on such a frame (components/creator/panels/anatomy-panel.tsx
// useSecondPartColorFollow), and the save stamps it there for a payload
// that names none (anatomyDefaults) — so a new card on any other frame
// sends exactly what it sent before.)

/** A text alignment the creator's form or an edit's patch may hold. */
export function isRulesAlign(value: unknown): value is RulesAlign {
  return typeof value === "string" && (RULES_ALIGN_VALUES as readonly string[]).includes(value);
}

/** lib/cards/dfc.ts isDfcIconFamily (this module sits below it): a family
 *  the save takes (lib/cards/walker-faces.ts SAVED_DFC_ICON_FAMILY_VALUES —
 *  the spark since walker faces are savable, TODO 5.13d). */
function isDfcIconFamily(value: unknown): value is DfcIconFamily {
  return typeof value === "string" && (SAVED_DFC_ICON_FAMILY_VALUES as readonly string[]).includes(value);
}

export function frameAnatomyOfProfile(profile: AnatomyProfile): FrameAnatomy {
  return {
    // The crown is drawn either as an overlay band (4.6a) or baked into the
    // template's `-legendary` masters (4.6f, FrameProfile.crownMasters).
    // A battle front draws none itself, but the switch is the CARD's and its
    // back — the ▼ back, which draws the crown (TODO 5.5: the ten MOM /
    // PMOM battles with a legendary back) — reads it through the front; so
    // does the double-faced saga front (TODO 5.5 (b): TLA #117 Fire Lord
    // Sozin, the legendary back of a saga with no crown of its own).
    crown:
      (profile.overlays ?? []).some((slot) => slot.anatomy === "crown") ||
      profile.crownMasters === true ||
      profile.dfc?.battle === true ||
      profile.dfc?.saga === true,
    twoColor: profile.twoColorMasters ?? [],
    collector: profile.collector !== undefined,
    stamp: (profile.overlays ?? []).some((slot) => slot.anatomy === "holoStamp"),
    // The icon family is a TRANSFORM FRONT body's (the family picks the
    // back body too, lib/cards/dfc.ts bodyFor); a modal card's housing has
    // no family, and a back body reads the card's key through the front.
    // (Not the battle front: every battle printed wears the plain ▲ / ▼, and
    // its back is the ▼ back whatever the key says — TODO 5.5.)
    dfcIcon: profile.dfc?.role === "front" && profile.dfc.layout === "transform" && profile.dfc.battle !== true,
    // The text alignment choice (4.21e): every frame with plain rules
    // boxes, unless it opts out (profileOffersRulesAlign).
    rulesAlign: profileOffersRulesAlign(profile),
    // A coloured border (4.30 white, 4.69 gold, 4.78 silver): a profile
    // that declares one.
    border: profileBorderColors(profile).length > 0,
    // Each part in its own colour (4.26): a seam, or the page's overlay.
    ...(profile.partColorSeam !== undefined || (profile.overlays ?? []).some((slot) => slot.anatomy === "partPage")
      ? { partColor: true as const }
      : {}),
    // The borderless nickname plate (6.3a): a floating slot. (The bordered
    // frames' plate, 6.3, is no switch: always drawn.)
    ...(profile.nickname?.floating !== undefined ? { nicknamePlate: true as const } : {}),
    // The List's stamp (4.76): a profile that declares it.
    ...(profile.listStamp !== undefined ? { listStamp: true as const } : {}),
  };
}

/** What `template` draws — from its CODE profile (overlays and pair masters
 *  are code-owned; an admin override never adds one). An unknown or legacy
 *  template reads as m15, as the renderers do (getFrameProfile). */
export function frameAnatomyOf(template: FrameTemplate | string | null | undefined): FrameAnatomy {
  return frameAnatomyOfProfile(getFrameProfile(template ?? undefined));
}

/** The coloured borders `template` offers (TODO 4.30 white, 4.69 gold,
 *  4.78 silver), in the creator's order — from its CODE profile, like
 *  frameAnatomyOf; empty
 *  where the frame draws none (`anatomy.border` false). */
export function frameBorderColorsOf(template: FrameTemplate | string | null | undefined): CardBorderColor[] {
  return profileBorderColors(getFrameProfile(template ?? undefined));
}

/** True when a template with `anatomy` draws the piece `key` at all — the
 *  ★ only where the collector line is, the stamp where the notch is, the
 *  icon family only on a transform front body. */
export function anatomyDrawn(anatomy: FrameAnatomy, key: FrameAnatomyKey): boolean {
  switch (key) {
    case "crown":
      return anatomy.crown;
    case "twoColor":
      return anatomy.twoColor.length > 0;
    case "stamp":
      return anatomy.stamp;
    case "dfcIcon":
      return anatomy.dfcIcon;
    case "rulesAlign":
      return anatomy.rulesAlign;
    case "border":
      return anatomy.border;
    case "partColor":
      return anatomy.partColor === true;
    case "nicknamePlate":
      return anatomy.nicknamePlate === true;
    case "listStamp":
      return anatomy.listStamp === true;
    default:
      return anatomy.collector;
  }
}

/**
 * True when a card of `cardType` can wear the two-colour frame on `profile`:
 * the profile has pair masters, and a LAND only where they are a land
 * frame's (FrameProfile.twoColorForLands: m15land, m15snowland and, since
 * TODO 4.56, the borderless land m15borderlessland). On m15 or m15artifact a
 * two-colour land would wear a nonland frame's gold-split (Shadowwood Hollow
 * and Sunfade Citadel, lands stored with no template and drawn on m15) —
 * owner round 17, 2026-09-30: the switch is hidden there, never offered. The
 * ONE rule the renderers (resolveTwoColor), the save (normalizeAnatomy), an
 * edit's flip (applyFrameAnatomyPatch) and the creator's switch
 * (offersTwoColor) share, so the preview never draws what the save drops.
 */
export function twoColorFits(profile: AnatomyProfile, cardType: string | null | undefined): boolean {
  if ((profile.twoColorMasters ?? []).length === 0) return false;
  return cardType !== "land" || profile.twoColorForLands === true;
}

/** twoColorFits for a stored template (its CODE profile, like
 *  frameAnatomyOf). */
export function twoColorFitsTemplate(
  template: FrameTemplate | string | null | undefined,
  cardType: string | null | undefined,
): boolean {
  return twoColorFits(getFrameProfile(template ?? undefined), cardType);
}

/** The ONE render rule for a switch: on only when it is exactly `true` —
 *  the collector line when its value is a printed style ("off" and absent
 *  are both off); the stamp when its value asks for one ("auto", "oval" or
 *  "triangle" — whether the CARD then draws it is holoStampWanted's call:
 *  "auto" needs a rare or mythic on an oval frame (any rarity on a triangle
 *  frame), and a token or emblem never draws one);
 *  the icon family when it names one of the families. */
export function anatomyOn(
  style: FrameAnatomyStyle | null | undefined,
  key: FrameAnatomyKey,
): boolean {
  if (key === "collector") return isCollectorStyle(style?.collector);
  if (key === "stamp") return isHoloStampSwitch(style?.stamp) && style?.stamp !== "none";
  if (key === "dfcIcon") return isDfcIconFamily(style?.dfcIcon);
  if (key === "rulesAlign") return style?.rulesAlign === "center";
  if (key === "border") return isCardBorderColor(style?.border);
  if (key === "listStamp") return wantsListStamp(style);
  return style?.[key] === true;
}

/** The switches a new card saved on `template` defaults to: `true` for each
 *  piece the template draws (whatever the card's type or colours, so the
 *  crown appears if the card becomes Legendary later), the collector line
 *  "off" where the template has its slot (NEW_CARD_ANATOMY), the stamp on
 *  "auto" where it has the notch (so the oval appears if the card is made
 *  rare later), never the ★ (NEW_CARD_ANATOMY), and — on a transform FRONT
 *  body, the one template that draws it — the icon family's default,
 *  `arrows` (today's ▲ / ▼, owner decision Q5, TODO 5.2: so a transform card
 *  saved by any path names its family and the back body it derives); a
 *  template that draws none drops the key at the save (normalizeAnatomy).
 *  NEVER the text alignment (4.21e, owner 2026-10-07: "New cards start
 *  left. Imports stay left.") — absent is left, so nothing is stamped —
 *  and NEVER a coloured border (4.30, 4.69, 4.78): a new card starts black, and
 *  absent is black — nor The List's stamp (4.76): a reprint marker is a
 *  printing's, never a default, and absent is off. */
export function anatomyDefaults(
  template: FrameTemplate | string | null | undefined,
): FrameAnatomyStyle {
  const anatomy = frameAnatomyOf(template);
  const out: FrameAnatomyStyle = {};
  if (anatomyDrawn(anatomy, "crown")) out.crown = true;
  if (anatomyDrawn(anatomy, "twoColor")) out.twoColor = true;
  if (anatomyDrawn(anatomy, "collector")) out.collector = NEW_CARD_ANATOMY.collector;
  if (anatomyDrawn(anatomy, "stamp")) out.stamp = NEW_CARD_ANATOMY.stamp;
  if (anatomyDrawn(anatomy, "dfcIcon")) out.dfcIcon = DEFAULT_DFC_ICON;
  if (anatomyDrawn(anatomy, "partColor")) out.partColor = true;
  // The borderless nickname plate (TODO 6.3a): on, where the frame draws
  // it — so a new card's nickname, typed now or later, prints as print
  // does. Every other frame drops it at the save.
  if (anatomyDrawn(anatomy, "nicknamePlate")) out.nicknamePlate = true;
  return out;
}

/**
 * The frame style as it is SAVED (create and update): a switch for a piece
 * the template can't draw is dropped — a `true`, so a template that gains
 * that piece later never changes the card, and a `false` too, since absent
 * already means off (a stored frame_style names only the switches its
 * template draws). So is the two-colour switch of a LAND on a template
 * whose pairs aren't a land frame's (twoColorFits: m15, m15artifact — owner
 * round 17, 2026-09-30), whatever the payload says. A switch the template
 * draws is kept either way — `false` is its owner's explicit "off".
 * The text alignment (4.21e) is stored as "center" or not at all: the
 * form's "left" — and anything else — is dropped on every template, so a
 * stored frame_style never names the default. The border (4.30, 4.69, 4.78) the
 * same way: "white", "gold" or "silver" on a template that draws that
 * colour, or not at all — and The List's stamp (4.76): `true` on a template
 * that declares it, or not at all.
 * Everything else is kept as it is. Returns the input itself when nothing is
 * dropped.
 */
export function normalizeAnatomy<T extends FrameAnatomyStyle>(
  frameStyle: T,
  template: FrameTemplate | string | null | undefined,
  cardType: string | null | undefined,
  /** The card's colour as it will be saved, where the caller knows it: the
   *  plain-land stand-in is kept only for a gold-keyed card (TODO 4.11).
   *  Absent: not judged by colour. */
  colors?: readonly ColorIdentity[] | null,
): T {
  const profile = getFrameProfile(template ?? undefined);
  const anatomy = frameAnatomyOfProfile(profile);
  let out = frameStyle;
  for (const key of FRAME_ANATOMY_KEYS) {
    const drawn =
      key === "twoColor"
        ? twoColorFits(profile, cardType)
        : key === "rulesAlign"
          ? anatomy.rulesAlign && frameStyle.rulesAlign === "center"
          : key === "border"
            ? profileDrawsBorder(profile, frameStyle.border)
            : key === "listStamp"
              ? anatomy.listStamp === true && frameStyle.listStamp === true
              : anatomyDrawn(anatomy, key);
    if (key in frameStyle && !drawn) {
      if (out === frameStyle) out = { ...frameStyle };
      delete out[key];
    }
  }
  // The first part's own colour (TODO 4.26, M2) only where a seam draws
  // it (split, aftermath): the Prepare page's first part is the card's own
  // colour, and every other frame has one part.
  if ("firstPartColor" in out && (profile.partColorSeam === undefined || !isPartColorList(out.firstPartColor))) {
    out = { ...out };
    delete out.firstPartColor;
  }
  // The plain-land stand-in (TODO 4.11) only where the frame declares one
  // (the Expeditions), only as `true`, and only on a card whose colour
  // keys gold (a mono-colour or colourless card never draws it).
  if (
    "plainLandMaster" in out &&
    (!profile.plainLandStandIn ||
      out.plainLandMaster !== true ||
      (colors !== undefined && pickFrameColorKey(colors) !== "m"))
  ) {
    out = { ...out };
    delete out.plainLandMaster;
  }
  // The dungeon's stone (TODO 4.86, decision Q5) only on a frame that
  // draws the map (FrameProfile.dungeon), and only a tone other than stone
  // (absent IS stone: the form's "stone" — and anything that is no tone —
  // is never stored).
  if ("dungeonTone" in out && (!profile.dungeon || !isDungeonTone(out.dungeonTone) || out.dungeonTone === DEFAULT_DUNGEON_TONE)) {
    out = { ...out };
    delete out.dungeonTone;
  }
  // A stamp naming the other shape on a frame that draws only its own (a
  // triangle printing on a borderless frame, owner Round 70): "none".
  if ("stamp" in out) {
    const stamp = stampForTemplate(out.stamp, template);
    if (stamp !== out.stamp) out = { ...out, stamp } as T;
  }
  return out;
}

/**
 * The stamp value a card keeps on `template` (owner Round 70): "none" for a
 * shape the frame does not draw on a frame that draws only its own (a
 * Universes Beyond printing's "triangle" on a borderless frame — the import
 * and the "Use Borderless" offer), else the value as given. A frame with a
 * stamp slot per shape (the source-material frame's oval and triangle, TODO
 * 4.36a) keeps a value ANY of its slots draws.
 */
export function stampForTemplate<T>(stamp: T, template: FrameTemplate | string | null | undefined): T | "none" {
  const slots = (getFrameProfile(template ?? undefined).overlays ?? []).flatMap((s) => (s.anatomy === "holoStamp" ? [s] : []));
  if (slots.length === 0) return stamp;
  for (const slot of slots) {
    const kept = stampValueForFrame(stamp, slot.stamp);
    if (kept === stamp) return stamp;
  }
  return "none";
}

/**
 * A NEW card's stored frame style (createCardAction — the one insert behind
 * the creator, the AI jobs and remixes): every switch the payload doesn't
 * name defaults to its template's (anatomyDefaults) — an import names only
 * what its printing says (importedAnatomy), so the rest get this default
 * too — then the save rule applies (normalizeAnatomy, with the card's type).
 * An explicit `false` (a crownless Legendary printing, a Legendary
 * showcase, the creator's off switch) stays. The input itself when nothing changes.
 */
export function newCardFrameStyle<T extends FrameStyle>(
  frameStyle: T,
  cardType: string | null | undefined,
  colors?: readonly ColorIdentity[] | null,
): T {
  const defaults = anatomyDefaults(frameStyle.template);
  let stamped = frameStyle;
  for (const key of FRAME_ANATOMY_KEYS) {
    if (stamped[key] === undefined && defaults[key] !== undefined) {
      if (stamped === frameStyle) stamped = { ...frameStyle };
      Object.assign(stamped, { [key]: defaults[key] });
    }
  }
  return normalizeAnatomy(stamped, frameStyle.template, cardType, colors);
}

/** The anatomy switches a stored frame_style names (the booleans, a
 *  collector style or "off", a ★ that is `true`, a stamp value, an icon
 *  family) — what a remix keeps of its parent's (the creator's
 *  remixValuesFrom, and the AI deck remix of an own card): an explicit off
 *  stays off, and a switch the parent never set gets the new-card default.
 *  Anything else is not a switch. */
export function storedAnatomyOf(frameStyle: unknown): FrameAnatomyStyle {
  const stored = (frameStyle ?? {}) as Record<string, unknown>;
  const out: FrameAnatomyStyle = {};
  if (typeof stored.crown === "boolean") out.crown = stored.crown;
  if (typeof stored.twoColor === "boolean") out.twoColor = stored.twoColor;
  if (isCollectorSwitch(stored.collector)) out.collector = stored.collector;
  if (stored.star === true) out.star = true;
  if (isHoloStampSwitch(stored.stamp)) out.stamp = stored.stamp;
  if (isDfcIconFamily(stored.dfcIcon)) out.dfcIcon = stored.dfcIcon;
  if (stored.rulesAlign === "center") out.rulesAlign = "center";
  if (isCardBorderColor(stored.border)) out.border = stored.border;
  if (typeof stored.partColor === "boolean") out.partColor = stored.partColor;
  if (typeof stored.nicknamePlate === "boolean") out.nicknamePlate = stored.nicknamePlate;
  if (stored.listStamp === true) out.listStamp = true;
  if (isPartColorList(stored.firstPartColor)) out.firstPartColor = [...stored.firstPartColor];
  if (stored.plainLandMaster === true) out.plainLandMaster = true;
  if (isDungeonTone(stored.dungeonTone) && stored.dungeonTone !== DEFAULT_DUNGEON_TONE) out.dungeonTone = stored.dungeonTone;
  return out;
}

// ---------------------------------------------------------------------------
// Colour pairs
// ---------------------------------------------------------------------------

const WORD_LETTER: Partial<Record<ColorIdentity, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};

const LETTER_WORD: Record<string, ColorIdentity> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
};

function pairOfLetters(letters: Iterable<string>): TwoColorPair | null {
  const distinct = [...new Set(letters)];
  if (distinct.length !== 2) return null;
  const sequence = canonicalColorSequence(distinct).toLowerCase();
  return (TWO_COLOR_PAIRS as readonly string[]).includes(sequence) ? (sequence as TwoColorPair) : null;
}

/** The card's colour PAIR: exactly two WUBRG words in its identity, in
 *  printed order (TWO_COLOR_PAIRS), or null. The "multicolor" (and
 *  "colorless") token is ignored; the cost is never read — an explicit mono
 *  or three-colour identity stays what it is whatever the cost says. */
export function twoColorPairOf(colors: readonly ColorIdentity[] | null | undefined): TwoColorPair | null {
  const letters: string[] = [];
  for (const color of colors ?? []) {
    const letter = WORD_LETTER[color];
    if (letter) letters.push(letter);
  }
  return pairOfLetters(letters);
}

/** A pair's identity words, first colour first (["white", "blue"]) — what
 *  the creator, the import and a confirmed edit store. */
export function pairColorIdentity(pair: TwoColorPair): [ColorIdentity, ColorIdentity] {
  return [LETTER_WORD[pair[0].toUpperCase()], LETTER_WORD[pair[1].toUpperCase()]];
}

/** Each coloured pip's colours, as WUBRG letters: {W} → [W], {W/U} and
 *  {W/U/P} → [W, U]; a twobrid {2/W} and a mono Phyrexian {W/P} are mono
 *  pips (they pay with one colour); generic, {X}, {C}, {S} and {C/P} are
 *  no coloured pip. */
function colouredPips(cost: string | null | undefined): string[][] {
  const pips: string[][] = [];
  for (const [, inner] of (cost ?? "").matchAll(/\{([^{}]+)\}/g)) {
    const letters = [
      ...new Set(
        inner
          .toUpperCase()
          .split("/")
          .map((part) => part.trim())
          .filter((part) => part in LETTER_WORD),
      ),
    ];
    if (letters.length > 0) pips.push(letters);
  }
  return pips;
}

/** The pair a cost's coloured pips span, or null when they span anything
 *  but exactly two colours — the "Two colours" row's pre-fill, never a
 *  render input. */
export function twoColorFromCost(cost: string | null | undefined): TwoColorPair | null {
  return pairOfLetters(colouredPips(cost).flat());
}

/**
 * Whether the two-colour frame is FOR this card — the creator shows its
 * switch (and a stored card's hint) only then (4.6 review 2026-09-29):
 *   • the card can wear it on its frame at all (twoColorFits: the template
 *     has pair masters, and a LAND only on a land frame — owner round 17,
 *     2026-09-30: never offered for a two-colour land drawn on m15);
 *   • and the identity holds a pair (twoColorPairOf; the "multicolor" token
 *     ignored);
 *   • or it is plain "multicolor" (no colour word) and the cost spans exactly
 *     two colours — the pair switching it on pre-fills;
 *   • or it is plain "multicolor" with no coloured pip (a land, a
 *     colour-indicator card): only the "Two colours" row can name its pair.
 * Never for an identity with one or three-plus colour words (an explicit
 * identity is never overridden by the cost), and never for a plain
 * "multicolor" card whose cost spans one or three-plus colours (turning it
 * on would offer a pair its cost contradicts).
 */
export function offersTwoColor(
  colors: readonly ColorIdentity[] | null | undefined,
  cost: string | null | undefined,
  frame: { template: FrameTemplate | string | null | undefined; cardType: string | null | undefined },
): boolean {
  if (!twoColorFitsTemplate(frame.template, frame.cardType)) return false;
  if (twoColorPairOf(colors) !== null) return true;
  const identity = colors ?? [];
  if (!identity.includes("multicolor") || identity.some((color) => WORD_LETTER[color] !== undefined)) return false;
  return twoColorFromCost(cost) !== null || colouredPips(cost).length === 0;
}

/** One face as the two-colour switch reads it: its frame, type, the colour
 *  it wears and its cost. */
export type TwoColorFace = {
  template: FrameTemplate | string | null | undefined;
  cardType: string | null | undefined;
  colors: readonly ColorIdentity[] | null | undefined;
  cost: string | null | undefined;
};

/**
 * Which faces of a card the ONE two-colour switch (`frame_style.twoColor`)
 * dresses (TODO 5.13d, #905's check): the front where offersTwoColor reads
 * its own colours on its own frame; a double-faced card's BACK where it
 * would DRAW a pair — the colour it wears is a pair (it has no row of its
 * own to name one: its colour chips do) on the BODY the form derives for it
 * — and only while the front's frame keeps the switch at the save
 * (normalizeAnatomy keeps `twoColor` by the FRONT template's pairs). So a
 * mono creature front over a two-colour back — MH3 #237's shape, KHM #114
 * — offers the switch that turns the back's pair off, which a new card
 * starts on (NEW_CARD_ANATOMY).
 */
export function twoColorSwitchFaces(front: TwoColorFace, back: TwoColorFace | null): { front: boolean; back: boolean } {
  return {
    front: offersTwoColor(front.colors, front.cost, front),
    back:
      back !== null &&
      Boolean(back.template) &&
      twoColorFitsTemplate(front.template, front.cardType) &&
      twoColorFitsTemplate(back.template, back.cardType) &&
      twoColorPairOf(back.colors) !== null,
  };
}

/**
 * The two-colour DRESS print uses for a card (design 2026-09-29, §1.2):
 *   • "hybrid" — every coloured pip is a two-colour hybrid ({G/W}{G/W},
 *     TLA #212), or a NONLAND card has no coloured pip at all (the
 *     colour-indicator cards, MH2 #186);
 *   • "split" — anything else: a two-colour cost (FDN #122), a mixed cost of
 *     hybrid and mono pips (STX #175, MKM #238), twobrid / mono-Phyrexian
 *     pips (mono pips), every land (the land frame's own split, MKM) and
 *     every token (no cost; the token design's own split, 4.48).
 */
export function twoColorDressOf(
  cost: string | null | undefined,
  cardType: string | null | undefined,
): TwoColorDress {
  // A land prints its land frame's split; a token has no cost at all and
  // prints the token design's own split (4.48), never the hybrid dress.
  if (cardType === "land" || cardType === "token") return "split";
  const pips = colouredPips(cost);
  if (pips.length === 0) return "hybrid";
  return pips.every((letters) => letters.length === 2) ? "hybrid" : "split";
}

/** The facts the anatomy of one card face depends on. */
/** What a card's type line tells its frame: the card type and the
 *  supertype words (CardPreviewData, a preview face and the creator form all
 *  carry both) — and its mana cost, which picks a two-colour card's dress
 *  (twoColorDressOf: hybrid only when every coloured pip is hybrid). */
export type FrameTypeInfo = {
  cardType?: string | null;
  supertype?: string | null;
  cost?: string | null;
};

/** An artifact, as far as the frame goes: the Artifact card type, or
 *  "Artifact" among the supertype words (an "Artifact Creature — Juggernaut"
 *  is the creature type with the Artifact supertype). */
export function isArtifactFrameType(type: FrameTypeInfo | null | undefined): boolean {
  if (!type) return false;
  if (type.cardType === "artifact") return true;
  return (type.supertype ?? "")
    .split(/\s+/)
    .some((word) => word.toLowerCase() === "artifact");
}

export type AnatomyFacts = {
  colors: readonly ColorIdentity[] | null | undefined;
  cost?: string | null;
  cardType?: string | null;
  supertype?: string | null;
  /** The face's double-faced block (CardPreviewData.dfc, lib/cards/faces.ts
   *  — TODO 5.1a): the icon FAMILY the card wears (`icon`, `arrows` when the
   *  stored key is absent — never read from the switch, which is off for an
   *  absent key) and the face's role. The icon rider is keyed from it. */
  dfc?: {
    role: DfcIconRole;
    icon: DfcIconFamily | null;
    /** The modal strip rider's key (TODO 5.1c, lib/cards/faces.ts
     *  stripKeyOf): the OTHER face's colour key as the prints paint the
     *  strip — a letter, `m` for a two-colour spell, `l` for a two-colour
     *  land or a hybrid-dressed front, `c` for a colourless face. */
    stripKey?: string | null;
  } | null;
  /** The SECOND part of a two-part card (TODO 4.26: the Prepare spell, a
   *  split or aftermath half) — its own colour (`back_face.color_identity`;
   *  absent or empty = the card's) and its cost, which picks a pair page's
   *  dress. */
  part?: PartFacts | null;
  /** The two masters the card's per-part colour seam paints (TODO 4.26 —
   *  partColorSplitFor in components/cards/frame-layer.tsx: the first
   *  part's left of the seam, the second part's right of it), or null where
   *  the card paints one master. The fuse bar's fade reads it (the
   *  `partBar` overlay, TODO 4.7's fuse); every other rider ignores it. */
  partSeam?: { leftKey: string; rightKey: string } | null;
};

/** The second part's colour facts (TODO 4.26). */
export type PartFacts = {
  colors: readonly ColorIdentity[] | null | undefined;
  cost?: string | null;
};

/**
 * The PAGE key a Prepare spell prints (TODO 4.26; print: SOS / SOC / FRA,
 * docs/FRAMES.md "Each part in its own colour"), or null when the part
 * names no colour of its own (it prints the card's): a mono spell its
 * colour's letter; a two-colour spell the PAIR's page — gold bars (`wu`)
 * for a gold cost, the hybrid's grey bars (`wu-h`) for an all-hybrid one
 * (twoColorDressOf, the creature's rule); "multicolor" or three colours and
 * more the gold `m`; colourless `c`.
 */
export function partPageKeyOf(part: PartFacts | null | undefined): string | null {
  const colors = part?.colors ?? [];
  if (colors.length === 0) return null;
  const pair = twoColorPairOf(colors);
  if (pair) return twoColorDressOf(part?.cost, "nonland") === "hybrid" ? `${pair}-h` : pair;
  const letters = colors.map((c) => WORD_LETTER[c]).filter((l): l is string => Boolean(l));
  if (letters.length === 1) return letters[0]!.toLowerCase();
  if (letters.length > 1 || colors.includes("multicolor")) return "m";
  return "c";
}

/** The two-colour look a card draws (TODO 4.6b). */
export type TwoColorLook = {
  pair: TwoColorPair;
  dress: TwoColorDress;
  /** The pair master painted instead of the gold "m" (TWO_COLOR_MASTER_KEYS). */
  masterKey: string;
  /** The stat plate the pair paints where its profile names one
   *  (FrameProfile.twoColorPlate; plateKeyFor). */
  plateKey?: string;
};

/**
 * The two-colour look a card draws, or null for the gold frame (today's
 * look): the switch is on (FrameStyle.twoColor === true), the identity is a
 * stored pair, and the card can wear the profile's pair masters
 * (twoColorFits — a LAND only a land frame's). The dress is print's for the
 * cost (twoColorDressOf); a dress the template has no masters for falls back
 * to its gold-split masters (a hybrid artifact on m15artifact, which has no
 * hybrid plate yet), else to gold.
 */
export function resolveTwoColor(
  profile: AnatomyProfile,
  style: FrameAnatomyStyle | null | undefined,
  facts: AnatomyFacts,
): TwoColorLook | null {
  const dresses = profile.twoColorMasters;
  if (!dresses || !twoColorFits(profile, facts.cardType) || !anatomyOn(style, "twoColor")) return null;
  const pair = twoColorPairOf(facts.colors);
  if (!pair) return null;
  const wanted = twoColorDressOf(facts.cost, facts.cardType);
  const dress = dresses.includes(wanted) ? wanted : dresses.includes("split") ? "split" : null;
  if (!dress) return null;
  return {
    pair,
    dress,
    masterKey: dress === "hybrid" ? `${pair}-h` : pair,
    ...(profile.twoColorPlate ? { plateKey: profile.twoColorPlate } : profile.pairPlates ? { plateKey: dress === "hybrid" ? `${pair}-h` : pair } : {}),
  };
}

/** The stat plate (`pt/{color}.png`) a card paints: its colour key, except
 *  the hybrid dress's grey plate ("c", m15PTC), a pair on a profile that
 *  names its pairs' plate (FrameProfile.twoColorPlate — the full-art
 *  token's grey "c", 4.48), an ARTIFACT on a profile whose plate follows
 *  the type-dressed master (FrameProfile.artifactPlateKeys — the Ravnica
 *  City's colourless artifact "a", 4.61; `type` is the card's type line,
 *  the same facts frameMasterKey dresses the master by) and a colourless
 *  card on a profile that names its plate (FrameProfile.colorlessPlateKey —
 *  the Universes Beyond extended-art frame's silver artifact "a", 4.25). A
 *  gold-split pair elsewhere keeps the gold "m" plate its colour key
 *  already is. Every renderer path (both renderers, the finish masks, the
 *  bake's preload) reads it with the card's profile and type. */
export function plateKeyFor(
  colorKey: string,
  look: TwoColorLook | null,
  profile: Pick<FrameProfile, "colorlessPlateKey" | "artifactPlateKeys"> | null,
  type?: FrameTypeInfo | null,
): string {
  if (look?.plateKey) return look.plateKey;
  if (look?.dress === "hybrid") return "c";
  const dressed = look ? undefined : profile?.artifactPlateKeys?.[colorKey as FrameColorKey];
  if (dressed && isArtifactFrameType(type)) return dressed;
  if (!look && colorKey === "c" && profile?.colorlessPlateKey) return profile.colorlessPlateKey;
  return colorKey;
}

// ---------------------------------------------------------------------------
// The crown and the overlays
// ---------------------------------------------------------------------------

/** Card types that never print the standard crown: a planeswalker (0 of
 *  1,271 legendary walker printings on the 2015 frame), a token (a token's
 *  crown is its own design's: the M20 full-art token's, 4.48, and the
 *  2014–19 arch's gold one, 4.53b — `tokens` below), a battle, an emblem. */
const CROWNLESS_CARD_TYPES: ReadonlySet<string> = new Set(["planeswalker", "token", "battle", "emblem"]);

/** A card the crown prints on: the whole word Legendary in the supertype
 *  ("Lengendary" is not), and a card type that prints one — a TOKEN only
 *  where the crown is a token design's own (`tokens`: the frame's crown
 *  slot says so, FrameOverlaySlot `tokens` — crownsTokens). */
export function qualifiesForCrown(facts: Pick<AnatomyFacts, "cardType" | "supertype">, tokens = false): boolean {
  if (!supertypeHasWord(facts.supertype, "Legendary")) return false;
  const cardType = facts.cardType ?? "";
  return !CROWNLESS_CARD_TYPES.has(cardType) || (tokens && cardType === "token");
}

/** True when `profile`'s crown is a token design's own (TODO 4.48: the M20
 *  full-art token's band; 4.53b: the 2014–19 arch's gold band —
 *  FrameOverlaySlot `tokens`), so a Legendary token draws it. */
export function crownsTokens(profile: Pick<FrameProfile, "overlays">): boolean {
  return (profile.overlays ?? []).some((slot) => slot.anatomy === "crown" && slot.tokens === true);
}

/** An overlay a render draws: `path` is the image (a frames-bucket or
 *  public/frames path), stretched over `rect`. */
export type ResolvedFrameOverlay = {
  anatomy: FrameOverlaySlot["anatomy"];
  rect: Rect;
  key: string;
  path: string;
};

/** The facts the stamp's rule reads beside the colour key. */
export type HoloStampFacts = Pick<AnatomyFacts, "cardType"> & {
  rarity?: string | null;
  /** The shape the frame's notch is cut for — set by resolveFrameOverlays
   *  from the slot, never by a caller ("auto" stamps every rarity on a
   *  triangle frame: lib/cards/holo-stamp.ts holoStampWanted). */
  shape?: HoloStampShape | null;
  /** The frame draws only its own shape (the borderless frames, TODO 4.9d)
   *  — set by resolveFrameOverlays from the slot, never by a caller. */
  ownShapeOnly?: boolean | null;
  /** The slot is the frame's second shape, drawn only when the value names
   *  it (the source-material triangle, TODO 4.36a) — set by
   *  resolveFrameOverlays from the slot, never by a caller. */
  namedOnly?: boolean | null;
};

/**
 * The overlays one card face| null;
};

/**
 * The colour key of a colour-keyed icon rider (TODO 5.13b: the spark
 * front's disc, the frame's colour darkened on print): the face's frame
 * colour key — a pair master's FIRST colour (the rim round the well is
 * the first colour's on the pair masters), an artifact dressed as the
 * template's artifact master (`artifactMasterKeys`: `c` → `a`) — remapped
 * by the slot's `glyphColorKeyMap`.
 */
export function dfcIconRiderColorKey(
  profile: AnatomyProfile,
  slot: Extract<FrameOverlaySlot, { anatomy: "dfcIcon" }>,
  style: FrameAnatomyStyle | null | undefined,
  facts: AnatomyFacts & { colorKey: string },
): string {
  const look = resolveTwoColor(profile, style, facts);
  const dressed = profile.artifactMasterKeys?.[facts.colorKey as FrameColorKey];
  const base = look ? look.pair.slice(0, 1) : dressed && isArtifactFrameType(facts) ? dressed : facts.colorKey;
  return slot.glyphColorKeyMap?.[base] ?? base;
}

/**
 * The overlays one card face draws over its frame master, in order — the ONE
 * rule the preview (FrameOverlayLayer), the bake, both finish masks and the
 * bake's preload (frameAssetPathsFor) share. Per anatomy (the slot's
 * discriminant), under its own rule (overlayWanted):
 *   • the crown draws when its switch is on and the card qualifies
 *     (qualifiesForCrown). Its key is the pinline of the master actually
 *     drawn: the pair (both dresses share one crown band per pair) when the
 *     two-colour look is drawn, else the card's colour key (`colorKey`,
 *     pickFrameColorKey) — "m" for a pair drawn gold — remapped by the
 *     slot's keyMap;
 *   • the holofoil stamp's notch (4.9c) draws when the card's switch wants
 *     a stamp (holoStampWanted: "auto" on a rare or mythic — on every
 *     rarity where the slot's shape is the triangle —, never a token
 *     or emblem), keyed the same way — a card drawn as its pair master, in
 *     either dress, asks for the pair's notch (M15_HOLO_STAMP publishes the
 *     ten pairs since the 4.9c follow-up; one piece per pair serves the
 *     split and the hybrid master, whose bar under the notch is the same
 *     pixels);
 *   • the transform icon rider (TODO 5.1a) draws on a face whose `dfc`
 *     block names a family — `arrows` for an absent key (lib/cards/faces.ts
 *     dfcIconOf), so NOT the `dfcIcon` switch, which is off for an absent
 *     key — keyed by the family's glyph for the BODY's role (profile.dfc:
 *     the front glyph on a front body, the back glyph on the 2016–22 back;
 *     the ▼ back carries no slot). No per-card switch: every transform face
 *     prints its glyph;
 *   • the modal strip rider (TODO 5.1c) draws the OTHER face's colour's tab
 *     over the strip the master paints — keyed by `dfc.otherFace.stripKey`
 *     (faces.ts stripKeyOf: the prints' rule), remapped by the slot's
 *     keyMap, and only when it differs from the key the master already
 *     paints (mdfcStripOwnKey): a mono-colour card draws none.
 * A key the slot doesn't publish draws nothing: never a stand-in.
 */
export function resolveFrameOverlays(
  profile: AnatomyProfile,
  style: FrameAnatomyStyle | null | undefined,
  facts: AnatomyFacts & HoloStampFacts & { colorKey: string },
): ResolvedFrameOverlay[] {
  const slots = profile.overlays;
  if (!slots || slots.length === 0) return [];
  const out: ResolvedFrameOverlay[] = [];
  for (const slot of slots) {
    let key: string;
    if (slot.anatomy === "dfcIcon") {
      const family = facts.dfc?.icon;
      const role = profile.dfc?.role ?? facts.dfc?.role;
      if (!family || !role) continue;
      key = dfcIconGlyph(family, role);
      // A glyph re-cut onto print under a key of its own (TODO 5.13b, owner
      // Q7): the spark's toned disc per colour, the planeswalker's size.
      const pattern = slot.glyphKeys?.[key];
      if (pattern) key = pattern.replace("{color}", dfcIconRiderColorKey(profile, slot, style, facts));
    } else if (slot.anatomy === "partPage") {
      const page = drawnPartPageKey(profile, slot, style, facts);
      if (page === null) continue;
      key = page;
    } else if (slot.anatomy === "partBar") {
      // The fuse bar's fade (TODO 4.7's fuse): only where the card's two
      // parts paint two DIFFERENT masters past the seam — the caller's
      // partColorSplitFor (components/cards/frame-layer.tsx), the split
      // both renderers draw; the `in` piece in the second part's colour,
      // the `out` piece in the first's.
      const seam = facts.partSeam;
      if (!seam || seam.leftKey === seam.rightKey) continue;
      key = slot.side === "in" ? seam.rightKey : seam.leftKey;
    } else if (slot.anatomy === "mdfcStrip") {
      const other = facts.dfc?.stripKey;
      if (!other) continue;
      key = slot.keyMap?.[other] ?? other;
      // The key the master paints: a colourless ARTIFACT face wears the
      // artifact master (artifactMasterKeys), whose tab is `a`'s (TODO
      // 5.11a: the bodies' `c` is the see-through frame's own tab).
      const dressed = profile.artifactMasterKeys?.[facts.colorKey as FrameColorKey];
      const ownKey = dressed && isArtifactFrameType(facts) ? dressed : facts.colorKey;
      const own = mdfcStripOwnKey(resolveTwoColor(profile, style, facts), ownKey);
      if (own !== null && (slot.keyMap?.[own] ?? own) === key) continue;
    } else {
      const wanted =
        slot.anatomy === "holoStamp"
          ? overlayWanted(slot.anatomy, style, { ...facts, shape: slot.stamp.shape, ownShapeOnly: slot.stamp.ownShapeOnly === true, namedOnly: slot.stamp.namedOnly === true })
          : overlayWanted(slot.anatomy, style, facts, slot.anatomy === "crown" && slot.tokens === true);
      if (!wanted) continue;
      const look = resolveTwoColor(profile, style, facts);
      const goldPair = slot.anatomy === "crown" && slot.pairCrownOnGold ? twoColorPairOf(facts.colors) : null;
      // (The Prepare notch is keyed by the master itself, either dress —
      // FrameOverlaySlot.keyByMaster, TODO 4.27b.)
      const byMaster = slot.anatomy === "holoStamp" && slot.keyByMaster === true;
      const base = look ? (byMaster ? look.masterKey : look.pair) : goldPair ?? facts.colorKey;
      // A template that dresses a colour key in two masters by type
      // (artifactMasterKeys) keys an artifact's overlay by its own master.
      const artifact = slot.artifactKeyMap?.[base] !== undefined && isArtifactFrameType(facts);
      key = (artifact ? slot.artifactKeyMap?.[base] : undefined) ?? slot.keyMap?.[base] ?? base;
      // A notch whose foot holds the part page's own foot (the Omen frame,
      // TODO 4.27: the page runs down into the arch) is keyed by BOTH
      // colours where the page is drawn in its own — the piece built over
      // the very master and page the card paints (`<key>/page-<page>`).
      if (slot.anatomy === "holoStamp" && slot.pageKeyed === true) {
        const pageSlot = slots.find((s) => s.anatomy === "partPage");
        const page = pageSlot ? drawnPartPageKey(profile, pageSlot, style, facts) : null;
        if (page !== null) key = `${key}/page-${page}`;
      }
    }
    if (!slot.keys.includes(key)) continue;
    out.push({ anatomy: slot.anatomy, rect: slot.rect, key, path: slot.assetPathTemplate.replace("{key}", key) });
  }
  return out;
}

/**
 * The key of the page a part-page slot draws on this card (TODO 4.26), or
 * null where it draws none: the Prepare spell's page — and the adventure's,
 * the Omen's — in its own colour, only with the switch on, and only where it
 * is not the page the master already paints (the pair master's own page, or
 * the colour's). (The adventure's page maps a two-colour spell to its gold
 * page — the slot's keyMap; Prepare's slot has none.) The ONE answer the
 * page overlay and a page-keyed notch (FrameOverlaySlot.pageKeyed) share.
 */
function drawnPartPageKey(
  profile: AnatomyProfile,
  slot: FrameOverlaySlot,
  style: FrameAnatomyStyle | null | undefined,
  facts: AnatomyFacts & { colorKey: string },
): string | null {
  if (!anatomyOn(style, "partColor")) return null;
  const pageKey = partPageKeyOf(facts.part);
  if (!pageKey) return null;
  const mapped = slot.keyMap?.[pageKey] ?? pageKey;
  const look = resolveTwoColor(profile, style, facts);
  if (mapped === (look ? look.masterKey : facts.colorKey)) return null;
  // A slot with no page of its own for a pair (the adventure's maps it to
  // gold) draws nothing over that pair's own master (TODO 4.6f): the
  // adventure's pair masters paint the pair's pages themselves — MKM
  // #212's G|U spell sits on its G|U creature's split pages — whatever
  // the spell's dress. (Prepare publishes its pair pages: unchanged.)
  if (look && slot.keyMap?.[pageKey] !== undefined && twoColorPairOf(facts.part?.colors) === look.pair) return null;
  return slot.keys.includes(mapped) ? mapped : null;
}

/** The strip key a modal face's MASTER already paints (TODO 5.1c): the
 *  face's own colour key, `m` on a split pair master (inside the piece's
 *  cut its strip is the gold master's, byte for byte), null on the hybrid
 *  dress (the first colour's tab, its tip lerped towards the second — no
 *  piece equals it, so a rider always covers it). The rider is drawn ONLY
 *  when the other face's key differs — the owner's choice (round 32,
 *  2026-10-06): a mono-colour card draws no piece at all. Drawing it would
 *  change nothing (the block-snapped cut is byte-identical over its own
 *  master at HD and at the 750 bake, scripts/lib/cc-frames.mjs
 *  stripRiderInterior), so the rule is a choice, not a necessity. */
export function mdfcStripOwnKey(look: TwoColorLook | null, colorKey: string): string | null {
  if (!look) return colorKey;
  return look.dress === "hybrid" ? null : "m";
}

/** Whether a face's switches and facts ask for an overlay of `anatomy` at
 *  all — each rider's own rule, keyed by the slot's discriminant (the
 *  master's key is the caller's). */
function overlayWanted(
  anatomy: Exclude<FrameOverlaySlot["anatomy"], "dfcIcon" | "mdfcStrip" | "partPage" | "partBar">,
  style: FrameAnatomyStyle | null | undefined,
  facts: AnatomyFacts & HoloStampFacts,
  /** The crown slot is a token design's own (FrameOverlaySlot `tokens`). */
  tokens = false,
): boolean {
  switch (anatomy) {
    case "crown":
      return anatomyOn(style, "crown") && qualifiesForCrown(facts, tokens);
    case "holoStamp":
      return anatomyOn(style, "stamp") && holoStampWanted(style?.stamp, facts);
  }
}

/** The holofoil stamp one card face draws (TODO 4.9c), as both renderers,
 *  the rules layout and the creator read it. */
export type ResolvedHoloStamp = {
  shape: HoloStampShape;
  /** The face's tone (holoStampToneOf): the hologram, or the matte grey a
   *  triangle frame prints on a common and an uncommon. */
  tone: HoloStampTone;
  /** The notch overlay (its image is drawn by resolveFrameOverlays, inside
   *  both sheen masks). */
  notch: ResolvedFrameOverlay;
  /** The oval the art fills. */
  oval: Rect;
  /** Where the art bitmap is stretched (the oval and its black margin),
   *  drawn above the sheens — outside the foil mask. */
  artRect: Rect;
  /** The rules keep-out over the arch, for DrawnStats.stamp (its bounds,
   *  where the slot declares a shape — the station layout reads this). */
  keepOut: Rect;
  /** The keep-out as the arch's shape (the borderless frames, TODO 4.9d):
   *  the rules boxes read it in place of `keepOut` when set. */
  keepOutShape?: readonly Rect[];
  /** Drawn ABOVE the ability rows (HoloStampArt.aboveRows: the borderless
   *  walkers): the renderers leave `notch` out of the frame layer and the
   *  finish masks (notInFrameLayer) and draw it, then the oval, after the
   *  rules layer. */
  aboveRows?: true;
  /** The oval sits on a painted strip (HoloStampArt.ring): both renderers
   *  draw holoStampArtOf(shape, tone, ring, turned). */
  ring?: "strip";
  /** The stamp is turned with a landscape card (HoloStampArt.turned: the
   *  Room's, TODO 4.27): both renderers draw the turned oval bitmap. */
  turned?: true;
};

/**
 * The stamp a card face draws on `profile`, or null: the switch wants one
 * for this card (holoStampWanted) AND the profile's `holoStamp` notch is
 * drawn for the master the card paints (resolveFrameOverlays: the colour's
 * notch, or the pair's for a card drawn as its pair master). The oval is
 * never drawn without its notch — the straight box edge would run through
 * it — so a face with a stamp switch on a frame without the notch shows
 * nothing, and the creator says why.
 */
export function resolveHoloStamp(
  profile: AnatomyProfile,
  style: FrameAnatomyStyle | null | undefined,
  facts: AnatomyFacts & HoloStampFacts & { colorKey: string },
): ResolvedHoloStamp | null {
  const notch = resolveFrameOverlays(profile, style, facts).find((o) => o.anatomy === "holoStamp");
  if (!notch) return null;
  // The slot that drew it — a frame with a slot per shape (the
  // source-material frame's oval and triangle, TODO 4.36a) draws at most
  // one (the second is `namedOnly`): the one whose piece is this notch.
  const slot = (profile.overlays ?? []).find(
    (s): s is Extract<FrameOverlaySlot, { anatomy: "holoStamp" }> => s.anatomy === "holoStamp" && s.assetPathTemplate.replace("{key}", notch.key) === notch.path,
  );
  if (!slot) return null;
  const art: HoloStampArt = slot.stamp;
  return {
    shape: art.shape,
    tone: holoStampToneOf(art.shape, facts.rarity),
    notch,
    oval: art.oval,
    artRect: holoStampArtRect(art.oval, art.turned === true),
    keepOut: art.keepOut,
    ...(art.keepOutShape ? { keepOutShape: art.keepOutShape } : {}),
    ...(art.aboveRows ? { aboveRows: true as const } : {}),
    ...(art.ring ? { ring: art.ring } : {}),
    ...(art.turned ? { turned: true as const } : {}),
  };
}

/**
 * The overlays a face draws IN THE FRAME LAYER (and its finish masks): all
 * of them but a stamp notch drawn above the ability rows
 * (ResolvedHoloStamp.aboveRows — the borderless walkers, TODO 4.9d), which
 * the renderers draw after the rules layer instead. Unchanged (the same
 * array) on every other face.
 */
export function frameLayerOverlays<T extends ResolvedFrameOverlay>(overlays: readonly T[], stamp: ResolvedHoloStamp | null | undefined): readonly T[] {
  return stamp?.aboveRows ? overlays.filter((o) => o.anatomy !== "holoStamp") : overlays;
}

/** The crown's switch is on and the card prints one (the ONE test the
 *  overlay band and a crowned master share). */
function crownOn(style: FrameAnatomyStyle | null | undefined, facts: Pick<AnatomyFacts, "cardType" | "supertype">): boolean {
  return anatomyOn(style, "crown") && qualifiesForCrown(facts);
}

/**
 * The master a card paints on a profile whose crown is baked into its
 * masters (FrameProfile.crownMasters, TODO 4.6f): `masterKey`'s crowned
 * twin (`w` → `w-legendary`, a pair → `wu-legendary`) when the crown's
 * switch is on and the card qualifies, else `masterKey` as given — the ONE
 * rule frameMasterKey applies for both renderers, the finish masks and the
 * bake's preload. A profile that draws its crown as an overlay band (or
 * none) paints `masterKey` unchanged.
 */
export function crownedMasterKey(
  profile: AnatomyProfile,
  style: FrameAnatomyStyle | null | undefined,
  facts: Pick<AnatomyFacts, "cardType" | "supertype">,
  masterKey: string,
): string {
  return profile.crownMasters === true && crownOn(style, facts) ? legendaryMasterKey(masterKey) : masterKey;
}

/**
 * The crown key one card face draws on `profile`, or null when it draws no
 * crown: the overlay band's key (resolveFrameOverlays — the pinline of the
 * master drawn, remapped by the slot), or, on a profile with crown masters,
 * the master's own key — the pair where the two-colour look is drawn, else
 * the colour key (`c` on either borderless dress: the artifact dress's `c`
 * twin wears CC's artifact crown, keyed by the master, not the crown
 * letter). The creator, the admin compare page and the tests read it
 * (lib/cards/crown.ts crownKeyFor).
 */
export function crownKeyOf(
  profile: AnatomyProfile,
  style: FrameAnatomyStyle | null | undefined,
  facts: AnatomyFacts & { colorKey: string },
): string | null {
  const overlay = resolveFrameOverlays(profile, style, facts).find((o) => o.anatomy === "crown");
  if (overlay) return overlay.key;
  if (profile.crownMasters !== true || !crownOn(style, facts)) return null;
  const look = resolveTwoColor(profile, style, facts);
  return look ? look.pair : facts.colorKey;
}

// ---------------------------------------------------------------------------
// An edit's switch flip (updateCardAction's `frame_anatomy`)
// ---------------------------------------------------------------------------

/** What an edit sends for the switches (lib/validation/card.ts
 *  frameAnatomyPatchSchema). */
export type FrameAnatomyPatch = {
  crown?: boolean;
  twoColor?: boolean;
  /** The collector line's style or the owner's "off" (TODO 4.9b). */
  collector?: CollectorSwitch;
  /** The foil-printing ★: `true` sets it, `false` takes a stored one off
   *  (the stored key is `true` or absent). */
  star?: boolean;
  /** The holofoil stamp's switch (TODO 4.9c). */
  stamp?: HoloStampSwitch;
  /** The transform icon family (TODO 5.0a): one of the families; the save
   *  drops it on any template that is not a transform front body. */
  dfcIcon?: DfcIconFamily;
  /** The rules text's alignment (TODO 4.21e): "center" sets it, "left"
   *  takes a stored "center" off (the stored key is "center" or absent);
   *  the save drops it on a template without the choice. */
  rulesAlign?: RulesAlign;
  /** The border (TODO 4.30, 4.69, 4.78): "white", "gold" or "silver" sets
   *  it, "black" takes a stored colour off; the save drops it on a template
   *  that draws no such border. */
  border?: CardBorder;
  /** CARDNAME / `~` (TODO 6.2): "name" takes a stored `selfName:
   *  "literal"` off (migration 0142's flag) — the card's `~` then draws as
   *  its name. */
  selfName?: "name";
  /** Italic text (migration 0219): "italic" takes a stored `markup:
   *  "literal"` off — the card's `*…*` spans then switch their words'
   *  style. */
  markup?: "italic";
  /** Each part in its own colour (TODO 4.26): `true` switches it on,
   *  `false` off; the save drops it on a template that draws neither a
   *  seam nor a page. */
  partColor?: boolean;
  /** The borderless nickname plate (TODO 6.3a): `true` switches it on,
   *  `false` off; the save drops it on a frame without the floating plate. */
  nicknamePlate?: boolean;
  /** The List's stamp (TODO 4.76): `true` sets it, `false` takes a stored
   *  one off (the stored key is `true` or absent); the save drops it on a
   *  frame that declares none. */
  listStamp?: boolean;
  /** The dungeon's stone (TODO 4.86): a tone sets it, "stone" takes a
   *  stored one off (the stored key is another tone or absent); the save
   *  drops it on any frame but the dungeon's. The new tone's verification
   *  is the card action's gate (frameGateColors). */
  dungeonTone?: "stone" | "slate" | "moss" | "amethyst";
  /** The colour pair a stored multicolour card is given when its owner
   *  switches the two-colour frame on — pre-filled from the cost in the
   *  editor, confirmed by the owner. */
  pair?: readonly [ColorIdentity, ColorIdentity];
};

export type AppliedFrameAnatomyPatch =
  | {
      ok: true;
      /** The frame style to store: the stored one with the switches merged
       *  in and normalizeAnatomy applied — every other key as stored. */
      frameStyle: Record<string, unknown>;
      /** The identity to store, or null to leave it alone. */
      colorIdentity: ColorIdentity[] | null;
    }
  | { ok: false; error: string };

/**
 * Merge an edit's switch flip over the STORED card (edits never send
 * frame_style: the template and finish are locked, and re-sending them would
 * rewrite a legacy template). A pair is stored only as a refinement of a
 * multicolour identity that names no other colour — "never re-colour a
 * stored card" (owner decision 2026-09-29): ["multicolor"] becomes
 * ["white", "blue"]; a card that already has a pair keeps it; a mono,
 * colourless or three-colour card is refused. A pair on a card whose frame
 * can't draw the two-colour look for it (the switch normalised away: a
 * frame with no pair masters, or a LAND on a nonland frame — a crafted
 * payload for Shadowwood Hollow on m15) is ignored.
 */
export function applyFrameAnatomyPatch(
  stored: {
    frameStyle: Record<string, unknown>;
    colorIdentity: readonly ColorIdentity[];
    /** The card's type as it will be saved (a land keeps the two-colour
     *  switch only on a land frame — twoColorFits). */
    cardType: string | null | undefined;
  },
  patch: FrameAnatomyPatch,
): AppliedFrameAnatomyPatch {
  const template = typeof stored.frameStyle.template === "string" ? stored.frameStyle.template : undefined;
  const merged: Record<string, unknown> = { ...stored.frameStyle };
  for (const key of ["crown", "twoColor", "collector", "stamp", "dfcIcon", "partColor", "nicknamePlate"] as const) {
    if (patch[key] !== undefined) merged[key] = patch[key];
  }
  if (patch.star === true) merged.star = true;
  else if (patch.star === false) delete merged.star;
  if (patch.rulesAlign === "center") merged.rulesAlign = "center";
  else if (patch.rulesAlign === "left") delete merged.rulesAlign;
  if (isCardBorderColor(patch.border)) merged.border = patch.border;
  else if (patch.border === "black") delete merged.border;
  if (patch.listStamp === true) merged.listStamp = true;
  else if (patch.listStamp === false) delete merged.listStamp;
  if (isDungeonTone(patch.dungeonTone)) {
    if (patch.dungeonTone === DEFAULT_DUNGEON_TONE) delete merged.dungeonTone;
    else merged.dungeonTone = patch.dungeonTone;
  }
  // CARDNAME / `~` (TODO 6.2): "name" takes migration 0142's flag off.
  if (patch.selfName === "name") delete merged.selfName;
  // Italic text: "italic" takes migration 0219's flag off.
  if (patch.markup === "italic") delete merged.markup;
  const frameStyle = normalizeAnatomy(merged as FrameAnatomyStyle, template, stored.cardType) as Record<
    string,
    unknown
  >;
  if (!patch.pair || frameStyle.twoColor !== true) return { ok: true, frameStyle, colorIdentity: null };

  const pair = twoColorPairOf(patch.pair);
  const storedPair = twoColorPairOf(stored.colorIdentity);
  if (!pair) return { ok: false, error: "Pick two different colours." };
  if (storedPair === pair) return { ok: true, frameStyle, colorIdentity: null };
  const multicolour =
    stored.colorIdentity.length > 1 || stored.colorIdentity[0] === "multicolor";
  const otherColour = stored.colorIdentity.some(
    (color) => WORD_LETTER[color] !== undefined && !pair.includes(WORD_LETTER[color]!.toLowerCase()),
  );
  if (storedPair || !multicolour || otherColour) {
    return { ok: false, error: "This card's colours are set — only a multicolour card takes a colour pair." };
  }
  return { ok: true, frameStyle, colorIdentity: pairColorIdentity(pair) };
}

// ---------------------------------------------------------------------------
// Imports (lib/scryfall/import-mapper.ts → the creator, the AI deck remix)
// ---------------------------------------------------------------------------

/** The printing facts an import patch carries for the anatomy
 *  (ScryfallImportPatch). */
export type ImportedAnatomyFacts = {
  color_identity?: readonly ColorIdentity[];
  color_pair?: TwoColorPair;
  /** `true` — the printing prints the standard crown; `false` — a
   *  Legendary card printed without it (M15–RIX, List reprints) or a
   *  Legendary showcase; absent — nothing to follow (a nonlegendary
   *  printing, a showcase one included). */
  printed_crown?: boolean;
  /** The frames whose OWN crown a `printed_crown: true` is — every crowned
   *  showcase's own frame (TODO 4.11: the Bloomburrow anime's flourish,
   *  layout v70, and since the stained glass every entry of the mapper's
   *  CROWNED_SHOWCASE_SIGNATURES, ownCrownFramesOf): on any other landing
   *  (the standard frame of an unverified combo) the printing wears no
   *  standard crown, so the switch is `false` there — a Legendary
   *  showcase's (Q6 → b). Absent: the crown follows the printing wherever it
   *  lands. */
  printed_crown_frames?: readonly string[];
  /** `true` for a two-colour printing, else absent — never `false`. */
  printed_two_color?: true;
  /** The frames whose own look that two-colour printing is (TODO 4.15b, a
   *  futureshifted dual land: its land frame's rim and box): the switch and
   *  the pair only when the card lands on one of them. Absent: wherever it
   *  lands. */
  printed_two_color_frames?: readonly string[];
  /** The collector line as THIS printing prints it (TODO 4.9b): its style
   *  for a 2015-frame printing (by release date, lib/scryfall/import-mapper
   *  .ts collectorStyleOfPrinting), "off" for an older frame — the line
   *  is never drawn on a card imported from a 1993–2003 printing. */
  printed_collector?: CollectorSwitch;
  /** `true` for a foil-only printing (`finishes` = ["foil"], the KLD #265
   *  "KLD★EN"), else absent. */
  printed_star?: true;
  /** The holofoil stamp THIS printing carries (TODO 4.9c, owner 2026-09-29:
   *  follow the printing): Scryfall's `security_stamp` oval → "oval",
   *  triangle → "triangle", anything else (none, acorn, circle, heart,
   *  arena) → "none" (lib/scryfall/import-mapper.ts stampOfPrinting). */
  printed_stamp?: HoloStampSwitch;
  /** The transform icon family THIS printing wears (TODO 5.4, owner Q5:
   *  imports follow the printing per face) — named only on a printing that
   *  lands on a double-faced body (lib/scryfall/import-mapper.ts
   *  dfcImportOf); the save drops the key on any other frame. */
  printed_dfc_icon?: DfcIconFamily;
  /** `"white"` for a white-bordered printing (TODO 4.30), `"gold"` for a
   *  gold-bordered one (TODO 4.69), `"silver"` for a silver-bordered one
   *  (TODO 4.78; Scryfall's `border_color`), else absent —
   *  never "black". The save drops it on a frame that draws no such
   *  border. */
  printed_border?: "white" | "gold" | "silver";
  /** `true` for an UNLIMITED printing's white (TODO 4.30b): the 1993 pair
   *  draws an imported white only from such a printing
   *  (WhiteBorderSlot.importedOnlyFrom) — every other white printing lands
   *  there black, and keeps its white on every other frame that draws one. */
  printed_border_unlimited?: true;
  /** The FIRST part's own frame colour (TODO 4.26, M2): a split or
   *  aftermath printing's first half, from its own cost — where it is not
   *  the card's whole colour (`color_identity`, which stays both halves').
   *  Absent elsewhere. */
  printed_first_part_color?: ColorIdentity[];
  /** `false` where the printing's parts can't be drawn in their own
   *  colours on the frame it lands on — a part's colour not verified there
   *  (lib/creator/frame-resolve.ts partColourVerdict): the card saves with
   *  the look OFF, never a refused save after the art. Absent = the
   *  new-card default (on, where the frame draws it). */
  printed_part_color?: false;
  /** `true` for a two-colour Zendikar Expedition (TODO 4.11): its frame
   *  draws the plain land master `c` (FrameStyle.plainLandMaster), its
   *  colour stays `color_identity`'s. Absent otherwise. */
  printed_plain_land_master?: true;
  /** `true` for a printing on The List (TODO 4.76; Scryfall's `plst`), else
   *  absent: the card's List-stamp switch follows the printing. The save
   *  keeps it only where the landed frame declares the stamp. */
  printed_list_stamp?: true;
  /** A dungeon printing's stone (TODO 4.86 PR 3, owner Q5: the tone follows
   *  the printing): `frame_style.dungeonTone`. Absent on every other
   *  printing; the save keeps it only on the dungeon frame, and never
   *  stone (the default). */
  printed_dungeon_tone?: DungeonTone;
};

/**
 * An imported card's anatomy on the frame it landed on (`landedTemplate`) —
 * "imports follow the printing" (owner rule 2026-09-29), PRINTING-ONLY
 * (owner round 17, 2026-09-30): a switch is named only where the printing
 * says something about it.
 *   • The crown: the printing's own value for a Legendary card — on with
 *     the `legendary` frame effect, `false` for an M15–RIX legendary or a
 *     List reprint (owner 2026-09-29: "OFF for M15–RIX legendaries") and
 *     for a Legendary showcase (Q6 → b, "match scan"); a nonlegendary
 *     printing names none, a showcase one included (owner 2026-09-30).
 *   • The two-colour frame: `true` for a two-colour printing, with its PAIR
 *     as the colour where the landed frame draws pairs; any other printing
 *     names none and keeps its own identity ("multicolor" for a two-colour
 *     card on a frame that prints gold, RTR #145).
 * A switch named nowhere gets the new-card default at the save
 * (newCardFrameStyle; the creator's form holds NEW_CARD_ANATOMY), so a card
 * later made Legendary, or given a pair, starts with the piece on like any
 * new card. The save drops a switch the frame can't draw.
 */
export function importedAnatomy(
  patch: ImportedAnatomyFacts,
  landedTemplate: FrameTemplate | string | null | undefined,
): { style: FrameAnatomyStyle; colorIdentity: ColorIdentity[] | undefined } {
  const style: FrameAnatomyStyle = {};
  if (patch.printed_crown !== undefined) style.crown = patch.printed_crown;
  // A printing whose crown is its own frame's (every crowned showcase: the
  // anime's flourish, the stained glass's dome…) wears no standard crown
  // elsewhere: off on the m15 landing, on when the card lands on — or is
  // switched to — that frame.
  if (patch.printed_crown === true && patch.printed_crown_frames && !patch.printed_crown_frames.includes(String(landedTemplate))) style.crown = false;
  const twoColourPrinting =
    patch.printed_two_color === true && (!patch.printed_two_color_frames || patch.printed_two_color_frames.includes(String(landedTemplate)));
  if (twoColourPrinting) style.twoColor = true;
  // The collector line follows the printing too (owner 2026-09-29): its
  // style, or "off" for a pre-2015 frame; the ★ of a foil-only printing.
  if (patch.printed_collector !== undefined) style.collector = patch.printed_collector;
  if (patch.printed_star === true) style.star = true;
  // …and the stamp (4.9c): the printing's own, "none" included — a stamped
  // token or UB emblem lands on a frame without the notch and the save
  // drops it.
  if (patch.printed_stamp !== undefined) style.stamp = patch.printed_stamp;
  // …and the transform icon family (5.4): the printing's, on a double-faced
  // body; dropped at the save anywhere else.
  if (patch.printed_dfc_icon !== undefined) style.dfcIcon = patch.printed_dfc_icon;
  // …and the border (4.30, 4.69, 4.78): white, gold or silver as printed; dropped at the
  // save on a frame that draws none — and left off a frame that draws the
  // colour but not as this printing printed it (4.30b: the 1993 pair's white
  // is Unlimited's alone — importedWhiteDrawn).
  if (
    isCardBorderColor(patch.printed_border) &&
    (patch.printed_border !== "white" || importedWhiteDrawn(getFrameProfile(String(landedTemplate ?? "")).whiteBorder, patch))
  ) {
    style.border = patch.printed_border;
  }
  // …and each part in its own colour (4.26): the first part's own colour
  // where it is not the card's, and the look OFF where a part's colour is
  // not verified on the frame (the default — on — otherwise).
  if (patch.printed_first_part_color && patch.printed_first_part_color.length > 0) style.firstPartColor = [...patch.printed_first_part_color];
  if (patch.printed_part_color === false) style.partColor = false;
  // …and a two-colour Expedition's plain-land frame (4.11): dropped at the
  // save on a frame that declares no stand-in.
  if (patch.printed_plain_land_master === true) style.plainLandMaster = true;
  // …and The List's stamp (4.76): on for a `plst` printing; dropped at the
  // save on a frame that declares none.
  if (patch.printed_list_stamp === true) style.listStamp = true;
  // …and a dungeon's stone (4.86 PR 3): on the frame that draws the map,
  // a tone other than the default.
  if (
    isDungeonTone(patch.printed_dungeon_tone) &&
    patch.printed_dungeon_tone !== DEFAULT_DUNGEON_TONE &&
    getFrameProfile(String(landedTemplate ?? "")).dungeon
  ) {
    style.dungeonTone = patch.printed_dungeon_tone;
  }
  const drawsPairs = frameAnatomyOf(landedTemplate).twoColor.length > 0;
  const colorIdentity =
    drawsPairs && twoColourPrinting && patch.color_pair
      ? pairColorIdentity(patch.color_pair)
      : patch.color_identity
        ? [...patch.color_identity]
        : undefined;
  return { style, colorIdentity };
}

/**
 * The border a card KEEPS through an import in a revise mode (a remix's or
 * an edit's — TODO 4.30e, owner-approved): such an import moves the card
 * onto the printing's frame but keeps its stored switches, its border among
 * them — the card's OWN border, `own`, on the frame it is the card's own on
 * (`own.template`: as the card opened, or where the maker picked it). On any
 * OTHER frame an import moves it to, a WHITE that frame draws only from
 * another printing (WhiteBorderSlot.importedOnlyFrom: the 1993 pair's white
 * is Unlimited's, 4.30b) is black, as an import (importedAnatomy) and a
 * frame switch after one (4.30d) land it. Anything else is kept: black,
 * gold, silver, a white every printing's white may be, and the card's own
 * border on its own frame — a white card already on the 1993 frame keeps
 * its white whatever it imports there (nothing moved). Pure.
 */
export function revisedImportBorder<B extends string>(
  own: { border: B; template: FrameTemplate | string | null | undefined },
  printing: Pick<ImportedAnatomyFacts, "printed_border_unlimited">,
  landedTemplate: FrameTemplate | string | null | undefined,
): B | "black" {
  if (own.border !== "white") return own.border;
  if (normalizeFrameTemplate(landedTemplate) === normalizeFrameTemplate(own.template)) return own.border;
  return importedWhiteDrawn(getFrameProfile(String(landedTemplate ?? "")).whiteBorder, printing) ? own.border : "black";
}

/**
 * The switches a NEW card's creator form holds after an import: the
 * printing's (importedAnatomy's `style`), and NEW_CARD_ANATOMY for a switch
 * the printing names none for — whatever an earlier import or toggle left
 * there. Saved (newCardFrameStyle) it is exactly what the AI deck remix of
 * the same printing stores, which sends the printing's switches alone and
 * gets the default stamped (tests/unit/cards/anatomy-import-default.test.ts).
 * No text alignment: an import stays left (owner 2026-10-07), so the form's
 * key is cleared with the rest (the creator sets every FRAME_ANATOMY_KEYS
 * key from this). The border is the printing's (4.30, 4.69, 4.78): white,
 * gold or silver as printed, cleared — black — for any other.
 */
export function importedFormAnatomy(
  style: FrameAnatomyStyle,
): Required<Pick<FrameAnatomyStyle, "crown" | "twoColor" | "collector" | "stamp">> & Pick<FrameAnatomyStyle, "star" | "dfcIcon" | "border" | "partColor" | "firstPartColor" | "plainLandMaster" | "listStamp" | "dungeonTone"> {
  return {
    crown: style.crown ?? NEW_CARD_ANATOMY.crown,
    twoColor: style.twoColor ?? NEW_CARD_ANATOMY.twoColor,
    collector: style.collector ?? NEW_CARD_ANATOMY.collector,
    stamp: style.stamp ?? NEW_CARD_ANATOMY.stamp,
    ...(style.star === true ? { star: true as const } : {}),
    // The printing's icon family (5.4), where the import names one; the
    // form's own default (the kind change's `arrows`) stands otherwise.
    ...(style.dfcIcon !== undefined ? { dfcIcon: style.dfcIcon } : {}),
    ...(isCardBorderColor(style.border) ? { border: style.border } : {}),
    // Each part in its own colour (4.26): OFF where the printing's parts
    // can't be drawn in their colours (absent: the creator's default), and
    // the first part's own colour.
    ...(style.partColor === false ? { partColor: false } : {}),
    ...(style.firstPartColor ? { firstPartColor: [...style.firstPartColor] } : {}),
    ...(style.plainLandMaster === true ? { plainLandMaster: true as const } : {}),
    // The List's stamp (4.76): the printing's, on for a `plst` one; cleared
    // — off — for any other.
    ...(style.listStamp === true ? { listStamp: true } : {}),
    // A dungeon's stone (4.86 PR 3): the printing's; absent — stone.
    ...(style.dungeonTone ? { dungeonTone: style.dungeonTone } : {}),
  };
}
