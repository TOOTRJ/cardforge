import { FRAME_TEMPLATE_SET, type CardType, type FrameTemplate } from "@/types/card";
import {
  OTHER_DESIGN_SIGNATURES,
  isBorderPending,
  type FrameGap,
  type FrameMatch,
} from "@/lib/scryfall/frame-signatures";
import type { ScryfallImportPatch } from "@/lib/scryfall/import-mapper";
import { isFrameComboAvailable, verifiedKeysForType } from "@/lib/cards/frame-availability";
import { normalizeFrameTemplate, supertypeHasWord } from "@/lib/cards/card-display";
import { artReachesCardEdge, getFrameProfile } from "@/lib/cards/template-layout";
import { parseSubtypes } from "@/lib/creator/card-fields";
import {
  KIND_DEFS,
  borrowedFrameFits,
  colorlessFrameFits,
  enchantmentFrameFits,
  sagaCreatureFrameFits,
  classCaseFrameFits,
  subtypeFrameFits,
  framesForKind,
  isAskOnlyFrame,
  isPickOnlyFrame,
  isSingleBasicLand,
  kindFromCard,
  templateIsBasicOnly,
  templateRefusesKind,
  walkerRowCount,
  walkerRowsFrameFitsWhere,
  walkerRowsFrameFor,
  type CardKind,
  type FrameChoice,
  type FrameColorKey,
} from "@/lib/creator/card-kinds";
import { describeFrame, frameColorWordOn, importFrameColorKey, resolveImportFrame } from "@/lib/creator/frame-resolve";
import { importedWalkerPair, walkerTallDropsPair } from "@/lib/creator/walker-tall";
import { isM15Treatment, standardFrameFor } from "@/lib/creator/frame-picker";
import { colorWord, pickFrameColorKey } from "@/components/cards/frame-layer";
import { DUNGEON_TONE_LABELS, dungeonToneForKey, type DungeonTone } from "@/lib/cards/dungeon";
import { importPartColoursShortOn } from "@/lib/cards/part-color";

// ---------------------------------------------------------------------------
// The import dialog's frame chooser (TODO 1.5, with 1.18's owner decision):
// when the printing's final match isn't exact — or it is an edge-to-edge
// printing the import lands on a bordered frame for, because Scryfall only
// has its art cropped to the bordered window — the user picks the frame
// before committing. The options are the kind's published frames in the
// imported colour: the nearest (resolveImportFrame's landing, preselected),
// the standard frame and the printing's own family first, the rest behind
// "Show all frames" (owner decision C2, 2026-09-29); "keep my current frame"
// is always offered. A printing short of nothing but a detail no PipGlyph
// frame draws (a colour indicator; the crown until 4.6a) doesn't ask: it
// lands on its own frame and the Card step's "Nearest frame" chip says why
// (C1). A substitute card (`reject`) can't be imported at all.
//
// Pure and React-free: the dialog renders the plan, the creator re-checks
// the choice when it applies it (a stale choice falls back to the normal
// resolution).
// ---------------------------------------------------------------------------

/** What the dialog hands the creator with the import. */
export type ImportFrameChoice = { template: FrameTemplate } | { keepCurrent: true };

/** The patch fields the chooser reads. */
export type ImportChooserPatch = Pick<
  ScryfallImportPatch,
  | "kind"
  | "card_type"
  | "supertype"
  | "subtypes_text"
  | "title"
  | "rules_text"
  | "color_identity"
  | "frame_template"
  | "frame_match"
  | "printed_plain_land_master"
  | "printed_dungeon_tone"
  | "printed_two_color"
  | "color_pair"
  // (Each part in its own colour, TODO 4.26: the look the import lands
  // with and the parts' colours — importPartColoursShortOn.)
  | "printed_first_part_color"
  | "printed_part_color"
  | "back_face"
>;

export type ImportFrameOption = {
  template: FrameTemplate;
  /** resolveImportFrame's landing — the preselected nearest frame. */
  nearest: boolean;
  /** The frame's art reaches the card edge (Borderless): Scryfall's
   *  window-cropped art is stretched to fill it. */
  edgeToEdge: boolean;
};

