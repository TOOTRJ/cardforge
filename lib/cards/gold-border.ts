// ---------------------------------------------------------------------------
// The gold border (TODO 4.69) — the printed border of the World Championship
// decks (1997–2004: WC97 → WC02 on the 1997 frame, WC03 and WC04 on the 2003
// frame), as a per-card choice beside 4.30's white: FrameStyle.border "gold"
// (absent = black, today's look). An ADDITION, opt-in per card: no layout
// bump, no sweep, no badge. The 1993 frame's gold — the 1996 Pro Tour
// Collector Set (Collectors' and International Edition are black-bordered
// on Scryfall) — is not drawn here: 4.30b's ask-first.
//
// DRAWN, not an asset — the white border's rule (lib/cards/white-border.ts,
// decision D13): ONE inline SVG over the frame master, the SAME bytes in the
// browser preview, the Satori bake and both finish masks — the gold from the
// card's edge to the frame box (FrameProfile.goldBorder.insetPx). Nothing of
// Card Conjurer's: its 'Colored Borders' gold was read for reference only.
//
// MEASURED (2026-12-06; 1,005 World Championship printings on these two
// frames, 98 of their scans read — 73 on 1997, 25 on 2003 — 14 of them
// beside the same card's black-bordered printing, and 24 white-bordered
// core-set scans beside them):
//   • NO KEYLINE. Unlike the white border (a black line 3 px wide on the
//     1997 frame, 4 px on 2003), the gold meets the frame's own edge as the
//     black border does: on 2003 the gold runs straight into the frame (17
//     scans averaged: no pixel darker than either; the gold ends where the
//     black of the same card's black-bordered printing ends, ±0.3 px); on
//     1997 the frame's light bevel follows the gold, the luma between them
//     dipping only to 130–135 where a white-bordered card's keyline dips to
//     49–74 (8 + 12 scans on the white frame, aligned on the frame's inner
//     line).
//   • WHERE: the master's black border with its anti-aliased edge pixel —
//     1997: 82 px on top, 74 at the sides, 81 below (the masters' black is
//     73 at the sides with a dark edge pixel at 73, 82 on top, 80 below with
//     a near-black pixel at 80); 2003: 72 px all round (black to 69, a soft
//     edge two pixels wide at 70–71). Left in place, the edge would be a
//     1 px dark line no print has.
//   • THE COLOUR is a choice, not a measurement, as the white's is:
//     Scryfall regenerates the border of its gold scans as it does the
//     white — EVERY gold-bordered scan (1997, 2003, the 1993-frame Pro Tour
//     Collector Set, the decks' ad and blank cards) carries the same
//     template, its mean (167, 136, 75) to the integer on all of them (two
//     grains of it, 1997 and 2003 scans, 96 % of border pixels byte-equal
//     within each). #a7884b is that mean (Lab 58.4 / 4.4 / 36.9). The
//     template's grain (σ 6–11 levels a channel), its 1.5 % luma ramp down a
//     side and its lighter bottom edge (ΔE ≈ 3) are the one source scan's
//     paper and lighting, not a printed gradient: the gold is FLAT. Printed
//     in the deck's ordinary inks (no metallic), so a PRINT file prints the
//     same gold — one value, never the white's screen / print pair.
//
// The player's signature printed across the art of these cards is part of
// the picture, never drawn.
//
// Client-safe, no imports: lib/cards/template-layout.ts reads the slot type,
// lib/cards/card-border.ts the functions.
// ---------------------------------------------------------------------------

/** The gold of a gold-bordered card — on screen AND in a print file (one
 *  value; the white border's two do not apply: the printed gold is ink,
 *  not bare card stock). */
export const GOLD_BORDER_HEX = "#a7884b";
/** …as the RGB a square corner fills with (lib/frames/square-corners.ts). */
export const GOLD_BORDER_RGB = [0xa7, 0x88, 0x4b] as const;

/** A template's gold border (FrameProfile.goldBorder), in the px of its
 *  1500 × 2100 master (2100 × 1500 on a landscape one). */
export type GoldBorderSlot = {
  /** The master's black border on each edge, its anti-aliased edge pixel
   *  included: the gold covers exactly it. */
  insetPx: { top: number; right: number; bottom: number; left: number };
};

/** True when a frame style asks for the gold border (the ONE render rule:
 *  exactly "gold"). */
export function wantsGoldBorder(style: { border?: unknown } | null | undefined): boolean {
  return style?.border === "gold";
}

/** The gold border a card draws on a profile, or null: the profile declares
 *  the piece AND the card's choice says gold. */
export function resolveGoldBorder(
  profile: { goldBorder?: GoldBorderSlot },
  style: { border?: unknown } | null | undefined,
): GoldBorderSlot | null {
  return profile.goldBorder && wantsGoldBorder(style) ? profile.goldBorder : null;
}

/**
 * The border as an SVG document on the HD canvas: ONE ring, the gold from
 * the card's edge to the frame box. Stretched over the whole card by both
 * renderers (`preserveAspectRatio="none"`, like the frame master). The gold
 * runs to the canvas edge: the bake's corner cut and the display clip round
 * it, a square output fills its corners with the same gold
 * (squareCornerFillsOf) and a bleed copies it out.
 */
export function goldBorderSvg(slot: GoldBorderSlot, landscape = false): string {
  const [w, h] = landscape ? [2100, 1500] : [1500, 2100];
  const { top, right, bottom, left } = slot.insetPx;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none">` +
    `<path fill="${GOLD_BORDER_HEX}" fill-rule="evenodd" d="M0 0H${w}V${h}H0ZM${left} ${top}H${w - right}V${h - bottom}H${left}Z"/>` +
    `</svg>`
  );
}

const cache = new Map<string, string>();

/** goldBorderSvg as a data: URL — what an <img> and an SVG <image> take.
 *  Memoized by its text (a handful of values exist). */
export function goldBorderDataUrl(slot: GoldBorderSlot, landscape = false): string {
  const svg = goldBorderSvg(slot, landscape);
  let url = cache.get(svg);
  if (!url) {
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    cache.set(svg, url);
  }
  return url;
}
