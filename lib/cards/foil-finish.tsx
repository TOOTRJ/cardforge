import type { CSSProperties } from "react";
import type { FrameProfile, Rect } from "@/lib/cards/template-layout";
import { artLayersFor } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// Foil finish — ONE inline SVG shared by the live preview
// (components/cards/card-preview.tsx) and the Satori bake
// (lib/render/card-image.tsx), the same way the etched finish is
// (lib/cards/etched-finish.tsx): parity by construction.
//
// The old treatment never reached a saved image: the bake's overlay was a
// div with `inset: 0` (Satori ignores inset → a zero-size box) and
// `mixBlendMode` (never emitted by Satori), so a foil bake was byte-identical
// to a regular one, while the preview spun a blend-mode conic gradient.
//
// A traditional foil is printed on a metallised sheet: the rainbow shows
// through wherever the ink is thin (white/pale areas, light parts of the
// art) and is swallowed by heavy ink (the black border, dark art, the text).
// No blend modes are available in the bake, so that behaviour is built from
// a LUMINANCE MASK instead: the mask redraws what the card shows under the
// text — the art layers (window art, see-through under-frame art, a split's
// second window) with the exact object-fit: cover + focal + scale geometry
// both renderers use, then the frame image on top — and a holographic
// rainbow + a soft specular glint are painted through it. So the sheen is
// strongest on light areas, absent on black, and follows the art.
//
// Stacking: directly above the frame (preview z-6, bake right after the
// frame <img>), below every text/pip/stat layer — on a real foil the ink
// sits on top of the foil, so the text stays exactly as crisp and dark as on
// a regular card. Layers painted above it that are part of the printed sheet
// carry their own copy: the stat plates (`region`), the planeswalker
// ability stripes (FoilStripeSheen) and the translucent rules backdrops
// (FoilBackdropSheen, below).
//
// SVG <mask> is luminance by default in Chromium, librsvg (what next/og
// rasterises with when sharp is installed — the Node bake) and resvg (its
// fallback), so no mask-type property is needed. Satori rules this
// respects: numeric width/height on the <svg> (the preview passes "100%"),
// camelCase SVG props, `href` on <image>, no CSS classes, no Fragments, no
// inset, no blend modes.
//
// Geometry is in the HD card's pixel space (1500×2100, or 2100×1500 for the
// landscape Battle frame) and the SVG stretches to the card.
// ---------------------------------------------------------------------------

/** An image the foil mask redraws. `href` is what the MASK draws (the bake
 *  hands it a small downscaled copy of the art — the mask only needs its
 *  luminance, and the full art inlined twice would push the SVG towards
 *  librsvg's 10 MB attribute limit); `naturalWidth`/`naturalHeight` are the
 *  intrinsic size of the image the card's own art layer draws, which is what
 *  object-fit: cover is computed from. */
export type FoilArtSource = {
  href: string;
  naturalWidth: number;
  naturalHeight: number;
};

export type FoilArtLayer = FoilArtSource & {
  rect: Rect;
  /** Focal point 0–1 (object-position + transform-origin). */
  focalX: number;
  focalY: number;
  /** CSS transform scale around the focal point. */
  scale: number;
  /** Degrees, around the rect's centre (aftermath's sideways second window). */
  rotation: number;
};

type ArtPosition = { focalX?: number; focalY?: number; scale?: number } | null | undefined;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The art layers a face draws UNDER its frame, in paint order, exactly as
 * both renderers place them (artLayersFor): see-through frames' under-frame
 * art (cover at the focal point, scale 1 — none when the window's slot is
 * that rect, one picture), the art window (cover + focal + scale), and a
 * second face's own window (split's, or aftermath's rotated with its face).
 * A missing source (art not loaded yet in the preview, an unresolvable URL
 * in the bake) just drops its layer — the foil then follows the frame alone
 * there.
 */
