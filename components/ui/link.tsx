"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";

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
// Here a link fetches once its reader shows they mean it: the pointer enters
// it, the keyboard focuses it, or a finger touches it. The click comes a
// moment later, so the page is usually on its way or already there.
//
// `prefetch` still says otherwise for one link: "auto" = next/link's own
// "when it comes into view", for the step most readers of a page take next
// (the header's Create, the owner's Edit on their card); false = never; true =
// the whole route. A control that navigates with `router.push` calls
// `router.prefetch` itself (the My Cards tile). next/link is imported here
// alone — eslint.config.mjs refuses it anywhere else.
// ---------------------------------------------------------------------------

export type LinkProps = ComponentProps<typeof NextLink>;

export default function Link({
  prefetch,
  onMouseEnter,
  onFocus,
  onTouchStart,
  ...props
}: LinkProps) {
  const [intent, setIntent] = useState(false);

  return (
    <NextLink
      {...props}
      prefetch={prefetch ?? (intent ? "auto" : false)}
      onMouseEnter={(event) => {
        setIntent(true);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        setIntent(true);
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        setIntent(true);
        onTouchStart?.(event);
      }}
    />
  );
}
