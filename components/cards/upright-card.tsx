import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// A LANDSCAPE card (split, battle — the two profiles with `orientation:
// "landscape"`) drawn UPRIGHT in the 5:7 box around it (owner 2026-11-30).
//
// Every TILE surface shows them upright, so a grid, a deck's piles, its
// fans and its sample hand read as one shape: CardTile always (gallery,
// hubs, trending, profiles, search, My Cards, a deck's Stacks and Grid, the
// commander row), the deck fans, the sample hand, and the small pictures of
// a list row (a deck's List, My Cards' list, the deck add box, the pop-up's
// link picker). READING surfaces keep the card sideways and whole — the deck
// pop-up, the deck's preview pane, the creator's preview — and the card page
// opens sideways with a Rotate toggle (components/cards/card-hero-preview.tsx).
//
// Turned as print turns it: 90° ANTICLOCKWISE (CSS rotate(-90deg)) — the
// title runs up the left edge, a split's first half is at the bottom — the
// direction of the PDFs (lib/render/card-pdf.ts cardSlotPlacement) and of
// card-print's MPC file (sharp rotate(270)). The deck share image's fan is
// pre-turned the same way (lib/og/shell.tsx `upright`).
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
 *  preview). */
export function UprightCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("card-upright block overflow-hidden card-corners-landscape", className)} data-card-upright="">
      {children}
    </span>
  );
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
    <span className={cn("relative block overflow-hidden bg-[#101015]", className)}>
      <UprightCard>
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