export function foilArtLayers({
  layout,
  colorKey,
  art,
  artPosition,
  secondArt,
  secondArtPosition,
}: {
  layout: FrameProfile;
  /** The frame master painted (frameMasterKey) — see-through frames are
   *  keyed by it (artLayersFor). */
  colorKey: string;
  art: FoilArtSource | null;
  artPosition: ArtPosition;
  secondArt?: FoilArtSource | null;
  secondArtPosition?: ArtPosition;
}): FoilArtLayer[] {
  const layers: FoilArtLayer[] = [];
  const focalX = clamp(artPosition?.focalX ?? 0.5, 0, 1);
  const focalY = clamp(artPosition?.focalY ?? 0.5, 0, 1);
  if (art) {
    const { slot, under } = artLayersFor(layout, colorKey, true);
    if (under) layers.push({ ...art, rect: under, focalX, focalY, scale: 1, rotation: 0 });
    layers.push({
      ...art,
      rect: slot,
      focalX,
      focalY,
      scale: clamp(artPosition?.scale ?? 1, 0.5, 4),
      rotation: 0,
    });
  }
  const second = layout.secondFace;
  if (secondArt && second?.artSlot) {
    layers.push({
      ...secondArt,
      rect: second.artSlot,
      focalX: clamp(secondArtPosition?.focalX ?? 0.5, 0, 1),
      focalY: clamp(secondArtPosition?.focalY ?? 0.5, 0, 1),
      scale: clamp(secondArtPosition?.scale ?? 1, 0.5, 4),
      rotation: second.rotation,
    });
  }
  return layers;
}

/** Round to 1/100 px so the markup is stable and compact. */
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * object-fit: cover + object-position focal% + transform: scale(s) with
 * transform-origin focal% — the CSS both renderers apply to an art <img>
 * filling `box` — as an SVG <image> box + transform. Satori's cover math
 * (x = left + p·(boxW − drawnW)) is the CSS spec's.
 */
export function coverPlacement(
  box: { x: number; y: number; width: number; height: number },
  natural: { width: number; height: number },
  focalX: number,
  focalY: number,
  scale: number,
) {
  const s0 = Math.max(box.width / natural.width, box.height / natural.height);
  const width = natural.width * s0;
  const height = natural.height * s0;
  const x = box.x + focalX * (box.width - width);
  const y = box.y + focalY * (box.height - height);
  const ox = box.x + focalX * box.width;
  const oy = box.y + focalY * box.height;
  return {
    x,
    y,
    width,
    height,
    /** scale(s) about (ox, oy) — identity when s = 1. */
    transform: scale === 1 ? undefined : `matrix(${scale} 0 0 ${scale} ${r2(ox * (1 - scale))} ${r2(oy * (1 - scale))})`,
  };
}

/**
 * The same CSS as plain boxes, with no transform left to apply: object-fit
 * crops the cover to the <img> box, then scale(s) about the focal point
 * grows or shrinks that crop. So `box` shows the cover of the SCALED box
 * (`box` scaled by s about the focal point), cut to where the two overlap.
 * `image` is where the whole picture lands, `visible` the part of `box` it
 * paints — all of `box` for s ≥ 1 (coverPlacement's picture, pre-scaled),
 * only the scaled box for s < 1. A ROTATED window (aftermath's sideways
 * second art) is drawn from these numbers in the bake — Satori loses the art
 * of a rotated overflow box (lib/render/card-image.tsx RotatedArtBake) — and
 * in the foil mask, so the two agree.
 */
