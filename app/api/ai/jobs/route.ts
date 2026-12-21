import { NextResponse, after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { recordActivity } from "@/lib/analytics/funnel-server";
import { afterResponse } from "@/lib/api/after-response";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isDesignAiConfigured } from "@/lib/ai/provider";
import {
  DECK_CARDS_DAILY_LIMIT,
  checkAiRateLimit,
  checkDailyActionLimit,
  checkRandomCardDailyLimit,
  getFreshCreditBalance,
  logAiCall,
} from "@/lib/ai/rate-limit";
import {
  BATCH_CARD_LIMIT,
  batchCardLimit,
  clampBatchSize,
} from "@/lib/ai/generation-limits";
import {
  createCardFillJob,
  createCardGenerationJob,
  createDeckGenerationJob,
  createDeckRemixJob,
} from "@/lib/ai/generation-jobs";
import { OWNER_JOB_COLUMNS } from "@/lib/ai/job-privacy";
import {
  COLOR_IDENTITY_VALUES,
  FRAME_TEMPLATE_VALUES,
  RARITY_VALUES,
} from "@/types/card";
import { DFC_NON_WALKER_ICON_FAMILIES } from "@/lib/cards/dfc";
import { CARD_FILL_FIELDS } from "@/lib/ai/card-fill-shared";
import { KEPT_PART_KINDS } from "@/lib/ai/two-part-fill";
import { AI_DESIGN_KINDS } from "@/lib/ai/frame-choices";
import { AI_LAYOUT_KINDS, isAiLayoutKind, layoutSkinOf } from "@/lib/ai/layout-design";
import { AI_DFC_KINDS, fillCreditsFor, isAiDfcKind } from "@/lib/ai/dfc-design";
import { SURPRISE_PRESET_ID, assemblePrompt, cleanTwist } from "@/lib/ai/presets";
import { CARD_TITLE_MAX } from "@/lib/validation/card";
import { requireTier, UpgradeRequiredError } from "@/lib/billing/entitlements";
import { AI_DECK_FORMATS } from "@/lib/ai/deck-design";
import { deckTypeByKey } from "@/lib/decks/deck-types";
import { isBillingEnabled } from "@/lib/billing/flags";
import { getEntitlements } from "@/lib/billing/entitlements";
import { rateLimitedResponse } from "@/lib/api/responses";
import { getCardCapacity } from "@/lib/cards/capacity";
import { estimateDeckRemix, type DeckRemixEstimate } from "@/lib/ai/remix-estimate";
import { FRAME_LIST_UNAVAILABLE_MESSAGE, isVerifiedFramesUnavailable } from "@/lib/cards/frame-list-unavailable";
import { describeCapacity, remainingCapacity } from "@/lib/billing/capacity-copy";
import { reconcileUserSpends } from "@/lib/billing/credit-reconcile";
import { DECK_AI_PAUSED_STATUS, deckAiPausedBody, isDeckAiPaused } from "@/lib/ai/deck-ai-pause";
import { checkToolAccess } from "@/lib/tools/queries";
import { recordToolEvent } from "@/lib/tools/events";

// ---------------------------------------------------------------------------
// POST /api/ai/jobs — create an AI batch-generation job and run its PLAN
// step (concept + every card's text in one cohesive batch). The client then
// advances the job one step at a time via /api/ai/jobs/[id]/step.
//
// Card count is clamped to the caller's batch limit (lib/ai/generation-
// limits.ts): the 100-step steppable ceiling when billing is on — credits are
// the only limiter (owner decision, 2026-07-28) — or 3 on billing-off
// deployments where images aren't credit-charged.
// ---------------------------------------------------------------------------

/** A fill aimed at a dungeon (TODO 4.86, Q10): its pinned card type says
 *  so, or the frame it paints for is the dungeon's. */
function isDungeonFill(raw: unknown, data: { art_frame?: string; layout_skin?: string; frame?: string }): boolean {
  const locked = (raw as { locked?: { card_type?: unknown } } | null)?.locked;
  return locked?.card_type === "dungeon" || data.art_frame === "dungeon" || data.layout_skin === "dungeon" || data.frame === "dungeon";
}