export type ImportFramePlan =
  /** Exact (or no match to judge): the import lands without asking. */
  | { mode: "none" }
  /** A substitute card — nothing to import. */
  | { mode: "reject"; exactLabel: string; reason: string }
  | {
      mode: "choose";
      match: Pick<FrameMatch, "status" | "exactLabel" | "template" | "reason" | "landOn">;
      heading: string;
      /** 1.18: the printing's art is cropped to the bordered window. */
      windowCroppedNote: string | null;
      kind: CardKind;
      colorKey: FrameColorKey;
      /** Shown first: the nearest, the printing's own frame, the kind's M15
       *  standard and the rest of the printing's family (C2). */
      options: ImportFrameOption[];
      /** The kind's other published frames in the colour, behind "Show all
       *  frames" (gallery order). */
      moreOptions: ImportFrameOption[];
      /** "Keep my current frame": the frame the card is on now, when it can
       *  dress the imported card in the imported colour. */
      keepCurrent: { template: FrameTemplate | null; available: boolean; reason: string | null };
      /** What the dialog selects until the user picks. Null when nothing is
       *  published for the kind in this colour (the creator then resolves as
       *  before and says so). */
      preselected: ImportFrameChoice | null;
      /** A dungeon whose printed stone isn't published (TODO 4.86 PR 3):
       *  the stone it imports in instead — the creator's own switch — in
       *  which every frame above is judged and its tile painted. `printed`
       *  is null where PipGlyph doesn't know the printing's stone (an
       *  unknown dungeon, Baldur's Gate Wilderness): the default it starts
       *  on is no fact about the print. */
      dungeonStone?: { printed: DungeonTone | null; landed: DungeonTone };
    };

export const WINDOW_CROPPED_NOTE =
  "Scryfall's art for this printing is cropped to the bordered window.";

/** The anatomy gaps no PipGlyph frame draws — details, not frames: the
 *  colour indicator (4.6c). No other frame would draw it either, so a
 *  printing short of only this has nothing to choose between (owner
 *  decisions C1 / C3, 2026-09-29). The legendary crown left the list with
 *  TODO 4.6a: m15, m15artifact and m15land draw it, so a crowned printing
 *  on a frame that doesn't (snow, devoid, borderless …) has a real choice —
 *  its own frame without the crown, or the standard frame with it. */
export const UNDRAWN_DETAIL_GAPS: ReadonlySet<FrameGap> = new Set<FrameGap>([
  "colour-indicator",
]);

/** True when the match is `nearest` ONLY for details no PipGlyph frame
 *  draws (UNDRAWN_DETAIL_GAPS) — on its own frame (no `landOn`), with no
 *  other gap and no border that isn't true yet. Such an import lands on the
 *  printing's own frame without the chooser (C1) and without a deck
 *  pre-fill toast (C3); the Card step's "Nearest frame" chip still names
 *  the reason. `colorKey` is the imported frame colour (the border check
 *  can be per colour: BORDER_PENDING_COLOURS). */
export function onlyUndrawnDetailsMissing(
  match: Pick<FrameMatch, "status" | "template" | "landOn" | "gaps"> | null | undefined,
  colorKey: string,
): boolean {
  if (!match || match.status !== "nearest" || match.landOn) return false;
  const gaps = match.gaps ?? [];
  if (gaps.length === 0 || !gaps.every((gap) => UNDRAWN_DETAIL_GAPS.has(gap))) return false;
  // The registry caps a border that isn't true yet only on an exact match,
  // so a gap rule's nearest match can hide it: that is a second gap.
  return !isBorderPending(match.template, colorKey);
}

/** "the Borderless frame", "the Nyx frame (2003)", "The Lord of the Rings
 *  ring showcase frame" — an exactLabel as a noun phrase for copy. */
export function theFrame(exactLabel: string): string {
  const phrase = /\bframe\b/i.test(exactLabel) ? exactLabel : `${exactLabel} frame`;
  return /^the\s/i.test(phrase) ? phrase : `the ${phrase}`;
}

/** The imported kind: the mapper's layout-aware kind, else the card type's. */
export function importedKindOf(patch: Pick<ScryfallImportPatch, "kind" | "card_type">): CardKind | null {
  return patch.kind ?? (patch.card_type ? kindFromCard(patch.card_type as CardType, undefined) : null);
}

