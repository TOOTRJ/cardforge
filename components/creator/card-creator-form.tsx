"use client";

import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { MUTATE_DRESS, mutatePartsTypeset, stepMutateFollow } from "@/lib/creator/mutate-follow";
import { mapMutateBox, saysMutateKeyword, splitMutateText } from "@/lib/cards/mutate";
import { mapClassCaseParts } from "@/lib/cards/class-case";
import { OwnSymbolsProvider, type OwnSymbolChoice } from "@/components/cards/own-symbols";
import { aiFieldClaims, fillWrittenParts, recordAiOrigins, type AiFieldOrigins } from "@/lib/cards/ai-provenance";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import {
  FormProvider,
  useForm,
  useWatch,
  type FieldPath,
  type UseFormReturn,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  IdCard,
  Layers,
  Crown,
  Loader2,
  Lock,
  RotateCw,
  Save,
  ScrollText,
  Send,
  Sparkles,
  Stamp,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { sendGAEvent } from "@next/third-parties/google";
import { useUpgradeModal } from "@/components/billing/upgrade-modal-provider";
import { useCreditConfirm } from "@/components/billing/credit-confirm-provider";
import { publishCredits } from "@/components/billing/credits-bus";
import { isBillingEnabled } from "@/lib/billing/flags";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Stepper, type StepperStep } from "@/components/ui/stepper";
import { StepRail } from "@/components/ui/step-rail";
import { CardPreview } from "@/components/cards/card-preview";
import { CREATOR_ASIDE_QUERY, useMediaQuery } from "@/components/creator/use-media-query";
import { useStableValue } from "@/components/creator/use-stable-value";
import { useCreatorScrollPadding } from "@/components/creator/use-scroll-padding";
import { ShareTargets } from "@/components/cards/share-targets";
import { DeleteCardDialog } from "@/components/creator/delete-card-dialog";
import { CardGlossary } from "@/components/creator/card-glossary";
import { LockedSummary } from "@/components/creator/locked-summary";
import { SubscriberPanel } from "@/components/creator/panels/subscriber-panel";
import {
  defaultWatermarkFor,
  usesDefaultWatermark,
} from "@/lib/cards/watermark";
import { CanvasHotspots } from "@/components/creator/canvas-hotspots";
import type { CreatorLayout } from "@/lib/creator/lab-shared";
import { StartOverDialog } from "@/components/creator/start-over-dialog";
import {
  UnsavedChangesDialog,
  useUnsavedChangesGuard,
} from "@/components/creator/unsaved-changes-guard";
import {
  AiFillDialog,
  type AiFillOptions,
} from "@/components/creator/ai-fill-dialog";
import { aiDialogColorKey } from "@/lib/ai/frame-choices";
import { isAiLayoutKind, layoutHasSecondPart, layoutSkinOf } from "@/lib/ai/layout-design";
import { fillSendsKeptPart, isKeptPartKind, leftPartColours } from "@/lib/ai/two-part-fill";
import { fillCreditsFor, isAiDfcKind } from "@/lib/ai/dfc-design";
import {
  fillHiddenFieldsFor,
  FILL_PRESETS,
  fillArtFrameOf,
  type CardFillField,
  type CardFillLocked,
  type CardFillResult,
} from "@/lib/ai/card-fill-shared";
import {
  AI_FILL_NO_ANSWER_MESSAGE,
  AI_PLAN_NO_ANSWER_MESSAGE,
  failedStepMessage,
} from "@/lib/ai/failure";
import type { CardFieldPatch } from "@/lib/ai/card-ideas-select";
import { CardIdeasDialog } from "@/components/creator/card-ideas-dialog";
import {
  ScryfallImportDialog,
  type ScryfallImportPayload,
} from "@/components/creator/scryfall-import-dialog";
import {
  toastImportNotice,
  type ImportNotice,
} from "@/components/creator/import/import-notice";
import type { ImportedArtOrigin } from "@/components/creator/import/imported-art-note";
import {
  appliedImportFrameChoice,
  frameSubstitutionFor,
  importSubstitutionMessage,
  type FrameSubstitution,
} from "@/lib/creator/import-frame-choice";
import {
  CARDFORGE_EVENTS,
  FORM_SCROLL_TARGET_ID,
} from "@/components/creator/start-with-hero";
import { IdentityPanel } from "@/components/creator/panels/identity-panel";
import { useTypesFieldSync, useWrittenTypesHold, writtenTypesOf } from "@/components/creator/types-field";
import { BorrowedWordSeedsProvider, useBorrowedWordSeedsOwner } from "@/components/creator/borrowed-words";
import { sharedTypeLineOf } from "@/lib/creator/shared-type-line";
import { BackIsOwnFaceContext, DerivedBackBodyContext, LegendaryFrameContext } from "@/components/creator/panels/legendary-variation";
import { PipsPanel } from "@/components/creator/panels/pips-panel";
import { RarityPanel } from "@/components/creator/panels/rarity-panel";
import { LoyaltyAbilitiesEditor } from "@/components/creator/panels/loyalty-editor";
import { SagaChaptersEditor } from "@/components/creator/panels/saga-editor";
import { CardSetupPanel, TokenBackTypeSection } from "@/components/creator/panels/card-setup-panel";
import { LegendaryCrownReason } from "@/components/creator/panels/legendary-variation";
import { previewFrameStyleOf } from "@/lib/creator/legendary-variation";
import { CARD_TYPE_OPTIONS } from "@/components/creator/field-group";
import { KindChangeDialog } from "@/components/creator/kind-change-dialog";
import { SecondPartLossDialog } from "@/components/creator/second-part-loss-dialog";
import { ArtPanel } from "@/components/creator/panels/art-panel";
import { TextPanel } from "@/components/creator/panels/text-panel";
import { createPrototypeDraftStore, usePrototypeColorFollow, type PrototypeDraftStore } from "@/components/creator/panels/prototype-editor";
import { activePrototypeDraft, applyPrototypeEdit, prototypeBlocked, prototypeRowsOfText } from "@/lib/creator/prototype-rows";
import { getFrameProfile } from "@/lib/cards/template-layout";
import {
  useArtAutoFit,
  useImageNaturalSize,
  useTreatmentSwitch,
} from "@/components/creator/use-treatment-switch";
import type { PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { LandIconPanel } from "@/components/creator/panels/land-icon-panel";
import { SetIconPanel } from "@/components/creator/panels/set-icon-panel";
import { AbilitiesPanel } from "@/components/creator/panels/abilities-panel";
import {
  SecondPartCostField,
  SecondPartFlavorField,
  SecondPartIdentityFields,
  SecondPartRulesField,
  SecondPartStatsFields,
} from "@/components/creator/panels/second-part-panels";
import { PartEditingLabel, PartOutline } from "@/components/creator/part-outline";
import { partOutlineRects, secondPartHasOwnArt } from "@/lib/creator/part-outline";
import {
  BackFaceColorSection,
  BackFaceCostField,
  BackFaceFlavorField,
  BackFaceFrameError,
  BackFaceIdentityFields,
  BackFaceLockedRows,
  BackFaceRulesField,
  BackFaceStatsFields,
  BackFaceTypeSection,
  backIsWalkerOnBody,
} from "@/components/creator/panels/back-face-panels";
import { BattleBackSection, DfcIconFamilySection, SagaFacesSection, TokenFacesSection } from "@/components/creator/panels/dfc-setup-sections";
import { isTokenPairBack, isTokenPairFront } from "@/lib/cards/token-faces";
import { tokenBackBodyFor } from "@/lib/creator/token-back";
import { FaceScope } from "@/components/creator/field-group";
import { FaceSwitch, FaceSwitchNote, FaceThumb, faceTabId } from "@/components/creator/face-switch";
import { FacePreview } from "@/components/creator/face-preview";
import { RulesAlignChoice } from "@/components/creator/panels/text-panel";
import {
  errorPaths,
  faceFieldStepIndex,
  faceOfField,
  faceStatusOf,
  firstErrorPath,
  groupNeedsByFace,
  needLabelInGroup,
  BACK_FIELD_STEP,
  PART_FIELD_STEP,
  type CardFaceId,
  type FaceNeedGroup,
} from "@/lib/creator/face-tabs";
import { DfcAdoptHint } from "@/components/creator/panels/dfc-adopt-hint";
import {
  PublishPanel,
  type DeckOption,
} from "@/components/creator/panels/publish-panel";
import { CreatorDeckBox } from "@/components/creator/creator-deck-box";
import {
  createCardAction,
  updateCardAction,
} from "@/lib/cards/actions";
import { linkDeckCardAction } from "@/lib/decks/card-actions";
import {
  printTypography,
  printTypographyPatch,
  sameStoredText,
  typographyFieldOf,
} from "@/lib/validation/print-typography";
import { recordFrameRequestAction } from "@/lib/frames/frame-request-actions";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import type { DeckRemixContext } from "@/types/deck";
import type { PrintingPrefill } from "@/lib/tools/bulk-customize/model";
import { recordCollectionCustomizedAction } from "@/lib/tools/bulk-customize/record-actions";
import {
  droppedFaceNotice,
  importTakesArt,
  undrawableSymbolsNotice,
  printingTreatmentNotice,
  printingTreatmentOffer,
  type ScryfallImportPatch,
} from "@/lib/scryfall/import-mapper";
import {
  type Card,
  type CardType,
  type CardWatermark,
  type ColorIdentity,
  type FaceContent,
  type FrameStyle,
  type FrameTemplate,
  type GameSystem,
  type Rarity,
  DEFAULT_FRAME_TEMPLATE,
} from "@/types/card";
import {
  hasRulesBoxText,
  normalizeFrameTemplate,
  showsDefense,
  showsLoyalty,
  showsPowerToughness,
  supertypeHasWord,
} from "@/lib/cards/card-display";
import { cardCornersClass, isLandscapeFrame } from "@/lib/cards/card-orientation";
import { isFrameComboAvailable, verifiedKeysForType } from "@/lib/cards/frame-availability";
import {
  colorIdentityForKey,
  colorWord,
  pickFrameColorKey,
} from "@/components/cards/frame-layer";
import {
  basicOnlyFrameFallback,
  describeFrame,
  frameColorWordOn,
  importFrameColorKey,
  type ImportFrameColors,
  resolveImportFrame,
  resolvePublishedFrame,
  type FrameResolution,
} from "@/lib/creator/frame-resolve";
import {
  walkerBackColorKeyOf,
  walkerColourBlocker,
  walkerColourWords,
  walkerFrontPick,
  walkerSwitchToast,
} from "@/lib/creator/walker-front-pair";
import {
  loyaltyFromRulesText,
  keepsStoredMarker,
  resolveLoyaltyRows,
  serializeSagaMarkers,
  serializeLoyalty,
} from "@/lib/cards/face-content";
import {
  keptStationRows,
  sagaRowsForKindSwitch,
  sagaRowsOut,
  structuredRowsUntouched,
  submittedRulesOf,
  type SubmittedRulesOptions,
} from "@/lib/creator/structured-rules";
import { isStationFrame } from "@/lib/cards/station-frame";
import { isLevelerFrame } from "@/lib/cards/leveler-frame";
import { classFrameFits, classFrameOption, classFrameSections, isClassCaseFrame, isTexturedClassLook } from "@/lib/cards/class-frame";
import { isPrototypeFrame } from "@/lib/cards/prototype-frame";
import { isFuseFrame } from "@/lib/cards/fuse-frame";
import { fuseLineOf } from "@/lib/cards/fuse";
import { FUSE_FOLLOW_SETTLE_MS, fuseFollowStep, halvesHoldFuseLine, intendedSecondPartColors, type FuseFollowInputs } from "@/lib/creator/fuse-follow";
import { classCaseBlocked } from "@/lib/creator/class-rows";
import { parseStationText } from "@/lib/cards/station";
import { stationPtChoiceAfterFill } from "@/lib/ai/station-design";
import { basicLandManaKey } from "@/lib/cards/watermark";
import { saveNeedsOf, saveNeedsSentence, type SaveNeed } from "@/lib/creator/save-needs";
import { secondPartWordsFor, secondPartWordsOfCard } from "@/lib/creator/second-part";
import { describeSecondPartLoss, type SecondPartLoss } from "@/lib/creator/second-part-loss";
import { useAutoTagsFollow } from "@/components/creator/use-auto-tags";
import { useImportedBorderFollow } from "@/components/creator/use-imported-border";
import { useLandBackColourFollow, useOffParchmentColour } from "@/components/creator/use-land-back-colour";
import { useGuestDraft, type GuestCardKept, type GuestDraftRole, type GuestPictureUploads } from "@/components/creator/use-guest-draft";
import { GuestGateProvider, GuestPicturesProvider } from "@/components/creator/guest-pictures";
import {
  GUEST_PICTURE_FAILED_REASON,
  GUEST_PICTURE_UPLOADING_REASON,
  GuestCardStaleNote,
  GuestDraftRestoredNotice,
  GuestSaveGate,
  type GuestSaveGateReason,
} from "@/components/creator/guest-save-gate";
import { blobUrlPaths } from "@/lib/creator/guest-draft";
import { trackFunnelEvent } from "@/lib/analytics/funnel-client";
import { useSecondPartFields } from "@/components/creator/use-second-part-fields";
import { revealAndFocusField } from "@/lib/creator/focus-field";
import { resolveFrameProfile, type FrameProfileOverridesMap } from "@/lib/cards/profile-override";
import { frameDrawsNickname } from "@/lib/cards/nickname";
import {
  basicLandSeedForColorKey,
  importedCardTypeForKind,
  isSeedableLandIdentity,
  kindFromCard,
  rowsKindFromCard,
  rowsKindOf,
  shouldClearBasicSeedForTitle,
  toBasicLandIdentity,
  toNonbasicLandIdentity,
  planKindChange,
  followTokenName,
  followTokenTextBox,
  followWalkerRows,
  walkerRowsFrameWhere,
  walkerRowCount,
  TALL_WALKER_MIN_ROWS,
  supertypeEnteringToken,
  supertypeLeavingToken,
  textBoxFrameFor,
  subtypeFrameFor,
  SUBTYPE_DRESS_WORDS,
  subtypesSay,
  templateRefusesKind,
  classCaseFrameFits,
  enchantmentFrameFor,
  snowDressBaseOf,
  enchantmentDressBaseOf,
  isEnchantmentDress,
  isSnowDress,
  kindHasSnowDress,
  saysSnow,
  snowFrameFor,
  wordDressFor,
  isSagaCreatureDress,
  sagaCreatureFrameFor,
  followsEnchantmentDress,
  followsTokenNyxDressIn,
  typeLineHasWord,
  typeWordFrameFor,
  withTypeWord,
  withoutTypeWord,
  kindTypeWord,
  kindSubtypeWord,
  subtypesHaveWord,
  withSubtypeWord,
  withoutSubtypeWord,
  KIND_DEFS,
  layoutKindTypeChoices,
  dfcFrontBodyFor,
  dfcLayoutForCard,
  sagaTwoFacesAvailable,
  dfcLayoutForKind,
  framesForKind,
  type CardKind,
  type FrameColorKey,
  type KindChangePatch,
  type KindChangePlan,
} from "@/lib/creator/card-kinds";
import {
  DEFAULT_DFC_ICON,
  IXALAN_LAND_BACK_BODY,
  colorlessFaceAllowed,
  dfcBackTypeRefusal,
  dfcIconFamilyForBackBody,
  dfcLookOf,
  isBattleFront,
  isSagaFront,
  isDfcBackBody,
  templateHasBackFace,
  templateTakesBackBody,
  withTransformBackShape,
  wornDfcFamily,
  type DfcIconFamily,
} from "@/lib/cards/dfc";
import { savedDfcIconOf } from "@/lib/cards/faces";
import { BATTLE_ONE_FACE_NOTE, battleBackBodyFor, battleBackUnavailableNote } from "@/lib/creator/battle-back";
import { SAGA_TWO_FACES_COLOURLESS, sagaTwoFacesColourMove } from "@/lib/creator/saga-faces";
import { creatorBackBodyFor } from "@/lib/creator/saga-back";
import { dfcAdoptionOffer } from "@/lib/cards/dfc-adopt";
// The emblem kind (TODO 6.23): its entry values and the hidden rarity chips.
import {
  EMBLEM_ENTRY_VALUES,
  DUNGEON_ENTRY_VALUES,
  colorlessFrameFits,
  frameColorKeyForKind,
  isPlainSagaLook,
  kindHidesRarity,
  titleEnteringEmblem,
} from "@/lib/creator/card-kinds";
import {
  defaultTokenFrameIn,
  followTokenHeight,
  isArchTokenFrame,
  newTokenFrame,
  sameTokenFrameText,
  tokenFrameText,
} from "@/lib/creator/token-frame-auto";
import { defaultSagaFrameIn, isSagaLookFrame, isSagaLookToReturnTo, newSagaFrame, sagaLookToReturnTo } from "@/lib/creator/saga-frame-auto";
import { colorChoiceOf } from "@/lib/creator/color-choice";
import { walkerPairOf, walkerTallAvailable } from "@/lib/creator/walker-tall";
import { walkerRowTwinsOf } from "@/lib/cards/walker-row-twins";
import { classLookAvailable, classLookBase, classLookFor, defaultClassFrameIn, newClassFrame } from "@/lib/creator/class-frame-auto";
import { editFrameFollow } from "@/lib/creator/edit-frame-follow";
import { archTallStandIn, m20TokenHeightOf, m20TokenTwinWithoutNyx, tokenHeightOf, tokenTemplate } from "@/lib/cards/token-height";
import {
  blankSecondFaceFor,
  defaultValuesFor,
  isBlankBackFace,
  mergeTag,
  normalizeColorSelection,
  openedForFrame,
  parseSubtypes,
  parseTags,
  remixValuesFrom,
  sagaRowsForFrame,
  sagaRowsFromText,
  watermarkFormValuesFromValue,
} from "@/lib/creator/card-fields";
import { EMPTY_BACK_FACE, type FormValues } from "@/lib/creator/form-types";
import { printedSubtypesOut, subtypesTwinAfter, titleMarkupOut } from "@/lib/creator/markup-fields";
import {
  IMPORT_SETTLE_CAP_MS,
  IMPORT_SETTLE_GESTURES,
  IMPORT_SETTLE_QUIET_MS,
  importBaselineOf,
  importUnchangedPayload,
  matchesBaseline,
  preImportChanges,
  retakenBaseline,
  type ImportBaseline,
} from "@/lib/creator/import-baseline";
import { editBackFacePayload } from "@/lib/creator/back-face-edit";
import { cancelsImplicitSubmit } from "@/lib/creator/enter-key";
import {
  frameAnatomyPatchFor,
  hasMeaningfulChange,
  pickRevisablePayload,
} from "@/lib/creator/revise";
import {
  FRAME_ANATOMY_KEYS,
  type FrameAnatomyStyle,
  frameAnatomyOf,
  importedAnatomy,
  importedFormAnatomy,
  stampForTemplate,
} from "@/lib/cards/anatomy";
import { drawsPartColor, frameGateColors } from "@/lib/cards/part-color";
import { fitArtToWindow } from "@/lib/cards/art-fit";
import { artPositionerWindows } from "@/lib/cards/art-positioner-window";
import {
  ANATOMY_HINTS,
  AnatomyPanel,
  useNicknamePlateFollow,
  useTwoColorPairFollow,
  useSecondPartColorFollow,
} from "@/components/creator/panels/anatomy-panel";
import { cardFormSchemaFor } from "@/lib/creator/form-schema";
import { customSymbolCodesIn, type SymbolMeanings } from "@/lib/symbols/symbol-token";
import { remixSymbolsMessage } from "@/lib/symbols/remix";
import { DEFAULT_CARD_LANG } from "@/lib/cards/collector-fields";
import type { PipOverrides } from "@/lib/pips/override";
import type { Challenge } from "@/lib/challenges/shared";
import {
  buildFieldToStep,
  hasInlineBackFace,
  hidesCost,
  panelConfigFor,
  statVisibility,
  stepLabel,
  visibleSteps,
  LEGACY_STEP_ALIASES,
  STEP_ORDER,
  type StepContext,
  type StepKey,
} from "@/lib/creator/steps";
import { buildCardPath } from "@/lib/cards/utils";
import { CapacityNotice } from "@/components/billing/capacity-notice";
import {
  GlyphCoverageNotice,
  GlyphNoticeAnnouncer,
  UndrawableSymbolNotice,
} from "@/components/creator/glyph-coverage-notice";
import type { CardCapacity } from "@/lib/billing/capacity-copy";
import { creatorLanguageFields, NO_STRONG_LANGUAGE, strongLanguageChoices } from "@/lib/creator/strong-language";
import { isModerationLocked, moderationLockedSavedMessage } from "@/lib/moderation/lock";
import { dungeonDeckMovesMessage } from "@/lib/decks/deck-dungeons";
import { strongLanguageSavedMessage } from "@/lib/moderation/profanity";
import { EXACT_COPY_SAVE_REASON, EXACT_COPY_UNLISTED_MESSAGE } from "@/lib/cards/exact-copy";
import { ExactCopyNotice } from "@/components/creator/exact-copy-notice";
import { frontHasPicture } from "@/lib/cards/card-picture";
import { dungeonRowTone, isDungeonFrame } from "@/lib/cards/dungeon-row";
import { activeDungeonDraft, createDungeonDraftStore, dungeonErrorField, dungeonTextTypeset, type DungeonDraftStore } from "@/lib/creator/dungeon-rooms";
import { DEFAULT_DUNGEON_TONE, DUNGEON_TONE_LABELS, dungeonToneForKey, dungeonToneOf } from "@/lib/cards/dungeon";
import { dungeonMasterKey } from "@/lib/cards/frame-color-key";
import {
  isFramePreviewSave,
  withPreviewFramesParam,
  type CreatorFramePreview,
} from "@/lib/creator/frame-preview";

// ---------------------------------------------------------------------------
// Form values — mirror createCardSchema but typed at the component boundary.
// We intentionally keep "string" for inputs that the form serializes from
// text fields and convert to the schema's optional/empty-as-undefined shape
// at submission time.
// ---------------------------------------------------------------------------

// FormValues / BackFaceFormValues / EMPTY_BACK_FACE now live in
// lib/creator/form-types.ts so the pure step model (lib/creator/steps.ts) can
// reference them without importing this client component.

type CardCreatorFormProps = {
  /** "create" = a blank new card; "edit" = revise `card` in place; "remix" =
   *  a NEW card prefilled from `card` (the parent), linked via parent_card_id
   *  on save. Edit and remix share the REVISE rules: the structural fields
   *  (type, frame, variation, colour, type line, finish, set, deck) are locked
   *  and only content changes (lib/creator/revise.ts). */
  mode: "create" | "edit" | "remix";
  userId: string | null;
  /** Current user's username, if any. Lets the slug helper preview the
   *  canonical `/card/[username]/[slug]` URL the card will live at. Null when
   *  the user is signed out (preview mode) or hasn't picked a username yet. */
  ownerUsername?: string | null;
  gameSystems: GameSystem[];
  /** The card being edited (edit) or remixed from (remix). */
  card?: Card | null;
  /** The current user's decks — the "Add to a deck" box of a new card
   *  (CreatorDeckBox, TODO DK9.3) and the AI dialog's "For a deck" picker.
   *  `null` (the default) hides both. (An edit's box reads the card's decks
   *  itself.) */
  myDecks?: DeckOption[] | null;
  /** Decks for the AI dialog's "For a deck" picker on an edit, which leaves
   *  `myDecks` out (a stored card has no save-time deck). Defaults to
   *  `myDecks`. */
  aiDecks?: DeckOption[] | null;
  /** Pro entitlement for deck-aware AI generation (the AI dialog's "For a
   *  deck" picker renders locked without it). */
  canDesignForDeck?: boolean;
  /** Set when remixing a deck entry (/create?deckCard=…): the form pre-fills
   *  from the entry's Scryfall card on mount, and on save the new card links
   *  back as the entry's proxy before returning to the deck. */
  deckRemix?: DeckRemixContext | null;
  /** Set when one REAL card is customized outside a deck
   *  (/create?printing=…, Bulk Customize's one-card door from the Collection
   *  page or the tool's search): the form pre-fills from that printing on
   *  mount, as a deck entry's does; a collection row's save records the new
   *  card on the row (recordCollectionCustomizedAction). */
  printingPrefill?: PrintingPrefill | null;
  /** Where a save returns to (TODO DK5.5): the deck page at the card being
   *  edited, already whitelisted by the page (lib/decks/return-to.ts
   *  deckReturnPath). Null: where a save always goes. */
  returnTo?: string | null;
  /** Whether ANTHROPIC_API_KEY is set on the server — gates the AI panel. */
  aiConfigured: boolean;
  /** The signed-in user's custom pip icons (server-fetched; {} when none).
   *  Drives the cost picker icons, the live preview, and the pip dialog. */
  pipOverrides?: PipOverrides;
  /** What the signed-in user's own mana symbols mean (`{*CODE}`, PR 3:
   *  lib/pips/queries.ts getSymbolMeanings) — the cost's colour prompt reads
   *  their base colours, and a code that isn't one of them is a field error.
   *  Absent: nothing about them is checked here (the card actions are). */
  symbolMeanings?: SymbolMeanings;
  /** The signed-in user's live symbols the cost picker and the rules
   *  toolbar OFFER (PR 4: lib/symbols/queries.ts listOwnSymbolChoices —
   *  only while the `custom-symbols` tool is open to them). */
  ownSymbols?: readonly OwnSymbolChoice[];
  /** Pre-seeded tag (e.g. a challenge entry tag from /create?tag=…). Merged
   *  into the Tags field — including into a restored draft — so a "Start
   *  designing" CTA always produces an entry that counts. Create mode only. */
  initialTag?: string | null;
  /** A Set Symbol Studio symbol a NEW card starts with ("Use on a card" in
   *  the studio, /create?setSymbol=): its rarity-following set icon, or its
   *  watermark. */
  initialSetSymbol?: { setIconUrl: string | null; watermarkUrl: string | null } | null;
  /** The currently running challenge, if any — powers the Publish panel's
   *  "Enter the challenge" toggle (server-fetched). */
  activeChallenge?: Challenge | null;
  /** Saved-card usage against the plan cap — the warning shown BEFORE a
   *  save that would add a card (create / remix; an edit adds nothing). */
  capacity?: CardCapacity | null;
  /** Prefills the Artist credit on a fresh create with the signed-in user's
   *  profile name (display name, falling back to username). Create mode only,
   *  and only when the field would otherwise be blank — never overrides an
   *  edit, a restored draft, or an imported value. */
  defaultArtistCredit?: string;
  /** Verified (template/color) combo keys from frame_reviews — special
   *  layouts publish per color once verified in /admin/frame-compare. In an
   *  admin's frame preview these are verified ∪ previewed (the picker's
   *  set); `framePreview.publishedKeys` keeps the real verified set. */
  verifiedFrameKeys?: string[];
  /** An admin's frame preview (TODO Phase 2, server-decided): the real
   *  verified set (AI keeps using it; a save outside it is a private,
   *  flagged preview), the URL param to keep across the create → edit hop,
   *  and a walk through the stepper to prefill. Null for everyone else. */
  framePreview?: CreatorFramePreview | null;
  /** Admin frame-layout overrides (server-fetched) — keeps the editor's
   *  live preview identical to the gallery render and the bake. */
  profileOverrides?: FrameProfileOverridesMap | null;
  /** Plus / Pro / comp / admin — the rule downloads use
   *  (entitlements.removeWatermark). Drives the Subscriber step, the
   *  watermark defaults on creatures/spells, and the preview's brand mark
   *  (owner decision 2026-09-17: subscribers preview their downloads). */
  isPaid?: boolean;
  /** The account's footer mark (profiles.export_watermark_text) — the
   *  prefill for a new card's per-card footer_text. */
  defaultFooterText?: string | null;
  /** "stepper" (shipped) or the lab's "canvas" — the centred live preview
   *  with clickable regions (lib/creator/lab-shared.ts). */
  layout?: CreatorLayout;
  /** A guest's card (TODO HM3, components/creator/use-guest-draft.ts):
   *  "guest" = the signed-out creator, which keeps the card in this browser
   *  and asks for an account at Save; "restore" = the signed-in plain
   *  create, which puts such a card back. Absent everywhere else. */
  guestDraft?: GuestDraftRole | null;
};

// Step membership + field→step routing now live in lib/creator/steps.ts (pure
// + unit-tested) so the form and the tests derive the same frame-aware flow.

// Panel JSX lives in components/creator/panels/* (one client component per
// panel); shared presentational helpers in field-group.tsx + frame-pickers.tsx;
// pure field helpers in lib/creator/card-fields.ts. This orchestrator owns the
// form instance, panel navigation, submit, the unsaved-changes guard and
// the preview.
//
// Save model (owner decision 2026-09-16): NOTHING is saved automatically.
// A card is written only when the user clicks Save; "Save as a draft" on
// the Publish step forces it private (and needs only a title). Leaving the
// editor with changes asks first (unsaved-changes-guard.tsx).

// The URL is read once per render via useSyncExternalStore; it never
// changes underneath the form, so there is nothing to subscribe to.
const subscribeToNothing = () => () => {};

/** The live preview, drawn again only when its props say something new
 *  (TODO 3b.9: `previewProps` is kept by identity while it holds the same
 *  data — useStableValue). */
const MemoCardPreview = memo(CardPreview);

// Icons for the xl+ vertical step rail (one per StepKey; the "layout" panel's
// dynamic labels — Adventure / Back face / Flip side — all read as Layers).
const STEP_RAIL_ICONS: Record<string, React.ReactNode> = {
  card: <Layers aria-hidden />,
  identity: <IdCard aria-hidden />,
  text: <ScrollText aria-hidden />,
  seticon: <Stamp aria-hidden />,
  subscriber: <Crown aria-hidden />,
  publish: <Send aria-hidden />,
};

/** Shown when a save request throws instead of answering: the editor stays
 *  mounted with the card exactly as the user left it (TODO 3b.1). Neutral on
 *  purpose — the cause may be the connection, a server error or a stale
 *  action id after a deploy, where only a reload helps. */
const SAVE_REQUEST_FAILED =
  "The save didn't go through. Your card is still here — try Save again; if it keeps failing, copy your text and reload the page.";

/** How long the guest's sign-up dialog waits for the card's write before it
 *  opens anyway (TODO HM3). */
const GATE_FLUSH_WAIT_MS = 400;

/** Structural equality of two form-value snapshots (plain JSON-like data:
 *  strings, numbers, booleans, arrays, objects). */
function sameFormState(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  return keysA.every((key) =>
    sameFormState(
      (a as Record<string, unknown>)[key],
      (b as Record<string, unknown>)[key],
    ),
  );
}

/** The card types' labels, for a toast. */
const CARD_TYPE_LABEL: Partial<Record<string, string>> = Object.fromEntries(
  CARD_TYPE_OPTIONS.map((option) => [option.value, option.label.toLowerCase()]),
);

/** The line above the Save button while the card still needs something
 *  (TODO 5.14): the same sentence as before — "Add a title, artwork and
 *  the back face's name to enable Save." — with each item a link that opens
 *  its step and puts the focus in its field. A real list, laid out inline;
 *  the items come from the rule that disables Save (saveNeedsOf), never a
 *  second list. */
function SaveNeedsLine({
  needs,
  stepLabelFor,
  onGo,
  hasFieldFor,
  faceGroups = null,
}: {
  needs: readonly SaveNeed[];
  stepLabelFor: (field: string) => string;
  onGo: (field: string) => void;
  /** False for an item the creator has no field for on this card (the name
   *  of a back face kept on a one-part frame — a legacy double-faced back,
   *  a battle's): it is listed as plain words, never a link to nowhere. */
  hasFieldFor: (field: SaveNeed["field"]) => boolean;
  /** Face tabs (TODO 5.14): the same items grouped per face — "Front face
   *  — a title, artwork · Back face — artwork" — each link selecting its
   *  face's tab as well as its step. Null on every card without the
   *  switch: the sentence below, as before. */
  faceGroups?: FaceNeedGroup[] | null;
}) {
  if (faceGroups) {
    return (
      <div role="status" data-testid="save-needs" data-by-face className="text-xs leading-5 text-gold">
        Still needed to save:{" "}
        <ul className="inline" aria-label="Still needed before saving">
          {faceGroups.map((group, g) => (
            <li key={group.face} className="inline" data-face-group={group.face}>
              <span className="font-semibold">{group.label}</span> —{" "}
              {group.needs.map((need, i) => {
                const step = stepLabelFor(need.field);
                const words = needLabelInGroup(need);
                return (
                  <span key={need.id}>
                    <button
                      type="button"
                      data-need={need.id}
                      aria-label={`${group.label}: ${words} — go to this field on the ${group.label} tab${step ? ` of the ${step} step` : ""}`}
                      title={`Go to this field on the ${group.label} tab${step ? ` of the ${step} step` : ""}`}
                      onClick={() => onGo(need.field)}
                      className="rounded-sm font-medium underline decoration-gold/60 underline-offset-2 hover:decoration-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
                    >
                      {words}
                    </button>
                    {i < group.needs.length - 2 ? ", " : i === group.needs.length - 2 ? " and " : ""}
                  </span>
                );
              })}
              {g < faceGroups.length - 1 ? " · " : "."}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div role="status" data-testid="save-needs" className="text-xs leading-5 text-gold">
      Add{" "}
      <ul className="inline" aria-label="Still needed before saving">
        {needs.map((need, i) => {
          const step = stepLabelFor(need.field);
          return (
            <li key={need.id} className="inline">
              {hasFieldFor(need.field) ? (
                <button
                  type="button"
                  data-need={need.id}
                  // The visible words first, then where the link goes.
                  aria-label={`${need.label} — go to this field${step ? ` on the ${step} step` : ""}`}
                  title={step ? `Go to this field on the ${step} step` : "Go to this field"}
                  onClick={() => onGo(need.field)}
                  className="rounded-sm font-medium underline decoration-gold/60 underline-offset-2 hover:decoration-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
                >
                  {need.label}
                </button>
              ) : (
                <span
                  data-need={need.id}
                  data-no-field
                  title="This card's frame has no field for it. A private draft can be saved without it."
                >
                  {need.label}
                </span>
              )}
              {i < needs.length - 2 ? ", " : i === needs.length - 2 ? " and " : ""}
            </li>
          );
        })}
      </ul>{" "}
      to enable Save.
    </div>
  );
}

/** The form field name of a saga row's chapter-number group — what the row
 *  editor's group carries as `data-field-anchor`. */
const sagaNumeralsField = (row: number) => `saga_chapters.${row}.numerals`;

/** The saga rows (indices, in order) whose chapter numbers hold an error. */
function sagaNumeralsErrorRows(errors: unknown): number[] {
  const rows = (errors as { saga_chapters?: unknown } | null | undefined)?.saga_chapters;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row, index) =>
    row && typeof row === "object" && (row as { numerals?: unknown }).numerals ? [index] : [],
  );
}

/** The line above Save after a save a saga row's chapter numbers blocked:
 *  each such row a link that opens its step and puts the focus on its
 *  chapter group — the "still needed" links' behaviour (SaveNeedsLine), for
 *  something Save found rather than something that disables it. NOT a live
 *  region: the row's own message is the alert, and it has spoken. */
function SaveBlockedRowsLine({
  rows,
  stepLabel: step,
  onGo,
}: {
  rows: readonly number[];
  stepLabel: string;
  onGo: (field: string) => void;
}) {
  return (
    <div data-testid="save-blocked-rows" className="text-xs leading-5 text-gold">
      Not saved — check the chapters of{" "}
      <ul className="inline" aria-label="Chapter rows to check before saving">
        {rows.map((row, i) => (
          <li key={row} className="inline">
            <button
              type="button"
              data-row={row}
              aria-label={`row ${row + 1} — go to its chapters${step ? ` on the ${step} step` : ""}`}
              title={step ? `Go to this row on the ${step} step` : "Go to this row"}
              onClick={() => onGo(sagaNumeralsField(row))}
              className="rounded-sm font-medium underline decoration-gold/60 underline-offset-2 hover:decoration-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
            >
              row {row + 1}
            </button>
            {i < rows.length - 2 ? ", " : i === rows.length - 2 ? " and " : ""}
          </li>
        ))}
      </ul>
      .
    </div>
  );
}

/** A server action's field-error key → the form field that shows it, where
 *  the two differ: the subtypes' styled twin (`printed_subtypes`, refused by
 *  an edit's markup-twins.ts check) is the Subtypes field's. */
const SERVER_FIELD_ALIASES: Readonly<Record<string, string>> = { printed_subtypes: "subtypes_text" };

/** The first message in a (nested) react-hook-form errors object, or in a
 *  server action's flat `fieldErrors` map. */
function firstErrorMessage(errors: unknown): string | null {
  if (typeof errors === "string") return errors || null;
  if (!errors || typeof errors !== "object") return null;
  const message = (errors as { message?: unknown }).message;
  if (typeof message === "string" && message) return message;
  for (const [key, value] of Object.entries(errors)) {
    if (["ref", "message", "type", "types"].includes(key)) continue;
    const nested = firstErrorMessage(value);
    if (nested) return nested;
  }
  return null;
}

/** A saga's rows seeded from a text that ARRIVES (an import, an AI fill, a
 *  kind switch) on `template` — the editors' six-row cap applied (the
 *  server refuses more) — and what a frame move re-reads them with
 *  (TODO 4.5d: lib/creator/card-fields.ts sagaRowsFromText). */
/** The subtype follow's key (the Vehicle frame, TODO 4.5c; the station
 *  frames, 4.27a; the Class and Case, 4.5e): the kind and the dress words
 *  the subtypes say. The follow (its effect) and settleTokenTextFollow write
 *  the SAME shape. Main's settle wrote `subtypesSay(…, "Vehicle")` alone, so
 *  the key never matched and every import, restored draft or AI fill whose
 *  subtypes said a dress word was followed AGAIN, off the frame it came
 *  with (TODO 4.5e PR 3's check: an imported Class re-moved onto `class`). */
function subtypeDressKeyOf(kind: string, subtypes: readonly string[]): string {
  return `${kind}|${SUBTYPE_DRESS_WORDS.filter((word) => subtypesSay(subtypes, word)).join("+")}`;
}

function sagaSeedFor(
  rulesText: string | null | undefined,
  template: string | null | undefined,
): Pick<FormValues, "saga_intro" | "saga_chapters" | "saga_creature_text"> {
  const rows = sagaRowsFromText(rulesText, template);
  return { ...rows, saga_chapters: rows.saga_chapters.slice(0, 6) };
}

/** A basic-only frame (the full-art basic land, TODO 0.26) can't draw a
 *  nonbasic land's rules. When the card stops being a basic land (Land type
 *  → Nonbasic, or a rename that clears the basic seed), move it to the land
 *  frame that frame is a variation of and say so, instead of leaving a
 *  disabled chip selected and a Save the server refuses. */
function leaveBasicOnlyFrame(
  form: Pick<UseFormReturn<FormValues>, "getValues" | "setValue" | "clearErrors">,
  verifiedFrameKeys: readonly string[],
) {
  const current = normalizeFrameTemplate(form.getValues("frame_style.template"));
  const fallback = basicOnlyFrameFallback(
    current,
    pickFrameColorKey(form.getValues("color_identity")) as FrameColorKey,
    new Set(verifiedFrameKeys),
  );
  if (!fallback) return;
  form.setValue("frame_style.template", fallback, { shouldDirty: true });
  form.clearErrors("frame_style");
  toast.info(
    `The ${describeFrame(current)} frame is for basic lands — switched to ${describeFrame(fallback)}.`,
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CardCreatorForm({
  mode,
  userId,
  ownerUsername = null,
  gameSystems,
  card,
  myDecks = null,
  aiDecks = null,
  canDesignForDeck = false,
  deckRemix = null,
  printingPrefill = null,
  returnTo = null,
  aiConfigured,
  pipOverrides = {},
  symbolMeanings,
  ownSymbols,
  initialTag = null,
  initialSetSymbol = null,
  capacity = null,
  activeChallenge = null,
  defaultArtistCredit = "",
  verifiedFrameKeys = [],
  framePreview = null,
  profileOverrides = null,
  isPaid = false,
  defaultFooterText = null,
  layout = "stepper",
  guestDraft = null,
}: CardCreatorFormProps) {
  // The real verified set: the AI dialog offers only these (AI jobs resolve
  // their frames on the server from the same set) — never an admin's
  // previewed frames.
  const publishedFrameKeys = framePreview?.publishedKeys ?? verifiedFrameKeys;
  const router = useRouter();
  const upgrade = useUpgradeModal();
  const confirmSpend = useCreditConfirm();
  // A signed-out visitor building a card (TODO HM3; readOnly below).
  const guestEditing = !userId && guestDraft === "guest";
  // The guest creator's "save needs an account" dialog — Save, or an AI
  // button (credits belong to an account). The card is written to this
  // browser before it opens, and the dialog says whether it was kept (a
  // write that takes too long reads as kept: it is still on its way).
  const [saveGate, setSaveGate] = useState<GuestSaveGateReason | null>(null);
  const [saveGateKept, setSaveGateKept] = useState<GuestCardKept>("kept");
  const flushGuestDraftRef = useRef<() => Promise<GuestCardKept>>(async () => "kept");
  const openSaveGate = (reason: GuestSaveGateReason) => {
    trackFunnelEvent("guest_save_gate", { reason });
    void Promise.race([
      flushGuestDraftRef.current().catch((): GuestCardKept => "not-kept"),
      new Promise<GuestCardKept>((resolve) => setTimeout(() => resolve("kept"), GATE_FLUSH_WAIT_MS)),
    ]).then((kept) => {
      setSaveGateKept(kept);
      setSaveGate(reason);
    });
  };
  const [isSubmitting, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  // Why the unsaved-changes dialog's save didn't happen (shown in the
  // dialog, which stays open — TODO 3b.5).
  const [leaveSaveError, setLeaveSaveError] = useState<string | null>(null);
  // Unsaved-changes guard. Armed from the form's dirty state below (a
  // mirrored ref-free flag, since useForm is created after this hook), and
  // whenever an AI request is spending a credit (owner decision 2026-09-17:
  // leaving mid-generation used to lose the credit silently).
  const [guardArmed, setGuardArmed] = useState(false);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [fillPhase, setFillPhase] = useState<null | "designing" | "painting" | "painting-back">(
    null,
  );
  const aiBusy = fillPhase !== null || ideasBusy;
  const guard = useUnsavedChangesGuard({
    enabled: Boolean(userId) && (guardArmed || aiBusy),
  });
  // Active step index into the dynamic `steps` list (see below). Clamped on
  // read so it stays valid when the visible steps shrink (e.g. a DFC is removed).
  // The create→edit redirect carries ?step=<key> so saving doesn't bounce
  // the user back to the first step. Read through useSyncExternalStore so
  // the server snapshot ("" → step 0) and the client's real URL can differ
  // WITHOUT a hydration error (reading window.location in a useState
  // initializer threw one on every ?step= URL). Resolved against this
  // mode's step order (edit/remix have no Card step); visibleSteps clamps
  // the index if the step isn't visible for this card.
  const urlSearch = useSyncExternalStore(
    subscribeToNothing,
    () => window.location.search,
    () => "",
  );
  const urlStepIndex = useMemo(() => {
    const want = new URLSearchParams(urlSearch).get("step");
    if (!want) return 0;
    const resolved = (LEGACY_STEP_ALIASES[want] ?? want) as StepKey;
    const order =
      mode === "create" ? STEP_ORDER : STEP_ORDER.filter((k) => k !== "card");
    const i = order.indexOf(resolved);
    return i >= 0 ? i : 0;
  }, [urlSearch, mode]);
  // null = "still on the URL's landing step"; any navigation overrides it.
  const [currentOverride, setCurrent] = useState<number | null>(null);
  const current = currentOverride ?? urlStepIndex;
  // Stable handle to the latest step-navigation fn, so the once-registered
  // custom-event listeners (start-with hero) always call current logic.
  const goToStepKeyRef = useRef<(key: StepKey) => void>(() => {});
  // Per-field "Generate with AI" dialog. `fillDefaults` is the tick-set the
  // opening entry point asks for (hero = everything, the Identity button =
  // art + title, the Text step = its own fields); `fillPhase` blocks the
  // form while a run is in flight — the user waits for the result.
  const [aiFillOpen, setAiFillOpen] = useState(false);
  const [fillDefaults, setFillDefaults] = useState<CardFillField[]>(
    FILL_PRESETS.all,
  );
  // Which creator a fill belongs to — an unclaimed result is only offered
  // back on the matching page (app/api/ai/card-fill).
  const fillScope =
    mode === "edit" && card
      ? `card:${card.id}`
      : mode === "remix" && card
        ? `remix:${card.id}`
        : "create";
  const claimFill = (jobId: string) => {
    void fetch("/api/ai/card-fill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId }),
    }).catch(() => {});
  };
  // The control that opened the fill dialog — the focus goes back to it
  // when a run ends (handleAiFill's finally).
  const fillOpenerRef = useRef<HTMLElement | null>(null);
  const openFill = (fields: CardFillField[]) => {
    if (!userId) {
      if (guestEditing) openSaveGate("ai");
      else toast.error("Sign in to generate with AI.");
      return;
    }
    fillOpenerRef.current =
      typeof document !== "undefined" && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setFillDefaults(fields);
    setAiFillOpen(true);
  };
  const openFillRef = useRef(openFill);
  const openSaveGateRef = useRef(openSaveGate);
  useEffect(() => {
    openFillRef.current = openFill;
    openSaveGateRef.current = openSaveGate;
  });
  // The guest creator's account-only controls open the same dialog
  // (components/creator/guest-pictures.tsx); null when signed in.
  const guestGate = useMemo(
    () => (guestEditing ? (reason: GuestSaveGateReason) => openSaveGateRef.current(reason) : null),
    [guestEditing],
  );
  // Tracks the source card when the user seeds the form from Scryfall.
  // Surfaces as a chip near the save bar so the user remembers they need
  // to make the card their own before publishing.
  const [remixSource, setRemixSource] = useState<{
    name: string;
    scryfallUri: string | null;
  } | null>(null);
  // The values the last import landed with, once the form's own automatic
  // steps have run on them (TODO DK2.5): a new card's save says whether it
  // is still exactly that (lib/creator/import-baseline.ts). Re-taken on
  // every value change while `importBaselineOpen` — the settle window,
  // closed by a quiet spell, any user gesture on the page, or a writer the
  // maker sets off (closeImportBaseline).
  const [importBaseline, setImportBaseline] = useState<ImportBaseline | null>(null);
  const importBaselineOpen = useRef(false);
  const importSettle = useRef<{ firstCommitAt: number | null; timer: ReturnType<typeof setTimeout> | null }>({
    firstCommitAt: null,
    timer: null,
  });
  // Session-only import facts (never saved): the Card step's "Frame
  // substituted (imported …)" chip while the card sits on a frame that
  // isn't the printing's own (TODO 1.5), and the Art step's note on
  // Scryfall's cropped art while the imported art is still in place
  // (TODO 1.18). Any user frame or kind change clears the chip.
  const [frameSubstitution, setFrameSubstitution] =
    useState<FrameSubstitution | null>(null);
  const [importedArtOrigin, setImportedArtOrigin] =
    useState<ImportedArtOrigin | null>(null);
  // True while the deck-remix deep link is fetching + applying the original
  // card (data + artwork) — drives the preview spinner overlay.
  const [deckRemixImporting, setDeckRemixImporting] = useState(false);
  // Scryfall dialog open state is lifted into the form so the start-with
  // hero on /create and the global command palette can open it via custom
  // DOM events. The dialog itself is rendered once below with `hideTrigger`.
  const [scryfallOpen, setScryfallOpen] = useState(false);
  // Post-publish share prompt. UGC shares convert best at the "look what I
  // made" moment (share research behind PR #192), so a FIRST publish opens
  // the share dialog right here — the redirect to the card's public page
  // waits until it closes. Re-saves of an already-public card skip it.
  const [postSaveShare, setPostSaveShare] = useState<{
    title: string;
    cardId: string;
    cardPath: string;
    /** Whether the deferred navigation replaces history (create mode) or
     *  pushes (edit mode) — mirrors the pre-prompt redirect behavior. */
    replace: boolean;
  } | null>(null);
  const [ideasOpen, setIdeasOpen] = useState(false);
  // Which face the live preview shows. On a card with Face tabs (a
  // Transform or Modal double-faced card, TODO 5.14) this IS the selected
  // tab — the one source of "which face": the steps edit it, the preview
  // shows it large, and nothing changes it but the switch, the preview's
  // small other face and a link or an error that names a field of the
  // other face. On every other card it is the preview's own turn (a legacy
  // back flips by a click on the card, as before).
  const [previewFace, setPreviewFace] = useState<"front" | "back">("front");

  // Listen for hero/palette custom events. Each event is fire-and-forget
  // — no payload, just a signal to perform a UI action.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const openScryfall = () => {
      if (!userId) {
        // Imports belong to an account: the guest's sign-up dialog (TODO HM3).
        if (guestEditing) openSaveGateRef.current("import");
        return;
      }
      setScryfallOpen(true);
    };
    const generateRandom = () => openFillRef.current(FILL_PRESETS.all);
    const openIdeas = () => {
      if (!userId) {
        if (guestEditing) openSaveGateRef.current("ai");
        else toast.error("Sign in to use the idea generator.");
        return;
      }
      setIdeasOpen(true);
    };
    const scrollToForm = () => {
      document
        .getElementById(FORM_SCROLL_TARGET_ID)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener(CARDFORGE_EVENTS.openScryfall, openScryfall);
    window.addEventListener(CARDFORGE_EVENTS.generateRandom, generateRandom);
    window.addEventListener(CARDFORGE_EVENTS.openIdeas, openIdeas);
    window.addEventListener(CARDFORGE_EVENTS.scrollToForm, scrollToForm);
    return () => {
      window.removeEventListener(CARDFORGE_EVENTS.openScryfall, openScryfall);
      window.removeEventListener(CARDFORGE_EVENTS.generateRandom, generateRandom);
      window.removeEventListener(CARDFORGE_EVENTS.openIdeas, openIdeas);
      window.removeEventListener(CARDFORGE_EVENTS.scrollToForm, scrollToForm);
    };
  }, [userId, guestEditing]);

  const defaults = useMemo(() => {
    const viewer = { paid: isPaid, footerText: defaultFooterText };
    // A remix saves a NEW card, and a new card's text is set as print sets
    // it (TODO 6.11) — so its starting values already are, and the preview
    // shows what the save will store. An edit starts on the stored text.
    const base =
      mode === "remix" && card
        ? printTypographyPatch(remixValuesFrom(card, gameSystems, viewer))
        : defaultValuesFor(card, gameSystems, viewer);
    // Seed the challenge tag for fresh creates (edits keep the card's tags).
    if (initialTag && !card) {
      base.tags_text = mergeTag(base.tags_text, initialTag);
    }
    // Prefill Artist credit with the user's profile name on a fresh create,
    // only when nothing else already filled it (defaultValuesFor leaves it "").
    if (defaultArtistCredit && !card && !base.artist_credit) {
      base.artist_credit = defaultArtistCredit;
    }
    // A studio symbol, on a new card only (an edit keeps the card's own).
    if (initialSetSymbol && !card) {
      if (initialSetSymbol.setIconUrl) {
        base.set_icon_url = initialSetSymbol.setIconUrl;
        base.set_icon_code = "";
      }
      if (initialSetSymbol.watermarkUrl) {
        base.watermark = { kind: "custom", key: "", url: initialSetSymbol.watermarkUrl, size: "normal", opacity: null };
      }
    }
    return base;
  }, [mode, card, gameSystems, initialTag, defaultArtistCredit, isPaid, defaultFooterText, initialSetSymbol]);

  // The full methods object is spread into <FormProvider> below so the step
  // components can reach the same form instance via useFormContext().
  // Client-side mirror of the server's createCardSchema limits
  // (lib/creator/form-schema.ts) — the same jump-to-errored-step handling
  // covers both: handleSubmit's error callback fires for resolver failures,
  // and applyFieldErrors covers anything only the server can know.
  // An edit's schema knows the rows the form opened with: a walker / saga
  // whose rows the maker did not touch saves its stored text unchanged, so
  // nothing about them blocks the save (lib/creator/form-schema.ts).
  // …and the back body the save will store (TODO 5.5 (b), PR 2): the
  // verified keys and an edit's stored back, as the live preview derives it.
  const formBackBody = useMemo(
    () => ({
      mode,
      verifiedKeys: new Set(verifiedFrameKeys),
      storedBackTemplate: (card?.back_face as { frame_style?: { template?: string } | null } | null | undefined)?.frame_style?.template ?? null,
      storedFamily: card ? savedDfcIconOf({ frameStyle: (card.frame_style as FrameStyle | null) ?? undefined }) : null,
    }),
    [mode, verifiedFrameKeys, card],
  );
  // …and the owner's own symbols (PR 3): an edit never asks about a code
  // its stored card already named.
  const formSymbols = useMemo(
    () =>
      symbolMeanings
        ? {
            meanings: symbolMeanings,
            opened: new Set(mode === "edit" && card ? customSymbolCodesIn(JSON.stringify(card)) : []),
          }
        : null,
    [symbolMeanings, mode, card],
  );
  // …and whether a save goes private whatever the Publish step says
  // (saveForcedPrivate, below — it reads the language context, built after
  // the form): such a save needs no second part's name. (A holder object,
  // not a ref, as aiOrigins below: the schema is built during render.)
  const [forcedPrivateHolder] = useState(() => new Map<"of", (values: FormValues) => boolean>());
  // …and the Prototype row's draft (TODO 4.7, #863 round 2): an emptied
  // cost, power or toughness is the row's own state, which the save reads —
  // never the line the row no longer shows saved without a word.
  const [prototypeDraftStore] = useState<PrototypeDraftStore>(createPrototypeDraftStore);
  // …and the dungeon room editor's doc (TODO 4.86, #920 round 2): a room's
  // name box emptied or given another room's name is the editor's own
  // state (the text keeps the room's last name meanwhile), which the save
  // reads — never a card saved under a name its box no longer shows.
  const [dungeonDraftStore] = useState<DungeonDraftStore>(createDungeonDraftStore);
  const formResolver = useMemo(
    () =>
      zodResolver(
        cardFormSchemaFor(
          // (…read for the frame the card is on now: a saga moved on or off
          // the saga creature frame, TODO 4.5d — card-fields openedForFrame.)
          mode === "edit" ? (values: FormValues) => openedForFrame(defaults, card, values.frame_style?.template) : null,
          formBackBody,
          formSymbols,
          (values: FormValues) => forcedPrivateHolder.get("of")?.(values) ?? false,
          (values: FormValues) => activePrototypeDraft(prototypeDraftStore.get(), values.rules_text),
          (values: FormValues) => activeDungeonDraft(dungeonDraftStore.get(), values.rules_text),
        ),
      ),
    [mode, defaults, card, formBackBody, formSymbols, forcedPrivateHolder, prototypeDraftStore, dungeonDraftStore],
  );
  const methods = useForm<FormValues>({
    defaultValues: defaults,
    resolver: formResolver,
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const {
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    getValues,
    getFieldState,
    control,
    reset,
    subscribe,
    formState: { errors, isDirty, dirtyFields },
  } = methods;
  // Arm the guard whenever the form becomes dirty (RHF's subscribe API runs
  // outside React's render/effect cycle, so no setState-in-effect).
  useEffect(
    () =>
      subscribe({
        formState: { isDirty: true },
        callback: ({ isDirty: dirty }) => setGuardArmed(Boolean(dirty)),
      }),
    [subscribe],
  );
  // An import's automatic steps (the art's fit, the frame follows, anatomy
  // and kind defaults) all write the form in effects within a render or two
  // of the import: the import baseline (TODO DK2.5) follows every value
  // change while its settle window is open. The window shuts on a quiet
  // spell (armSettleAfterCommit, the LAST effect of this component: no
  // render for IMPORT_SETTLE_QUIET_MS, capped), on any user gesture anywhere
  // on the page (window capture: a drag-pan, a Shift+wheel zoom, a dropped
  // or pasted picture never pass through the form's own events) and in
  // every writer the maker sets off without one.
  const closeImportBaseline = useCallback(() => {
    importBaselineOpen.current = false;
    const settle = importSettle.current;
    if (settle.timer !== null) clearTimeout(settle.timer);
    settle.timer = null;
  }, []);
  /** "Fill from the printing" (the Set & collector info step) wrote the
   *  collector line of the card's OWN source printing: on an import that
   *  was untouched until then, that line is the import's, so the baseline
   *  takes it (an edited card stays edited). */
  const retakeAfterPrintingFill = (before: FormValues, scryfallId: string) => {
    const after = getValues();
    setImportBaseline((prev) =>
      prev && prev.scryfallId === scryfallId.trim() && matchesBaseline(prev, before) ? retakenBaseline(prev, after) : prev,
    );
  };
  /** An import landed: its baseline, and the settle window open on it. */
  const openImportBaseline = useCallback(
    (baseline: ImportBaseline | null) => {
      closeImportBaseline();
      setImportBaseline(baseline);
      if (!baseline) return;
      importBaselineOpen.current = true;
      // The quiet spell counts from the import's first commit (below).
      importSettle.current.firstCommitAt = null;
    },
    [closeImportBaseline],
  );
  useEffect(
    () =>
      subscribe({
        formState: { values: true },
        callback: () => {
          if (!importBaselineOpen.current) return;
          const values = getValues();
          setImportBaseline((prev) => retakenBaseline(prev, values));
        },
      }),
    [subscribe, getValues],
  );
  useEffect(() => {
    for (const type of IMPORT_SETTLE_GESTURES) window.addEventListener(type, closeImportBaseline, { capture: true });
    return () => {
      for (const type of IMPORT_SETTLE_GESTURES) window.removeEventListener(type, closeImportBaseline, { capture: true });
      closeImportBaseline();
    };
  }, [closeImportBaseline]);

  // Signed-out visitors MAKE a card in the guest creator (TODO HM3, owner
  // 2026-11-04 — it reversed 2026-09-16's look-only creator): every step and
  // the live preview work, the card waits in this browser, and Save asks for
  // an account. Anywhere else a signed-out form is read-only: the panels are
  // inert under the sign-up gate.
  const readOnly = !userId && !guestEditing;

  // Revise = edit or remix of an existing card. The Card step is gone and
  // the structural fields are read-only (LockedSummary); the submit path
  // only ever sends the revisable subset (lib/creator/revise.ts).
  const isRevise = mode !== "create";
  const isEdit = mode === "edit";
  const isRemix = mode === "remix";

  // Reset only when the SAVED card actually changes (navigating between
  // cards, or fresh server truth after our own save) — never on mere prop
  // identity churn. router.refresh() re-renders the page with brand-new
  // card/gameSystems objects every time; resetting on those wiped
  // live edits "randomly" while users were typing.
  //
  // Fresh truth for the SAME card while the user has unsaved edits (they
  // typed on while our own save's refresh was landing) rebases the form
  // instead: server values become the baseline, the on-screen values and
  // their dirty state stay (TODO 3b.6 — a blind reset wiped every
  // keystroke typed in that window). Another card always resets.
  const resetKey = card ? `${card.id}:${card.updated_at}` : "new";
  const resetCardId = card?.id ?? null;
  const lastReset = useRef({ key: resetKey, cardId: resetCardId });
  // The footer mark the ROW holds as far as this form knows — what an edit
  // compares its field with before sending it (onSubmit): the stored card's
  // footer, or the profile default shown on a NULL row, as the card arrived;
  // then what a save of this session sent. It follows the CARD (resetKey),
  // never prop churn: a profile default changed elsewhere must not make an
  // untouched field read as edited, and `defaults` is still the card as it
  // OPENED until the refresh after a save arrives (a footer typed, saved,
  // then put back and saved again inside that window read as untouched, and
  // stayed).
  const [footerBaseline, setFooterBaseline] = useState(() => ({
    key: resetKey,
    text: defaults.footer_text.trim(),
  }));
  // The card (resetKey) a save of this session went out for: until the
  // refresh after it arrives, `defaults` and `card` are still the card as it
  // OPENED, not the row (onSubmit: face_content is never left out then).
  const [savedUnderKey, setSavedUnderKey] = useState<string | null>(null);
  // The card (resetKey) a save of this session SENT a back face for (TODO
  // 3b.29): until the refresh after it lands, the row's back may no longer
  // be `card.back_face`. A save that left the back out (an untouched legacy
  // back) is not counted — the row's back is still the stored one, and a
  // save that leaves `updated_at` alone never moves resetKey (#629 check).
  const [backSentUnderKey, setBackSentUnderKey] = useState<string | null>(null);
  if (footerBaseline.key !== resetKey) {
    setFooterBaseline({ key: resetKey, text: defaults.footer_text.trim() });
  }
  // The nickname the ROW holds as far as this form knows (TODO 6.3) — the
  // footer's rule: an edit sends the field only when it differs from it, so
  // a card without one (every card before 0141) never carries the key, and
  // it follows a save of this session, never prop churn.
  const [nicknameBaseline, setNicknameBaseline] = useState(() => ({
    key: resetKey,
    text: (defaults.nickname ?? "").trim(),
  }));
  if (nicknameBaseline.key !== resetKey) {
    setNicknameBaseline({ key: resetKey, text: (defaults.nickname ?? "").trim() });
  }
  // The name's italic twin the ROW holds as far as this form knows (italic
  // text, migration 0219) — the nickname's rule: an edit sends it only when
  // it differs (null when the styling was taken off), so a card without one
  // never carries the key, and it follows a save of this session.
  const [titleMarkupBaseline, setTitleMarkupBaseline] = useState(() => ({
    key: resetKey,
    text: titleMarkupOut(defaults.title, defaults.title_markup),
  }));
  if (titleMarkupBaseline.key !== resetKey) {
    setTitleMarkupBaseline({ key: resetKey, text: titleMarkupOut(defaults.title, defaults.title_markup) });
  }
  // …and the subtypes' (TODO 6.31 follow-up): their words are locked on an
  // edit, their styling is not — the same rule (an edit sends it only when
  // it differs; null takes it off). Read as the save reads it
  // (printedSubtypesOut), so an untouched card never carries the key.
  const [printedSubtypesBaseline, setPrintedSubtypesBaseline] = useState(() => ({
    key: resetKey,
    text: printedSubtypesOut(defaults.subtypes_markup, parseSubtypes(defaults.subtypes_text)),
  }));
  if (printedSubtypesBaseline.key !== resetKey) {
    setPrintedSubtypesBaseline({
      key: resetKey,
      text: printedSubtypesOut(defaults.subtypes_markup, parseSubtypes(defaults.subtypes_text)),
    });
  }
  // A remix's one nickname clear (owner N3, "Clear once"): spent by the
  // first rename — by hand (clearRemixNicknameOnRename), an idea or a fill.
  const remixNicknameClearedRef = useRef(false);
  // What AI wrote into this form, part by part (TODO CP1,
  // lib/cards/ai-provenance.ts): an AI fill or idea records the parts it
  // wrote; a save CLAIMS those whose value is still exactly the AI's, and
  // the server keeps a claim only where its receipt holds the same text. A
  // part the maker rewrote is simply no longer claimed — no reset needed.
  // (A holder object, not a ref: the save reads it while its handler is
  // built, which the compiler's ref rule forbids.)
  const [aiOrigins] = useState<{ parts: AiFieldOrigins }>(() => ({ parts: new Map() }));
  /** The back face's own nickname (TODO 6.3b) forgotten — an idea, a fill
   *  or a remix's rename that names another card; nothing is written for a
   *  back that holds none. True when it held one. */
  const forgetBackNickname = (): boolean => {
    if (!(getValues("back_face.nickname") ?? "").trim()) return false;
    setValue("back_face.nickname", "", { shouldDirty: true });
    return true;
  };
  // The hand rename's clear, ONE rule for the two moments it is read: the
  // maker leaving the title field, and a save that never left it (Enter in
  // the title submitted with no blur until TODO 3b.21 — kept for any submit
  // that does not blur first). A REMIX whose
  // title differs from the one it opened with, its clear not yet spent:
  // spend it, and clear a nickname it still holds. True when it cleared.
  const spendRemixRenameClear = (title: string): boolean => {
    if (!isRemix || readOnly || remixNicknameClearedRef.current) return false;
    if (title.trim() === (defaults.title ?? "").trim()) return false;
    remixNicknameClearedRef.current = true;
    // (…and a double-faced back's own, TODO 6.3b: the renamed remix is
    // another card, its parent's flavour names with it.)
    const backCleared = forgetBackNickname();
    if (!(getValues("nickname") ?? "").trim()) return backCleared;
    setValue("nickname", "", { shouldDirty: true });
    return true;
  };
  useEffect(() => {
    if (lastReset.current.key === resetKey) return;
    const sameCard = lastReset.current.cardId === resetCardId;
    lastReset.current = { key: resetKey, cardId: resetCardId };
    if (sameCard && isDirty) {
      // (…and what a blocked Save said about those kept values: the refresh
      // of the save before it landed a moment after the message, and took
      // it — and the "Not saved" line — off the row the focus had just been
      // moved to.)
      reset(defaults, { keepValues: true, keepDirty: true, keepErrors: true });
      return;
    }
    reset(defaults);
    // The parent's nickname is back in the field: the one clear with it.
    remixNicknameClearedRef.current = false;
  }, [resetKey, resetCardId, defaults, reset, isDirty]);

  // useWatch is the React Compiler-friendly subscription variant of watch().
  // We feed it the same defaults useForm has, so RHF always populates every
  // field; the cast just lifts useWatch's DeepPartial<> back to FormValues.
  const watched = useWatch({ control, defaultValue: defaults }) as FormValues;
  // A new card's colour pair follows its cost on a template that draws the
  // two-colour frame (TODO 4.6b; a no-op until one does) — until the user
  // picks the pair by hand. A stored card's edit never re-colours.
  const markPairTouched = useTwoColorPairFollow({ control, setValue }, mode !== "edit");
  // A new card's second part takes its colour from its cost (TODO 4.26).
  // (Never a colour the frame isn't verified in: TODO 4.26, M1.)
  const partColorVerifiedKeys = useMemo(() => new Set(verifiedFrameKeys), [verifiedFrameKeys]);
  const partColorFollow = useSecondPartColorFollow({ control, setValue }, mode !== "edit", partColorVerifiedKeys);
  const markPartColorTouched = partColorFollow.markTouched;
  // A NEW prototype's colour follows its prototype's cost (TODO 4.7, owner
  // decision 4: the band's colour is the card's) until the maker picks one,
  // into a colour the frame is verified in only; an edit or a remix keeps
  // the colour the card came with (#863 round 2).
  const prototypeFollow = usePrototypeColorFollow({ control, setValue }, mode === "create", partColorVerifiedKeys);
  const prototypeContext = useMemo(
    () => ({ mode, draftStore: prototypeDraftStore, colorPicked: prototypeFollow.picked, verifiedKeys: partColorVerifiedKeys }),
    [mode, prototypeDraftStore, prototypeFollow, partColorVerifiedKeys],
  );
  // An imported NEW card's border follows its printing onto a frame picked
  // later (TODO 4.30d) until a Border pick or another card; an edit or a
  // remix keeps its own border through an import, but never a white the
  // frame draws only from another printing (TODO 4.30e).
  const importedBorder = useImportedBorderFollow(methods, mode === "create" ? "printing" : "kept", defaults.frame_style);
  // A new card on a borderless frame starts with the nickname plate on
  // (TODO 6.3a) — a stored card's edit never switches it.
  useNicknamePlateFollow({ control, setValue }, mode !== "edit");
  // A new card's tags follow its rules text and subtypes (every face's)
  // until the Tags field changes under anything else
  // (lib/creator/auto-tags-follow.ts). Never a deck-card proxy
  // (/create?deckCard=): it starts from the printing it copies, and its
  // "unchanged" baseline (the reset after the import) must not move.
  const autoTags = useAutoTagsFollow({ control, setValue, getValues }, mode === "create" && !deckRemix && !printingPrefill);

  // A restored guest card's picture uploads (TODO HM3; the hook is below,
  // after the follows it settles) — read by Save's reason here.
  const [guestUploads, setGuestUploads] = useState<GuestPictureUploads>("idle");

  // The Adventure frame repurposes the back-face content as the adventure spell
  // (rendered inline on the card's left page, not as a flippable face), so the
  // "Back face" tab presents itself as "Adventure" when that frame is selected.
  const isAdventureFrame =
    normalizeFrameTemplate(watched.frame_style?.template) === "adventure";

  // ---- Kind-first stepper ----
  // The kind ("what am I making") is DERIVED from card_type + template — never
  // stored — so drafts, edits, and legacy rows land on the right kind for free.
  const kind = kindFromCard(watched.card_type, watched.frame_style?.template);
  // The Identity step's card type chips of a NEW adventure or flip card
  // (TODO 3b.14): the kind stays, the type follows the pick.
  const layoutTypeChoice = useMemo(() => {
    const types = layoutKindTypeChoices(kind);
    return types ? { kindLabel: KIND_DEFS[kind].label, types } : null;
  }, [kind]);
  // The kind whose structured rows the FRONT edits (TODO 5.13d): a
  // double-faced card whose front face is a planeswalker edits its loyalty
  // rows as the Planeswalker kind does (rowsKindOf — the face type, never
  // the kind alone).
  const rowsKind = rowsKindOf(kind, watched.card_type);
  // A double-faced card (TODO 5.2): its layout, the family it wears
  // (frame_style.dfcIcon, else `arrows`) and the BACK body the back's type
  // and that family derive — never form state, derived here for the live
  // preview and at submit, re-derived by the server at every save
  // (lib/cards/dfc-gate.ts). Null on every other kind.
  // A BATTLE (TODO 5.5) is a transform front whose back is optional: its
  // back is a face of its own only where lib/creator/battle-back.ts says so
  // (a new battle once the ▼ back is published; an edit of one whose stored
  // back has a body) — else the switch shows its Back tab greyed with the
  // reason, and the card keeps what it was saved with.
  const battleVerifiedKeys = useMemo(() => new Set(verifiedFrameKeys), [verifiedFrameKeys]);
  const battleOfferNote = battleBackUnavailableNote({ mode, storedBack: card?.back_face as { frame_style?: { template?: string } | null } | null | undefined, verifiedKeys: battleVerifiedKeys });
  // The edited card's back body and family as stored — an edit keeps a Saga
  // back where it was saved (TODO 5.5 (b), PR 2: lib/creator/saga-back.ts).
  const storedBackTemplate = (card?.back_face as { frame_style?: { template?: string } | null } | null | undefined)?.frame_style?.template ?? null;
  const storedBackColour = useMemo(
    () => ((card?.back_face as { color_identity?: ColorIdentity[] | null } | null | undefined)?.color_identity ?? null),
    [card],
  );
  // (The family the stored card's back body is derived from — the WORN one,
  // wornDfcFamily, as the derivations below are handed: a stored spark over
  // a back that can't wear it reads as the default, as the server's gate
  // reads it, so an edit keeps a stored saga / parchment back.)
  const storedDfcFamily = card
    ? wornDfcFamily(
        savedDfcIconOf({ frameStyle: (card.frame_style as FrameStyle | null) ?? undefined }),
        (card.back_face as { card_type?: string | null } | null | undefined)?.card_type ?? null,
        (card.frame_style as FrameStyle | null)?.template ?? null,
      )
    : null;
  /** Whether a battle on this form edits its back as a face of its own. */
  const battleBackOffered = battleOfferNote === null;
  const battleCard = isBattleFront(watched.frame_style?.template);
  // …and while the maker keeps it on (owner Round 68: a battle's back is
  // optional — "One face" on the Card step switches it off).
  const battleBackNote = battleCard
    ? (battleOfferNote ?? (watched.has_back_face ? null : BATTLE_ONE_FACE_NOTE))
    : null;
  // A saga's faces (TODO 5.5 (b)): two on the double-faced saga front, which
  // a NEW saga is offered once it and the default back body are published
  // in some colour (the Card step's Faces row).
  const sagaTwoFaced = isSagaFront(watched.frame_style?.template);
  const sagaTwoFacesOffered = sagaTwoFacesAvailable(battleVerifiedKeys);
  const dfcLayout = templateHasBackFace(watched.frame_style?.template)
    ? battleCard
      ? battleBackNote === null
        ? "transform"
        : null
      : // (A saga on the double-faced saga front — TODO 5.5 (b) — is a
        // transform front: dfcLayoutForCard.)
        dfcLayoutForCard(kind, watched.frame_style?.template)
    : null;
  const savedDfcFamily: DfcIconFamily = savedDfcIconOf({ frameStyle: watched.frame_style });
  // The spark is a walker back's alone (owner Q3) and never on the land
  // front (TODO 5.13d) nor on a walker front (#904, owner Q2). Where the
  // card holds it anyway — a stored row a direct API write gave a creature
  // back (#895's R1) — the BACK's body is derived from the default family,
  // as the server's gate reads it (wornDfcFamily: the preview draws the
  // back the bake draws, the payload names the body the save keeps). A NEW
  // card or a REMIX (a create on the server, where no pin holds) whose spark
  // stops fitting — its back leaves the planeswalker, its front becomes a
  // land or a planeswalker, a stored row remixed — goes back to the arrows
  // as the spark's chip leaves the row; an EDIT keeps the stored key (its
  // types are locked, and the gate's pin keeps it).
  const dfcFamily: DfcIconFamily = battleCard
    ? savedDfcFamily
    : wornDfcFamily(savedDfcFamily, watched.back_face.card_type, watched.frame_style?.template);
  const sparkUnfit = mode !== "edit" && !battleCard && dfcLayout === "transform" && dfcFamily !== savedDfcFamily;
  // (On a REMIX the reset is the form's own, never the maker's change: it
  // is not dirtied, so "change something" still asks for one — and the
  // arrows ride in the payload once they do.)
  useEffect(() => {
    if (sparkUnfit) setValue("frame_style.dfcIcon", DEFAULT_DFC_ICON, { shouldDirty: mode !== "remix" });
  }, [sparkUnfit, mode, setValue]);
  const dfcBackBody = dfcLayout
    ? battleCard
      ? battleBackBodyFor({
          mode,
          backType: watched.back_face.card_type,
          backColorIdentity: watched.back_face.color_identity,
          frontColorIdentity: watched.color_identity,
          verifiedKeys: battleVerifiedKeys,
        })
      : // (A Saga back — TODO 5.5 (b), PR 2 — on the saga back where it is
        // published in the back's colour, a saga CREATURE back — TODO 4.5d
        // part B — on the saga creature back: lib/creator/saga-back.ts.)
        creatorBackBodyFor({
          mode,
          layout: dfcLayout,
          backType: watched.back_face.card_type,
          backSubtypes: watched.back_face.subtypes_text,
          backSupertype: watched.back_face.supertype,
          family: dfcFamily,
          look: dfcLookOf(watched.frame_style?.template),
          backColorIdentity: watched.back_face.color_identity,
          frontColorIdentity: watched.color_identity,
          backRulesText: watched.back_face.rules_text ?? null,
          verifiedKeys: battleVerifiedKeys,
          storedBackTemplate: storedBackTemplate,
          storedFamily: storedDfcFamily,
        })
    : null;
  // A planeswalker back on a walker body (TODO 5.13d): its rows editor reads
  // that body's profile; null for every other back.
  const backWalkerRows: FrameTemplate | null =
    dfcBackBody && backIsWalkerOnBody(watched.back_face.card_type, dfcBackBody) ? dfcBackBody : null;
  // A new compass-family card's LAND back follows its own "Add …" sentences
  // onto the Ixalan parchment land back where that is published in the
  // colour (TODO 5.8; colourless — the plain land back — elsewhere): until
  // the maker picks a colour (lib/creator/land-back-colour.ts). A remix is a
  // new card: a back it MOVES onto the parchment (saved on another body)
  // follows too — never one already on it, whose colour is its parent's.
  useLandBackColourFollow(
    { control, setValue, getValues },
    mode === "create" || (mode === "remix" && storedBackTemplate !== IXALAN_LAND_BACK_BODY),
    {
      layout: dfcLayout,
      family: dfcFamily,
      look: dfcLookOf(watched.frame_style?.template),
      verifiedKeys: battleVerifiedKeys,
    },
    { dirty: mode === "create" },
  );
  // …and a back SAVED on the parchment, on an edit or a remix: leaving the
  // compass family puts it on the plain land back, colourless (an edit's
  // one colour change the server's lock allows); returning gives its saved
  // colour back.
  useOffParchmentColour(
    { control, setValue, getValues },
    (mode === "edit" || mode === "remix") && storedBackTemplate === IXALAN_LAND_BACK_BODY,
    {
      layout: dfcLayout,
      family: dfcFamily,
      look: dfcLookOf(watched.frame_style?.template),
      verifiedKeys: battleVerifiedKeys,
      storedBackTemplate,
      storedColour: storedBackColour,
    },
    { dirty: mode === "edit" },
  );
  // A double-sided TOKEN (TODO 5.5 (c), owner Round 76): two tokens back to
  // back. A NEW token on a token frame turns its back on with the Card
  // step's Faces row; an edit or remix keeps the faces the card was saved
  // with (a back with a token body of its own). The back's body is never a
  // pick: the token template its own words and text derive in the front's
  // design (lib/creator/token-back.ts — what the server stores too); an
  // edit draws the stored one, which the server keeps.
  // (The verified combos the back's dress and height give way to — what the
  // server's gate derives with; an admin's preview lists every frame here.)
  const tokenBackVerifiedKeys = useMemo(() => new Set(verifiedFrameKeys), [verifiedFrameKeys]);
  const storedTokenBack =
    card != null && isTokenPairBack((card.frame_style as FrameStyle | null)?.template, storedBackTemplate);
  const tokenTwoFacesAllowed = mode === "create" ? isTokenPairFront(watched.frame_style?.template) : storedTokenBack;
  const tokenPairOn = kind === "token" && Boolean(watched.has_back_face) && tokenTwoFacesAllowed;
  const tokenBackBody = tokenPairOn
    ? mode === "edit" && storedTokenBack
      ? (storedBackTemplate as FrameTemplate)
      : tokenBackBodyFor(watched.frame_style?.template, {
          supertype: watched.back_face.supertype,
          subtypes: watched.back_face.subtypes_text,
          rulesText: watched.back_face.rules_text,
          flavorText: watched.back_face.flavor_text,
          power: watched.back_face.power,
          toughness: watched.back_face.toughness,
          colorIdentity:
            watched.back_face.color_identity.length > 0 ? watched.back_face.color_identity : watched.color_identity,
        }, tokenBackVerifiedKeys)
    : null;
  /** Two pictures on this form: a double-faced card, or a double-sided
   *  token with its back on. */
  const twoFaces = dfcLayout !== null || tokenPairOn;
  // The kind's own words for its second part — "back face", "right half",
  // "adventure spell" (lib/creator/second-part.ts, TODO 5.14).
  const partWords = secondPartWordsOfCard(watched.card_type, watched.frame_style?.template);
  // ---- Face tabs (TODO 5.14) ----
  // The switch shows for a double-faced card (part 1: Transform and Modal —
  // two pictures, "faces") and for a card whose frame paints its second
  // part on the SAME picture (part 2: Split, Aftermath, Adventure, Flip —
  // "parts"). `editFace` is the part every step edits; a card without the
  // switch always edits its front.
  const partTabs = dfcLayout === null && hasInlineBackFace(watched.frame_style?.template);
  const faceTabsMode: "faces" | "parts" | null = twoFaces ? "faces" : partTabs ? "parts" : null;
  const faceTabs = faceTabsMode !== null;
  // The switch's words (lib/creator/second-part.ts): the kind's own — "Left
  // half | Right half" on a split card; a battle's too — its Back face tab
  // greyed out with the reason where its back is not a face of its own
  // (TODO 5.5, battleBackNote). Null = no switch.
  const kindWords = secondPartWordsFor(kind);
  const faceWords = partTabs
    ? partWords
    : battleCard && battleBackNote !== null && kindWords
      ? { ...kindWords, available: false, unavailableNote: battleBackNote }
      : dfcLayout !== null || kind === "battle" || tokenPairOn
        ? kindWords
        : null;
  const editFace: CardFaceId = faceTabs ? previewFace : "front";
  // Where a second part's fields are (lib/creator/face-tabs.ts): a
  // double-faced back's type and colour on the Card step, a half's type on
  // the Identity step.
  const backFieldSteps = partTabs ? PART_FIELD_STEP : BACK_FIELD_STEP;
  // Which fields of a one-picture card's second part are on screen (owner
  // round 52): one the card never draws — a split half's loyalty, a flip
  // side's own picture — is hidden while it is empty and shown whenever it
  // holds a value, an error, or was shown earlier in this sitting
  // (lib/creator/second-part-fields.ts). Nothing is hidden on any other
  // card; the form keeps every value whatever is on screen.
  const secondPartFields = useSecondPartFields({
    profile: partTabs
      ? resolveFrameProfile(normalizeFrameTemplate(watched.frame_style?.template), profileOverrides)
      : null,
    template: normalizeFrameTemplate(watched.frame_style?.template),
    backFace: watched.back_face,
    errors: errors.back_face,
    scope: resetCardId ?? "new",
  });
  // A card that gains or loses the switch — or goes from two pictures to
  // one — starts on its front (derived during render: a kind change, an
  // import, Start over).
  const [prevFaceTabs, setPrevFaceTabs] = useState(faceTabsMode);
  if (prevFaceTabs !== faceTabsMode) {
    setPrevFaceTabs(faceTabsMode);
    setPreviewFace("front");
  }
  // The visible steps + their order depend on the kind/frame context
  // (lib/creator/steps.ts). `current` is clamped so it stays valid when the
  // list shrinks (e.g. switching to a token frame hides the Pips step).
  const stepCtx: StepContext = {
    template: watched.frame_style?.template,
    cardType: watched.card_type,
    hasBackFace: watched.has_back_face,
    kind,
    revise: isRevise,
  };
  const steps = visibleSteps(stepCtx);
  // Per-kind panel config — which text editor and art slots the steps render.
  const panelConfig = panelConfigFor(stepCtx);
  const idx = Math.min(current, steps.length - 1);
  const activeStep = steps[idx];
  const stepKey = activeStep?.key;
  const isLastStep = idx === steps.length - 1;
  // Why the persistent Save button is disabled, if it is. Rendered as a
  // hint row above the action bar (and doubled as the button's hover
  // title) — names EVERY missing requirement so the user isn't peeled one
  // gap at a time.
  // A draft (Publish step checkbox → private) needs only a title; anything
  // that can be seen by others needs artwork too — and a name for its second
  // face (the Adventure spell, a split / aftermath / flip half; TODO 3b.5,
  // lib/cards/second-face-name.ts). That name used to be required silently:
  // Save stayed enabled, the save failed on a field folded away inside the
  // Identity step's "More options".
  //
  // An admin's frame preview (TODO 2.3) saves private whatever the Publish
  // step says, so it is judged as a draft: a title is enough.
  const previewSaveFor = (values: Pick<FormValues, "frame_style" | "color_identity">) =>
    isEdit
      ? card?.frame_preview === true
      : isFramePreviewSave({
          mode: framePreview,
          walkthrough: Boolean(framePreview?.walkthrough) && mode === "create",
          template: values.frame_style?.template,
          colorIdentity: values.color_identity,
        });
  const previewSave = previewSaveFor(watched);
  const savesAsDraft = watched.save_as_draft || previewSave;
  // How the save writes the rules text and the rows (submittedRulesOf's
  // options, lib/creator/structured-rules.ts): ONE answer for the save
  // itself and for every check that reads what the save writes.
  const submittedRulesOptionsFor = (values: FormValues): SubmittedRulesOptions => ({
    // (Read for the frame the card is on now — TODO 4.5d.)
    opened: isEdit ? openedForFrame(defaults, card, values.frame_style?.template) : null,
    storedFaceContent: isEdit ? (card?.face_content ?? null) : null,
    // The station frame's tier editor (TODO 4.27a).
    stationFrame: isStationFrame(values.frame_style?.template),
    // A Planet shows no P/T: its rows mark no tier.
    stationShowsPt: showsPowerToughness((values.card_type || null) as CardType | null, parseSubtypes(values.subtypes_text), values.supertype),
    ...(isEdit ? { storedRulesText: card?.rules_text ?? null } : {}),
    // The saga creature's box (TODO 4.5d): its lines after the chapters.
    sagaCreatureFrame: isSagaCreatureDress(normalizeFrameTemplate(values.frame_style?.template)),
    // The Class and Case frames (TODO 4.5e): an edited text saves canonical.
    ...classFrameOption(values.frame_style?.template),
  });
  // Strong language in the card's text (owner policy 2026-10-28): the save
  // goes PRIVATE, whatever the Publish step says — the same detector and
  // rule as the server (lib/creator/strong-language.ts), on the text the
  // save WRITES (a walker's and a saga's rows as the save serializes them,
  // the saga creature's box). The footer counts as the row will hold it: a
  // subscriber's new card sends it as typed, an edit only when it changed.
  const languageContextFor = (values: FormValues) => ({
    stored: isEdit && card ? card : null,
    footerStored: isEdit ? values.footer_text.trim() !== footerBaseline.text : isPaid,
    rules: submittedRulesOptionsFor(values),
  });
  // Read only where it is shown (the Publish panel), not on every keystroke.
  const languageChoices =
    stepKey === "publish" ? strongLanguageChoices(watched, languageContextFor(watched)) : NO_STRONG_LANGUAGE;
  // The moderation lock (migration 0156, lib/moderation/lock.ts): an edit of
  // a card moderation hid saves private, and the Publish step says why.
  const moderationLocked = isEdit && isModerationLocked(card);
  /** Whether a save of `values` goes PRIVATE whatever the Publish step
   *  says — strong language in the text it writes, the moderation lock, an
   *  admin's frame preview — as runSubmit decides it. Such a save is a
   *  draft's, and the server asks it for neither artwork nor a second
   *  part's name (lib/cards/actions.ts): neither does the form. */
  const saveForcedPrivate = (values: FormValues): boolean => {
    if (values.save_as_draft || previewSaveFor(values) || moderationLocked) return true;
    return creatorLanguageFields(values, values.visibility, languageContextFor(values)).length > 0;
  };
  // (The form's schema asks it through its holder: it is built before this.)
  useEffect(() => {
    forcedPrivateHolder.set("of", saveForcedPrivate);
  });
  // ONE rule (lib/creator/save-needs.ts): what blocks Save is the list the
  // line above the button shows, each item a link to its field. A
  // double-faced card's back needs its artwork to publish too (TODO 5.2,
  // design D13: the "no artwork → no gallery" rule on both faces).
  // …judged at the visibility the save will really have: a save the text's
  // strong language (or the moderation lock) makes private needs only a
  // title. (The text is read only when something but the title is missing.)
  const saveNeeds = saveNeedsOf({
    title: watched.title,
    artUrl: watched.art_url,
    template: watched.frame_style?.template,
    hasBackFace: watched.has_back_face,
    backFace: watched.back_face,
    savesAsDraft,
    visibility: watched.visibility,
    doubleFaced: twoFaces,
    words: partWords,
    forcedPrivate: () => saveForcedPrivate(watched),
  });
  // Edit / remix: at least one field must change (owner decision
  // 2026-09-16). For a remix the visibility choice alone doesn't count — the
  // card itself has to differ from the original.
  const reviseUnchanged = isEdit
    ? !isDirty
    : isRemix
      ? !hasMeaningfulChange(Object.keys(dirtyFields), "remix")
      : false;
  // A NEW card that still prints exactly what its import gave it is the real
  // card (lib/cards/exact-copy.ts): never saved — Save says why and offers
  // the deck instead (the deck remix in its own words: the real card is
  // already in that deck). An admin's frame preview may save one (it stays
  // private and flagged). The server refuses one too (EXACT_COPY).
  const importIsUnchanged =
    mode === "create" &&
    !previewSave &&
    importUnchangedPayload(importBaseline, watched).import_unchanged === true;
  // A restored guest card's pictures upload first (TODO HM3): a `blob:` URL
  // is this page's own and never reaches the save.
  const localPictureWaiting = Boolean(userId) && blobUrlPaths(watched).length > 0;
  const localPictureReason = localPictureWaiting
    ? guestUploads === "failed"
      ? GUEST_PICTURE_FAILED_REASON
      : GUEST_PICTURE_UPLOADING_REASON
    : null;
  const saveDisabledReason =
    saveNeeds.length > 0
      ? saveNeedsSentence(saveNeeds)
      : localPictureReason
        ? localPictureReason
      : deckRemix && remixSource && (!isDirty || importIsUnchanged)
        ? "Change something to make it your own custom proxy — an exact copy can't be saved."
        : reviseUnchanged
          ? isRemix
            ? "Change something — the name, art, text or numbers — to make this remix your own."
            : "Change something to enable Save."
          : importIsUnchanged
            ? // (A dungeon too: it joins a deck with the deck's dungeons —
              // TODO 4.86 PR 5.)
              EXACT_COPY_SAVE_REASON
            : null;
  const statVis = statVisibility(
    watched.card_type,
    parseSubtypes(watched.subtypes_text),
    watched.supertype,
  );
  // Basic-land rule (lib/cards/watermark.ts): a BASIC land prints the big
  // symbol and no text; the Text step becomes the icon step. Computed once
  // from the same fields both renderers read, so the editor and the preview
  // can't disagree about which kind of land this is.
  const landBasicKey = basicLandManaKey({
    cardType: watched.card_type,
    supertype: watched.supertype,
    subtypes: parseSubtypes(watched.subtypes_text),
    title: watched.title,
    rulesText: watched.rules_text,
  });
  const landIdentity = () => ({
    title: getValues("title") ?? "",
    supertype: getValues("supertype") ?? "",
    subtypes_text: getValues("subtypes_text") ?? "",
  });
  /** Land type (the Land kind's first Variation on the Card step): rewrite
   *  the supertype/subtypes so the card is a basic (big symbol) or a
   *  nonbasic (rules text). */
  const handleLandModeChange = (next: "basic" | "nonbasic") => {
    const identity = landIdentity();
    const patch =
      next === "basic"
        ? toBasicLandIdentity(
            identity,
            pickFrameColorKey(getValues("color_identity")),
          )
        : toNonbasicLandIdentity(identity);
    if (!patch) return;
    setValue("supertype", patch.supertype, { shouldDirty: true });
    setValue("subtypes_text", patch.subtypes_text, { shouldDirty: true });
    if (next === "nonbasic") {
      leaveBasicOnlyFrame({ getValues, setValue, clearErrors }, verifiedFrameKeys);
    }
  };
  // A land the user RENAMES away from its seeded basic name becomes a
  // nonbasic: the seed's "Basic" + subtype are dropped so the rules text box
  // appears (typing "Command Tower" over a seeded Plains used to leave
  // "Basic — Plains" behind and print a textless big symbol). Only on real
  // edits (isDirty) — draft restores and card loads never rewrite identity.
  const lastLandTitleRef = useRef(watched.title);
  useEffect(() => {
    if (lastLandTitleRef.current === watched.title) return;
    lastLandTitleRef.current = watched.title;
    // The type line is locked while revising — renaming never rewrites it.
    if (isRevise || !isDirty || watched.card_type !== "land") return;
    const identity = {
      title: watched.title,
      supertype: watched.supertype,
      subtypes_text: watched.subtypes_text,
    };
    if (!shouldClearBasicSeedForTitle(identity)) return;
    const next = toNonbasicLandIdentity(identity);
    setValue("supertype", next.supertype, { shouldDirty: true });
    setValue("subtypes_text", next.subtypes_text, { shouldDirty: true });
    leaveBasicOnlyFrame({ getValues, setValue, clearErrors }, verifiedFrameKeys);
  }, [
    watched.title,
    watched.card_type,
    watched.supertype,
    watched.subtypes_text,
    isDirty,
    isRevise,
    getValues,
    setValue,
    clearErrors,
    verifiedFrameKeys,
  ]);

  // The words a borrowed frame wrote (the artifact frame's "Artifact", the
  // Nyx frame's "Enchantment" on a creature or an artifact): remembered HERE
  // — the Card step's panel unmounts on a step change and used to forget —
  // and taken out again when the card leaves the frame that wrote them,
  // whichever step is open (components/creator/borrowed-words.tsx; owner
  // decision 3, Round 56). A NEW card only: an edit or a remix has no Card
  // step and its type words are locked. Declared before the follows below,
  // so it runs first, as the panel's own effect did. Another card forgets:
  // a reset here, Start over, and every import, AI fill or idea that writes
  // the type words (forgetBorrowedWords at each).
  // The supertype a borrowed word's leave just wrote (a word change a FRAME
  // PICK made), for the snow follow below: the maker's pick stands.
  const borrowedLeftRef = useRef<string | null>(null);
  const borrowedSeeds = useBorrowedWordSeedsOwner(
    { getValues, setValue },
    {
      kind,
      template: watched.frame_style?.template,
      enabled: !isRevise,
      onLeave: (supertype) => {
        borrowedLeftRef.current = supertype;
      },
    },
  );
  const forgetBorrowedWords = borrowedSeeds.forget;
  useEffect(() => {
    forgetBorrowedWords();
    // (…and the Prototype row's draft and colour follow, the dungeon room
    // editor's doc: another card.)
    prototypeDraftStore.set(null);
    dungeonDraftStore.set(null);
    prototypeFollow.reset();
  }, [forgetBorrowedWords, resetKey, prototypeDraftStore, dungeonDraftStore, prototypeFollow]);
  // (…and the imported printing's border, TODO 4.30d: another card — and,
  // revising, the card's own border is the form's default again, 4.30e.)
  useEffect(() => {
    importedBorder.reset();
  }, [importedBorder, resetKey]);

  // The Types field (TODO 3b.16): a text the maker typed follows the other
  // controls that write a face's type words — a token's toggles, a borrowed
  // frame's Artifact word, a kind change — and never while revising the
  // front (its type words are locked; the field edits the printed line).
  // …but never the type line an IMPORT just wrote (TODO 4.53b's independent
  // check): the printing's own words stand, "Legendary" kept where its line
  // doesn't print it (T2XM #28 / TCM2 #15) — handleScryfallImport holds it.
  const importedTypes = useWrittenTypesHold();
  useTypesFieldSync("front", !isRevise, { control, getValues, setValue }, importedTypes);
  useTypesFieldSync("back", true, { control, getValues, setValue }, importedTypes);

  // The token kind (TODO 3b.15). Both follow real edits only (isDirty, a
  // change this session) — a loaded card keeps its stored frame and name —
  // and never while revising (the type line is locked).
  //
  // Frame follows the type: the Artifact word picks the artifact token frame
  // and its absence the plain one, whoever wrote the word (the picker, the
  // Supertype field, an AI fill or idea, a kind change). A frame the colour
  // isn't verified in is never written; the card keeps its frame and says so.
  const lastTokenTypeRef = useRef(`${kind}|${watched.supertype}`);
  useEffect(() => {
    const key = `${kind}|${watched.supertype}`;
    if (lastTokenTypeRef.current === key) return;
    lastTokenTypeRef.current = key;
    if (isRevise || !isDirty || kind !== "token") return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const next = typeWordFrameFor(kind, current, getValues("supertype"));
    if (next === current) return;
    const colorKey = pickFrameColorKey(getValues("color_identity"));
    if (!isFrameComboAvailable(next, colorKey, new Set(verifiedFrameKeys))) {
      toast.info(
        `${describeFrame(next)} isn't verified in ${colorWord(colorKey)} yet — keeping ${describeFrame(current)}.`,
      );
      return;
    }
    setValue("frame_style.template", next, { shouldDirty: true });
  }, [
    kind,
    watched.supertype,
    isRevise,
    isDirty,
    getValues,
    setValue,
    verifiedFrameKeys,
  ]);
  // A NEW Vehicle starts on the Vehicle frame (TODO 4.5c, owner 2026-09-29:
  // an addition — new cards get it by default, with the plain Artifact frame
  // one click away in Variations). The frame follows the subtype between the
  // artifact frame and its Vehicle dress (subtypeFrameFor): the moment the
  // subtypes first say Vehicle on a card wearing the artifact frame it takes
  // the Vehicle frame, and a card on the Vehicle frame that stops being one
  // goes back (the server refuses it there). Real edits only, and only when
  // the word comes or goes — so a stored Vehicle opened for an edit keeps
  // its frame, and so does one moved back to "Artifact" by hand. Never an
  // unverified combo (silently: until the owner ticks the frame nothing
  // changes), never an admin's saved frame preview. An import or an AI fill
  // that names its frame decides it itself (settleTokenTextFollow).
  // The station frame follows the same way (TODO 4.27a, PR 2): a NEW
  // artifact whose subtypes first say Spacecraft, a NEW land whose subtypes
  // first say Planet — where the frame is verified in the card's colour
  // (until its tick: an admin's `?previewFrames=` only). "Standard" in
  // Variations is the way back, and it sticks until the word comes or goes.
  // The Class / Case default switch (TODO 4.5e PR 3, lib/creator/class-
  // frame-auto.ts): a NEW Class or Case the follow puts on the Class / Case
  // starts on its TEXTURED look where that is verified in its colour (never
  // gold, two-colour or colourless), and while it wears the switch's pick a
  // colour chosen afterwards moves it on or off that look
  // (handleColorIdentityChange). A frame the maker picks ends it — the plain
  // Class / Case is the way back, and it sticks — as does a frame an import
  // or an AI fill names (settleTokenTextFollow), Start over and leaving the
  // Enchantment kind.
  // (A ref alone: the follow effect sets it, and the colour tiles read it
  // when they ask colorFrameFor — the frame the follow just wrote renders
  // them again.)
  const classDefaultFrameRef = useRef(false);
  const setClassDefaultFrame = (on: boolean) => {
    classDefaultFrameRef.current = on;
  };
  const subtypeDressKey = subtypeDressKeyOf(kind, parseSubtypes(watched.subtypes_text));
  const lastVehicleRef = useRef(subtypeDressKey);
  const vehicleFramePinned = isEdit && card?.frame_preview === true;
  useEffect(() => {
    const key = subtypeDressKey;
    if (lastVehicleRef.current === key) return;
    lastVehicleRef.current = key;
    if (isRevise || !isDirty || vehicleFramePinned) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    // A dress not published in the card's colour is never the answer (the
    // station frame before its tick, TODO 4.27a): a Vehicle retyped as a
    // Spacecraft goes back to the Artifact frame rather than staying on the
    // Vehicle frame, which the server refuses for it.
    const colorKey = pickFrameColorKey(getValues("color_identity"));
    const published = new Set(verifiedFrameKeys);
    // …and only a dress of the card's own kind: the Class and Case frames
    // (TODO 4.5e) dress the Enchantment kind's M15 frame, which a creature,
    // an instant and a sorcery share — and never a card whose words say
    // Creature (classCaseFrameFits: they print no P/T).
    const words = { cardType: getValues("card_type"), supertype: getValues("supertype") };
    // (A plain Class / Case counts as available where its textured look is
    // — the switch below takes the card there: TODO 4.5e PR 3.)
    const next = subtypeFrameFor(current, parseSubtypes(getValues("subtypes_text")), (dress) =>
      classLookAvailable(dress, colorKey, published) && !templateRefusesKind(dress, kind) && classCaseFrameFits(dress, words),
    );
    if (next === current) return;
    // Onto a Class / Case look (lib/creator/class-frame-auto.ts classLookFor):
    // from elsewhere, the switch's answer — the textured look where it is
    // verified in the colour; a Class retyped as a Case (and back), the same
    // look where it can — textured while the switch holds or the card wore
    // it, plain where the maker picked that — and never a look the save
    // refuses (the plain one unverified in the colour, the textured one
    // verified: the follow went there on the textured look's tick).
    const nextPlain = classLookBase(next);
    const onClassLook = nextPlain !== null && classLookBase(current) === null;
    const target =
      nextPlain === null
        ? next
        : (classLookFor(nextPlain, colorKey, published, onClassLook || classDefaultFrameRef.current || isTexturedClassLook(current)) ?? next);
    if (!isFrameComboAvailable(target, colorKey, published)) return;
    setValue("frame_style.template", target, { shouldDirty: true });
    if (onClassLook) setClassDefaultFrame(true);
    else if (nextPlain === null) setClassDefaultFrame(false);
  }, [subtypeDressKey, kind, isRevise, isDirty, vehicleFramePinned, getValues, setValue, verifiedFrameKeys]);
  // A NEW creature whose text opens with the Mutate keyword takes the
  // mutate frame (TODO 4.7's mutate, owner answer 2: an addition, the frame
  // every such card prints, M15 one click away in Variations) — where it is
  // verified in the card's colour — and goes back to M15 when the keyword
  // goes, but only off the frame the FOLLOW chose (mutateFollowedRef: the
  // snow and token follows' rule); a frame picked by hand — Mutate or
  // Standard — ends the follow for the card (mutateFollowEndedRef, the
  // Variations pick sticks), and an import, a restored guest draft or an AI
  // fill that names its frame brings its own frame (settleMutateFollow); an
  // AI fill of the rules text alone moves nothing, and a Card Idea follows
  // as the maker's own typing does. The KEYWORD, not the
  // whole line (saysMutateKeyword): a cost or a reminder half typed never
  // flickers the frame. Real edits only (a stored card keeps its frame),
  // never an admin's saved frame preview — the Vehicle's rule.
  const saysMutate = saysMutateKeyword(watched.rules_text);
  const mutateKey = `${kind}|${saysMutate}`;
  const lastMutateRef = useRef(mutateKey);
  const mutateFollowedRef = useRef(false);
  const mutateFollowEndedRef = useRef(false);
  const mutateTemplateNow = normalizeFrameTemplate(watched.frame_style?.template);
  useEffect(() => {
    // The frame changed under the follow (a pick, a kind change, an import):
    // the dress it wears is no longer the follow's to take off.
    if (mutateFollowedRef.current && normalizeFrameTemplate(getValues("frame_style.template")) !== MUTATE_DRESS) {
      mutateFollowedRef.current = false;
    }
  }, [mutateTemplateNow, getValues]);
  useEffect(() => {
    // Another card (an edit's refresh, a remix): a follow of its own.
    mutateFollowedRef.current = false;
    mutateFollowEndedRef.current = false;
  }, [resetKey]);
  useEffect(() => {
    if (lastMutateRef.current === mutateKey) return;
    lastMutateRef.current = mutateKey;
    if (isRevise || !isDirty || vehicleFramePinned || mutateFollowEndedRef.current) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const colorKey = pickFrameColorKey(getValues("color_identity"));
    const published = new Set(verifiedFrameKeys);
    // …and only where the save's kind gate takes the card: the frame's `c`
    // is the artifact frame, so a colourless creature with no Artifact word
    // stays on M15 (COLORLESS_ARTIFACT_FRAMES — the frame's AI PR, owner
    // 2026-12-09).
    const words = { cardType: getValues("card_type"), supertype: getValues("supertype") };
    const available = (template: FrameTemplate) => isFrameComboAvailable(template, colorKey, published) && colorlessFrameFits(template, colorKey, words);
    const step = stepMutateFollow({
      kind,
      template: current,
      rulesText: getValues("rules_text"),
      followed: mutateFollowedRef.current,
      ended: mutateFollowEndedRef.current,
      available,
    });
    if (step.template === current || !available(step.template)) {
      mutateFollowedRef.current = step.template === current ? step.followed : false;
      return;
    }
    mutateFollowedRef.current = step.followed;
    setValue("frame_style.template", step.template, { shouldDirty: true });
  }, [kind, mutateKey, isRevise, isDirty, vehicleFramePinned, getValues, setValue, verifiedFrameKeys]);
  // A NEW enchantment starts on the Nyx frame (TODO 4.7, owner decision A4
  // and — for a plain enchantment and an Aura — decision 1 of Round 56,
  // 2026-10-13: an addition, the dress every enchantment prints since
  // Foundations, with the plain frame one click away in Variations). The
  // frame follows the TYPE WORDS between the kind's M15 frame and its Nyx
  // dress (enchantmentFrameFor): the moment the words first say Enchantment
  // on a card wearing that frame it takes the Nyx frame, and a card on the
  // Nyx frame whose words stop saying Enchantment goes back (the server
  // refuses it there). A Saga, Class, Case or Room typed as a subtype is
  // never moved (a body of its own in print). Words that say Snow too go to
  // the snow dress instead where it is verified in the card's colour (owner
  // 2026-12-01: Snow wins — the snow follow below takes them). The Vehicle
  // follow's rules: real edits only, only when the words change, never an
  // unverified combo, never an admin's saved frame preview; an import or an
  // AI fill that names its frame decides it itself (settleTokenTextFollow).
  const nyxWordsOf = (cardType: string | null | undefined, supertype: string | null | undefined, subtypesText: string | null | undefined) => {
    const words = { cardType, supertype, subtypes: parseSubtypes(subtypesText ?? "") };
    return `${typeLineHasWord(words, "Enchantment")}|${followsEnchantmentDress(words)}`;
  };
  const nyxWords = `${kind}|${nyxWordsOf(watched.card_type, watched.supertype, watched.subtypes_text)}`;
  const lastNyxRef = useRef(nyxWords);
  // The Nyx dress THIS follow put the card on (null: none, or another frame
  // since) — a card the snow follow takes on to the snow dress when the
  // word Snow comes (Snow wins); a Nyx dress picked by hand stays.
  const nyxFollowedRef = useRef<FrameTemplate | null>(null);
  // A token the words moved onto its Nyx dress (TODO 4.51): a colour picked
  // after that keeps the one-colour rule (handleColorIdentityChange) until a
  // frame is picked by hand.
  const tokenNyxFollowedRef = useRef(false);
  useEffect(() => {
    if (lastNyxRef.current === nyxWords) return;
    lastNyxRef.current = nyxWords;
    if (isRevise || !isDirty || vehicleFramePinned) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    // A token follows onto its Nyx dress in ONE colour only (TODO 4.51,
    // owner Round 74): a two-colour token keeps its split.
    const colorKey = pickFrameColorKey(getValues("color_identity"));
    const words = {
      cardType: getValues("card_type"),
      supertype: getValues("supertype"),
      subtypes: parseSubtypes(getValues("subtypes_text") ?? ""),
    };
    // While its words say Enchantment, a full-art token keeps following
    // the one-colour rule as its colour changes (handleColorIdentityChange).
    if (kind === "token") tokenNyxFollowedRef.current = m20TokenHeightOf(current) !== null && followsEnchantmentDress(words);
    const next = enchantmentFrameFor(kind, current, words, colorKey);
    if (next === current) return;
    const published = new Set(verifiedFrameKeys);
    if (!isFrameComboAvailable(next, colorKey, published)) return;
    const onto = typeLineHasWord(words, "Enchantment");
    // Snow wins (owner 2026-12-01): words that say Snow too are the snow
    // follow's where its dress is verified in the card's colour.
    if (onto) {
      const snow = snowFrameFor(kind, current, words);
      if (snow !== current && isFrameComboAvailable(snow, colorKey, published)) return;
    }
    // The snow follow (below) reads the dress THIS follow put a card on.
    nyxFollowedRef.current = onto ? next : null;
    setValue("frame_style.template", next, { shouldDirty: true });
  }, [kind, nyxWords, isRevise, isDirty, vehicleFramePinned, getValues, setValue, verifiedFrameKeys]);
  // A NEW snow card starts on the snow frame (owner 2026-12-01: an addition,
  // the frame every plain snow card prints on since Kaldheim, with the plain
  // frame one click away in Variations). The frame follows the Snow WORD
  // (`supertype`, never `printed_types`) between its base and the snow
  // dress (snowFrameFor: m15 → m15snow, extended art → its snow dress, the
  // land frame → m15snowland), and the SNOW dress wins over the Nyx dress
  // where the words say Enchantment too (owner 2026-12-01; the Nyx follow
  // above leaves such a card to this one wherever the snow dress is verified
  // in the card's colour).
  // The rule: when the maker's typing changes the card's dress question —
  // Snow or Enchantment arriving or leaving — on a card whose words say (or
  // said) Snow, the card takes wordDressFor's answer from its BASE: the snow
  // dress where verified, else the Nyx dress where it follows, else the base
  // itself. Its base is the frame it wears, or — on a dress a follow put it
  // on — that dress's base (snowFollowedRef, nyxFollowedRef). So:
  // Enchantment typed onto a Snow card on Standard takes it to the snow
  // dress (where the Nyx follow took it before); Snow typed onto the Nyx
  // dress the Nyx follow chose moves it on to the snow dress; Snow taken off
  // the follow's snow dress goes back to the base and on to Nyx where the
  // words still say Enchantment. A dress the maker picked by hand (or an
  // import, an idea or an AI fill brought) is no follow's: it stays — and so
  // does any pick while the words stay the same (the Legendary word, a
  // subtype: no question changes). A word a frame pick took out (a borrowed
  // Enchantment leaving with the pick of another frame, borrowedLeftRef) is
  // no typing: the pick stands (the independent check of #849). The Nyx
  // follow's rules otherwise: real edits only, only when the words change,
  // never an unverified combo, never an admin's saved frame preview; an
  // import or an AI fill that names its frame decides it itself
  // (settleTokenTextFollow). Never on an edit or a remix.
  // The words the follow reads: Snow, the word Enchantment and the Nyx
  // follow's own test — every change of the Nyx effect's words is one here
  // too.
  const snowWordsOf = (cardType: string | null | undefined, supertype: string | null | undefined, subtypesText: string | null | undefined) => {
    const words = { cardType, supertype, subtypes: parseSubtypes(subtypesText ?? "") };
    return `${saysSnow(words)}|${typeLineHasWord(words, "Enchantment")}|${followsEnchantmentDress(words)}`;
  };
  const snowWords = `${kind}|${snowWordsOf(watched.card_type, watched.supertype, watched.subtypes_text)}`;
  const lastSnowRef = useRef(snowWords);
  // The snow dress the follow put the card on (null: none, or the maker's
  // own frame since) — the one dress the follow may take it off again.
  const snowFollowedRef = useRef<FrameTemplate | null>(null);
  const snowTemplateNow = normalizeFrameTemplate(watched.frame_style?.template);
  useEffect(() => {
    // The form's own value, never this render's: a kind change sets the
    // frame and the card type in one render, and the Nyx follow has moved
    // the card (and remembered it) before this runs in the same commit.
    const live = normalizeFrameTemplate(getValues("frame_style.template"));
    if (snowFollowedRef.current !== null && snowFollowedRef.current !== live) snowFollowedRef.current = null;
    if (nyxFollowedRef.current !== null && nyxFollowedRef.current !== live) nyxFollowedRef.current = null;
  }, [snowTemplateNow, getValues]);
  useEffect(() => {
    snowFollowedRef.current = null;
    nyxFollowedRef.current = null;
  }, [resetKey]);
  useEffect(() => {
    if (lastSnowRef.current === snowWords) return;
    const before = lastSnowRef.current;
    lastSnowRef.current = snowWords;
    const borrowedLeft = borrowedLeftRef.current;
    borrowedLeftRef.current = null;
    if (isRevise || !isDirty || vehicleFramePinned) return;
    if (!kindHasSnowDress(kind)) return;
    const words = {
      cardType: getValues("card_type"),
      supertype: getValues("supertype"),
      subtypes: parseSubtypes(getValues("subtypes_text") ?? ""),
    };
    // A word a frame pick took out is no typing: the pick stands.
    if (borrowedLeft !== null && (words.supertype ?? "") === borrowedLeft) return;
    // A card whose words neither say nor said Snow is the Nyx follow's alone.
    const [, snowBefore] = before.split("|");
    if (!saysSnow(words) && snowBefore !== "true") return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const colorKey = pickFrameColorKey(getValues("color_identity"));
    const published = new Set(verifiedFrameKeys);
    const available = (template: FrameTemplate) => isFrameComboAvailable(template, colorKey, published);
    const from =
      (snowFollowedRef.current === current ? snowDressBaseOf(kind, current) : null) ??
      (nyxFollowedRef.current === current ? enchantmentDressBaseOf(kind, current) : null) ??
      current;
    const next = wordDressFor(kind, from, words, available, colorKey);
    if (next === current || !available(next)) return;
    snowFollowedRef.current = isSnowDress(next) ? next : null;
    nyxFollowedRef.current = isEnchantmentDress(next) ? next : null;
    setValue("frame_style.template", next, { shouldDirty: true });
  }, [kind, snowWords, isRevise, isDirty, vehicleFramePinned, getValues, setValue, verifiedFrameKeys]);
  // The saga kind's default switch (TODO 4.5d, owner 2026-09-29 /
  // 2026-11-30; lib/creator/saga-frame-auto.ts): a NEW saga starts on the
  // textured saga where it is verified in its colour, and while it wears the
  // switch's pick a colour chosen after the type moves it on or off that
  // look (handleColorIdentityChange) — the token's switch, for sagas. A
  // frame the maker, an import or an AI fill picks ends it (the saga frame
  // in Variations is the way back), as does leaving the saga kind.
  const sagaDefaultFrameRef = useRef(false);
  const [sagaDefaultFrame, setSagaDefaultFrameState] = useState(false);
  const setSagaDefaultFrame = (on: boolean) => {
    sagaDefaultFrameRef.current = on;
    setSagaDefaultFrameState(on);
  };
  // The saga look the card last wore (the saga frame, its textured look or
  // the MH2 sketch saga — isSagaLookToReturnTo): what a saga comes back to
  // from the saga creature body or the double-faced saga front when the
  // switch is off — the maker's pick sticks (sagaLookToReturnTo; the #838
  // check).
  const sagaLookRef = useRef<FrameTemplate | null>(isSagaLookToReturnTo(watched.frame_style?.template) ? normalizeFrameTemplate(watched.frame_style?.template) : null);
  // A saga on a look for plain sagas (the textured saga, the sketch saga)
  // whose Creature word came while the saga creature body isn't verified in
  // its colour sits on the saga frame for the while (those looks refuse a
  // Creature saga): that is no look the maker picked, so the memory keeps
  // the look meanwhile (the #838 re-check).
  const sagaCreatureFallbackRef = useRef(false);
  const sagaLookNow = isSagaLookToReturnTo(watched.frame_style?.template) ? normalizeFrameTemplate(watched.frame_style?.template) : null;
  useEffect(() => {
    if (sagaLookNow && !sagaCreatureFallbackRef.current) sagaLookRef.current = sagaLookNow;
  }, [sagaLookNow]);
  // Another card loaded (the form's reset key): its own look, none held.
  useEffect(() => {
    const loaded = getValues("frame_style.template");
    sagaLookRef.current = isSagaLookToReturnTo(loaded) ? normalizeFrameTemplate(loaded) : null;
    sagaCreatureFallbackRef.current = false;
  }, [resetKey, getValues]);
  /** Another card starts (Start over, an import, an AI fill or an idea that
   *  names its frame, another card loaded): the look memory is the new
   *  card's own frame, never the card before it's. */
  const resetSagaLook = (template: FrameTemplate | string | null | undefined) => {
    sagaLookRef.current = isSagaLookToReturnTo(template) ? normalizeFrameTemplate(template) : null;
    sagaCreatureFallbackRef.current = false;
  };
  // The frame the Legendary entry judges the card on (TODO 4.5d, the #838
  // re-check): a NEW saga the switch put on the textured look goes to the
  // saga frame, crown on, when it becomes Legendary (the word-follow below),
  // so the chip is judged there and picking it does what typing the word
  // does. A textured look the maker picked, an edit and a remix keep the
  // chip's own rules (undefined: the card's frame).
  const legendaryFrame: FrameTemplate | undefined =
    kind === "saga" && sagaDefaultFrame && !isRevise && normalizeFrameTemplate(watched.frame_style?.template) === "saganyx" ? "saga" : undefined;
  /** The type words the switch reads (Legendary, Creature). */
  const sagaWordsNow = () => ({ cardType: getValues("card_type"), supertype: getValues("supertype") });
  /** The saga look to come back to in `colorKey` (see sagaLookRef). */
  const sagaLookBack = (colorKey: string) =>
    sagaLookToReturnTo({
      switchOn: sagaDefaultFrameRef.current,
      lastLook: sagaLookRef.current,
      colorKey,
      verifiedKeys: new Set(verifiedFrameKeys),
      words: sagaWordsNow(),
    });
  // A NEW saga whose type words say Creature (TODO 4.5d: FIN's "Summon:"
  // cards) follows onto the saga creature body — the type bar raised, a box
  // for its abilities and a P/T — where it is verified in the card's colour,
  // and back to the saga frame when the words stop saying Creature (the
  // server refuses the body there): sagaCreatureFrameFor, the Nyx follow's
  // rules (real edits only, only when the words change, never an unverified
  // combo, never an admin's saved frame preview). A stored saga keeps its
  // frame; the Frame section's tiles are the way back.
  const sagaCreatureWords = `${kind}|${typeLineHasWord({ cardType: watched.card_type, supertype: watched.supertype }, "Creature")}`;
  const lastSagaCreatureRef = useRef(sagaCreatureWords);
  useEffect(() => {
    if (lastSagaCreatureRef.current === sagaCreatureWords) return;
    lastSagaCreatureRef.current = sagaCreatureWords;
    if (isRevise || !isDirty || vehicleFramePinned) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const colorKey = pickFrameColorKey(getValues("color_identity"));
    // Off the body, back to the saga look it came from (TODO 4.5d, the #838
    // check): the default switch's answer while it is on, else the look the
    // maker picked — never always the saga frame.
    const words = { cardType: getValues("card_type"), supertype: getValues("supertype") };
    const back = sagaLookToReturnTo({
      switchOn: sagaDefaultFrameRef.current,
      lastLook: sagaLookRef.current,
      colorKey,
      verifiedKeys: new Set(verifiedFrameKeys),
      words,
    });
    const verified = new Set(verifiedFrameKeys);
    let next = sagaCreatureFrameFor(kind, current, words, back);
    // The saga creature body unverified in the colour: a saga on a look for
    // plain sagas — the textured saga, the MH2 sketch saga, which refuse a
    // Creature saga (sagaCreatureFrameFits) — goes to the saga frame
    // meanwhile, as the server would have it (the #838 re-check), and comes
    // back to its look when the word goes.
    if (kind === "saga" && isPlainSagaLook(current) && next === "sagacreature" && !isFrameComboAvailable(next, colorKey, verified)) {
      next = "saga";
      sagaCreatureFallbackRef.current = true;
    } else if (kind === "saga" && current === "saga" && sagaCreatureFallbackRef.current && !typeLineHasWord(words, "Creature")) {
      sagaCreatureFallbackRef.current = false;
      next = back;
    }
    if (next === current) return;
    if (!isFrameComboAvailable(next, colorKey, verified)) return;
    setValue("frame_style.template", next, { shouldDirty: true });
  }, [kind, sagaCreatureWords, isRevise, isDirty, vehicleFramePinned, getValues, setValue, verifiedFrameKeys]);
  // A NEW saga still on the default switch whose words come to say LEGENDARY
  // goes to the saga frame, its crown on (as the Legendary chip sets it): no
  // legendary textured saga is printed, and the saga frame draws the crown
  // (TODO 4.6f) — and back to the textured look where it is verified when
  // the word goes (TODO 4.5d, the #838 check; saga-frame-auto.ts). The
  // Creature follow's rules: real edits only, only when the word changes.
  const sagaLegendWords = `${kind}|${supertypeHasWord(watched.supertype, "Legendary")}`;
  const lastSagaLegendRef = useRef(sagaLegendWords);
  useEffect(() => {
    if (lastSagaLegendRef.current === sagaLegendWords) return;
    lastSagaLegendRef.current = sagaLegendWords;
    if (isRevise || !isDirty || vehicleFramePinned || kind !== "saga" || !sagaDefaultFrameRef.current) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const words = { cardType: getValues("card_type"), supertype: getValues("supertype") };
    const next = defaultSagaFrameIn(current, pickFrameColorKey(getValues("color_identity")), new Set(verifiedFrameKeys), words);
    if (!next || next === current) return;
    setValue("frame_style.template", next, { shouldDirty: true });
    if (next === "saga" && supertypeHasWord(words.supertype, "Legendary")) setValue("frame_style.crown", true, { shouldDirty: true });
  }, [kind, sagaLegendWords, isRevise, isDirty, vehicleFramePinned, getValues, setValue, verifiedFrameKeys]);
  // A saga moved on or off the saga creature frame (TODO 4.5d) reads its
  // rows again from its TEXT for the new frame: a text with no stored rows
  // splits the lines after its last chapter into the box there, and joins
  // them to the chapter everywhere else — as each frame draws them. An EDIT
  // reads the STORED card (card-fields sagaRowsForFrame; the untouched card
  // then still saves its stored text byte for byte, openedForFrame); a new
  // card the text that arrived (an import landing on the saga frame, then
  // following its Creature word onto the body). Only while the rows still
  // read as that text: an edited row stays as the maker left it, the box's
  // text with it (saved on any frame while it holds a value).
  const onSagaCreatureFrame = kind === "saga" && isSagaCreatureDress(normalizeFrameTemplate(watched.frame_style?.template));
  const lastSagaCreatureFrameRef = useRef({ on: onSagaCreatureFrame, template: watched.frame_style?.template });
  useEffect(() => {
    const before = lastSagaCreatureFrameRef.current;
    const template = getValues("frame_style.template");
    lastSagaCreatureFrameRef.current = { on: onSagaCreatureFrame, template };
    if (before.on === onSagaCreatureFrame || kind !== "saga") return;
    const values = getValues();
    let rows: Pick<FormValues, "saga_intro" | "saga_chapters" | "saga_creature_text">;
    if (isEdit && card) {
      if (!structuredRowsUntouched("saga", values, openedForFrame(defaults, card, before.template))) return;
      rows = sagaRowsForFrame(card, template);
    } else {
      const seeded = { ...values, ...sagaSeedFor(values.rules_text, before.template) };
      if (!values.rules_text.trim() || !structuredRowsUntouched("saga", values, seeded)) return;
      rows = sagaSeedFor(values.rules_text, template);
    }
    setValue("saga_intro", rows.saga_intro, { shouldDirty: true });
    setValue("saga_chapters", rows.saga_chapters, { shouldDirty: true });
    setValue("saga_creature_text", rows.saga_creature_text, { shouldDirty: true });
  }, [onSagaCreatureFrame, isEdit, card, kind, defaults, getValues, setValue]);
  // A NEW split card follows its Fuse line onto the split frame's fuse dress
  // (TODO 4.7's fuse, owner Q1 of #873 "as recommended";
  // lib/creator/fuse-follow.ts): while either half's text holds a Fuse line
  // — the line the bar would print — the card wears the dress, and the
  // split frame while no half does, each only where its save passes the
  // save's own gates in the colours the card has (fuseFollowSaveRefusal:
  // the first part's colour, and the second part's — the colour its cost
  // asks for — while each part is in its own colour), on the set the action
  // will gate with (the published one, the pickable one for a save flagged
  // as a frame preview); else it stays where it is — silently, as the Nyx
  // follow: until the owner ticks the dress nothing changes. ONE answer for
  // the card as it stands (fuseFollowTarget), asked again whenever one of its
  // inputs changes — the halves' Fuse line, the kind, the card's colour, the
  // first part's own colour, the part-colour switch, the second part's cost
  // or colour (fuseFollowInputs) — and taken one step at a time
  // (fuseFollowStep, the token text box's rule): the follow moves only a
  // frame it would itself have chosen for the inputs it last judged, so the
  // order a maker typed things in never matters (M1 of #877's check) while a
  // frame an import, an idea or an AI fill settled on stands until the
  // maker's own edits change the answer to it — and an edit undone (the
  // inputs back to the settled ones) never moves anything (N1 of the
  // re-check). While the halves' text changes the follow waits
  // FUSE_FOLLOW_SETTLE_MS after the LAST keystroke (or a blur), so the frame
  // never flips while the maker types (L2). Real edits only, never on an
  // edit or a remix (stored cards keep their frame); a Variations pick
  // sticks.
  /** The follow's inputs as the card stands — the second part's colour as
   *  the card asks for it (its cost's while the colour follows the cost:
   *  never the colour follow's per-frame fill, which a move changes). */
  const fuseFollowInputs = () => {
    const values = getValues();
    const back = values.has_back_face ? values.back_face : null;
    const secondPart = back
      ? { colors: back.color_identity, cost: back.cost, followsCost: partColorFollow.followsCost(back.color_identity) }
      : null;
    const kindNow = kindFromCard(values.card_type, values.frame_style?.template);
    const holds = halvesHoldFuseLine(values.rules_text, back?.rules_text);
    const colours = JSON.stringify([
      [...(values.color_identity ?? [])].sort(),
      values.frame_style?.firstPartColor ?? null,
      values.frame_style?.partColor ?? true,
      secondPart ? [...(intendedSecondPartColors(secondPart) ?? [])].sort() : null,
    ]);
    // A snapshot (fuseJudgedRef keeps it across edits): the form's values
    // are live objects a later setValue changes in place.
    const inputs: FuseFollowInputs = structuredClone({
      kind: kindNow,
      holdsFuseLine: holds,
      card: {
        cardType: values.card_type,
        supertype: values.supertype,
        subtypes: parseSubtypes(values.subtypes_text),
        title: values.title,
        rulesText: values.rules_text,
        colorIdentity: values.color_identity,
        frameStyle: values.frame_style,
      },
      secondPart,
    });
    return {
      values,
      inputs,
      kind: kindNow,
      holds,
      colours,
      // Every input the follow reads, as one value (a round trip's test).
      key: `${kindNow}|${holds}|${colours}`,
      // The halves' text itself: a keystroke restarts a pending wait.
      text: `${values.rules_text ?? ""}\u0000${back?.rules_text ?? ""}`,
    };
  };
  type FuseSeen = { kind: CardKind; holds: boolean; colours: string; text: string };
  // The inputs last seen (for the effect), and the evaluation waiting for
  // the text to settle.
  const fuseSeenRef = useRef<FuseSeen | null>(null);
  const fuseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The inputs the frame was last judged on (fuseFollowStep's `previous`),
  // and the inputs (their key) and FRAME an import, an idea or an AI fill
  // settled the card with: while the card still wears that frame and its
  // inputs are back to those, nothing moves (N1) — a kind changed and
  // changed back included — while a card the follow, a pick or a kind change
  // has since moved off that frame is no round trip (the second re-check's
  // NK / FPICK).
  const fuseJudgedRef = useRef<FuseFollowInputs | null>(null);
  const fuseSettledRef = useRef<{ key: string; frame: FrameTemplate } | null>(null);
  // A frame picked under Variations: it sticks while the card stays a split
  // card (fusePinnedRef — onFramePick, the walk-through's combo under test).
  const fusePinnedRef = useRef(false);
  const cancelFuseFollow = () => {
    if (fuseTimerRef.current !== null) clearTimeout(fuseTimerRef.current);
    fuseTimerRef.current = null;
  };
  /** Take the follow's step, now. */
  const runFuseFollow = () => {
    cancelFuseFollow();
    const now = fuseFollowInputs();
    const previous = fuseJudgedRef.current ?? now.inputs;
    fuseJudgedRef.current = now.inputs;
    if (isRevise || !isDirty || fusePinnedRef.current) return;
    const { values } = now;
    const current = normalizeFrameTemplate(values.frame_style?.template);
    const settled = fuseSettledRef.current;
    const next = fuseFollowStep(
      { template: current, previous, next: now.inputs, settledHere: settled !== null && settled.key === now.key && settled.frame === current },
      // The gates on the set the action will gate with: the pickable one —
      // the one the colour follow fills from — where the save carries the
      // frame-preview flag (an admin's previewed combo: the server gates
      // none of it), else the published one (L1). The flag is the JUDGED
      // card's — its own colour — for the inputs before the edit as for
      // the card now (the second re-check's PREV).
      {
        pickable: partColorVerifiedKeys,
        published: new Set(publishedFrameKeys),
        previewSave: (template, judged) =>
          previewSaveFor({
            color_identity: [...(judged.colorIdentity ?? [])],
            frame_style: { ...values.frame_style, ...(judged.frameStyle ?? {}), template } as FormValues["frame_style"],
          }),
      },
    );
    if (next === current) return;
    // (The settled frame is gone: the follow carries the card from here.)
    fuseSettledRef.current = null;
    setValue("frame_style.template", next, { shouldDirty: true });
  };
  // The timer and the blur call the latest render's (its isDirty).
  const runFuseFollowRef = useRef(runFuseFollow);
  useEffect(() => {
    runFuseFollowRef.current = runFuseFollow;
  });
  // (No evaluation outlives the form.)
  useEffect(() => () => {
    if (fuseTimerRef.current !== null) clearTimeout(fuseTimerRef.current);
  }, []);
  /** A field lost focus: a follow waiting for the text to settle runs now. */
  const flushFuseFollow = () => {
    if (fuseTimerRef.current !== null) runFuseFollowRef.current();
  };
  useEffect(() => {
    const now = fuseFollowInputs();
    const seen = fuseSeenRef.current;
    if (seen && seen.kind === now.kind && seen.holds === now.holds && seen.colours === now.colours && seen.text === now.text) return;
    fuseSeenRef.current = { kind: now.kind, holds: now.holds, colours: now.colours, text: now.text };
    if (!seen) {
      fuseJudgedRef.current = now.inputs;
      return;
    }
    // Another kind's pick is no split card's (the token's rule). (The
    // settled frame is NOT forgotten here: a kind changed and changed back
    // is a round trip like any other — the guard reads the frame the card
    // wears, so a card a kind change took off its settled frame follows
    // again, and one still on it stays; the third re-check's FFKRT.)
    if (seen.kind !== now.kind) fusePinnedRef.current = false;
    if (seen.kind === now.kind && seen.colours === now.colours) {
      // The halves' text alone (L2): a changed answer starts the wait, and
      // every keystroke while it waits starts it again — the frame never
      // flips while the maker is still typing.
      if (seen.holds !== now.holds || fuseTimerRef.current !== null) {
        cancelFuseFollow();
        fuseTimerRef.current = setTimeout(() => runFuseFollowRef.current(), FUSE_FOLLOW_SETTLE_MS);
      }
      return;
    }
    runFuseFollowRef.current();
    // (fuseFollowInputs reads the form itself; these are the inputs that
    // change it.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    watched.card_type,
    watched.frame_style?.template,
    watched.frame_style?.partColor,
    watched.frame_style?.firstPartColor,
    watched.color_identity,
    watched.rules_text,
    watched.has_back_face,
    watched.back_face?.rules_text,
    watched.back_face?.cost,
    watched.back_face?.color_identity,
  ]);
  /** An import, an AI fill or an idea wrote the card (or the admin's walk
   *  through its combo under test): the frame the card wears now stands for
   *  the card it is now — the follow's step judges the next edit against
   *  these inputs, a frame the follow would not have chosen stays until the
   *  maker's own edits change its answer to it, and the inputs back to these
   *  never move it — and a follow still waiting is dropped. `pinned` sets
   *  the pick (an import's frame: automatic again; the walk-through's combo:
   *  pinned); absent, a pick the maker made stays (an AI fill or an idea
   *  that names no frame) — while the card stays of its kind. */
  const settleFuseFollow = (pinned?: boolean) => {
    cancelFuseFollow();
    const before = fuseSeenRef.current;
    const now = fuseFollowInputs();
    fuseSeenRef.current = { kind: now.kind, holds: now.holds, colours: now.colours, text: now.text };
    fuseJudgedRef.current = now.inputs;
    fuseSettledRef.current = { key: now.key, frame: normalizeFrameTemplate(now.values.frame_style?.template) };
    if (pinned !== undefined) fusePinnedRef.current = pinned;
    else if (before && before.kind !== now.kind) fusePinnedRef.current = false;
  };
  // The token's frame follows its text (TODO 4.49 (b) and 4.48, owner
  // decisions 2026-09-29). On the 2014–19 arch the text box comes and goes
  // with the rules or flavour text; on the full-art design the height (no
  // box, the regular box, the tall box) follows the text as it grows or
  // shrinks (lib/creator/token-frame-auto.ts followTokenHeight). Real edits
  // only (isDirty) — and on a remix too: the text is not locked there, and
  // a token given its first flavour line belongs in the box as much as a
  // new one. An EDIT follows too, but never here: an edit never sends its
  // template, so the server moves the frame, and the edit's preview asks the
  // server's own function (editFrameFollow, after the live rules below —
  // owner decision 2026-11-22). Entering the token kind (never while revising: the
  // type is locked) is where a NEW token starts: on the M15 era's standard,
  // the full-art template its text asks for once that template is verified
  // in the card's colour (the default switch, newTokenFrame), else the arch
  // round 11 picks; on any other era's token frame, the text box it wants.
  // After that the frame follows only while it is the one the text picked
  // before the edit (followTokenTextBox / followTokenHeight): a variation
  // picked by hand in the setup panel's Variations — or a stored card whose
  // frame disagrees with its text — sticks. A Frame-section pick goes back
  // to automatic. The Artifact word's dress is the type-word effect's
  // (above); this one moves only the box and the height. An import or an AI
  // fill that names its frame decides it itself (settleTokenTextFollow).
  // Never an unverified combo: the card keeps its frame and says so. Nor an
  // admin's saved frame preview (TODO 2.3): it previews its frame, so an
  // edit of its text never moves it to another combo — the walk-through's
  // rule, and migration 0129's (it leaves frame previews where they are).
  const tokenText = useMemo(
    () =>
      tokenFrameText({
        cardType: watched.card_type || null,
        supertype: watched.supertype,
        subtypes: parseSubtypes(watched.subtypes_text),
        rulesText: watched.rules_text,
        flavorText: watched.flavor_text,
        power: watched.power,
        toughness: watched.toughness,
      }),
    [
      watched.card_type,
      watched.supertype,
      watched.subtypes_text,
      watched.rules_text,
      watched.flavor_text,
      watched.power,
      watched.toughness,
    ],
  );
  const tokenFramePinned = isEdit && card?.frame_preview === true;
  const lastTokenTextRef = useRef({ kind, text: tokenText });
  const manualTokenFrameRef = useRef(false);
  // The default switch's pick (owner decision 1, 2026-09-29): a NEW token
  // entered on the arch wears newTokenFrame's frame — and keeps wearing the
  // switch's pick in whatever colour is chosen next, since the Card step
  // asks the colour last and a new card starts colourless:
  // handleColorIdentityChange moves it (defaultTokenFrameIn) and the colour
  // tiles offer every colour that pick is verified in. A frame the user, an
  // import or an AI fill picks ends it, as does leaving the token kind. The
  // ref serves the handlers (a frame pick that switches the colour runs
  // both in one event), the state the tiles.
  const tokenDefaultFrameRef = useRef(false);
  const [tokenDefaultFrame, setTokenDefaultFrameState] = useState(false);
  const setTokenDefaultFrame = (on: boolean) => {
    tokenDefaultFrameRef.current = on;
    setTokenDefaultFrameState(on);
  };
  const verifiedFrameSet = useMemo(() => new Set(verifiedFrameKeys), [verifiedFrameKeys]);
  // The saga's and the token's default switches follow the COLOUR, whoever
  // writes it (TODO 3b.39; the Class / Case switch's rule): a colour chip,
  // the cost prompt's "Switch" (pips-panel.tsx writes color_identity
  // itself), an idea, an AI fill that names no frame. A NEW saga still on
  // the switch's pick goes onto the textured saga where it is verified in
  // the colour and back to the saga frame where it isn't (TODO 4.5d;
  // defaultSagaFrameIn: a saga that left the two looks — the saga creature
  // body, Two faces — stays where it is); a NEW token onto the full-art
  // design where it is verified and back to the arch where it isn't (owner
  // decision 1), and says so. A frame the maker, an import or an AI fill
  // picks has ended the switch by then, and so has Start over. Declared
  // BEFORE the token's text follow (below), on purpose: one write that
  // changes the colour and the text together (an idea, a fill) is judged
  // here once, for both (defaultTokenFrameIn reads the new text), and the
  // text follow then finds the frame its text asks for — one toast, never
  // its "…isn't verified in blue — keeping" before this one's "using …"
  // (#890's check, R2). Against the token's Nyx colour follow the order
  // doesn't matter: both orders end on the same frame.
  const switchColorKey = pickFrameColorKey(watched.color_identity);
  const lastSwitchColorKeyRef = useRef(switchColorKey);
  useEffect(() => {
    if (lastSwitchColorKeyRef.current === switchColorKey) return;
    lastSwitchColorKeyRef.current = switchColorKey;
    // (A guard only: neither switch is ever armed on an edit or a remix.)
    if (isRevise) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    if (sagaDefaultFrameRef.current && kind === "saga") {
      const words = { cardType: getValues("card_type"), supertype: getValues("supertype") };
      const target = defaultSagaFrameIn(current, switchColorKey, verifiedFrameSet, words);
      if (target && target !== current) setValue("frame_style.template", target, { shouldDirty: true });
    } else if (tokenDefaultFrameRef.current && kind === "token") {
      const target = defaultTokenFrameIn(tokenText, current, switchColorKey, verifiedFrameSet);
      if (!target || target === current) return;
      setValue("frame_style.template", target, { shouldDirty: true });
      if (m20TokenHeightOf(current) && !m20TokenHeightOf(target)) {
        toast.info(`${describeFrame(current)} isn't verified in ${colorWord(switchColorKey)} yet — using ${describeFrame(target)}.`);
      }
    }
  }, [switchColorKey, kind, isRevise, tokenText, getValues, setValue, verifiedFrameSet]);
  useEffect(() => {
    const prev = lastTokenTextRef.current;
    if (prev.kind === kind && sameTokenFrameText(prev.text, tokenText)) return;
    lastTokenTextRef.current = { kind, text: tokenText };
    // (An edit: the server's follow, below.)
    if (isEdit || !isDirty || kind !== "token" || tokenFramePinned) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const colorKey = pickFrameColorKey(getValues("color_identity"));
    const verified = new Set(verifiedFrameKeys);
    const hasText = hasRulesBoxText(tokenText);
    const onHeight = tokenHeightOf(current);
    let next: FrameTemplate | null;
    if (prev.kind !== "token") {
      manualTokenFrameRef.current = false;
      next = isArchTokenFrame(current)
        ? newTokenFrame(tokenText, colorKey, verified)
        : textBoxFrameFor(kind, current, hasText);
    } else if (onHeight) {
      // The full-art design's heights, and the arch's since TODO 4.55 (its
      // textless frame, text box and tall box).
      const target = followTokenHeight({
        ...tokenText,
        template: current,
        previous: prev.text,
        heightPinned: manualTokenFrameRef.current,
      });
      // Only the height moves here, in the dress the card wears (its Nyx
      // starfield too, TODO 4.51): the
      // Artifact word's dress is the type-word effect's (it has already
      // run, and says so when it can't).
      const height = tokenHeightOf(target)?.height;
      next = height && height !== onHeight.height ? tokenTemplate(onHeight.design, height, onHeight.artifact, onHeight.nyx) : null;
      // The arch's tall box not verified in the colour: its regular box
      // stands in, silently (archTallStandIn) — the text shrinks to fit, as
      // before 4.55.
      const standIn = archTallStandIn(next);
      if (standIn && next && !isFrameComboAvailable(next, colorKey, verified)) next = standIn;
    } else if (hasRulesBoxText(prev.text) !== hasText) {
      next = followTokenTextBox({
        kind,
        template: current,
        hasText,
        manual: manualTokenFrameRef.current,
      });
    } else {
      next = null;
    }
    if (!next || next === current) return;
    if (!isFrameComboAvailable(next, colorKey, verified)) {
      toast.info(
        `${describeFrame(next)} isn't verified in ${colorWord(colorKey)} yet — keeping ${describeFrame(current)}.`,
      );
      return;
    }
    setValue("frame_style.template", next, { shouldDirty: true });
  }, [
    kind,
    tokenText,
    isEdit,
    isDirty,
    tokenFramePinned,
    getValues,
    setValue,
    verifiedFrameKeys,
  ]);
  // The borderless planeswalker's tall box follows the ability rows (frames
  // plan 4.33): four rows or more wear the tall frame, fewer the regular one
  // (walkerRowsFrameFor). Real edits only (isDirty), on the planeswalker
  // kind, when the row count crosses the line; only between the two
  // borderless walkers (m15pw and every other frame stay put). Never an
  // unverified combo (the card keeps its frame and says so), never an
  // admin's saved frame preview, and never the walk-through's combo under
  // test (settleTokenTextFollow({ manual: true }) pins it). An EDIT follows
  // its rows through the server's function, as the token does (below).
  // The rows the renderers draw: the row editor's (the rows with text),
  // else a line of the rules text each (walkerRowCount, as liveFaceContent
  // below).
  const walkerTall =
    walkerRowCount({ editorRows: watched.loyalty_abilities, rulesText: watched.rules_text }) >=
    TALL_WALKER_MIN_ROWS;
  // …and the colour (TODO 4.7's tall walker, the #896 check R2): the tall
  // box is taken only where it is verified in the card's colour key, and a
  // colour picked where it isn't brings the card back to the regular box —
  // which STANDS IN for it there, silently (walkerRowsFrameWhere: no toast,
  // the card keeps its frame and its colour, as before the tall box).
  // …and the pair the card wears or will wear (walkerPairOf: its colours'
  // pair, or a Multicolor card's cost pair with the switch on — the #896
  // re-check R4): a two-colour walker wears m15pw's pair dress whatever the
  // order it was built in, the tall box drawing none yet.
  const walkerColorKey = pickFrameColorKey(watched.color_identity);
  const walkerFollowKey = walkerFollowKeyOf(walkerTall, watched.color_identity, watched.frame_style?.twoColor === true, watched.cost);
  const lastWalkerTallRef = useRef(walkerFollowKey);
  const walkerRowsPinnedRef = useRef(false);
  useEffect(() => {
    if (lastWalkerTallRef.current === walkerFollowKey) return;
    lastWalkerTallRef.current = walkerFollowKey;
    if (isEdit || !isDirty || kind !== "planeswalker" || tokenFramePinned || walkerRowsPinnedRef.current) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const next = followWalkerRows({
      kind,
      template: current,
      rows: walkerRowCount({ editorRows: getValues("loyalty_abilities"), rulesText: getValues("rules_text") }),
      available: (template) =>
        walkerTallAvailable(template, {
          colorKey: pickFrameColorKey(getValues("color_identity")),
          verifiedKeys: new Set(verifiedFrameKeys),
          colors: getValues("color_identity"),
          twoColor: getValues("frame_style.twoColor") === true,
          cost: getValues("cost"),
        }),
    });
    if (!next) return;
    setValue("frame_style.template", next, { shouldDirty: true });
  }, [kind, walkerFollowKey, isEdit, isDirty, tokenFramePinned, getValues, setValue, verifiedFrameKeys]);
  /** An import or an AI fill that wrote the card's frame AND its text:
   *  that frame stands — the follow starts again from here, automatic (or,
   *  for the admin walk-through's combo under test, `manual`). The same for
   *  the borderless planeswalker's rows (4.33): `manual` pins the combo. */
  /** The mutate follow (TODO 4.7's mutate) starts again from the card as it
   *  now is: the frame it came with stands, and it is no follow's to take
   *  off. Run where the card's text arrived with a frame of its own — an
   *  import, a restored guest draft, an AI fill that names its frame
   *  (settleTokenTextFollow). */
  const settleMutateFollow = () => {
    lastMutateRef.current = `${kindFromCard(getValues("card_type"), getValues("frame_style.template"))}|${saysMutateKeyword(getValues("rules_text"))}`;
    mutateFollowedRef.current = false;
  };
  const settleTokenTextFollow = ({ manual = false }: { manual?: boolean } = {}) => {
    lastTokenTextRef.current = {
      kind: kindFromCard(getValues("card_type"), getValues("frame_style.template")),
      text: tokenFrameText({
        cardType: getValues("card_type") || null,
        supertype: getValues("supertype"),
        subtypes: parseSubtypes(getValues("subtypes_text")),
        rulesText: getValues("rules_text"),
        flavorText: getValues("flavor_text"),
        power: getValues("power"),
        toughness: getValues("toughness"),
      }),
    };
    manualTokenFrameRef.current = manual;
    // (The follow's own key shape, subtypeDressKeyOf: the frame the card
    // came with stands — an imported Class stays on the import's landing.)
    lastVehicleRef.current = subtypeDressKeyOf(
      kindFromCard(getValues("card_type"), getValues("frame_style.template")),
      parseSubtypes(getValues("subtypes_text")),
    );
    lastNyxRef.current = `${kindFromCard(getValues("card_type"), getValues("frame_style.template"))}|${nyxWordsOf(getValues("card_type"), getValues("supertype"), getValues("subtypes_text"))}`;
    lastSnowRef.current = `${kindFromCard(getValues("card_type"), getValues("frame_style.template"))}|${snowWordsOf(getValues("card_type"), getValues("supertype"), getValues("subtypes_text"))}`;
    // …and the mutate follow (TODO 4.7's mutate): the frame the card came
    // with stands — main's landing of an import, the chooser's pick, a
    // restored draft's, a fill's.
    settleMutateFollow();
    // …and a snow dress that came with the card is its own: no word takes
    // it off.
    snowFollowedRef.current = null;
    nyxFollowedRef.current = null;
    borrowedLeftRef.current = null;
    // …and a frame that came with the card is its own: no colour moves it
    // on or off the token's Nyx dress (TODO 4.51).
    tokenNyxFollowedRef.current = false;
    lastTokenColorKeyRef.current = pickFrameColorKey(getValues("color_identity"));
    lastWalkerTallRef.current = walkerFollowKeyOf(
      walkerRowCount({ editorRows: getValues("loyalty_abilities"), rulesText: getValues("rules_text") }) >= TALL_WALKER_MIN_ROWS,
      getValues("color_identity"),
      getValues("frame_style.twoColor") === true,
      getValues("cost"),
    );
    walkerRowsPinnedRef.current = manual;
    // …and the fuse dress's follow (TODO 4.7's fuse): the card's frame
    // stands for the halves it came with.
    settleFuseFollow(manual);
    setTokenDefaultFrame(false);
    setSagaDefaultFrame(false);
    // …nor the Class / Case switch's (TODO 4.5e PR 3).
    setClassDefaultFrame(false);
    // …and its saga look is its own frame (TODO 4.5d).
    resetSagaLook(getValues("frame_style.template"));
    // …and its type words are its own: nothing a borrowed frame wrote on
    // the card before it is remembered.
    forgetBorrowedWords();
  };

  // A guest's card (TODO HM3): kept in this browser while a visitor signs
  // up, put back in the signed-in creator. A restored card arrived whole, as
  // an import does: its frame, colour pair and part colour stand (the same
  // settling an import runs), and its tags keep following only if the guest
  // never touched them.
  const guestDraftRole = mode === "create" && !deckRemix && !printingPrefill && !card ? guestDraft : null;
  const guestDraftControls = useGuestDraft({
    role: guestDraftRole,
    userId,
    form: methods,
    defaults,
    isDirty,
    tags: autoTags,
    setUploads: setGuestUploads,
    // A challenge's tag survives the guest's own tags, as it does an AI fill's.
    finishValues: initialTag ? (values) => ({ ...values, tags_text: mergeTag(values.tags_text, initialTag) }) : undefined,
    onRestored: () => {
      settleTokenTextFollow();
      markPairTouched();
      partColorFollow.noteImport();
      // A card put back is OPENED, never followed (TODO 4.7, #863 round 3):
      // its colour stays as kept, a colour other than its band's the
      // maker's own pick.
      prototypeFollow.noteOpening();
    },
  });
  useEffect(() => {
    flushGuestDraftRef.current = guestDraftControls.flush;
  });

  // Name follows the subtypes: a printed token is named after them
  // ("Soldier") unless it has a proper name, so an empty title — or the one
  // this wrote last — follows the Subtypes field until the user types one.
  const autoTokenTitleRef = useRef<string | null>(null);
  const lastTokenSubtypesRef = useRef(`${kind}|${watched.subtypes_text}`);
  useEffect(() => {
    const key = `${kind}|${watched.subtypes_text}`;
    if (lastTokenSubtypesRef.current === key) return;
    lastTokenSubtypesRef.current = key;
    if (isRevise || !isDirty || kind !== "token") return;
    const next = followTokenName({
      title: getValues("title") ?? "",
      lastAuto: autoTokenTitleRef.current,
      subtypes: parseSubtypes(watched.subtypes_text),
    });
    if (next === null) return;
    autoTokenTitleRef.current = next;
    setValue("title", next, { shouldDirty: true });
  }, [kind, watched.subtypes_text, isRevise, isDirty, getValues, setValue]);

  // A frame switch the user makes keeps the art's framing (the visible
  // centre carries to the new art window) and drops Etched on an
  // edge-to-edge frame (TODO 3.23; components/creator/use-treatment-switch.ts).
  const artNaturalSize = useImageNaturalSize(watched.art_url);
  useTreatmentSwitch({
    template: watched.frame_style?.template,
    artUrl: watched.art_url,
    natural: artNaturalSize,
    isDirty,
    getValues,
    setValue,
    profileOverrides,
  });

  const goToIndex = (i: number) => {
    setCurrent(Math.max(0, Math.min(i, steps.length - 1)));
    // Navigating a step always shows the front; the back is reached by adding
    // it or by clicking the preview to flip.
    // With Face tabs the selected tab stays: every step edits the face it
    // names, and the preview never changes face by itself (TODO 5.14).
    if (!faceTabs) setPreviewFace("front");
  };
  const goToStepKey = (key: StepKey) => {
    const i = steps.findIndex((s) => s.key === key);
    if (i >= 0) goToIndex(i);
  };
  // ---- Face tabs: a tab change shows the new face's fields from the top ----
  // The switch stays in view while a step scrolls (it is sticky). Selecting
  // the other tab swaps the fields under it; if the step was scrolled, the
  // page is moved — never the focus — so the swapped step starts right
  // under the switch instead of somewhere in its middle. Declared before
  // the field-focus effect below: a "still needed" link scrolls to its
  // field after this.
  const faceNoteRef = useRef<HTMLParagraphElement | null>(null);
  const shownFaceRef = useRef(editFace);
  useEffect(() => {
    if (shownFaceRef.current === editFace) return;
    shownFaceRef.current = editFace;
    const note = faceNoteRef.current;
    const bar = note?.previousElementSibling;
    if (!note || !(bar instanceof HTMLElement) || typeof window.scrollBy !== "function") return;
    const barBottom = bar.getBoundingClientRect().bottom;
    const top = note.getBoundingClientRect().top;
    if (top < barBottom) window.scrollBy({ top: top - barBottom - 12, behavior: "auto" });
  }, [editFace]);

  // ---- "Still needed" links (TODO 5.14) ----
  // Each thing Save still needs is a link: it opens the step that holds the
  // field, opens a closed "More options" fold above it, scrolls it into view
  // and puts the focus there (lib/creator/focus-field.ts). The focus moves
  // in an effect, once the step's panel has rendered.
  const stepPanelsRef = useRef<HTMLDivElement | null>(null);
  // (State, not a ref: a save blocked by a saga row's chapter numbers asks
  // for the focus from handleSubmit's callback too.)
  const [fieldFocus, setFieldFocus] = useState<{ field: string; tick: number } | null>(null);
  /** The step a field is edited on: with Face tabs a back field is on the
   *  step of its front twin (lib/creator/face-tabs.ts). */
  const fieldStepIndex = (field: string) => faceFieldStepIndex(field, steps, faceTabs, backFieldSteps);
  /** Open a field's step — and, with Face tabs, its face's tab. */
  const showField = (field: string) => {
    // A field of the second part that is hidden while empty is put back on
    // screen before anything points at it.
    secondPartFields.reveal(field);
    goToIndex(fieldStepIndex(field));
    if (faceTabs) setPreviewFace(faceOfField(field));
  };
  const goToField = (field: string) => {
    showField(field);
    setFieldFocus((last) => ({ field, tick: (last?.tick ?? 0) + 1 }));
  };
  useEffect(() => {
    if (fieldFocus) revealAndFocusField(stepPanelsRef.current, fieldFocus.field);
  }, [fieldFocus]);
  /** The step a still-needed item lives on, for its link's name. */
  const stepLabelForField = (field: string) => {
    const step = steps[fieldStepIndex(field)];
    return step ? stepLabel(step) : "";
  };
  // Keep the listener-facing nav handle pointed at the latest closure (the
  // hero/palette listeners are registered once with a stable ref).
  useEffect(() => {
    goToStepKeyRef.current = goToStepKey;
  });
  const goBack = () => goToIndex(idx - 1);
  // Navigation never blocks: a guest exploring the flow shouldn't have to
  // invent a title to see step 3. Validation runs at save — submit errors
  // route to the offending step (see onSubmit's error handling) and light the
  // step marker red.
  const goNext = () => goToIndex(idx + 1);

  // Which steps own a field that currently has an error — drives the step
  // marker's error state. Routes nested back_face.* errors to their root.
  const stepsWithErrors = (() => {
    const map = buildFieldToStep();
    const set = new Set<StepKey>();
    for (const name of errorPaths(errors)) {
      // With Face tabs a back field's error lights the step it is on.
      if (faceTabs && faceOfField(name) === "back") {
        const step = steps[faceFieldStepIndex(name, steps, true, backFieldSteps)];
        if (step) set.add(step.key);
        continue;
      }
      const root = name.split(".")[0] as keyof FormValues;
      const key = map.get(root);
      if (key) set.add(key);
    }
    return set;
  })();

  const stepperSteps: StepperStep[] = steps.map((step) => ({
    key: step.key,
    label: stepLabel(step),
    description: step.description,
    hasError: stepsWithErrors.has(step.key),
  }));

  // Color is chosen on the Frame step; the cost→color relationship is now
  // surfaced as an opt-in prompt on the Pips panel (no automatic overwrite).

  // ---- Kind changes: the ONLY writer of frame_style.template. ----
  // The old effect that silently rewrote the frame whenever card_type changed
  // (with a hidden M15 fallback) is gone. Kind changes flow through
  // planKindChange: same-era remaps apply directly; era switches ask first
  // (KindChangeDialog). Programmatic paths (Scryfall import, AI random)
  // auto-accept the fallback with a toast — a dialog mid-import would be
  // hostile.
  const currentTemplate = (watched.frame_style?.template ??
    DEFAULT_FRAME_TEMPLATE) as FrameTemplate;
  const [pendingKindPlan, setPendingKindPlan] = useState<Extract<
    KindChangePlan,
    { action: "confirm" }
  > | null>(null);
  /** Populate the structured row editors from a rules text — used when a
   *  card ARRIVES as a planeswalker/saga (import, AI, kind switch) so the
   *  row editors never open empty while the text sits invisible. */
  const seedStructuredRows = (
    targetKind: CardKind,
    rulesText: string | null | undefined,
  ) => {
    if (!rulesText?.trim()) return;
    // Both editors cap at 6 rows (the printed extreme) and the server refuses
    // more; a long rules text used to seed 7+ rows that could never be saved
    // — and the server's error landed on `face_content`, a key no panel
    // renders, so the card just silently wouldn't save.
    const MAX_STRUCTURED_ROWS = 6;
    if (targetKind === "planeswalker") {
      setValue(
        "loyalty_abilities",
        loyaltyFromRulesText(rulesText)
          .slice(0, MAX_STRUCTURED_ROWS)
          .map((r) => ({
            cost: r.cost ?? "",
            text: r.text,
          })),
        { shouldDirty: true },
      );
    } else if (targetKind === "saga") {
      // (On the saga creature frame the lines after the last chapter seed
      // its box, TODO 4.5d: sagaSeedFor.)
      const saga = sagaSeedFor(rulesText, getValues("frame_style.template"));
      setValue("saga_chapters", saga.saga_chapters, { shouldDirty: true });
      setValue("saga_intro", saga.saga_intro, { shouldDirty: true });
      if (saga.saga_creature_text || getValues("saga_creature_text")) {
        setValue("saga_creature_text", saga.saga_creature_text, { shouldDirty: true });
      }
    }
  };

  /** Carry the loyalty / saga row editors across a kind change (TODO 3b.3).
   *  Leaving a rows-driven kind folds the rows into rules_text, so the work
   *  survives as plain text (the rows only serialize at submit, and only for
   *  their own kind), and then EMPTIES them: rows left behind skipped the
   *  re-seed on the way back, so planeswalker → creature → edit the text →
   *  planeswalker resubmitted the stale abilities. Entering a rows-driven
   *  kind with an empty editor seeds it from the rules text. */
  const carryStructuredRows = (prevKind: CardKind, nextKind: CardKind) => {
    if (prevKind === nextKind) return;
    if (prevKind === "planeswalker") {
      const rows = getValues("loyalty_abilities")
        .map((r) => ({
          cost: r.cost.trim() ? r.cost.trim() : null,
          text: r.text.trim(),
        }))
        .filter((r) => r.text.length > 0);
      if (rows.length > 0) {
        setValue("rules_text", serializeLoyalty(rows), { shouldDirty: true });
      }
      setValue("loyalty_abilities", [], { shouldDirty: true });
    } else if (prevKind === "saga") {
      // (As a save writes them: a row under the stored marker it keeps —
      // and a row whose changed numbers would drop a numeral the editor
      // can't show keeps that numeral in the text, TODO 3b.30.)
      const chapters = sagaRowsForKindSwitch(getValues("saga_chapters")).filter((r) => r.marker);
      const intro = getValues("saga_intro").trim();
      // …and a saga creature's box (TODO 4.5d), after the chapters.
      const creature = (getValues("saga_creature_text") ?? "").trim();
      if (chapters.length > 0 || intro || creature) {
        const rail = serializeSagaMarkers(intro || null, chapters);
        setValue("rules_text", creature ? (rail ? `${rail}\n${creature}` : creature) : rail, {
          shouldDirty: true,
        });
      }
      setValue("saga_chapters", [], { shouldDirty: true });
      setValue("saga_intro", "", { shouldDirty: true });
      setValue("saga_creature_text", "", { shouldDirty: true });
    }
    if (
      nextKind === "planeswalker" &&
      getValues("loyalty_abilities").length === 0
    ) {
      seedStructuredRows(nextKind, getValues("rules_text"));
    }
    if (nextKind === "saga" && getValues("saga_chapters").length === 0) {
      seedStructuredRows(nextKind, getValues("rules_text"));
    }
  };

  // The verification gate applies to KIND changes too — a card type pick
  // must never land on an unpublished frame. When the planned template has
  // no published color, fall back to the kind's first published frame; if
  // the whole kind is unpublished (programmatic paths — the chips are
  // already disabled in the UI), set the type but keep the current frame.
  // Resolve against the CURRENT colour (the user's pick is a fact): the
  // planned template in this colour, else another published frame of the
  // kind in this colour, else the planned template in a colour it has —
  // and say which of those happened. Never an unpublished pair.
  // An emblem's frame is silver in every colour: it resolves in `c`.
  const resolveKindPatchFrame = (patch: KindChangePatch, importColors?: ImportFrameColors) => {
    const kind = kindFromCard(patch.card_type, patch.template);
    // (Read for the card's new type, as the save's gate will: an artifact
    // reads a frame that dresses its colour as the artifact master —
    // Double Feature, TODO 5.9 — as published only with `c` ticked too.)
    const verifiedKeys = verifiedKeysForType(new Set(verifiedFrameKeys), {
      cardType: patch.card_type,
      supertype: getValues("supertype"),
    });
    // An import's kind change is judged in the IMPORT's frame colour where
    // that is published on the kind's frame (importFrameColorKey: a Room's
    // first door, TODO 4.27) — the form's colour is the card before it, and
    // a fresh form's colourless card switched a Room (no `room/c`) to white
    // and said so, a moment before the import set its own colour. Short of
    // that, the form's colour as before.
    const importKey = importColors ? frameColorKeyForKind(kind, importFrameColorKey(patch.template, importColors)) : null;
    // (A dungeon is judged in its stone's TONE — TODO 4.86: its key — never
    // a colour.)
    const currentColorKey =
      kind === "dungeon"
        ? (dungeonMasterKey(getValues("frame_style")) as FrameColorKey)
        : importKey && isFrameComboAvailable(patch.template, importKey, verifiedKeys)
          ? importKey
          : frameColorKeyForKind(kind, pickFrameColorKey(getValues("color_identity")) as FrameColorKey);
    const resolution = resolvePublishedFrame({
      kind,
      candidates: [patch.template],
      colorKey: currentColorKey,
      verifiedKeys,
      prefer: "frame",
    });
    return { currentColorKey, resolution };
  };
  /** A frame that carries a second part: an inline one (adventure, split,
   *  aftermath, flip) or a double-faced front body. */
  // (A battle's back is OPTIONAL — owner Round 68: entering the Battle kind
  // starts its back, as every printed battle has one, but nothing forces it
  // on afterwards: "One face" switches it off.)
  const frameOwnsSecondPart = (template: FrameTemplate | string | null | undefined) =>
    hasInlineBackFace(template ?? undefined) ||
    (templateHasBackFace(template) && (!isBattleFront(template) || battleBackOffered));
  // The second part a change of card type removed, kept IN MEMORY for this
  // visit only (TODO 5.14): picking the kind it belonged to again puts it
  // back. Never sent with a save — the form holds an empty second part
  // while the card is a one-part kind. One slot PER KIND: the question
  // promises "switch back to Transform … it comes back", and a half removed
  // from a Split card on the way must not cost the Transform back its slot.
  const stashedSecondPartRef = useRef<Partial<Record<CardKind, FormValues["back_face"]>>>({});
  /** The next change of frame between a saga's one- and two-faced frames
   *  (TODO 5.5 (b)) is the maker's pick — the Faces row or a Frame tile. */
  const sagaFramePickRef = useRef(false);

  const applyKindPatch = (patch: KindChangePatch, options: { byUser?: boolean; importColors?: ImportFrameColors } = {}) => {
    const { currentColorKey, resolution } = resolveKindPatchFrame(patch, options.importColors);
    // Snapshot BEFORE the writes — the row fold and the land auto-identity
    // below must judge the state the user is leaving, not the one we're
    // creating.
    const prevCardType = getValues("card_type");
    const prevTemplate = getValues("frame_style.template");
    const prevKind = kindFromCard(prevCardType, prevTemplate);
    if (resolution.status === "unavailable") {
      // The type still changes, so the rows fold first: a row-built walker
      // turned into an unpublished battle used to save with empty rules.
      carryStructuredRows(rowsKindOf(prevKind, prevCardType), rowsKindFromCard(patch.card_type, prevTemplate));
      setValue("card_type", patch.card_type, { shouldDirty: true });
      if (patch.has_back_face) {
        setValue("has_back_face", true, { shouldDirty: true });
      }
      toast.info(
        "That card type's frames aren't published yet — keeping the current frame.",
      );
      return;
    }
    const template = resolution.template;
    if (resolution.status === "frame-switched") {
      toast.info(
        `${describeFrame(resolution.fromTemplate)} isn't available in ${colorWord(currentColorKey)} yet — using ${describeFrame(template)}.`,
      );
    } else if (resolution.status === "colour-switched" && kindFromCard(patch.card_type, template) === "dungeon") {
      // A dungeon's "colour" is its stone (TODO 4.86): the first verified
      // tone, said in its words; the card stays colourless.
      const tone = dungeonToneForKey(resolution.colorKey);
      if (tone) setValue("frame_style.dungeonTone", tone, { shouldDirty: true });
      const fromTone = dungeonToneForKey(resolution.fromColorKey);
      toast.info(
        `${fromTone ? DUNGEON_TONE_LABELS[fromTone] : "That stone"} isn't available yet — switched the stone to ${tone ? DUNGEON_TONE_LABELS[tone] : "another"}.`,
      );
    } else if (resolution.status === "colour-switched") {
      setValue("color_identity", [colorIdentityForKey(resolution.colorKey)], {
        shouldDirty: true,
      });
      toast.info(
        `${describeFrame(template)} isn't available in ${colorWord(resolution.fromColorKey)} yet — switched the colour to ${colorWord(resolution.colorKey)}.`,
      );
    }
    const nextKind = kindFromCard(patch.card_type, template);
    // The token picker's type words are the token kind's own (TODO 3b.15):
    // they leave with it, before the land auto-identity judges the
    // supertype below ("Creature" would read as a typed one).
    if (prevKind === "token" && nextKind !== "token") {
      setValue("supertype", supertypeLeavingToken(getValues("supertype")), {
        shouldDirty: true,
      });
    }
    // The word a KIND's pick wrote (the Prototype's "Artifact") and the
    // subtype one wrote (the Room's "Room", borrowed-words.tsx) are the
    // kind's, not the maker's: they never make the identity typed — they
    // leave with the kind after this render (Prototype / Room → Land seeds
    // the basic as from an untouched card).
    const supertypeNow = getValues("supertype") ?? "";
    const prevKindWord = kindTypeWord(prevKind);
    const identitySnapshot = {
      title: getValues("title") ?? "",
      supertype:
        prevKindWord && borrowedSeeds.words().includes(prevKindWord) ? withoutTypeWord(supertypeNow, prevKindWord) : supertypeNow,
      subtypes_text: borrowedSeeds
        .subtypeWords()
        .reduce<string>((acc, word) => withoutSubtypeWord(acc, word), getValues("subtypes_text") ?? ""),
    };
    // Rows fold into rules_text on the way out and seed from it on the way
    // in — before anything else touches the text. (By the rows each side
    // edits — a double-faced card's walker front its loyalty rows, TODO
    // 5.13d.)
    carryStructuredRows(rowsKindOf(prevKind, prevCardType), rowsKindOf(nextKind, patch.card_type));
    // Leaving a frame with an intrinsic second face (Adventure/split/flip)
    // or a double-faced front body (TODO 5.2): that face was forced on for
    // the frame, so drop it with the frame — otherwise an invisible,
    // unfixable back_face.title error followed the card around.
    // (A double-sided token's back — TODO 5.5 (c) — is the token kind's
    // own: it leaves with the kind, kept for the visit like any second part.)
    // It leaves even for a kind whose frame has a second part of its own
    // (Transform, Adventure…): a TOKEN back is never that kind's back face
    // or half — that kind starts its own, below.
    const tokenBackLeaves = prevKind === "token" && nextKind !== "token" && Boolean(getValues("has_back_face"));
    const prevOwnsBack = frameOwnsSecondPart(prevTemplate) || tokenBackLeaves;
    const nextOwnsBack = frameOwnsSecondPart(template);
    // A kind change the user did not make (an import, an AI card) starts
    // from its own data: nothing kept from before is offered back.
    if (!options.byUser) stashedSecondPartRef.current = {};
    if (prevOwnsBack && (!nextOwnsBack || tokenBackLeaves)) {
      // The user was asked first when the part holds anything
      // (SecondPartLossDialog); it is kept for the session all the same.
      const leaving = getValues("back_face");
      if (options.byUser && !isBlankBackFace(leaving)) {
        stashedSecondPartRef.current[prevKind] = {
          ...leaving,
          art_position: { ...leaving.art_position },
          color_identity: [...leaving.color_identity],
        };
      }
      setValue("has_back_face", false, { shouldDirty: true });
      setValue("back_face", EMPTY_BACK_FACE, { shouldDirty: true });
    }
    if (prevKind !== "token" && nextKind === "token" && options.byUser && stashedSecondPartRef.current.token) {
      // Back on the token kind whose back a kind change removed (TODO 5.5
      // (c)): it returns as it was, with its second face on — from a kind
      // whose own second part just left above, too (Transform, Adventure).
      setValue("back_face", stashedSecondPartRef.current.token, { shouldDirty: true });
      delete stashedSecondPartRef.current.token;
      setValue("has_back_face", true, { shouldDirty: true });
      toast.info("Back face restored.");
    }
    // (Its own `if`: a token's back that just left, above, makes way for the
    // second part of a kind that has one — never carried into it.)
    if (nextOwnsBack && isBlankBackFace(getValues("back_face"))) {
      const stashed = options.byUser ? stashedSecondPartRef.current[nextKind] : undefined;
      if (stashed) {
        // Back on the kind whose second part was removed: it returns as it
        // was.
        setValue("back_face", stashed, { shouldDirty: true });
        delete stashedSecondPartRef.current[nextKind];
        toast.info(
          `${(secondPartWordsFor(nextKind)?.second ?? "Back face")} restored${stashed.title.trim() ? ` — “${stashed.title.trim()}”` : ""}.`,
        );
      } else {
        // Entering (or moving between) frames that paint a second face: an
        // untouched one takes the new kind's type — a split's second half
        // used to start, and save, as a Creature (TODO 3b.8). A double-faced
        // kind's back starts as a creature in the front's colour.
        setValue("back_face", blankSecondFaceFor(nextKind), { shouldDirty: true });
      }
    }
    setValue("card_type", patch.card_type, { shouldDirty: true });
    setValue("frame_style.template", template, { shouldDirty: true });
    if (patch.has_back_face || frameOwnsSecondPart(template)) {
      setValue("has_back_face", true, { shouldDirty: true });
    }
    // A NEW transform card starts on today's look (owner decision Q5): the
    // arrows, the back's icon at the right — the pairs one chip away. The
    // key is dropped by the save on any other template.
    if (dfcLayoutForKind(nextKind) === "transform" && !getValues("frame_style.dfcIcon")) {
      setValue("frame_style.dfcIcon", DEFAULT_DFC_ICON, { shouldDirty: true });
    }
    // …and never colourless without an Artifact word (design D2).
    if (dfcLayoutForKind(nextKind)) leaveColourlessDfcFront(template, patch.card_type);
    // The default watermark follows the type (owner decision 2026-09-17):
    // a free account's creature/spell always carries the PipGlyph Rose, and
    // leaving those types drops the forced Rose (it was never a choice).
    // Subscribers keep whatever they picked.
    if (!isPaid) {
      const wasDefault = usesDefaultWatermark(prevCardType);
      const isDefault = usesDefaultWatermark(patch.card_type);
      if (isDefault) {
        setValue(
          "watermark",
          watermarkFormValuesFromValue(defaultWatermarkFor(patch.card_type, false)),
          { shouldDirty: true },
        );
      } else if (wasDefault) {
        setValue("watermark", watermarkFormValuesFromValue(null), { shouldDirty: true });
      }
    }
    // Land auto-identity: picking Land starts you on the basic of the current
    // frame color (colorless → Wastes) — that's what makes the big mana
    // symbol render immediately. Only fires while the identity is untouched
    // (or a previous seed), so it can never overwrite a typed name; leaving
    // Land clears a still-pristine seed the same way.
    if (isSeedableLandIdentity(identitySnapshot)) {
      if (nextKind === "land") {
        const seed = basicLandSeedForColorKey(
          pickFrameColorKey(getValues("color_identity")),
        );
        if (seed) {
          setValue("title", seed.title, { shouldDirty: true });
          setValue("supertype", seed.supertype, { shouldDirty: true });
          setValue("subtypes_text", seed.subtypes_text, { shouldDirty: true });
        }
      } else if (prevCardType === "land" && identitySnapshot.title.trim()) {
        setValue("title", "", { shouldDirty: true });
        setValue("supertype", "", { shouldDirty: true });
        setValue("subtypes_text", "", { shouldDirty: true });
      }
    }
    // A NEW prototype (TODO 4.7, owner decision 5): every printed prototype
    // is an Artifact Creature, so the kind's pick writes "Artifact" into the
    // type words — a word the maker may remove (the frame stays the
    // artifact frame whatever the words say), remembered as a word a pick
    // wrote: it comes out again when the card leaves the kind
    // (kindTypeWord, borrowed-words.tsx). AFTER the land auto-identity:
    // Land → Prototype clears a basic seed first, as for any kind (it kept
    // "Forest" before the Room PR 2c check).
    if (options.byUser && nextKind === "prototype" && prevKind !== "prototype") {
      const word = kindTypeWord(nextKind);
      const supertype = getValues("supertype") ?? "";
      if (word && !typeLineHasWord({ cardType: patch.card_type, supertype }, word)) {
        setValue("supertype", withTypeWord(supertype, word), { shouldDirty: true });
        borrowedSeeds.seed(word);
      }
    }
    // A NEW Room (Room PR 2c, owner decision 5 of 2026-12-02): every
    // printed Room is an "Enchantment — Room", so the kind's pick writes
    // "Room" into the subtypes — a word the maker may remove, remembered as
    // a word a pick wrote: it comes out again when the card leaves the kind
    // (kindSubtypeWord, borrowed-words.tsx' subtype twin). One that was
    // there before the pick is the maker's and is never written or taken.
    // AFTER the land auto-identity: Land → Room clears a basic seed first
    // (a Room is never left named "Forest"), as it does for any kind.
    if (options.byUser && !isRevise && prevKind !== nextKind) {
      const subtype = kindSubtypeWord(nextKind);
      const subtypesNow = getValues("subtypes_text") ?? "";
      if (subtype && !subtypesHaveWord(subtypesNow, subtype)) {
        const change = (text: string) => withSubtypeWord(text, subtype);
        // The styled twin follows (the maker's italic subtypes stay theirs).
        const twin = subtypesTwinAfter(subtypesNow, getValues("subtypes_markup"), change);
        setValue("subtypes_text", change(subtypesNow), { shouldDirty: true });
        if (twin !== null) setValue("subtypes_markup", twin, { shouldDirty: true });
        borrowedSeeds.seedSubtype(subtype);
      }
    }
    // A new token is a Creature token (the picker's default, TODO 3b.15) and
    // common: the token kind hides the rarity chips (owner 2026-09-29).
    if (nextKind === "token" && prevKind !== "token") {
      setValue("supertype", supertypeEnteringToken(getValues("supertype")), {
        shouldDirty: true,
      });
      setValue("rarity", "common", { shouldDirty: true });
    }
    // An emblem has no colour, cost, supertype, stats or rarity (TODO 6.23):
    // they clear on the way in, and so does its optional subtype (a token's
    // "Soldier" would print "Emblem — Soldier"); the rules and art stay. So
    // does the name — unless it only restated the token's subtypes (the
    // name-follow's "Soldier"): an emblem is named after its walker, and a
    // stale "Soldier" over the emblem went unnoticed (titleEnteringEmblem).
    if (nextKind === "emblem" && prevKind !== "emblem") {
      const title = getValues("title") ?? "";
      const kept = titleEnteringEmblem({
        title,
        subtypes: parseSubtypes(getValues("subtypes_text") ?? ""),
        lastAuto: autoTokenTitleRef.current,
      });
      if (kept !== title) setValue("title", kept, { shouldDirty: true });
      autoTokenTitleRef.current = null;
      for (const [field, value] of Object.entries(EMBLEM_ENTRY_VALUES)) {
        setValue(field as keyof FormValues, (Array.isArray(value) ? [...value] : value) as never, {
          shouldDirty: true,
        });
      }
    }
    // A dungeon (TODO 4.86) has no colour (its stone is its tone), cost,
    // supertype, printed subtype, stats or rarity: they clear on the way in;
    // the name, the rooms (its rules text), the art and the artist stay.
    if (nextKind === "dungeon" && prevKind !== "dungeon") {
      for (const [field, value] of Object.entries(DUNGEON_ENTRY_VALUES)) {
        setValue(field as keyof FormValues, (Array.isArray(value) ? [...value] : value) as never, {
          shouldDirty: true,
        });
      }
    }
    // A NEW token entered on the arch is the default switch's (the text
    // follow's effect puts it on newTokenFrame's pick); leaving the token
    // kind ends it.
    if (nextKind !== "token") setTokenDefaultFrame(false);
    else if (prevKind !== "token") setTokenDefaultFrame(!isRevise && isArchTokenFrame(template));
    // A NEW saga entered on the saga frame by the maker starts on the
    // textured saga where it is verified in its colour (TODO 4.5d, the
    // saga's default switch — saga-frame-auto.ts); an import or an AI card
    // names its own frame. Leaving the saga kind ends the switch.
    // Leaving the Enchantment kind ends the Class / Case switch (TODO 4.5e PR 3).
    // Coming BACK re-arms it on purpose: a card whose subtypes still say
    // Class / Case is then a new Class the subtype follow lands again (main
    // lands it on the plain Class again), and the switch is that landing's
    // answer — no frame was picked by hand on the way.
    if (nextKind !== "enchantment") setClassDefaultFrame(false);
    if (nextKind !== "saga") setSagaDefaultFrame(false);
    else if (prevKind !== "saga") {
      const onSwitch = options.byUser === true && !isRevise && template === "saga";
      setSagaDefaultFrame(onSwitch);
      if (onSwitch) {
        const look = newSagaFrame(pickFrameColorKey(getValues("color_identity")), verifiedFrameSet, sagaWordsNow());
        if (look !== template) setValue("frame_style.template", look, { shouldDirty: true });
      }
    }
  };
  /** Carry a planned kind change out: straight away, or after the era
   *  question (KindChangeDialog). */
  const proceedKindPlan = (plan: KindChangePlan) => {
    if (plan.action === "apply") {
      setFrameSubstitution(null);
      applyKindPatch(plan.patch, { byUser: true });
    } else {
      setPendingKindPlan(plan);
    }
  };
  /** A change of card type that would throw the card's second part away —
   *  asked first (TODO 5.14). Null while the question is not open. */
  const [pendingSecondPartLoss, setPendingSecondPartLoss] = useState<{
    loss: SecondPartLoss;
    plan: KindChangePlan;
  } | null>(null);
  /** What picking `next` would remove, judged on the frame the change
   *  really lands on; null when the card keeps a second part, or the part
   *  holds nothing the maker wrote. */
  const secondPartLossFor = (next: CardKind, patch: KindChangePatch): SecondPartLoss | null => {
    // (A double-sided token's back — TODO 5.5 (c) — is the token kind's.)
    const tokenBackLeaves = tokenPairOn && next !== "token";
    if (!frameOwnsSecondPart(getValues("frame_style.template")) && !tokenBackLeaves) return null;
    const { resolution } = resolveKindPatchFrame(patch);
    // An unpublished kind keeps the current frame, and the second part.
    if (resolution.status === "unavailable") return null;
    // (A token's back leaves even for a kind with a second part of its own.)
    if (frameOwnsSecondPart(resolution.template) && !tokenBackLeaves) return null;
    return describeSecondPartLoss({
      face: getValues("back_face"),
      words: partWords,
      fromLabel: KIND_DEFS[kind].label,
      toLabel: KIND_DEFS[next].label,
    });
  };
  /** planKindChange, with a kept TREATMENT (TODO 4.5b: the ghostfire ↔
   *  its walker) taken only where its frame is published in the card's
   *  colour — a walker body in either height (the rows then pick it) — and
   *  else planned again as main did (the era's frame, or the M15 confirm):
   *  never a silent stand-in for a frame nobody can pick yet. */
  const kindPlanFor = (next: CardKind, current: Parameters<typeof planKindChange>[1]): KindChangePlan => {
    const plan = planKindChange(next, current);
    if (plan.action !== "apply" || !plan.treatment) return plan;
    const twins = walkerRowTwinsOf(plan.patch.template);
    const heights = twins ? [plan.patch.template, twins.tall] : [plan.patch.template];
    for (const template of heights) {
      if (resolveKindPatchFrame({ ...plan.patch, template }).resolution.status === "exact") {
        return template === plan.patch.template ? plan : { ...plan, patch: { ...plan.patch, template } };
      }
    }
    return planKindChange(next, current, { keepTreatment: false });
  };
  const kindChipFocusRef = useRef<HTMLElement | null>(null);
  const handleKindSelect = (next: CardKind) => {
    if (next === kind) return;
    const plan = kindPlanFor(next, {
      cardType: watched.card_type,
      template: watched.frame_style?.template,
    });
    const loss = secondPartLossFor(next, plan.patch);
    if (loss) {
      // The chip that was pressed: the focus returns to it when the
      // question closes (a browser that does not focus a clicked button
      // gets the selected chip instead).
      const pressed = typeof document !== "undefined" ? document.activeElement : null;
      kindChipFocusRef.current =
        pressed instanceof HTMLElement && pressed.getAttribute("role") === "radio" ? pressed : null;
      setPendingSecondPartLoss({ loss, plan });
      return;
    }
    proceedKindPlan(plan);
  };
  /** A double-faced FRONT may be colourless only with "Artifact" on its
   *  type line (design D2: the body's `c` is the artifact stand-in). A card
   *  that lands on a DFC front body colourless without the word — a new
   *  card picking Transform, a creature picked for the front — moves to the
   *  first colour the body is verified in and says so; none verified: the
   *  colour stays and the chips say why. */
  const leaveColourlessDfcFront = (template: FrameTemplate, cardType: CardType | "" | null | undefined) => {
    const colour = getValues("color_identity");
    if (pickFrameColorKey(colour) !== "c") return;
    const dfcKind = kindFromCard(cardType, template);
    if (!dfcLayoutForKind(dfcKind)) return;
    if (colorlessFaceAllowed(template, { cardType, supertype: getValues("supertype") }, verifiedFrameSet)) return;
    const verified = framesForKind(dfcKind, verifiedFrameSet).find((choice) => choice.template === template);
    const key = verified?.availableColorKeys.find((k) => k !== "c");
    if (!key) return;
    setValue("color_identity", [colorIdentityForKey(key)], { shouldDirty: true });
    toast.info(
      `A double-faced ${CARD_TYPE_LABEL[cardType || "creature"] ?? "card"} can't be colourless — switched the colour to ${colorWord(key)}.`,
    );
  };
  /** A saga's faces (TODO 5.5 (b), the Card step's Faces row): "Two faces"
   *  moves the card onto the double-faced saga front — in the current
   *  colour where it is published, else in one it is (and says so), as a
   *  frame tile does — and starts its icon family; "One face" goes back to
   *  the saga frame. The back itself comes and goes with the frame (the
   *  effect beside the forced back face). */
  /** A token's faces (TODO 5.5 (c), the Card step's Faces row): "Two faces"
   *  turns the back on — a blank back is a Creature token to start, in the
   *  front's colour until one is picked — and "One face" off; the back's
   *  fields stay in the form for the visit. */
  const handleTokenFaces = (two: boolean) => {
    clearErrors("back_face");
    if (two) {
      const back = getValues("back_face");
      if (isBlankBackFace(back)) {
        setValue("back_face", { ...EMPTY_BACK_FACE, card_type: "token", supertype: "Creature" }, { shouldDirty: true });
      } else if (back.card_type !== "token") {
        setValue("back_face.card_type", "token", { shouldDirty: true });
      }
    } else {
      setPreviewFace("front");
    }
    setValue("has_back_face", two, { shouldDirty: true });
  };
  const handleSagaFaces = (two: boolean) => {
    if (two === sagaTwoFaced) return;
    // (One face: back to the saga look — the default switch's answer while
    // it is on, else the look the maker picked; TODO 4.5d, the #838 check.)
    const target: FrameTemplate = two ? "sagadfcfront" : sagaLookBack(pickFrameColorKey(getValues("color_identity")));
    const verifiedKeys = new Set(verifiedFrameKeys);
    const currentColorKey = pickFrameColorKey(getValues("color_identity")) as FrameColorKey;
    // A double-faced saga needs a colour (lib/creator/saga-faces.ts; owner
    // Round 73): a colourless saga moves to the first colour BOTH faces are
    // published in, and says so. Where no colour has both, the front is
    // taken where it is published (the frame is the pick, as a tile's) and
    // the line says the saga can't be saved with two faces until one does —
    // leaveColourlessDfcFront's rule, in a saga's words.
    const move =
      two && currentColorKey === "c"
        ? sagaTwoFacesColourMove(verifiedKeys, savedDfcIconOf({ frameStyle: getValues("frame_style") }))
        : null;
    const resolution = resolvePublishedFrame({
      kind: "saga",
      candidates: [target],
      colorKey: move?.key ?? currentColorKey,
      verifiedKeys,
      // The frame is what the maker picked: never another frame in its place.
      prefer: "colour",
    });
    if (resolution.status === "unavailable" || resolution.template !== target) {
      toast.info(`${describeFrame(target)} isn't verified yet — keeping the current frame.`);
      return;
    }
    sagaFramePickRef.current = true;
    setFrameSubstitution(null);
    clearErrors(["frame_style", "back_face", "color_identity"]);
    if (two && !getValues("frame_style.dfcIcon")) {
      setValue("frame_style.dfcIcon", DEFAULT_DFC_ICON, { shouldDirty: true });
    }
    setValue("frame_style.template", resolution.template, { shouldDirty: true });
    if (resolution.colorKey !== currentColorKey) {
      setValue("color_identity", [colorIdentityForKey(resolution.colorKey)], { shouldDirty: true });
    }
    if (move) {
      toast.info(move.message);
    } else if (resolution.status === "colour-switched") {
      toast.info(
        `${describeFrame(target)} isn't verified in ${colorWord(resolution.fromColorKey)} yet — switched the colour to ${colorWord(resolution.colorKey)}.`,
      );
    }
    if (!two) setPreviewFace("front");
  };
  /** A double-faced card's FRONT face type (TODO 5.2, the Card step's
   *  face-type row): the type is written and the card moves onto the body
   *  for it — the land front for a land, the spell front for the rest — in
   *  the current colour where that body is verified, else in a colour it
   *  is (and says so), as a frame tile does; a body verified nowhere keeps
   *  the card where it is. A PLANESWALKER front (TODO 5.13d) types its back
   *  a planeswalker, so its pick asks for both faces (walkerFrontPick — the
   *  chip's own answer, #907): the walker front and the walker back behind
   *  it, each in the colour it will wear, or a switch onto a colour where
   *  both are — never resolvePublishedFrame, whose stand-in for the walker
   *  front (no gallery frame) is the SPELL front. */
  const handleDfcFaceTypePick = (next: CardType) => {
    if (next === watched.card_type) return;
    const body = dfcFrontBodyFor(kind, next, dfcLookOf(watched.frame_style?.template));
    if (!body) return;
    const currentColorKey = pickFrameColorKey(getValues("color_identity")) as FrameColorKey;
    const walkerPick =
      next === "planeswalker"
        ? walkerFrontPick({
            kind,
            look: dfcLookOf(watched.frame_style?.template),
            family: getValues("frame_style.dfcIcon"),
            colorKey: currentColorKey,
            colorIdentity: getValues("color_identity"),
            backColorKey: walkerBackColorKeyOf(kind, getValues("back_face.card_type"), getValues("back_face.color_identity")),
            verifiedKeys: new Set(verifiedFrameKeys),
          })
        : null;
    // (The chip is off — aria-disabled, no click — wherever the answer is
    // no pick: a back-colour or unavailable answer keeps the face type, as
    // any unavailable body does.)
    const resolution: FrameResolution = walkerPick
      ? walkerPick.status === "exact"
        ? { status: "exact", template: walkerPick.front, colorKey: walkerPick.colorKey }
        : walkerPick.status === "colour-switched"
          ? { status: "colour-switched", template: walkerPick.front, colorKey: walkerPick.colorKey, fromColorKey: walkerPick.fromColorKey }
          : { status: "unavailable" }
      : resolvePublishedFrame({
          kind,
          candidates: [body],
          colorKey: currentColorKey,
          verifiedKeys: new Set(verifiedFrameKeys),
          prefer: "frame",
        });
    if (resolution.status === "unavailable") {
      toast.info(`${describeFrame(body)} isn't verified yet — keeping the current face type.`);
      return;
    }
    setFrameSubstitution(null);
    // The front's rows follow its face type (TODO 5.13d): a planeswalker
    // front edits loyalty rows — seeded from its rules text — and a front
    // leaving it folds them back into the text.
    carryStructuredRows(rowsKindOf(kind, getValues("card_type")), rowsKindOf(kind, next));
    setValue("card_type", next, { shouldDirty: true });
    setValue("frame_style.template", resolution.template, { shouldDirty: true });
    clearErrors("frame_style");
    // A planeswalker front turns into a planeswalker (TODO 5.13d — every
    // walker-front double-faced card printed): its back is typed so, its
    // power / toughness emptied as the back's type row does.
    const backType = getValues("back_face.card_type");
    if (dfcBackTypeRefusal(resolution.template, backType) === "walker-front") {
      setValue("back_face.card_type", "planeswalker", { shouldDirty: true });
      if (getValues("back_face.power")) setValue("back_face.power", "", { shouldDirty: true });
      if (getValues("back_face.toughness")) setValue("back_face.toughness", "", { shouldDirty: true });
      // (A transform LAND back was colourless — its body's one key: the
      // walker back follows the front again.)
      if (dfcLayout === "transform" && backType === "land") setValue("back_face.color_identity", [], { shouldDirty: true });
      clearErrors("back_face");
      toast.info("A planeswalker front turns into a planeswalker — the back face is a planeswalker too.");
    }
    if (resolution.status === "colour-switched") {
      setValue("color_identity", [colorIdentityForKey(resolution.colorKey)], { shouldDirty: true });
      // (A walker front's switch is the PAIR's: it names what blocked it.)
      toast.info(
        walkerPick?.status === "colour-switched"
          ? walkerSwitchToast(walkerPick.blocker, colorWord(resolution.fromColorKey), colorWord(resolution.colorKey))
          : `${describeFrame(body)} isn't verified in ${colorWord(resolution.fromColorKey)} yet — switched the colour to ${colorWord(resolution.colorKey)}.`,
      );
    }
    leaveColourlessDfcFront(resolution.template, next);
  };
  /** True when the card's current frame draws the two-colour frame (TODO
   *  4.6b): only there does a two-colour AI or idea identity stay a pair. */
  const drawsTwoColorFrame = () =>
    frameAnatomyOf(getValues("frame_style.template")).twoColor.length > 0;
  /** Color chips → keep a pristine basic-land identity in step with the
   *  color (Forest → Mountain when green flips to red; multicolor has no
   *  basic, so the seed clears for the user to name their dual). Inert the
   *  moment the user renames the card. */
  // A full-art token whose words say Enchantment follows the Nyx dress's
  // ONE-colour rule as its colour changes (TODO 4.51, owner Round 74): two
  // colours — the Multicolor choice or a pair, however it was picked —
  // take it to the plain full-art template (4.48's split), one colour (or
  // colourless) onto the dress again, where verified. Until a frame is
  // picked by hand (onFramePick): the dress a maker picks stays, in gold.
  const tokenColorKey = pickFrameColorKey(watched.color_identity);
  const lastTokenColorKeyRef = useRef(tokenColorKey);
  useEffect(() => {
    if (lastTokenColorKeyRef.current === tokenColorKey) return;
    lastTokenColorKeyRef.current = tokenColorKey;
    if (kind !== "token" || !tokenNyxFollowedRef.current || isRevise || !isDirty || tokenFramePinned) return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    if (m20TokenHeightOf(current) === null) return;
    const plain = m20TokenTwinWithoutNyx(current);
    const target = followsTokenNyxDressIn(tokenColorKey)
      ? enchantmentFrameFor("token", plain, { cardType: "token", supertype: getValues("supertype") }, tokenColorKey)
      : plain;
    if (target === current || !isFrameComboAvailable(target, tokenColorKey, verifiedFrameSet)) return;
    setValue("frame_style.template", target, { shouldDirty: true });
  }, [tokenColorKey, kind, isRevise, isDirty, tokenFramePinned, getValues, setValue, verifiedFrameSet]);

  // A new Class / Case still on the switch's pick follows the colour (TODO
  // 4.5e PR 3): onto its textured look where that is verified in the
  // colour, back to the plain frame where it isn't (or the colour is gold,
  // two-colour or colourless). The COLOUR, whoever writes it — a colour
  // chip, the cost prompt's "Switch" (pips-panel.tsx writes color_identity
  // itself) — never one handler: the check of #875 found the prompt
  // recolouring a white Class on the textured look to red, a combo the save
  // refuses. (The saga and token switches follow it the same way, above —
  // TODO 3b.39.)
  const classColorKey = pickFrameColorKey(watched.color_identity);
  const lastClassColorKeyRef = useRef(classColorKey);
  useEffect(() => {
    if (lastClassColorKeyRef.current === classColorKey) return;
    lastClassColorKeyRef.current = classColorKey;
    if (!classDefaultFrameRef.current || kind !== "enchantment") return;
    const current = normalizeFrameTemplate(getValues("frame_style.template"));
    const target = defaultClassFrameIn(current, classColorKey, verifiedFrameSet);
    if (target && target !== current && isFrameComboAvailable(target, classColorKey, verifiedFrameSet)) {
      setValue("frame_style.template", target, { shouldDirty: true });
    }
  }, [classColorKey, kind, getValues, setValue, verifiedFrameSet]);

  const handleColorIdentityChange = (next: ColorIdentity[]) => {
    // (The saga's, token's and Class / Case's default switches follow the
    // colour in their effects above, whoever writes it — TODO 3b.39.)
    if (watched.card_type !== "land") return;
    const identity = {
      title: getValues("title") ?? "",
      supertype: getValues("supertype") ?? "",
      subtypes_text: getValues("subtypes_text") ?? "",
    };
    if (!identity.title.trim() || !isSeedableLandIdentity(identity)) return;
    const seed = basicLandSeedForColorKey(pickFrameColorKey(next));
    setValue("title", seed?.title ?? "", { shouldDirty: true });
    setValue("supertype", seed?.supertype ?? "", { shouldDirty: true });
    setValue("subtypes_text", seed?.subtypes_text ?? "", {
      shouldDirty: true,
    });
  };
  /** The frame a pick of each colour lands the card on while a default
   *  switch holds it (the colour chips' tiles, CardSetupPanelProps
   *  .colorFrameFor — and the cost prompt's "Switch", below); null = none
   *  verified there; undefined: the card's own frame. A saga on the switch
   *  that left its two looks (the saga creature body, Two faces) is judged
   *  on the frame it wears: the switch moves it nowhere there (TODO 3b.39 —
   *  every other colour was off). */
  const colorPickFrameFor: ((colorKey: string) => FrameTemplate | null) | undefined =
    tokenDefaultFrame && kind === "token"
      ? (colorKey) => defaultTokenFrameIn(tokenText, normalizeFrameTemplate(currentTemplate), colorKey, verifiedFrameSet)
      : sagaDefaultFrame && kind === "saga"
        ? (colorKey) => {
            const current = normalizeFrameTemplate(currentTemplate);
            return isSagaLookFrame(current) ? defaultSagaFrameIn(current, colorKey, verifiedFrameSet, sagaWordsNow()) : current;
          }
        : kind === "enchantment" && !isRevise && classLookBase(currentTemplate) !== null
          ? (colorKey) => {
              // The switch's frame in each colour while it holds (TODO
              // 4.5e PR 3), else the card's own; null where that isn't
              // verified.
              const frame = classDefaultFrameRef.current
                ? defaultClassFrameIn(currentTemplate, colorKey, verifiedFrameSet)
                : normalizeFrameTemplate(currentTemplate);
              return frame && isFrameComboAvailable(frame, colorKey, verifiedFrameSet) ? frame : null;
            }
          : kind === "planeswalker" && !isRevise && walkerRowTwinsOf(normalizeFrameTemplate(currentTemplate)) !== null
            ? (colorKey) =>
                // A walker on a box with two heights (TODO 4.7's tall walker,
                // the #896 check R2 — and the borderless pair, 4.33): the
                // height its rows pick in that colour, the regular box
                // standing in where the tall one isn't verified there — so
                // the tall box never locks a colour the regular box is
                // verified in (the follow moves the card there).
                walkerRowsFrameWhere(
                  kind,
                  normalizeFrameTemplate(currentTemplate),
                  walkerRowCount({ editorRows: watched.loyalty_abilities, rulesText: watched.rules_text }),
                  (template) =>
                    walkerTallAvailable(template, {
                      colorKey,
                      verifiedKeys: verifiedFrameSet,
                      // (The card's own colours in its own key — a pair stays
                      // a pair — else that chip's; and the cost, whose pair a
                      // Multicolor walker will wear: walkerPairOf.)
                      colors: colorKey === walkerColorKey ? watched.color_identity : [colorIdentityForKey(colorKey)],
                      twoColor: watched.frame_style?.twoColor === true,
                      cost: watched.cost,
                    }),
                )
            : undefined;
  /** Where colorPickFrameFor has none in a colour, the frame that colour
   *  would need — the one the switch lands on once it is verified there —
   *  for the words that say why (#890's check, R4): never the frame the
   *  card wears. */
  const colorPickNeededFor = (colorKey: string): FrameTemplate => {
    const current = normalizeFrameTemplate(currentTemplate);
    if (tokenDefaultFrame && kind === "token") return newTokenFrame(tokenText, colorKey, verifiedFrameSet);
    if (sagaDefaultFrame && kind === "saga") return newSagaFrame(colorKey, verifiedFrameSet, sagaWordsNow());
    const plain = classLookBase(current);
    if (plain) return classDefaultFrameRef.current ? newClassFrame(plain, colorKey, verifiedFrameSet) : current;
    return current;
  };
  /** A two-faced saga's back with no colour of its own wears the front's
   *  (TODO 5.5 (b); the back's save gate, resolveDfcBackFace): the body it
   *  would wear in `colors` — a colour that body isn't verified in is off
   *  on the chips and the "Switch" (the sagaTwoFacesColour rule, #890's
   *  check R1), whether or not the switch holds. Null: no such back. (Every
   *  other double-faced front leaves its back to the save, as before.) */
  const sagaBackTakesColour =
    !isRevise && sagaTwoFaced && dfcLayout !== null && watched.has_back_face && (watched.back_face.color_identity ?? []).length === 0;
  const colorOtherFaceFor = sagaBackTakesColour
    ? (colors: readonly ColorIdentity[]): FrameTemplate | null =>
        creatorBackBodyFor({
          mode,
          layout: dfcLayout!,
          backType: watched.back_face.card_type,
          backSubtypes: watched.back_face.subtypes_text,
          backSupertype: watched.back_face.supertype,
          family: dfcFamily,
          look: dfcLookOf(watched.frame_style?.template),
          backColorIdentity: [],
          frontColorIdentity: colors,
          backRulesText: watched.back_face.rules_text ?? null,
          verifiedKeys: battleVerifiedKeys,
          storedBackTemplate,
          storedFamily: storedDfcFamily,
        })
    : undefined;
  /** A card whose FRONT is a planeswalker body (TODO 5.13d) turns into a
   *  planeswalker: its back is the walker back its family derives, in the
   *  back's own colour or — following the front — the front's. A front
   *  colour is on only where BOTH faces save there (#907's follow-up: the
   *  pair rule the Front face's Planeswalker chip reads,
   *  walkerColourBlocker) — on the chips (their words) and the cost
   *  prompt's "Switch" (a sentence naming the colour). Null on any other
   *  front (the blocker reads the template); undefined on an edit or a
   *  remix (no Card step, no prompt: the colour is locked). */
  const walkerColourRefusal =
    !isRevise
      ? (colorKey: string, named = false): string | null => {
          const blocker = walkerColourBlocker({
            front: watched.frame_style?.template,
            family: watched.frame_style?.dfcIcon,
            colorKey,
            backColorKey: walkerBackColorKeyOf(kind, watched.back_face.card_type, watched.back_face.color_identity),
            verifiedKeys: verifiedKeysForType(verifiedFrameSet, { cardType: watched.card_type, supertype: watched.supertype }),
          });
          return blocker ? walkerColourWords(blocker, named ? colorWord(colorKey) : undefined) : null;
        }
      : undefined;
  const colorRefusalFor = walkerColourRefusal ? (colorKey: string) => walkerColourRefusal(colorKey) : undefined;
  // …and Colorless: a colourless back needs its Artifact word (the form's
  // own refusal, in a saga's words).
  const colorlessBackBody = colorOtherFaceFor?.(["colorless"]) ?? null;
  const sagaColorlessRefusal =
    colorlessBackBody !== null &&
    !colorlessFaceAllowed(colorlessBackBody, { cardType: watched.back_face.card_type, supertype: watched.back_face.supertype }, verifiedFrameSet)
      ? SAGA_TWO_FACES_COLOURLESS
      : null;
  /** Why the cost prompt's "Switch" can't recolour the card to `target`
   *  (TODO 3b.39, the #875 re-check C4): the colour chips' rule
   *  (colorChoiceOf) — a colour the frame it wears, or the switch's frame
   *  there, or a two-faced saga's back isn't published in is off, never a
   *  recolour the save refuses; a frame the maker picked stays theirs. Its
   *  words name the frame that colour needs and the key it is checked in.
   *  Null: open. */
  const costSwitchRefusal = (target: readonly ColorIdentity[]): string | null => {
    const choice = colorChoiceOf({
      template: normalizeFrameTemplate(currentTemplate),
      selection: watched.color_identity,
      colors: target,
      frameFor: colorPickFrameFor,
      neededFor: colorPickNeededFor,
      otherFaceFor: colorOtherFaceFor,
      refusalFor: walkerColourRefusal ? (colorKey) => walkerColourRefusal(colorKey, true) : undefined,
      verifiedKeys: verifiedKeysForType(verifiedFrameSet, { cardType: watched.card_type, supertype: watched.supertype }),
      plainLandMaster: watched.frame_style?.plainLandMaster === true ? true : undefined,
    });
    if (!choice.refusedOn) return null;
    const { frame, key, otherFace, reason } = choice.refusedOn;
    // (A walker front's pair: its own sentence, naming what blocks it.)
    if (reason) return reason;
    // A two-faced saga's back wears the front's colour: another front frame
    // can't clear it — the back's own colour or one face can.
    return otherFace
      ? `The back face's ${describeFrame(frame)} isn't verified in ${colorWord(key)} yet — give the back face its own colour, or make the saga one face, to switch.`
      : `${describeFrame(frame)} isn't verified in ${colorWord(key)} yet — pick another frame on the Card step to switch.`;
  };

  /** Programmatic kind application (import/AI): never blocks on a dialog —
   *  accepts the era fallback and tells the user what happened. `cardType`
   *  replaces the kind's own card type when the caller knows the real one
   *  (an import's printed type on a layout kind, TODO 1.21 — see
   *  importedCardTypeForKind), so the P/T / loyalty gating and the default
   *  watermark follow it; the kind is unchanged, since a layout template
   *  decides the kind whatever the card type. */
  const applyKindProgrammatic = (nextKind: CardKind, cardType?: CardType, importColors?: ImportFrameColors) => {
    const plan = kindPlanFor(nextKind, {
      cardType: watched.card_type,
      template: getValues("frame_style.template"),
    });
    // A double-faced kind's FRONT body follows the face type (TODO 5.4: an
    // imported land front wears the land front, as the face-type row does),
    // never the kind's first body alone.
    const dfcBody = cardType ? dfcFrontBodyFor(nextKind, cardType) : null;
    applyKindPatch(
      cardType ? { ...plan.patch, card_type: cardType, ...(dfcBody ? { template: dfcBody } : {}) } : plan.patch,
      importColors ? { importColors } : {},
    );
    if (plan.action === "confirm") {
      toast.info("Switched to the M15 frame to fit the card's type.");
    }
  };

  // Frames with an intrinsic second face (Adventure's storybook page, the
  // flip/split/aftermath halves) always PAINT that face — leaving the editor
  // disabled saved cards with a blank painted half. So does a double-faced
  // FRONT body (TODO 5.2): the back is intrinsic to the kind. Force it on
  // whenever such a frame is active; the panel's action is "clear content",
  // never "remove the face". Deliberately not marked dirty: on edit-mode
  // load of a legacy card this is a repair, not a user change (submit sends
  // values, not dirty flags, so it still persists on the next save).
  useEffect(() => {
    // (Never a battle's — TODO 5.5, owner Round 68: its back is optional;
    // the kind change starts it and "One face" switches it off.)
    const owns =
      hasInlineBackFace(currentTemplate) ||
      (templateHasBackFace(currentTemplate) && !isBattleFront(currentTemplate));
    if (owns && !watched.has_back_face) {
      setValue("has_back_face", true);
    }
  }, [currentTemplate, watched.has_back_face, setValue]);
  // A saga's back comes and goes with the double-faced saga front (TODO
  // 5.5 (b); the Faces row or a Frame tile): onto it, an untouched back
  // starts as a creature (NEO's are) — or the one this visit put aside comes
  // back; off it, the back is put aside for the visit and the saga saves
  // one-faced, never as a legacy back. Only a frame the MAKER picked here
  // (sagaFramePickRef): a stored card opens on its own frame and keeps its
  // faces, and an import's or an AI fill's landing brings its own back.
  const lastSagaFrontRef = useRef(isSagaFront(currentTemplate));
  useEffect(() => {
    const now = isSagaFront(currentTemplate);
    if (lastSagaFrontRef.current === now) return;
    lastSagaFrontRef.current = now;
    const picked = sagaFramePickRef.current;
    sagaFramePickRef.current = false;
    if (!picked || isRevise || kindFromCard(getValues("card_type"), currentTemplate) !== "saga") return;
    if (now) {
      const stashed = stashedSecondPartRef.current.saga;
      if (stashed && isBlankBackFace(getValues("back_face"))) {
        setValue("back_face", stashed, { shouldDirty: true });
        delete stashedSecondPartRef.current.saga;
      } else if (isBlankBackFace(getValues("back_face"))) {
        setValue("back_face", { ...EMPTY_BACK_FACE, card_type: "creature" }, { shouldDirty: true });
      }
      return;
    }
    const leaving = getValues("back_face");
    if (!isBlankBackFace(leaving)) {
      stashedSecondPartRef.current.saga = {
        ...leaving,
        art_position: { ...leaving.art_position },
        color_identity: [...leaving.color_identity],
      };
    }
    setValue("has_back_face", false, { shouldDirty: true });
    setValue("back_face", EMPTY_BACK_FACE, { shouldDirty: true });
  }, [currentTemplate, isRevise, getValues, setValue]);

  // Symbol insertion for the rules editors (front + back): the PipTextEditor
  // owns the caret and drops the pip in place, then reports the new
  // brace-code string through its field onChange.
  const rulesTextRef = useRef<PipTextEditorHandle | null>(null);
  const backRulesTextRef = useRef<PipTextEditorHandle | null>(null);
  const insertSymbol = (
    ref: React.MutableRefObject<PipTextEditorHandle | null>,
    token: string,
  ) => {
    ref.current?.insertToken(token);
  };

  // Apply an AI patch through setValue so RHF marks every touched field
  // dirty. Strings are passed through as-is; the color_identity readonly
  // tuple from the schema is widened to a mutable array.
  const handleAIPatch = (rawPatch: CardFieldPatch) => {
    // The maker's pick, never an import's settling (TODO DK2.5).
    closeImportBaseline();
    sagaFramePickRef.current = false;
    // The idea's text as print sets it (TODO 6.11) — what the save stores.
    const patch = printTypographyPatch(rawPatch);
    const setIfPresent = (
      key: keyof FormValues,
      value: string | undefined,
    ) => {
      if (value === undefined) return;
      setValue(key, value as never, { shouldDirty: true });
    };

    // Colour first, so a kind change below resolves its frame against the
    // idea's colour (the order the Scryfall import uses).
    if (patch.color_identity) {
      setValue(
        "color_identity",
        // Single-select color model: 2+ colors collapse to multicolor —
        // except a pair, on a frame that draws the two-colour frame.
        normalizeColorSelection(
          Array.from(patch.color_identity) as ColorIdentity[],
          { keepPair: drawsTwoColorFrame() },
        ),
        { shouldDirty: true },
      );
    }

    // The idea's type is a KIND change, never a bare card_type write (TODO
    // 3b.2): a "Legendary Planeswalker" idea used to land card_type
    // planeswalker on the plain m15 frame — no loyalty box, rows printed as
    // text. applyKindProgrammatic moves the frame, the watermark default,
    // the land seed and the loyalty/saga rows with it. An idea whose type
    // the current kind already prints (a creature on Adventure, an
    // enchantment on Saga, a creature on a snow frame) keeps the kind and
    // its frame. The type line is locked while revising.
    if (patch.card_type && !isRevise) {
      const ideaType = patch.card_type as CardType;
      const currentKind = kindFromCard(
        getValues("card_type"),
        getValues("frame_style.template"),
      );
      if (KIND_DEFS[currentKind].cardType !== ideaType) {
        applyKindProgrammatic(kindFromCard(ideaType, undefined));
      } else if (getValues("card_type") !== ideaType) {
        setValue("card_type", ideaType, { shouldDirty: true });
      }
    }

    setIfPresent("title", patch.title);
    // An idea that names the card renames it (TODO 6.3, owner Round 80 and
    // N3): the nickname of the card before it is forgotten, as its borrowed
    // words are — on a new card AND a remix (a rename clears it). An edit
    // keeps the card's own.
    if (patch.title !== undefined && !isEdit) {
      setValue("nickname", "", { shouldDirty: true });
      // (…and the back's own, TODO 6.3b.)
      forgetBackNickname();
      remixNicknameClearedRef.current = true;
    }
    // …and so is the imported printing's border (TODO 4.30d): another card.
    if (patch.title !== undefined) importedBorder.forget();
    setIfPresent("cost", patch.cost);
    // An idea's type words print in the built order (TODO 1.20); a typed
    // Types text gives way to them (TODO 3b.16). Locked while revising.
    if (patch.supertype !== undefined && !isRevise) setValue("printed_types", null, { shouldDirty: true });
    // …and they are the idea's: no word among them is a borrowed frame's to
    // take out again.
    if (patch.supertype !== undefined) forgetBorrowedWords();
    // …and so are its subtypes: no "Room" among them is a kind pick's to
    // take out again (Room PR 2c).
    if (patch.subtypes_text !== undefined) borrowedSeeds.forgetSubtypes();
    setIfPresent("supertype", patch.supertype);
    setIfPresent("subtypes_text", patch.subtypes_text);
    setIfPresent("rarity", patch.rarity);
    // A Class or a Case (TODO 4.5e; ideas keep these rules after PR 4 taught
    // the AI the frames — owner Q15 (b)): an idea's text outside the frame's
    // grammar never sits on it as level 1. A new card goes back to the standard
    // frame (the dress's base), as an idea without the subtype already does
    // through the subtype follow; a card whose frame is locked (an edit, a
    // remix) keeps its own text.
    const classTemplate = normalizeFrameTemplate(getValues("frame_style.template"));
    const ideaOffClassFrame =
      patch.rules_text !== undefined && isClassCaseFrame(classTemplate) && !classFrameFits(classTemplate, patch.rules_text);
    // …and the Prototype frame (TODO 4.7): an idea is designed without the
    // frame (only a fill of the rules text on it is told the Prototype line,
    // the frame's AI PR), so an idea's rules text with no Prototype line goes
    // into the box under the band, the card's own Prototype line kept
    // (applyPrototypeEdit: that part alone).
    const ideaIntoPrototypeBox =
      patch.rules_text !== undefined && isPrototypeFrame(classTemplate) && prototypeRowsOfText(patch.rules_text).line === null;
    // …and the split frame's fuse dress (TODO 4.7's fuse — the AI is taught
    // nothing of the fuse bar until its own PR; the #873 check, M2): an
    // idea's rules text with no Fuse line keeps the card's own Fuse line
    // under it (lib/cards/fuse.ts: the bar's words), as the Prototype line
    // is kept — the bar never empties because an idea left the line out.
    const keptFuseLine =
      patch.rules_text !== undefined && isFuseFrame(classTemplate) && fuseLineOf(patch.rules_text) === null
        ? fuseLineOf(getValues("rules_text"))
        : null;
    if (ideaOffClassFrame && isRevise) {
      toast.info(`The idea's rules text isn't laid out as a ${classFrameSections(classTemplate) === "levels" ? "Class's levels" : "Case's sections"} — the card keeps its own.`);
    } else if (ideaIntoPrototypeBox) {
      setValue("rules_text", applyPrototypeEdit(getValues("rules_text") ?? "", { part: "rest", text: patch.rules_text! }), { shouldDirty: true });
    } else if (keptFuseLine) {
      setValue("rules_text", [patch.rules_text!.trim(), keptFuseLine].filter(Boolean).join("\n"), { shouldDirty: true });
    } else {
      setIfPresent("rules_text", patch.rules_text);
      if (ideaOffClassFrame) setValue("frame_style.template", subtypeFrameFor(classTemplate, []), { shouldDirty: true });
    }
    // (A text that ARRIVES plates its own tier: lib/creator/station-rows.ts.)
    if (patch.rules_text !== undefined) setValue("station_pt_tier", null, { shouldDirty: true });
    setIfPresent("flavor_text", patch.flavor_text);
    setIfPresent("power", patch.power);
    setIfPresent("toughness", patch.toughness);
    setIfPresent("loyalty", patch.loyalty);
    setIfPresent("defense", patch.defense);

    // The AI writes rules_text — mirror it into the row editors when the
    // card is a walker/saga so the Text step reflects the patch.
    if (patch.rules_text !== undefined && !(ideaOffClassFrame && isRevise)) {
      const patchedKind = rowsKindFromCard(
        getValues("card_type"),
        getValues("frame_style.template"),
      );
      if (patchedKind === "planeswalker" || patchedKind === "saga") {
        seedStructuredRows(patchedKind, patch.rules_text);
      }
    }

    // The idea's parts, as the AI wrote them (TODO CP1). The type line is
    // locked while revising, so a revise never takes it.
    // (…not the rules text an idea left out on a locked Class / Case, above.)
    const written = ideaOffClassFrame && isRevise ? { ...patch, rules_text: undefined } : patch;
    recordAiOrigins(
      aiOrigins.parts,
      fillWrittenParts(written, { revise: isRevise }),
      { ...written, subtypes: written.subtypes_text !== undefined ? parseSubtypes(written.subtypes_text) : undefined },
    );
    // The AI never moves a card onto the fuse dress (TODO 4.7's fuse — the
    // dress's AI is its own PR): an idea's Fuse line is the card's from
    // here, the maker's pick untouched.
    settleFuseFollow();
  };

  // Apply a Scryfall import payload. Fields not present in the patch are
  // left alone — if the user already filled a Title, we don't blow it away.
  // The `importedArtUrl` (set when the user opted to also import artwork)
  // is written to art_url and resets the focal point so the new image
  // shows centered.
  /** Applies the import. `via` says who asked:
   *  • "dialog" — the import dialog, whose frame chooser already asked about
   *    a printing whose frame PipGlyph doesn't have (TODO 1.5): the user's
   *    pick (`frameChoice`) lands, re-checked. Without one (an exact
   *    printing), or when it went stale, the usual resolution runs and any
   *    substitution toasts right away. Returns null.
   *  • "deck-remix" — /create?deckCard= has no dialog: the usual resolution,
   *    and ONE notice naming the substitution, RETURNED for the caller to
   *    toast after its own "Pre-filled …" toast (Sonner shows the newest in
   *    front).
   *  The frame request log (TODO 1.6) files a "dialog" import as `import`
   *  and a "deck-remix" one as `deck_prefill`. */
  const handleScryfallImport = (
    { patch: rawPatch, importedArtUrl, frameChoice, source }: ScryfallImportPayload,
    via: "dialog" | "deck-remix" = "dialog",
  ): ImportNotice | null => {
    // Scryfall's Oracle text is typed with straight quotes; the card prints
    // curly ones (TODO 6.11). Converted as it lands, as the save would.
    const patch = printTypographyPatch(rawPatch);
    // (An import brings its own faces: never a saga Faces pick — TODO 5.5 (b).)
    sagaFramePickRef.current = false;
    // An import is another card (TODO 4.7, #863 round 2): its colour is the
    // import's, and a new prototype's colour follows its cost again; the
    // Prototype row's draft was the card before it.
    prototypeFollow.reset();
    prototypeDraftStore.set(null);
    dungeonDraftStore.set(null);
    const setIfPresent = (key: keyof FormValues, value: string | undefined) => {
      if (value === undefined) return;
      setValue(key, value as never, { shouldDirty: true });
    };
    // (Read for the printing's type: an artifact sees a frame that dresses
    // its colour as the artifact master — Double Feature, TODO 5.9 — only
    // once that master's review is ticked too, as the save's gate.)
    const verifiedKeys = verifiedKeysForType(new Set(verifiedFrameKeys), {
      cardType: patch.card_type,
      supertype: patch.supertype,
    });
    // "Keep my current frame" means the frame BEFORE the import's kind change.
    const templateBefore = getValues("frame_style.template") ?? null;

    // Kind first, synchronously: card_type + frame land in one handler pass
    // (via planKindChange), so there's no effect left to race the rest of the
    // patch — the old import/auto-sync race is structurally gone. The mapper
    // derives a layout-aware kind (an imported Saga lands on the saga frame,
    // an aftermath on the aftermath frame); a bare card_type is the fallback.
    const importedKind =
      patch.kind ??
      (patch.card_type
        ? kindFromCard(patch.card_type as CardType, undefined)
        : null);
    // A dungeon's stone follows the printing (TODO 4.86 PR 3, owner Q5),
    // set BEFORE the kind change: it judges the dungeon frame in that tone —
    // and, where the tone isn't published, moves to one that is and says
    // so. Any other import of a new card clears an earlier dungeon's.
    if (!isRevise) {
      const printed = importedKind === "dungeon" ? patch.printed_dungeon_tone : undefined;
      // (Stone, the default, is no key at all — a new dungeon's form.)
      const tone = printed && printed !== DEFAULT_DUNGEON_TONE ? printed : undefined;
      if (getValues("frame_style.dungeonTone") !== tone) {
        setValue("frame_style.dungeonTone", tone, { shouldDirty: true });
      }
    }
    if (importedKind) {
      // A double-faced import (TODO 5.4) lands in the PRINTING's colour: set
      // it before the kind change, whose colourless-front rule (design D2,
      // leaveColourlessDfcFront) would otherwise move a fresh form's
      // colourless card to the first verified colour and say so.
      if (dfcLayoutForKind(importedKind) && patch.color_identity && !isRevise) {
        setValue("color_identity", Array.from(patch.color_identity) as ColorIdentity[], { shouldDirty: true });
      }
      // A layout kind keeps the PRINTED card type when its template can draw
      // it (TODO 1.21): Virtue of Loyalty is an Enchantment adventurer, not
      // a Creature; Commit // Memory an Instant, Beck // Call a Sorcery.
      applyKindProgrammatic(
        importedKind,
        importedCardTypeForKind(importedKind, patch.card_type),
        // (…judged in the import's own frame colour where its kind's frame
        // has it: resolveKindPatchFrame.)
        patch,
      );
    }

    // (A dungeon's frame is judged in the stone the kind change left it on —
    // the printing's, or the published one it moved to and said so: never a
    // second word about the same stone.)
    const framePatch =
      importedKind === "dungeon"
        ? { ...patch, printed_dungeon_tone: dungeonToneOf(getValues("frame_style")) }
        : patch;
    // The frame. The dialog's chooser pick lands when it still fits the
    // imported kind and colour (appliedImportFrameChoice). Otherwise adopt
    // THIS PRINTING's frame (the signature registry's match; layout kinds
    // already landed on their template above) — resolved against the
    // IMPORTED colour, which is a fact about the card and never changes:
    // the printing's frame, else its era's standard, else the M15 standard,
    // else any published frame of the kind in that colour. A substitution is
    // announced, never silent.
    const chosenTemplate = appliedImportFrameChoice({
      choice: frameChoice,
      patch: framePatch,
      kind: importedKind,
      templateBefore,
      verifiedKeys,
    });
    let resolutionMessage: string | null = null;
    // The chooser's frame is the maker's own pick: it ends the mutate
    // follow for the card (TODO 4.7's mutate, owner answer 2); without one
    // the import's landing stands until the Mutate keyword itself comes or
    // goes (settleMutateFollow, below).
    mutateFollowEndedRef.current = Boolean(chosenTemplate);
    if (chosenTemplate) {
      if (getValues("frame_style.template") !== chosenTemplate) {
        setValue("frame_style.template", chosenTemplate, { shouldDirty: true });
      }
    } else {
      const { wanted, colorKey, resolution } = resolveImportFrame({
        patch: framePatch,
        kind: importedKind,
        current: {
          template: getValues("frame_style.template") as
            | FrameTemplate
            | undefined,
          cardType: getValues("card_type") || null,
          colors: getValues("color_identity"),
        },
        verifiedKeys,
      });
      // Only a landing in the card's OWN colour on that frame (the import
      // chooser's and remixFrameFor's rule): with nothing of the kind
      // published in it, the resolver's last resort is a candidate frame in
      // ANOTHER colour — "frame-switched" too, with that colour's key — a
      // frame the card's colour isn't published on, which the save's frame
      // gate refuses.
      const landsInOwnColour =
        resolution.status === "exact" ||
        (resolution.status === "frame-switched" &&
          resolution.colorKey ===
            importFrameColorKey(resolution.template, {
              ...framePatch,
              color_identity: patch.color_identity ?? getValues("color_identity"),
            }));
      if (
        landsInOwnColour &&
        (resolution.status === "exact" ||
          resolution.status === "frame-switched")
      ) {
        if (getValues("frame_style.template") !== resolution.template) {
          setValue("frame_style.template", resolution.template, {
            shouldDirty: true,
          });
        }
        if (resolution.status === "frame-switched") {
          resolutionMessage = `This printing's ${describeFrame(resolution.fromTemplate)} frame isn't available in ${frameColorWordOn(resolution.fromTemplate, colorKey)} yet — using ${describeFrame(resolution.template)}.`;
        }
      } else {
        // Never recolour an imported card; keep whatever frame the kind
        // change landed on and say why (a dungeon's stone in its words).
        resolutionMessage = `${describeFrame(wanted)} isn't available in ${frameColorWordOn(wanted, colorKey)} yet — kept the current frame.`;
      }
    }
    // A printing PipGlyph can't reproduce exactly (nearest / unsupported, or
    // an exact frame not verified in this colour) is logged for the admin's
    // "most-requested missing frames" page (TODO 1.6). Fire and forget: the
    // action never throws, and the catch covers the call itself failing
    // (offline, a stale deployment), so a lost log never touches the import.
    // An admin's frame preview (TODO 2.3) never logs — its picker set is
    // verified ∪ previewed, and the stepper walk-through (2.2) seeds from a
    // combo's reference printing through this same handler — so a row there
    // would count admin tooling as a user's missing frame.
    const frameRequest = framePreview
      ? null
      : frameRequestFromImport(patch, {
          artImported: Boolean(importedArtUrl),
          source: via === "deck-remix" ? "deck_prefill" : "import",
          landedTemplate: getValues("frame_style.template") as FrameTemplate | undefined,
          verifiedKeys,
        });
    if (frameRequest) void recordFrameRequestAction(frameRequest).catch(() => {});
    const landedTemplate =
      (getValues("frame_style.template") as FrameTemplate | undefined) ??
      DEFAULT_FRAME_TEMPLATE;
    // The Card step's chip while the card sits on a frame that isn't the
    // printing's own (session-only; never saved).
    setFrameSubstitution(frameSubstitutionFor(patch.frame_match, landedTemplate));

    // A double-faced token or a Role card came in front face only (TODO
    // 1.23): say so, whoever asked — it isn't a frame substitution.
    const faceNotice = droppedFaceNotice(patch, source.name);
    if (faceNotice) toast.info(faceNotice, { duration: 8000 });
    // A symbol the card can't draw (a hybrid Phyrexian cost): the import
    // keeps it as printed and the card leaves it out — say so.
    const symbolNotice = undrawableSymbolsNotice(patch, source.name);
    if (symbolNotice) toast.info(symbolNotice, { duration: 8000 });

    let notice: ImportNotice | null = null;
    if (via === "dialog") {
      // The chooser asked before commit; only a fallback it couldn't foresee
      // (a stale pick, a patch with no match) still says what happened.
      if (resolutionMessage) toast.info(resolutionMessage);
    } else {
      // ONE toast naming the substitution: what the printing is and the
      // frame the card got; an older patch with no match names its
      // treatment instead (TODO 1.16's copy). PipGlyph's own frame for the
      // treatment (the borderless M15 frame, the full-art basic — frames plan
      // 4.32 / 4.39) is OFFERED once it is verified in this colour, never
      // picked for the user.
      // Each frame in the key the card paints on it (importFrameColorKey: a
      // two-colour Expedition's plain land master `c`, TODO 4.11).
      // Only a real substitution toasts: a card on the printing's own frame
      // short of only the crown or a colour indicator gets just the Card
      // step's "Nearest frame" chip (owner decision C3).
      const message =
        importSubstitutionMessage(
          patch.frame_match,
          landedTemplate,
          (template) => isFrameComboAvailable(template, importFrameColorKey(template, patch), verifiedKeys),
          importFrameColorKey(patch.frame_match?.template, patch),
        ) ??
        resolutionMessage ??
        (patch.printing_treatment && !patch.frame_match
          ? printingTreatmentNotice(patch.printing_treatment, landedTemplate)
          : null);
      const offer = message ? printingTreatmentOffer(patch, verifiedKeys) : null;
      notice =
        message && offer && offer.template !== landedTemplate
          ? {
              message,
              action: {
                label: offer.actionLabel,
                onClick: () => {
                  // The maker's pick (a toast, outside the form): never
                  // part of the import's settling (TODO DK2.5).
                  closeImportBaseline();
                  setValue("frame_style.template", offer.template, {
                    shouldDirty: true,
                  });
                  // A triangle-stamped printing on a borderless frame keeps
                  // no stamp (owner Round 70: no triangle notch there yet).
                  const stamp = getValues("frame_style.stamp");
                  const kept = stampForTemplate(stamp, offer.template);
                  if (kept !== stamp) setValue("frame_style.stamp", kept, { shouldDirty: true });
                  setFrameSubstitution(null);
                },
              },
            }
          : message;
    }

    setIfPresent("title", patch.title);
    setIfPresent("cost", patch.cost);
    // The type line is imported WHOLE: a real card with no supertype and no
    // subtypes (Command Tower, Adarkar Wastes) must clear whatever the kind
    // change seeded a moment ago — applyKindProgrammatic("land") writes a
    // "Basic — Wastes" seed over an empty identity, and leaving it in place
    // turned every imported nonbasic land into a textless basic.
    // …and its words in the PRINTING's order (TODO 3b.16): the mapper names
    // a Types text only where the printing reads differently from the line
    // the card builds; any other import clears a text typed before it.
    setValue("printed_types", patch.printed_types ?? null, { shouldDirty: true });
    // …and its nickname (TODO 6.3): the printing's flavour name, or none —
    // a nickname typed before an import of another card is cleared.
    setValue("nickname", patch.nickname ?? "", { shouldDirty: true });
    if (importedKind) {
      setValue("supertype", patch.supertype ?? "", { shouldDirty: true });
      setValue("subtypes_text", patch.subtypes_text ?? "", {
        shouldDirty: true,
      });
    } else {
      setIfPresent("supertype", patch.supertype);
      setIfPresent("subtypes_text", patch.subtypes_text);
    }
    setIfPresent("rarity", patch.rarity);
    setIfPresent("rules_text", patch.rules_text);
    // (A text that ARRIVES plates its own tier: lib/creator/station-rows.ts.)
    if (patch.rules_text !== undefined) setValue("station_pt_tier", null, { shouldDirty: true });
    setIfPresent("flavor_text", patch.flavor_text);
    setIfPresent("power", patch.power);
    setIfPresent("toughness", patch.toughness);
    setIfPresent("loyalty", patch.loyalty);
    setIfPresent("defense", patch.defense);
    setIfPresent("artist_credit", patch.artist_credit);

    // The printing's colour — its PAIR where the landed frame draws the
    // two-colour frame — and, for a new card, its own crown and two-colour
    // switches (importedAnatomy; "imports follow the printing"). A switch
    // the printing says nothing about (a nonlegendary or one-colour
    // printing — owner round 17: printing-only) takes the NEW-card default,
    // whatever an earlier import or toggle left, as the AI deck remix's
    // save does (newCardFrameStyle). The save keeps only the switches the
    // frame draws.
    const imported = importedAnatomy(patch, landedTemplate);
    const importedColors = isRevise ? patch.color_identity : imported.colorIdentity;
    // (The colour this import sets is the baseline of the first half's own
    // colour it sets with it — TODO 4.26, N1 — never a hand pick.)
    partColorFollow.noteImport();
    if (importedColors) {
      setValue(
        "color_identity",
        Array.from(importedColors) as ColorIdentity[],
        { shouldDirty: true },
      );
    }
    if (!isRevise) {
      // Every anatomy key the form holds; an import names none for the
      // transform icon family (5.4 will), so that key stays as it is.
      const switches: Partial<FrameAnatomyStyle> = importedFormAnatomy(imported.style);
      for (const key of FRAME_ANATOMY_KEYS) {
        if (getValues(`frame_style.${key}`) !== switches[key]) {
          setValue(`frame_style.${key}`, switches[key], { shouldDirty: true });
        }
      }
      // …and the first part's own colour (TODO 4.26, M2): a split or
      // aftermath printing's first half, where the card's colour is both
      // halves'; cleared by any other import.
      setValue("frame_style.firstPartColor", switches.firstPartColor ? [...switches.firstPartColor] : undefined, { shouldDirty: true });
      // …and a two-colour Expedition's plain land master (TODO 4.11): frame
      // data beside the card's unchanged colour; cleared by any other import.
      setValue("frame_style.plainLandMaster", switches.plainLandMaster === true ? true : undefined, { shouldDirty: true });
      // The import's colour is the printing's: the cost no longer re-fills it.
      markPairTouched();
      // …and its border follows the printing onto a frame picked later
      // (TODO 4.30d): the landing above is the import's own.
      importedBorder.noteImport(patch);
    } else {
      // A revise mode keeps the card's stored switches — and its border, but
      // never a white the landing (or a frame picked later) draws only from
      // another printing: the 1993 pair's is Unlimited's (TODO 4.30e).
      importedBorder.noteImport(patch);
    }

    if (importedArtUrl) {
      setValue("art_url", importedArtUrl, { shouldDirty: true });
      setValue("art_position", fitArtToWindow(), { shouldDirty: true });
    } else if (!isRevise && !importTakesArt(patch) && getValues("art_url")) {
      // A dungeon imports no art (its art is its printed map, TODO 4.86 PR
      // 3): a new card shows the printing's look — the tone's stone floor —
      // never the card before it's picture.
      setValue("art_url", defaults.art_url, { shouldDirty: true });
      setValue("art_position", fitArtToWindow(), { shouldDirty: true });
    }
    // What the Art step's note reads while this art stays (TODO 1.18):
    // Scryfall's art_crop stops at the printed frame.
    setImportedArtOrigin(
      importedArtUrl
        ? {
            artUrl: importedArtUrl,
            borderless: patch.printing_treatment === "borderless",
            fullArt: patch.printing_detail?.fullArt ?? false,
            textless: patch.printing_detail?.textless ?? false,
          }
        : null,
    );

    // DFC handling: if the Scryfall card had a back face, the mapper
    // returns `patch.back_face`. Enable has_back_face and populate the
    // nested object. The back-face art import is a separate explicit step
    // (mode: "art-back") — for now we just seed the text fields.
    // A battle printing with no back the import keeps (a walker back, 5.13)
    // is one-faced, as on main (TODO 5.5: the Battle kind's change started
    // its back).
    if (!patch.back_face && isBattleFront(getValues("frame_style.template"))) {
      setValue("has_back_face", false, { shouldDirty: true });
    }
    if (patch.back_face) {
      const bf = patch.back_face;
      setValue("has_back_face", true, { shouldDirty: true });
      setValue(
        "back_face",
        {
          title: bf.title ?? "",
          // The back face's own flavour name (TODO 6.3b), or none — the
          // whole face is replaced, so a nickname typed before goes too.
          ...(bf.nickname ? { nickname: bf.nickname } : {}),
          cost: bf.cost ?? "",
          card_type: bf.card_type ?? "",
          supertype: bf.supertype ?? "",
          printed_types: bf.printed_types ?? null,
          subtypes_text: bf.subtypes_text ?? "",
          rules_text: bf.rules_text ?? "",
          flavor_text: bf.flavor_text ?? "",
          power: bf.power ?? "",
          toughness: bf.toughness ?? "",
          loyalty: bf.loyalty ?? "",
          defense: bf.defense ?? "",
          artist_credit: bf.artist_credit ?? "",
          art_url: bf.imported_art_url ?? "",
          art_position: fitArtToWindow(),
          // The back's own colour (TODO 5.4): the printing's back face's,
          // on a double-faced body — colourless on the land back; a legacy
          // back carries none and follows the front's. The body itself is
          // never form state: derived at submit from the kind, the back's
          // type and the family (the patch's printed_dfc_icon, set with the
          // anatomy switches above), as the server re-derives it.
          color_identity: bf.color_identity ? (Array.from(bf.color_identity) as ColorIdentity[]) : [],
        },
        { shouldDirty: true },
      );
    }

    // The imported rules text drives the row editors for walkers/sagas —
    // seed them AFTER the field patches so the rows reflect the import,
    // not whatever text was there before.
    // (A double-faced card's walker front by its rows too — TODO 5.13d; the
    // import brings no walker face until 5.13e.)
    const importedRowsKind = importedKind ? rowsKindOf(importedKind, getValues("card_type")) : null;
    if (importedRowsKind === "planeswalker" || importedRowsKind === "saga") {
      seedStructuredRows(importedRowsKind, patch.rules_text);
    }

    // The printing's collector fields (TODO 4.9a; owner 2026-09-29: imports
    // follow the printing): the printed set code, the number in its era's
    // style and the language, written together — a printing with no code
    // that fits the column clears the field rather than keeping an earlier
    // import's. Absent when the route couldn't read the printing's set
    // (the Set & collector info step then offers "Fill from the printing").
    if (patch.collector) {
      setValue("set_code", patch.collector.set_code ?? "", { shouldDirty: true });
      setValue("collector_number", patch.collector.collector_number ?? "", {
        shouldDirty: true,
      });
      setValue("lang", patch.collector.lang, { shouldDirty: true });
    }

    // Stamp the Scryfall provenance so the saved card joins the
    // "Also remixed by N" group on the public detail page (chunk 13).
    if (patch.source_scryfall_id) {
      setValue("source_scryfall_id", patch.source_scryfall_id, {
        shouldDirty: true,
      });
      // No "proxy" tag (TODO DK2.4): every card made here is a proxy, and the
      // tag outlived every change. The maker's own tags stay as they are.
    }

    setRemixSource({ name: source.name, scryfallUri: source.scryfallUri });
    // The import chose the frame for the printing's own text (the signature
    // registry's text-box arch, or the chooser's pick): the text box's
    // follow starts from there (TODO 4.49 (b)).
    settleTokenTextFollow();
    // Pop the user back to Identity so they can see the seeded fields.
    goToStepKey("identity");
    // An import is another card: it opens on its front, as it always did
    // (a step change used to turn the preview to the front). With Face tabs
    // an import made from the Back face tab would otherwise land there.
    setPreviewFace("front");
    // The baseline, unless the form already held something the import
    // doesn't write (a footer, a watermark, the set icon, a finish typed
    // before it, during the deck pre-fill's load or before a re-import):
    // then the card isn't the import's whatever happens next.
    const landed = getValues();
    const leftOver = preImportChanges(
      landed,
      defaults,
      watermarkFormValuesFromValue(defaultWatermarkFor(landed.card_type, isPaid)),
      { art: Boolean(importedArtUrl), collector: Boolean(patch.collector) },
    );
    openImportBaseline(importBaselineOf(landed, leftOver.length > 0));
    // The type line each face now holds is the printing's (TODO 4.53b): the
    // Types-field sync leaves it as written (useTypesFieldSync's `held`).
    importedTypes.hold("front", writtenTypesOf("front", getValues));
    importedTypes.hold("back", patch.back_face ? writtenTypesOf("back", getValues) : null);
    return notice;
  };

  // Deck remix deep-link (/create?deckCard=…): pre-fill the form from the
  // entry's Scryfall card on mount — same patch pipeline as the import
  // dialog, INCLUDING the artwork (a proxy without the original's frame
  // data + art isn't a useful starting point).
  //
  // Apply-once semantics live at APPLICATION time, not fetch time: the ref
  // is only stamped after a successful import. Stamping before the await
  // (the original shape) let React's dev double-invoked effects — and any
  // re-render racing the fetch — permanently swallow the prefill: run 1
  // claimed the ref then had its response cancelled, run 2 saw the ref and
  // bailed. There is deliberately NO cleanup cancellation for the same
  // reason; a duplicate in-flight fetch is harmless, a dropped apply isn't.
  const deckRemixImportedRef = useRef(false);
  // The printing the form starts from: a deck entry's, else one real card
  // customized on its own (printingPrefill).
  const prefillScryfallId = deckRemix?.scryfallId ?? printingPrefill?.scryfallId ?? null;
  const prefillName = deckRemix?.entryName ?? printingPrefill?.name ?? "";
  useEffect(() => {
    if (mode !== "create" || !prefillScryfallId) return;
    if (deckRemixImportedRef.current) return;
    setDeckRemixImporting(true);
    (async () => {
      try {
        const response = await fetch(
          `/api/scryfall/named?${new URLSearchParams({
            id: prefillScryfallId,
          })}`,
        );
        const body = (await response.json().catch(() => null)) as
          | {
              ok: true;
              card: { name: string; scryfall_uri: string | null };
              patch: ScryfallImportPatch;
            }
          | { ok: false; error?: string }
          | null;
        if (!body || body.ok !== true) {
          toast.error(
            (body && "error" in body && body.error) ||
              `Couldn't load “${prefillName}” — starting from a blank card.`,
          );
          return;
        }
        if (deckRemixImportedRef.current) return; // a parallel run applied first
        deckRemixImportedRef.current = true;

        // Pull the original's art into the user's bucket (front face; the
        // back face keeps the explicit Layout-step flow). Failure degrades
        // to a text-only prefill rather than blocking the import. (Never a
        // dungeon's — its art is its printed map, importTakesArt: the
        // dialog's rule, TODO 4.86 PR 3.)
        let importedArtUrl: string | null = null;
        if (importTakesArt(body.patch)) {
          try {
            const artResponse = await fetch("/api/scryfall/import-art", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                scryfallId: prefillScryfallId,
                mode: "art",
              }),
            });
            const artBody = (await artResponse.json().catch(() => null)) as
              | { ok: true; publicUrl: string }
              | { ok: false; error?: string }
              | null;
            if (artBody?.ok) importedArtUrl = artBody.publicUrl;
          } catch {
            // soft-fail — the user can import art from the dialog later
          }
        }

        const substitutionNotice = handleScryfallImport(
          {
            patch: body.patch,
            importedArtUrl,
            source: {
              name: body.card.name,
              scryfallUri: body.card.scryfall_uri,
            },
          },
          "deck-remix",
        );
        // Re-baseline: the imported card is the starting point, not user
        // work. Save stays disabled until they actually alter something —
        // an unchanged copy is just the real card, not a custom proxy.
        reset(getValues());
        toast.success(
          deckRemix
            ? `Pre-filled from ${body.card.name} — change something to make it your custom proxy, then save to link it into “${deckRemix.deckTitle}”.`
            : `Pre-filled from ${body.card.name} — change something to make it your own, then save.`,
        );
        toastImportNotice(substitutionNotice);
      } catch {
        toast.error(
          `Couldn't load “${prefillName}” — starting from a blank card.`,
        );
      } finally {
        setDeckRemixImporting(false);
      }
    })();
    // handleScryfallImport is recreated per render; the apply-once ref makes
    // listing it pure dependency churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, prefillScryfallId]);

  // Admin walk through the stepper (TODO 2.2): prefill ONCE from the combo's
  // reference printing (or the compare view's sample content) through the
  // same handler as a user's Scryfall import — the second face included —
  // then pin the frame and colour under test and start on the Card step, so
  // the walk covers Card → Identity → Text & stats → Publish. Left dirty on
  // purpose: the point of the walk is to save the preview card.
  const walkthrough = mode === "create" ? (framePreview?.walkthrough ?? null) : null;
  const walkthroughAppliedRef = useRef(false);
  useEffect(() => {
    if (!walkthrough || walkthroughAppliedRef.current) return;
    // Applied from a task, not the effect body (the import handler sets
    // state); the ref is claimed only when it runs, so a StrictMode
    // mount → unmount → mount cancels the first timer and applies once.
    const timer = window.setTimeout(() => {
      if (walkthroughAppliedRef.current) return;
      walkthroughAppliedRef.current = true;
      if (walkthrough.seed) {
        handleScryfallImport({
          patch: walkthrough.seed.patch,
          importedArtUrl: null,
          source: walkthrough.seed.source,
        });
      } else {
        applyKindProgrammatic(walkthrough.kind);
        setValue("color_identity", [colorIdentityForKey(walkthrough.colorKey)], {
          shouldDirty: true,
        });
      }
      // The CARD's template: the combo under test, or — for a back body,
      // which never dresses a front — its paired front (TODO 5.0b). A back
      // body's walk sets the family that derives it (the 2016–22 back is a
      // left family's) and the back's colour under test, so the live
      // preview draws the body under test on its own colour (TODO 5.2).
      setValue("frame_style.template", walkthrough.cardTemplate, { shouldDirty: true });
      // A dungeon's row is its stone's TONE (TODO 4.86, lib/cards/
      // dungeon-row.ts): the walk draws that tone's master, the card
      // colourless.
      const walkTone = dungeonRowTone(walkthrough.cardTemplate, walkthrough.colorKey);
      if (walkTone) {
        setValue("frame_style.dungeonTone", walkTone, { shouldDirty: true });
        setValue("color_identity", ["colorless"], { shouldDirty: true });
      }
      if (isDfcBackBody(walkthrough.template)) {
        const family = dfcIconFamilyForBackBody(walkthrough.template);
        if (family) setValue("frame_style.dfcIcon", family, { shouldDirty: true });
        setValue("has_back_face", true, { shouldDirty: true });
        setValue("back_face.color_identity", [colorIdentityForKey(walkthrough.colorKey)], { shouldDirty: true });
      } else if (dfcLayoutForCard(walkthrough.kind, walkthrough.cardTemplate) === "transform" && !getValues("frame_style.dfcIcon")) {
        setValue("frame_style.dfcIcon", DEFAULT_DFC_ICON, { shouldDirty: true });
      }
      // The combo under test is the frame: the text box never follows the
      // seed's text, or an edit of it, away from it (TODO 4.49 (b)).
      settleTokenTextFollow({ manual: true });
      clearErrors("frame_style");
      // A reference printing is validated against its colour when pinned
      // (0.8); say so if this one still lands elsewhere rather than walking
      // another combination silently.
      // (The key the frame is drawn in: a dungeon's tone's, else the colour.)
      const landedKey = walkTone
        ? pickFrameColorKey(frameGateColors(walkthrough.cardTemplate, getValues("frame_style"), getValues("color_identity")))
        : pickFrameColorKey(getValues("color_identity"));
      if (landedKey !== walkthrough.colorKey) {
        toast.info(
          `The reference is ${colorWord(landedKey)}, not ${colorWord(walkthrough.colorKey)} — pick the colour on the Card step to walk ${walkthrough.template}/${walkthrough.colorKey}.`,
        );
      }
      goToStepKey("card");
      // After the step change (which shows the front): the face the walk
      // asked for — the back of a back body, or `?face=back` (TODO 5.0b).
      // …in a task of its own: a card that has just gained the Face tabs
      // starts on its front (the reset beside `faceTabs`), and the face
      // the walk names comes after that.
      const face = walkthrough.previewFace;
      window.setTimeout(() => setPreviewFace(face), 0);
    }, 0);
    return () => window.clearTimeout(timer);
    // Apply-once (the ref); the handlers are recreated per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkthrough]);

  // ---- Per-field AI fill ----
  // The dialog's tick-set becomes a "card_fill" job (plan = fast text
  // design around the pinned fields; one step = the art, when wanted). The
  // form drives the two requests itself and waits — the result belongs to
  // THIS form, so there is no background widget and no dashboard hop. One
  // credit per run, charged by the step and refunded if it fails.
  const statsLabel = statVis.loyalty
    ? "Loyalty"
    : statVis.defense
      ? "Defense"
      : "Power / toughness";
  // An instant has no stat line — the dialog doesn't offer one and the Text
  // step's button doesn't promise one.
  const hasStats = statVis.pt || statVis.loyalty || statVis.defense;
  /** A fill of the rules text sends the card's current text as
   *  `mutate_text` (TODO 4.7's mutate): a card on the mutate frame keeping
   *  its kind whose text opens with a Mutate line. */
  const mutateFillSends = (values: FormValues, has: (f: CardFillField) => boolean) =>
    has("rules_text") && !has("card_type") && isMutateFrame(values.frame_style?.template) && splitMutateText(values.rules_text).band !== null;
  const lockedFieldsFor = (
    values: FormValues,
    want: readonly CardFillField[],
    /** The dialog's kind: a saga or two-part kind the card already IS
     *  pins its second part's kept fields (PR 2). */
    designKind?: string,
  ): CardFillLocked => {
    const has = (f: CardFillField) => want.includes(f);
    const str = (v: string) => (v.trim() ? v.trim() : undefined);
    const kindNow = kindFromCard(values.card_type, values.frame_style?.template);
    // Walkers/sagas keep their text in rows; pin the serialized form so the
    // designer reads the same thing the card prints. (A double-faced card's
    // walker front too — TODO 5.13d, rowsKindOf.)
    let rulesNow = values.rules_text;
    if (rowsKindOf(kindNow, values.card_type) === "planeswalker") {
      const rows = values.loyalty_abilities
        .map((r) => ({ cost: r.cost.trim() || null, text: r.text.trim() }))
        .filter((r) => r.text);
      if (rows.length) rulesNow = serializeLoyalty(rows);
    } else if (kindNow === "saga") {
      const chapters = sagaRowsOut(values.saga_chapters).filter((r) => r.marker);
      if (chapters.length) {
        rulesNow = serializeSagaMarkers(values.saga_intro.trim() || null, chapters);
        // …and a saga creature's box after them (TODO 4.5d) — as the save
        // writes it (lib/creator/structured-rules.ts).
        const creature = (values.saga_creature_text ?? "").trim();
        if (creature) rulesNow = `${rulesNow}\n${creature}`;
      }
    }
    return {
      title: has("title") ? undefined : str(values.title),
      cost: has("cost") ? undefined : str(values.cost),
      card_type: has("card_type") ? undefined : values.card_type || undefined,
      supertype: has("card_type") ? undefined : str(values.supertype),
      subtypes: has("card_type") ? undefined : parseSubtypes(values.subtypes_text),
      rarity: has("rarity") ? undefined : values.rarity || undefined,
      color_identity:
        has("color_identity") || values.color_identity.length === 0
          ? undefined
          : values.color_identity,
      rules_text: has("rules_text") ? undefined : str(rulesNow),
      // A station card whose text already has tiers (TODO 4.27a, PR 3): the
      // designer is told them, and a tier left empty is the one thing a
      // fill of the rules text writes (lib/ai/station-design.ts). Absent on
      // every other card — the request is what it always was.
      ...(has("rules_text") && isStationFrame(values.frame_style?.template) && parseStationText(values.rules_text).tiers.length > 0
        ? { station_text: values.rules_text }
        : {}),
      // A card on the leveler frame keeping its kind (TODO 4.5e, PR 2): the
      // designer is told the leveler's shape and the card's two levels,
      // which a fill of the rules text keeps (lib/ai/leveler-design.ts).
      // Absent on every other card — the request is what it always was.
      ...(has("rules_text") && !has("card_type") && isLevelerFrame(values.frame_style?.template)
        ? { leveler_text: values.rules_text }
        : {}),
      // …and a card on the Prototype frame keeping its kind (TODO 4.7, the
      // frame's AI PR): the designer is told the prototype's shape and the
      // card's own Prototype line, which a fill of the rules text keeps
      // (lib/ai/prototype-design.ts). Absent on every other card.
      ...(has("rules_text") && !has("card_type") && isPrototypeFrame(values.frame_style?.template)
        ? { prototype_text: values.rules_text }
        : {}),
      // …and a card on a Class / Case frame keeping its kind (TODO 4.5e PR
      // 4): the designer is told print's shape and the card's own structure,
      // which a fill of the rules text keeps byte for byte, writing its parts
      // (lib/ai/class-case-design.ts). Absent on every other card.
      ...(has("rules_text") && !has("card_type") && classFrameSections(values.frame_style?.template) === "levels"
        ? { class_text: values.rules_text }
        : {}),
      ...(has("rules_text") && !has("card_type") && classFrameSections(values.frame_style?.template) === "solve"
        ? { case_text: values.rules_text }
        : {}),
      // A card on the mutate frame keeping its kind whose text opens with a
      // Mutate line (TODO 4.7's mutate): the server keeps that line and
      // writes the box under it (mergeMutateFill, lib/ai/card-fill.ts), so
      // the fill's receipt is the text the form receives. Absent on every
      // other card — the request is what it always was.
      ...(mutateFillSends(values, has)
        ? { mutate_text: values.rules_text }
        : {}),
      // …and a card on the split frame's fuse dress keeping its kind (TODO
      // 4.7's fuse, its AI PR): the designer is told the half's shape and the
      // server keeps its Fuse line, writing the effect above it — print's
      // line where it has none (lib/ai/fuse-design.ts mergeFuseFill), so the
      // bar never empties. Absent on every other card.
      ...(has("rules_text") && !has("card_type") && isFuseFrame(values.frame_style?.template)
        ? { fuse_text: values.rules_text }
        : {}),
      // …and a Room keeping its kind (Room PR 2c): a fill of the rules text
      // is its LEFT door's, which never holds the unlock reminder — the
      // server takes it out (lib/ai/room-design.ts). Absent on every other
      // card.
      ...(has("rules_text") && !has("card_type") && kindNow === "room" ? { room_door: true as const } : {}),
      flavor_text: has("flavor_text") ? undefined : str(values.flavor_text),
      power: has("stats") || !statVis.pt ? undefined : str(values.power),
      toughness: has("stats") || !statVis.pt ? undefined : str(values.toughness),
      loyalty: has("stats") || !statVis.loyalty ? undefined : str(values.loyalty),
      defense: has("stats") || !statVis.defense ? undefined : str(values.defense),
      tags: has("tags") ? undefined : parseTags(values.tags_text),
      // The second part the maker keeps — only on a card already of the
      // two-part kind asked for (the AI dialog, PR 2); absent otherwise, so
      // every other fill's request is what it was.
      ...(() => {
        if (!isAiLayoutKind(designKind) || !layoutHasSecondPart(designKind) || kindNow !== designKind || !values.has_back_face) return {};
        const back = values.back_face;
        const kept = {
          title: has("title") ? undefined : str(back.title),
          cost: has("cost") ? undefined : str(back.cost),
          rules_text: has("rules_text") ? undefined : str(back.rules_text),
          power: has("stats") ? undefined : str(back.power),
          toughness: has("stats") ? undefined : str(back.toughness),
        };
        return Object.values(kept).some((value) => value !== undefined) ? { back_face: kept } : {};
      })(),
      // A plain Colour or Cost fill of a split, aftermath or Room card (TODO
      // 4.27's Room follow-up (e), lib/ai/two-part-fill.ts): the fill designs
      // the LEFT part alone, so its right part goes along as the maker keeps
      // it — context for the design, and the colour the server keeps in the
      // card's whole colour. Absent on every other fill, so their requests
      // are what they were.
      ...(() => {
        if (!fillSendsKeptPart(want) || !isKeptPartKind(kindNow) || !values.has_back_face) return {};
        const back = values.back_face;
        const lookOn = values.frame_style?.partColor === true;
        const part = {
          title: str(back.title),
          cost: str(back.cost),
          rules_text: str(back.rules_text),
          // (Its part colour only while it is drawn: with the look off a
          // colour picked there once is no colour of the card's.)
          color_identity: lookOn && back.color_identity.length > 0 ? back.color_identity : undefined,
        };
        if (Object.values(part).every((value) => value === undefined)) return {};
        // A Cost fill keeps the card's colour, which the creator holds as a
        // bare gold for two colours: the left part's own, from its cost as
        // it stands (else its first-half colour), so the new cost keeps to it.
        const leftColors =
          want.includes("cost") && !want.includes("color_identity")
            ? leftPartColours(values.cost, lookOn ? values.frame_style?.firstPartColor : undefined)
            : undefined;
        return {
          kept_part: {
            kind: kindNow,
            ...part,
            template: values.frame_style?.template || undefined,
            part_color: lookOn ? (true as const) : undefined,
            left_colors: leftColors,
          },
        };
      })(),
    };
  };

  /** Pour a fill result into the form — only the keys present are touched.
   *  `judgedSkin`: the Variations skin the request asked the plan to keep
   *  (`layout_skin`, honoured by the server only with the card type ticked)
   *  — the server judged the fill on it, so its frame is the answer. Null
   *  when no request is known (the "finished while you were away" toast). */
  const applyFill = (fill: CardFillResult, sent: { judgedSkin?: FrameTemplate | null } = {}) => {
    // The maker's fill (the dialog, or the "finished while you were away"
    // toast — outside the form), never an import's settling (TODO DK2.5).
    closeImportBaseline();
    // A fill that names the card renames it (TODO 6.3, owner Round 80 and
    // N3): the nickname typed or imported for the card before it is
    // forgotten, as its borrowed words are — on a new card AND a remix (a
    // rename clears it). An edit keeps the card's own.
    if (fill.title !== undefined && !isEdit) {
      setValue("nickname", "", { shouldDirty: true });
      // (…and the back's own, TODO 6.3b.)
      forgetBackNickname();
      remixNicknameClearedRef.current = true;
    }
    // …and so is the imported printing's border (TODO 4.30d): another card.
    if (fill.title !== undefined) importedBorder.forget();
    // The job picked the frame for the text it wrote (resolveGeneratedFrame:
    // a token's text box included) — that frame stands, below.
    let filledFrame = false;
    // The kind the fill made: the card type's — or a saga / two-part kind,
    // whose frame IS the kind (the AI dialog, PR 2; a one-faced fill's
    // frame is never a layout frame, so its kind is its card type's).
    // (Any frame of the saga kind — the saga frame, its textured look, TODO
    // 4.5d — reads as the saga kind: a fill on the textured look kept its
    // chapters only once this said so; the #838 check.)
    const fillOnSagaFrame = Boolean(fill.frame_template) && kindFromCard(fill.card_type ?? null, fill.frame_template) === "saga";
    // (…and the leveler frame reads as the Leveler kind — TODO 4.5e, PR 2:
    // a creature with no second part, whose frame IS its kind.)
    const fillOnLevelerFrame = Boolean(fill.frame_template) && kindFromCard(fill.card_type ?? null, fill.frame_template) === "leveler";
    // (…and so does the Prototype frame as the Prototype kind — TODO 4.7,
    // the frame's AI PR: its Prototype line is its rules text's.)
    const fillOnPrototypeFrame = Boolean(fill.frame_template) && kindFromCard(fill.card_type ?? null, fill.frame_template) === "prototype";
    const fillKind = fill.card_type
      ? kindFromCard(fill.card_type, fill.back_face || fillOnSagaFrame || fillOnLevelerFrame || fillOnPrototypeFrame ? fill.frame_template : undefined)
      : null;
    // The saga's default switch before the fill (TODO 4.5d): read before the
    // frame the fill names ends it (settleTokenTextFollow).
    const sagaSwitchBeforeFill = sagaDefaultFrameRef.current;
    // The kind the card was before the fill: a two-part fill onto ANOTHER
    // kind starts its second part afresh (below).
    const kindBeforeFill = kindFromCard(getValues("card_type"), getValues("frame_style.template"));
    // A double-faced fill (PR 3): a back of its own on a double-faced front
    // body or a token template — the kind its frame IS, as a layout fill's.
    const twoFacedFill = Boolean(fill.back_face) && templateTakesBackBody(fill.frame_template);
    // A layout fill that came back on ANOTHER frame than the skin the card
    // WEARS (the extended-art Prepare dress, TODO 4.27b; the textured and
    // sketch sagas) — read before the kind change below moves the frame.
    // Never a two-faced fill's (TODO 4.5d: the textured saga dresses the
    // one-faced saga frame; a double-faced saga lands on its own front) —
    // nor a skin that paints its halves across a SEAM, each in its own
    // colour (the fuse dress, the MH2 sketch aftermath: TODO 4.7's fuse, the
    // #899 check F1): the server judged it part by part — and the fuse
    // dress for its Fuse lines — and named it where the card fits there; a
    // fill it landed on the base frame stays there (owner Q12 (a)), never
    // re-tried here in one colour and refused by the save's second-part gate.
    const wornSkin = getValues("frame_style.template");
    const skinLeft =
      fillKind && isAiLayoutKind(fillKind) && !twoFacedFill && fill.frame_template && fill.frame_template !== wornSkin && getFrameProfile(normalizeFrameTemplate(wornSkin)).partColorSeam === undefined
        ? layoutSkinOf(fillKind, wornSkin)
        : null;
    // The server JUDGED that very skin when the request carried it
    // (`layout_skin` → layoutFrameFitOf: every gate the save runs, each
    // part's colour included) and moved the card off it: its answer stands,
    // never re-tried here. (The re-try in the FIRST part's colour put a {R}
    // creature // {W} spell Prepare fill back on a dress verified in red
    // only, and the save's second-part gate refused the white page.)
    const skinJudged = skinLeft !== null && sent.judgedSkin === skinLeft;
    if (fill.card_type && fillKind && !isRevise) {
      // A saga / two-part fill's kind change is judged in the colour the
      // card is about to take — the old one named a frame the card never
      // had ("isn't available in colorless") — set again below as ever.
      if ((isAiLayoutKind(fillKind) || twoFacedFill) && fill.color_identity) {
        setValue("color_identity", normalizeColorSelection(fill.color_identity, { keepPair: drawsTwoColorFrame() }), { shouldDirty: true });
      }
      applyKindProgrammatic(fillKind, isAiLayoutKind(fillKind) || twoFacedFill ? fill.card_type : undefined);
      if (fill.frame_template) {
        // The colour the card is about to TAKE (the fill's own, set just
        // below) — never the form's colour before it: a frame the server
        // resolved for a red card was checked against the previous card's
        // colour, which landed the same design on different frames and
        // toasted a "not available in …" for a colour the card wasn't.
        const fillColors = fill.color_identity && !isRevise ? fill.color_identity : getValues("color_identity");
        const colorKey = pickFrameColorKey(fillColors) as FrameColorKey;
        // Each part in its own colour (TODO 4.26), as the plan judged it: a
        // seam frame with the look on is gated — and verified — in its FIRST
        // part's own colour (frameGateColors, the save's gate), never the
        // card's whole gold (TODO 4.7's fuse: the dress's gold master is
        // no 2015 fuse card's, and the fill landed on it without it).
        const partKey = (template: FrameTemplate): FrameColorKey =>
          fill.part_color === true && !isRevise
            ? (pickFrameColorKey(frameGateColors(template, { partColor: true, firstPartColor: fill.first_part_color }, fillColors) ?? []) as FrameColorKey)
            : colorKey;
        // (For the type the fill writes, as the save's gate reads it: an
        // artifact needs a frame's artifact-master review too, TODO 5.9.)
        const verifiedKeys = verifiedKeysForType(new Set(verifiedFrameKeys), {
          cardType: fill.card_type,
          supertype: fill.supertype ?? "",
        });
        // The colours the skin the card leaves isn't published in, as the
        // SAVE gates them: the card's gate colour (frameGateColors) and, with
        // each part in its own colour, the second part's (partColorGateError
        // — a Prepare spell's page in the spell's colour, TODO 4.26).
        const skinMissing = skinLeft
          ? [
              ...new Set([
                partKey(skinLeft),
                ...(fill.part_color === true && !isRevise && drawsPartColor(skinLeft) && (fill.back_face?.color_identity?.length ?? 0) > 0
                  ? [pickFrameColorKey(fill.back_face!.color_identity!) as FrameColorKey]
                  : []),
              ]),
            ].filter((key) => !isFrameComboAvailable(skinLeft, key, verifiedKeys))
          : [];
        // A skin the server never judged (the card was put on it while the
        // fill ran, or a fill offered back after the tab was closed) is
        // re-tried first — only where the save's gates take it in every
        // colour above, never a card on it the save then refuses.
        const retrySkin = skinLeft !== null && !skinJudged && skinMissing.length === 0;
        const resolution = resolvePublishedFrame({
          kind: fillKind,
          // (The skin first, the fill's frame behind it.)
          candidates: retrySkin
            ? [skinLeft, fill.frame_template as FrameTemplate]
            : [fill.frame_template as FrameTemplate],
          colorKey,
          colorKeyFor: partKey,
          verifiedKeys,
          prefer: "frame",
        });
        if (
          resolution.status === "exact" ||
          resolution.status === "frame-switched"
        ) {
          setValue("frame_style.template", resolution.template, {
            shouldDirty: true,
          });
          filledFrame = true;
          if (resolution.status === "frame-switched") {
            toast.info(
              `${describeFrame(resolution.fromTemplate)} isn't available in ${colorWord(partKey(resolution.fromTemplate))} yet — using ${describeFrame(resolution.template)}.`,
            );
          } else if (skinLeft && resolution.template !== skinLeft && skinMissing.length > 0) {
            // Off the skin for a colour it isn't published in — said, as a
            // frame switch is (TODO 4.27b: never moved "without a word").
            toast.info(
              `${describeFrame(skinLeft)} isn't available in ${skinMissing.map((key) => colorWord(key)).join(" and ")} yet — using ${describeFrame(resolution.template)}.`,
            );
          }
        }
      }
      // The AI's line is the BUILT one (printed order, TODO 1.20): a text
      // the maker typed in the Types field gives way to it (TODO 3b.16).
      // …and so does a word a borrowed frame wrote: the line is the fill's.
      forgetBorrowedWords();
      setValue("printed_types", null, { shouldDirty: true });
      setValue("supertype", printTypography(fill.supertype ?? "", "type"), { shouldDirty: true });
      setValue("subtypes_text", printTypography((fill.subtypes ?? []).join(", "), "type"), {
        shouldDirty: true,
      });
    }
    if (fill.color_identity && !isRevise) {
      setValue(
        "color_identity",
        normalizeColorSelection(fill.color_identity, { keepPair: drawsTwoColorFrame() }),
        { shouldDirty: true },
      );
    }
    // The fill's text as print sets it (TODO 6.11) — what the save stores.
    if (fill.title !== undefined) setValue("title", printTypography(fill.title, "name"), { shouldDirty: true });
    if (fill.cost !== undefined) setValue("cost", fill.cost, { shouldDirty: true });
    if (fill.rarity !== undefined) setValue("rarity", fill.rarity, { shouldDirty: true });
    if (fill.rules_text !== undefined) {
      // The server merged it when the fill opens with the card's own Mutate
      // line (it was sent as `mutate_text`).
      const ownBand = isMutateFrame(getValues("frame_style.template")) ? splitMutateText(getValues("rules_text")).band : null;
      const mutateTextSent = ownBand !== null && splitMutateText(fill.rules_text).band === ownBand;
      // On the mutate frame (TODO 4.7's mutate) the SERVER kept the card's
      // own Mutate line and wrote the box under it (`locked.mutate_text`,
      // lib/ai/card-fill.ts) — the receipt is that text, so the claim holds.
      // Print typography converts the box alone: the line is the maker's,
      // as they left it.
      // …and on a Class / Case frame (TODO 4.5e PR 4) the server kept the
      // card's structure — its reminder and level lines, its To solve /
      // Solved words — and wrote the parts: print typography converts the
      // parts alone (mapClassCaseParts), the structure as the server kept it.
      const classSections = !fill.card_type ? classFrameSections(getValues("frame_style.template")) : null;
      const filledRules = mutateTextSent
        ? mapMutateBox(fill.rules_text, (box) => printTypography(box, "rules"))
        : classSections
          ? mapClassCaseParts(fill.rules_text, classSections, (part) => printTypography(part, "rules"))
          : printTypography(fill.rules_text, "rules");
      // The maker's "power / toughness on this tier" follows its tier by
      // number into the filled text (TODO 4.27a, PR 3: a fill used to reset
      // it); a fill that also changed the card's type starts afresh.
      const ptTier = fill.card_type
        ? null
        : stationPtChoiceAfterFill(getValues("rules_text"), getValues("station_pt_tier"), filledRules);
      setValue("rules_text", filledRules, { shouldDirty: true });
      setValue("station_pt_tier", ptTier, { shouldDirty: true });
      const k = rowsKindFromCard(getValues("card_type"), getValues("frame_style.template"));
      if (k === "planeswalker" || k === "saga") seedStructuredRows(k, filledRules);
    }
    if (fill.flavor_text !== undefined) {
      setValue("flavor_text", printTypography(fill.flavor_text ?? "", "flavor"), { shouldDirty: true });
    }
    if (fill.power !== undefined || fill.loyalty !== undefined || fill.defense !== undefined) {
      setValue("power", fill.power ?? "", { shouldDirty: true });
      setValue("toughness", fill.toughness ?? "", { shouldDirty: true });
      setValue("loyalty", fill.loyalty ?? "", { shouldDirty: true });
      setValue("defense", fill.defense ?? "", { shouldDirty: true });
    }
    if (fill.tags !== undefined) {
      // Generated tags replace the list; a challenge CTA's tag survives.
      let next = fill.tags.join(", ");
      if (initialTag) next = mergeTag(next, initialTag);
      setValue("tags_text", next, { shouldDirty: true });
    }
    if (fill.art_url) {
      setValue("art_url", fill.art_url, { shouldDirty: true });
      setValue("art_position", fitArtToWindow(), { shouldDirty: true });
      if (fill.artist_credit) {
        setValue("artist_credit", fill.artist_credit, { shouldDirty: true });
      }
    }
    // Never in the deck-card flow: that card is linked into its own deck on
    // save, and a second deck_id would add it to a deck twice.
    if (fill.deck_id && mode === "create" && !deckRemix) {
      setValue("deck_id", fill.deck_id, { shouldDirty: true });
    }
    // A two-part card's second part (the AI dialog, PR 2): into the same
    // `back_face.*` paths the creator's own fields write, as print sets it
    // (TODO 6.11) — only the keys the fill holds.
    if (fill.back_face) {
      const back = fill.back_face;
      setValue("has_back_face", true, { shouldDirty: true });
      // Onto another kind, the old second part (a flip side's P/T, a
      // half's picture, a never-drawn flavour) is not this card's: the
      // part starts blank and takes the fill's fields — the very card the
      // plan's fit judged.
      if (kindBeforeFill !== fillKind && !isRevise) {
        setValue("back_face", { ...EMPTY_BACK_FACE, card_type: back.card_type ?? EMPTY_BACK_FACE.card_type }, { shouldDirty: true });
      }
      if (back.title !== undefined) setValue("back_face.title", printTypography(back.title, "name"), { shouldDirty: true });
      // A fill that names the back renames it (TODO 6.3b): its own nickname
      // is forgotten, as the front's is by a new name — an edit keeps it.
      if (back.title !== undefined && !isEdit) forgetBackNickname();
      if (back.cost !== undefined) setValue("back_face.cost", back.cost, { shouldDirty: true });
      if (back.card_type !== undefined) {
        setValue("back_face.card_type", back.card_type, { shouldDirty: true });
        setValue("back_face.printed_types", null, { shouldDirty: true });
        setValue("back_face.supertype", printTypography(back.supertype ?? "", "type"), { shouldDirty: true });
        setValue("back_face.subtypes_text", printTypography((back.subtypes ?? []).join(", "), "type"), { shouldDirty: true });
      }
      if (back.rules_text !== undefined) setValue("back_face.rules_text", printTypography(back.rules_text, "rules"), { shouldDirty: true });
      if (back.power !== undefined) setValue("back_face.power", back.power ?? "", { shouldDirty: true });
      if (back.toughness !== undefined) setValue("back_face.toughness", back.toughness ?? "", { shouldDirty: true });
      if (back.color_identity !== undefined) setValue("back_face.color_identity", back.color_identity, { shouldDirty: true });
      // A double-faced card's back (PR 3): its flavour, and its OWN picture
      // with its credit (the back's step).
      if (back.flavor_text !== undefined) {
        setValue("back_face.flavor_text", printTypography(back.flavor_text ?? "", "flavor"), { shouldDirty: true });
      }
      if (back.artist_credit) setValue("back_face.artist_credit", back.artist_credit, { shouldDirty: true });
      // A split / aftermath half's own window: the card's one picture,
      // fitted to that window as any picture that lands is (TODO 3b.18).
      if (back.art_url) {
        setValue("back_face.art_url", back.art_url, { shouldDirty: true });
        setValue("back_face.art_position", fitArtToWindow(), { shouldDirty: true });
      }
    }
    // Each part in its own colour (TODO 4.26): the switch the plan judged —
    // on where both parts are verified, off where they are not — and a
    // split / aftermath first half's own colour (M2).
    // A double-faced saga's front starts on today's look (the arrows), as a
    // maker's "Two faces" pick does (handleSagaFaces).
    if (twoFacedFill && templateHasBackFace(fill.frame_template) && !getValues("frame_style.dfcIcon") && !isRevise) {
      setValue("frame_style.dfcIcon", DEFAULT_DFC_ICON, { shouldDirty: true });
    }
    if (fill.part_color !== undefined && !isRevise) {
      // The first half's own colour arrives WITH the card's colour it was
      // named for: that colour change is its baseline, never a hand pick
      // (the import's rule, N1) — else a fill that keeps the first half's
      // colour while the card's colour moves (a plain Colour fill adding the
      // kept right part's, TODO 4.27's Room follow-up (e)) would clear it.
      if (fill.first_part_color) partColorFollow.noteImport();
      setValue("frame_style.partColor", fill.part_color, { shouldDirty: true });
      setValue("frame_style.firstPartColor", fill.first_part_color, { shouldDirty: true });
    }
    if (filledFrame) settleTokenTextFollow();
    // A fill that wrote the rules text never moves the card onto or off the
    // mutate frame by itself (TODO 4.7's mutate: a fill of the rules text
    // writes the box under the card's own Mutate line — a whole-card fill
    // names its frame, settled above): the follow's key is taken as the fill left it — and nothing else
    // (#862 round 3): a card the follow put on the frame stays the follow's,
    // so a Mutate line the maker deletes later still takes it back to M15.
    else if (fill.rules_text !== undefined) {
      lastMutateRef.current = `${kindFromCard(getValues("card_type"), getValues("frame_style.template"))}|${saysMutateKeyword(getValues("rules_text"))}`;
    }
    // A NEW saga the fill made — from another kind, or one still on the
    // default switch — takes the switch's answer (TODO 4.5d, the #838 check):
    // the server's layout fit names the saga frame (or keeps the textured
    // look the switch sent as the card's skin), the LOOK is the creator's —
    // the textured saga where it is verified in the filled colour, never for
    // a Legendary, Creature or colourless saga — and the switch stays on.
    if (filledFrame && fillKind === "saga" && !isEdit && !isRevise && (sagaSwitchBeforeFill || kindBeforeFill !== "saga")) {
      const current = normalizeFrameTemplate(getValues("frame_style.template"));
      const look = defaultSagaFrameIn(current, pickFrameColorKey(getValues("color_identity")), new Set(verifiedFrameKeys), sagaWordsNow());
      if (look) {
        if (look !== current) setValue("frame_style.template", look, { shouldDirty: true });
        setSagaDefaultFrame(true);
      }
    }
    // The fill's parts, as the AI wrote them (TODO CP1).
    recordAiOrigins(aiOrigins.parts, fillWrittenParts(fill, { revise: isRevise }), fill);
    // …and never a move onto the fuse dress (TODO 4.7's fuse): the fill's
    // halves are the card's from here, the maker's pick untouched.
    settleFuseFollow();
  };

  const handleAiFill = async (options: AiFillOptions): Promise<void> => {
    if (!userId) {
      toast.error("Sign in to generate with AI.");
      return;
    }
    if (!aiConfigured) {
      toast.error("AI generation isn't configured on this deployment.");
      return;
    }
    const wantsArt = options.want.includes("art");
    // One credit per picture: a double-faced card that paints is two (PR 3),
    // priced before anyone pays, as the dialog and the server price it.
    const fillCost = fillCreditsFor(options.design_kind, options.want);
    if (
      !(await confirmSpend({
        cost: fillCost,
        title: "Generate with AI?",
        description: wantsArt
          ? fillCost > 1
            ? "Writes the ticked fields into both faces of this card and paints a picture for each face — one credit per picture. Nothing is saved until you click Save."
            : options.design_kind && isAiLayoutKind(options.design_kind) && layoutHasSecondPart(options.design_kind)
            ? // A two-part card is ONE picture, one credit (PR 2).
              "Writes the ticked fields into both parts of this card and paints its one picture. Nothing is saved until you click Save."
            : "Writes the ticked fields into this card and paints its artwork. Nothing is saved until you click Save."
          : "Writes the ticked fields into this card. Nothing is saved until you click Save.",
      }))
    ) {
      return;
    }
    setAiFillOpen(false);
    setFillPhase("designing");
    // Once the job exists its one step may take a credit: a lost answer
    // after that point is worded with what happens to it (lib/ai/failure.ts).
    let jobStarted = false;
    // A layout fill keeps the card's Variations skin of the kind's frame
    // (the extended-art Prepare dress, TODO 4.27b) where it fits — sent only
    // while the card wears one; the server judges it only for a fill that
    // writes the card type (app/api/ai/jobs: the layout path), and then its
    // frame is the answer (applyFill's `judgedSkin`).
    const layoutSkin = isAiLayoutKind(options.design_kind) ? layoutSkinOf(options.design_kind, getValues("frame_style.template")) : null;
    const judgedSkin = layoutSkin && options.want.includes("card_type") ? layoutSkin : null;
    try {
      const planResponse = await fetch("/api/ai/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "card_fill",
          want: options.want,
          locked: lockedFieldsFor(getValues(), options.want, options.design_kind),
          steer: { card_type: options.card_type, rarity: options.rarity },
          theme_preset: options.theme_preset,
          theme_twist: options.theme_twist,
          style_preset: options.style_preset,
          style_twist: options.style_twist,
          design_kind: options.design_kind,
          // A double-faced kind's back follows the card's icon family (the
          // maker's pick; none = the default) — judged so at plan time.
          ...(isAiDfcKind(options.design_kind) && getValues("frame_style.dfcIcon")
            ? { dfc_icon: getValues("frame_style.dfcIcon") }
            : {}),
          frame: options.frame,
          // The art is painted in the shape of the frame the card is on
          // (TODO 4.48b) — the frame itself is never changed by it.
          art_frame: fillArtFrameOf(options.want, getValues("frame_style.template")),
          ...(layoutSkin ? { layout_skin: layoutSkin } : {}),
          deck_id: options.deck_id,
          scope: fillScope,
        }),
      });
      const plan = await planResponse.json().catch(() => null);
      if (!planResponse.ok || !plan?.ok) {
        if (planResponse.status === 402 || plan?.code === "INSUFFICIENT_CREDITS") {
          upgrade.open("credits");
        } else if (plan?.code === "UPGRADE_REQUIRED") {
          upgrade.open("deck_aware_generation");
        } else {
          // The server's sentence says what happened and that nothing was
          // used (no job → no charge); a lost answer says the same.
          toast.error(plan?.error ?? AI_PLAN_NO_ANSWER_MESSAGE);
        }
        return;
      }
      if (typeof plan.credits === "number") publishCredits(plan.credits - (typeof plan.cost === "number" ? plan.cost : 1));
      const jobId: string = plan.job.id;
      jobStarted = true;
      if (wantsArt) setFillPhase("painting");

      // A double-faced fill that paints has a second step, its back picture
      // (PR 3): run after the front's, one credit of its own.
      const backStepKey: string | undefined = (plan.job?.steps as Array<{ key?: string }> | undefined)
        ?.map((planned) => planned.key)
        .find((key) => key === "fill:1");
      type FillStep = {
        key?: string;
        status?: string;
        error?: string;
        failure?: string | null;
        refunded?: number | null;
        refund_pending?: boolean | null;
        fill?: CardFillResult;
      };
      // One step; poll while another request holds it (double-click, second
      // tab) instead of counting that as a failure. Null = the answer was
      // lost (said, unless `quiet`: the back's caller words it itself).
      const runFillStep = async (key: string | undefined, quiet = false): Promise<FillStep | undefined | null> => {
        let found: FillStep | undefined;
        for (let attempt = 0; attempt < 40; attempt += 1) {
          const stepResponse = await fetch(`/api/ai/jobs/${jobId}/step`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: key ? JSON.stringify({ step: key }) : "{}",
          });
          const payload = await stepResponse.json().catch(() => null);
          if (!stepResponse.ok || !payload?.ok) {
            // No JSON = the answer was lost on the way (a platform timeout
            // page, a dropped connection): the result, if it finishes, is
            // offered back here; a charge with no result comes back by itself.
            if (!quiet) toast.error(payload?.error ?? AI_FILL_NO_ANSWER_MESSAGE);
            return null;
          }
          if (typeof payload.credits === "number") publishCredits(payload.credits);
          const steps = (payload.job?.steps ?? []) as FillStep[];
          found = key ? steps.find((candidate) => candidate.key === key) : (steps.find((candidate) => candidate.key === "fill:0") ?? steps[0]);
          if (payload.inFlight || found?.status === "running") {
            await new Promise((resolve) => setTimeout(resolve, 3000));
            continue;
          }
          break;
        }
        return found;
      };
      const step = await runFillStep(undefined);
      if (step === null) return;
      if (!step || step.status !== "done" || !step.fill) {
        // A FAILED step says what failed and what its credit did (returned,
        // or never taken) — from the step's own record, never assumed. A
        // missing result claims nothing it can't prove.
        toast.error(step?.status === "failed" ? failedStepMessage(step) : AI_FILL_NO_ANSWER_MESSAGE);
        // The back is never painted for a front that wasn't made: its step
        // closes the job, uncharged (best effort).
        if (backStepKey) await runFillStep(backStepKey).catch(() => undefined);
        return;
      }
      let filled: CardFillResult = step.fill;
      // The back's picture: merged in when it was painted; when it wasn't,
      // the front is still the maker's (its credit stands — its picture
      // was delivered) and the back's credit was returned — said below.
      let backMissed: string | null = null;
      // The back's answer was lost and the job can't tell yet what became of
      // it: the result stays UNCLAIMED, so a back the server finishes (and
      // charged) is offered on this page next time (app/api/ai/card-fill).
      let backUnknown = false;
      if (backStepKey) {
        setFillPhase("painting-back");
        // A lost answer — a dropped connection, a platform timeout page, a
        // throw — never takes the front with it: the front was painted and
        // paid for, and is poured in below whatever the back did.
        let back: FillStep | undefined | null = await runFillStep(backStepKey, true).catch(() => null);
        if (back === null || back?.status === "running" || back?.status === "pending") {
          // Ask the job once what the back really did before saying so.
          back = await fetch(`/api/ai/jobs/${jobId}`)
            .then((response) => (response.ok ? response.json() : null))
            .then((payload: { ok?: boolean; job?: { steps?: FillStep[] } } | null) =>
              payload?.ok ? (payload.job?.steps ?? []).find((candidate) => candidate.key === backStepKey) ?? null : null,
            )
            .catch(() => null);
        }
        const backArt = back?.status === "done" ? back.fill?.back_face : undefined;
        if (backArt?.art_url && filled.back_face) {
          filled = { ...filled, back_face: { ...filled.back_face, ...backArt } };
        } else if (back?.status === "failed") {
          backMissed = `The back face's picture couldn't be painted. ${failedStepMessage(back)} Add a picture for the back face before you save it — or save it as a draft.`;
        } else {
          backUnknown = true;
          backMissed =
            "We lost the connection while the back face's picture was being painted. If it finishes, it's offered on this page next time you open it; if it doesn't, any credit it took comes back automatically within the hour. Until then, add a picture for the back face before you save it — or save it as a draft.";
        }
      }
      try {
        applyFill(filled, { judgedSkin });
      } catch (error) {
        // The result is safe on the job: left unclaimed, it is offered back
        // on this page after a reload — never reported as a network error.
        console.error("[ai:fill] applying the result failed", error);
        toast.error(
          "Your card was generated but couldn't be put into the form. Reload the page — it's offered back there, and no further credit is needed.",
        );
        return;
      }
      if (!backUnknown) claimFill(jobId);
      // ONE announcement: a card kept on another frame than the one picked
      // says why in it (frame-first, lib/ai/frame-brief.ts); a double-faced
      // card whose back picture failed says so — and what its credit did —
      // never a silent half (PR 3), the frame's notice beside it.
      if (backMissed) {
        toast.warning("Generated the card — but not its back face's picture.", {
          description: [filled.frame_notice, backMissed].filter(Boolean).join(" "),
        });
      } else {
        toast.success(
          "Generated — look it over and save when you're happy.",
          filled.frame_notice ? { description: filled.frame_notice } : undefined,
        );
      }
    } catch {
      toast.error(jobStarted ? AI_FILL_NO_ANSWER_MESSAGE : AI_PLAN_NO_ANSWER_MESSAGE);
    } finally {
      setFillPhase(null);
      // The control that opened the dialog was disabled while the card was
      // made, which drops the focus to the page: hand it back once the
      // control is enabled again (the toast is the one announcement).
      const opener = fillOpenerRef.current;
      fillOpenerRef.current = null;
      requestAnimationFrame(() => {
        if (opener?.isConnected && (!document.activeElement || document.activeElement === document.body)) {
          opener.focus();
        }
      });
    }
  };

  // A generation that finished after the tab was closed (the credit was
  // spent, the result stored on the job): offer it once on the matching
  // page — Apply pours it into this form, Discard just claims it.
  const unclaimedCheckedRef = useRef(false);
  useEffect(() => {
    if (!userId || readOnly || unclaimedCheckedRef.current) return;
    unclaimedCheckedRef.current = true;
    let cancelled = false;
    fetch(`/api/ai/card-fill?scope=${encodeURIComponent(fillScope)}`)
      .then((r) => r.json())
      .then(
        (payload: {
          ok: boolean;
          fill: { jobId: string; result: CardFillResult; createdAt: string } | null;
        }) => {
          if (cancelled || !payload?.ok || !payload.fill) return;
          const { jobId, result } = payload.fill;
          toast.info("An AI generation finished while you were away.", {
            description: "Apply it to this card, or discard it.",
            duration: Infinity,
            closeButton: true,
            action: {
              label: "Apply",
              onClick: () => {
                applyFill(result);
                claimFill(jobId);
                if (result.frame_notice) toast.info(result.frame_notice);
              },
            },
            cancel: { label: "Discard", onClick: () => claimFill(jobId) },
          });
        },
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Mount-only per creator page; applyFill/claimFill are stable closures
    // over the same form instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, readOnly, fillScope]);

  // ---- Start over / Reset ----
  // Wipe the form back to its starting values (a blank card, the original
  // being remixed, or the last save), reset the derived toggles + preview,
  // and return to step 1.
  const handleStartOver = () => {
    reset(defaults);
    // (Another card: nothing an import settled stands for it — TODO 4.7's
    // fuse.)
    fuseSettledRef.current = null;
    // The saga's switch and look memory start again (TODO 4.5d): the next
    // card's kind arms it again (TODO 3b.39).
    setSagaDefaultFrame(false);
    // …and the token's and the Class / Case switches (owner decision 1,
    // TODO 4.5e PR 3). (The token's: a guard only — the next card's kind
    // pick judges the switch again whatever it held.)
    setTokenDefaultFrame(false);
    setClassDefaultFrame(false);
    resetSagaLook(defaults.frame_style?.template);
    autoTags.restart();
    remixNicknameClearedRef.current = false;
    stashedSecondPartRef.current = {};
    secondPartFields.forget();
    forgetBorrowedWords();
    // …and the mutate follow (TODO 4.7's mutate): a new card, a follow of
    // its own.
    mutateFollowedRef.current = false;
    mutateFollowEndedRef.current = false;
    // …and the Prototype row's draft and colour follow (TODO 4.7, #863
    // round 3): another card — the follow on again, no half-typed row (and
    // no dungeon room editor's doc).
    prototypeDraftStore.set(null);
    dungeonDraftStore.set(null);
    prototypeFollow.reset();
    // …and the imported printing's border (TODO 4.30d; 4.30e's own border).
    importedBorder.reset();
    setRemixSource(null);
    openImportBaseline(null);
    setFrameSubstitution(null);
    setImportedArtOrigin(null);
    setPreviewFace("front");
    setServerError(null);
    goToIndex(0);
    toast.success(
      mode === "create"
        ? "Started over — blank card ready."
        : isRemix
          ? "Reset to the original card."
          : "Reset to your last save.",
    );
  };

  // Arm the post-publish share prompt for a freshly-public card. The GA
  // event marks the impression so prompt→share conversion is measurable
  // against the per-target `share` events ShareTargets already fires.
  const promptPostSaveShare = (share: {
    title: string;
    cardId: string;
    cardPath: string;
    replace: boolean;
  }) => {
    sendGAEvent("event", "post_save_share_prompt", {
      content_type: "card",
      item_id: share.cardId,
    });
    setPostSaveShare(share);
  };

  // ---- Submit ----
  // The Publish step decides the post-save flow: "Save as a draft" forces
  // private, otherwise the chosen visibility applies. `afterSave` (the
  // unsaved-changes dialog) replaces the default post-save destination with
  // the navigation the user was attempting; `onFailure` hears why a save
  // didn't happen, so that dialog can say so.
  const runSubmit = (
    values: FormValues,
    intent: "save",
    options: {
      afterSave?: () => void;
      onFailure?: (message: string) => void;
    } = {},
  ) => {
    setServerError(null);
    // An admin's frame preview is private and asks the server for the flag
    // (it decides — admins only).
    const previewSaveNow = previewSaveFor(values);
    const chosenVisibility = values.save_as_draft || previewSaveNow
      ? "private"
      : values.visibility;
    // No artwork → no gallery (server-enforced in create/updateCardAction).
    // The Save button already refuses a public save without art, so this
    // is only a belt-and-braces mirror of the server rule.
    // …and strong language in the text makes it private too (the Publish
    // step says so; the server applies the same rule).
    const languageFields = creatorLanguageFields(values, chosenVisibility, languageContextFor(values));
    // …and so does the moderation lock (an edit of a card moderation hid).
    const finalVisibility =
      moderationLocked || languageFields.length > 0 || (chosenVisibility === "public" && !frontHasPicture(values.art_url, values.frame_style?.template))
        ? "private"
        : chosenVisibility;

    // Build the back_face payload only when the user toggled it on.
    // When off, send `null` so the server clears any previously-persisted
    // back face (the action treats `null` as an explicit clear vs.
    // `undefined` which would be a no-op). A double-faced card's back (TODO
    // 5.2) carries its BODY — derived from the kind, the back's type and the
    // card's icon family, exactly as the server re-derives it — and its own
    // colour (the front's when it picked none), and a transform back no cost.
    const submitTemplate = values.frame_style?.template;
    // A battle's back (TODO 5.5) is a face of its own only where the switch
    // says so (battleBackNote) — and saves on its body only while that is
    // published in its colour (battleBackBodyFor, the live preview's rule);
    // otherwise it goes as it came: none, or a legacy back.
    const submitBattle = isBattleFront(submitTemplate);
    const submitDfcLayout = templateHasBackFace(submitTemplate)
      ? submitBattle
        ? battleBackOffered && values.has_back_face
          ? "transform"
          : null
        : dfcLayoutForCard(kindFromCard(values.card_type, submitTemplate), submitTemplate)
      : null;
    const submitBackBody = submitDfcLayout
      ? submitBattle
        ? battleBackBodyFor({
            mode,
            backType: values.back_face.card_type,
            backColorIdentity: values.back_face.color_identity,
            frontColorIdentity: values.color_identity,
            verifiedKeys: battleVerifiedKeys,
          })
        : creatorBackBodyFor({
            mode,
            layout: submitDfcLayout,
            backType: values.back_face.card_type,
            backSubtypes: values.back_face.subtypes_text,
            backSupertype: values.back_face.supertype,
            // (A family the faces can't wear — a stored spark over another
            // back — derives the default's body, as the gate reads it.)
            family: wornDfcFamily(savedDfcIconOf({ frameStyle: values.frame_style }), values.back_face.card_type, submitTemplate),
            look: dfcLookOf(submitTemplate),
            backColorIdentity: values.back_face.color_identity,
            frontColorIdentity: values.color_identity,
            backRulesText: values.back_face.rules_text ?? null,
            verifiedKeys: battleVerifiedKeys,
            storedBackTemplate: storedBackTemplate,
            storedFamily: storedDfcFamily,
          })
      : null;
    // A frame that prints ONE type line for both parts (the Room, TODO
    // 4.27): the second part's type words are the first part's, derived
    // here at every save — never a value of their own.
    const sharedBackType = sharedTypeLineOf(submitTemplate, values);
    const backFaceContent = values.has_back_face
      ? {
          title: values.back_face.title.trim(),
          cost: values.back_face.cost.trim() || undefined,
          card_type: values.back_face.card_type || undefined,
          supertype: values.back_face.supertype.trim() || undefined,
          // The Types field as typed (TODO 3b.16) — the server keeps it
          // only when it differs from the line the face builds.
          ...(typeof values.back_face.printed_types === "string"
            ? { printed_types: values.back_face.printed_types.trim() }
            : {}),
          subtypes: parseSubtypes(values.back_face.subtypes_text),
          // The face's italic name / subtypes (back_face's display twins,
          // migration 0219): only while live — a face without carries
          // neither key.
          ...(titleMarkupOut(values.back_face.title, values.back_face.title_markup)
            ? { title_markup: titleMarkupOut(values.back_face.title, values.back_face.title_markup) as string }
            : {}),
          ...(printedSubtypesOut(values.back_face.subtypes_markup, parseSubtypes(values.back_face.subtypes_text))
            ? { printed_subtypes: printedSubtypesOut(values.back_face.subtypes_markup, parseSubtypes(values.back_face.subtypes_text)) as string }
            : {}),
          rules_text: values.back_face.rules_text.trim() || undefined,
          flavor_text: values.back_face.flavor_text.trim() || undefined,
          power: values.back_face.power.trim() || undefined,
          toughness: values.back_face.toughness.trim() || undefined,
          loyalty: values.back_face.loyalty.trim() || undefined,
          defense: values.back_face.defense.trim() || undefined,
          artist_credit: values.back_face.artist_credit.trim() || undefined,
          art_url: values.back_face.art_url.trim() || undefined,
          art_position: values.back_face.art_position,
          // The second part's own colour (TODO 4.26) on a frame that draws
          // it — the colour it holds (the cost's, a pick, the import's, the
          // stored one), none = the card's.
          ...(drawsPartColor(submitTemplate) && values.back_face.color_identity.length > 0
            ? { color_identity: [...values.back_face.color_identity] }
            : {}),
          ...(sharedBackType ?? {}),
        }
      : null;
    // A double-sided token (TODO 5.5 (c)): its back on the token template
    // its words and text derive (the server derives the same and stores it),
    // its own colour or the front's, no cost. A token with its back off —
    // or on a frame that is no token frame — saves one-faced, as always.
    const submitTokenKind = kindFromCard(values.card_type, submitTemplate) === "token";
    const submitTokenBody =
      submitTokenKind && values.has_back_face && tokenTwoFacesAllowed
        ? mode === "edit" && storedTokenBack
          ? (storedBackTemplate as FrameTemplate)
          : tokenBackBodyFor(submitTemplate, {
              supertype: values.back_face.supertype,
              subtypes: values.back_face.subtypes_text,
              rulesText: values.back_face.rules_text,
              flavorText: values.back_face.flavor_text,
              power: values.back_face.power,
              toughness: values.back_face.toughness,
              colorIdentity:
                values.back_face.color_identity.length > 0 ? values.back_face.color_identity : values.color_identity,
            }, tokenBackVerifiedKeys)
        : null;
    const backFacePayload =
      submitTokenKind && backFaceContent && submitTokenBody
        ? {
            ...backFaceContent,
            cost: undefined,
            card_type: "token" as const,
            frame_style: { template: submitTokenBody },
            color_identity:
              values.back_face.color_identity.length > 0 ? values.back_face.color_identity : values.color_identity,
          }
        : submitTokenKind && mode === "create"
          ? // (A new token's back off — or on a frame that is no token frame:
            // one face, as every new token before 5.5 (c).)
            null
          : backFaceContent && submitDfcLayout && (!submitBattle || submitBackBody)
        ? withTransformBackShape(
            {
              ...backFaceContent,
              // The back's OWN nickname (TODO 6.3b): a double-faced back
              // ON A BODY alone (a body-less back keeps none — the import's
              // rule; the page shows a back's nickname beside its baked
              // back only), and only a back with one carries the key —
              // every other back is, key for key, main's payload.
              ...(submitBackBody && values.back_face.nickname?.trim() ? { nickname: values.back_face.nickname.trim() } : {}),
              ...(submitBackBody ? { frame_style: { template: submitBackBody } } : {}),
              color_identity:
                values.back_face.color_identity.length > 0
                  ? values.back_face.color_identity
                  : values.color_identity,
            },
            submitDfcLayout,
          )
        : isEdit && card
          ? // A legacy back or an inline second part (TODO 3b.29): an
            // untouched back the form cannot rebuild as stored is LEFT OUT
            // (the update action keeps the row's) — lib/creator/back-face-edit.ts.
            editBackFacePayload({
              stored: card.back_face,
              opened: defaults,
              values,
              built: backFaceContent,
              trustOpened: backSentUnderKey !== resetKey,
              ownsColour: drawsPartColor(submitTemplate),
            })
          : backFaceContent;

    // Structured rows: planeswalkers + sagas dual-write face_content AND a
    // canonically serialized rules_text (round-trip tested in
    // lib/cards/face-content.ts), so search/AI/exports keep reading
    // rules_text. Everything else clears face_content (null) and sends the
    // textarea as-is. Costs normalize the U+2212 minus to ASCII up front so
    // the serialized text matches what the server stores.
    const submitKind = kindFromCard(
      values.card_type,
      values.frame_style?.template,
    );
    // (lib/creator/structured-rules.ts — the same answer on a new card, a
    // remix and an edit: once every row is removed the hidden textarea's
    // copy of them is NOT what saves.)
    const {
      rulesText: rulesTextOut,
      faceContent: faceContentPayload,
      keepsStored: keepsStoredFaceContent,
    } = submittedRulesOf(rowsKindOf(submitKind, values.card_type), values, submittedRulesOptionsFor(values));

    // Design watermark: the form's flat shape → the discriminated union
    // (null = none / clear).
    const watermarkOpacityPayload =
      values.watermark.opacity != null
        ? { opacity: values.watermark.opacity }
        : {};
    const watermarkPayload =
      values.watermark.kind === "mana"
        ? {
            kind: "mana" as const,
            key: values.watermark.key as "w" | "u" | "b" | "r" | "g" | "c",
            size: values.watermark.size,
            ...watermarkOpacityPayload,
          }
        : values.watermark.kind === "preset"
          ? {
              kind: "preset" as const,
              key: values.watermark.key,
              size: values.watermark.size,
              ...watermarkOpacityPayload,
            }
          : values.watermark.kind === "custom" && values.watermark.url
            ? {
                kind: "custom" as const,
                url: values.watermark.url,
                size: values.watermark.size,
                ...watermarkOpacityPayload,
              }
            : null;

    // Stats only ship for the type that prints them — a planeswalker turned
    // creature used to keep its loyalty in the row (and a battle its
    // defense). P/T already had this rule; loyalty/defense now match it.
    const submitSubtypes = parseSubtypes(values.subtypes_text);
    const submitCardType = (values.card_type || null) as CardType | null;
    const printsPT = showsPowerToughness(
      submitCardType,
      submitSubtypes,
      values.supertype,
    );
    // A NEW token is common whatever an import or the AI said: the token
    // kind hides the rarity chips (TODO 3b.15, owner 2026-09-29). So is a
    // REMIX of a token (owner 2026-09-29): it saves a new card, and its
    // parent's rarity can't be seen or changed there. A stored token keeps
    // its rarity (edits never send a hidden change).
    const tokenRarity = kindHidesRarity(submitKind) && !isEdit;
    // An optional text its field holds EMPTY: a new card leaves it out; an
    // edit says null, which clears the stored column — left out, the update
    // action keeps the old text and the emptied field came back on reload.
    const emptied = isEdit ? null : undefined;

    // No `slug`: a NEW card's slug is derived server-side from the title it
    // is saved with (so a remix lives at ITS name, not the original's), and
    // an edit never rewrites the slug (links stay stable).
    // The nickname (TODO 6.3): a new card (a remix too) sends one only when
    // it has one; an edit only when the field differs from what the row
    // holds (nicknameBaseline) — null when emptied, which clears it. A card
    // without one never carries the key.
    const nicknameOut = (values.nickname ?? "").trim();
    const nicknamePayload: { nickname?: string | null } = isEdit
      ? nicknameOut === nicknameBaseline.text
        ? {}
        : { nickname: nicknameOut || null }
      : nicknameOut
        ? { nickname: nicknameOut }
        : {};
    // Italic text's display twins (migration 0219, lib/creator/
    // markup-fields.ts): a new card (a remix too) sends each only when it
    // has one, an edit only when it differs from what the row holds
    // (titleMarkupBaseline / printedSubtypesBaseline; null takes it off).
    // An edit's subtypes are locked, their STYLING is not (TODO 6.31
    // follow-up): the twin of the same words, which the server takes only
    // as the stars of the stored subtypes. A card without italic words
    // never carries either key.
    const titleMarkupNow = titleMarkupOut(values.title, values.title_markup);
    const titleMarkupPayload: { title_markup?: string | null } = isEdit
      ? titleMarkupNow === titleMarkupBaseline.text
        ? {}
        : { title_markup: titleMarkupNow }
      : titleMarkupNow
        ? { title_markup: titleMarkupNow }
        : {};
    const printedSubtypesNow = printedSubtypesOut(values.subtypes_markup, submitSubtypes);
    const printedSubtypesPayload: { printed_subtypes?: string | null } = isEdit
      ? printedSubtypesNow === printedSubtypesBaseline.text
        ? {}
        : { printed_subtypes: printedSubtypesNow }
      : printedSubtypesNow
        ? { printed_subtypes: printedSubtypesNow }
        : {};
    const payload = {
      title: values.title.trim(),
      ...nicknamePayload,
      ...titleMarkupPayload,
      ...printedSubtypesPayload,
      game_system_id: values.game_system_id,
      cost: values.cost.trim() || emptied,
      color_identity: values.color_identity,
      supertype: values.supertype.trim() || undefined,
      // The Types field as typed, or null for a field never edited (TODO
      // 3b.16): the server stores it only when it differs from the line the
      // card builds from its supertype and card type.
      printed_types: typeof values.printed_types === "string" ? values.printed_types.trim() : null,
      card_type: values.card_type || undefined,
      subtypes: submitSubtypes,
      tags: parseTags(values.tags_text),
      rarity: tokenRarity ? "common" : values.rarity || undefined,
      rules_text: rulesTextOut || emptied,
      // (`keepsStored`: an untouched walker / saga whose rows cannot be
      // written as face_content — the column is not sent and the server
      // leaves it alone.)
      // Not once a save of this session has gone out for the card as it
      // opened: until its refresh lands, "untouched" is read against values
      // the row may no longer hold (a row edited, saved, put back and saved
      // again in that window — the first save's rows stayed, and drew). The
      // opened card's own value is then SENT, never left to the row.
      ...(keepsStoredFaceContent && savedUnderKey !== resetKey
        ? {}
        : { face_content: faceContentPayload }),
      watermark: watermarkPayload,
      flavor_text: values.flavor_text.trim() || emptied,
      // The 1/1 default only belongs on P/T types — an instant or sorcery
      // never carries the creature stats it started the form with. (A stat
      // the type doesn't print is never sent: an edit leaves it as stored.)
      power: printsPT ? values.power.trim() || emptied : undefined,
      toughness: printsPT ? values.toughness.trim() || emptied : undefined,
      loyalty: showsLoyalty(submitCardType)
        ? values.loyalty.trim() || emptied
        : undefined,
      defense: showsDefense(submitCardType)
        ? values.defense.trim() || emptied
        : undefined,
      artist_credit: values.artist_credit.trim() || emptied,
      art_url: values.art_url.trim() || emptied,
      art_position: values.art_position,
      frame_style: values.frame_style,
      // Same no-art rule for the visibility dropdown (covers the "create
      // back face" save path, where intent doesn't force a visibility).
      visibility: finalVisibility,
      // (Left out — not null — for an untouched back an edit keeps as
      // stored, TODO 3b.29.)
      ...(backFacePayload === undefined ? {} : { back_face: backFacePayload }),
      // Empty → null so an intentional clear (e.g. generating an AI card
      // over an imported one) actually REMOVES the stored provenance on
      // update; undefined would silently keep the old link. Cards whose
      // provenance should persist hydrate the field non-empty on load.
      source_scryfall_id: values.source_scryfall_id.trim() || null,
      // A NEW card started from an import this session says whether it
      // still prints what the import gave it (TODO DK2.5): the key is
      // absent otherwise, so every other save is unchanged.
      ...(mode === "create" ? importUnchangedPayload(importBaseline, values) : {}),
      // Set-symbol fields (Set icon step). Empty → null clears back to the
      // default PipGlyph mark.
      set_icon_url: values.set_icon_url.trim() || null,
      set_icon_code: values.set_icon_code.trim() || null,
      // The collector fields (TODO 4.9a): empty → null clears; the set
      // code stores upper-case; the language always travels (the column is
      // NOT NULL, English by default).
      set_code: values.set_code.trim().toUpperCase() || null,
      collector_number: values.collector_number.trim() || null,
      lang: values.lang || DEFAULT_CARD_LANG,
      // Create-flow convenience: a UUID drops the saved card into that deck
      // (custom-only mainboard entry). Ignored by updates.
      deck_id: values.deck_id || null,
      // Remix: the new card links back to the original it started from.
      parent_card_id: isRemix && card ? card.id : undefined,
      // Subscriber footer mark for this card. The action ignores it for
      // free accounts. Three stored values (migration 0090): NULL = "use my
      // profile default" (resolved at download time), "" = explicitly none,
      // a text = this card's own. The field SHOWS the default on a NULL row,
      // so an edit sends it only when the maker changed what the field
      // opened with — resent, it froze every NULL to "" or to the default's
      // text of that day on a save that only retitled the card. Emptying
      // the field is the explicit "" ("Leave it blank for no footer mark").
      // A new card and a remix always send it.
      // ("Opened with" = footerBaseline: it follows a save of this session.)
      ...(isEdit && values.footer_text.trim() === footerBaseline.text
        ? {}
        : { footer_text: values.footer_text.trim() }),
      // An admin's frame preview (TODO 2.3) — honoured for admins only.
      // Edits never send it (not a revisable key); a flagged card stays
      // private on the server.
      ...(previewSaveNow && !isEdit ? { frame_preview: true } : {}),
      // An edit's anatomy switches (the legendary crown, the two-colour
      // frame — TODO 4.6.0): only what changed, merged over the stored
      // frame_style by the action. A create or remix sends them inside
      // frame_style.
      ...(isEdit && card ? { frame_anatomy: frameAnatomyPatchFor(card, values) } : {}),
    };

    // The parts AI wrote that this save still holds as written (TODO CP1):
    // a claim the server checks against its receipts. Absent otherwise, so
    // every other save's payload is what it was.
    const aiClaims = aiFieldClaims(aiOrigins.parts, payload);
    if (aiClaims.length > 0) Object.assign(payload, { ai_fields: aiClaims });

    startTransition(async () => {
      const applyFieldErrors = (
        fieldErrors: Record<string, string | undefined> | undefined,
      ): string | null => {
        if (!fieldErrors) return null;
        const rendered = buildFieldToStep(steps);
        let firstErrorField: string | null = null;
        const unrendered: string[] = [];
        for (const [key, message] of Object.entries(fieldErrors)) {
          if (!message) continue;
          // A payload key the form holds under another name: the
          // subtypes' styled twin is the Subtypes field's.
          const name = SERVER_FIELD_ALIASES[key] ?? key;
          const root = name.split(".")[0] as keyof FormValues;
          if (rendered.has(root)) {
            setError(name as keyof FormValues, { message });
            if (!firstErrorField) firstErrorField = name;
          } else {
            // No panel shows this key (face_content, …) — a setError here
            // would vanish. Hand it back for the toast instead.
            unrendered.push(message);
          }
        }
        // Jump to the step owning the first errored field (falls back to the
        // last step if that step isn't currently visible).
        if (firstErrorField) showField(firstErrorField);
        return unrendered.length > 0 ? unrendered.join(" ") : null;
      };

      const handleUpgradeOrError = (failure: {
        formError?: string;
        fieldErrors?: Record<string, string | undefined>;
        code?: string;
        reason?: "capacity" | "premium_frame";
      }) => {
        const unrendered = applyFieldErrors(failure.fieldErrors);
        if (failure.code === "UPGRADE_REQUIRED") {
          upgrade.open(
            failure.reason === "premium_frame" || failure.fieldErrors?.frame_style
              ? "premium_frame"
              : "capacity",
          );
          options.onFailure?.("This save needs an upgrade — it wasn't saved.");
          return;
        }
        const message = failure.formError ?? unrendered;
        if (message) {
          setServerError(message);
          toast.error(message);
        }
        options.onFailure?.(
          message ??
            firstErrorMessage(failure.fieldErrors) ??
            "The card couldn't be saved.",
        );
      };

      // A save REQUEST that throws (offline, a 5xx, a stale action id after a
      // deploy) must never escape this transition: React hands it to the
      // error boundary, which unmounts the editor and the unsaved card with
      // it — there is no local draft to come back to (TODO 3b.1).
      const failRequest = (error: unknown) => {
        console.error("[creator] save request failed", error);
        setServerError(SAVE_REQUEST_FAILED);
        toast.error(SAVE_REQUEST_FAILED);
        options.onFailure?.(SAVE_REQUEST_FAILED);
      };

      if (mode === "create" || isRemix) {
        let result: Awaited<ReturnType<typeof createCardAction>>;
        try {
          // (A card a guest built carries the funnel's `guestDraft` — TODO
          // HM3; the payload is the same.)
          result = guestDraftControls.restored
            ? await createCardAction(payload, { guestDraft: true })
            : await createCardAction(payload);
        } catch (error) {
          failRequest(error);
          return;
        }
        if (!result.ok) {
          handleUpgradeOrError(result);
          return;
        }
        // Saved: a guest's card no longer waits in the browser.
        if (mode === "create" && guestDraftControls.restored) void guestDraftControls.clear();
        // Kept private for the strong language in its text — by this form
        // (the note on the Publish step) or by the server: ONE toast says so.
        const languageNotice = result.forcedPrivate?.fields ?? (languageFields.length > 0 ? languageFields : null);
        const savedVisibility = result.forcedPrivate ? "private" : finalVisibility;
        toast.success(
          previewSaveNow
            ? `Saved “${payload.title}” as a frame preview (private).`
            : languageNotice
              ? strongLanguageSavedMessage(payload.title, languageNotice)
              : savedVisibility === "public"
                ? `Published “${payload.title}”`
                : savedVisibility === "private"
                  ? `Saved “${payload.title}” as a draft`
                  : `Saved “${payload.title}”`,
        );
        // The card is saved, but the deck the box named didn't take it (a
        // deck at its 500 entries used to say nothing — TODO DK9.3).
        if (result.deckEntryError) {
          toast.error(`Not added to the deck: ${result.deckEntryError}`);
        }
        // A remix of another maker's card brought their symbols into the
        // maker's set, or used the maker's own where a code clashed (new pips
        // PR 5) — one toast says which.
        const symbolsNotice = remixSymbolsMessage(result.remixSymbols);
        if (symbolsNotice) toast.info(symbolsNotice);
        // Every create leaves this page: stop guarding and take the Back
        // sentinel off first, so Back from the saved card doesn't land on a
        // blank /create (TODO 3b.7).
        await guard.release();

        // A deck entry's proxy (/create?deckCard=) is linked on EVERY save
        // — the leave dialog's "Save as draft" included, which used to skip
        // the link — and only then does the flow continue. The card IS
        // saved at this point: a failed link request says so and still
        // moves on.
        let linkedHome: string | null = null;
        if (deckRemix) {
          // Back to the deck dashboard so the progress ring ticks up.
          let linkResult: Awaited<ReturnType<typeof linkDeckCardAction>> | null =
            null;
          try {
            linkResult = await linkDeckCardAction(
              deckRemix.deckCardId,
              result.cardId,
              { surface: "creator" },
            );
          } catch (error) {
            console.error("[creator] deck link request failed", error);
          }
          if (!linkResult?.ok) {
            toast.error(
              linkResult?.error ?? "Saved, but couldn't link it into the deck.",
            );
          } else {
            toast.success(`Linked into “${deckRemix.deckTitle}”.`);
          }
          linkedHome = returnTo ?? `/deck/${deckRemix.deckSlug}`;
        }
        // One real card customized from the Collection page: the row
        // records the new card (migration 0186). The card IS saved; a
        // record that didn't land is only logged.
        if (printingPrefill?.collectionRowId) {
          try {
            await recordCollectionCustomizedAction(printingPrefill.collectionRowId, result.cardId);
          } catch (error) {
            console.error("[creator] collection record failed", error);
          }
        }

        if (options.afterSave) {
          options.afterSave();
          return;
        }
        if (linkedHome) {
          router.replace(linkedHome);
          router.refresh();
          return;
        }

        if (intent === "save" && savedVisibility === "public") {
          // A published card's moment of glory: offer the share while the
          // pride is fresh, then land on its public page when the dialog
          // closes. (Without a username we can't build the canonical share
          // URL, so fall back to the plain redirect.)
          if (ownerUsername) {
            promptPostSaveShare({
              title: payload.title,
              cardId: result.cardId,
              cardPath: buildCardPath({ slug: result.slug, owner: { username: ownerUsername } }),
              replace: true,
            });
            return;
          }
          // No username yet → the id-based redirector resolves the page.
          router.replace(`/go/card/${result.cardId}`);
          return;
        }
        // Draft saves stay in the editor, on the same step — an admin's
        // frame preview keeps its preview mode across the hop.
        router.replace(
          withPreviewFramesParam(
            `/card/${result.slug}/edit?step=${activeStep?.key ?? "publish"}`,
            framePreview?.param,
          ),
        );
        router.refresh();
        return;
      }

      // edit
      if (!card?.id) {
        setServerError("Cannot find this card to update.");
        options.onFailure?.("Cannot find this card to update.");
        return;
      }
      // An edit only ever carries the revisable fields — the locked
      // structure never leaves the client (lib/creator/revise.ts).
      let result: Awaited<ReturnType<typeof updateCardAction>>;
      try {
        result = await updateCardAction(card.id, pickRevisablePayload(payload));
      } catch (error) {
        failRequest(error);
        return;
      }
      if (!result.ok) {
        handleUpgradeOrError(result);
        return;
      }
      // Kept private for the strong language in its text (the Publish
      // step's note, or the server): ONE toast says so.
      const editLanguageNotice = result.forcedPrivate?.fields ?? (languageFields.length > 0 ? languageFields : null);
      const editSavedVisibility =
        result.forcedPrivate || result.moderationLocked
          ? "private"
          : result.exactCopyUnlisted
            ? "unlisted"
            : finalVisibility;
      // …and for the moderation lock (0156), when the maker asked for more.
      const editLockNotice = result.moderationLocked === true || (moderationLocked && chosenVisibility !== "private");
      toast.success(
        editLockNotice
          ? moderationLockedSavedMessage(payload.title)
          : editLanguageNotice
            ? strongLanguageSavedMessage(payload.title, editLanguageNotice)
            : result.exactCopyUnlisted
              ? EXACT_COPY_UNLISTED_MESSAGE
              : "Changes saved.",
      );
      // A card that crossed the dungeon line while decks of the maker's own
      // held it: the database moved those entries (0221) — said, never
      // silent.
      const dungeonMovesNotice = result.dungeonDeckMoves ? dungeonDeckMovesMessage(result.dungeonDeckMoves) : null;
      if (dungeonMovesNotice) toast.info(dungeonMovesNotice);
      // The row's footer is now what this save sent (see the payload).
      if (typeof payload.footer_text === "string") setFooterBaseline({ key: resetKey, text: payload.footer_text });
      // …and its nickname (TODO 6.3), when this save sent one.
      if ("nickname" in payload) setNicknameBaseline({ key: resetKey, text: payload.nickname ?? "" });
      if ("title_markup" in payload) setTitleMarkupBaseline({ key: resetKey, text: payload.title_markup ?? null });
      if ("printed_subtypes" in payload) setPrintedSubtypesBaseline({ key: resetKey, text: payload.printed_subtypes ?? null });
      // …and its rows may no longer be the rows the card opened with (the
      // payload's face_content, above).
      setSavedUnderKey(resetKey);
      // …and its back face, when this save sent one (see backSentUnderKey).
      if ("back_face" in payload) setBackSentUnderKey(resetKey);
      // The saved values become the baseline, keeping the on-screen values;
      // the keyed reset swaps in server truth when the refresh lands. Mark
      // clean only if nothing was typed while the request was in flight —
      // those keystrokes weren't sent, so they stay dirty and guarded, and
      // the keyed reset keeps them (TODO 3b.6).
      const typedDuringSave = !sameFormState(getValues(), values);
      // A saga row this save wrote from its NUMBERS (an order-only marker
      // whose numbers were changed, a number picked on "XI —") no longer
      // holds the marker it opened with: the row forgets it now, as the
      // refresh will. Kept until then, the numbers put back inside that
      // window wrote the opened marker again — "XI —" back on a row just
      // saved as "II —", with no question — where the same clicks after the
      // refresh are asked for a number.
      const savedRows = values.saga_chapters.map((row) =>
        row.marker && !keepsStoredMarker(row) ? { ...row, marker: undefined } : row,
      );
      const forgetsMarker = savedRows.some((row, i) => row !== values.saga_chapters[i]);
      if (forgetsMarker) {
        savedRows.forEach((row, i) => {
          // (Only a row still where it was: one moved or removed while the
          // request was in flight keeps what it carries.)
          const now = getValues(`saga_chapters.${i}`);
          if (row !== values.saga_chapters[i] && now?.marker === values.saga_chapters[i]?.marker) {
            setValue(`saga_chapters.${i}.marker`, undefined);
          }
        });
      }
      reset(forgetsMarker ? { ...values, saga_chapters: savedRows } : values, {
        keepValues: true,
        keepDirty: typedDuringSave,
      });
      // Stop guarding and take the Back sentinel off (TODO 3b.7: Back had
      // to be pressed twice after a save) — unless we stay in the editor
      // with unsent keystrokes, which keep their guard.
      // Opened from a deck (TODO DK5.5): back to it — unless keystrokes
      // made during the save are still unsent.
      const returning = Boolean(returnTo) && !typedDuringSave;
      const staysInEditor =
        !options.afterSave &&
        !returning &&
        !(intent === "save" && editSavedVisibility === "public");
      if (!(typedDuringSave && staysInEditor)) await guard.release();
      if (options.afterSave) {
        options.afterSave();
        return;
      }
      if (returning && returnTo) {
        router.push(returnTo);
        return;
      }
      if (intent === "save" && editSavedVisibility === "public") {
        // Only a FIRST publish (private draft → public) earns the share
        // prompt — re-saving an already-public card goes straight to the
        // page, no nagging.
        if (ownerUsername && card.visibility === "private") {
          promptPostSaveShare({
            title: payload.title,
            cardId: card.id,
            cardPath: buildCardPath({ slug: result.slug, owner: { username: ownerUsername } }),
            replace: false,
          });
          return;
        }
        router.push(
          ownerUsername
            ? `/card/${ownerUsername}/${result.slug}`
            : `/go/card/${card.id}`,
        );
        return;
      }
      // If the slug changed, follow it.
      if (result.slug !== card.slug) {
        router.replace(`/card/${result.slug}/edit`);
      }
      router.refresh();
    });
  };

  const cardTypeForPreview =
    watched.card_type === "" ? null : (watched.card_type as CardType);
  // A new token (or a token's remix) previews as it saves: common (TODO
  // 3b.15; see onSubmit).
  const rarityForPreview =
    kindHidesRarity(kind) && !isEdit
      ? "common"
      : watched.rarity === ""
        ? null
        : (watched.rarity as Rarity);

  // What a walker / saga will SAVE is what the preview draws — the rows AND
  // the rules text, one answer (lib/creator/structured-rules.ts): with every
  // row removed, not the hidden textarea's copy of them; and where an
  // untouched saga stays plain text (a chapter its rows cannot number), the
  // text the renderer parses, as the bake of the saved row does — the rows
  // alone drew the card without that chapter.
  const liveRules =
    rowsKind === "planeswalker" || kind === "saga"
      ? submittedRulesOf(rowsKind, watched, {
          opened: isEdit ? openedForFrame(defaults, card, watched.frame_style?.template) : null,
          storedFaceContent: isEdit ? (card?.face_content ?? null) : null,
          // (The saga creature's box, TODO 4.5d — as the save writes it.)
          sagaCreatureFrame: isSagaCreatureDress(normalizeFrameTemplate(watched.frame_style?.template)),
        })
      : null;
  // …and a station card stored WITH rows (TODO 4.27a; no editor shows them
  // yet) previews the rows a save keeps — as the bake draws the saved row —
  // until its text is edited (lib/creator/structured-rules.ts keptStationRows).
  // From PR 2 the tier editor owns them on a station frame: the rows a save
  // would write — the stored ones while nothing was touched, the editor's
  // with the maker's P/T tier after.
  const onStationFrame = isStationFrame(watched.frame_style?.template);
  const storedStationRows = isEdit && card?.face_content?.station ? card.face_content : null;
  const liveFaceContent: FaceContent | null =
    liveRules?.faceContent ??
    (onStationFrame || storedStationRows
      ? keptStationRows(kind, watched, {
          opened: isEdit ? defaults : null,
          storedFaceContent: isEdit ? (card?.face_content ?? null) : null,
          stationFrame: onStationFrame,
          stationShowsPt: showsPowerToughness((watched.card_type || null) as CardType | null, parseSubtypes(watched.subtypes_text ?? ""), watched.supertype),
          ...(isEdit ? { storedRulesText: card?.rules_text ?? null } : {}),
        })
      : null);
  // A walker whose loyalty badges run into each other on the frame it wears
  // (lib/creator/walker-crowding.ts — read from the layout of the rows the
  // card draws, never a count): the row editor says the card will be
  // crowded. A note, nothing more.
  // (The rows by value — the live rows are a new object every render, and
  // a long walker's layout takes a few ms: the editor memoises on the key.)
  const walkerRowsKey =
    rowsKind === "planeswalker" ? JSON.stringify(resolveLoyaltyRows(liveFaceContent, liveRules?.rulesText ?? "")) : "";

  // An EDIT's frame follows its text through the SERVER's function (owner
  // decision 2026-11-22, lib/creator/edit-frame-follow.ts): the token's box
  // and height, the borderless walker's tall box — judged from the stored
  // card to the card as this save would store it (the row the payload
  // leaves: its rules text and rows as submittedRulesOf writes them, its
  // flavour trimmed, a P/T only where the type prints one), with the REAL
  // verified set the server reads (publishedFrameKeys — never an admin's
  // `?previewFrames=` pickable set: the server moves a frame only onto a
  // verified combo). The preview shows what the save stores: a stored frame
  // that disagrees with its stored text stays, an unverified move stays (and
  // says so, once), an admin's frame preview never moves. The edit's
  // payload is main's: the server decides again.
  const publishedFrameSet = useMemo(() => new Set(publishedFrameKeys), [publishedFrameKeys]);
  const editPrintsPt = showsPowerToughness(
    (watched.card_type || null) as CardType | null,
    parseSubtypes(watched.subtypes_text),
    watched.supertype,
  );
  const editTwoColor = watched.frame_style?.twoColor === true;
  const editFollowNext = useStableValue(
    isEdit && card
      ? {
          card_type: card.card_type,
          supertype: card.supertype,
          subtypes: card.subtypes,
          title: watched.title.trim(),
          rules_text: (liveRules ? liveRules.rulesText : watched.rules_text.trim()) || null,
          flavor_text: watched.flavor_text.trim() || null,
          power: editPrintsPt ? watched.power.trim() || null : card.power,
          toughness: editPrintsPt ? watched.toughness.trim() || null : card.toughness,
          face_content: liveRules ? liveRules.faceContent : (card.face_content ?? null),
        }
      : null,
  );
  const editFollow = useMemo(
    () =>
      editFollowNext && card
        ? editFrameFollow({
            storedTemplate: (card.frame_style as { template?: string } | null)?.template,
            stored: card,
            next: editFollowNext,
            colorIdentity: card.color_identity,
            verifiedKeys: publishedFrameSet,
            framePreview: card.frame_preview === true,
            // (The two-colour switch as the edit leaves it, as the save reads
            // it: a walker on m15pw's pair dress keeps it.)
            twoColor: editTwoColor,
          })
        : null,
    [editFollowNext, card, publishedFrameSet, editTwoColor],
  );
  const lastEditUnverifiedRef = useRef<FrameTemplate | null>(null);
  useEffect(() => {
    if (!editFollow || !card) return;
    if (normalizeFrameTemplate(getValues("frame_style.template")) !== editFollow.template) {
      setValue("frame_style.template", editFollow.template, { shouldDirty: true });
    }
    // The frame the text asked for isn't verified in the colour: said once
    // when the text first asks for it (as the new card's follow says it).
    const unverified = editFollow.unverified ?? null;
    if (unverified && unverified !== lastEditUnverifiedRef.current) {
      const colorKey = pickFrameColorKey(card.color_identity ?? []);
      toast.info(
        `${describeFrame(unverified)} isn't verified in ${colorWord(colorKey)} yet — keeping ${describeFrame(editFollow.template)}.`,
      );
    }
    lastEditUnverifiedRef.current = unverified;
  }, [editFollow, card, getValues, setValue]);
  // The saga rows a blocked save left a message on (their chapter numbers):
  // listed above Save as links to them, like everything else Save still
  // needs.
  const sagaBlockedRows = kind === "saga" ? sagaNumeralsErrorRows(errors) : [];

  // Shared live-preview props for the desktop sticky aside + the mobile inline
  // preview, so they never drift. `previewFace` is state (see the sync effect
  // above); `flipOnClick` makes the card itself a flip target with a hover hint.
  // Kept by identity while they hold the same data (TODO 3b.9): a keystroke
  // in a field the card doesn't draw re-renders the form, not the preview.
  const previewProps = useStableValue({
    staticInEditor: true,
    // A guest's pictures, held by this page (TODO HM3) — the key only while
    // there are some.
    ...(guestDraftControls.localPictureUrls.length > 0
      ? { localPictureUrls: guestDraftControls.localPictureUrls }
      : {}),
    pipOverrides,
    profileOverrides,
    title: watched.title,
    // Italic text's display twins (migration 0219) — the keys only while the
    // form holds live ones: what the save stores.
    ...(titleMarkupOut(watched.title, watched.title_markup) ? { titleMarkup: titleMarkupOut(watched.title, watched.title_markup) } : {}),
    ...(printedSubtypesOut(watched.subtypes_markup, parseSubtypes(watched.subtypes_text))
      ? { printedSubtypes: printedSubtypesOut(watched.subtypes_markup, parseSubtypes(watched.subtypes_text)) }
      : {}),
    // The nickname (TODO 6.3) — the key only while the field holds one.
    ...(watched.nickname?.trim() ? { nickname: watched.nickname } : {}),
    cost: watched.cost,
    cardType: cardTypeForPreview,
    supertype: watched.supertype || null,
    printedTypes: watched.printed_types,
    subtypes: parseSubtypes(watched.subtypes_text),
    rarity: rarityForPreview,
    colorIdentity: watched.color_identity,
    rulesText: liveRules ? liveRules.rulesText : watched.rules_text,
    flavorText: watched.flavor_text,
    // The P/T the card will SAVE with: only while its inputs show (a token
    // with the Creature toggle off keeps the new card's 1/1 in the form, and
    // the renderers print any P/T on a token with no type word — the stored
    // tokens from before TODO 3b.15).
    power: statVis.pt ? watched.power : "",
    toughness: statVis.pt ? watched.toughness : "",
    loyalty: watched.loyalty,
    defense: watched.defense,
    artistCredit: watched.artist_credit,
    artUrl: watched.art_url || null,
    artPosition: watched.art_position,
    // What the save keeps: never a crown the card's own template drops
    // (a modal land front with a legendary back — TODO 3b.17).
    frameStyle: previewFrameStyleOf(watched.frame_style),
    // Live set-symbol preview (the Set icon step edits these directly).
    setIconUrl: watched.set_icon_url || null,
    // The collector fields (TODO 4.9a) travel to the preview as the bake's
    // row does (rowToPreviewData); nothing draws them until 4.9b.
    setCode: watched.set_code || null,
    collectorNumber: watched.collector_number || null,
    lang: watched.lang || null,
    // Subscribers preview their DOWNLOADS (owner decision 2026-09-17): no
    // pipglyph.com mark, their own footer mark if set. Free accounts see
    // the public look. The bake/gallery always keep the mark either way.
    brandMark: !isPaid && isBillingEnabled(),
    footerWatermark: isPaid ? watched.footer_text.trim() || null : null,
    setIconCode: watched.set_icon_code || null,
    faceContent: liveFaceContent,
    watermark:
      watched.watermark && watched.watermark.kind !== ""
        ? watched.watermark.kind === "custom"
          ? watched.watermark.url
            ? {
                kind: "custom" as const,
                url: watched.watermark.url,
                size: watched.watermark.size,
                opacity: watched.watermark.opacity ?? undefined,
              }
            : null
          : ({
              kind: watched.watermark.kind,
              key: watched.watermark.key,
              size: watched.watermark.size,
              opacity: watched.watermark.opacity ?? undefined,
            } as CardWatermark)
        : null,
    backFace: watched.has_back_face
      ? {
          title: watched.back_face.title,
          // The back's own nickname (TODO 6.3b) — only a back with one
          // carries the key; drawn only on a body that declares the plate
          // (backPreviewData).
          ...(dfcLayout && watched.back_face.nickname?.trim() ? { nickname: watched.back_face.nickname } : {}),
          cost: watched.back_face.cost || undefined,
          card_type:
            watched.back_face.card_type === ""
              ? undefined
              : (watched.back_face.card_type as CardType),
          supertype: watched.back_face.supertype || undefined,
          ...(typeof watched.back_face.printed_types === "string"
            ? { printed_types: watched.back_face.printed_types }
            : {}),
          subtypes: parseSubtypes(watched.back_face.subtypes_text),
          ...(titleMarkupOut(watched.back_face.title, watched.back_face.title_markup)
            ? { title_markup: titleMarkupOut(watched.back_face.title, watched.back_face.title_markup) as string }
            : {}),
          ...(printedSubtypesOut(watched.back_face.subtypes_markup, parseSubtypes(watched.back_face.subtypes_text))
            ? { printed_subtypes: printedSubtypesOut(watched.back_face.subtypes_markup, parseSubtypes(watched.back_face.subtypes_text)) as string }
            : {}),
          rules_text: watched.back_face.rules_text || undefined,
          flavor_text: watched.back_face.flavor_text || undefined,
          power: watched.back_face.power || undefined,
          toughness: watched.back_face.toughness || undefined,
          loyalty: watched.back_face.loyalty || undefined,
          defense: watched.back_face.defense || undefined,
          artist_credit: watched.back_face.artist_credit || undefined,
          art_url: watched.back_face.art_url || undefined,
          art_position: watched.back_face.art_position,
          // The second part's own colour (TODO 4.26) — what the save
          // stores (a DFC back's colour is set below).
          ...(drawsPartColor(watched.frame_style?.template) && watched.back_face.color_identity.length > 0
            ? { color_identity: watched.back_face.color_identity }
            : {}),
          // A double-faced card's back draws on its own BODY and colour
          // (TODO 5.2; components/cards/card-preview.tsx → backPreviewData):
          // the body the back's type and the family derive, the colour its
          // own or the front's — exactly what the save stores.
          ...((dfcBackBody ?? tokenBackBody)
            ? {
                frame_style: { template: (dfcBackBody ?? tokenBackBody)! },
                color_identity:
                  watched.back_face.color_identity.length > 0
                    ? watched.back_face.color_identity
                    : watched.color_identity,
              }
            : {}),
        }
      : null,
    face: previewFace,
    onFaceChange: setPreviewFace,
    flipOnClick: true,
  });
  // Which of the two live previews shows (TODO 3b.9): the aside from lg up,
  // the inline one below — null until the window is known (both mount).
  const asideWide = useMediaQuery(CREATOR_ASIDE_QUERY);
  // A focused field never sits under the sticky Save bar or the Face switch
  // (TODO 3b.28, WCAG 2.2 "Focus Not Obscured"): the page's scroll padding
  // follows their measured heights while the creator is mounted.
  const [saveBarEl, setSaveBarEl] = useState<HTMLDivElement | null>(null);
  const [faceSwitchEl, setFaceSwitchEl] = useState<HTMLDivElement | null>(null);
  useCreatorScrollPadding(saveBarEl, faceSwitchEl);
  // ---- Face tabs: the switch and the two-face preview (TODO 5.14) ----
  // Part 2 — ONE picture, two parts: where each part sits on it (the
  // profile's own rects, the frame-compare overrides included) and whether
  // the second part has a picture of its own. Read only for the creator's
  // outline and the tab's words; never by a renderer.
  const partProfile = partTabs
    ? resolveFrameProfile(normalizeFrameTemplate(watched.frame_style?.template), profileOverrides)
    : null;
  const partRects = partProfile ? partOutlineRects(partProfile) : null;
  const partOwnArt = partProfile ? secondPartHasOwnArt(partProfile) : false;
  /** The ring on the part being edited — a sibling of the preview inside
   *  its `relative` box, never part of the card. */
  const partOutline =
    partTabs && partRects && watched.has_back_face ? <PartOutline rects={partRects} face={editFace} /> : null;
  const partEditingLabel =
    partTabs && partRects && faceWords && watched.has_back_face ? (
      <PartEditingLabel label={editFace === "back" ? faceWords.second : faceWords.first} />
    ) : null;
  const facePanelId = useId();
  const switchFace = (next: CardFaceId) => setPreviewFace(next);
  /** What the line under the switch says on this step. */
  const faceSwitchNote = !faceWords
    ? undefined
    : !faceTabs
      ? // A battle whose back is not a face of its own (TODO 5.5): why.
        `${faceWords.unavailableNote}.`
      : partTabs
        ? // One picture, two parts (part 2): the card type, the frame and
          // the colour are the card's — nothing on the Card step is a part's.
          stepKey === "identity" || stepKey === "text"
          ? `Every step shows the same fields, in the same order, for whichever part is selected — it is outlined on the preview. Rarity, set symbol and the collector line are shared by ${faceWords.both}.`
          : `Everything on this step is shared by ${faceWords.both}. The switch still chooses which part the preview outlines.`
      : stepKey === "card"
        ? "The type and the colour below are the selected face's. The card type, the frame and its variations are shared by both faces."
        : stepKey === "identity" || stepKey === "text"
          ? "Every step shows the same fields, in the same order, for whichever face is selected. Rarity, set symbol and the collector line are shared by both faces."
          : "Everything on this step is shared by both faces. The switch still chooses which face the preview shows.";
  const faceNoteId = `${facePanelId}-note`;
  const faceSwitch = faceWords ? (
    <>
    <FaceSwitch
      words={faceWords}
      value={editFace}
      onChange={switchFace}
      panelId={facePanelId}
      noteId={faceSwitchNote ? faceNoteId : undefined}
      // In view while the step scrolls, under the site header.
      className="sticky top-[4.25rem] z-20"
      rootRef={setFaceSwitchEl}
      front={{
        name: watched.title,
        status: faceTabs ? faceStatusOf({ title: watched.title, art_url: watched.art_url }) : null,
        // (A battle is a wide card with no back yet: no pictures.)
        thumb: faceTabs ? <FaceThumb artUrl={watched.art_url || null} /> : undefined,
      }}
      back={{
        name: watched.back_face.title,
        // A part with no picture of its own (an adventure's spell, a flip
        // card's other side) is never asked for artwork, and its tab shows
        // a plain glyph instead of an art window that would never fill.
        status: faceTabs ? faceStatusOf(watched.back_face, { artwork: !partTabs || partOwnArt }) : null,
        thumb: !faceTabs ? undefined : partTabs && !partOwnArt ? (
          <FaceThumb
            glyph={
              isAdventureFrame || kind === "prepare" || kind === "omen" ? (
                <BookOpen className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <RotateCw className="h-3.5 w-3.5" aria-hidden />
              )
            }
          />
        ) : (
          <FaceThumb artUrl={watched.back_face.art_url || null} />
        ),
      }}
    />
    {faceSwitchNote ? (
      <FaceSwitchNote id={faceNoteId} ref={faceNoteRef}>
        {faceSwitchNote}
      </FaceSwitchNote>
    ) : null}
    </>
  ) : null;

  // The art windows the positioners show (TODO 3b.13): the boxes the two
  // renderers crop each face's art to on the frame, colour and faces the
  // preview above draws — read from the same props, so a frame, colour or
  // back-type change moves the positioner with the preview.
  const artWindows = artPositionerWindows(previewProps);
  // An untouched picture stays on its automatic fit when its face's window
  // changes (TODO 3b.18); a hand-set one is never re-fitted. Each face to
  // ITS window: the front's, and the second half's or the back's.
  useArtAutoFit({
    field: "art_position",
    artWindow: artWindows.front,
    artUrl: watched.art_url,
    natural: artNaturalSize,
    isDirty,
    getValues,
    setValue,
  });
  const otherFaceArtUrl = watched.back_face?.art_url;
  useArtAutoFit({
    field: "back_face.art_position",
    artWindow: artWindows.second ?? artWindows.back,
    artUrl: otherFaceArtUrl,
    natural: useImageNaturalSize(otherFaceArtUrl),
    isDirty,
    getValues,
    setValue,
  });

  // The import settle window's quiet spell (TODO DK2.5): after EVERY commit
  // while it is open, (re)start the timer — the last effect of this
  // component, so the commit's other effects (children's first, then this
  // component's in order: the automatic steps) have already written. An
  // automatic write renders again and restarts it; the cap counts from the
  // import's first commit. Keep it the LAST hook here.
  useEffect(() => {
    if (!importBaselineOpen.current) return;
    const settle = importSettle.current;
    const now = Date.now();
    if (settle.firstCommitAt === null) settle.firstCommitAt = now;
    if (settle.timer !== null) clearTimeout(settle.timer);
    const left = IMPORT_SETTLE_CAP_MS - (now - settle.firstCommitAt);
    if (left <= 0) {
      closeImportBaseline();
      return;
    }
    settle.timer = setTimeout(closeImportBaseline, Math.min(IMPORT_SETTLE_QUIET_MS, left));
  });

  // ---- Render pieces shared by both layouts ----
  // The step panels, the once-mounted dialogs and the action bar are the
  // same in the shipped stepper and in the lab's canvas layout; only the
  // shell around them differs.
  // The busy overlays sit ABOVE everything they cover (owner 2026-10-28:
  // the card's pips, set symbol, P/T plate and collector line — positioned
  // at z 20–50 inside CardPreview — and the form's own positioned pieces
  // drew sharp over the dim). Each covered box is its own stacking context
  // (`isolate`), so the overlay's z-[100] beats every z-index inside it and
  // never climbs over the page around it. Creator chrome only: the card
  // renders as before (no blend mode reads the isolation).
  const fillOverlay = fillPhase ? (
    <div
      data-testid="fill-overlay"
      className="absolute inset-0 z-[100] flex flex-col items-center justify-center gap-2 rounded-[inherit] bg-background/60 backdrop-blur-[1px]"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden />
      <span className="text-xs font-semibold uppercase tracking-wider text-muted">
        {fillPhase === "painting"
          ? "Painting the artwork — this takes about a minute"
          : fillPhase === "painting-back"
            ? "Painting the back face — about a minute more"
            : "Designing your card…"}
      </span>
    </div>
  ) : null;
  const serverErrorBlock = serverError ? (
    <div
      role="alert"
      className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-foreground"
    >
      {serverError}
    </div>
  ) : null;
  // The overlays cover the live preview's card box exactly, so they take its
  // corner (5:7 or 7:5 — a percentage radius on the wrong box is an ellipse).
  const previewLandscape = isLandscapeFrame(watched.frame_style);
  const previewOverlays = (
    <>
      {/* Face tabs, part 2: the ring on the part being edited — over the
          card, under the busy overlays. Creator chrome only. */}
      {partOutline}
      {fillPhase ? (
        <CardGeneratingOverlay
          label={fillPhase === "painting" ? "Painting art…" : fillPhase === "painting-back" ? "Painting the back…" : "Designing…"}
          landscape={previewLandscape}
        />
      ) : null}
      {deckRemixImporting ? (
        <CardGeneratingOverlay label="Importing card…" landscape={previewLandscape} />
      ) : null}
    </>
  );
  const visibilityNote = (
    <p className="text-xs leading-5 text-muted">
      {isPaid ? (
        <>
          This preview shows your downloads: no pipglyph.com mark
          {watched.footer_text.trim()
            ? ` and your footer mark “${watched.footer_text.trim()}”`
            : ""}
          . The public card keeps the pipglyph.com mark.{" "}
        </>
      ) : null}
      {previewSave ? (
        <>
          An admin&apos;s <strong className="text-foreground">frame preview</strong>{" "}
          saves private, whatever the Publish step says, and is listed under
          its frame in Frame verification.
        </>
      ) : isEdit ? (
        <>
          Nothing on the card changes until you click Save. Visibility and
          &ldquo;Save as a draft&rdquo; live on the Publish step.
        </>
      ) : (
        // ONE string (owner 2026-10-28): the bold word read "publicby" —
        // no emphasis, and the space can't be lost at a line break.
        <>{"New cards are public by default — tick “Save as a draft” on the Publish step to keep it private until it's ready."}</>
      )}
    </p>
  );
  // "Add to a deck" (TODO DK9.3): its own box under the live preview, on
  // every step. Never for a guest, nor an admin's frame preview (a test card
  // never joins a deck — the save skips its deck_id too). A dungeon joins
  // with the deck's dungeons (TODO 4.86 PR 5: the database puts it there).
  const deckBox =
    !userId || previewSave || (isEdit && card?.frame_preview === true) ? null : (
      <CreatorDeckBox
        mode={mode}
        cardId={isEdit ? (card?.id ?? null) : null}
        cardTitle={isEdit ? (card?.title ?? null) : null}
        myDecks={myDecks}
        deckRemix={deckRemix}
        publicLanguageFields={() => {
          const values = methods.getValues();
          return creatorLanguageFields(values, "public", languageContextFor(values));
        }}
      />
    );
  const stepPanels = (
    <div
      // (A focused field scrolls clear of the switch, the site header and
      // the Save bar through the page's scroll padding — TODO 3b.28,
      // useCreatorScrollPadding; it replaced a fixed scroll-mt-44 here.)
      className="relative"
      ref={stepPanelsRef}
      // With the switch, the step is the tab's panel — named by the tab.
      {...(faceWords
        ? { role: "tabpanel", id: facePanelId, "aria-labelledby": faceTabId(facePanelId, editFace) }
        : {})}
    >
      {readOnly ? <GuestGate /> : null}
      {guestDraftRole ? (
        // A live region announces what CHANGES in it, so it is here, empty,
        // before the kept card is read back — then the note fills it.
        <div role="status" data-testid="guest-draft-status">
          {guestDraftControls.stale ? <GuestCardStaleNote className="mb-6" /> : null}
          {guestDraftControls.restored && !guestDraftControls.stale ? (
            <GuestDraftRestoredNotice
              signedIn={Boolean(userId)}
              uploads={localPictureWaiting ? guestUploads : "idle"}
              onRetry={guestDraftControls.retryUploads}
              className="mb-6"
            />
          ) : null}
        </div>
      ) : null}
      {mode !== "edit" && !readOnly ? (
        <CapacityNotice capacity={capacity} adding={1} className="mb-6" />
      ) : null}
      {!readOnly ? <GlyphCoverageNotice values={watched} className="mb-6" /> : null}
      {!readOnly ? <UndrawableSymbolNotice values={watched} overrides={pipOverrides} className="mb-6" /> : null}
      {/* The two notices above, said once to a screen reader (TODO 6.7). */}
      {!readOnly ? <GlyphNoticeAnnouncer values={watched} overrides={pipOverrides} /> : null}
      <div
        className={readOnly ? "flex flex-col gap-6 select-none opacity-60" : "flex flex-col gap-6"}
        inert={readOnly || undefined}
      >
            {/* A refused back body, type or colour (the server's gate) is
                said at the top of the Back face tab. */}
            {faceTabs && editFace === "back" ? <BackFaceFrameError /> : null}
            {/* ----- Card setup (step 1 — type, frame & color) ----- */}
            {stepKey === "card" ? (
              <CardSetupPanel
                kind={kind}
                colorIdentity={watched.color_identity}
                verifiedFrameKeys={verifiedFrameKeys}
                frameSubstitution={frameSubstitution}
                onFramePick={({ variation }) => {
                  // (A saga's Frame tile between its one- and two-faced
                  // frames moves its back with it — TODO 5.5 (b).)
                  sagaFramePickRef.current = true;
                  setFrameSubstitution(null);
                  // A variation picked by hand sticks (owner decision 5); a
                  // frame picked in the Frame section follows the text again.
                  manualTokenFrameRef.current = variation;
                  // …and so does the fuse dress's or the split frame's
                  // (TODO 4.7's fuse, Q1): the halves' Fuse line no longer
                  // moves it.
                  fusePinnedRef.current = variation;
                  // Either is the user's frame, no longer the default
                  // switch's: a colour picked after it never moves it.
                  setTokenDefaultFrame(false);
                  // …nor the saga's (TODO 4.5d): the saga frame picked in
                  // Variations is the textured look's way back, and sticks.
                  setSagaDefaultFrame(false);
                  // …nor the Class / Case switch's (TODO 4.5e PR 3): the
                  // plain Class / Case picked by hand is the way back.
                  setClassDefaultFrame(false);
                  // …nor off the Nyx dress a two-colour maker picks (TODO
                  // 4.51, owner Round 74: it wears gold there).
                  tokenNyxFollowedRef.current = false;
                  // …and a frame picked by hand ends the mutate follow for
                  // the card (TODO 4.7's mutate, owner answer 2: Mutate or
                  // Standard, the pick sticks).
                  mutateFollowEndedRef.current = true;
                  mutateFollowedRef.current = false;
                }}
                onKindSelect={handleKindSelect}
                onColorIdentityChange={handleColorIdentityChange}
                onPairTouched={markPairTouched}
                // A colour picked BY HAND (never a frame pick's automatic
                // switch): a new prototype's colour stops following its
                // cost (TODO 4.7, owner decision 4).
                onColorPicked={prototypeFollow.markPicked}
                colorFrameFor={colorPickFrameFor}
                colorOtherFaceFor={colorOtherFaceFor}
                colorRefusalFor={colorRefusalFor}
                colorlessRefusal={sagaColorlessRefusal}
                landMode={
                  watched.card_type === "land"
                    ? landBasicKey
                      ? "basic"
                      : "nonbasic"
                    : undefined
                }
                landBasicDisabledReason={
                  pickFrameColorKey(watched.color_identity) === "m"
                    ? "No basic land is multicolor — pick a single frame color first."
                    : null
                }
                onLandModeChange={handleLandModeChange}
                onDfcFaceTypePick={handleDfcFaceTypePick}
                // A NEW battle's faces (TODO 5.5 (a), owner Round 68): its
                // back is optional — "One face" saves it alone. A NEW
                // saga's (5.5 (b)): "Two faces" is the double-faced saga
                // front, with its icon family under it.
                facesRow={
                  battleCard && battleBackOffered && !isRevise ? (
                    <BattleBackSection
                      on={Boolean(watched.has_back_face)}
                      onChange={(on) => {
                        clearErrors("back_face");
                        setValue("has_back_face", on, { shouldDirty: true });
                        if (!on) setPreviewFace("front");
                      }}
                    />
                  ) : kind === "token" && !isRevise ? (
                    // A NEW token's faces (TODO 5.5 (c), owner Round 76):
                    // "Two faces" is a double-sided token.
                    <TokenFacesSection
                      two={tokenPairOn}
                      twoAvailable={isTokenPairFront(watched.frame_style?.template)}
                      onChange={handleTokenFaces}
                    />
                  ) : kind === "saga" && !isRevise ? (
                    <>
                      <SagaFacesSection
                        two={sagaTwoFaced}
                        twoAvailable={sagaTwoFacesOffered}
                        onChange={handleSagaFaces}
                      />
                      {sagaTwoFaced ? (
                        <DfcIconFamilySection
                          family={watched.frame_style?.dfcIcon ?? null}
                          onChange={(next) => {
                            clearErrors("frame_style");
                            setValue("frame_style.dfcIcon", next, { shouldDirty: true });
                          }}
                        />
                      ) : null}
                    </>
                  ) : null
                }
                // The Back face tab (TODO 5.14): the back's own type and
                // colour stand where the front's are.
                backFace={
                  tokenPairOn && editFace === "back"
                    ? {
                        // A double-sided token's back (TODO 5.5 (c)): its
                        // own token types and colour — its frame follows
                        // them in the front's design, never a pick.
                        type: <TokenBackTypeSection />,
                        color: (
                          <BackFaceColorSection
                            backBody={tokenBackBody}
                            frontColorIdentity={watched.color_identity}
                            verifiedFrameKeys={verifiedFrameSet}
                          />
                        ),
                      }
                    : dfcLayout && editFace === "back"
                    ? {
                        type: <BackFaceTypeSection layout={dfcLayout} backBody={dfcBackBody} verifiedFrameKeys={verifiedFrameSet} />,
                        color: (
                          <BackFaceColorSection
                            backBody={dfcBackBody}
                            frontColorIdentity={watched.color_identity}
                            verifiedFrameKeys={verifiedFrameSet}
                          />
                        ),
                      }
                    : null
                }
              />
            ) : null}
            {/* The two-colour frame's switch (TODO 4.6b) and the white
                border's (4.30), under the colour — each shown only where the
                frame draws it. */}
            {stepKey === "card" ? (
              <AnatomyPanel
                which={["twoColor", "border"]}
                pairRow={false}
                onPairTouched={markPairTouched}
                onBorderPicked={importedBorder.borderPicked}
              />
            ) : null}

            {/* ----- Identity (name + artwork). The inline-layout frames
                (Adventure/Split/Flip/Aftermath) edit their second face
                inside the Art block's "More options". ----- */}
            {stepKey === "identity" ? (
              <>
                {isRevise ? <LockedSummary mode={mode} /> : null}
                {/* An edit has no Card step: a transform card's icon pair —
                    the card's, shared by both faces — is chosen here. */}
                {isRevise && dfcLayout === "transform" && !battleCard ? (
                  <DfcIconFamilySection
                    family={watched.frame_style?.dfcIcon ?? null}
                    look={dfcLookOf(watched.frame_style?.template)}
                    // The spark over a walker back only, never on the land
                    // or a walker front (owner Q3, TODO 5.13d, #904 Q2).
                    backFaceType={watched.back_face.card_type}
                    frontTemplate={watched.frame_style?.template}
                    // A walker front's family picks its walker back: a family
                    // whose back isn't verified in the colour the back wears
                    // (the stored back's own, or the card's) is off — an
                    // edit's family change re-derives the back, and the
                    // save asks it unless it is the stored body again; a
                    // remix is judged whole (#907's follow-up).
                    colorKey={pickFrameColorKey(watched.color_identity)}
                    backColorKey={walkerBackColorKeyOf(kind, watched.back_face.card_type, watched.back_face.color_identity)}
                    verifiedKeys={verifiedFrameSet}
                    storedBackBody={isEdit ? storedBackTemplate : null}
                    onChange={(next) => setValue("frame_style.dfcIcon", next, { shouldDirty: true })}
                    testId="dfc-icon-family-revise"
                  />
                ) : null}
                {(dfcLayout || tokenPairOn) && editFace === "back" ? (
                  // The Back face tab (TODO 5.14): the back's name, type
                  // line, artwork and artist, in the front's order — a
                  // double-sided token's too (TODO 5.5 (c)).
                  <FaceScope label={faceWords?.second ?? null}>
                    {isRevise ? (
                      <BackFaceLockedRows frontColorIdentity={watched.color_identity} token={tokenPairOn} />
                    ) : null}
                    <BackFaceIdentityFields
                      userId={userId}
                      layout={dfcLayout ?? "token"}
                      // A back with no body yet draws on the front's frame.
                      artWindow={artWindows.back ?? artWindows.front}
                      blankBackFace={blankSecondFaceFor(kind)}
                      // The back's OWN nickname (TODO 6.3b): a double-faced
                      // back's — printed where its body declares the plate,
                      // under the card's one switch (the front's).
                      // A back with NO body keeps no nickname (the save
                      // leaves it out, as the import does): the field is
                      // offered there only while it still holds one, to
                      // say so. The plate is the FRONT's switch — offered
                      // and printed only where the front's frame declares
                      // it too (normalizeAnatomy drops it otherwise).
                      nicknameField={
                        dfcLayout && (dfcBackBody || watched.back_face.nickname?.trim())
                          ? {
                              unbodied: !dfcBackBody,
                              printed: dfcBackBody && frameAnatomyOf(watched.frame_style?.template).nicknamePlate
                                ? frameDrawsNickname(resolveFrameProfile(dfcBackBody, profileOverrides), watched.frame_style)
                                : false,
                              plateSwitch:
                                dfcBackBody &&
                                frameAnatomyOf(watched.frame_style?.template).nicknamePlate &&
                                resolveFrameProfile(dfcBackBody, profileOverrides).nickname?.floating
                                  ? {
                                      hint:
                                        isEdit && card && typeof (card.frame_style as { nicknamePlate?: unknown } | null)?.nicknamePlate !== "boolean"
                                          ? (ANATOMY_HINTS.nicknamePlate ?? null)
                                          : null,
                                      defaultOn: !isEdit,
                                    }
                                  : null,
                            }
                          : null
                      }
                      // The card's printed-pieces switches, as on the Front
                      // face tab: ONE legendary crown serves both faces
                      // (TODO 5.1d) — a legendary back under a plain front
                      // shows its switch here, where "Legendary" was typed.
                      afterTypeLine={
                        <FaceScope label={null}>
                          <AnatomyPanel
                            which={isRevise ? ["crown", "twoColor"] : ["crown"]}
                            stored={
                              isEdit && card
                                ? { frameStyle: card.frame_style as FrameStyle | null, colorIdentity: card.color_identity }
                                : null
                            }
                            onPairTouched={markPairTouched}
                          />
                          {isRevise ? <LegendaryCrownReason /> : null}
                        </FaceScope>
                      }
                    />
                  </FaceScope>
                ) : partTabs && editFace === "back" ? (
                  // The second part's tab of a one-picture card (TODO 5.14,
                  // part 2): the half's name, card type, type line, artwork
                  // and artist, in the first part's order — out of the
                  // "More options" fold they were in.
                  <FaceScope label={faceWords?.second ?? null}>
                    {watched.has_back_face ? (
                      <SecondPartIdentityFields
                        userId={userId}
                        // Flip shares the front's art window (no second one).
                        artWindow={artWindows.second ?? artWindows.front}
                        isAdventureFrame={isAdventureFrame}
                        ownArt={partOwnArt}
                        sharedTypeLine={Boolean(partProfile?.secondFace?.sharedType)}
                        shown={secondPartFields.shown}
                        partWords={partWords}
                        blankSecondFace={blankSecondFaceFor(kind)}
                        // The card's printed-pieces switches, as on the first
                        // part's tab (owner round 50: the crown's switch
                        // shows on both tabs).
                        afterTypeLine={
                          <FaceScope label={null}>
                            {/* …and the part's own colour (TODO 4.26):
                                its switch and colour row, on the tab where
                                the part is edited. */}
                            <AnatomyPanel
                              which={isRevise ? ["crown", "twoColor", "partColor"] : ["crown", "partColor"]}
                              stored={
                                isEdit && card
                                  ? { frameStyle: card.frame_style as FrameStyle | null, colorIdentity: card.color_identity }
                                  : null
                              }
                              onPairTouched={markPairTouched}
                              onPartColorTouched={markPartColorTouched}
                              verifiedKeys={verifiedFrameSet}
                            />
                            {isRevise ? <LegendaryCrownReason /> : null}
                          </FaceScope>
                        }
                      />
                    ) : // Nothing while `has_back_face` is off (TODO 3b.11):
                    // on a frame that paints a second part that lasts only
                    // until the form's effect above turns it on.
                    null}
                  </FaceScope>
                ) : (
                  <FaceScope label={faceTabs ? (faceWords?.first ?? null) : null}>
                <IdentityPanel
                  revise={isRevise}
                  token={kind === "token"}
                  emblem={kind === "emblem"}
                  dungeon={kind === "dungeon"}
                  layoutTypes={layoutTypeChoice}
                  nicknamePrinted={frameDrawsNickname(
                    resolveFrameProfile(normalizeFrameTemplate(watched.frame_style?.template), profileOverrides),
                    watched.frame_style,
                  )}
                  // The borderless plate's switch (TODO 6.3a): where the
                  // frame draws it; a stored card that never set it shows
                  // the one-line hint.
                  nicknamePlateSwitch={
                    frameAnatomyOf(watched.frame_style?.template).nicknamePlate
                      ? {
                          hint:
                            isEdit && card && typeof (card.frame_style as { nicknamePlate?: unknown } | null)?.nicknamePlate !== "boolean"
                              ? (ANATOMY_HINTS.nicknamePlate ?? null)
                              : null,
                          // A new card or a remix: the switch turns on by
                          // itself once a nickname is typed.
                          defaultOn: !isEdit,
                        }
                      : null
                  }
                />
                {/* The printed-details switches (TODO 4.6.0): the crown
                    beside the Legendary supertype; on an edit or a remix —
                    whose Card step is locked — the two-colour frame too.
                    A stored card shows each OFF with a one-line hint. */}
                <AnatomyPanel
                  which={isRevise ? ["crown", "twoColor", "border"] : ["crown"]}
                  stored={
                    isEdit && card
                      ? { frameStyle: card.frame_style as FrameStyle | null, colorIdentity: card.color_identity }
                      : null
                  }
                  onPairTouched={markPairTouched}
                  onBorderPicked={importedBorder.borderPicked}
                />
                {/* An edit or a remix has the crown's switch alone (TODO
                    3b.17, owner 2026-10-12); where it can't show on a frame
                    that prints the crown — the stored card is not legendary
                    and its type line is locked — one line says why. */}
                {isRevise ? <LegendaryCrownReason /> : null}
                <ArtPanel
                  userId={userId}
                  artWindow={artWindows.front}
                  importedArtOrigin={importedArtOrigin}
                  onImportedArtOrigin={setImportedArtOrigin}
                  onBackFaceArt={() => setPreviewFace("back")}
                  // A half painted on this frame is edited on its own tab
                  // (Face tabs, part 2): never the legacy back's art strip.
                  secondPartOnTab={partTabs}
                  backFaceOnTab={twoFaces}
                  aiSlot={
                    // No AI on a dungeon in v1 (TODO 4.86, owner decision
                    // Q10): the AI designs no dungeon, and its picture is
                    // the maker's own.
                    kind === "dungeon" ? null : (
                    <AiFillButton
                      label="Generate AI artwork and title"
                      disabled={(!userId && !guestEditing) || !aiConfigured || fillPhase !== null}
                      onClick={() => openFill(FILL_PRESETS.artAndTitle)}
                    />
                    )
                  }
                  // The one-click move of an imported double-faced card
                  // onto the real frames (TODO 5.2, owner Q3): a stored
                  // card with a legacy back the wave-1 bodies can draw.
                  backFaceHint={
                    isEdit && card && dfcAdoptionOffer(card) ? (
                      <DfcAdoptHint
                        cardId={card.id}
                        card={card}
                        verifiedFrameKeys={verifiedFrameSet}
                        onMoved={() => router.refresh()}
                      />
                    ) : undefined
                  }
                />
                  </FaceScope>
                )}
              </>
            ) : null}

            {/* ----- Text & stats panel (cost + rarity, rules/flavor, type-gated
                stats). Cost and rarity moved here from Identity (owner
                decision 2026-09-16). ----- */}
            {stepKey === "text" && (dfcLayout || tokenPairOn) && editFace === "back" ? (
              // The Back face tab (TODO 5.14): the back's cost, rules,
              // flavour and stats where the front's are, in the same order.
              // Rarity and the text alignment are the card's — shared by
              // both faces — and stay in their places.
              <>
                {/* (A token prints no cost — TODO 5.5 (c).) */}
                {dfcLayout ? (
                  <FaceScope label={faceWords?.second ?? null}>
                    <BackFaceCostField layout={dfcLayout} />
                  </FaceScope>
                ) : null}
                {!kindHidesRarity(kind) ? <RarityPanel /> : null}
                <FaceScope label={faceWords?.second ?? null}>
                  <BackFaceRulesField
                    layout={dfcLayout ?? "token"}
                    backRulesTextRef={backRulesTextRef}
                    onInsertSymbol={(token) => insertSymbol(backRulesTextRef, token)}
                    // A planeswalker back on its walker body (TODO 5.13d):
                    // ability rows — a view of its rules text (owner Q4).
                    walker={
                      backWalkerRows
                        ? {
                            profile: resolveFrameProfile(backWalkerRows, profileOverrides),
                            openedRulesText: isRevise ? (defaults.back_face?.rules_text ?? null) : null,
                          }
                        : null
                    }
                  />
                </FaceScope>
                <RulesAlignChoice />
                <FaceScope label={faceWords?.second ?? null}>
                  {/* (A walker's rows replace its box: no flavour, as the
                      front walker's editor — unless the back holds one.) */}
                  {!backWalkerRows || watched.back_face.flavor_text ? <BackFaceFlavorField /> : null}
                  <BackFaceStatsFields backBody={dfcBackBody ?? tokenBackBody} />
                </FaceScope>
              </>
            ) : stepKey === "text" && partTabs && editFace === "back" ? (
              // The second part's tab of a one-picture card (TODO 5.14,
              // part 2): its cost, rules, flavour and stats where the first
              // part's are, in the same order. Rarity and the text alignment
              // are the card's and stay in their places. Flavour and the
              // stats a part never prints show only while they hold a value
              // (owner round 52, lib/creator/second-part-fields.ts).
              watched.has_back_face ? (
                <>
                  <FaceScope label={faceWords?.second ?? null}>
                    <SecondPartCostField />
                  </FaceScope>
                  {!kindHidesRarity(kind) ? <RarityPanel /> : null}
                  <FaceScope label={faceWords?.second ?? null}>
                    <SecondPartRulesField
                      partWords={partWords}
                      backRulesTextRef={backRulesTextRef}
                      onInsertSymbol={(token) => insertSymbol(backRulesTextRef, token)}
                    />
                  </FaceScope>
                  <RulesAlignChoice />
                  <FaceScope label={faceWords?.second ?? null}>
                    {secondPartFields.shown.flavor ? <SecondPartFlavorField /> : null}
                    <SecondPartStatsFields shown={secondPartFields.shown} />
                  </FaceScope>
                </>
              ) : null // (as on the Identity step: never seen — TODO 3b.11)
            ) : stepKey === "text" ? (
              <FaceScope label={faceTabs ? (faceWords?.first ?? null) : null}>
                {!hidesCost(watched.frame_style?.template) ? (
                  <PipsPanel
                    frameTemplate={watched.frame_style?.template}
                    pipOverrides={pipOverrides}
                    symbolMeanings={symbolMeanings}
                    frameLocked={isRevise}
                    switchRefusal={costSwitchRefusal}
                  />
                ) : null}
                {/* Tokens print a black set symbol, never a rarity (4.9):
                    the token kind hides the chips (owner 2026-09-29) — a
                    new token (and a token's remix) is common, a stored one
                    keeps its rarity. */}
                {!kindHidesRarity(kind) ? (
                  // The card's, not a face's: no face in its name.
                  <FaceScope label={null}>
                    <RarityPanel />
                  </FaceScope>
                ) : null}
                {landBasicKey ? (
                  // Basic lands print a large mana symbol instead of rules
                  // text — so this step is the ICON step: follow the land
                  // type, override with another symbol, or upload your own.
                  <LandIconPanel userId={userId} autoKey={landBasicKey} />
                ) : panelConfig.textVariant === "loyalty" ? (
                  // Planeswalkers: ability rows instead of a raw textarea
                  // (and no flavor text — real walkers never carry it).
                  <LoyaltyAbilitiesEditor
                    drawnRows={walkerRowsKey}
                    profile={resolveFrameProfile(normalizeFrameTemplate(watched.frame_style?.template), profileOverrides)}
                  />
                ) : panelConfig.textVariant === "saga" ? (
                  // Sagas: intro + chapter rows (flavor hidden — the rail
                  // replaces the text box).
                  <SagaChaptersEditor />
                ) : (
                  <TextPanel
                    rulesTextRef={rulesTextRef}
                    onInsertSymbol={(token) =>
                      insertSymbol(rulesTextRef, token)
                    }
                    prototypeContext={prototypeContext}
                    dungeonDraftStore={dungeonDraftStore}
                    // The text the card opened with (the station, Class,
                    // Case and Prototype editors' baseline): an edit's or a
                    // remix's starting text — `defaults`, which a save's
                    // refresh resets the form to — none on a new card.
                    openedRulesText={mode === "create" ? null : defaults.rules_text}
                  />
                )}
                <AbilitiesPanel statVis={statVis} />
                {/* AI last — below the stats. Hidden on basic lands: the
                    step is icon-only there — and on a dungeon (TODO 4.86,
                    Q10: no AI in v1). */}
                {!landBasicKey && kind !== "dungeon" ? (
                  // (The Prototype frame's rules text too since the frame's AI
                  // PR, TODO 4.7: a fill keeps the card's own Prototype line
                  // and writes the box under it — `prototype_text` — and a
                  // Class's or a Case's since TODO 4.5e PR 4: its structure
                  // kept, its parts written — `class_text` / `case_text` —
                  // and a fuse card's since its AI PR, TODO 4.7's fuse: the
                  // half's Fuse line kept, its effect written — `fuse_text`.)
                  <div className="flex flex-col gap-2 rounded-lg border border-accent/30 bg-accent/5 px-4 py-3">
                    <p className="text-xs leading-5 text-muted">
                      Stuck on the words? The AI writes the rules
                      {hasStats ? `, flavor and ${statsLabel.toLowerCase()}` : " and flavor"}
                      {" "}to fit the rest of the card — the name, type, cost
                      and art stay yours.
                    </p>
                    <AiFillButton
                      label={
                        hasStats
                          ? `Generate rules, flavor & ${statsLabel.toLowerCase()} with AI`
                          : "Generate rules & flavor with AI"
                      }
                      disabled={(!userId && !guestEditing) || !aiConfigured || fillPhase !== null}
                      onClick={() =>
                        openFill(
                          hasStats
                            ? FILL_PRESETS.textStep
                            : FILL_PRESETS.textStep.filter((f) => f !== "stats"),
                        )
                      }
                    />
                  </div>
                ) : null}
              </FaceScope>
            ) : null}

            {/* ----- Set icon panel (the type-line symbol, a direct card field) ----- */}
            {stepKey === "seticon" ? (
              <SetIconPanel
                userId={userId}
                stored={isEdit && card ? ((card.frame_style as FrameStyle | null) ?? {}) : null}
                onFilledFromPrinting={retakeAfterPrintingFill}
              />
            ) : null}

            {/* ----- Subscriber step (paid perks for this card; upsell for free) ----- */}
            {stepKey === "subscriber" ? (
              <SubscriberPanel
                userId={userId}
                isPaid={isPaid}
                showWatermark={usesDefaultWatermark(watched.card_type)}
              />
            ) : null}

            {/* An admin's frame preview (TODO 2.3) saves private whatever
                the visibility below says — say so where it is chosen. */}
            {stepKey === "publish" && previewSave ? (
              <p
                role="status"
                data-testid="frame-preview-publish-note"
                className="rounded-md border border-sky-400/50 bg-sky-400/10 px-3 py-2 text-xs leading-5 text-foreground"
              >
                <strong className="mr-1">Frame preview:</strong>this card saves private and
                flagged, and stays out of decks, the gallery, the sitemap, hubs,
                trending and feeds. Delete it from Frame verification when
                you&apos;re done.
              </p>
            ) : null}

            {/* ----- Publish panel (visibility/back face + Advanced: finish/tags/save) ----- */}
            {stepKey === "publish" ? (
              <PublishPanel
                userId={userId}
                activeChallenge={activeChallenge}
                revise={isRevise}
                tagsAutoFilled={autoTags.following}
                showWatermark={!usesDefaultWatermark(watched.card_type)}
                strongLanguage={languageChoices}
                moderationLocked={moderationLocked}
              />
            ) : null}
      </div>
    </div>
  );
  const dialogs = (
    <>
          {/* A guest's Save / AI press: an account saves the card (TODO HM3). */}
          {guestEditing ? (
            <GuestSaveGate
              reason={saveGate}
              kept={saveGateKept}
              onOpenChange={(open) => {
                if (!open) setSaveGate(null);
              }}
            />
          ) : null}
          {/* Controlled Scryfall import dialog. Rendered once; opened by:
              - the Identity-tab inline trigger (above)
              - the start-with hero on /create (cardforge:open-scryfall)
              Both paths just flip `scryfallOpen` via state or events. */}
          <ScryfallImportDialog
            signedIn={Boolean(userId)}
            onImport={(payload) => handleScryfallImport(payload, "dialog")}
            verifiedFrameKeys={verifiedFrameKeys}
            currentFrameTemplate={watched.frame_style?.template ?? null}
            previewFrames={framePreview?.param ?? null}
            open={scryfallOpen}
            onOpenChange={setScryfallOpen}
          />

          {/* Per-field "Generate with AI" — opened by the hero tile, the
              Identity art button and the Text step button, each with its own
              starting tick-set. */}
          <AiFillDialog
            open={aiFillOpen}
            onOpenChange={setAiFillOpen}
            initialFields={fillDefaults}
            revise={isRevise}
            statsLabel={statsLabel}
            statsAvailable={hasStats}
            verifiedFrameKeys={publishedFrameKeys}
            colorKey={aiDialogColorKey(watched.color_identity)}
            generating={fillPhase !== null}
            onGenerate={(options) => void handleAiFill(options)}
            myDecks={aiDecks ?? myDecks}
            canDesignForDeck={canDesignForDeck}
            hiddenFields={fillHiddenFieldsFor(kind, watched.frame_style?.template)}
          />
          <CardIdeasDialog
            open={ideasOpen}
            onOpenChange={setIdeasOpen}
            onApply={handleAIPatch}
            myDecks={aiDecks ?? myDecks}
            canUseDeckIdeas={canDesignForDeck}
            onBusyChange={setIdeasBusy}
          />

          {/* Kind-change confirmation — only when the current era can't frame
              the requested kind. Cancel = zero changes (the kind chip snaps
              back since kind derives from the untouched form state). */}
          <KindChangeDialog
            message={pendingKindPlan?.message ?? null}
            onConfirm={() => {
              if (pendingKindPlan) {
                setFrameSubstitution(null);
                applyKindPatch(pendingKindPlan.patch, { byUser: true });
              }
              setPendingKindPlan(null);
            }}
            onCancel={() => setPendingKindPlan(null)}
          />

          {/* Asked before a change of card type removes the card's second
              part (its back face, right half, adventure spell…) — only when
              that part holds something. Cancel = zero changes. */}
          <SecondPartLossDialog
            loss={pendingSecondPartLoss?.loss ?? null}
            onConfirm={() => {
              const pending = pendingSecondPartLoss;
              setPendingSecondPartLoss(null);
              if (pending) proceedKindPlan(pending.plan);
            }}
            onCancel={() => setPendingSecondPartLoss(null)}
            returnFocusTo={() => {
              const chip = kindChipFocusRef.current;
              if (chip?.isConnected) return chip;
              return document.querySelector<HTMLElement>(
                "[role='radiogroup'][aria-label='Card type'] [role='radio'][aria-checked='true']",
              );
            }}
          />

          {/* Leaving with unsaved changes — save as a draft (create/remix)
              or save changes (edit), leave, or stay. */}
          <UnsavedChangesDialog
            open={guard.pending !== null}
            generating={aiBusy}
            saveKind={isEdit ? "changes" : "draft"}
            saveBlockedReason={
              isEdit
                ? saveDisabledReason
                : !watched.title.trim()
                  ? "Add a title first to save it as a draft."
                  : // A restored guest card's pictures still uploading (or
                    // failed): a draft saved now would send their `blob:`
                    // addresses, which the server refuses.
                    localPictureReason ??
                    ((isRemix && reviseUnchanged) || importIsUnchanged ? saveDisabledReason : null)
            }
            saving={isSubmitting}
            saveError={leaveSaveError}
            onStay={() => {
              setLeaveSaveError(null);
              guard.clearPending();
            }}
            onLeave={() => {
              const pending = guard.pending;
              setLeaveSaveError(null);
              guard.clearPending();
              void guard.release().then(() => pending?.proceed());
            }}
            onSave={() => {
              const pending = guard.pending;
              if (!pending) return;
              setLeaveSaveError(null);
              if (!isEdit) {
                // "Save as draft": force private for this save only.
                setValue("save_as_draft", true, { shouldDirty: true });
                setValue("visibility", "private", { shouldDirty: true });
              }
              // The dialog stays up ("Saving…") until the save lands: only
              // a SUCCESSFUL save clears the pending leave and continues it
              // (TODO 3b.5). Clearing it first closed the dialog before a
              // failed save, which then jumped to a field the user couldn't
              // see — nothing saved, nothing said.
              void handleSubmit(
                (values) =>
                  runSubmit(values, "save", {
                    afterSave: () => {
                      guard.clearPending();
                      pending.proceed();
                    },
                    onFailure: setLeaveSaveError,
                  }),
                (formErrors) => {
                  const first = firstErrorPath(formErrors);
                  if (first) showField(first);
                  setLeaveSaveError(
                    `Not saved: ${firstErrorMessage(formErrors) ?? "fix the highlighted field first."}`,
                  );
                },
              )();
            }}
          />

          {/* Post-publish share prompt — the "look what I made" moment. The
              live preview stays visible behind the dialog; closing it (Esc,
              ✕, overlay, or after sharing) continues to the public page.
              Only renders client-side after a successful publish, so reading
              window.location here is safe. */}
          {postSaveShare ? (
            <ShareTargets
              open
              onOpenChange={(nextOpen) => {
                if (nextOpen) return;
                const { cardPath, replace } = postSaveShare;
                setPostSaveShare(null);
                if (replace) router.replace(cardPath);
                else router.push(cardPath);
              }}
              // The maker's own card, just published: "I forged" is theirs to say.
              own
              title={postSaveShare.title}
              url={`${window.location.origin}${postSaveShare.cardPath}`}
              entity="card"
              itemId={postSaveShare.cardId}
              imageUrl={`${window.location.origin}/api/cards/${postSaveShare.cardId}/og`}
              heading="Your card is live"
              description={`“${postSaveShare.title}” is published. Share it while the forge is still warm — the buttons only prefill; nothing posts without you.`}
              // The moment of pride shows the thing made (TODO SG2): the
              // card's share image, live-rendered until the bake lands.
              picture={{ src: `${window.location.origin}/api/cards/${postSaveShare.cardId}/og`, alt: `${postSaveShare.title}, your new card` }}
            />
          ) : null}

    </>
  );
  const actionBar = (
    <>
          {/* Action bar — sticky across all tabs so saving never requires
              switching back to a "publishing" tab. */}
          <div
            ref={setSaveBarEl}
            className="sticky bottom-0 -mx-6 -mb-6 flex flex-col gap-2 border-t border-border/50 bg-surface/95 px-6 py-4 backdrop-blur-sm"
          >
            {userId && saveNeeds.length > 0 ? (
              <SaveNeedsLine
                needs={saveNeeds}
                stepLabelFor={stepLabelForField}
                onGo={goToField}
                hasFieldFor={(field) =>
                  // The second part is edited on a frame that paints one, or
                  // on a double-faced body; a back kept on any other frame
                  // has no editor (its owner is offered the move onto the
                  // real frames on the Identity step).
                  !field.startsWith("back_face.") ||
                  hasInlineBackFace(watched.frame_style?.template) ||
                  twoFaces
                }
                faceGroups={faceTabs && faceWords ? groupNeedsByFace(saveNeeds, faceWords) : null}
              />
            ) : userId && saveDisabledReason === EXACT_COPY_SAVE_REASON ? (
              <ExactCopyNotice
                realCardName={remixSource?.name ?? watched.title}
                scryfallId={watched.source_scryfall_id.trim()}
              />
            ) : userId && saveDisabledReason ? (
              <p
                role="status"
                className="text-xs leading-5 text-gold"
              >
                {saveDisabledReason}
              </p>
            ) : null}
            {userId && sagaBlockedRows.length > 0 ? (
              <SaveBlockedRowsLine rows={sagaBlockedRows} stepLabel={stepLabelForField("saga_chapters")} onGo={goToField} />
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {isDirty ? (
                <Badge variant="accent" className="gap-1.5">
                  <Sparkles className="h-3 w-3" aria-hidden />
                  Unsaved changes
                </Badge>
              ) : (
                <Badge variant="default">
                  {mode === "create" ? "Not saved yet" : "Up to date"}
                </Badge>
              )}
              {userId && previewSave ? (
                <Badge
                  variant="outline"
                  data-testid="frame-preview-save"
                  title="An admin's frame preview: it saves private and flagged, and never reaches the gallery, sitemap, hubs, trending or feeds."
                >
                  Frame preview · saves private
                </Badge>
              ) : null}
              {remixSource ? (
                <Badge variant="primary" className="gap-1.5">
                  Based on{" "}
                  {remixSource.scryfallUri ? (
                    <a
                      href={remixSource.scryfallUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline-offset-2 hover:underline"
                    >
                      {remixSource.name}
                    </a>
                  ) : (
                    <span>{remixSource.name}</span>
                  )}
                </Badge>
              ) : null}
              {remixSource ? <CardGlossary /> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Save — available from ANY step (no more end-of-stepper
                  gate). Disabled until the card has a title + artwork (a
                  draft needs only the title), or while a deck-remix import
                  sits unaltered (an exact copy is the real card, not a
                  custom proxy). Guests get the sign-in path instead. */}
              {/* Start over (create) / Reset (edit + remix, once something
                  changed) — the dialog itself guards against a stray click. */}
              {!readOnly && (mode === "create" || isDirty) ? (
                <StartOverDialog
                  onConfirm={handleStartOver}
                  variant={mode === "create" ? "create" : "revert"}
                />
              ) : null}
              {/* Main controls, in fixed order: Cancel · Save · Back · Next
                  · Delete. */}
              {/* Cancel is edit-only — create mode has Start over, and a
                  bail-out just means navigating away. */}
              {isRevise && card ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/go/card/${card.id}`}>Cancel</Link>
                </Button>
              ) : null}
              {guestEditing ? (
                // A guest's Save asks for an account; the card waits in this
                // browser and comes back after sign-up (TODO HM3).
                <Button type="button" size="sm" onClick={() => openSaveGate("save")} data-testid="guest-save">
                  <Save className="h-4 w-4" aria-hidden />
                  Save
                </Button>
              ) : !userId ? (
                <Button asChild size="sm">
                  <Link href="/signup?redirectTo=/create" data-no-guard>
                    <Lock className="h-4 w-4" aria-hidden />
                    Sign up free to forge
                  </Link>
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmitting || Boolean(saveDisabledReason)}
                  title={saveDisabledReason ?? undefined}
                >
                  {isSubmitting ? (
                    <>
                      <Wand2 className="h-4 w-4 animate-pulse" aria-hidden />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" aria-hidden />
                      Save
                    </>
                  )}
                </Button>
              )}
              {idx > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={goBack}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                  Back
                </Button>
              ) : null}
              {!isLastStep ? (
                <Button type="button" size="sm" onClick={goNext}>
                  Next
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              ) : null}
              {isEdit && card ? (
                <DeleteCardDialog
                  cardId={card.id}
                  cardTitle={card.title}
                  redirectTo="/dashboard/cards"
                  triggerLabel={null}
                  triggerSize="sm"
                />
              ) : null}
            </div>
            </div>
          </div>
    </>
  );

  // Print typography as you go (TODO 6.11): when a text field loses focus,
  // what was typed on a plain keyboard becomes what a card prints — curly
  // quotes, em dashes, list bullets (lib/validation/print-typography.ts).
  // On blur, never per keystroke: the caret is gone, so nothing moves under
  // it, and the field and the preview show the change at once. One handler
  // on the form (focus events bubble) covers every panel's inputs, the
  // PipTextEditors (`data-field`) included. EDITING a stored card, only a
  // field whose text differs from the stored one is touched — the server
  // keeps the same rule, so a card never changes where it wasn't edited.
  // A REMIX renamed by hand (owner N3, "Clear once"): when the maker leaves
  // the title field with a name other than the one the remix opened with,
  // the nickname the remix came with is cleared — ONCE: a nickname typed
  // after that stays through any later rename, and a title put back before
  // leaving the field clears nothing. Never on a plain edit (the card keeps
  // its own) nor a new card (no nickname came with it). The clear is the
  // maker's own touch: the remix then saves without one.
  const clearRemixNicknameOnRename = (event: React.FocusEvent<HTMLFormElement>) => {
    if ((event.target as HTMLElement).getAttribute("name") !== "title") return;
    spendRemixRenameClear(getValues("title") ?? "");
  };
  // Enter in a single-line field never saves the card (TODO 3b.21,
  // lib/creator/enter-key.ts); Save is the button.
  const onFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (
      cancelsImplicitSubmit({
        key: event.key,
        target: event.target,
        form: event.currentTarget,
        isComposing: event.nativeEvent.isComposing,
      })
    ) {
      event.preventDefault();
    }
  };

  const onFormBlur = (event: React.FocusEvent<HTMLFormElement>) => {
    tidyTypographyOnBlur(event);
    clearRemixNicknameOnRename(event);
    // The maker left a field: the fuse dress's follow waits no longer (L2
    // of #877's check — the text has settled).
    flushFuseFollow();
  };

  const tidyTypographyOnBlur = (event: React.FocusEvent<HTMLFormElement>) => {
    const target = event.target as HTMLElement;
    const name = target.getAttribute("name") ?? target.getAttribute("data-field") ?? "";
    const field = typographyFieldOf(name);
    if (!field || readOnly) return;
    const path = name as FieldPath<FormValues>;
    if (isEdit && !getFieldState(path).isDirty) return;
    const value = getValues(path) as unknown;
    if (typeof value !== "string") return;
    // …and "differs" is read as the server reads it: a stored trailing space
    // or Windows line ending a form control cannot hold is not an edit.
    if (isEdit) {
      const stored = name.split(".").reduce<unknown>((at, key) => (at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined), defaults);
      if (typeof stored === "string" && sameStoredText(value, stored)) return;
    }
    // The mutate frame's rules text is two parts (TODO 4.7's mutate): the
    // Mutate line and the box below it — an edit converts the part it
    // changed against the text the card OPENED with, never the other one.
    const opened = isEdit && field === "rules" && name === "rules_text" ? defaults.rules_text : null;
    // …and a dungeon's (TODO 4.86): each line a room, a field of the room
    // editor, set as the server sets it — a name as a name, every link
    // following it — and an edit converts the rooms it changed, never one
    // the card opened with (a new card's: every room).
    const template = getValues("frame_style.template");
    const next =
      typeof opened === "string" && isMutateFrame(template)
        ? mutatePartsTypeset(value, opened)
        : name === "rules_text" && isDungeonFrame(template)
          ? dungeonTextTypeset(value, opened)
          : printTypography(value, field);
    if (next !== value) setValue(path, next as never, { shouldDirty: true });
  };

  // A remix renamed and saved without leaving the title field (Enter in
  // the title submits with no blur — independent re-check): its one
  // nickname clear runs as the form submits, BEFORE handleSubmit reads the
  // values the payload is built from (setValue is synchronous on the store).
  const onFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    spendRemixRenameClear(getValues("title") ?? "");
    return formSubmit(event);
  };

  const formSubmit = handleSubmit(
    (values) => runSubmit(values, "save"),
    (formErrors) => {
      // Client validation blocked the save — jump to the first errored step.
      const first = firstErrorPath(formErrors);
      // A saga row's chapter numbers are buttons, not a registered input:
      // react-hook-form has nothing to focus there, and the focus stayed on
      // Save with the message somewhere above it. The first such row's
      // chapter group takes it (its step opened, scrolled to the middle of
      // the view — clear of the sticky bars).
      const sagaRow = first === "saga_chapters" ? sagaNumeralsErrorRows(formErrors)[0] : undefined;
      // …and a prototype with no Prototype line (TODO 4.7): the row's cost
      // takes it — the same reading that puts the message in the row
      // (prototypeBlocked).
      const prototypeHold =
        first === "rules_text" && getFrameProfile(normalizeFrameTemplate(getValues("frame_style.template"))).prototype
          ? prototypeBlocked(getValues("rules_text"), activePrototypeDraft(prototypeDraftStore.get(), getValues("rules_text")))
          : null;
      // …and a Class's level with no cost, a Case's empty To solve or Solved
      // (TODO 4.5e; the #858 check): the box that needs fixing takes it —
      // the level's cost group, the section's box — the same reading that
      // puts the message under it (classCaseBlocked).
      const classSections = first === "rules_text" ? classFrameSections(getValues("frame_style.template")) : null;
      const classBlocked = classSections ? classCaseBlocked(classSections, getValues("rules_text")) : null;
      // …and a dungeon's rooms (TODO 4.86, PR 2): the room editor's part
      // that fixes it — a name box that says other than the card, else the
      // map's first problem's: a room's name, effect or ways out, a level —
      // else the plain text box (dungeonErrorField).
      const dungeonField =
        first === "rules_text" && isDungeonFrame(getValues("frame_style.template"))
          ? dungeonErrorField(
              getValues("rules_text"),
              formErrors.rules_text?.message,
              activeDungeonDraft(dungeonDraftStore.get(), getValues("rules_text")),
            )
          : null;
      if (sagaRow !== undefined) goToField(sagaNumeralsField(sagaRow));
      else if (prototypeHold && formErrors.rules_text?.message === prototypeHold.message) goToField(prototypeHold.field);
      else if (classBlocked && formErrors.rules_text?.message === classBlocked.message) goToField(classBlocked.field);
      else if (dungeonField) goToField(dungeonField);
      else if (first) showField(first);
    },
  );

  if (layout === "canvas") {
    // ---- Lab: the canvas layout. The live card is the page; clicking a
    // region opens that field's panel beside it (below it on phones). Same
    // form state, panels, dialogs, save rules and AI as the stepper.
    return (
      <OwnSymbolsProvider symbols={ownSymbols}>
      <FormProvider {...methods}>
        <GuestPicturesProvider value={guestDraftControls.pictures}>
        <GuestGateProvider value={guestGate}>
        <BorrowedWordSeedsProvider value={borrowedSeeds}>
        <BackIsOwnFaceContext.Provider value={battleCard ? dfcLayout !== null : null}>
        <DerivedBackBodyContext.Provider value={dfcBackBody}>
        <LegendaryFrameContext.Provider value={legendaryFrame}>
        <form
          noValidate
          onSubmit={onFormSubmit}
          onBlur={onFormBlur}
          onKeyDown={onFormKeyDown}
          onClickCapture={closeImportBaseline}
          onInputCapture={closeImportBaseline}
          onChangeCapture={closeImportBaseline}
          onKeyDownCapture={closeImportBaseline}
          className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:items-start"
          data-testid="creator-canvas"
        >
          <div className="flex flex-col items-center gap-5 lg:sticky lg:top-24">
            <p className="text-xs font-semibold uppercase tracking-wider text-subtle">
              Live preview · click a part of the card to edit it
            </p>
            {partEditingLabel}
            <div className="relative isolate w-full max-w-md">
              <MemoCardPreview {...previewProps} flipOnClick={false} hideFlipControl={twoFaces} />
              {previewOverlays}
              {readOnly ? null : (
                <CanvasHotspots
                  active={stepKey}
                  revise={isRevise}
                  hasStats={hasStats}
                  onPick={goToStepKey}
                />
              )}
            </div>
            <Stepper
              steps={stepperSteps}
              current={idx}
              onStepSelect={goToIndex}
              isStepEnabled={() => true}
              className="w-full max-w-md"
            />
            <div className="max-w-md">{visibilityNote}</div>
            {deckBox ? <div className="w-full max-w-md">{deckBox}</div> : null}
          </div>

          <SurfaceCard
            className="relative isolate flex flex-col gap-6 p-6"
            aria-busy={fillPhase !== null || undefined}
          >
            {fillOverlay}
            {serverErrorBlock}
            {faceSwitch}
            {stepPanels}
            {dialogs}
            {actionBar}
          </SurfaceCard>
        </form>
        </LegendaryFrameContext.Provider>
        </DerivedBackBodyContext.Provider>
        </BackIsOwnFaceContext.Provider>
        </BorrowedWordSeedsProvider>
        </GuestGateProvider>
        </GuestPicturesProvider>
      </FormProvider>
      </OwnSymbolsProvider>
    );
  }

  return (
    <OwnSymbolsProvider symbols={ownSymbols}>
      <FormProvider {...methods}>
      <GuestPicturesProvider value={guestDraftControls.pictures}>
      <GuestGateProvider value={guestGate}>
      <BorrowedWordSeedsProvider value={borrowedSeeds}>
      <BackIsOwnFaceContext.Provider value={battleCard ? dfcLayout !== null : null}>
      <DerivedBackBodyContext.Provider value={dfcBackBody}>
      <LegendaryFrameContext.Provider value={legendaryFrame}>
      <form
        noValidate
        onSubmit={onFormSubmit}
        onBlur={onFormBlur}
        onKeyDown={onFormKeyDown}
        onClickCapture={closeImportBaseline}
        onInputCapture={closeImportBaseline}
        onChangeCapture={closeImportBaseline}
        onKeyDownCapture={closeImportBaseline}
        className="grid gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] xl:grid-cols-[10.5rem_minmax(0,1.05fr)_minmax(0,0.95fr)] xl:gap-6"
      >
        {/* ----- Far left (xl+): vertical icon step rail ----- */}
        <StepRail
          steps={stepperSteps}
          current={idx}
          onStepSelect={goToIndex}
          isStepEnabled={() => true}
          icons={STEP_RAIL_ICONS}
          className="hidden xl:sticky xl:top-24 xl:block xl:self-start"
        />

        {/* ----- Left: form ----- */}
        <SurfaceCard
          className="relative isolate flex flex-col gap-6 p-6"
          aria-busy={fillPhase !== null || undefined}
        >
          {fillOverlay}
          {serverErrorBlock}

          <div className="flex flex-col gap-6">
            <Stepper
              steps={stepperSteps}
              current={idx}
              onStepSelect={goToIndex}
              isStepEnabled={() => true}
              className="xl:hidden"
            />

            {/* Face tabs (TODO 5.14): ONE switch at the top of every step
                of a double-faced card — above the phone's preview, so the
                face it shows is said first. */}
            {faceSwitch}

            {/* Mobile inline preview — keeps the card visible while editing
                (the desktop sticky aside is hidden below lg). CSS-only toggle.
                Mounted only where it shows (TODO 3b.9: one preview, not two
                with one hidden) — both until the window is known (server
                render, hydration), as the CSS alone decides. */}
            {asideWide === true ? null : (
            <details
              className="group/preview rounded-lg border border-border/60 bg-elevated/30 lg:hidden"
              open
            >
              {/* The bar folds the preview away; it never turns the card
                  (tapping the card does) — so it says what it does, in the
                  state it is in ("tap to toggle" read as the card's turn,
                  TODO 5.14). */}
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2 text-xs font-semibold uppercase tracking-wider text-subtle [&::-webkit-details-marker]:hidden">
                Live preview
                <span className="text-[10px] normal-case text-muted">
                  <span className="group-open/preview:hidden">Show the preview</span>
                  <span className="hidden group-open/preview:inline">Hide the preview</span>
                </span>
              </summary>
              {twoFaces && faceWords ? (
                // The face being edited large, the other one small beside
                // it — tap it to switch (the same state as the tabs).
                <div className="px-4 pb-4">
                  <FacePreview
                    previewProps={previewProps}
                    face={editFace}
                    onFaceChange={switchFace}
                    words={faceWords}
                    layout="inline"
                  >
                    {previewOverlays}
                  </FacePreview>
                </div>
              ) : (
              // One picture (every other card). On a two-part kind (part 2)
              // the part being edited is outlined on it and named above it.
              <div className="mx-auto w-full max-w-[220px] px-4 pb-4">
                {partEditingLabel ? <div className="mb-2 flex">{partEditingLabel}</div> : null}
                <div className="relative isolate">
                  <MemoCardPreview {...previewProps} />
                  {previewOverlays}
                </div>
              </div>
              )}
              {/* Under the preview, folded away with it (TODO DK9.3). */}
              {deckBox ? <div className="px-4 pb-4">{deckBox}</div> : null}
            </details>
            )}

            {stepPanels}
          </div>

          {dialogs}
          {actionBar}
        </SurfaceCard>

        {/* ----- Right: live preview (desktop; mobile uses the inline
            <details> preview above the step content). Mounted only where it
            shows, as the inline one (TODO 3b.9). ----- */}
        {asideWide === false ? null : (
        <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
          <div className="flex flex-col gap-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-subtle">
              Live preview
            </p>
            {twoFaces && faceWords ? (
              <FacePreview
                previewProps={previewProps}
                face={editFace}
                onFaceChange={switchFace}
                words={faceWords}
                layout="aside"
              >
                {previewOverlays}
              </FacePreview>
            ) : (
            <div className="mx-auto w-full max-w-sm">
              {partEditingLabel ? <div className="mb-3 flex">{partEditingLabel}</div> : null}
              <div className="relative isolate">
                <MemoCardPreview {...previewProps} />
                {previewOverlays}
              </div>
            </div>
            )}
            {visibilityNote}
            {deckBox}
          </div>
        </aside>
        )}
      </form>
      </LegendaryFrameContext.Provider>
      </DerivedBackBodyContext.Provider>
      </BackIsOwnFaceContext.Provider>
      </BorrowedWordSeedsProvider>
      </GuestGateProvider>
      </GuestPicturesProvider>
    </FormProvider>
      </OwnSymbolsProvider>
  );
}

// The sign-up gate over the guest creator's panels: the form stays visible
// (and the steps browsable) behind it, but nothing is interactive.
function GuestGate() {
  return (
    <div
      className="absolute inset-0 z-10 flex items-start justify-center pt-10"
      data-testid="guest-gate"
    >
      <div className="sticky top-28 flex max-w-sm flex-col items-center gap-3 rounded-xl border border-primary/40 bg-surface/95 px-6 py-5 text-center shadow-xl backdrop-blur-sm">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-primary-bright">
          <Lock className="h-5 w-5" aria-hidden />
        </span>
        <p className="font-display text-lg font-semibold text-foreground">
          Sign up free to start forging
        </p>
        <p className="text-sm leading-6 text-muted">
          Every card type, three decades of frames, a live preview and AI
          that writes and paints on demand. Your cards save to your account
          and go wherever you do.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Button asChild size="sm">
            <Link href="/signup?redirectTo=/create" data-no-guard>
              Create a free account
            </Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/login?redirectTo=/create" data-no-guard>
              Sign in
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

// The two in-form AI entry points (Identity art slot, Text step) — one
// credit each; the price tag only shows when billing is on.
function AiFillButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      // The label is a sentence: it wraps on a phone instead of widening
      // the page (a nowrap button's min-content is its whole text).
      className="h-auto min-h-9 whitespace-normal border-accent/50 py-1.5 text-left text-foreground hover:border-accent"
    >
      <Sparkles className="h-4 w-4 text-accent" aria-hidden />
      {label}
      {isBillingEnabled() ? (
        <span className="ml-1 rounded-full bg-gold/15 px-1.5 py-px text-[10px] font-semibold text-gold-strong">
          1 credit
        </span>
      ) : null}
    </Button>
  );
}

// Spinner overlay shown on the live preview while an AI fill is running, so
// it's clear the card is being (re)built. It covers the preview's card box
// exactly, clipped at the same card corner (it used to be an elliptical 5 %
// that left the corners undimmed).
function CardGeneratingOverlay({
  label = "Forging…",
  landscape = false,
}: {
  label?: string;
  /** The preview is a 7:5 (Battle/Split) card. */
  landscape?: boolean;
}) {
  return (
    <div
      data-testid="card-generating-overlay"
      className={`absolute inset-0 z-[100] flex flex-col items-center justify-center gap-2 ${cardCornersClass(landscape)} bg-background/70 backdrop-blur-sm`}
      role="status"
      aria-live="polite"
    >
      <Loader2
        className="h-8 w-8 animate-spin text-primary-bright"
        aria-hidden
      />
      <span className="text-xs font-semibold uppercase tracking-wider text-muted">
        {label}
      </span>
    </div>
  );
}

/** The walker row follow's key (TODO 4.7's tall walker): it runs again when
 *  the rows cross four, the colour key changes, or the pair the card wears
 *  or will wear does (walkerPairOf — a pair picked, the switch, a cost pair
 *  on a Multicolor card). */
function walkerFollowKeyOf(
  tall: boolean,
  colors: readonly ColorIdentity[] | null | undefined,
  twoColor: boolean,
  cost: string | null | undefined,
): string {
  return `${tall}|${pickFrameColorKey(colors ?? [])}|${walkerPairOf({ colors, twoColor, cost }) ?? "-"}`;
}
