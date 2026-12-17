"use server";

import { withPrintedTypes, withPrintedTypesUpdate } from "@/lib/cards/type-line-field";
import {
  ITALIC_TWINS_UNAVAILABLE_CODE,
  ITALIC_TWINS_UNAVAILABLE_MESSAGE,
  SUBTYPES_WORDS_LOCKED_CODE,
  isMissingTwinColumn,
  printedSubtypesEditRefusal,
  withItalicStamp,
  withMarkupTwins,
  withMarkupTwinsUpdate,
} from "@/lib/cards/markup-twins";
import { withPrintTypography, withPrintTypographyUpdate, type TypographyPayload } from "@/lib/validation/print-typography";
import { revalidatePath } from "next/cache";
import { addCardAiFields, inheritedAiParts, verifiedAiClaims } from "@/lib/cards/ai-provenance-server";
import { frameGateError, lilacReviewKey, partColorGateError } from "@/lib/cards/frame-availability";
import {
  FRAME_LIST_UNAVAILABLE_CODE,
  FRAME_LIST_UNAVAILABLE_MESSAGE,
  isVerifiedFramesUnavailable,
  withVerifiedKeysIfConsulted,
} from "@/lib/cards/frame-list-unavailable";
import { drawsPartColor, frameGateColors } from "@/lib/cards/part-color";
import {
  cardFieldsFace,
  frameKindGateError,
  frameKindUpdateGateError,
  renamedBasicLandTitleError,
} from "@/lib/cards/frame-kind-gate";
import { getVerifiedFrameKeys } from "@/lib/cards/frame-reviews";
import { editFrameFollow, type EditFollowFace } from "@/lib/creator/edit-frame-follow";
import {
  missingSecondFaceName,
  SECOND_FACE_NAME_ERROR,
} from "@/lib/cards/second-face-name";
import { recordActivity } from "@/lib/analytics/funnel-server";
import { qualifyReferral } from "@/lib/referrals/server";
import { getStripe, isStripeConfigured } from "@/lib/stripe/client";
import { readVisibilityPreflight, storedArtMissing, storedLanguageBlocks } from "@/lib/cards/visibility-preflight";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createClient,
  getCurrentProfile,
  getCurrentUser,
  getCurrentUsername,
} from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  createCardSchema,
  withBlankTexts,
  isReservedCardSlug,
  slugify,
  updateCardSchema,
} from "@/lib/validation/card";
import {
  getCardById,
  isSlugTakenForCurrentUser,
} from "@/lib/cards/queries";
import { bakeAndPersistCardRender } from "@/lib/cards/bake-render";
import { addCustomCardEntryToDeck, type DeckEntryOrigin } from "@/lib/decks/membership";
import { dungeonTextError } from "@/lib/cards/dungeon";
import { frontHasPicture } from "@/lib/cards/card-picture";
import { deckFullMessage } from "@/lib/decks/membership-copy";
import {
  DUNGEON_IN_DECK_MESSAGE,
  DUNGEON_IN_OTHERS_DECKS,
  DUNGEON_NOT_IN_DECKS,
  dungeonInOthersDecksCount,
  dungeonInOthersDecksMessage,
  isDungeonNotInDecksError,
  type DungeonDeckMoves,
  type DungeonMovedDeck,
} from "@/lib/decks/deck-dungeons";
import { revalidateDeckPaths } from "@/lib/decks/revalidate";
import {
  importProvenanceInsert,
  isMissingImportProvenanceColumn,
  namesImportProvenance,
  withoutImportProvenance,
} from "@/lib/cards/import-provenance";
import { CLEARED_RENDER_POINTERS, REBAKE_PENDING_RENDER, removeRenderObjects } from "@/lib/cards/bake-core";
import {
  purgeHiddenCard,
  purgeHiddenCards,
  revalidateCardPages,
  revalidateCardListSurfaces,
  revalidateCardPaths,
  revalidateEveryCardPage,
} from "@/lib/cards/revalidate";
import { expireCardBakes } from "@/lib/cache/card-page-embeds";
import { normalizeManaCost } from "@/lib/cards/mana-order";
import { retiredFrameStyleRewrite, withRetiredFrameTemplate } from "@/lib/cards/card-display";
import {
  applyFrameAnatomyPatch,
  newCardFrameStyle,
  normalizeAnatomy,
  type FrameAnatomyStyle,
} from "@/lib/cards/anatomy";
import { cardPageName, withEmblemShape, withEmblemUpdateShape } from "@/lib/cards/emblem";
import { dfcFaceKindOf, isBattleFront, templateTakesBackBody } from "@/lib/cards/dfc";

import {
  dfcBackArtMissing,
  dfcFamilyOf,
  dfcFrontColorError,
  dfcFrontTypeError,
  DFC_SEE_THROUGH_UNVERIFIED,
  resolveDfcBackFace,
  stripBackBody,
  type DfcBackFacePayload,
} from "@/lib/cards/dfc-gate";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { isArtifactFrameType } from "@/lib/cards/anatomy";
import { PIPGLYPH_ROSE_WATERMARK, sameWatermark, usesDefaultWatermark } from "@/lib/cards/watermark";
import {
  VISIBILITY_VALUES,
  frameStyleRequiresPremium,
  type Card,
  type CardInsert,
  type CardUpdate,
  type ColorIdentity,
  type FrameTemplate,
  type Visibility,
} from "@/types/card";

/** A remix whose parent can't be read (gone, or not the caller's to read). */
const REMIX_PARENT_NOT_FOUND = "The card to remix could not be found.";
import { getEntitlements } from "@/lib/billing/entitlements";
import type { ZodIssue } from "zod";
import { isUuid } from "@/lib/ids";
import { lookupUsername } from "@/lib/profile/username";
import { buildCardPath } from "@/lib/cards/utils";
import { isCapacityViolation } from "@/lib/billing/capacity-copy";
import {
  allFramePreviewsMessage,
  allHeldBackMessage,
  allStrongLanguageMessage,
} from "@/lib/cards/bulk-visibility-copy";
import { languageForcesPrivate, type ForcedPrivateNotice } from "@/lib/moderation/profanity";
import { unknownSymbolFieldError } from "@/lib/symbols/card-check";
import { adoptRemixSymbols, type RemixSymbolCopy } from "@/lib/symbols/remix-copy";
import type { RemixSymbolsNotice } from "@/lib/symbols/remix";
import { EXACT_COPY_CODE, EXACT_COPY_MESSAGE, isExactCopyOfImport } from "@/lib/cards/exact-copy";
import { readExactCopyIds } from "@/lib/cards/exact-copy-read";
import {
  isModerationLocked,
  isModerationLockViolation,
  MODERATION_LOCK_REFUSED,
  MODERATION_LOCKED_REMIX_CODE,
  MODERATION_LOCKED_REMIX_MESSAGE,
} from "@/lib/moderation/lock";
import { CARD_CAPACITY_UNLIMITED } from "@/lib/billing/plans";
import { adoptRemixMedia, type RemixMedia } from "@/lib/cards/remix-media";
import { MEDIA_URL_NOT_ALLOWED_MESSAGE, mediaUrlViolationField } from "@/lib/media/media-url-errors";

// ---------------------------------------------------------------------------
// Result shape — every action returns either a typed success payload or a
// shared error envelope. UI layers can pattern-match without throwing.
// ---------------------------------------------------------------------------

type CardActionFieldErrors = Partial<Record<string, string>>;

type CardActionFailure = {
  ok: false;
  formError?: string;
  fieldErrors?: CardActionFieldErrors;
  /** "UPGRADE_REQUIRED" when a paid plan is needed — the UI opens the upgrade
   *  modal instead of showing a generic error. "MODERATION_LOCKED" when a
   *  go-public write met the moderation lock (migration 0156) — its
   *  `formError` says so in words. */
  code?: string;
  /** Which limit was hit, so the modal (and a batch job's step) can say the
   *  right thing: the saved-card cap or a premium frame/finish. */
  reason?: "capacity" | "premium_frame";
};

type CreateCardSuccess = {
  ok: true;
  cardId: string;
  slug: string;
  /** Set only when the card was stored PRIVATE although the save asked for
   *  public / unlisted, because its text holds strong language (owner
   *  policy 2026-10-28, lib/moderation/profanity.ts) — the UI says why. */
  forcedPrivate?: ForcedPrivateNotice;
  /** Set only when the save named a deck (`deck_id`) and the card could not
   *  join it — the deck is at its 500 entries, or is gone. The card IS
   *  saved; the creator says why the deck didn't take it. */
  deckEntryError?: string;
  /** Set only on a remix of another maker's card that names their symbols:
   *  which were copied into the remixer's set, and which codes the remixer
   *  already had (theirs is used) — the creator says so (new pips PR 5). */
  remixSymbols?: RemixSymbolsNotice;
};

type UpdateCardSuccess = {
  ok: true;
  cardId: string;
  slug: string;
  /** As on a create: the edit was stored private because of its text. */
  forcedPrivate?: ForcedPrivateNotice;
  /** Set only when the edit asked for public / unlisted and was stored
   *  PRIVATE because moderation hid the card (migration 0156,
   *  lib/moderation/lock.ts) — the UI says why. */
  moderationLocked?: true;
  /** Set only when the edit asked for public and was stored UNLISTED
   *  because the card is still exactly the real card it was imported from
   *  (lib/cards/exact-copy.ts) — the UI says why. */
  exactCopyUnlisted?: true;
  /** Set only when the edit turned the card into a dungeon, or out of one,
   *  while decks of the maker's own held it: the database moved those
   *  entries (migration 0221 §5) — onto each deck's dungeons, or back onto
   *  its main deck — and the creator says which decks
   *  (lib/decks/deck-dungeons.ts dungeonDeckMovesMessage). */
  dungeonDeckMoves?: DungeonDeckMoves;
};

type DeleteCardSuccess = {
  ok: true;
  cardId: string;
};

export type CreateCardResult = CreateCardSuccess | CardActionFailure;
export type UpdateCardResult = UpdateCardSuccess | CardActionFailure;
export type DeleteCardResult = DeleteCardSuccess | CardActionFailure;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fieldErrorsFromZod(
  issues: ReadonlyArray<ZodIssue>,
): CardActionFieldErrors {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const segment = issue.path[0];
    if (typeof segment !== "string" && typeof segment !== "number") continue;
    const key = String(segment);
    if (key && !(key in errors)) errors[key] = issue.message;
  }
  return errors;
}

function notConfigured(): CardActionFailure {
  return {
    ok: false,
    formError:
      "Supabase isn't configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in your environment.",
  };
}

/** Is the signed-in viewer an admin? From the profile (get_my_billing),
 *  never the request. Only asked when a save requests a frame preview, so
 *  every other save costs nothing extra. */
async function viewerIsAdmin(): Promise<boolean> {
  try {
    return Boolean((await getCurrentProfile())?.is_admin);
  } catch {
    return false;
  }
}

function notAuthed(): CardActionFailure {
  return {
    ok: false,
    formError: "You must be signed in to do that.",
  };
}

async function ensureUniqueSlugForUser(
  desired: string,
  excludeCardId?: string,
): Promise<{ slug: string; conflict: boolean }> {
  // Route words (/card/<slug>/edit …) count as taken so a card can never
  // shadow its own editor URL — it gets the same "-2" suffix a duplicate
  // title would.
  const taken =
    isReservedCardSlug(desired) ||
    (await isSlugTakenForCurrentUser(desired, excludeCardId));
  if (!taken) return { slug: desired, conflict: false };

  // Try numeric suffixes first; cap attempts so a hostile workspace can't
  // wedge the action. Trim the BASE to make room for the suffix — slicing
  // the joined string cut the suffix off an 80-char slug, so every attempt
  // produced the same taken slug and the insert hit the unique index.
  for (let attempt = 2; attempt <= 50; attempt += 1) {
    const suffix = `-${attempt}`;
    // The cut must not leave a trailing hyphen ("-" + "-2" fails the CHECK).
    const candidate = `${desired.slice(0, 80 - suffix.length).replace(/-+$/, "")}${suffix}`;
    const stillTaken = await isSlugTakenForCurrentUser(candidate, excludeCardId);
    if (!stillTaken) return { slug: candidate, conflict: true };
  }

  return { slug: desired, conflict: true };
}

/** A remix changes what its PARENT's page shows (remix count, "Top
 *  remixes"), so bust the parent's canonical path too. Best-effort — the
 *  parent may belong to someone else, so the username is looked up. */
