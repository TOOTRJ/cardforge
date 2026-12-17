import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { readVerifiedFrameKeys } from "@/lib/cards/frame-reviews";
import { getFrameProfileOverrides } from "@/lib/cards/frame-profile-overrides";
import { DownloadModal } from "@/components/cards/download-modal";
import { frameTemplateOf } from "@/lib/cards/print-export";
import { rowHasBakedBack } from "@/lib/cards/faces";
import { RenderUpdateNotice } from "@/components/cards/render-update";
import { cardToPreviewData } from "@/lib/cards/preview-data";
import { downloadDiffersFromGallery, hasNewerLook } from "@/lib/cards/layout-version";
import { PageHeader } from "@/components/layout/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getPipOverrides, getSymbolMeanings } from "@/lib/pips/queries";
import { listOwnSymbolChoices } from "@/lib/symbols/queries";
import { getCurrentChallenge } from "@/lib/challenges/queries";
import { getEntitlements, ownerExportStamp } from "@/lib/billing/entitlements";
import { getFantasyGameSystem, getMyCardBySlug } from "@/lib/cards/queries";
import { buildCardPath } from "@/lib/cards/utils";
import { isDesignAiConfigured } from "@/lib/ai/provider";
import { getDeckAiSeeds } from "@/lib/ai/generation-jobs";
import { listMyDecks } from "@/lib/decks/queries";
import {
  resolveFramePreviewMode,
  withoutPreviewParams,
} from "@/lib/creator/frame-preview";
import { FramePreviewBanner } from "@/components/creator/frame-preview-banner";
import { FrameListUnavailableNotice } from "@/components/creator/frame-list-unavailable-notice";
import { ownDeckReturnPath } from "@/lib/decks/return-to";
import { PageContainer } from "@/components/layout/page-container";

// File-system param name is `username` because the sibling
// `(marketing)/card/[username]/[slug]` route uses the same first
// segment — Next.js requires consistent dynamic-segment names across
// the route tree at the same depth. The value at the URL position is
// still a card slug (the owner's own card), so we destructure as
// `slug` for clarity downstream.
type EditCardPageProps = {
  params: Promise<{ username: string }>;
  // Admin frame preview (TODO 2.1) — ignored for everyone else. `step` is
  // the creator's own (read client-side); it is listed so the banner's
  // "Exit preview" link keeps it.
  // `returnTo`: opened from a deck page's Edit (TODO DK5.5) — a save goes
  // back to that card on the deck (lib/decks/return-to.ts deckReturnPath).
  searchParams?: Promise<{ previewFrames?: string | string[]; step?: string; returnTo?: string }>;
};

export async function generateMetadata({
  params,
}: EditCardPageProps): Promise<Metadata> {
  const { username: slug } = await params;
  return {
    title: `Edit ${slug.replace(/-/g, " ")}`,
    description: "Edit your custom card.",
  };
}

