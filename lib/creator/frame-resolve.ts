import {
  FRAME_ERA_LABELS,
  FRAME_SET_ERA,
  FRAME_SET_LABELS,
  FRAME_TEMPLATE_LABELS,
  FRAME_TEMPLATE_SET,
  DEFAULT_FRAME_TEMPLATE,
  FRAME_TEMPLATE_VALUES,
  TEMPLATE_SKIN_VARIANTS,
  type CardType,
  type ColorIdentity,
  type FrameTemplate,
} from "@/types/card";
import { isFrameComboAvailable, verifiedKeysForType } from "@/lib/cards/frame-availability";
import { drawsPartColor, frameGateColors, partColourKeysMissing, partColourVerdict } from "@/lib/cards/part-color";
import { withRoomDoorTexts } from "@/lib/cards/room";
import { IXALAN_LAND_BACK_BODY, IXALAN_LAND_BACK_SIGNATURE, SAGA_CREATURE_BACK_BODY, SAGA_CREATURE_BACK_SIGNATURE, dfcBodyOf } from "@/lib/cards/dfc";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { hasRulesBoxText, printsPowerToughness } from "@/lib/cards/card-display";
import { artReachesCardEdge, getFrameProfile } from "@/lib/cards/template-layout";
import { archTallStandIn, isArchTallTokenTemplate } from "@/lib/cards/token-height";
import { walkerRowTwinsOf } from "@/lib/cards/walker-row-twins";
import { importedWalkerPair, walkerTallAvailable } from "@/lib/creator/walker-tall";
import {
  colorWord,
  isArtifactFrameType,
  pickFrameColorKey,
} from "@/components/cards/frame-layer";
import type { FrameMatch } from "@/lib/scryfall/frame-signatures";
import {
  DEFAULT_DUNGEON_TONE,
  DUNGEON_TONE_KEY,
  DUNGEON_TONE_LABELS,
  DUNGEON_TONE_VALUES as DUNGEON_TONES,
  dungeonProblemFact,
  dungeonProblems,
  type DungeonTone,
} from "@/lib/cards/dungeon";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import type { PrototypeImportFallback, ScryfallImportPatch } from "@/lib/scryfall/import-mapper";
import {
  dfcImportLanding,
  isDfcImportPatch,
  isTokenPairImportPatch,
  tokenPairImportLanding,
  withBorderedDfcBodies,
  withPlainLandBack,
  withoutDfcLanding,
} from "@/lib/scryfall/dfc-import";
import { eraForTemplate, isM15Treatment, isTreatmentBody, standardFrameFor } from "@/lib/creator/frame-picker";
import {
  KIND_DEFS,
  baseFrameFor,
  dfcLayoutForKind,
  framesForKind,
  importedCardTypeForKind,
  isBorrowedVariation,
  isRowDress,
  isTypeWordDress,
  kindFromCard,
  isExclusiveKind,
  templateIsBasicOnly,
  templateRefusesKind,
  isSubtypeDress,
  isEnchantmentDress,
  isSagaCreatureDress,
  isLayoutSkin,
  isAskOnlyFrame,
  isPickOnlyFrame,
  tokenFrameFor,
  walkerRowCount,
  walkerRowsFrameWhere,
  type CardKind,
  type FrameColorKey,
} from "@/lib/creator/card-kinds";
import { isFuseFrame } from "@/lib/cards/fuse-frame";

// ---------------------------------------------------------------------------
// One resolver for every programmatic frame write in the creator — kind
// changes, Scryfall imports, AI fills and the frame tiles. Each caller
// hands in the template(s) it would LIKE, in preference order, plus the
// colour the card renders with; the resolver answers with a published
// (template, colour) pair and says what it had to change, so the caller can
// tell the user instead of substituting silently.
//
// Two policies, because the caller knows what the user meant:
//   • "frame"  — the COLOUR is the fixed fact (an imported blue card is
//     blue; the user picked blue): keep the colour and find a published
//     frame for the kind, walking the candidates first.
//   • "colour" — the FRAME is the fixed fact (the user clicked this tile):
//     keep the frame and move to a colour it is published in.
//
// Pure, React-free, verification-aware — the same
// isFrameComboAvailable gate the picker uses.
// ---------------------------------------------------------------------------

export type FrameResolution =
  | { status: "exact"; template: FrameTemplate; colorKey: FrameColorKey }
  | {
      status: "frame-switched";
      template: FrameTemplate;
      colorKey: FrameColorKey;
      /** The frame the caller wanted (candidates[0]). */
      fromTemplate: FrameTemplate;
    }
  | {
      status: "colour-switched";
      template: FrameTemplate;
      colorKey: FrameColorKey;
      fromColorKey: FrameColorKey;
    }
  | { status: "unavailable" };

export type ResolveFrameInput = {
  kind: CardKind;
  /** Templates the caller would accept, most wanted first. */
  candidates: readonly FrameTemplate[];
  colorKey: FrameColorKey;
  /** The key a candidate frame is gated in, where it isn't `colorKey` on
   *  every frame: a two-colour Expedition's plain land master `c` on the
   *  two Expedition frames, the card's gold everywhere else (TODO 4.11;
   *  importFrameColorKey). Absent: `colorKey` on every frame. */
  colorKeyFor?: (template: FrameTemplate) => FrameColorKey;
  verifiedKeys: ReadonlySet<string>;
  prefer: "frame" | "colour";
};

export function resolvePublishedFrame(input: ResolveFrameInput): FrameResolution {
  const { kind, candidates, verifiedKeys, prefer } = input;
  const wanted = candidates[0];
  if (!wanted) return { status: "unavailable" };
  const keyFor = input.colorKeyFor ?? (() => input.colorKey);
  const colorKey = keyFor(wanted);

  const available = (template: FrameTemplate, key: FrameColorKey) =>
    isFrameComboAvailable(template, key, verifiedKeys);
  // A kind that wears only its own templates (an emblem, a Prepare or Omen
  // creature, a Room — isExclusiveKind) is never stood in on a frame it
  // refuses: a Room moved onto M15 saved a gold enchantment with a legacy
  // back (TODO 4.27). Every other kind's candidates as before.
  const fits = (template: FrameTemplate) => !isExclusiveKind(kind) || !templateRefusesKind(template, kind);

  // The wanted frame in the wanted colour needs no change at all.
  if (available(wanted, colorKey)) {
    return { status: "exact", template: wanted, colorKey };
  }

  const gallery = framesForKind(kind, verifiedKeys);
  const firstColourOf = (template: FrameTemplate): FrameColorKey | null =>
    gallery.find((choice) => choice.template === template)
      ?.availableColorKeys[0] ?? null;

  const keepColour = (): FrameResolution | null => {
    for (const candidate of candidates.slice(1)) {
      if (fits(candidate) && available(candidate, keyFor(candidate))) {
        return {
          status: "frame-switched",
          template: candidate,
          colorKey: keyFor(candidate),
          fromTemplate: wanted,
        };
      }
    }
    // A basic-only frame (the full-art basic land) is never a stand-in: it
    // can't draw most cards of its kind, so it is reachable only as an
    // explicit candidate (TODO 0.26). Nor is a frame the kind borrows from
    // another type (the artifact frame on a creature, TODO 1.7; the Nyx
    // showcase, owner decision A3): it would dress a plain creature as an
    // artifact or an enchantment. Nor is a frame the kind wears by type word
    // (the artifact token frame, TODO 3b.15): the words pick it, never a
    // fallback — nor one it wears by its row count (the tall borderless
    // planeswalker, 4.33).
    // Nor a double-faced front body of the other face kind (TODO 5.2): the
    // land front dresses lands only, as the full-art basic frame does, and
    // the spell front no land — a stand-in keeps the wanted body's kind.
    const any = gallery.find(
      (choice) =>
        !templateIsBasicOnly(choice.template) &&
        !isBorrowedVariation(kind, choice.template) &&
        !isTypeWordDress(kind, choice.template) &&
        !isRowDress(kind, choice.template) &&
        // …nor a subtype dress (the Vehicle frame, TODO 4.5c).
        !isSubtypeDress(choice.template) &&
        // …nor an enchantment dress (the Nyx frame, TODO 4.7).
        !isEnchantmentDress(choice.template) &&
        // …nor the saga creature body (TODO 4.5d).
        !isSagaCreatureDress(choice.template) &&
        // …nor the mutate dress (TODO 4.7's mutate): its band is for a
        // Mutate line — a pick or a follow, never a stand-in.
        !isMutateFrame(choice.template) &&
        // …nor a layout's Variations skin (the extended-art Prepare dress,
        // TODO 4.27b): a pick, never a stand-in.
        !isLayoutSkin(choice.template) &&
        // …nor a frame a card wears only when asked for (the futureshifted
        // pair, TODO 4.15: its era sits before M15 in the gallery, and a
        // plain card must never land on Future Sight by itself).
        !isAskOnlyFrame(choice.template) &&
        // …nor a SHOWCASE frame (owner 2026-12-05, the #866 answers): one
        // set's treatment is a pick, never another frame's stand-in — the
        // MH2 sketch walker stood in for every walker whose own frames
        // weren't verified in a colour, the ZNR full-art frame for a token.
        choice.group !== "showcase" &&
        // …nor a PICK-only frame (PICK_ONLY_FRAMES: the 1997 frame's reprint
        // look, TODO 4.10e — never another frame's stand-in).
        !isPickOnlyFrame(choice.template) &&
        Boolean(dfcBodyOf(choice.template)?.land) === Boolean(dfcBodyOf(wanted)?.land) &&
        choice.availableColorKeys.includes(keyFor(choice.template)),
    );
    return any
      ? {
          status: "frame-switched",
          template: any.template,
          colorKey: keyFor(any.template),
          fromTemplate: wanted,
        }
      : null;
  };

  const keepFrame = (): FrameResolution | null => {
    for (const candidate of candidates) {
      if (!fits(candidate)) continue;
      const key = firstColourOf(candidate);
      if (key) {
        return candidate === wanted
          ? {
              status: "colour-switched",
              template: candidate,
              colorKey: key,
              fromColorKey: colorKey,
            }
          : {
              status: "frame-switched",
              template: candidate,
              colorKey: key,
              fromTemplate: wanted,
            };
      }
    }
    return null;
  };

  const ordered = prefer === "frame" ? [keepColour, keepFrame] : [keepFrame, keepColour];
  for (const attempt of ordered) {
    const result = attempt();
    if (result) return result;
  }
  return { status: "unavailable" };
}

/** The textless token frame a text-box token frame falls back to while it
 *  isn't published in the card's colour (TODO 4.49 (b)): the same arch and
 *  artifact dress, the text on the scrim as before — never the plain token
 *  frame for a Treasure. */
const TEXT_BOX_TOKEN_FALLBACK: Partial<Record<FrameTemplate, FrameTemplate>> = {
  m15tokentext: "m15token",
  m15tokenartifacttext: "m15tokenartifact",
  // The arch's tall box (TODO 4.55) falls back to its regular text box
  // (archTallStandIn: the text shrinks to fit it, as before 4.55).
  m15tokentall: "m15tokentext",
  m15tokenartifacttall: "m15tokenartifacttext",
};