/** True when `template` can dress the imported card in its colour: one of
 *  the kind's published frames in that colour, never a basic-only frame for
 *  a card that isn't one basic land, never a frame the kind borrows from
 *  another type (the artifact dress, Nyx — owner decision A3) for a card
 *  whose type line doesn't say that type, and — on a frame that draws each
 *  part in its own colour — never one short of a part's colour
 *  (importPartColoursShortOn). The chooser's filter and the creator's
 *  re-check when it applies a choice. The colour is the key the card paints
 *  on THAT frame (importFrameColorKey): a two-colour Expedition's plain
 *  land master `c` on the Expedition frames, its gold on any other (TODO
 *  4.11). */
export function frameFitsImport(
  template: FrameTemplate,
  input: { kind: CardKind; verifiedKeys: ReadonlySet<string>; patch: ImportChooserPatch },
): boolean {
  return frameFitsImportBesidesParts(template, input) && partColoursShortOn(template, input).length === 0;
}

/** The type-checked verified combos frameFitsImport judges a frame in. (An
 *  artifact on a frame that dresses its colour as the artifact master needs
 *  that master's review too, TODO 5.9 — the save's gate.) */
const importVerifiedKeys = (input: { verifiedKeys: ReadonlySet<string>; patch: ImportChooserPatch }) =>
  verifiedKeysForType(input.verifiedKeys, { cardType: input.patch.card_type, supertype: input.patch.supertype });

/** A frame that draws each part in its own colour (split, aftermath, the
 *  Room and their dresses, TODO 4.26) dresses the import only where the
 *  look it lands with keeps BOTH parts' colours there — never one verified
 *  in the first part's colour alone (TODO 4.27's Room follow-up (b)): the
 *  colour keys it is short of, empty where it isn't. */
function partColoursShortOn(
  template: FrameTemplate,
  input: { verifiedKeys: ReadonlySet<string>; patch: ImportChooserPatch },
): string[] {
  return importPartColoursShortOn(template, input.patch, importVerifiedKeys(input));
}

/** frameFitsImport short of the parts' colours. */
function frameFitsImportBesidesParts(
  template: FrameTemplate,
  input: { kind: CardKind; verifiedKeys: ReadonlySet<string>; patch: ImportChooserPatch },
): boolean {
  const { kind, patch } = input;
  const verifiedKeys = importVerifiedKeys(input);
  if (!isFrameComboAvailable(template, importFrameColorKey(template, patch), verifiedKeys)) return false;
  if (!framesForKind(kind, verifiedKeys).some((choice) => choice.template === template)) {
    return false;
  }
  if (templateIsBasicOnly(template) && !importIsSingleBasic(patch)) return false;
  // A subtype dress (the Vehicle frame, TODO 4.5c) for its subtype only.
  if (!subtypeFrameFits(template, parseSubtypes(patch.subtypes_text ?? ""))) return false;
  // An enchantment dress (the Nyx frame, TODO 4.7) for enchantments only.
  if (!enchantmentFrameFits(template, { cardType: patch.card_type, supertype: patch.supertype })) return false;
  // The saga creature body (TODO 4.5d) for a saga whose words say Creature.
  if (!sagaCreatureFrameFits(template, { cardType: patch.card_type, supertype: patch.supertype })) return false;
  // The Class and Case frames (TODO 4.5e) for a card whose words don't say Creature.
  if (!classCaseFrameFits(template, { cardType: patch.card_type, supertype: patch.supertype })) return false;
  // A frame whose colourless `c` is an artifact frame only (TODO 4.25: the
  // Universes Beyond extended-art frame) for a colourless card that says
  // Artifact — FIN #421, WHO #923 / #332 print a see-through frame.
  if (!colorlessFrameFits(template, importFrameColorKey(template, patch), { cardType: patch.card_type, supertype: patch.supertype })) return false;
  // The borderless planeswalker's regular or tall box, as the rows pick it
  // (4.33): never the other one — but the regular box while its tall twin
  // isn't verified in the card's colour (TODO 4.7's tall walker: the
  // import lands a four-row walker on m15pw until m15pwtall is ticked).
  // …and never a tall box that would drop the pair dress m15pw draws for a
  // printing that prints the two-colour frame (the #896 re-check R3: the
  // landing keeps m15pw there, finalizeImportMatch — so does the chooser).
  const rows = walkerRowCount({ rulesText: patch.rules_text });
  const pair = importedWalkerPair(patch);
  if (walkerTallDropsPair(template, pair)) return false;
  const tallAvailable = (tall: FrameTemplate) =>
    isFrameComboAvailable(tall, importFrameColorKey(tall, patch), verifiedKeys) && !walkerTallDropsPair(tall, pair);
  if (!walkerRowsFrameFitsWhere(kind, template, rows, tallAvailable)) return false;
  return borrowedFrameFits(kind, template, {
    cardType: patch.card_type,
    supertype: patch.supertype,
  });
}