export const runtime = "nodejs";
export const maxDuration = 300;

// The 9 standard card types the options dialog offers (matches the legacy
// random-card route; layouts are frame choices, not designs).
const AI_CARD_TYPE_VALUES = [
  "creature",
  "instant",
  "sorcery",
  "artifact",
  "enchantment",
  "land",
  "planeswalker",
  "battle",
  "token",
] as const;

// A per-field fill pins the open card's own type (`locked`), which may be an
// emblem (TODO 6.23) — pinned as "Emblem", never offered as a design type.
const AI_LOCKED_CARD_TYPE_VALUES = [...AI_CARD_TYPE_VALUES, "emblem"] as const;

// The fill's PINNED context (`locked`) and its theme / style are read
// leniently (2026-10-28): they are the open form's values, which can sit
// outside these limits while the maker types (a 31-character tag, a 41-
// character subtype — the form only enforces those on Save), or come from
// elsewhere (a deck's theme poured into the dialog past its maxLength, a
// legacy "spell" card type). A strict schema refused the WHOLE generation
// with "Invalid generation request." for that — intermittent, from the
// user's side. A pin outside its limit is now clipped (text, lists) or
// dropped (an unknown type), never a refusal: pins are context for the
// designer, and a fill never writes an unticked field back.
const clipped = (max: number) => z.string().trim().transform((value) => value.slice(0, max));
const clippedList = (itemMax: number, listMax: number) =>
  z.array(clipped(itemMax)).transform((values) => values.filter(Boolean).slice(0, listMax));
// The AI dialog's presets (lib/ai/presets.ts): a preset id that isn't text
// is dropped (an unknown one is dropped by assemblePrompt), a twist is
// cleaned and clipped (cleanTwist) — never a refusal.
const presetId = z.string().trim().max(64).optional().catch(undefined);
const twist = z
  .string()
  .optional()
  .catch(undefined)
  .transform((value) => (value === undefined ? undefined : cleanTwist(value)));

const requestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("deck"),
    theme: z.string().trim().max(300).optional(),
    style: z.string().trim().max(200).optional(),
    size: z.coerce.number().optional(),
    // Optional when deck_id is set (the deck's own format applies).
    format: z.enum(AI_DECK_FORMATS).optional(),
    // Present = generate ADDITIONAL cards into this existing deck.
    deck_id: z.string().uuid().optional(),
    // The wizard's starting point + power level (lib/decks/deck-types.ts).
    // A key the list doesn't know is dropped here, before the paid plan
    // call — never refused by the deck's own schema after it (DK5.14).
    deck_type: z
      .string()
      .trim()
      .max(60)
      .optional()
      .transform((key) => (key && deckTypeByKey(key) ? key : undefined)),
    bracket: z.coerce.number().int().min(1).max(5).optional(),
  }),
  z.object({
    kind: z.literal("deck_remix"),
    deck_id: z.string().uuid(),
    style: z.string().trim().min(1, "Pick a style.").max(200),
    theme: z.string().trim().max(300).optional(),
  }),
  // Single card from the creator's AI dialog — same options the legacy
  // /api/ai/random-card route took; the job pipeline replaced its long
  // synchronous request (migration 0061).
  z.object({
    kind: z.literal("card"),
    theme: z.string().trim().max(300).optional(),
    style: z.string().trim().max(200).optional(),
    card_type: z.enum(AI_CARD_TYPE_VALUES).optional(),
    frame: z
      .union([z.literal("random"), z.enum(FRAME_TEMPLATE_VALUES)])
      .optional(),
    rarity: z.enum(RARITY_VALUES).optional(),
    /** Pro: design the card for one of the caller's decks and add it there. */
    deck_id: z.string().uuid().optional(),
  }),
  // Per-field generation INTO the open creator (migration 0089): `want`
  // lists the ticked fields, `locked` carries the form's current values for
  // everything else (pinned as fixed context, never overwritten). One
  // credit whatever is ticked; no card row is created.
  z.object({
    kind: z.literal("card_fill"),
    want: z.array(z.enum(CARD_FILL_FIELDS)).min(1).max(CARD_FILL_FIELDS.length),
    locked: z
      .object({
        title: clipped(CARD_TITLE_MAX).optional(),
        cost: clipped(64).optional(),
        card_type: z.enum(AI_LOCKED_CARD_TYPE_VALUES).optional().catch(undefined),
        supertype: clipped(64).optional(),
        subtypes: clippedList(40, 10).optional(),
        rarity: z.enum(RARITY_VALUES).optional().catch(undefined),
        color_identity: z.array(z.enum(COLOR_IDENTITY_VALUES)).max(6).optional().catch(undefined),
        rules_text: clipped(4000).optional(),
        flavor_text: clipped(1000).optional(),
        power: clipped(16).optional(),
        toughness: clipped(16).optional(),
        loyalty: clipped(16).optional(),
        defense: clipped(16).optional(),
        tags: clippedList(30, 12).optional(),
        // A station card's current text, sent only when its rules text is
        // being generated and already has tiers (TODO 4.27a, PR 3). Never
        // clipped: a cut tier would be merged back as written.
        station_text: z.string().max(4000).optional().catch(undefined),
        leveler_text: z.string().max(4000).optional().catch(undefined),
        // …and a card on the Prototype frame keeping its kind (TODO 4.7, the
        // frame's AI PR): its rules text as it stands, whose Prototype line
        // a fill of the rules text keeps. Never clipped, as the others.
        prototype_text: z.string().max(4000).optional().catch(undefined),
        // …and a card on a Class / Case frame keeping its kind (TODO 4.5e
        // PR 4): its rules text as it stands, whose structure (the reminder
        // and level lines, the To solve / Solved words) a fill of the rules
        // text keeps byte for byte. Never clipped, as the others.
        class_text: z.string().max(4000).optional().catch(undefined),
        case_text: z.string().max(4000).optional().catch(undefined),
        // A mutate card's current text (TODO 4.7's mutate): its Mutate line
        // is kept and the fill writes the box under it. Never clipped.
        mutate_text: z.string().max(4000).optional().catch(undefined),
        // A card on the split frame's fuse dress (TODO 4.7's fuse, its AI
        // PR): its left half's text, whose Fuse line a fill of the rules
        // text keeps byte for byte. Never clipped, as the others.
        fuse_text: z.string().max(4000).optional().catch(undefined),
        // A Room's left door keeping its kind (Room PR 2c): a fill of its
        // rules text is a door's — the server takes the unlock reminder out.
        room_door: z.literal(true).optional().catch(undefined),
        // A two-part card's second part as the maker keeps it (the AI
        // dialog, PR 2) — context, clipped like every other pin.
        back_face: z
          .object({
            title: clipped(CARD_TITLE_MAX).optional(),
            cost: clipped(64).optional(),
            rules_text: clipped(4000).optional(),
            power: clipped(16).optional(),
            toughness: clipped(16).optional(),
          })
          .optional()
          .catch(undefined),
        // A split, aftermath or Room card's right part as the maker keeps it,
        // sent by a plain Colour or Cost fill (TODO 4.27's Room follow-up
        // (e), lib/ai/two-part-fill.ts) — context, clipped like every other
        // pin; its colour joins the card's whole colour.
        kept_part: z
          .object({
            kind: z.enum(KEPT_PART_KINDS),
            title: clipped(CARD_TITLE_MAX).optional(),
            cost: clipped(64).optional(),
            rules_text: clipped(4000).optional(),
            color_identity: z.array(z.enum(COLOR_IDENTITY_VALUES)).max(6).optional().catch(undefined),
            template: z.enum(FRAME_TEMPLATE_VALUES).optional().catch(undefined),
            part_color: z.literal(true).optional().catch(undefined),
            left_colors: z.array(z.enum(COLOR_IDENTITY_VALUES)).max(6).optional().catch(undefined),
          })
          .optional()
          .catch(undefined),
      })
      .default({}),
    steer: z
      .object({
        card_type: z.enum(AI_CARD_TYPE_VALUES).optional(),
        rarity: z.enum(RARITY_VALUES).optional(),
      })
      .default({}),
    theme: clipped(300).optional(),
    style: clipped(200).optional(),
    frame: z
      .union([z.literal("random"), z.enum(FRAME_TEMPLATE_VALUES)])
      .optional(),
    deck_id: z.string().uuid().optional(),
    /** The creator's current frame, for an art fill that keeps the card
     *  type: the picture is painted in its window's shape (TODO 4.48b). A
     *  KNOWN template name only — anything else (a retired name on an older
     *  card, a made-up one) is dropped and the art is painted for the
     *  default frame, never a refused fill. Read for the shape alone. */
    art_frame: z.enum(FRAME_TEMPLATE_VALUES).optional().catch(undefined),
    /** The creator's current frame where it is a Variations skin of a
     *  layout kind's frame (TODO 4.27b: the extended-art Prepare dress; the
     *  fuse dress, TODO 4.7's fuse — designed for it with no frame picked):
     *  a layout fill keeps the card there where it fits. A known template
     *  only, else dropped; read by a layout fill alone. */
    layout_skin: z.enum(FRAME_TEMPLATE_VALUES).optional().catch(undefined),
    /** Which creator this fill belongs to ("create", "card:<id>",
     *  "remix:<id>") so an unclaimed result is offered back on the right
     *  page (app/api/ai/card-fill). */
    scope: z.string().trim().min(1).max(80).optional(),
    /** The AI dialog's kind ("surprise" or one it can make): set, the fill
     *  is designed frame-first (lib/ai/frame-brief.ts). Anything else is
     *  dropped — the fill is then what it always was. */
    design_kind: z.enum([SURPRISE_PRESET_ID, ...AI_DESIGN_KINDS, ...AI_LAYOUT_KINDS, ...AI_DFC_KINDS]).optional().catch(undefined),
    /** A double-faced kind's icon family as the creator holds it (PR 3):
     *  the back's body follows it. Anything else is dropped (the default) —
     *  the spark too (TODO 5.13a): a walker back's family, and the AI designs
     *  no walker face (owner Q10). */
    dfc_icon: z.enum(DFC_NON_WALKER_ICON_FAMILIES).optional().catch(undefined),
    /** The dialog's theme / style presets and the maker's twists: when any
     *  is named they are what the designer and the painter read (the twist
     *  first), in place of `theme` / `style`. */
    theme_preset: presetId,
    theme_twist: twist,
    style_preset: presetId,
    style_twist: twist,
    /** A beta tool's fill (lib/tools/catalog.ts): the Token Kit paints a
     *  kit token's picture through this fill (`want: ["art"]`, its credit
     *  as everywhere else). Named, the fill is the tool's — refused unless
     *  the tool is open to the caller (checkToolAccess, the beta gate; never
     *  DECK_AI_PAUSED, owner decision) and counted in its analytics. */
    tool: z.enum(["token-kit"]).optional(),
  }),
]);

