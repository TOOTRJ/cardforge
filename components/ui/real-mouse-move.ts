// ---------------------------------------------------------------------------
// Did the mouse really move? The page's one tracker, for what a hover starts:
// a two-faced tile's turn (components/cards/baked-card-flip.tsx) and a link's
// prefetch (components/ui/link.tsx).
//
// A browser fires pointerenter (and no pointermove) on whatever a wheel
// scroll, a page load or a client navigation slides under a cursor nobody
// touched — so neither may listen to pointerenter or mouseenter.
//
// And a pointermove at the very same place is not a move: WebKit dispatches
// one, at the unchanged place, for content that scrolled under a still cursor
// (measured, Playwright WebKit 26.4, wheel notches under a parked mouse: one
// pointermove per notch, 56 of 56 at the same client px). The place is
// tracked on the DOCUMENT, not on the tiles: a mouse parked beside the grid
// last moved THERE, and a tile that then scrolls under it must not read as a
// move (tracked on the tiles alone it did — WebKit turned 4–6 tiles in 56
// notches, on main and on 5.17's first cut alike). The first pointermove this
// module ever sees has nothing to be compared with, so it is not a move
// either: a hand that really moves sends a second one a pixel later.
// ---------------------------------------------------------------------------

let lastMouseAt: { x: number; y: number } | null = null;
let realMove: Event | null = null;
let trackingMouse = false;

/** Starts the tracker (idempotent; never removed — one passive listener for
 *  the whole page). */
export function trackMouse() {
  if (trackingMouse || typeof document === "undefined") return;
  trackingMouse = true;
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse") return;
      const moved =
        lastMouseAt !== null && (lastMouseAt.x !== event.clientX || lastMouseAt.y !== event.clientY);
      lastMouseAt = { x: event.clientX, y: event.clientY };
      realMove = moved ? event : null;
    },
    { capture: true, passive: true },
  );
}

/** True for a (native) pointermove that the tracker, which runs first
 *  (capture, on the document), saw MOVE the mouse. */
export function isRealMouseMove(event: Event): boolean {
  return realMove === event;
}
