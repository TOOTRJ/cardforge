import type { ReactNode } from "react";
import type { Rect } from "@/lib/cards/template-layout";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// A LANDSCAPE card (split, battle — the two profiles with `orientation:
// "landscape"`) drawn UPRIGHT in the 5:7 box around it (owner 2026-11-30).
//
// Every card display that is not a READING surface shows them upright, so a
// grid, a deck's piles, its fans and its sample hand read as one shape:
// CardTile always (gallery, hubs, trending, profiles, search, My Cards, a
// deck's Stacks and Grid, the commander row), the deck fans, the sample
// hand, the home page's hero pair and the featured creators' fan, and the
// small pictures of a list row (a deck's List, My Cards' list, the deck add
// box, the pop-up's link picker). READING surfaces keep the card sideways
// and whole — the deck pop-up, the deck's preview pane, the creator's
// preview — and the card page opens sideways with a Rotate toggle
// (components/cards/card-hero-preview.tsx). The admin tools draw a card as
// it is (tests/unit/components/landscape-upright-tiles.test.tsx lists every
// surface).
//
// Turned as print turns it: 90° ANTICLOCKWISE (CSS rotate(-90deg)) — the
// title runs up the left edge, a split's first half is at the bottom — the
// direction of the PDFs (lib/render/card-pdf.ts cardSlotPlacement) and of
// card-print's MPC file (sharp rotate(270)). The deck share image's fan is
// pre-turned the same way (lib/og/shell.tsx `portrait`).
//
// A pure DISPLAY choice: the same stored thumb, never a second picture, never
// viewer-dependent; no bake, layout version or stored row changes. The
// geometry is `.card-upright` (app/globals.css): the card in its own 7:5
// shape, 140 % of the box's width, centred and turned, its own corner
// (.card-corners-landscape) landing on the box's.
// ---------------------------------------------------------------------------

/** The turned card: put it inside an exact 5:7 box (`relative` or any
 *  positioned element, with `overflow-hidden`), its child the picture
 *  filling it (`absolute inset-0 h-full w-full object-cover`, or a 7:5 live
 *  preview). A <div>, so it may hold block content (the live preview);
 *  `as="span"` where it must be phrasing content — inside a <button> or a
 *  <span>, holding a picture alone. */
export function UprightCard({
  children,
  className,
  as: Element = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "span";
}) {
  return (
    <Element className={cn("card-upright block overflow-hidden card-corners-landscape", className)} data-card-upright="">
      {children}
    </Element>
  );
}

/** Where a rect of the landscape card (percent of ITS width / height) lands
 *  on the upright 5:7 box once the card is turned 90° anticlockwise: the
 *  card's top edge runs up the box's left side, its left edge along the
 *  bottom — (x, y) → (y, 100 − x). For words laid level over a part of a
 *  turned card. */
export function uprightRect(rect: Rect): Rect {
  return {
    leftPct: rect.topPct,
    topPct: 100 - rect.leftPct - rect.widthPct,
    widthPct: rect.heightPct,
    heightPct: rect.widthPct,
  };
}

/** A picture's `sizes` when it is drawn TURNED: the picture is 1.4× as wide
 *  as the tile it stands in (its long side across the tile's height), so
 *  every length the tile's own `sizes` names is scaled by 1.4 — `192px` →
 *  `269px`, `25vw` → `35vw`, `calc(…)` → `calc(… * 1.4)`. Only a picture the
 *  browser picks a width for reads it (next/image's PNG fallback); the 600 px
 *  thumb is one file. */
export function uprightSizes(sizes: string): string {
  return sizes
    .split(",")
    .map((entry) => {
      const trimmed = entry.trim();
      // The length is the entry's LAST part: a trailing calc(…), else its
      // last word; anything before it is the media condition.
      const calcAt = trimmed.endsWith(")") ? trimmed.indexOf("calc(") : -1;
      const splitAt = calcAt >= 0 ? calcAt : trimmed.lastIndexOf(" ") + 1;
      const condition = trimmed.slice(0, splitAt).trim() || null;
      const length = trimmed.slice(splitAt);
      const plain = length.match(/^(\d+(?:\.\d+)?)(px|vw)$/);
      const scaled = plain
        ? `${Math.round(Number(plain[1]) * 1.4)}${plain[2]}`
        : length.startsWith("calc(") && length.endsWith(")")
          ? `calc(${length.slice(5, -1)} * 1.4)`
          : `calc(${length} * 1.4)`;
      return condition ? `${condition} ${scaled}` : scaled;
    })
    .join(", ");
}

/** A list row's small card picture (a deck's List, the add box, a link
 *  picker): the plain picture filling its box, or — a landscape card's bake —
 *  the same picture turned upright in it. `className` sizes the box (e.g.
 *  `h-11 w-8 rounded-sm`); `imgClassName` styles the picture (a dimmed
 *  printing). Decorative (alt ""), as every row picture: the row says the
 *  card's name. */
export function RowCardImage({
  src,
  upright,
  className,
  imgClassName,
}: {
  src: string;
  /** The picture is a landscape card's 7:5 bake: turn it upright. */
  upright: boolean;
  className?: string;
  imgClassName?: string;
}) {
  if (!upright) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a 600 px thumb or Scryfall's sized picture
      <img src={src} alt="" loading="lazy" decoding="async" className={cn("object-cover", className, imgClassName)} />
    );
  }
  return (
    // Spans alone: a row picture sits inside a <button> (phrasing content).
    <span className={cn("relative block overflow-hidden bg-[#101015]", className)}>
      <UprightCard as="span">
        {/* eslint-disable-next-line @next/next/no-img-element -- our 600 px thumb */}
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn("absolute inset-0 h-full w-full object-cover", imgClassName)}
        />
      </UprightCard>
    </span>
  );
}