/** The frames a Scryfall import asks resolvePublishedFrame for, most wanted
 *  first: the printing's own frame (a text-box token's textless dress next,
 *  TEXT_BOX_TOKEN_FALLBACK), its era's standard for the card type, then the
 *  M15 standard. An Artifact Creature asks for M15's artifact frame before
 *  the plain one (TODO 1.7), so a Juggernaut whose Alpha frame isn't
 *  published falls forward to the artifact card it is, not a grey spell. A
 *  token's M15 standard is the 2014–19 arch its type words and text pick
 *  (tokenFrameFor — the text box for a token with rules or flavour text,
 *  TODO 4.49 (b)), its textless dress after it: an Alpha token whose frame
 *  isn't published lands on the box, not with its text on the scrim. */
export function importFrameCandidates(input: {
  wanted: FrameTemplate;
  cardType: CardType;
  supertype?: string | null;
  rulesText?: string | null;
  flavorText?: string | null;
}): FrameTemplate[] {
  const { wanted, cardType, supertype } = input;
  const artifactCreature =
    cardType === "creature" && isArtifactFrameType({ cardType, supertype });
  const m15Standard = standardFrameFor("m15", cardType);
  const m15Token =
    cardType === "token" && m15Standard
      ? tokenFrameFor("token", m15Standard, input)
      : null;
  return Array.from(
    new Set(
      [
        wanted,
        TEXT_BOX_TOKEN_FALLBACK[wanted] ?? null,
        // A treatment body (a showcase, extended art, a textless frame, a
        // full-art basic) has no era standard of its own to stand in: the
        // card's M15 landing below is its stand-in, the artifact frame and
        // the token's text box first.
        isTreatmentBody(wanted) ? null : standardFrameFor(eraForTemplate(wanted), cardType),
        artifactCreature ? ("m15artifact" as const) : null,
        m15Token,
        m15Token ? (TEXT_BOX_TOKEN_FALLBACK[m15Token] ?? null) : null,
        m15Standard,
      ].filter((t): t is FrameTemplate => Boolean(t)),
    ),
  );
}

/**
 * The frame a token saved away from the creator lands on once its final text
 * is known (TODO 4.49 (b), 4.48, owner decision 5): the one its type words
 * and text pick (tokenFrameFor — on the 2014–19 arch, rules or flavour text →
 * the text-box arch, none → the textless one; on the full-art design, the
 * height the text asks for) when that is published in the card's colour,
 * else the frame it had, never an unpublished pair. Any other kind's frame,
 * and a token on any other frame, is returned as it is. The AI deck remix
 * saves through it: the printing's frame follows the PRINTED text (the
 * signature registry), but the remix saves the AI's flavour.
 */
export function autoTokenTextBoxFrame(input: {
  template: FrameTemplate;
  cardType: CardType | null | undefined;
  supertype?: string | null;
  subtypes?: readonly string[] | null;
  rulesText?: string | null;
  flavorText?: string | null;
  /** The saved P/T: a printed one keeps the full-art rules clear of the
   *  plate (printsPowerToughness). */
  power?: string | null;
  toughness?: string | null;
  colorIdentity: readonly ColorIdentity[];
  verifiedKeys: ReadonlySet<string>;
}): FrameTemplate {
  const kind = kindFromCard(input.cardType, input.template);
  const face = {
    ...input,
    printsPowerToughness: printsPowerToughness({
      cardType: input.cardType,
      supertype: input.supertype,
      subtypes: input.subtypes,
      power: input.power,
      toughness: input.toughness,
    }),
  };
  const wanted = tokenFrameFor(kind, input.template, face);
  if (wanted === input.template) return wanted;
  const colorKey = pickFrameColorKey([...input.colorIdentity]);
  if (isFrameComboAvailable(wanted, colorKey, input.verifiedKeys)) return wanted;
  // The arch's tall box (TODO 4.55) not published in the colour: its
  // regular text box stands in (archTallStandIn) — never the textless arch's
  // scrim, nor a text-box card left where it was.
  const standIn = archTallStandIn(wanted);
  if (standIn && (standIn === input.template || isFrameComboAvailable(standIn, colorKey, input.verifiedKeys))) {
    return standIn;
  }
  // The full-art design's textless height would hide the saved text (3.24's
  // `textless`): while the height the text asks for isn't published, the
  // arch's text box stands in when it is — the arch's textless frame keeps
  // its text on the scrim, so it stays as it is.
  if (kind === "token" && getFrameProfile(input.template).textless && hasRulesBoxText(face)) {
    const arch = tokenFrameFor(kind, "m15token", face);
    if (isFrameComboAvailable(arch, colorKey, input.verifiedKeys)) return arch;
  }
  return input.template;
}

// ---------------------------------------------------------------------------
// A remix never saves a text on a frame that draws none (TODO 1.24).
//
// A frame whose profile is `textless` (FrameProfile.textless, TODO 3.24)
// hides the rules box in BOTH renderers: the card keeps its rules and
// flavour text and prints neither. In the creator that is a choice the
// maker sees (the Text step says so). An AI remix has no maker looking: it
// copies the source's rules, writes a new flavour, and since #529 lands
// where the import lands — "once verified" landings included — so a paid
// remix could save a text nobody can read. The token heights already
// follow the text (autoTokenTextBoxFrame); this is the rule behind them,
// for every frame, and for the one case they leave (no text-box frame
// published in the card's colour).
//
// The test is the PROFILE's flag, the one the renderers read — not a
// template's name: the "M15 Textless" frames (`m15textless`,
// `m15textlessland`, the registry's `textless` family) gained the flag with
// layout v58 (the black-bordered textless promos, TODO 4.35 / 4.42), and
// this guard covered them with no other change.
// ---------------------------------------------------------------------------

/** True when a card saved on `template` would carry rules-box text (the
 *  renderers' test, hasRulesBoxText) that the frame never draws. */
export function frameHidesRulesBoxText(
  template: FrameTemplate,
  face: { rulesText?: string | null; flavorText?: string | null },
): boolean {
  return Boolean(getFrameProfile(template).textless) && hasRulesBoxText(face);
}

/** The verified combos without those of the frames that draw no rules box
 *  — the list as it reads while none of them is ticked. Resolving a
 *  landing against it answers "where would this card land if that frame
 *  were unverified": the stand-in the registry / the import already uses
 *  (never one invented here). */
export function withoutTextlessFrames(verifiedKeys: ReadonlySet<string>): ReadonlySet<string> {
  const kept = new Set<string>();
  for (const key of verifiedKeys) {
    const template = key.slice(0, key.lastIndexOf("/"));
    const known = (FRAME_TEMPLATE_VALUES as readonly string[]).includes(template);
    if (known && getFrameProfile(template as FrameTemplate).textless) continue;
    kept.add(key);
  }
  return kept;
}

/**
 * The frame an AI deck remix SAVES on, once its final text is known (the
 * copied rules, the AI's flavour) — the one point both remix paths share
 * (executeDeckRemixStep, lib/ai/generation-jobs.ts). `template` is where
 * the remix landed (remixFrameFor for a printing, ownCardRemixFrame for
 * the user's own card):
 *   • a token first follows its text (autoTokenTextBoxFrame, unchanged);
 *   • a landing that draws the text — or a card that saves with NONE (the
 *     identity's flavour is nullable: a vanilla card may) — stands;
 *   • a landing that would hide the text gives way to `standIn`: a
 *     template = the printing's landing with the textless frames read as
 *     unverified (scryfallRemixMechanics — the registry's own stand-in, a
 *     token's following the text again), or an own TOKEN's 2014–19 arch
 *     (ownCardTextStandIn); `null` = the default landing, no template (an
 *     own card, as it landed before its frame was kept);
 *     `undefined` = nothing else is published in the card's colour, so the
 *     landing stands — a hidden text, never a refused save after the art.
 * A stand-in is one-faced like the landing it replaces (the caller's
 * rule), so the credits the plan priced never move. Pure.
 */
export function remixSavedFrame(
  input: Parameters<typeof autoTokenTextBoxFrame>[0] & {
    standIn?: FrameTemplate | null;
    /** The printing landed on the arch's TALL box (a pinned tall-box
     *  printing, TODO 4.55 — ScryfallRemixMechanics.printed_height): the
     *  remix keeps it while it saves with text, as the import lands it —
     *  the height follows the PRINTING, not the new text (owner Round 77:
     *  an SOI Clue's 39 characters print tall). */
    printedHeight?: boolean;
  },
): FrameTemplate | undefined {
  const { standIn, printedHeight, ...card } = input;
  if (printedHeight && isArchTallTokenTemplate(card.template) && hasRulesBoxText(card)) return card.template;
  const landed = autoTokenTextBoxFrame(card);
  if (!frameHidesRulesBoxText(landed, card) || standIn === undefined) return landed;
  if (standIn === null) return undefined;
  const instead = autoTokenTextBoxFrame({
    ...card,
    template: standIn,
    verifiedKeys: withoutTextlessFrames(card.verifiedKeys),
  });
  return frameHidesRulesBoxText(instead, card) ? landed : instead;
}

/**
 * Where a Scryfall import lands (the creator's handleScryfallImport, after
 * the imported kind is applied): the printing's frame, resolved with the
 * "frame" policy for the IMPORTED colour, which is a fact about the card and
 * never changes — the printing's frame, else its era's standard, else (for
 * an Artifact Creature) the M15 artifact frame, else the M15 standard, else
 * any published frame of the kind in that colour (importFrameCandidates).
 * `current` is the form after the kind change, for what an older cached
 * patch doesn't carry. Pure, so the form's wiring is the tested path.
 */
export function resolveImportFrame(input: {
  patch: {
    frame_template?: FrameTemplate;
    /** The signature registry's match (TODO 1.4). When present, the import
     *  wants `landOn ?? template` — the same frame `frame_template` names
     *  on a fresh patch; an older cached patch without it keeps
     *  `frame_template`. A rejected printing (a substitute card) wants
     *  nothing of its own. */
    frame_match?: Pick<FrameMatch, "template" | "landOn" | "reject">;
    card_type?: CardType;
    supertype?: string;
    /** The imported text: a token's M15 fallback follows it (4.49 (b)). */
    rules_text?: string;
    flavor_text?: string;
    color_identity?: readonly ColorIdentity[];
    /** A two-colour Expedition (TODO 4.11): resolved in its plain land
     *  master `c` (frameGateColors), its colour untouched. */
    printed_plain_land_master?: true;
    /** Each part in its own colour (TODO 4.26 / 4.27): a split, aftermath
     *  or Room import resolved in its FIRST part's colour where the look
     *  stays on (importFrameColorKey). */
    printed_first_part_color?: readonly ColorIdentity[] | null;
    printed_part_color?: false;
    /** A dungeon's stone (TODO 4.86 PR 3): resolved in its tone's key. */
    printed_dungeon_tone?: DungeonTone;
  };
  /** The imported kind (patch.kind, else the card type's). */
  kind: CardKind | null;
  current: {
    template?: FrameTemplate | null;
    cardType?: CardType | null;
    colors: readonly ColorIdentity[];
  };
  verifiedKeys: ReadonlySet<string>;
}): { wanted: FrameTemplate; colorKey: FrameColorKey; resolution: FrameResolution } {
  const { patch, current } = input;
  const cardType = patch.card_type || current.cardType || "creature";
  const matched =
    patch.frame_match && !patch.frame_match.reject
      ? (patch.frame_match.landOn ?? patch.frame_match.template)
      : undefined;
  const wanted =
    matched ?? patch.frame_template ?? current.template ?? DEFAULT_FRAME_TEMPLATE;
  // (A two-colour Expedition resolves in its plain land master `c` on the
  // Expedition frames and in its gold anywhere else, TODO 4.11; its colour
  // is never rewritten.)
  const colors = { ...patch, color_identity: patch.color_identity ?? current.colors };
  const colorKeyFor = (template: FrameTemplate) => importFrameColorKey(template, colors);
  const colorKey = colorKeyFor(wanted);
  const resolution = resolvePublishedFrame({
    kind: input.kind ?? kindFromCard(cardType, undefined),
    candidates: importFrameCandidates({
      wanted,
      cardType,
      supertype: patch.supertype,
      rulesText: patch.rules_text,
      flavorText: patch.flavor_text,
    }),
    colorKey,
    colorKeyFor,
    // (An artifact reads the frames that dress its colour as the artifact
    // master as unverified until that master's review is ticked, TODO 5.9.)
    verifiedKeys: verifiedKeysForType(input.verifiedKeys, { cardType, supertype: patch.supertype }),
    prefer: "frame",
  });
  return { wanted, colorKey, resolution };
}

