// ---------------------------------------------------------------------------
// The Class's LEVEL HEADER (TODO 4.5e; owner decision 8, 2026-12-04: our own
// drawing, measured from print — Card Conjurer's `class/header.png` is not
// published). ONE picture for both renderers: an inline SVG `data:` URL (the
// station art's and the flavor bar's pattern), stretched over the header's
// EVEN px box (lib/cards/class-layout.ts), drawn right after the frame and
// under both finishes. Pure and isomorphic.
//
// What print draws (BLB #5 / #6 / #51 / #75, TMT #13, AFR #29 at 1500 ×
// 2100, 2026-12-04): across the whole text column (752–1385 px), a black
// rule 5 px thick; at the column's centre the rule dips into a chevron
// (≈ 56 px wide, its tip 27 px below the rule's top, the same thickness)
// and a soft grey shadow 4 px under the rule and the chevron (print's rows
// 6–12); then the box's own paper, shaded darker
// toward the header's foot — nothing to row 45, then 3 % at row 60, 6 % at
// 70, 10 % at 80, 16 % at 90, 21 % at 95 — ending in a hard edge at row 97
// (the next level's text starts under it). The shade darkens the paper of
// every colour alike (print's header is the box's colour, shaded): black at
// those opacities, so the box's own tint shows through.
// ---------------------------------------------------------------------------

/** The header's height, HD px: the rule's top to the shade's hard edge
 *  (97 px on print) and the 3 px of paper under it — the piece is 100 px,
 *  an even box. */
export const CLASS_HEADER_PX = 100;

const RULE_PX = 5;
const CHEVRON = { halfWidth: 28, depth: 27 } as const;
/** The shade, as [row, opacity of black] — read off print (see above). */
const SHADE: readonly (readonly [number, number])[] = [
  [45, 0],
  [60, 0.03],
  [70, 0.06],
  [80, 0.1],
  [85, 0.13],
  [90, 0.16],
  [95, 0.21],
  [97, 0.22],
];
const SHADE_END = 97;

const cache = new Map<string, string>();

/** The level header's picture, `widthPx` wide (the text column's), in the
 *  rule's ink `colorHex`. Its height is CLASS_HEADER_PX. */
export function classHeaderArt(colorHex: string, widthPx: number): string {
  const key = `${colorHex}/${widthPx}`;
  let url = cache.get(key);
  if (!url) {
    const w = widthPx;
    const h = CLASS_HEADER_PX;
    const cx = w / 2;
    const r = RULE_PX / 2;
    // The rule's centre line, dipping into the chevron.
    const path = `M0 ${r} L${cx - CHEVRON.halfWidth} ${r} L${cx} ${CHEVRON.depth - r} L${cx + CHEVRON.halfWidth} ${r} L${w} ${r}`;
    const shadeStops = SHADE.map(([row, a]) => `<stop offset="${(row / SHADE_END).toFixed(4)}" stop-color="#000" stop-opacity="${a}"/>`).join("");
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<defs>` +
      `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${shadeStops}</linearGradient>` +
      `</defs>` +
      // The shade, from the rule down to its hard edge.
      `<rect x="0" y="0" width="${w}" height="${SHADE_END}" fill="url(#s)"/>` +
      // The rule's soft shadow 4 px under it (print's faint grey line and
      // the chevron's shade), then the rule and its chevron.
      `<path d="${path}" transform="translate(0 4)" fill="none" stroke="#000" stroke-opacity="0.18" stroke-width="${RULE_PX}" stroke-linejoin="miter"/>` +
      `<path d="${path}" fill="none" stroke="${colorHex}" stroke-width="${RULE_PX}" stroke-linejoin="miter"/>` +
      `</svg>`;
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    cache.set(key, url);
  }
  return url;
}