export function artWindowPlacement(
  box: { x: number; y: number; width: number; height: number },
  natural: { width: number; height: number },
  focalX: number,
  focalY: number,
  scale: number,
) {
  const ox = box.x + focalX * box.width;
  const oy = box.y + focalY * box.height;
  const scaled = {
    x: ox + (box.x - ox) * scale,
    y: oy + (box.y - oy) * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
  const s0 = Math.max(scaled.width / natural.width, scaled.height / natural.height);
  const width = natural.width * s0;
  const height = natural.height * s0;
  const x0 = Math.max(box.x, scaled.x);
  const y0 = Math.max(box.y, scaled.y);
  return {
    image: {
      x: scaled.x + focalX * (scaled.width - width),
      y: scaled.y + focalY * (scaled.height - height),
      width,
      height,
    },
    visible: {
      x: x0,
      y: y0,
      width: Math.min(box.x + box.width, scaled.x + scaled.width) - x0,
      height: Math.min(box.y + box.height, scaled.y + scaled.height) - y0,
    },
  };
}

// The holographic ramp: a pastel-saturated hue cycle along the card
// diagonal (about 1.6 cycles corner to corner), its opacity breathing so
// the bands read as interference rather than a flat wash.
// Peak opacity 0.27 on pure white (the mask scales it down with lightness):
// a pale text box turns a clear pastel rainbow while black text on it keeps
// its contrast (text is drawn above the foil anyway).
const RAINBOW: ReadonlyArray<readonly [offset: number, color: string, opacity: number]> = [
  [0, "#ff6f9c", 0.27],
  [0.08, "#ffb067", 0.21],
  [0.16, "#ffe86a", 0.27],
  [0.25, "#86f2a0", 0.2],
  [0.34, "#62dcff", 0.27],
  [0.43, "#8a8cff", 0.21],
  [0.52, "#dc84ff", 0.27],
  [0.61, "#ff6f9c", 0.2],
  [0.7, "#ffb067", 0.27],
  [0.79, "#ffe86a", 0.21],
  [0.88, "#86f2a0", 0.27],
  [1, "#62dcff", 0.21],
];

// Specular glint: a soft white band across the upper third plus a fainter
// echo low on the card, like a light source catching the sheet.
const GLINT: ReadonlyArray<readonly [offset: number, opacity: number]> = [
  [0, 0],
  [0.22, 0],
  [0.33, 0.2],
  [0.44, 0],
  [0.68, 0],
  [0.75, 0.09],
  [0.82, 0],
  [1, 0],
];

/** A split frame's left half runs this far past the seam, under the right
 *  half (viewBox units) — the etched sheen's SPLIT_OVERLAP, so a fractional
 *  seam never dips the mask. */
const SPLIT_OVERLAP = 2;

/** A finish mask's split (frameSplitFor / partColorSplitFor): the right
 *  colour's image and the seam. `exact` (PartColorSeam.exact — the Room's
 *  seam across its translucent bar and band): NO overlap, and both clip
 *  rects drawn crisp, so each pixel is in exactly one half and the mask's
 *  translucent rows never double at the seam. Shared by EtchedSheen. */
export type SheenSplit = { href: string; atPct: number; axis?: "y"; exact?: true };

/** The seam rects' extra props: crisp edges on an exact seam, nothing
 *  otherwise (every other split's mask is unchanged byte for byte). */
export function seamCut(split: SheenSplit | null | undefined): { shapeRendering?: "crispEdges" } {
  return split?.exact ? { shapeRendering: "crispEdges" } : {};
}

type View = { x: number; y: number; width: number; height: number };

/** The HD card's pixel space (see the header). */
const cardSpace = (landscape: boolean) => (landscape ? { vw: 2100, vh: 1500 } : { vw: 1500, vh: 2100 });

/** A card-% rect in card pixels. */
const rectBox = (rect: Rect, vw: number, vh: number): View => ({
  x: (rect.leftPct / 100) * vw,
  y: (rect.topPct / 100) * vh,
  width: (rect.widthPct / 100) * vw,
  height: (rect.heightPct / 100) * vh,
});

/** The rainbow + glint gradients, in CARD space (userSpaceOnUse over the
 *  whole card, whatever part of it an SVG shows), so every foil layer's
 *  rainbow lines up with the card-wide one. An array of plain elements:
 *  Satori serialises an inline SVG's children itself and takes neither
 *  components nor Fragments there. */
function sheenGradients(id: string, vw: number, vh: number) {
  return [
    <linearGradient key="holo" id={`${id}-holo`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={vw} y2={vh}>
      {RAINBOW.map(([offset, color, opacity]) => (
        <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
      ))}
    </linearGradient>,
    <linearGradient key="glint" id={`${id}-glint`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={vw} y2={vh}>
      {GLINT.map(([offset, opacity]) => (
        <stop key={offset} offset={offset} stopColor="#ffffff" stopOpacity={opacity} />
      ))}
    </linearGradient>,
  ];
}

/** The rainbow + glint over `view`, painted through the `${id}-lum` mask. */
function sheenPaint(id: string, view: View) {
  return (
    <g mask={`url(#${id}-lum)`}>
      <rect x={view.x} y={view.y} width={view.width} height={view.height} fill={`url(#${id}-holo)`} />
      <rect x={view.x} y={view.y} width={view.width} height={view.height} fill={`url(#${id}-glint)`} />
    </g>
  );
}

export function FoilSheen({
  id,
  frameHref,
  art = [],
  region,
  landscape = false,
  width,
  height,
  style,
  split = null,
  overlays = [],
}: {
  /** Unique per rendered instance (SVG ids are document-global). */
  id: string;
  /** The SAME image the face draws on top of the art: the frame (the bake's
   *  PNG data URL, the preview's WebP URL — the frames bucket sends ACAO *),
   *  or, with `region`, a P/T / loyalty plate. */
  frameHref: string;
  /** From foilArtLayers(). */
  art?: FoilArtLayer[];
  /** Draw only this part of the card (the plates, which sit above the text
   *  layers): the SVG covers `region`, `frameHref` fills it, and the
   *  rainbow keeps its card-space position, so the plate's sheen continues
   *  the card's. The caller positions the SVG on that box. */
  region?: Rect;
  landscape?: boolean;
  width: number | string;
  height: number | string;
  style?: CSSProperties;
  /** A two-colour split frame (frameSplitFor): the right colour's image and
   *  the seam. The mask then holds `frameHref` (the LEFT colour's image) left
   *  of the seam and this one right of it — the frame the face painted, so
   *  each wing's sheen follows its own colour (as EtchedSheen does). Never
   *  with `region`: plates stay on the gold "m" key. */
  split?: SheenSplit | null;
  /** The face's anatomy overlays (the crown band, TODO 4.6.0): each image
   *  over its card-% rect, added to the mask after the frame — what the face
   *  shows there — so the crown sparkles like the frame it is drawn over.
   *  Never with `region`. Empty = the mask is exactly as before. */
  overlays?: readonly { href: string; rect: Rect; window?: Rect }[];
}) {
  const { vw, vh } = cardSpace(landscape);
  const seamX = split && !region ? (vw * split.atPct) / 100 : null;
  // A horizontal seam (TODO 4.26: aftermath's lower part): the first image
  // above it, the second below.
  const seamY = split?.axis === "y" && !region ? (vh * split.atPct) / 100 : null;
  // An exact seam (the Room's) meets on one edge, never doubled.
  const overlap = split?.exact ? 0 : SPLIT_OVERLAP;
  const crisp = seamCut(split);
  const pct = (rect: Rect) => rectBox(rect, vw, vh);
  const box = region ? pct(region) : null;
  const view = box
    ? { x: r2(box.x), y: r2(box.y), width: r2(box.width), height: r2(box.height) }
    : { x: 0, y: 0, width: vw, height: vh };
  // Each art layer's window, clip and picture box. A rotated window takes
  // the numbers the bake paints it with (artWindowPlacement), so its mask
  // sits on the drawn art.
  const artBoxes = art.map((layer) => {
    const slot = pct(layer.rect);
    const natural = { width: layer.naturalWidth, height: layer.naturalHeight };
    if (!layer.rotation) {
      const place = coverPlacement(slot, natural, layer.focalX, layer.focalY, layer.scale);
      return { slot, clip: slot, place };
    }
    const { image, visible } = artWindowPlacement(slot, natural, layer.focalX, layer.focalY, layer.scale);
    return { slot, clip: visible, place: { ...image, transform: undefined } };
  });
  return (
    <svg
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      width={width}
      height={height}
      preserveAspectRatio="none"
      aria-hidden
      style={{ position: "absolute", top: 0, left: 0, ...style }}
    >
      <defs>
        {artBoxes.map(({ clip }, i) => (
          <clipPath key={i} id={`${id}-clip${i}`} clipPathUnits="userSpaceOnUse">
            <rect x={r2(clip.x)} y={r2(clip.y)} width={r2(clip.width)} height={r2(clip.height)} />
          </clipPath>
        ))}
        {sheenGradients(id, vw, vh)}
        {seamY !== null ? (
          <clipPath id={`${id}-left`} clipPathUnits="userSpaceOnUse">
            <rect x="0" y="0" width={vw} height={r2(seamY + overlap)} {...crisp} />
          </clipPath>
        ) : seamX !== null ? (
          <clipPath id={`${id}-left`} clipPathUnits="userSpaceOnUse">
            <rect x="0" y="0" width={r2(seamX + overlap)} height={vh} {...crisp} />
          </clipPath>
        ) : null}
        {seamY !== null ? (
          <clipPath id={`${id}-right`} clipPathUnits="userSpaceOnUse">
            <rect x="0" y={r2(seamY)} width={vw} height={r2(vh - seamY)} {...crisp} />
          </clipPath>
        ) : seamX !== null ? (
          <clipPath id={`${id}-right`} clipPathUnits="userSpaceOnUse">
            <rect x={r2(seamX)} y="0" width={r2(vw - seamX)} height={vh} {...crisp} />
          </clipPath>
        ) : null}
        {/* An overlay drawn only inside its window (a masthead's paper piece,
            lib/cards/masthead.ts): clipped in the mask as the face clips it. */}
        {region
          ? null
          : overlays.map((overlay, i) => {
              if (!overlay.window) return null;
              const w = pct(overlay.window);
              return (
                <clipPath key={`ow${i}`} id={`${id}-ow${i}`} clipPathUnits="userSpaceOnUse">
                  <rect x={r2(w.x)} y={r2(w.y)} width={r2(w.width)} height={r2(w.height)} />
                </clipPath>
              );
            })}
        <mask id={`${id}-lum`} maskUnits="userSpaceOnUse" x={view.x} y={view.y} width={view.width} height={view.height}>
          {art.map((layer, i) => {
            const { slot: box, place } = artBoxes[i];
            return (
              // Satori serialises every prop it is given (an undefined one
              // becomes transform="undefined"), so optional attributes are
              // spread in only when present.
              <g
                key={i}
                {...(layer.rotation
                  ? { transform: `rotate(${layer.rotation} ${r2(box.x + box.width / 2)} ${r2(box.y + box.height / 2)})` }
                  : {})}
              >
                <g clipPath={`url(#${id}-clip${i})`}>
                  <image
                    href={layer.href}
                    x={r2(place.x)}
                    y={r2(place.y)}
                    width={r2(place.width)}
                    height={r2(place.height)}
                    preserveAspectRatio="none"
                    {...(place.transform ? { transform: place.transform } : {})}
                  />
                </g>
              </g>
            );
          })}
          {seamX !== null && split ? (
            <g clipPath={`url(#${id}-left)`}>
              <image href={frameHref} x={view.x} y={view.y} width={view.width} height={view.height} preserveAspectRatio="none" />
            </g>
          ) : (
            <image
              href={frameHref}
              x={view.x}
              y={view.y}
              width={view.width}
              height={view.height}
              preserveAspectRatio="none"
            />
          )}
          {seamX !== null && split ? (
            <g clipPath={`url(#${id}-right)`}>
              <image href={split.href} x={view.x} y={view.y} width={view.width} height={view.height} preserveAspectRatio="none" />
            </g>
          ) : null}
          {region
            ? null
            : overlays.map((overlay, i) => {
                const box = pct(overlay.rect);
                const image = (
                  <image
                    key={`overlay${i}`}
                    href={overlay.href}
                    x={r2(box.x)}
                    y={r2(box.y)}
                    width={r2(box.width)}
                    height={r2(box.height)}
                    preserveAspectRatio="none"
                  />
                );
                return overlay.window ? (
                  <g key={`overlay${i}`} clipPath={`url(#${id}-ow${i})`}>
                    {image}
                  </g>
                ) : (
                  image
                );
              })}
        </mask>
      </defs>
      {sheenPaint(id, view)}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Planeswalker ability stripes (owner decision, 2026-09-25 round-2 review).
// The rows paint translucent pale stripes (m15pw: 78 % cream) OVER the
// card-wide sheen, so the ability box kept only a faint trace of the foil.
// On a foil card every row draws FoilStripeSheen between its stripe and its
// badge + text: the same card-space rainbow + glint, masked by the stripe
// itself — a rect in the row's stripe colour, alpha included. With the
// card-wide sheen still showing through the stripe's remaining (1 − alpha),
// that adds up to the luminance mask of what the row shows (stripe over
// art): the rule the rest of the card follows, strongest on pale stripes.
// The badges and ability text are drawn after it, so the ink stays on top
// and the badges keep exactly the foil they had.
// ---------------------------------------------------------------------------

/** The ability rows' boxes in card %: the rules rect cut into the rows both
 *  renderers draw — `rowFractions` from layoutLoyaltyRows
 *  (lib/cards/loyalty-rows.ts), each row's share of the box height. The
 *  rows are contiguous, so the sheens' seams stay continuous. */
export function loyaltyStripeRects(rect: Rect, rowFractions: readonly number[]): Rect[] {
  let topPct = rect.topPct;
  return rowFractions.map((f) => {
    const row = { ...rect, topPct, heightPct: rect.heightPct * f };
    topPct += row.heightPct;
    return row;
  });
}

type FillSheenProps = {
  /** Unique per rendered instance (SVG ids are document-global). */
  id: string;
  /** The layer's box — a row (loyaltyStripeRects) or the rules rect: the SVG
   *  covers it and the rainbow keeps its card-space position, like
   *  FoilSheen's `region`. */
  region: Rect;
  /** The layer's colour, exactly as it is painted (alpha included) — the
   *  mask. */
  fill: string;
  landscape?: boolean;
  width: number | string;
  height: number | string;
  style?: CSSProperties;
};

export function FoilStripeSheen(props: FillSheenProps) {
  return fillSheen(props);
}

// ---------------------------------------------------------------------------
// Translucent rules backdrops (TODO 4.31). A frame whose rules box is a
// cut-out over the art paints a translucent backdrop behind the text
// (`rules.backdropHex`: m15pw's box for a card that isn't a planeswalker with
// ability rows, the token / Alpha token / Anime / Expedition scrims) — above
// the card-wide sheen, which then only showed through the backdrop's
// (1 − alpha), exactly as the ability stripes did. A foil card draws
// FoilBackdropSheen inside the backdrop, under the watermark and the text:
// the stripes' sheen, masked by the backdrop colour. On m15pw's 72 % cream
// box that is the clear pastel rainbow a pale text box shows elsewhere; on
// the dark scrims (luminance ≈ 0.03 at 50–72 %) the mask is nearly black —
// dark ink swallows the foil — so they gain at most a level or two.
// ---------------------------------------------------------------------------

export function FoilBackdropSheen(props: FillSheenProps) {
  return fillSheen(props);
}

/** The card-space rainbow + glint over one translucent layer, masked by the
 *  layer's own colour. Two exported names so each layer can be isolated in
 *  tests; one body. */
function fillSheen({ id, region, fill, landscape = false, width, height, style }: FillSheenProps) {
  const { vw, vh } = cardSpace(landscape);
  const box = rectBox(region, vw, vh);
  const view = { x: r2(box.x), y: r2(box.y), width: r2(box.width), height: r2(box.height) };
  return (
    <svg
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      width={width}
      height={height}
      preserveAspectRatio="none"
      aria-hidden
      style={{ position: "absolute", top: 0, left: 0, ...style }}
    >
      <defs>
        {sheenGradients(id, vw, vh)}
        <mask id={`${id}-lum`} maskUnits="userSpaceOnUse" x={view.x} y={view.y} width={view.width} height={view.height}>
          <rect x={view.x} y={view.y} width={view.width} height={view.height} fill={fill} />
        </mask>
      </defs>
      {sheenPaint(id, view)}
    </svg>
  );
}