async function revalidateParentCardPaths(parentCardId: string): Promise<void> {
  try {
    const supabase = await createClient();
    // owner_id references auth.users, not profiles, so PostgREST can't join
    // the two — two small reads instead.
    const { data: parent } = await supabase
      .from("cards")
      .select("slug, owner_id")
      .eq("id", parentCardId)
      .maybeSingle();
    if (!parent) return;
    const ownerUsername = await lookupUsername(supabase, parent.owner_id);
    revalidatePath(`/card/${parent.slug}`);
    if (ownerUsername) {
      revalidatePath(`/card/${ownerUsername}/${parent.slug}`);
    }
  } catch {
    // best-effort
  }
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export type CreateCardOptions = {
  /**
   * When set, redirect to the canonical `/card/[username]/[slug]` after a
   * successful create. Falls back to `/card/[slug]` (legacy redirector) when
   * the owner has no username yet.
   */
  redirectAfterCreate?: boolean;
  /**
   * How the card's deck entry (`deck_id`) says it got there (migration 0144,
   * TODO DK2.6): the AI jobs pass `ai_generate` / `ai_remix` — an AI restyle
   * of a printing also its Scryfall id and the printing's name, which the
   * entry keeps. Absent = the creator's add (`creator`). Checked by
   * lib/decks/membership.ts; descriptive only (the deck's owner can write
   * their entries' source anyway).
   */
  deckEntry?: DeckEntryOrigin;
  /**
   * The creator restored this card from a guest's draft (TODO HM3): the
   * funnel's card_saved / first_card_saved carry `guestDraft`. Analytics
   * only — it changes nothing about the save.
   */
  guestDraft?: boolean;
};


/** A save the verified frame list couldn't be read for (a PostgREST or
 *  pooler hiccup, lib/cards/frame-list-unavailable.ts): refused in words
 *  that say try again — never "that frame isn't available", which is what
 *  an unread list read as before. Every gate that reads the list runs
 *  before the row is written, so nothing was saved. */
function frameListUnavailable(): CardActionFailure {
  return { ok: false, code: FRAME_LIST_UNAVAILABLE_CODE, formError: FRAME_LIST_UNAVAILABLE_MESSAGE };
}

export async function createCardAction(
  payload: unknown,
  options: CreateCardOptions = {},
): Promise<CreateCardResult> {
  try {
    return await createCard(payload, options);
  } catch (err) {
    if (isVerifiedFramesUnavailable(err)) return frameListUnavailable();
    throw err;
  }
}

async function createCard(
  payload: unknown,
  options: CreateCardOptions,
): Promise<CreateCardResult> {
  // A payload that still names a RETIRED template (TODO 4.54) saves on the
  // frame its own text asks for, not just the bare one the schema reads.
  const parsed = createCardSchema.safeParse(withRetiredFrameTemplate(payload));
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }

  if (!isSupabaseConfigured()) return notConfigured();

  const user = await getCurrentUser();
  if (!user) return notAuthed();

  const supabase = await createClient();

  // An emblem stores no colour, cost, supertype or stats (TODO 6.23).
  // … and its text as print sets it (TODO 6.11: curly quotes, em dashes,
  // bullets) — the one gate the creator, the AI jobs and the deck remix
  // all pass. A new card is converted whole.
  // … and its Types text (TODO 3b.16) only where the maker's line differs
  // from the one the card builds by itself.
  // … and no text at all for a field sent blank (withBlankTexts: NULL in
  // the row, never the empty string).
  // … and its italic name / subtypes (display twins, migration 0219) only
  // while each holds a span and strips to its column (markup-twins.ts).
  let data = withMarkupTwins(withPrintedTypes(withPrintTypography(withEmblemShape(withBlankTexts(parsed.data, undefined)))));

  // An admin's frame preview (TODO 2.3): the creator's admin preview mode
  // asks for it, the server decides — only an admin (from the profile,
  // never the payload) gets it. A preview skips the verification gate but
  // nothing else, and lands private + flagged (the insert below; migration
  // 0121's CHECK keeps it private). Anyone else's request is ignored.
  const framePreview =
    data.frame_preview === true && (await viewerIsAdmin());

  // An exact copy of a real card is the real card, not a PipGlyph card
  // (owner 2026-11-06, lib/cards/exact-copy.ts): never saved, whoever asks —
  // the creator offers the deck instead. An admin's frame preview is the one
  // save that may start from an untouched printing (it lands private and
  // flagged, out of every list).
  if (data.import_unchanged === true && data.source_scryfall_id?.trim() && !data.parent_card_id && !framePreview) {
    return { ok: false, code: EXACT_COPY_CODE, formError: EXACT_COPY_MESSAGE };
  }

  // Verification gate — the server twin of the picker's: a (template,
  // colour) pair saves only when the admin has published it in
  // /admin/frame-compare. The client hides unpublished chips, but a stale
  // page or a crafted payload must not get past.
  // The verified set is read once, and only by a gate that needs it.
  let verifiedKeysCache: Set<string> | null = null;
  const verifiedKeysOf = async () =>
    (verifiedKeysCache ??= new Set(await getVerifiedFrameKeys()));
  if (!framePreview) {
    // (A split / aftermath half in its own colour, TODO 4.26 M2: gated in
    // the first part's own colour where the card names one — the master it
    // draws; the card's colour stays the whole card's. The look is the
    // new-card default where the payload names no switch.)
    const gateError = frameGateError(
      data.frame_style?.template,
      frameGateColors(
        data.frame_style?.template,
        {
          partColor: data.frame_style?.partColor ?? true,
          firstPartColor: data.frame_style?.firstPartColor,
          plainLandMaster: data.frame_style?.plainLandMaster,
          // A dungeon (TODO 4.86) is gated in its stone's tone.
          dungeonTone: data.frame_style?.dungeonTone,
        },
        data.color_identity,
      ),
      await verifiedKeysOf(),
      // (An artifact on a frame that dresses its colour as the artifact
      // master — Double Feature, TODO 5.9 — needs that master's review too.)
      { cardType: data.card_type, supertype: data.supertype },
    );
    if (gateError) {
      return { ok: false, fieldErrors: { frame_style: gateError } };
    }
    // A second part in its own colour (TODO 4.26) paints that colour's
    // master or page: it must be published on the frame too — unless the
    // card switches the look off.
    if (drawsPartColor(data.frame_style?.template) && data.frame_style?.partColor !== false) {
      const partError = partColorGateError(
        data.frame_style?.template,
        (data.back_face as { color_identity?: ColorIdentity[] } | null | undefined)?.color_identity,
        await verifiedKeysOf(),
      );
      if (partError) {
        return { ok: false, fieldErrors: { "back_face.color_identity": partError } };
      }
    }
  }

  // Kind gate: a published frame can still be the wrong one for this card
  // (a planeswalker on a frame with no loyalty slot, a nonbasic land on the
  // full-art basic frame). The picker never offers those; refuse them here.
  {
    const kindError = frameKindGateError(
      data.frame_style?.template,
      cardFieldsFace(data),
    );
    if (kindError) {
      return { ok: false, fieldErrors: { frame_style: kindError } };
    }
  }

  // A dungeon's rooms (TODO 4.86, decision Q4): the map's rules and caps,
  // as the creator asks them — a crafted save can't store a map the frame
  // can't draw.
  if (data.card_type === "dungeon") {
    const roomsError = dungeonTextError(data.rules_text);
    if (roomsError) return { ok: false, fieldErrors: { rules_text: roomsError } };
  }

  // The visibility the row is stored with. No artwork → no gallery: a
  // public save without art lands as a draft (private) so test/unfinished
  // cards never occupy gallery space; the creator predicts this client-side
  // and tells the user. Unlisted stays allowed — link-only sharing of a WIP
  // is deliberate and gallery-free. A frame preview is always private. A
  // double-faced card's BACK face follows the same rule (TODO 5.2, design
  // D13: a public DFC with an empty back window would be a broken card);
  // a legacy back keeps today's rule.
  const storedVisibility: Visibility = framePreview
    ? "private"
    : data.visibility === "public" &&
        (!frontHasPicture(data.art_url, data.frame_style?.template) || dfcBackArtMissing(data.frame_style?.template, data.back_face))
      ? "private"
      : data.visibility;

  // A second face may stay unnamed on a private draft only (TODO 3b.5,
  // lib/cards/second-face-name.ts) — judged at the visibility the row will
  // be stored with: a save the strong-language rule makes private (below,
  // on the row as written) is a draft's, so its text is read here too and
  // such a save is never refused for the name. (The footer is the one field
  // read only below: whether it is stored depends on the plan.)
  const textForcesPrivate =
    languageForcesPrivate({ saved: { ...data, footer_text: undefined }, visibility: storedVisibility }).length > 0;
  if (missingSecondFaceName(data.back_face, textForcesPrivate ? "private" : storedVisibility)) {
    return {
      ok: false,
      fieldErrors: { "back_face.title": SECOND_FACE_NAME_ERROR },
    };
  }
  // The back face's gate (TODO 5.2, lib/cards/dfc-gate.ts): a card on a
  // double-faced FRONT body needs its back face, typed one of the wave-1
  // face types, on the body its type and the card's icon family derive
  // (filled in when the payload names none, refused when it names another),
  // in a colour verified for that body — colourless only with an Artifact
  // word — and a transform back with no cost; a back BODY under any other
  // front is refused, and a body-less back face (the imported DFCs, every
  // inline layout) is untouched. The family is stamped like every other
  // switch (newCardFrameStyle, below), so it is read the same way here.
  const storedFrameStyle = newCardFrameStyle(data.frame_style ?? {}, data.card_type, data.color_identity ?? []);
  // The remixed card (`parent_card_id`), read at most once — by the back
  // face's gate for a battle's legacy walker back, else by the remix check.
  const parentCardId = data.parent_card_id;
  let parentRead: { card: Card | null } | null = null;
  const readParent = async (): Promise<Card | null> => {
    if (!parentRead) parentRead = { card: parentCardId ? await getCardById(parentCardId) : null };
    return parentRead.card;
  };
  {
    // The FRONT face's type rule (owner Q2: a wave-1 face type, on the body
    // its type derives) — the kind gate above can't see it: a card on a
    // front body is the double-faced kind whatever card_type says.
    const frontTypeError = dfcFrontTypeError(storedFrameStyle.template, data.card_type);
    if (frontTypeError) {
      return { ok: false, fieldErrors: { frame_style: frontTypeError } };
    }
    // The FRONT face's colourless rule (D2): on a DFC front body, `c` only
    // with an Artifact word — the body's `c` is the artifact stand-in — or,
    // on the modal front's see-through `c` (TODO 5.11a), once that is
    // ticked again (an admin's frame preview skips the tick, as the rest).
    const frontColourError = dfcFrontColorError(
      storedFrameStyle.template,
      { cardType: data.card_type, supertype: data.supertype },
      data.color_identity,
      framePreview
        ? null
        : templateTakesBackBody(storedFrameStyle.template)
          ? await verifiedKeysOf()
          : new Set<string>(),
    );
    if (frontColourError) {
      return { ok: false, fieldErrors: { color_identity: frontColourError } };
    }
    const sentBack = data.back_face as DfcBackFacePayload | null | undefined;
    // A battle REMIX that keeps its parent's legacy planeswalker back (TODO
    // 5.13a: a planeswalker back is refused while no walker body exists, but
    // a battle that already holds one keeps it) — the parent, read only for
    // that shape (and once: the remix check below reuses the read). A parent
    // that can't be read fails as every remix of one does.
    let parentForGate: { template: string | null | undefined; back: DfcBackFacePayload | null | undefined } | undefined;
    if (
      data.parent_card_id &&
      isBattleFront(storedFrameStyle.template) &&
      sentBack &&
      !sentBack.frame_style?.template &&
      typeof sentBack.card_type === "string" &&
      dfcFaceKindOf(sentBack.card_type) === "walker"
    ) {
      const parentCard = await readParent();
      if (!parentCard) return { ok: false, fieldErrors: { parent_card_id: REMIX_PARENT_NOT_FOUND } };
      parentForGate = {
        template: (parentCard.frame_style as { template?: string } | null | undefined)?.template,
        // (Its text as the save's typography leaves the sent back's.)
        back: withPrintTypography({ back_face: (parentCard.back_face ?? null) as TypographyPayload["back_face"] }).back_face as
          | DfcBackFacePayload
          | null
          | undefined,
      };
    }
    const gate = resolveDfcBackFace({
      frontTemplate: storedFrameStyle.template,
      back: sentBack,
      family: storedFrameStyle.dfcIcon,
      frontColorIdentity: data.color_identity,
      verifiedKeys:
        !framePreview && templateTakesBackBody(storedFrameStyle.template)
          ? await verifiedKeysOf()
          : new Set<string>(),
      skipVerification: framePreview,
      ...(parentForGate ? { parent: parentForGate } : {}),
    });
    if (!gate.ok) {
      return { ok: false, fieldErrors: { [gate.field]: gate.message } };
    }
    data = { ...data, back_face: gate.back as typeof data.back_face };
  }

  // Entitlement gates. Premium frame/finish (our own tech only — never WotC
  // trade dress) requires a paid plan; saved-card capacity is tier-based.
  const entitlements = await getEntitlements();
  if (
    frameStyleRequiresPremium(data.frame_style) &&
    !entitlements.premiumFrames
  ) {
    return {
      ok: false,
      code: "UPGRADE_REQUIRED",
      reason: "premium_frame",
      fieldErrors: {
        frame_style: "That finish is a premium feature — upgrade to use it.",
      },
    };
  }
  if (entitlements.cardCapacity !== -1) {
    const { count } = await supabase
      .from("cards")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id);
    if ((count ?? 0) >= entitlements.cardCapacity) {
      return {
        ok: false,
        code: "UPGRADE_REQUIRED",
        reason: "capacity",
        formError: `You've reached your ${entitlements.cardCapacity}-card limit. Upgrade for more space.`,
      };
    }
  }

  // An emblem lives at its page name, "…-emblem" (cardPageName, owner
  // decision 2026-09-29), like Scryfall's; every other card at its title.
  const desiredSlug = data.slug ? slugify(data.slug) : slugify(cardPageName(data.title, data.card_type));
  const { slug } = await ensureUniqueSlugForUser(desiredSlug);

  // If the caller passed a parent_card_id, sanity-check it before insert so
  // we can return a friendlier error than the bare DB FK violation.
  const parent = data.parent_card_id ? await readParent() : null;
  if (data.parent_card_id && !parent) {
    return {
      ok: false,
      fieldErrors: { parent_card_id: REMIX_PARENT_NOT_FOUND },
    };
  }
  // A card moderation hid (migration 0156) is never remixed (owner decision
  // 2026-10-30) — refused here, before any of its media is copied.
  if (parent && isModerationLocked(parent)) {
    return { ok: false, code: MODERATION_LOCKED_REMIX_CODE, formError: MODERATION_LOCKED_REMIX_MESSAGE };
  }

  // Cross-field sanity: loyalty rows belong to planeswalkers. (Saga chapters
  // aren't type-gated — the saga frame carries them and card_type stays
  // enchantment.) Friendly pre-flight over silently storing dead content.
  if (data.face_content?.loyalty && data.card_type !== "planeswalker") {
    return {
      ok: false,
      fieldErrors: {
        rules_text: "Loyalty abilities only apply to planeswalker cards.",
      },
    };
  }

  // Free accounts: creatures and spells always carry the PipGlyph Rose
  // (owner decision 2026-09-17) — enforced here so AI, proxy and remix
  // paths agree with the form. Subscribers keep whatever they chose.
  const watermark =
    usesDefaultWatermark(data.card_type) && !entitlements.removeWatermark
      ? PIPGLYPH_ROSE_WATERMARK
      : data.watermark ?? null;

  // A remix stores its OWN copy of the parent's pictures (migration 0127
  // lets a user store only their own uploads; lib/cards/remix-media.ts).
  // Whoever owns the parent: a remix of your own pre-0127 remix still has
  // the ORIGINAL owner's art, and adoptRemixMedia copies only what sits in
  // another user's folder — a parent whose pictures are yours copies nothing.
  let media: RemixMedia = { art_url: data.art_url, back_face: data.back_face, watermark };
  if (parent) {
    const adopted = await adoptRemixMedia(user.id, parent, media);
    if (!adopted.ok) return { ok: false, formError: adopted.error, code: adopted.code };
    media = adopted;
  }

  const insert: CardInsert = {
    owner_id: user.id,
    title: data.title,
    slug,
    game_system_id: data.game_system_id,
    // Defense in depth — the picker already normalizes pip order, but costs
    // also arrive via drafts and imports. Unrecognized tokens pass through.
    cost: data.cost ? normalizeManaCost(data.cost) : null,
    color_identity: data.color_identity,
    supertype: data.supertype ?? null,
    card_type: data.card_type ?? null,
    // Only a line the maker typed differently from the built one (TODO
    // 3b.16, migration 0137); the column is left out otherwise.
    ...(data.printed_types != null ? { printed_types: data.printed_types } : {}),
    // The nickname (TODO 6.3, migration 0141): only a card that has one
    // names the column.
    ...(data.nickname ? { nickname: data.nickname } : {}),
    // Italic text's display twins (migration 0219): only a card whose name
    // / subtypes hold a span names the column.
    ...(data.title_markup ? { title_markup: data.title_markup } : {}),
    ...(data.printed_subtypes ? { printed_subtypes: data.printed_subtypes } : {}),
    subtypes: data.subtypes,
    tags: data.tags ?? [],
    rarity: data.rarity ?? null,
    rules_text: data.rules_text ?? null,
    flavor_text: data.flavor_text ?? null,
    power: data.power ?? null,
    toughness: data.toughness ?? null,
    loyalty: data.loyalty ?? null,
    defense: data.defense ?? null,
    artist_credit: data.artist_credit ?? null,
    art_url: media.art_url ?? null,
    art_position: data.art_position ?? {},
    // The anatomy switches (TODO 4.6.0, owner rule 2026-09-29): a new card
    // gets every piece its template draws unless the payload says otherwise
    // (the AI jobs name none; an import names only what its printing says —
    // false for a crownless Legendary or a Legendary showcase printing), and never a
    // switch its template can't draw for the card — a land's two-colour
    // frame only on a land frame (lib/cards/anatomy.ts); a transform front
    // names its icon family (`arrows` unless the payload says, TODO 5.2).
    frame_style: storedFrameStyle,
    // No art or a frame preview → private (storedVisibility, above).
    visibility: storedVisibility,
    // Only a preview names the column, so an ordinary save never depends on
    // migration 0121 having run.
    ...(framePreview ? { frame_preview: true } : {}),
    parent_card_id: data.parent_card_id ?? null,
    // Back face (chunk 10): null when undefined or explicitly cleared,
    // jsonb object when the user has filled in DFC content — with its own
    // body and colour on a double-faced card (TODO 5.2, the gate above).
    back_face: media.back_face ?? null,
    // Scryfall provenance (chunk 13): the source card id when imported,
    // null otherwise. Stays null forever for forged-from-scratch cards.
    source_scryfall_id: data.source_scryfall_id ?? null,
    // Structured loyalty/saga rows (migration 0050); null = derive from
    // rules_text. Design watermark; null = none.
    face_content: data.face_content ?? null,
    // The Rose for free creatures / spells (above), or the remix's copy.
    watermark: media.watermark ?? null,
    // Per-card footer mark (subscribers only; migration 0090). null = fall
    // back to the profile default at download time.
    footer_text: entitlements.removeWatermark ? data.footer_text ?? null : null,
    // The Set icon step's symbol; empty = the default PipGlyph mark.
    set_icon_url: data.set_icon_url ?? null,
    set_icon_code: data.set_icon_code ?? null,
    // The collector fields (migration 0133, TODO 4.9a): what the printing
    // says, from the import or the Set & collector info step; an unnamed
    // language is the column's default (English).
    set_code: data.set_code ?? null,
    collector_number: data.collector_number ?? null,
    ...(data.lang !== undefined ? { lang: data.lang } : {}),
  };
  // The italic stamp (lib/cards/markup-twins.ts withItalicStamp): a row
  // whose rules areas / Types words hold a span says it was saved as italic
  // text, so migration 0219 — should it reach the database after this save
  // — never flags it literal. Never on a card without a span. Before the
  // fingerprint, which hashes the row as stored.
  insert.frame_style = withItalicStamp(insert.frame_style as Record<string, unknown> | null, insert) as CardInsert["frame_style"];
  // Import provenance (TODO DK2.5, migration 0144; insert-only): the source
  // printing, and the fingerprint of THIS row when the creator says it is
  // still the import's (lib/cards/import-provenance.ts). Named only for a
  // card with a source.
  Object.assign(insert, importProvenanceInsert(data, insert));

  // Strong language (owner policy 2026-10-28; lib/moderation/profanity.ts):
  // a card whose text — any field, either face, its rows, its tags, its
  // footer as stored — holds strong profanity or a slur is stored PRIVATE,
  // never refused, and the result says why. Judged on the row as it is
  // written, so every caller (the creator, the AI jobs, the deck remix, an
  // import) gets the same rule.
  const languageFields = languageForcesPrivate({ saved: insert, visibility: insert.visibility });
  if (languageFields.length > 0) insert.visibility = "private";

  // A remix of another maker's card brings the parent owner's symbols it
  // names into the remixer's set (new pips PR 5, lib/symbols/remix-copy.ts):
  // `{*CODE}` means the CARD OWNER's symbol, and the remix is theirs. A code
  // they already have stays theirs (said in `remixSymbols`). Taken back
  // below when the card itself isn't saved.
  let remixSymbols: Extract<RemixSymbolCopy, { ok: true }> | null = null;
  if (parent && parent.owner_id !== user.id) {
    const copied = await adoptRemixSymbols(user.id, parent, insert);
    if (!copied.ok) return { ok: false, formError: copied.error, code: copied.code };
    remixSymbols = copied;
  }

  // The owner's own mana symbols (PR 3, lib/symbols/card-check.ts): a
  // `{*CODE}` the maker has no symbol for would draw a blank disc for every
  // viewer — refused on its field, on the row as written (every caller; a
  // remix's carried codes are the remixer's own by now).
  const unknownSymbol = await unknownSymbolFieldError(supabase, user.id, insert, null);
  if (unknownSymbol) {
    await remixSymbols?.undo();
    return { ok: false, fieldErrors: { [unknownSymbol.field]: unknownSymbol.message } };
  }

  const insertRow = (values: CardInsert) => supabase.from("cards").insert(values).select("id, slug").single();
  let { data: row, error } = await insertRow(insert);
  // A database 0144 has not reached yet: the same card, without provenance.
  if (error && namesImportProvenance(insert) && isMissingImportProvenanceColumn(error)) {
    ({ data: row, error } = await insertRow(withoutImportProvenance(insert)));
  }
  if (error || !row) await remixSymbols?.undo();

  // The database enforces the cap too (migration 0104) — the pre-check above
  // can lose a race between two saves, the trigger can't.
  if (error && isCapacityViolation(error.message)) {
    return {
      ok: false,
      code: "UPGRADE_REQUIRED",
      reason: "capacity",
      formError:
        entitlements.cardCapacity === CARD_CAPACITY_UNLIMITED
          ? "You've reached your plan's card limit. Upgrade for more space."
          : `You've reached your ${entitlements.cardCapacity}-card limit. Upgrade for more space.`,
    };
  }
  const mediaField = mediaUrlViolationField(error?.message);
  if (mediaField) {
    return { ok: false, fieldErrors: { [mediaField]: MEDIA_URL_NOT_ALLOWED_MESSAGE } };
  }
  // A styled name / subtypes on a database migration 0219 has not reached
  // yet (lib/cards/markup-twins.ts): said, never saved without them.
  if (isMissingTwinColumn(error)) {
    return { ok: false, code: ITALIC_TWINS_UNAVAILABLE_CODE, formError: ITALIC_TWINS_UNAVAILABLE_MESSAGE };
  }
  if (error || !row) {
    return {
      ok: false,
      formError: error?.message ?? "Could not create card.",
    };
  }

  // AI provenance (TODO CP1, migration 0162): the parts the creator claims
  // AI wrote — kept only where a receipt the server wrote holds the same
  // text as the row — and a remix's parts that are still its parent's AI
  // text. Written by the service role (an API role can't name the column);
  // the pictures are derived by the database itself. Never fails the save.
  await addCardAiFields(row.id, user.id, [
    ...(await verifiedAiClaims(user.id, data.ai_fields, insert)),
    ...inheritedAiParts(parent, insert),
  ]);

  // Drop the card into its chosen deck as a custom-only mainboard entry,
  // with how it got there (options.deckEntry; the creator's add by
  // default). Best-effort — a deck hiccup never rolls back the card save. A
  // frame preview is a test card: it never joins a deck. A refusal comes
  // back as `deckEntryError` (TODO DK9.3: a deck at its 500 entries used to
  // fail in silence) — the card IS saved; the creator says so. A dungeon
  // joins its deck like any card: the database puts it with the deck's
  // dungeons, never counted (TODO 4.86 PR 5, migration 0221).
  let deckEntryError: string | undefined;
  if (data.deck_id && !framePreview) {
    const added = await addCustomCardEntryToDeck(
      supabase,
      user.id,
      data.deck_id,
      row.id,
      data.title,
      options.deckEntry,
    );
    if (added?.ok === false) {
      deckEntryError = added.deckFull
        ? deckFullMessage(added.deckTitle)
        : (added.error ?? "The deck couldn't take it.");
    }
  }

  const ownerUsername = await getCurrentUsername();
  // The static card page waits for the bake (`cardPageAfterBake`): the call
  // in after() below refreshes it in every outcome.
  revalidateCardPaths(row.slug, ownerUsername, { visibility: insert.visibility, cardPageAfterBake: true, cardId: row.id });
  if (data.parent_card_id) {
    await revalidateParentCardPaths(data.parent_card_id);
  }
  // Funnel: a saved card (and, once per user, first_card_saved — the
  // activation milestone). An admin's frame preview is tooling, not product
  // activity. AFTER the response, with the referral check below: the rows
  // are two or three database round trips a save must not wait for, and
  // neither can fail it.
  if (isAdminConfigured() && !framePreview) {
    const refereeId = user.id;
    const activity = {
      visibility: insert.visibility,
      kind: data.parent_card_id ? "remix" : "new",
      ...(options.guestDraft === true ? { guestDraft: true } : {}),
    };
    after(async () => {
      try {
        await recordActivity(createAdminClient(), { userId: refereeId, kind: "card_saved", props: activity });
      } catch (error) {
        console.warn(`[funnel] card_saved not recorded for ${refereeId}:`, error);
      }
      // EVERY save may be the one that qualifies a referral (0180: the
      // friend's N-th card, the settings' bar — lib/referrals/server.ts; one
      // indexed read when there is no open referral). Stripe calls never
      // hold up a save.
      try {
        await qualifyReferral(createAdminClient(), refereeId, {
          stripe: isStripeConfigured() ? getStripe() : null,
        });
      } catch (error) {
        console.error(`[referrals] qualify failed for ${refereeId}:`, error);
      }
    });
  }

  // Bake the public PNG AFTER the response is sent (next/server `after`) so
  // Save never blocks on HD rasterization + upload — the same posture as the
  // custom-pip rebake sweep. This is what the gallery/profile/detail pages
  // render; until it lands they fall back to the live <CardPreview>, and we
  // revalidate those surfaces again once the render is persisted so the
  // freshly baked image appears without waiting for the ISR window. Failures
  // never roll back the create (bakeAndPersistCardRender clears stale render
  // columns and logs).
  after(async () => {
    try {
      await bakeAndPersistCardRender(row.id, user.id);
    } catch (error) {
      console.error(`[create-card] deferred bake failed for ${row.id}:`, error);
    }
    revalidateCardPaths(row.slug, ownerUsername, { visibility: insert.visibility, afterBake: true, cardId: row.id });
  });

  if (options.redirectAfterCreate) {
    redirect(
      buildCardPath({ slug: row.slug, owner: { username: ownerUsername } }),
    );
  }

  return {
    ok: true,
    cardId: row.id,
    slug: row.slug,
    ...(languageFields.length > 0 ? { forcedPrivate: { reason: "profanity" as const, fields: languageFields } } : {}),
    ...(deckEntryError ? { deckEntryError } : {}),
    ...(remixSymbols?.notice ? { remixSymbols: remixSymbols.notice } : {}),
  };
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export async function updateCardAction(
  cardId: string,
  payload: unknown,
): Promise<UpdateCardResult> {
  try {
    return await updateCard(cardId, payload);
  } catch (err) {
    // (The edit's gates read the list before the row is written, as the
    // create's do — frameListUnavailable.)
    if (isVerifiedFramesUnavailable(err)) return frameListUnavailable();
    throw err;
  }
}

