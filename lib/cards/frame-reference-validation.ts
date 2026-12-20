import { hasBackFaceImage, type ScryfallCard } from "@/lib/scryfall/client";
import {
  droppedFaceOf,
  importColorsFromScryfall,
  frameMatchFromScryfall,
  registryKindFromScryfall,
  parseTypeLine,
  referenceBackColorIdentity,
} from "@/lib/scryfall/import-mapper";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import {
  KIND_DEFS,
  borrowedTypeWord,
  dfcFrontDressesKind,
  dfcKindFor,
  dfcLayoutForKind,
  isSingleBasicLand,
  kindFromCard,
  subtypeDressOf,
  sagaCreatureFrameFits,
  classCaseFrameFits,
  subtypeFrameFits,
  templateIsBasicOnly,
  templateSupportsKind,
  typeLineHasWord,
  type CardKind,
} from "@/lib/creator/card-kinds";
import { IXALAN_LAND_BACK_BODY, colorlessFaceFits, dfcBodyOf, dfcIconFamilyFromEffects, dfcLookOf, isDeclaredDfcBody, isDfcBackBody, ixalanLandBackBodyFor, sagaBackBodyFor, sagaCreatureBackBodyFor, templateHasBackFace, transformBackBodyFor } from "@/lib/cards/dfc";
import { landManaColorIdentity } from "@/lib/cards/land-mana-colour";
import { eraForTemplate } from "@/lib/creator/frame-picker";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { eraGroupFrameLabel } from "@/lib/creator/frame-resolve";
import { FRAME_TEMPLATE_LABELS, type FrameTemplate } from "@/types/card";
import type { FrameMatch } from "@/lib/scryfall/frame-signatures";

// ---------------------------------------------------------------------------
// Sanity checks for a printing pinned as a (template, colour) reference in
// the frame-compare tool. The compare view renders the printing's OWN colour
// and kind, while the verify checkbox publishes the row's colour — so a blue
// card pinned on m15/w would be scored on the blue frame and published as
// white, and a plain creature pinned on saga/* would render no chapters.
// Colour and kind mismatches are refused; an era mismatch (a 2003-frame
// printing on an M15 template) is a warning, since some references are the
// closest print that exists.
//
// The frame signature registry (TODO 1.4, lib/scryfall/frame-signatures.ts)
// knows which frame each printing IS. A printing whose signature resolves to
// this very template is accepted even when PipGlyph's frame can't dress its
// kind yet — a Snow ARTIFACT on the snow frame — because the compare view
// draws it as printed (a Theros god, an Enchantment CREATURE, needed this
// too until a creature could borrow Nyx, owner decision A3); a layout kind
// (a saga on the scroll frame) stays refused, since the frame can't draw
// its layout. A printing
// whose signature resolves to ANOTHER template gets a warning.
//
// A BACK body (TODO 5.0b; FrameProfile.dfc.role "back") is compared with
// the printing's BACK face, so its pin is checked on that face: the printing
// must have a second face with its own scan that the import keeps (not a
// double-faced token's or a Role card's), and that face's colour must be
// the row's (referenceBackColorIdentity). No kind check: a back body
// dresses no kind of its own (the save's rule is the back's type against
// bodyFor, 5.2), and no signature warning: the registry names the FRONT
// body a printing lands on, the back body is implied by it. Two rules of
// the transform bodies (TODO 5.1a) on top: the `c` row of a body that
// dresses `c` as the artifact master (artifactMasterKeys, design D2) takes
// an ARTIFACT back only (colorlessFaceAllowed — the land pair's `c` is any
// land back), and a transform printing pinned on a DECLARED transform back
// body must be one that body dresses: its icon family and its back's type
// name the body (transformBackBodyFor — a 2016–22 sun/moon printing wears
// the left-well body, a land back the land back), since the compare, the
// score and the tick would otherwise judge the body against another body's
// print. The land back has one master under every key and is verified on
// its colourless row (as the emblem): any LAND back is its reference,
// whatever colour its mana ability names.
//
// Pure (no Supabase, no fetch) so the rules are unit-tested directly.
// ---------------------------------------------------------------------------

export type ReferenceValidation = { errors: string[]; warnings: string[] };

/** "a creature", "an emblem", "an artifact". */
const withArticle = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

