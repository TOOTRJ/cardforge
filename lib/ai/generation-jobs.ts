import "server-only";
import { buildAndStoreDeckGuide } from "@/lib/decks/guides";
import { areDeckGuidesEnabled } from "@/lib/ai/deck-ai-pause";
import { deckTypeByKey } from "@/lib/decks/deck-types";
import { formatHasBracket } from "@/lib/decks/deck-details";

import type { Json } from "@/types/supabase";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { aiArtistCredit } from "@/lib/ai/artist-credit";
import { storedAnatomyOf, type FrameAnatomyStyle } from "@/lib/cards/anatomy";
import { fitArtToWindow } from "@/lib/cards/art-fit";
import {
  createCardAction,
  updateCardAction,
  type CreateCardResult,
} from "@/lib/cards/actions";
import { getCardById } from "@/lib/cards/queries";
import type { ForcedPrivateNotice } from "@/lib/moderation/profanity";
import { isModerationLocked } from "@/lib/moderation/lock";
import { createDeckAction } from "@/lib/decks/actions";
import { listDeckCards } from "@/lib/decks/queries";
import { computeDeckAnalytics } from "@/lib/decks/analytics";
import { buildDeckBrief } from "@/lib/ai/deck-brief";
import { requireTier } from "@/lib/billing/entitlements";
import {
  generateDeckPlan,
  type AiDeckFormat,
} from "@/lib/ai/deck-design";
import { generateRemixIdentity } from "@/lib/ai/remix";
import {
  CARD_STEP_IMAGE_BUDGET_MS,
  generateImageWithFallbacks,
  generatePlainImage,
  restyleImage,
} from "@/lib/ai/image-gen";
import {
  artShapeForBackFace,
  artShapeForFace,
  type ArtFace,
  type ArtShape,
} from "@/lib/ai/art-aspect";
import {
  artPromptLadder,
  type FallbackArtInputs,
} from "@/lib/ai/art-prompt-safety";
import { discardGeneratedArt, persistGeneratedArt } from "@/lib/ai/random-art";
import { addCardAiFields, generatedCardParts, recordAiReceipt, verifiedAiClaims } from "@/lib/cards/ai-provenance-server";
import {
  logAiCall,
  type AiActionLabel,
} from "@/lib/ai/rate-limit";
import { generateRandomCard } from "@/lib/ai/random-card";
import { designCardFill } from "@/lib/ai/card-fill";
import { keptPartColourRefusal, withKeptPartColours } from "@/lib/ai/two-part-fill";
import { designSymbolsFor } from "@/lib/symbols/queries";
import { unknownSymbolFieldError } from "@/lib/symbols/card-check";
import { hasCustomSymbol } from "@/lib/symbols/symbol-token";
import type {
  CardFillField,
  CardFillLocked,
  CardFillResult,
  CardFillSteer,
} from "@/lib/ai/card-fill-shared";
import { isAllowedServerImageFetchUrl } from "@/lib/validation/card";
import { getVerifiedFrameKeys } from "@/lib/cards/frame-reviews";
import { FRAME_LIST_UNAVAILABLE_MESSAGE, isVerifiedFramesUnavailable } from "@/lib/cards/frame-list-unavailable";
import {
  colorHintsForFrame,
  resolveDeckCardFrame,
  resolveGeneratedFrame,
  designHasPublishedFrame,
  typesWithoutPublishedFrame,
  FREE_DESIGN_TYPES,
} from "@/lib/creator/frame-random";
import { frameBrief, frameColorKeysOf, frameFitOf, frameRedoNote } from "@/lib/ai/frame-brief";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { frameArtBrief } from "@/lib/ai/frame-art-brief";
import { isAiDesignKind, type AiDesignKind } from "@/lib/ai/frame-choices";
import {
  LAYOUT_TEMPLATE,
  fuseMoveNotice,
  layoutColorHints,
  layoutColorKeys,
  layoutDesignTemplate,
  layoutFrameFitOf,
  layoutFrameBrief,
  layoutLockedOf,
  layoutPrecheckError,
  layoutSteerType,
  secondHalfSharesPicture,
  secondPartCostKept,
  secondPartRulesKept,
  mergedSecondPart,
  type AiLayoutKind,
} from "@/lib/ai/layout-design";
import {
  dfcColorHints,
  dfcColorKeys,
  dfcFitOf,
  dfcFrameBrief,
  dfcLockedOf,
  dfcPrecheckError,
  dfcSteerType,
  fillBackFaceOf,
  isDfcKindFront,
  type AiDfcKind,
  type DfcFit,
} from "@/lib/ai/dfc-design";
import type { DfcIconFamily } from "@/lib/cards/dfc";
import type {
  CardBackFace,
  CardType,
  ColorIdentity,
  FrameTemplate,
  Rarity,
} from "@/types/card";
import type { DesignedCard } from "@/lib/ai/card-design";
import { getCardById as getScryfallCardById, getScryfallSet } from "@/lib/scryfall/client";
import { collectorSetCodeOf, listStampOfPrinting, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import {
  REMIX_EMBLEM_LEFT_OUT,
  REMIX_MODERATION_LEFT_OUT,
  isEmblemRemixSource,
  ownCardRemixFrame,
  ownCardTextStandIn,
  ownCardRulesText,
  remixableDeckItems,
  remixCreditsOf,
  remixSavedFrames,
  scryfallRemixMechanics,
} from "@/lib/ai/remix-mechanics";
import { cardFieldsFace, frameKindGateError, type CardKindFields } from "@/lib/cards/frame-kind-gate";
import { frameGateError, partColorGateError } from "@/lib/cards/frame-availability";
import { drawsPartColor, frameGateColors } from "@/lib/cards/part-color";
import { applyRemixNames, remixSecondHalfLayout } from "@/lib/ai/remix-names";
import { DFC_REMIX_CREDITS } from "@/lib/scryfall/dfc-import";
import { templateTakesBackBody } from "@/lib/cards/dfc";
import { runBulkCustomizeStep, type BulkCustomizeJobPlan } from "@/lib/tools/bulk-customize/step";
import { runReartStep, type ReartJobPlan } from "@/lib/tools/re-art/step";

/** A remix step priced for both faces whose double-faced frames aren't
 *  available any more (a tick withdrawn since the plan): refused, refunded. */
export const REMIX_DFC_FRAMES_GONE =
  "The double-faced frames this card was priced for aren't available any more — retry this card.";
import type { DeckFormat } from "@/types/deck";
import { withCreditedStep } from "@/lib/ai/credited-step";
import { StationGapUnfilledError, sameStationShape, stationSaveFields } from "@/lib/ai/station-design";
import { LevelerTextUnfitError, isLevelerStructureLine, sameLevelerShape } from "@/lib/ai/leveler-design";
import { PrototypeTextUnfitError, isPrototypeStructureLine, samePrototypeShape } from "@/lib/ai/prototype-design";
import { ClassCaseTextUnfitError, classCaseTextProblems, isClassStructureLine, sameClassCaseShape } from "@/lib/ai/class-case-design";
import { isMutateStructureLine, mutateDesignProblems, repairMutateText, sameMutateShape } from "@/lib/ai/mutate-design";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { isFuseStructureLine, sameFuseShape } from "@/lib/ai/fuse-design";
import { isFuseFrame } from "@/lib/cards/fuse-frame";
import { designSymbolMeanings } from "@/lib/ai/own-symbols";
import { classFrameSections } from "@/lib/cards/class-frame";
import { printsPowerToughness, withSupertypeWord } from "@/lib/cards/card-display";
import { isStationFrame } from "@/lib/cards/station-frame";
import { isLevelerFrame } from "@/lib/cards/leveler-frame";
import { isPrototypeFrame } from "@/lib/cards/prototype-frame";
import { stationPtChoiceOf } from "@/lib/creator/station-rows";
import { getCardCapacity } from "@/lib/cards/capacity";
import { describeCapacity, remainingCapacity } from "@/lib/billing/capacity-copy";
import {
  AI_FAILURE_COPY,
  aiFailureMessage,
  classifyProviderError,
  designFailureKind,
  type AiFailureKind,
} from "@/lib/ai/failure";
import { DesignNotUsableError, designFreshly } from "@/lib/ai/design-variety";
import { recentAiTitles } from "@/lib/ai/recent-designs";
import {
  OWNER_JOB_COLUMNS,
  PENDING_BACK_STEP_LABEL,
  PENDING_STEP_LABEL,
  earnedStepLabel,
} from "@/lib/ai/job-privacy";

// ---------------------------------------------------------------------------
// AI generation jobs — the batch pipeline behind deck generation, deck
// remixes and the single-card / per-field flows (the set kind was removed
// with the sets feature on 2026-09-22).
//
// A job is a persisted plan the CLIENT advances one HTTP step at a time
// (there is no queue/worker in this stack; see migration 0059):
//
//   PLAN  (create*Job): one design call for every card (single batch =
//         cross-card cohesion), then the target deck is created/loaded and
//         the job row written with one step per card (+ the guide).
//   STEP  (runNextJobStep): paint one card's art, then create the card WITH
//         it in one insert (#722: no card row before its paid picture).
//         Steps are retry-safe: a step that holds a card (one a job planned
//         before that created) only redoes that card's art.
//
// Credits: 1 per card, spent as each card step completes (same
// "generate_deck" ledger reason as the legacy route). Free when billing is
// disabled.
// ---------------------------------------------------------------------------


type JobStepStatus = "pending" | "running" | "done" | "failed";
// RATE_LIMITED (Bulk Customize): not a failure — the step went back to
// "pending" because a per-minute quota (Scryfall's art imports, uploads) is
// spent; the runner waits `retry_after_seconds` and runs it again.
type JobStepErrorCode = "CARD_CAPACITY" | "INSUFFICIENT_CREDITS" | "RATE_LIMITED";

export type JobStep = {
  key: string;
  label: string;
  status: JobStepStatus;
  /** Set once the step's card row exists — retries then skip creation. */
  card_id?: string;
  error?: string;
  /** Set when the failure is a PLAN LIMIT rather than a hiccup — the client
   *  stops the run and opens the matching upgrade prompt instead of
   *  retrying into the same wall (the saved-card cap or an empty balance). */
  error_code?: JobStepErrorCode | null;
  /** Stamped by claim_job_step when the step flips to "running"; a claim
   *  older than 5 minutes is treated as dead and may be reclaimed. */
  claimed_at?: string | null;
  /** The ledger ref of the charge attempt that COMPLETED this step
   *  ("spend:{jobId}:{stepKey}:{uuid}"), stamped on a charged "done".
   *  patch_job_step settles that ledger row (credit_ledger.settled_at,
   *  migration 0106) in the same transaction as the done-write; the
   *  reconcile-credits cron refunds any aged UNSETTLED spend (crashed
   *  attempt, superseded duplicate) without reading job rows. Null when the
   *  winning attempt didn't charge (admin / billing off). */
  spend_ref?: string | null;
  /** card_fill only: the generated fields, poured into the open creator
   *  form by the client (nothing is inserted into `cards`). */
  fill?: CardFillResult | null;
  /** How many times this step has run. Each run sends a DIFFERENT art
   *  prompt (lib/ai/art-prompt-safety.ts) — the moderation filter refuses
   *  the same prompt every time, so a plain retry could never succeed. */
  attempts?: number | null;
  /** The credits this step reserves when it runs, where that isn't one: a
   *  deck remix of a double-faced printing (TODO 5.4, owner Q4: two
   *  pictures, two credits). The client's cost projections read it; absent
   *  = one (every older job). */
  credits?: number;
  /** Why a FAILED step failed, as one of the user-facing kinds
   *  (lib/ai/failure.ts) — the client words its message from it. Null on a
   *  step that succeeded (a retry clears it). */
  failure?: AiFailureKind | null;
  /** The credits a FAILED attempt returned to the user (withCreditedStep's
   *  refund) — 0 when nothing was taken (admin, billing off, a reserve that
   *  never landed). The client says "your credit was returned" only from
   *  this, never by assumption. */
  refunded?: number | null;
  /** A failed attempt's refund that didn't land in-process: the reconcile
   *  sweep returns it (same idempotency key — never twice). */
  refund_pending?: boolean | null;
  /** The gateway model that painted this step's picture(s) — the default
   *  or its backup (lib/ai/image-gen.ts generatePlainImage; owner
   *  2026-10-28). Analytics only: nothing reads it to decide anything.
   *  Two pictures painted by two models read "a + b". */
  image_model?: string | null;
  /** On a DONE step whose card was saved private instead of public because
   *  its text holds strong language (owner policy 2026-10-28,
   *  lib/moderation/profanity.ts — the card action's notice, passed on):
   *  the runner says so. Absent on every other step. */
  forced_private?: ForcedPrivateNotice | null;
  /** Bulk Customize: a DONE card's one line of what didn't go as asked
   *  (saved without its art, not linked to its deck entry). */
  note?: string | null;
  /** Bulk Customize: on a step put back to "pending" (error_code
   *  RATE_LIMITED), how long the runner waits before running it again. */
  retry_after_seconds?: number | null;
  /** Re-art deck: on a DONE step that re-rolled a card, the ADDRESS of the
   *  earlier picture it kept in the card's place — what an undo of the run
   *  puts back (an address, not the kept row's id: a picture kept again
   *  under another row is still found). */
  kept_art?: string | null;
  /** Re-art deck: true when the step LINKED a card to its deck entry — it
   *  made the card from a real card, or linked again one an earlier run
   *  made. Only such a step's undo puts the real card back. */
  linked?: boolean;
  /** Re-art deck: true on a DONE step that put a new picture on its card
   *  (a step that left the card as it was is done too) — what an undo of the
   *  run reads. */
  painted?: boolean;
};

export type GenerationJobRow = {
  id: string;
  owner_id: string;
  kind: "deck" | "deck_remix" | "card" | "card_remix" | "card_fill" | "bulk_customize" | "deck_reart";
  /** "done" = every step succeeded; "done_with_errors" = finished with a mix
   *  of successes and failures (retryable); "failed" = nothing succeeded. */
  status: "generating" | "done" | "done_with_errors" | "failed" | "cancelled";
  request: Record<string, unknown>;
  plan:
    | DeckJobPlan
    | DeckRemixJobPlan
    | CardJobPlan
    | CardRemixJobPlan
    | CardFillJobPlan
    | BulkCustomizeJobPlan
    | ReartJobPlan
    | null;
  steps: JobStep[];
  deck_id: string | null;
  error: string | null;
};

/** A job as its OWNER's session reads it (migration 0163): every column
 *  but `plan`, which only the service role reads (lib/ai/job-privacy.ts). */
export type GenerationJobView = Omit<GenerationJobRow, "plan">;

/** Single-card job (migration 0061): the card text is designed at plan time
 *  (fast), the one step creates + paints it. Replaced the synchronous
 *  /api/ai/random-card request, which ran 60–90s and got cut + re-run at the
 *  infra layer (double charge, client-side "failure"; observed 2026-07-11). */
type CardJobPlan = {
  card: DesignedCard;
  style: string | null;
  /** Resolved after text generation (depends on final colors); null = the
   *  creator's era default for the type. */
  frame_template: string | null;
  /** Deck-aware design: the step adds the finished card to this deck. */
  deck_id?: string | null;
  /** The step's designed label (its title), written when the step is done
   *  (lib/ai/job-privacy.ts) — until then the step reads a placeholder.
   *  Absent on plans made before it. */
  step_labels?: Record<string, string>;
};

/** RETIRED 2026-09-16 (owner decision): the image-to-image "Remix with AI"
 *  job. The kind stays in the union so historical rows still list; no new
 *  jobs of this kind are created and a leftover pending step fails cleanly. */
type CardRemixJobPlan = {
  card_id: string;
  style: string;
  theme: string | null;
};

/** Per-field generation INTO the open creator (migration 0089): the wanted
 *  fields are designed at plan time around the user's pinned values; the
 *  one step paints the art when it was wanted and hands everything back on
 *  the step (`JobStep.fill`). No card row is ever created by this kind. */
type CardFillJobPlan = {
  want: CardFillField[];
  fields: CardFillResult;
  art_prompt: string;
  style: string | null;
  /** Resolved when the card type was generated (create only). */
  frame_template: string | null;
  /** The face the art is painted for (TODO 4.48b), set only on a fill that
   *  wants the art: the frame — the one this plan resolved when the TYPE is
   *  generated, else the creator's current frame (`artFrame`) — with the
   *  card's colours and type words as the fill leaves them. Only the
   *  picture's shape reads it; absent on every plan made before it. */
  art_face?: {
    template: string | null;
    color_identity: string[];
    card_type: string | null;
    supertype: string | null;
    cost: string | null;
  };
  /** Deck-aware design (Pro): the client links the card to this deck. */
  deck_id: string | null;
  /** Art direction appended to the art prompt (the dialog's style preset,
   *  the frame's look). Absent when there is none, and on older plans. */
  art_brief?: string;
  /** Frame-first: the card was kept on another frame than the one picked
   *  (lib/ai/frame-brief.ts frameMoveNotice) — handed to the creator with
   *  the fill, which tells the maker. Absent otherwise. */
  frame_notice?: string;
  /** A double-faced card's BACK picture (the AI dialog, PR 3): painted by
   *  the job's second step (`fill:1`, one credit of its own) from its own
   *  prompt, in its own body's window, with its body's art direction.
   *  Absent on every other plan — and on a double-faced fill that doesn't
   *  paint (one step, as ever). */
  back_art?: {
    prompt: string;
    face: {
      template: string;
      color_identity: string[];
      card_type: string | null;
      supertype: string | null;
      cost: string | null;
    };
    brief?: string;
  };
  /** Each step's designed label ("Title", "Front // Back", the back's
   *  title), written when that step is done (lib/ai/job-privacy.ts) —
   *  until then a placeholder. Absent on plans made before it. */
  step_labels?: Record<string, string>;
};

/** The step key of a double-faced fill's BACK picture (PR 3). */
export const FILL_BACK_STEP_KEY = "fill:1";


type DeckJobPlan = {
  deck_title: string;
  strategy: string;
  theme: string;
  style: string | null;
  /** The deck's own format — add-mode inherits it, so any of the twelve. */
  format: string;
  cards: DesignedCard[];
  /** Parallel to cards: skeleton role + deck_cards quantity. */
  roles: string[];
  quantities: number[];
};

type DeckRemixPlanEntry = {
  board: string;
  quantity: number;
  name: string;
  /** Custom-card source (image-to-image restyle allowed). */
  card_id: string | null;
  /** Real-card source — mechanics come from Scryfall oracle data; art is
   *  generated FRESH from a text description (never from the scan). */
  scryfall_id: string | null;
  /** The credits the step reserves (TODO 5.4): 2 for a double-faced
   *  printing landing on its bodies — both faces painted (owner Q4) —
   *  decided at plan time (lib/ai/remix-estimate.ts) so the estimate, the
   *  pre-check and the reserve agree; absent = 1 (every older plan). A
   *  one-credit entry is remixed ONE-FACED whatever its printing. */
  credits?: number;
};

type DeckRemixJobPlan = {
  deck_title: string;
  style: string;
  theme: string | null;
  entries: DeckRemixPlanEntry[];
  /** Entries beyond the caller's batch cap, reported in the UI. */
  skipped: number;
};



/** The AI deck cover, RETIRED (TODO DK6.3, owner decision D12): a deck with
 *  no upload shows a built-in background (lib/decks/cover.ts). No job is
 *  planned with this step any more; a job planned before the change may
 *  still hold one, pending — it completes without an image call (see
 *  retiredCoverStep). The key stays so those jobs finish cleanly. */
const COVER_STEP_KEY = "cover";
/** Free "how to play" guide written after the cards (deck jobs only). */
const GUIDE_STEP_KEY = "guide";





export async function getGenerationJob(
  jobId: string,
): Promise<GenerationJobView | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_generation_jobs")
    .select(OWNER_JOB_COLUMNS)
    .eq("id", jobId)
    .maybeSingle();
  return (data as unknown as GenerationJobView) ?? null;
}