/**
 * GET /api/ai/jobs — the caller's most recent resumable job (status
 * "generating" with pending steps), or job: null. Powers the provider's
 * auto-resume after a closed tab.
 */
export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, job: null }, { status: 200 });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ ok: true, job: null }, { status: 200 });
  }
  const supabase = await (await import("@/lib/supabase/server")).createClient();
  // Lazy expiry: a job that hasn't progressed in 24h has no live client and
  // never will be resumed usefully — close it instead of surfacing zombie
  // "generating" rows forever. Job rows aren't owner-writable any more
  // (migration 0073), so this runs with the service role, scoped to the
  // caller's own rows by the explicit owner_id filter. Best-effort.
  await (await import("@/lib/supabase/admin")).createAdminClient()
    .from("ai_generation_jobs")
    .update({ status: "cancelled", error: "Expired — no progress for 24 hours." })
    .eq("owner_id", user.id)
    .eq("status", "generating")
    .lt("updated_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  // Fill jobs belong to the creator form that started them — there is no
  // sensible background resume for one, so they are never offered here.
  // Nor is a Bulk Customize batch: its dialog runs it (and waits out its
  // rate-limited steps, which the background runner would drop), and
  // neither is a Re-art run (its studio runs it).
  const { data } = await supabase
    .from("ai_generation_jobs")
    // Never `plan`: no API role can read it (migration 0163).
    .select(OWNER_JOB_COLUMNS)
    .eq("status", "generating")
    .not("kind", "in", "(card_fill,bulk_customize,deck_reart)")
    .order("created_at", { ascending: false })
    .limit(5);
  const resumable = (data ?? []).find((row) => {
    const steps = Array.isArray(row.steps) ? (row.steps as Array<{ status?: string }>) : [];
    // "running" counts too: a step claimed by a tab that has since died
    // stays running until the 5-minute stale window lapses — the resumed
    // client polls it and reclaims once it goes stale (migration 0066).
    return steps.some(
      (step) => step?.status === "pending" || step?.status === "running",
    );
  });
  if (!resumable) return NextResponse.json({ ok: true, job: null }, { status: 200 });
  return NextResponse.json({ ok: true, job: resumable }, { status: 200 });
}