async function updateCard(
  cardId: string,
  payload: unknown,
): Promise<UpdateCardResult> {
  const parsed = updateCardSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }

  // A text sent blank clears its column to NULL — what the editor's own
  // null does — never the empty string (withBlankTexts).
  let data = withBlankTexts(parsed.data, null);
  if (Object.keys(data).length === 0) {
    return { ok: false, formError: "No changes provided." };
  }

  if (!isSupabaseConfigured()) return notConfigured();

  const user = await getCurrentUser();
  if (!user) return notAuthed();

  const supabase = await createClient();

  // Existence + ownership pre-flight: produces a friendlier error than the
  // RLS-driven 0-rows-affected silence.
  const existing = await getCardById(cardId);
  if (!existing || existing.owner_id !== user.id) {
    return { ok: false, formError: "Card not found or not yours to edit." };
  }
  // An emblem stores no colour, cost, supertype or stats (TODO 6.23), judged
  // on the card as it will be stored.
  data = withEmblemUpdateShape(data, existing.card_type);
  // Print typography (TODO 6.11) only where the save CHANGES a text: the
  // creator resends every revisable field, and a field that comes back as
  // it is stored keeps its stored characters — no stored card changes
  // because another field of it was edited.
  data = withPrintTypographyUpdate(data, existing);
  // The subtypes are locked on an edit, their STYLING is not (TODO 6.31
  // follow-up): a styled twin must be the stars of the STORED words —
  // refused in words otherwise, never stored as something else and never a
  // way to change the words (markup-twins.ts).
  const subtypesTwinRefusal = printedSubtypesEditRefusal(data, existing);
  if (subtypesTwinRefusal) {
    return { ok: false, code: SUBTYPES_WORDS_LOCKED_CODE, fieldErrors: { printed_subtypes: subtypesTwinRefusal } };
  }
  // The Types text (TODO 3b.16) as it will be stored: null when the line
  // typed is the line the card builds from its stored type words.
  data = withPrintedTypesUpdate(data, existing);
  // Italic text's display twins (migration 0219) as they will be stored:
  // a sent twin only while it is live, and a stored one a rename leaves
  // stale cleared (markup-twins.ts).
  data = withMarkupTwinsUpdate(data, existing);

  // An admin's frame preview (TODO 2.3) stays one: it is always private.
  // A card becomes one when an admin's preview-mode save moves it onto an
  // unverified frame/colour (the gate below).
  const previewCard = existing.frame_preview === true;
  let becomesPreview = false;
  // The verified set is read once, and only by a gate that needs it: a
  // card on a since-withdrawn frame stays editable without a read.
  let verifiedKeysCache: Set<string> | null = null;
  const verifiedKeysOf = async () =>
    (verifiedKeysCache ??= new Set(await getVerifiedFrameKeys()));
  /** Only an admin (server-checked) previews an unverified frame — the
   *  front's gate and the back's (TODO 5.2) ask the same. */
  const previewAllowed = async () =>
    (previewCard || data.frame_preview === true) && (await viewerIsAdmin());

  // The frame that follows the text (owner decision 2026-11-22,
  // lib/creator/edit-frame-follow.ts): an edit never sends its template, so
  // the token's box and height and the borderless walker's tall box follow
  // the text HERE — judged from the stored row to the row as the edit leaves
  // it, by the function the creator's edit preview asks too: only while the
  // stored frame is the one its stored text picks (a frame that disagrees is
  // a pick, and stays), only onto a frame verified in the card's colour,
  // never an admin's frame preview. The move then passes the gates below as
  // any frame change does. A crafted payload that names a frame decides it
  // itself.
  let followedTemplate: FrameTemplate | undefined;
  if (data.frame_style === undefined) {
    const followInput = {
      storedTemplate: (existing.frame_style as { template?: string } | null)?.template,
      stored: existing as EditFollowFace,
      next: {
        card_type: data.card_type !== undefined ? data.card_type : existing.card_type,
        supertype: data.supertype !== undefined ? data.supertype : existing.supertype,
        subtypes: data.subtypes !== undefined ? data.subtypes : existing.subtypes,
        title: data.title !== undefined ? data.title : existing.title,
        rules_text: data.rules_text !== undefined ? data.rules_text : existing.rules_text,
        flavor_text: data.flavor_text !== undefined ? data.flavor_text : existing.flavor_text,
        power: data.power !== undefined ? data.power : existing.power,
        toughness: data.toughness !== undefined ? data.toughness : existing.toughness,
        face_content: (data.face_content !== undefined ? data.face_content : existing.face_content) as EditFollowFace["face_content"],
      },
      colorIdentity: data.color_identity ?? existing.color_identity,
      framePreview: previewCard,
      // (The two-colour switch as the edit leaves it: a walker on m15pw's
      // pair dress keeps it — TODO 4.7's tall walker.)
      twoColor: data.frame_anatomy?.twoColor ?? (existing.frame_style as { twoColor?: boolean } | null)?.twoColor === true,
    };
    // The verified set is read only when the text asks for a move.
    if (editFrameFollow(followInput).moved) {
      followedTemplate = editFrameFollow({ ...followInput, verifiedKeys: await verifiedKeysOf() }).moved ?? undefined;
    }
  }

  // Verification gate, only when the patch CHANGES the frame or the colour:
  // a card saved on a since-withdrawn frame (the picker's "legacy pin")
  // must stay editable as long as its frame/colour are left alone.
  {
    const existingTemplate =
      (existing.frame_style as { template?: string } | null)?.template;
    // (…or the frame the text moved it onto, above.)
    const nextTemplate = data.frame_style?.template ?? followedTemplate;
    const templateChanged =
      nextTemplate !== undefined && nextTemplate !== existingTemplate;
    const colorChanged =
      data.color_identity !== undefined &&
      JSON.stringify([...data.color_identity].sort()) !==
        JSON.stringify([...(existing.color_identity ?? [])].sort());
    // …and an edit that flips each part in its own colour (TODO 4.26, N2)
    // where the flip changes the colour the frame draws in (the first
    // part's own, or the card's): gated in the colour it will draw, as a
    // frame change is — a flip that draws the same masters stays editable.
    const storedStyle = (existing.frame_style ?? {}) as {
      partColor?: boolean;
      firstPartColor?: ColorIdentity[];
      plainLandMaster?: true;
      dungeonTone?: "stone" | "slate" | "moss" | "amethyst";
    };
    const nextPartColor = data.frame_anatomy?.partColor ?? storedStyle.partColor;
    // A dungeon's stone (TODO 4.86): an edit may pick another tone — gated
    // in the tone it will draw, as a colour change is.
    const nextDungeonTone = data.frame_anatomy?.dungeonTone ?? storedStyle.dungeonTone;
    const gateColorsAfter = frameGateColors(
      nextTemplate ?? existingTemplate,
      { partColor: nextPartColor, firstPartColor: storedStyle.firstPartColor, plainLandMaster: storedStyle.plainLandMaster, dungeonTone: nextDungeonTone },
      data.color_identity ?? existing.color_identity,
    );
    const gateColorsBefore = frameGateColors(existingTemplate, storedStyle, existing.color_identity);
    const partSwitchMovesFrame =
      data.frame_anatomy?.partColor !== undefined &&
      data.frame_anatomy.partColor !== (storedStyle.partColor === true) &&
      JSON.stringify([...(gateColorsAfter ?? [])].sort()) !== JSON.stringify([...(gateColorsBefore ?? [])].sort());
    // …and an edit that makes the card an ARTIFACT (a crafted payload: the
    // type is locked in the editor) on a frame that dresses its colour as
    // the artifact master (Double Feature, TODO 5.9): it paints a master
    // the colour's own review never showed (artifactMasterReviewKey).
    const typeAfter = {
      cardType: data.card_type !== undefined ? data.card_type : existing.card_type,
      supertype: data.supertype !== undefined ? data.supertype : existing.supertype,
    };
    const wasArtifact = isArtifactFrameType({ cardType: existing.card_type, supertype: existing.supertype });
    const becomesArtifact = isArtifactFrameType(typeAfter) && !wasArtifact;
    // …and the reverse on a frame whose colourless `c` is TWO looks by type
    // (the Future Sight frame, TODO 4.15b): a colourless artifact that stops
    // being one (its card type, or "Artifact" dropped from its supertype)
    // moves from the artifact frame onto the lilac see-through frame, which
    // its own tick publishes (lilacReviewKey) — a crafted payload too.
    const becomesLilac =
      wasArtifact &&
      !isArtifactFrameType(typeAfter) &&
      lilacReviewKey(nextTemplate ?? existingTemplate, pickFrameColorKey(gateColorsAfter), typeAfter) !== null;
    const toneMovesFrame =
      data.frame_anatomy?.dungeonTone !== undefined &&
      JSON.stringify(gateColorsAfter ?? []) !== JSON.stringify(gateColorsBefore ?? []);
    if (templateChanged || colorChanged || partSwitchMovesFrame || becomesArtifact || becomesLilac || toneMovesFrame) {
      const gateError = frameGateError(nextTemplate ?? existingTemplate, gateColorsAfter, await verifiedKeysOf(), typeAfter);
      if (gateError) {
        if (!(await previewAllowed())) {
          return { ok: false, fieldErrors: { frame_style: gateError } };
        }
        becomesPreview = !previewCard;
      }
    }

    // A second part in its own colour (TODO 4.26): when the edit switches
    // the look on, changes the part's colour or moves the card onto another
    // frame with the look on (L2), that colour must be published on the
    // frame — a stored card that leaves all three alone stays editable.
    {
      const template = nextTemplate ?? existingTemplate;
      const storedBack = (existing.back_face ?? null) as { color_identity?: ColorIdentity[] } | null;
      const nextBack = data.back_face !== undefined ? (data.back_face as { color_identity?: ColorIdentity[] } | null) : storedBack;
      const partColors = nextBack?.color_identity ?? [];
      const storedOn = (existing.frame_style as { partColor?: unknown } | null)?.partColor === true;
      const nextOn = data.frame_anatomy?.partColor ?? storedOn;
      const switchedOn = nextOn && !storedOn;
      const partChanged =
        JSON.stringify([...partColors].sort()) !== JSON.stringify([...(storedBack?.color_identity ?? [])].sort());
      if (drawsPartColor(template) && nextOn && (switchedOn || partChanged || templateChanged)) {
        const partError = partColorGateError(template, partColors, await verifiedKeysOf());
        if (partError && !(await previewAllowed())) {
          return { ok: false, fieldErrors: { "back_face.color_identity": partError } };
        }
      }
    }

    // Kind gate on the card as it will be saved (the patch over the stored
    // row); a card that already broke it and keeps its frame stays editable.
    // (…its colours too: a frame whose colourless `c` is an artifact frame
    // only dresses a colourless card that says Artifact, TODO 4.25.)
    const nextFace = cardFieldsFace({
      card_type: data.card_type !== undefined ? data.card_type : existing.card_type,
      supertype: data.supertype !== undefined ? data.supertype : existing.supertype,
      subtypes: data.subtypes !== undefined ? data.subtypes : existing.subtypes,
      title: data.title !== undefined ? data.title : existing.title,
      rules_text: data.rules_text !== undefined ? data.rules_text : existing.rules_text,
      color_identity: data.color_identity !== undefined ? data.color_identity : existing.color_identity,
    });
    const kindError = frameKindUpdateGateError({
      existingTemplate,
      nextTemplate,
      existing: cardFieldsFace(existing),
      next: nextFace,
    });
    if (kindError) {
      // A full-art Wastes renamed (the name is what makes it basic): the
      // frame is locked on an edit, so "pick another frame" is no answer —
      // the title field says why, and what to do.
      const titleError = renamedBasicLandTitleError({
        template: nextTemplate ?? existingTemplate,
        existing: cardFieldsFace(existing),
        next: nextFace,
      });
      return { ok: false, fieldErrors: titleError ? { title: titleError } : { frame_style: kindError } };
    }
  }

  // A dungeon (TODO 4.86). Its rooms, on a NEW or CHANGED text — or a card
  // that becomes one — keep the map's rules and caps (an untouched edit is
  // never asked: the create's rule).
  const nextCardType = data.card_type !== undefined ? data.card_type : existing.card_type;
  const becomesDungeon = nextCardType === "dungeon" && existing.card_type !== "dungeon";
  if (nextCardType === "dungeon") {
    const nextRules = data.rules_text !== undefined ? data.rules_text : existing.rules_text;
    if (becomesDungeon || (nextRules ?? null) !== (existing.rules_text ?? null)) {
      const roomsError = dungeonTextError(nextRules);
      if (roomsError) return { ok: false, fieldErrors: { rules_text: roomsError } };
    }
  }
  // A card in decks that becomes a dungeon (or stops being one): the
  // database refuses it while another person's deck links the card, and
  // moves its entries in the maker's OWN decks (migration 0221 §5). Which of
  // those decks will move is read here, so the save can say so; a read that
  // FAILS is logged and said as "your decks", never as "none".
  const crossesDungeonLine = (nextCardType === "dungeon") !== (existing.card_type === "dungeon");
  let dungeonMovedDecks: DungeonMovedDeck[] | null = [];
  if (crossesDungeonLine) {
    dungeonMovedDecks = await ownDecksMovedByDungeonChange(supabase, user.id, cardId, becomesDungeon);
  }

  // Premium frame/finish gate (our own tech only — never WotC trade dress).
  if (data.frame_style !== undefined) {
    const entitlements = await getEntitlements();
    if (
      frameStyleRequiresPremium(data.frame_style) &&
      !entitlements.premiumFrames
    ) {
      return {
        ok: false,
        code: "UPGRADE_REQUIRED",
        fieldErrors: {
          frame_style: "That finish is a premium feature — upgrade to use it.",
        },
      };
    }
  }

  const update: CardUpdate = {};

  if (data.title !== undefined) update.title = data.title;
  if (data.slug !== undefined) {
    const candidate = slugify(data.slug);
    const { slug } = await ensureUniqueSlugForUser(candidate, cardId);
    update.slug = slug;
  }
  if (data.game_system_id !== undefined) update.game_system_id = data.game_system_id;
  if (data.cost !== undefined) {
    update.cost = data.cost ? normalizeManaCost(data.cost) : null;
  }
  if (data.color_identity !== undefined) update.color_identity = data.color_identity;
  if (data.supertype !== undefined) update.supertype = data.supertype ?? null;
  // Written only when it CHANGES (the creator resends it on every edit).
  if (data.printed_types !== undefined && (data.printed_types ?? null) !== (existing.printed_types ?? null)) {
    update.printed_types = data.printed_types ?? null;
  }
  // The nickname (TODO 6.3): the editor sends it only when the field
  // changed (an untouched card never names the column); null clears.
  if (data.nickname !== undefined) update.nickname = data.nickname || null;
  // Italic text's display twins (migration 0219): named only when the edit
  // sent one or renamed the card under a stored one (withMarkupTwinsUpdate).
  if (data.title_markup !== undefined) update.title_markup = data.title_markup || null;
  if (data.printed_subtypes !== undefined) update.printed_subtypes = data.printed_subtypes || null;
  if (data.card_type !== undefined) update.card_type = data.card_type ?? null;
  if (data.subtypes !== undefined) update.subtypes = data.subtypes;
  if (data.tags !== undefined) update.tags = data.tags;
  if (data.rarity !== undefined) update.rarity = data.rarity ?? null;
  if (data.rules_text !== undefined) update.rules_text = data.rules_text ?? null;
  if (data.flavor_text !== undefined) update.flavor_text = data.flavor_text ?? null;
  if (data.power !== undefined) update.power = data.power ?? null;
  if (data.toughness !== undefined) update.toughness = data.toughness ?? null;
  if (data.loyalty !== undefined) update.loyalty = data.loyalty ?? null;
  if (data.defense !== undefined) update.defense = data.defense ?? null;
  if (data.artist_credit !== undefined) update.artist_credit = data.artist_credit ?? null;
  if (data.art_url !== undefined) update.art_url = data.art_url ?? null;
  if (data.art_position !== undefined) update.art_position = data.art_position;
  // The card's type as it will be saved: a land keeps the two-colour switch
  // only on a land frame (lib/cards/anatomy.ts twoColorFits).
  const savedCardType = data.card_type !== undefined ? data.card_type : existing.card_type;
  if (data.frame_style !== undefined) {
    // Never a switch the saved template can't draw for the card
    // (lib/cards/anatomy.ts): a template that gains the piece later must not
    // change this card.
    update.frame_style = normalizeAnatomy(
      data.frame_style,
      data.frame_style.template ??
        (existing.frame_style as { template?: string } | null)?.template,
      savedCardType,
      data.color_identity ?? existing.color_identity ?? [],
    );
  } else if (followedTemplate) {
    // The frame the text moved it onto (above): the template alone — every
    // other key of the stored frame_style stays as stored (the heights of
    // one design draw the same pieces).
    update.frame_style = {
      ...((existing.frame_style ?? {}) as Record<string, unknown>),
      template: followedTemplate,
    } as CardUpdate["frame_style"];
  }
  // An edit's switch flip (frame_anatomy — edits never send frame_style):
  // merged over the stored frame_style, which otherwise stays exactly as
  // stored, and a confirmed colour pair for a multicolour card. A crafted
  // two-colour flip for a land on a nonland frame is dropped.
  if (data.frame_anatomy !== undefined) {
    const applied = applyFrameAnatomyPatch(
      {
        frameStyle: (update.frame_style ?? existing.frame_style ?? {}) as Record<string, unknown>,
        colorIdentity: data.color_identity ?? existing.color_identity ?? [],
        cardType: savedCardType,
      },
      data.frame_anatomy,
    );
    if (!applied.ok) {
      return { ok: false, fieldErrors: { color_identity: applied.error } };
    }
    update.frame_style = applied.frameStyle as CardUpdate["frame_style"];
    if (applied.colorIdentity) update.color_identity = applied.colorIdentity;
  }
  // A type change alone (card_type is locked in the editor, so a crafted
  // payload): the stored frame_style is judged by the new type too, so a
  // card turned into a LAND on a nonland frame loses the two-colour switch
  // it had as a creature (twoColorFits). Untouched when nothing is dropped.
  if (data.card_type !== undefined && update.frame_style === undefined && existing.frame_style) {
    const storedStyle = existing.frame_style as FrameAnatomyStyle & { template?: string };
    const normalized = normalizeAnatomy(storedStyle, storedStyle.template, savedCardType, data.color_identity ?? existing.color_identity ?? []);
    if (normalized !== storedStyle) update.frame_style = normalized as CardUpdate["frame_style"];
  }
  // A stored RETIRED template (TODO 4.54) is stored as the frame the row
  // reads as, on any edit — an edit never sends its template, so nothing
  // else would ever take the old value out of the row. Judged by the text
  // the row holds after this edit; no verification gate (the card already
  // draws on that frame, and must stay editable).
  {
    const rewritten = retiredFrameStyleRewrite(
      (update.frame_style ?? existing.frame_style) as { template?: unknown } | null | undefined,
      {
        rules_text: update.rules_text !== undefined ? update.rules_text : existing.rules_text,
        flavor_text: update.flavor_text !== undefined ? update.flavor_text : existing.flavor_text,
      },
    );
    if (rewritten) update.frame_style = rewritten as CardUpdate["frame_style"];
  }
  // The italic stamp (withItalicStamp, as the create): judged by the texts
  // the row holds after this edit; written only when it changes the stored
  // frame_style — a card without a span, or already stamped / flagged, is
  // untouched.
  {
    const style = (update.frame_style ?? existing.frame_style ?? null) as Record<string, unknown> | null;
    const stamped = withItalicStamp(style, {
      rules_text: update.rules_text !== undefined ? update.rules_text : existing.rules_text,
      printed_types: update.printed_types !== undefined ? update.printed_types : existing.printed_types,
      face_content: data.face_content !== undefined ? data.face_content : existing.face_content,
      back_face: data.back_face !== undefined ? data.back_face : existing.back_face,
    });
    if (stamped !== style) update.frame_style = stamped as CardUpdate["frame_style"];
  }
  if (data.visibility !== undefined) update.visibility = data.visibility;
  // The back face's gate (TODO 5.2, lib/cards/dfc-gate.ts), on the card as
  // it will be stored — the patched back over the stored one, under the
  // patched front (else the stored one), with the family as it will be
  // stored. The STORED back body wins (the body is structure, like the
  // front's template): the one change that re-derives it is the family
  // (an edit's frame_anatomy.dfcIcon), refused when the derived body isn't
  // verified in the back's colour; a back whose type would derive another
  // body is refused; so is a changed colour once the back has a body (the
  // lock, owner 2026-10-05: DFC_BACK_COLOR_SET, no preview skip) — a patch
  // naming none keeps the stored one. A front
  // that leaves a DFC body (a crafted frame_style patch — edits never send
  // the template) takes the stored back's body and colour off with it.
  const storedBackFace = (existing.back_face ?? null) as DfcBackFacePayload | null;
  const nextFrontTemplate =
    (update.frame_style as { template?: string } | undefined)?.template ??
    (existing.frame_style as { template?: string } | null)?.template;
  const nextFrameStyle = (update.frame_style ?? existing.frame_style ?? {}) as { dfcIcon?: string };
  const familyChanged =
    dfcFamilyOf(nextFrameStyle.dfcIcon) !==
    dfcFamilyOf((existing.frame_style as { dfcIcon?: string } | null)?.dfcIcon);
  // The front leaving a DFC body with the back left alone: the stored
  // back's body and colour come off (its content stays, a legacy back).
  const backLeavesBody =
    data.back_face === undefined &&
    storedBackFace?.frame_style !== undefined &&
    storedBackFace?.frame_style !== null &&
    !templateTakesBackBody(nextFrontTemplate);
  const nextBackFace =
    data.back_face !== undefined
      ? (data.back_face as DfcBackFacePayload | null)
      : backLeavesBody
        ? stripBackBody(storedBackFace!)
        : storedBackFace;
  // The FRONT face's type rule (owner Q2) on the card as it will be stored,
  // when the patch moves the frame or the type (card_type is locked in the
  // editor, so a crafted payload): refused when the frame changes, or when
  // the patch turns a card the body could draw into one it can't — a card
  // that already broke it and keeps its frame stays editable, the kind
  // gate's legacy pin (no stored card can: the bodies are additions).
  if (data.frame_style !== undefined || data.card_type !== undefined) {
    const existingTemplate = (existing.frame_style as { template?: string } | null)?.template;
    const frontTypeError = dfcFrontTypeError(nextFrontTemplate, savedCardType);
    if (
      frontTypeError &&
      (nextFrontTemplate !== existingTemplate || dfcFrontTypeError(existingTemplate, existing.card_type) === null)
    ) {
      return { ok: false, fieldErrors: { frame_style: frontTypeError } };
    }
  }
  // The FRONT face's colourless rule (D2) on the card as it will be stored,
  // when the patch moves the frame, the colour or the type line.
  if (
    data.frame_style !== undefined ||
    data.color_identity !== undefined ||
    data.card_type !== undefined ||
    data.supertype !== undefined
  ) {
    // The see-through `c` not ticked (TODO 5.11a) is a VERIFICATION refusal:
    // a card already stored on it stays editable (the legacy pin — its frame
    // and colour unchanged), and an admin's frame preview may save it.
    const seeThroughPin =
      nextFrontTemplate === (existing.frame_style as { template?: string } | null)?.template &&
      pickFrameColorKey(existing.color_identity ?? []) === "c" &&
      !isArtifactFrameType({ cardType: existing.card_type, supertype: existing.supertype });
    // The list is read only when the rule looks at it (a colourless front
    // with no Artifact word on a see-through body) — and never for a card
    // the pin keeps, whose verdict it can't change: an edit that leaves the
    // frame and colour alone is never refused by a frame-list outage.
    const frontColourError = await withVerifiedKeysIfConsulted(
      (verifiedKeys) =>
        dfcFrontColorError(
          nextFrontTemplate,
          {
            cardType: data.card_type !== undefined ? data.card_type : existing.card_type,
            supertype: data.supertype !== undefined ? data.supertype : existing.supertype,
          },
          update.color_identity ?? existing.color_identity,
          !templateTakesBackBody(nextFrontTemplate) ? new Set<string>() : seeThroughPin ? null : verifiedKeys,
        ),
      verifiedKeysOf,
    );
    const seeThroughPinned = frontColourError === DFC_SEE_THROUGH_UNVERIFIED && seeThroughPin;
    if (frontColourError && !seeThroughPinned) {
      if (frontColourError === DFC_SEE_THROUGH_UNVERIFIED && (await previewAllowed())) {
        becomesPreview = !previewCard;
      } else {
        return { ok: false, fieldErrors: { color_identity: frontColourError } };
      }
    }
  }
  if (data.back_face !== undefined || familyChanged || data.frame_style !== undefined) {
    const gateInput = {
      frontTemplate: nextFrontTemplate,
      back: nextBackFace,
      family: nextFrameStyle.dfcIcon,
      frontColorIdentity: update.color_identity ?? existing.color_identity,
      // (The front as stored: a stored spark's legacy pin holds only while
      // the front stays — TODO 5.13d.)
      stored: { back: storedBackFace, familyChanged, frontTemplate: (existing.frame_style as { template?: string } | null)?.template ?? null },
    };
    // The editor resends the back on every token and double-faced edit, but
    // the gate checks only a changed body or colour (the legacy pin): the
    // list is read only when it looks at it, so a retitle, or Re-art's new
    // picture, is never refused by a frame-list outage.
    let gate = await withVerifiedKeysIfConsulted(
      (verifiedKeys) =>
        resolveDfcBackFace({
          ...gateInput,
          verifiedKeys: templateTakesBackBody(nextFrontTemplate) ? verifiedKeys : new Set<string>(),
        }),
      verifiedKeysOf,
    );
    if (!gate.ok && gate.code === "unverified" && (await previewAllowed())) {
      becomesPreview = !previewCard;
      // ("unverified" means the gate read the list: this is the cached set.)
      gate = resolveDfcBackFace({ ...gateInput, verifiedKeys: await verifiedKeysOf(), skipVerification: true });
    }
    if (!gate.ok) {
      return { ok: false, fieldErrors: { [gate.field]: gate.message } };
    }
    if (gate.layout || data.back_face !== undefined || backLeavesBody) {
      update.back_face = (gate.back ?? null) as CardUpdate["back_face"];
    }
  }
  // No artwork → no gallery (same rule as create). The EFFECTIVE art is the
  // patched value when present, else what the row already stores — so both
  // "publish an artless card" and "remove the art from a public card"
  // demote to draft. A double-faced card's BACK art too (TODO 5.2, D13).
  {
    const effectiveArt =
      data.art_url !== undefined ? data.art_url : existing.art_url;
    const effectiveVisibility =
      update.visibility !== undefined ? update.visibility : existing.visibility;
    const effectiveBack =
      update.back_face !== undefined ? (update.back_face as DfcBackFacePayload | null) : storedBackFace;
    if (
      (!frontHasPicture(effectiveArt, nextFrontTemplate) || dfcBackArtMissing(nextFrontTemplate, effectiveBack)) &&
      effectiveVisibility === "public"
    ) {
      update.visibility = "private";
    }
  }
  // A frame preview is private whatever the patch says (migration 0121's
  // CHECK would refuse anything else); only a preview save names the flag.
  if (previewCard || becomesPreview) update.visibility = "private";
  if (becomesPreview) update.frame_preview = true;
  if (data.parent_card_id !== undefined) {
    // Same pre-flight createCardAction runs: the parent must exist and a
    // card can't be its own remix (a dangling id used to be stored as-is).
    if (data.parent_card_id) {
      if (data.parent_card_id === cardId) {
        return { ok: false, fieldErrors: { parent_card_id: "A card can't be a remix of itself." } };
      }
      const parent = await getCardById(data.parent_card_id);
      if (!parent) {
        return { ok: false, fieldErrors: { parent_card_id: REMIX_PARENT_NOT_FOUND } };
      }
      // Never a remix of a card moderation hid (0156; owner 2026-10-30).
      if (isModerationLocked(parent) && parent.id !== existing.parent_card_id) {
        return { ok: false, code: MODERATION_LOCKED_REMIX_CODE, formError: MODERATION_LOCKED_REMIX_MESSAGE };
      }
    }
    update.parent_card_id = data.parent_card_id;
  }
  // Back face: `null` clears it; an object replaces it whole (through the
  // gate above). Omitting the field leaves whatever the DB already had
  // untouched. The retired v2 link (back_card_id) is accepted only to CLEAR
  // a stored one (lib/validation/card.ts).
  if (data.back_card_id !== undefined) update.back_card_id = null;
  // Scryfall source: same semantics — null clears, omitted leaves alone.
  if (data.source_scryfall_id !== undefined)
    update.source_scryfall_id = data.source_scryfall_id ?? null;
  // Structured face content + watermark: null clears, omitted leaves alone.
  if (data.face_content !== undefined)
    update.face_content = data.face_content ?? null;
  // Free accounts: a creature / spell carries the PipGlyph Rose — the rule
  // createCardAction applies (owner decision 2026-09-17) holds for what an
  // edit CHANGES: a watermark the row doesn't hold (none, another mark), or
  // a card type the row doesn't hold (card_type is locked in the editor, so
  // a crafted payload — a land turned creature, in one edit or two), on a
  // card the edit leaves a creature / spell, is stored as the Rose. The
  // creator resends the stored watermark on every edit (its control is a
  // subscriber's) and never sends the type: a card stored as it is keeps its
  // watermark — an edit never changes what its maker did not touch, and no
  // stored card is rewritten by an edit of something else.
  {
    const watermarkChanged = data.watermark !== undefined && !sameWatermark(data.watermark ?? null, existing.watermark);
    const typeChanged = data.card_type !== undefined && (data.card_type ?? null) !== (existing.card_type ?? null);
    if (
      (watermarkChanged || typeChanged) &&
      usesDefaultWatermark(savedCardType) &&
      !(await getEntitlements()).removeWatermark
    ) {
      update.watermark = PIPGLYPH_ROSE_WATERMARK;
    } else if (data.watermark !== undefined) {
      update.watermark = data.watermark ?? null;
    }
  }
  // Footer mark: subscribers only — a free account's edit never touches it.
  if (data.footer_text !== undefined) {
    const entitlements = await getEntitlements();
    if (entitlements.removeWatermark) update.footer_text = data.footer_text ?? null;
  }
  // The Set icon step's symbol: null clears back to the default PipGlyph
  // mark; omitted leaves the columns alone.
  if (data.set_icon_url !== undefined)
    update.set_icon_url = data.set_icon_url ?? null;
  if (data.set_icon_code !== undefined)
    update.set_icon_code = data.set_icon_code ?? null;
  // The collector fields (TODO 4.9a): content, so an edit may change them
  // (lib/creator/revise.ts); null clears a code or number, omitted leaves
  // the columns alone. The language has no null — it is NOT NULL.
  if (data.set_code !== undefined) update.set_code = data.set_code ?? null;
  if (data.collector_number !== undefined)
    update.collector_number = data.collector_number ?? null;
  if (data.lang !== undefined) update.lang = data.lang;

  // Strong language (owner policy 2026-10-28; lib/moderation/profanity.ts),
  // judged on the card as it will be stored — the patch over the row — at
  // the visibility every rule above settled on: public / unlisted → private,
  // never refused. An edit of a card already out in view that adds no
  // strong language and asks for no wider audience is left as it is (no
  // retroactive change; an edit never changes what its maker did not touch).
  // A card made private here leaves view exactly as a hand-made private
  // edit does: `visibilityChanged` below purges it, and the deferred bake
  // removes its render objects (bakeAndPersistCardRender, private).
  const languageFields = languageForcesPrivate({
    saved: { ...existing, ...update },
    visibility: update.visibility ?? existing.visibility,
    stored: { card: existing, visibility: existing.visibility },
  });
  if (languageFields.length > 0) update.visibility = "private";

  // The moderation lock (migration 0156, lib/moderation/lock.ts): a card
  // moderation hid stays private until an admin unhides it. The edit itself
  // is saved — the maker may still fix the card — at private, and the
  // result says why (the creator's Publish step offered neither choice).
  const moderationLocked =
    isModerationLocked(existing) && (update.visibility ?? existing.visibility) !== "private";
  if (moderationLocked) update.visibility = "private";

  // An exact copy of a real card (lib/cards/exact-copy.ts) is never public:
  // judged on the card as it will be stored, an edit that leaves it still
  // exactly its import and asks for public is saved unlisted, and the result
  // says why. Any change to the card itself makes it the maker's own.
  const exactCopyUnlisted =
    (update.visibility ?? existing.visibility) === "public" &&
    isExactCopyOfImport({ ...existing, ...update });
  if (exactCopyUnlisted) update.visibility = "unlisted";

  // An unnamed second face is a draft's privilege (TODO 3b.5): judged on the
  // card as it will be stored — the patched back face over the stored one,
  // at the visibility the rules above settled on (the strong-language rule
  // included: a save it makes private is a draft's, never refused here) —
  // so both "publish a draft with an unnamed half" and "clear the name of a
  // public card" refuse.
  if (
    missingSecondFaceName(
      data.back_face !== undefined
        ? data.back_face
        : (existing.back_face as { title?: string | null } | null),
      update.visibility ?? existing.visibility,
    )
  ) {
    return {
      ok: false,
      fieldErrors: { "back_face.title": SECOND_FACE_NAME_ERROR },
    };
  }

  // The owner's own mana symbols (PR 3): only a code the edit ADDS — one the
  // stored card never named — is asked about (lib/symbols/card-check.ts).
  const unknownSymbol = await unknownSymbolFieldError(supabase, user.id, update, existing);
  if (unknownSymbol) return { ok: false, fieldErrors: { [unknownSymbol.field]: unknownSymbol.message } };

  // The stored bake shows the card as it was before this edit, and the
  // re-bake below only lands seconds after the response: in the SAME write,
  // stop pointing at it (lib/cards/bake-core.ts REBAKE_PENDING_RENDER — an
  // API role may clear these columns, 0126), so nothing built meanwhile
  // draws the old picture. Tiles and the card page show the live preview of
  // the saved row until the bake persists its own URL.
  Object.assign(update, REBAKE_PENDING_RENDER);

  const { data: row, error } = await supabase
    .from("cards")
    .update(update)
    .eq("id", cardId)
    .eq("owner_id", user.id)
    .select("id, slug")
    .single();

  // Migration 0127: a picture that isn't one of the user's own uploads.
  const mediaField = mediaUrlViolationField(error?.message);
  if (mediaField) {
    return { ok: false, fieldErrors: { [mediaField]: MEDIA_URL_NOT_ALLOWED_MESSAGE } };
  }
  // Migration 0156: moderation hid the card after the read above.
  if (isModerationLockViolation(error)) {
    return { ok: false, code: "MODERATION_LOCKED", formError: MODERATION_LOCK_REFUSED };
  }
  // A styled name / subtypes before migration 0219 (as the create).
  if (isMissingTwinColumn(error)) {
    return { ok: false, code: ITALIC_TWINS_UNAVAILABLE_CODE, formError: ITALIC_TWINS_UNAVAILABLE_MESSAGE };
  }
  // Migration 0221 §5: the card is in other people's decks, so it can't
  // cross the dungeon line — their decks would move. How many, in words.
  const othersDecks = dungeonInOthersDecksCount(error);
  if (othersDecks !== null) {
    return { ok: false, code: DUNGEON_IN_OTHERS_DECKS, formError: dungeonInOthersDecksMessage(othersDecks, becomesDungeon) };
  }
  // Migration 0220 on a database 0221 hasn't reached: a card in a deck
  // never becomes a dungeon there.
  if (isDungeonNotInDecksError(error)) {
    return { ok: false, code: DUNGEON_NOT_IN_DECKS, formError: DUNGEON_IN_DECK_MESSAGE };
  }
  if (error || !row) {
    return {
      ok: false,
      formError: error?.message ?? "Could not update card.",
    };
  }

  // AI provenance (TODO CP1, migration 0162): the database dropped every
  // part this edit changed; a part the creator claims (a new AI fill or
  // idea, unchanged since) is added back where a receipt holds its text.
  if (data.ai_fields?.length) {
    await addCardAiFields(
      row.id,
      user.id,
      await verifiedAiClaims(user.id, data.ai_fields, { ...existing, ...update }),
    );
  }

  const ownerUsername = await getCurrentUsername();
  // The static card page waits for the bake (`cardPageAfterBake`): the call
  // in after() below refreshes it in every outcome. A change of visibility
  // purges it at once (purgeHiddenCard below).
  revalidateCardPaths(row.slug, ownerUsername, {
    visibility: update.visibility ?? existing.visibility,
    cardPageAfterBake: true,
    cardId: row.id,
    // A new slug: the pages that LIST the card among other people's cards
    // link to the old address, and an edit alone never refreshes them
    // (lib/cache/card-page-embeds.ts).
    addressMoved: existing.slug !== row.slug,
  });
  // Also revalidate the previous slug if it changed — both the legacy
  // redirector and the canonical username-namespaced URL need busting so
  // the old URL stops resolving to stale data.
  if (existing.slug !== row.slug) {
    revalidatePath(`/card/${existing.slug}`);
    if (ownerUsername) {
      revalidatePath(`/card/${ownerUsername}/${existing.slug}`);
    } else {
      // The old address can't be named (the handle could not be read): every
      // card page once — never the old page left up for the day it lives.
      revalidateEveryCardPage();
    }
  }
  // If visibility moved out of (or into) a shareable state, flush the OG
  // image route too. The route filters visibility at query time (defense in
  // depth) but the CDN cache layer hangs onto the rendered PNG for up to
  // s-maxage seconds; revalidating drops that cache so a public-→-private
  // flip immediately stops serving the old image to social scrapers.
  const visibilityChanged =
    update.visibility !== undefined && update.visibility !== existing.visibility;
  if (visibilityChanged) {
    // Also purges the CDN copy — revalidatePath alone never reached it.
    await purgeHiddenCard({ id: row.id, slug: row.slug }, ownerUsername);
  }

  // Re-bake the PNG AFTER the response is sent (next/server `after`) so Save
  // stays fast. The row stopped pointing at the old bake in the update above,
  // so every surface draws the live preview of the saved card until this
  // bake persists its URL. The revalidation after it is best-effort only:
  // Next skips, in an after() callback, every path this request has already
  // revalidated (revalidation-utils withExecuteRevalidates) — which is all
  // of them — so `afterBake` adds the ISR'd list pages by their PAGE tag
  // (lib/cards/revalidate.ts), which is not skipped: a page built during
  // the bake swaps its live-preview tile for the thumb then, not at the end
  // of its ISR window. The static card page was left out of the request's
  // revalidation (`cardPageAfterBake`), so its path IS executed here — after
  // the bake, failed or not. Never rely on it for correctness.
  //
  // A NEW PICTURE put on a card by an edit can be the one that meets a
  // referral's bar (only cards with artwork of their own count,
  // lib/referrals/server.ts): the creation hook above never sees it, and
  // the hourly sweep would be late for a friend near the end of their
  // window. One indexed read when the maker has no open referral.
  if (isAdminConfigured() && !previewCard && update.art_url && update.art_url !== existing.art_url) {
    const refereeId = user.id;
    after(async () => {
      try {
        await qualifyReferral(createAdminClient(), refereeId, {
          stripe: isStripeConfigured() ? getStripe() : null,
        });
      } catch (error) {
        console.error(`[referrals] qualify after an edit failed for ${refereeId}:`, error);
      }
    });
  }
  after(async () => {
    try {
      await bakeAndPersistCardRender(row.id, user.id);
    } catch (error) {
      console.error(`[update-card] deferred bake failed for ${row.id}:`, error);
    }
    revalidateCardPaths(row.slug, ownerUsername, {
      visibility: update.visibility ?? existing.visibility,
      afterBake: true,
      cardId: row.id,
    });
    if (visibilityChanged) {
      await purgeHiddenCard({ id: row.id, slug: row.slug }, ownerUsername);
    }
  });

  // The maker's decks the database just moved (0221 §5): their pages and
  // counts now, and the creator's notice says which.
  if (crossesDungeonLine) {
    for (const deck of dungeonMovedDecks ?? []) revalidateDeckPaths(deck.slug, ownerUsername, { entriesOnly: true });
    if (dungeonMovedDecks === null) revalidatePath("/dashboard/decks");
  }
  const dungeonDeckMoves: DungeonDeckMoves | null =
    crossesDungeonLine && (dungeonMovedDecks === null || dungeonMovedDecks.length > 0)
      ? { direction: becomesDungeon ? "in" : "out", decks: dungeonMovedDecks }
      : null;

  return {
    ok: true,
    cardId: row.id,
    slug: row.slug,
    ...(languageFields.length > 0 ? { forcedPrivate: { reason: "profanity" as const, fields: languageFields } } : {}),
    ...(moderationLocked ? { moderationLocked: true as const } : {}),
    ...(exactCopyUnlisted ? { exactCopyUnlisted: true as const } : {}),
    ...(dungeonDeckMoves ? { dungeonDeckMoves } : {}),
  };
}

