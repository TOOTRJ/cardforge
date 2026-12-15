"use client";

import NextLink from "next/link";
import { useEffect, useState, useSyncExternalStore, type ComponentProps, type PointerEvent } from "react";
import { isRealMouseMove, trackMouse } from "@/components/ui/real-mouse-move";

// ---------------------------------------------------------------------------
// The app's one Link: next/link that prefetches on INTENT, not on sight.
//
// next/link by itself fetches every link that comes within 200 px of the
// viewport, about four requests a link. Measured on production (2026-12-08 →
// 12-13): 1.89 million of 3.12 million requests were such prefetches, for
// about 35,000 page views. Each one runs the proxy, and 566,000 of them ran a
// function: the editor of every tile in My Cards, /login and /signup from
// every page, the footer.
//
// Here a link fetches once its reader shows they mean it: the mouse MOVES on
// it (scrolling a grid under a resting mouse is not that), the keyboard
// focuses it, or a finger touches it. A mouse gives the page a head start of
// a few hundred ms. A tap gives almost none, and Next uses a prefetch only
// once it has answered: the next page then shows a round trip later than it
// did when it had been fetched on sight.
//
// `prefetch` says otherwise for one link:
// - "tile": a link to a card in a grid or a list. On a touch device it loads
//   when it comes into view (a card opened from My Cards showed 0.4 s late
//   without it); phones' card tiles were 3% of the prefetches.
// - "auto": next/link's own "when it comes into view", for the step most
//   readers of a page take next (the header's Create, the owner's Edit on
//   their card).
// - false: never. true: the whole route.
//
// My Cards' tile body is no link (it opens OR selects): it takes the same
// signals from useLinkIntent. next/link is imported here alone —
// eslint.config.mjs refuses it anywhere else.
// ---------------------------------------------------------------------------

type NextLinkProps = ComponentProps<typeof NextLink>;

export type LinkProps = Omit<NextLinkProps, "prefetch"> & {
  prefetch?: NextLinkProps["prefetch"] | "tile";
};

/** The handlers that hear a reader mean a link, or a control that acts as one. */
export function useLinkIntent(onIntent: () => void) {
  useEffect(trackMouse, []);
  return {
    onPointerMove: (event: PointerEvent) => {
      if (isRealMouseMove(event.nativeEvent)) onIntent();
    },
    onFocus: onIntent,
    onTouchStart: onIntent,
  };
}

// The second half is for a phone whose browser says it can hover.
const TOUCH = "(hover: none), (pointer: coarse)";
const subscribeTouch = (onChange: () => void) => {
  const query = window.matchMedia?.(TOUCH);
  query?.addEventListener?.("change", onChange);
  return () => query?.removeEventListener?.("change", onChange);
};
const readTouch = () => window.matchMedia?.(TOUCH)?.matches === true;
// Only a tile asks the browser anything.
const subscribeNothing = () => () => {};
const no = () => false;

export default function Link({ prefetch, onPointerMove, onFocus, onTouchStart, ...props }: LinkProps) {
  const [meant, setMeant] = useState(false);
  const intent = useLinkIntent(() => setMeant(true));
  const tile = prefetch === "tile";
  const touch = useSyncExternalStore(
    tile ? subscribeTouch : subscribeNothing,
    tile ? readTouch : no,
    no,
  );
  const onIntent = meant || touch ? "auto" : false;

  return (
    <NextLink
      {...props}
      prefetch={tile ? onIntent : (prefetch ?? onIntent)}
      onPointerMove={(event) => {
        intent.onPointerMove(event);
        onPointerMove?.(event);
      }}
      onFocus={(event) => {
        intent.onFocus();
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        intent.onTouchStart();
        onTouchStart?.(event);
      }}
    />
  );
}
