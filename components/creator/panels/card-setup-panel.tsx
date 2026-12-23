"use client";

// Card setup — the compact first step: card TYPE (one combined list — the
// structural layouts sit alongside creature/instant/…; users just pick
// "Saga" without needing to know it's structurally different), the FRAME
// across every era + showcase, and the frame's COLOR. Each choice lives in
// its own collapsible with the current value in the summary, so the step
// reads at a glance and the defaults (Creature / M15 standard / colorless)
// let a user skip straight past it.
//
// Color still comes after the frame on purpose: geometry is per-template
// (lib/cards/profile-override.ts), so color is a pure PNG swap and can
// never move an element. And there's no fallback logic anywhere here —
// framesForKind() simply doesn't include an era that can't frame the kind.

import { useMemo } from "react";
import { frameGateColors } from "@/lib/cards/part-color";
import { Controller, useFormContext, useFormState, useWatch } from "react-hook-form";
import { Replace } from "lucide-react";
import { toast } from "sonner";
import { ChipGroup, type ChipOption } from "@/components/ui/chip-group";
import {
  LandModeChips,
  landModeLabel,
  type LandMode,
} from "@/components/creator/panels/land-mode-panel";
import { SetupSection } from "@/components/creator/panels/setup-section";
import { useBorrowedWordSeedsOwner, useProvidedBorrowedWordSeeds } from "@/components/creator/borrowed-words";
import { ColorSection } from "@/components/creator/panels/color-section";
import {
  DfcFaceTypeSection,
  DfcIconFamilySection,
} from "@/components/creator/panels/dfc-setup-sections";
import {
  colorIdentityForKey,
  colorWord,
  pickFrameColorKey,
  type FrameTypeInfo,
} from "@/components/cards/frame-layer";
import {
  describeFrame,
  resolvePublishedFrame,
  setQualifiedFrameLabel,
} from "@/lib/creator/frame-resolve";
import {
  FrameThumb,
  SoonBadge,
} from "@/components/creator/frame-pickers";
import {
  BASIC_ONLY_FRAME_REASON,
  KIND_DEFS,
  baseFrameFor,
  borrowedTypeWord,
  dfcLayoutForKind,
  framesForKind,
  isSingleBasicLand,
  kindHasAvailableFrame,
  hasRowDress,
  isRowDress,
  isTextBoxDress,
  isTokenHeightDress,
  isTypeWordDress,
  rowDressBaseFor,
  skinVariantsFor,
  subtypeDressHint,
  subtypeDressOf,
  subtypeDressReason,
  subtypeFrameFits,
  colorlessFrameFits,
  colorlessFrameReason,
  enchantmentDressReason,
  enchantmentFrameFits,
  isEnchantmentDress,
  sagaCreatureDressReason,
  sagaCreatureFrameFits,
  classCaseFrameFits,
  classCaseFrameReason,
  templateIsBasicOnly,
  TOKEN_PICKER_WORDS,
  toggleTokenWord,
  tokenFrameFor,
  walkerRowCount,
  walkerRowsFrameWhere,
  walkerTallStandIn,
  walkerRowsFrameFor,
  TALL_WALKER_MIN_ROWS,
  tokenPickerWordsOf,
  typeLineHasWord,
  typeWordBaseFor,
  typeWordFrameFor,
  withTypeWord,
  type TokenPickerWord,
  type CardKind,
  type FrameChoice,
  type FrameColorKey,
} from "@/lib/creator/card-kinds";
// The emblem (TODO 6.23): a choice inside the token kind, not a kind chip.
import { KIND_PICKER_KINDS, kindPickerChip } from "@/lib/creator/card-kinds";
import { EmblemChoice } from "@/components/creator/panels/emblem-choice";
// The dungeon's stone (TODO 4.86): in place of the colours.
import { DungeonToneSection } from "@/components/creator/panels/dungeon-tone";
import { isFrameComboAvailable, verifiedKeysForType } from "@/lib/cards/frame-availability";
import { walkerBackColorKeyOf } from "@/lib/creator/walker-front-pair";
import { walkerTallAvailable } from "@/lib/creator/walker-tall";
import {
  COMING_SOON_ERAS,
  DEFAULT_FRAME_TEMPLATE,
  FRAME_ERA_HINTS,
  FRAME_ERA_LABELS,
  FRAME_ERA_VALUES,
  FRAME_TEMPLATE_LABELS,
  type CardType,
  type ColorIdentity,
  type FrameEra,
  type FrameTemplate,
} from "@/types/card";
import { eraForTemplate, isM15Treatment } from "@/lib/creator/frame-picker";
import { normalizeFrameTemplate, typeLineWords } from "@/lib/cards/card-display";
import { parseSubtypes } from "@/lib/creator/card-fields";
import { tokenFrameText } from "@/lib/creator/token-frame-auto";
import { archTallStandIn, isArchTallTokenTemplate, m20TokenHeightOf } from "@/lib/cards/token-height";
import type { FormValues } from "@/lib/creator/form-types";
import {
  frameAnatomyOf,
  pairColorIdentity,
  twoColorPairOf,
} from "@/lib/cards/anatomy";
import {
  frameSubstitutionLabel,
  type FrameSubstitution,
} from "@/lib/creator/import-frame-choice";
import { dfcLookOf } from "@/lib/cards/dfc";
import {
  LegendaryVariationChip,
  useLegendaryVariation,
} from "@/components/creator/panels/legendary-variation";
import { dfcColorlessRefusal } from "@/lib/cards/dfc-gate";

const KIND_HINTS: Partial<Record<CardKind, string>> = {
  saga: "Chapter rail (I–IV)",
  adventure: "Creature + inline adventure spell",
  prepare: "Creature + the spell it prepares",
  omen: "Creature + the Omen spell on its page",
  split: "Two side-by-side spells",
  aftermath: "Top half now, sideways half later",
  room: "Two doors, one picture",
  flip: "Top and upside-down halves",
  // The double-faced kinds (TODO 5.2): two printed faces, one card.
  transform: "Two faces: the front transforms into its back",
  mdfc: "Two faces: cast either side",
};

