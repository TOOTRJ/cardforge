// ---------------------------------------------------------------------------
// The holofoil security stamp (TODO 4.9c, design 2026-09-29 §1.2 / §2.4 /
// §3.3): the silver oval the 2015 frame prints in its bottom border on
// rares and mythics, with the notch the text box's pinline arches over it.
// An ADDITION under the owner rule (docs/FRAMES.md "Printed pieces a card
// switches on"), so it is OPT-IN PER CARD: `frame_style.stamp` holds "auto"
// (a new card: the oval on a rare or mythic, nothing else), "oval" or
// "triangle" (the owner's "Always", or an import following its printing's
// `security_stamp`), "none" (the owner's explicit "Never") — or nothing, a
// card saved before the stamp shipped, which keeps its look. Drawn only on
// a template whose PROFILES entry declares a `holoStamp` overlay (the
// notch; lib/cards/template-layout.ts M15_HOLO_STAMP), never on a token or
// an emblem (their control is hidden), and the save drops the key elsewhere
// (lib/cards/anatomy.ts normalizeAnatomy).
//
// The art is OURS (owner 2026-09-29): a neutral silver oval with a sheen
// and no symbol (lib/cards/holo-stamp-art.ts, a generated bitmap both
// renderers draw at the same rect, outside the foil sheen). The notch is
// Card Conjurer's arch, its rim tinted to our master's own pinline and its
// oval region cut clear before it reaches the frames bucket (scripts/lib/
// cc-frames.mjs HOLO_STAMP_NOTCHES).
//
// Pure, no imports beyond types: the preview, the bake, the creator, the
// actions and the import mapper read these same rules.
// ---------------------------------------------------------------------------

import type { Rect } from "@/lib/cards/template-layout";

/** What `frame_style.stamp` holds. */
export const HOLO_STAMP_SWITCH_VALUES = ["auto", "oval", "triangle", "none"] as const;
export type HoloStampSwitch = (typeof HOLO_STAMP_SWITCH_VALUES)[number];

/** The stamp shapes print uses: the oval (every 2015-frame rare and mythic)
 *  and the Universes Beyond triangle (the Universes Beyond frames, TODO
 *  4.25 — print stamps EVERY rarity there, so "auto" does too on a frame
 *  whose notch is cut for the triangle: owner Round 57, decision 2). */
export type HoloStampShape = "oval" | "triangle";

/** How the stamp's face is printed: the hologram (every oval; the
 *  triangle of a rare or mythic) or the flat MATTE grey the Universes
 *  Beyond frames print on a common and an uncommon (26 digital prints read
 *  2026-10-14: 95, 97, 96, no sheen). */
export type HoloStampTone = "holo" | "matte";

export function isHoloStampSwitch(value: unknown): value is HoloStampSwitch {
  return (HOLO_STAMP_SWITCH_VALUES as readonly unknown[]).includes(value);
}

/** The rarities print stamps under "auto" (design §1.2: 23,889 rare and
 *  7,732 mythic ovals; 353 of 36,545 prints at any other rarity). */
const AUTO_RARITIES: ReadonlySet<string> = new Set(["rare", "mythic"]);

/** Card types that never print the stamp in wave 1 (design §3.3: ordinary
 *  tokens and emblems carry none; a stamped SLD token or UB emblem lands on
 *  a frame without the notch and drops its key). The creator hides their
 *  control. */
export const STAMPLESS_CARD_TYPES: ReadonlySet<string> = new Set(["token", "emblem"]);

/** The facts the stamp rule reads. */
export type HoloStampFacts = {
  cardType?: string | null;
  rarity?: string | null;
  /** The shape the FRAME's notch is cut for (the profile's `holoStamp`
   *  slot). Absent = the oval — every caller that knows the frame passes
   *  it; one that doesn't gets the oval's rule. */
  shape?: HoloStampShape | null;
  /** The frame draws ONLY its own shape (HoloStampArt.ownShapeOnly — the
   *  borderless frames, TODO 4.9d): a value naming the other shape draws
   *  nothing there. */
  ownShapeOnly?: boolean | null;
  /** The slot is a frame's SECOND shape (HoloStampArt.namedOnly — the
   *  source-material frame's triangle, TODO 4.36a): drawn only when the
   *  value names it, never under "auto" (the frame's "auto" is its first
   *  slot's rule). */
  namedOnly?: boolean | null;
};

/**
 * Whether the switch value draws the stamp for a card (the template's
 * notch aside — resolveHoloStamp in lib/cards/anatomy.ts asks the profile):
 * "auto" as the frame's own print does — a rare or mythic on an oval frame,
 * EVERY rarity on a triangle frame (Universes Beyond stamps commons and
 * uncommons too; owner Round 57); "oval" and "triangle" always; "none" and
 * an absent key never; never on a token or an emblem. The SHAPE drawn is
 * the template's own (the notch is cut for one shape): an imported
 * "triangle" on an oval frame draws that frame's oval.
 */
export function holoStampWanted(stamp: unknown, facts: HoloStampFacts): boolean {
  if (!isHoloStampSwitch(stamp) || stamp === "none") return false;
  if (STAMPLESS_CARD_TYPES.has(facts.cardType ?? "")) return false;
  // A frame that draws only its own shape (the borderless frames, owner
  // Round 70): the other shape — a Universes Beyond printing's triangle on
  // the oval-arched borderless frame — draws nothing, until that frame has
  // a notch cut for it.
  if (facts.ownShapeOnly && stamp !== "auto" && stamp !== (facts.shape ?? "oval")) return false;
  // A frame's second shape (the source-material frame's triangle, TODO
  // 4.36a): only the value that names it — "auto" is the first slot's.
  if (facts.namedOnly && stamp !== facts.shape) return false;
  if (stamp === "auto") return facts.shape === "triangle" || AUTO_RARITIES.has((facts.rarity ?? "").toLowerCase());
  return true;
}

/**
 * The tone a drawn stamp's face takes: the triangle is MATTE on every
 * rarity print does not hologram (anything but a rare or a mythic — a card
 * with no rarity too), the hologram otherwise; the oval is always the
 * hologram (print stamps no oval below a rare, so "Always" on a common is
 * the maker's own call and draws the one oval there is).
 */
export function holoStampToneOf(shape: HoloStampShape, rarity: string | null | undefined): HoloStampTone {
  if (shape !== "triangle") return "holo";
  return AUTO_RARITIES.has((rarity ?? "").toLowerCase()) ? "holo" : "matte";
}

/** True when the creator offers the stamp control for a card type at all
 *  (a template with the notch aside). */
export function offersHoloStampForType(cardType: string | null | undefined): boolean {
  return !STAMPLESS_CARD_TYPES.has(cardType ?? "");
}

// ---------------------------------------------------------------------------
// Geometry, as fractions of a 1500 × 2100 card (the design's §1.2 / §2.1).
// ---------------------------------------------------------------------------

/** The oval, centred: Card Conjurer's 'Plain Holo Stamp' bounds
 *  (45.54 / 91.72 / 8.94 × 3.2 %: 683–817 × 1926–1993 px at HD), which the
 *  prints' silver oval fills (M15 #3, KLD #124, DMU #107, FDN #1). CC's
 *  notch pieces hold their hologram inside the same ellipse, 2 px in. */