/** The chooser's "standard frame" for a kind: its M15 standard (the layout
 *  frame for a layout kind). */
function importStandardFrame(kind: CardKind): FrameTemplate | null {
  const def = KIND_DEFS[kind];
  return def.layoutTemplates?.[0] ?? standardFrameFor("m15", def.cardType);
}

/** The textless frames share the full-art basics' frame set but are a
 *  family of their own: a full-art basic's family is the full-art basics. */
const FAMILY_OVERRIDE: Partial<Record<FrameTemplate, string>> = {
  m15textless: "textless",
  m15textlessland: "textless",
  // …and the borderless textless frame (TODO 4.37) a family of its own: a
  // BLACK-bordered textless promo (no type bar) is never offered it among
  // its first frames; a borderless textless printing is, as its matched
  // frame once verified (the registry's `borderless/textless`).
  m15borderlesstextless: "borderlesstextless",
  // …and the source-material frame (TODO 4.36): only a source-material
  // printing is offered it among its first frames (as its matched frame
  // once verified, the registry's `borderless/sourcematerial`), never
  // every borderless printing.
  sourcematerial: "sourcematerial",
  // …and the Tarkir: Dragonstorm clan showcase (TODO 4.36 part B) is no
  // family of the set's other showcases (draconic, ghostfire): only a clan
  // printing is offered it among its first frames — as its own frame once
  // verified (the registry's `showcase/tdm/clan`).
  tdmclan: "tdmclan",
};
const familyKey = (template: FrameTemplate) =>
  FAMILY_OVERRIDE[template] ?? FRAME_TEMPLATE_SET[template];

/** The M15 treatments that are a WORD's dress (TODO 4.72): extended art's
 *  snow dress (a type line that says Snow) and its Nyx dress (one that says
 *  Enchantment). They share extended art's frame set, but they are no family
 *  of every extended-art printing — only of one whose words say theirs. */
const WORD_DRESSES: Partial<Record<FrameTemplate, string>> = {
  extendedartsnow: "Snow",
  extendedartnyx: "Enchantment",
};

/** True when the printing's type words say a word dress's word: the card
 *  type itself or a supertype word ("Snow Creature", "Enchantment"). */
function saysDressWord(word: string, patch: ImportChooserPatch): boolean {
  return patch.card_type === word.toLowerCase() || supertypeHasWord(patch.supertype, word);
}

/** The printing's own family among the kind's frames: the frames of the
 *  same frame set as `template` (Bloomburrow's woodland and anime showcases,
 *  Tarkir's draconic and ghostfire, the full-art basics, the textless
 *  frames, an era's standard), where a skin (Snow, Devoid, Borderless, a
 *  borrowed dress) counts only when it IS the printing's frame — Snow is no
 *  family of a plain M15 printing — and a word's dress of the family (the
 *  extended-art snow and Nyx dresses, TODO 4.72) only for a printing whose
 *  words say that word. */
function familyOf(template: FrameTemplate, gallery: readonly FrameChoice[], patch: ImportChooserPatch): FrameTemplate[] {
  const family = familyKey(template);
  return gallery
    .filter(
      (choice) =>
        familyKey(choice.template) === family &&
        // …an M15 treatment (the full-art basics, the textless frames) is
        // listed as a variation too, but it IS a family: a full-art basic
        // printing is offered both of them.
        (choice.group !== "skin" || isM15Treatment(choice.template) || choice.template === template) &&
        (choice.template === template || WORD_DRESSES[choice.template] === undefined || saysDressWord(WORD_DRESSES[choice.template]!, patch)),
    )
    .map((choice) => choice.template);
}