export type RunStepResult =
  | {
      ok: true;
      job: GenerationJobRow;
      /** True when nothing was claimable because another request is mid-run
       *  on the wanted step — the client should poll, not re-execute. */
      inFlight?: boolean;
    }
  | { ok: false; error: string };

/**
 * Execute one step of a job: the given `stepKey`, or the first pending step.
 * The step is CLAIMED atomically first (pending → running, migration 0066),
 * so concurrent requests — parallel workers, a retry racing a still-running
 * attempt, a second tab — can never execute the same step twice. Persists
 * the outcome via patch_job_step. A card step paints first and creates its
 * card with the picture; a step whose card exists (planned before #722)
 * only redoes that card's art.
 */
export async function runNextJobStep(
  jobId: string,
  stepKey?: string,
): Promise<RunStepResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to continue generation." };

  // Ownership gate through the user's OWN session (RLS: owners read only
  // their jobs). Everything after this writes with the service role, so
  // this read is what keeps one user from stepping another user's job.
  const owned = await getGenerationJob(jobId);
  if (!owned || owned.owner_id !== user.id) {
    return { ok: false, error: "Job not found." };
  }

  const claim = await claimJobStep(jobId, stepKey);
  if (!claim.ok) return claim;
  const job = claim.job;
  if (!claim.stepKey) {
    // Nothing claimable: the job is finished/cancelled, the wanted step is
    // done, or it's running in another request (report that so the client
    // polls instead of counting a failure).
    // Only a live job can have a step legitimately mid-run elsewhere — a
    // cancelled job's leftover "running" marker must not send the client
    // into a poll loop that can never resolve.
    const live = job.status === "generating";
    const wanted = stepKey
      ? job.steps.find((step) => step.key === stepKey)
      : undefined;
    const inFlight =
      live &&
      (stepKey
        ? wanted?.status === "running"
        : job.steps.some((step) => step.status === "running"));
    return { ok: true, job, inFlight: inFlight || undefined };
  }

  const step = job.steps.find((s) => s.key === claim.stepKey)!;
  const stepIndex = Number(step.key.split(":")[1]);

  // From here the step is OURS ("running") — every exit path below must go
  // through patchJobStep so it can't be left stranded mid-claim. Executor
  // throws are converted to a failed step for the same reason (credits are
  // refunded inside the executors before anything rethrows).
  let result: JobStep;
  try {
    result = await executeJobStep(user.id, job, step, stepIndex);
  } catch (error) {
    // The internal text goes to the log, never to the user (it used to be
    // the step's error verbatim). Any credit was refunded inside the
    // executor's withCreditedStep before the throw reached here, which
    // records what it returned on the error (refunded / refund_pending) so
    // the user is told the truth about it.
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`[ai:step] job ${jobId} step ${step.key} threw: ${detail.slice(0, 300)}`);
    const outcome = (error && typeof error === "object" ? error : {}) as {
      refunded?: number;
      refund_pending?: boolean;
    };
    result = {
      ...step,
      status: "failed",
      error: AI_FAILURE_COPY.step_failed,
      failure: "step_failed",
      spend_ref: null,
      refunded: outcome.refunded ?? null,
      refund_pending: outcome.refund_pending ?? null,
    };
  }
  // A step's designed title is its label once it is DONE — paid for — and
  // never before (lib/ai/job-privacy.ts).
  if (result.status === "done") {
    const earned = earnedStepLabel(job.plan, result.key);
    if (earned) result = { ...result, label: earned };
  }
  if (result.status === "failed") {
    console.warn(
      `[ai:step] job ${jobId} (${job.kind}) step ${step.key} failed: ${result.failure ?? result.error_code ?? "unclassified"}${
        result.refunded ? `, refunded ${result.refunded}` : ""
      }`,
    );
  }
  return patchJobStep(jobId, result);
}

async function executeJobStep(
  userId: string,
  job: GenerationJobRow,
  step: JobStep,
  stepIndex: number,
): Promise<JobStep> {
  // Card jobs have no deck target — the plan is the whole contract.
  const isCardKind =
    job.kind === "card" ||
    job.kind === "card_remix" ||
    job.kind === "card_fill" ||
    // A Bulk Customize batch has no deck of its own (each card links to
    // the entry it came from).
    job.kind === "bulk_customize" ||
    // Nor a Re-art run (its deck is in its plan; the job row names none, so
    // no deck surface takes it for a deck generation).
    job.kind === "deck_reart";
  if (!job.plan || (!isCardKind && !job.deck_id)) {
    return { ...step, status: "failed", error: "Job has no plan — recreate it." };
  }

  if (step.key === COVER_STEP_KEY) {
    return retiredCoverStep(step);
  }
  if (step.key === GUIDE_STEP_KEY) {
    return runGuideStep(job, step);
  }
  switch (job.kind) {
    case "deck": {
      const plan = job.plan as DeckJobPlan;
      const card = plan.cards[stepIndex];
      return card
        ? runDeckCardStep(userId, job, step, plan, stepIndex)
        : { ...step, status: "failed", error: "Missing card plan." };
    }
    case "deck_remix": {
      const plan = job.plan as DeckRemixJobPlan;
      const entry = plan.entries[stepIndex];
      return entry
        ? runDeckRemixStep(userId, job, step, plan, entry)
        : { ...step, status: "failed", error: "Missing entry plan." };
    }
    case "card":
      return runSingleCardStep(userId, job.id, step, job.plan as CardJobPlan);
    case "card_remix":
      return {
        ...step,
        status: "failed",
        error:
          "AI remix has been retired — open the card and use Remix, then Generate with AI.",
      };
    case "card_fill":
      // A double-faced fill's back picture is its own step (PR 3).
      return step.key === FILL_BACK_STEP_KEY
        ? runCardFillBackStep(userId, job, step, job.plan as CardFillJobPlan)
        : runCardFillStep(userId, job.id, step, job.plan as CardFillJobPlan);
    case "bulk_customize":
      // The beta tool's batch (migration 0186): one card a step, every
      // input re-read and re-planned by the step itself.
      return runBulkCustomizeStep(userId, job.id, job.plan, step, stepIndex, {
        gameSystemId: activeGameSystemId,
        artistCredit: aiArtistCredit,
      });
    case "deck_reart":
      // The Re-art deck beta tool (migration 0191): one card of the deck a
      // step, built on the Bulk Customize core.
      return runReartStep(userId, job.id, job.plan, step, stepIndex, {
        gameSystemId: activeGameSystemId,
        artistCredit: aiArtistCredit,
      });
    default:
      return { ...step, status: "failed", error: "Unknown job kind." };
  }
}

/** Atomically claim a step (pending/stale-running → running) via the
 *  row-locking claim_job_step RPC (migration 0066). Returns the freshly
 *  written job plus the claimed key, or stepKey null when nothing was
 *  claimable (finished job, done step, or a live run elsewhere). */
async function claimJobStep(
  jobId: string,
  stepKey?: string,
): Promise<
  | { ok: true; job: GenerationJobRow; stepKey: string | null }
  | { ok: false; error: string }
> {
  // Service role: job rows are no longer owner-writable (migration 0073) —
  // ownership is checked by the caller BEFORE this runs (runNextJobStep
  // reads the job through the user's RLS-scoped session first).
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("claim_job_step", {
    p_job_id: jobId,
    p_step_key: stepKey ?? null,
  });
  if (error?.code === "23505") {
    // Re-opening a finished Re-art run while another run of its deck is
    // live (0191's one-live-run-per-deck index).
    return { ok: false, error: "Another run of this deck is painting — wait for it, then try again." };
  }
  if (error || !data) {
    return { ok: false, error: "Job not found." };
  }
  const payload = data as unknown as {
    job: GenerationJobRow;
    step_key: string | null;
  };
  if (!payload.job) {
    return { ok: false, error: "Job not found." };
  }
  return { ok: true, job: payload.job, stepKey: payload.step_key };
}


type GeneratedCardStepConfig = {
  /** credit_ledger reason for this step's 1-credit charge. */
  reason: string;
  /** card_ai_calls label logged before the paint half. */
  artLogAction: AiActionLabel;
  card: DesignedCard;
  artPrompt: string;
  /** Style line for the safe fallback prompt (attempt 3+). */
  style?: string | null;
  /** Flow-specific createCardAction fields layered over the shared mapping
   *  (frame lock, deck linkage, supertype overrides). Validated by the
   *  action's zod schema like every other create. */
  createExtras?: Record<string, unknown>;
  /** Runs once, right after the card row first exists (e.g. pointing the
   *  deck entry at the right board/quantity). Never re-runs on a repaint. */
  afterCreate?: (cardId: string) => Promise<void>;
};

/**
 * THE card step — shared by single-card and deck generation so the
 * pipeline can't drift between flows (it had: three copies with different
 * refund coverage). Charge → PAINT → create the card WITH its art in one
 * insert (owner 2026-11-02, #722), with the credit wrapper refunding any
 * failed attempt. Its text is the plan's — designed before any charge — so
 * no row holds it until the picture it was paid for exists: a paint that
 * fails saves nothing (the text was never readable unpaid; before, a card
 * created first kept its text through a refunded paint). A step whose card
 * already exists (a job planned before this) only re-paints that card.
 */
async function runGeneratedCardStep(
  userId: string,
  jobId: string,
  step: JobStep,
  config: GeneratedCardStepConfig,
): Promise<JobStep> {
  // A step that still has to CREATE its card needs a free slot. Check before
  // reserving a credit: at the cap every remaining step would fail the same
  // way, and the client stops the run on this code instead of churning
  // reserve → fail → refund for each one.
  if (!step.card_id) {
    const capacity = await getCardCapacity();
    if (capacity && remainingCapacity(capacity) === 0) {
      return {
        ...step,
        status: "failed",
        error: describeCapacity(capacity, 1)?.message ?? "Your saved-card limit is full.",
        error_code: "CARD_CAPACITY",
        spend_ref: null,
      };
    }
  }
  return withCreditedStep(userId, jobId, 1, config.reason, step, async () => {
    const card = config.card;
    // Every run rewords the art prompt (moderation refuses identical text),
    // and a refusal walks straight to the next rung inside this step.
    const attempt = (step.attempts ?? 0) + 1;
    const prompts = artPromptLadder(attempt, config.artPrompt, fallbackInputsFor(card, config.style));

    if (step.card_id) {
      // A card a job planned before paint-first created and never painted:
      // the picture's shape is the window of the frame it was SAVED on.
      const cardId = step.card_id;
      const shape = await generatedCardArtShape(cardId, generatedCardArtFace(card, config.createExtras));
      await logAiCall(userId, config.artLogAction);
      const published = await paintAndPublishCard(cardId, prompts, shape);
      if (!published.ok) {
        return {
          ...step,
          status: "failed",
          card_id: cardId,
          attempts: attempt,
          error: published.error,
          failure: published.failure,
        };
      }
      return {
        ...step,
        status: "done",
        card_id: cardId,
        attempts: attempt,
        error: undefined,
        image_model: published.model,
        ...(published.forcedPrivate ? { forced_private: published.forcedPrivate } : {}),
      };
    }

    const gameSystemId = await activeGameSystemId();
    if (!gameSystemId) {
      return { ...step, status: "failed", error: "No game system configured." };
    }

    // A card that lands on a STATION frame (TODO 4.27a, PR 3) saves as the
    // creator saves a new one: the canonical text beside its rows
    // (`face_content.station`), the power / toughness on the tier the
    // text plates. Null for every other card — the payload is then what
    // it always was (stationSaveFields; a Spacecraft with no tier never
    // lands there: resolveGeneratedFrame).
    const extras = config.createExtras ?? {};
    const station = stationSaveFields({
      template: (extras.frame_style as { template?: string } | undefined)?.template,
      rulesText: card.rules_text,
      hasPt: printsPowerToughness({
        cardType: card.card_type,
        supertype: (extras.supertype as string | undefined) ?? card.supertype,
        subtypes: card.subtypes,
        power: card.power,
        toughness: card.toughness,
      }),
    });
    const payload = {
      title: card.title,
      game_system_id: gameSystemId,
      cost: card.cost ?? undefined,
      color_identity: card.color_identity,
      supertype: card.supertype ?? undefined,
      card_type: card.card_type,
      subtypes: card.subtypes,
      // A token prints a black set symbol, never a rarity: a NEW token
      // saves as common whatever the designer said (owner decision
      // 2026-09-29, TODO 3b.15) — the creator's rule. The token kind
      // hides the rarity chips, so a token saved rare here could never
      // be set back in the creator.
      rarity: card.card_type === "token" ? "common" : card.rarity,
      rules_text: card.rules_text ?? undefined,
      ...(station ?? {}),
      flavor_text: card.flavor_text ?? undefined,
      power: card.power ?? undefined,
      toughness: card.toughness ?? undefined,
      loyalty: card.loyalty ?? undefined,
      defense: card.defense ?? undefined,
      visibility: "private",
      artist_credit: await aiArtistCredit(),
      ...config.createExtras,
    };

    // The save's cheap refusals before a paid picture (the capacity check
    // ran before the reserve): a frame the card can't be saved on fails the
    // step as the create would — the same words, refunded — with no paint.
    const refusal = await generatedCardSaveRefusal(userId, payload);
    if (refusal) {
      return { ...step, status: "failed", attempts: attempt, error: refusal, failure: "save_failed" };
    }

    // The picture first, in the shape of the art window of the frame the
    // card is created on (TODO 4.48b) — stored (moderation scan included,
    // persistGeneratedArt) before any card row exists.
    await logAiCall(userId, config.artLogAction);
    const painted = await paintGeneratedArt(
      prompts,
      artShapeForFace(generatedCardArtFace(card, config.createExtras)),
    );
    if (!painted.ok) {
      return { ...step, status: "failed", attempts: attempt, error: painted.error, failure: painted.failure };
    }

    // …then the card WITH it, as main's paintAndPublishCard left it: the
    // art, its automatic fit (TODO 3b.18: the window filled, centred) and
    // public — the action's rules still decide what is stored (the
    // strong-language rule keeps it private and says so, `forcedPrivate`),
    // and its deferred bake is the card's one bake.
    const result = await createCardAction(
      { ...payload, art_url: painted.url, art_position: fitArtToWindow(), visibility: "public" },
      // A card designed for a deck (its createExtras' deck_id) joins it as
      // the AI's (deck_cards.source, migration 0144).
      { redirectAfterCreate: false, deckEntry: { source: "ai_generate" } },
    );
    if (!result.ok) {
      // No card holds the picture: it goes (best effort, never throws).
      await discardGeneratedArt(userId, painted.url);
      return {
        ...step,
        status: "failed",
        attempts: attempt,
        error: createFailureMessage(result),
        failure: "save_failed",
        // The DB trigger (migration 0104) can still say no when parallel
        // steps race for the last slot — same code, same client handling.
        error_code: result.reason === "capacity" ? "CARD_CAPACITY" : undefined,
      };
    }
    const cardId = result.cardId;
    // The card AI wrote whole (TODO CP1, migration 0162): every text part
    // it has is the AI's — until the maker rewrites one. Its picture is
    // marked by the database from the address it was created with. The plan
    // is read from a job row its OWNER may insert (0059), so a part is
    // marked only where the receipt the server kept when it designed the
    // card (createCardGenerationJob / createDeckGenerationJob) holds the
    // plan's text.
    await addCardAiFields(cardId, userId, await verifiedAiClaims(userId, generatedCardParts(payload), card));
    await config.afterCreate?.(cardId);
    // A card the action kept private for the strong language in its text
    // (lib/moderation/profanity.ts) says so on its step.
    return {
      ...step,
      status: "done",
      card_id: cardId,
      attempts: attempt,
      error: undefined,
      image_model: painted.model,
      ...(result.forcedPrivate ? { forced_private: result.forcedPrivate } : {}),
    };
  });
}

/** The face a generated card is CREATED as, for its picture's shape: the
 *  designed card with the flow's create-time frame and supertype (no
 *  template = the default frame, as the card then draws). */
function generatedCardArtFace(card: DesignedCard, extras?: Record<string, unknown>): ArtFace {
  const frameStyle = extras?.frame_style as { template?: unknown } | undefined;
  const supertype = extras?.supertype;
  return {
    template: typeof frameStyle?.template === "string" ? frameStyle.template : null,
    colorIdentity: card.color_identity,
    cardType: card.card_type,
    supertype: typeof supertype === "string" ? supertype : card.supertype,
    cost: card.cost,
  };
}

/** The shape a generated card's picture is painted in (TODO 4.48b). A
 *  retried step whose card already exists reads the card back: the frame it
 *  was SAVED on is the window (a deck card's frame is resolved only by the
 *  attempt that created it). A row that can't be read paints for `created`. */
async function generatedCardArtShape(existingCardId: string | null, created: ArtFace): Promise<ArtShape> {
  if (!existingCardId) return artShapeForFace(created);
  const supabase = await createClient();
  const { data } = await supabase
    .from("cards")
    .select("frame_style, color_identity, card_type, supertype, cost")
    .eq("id", existingCardId)
    .maybeSingle();
  const row = data as
    | {
        frame_style?: { template?: unknown } | null;
        color_identity?: string[] | null;
        card_type?: string | null;
        supertype?: string | null;
        cost?: string | null;
      }
    | null;
  if (!row || typeof row.card_type !== "string") return artShapeForFace(created);
  return artShapeForFace({
    template: typeof row.frame_style?.template === "string" ? row.frame_style.template : null,
    colorIdentity: row.color_identity ?? null,
    cardType: row.card_type,
    supertype: row.supertype ?? null,
    cost: row.cost ?? null,
  });
}

/** What the safe fallback prompt may use: only the card's identity. */
function fallbackInputsFor(card: DesignedCard, style?: string | null): FallbackArtInputs {
  return {
    title: card.title,
    typeLine: [card.supertype, card.card_type, card.subtypes?.length ? `— ${card.subtypes.join(" ")}` : null]
      .filter(Boolean)
      .join(" "),
    colors: card.color_identity,
    style: style ?? null,
  };
}

// ---------------------------------------------------------------------------
// Single-card generation (the "Generate a card with AI" dialog)
// ---------------------------------------------------------------------------

