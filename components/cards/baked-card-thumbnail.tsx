import Image from "next/image";
import { cn } from "@/lib/utils";
import { CardPreview, type CardPreviewData } from "@/components/cards/card-preview";
import { BakedCardFlip } from "@/components/cards/baked-card-flip";
import { UprightCard, uprightSizes } from "@/components/cards/upright-card";
import { EagerImage } from "@/components/ui/eager-image";
import { WINDOW_GRID_SIZES } from "@/components/cards/card-grid";
import { isLandscapeFrame } from "@/lib/cards/card-orientation";
import { isStoredRenderUrl, toRenderCdnUrl } from "@/lib/cards/render-cdn";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { resolveCardBorder } from "@/lib/cards/card-border";
import { tileBackThumbOf } from "@/lib/cards/tile-faces";

// ---------------------------------------------------------------------------
// BakedCardThumbnail — the canonical way to render a *saved* card in any
// gallery-style list (gallery, profile, set, dashboard, booster).
//
// When the card has a baked render, we show it: the 600 px WebP thumbnail
// the bake writes beside the HD PNG (cards.rendered_thumb_url,
// lib/cards/render-thumb.ts) as a plain lazy <img> — ~40 KB, no optimizer
// hop — or, for cards baked before thumbnails existed, the HD PNG through
// next/image. The card's layout is frozen at save time and looks identical
// to every other card on the page, regardless of how long its rules text
// is.
//
// When the URL is missing (the card was saved before the bake-on-save
// path existed, or the bake transiently failed), we fall back to the live
// React preview. The next time the card is saved, the PNG will be baked
// and this fallback won't fire again.
//
// Only a bake in OUR card-renders bucket is drawn (isStoredRenderUrl,
// lib/cards/render-cdn.ts). Since migration 0126 only the service role can
// set these columns, but a row written before it — when an owner could PATCH
// their card through PostgREST — might point anywhere: an outside host (a
// viewer-IP tracking pixel, an unmoderated picture) or a raw upload in
// card-art (no watermark). Such a URL is treated as no render at all (the
// live preview), and a thumb that isn't ours is skipped for the PNG.
//
// Landscape frames (Battle, Split) are 7:5. Every gallery grid is a uniform
// 5:7 tile, so a TILE surface (`upright`: CardTile always, the deck fans,
// the sample hand, My Cards' list picture — owner 2026-11-30) draws the card
// UPRIGHT, turned 90° anticlockwise as print turns it, filling the tile
// (components/cards/upright-card.tsx). Without `upright` — the admin queue
// — it is letterboxed: centred in the portrait tile with breathing room
// above/below, whole and sideways, never cropped (object-cover would zoom
// into the middle of a Siege).
//
// Corners (TODO 3.26): the card is clipped at the ONE card corner — by the
// tile itself for a portrait card (`.card-corners` on the 5:7 box), by a
// centred 7:5 inner box for a landscape one (`.card-corners-landscape`,
// turned or not), so the battle's own corners round rather than the empty
// letterbox (and a pre-v31 square bake rounds too). An upright tile sits on
// the card's own colour as well: the turned box meets the tile's 1 px border
// a hair inside it, and that sliver must never be the page colour. The image
// sits on the card's #101015 (the live preview's root colour), never on the
// page colour: a v31 bake has
// transparent rounded corners, and the tile's clip inside its 1 px border is
// a hair tighter than the image's own arc — over bg-background that sliver
// showed as a pale rim on every dark-bordered card in LIGHT theme. A
// WHITE-bordered card (TODO 4.30, frame_style.border on a frame that draws
// it) sits on its own white instead: on #101015 the same sliver was a grey
// arc round each corner of a white card. A GOLD-bordered one (TODO 4.69) on
// its own gold, for the same reason.
//
// A DOUBLE-FACED card (TODO 5.3 + 5.15, owner decisions 2026-10-12): with
// the back face's thumbnail too (cards.rendered_back_thumb_url — the bake's
// second WebP, written only for a card with a back BODY), the tile shows the
// front with a labelled "2 faces" button in its bottom-left corner that
// turns it over in place, and — with a real hovering pointer, motion allowed
// — it also turns when the pointer rests on it
// (components/cards/baked-card-flip.tsx). Which cards: ONE answer,
// lib/cards/tile-faces.ts (only a portrait pair, only our own bakes). The
// button is a CONTROL, so it may never sit inside the tile's link or
// role="button" (TODO 5.17): it is drawn only with `backFaceButton`, which
// components/cards/card-tile.tsx alone sets — it puts the tile's link UNDER
// the picture instead of around it, for every gallery-style surface. Without
// it the tile is the front alone. A tile
// without a back thumb is exactly what it was — an older two-faced card with
// no back picture shows nothing, and neither does the live fallback below
// (a card whose pointers an edit has just cleared: no back picture yet).
//
// The editor still uses <CardPreview> directly — that's where the live
// preview matters and where the bake-from-form-state would be a chicken-
// and-egg problem.
// ---------------------------------------------------------------------------

