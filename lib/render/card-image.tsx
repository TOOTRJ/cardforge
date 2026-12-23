// Server-side card renderer. Satori + sharp through lib/render/satori-png.ts
// (next/og's ImageResponse pipeline without its render-time Google Fonts /
// Twemoji fetches) so the same card produces a PNG you can:
//   * serve as <meta og:image="..."> on public card pages, and
//   * upload to the card-renders bucket on save / download.
//
// This mirrors the live preview (components/cards/card-preview.tsx) exactly:
// both read the per-frame layout profile (lib/cards/template-layout.ts) and
// position every region at the same card-relative percent coordinates. The
// preview scales fonts with `cqw` container units; here we scale them by the
// card's known pixel width — same fractions, identical result.
//
// Satori has limited CSS support: no Tailwind, no container queries, no
// animations. Every style is inline + hex-coded, every multi-child element
// declares `display: flex`.

import { pngImageResponse } from "@/lib/render/satori-png";
import type { SatoriNode } from "satori";
import { cloneElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { cardCornerRadiusPx, type CardCornerFills } from "@/lib/cards/card-corner";
import { squareCornerFills } from "@/lib/frames/square-corners";
import type { CardCorners } from "@/lib/cards/output-corners";
import { foilMaskSource, imageNaturalSize, resolveRenderableImage } from "@/lib/render/art-source";
import { cardStation } from "@/lib/cards/station-layout";
import { cardClassCase } from "@/lib/cards/class-layout";
import { cardDungeon, dungeonFloorPath } from "@/lib/cards/dungeon-layout";
import { cardLeveler } from "@/lib/cards/leveler-layout";
import { cardMutate } from "@/lib/cards/mutate-layout";
import { cardPrototype, cardPrototypeLayout, prototypeBoxRulesText, prototypeCostPiecePath } from "@/lib/cards/prototype-layout";
import { outlineRadiusPx, outlineStrokeCopies, type TextOutline } from "@/lib/cards/text-outline";
import {
  NAME_COST_GAP_PCT,
  bandMarkupOptions,
  fitSplitTypeSizePct,
  fitTypeLineBand,
  inlineSymbolPullPct,
  measuredLinePx,
  secondFaceLineSizes,
} from "@/lib/cards/render-tiers";
import { endAlignedStatKeepOut, fitStatSizePct, ptValue, statKernEm } from "@/lib/cards/stat-fit";
import { flipsideStrip, type FlipsideLine } from "@/lib/cards/flipside-strip";
import { orientationFromAspect, type CardOrientation } from "@/lib/cards/typography";
import {
  adventureRulesLayout,
  hasRulesLines,
  mainRulesLayout,
  rulesDraw,
  reminderBandLayout,
  fuseBarLayout,
  rulesWordText,
  secondFaceRulesLayout,
  type RulesDraw,
} from "@/lib/cards/rules-box";
import { drawsRulesBackdrop } from "@/lib/cards/rules-backdrop";
import { tokenize, tokenSuffix } from "@/components/cards/mana-cost-glyphs";
import { costArcPlacements, inlineBrushFooterLine, typeIconInk, typeIconSuffix, type CostArcSlot, type TypeIconSlot } from "@/lib/cards/future-frame";
import { ROSE_STAR_PATH, SET_MARK_GEM_PATH, SET_MARK_RING, SET_MARK_STAR_PATH } from "@/lib/brand/geometry";
import { RARITY_INK, RARITY_SET_MARK } from "@/lib/brand/constants";
import {
  pipOverrideForSuffix,
  pipOverrideForToken,
  pipOverridesNamedIn,
  type PipOverrides,
} from "@/lib/pips/override";
import { type RulesItem } from "@/lib/cards/rules-text";
import {
  FRAME_SPLIT_OVERLAP_PX,
  frameColorKeysFor,
  frameMasterKey,
  cardFrameSplit,
  partFactsOfBackFace,
  partSeamKeysFor,
  pickFrameColorKey,
} from "@/components/cards/frame-layer";
import {
  displayLine,
  footerArtistLine,
  hasRulesBoxText,
  normalizeFrameTemplate,
  showsDefense,
  showsLoyalty,
  printsPowerToughness,
  slotLine,
  splitTypeLine,
  type LoyaltyAbility,
} from "@/lib/cards/card-display";
import {
  resolveLoyaltyRows,
  resolveSagaChapters,
} from "@/lib/cards/face-content";
import { resolveSagaCreature } from "@/lib/cards/saga-creature";
import {
  basicLandManaKey,
  resolveWatermark,
  watermarkHeightFraction,
  watermarkInk,
  watermarkOpacity,
} from "@/lib/cards/watermark";
import { plainLandMasterDrawn } from "@/lib/cards/frame-color-key";
import { getWatermarkDataUrl } from "@/lib/render/card-frames";
import {
  BASIC_SYMBOL_DISC_FILL,
  BASIC_SYMBOL_GLYPH_SCALE,
  BASIC_SYMBOL_HALO,
  BASIC_SYMBOL_INK,
  basicSymbolAssetPath,
  basicSymbolAssetPaths,
  basicSymbolBox,
  basicSymbolFor,
  basicSymbolGlyphSizePct,
  type BasicSymbolPlan,
} from "@/lib/cards/basic-symbol";
import { KEYRUNE_DEFAULT_GLYPH, cardFonts, getKeyruneCodepoint, getManaCodepoint } from "@/lib/render/card-fonts";
import { costPipGapPx, discShadowCss, discShadowPx, inlineSymbolStyle, symbolStyle, symbolStyleOf, type SymbolStyleSpec } from "@/lib/cards/symbol-style";
import { SNOW_FLAKE_MITRE, drawsManaGem, manaGemSpec, pictureSocket, pipRisePx, symbolImagePathsIn, type ManaGemHalf, type ManaGemSpec, type SnowFlakeSpec } from "@/lib/cards/mana-gem";
import { FOOTER_BRUSH_PATH, FOOTER_BRUSH_VIEWBOX } from "@/lib/cards/footer-brush";
import { smallCapsRowEm, smallCapsRunBox, smallCapsRuns, smallCapsSlantReachEm, smallCapsStyledRuns } from "@/lib/cards/small-caps";
import { SLANT_STYLE, bandSegments, segmentsOfCut, styledLine } from "@/lib/cards/styled-line";
import { stripTextMarkup, type MarkupSegment } from "@/lib/cards/text-markup";
import { backTitleMarkupOf, drawnBackTypeLine, drawnTypeLine, titleMarkupOf, withLiteralMarkup } from "@/lib/cards/markup-card";
import { BRAND_FACE, TYPE_FACES, faceOf, footerFace, slotFace, type TypeFace } from "@/lib/cards/type-faces";
import { displayRunPx } from "@/lib/render/satori-text";
import { collectorLayout, type CollectorLayout, type CollectorMarkAnchor } from "@/lib/cards/collector-layout";
import {
  COLOR_INDICATOR,
  COLOR_INDICATOR_VIEW,
  colorIndicatorBox,
  colorIndicatorFills,
  colorIndicatorOutlineRadius,
  colorIndicatorWedges,
  drawsColorIndicator,
  typeRectWithIndicator,
} from "@/lib/cards/color-indicator";
import { holoStampArtOf } from "@/lib/cards/holo-stamp-art";
import { resolveMasthead, type MastheadPiece } from "@/lib/cards/masthead";
import { COLLECTOR_FACES } from "@/lib/cards/collector-metrics";
import {
  COLLECTOR_BRUSH_PATH,
  COLLECTOR_BRUSH_VIEWBOX,
  COLLECTOR_STAR_PATH,
  COLLECTOR_STAR_VIEWBOX,
} from "@/lib/cards/collector-line";
import {
  setSymbolDrawnPx,
  setSymbolSize,
  setSymbolSource,
} from "@/lib/cards/set-symbol-size";
import {
  getFrameAssetDataUrl,
  getFrameDataUrl,
  getFrameOverlayDataUrl,
  TRANSPARENT_PIXEL,
  getPlateDataUrlForPath,
  plateAssetPath,
  preloadFrame,
  preloadFrameAssets,
} from "@/lib/render/card-frames";
import {
  plateKeyFor,
  frameLayerOverlays,
  resolveFrameOverlays,
  resolveHoloStamp,
  resolveTwoColor,
} from "@/lib/cards/anatomy";
import {
  BRAND_MARK_PILL,
  bakeShadowCss,
  bandTextStyle,
  rulesInkHex,
  shadowDrawsAsCopies,
  brandMarkLayout,
  footerInk,
  textShadowCopies,
  loyaltyBadgeAssetFor,
  slotInk,
  slotTextDy,
  type FrameProfile,
  type Rect,
  type SlotAlign,
  type StatSlot,
  artLayersFor,
  unturnedRect,
  type FlipsideSlots,
  type TextSlot,
  type TypeLineSplit,
  type TextShadowCopy,
  setSymbolKeylineOf,
} from "@/lib/cards/template-layout";
import { resolveFrameProfile } from "@/lib/cards/profile-override";
import { EtchedSheen } from "@/lib/cards/etched-finish";
import {
  FoilBackdropSheen,
  FoilSheen,
  FoilStripeSheen,
  artWindowPlacement,
  foilArtLayers,
  loyaltyStripeRects,
  type FoilArtSource,
} from "@/lib/cards/foil-finish";
import {
  lastLoyaltyStripeHex,
  layoutProfileLoyaltyRows,
  rowsStampKeepOut,
  loyaltyBadgesDrawing,
  loyaltyRowsDrawing,
  loyaltyRowsFootRect,
  loyaltyRowsRect,
  stripeRectOf,
  type LoyaltyRowsLayout,
} from "@/lib/cards/loyalty-rows";
import {
  gapBefore,
  hangIndentPx,
  rulesTargetFor,
  type RulesBlock,
  type RulesLayout,
  type RulesMetrics,
  type RulesTarget,
} from "@/lib/cards/rules-layout";
import {
  profileSagaRail,
  sagaRailAssetPaths,
  sagaRailDrawing,
  sagaRailPieces,
  type ChapterSlot,
  type SagaRailDrawing,
} from "@/lib/cards/saga-rail";
import { fitTitleBand, titleBandGapPct } from "@/lib/cards/title-band";
import { FULL_CARD_RECT, nicknameLineSlot, resolveNickname } from "@/lib/cards/nickname";
import { inkWashPieces } from "@/lib/cards/ink-wash";
import { withSelfNames } from "@/lib/cards/self-name";
import { cardFuseBarText, withFuseBarHalves } from "@/lib/cards/fuse";
import {
  BRAND_MARK_LIGHT_INK,
  BRAND_MARK_LIGHT_SHADOW,
  copyrightSlotBox,
  copyrightSlotLayout,
  unturnedCardBox,
  type CopyrightMarkInk,
  type CopyrightSlotLayout,
} from "@/lib/cards/copyright-slot";
import { flavorBarArt } from "@/lib/cards/flavor-bar";
import type { WhiteBorderMedium } from "@/lib/cards/white-border";
import { cardBorderCorners, cardBorderDataUrl, cardBorderFrameDyPx, cardBorderRectIn, cardBorderRgb, resolveCardBorder } from "@/lib/cards/card-border";
import { listStampDataUrl, resolveListStamp } from "@/lib/cards/list-stamp";
import type { CardPreviewData } from "@/components/cards/card-preview";
import type { CardBackFace, ColorIdentity, Rarity } from "@/types/card";
import { clamp } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Sizing presets — 5:7 card aspect ratio, matching the live preview.
// "default" suits OG/social previews; "hd" is the user-facing download.
// ---------------------------------------------------------------------------

export const RENDER_PRESETS = {
  default: { width: 750, height: 1050 },
  hd: { width: 1500, height: 2100 },
} as const;

export type RenderPreset = keyof typeof RENDER_PRESETS;

/**
 * The output's corner (TODO 3.26, one radius — lib/cards/card-corner.ts;
 * the choice — lib/cards/output-corners.ts):
 *
 *   "round"  — renderCardImage's default, and every DISPLAY bake: the card's
 *              rounded corner is cut into the PNG's alpha at
 *              cardCornerRadiusPx (64.5 px at HD in both orientations), RGB
 *              kept — the shape the CSS clip draws, so the stored PNG is the
 *              card wherever it is shown unclipped (raw OG, oEmbed, Google
 *              Images, the download).
 *   "square" — print (the PDF card and sheets, the deck export) and the
 *              square PNG: the full rectangle, opaque. The same render, cut
 *              round and then squared again (lib/cards/card-corner.ts
 *              squareCardCorners): outside the arc each corner shows its
 *              border colour — the border black (#000, owner decision
 *              2026-09-27), or the root's #101015 where the master's edge
 *              band is see-through (the rings) — or, where art or frame
 *              design runs into the corner, what was drawn there
 *              (squareCornerFillsOf, lib/frames/square-corners.ts).
 */
export type { CardCorners };

// Real-card rarity inks for the set symbol — the SAME table the preview's
// components/cards/set-symbol.tsx reads (lib/brand/constants RARITY_INK), so
// a stored PNG and the editor agree on every rarity (uncommon used to be a
// different grey here).
const RARITY_SET_SYMBOL_COLOR: Record<Rarity, string> = RARITY_INK;

// Which face a text is set in is decided by ONE resolver both renderers
// read (lib/cards/type-faces.ts, TODO 4.8.0): slotFace(slot) for a slot that
// carries `font`, faceOf(profile, role) for a role without one, BRAND_FACE
// for the pipglyph.com mark. No site here names a display family itself.
// Rules / flavor / walker-row / saga text is the body face — MPlantin, the
// one lib/cards/rules-layout.ts lays every line out in.
const BODY_FONT = TYPE_FACES.body.bakeFamily;
// The collector line's face (TODO 4.9b; registered after MPlantin and before
// Keyrune by cardFonts, never last — lib/render/card-fonts.ts says why).
const COLLECTOR_FONT = '"CollectorLine"';

/** A collector run's face as the bake sets it: the family, its registered
 *  weight and the hhea ascent its baseline is placed by (the preview's
 *  collectorFaceStyle twin; the ascents are the collector layout's own
 *  table, lib/cards/collector-metrics.ts). */
function collectorFaceBake(face: "collector" | "display" | "body"): { fontFamily: string; fontWeight: number; ascent: number } {
  return face === "collector"
    ? { fontFamily: COLLECTOR_FONT, fontWeight: 500, ascent: COLLECTOR_FACES.collector.ascent }
    : face === "display"
      ? { fontFamily: TYPE_FACES.display.bakeFamily, fontWeight: 600, ascent: COLLECTOR_FACES.display.ascent }
      : { fontFamily: TYPE_FACES.body.bakeFamily, fontWeight: 400, ascent: COLLECTOR_FACES.body.ascent };
}

// ---------------------------------------------------------------------------
// Geometry helpers — shared shape with the live preview's rectStyle(), but
// font sizes resolve to px against the known card width.
// ---------------------------------------------------------------------------

/** The facts one card's anatomy depends on (lib/cards/anatomy.ts) — the
 *  preview's face fields. */
function anatomyFactsOf(card: CardPreviewData) {
  return {
    colors: card.colorIdentity as ColorIdentity[] | undefined,
    cost: card.cost,
    cardType: card.cardType,
    supertype: card.supertype,
    // The icon rider's family and this face's role (TODO 5.1a); the modal
    // strip rider's key, the other face's (TODO 5.1c).
    dfc: card.dfc ? { role: card.dfc.role, icon: card.dfc.icon, stripKey: card.dfc.otherFace.stripKey } : null,
    // The holofoil stamp's "auto" reads the rarity (TODO 4.9c).
    rarity: card.rarity,
    // The second part's own colour (TODO 4.26): the Prepare page overlay.
    part: partFactsOfBackFace(card.backFace),
  };
}

/** The profile a face is drawn with (TODO 5.1a, lib/cards/color-indicator.ts):
 *  on a body that declares the colour-indicator dot, a coloured identity
 *  draws it and the type line starts past it — the preview's twin. */
function layoutForFace(profile: FrameProfile, card: Pick<CardPreviewData, "colorIdentity">): FrameProfile {
  return drawsColorIndicator(profile.indicator, card.colorIdentity)
    ? { ...profile, type: { ...profile.type, rect: typeRectWithIndicator(profile.type.rect) } }
    : profile;
}

/** The overlays a finish masks with: the ones the card actually drew. */
function drawnOverlays(overlays: readonly { href: string | null; rect: Rect }[]): { href: string; rect: Rect }[] {
  return overlays.flatMap((overlay) => (overlay.href ? [{ href: overlay.href, rect: overlay.rect }] : []));
}

function slotBox(rect: Rect) {
  return {
    position: "absolute" as const,
    top: `${rect.topPct}%`,
    left: `${rect.leftPct}%`,
    width: `${rect.widthPct}%`,
    height: `${rect.heightPct}%`,
  };
}

function fpx(sizePct: number, cardWidth: number): number {
  return Math.round(sizePct * cardWidth);
}

/** TextSlot.dy (TODO 4.20): the slot's text span — never its band, pips or
 *  set symbol — moved vertically by the whole px nearest dy × width
 *  (negative = up), as CostGlyphs moves the pips by costDy; a measured line
 *  the fit shrank to `drawnSizePct` (its whole-px size) also keeps its
 *  baseline (slotTextDy). Front-face title and type line only; the
 *  preview's textDy twin translates by the same dy in cqw. */
function textDyBake(slot: TextSlot, cardWidth: number, drawnSizePct = slot.sizePct): { transform?: string } {
  const dyPct = slotTextDy(slot, drawnSizePct);
  const dy = dyPct ? fpx(dyPct, cardWidth) : 0;
  return dy ? { transform: `translate(0px, ${dy}px)` } : {};
}

/** A stat value's font size in px (TODO 3.18): the profile size, rounded as
 *  every slot is, when the value fits its face; otherwise the preview's
 *  fitStatSizePct() rounded DOWN — rounding up could push its ink past the
 *  face again. */
function statPx(
  slot: StatSlot,
  value: string,
  orientation: CardOrientation,
  cardWidth: number,
  upsideDown = false,
): number {
  const fitted = fitStatSizePct(slot, value, orientation, upsideDown);
  return fitted < slot.sizePct ? Math.floor(fitted * cardWidth) : fpx(slot.sizePct, cardWidth);
}

function vJustify(align: SlotAlign | undefined): string {
  return align === "center"
    ? "center"
    : align === "end"
      ? "flex-end"
      : "flex-start";
}


// MPlantin (the bake's body font) has no U+2212 MINUS SIGN glyph and Satori has
// no font fallback, so a raw "−2:" loyalty ability would lose its sign. Map it
// to a hyphen-minus, which the font does have. (The em-dash in type lines is
// fine — MPlantin includes it.)
function bakeText(text: string): string {
  return text.replace(/−/g, "-");
}

/** One half of a two-colour split frame: the full-card PNG shifted inside an
 *  overflow:hidden box spanning columns [x0, x1). Whole-pixel box edges, so
 *  Satori cuts the seam hard — the bake's form of FrameLayer's clip-path. */
/** One masthead piece (lib/cards/masthead.ts): its image at its own box,
 *  clipped to its window — every edge on an even HD px, so whole at 750.
 *  The preview's MastheadPieceLayer twin. */
function MastheadPieceBake({ piece, href, width, height }: { piece: MastheadPiece; href: string; width: number; height: number }) {
  const box = (rect: MastheadPiece["rect"]) => ({
    left: Math.round((rect.leftPct / 100) * width),
    top: Math.round((rect.topPct / 100) * height),
    width: Math.round((rect.widthPct / 100) * width),
    height: Math.round((rect.heightPct / 100) * height),
  });
  const win = box(piece.window);
  const img = box(piece.rect);
  return (
    <div style={{ position: "absolute", ...win, overflow: "hidden", display: "flex", zIndex: 5 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={href}
        alt=""
        style={{ position: "absolute", left: img.left - win.left, top: img.top - win.top, width: img.width, height: img.height, objectFit: "fill" }}
      />
    </div>
  );
}

/** A window onto a full-card frame master (TODO 6.3a: the crown's feet
 *  beside a borderless nickname plate): the master at the card's own box,
 *  clipped to the window — every edge on an even HD px. The preview's
 *  FrameWindowLayer twin. */
function FrameWindowBake({ href, window, width, height }: { href: string; window: Rect; width: number; height: number }) {
  // Each EDGE rounded (never a size), half a px UP whatever the float
  // error (237 HD px is 118.4999… at 750), so windows that tile at HD tile
  // at 750 px too — no row drawn twice, none left out.
  const edge = (pct: number, size: number) => Math.round((pct / 100) * size + 1e-6);
  const left = edge(window.leftPct, width);
  const top = edge(window.topPct, height);
  const win = {
    left,
    top,
    width: edge(window.leftPct + window.widthPct, width) - left,
    height: edge(window.topPct + window.heightPct, height) - top,
  };
  return (
    <div style={{ position: "absolute", ...win, overflow: "hidden", display: "flex", zIndex: 5 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={href} alt="" style={{ position: "absolute", left: -win.left, top: -win.top, width, height, objectFit: "fill" }} />
    </div>
  );
}

function FrameSlice({
  src,
  x0,
  x1,
  width,
  height,
  axisY = false,
}: {
  src: string;
  x0: number;
  x1: number;
  width: number;
  height: number;
  /** [x0, x1) are ROWS (a horizontal seam, TODO 4.26: aftermath). */
  axisY?: boolean;
}) {
  return (
    <div
      style={{
        position: "absolute",
        top: axisY ? x0 : 0,
        left: axisY ? 0 : x0,
        width: axisY ? width : x1 - x0,
        height: axisY ? x1 - x0 : height,
        overflow: "hidden",
        display: "flex",
        zIndex: 5,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        style={{
          position: "absolute",
          top: axisY ? -x0 : 0,
          left: axisY ? 0 : -x0,
          width,
          height,
          objectFit: "fill",
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Card JSX
// ---------------------------------------------------------------------------

function CardImage({
  card: cardAsHanded,
  width,
  height,
  brandMark,
  watermarkText,
  foilArt,
  secondArtSize,
  omitArt = false,
  whiteBorderMedium = "screen",
}: {
  card: CardPreviewData;
  width: number;
  height: number;
  /** The free-tier pipglyph.com BRAND mark (billing-gated) — distinct from
   *  card.watermark, the user's design watermark behind the rules text. */
  brandMark: boolean;
  /** The owner's custom footer mark (paid perk). Prints in the footer-right
   *  slot where the hardcoded "PipGlyph" used to sit; null = blank. */
  watermarkText: string | null;
  /** Foil only: the art copies the foil's luminance mask redraws (see
   *  foilMaskSource) — resolved up front because they need sharp (async). */
  foilArt?: { art: FoilArtSource | null; secondArt: FoilArtSource | null };
  /** A rotated second art window's picture size (imageNaturalSize) — the
   *  bake places that art in px (RotatedArtBake). */
  secondArtSize?: { width: number; height: number } | null;
  /** A PRINT layer (lib/render/card-print.ts, TODO 6.10): the card's art
   *  (its window and the under-frame copy) is left out and the root is
   *  see-through; each empty art box carries printArtMarker's data-* props
   *  so the print path can composite the full-resolution art under this
   *  layer with the same fit. Off for every stored/display render. */
  omitArt?: boolean;
  /** Which white a white-bordered card draws (lib/cards/white-border.ts):
   *  "print" only from lib/render/card-print.ts. (The gold border, TODO
   *  4.69, is one gold in both.) */
  whiteBorderMedium?: WhiteBorderMedium;
  /** NEVER rendered — Satori's image preload list (see renderCardImage). */
  children?: React.ReactNode;
}) {
  const template = normalizeFrameTemplate(cardAsHanded.frameStyle?.template, cardAsHanded);
  const layout = layoutForFace(resolveFrameProfile(template, cardAsHanded.profileOverrides), cardAsHanded);
  // CARDNAME / `~` (TODO 6.2, lib/cards/self-name.ts): the tokens drawn as
  // the name the title bar prints, before anything reads the text — the
  // preview's twin. The very same object for a card without one.
  // Italic text (lib/cards/markup-card.ts): a card migration 0219 flagged
  // prints its stars as typed — one step, before anything reads a text.
  const named = withSelfNames(withLiteralMarkup(cardAsHanded), layout);
  // The fuse bar (TODO 4.7's fuse, lib/cards/fuse.ts): on a frame with one,
  // the card's Fuse line prints once in the bar and each half's box leaves
  // it out — the preview's twin. The very same object on every other frame.
  const fuseBarWords = cardFuseBarText(named, layout);
  const card = withFuseBarHalves(named, layout);
  // The frame's symbol style — one resolution per render, handed to every
  // pip this card draws (TODO 4.8.0).
  const symbols = symbolStyleOf(layout);
  const markLayout = brandMarkLayout(layout);
  // The colour-indicator dot's fills (TODO 5.1a) — none on every other body.
  const indicatorFills = drawsColorIndicator(layout.indicator, card.colorIdentity) ? colorIndicatorFills(card.colorIdentity) : [];
  // A textless frame (TODO 3.24) prints no type line and no text box — but
  // the full-art token's textless height keeps its type line (4.48,
  // FrameProfile.textlessTypeLine).
  const textless = Boolean(layout.textless);
  // …and a DUNGEON prints none at all (TODO 4.86: the word "Dungeon" is
  // never printed; its data still says it — buildTypeLine).
  const hidesTypeLine = (textless && !layout.textlessTypeLine) || Boolean(layout.dungeon);
  const finish = card.frameStyle?.finish ?? "regular";
  const isFoil = finish === "foil";
  const isEtched = finish === "etched";
  const isShowcase = finish === "showcase";

  // The card's colour (plates, watermark tint) and the frame master it
  // paints — the same, but where the profile dresses a colour by type:
  // Alpha's colourless artifact paints the artifact card "a" (frameMasterKey,
  // the preview's twin).
  const colorKey = pickFrameColorKey(
    card.colorIdentity as ColorIdentity[] | undefined,
  );
  const masterKey = frameMasterKey(
    layout,
    card.colorIdentity as ColorIdentity[] | undefined,
    card,
    card.frameStyle,
  );
  // The watermark's tint follows the master a two-colour Expedition paints
  // (its plain land `c`, TODO 4.11); the card's colour key everywhere else.
  const watermarkKey = plainLandMasterDrawn(layout, card.frameStyle, card.colorIdentity as ColorIdentity[] | undefined)
    ? "c"
    : colorKey;
  // The two-colour look's stat plate and the anatomy overlays (the crown
  // band) — the preview's twins (lib/cards/anatomy.ts). Nothing until a
  // profile declares pair masters / an overlay and the card's switch is on.
  const plateKey = plateKeyFor(colorKey, resolveTwoColor(layout, card.frameStyle, anatomyFactsOf(card)), layout, card);
  // (The fuse bar's fade reads the per-part colour seam's two masters,
  // TODO 4.7's fuse — the split drawn below, from the same answer.)
  const partSeam = partSeamKeysFor(layout, card.colorIdentity as ColorIdentity[] | undefined, card, card.frameStyle, partFactsOfBackFace(card.backFace));
  const allOverlays = resolveFrameOverlays(layout, card.frameStyle, { ...anatomyFactsOf(card), colorKey, partSeam }).map(
    (overlay) => ({ ...overlay, href: getFrameOverlayDataUrl(overlay.path) }),
  );
  // A coloured border (TODO 4.30 white, 4.69 gold): one inline SVG over the
  // master's black border — the preview's twin, the same bytes
  // (lib/cards/card-border.ts); null on every card whose border is black or
  // whose frame declares that colour nowhere.
  const cardBorder = resolveCardBorder(layout, card.frameStyle);
  // A print file draws the white pure white, a display surface the
  // off-white (owner 2026-10-12; `whiteBorderMedium`, set by the print path
  // alone); the gold is one gold in both.
  // (The 2015 frame's silver follows a legendary crown's outline, TODO 4.78.)
  const crownDrawn = allOverlays.some((overlay) => overlay.anatomy === "crown");
  const borderHref = cardBorder ? cardBorderDataUrl(cardBorder, layout.orientation === "landscape", whiteBorderMedium, crownDrawn) : null;
  // The 1993 frame's white border moves the frame — and everything drawn on
  // it — DOWN (TODO 4.30b, cardBorderFrameDyPx: Unlimited's frame sits
  // lower on the card than Alpha's), in whole px of this render (6 at HD, 3
  // at 750): the face is drawn in one wrapper that far down (shiftedFace),
  // and the border, inside it, that far back up — so it stays on the card's
  // edge. 0 on every other card, whose tree is untouched.
  const frameDy = Math.round((cardBorderFrameDyPx(cardBorder) * width) / (layout.orientation === "landscape" ? 2100 : 1500));
  const borderMaskOverlays = borderHref ? [{ href: borderHref, rect: cardBorderRectIn((frameDy / height) * 100) }] : [];
  // The List's stamp (TODO 4.76): one inline SVG — the symbol, over its
  // black tab on the old frames — drawn with the holofoil oval, above both
  // sheens; the preview's twin, the same bytes (lib/cards/list-stamp.ts).
  // Null on every card whose switch is off, whose frame declares none, or
  // that is drawn with a coloured border.
  const listStamp = resolveListStamp(layout, card.frameStyle);
  const listStampHref = listStamp ? listStampDataUrl(listStamp) : null;
  // The holofoil stamp (TODO 4.9c): its notch is one of the overlays above;
  // the oval is our bitmap, drawn over the sheens (never inside the foil
  // mask) at the same rect the preview stretches it over, and its arch is a
  // keep-out for the rules box while it is drawn — the preview's twins.
  const holoStamp = resolveHoloStamp(layout, card.frameStyle, { ...anatomyFactsOf(card), colorKey });
  // The frame layer's overlays: all of them but a notch drawn ABOVE the
  // ability rows (the borderless walkers, TODO 4.9d), which is drawn after
  // the rules layer instead (aboveRowsNotch) — the preview's twin.
  const overlays = frameLayerOverlays(allOverlays, holoStamp);
  const aboveRowsNotch = holoStamp?.aboveRows ? (allOverlays.find((o) => o.anatomy === "holoStamp") ?? null) : null;
  // A two-colour Dragon Wing card draws BOTH colours' frames split down the
  // seam (FrameProfile.twoColorSplit); the plates keep colorKey ("m").
  // A split / aftermath card with its parts in their own colours (TODO
  // 4.26, FrameProfile.partColorSeam) draws its second part's master past
  // its seam the same way — aftermath's on a horizontal seam. A crowned
  // borderless card under its nickname plate (TODO 6.3a) paints its crowned
  // master above the plate's top and its plain master below.
  const frameSplit = cardFrameSplit(
    layout,
    card.colorIdentity as ColorIdentity[] | undefined,
    card,
    card.frameStyle,
    partFactsOfBackFace(card.backFace),
    card.nickname,
  );
  const frameDataUrl = getFrameDataUrl(template, frameSplit?.leftKey ?? masterKey);
  const splitDataUrl = frameSplit ? getFrameDataUrl(template, frameSplit.rightKey) : null;
  // Whole pixels: the seam is a hard edge in both renderers.
  const splitAxisY = frameSplit?.axis === "y";
  const splitX = frameSplit ? Math.round(((splitAxisY ? height : width) * frameSplit.atPct) / 100) : 0;
  // The mask's split, on the seam's axis. An `exact` seam (the Room's,
  // across its translucent bar and band) is cut with no overlap, in the
  // masks on the very pixel boundary the frame's halves meet at (`splitX`).
  const maskSplit =
    frameSplit && splitDataUrl
      ? {
          href: splitDataUrl,
          atPct: frameSplit.exact ? (splitX * 100) / (splitAxisY ? height : width) : frameSplit.atPct,
          ...(splitAxisY ? { axis: "y" as const } : {}),
          ...(frameSplit.exact ? { exact: true as const } : {}),
        }
      : null;
  // Per-frame-master footer ink — the same footerInk() the preview resolves
  // (outlined when the profile prints it on the art, footerOnArt).
  const footerInkResolved = layout.footer ? footerInk(layout.footer, masterKey, layout) : null;
  // The artist line, or null: a footer that omits the credit of a card with
  // no artist (TextSlot.noArtist, the 1993 frame) draws no footer line.
  // (A dungeon credits the maker's own picture only — TODO 4.86, Q6: its
  // stone floor is the frame's.)
  const footerArtist = footerArtistLine(layout.footer, layout.dungeon && !card.artUrl ? null : card.artistCredit);
  // …and the name's and type line's (the text spans only, not the pips or
  // the set symbol) — the preview's bandTextStyle() twins.
  const titleInk = bakeBandTextStyle(bandTextStyle(layout.title, masterKey), width);
  const typeInk = bakeBandTextStyle(bandTextStyle(layout.type, masterKey), width);

  // No bake-only truncation: titles up to the validated 120 chars ellipsize
  // in the band exactly as the preview does.
  const cardName = card.title?.trim() || "Untitled Card";
  // The nickname (TODO 6.3, lib/cards/nickname.ts): on a frame that
  // declares the plate it takes the title bar, and the card's own name goes
  // on the plate — the preview's twin. Null for every card without one.
  // The name's italic words (cards.title_markup, lib/cards/text-markup.ts):
  // null for a card without (the plain name, exactly as ever) — the
  // preview's twin. On a frame that prints the nickname they are the
  // plate's (upright in its italic), the title bar printing the nickname.
  const nameSegments = card.title?.trim() ? bandSegments(titleMarkupOf(card)) : null;
  const nicknameDrawn = resolveNickname(layout, card.nickname, cardName, masterKey, card.frameStyle, nameSegments);
  const title = nicknameDrawn ? nicknameDrawn.titleText : cardName;
  const titleSegments = nicknameDrawn ? null : nameSegments;
  const nicknamePieces = nicknameDrawn?.plate ? [nicknameDrawn.plate] : [];
  // The frame's ink wash (TODO 4.36 part B, lib/cards/ink-wash.ts): our own
  // inline SVGs over the art — printed frame, drawn right after the frame
  // and in both finish masks; none on every frame without one. The
  // preview's InkWash twin.
  const inkWash = inkWashPieces(layout.inkWash);
  // The name line's band, and — on an on-art line (TODO 4.36b: the
  // source-material frame's) — its stroke copies under it, as the name's
  // (bandTextCopies): the preview's BandSlot outline layer.
  const nicknameLine = nicknameDrawn ? nicknameLineSlot(nicknameDrawn) : null;
  const nicknameLineCopies = nicknameLine ? (bandTextCopies(nicknameLine, width) ?? []) : [];
  // …and on a crowned borderless card, the crown's two feet the master's
  // cut takes back: windows onto that crowned master itself (TODO 6.3a),
  // drawn right after the frame and first in both finish masks.
  const crownFeetPieces = nicknameDrawn ? nicknameDrawn.crownFeet.map((window) => ({ href: frameDataUrl, rect: FULL_CARD_RECT, window })) : [];
  const showCost =
    !layout.hideCost && card.cardType !== "land" && Boolean(card.cost?.trim());
  // The futureshifted type icon's glyph (TODO 4.15): from what the card IS.
  const typeIconGlyph = layout.typeIcon ? typeIconSuffix(card.cardType, card.supertype) : null;
  // A masthead that makes room for the cost row (lib/cards/masthead.ts: the
  // Breaking News wordmark) — its pieces and the row's slide (even HD px,
  // so whole at 750); null on every other frame and wherever the row fits.
  // The preview's twin.
  const masthead = resolveMasthead(layout, showCost ? card.cost : null, masterKey);
  const mastheadPieces = masthead ? masthead.pieces.map((piece) => ({ ...piece, href: getFrameOverlayDataUrl(piece.path) })) : [];
  // …and in both finish masks, first (they are drawn right after the
  // frame), each clipped to its window as it is drawn: the sheen follows
  // the wordmark where it now sits, never the master's (the preview's twin).
  const mastheadMaskOverlays = mastheadPieces.flatMap((piece) => (piece.href ? [{ href: piece.href, rect: piece.rect, window: piece.window }] : []));
  const costDxPx = (layout.costDx ? fpx(layout.costDx, width) : 0) + (masthead ? Math.round((masthead.costDxPx * width) / 1500) : 0);
  // The type line as drawn — with its italic words (printed_types' spans,
  // the subtypes' styled twin: lib/cards/markup-card.ts) — and its words.
  const typeLineMarkup = drawnTypeLine(card);
  const typeLine = stripTextMarkup(typeLineMarkup);
  const typeSegments = bandSegments(typeLineMarkup);
  // A two-box type line (TextSlot.split, TODO 3.24): split at the em dash,
  // one size for both halves — the preview's twin.
  const typeSplit = layout.type.split ? splitTypeLine(typeLine) : null;
  const typeSplitMarkup = layout.type.split && typeSegments ? splitTypeLine(typeLineMarkup) : null;
  const orientation: CardOrientation = layout.orientation === "landscape" ? "landscape" : "portrait";
  // The set symbol's size and drawn width (lib/cards/set-symbol-size.ts) —
  // the preview's twin: the same box, glyph fit and width in both renderers.
  const setSymbol = setSymbolSize(layout, setSymbolSource(card.setIconUrl, card.setIconCode));
  // The preview's twin: the old estimate, or (a measured slot, the M15-era
  // family) the room before the set symbol's ink as drawn — its size, its
  // text (cut with a "…" only past the floor) and its width. A measured
  // line that shrank is set at measuredLinePx, the whole pixel BELOW its
  // fitted size (never below the floor's), like the name.
  const typeFit =
    layout.type.split && typeSplit
      ? null
      : fitTypeLineBand({
          layout,
          text: typeLine,
          // A frame that prints no set symbol (FrameProfile.noSetSymbol,
          // TODO 4.36): the line has the whole band.
          symbolWidthPct: layout.noSetSymbol ? null : setSymbol.drawnWidthPct,
          symbolInkLeftPct: layout.noSetSymbol ? 0 : setSymbol.inkLeftPct,
          orientation,
          segments: typeSegments,
        });
  const typeFitPct =
    layout.type.split && typeSplit
      ? fitSplitTypeSizePct({
          left: typeSplit[0],
          right: typeSplit[1],
          leftRect: layout.type.split.leftRect,
          rightRect: layout.type.split.rightRect,
          baseSizePct: layout.type.sizePct,
        })
      : (typeFit?.sizePct ?? layout.type.sizePct);
  const typeMeasured = layout.type.fit === "measured";
  const typeSlot: TextSlot = {
    ...layout.type,
    sizePct:
      typeMeasured && typeFitPct < layout.type.sizePct
        ? measuredLinePx(typeFitPct, layout.type.sizePct, width, orientation) / width
        : typeFitPct,
  };
  const typeText = typeFit ? typeFit.text : typeLine;
  // A measured band's inline set symbol is pulled left over the band gap (it
  // stays where it was): the line's room ends a print's gap before its ink
  // (inlineSymbolPullPct) — the preview's twin. It never shrinks.
  const symbolPull = inlineSymbolPullPct(layout, layout.noSetSymbol ? null : setSymbol);
  const inlineSymbolWrap = typeMeasured
    ? { flexShrink: 0, ...(symbolPull ? { marginLeft: -Math.round(symbolPull * width) } : {}) }
    : undefined;
  // Room a centred title / type line may fill before it ellipsizes: the band
  // less the set symbol + gap beside it (see alignedText; a cost in the
  // title band is never centred, so 0 = don't judge).
  const titleRoom =
    showCost && !layout.costArc && card.cost && !layout.costRect ? 0 : bandWidth(layout.title, width);
  const typeRoom = !isAligned(typeSlot)
    ? 0
    : bandWidth(typeSlot, width) -
      (layout.symbolRect || layout.noSetSymbol ? 0 : fpx(0.02, width) + setSymbolDrawnPx(setSymbol, width));


  // Same gating as the preview (shared helpers) — and only when the frame
  // actually defines a slot for that stat. The preload reads the same
  // (drawnStatSlots → frameAssetPathsFor).
  const { pt: showPT, loyalty: showLoyalty, defense: showDefense } = drawnStatSlots(layout, card);
  // The collector line (TODO 4.9b): drawn in place of the footer when the
  // card's switch names a style and the frame has the slot (lib/cards/
  // collector-layout.ts, the preview's twin). A display render puts the
  // brand mark in its © slot; a clean download the card's footer text. The
  // © slot's line follows the stat plate THIS render draws.
  const collector = collectorLayout(
    layout,
    {
      cardType: card.cardType,
      supertype: card.supertype,
      rarity: card.rarity,
      setCode: card.setCode,
      collectorNumber: card.collectorNumber,
      lang: card.lang,
      artistCredit: card.artistCredit,
      finish: card.frameStyle?.finish,
      star: card.frameStyle?.star,
      collector: card.frameStyle?.collector,
      plates: { pt: showPT, loyalty: showLoyalty, defense: showDefense },
    },
    brandMark ? { kind: "display" } : { kind: "download", footerText: watermarkText },
  );
  // A centred footer's © slot (TODO 4.10a; lib/cards/copyright-slot.ts, the
  // preview's twin): the mark on display, a clean download's footer text —
  // never beside a collector line, which has its own.
  const copyright = collector
    ? null
    : copyrightSlotLayout(layout, masterKey, brandMark ? { kind: "display" } : { kind: "download", footerText: watermarkText }, cardBorder);

  const focalX = clamp(card.artPosition?.focalX ?? 0.5, 0, 1) * 100;
  const focalY = clamp(card.artPosition?.focalY ?? 0.5, 0, 1) * 100;
  const scale = clamp(card.artPosition?.scale ?? 1, 0.5, 4);

  const aspect = layout.orientation === "landscape" ? 5 / 7 : 7 / 5;
  // The rules layout's target this bake draws (layout v33): the HD bake, or
  // the 750 px one (OG images, live free downloads) at exactly half its px —
  // the lines are the same at both; each draws its own whole px.
  const rulesTarget = rulesTargetFor(width, orientation);
  // The stat badges the card draws — the rules boxes keep their lines out of
  // them (lib/cards/rules-box.ts), the preview's twin.
  const drawnStats = {
    pt: showPT,
    loyalty: showLoyalty,
    defense: showDefense,
    secondFacePt: Boolean(layout.secondFace?.pt && card.backFace && (card.backFace.power || card.backFace.toughness)),
    // The arch's shape where the frame declares one (the borderless
    // frames, TODO 4.9d), else its one rect — the preview's twin.
    stamp: holoStamp?.keepOutShape ?? holoStamp?.keepOut ?? null,
    // The modal strip (5.1b): the lines keep out of the painted tab.
    strip: layout.flipside?.keepOut ?? null,
    // The transform front's reverse P/T digits (5.1d): the lines wrap round
    // the back's P/T in the grey tab while it is drawn — the preview's twin
    // (lib/cards/stat-fit.ts endAlignedStatKeepOut).
    reversePt:
      layout.reversePt && card.dfc?.otherFace.printsPt
        ? endAlignedStatKeepOut(layout.reversePt, ptValue(card.dfc.otherFace.power, card.dfc.otherFace.toughness), orientationFromAspect(aspect))
        : null,
  };
  // Planeswalker ability rows when the frame defines them and the card is a
  // planeswalker; a walker with no abilities draws the plain box (below).
  const usesLoyaltyRows =
    Boolean(layout.loyaltyRows) && showsLoyalty(card.cardType) && !textless;
  // Planeswalker ability rows (badged loyalty costs, striped rows) when the
  // frame defines them and the card actually is a planeswalker. Structured
  // rows first, rules_text parsing as the legacy fallback — identical
  // resolution to the live preview (lib/cards/face-content.ts).
  const loyaltyAbilities = usesLoyaltyRows
    ? resolveLoyaltyRows(card.faceContent, card.rulesText)
    : [];
  // Their text size and content-sized row heights, the last row's text short
  // of the loyalty shield when it would reach it — the preview's twin
  // (lib/cards/loyalty-rows.ts).
  // (The borderless walkers' stamp arch, TODO 4.9d: the last row's text
  // keeps above it — rowsStampKeepOut.)
  const loyaltyLayout = layoutProfileLoyaltyRows(layout, loyaltyAbilities, aspect, rowsStampKeepOut(holoStamp));
  // The box the rows fill (loyaltyRowsRect): the rules slot, ended at the
  // frame's rows bottom where it declares one (the modal walker bodies, at
  // the strip's top — TODO 5.13c, owner Q6), and below it the last stripe's
  // FOOT, drawn under the frame — the preview's twin.
  const rowsRect = loyaltyRowsRect(layout);
  const rowsSlot = rowsRect === layout.rules.rect ? layout.rules : { ...layout.rules, rect: rowsRect };
  const rowsFootRect = loyaltyRowsFootRect(layout);
  const rowsFoot =
    rowsFootRect && layout.loyaltyRows && !textless && !layout.chapters && loyaltyAbilities.length > 0
      ? { rect: rowsFootRect, hex: lastLoyaltyStripeHex(layout.loyaltyRows, loyaltyAbilities.length) }
      : null;
  // Saga chapter rail content — same structured-first resolution — and the
  // printed rail laid out for it (lib/cards/saga-rail.ts sagaRail: the
  // reminder block, the content-sized rows, the badge stacks), then its px
  // at this bake's target — the preview's twin. Its badges and dividers are
  // the pack's bitmaps: drawn with the frame, under the finishes (railPieces).
  // A saga creature (ChapterSlot.creatureBox, TODO 4.5d) splits its text:
  // the chapters on the rail, the lines after them in its second box
  // (lib/cards/saga-creature.ts) — the preview's twin.
  const sagaCreature = layout.chapters?.creatureBox && !textless ? resolveSagaCreature(card.faceContent, card.rulesText) : null;
  const sagaContent = layout.chapters && !textless
    ? (sagaCreature ?? resolveSagaChapters(card.faceContent, card.rulesText))
    : null;
  // …and on the Prototype frame (TODO 4.7) the box under the band holds
  // every line but the Prototype line, which the band draws.
  const boxRulesText = sagaCreature ? sagaCreature.creatureText : prototypeBoxRulesText(layout, card.rulesText);
  const sagaRailLayout = profileSagaRail(layout, sagaContent, aspect);
  const sagaDrawing = sagaRailLayout ? sagaRailDrawing(sagaRailLayout, rulesTarget) : null;
  const railPieces =
    sagaDrawing && layout.chapters
      ? sagaRailPieces(sagaDrawing, layout.chapters).map((piece) => ({ ...piece, href: getFrameOverlayDataUrl(piece.path) }))
      : [];
  // The name's fit (the preview's twin, lib/cards/title-band.ts): before a
  // detached cost box (costRect) it stops before the pips, shrinking to fit
  // there when it is long; on a measured slot (the M15-era family, layout
  // v32) it shrinks to the room its band leaves it wherever the cost is.
  // A shrunk name is set at the whole pixel BELOW its fitted size: rounding
  // up could push a name that fits back into its ellipsis.
  // A measured name that shrank is set at measuredLinePx (never below the
  // floor's whole pixel) and keeps its baseline (textDyBake).
  // The cost the title band holds: none on the futureshifted frame, whose
  // pips sit on the art window's arc (TODO 4.15, `costArc`).
  const costInTitle = showCost && !layout.costArc;
  const titleFit = fitTitleBand(layout, title, costInTitle ? card.cost : null, orientation, titleSegments);
  const titleSlot =
    titleFit && titleFit.sizePct < layout.title.sizePct
      ? {
          ...layout.title,
          sizePct:
            layout.title.fit === "measured"
              ? measuredLinePx(titleFit.sizePct, layout.title.sizePct, width, orientation) / width
              : Math.floor(titleFit.sizePct * width) / width,
        }
      : layout.title;
  // Explicit watermark wins; basic lands automatically get the large mana
  // symbol — identical resolution to the live preview.
  const basicLandFace = {
    cardType: card.cardType,
    supertype: card.supertype,
    subtypes: card.subtypes,
    title: card.title,
    rulesText: card.rulesText,
  };
  const effectiveWatermark = resolveWatermark(card.watermark, basicLandFace);
  // A profile with a basic-land symbol slot (TODO 3.24) prints a basic's
  // symbol there instead of the rules-box watermark — the preview's twin
  // (lib/cards/basic-symbol.ts).
  const basicSymbolPlan = basicSymbolFor(layout, basicLandFace, card.watermark);
  // BASIC lands (Basic supertype — see lib/cards/watermark.ts) print NO
  // rules text, just the big symbol. Keyed on the card's identity, not the
  // watermark, so an explicit override icon suppresses the text too
  // (identical to the live preview); nonbasic lands print their text.
  const isBasicLand = basicLandManaKey(basicLandFace) !== null;
  const hasRulesContent =
    !isBasicLand &&
    !textless &&
    hasRulesBoxText({ rulesText: boxRulesText, flavorText: card.flavorText });
  // The plain rules box's ONE layout (layout v33, lib/cards/rules-box.ts):
  // its size, every line (rules and flavor) and every position, fitted at
  // both bake targets, clear of the drawn stat badges — a walker drawn here
  // (no abilities) keeps out of its loyalty shield — the preview's twin. Not
  // on a textless frame, a basic land, the saga rail or ability rows.
  // A saga creature's second box is one (ChapterSlot.creatureBox).
  const drawsRulesBox =
    !textless &&
    !isBasicLand &&
    (!layout.chapters || Boolean(layout.chapters.creatureBox)) &&
    !layout.tiers &&
    !layout.classText &&
    !layout.levels &&
    !layout.mutate &&
    !layout.dungeon &&
    !(layout.loyaltyRows && loyaltyAbilities.length > 0);
  // The station frame's tiers (TODO 4.27a; lib/cards/station-layout.ts): the
  // whole text box laid out once — bands, badges, plate, every band's lines
  // — the preview's twin. Its bands, badge discs and plate are frame pieces
  // (our own inline SVGs): drawn with the frame, under both finishes, which
  // mask with them, as the saga rail's; the numerals and digits are ink.
  // …or the LEVELER frame's three fixed bands (TODO 4.5e;
  // lib/cards/leveler-layout.ts): the same drawing — no pieces, the master
  // paints its bands, arrows and plates — through the same path.
  // …or the Class and Case frames' text column (TODO 4.5e; lib/cards/
  // class-layout.ts): its level headers and bars are frame pieces, "Level N"
  // is ink, every block of text a rules box — the preview's twin.
  // …or the PROTOTYPE frame's band (TODO 4.7; lib/cards/prototype-layout
  // .ts): its text, its cost in its box and its P/T — the box a
  // frames-bucket piece (preloaded: frameAssetPathsFor), the band and its
  // plate the master's pixels.
  const stationCard = textless ? null : (cardStation(layout, card, masterKey, holoStamp?.keepOut ?? null) ?? cardLeveler(layout, card, holoStamp?.keepOut ?? null));
  const classCase = textless || stationCard ? null : cardClassCase(layout, card);
  // …or the MUTATE frame's band and box (TODO 4.7's mutate;
  // lib/cards/mutate-layout.ts): the Mutate line in the band, the rest in
  // the box, one size, the box's lines out of the drawn plate and arch.
  const mutateCard = textless || stationCard || classCase ? null : cardMutate(layout, card, drawnStats);
  const prototypeBand = textless || stationCard || classCase || mutateCard ? null : cardPrototype(layout, card, masterKey);
  // …or the DUNGEON's map (TODO 4.86; lib/cards/dungeon-layout.ts): its
  // walls, doorways and arrows ONE frame piece (our own inline SVG), each
  // room's name ink set by the stat fit, each effect a rules box — the
  // preview's twin.
  const dungeonCard = textless || stationCard || classCase || mutateCard || prototypeBand ? null : cardDungeon(layout, card, masterKey);
  const station =
    stationCard ??
    (classCase ? { drawing: classCase.drawing } : null) ??
    mutateCard ??
    (prototypeBand ? { drawing: prototypeBand.drawing } : null) ??
    (dungeonCard ? { drawing: dungeonCard.drawing } : null);
  // (A piece with a bucket `path` — the prototype's cost box — draws its
  // preloaded data URL; one that isn't warmed is left out.)
  const stationPieces = (station?.drawing.pieces ?? []).flatMap((piece) => {
    if (!piece.path) return [piece];
    const href = getFrameOverlayDataUrl(piece.path);
    return href ? [{ ...piece, href }] : [];
  });
  // The card's text alignment (FrameStyle.rulesAlign, TODO 4.21e): every
  // rules box of the card alike; the layout applies it only on a frame that
  // offers the choice (lib/cards/rules-box.ts rulesAlignOf).
  const rulesAlign = card.frameStyle?.rulesAlign;
  const rulesLayout = drawsRulesBox
    ? mainRulesLayout({ layout, rulesText: boxRulesText, flavorText: card.flavorText, aspect, show: drawnStats, rulesAlign })
    : null;
  // The adventure page's and a second face's rules — the same layout.
  const adventureRules =
    layout.adventure && card.backFace
      ? adventureRulesLayout({ layout, rulesText: card.backFace.rules_text, aspect, show: drawnStats, rulesAlign })
      : null;
  const secondFaceRules =
    layout.secondFace && card.backFace
      ? secondFaceRulesLayout({ layout, rulesText: card.backFace.rules_text, aspect, show: drawnStats, rulesAlign })
      : null;
  // The frame's own words in their band (the Room's unlock reminder, TODO
  // 4.27: FrameProfile.reminderBand) — the preview's twin.
  const reminderBand = textless ? null : reminderBandLayout(layout, aspect);
  // The fuse bar's line (TODO 4.7's fuse: FrameProfile.fuseBar) — the
  // preview's twin.
  const fuseBar = textless ? null : fuseBarLayout(layout, aspect, fuseBarWords);

  // Where the art is painted on this master (artLayersFor — the preview's
  // and the foil mask's rects): the window's slot (a see-through master's
  // own, under art) and the see-through master's under-frame rect.
  const artLayers = artLayersFor(layout, masterKey, Boolean(card.artUrl));
  const underArtRect = artLayers.under;
  const artSlot = artLayers.slot;
  const artW = Math.round((artSlot.widthPct / 100) * width);
  // The dungeon's floor when the card has no picture (TODO 4.86).
  const dungeonFloor = card.artUrl ? null : dungeonFloorPath(layout, masterKey);
  const dungeonFloorHref = dungeonFloor ? getFrameOverlayDataUrl(dungeonFloor) : null;
  const artH = Math.round((artSlot.heightPct / 100) * height);

  // Split's right-half art (back-face art in the second art window).
  const secondArtSlot = layout.secondFace?.artSlot;
  const secondArtUrl = card.backFace?.art_url;
  const secondArtPos = (card.backFace?.art_position ?? {}) as {
    focalX?: number;
    focalY?: number;
    scale?: number;
  };
  // Foil plates (P/T, loyalty, defense), planeswalker ability stripes and the
  // rules backdrop — printed layers drawn above the full-card sheen — carry
  // their own.
  const plateFoil = isFoil ? { cardHeight: height, landscape: layout.orientation === "landscape" } : null;
  // The rules backdrop's corner radius — its foil sheen rounds the same.
  const backdropRadius = Math.round(width * 0.015);

  const focalX2 = clamp(secondArtPos.focalX ?? 0.5, 0, 1) * 100;
  const focalY2 = clamp(secondArtPos.focalY ?? 0.5, 0, 1) * 100;
  const scale2 = clamp(secondArtPos.scale ?? 1, 0.5, 4);

  // The title band's name span and pips, and the type band's line and set
  // symbol — built once, so a zero-blur outline's copies (bandTextCopies,
  // TODO 3.25) lay out exactly as the band they sit under.
  const titleSpanStyle: React.CSSProperties = {
    ...(titleSlot.smallCaps
      ? smallCapsRowBake(titleSlot, fpx(titleSlot.sizePct, width))
      : titleSegments
        ? ELLIPSIS
        : alignedText(titleSlot, displayLine(titleFit ? titleFit.text : title), fpx(titleSlot.sizePct, width), titleRoom)),
    ...titleInk,
    ...textDyBake(layout.title, width, titleSlot.sizePct),
    ...(titleFit ? { maxWidth: Math.round(titleFit.widthPct * width) } : {}),
  };
  const titleSpanText = titleSlot.smallCaps
    ? smallCapsRunsBake(titleSlot, displayLine(titleFit ? titleFit.text : title), fpx(titleSlot.sizePct, width), titleSegments)
    : bandLineBake(titleSlot, titleSegments, titleFit ? titleFit.text : title, fpx(titleSlot.sizePct, width));
  const titleCostNode =
    costInTitle && card.cost && !layout.costRect ? (
      <CostGlyphs
        cost={card.cost}
        fontSize={fpx(layout.costSizePct ?? layout.title.sizePct, width)}
        overrides={card.pipOverrides}
        symbols={symbols}
        dy={layout.costDy ? fpx(layout.costDy, width) : 0}
        dx={layout.costDx ? fpx(layout.costDx, width) : 0}
        bareInk={layout.title.outline ? layout.title.colorHex : undefined}
      />
    ) : isAligned(layout.title) || layout.title.fit === "measured" ? null : (
      <span style={{ display: "flex" }} />
    );
  const titleCopies = bandTextCopies(titleSlot, width);
  const typeSpanStyle: React.CSSProperties = {
    ...(typeSegments ? ELLIPSIS : alignedText(typeSlot, displayLine(typeText), fpx(typeSlot.sizePct, width), typeRoom)),
    ...typeInk,
    ...textDyBake(layout.type, width, typeSlot.sizePct),
    ...(typeFit?.widthPct != null ? { maxWidth: Math.round(typeFit.widthPct * width) } : {}),
  };
  const typeSpanText = bandLineBake(typeSlot, typeSegments, typeText, fpx(typeSlot.sizePct, width));
  const typeSymbolNode = !layout.symbolRect && !layout.noSetSymbol ? (
    <SetSymbolGlyph
      rarity={(card.rarity as Rarity | null) ?? "common"}
      iconUrl={card.setIconUrl}
      setCode={card.setIconCode}
      fontSize={fpx(setSymbol.sizePct, width)}
      keyline={setSymbolKeylineOf(layout, card.rarity as Rarity | null)}
      wrap={inlineSymbolWrap}
    />
  ) : isAligned(typeSlot) ? null : (
    <span style={{ display: "flex" }} />
  );
  const typeCopies = bandTextCopies(typeSlot, width);
  const face = (
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        position: "relative",
        background: omitArt ? "transparent" : "#101015",
        fontFamily: BODY_FONT,
        color: layout.title.colorHex,
      }}
    >
      {/* See-through frames: the art also runs under the whole frame
          (TODO 4.17) — same cover fit at the focal point as the preview; not
          when the window's slot is that rect (one picture). */}
      {underArtRect && card.artUrl ? (
        <div
          {...(omitArt ? printArtMarker("under", focalX, focalY, 1) : {})}
          style={{ ...slotBox(underArtRect), display: "flex", overflow: "hidden" }}
        >
          {omitArt ? null : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.artUrl}
              width={Math.round((underArtRect.widthPct / 100) * width)}
              height={Math.round((underArtRect.heightPct / 100) * height)}
              alt=""
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: `${focalX}% ${focalY}%`,
              }}
            />
          )}
        </div>
      ) : null}
      {/* Art — below the frame, in the transparent cut-out. */}
      <div
        {...(omitArt && card.artUrl ? printArtMarker("main", focalX, focalY, scale) : {})}
        style={{ ...slotBox(artSlot), display: "flex", overflow: "hidden" }}
      >
        {card.artUrl ? (
          omitArt ? null : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.artUrl}
              width={artW}
              height={artH}
              alt=""
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: `${focalX}% ${focalY}%`,
                transform: `scale(${scale})`,
                transformOrigin: satoriTransformOrigin(focalX, focalY),
              }}
            />
          )
        ) : dungeonFloorHref ? (
          // The dungeon's stone floor (TODO 4.86, decision Q6): the art
          // slot's default — a frames-bucket bitmap the slot's own size,
          // preloaded (frameAssetPathsFor) — the preview's twin.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={dungeonFloorHref} width={artW} height={artH} alt="" style={{ width: "100%", height: "100%", objectFit: "fill" }} />
        ) : (
          <div
            style={{
              display: "flex",
              width: "100%",
              height: "100%",
              background:
                "radial-gradient(circle at 50% 40%, #2a2a33, #16161c 70%)",
            }}
          />
        )}
      </div>

      {/* Second art — the second face's own window (split's right half,
          aftermath's sideways bottom window). Rotates in place with the face;
          a rotated one is placed in px (RotatedArtBake) — the object-fit box
          below is kept for split, and for art whose size couldn't be read. */}
      {secondArtSlot && secondArtUrl && layout.secondFace!.rotation && secondArtSize ? (
        <RotatedArtBake
          slot={secondArtSlot}
          rotation={layout.secondFace!.rotation}
          src={secondArtUrl}
          natural={secondArtSize}
          focalX={clamp(secondArtPos.focalX ?? 0.5, 0, 1)}
          focalY={clamp(secondArtPos.focalY ?? 0.5, 0, 1)}
          scale={scale2}
          cardWidth={width}
          cardHeight={height}
        />
      ) : secondArtSlot && secondArtUrl ? (
        <div
          style={{
            ...slotBox(secondArtSlot),
            display: "flex",
            overflow: "hidden",
            transform: `rotate(${layout.secondFace!.rotation}deg)`,
            transformOrigin: "center",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={secondArtUrl}
            width={Math.round((secondArtSlot.widthPct / 100) * width)}
            height={Math.round((secondArtSlot.heightPct / 100) * height)}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: `${focalX2}% ${focalY2}%`,
              transform: `scale(${scale2})`,
              transformOrigin: satoriTransformOrigin(focalX2, focalY2),
            }}
          />
        </div>
      ) : null}

      {/* A basic land's symbol disc (FrameProfile.basicSymbol "disc", TODO
          3.24): after the art, before the frame, so a see-through socket's
          painted ring overlaps its edge (the preview's z-1 twin). */}
      {basicSymbolPlan && basicSymbolPlan.slot.style === "disc"
        ? BasicSymbolDiscBake({ plan: basicSymbolPlan, colorKey, cardWidth: width, cardHeight: height })
        : null}

      {/* The ability rows' foot (TODO 5.13c, loyaltyRowsFootRect): the last
          stripe below a rows box that ends above the slot — after the art,
          before the frame, so the master's strip clips it to the window;
          the preview's twin. Nothing on any other frame. */}
      {rowsFoot ? (
        <div style={{ ...slotBox(rowsFoot.rect), display: "flex", background: rowsFoot.hex }}>
          {/* Foil: the foot's sheen, as each stripe carries its own (the
              last stripe's runs on into it; card-space, so they meet). */}
          {plateFoil ? (
            <FoilStripeSheen
              id="foil-rows-foot"
              region={rowsFoot.rect}
              fill={rowsFoot.hex}
              landscape={plateFoil.landscape}
              width={Math.round((rowsFoot.rect.widthPct / 100) * width)}
              height={Math.round((rowsFoot.rect.heightPct / 100) * height)}
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
        </div>
      ) : null}

      {/* Frame PNG — above the art. A two-colour split frame draws its two
          halves as FrameSlice boxes instead (the preview's FrameLayer clips
          the same two images with clip-path) — plain sibling divs, never a
          Fragment. */}
      {splitDataUrl ? (
        <FrameSlice
          src={frameDataUrl}
          x0={0}
          x1={splitX + (frameSplit?.exact ? 0 : FRAME_SPLIT_OVERLAP_PX)}
          width={width}
          height={height}
          axisY={splitAxisY}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={frameDataUrl}
          alt=""
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit: "fill",
            zIndex: 5,
          }}
        />
      )}
      {splitDataUrl ? (
        <FrameSlice src={splitDataUrl} x0={splitX} x1={splitAxisY ? height : width} width={width} height={height} axisY={splitAxisY} />
      ) : null}
      {/* The crown's feet under a borderless nickname plate (TODO 6.3a):
          the crowned master's own pixels, through windows beside the plate
          — the preview's FrameWindowLayer twin. None on any other card. */}
      {crownFeetPieces.map((piece, i) => (
        <FrameWindowBake key={`crown-foot-${i}`} href={piece.href} window={piece.window} width={width} height={height} />
      ))}

      {/* A masthead's pieces (lib/cards/masthead.ts: the Breaking News
          wordmark out of a long cost's way) — right after the frame, under
          its overlays: the preview's MastheadPieceLayer twin. Each image at
          its own box, clipped to its window; none where the row fits. */}
      {mastheadPieces.map((piece) => (piece.href ? <MastheadPieceBake key={piece.piece} piece={piece} href={piece.href} width={width} height={height} /> : null))}

      {/* The frame's ink wash (TODO 4.36 part B, lib/cards/ink-wash.ts): the
          black the picture fades into and the ground behind the name — our
          own inline SVGs at their even HD boxes, right after the frame and
          under its overlays, both finishes and every text layer. The
          preview's InkWash twin. Sibling <img>s; none on another frame. */}
      {inkWash.map((piece) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`ink-wash-${piece.kind}`}
          src={piece.href}
          alt=""
          width={Math.round((piece.rect.widthPct / 100) * width)}
          height={Math.round((piece.rect.heightPct / 100) * height)}
          style={{ ...slotBox(piece.rect), objectFit: "fill", zIndex: 5 }}
        />
      ))}

      {/* Anatomy overlays (the legendary crown band, TODO 4.6.0) — right
          after the frame, before the finishes and every text layer: the
          preview's FrameOverlayLayer twin. Sibling <img>s, never a
          Fragment; none at all when the card draws none. */}
      {overlays.map((overlay) =>
        overlay.href ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${overlay.anatomy}-${overlay.key}`}
            src={overlay.href}
            alt=""
            style={{ ...slotBox(overlay.rect), objectFit: "fill", zIndex: 5 }}
          />
        ) : null,
      )}

      {/* A coloured border (TODO 4.30, 4.69): the white over the master's
          black border and the keyline inside it, or the gold with none —
          right after the frame and its overlays, under both finishes and
          every text layer; the preview's twin. The corner cut rounds it;
          nothing on any other card. */}
      {borderHref ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={borderHref}
          alt=""
          width={width}
          height={height}
          style={{ position: "absolute", top: frameDy ? -frameDy : 0, left: 0, width: "100%", height: "100%", objectFit: "fill", zIndex: 5 }}
        />
      ) : null}

      {/* The saga rail's bitmaps (TODO 4.21c): the divider on each row's top
          edge and the chapter badges, at the boxes lib/cards/saga-rail.ts
          gives this target — printed frame, so right after the frame and
          under both finishes; the numerals are ink (ChapterBake). The
          preview's SagaRailPieces twin. Sibling <img>s, never a Fragment. */}
      {railPieces.map((piece, i) =>
        piece.href ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`rail-${i}`}
            src={piece.href}
            alt=""
            width={Math.round((piece.rect.widthPct / 100) * width)}
            height={Math.round((piece.rect.heightPct / 100) * height)}
            style={{ ...slotBox(piece.rect), objectFit: "fill", zIndex: 5 }}
          />
        ) : null,
      )}

      {/* The station frame's drawn pieces (TODO 4.27a): each tier's wash,
          its badge disc and the P/T plate, at the even HD boxes
          lib/cards/station-layout.ts gives — printed frame, so right after
          the frame and under both finishes; the numerals and digits are ink
          (below). The preview's StationPieces twin. Sibling <img>s. */}
      {stationPieces.map((piece, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`station-${i}`}
          src={piece.href}
          alt=""
          width={Math.round((piece.rect.widthPct / 100) * width)}
          height={Math.round((piece.rect.heightPct / 100) * height)}
          style={{ ...slotBox(piece.rect), objectFit: "fill", zIndex: 5 }}
        />
      ))}

      {/* The nickname plate (TODO 6.3, lib/cards/nickname.ts): our own
          inline SVG at its even HD box — printed frame, so right after the
          frame and under both finishes; the name on it is ink (below). The
          preview's NicknamePlate twin. Nothing on a card without one. */}
      {nicknamePieces.map((piece, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`nickname-${i}`}
          src={piece.href}
          alt=""
          width={Math.round((piece.rect.widthPct / 100) * width)}
          height={Math.round((piece.rect.heightPct / 100) * height)}
          style={{ ...slotBox(piece.rect), objectFit: "fill", zIndex: 5 }}
        />
      ))}

      {/* Premium finish: etched — a fine cross-hatch + sheen on the FRAME
          only (masked by the frame's own luminance), directly above the
          frame so every text/stat layer stays crisp on top of it. The SAME
          SVG the preview draws (lib/cards/etched-finish.tsx, preview z-6).
          Never wrap bake overlays in a Fragment: Satori lays a Fragment
          out as a zero-width flex item, so %-positioned children collapse
          to x=0 (the old gold "inset border" baked as an 18 px strip down
          the card's left edge). */}
      {isEtched ? (
        <EtchedSheen
          id="etched"
          frameHref={frameDataUrl}
          split={maskSplit}
          overlays={[...crownFeetPieces, ...mastheadMaskOverlays, ...inkWash, ...drawnOverlays([...overlays, ...railPieces, ...stationPieces, ...nicknamePieces]), ...borderMaskOverlays]}
          landscape={layout.orientation === "landscape"}
          width={width}
          height={height}
        />
      ) : null}

      {/* Premium finish: foil — a holographic rainbow + glint painted through
          a luminance mask of what the card shows under its text (art layers,
          then the frame), so it is strongest on light areas and absent on
          black. The SAME SVG the preview draws at z-6
          (lib/cards/foil-finish.tsx): above art + frame, below every
          text/stat layer — on a real foil the ink sits on top of the foil.
          (The old overlay here was `inset: 0` + mixBlendMode; Satori drew
          neither, so a foil bake was byte-identical to a regular one.) */}
      {isFoil ? (
        <FoilSheen
          id="foil"
          frameHref={frameDataUrl}
          // Split frames: the right half masks with the right colour's master
          // (already drawn by its FrameSlice), like the etched sheen.
          split={maskSplit}
          art={foilArtLayers({
            layout,
            colorKey: masterKey,
            art: card.artUrl ? (foilArt?.art ?? null) : null,
            artPosition: card.artPosition,
            secondArt: secondArtSlot && secondArtUrl ? (foilArt?.secondArt ?? null) : null,
            secondArtPosition: secondArtPos,
          })}
          overlays={[...crownFeetPieces, ...mastheadMaskOverlays, ...inkWash, ...drawnOverlays([...overlays, ...railPieces, ...stationPieces, ...nicknamePieces]), ...borderMaskOverlays]}
          landscape={layout.orientation === "landscape"}
          width={width}
          height={height}
        />
      ) : null}

      {/* The holofoil stamp's oval (TODO 4.9c): our own silver oval bitmap
          (lib/cards/holo-stamp-art.ts) over the notch and ABOVE the sheens
          — a real stamp is foil of its own, never tinted by the card's —
          stretched over the art rect (the oval plus its black margin, which
          covers the notch piece's cut). The preview's HoloStampOval twin. */}
      {holoStamp && !holoStamp.aboveRows ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={holoStampArtOf(holoStamp.shape, holoStamp.tone, holoStamp.ring, holoStamp.turned).dataUri}
          alt=""
          width={Math.round((holoStamp.artRect.widthPct / 100) * width)}
          height={Math.round((holoStamp.artRect.heightPct / 100) * height)}
          style={{ ...slotBox(holoStamp.artRect), objectFit: "fill", zIndex: 7 }}
        />
      ) : null}

      {/* The List's stamp (TODO 4.76): the white planeswalker symbol in the
          bottom-left corner — on the old frames over a black tab cut into
          the frame's corner — printed ink, so ABOVE both sheens with the
          holofoil oval and under every text layer; the preview's twin.
          Nothing on any other card. */}
      {listStampHref ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={listStampHref}
          alt=""
          width={width}
          height={height}
          style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", objectFit: "fill", zIndex: 7 }}
        />
      ) : null}

      {/* The colour-indicator dot (TODO 5.1a): printed INK over the frame —
          above both finish sheens (the preview draws it at z 8, over the
          sheens' z 6, like every text layer: a foil back's dot is not
          tinted by the rainbow) and under the rules backdrop and every
          text layer — the preview's ColorIndicatorOverlay twin. Satori
          paints in document order, so it sits here, after the sheens. A
          plain sibling, never a Fragment. */}
      {indicatorFills.length ? ColorIndicatorBake({ fills: indicatorFills, dyPct: layout.indicatorDyPct ?? 0 }) : null}

      {/* Rules-box backdrop — own layer under the watermark and the title /
          type bands (see the preview's twin comment: z9 under their z20).
          Satori paints in document order, so it comes BEFORE the bands:
          where a rules box overlaps the type bar (Expedition, 60.5 %H) the
          backdrop used to dim the bake's type line and set symbol only.
          WHEN it is drawn is the preview's rule too (drawsRulesBackdrop). */}
      {layout.rules.backdropHex &&
      drawsRulesBackdrop(layout.rules, {
        hasRulesContent,
        textless,
        chapters: Boolean(layout.chapters),
        rowsDrawn: Boolean(layout.loyaltyRows) && loyaltyAbilities.length > 0,
      }) ? (
        <div
          style={{
            ...slotBox(layout.rules.rect),
            // Satori refuses a div with an element child unless it's flex.
            display: "flex",
            zIndex: 9,
            background: layout.rules.backdropHex,
            borderRadius: backdropRadius,
          }}
        >
          {/* Foil: the backdrop's own sheen, masked by its colour — its only
              child, so Satori paints it over the backdrop and under the
              watermark + text. Satori clips an image to its own shape, not
              to its parent's rounded corners, so it rounds its own. */}
          {plateFoil ? (
            <FoilBackdropSheen
              id="foil-backdrop"
              region={layout.rules.rect}
              fill={layout.rules.backdropHex}
              landscape={plateFoil.landscape}
              width={Math.round((layout.rules.rect.widthPct / 100) * width)}
              height={Math.round((layout.rules.rect.heightPct / 100) * height)}
              style={{ width: "100%", height: "100%", borderRadius: backdropRadius }}
            />
          ) : null}
        </div>
      ) : null}

      {/* Title band — name + mana cost. A centred title (tokens) has no
          cost beside it: no filler span either, or the band's gap pushed
          the name half a gap left of the preview's. Nor a measured band
          (layout v32) with no inline cost: the preview never draws one, and
          the name's room runs to the band's end (titleBandRoomPct). */}
      {/* A zero-blur outline on the name (tarkirghostfire, TODO 3.25):
          one copy of the band per layer under it — the name in the layer's
          colour and offset, the pips laid out but not drawn. */}
      {titleCopies?.map((copy, i) => (
        <Band key={`title-copy-${i}`} slot={titleSlot} cardWidth={width} italic={isShowcase}>
          {bandTextCopy(titleSpanStyle, titleSpanText, copy)}
          {/* The on-art stroke (TODO 4.36): the cost's discs black, ringed
              by the outline, in the widest stroke's copy — the preview's
              outline layer grows the pips with the name. */}
          {i === 0 && copy.strokePx && titleSlot.outline && titleCostNode && card.cost ? (
            <CostGlyphs
              cost={card.cost}
              fontSize={fpx(layout.costSizePct ?? layout.title.sizePct, width)}
              overrides={card.pipOverrides}
              symbols={symbols}
              dy={layout.costDy ? fpx(layout.costDy, width) : 0}
              dx={layout.costDx ? fpx(layout.costDx, width) : 0}
              silhouette={{ ringPx: outlineRadiusPx(titleSlot.outline, width), colorHex: titleSlot.outline.colorHex }}
            />
          ) : (
            bandGhost(titleCostNode)
          )}
        </Band>
      ))}
      <Band slot={titleSlot} cardWidth={width} italic={isShowcase}>
        <span style={titleCopies ? withoutTextShadow(titleSpanStyle) : titleSpanStyle}>{titleSpanText}</span>
        {titleCostNode}
      </Band>
      {/* The futureshifted cost (profile.costArc, TODO 4.15): the pips on
          their sockets down the art's left arc — the preview's twin. */}
      {showCost && card.cost && layout.costArc ? (
        <CostArcBake
          cost={card.cost}
          arc={layout.costArc}
          overrides={card.pipOverrides}
          symbols={symbols}
          ringKey={masterKey}
          cardWidth={width}
          cardHeight={height}
        />
      ) : null}
      {/* …and its type icon (profile.typeIcon): the card type's glyph in the
          master's disc — the preview's twin. */}
      {layout.typeIcon && typeIconGlyph ? (
        <TypeIconBake slot={layout.typeIcon} suffix={typeIconGlyph} ink={typeIconInk(layout.typeIcon, masterKey)} cardWidth={width} />
      ) : null}
      {/* Independent cost box (profile.costRect) — mirrors the live preview:
          right-aligned, vertically centered, movable apart from the name. */}
      {showCost && card.cost && layout.costRect ? (
        <div
          style={{
            ...slotBox(layout.costRect),
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
          }}
        >
          <CostGlyphs
            cost={card.cost}
            fontSize={fpx(layout.costSizePct ?? layout.title.sizePct, width)}
            overrides={card.pipOverrides}
            symbols={symbols}
            dy={layout.costDy ? fpx(layout.costDy, width) : 0}
            dx={costDxPx}
          />
        </div>
      ) : null}

      {/* The card's own name on the nickname plate (TODO 6.3): MPlantin
          italic, white, centred — the preview's twin. On an on-art line
          (TODO 4.36b) it is set left with no plate, over its stroke copies
          (the name's own rule, bandTextCopy). */}
      {nicknameDrawn && nicknameLine
        ? nicknameLineCopies.map((copy, i) => (
            <Band key={`nickname-line-copy-${i}`} slot={nicknameLine} cardWidth={width}>
              {bandTextCopy(ELLIPSIS, bandLineBake(nicknameLine, nameSegments, nicknameDrawn.line.text, fpx(nicknameDrawn.line.sizePct, width)), copy)}
            </Band>
          ))
        : null}
      {nicknameDrawn && nicknameLine ? (
        <Band slot={nicknameLine} cardWidth={width}>
          <span style={ELLIPSIS}>{bandLineBake(nicknameLine, nameSegments, nicknameDrawn.line.text, fpx(nicknameDrawn.line.sizePct, width))}</span>
        </Band>
      ) : null}

      {/* Type band — type line + rarity set-symbol. Long type lines shrink
          to fit on one line, same math as the live preview. With a
          symbolRect the symbol gets its own absolute box (mirrors the
          preview) so it can be aligned independently of the type line. */}
      {/* A textless frame (TODO 3.24) prints no type line — nor the set
          symbol beside it (a symbolRect box still prints, below) — unless
          it keeps its type line (textlessTypeLine, the full-art token). A split
          type line (TODO 3.24) prints its two halves in their own boxes. */}
      {hidesTypeLine ? null : layout.type.split && typeSplit ? (
        SplitTypeBake({ slot: typeSlot, split: layout.type.split, parts: typeSplit, markupParts: typeSplitMarkup, ink: typeInk, cardWidth: width })
      ) : (
      [
        // The type line's outline copies (TODO 3.25), as the name's.
        ...(typeCopies ?? []).map((copy, i) => (
          <Band key={`type-copy-${i}`} slot={typeSlot} cardWidth={width}>
            {bandTextCopy(typeSpanStyle, typeSpanText, copy)}
            {bandGhost(typeSymbolNode)}
          </Band>
        )),
        <Band key="type" slot={typeSlot} cardWidth={width}>
          <span style={typeCopies ? withoutTextShadow(typeSpanStyle) : typeSpanStyle}>{typeSpanText}</span>
          {typeSymbolNode}
        </Band>,
      ]
      )}
      {layout.symbolRect && !layout.noSetSymbol ? (
        <div
          style={{
            ...slotBox(layout.symbolRect),
            display: "flex",
            alignItems: "center",
            justifyContent: layout.symbolAlign === "center" ? "center" : "flex-end",
          }}
        >
          {/* Never shrunk: a symbol wider than the rect (the core-set pills
              at their print's 188 px, v36, in a 180 px rect) ends at its
              right edge and reaches out on the left, as the preview's
              does — shrunk, Satori ran the glyph 9 px past the edge. */}
          <SetSymbolGlyph
            rarity={(card.rarity as Rarity | null) ?? "common"}
            iconUrl={card.setIconUrl}
            setCode={card.setIconCode}
            fontSize={fpx(setSymbol.sizePct, width)}
            keyline={setSymbolKeylineOf(layout, card.rarity as Rarity | null)}
            wrap={SYMBOL_RECT_WRAP}
          />
        </div>
      ) : null}

      {/* Design watermark — mirrors the preview layer exactly: centered in
          the rules rect, z above the frame / below text, suppressed where a
          rail replaces the box. Satori-safe: flat img / font glyph +
          opacity only. */}
      {effectiveWatermark &&
      !textless &&
      !basicSymbolPlan &&
      !layout.chapters &&
      !(layout.loyaltyRows && loyaltyAbilities.length > 0) ? (
        <div
          style={{
            ...slotBox(layout.rules.rect),
            zIndex: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            opacity: watermarkOpacity(effectiveWatermark),
          }}
        >
          {effectiveWatermark.kind === "mana" ? (
            <span
              style={{
                fontFamily: '"Mana"',
                fontSize: Math.round(
                  (layout.rules.rect.heightPct / 100) *
                    height *
                    watermarkHeightFraction(effectiveWatermark),
                ),
                color: watermarkInk(watermarkKey),
                lineHeight: 1,
              }}
            >
              {getManaCodepoint(effectiveWatermark.key) ?? ""}
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={
                effectiveWatermark.kind === "custom"
                  ? effectiveWatermark.url
                  : getWatermarkDataUrl(effectiveWatermark.key)
              }
              alt=""
              style={{
                height: Math.round(
                  (layout.rules.rect.heightPct / 100) *
                    height *
                    watermarkHeightFraction(effectiveWatermark),
                ),
                // Same 86%-of-the-rules-box width cap as the preview: a wide
                // custom upload shrinks instead of overflowing (then clipping)
                // in the stored PNG.
                maxWidth: Math.round((layout.rules.rect.widthPct / 100) * width * 0.86),
                objectFit: "contain",
              }}
            />
          )}
        </div>
      ) : null}

      {/* A basic land's symbol in its slot (FrameProfile.basicSymbol, TODO
          3.24) — above the frame, in place of the rules-box watermark. */}
      {basicSymbolPlan && basicSymbolPlan.slot.style !== "none"
        ? BasicSymbolBake({
            plan: basicSymbolPlan,
            cardWidth: width,
            cardHeight: height,
          })
        : null}

      {/* Rules — Saga chapter rail or planeswalker ability rows, otherwise the
          normal rules + flavor box. A textless frame prints none of them. */}
      {textless
        ? null
        : layout.chapters
        ? sagaDrawing
          ? ChapterBake({
              slot: layout.chapters,
              rail: sagaDrawing,
              pipOverrides: card.pipOverrides,
              symbols,
            })
          : null
        : layout.loyaltyRows && loyaltyAbilities.length > 0
          ? LoyaltyRowsBake({
              slot: rowsSlot,
              footed: rowsFoot !== null,
              rows: layout.loyaltyRows,
              abilities: loyaltyAbilities,
              rowsLayout: loyaltyLayout,
              target: rulesTarget,
              pipOverrides: card.pipOverrides,
              symbols,
              cardWidth: width,
              foil: plateFoil,
            })
          : hasRulesLines(rulesLayout)
            ? RulesBoxBake({
                layout: rulesLayout,
                target: rulesTarget,
                colorHex: rulesInkHex(layout.rules, masterKey),
                overrides: card.pipOverrides,
                symbols,
                // The on-art stroke (TODO 4.36): the box's outline layer.
                ...(layout.rules.outline ? { outline: { outline: layout.rules.outline, cardWidth: width } } : {}),
              })
            : null}

      {/* A saga creature's second box (ChapterSlot.creatureBox, TODO 4.5d):
          the creature's own abilities and its flavour under the raised type
          bar, beside the rail drawn above — the preview's twin. */}
      {!textless && layout.chapters?.creatureBox && hasRulesLines(rulesLayout)
        ? RulesBoxBake({
            layout: rulesLayout,
            target: rulesTarget,
            colorHex: layout.rules.colorHex,
            overrides: card.pipOverrides,
            symbols,
          })
        : null}

      {/* The borderless walkers' stamp (TODO 4.9d, HoloStampArt.aboveRows):
          the notch ABOVE the ability rows and the rules backdrop — their
          translucent stripes cover the see-through window, and print ends
          the window at the arch — with its own foil sheen (as a plate's:
          the full-card sheen is under it), then the oval over it. Never
          wrapped in a Fragment. The preview's twin. */}
      {aboveRowsNotch?.href ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={aboveRowsNotch.href}
          alt=""
          width={Math.round((aboveRowsNotch.rect.widthPct / 100) * width)}
          height={Math.round((aboveRowsNotch.rect.heightPct / 100) * height)}
          style={{ ...slotBox(aboveRowsNotch.rect), objectFit: "fill" }}
        />
      ) : null}
      {aboveRowsNotch?.href && plateFoil ? (
        <FoilSheen
          id="foil-stamp-notch"
          frameHref={aboveRowsNotch.href}
          region={aboveRowsNotch.rect}
          landscape={plateFoil.landscape}
          width={Math.round((aboveRowsNotch.rect.widthPct / 100) * width)}
          height={Math.round((aboveRowsNotch.rect.heightPct / 100) * height)}
          style={slotBox(aboveRowsNotch.rect)}
        />
      ) : null}
      {aboveRowsNotch?.href && isEtched ? (
        // Etched (owner Round 72): the hatch on the notch too, masked by the
        // notch alone — the same card-space pattern as the frame's, so the
        // straight rim and the arch etch as one.
        <EtchedSheen
          id="etched-stamp-notch"
          frameHref={null}
          overlays={[{ href: aboveRowsNotch.href, rect: aboveRowsNotch.rect }]}
          landscape={layout.orientation === "landscape"}
          width={width}
          height={height}
        />
      ) : null}
      {holoStamp?.aboveRows ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={holoStampArtOf(holoStamp.shape, holoStamp.tone, holoStamp.ring, holoStamp.turned).dataUri}
          alt=""
          width={Math.round((holoStamp.artRect.widthPct / 100) * width)}
          height={Math.round((holoStamp.artRect.heightPct / 100) * height)}
          style={{ ...slotBox(holoStamp.artRect), objectFit: "fill" }}
        />
      ) : null}

      {/* The station frame's text (TODO 4.27a): every band's lines, set by
          the ONE rules layout in its band — only drawn here. */}
      {station
        ? station.drawing.texts.map((text, i) => (
            <RulesBoxBake
              key={`station-text-${i}`}
              layout={text}
              target={rulesTarget}
              colorHex={station.drawing.textColorHex}
              overrides={card.pipOverrides}
              symbols={symbols}
            />
          ))
        : null}

      {/* Adventure spell — the left storybook page (Adventure frames). */}
      {layout.adventure && card.backFace
        ? AdventureBake({
            slot: layout.adventure,
            back: card.backFace,
            cardWidth: width,
            pipOverrides: card.pipOverrides,
            symbols,
            rules: adventureRules,
            target: rulesTarget,
          })
        : null}

      {/* The frame's own words in their band (the Room's unlock reminder,
          TODO 4.27: FrameProfile.reminderBand) — the preview's twin. */}
      {layout.reminderBand && hasRulesLines(reminderBand)
        ? RulesBoxBake({
            layout: reminderBand,
            target: rulesTarget,
            colorHex: layout.reminderBand.rules.colorHex,
            overrides: card.pipOverrides,
            symbols,
          })
        : null}

      {/* The fuse bar's line (TODO 4.7's fuse: FrameProfile.fuseBar) — the
          preview's twin. */}
      {layout.fuseBar && hasRulesLines(fuseBar)
        ? RulesBoxBake({
            layout: fuseBar,
            target: rulesTarget,
            colorHex: layout.fuseBar.rules.colorHex,
            overrides: card.pipOverrides,
            symbols,
          })
        : null}

      {/* Second face — the rotated bottom/right card (flip/split/aftermath). */}
      {layout.secondFace && card.backFace
        ? SecondFaceBake({
            slot: layout.secondFace,
            back: card.backFace,
            cardWidth: width,
            aspect,
            pipOverrides: card.pipOverrides,
            symbols,
            rules: secondFaceRules,
            target: rulesTarget,
            colorKey: plateKey,
            foil: plateFoil,
          })
        : null}

      {/* Stat overlays — AFTER the text blocks: Satori paints in document
          order, and printed cards draw the P/T plate / starting-loyalty
          shield OVER the text box edge, never under it (mirrors the
          preview's z22). */}
      {showPT && layout.pt
        ? StatBake({
            slot: layout.pt,
            value: ptValue(card.power, card.toughness),
            colorKey: plateKey,
            masterKey,
            cardWidth: width,
            orientation: orientationFromAspect(aspect),
            foil: plateFoil,
          })
        : null}
      {showLoyalty && layout.loyalty
        ? StatBake({
            slot: layout.loyalty,
            value: String(card.loyalty ?? "—"),
            colorKey: plateKey,
            masterKey,
            cardWidth: width,
            orientation: orientationFromAspect(aspect),
            foil: plateFoil,
          })
        : null}
      {showDefense && layout.defense
        ? StatBake({
            slot: layout.defense,
            value: String(card.defense ?? "—"),
            colorKey: plateKey,
            masterKey,
            cardWidth: width,
            orientation: orientationFromAspect(aspect),
            foil: plateFoil,
          })
        : null}
      {/* The station frame's ink over its pieces (TODO 4.27a): each badge's
          "N+" and the plate's P/T, set by the stat fit in the slots the
          station layout built — the preview's twin. */}
      {station
        ? station.drawing.values.map((v, i) => (
            <StatBake
              key={`station-value-${i}`}
              slot={v.slot}
              value={v.value}
              colorKey={plateKey}
              masterKey={masterKey}
              cardWidth={width}
              orientation={orientationFromAspect(aspect)}
            />
          ))
        : null}
      {/* The Prototype band's cost (TODO 4.7): the cost row's discs and
          shadow at the band's own size, right-aligned and centred in its
          box — the preview's twin. */}
      {(station?.drawing.costs ?? []).map((c, i) => (
        <div
          key={`station-cost-${i}`}
          style={{
            ...slotBox(c.rect),
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
          }}
        >
          <CostGlyphs
            cost={c.cost}
            fontSize={fpx(c.discPct, width)}
            overrides={card.pipOverrides}
            symbols={{ ...symbols, costGapDiscs: c.gapDiscs }}
          />
        </div>
      ))}
      {/* The transform front's reverse P/T (TODO 5.1a): the BACK's P/T in
          the grey tab the master paints, only when the back prints one (the
          tab prints empty otherwise, owner decision Q7); no plate — the
          preview's twin. */}
      {layout.reversePt && card.dfc?.otherFace.printsPt
        ? StatBake({
            slot: layout.reversePt,
            value: ptValue(card.dfc.otherFace.power, card.dfc.otherFace.toughness),
            colorKey: plateKey,
            masterKey,
            cardWidth: width,
            orientation: orientationFromAspect(aspect),
          })
        : null}

      {/* The modal flipside strip's texts (TODO 5.1b): the OTHER face's
          type word and its cost / mana line in the strip the master paints
          — white on a front, dark on a back; the preview's FlipsideOverlay
          twin. Only text: the strip, its ◀ and the housing are the
          master's. */}
      {layout.flipside && card.dfc
        ? FlipsideBake({ slots: layout.flipside, other: card.dfc.otherFace, cardWidth: width, target: rulesTarget, overrides: card.pipOverrides, symbols })
        : null}

      {/* Footer — artist + brand. A multi-layer outline (ON_ART_OUTLINE on
          a footer printed on the art) is drawn as offset copies under it:
          see FooterBake. The collector line (TODO 4.9b) replaces it when the
          card's switch is on: CollectorBake. */}
      {collector
        ? // A TURNED line (the Room, TODO 4.27) is set in the card's unturned
          // box and turned in place, as the turned © slot is.
          CopyrightSlotTurnedBake({
            box: unturnedCardBox(collector.turn, aspect),
            turn: collector.turn,
            zIndex: 20,
            children: CollectorBake({
              layout: collector,
              ink: footerInkResolved?.colorHex ?? layout.footer?.colorHex ?? "#f4eee2",
              cardWidth: width,
              cardHeight: height,
              ...(collector.turn ? { frameWidth: height, frameHeight: width } : {}),
            }),
          })
        : layout.footer && footerInkResolved && footerArtist !== null
          ? FooterBake({
              slot: layout.footer,
              ink: footerInkResolved,
              // (A footer its brush rides cuts a long line itself: one "…"
              // where every line ends — the preview's same text.)
              artist: inlineBrushFooterLine(layout, footerArtist),
              // A profile with a © slot prints the custom text THERE (line
              // 2), never at this line's end.
              watermarkText: layout.copyrightSlot ? null : watermarkText,
              cardWidth: width,
              turn: layout.footerTurn ?? 0,
              aspect,
              brush: layout.footerBrush?.inline
                ? {
                    width: Math.round((layout.footerBrush.rect.widthPct / 100) * width),
                    height: Math.round((layout.footerBrush.rect.heightPct / 100) * height),
                    gap: Math.round((layout.footerBrush.inline.gapPct / 100) * width),
                  }
                : null,
            })
          : null}

      {/* The paintbrush before the artist (FrameProfile.footerBrush, TODO
          4.10b: the 2003 frame) — our own path at the profile's rect, in
          the footer's ink on this master; the preview's twin. */}
      {!collector && layout.footer && layout.footerBrush && !layout.footerBrush.inline && footerInkResolved ? (
        <svg
          width={(layout.footerBrush.rect.widthPct / 100) * width}
          height={(layout.footerBrush.rect.heightPct / 100) * height}
          viewBox={FOOTER_BRUSH_VIEWBOX}
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            left: (layout.footerBrush.rect.leftPct / 100) * width,
            top: (layout.footerBrush.rect.topPct / 100) * height,
            zIndex: 20,
          }}
        >
          <path d={FOOTER_BRUSH_PATH} fill={footerInkResolved.colorHex} fillRule="evenodd" />
        </svg>
      ) : null}

      {/* Showcase tints the title italic via the Band `italic` prop above. */}
      {isShowcase ? null : null}

      {/* Free-tier BRAND mark — pipglyph.com, baked into the pixels so it
          can't be stripped client-side. Paid exports pass brandMark=false.
          Never a WotC mark; the MTG-style frame itself is always free. On a
          collector card (TODO 4.9b) the same mark sits in the line's © slot
          (collectorLayout's anchor: right edge 93.54 %W, line 2 with a stat
          plate, else line 1) — the preview's twin. */}
      {brandMark && collector?.mark.kind === "brand"
        ? CopyrightSlotTurnedBake({
            box: unturnedCardBox(collector.turn, aspect),
            turn: collector.turn,
            zIndex: 40,
            children: BrandMarkInCollectorSlotBake({
              anchor: collector.mark.anchor,
              cardWidth: width,
              cardHeight: height,
              ...(collector.turn ? { frameHeight: width } : {}),
            }),
          })
        : null}
      {/* A centred footer's © slot (TODO 4.10a: the 1997 frame): the mark
          on display — in place of the border mark below — and a clean
          download's footer text; the preview's CopyrightSlotMark twin. */}
      {/* A TURNED © slot (layout v77: split and battle — the legal line
          down the left border) sets the same pieces in the card's unturned
          box and turns it in place (CopyrightSlotTurnedBake; the preview's
          twin). */}
      {copyright?.kind === "brand"
        ? CopyrightSlotTurnedBake({
            box: copyrightSlotBox(copyright, aspect),
            turn: copyright.turn,
            zIndex: 40,
            children: BrandMarkInCollectorSlotBake({
              anchor: copyright.anchor,
              cardWidth: width,
              cardHeight: height,
              frameHeight: copyright.turn ? width : height,
              ink: copyright.ink,
            }),
          })
        : null}
      {copyright?.kind === "text"
        ? CopyrightSlotTurnedBake({
            box: copyrightSlotBox(copyright, aspect),
            turn: copyright.turn,
            zIndex: 20,
            children: CopyrightTextBake({
              layout: copyright,
              cardWidth: width,
              frameWidth: copyright.turn ? height : width,
              frameHeight: copyright.turn ? width : height,
            }),
          })
        : null}
      {brandMark && collector?.mark.kind !== "brand" && !copyright ? (
        <div
          style={{
            position: "absolute",
            // Per-frame placement (thin-border frames centre it in their own
            // border); sized off the short side — preview mirrors both.
            right: `${markLayout.rightPct}%`,
            bottom: `${markLayout.bottomPct}%`,
            zIndex: 40,
            display: "flex",
            alignItems: "center",
            // Always the brand's face, whatever the frame's (faceOf "mark").
            fontFamily: faceOf(layout, "mark").bakeFamily,
            fontSize: fpx(0.026 * markLayout.scale, width),
            fontWeight: 600,
            letterSpacing: "0.02em",
            color: "rgba(255,255,255,0.82)",
            textShadow: "0 1px 3px rgba(0,0,0,0.8)",
            // On the art (BRAND_MARK_ON_ART): a dark pill behind it — the
            // preview's twin (brandMarkPillStyle).
            ...(markLayout.pill ? brandMarkPillBake(markLayout.scale, width) : {}),
          }}
        >
          <svg
            width={Math.round(fpx(0.03 * markLayout.scale, width))}
            height={Math.round(fpx(0.03 * markLayout.scale, width))}
            viewBox="0 0 32 32"
            style={{ marginRight: Math.round(fpx(0.008 * markLayout.scale, width)) }}
          >
            <path d={ROSE_STAR_PATH} fill="rgba(255,255,255,0.82)" />
          </svg>
          pipglyph.com
        </div>
      ) : null}
    </div>
  );
  return frameDy ? shiftedFace(face, frameDy) : face;
}

/**
 * The card's face drawn `dy` px further DOWN (TODO 4.30b: the 1993 frame's
 * white border — Unlimited's frame sits lower on the card than Alpha's): the
 * root keeps its box and its background, and its children — the art, the
 * frame, the finishes, every text — ride ONE wrapper of the card's own size
 * that far down. A wrapper, never a Fragment (Satori lays a Fragment out as
 * a zero-width flex item); the border image inside it is drawn `dy` back up,
 * on the card's edge. Every other card's tree never passes through here.
 */
function shiftedFace(face: ReactElement<{ style?: CSSProperties; children?: ReactNode }>, dy: number): ReactElement {
  return cloneElement(
    face,
    undefined,
    <div style={{ display: "flex", position: "absolute", left: 0, top: dy, width: "100%", height: "100%" }}>{face.props.children}</div>,
  );
}

const ELLIPSIS = {
  display: "flex",
  overflow: "hidden",
  whiteSpace: "nowrap" as const,
  textOverflow: "ellipsis" as const,
  minWidth: 0,
};

/**
 * A band's line (a name, a type line, the nickname plate's name): its plain
 * string exactly as ever (displayLine) — or, with markup (its `*…*` spans,
 * lib/cards/styled-line.ts), its styled RUNS: each in a box of its explicit
 * width, a word's gap as its left margin, a styled run SLANTED on the
 * display face (SLANT_STYLE, about its box's bottom) or set in the other of
 * MPlantin's roman and italic on the body face, and the row's right margin
 * the lean of a line that ends slanted — the row the fit measured. `text` is
 * what the band draws (its fit's text: whole, or cut with a "…"); `fontPx`
 * the band's own font size. An array of spans, never a Fragment (Satori).
 * The preview's bandLinePreview twin.
 */
function bandLineBake(slot: TextSlot, segments: readonly MarkupSegment[] | null, text: string, fontPx: number): React.ReactNode {
  if (!segments) return displayLine(text);
  const body = slotFace(slot).id === "body";
  const line = styledLine(segmentsOfCut(segments, text), bandMarkupOptions(slot));
  return (
    <span style={{ display: "flex", alignItems: "flex-end", flexShrink: 0, ...(line.endEm ? { marginRight: line.endEm * fontPx } : {}) }}>
      {line.runs.map((run, i) => (
        <span
          key={i}
          style={{
            width: run.widthEm * fontPx,
            flexShrink: 0,
            whiteSpace: "nowrap",
            ...(run.gapBeforeEm ? { marginLeft: run.gapBeforeEm * fontPx } : {}),
            ...(body ? { fontStyle: run.italic ? "italic" : "normal" } : run.styled ? SLANT_STYLE : {}),
          }}
        >
          {run.text}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Band — title/type line: left text + optional right glyph, same baseline.
// ---------------------------------------------------------------------------

function Band({
  slot,
  cardWidth,
  italic,
  children,
}: {
  slot: TextSlot;
  cardWidth: number;
  italic?: boolean;
  children: React.ReactNode;
}) {
  // The slot's own face (TextSlot.font) — as the preview's BandSlot reads
  // it. (Until TODO 4.8.0 this band drew the display face whatever the slot
  // said.)
  const face = slotFace(slot);
  return (
    <div
      style={{
        ...slotBox(slot.rect),
        display: "flex",
        alignItems: "center",
        // "center"/"end" align the single element (e.g. a centered token title);
        // the default spreads the name + cost / type + symbol to the edges.
        justifyContent:
          slot.align === "center"
            ? "center"
            : slot.align === "end"
              ? "flex-end"
              : "space-between",
        // The preview's `gap: 2cqw` between name and cost — without it a long
        // title ellipsized ~2% of the card width later in the bake. A title
        // slot may set its own (TextSlot.bandGapPct: the Room's doors,
        // layout v85) — the gap the fit's room is measured with.
        gap: fpx(titleBandGapPct(slot), cardWidth),
        fontFamily: face.bakeFamily,
        fontSize: fpx(slot.sizePct, cardWidth),
        fontWeight: slot.weight ?? 600,
        fontStyle: italic || slot.italic ? "italic" : "normal",
        letterSpacing: slot.letterSpacingEm ? `${slot.letterSpacingEm}em` : 0,
        textTransform: slot.uppercase ? "uppercase" : "none",
        color: slot.colorHex,
        zIndex: 20,
        // In px at this width (cardPx, layout v74 — TODO 3.5). A zero-blur
        // outline (OUTLINE_SHADOW) is never the band's: its text draws it
        // as copies (bandTextCopies, TODO 3.25) and the pips beside it
        // none — the preview's BandSlot sets it on the text alone too.
        ...(slot.shadowCss && !shadowDrawsAsCopies(slot.shadowCss) ? { textShadow: bakeShadowCss(slot.shadowCss, cardWidth) } : {}),
      }}
    >
      {children}
    </div>
  );
}

/** A band's text ink with its shadow in px at this width (bandTextStyle's
 *  output for the bake: cardPx lengths materialised, layout v74). */
function bakeBandTextStyle(ink: { color?: string; textShadow?: string }, cardWidth: number): { color?: string; textShadow?: string } {
  return ink.textShadow ? { ...ink, textShadow: bakeShadowCss(ink.textShadow, cardWidth) } : ink;
}

/**
 * The copies a band's TEXT is drawn over when its slot's shadow is a
 * zero-blur outline (OUTLINE_SHADOW — tarkirghostfire's name and type line;
 * TODO 3.25, layout v74): one per layer, in the layer's colour and offset,
 * in px at this width. Satori merges a multi-layer text-shadow into one
 * filter and the rasteriser keeps only its last layer, so the band baked a
 * one-sided up-left shadow where the browser draws a ring (the footer's
 * finding, FooterBake). Null for any other band — and for a SMALL-CAPS
 * slot, whose runs (smallCapsRuns) draw no copies: such a slot with an
 * outline would be bare here while the preview (bandTextStyle) outlines it.
 * No profile combines the two; rendering-corrections-v74.test.ts fails if
 * one does, until the small-caps runs learn the copies.
 */
function bandTextCopies(slot: TextSlot, cardWidth: number): TextShadowCopy[] | null {
  // The on-art stroke (TODO 4.36): its strokes, widest first — the
  // preview's outline layer under the band (lib/cards/text-outline.ts).
  if (slot.outline && !slot.smallCaps) return outlineStrokeCopies(slot.outline, cardWidth);
  if (!slot.shadowCss || !shadowDrawsAsCopies(slot.shadowCss) || slot.smallCaps) return null;
  return textShadowCopies(slot.shadowCss, fpx(slot.sizePct, cardWidth), cardWidth);
}

/** One copy of a band's text under it (bandTextCopies): the band's text
 *  span's style in the copy's colour with no shadow, the text moved by the
 *  layer's offset INSIDE it — so it clips to the unmoved box, as the
 *  browser clips a text-shadow to the ellipsizing span. A STROKE copy (the
 *  on-art outline, TODO 4.36) is the text unmoved and stroked, in the same
 *  box unclipped — the preview's outline layer is never clipped by the
 *  span either. */
function bandTextCopy(style: React.CSSProperties, text: React.ReactNode, copy: TextShadowCopy): React.ReactNode {
  if (copy.strokePx) {
    return (
      <span
        style={{
          ...withoutTextShadow(style),
          // Never clipped (the measured fit keeps the text inside its
          // room, and ELLIPSIS's minWidth 0 keeps the box's size): Satori's
          // mask for a clipped span's text is the glyphs' own bounding box
          // ± 10 %, which librsvg applies to the stroke too — it cut the
          // stroke flat (2026-12-02).
          overflow: "visible",
          color: copy.color,
          WebkitTextStroke: `${copy.strokePx}px ${copy.color}`,
        }}
      >
        {text}
      </span>
    );
  }
  return (
    <span style={{ ...withoutTextShadow(style), color: copy.color }}>
      <span style={{ ...ELLIPSIS, position: "relative", left: copy.dx, top: copy.dy }}>{text}</span>
    </span>
  );
}

/** A style without its text shadow — the KEY gone, never `undefined`
 *  (Satori reads every key's value). */
function withoutTextShadow(style: React.CSSProperties): React.CSSProperties {
  const { textShadow: _shadow, ...rest } = style;
  void _shadow;
  return rest;
}

/** A band's pips or set symbol in a copy (bandTextCopies): laid out — so
 *  the copy's text gets the room it gets in the band — and never drawn. */
function bandGhost(node: React.ReactNode): React.ReactNode {
  return node ? <span style={{ display: "flex", opacity: 0 }}>{node}</span> : null;
}

/** A band that centres (or end-aligns) its content — the token title and
 *  type line — rather than spreading it from the start. */
function isAligned(slot: TextSlot): boolean {
  return slot.align === "center" || slot.align === "end";
}

function bandWidth(slot: TextSlot, cardWidth: number): number {
  return (slot.rect.widthPct / 100) * cardWidth;
}

// The ELLIPSIS style for a Band's display line. In a centred (or end-aligned)
// band it also carries a negative right margin: Satori sizes the text node
// from each glyph's own advance but draws the displayLine run kerned
// (lib/render/satori-text.ts), so it centred a box wider than the ink and
// set the line left of the preview by half the run's kerning (20 px on an
// HD "Astronomy Tower" token). The margin makes the flex item the drawn
// width, which is what the browser centres. Only while the kerned line fits
// `roomPx` (the band less whatever shares it; 0 = don't judge): past that
// the node shrinks and ellipsizes, and the margin would let it run over the
// band. Start-aligned lines keep the plain style.
/** A centred kerned run's right margin (StatSlot.kernedRun): its kerned
 *  width less Satori's advance-sum box — nothing when they agree. */
function kernedRunMargin(value: string, fontPx: number, slot: StatSlot): { marginRight?: number } {
  const { box, ink } = displayRunPx(value, fontPx, 0, slotFace(slot).id);
  return box === ink ? {} : { marginRight: ink - box };
}

function alignedText(
  slot: TextSlot,
  line: string,
  fontPx: number,
  roomPx: number,
  /** The face the line is set in (the slot's; a footer passes its own). */
  face: TypeFace = slotFace(slot),
): typeof ELLIPSIS & { marginRight?: number } {
  if (!isAligned(slot)) return ELLIPSIS;
  const { box, ink } = displayRunPx(
    slot.uppercase ? line.toUpperCase() : line,
    fontPx,
    (slot.letterSpacingEm ?? 0) * fontPx,
    face.id,
  );
  return ink > roomPx || box === ink ? ELLIPSIS : { ...ELLIPSIS, marginRight: ink - box };
}

/** A small-caps name's row (TextSlot.smallCaps, TODO 4.53; the preview's
 *  smallCapsRowStyle twin): its runs as flex items on the row's bottom, a
 *  full-size line box tall (lib/cards/small-caps.ts). Every run has an
 *  explicit width, so the row is the same box in Satori and the browser and
 *  centres alike — no kerned-width margin (alignedText's) is needed. */
function smallCapsRowBake(slot: TextSlot, fontPx: number): typeof ELLIPSIS & { alignItems: "flex-end"; height: number } {
  return { ...ELLIPSIS, alignItems: "flex-end" as const, height: smallCapsRowEm(slotFace(slot)) * fontPx };
}

/** The runs of a small-caps name (the preview's smallCapsRunsPreview twin):
 *  each run in its own box (the shared width) and its face's content box at
 *  its size, a small run lifted by the descent it lacks, a word's gap as its
 *  left margin, the capital size's tracking on every run — an array of
 *  spans, never a Fragment (a Satori layout trap: render-parity.test.ts). */
function smallCapsRunsBake(
  slot: TextSlot,
  line: string,
  fontPx: number,
  /** The name's markup (its `*…*` spans): a styled run is slanted, and a
   *  name that ends slanted keeps the lean as the last run's right margin
   *  (lib/cards/small-caps.ts smallCapsStyledRuns). */
  segments?: readonly MarkupSegment[] | null,
): React.ReactElement[] {
  const face = slotFace(slot);
  const smallCapEm = slot.smallCaps ?? 1;
  const trackingPx = (slot.letterSpacingEm ?? 0) * fontPx;
  const options = { smallCapEm, letterSpacingEm: slot.letterSpacingEm, face: face.metricsId };
  const runs = segments ? smallCapsStyledRuns(segmentsOfCut(segments, line.replace(/\u00a0/g, " ")), options) : smallCapsRuns(line, options);
  const reach = segments ? smallCapsSlantReachEm(runs, face) : 0;
  return runs.map((run, i) => {
    const box = smallCapsRunBox(run, smallCapEm, face);
    return (
      <span
        key={i}
        style={{
          width: run.widthEm * fontPx,
          fontSize: box.sizeEm * fontPx,
          lineHeight: `${box.lineHeightEm * fontPx}px`,
          marginBottom: box.liftEm * fontPx,
          marginLeft: (run.gapBeforeEm + run.kernBeforeEm) * fontPx,
          letterSpacing: trackingPx,
          whiteSpace: "nowrap",
          flexShrink: 0,
          ...(run.styled ? SLANT_STYLE : {}),
          ...(reach && i === runs.length - 1 ? { marginRight: reach * fontPx } : {}),
        }}
      >
        {run.text}
      </span>
    );
  });
}

/** The footer — artist line + the owner's custom mark (the preview's footer
 *  div twin). Its ink's text shadow is CSS, except a multi-layer zero-blur
 *  outline (ON_ART_OUTLINE on a footer printed on the art, footerOnArt):
 *  Satori merges one feDropShadow per layer and the rasteriser (librsvg)
 *  keeps only the last, so the bake drew a one-sided shadow where the
 *  browser draws a ring (new-frames review 2026-09-26). That outline is
 *  drawn as one copy of the footer per layer, in the shadow's colour and
 *  offset by the layer, UNDER the footer (paint order = DOM order). Each
 *  copy clips its artist line to the unshifted line box, as the browser
 *  clips a text-shadow to the ellipsizing span's box. */
function FooterBake({
  slot,
  ink,
  artist,
  watermarkText,
  cardWidth,
  turn = 0,
  aspect,
  brush,
}: {
  /** A brush that rides the line (FrameProfile.footerBrush.inline, TODO
   *  4.15: the futureshifted footer is right-aligned): its box in px and
   *  the gap before the line. */
  brush?: { width: number; height: number; gap: number } | null;
  slot: TextSlot;
  ink: { colorHex: string; shadowCss?: string };
  artist: string;
  watermarkText: string | null | undefined;
  cardWidth: number;
  /** FrameProfile.footerTurn (TODO 4.21b): the line turned a quarter turn
   *  clockwise down a landscape card's left border — `slot.rect` is then
   *  the band it covers, drawn as its unturned box and turned in place
   *  (unturnedRect, the preview's twin). */
  turn?: 0 | 90;
  /** Card height ÷ width (the turn's box swaps the band's px sides). */
  aspect: number;
}) {
  const fontPx = fpx(slot.sizePct, cardWidth);
  const copies = ink.shadowCss ? textShadowCopies(ink.shadowCss, fontPx, cardWidth) : null;
  const face = footerFace(slot);
  const line = slotLine(face.id, artist);
  // The footer's alignment is the slot's (TODO 4.8.0): unset = the line at
  // the start and the owner's custom mark at the end, as every profile
  // prints today; "center" (or "end") sets the line alone — a custom mark
  // has no place on such a line.
  const aligned = isAligned(slot);
  const mark = watermarkText && !aligned ? slotLine(face.id, watermarkText) : null;
  const rect = turn ? unturnedRect(slot.rect, turn, aspect) : slot.rect;
  // A centred line is the drawn (kerned) width, as in a centred Band — in
  // the room the line HAS: a brush riding it (footerBrush.inline, TODO 4.15)
  // and its gap take theirs first, so a line too long is cut where every
  // line ends.
  const roomPx = (rect.widthPct / 100) * cardWidth - (brush ? brush.width + brush.gap : 0);
  const lineStyle = alignedText(slot, line, fontPx, roomPx, face);
  const box = (color: string, textShadow?: string) => ({
    ...slotBox(rect),
    ...(turn ? { transform: `rotate(${turn}deg)`, transformOrigin: "50% 50%" } : {}),
    display: "flex",
    alignItems: "center",
    justifyContent: slot.align === "center" ? ("center" as const) : slot.align === "end" ? ("flex-end" as const) : ("space-between" as const),
    fontFamily: face.bakeFamily,
    fontSize: fontPx,
    color,
    ...(textShadow ? { textShadow } : {}),
    letterSpacing: slot.letterSpacingEm ? `${slot.letterSpacingEm}em` : 0,
    textTransform: slot.uppercase ? ("uppercase" as const) : ("none" as const),
    zIndex: 20,
  });
  const brushNode = brush ? (
    <svg width={brush.width} height={brush.height} viewBox={FOOTER_BRUSH_VIEWBOX} preserveAspectRatio="none" style={{ flexShrink: 0, marginRight: brush.gap }}>
      <path d={FOOTER_BRUSH_PATH} fill={ink.colorHex} fillRule="evenodd" />
    </svg>
  ) : null;
  const footer = (
    <div style={box(ink.colorHex, copies || !ink.shadowCss ? undefined : bakeShadowCss(ink.shadowCss, cardWidth))}>
      {brushNode}
      <span style={lineStyle}>{line}</span>
      {/* Footer-right: the owner's custom mark, or nothing. (The old
          hardcoded "PipGlyph" doubled up with the brand-mark overlay —
          layout v19 removed it.) */}
      {mark ? <span style={{ display: "flex", flexShrink: 0 }}>{mark}</span> : null}
    </div>
  );
  if (!copies) return footer;
  // One wrapper (never a Fragment: Satori lays one out as a zero-width flex
  // item) the size of the card, so the copies and the footer keep their
  // card-percent boxes.
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", zIndex: 20 }}>
      {copies.map((copy, i) => (
        <div key={i} style={box(copy.color)}>
          <span style={lineStyle}>
            <span style={{ ...ELLIPSIS, position: "relative", left: copy.dx, top: copy.dy }}>{line}</span>
          </span>
          {mark ? (
            <span style={{ display: "flex", flexShrink: 0, position: "relative", left: copy.dx, top: copy.dy }}>
              {mark}
            </span>
          ) : null}
        </div>
      ))}
      {footer}
    </div>
  );
}

/**
 * The collector line (TODO 4.9b): every run of lib/cards/collector-layout.ts
 * set at its x and its line-box top — the baseline less the face's ascent
 * at the run's whole-px size, so the ink sits on the layout's baseline row
 * — with the face's own line height (ascent + descent, see the layout's
 * header). The ★ and the brush are the layout's path runs. One wrapper div
 * the size of the card (never a Fragment: Satori lays one out as a
 * zero-width flex item); the preview's CollectorBlock is its twin.
 */
function CollectorBake({
  layout,
  ink,
  cardWidth,
  cardHeight,
  frameWidth = cardWidth,
  frameHeight = cardHeight,
}: {
  layout: CollectorLayout;
  ink: string;
  cardWidth: number;
  cardHeight: number;
  /** The px box the runs' positions are % of: the card, or — a turned line
   *  (CollectorLayout.turn, the Room) — its unturned box, the card's sides
   *  swapped. Sizes stay fractions of the card's width. */
  frameWidth?: number;
  frameHeight?: number;
}) {
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", zIndex: 20 }}>
      {layout.runs.map((run, i) => {
        if (run.kind === "path") {
          const w = (run.widthPct / 100) * frameWidth;
          const h = (run.heightPct / 100) * frameHeight;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: (run.xPct / 100) * frameWidth,
                top: (run.topPct / 100) * frameHeight,
                width: w,
                height: h,
                display: "flex",
              }}
            >
              <svg
                width={w}
                height={h}
                viewBox={run.path === "star" ? COLLECTOR_STAR_VIEWBOX : COLLECTOR_BRUSH_VIEWBOX}
                preserveAspectRatio="none"
              >
                <path d={run.path === "star" ? COLLECTOR_STAR_PATH : COLLECTOR_BRUSH_PATH} fill={ink} fillRule="evenodd" />
              </svg>
            </div>
          );
        }
        const face = collectorFaceBake(run.face);
        const fontPx = fpx(run.sizePct, cardWidth);
        return (
          <span
            key={i}
            style={{
              position: "absolute",
              left: (run.xPct / 100) * frameWidth,
              top: (run.baselinePct / 100) * frameHeight - face.ascent * fontPx,
              fontFamily: face.fontFamily,
              fontWeight: face.fontWeight,
              fontSize: fontPx,
              lineHeight: run.lineHeight,
              letterSpacing: run.letterSpacingEm ? `${run.letterSpacingEm}em` : 0,
              color: ink,
              whiteSpace: "nowrap",
            }}
          >
            {run.text}
          </span>
        );
      })}
    </div>
  );
}

/** The brand mark in a collector card's © slot (TODO 4.9b): the mark block
 *  below, unchanged in face, size, ink and shadow, with its line box's top
 *  on the slot's baseline less the display face's ascent at its whole-px
 *  size and its right edge on the slot's — the preview's twin. */
function BrandMarkInCollectorSlotBake({
  anchor,
  cardWidth,
  cardHeight,
  frameHeight = cardHeight,
  ink = { kind: "light" },
}: {
  anchor: CollectorMarkAnchor;
  cardWidth: number;
  cardHeight: number;
  /** The px height the anchor's percents are of: the card's, or — a turned
   *  © slot's (layout v77) — its unturned box's, the card's WIDTH. */
  frameHeight?: number;
  /** A centred footer's © slot (TODO 4.10a) may ask for the line's printed
   *  ink, flat (lib/cards/copyright-slot.ts); the collector slot never does. */
  ink?: CopyrightMarkInk;
}) {
  const fontPx = fpx(anchor.sizePct, cardWidth);
  const scale = anchor.sizePct / 0.026;
  const color = ink.kind === "flat" ? ink.colorHex : BRAND_MARK_LIGHT_INK;
  return (
    <div
      style={{
        position: "absolute",
        right: `${100 - anchor.rightPct}%`,
        top: (anchor.baselinePct / 100) * frameHeight - COLLECTOR_FACES.display.ascent * fontPx,
        zIndex: 40,
        display: "flex",
        alignItems: "center",
        fontFamily: BRAND_FACE.bakeFamily,
        fontSize: fontPx,
        lineHeight: anchor.lineHeight,
        fontWeight: 600,
        letterSpacing: "0.02em",
        color,
        ...(ink.kind === "light" ? { textShadow: bakeShadowCss(BRAND_MARK_LIGHT_SHADOW, cardWidth) } : {}),
      }}
    >
      <svg
        width={Math.round(fpx(0.03 * scale, cardWidth))}
        height={Math.round(fpx(0.03 * scale, cardWidth))}
        viewBox="0 0 32 32"
        style={{ marginRight: Math.round(fpx(0.008 * scale, cardWidth)) }}
      >
        <path d={ROSE_STAR_PATH} fill={color} />
      </svg>
      pipglyph.com
    </div>
  );
}

/** A centred footer's © slot on a clean download (TODO 4.10a): the card's
 *  footer text at the layout's pen x, its line box's top the baseline less
 *  the face's ascent at the whole-px size, in the line's printed ink — the
 *  preview's CopyrightSlotText twin (the collector line's run, one face). */
function CopyrightTextBake({
  layout,
  cardWidth,
  frameWidth,
  frameHeight,
}: {
  layout: Extract<CopyrightSlotLayout, { kind: "text" }>;
  cardWidth: number;
  /** The px box the layout's percents are of: the card, or — a turned ©
   *  slot's (layout v77) — its unturned box, the card's sides swapped. */
  frameWidth: number;
  frameHeight: number;
}) {
  const fontPx = fpx(layout.sizePct, cardWidth);
  return (
    <span
      style={{
        position: "absolute",
        left: (layout.xPct / 100) * frameWidth,
        top: (layout.baselinePct / 100) * frameHeight - layout.face.ascentEm * fontPx,
        zIndex: 20,
        fontFamily: layout.face.bakeFamily,
        fontSize: fontPx,
        lineHeight: layout.lineHeight,
        color: layout.colorHex,
        whiteSpace: "nowrap",
      }}
    >
      {layout.text}
    </span>
  );
}

/** A © slot's pieces where the slot is TURNED (CopyrightSlot.turn, layout
 *  v77: split and battle): set in the card's unturned box (copyrightSlotBox)
 *  and turned in place about its centre, as FooterBake turns the footer —
 *  the preview's CopyrightSlotTurned twin. An unturned slot's pieces are
 *  returned as they are (card-percent boxes, as before). */
function CopyrightSlotTurnedBake({
  box,
  turn,
  zIndex,
  children,
}: {
  box: Rect | null;
  turn: 90 | undefined;
  zIndex: number;
  children: React.ReactElement;
}) {
  if (!box || !turn) return children;
  return (
    <div style={{ ...slotBox(box), transform: `rotate(${turn}deg)`, transformOrigin: "50% 50%", display: "flex", zIndex }}>
      {children}
    </div>
  );
}

/** The brand mark's pill on the art (BRAND_MARK_PILL, TODO 3.23) in px —
 *  the preview sets the same fractions in cqw / em. */
function brandMarkPillBake(scale: number, width: number) {
  const fontPx = fpx(0.026 * scale, width);
  const padX = Math.round(BRAND_MARK_PILL.padXPct * scale * width);
  const padY = Math.round(BRAND_MARK_PILL.padYPct * scale * width);
  return {
    background: BRAND_MARK_PILL.fill,
    padding: `${padY}px ${padX}px`,
    borderRadius: Math.round(fontPx * BRAND_MARK_PILL.radiusEm) + padY,
  };
}

/** A split type line (TextSlot.split, TODO 3.24): the two halves in their
 *  own bands at one size — the preview's SplitTypeLine twin. A centred half
 *  centres on its kerned width (alignedText). One wrapper div, never a
 *  Fragment (Satori lays a Fragment out as a zero-width flex item). */
function SplitTypeBake({
  slot,
  split,
  parts,
  markupParts,
  ink,
  cardWidth,
}: {
  slot: TextSlot;
  split: TypeLineSplit;
  parts: [string, string];
  /** The two halves with their italic words (null: no markup). */
  markupParts?: [string, string] | null;
  ink: { color?: string; textShadow?: string };
  cardWidth: number;
}) {
  const half = (rect: Rect, align: SlotAlign, text: string, markup: string | undefined) => {
    const band: TextSlot = { ...slot, rect, align };
    const line = displayLine(text);
    const segments = bandSegments(markup);
    return (
      <Band slot={band} cardWidth={cardWidth}>
        <span
          style={{
            ...(segments ? ELLIPSIS : alignedText(band, line, fpx(slot.sizePct, cardWidth), bandWidth(band, cardWidth))),
            ...ink,
            ...textDyBake(slot, cardWidth),
          }}
        >
          {bandLineBake(band, segments, text, fpx(slot.sizePct, cardWidth))}
        </span>
      </Band>
    );
  };
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", zIndex: 20 }}>
      {half(split.leftRect, split.leftAlign ?? "start", parts[0], markupParts?.[0])}
      {parts[1] ? half(split.rightRect, split.rightAlign ?? "center", parts[1], markupParts?.[1]) : null}
    </div>
  );
}

/** The drawn disc of a "disc" basic-symbol slot, in the frame colour's
 *  fill — drawn before the frame so a see-through socket's ring overlaps its
 *  edge (the preview's BasicSymbolDisc twin). */
function BasicSymbolDiscBake({
  plan,
  colorKey,
  cardWidth,
  cardHeight,
}: {
  plan: BasicSymbolPlan;
  colorKey: string;
  cardWidth: number;
  cardHeight: number;
}) {
  const box = basicSymbolBox(plan.slot.rect, cardHeight / cardWidth);
  const d = Math.round((box.widthPct / 100) * cardWidth);
  return (
    <div
      style={{
        position: "absolute",
        left: Math.round((box.leftPct / 100) * cardWidth),
        top: Math.round((box.topPct / 100) * cardHeight),
        width: d,
        height: d,
        borderRadius: d / 2,
        background: BASIC_SYMBOL_DISC_FILL[colorKey] ?? BASIC_SYMBOL_DISC_FILL.c,
      }}
    />
  );
}

/** A basic land's symbol in its slot (TODO 3.24): the mana glyph in the
 *  printed ink with its halo, the slot's symbol image for that key, or an
 *  explicit preset / custom watermark contained in the box — the preview's
 *  BasicSymbol twin. */
function BasicSymbolBake({
  plan,
  cardWidth,
  cardHeight,
}: {
  plan: BasicSymbolPlan;
  cardWidth: number;
  cardHeight: number;
}) {
  const box = basicSymbolBox(plan.slot.rect, cardHeight / cardWidth);
  const d = Math.round((box.widthPct / 100) * cardWidth);
  const inner = Math.round(d * BASIC_SYMBOL_GLYPH_SCALE);
  const { mark } = plan;
  const assetPath = mark.kind === "mana" ? basicSymbolAssetPath(plan.slot, mark.key) : null;
  const assetUrl = assetPath ? getFrameAssetDataUrl(assetPath) : null;
  const imageSrc =
    mark.kind === "custom" ? mark.url : mark.kind === "preset" ? getWatermarkDataUrl(mark.key) : assetUrl;
  return (
    <div
      style={{
        position: "absolute",
        left: Math.round((box.leftPct / 100) * cardWidth),
        top: Math.round((box.topPct / 100) * cardHeight),
        width: d,
        height: d,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: plan.opacity,
        zIndex: 10,
      }}
    >
      {imageSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageSrc}
          alt=""
          width={assetUrl ? d : inner}
          height={assetUrl ? d : inner}
          style={{ objectFit: "contain" }}
        />
      ) : mark.kind === "mana" ? (
        <span
          style={{
            fontFamily: '"Mana"',
            fontSize: Math.round(basicSymbolGlyphSizePct(plan.slot.rect, cardHeight / cardWidth) * cardWidth),
            lineHeight: 1,
            color: BASIC_SYMBOL_INK[mark.key] ?? BASIC_SYMBOL_INK.c,
            textShadow: BASIC_SYMBOL_HALO,
          }}
        >
          {getManaCodepoint(mark.key) ?? ""}
        </span>
      ) : null}
    </div>
  );
}

/** A Keyrune set glyph with its profile's keyline (FrameProfile
 *  .setSymbolKeyline; the preview's twin is the glyph's CSS text-shadow). A
 *  multi-layer zero-blur keyline is drawn as one copy of the glyph per
 *  layer, in the layer's colour and offset, UNDER the glyph (paint order =
 *  DOM order) — Satori merges a multi-layer text-shadow into one filter and
 *  librsvg keeps only the last layer (FooterBake, TODO 3.25). The copies are
 *  absolute, so the glyph's box — and the type band's layout and the drawn
 *  width setSymbolDrawnPx reads from lib/cards/keyrune-metrics.ts — is the
 *  plain glyph's. Any other shadow stays CSS. */
function KeylinedKeyruneGlyph({
  glyph,
  fontSize,
  color,
  keyline,
  wrap,
}: {
  glyph: string;
  fontSize: number;
  color: string;
  keyline: string;
  /** SetSymbolGlyph's `wrap`, on the outer element. */
  wrap?: React.CSSProperties;
}) {
  const style = { display: "flex", fontFamily: '"Keyrune"', fontSize, lineHeight: 1, color, ...wrap };
  const copies = textShadowCopies(keyline, fontSize);
  if (!copies) return <span style={{ ...style, textShadow: keyline }}>{glyph}</span>;
  return (
    <span style={{ ...style, position: "relative" }}>
      {copies.map((copy, i) => (
        <span key={i} style={{ display: "flex", position: "absolute", left: copy.dx, top: copy.dy, color: copy.color }}>
          {glyph}
        </span>
      ))}
      <span style={{ display: "flex" }}>{glyph}</span>
    </span>
  );
}

/** A pip in an on-art stroke's copy (TODO 4.36): the outline's ring and
 *  colour, in px at this render. */
type PipSilhouette = { ringPx: number; colorHex: string };
/** A pip in an outlined slot's INK (TODO 4.36): a symbol with no disc
 *  ({E}) takes the slot's light ink — its own dark ink merged into the black
 *  outline (ManaGem `bareInk`). */
type PipBareInk = { bareInk: string };

/** A disc `size` px wide as an on-art stroke's copy draws it: the
 *  outline's colour, grown by its ring — and, where the frame's symbol
 *  style shadows the disc, that shadow grown too (the preview's outline
 *  layer grows the disc AND its shadow). The grown discs are discs of their
 *  own, absolutely placed in the pip's box — never a box-shadow spread:
 *  Satori draws a spread as a stroke, which an overflow-hidden box's mask
 *  (its region the disc's own box ± 10 %) cut square. */
function PipSilhouetteDisc({
  size,
  symbols,
  silhouette,
  style,
}: {
  size: number;
  symbols: SymbolStyleSpec;
  silhouette: PipSilhouette;
  style?: Record<string, unknown>;
}) {
  const grown = size + 2 * silhouette.ringPx;
  const { left, down } = discShadowPx(symbols, size);
  const disc = (dx: number, dy: number, key: string) => (
    <span
      key={key}
      style={{
        position: "absolute",
        left: dx - silhouette.ringPx,
        top: dy - silhouette.ringPx,
        width: grown,
        height: grown,
        borderRadius: grown,
        background: silhouette.colorHex,
      }}
    />
  );
  return (
    <span style={{ display: "flex", position: "relative", flexShrink: 0, width: size, height: size, ...style }}>
      {left || down ? disc(left ? -left : 0, down, "shadow") : null}
      {disc(0, 0, "disc")}
    </span>
  );
}

// ManaGem — one mana pip the way the stored card draws it: a colored disc
// with the dark symbol centered on top. `size` is the disc diameter. WHAT it
// draws — the disc's colour, the ink, the glyph's size, a hybrid / twobrid
// disc's 135° fill and its two half-symbols' size and corners — is
// lib/cards/mana-gem.ts's manaGemSpec, the one description the preview's
// CardPip draws too (components/cards/mana-cost-glyphs.tsx); this component
// only lays it out for Satori. A one-colour symbol mana-font has no glyph
// for draws nothing.
function ManaGem({
  suffix: symbol,
  size: pipSize,
  style,
  symbols,
  silhouette,
  bareInk,
  ringKey,
  spec,
}: {
  /** A socketed COST pip's frame key (the futureshifted frame, TODO 4.15):
   *  the ring of a generic, colourless or two-colour pip is the frame's
   *  colour (lib/cards/mana-gem.ts FUTURE_PIP). */
  ringKey?: string;
  /** The pip already resolved (a ringed pip's inner gem, drawn in its
   *  socket). */
  spec?: ManaGemSpec;
  suffix: string;
  /** A PLAIN pip's disc here; the gem's own disc is the spec's `discPx`
   *  (a Phyrexian symbol's is larger — the cost row centres it, the rules
   *  text places it: RulesItemBake). */
  size: number;
  style?: Record<string, unknown>;
  /** The frame's symbol style: the disc's shadow and the {T} it draws. */
  symbols: SymbolStyleSpec;
  /** The on-art stroke's copy (TODO 4.36): the gem's SHAPE in the
   *  outline's colour, ringed by it — its disc (and the style's shadow, as
   *  the preview's outline layer grows both), or a bare symbol's glyph
   *  stroked — at the gem's own size and place. */
  silhouette?: PipSilhouette;
  /** A symbol with no disc ({E}) on an outlined slot (TODO 4.36): its ink
   *  is the slot's light ink, not its own dark one — the outline is black,
   *  and the dark glyph merged into it (the preview's CardPip `bareInk`). */
  bareInk?: string;
}) {
  const resolved = spec ?? manaGemSpec(symbol, pipSize, symbols, ringKey);
  if (resolved.ring) {
    // A socketed pip (the futureshifted cost): the ring as one image, the
    // pip drawn at its face's size in the middle — the preview's CardPip
    // twin.
    const { ring, ...inner } = resolved;
    const off = Math.round((ring.outerPx - inner.discPx) / 2);
    return (
      <span style={{ display: "flex", position: "relative", width: ring.outerPx, height: ring.outerPx, ...style }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ring.href} alt="" width={ring.outerPx} height={ring.outerPx} style={{ position: "absolute", left: 0, top: 0, width: ring.outerPx, height: ring.outerPx }} />
        <ManaGem suffix={symbol} size={pipSize} symbols={symbols} spec={inner as ManaGemSpec} style={{ position: "absolute", left: off, top: off }} />
      </span>
    );
  }
  const gem = resolved;
  const size = gem.discPx;
  if (silhouette) {
    if (gem.kind === "solid" && gem.bg === null) {
      const cp = getManaCodepoint(gem.suffix);
      if (!cp) return null;
      return (
        <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: size, height: size, ...style }}>
          <span
            style={{
              display: "flex",
              fontFamily: '"Mana"',
              fontSize: gem.glyphPx,
              lineHeight: 1,
              color: silhouette.colorHex,
              WebkitTextStroke: `${2 * silhouette.ringPx}px ${silhouette.colorHex}`,
            }}
          >
            {cp}
          </span>
        </span>
      );
    }
    return <PipSilhouetteDisc size={size} symbols={symbols} silhouette={silhouette} style={style} />;
  }
  // The style's hard offset shadow ("modern": 0.06 of the disc left, 0.07
  // down, each at least 1 px, #111); no property at all for a style
  // without one, nor for a symbol with no disc ({E}).
  const shadowCss = gem.kind === "solid" && gem.bg === null ? undefined : discShadowCss(symbols, size);
  const shadow = shadowCss ? { boxShadow: shadowCss } : {};

  if (gem.kind === "split") {
    const half = (h: ManaGemHalf) => {
      const cp = getManaCodepoint(h.suffix);
      return cp ? (
        <span
          style={{
            position: "absolute",
            top: h.topPx,
            left: h.leftPx,
            display: "flex",
            fontFamily: '"Mana"',
            fontSize: gem.halfPx,
            lineHeight: 1,
            color: gem.ink,
          }}
        >
          {cp}
        </span>
      ) : null;
    };
    return (
      <span
        style={{
          display: "flex",
          position: "relative",
          width: size,
          height: size,
          borderRadius: size,
          background: gem.background,
          ...shadow,
          overflow: "hidden",
          ...style,
        }}
      >
        {half(gem.top)}
        {half(gem.bottom)}
      </span>
    );
  }

  if (gem.kind === "blank") {
    // An owner's own symbol with no picture (layout v76): a plain
    // colourless disc, nothing on it — the preview's CardPip twin.
    return (
      <span
        style={{ display: "flex", width: size, height: size, borderRadius: size, background: gem.bg, ...shadow, ...style }}
      />
    );
  }

  if (gem.kind === "image") {
    // A style's own symbol IMAGE (the 1993 frame's five colour symbols,
    // TODO 4.10c): the whole pip, in the disc's box — the same element an
    // owner's custom pip draws. frameAssetPathsFor warmed it; a bucket
    // image that failed to load threw there (FrameAssetUnavailableError).
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={getFrameOverlayDataUrl(gem.path) ?? TRANSPARENT_PIXEL}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size, borderRadius: size, objectFit: "cover", ...shadow, ...style }}
      />
    );
  }

  const cp = getManaCodepoint(gem.suffix);
  if (!cp) return null;
  return (
    <span
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: size,
        // No disc at all for a bare symbol ({E}).
        ...(gem.bg === null ? {} : { background: gem.bg }),
        ...shadow,
        ...style,
      }}
    >
      {gem.flake ? (
        <SnowFlake flake={gem.flake} ink={gem.ink} />
      ) : (
        <span
          style={{
            display: "flex",
            // mana-font: 0.95em glyph in a 1.3em disc.
            fontFamily: '"Mana"',
            fontSize: gem.glyphPx,
            lineHeight: 1,
            color: gem.bg === null && bareInk ? bareInk : gem.ink,
          }}
        >
          {cp}
        </span>
      )}
    </span>
  );
}

// The prints' snow flake (layout v49): lib/cards/mana-gem.ts's SnowFlakeSpec
// as an inline SVG — the font's white parts outlined in the ink and filled
// white (Satori has no text stroke). The preview's CardPip draws the same
// element from the same spec.
function SnowFlake({ flake, ink }: { flake: SnowFlakeSpec; ink: string }) {
  return (
    <svg width={flake.sizePx} height={flake.sizePx} viewBox={flake.viewBox} xmlns="http://www.w3.org/2000/svg">
      <path d={flake.d} fill={ink} stroke={ink} strokeWidth={flake.outlineWidth} strokeLinejoin="miter" strokeMiterlimit={SNOW_FLAKE_MITRE} />
      <path d={flake.d} fill={flake.fill} stroke={flake.fill} strokeWidth={flake.fillWidth} strokeLinejoin="miter" strokeMiterlimit={SNOW_FLAKE_MITRE} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// CostGlyphs — Satori-side mana-cost renderer (gem discs, like real cards).
// ---------------------------------------------------------------------------

function CostGlyphs({
  cost,
  fontSize,
  overrides,
  symbols,
  dy = 0,
  dx = 0,
  silhouette,
  bareInk,
}: {
  cost: string;
  fontSize: number;
  /** An outlined name's ink row (TODO 4.36): a disc-less symbol's light ink. */
  bareInk?: string;
  /** The on-art stroke's copy of the row (TODO 4.36): every disc black and
   *  ringed by the outline (PipSilhouette), a text token laid out unseen. */
  silhouette?: PipSilhouette;
  /** Card owner's custom pip icons — see lib/pips/override.ts. */
  overrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
  /** Vertical nudge in px (profile.costDy) — the preview's translate. */
  dy?: number;
  /** Horizontal nudge in px (profile.costDx, layout v61) — the same
   *  translate; the row's layout box, which the name's room is measured
   *  against, stays where the band put it. */
  dx?: number;
}) {
  const tokens = tokenize(cost);
  if (tokens.length === 0) return <span style={{ display: "flex" }} />;

  return (
    <span
      style={{
        display: "flex",
        alignItems: "center",
        ...(dy || dx ? { transform: `translate(${dx}px, ${dy}px)` } : {}),
        // The style's pip gap (COST_PIP_GAP of the disc on every style but
        // "original", whose prints set the discs further apart); a fitted
        // bar measures a cost with the same gap (costRowWidthPct).
        gap: costPipGapPx(symbols, fontSize),
      }}
    >
      {tokens.map((token, i) => {
        if (token.kind === "text") {
          return (
            <span
              key={`t-${i}`}
              style={{
                ...(silhouette ? { opacity: 0 } : {}),
                color: "#a4a4b0",
                fontSize: Math.round(fontSize * 0.6),
                letterSpacing: 1,
                textTransform: "uppercase",
              }}
            >
              {token.value}
            </span>
          );
        }
        const overrideSrc = pipOverrideForToken(token, overrides);
        if (overrideSrc && silhouette) {
          // An owner's pip is a plain disc: its silhouette is the disc's.
          return <PipSilhouetteDisc key={`g-${i}`} size={fontSize} symbols={symbols} silhouette={silhouette} />;
        }
        if (overrideSrc) {
          // Same box + hard shadow as the ManaGem disc it replaces, so
          // custom pips line up exactly with standard ones beside them.
          const shadow = discShadowCss(symbols, fontSize);
          return (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              key={`g-${i}`}
              src={overrideSrc}
              alt=""
              width={fontSize}
              height={fontSize}
              style={{
                width: fontSize,
                height: fontSize,
                borderRadius: fontSize,
                objectFit: "cover",
                ...(shadow ? { boxShadow: shadow } : {}),
              }}
            />
          );
        }
        const suffix = tokenSuffix(token);
        if (!suffix) return null;
        return <ManaGem key={`g-${i}`} suffix={suffix} size={fontSize} symbols={symbols} silhouette={silhouette} bareInk={bareInk} />;
      })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// The futureshifted cost (TODO 4.15, FrameProfile.costArc): each pip on its
// own socket down the art's left arc — lib/cards/future-frame.ts places
// them; whole px, centred on each socket. The preview's CostArcOverlay is
// its twin.
// ---------------------------------------------------------------------------
function CostArcBake({
  cost,
  arc,
  overrides,
  symbols,
  ringKey,
  cardWidth,
  cardHeight,
}: {
  cost: string;
  arc: CostArcSlot;
  overrides?: PipOverrides | null;
  symbols: SymbolStyleSpec;
  ringKey: string;
  cardWidth: number;
  cardHeight: number;
}) {
  // Only what draws takes a socket: a word, or a symbol the font has no
  // glyph for, leaves no hole in the arc (the preview's twin).
  const tokens = tokenize(cost).filter((token) => {
    if (token.kind === "text") return false;
    if (pipOverrideForToken(token, overrides)) return true;
    const suffix = tokenSuffix(token);
    return suffix != null && drawsManaGem(suffix, symbols);
  });
  const places = costArcPlacements(arc, tokens.length, cardHeight / cardWidth);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: cardWidth, height: cardHeight, display: "flex", zIndex: 20 }}>
      {tokens.map((token, i) => {
        const place = places[i];
        const size = Math.round((place.discPct / 1) * cardWidth);
        const left = Math.round((place.xPct / 100) * cardWidth - size / 2);
        const top = Math.round((place.yPct / 100) * cardHeight - size / 2);
        const box = { position: "absolute" as const, left, top, width: size, height: size, display: "flex" };
        const overrideSrc = pipOverrideForToken(token, overrides);
        const suffix = tokenSuffix(token);
        if (overrideSrc) {
          // An owner's own picture sits in a socket too (the preview's
          // CardPip twin): the ring, the picture at the face's size.
          const socket = pictureSocket(suffix ?? null, size, symbols, ringKey);
          if (!socket) {
            return (
              <span key={i} style={box}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={overrideSrc} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: size, objectFit: "cover" }} />
              </span>
            );
          }
          const face = socket.facePx;
          const off = Math.round((socket.ring.outerPx - face) / 2);
          return (
            <span key={i} style={box}>
              <span style={{ display: "flex", position: "relative", width: socket.ring.outerPx, height: socket.ring.outerPx }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={socket.ring.href} alt="" width={socket.ring.outerPx} height={socket.ring.outerPx} style={{ position: "absolute", left: 0, top: 0, width: socket.ring.outerPx, height: socket.ring.outerPx }} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={overrideSrc} alt="" width={face} height={face} style={{ position: "absolute", left: off, top: off, width: face, height: face, borderRadius: face, objectFit: "cover" }} />
              </span>
            </span>
          );
        }
        if (!suffix) return null;
        return (
          <span key={i} style={box}>
            <ManaGem suffix={suffix} size={size} symbols={symbols} ringKey={ringKey} />
          </span>
        );
      })}
    </div>
  );
}

// The futureshifted type icon (TODO 4.15, FrameProfile.typeIcon): the card
// type's glyph — the Mana font's, OFL — centred in the master's disc, in the
// master's ink. The preview's TypeIconOverlay is its twin.
function TypeIconBake({
  slot,
  suffix,
  ink,
  cardWidth,
}: {
  slot: TypeIconSlot;
  suffix: string;
  ink: string;
  cardWidth: number;
}) {
  const cp = getManaCodepoint(suffix);
  if (!cp) return null;
  return (
    <div style={{ ...slotBox(slot.rect), display: "flex", alignItems: "center", justifyContent: "center", zIndex: 20 }}>
      <span style={{ display: "flex", fontFamily: '"Mana"', fontSize: fpx(slot.sizePct, cardWidth), lineHeight: 1, color: ink }}>{cp}</span>
    </div>
  );
}

// One rules item inside a run — a word or an inline pip. Real cards print
// reminder text full-ink italic (no dimming), so emphasis is italics only.
// A pip sits at the layout's own top in its line box (`top`, the metrics'
// pipTopPx: centred on the capitals, layout v36) — its run is the line box
// tall, so `alignSelf: flex-start` + that margin place the disc exactly.
function RulesItemBake({
  item,
  glyph,
  top,
  gapBefore,
  overrides,
  symbols: cardSymbols,
  pipMode,
}: {
  item: RulesItem;
  glyph: number;
  /** A pip's top in its line box (RulesMetrics.pipTopPx). */
  top: number;
  gapBefore: number;
  overrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
  /** An on-art stroke's copy of the box (TODO 4.36): the pip's silhouette
   *  ringed by the outline, or "ghost" — laid out, never drawn (the
   *  narrower strokes' copies: the widest draws the ring). */
  pipMode?: PipSilhouette | "ghost" | PipBareInk;
}) {
  // A pip in the rules text: the style's shadow only where an inline pip
  // carries one (inlineSymbolStyle — the 2003 prints shadow the cost alone).
  const symbols = inlineSymbolStyle(cardSymbols);
  if (item.t === "m") {
    const overrideSrc = pipOverrideForSuffix(item.suffix, overrides);
    const place: React.CSSProperties = {
      alignSelf: "flex-start",
      // A larger disc (a Phyrexian symbol) keeps a plain pip's centre: it
      // starts the layout's pipRisePx above `top`. An owner's image is a
      // plain pip.
      marginTop: top - (overrideSrc ? 0 : pipRisePx(item.suffix, glyph, symbols)),
      ...(gapBefore ? { marginLeft: gapBefore } : {}),
      ...(pipMode === "ghost" ? { opacity: 0 } : {}),
    };
    if (pipMode && pipMode !== "ghost" && !("bareInk" in pipMode)) {
      // An owner's image is a plain disc; a gem draws its own shape.
      if (overrideSrc) return <PipSilhouetteDisc size={glyph} symbols={symbols} silhouette={pipMode} style={place as Record<string, unknown>} />;
      return <ManaGem suffix={item.suffix} size={glyph} style={place as Record<string, unknown>} symbols={symbols} silhouette={pipMode} />;
    }
    if (overrideSrc) {
      // Same box + hard shadow as the ManaGem disc it replaces.
      const shadow = discShadowCss(symbols, glyph);
      return (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={overrideSrc}
          alt=""
          width={glyph}
          height={glyph}
          style={{
            width: glyph,
            height: glyph,
            borderRadius: glyph,
            objectFit: "cover",
            ...(shadow ? { boxShadow: shadow } : {}),
            ...place,
          }}
        />
      );
    }
    return (
      <ManaGem
        suffix={item.suffix}
        size={glyph}
        style={place as Record<string, unknown>}
        symbols={symbols}
        bareInk={pipMode && pipMode !== "ghost" && "bareInk" in pipMode ? pipMode.bareInk : undefined}
      />
    );
  }
  return (
    <span
      style={{
        display: "flex",
        fontStyle: item.em ? "italic" : "normal",
        ...(gapBefore ? { marginLeft: gapBefore } : {}),
      }}
    >
      {bakeText(item.v)}
    </span>
  );
}

// RulesLinesBake — the lines lib/cards/rules-layout.ts broke a text into
// (layout v33), drawn at one target's whole px (metricsFor): the walker
// rows' abilities and the saga rail's text. Satori never wraps them: each
// line is a `nowrap` flex row exactly one line box tall, its runs
// `flexShrink: 0`, a word gap as the marginLeft of every run after the first
// (no container `gap` — Satori does that with negative margins), every word
// its own span (Satori ceils each text node's width, which is how the layout
// measured it) set at the line box's height, each run the line box tall and
// its pips at the layout's pipTopPx (layout v36). A paragraph
// starts the fixed gap below the last. The preview's RulesLines draws the
// same lines.
function RulesLinesBake({
  blocks,
  metrics: m,
  overrides,
  symbols,
}: {
  blocks: readonly RulesBlock[];
  metrics: RulesMetrics;
  overrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
}) {
  const lineHeight = m.linePx / m.fontPx;
  const rows: React.ReactNode[] = [];
  blocks.forEach((block, bi) => {
    // The layout's gap (no bar on these rows) and a bullet mode's hang
    // (TODO 3.16) — the preview's RulesLines reads the same two.
    const gap = gapBefore(blocks, bi, m, false);
    if (block.kind === "blank") {
      rows.push(
        <div key={`blank-${bi}`} style={{ display: "flex", flexShrink: 0, height: m.blankLinePx, marginTop: gap }} />,
      );
      return;
    }
    block.lines.forEach((line, li) => {
      const hang = hangIndentPx(block, li, m);
      rows.push(
        <div
          key={`${bi}-${li}`}
          style={{
            display: "flex",
            flexDirection: "row",
            flexWrap: "nowrap",
            alignItems: "center",
            flexShrink: 0,
            height: m.linePx,
            ...(li === 0 && gap ? { marginTop: gap } : {}),
            ...(hang > 0 ? { marginLeft: hang } : {}),
          }}
        >
          {line.runs.map((run, ri) => (
            <div
              key={ri}
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                flexShrink: 0,
                height: m.linePx,
                ...(ri > 0 ? { marginLeft: m.wordGapPx } : {}),
              }}
            >
              {run.map((it, i) =>
                it.t === "m" ? (
                  <RulesItemBake
                    key={i}
                    item={it}
                    glyph={m.pipPx}
                    top={m.pipTopPx}
                    overrides={overrides}
                    symbols={symbols}
                    gapBefore={i > 0 && run[i - 1].t === "m" ? m.pipGapPx : 0}
                  />
                ) : (
                  <span
                    key={i}
                    style={{
                      display: "flex",
                      flexShrink: 0,
                      whiteSpace: "nowrap",
                      lineHeight,
                      fontStyle: it.em ? "italic" : "normal",
                    }}
                  >
                    {bakeText(it.v)}
                  </span>
                ),
              )}
            </div>
          ))}
        </div>,
      );
    });
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", flexShrink: 0, fontSize: m.fontPx }}>
      {rows}
    </div>
  );
}

// RulesBoxBake — the bake's rules box (layout v33, TODO 3.29): a fitted
// lib/cards/rules-layout.ts layout drawn line by line at one target
// (lib/cards/rules-box.ts rulesDraw) — the preview's RulesBox twin. The
// renderer never wraps: each line is a nowrap flex row exactly its line box
// tall, its runs never shrink, each word is its own text node (Satori
// measures it ceiled to the px, as the layout does) with the line box as its
// line height, word gaps are margins (never a container `gap`, which Satori
// lays out with negative margins), pips are whole-px discs. Rules paragraphs,
// blank lines, and the flavor text with its 1 px bar where the frame prints
// one, all at the layout's fixed gaps. Used for the main box on every
// template, the adventure page and the second faces (turned in place by
// `rotation`, laid out in their own frame). `clip: false` draws past the box
// (the no-clip tests only).
export function RulesBoxBake({
  layout,
  target,
  colorHex,
  zIndex = 20,
  rotation = 0,
  overrides,
  symbols = symbolStyle(undefined),
  clip = true,
  outline,
}: {
  layout: RulesLayout;
  target: RulesTarget;
  colorHex: string;
  zIndex?: number;
  rotation?: number;
  overrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts); "modern" when
   *  the caller names none (the exported box's tests). */
  symbols?: SymbolStyleSpec;
  clip?: boolean;
  /** The on-art stroke (TextSlot.outline, TODO 4.36) and the card's width
   *  in px at this render: the box is drawn once per stroke under itself
   *  (lib/cards/text-outline.ts) — the preview's outline layer. */
  outline?: { outline: TextOutline; cardWidth: number };
}) {
  if (outline) {
    const strokes = outlineStrokeCopies(outline.outline, outline.cardWidth);
    const ringPx = outlineRadiusPx(outline.outline, outline.cardWidth);
    const box = (mode: RulesStrokeMode | null, key: string) =>
      RulesBoxDrawBake({ layout, target, colorHex, zIndex, rotation, overrides, symbols, clip, strokeMode: mode, key, bareInk: colorHex });
    // One wrapper the card's size (never a Fragment: Satori lays one out
    // as a zero-width flex item), so every copy keeps its card-percent box.
    return (
      <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", zIndex }}>
        {strokes.map((s, i) =>
          box({ strokePx: s.strokePx, colorHex: s.color, ringPx: i === 0 ? ringPx : null }, `outline-${i}`),
        )}
        {box(null, "ink")}
      </div>
    );
  }
  return RulesBoxDrawBake({ layout, target, colorHex, zIndex, rotation, overrides, symbols, clip, strokeMode: null });
}

/** One stroke of an on-art outline's copy of a rules box (TODO 4.36): the
 *  words in `colorHex` stroked `strokePx` wide, and — in the widest stroke's
 *  copy only (`ringPx`) — the pips' silhouettes ringed by the outline; null
 *  in the narrower copies, whose pips are laid out unseen. The flavour bar
 *  is never outlined (its place only). */
type RulesStrokeMode = { strokePx: number; colorHex: string; ringPx: number | null };

/** One drawing of a rules box (RulesBoxBake): its ink, or one stroke of
 *  its on-art outline. */
function RulesBoxDrawBake({
  layout,
  target,
  colorHex,
  zIndex = 20,
  rotation = 0,
  overrides,
  symbols,
  clip = true,
  strokeMode,
  key,
  bareInk,
}: {
  layout: RulesLayout;
  target: RulesTarget;
  colorHex: string;
  zIndex?: number;
  rotation?: number;
  overrides?: PipOverrides | null;
  symbols: SymbolStyleSpec;
  clip?: boolean;
  strokeMode: RulesStrokeMode | null;
  key?: string;
  /** An outlined box's ink (TODO 4.36): a disc-less symbol's light ink. */
  bareInk?: string;
}) {
  const d = rulesDraw(layout, target);
  const pipMode: PipSilhouette | "ghost" | PipBareInk | undefined = strokeMode
    ? strokeMode.ringPx !== null
      ? { ringPx: strokeMode.ringPx, colorHex: strokeMode.colorHex }
      : "ghost"
    : bareInk
      ? { bareInk }
      : undefined;
  return (
    <div
      key={key}
      style={{
        ...slotBox(layout.input.rect),
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        justifyContent: vJustify(d.vAlign),
        // A stroke's copy is clipped by the box exactly as the ink (the box's
        // padding holds the stroke of every line inside it; a text that
        // overflows at the floor is cut at the box's edge, its stroke too).
        // Satori also masks an overflow-hidden box's text with an SVG mask
        // whose region is the glyphs' own bounding box ± 10 %, which cut
        // the stroke flat round every word (2026-12-02): renderPng drops
        // that mask from a stroked group (unmaskStrokedText,
        // lib/render/satori-png.ts), the box's clip path cutting it.
        overflow: clip ? "hidden" : "visible",
        paddingTop: d.pad.top,
        paddingRight: d.pad.right,
        paddingBottom: d.pad.bottom,
        paddingLeft: d.pad.left,
        fontFamily: BODY_FONT,
        fontSize: d.fontPx,
        color: strokeMode ? strokeMode.colorHex : colorHex,
        ...(strokeMode ? { WebkitTextStroke: `${strokeMode.strokePx}px ${strokeMode.colorHex}` } : {}),
        zIndex,
        ...(rotation ? { transform: `rotate(${rotation}deg)`, transformOrigin: "50% 50%" } : {}),
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          paddingTop: d.insetTop,
          paddingBottom: d.insetBottom,
        }}
      >
        {d.blocks.flatMap((b, bi) =>
          b.kind === "blank"
            ? [<div key={bi} style={{ display: "flex", flexShrink: 0, height: b.height, marginTop: b.marginTop }} />]
            : [
                // The flavor bar (layout v74, TODO 3.19) is its own box,
                // never the block's border: Satori clips a border with its
                // own clip path, so a border past the box (text clipped at
                // the floor) drew on the frame; a box's picture stays inside
                // the overflow clip. Its picture is the preview's
                // (flavorBarArt: the faded ends), at this target's px.
                ...(b.bar
                  ? [
                      <div
                        key={`bar-${bi}`}
                        style={{
                          display: "flex",
                          flexShrink: 0,
                          height: b.bar.thickness,
                          marginTop: b.bar.above,
                          ...(b.bar.inset > 0 ? { marginLeft: b.bar.inset } : {}),
                        }}
                      >
                        {strokeMode ? (
                          // The outline's copies (TODO 4.36) hold the bar's
                          // place and draw nothing: the bar is never
                          // outlined (its faint ink is a divider, not text —
                          // the preview's outline layer leaves it out too).
                          <div style={{ display: "flex", flexShrink: 0, width: b.bar.width, height: b.bar.thickness }} />
                        ) : (
                          /* eslint-disable-next-line @next/next/no-img-element -- Satori draws an <img>, not next/image */
                          <img
                            src={flavorBarArt(colorHex, b.bar.width, b.bar.thickness)}
                            width={b.bar.width}
                            height={b.bar.thickness}
                            alt=""
                            style={{ width: b.bar.width, height: b.bar.thickness, flexShrink: 0 }}
                          />
                        )}
                      </div>,
                    ]
                  : []),
                <div
                  key={bi}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    flexShrink: 0,
                    marginTop: b.bar ? b.bar.below : b.marginTop,
                  }}
                >
                  {b.lines.map((runs, li) => (
                    <RulesBoxLineBake key={li} runs={runs} indent={b.indents[li]} d={d} overrides={overrides} symbols={symbols} pipMode={pipMode} />
                  ))}
                </div>,
              ],
        )}
      </div>
    </div>
  );
}

// One drawn line: a nowrap row of runs, `linePx` tall, each run `linePx` tall
// too (its pips at the layout's pipTopPx, layout v36), centred on it —
// indented by the layout's whole px when it is a centred single line
// (TextSlot.alignSingleLine), as the preview's RulesBoxLine draws it.
function RulesBoxLineBake({
  runs,
  indent,
  d,
  overrides,
  symbols,
  pipMode,
}: {
  runs: RulesItem[][];
  indent: number;
  d: RulesDraw;
  overrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
  /** An on-art stroke's copy (RulesItemBake's pipMode). */
  pipMode?: PipSilhouette | "ghost" | PipBareInk;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        flexWrap: "nowrap",
        alignItems: "center",
        height: d.linePx,
        flexShrink: 0,
        ...(indent > 0 ? { marginLeft: indent } : {}),
      }}
    >
      {runs.map((run, ri) => (
        <div
          key={ri}
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            flexShrink: 0,
            height: d.linePx,
            ...(ri > 0 ? { marginLeft: d.wordGapPx } : {}),
          }}
        >
          {run.map((item, i) => {
            // Adjacent pips ("{G}{G}") keep a hairline inside the run; a
            // word glued to a pip ("{T}:") none.
            const gapBefore = i > 0 && item.t === "m" && run[i - 1].t === "m" ? d.pipGapPx : 0;
            if (item.t === "m") {
              return (
                <RulesItemBake
                  key={i}
                  item={item}
                  glyph={d.pipPx}
                  top={d.pipTopPx}
                  gapBefore={gapBefore}
                  overrides={overrides}
                  symbols={symbols}
                  pipMode={pipMode}
                />
              );
            }
            return (
              <span
                key={i}
                style={{
                  display: "flex",
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                  fontStyle: item.em ? "italic" : "normal",
                  lineHeight: d.lineHeight,
                }}
              >
                {rulesWordText(item.v)}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// LoyaltyRowsBake — printed-planeswalker ability rows: a loyalty-cost badge in
// the left rail + the ability text, with alternating translucent row shading.
// Static abilities (no leading cost) render unbadged. Mirrors LoyaltyRows in
// the preview; both draw the rows layoutLoyaltyRows sized from their text,
// and each ability's lines as the rules layout broke them (layout v33), at
// this bake's target px (loyaltyRowsDrawing).
function LoyaltyRowsBake({
  slot,
  rows,
  abilities,
  rowsLayout,
  target,
  cardWidth,
  pipOverrides,
  symbols,
  foil = null,
  footed = false,
}: {
  slot: TextSlot;
  /** The last stripe runs on below the box (loyaltyRowsFootRect, TODO
   *  5.13c): the box's bottom-right corner is square — the preview's
   *  twin. */
  footed?: boolean;
  rows: NonNullable<FrameProfile["loyaltyRows"]>;
  abilities: LoyaltyAbility[];
  rowsLayout: LoyaltyRowsLayout;
  /** The bake's target: its whole px for every row value. */
  target: RulesTarget;
  cardWidth: number;
  pipOverrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
  /** Foil finish: each stripe gets its own sheen (FoilStripeSheen) — the
   *  translucent stripes sit above the full-card layer. */
  foil?: { cardHeight: number; landscape: boolean } | null;
}) {
  const draw = loyaltyRowsDrawing(rowsLayout, target);
  const a = draw.row;
  // Whole-pixel row heights from shared edges: Yoga rounds each row's top and
  // height separately, so flex-sized rows could open a 1 px seam. The last
  // row takes whatever the box has left (flex: 1), so the stripes always
  // reach its bottom edge.
  const { edges } = draw;
  const rowHeight = (i: number) => edges[i + 1] - edges[i];
  const last = abilities.length - 1;
  const stripe = (i: number) => (i % 2 === 0 ? rows.stripeAHex : rows.stripeBHex);
  // The box the stripes fill (stripeRectOf: from the window's edge where a
  // frame starts them there — TODO 5.13c's modal walker bodies — else the
  // slot itself): its left corners square, and the rail shortened by the
  // inset so the text stays where the slot puts it. The preview's twin.
  const box = stripeRectOf(slot.rect, rows.stripeLeftPct);
  const inset = ((box.leftPct - slot.rect.leftPct) / 100) * cardWidth;
  const stripeRects = foil ? loyaltyStripeRects(box, rowsLayout.rowFractions) : null;
  const radius = Math.round(cardWidth * 0.012);
  // Satori clips an image (the sheen SVG) to its own shape and only to the
  // bounding rectangle of the box's rounded overflow, so the outer rows'
  // sheens round their own outer corners to the box's radius (the browser
  // already clips the preview's).
  const leftRadius = inset > 0 ? 0 : radius;
  const sheenCorners = (i: number) => ({
    ...(i === 0 ? { borderTopLeftRadius: leftRadius, borderTopRightRadius: radius } : {}),
    ...(i === last ? { borderBottomLeftRadius: leftRadius, borderBottomRightRadius: footed ? 0 : radius } : {}),
  });
  // The printed badges and colons (layout v75): card-absolute, in a layer
  // of their own after the rows — they straddle the frame's edge, outside
  // the rules box the rows clip to.
  const badges = loyaltyBadgesDrawing(rowsLayout, abilities, target, rows.badgeNumeralDyPx);
  const badgeFamily = faceOf({ loyaltyRows: rows }, "badge").bakeFamily;
  return (
    <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", display: "flex", zIndex: 20 }}>
    <div
      style={{
        ...slotBox(box),
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        fontFamily: BODY_FONT,
        color: slot.colorHex,
        zIndex: 20,
        borderRadius: radius,
        ...(footed ? { borderBottomRightRadius: 0 } : {}),
        ...(inset > 0 ? { borderTopLeftRadius: 0, borderBottomLeftRadius: 0 } : {}),
      }}
    >
      {abilities.map((ab, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            ...(i === last ? { flex: 1 } : { height: rowHeight(i), flexShrink: 0 }),
            alignItems: "center",
            background: stripe(i),
            paddingTop: a.padY,
            paddingBottom: a.padY,
            paddingLeft: a.padX,
          }}
        >
          {/* Foil: the stripe's sheen — the row's first child, so Satori
              paints it over the stripe and under the badge + text. */}
          {foil && stripeRects ? (
            <FoilStripeSheen
              id={`foil-row-${i}`}
              region={stripeRects[i]}
              fill={stripe(i)}
              landscape={foil.landscape}
              width={Math.round((stripeRects[i].widthPct / 100) * cardWidth)}
              height={rowHeight(i)}
              style={{ width: "100%", height: "100%", ...sheenCorners(i) }}
            />
          ) : null}
          {/* The rail: the text column starts where it ends — the column
              the ability's lines were broken for (a static ability's
              starts further left, layout v75). The badge is drawn below. */}
          <div style={{ display: "flex", flexShrink: 0, width: draw.rails[i] - a.padX - inset, height: 1 }} />
          {/* The ability's lines, in the column they were broken for — the
              last one short of the loyalty shield when its text would reach
              it (lastRowInsetPct) — centred in the row, with the ink
              headroom an accented first capital needs. */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flexShrink: 0,
              width: draw.text[i].column,
              paddingTop: draw.text[i].insetTop,
              // The last row's text held up over the stamp's arch (TODO 4.9d,
              // lastRowLift; 0 on every other card) — on the TEXT column, so
              // the badge stays centred on its stripe; the text lands where
              // the layout put it (the row's own bottom padding grown by it).
              paddingBottom: draw.text[i].insetBottom + (i === last ? (draw.lastRowLift ?? 0) : 0),
            }}
          >
            <RulesLinesBake blocks={rowsLayout.text[i].blocks} metrics={draw.text[i].metrics} overrides={pipOverrides} symbols={symbols} />
          </div>
        </div>
      ))}
    </div>
      {badges.flatMap((b) => [
        // The printed loyalty badge — the MSE art the preview draws, its
        // face on the print's (lib/cards/loyalty-rows.ts, the badges as printed).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`badge-${b.row}`}
          src={getPlateDataUrlForPath(loyaltyBadgeAssetFor(abilities[b.row].cost ?? "", rows.badgeSet), "c") ?? ""}
          width={b.art.width}
          height={b.art.height}
          alt=""
          style={{ position: "absolute", left: b.art.left, top: b.art.top, width: b.art.width, height: b.art.height, objectFit: "fill" }}
        />,
        <div
          key={`numeral-${b.row}`}
          style={{
            position: "absolute",
            left: b.numeral.left,
            top: b.numeral.top,
            width: b.numeral.width,
            height: b.numeral.fontPx,
            display: "flex",
            justifyContent: "center",
            color: rows.badgeTextHex,
            fontFamily: badgeFamily,
            fontSize: b.numeral.fontPx,
            fontWeight: 700,
            lineHeight: 1,
            whiteSpace: "nowrap",
          }}
        >
          {b.label}
        </div>,
        ...b.colon.map((dot, j) => (
          <div
            key={`colon-${b.row}-${j}`}
            style={{
              position: "absolute",
              left: dot.left,
              top: dot.top,
              width: dot.size,
              height: dot.size,
              borderRadius: "50%",
              backgroundColor: slot.colorHex,
            }}
          />
        )),
      ])}
    </div>
  );
}

/** A symbolRect's symbol: never shrunk to the rect (see its use). */
const SYMBOL_RECT_WRAP: React.CSSProperties = { flexShrink: 0 };

function SetSymbolGlyph({
  rarity,
  fontSize,
  iconUrl,
  setCode,
  keyline,
  wrap,
}: {
  rarity: Rarity;
  fontSize: number;
  iconUrl?: string | null;
  setCode?: string | null;
  /** FrameProfile.setSymbolKeyline — the preview's text-shadow on the glyph. */
  keyline?: string;
  /** Extra style on the symbol's own flex item — a measured type band's
   *  (layout v32): never shrink, and the pull over the band gap
   *  (inlineSymbolPullPct). Unset, the element is exactly as before. */
  wrap?: React.CSSProperties;
}) {
  const color = RARITY_SET_SYMBOL_COLOR[rarity];

  // 1. A set's uploaded icon image — drawn as-is.
  if (iconUrl) {
    return (
      <span style={{ display: "flex", ...wrap }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={iconUrl}
          width={Math.round(fontSize)}
          height={Math.round(fontSize)}
          style={{ objectFit: "contain" }}
          alt=""
        />
      </span>
    );
  }

  // 2. A preset Keyrune set glyph, rarity-tinted — the SAME glyph the
  //    preview's `ss ss-{code}` class shows (codepoint parsed from
  //    keyrune.css), falling back to the generic Keyrune mark for unknown
  //    codes.
  //    A profile's keyline (dark type bars) rings it: KeylinedKeyruneGlyph.
  if (setCode && keyline) {
    return (
      <KeylinedKeyruneGlyph
        glyph={getKeyruneCodepoint(setCode) ?? KEYRUNE_DEFAULT_GLYPH}
        fontSize={fontSize}
        color={color}
        keyline={keyline}
        wrap={wrap}
      />
    );
  }
  if (setCode) {
    return (
      <span
        style={{
          display: "flex",
          fontFamily: '"Keyrune"',
          fontSize,
          lineHeight: 1,
          color,
          ...wrap,
        }}
      >
        {getKeyruneCodepoint(setCode) ?? KEYRUNE_DEFAULT_GLYPH}
      </span>
    );
  }

  // 3. Default — the PipGlyph ringed seal emblem: rose star inside the
  //    logo's ring, rarity ink over a contrast keyline (same lib/brand
  //    constants as the preview's PipGlyphSetMark, so the two can't
  //    drift). Inline SVG so Satori renders it without a font.
  const s = Math.round(fontSize);
  const mark = RARITY_SET_MARK[rarity];
  return (
    <span style={{ display: "flex", ...wrap }}>
      <svg width={s} height={s} viewBox="0 0 32 32">
        <circle
          cx={SET_MARK_RING.cx}
          cy={SET_MARK_RING.cy}
          r={SET_MARK_RING.r}
          stroke={mark.keyline}
          strokeWidth={4.2}
          fill="none"
        />
        <path
          d={SET_MARK_STAR_PATH}
          fill={mark.keyline}
          stroke={mark.keyline}
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
        <circle
          cx={SET_MARK_RING.cx}
          cy={SET_MARK_RING.cy}
          r={SET_MARK_RING.r}
          stroke={mark.ink}
          strokeWidth={2}
          fill="none"
        />
        <path d={SET_MARK_STAR_PATH} fill={mark.ink} />
        <path d={SET_MARK_GEM_PATH} fill={mark.keyline} opacity={0.92} />
      </svg>
    </span>
  );
}

// StatBake — P/T, loyalty, or defense. Returns a JSX element (not a component
// instance) so it slots into the outer flex layout cleanly.
function StatBake({
  slot,
  value,
  colorKey,
  masterKey,
  cardWidth,
  orientation,
  foil = null,
}: {
  slot: StatSlot;
  value: string;
  /** The card's colour key — picks the plate. */
  colorKey: string;
  /** The frame master the value prints on (frameMasterKey) — picks the ink. */
  masterKey: string;
  cardWidth: number;
  /** The card's orientation — the shrink-to-fit floor is a point size. */
  orientation: CardOrientation;
  /** Foil finish: the plate is part of the printed sheet, so it gets the
   *  card's sheen too (the full-card layer sits below the plates). */
  foil?: { cardHeight: number; landscape: boolean } | null;
}) {
  const plateUrl = slot.plateAssetPathTemplate
    ? getPlateDataUrlForPath(slot.plateAssetPathTemplate, colorKey)
    : null;
  // The plate's own foil — the SAME SVG as the preview's StatOverlay draws,
  // on the plate's box, between the plate and its digits.
  const plateFoil = (rect: Rect, style: React.CSSProperties) =>
    foil && plateUrl ? (
      <FoilSheen
        id="foil-plate"
        frameHref={plateUrl}
        region={rect}
        landscape={foil.landscape}
        width={Math.round((rect.widthPct / 100) * cardWidth)}
        height={Math.round((rect.heightPct / 100) * foil.cardHeight)}
        style={style}
      />
    ) : null;
  // A separate plate box (TODO 4.18): plate in plateRect, digits centred in
  // rect — the same split as the preview's StatOverlay.
  if (slot.plateRect && plateUrl) {
    return (
      <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", zIndex: 22 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={plateUrl} alt="" style={{ ...slotBox(slot.plateRect), objectFit: "fill" }} />
        {plateFoil(slot.plateRect, slotBox(slot.plateRect))}
        {StatBake({
          slot: { ...slot, plateAssetPathTemplate: undefined, plateRect: undefined },
          value,
          colorKey,
          masterKey,
          cardWidth,
          orientation,
        })}
      </div>
    );
  }
  // Per-frame-master ink (Alpha: silver on every frame but white) — the
  // same slotInk() the preview's StatOverlay resolves.
  const ink = slotInk(slot, masterKey);
  const size = statPx(slot, value, orientation, cardWidth);
  // A zero-blur outline (OUTLINE_SHADOW — the walkers' starting loyalty,
  // tarkirghostfire's P/T; TODO 3.25, layout v74) is drawn as one copy of
  // the value per layer under it, as FooterBake draws the footer's: Satori
  // merges the layers into one filter and the rasteriser keeps the last
  // (a one-sided up-left shadow where the browser draws a ring). Any other
  // shadow stays CSS, in px at this width (cardPx, TODO 3.5).
  // The on-art stroke (StatSlot.outline, TODO 4.36): its strokes under the
  // value, widest first — the preview's outline layer.
  const copies = slot.outline
    ? outlineStrokeCopies(slot.outline, cardWidth)
    : ink.shadowCss
      ? textShadowCopies(ink.shadowCss, size, cardWidth)
      : null;
  const justifyContent = slot.align === "end" ? "flex-end" : slot.align === "start" ? "flex-start" : "center";
  const valueSpan = (color: string, offset: TextShadowCopy | null, shadow: string | undefined) => (
    <span
      style={{
        position: "relative",
        ...(offset ? { left: offset.dx, top: offset.dy } : {}),
        fontFamily: slotFace(slot).bakeFamily,
        color,
        fontWeight: slot.weight ?? 700,
        fontSize: size,
        // One line, centred, always — like the preview's span: a value wider
        // than its rect (its face may be wider) overflows it evenly. Satori
        // shrank the span to the rect instead, so such a value wrapped after
        // its slash (`X/X+1`) or ran off to the right only (`40/40`).
        whiteSpace: "nowrap",
        flexShrink: 0,
        // An end-aligned value whose KERNED run ends on the rect's edge
        // (StatSlot.endKerned, the 1997 P/T): Satori's box is the advance
        // sum, so it is moved by the run's kerning — the browser's box is
        // the kerned run already.
        ...(slot.align === "end" && slot.endKerned ? { marginRight: statKernEm(value, slot.font) * size } : {}),
        // A centred value set as one kerned run (StatSlot.kernedRun, a
        // dungeon room's name): the flex item the kerned width, as
        // alignedText makes a band's.
        ...(slot.kernedRun && slot.align !== "end" && slot.align !== "start" ? kernedRunMargin(value, size, slot) : {}),
        // Same nudge as the preview's translate(${valueDxEm}em, ${valueDyEm}em);
        // computed in px here since Satori doesn't resolve em in transforms.
        ...(slot.valueDxEm || slot.valueDyEm
          ? {
              transform: `translate(${Math.round(
                (slot.valueDxEm ?? 0) * size,
              )}px, ${Math.round(
                (slot.valueDyEm ?? 0) * size,
              )}px)`,
            }
          : {}),
        ...(shadow ? { textShadow: shadow } : {}),
        ...(offset?.strokePx ? { WebkitTextStroke: `${offset.strokePx}px ${offset.color}` } : {}),
      }}
    >
      {value}
    </span>
  );
  return (
    <div
      style={{
        ...slotBox(slot.rect),
        display: "flex",
        alignItems: "center",
        // Centred, or set against an edge (StatSlot.align — the transform
        // front's reverse P/T, TODO 5.1a): the preview's statJustify twin.
        justifyContent,
        // Above the text layers (z20/21): printed cards draw the P/T plate
        // and the starting-loyalty shield OVER the text box edge.
        zIndex: 22,
      }}
    >
      {plateUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={plateUrl}
          alt=""
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit: "fill",
          }}
        />
      ) : null}
      {plateFoil(slot.rect, { top: 0, left: 0, width: "100%", height: "100%" })}
      {/* The outline's copies, each in a box the slot's size laid out as
          the value's own (absolute: never beside the value). */}
      {copies?.map((copy, i) => (
        <div
          key={`copy-${i}`}
          style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent }}
        >
          {valueSpan(copy.color, copy, undefined)}
        </div>
      ))}
      {valueSpan(ink.colorHex, null, copies || !ink.shadowCss ? undefined : bakeShadowCss(ink.shadowCss, cardWidth))}
    </div>
  );
}

// FlipsideBake — the modal strip's two texts (TODO 5.1b; lib/cards/
// flipside-strip.ts), the preview's FlipsideOverlay twin: the other face's
// type word in the display face from the box's left edge, and its cost /
// mana line as ONE nowrap row of runs (RulesBoxLineBake's construction:
// every word its own span, word gaps as margins, each pip at the layout's
// pipTopPx) set against the box's right edge. Both in the profile's
// flipside box, vertically centred, above the text layers.
function FlipsideBake({
  slots,
  other,
  cardWidth,
  target,
  overrides,
  symbols,
}: {
  slots: FlipsideSlots;
  other: Parameters<typeof flipsideStrip>[1];
  cardWidth: number;
  target: RulesTarget;
  overrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
}) {
  const strip = flipsideStrip(slots, other, target, symbols.id);
  if (!strip) return null;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", zIndex: 22 }}>
      {strip.word ? (
        <div
          style={{
            ...slotBox(slots.word.rect),
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            // The word's own face (as the preview's FlipsideOverlay reads it).
            fontFamily: slotFace(slots.word).bakeFamily,
            fontSize: fpx(slots.word.sizePct, cardWidth),
            fontWeight: slots.word.weight ?? 700,
            color: slots.word.colorHex,
            whiteSpace: "nowrap",
          }}
        >
          {bakeText(strip.word)}
        </div>
      ) : null}
      {strip.line ? FlipsideLineBake({ slot: slots.line, line: strip.line, overrides, symbols }) : null}
    </div>
  );
}

function FlipsideLineBake({
  slot,
  line,
  overrides,
  symbols,
}: {
  slot: TextSlot;
  line: FlipsideLine;
  overrides?: PipOverrides | null;
  symbols: SymbolStyleSpec;
}) {
  const m = line.metrics;
  return (
    <div
      style={{
        ...slotBox(slot.rect),
        display: "flex",
        flexDirection: "row",
        flexWrap: "nowrap",
        alignItems: "center",
        justifyContent: "flex-end",
        fontFamily: BODY_FONT,
        fontSize: m.fontPx,
        color: slot.colorHex,
      }}
    >
      {line.runs.map((run, ri) => (
        <div
          key={ri}
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            flexShrink: 0,
            height: m.linePx,
            ...(ri > 0 ? { marginLeft: m.wordGapPx } : {}),
          }}
        >
          {run.map((item, i) =>
            item.t === "m" ? (
              <RulesItemBake key={i} item={item} glyph={m.pipPx} top={m.pipTopPx} gapBefore={i > 0 && run[i - 1].t === "m" ? m.pipGapPx : 0} overrides={overrides} symbols={symbols} />
            ) : (
              <span key={i} style={{ display: "flex", flexShrink: 0, whiteSpace: "nowrap", lineHeight: m.linePx / m.fontPx, fontStyle: item.em ? "italic" : "normal" }}>
                {rulesWordText(item.v)}
              </span>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

// ColorIndicatorBake — the colour-indicator dot (TODO 5.1a; lib/cards/
// color-indicator.ts), the preview's ColorIndicatorOverlay twin: the outline
// disc, then the fills (one disc, two halves on the diagonal, else wedges)
// in one inline SVG at the dot's box. Satori draws SVG paths and circles.
function ColorIndicatorBake({ fills, dyPct = 0 }: { fills: readonly string[]; dyPct?: number }) {
  const box = colorIndicatorBox(dyPct);
  const c = COLOR_INDICATOR_VIEW / 2;
  return (
    <svg
      viewBox={`0 0 ${COLOR_INDICATOR_VIEW} ${COLOR_INDICATOR_VIEW}`}
      style={{ ...slotBox(box), zIndex: 8 }}
    >
      <circle cx={c} cy={c} r={colorIndicatorOutlineRadius()} fill={COLOR_INDICATOR.outlineHex} />
      {colorIndicatorWedges(fills).map((wedge, i) => (
        <path key={i} d={wedge.d} fill={wedge.fill} />
      ))}
    </svg>
  );
}

// ChapterBake — the saga rail's INK (TODO 4.21c; mirrors ChapterRail in the
// preview): the reminder block and each chapter's lines — rules layouts, drawn
// by RulesBoxBake in the boxes lib/cards/saga-rail.ts gives this target —
// and each badge's numeral, a one-line box the badge's width, centred, one em
// tall, from the layout's top. The badges and dividers themselves are frame
// pieces, drawn under the finishes (CardImage railPieces). Wrapped in a
// full-size box so every absolutely-positioned piece resolves against the
// card (a plain sibling of the other text layers; never a Fragment).
function ChapterBake({
  slot,
  rail,
  pipOverrides,
  symbols,
}: {
  slot: ChapterSlot;
  /** The rail at this bake's target (sagaRailDrawing). */
  rail: SagaRailDrawing;
  pipOverrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
}) {
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", zIndex: 20 }}>
      {rail.intro && hasRulesLines(rail.intro)
        ? RulesBoxBake({ layout: rail.intro, target: rail.target, colorHex: slot.textColorHex, overrides: pipOverrides, symbols })
        : null}
      {rail.rows.map((row, i) =>
        hasRulesLines(row.text) ? (
          <RulesBoxBake
            key={`text-${i}`}
            layout={row.text}
            target={rail.target}
            colorHex={slot.textColorHex}
            overrides={pipOverrides}
            symbols={symbols}
          />
        ) : null,
      )}
      {rail.rows.flatMap((row, i) =>
        row.badges.map((badge, j) => (
          <div
            key={`numeral-${i}-${j}`}
            style={{
              position: "absolute",
              left: badge.left,
              top: badge.labelTop,
              width: badge.width,
              height: badge.fontPx,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: faceOf({ chapters: slot }, "numeral").bakeFamily,
              fontSize: badge.fontPx,
              lineHeight: 1,
              color: slot.badge.numeralColorHex,
              whiteSpace: "nowrap",
            }}
          >
            {badge.label}
          </div>
        )),
      )}
    </div>
  );
}

// AdventureBake — Satori-side adventure sub-panel (mirrors AdventurePanel in the
// preview). The adventure's name (+ cost) and type line sit on the left page's
// colored bars; its rules sit on the cream page below. Wrapped in an inset:0
// absolute box so the three absolutely-positioned slots resolve against the
// card, exactly like the preview's percent coordinates.
function AdventureBake({
  slot,
  back,
  cardWidth,
  pipOverrides,
  symbols,
  rules,
  target,
}: {
  slot: NonNullable<FrameProfile["adventure"]>;
  back: CardBackFace;
  cardWidth: number;
  pipOverrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
  /** The page's rules layout (lib/cards/rules-box.ts adventureRulesLayout). */
  rules: RulesLayout | null;
  target: RulesTarget;
}) {
  const name = back.title?.trim() || slot.placeholderName || "Adventure";
  // The page's name and type line with their italic words (the back face's
  // twins, lib/cards/markup-card.ts) — the preview's twins.
  const nameSegments = back.title?.trim() ? bandSegments(backTitleMarkupOf(back)) : null;
  const typeLineMarkup = drawnBackTypeLine(back);
  const typeLine = stripTextMarkup(typeLineMarkup);
  const typeSegments = bandSegments(typeLineMarkup);
  const showCost = Boolean(back.cost?.trim());
  // A measured panel (the M15-era family, layout v32) fits its name before
  // its inline cost and its type line to its bar — the preview's twins
  // (AdventurePanel); the pips keep their size. A shrunk line is set at the
  // whole pixel below its fitted size. Otherwise the slots' sizes.
  const titleFit = fitTitleBand(
    { title: slot.title, costSizePct: slot.costSizePct, symbolStyle: symbols.id },
    name,
    showCost ? back.cost : null,
    undefined,
    nameSegments,
  );
  const wholePxBelow = (fitted: number, base: number) =>
    fitted < base ? measuredLinePx(fitted, base, cardWidth) / cardWidth : base;
  const titleSlot = titleFit ? { ...slot.title, sizePct: wholePxBelow(titleFit.sizePct, slot.title.sizePct) } : slot.title;
  const typeFit =
    slot.type.fit === "measured"
      ? fitTypeLineBand({ layout: { type: slot.type }, text: typeLine, symbolWidthPct: null, segments: typeSegments })
      : null;
  const typeSlot = typeFit ? { ...slot.type, sizePct: wholePxBelow(typeFit.sizePct, slot.type.sizePct) } : slot.type;
  // Full-size positioned wrapper so the three % slots resolve against the card
  // (Satori needs a definite height — `inset:0` alone collapses to auto).
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        display: "flex",
        zIndex: 20,
      }}
    >
      <Band slot={titleSlot} cardWidth={cardWidth}>
        <span style={titleFit ? { ...ELLIPSIS, maxWidth: Math.round(titleFit.widthPct * cardWidth) } : ELLIPSIS}>
          {bandLineBake(titleSlot, nameSegments, titleFit ? titleFit.text : name, fpx(titleSlot.sizePct, cardWidth))}
        </span>
        {showCost && back.cost ? (
          <CostGlyphs
            cost={back.cost}
            fontSize={fpx(slot.costSizePct ?? slot.title.sizePct, cardWidth)}
            overrides={pipOverrides}
            symbols={symbols}
          />
        ) : slot.title.fit === "measured" ? null : (
          // (A measured panel name with no cost has the whole band —
          // titleBandRoomPct — as in the preview: no filler takes a gap.)
          <span style={{ display: "flex" }} />
        )}
      </Band>
      <Band slot={typeSlot} cardWidth={cardWidth}>
        <span style={typeFit?.widthPct != null ? { ...ELLIPSIS, maxWidth: Math.round(typeFit.widthPct * cardWidth) } : ELLIPSIS}>
          {bandLineBake(typeSlot, typeSegments, typeFit ? typeFit.text : typeLine, fpx(typeSlot.sizePct, cardWidth))}
        </span>
        <span style={{ display: "flex" }} />
      </Band>
      {/* The page's rules, drawn line by line (layout v33). */}
      {hasRulesLines(rules)
        ? RulesBoxBake({
            layout: rules,
            target,
            colorHex: slot.rules.colorHex,
            overrides: pipOverrides,
            symbols,
          })
        : null}
    </div>
  );
}

// RotatedArtBake — a ROTATED art window (aftermath's sideways second art),
// the preview's rotate(N) box around an object-fit: cover + scale(s) <img>.
// Satori loses that art: the rotated box's overflow mask reaches its <img>
// as a bounding-box mask whose region comes out of the img's UNROTATED box,
// which cut an art-free strip across the sideways window (and the foil
// sheen painted over it) — a scale in a non-rotated inner wrapper hits the
// same mask. So nothing here clips: the window box rotates about its centre
// as in the preview, and a child at the visible rect paints the art as a
// background placed in px (artWindowPlacement — the foil mask draws this
// layer from the same numbers). The default repeat keeps each pattern tile
// the picture's own size (no-repeat makes it the canvas's, which cuts a
// zoomed picture wider than the card); the visible rect lies inside the
// picture, so no second copy ever shows. Yoga rounds a box's two edges to
// whole px, so a fractional size can land up to 1 px past a picture edge
// that the visible rect shares (a zoomed-out picture's), where the repeat
// paints the picture's OPPOSITE edge: the child takes a whole-px size that
// never reaches past the picture (a whole-px box keeps its exact size).
function RotatedArtBake({
  slot,
  rotation,
  src,
  natural,
  focalX,
  focalY,
  scale,
  cardWidth,
  cardHeight,
}: {
  slot: Rect;
  rotation: number;
  src: string;
  natural: { width: number; height: number };
  focalX: number;
  focalY: number;
  scale: number;
  cardWidth: number;
  cardHeight: number;
}) {
  const box = {
    x: 0,
    y: 0,
    width: (slot.widthPct / 100) * cardWidth,
    height: (slot.heightPct / 100) * cardHeight,
  };
  const { image, visible } = artWindowPlacement(box, natural, focalX, focalY, scale);
  // Nearest whole px, but never past the picture's far edge (`room`; the
  // epsilon absorbs float error on an edge the two share).
  const whole = (size: number, room: number) => Math.max(0, Math.min(Math.round(size), Math.floor(room + 1e-6)));
  return (
    <div
      style={{
        ...slotBox(slot),
        display: "flex",
        transform: `rotate(${rotation}deg)`,
        transformOrigin: "center",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: visible.x,
          top: visible.y,
          width: whole(visible.width, image.x + image.width - visible.x),
          height: whole(visible.height, image.y + image.height - visible.y),
          display: "flex",
          backgroundImage: `url(${src})`,
          backgroundSize: `${image.width}px ${image.height}px`,
          backgroundPosition: `${image.x - visible.x}px ${image.y - visible.y}px`,
        }}
      />
    </div>
  );
}

// SecondFaceBake — Satori-side rotated second face (mirrors SecondFacePanel).
// Each slot is positioned in card coords then rotated in place; Satori honors
// transform + transformOrigin, so flip/aftermath bake identically to preview.
function SecondFaceBake({
  slot,
  back,
  cardWidth,
  aspect,
  pipOverrides,
  symbols,
  rules,
  target,
  colorKey,
  foil = null,
}: {
  slot: NonNullable<FrameProfile["secondFace"]>;
  back: CardBackFace;
  cardWidth: number;
  aspect: number;
  pipOverrides?: PipOverrides | null;
  /** The frame's symbol style (lib/cards/symbol-style.ts). */
  symbols: SymbolStyleSpec;
  /** The face's rules layout, in its own unturned frame
   *  (lib/cards/rules-box.ts secondFaceRulesLayout). */
  rules: RulesLayout | null;
  target: RulesTarget;
  /** The card's plate key (plateKeyFor) — picks the face's P/T plate. */
  colorKey: string;
  /** Foil finish: the plate gets the card's sheen too (StatBake's twin). */
  foil?: { cardHeight: number; landscape: boolean } | null;
}) {
  const name = back.title?.trim() || "Untitled";
  // The face's name and type line with their italic words (the back face's
  // twins, lib/cards/markup-card.ts) — the preview's twins.
  const nameSegments = back.title?.trim() ? bandSegments(backTitleMarkupOf(back)) : null;
  const typeLineMarkup = drawnBackTypeLine(back);
  const typeLine = stripTextMarkup(typeLineMarkup);
  const typeSegments = bandSegments(typeLineMarkup);
  const rot = `rotate(${slot.rotation}deg)`;
  const showCost = Boolean(slot.costSizePct) && Boolean(back.cost?.trim());
  const showPT = Boolean(slot.pt) && Boolean(back.power || back.toughness);
  // Same math as SecondFacePanel: a `fitLines` face's name bar (name + cost)
  // and type line shrink to fit their bars (aftermath's short sideways ones,
  // flip's upside-down ones), down to the card's own 5 pt floor.
  const orientation = orientationFromAspect(aspect);
  const lineSizes = secondFaceLineSizes({
    slot,
    name,
    typeLine,
    cost: showCost ? back.cost : null,
    orientation,
    symbols: symbols.id,
    nameSegments,
    typeSegments,
  });
  // A `fitLines` face's shrunk name and type line are set at measuredLinePx
  // (the whole pixel below the fit, never below the floor's), as the front's
  // are; rounding a fitted size up drew a line wider than its fit.
  const linePx = (fitted: number, base: number) =>
    slot.fitLines ? measuredLinePx(fitted, base, cardWidth, orientation) : fpx(fitted, cardWidth);
  // An UNTURNED second face whose slots are measured (split's right half,
  // TODO 4.21b) draws its name and type bands exactly as the front draws
  // its own (CardImage's title / type Band): fitTitleBand / fitTypeLineBand
  // on its own slots, a shrunk line at measuredLinePx on its kept baseline
  // (textDyBake), the pips at their own size — so both halves of a split
  // card are set alike. It draws no set symbol (TODO 3.9): its type line's
  // room is the band less the filler's gap. The preview's SecondFacePanel
  // twin.
  const measured = slot.rotation === 0 && slot.title.fit === "measured";
  const faceTitleFit = measured
    ? fitTitleBand({ title: slot.title, costSizePct: slot.costSizePct, symbolStyle: symbols.id }, name, showCost ? back.cost : null, orientation, nameSegments)
    : null;
  const faceTitleSlot =
    faceTitleFit && faceTitleFit.sizePct < slot.title.sizePct
      ? { ...slot.title, sizePct: measuredLinePx(faceTitleFit.sizePct, slot.title.sizePct, cardWidth, orientation) / cardWidth }
      : slot.title;
  const faceTypeFit =
    measured && slot.type.fit === "measured"
      ? fitTypeLineBand({ layout: { type: slot.type }, text: typeLine, symbolWidthPct: null, orientation, segments: typeSegments })
      : null;
  const faceTypeSlot =
    faceTypeFit && faceTypeFit.sizePct < slot.type.sizePct
      ? { ...slot.type, sizePct: measuredLinePx(faceTypeFit.sizePct, slot.type.sizePct, cardWidth, orientation) / cardWidth }
      : slot.type;
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        display: "flex",
        zIndex: 20,
      }}
    >
      {faceTitleFit ? (
        <Band slot={faceTitleSlot} cardWidth={cardWidth}>
          <span
            style={{
              ...ELLIPSIS,
              ...textDyBake(slot.title, cardWidth, faceTitleSlot.sizePct),
              maxWidth: Math.round(faceTitleFit.widthPct * cardWidth),
            }}
          >
            {bandLineBake(faceTitleSlot, nameSegments, faceTitleFit.text, fpx(faceTitleSlot.sizePct, cardWidth))}
          </span>
          {showCost && back.cost ? (
            <CostGlyphs
              cost={back.cost}
              fontSize={fpx(slot.costSizePct ?? slot.title.sizePct, cardWidth)}
              overrides={pipOverrides}
              symbols={symbols}
            />
          ) : null}
        </Band>
      ) : (
      <div
        style={{
          ...slotBox(slot.title.rect),
          display: "flex",
          alignItems: "center",
          justifyContent: showCost ? "space-between" : "flex-start",
          // The preview's name–cost gap, which secondFaceLineSizes measures
          // the bar with — between a name and its cost only: with no cost
          // the preview draws the name alone, so the empty filler span must
          // not take a gap from it (a flip face, an aftermath half without
          // a cost). (Split's right half is a measured face since TODO
          // 4.21b: the Band above, with the front's own gap.)
          ...(slot.fitLines && showCost ? { gap: fpx(NAME_COST_GAP_PCT, cardWidth) } : {}),
          transform: rot,
          transformOrigin: "50% 50%",
          fontFamily: slotFace(slot.title).bakeFamily,
          fontSize: linePx(lineSizes.titleSizePct, slot.title.sizePct),
          fontWeight: slot.title.weight ?? 600,
          color: slot.title.colorHex,
          zIndex: 20,
        }}
      >
        <span style={ELLIPSIS}>
          {bandLineBake(slot.title, nameSegments, lineSizes.titleText, linePx(lineSizes.titleSizePct, slot.title.sizePct))}
        </span>
        {showCost && back.cost ? (
          <CostGlyphs
            cost={back.cost}
            fontSize={fpx(lineSizes.costSizePct, cardWidth)}
            overrides={pipOverrides}
            symbols={symbols}
          />
        ) : (
          <span style={{ display: "flex" }} />
        )}
      </div>
      )}
      {/* One type line for both parts (FrameProfile.secondFace.sharedType,
          the Room, TODO 4.27): the front's bar prints it; the part draws
          none. */}
      {slot.sharedType ? null : faceTypeFit ? (
        <Band slot={faceTypeSlot} cardWidth={cardWidth}>
          <span
            style={{
              ...ELLIPSIS,
              ...textDyBake(slot.type, cardWidth, faceTypeSlot.sizePct),
              ...(faceTypeFit.widthPct != null ? { maxWidth: Math.round(faceTypeFit.widthPct * cardWidth) } : {}),
            }}
          >
            {bandLineBake(faceTypeSlot, typeSegments, faceTypeFit.text, fpx(faceTypeSlot.sizePct, cardWidth))}
          </span>
          <span style={{ display: "flex" }} />
        </Band>
      ) : (
      <div
        style={{
          ...slotBox(slot.type.rect),
          display: "flex",
          alignItems: "center",
          transform: rot,
          transformOrigin: "50% 50%",
          fontFamily: slotFace(slot.type).bakeFamily,
          fontSize: linePx(lineSizes.typeSizePct, slot.type.sizePct),
          fontWeight: slot.type.weight ?? 600,
          color: slot.type.colorHex,
          zIndex: 20,
        }}
      >
        <span style={ELLIPSIS}>
          {bandLineBake(slot.type, typeSegments, lineSizes.typeText, linePx(lineSizes.typeSizePct, slot.type.sizePct))}
        </span>
      </div>
      )}
      {/* The face's rules, drawn line by line in its own frame and turned in
          place with it (layout v33) — at the slot's own alignment (split's
          right half is centred in its box like its left). */}
      {hasRulesLines(rules)
        ? RulesBoxBake({
            layout: rules,
            target,
            colorHex: slot.rules.colorHex,
            rotation: slot.rotation,
            overrides: pipOverrides,
            symbols,
          })
        : null}
      {/* The face's P/T plate (flip, layout v38): drawn at its own box
          UNTURNED — the bottom plate is upside-down in the source, as the
          printed card shows it — before (so under) the value, which turns
          with the face. Only when the half has a P/T, as on M15; preloaded
          by frameAssetPathsFor. The preview's SecondFacePanel twin. */}
      {showPT && slot.pt?.plateAssetPathTemplate && slot.pt.plateRect
        ? (() => {
            const plateUrl = getPlateDataUrlForPath(slot.pt.plateAssetPathTemplate, colorKey);
            const box = slot.pt.plateRect;
            return plateUrl ? (
              <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={plateUrl} alt="" style={{ ...slotBox(box), objectFit: "fill" }} />
                {foil ? (
                  <FoilSheen
                    id="foil-plate-2"
                    frameHref={plateUrl}
                    region={box}
                    landscape={foil.landscape}
                    width={Math.round((box.widthPct / 100) * cardWidth)}
                    height={Math.round((box.heightPct / 100) * foil.cardHeight)}
                    style={slotBox(box)}
                  />
                ) : null}
              </div>
            ) : null;
          })()
        : null}
      {showPT && slot.pt
        ? (() => {
            // Shrinks to fit, on one line, like the front's StatBake (TODO 3.18).
            // Its ink span lies inside the rect, so a fitted value never
            // overflows the rect (the case StatBake's flexShrink: 0 centres).
            const size = statPx(
              slot.pt,
              ptValue(back.power, back.toughness),
              orientationFromAspect(aspect),
              cardWidth,
              slot.rotation === 180,
            );
            return (
              <div
                style={{
                  ...slotBox(slot.pt.rect),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transform: rot,
                  transformOrigin: "50% 50%",
                  fontFamily: slotFace(slot.pt).bakeFamily,
                  fontSize: size,
                  whiteSpace: "nowrap",
                  fontWeight: slot.pt.weight ?? 700,
                  color: slot.pt.colorHex,
                  ...(slot.pt.shadowCss ? { textShadow: bakeShadowCss(slot.pt.shadowCss, cardWidth) } : {}),
                  zIndex: 20,
                }}
              >
                {/* The same nudge as the front's StatBake (valueDxEm /
                    valueDyEm, in px: Satori resolves no em in transforms),
                    on the value's own span inside the turned box, so it
                    moves in the value's frame — the preview's twin. */}
                <span
                  style={{
                    position: "relative",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    ...(slot.pt.valueDxEm || slot.pt.valueDyEm
                      ? {
                          transform: `translate(${Math.round((slot.pt.valueDxEm ?? 0) * size)}px, ${Math.round(
                            (slot.pt.valueDyEm ?? 0) * size,
                          )}px)`,
                        }
                      : {}),
                  }}
                >
                  {ptValue(back.power, back.toughness)}
                </span>
              </div>
            );
          })()
        : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Print layer markers (TODO 6.10, lib/render/card-print.ts)
// ---------------------------------------------------------------------------

/** Which art box a print layer left empty: the under-frame copy of a
 *  see-through frame (4.17) or the art window. */
export type PrintArtKind = "under" | "main";

/** One empty art box of a print layer, as Satori laid it out: its box in
 *  LAYOUT px (the render's width × height, before `outputWidth` scales it)
 *  and the art's fit — focal point (0–1) and zoom — exactly as CardImage
 *  resolved them for the <img> it would have drawn there (object-fit: cover
 *  at the focal point, then scale() about it). */
export type PrintArtBox = {
  kind: PrintArtKind;
  left: number;
  top: number;
  width: number;
  height: number;
  focalX: number;
  focalY: number;
  scale: number;
};

/**
 * `transform-origin` for the art's zoom, as Satori reads it (layout v51).
 * The browser's `0% 30%` is the box's left edge; Satori 0.25 keeps a length
 * or percentage only when it is truthy (`r.relative ? … : {}`), so a ZERO
 * on an axis was dropped and that axis fell back to the centre: a card
 * whose focal point is exactly 0 across (or down) with a zoom other than
 * 100 % was baked zoomed about the middle of its window — the picture's
 * left (top) edge pushed out of sight — while the preview, the positioner
 * and the print render zoomed about the edge. The keywords `left` / `top`
 * ARE read as 0, and are the same origin in a browser. Percentages are the
 * focal point × 100 (0–100).
 */
export function satoriTransformOrigin(focalXPct: number, focalYPct: number): string {
  return `${focalXPct === 0 ? "left" : `${focalXPct}%`} ${focalYPct === 0 ? "top" : `${focalYPct}%`}`;
}

/** The data-* props an empty art box carries in a print layer (focal in
 *  percent, as CardImage holds it). Satori draws nothing for them; its
 *  onNodeDetected hands them back with the box (readPrintArtBox). */
function printArtMarker(kind: PrintArtKind, focalXPct: number, focalYPct: number, scale: number) {
  return {
    "data-print-art": kind,
    "data-focal-x": String(focalXPct),
    "data-focal-y": String(focalYPct),
    "data-art-scale": String(scale),
  };
}

/** A laid-out node → the print art box it marks, or null. */
export function readPrintArtBox(node: {
  left: number;
  top: number;
  width: number;
  height: number;
  props: Record<string, unknown>;
}): PrintArtBox | null {
  const kind = node.props["data-print-art"];
  if (kind !== "under" && kind !== "main") return null;
  const num = (key: string, fallback: number) => {
    const value = Number(node.props[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    kind,
    left: node.left,
    top: node.top,
    width: node.width,
    height: node.height,
    focalX: num("data-focal-x", 50) / 100,
    focalY: num("data-focal-y", 50) / 100,
    scale: num("data-art-scale", 1),
  };
}

// ---------------------------------------------------------------------------
// Public renderer
// ---------------------------------------------------------------------------

/**
 * Every raster the card embeds, resolved to a Satori-decodable data: URL
 * (lib/render/art-source.ts): the art (front + inline second face), a custom
 * design watermark, an uploaded set icon, and the owner's custom pips. WebP
 * and GIF sources used to throw inside Satori and fail the whole render.
 */
async function withRenderableImages(
  card: CardPreviewData,
): Promise<CardPreviewData> {
  // The owner's symbols this card names, never the rest of their set
  // (pipOverridesNamedIn): the card's data, every face and row, serialized.
  const pipEntries = Object.entries(
    pipOverridesNamedIn(card.pipOverrides, JSON.stringify({ ...card, pipOverrides: null })) ?? {},
  );
  const [artUrl, secondArtUrl, watermarkUrl, setIconUrl, ...pipUrls] =
    await Promise.all([
      resolveRenderableImage(card.artUrl),
      resolveRenderableImage(card.backFace?.art_url),
      resolveRenderableImage(
        card.watermark?.kind === "custom" ? card.watermark.url : null,
      ),
      resolveRenderableImage(card.setIconUrl),
      ...pipEntries.map(([, url]) => resolveRenderableImage(url)),
    ]);
  const pipOverrides =
    pipEntries.length > 0
      ? (Object.fromEntries(
          pipEntries.map(([symbol], i) => [symbol, pipUrls[i] ?? null]),
        ) as CardPreviewData["pipOverrides"])
      : card.pipOverrides && {};
  return {
    ...card,
    artUrl: artUrl ?? card.artUrl,
    setIconUrl: setIconUrl ?? card.setIconUrl,
    pipOverrides,
    backFace: card.backFace
      ? { ...card.backFace, art_url: secondArtUrl ?? card.backFace.art_url }
      : card.backFace,
    watermark:
      card.watermark?.kind === "custom" && watermarkUrl
        ? { ...card.watermark, url: watermarkUrl }
        : card.watermark,
  };
}

/** A square output's four corner fills for this card (TODO 3.26,
 *  lib/frames/square-corners.ts): the border black, the root's #101015, or
 *  null where the art (an art-to-edge frame) or the frame's own design runs
 *  into the corner — keep what was drawn. The keys are the masters painted
 *  on the card's left and right halves (a two-colour split paints two). The
 *  png route squares a free Square from the stored round bake with these
 *  unless one is null (it renders those live: the downscaled bake no longer
 *  carries the pixels outside the arc). */
export function squareCornerFillsOf(card: CardPreviewData, medium: WhiteBorderMedium = "screen"): CardCornerFills {
  const template = normalizeFrameTemplate(card.frameStyle?.template, card);
  const layout = resolveFrameProfile(template, card.profileOverrides);
  const colors = card.colorIdentity as ColorIdentity[] | undefined;
  // No `nickname` here on purpose: the crowned borderless master's cut under
  // a nickname plate (TODO 6.3a, nicknameCrownSplitFor) changes rows
  // 236–257 only, and its two masters are the same pixels at all four
  // corners — the crowned master's corners are the card's either way, and
  // this split's halves are left / right corners, never a top / bottom cut.
  const split = cardFrameSplit(layout, colors, card, card.frameStyle, partFactsOfBackFace(card.backFace));
  const key = frameMasterKey(layout, colors, card, card.frameStyle);
  const fills = squareCornerFills(template, layout.artSlot, {
    left: split?.leftKey ?? key,
    right: split?.rightKey ?? key,
  });
  // A white-bordered card (TODO 4.30) squares its border corners in the
  // white the card drew: the screen's off-white on a display Square (the
  // live one and the free one, a stored round bake squared), pure white in
  // a print file (`medium`, passed by lib/render/card-print.ts alone). A
  // gold-bordered one (TODO 4.69) in its gold, one value in both.
  // A silver-bordered one (TODO 4.78) in its silver — on the 2015 frame the
  // top corners only: its bottom corners are the black foot's.
  const border = resolveCardBorder(layout, card.frameStyle);
  if (!border) return fills;
  const fill = [...cardBorderRgb(border, medium)] as [number, number, number];
  const reaches = cardBorderCorners(border);
  return fills.map((corner, i) => (corner === null || !reaches[i] ? corner : fill)) as unknown as CardCornerFills;
}

/** True for frames (Battle) whose canvas is 7:5 instead of 5:7. */
export function isLandscapeRender(card: CardPreviewData): boolean {
  return isLandscapeTemplate(card.frameStyle, card.profileOverrides);
}

/** Same answer from a raw `frame_style` column (or any object carrying
 *  `template`) — for routes that don't build full preview data (oEmbed). */
export function isLandscapeTemplate(
  frameStyle: unknown,
  profileOverrides?: CardPreviewData["profileOverrides"],
): boolean {
  const template =
    frameStyle && typeof frameStyle === "object" && "template" in frameStyle
      ? (frameStyle as { template?: unknown }).template
      : undefined;
  return (
    resolveFrameProfile(
      normalizeFrameTemplate(typeof template === "string" ? template : undefined),
      profileOverrides,
    ).orientation === "landscape"
  );
}

/** The DISPLAY render's pixel size: the default preset, rotated for a
 *  landscape frame (lib/render/stored-render.ts fits landscape bakes the
 *  same way). */
export function naturalRenderSize(landscape: boolean): { width: number; height: number } {
  const { width, height } = RENDER_PRESETS.default;
  return landscape ? { width: height, height: width } : { width, height };
}

/**
 * The stat slots a card DRAWS on its frame in the BAKE: the P/T where the
 * card prints one (printsPowerToughness), the loyalty shield on a
 * planeswalker with a starting loyalty, the defense shield on a battle with
 * a defense — each only where the profile has the slot. CardImage draws a
 * stat plate only under these, and frameAssetPathsFor preloads exactly these
 * plates. The preview (components/cards/card-preview.tsx) keeps its own
 * copies of the same gates, with one difference: in the editor it shows the
 * loyalty shield before a value is typed (staticInEditor); the bake never
 * draws an empty shield.
 */
export function drawnStatSlots(
  layout: FrameProfile,
  card: Pick<CardPreviewData, "cardType" | "subtypes" | "supertype" | "power" | "toughness" | "loyalty" | "defense">,
): { pt: boolean; loyalty: boolean; defense: boolean } {
  return {
    pt: Boolean(layout.pt) && printsPowerToughness(card),
    loyalty: Boolean(layout.loyalty) && showsLoyalty(card.cardType) && Boolean(card.loyalty),
    defense: Boolean(layout.defense) && showsDefense(card.cardType) && Boolean(card.defense),
  };
}

/**
 * Every public/frames asset (frame masters aside — preloadFrame handles them,
 * both halves of a two-colour split and a type-dressed master (Alpha's
 * colourless artifact, "a") included, via frameColorKeysFor, and
 * their template fallback) a render of `card` asks for synchronously:
 * the color-keyed stat plates the card draws (drawnStatSlots — never a plate
 * its type doesn't print) and the loyalty badges of a planeswalker's
 * ability rows. On Vercel these are fetched, not
 * bundled (lib/render/card-frames.ts), so they must be warmed before the JSX
 * is built. Exported for tests — keep it in step with the
 * getPlateDataUrlForPath call sites in CardImage.
 */
export function frameAssetPathsFor(source: CardPreviewData): string[] {
  const template = normalizeFrameTemplate(source.frameStyle?.template, source);
  const layout = resolveFrameProfile(template, source.profileOverrides);
  // Every text read below is the text CardImage DRAWS: its `~` / CARDNAME
  // as the name the title bar prints (withSelfNames — CardImage's first
  // step, the same nickname slot), so a symbol the NAME brings into the
  // rules is warmed too — the 1993 frame's colour pip of "{G} Wurm" in
  // "~ attacks each combat." failed a cold bake when only the stored text
  // was read. The very same object for a card without a token.
  const card = withSelfNames(withLiteralMarkup(source), layout);
  const colorKey = pickFrameColorKey(
    card.colorIdentity as ColorIdentity[] | undefined,
  );
  // The plate key the card paints (plateKeyFor — a hybrid pair's grey "c")
  // and its anatomy overlays (the crown band), as CardImage resolves them.
  const plateKey = plateKeyFor(colorKey, resolveTwoColor(layout, card.frameStyle, anatomyFactsOf(card)), layout, card);
  const paths: string[] = [];
  // Only the plates the card DRAWS (TODO 4.5.0): a body's P/T, loyalty or
  // defense plate is a type-gated slot, and a bucket plate that fails to
  // load fails the whole bake (FrameAssetUnavailableError) — so a creature
  // on a body whose loyalty plate is missing still bakes.
  const drawn = drawnStatSlots(layout, card);
  for (const slot of [drawn.pt ? layout.pt : null, drawn.loyalty ? layout.loyalty : null, drawn.defense ? layout.defense : null]) {
    if (slot?.plateAssetPathTemplate) {
      paths.push(plateAssetPath(slot.plateAssetPathTemplate, plateKey));
    }
  }
  // A second face's P/T plate (flip's bottom creature, layout v38) — the
  // same gate SecondFaceBake draws it under (the half has a P/T).
  const facePt = layout.secondFace?.pt;
  if (facePt?.plateAssetPathTemplate && card.backFace && (card.backFace.power || card.backFace.toughness)) {
    paths.push(plateAssetPath(facePt.plateAssetPathTemplate, plateKey));
  }
  const partSeam = partSeamKeysFor(layout, card.colorIdentity as ColorIdentity[] | undefined, card, card.frameStyle, partFactsOfBackFace(card.backFace));
  for (const overlay of resolveFrameOverlays(layout, card.frameStyle, { ...anatomyFactsOf(card), colorKey, partSeam })) {
    paths.push(overlay.path);
  }
  // The Prototype band's cost box (TODO 4.7, lib/cards/prototype-layout
  // .ts) — the piece of the length the band's cost needs, keyed by the
  // master CardImage draws.
  if (layout.prototype && !layout.textless) {
    const masterKey = frameMasterKey(layout, card.colorIdentity as ColorIdentity[] | undefined, card, card.frameStyle);
    const band = cardPrototypeLayout(layout, card);
    const piece = band ? prototypeCostPiecePath(band, masterKey) : null;
    if (piece) paths.push(piece);
  }
  // A masthead's pieces (lib/cards/masthead.ts) — only where the card's
  // cost row needs them, keyed by the master CardImage draws.
  if (layout.masthead) {
    const showCost = !layout.hideCost && card.cardType !== "land" && Boolean(card.cost?.trim());
    const masterKey = frameMasterKey(layout, card.colorIdentity as ColorIdentity[] | undefined, card, card.frameStyle);
    for (const piece of resolveMasthead(layout, showCost ? card.cost : null, masterKey)?.pieces ?? []) {
      paths.push(piece.path);
    }
  }
  if (layout.loyaltyRows && showsLoyalty(card.cardType) && !layout.textless) {
    for (const ability of resolveLoyaltyRows(card.faceContent, card.rulesText)) {
      if (ability.cost) paths.push(loyaltyBadgeAssetFor(ability.cost, layout.loyaltyRows.badgeSet));
    }
  }
  // The saga rail's chapter badge and row divider (TODO 4.21c) — bucket
  // bitmaps CardImage reads synchronously, only when the rail draws them.
  if (layout.chapters && !layout.textless) {
    paths.push(...sagaRailAssetPaths(profileSagaRail(layout, resolveSagaChapters(card.faceContent, card.rulesText))));
  }
  // A basic land's symbol image in its slot (FrameProfile.basicSymbol with
  // an assetPathTemplate, TODO 3.24) — BasicSymbolBake reads it synchronously.
  paths.push(
    ...basicSymbolAssetPaths(
      basicSymbolFor(
        layout,
        {
          cardType: card.cardType,
          supertype: card.supertype,
          subtypes: card.subtypes,
          title: card.title,
          rulesText: card.rulesText,
        },
        card.watermark,
      ),
    ),
  );
  // The dungeon's stone floor (TODO 4.86) — the art slot's default, read
  // synchronously, only on a dungeon with no picture of its maker's.
  if (layout.dungeon && !card.artUrl) {
    const floor = dungeonFloorPath(layout, frameMasterKey(layout, card.colorIdentity as ColorIdentity[] | undefined, card, card.frameStyle));
    if (floor) paths.push(floor);
  }
  // A symbol style's own pip IMAGES (TODO 4.10c: the 1993 frame's five
  // colour symbols) — ManaGem reads them synchronously, so every one the
  // card's text names is warmed: its cost, its rules text, its second
  // face's and anything a structured face holds.
  paths.push(
    ...symbolImagePathsIn(
      [card.cost, card.rulesText, card.backFace ? JSON.stringify(card.backFace) : null, card.faceContent ? JSON.stringify(card.faceContent) : null],
      symbolStyleOf(layout),
    ),
  );
  return Array.from(new Set(paths));
}

export async function renderCardImage(
  source: CardPreviewData,
  preset: RenderPreset = "default",
  opts: {
    brandMark?: boolean;
    watermarkText?: string | null;
    /** The output's corner — "round" (default) or "square" for print; see
     *  CardCorners. */
    corners?: CardCorners;
    /** A PRINT layer (lib/render/card-print.ts, TODO 6.10 / 6.1a / 6.1b):
     *  the same layout, rasterized at `outputWidth`, with no corner cut
     *  (`corners` is ignored — the print path cuts and squares the
     *  composite) and, with `omitArt`, the art left out on a see-through
     *  root (CardImage omitArt) for the print path to composite at full
     *  resolution. `onNodeDetected` reports the empty art boxes
     *  (readPrintArtBox). Never set for a stored or display render. */
    printLayer?: {
      omitArt: boolean;
      outputWidth: number;
      onNodeDetected?: (node: SatoriNode) => void;
    };
  } = {},
): Promise<Response> {
  const corners: CardCorners = opts.corners ?? "round";
  const card = await withRenderableImages(source);
  const isFoil = card.frameStyle?.finish === "foil";
  // Frame PNGs are not in the function bundle on Vercel — warm the loader's
  // cache with exactly what this card needs so the sync getters inside the
  // JSX below hit the cache (a miss renders a transparent pixel, logged).
  // A two-colour split frame paints two masters — warm both. A foil card
  // also needs its art's mask copies (foilMaskSource, sharp).
  const frameTemplate = normalizeFrameTemplate(card.frameStyle?.template, card);
  const frameLayout = resolveFrameProfile(frameTemplate, card.profileOverrides);
  const frameKeys = frameColorKeysFor(
    frameLayout,
    card.colorIdentity as ColorIdentity[] | undefined,
    card,
    card.frameStyle,
    partFactsOfBackFace(card.backFace),
    card.nickname,
  );
  const [, , foilArt, foilSecondArt, secondArtSize] = await Promise.all([
    Promise.all(frameKeys.map((key) => preloadFrame(frameTemplate, key))),
    preloadFrameAssets(frameAssetPathsFor(card)),
    isFoil ? foilMaskSource(card.artUrl) : null,
    // Only a layout with a second art window (split, aftermath) draws the
    // back face's art; DFC/adventure backs share the front art, so skip the
    // decode.
    isFoil && frameLayout.secondFace?.artSlot ? foilMaskSource(card.backFace?.art_url) : null,
    // A ROTATED second window (aftermath) is placed in px from the art's size.
    frameLayout.secondFace?.artSlot && frameLayout.secondFace.rotation
      ? imageNaturalSize(card.backFace?.art_url)
      : null,
  ]);
  const base = RENDER_PRESETS[preset];
  // Landscape (Battle) frames swap the canvas to 7:5 so the bake matches the
  // preview's landscape container. All slot rects are % of the card, so they
  // resolve correctly against the swapped dimensions.
  const landscape = isLandscapeRender(card);
  const width = landscape ? base.height : base.width;
  const height = landscape ? base.width : base.height;
  return pngImageResponse(
    <CardImage
      card={card}
      width={width}
      height={height}
      brandMark={opts.brandMark ?? true}
      watermarkText={opts.watermarkText?.trim() || null}
      foilArt={isFoil ? { art: foilArt, secondArt: foilSecondArt } : undefined}
      secondArtSize={secondArtSize}
      omitArt={opts.printLayer?.omitArt}
      whiteBorderMedium={opts.printLayer ? "print" : "screen"}
    >
      {/* Satori serialises an inline SVG's <image href> from its image
          cache, which it fills by pre-walking the ROOT element's children
          (never a component's output) or when an <img> with that URL was
          laid out earlier. The foil mask's small art copies are drawn by
          nothing else, so they are listed here — CardImage never renders
          its children. Empty for every other finish. */}
      {[foilArt, foilSecondArt].map((source, i) =>
        isFoil && source ? <image key={i} href={source.href} /> : null,
      )}
    </CardImage>,
    {
      width,
      height,
      // The rounded corner, cut after rasterizing (lib/render/satori-png.ts):
      // 4.3 % of the SHORT side — circular in both orientations, fractional
      // (64.5 px at HD, 32.25 at 750). A square output is the same raster
      // squared again with each corner's fill (squareCornerFillsOf).
      cornerRadiusPx: opts.printLayer ? undefined : cardCornerRadiusPx(width, height),
      squareCornerFills: !opts.printLayer && corners === "square" ? squareCornerFillsOf(source) : undefined,
      outputWidth: opts.printLayer?.outputWidth,
      onNodeDetected: opts.printLayer?.onNodeDetected,
      // The render's fonts, in the ONE pinned order (lib/render/card-fonts.ts
      // cardFonts: today's six for every profile; Keyrune last, always).
      fonts: cardFonts(frameLayout),
    },
  );
}