export const M15_HOLO_STAMP_OVAL: Rect = { leftPct: 45.54, topPct: 91.72, widthPct: 8.94, heightPct: 3.2 };

/** The planeswalker's oval: the same ellipse 7 px (0.333 %H) higher — the
 *  walker's box ends at 1937 px, M15's at 1949, and CC's walker notch piece
 *  holds its hologram at 685–815 × 1921–1984 against the M15 piece's
 *  1928–1991 (measured on the pieces, 2026-10-02). */
export const M15PW_HOLO_STAMP_OVAL: Rect = { ...M15_HOLO_STAMP_OVAL, topPct: 91.72 - (7 / 2100) * 100 };

/** The Class and Case frames' oval (TODO 4.5e PR 2): M15's ellipse 6 px
 *  (0.286 %H) higher — the stamped prints' silver reads 686–814 × 1921–1986
 *  on BLB / BLC / MKM / MKC, where M15's prints read 1927–1992 (measured
 *  2026-12-05; scripts/lib/class-stamp.mjs). */
export const CLASS_HOLO_STAMP_OVAL: Rect = { ...M15_HOLO_STAMP_OVAL, topPct: 91.72 - (6 / 2100) * 100 };

/** The Class and Case arch (TODO 4.5e PR 2): how far the black border rises
 *  into the frame's foot (HD px) at |x − 750| = 0, 2, 4, … (linear between;
 *  0 from the last entry on). A RECORD only: no renderer and no layout reads
 *  it — the arch is in the notch piece's pixels (`classholostamp/k`, built
 *  from scripts/lib/class-stamp.mjs CLASS_STAMP.lift); it is kept here so a
 *  unit test holds the app's copy of the measure equal to the build's. */
export const CLASS_ARCH_LIFT_PX: readonly number[] = [
  17.0, 17.0, 17.0, 16.9, 16.8, 16.7, 16.6, 16.4, 16.2, 16.0, 15.7, 15.5, 15.2, 14.8, 14.5, 14.1, 13.7, 13.2, 12.7, 12.2,
  11.7, 11.1, 10.4, 9.8, 9.1, 8.3, 7.5, 6.7, 5.8, 4.9, 3.9, 2.8, 1.7, 0.5, 0,
];

/** The Class / Case stamp's rules keep-out: the risen border's bounds (x
 *  682–818 from its top at 1916 to the border, 1933). INERT on these two
 *  frames — declared only because the stamp slot's type requires one: their
 *  text is laid out by cardClassCase (lib/cards/class-layout.ts), which takes
 *  no keep-outs and draws no rules box that reads one, and the text column
 *  ends at 1758 px, far above it. Nothing on the card is moved by it. */
export const CLASS_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (682 / 1500) * 100, topPct: (1916 / 2100) * 100, widthPct: (136 / 1500) * 100, heightPct: (17 / 2100) * 100 };

/** The Room's oval (TODO 4.27, Room PR 2): the landscape card is the
 *  portrait card turned a quarter turn clockwise, so the stamp sits on the
 *  LEFT border, its oval upright — M15's ellipse turned (67.2 × 134.1 px:
 *  3.2 % of the 2100 px width, 8.94 % of the 1500 px height), centred where
 *  the 22 stamped plain printings centre their silver: (146.0, 751.0) px
 *  (their silver reads 66 × 129 at the 70-level edge, as the Class's and
 *  M15's own read a little inside CC's bounds). Its art is the TURNED oval
 *  (HoloStampArt.turned). */
export const ROOM_HOLO_STAMP_OVAL: Rect = {
  leftPct: ((146.0 - 33.6) / 2100) * 100,
  topPct: ((751.0 - 67.05) / 1500) * 100,
  widthPct: 3.2,
  heightPct: 8.94,
};

/** The Room's arch (TODO 4.27, Room PR 2): how far the black border rises
 *  into the left body's field strip (HD px) at |y − 747.6| = 0, 4, 8, …
 *  (linear between; 0 from the last entry on). A RECORD only, as the
 *  Class's: no renderer and no layout reads it — the arch is in the notch
 *  piece's pixels (`roomholostamp/k`, built from scripts/lib/room-2024.mjs
 *  ROOM_STAMP.lift); a unit test holds the app's copy equal to the
 *  build's. */
export const ROOM_ARCH_LIFT_PX: readonly number[] = [
  39.8, 39.8, 39.6, 39.2, 38.8, 38.2, 37.4, 36.6, 35.5, 34.4, 33.0, 31.6, 29.9, 28.1, 26.1, 24.0, 21.6, 19.0, 16.2, 13.1,
  9.8, 6.1, 2.1, 0,
];

/** The Room stamp's rules keep-out: the risen border's bounds (x 154–193,
 *  y 657–838 px). INERT — declared only because the stamp slot's type
 *  requires one: the doors' text starts at 222 px and the band's at 300,
 *  right of it, so no line of the card ever meets it. */
export const ROOM_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: (154 / 2100) * 100, topPct: (657 / 1500) * 100, widthPct: (40 / 2100) * 100, heightPct: (182 / 1500) * 100 };

/** The margin the art bitmap draws beyond the oval, in HD px: a ring of
 *  the notch's own black, so the bitmap covers the notch piece's cut (the
 *  oval plus 2 px, HOLO_STAMP_CUT_MARGIN_PX) with a pixel to spare and the
 *  oval's edge is never a seam. The bitmap's rect is the oval grown by it. */
export const HOLO_STAMP_ART_MARGIN_PX = 3;

/** How far past the oval the importer cuts the notch piece clear (design
 *  §2.4: "the 45.54 / 91.72 / 8.94 × 3.2 rect plus a 2 px margin"). */
export const HOLO_STAMP_CUT_MARGIN_PX = 2;

/** A rect grown by `px` HD pixels on every side (the card 1500 × 2100, or
 *  — `landscape` — 2100 × 1500). */
export function grownRect(rect: Rect, px: number, landscape = false): Rect {
  const w = landscape ? 2100 : 1500;
  const h = landscape ? 1500 : 2100;
  return {
    leftPct: rect.leftPct - (px / w) * 100,
    topPct: rect.topPct - (px / h) * 100,
    widthPct: rect.widthPct + (2 * px * 100) / w,
    heightPct: rect.heightPct + (2 * px * 100) / h,
  };
}

/** Where the oval ART bitmap is drawn for a slot's oval (the oval grown by
 *  HOLO_STAMP_ART_MARGIN_PX): both renderers stretch the same bitmap over
 *  this rect. A TURNED stamp (HoloStampArt.turned: the Room's, on a
 *  landscape card) grows by the landscape card's px. */
export function holoStampArtRect(oval: Rect, turned = false): Rect {
  return grownRect(oval, HOLO_STAMP_ART_MARGIN_PX, turned);
}