function importIsSingleBasic(patch: ImportChooserPatch): boolean {
  return isSingleBasicLand({
    cardType: patch.card_type,
    supertype: patch.supertype,
    subtypes: parseSubtypes(patch.subtypes_text ?? ""),
    title: patch.title,
    rulesText: patch.rules_text,
  });
}

/**
 * The chooser for one printing, or `none` / `reject`. `currentTemplate` is
 * the frame the card is on before the import (for "keep my current frame").
 */
export function importFramePlan(
  patch: ImportChooserPatch,
  allVerifiedKeys: ReadonlySet<string>,
  currentTemplate?: string | null,
): ImportFramePlan {
  // (An artifact on a frame that dresses its colour as the artifact master
  // needs that master's review too, TODO 5.9 — the save's gate.)
  const verifiedKeys = verifiedKeysForType(allVerifiedKeys, { cardType: patch.card_type, supertype: patch.supertype });
  const match = patch.frame_match;
  if (!match) return { mode: "none" };
  if (match.reject) {
    return {
      mode: "reject",
      exactLabel: match.exactLabel,
      reason: match.reason ?? "not a playable card",
    };
  }
  const edgeMatch = artReachesCardEdge(getFrameProfile(match.template));
  // The toast's rule (importSubstitutionMessage): a match whose edge-to-edge
  // frame is ANOTHER design than the printing's (OTHER_DESIGN_SIGNATURES:
  // the borderless textless basics, and the borderless textless spells once
  // their frame is named, TODO 4.37 — MSH #385 and FIN #551f crop tall) is
  // never said to have its art cropped to the bordered window.
  const otherDesign = OTHER_DESIGN_SIGNATURES.has(match.signature);
  const windowCropped = Boolean(match.landOn) && edgeMatch && !otherDesign;
  if (match.status === "exact" && !match.landOn) return { mode: "none" };

  const kind = importedKindOf(patch);
  if (!kind) return { mode: "none" };
  // A dungeon whose printed stone isn't published imports in the dungeon
  // frame's first published stone — the creator's automatic switch
  // (resolveKindPatchFrame: resolvePublishedFrame's colour switch), said in
  // the stone's words — so the chooser is judged, painted and worded in
  // THAT stone, never "nothing published" over a card that lands (TODO
  // 4.86 PR 3).
  let dungeonStone: { printed: DungeonTone | null; landed: DungeonTone } | undefined;
  if (kind === "dungeon" && !isFrameComboAvailable("dungeon", importFrameColorKey("dungeon", patch), verifiedKeys)) {
    const publishedKey = framesForKind("dungeon", verifiedKeys).find((choice) => choice.template === "dungeon")?.availableColorKeys[0];
    const landed = publishedKey ? dungeonToneForKey(publishedKey) : null;
    if (landed) {
      dungeonStone = { printed: patch.printed_dungeon_tone ?? null, landed };
      patch = { ...patch, printed_dungeon_tone: landed };
    }
  }
  // The card's own key (the tiles paint each frame's master from it and
  // the printing's anatomy); each frame is gated in the key it paints
  // there (importFrameColorKey: a two-colour Expedition's `c`, TODO 4.11).
  const colorKey = pickFrameColorKey(patch.color_identity) as FrameColorKey;
  const keyOn = (template: FrameTemplate) => importFrameColorKey(template, patch);
  const fits = (template: FrameTemplate) =>
    frameFitsImport(template, { kind, verifiedKeys, patch });

  const { resolution } = resolveImportFrame({
    patch,
    kind,
    current: {
      template: currentTemplate ? normalizeFrameTemplate(currentTemplate) : null,
      cardType: patch.card_type ?? null,
      colors: patch.color_identity ?? [],
    },
    verifiedKeys,
  });
  // A frame a card wears only when it is asked for by name
  // (PICK_ONLY_FRAMES: the MH2 sketch walker, TODO 4.67; the 1997 frame's
  // reprint look, 4.10e) is offered first, or preselected, only where the
  // printing names it — its match's frame or landing (the #870 re-check:
  // with nothing else published it was preselected for any printing).
  const namedByPrinting = (template: FrameTemplate) => template === match.template || template === match.landOn;
  const offeredFirst = (template: FrameTemplate) => !isPickOnlyFrame(template) || namedByPrinting(template);
  // A walker's landing that its rows don't pick — m15pw for a four-row
  // walker once the tall box is verified (TODO 4.7's tall walker: a
  // borderless or showcase printing lands on m15pw, 1.18) — is offered as
  // the twin the rows pick, never dropped for another design.
  const rows = walkerRowCount({ rulesText: patch.rules_text });
  const byRows = (template: FrameTemplate) => {
    const twin = walkerRowsFrameFor(kind, template, rows);
    return twin !== template && !fits(template) && fits(twin) ? twin : template;
  };
  const resolved = resolution.status === "exact" || resolution.status === "frame-switched" ? byRows(resolution.template) : null;
  const nearest =
    resolved !== null &&
    (resolution.status === "exact" || resolution.status === "frame-switched") &&
    resolution.colorKey === keyOn(resolved) &&
    fits(resolved) &&
    offeredFirst(resolved)
      ? resolved
      : null;

  // Short of nothing but a detail no frame draws (the crown, a colour
  // indicator), on its own frame, published in the colour: no choice to
  // make — the import lands there and the Card step says "Nearest frame"
  // (owner decision C1).
  if (nearest === match.template && onlyUndrawnDetailsMissing(match, keyOn(match.template))) {
    return { mode: "none" };
  }

  // First (C2): the nearest, the printing's own frame (Borderless, when it
  // is published in this colour), the kind's M15 standard and the rest of
  // the printing's family; every other frame of the kind in gallery order
  // behind "Show all frames". With none of those published, everything is
  // shown.
  const gallery = framesForKind(kind, verifiedKeys);
  const first = Array.from(
    new Set(
      [nearest, match.template, ...[importStandardFrame(kind)].map((t) => (t ? byRows(t) : t)), ...familyOf(match.template, gallery, patch)].filter(
        (t): t is FrameTemplate => t !== null && fits(t) && offeredFirst(t),
      ),
    ),
  );
  const rest = gallery
    .map((choice) => choice.template)
    .filter((template) => fits(template) && !first.includes(template));
  const option = (template: FrameTemplate): ImportFrameOption => ({
    template,
    nearest: template === nearest,
    edgeToEdge: artReachesCardEdge(getFrameProfile(template)),
  });
  // With none of the first published, the rest are shown — but never a
  // frame a card wears only when it is asked for (the futureshifted pair,
  // isAskOnlyFrame, TODO 4.15; a pick-only frame, isPickOnlyFrame): a
  // printing that doesn't name it finds it behind "Show all frames" only,
  // never offered first or preselected.
  const behindShowAll = (template: FrameTemplate) => isAskOnlyFrame(template) || isPickOnlyFrame(template);
  const shown = first.length > 0 ? first : rest.filter((template) => !behindShowAll(template));
  const options = shown.map(option);
  const moreOptions = (first.length > 0 ? rest : rest.filter(behindShowAll)).map(option);

  const current = currentTemplate ? normalizeFrameTemplate(currentTemplate) : null;
  const keepAvailable = current !== null && fits(current);
  // A frame that would dress the card but for a part's colour (TODO 4.27's
  // Room follow-up (b): a two-colour Room on the borderless dress verified
  // in its first door's colour alone) is not kept: its reason names the
  // colour it waits for, never the card's own.
  const partsShort =
    current !== null && !keepAvailable && frameFitsImportBesidesParts(current, { kind, verifiedKeys, patch })
      ? partColoursShortOn(current, { verifiedKeys, patch })
      : [];
  const keepCurrent = {
    template: current,
    available: keepAvailable,
    reason: keepAvailable
      ? null
      : current && partsShort.length > 0
        ? `${describeFrame(current)} isn't published for ${KIND_DEFS[kind].label.toLowerCase()} cards in ${partsShort.map((key) => colorWord(key)).join(" and ")}`
      : current
        ? // A dungeon on a frame the kind gate refuses: no stone would help —
          // the frame can't dress a dungeon at all (TODO 4.86 PR 3; the
          // dungeon kind alone, so no other kind's wording moves here).
          kind === "dungeon" && templateRefusesKind(current, kind)
          ? `${describeFrame(current)} can't dress ${KIND_DEFS[kind].label.toLowerCase()} cards`
          : `${describeFrame(current)} isn't published for ${KIND_DEFS[kind].label.toLowerCase()} cards in ${
              // (A dungeon's "colour" is its stone, TODO 4.86 PR 3.)
              kind === "dungeon" ? frameColorWordOn("dungeon", keyOn("dungeon")) : colorWord(colorKey)
            }`
        : "No frame yet",
  };

  // Three situations, three headings: PipGlyph has the frame but Scryfall's
  // art can't fill it (an exact edge-to-edge match landing on its bordered
  // twin); PipGlyph has the frame in this colour but not a detail of the
  // printing (the legendary crown, a colour indicator) or can't dress this
  // kind with it yet (a snow ARTIFACT, a Theros god) — the "Why:" line says
  // which; PipGlyph doesn't have the frame (or hasn't verified it in this
  // colour).
  // (A family PipGlyph won't build — `forGood`: the posters, the one-off
  // borderless designs — is said as its reason, never as a frame to come.)
  const heading =
    match.forGood && match.reason
      ? `${sentence(match.reason)} — pick one of these`
      : dungeonStone
      ? dungeonStone.printed
        ? `PipGlyph doesn't have the dungeon frame in ${DUNGEON_TONE_LABELS[dungeonStone.printed]} yet — this dungeon imports in ${DUNGEON_TONE_LABELS[dungeonStone.landed]}, a stone that is published; pick one of these`
        : `PipGlyph doesn't know which stone this dungeon is printed in — it imports in ${DUNGEON_TONE_LABELS[dungeonStone.landed]}, a stone that is published; pick one of these`
      : match.status === "exact"
      ? `PipGlyph has ${theFrame(match.exactLabel)}, but Scryfall's art won't fill it — pick one of these`
      : isFrameComboAvailable(match.template, keyOn(match.template), verifiedKeys)
        ? `PipGlyph can't match this printing's ${match.exactLabel} exactly yet — pick one of these`
        : `PipGlyph doesn't have ${theFrame(match.exactLabel)} yet — pick one of these`;

  return {
    mode: "choose",
    match: {
      status: match.status,
      exactLabel: match.exactLabel,
      template: match.template,
      reason: match.reason,
      landOn: match.landOn,
    },
    heading,
    windowCroppedNote: windowCropped ? WINDOW_CROPPED_NOTE : null,
    kind,
    colorKey,
    options,
    moreOptions,
    keepCurrent,
    preselected: nearest
      ? { template: nearest }
      : keepAvailable
        ? { keepCurrent: true }
        : options[0]
          ? { template: options[0].template }
          : null,
    ...(dungeonStone ? { dungeonStone } : {}),
  };
}