export type CreateCardJobInput = {
  theme?: string;
  style?: string;
  cardType?: CardType;
  /** "random" or a specific published frame for the chosen type. */
  frame?: "random" | FrameTemplate;
  rarity?: Rarity;
  /** Pro: design the card FOR this deck (owner's) — the deck is analyzed
   *  and briefed to the designer, and the finished card is added to it. */
  deckId?: string;
};

type OwnedDeckContext = {
  deck: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    format: string;
    cover_url: string | null;
    deck_type: string | null;
    bracket: number | null;
  };
  items: Awaited<ReturnType<typeof listDeckCards>>;
  context: {
    title: string;
    description: string | null;
    hasCommander: boolean;
    cards: { name: string; type_line: string | null; rules_text: string | null }[];
  };
};

/** The caller's deck + its cards in the shape the designers read. Null when
 *  the deck doesn't exist or isn't theirs (RLS hides other users' private
 *  decks; public ones are rejected by the owner check). Shared with the
 *  card-ideas route. */
export async function loadOwnedDeckContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  deckId: string,
  userId: string,
): Promise<OwnedDeckContext | null> {
  const { data } = await supabase
    .from("decks")
    .select("id, slug, title, description, format, cover_url, owner_id, deck_type, bracket")
    .eq("id", deckId)
    .maybeSingle();
  if (!data || data.owner_id !== userId) return null;
  const items = await listDeckCards(data.id);
  return {
    deck: data,
    items,
    context: {
      title: data.title,
      description: data.description,
      hasCommander: items.some((item) => item.entry.board === "commander"),
      // The deck's dungeons are no cards of the deck (TODO 4.86 PR 5: never
      // counted, never in its brief).
      cards: items.filter((item) => item.entry.board !== "dungeon").map((item) => ({
        name: item.card?.title ?? item.entry.name,
        type_line:
          item.entry.type_line ??
          (item.card
            ? [item.card.supertype, item.card.card_type, ...(item.card.subtypes ?? [])]
                .filter(Boolean)
                .join(" ")
            : null),
        rules_text: item.card?.rules_text ?? null,
      })),
    },
  };
}

export type CreateCardJobResult =
  | { ok: true; job: GenerationJobView }
  /** `code`: a station fill whose empty tier came back empty (no job,
   *  nothing charged), or the kind of a plan-time design failure
   *  (lib/ai/failure.ts) — nothing is reserved at plan time, so its message
   *  always says no credits were used. */
  | { ok: false; error: string; code?: "STATION_TIER_UNFILLED" | "LEVELER_TEXT_UNFIT" | "PROTOTYPE_TEXT_UNFIT" | "CLASS_CASE_TEXT_UNFIT" | AiFailureKind };

/** A card or fill plan refused because the verified frame list couldn't be
 *  read (lib/cards/frame-list-unavailable.ts): before any AI call, nothing
 *  reserved. */
const FRAME_LIST_UNAVAILABLE_PLAN = `${FRAME_LIST_UNAVAILABLE_MESSAGE} No credits were used.`;

/** The verified combos a plan or a step resolves frames against, or null
 *  when the list can't be read right now — never an empty set standing for
 *  "nothing is published" (the reader logged the failure). A step that gets
 *  null fails with FRAME_LIST_UNAVAILABLE_MESSAGE (before its reserve, or
 *  refunded by withCreditedStep). */
async function verifiedKeysOrNull(): Promise<Set<string> | null> {
  try {
    return new Set(await getVerifiedFrameKeys());
  } catch (err) {
    if (isVerifiedFramesUnavailable(err)) return null;
    throw err;
  }
}

/** A plan-time design failure: its kind, logged with the raw detail
 *  (server only), and the user's sentence. Nothing was reserved. */
/** The face a designed card resolves its frame by. */
function designedFace(card: DesignedCard) {
  return {
    cardType: card.card_type,
    supertype: card.supertype,
    subtypes: card.subtypes,
    title: card.title,
    rulesText: card.rules_text,
    flavorText: card.flavor_text,
    power: card.power,
    toughness: card.toughness,
  };
}

/** The plan route runs at 300 s: a redesign (a repeated title, a type with
 *  no frame) is made only when the first design took under this — the
 *  second call, the frame resolve and the insert then still fit. */
const PLAN_REDESIGN_MAX_FIRST_MS = 100_000;
const planRedesignFits = (firstMs: number) => firstMs < PLAN_REDESIGN_MAX_FIRST_MS;

function planDesignFailure(
  error: unknown,
  label: string,
): { ok: false; error: string; code: AiFailureKind } {
  const detail = error instanceof Error ? error.message : String(error);
  const unreadable =
    (error instanceof Error && error.name === "AiOutputError") ||
    (error instanceof Error && error.name === "AI_NoObjectGeneratedError");
  const code: AiFailureKind = error instanceof DesignNotUsableError
    ? "type_unavailable"
    : unreadable
      ? "design_unreadable"
      : designFailureKind(classifyProviderError(detail));
  console.error(`[ai:design] ${label} plan failed (${code}): ${detail.replace(/\s+/g, " ").slice(0, 300)}`);
  return { ok: false, error: aiFailureMessage(code), code };
}

/** PLAN a single-card job: one fast text call designs the card; the art +
 *  save happen in the job's one step so no HTTP request runs long. */
export async function createCardGenerationJob(
  input: CreateCardJobInput,
): Promise<CreateCardJobResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to generate a card." };

  // Deck-aware design (Pro): brief the designer with the deck's colors,
  // curve, type mix and card list so the card fills a real gap, and remember
  // the deck so the step adds the card to it. Gated here as well as in the
  // route — this function is the only path that reads someone's deck.
  let deckContext: OwnedDeckContext | null = null;
  let deckBrief: ReturnType<typeof buildDeckBrief> | null = null;
  if (input.deckId) {
    await requireTier("pro");
    deckContext = await loadOwnedDeckContext(await createClient(), input.deckId, user.id);
    if (!deckContext) return { ok: false, error: "Deck not found or not yours." };
    deckBrief = buildDeckBrief({
      title: deckContext.deck.title,
      description: deckContext.deck.description,
      format: deckContext.deck.format,
      cards: deckContext.context.cards,
      analytics: computeDeckAnalytics(deckContext.items),
    });
  }

  // When the user locked a specific frame, steer generation toward a color
  // that frame actually has published art for (same logic as the legacy
  // random-card route). A deck brief's dominant color steers the same way
  // when the frame is left random. A list that can't be read refuses the
  // plan before any AI call — never a design steered as if nothing were
  // published.
  const verifiedKeys = await verifiedKeysOrNull();
  if (!verifiedKeys) return { ok: false, error: FRAME_LIST_UNAVAILABLE_PLAN };
  let colorHint: ColorIdentity | undefined = deckBrief?.colorHint;
  if (input.frame && input.frame !== "random" && input.cardType) {
    const hints = colorHintsForFrame(input.cardType, input.frame, verifiedKeys);
    if (hints.length > 0) {
      colorHint = hints[Math.floor(Math.random() * hints.length)];
    }
  }

  await logAiCall(user.id, "generate_random_card");
  // Never the same card twice (2026-10-28): a fresh spark per design and the
  // user's recent AI titles named as off-limits; a repeat title is designed
  // again once, here, before anything is reserved (lib/ai/design-variety.ts).
  // The maker's own live symbols, only while the tool is open to them (new
  // pips PR 6): none = main's prompt and lint.
  const [recent, ownSymbols] = await Promise.all([recentAiTitles(user.id), designSymbolsFor(user.id)]);
  const avoidTypes = typesWithoutPublishedFrame(verifiedKeys);
  let card: DesignedCard;
  try {
    card = await designFreshly(
      recent,
      (variety) =>
        generateRandomCard({
          theme: input.theme,
          style: input.style,
          cardType: input.cardType,
          rarity: input.rarity,
          colorHint,
          context: deckBrief?.context,
          variety,
          avoidTypes,
          ...(ownSymbols.length > 0 ? { ownSymbols } : {}),
        }),
      (designed) => designed.title,
      {
        // A type the user didn't ask for that has no published frame in the
        // design's own colour (the designer was told to avoid the types
        // with none at all) is designed again, never saved.
        acceptable: (designed) =>
          Boolean(input.cardType) ||
          designHasPublishedFrame(
            { cardType: designed.card_type, colorIdentity: designed.color_identity, face: designedFace(designed) },
            verifiedKeys,
          ),
        secondFits: planRedesignFits,
      },
    );
  } catch (error) {
    // Plan time: no job row, nothing reserved — nothing to refund.
    return planDesignFailure(error, "card");
  }

  const frameTemplate = resolveGeneratedFrame({
    cardType: card.card_type,
    requested: input.frame,
    colorIdentity: card.color_identity,
    verifiedKeys,
    face: designedFace(card),
  });
  // A design that landed on the mutate frame (TODO 4.7's mutate, its AI PR:
  // by name, or by the follow of a random one — owner Q8 (a)) keeps print's
  // spelling of its Mutate line, as a design for the frame picked in the
  // dialog does (repairMutateText: the line is already first — only its
  // word, its cost's capitals and print's reminder). Before the plan and its
  // receipt, so the text saved is the text recorded.
  if (frameTemplate && isMutateFrame(frameTemplate)) {
    const rules_text = repairMutateText(card.rules_text);
    if (rules_text !== card.rules_text) card = { ...card, rules_text };
  }

  const plan: CardJobPlan = {
    card,
    style: input.style?.trim() || null,
    frame_template: frameTemplate ?? null,
    deck_id: deckContext?.deck.id ?? null,
    step_labels: { "card:0": card.title },
  };
  const steps: JobStep[] = [
    { key: "card:0", label: PENDING_STEP_LABEL, status: "pending" },
  ];

  const supabase = await createClient();
  const { data: jobRow, error: insertError } = await supabase
    .from("ai_generation_jobs")
    .insert({
      owner_id: user.id,
      kind: "card",
      status: "generating",
      deck_id: deckContext?.deck.id ?? null,
      request: {
        theme: input.theme ?? null,
        style: input.style ?? null,
        card_type: input.cardType ?? null,
        rarity: input.rarity ?? null,
        deck_id: deckContext?.deck.id ?? null,
      },
      plan: plan as unknown as Json,
      steps: steps as unknown as Json,
    })
    .select(OWNER_JOB_COLUMNS)
    .single();
  if (insertError || !jobRow) {
    return { ok: false, error: "Couldn't persist the generation job." };
  }
  // What the AI designed, as the server has it (TODO CP1, migration 0162):
  // the step marks the card it saves only where this receipt holds the
  // plan's text — the job row is owner-insertable (0059).
  await recordAiReceipt(user.id, "job", [card]);
  return { ok: true, job: jobRow as unknown as GenerationJobView };
}

// ---------------------------------------------------------------------------
// Per-field fill (the creator's "Generate with AI" dialog, migration 0089)
// ---------------------------------------------------------------------------

export type CreateCardFillJobInput = {
  want: CardFillField[];
  locked: CardFillLocked;
  steer: CardFillSteer;
  theme?: string;
  style?: string;
  /** Create only, with card_type wanted: "random" or a specific frame. */
  frame?: "random" | FrameTemplate;
  /** The creator's CURRENT frame (a known template, validated by the
   *  route), for a fill that keeps the card type: the art is painted in its
   *  window's shape (TODO 4.48b). Read for nothing else — the fill never
   *  sets a frame from it. */
  artFrame?: FrameTemplate;
  /** The creator's CURRENT frame where it is a Variations skin of a layout
   *  kind's frame (TODO 4.27b: the extended-art Prepare dress) — read ONLY
   *  by a layout fill, which keeps the card on that skin where the filled
   *  card fits there (layoutFrameFitOf). Validated by the route. */
  layoutSkin?: FrameTemplate;
  /** Pro: brief the designer with this deck. */
  deckId?: string;
  /** The creator this fill belongs to — see app/api/ai/card-fill. */
  scope?: string;
  /** The AI dialog (its PR 1 redesign) names the KIND it asked for —
   *  "surprise" or one of AI_DESIGN_KINDS. Set, the fill is designed
   *  frame-first: a frame picked by name gets the frame brief and is kept
   *  or the fill is refused (never a random draw), and a free design never
   *  comes back as a kind the dialog can't make (a battle). Absent (an
   *  older client), the fill is what it always was. */
  designKind?: AiDesignKind | "surprise";
  /** The AI dialog's saga or two-part kind (PR 2): the fill is designed
   *  for the kind's one frame (lib/ai/layout-design.ts) — its chapter rows
   *  or its second part with it — and kept there, or refused at plan time.
   *  Read only with the card type wanted. */
  layout?: AiLayoutKind;
  /** The AI dialog's double-faced kind (PR 3): the fill is designed with
   *  its back face (lib/ai/dfc-design.ts), judged at plan time by every
   *  gate a double-faced save runs, and paints TWO pictures — one step and
   *  one credit each. Read only with the card type wanted. */
  dfc?: AiDfcKind;
  /** The card's icon family as the creator holds it (`frame_style.dfcIcon`)
   *  for a double-faced fill: the back's body follows it, in the plan's fit
   *  as in the save. Absent = the default (▲ / ▼). */
  dfcIcon?: DfcIconFamily;
  /** The theme / style were assembled from the dialog's presets
   *  (lib/ai/presets.ts assemblePrompt): what the painter reads. */
  assembled?: { artStyle?: string; styleArt: string };
};

/**
 * A fill's text that came back out of the shape its frame draws — a station
 * card's empty tier left empty (STATION_TIER_UNFILLED), a leveler's levels
 * (LEVELER_TEXT_UNFIT), a prototype's Prototype line (PROTOTYPE_TEXT_UNFIT),
 * a Class's levels or a Case's sections (CLASS_CASE_TEXT_UNFIT, TODO 4.5e
 * PR 4) — as the plan's refusal: no job row, no step, so no credit is reserved,
 * settled or refunded, and the form is left as it was (the route answers
 * 422). Null for any other error.
 */
function textShapeRefusal(error: unknown): CreateCardJobResult | null {
  if (
    error instanceof StationGapUnfilledError ||
    error instanceof LevelerTextUnfitError ||
    error instanceof PrototypeTextUnfitError ||
    error instanceof ClassCaseTextUnfitError
  ) {
    return { ok: false, error: error.message, code: error.code };
  }
  return null;
}

/** PLAN a fill job: design the wanted fields around the pinned ones (fast
 *  text call); the step paints the art if it was wanted. Same 1-credit
 *  price whatever was ticked — charged by the step, refunded on failure.
 *  A station card's fill whose empty tier came back empty never becomes a
 *  job (STATION_TIER_UNFILLED), nor a leveler's text out of its shape
 *  (LEVELER_TEXT_UNFIT), nor a prototype's (PROTOTYPE_TEXT_UNFIT): nothing
 *  is charged. */