/** The maker's OWN decks whose entries of the card a change across the
 *  dungeon line moves (migration 0221 §5): onto the dungeons, every entry
 *  not there yet; out of them, every entry there. Null when the entries
 *  couldn't be read (logged). The deck is embedded by its foreign key's
 *  NAME (deck-entry-embeds.test.ts). */
async function ownDecksMovedByDungeonChange(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  cardId: string,
  becomesDungeon: boolean,
): Promise<DungeonMovedDeck[] | null> {
  const { data, error } = await supabase
    .from("deck_cards")
    .select("deck_id, board, decks!deck_cards_deck_id_fkey(title, slug, owner_id)")
    .eq("card_id", cardId);
  if (error) {
    console.warn(`[cards] deck entries of ${cardId} couldn't be read before it crossed the dungeon line:`, error.message);
    return null;
  }
  const decks = new Map<string, DungeonMovedDeck>();
  for (const row of (data ?? []) as Array<{
    deck_id: string;
    board: string;
    decks: { title: string; slug: string; owner_id: string } | Array<{ title: string; slug: string; owner_id: string }> | null;
  }>) {
    const deck = Array.isArray(row.decks) ? row.decks[0] : row.decks;
    if (!deck || deck.owner_id !== userId) continue;
    if ((row.board === "dungeon") === becomesDungeon) continue; // already where the change puts it
    if (!decks.has(row.deck_id)) decks.set(row.deck_id, { title: deck.title, slug: deck.slug });
  }
  return [...decks.values()];
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export async function deleteCardAction(
  cardId: string,
): Promise<DeleteCardResult> {
  if (!isSupabaseConfigured()) return notConfigured();

  const user = await getCurrentUser();
  if (!user) return notAuthed();

  const supabase = await createClient();

  const existing = await getCardById(cardId);
  if (!existing || existing.owner_id !== user.id) {
    return { ok: false, formError: "Card not found or not yours to delete." };
  }

  const { error } = await supabase
    .from("cards")
    .delete()
    .eq("id", cardId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false, formError: error.message };
  }

  // Remove the card's baked render + thumbnail from the public bucket
  // (best-effort; the render path is per-card, so this never touches another
  // card's render). Art is left alone — remixes copy art_url, so it can be
  // shared. Service role, in the verified owner's folder (bake-core; users
  // hold no storage write policy since 0126); a failure — or a missing
  // service-role key — is logged there: the PNG would stay publicly
  // fetchable at its fixed URL.
  await removeRenderObjects(existing.owner_id, [cardId]);

  const ownerUsername = await getCurrentUsername();
  // A draft that was private all along was on no public list and no other
  // card's page: its own caches go, the public lists stay.
  await purgeHiddenCard({ id: cardId, slug: existing.slug }, ownerUsername, {
    wasPrivate: existing.visibility === "private",
  });

  return { ok: true, cardId };
}