/**
 * The frame an import's choice lands on, re-checked when the creator applies
 * it (after the kind change): the chosen frame, or the frame the card was on
 * before the import for "keep my current frame" — each only while it still
 * fits (frameFitsImport). Null = stale or no choice: the creator resolves as
 * it always did (resolveImportFrame).
 */
export function appliedImportFrameChoice(input: {
  choice: ImportFrameChoice | null | undefined;
  patch: ImportChooserPatch;
  kind: CardKind | null;
  /** The frame before the import's kind change. */
  templateBefore: string | null | undefined;
  verifiedKeys: ReadonlySet<string>;
}): FrameTemplate | null {
  const { choice, patch, kind, templateBefore, verifiedKeys } = input;
  if (!choice || !kind) return null;
  const template =
    "keepCurrent" in choice
      ? templateBefore
        ? normalizeFrameTemplate(templateBefore)
        : null
      : choice.template;
  if (!template) return null;
  return frameFitsImport(template, { kind, verifiedKeys, patch }) ? template : null;
}

/** The Card step's "Frame substituted (imported …)" chip: set when the
 *  import lands anywhere but the exact reproduction of the printing. */
export type FrameSubstitution = {
  /** What the printing is ("Borderless frame"). */
  exactLabel: string;
  /** The frame the card landed on — the chip shows while it stays there. */
  template: FrameTemplate;
  reason: string | null;
  /** The card sits on the frame the registry names for this printing, which
   *  PipGlyph can't reproduce exactly yet (the legendary crown, a colour
   *  indicator, the 2023 bars — `reason` says which): the chip says
   *  "Nearest frame", since nothing was swapped for another frame. */
  nearestOnOwnFrame: boolean;
};