export async function createCardFillJob(
  input: CreateCardFillJobInput,
): Promise<CreateCardJobResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to generate with AI." };

  let deckContext: OwnedDeckContext | null = null;
  let deckBrief: ReturnType<typeof buildDeckBrief> | null = null;
  if (input.deckId) {
    await requireTier("pro");
    deckContext = await loadOwnedDeckContext(await createClient(), input.deckId, user.id);
    if (!deckContext) return { ok: false, error: "Deck not found or not yours." };
    deckBrief = buildDeckBrief({
      title: deckContext.deck.title,
      description: deckContext.deck.description,
      format: deckContext.deck.format,
      cards: deckContext.context.cards,
      analytics: computeDeckAnalytics(deckContext.items),
    });
  }

  const verifiedKeys = await verifiedKeysOrNull();
  if (!verifiedKeys) return { ok: false, error: FRAME_LIST_UNAVAILABLE_PLAN };
  const wantsType = input.want.includes("card_type");
  if (input.dfc && wantsType) {
    return createDfcFillJob(input, input.dfc, { userId: user.id, deckContext, deckBrief, verifiedKeys });
  }
  if (input.layout && wantsType) {
    return createLayoutFillJob(input, input.layout, { userId: user.id, deckContext, deckBrief, verifiedKeys });
  }
  const wantsColors = input.want.includes("color_identity");
  // Frame-first (the AI dialog's redesign): a kind and a frame picked by
  // name. The design is made FOR the frame and kept on it, or refused.
  const pickedFrame: FrameTemplate | null =
    input.designKind && wantsType && input.steer.card_type && input.frame && input.frame !== "random"
      ? input.frame
      : null;
  let colorHint: ColorIdentity | undefined = deckBrief?.colorHint;
  if (wantsType && input.frame && input.frame !== "random" && input.steer.card_type) {
    const hints = colorHintsForFrame(input.steer.card_type, input.frame, verifiedKeys);
    // A colour the maker keeps (Colors not ticked) is the card's: the frame
    // was offered only where it is published in it.
    if (hints.length > 0 && !(pickedFrame && !wantsColors)) {
      colorHint = hints[Math.floor(Math.random() * hints.length)];
    }
  }
  // The colours the design may have: the frame's published ones when the
  // colour is free, else the card's own — what the brief reads to tell the
  // designer which words would move the card off the frame (a dress only
  // moves a card where it is published in its colour, as fitOf below).
  const briefColorKeys = pickedFrame
    ? wantsColors
      ? frameColorKeysOf(input.steer.card_type!, pickedFrame, verifiedKeys)
      : [pickFrameColorKey(input.locked.color_identity ?? [])]
    : [];
  // A Class / Case frame picked (TODO 4.5e PR 4, owner Q2 (a)): its grammar.
  const pickedClassFrame = pickedFrame ? classFrameSections(pickedFrame) : null;
  // …or the mutate frame (TODO 4.7's mutate, its AI PR — owner Q8 (a)).
  const pickedMutateFrame = pickedFrame !== null && isMutateFrame(pickedFrame);
  const brief = pickedFrame
    ? frameBrief(
        pickedFrame,
        input.steer.card_type!,
        wantsColors ? briefColorKeys : undefined,
        { verifiedKeys, colorKeys: briefColorKeys },
      )
    : undefined;

  await logAiCall(user.id, "fill_card");
  // Never the same card twice (2026-10-28) — see createCardGenerationJob.
  // Only a fill that WRITES the title is checked against the recent titles
  // (a kept title is the maker's); the spark rides every fill.
  // The maker's own live symbols, only while the tool is open to them (new
  // pips PR 6): none = main's prompt and lint.
  const [recent, ownSymbols] = await Promise.all([recentAiTitles(user.id), designSymbolsFor(user.id)]);
  const avoidTypes =
    wantsType && !input.steer.card_type
      ? input.designKind
        ? // The dialog's Surprise me: never a kind it can't make (a battle).
          [...new Set([...typesWithoutPublishedFrame(verifiedKeys), ...FREE_DESIGN_TYPES.filter((type) => !isAiDesignKind(type))])]
        : typesWithoutPublishedFrame(verifiedKeys)
      : [];
  // The design as the card it becomes: the designed fields over the pinned.
  const faceOf = (fields: CardFillResult) => ({
    cardType: fields.card_type ?? input.locked.card_type,
    supertype: fields.supertype !== undefined ? fields.supertype : input.locked.supertype,
    subtypes: fields.subtypes ?? input.locked.subtypes,
    title: fields.title ?? input.locked.title,
    rulesText: fields.rules_text ?? input.locked.rules_text,
    flavorText: fields.flavor_text ?? input.locked.flavor_text,
    power: fields.power !== undefined ? fields.power : input.locked.power,
    toughness: fields.toughness !== undefined ? fields.toughness : input.locked.toughness,
  });
  const fitOf = (fields: CardFillResult) =>
    frameFitOf({
      template: pickedFrame!,
      cardType: fields.card_type ?? input.steer.card_type!,
      colorIdentity: fields.color_identity ?? input.locked.color_identity ?? [],
      verifiedKeys,
      face: { ...faceOf(fields), cardType: fields.card_type ?? input.steer.card_type! },
    });
  type DesignedFill = Awaited<ReturnType<typeof designCardFill>>;
  let designed: DesignedFill;
  // Frame-first redo (owner 2026-10-28): the second design is told why the
  // first one missed the frame picked.
  let designs = 0;
  let redoNote: string | null = null;
  try {
    designed = await designFreshly(
      recent,
      (variety) => {
        designs += 1;
        const briefNow = brief && designs > 1 && redoNote ? `${brief} ${redoNote}` : brief;
        return designCardFill({
          want: input.want,
          locked: input.locked,
          steer: input.steer,
          theme: input.theme,
          style: input.style,
          context: deckBrief?.context,
          colorHint,
          variety,
          avoidTypes,
          ...(briefNow ? { frameBrief: briefNow } : {}),
          // A Class / Case frame picked (TODO 4.5e PR 4): the design is
          // linted and judged in print's grammar.
          ...(pickedClassFrame ? { classFrame: pickedClassFrame } : {}),
          // …and the mutate frame's (TODO 4.7's mutate): its Mutate line.
          ...(pickedMutateFrame ? { mutateFrame: true } : {}),
          ...(input.assembled ? { assembled: true } : {}),
          ...(ownSymbols.length > 0 ? { ownSymbols } : {}),
        });
      },
      (result) => (input.want.includes("title") ? result.fields.title : null),
      {
        ...(pickedFrame
          ? {
              // Frame-first ("redo, then keep and tell"): EXACTLY the frame
              // picked — else redone once with a stronger brief; a design
              // still elsewhere is kept on the frame the creator's own rules
              // give it (Nyx for an Enchantment Creature, the text box for a
              // token with text) and the maker is told (frame_notice); one
              // no frame can dress is refused. All before any charge.
              // …and on a Class / Case frame (TODO 4.5e PR 4, the #893
              // check) only a text in PRINT's grammar — no error of the
              // lint (classCaseTextProblems; the landing gate reads the
              // same, generatedClassFrameFits): the redo is told the
              // problems, and a design still out of it is kept off the frame
              // with the reason, or refused — at plan time, before any charge.
              acceptable: (result: DesignedFill) => {
                const fit = fitOf(result.fields);
                // (fit.exact already holds the text to print's grammar —
                // resolveGeneratedFrame's gate; the problems, read with the
                // owner's symbols, are what the redo is told.)
                // …and on the mutate frame (TODO 4.7's mutate, its AI PR)
                // the frame's needs — the Mutate line first, its cost mana,
                // a creature, never a Human (mutateDesignProblems) — never
                // print's softer habits, which are the judge's warnings
                // (owner Q9 (a)).
                const face = faceOf(result.fields);
                const problems = pickedClassFrame
                  ? classCaseTextProblems(face.rulesText, pickedClassFrame, designSymbolMeanings(ownSymbols))
                  : pickedMutateFrame
                    ? mutateDesignProblems(
                        {
                          card_type: face.cardType ?? input.steer.card_type!,
                          supertype: face.supertype,
                          subtypes: face.subtypes,
                          color_identity: result.fields.color_identity ?? input.locked.color_identity ?? [],
                          rules_text: face.rulesText,
                        },
                        designSymbolMeanings(ownSymbols),
                      ).map((problem) => problem.message)
                    : [];
                const exact = fit.exact && problems.length === 0;
                if (!exact && designs === 1) {
                  redoNote = frameRedoNote(pickedFrame, fit.notice);
                  if (problems.length > 0) redoNote = `${redoNote} ${pickedMutateFrame ? "It must be fixed" : "Its rules text must be fixed"}: ${problems.join(" ")}`;
                }
                return exact;
              },
              fallbackAcceptable: (result: DesignedFill) => fitOf(result.fields).frame !== null,
            }
          : {
              // A generated type must land on a published frame in the
              // card's colour (the generated one, else the pinned one).
              // …and never a type it was told to avoid (a battle, for the
              // dialog's Surprise me) — the prompt alone is no gate.
              acceptable: (result: DesignedFill) =>
                !result.fields.card_type ||
                Boolean(input.steer.card_type) ||
                (!avoidTypes.includes(result.fields.card_type) &&
                designHasPublishedFrame(
                  {
                    cardType: result.fields.card_type,
                    colorIdentity: result.fields.color_identity ?? input.locked.color_identity ?? [],
                    face: { ...faceOf(result.fields), cardType: result.fields.card_type },
                  },
                  verifiedKeys,
                )),
            }),
        secondFits: planRedesignFits,
      },
    );
  } catch (error) {
    // A station's empty tier, a leveler's or a prototype's text out of its
    // shape: refused here, at PLAN time (textShapeRefusal).
    const refused = textShapeRefusal(error);
    if (refused) return refused;
    // Two designs that the frame picked can't dress: refused, nothing
    // reserved (the same plan-time refusal as an unavailable type).
    if (pickedFrame && error instanceof DesignNotUsableError) {
      console.warn(`[ai:design] card_fill didn't fit ${pickedFrame} twice`);
      return { ok: false, error: aiFailureMessage("frame_unfit"), code: "frame_unfit" };
    }
    return planDesignFailure(error, "card_fill");
  }
  // A plain Colour fill of a split, aftermath or Room card (TODO 4.27's
  // Room follow-up (e)): the left part was designed alone, so the kept right
  // part's colour joins the card's whole colour (M2) — and the left half's
  // own colour is named where the card draws each part in its own. Every
  // other fill's fields are the design's, untouched.
  // …and a whole colour the card's frame isn't published in is refused HERE,
  // before the job exists — never a save the gate refuses after the charge.
  if (input.locked.kept_part) {
    designed = {
      ...designed,
      fields: withKeptPartColours(designed.fields, input.locked, input.want, verifiedKeys, designSymbolMeanings(ownSymbols)),
    };
    const keptColourGap = keptPartColourRefusal(designed.fields, input.locked, input.want, verifiedKeys);
    if (keptColourGap) {
      console.warn(`[ai:design] card_fill's whole colour isn't published on ${input.locked.kept_part.template}`);
      return { ok: false, error: keptColourGap, code: "frame_unfit" };
    }
  }

  // A generated card type needs a frame that can wear it (create only —
  // revise never asks for the type). Colors: generated ones, else pinned.
  const pickedFit = pickedFrame ? fitOf(designed.fields) : null;
  const frameTemplate = pickedFit
    ? pickedFit.frame
    : wantsType && designed.fields.card_type
      ? resolveGeneratedFrame({
          cardType: designed.fields.card_type,
          requested: input.frame ?? "random",
          colorIdentity:
            designed.fields.color_identity ??
            input.locked.color_identity ??
            [],
          verifiedKeys,
          face: {
            cardType: designed.fields.card_type,
            supertype:
              designed.fields.supertype !== undefined
                ? designed.fields.supertype
                : input.locked.supertype,
            subtypes: designed.fields.subtypes ?? input.locked.subtypes,
            title: designed.fields.title ?? input.locked.title,
            rulesText: designed.fields.rules_text ?? input.locked.rules_text,
            flavorText: designed.fields.flavor_text ?? input.locked.flavor_text,
            power: designed.fields.power !== undefined ? designed.fields.power : input.locked.power,
            toughness: designed.fields.toughness !== undefined ? designed.fields.toughness : input.locked.toughness,
          },
        })
      : null;
  // A random / Surprise-me design that followed onto the mutate frame (TODO
  // 4.7's mutate, its AI PR — owner Q8 (a)) keeps print's spelling of its
  // Mutate line, as a design for the frame picked does (repairMutateText:
  // the line is already first — only its word, its cost's capitals and
  // print's reminder). A designed text only (a kept one is the maker's), and
  // before the plan and its receipt: the text applied is the text recorded.
  const fields =
    !pickedFit && frameTemplate && isMutateFrame(frameTemplate) && designed.fields.rules_text !== undefined
      ? { ...designed.fields, rules_text: repairMutateText(designed.fields.rules_text) }
      : designed.fields;

  const plan: CardFillJobPlan = {
    want: input.want,
    fields,
    art_prompt: designed.art_prompt,
    style: (input.assembled ? input.assembled.artStyle : input.style)?.trim() || null,
    frame_template: frameTemplate ?? null,
    // The art's window (TODO 4.48b): the frame this fill picked with the
    // type, else the creator's own — the card as it stands once filled.
    ...(input.want.includes("art")
      ? {
          art_face: {
            template: wantsType ? (frameTemplate ?? null) : (input.artFrame ?? null),
            color_identity: designed.fields.color_identity ?? input.locked.color_identity ?? [],
            card_type: designed.fields.card_type ?? input.locked.card_type ?? null,
            supertype:
              (designed.fields.supertype !== undefined ? designed.fields.supertype : input.locked.supertype) ?? null,
            cost: (designed.fields.cost !== undefined ? designed.fields.cost : input.locked.cost) ?? null,
          },
        }
      : {}),
    deck_id: deckContext?.deck.id ?? null,
    // Kept on another frame than the one picked: the maker is told why.
    ...(pickedFit?.notice ? { frame_notice: pickedFit.notice } : {}),
  };
  // The art direction (the dialog's style preset, then the frame's own
  // look — lib/ai/frame-art-brief.ts): stored only when there is some.
  if (input.want.includes("art")) {
    const artBrief = [
      input.assembled?.styleArt ?? "",
      frameArtBrief(plan.art_face?.template ?? null),
    ]
      .filter(Boolean)
      .join(" ");
    if (artBrief) plan.art_brief = artBrief;
  }
  return insertFillJob(user.id, input, deckContext, plan, designed.fields.title ?? input.locked.title ?? "Your card");
}

/** Write a fill job's row: its plan and its one step. */
async function insertFillJob(
  userId: string,
  input: CreateCardFillJobInput,
  deckContext: OwnedDeckContext | null,
  plan: CardFillJobPlan,
  label: string,
  /** A double-faced fill's back picture (PR 3): its own step, after the
   *  front's. */
  backLabel?: string,
): Promise<CreateCardJobResult> {
  // The labels are designed titles: the plan keeps them and each step takes
  // its own once done — paid for (lib/ai/job-privacy.ts).
  const stepLabels: Record<string, string> = { "fill:0": label };
  if (backLabel) stepLabels[FILL_BACK_STEP_KEY] = backLabel;
  const storedPlan: CardFillJobPlan = { ...plan, step_labels: stepLabels };
  const steps: JobStep[] = [
    {
      key: "fill:0",
      label: PENDING_STEP_LABEL,
      status: "pending",
    },
    ...(backLabel ? [{ key: FILL_BACK_STEP_KEY, label: PENDING_BACK_STEP_LABEL, status: "pending" as const }] : []),
  ];

  const supabase = await createClient();
  const { data: jobRow, error: insertError } = await supabase
    .from("ai_generation_jobs")
    .insert({
      owner_id: userId,
      kind: "card_fill",
      status: "generating",
      deck_id: deckContext?.deck.id ?? null,
      request: {
        want: input.want,
        theme: input.theme ?? null,
        style: input.style ?? null,
        deck_id: deckContext?.deck.id ?? null,
        scope: input.scope ?? "create",
        claimed_at: null,
      },
      plan: storedPlan as unknown as Json,
      steps: steps as unknown as Json,
    })
    .select(OWNER_JOB_COLUMNS)
    .single();
  if (insertError || !jobRow) {
    return { ok: false, error: "Couldn't persist the generation job." };
  }
  // What the AI wrote, kept as the server has it (TODO CP1, migration
  // 0162): a save that still holds this text may say AI wrote it. Only the
  // generated fields — the pinned ones are the maker's. Kept HERE, from the
  // plan the server just made — never at step time from the row's plan,
  // which its owner may insert (0059).
  await recordAiReceipt(userId, "fill", [plan.fields]);
  return { ok: true, job: jobRow as unknown as GenerationJobView };
}

/** A designed field over the pinned one (undefined = not designed). */
function designedOver<T>(designedValue: T | undefined, lockedValue: T | undefined): T | undefined {
  return designedValue !== undefined ? designedValue : lockedValue;
}

/**
 * PLAN a fill of a saga or a two-part card (the AI dialog, PR 2). The card
 * is designed for its kind's one frame — the chapter rows, or the second
 * part with its own name, cost, type line, rules and (a flip side) power /
 * toughness — and the card AS THE CREATOR WILL HOLD IT (the designed fields
 * over the pinned ones) must pass every gate the save runs (layoutFitOf: the
 * rows, the second part, the kind gate, each part's colour, the published
 * frame). A miss is designed again once with why; a second miss is refused
 * here with `frame_unfit` — before the job exists, so nothing is reserved.
 * The price is the one picture's: 1 credit, charged by the step.
 */
async function createLayoutFillJob(
  input: CreateCardFillJobInput,
  layout: AiLayoutKind,
  ctx: {
    userId: string;
    deckContext: OwnedDeckContext | null;
    deckBrief: ReturnType<typeof buildDeckBrief> | null;
    verifiedKeys: ReadonlySet<string>;
  },
): Promise<CreateCardJobResult> {
  const { userId, deckContext, deckBrief, verifiedKeys } = ctx;
  // The front's stats are pinned only where the kind draws them (a new
  // card's default 1/1 is no saga's, no spell's).
  input = { ...input, locked: layoutLockedOf(input.locked, layout) };
  const unfit = (): CreateCardJobResult => ({ ok: false, error: aiFailureMessage("frame_unfit"), code: "frame_unfit" });
  const wants = (field: CardFillField) => input.want.includes(field);
  // The frame the card is DESIGNED for (TODO 4.7's fuse, owner Q10 (a)): the
  // Fuse frame the maker picked on the Split kind's row — or the dress the
  // card wears with no frame picked (layoutDesignTemplate); else the kind's
  // own frame, its prompt what it always was.
  const designTemplate = layoutDesignTemplate(layout, input.frame, input.layoutSkin);
  const fuse = layout === "split" && isFuseFrame(designTemplate);
  // What no design can mend is refused before any model call, in its own
  // words: a kept saga text that is no saga's chapters, a kept colour the
  // frame — the design's (the #899 check, F3) — isn't published in, a fuse
  // design's kept text that gives the bar no words.
  const precheck = layoutPrecheckError({
    kind: layout,
    want: input.want,
    lockedRules: input.locked.rules_text,
    lockedColors: input.locked.color_identity,
    verifiedKeys,
    ...(fuse ? { template: designTemplate, lockedSecondRules: input.locked.back_face?.rules_text } : {}),
  });
  if (precheck) return { ok: false, error: precheck, code: "frame_unfit" };
  const wantsColors = wants("color_identity");
  // A free colour is held to the colours the frame is published in (the
  // fuse dress's, each half's colour there, on a fuse design).
  let colorHint: ColorIdentity | undefined = deckBrief?.colorHint;
  if (wantsColors) {
    const hints = layoutColorHints(layout, verifiedKeys, designTemplate);
    if (hints.length > 0) colorHint = hints[Math.floor(Math.random() * hints.length)];
  }
  // (A page kind's spell is told the colours its page is published in where
  // the card's colour is pinned — the spell's colour is its own — and a fuse
  // card's halves the dress's.)
  const frameKeys = layoutColorKeys(layout, verifiedKeys, designTemplate);
  const brief = layoutFrameBrief(layout, wantsColors ? frameKeys : undefined, frameKeys, designTemplate);
  // The skin the fit tries first: the fuse dress only for a design made for
  // it (a Split pick on a fuse card is the maker's pick: split); any other
  // skin the card wears, as before (the extended-art Prepare dress).
  const skinTried = fuse ? designTemplate : isFuseFrame(input.layoutSkin) ? undefined : input.layoutSkin;

  await logAiCall(userId, "fill_card");
  // The maker's own live symbols, only while the tool is open to them (new
  // pips PR 6): none = main's prompt and lint.
  const [recent, ownSymbols] = await Promise.all([recentAiTitles(userId), designSymbolsFor(userId)]);
  type DesignedFill = Awaited<ReturnType<typeof designCardFill>>;
  // (The card's Variations skin of the frame — the extended-art Prepare
  // dress — is kept where the filled card fits there, TODO 4.27b.)
  const fitOf = (result: DesignedFill): ReturnType<typeof layoutFrameFitOf> => {
    const f = result.fields;
    return layoutFrameFitOf(
      layout,
      {
        card_type: f.card_type ?? input.locked.card_type ?? "creature",
        supertype: designedOver(f.supertype, input.locked.supertype),
        subtypes: f.subtypes ?? input.locked.subtypes,
        title: f.title ?? input.locked.title,
        cost: designedOver(f.cost, input.locked.cost),
        rules_text: f.rules_text ?? input.locked.rules_text,
        color_identity: f.color_identity ?? input.locked.color_identity ?? [],
        power: designedOver(f.power, input.locked.power),
        toughness: designedOver(f.toughness, input.locked.toughness),
        second_part: mergedSecondPart(layout, result.second_part, input.want, input.locked.back_face),
        // (A page kind's spell cost and the card's colour the MAKER keeps:
        // a kept cost its own page can't print falls back to main's whole
        // card where that is verified — layoutFitOf.)
        second_part_cost_kept: secondPartCostKept(layout, input.want, input.locked.back_face),
        color_kept: !wants("color_identity"),
        // (Read on the fuse dress and a Room alone: a half or a door the
        // maker kept is theirs — Room PR 2c.)
        ...(fuse || layout === "room"
          ? { rules_kept: !wants("rules_text"), second_part_rules_kept: secondPartRulesKept(input.want, input.locked.back_face) }
          : {}),
      },
      verifiedKeys,
      skinTried,
    );
  };
  let designs = 0;
  let redoNote: string | null = null;
  // A refusal no design can mend — the maker's kept spell cost — said in
  // its own words when the plan refuses (no credits used).
  let keptCostNote: string | null = null;
  // …and a fuse design's own text out of the dress's shape twice (the #899
  // check, F4): refused in its words, never landed on split.
  let fuseTextNote: string | null = null;
  let designed: DesignedFill;
  try {
    designed = await designFreshly(
      recent,
      (variety) => {
        designs += 1;
        return designCardFill({
          want: input.want,
          locked: input.locked,
          steer: { ...input.steer, card_type: layoutSteerType(layout) },
          theme: input.theme,
          style: input.style,
          context: deckBrief?.context,
          colorHint,
          variety,
          frameBrief: designs > 1 && redoNote ? `${brief} ${redoNote}` : brief,
          layout,
          ...(fuse ? { fuse: true } : {}),
          ...(input.assembled ? { assembled: true } : {}),
          ...(ownSymbols.length > 0 ? { ownSymbols } : {}),
        });
      },
      (result) => (wants("title") ? result.fields.title : null),
      {
        acceptable: (result) => {
          const fit = fitOf(result);
          if (!fit.ok && fit.keptCost) keptCostNote = fit.reason;
          // A fuse design that missed the Fuse frame for its TEXT (a half
          // without its Fuse line or its effect) is designed again once with
          // why, then refused — never put on split for a credit (the #899
          // check, F4); one that missed it for a colour the dress isn't
          // published in lands on split, the maker told (owner Q12 (a): no
          // redo).
          const fuseTextMissed = fuse && fit.ok && fit.skinMiss?.text === true;
          if (fuseTextMissed) fuseTextNote = fit.skinMiss!.reason;
          if (fuseTextMissed && designs === 1) {
            redoNote = `YOUR LAST DESIGN COULD NOT BE PUT ON THE FUSE FRAME: ${fit.skinMiss!.reason}. This time follow every frame rule above exactly.`;
          } else if (!fit.ok && designs === 1) {
            redoNote = `YOUR LAST DESIGN COULD NOT BE PUT ON THIS FRAME: ${fit.reason ?? "it broke a frame rule."} This time follow every frame rule above exactly.`;
          }
          return fit.ok && !fuseTextMissed;
        },
        secondFits: planRedesignFits,
      },
    );
  } catch (error) {
    if (error instanceof DesignNotUsableError) {
      console.warn(`[ai:design] card_fill didn't fit ${LAYOUT_TEMPLATE[layout]} twice`);
      if (keptCostNote) {
        return { ok: false, error: `${keptCostNote} Tick Cost so the AI writes the spell's cost, or keep a cost in a color its page is published in. No credits were used.`, code: "frame_unfit" };
      }
      if (fuseTextNote) {
        return { ok: false, error: `${fuseTextNote}, so the AI's design can't go on the Fuse frame. Try again, or pick the Split frame. No credits were used.`, code: "frame_unfit" };
      }
      return unfit();
    }
    // (A request that names the card's current text beside the card type —
    // never the creator's, which sends it only with the type kept — is
    // refused as the plain fill refuses it, 422, never a gateway fault.)
    const refused = textShapeRefusal(error);
    if (refused) return refused;
    return planDesignFailure(error, "card_fill");
  }

  const fit = fitOf(designed);
  const fields: CardFillResult = { ...designed.fields };
  // A page kind's kept spell cost its own page can't print: the card's
  // colour covering both parts (main's, M2), the look off (layoutFitOf).
  if (fit.colors) fields.color_identity = fit.colors;
  // Each part in its own colour (TODO 4.26) — on where both parts' colours
  // are verified on the frame, else off (the card's colour; never a save the
  // gate refuses). The card's colour_identity stays the WHOLE card's on a
  // split / aftermath card (M2), its creature's on a page kind (adventure,
  // Prepare, Omen — owner 2026-12-06), whose page is the spell's own.
  if (fit.partColour.on !== undefined) {
    fields.part_color = fit.partColour.on;
    if (fit.partColour.first) fields.first_part_color = fit.partColour.first;
    fields.back_face = { ...(fields.back_face ?? {}), color_identity: fit.partColour.second ?? [] };
  }
  const template = fit.template;
  // A fuse design short of the Fuse frame (owner Q12 (a)): on split, the Fuse
  // line printed in each half's box as an import there draws it — and the
  // maker is told why, in the fit's own words.
  const fuseNotice =
    fuse && !isFuseFrame(template)
      ? fuseMoveNotice(fit.skinMiss ?? { reason: "It can't be put on the Fuse frame" }, template, {
          front: fields.rules_text ?? input.locked.rules_text,
          back: mergedSecondPart(layout, designed.second_part, input.want, input.locked.back_face)?.rules_text,
        })
      : null;
  const plan: CardFillJobPlan = {
    want: input.want,
    fields,
    art_prompt: designed.art_prompt,
    style: (input.assembled ? input.assembled.artStyle : input.style)?.trim() || null,
    frame_template: template,
    ...(fuseNotice ? { frame_notice: fuseNotice } : {}),
    ...(wants("art")
      ? {
          art_face: {
            template,
            color_identity: fields.color_identity ?? input.locked.color_identity ?? [],
            card_type: fields.card_type ?? input.locked.card_type ?? null,
            supertype: (fields.supertype !== undefined ? fields.supertype : input.locked.supertype) ?? null,
            cost: (fields.cost !== undefined ? fields.cost : input.locked.cost) ?? null,
          },
        }
      : {}),
    deck_id: deckContext?.deck.id ?? null,
  };
  if (wants("art")) {
    const artBrief = [input.assembled?.styleArt ?? "", frameArtBrief(template)].filter(Boolean).join(" ");
    if (artBrief) plan.art_brief = artBrief;
  }
  const label = [fields.title ?? input.locked.title, fields.back_face?.title ?? input.locked.back_face?.title]
    .filter(Boolean)
    .join(" // ");
  return insertFillJob(userId, input, deckContext, plan, label || "Your card");
}