export type BakedCardThumbnailProps = {
  /** Public URL of the baked PNG (cards.rendered_image_url). */
  renderedImageUrl: string | null | undefined;
  /** Public URL of the tile-sized WebP (cards.rendered_thumb_url). Preferred
   *  over the PNG whenever present. */
  renderedThumbUrl?: string | null;
  /** The BACK face's tile-sized WebP (cards.rendered_back_thumb_url, TODO
   *  5.3): with it, the tile gets its "2 faces" button and hover-turn
   *  (TODO 5.15). */
  renderedBackThumbUrl?: string | null;
  /** Draw the "2 faces" button of a tile with a back picture. True ONLY
   *  where this thumbnail is not inside a link or a button — `CardTile`
   *  sets it (the tile's link lies under the picture there). Left out, a
   *  two-faced tile is the front alone: its button would be a control
   *  nested in the caller's control. */
  backFaceButton?: boolean;
  /** Draw a LANDSCAPE card (split, battle) UPRIGHT — turned 90°
   *  anticlockwise, as print turns it — filling the 5:7 tile (owner
   *  2026-11-30): every tile surface sets it (CardTile always), so a grid
   *  reads as one shape. Left out, the card is shown sideways and whole,
   *  letterboxed in the tile. A display choice only: the same stored thumb,
   *  the same alt text, never viewer-dependent. No effect on a portrait
   *  card. */
  upright?: boolean;
  /** Card title — used as the <img>'s accessible label. */
  title: string | null | undefined;
  /** Image alt override — defaults to the card title. */
  alt?: string;
  /** Same field set passed to <CardPreview> for the fallback render. */
  previewData: CardPreviewData;
  className?: string;
  /** Forwarded to <Image>; lets the browser ship the right sized image. */
  sizes?: string;
  /**
   * When true, render at higher priority (eager + fetchpriority high).
   * Use for the very first row of thumbnails above the fold.
   */
  priority?: boolean;
};

// Only the PNG fallback reads `sizes` — a stored thumb is the 600 px WebP
// itself. The default is the generous window-grid answer; a container-query
// grid passes the list of its own frame (components/cards/card-grid.tsx).
const DEFAULT_SIZES = WINDOW_GRID_SIZES;