/** The colour facts of an import patch its frame is judged by
 *  (importFrameColorKey). */
export type ImportFrameColors = {
  color_identity?: readonly ColorIdentity[] | null;
  printed_plain_land_master?: true;
  printed_first_part_color?: readonly ColorIdentity[] | null;
  printed_part_color?: false;
  /** A dungeon printing's stone (TODO 4.86 PR 3). */
  printed_dungeon_tone?: DungeonTone;
};

/**
 * The key an imported card is gated, verified and painted in on `template`
 * — its colour's, but a two-colour Expedition's plain land master `c` on a
 * frame that stands it in (TODO 4.11, owner 2026-10-22: frameGateColors,
 * plainLandMasterDrawn), and on a frame that draws each part in its own
 * colour (split, aftermath, the Room — TODO 4.26 / 4.27) its FIRST part's
 * colour wherever the import keeps that look on (`printed_first_part_color`,
 * and no `printed_part_color: false` — finalizeImportMatch's verdict that a
 * part's colour isn't verified there): the masters the card paints, the
 * save's gate (frameGateColors) — never "multicolor" for Fire // Ice or a
 * two-colour Room, whose gold master is no part's — and a DUNGEON's its
 * stone's tone's key (`printed_dungeon_tone`, TODO 4.86 PR 3: the frame a
 * dungeon is verified in per tone; absent = stone `c`). The ONE answer for
 * the import's chooser, its landing, its toast and its request row; the
 * card's colour is never rewritten.
 */
export function importFrameColorKey(
  template: FrameTemplate | string | null | undefined,
  patch: ImportFrameColors,
): FrameColorKey {
  const first = patch.printed_first_part_color;
  const partLook = patch.printed_part_color !== false && Boolean(first && first.length > 0);
  return pickFrameColorKey(
    frameGateColors(
      template,
      {
        plainLandMaster: patch.printed_plain_land_master,
        ...(partLook ? { partColor: true, firstPartColor: [...first!] } : {}),
        ...(patch.printed_dungeon_tone ? { dungeonTone: patch.printed_dungeon_tone } : {}),
      },
      patch.color_identity ?? [],
    ),
  ) as FrameColorKey;
}

/** The word an import's messages name for `colorKey` on `template` ("not
 *  yet verified in …", "isn't available in … yet"): the colour's ("blue") —
 *  but on the dungeon frame the STONE the key paints (TODO 4.86 PR 3:
 *  "Slate" — a dungeon is colourless; its frame is verified per tone). */
export function frameColorWordOn(template: FrameTemplate | string | null | undefined, colorKey: string): string {
  if (getFrameProfile(template ?? undefined).dungeon) {
    const tone = DUNGEON_TONES.find((t) => DUNGEON_TONE_KEY[t] === colorKey);
    if (tone) return DUNGEON_TONE_LABELS[tone];
  }
  return colorWord(colorKey);
}

/**
 * Finalize a static frame match (the signature registry, TODO 1.4) against
 * the verified combos:
 *   • a match that names another frame once it is verified
 *     (`onceVerified`: a 2003-frame textless promo names the 2003 frame
 *     until the textless frame is verified in its colour, owner decision
 *     A9) takes that frame when it is — and, when the registry says what
 *     the match is then (`onceVerifiedMatch`: an M20+ token is exact on its
 *     full-art template, TODO 4.48, or nearest for a gap it doesn't draw),
 *     that status, reason, item and gaps — and while it isn't verified, a
 *     match that would then be exact says "not yet verified" and is marked
 *     `unverified`, the stand-in still its landing;
 *   • `exact` only when PipGlyph's frame is verified in the card's colour —
 *     an unverified frame is never an exact match to a user, so it becomes
 *     `nearest`, "not yet verified in <colour>", marked `unverified` (the
 *     frame request log's "Not yet verified" cause, TODO 1.6 D1).
 *   • a match that names another LANDING once it is verified
 *     (`landOnOnceVerified`: a borderless or extended-art Vehicle lands on
 *     the bordered Vehicle frame, TODO 4.5c) lands there when it is — the
 *     match keeps its own frame, status, item and gaps, and says the
 *     landing's reason — but only in place of a STAND-IN landing: a
 *     printing on its own frame, verified in the colour with no other
 *     landing (an extended-art Vehicle the day the extended-art frame is
 *     verified), stays there. Where the match also names a frame once
 *     verified that would be exact (the extended-art Vehicle frames, TODO
 *     4.5f), the stand-in only waits for that frame's tick: marked
 *     `unverified`, as the last step marks an exact frame.
 * Nearest and unsupported matches otherwise pass through unchanged. Pure.
 */
export function withVerification<
  T extends Pick<FrameMatch, "status" | "template" | "reason"> &
    Partial<
      Pick<
        FrameMatch,
        "onceVerified" | "onceVerifiedMatch" | "unverified" | "blockedBy" | "gaps" | "landOn" | "landOnOnceVerified"
      >
    >,
>(input: T, colorKey: string, verifiedKeys: ReadonlySet<string>): T {
  // The Nyx dress's stand-in (TODO 4.51): while the frame named once
  // verified isn't, the one named in its place (the plain full-art token
  // template) takes its part where IT is verified — nearest, its gap said.
  let match = input;
  const fallback = (input as Partial<FrameMatch>).onceVerifiedFallback;
  if (fallback || "onceVerifiedFallback" in input) {
    const rest: Partial<FrameMatch> = { ...input };
    delete rest.onceVerifiedFallback;
    match = rest as T;
    if (
      fallback &&
      input.onceVerified &&
      !verifiedKeys.has(frameComboKey(input.onceVerified, colorKey)) &&
      verifiedKeys.has(frameComboKey(fallback.template, colorKey))
    ) {
      // …and where the frame named once verified is built and only waits for
      // its tick (`waits`: the Universes Beyond Vehicle, TODO 4.25 follow-up),
      // the stand-in's answer says so — that frame isn't verified in the
      // colour yet — and is marked `unverified` (the request log's "Not yet
      // verified"), its gaps the stand-in's. (Never one of the
      // NOT_YET_VERIFIED_REASONS: a second pass must not read it as an exact
      // match downgraded — withoutPreviousVerdicts.)
      const after: NonNullable<FrameMatch["onceVerifiedMatch"]> = fallback.waits
        ? {
            status: "nearest",
            reason: `PipGlyph's ${FRAME_TEMPLATE_LABELS[input.onceVerified]} frame isn't verified in ${colorWord(colorKey)} yet`,
            ...(fallback.match.gaps ? { gaps: fallback.match.gaps } : {}),
          }
        : fallback.match;
      match = { ...match, onceVerified: fallback.template, onceVerifiedMatch: after, ...(fallback.waits ? { unverified: true as const } : {}) } as T;
    }
  }
  const landing = match.landOnOnceVerified;
  // A match that names its OWN frame once verified (an extended-art
  // Spacecraft: the extended-art station frame, TODO 4.27a step 2) takes
  // that frame when it is — the stand-in landing is for until then.
  const ownVerified = match.onceVerified !== undefined && verifiedKeys.has(frameComboKey(match.onceVerified, colorKey));
  if (landing && !ownVerified && match.status !== "exact" && verifiedKeys.has(frameComboKey(landing.template, colorKey))) {
    // …unless the landing says it replaces the own frame too (the station
    // frame's stand-in: a verified extended-art frame would print a
    // Spacecraft's tiers as plain lines — owner Round 66).
    const onOwnFrame = !landing.overOwnFrame && !match.landOn && verifiedKeys.has(frameComboKey(match.template, colorKey));
    if (!onOwnFrame) {
      const rest: Partial<FrameMatch> = { ...match };
      delete rest.landOnOnceVerified;
      // The frame named once verified exists and would be exact, but isn't
      // verified in the colour (it isn't: `ownVerified`): the stand-in waits
      // for its tick, so the answer is filed under the request log's "Not
      // yet verified" (TODO 1.6, D1), never "Missing frames" — the
      // extended-art Vehicles on the Vehicle frame while neither extended-art
      // frame is ticked in the colour (TODO 4.5f, #909's check). A match
      // still nearest there (a gap that frame doesn't draw either) keeps its
      // cause, as the branch below does.
      const waitsForTick = match.onceVerified !== undefined && match.onceVerifiedMatch?.status === "exact";
      return {
        ...rest,
        landOn: landing.template,
        ...(landing.reason ? { reason: landing.reason } : {}),
        ...(waitsForTick ? { unverified: true as const } : {}),
      } as unknown as T;
    }
  }
  let finalized = match;
  if (match.onceVerified && verifiedKeys.has(frameComboKey(match.onceVerified, colorKey))) {
    const { onceVerified, onceVerifiedMatch, ...rest } = match;
    if (onceVerifiedMatch) {
      // The M20 token design (TODO 4.48): exact on its own verified frame,
      // or nearest for a gap it doesn't draw either — with that gap's
      // reason, item and gaps, never the stand-in's.
      const base: Partial<FrameMatch> = { ...rest };
      delete base.blockedBy;
      delete base.gaps;
      finalized = {
        ...base,
        template: onceVerified,
        status: onceVerifiedMatch.status,
        reason: onceVerifiedMatch.reason,
        ...(onceVerifiedMatch.blockedBy ? { blockedBy: onceVerifiedMatch.blockedBy } : {}),
        ...(onceVerifiedMatch.gaps ? { gaps: onceVerifiedMatch.gaps } : {}),
      } as unknown as T;
    } else {
      finalized = { ...rest, template: onceVerified } as unknown as T;
    }
    // An EDGE-TO-EDGE frame named once verified (the borderless textless
    // frame, TODO 4.37) is never the landing (1.18: Scryfall's art is the
    // bordered window's): the import lands where its stand-in did — the
    // registry names one only in place of the frame it lands on
    // (resolveFrameSignature).
    if (!finalized.landOn && artReachesCardEdge(getFrameProfile(onceVerified))) {
      finalized = { ...finalized, landOn: match.landOn ?? match.template };
    } else if (
      finalized.landOn &&
      !artReachesCardEdge(getFrameProfile(onceVerified)) &&
      artReachesCardEdge(getFrameProfile(match.template))
    ) {
      // …and a frame whose window is NO edge-to-edge one, named in the place
      // of an edge-to-edge match's bordered landing (the TDM clan showcase,
      // TODO 4.36 part B: its art out of the top edge in a window wider than
      // tall, which the classic art_crop fills — resolveFrameSignature's
      // `ownLandingOnceVerified`), IS the landing once verified.
      const own: Partial<FrameMatch> = { ...finalized };
      delete own.landOn;
      finalized = own as unknown as T;
    }
  } else if (match.onceVerified && match.onceVerifiedMatch?.status === "exact" && match.status !== "exact") {
    // The frame the printing wears exists and would be exact, but isn't
    // verified in the card's colour yet (the M20 token design before its
    // tick): the stand-in keeps the landing, and the answer says what's
    // left — "not yet verified", filed under the request log's "Not yet
    // verified" (TODO 1.6, D1) like any unverified exact frame.
    // A match a pass before already answered so on a stand-in landing
    // (`landOn`, marked `unverified`: the extended-art Vehicles on the
    // Vehicle frame, and the extended-art Spacecraft — `extendedart+station`,
    // EOC #34, EOE #346 — on the bordered Station frame) keeps that answer,
    // its words included: a second pass (the creator's request log, a remix
    // re-finalizing) says the same.
    if (match.unverified === true && match.landOn !== undefined) return match;
    const base: Partial<FrameMatch> = { ...match };
    delete base.blockedBy;
    return {
      ...base,
      reason: `not yet verified in ${colorWord(colorKey)}`,
      unverified: true,
    } as unknown as T;
  }
  if (finalized.status !== "exact") return finalized;
  if (verifiedKeys.has(frameComboKey(finalized.template, colorKey))) return finalized;
  return {
    ...finalized,
    status: "nearest",
    reason: `not yet verified in ${frameColorWordOn(finalized.template, colorKey)}`,
    // The frame request log's cause (TODO 1.6, D1): the frame exists, it
    // only waits for verification — a nearest answer can't say that alone.
    unverified: true,
  };
}