/**
 * PLAN a fill of a double-faced card (the AI dialog, PR 3): a transform or
 * modal card on its published bodies, a double-faced saga, a double-sided
 * token. The design writes the back face whole — its own name, cost (none
 * where it prints none), type line, rules, P/T, flavour, colour and art
 * prompt — and the card AS THE CREATOR WILL HOLD IT must pass every gate a
 * double-faced save runs (dfcFitOf: the front's body and gates, the back's
 * body from the creator's own derivation, the server's back gate in the
 * back's colour). A design off the frame picked is redone once with why,
 * then kept where the creator's rules put it (and told); one that can't be
 * saved at all is redone once, then refused with `frame_unfit` — before the
 * job exists, so nothing is reserved.
 *
 * The price is one credit per picture: with the artwork ticked the job has
 * TWO steps — `fill:0` (the text and the front's picture) and `fill:1` (the
 * back's picture) — each reserving, settling and refunding its own credit
 * under its own ledger ref. Without it, one step and one credit, as any fill.
 */
async function createDfcFillJob(
  input: CreateCardFillJobInput,
  kind: AiDfcKind,
  ctx: {
    userId: string;
    deckContext: OwnedDeckContext | null;
    deckBrief: ReturnType<typeof buildDeckBrief> | null;
    verifiedKeys: ReadonlySet<string>;
  },
): Promise<CreateCardJobResult> {
  const { userId, deckContext, deckBrief, verifiedKeys } = ctx;
  input = { ...input, locked: dfcLockedOf(input.locked, kind) };
  const wants = (field: CardFillField) => input.want.includes(field);
  const picked: FrameTemplate | null =
    input.frame && input.frame !== "random" && isDfcKindFront(kind, input.frame) ? input.frame : null;
  const precheck = dfcPrecheckError({
    kind,
    picked,
    want: input.want,
    lockedRules: input.locked.rules_text,
    lockedColors: input.locked.color_identity,
    verifiedKeys,
  });
  if (precheck) return { ok: false, error: precheck, code: "frame_unfit" };
  const wantsColors = wants("color_identity");
  let colorHint: ColorIdentity | undefined = deckBrief?.colorHint;
  if (wantsColors) {
    const hints = dfcColorHints(kind, picked, verifiedKeys);
    if (hints.length > 0) colorHint = hints[Math.floor(Math.random() * hints.length)];
  }
  const brief = dfcFrameBrief(kind, picked, wantsColors ? dfcColorKeys(kind, picked, verifiedKeys) : undefined);
  // One draw for a Surprise-me token frame, read by every fit below (the
  // fit the redo judged is the frame the card keeps).
  const roll = Math.random();

  await logAiCall(userId, "fill_card");
  // The maker's own live symbols, only while the tool is open to them (new
  // pips PR 6): none = main's prompt and lint.
  const [recent, ownSymbols] = await Promise.all([recentAiTitles(userId), designSymbolsFor(userId)]);
  type DesignedFill = Awaited<ReturnType<typeof designCardFill>>;
  const fitOf = (result: DesignedFill): DfcFit => {
    const f = result.fields;
    return dfcFitOf(
      kind,
      {
        card_type: f.card_type ?? input.locked.card_type ?? "creature",
        supertype: designedOver(f.supertype, input.locked.supertype),
        subtypes: f.subtypes ?? input.locked.subtypes,
        title: f.title ?? input.locked.title,
        cost: designedOver(f.cost, input.locked.cost),
        rules_text: f.rules_text ?? input.locked.rules_text,
        flavor_text: designedOver(f.flavor_text, input.locked.flavor_text),
        color_identity: f.color_identity ?? input.locked.color_identity ?? [],
        power: designedOver(f.power, input.locked.power),
        toughness: designedOver(f.toughness, input.locked.toughness),
        back_face: result.back_face ?? null,
      },
      verifiedKeys,
      { picked, random: () => roll, family: input.dfcIcon ?? null },
    );
  };
  let designs = 0;
  let redoNote: string | null = null;
  let designed: DesignedFill;
  try {
    designed = await designFreshly(
      recent,
      (variety) => {
        designs += 1;
        return designCardFill({
          want: input.want,
          locked: input.locked,
          steer: { ...input.steer, card_type: dfcSteerType(kind, picked) },
          theme: input.theme,
          style: input.style,
          context: deckBrief?.context,
          colorHint,
          variety,
          frameBrief: designs > 1 && redoNote ? `${brief} ${redoNote}` : brief,
          layout: kind,
          dfcFrame: { verifiedKeys, picked, family: input.dfcIcon ?? null },
          ...(input.assembled ? { assembled: true } : {}),
          ...(ownSymbols.length > 0 ? { ownSymbols } : {}),
        });
      },
      (result) => (wants("title") ? result.fields.title : null),
      {
        // Exactly the frame picked (any frame, for Surprise me) — else
        // redone once with why; still off the frame but savable, kept and
        // told (frame_notice); unsavable twice, refused.
        acceptable: (result) => {
          const fit = fitOf(result);
          if (designs === 1 && !(fit.ok && fit.exact)) {
            redoNote = fit.ok
              ? `YOUR LAST DESIGN MISSED THIS FRAME: ${(fit.notice ?? "").replace(/, so it's on .*$/, "")}. This time follow every frame rule above exactly.`
              : `YOUR LAST DESIGN COULD NOT BE SAVED AS THIS DOUBLE-FACED CARD: ${fit.reason ?? "it broke a frame rule."} This time follow every rule above exactly, the back face included.`;
          }
          return fit.ok && fit.exact;
        },
        fallbackAcceptable: (result) => fitOf(result).ok,
        secondFits: planRedesignFits,
      },
    );
  } catch (error) {
    if (error instanceof DesignNotUsableError) {
      console.warn(`[ai:design] card_fill didn't fit the ${kind} frames twice`);
      return { ok: false, error: aiFailureMessage("frame_unfit"), code: "frame_unfit" };
    }
    // (…as the layout fill's, above.)
    const refused = textShapeRefusal(error);
    if (refused) return refused;
    return planDesignFailure(error, "card_fill");
  }

  const fit = fitOf(designed);
  if (!fit.ok || !fit.front || !fit.back || !designed.back_face) {
    // (designFreshly only returns a design one of the two judged savable.)
    return { ok: false, error: aiFailureMessage("frame_unfit"), code: "frame_unfit" };
  }
  const back = designed.back_face;
  const fields: CardFillResult = {
    ...designed.fields,
    back_face: fillBackFaceOf(kind, back, fit.back.color_identity),
  };
  const paints = wants("art");
  const frontColour = fields.color_identity ?? input.locked.color_identity ?? [];
  const plan: CardFillJobPlan = {
    want: input.want,
    fields,
    art_prompt: designed.art_prompt,
    style: (input.assembled ? input.assembled.artStyle : input.style)?.trim() || null,
    frame_template: fit.front,
    ...(paints
      ? {
          art_face: {
            template: fit.front,
            color_identity: frontColour,
            card_type: fields.card_type ?? input.locked.card_type ?? null,
            supertype: (fields.supertype !== undefined ? fields.supertype : input.locked.supertype) ?? null,
            cost: (fields.cost !== undefined ? fields.cost : input.locked.cost) ?? null,
          },
        }
      : {}),
    deck_id: deckContext?.deck.id ?? null,
    ...(fit.notice && !fit.exact ? { frame_notice: fit.notice } : {}),
  };
  if (paints) {
    // Each face gets the art direction of its own body (and the style
    // preset's look); the back is painted from its OWN prompt.
    const frontBrief = [input.assembled?.styleArt ?? "", frameArtBrief(fit.front)].filter(Boolean).join(" ");
    if (frontBrief) plan.art_brief = frontBrief;
    const backBrief = [input.assembled?.styleArt ?? "", frameArtBrief(fit.back.template)].filter(Boolean).join(" ");
    plan.back_art = {
      prompt: back.art_prompt,
      face: {
        template: fit.back.template,
        color_identity: fit.back.color_identity,
        card_type: back.card_type,
        supertype: back.supertype,
        cost: fields.back_face?.cost || null,
      },
      ...(backBrief ? { brief: backBrief } : {}),
    };
  }
  const frontTitle = fields.title ?? input.locked.title ?? "Your card";
  return insertFillJob(
    userId,
    input,
    deckContext,
    plan,
    `${frontTitle} // ${back.title}`,
    // (The back's own name: the recent-titles list reads every step label.)
    paints ? back.title : undefined,
  );
}

/** A double-faced fill's BACK picture (PR 3) — its own step and its own
 *  credit, run after the front's. A front that didn't finish takes the back
 *  with it, uncharged (no reserve, no ledger row): a back picture for a card
 *  the maker never receives is never sold. A failed back is refunded once
 *  by the credit wrapper, like every step; the front's credit stands (its
 *  picture was delivered) and the creator says so. */
async function runCardFillBackStep(
  userId: string,
  job: GenerationJobRow,
  step: JobStep,
  plan: CardFillJobPlan,
): Promise<JobStep> {
  if (step.fill) return { ...step, status: "done", error: undefined };
  const backArt = plan.back_art;
  const front = job.steps.find((candidate) => candidate.key === "fill:0");
  if (!backArt || front?.status !== "done") {
    return {
      ...step,
      status: "failed",
      error: FILL_BACK_SKIPPED,
      failure: null,
      spend_ref: null,
      refunded: 0,
      refund_pending: false,
    };
  }
  return withCreditedStep(userId, job.id, 1, "fill_card", step, async () => {
    const attempt = (step.attempts ?? 0) + 1;
    const style = plan.style?.trim() ? ` Rendered strictly in ${plan.style.trim()} style.` : "";
    const direction = backArt.brief?.trim() ? ` ${backArt.brief.trim()}` : "";
    await logAiCall(userId, "generate_random_art");
    const image = await generateImageWithFallbacks(
      artPromptLadder(
        attempt,
        `${backArt.prompt}${style}${direction} NO frame, NO borders, NO card layout, NO text or lettering anywhere in the image.`,
        {
          // A step's label waits in the plan (lib/ai/job-privacy.ts): the
          // back's name as main read it from the step.
          title: plan.fields.back_face?.title ?? earnedStepLabel(plan, step.key) ?? step.label,
          typeLine: backArt.face.card_type,
          colors: backArt.face.color_identity as ColorIdentity[],
          style: plan.style,
        },
      ),
      artShapeForFace({
        template: backArt.face.template,
        colorIdentity: backArt.face.color_identity as ColorIdentity[],
        cardType: backArt.face.card_type as CardType | null,
        supertype: backArt.face.supertype,
        cost: backArt.face.cost,
      }),
    );
    if (!image.ok) {
      return { ...step, status: "failed", attempts: attempt, error: image.error, failure: image.failure };
    }
    const persisted = await persistGeneratedArt(image.bytes, image.contentType);
    if (!persisted.ok) {
      // A picture our nudity scan blocked (never stored) or one not stored.
      return { ...step, status: "failed", attempts: attempt, error: persisted.error, failure: persisted.failure };
    }
    const credit = await aiArtistCredit();
    const fill: CardFillResult = {
      back_face: { art_url: persisted.publicUrl, ...(credit ? { artist_credit: credit } : {}) },
    };
    return { ...step, status: "done", fill, attempts: attempt, error: undefined, image_model: image.model };
  });
}

/** The back step's words when the front didn't finish (nothing charged). */
export const FILL_BACK_SKIPPED = "The front face wasn't made, so its back wasn't painted.";

/** The fill job's single step: paint the art when it was wanted, then hand
 *  every generated field back on the step. One credit either way. */
async function runCardFillStep(
  userId: string,
  jobId: string,
  step: JobStep,
  plan: CardFillJobPlan,
): Promise<JobStep> {
  if (step.fill) {
    return { ...step, status: "done", error: undefined };
  }
  return withCreditedStep(userId, jobId, 1, "fill_card", step, async () => {
    const fill: CardFillResult = {
      ...plan.fields,
      frame_template: plan.frame_template,
      deck_id: plan.deck_id,
      ...(plan.frame_notice ? { frame_notice: plan.frame_notice } : {}),
    };
    const attempt = (step.attempts ?? 0) + 1;
    let imageModel: string | undefined;
    if (plan.want.includes("art")) {
      const style = plan.style?.trim()
        ? ` Rendered strictly in ${plan.style.trim()} style.`
        : "";
      const direction = plan.art_brief?.trim() ? ` ${plan.art_brief.trim()}` : "";
      await logAiCall(userId, "generate_random_art");
      const image = await generateImageWithFallbacks(
        artPromptLadder(
          attempt,
          `${plan.art_prompt}${style}${direction} NO frame, NO borders, NO card layout, NO text or lettering anywhere in the image.`,
          {
            // A title the maker locked is the step's label, which waits in
            // the plan (lib/ai/job-privacy.ts) — never the placeholder.
            title: plan.fields.title ?? earnedStepLabel(plan, step.key) ?? step.label,
            typeLine: plan.fields.card_type ?? null,
            colors: plan.fields.color_identity ?? null,
            style: plan.style,
          },
        ),
        cardFillArtShape(plan),
      );
      if (!image.ok) {
        return { ...step, status: "failed", attempts: attempt, error: image.error, failure: image.failure };
      }
      const persisted = await persistGeneratedArt(image.bytes, image.contentType);
      if (!persisted.ok) {
        // A picture our nudity scan blocked (never stored) or one not stored.
        return {
          ...step,
          status: "failed",
          attempts: attempt,
          error: persisted.error,
          failure: persisted.failure,
        };
      }
      imageModel = image.model;
      fill.art_url = persisted.publicUrl;
      fill.artist_credit = await aiArtistCredit();
      // A split / aftermath card's second half has a window of its own: the
      // SAME stored picture goes there too (owner 2026-10-28) — no second
      // painting, no second upload, still one credit. Only a layout fill
      // carries a second part.
      if (fill.back_face && secondHalfSharesPicture(plan.frame_template)) {
        fill.back_face = { ...fill.back_face, art_url: persisted.publicUrl };
      }
    }
    // (The receipt of what the AI wrote was kept when the server planned
    // the fill — insertFillJob — never from this row's plan, which its
    // owner may insert: the owner insert policy, migration 0059.)
    return {
      ...step,
      status: "done",
      fill,
      attempts: attempt,
      error: undefined,
      ...(imageModel ? { image_model: imageModel } : {}),
    };
  });
}