type CardSetupPanelProps = {
  /** The derived current kind (kindFromCard). */
  kind: CardKind;
  /** Live color identity — tints every thumbnail to what the user will get. */
  colorIdentity: ColorIdentity[];
  /** Verified (template/color) combo keys from frame_reviews. */
  verifiedFrameKeys?: string[];
  /** A Scryfall import landed on a frame that isn't the printing's own (TODO
   *  1.5): the "Frame substituted (imported …)" chip shows while the card
   *  still sits on that frame. Session-only, never saved. */
  frameSubstitution?: FrameSubstitution | null;
  /** The user picked a frame tile (the orchestrator clears the chip) —
   *  `variation` when it was a chip of the Variations section, a choice
   *  that sticks (the token's text box, TODO 4.49 (b)). */
  onFramePick?: (pick: { variation: boolean }) => void;
  /** Kind selection routes through the orchestrator's planKindChange so a
   *  change can remap the frame in-era or ask — never silently. */
  onKindSelect: (next: CardKind) => void;
  /** Fires AFTER a color-identity change lands in the form — the orchestrator
   *  uses it to keep a pristine basic-land name/subtype in step with the
   *  color. */
  onColorIdentityChange?: (next: ColorIdentity[]) => void;
  /** The user picked a two-colour pair by hand (the "Two colours" row):
   *  the orchestrator stops re-filling it from the cost. */
  onPairTouched?: () => void;
  /** The maker picked a colour BY HAND on the colour chips (never the
   *  colour a frame pick switched by itself): a new prototype's colour
   *  stops following its cost (TODO 4.7, #863 round 3). */
  onColorPicked?: () => void;
  /** A NEW token still on the default switch's pick (TODO 4.48, owner
   *  decision 1): the frame it would wear in each colour
   *  (lib/creator/token-frame-auto.ts defaultTokenFrameIn; null = none is
   *  verified there). Its colour tiles show that frame and offer every
   *  colour it is verified in, and a pick moves it there (the
   *  orchestrator's onColorIdentityChange). Absent: each tile shows the
   *  card's own frame, offered where that is verified. */
  colorFrameFor?: (colorKey: string) => FrameTemplate | null;
  /** Another face that wears the front's colour (a two-faced saga's back
   *  with no colour of its own, TODO 3b.39): the body it would wear in the
   *  picked colours — a colour that body isn't verified in is off, as the
   *  back's save gate refuses it. Absent / null: none. */
  colorOtherFaceFor?: (colors: readonly ColorIdentity[]) => FrameTemplate | null;
  /** Why a colour is off for a reason the frames' verification doesn't say
   *  (a card whose front is a planeswalker body: its walker back must save
   *  in the colour too — #907's follow-up, walkerColourBlocker), in the
   *  chip's words; absent / null: none. */
  colorRefusalFor?: (colorKey: string) => string | null;
  /** Why Colorless is off for a reason the panel can't see (a two-faced
   *  saga whose back takes the front's colour, TODO 3b.39) — wins over the
   *  panel's own; absent / null: the panel's. */
  colorlessRefusal?: string | null;
  /** Lands only: Basic (big symbol, no text) vs Nonbasic (rules text) —
   *  rendered as the Land kind's first Variation. */
  landMode?: LandMode;
  /** Why "Basic" is unavailable right now (multicolor frame), else null. */
  landBasicDisabledReason?: string | null;
  onLandModeChange?: (next: LandMode) => void;
  /** A double-faced card's FRONT face type (TODO 5.2): routes through the
   *  orchestrator, which writes the type, moves the card onto the body for
   *  it (the land front for a land) and keeps the colour verified. */
  onDfcFaceTypePick?: (next: CardType) => void;
  /** Face tabs (TODO 5.14): while the Back face tab is selected, the back's
   *  own type and colour sections stand where the front's "Front face" row
   *  and the Color section are — the card type, the icons, the frame and
   *  its variations are the card's (shared) and stay. Absent on every card
   *  without the switch and on the Front face tab. */
  backFace?: { type: React.ReactNode; color: React.ReactNode } | null;
  /** A NEW battle's or saga's faces switch (TODO 5.5: a battle's back is
   *  optional, a saga picks its double-faced front — with its icon family),
   *  under the card type; null elsewhere. */
  facesRow?: React.ReactNode;
};

/** One line under a chip that has no other hint (owner, Round 60): what the
 *  treatment IS, in a few words. The textless frames (layout v58: the
 *  black-bordered textless promos) print the name and the art alone — the
 *  card keeps its text, which the Text step says shows on other frames. */
const FRAME_CHIP_HINTS: Partial<Record<FrameTemplate, string>> = {
  extendedart: "Art to the side edges",
  extendedartland: "Art to the side edges",
  // The Universes Beyond extended-art frames (TODO 4.25).
  extendedartub: "Art to the side edges, Universes Beyond dress",
  extendedartubland: "Art to the side edges, Universes Beyond dress",
  // Extended art's snow dress (TODO 4.72); its Nyx dress has its own line
  // among the enchantment dresses (ENCHANTMENT_DRESS_HINTS).
  extendedartsnow: "Art to the side edges, Kaldheim's snow dress",
  m15textless: "Name and art only: no type line or text box",
  m15textlessland: "Name and art only: no type line or text box",
  // The borderless textless frame (TODO 4.37).
  m15borderlesstextless: "Art to the edges, name and type line only: no text box",
  // The source-material frame (TODO 4.36): every text on the art.
  sourcematerial: "Art to the edges, every text on the art in a black stroke: no bars or text box",
  // The clan showcase (TODO 4.36 part B).
  tdmclan: "Art to the top and side edges, fading into black: white text, no bars or text box",
  nyx: "Theros Beyond Death showcase",
  // The saga creature (TODO 4.5d): FIN's "Summon:" layout.
  sagacreature: "A saga that is also a creature: a box for its abilities and a P/T",
};

/** An enchantment dress's own line where it is more than the bordered Nyx
 *  frame (TODO 4.72: extended art's Nyx dress) — every other one reads "The
 *  printed enchantment frame…". */
const ENCHANTMENT_DRESS_HINTS: Partial<Record<FrameTemplate, string>> = {
  extendedartnyx: "Art to the side edges, the enchantment starfield in the frame",
};