type MatchForCopy = Pick<
  FrameMatch,
  "status" | "exactLabel" | "template" | "reason" | "landOn" | "reject" | "gaps" | "forGood"
> &
  Partial<Pick<FrameMatch, "signature">>;

export function frameSubstitutionFor(
  match: MatchForCopy | undefined,
  landed: FrameTemplate,
): FrameSubstitution | null {
  if (!match || match.reject) return null;
  // On the printing's own exact frame there is nothing to flag — also when
  // the import would have landed on the bordered twin (landOn) and the user
  // picked the edge-to-edge frame itself in the chooser.
  if (match.status === "exact" && landed === match.template) return null;
  return {
    exactLabel: match.exactLabel,
    template: landed,
    reason:
      match.reason ??
      (match.landOn && artReachesCardEdge(getFrameProfile(match.template))
        ? WINDOW_CROPPED_NOTE.replace(/\.$/, "")
        : null),
    nearestOnOwnFrame: landed === match.template,
  };
}

/** The chip's text on the Card step. */
export function frameSubstitutionLabel(substitution: FrameSubstitution): string {
  return substitution.nearestOnOwnFrame
    ? `Nearest frame (imported ${substitution.exactLabel})`
    : `Frame substituted (imported ${substitution.exactLabel})`;
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** ONE toast for a substituted import that had no chooser (the deck-remix
 *  pre-fill, /create?deckCard=): names what the printing is and the frame
 *  the card got, in the chooser's three situations — the art can't fill an
 *  edge-to-edge frame PipGlyph has, PipGlyph's frame misses a detail of the
 *  printing (the reason), PipGlyph doesn't have the frame. `available` says
 *  whether a frame is published in the card's colour (the verified combos),
 *  so a nearest edge-to-edge match whose frame IS published is named by its
 *  cropped art, not as missing — unless that frame is another design than
 *  the printing's (OTHER_DESIGN_SIGNATURES: the borderless textless basics),
 *  which PipGlyph doesn't have. Null when the import is the exact
 *  reproduction, and when it sits on the printing's own frame short of
 *  nothing but a detail no frame draws — the crown, a colour indicator:
 *  that is no substitution, and the Card step's "Nearest frame" chip says
 *  so (owner decision C3). `colorKey` is the imported frame colour. */
export function importSubstitutionMessage(
  match: MatchForCopy | undefined,
  landed: FrameTemplate,
  available?: (template: FrameTemplate) => boolean,
  colorKey = "",
): string | null {
  if (!match || !frameSubstitutionFor(match, landed)) return null;
  if (landed === match.template && onlyUndrawnDetailsMissing(match, colorKey)) return null;
  // A family PipGlyph won't build (`forGood`) is said as its reason — never
  // "PipGlyph doesn't have … yet", which promises a frame.
  if (match.forGood && match.reason) return `${sentence(match.reason)} — using ${describeFrame(landed)}.`;
  // A match whose edge-to-edge frame is ANOTHER design than the printing's
  // (the borderless textless basics on the borderless full-art basic,
  // 2026-11-30 — OTHER_DESIGN_SIGNATURES) is never named by its cropped art:
  // the printing's own design is what PipGlyph doesn't have.
  const otherDesign = match.signature !== undefined && OTHER_DESIGN_SIGNATURES.has(match.signature);
  const windowCropped =
    !otherDesign &&
    Boolean(match.landOn) &&
    landed !== match.template &&
    artReachesCardEdge(getFrameProfile(match.template)) &&
    (match.status === "exact" || Boolean(available?.(match.template)));
  if (windowCropped) {
    return `Scryfall's art for this printing is cropped to the bordered window — using ${describeFrame(landed)} instead of ${theFrame(match.exactLabel)}.`;
  }
  if (landed === match.template) {
    return `${sentence(match.reason ?? `PipGlyph can't match ${theFrame(match.exactLabel)} exactly yet`)} — using ${describeFrame(landed)}.`;
  }
  return `PipGlyph doesn't have ${theFrame(match.exactLabel)} yet — using ${describeFrame(landed)}.`;
}