/** The frames a two-part printing may verify in EITHER part's colour: the
 *  frames that draw each part in its own colour (TODO 4.26) and so are
 *  verified part by part — split, aftermath, the Room, the Modern Horizons
 *  2 sketch aftermath (owner 2026-12-05, the #864 answers; MH2 #376 Road //
 *  Ruin references g and r) and the split frame's fuse dress (TODO 4.7's
 *  fuse: CMR #456 Wear // Tear r | w, GK1 #45 Turn // Burn u | r — exact on
 *  it once verified) — from a printing of EXACTLY that
 *  frame (`exactOnTemplate`): a Fuse split or the sketch Road // Ruin on the
 *  plain aftermath frame is that frame's nearest, never its part's colour.
 *  Pinned by tests/unit/cards/part-colour-references.test.ts. */
export const PART_BY_PART_REFERENCE_TEMPLATES: ReadonlySet<FrameTemplate> = new Set<FrameTemplate>(["split", "fuse", "aftermath", "room", "m15borderlessroom", "mh2sketchaftermath"]);

/** What the registry's static match says of a printing ON `template`: the
 *  match itself where it names the template, or what it becomes there once
 *  verified (`onceVerified`: its `onceVerifiedMatch`, else the same status,
 *  reason and gaps — a swap that keeps the match nearest). Null where the
 *  match names neither (the printing is another frame). */
function matchOnTemplate(match: FrameMatch, template: FrameTemplate): { status: FrameMatch["status"]; reason: string | null; gaps: readonly unknown[] } | null {
  if (match.onceVerified === template) {
    const after = match.onceVerifiedMatch;
    return after ? { status: after.status, reason: after.reason, gaps: after.gaps ?? [] } : { status: match.status, reason: match.reason, gaps: match.gaps ?? [] };
  }
  if (match.template === template) return { status: match.status, reason: match.reason, gaps: match.gaps ?? [] };
  return null;
}

/** The printing is EXACTLY `template` (the registry's static answer, or
 *  that answer once the template is verified), with no gap. */
function exactOnTemplate(match: FrameMatch, template: FrameTemplate): boolean {
  const on = matchOnTemplate(match, template);
  return on !== null && on.status === "exact" && on.gaps.length === 0;
}

/** The Scryfall layouts whose two faces are a part-by-part frame's two
 *  PARTS: a split card — Scryfall files the aftermath cards and the DSK
 *  Rooms under `split` too — or `aftermath`. A transform, modal,
 *  adventure, flip or double-faced token printing has two faces but no
 *  parts of these frames (the #872 check: it keeps main's "X is a red
 *  card…" refusal). */
const PART_LAYOUTS: ReadonlySet<string> = new Set(["split", "aftermath"]);

/** The colour keys of a two-part printing's parts (its two faces' mana
 *  costs, each read alone), or none — only for a printing of a two-part
 *  layout (PART_LAYOUTS). */
function partColourKeysOf(card: ScryfallCard): string[] {
  const faces = card.card_faces ?? [];
  if (faces.length !== 2) return [];
  if (!PART_LAYOUTS.has(card.layout ?? "")) return [];
  return faces.map((face) => {
    const letters = [...new Set((face.mana_cost ?? "").match(/[WUBRG]/g) ?? [])];
    return letters.length === 0 ? "c" : letters.length > 1 ? "m" : letters[0]!.toLowerCase();
  });
}

const COLOR_WORD: Record<string, string> = {
  w: "white",
  u: "blue",
  b: "black",
  r: "red",
  g: "green",
  c: "colorless",
  m: "multicolor",
};

const ERA_FRAME: Partial<Record<string, string>> = {
  classic: "1993",
  retro: "1997",
  modern: "2003",
  m15: "2015",
  showcase: "2015",
};

/** The kind the compare view will render this printing as — the importer's
 *  kind, which reads a transforming Saga (`layout: "transform"`) from its
 *  front face's Saga subtype (TODO 1.3) — as the signature registry reads
 *  it: a textless Saga that says Land (Urza's Saga SCH #29) is the land it
 *  prints, the textless land frame's reference (TODO 4.42). */
export function referenceKindFor(card: ScryfallCard): CardKind | undefined {
  return registryKindFromScryfall(card);
}

/** The printing's front-face subtypes. */
/** The printing's front face's type words, as the dresses read them. */
function referenceTypeWords(card: ScryfallCard): { cardType?: string; supertype?: string } {
  const { card_type, supertype } = parseTypeLine(card.card_faces?.[0]?.type_line ?? card.type_line);
  return { cardType: card_type, supertype };
}

