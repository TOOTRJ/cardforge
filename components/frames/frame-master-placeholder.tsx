import { frameImageUrl } from "@/components/cards/frame-layer";
import { uprightRect } from "@/components/cards/upright-card";
import { cardCornersClass } from "@/lib/cards/card-orientation";
import { artLayersFor, getFrameProfile, type Rect } from "@/lib/cards/template-layout";
import { cn } from "@/lib/utils";
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The empty frame a /frames tile shows while no public card wears it: the
// frame's own master in one verified colour, from the frames bucket through
// frameUrl() (frameImageUrl: the browser's WebP, the URL the picker and the
// preview paint), with the picker's sample art (FrameThumb's, a built-in
// profile banner — no WotC art) where a card's art would be: the art layers
// both renderers draw for that master (artLayersFor — the window's slot,
// and a see-through master's layer under the frame), and a second part's own
// window (secondFace.artSlot). An empty art window on the card's #101015
// read as a black hole in a grid of finished cards; an art-first master
// (borderless, the full-art basics) read as a black tile.
//
// Never a card render: no name, no text, no stored bake — nothing a viewer
// could take for someone's card — and "No example yet" over the window.
// Lazy, like every tile picture below the fold.
// ---------------------------------------------------------------------------

/** The picker's sample art (its frame tiles' constant in
 *  components/creator/frame-pickers.tsx — a client module, so a server page
 *  can't read the value from it). tests/unit/frames/frame-gallery.test.ts
 *  holds the two together, and the picker's "no card surface draws the
 *  sample" guard names this file as the one other reader: an empty frame
 *  here is a picker-style tile, never a card. */
export const FRAME_PLACEHOLDER_SAMPLE_ART = "/defaults/banners/banner-05.webp";

function rectStyle(rect: Rect) {
  return {
    top: `${rect.topPct}%`,
    left: `${rect.leftPct}%`,
    width: `${rect.widthPct}%`,
    height: `${rect.heightPct}%`,
  };
}

function SampleArt({ rect, rotation = 0 }: { rect: Rect; rotation?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={FRAME_PLACEHOLDER_SAMPLE_ART}
      alt=""
      loading="lazy"
      decoding="async"
      className="absolute object-cover"
      style={{ ...rectStyle(rect), ...(rotation ? { transform: `rotate(${rotation}deg)` } : {}) }}
    />
  );
}

export function FrameMasterPlaceholder({
  template,
  colorKey,
  label,
}: {
  template: FrameTemplate;
  colorKey: string;
  /** The words over the art window ("No example yet"). */
  label: string;
}) {
  const profile = getFrameProfile(template);
  const landscape = profile.orientation === "landscape";
  const { slot, under } = artLayersFor(profile, colorKey, true);
  return (
    // The tile is 5:7 like every gallery tile; a landscape frame (split,
    // battle) stands UPRIGHT in it, turned as print turns it — as the example
    // tiles beside it stand their cards (owner 2026-11-30,
    // components/cards/upright-card.tsx). Its words are not turned with it:
    // they sit level over the art window's place on the turned card
    // (uprightRect), wrapping inside it.
    <div
      className={cn(
        "aspect-[5/7] w-full",
        landscape ? "relative overflow-hidden bg-[#101015] card-corners" : "flex items-center",
      )}
    >
      <div
        className={cn(
          "overflow-hidden bg-[#101015]",
          landscape ? "card-upright" : "relative aspect-[5/7] w-full",
          cardCornersClass(landscape),
        )}
        data-frame-placeholder={template}
      >
        {under ? <SampleArt rect={under} /> : null}
        <SampleArt rect={slot} />
        {/* A second part's own window (split's right half, aftermath's
            sideways one), turned with its part as the preview turns it. */}
        {profile.secondFace?.artSlot ? (
          <SampleArt rect={profile.secondFace.artSlot} rotation={profile.secondFace.rotation} />
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={frameImageUrl(template, colorKey)}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full"
        />
        {landscape ? null : <WindowLabel rect={slot} label={label} />}
      </div>
      {landscape ? <WindowLabel rect={uprightRect(slot)} label={label} /> : null}
    </div>
  );
}

/** "No example yet" over the art window, inside it (it wraps). */
function WindowLabel({ rect, label }: { rect: Rect; label: string }) {
  return (
    <div className="absolute flex items-center justify-center p-2" style={rectStyle(rect)} data-window-label="">
      <span className="max-w-full rounded-full border border-white/20 bg-black/70 px-2.5 py-1 text-center text-[11px] font-medium leading-tight text-white backdrop-blur-sm">
        {label}
      </span>
    </div>
  );
}