/**
 * The landing of a textless Saga that says Land — Urza's Saga SCH #29
 * (isTextlessSagaLand, lib/scryfall/import-mapper.ts). The mapper hands the
 * import as main did — the saga kind ("Land" in front of the Enchantment
 * card type), no frame of its own — with the registry's match naming the
 * textless land frame once verified. Verified (`match` already swapped onto
 * `m15textlessland`): the land it prints — the land kind, "Enchantment" in
 * front, on that frame, exact. Not yet: the saga, on the saga frame, the
 * match naming the frame it waits for ("not yet verified", landing on
 * `saga`). Pure.
 */
function textlessSagaLandLanding<P extends { frame_match?: FrameMatch; frame_template?: FrameTemplate } & Partial<Pick<ScryfallImportPatch, "kind" | "card_type" | "supertype">>>(
  patch: P,
  match: FrameMatch,
): P {
  if (match.template === "m15textlessland" && match.status === "exact") {
    const landMatch: FrameMatch = { ...match };
    delete landMatch.landOn;
    // "Land" was the word in front of the saga's Enchantment card type;
    // the land's is "Enchantment", in the same place (printed order).
    const words = (patch.supertype ?? "").split(/\s+/).filter(Boolean);
    const supertype = words.includes("Land") ? words.map((word) => (word === "Land" ? "Enchantment" : word)).join(" ") : [...words, "Enchantment"].join(" ");
    return { ...patch, kind: "land", card_type: "land", supertype, frame_template: "m15textlessland", frame_match: landMatch };
  }
  return { ...patch, frame_match: { ...match, template: "m15textlessland", landOn: "saga" } };
}

/**
 * A fuse printing's match short of the fuse dress (TODO 4.7's fuse,
 * finalizeImportMatch): the landing it always had, the match saying what it
 * waits for — "not yet verified in <the halves' colours the dress lacks>"
 * (the request log's "Not yet verified"), and, where the printing stays
 * nearest on the dress too (the Universes Beyond four: their dress), that
 * dress's reason and item after it (its gaps stay the landing's). The fuse
 * bar is no longer what is missing: the dress draws it. A match that names
 * the dress no more (a playtest card), keeps its words there (DGM's) or has
 * no colour missing passes through.
 */
function fuseDressWaits(match: FrameMatch, skin: FrameTemplate, missing: readonly string[]): FrameMatch {
  if (match.onceVerified !== skin || missing.length === 0) return match;
  const words = missing.map((key) => colorWord(key)).join(" and ");
  const after = match.onceVerifiedMatch;
  const base: Partial<FrameMatch> = { ...match };
  delete base.blockedBy;
  if (after && after.status !== "exact") {
    return {
      ...base,
      reason: `not yet verified in ${words}; ${after.reason ?? ""}`.replace(/; $/, ""),
      ...(after.blockedBy ? { blockedBy: after.blockedBy } : {}),
      unverified: true,
    } as FrameMatch;
  }
  // (A match that keeps its words on the dress — a printing on an older
  // frame, DGM's `fuse/older`: nearest there too — names what is missing
  // there already.)
  if (!after) return match;
  return { ...base, reason: `not yet verified in ${words}`, unverified: true } as FrameMatch;
}

/**
 * A fuse printing as the registry's static match left it (TODO 4.7's fuse):
 * where finalizeImportMatch finalized a match naming the split frame's fuse
 * dress — onto it or short of it — the static match it kept beside
 * (`printed_fuse_main`) back, the per-part colour verdict it made dropped
 * (finalizeImportMatch judges it again on the frame it lands on) and the
 * record gone — the very same patch for anything else.
 * finalizeImportMatch restarts from it — so a patch finalized again with
 * the dress left out (remixFrameFor; scryfallRemixMechanics and the Bulk
 * Customize / Re-art planner for a patch that carries the record) is main's
 * import, the verdict judged again: until the dress's AI PR a remix lands
 * where main's import did, whatever is verified (lib/cards/fuse-frame.ts).
 */
export function fuseMainPatch<P extends { frame_match?: FrameMatch; printed_fuse_main?: FrameMatch; printed_part_color?: false }>(patch: P): P {
  const main = patch.printed_fuse_main;
  if (!main) return patch;
  const { printed_fuse_main: _main, printed_part_color: _verdict, frame_match: _match, ...rest } = patch;
  void _main;
  void _verdict;
  void _match;
  return { ...(rest as P), frame_match: main };
}

/**
 * A prototype printing as main's import wrote it (TODO 4.7): its kind,
 * frame, static match AND colour swapped for main's (`printed_prototype_main`:
 * the colourless creature on the artifact frame — the extended-art one for
 * a booster-fun printing) and the record dropped — the very same patch for
 * anything else. The import short of the Prototype frame in its band's
 * colour lands this way (finalizeImportMatch), and so does every remix of
 * the printing (the deck remix, Bulk Customize, Re-art), which finalizes
 * as the import does — onto the frame where it is verified since the
 * frame's AI PR — held to main's recorded outcomes short of it by
 * tests/unit/scryfall/prototype-fallback-main.test.ts.
 */
export function prototypeMainPatch<
  P extends { kind?: CardKind; frame_template?: FrameTemplate; frame_match?: FrameMatch; color_identity?: readonly ColorIdentity[]; printed_prototype_main?: PrototypeImportFallback },
>(patch: P): P {
  const main = patch.printed_prototype_main;
  if (!main) return patch;
  const { printed_prototype_main: _main, kind: _kind, frame_template: _template, frame_match: _match, color_identity: _colors, ...rest } = patch;
  void _main;
  void _kind;
  void _template;
  void _match;
  void _colors;
  return {
    ...(rest as P),
    ...(main.kind ? { kind: main.kind } : {}),
    ...(main.frame_template ? { frame_template: main.frame_template } : {}),
    ...(main.color_identity ? { color_identity: main.color_identity } : {}),
    frame_match: main.frame_match,
  };
}

/** The fields a Room's two landings rewrite (TODO 4.27). */
type RoomPatchFields = Partial<
  Pick<ScryfallImportPatch, "kind" | "back_face" | "rules_text" | "color_pair" | "printed_two_color" | "printed_first_part_color" | "printed_part_color" | "printed_room_fallback">
>;

/** A Room import as main's mapper wrote it (TODO 4.27): the Room's own
 *  fields swapped for those main wrote (`printed_room_fallback`: the first
 *  door's standard kind, the static match and landing of an unmodelled
 *  layout, the first door's colour fields), no part colour, the second door
 *  a legacy back with no colour of its own, Scryfall's text as it is — so
 *  finalizing it is main's import EXACTLY (finalizeImportMatch's Room
 *  fallback; held to main's recorded outcome — the creator, Bulk Customize,
 *  the deck remix, the match and its chooser — by
 *  tests/unit/scryfall/room-fallback-main.test.ts). Null without the
 *  record (a patch the mapper did not write). */
function roomMainPatch<
  P extends {
    frame_match?: FrameMatch;
    frame_template?: FrameTemplate;
    color_identity?: readonly ColorIdentity[];
  } & RoomPatchFields,
>(given: P): P | null {
  const {
    printed_room_fallback: main,
    printed_first_part_color: _first,
    printed_part_color: _part,
    color_pair: _pair,
    printed_two_color: _two,
    color_identity: _colour,
    kind: _kind,
    frame_template: _template,
    frame_match: _match,
    ...rest
  } = given;
  void _first;
  void _part;
  void _pair;
  void _two;
  void _colour;
  void _kind;
  void _template;
  void _match;
  if (!main) return null;
  const back = rest.back_face ? { ...rest.back_face } : undefined;
  if (back) delete (back as { color_identity?: unknown }).color_identity;
  return {
    ...(rest as P),
    ...(main.kind ? { kind: main.kind } : {}),
    ...(main.frame_template ? { frame_template: main.frame_template } : {}),
    frame_match: main.frame_match,
    ...(main.color_identity ? { color_identity: [...main.color_identity] } : {}),
    ...(main.color_pair ? { color_pair: main.color_pair } : {}),
    ...(main.printed_two_color ? { printed_two_color: true as const } : {}),
    ...(back ? { back_face: back } : {}),
  };
}

/** A Room landing on its frame (TODO 4.27): the frame prints the unlock
 *  reminder once, in its band — each door keeps its own abilities (Scryfall
 *  repeats the reminder under each door: lib/cards/room.ts) — and main's
 *  colour fields, which only the fallback reads, are dropped. */
function roomFrameLanding<P extends RoomPatchFields>(patch: P): P {
  const { printed_room_fallback: _main, ...rest } = patch;
  void _main;
  return withRoomDoorTexts(rest as P);
}

/** What withVerification's last step says of an EXACT match that isn't
 *  verified in the card's colour — one reason per colour key, and per
 *  dungeon tone (frameColorWordOn). */
const NOT_YET_VERIFIED_REASONS: ReadonlySet<string> = new Set([
  ...FRAME_COLOR_KEYS.map((key) => `not yet verified in ${colorWord(key)}`),
  ...DUNGEON_TONES.map((tone) => `not yet verified in ${DUNGEON_TONE_LABELS[tone]}`),
]);

