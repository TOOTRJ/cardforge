import type { Metadata } from "next";
import { checkToolAccess } from "@/lib/tools/queries";
import { getMySymbol } from "@/lib/tools/set-symbol/queries";
import Link from "@/components/ui/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { readVerifiedFrameKeys } from "@/lib/cards/frame-reviews";
import { getFrameProfileOverrides } from "@/lib/cards/frame-profile-overrides";
import {
  StartWithHero,
  FORM_SCROLL_TARGET_ID,
} from "@/components/creator/start-with-hero";
import { PageHeader } from "@/components/layout/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Button } from "@/components/ui/button";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient, getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getPipOverrides, getSymbolMeanings, readOwnerSymbolsOf } from "@/lib/pips/queries";
import { symbolCodesNamedBy, withRemixParentSymbols } from "@/lib/symbols/remix";
import { listOwnSymbolChoices } from "@/lib/symbols/queries";
import { getCurrentChallenge } from "@/lib/challenges/queries";
import { getCardById, getFantasyGameSystem } from "@/lib/cards/queries";
import { isModerationLocked, MODERATION_LOCKED_REMIX_MESSAGE } from "@/lib/moderation/lock";
import { getMyDeckCardWithDeck, listMyDecks } from "@/lib/decks/queries";
import { isDesignAiConfigured } from "@/lib/ai/provider";
import { getEntitlements, ownerExportStamp } from "@/lib/billing/entitlements";
import { getDeckAiSeeds } from "@/lib/ai/generation-jobs";
import type { DeckRemixContext } from "@/types/deck";
import type { PrintingPrefill } from "@/lib/tools/bulk-customize/model";
import { getCreatorLabMode } from "@/lib/creator/lab";
import { canUseCreatorLab, resolveCreatorLayout } from "@/lib/creator/lab-shared";
import { FlaskConical, Layers3 } from "lucide-react";
import { isUuid } from "@/lib/ids";
import { deckReturnPath } from "@/lib/decks/return-to";
import { getCardCapacity } from "@/lib/cards/capacity";
import {
  resolveFramePreviewMode,
  withoutPreviewParams,
} from "@/lib/creator/frame-preview";
import { buildFrameWalkthrough } from "@/lib/creator/frame-walkthrough";
import { FramePreviewBanner } from "@/components/creator/frame-preview-banner";
import { FrameListUnavailableNotice } from "@/components/creator/frame-list-unavailable-notice";
import { PageContainer } from "@/components/layout/page-container";

export const metadata: Metadata = {
  title: "Create",
  description:
    "Forge a new custom trading card with a live preview, art upload, and visibility controls.",
};