export default async function EditCardPage({
  params,
  searchParams,
}: EditCardPageProps) {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
        <SurfaceCard className="flex flex-col gap-3 p-8 text-center">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            Supabase isn&apos;t configured
          </h1>
          <p className="text-sm leading-6 text-muted">
            Set the Supabase env vars to enable editing.
          </p>
        </SurfaceCard>
      </div>
    );
  }

  const { username: slug } = await params;
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?redirectTo=${encodeURIComponent(`/card/${slug}/edit`)}`);
  }

  const card = await getMyCardBySlug(slug);
  if (!card) {
    // The card doesn't exist OR isn't owned by the current user. RLS prevents
    // us from disclosing which one — both surface as a 404.
    notFound();
  }

  const [gameSystem, profile, entitlements, myDecks, exportStamp] =
    await Promise.all([
      getFantasyGameSystem(),
      getCurrentProfile(),
      getEntitlements(),
      // The AI dialog's "For a deck" picker (Pro deck-aware generation).
      listMyDecks(),
      // The owner's custom footer mark (paid perk) — live in the preview so
      // the editor matches their downloads.
      ownerExportStamp(user.id),
    ]);
  const deckSeeds = await getDeckAiSeeds(myDecks.map((deck) => deck.id));
  const ownerUsername = profile?.username ?? null;
  const publicPath = buildCardPath({
    slug: card.slug,
    owner: { username: ownerUsername },
  });

  // Admin frame preview (TODO 2.1): the same union as /create, for admins
  // only (server-read profile). A card saved as a frame preview (2.3) shows
  // the banner even without the parameter — it stays private whatever the
  // Publish step says (the actions and a CHECK constraint enforce it).
  const isAdmin = Boolean(profile?.is_admin);
  const search = (await searchParams) ?? {};
  // A read that fails is SAID (the notice below), never shown as an editor
  // with every frame "Soon" and no reason why.
  const { keys: verifiedFrameKeys, unavailable: frameListUnavailable } = await readVerifiedFrameKeys();
  const framePreview = resolveFramePreviewMode({
    isAdmin,
    param: search.previewFrames,
    verifiedKeys: verifiedFrameKeys,
  });
  const previewCard = card.frame_preview === true;

  // The maker's pips and own symbols, read together: the picture map and the
  // meanings share one custom_symbols read; the choices only while the tool
  // is open to them (new pips PR 4).
  const [pipOverrides, symbolMeanings, ownSymbols] = await Promise.all([
    getPipOverrides(user.id),
    getSymbolMeanings(user.id),
    listOwnSymbolChoices(user.id),
  ]);

  return (
    // The creator keeps the standard frame until its redesign (TODO WD7,
    // owner decision D8; page-container-structure.test.ts lists it).
    <PageContainer size="standard" className="py-10">
      <PageHeader
        eyebrow="Editing"
        title={card.title}
        actions={
          <>
            <Badge
              variant={card.visibility === "public" ? "primary" : "outline"}
            >
              {card.visibility === "public"
                ? "Public"
                : card.visibility === "unlisted"
                  ? "Unlisted"
                  : "Private"}
            </Badge>
            <DownloadModal
              cardId={card.id}
              cardSlug={card.slug}
              isPaid={entitlements.isPaid}
              canBatch={entitlements.allowBatchExport}
              downloadDiffersFromGallery={downloadDiffersFromGallery(card, entitlements.isPaid)}
              frameTemplate={frameTemplateOf(card.frame_style)}
              // A double-faced card's Face switch (TODO 5.3 / 5.3c) — the
              // same `rowHasBakedBack` the public card page reads, so the
              // owner's own editor offers Both faces / Front / Back too.
              hasBackFace={rowHasBakedBack({ frame_style: card.frame_style, back_face: card.back_face ?? null })}
            />
            <Button asChild variant="ghost">
              <Link href={publicPath}>
                <ArrowLeft className="h-4 w-4" aria-hidden /> View public page
              </Link>
            </Button>
          </>
        }
      />

      {hasNewerLook(card) ? (
        <div className="mt-8">
          <RenderUpdateNotice
            card={{
              id: card.id,
              title: card.title,
              renderedImageUrl: card.rendered_image_url,
              previewData: cardToPreviewData(card, await getFrameProfileOverrides()),
            }}
          />
        </div>
      ) : null}

      {isAdmin && (framePreview || previewCard) ? (
        <div className="mt-8">
          <FramePreviewBanner
            param={framePreview?.param ?? null}
            unverifiedCount={framePreview?.unverifiedKeys.length ?? 0}
            previewCard={previewCard}
            editing
            exitHref={withoutPreviewParams(`/card/${card.slug}/edit`, search)}
          />
        </div>
      ) : null}

      {frameListUnavailable ? <FrameListUnavailableNotice className="mt-8" editing /> : null}

      <div className="mt-10">
        <CardCreatorForm
          mode="edit"
          // Back to the deck it was opened from — one of the user's own decks
          // only (TODO DK5.5).
          returnTo={ownDeckReturnPath(search.returnTo, myDecks.map((deck) => deck.slug))}
          userId={user.id}
          ownerUsername={ownerUsername}
          gameSystems={gameSystem ? [gameSystem] : []}
          card={card}
          aiDecks={myDecks.map((deck) => ({
            id: deck.id,
            title: deck.title,
            format: deck.format,
            slug: deck.slug,
            theme: deckSeeds.get(deck.id)?.theme ?? null,
            style: deckSeeds.get(deck.id)?.style ?? null,
          }))}
          canDesignForDeck={entitlements.effectiveTier === "pro"}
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
                  walkthrough: null,
                }
              : null
          }
          profileOverrides={await getFrameProfileOverrides()}
          activeChallenge={await getCurrentChallenge()}
          isPaid={entitlements.removeWatermark}
          defaultFooterText={exportStamp.footerText}
        />
      </div>
    </PageContainer>
  );
}