/** The rules keep-out while the M15 stamp is drawn (design §2.1): the arch
 *  above the oval, x 655–845 px from its top at 1905 (the prints' arch top
 *  1910–1912, 5 px of air) down past the rules box's bottom (1923.6) —
 *  43.67 / 90.71 / 12.67 × 0.93 %. A glyph-level keep-out beside the stat
 *  badges (lib/cards/rules-box.ts DrawnStats.stamp): a line steps the size
 *  down only when its ink enters the arch, and the rules rect itself never
 *  shrinks — M15's box is vAlign "center", so a shrink would lift every
 *  short block ≈ 9 px off the prints. */
export const M15_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: 43.67, topPct: 90.71, widthPct: 12.67, heightPct: 0.93 };

/**
 * The borderless arch (TODO 4.9d) — how far the pinline is lifted (HD px)
 * at |x − 750| = 0, 2, 4, … px (linear between; nothing from the last entry
 * on): fourteen prints measured 2026-10-15. The build's own copy is
 * scripts/lib/borderless-stamp.mjs ARCH_LIFT_PX (the pieces are lifted by
 * it); a unit test holds the two equal.
 */
export const BORDERLESS_ARCH_LIFT_PX: readonly number[] = [
  32.6, 32.6, 32.6, 32.5, 32.5, 32.4, 32.4, 32.3, 32.0, 31.7, 31.3, 30.9, 30.6, 30.4, 30.1, 29.6, 29.1, 28.5, 27.8, 27.2,
  26.6, 25.9, 25.1, 24.3, 23.5, 22.6, 21.7, 20.8, 19.7, 18.6, 17.5, 16.4, 15.3, 14.1, 12.7, 11.2, 9.7, 8.2, 6.6, 4.8,
  3.0, 1.4, 0.4, 0.1, 0,
];

/** The borderless arch's lift at card column `x` (HD px, the pixel's
 *  centre x + 0.5). */
export function borderlessArchLiftAt(x: number): number {
  const d = Math.abs(x + 0.5 - 750) / 2;
  const i = Math.floor(d);
  if (i >= BORDERLESS_ARCH_LIFT_PX.length - 1) return 0;
  const t = d - i;
  return BORDERLESS_ARCH_LIFT_PX[i]! * (1 - t) + BORDERLESS_ARCH_LIFT_PX[i + 1]! * t;
}

/** The borderless bar's bevel top (HD px): the masters' first bevel row. */
const BORDERLESS_BEVEL_TOP_PX = 1930;
/** The air a glyph keeps over the arch's bevel, HD px. */
export const BORDERLESS_ARCH_AIR_PX = 2;
/** The keep-out's column width, HD px (each column's top is the arch's
 *  highest point inside it, so the stair never cuts into the air). */
const BORDERLESS_ARCH_STRIP_PX = 4;
/** Past the rules box's bottom (1923.6). */
const BORDERLESS_ARCH_KEEP_OUT_BOTTOM_PX = 1925;

/**
 * The borderless stamp's keep-out as the ARCH'S SHAPE (TODO 4.9d, owner
 * Round 70): 4 px columns over the arch, each from BORDERLESS_ARCH_AIR_PX
 * above the lifted bevel's top in that column down past the rules box — so
 * a line steps down only where its glyphs would really meet the arch (a
 * single rect over the arch's highest point made a line whose ink cleared
 * the slopes step down too). Columns whose top falls below the box are
 * left out. Glyph-level like every badge (lib/cards/rules-box.ts).
 */
export function borderlessArchKeepOut(air = BORDERLESS_ARCH_AIR_PX): Rect[] {
  const out: Rect[] = [];
  for (let x0 = 660; x0 < 840; x0 += BORDERLESS_ARCH_STRIP_PX) {
    let lift = 0;
    for (let x = x0; x < x0 + BORDERLESS_ARCH_STRIP_PX; x += 1) lift = Math.max(lift, borderlessArchLiftAt(x));
    const top = BORDERLESS_BEVEL_TOP_PX - lift - air;
    if (top >= BORDERLESS_ARCH_KEEP_OUT_BOTTOM_PX) continue;
    out.push({
      leftPct: (x0 / 1500) * 100,
      topPct: (top / 2100) * 100,
      widthPct: (BORDERLESS_ARCH_STRIP_PX / 1500) * 100,
      heightPct: ((BORDERLESS_ARCH_KEEP_OUT_BOTTOM_PX - top) / 2100) * 100,
    });
  }
  return out;
}

/** The borderless arch's keep-out as columns (borderlessArchKeepOut at
 *  BORDERLESS_ARCH_AIR_PX): what the rules boxes read on the borderless
 *  frames (HoloStampArt.keepOutShape). */
export const M15BORDERLESS_HOLO_STAMP_KEEP_OUT_SHAPE: readonly Rect[] = borderlessArchKeepOut();

/** …and their bounds (HoloStampArt.keepOut): x 668–832 px from the lifted
 *  bevel's top at the centre (1897.4) less 2 px of air, past the rules
 *  box's bottom (1925). */
export const M15BORDERLESS_HOLO_STAMP_KEEP_OUT: Rect = (() => {
  const shape = M15BORDERLESS_HOLO_STAMP_KEEP_OUT_SHAPE;
  const left = Math.min(...shape.map((r) => r.leftPct));
  const top = Math.min(...shape.map((r) => r.topPct));
  const right = Math.max(...shape.map((r) => r.leftPct + r.widthPct));
  const bottom = Math.max(...shape.map((r) => r.topPct + r.heightPct));
  return { leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top };
})();

/**
 * The SOURCE-MATERIAL frame's dome (TODO 4.36): every stamped print raises
 * its black bottom bar into a dome round the oval — 46 px at the centre,
 * from x 666 to x 834 (MAR #9 and TLE #53, Scryfall's PNGs at 1500 px,
 * measured 2026-12-02: the black's top edge per column, the art above it
 * light, both halves folded; the two agree within 0.5 px). How far the bar's
 * first row is lifted (HD px) at |x − 750| = 0, 2, 4, … px (linear between;
 * nothing from the last entry on). The build's own copy is
 * scripts/lib/source-material.mjs DOME_LIFT_PX (a unit test holds the two
 * equal): the notch piece is the bar lifted along it.
 */
export const SOURCE_MATERIAL_DOME_LIFT_PX: readonly number[] = [
  46.1, 46, 46, 46, 46, 45.9, 45.6, 45.2, 45, 44.6, 44.5, 44.4, 44.2, 43.9, 43.7, 43.1, 42.7, 42.3, 42, 41.5, 40.7, 40.2,
  39.7, 38.6, 38.2, 37.3, 36.5, 35.7, 34.7, 33.7, 32.2, 30.8, 29.7, 28, 26.1, 24.1, 22.1, 19.8, 17.1, 14, 9.1, 1.2, 0,
];

/** The dome's lift at card column `x` (HD px, the pixel's centre). */
export function sourceMaterialDomeLiftAt(x: number): number {
  const d = Math.abs(x + 0.5 - 750) / 2;
  const i = Math.floor(d);
  if (i >= SOURCE_MATERIAL_DOME_LIFT_PX.length - 1) return 0;
  const t = d - i;
  return SOURCE_MATERIAL_DOME_LIFT_PX[i]! * (1 - t) + SOURCE_MATERIAL_DOME_LIFT_PX[i + 1]! * t;
}

