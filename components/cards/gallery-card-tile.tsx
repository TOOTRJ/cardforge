import Link from "@/components/ui/link";
import { Repeat2, Sparkles } from "lucide-react";
import { InDecksCount } from "@/components/cards/in-decks-count";
import { CardTile } from "@/components/cards/card-tile";
import { QuickLikeButton } from "@/components/cards/quick-like-button";
import { buildCardPath } from "@/lib/cards/utils";
import type { CardWithStats } from "@/lib/cards/queries";
import { cardToPreviewData } from "@/lib/cards/preview-data";
import { cardTypeHasRarity } from "@/lib/cards/emblem";

// Public card thumbnail + owner/like footer. Shared by the gallery grid and the
// following feed so they stay visually identical.
export function GalleryCardTile({
  card,
  isAuthed,
  sizes,
}: {
  card: CardWithStats;
  isAuthed: boolean;
  /** The grid's `sizes` (components/cards/card-grid.tsx) — a container-query
   *  grid passes its frame's list; else the thumbnail's generous default. */
  sizes?: string;
}) {
  const ownerLabel =
    card.owner?.username ?? card.owner?.display_name ?? "Anonymous forger";

  // Remix indicator: a corner badge linking to the original this was made from
  // — another PipGlyph card (parent_card_id) or a real card on Scryfall. Opens
  // in a new tab. Rendered as an absolute sibling (not nested in the tile Link)
  // to keep the HTML valid. The /go redirect resolves the id → canonical URL.
  const RemixIcon = card.parent_card_id ? Repeat2 : Sparkles;
  const remixHref = card.parent_card_id
    ? `/go/card/${card.parent_card_id}`
    : card.source_scryfall_id
      ? `/go/scryfall/${card.source_scryfall_id}`
      : null;
  const remixLabel = card.parent_card_id
    ? "Remixed from another card — view the original"
    : "Based on a real card — view on Scryfall";

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        {/* CardTile nests the link and the picture (a two-faced tile's
            "2 faces" button is the link's sibling, never inside it). */}
        <CardTile
          viewTransitionName={`card-${card.id}`}
          body={(slot) => (
            <Link href={buildCardPath(card)} prefetch="tile" aria-label={`Open ${card.title}`} {...slot} />
          )}
          thumbnail={{
            renderedImageUrl: card.rendered_image_url,
            renderedThumbUrl: card.rendered_thumb_url,
            renderedBackThumbUrl: card.rendered_back_thumb_url,
            title: card.title,
            // An emblem names no rarity (CR 114, TODO 6.23).
            alt: `${card.title} — custom MTG-style ${card.card_type ?? "card"}${card.rarity && cardTypeHasRarity(card.card_type) ? `, ${card.rarity} rarity` : ""}`,
            previewData: cardToPreviewData(card, null),
            sizes,
          }}
        />
        {remixHref ? (
          <a
            href={remixHref}
            target="_blank"
            // The Scryfall hop leaves the site (robots.txt keeps crawlers off
            // it too); the parent-card hop is one of our own pages.
            rel={card.parent_card_id ? "noopener noreferrer" : "nofollow noopener noreferrer"}
            aria-label={remixLabel}
            title={remixLabel}
            className="absolute right-2 top-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/60 bg-background/85 text-muted shadow-sm backdrop-blur-sm transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
          >
            <RemixIcon className="h-3.5 w-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        {card.owner?.username ? (
          <Link
            href={`/profile/${card.owner.username}`}
            className="min-w-0 truncate font-mono text-muted transition-colors hover:text-foreground"
          >
            @{card.owner.username}
          </Link>
        ) : (
          <span className="min-w-0 truncate text-muted">{ownerLabel}</span>
        )}
        <div className="flex shrink-0 items-center gap-2.5">
          {/* "In N decks" (TODO DK8.4): text in the footer, outside the
              CardTile link. */}
          <InDecksCount count={card.public_deck_count} />
          <QuickLikeButton
            kind="card"
            cardId={card.id}
            cardSlug={card.slug}
            ownerUsername={card.owner?.username ?? null}
            initialLiked={card.liked_by_viewer}
            initialCount={card.likes_count}
            requiresSignIn={!isAuthed}
            redirectAfterLogin={buildCardPath(card)}
          />
        </div>
      </div>
    </div>
  );
}