/**
 * A patch a previous pass of finalizeImportMatch finalized, its verdicts
 * taken off where they can be read back — so a second pass with another
 * list decides them again (Bulk Customize and Re-art finalize the import,
 * then the remix finalizes it again):
 *   • the per-part colour verdict (`printed_part_color: false`, TODO 4.26 —
 *     the mapper never writes it; only finalizeImportMatch does), dropped
 *     where the match's landing draws the parts' colours (this pass judges
 *     it there again): a split card finalized with its halves unverified,
 *     then with them ticked, keeps the look ON as a first pass would;
 *   • an EXACT match that pass marked "not yet verified in <colour>"
 *     (withVerification's last step: the status, the reason and the mark
 *     are all it changes, and a static exact match has no reason), exact
 *     again — never a ticked frame still "not yet verified". A match whose
 *     "not yet verified" replaced a reason of its own (one still naming the
 *     frame it waits for, `onceVerified`; the prototype's or a double-faced
 *     body's longer words) can't be read back and is left as it is.
 * A patch the mapper wrote carries neither, so a first pass is unchanged.
 * What a first pass consumed or rewrote beyond these — a frame named once
 * verified taken, a fallback's kind or a Room's record — is not restored.
 * Pure.
 */
function withoutPreviousVerdicts<P extends { frame_match: FrameMatch; printed_part_color?: false }>(patch: P): P {
  const match = patch.frame_match;
  // (Only where this pass judges it again — the frame the match lands on
  // draws the parts' colours. A Prepare printing that fell back to the
  // creature on M15 keeps the verdict its first pass made on the Prepare
  // frame, as main does: nothing judges it on M15.)
  const rejudged = drawsPartColor(match.landOn ?? match.template);
  const { printed_part_color: _verdict, ...unjudged } = patch;
  void _verdict;
  const rest = rejudged ? unjudged : patch;
  // (A match that names another frame once verified is read back only
  // where it was EXACT on its stand-in — no `onceVerifiedMatch`: TODO 4.7's
  // tall walker, exact on m15pw until m15pwtall is verified. One that
  // carries it was nearest there and waits for that frame — "not yet
  // verified" is its own answer, never a downgraded exact.)
  const marked =
    match.unverified === true &&
    match.status === "nearest" &&
    (match.onceVerified === undefined || match.onceVerifiedMatch === undefined) &&
    match.reason !== null &&
    NOT_YET_VERIFIED_REASONS.has(match.reason);
  if (!marked) return rest as P;
  const { unverified: _mark, ...exact } = match;
  void _mark;
  return { ...(rest as P), frame_match: { ...exact, status: "exact", reason: null } };
}

/**
 * An import patch with its frame match finalized (withVerification, in the
 * patch's own colour) — what /api/scryfall/named returns. `frame_template`
 * follows the finalized match (`landOn ?? template`) when the match took
 * another frame, as the mapper wrote it from the static one; a patch
 * without a match, or a layout kind's (no frame_template), keeps its own.
 * Pure: returns a new patch.
 */
export function finalizeImportMatch<
  P extends {
    frame_match?: FrameMatch;
    frame_template?: FrameTemplate;
    color_identity?: readonly ColorIdentity[];
  } & Partial<
    Pick<ScryfallImportPatch, "kind" | "card_type" | "supertype" | "back_face" | "printed_dfc_icon" | "printed_first_part_color" | "printed_part_color" | "printed_plain_land_master" | "printed_dungeon_tone" | "rules_text" | "color_pair" | "printed_two_color" | "printed_room_fallback" | "printed_leveler_main" | "printed_prototype_main" | "printed_fuse_main">
  >,
