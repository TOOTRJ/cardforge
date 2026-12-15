"use client";

import { useRef, type KeyboardEvent, type MouseEvent } from "react";
import { ownerVisibilityLabel } from "@/lib/moderation/lock";
import Link, { useLinkIntent } from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Check, Eye, Pencil } from "lucide-react";
import { CardTile } from "@/components/cards/card-tile";
import { RenderUpdateBadge } from "@/components/cards/render-update";
import { cardToPreviewData } from "@/lib/cards/preview-data";
import { hasNewerLook } from "@/lib/cards/layout-version";
import { myCardViewHref } from "@/lib/cards/utils";
import type { FrameProfileOverridesMap } from "@/lib/cards/profile-override";
import {
  FramePreviewCardBadge,
  isFramePreviewCard,
} from "@/components/creator/frame-preview-card-badge";
import { Button } from "@/components/ui/button";
import { DeckChipButton } from "@/components/decks/deck-chip-button";
import { cn } from "@/lib/utils";
import type { listMyCards } from "@/lib/cards/queries";

// ---------------------------------------------------------------------------
// DashboardCardTile — one tile on the dashboard grid that participates in
// bulk selection. Behavior:
//   - Normal mode:
//       - Hovering (or focusing) the tile reveals Edit / View buttons — the
//         user picks the action instead of guessing what a click does
//       - Plain click on the card body → View (the card's page; matches what
//         touch users get, where there's no hover to reveal the buttons)
//       - Cmd / Ctrl + click → toggles selection without clearing others
//       - Shift + click → range-selects from the last-clicked card to this one
//       - The corner checkbox appears on hover / focus and toggles selection
//   - Select mode (toggled by the section's "Select" button):
//       - Plain click anywhere on the card toggles its checkmark (no navigate)
//       - Checkboxes are always visible, matching the Google Photos / iOS
//         Photos multi-select pattern
// ---------------------------------------------------------------------------

export type DashboardCard = Awaited<ReturnType<typeof listMyCards>>[number];

type Props = {
  profileOverrides?: FrameProfileOverridesMap | null;
  card: DashboardCard;
  /** The viewer's handle, for a link straight to the card's page. Absent =
   *  the id redirect (/go/card), one more request and function run. */
  ownerUsername?: string | null;
  isSelected: boolean;
  /** When true, a plain click toggles selection instead of navigating, and
   *  the checkbox is always visible. */
  selectMode: boolean;
  /** A card can appear in more than one section (e.g. a public card is also
   *  a "recent" card). `viewTransitionName` must be unique in the document,
   *  so only the first-rendered instance owns the shared-element transition;
   *  duplicates would abort the transition and spam the console. */
  enableViewTransition?: boolean;
  /** "compact" is the small-tile My Cards view: the hover actions stack and
   *  the footer drops its select hint so nothing overflows a narrow tile. */
  density?: "regular" | "compact";
  /** The grid's `sizes` (components/cards/card-grid.tsx: the dashboard's
   *  lists); else the thumbnail's generous default. */
  sizes?: string;
  /** Extra line under the tile (e.g. the "Remixed from …" credit). */
  caption?: React.ReactNode;
  /** The card's decks (TODO DK9.2): "In N decks" / "Add to deck", opening
   *  the picker. Absent = not offered (an admin's frame preview). */
  decks?: { count: number | null; onOpen: () => void };
  /** Called for Cmd/Ctrl/Shift-modifier clicks (and plain clicks in select
   *  mode) on the card body, plus any click on the corner checkbox. */
  onToggle: (
    cardId: string,
    modifiers: { meta: boolean; shift: boolean },
  ) => void;
};