// ---------------------------------------------------------------------------
// Bulk actions (Phase 11 chunk 08)
//
// Both bulk actions follow the same shape:
//   1. Validate the request (Zod: array of UUIDs)
//   2. Pre-flight ownership check across the full id set — if ANY card is
//      missing or belongs to another user, abort the whole batch.
//   3. Single mutation across the set, bounded to `owner_id = user.id` as
//      a belt-and-braces guard alongside RLS.
//   4. Revalidate the dashboard / gallery surfaces.
//
// A visibility change to public / unlisted SKIPS an admin's frame previews
// (TODO 2.3 — migration 0121 keeps them private) and changes the rest; the
// action finds them itself, never from the client (owner, 2026-09-28).
//
// We bound batches at 100 ids to keep request payloads reasonable + so the
// pre-flight `IN (...)` query stays index-friendly.
// ---------------------------------------------------------------------------

const BULK_MAX_IDS = 100;

const bulkCardIdsSchema = z
  .array(z.string().uuid("Invalid card id."))
  .min(1, "Pick at least one card.")
  .max(BULK_MAX_IDS, `Up to ${BULK_MAX_IDS} cards at a time.`);

const bulkVisibilitySchema = z.object({
  cardIds: bulkCardIdsSchema,
  visibility: z.enum(VISIBILITY_VALUES),
});

