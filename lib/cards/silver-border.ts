// ---------------------------------------------------------------------------
// The silver border (TODO 4.78) — the printed border of the Un-sets: Unglued
// (1998, the 1997 frame), Unhinged (2004, the 2003 frame), Unstable (2017)
// and Unsanctioned (2020) on the 2015 frame — as a per-card choice beside
// 4.30's white and 4.69's gold: FrameStyle.border "silver" (absent = black).
// An ADDITION, opt-in per card: no layout bump, no sweep, no badge.
//
// DRAWN, not an asset (the white border's rule, decision D13): ONE inline SVG
// over the frame master, the SAME bytes in the browser preview, the Satori
// bake and both finish masks (lib/cards/card-border.ts is the door). Two
// shapes, one per frame family:
//   • "ring" — the 1997 and 2003 frames: the WHITE border's own geometry, in
//     silver. The prints keep the white border's black keyline (measured
//     2026-12-06: UGL on 1997, UNH on 2003 — between the silver and the frame
//     the luma dips to 32–50 (1997, aligned on the frame's inner line; a
//     white-bordered card's keyline dips to 49–74 there, a gold card's to
//     130) and to 13–21 over 4 px on 2003 (the white border’s 14–38), so the
//     slot is the white border's insets and keyline (template-layout.ts).
//   • "m15" — the 2015 frame (m15, m15artifact, m15land): the frame's black
//     border traced off the published master and eroded by 4 px (the dark
//     line the prints keep round the frame and round a legendary crown, which
//     rises 17 px into the border), the bottom border left BLACK under the
//     collector line on a curved foot — scripts/build-silver-border-path.mjs
//     writes the two paths (plain and crowned) into
//     lib/cards/silver-border-m15.ts. Measured on 29 UST / UND scans.
//
// THE COLOUR is a choice, not a measurement, as the white's and the gold's
// are: Scryfall regenerates silver borders too. Its 2015-frame scans share
// one template, (162, 173, 182) σ ≈ 2 — a scanned light, bluish silver;
// #a2adb6 is its mean. Its Unglued / Unhinged non-foil scans share a FLAT
// synthetic grey (128, 128, 128, monochrome noise σ 8.4 — a placeholder, not
// a scan) and its Unhinged foils (★) a third, (150, 166, 179). ONE silver is
// drawn on every frame (the owner may choose the placeholder grey for the old
// frames: the PR's question). Printed in ink (no metallic): one value on
// screen and in print.
//
// Client-safe; it imports the generated path data only.
// ---------------------------------------------------------------------------

import { M15_SILVER_CROWNED_PATH, M15_SILVER_PATH } from "@/lib/cards/silver-border-m15";

/** The silver of a silver-bordered card — on screen and in a print file. */
export const SILVER_BORDER_HEX = "#a2adb6";
/** …as the RGB a square corner fills with. */
export const SILVER_BORDER_RGB = [0xa2, 0xad, 0xb6] as const;
/** The keyline of the ring shape (the old frames), as the white border's. */
export const SILVER_BORDER_KEYLINE_HEX = "#000000";

/** A template's silver border (FrameProfile.silverBorder). */
export type SilverBorderSlot =
  /** The 1997 / 2003 frames: the white border's geometry (its slot's
   *  numbers), in silver, with the black keyline inside it. */
  | { shape: "ring"; insetPx: { top: number; right: number; bottom: number; left: number }; keylinePx: number }
  /** The 2015 frame: the traced shape (lib/cards/silver-border-m15.ts) —
   *  silver on the top and both sides, the bottom border left black. */
  | { shape: "m15" };

/** True when a frame style asks for the silver border (exactly "silver"). */
export function wantsSilverBorder(style: { border?: unknown } | null | undefined): boolean {
  return style?.border === "silver";
}

/** The silver border a card draws on a profile, or null. */
export function resolveSilverBorder(
  profile: { silverBorder?: SilverBorderSlot },
  style: { border?: unknown } | null | undefined,
): SilverBorderSlot | null {
  return profile.silverBorder && wantsSilverBorder(style) ? profile.silverBorder : null;
}

/** Which corners of the card the silver reaches ([tl, tr, bl, br]): every
 *  one on a ring; the top two on the 2015 frame, whose bottom corners stay
 *  the black of its foot. */
export function silverBorderCorners(slot: SilverBorderSlot): readonly [boolean, boolean, boolean, boolean] {
  return slot.shape === "ring" ? [true, true, true, true] : [true, true, false, false];
}

/**
 * The border as an SVG document on the HD canvas, stretched over the whole
 * card by both renderers (`preserveAspectRatio="none"`). `crowned`: the card
 * draws its legendary crown — on the 2015 frame the silver then follows the
 * crown's outline (a ring has no crown to follow).
 */
export function silverBorderSvg(slot: SilverBorderSlot, landscape = false, crowned = false): string {
  const [w, h] = landscape ? [2100, 1500] : [1500, 2100];
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none">`;
  if (slot.shape === "m15") {
    return `${head}<path fill="${SILVER_BORDER_HEX}" d="${crowned ? M15_SILVER_CROWNED_PATH : M15_SILVER_PATH}"/></svg>`;
  }
  const { top, right, bottom, left } = slot.insetPx;
  const k = slot.keylinePx;
  const box = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
  return (
    head +
    `<path fill="${SILVER_BORDER_HEX}" fill-rule="evenodd" d="${box(0, 0, w, h)}${box(left, top, w - right, h - bottom)}"/>` +
    `<path fill="${SILVER_BORDER_KEYLINE_HEX}" fill-rule="evenodd" d="${box(left, top, w - right, h - bottom)}${box(left + k, top + k, w - right - k, h - bottom - k)}"/>` +
    `</svg>`
  );
}

const cache = new Map<string, string>();

/** silverBorderSvg as a data: URL, memoized by its text. */
export function silverBorderDataUrl(slot: SilverBorderSlot, landscape = false, crowned = false): string {
  const svg = silverBorderSvg(slot, landscape, crowned);
  let url = cache.get(svg);
  if (!url) {
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    cache.set(svg, url);
  }
  return url;
}