/** The shape a fill's picture is painted in (TODO 4.48b): the plan's
 *  `art_face` — a plan made before it paints for the frame it resolved and
 *  the fields it wrote (the default frame when it resolved none). */
function cardFillArtShape(plan: CardFillJobPlan): ArtShape {
  const face = plan.art_face;
  if (face) {
    return artShapeForFace({
      template: face.template,
      colorIdentity: face.color_identity,
      cardType: face.card_type,
      supertype: face.supertype,
      cost: face.cost,
    });
  }
  return artShapeForFace({
    template: plan.frame_template,
    colorIdentity: plan.fields.color_identity ?? null,
    cardType: plan.fields.card_type ?? null,
    supertype: plan.fields.supertype ?? null,
    cost: plan.fields.cost ?? null,
  });
}

/** The card job's single step — the shared card step with the single-card
 *  ledger reason and the user's locked frame. */
async function runSingleCardStep(
  userId: string,
  jobId: string,
  step: JobStep,
  plan: CardJobPlan,
): Promise<JobStep> {
  const style = plan.style?.trim()
    ? ` Rendered strictly in ${plan.style.trim()} style.`
    : "";
  return runGeneratedCardStep(userId, jobId, step, {
    reason: "generate_random_card",
    artLogAction: "generate_random_art",
    card: plan.card,
    style: plan.style,
    artPrompt: `${plan.card.art_prompt}${style} NO frame, NO borders, NO card layout, NO text or lettering anywhere in the image.`,
    createExtras: {
      frame_style: plan.frame_template
        ? { template: plan.frame_template }
        : undefined,
      // Designed for a deck → the same create-time linkage the Publish
      // panel's deck picker uses (createCardAction → deck_cards, main ×1).
      deck_id: plan.deck_id ?? undefined,
    },
  });
}

// Remix steps chain identity (30s, lib/ai/remix.ts) + source-art fetch +
// restyle + a t2i fallback inside the step route's 180s budget. These
// per-leg caps keep the worst-case sum (~160s) under the platform kill —
// a single generous cap does not compose across two image calls.
const SOURCE_ART_FETCH_TIMEOUT_MS = 10_000;
const REMIX_IMAGE_TIMEOUT_MS = 60_000;

// ---------------------------------------------------------------------------
// Deck generation
// ---------------------------------------------------------------------------

export type CreateDeckJobInput = {
  theme: string;
  style?: string;
  format: AiDeckFormat;
  size: number;
  /** Generate ADDITIONAL cards into this existing deck (must be owned).
   *  The plan reads the deck's current cards so new designs synergize —
   *  a 100-card read is a few thousand prompt tokens (~pennies). */
  deckId?: string;
  /** Tribe/archetype key (lib/decks/deck-types.ts) the deck is built around. */
  deckType?: string;
  /** Commander power bracket 1–5. */
  bracket?: number;
};

export type CreateDeckJobResult =
  | { ok: true; job: GenerationJobView; deckSlug: string }
  | { ok: false; error: string };

export async function createDeckGenerationJob(
  input: CreateDeckJobInput,
): Promise<CreateDeckJobResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to generate decks." };

  const supabase = await createClient();

  // ---- Add-to-existing mode: load the deck + its cards for synergy ----
  let existingDeck: OwnedDeckContext["deck"] | null = null;
  let existingContext: OwnedDeckContext["context"] | undefined;
  if (input.deckId) {
    const owned = await loadOwnedDeckContext(supabase, input.deckId, user.id);
    if (!owned) return { ok: false, error: "Deck not found or not yours." };
    existingDeck = owned.deck;
    existingContext = owned.context;
  }

  // The deck's format decides whether a bracket applies at all (TODO
  // DK5.14: Commander only) — a stored bracket on a deck that left Commander
  // is never handed to the AI. A deck type is a key from the list or none.
  const planFormat = (existingDeck?.format as DeckFormat) ?? input.format;
  const deckType = deckTypeByKey(input.deckType ?? existingDeck?.deck_type ?? null);
  let planResult;
  try {
    planResult = await generateDeckPlan({
      theme: input.theme,
      style: input.style,
      format: planFormat,
      size: input.size,
      existing: existingContext,
      deckType,
      bracket: formatHasBracket(planFormat) ? (input.bracket ?? existingDeck?.bracket ?? null) : null,
    });
  } catch (error) {
    const failed = planDesignFailure(error, "deck");
    return { ok: false, error: failed.error };
  }

  let deckId = existingDeck?.id;
  let deckSlug = existingDeck?.slug;
  if (!deckId) {
    // AI-generated decks ship PUBLIC by default (owner decision, 2026-07-10).
    const created = await createDeckAction(
      {
        title: planResult.concept.deck_title,
        description: planResult.concept.deck_description,
        format: input.format,
        visibility: "public",
        // Only a key the list knows (createDeckSchema refuses any other).
        deck_type: deckTypeByKey(input.deckType ?? null)?.key ?? null,
        bracket: formatHasBracket(input.format) ? (input.bracket ?? null) : null,
      },
      { redirectAfterCreate: false },
    );
    if (!created.ok) return { ok: false, error: "Couldn't create the deck." };
    deckId = created.deckId;
    deckSlug = created.slug;
  }

  const plan: DeckJobPlan = {
    deck_title: existingDeck?.title ?? planResult.concept.deck_title,
    strategy: planResult.concept.strategy,
    theme: input.theme.trim() || "designer's choice",
    style: input.style?.trim() || null,
    format: (existingDeck?.format as DeckFormat) ?? input.format,
    cards: planResult.cards,
    roles: planResult.slots.map((slot) => slot.role),
    quantities: planResult.slots.map((slot) => slot.quantity),
  };
  const steps: JobStep[] = planResult.cards.map((card, index) => ({
    key: `card:${index}`,
    label: card.title,
    status: "pending" as const,
  }));
  // No cover step (TODO DK6.3): the deck shows its default background
  // (lib/decks/cover.ts) until the owner uploads one.
  // The free how-to-play guide, written once every card is in.
  steps.push({ key: GUIDE_STEP_KEY, label: "How to play guide", status: "pending" });

  const { data: jobRow, error: insertError } = await supabase
    .from("ai_generation_jobs")
    .insert({
      owner_id: user.id,
      kind: "deck",
      status: "generating",
      request: {
        theme: input.theme,
        style: input.style ?? null,
        format: plan.format,
        size: input.size,
        deck_id: deckId,
        deck_slug: deckSlug,
        added_to_existing: Boolean(existingDeck),
      },
      plan: plan as unknown as Json,
      steps: steps as unknown as Json,
      deck_id: deckId,
    })
    .select(OWNER_JOB_COLUMNS)
    .single();
  if (insertError || !jobRow) {
    return { ok: false, error: "Couldn't persist the generation job." };
  }
  // The cards the AI designed, as the server has them (TODO CP1, migration
  // 0162): each step marks the card it saves only where this receipt holds
  // the plan's text — the job row is owner-insertable (0059).
  await recordAiReceipt(user.id, "job", planResult.cards);
  return {
    ok: true,
    job: jobRow as unknown as GenerationJobView,
    deckSlug: deckSlug ?? "",
  };
}

/** Theme/style the deck was originally generated with, for prefilling the
 *  "generate more cards" panel so additions stay stylistically consistent.
 *  Null when the deck has no AI-generation history. */
export async function getDeckAiSeed(
  deckId: string,
): Promise<{ theme: string | null; style: string | null } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_generation_jobs")
    .select("request, kind, created_at")
    .eq("deck_id", deckId)
    .in("kind", ["deck", "deck_remix"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const request = (data.request ?? {}) as { theme?: unknown; style?: unknown };
  return {
    theme: typeof request.theme === "string" && request.theme ? request.theme : null,
    style: typeof request.style === "string" && request.style ? request.style : null,
  };
}

/** getDeckAiSeed for many decks in one query — the creator's deck picker
 *  prefills theme/style from whichever AI job last touched each deck. */
export async function getDeckAiSeeds(
  deckIds: string[],
): Promise<Map<string, { theme: string | null; style: string | null }>> {
  const out = new Map<string, { theme: string | null; style: string | null }>();
  if (deckIds.length === 0) return out;
  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_generation_jobs")
    .select("deck_id, request, created_at")
    .in("deck_id", deckIds)
    .in("kind", ["deck", "deck_remix", "card"])
    .order("created_at", { ascending: false })
    .limit(deckIds.length * 5);
  for (const row of data ?? []) {
    if (!row.deck_id || out.has(row.deck_id)) continue;
    const request = (row.request ?? {}) as { theme?: unknown; style?: unknown };
    const theme = typeof request.theme === "string" && request.theme ? request.theme : null;
    const style = typeof request.style === "string" && request.style ? request.style : null;
    if (theme || style) out.set(row.deck_id, { theme, style });
  }
  return out;
}

export type CreateDeckRemixJobInput = {
  deckId: string;
  style: string;
  theme?: string;
  /** Max entries to remix this generation (batch cap). */
  limit: number;
  /** The jobs route's estimate (lib/ai/remix-estimate.ts): the credits each
   *  entry reserves, by deck_cards id — 2 for a double-faced printing that
   *  lands on its bodies (TODO 5.4). An entry it doesn't name costs 1 and is
   *  remixed one-faced. */
  creditsByEntry?: Readonly<Record<string, number>>;
};

export async function createDeckRemixJob(
  input: CreateDeckRemixJobInput,
): Promise<CreateDeckJobResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to remix decks." };

  const supabase = await createClient();
  const { data: deck } = await supabase
    .from("decks")
    .select("id, title, description, format, owner_id")
    .eq("id", input.deckId)
    .maybeSingle();
  if (!deck || deck.owner_id !== user.id) {
    return { ok: false, error: "Deck not found or not yours." };
  }

  const items = await listDeckCards(deck.id);
  // Emblems are not remixed (owner 2026-10-13): the user's own are left
  // out before the batch cap — the estimate's own filter — and a printed
  // one is what the estimate priced 0. No step, no charge; the new deck
  // has no emblem.
  // …and so are the user's own cards moderation hid (0156; owner
  // 2026-10-30): no step, no charge.
  const { remixable, ownEmblems, moderationLocked } = remixableDeckItems(items);
  const capped = remixable.slice(0, input.limit);
  const taken = capped.filter((item) => input.creditsByEntry?.[item.entry.id] !== 0);
  if (taken.length === 0) {
    return {
      ok: false,
      error:
        moderationLocked > 0
          ? "Nothing to remix — emblems and cards hidden by moderation aren't remixed."
          : ownEmblems > 0 || capped.length > 0
          ? "Nothing to remix — emblems aren't remixed."
          : "Nothing to remix — the deck has no resolved cards yet.",
    };
  }
  const skipped = remixable.length - capped.length;

  // Remix copies ship PUBLIC too — same posture as generated decks.
  const created = await createDeckAction(
    {
      title: `${deck.title} (AI remix)`.slice(0, 120),
      description: deck.description ?? undefined,
      format: deck.format,
      visibility: "public",
    },
    { redirectAfterCreate: false },
  );
  if (!created.ok) return { ok: false, error: "Couldn't create the remix deck." };

  const plan: DeckRemixJobPlan = {
    deck_title: deck.title,
    style: input.style.trim(),
    theme: input.theme?.trim() || null,
    entries: taken.map((item) => {
      const credits = input.creditsByEntry?.[item.entry.id];
      return {
        board: item.entry.board,
        quantity: item.entry.quantity,
        name: item.entry.name,
        card_id: item.entry.card_id,
        scryfall_id: item.entry.scryfall_id,
        // A double-faced printing's two pictures (TODO 5.4): only what the
        // estimate priced; everything else is one credit, one face.
        ...(credits !== undefined && credits > 1 ? { credits } : {}),
      };
    }),
    skipped,
  };
  const steps: JobStep[] = plan.entries.map((entry, index) => ({
    key: `remix:${index}`,
    label: entry.name,
    status: "pending" as const,
    ...(entry.credits !== undefined && entry.credits > 1 ? { credits: entry.credits } : {}),
  }));
  // No cover step (TODO DK6.3) — the remix deck shows its default background.
  // Same free guide step as a generated deck — pushed BEFORE the insert (it
  // used to land after, into the discarded local array, so remix decks never
  // got a "How to play" guide).
  steps.push({ key: GUIDE_STEP_KEY, label: "How to play guide", status: "pending" });

  const { data: jobRow, error: insertError } = await supabase
    .from("ai_generation_jobs")
    .insert({
      owner_id: user.id,
      kind: "deck_remix",
      status: "generating",
      request: {
        source_deck_id: deck.id,
        style: input.style,
        theme: input.theme ?? null,
        deck_id: created.deckId,
        deck_slug: created.slug,
        skipped,
      },
      plan: plan as unknown as Json,
      steps: steps as unknown as Json,
      deck_id: created.deckId,
    })
    .select(OWNER_JOB_COLUMNS)
    .single();
  if (insertError || !jobRow) {
    return { ok: false, error: "Couldn't persist the remix job." };
  }
  return {
    ok: true,
    job: jobRow as unknown as GenerationJobView,
    deckSlug: created.slug,
  };
}


/** Paint a generated card's picture and store it — the image (its prompt
 *  ladder, inside the step's budget) and persistGeneratedArt (the nudity
 *  scan on the bytes: a blocked picture is never stored, `art_blocked`). */
async function paintGeneratedArt(
  prompts: readonly string[],
  shape: ArtShape,
): Promise<{ ok: true; url: string; model: string } | { ok: false; error: string; failure: AiFailureKind }> {
  // Painted in the shape of the card's own art window (TODO 4.48b). The
  // card is created (or attached) and baked after, in the same 180 s
  // function: the picture waits a little less than a fill's.
  const image = await generateImageWithFallbacks(prompts, shape, { budgetMs: CARD_STEP_IMAGE_BUDGET_MS });
  if (!image.ok) return { ok: false, error: image.error, failure: image.failure };
  const persisted = await persistGeneratedArt(image.bytes, image.contentType);
  // A picture our nudity scan blocked (never stored) or one not stored.
  if (!persisted.ok) return { ok: false, error: persisted.error, failure: persisted.failure };
  return { ok: true, url: persisted.publicUrl, model: image.model };
}

/**
 * Paint an EXISTING card's art and PUBLISH it in one updateCardAction call —
 * through the action (never a raw table update) so validation runs and the
 * Satori bake fires for the now-public card. Only a step whose card a job
 * planned before paint-first created (#722) still comes here: a new card is
 * created with its art (runGeneratedCardStep). AI output defaults to public
 * (owner decision, 2026-07-10).
 */
async function paintAndPublishCard(
  cardId: string,
  prompts: readonly string[],
  shape: ArtShape,
): Promise<{ ok: true; model: string; forcedPrivate?: ForcedPrivateNotice } | { ok: false; error: string; failure: AiFailureKind }> {
  const painted = await paintGeneratedArt(prompts, shape);
  if (!painted.ok) return painted;

  const updated = await updateCardAction(cardId, {
    art_url: painted.url,
    // The automatic fit (TODO 3b.18): the picture fills the frame's window,
    // centred — whatever frame the plan picked.
    art_position: fitArtToWindow(),
    visibility: "public",
  });
  if (!updated.ok) {
    const detail =
      updated.formError ??
      Object.values(updated.fieldErrors ?? {})[0] ??
      "Couldn't attach the art.";
    return { ok: false, error: detail, failure: "save_failed" };
  }
  // The card's text held strong language: the action stored it private
  // instead (owner policy 2026-10-28) — never a failed step.
  return updated.forcedPrivate ? { ok: true, model: painted.model, forcedPrivate: updated.forcedPrivate } : { ok: true, model: painted.model };
}

/**
 * What createCardAction's frame gates would refuse a generated card's
 * payload on (verification in the frame's colour, a second part in its own,
 * the kind gate) — read BEFORE its picture is painted, so a refused save
 * costs no paint. The action still gates the insert itself; this is the
 * same three calls on the same fields, never a looser or a stricter rule.
 */
async function generatedCardSaveRefusal(userId: string, payload: Record<string, unknown>): Promise<string | null> {
  const frameStyle = (payload.frame_style ?? undefined) as
    | (FrameAnatomyStyle & { template?: string })
    | undefined;
  const template = frameStyle?.template;
  const colors = payload.color_identity as ColorIdentity[] | undefined;
  let verifiedKeys: Set<string>;
  try {
    verifiedKeys = new Set(await getVerifiedFrameKeys());
  } catch (err) {
    // The create would refuse it the same way (createCardAction): try
    // again — refunded, unpainted.
    if (isVerifiedFramesUnavailable(err)) return FRAME_LIST_UNAVAILABLE_MESSAGE;
    throw err;
  }
  const gateError = frameGateError(
    template,
    frameGateColors(
      template,
      { partColor: frameStyle?.partColor ?? true, firstPartColor: frameStyle?.firstPartColor, plainLandMaster: frameStyle?.plainLandMaster },
      colors,
    ),
    verifiedKeys,
    // (The save's own type rule: an artifact on a frame that dresses its
    // colour as the artifact master, TODO 5.9.)
    { cardType: payload.card_type as string | undefined, supertype: payload.supertype as string | undefined },
  );
  if (gateError) return gateError;
  if (drawsPartColor(template) && frameStyle?.partColor !== false) {
    const partError = partColorGateError(
      template,
      (payload.back_face as { color_identity?: ColorIdentity[] } | null | undefined)?.color_identity,
      verifiedKeys,
    );
    if (partError) return partError;
  }
  const kindError = frameKindGateError(template, cardFieldsFace(payload as CardKindFields));
  if (kindError) return kindError;
  // A `{*CODE}` the maker has no symbol for (new pips PR 6): the design was
  // linted against the symbols they had at PLAN time, and one deleted for
  // good since (a removed one is still theirs) would fail the save after the
  // picture — refused here instead, unpainted. No read unless the card names
  // a code.
  if (hasCustomSymbol(JSON.stringify(payload))) {
    const unknown = await unknownSymbolFieldError(await createClient(), userId, payload, null);
    if (unknown) return unknown.message;
  }
  return null;
}

function createFailureMessage(result: Extract<CreateCardResult, { ok: false }>): string {
  return (
    result.formError ??
    Object.values(result.fieldErrors ?? {})[0] ??
    "Card creation failed."
  );
}

/** Point the freshly-membered deck entry at the right board/quantity (the
 *  create flow always inserts board=main ×1). */
async function setDeckEntryDetails(
  deckId: string,
  cardId: string,
  board: string,
  quantity: number,
): Promise<void> {
  if (board === "main" && quantity === 1) return;
  const supabase = await createClient();
  await supabase
    .from("deck_cards")
    .update({ board, quantity })
    .eq("deck_id", deckId)
    .eq("card_id", cardId);
}