/** The source-material bar's first row (HD px) — the dome's base; the
 *  profile's SOURCE_MATERIAL_BAR_TOP_PX (a unit test holds them equal). */
const SOURCE_MATERIAL_BAR_TOP_PX = 1951;
/** The air a glyph keeps over the dome, HD px: a little more than the
 *  borderless arch's — the glyph's own stroke meets the dome's black, but
 *  its white never touches it. */
export const SOURCE_MATERIAL_DOME_AIR_PX = 4;
/** Past the source-material rules box's bottom (1916 px). */
const SOURCE_MATERIAL_KEEP_OUT_BOTTOM_PX = 1918;

/**
 * The source-material keep-out as the DOME'S SHAPE: 4 px columns over the
 * dome, each from SOURCE_MATERIAL_DOME_AIR_PX above its top in that column
 * down past the rules box — the borderless arch's rule
 * (borderlessArchKeepOut) over the frame's own dome. Glyph-level, like
 * every badge (lib/cards/rules-box.ts DrawnStats.stamp).
 */
export function sourceMaterialDomeKeepOut(air = SOURCE_MATERIAL_DOME_AIR_PX): Rect[] {
  const out: Rect[] = [];
  for (let x0 = 660; x0 < 840; x0 += BORDERLESS_ARCH_STRIP_PX) {
    let lift = 0;
    for (let x = x0; x < x0 + BORDERLESS_ARCH_STRIP_PX; x += 1) lift = Math.max(lift, sourceMaterialDomeLiftAt(x));
    const top = SOURCE_MATERIAL_BAR_TOP_PX - lift - air;
    if (lift <= 0 || top >= SOURCE_MATERIAL_KEEP_OUT_BOTTOM_PX) continue;
    out.push({
      leftPct: (x0 / 1500) * 100,
      topPct: (top / 2100) * 100,
      widthPct: (BORDERLESS_ARCH_STRIP_PX / 1500) * 100,
      heightPct: ((SOURCE_MATERIAL_KEEP_OUT_BOTTOM_PX - top) / 2100) * 100,
    });
  }
  return out;
}

/** The dome's keep-out columns (HoloStampArt.keepOutShape). */
export const SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT_SHAPE: readonly Rect[] = sourceMaterialDomeKeepOut();

/** …and their bounds (HoloStampArt.keepOut). */
export const SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT: Rect = (() => {
  const shape = SOURCE_MATERIAL_HOLO_STAMP_KEEP_OUT_SHAPE;
  const left = Math.min(...shape.map((r) => r.leftPct));
  const top = Math.min(...shape.map((r) => r.topPct));
  const right = Math.max(...shape.map((r) => r.leftPct + r.widthPct));
  const bottom = Math.max(...shape.map((r) => r.topPct + r.heightPct));
  return { leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top };
})();

/** The source-material prints' oval: 687.8–815.0 × 1921.4–1986.0 px on
 *  every stamped scan read (MAR #9 / #24 / #27 / #41, TLE #1 / #53 / #56,
 *  PZA #20; 2026-12-02) — smaller than M15's (683–817 × 1926–1993) and
 *  5 px higher, in the dome's middle. */
export const SOURCE_MATERIAL_HOLO_STAMP_OVAL: Rect = {
  leftPct: (687.8 / 1500) * 100,
  topPct: (1921.4 / 2100) * 100,
  widthPct: (127.2 / 1500) * 100,
  heightPct: (64.6 / 2100) * 100,
};

/**
 * The BORDERLESS WALKERS' arch (TODO 4.9d, owner Round 70: "Build them
 * next") — how far the ability window's bottom outline and rim are lifted
 * (HD px) at |x − 750| = 0, 2, 4, … px (linear between; nothing from the
 * last entry on): thirteen prints measured 2026-10-16, 24.3 px at the
 * centre, from x 666 to x 834. The build's own copy is
 * scripts/lib/borderless-stamp.mjs WALKER_ARCH_LIFT_PX; a unit test holds
 * the two equal.
 */
export const BORDERLESS_WALKER_ARCH_LIFT_PX: readonly number[] = [
  24.3, 24.3, 24.2, 24.2, 24.2, 24.1, 24.1, 24.1, 23.9, 23.7, 23.5, 23.2, 22.8, 22.5, 22.2, 22.0, 21.7, 21.2, 20.7, 20.3,
  19.9, 19.4, 18.8, 18.3, 17.7, 17.0, 16.3, 15.7, 14.9, 14.1, 13.3, 12.4, 11.5, 10.6, 9.6, 8.5, 7.4, 6.3, 5.1, 3.8,
  2.4, 1.2, 0.3, 0,
];

/** The walker arch's lift at card column `x` (HD px, the pixel's centre). */
export function borderlessWalkerArchLiftAt(x: number): number {
  const d = Math.abs(x + 0.5 - 750) / 2;
  const i = Math.floor(d);
  if (i >= BORDERLESS_WALKER_ARCH_LIFT_PX.length - 1) return 0;
  const t = d - i;
  return BORDERLESS_WALKER_ARCH_LIFT_PX[i]! * (1 - t) + BORDERLESS_WALKER_ARCH_LIFT_PX[i + 1]! * t;
}

/** The walker masters' window outline: its first row (HD px), the top of
 *  the dark line the arch lifts. */
const BORDERLESS_WALKER_OUTLINE_TOP_PX = 1922;
/** Past the walker rules box's bottom (1919.4). */
const BORDERLESS_WALKER_KEEP_OUT_BOTTOM_PX = 1921;

/**
 * The borderless walkers' keep-out as the ARCH'S SHAPE: 4 px columns over
 * the arch, each from BORDERLESS_ARCH_AIR_PX above the lifted outline's top
 * in that column down past the rules box — the same rule as the spells'
 * (borderlessArchKeepOut), over the walker's own arch. Columns whose top
 * falls below the box are left out. Read by the plain box (glyph by glyph,
 * DrawnStats.stamp) AND by the ability rows (lib/cards/loyalty-rows.ts: the
 * last row's text keeps above it).
 */
export function borderlessWalkerArchKeepOut(air = BORDERLESS_ARCH_AIR_PX): Rect[] {
  const out: Rect[] = [];
  for (let x0 = 660; x0 < 840; x0 += BORDERLESS_ARCH_STRIP_PX) {
    let lift = 0;
    for (let x = x0; x < x0 + BORDERLESS_ARCH_STRIP_PX; x += 1) lift = Math.max(lift, borderlessWalkerArchLiftAt(x));
    const top = BORDERLESS_WALKER_OUTLINE_TOP_PX - lift - air;
    if (top >= BORDERLESS_WALKER_KEEP_OUT_BOTTOM_PX) continue;
    out.push({
      leftPct: (x0 / 1500) * 100,
      topPct: (top / 2100) * 100,
      widthPct: (BORDERLESS_ARCH_STRIP_PX / 1500) * 100,
      heightPct: ((BORDERLESS_WALKER_KEEP_OUT_BOTTOM_PX - top) / 2100) * 100,
    });
  }
  return out;
}

/** The borderless walkers' keep-out columns (HoloStampArt.keepOutShape). */
export const M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT_SHAPE: readonly Rect[] = borderlessWalkerArchKeepOut();