export function BakedCardThumbnail({
  renderedImageUrl,
  renderedThumbUrl = null,
  renderedBackThumbUrl = null,
  backFaceButton = false,
  upright = false,
  title,
  alt,
  previewData,
  className,
  sizes = DEFAULT_SIZES,
  priority = false,
}: BakedCardThumbnailProps) {
  const isLandscape = isLandscapeFrame(previewData.frameStyle);
  // A landscape card on a tile surface: turned upright, filling the tile.
  const turned = upright && isLandscape;
  const pngUrl = isStoredRenderUrl(renderedImageUrl) ? renderedImageUrl : null;
  const thumbUrl = pngUrl && isStoredRenderUrl(renderedThumbUrl) ? renderedThumbUrl : null;
  // The back's thumb — only beside a front thumb, only portrait, only ours.
  const backThumbUrl = tileBackThumbOf({
    rendered_image_url: renderedImageUrl,
    rendered_thumb_url: renderedThumbUrl,
    rendered_back_thumb_url: renderedBackThumbUrl,
    frame_style: previewData.frameStyle,
  });

  if (!pngUrl) {
    // Live-preview fallback. Portrait cards fill the cell; landscape (Battle,
    // Split) cards are turned upright in it on a tile surface, else centred
    // in a portrait tile so they don't break the grid.
    if (turned) {
      return (
        <div
          className={cn(
            "relative aspect-[5/7] w-full overflow-hidden card-corners bg-[#101015] shadow-[0_18px_60px_-30px_rgba(0,0,0,0.85)]",
            className,
          )}
        >
          <UprightCard>
            {/* The tile carries the shadow: the preview's own shadow and
                hover lift would point sideways once turned. */}
            <CardPreview {...previewData} className="shadow-none hover:translate-y-0 hover:shadow-none" />
          </UprightCard>
        </div>
      );
    }
    if (isLandscape) {
      return (
        <div
          className={cn(
            "flex aspect-[5/7] w-full items-center overflow-hidden card-corners",
            className,
          )}
        >
          <CardPreview {...previewData} />
        </div>
      );
    }
    return <CardPreview {...previewData} className={className} />;
  }

  const label = alt ?? (title?.trim() || "Card");
  // The backdrop behind the bake: the card's own border colour — #101015, or
  // the printed white / gold of a coloured border (the header says why; the
  // literals are lib/cards/card-border.ts cardBorderBackdropHex's, held
  // together by a unit test — Tailwind needs them written out).
  const border = resolveCardBorder(getFrameProfile(previewData.frameStyle?.template), previewData.frameStyle);
  // A silver card on the 2015 frame keeps its black foot at the bottom
  // corners (TODO 4.78): silver over the top half, the card black below.
  const backdrop =
    border?.color === "white"
      ? "bg-[#ececea]"
      : border?.color === "gold"
        ? "bg-[#a7884b]"
        : border?.color === "silver"
          ? border.slot.shape === "m15"
            ? "bg-[linear-gradient(#a2adb6_50%,#101015_50%)]"
            : "bg-[#a2adb6]"
          : "bg-[#101015]";
  // The #101015 backdrop sits directly behind the image (see the header): it
  // only ever shows through a rounded bake's transparent corner sliver.
  const flips = Boolean(backThumbUrl && thumbUrl && backFaceButton);
  const image = flips && backThumbUrl && thumbUrl ? (
    <BakedCardFlip
      frontSrc={toRenderCdnUrl(thumbUrl) ?? thumbUrl}
      backSrc={toRenderCdnUrl(backThumbUrl) ?? backThumbUrl}
      label={label}
      title={title?.trim() || "this card"}
      priority={priority}
      frontLandscape={isLandscape}
      frontUpright={turned}
    />
  ) : thumbUrl ? (
    priority ? (
      // A page's first row: eager and high priority — from the client leaf,
      // so its preload hint stays on ITS page. As a server-rendered <img> it
      // rode every prefetch of the page: the home page's six trending
      // thumbnails were preloaded, at high priority, by every page that
      // links to "/" (components/ui/eager-image.tsx).
      <EagerImage
        src={toRenderCdnUrl(thumbUrl) ?? thumbUrl}
        alt={label}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className={cn("absolute inset-0 h-full w-full object-cover", backdrop)}
      />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={toRenderCdnUrl(thumbUrl) ?? thumbUrl}
        alt={label}
        loading="lazy"
        fetchPriority="auto"
        decoding="async"
        className={cn("absolute inset-0 h-full w-full object-cover", backdrop)}
      />
    )
  ) : (
    <Image
      src={pngUrl}
      alt={label}
      fill
      // Turned, the picture is drawn 1.4× as wide as the tile.
      sizes={turned ? uprightSizes(sizes) : sizes}
      priority={priority}
      className={cn("object-cover", backdrop)}
    />
  );

  // The wrapper mirrors the rounded-frame look so the thumbnail integrates with
  // the same hover effects and shadows the live preview gets. A portrait render
  // is 5:7 and fills the tile; a landscape render is turned upright in it on a
  // tile surface, else letterboxed in it — either way inside its own 7:5 card
  // box.
  // A two-faced battle (TODO 5.5) turns over in the portrait tile itself —
  // its portrait back fills it — so its landscape front is turned or
  // letterboxed by the flip (BakedCardFlip frontLandscape / frontUpright),
  // not by the box below.
  const flipsInTile = isLandscape && flips;
  const ownBox = isLandscape && !flipsInTile;
  return (
    <div
      className={cn(
        "relative aspect-[5/7] w-full overflow-hidden card-corners border border-border/40 shadow-[0_18px_60px_-30px_rgba(0,0,0,0.85)]",
        // An upright tile is the card all over: its own colour behind it (the
        // header says why), never the page's.
        turned ? backdrop : "bg-background",
        ownBox && !turned && "flex items-center",
        className,
      )}
    >
      {ownBox && turned ? (
        <UprightCard>{image}</UprightCard>
      ) : ownBox ? (
        <div className="relative aspect-[7/5] w-full overflow-hidden card-corners-landscape">
          {image}
        </div>
      ) : (
        image
      )}
    </div>
  );
}