>(input: P, allVerifiedKeys: ReadonlySet<string>): P {
  // A fuse printing already finalized (TODO 4.7's fuse: its record, below —
  // onto the dress or short of it) restarts from the static match it came
  // from — a second pass with another list lands it as a first pass would.
  const restarted = fuseMainPatch(input);
  if (!restarted.frame_match) return restarted;
  // A leveler printing that already landed short of the leveler frame (TODO
  // 4.5e: its record kept, the creature kind — the mapper writes the record
  // on the Leveler kind only) is final: a second pass — Bulk Customize and
  // Re-art finalize the import, then the remix finalizes it again — leaves
  // it as it is, whatever the list.
  if (restarted.printed_leveler_main && restarted.kind !== "leveler") return restarted;
  // …and so is a prototype printing that already landed short of the
  // Prototype frame (TODO 4.7: its record kept, main's creature kind — the
  // mapper writes the record on the Prototype kind only).
  if (restarted.printed_prototype_main && restarted.kind !== "prototype") return restarted;
  // Any other patch a previous pass finalized is judged again: its part
  // colour verdict dropped and a match it marked "not yet verified" exact
  // again (withoutPreviousVerdicts) — a no-op on the mapper's patch.
  const given = withoutPreviousVerdicts({ ...restarted, frame_match: restarted.frame_match });
  // An artifact reads a frame that dresses its colour as the artifact
  // master (Double Feature, TODO 5.9) as verified only once that master's
  // review (`c`) is ticked too — the save's gate (artifactMasterReviewKey).
  const verifiedKeys = verifiedKeysForType(allVerifiedKeys, { cardType: given.card_type, supertype: given.supertype });
  // Each part in its own colour (TODO 4.26, M1): where the frame draws it,
  // both parts' colours must be verified there — a split half's master, a
  // Prepare page's colour — or the card lands with the look OFF (its whole
  // colour, as before 4.26), never a save refused after the art. With the
  // look on, the landing is verified in the first part's own colour (M2:
  // the master it paints; the card's colour stays the whole card's).
  const partVerdict = partColourVerdict(
    given.frame_match.landOn ?? given.frame_match.template,
    given.color_identity,
    given.printed_first_part_color,
    given.back_face?.color_identity,
    verifiedKeys,
  );
  let patch: P & { frame_match: FrameMatch } =
    partVerdict.drawn && !partVerdict.ok
      ? { ...given, frame_match: given.frame_match, printed_part_color: false as const }
      : { ...given, frame_match: given.frame_match };
  const verify = (keys: ReadonlySet<string>) =>
    withVerification(
      patch.frame_match,
      // (…and a two-colour Expedition in its plain land master `c`, TODO 4.11.)
      pickFrameColorKey(
        partVerdict.drawn
          ? [...partVerdict.frameColors]
          : frameGateColors(
              patch.frame_match.landOn ?? patch.frame_match.template,
              { plainLandMaster: patch.printed_plain_land_master, dungeonTone: patch.printed_dungeon_tone },
              patch.color_identity,
            ),
      ),
      keys,
    );
  // A layout's SKIN drawn in each part's colour (the Modern Horizons 2
  // sketch aftermath, TODO 4.67 follow-up; the borderless Room, TODO 4.27)
  // is NAMED on its own ticks alone (an edge-to-edge skin's LOOK is judged
  // on the frame the import lands on, below), once verified, only where the
  // card can be saved on it with the look it LANDS with: both parts
  // verified on the skin (the look on, verified in the first part's
  // colour), else the card's whole colour there (the look off); short of
  // both, the landing it always had — judged, as before, on the layout
  // frame the match names, with the skin's ticks left out.
  const once = given.frame_match.onceVerified;
  const skin = once && once !== given.frame_match.template && getFrameProfile(once).partColorSeam ? once : null;
  let match: FrameMatch;
  if (skin && isFuseFrame(skin)) {
    // The fuse dress (TODO 4.7's fuse) is judged PART BY PART: the card
    // lands on it only with BOTH halves' colours verified there (the look
    // on, in the first half's colour), never in its whole colour with the
    // look off. A 2015 fuse printing is two colours, each half in its own,
    // so it never lands there on `fuse/m`; a 2003 gold // gold one (DGM
    // #123 Beck // Call…: each half's colour IS gold) does, nearest, once
    // `fuse/m` is ticked — the owner's "DGM lands nearest on the dress".
    // Short of it, the landing it always had, the match saying which half's
    // colour the dress still waits for. Either way the STATIC match is kept
    // beside it (`printed_fuse_main`): a second pass with another list
    // restarts from it (fuseMainPatch, above) and lands as a first pass
    // would, the part colour decided again — never the first pass's verdict
    // or its "not yet verified" carried onto the dress.
    const { printed_part_color: _stale, ...fresh } = given;
    void _stale;
    const onSkin = partColourVerdict(skin, given.color_identity, given.printed_first_part_color, given.back_face?.color_identity, verifiedKeys);
    if (onSkin.drawn && onSkin.ok) {
      // (A match a first pass already rewrote — no record to restart from —
      // drops its "not yet verified" before it is judged on the dress.)
      const staticMatch: FrameMatch = { ...given.frame_match };
      delete staticMatch.unverified;
      match = withVerification(staticMatch, pickFrameColorKey([...onSkin.frameColors]), verifiedKeys);
      patch = { ...(fresh as P), frame_match: given.frame_match, printed_fuse_main: given.frame_match };
    } else {
      const missing = partColourKeysMissing(skin, given.color_identity, given.printed_first_part_color, given.back_face?.color_identity, verifiedKeys);
      match = fuseDressWaits(verify(new Set([...verifiedKeys].filter((key) => !key.startsWith(`${skin}/`)))), skin, missing);
      patch = {
        ...(fresh as P),
        frame_match: given.frame_match,
        ...(partVerdict.drawn && !partVerdict.ok ? { printed_part_color: false as const } : {}),
        printed_fuse_main: given.frame_match,
      };
    }
  } else if (skin) {
    const onSkin = partColourVerdict(skin, given.color_identity, given.printed_first_part_color, given.back_face?.color_identity, verifiedKeys);
    // The look is judged on the frame the card LANDS on (TODO 4.27's Room
    // follow-ups, #932's owner question 1): the skin itself (the sketch
    // aftermath), or — an edge-to-edge skin, which lands where its stand-in
    // does (the borderless Room on the Room frame, 1.18: withVerification)
    // — that frame, judged above (partVerdict). (Judged on the dress, a
    // Room whose frame and dress were ticked in different colours landed on
    // `room` short of a door — the save refused the second door, and the
    // deck-remix prefill has no chooser — or with the look off where `room`
    // keeps it.) With the look on, the skin is named only where it keeps
    // both parts too (the chooser's rule, importPartColoursShortOn).
    const landing = artReachesCardEdge(getFrameProfile(skin)) ? partVerdict : onSkin;
    const lookOn = landing.drawn && landing.ok;
    const skinKey = pickFrameColorKey(lookOn ? [...onSkin.frameColors] : [...(given.color_identity ?? [])]);
    const onIt = !lookOn || onSkin.ok ? withVerification(given.frame_match, skinKey, verifiedKeys) : null;
    if (onIt?.template === skin) {
      match = onIt;
      patch = landing.drawn && !lookOn ? { ...given, frame_match: given.frame_match, printed_part_color: false as const } : { ...given, frame_match: given.frame_match };
    } else {
      // Short of the dress, the landing it always had — and where the dress
      // draws each part in its own colour and waits for ONE of them, the
      // words name the colour it waits for (a w | u Room ticked in white
      // waits for BLUE), never the first part's, as the fuse dress does.
      const short = verify(new Set([...verifiedKeys].filter((key) => !key.startsWith(`${skin}/`))));
      match =
        onSkin.drawn && !onSkin.ok
          ? fuseDressWaits(short, skin, partColourKeysMissing(skin, given.color_identity, given.printed_first_part_color, given.back_face?.color_identity, verifiedKeys))
          : short;
    }
  } else {
    match = verify(verifiedKeys);
  }
  // …or another landing (a borderless Vehicle onto the Vehicle frame).
  const moved =
    patch.frame_template !== undefined &&
    (match.template !== patch.frame_match.template || match.landOn !== patch.frame_match.landOn);
  const finalized: P = {
    ...patch,
    frame_match: match,
    ...(moved ? { frame_template: match.landOn ?? match.template } : {}),
  };
  // A walker with four printed rows or more that lands on a REGULAR walker
  // box — m15pw: a borderless, showcase, Double Feature or sketch
  // printing's bordered landing (1.18) — lands on its tall twin where that
  // is verified in its colour (TODO 4.7's tall walker, the #896 check R4),
  // as the plain printing does: every path that finalizes an import (the
  // creator, the AI deck remix, Bulk Customize, Re-art) agrees. Short of
  // it the regular box stands in, as before; a walker that prints the
  // two-colour frame (`printed_two_color`: its colour is gold, its pair
  // `color_pair`) keeps the pair dress m15pw draws (walkerTallAvailable).
  const walkerKind = patch.kind ?? (patch.card_type ? kindFromCard(patch.card_type as CardType, undefined) : null);
  const walkerLanding = finalized.frame_template ?? match.landOn ?? match.template;
  // (A printing EXACT on the regular box itself — a playtest card on main's
  // era landing, whose print sets four rows in the regular box — stays.)
  const exactOnLanding = match.status === "exact" && !match.landOn && match.template === walkerLanding;
  if (walkerKind === "planeswalker" && walkerLanding && !exactOnLanding) {
    const walkerKey = pickFrameColorKey(patch.color_identity ? [...patch.color_identity] : undefined);
    const twin = walkerRowsFrameWhere("planeswalker", walkerLanding, walkerRowCount({ rulesText: patch.rules_text ?? null }), (template) =>
      walkerTallAvailable(template, { colorKey: walkerKey, verifiedKeys, ...importedWalkerPair(patch) }),
    );
    if (twin !== walkerLanding && walkerRowTwinsOf(twin)?.tall === twin) {
      return {
        ...finalized,
        frame_template: twin,
        // (A match on the regular box itself — a showcase's nearest stand-in
        // — names the tall box as that stand-in; one that lands elsewhere —
        // the borderless frame's bordered landing — lands on the twin.)
        frame_match: match.template === twin ? match : !match.landOn && match.template === walkerLanding ? { ...match, template: twin } : { ...match, landOn: twin },
      };
    }
  }
  // Urza's Saga SCH #29 (TODO 4.42, 2026-11-30): a textless Saga that says
  // Land — the registry reads it as the land it prints, on the textless land
  // frame (`onceVerified`). The import is that land only once the frame is
  // verified in its colour; short of it, main's landing: the saga kind on
  // the saga frame, its chapters drawn.
  if (finalized.kind === "saga" && given.frame_match.onceVerified === "m15textlessland") {
    return textlessSagaLandLanding(finalized, match);
  }
  // A Prepare printing (TODO 4.27) is the Prepare kind only where the
  // Prepare frame is published in its colour: the kind wears that frame
  // alone (EXCLUSIVE_KINDS), so short of it the import chooser had nothing
  // to offer and the creator kept a kind no published frame dresses. There
  // the import is what it was before 4.27 — the creature kind on the
  // printing's own landing (M15, or the extended-art frame), the spell a
  // legacy back — and the match still names the Prepare frame, so the
  // chooser and the request log say what is missing.
  // An extended-art Prepare printing (TODO 4.27b) is exact on the
  // extended-art Prepare dress once THAT is verified in its colour; short of
  // it the import is what it was before 4.27b — the Prepare frame, nearest,
  // where it is verified (the match saying the dress isn't yet), else the
  // creature on the extended-art frame (below).
  const prepareKey = pickFrameColorKey(patch.color_identity);
  const prepareVerified = isFrameComboAvailable("prepare", prepareKey, verifiedKeys);
  const onExtendedDress = finalized.kind === "prepare" && match.template === "extendedartprepare";
  if (onExtendedDress && !isFrameComboAvailable("extendedartprepare", prepareKey, verifiedKeys)) {
    if (prepareVerified) return { ...finalized, frame_match: { ...match, status: "nearest", landOn: "prepare" } };
    // (Short of both, the extended-art frame the printing landed on before
    // 4.27b — the creature kind, the spell a legacy back.)
    const fallbackMatch: FrameMatch = { ...match, landOn: "extendedart" };
    return { ...finalized, kind: "creature", frame_template: "extendedart", frame_match: fallbackMatch };
  }
  if (finalized.kind === "prepare" && !onExtendedDress && !prepareVerified) {
    const landing: FrameTemplate = match.template === "prepare" ? "m15" : match.template;
    const fallbackMatch: FrameMatch = { ...match };
    if (landing === match.template) delete fallbackMatch.landOn;
    else fallbackMatch.landOn = landing;
    return { ...finalized, kind: "creature", frame_template: landing, frame_match: fallbackMatch };
  }
  // An Omen printing (TODO 4.27) is the Omen kind only where the Omen frame
  // is published in its colour — the kind wears that frame alone
  // (EXCLUSIVE_KINDS). Short of it the import is main's: the ADVENTURE kind
  // on the adventure frame, the Omen spell drawn as its storybook page (the
  // spell kept), and the match still names the Omen frame — the draconic
  // showcase's too (it lands on the Omen frame, nearest) — so the chooser
  // and the request log say what is missing.
  if (finalized.kind === "omen" && !isFrameComboAvailable("omen", prepareKey, verifiedKeys)) {
    const landing: FrameTemplate = match.template === "omen" || match.landOn === "omen" ? "adventure" : match.template;
    const fallbackMatch: FrameMatch = { ...match };
    if (landing === match.template) delete fallbackMatch.landOn;
    else fallbackMatch.landOn = landing;
    // The page in the spell's colour is judged on the frame the card LANDS
    // on, as main judged it (4.26, M1): the adventure's pages verified in
    // both colours keep the look on — never the Omen frame's verdict, which
    // is off wherever the Omen frame isn't verified (the reason it fell
    // back). So the fallback is main's import, the anatomy included.
    const landingVerdict = partColourVerdict(landing, given.color_identity, given.printed_first_part_color, given.back_face?.color_identity, verifiedKeys);
    const { printed_part_color: _omenVerdict, ...unjudged } = finalized;
    void _omenVerdict;
    const partColour = landingVerdict.drawn && !landingVerdict.ok ? false : given.printed_part_color;
    // (A layout kind keeps its frame_template as the patch had it — the
    // kind fixes the frame, as main's adventure import did.)
    return {
      ...unjudged,
      ...(partColour !== undefined ? { printed_part_color: partColour } : {}),
      kind: "adventure",
      ...(finalized.frame_template !== undefined ? { frame_template: landing } : {}),
      frame_match: fallbackMatch,
    } as P;
  }
  // A leveler (TODO 4.5e) is the Leveler kind only where the leveler frame
  // is published in its colour: the kind wears that frame alone
  // (EXCLUSIVE_KINDS). Short of it the import is main's landing (owner
  // decision 2a) — the creature on the frame main landed it on
  // (`printed_leveler_main`: m15, or modern for a 2003 printing), its text
  // Scryfall's, which the plain box prints as lines — and the match still
  // names the leveler frame, so the chooser and the request log say what is
  // missing. The record STAYS on the finalized patch (nothing saves it: the
  // creator and the remix read named fields), so a second pass with a
  // narrower list still lands a 2003 printing on modern, never m15 — and
  // one already landed short of the frame is left alone (above). (Every
  // remix finalizes the same way — remixFrameFor — so a leveler printing
  // remixes onto the frame where the import lands, PR 2.)
  if (finalized.kind === "leveler" && !isFrameComboAvailable("m15leveler", pickFrameColorKey(patch.color_identity), verifiedKeys)) {
    const landing: FrameTemplate = given.printed_leveler_main?.frame_template ?? "m15";
    return { ...finalized, kind: "creature", frame_template: landing, frame_match: { ...match, landOn: landing } };
  }
  // A prototype (TODO 4.7) is the Prototype kind only where the Prototype
  // frame is published in its band's colour (the card's): the kind wears
  // that frame alone (EXCLUSIVE_KINDS). Short of it the import LANDS as
  // main's did — the colourless creature on the artifact frame (the
  // extended-art one for a booster-fun printing), its text Scryfall's,
  // which the plain box prints as lines: main's patch, finalized as main
  // finalized it (prototypeMainPatch) — and the match still names the
  // Prototype frame, judged in the band's colour (not yet verified there),
  // `landOn` main's frame, as the leveler's does: the chooser, the printings
  // grid and the request log say what is missing (#863 round 2). The record
  // stays on the patch either way (nothing saves it): a second pass leaves a
  // patch that already fell back as it is (above), and every remix of the
  // printing finalizes the same way — onto the Prototype frame where it is
  // verified in the band's colour (the frame's AI PR), main's landing short
  // of it.
  if (finalized.kind === "prototype" && given.printed_prototype_main && !isFrameComboAvailable("prototype", pickFrameColorKey(patch.color_identity), verifiedKeys)) {
    const landed = finalizeImportMatch(prototypeMainPatch(given), allVerifiedKeys);
    const landing = landed.frame_template ?? landed.frame_match?.landOn ?? landed.frame_match?.template;
    // (An extended-art printing's NEAREST answer — the Prototype frame has
    // no extended-art dress yet — is "not yet verified" too where that frame
    // isn't verified in the colour: the request log files it under what to
    // VERIFY, the missing dress still said; "missing" only once the frame is
    // verified, #863 round 3.)
    const named =
      match.status === "nearest" && match.unverified !== true
        ? { ...match, unverified: true as const, reason: `not yet verified in ${colorWord(pickFrameColorKey(patch.color_identity))}; ${match.reason}` }
        : match;
    return {
      ...landed,
      printed_prototype_main: given.printed_prototype_main,
      frame_match: landing ? { ...named, landOn: landing } : named,
    };
  }
  // A Room (TODO 4.27) is the Room kind only where the Room frame is
  // published in its colour — its first door's (the master it paints; the
  // card's colour is both doors', M2). The kind wears that frame alone
  // (EXCLUSIVE_KINDS), so short of it the import is EXACTLY what it was
  // before 4.27: main's patch, finalized as main finalized it
  // (roomMainPatch — never the Room kind again, so this runs once).
  if (finalized.kind === "room") {
    const roomKey = pickFrameColorKey(partVerdict.drawn ? [...partVerdict.frameColors] : [...(finalized.color_identity ?? [])]);
    if (!isFrameComboAvailable("room", roomKey, verifiedKeys)) {
      const mainPatch = roomMainPatch(given);
      if (mainPatch) return finalizeImportMatch(mainPatch, allVerifiedKeys);
      // (A Room patch the mapper did not write: the enchantment on M15.)
      return { ...finalized, kind: "enchantment", frame_template: "m15", frame_match: { ...match, landOn: "m15" } };
    }
    return roomFrameLanding(finalized);
  }
  // A double-faced landing (TODO 5.4) is verified on BOTH faces: the front
  // body in the front's colour (withVerification, above) and the back body
  // in the back's (dfcImportLanding). Short of either, the import lands as
  // it did before 5.4 — the front's standard kind and frame, the back as a
  // legacy back (withoutDfcLanding) — and the match says so: the registry's
  // exact answer becomes "not yet verified" on the body (the request log's
  // "Not yet verified" cause, D1), a nearest one keeps its own reason; both
  // land on the standard (`landOn`).
  // A double-sided token (TODO 5.5 (c)): both faces only once both faces'
  // tokens are verified, each in its colour — else the front alone, as the
  // import was before (lib/scryfall/dfc-import.ts tokenPairImportLanding).
  if (isTokenPairImportPatch(finalized)) return tokenPairImportLanding(finalized, verifiedKeys);
  if (isDfcImportPatch(finalized)) {
    let landing = dfcImportLanding(finalized, verifiedKeys);
    // A dark borderless printing (TODO 5.7) on the borderless bodies: short
    // of either combo it lands on the BORDERED bodies — where it landed
    // before 5.7 — when those are verified, the match saying the borderless
    // frame is the one not yet verified.
    const bordered = withBorderedDfcBodies(finalized);
    if (!landing.ok && bordered !== finalized) {
      const borderlessLanding = landing;
      landing = dfcImportLanding(bordered, verifiedKeys);
      if (landing.ok) {
        const unverified = match.status === "exact" || match.unverified === true;
        const downgraded: FrameMatch = {
          ...match,
          // (An unsupported or nearest answer keeps its own status and reason.)
          status: match.status === "exact" ? "nearest" : match.status,
          ...(bordered.frame_template ? { landOn: bordered.frame_template } : {}),
          ...(unverified
            ? {
                reason: `the borderless double-faced frame isn't verified in ${colorWord(borderlessLanding.colorKey ?? "c")} yet`,
                unverified: true as const,
              }
            : {}),
        };
        return { ...bordered, frame_match: downgraded } as P;
      }
    }
    // The Ixalan parchment land back (TODO 5.8) waiting for its tick in the
    // back's colour: the import lands where it did before the body existed —
    // the plain land back, colourless (withPlainLandBack) — and the match
    // names THAT body: its own signature, "Not yet verified", 5.8. Short of
    // the front (or of the plain land back), the legacy fallback below, as
    // before.
    if (!landing.ok && landing.reason === "back-unverified" && landing.template === IXALAN_LAND_BACK_BODY) {
      const parchmentLanding = landing;
      const plain = withPlainLandBack(finalized);
      landing = dfcImportLanding(plain, verifiedKeys);
      if (landing.ok) {
        const named = match.signature === IXALAN_LAND_BACK_SIGNATURE || match.signature.startsWith(`${IXALAN_LAND_BACK_SIGNATURE}+`);
        const pending: FrameMatch = named
          ? {
              ...match,
              signature: IXALAN_LAND_BACK_SIGNATURE,
              status: "nearest",
              reason: `the back face's Ixalan parchment frame isn't verified in ${colorWord(parchmentLanding.colorKey ?? "c")} yet`,
              unverified: true as const,
              blockedBy: "5.8",
            }
          : match;
        if (named) delete pending.gaps;
        return { ...plain, frame_match: pending } as P;
      }
    }
    if (!landing.ok) {
      const fallback = withoutDfcLanding(finalized);
      // A battle (TODO 5.5) keeps its frame either way: short of its front
      // (the battle frame unverified in the colour) the import is exactly
      // what it was before 5.5 — the front's own verification above, a
      // legacy back; short of its back, the same legacy back and the match
      // says why (nearest, the back's colour named).
      if (finalized.kind === "battle") {
        if (landing.reason !== "back-unverified") return { ...fallback, frame_match: match } as P;
        return {
          ...fallback,
          frame_match: {
            ...match,
            status: "nearest",
            ...(match.status === "exact" || match.unverified === true
              ? { reason: `the back face's frame isn't verified in ${colorWord(landing.colorKey ?? "c")} yet`, unverified: true as const }
              : {}),
          },
        } as P;
      }
      const unverifiedBack =
        landing.reason === "back-unverified" && (match.status === "exact" || match.unverified === true);
      // The see-through `c` (TODO 5.11a: STX #6 Wandering Archaic) waits for
      // its own tick on either face: said so, by face.
      if (landing.seeThrough && (match.status === "exact" || match.unverified === true)) {
        return {
          ...fallback,
          frame_match: {
            ...match,
            status: "nearest",
            ...(fallback.frame_template ? { landOn: fallback.frame_template } : {}),
            reason: `the ${landing.reason === "front-unverified" ? "front" : "back"} face's see-through colourless frame isn't verified yet`,
            unverified: true as const,
          },
        } as P;
      }
      // The saga creature back (TODO 4.5d part B: FIN's summons) waiting
      // for its tick: the match names THAT body — its own signature, "Not
      // yet verified", 4.5d — whatever the registry's answer once both faces
      // land would say (every FIN printing also wears the Universes Beyond
      // dress, the first gap there; a gap of a body nothing draws yet is no
      // reason). The import lands where it did before the body existed.
      if (
        landing.reason === "back-unverified" &&
        landing.template === SAGA_CREATURE_BACK_BODY &&
        (match.signature === SAGA_CREATURE_BACK_SIGNATURE || match.signature.startsWith(`${SAGA_CREATURE_BACK_SIGNATURE}+`))
      ) {
        const pending: FrameMatch = {
          ...match,
          signature: SAGA_CREATURE_BACK_SIGNATURE,
          status: "nearest",
          ...(fallback.frame_template ? { landOn: fallback.frame_template } : {}),
          reason: `the back face's saga creature frame isn't verified in ${colorWord(landing.colorKey ?? "c")} yet`,
          unverified: true as const,
          blockedBy: "4.5d",
        };
        delete pending.gaps;
        return { ...fallback, frame_match: pending } as P;
      }
      const downgraded: FrameMatch = {
        ...match,
        status: "nearest",
        // (A transforming Saga — TODO 5.5 (b) — lands on the one-faced saga
        // frame, which its kind names: the patch names no frame.)
        ...(fallback.frame_template
          ? { landOn: fallback.frame_template }
          : finalized.kind === "saga"
            ? { landOn: "saga" as const }
            : {}),
        ...(unverifiedBack
          ? {
              reason: `the back face's frame isn't verified in ${colorWord(landing.colorKey ?? "c")} yet`,
              unverified: true as const,
            }
          : {}),
      };
      return { ...fallback, frame_match: downgraded } as P;
    }
  }
  return finalized;
}