/** …and their bounds (HoloStampArt.keepOut): from 2 px over the lifted
 *  outline's top at the centre (1897.7) past the rules box's bottom. */
export const M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT: Rect = (() => {
  const shape = M15BORDERLESSPW_HOLO_STAMP_KEEP_OUT_SHAPE;
  const left = Math.min(...shape.map((r) => r.leftPct));
  const top = Math.min(...shape.map((r) => r.topPct));
  const right = Math.max(...shape.map((r) => r.leftPct + r.widthPct));
  const bottom = Math.max(...shape.map((r) => r.topPct + r.heightPct));
  return { leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top };
})();

/** The walker's: from its notch piece's top (1893 px: the piece draws a
 *  black line above the rim) past its rules rect's bottom (1919.4). Read by
 *  the plain box only (a non-walker card on the frame, a walker with no
 *  abilities); the ability rows keep their own shield rule and get the arch
 *  in 4.9d. */
export const M15PW_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: 43.94, topPct: 90.15, widthPct: 12.14, heightPct: 1.3 };

// ---------------------------------------------------------------------------
// The Universes Beyond triangle (TODO 4.25). Geometry in HD px on a
// 1500 × 2100 card, an apex-down triangle with round corners written as an
// INNER triangle and a corner radius (the shape is every point within
// `radius` of the inner triangle).
// ---------------------------------------------------------------------------

/** A round-cornered triangle: three inner vertices (HD px) and the radius. */
export type RoundTriangle = {
  points: readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
  radius: number;
};

/** The HOLE of Card Conjurer's Universes Beyond stamp piece — its plain
 *  'Gray Holo Stamp' fitted (the piece is 299 × 137 at 857 / 2015,
 *  2534 / 2814; mean |α error| 0.5 %): top edge at 1918 px, 680–819 px
 *  wide, the apex past the piece's last row. The importer cuts the notch
 *  clear inside it plus HOLO_STAMP_CUT_MARGIN_PX; the art's black covers it
 *  plus HOLO_STAMP_ART_MARGIN_PX. */
export const UB_STAMP_HOLE: RoundTriangle = {
  points: [[687.1, 1924.6], [812.1, 1924.6], [749.6, 1992.5]],
  radius: 6.7,
};

/** The FACE our art draws (its 2 px keyline included), on the prints (61
 *  mono Universes Beyond spells, 40K 2022 → FIN 2025, medians at HD): the
 *  silver's top edge at 1919 px, 688–814 px wide 8 px below it, 708–793 at
 *  row 1950, the apex at 1991 — the hole's top corners with the apex 5 px
 *  higher, a hair inside the hole all round. */
export const UB_STAMP_FACE: RoundTriangle = {
  points: [[687.1, 1924.6], [812.1, 1924.6], [749.6, 1987.5]],
  radius: 6.5,
};

const pctX = (px: number) => (px / 1500) * 100;
const pctY = (px: number) => (px / 2100) * 100;

/** A round triangle's bounding box, in card percent. */
export function roundTriangleBounds(t: RoundTriangle): Rect {
  const xs = t.points.map((p) => p[0]);
  const ys = t.points.map((p) => p[1]);
  const left = Math.min(...xs) - t.radius;
  const top = Math.min(...ys) - t.radius;
  return {
    leftPct: pctX(left),
    topPct: pctY(top),
    widthPct: pctX(Math.max(...xs) + t.radius - left),
    heightPct: pctY(Math.max(...ys) + t.radius - top),
  };
}

/** Signed distance (HD px) from a point to a round triangle's edge:
 *  negative inside. Pure — the importer's cut, its checks and the art
 *  generator read the same shape. */
export function roundTriangleDistance(t: RoundTriangle, x: number, y: number): number {
  let d = Infinity;
  let sign = 0;
  let inside = true;
  for (let i = 0; i < 3; i += 1) {
    const [ax, ay] = t.points[i]!;
    const [bx, by] = t.points[(i + 1) % 3]!;
    const ex = bx - ax;
    const ey = by - ay;
    const wx = x - ax;
    const wy = y - ay;
    const k = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(wx - ex * k, wy - ey * k));
    const cross = ex * wy - ey * wx;
    if (sign === 0 && cross !== 0) sign = Math.sign(cross);
    else if (cross !== 0 && Math.sign(cross) !== sign) inside = false;
  }
  return (inside ? -d : d) - t.radius;
}

/** The Universes Beyond stamp's box (the hole's bounds: 680.4–818.8 ×
 *  1917.9–1999.2 px) — what the slot's `oval` holds for a triangle; the art
 *  bitmap is stretched over it grown by HOLO_STAMP_ART_MARGIN_PX. */
export const M15UB_HOLO_STAMP_BOX: Rect = roundTriangleBounds(UB_STAMP_HOLE);

/** The rules keep-out while the Universes Beyond stamp is drawn: the raised
 *  pinline above the triangle, x 650–850 px from the bevel's top (1897 px;
 *  the rim 1903–1913, the prints' black from 1911) down past the rules
 *  box's bottom (1923.6) — as M15_HOLO_STAMP_KEEP_OUT is for the oval's
 *  arch. */
export const M15UB_HOLO_STAMP_KEEP_OUT: Rect = { leftPct: pctX(650), topPct: pctY(1897), widthPct: pctX(200), heightPct: pctY(27) };

// ---------------------------------------------------------------------------
// The source-material frame's TRIANGLE (TODO 4.36a, owner approval
// 2026-12-21). Final Fantasy Through the Ages (FCA #1–64, every rarity)
// stamps Final Fantasy's Universes Beyond triangle — MAR / TLE / PZA the
// oval — in a notch of its own: the black bar raised into a ROUND-CORNERED
// TRAPEZOID round the triangle, its top flat, its sides parallel to the
// triangle's. Measured on Scryfall's PNGs at 1500 × 2100 (2026-12-21; FCA
// #1 / #4 / #8 / #14 / #17 / #20 / #43 / #62 — light art round the notch,
// the black's edge at half its contrast, both halves folded about x 750):
//   * the top edge at y 1901.2 (1900.6–1901.4 on every scan), flat from
//     x 682 to 818; the corners round down to the widest row, 83.6 px either
//     side of the centre at y 1915;
//   * the sides then close in at 0.88 px a row (the triangle's own 0.92 —
//     the rim is ≈ 11 px on the sides, 16 over the triangle's top) to the
//     bar: 64.5 at y 1945 on FCA, whose bar starts at 1947; ours starts at
//     1951 (owner decision 5 on #855: MAR / TLE / PZA's), so the sides run
//     on four rows more at the same slope;
//   * the triangle's face is the Universes Beyond prints' (UB_STAMP_FACE:
//     its top 1917.5–1919, 688–814 eight rows under it, 708–794 at 1950, the
//     apex at 1990.5) — so the art is m15ub's, at m15ub's box
//     (M15UB_HOLO_STAMP_BOX), its black margin inside this notch all round.
// The piece is PipGlyph's own drawing from these numbers
// (scripts/lib/source-material.mjs buildSourceMaterialTriangleNotch):
// solid black, no hole — the triangle art draws over it.
// ---------------------------------------------------------------------------