function referenceSubtypes(card: ScryfallCard): string[] {
  const { subtypes_text } = parseTypeLine(card.card_faces?.[0]?.type_line ?? card.type_line);
  return subtypes_text ? subtypes_text.split(", ") : [];
}

/** True when the printing's front face is one basic land — the only thing a
 *  basic-only frame (the full-art basic land) can be verified against. */
function referenceIsSingleBasicLand(card: ScryfallCard): boolean {
  const front = card.card_faces?.[0];
  const { supertype, card_type, subtypes_text } = parseTypeLine(
    front?.type_line ?? card.type_line,
  );
  return isSingleBasicLand({
    cardType: card_type,
    supertype,
    subtypes: subtypes_text ? subtypes_text.split(", ") : [],
    title: front?.name ?? card.name,
    rulesText: front?.oracle_text ?? card.oracle_text,
  });
}

/** The word a borrowed frame dresses (TODO 1.7, owner decision A3) as the
 *  printing's front face says it: an Artifact Creature, an artifact token,
 *  an Enchantment Creature. */
function referenceSays(card: ScryfallCard, word: "Artifact" | "Enchantment"): boolean {
  const { supertype, card_type } = parseTypeLine(
    card.card_faces?.[0]?.type_line ?? card.type_line,
  );
  return typeLineHasWord({ cardType: card_type, supertype }, word);
}

/** A face's type, as the colourless gate reads it (lib/cards/dfc.ts
 *  colorlessFaceAllowed → isArtifactFrameType). */
function faceTypeOf(typeLine: string | null | undefined): { cardType: string | undefined; supertype: string | null } {
  const { supertype, card_type } = parseTypeLine(typeLine);
  return { cardType: card_type, supertype: supertype ?? null };
}
const frontFaceType = (card: ScryfallCard) => faceTypeOf(card.card_faces?.[0]?.type_line ?? card.type_line);