export function CardSetupPanel({
  kind,
  colorIdentity,
  verifiedFrameKeys = [],
  frameSubstitution = null,
  onFramePick,
  onKindSelect,
  onColorIdentityChange,
  onPairTouched,
  onColorPicked,
  colorFrameFor,
  colorOtherFaceFor,
  colorRefusalFor,
  colorlessRefusal = null,
  landMode,
  landBasicDisabledReason = null,
  onLandModeChange,
  onDfcFaceTypePick,
  backFace = null,
  facesRow = null,
}: CardSetupPanelProps) {
  const { control, setValue, getValues, clearErrors } =
    useFormContext<FormValues>();
  // A server refusal of the frame (verification gate 0.13, kind gate 0.26)
  // lands on frame_style and the wizard jumps here — show it, or the step
  // just turns red with no reason. Any type, frame or colour pick clears it
  // (the server checks again on the next Save).
  const { errors } = useFormState({ control, name: "frame_style" });
  const frameError =
    errors.frame_style?.message ?? errors.frame_style?.template?.message;
  // Basic-only frames (the full-art basic land) can't draw a nonbasic's
  // rules, so their chips are disabled unless the card IS one basic land —
  // the same rule the renderers and the server gate read.
  const [cardType, title, supertype, subtypesText, rulesText, cost, twoColorOn, dfcIcon, plainLandMaster, printedTypes, dungeonTone] = useWatch({
    control,
    name: ["card_type", "title", "supertype", "subtypes_text", "rules_text", "cost", "frame_style.twoColor", "frame_style.dfcIcon", "frame_style.plainLandMaster", "printed_types", "frame_style.dungeonTone"],
  });
  // The published combos as they read for THIS card's type: an artifact
  // sees a frame that dresses its colour as the artifact master (Double
  // Feature, TODO 5.9) only once that master's review is ticked too — the
  // save's gate (verifiedKeysForType).
  const verifiedKeys = useMemo(
    () => verifiedKeysForType(new Set(verifiedFrameKeys), { cardType, supertype }),
    [verifiedFrameKeys, cardType, supertype],
  );
  const choices = useMemo(
    () => framesForKind(kind, verifiedKeys),
    [kind, verifiedKeys],
  );
  const colorKey = pickFrameColorKey(colorIdentity);
  const cardSubtypes = parseSubtypes(subtypesText ?? "");
  const isBasicLand = isSingleBasicLand({
    cardType,
    supertype,
    subtypes: parseSubtypes(subtypesText ?? ""),
    title,
    rulesText,
  });
  // The card's type, for the tiles of a frame that dresses a colour by type
  // (Alpha's colourless artifact paints the brown artifact card), and its
  // cost + two-colour switch, so a frame tile in the card's own colours shows
  // the pair master the card paints there (TODO 4.6b: gold-split or hybrid).
  const frameType: FrameTypeInfo = { cardType, supertype, cost };
  const frameAnatomy = { twoColor: twoColorOn, ...(plainLandMaster === true ? { plainLandMaster: true as const } : {}) };
  // The colour key a frame is gated in for this card: its own, but a
  // two-colour Expedition's plain land master `c` (TODO 4.11,
  // frameGateColors — the save's rule).
  const gateKeyFor = (template: FrameTemplate) =>
    // (…and a dungeon's, TODO 4.86: its stone's tone.)
    pickFrameColorKey(frameGateColors(template, { plainLandMaster: plainLandMaster === true ? true : undefined, dungeonTone }, colorIdentity));
  // The Variations section's Legendary entry (TODO 3b.17): the crown
  // switch's state, for the section's summary — the chip reads the same.
  const legendary = useLegendaryVariation();

  // A frame a creature borrows dresses it as another type too: the Artifact
  // variation an Artifact Creature (TODO 1.7), the Nyx showcase an
  // Enchantment Creature (owner decision A3, 2026-09-29). Picking one for a
  // creature whose type line doesn't say that word puts the word into the
  // supertype, and once the card leaves that frame — Standard, another
  // variation, another kind — the word it put there comes out again. A word
  // the user typed is never touched: only the words a pick WROTE are
  // remembered (Artifact → Nyx takes "Artifact" out and puts "Enchantment"
  // in). The memory is the creator form's (components/creator/
  // borrowed-words.tsx: it outlives this panel, which unmounts on a step
  // change — owner decision 3, Round 56); a panel with no form above it
  // keeps its own.
  const providedSeeds = useProvidedBorrowedWordSeeds();
  const watchedTemplate = useWatch({ control, name: "frame_style.template" });
  const backFaceType = useWatch({ control, name: "back_face.card_type" });
  // The colour a planeswalker front's back would wear (the Front face's
  // Planeswalker chip, #904's note): its own — but a TRANSFORM land back's
  // colourless, which that pick hands back to the front — else the front's
  // (null), as the save reads it (walkerBackColorKeyOf: the pick's rule too).
  const backColorIdentity = useWatch({ control, name: "back_face.color_identity" });
  const walkerBackColorKey = walkerBackColorKeyOf(kind, backFaceType, backColorIdentity);
  const ownSeeds = useBorrowedWordSeedsOwner(
    { getValues, setValue },
    { kind, template: watchedTemplate, enabled: providedSeeds === null },
  );
  const seededWords = providedSeeds ?? ownSeeds;
  const showSubstitution =
    frameSubstitution !== null &&
    normalizeFrameTemplate(watchedTemplate) === frameSubstitution.template;

  const kindOptions: ChipOption<CardKind>[] = KIND_PICKER_KINDS.map((k) => {
    // A kind is pickable only when at least one of its frames has a
    // published color — otherwise selecting the type would bypass the
    // verification gate and land on an unreviewed frame.
    const available = k === kindPickerChip(kind) || kindHasAvailableFrame(k, verifiedKeys);
    return {
      value: k,
      label: KIND_DEFS[k].label,
      description: available ? KIND_HINTS[k] : "Frames awaiting verification",
      leading: (
        <FrameThumb
          template={KIND_DEFS[k].previewTemplate}
          colorKey={colorKey}
          colorIdentity={colorIdentity}
          type={{ cardType: KIND_DEFS[k].cardType }}
        />
      ),
      disabled: !available,
      badge: available ? undefined : <SoonBadge />,
    };
  });

  const colorSummary = (() => {
    const c =
      colorIdentity.length > 1
        ? "multicolor"
        : colorIdentity[0] ?? "colorless";
    const word = c[0].toUpperCase() + c.slice(1);
    // A picked pair shows only where it draws (the two-colour frame).
    const pair =
      frameAnatomyOf(watchedTemplate).twoColor.length > 0 ? twoColorPairOf(colorIdentity) : null;
    return pair ? `${word} (${pairColorIdentity(pair).join(" and ")})` : word;
  })();

  return (
    <div className="flex flex-col gap-3">
      {frameError ? (
        <p
          role="alert"
          className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground"
          data-testid="frame-error"
        >
          {frameError}
        </p>
      ) : null}
      {showSubstitution && frameSubstitution ? (
        <p
          data-testid="frame-substituted"
          title={frameSubstitution.reason ?? undefined}
          className="inline-flex items-center gap-1.5 self-start rounded-full border border-gold/45 bg-gold/10 px-3 py-1 text-xs font-medium text-gold-strong"
        >
          <Replace className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {frameSubstitutionLabel(frameSubstitution)}
        </p>
      ) : null}
      {/* 1 · Card type — one combined list; layouts are just more types. */}
      <SetupSection title="Card type" value={KIND_DEFS[kind].label}>
        <ChipGroup
          ariaLabel="Card type"
          layout="grid-2"
          size="md"
          value={kindPickerChip(kind)}
          onChange={(next) => {
            clearErrors("frame_style");
            onKindSelect(next);
          }}
          options={kindOptions}
        />
      </SetupSection>

      {/* 1b · A double-faced card's FRONT face type and, for a transform,
          its icon family (TODO 5.2) — the body follows the type (the land
          front for a land), the back body follows the family. */}
      {dfcLayoutForKind(kind) ? (
        <>
          {backFace ? (
            backFace.type
          ) : (
            <DfcFaceTypeSection
              kind={kind}
              cardType={cardType}
              colorKey={colorKey as FrameColorKey}
              verifiedKeys={verifiedKeys}
              onPick={onDfcFaceTypePick}
              look={dfcLookOf(watchedTemplate)}
              // A planeswalker front's back is a planeswalker: its chip asks
              // the walker back body too, in the back's colour (#904's note).
              family={dfcIcon}
              backColorKey={walkerBackColorKey}
            />
          )}
          {dfcLayoutForKind(kind) === "transform" ? (
            <DfcIconFamilySection
              family={dfcIcon}
              look={dfcLookOf(watchedTemplate)}
              // The spark is a walker back's alone (owner Q3), never on the
              // land front (TODO 5.13d) or a walker front (#904, owner Q2).
              backFaceType={backFaceType}
              frontTemplate={watchedTemplate}
              // A walker front's back body is the family's: a family whose
              // walker back isn't verified in the colour the back wears is
              // off (#907's follow-up, walkerFamilyRefusal).
              colorKey={colorKey as FrameColorKey}
              backColorKey={walkerBackColorKey}
              verifiedKeys={verifiedKeys}
              onChange={(next) => {
                clearErrors("frame_style");
                setValue("frame_style.dfcIcon", next, { shouldDirty: true });
              }}
            />
          ) : null}
        </>
      ) : backFace ? (
        // A battle's back (TODO 5.5): the back's type on its Back face tab
        // — the battle itself has no face-type row (it is the Battle kind).
        backFace.type
      ) : (
        facesRow
      )}

      {/* 1c · The token's types (TODO 3b.15) — the words its type line
          prints after "Token". The frame follows them (the orchestrator's
          effect): Artifact → the artifact token frame. */}
      {/* (A double-sided token's Back face tab — TODO 5.5 (c) — shows the
          back's own types in their place: `backFace.type`, above.) */}
      {(kind === "token" || kind === "emblem") && !backFace ? (
        <TokenTypeSection
          emblem={{
            on: kind === "emblem",
            available: kindHasAvailableFrame("emblem", verifiedKeys),
            onChange: (on) => {
              clearErrors("frame_style");
              onKindSelect(on ? "emblem" : "token");
            },
          }}
          supertype={supertype ?? ""}
          printedTypes={printedTypes}
          onToggle={(word, on) =>
            setValue("supertype", toggleTokenWord(getValues("supertype"), word, on), {
              shouldDirty: true,
            })
          }
        />
      ) : null}

      {/* 2 · Frame (border eras + layouts) and 3 · Variations (skins +
          showcase treatments of the chosen frame). One stored value —
          frame_style.template — drives both: the Frame section highlights
          the template's BASE (baseFrameFor), the Variations section owns
          the difference. Picking a frame writes the base itself, so the
          variation resets to Standard by construction. */}
      <Controller
        control={control}
        name="frame_style.template"
        render={({ field }) => {
          const template = (field.value ??
            DEFAULT_FRAME_TEMPLATE) as FrameTemplate;
          const normalized = normalizeFrameTemplate(template);
          const base = baseFrameFor(kind, normalized);

          // Split the availability universe: standards + layouts belong to
          // the Frame section; skins + showcase are variations of the base.
          const frameChoices = choices.filter(
            (c) => c.group === "standard" || c.group === "layout",
          );
          // A frame the kind wears by type word (the artifact token frame)
          // is no choice of its own: the Token type section's Artifact
          // toggle picks it (TODO 3b.15), and the Standard chip stands for
          // whichever of the two the type words pick.
          // Nor is the borderless planeswalker's tall box (4.33): the
          // ability rows pick it, and the Borderless Planeswalker chip
          // stands for both.
          const skinChoices = choices.filter(
            (c) =>
              c.group === "skin" &&
              skinVariantsFor(kind, base).includes(c.template) &&
              !isTypeWordDress(kind, c.template) &&
              !isRowDress(kind, c.template),
          );
          // The variation the card wears with its type-word dress taken
          // off (an Artifact token's text-box frame is the text-box
          // variation) and its row dress (the tall borderless walker is
          // the Borderless Planeswalker variation): what the Variations
          // chips compare against, so neither hides the variation.
          const undressed = rowDressBaseFor(kind, typeWordBaseFor(kind, normalized));
          const wearsTypeWordDress = undressed !== normalized;
          const showcaseChoices = choices.filter(
            (c) => c.group === "showcase",
          );
          const variationChoices = [...skinChoices, ...showcaseChoices];
          // The token's text box follows the text (owner decision 5) — on
          // the full-art design, its height too (TODO 4.48): say so beside
          // the chips, and that picking one keeps it.
          const textBoxFollows = variationChoices.some((c) => isTextBoxDress(kind, c.template));
          // …and the walker's tall box follows the rows (4.33: the
          // borderless walker; TODO 4.7's tall walker: the bordered one,
          // whose Standard chip is the base itself).
          // Said only where a tall box is published in the card's colour
          // (the #896 check, N6): short of it the regular box takes every
          // row, as before the tall one existed.
          const rowsFollow = [base, ...variationChoices.map((c) => c.template)].some((template) => {
            if (!hasRowDress(kind, template)) return false;
            const tall = walkerRowsFrameFor(kind, template, TALL_WALKER_MIN_ROWS);
            return isFrameComboAvailable(tall, gateKeyFor(tall), verifiedKeys);
          });
          const heightFollows = variationChoices.some((c) => isTokenHeightDress(kind, c.template));

          const frameSummary =
            eraForTemplate(base) === "showcase"
              ? FRAME_TEMPLATE_LABELS[base]
              : `${FRAME_ERA_LABELS[eraForTemplate(base)]} — ${FRAME_TEMPLATE_LABELS[base]}`;
          const frameVariationSummary =
            undressed === base
              ? "Standard"
              : eraForTemplate(undressed) === "showcase"
                ? setQualifiedFrameLabel(undressed)
                : FRAME_TEMPLATE_LABELS[undressed];
          // Lands lead their Variations with Basic vs Nonbasic — the choice
          // that decides whether the card prints a big symbol or rules text.
          const showLandMode =
            kind === "land" && landMode !== undefined && Boolean(onLandModeChange);
          const frameAndLandSummary = showLandMode
            ? undressed === base
              ? landModeLabel(landMode as LandMode)
              : `${landModeLabel(landMode as LandMode)} · ${frameVariationSummary}`
            : frameVariationSummary;
          // …and the Legendary entry (TODO 3b.17) says so while the crown
          // is on and drawn.
          const variationSummary = legendary.selected
            ? `${frameAndLandSummary} · Legendary`
            : frameAndLandSummary;

          // Group the frame list into era sections, preserving order.
          const byEra = new Map<FrameEra, FrameChoice[]>();
          for (const choice of frameChoices) {
            const list = byEra.get(choice.era) ?? [];
            list.push(choice);
            byEra.set(choice.era, list);
          }

          // A saved template NOTHING offers for this kind (old-bug
          // artifacts, withdrawn combos): pin it visibly instead of
          // silently swapping it out from under the card.
          const isLegacyPin = !choices.some((c) => c.template === normalized);

          // Picking a tile: the FRAME is what the user meant, so when it
          // isn't published in the current colour the colour follows the
          // frame (to its first published colour) and a toast says so. The
          // form never holds an unpublished (frame, colour) pair — the
          // server refuses to save one.
          const pickFrame = (picked: FrameTemplate, variation: boolean) => {
            // On the token kind the type words pick between the plain and
            // the artifact token frame (TODO 3b.15): "M15 Token" on an
            // Artifact token is its artifact frame. A Frame-section pick of
            // the arch lets the text pick its text box too (TODO 4.49 (b),
            // owner decision 5); a Variations chip is the box the user
            // chose, and it sticks.
            // The borderless planeswalker takes the box its ability rows
            // pick (4.33), from either section; while that one isn't
            // published, the other one in the same colour.
            const dressed = variation
              ? typeWordFrameFor(kind, picked, getValues("supertype"))
              : tokenFrameFor(
                  kind,
                  picked,
                  tokenFrameText({
                    cardType: getValues("card_type") || null,
                    supertype: getValues("supertype"),
                    subtypes: parseSubtypes(getValues("subtypes_text") ?? ""),
                    rulesText: getValues("rules_text"),
                    flavorText: getValues("flavor_text"),
                    power: getValues("power"),
                    toughness: getValues("toughness"),
                  }),
                );
            // …and while the tall box isn't published in the card's colour
            // its regular twin stands in (TODO 4.7's tall walker: the #896
            // check, B1 — a four-row walker picking Planeswalker keeps its
            // colour and is told nothing, as on main).
            const next = walkerRowsFrameWhere(
              kind,
              dressed,
              walkerRowCount({ editorRows: getValues("loyalty_abilities"), rulesText: getValues("rules_text") }),
              // (…nor where the card wears the two-colour dress the tall box
              // doesn't draw yet: the walker pairs are m15pw's.)
              // (…and a Multicolor card whose cost names the pair it will
              // wear there: walkerPairOf.)
              (template) =>
                walkerTallAvailable(template, {
                  colorKey: gateKeyFor(template),
                  verifiedKeys,
                  colors: colorIdentity,
                  twoColor: twoColorOn === true,
                  cost: getValues("cost"),
                }),
            );
            // The arch's tall box (TODO 4.55) not published in the colour:
            // its regular text box stands in (archTallStandIn).
            const standIn = archTallStandIn(dressed);
            const resolution = resolvePublishedFrame({
              kind,
              candidates: [...new Set([next, dressed, ...(standIn ? [standIn] : [])])],
              colorKey: gateKeyFor(next) as FrameColorKey,
              verifiedKeys,
              prefer: "colour",
            });
            if (resolution.status === "unavailable") return;
            field.onChange(resolution.template);
            clearErrors("frame_style");
            onFramePick?.({ variation });
            const word = borrowedTypeWord(kind, resolution.template);
            if (
              word &&
              !typeLineHasWord(
                {
                  cardType: getValues("card_type"),
                  supertype: getValues("supertype"),
                },
                word,
              )
            ) {
              setValue("supertype", withTypeWord(getValues("supertype"), word), {
                shouldDirty: true,
              });
              seededWords.seed(word);
            }
            if (resolution.status === "colour-switched") {
              const identity = colorIdentityForKey(resolution.colorKey);
              setValue("color_identity", [identity], { shouldDirty: true });
              onColorIdentityChange?.([identity]);
              toast.info(
                `${describeFrame(next)} isn't verified in ${colorWord(resolution.fromColorKey)} yet — switched the colour to ${colorWord(resolution.colorKey)}.`,
              );
            } else if (resolution.status === "frame-switched") {
              toast.info(
                `${describeFrame(next)} isn't verified yet — using ${describeFrame(resolution.template)}.`,
              );
            }
          };

          const toOption = (
            choice: FrameChoice,
          ): ChipOption<FrameTemplate> => {
            const available = choice.availableColorKeys.length > 0;
            const isShowcase = choice.group === "showcase";
            const label = isShowcase
              ? setQualifiedFrameLabel(choice.template)
              : FRAME_TEMPLATE_LABELS[choice.template];
            const colorAvailable = isFrameComboAvailable(
              choice.template,
              gateKeyFor(choice.template),
              verifiedKeys,
            );
            const basicOnlyRefused =
              templateIsBasicOnly(choice.template) && !isBasicLand;
            // A subtype dress (the Vehicle frame, TODO 4.5c): for the cards
            // of its subtype only — the server's rule too.
            const subtypeRefused = !subtypeFrameFits(choice.template, cardSubtypes);
            const borrowedWord = borrowedTypeWord(kind, choice.template);
            // An enchantment dress (the Nyx frame, TODO 4.7) is for a card
            // whose type words say Enchantment — the server's rule too. A
            // creature or an artifact BORROWS it (picking it writes the
            // word, below), so only another kind's card could be refused.
            const enchantmentRefused =
              !borrowedWord &&
              !enchantmentFrameFits(choice.template, { cardType, supertype });
            // The saga creature body (TODO 4.5d) is for a saga whose type
            // words say Creature — the server's rule too.
            const sagaCreatureRefused = !sagaCreatureFrameFits(choice.template, { cardType, supertype });
            // The Class and Case frames (TODO 4.5e) print no P/T: never a
            // card whose words say Creature — the server's rule too.
            const classCaseRefused = !classCaseFrameFits(choice.template, { cardType, supertype });
            // A frame whose colourless `c` is an artifact frame only (TODO
            // 4.25: the Universes Beyond extended-art frame) is for a
            // colourless card only when its words say Artifact — the
            // server's rule too.
            const colorlessRefused = !colorlessFrameFits(choice.template, colorKey, { cardType, supertype });
            return {
              value: choice.template,
              label,
              description: basicOnlyRefused
                ? BASIC_ONLY_FRAME_REASON
                : subtypeRefused
                  ? (subtypeDressReason(choice.template) ?? undefined)
                : enchantmentRefused
                  ? (enchantmentDressReason(choice.template) ?? undefined)
                : sagaCreatureRefused
                  ? (sagaCreatureDressReason(choice.template) ?? undefined)
                : classCaseRefused
                  ? (classCaseFrameReason(choice.template) ?? undefined)
                : colorlessRefused
                  ? (colorlessFrameReason(choice.template) ?? undefined)
                : !available
                  ? "Awaiting verification"
                  : !colorAvailable
                    ? `Not verified in ${colorWord(colorKey)} yet — picking it switches to ${colorWord(choice.availableColorKeys[0])}`
                    : borrowedWord && isEnchantmentDress(choice.template)
                      ? ENCHANTMENT_DRESS_HINTS[choice.template]
                        ? `${ENCHANTMENT_DRESS_HINTS[choice.template]}, for ${borrowedWord} ${KIND_DEFS[kind].label}s`
                        : `The printed enchantment frame, for ${borrowedWord} ${KIND_DEFS[kind].label}s: a starfield in the frame`
                    : borrowedWord
                      ? FRAME_CHIP_HINTS[choice.template]
                        ? `${FRAME_CHIP_HINTS[choice.template]}, for ${borrowedWord} ${KIND_DEFS[kind].label}s`
                        : `For ${borrowedWord} ${KIND_DEFS[kind].label}s`
                    : isEnchantmentDress(choice.template)
                      ? (ENCHANTMENT_DRESS_HINTS[choice.template] ?? "The printed enchantment frame: a starfield in the frame")
                      : isTextBoxDress(kind, choice.template)
                        ? "A text box for rules and flavour text"
                        : kind === "token" && isArchTallTokenTemplate(choice.template)
                          ? "A tall text box for long text"
                        : kind === "token" && m20TokenHeightOf(choice.template)
                          ? M20_TOKEN_HEIGHT_HINTS[m20TokenHeightOf(choice.template)!]
                          : subtypeDressOf(choice.template)
                            ? (subtypeDressHint(choice.template) ?? undefined)
                          : choice.group === "skin" && !isM15Treatment(choice.template)
                            ? "Same layout, different dress"
                            : FRAME_CHIP_HINTS[choice.template],
              leading: (
                <FrameThumb
                  template={
                    choice.group === "skin"
                      ? typeWordFrameFor(kind, choice.template, supertype)
                      : choice.template
                  }
                  colorKey={
                    colorAvailable
                      ? colorKey
                      : choice.availableColorKeys[0] ?? colorKey
                  }
                  colorIdentity={colorIdentity}
                  type={frameType}
                  anatomy={frameAnatomy}
                />
              ),
              disabled: !available || basicOnlyRefused || subtypeRefused || enchantmentRefused || sagaCreatureRefused || classCaseRefused || colorlessRefused,
              badge: available ? undefined : <SoonBadge />,
            };
          };

          // The Standard chip = the base frame itself, drawn — and named —
          // in the type-word dress the card wears (an Artifact token's).
          const standardTemplate = typeWordFrameFor(kind, base, supertype);
          const standardOption: ChipOption<FrameTemplate> = {
            value: base,
            label: "Standard",
            description: wearsTypeWordDress
              ? `The ${FRAME_TEMPLATE_LABELS[standardTemplate]} frame — it follows the card's type`
              : textBoxFollows
                ? `The ${FRAME_TEMPLATE_LABELS[base]} frame, no text box`
                : `The plain ${FRAME_TEMPLATE_LABELS[base]} frame`,
            leading: (
              <FrameThumb
                template={standardTemplate}
                colorKey={colorKey}
                colorIdentity={colorIdentity}
                type={frameType}
                anatomy={frameAnatomy}
              />
            ),
          };

          return (
            <>
              <SetupSection title="Frame" value={frameSummary}>
                {isLegacyPin ? (
                  <ChipGroup
                    ariaLabel="Current frame"
                    layout="grid-2"
                    size="md"
                    value={normalized}
                    onChange={field.onChange}
                    options={[
                      {
                        value: normalized,
                        label: FRAME_TEMPLATE_LABELS[normalized],
                        description:
                          "Saved on this card; it stays until you pick another.",
                        leading: (
                          <FrameThumb
                            template={normalized}
                            colorKey={colorKey}
                            colorIdentity={colorIdentity}
                            type={frameType}
                            anatomy={frameAnatomy}
                          />
                        ),
                      },
                    ]}
                  />
                ) : null}
                {FRAME_ERA_VALUES.filter((era) => byEra.has(era)).map(
                  (era) => (
                    <div key={era} className="flex flex-col gap-2">
                      <span className="text-[11px] uppercase tracking-wider text-subtle">
                        {FRAME_ERA_LABELS[era]} · {FRAME_ERA_HINTS[era]}
                      </span>
                      <ChipGroup
                        ariaLabel={`${FRAME_ERA_LABELS[era]} frames`}
                        layout="grid-2"
                        size="md"
                        value={base}
                        onChange={(picked) => pickFrame(picked, false)}
                        options={byEra.get(era)!.map(toOption)}
                      />
                    </div>
                  ),
                )}
                {COMING_SOON_ERAS.length > 0 ? (
                  <p className="text-[11px] text-subtle">
                    Coming soon:{" "}
                    {COMING_SOON_ERAS.map(
                      (e) => `${e.label} — ${e.hint}`,
                    ).join(" · ")}
                  </p>
                ) : null}
              </SetupSection>

              {/* Shown when it has something to pick (owner 2026-10-12):
                  a land mode, a frame chip, or an OFFERED Legendary entry
                  (TODO 3b.17). Where it shows for another reason the entry
                  that can't be picked stays, disabled with its reason; a
                  section that would hold only that dead chip is hidden. */}
              {showLandMode || variationChoices.length > 0 || legendary.available ? (
                <SetupSection title="Variations" value={variationSummary} testId="variations-section">
                  <div className="flex flex-col gap-4">
                    {showLandMode ? (
                      <div className="flex flex-col gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Land type
                        </p>
                        <LandModeChips
                          mode={landMode as LandMode}
                          basicDisabledReason={landBasicDisabledReason}
                          onChange={onLandModeChange!}
                        />
                        <p className="text-[11px] leading-4 text-subtle">
                          {landMode === "basic"
                            ? "Basic lands print the big mana symbol and no rules text."
                            : "Nonbasic lands print rules text on the Text & stats step."}
                        </p>
                      </div>
                    ) : null}
                    {/* The Legendary entry (TODO 3b.17) leads the frame
                        chips: the list of dresses and showcases is long,
                        and the owner's ask is that makers FIND the crown. */}
                    <LegendaryVariationChip />
                    {variationChoices.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Frame
                        </p>
                        <ChipGroup
                          ariaLabel="Frame variations"
                          layout="grid-2"
                          size="md"
                          value={undressed}
                          onChange={(picked) => pickFrame(picked, true)}
                          options={[
                            standardOption,
                            ...variationChoices.map(toOption),
                          ]}
                        />
                        {textBoxFollows || heightFollows ? (
                          <p className="text-[11px] leading-4 text-subtle">
                            {heightFollows
                              ? "The text box comes and goes with the card's rules and flavour text, and grows with it for long text. Pick one here to keep it."
                              : "The text box comes and goes with the card's rules and flavour text. Pick one here to keep it."}
                          </p>
                        ) : null}
                        {rowsFollow ? (
                          <p className="text-[11px] leading-4 text-subtle">
                            A planeswalker takes its tall box at four abilities or more, as the
                            printed ones do.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </SetupSection>
              ) : null}
            </>
          );
        }}
      />

      {/* 3 · Color — last on purpose (pure PNG swap; never moves layout).
          An emblem has none (TODO 6.23): its frame is silver. A dungeon
          has none either (TODO 4.86): its STONE is picked instead. */}
      {kind === "emblem" ? null : kind === "dungeon" ? (
        <DungeonToneSection verifiedKeys={verifiedKeys} />
      ) : backFace ? (
        backFace.color
      ) : (
      <Controller
        control={control}
        name="color_identity"
        render={({ field }) => (
          <ColorSection
            summary={colorSummary}
            template={normalizeFrameTemplate(watchedTemplate)}
            // A walker on a tall box that draws no pairs while its regular
            // twin does (TODO 4.7's tall walker, the #896 re-check R4): the
            // "Two colours" row shows there too, and a pair picked takes the
            // card back to the regular box's pair dress (the row follow) —
            // the same card whatever the order it was built in.
            pairsOn={walkerPairsOn(kind, normalizeFrameTemplate(watchedTemplate))}
            // A double-faced front may be colourless only with "Artifact"
            // on its type line (design D2: the body's `c` is the artifact
            // stand-in; the modal front's see-through `c` once ticked, TODO
            // 5.11a) — the same rule the back-face panel's chips apply. And
            // on a frame whose colourless `c` is an artifact frame only
            // (TODO 4.25: the Universes Beyond extended-art frame), only an
            // artifact may be colourless — the server's rule too.
            colorlessDisabledReason={
              colorlessRefusal ??
              (dfcLayoutForKind(kind)
                ? dfcColorlessRefusal(normalizeFrameTemplate(watchedTemplate), frameType, verifiedKeys, "front")
                : colorlessFrameFits(normalizeFrameTemplate(watchedTemplate), "c", frameType)
                  ? null
                  : colorlessFrameReason(normalizeFrameTemplate(watchedTemplate)))
            }
            onPairTouched={onPairTouched}
            selection={(field.value ?? []) as ColorIdentity[]}
            onChange={(next) => {
              // (The maker's own pick — before the change lands, so the
              // prototype follow reads it as theirs.)
              onColorPicked?.();
              field.onChange(next);
              clearErrors("frame_style");
              onColorIdentityChange?.(next);
            }}
            verifiedKeys={verifiedKeys}
            frameType={frameType}
            frameFor={colorFrameFor}
            otherFaceFor={colorOtherFaceFor}
            refusalFor={colorRefusalFor}
            plainLandMaster={plainLandMaster === true ? true : undefined}
          />
        )}
      />
      )}
    </div>
  );
}

/** The full-art token's heights, as the Variations chips describe them
 *  (TODO 4.48): the text picks one until the user does. */
const M20_TOKEN_HEIGHT_HINTS = {
  textless: "Art to the border, no text box",
  regular: "Art to the border, a text box",
  tall: "Art to the border, a tall text box for long text",
} as const;

const TOKEN_WORD_HINTS: Record<TokenPickerWord, string> = {
  Creature: "Prints a power / toughness",
  Artifact: "Treasure, Clue, Food — the artifact frame",
  Enchantment: "A Shard, a Glimmer",
  Legendary: "A named token",
};

/** The token kind's type picker (TODO 3b.15): Creature · Artifact ·
 *  Enchantment, and Legendary. Each chip writes or removes only its own
 *  word; none on prints a bare "Token" (a Copy). The Emblem choice (6.23)
 *  switches the card to the emblem kind, which has no type words: while it
 *  is on, only it shows. */
function TokenTypeSection({
  supertype,
  printedTypes,
  onToggle,
  emblem,
  title = "Token type",
  face = "",
}: {
  supertype: string;
  /** The face's Types field as the maker typed it (TODO 3b.16; null = never
   *  edited): the header lists the words in THAT order, as the card prints
   *  them (TODO 3b.20 — display only; the chips still read `supertype`). */
  printedTypes?: string | null;
  onToggle: (word: TokenPickerWord, on: boolean) => void;
  /** The Emblem choice (6.23): a card's, never a back face's. */
  emblem?: { on: boolean; available: boolean; onChange: (on: boolean) => void };
  title?: string;
  /** "Back face " for a double-sided token's back (TODO 5.5 (c)): the
   *  chip rows' names say whose types they are. */
  face?: string;
}) {
  if (emblem?.on) {
    return (
      <SetupSection title="Token type" value="Emblem" autoClose={false}>
        <EmblemChoice {...emblem} />
        <p className="text-[11px] leading-4 text-subtle">
          An emblem prints &ldquo;Emblem&rdquo; on a silver frame, with its
          planeswalker&apos;s name on top: no colour, cost, rarity or power /
          toughness. Turn it off to make a token again.
        </p>
      </SetupSection>
    );
  }
  const active = tokenPickerWordsOf(supertype);
  const toOption = (word: TokenPickerWord): ChipOption<TokenPickerWord> => ({
    value: word,
    label: word,
    description: TOKEN_WORD_HINTS[word],
  });
  const onChange = (next: TokenPickerWord[]) => {
    for (const word of TOKEN_PICKER_WORDS) {
      const on = next.includes(word);
      if (on !== active.includes(word)) onToggle(word, on);
    }
  };
  return (
    <SetupSection
      title={title}
      // The words the card prints left of its dash, in its order: the typed
      // order once the Types field was edited (typeLineWords, as the type
      // line itself).
      value={typeLineWords({ supertype, cardType: "token", printedTypes }).join(" ")}
      autoClose={false}
    >
      <ChipGroup
        multiSelect
        ariaLabel={`${face}Token types`}
        layout="grid-3"
        size="md"
        value={active.filter((w) => w !== "Legendary")}
        onChange={(next) =>
          onChange([...next, ...active.filter((w) => w === "Legendary")])
        }
        options={(["Creature", "Artifact", "Enchantment"] as const).map(toOption)}
      />
      <ChipGroup
        multiSelect
        ariaLabel={`${face}Token supertypes`}
        layout="grid-3"
        size="md"
        value={active.filter((w) => w === "Legendary")}
        onChange={(next) =>
          onChange([...active.filter((w) => w !== "Legendary"), ...next])
        }
        options={[toOption("Legendary")]}
      />
      {emblem ? <EmblemChoice {...emblem} /> : null}
      <p className="text-[11px] leading-4 text-subtle">
        None on prints a bare &ldquo;Token&rdquo;, like a Copy token. The
        power / toughness shows for a Creature token only.
      </p>
    </SetupSection>
  );
}

/** A double-sided token's BACK face's types (TODO 5.5 (c), owner Round 76):
 *  the token picker on `back_face.supertype` — the back's frame follows its
 *  words as a token's does (the Artifact word → the artifact dress), in the
 *  front's design. No Emblem choice: an emblem has one face. */
export function TokenBackTypeSection() {
  const { control, setValue, getValues, clearErrors } = useFormContext<FormValues>();
  const [supertype, printedTypes] = useWatch({ control, name: ["back_face.supertype", "back_face.printed_types"] });
  return (
    <TokenTypeSection
      title="Back face type"
      face="Back face "
      supertype={supertype ?? ""}
      printedTypes={printedTypes}
      onToggle={(word, on) => {
        clearErrors("back_face");
        setValue("back_face.supertype", toggleTokenWord(getValues("back_face.supertype"), word, on), {
          shouldDirty: true,
        });
      }}
    />
  );
}

/** True when the "Two colours" row shows for a walker on `template`: the
 *  frame draws pairs, or it is a TALL walker box (no pairs yet) whose
 *  regular twin does — a pair picked there moves the card back onto that
 *  twin (TODO 4.7's tall walker). Undefined: ColorSection's own rule. */
function walkerPairsOn(kind: CardKind, template: FrameTemplate): true | undefined {
  if (kind !== "planeswalker") return undefined;
  const regular = walkerTallStandIn(template);
  return regular && frameAnatomyOf(regular).twoColor.length > 0 ? true : undefined;
}