const CHALLENGE_TAG_PATTERN = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/;

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{
    tag?: string;
    deckCard?: string;
    remix?: string;
    lab?: string;
    // Admin frame preview (TODO Phase 2) — ignored for everyone else.
    previewFrames?: string | string[];
    template?: string;
    color?: string;
    kind?: string;
    seed?: string;
    ref?: string;
    /** The face the walk opens the preview on (TODO 5.0b). */
    face?: string | string[];
    /** Where a deck entry's save returns to (TODO DK5.5). */
    returnTo?: string;
    /** A Set Symbol Studio symbol to start the new card with, and as what. */
    setSymbol?: string;
    use?: string;
    /** One real card to start from (Bulk Customize's one-card door). */
    printing?: string;
    /** …and the caller's collection row it came from. */
    collectionRow?: string;
  }>;
}) {
  const search = await searchParams;
  const {
    tag: tagParam,
    deckCard: deckCardParam,
    remix: remixParam,
    lab: labParam,
  } = search;
  const initialTag =
    tagParam && CHALLENGE_TAG_PATTERN.test(tagParam) ? tagParam : null;
  // Re-checked here in addition to the proxy/(app) layout — defense in depth.
  if (!isSupabaseConfigured()) {
    return <NotConfigured />;
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?redirectTo=/create");
  }

  const [gameSystem, profile, labMode] = await Promise.all([
    getFantasyGameSystem(),
    getCurrentProfile(),
    // The admin's switch for the hidden canvas walkthrough (creator lab).
    getCreatorLabMode(),
  ]);
  // The lab is opt-in twice over: the admin switch must allow this viewer
  // AND the URL must ask for it, so nobody lands on the canvas by surprise.
  const labAllowed = canUseCreatorLab(labMode, Boolean(profile?.is_admin));
  const layout = resolveCreatorLayout(labAllowed, labParam);
  const labToggleHref = (() => {
    const params = new URLSearchParams();
    if (tagParam) params.set("tag", tagParam);
    if (deckCardParam) params.set("deckCard", deckCardParam);
    if (remixParam) params.set("remix", remixParam);
    if (layout === "stepper") params.set("lab", "1");
    const query = params.toString();
    return query ? `/create?${query}` : "/create";
  })();
  const [myDecks, entitlements, exportStamp] = await Promise.all([
    listMyDecks(),
    getEntitlements(),
    // The owner's custom footer mark (paid perk): shown live in the preview
    // so the editor matches their downloads (owner decision 2026-09-17).
    ownerExportStamp(user.id),
  ]);
  // Theme/style each deck was last generated with — the AI dialog imports
  // them when a deck is picked (Pro deck-aware generation).
  const deckSeeds = await getDeckAiSeeds(myDecks.map((deck) => deck.id));

  // /create?deckCard=<deckCardId> — remixing a deck entry into a custom
  // proxy. The query proves the user owns the entry's deck; on save the new
  // card links back to the entry and we return to the deck. Ignored when
  // invalid (someone else's deck, deleted entry, malformed id).
  // /create?setSymbol=<id>&use=icon|watermark — "Use on a card" in Set
  // Symbol Studio (a beta tool): a NEW card starts with the symbol as its
  // set icon (following its rarity) or its watermark. Only the viewer's own
  // symbol, and only while the tool is open to them; anything else is
  // ignored and the creator opens as always.
  const initialSetSymbol = await studioSymbolStart(search.setSymbol, search.use, user.id);

  const deckRemixSource =
    deckCardParam && isUuid(deckCardParam)
      ? await getMyDeckCardWithDeck(deckCardParam)
      : null;
  const deckRemix: DeckRemixContext | null = deckRemixSource
    ? {
        deckCardId: deckRemixSource.entry.id,
        scryfallId: deckRemixSource.entry.scryfall_id,
        deckSlug: deckRemixSource.deck.slug,
        deckTitle: deckRemixSource.deck.title,
        entryName: deckRemixSource.entry.name,
        deckVisibility: deckRemixSource.deck.visibility,
      }
    : null;
  // /create?printing=<scryfallId>[&collectionRow=<id>] — one REAL card
  // customized on its own (Bulk Customize from the Collection page or the
  // tool's search): the creator pre-fills from the printing as a deck
  // entry's Customize does. A collection row is honoured only when it is the
  // caller's and holds that printing (RLS reads the caller's rows alone).
  // Never beside a deck entry or a remix.
  const printingPrefill = deckRemix || remixParam ? null : await printingPrefillFor(search.printing, search.collectionRow);

  // Back to that card on the deck once it is saved (TODO DK5.5): only a
  // page of THAT deck (lib/decks/return-to.ts deckReturnPath).
  const returnTo = deckRemix ? deckReturnPath(search.returnTo, deckRemix.deckSlug) : null;

  // /create?remix=<cardId> — a NEW card prefilled from another card (yours or
  // anyone's public/unlisted one; RLS decides what's readable). The creator
  // opens in remix mode with the structural fields locked; nothing is
  // inserted until Save, when the slug follows the chosen title and
  // parent_card_id links it back. With a deck entry (TODO DK5.5, owner
  // decision D3: editing another creator's card in your deck makes a remix
  // in your account) only the entry's OWN card: the remix takes its place.
  const remixParent =
    remixParam && isUuid(remixParam) && (!deckRemix || deckRemixSource?.entry.card_id === remixParam)
      ? await getCardById(remixParam)
      : null;

  if (!gameSystem) {
    return <SchemaUnseeded />;
  }

  if (remixParam && !remixParent) {
    // A deleted / private / malformed source — say so rather than silently
    // opening a blank creator the user didn't ask for.
    return <RemixSourceMissing />;
  }
  // A card moderation hid (migration 0156) is never remixed (owner decision
  // 2026-10-30); the save refuses it too (createCardAction).
  if (remixParent && isModerationLocked(remixParent)) {
    return <RemixSourceMissing reason={MODERATION_LOCKED_REMIX_MESSAGE} />;
  }

  // Admin frame preview (TODO 2.1): ?previewFrames=all|<list> unions the
  // named combos with the verified set — for admins only, decided from the
  // server-read profile (never the URL). Everyone else, and the guest ISR
  // creator (which never reads searchParams), gets the verified set. AI
  // jobs keep resolving frames from the verified set on the server.
  // A read that fails is SAID (the notice below), never shown as a creator
  // with every frame "Soon" and no reason why.
  const { keys: verifiedFrameKeys, unavailable: frameListUnavailable } = await readVerifiedFrameKeys();
  const framePreview = resolveFramePreviewMode({
    isAdmin: Boolean(profile?.is_admin),
    param: search.previewFrames,
    verifiedKeys: verifiedFrameKeys,
  });
  // "Walk the stepper" (TODO 2.2): a plain create on the stepper, prefilled
  // from the combo's reference printing.
  const walkthrough =
    framePreview && !deckRemix && !remixParent && layout === "stepper"
      ? await buildFrameWalkthrough({
          template: search.template,
          color: search.color,
          kind: search.kind,
          seed: search.seed,
          ref: search.ref,
          face: search.face,
        })
      : null;

  // A remix of another maker's card shows the parent owner's symbols it
  // names — the save copies them into the remixer's set, a code the remixer
  // already has staying theirs (new pips PR 5, lib/symbols/remix.ts).
  const remixParentCodes =
    remixParent && remixParent.owner_id !== user.id ? symbolCodesNamedBy(remixParent) : [];

  // The maker's pips and own symbols, read together: the picture map and the
  // meanings share one custom_symbols read; the choices only while the tool
  // is open to them (new pips PR 4).
  const [ownPipOverrides, ownSymbolMeanings, ownSymbols, parentSymbols] = await Promise.all([
    getPipOverrides(user.id),
    getSymbolMeanings(user.id),
    listOwnSymbolChoices(user.id),
    remixParent && remixParentCodes.length > 0 ? readOwnerSymbolsOf([remixParent.owner_id]) : null,
  ]);
  const { pictures: pipOverrides, meanings: symbolMeanings } = withRemixParentSymbols(
    { pictures: ownPipOverrides, meanings: ownSymbolMeanings },
    remixParent ? parentSymbols?.get(remixParent.owner_id) : null,
    remixParentCodes,
  );

  return (
    // The creator keeps the standard frame until its redesign (TODO WD7,
    // owner decision D8; page-container-structure.test.ts lists it).
    <PageContainer size="standard" className="py-10">
      <PageHeader
        eyebrow={remixParent ? "Remix" : "Creator"}
        title={
          deckRemix && remixParent
            ? `Remix “${remixParent.title}”`
            : deckRemix
              ? `Customize “${deckRemix.entryName}”`
              : remixParent
                ? `Remix “${remixParent.title}”`
                : "Forge a new card"
        }
        description={
          deckRemix && remixParent
            ? `Your take on this card, for “${deckRemix.deckTitle}”. The type, frame and colour stay as they are — change the name, art, text or numbers, then save: your remix takes its place in the deck.`
            : deckRemix
            ? `Your version of the real card, for “${deckRemix.deckTitle}”. Everything is pre-filled — change at least one thing to make it yours, then save to link it into the deck.`
            : remixParent
              ? "Your take on this card. The type, frame and colour stay as they are — change the name, art, text or numbers, then save it as a new card of your own."
              : "Type on the left, watch the card take shape on the right. Save when you like the result."
        }
        actions={
          <>
            {labAllowed ? (
              <Button asChild variant="outline">
                <Link href={labToggleHref} data-testid="creator-lab-toggle">
                  {layout === "canvas" ? (
                    <>
                      <Layers3 className="h-4 w-4" aria-hidden /> Back to the steps
                    </>
                  ) : (
                    <>
                      <FlaskConical className="h-4 w-4" aria-hidden /> Try the canvas creator
                    </>
                  )}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost">
              <Link href="/dashboard">
                <ArrowLeft className="h-4 w-4" aria-hidden /> Dashboard
              </Link>
            </Button>
          </>
        }
      />

      {framePreview ? (
        <div className="mt-8">
          <FramePreviewBanner
            param={framePreview.param}
            unverifiedCount={framePreview.unverifiedKeys.length}
            walkthroughNote={walkthrough?.note ?? null}
            walking={
              walkthrough
                ? { template: walkthrough.template, colorKey: walkthrough.colorKey }
                : null
            }
            exitHref={withoutPreviewParams("/create", search)}
          />
        </div>
      ) : null}

      {frameListUnavailable ? <FrameListUnavailableNotice className="mt-8" /> : null}

      {remixParent || layout === "canvas" || walkthrough ? null : (
        <div className="mt-10">
          <StartWithHero />
        </div>
      )}

      <div id={FORM_SCROLL_TARGET_ID} className="mt-10 scroll-mt-24">
        <CardCreatorForm
          // A different flow = a different form: a deck proxy, a remix or a
          // frame walk-through each mount their own, so an earlier flow's
          // filled-in state never stays behind for the next card.
          key={
            deckRemix?.deckCardId ??
            remixParent?.id ??
            (printingPrefill ? `printing:${printingPrefill.scryfallId}` : null) ??
            (walkthrough ? `walk:${walkthrough.template}/${walkthrough.colorKey}` : "new")
          }
          mode={remixParent ? "remix" : "create"}
          card={remixParent}
          userId={user.id}
          // A plain new card puts back one a guest built before signing in
          // (TODO HM3) — never a deck proxy, a remix or a frame preview.
          guestDraft={!deckRemix && !printingPrefill && !remixParent && !framePreview && !initialSetSymbol ? "restore" : null}
          ownerUsername={profile?.username ?? null}
          gameSystems={[gameSystem]}
          myDecks={myDecks.map((deck) => ({
            id: deck.id,
            title: deck.title,
            format: deck.format,
            slug: deck.slug,
            visibility: deck.visibility,
            theme: deckSeeds.get(deck.id)?.theme ?? null,
            style: deckSeeds.get(deck.id)?.style ?? null,
          }))}
          canDesignForDeck={entitlements.effectiveTier === "pro"}
          deckRemix={deckRemix}
          printingPrefill={printingPrefill}
          returnTo={returnTo}
          aiConfigured={isDesignAiConfigured()}
          pipOverrides={pipOverrides}
          symbolMeanings={symbolMeanings}
          ownSymbols={ownSymbols}
          verifiedFrameKeys={framePreview?.pickableKeys ?? verifiedFrameKeys}
          framePreview={
            framePreview
              ? {
                  param: framePreview.param,
                  publishedKeys: framePreview.publishedKeys,
                  walkthrough,
                }
              : null
          }
          profileOverrides={await getFrameProfileOverrides()}
          initialTag={initialTag}
          initialSetSymbol={deckRemix || remixParent || framePreview ? null : initialSetSymbol}
          activeChallenge={await getCurrentChallenge()}
          capacity={await getCardCapacity()}
          defaultArtistCredit={profile?.display_name || profile?.username || ""}
          layout={layout}
          isPaid={entitlements.removeWatermark}
          defaultFooterText={exportStamp.footerText}
        />
      </div>
    </PageContainer>
  );
}

async function studioSymbolStart(
  id: string | undefined,
  use: string | undefined,
  userId: string,
): Promise<{ setIconUrl: string | null; watermarkUrl: string | null } | null> {
  if (!id || !isUuid(id)) return null;
  const access = await checkToolAccess("set-symbol-studio");
  if (!access) return null;
  const symbol = await getMySymbol(userId, id);
  if (!symbol) return null;
  return use === "watermark"
    ? { setIconUrl: null, watermarkUrl: symbol.files.watermark }
    : { setIconUrl: symbol.files.auto, watermarkUrl: null };
}

function RemixSourceMissing({ reason }: { reason?: string } = {}) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <SurfaceCard className="flex flex-col gap-3 p-8 text-center">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
          That card can&apos;t be remixed
        </h1>
        <p className="text-sm leading-6 text-muted">
          {reason ?? "It may have been deleted or made private by its owner."}
        </p>
        <div className="mt-2 flex justify-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/gallery">Browse the gallery</Link>
          </Button>
          <Button asChild>
            <Link href="/create">Forge a new card</Link>
          </Button>
        </div>
      </SurfaceCard>
    </div>
  );
}