/** The notch's top edge, HD px (continuous y: a pixel row r spans r … r+1). */
export const SOURCE_MATERIAL_TRIANGLE_TOP_PX = 1901.2;
/** The first row SOURCE_MATERIAL_TRIANGLE_HALF_WIDTH_PX is given at. */
const SOURCE_MATERIAL_TRIANGLE_FIRST_ROW_PX = 1901;
/** The notch's half-width (HD px either side of x 750) at y = 1901, 1902,
 *  … 1951 (continuous y, linear between): the measured corners and
 *  shoulders to y 1929, a straight side from 1930 (the prints' sides fitted
 *  over 1926–1945, run on to our bar). The build's copy is this one
 *  (scripts/lib/source-material.mjs imports it). */
export const SOURCE_MATERIAL_TRIANGLE_HALF_WIDTH_PX: readonly number[] = [
  68.0, 74.2, 77.9, 79.0, 80.3, 80.9, 81.8, 82.4, 82.7, 82.8, 83.0, 83.2, 83.4, 83.5, 83.6, 83.5, 83.4, 83.2, 83.0, 82.9,
  82.8, 82.7, 82.3, 81.8, 81.3, 80.8, 80.2, 79.4, 78.6, 77.8, 76.9, 76.0, 75.1, 74.2, 73.4, 72.5, 71.6, 70.7, 69.8, 69.0,
  68.1, 67.2, 66.3, 65.4, 64.5, 63.7, 62.8, 61.9, 61.0, 60.1, 59.3,
];

/** The notch's half-width at continuous y (HD px); 0 above its top edge,
 *  the last row's past the table (the bar's own black below 1951). */
export function sourceMaterialTriangleHalfWidthAt(y: number): number {
  if (y < SOURCE_MATERIAL_TRIANGLE_TOP_PX) return 0;
  const table = SOURCE_MATERIAL_TRIANGLE_HALF_WIDTH_PX;
  const t = y - SOURCE_MATERIAL_TRIANGLE_FIRST_ROW_PX;
  const i = Math.floor(t);
  if (i >= table.length - 1) return table[table.length - 1]!;
  const f = t - i;
  return table[i]! * (1 - f) + table[i + 1]! * f;
}

/** Whether a point (continuous HD px) is inside the notch above the bar. */
export function sourceMaterialTriangleNotchCovers(x: number, y: number): boolean {
  return Math.abs(x - 750) <= sourceMaterialTriangleHalfWidthAt(y);
}

/** The notch's top in a column (continuous x, HD px): the first y whose
 *  half-width reaches |x − 750| — the top edge over the flat top, lower on
 *  the corners; Infinity outside the notch's widest row. */
export function sourceMaterialTriangleTopAt(x: number): number {
  const d = Math.abs(x - 750);
  const top = SOURCE_MATERIAL_TRIANGLE_TOP_PX;
  if (sourceMaterialTriangleHalfWidthAt(top) >= d) return top;
  const table = SOURCE_MATERIAL_TRIANGLE_HALF_WIDTH_PX;
  for (let i = 0; i < table.length - 1; i += 1) {
    const y0 = Math.max(SOURCE_MATERIAL_TRIANGLE_FIRST_ROW_PX + i, top);
    const y1 = SOURCE_MATERIAL_TRIANGLE_FIRST_ROW_PX + i + 1;
    const w0 = sourceMaterialTriangleHalfWidthAt(y0);
    const w1 = table[i + 1]!;
    if (w1 >= d) return w1 === w0 ? y0 : y0 + ((d - w0) / (w1 - w0)) * (y1 - y0);
  }
  return Infinity;
}

/**
 * The triangle notch's keep-out as its SHAPE: 4 px columns over the notch,
 * each from SOURCE_MATERIAL_DOME_AIR_PX above its top in that column down
 * past the rules box — the dome's rule (sourceMaterialDomeKeepOut) over the
 * trapezoid. Glyph-level (lib/cards/rules-box.ts DrawnStats.stamp).
 */
export function sourceMaterialTriangleKeepOut(air = SOURCE_MATERIAL_DOME_AIR_PX): Rect[] {
  const out: Rect[] = [];
  for (let x0 = 664; x0 < 836; x0 += BORDERLESS_ARCH_STRIP_PX) {
    let top = Infinity;
    for (let x = x0; x < x0 + BORDERLESS_ARCH_STRIP_PX; x += 1) top = Math.min(top, sourceMaterialTriangleTopAt(x + 0.5));
    if (!Number.isFinite(top) || top - air >= SOURCE_MATERIAL_KEEP_OUT_BOTTOM_PX) continue;
    out.push({
      leftPct: pctX(x0),
      topPct: pctY(top - air),
      widthPct: pctX(BORDERLESS_ARCH_STRIP_PX),
      heightPct: pctY(SOURCE_MATERIAL_KEEP_OUT_BOTTOM_PX - (top - air)),
    });
  }
  return out;
}

/** The triangle notch's keep-out columns (HoloStampArt.keepOutShape). */
export const SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE: readonly Rect[] = sourceMaterialTriangleKeepOut();

/** …and their bounds (HoloStampArt.keepOut). */
export const SOURCE_MATERIAL_TRIANGLE_KEEP_OUT: Rect = (() => {
  const shape = SOURCE_MATERIAL_TRIANGLE_KEEP_OUT_SHAPE;
  const left = Math.min(...shape.map((r) => r.leftPct));
  const top = Math.min(...shape.map((r) => r.topPct));
  const right = Math.max(...shape.map((r) => r.leftPct + r.widthPct));
  const bottom = Math.max(...shape.map((r) => r.topPct + r.heightPct));
  return { leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top };
})();

/**
 * The PREPARE arch (TODO 4.27b) — how far the text box's foot is lifted
 * (HD px) at |x − 750| = 0, 2, 4, … px (linear between; nothing from the
 * last entry on): 35 prints measured 2026-10-28. The build's own copy is
 * scripts/lib/prepare-2026.mjs PREPARE_STAMP.lift (the pieces are lifted by
 * it); a unit test holds the two equal.
 */
export const PREPARE_ARCH_LIFT_PX: readonly number[] = [
  35.8, 35.8, 35.8, 35.8, 35.8, 35.7, 35.6, 35.6, 35.5, 35.4, 35.2, 35.0, 34.7, 34.2, 33.7, 33.3, 32.9, 32.4, 31.8, 31.3,
  30.8, 30.2, 29.5, 28.8, 28.1, 27.3, 26.5, 25.7, 24.8, 23.8, 22.8, 21.8, 20.8, 19.6, 18.4, 17.3, 16.0, 14.6, 13.1, 11.7,
  10.2, 8.5, 6.6, 4.7, 2.8, 1.3, 0.4, 0,
];

/** The Prepare arch's lift at card column `x` (HD px, the pixel's centre). */
export function prepareArchLiftAt(x: number): number {
  const d = Math.abs(x + 0.5 - 750) / 2;
  const i = Math.floor(d);
  if (i >= PREPARE_ARCH_LIFT_PX.length - 1) return 0;
  const t = d - i;
  return PREPARE_ARCH_LIFT_PX[i]! * (1 - t) + PREPARE_ARCH_LIFT_PX[i + 1]! * t;
}

