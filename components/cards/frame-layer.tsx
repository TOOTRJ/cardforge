import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { frameUrl } from "@/lib/frames/frame-url";
import { canonicalColorSequence } from "@/lib/cards/mana-order";
import { COLOR_KEY_LETTER, dungeonMasterKey, pickFrameColorKey, plainLandMasterDrawn } from "@/lib/cards/frame-color-key";
import type { FrameMasterKey, PartColorSeam, Rect, TwoColorDress, TwoColorSplit } from "@/lib/cards/template-layout";
import { type FrameAnatomyStyle, type FrameTypeInfo, type PartFacts, type ResolvedFrameOverlay, anatomyOn, crownedMasterKey, isArtifactFrameType, isPartColorList, resolveTwoColor } from "@/lib/cards/anatomy";
import type { MastheadPiece } from "@/lib/cards/masthead";
import {
  NICKNAME_CROWN_CUT_PCT,
  floatingNicknameDrawn,
  isCrownedMasterKey,
  type NicknamePlateStyle,
  type NicknameSlot,
} from "@/lib/cards/nickname";
import { DEFAULT_FRAME_TEMPLATE } from "@/types/card";
import type { ColorIdentity, FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// FrameLayer — bottom-most z-index layer in CardPreview. Loads the chosen
// frame from public/frames/{template}/{colorKey}.{webp,png} (WebP variant
// preferred in the browser via a plain url(); the PNG is the master) and
// stretches it across the whole card. Sections (title, art, type, rules,
// footer) sit on top with their own translucent backgrounds.
//
// Color resolution rule:
//   - 0 colors → colorless "c"
//   - 1 color  → that color's key
//   - 2+       → multicolor "m"
//   - exactly 2 on a profile with `twoColorSplit` (Dragon Wing) → BOTH
//     colours' frames, split down a vertical seam (frameSplitFor)
//   - a colour the profile dresses by TYPE (`artifactMasterKeys`: Alpha's
//     colourless artifact) → that master, "a" (frameMasterKey)
//   - a stored colour PAIR with the two-colour frame switched on, on a
//     profile with pair masters (`twoColorMasters`, TODO 4.6b) → the pair
//     master of print's dress, "wu" / "wu-h" (frameMasterKey →
//     lib/cards/anatomy.ts resolveTwoColor). Opt-in per card: absent = gold.
//
// The PNGs are MSE-derived frames converted by scripts/convert-mse-frame.mjs
// and its siblings (build-era-frames / build-variation-frames); see the
// template notes in types/card.ts. Each template's geometry lives in
// lib/cards/template-layout.ts, and a (template, color) combo is only offered
// once verified in /admin/frame-compare — swapping a PNG is not a drop-in
// change.
// ---------------------------------------------------------------------------

// The pick lives in a leaf module (lib/cards/frame-color-key.ts) so server
// code that needs only it doesn't import this file's URL resolver.
export { pickFrameColorKey };

/** Human word for a frame colour key — toast/error copy ("blue", "multicolor"). */
export const COLOR_KEY_WORDS: Record<string, string> = {
  w: "white",
  u: "blue",
  b: "black",
  r: "red",
  g: "green",
  c: "colorless",
  m: "multicolor",
};

export function colorWord(colorKey: string): string {
  return COLOR_KEY_WORDS[colorKey] ?? colorKey;
}

/** The single-select identity a frame colour key stands for (the inverse of
 *  pickFrameColorKey for one-colour identities; "m" → multicolor). */
export function colorIdentityForKey(colorKey: string): ColorIdentity {
  const found = (Object.entries(COLOR_KEY_LETTER) as [ColorIdentity, string][]).find(
    ([, letter]) => letter === colorKey,
  );
  return found?.[0] ?? "colorless";
}

/** The [first, second] frame colour keys of an exactly-two-colour identity,
 *  in printed pair order — the guild sequence the cost pips already use
 *  (canonicalColorSequence: WU WB UB UR BR BG RG RW GW GU), whatever order
 *  the identity was stored in — or null for anything else: mono, colourless,
 *  3+ colours and the single-select "multicolor" dress. */
export function twoColorFrameKeys(
  colors: readonly ColorIdentity[] | null | undefined,
): [string, string] | null {
  if (!colors) return null;
  const distinct = [...new Set(colors)];
  if (distinct.length !== 2) return null;
  const sequence = canonicalColorSequence(
    distinct.map((c) => (COLOR_KEY_LETTER[c] ?? "").toUpperCase()),
  );
  return sequence.length === 2
    ? [sequence[0].toLowerCase(), sequence[1].toLowerCase()]
    : null;
}

/** A frame drawn in two halves: `leftKey`'s PNG left of `atPct` (% of the
 *  card's width), `rightKey`'s right of it — or, with `axis: "y"` (TODO
 *  4.26: aftermath's lower part in its own colour), `leftKey`'s ABOVE
 *  `atPct` (% of the card's height) and `rightKey`'s below it. */
export type FrameSplit = {
  leftKey: string;
  rightKey: string;
  atPct: number;
  axis?: "y";
  /** The halves meet with NO overlap (PartColorSeam.exact: a seam across
   *  translucent pixels, where an overlapped column doubles the alpha). */
  exact?: true;
};

/** How far the LEFT half runs past the seam, in px (CSS px in the preview,
 *  image px in the bake). It sits under the right half there, so a seam on
 *  a fractional pixel never leaves an anti-aliased see-through column. Each
 *  half is otherwise CLIPPED, never stacked over the whole other frame:
 *  drawing one frame over the other doubles the alpha of their soft edges
 *  (art-window anti-aliasing), so a half would no longer match that
 *  colour's own card. */
export const FRAME_SPLIT_OVERLAP_PX = 1;

/** The two halves' CSS clip-paths (FrameLayer, the creator's FrameThumb). */
export function frameSplitClipPaths(split: FrameSplit): { left: string; right: string } {
  if (split.axis === "y") {
    return {
      left: `inset(0 0 calc(${100 - split.atPct}% - ${FRAME_SPLIT_OVERLAP_PX}px) 0)`,
      right: `inset(${split.atPct}% 0 0 0)`,
    };
  }
  return {
    left: `inset(0 calc(${100 - split.atPct}% - ${FRAME_SPLIT_OVERLAP_PX}px) 0 0)`,
    right: `inset(0 0 0 ${split.atPct}%)`,
  };
}

/** The two halves' own styles (FrameLayer): frameSplitClipPaths' clip-paths
 *  — or, for an `exact` seam (the Room's, across its translucent bar and
 *  band), two complementary hard-stop gradient MASKS. A clip-path edge on a
 *  fractional pixel is anti-aliased on both halves (a lighter column), and
 *  the overlap that hides that doubles a translucent column's alpha (a
 *  darker one); a hard stop is evaluated at each pixel's centre, so every
 *  pixel belongs to exactly one half — the bake's whole-px cut. */
export function frameSplitHalfStyles(split: FrameSplit): { left: CSSProperties; right: CSSProperties } {
  if (!split.exact) {
    const clips = frameSplitClipPaths(split);
    return { left: { clipPath: clips.left }, right: { clipPath: clips.right } };
  }
  const to = split.axis === "y" ? "to bottom" : "to right";
  const mask = (image: string): CSSProperties => ({
    maskImage: image,
    WebkitMaskImage: image,
    maskSize: "100% 100%",
    WebkitMaskSize: "100% 100%",
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
  });
  return {
    left: mask(`linear-gradient(${to}, #000 ${split.atPct}%, transparent ${split.atPct}%)`),
    right: mask(`linear-gradient(${to}, transparent ${split.atPct}%, #000 ${split.atPct}%)`),
  };
}

/** The two-colour split a (resolved) profile draws for an identity, or null
 *  — the ONE rule the preview (FrameLayer), the bake, the etched sheen, the
 *  bake's frame preload and the creator's frame thumbnails share. Only
 *  profiles with `twoColorSplit` (Dragon Wing) ever split. */
export function frameSplitFor(
  profile: { twoColorSplit?: TwoColorSplit },
  colors: readonly ColorIdentity[] | null | undefined,
): FrameSplit | null {
  if (!profile.twoColorSplit) return null;
  const keys = twoColorFrameKeys(colors);
  return keys
    ? { leftKey: keys[0], rightKey: keys[1], atPct: profile.twoColorSplit.atPct }
    : null;
}

// What a card's type line tells its frame, and whether it is an artifact as
// far as the frame goes: one rule in lib/cards/anatomy.ts (its overlay keys
// read it too), re-exported for the callers that import it from here.
export { isArtifactFrameType, type FrameTypeInfo } from "@/lib/cards/anatomy";

/** The facts a second part's own frame is drawn from (TODO 4.26): its
 *  colour (`back_face.color_identity`), cost and type. */
export type PartFrameFacts = PartFacts & { cardType?: string | null; supertype?: string | null };

/** A second part's facts from a card's back face (CardPreviewData.backFace,
 *  the creator's `back_face`) — null without one. */
export function partFactsOfBackFace(
  back: { color_identity?: readonly ColorIdentity[] | null; cost?: string | null; card_type?: string | null; supertype?: string | null } | null | undefined,
): PartFrameFacts | null {
  if (!back) return null;
  return { colors: back.color_identity ?? null, cost: back.cost ?? null, cardType: back.card_type ?? null, supertype: back.supertype ?? null };
}

/**
 * The per-part colour seam a card draws (TODO 4.26), or null: the profile
 * declares a seam (FrameProfile.partColorSeam — split, aftermath), the
 * card's switch is on (`frame_style.partColor === true`), and a part names
 * a colour of its own. The first part paints its own colour's master —
 * `frame_style.firstPartColor` where the card's colour is the whole card's
 * (M2: Fire // Ice stores red AND blue, Fire is red), else the card's —
 * and the second its own colour's (`back_face.color_identity`, else the
 * first part's), each dressed by frameMasterKey. Null when both are the
 * card's own master — the card draws as it always did. Returns the split
 * both renderers, both finish masks and the bake's preload draw — the
 * twoColorSplit machinery, on the seam's axis.
 */
export function partColorSplitFor(
  profile: { partColorSeam?: PartColorSeam } & MasterDress,
  colors: readonly ColorIdentity[] | null | undefined,
  type: FrameTypeInfo | null | undefined,
  style: FrameAnatomyStyle | null | undefined,
  part: PartFrameFacts | null | undefined,
): FrameSplit | null {
  const seam = profile.partColorSeam;
  if (!seam || !anatomyOn(style, "partColor")) return null;
  const firstColors = isPartColorList(style?.firstPartColor) ? style.firstPartColor : null;
  const partColors = part?.colors && part.colors.length > 0 ? part.colors : null;
  if (!firstColors && !partColors) return null;
  const own = frameMasterKey(profile, colors, type, style);
  const leftKey = firstColors ? frameMasterKey(profile, firstColors, type, style) : own;
  const rightKey = partColors
    ? frameMasterKey(
        profile,
        partColors,
        { cardType: part?.cardType ?? null, supertype: part?.supertype ?? null, cost: part?.cost ?? null },
        style,
      )
    : leftKey;
  if (leftKey === own && rightKey === own) return null;
  return {
    leftKey,
    rightKey,
    atPct: seam.atPct,
    ...(seam.axis === "y" ? { axis: "y" as const } : {}),
    ...(seam.exact ? { exact: true as const } : {}),
  };
}

/** The two masters a card's per-part colour seam paints (partColorSplitFor:
 *  the first part's left of the seam, the second part's right of it), or
 *  null where it paints one — the anatomy overlays' `partSeam` fact (the
 *  fuse bar's fade, TODO 4.7's fuse), passed by both renderers and the
 *  bake's preload from the same answer their frame split reads. */
export function partSeamKeysFor(
  profile: { partColorSeam?: PartColorSeam } & MasterDress,
  colors: readonly ColorIdentity[] | null | undefined,
  type: FrameTypeInfo | null | undefined,
  style: FrameAnatomyStyle | null | undefined,
  part: PartFrameFacts | null | undefined,
): { leftKey: string; rightKey: string } | null {
  const split = partColorSplitFor(profile, colors, type, style, part);
  return split ? { leftKey: split.leftKey, rightKey: split.rightKey } : null;
}

/**
 * The crowned borderless master's cut under the nickname plate (TODO 6.3a),
 * or null: a card drawing the borderless plate (lib/cards/nickname.ts
 * floatingNicknameDrawn — a floating slot, a nickname, its switch on) on
 * its CROWNED twin (`r-legendary`, crownedMasterKey) paints that twin ABOVE
 * NICKNAME_CROWN_CUT_PX and its plain master below — print cuts the crown's
 * skirt where the plate hangs (SLD #1557 / #1695), and the two masters are
 * the same pixels below row 258. The frame-split machinery's horizontal
 * seam, so both renderers, both finish masks and the bake's preload draw
 * it; the crown's two feet beside the plate are that crowned master again,
 * through windows (FrameWindowLayer / the bake's FrameWindowBake). Null for
 * every other card.
 */
export function nicknameCrownSplitFor(
  profile: { nickname?: NicknameSlot } & MasterDress,
  colors: readonly ColorIdentity[] | null | undefined,
  type: FrameTypeInfo | null | undefined,
  style: (FrameAnatomyStyle & NicknamePlateStyle) | null | undefined,
  nickname: string | null | undefined,
): FrameSplit | null {
  if (!floatingNicknameDrawn(profile, nickname, style)) return null;
  const master = frameMasterKey(profile, colors, type, style);
  if (!isCrownedMasterKey(master)) return null;
  return { leftKey: master, rightKey: master.slice(0, -"-legendary".length), atPct: NICKNAME_CROWN_CUT_PCT, axis: "y" };
}

/** The split a card's frame draws: the two-colour Dragon Wing split
 *  (frameSplitFor), else the per-part colour seam (partColorSplitFor), else
 *  the crowned borderless master's cut under the nickname plate
 *  (nicknameCrownSplitFor, TODO 6.3a — `nickname` is the face's). */
export function cardFrameSplit(
  profile: { twoColorSplit?: TwoColorSplit; partColorSeam?: PartColorSeam; nickname?: NicknameSlot } & MasterDress,
  colors: readonly ColorIdentity[] | null | undefined,
  type: FrameTypeInfo | null | undefined,
  style: (FrameAnatomyStyle & NicknamePlateStyle) | null | undefined,
  part: PartFrameFacts | null | undefined,
  nickname?: string | null,
): FrameSplit | null {
  return (
    frameSplitFor(profile, colors) ??
    partColorSplitFor(profile, colors, type, style, part) ??
    nicknameCrownSplitFor(profile, colors, type, style, nickname)
  );
}

/** A profile's type-dressed masters (FrameProfile.artifactMasterKeys) and
 *  its two-colour pair masters (FrameProfile.twoColorMasters; a land wears
 *  them only where they are a land frame's, twoColorForLands). */
type MasterDress = {
  artifactMasterKeys?: Partial<Record<string, FrameMasterKey>>;
  twoColorMasters?: readonly TwoColorDress[];
  twoColorForLands?: boolean;
  /** The crown baked into `-legendary` masters (TODO 4.6f; crownedMasterKey). */
  crownMasters?: true;
  /** The plain-land stand-in (TODO 4.11; plainLandMasterDrawn). */
  plainLandStandIn?: true;
  /** The dungeon's map (TODO 4.86): its master is its TONE's
   *  (dungeonMasterKey), never the card's colour. */
  dungeon?: unknown;
};

/** The frame master (public/frames/{template}/{key}.png) a card of frame
 *  colour `colorKey` paints on `profile`: the colour key itself, unless the
 *  profile dresses that colour differently for an artifact — agclassic's
 *  colourless ARTIFACT paints the brown artifact card "a", any other
 *  colourless card the grey "c". For the creator's frame tiles, which show a
 *  colour the card may not have yet. */
export function frameMasterKeyForColor(
  profile: MasterDress,
  colorKey: string,
  type: FrameTypeInfo | null | undefined,
): string {
  const dressed = profile.artifactMasterKeys?.[colorKey];
  return dressed && isArtifactFrameType(type) ? dressed : colorKey;
}

/** The frame master a single-master card paints (a two-colour split paints
 *  frameSplitFor's two halves instead) — the ONE rule the preview
 *  (FrameLayer), the bake, the foil and etched masks, the bake's frame
 *  preload (frameColorKeysFor) and the ink maps (inkByColorKey) share.
 *  A stored pair with the two-colour frame on (`style.twoColor === true`) on
 *  a profile with pair masters paints its pair master (resolveTwoColor);
 *  otherwise pickFrameColorKey's key, dressed by the card's type
 *  (frameMasterKeyForColor); and on a profile whose crown is baked into its
 *  masters, a Legendary card with the crown on paints that master's crowned
 *  twin (`w-legendary`, crownedMasterKey — TODO 4.6f). The colour key itself
 *  still decides everything that is about the card's COLOUR rather than the
 *  file painted: the frame_reviews gate, the watermark tint and the stat
 *  plates (plateKeyFor: the colour key, but a hybrid pair's grey "c", and
 *  an artifact's dressed plate where a profile names one, artifactPlateKeys) —
 *  but for a two-colour Expedition on its plain land master, whose gate
 *  (frameGateColors) and watermark tint are that master's `c` (TODO 4.11). */
export function frameMasterKey(
  profile: MasterDress,
  colors: readonly ColorIdentity[] | null | undefined,
  type: FrameTypeInfo | null | undefined,
  style?: FrameAnatomyStyle | null,
): string {
  const look = resolveTwoColor(profile, style, {
    colors,
    cost: type?.cost,
    cardType: type?.cardType,
  });
  // The dungeon (TODO 4.86, decision Q5): the master of its stone's tone
  // (FrameStyle.dungeonTone: stone c, slate u, moss g, amethyst b) — the
  // card is colourless in its data.
  if (profile.dungeon) return dungeonMasterKey(style);
  // A two-colour Expedition (TODO 4.11, owner 2026-10-22): the plain land
  // master `c` (FrameStyle.plainLandMaster), the card gold in its data.
  const master = look
    ? look.masterKey
    : plainLandMasterDrawn(profile, style, colors)
      ? "c"
      : frameMasterKeyForColor(profile, pickFrameColorKey(colors), type);
  // A profile whose crown is baked into its masters (FrameProfile.
  // crownMasters, TODO 4.6f: the borderless floating crown) paints the
  // crowned twin for a Legendary card with the crown switched on.
  return crownedMasterKey(profile, style, { cardType: type?.cardType, supertype: type?.supertype }, master);
}

/** Every frame master a render of this card paints: both halves of a split,
 *  else frameMasterKey's one master. What the bake preloads. Stat plates are
 *  NOT frame masters — they keep pickFrameColorKey ("m" for a split card,
 *  like the printed gold plate). */
export function frameColorKeysFor(
  profile: { twoColorSplit?: TwoColorSplit; partColorSeam?: PartColorSeam; nickname?: NicknameSlot } & MasterDress,
  colors: readonly ColorIdentity[] | null | undefined,
  type: FrameTypeInfo | null | undefined,
  style?: (FrameAnatomyStyle & NicknamePlateStyle) | null,
  part?: PartFrameFacts | null,
  nickname?: string | null,
): string[] {
  const split = cardFrameSplit(profile, colors, type, style, part, nickname);
  return split ? [split.leftKey, split.rightKey] : [frameMasterKey(profile, colors, type, style)];
}

export function frameAssetPath(
  template: FrameTemplate,
  colorKey: string,
): string {
  return `/frames/${template}/${colorKey}.png`;
}

/** Sibling WebP variant of a /frames/**.png path (generated by
 *  scripts/generate-frame-webp.mjs — ~10× smaller, browser-only). */
export function webpVariant(pngPath: string): string {
  return pngPath.replace(/\.png$/, ".webp");
}

/** CSS background-image value for the small WebP variant. Plain url() on
 *  purpose: WebP decode has been universal since ~2020, while
 *  image-set(... type(...)) only landed ~2023 — and a browser too old for
 *  image-set would drop the whole declaration and render NO frame, so the
 *  "PNG fallback" inside image-set protects nobody. BROWSER ONLY — the
 *  server-side Satori bake never sees this: it reads the PNG bytes straight
 *  from disk (lib/render/card-frames.ts) and must stay on PNG. */
export function frameBackgroundImage(
  template: FrameTemplate,
  colorKey: string,
): string {
  return `url("${frameImageUrl(template, colorKey)}")`;
}

/** The browser URL of a frame's WebP variant — what FrameLayer paints and
 *  what the etched finish masks with (same URL → one cached download).
 *  BROWSER ONLY, like frameBackgroundImage. */
export function frameImageUrl(template: FrameTemplate, colorKey: string): string {
  // frameUrl: a frame listed in lib/frames/frame-manifest.json lives in the
  // frames bucket (content-addressed; it sends ACAO *); anything else is
  // still /frames/…
  return frameUrl(webpVariant(frameAssetPath(template, colorKey)));
}

export function FrameLayer({
  template = DEFAULT_FRAME_TEMPLATE,
  masterKey,
  className,
  zIndex,
  split = null,
}: {
  template?: FrameTemplate;
  /** frameMasterKey(layout, colorIdentity, face): the master to paint. */
  masterKey: string;
  className?: string;
  /** Optional inline z-index override. Templates that render a separate
   *  art layer beneath the frame (cut-out slot) pass a positive value so
   *  the frame sits on top of the art. Defaults to the base z-0 layer. */
  zIndex?: number;
  /** frameSplitFor(layout, colorIdentity): the layer then holds the two
   *  colours' frames as clipped halves (frameSplitClipPaths) — the bake
   *  draws the same halves as overflow:hidden boxes (FrameSlice in
   *  lib/render/card-image.tsx). Children, so the pair stays one layer at
   *  one z-index. */
  split?: FrameSplit | null;
}) {
  const layerClass = cn(
    "pointer-events-none absolute inset-0",
    zIndex === undefined ? "z-0" : "",
    className,
  );
  const zStyle = zIndex === undefined ? {} : { zIndex };
  if (split) {
    const halves = frameSplitHalfStyles(split);
    const half = (side: "left" | "right", key: string, cut: CSSProperties) => (
      <div
        data-frame-split={side}
        data-frame-key={key}
        className="absolute inset-0"
        style={{
          backgroundImage: frameBackgroundImage(template, key),
          backgroundSize: "100% 100%",
          backgroundRepeat: "no-repeat",
          ...cut,
        }}
      />
    );
    return (
      <div aria-hidden className={layerClass} style={zStyle}>
        {half("left", split.leftKey, halves.left)}
        {half("right", split.rightKey, halves.right)}
      </div>
    );
  }
  return (
    <div
      aria-hidden
      data-frame-key={masterKey}
      className={layerClass}
      style={{
        backgroundImage: frameBackgroundImage(template, masterKey),
        backgroundSize: "100% 100%",
        backgroundRepeat: "no-repeat",
        ...zStyle,
      }}
    />
  );
}

/** The browser URL of an overlay image (FrameProfile.overlays — the crown
 *  band): its WebP variant, from the frames bucket when the manifest lists
 *  it, like frameImageUrl. BROWSER ONLY; the bake reads the PNG
 *  (getFrameOverlayDataUrl). */
export function frameOverlayImageUrl(path: string): string {
  return frameUrl(webpVariant(path));
}

const overlayBox = (rect: Rect) => ({
  top: `${rect.topPct}%`,
  left: `${rect.leftPct}%`,
  width: `${rect.widthPct}%`,
  height: `${rect.heightPct}%`,
});

/**
 * The anatomy overlays of one face (resolveFrameOverlays: the legendary
 * crown band, TODO 4.6.0), drawn right after FrameLayer at the frame's own
 * z-index — later in DOM order, so over the master and under every text and
 * stat layer, as the bake draws them right after its frame image. Renders
 * nothing (no element at all) when the card draws none, which is every card
 * until a profile declares an overlay.
 */
export function FrameOverlayLayer({
  overlays,
  zIndex,
}: {
  overlays: readonly ResolvedFrameOverlay[];
  zIndex?: number;
}) {
  if (overlays.length === 0) return null;
  return (
    <div
      aria-hidden
      data-frame-overlays=""
      className={cn("pointer-events-none absolute inset-0", zIndex === undefined ? "z-0" : "")}
      style={zIndex === undefined ? undefined : { zIndex }}
    >
      {overlays.map((overlay) => (
        <div
          key={`${overlay.anatomy}-${overlay.key}`}
          data-frame-overlay={overlay.anatomy}
          data-overlay-key={overlay.key}
          className="absolute"
          style={{
            ...overlayBox(overlay.rect),
            backgroundImage: `url("${frameOverlayImageUrl(overlay.path)}")`,
            backgroundSize: "100% 100%",
            backgroundRepeat: "no-repeat",
          }}
        />
      ))}
    </div>
  );
}

/**
 * A masthead's pieces (lib/cards/masthead.ts resolveMasthead: the Breaking
 * News wordmark sliding out of a long cost's way) — each image at its own
 * box, clipped to its window (the paper's left end follows the wordmark),
 * right after the frame and before its overlays: the bake's
 * MastheadPiecesBake twin. Nothing when the row fits.
 */
/** Windows onto a full-card frame master (TODO 6.3a: the crown's feet
 *  beside a borderless nickname plate, lib/cards/nickname.ts
 *  NICKNAME_CROWN_FOOT_WINDOWS): the master at the card's own box, clipped
 *  to each window — the bake's FrameWindowBake twin. Nothing without one. */
export function FrameWindowLayer({ href, windows, zIndex }: { href: string; windows: readonly Rect[]; zIndex?: number }) {
  if (windows.length === 0) return null;
  return (
    <div aria-hidden data-frame-windows="" className="pointer-events-none absolute inset-0" style={zIndex === undefined ? undefined : { zIndex }}>
      {windows.map((window, i) => (
        <div key={i} className="absolute overflow-hidden" style={overlayBox(window)}>
          <div
            className="absolute"
            style={{
              left: `${(-window.leftPct / window.widthPct) * 100}%`,
              top: `${(-window.topPct / window.heightPct) * 100}%`,
              width: `${(100 / window.widthPct) * 100}%`,
              height: `${(100 / window.heightPct) * 100}%`,
              backgroundImage: `url("${href}")`,
              backgroundSize: "100% 100%",
              backgroundRepeat: "no-repeat",
            }}
          />
        </div>
      ))}
    </div>
  );
}

export function MastheadPieceLayer({ pieces, zIndex }: { pieces: readonly MastheadPiece[] | null | undefined; zIndex?: number }) {
  if (!pieces || pieces.length === 0) return null;
  return (
    <div aria-hidden data-masthead="" className="pointer-events-none absolute inset-0" style={zIndex === undefined ? undefined : { zIndex }}>
      {pieces.map((piece) => (
        <div key={piece.piece} data-masthead-piece={piece.piece} className="absolute overflow-hidden" style={overlayBox(piece.window)}>
          <div
            className="absolute"
            style={{
              left: `${((piece.rect.leftPct - piece.window.leftPct) / piece.window.widthPct) * 100}%`,
              top: `${((piece.rect.topPct - piece.window.topPct) / piece.window.heightPct) * 100}%`,
              width: `${(piece.rect.widthPct / piece.window.widthPct) * 100}%`,
              height: `${(piece.rect.heightPct / piece.window.heightPct) * 100}%`,
              backgroundImage: `url("${frameOverlayImageUrl(piece.path)}")`,
              backgroundSize: "100% 100%",
              backgroundRepeat: "no-repeat",
            }}
          />
        </div>
      ))}
    </div>
  );
}