type BulkCardsSuccess = {
  ok: true;
  count: number;
};

type BulkCardsFailure = {
  ok: false;
  error: string;
};

export type BulkCardsResult = BulkCardsSuccess | BulkCardsFailure;

/** A bulk visibility change also says how many frame previews it skipped —
 *  and, only when there were any, how many cards it left as they were
 *  because their text holds strong language (owner policy 2026-10-28), and
 *  how many because moderation hid them (migration 0156,
 *  lib/moderation/lock.ts). A refusal of the whole batch names its
 *  `reason` when it is the lock. */
export type BulkVisibilityResult =
  | (BulkCardsSuccess & {
      skippedPreviews: number;
      skippedLanguage?: number;
      skippedArtless?: number;
      skippedModeration?: number;
      /** Cards a PUBLISH left as they were: still exactly the real card. */
      skippedExactCopy?: number;
    })
  | (BulkCardsFailure & { reason?: "moderation" });

/** Wall-clock budget for the deferred bakes of one bulk publish — well inside
 *  the function's lifetime; whatever doesn't fit renders live until its next
 *  individual save. */
const BULK_BAKE_BUDGET_MS = 200_000;

export async function updateCardsVisibilityAction(
  cardIds: string[],
  visibility: Visibility,
): Promise<BulkVisibilityResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sign in to update cards." };
  }

  const parsed = bulkVisibilitySchema.safeParse({ cardIds, visibility });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid request.",
    };
  }
  const ids = Array.from(new Set(parsed.data.cardIds));

  const supabase = await createClient();

  // Pre-flight ownership: every id must exist AND be owned by the caller.
  // `frame_preview` rides along so a publish can skip an admin's previews.
  // Between a deploy and migration 0121 landing the column doesn't exist
  // yet (so no card can be a preview): read without it rather than break
  // every user's bulk change in that window.
  // (The card's visibility and text ride along too, for the strong-language
  // rule below; a late column that is missing is dropped the same way.)
  const { rows: existing, error: existingError } = await readVisibilityPreflight(supabase, ids);
  if (existingError) {
    return { ok: false, error: existingError.message };
  }
  if (!existing || existing.length !== ids.length) {
    return {
      ok: false,
      error: "Some cards weren't found.",
    };
  }
  if (existing.some((c) => c.owner_id !== user.id)) {
    return {
      ok: false,
      error: "Some cards aren't yours to edit.",
    };
  }
  // An admin's frame preview (TODO 2.3) always stays private — 0121's CHECK
  // refuses it anything else — so a publish / unlist skips the previews and
  // changes the rest. Decided here from the rows, never from the client.
  const goingPrivate = parsed.data.visibility === "private";
  const previews = goingPrivate ? [] : existing.filter((c) => c.frame_preview === true);
  // A card whose text holds strong language (owner policy 2026-10-28,
  // lib/moderation/profanity.ts) is never made public / unlisted from here
  // either: it is left as it is and counted — the single-card rule, read on
  // the stored row (an already-public one may still be unlisted).
  // A card moderation hid (migration 0156) stays private until an admin
  // unhides it: left as it is and counted, like strong language.
  const moderationLocked = goingPrivate
    ? []
    : existing.filter((c) => c.frame_preview !== true && isModerationLocked(c));
  const rows = existing.filter((c) => !moderationLocked.includes(c));
  const strongLanguage = goingPrivate
    ? []
    : rows.filter(
        (c) =>
          c.frame_preview !== true &&
          storedLanguageBlocks(c, parsed.data.visibility).length > 0,
      );
  // No artwork → no gallery (the single-card rule, createCardAction /
  // updateCardAction): a PUBLISH leaves an artless card — or a double-faced
  // one whose back has no picture — as it is, and counts it. Unlisting is
  // link-only sharing of a work in progress, and stays allowed.
  const artless =
    parsed.data.visibility !== "public"
      ? []
      : rows.filter(
          (c) => c.frame_preview !== true && !strongLanguage.includes(c) && storedArtMissing(c) !== null,
        );
  // An exact copy of a real card is never PUBLISHED (lib/cards/exact-copy.ts:
  // only customised cards go public): left as it is and counted, like the
  // artwork rule. Unlisting it stays allowed.
  const exactCopyIds =
    parsed.data.visibility === "public"
      ? await readExactCopyIds(
          supabase,
          rows
            .filter((c) => c.frame_preview !== true && !strongLanguage.includes(c) && !artless.includes(c))
            .map((c) => c.id),
        )
      : new Set<string>();
  const exactCopies = rows.filter((c) => exactCopyIds.has(c.id));
  const targets = goingPrivate
    ? rows
    : rows.filter(
        (c) =>
          c.frame_preview !== true && !strongLanguage.includes(c) && !artless.includes(c) && !exactCopyIds.has(c.id),
      );
  if (targets.length === 0) {
    // ONE sentence for every reason when the lock, the artwork or an exact
    // copy is among them (the strong-language and preview-only wordings keep
    // theirs).
    if (moderationLocked.length > 0 || artless.length > 0 || exactCopies.length > 0) {
      return {
        ok: false,
        ...(moderationLocked.length > 0 ? { reason: "moderation" as const } : {}),
        error: allHeldBackMessage(parsed.data.visibility, {
          moderation: moderationLocked.length,
          strongLanguage: strongLanguage.length,
          previews: previews.length,
          artless: artless.length,
          exactCopy: exactCopies.length,
        }),
      };
    }
    return {
      ok: false,
      error:
        strongLanguage.length > 0
            ? allStrongLanguageMessage(parsed.data.visibility, strongLanguage.length, previews.length)
            : allFramePreviewsMessage(parsed.data.visibility, previews.length),
    };
  }
  const targetIds = targets.map((c) => c.id);

  // Publishing needs every second face named (TODO 3b.5): a draft saved
  // with an unnamed Adventure / split half can't go out from here either.
  // Hiding a card never needs a name — whatever the draft policy says.
  const unnamed = goingPrivate
    ? []
    : targets.filter((c) =>
        missingSecondFaceName(
          c.back_face as { title?: string | null } | null,
          parsed.data.visibility,
        ),
      );
  if (unnamed.length > 0) {
    const names = unnamed
      .slice(0, 3)
      .map((c) => `“${c.title}”`)
      .join(", ");
    return {
      ok: false,
      error: `Name the second face of ${names}${unnamed.length > 3 ? ` and ${unnamed.length - 3} more` : ""} in the editor before publishing — nothing was changed.`,
    };
  }

  // Going private must also drop the public render (the full card image) — both
  // the row's pointers (both faces', CLEARED_RENDER_POINTERS) and the stored
  // objects — for the same reason the single-card path does. Going
  // public/unlisted bakes the missing renders below.
  const { error } = await supabase
    .from("cards")
    .update(
      goingPrivate
        ? { visibility: "private", ...CLEARED_RENDER_POINTERS }
        : { visibility: parsed.data.visibility },
    )
    .in("id", targetIds)
    .eq("owner_id", user.id);

  if (error) {
    // A card flagged as a frame preview after the pre-flight read: 0121's
    // CHECK refuses the whole statement, so nothing changed — say why in
    // words instead of Postgres's (a retry reads the flag and skips it).
    // Moderation hid one after the read (0156's CHECK): the same, by name.
    if (isModerationLockViolation(error)) {
      return {
        ok: false,
        reason: "moderation",
        error: "A card was hidden by moderation meanwhile, and nothing was changed — try again and it'll be skipped.",
      };
    }
    if (error.code === "23514" && error.message.includes("cards_frame_preview_private")) {
      return {
        ok: false,
        error:
          "Frame previews stay private, and nothing was changed — try again and they'll be skipped.",
      };
    }
    return { ok: false, error: error.message };
  }

  if (goingPrivate) {
    // Delete the now-private cards' public renders (PNG + thumb, in the
    // caller's folder, service role). removeRenderObjects retries once and
    // logs loudly on a persistent failure rather than swallowing it — the
    // render path is deterministic and the bucket is public-read, so a
    // leftover PNG stays fetchable for a card the DB now reports as having no
    // render.
    await removeRenderObjects(user.id, targetIds);
  }

  // Revalidate the surfaces that show card lists AND each card's static page
  // (TODO CP2a: cached for a signed-out visitor — a card made private must
  // leave it now, and a published one must not keep a cached 404). Cards
  // going private also lose their CDN share image right away.
  const ownerUsername = await getCurrentUsername();
  const pages = targets.map((c) => ({ id: c.id, slug: c.slug, ownerUsername }));
  if (goingPrivate) {
    await purgeHiddenCards(pages);
  } else {
    revalidateCardListSurfaces();
    revalidateCardPages(pages);
  }

  if (!goingPrivate) {
    // A draft published from the library has no stored render (going private
    // cleared it), and nothing else would ever bake it: tiles fell back to
    // the live preview forever and every uncached /og or /png hit re-ran
    // Satori. Bake the missing ones after the response, one at a time, inside
    // a time budget — the single-card save path does the same in after().
    const toBake = targets
      .filter((c) => !c.rendered_image_url)
      .map((c) => c.id);
    if (toBake.length > 0) {
      after(async () => {
        const deadline = Date.now() + BULK_BAKE_BUDGET_MS;
        let baked = 0;
        const bakedIds: string[] = [];
        for (const cardId of toBake) {
          if (Date.now() > deadline) {
            console.warn(
              `[bulk-visibility] bake budget spent after ${baked}/${toBake.length} cards; the rest render live until their next save.`,
            );
            break;
          }
          try {
            await bakeAndPersistCardRender(cardId, user.id);
            baked += 1;
            bakedIds.push(cardId);
          } catch (error) {
            console.error(`[bulk-visibility] deferred bake failed for ${cardId}:`, error);
          }
        }
        if (baked > 0) {
          revalidateCardListSurfaces({ afterBake: true });
          // Each card's own page, built with the live preview while its bake
          // was waiting: by its bake tag — the request expired its path, and
          // Next drops that path here (lib/cache/card-page-embeds.ts).
          expireCardBakes(bakedIds);
        }
      });
    }
  }

  return {
    ok: true,
    count: targetIds.length,
    skippedPreviews: previews.length,
    ...(strongLanguage.length > 0 ? { skippedLanguage: strongLanguage.length } : {}),
    ...(moderationLocked.length > 0 ? { skippedModeration: moderationLocked.length } : {}),
    ...(artless.length > 0 ? { skippedArtless: artless.length } : {}),
    ...(exactCopies.length > 0 ? { skippedExactCopy: exactCopies.length } : {}),
  };
}