function deckArtPrompt(plan: DeckJobPlan, card: DesignedCard): string {
  const style = plan.style?.trim()
    ? `Rendered strictly in ${plan.style.trim()} style.`
    : "Painterly high-fantasy illustration style.";
  return [
    `Fantasy trading-card illustration for the deck "${plan.deck_title}".`,
    style,
    "One cohesive deck: consistent rendering technique, palette, and lighting across all cards.",
    card.art_prompt,
    "NO frame, NO borders, NO card layout, NO text or lettering anywhere in the image.",
  ].join(" ");
}

/** One card of a DECK job — the shared card step linked into the deck, with
 *  the commander slot forced Legendary and pointed at the right board. */
async function runDeckCardStep(
  userId: string,
  job: GenerationJobRow,
  step: JobStep,
  plan: DeckJobPlan,
  cardIndex: number,
): Promise<JobStep> {
  const card = plan.cards[cardIndex];
  // Commander slot: force the Legendary supertype the frame renders — added
  // to whatever words the design gave it (a "Snow" commander was saved
  // non-legendary when only an EMPTY supertype got the word).
  const isCommander = plan.roles[cardIndex] === "commander";
  const supertype = isCommander
    ? withSupertypeWord(card.supertype, "Legendary")
    : card.supertype ?? undefined;
  // The card's FRAME (owner 2026-10-14): before, a deck card saved none and
  // every one drew the default creature frame — a land, an artifact too.
  // It lands as a single generated card lands (resolveGeneratedFrame, the
  // same verified set and dresses), asked for its type's M15 standard
  // (deckCardFrameRequest). Resolved here, not at plan time, so the stored
  // plan is what it was; a card already created (a retried step) is never
  // re-framed. Where that frame (or its dress) isn't published in the
  // card's colour, no template — the default frame, as before — never a
  // random other era or showcase (owner 2026-10-14). A saga, a snow card and
  // a token follow their own looks where verified (resolveDeckCardFrame:
  // the saga frame, the snow frames, a new token's full-art design).
  const deckVerifiedKeys = step.card_id ? null : await verifiedKeysOrNull();
  if (!step.card_id && !deckVerifiedKeys) return { ...step, status: "failed", error: FRAME_LIST_UNAVAILABLE_MESSAGE };
  const frameTemplate = step.card_id || !deckVerifiedKeys
    ? null
    : resolveDeckCardFrame({
        cardType: card.card_type,
        colorIdentity: card.color_identity,
        verifiedKeys: deckVerifiedKeys,
        face: {
          cardType: card.card_type,
          supertype,
          subtypes: card.subtypes,
          title: card.title,
          rulesText: card.rules_text,
          flavorText: card.flavor_text,
          power: card.power,
          toughness: card.toughness,
        },
      });
  return runGeneratedCardStep(userId, job.id, step, {
    reason: "generate_deck",
    artLogAction: "generate_deck_cards",
    card,
    artPrompt: deckArtPrompt(plan, card),
    style: plan.style,
    createExtras: {
      supertype,
      deck_id: job.deck_id ?? undefined,
      frame_style: frameTemplate ? { template: frameTemplate } : undefined,
    },
    afterCreate: async (cardId) => {
      if (job.deck_id) {
        await setDeckEntryDetails(
          job.deck_id,
          cardId,
          isCommander ? "commander" : "main",
          plan.quantities[cardIndex] ?? 1,
        );
      }
    },
  });
}

/** The step error of a remix whose renamed text no longer has its source's
 *  tiers (a station card: Spacecraft, Planets). */
export const REMIX_STATION_SHAPE_LOST =
  "The new name changed this card's tiers — retry this card.";

/** A leveler remix whose new name made or unmade a level line (TODO 4.5e,
 *  PR 2): failed before the art, refunded. */
export const REMIX_LEVELER_SHAPE_LOST =
  "The new name changed this card's levels — retry this card.";

/** A prototype remix whose new name made, unmade or rewrote a Prototype
 *  line (TODO 4.7, the frame's AI PR): failed before the art, refunded. */
export const REMIX_PROTOTYPE_SHAPE_LOST =
  "The new name changed this card's Prototype line — retry this card.";

/** A Class / Case remix whose new name made, unmade or rewrote a level line,
 *  the Class reminder or a Case's To solve / Solved words (TODO 4.5e PR 4,
 *  owner Q14 (a)): failed before the art, refunded. */
export const REMIX_CLASS_CASE_SHAPE_LOST =
  "The new name changed this card's levels or sections — retry this card.";

/** A mutate remix whose new name made, unmade or rewrote a Mutate line
 *  (TODO 4.7's mutate, its AI PR — owner Q14 (a)): failed before the art,
 *  refunded. */
export const REMIX_MUTATE_SHAPE_LOST =
  "The new name changed this card's Mutate line — retry this card.";

/** A fuse remix whose new name made, unmade or rewrote a half's Fuse line
 *  (TODO 4.7's fuse, owner Q14 (a)): failed before the art, refunded. */
export const REMIX_FUSE_SHAPE_LOST =
  "The new name changed this card's Fuse line — retry this card.";

async function runDeckRemixStep(
  userId: string,
  job: GenerationJobRow,
  step: JobStep,
  plan: DeckRemixJobPlan,
  entry: DeckRemixPlanEntry,
): Promise<JobStep> {
  // Retry after a partial failure: the card exists, only art might be
  // missing — runDeckRemixStep regenerates nothing that already succeeded.
  if (step.card_id) {
    return { ...step, status: "done", error: undefined };
  }

  // An EMBLEM is not remixed (owner 2026-10-13). A new plan has no step for
  // one; an older plan's step is refused here — before the reserve, so no
  // ledger row is written, and before any AI call.
  // …nor is a card moderation hid (0156), refused the same way.
  if (entry.card_id) {
    const source = await getCardById(entry.card_id);
    if (isModerationLocked(source)) {
      return { ...step, status: "failed", error: REMIX_MODERATION_LEFT_OUT, spend_ref: null };
    }
    if (isEmblemRemixSource(source)) {
      return { ...step, status: "failed", error: REMIX_EMBLEM_LEFT_OUT, spend_ref: null };
    }
  }

  // A failed remix step carries no card_id, so its retry reruns the whole
  // pipeline; the credit wrapper refunds every failed attempt. A
  // double-faced entry reserves its two credits (the plan's, TODO 5.4) —
  // one charge, one ledger ref, settled with the step (migration 0106).
  return withCreditedStep(userId, job.id, remixEntryCredits(entry), "generate_deck", step, () =>
    executeDeckRemixStep(userId, job, step, plan, entry),
  );
}

/** The credits a remix plan entry reserves: its priced amount, else one. */
function remixEntryCredits(entry: Pick<DeckRemixPlanEntry, "credits">): number {
  return entry.credits !== undefined && entry.credits > 1 ? entry.credits : 1;
}

async function executeDeckRemixStep(
  userId: string,
  job: GenerationJobRow,
  step: JobStep,
  plan: DeckRemixJobPlan,
  entry: DeckRemixPlanEntry,
): Promise<JobStep> {
  // ---- Source mechanics ----
  type Mechanics = {
    title: string;
    cost?: string;
    card_type?: string;
    supertype?: string;
    subtypes: string[];
    rarity?: string;
    color_identity?: string[];
    rules_text?: string;
    flavor_text?: string;
    power?: string;
    toughness?: string;
    loyalty?: string;
    defense?: string;
    parent_card_id?: string;
    source_scryfall_id?: string;
    frame_template?: string;
    /** The crown / two-colour switches: a Scryfall entry's printing's
     *  (importedAnatomy); an own card's EXPLICIT ones (storedAnatomyOf — the
     *  creator's remix keeps them too), so a parent switched off stays off.
     *  A switch nobody set gets the new-card default (createCardAction). */
    anatomy?: FrameAnatomyStyle;
    /** A layout frame's second half (TODO 1.22) or a double-faced body's
     *  back face — a Scryfall entry's printing's, or an own card's where
     *  its frame is kept (ownCardRemixFrame). */
    back_face?: CardBackFace;
    /** Where the card saves instead when it saves with text and its frame
     *  draws none (TODO 1.24, remixSavedFrame): a printing's registry
     *  stand-in; an own token's 2014–19 arch, else `null` for an own card
     *  = the default landing (no template), as it landed before its frame
     *  was kept (ownCardTextStandIn); absent = none, the landing stands. */
    text_stand_in?: FrameTemplate | null;
    /** A pinned tall-box printing on the arch's tall box (TODO 4.55): the
     *  remix keeps the printed height (remixSavedFrame). */
    printed_height?: true;
    /** An own STATION card's "power / toughness on this tier" choice where
     *  its rows say more than its text (stationPtChoiceOf) — the remix
     *  keeps the plate where its maker put it (TODO 4.27a, PR 3). */
    station_pt_tier?: number | null;
    art_url?: string | null;
  };
  let mechanics: Mechanics;

  if (entry.card_id) {
    const source = await getCardById(entry.card_id);
    if (!source) {
      return { ...step, status: "failed", error: "Source card is gone." };
    }
    // The source's frame travels (owner 2026-10-13) where the save's own
    // gates pass it — published in the card's colour, right for the kind,
    // a double-faced body with its back's body verified too — else the
    // card lands as before (no template). ownCardRemixFrame is what the
    // estimate priced the entry with; a one-credit entry stays one-faced.
    const doubleFacedPlan = remixEntryCredits(entry) >= DFC_REMIX_CREDITS;
    const ownVerifiedKeys = await verifiedKeysOrNull();
    if (!ownVerifiedKeys) return { ...step, status: "failed", error: FRAME_LIST_UNAVAILABLE_MESSAGE };
    const kept = ownCardRemixFrame(source, ownVerifiedKeys, {
      singleFace: !doubleFacedPlan,
    });
    // Two credits were reserved for both faces: bodies withdrawn since are
    // refused rather than charged two for one picture (refunded).
    if (doubleFacedPlan && remixCreditsOf(kept) < DFC_REMIX_CREDITS) {
      return { ...step, status: "failed", error: REMIX_DFC_FRAMES_GONE };
    }
    mechanics = {
      title: source.title,
      cost: source.cost ?? undefined,
      card_type: source.card_type ?? undefined,
      supertype: source.supertype ?? undefined,
      subtypes: source.subtypes ?? [],
      rarity: source.rarity ?? undefined,
      color_identity: source.color_identity,
      rules_text: ownCardRulesText(source),
      flavor_text: source.flavor_text ?? undefined,
      power: source.power ?? undefined,
      toughness: source.toughness ?? undefined,
      loyalty: source.loyalty ?? undefined,
      defense: source.defense ?? undefined,
      parent_card_id: source.id,
      art_url: source.art_url,
      // (Each part in its own colour OFF where a part's colour isn't
      // verified on the kept frame — TODO 4.26, M1.)
      anatomy: kept.part_color_off ? { ...storedAnatomyOf(source.frame_style), partColor: false } : storedAnatomyOf(source.frame_style),
      frame_template: kept.frame_template,
      back_face: kept.back_face,
      text_stand_in: ownCardTextStandIn(source, ownVerifiedKeys),
      ...(isStationFrame(kept.frame_template)
        ? { station_pt_tier: stationPtChoiceOf(source.rules_text, source.face_content) }
        : {}),
    };
  } else if (entry.scryfall_id) {
    const scry = await getScryfallCardById(entry.scryfall_id);
    if (!scry) {
      return { ...step, status: "failed", error: "Couldn't resolve the printing." };
    }
    // The frame resolves like the creator import (TODO 1.22): the
    // printing's frame when it is published in the card's colour, else its
    // card type's standard; a layout kind on its layout template with the
    // printed card type. Nothing published in the colour fails the step
    // plainly, before any credit-costing art is generated. A double-faced
    // printing keeps its back face only when the plan priced it (two
    // credits, TODO 5.4); a one-credit entry is remixed one-faced.
    const doubleFacedPlan = remixEntryCredits(entry) >= DFC_REMIX_CREDITS;
    const printingVerifiedKeys = await verifiedKeysOrNull();
    if (!printingVerifiedKeys) return { ...step, status: "failed", error: FRAME_LIST_UNAVAILABLE_MESSAGE };
    // A List printing prints its SOURCE's collector line (TODO 4.76
    // follow-up): its style is read from the source's set, fetched as the
    // import route fetches it (collectorSetCodeOf → getScryfallSet, cached a
    // day) — one call per List entry. A set Scryfall can't answer leaves
    // what the route leaves: the style only where the List date settles it.
    // Every other printing maps as before (its style needs no set).
    const listSourceCode = listStampOfPrinting(scry) ? collectorSetCodeOf(scry) : null;
    const listSourceSet = listSourceCode ? await getScryfallSet(listSourceCode) : undefined;
    const resolved = scryfallRemixMechanics(
      // Oracle's own rules (TODO 6.2): the remix renames them itself.
      mapScryfallToFormPatch(scry, { oracleRules: true, ...(listSourceSet !== undefined ? { set: listSourceSet } : {}) }),
      entry.name,
      printingVerifiedKeys,
      { singleFace: !doubleFacedPlan },
    );
    if (!resolved.ok) {
      return { ...step, status: "failed", error: resolved.error };
    }
    // A printed emblem an older plan still carries (a new plan leaves it
    // out): refused before any AI call — the wrapper hands the credit back.
    if (isEmblemRemixSource(resolved.mechanics)) {
      return { ...step, status: "failed", error: REMIX_EMBLEM_LEFT_OUT };
    }
    // The plan reserved two credits for both faces: a landing that lost
    // its bodies since (a tick withdrawn) is refused rather than charged
    // two for one picture — the wrapper refunds it.
    if (doubleFacedPlan && remixCreditsOf(resolved.mechanics) < DFC_REMIX_CREDITS) {
      return { ...step, status: "failed", error: REMIX_DFC_FRAMES_GONE };
    }
    mechanics = {
      ...resolved.mechanics,
      // Real-card art is NEVER restyled — we don't touch the scan. Fresh
      // art is generated from the identity's text description instead.
      art_url: null,
    };
  } else {
    return { ...step, status: "failed", error: "Entry has no source card." };
  }

  // ---- New identity (mechanics untouched) ----
  // A two-part layout card is renamed on BOTH halves in the same call
  // (owner decision B3, 2026-09-29): the second half rides along only when
  // the landed frame paints it (scryfallRemixMechanics).
  let identity;
  try {
    identity = await generateRemixIdentity({
      card: {
        title: mechanics.title,
        cost: mechanics.cost ?? null,
        card_type: (mechanics.card_type ?? "creature") as never,
        supertype: mechanics.supertype ?? null,
        subtypes: mechanics.subtypes,
        rules_text: mechanics.rules_text ?? null,
        flavor_text: mechanics.flavor_text ?? null,
        power: mechanics.power ?? null,
        toughness: mechanics.toughness ?? null,
      },
      secondHalf: mechanics.back_face
        ? {
            layout: remixSecondHalfLayout(mechanics.frame_template),
            face: mechanics.back_face,
          }
        : null,
      style: plan.style,
      theme: plan.theme ?? undefined,
    });
  } catch (error) {
    // The identity call's raw error goes to the log; the step says what
    // kind of failure it was (lib/ai/failure.ts).
    const failed = planDesignFailure(error, `deck_remix step ${step.key}`);
    return { ...step, status: "failed", error: AI_FAILURE_COPY[failed.code], failure: failed.code };
  }
  // The new names on the card: the rules text follows them (no source name
  // left on a renamed card), and a second half without a new name fails
  // here — before the art is paid for.
  // (On the leveler frame, TODO 4.5e PR 2, the LEVEL, P/T and Level up
  // lines hold no name and are never renamed: isLevelerStructureLine — nor,
  // on the Prototype frame, TODO 4.7, the Prototype line:
  // isPrototypeStructureLine — nor, on a Class frame, TODO 4.5e PR 4, the
  // reminder and the level lines: isClassStructureLine — nor, on the mutate
  // frame, TODO 4.7's mutate, the Mutate line: isMutateStructureLine — nor,
  // on the fuse dress, TODO 4.7's fuse, either half's Fuse line:
  // isFuseStructureLine.)
  const remixClassSections = classFrameSections(mechanics.frame_template);
  const remixOnFuse = isFuseFrame(mechanics.frame_template);
  const named = applyRemixNames(
    mechanics,
    identity,
    isLevelerFrame(mechanics.frame_template)
      ? { keepLine: isLevelerStructureLine }
      : isPrototypeFrame(mechanics.frame_template)
        ? { keepLine: isPrototypeStructureLine }
        : remixClassSections === "levels"
          ? { keepLine: isClassStructureLine }
          : isMutateFrame(mechanics.frame_template)
            ? { keepLine: isMutateStructureLine }
            : remixOnFuse
              ? { keepLine: isFuseStructureLine, keepBackLine: isFuseStructureLine }
              : {},
  );
  if (!named.ok) {
    return { ...step, status: "failed", error: named.error };
  }

  // An own card's kept frame is judged again on the card as it SAVES: the
  // kind gate reads the name (a basic-only frame: "Wastes" renamed is no
  // basic land), so a frame the new name no longer fits falls back to the
  // default landing here — never a refused save after the art. Only a
  // one-faced frame can be refused by a name.
  if (
    entry.card_id &&
    mechanics.frame_template &&
    !mechanics.back_face &&
    frameKindGateError(
      mechanics.frame_template,
      cardFieldsFace({
        card_type: mechanics.card_type,
        supertype: mechanics.supertype,
        subtypes: mechanics.subtypes,
        title: named.title,
        rules_text: named.rules_text,
      }),
    ) !== null
  ) {
    mechanics = { ...mechanics, frame_template: undefined };
  }

  // A remix that lands on a STATION frame (TODO 4.27a, PR 3) keeps its
  // source's tiers: the rules are copied, only the card's names in them
  // change. A new name that made or unmade a tier line (an own card whose
  // title is a tier's number: "9" in "9+ | Flying") fails the step HERE —
  // before the art is paid for, like every other naming refusal — and the
  // wrapper refunds it. (The landing is final as far as the station frame
  // goes: remixSavedFrame below only ever moves a token or a textless
  // frame.)
  if (isStationFrame(mechanics.frame_template) && !sameStationShape(mechanics.rules_text, named.rules_text)) {
    return { ...step, status: "failed", error: REMIX_STATION_SHAPE_LOST };
  }
  // …and so does one on the LEVELER frame (TODO 4.5e, PR 2): its levels —
  // its LEVEL, P/T and Level up lines, which the renaming leaves alone; a
  // new name that made one of another line fails here.
  if (isLevelerFrame(mechanics.frame_template) && !sameLevelerShape(mechanics.rules_text, named.rules_text)) {
    return { ...step, status: "failed", error: REMIX_LEVELER_SHAPE_LOST };
  }
  // …and one on the PROTOTYPE frame (TODO 4.7, the frame's AI PR): its
  // Prototype line, which the renaming leaves alone; a new name that made
  // one of another line fails here.
  if (isPrototypeFrame(mechanics.frame_template) && !samePrototypeShape(mechanics.rules_text, named.rules_text)) {
    return { ...step, status: "failed", error: REMIX_PROTOTYPE_SHAPE_LOST };
  }
  // …and one on a CLASS or CASE frame (TODO 4.5e PR 4, owner Q14 (a)): its
  // reminder and level lines, or its To solve / Solved words, byte for byte
  // — a new name that made, unmade or rewrote one fails here.
  const savedClassSections = classFrameSections(mechanics.frame_template);
  if (savedClassSections && !sameClassCaseShape(mechanics.rules_text, named.rules_text, savedClassSections)) {
    return { ...step, status: "failed", error: REMIX_CLASS_CASE_SHAPE_LOST };
  }
  // …and one on the MUTATE frame (TODO 4.7's mutate, its AI PR — owner Q14
  // (a)): its Mutate line, first and byte for byte, which the renaming
  // leaves alone; a new name that made, unmade or moved one fails here.
  if (isMutateFrame(mechanics.frame_template) && !sameMutateShape(mechanics.rules_text, named.rules_text)) {
    return { ...step, status: "failed", error: REMIX_MUTATE_SHAPE_LOST };
  }
  // …and one on the FUSE dress (TODO 4.7's fuse, owner Q14 (a)): each half's
  // Fuse line, which the renaming leaves alone; a new name that made, unmade
  // or rewrote one fails here.
  if (
    remixOnFuse &&
    !sameFuseShape(
      { front: mechanics.rules_text, back: mechanics.back_face?.rules_text },
      { front: named.rules_text, back: named.back_face?.rules_text },
    )
  ) {
    return { ...step, status: "failed", error: REMIX_FUSE_SHAPE_LOST };
  }

  // ---- The frames the card SAVES on, decided BEFORE any art (owner Round
  //      78): the front's (remixSavedFrame) and a double-sided token's back
  //      under it — a back that can't follow a stand-in keeps the pair on
  //      its landing; one that can't be saved at all fails the step here,
  //      refunded, never after two pictures are paid for. ----
  // The printing's frame followed its PRINTED text; the remix saves the AI's
  // flavour, so a token's text box follows the text it saves with (TODO 4.49
  // (b), owner decision 5) — the creator's and the other AI jobs' rule.
  // And no remix saves a text on a frame that draws none (TODO 1.24): a
  // `textless` landing gives way to its stand-in when the card saves with
  // rules or flavour text, and stands when it saves with none
  // (remixSavedFrame — one rule for a printing and an own card).
  const savedVerifiedKeys = mechanics.frame_template ? await verifiedKeysOrNull() : new Set<string>();
  if (!savedVerifiedKeys) return { ...step, status: "failed", error: FRAME_LIST_UNAVAILABLE_MESSAGE };
  const savedFrames = mechanics.frame_template
    ? remixSavedFrames({
        standIn: mechanics.text_stand_in,
        printedHeight: mechanics.printed_height === true,
        template: mechanics.frame_template as FrameTemplate,
        cardType: mechanics.card_type as CardType | undefined,
        supertype: mechanics.supertype,
        subtypes: mechanics.subtypes,
        rulesText: named.rules_text,
        flavorText: identity.flavor_text,
        power: mechanics.power,
        toughness: mechanics.toughness,
        colorIdentity: (mechanics.color_identity ?? ["colorless"]) as ColorIdentity[],
        verifiedKeys: savedVerifiedKeys,
        back: named.back_face ?? null,
      })
    : ({ ok: true, template: undefined } as const);
  if (!savedFrames.ok) {
    return { ...step, status: "failed", error: REMIX_DFC_FRAMES_GONE };
  }
  const frameTemplate = savedFrames.template;
  // The fresh pictures' shapes (TODO 4.48b): the windows of the frames the
  // card SAVES on, decided just above — the front's, and a double-faced
  // back's own body (else the front's). The restyle keeps its source's.
  const frontArtFace: ArtFace = {
    template: frameTemplate ?? null,
    colorIdentity: mechanics.color_identity ?? ["colorless"],
    cardType: mechanics.card_type ?? null,
    supertype: mechanics.supertype ?? null,
    cost: mechanics.cost ?? null,
    style: mechanics.anatomy ?? null,
  };

  // ---- Art (REQUIRED — a remix is the art; failures fail the step so the
  //      user can retry, rather than silently shipping the old artwork) ----
  await logAiCall(userId, "remix_art");
  let artUrl: string | undefined;
  let artError: string | null = null;
  // Why the picture failed, for the step's `failure` (a nudity-scan block is
  // `art_blocked` with its own sentence: lib/ai/random-art.ts).
  let artFailure: AiFailureKind | undefined;
  // Which model(s) painted the step's pictures (JobStep.image_model).
  const imageModels: string[] = [];
  if (mechanics.art_url && isAllowedServerImageFetchUrl(mechanics.art_url)) {
    try {
      const sourceResponse = await fetch(mechanics.art_url, {
        signal: AbortSignal.timeout(SOURCE_ART_FETCH_TIMEOUT_MS),
      });
      if (sourceResponse.ok) {
        const contentType =
          sourceResponse.headers.get("content-type") ?? "image/png";
        const restyled = await restyleImage({
          source: new Uint8Array(await sourceResponse.arrayBuffer()),
          sourceContentType: contentType,
          prompt: `Re-render this artwork in ${plan.style} style. ${identity.art_instruction}`,
          timeoutMs: REMIX_IMAGE_TIMEOUT_MS,
        });
        if (restyled.ok) {
          const persisted = await persistGeneratedArt(
            restyled.bytes,
            restyled.contentType,
          );
          if (persisted.ok) {
            artUrl = persisted.publicUrl;
            imageModels.push(restyled.model ?? "restyle");
          } else {
            // Blocked or not stored: the fresh picture below is the retry
            // (still the step's one credit).
            artError = persisted.error;
            artFailure = persisted.failure;
          }
        } else {
          artError = restyled.error;
          artFailure = restyled.failure;
        }
      }
    } catch {
      // fall through to fresh generation below
    }
  }
  if (!artUrl) {
    const generated = await generatePlainImage(
      `${identity.art_instruction} Style: ${plan.style}.`,
      artShapeForFace(frontArtFace),
      { timeoutMs: REMIX_IMAGE_TIMEOUT_MS },
    );
    if (generated.ok) {
      const persisted = await persistGeneratedArt(
        generated.bytes,
        generated.contentType,
      );
      if (persisted.ok) {
        artUrl = persisted.publicUrl;
        imageModels.push(generated.model);
      } else {
        artError = persisted.error;
        artFailure = persisted.failure;
      }
    } else {
      artError = generated.error;
      artFailure = generated.failure;
    }
  }
  if (!artUrl) {
    return {
      ...step,
      status: "failed",
      error: artError ?? "Art generation failed — retry this card.",
      ...(artFailure ? { failure: artFailure } : {}),
    };
  }

  // ---- The back face's own picture (TODO 5.4, owner Q4: two credits) ----
  // A double-faced landing paints its back from the identity's second
  // instruction; a back without art would save private (the gate's
  // both-arts rule), so a failed second picture fails the step — and the
  // wrapper refunds both credits.
  let backArtUrl: string | undefined;
  // (…and a double-sided token's back — TODO 5.5 (c) — the same.)
  if (named.back_face && mechanics.frame_template && templateTakesBackBody(mechanics.frame_template)) {
    const instruction = identity.second_art_instruction?.trim() || identity.art_instruction;
    const generated = await generatePlainImage(
      `${instruction} Style: ${plan.style}.`,
      artShapeForBackFace(frontArtFace, named.back_face),
      { timeoutMs: REMIX_IMAGE_TIMEOUT_MS },
    );
    if (generated.ok) {
      const persisted = await persistGeneratedArt(generated.bytes, generated.contentType);
      if (persisted.ok) {
        backArtUrl = persisted.publicUrl;
        imageModels.push(generated.model);
      } else {
        artError = persisted.error;
        artFailure = persisted.failure;
      }
    } else {
      artError = generated.error;
      artFailure = generated.failure;
    }
    if (!backArtUrl) {
      return {
        ...step,
        status: "failed",
        error: artError ?? "The back face's art generation failed — retry this card.",
        ...(artFailure ? { failure: artFailure } : {}),
      };
    }
  }

  // ---- Create the remixed custom card, linked into the new deck ----
  // (Its frames were decided before the art: remixSavedFrames above.)
  // A remix that lands on a STATION frame (TODO 4.27a, PR 3) keeps its
  // source's tiers — the rules are copied, only the card's names in them
  // change — and saves them as the creator saves a new card: the canonical
  // text beside `face_content.station`, the P/T on the tier the text plates,
  // or on the tier the maker of an own card chose. (A new name that made or
  // unmade a tier line failed the step above, before the art.) Null off the
  // frame: the payload is unchanged.
  const station = stationSaveFields({
    template: frameTemplate,
    rulesText: named.rules_text,
    hasPt: printsPowerToughness({
      cardType: mechanics.card_type as CardType | undefined,
      supertype: mechanics.supertype,
      subtypes: mechanics.subtypes,
      power: mechanics.power,
      toughness: mechanics.toughness,
    }),
    ptTier: mechanics.station_pt_tier,
  });
  const gameSystemId = await activeGameSystemId();
  if (!gameSystemId) {
    return { ...step, status: "failed", error: "No game system configured." };
  }
  const result = await createCardAction(
    {
      title: named.title,
      game_system_id: gameSystemId,
      cost: mechanics.cost,
      color_identity: (mechanics.color_identity ?? ["colorless"]) as never,
      supertype: mechanics.supertype,
      card_type: mechanics.card_type as never,
      subtypes: mechanics.subtypes,
      rarity: mechanics.rarity as never,
      rules_text: named.rules_text,
      ...(station ?? {}),
      flavor_text: identity.flavor_text ?? undefined,
      power: mechanics.power,
      toughness: mechanics.toughness,
      loyalty: mechanics.loyalty,
      defense: mechanics.defense,
      art_url: artUrl,
      // The printing's own crown / two-colour switches (importedAnatomy), or
      // an own card's explicit ones — with its template where the frame is
      // kept (ownCardRemixFrame), else none: the default frame, as before;
      // createCardAction stamps the new-card default for a switch nobody set
      // and keeps only what the frame draws.
      frame_style: frameTemplate
        ? { template: frameTemplate, ...mechanics.anatomy }
        : mechanics.anatomy && Object.keys(mechanics.anatomy).length > 0
          ? { ...mechanics.anatomy }
          : undefined,
      // A double-faced back carries its own picture (above); a two-part
      // layout's half has none (the frame paints it from its text).
      back_face: named.back_face
        ? { ...named.back_face, ...(backArtUrl ? { art_url: backArtUrl } : {}) }
        : named.back_face,
      parent_card_id: mechanics.parent_card_id,
      source_scryfall_id: mechanics.source_scryfall_id,
      // Art is guaranteed above; remixed cards ship public like the deck.
      visibility: "public",
      artist_credit: await aiArtistCredit(),
      deck_id: job.deck_id ?? undefined,
    },
    // The new deck's entry is the AI's restyle (deck_cards.source, 0144) and
    // keeps the printing it was made from — its Scryfall id and real name,
    // so the copied decklist still names the real card (TODO DK2.6). An
    // own card's remix has no printing: the entry takes the card's title.
    {
      redirectAfterCreate: false,
      deckEntry: { source: "ai_remix", scryfallId: entry.scryfall_id, name: entry.name },
    },
  );
  if (!result.ok) {
    return { ...step, status: "failed", error: createFailureMessage(result) };
  }
  // What the AI wrote of the remix (TODO CP1, migration 0162): the name it
  // gave each face and its flavour — the rules stay the printing's (or, for
  // an own card, are inherited by the action where they were the AI's). The
  // pictures are marked by the database.
  await addCardAiFields(result.cardId, userId, [
    "title",
    ...(identity.flavor_text?.trim() ? (["flavor_text"] as const) : []),
    ...(named.back_face?.title?.trim() ? (["back.title"] as const) : []),
  ]);

  if (job.deck_id) {
    await setDeckEntryDetails(
      job.deck_id,
      result.cardId,
      entry.board,
      entry.quantity,
    );
  }

  return {
    ...step,
    status: "done",
    card_id: result.cardId,
    label: named.back_face
      ? `${named.title} // ${named.back_face.title}`
      : named.title,
    error: undefined,
    image_model: [...new Set(imageModels)].join(" + ") || null,
    // Saved private for the strong language in its text (the action's
    // notice; owner policy 2026-10-28) — the runner says so.
    ...(result.forcedPrivate ? { forced_private: result.forcedPrivate } : {}),
  };
}

