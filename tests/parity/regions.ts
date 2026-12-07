import { PROTOTYPE } from "@/lib/cards/prototype";
import { STATION } from "@/lib/cards/station";
import type { FrameProfile, Rect } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// The regions a parity case is compared in (TODO 3.11) — the profile's own
// slots, as fractions of the card, so a region means the same thing in both
// renderers and on every template:
//
//   title   the name band           cost    the cost's end of that band
//                                           (the futureshifted frame's: its
//                                           sockets down the art's arc)
//   icon    the futureshifted frame's card-type icon (TODO 4.15)
//   type    the type band           symbol  the set symbol's end of it
//   art     the art window          rules   the rules box
//           (the futureshifted frame's: the round window's interior — its
//           art slot holds the title and type bars too, see-through there)
//   stat    the P/T, loyalty or defense plate (grown: the plate overhangs)
//   footer  the artist / collector / © band along the bottom edge
//   strip   a modal face's flipside strip
//   tiers   the station frame's box with its badges and plate
//   levels  the leveler frame's box: its bands' text, labels and P/Ts
//   mutate  the mutate frame's box: the band's Mutate line and the box's lines
//   prototype.text / .cost / .pt  the Prototype frame's band: its text,
//           the cost in its box and the prototype's P/T on the band's plate
//           — three regions, so a disc or a digit is never judged under the
//           text's allowance
//   band    a frame's own words in a band of their own (the Room's unlock
//           reminder, FrameProfile.reminderBand — TODO 4.27), or the fuse
//           bar's line (FrameProfile.fuseBar — TODO 4.7's fuse)
//   second.* / page.*   an UNTURNED second face (split's right half) and the
//           adventure page
//
// A turned second face (flip, aftermath) and every piece without a slot (a
// crown, the holofoil stamp, the saga's rail, a rider) are held by the
// whole-card tiles instead (tests/parity/compare.ts worstTile).
// ---------------------------------------------------------------------------

/** A region as fractions (0–1) of the card's width and height. */
export type ParityRegion = { name: string; x: number; y: number; w: number; h: number };

function of(name: string, rect: Rect, grow = 0): ParityRegion {
  const x = Math.max(0, rect.leftPct / 100 - grow);
  const y = Math.max(0, rect.topPct / 100 - grow);
  const right = Math.min(1, (rect.leftPct + rect.widthPct) / 100 + grow);
  const bottom = Math.min(1, (rect.topPct + rect.heightPct) / 100 + grow);
  return { name, x, y, w: right - x, h: bottom - y };
}

/** The right-hand part of a band (the cost row, the set symbol). */
function endOf(name: string, rect: Rect, share: number): ParityRegion {
  const band = of(name, rect);
  return { ...band, x: band.x + band.w * (1 - share), w: band.w * share };
}

/** The futureshifted cost's sockets (FrameProfile.costArc, TODO 4.15): the
 *  box round every socket's disc, on a portrait card — a longer cost is
 *  spread along the same arc (costArcPlacements), so it stays inside. */
function arcOf(name: string, arc: NonNullable<FrameProfile["costArc"]>): ParityRegion {
  const xs = arc.sockets.map((s) => s.xPct / 100);
  const ys = arc.sockets.map((s) => s.yPct / 100);
  const [rx, ry] = [arc.discPct / 2 + 0.004, (arc.discPct * 1500) / 2100 / 2 + 0.004];
  const x = Math.max(0, Math.min(...xs) - rx);
  const y = Math.max(0, Math.min(...ys) - ry);
  return { name, x, y, w: Math.max(...xs) + rx - x, h: Math.max(...ys) + ry - y };
}

/** The futureshifted frame's round window, inside (TODO 4.15): its art
 *  slot (150–1410 px) covers every see-through part of the masters — the
 *  title bar's lower half, the type bar and the box's top too — so the
 *  name and the type line sit in it. The region is the box inside the
 *  window's own outline (measured on the masters: rows 280–1160, the left
 *  edge 137–352 px, the right 1426 from row 440), clear of the bars, the
 *  sockets and the type icon. */
const ROUND_WINDOW_INSIDE: ParityRegion = { name: "art", x: 360 / 1500, y: 440 / 2100, w: (1415 - 360) / 1500, h: (1150 - 440) / 2100 };