export function validateReferenceForCombo(
  card: ScryfallCard,
  template: FrameTemplate,
  colorKey: string,
): ReferenceValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  // Showcase frames name their set ("Zendikar Rising — Hedron"), as the
  // admin checklist and the compare page title do.
  const label = FRAME_TEMPLATE_LABELS[template] ? eraGroupFrameLabel(template) : template;

  // A digital printing (Magic Online, Arena: PIO's fuse cards in black and
  // green) is a render, never a print: said on every row, never refused —
  // a frame with no paper printing in a colour may have nothing else.
  if (card.digital === true) {
    warnings.push(
      `${card.name}${card.set ? ` (${card.set.toUpperCase()}${card.collector_number ? ` #${card.collector_number}` : ""})` : ""} is a digital printing — a render from a digital game, never printed on paper; compare it with a paper printing of the frame where one exists.`,
    );
  }

  if (isDfcBackBody(template)) {
    const dropped = droppedFaceOf(card);
    // A WALKER back body (TODO 5.13b's transform, 5.13c's modal) IS a
    // planeswalker back: the import still drops that face (until 5.13e), but
    // the printing's back scan is what the row compares — and any other
    // back is no reference for it.
    const walkerBody = dfcBodyOf(template)?.walker === true;
    const backIsWalker = parseTypeLine(card.card_faces?.[1]?.type_line).card_type === "planeswalker";
    if (!hasBackFaceImage(card)) {
      errors.push(
        `${card.name} has no second face with its own scan; the ${label} frame is a back face, compared with the printing's back.`,
      );
    } else if (walkerBody && !backIsWalker) {
      errors.push(
        `${card.card_faces?.[1]?.name ?? card.name} isn't a planeswalker; the ${label} frame is a planeswalker back.`,
      );
    } else if (dropped && !(walkerBody && dropped === "walker-face")) {
      // The import keeps only the front of a double-faced token or a Role
      // card (TODO 1.23) — and of a printing with a planeswalker face (5.4,
      // until the walker import, 5.13e): there is no stored back for the row
      // to compare. A WALKER back body (TODO 5.13b) is compared with exactly
      // that face — the compare view draws the printing's back on it
      // (lib/scryfall/reference-preview.ts) — and the family rule below
      // holds the printing to the body.
      const what =
        dropped === "role"
          ? "a Role card"
          : dropped === "walker-face"
            ? "a double-faced planeswalker"
            : "a double-faced token";
      errors.push(
        `${card.name} is ${what}, whose second face PipGlyph doesn't import; the ${label} frame needs a transform or modal printing.`,
      );
    } else {
      const back = card.card_faces?.[1];
      const backColor = pickFrameColorKey(referenceBackColorIdentity(card));
      if (template === IXALAN_LAND_BACK_BODY) {
        // The Ixalan parchment land back (TODO 5.8) is one master per
        // colour, its rims the colour of the mana the land makes — the
        // import's rule (landManaColorIdentity over the back's own text).
        const landColour = pickFrameColorKey(landManaColorIdentity(back?.oracle_text));
        if (parseTypeLine(back?.type_line).card_type !== "land") {
          errors.push(`${back?.name ?? card.name} isn't a land; the ${label} frame is a land back.`);
        } else if (landColour !== colorKey) {
          errors.push(
            `${back?.name ?? card.name} taps for ${COLOR_WORD[landColour] ?? landColour} mana; this row verifies the ${COLOR_WORD[colorKey] ?? colorKey} ${label} frame.`,
          );
        }
      } else if (dfcBodyOf(template)?.land && dfcBodyOf(template)?.layout === "transform") {
        // The transform land back (5.1a) has ONE master under every key
        // and is verified on its colourless row, as the emblem is: any land
        // back is its reference, whatever colour its mana ability names.
        // The modal land back (5.1b) is one land tint per colour, so its
        // rows are judged by colour below like any back.
        if (parseTypeLine(back?.type_line).card_type !== "land") {
          errors.push(`${back?.name ?? card.name} isn't a land; the ${label} frame is the land back (one master under every key, verified on its colourless row).`);
        }
      } else if (dfcBodyOf(template)?.land && parseTypeLine(back?.type_line).card_type !== "land") {
        errors.push(`${back?.name ?? card.name} isn't a land; the ${label} frame is the land back.`);
      } else if (backColor !== colorKey) {
        errors.push(
          `${card.name}'s back face is ${COLOR_WORD[backColor] ?? backColor}; this row verifies the ${COLOR_WORD[colorKey] ?? colorKey} ${label} frame.`,
        );
      } else if (colorKey === "c" && !colorlessFaceFits(template, faceTypeOf(back?.type_line))) {
        // The body dresses `c` as the artifact master standing in (D2):
        // its colourless row verifies against an artifact print only.
        errors.push(
          `${back?.name ?? card.name} isn't an Artifact back; the colourless ${label} row is the artifact master standing in and verifies against an artifact print only.`,
        );
      }
      // A declared transform back body takes the printings it dresses: the
      // icon family (the ▼ at the right, or the 2016–22 left well) and the
      // back's type (a land back wears the land back) name the body.
      if (dfcBodyOf(template)?.layout === "transform" && isDeclaredDfcBody(template) && (card.layout ?? "") === "transform") {
        // (A Saga back — TODO 5.5 (b), PR 2 — wears the double-faced saga
        // back where one exists for its family and look; a saga CREATURE
        // back — TODO 4.5d part B, FIN's summons — the saga creature back.)
        const backTypes = parseTypeLine(back?.type_line);
        const wears =
          sagaCreatureBackBodyFor(
            "transform",
            { cardType: backTypes.card_type, supertype: backTypes.supertype, subtypes: backTypes.subtypes_text },
            dfcIconFamilyFromEffects(card.frame_effects),
            dfcLookOf(template),
          ) ??
          sagaBackBodyFor(
            "transform",
            backTypes.card_type,
            backTypes.subtypes_text,
            dfcIconFamilyFromEffects(card.frame_effects),
            dfcLookOf(template),
          ) ??
          ixalanLandBackBodyFor("transform", { cardType: backTypes.card_type }, dfcIconFamilyFromEffects(card.frame_effects), dfcLookOf(template)) ??
          transformBackBodyFor(
            dfcIconFamilyFromEffects(card.frame_effects),
            backTypes.card_type,
            dfcLookOf(template),
          );
        if (wears && wears !== template) {
          errors.push(
            `${card.name}'s back wears the ${FRAME_TEMPLATE_LABELS[wears] ?? wears} body (its icon family and the back's type), not ${label}.`,
          );
        }
      }
    }
    const expectedEra = ERA_FRAME[eraForTemplate(template)];
    const printedFrame = card.frame ?? null;
    if (printedFrame && expectedEra && printedFrame !== expectedEra) {
      warnings.push(
        `This printing uses the ${printedFrame} frame; the ${template} template emulates the ${expectedEra} era.`,
      );
    }
    return { errors, warnings };
  }

  const signature = frameMatchFromScryfall(card);
  // A transform front body (5.1a) is the printing's frame once verified
  // (the registry's `onceVerified`): that is the frame it resolves to here.
  const resolvedTemplate = templateHasBackFace(template) && signature.onceVerified === template ? template : signature.template;
  if (resolvedTemplate !== template) {
    const resolved = FRAME_TEMPLATE_LABELS[signature.template]
      ? eraGroupFrameLabel(signature.template)
      : signature.template;
    // Two frames can share a label (TODO 4.48a: "Token" was m20token and
    // the since-retired Alpha token): name the template keys then.
    const [resolvedName, rowName] =
      resolved === label
        ? [`${resolved} (${signature.template})`, `${label} (${template})`]
        : [resolved, label];
    warnings.push(
      `This printing is the ${signature.exactLabel}; the frame signature registry resolves it to the ${resolvedName} frame, not ${rowName}.`,
    );
  }

  // A printing whose match names THIS frame as its nearest — or with a gap
  // the frame doesn't draw — is a reference for what the frame shares with
  // it, never for what it lacks: said, never refused (a Fuse split on the
  // split frame; the sketch Road // Ruin on the plain aftermath frame).
  const onTemplate = matchOnTemplate(signature, template);
  if (onTemplate && !exactOnTemplate(signature, template)) {
    warnings.push(
      `The ${label} frame is only this printing's nearest frame${onTemplate.reason ? ` (${onTemplate.reason})` : ""} — it references what the two share.`,
    );
  }

  const cardColor = pickFrameColorKey(importColorsFromScryfall(card));
  // The dungeon (TODO 4.86, decision Q5): its rows are its stone's TONES —
  // c Stone, u Slate, g Moss, b Amethyst (FrameStyle.dungeonTone) — never
  // a colour: every dungeon prints colourless. Any dungeon printing is a
  // reference for the row its stone is (the registry's note names which),
  // and nothing but a dungeon is; the printing IS the dungeon kind (its
  // import, PR 3, lands on it), so no kind rule below applies.
  const dungeonRow = Boolean(getFrameProfile(template).dungeon);
  // A frame drawn in each part's colour (split, aftermath, the Room, the
  // MH2 sketch aftermath: PART_BY_PART_REFERENCE_TEMPLATES) is verified part
  // by part: a two-part printing references the colour of either part (its
  // note names the part) — when it is a printing of EXACTLY that frame.
  const partColours = PART_BY_PART_REFERENCE_TEMPLATES.has(template) ? partColourKeysOf(card) : [];
  if (dungeonRow) {
    if (!/^Dungeon\b/.test(card.card_faces?.[0]?.type_line ?? card.type_line ?? "")) {
      errors.push(`${card.name} isn't a dungeon; the ${label} frame verifies against a dungeon printing only.`);
    }
  } else if (cardColor !== colorKey && partColours.includes(colorKey) && !exactOnTemplate(signature, template)) {
    errors.push(
      `${card.name}'s ${COLOR_WORD[colorKey] ?? colorKey} part verifies the ${label} frame only on a printing of exactly that frame; this printing is the ${signature.exactLabel}${onTemplate?.reason ? ` (${onTemplate.reason})` : signature.reason ? ` (${signature.reason})` : ""}.`,
    );
  } else if (cardColor !== colorKey && !partColours.includes(colorKey)) {
    errors.push(
      `${card.name} is a ${COLOR_WORD[cardColor] ?? cardColor} card; this row verifies the ${COLOR_WORD[colorKey] ?? colorKey} ${label} frame.`,
    );
  } else if (colorKey === "c" && !colorlessFaceFits(template, frontFaceType(card))) {
    // The `c` row of a DFC body with the artifact dress is the artifact
    // master standing in (D2); the land pair's `c` is its one master.
    errors.push(`${card.name} isn't an Artifact; the colourless ${label} row is the artifact master standing in and verifies against an artifact print only.`);
  }
  // A WALKER front body (TODO 5.13c, the modal walker front) dresses a
  // planeswalker front face only.
  if (dfcBodyOf(template)?.walker === true && frontFaceType(card).cardType !== "planeswalker") {
    errors.push(`${card.card_faces?.[0]?.name ?? card.name} isn't a planeswalker; the ${label} frame is a planeswalker front.`);
  }

  // A transform / modal printing is the double-faced kind (TODO 5.4): on a
  // double-faced body of that very kind it fits; on any other template it
  // is judged as its front face's standard kind, as before 5.4 (a transform
  // land front pinned on the plain land frame is a land there).
  const importedKind = referenceKindFor(card);
  const kind =
    importedKind && dfcLayoutForKind(importedKind) && !dfcBodyOf(template)
      ? kindFromCard(parseTypeLine(card.card_faces?.[0]?.type_line ?? card.type_line).card_type, undefined)
      : importedKind;
  if (dungeonRow) {
    // (Judged above: a dungeon printing.)
  } else if (!kind) {
    warnings.push(
      `Couldn't tell what kind of card ${card.name} is — the render may not match the frame.`,
    );
  } else if (
    !templateSupportsKind(template, kind) &&
    !dfcFrontDressesKind(template, kind) &&
    !(dfcLayoutForKind(kind) && dfcKindFor(template) === kind) &&
    // A walker FRONT body (TODO 5.13b's transform, 5.13c's modal) is
    // verified against a printing whose front is a planeswalker — the face
    // it dresses, what the import reads it as until it lands walker faces
    // (5.13e) — although no kind lists it as a layout template (the
    // editor, 5.13d, reaches it by the face type).
    !(kind === "planeswalker" && dfcBodyOf(template)?.walker === true && dfcBodyOf(template)?.role === "front")
  ) {
    if (resolvedTemplate === template && !KIND_DEFS[kind].layoutTemplates) {
      warnings.push(
        `${card.name} is ${withArticle(KIND_DEFS[kind].label.toLowerCase())}, which the ${label} frame doesn't dress in the creator yet — accepted because this printing is that frame (${signature.exactLabel}).`,
      );
    } else {
      errors.push(
        `${card.name} is ${withArticle(KIND_DEFS[kind].label.toLowerCase())}; the ${label} frame doesn't dress that kind.`,
      );
    }
  } else if (templateIsBasicOnly(template) && !referenceIsSingleBasicLand(card)) {
    errors.push(
      `${card.name} isn't a basic land; the ${label} frame dresses basic lands only.`,
    );
  } else if (!subtypeFrameFits(template, referenceSubtypes(card))) {
    // A subtype dress (the Vehicle frame, TODO 4.5c) is verified against
    // printings of its subtype only.
    errors.push(
      `${card.name} isn't a ${subtypeDressOf(template)}; the ${label} frame dresses ${subtypeDressOf(template)}s only.`,
    );
  } else if (!classCaseFrameFits(template, referenceTypeWords(card))) {
    // The Class and Case frames (TODO 4.5e) print no P/T: never verified
    // against a creature.
    errors.push(`${card.name} is a creature; the ${label} frame dresses enchantments that are not creatures only.`);
  } else if (!sagaCreatureFrameFits(template, referenceTypeWords(card))) {
    // The saga creature body (TODO 4.5d) is verified against saga
    // CREATURES only — a plain saga never prints on it.
    errors.push(`${card.name} isn't a creature; the ${label} frame dresses sagas that are creatures only.`);
  } else {
    // A creature may borrow the artifact frame (TODO 1.7) or the Nyx
    // showcase (owner decision A3), but only an Artifact / Enchantment
    // Creature is a reference for it — Llanowar Elves on m15artifact/g would
    // verify the frame against a card that never prints on it.
    const word = borrowedTypeWord(kind, template);
    if (word && !referenceSays(card, word)) {
      errors.push(
        `${card.name} isn't an ${word} ${KIND_DEFS[kind].label}; the ${label} frame dresses a ${KIND_DEFS[kind].label.toLowerCase()} only when it is an ${word.toLowerCase()}.`,
      );
    }
  }

  const expected = ERA_FRAME[eraForTemplate(template)];
  const cardFrame = card.frame ?? null;
  if (cardFrame && expected && cardFrame !== expected) {
    warnings.push(
      `This printing uses the ${cardFrame} frame; the ${template} template emulates the ${expected} era.`,
    );
  }

  return { errors, warnings };
}