/** The AI deck remix's step error when no frame is published in the card's
 *  colour (TODO 1.22) — said plainly instead of the save's frame gate. */
export const REMIX_FRAME_UNAVAILABLE = "No published frame for this card's colour yet.";

/** …and a dungeon's, in its stone's words (TODO 4.86 PR 3): the dungeon
 *  frame isn't published in the printing's stone — or, where PipGlyph
 *  doesn't know the printed stone (`tone` undefined), in the default stone
 *  the remix would use, said as that and never as the printed one. */
export function remixDungeonStoneUnavailable(tone: DungeonTone | undefined): string {
  return tone
    ? `The dungeon frame isn't published in ${DUNGEON_TONE_LABELS[tone]} yet.`
    : `This dungeon's printed stone is unknown, and ${DUNGEON_TONE_LABELS[DEFAULT_DUNGEON_TONE]}, the one it would use, isn't published yet.`;
}

/**
 * Why a remix of a DUNGEON printing can't be planned at all (TODO 4.86 PR
 * 3), whatever is verified — null when it can: a printing the registry
 * calls unsupported (Baldur's Gate Wilderness, `dungeon/unmapped`), or one
 * whose rooms make no map the card draws (the save's dungeonTextError —
 * the same check, on the same text the remix saves — said as a FACT,
 * dungeonProblemFact: a skip line has nothing to write in). The remix landing's
 * own rule (remixFrameFor), so the AI deck remix and Bulk Customize plan
 * nothing — no credit, no picture — that the save would refuse after.
 * Null for any other card.
 */
export function dungeonRemixRefusal(
  patch: Pick<ScryfallImportPatch, "kind" | "card_type" | "frame_match" | "rules_text">,
): string | null {
  if (patch.kind !== "dungeon" && patch.card_type !== "dungeon") return null;
  if (patch.frame_match?.status === "unsupported") {
    return patch.frame_match.reason
      ? `PipGlyph can't remix this dungeon: ${patch.frame_match.reason}.`
      : "PipGlyph can't remix this dungeon.";
  }
  const problem = dungeonProblems(patch.rules_text)[0];
  return problem ? `PipGlyph can't draw this dungeon's map: ${dungeonProblemFact(problem)}.` : null;
}

export type RemixFrame =
  | {
      ok: true;
      template: FrameTemplate;
      /** Undefined only when the printing has no card type PipGlyph models
       *  (the mapper found no kind either) — never invented. */
      card_type: CardType | undefined;
    }
  | { ok: false; error: string };

/**
 * Where an AI deck remix of a Scryfall printing lands (TODO 1.22) — the
 * creator import's rules, without a form: the remix saves the mechanics of a
 * real printing on a new card, so it must pass the same published-frame gate
 * the save checks (frameGateError), in the card's own colour, which it never
 * changes.
 *   • A layout kind (saga, adventure, split, aftermath, flip) lands on its
 *     layout template with the printed card type the template can draw
 *     (importedCardTypeForKind, TODO 1.21). When that template isn't
 *     published in the colour, the card prints on its card type's standard
 *     frame, as the creator import does — a remixed Bonecrusher Giant is a
 *     creature on M15 while the adventure frame is unpublished.
 *   • A standard kind resolves like the creator import (resolveImportFrame):
 *     the printing's frame, its era's standard, M15's artifact frame for an
 *     Artifact Creature, the kind's M15 standard, then any published frame
 *     of the kind in the colour. Juggernaut LEA #255 lands on agclassic where
 *     it is verified and on m15artifact otherwise; Seat of the Synod MRD
 *     #283 and Command Tower C13 #281 on modernland, else m15land.
 *   • Nothing published in the colour → { ok: false } with
 *     REMIX_FRAME_UNAVAILABLE (a colour switch counts: the remix never
 *     recolours a card).
 * Pure, so the remix step's frame choice is the tested path. The remix
 * doesn't log a frame request (TODO 1.6) — a follow-up.
 */