/** The Prepare masters' first lifted row (PREPARE_STAMP.liftTop: the text
 *  box's bottom bevel under the strip; under the creature's box the two
 *  rows above its bevel are the box's own paper, so this is the top of what
 *  the lift moves — a hair conservative there). */
const PREPARE_LIFT_TOP_PX = 1927;
/** Past the creature's rules rect's bottom (1923.6; the page's ends at
 *  1852, far above the arch). */
const PREPARE_ARCH_KEEP_OUT_BOTTOM_PX = 1925;

/**
 * The Prepare stamp's keep-out as the ARCH'S SHAPE (TODO 4.27b, the
 * borderless rule — borderlessArchKeepOut): 4 px columns over the piece's
 * 654–846 px, each from BORDERLESS_ARCH_AIR_PX above the lifted foot's top
 * in that column down past the creature's box — so a line steps down only
 * where its glyphs would really meet the arch. One rect over the arch's
 * highest point (1890) made the creature box's last line give way along the
 * shallow left slope (x 654–700, where the arch tops out at 1906–1925) and
 * clipped a long text the unstamped box fits at the floor (TLA #112).
 * Columns whose top falls below the box are left out.
 */
export function prepareArchKeepOut(air = BORDERLESS_ARCH_AIR_PX): Rect[] {
  const out: Rect[] = [];
  for (let x0 = 654; x0 < 846; x0 += BORDERLESS_ARCH_STRIP_PX) {
    let lift = 0;
    for (let x = x0; x < x0 + BORDERLESS_ARCH_STRIP_PX; x += 1) lift = Math.max(lift, prepareArchLiftAt(x));
    const top = PREPARE_LIFT_TOP_PX - lift - air;
    if (top >= PREPARE_ARCH_KEEP_OUT_BOTTOM_PX) continue;
    out.push({
      leftPct: pctX(x0),
      topPct: pctY(top),
      widthPct: pctX(BORDERLESS_ARCH_STRIP_PX),
      heightPct: pctY(PREPARE_ARCH_KEEP_OUT_BOTTOM_PX - top),
    });
  }
  return out;
}

/** The Prepare arch's keep-out columns (HoloStampArt.keepOutShape). */
export const PREPARE_HOLO_STAMP_KEEP_OUT_SHAPE: readonly Rect[] = prepareArchKeepOut();

/** …and their bounds (HoloStampArt.keepOut): from 2 px over the lifted
 *  foot's top at the centre (1927 − 35.8 − 2 = 1889.2) past the creature's
 *  rules rect (1925). Only the creature's box reaches it. */
export const PREPARE_HOLO_STAMP_KEEP_OUT: Rect = (() => {
  const shape = PREPARE_HOLO_STAMP_KEEP_OUT_SHAPE;
  const left = Math.min(...shape.map((r) => r.leftPct));
  const top = Math.min(...shape.map((r) => r.topPct));
  const right = Math.max(...shape.map((r) => r.leftPct + r.widthPct));
  const bottom = Math.max(...shape.map((r) => r.topPct + r.heightPct));
  return { leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top };
})();

/** The OMEN masters' first lifted rows (TODO 4.27; OMEN_STAMP.liftTop in
 *  scripts/lib/omen-2025.mjs, a unit test holds them together): the page's
 *  side (its bottom bevel moved to 1917, two rows of its paper above) left of
 *  x 750, the creature box's (its bevel at 1929, the Prepare frame's row) on
 *  the right. */
export const OMEN_LIFT_TOP_PX = { split: 750, page: 1915, creature: 1927 } as const;
const omenLiftTopAt = (x: number) => (x < OMEN_LIFT_TOP_PX.split ? OMEN_LIFT_TOP_PX.page : OMEN_LIFT_TOP_PX.creature);

/**
 * The Omen stamp's keep-out as the ARCH'S SHAPE (TODO 4.27, the Prepare
 * frame's rule — prepareArchKeepOut — on the Prepare arch, which the Omen
 * prints arch the same): 4 px columns over the piece's 654–846 px, each from
 * BORDERLESS_ARCH_AIR_PX above the lifted foot's top in that column down to
 * 2 px above its own foot — past the page's rules rect (1913) on the page's
 * side and the creature's (1923.6) on its right: both boxes reach the arch.
 * Columns whose top falls below their bottom are left out.
 */
export function omenArchKeepOut(air = BORDERLESS_ARCH_AIR_PX): Rect[] {
  const out: Rect[] = [];
  for (let x0 = 654; x0 < 846; x0 += BORDERLESS_ARCH_STRIP_PX) {
    let lift = 0;
    for (let x = x0; x < x0 + BORDERLESS_ARCH_STRIP_PX; x += 1) lift = Math.max(lift, prepareArchLiftAt(x));
    const liftTop = omenLiftTopAt(x0);
    const top = liftTop - lift - air;
    const bottom = liftTop - 2;
    if (top >= bottom) continue;
    out.push({ leftPct: pctX(x0), topPct: pctY(top), widthPct: pctX(BORDERLESS_ARCH_STRIP_PX), heightPct: pctY(bottom - top) });
  }
  return out;
}

/** The Omen arch's keep-out columns (HoloStampArt.keepOutShape). */
export const OMEN_HOLO_STAMP_KEEP_OUT_SHAPE: readonly Rect[] = omenArchKeepOut();

/** …and their bounds (HoloStampArt.keepOut): from 2 px over the page's
 *  lifted foot at the centre (1915 − 35.8 − 2) past the creature's rules
 *  rect (1925). */
export const OMEN_HOLO_STAMP_KEEP_OUT: Rect = (() => {
  const shape = OMEN_HOLO_STAMP_KEEP_OUT_SHAPE;
  const left = Math.min(...shape.map((r) => r.leftPct));
  const top = Math.min(...shape.map((r) => r.topPct));
  const right = Math.max(...shape.map((r) => r.leftPct + r.widthPct));
  const bottom = Math.max(...shape.map((r) => r.topPct + r.heightPct));
  return { leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top };
})();

/**
 * The Modern Horizons 2 SKETCH arch (TODO 4.67) — how far the text box's foot
 * (its ink line, the colour strip and the black under it) is lifted (HD px)
 * at |x − 750| = 0, 2, 4, … px (linear between; nothing from the last entry
 * on): 14 stamped prints measured 2026-12-01, 39 px at the centre, from x 660
 * to x 840. The build's own copy is scripts/lib/borderless-stamp.mjs
 * MH2_SKETCH_ARCH_LIFT_PX (the pieces are lifted by it); a unit test holds
 * the two equal.
 */
export const MH2_SKETCH_ARCH_LIFT_PX: readonly number[] = [
  39.0, 38.9, 38.8, 38.8, 38.5, 38.0, 37.6, 37.5, 37.4, 37.1, 36.8, 36.5, 36.1, 35.8, 35.6, 35.0, 34.4, 33.9, 33.2, 32.5,
  32.0, 31.4, 30.6, 29.9, 29.0, 28.0, 27.1, 26.4, 25.5, 24.6, 23.6, 22.4, 21.1, 20.0, 18.9, 17.5, 16.1, 14.8, 13.0, 11.0,
  9.2, 7.8, 6.0, 3.8, 1.8, 0.5, 0,
];

