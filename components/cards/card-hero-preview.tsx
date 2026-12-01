"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { CardPreview, type CardPreviewData } from "@/components/cards/card-preview";
import { Button } from "@/components/ui/button";
import { FACE_PARAM, parseCardFace, type CardFace } from "@/lib/cards/card-face";
import { isLandscapeFrame, shownFaceIsLandscape } from "@/lib/cards/card-orientation";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// The card page's hero — the live <CardPreview> with its corner flip — as a
// CLIENT island that opens on the face the URL names (TODO 5.3, design
// 2026-10-02 §3.4): `?face=back` shows a double-faced card flipped, so a
// link can open the back ("Front // Back" pages, share links to the other
// side). The query string is read HERE, with useSearchParams inside this
// component's own Suspense boundary — never by the server component that
// renders the page: the server HTML (the canonical, the OG image, the
// JSON-LD, the hero's markup) is the same for every `?face`, the query
// never varies a cache entry, and should the route ever go static again
// it would stay so. (The card route is server-rendered on demand today —
// the page reads the viewer's cookies for entitlements — on main before
// this island as after it: `next build` lists it ƒ either way.) The
// fallback is the same hero on the front, so nothing moves when the
// island hydrates.
//
// The flip itself is CardPreview's (the small corner button); a card with
// no back to flip to ignores the parameter. The URL is read once, on
// mount: flipping does not rewrite it.
//
// A LANDSCAPE card (split, battle) opens SIDEWAYS — the card page is a
// reading surface — with a "Rotate" toggle under it (owner 2026-11-30): a
// real button, aria-pressed, that turns the card UPRIGHT as it is printed
// (90° anticlockwise, as every tile stands it — components/cards/
// upright-card.tsx), at the same scale, and back. It is the hero's display
// alone: never the stored bake, never the OG image, never the URL. It
// turns a landscape face only, read from the face the preview really SHOWS
// (shownFaceIsLandscape, lib/cards/card-orientation.ts) — never from the
// URL: `?face=back` on a card with no back to flip to shows the front, and
// the toggle is there. A battle's own back is a PORTRAIT card (TODO 5.5):
// while it is shown there is nothing to rotate and the toggle is not offered
// (the flip stays the corner button's, separate). The turn animates only
// where motion is allowed (`.card-hero-turn` / `.card-hero-unturn`,
// app/globals.css), and shrinks the card a little on its way round so its
// turning corners never pass the column's edges (a 320 px page never
// scrolls sideways mid-turn).
// ---------------------------------------------------------------------------

type CardHeroPreviewProps = CardPreviewData & { className?: string };

/** The hero card: the preview on the face shown, and — for a landscape
 *  card's landscape face — the Rotate toggle. */
function HeroCard({ initialFace, ...props }: CardHeroPreviewProps & { initialFace: CardFace }) {
  const [face, setFace] = useState<CardFace>(initialFace);
  const [upright, setUpright] = useState(false);
  // Set by a press of the toggle, so a turn animates only when asked for —
  // never on the first paint, and never when the corner flip swaps faces.
  const [turnedByHand, setTurnedByHand] = useState(false);
  const changeFace = (next: CardFace) => {
    setTurnedByHand(false);
    setFace(next);
  };

  const preview = (className?: string) => (
    <CardPreview {...props} className={cn(props.className, className)} face={face} onFaceChange={changeFace} />
  );

  // Every card that is not 7:5 is the bare preview, as before this toggle.
  if (!isLandscapeFrame(props.frameStyle)) return preview();

  // The face the preview really draws, in its real shape.
  const rotatable = shownFaceIsLandscape(props, face);
  const turned = upright && rotatable;
  return (
    <div className="flex flex-col items-center gap-3" data-card-hero-landscape="">
      {/* One tree either way round, so the preview never remounts: sideways
          the wrappers are plain blocks; upright the outer one is the 5:7 card
          box (the sideways card's height wide, its width tall) and the inner
          one the turned card (.card-upright). */}
      <div
        className={cn(
          "relative w-full",
          turned &&
            "mx-auto aspect-[5/7] w-[71.4286%] card-corners shadow-[0_18px_60px_-30px_rgba(0,0,0,0.85)] transition-transform hover:-translate-y-1",
        )}
        data-card-hero-upright={turned ? "" : undefined}
      >
        <div
          className={cn(
            "block",
            turned && "card-upright overflow-hidden card-corners-landscape",
            turnedByHand && (turned ? "card-hero-turn" : "card-hero-unturn"),
          )}
        >
          {/* Turned, the box carries the shadow and the lift: the preview's
              own would point sideways. */}
          {preview(turned ? "shadow-none hover:translate-y-0 hover:shadow-none" : undefined)}
        </div>
      </div>
      {rotatable ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={upright}
          onClick={() => {
            setTurnedByHand(true);
            setUpright((value) => !value);
          }}
          data-testid="card-rotate-toggle"
        >
          <RotateCcw aria-hidden />
          Rotate<span className="sr-only"> upright, as printed</span>
        </Button>
      ) : null}
    </div>
  );
}

function FaceFromUrl(props: CardHeroPreviewProps) {
  const params = useSearchParams();
  return <HeroCard {...props} initialFace={parseCardFace(params.get(FACE_PARAM)) ?? "front"} />;
}

export function CardHeroPreview(props: CardHeroPreviewProps) {
  return (
    <Suspense fallback={<HeroCard {...props} initialFace="front" />}>
      <FaceFromUrl {...props} />
    </Suspense>
  );
}