/**
 * The job as the client gets it: never its `plan` (2026-10-28, review of
 * #632). The plan is server-only — the step route and the resume read
 * already strip it — and for a text-only fill it holds the generated text
 * BEFORE the step that charges for it has run. No client reads it
 * (components/ai/generation-provider.tsx JobPayload, the creator's fill).
 */
function withoutPlan<T extends Record<string, unknown>>(job: T): Omit<T, "plan"> {
  const { plan: _plan, ...rest } = job;
  void _plan;
  return rest;
}

/** Funnel: a generation job started (and, once per user,
 *  first_ai_generation) — after the response: the job's answer never waits
 *  for its own bookkeeping. */
function recordGeneration(userId: string, kind: string): void {
  if (!isAdminConfigured()) return;
  afterResponse(() => recordActivity(createAdminClient(), { userId, kind: "ai_generation", props: { kind } }));
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Supabase isn't configured." },
      { status: 503 },
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Sign in to generate cards." },
      { status: 401 },
    );
  }
  if (!isDesignAiConfigured()) {
    return NextResponse.json(
      { ok: false, error: "AI generation isn't available right now. No credits were used." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Request body must be JSON." },
      { status: 400 },
    );
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    // Which fields failed (paths and codes only, never the values) — a
    // refusal here was invisible in the logs before.
    console.warn(
      `[ai:jobs] request refused: ${parsed.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.join(".") || "(root)"} ${issue.code}`)
        .join("; ")}`,
    );
    return NextResponse.json(
      { ok: false, error: "This generation request couldn't be read — reload the page and try again. No credits were used." },
      { status: 400 },
    );
  }

  // No AI on a dungeon in v1 (TODO 4.86, owner decision Q10): a fill of an
  // open dungeon — its pinned card type, or its frame — is refused here,
  // before the rate limit and any credit (the creator shows no AI on one;
  // a stale or crafted request lands here). The pin's own schema drops an
  // unknown type, so the RAW body is read.
  if (parsed.data.kind === "card_fill" && isDungeonFill(body, parsed.data)) {
    return NextResponse.json(
      { ok: false, error: "The AI doesn't make dungeons yet. No credits were used." },
      { status: 400 },
    );
  }

  // AI deck building is paused (owner 2026-10-28, TODO DK1): a NEW deck
  // build, "Add with AI" or deck remix is refused here — before the rate
  // limit, the remix's Scryfall estimate and any credit. A job that is
  // already running finishes through the step route, which reads no pause
  // (D6); the creator's deck-aware `card` / `card_fill` stay open (D5).
  if ((parsed.data.kind === "deck" || parsed.data.kind === "deck_remix") && isDeckAiPaused()) {
    return NextResponse.json(deckAiPausedBody(), { status: DECK_AI_PAUSED_STATUS });
  }

  // A beta tool's fill is refused before the rate limit and any credit
  // unless the tool is open to the caller (the Token Kit's art).
  let fillTool: Awaited<ReturnType<typeof checkToolAccess>> = null;
  if (parsed.data.kind === "card_fill" && parsed.data.tool) {
    fillTool = await checkToolAccess(parsed.data.tool);
    if (!fillTool) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
  }

  // The AI rate limit comes FIRST: sizing a deck remix resolves the deck's
  // printings through Scryfall (estimateDeckRemix, TODO 5.4), and nothing
  // that costs an outside call may run for a caller the limit refuses.
  const rate = await checkAiRateLimit(user.id);
  if (!rate.ok) {
    return rateLimitedResponse(rate);
  }

  const limit = await batchCardLimit();
  let size: number;
  // The deck remix's estimate (TODO 5.4): the entries it runs and the
  // credits they reserve — a double-faced printing on its bodies at two
  // (owner Q4) — the same numbers the dialog showed before the confirm.
  let remixEstimate: DeckRemixEstimate | null = null;
  if (parsed.data.kind === "card" || parsed.data.kind === "card_fill") {
    size = 1;
  } else if (parsed.data.kind === "deck_remix") {
    // Remix runs min(batch limit, remixable entries) — size the credit
    // pre-check on what will actually run, not the ceiling (with the 100-step
    // limit, sizing on the ceiling would demand 101 credits to remix a
    // 5-card deck). RLS hides decks that aren't the caller's; the count
    // then reads 0 and createDeckRemixJob rejects ownership downstream.
    try {
      remixEstimate = await estimateDeckRemix(parsed.data.deck_id, limit);
    } catch (err) {
      // An unread frame list sizes nothing — before any reserve.
      if (!isVerifiedFramesUnavailable(err)) throw err;
      return NextResponse.json({ ok: false, error: `${FRAME_LIST_UNAVAILABLE_MESSAGE} No credits were used.` }, { status: 503 });
    }
    if (remixEstimate.cards === 0) {
      // Nothing to remix — or a deck RLS hides (not the caller's). Refuse
      // here instead of sizing the job at the ceiling and answering "you
      // need 100 credits" for a 5-card deck.
      return NextResponse.json(
        {
          ok: false,
          error:
            remixEstimate.moderationLocked > 0
              ? "That deck has nothing to remix: emblems and cards hidden by moderation aren't remixed."
              : remixEstimate.emblems > 0
              ? "That deck has only emblems, and emblems aren't remixed."
              : "That deck has no cards to remix, or it isn't yours.",
        },
        { status: 400 },
      );
    }
    size = remixEstimate.cards;
  } else {
    // A missing size defaults to the classic 3-card batch, never the
    // ceiling — the UI always sends an explicit size; a bare API call
    // shouldn't get a 100-card (and 101-credit) job by omission.
    size = clampBatchSize(parsed.data.size ?? BATCH_CARD_LIMIT, limit);
  }

  // Every generated card is a saved card: refuse an over-cap batch up front
  // with the numbers rather than let it fail mid-way (the pre-flight notice
  // in the UI says the same; migration 0104's trigger is the backstop).
  if (parsed.data.kind !== "card_fill") {
    const capacity = await getCardCapacity();
    const remaining = capacity ? remainingCapacity(capacity) : null;
    if (capacity && remaining !== null && size > remaining) {
      return NextResponse.json(
        {
          ok: false,
          code: "CARD_CAPACITY",
          error:
            describeCapacity(capacity, size)?.message ??
            "This would take you over your saved-card limit.",
        },
        { status: 403 },
      );
    }
  }

  // Per-flow daily image ceilings apply ONLY while billing is off (previews,
  // local): there images aren't credit-charged, so the caps are what protect
  // AI spend. With billing on, credits are the sole limiter (owner decision,
  // 2026-07-28) — a user can generate as many cards as they hold credits.
  const dailyCapsActive = !isBillingEnabled();
  if (
    (parsed.data.kind === "card" || parsed.data.kind === "card_fill") &&
    dailyCapsActive
  ) {
    const daily = await checkRandomCardDailyLimit(user.id);
    if (!daily.ok) {
      return rateLimitedResponse(daily);
    }
  }
  // Deck batch flows share one per-day image ceiling (admins exempt).
  if (
    dailyCapsActive &&
    (parsed.data.kind === "deck" || parsed.data.kind === "deck_remix")
  ) {
    const daily = await checkDailyActionLimit(
      user.id,
      "generate_deck_cards",
      DECK_CARDS_DAILY_LIMIT,
      "deck card",
    );
    if (!daily.ok) {
      return rateLimitedResponse(daily);
    }
  }

  // Credits are metered per card as steps complete; pre-check the balance so
  // a user doesn't burn a plan call they can't afford (billing off → ∞).
  // Only the cards cost credits: the guide is free, and deck jobs plan no
  // cover any more (TODO DK6.3).
  if (isBillingEnabled()) {
    // First hand back any credit an earlier attempt took and never finished
    // with (a closed tab, a killed function, a refund that didn't land) —
    // now, not at tomorrow's cron; the same refund key, so never twice.
    if (isAdminConfigured()) await reconcileUserSpends(createAdminClient(), user.id);
    // A deck remix needs what its estimate priced: a double-faced card's
    // two pictures cost two (TODO 5.4, owner Q4).
    // …and a double-faced fill with its artwork ticked two: one picture per
    // face (the AI dialog, PR 3), priced here before anything is planned.
    const needed =
      remixEstimate?.credits ??
      (parsed.data.kind === "card_fill" ? fillCreditsFor(parsed.data.design_kind, parsed.data.want) : size);
    const doubleFaced = remixEstimate?.doubleFaced ?? 0;
    const entitlements = await getEntitlements();
    if (entitlements.credits < needed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            parsed.data.kind === "card_fill" && needed > 1
              ? `You need ${needed} credits for this generation — one picture per face (you have ${entitlements.credits}).`
              : `You need ${needed} credit${needed === 1 ? "" : "s"} for this generation — ${size} card${size === 1 ? "" : "s"}${
                  doubleFaced > 0 ? `, ${doubleFaced} of them double-faced at 2 credits` : ""
                } (you have ${entitlements.credits}).`,
          code: "INSUFFICIENT_CREDITS",
          balance: entitlements.credits,
          needed,
        },
        { status: 402 },
      );
    }
  }

  // Live balance for the client's credit displays — planning itself spends
  // nothing (steps do), so this is the pre-generation number the runner can
  // project the job's cost against. Null when billing is off / admin.
  const credits = await getFreshCreditBalance();

  if (parsed.data.kind === "card") {
    // Deck-aware design is a Pro perk (owner decision 2026-09-15 — the one
    // AI feature that is tier-gated; every other AI tool stays open to all).
    if (parsed.data.deck_id) {
      try {
        await requireTier("pro");
      } catch (error) {
        if (error instanceof UpgradeRequiredError) {
          return NextResponse.json(
            {
              ok: false,
              error: "Designing a card for a specific deck is a Pro feature.",
              code: "UPGRADE_REQUIRED",
            },
            { status: 403 },
          );
        }
        throw error;
      }
    }
    const result = await createCardGenerationJob({
      theme: parsed.data.theme,
      style: parsed.data.style,
      cardType: parsed.data.card_type,
      frame: parsed.data.frame,
      rarity: parsed.data.rarity,
      deckId: parsed.data.deck_id,
    });
    if (!result.ok) {
      // `code`: the failure's kind (lib/ai/failure.ts); the message already
      // says no credits were used — nothing is reserved at plan time.
      return NextResponse.json(
        { ok: false, error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: 502 },
      );
    }
    recordGeneration(user.id, parsed.data.kind);
    return NextResponse.json(
      { ok: true, job: withoutPlan(result.job), cardLimit: limit, credits },
      { status: 200 },
    );
  }

  if (parsed.data.kind === "card_fill") {
    if (parsed.data.deck_id) {
      try {
        await requireTier("pro");
      } catch (error) {
        if (error instanceof UpgradeRequiredError) {
          return NextResponse.json(
            {
              ok: false,
              error: "Designing a card for a specific deck is a Pro feature.",
              code: "UPGRADE_REQUIRED",
            },
            { status: 403 },
          );
        }
        throw error;
      }
    }
    const fill = parsed.data;
    const assembled = assemblePrompt(fill);
    // The dialog's kind is the type it steers (a kind of PR 1 is its own
    // card type); "surprise" leaves the type to the AI, battles excluded.
    const asked = fill.design_kind && fill.want.includes("card_type") ? fill.design_kind : undefined;
    // A saga or a two-part kind (PR 2) is no card type: it names its
    // layout, and the plan steers the type its frame takes.
    const layout = isAiLayoutKind(asked) ? asked : undefined;
    // …and a double-faced kind (PR 3) names its kind, never a card type.
    const dfc = isAiDfcKind(asked) ? asked : undefined;
    const designKind = asked && !isAiLayoutKind(asked) && !isAiDfcKind(asked) ? asked : undefined;
    const result = await createCardFillJob({
      want: fill.want,
      locked: fill.locked,
      steer: designKind && designKind !== SURPRISE_PRESET_ID
        ? { ...fill.steer, card_type: designKind }
        : layout || dfc
          ? { ...fill.steer, card_type: undefined }
          : fill.steer,
      theme: assembled ? assembled.theme : fill.theme,
      style: assembled ? assembled.style : fill.style,
      frame: fill.frame,
      artFrame: fill.art_frame,
      ...(layout && layoutSkinOf(layout, fill.layout_skin) ? { layoutSkin: layoutSkinOf(layout, fill.layout_skin)! } : {}),
      deckId: fill.deck_id,
      scope: fill.scope,
      ...(designKind ? { designKind } : {}),
      ...(layout ? { layout } : {}),
      ...(dfc ? { dfc, ...(fill.dfc_icon ? { dfcIcon: fill.dfc_icon } : {}) } : {}),
      ...(assembled ? { assembled: { artStyle: assembled.artStyle, styleArt: assembled.styleArt } } : {}),
    });
    if (!result.ok) {
      // A station fill whose empty tier came back empty, a leveler's, a
      // prototype's, a Class's or a Case's text out of its shape, and a
      // design that didn't fit the frame its maker picked (twice), are
      // expected outcomes (422), not gateway faults; every other refusal
      // stays 502.
      return NextResponse.json(
        { ok: false, error: result.error, ...(result.code ? { code: result.code } : {}) },
        {
          status:
            result.code === "STATION_TIER_UNFILLED" ||
            result.code === "LEVELER_TEXT_UNFIT" ||
            result.code === "PROTOTYPE_TEXT_UNFIT" ||
            result.code === "CLASS_CASE_TEXT_UNFIT" ||
            result.code === "frame_unfit"
              ? 422
              : 502,
        },
      );
    }
    recordGeneration(user.id, parsed.data.kind);
    // A beta tool's fill counts in its analytics once it is planned.
    if (fillTool) {
      const tool = fillTool;
      const want = fill.want.join(",");
      after(() => recordToolEvent({ slug: tool.tool.slug, userId: user.id, event: "ai_art", access: tool.via, props: { want } }));
    }
    // `cost`: what the steps reserve — one credit per picture, so a
    // double-faced fill that paints (PR 3: two steps) says 2; every other
    // fill's answer is what it always was.
    const steps = Array.isArray(result.job.steps) ? result.job.steps.length : 1;
    return NextResponse.json(
      { ok: true, job: withoutPlan(result.job), cardLimit: limit, credits, ...(steps > 1 ? { cost: steps } : {}) },
      { status: 200 },
    );
  }

  await logAiCall(user.id, "generate_deck");


  if (parsed.data.kind === "deck") {
    if (!parsed.data.format && !parsed.data.deck_id) {
      return NextResponse.json({ ok: false, error: "Pick a format." }, { status: 400 });
    }
    const result = await createDeckGenerationJob({
      theme: parsed.data.theme ?? "",
      style: parsed.data.style,
      format: parsed.data.format ?? "commander",
      size,
      deckId: parsed.data.deck_id,
      deckType: parsed.data.deck_type,
      bracket: parsed.data.bracket,
    });
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
    }
    recordGeneration(user.id, parsed.data.kind);
    return NextResponse.json(
      { ok: true, job: withoutPlan(result.job), deckSlug: result.deckSlug, cardLimit: limit, credits },
      { status: 200 },
    );
  }

  const result = await createDeckRemixJob({
    deckId: parsed.data.deck_id,
    style: parsed.data.style,
    theme: parsed.data.theme,
    limit,
    // The estimate's per-entry credits (TODO 5.4): what the dialog showed
    // and the pre-check sized is what each step reserves.
    creditsByEntry: remixEstimate?.creditsByEntry,
  });
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
  }
  recordGeneration(user.id, parsed.data.kind);
  return NextResponse.json(
    { ok: true, job: withoutPlan(result.job), deckSlug: result.deckSlug, cardLimit: limit, credits },
    { status: 200 },
  );
}