/** The sketch arch's lift at card column `x` (HD px, the pixel's centre). */
export function mh2SketchArchLiftAt(x: number): number {
  const d = Math.abs(x + 0.5 - 750) / 2;
  const i = Math.floor(d);
  if (i >= MH2_SKETCH_ARCH_LIFT_PX.length - 1) return 0;
  const t = d - i;
  return MH2_SKETCH_ARCH_LIFT_PX[i]! * (1 - t) + MH2_SKETCH_ARCH_LIFT_PX[i + 1]! * t;
}

/** The sketch masters' first lifted row (MH2_SKETCH_LIFT_TOP: the highest
 *  first row of the ink line over the colour strip across the seven
 *  masters — a hair conservative where the line starts lower). */
const MH2_SKETCH_LIFT_TOP_PX = 1921;
/** Past the rules rect's bottom (M15's, 1923.6). */
const MH2_SKETCH_ARCH_KEEP_OUT_BOTTOM_PX = 1925;

/**
 * The sketch stamp's keep-out as the ARCH'S SHAPE (TODO 4.67, the Prepare
 * frame's rule — prepareArchKeepOut): 4 px columns over the piece's 656–844
 * px, each from BORDERLESS_ARCH_AIR_PX above the lifted foot's top in that
 * column down past the rules box, so a line steps down only where its
 * glyphs would really meet the arch. Columns whose top falls below the box
 * are left out.
 */
export function mh2SketchArchKeepOut(air = BORDERLESS_ARCH_AIR_PX): Rect[] {
  const out: Rect[] = [];
  for (let x0 = 656; x0 < 844; x0 += BORDERLESS_ARCH_STRIP_PX) {
    let lift = 0;
    for (let x = x0; x < x0 + BORDERLESS_ARCH_STRIP_PX; x += 1) lift = Math.max(lift, mh2SketchArchLiftAt(x));
    const top = MH2_SKETCH_LIFT_TOP_PX - lift - air;
    if (top >= MH2_SKETCH_ARCH_KEEP_OUT_BOTTOM_PX) continue;
    out.push({
      leftPct: pctX(x0),
      topPct: pctY(top),
      widthPct: pctX(BORDERLESS_ARCH_STRIP_PX),
      heightPct: pctY(MH2_SKETCH_ARCH_KEEP_OUT_BOTTOM_PX - top),
    });
  }
  return out;
}

/** The sketch arch's keep-out columns (HoloStampArt.keepOutShape). */
export const MH2SKETCH_HOLO_STAMP_KEEP_OUT_SHAPE: readonly Rect[] = mh2SketchArchKeepOut();

/** …and their bounds (HoloStampArt.keepOut): from 2 px over the lifted
 *  foot's top at the centre (1921 − 39 − 2 = 1880) past the rules rect
 *  (1925). */
export const MH2SKETCH_HOLO_STAMP_KEEP_OUT: Rect = (() => {
  const shape = MH2SKETCH_HOLO_STAMP_KEEP_OUT_SHAPE;
  const left = Math.min(...shape.map((r) => r.leftPct));
  const top = Math.min(...shape.map((r) => r.topPct));
  const right = Math.max(...shape.map((r) => r.leftPct + r.widthPct));
  const bottom = Math.max(...shape.map((r) => r.topPct + r.heightPct));
  return { leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top };
})();

/** What a `holoStamp` overlay slot declares beside its notch image
 *  (FrameOverlaySlot, lib/cards/template-layout.ts). */
export type HoloStampArt = {
  /** The shape this frame's notch is cut for — what every "on" value draws. */
  shape: HoloStampShape;
  /** The shape's rect: the ellipse the oval art fills, or the triangle's
   *  bounding box (M15UB_HOLO_STAMP_BOX). */
  oval: Rect;
  /** The rules keep-out over the arch while the stamp is drawn: one rect
   *  (its bounds, where `keepOutShape` is set). */
  keepOut: Rect;
  /** The keep-out as the arch's SHAPE (TODO 4.9d: the borderless frames'
   *  columns, borderlessArchKeepOut) — what the rules boxes read in place
   *  of `keepOut` when set. */
  keepOutShape?: readonly Rect[];
  /** Every "on" value draws THIS shape — unless it names the other one: the
   *  frame then draws nothing (the borderless frames, owner Round 70: no
   *  triangle notch yet). */
  ownShapeOnly?: true;
  /** A frame's SECOND shape, beside its first slot (the source-material
   *  frame's triangle, TODO 4.36a — FCA's, its oval MAR's / TLE's): drawn
   *  only when the card's value names it ("triangle"), never under "auto",
   *  which is the first slot's rule. With `ownShapeOnly` the frame's two
   *  slots each draw their own shape and nothing else. */
  namedOnly?: true;
  /** The notch is drawn ABOVE the ability rows and the rules backdrop, not
   *  in the frame layer (the borderless walkers, TODO 4.9d): their window
   *  is see-through and the rows' translucent stripes are drawn over it, so
   *  in the frame layer the arch would show through a stripe — print ends
   *  the window AT the arch. Both renderers then draw the notch, its foil
   *  sheen (as a plate's) and the oval after the rules layer, and leave the
   *  notch out of the frame layer and the finish masks. */
  aboveRows?: true;
  /** The oval sits on a painted STRIP, not on the notch's black (the OTJ
   *  Breaking News showcase: its notch piece is filled with the charcoal
   *  strip, HOLO_STAMP_STRIP_RING_RGB): the art's margin is the strip's
   *  colour and it draws no dark keyline, as print's hologram meets the
   *  strip directly (OTP #1–65) — HOLO_STAMP_OVAL_STRIP_ART. */
  ring?: "strip";
  /** The stamp is TURNED a quarter turn clockwise with a landscape card
   *  that is the portrait card turned (the Room, TODO 4.27): its oval is
   *  upright on the left border, its art the oval bitmap turned
   *  (HOLO_STAMP_OVAL_TURNED_ART) and its art rect grown in the landscape
   *  card's px. */
  turned?: true;
};

/** The Breaking News footer strip's charcoal (scripts/lib/cc-frames.mjs
 *  BREAKING_NEWS_STRIP_RGB, the notch piece's fill; a unit test holds the
 *  two together): the oval's ring where HoloStampArt.ring is "strip". */
export const HOLO_STAMP_STRIP_RING_RGB = [64, 58, 60] as const;

/**
 * The stamp value a frame stores (normalizeAnatomy): "none" for a value
 * naming the other shape on a frame that draws only its own (a triangle
 * printing on a borderless frame, owner Round 70), else the value as given.
 */
export function stampValueForFrame<T>(stamp: T, art: Pick<HoloStampArt, "shape" | "ownShapeOnly"> | null | undefined): T | "none" {
  if (!art?.ownShapeOnly) return stamp;
  return (stamp === "oval" || stamp === "triangle") && stamp !== art.shape ? "none" : stamp;
}