function NotConfigured() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <SurfaceCard className="flex flex-col gap-3 p-8 text-center">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
          Supabase isn&apos;t configured
        </h1>
        <p className="text-sm leading-6 text-muted">
          Set <code className="font-mono text-foreground">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
          and{" "}
          <code className="font-mono text-foreground">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>{" "}
          in your environment to enable the creator.
        </p>
      </SurfaceCard>
    </div>
  );
}

function SchemaUnseeded() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <SurfaceCard className="flex flex-col gap-3 p-8 text-center">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
          No game system seeded yet
        </h1>
        <p className="text-sm leading-6 text-muted">
          The <code className="font-mono text-foreground">fantasy</code> game system
          row is missing. Apply{" "}
          <code className="font-mono text-foreground">
            supabase/migrations/0003_card_data_model.sql
          </code>{" "}
          to seed it.
        </p>
      </SurfaceCard>
    </div>
  );
}

const PRINTING_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The one real card a `?printing=` asks to start from, or null. */
async function printingPrefillFor(
  printing: string | undefined,
  collectionRow: string | undefined,
): Promise<PrintingPrefill | null> {
  if (!printing || !PRINTING_ID_RE.test(printing)) return null;
  const scryfallId = printing.toLowerCase();
  if (!collectionRow || !isUuid(collectionRow)) return { scryfallId, name: "this card", collectionRowId: null };
  const supabase = await createClient();
  const { data } = await supabase
    .from("collection_cards")
    .select("id, name, scryfall_id")
    .eq("id", collectionRow)
    .maybeSingle();
  if (!data || data.scryfall_id.toLowerCase() !== scryfallId) {
    return { scryfallId, name: "this card", collectionRowId: null };
  }
  return { scryfallId, name: data.name, collectionRowId: data.id };
}