export function remixFrameFor(
  patch: Pick<
    ScryfallImportPatch,
    | "kind"
    | "frame_template"
    | "frame_match"
    | "card_type"
    | "supertype"
    | "color_identity"
    | "back_face"
    | "printed_dfc_icon"
    | "printed_first_part_color"
    | "printed_part_color"
    | "printed_plain_land_master"
    | "printed_dungeon_tone"
    | "printed_leveler_main"
    | "printed_prototype_main"
    | "rules_text"
  >,
  verifiedKeys: ReadonlySet<string>,
  options: {
    /** The remix is one-faced whatever the printing (the step's plan
     *  reserved one credit): a double-faced landing is never taken. */
    singleFace?: boolean;
  } = {},
): RemixFrame {
  // (A leveler printing, TODO 4.5e: the Leveler kind on the leveler frame
  // where the finalize below keeps it — verified in the card's colour — its
  // Scryfall text in the frame's shape; else main's landing, as the
  // import's. PR 2.)
  // (A mutate printing, TODO 4.7's mutate — its AI PR, owner Q14 (a) —
  // lands where its import lands: `mutate/2015` exact on the mutate frame
  // once verified in its colour, M15 short of it; the step holds the
  // renamed text to its Mutate line, sameMutateShape.)
  // (A prototype printing, TODO 4.7: the Prototype kind on the Prototype
  // frame where the finalize below keeps it — verified in the band's colour
  // — its Scryfall text in the frame's shape; else main's landing, as the
  // import's. The frame's AI PR.)
  // The mapper's landing is STATIC; the import finalizes it against the
  // verified combos (finalizeImportMatch — what /api/scryfall/named hands
  // the creator), and so does the remix, through that one function: a
  // Vehicle on `m15vehicle` once it is verified in the card's colour
  // (`onceVerified`, TODO 4.5c), a borderless or extended-art one landing
  // there (`landOnOnceVerified`), an M20+ token on its full-art design
  // (4.48), a 2003 textless promo on the textless frame (A9) — and the
  // stand-in while it isn't. It used to read the static landing, so a
  // remixed Smuggler's Copter kept the silver artifact frame after all
  // seven colours of the Vehicle frame were ticked. A patch without a
  // match (an older caller, a test fixture) passes through untouched.
  // (An artifact on a frame that dresses its colour as the artifact master
  // needs that master's review too, TODO 5.9 — the save's gate.)
  // (A Class or Case printing — TODO 4.5e PR 4, owner Q14 (a) — lands
  // where its import lands: `class/2015` / `case/2015` and the textured
  // looks' rules once verified in its colour, M15 short of it; the step
  // holds the renamed text to its structure, sameClassCaseShape.)
  // (A fuse printing — TODO 4.7's fuse, owner Q14 (a) — lands where its
  // import lands since the dress's AI PR: on the dress where BOTH halves'
  // colours are verified there, from the static match (fuseMainPatch, which
  // finalizeImportMatch restarts from), else main's landing; the step holds
  // the renamed halves to their Fuse lines, sameFuseShape.) (The Prototype
  // frames, TODO 4.7, and the mutate frame since its AI PR — mutate above —
  // land where the import lands too.)
  patch = fuseMainPatch(patch);
  verifiedKeys = verifiedKeysForType(verifiedKeys, { cardType: patch.card_type, supertype: patch.supertype });
  patch = finalizeImportMatch(patch, verifiedKeys);
  // A dungeon whose map the card can't draw is refused before any landing
  // (TODO 4.86 PR 3, dungeonRemixRefusal): never planned, never painted.
  const dungeonRefusal = dungeonRemixRefusal(patch);
  if (dungeonRefusal) return { ok: false, error: dungeonRefusal };
  // A printing with no modelled card type (the mapper found neither) keeps
  // none; its frame resolves as a creature's, which is the default frame.
  const known = Boolean(patch.kind || patch.card_type);
  let kind = patch.kind ?? kindFromCard(patch.card_type, undefined);
  let standardPatch: typeof patch = patch;
  // A double-faced printing (TODO 5.4) lands on its front body when BOTH
  // bodies are verified (dfcImportLanding — the back's body in the back's
  // colour too, or the save's gate would refuse it after the art); else it
  // lands as it did before 5.4: the front's standard kind, one-faced. (A
  // transforming Saga — TODO 5.5 (b) — the same on the double-faced saga
  // front, else the one-faced saga frame: the Saga kind either way.)
  if (dfcLayoutForKind(kind) || (kind === "saga" && isDfcImportPatch(patch))) {
    const landing = options.singleFace ? null : dfcImportLanding(patch, verifiedKeys);
    if (landing?.ok) {
      return { ok: true, template: landing.frontBody, card_type: importedCardTypeForKind(kind, patch.card_type) };
    }
    standardPatch = withoutDfcLanding(patch);
    kind = standardPatch.kind ?? kindFromCard(patch.card_type, undefined);
  }
  const cardType = importedCardTypeForKind(kind, patch.card_type);
  const savedType = known ? cardType : undefined;
  const colors: readonly ColorIdentity[] = patch.color_identity ?? ["colorless"];
  // A saga creature (TODO 4.5d) lands where its import does: the saga
  // creature body once the finalized match names it (`saga/creature/2015`,
  // verified in the card's colour), else the kind's saga frame.
  // (A layout template's skin the finalized match names — the extended-art
  // Prepare dress, TODO 4.27b — is the landing, as the import's.)
  const importLanding = patch.frame_match ? (patch.frame_match.landOn ?? patch.frame_match.template) : undefined;
  const kindLayout = KIND_DEFS[kind].layoutTemplates?.[0];
  const matched = patch.frame_match && !patch.frame_match.reject ? (patch.frame_match.landOn ?? patch.frame_match.template) : undefined;
  const layoutTemplate =
    kind === "saga" && importLanding === "sagacreature"
      ? importLanding
      : kindLayout && matched && (TEMPLATE_SKIN_VARIANTS[kindLayout] ?? []).includes(matched)
        ? matched
        : kindLayout;

  if (layoutTemplate) {
    // (A split / aftermath card with each part in its own colour, TODO
    // 4.26: verified in its first part's — partColourVerdict, as the
    // import; else its whole colour, the look off.)
    const part = partColourVerdict(layoutTemplate, colors, patch.printed_first_part_color, patch.back_face?.color_identity, verifiedKeys);
    const colorKey = pickFrameColorKey([...(part.drawn ? part.frameColors : colors)]);
    if (isFrameComboAvailable(layoutTemplate, colorKey, verifiedKeys)) {
      return { ok: true, template: layoutTemplate, card_type: savedType };
    }
  }

  // A standard kind, or a layout kind whose template isn't published in the
  // colour: the card type's frames, from the printing's own (a layout kind
  // has none) down to the M15 standard.
  const standardKind = layoutTemplate ? kindFromCard(cardType, undefined) : kind;
  // (A two-colour Expedition is gated per frame, as the import is: its
  // plain land master `c` on the Expedition frames, its gold anywhere else
  // — importFrameColorKey, TODO 4.11. A dungeon — the dungeon kind has no
  // layout template, so it resolves here — is gated in its PRINTING's
  // stone, TODO 4.86 PR 3: the tone its mechanics carry and its save is
  // judged in, never stone's `c` for a Slate or Moss printing.)
  const { resolution } = resolveImportFrame({
    patch: {
      frame_template: layoutTemplate ? undefined : standardPatch.frame_template,
      card_type: cardType,
      supertype: patch.supertype,
      color_identity: colors,
      printed_plain_land_master: patch.printed_plain_land_master,
      printed_dungeon_tone: patch.printed_dungeon_tone,
    },
    kind: standardKind,
    current: {
      template: standardFrameFor("m15", cardType) ?? DEFAULT_FRAME_TEMPLATE,
      cardType,
      colors,
    },
    verifiedKeys,
  });
  // Only a landing in the card's OWN colour saves: when nothing of the kind
  // is published in it, the resolver's last resort is a candidate frame in
  // another colour — reported as "frame-switched" too, but with that other
  // colour's key — and the save's frame gate would refuse it after the art
  // was already paid for.
  // (The card's own colour ON THAT FRAME: a two-colour Expedition's `c` on
  // an Expedition frame, its gold on m15land.)
  if (
    (resolution.status === "exact" || resolution.status === "frame-switched") &&
    resolution.colorKey ===
      importFrameColorKey(resolution.template, {
        color_identity: colors,
        printed_plain_land_master: patch.printed_plain_land_master,
        printed_dungeon_tone: patch.printed_dungeon_tone,
      })
  ) {
    return { ok: true, template: resolution.template, card_type: savedType };
  }
  // (A dungeon's "colour" is its stone: said in the stone's words.)
  return {
    ok: false,
    error: kind === "dungeon" ? remixDungeonStoneUnavailable(patch.printed_dungeon_tone) : REMIX_FRAME_UNAVAILABLE,
  };
}

/** Where a card on a basic-only frame (the full-art basic land) goes when it
 *  stops being one basic land — Land type → Nonbasic, or a rename that
 *  clears the basic seed: the land frame that frame is a variation of, in
 *  the card's colour (else any other published land frame in that colour).
 *  Null when the template isn't basic-only, or nothing is published in that
 *  colour — the chip's disabled reason and the server's refusal then say
 *  why. The caller announces the switch (TODO 0.26: no silent swaps). */
export function basicOnlyFrameFallback(
  template: FrameTemplate,
  colorKey: FrameColorKey,
  verifiedKeys: ReadonlySet<string>,
): FrameTemplate | null {
  if (!templateIsBasicOnly(template)) return null;
  const resolution = resolvePublishedFrame({
    kind: "land",
    candidates: [baseFrameFor("land", template)],
    colorKey,
    verifiedKeys,
    prefer: "frame",
  });
  // Never recolour the card for this: a colour switch or nothing published
  // leaves the frame where it is.
  return resolution.status === "exact" || resolution.status === "frame-switched"
    ? resolution.template
    : null;
}

/** A frame's label with its frame set in front: "Tarkir: Dragonstorm —
 *  Draconic". Template labels are usually set-relative, so the set is
 *  prepended. A label that already names its set, such as "Dragon Wing
 *  (Multiverse Legends)", is returned unchanged so the set isn't printed
 *  twice. Used by the showcase chips and the Variations summary. */
export function setQualifiedFrameLabel(template: FrameTemplate, separator = " — "): string {
  const label = FRAME_TEMPLATE_LABELS[template];
  // An M15 treatment (extended art, the full-art basics, the textless
  // frames) is no set's frame: its label stands alone ("Full Art — Textless"
  // named a set that never was).
  if (isM15Treatment(template)) return label;
  const setLabel = FRAME_SET_LABELS[FRAME_TEMPLATE_SET[template]];
  return label.includes(setLabel) ? label : `${setLabel}${separator}${label}`;
}

/** A frame's label inside its era group (the admin frame checklist): a
 *  showcase frame names its set ("Zendikar Rising — Hedron"), since the
 *  showcase era mixes many sets; a border-era frame keeps its set-relative
 *  label ("Snow"). */
export function eraGroupFrameLabel(template: FrameTemplate): string {
  return FRAME_SET_ERA[FRAME_TEMPLATE_SET[template]] === "showcase"
    ? setQualifiedFrameLabel(template)
    : FRAME_TEMPLATE_LABELS[template];
}

/** Toast/error copy for a frame: "M15 (2015) Snow", "The Lord of the Rings
 *  Ring". Template labels are set-relative, so the era/set is prepended. */
export function describeFrame(template: FrameTemplate): string {
  const set = FRAME_TEMPLATE_SET[template];
  if (FRAME_SET_ERA[set] === "showcase") return setQualifiedFrameLabel(template, " ");
  return `${FRAME_ERA_LABELS[FRAME_SET_ERA[set]]} ${FRAME_TEMPLATE_LABELS[template]}`;
}