export async function deleteCardsAction(
  cardIds: string[],
): Promise<BulkCardsResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sign in to delete cards." };
  }

  const parsed = bulkCardIdsSchema.safeParse(cardIds);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid request.",
    };
  }
  const ids = Array.from(new Set(parsed.data));

  const supabase = await createClient();

  const { data: existing, error: existingError } = await supabase
    .from("cards")
    .select("id, owner_id, slug")
    .in("id", ids);
  if (existingError) {
    return { ok: false, error: existingError.message };
  }
  if (!existing || existing.length !== ids.length) {
    return {
      ok: false,
      error: "Some cards weren't found.",
    };
  }
  if (existing.some((c) => c.owner_id !== user.id)) {
    return {
      ok: false,
      error: "Some cards aren't yours to delete.",
    };
  }

  const { error } = await supabase
    .from("cards")
    .delete()
    .in("id", ids)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  // Remove the deleted cards' baked renders + thumbnails from the public
  // bucket (best-effort).
  await removeRenderObjects(user.id, ids);

  const ownerUsername = await getCurrentUsername();
  await purgeHiddenCards(existing.map((c) => ({ id: c.id, slug: c.slug, ownerUsername })));

  return { ok: true, count: ids.length };
}

/**
 * A share happened (any target in the share dialog). Best-effort tally that
 * feeds the gallery's discover weighting (migration 0086) — never blocks the
 * share UI and never surfaces an error.
 */
export async function recordCardShareAction(cardId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  if (!isUuid(cardId)) return;
  try {
    const supabase = await createClient();
    await supabase.rpc("increment_card_share", { p_card_id: cardId });
  } catch {
    // best-effort
  }
}