/** The named regions of a profile (the card's own slots only). */
export function parityRegions(profile: FrameProfile): ParityRegion[] {
  const out: ParityRegion[] = [
    of("title", profile.title.rect),
    profile.costRect ? of("cost", profile.costRect) : profile.costArc ? arcOf("cost", profile.costArc) : endOf("cost", profile.title.rect, 0.3),
    profile.costArc ? ROUND_WINDOW_INSIDE : of("art", profile.artSlot),
    of("type", profile.type.rect),
    profile.symbolRect ? of("symbol", profile.symbolRect, 0.004) : endOf("symbol", profile.type.rect, 0.12),
    of("rules", profile.rules.rect),
  ];
  // The station frame's box (TODO 4.27a): the tier washes with the badges
  // on its left pinline and the plate past its right one — wider than the
  // rules slot, which holds the text alone.
  if (profile.tiers) {
    const { box, badge, plate } = STATION;
    const left = badge.cx - badge.rRing;
    out.push({ name: "tiers", x: left / 1500, y: box.top / 2100, w: (plate.x1 - left) / 1500, h: (box.bottom - box.top) / 2100 });
  }
  // The leveler frame's box (TODO 4.5e): its three bands' text, the arrows'
  // labels over the left pinline and the levels' P/Ts on their plates past
  // the right one — wider than the rules slot, the top band alone.
  if (profile.levels) {
    out.push({ name: "levels", x: 86 / 1500, y: 1314 / 2100, w: (1417 - 86) / 1500, h: (1937 - 1314) / 2100 });
  }
  // The mutate frame's box (TODO 4.7's mutate): the band's Mutate line and
  // the box's lines below the separator, M15's rules columns.
  if (profile.mutate) {
    out.push({ name: "mutate", x: 110 / 1500, y: 1314 / 2100, w: (1390 - 110) / 1500, h: (1937 - 1314) / 2100 });
  }
  if (profile.typeIcon) out.push(of("icon", profile.typeIcon.rect, 0.004));
  // The Prototype frame's band (TODO 4.7): its text, the prototype's cost
  // in its box and its P/T on the band's plate — set by the band's layout
  // in both renderers (the box under it is the rules slot). Three regions
  // (#863 round 3): the text's own rect; the cost piece's rect (every box
  // length, the longest's left end included); the band's plate (Card
  // Conjurer's plate bounds, 1165–1416 × 1427–1551).
  if (profile.prototype) {
    const px = (name: string, x0: number, y0: number, x1: number, y1: number): ParityRegion => ({ name, x: x0 / 1500, y: y0 / 2100, w: (x1 - x0) / 1500, h: (y1 - y0) / 2100 });
    const { text, costPiece } = PROTOTYPE;
    out.push(px("prototype.text", text.x0, text.y0, text.x1, text.y1));
    out.push(px("prototype.cost", costPiece.x, costPiece.y, costPiece.x + costPiece.width, costPiece.y + costPiece.height));
    out.push(px("prototype.pt", 1165, 1427, 1416, 1551));
  }
  const stat = profile.pt ?? profile.loyalty ?? profile.defense;
  if (stat) out.push(of("stat", stat.rect, 0.012));
  // The bottom band: the footer, the collector line, the brand mark and a
  // © slot all sit in the last 7.5 % of a portrait card (a landscape card's
  // is its bottom 10 %); a profile's own footer rect names it more tightly
  // but leaves the mark out.
  const landscape = profile.orientation === "landscape";
  out.push({ name: "footer", x: 0.04, y: landscape ? 0.9 : 0.925, w: 0.92, h: landscape ? 0.085 : 0.065 });
  if (profile.flipside) {
    out.push(of("strip", profile.flipside.keepOut));
  }
  // The Room's reminder band (TODO 4.27): the frame's own words, set by the
  // rules layout in both renderers.
  if (profile.reminderBand) out.push(of("band", profile.reminderBand.rules.rect));
  // …and the fuse bar's line (TODO 4.7's fuse): the card's Fuse line, set by
  // the rules layout in both renderers on the bar (FrameProfile.fuseBar).
  if (profile.fuseBar) out.push(of("band", profile.fuseBar.rules.rect));
  if (profile.secondFace && profile.secondFace.rotation === 0) {
    out.push(of("second.title", profile.secondFace.title.rect));
    out.push(of("second.type", profile.secondFace.type.rect));
    out.push(of("second.rules", profile.secondFace.rules.rect));
    if (profile.secondFace.artSlot) out.push(of("second.art", profile.secondFace.artSlot));
  }
  if (profile.adventure) {
    out.push(of("page.title", profile.adventure.title.rect));
    out.push(of("page.rules", profile.adventure.rules.rect));
  }
  // A slot a profile leaves empty (a textless frame's zero-height rules
  // box) is nothing to compare.
  return out.filter((r) => r.w > 0.01 && r.h > 0.005);
}