export function DashboardCardTile({
  card,
  ownerUsername = null,
  profileOverrides = null,
  isSelected,
  selectMode,
  enableViewTransition = true,
  density = "regular",
  caption,
  sizes,
  decks,
  onToggle,
}: Props) {
  const compact = density === "compact";
  const router = useRouter();
  const editHref = `/card/${card.slug}/edit`;
  const previewData = cardToPreviewData(card, profileOverrides);
  // Owner-facing "newer look available": a published card whose stored
  // image predates the current renderer for its frame. Private cards never
  // carry a stored render, so there is nothing to update there.
  const needsRenderUpdate = hasNewerLook(card);
  const viewHref = myCardViewHref(card, ownerUsername);

  const handleBodyClick = (event: MouseEvent | KeyboardEvent) => {
    if (
      selectMode ||
      ("metaKey" in event && (event.metaKey || event.ctrlKey || event.shiftKey))
    ) {
      event.preventDefault();
      onToggle(card.id, {
        meta: "metaKey" in event && (event.metaKey || event.ctrlKey),
        shift: "shiftKey" in event && event.shiftKey,
      });
      return;
    }
    // Plain activation outside select mode → View. Touch users have no
    // hover, so the body itself must stay a useful target.
    router.push(viewHref);
  };

  // The body is no <Link>, so it loads the card's page by itself, on a link's
  // own signals (components/ui/link.tsx) — once, not on every mouse move.
  const prefetched = useRef<string | null>(null);
  const viewIntent = useLinkIntent(() => {
    if (selectMode || prefetched.current === viewHref) return;
    prefetched.current = viewHref;
    router.prefetch(viewHref);
  });

  return (
    <div className="group/tile flex flex-col gap-2">
      <div
        className={cn(
          // The selection ring sits on the outer rectangle so the
          // CardHoverEffect tilt still works without distorting it. The
          // ring transitions in/out on selection-state changes. This box,
          // the focus target and the scrim below are all exactly the 5:7
          // tile, so they take the card's own corner and stay concentric.
          "relative card-corners transition-[box-shadow] duration-150",
          isSelected
            ? "ring-2 ring-primary-bright ring-offset-2 ring-offset-background"
            : "",
        )}
      >
        {/* The body is a role="button" (it opens OR selects), nested with
            the picture by CardTile: a two-faced tile's "2 faces" button is
            its sibling, never inside it. */}
        <CardTile
          className="group cursor-pointer"
          viewTransitionName={enableViewTransition ? `card-${card.id}` : undefined}
          body={(slot) => (
            <div
              role="button"
              tabIndex={0}
              aria-label={
                selectMode
                  ? isSelected
                    ? `Deselect ${card.title}`
                    : `Select ${card.title}`
                  : `View ${card.title}`
              }
              onClick={handleBodyClick}
              {...viewIntent}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  handleBodyClick(event);
                }
              }}
              {...slot}
            />
          )}
          thumbnail={{
            renderedImageUrl: card.rendered_image_url,
            renderedThumbUrl: card.rendered_thumb_url,
            renderedBackThumbUrl: card.rendered_back_thumb_url,
            title: card.title,
            previewData,
            sizes,
          }}
        />

        {/* Hover action buttons — the user picks Edit or View explicitly.
            Hidden (and click-transparent) at rest; revealed on tile hover or
            keyboard focus. z-30 sits above CardHoverEffect's glare (z-20);
            suppressed entirely in select mode where clicks mean "toggle". */}
        {!selectMode ? (
          <div
            className={cn(
              // The overlay itself never intercepts the pointer — hit
              // testing passes through to CardHoverEffect so the gallery
              // tilt + glare keep tracking while the buttons are up. The
              // scrim fades the card so the actions stand out; only the
              // buttons themselves become clickable, and only once
              // revealed (invisible links must not swallow clicks).
              "pointer-events-none absolute inset-0 z-30 flex items-center justify-center gap-2 card-corners",
              compact && "flex-col",
              "bg-background/55",
              "opacity-0 transition-opacity duration-150",
              "group-hover/tile:opacity-100 group-focus-within/tile:opacity-100",
            )}
          >
            <Button
              asChild
              size="sm"
              className="pointer-events-none shadow-lg group-hover/tile:pointer-events-auto group-focus-within/tile:pointer-events-auto"
            >
              <Link href={editHref} aria-label={`Edit ${card.title}`}>
                <Pencil className="h-3.5 w-3.5" aria-hidden />
                Edit
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              variant="secondary"
              className="pointer-events-none shadow-lg group-hover/tile:pointer-events-auto group-focus-within/tile:pointer-events-auto"
            >
              {/* "tile": on a phone this button never shows, and what it
                  loads is what a tap on the body opens. */}
              <Link href={viewHref} prefetch="tile" aria-label={`View ${card.title}`}>
                <Eye className="h-3.5 w-3.5" aria-hidden />
                View
              </Link>
            </Button>
          </div>
        ) : null}

        {/* Newer-look badge (top-left, z-40 like the checkbox). Only in
            normal mode — select mode means every click is a toggle. */}
        {needsRenderUpdate && !selectMode ? (
          <RenderUpdateBadge
            card={{
              id: card.id,
              title: card.title,
              renderedImageUrl: card.rendered_image_url,
              previewData,
            }}
          />
        ) : null}

        {/* Corner checkbox. z-40 keeps it above the action-button overlay
            (z-30) and CardHoverEffect's glare (z-20). */}
        <button
          type="button"
          onClick={(event) => {
            // Independent of modifiers — checkbox is always a single-toggle.
            event.stopPropagation();
            onToggle(card.id, {
              meta: event.metaKey || event.ctrlKey,
              shift: event.shiftKey,
            });
          }}
          aria-pressed={isSelected}
          aria-label={isSelected ? `Deselect ${card.title}` : `Select ${card.title}`}
          className={cn(
            "absolute right-3 top-3 z-40 flex h-7 w-7 items-center justify-center rounded-md border shadow-md transition-all",
            "focus-visible:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary-bright/60",
            // Always visible when selected or in select mode; otherwise it
            // reveals on hover/focus so the grid stays clean at rest.
            isSelected || selectMode
              ? "opacity-100"
              : "opacity-0 group-hover/tile:opacity-100",
            isSelected
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/80 bg-background/80 text-transparent hover:border-border-strong hover:text-foreground",
          )}
        >
          <Check className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {ownerVisibilityLabel(card)}
          {isFramePreviewCard(card) ? <FramePreviewCardBadge /> : null}
        </span>
        {/* The card's decks, outside the picture's control. Select mode's
            footer is the selection's own. */}
        {decks && !selectMode ? (
          <DeckChipButton count={decks.count} title={card.title} onClick={decks.onOpen} />
        ) : (
          <span
            className={cn(
              "transition-opacity",
              selectMode
                ? isSelected
                  ? "text-primary-bright opacity-100"
                  : "opacity-100"
                : "opacity-0",
            )}
          >
            {selectMode
              ? isSelected
                ? "Selected"
                : compact
                  ? null
                  : "Click to select"
              : null}
          </span>
        )}
      </div>
      {caption}
    </div>
  );
}