/** The single active game system every AI-generated card is created under.
 *  Null when none is configured — callers must fail the step, not create. */
async function activeGameSystemId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("game_systems")
    .select("id")
    .eq("is_active", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

/** An AI-cover step of a job planned before the covers were retired (TODO
 *  DK6.3). It is marked done at once: no image call, no `card_ai_calls`
 *  row, nothing stored on the deck — which keeps showing its upload or its
 *  default background. The cover was never charged (owner decision
 *  2026-09-15): it reserved no credit and has no `spend:` ledger row, so it
 *  carries no spend_ref and patch_job_step settles nothing. "done", not
 *  "failed": a failed step would mark the job done_with_errors and offer a
 *  retry of a step that can no longer run. */
function retiredCoverStep(step: JobStep): JobStep {
  return {
    ...step,
    status: "done",
    error: undefined,
    failure: null,
    error_code: null,
    spend_ref: null,
  };
}

/** The free guide step: reads the finished deck and stores its primer.
 *  Never charged; a failure is retryable like any other step. */
async function runGuideStep(job: GenerationJobRow, step: JobStep): Promise<JobStep> {
  if (!job.deck_id) return { ...step, status: "failed", error: "Job has no deck to describe." };
  // Deck guides are hidden (owner 2026-10-30, lib/ai/deck-ai-pause.ts): a
  // job already running writes none — no AI call, nothing stored. "done",
  // not "failed": the step is free and could not be retried into a guide.
  if (!areDeckGuidesEnabled()) return { ...step, status: "done", error: undefined };
  const result = await buildAndStoreDeckGuide(job.deck_id, "generation");
  if (!result.ok) return { ...step, status: "failed", error: result.error };
  return { ...step, status: "done", error: undefined };
}


/** Atomically merge ONE step's result into the job's steps array and recompute
 *  the job status, via the row-locking patch_job_step RPC (migration 0065).
 *  Safe under parallel step requests — each patches a distinct step key on the
 *  freshly-committed value instead of writing the whole array last-write-wins. */
async function patchJobStep(
  jobId: string,
  step: JobStep,
): Promise<RunStepResult> {
  // Service role (see claimJobStep): the step's done-write is what settles
  // its charge (patch_job_step → settle_spend, migration 0106), so it must
  // be written by the server, never by a client-controlled row update.
  const supabase = createAdminClient();
  // Normalize optional fields to null so the jsonb merge CLEARS a prior value
  // (e.g. a failed→done retry must drop the old error) — JSON drops `undefined`.
  const patch = {
    key: step.key,
    label: step.label,
    status: step.status,
    card_id: step.card_id ?? null,
    error: step.error ?? null,
    error_code: step.error_code ?? null,
    // Which charge attempt completed the step — patch_job_step settles it
    // atomically with this write. null clears a stale ref from a prior
    // attempt (and settles nothing).
    spend_ref: step.spend_ref ?? null,
    // card_fill: the generated fields ride on the step (the plan is never
    // sent to the client). null keeps the key explicit for other kinds.
    fill: step.fill ?? null,
    attempts: step.attempts ?? null,
    // Why a failed attempt failed and what its credit did (lib/ai/failure.ts)
    // — null on a done step, so a retry that succeeds clears them.
    failure: step.status === "failed" ? (step.failure ?? null) : null,
    refunded: step.status === "failed" ? (step.refunded ?? null) : null,
    refund_pending: step.status === "failed" ? (step.refund_pending ?? null) : null,
    // The step is no longer running — drop the claim stamp.
    claimed_at: null,
    // Which model painted (analytics). Sent only when a picture was painted
    // — a done step is never run again, so there is no stale value to clear
    // — so a step that paints nothing writes exactly what it did before.
    ...(step.image_model ? { image_model: step.image_model } : {}),
    // A card saved private for its text (owner policy 2026-10-28): only
    // a step that says so names the key, so every other patch is as before.
    ...(step.forced_private ? { forced_private: step.forced_private } : {}),
    // Bulk Customize: a done card's note and a waiting step's retry time.
    // Only a step that NAMES the key writes it (its results always do, null
    // to clear), so every other kind's patch is as before.
    ...(step.note !== undefined ? { note: step.note } : {}),
    ...(step.retry_after_seconds !== undefined ? { retry_after_seconds: step.retry_after_seconds } : {}),
    // Re-art deck: what an undo of the run reads — the earlier picture a
    // re-roll kept, that the step painted, that it linked a card to its
    // entry. Only a step that says one writes its key.
    ...(step.kept_art ? { kept_art: step.kept_art } : {}),
    ...(step.painted === true ? { painted: true } : {}),
    ...(step.linked === true ? { linked: true } : {}),
  };
  // The work (credit spend, card insert, image) is already committed by the
  // time we get here — losing this write means a stale reclaim would re-run
  // the whole step. The patch is a cheap row-locked RPC, so retry it a couple
  // of times before giving up rather than strand a finished step "running".
  let lastDetail: string | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
    const { data, error } = await supabase.rpc("patch_job_step", {
      p_job_id: jobId,
      p_step_key: step.key,
      p_patch: patch,
    });
    if (!error && data) {
      return { ok: true, job: data as unknown as GenerationJobRow };
    }
    lastDetail = error?.message ?? "no row returned";
  }
  // Loud: the step's work is committed but its result isn't recorded — a
  // stale reclaim will re-run it, so this needs to be findable in logs.
  console.error(
    `[ai-jobs] patch_job_step failed after 3 attempts (job ${jobId}, step ${step.key}, status ${step.status}): ${lastDetail}`,
  );
  return { ok: false, error: "Couldn't persist step progress." };
}

/** The deck's latest finished job that still has failed steps — powers the
 *  owner's "Regenerate N cards" bar on the deck page. Owner-scoped (RLS). */
/** A deck's job that is still generating (open steps) — what the deck page
 *  shows as live progress and offers to resume after a reload. */
export async function getActiveDeckJob(
  deckId: string,
): Promise<{ jobId: string; done: number; total: number } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_generation_jobs")
    .select("id, status, steps")
    .eq("deck_id", deckId)
    .in("kind", ["deck", "deck_remix"])
    .eq("status", "generating")
    .gt("updated_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const steps = (data.steps ?? []) as JobStep[];
  if (!steps.some((s) => s.status === "pending" || s.status === "running")) return null;
  return {
    jobId: data.id,
    done: steps.filter((s) => s.status === "done" || s.status === "failed").length,
    total: steps.length,
  };
}

export async function getLatestFailedDeckJob(
  deckId: string,
): Promise<{ jobId: string; failedCount: number; failedLabels: string[] } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ai_generation_jobs")
    .select("id, status, steps")
    .eq("deck_id", deckId)
    .in("kind", ["deck", "deck_remix"])
    .in("status", ["done_with_errors", "failed"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const steps = (data.steps ?? []) as JobStep[];
  const failed = steps.filter((s) => s.status === "failed");
  if (failed.length === 0) return null;
  return { jobId: data.id, failedCount: failed.length, failedLabels: failed.map((s) => s.label) };
}
