import { displayTextWidthEm, truncateDisplayLine } from "@/lib/cards/display-metrics";
import type { TextSlot } from "@/lib/cards/template-layout";
import { withMarkupMeasure } from "@/lib/cards/styled-line";
import type { MarkupSegment } from "@/lib/cards/text-markup";
import type { TextOutline } from "@/lib/cards/text-outline";
import { TYPE_FACES } from "@/lib/cards/type-faces";

// ---------------------------------------------------------------------------
// The nickname line (TODO 6.3, owner 2026-10-21): a card with a NICKNAME
// (cards.nickname, migration 0141 — Scryfall's `flavor_name`) prints it in
// the title bar, and its own name (`title`) in small italic type on a dark
// plate that hangs from the top of the art window — the look of every
// black-bordered flavour-name printing (MSC #276–290 "Wakandan War Panther"
// over "Fleecemane Lion", SDS #3, TMC #48–56, SLD #478–483 / #697 / #710 /
// #726 / #1186–1188; read 2026-10-21 on 14 Scryfall PNGs at HD).
//
// ONE place both renderers read: whether the card draws it (a frame whose
// PROFILES entry declares `nickname`, a non-blank nickname, the FRONT face),
// the plate's art and box, and the name line's text and size. A card
// without a nickname — every card stored before 0141 — draws exactly as
// before: nothing here is consulted for it.
//
// The plate is PipGlyph's own drawing (an inline SVG `data:` URL, the
// station pieces' pattern — lib/cards/station-art.ts): no bucket object,
// nothing to warm, nothing to promote. The SAME string is the preview's
// <img>, the bake's <img> and both finish masks' overlay, drawn with the
// frame and under the finishes; the name line is ink, above them.
//
// Measured on the prints (HD px on 1500 × 2100; ±1 px, the PNGs are 745 px
// wide), symmetric about x = 750:
//   * the plate's rim is the frame's own PINLINE colour, 10 px, with a black
//     keyline either side (3 px); it leaves the art window's top pinline at
//     x ≈ 148, curves down to y 297.5 (its centre line: 167 @ 240, 184.5 @
//     250, 193.5 @ 260, 200 @ 270, 205 @ 280, 209.5 @ 290 — one cubic,
//     < 0.5 px from every point) and runs straight to the mirror side;
//   * inside, a dark wash the art shows through (the art below the plate is
//     dimmed to 0.43–0.65 of its level on eight prints): black-blue at α 0.6;
//   * a two-colour (pair-master) card's plate takes the pinline's two
//     colours, left and right, over the masters' 40 → 60 %W ramp (MSC #282,
//     green | white);
//   * the name: MPlantin italic, white, centred on x 750, baseline 274, caps
//     30.5 px tall — 54 px (Fleecemane Lion 362 px of ink, Voracious Hydra
//     354, Rhystic Study 295, Mind’s Eye 236: 50.4–53.6 px by the ink, a
//     little more by the advance). No print in the census shrinks it; a
//     name too long for the plate steps down here to NICKNAME_LINE_FLOOR_PX,
//     then ends in one "…" (truncateDisplayLine, as a name does).
//
// The pinline colours are the masters' own (rows 224–229 under the title
// bar, every key of every template that declares the plate: one palette —
// tests/unit/cards/nickname.test.ts reads it back off the masters when the
// frame cache is present).
//
// THE BORDERLESS PLATE (TODO 6.3a, owner 2026-12-01). The borderless
// flavour-name printings — IKO #275 / #370–387 (Godzilla), every Secret Lair
// drop with a flavour name, LTC #348–407, SDS, SCH, FIC, LTR, PCEL, PF23,
// PF25 #5, RFIN, the VOW Dracula series (528 of the 666 borderless
// flavour-name printings on Scryfall, 2026-12-02) — print the SAME plate:
// one shape, one name line, measured on 40 Scryfall PNGs at HD. It hangs
// from the bottom rim of the FLOATING title pill (rows 222–236 on our
// masters) instead of the art window's pinline, and its centre line is
// 6.3's cubic to ±2 px on every clean print (SLD #675 / #1672 / #2291, IKO
// #370, FIC #483: 169.5 @ 240, 184 @ 250, 193.5 @ 260, 200.5 @ 270, 205.5
// @ 280, 209.5 @ 290; the bottom rim 293–302), and the name sits where 6.3's
// does (caps 243 → baseline 273–275, MPlantin italic, 54 px). What differs:
//   * the rim is the PILL's own colour (rows 222–232 of the borderless
//     masters — another palette from M15's pinline), a pair's two over its
//     masters' ramp (600 → 900 px; the land's 585 → 915);
//   * the wash is darker on the Secret Lair prints: α 0.67 (the median of
//     twelve SLD drops, 0.61–0.74; LTC reads ≈0.83 and IKO's Godzilla run
//     ≈0.42 — one wash for all, the SLD majority's);
//   * a LEGENDARY card's crown band is the plate's top: print cuts the
//     crown's lower skirt away where the plate hangs (SLD #1557 / #1695 /
//     #2833, IKO #275, LTC #348, SDS #21). Our crowned masters (CC's
//     floating crown) carry that skirt down to y 257, so the card draws its
//     crowned master ABOVE row 236 and its plain master below
//     (NICKNAME_CROWN_CUT_PX — the frame-split machinery's horizontal seam,
//     components/cards/frame-layer.tsx nicknameCrownSplitFor), and the
//     crown's two feet the cut would take are that crowned master's own
//     pixels, through windows beside the plate (NICKNAME_CROWN_FOOT_WINDOWS):
//     outside the plate the card IS its crowned master.
// The look is an ADDITION drawn only with the card's switch on
// (`frame_style.nicknamePlate === true`): a borderless card stored with a
// nickname before it keeps the look it has (its name in the pill, no
// plate) until its owner switches it on; a new card starts on.
//
// THE WALKERS AND THE DOUBLE-FACED FRONTS (TODO 6.3c, owner 2026-12-19).
// The same plate on the borderless walkers (SLD #807 / #1585 / #1590 /
// #1593 / #1598) and on the borderless transform and modal fronts (LMAR #3,
// SLD #1612), read on their Scryfall PNGs at HD:
//   * a FRONT's plate is 6.3a's to the px — its pill sits on 6.3a's rows
//     (rim 222–232, keyline 233–236), its left side leaves the pill's rim
//     under the icon well on 6.3a's cubic (±4 px: LMAR #3 175 @ 244, 189 @
//     256, 199 @ 268, 207 @ 280, 211 @ 290), its rim the pill's palette and
//     its crowned twins 6.3a's crown band, cut and feet (SLD #1502 / #1612
//     keep the skirt beside the plate, its edge at y ≈ 260);
//   * a WALKER's pill floats higher (rim 196–207, keyline 208–211 on
//     m15borderlesspw and its tall twin) and so does the plate: the plate
//     rises 26 px (WALKER_NICKNAME_PILL — the prints' bottom rim 269, 2.5 px
//     above ours, which keeps 6.3a's depth under OUR pill, 1.5 px lower than
//     print's), its clips on the walker pill's own rows; its NAME LINE rises
//     24 (`lineRise`; owner 2026-12-19) — 2 px under print's line (ink 218 →
//     baseline 249, 26 above 6.3a's), so its tallest letters clear the
//     pill's keyline as they do on the spells (first ink row 212 at HD, 106
//     at 750; at 26 it was 210, on the keyline). Even, both: whole px at
//     750. The walkers' prints wash lighter (α ≈ 0.42 on all six, as IKO's
//     run): one wash for all, 6.3a's.
// The walkers have no crowned twins and no pair masters (a two-colour
// walker wears gold), so neither part reaches them.
//
// THE SOURCE-MATERIAL LINE (TODO 4.36b, owner approval 2026-12-21). The
// flavour-named source-material printings — FCA (all 64), TLE (15), MAR (14),
// PZA (5): 98 of the frame's 247 — print NO plate: the card's own name sits
// straight on the art under the flavour name, in MPlantin italic, white,
// in the same round black stroke as every other text of the frame
// (SOURCE_MATERIAL_OUTLINE). Measured on 23 of their Scryfall PNGs at HD
// (2026-12-21: MAR #24 Spider-Gwen's "Najeela, the Blade-Blossom", FCA #17
// Warrior of Light's "Jodah, the Unifier", TLE #56 The Boy in the Iceberg's
// "Dark Depths" and 20 more; the ink's width against
// MPlantin italic's own advances, and a pixel fit of the glyphs):
//   * LEFT-aligned on the name's own left edge — the ink starts at x 125–132
//     where the name's starts at 129–134 — never centred;
//   * the baseline at y 274–277 (275 on MAR #24, FCA #17, TLE #56): 52 px
//     (the median of the 23 widths is 52.3, the pixel fit 52–54 — even at
//     HD, whole at 750); no print shrinks it, and none needs to: the room
//     is the name band's whole width;
//   * the stroke the frame's (11 HD px round the glyphs on print as on our
//     name); print's italic reads a little heavier than MPlantin's — no other
//     face is added (CLAUDE.md: the card fonts are the committed `.ttf`s).
// Drawn wherever the card has a nickname — no switch: the frame prints it
// on every flavour-named printing, and a stored card on the frame WITH a
// nickname printed its nickname in the name band and nothing under it
// (0 such cards on the dev database 2026-12-21; production: the owner's
// count). The title band prints the nickname, as on every frame that
// draws one.
// ---------------------------------------------------------------------------

/** Declared on a PROFILES entry: the frame prints the nickname plate.
 *  `keyMap` re-reads a master key's colour (a land frame's `c` is the land
 *  grey, `l`). Code-owned; never on a base another profile spreads.
 *  `floating` (TODO 6.3a): the borderless dress — the plate hangs from the
 *  floating title pill, in the pill's colours, and is drawn only on a card
 *  whose switch is on (`frame_style.nicknamePlate`). */
export type NicknameSlot = {
  keyMap?: Readonly<Partial<Record<string, string>>>;
  floating?: FloatingNicknameSlot;
  /** The ON-ART line (TODO 4.36b): no plate — the card's own name in
   *  MPlantin italic, white, LEFT under the name band, in the frame's
   *  stroke (the source-material frame). Drawn wherever the card has a
   *  nickname (no switch). Never beside `floating`. */
  onArt?: OnArtNicknameLine;
};

/** The on-art name line (TODO 4.36b): its box (HD px; even edges — whole px
 *  at 750; a line box centred in it sets the baseline at `px` × 0.2722 below
 *  its centre), its size and floor (even HD px) and the stroke round it (the
 *  frame's own TextSlot.outline). */
export type OnArtNicknameLine = {
  box: { x: number; y: number; w: number; h: number };
  px: number;
  floorPx: number;
  outline: TextOutline;
};

/** The borderless plate (TODO 6.3a): `ramp` is the pair masters' rim ramp
 *  (HD px; absent = the spells' 600 → 900); `pill` the floating pill it
 *  hangs from (absent = the spells' pill, FLOATING_NICKNAME_PILL; the
 *  walkers' is higher, WALKER_NICKNAME_PILL — TODO 6.3c). */
export type FloatingNicknameSlot = { ramp?: readonly [number, number]; pill?: FloatingNicknamePill };

/** The floating pill a borderless plate hangs from (HD px on the frame's own
 *  masters): `rise` lifts the plate above 6.3a's rows and `lineRise` its
 *  name line (absent = `rise`; both even: whole px at 750); the plate's rim
 *  is drawn from `rimFrom` (the pill's bottom rim — never over the pill's
 *  interior), its black keyline from `keylineFrom` (never over that rim)
 *  and its wash from `washFrom` (below the pill's keyline). */
export type FloatingNicknamePill = { rise: number; lineRise?: number; rimFrom: number; keylineFrom: number; washFrom: number };

/** The spells' pill (TODO 6.3a): m15borderless and its dresses, and the
 *  double-faced fronts (6.3c) — rim 222–232, keyline 233–236. */
export const FLOATING_NICKNAME_PILL: FloatingNicknamePill = { rise: 0, rimFrom: 222, keylineFrom: 233, washFrom: 237 };

/** The borderless walkers' pill (TODO 6.3c): m15borderlesspw and
 *  m15borderlesspwtall — rim 196–207, keyline 208–211, the same pixels on
 *  both. The plate rises 26 px with it (the prints' bottom rim, 297.5 →
 *  269); the name line 24 (owner 2026-12-19: 2 px under print's 26, so its
 *  tallest letters clear the keyline — first ink ≥ 212 at HD). */
export const WALKER_NICKNAME_PILL: FloatingNicknamePill = { rise: 26, lineRise: 24, rimFrom: 196, keylineFrom: 208, washFrom: 212 };

type Rgb = readonly [number, number, number];

/** The masters' pinline colour per key (rows 224–229, x 280–320 / 1180–1220
 *  — the same on m15, m15artifact, m15land, m15vehicle, m15nyx, m15ub,
 *  m15ubartifact, m15ubland, m15snow and m15snowland). `l` is a colourless
 *  LAND's grey. */
export const NICKNAME_PINLINE: Readonly<Record<string, Rgb>> = {
  w: [244, 243, 236],
  u: [0, 117, 190],
  b: [58, 56, 50],
  r: [209, 77, 53],
  g: [42, 108, 69],
  m: [233, 212, 125],
  c: [223, 224, 224],
  l: [165, 152, 138],
};

/** The borderless masters' title-pill rim per key (TODO 6.3a; rows 224–230
 *  at x 280–320 / 1180–1220 — one palette across m15borderless,
 *  m15borderlessartifact and m15borderlessland but their colourless masters:
 *  `a` the artifact frame's silver, `l` the land's grey). */
export const BORDERLESS_NICKNAME_RIM: Readonly<Record<string, Rgb>> = {
  w: [252, 254, 255],
  u: [0, 117, 190],
  b: [39, 38, 36],
  r: [239, 56, 39],
  g: [0, 123, 67],
  m: [246, 210, 98],
  c: [192, 191, 188],
  a: [197, 203, 217],
  l: [174, 151, 135],
};

/** …and the CROWNED twins' band (`<key>-legendary`, rows 224–230 at x
 *  150–330: the crown's own tone, which the plate's rim takes on a
 *  legendary card — SLD #1557 / #1695). */
export const BORDERLESS_NICKNAME_CROWN_RIM: Readonly<Record<string, Rgb>> = {
  w: [250, 247, 244],
  u: [0, 131, 189],
  b: [59, 56, 54],
  r: [228, 82, 54],
  g: [0, 131, 88],
  m: [243, 218, 129],
  c: [203, 203, 202],
  a: [239, 237, 246],
};

/** The row the crowned borderless master is cut at under the plate (TODO
 *  6.3a, HD px): the crowned master above, the plain master below — the
 *  plain pill's last keyline row, so the crown keeps its band and the
 *  centre keyline and loses the skirt the plate hangs over (rows 236–257
 *  at the sides). Even: a whole px at the 750 px bake too. */
export const NICKNAME_CROWN_CUT_PX = 236;
export const NICKNAME_CROWN_CUT_PCT = (NICKNAME_CROWN_CUT_PX / 2100) * 100;

/** The plate's drawn box (HD px): even edges, so it lands on whole px at
 *  the 750 px target too. */
export const NICKNAME_PLATE_BOX = { x: 120, y: 216, w: 1260, h: 92 } as const;

/** The borderless plate's box (TODO 6.3a): wide enough for the crown's two
 *  feet the plate redraws (from x 84). Even edges. */
export const FLOATING_NICKNAME_PLATE_BOX = { x: 80, y: 216, w: 1340, h: 92 } as const;

/** The name line's box (HD px): x 230–1270, y 238–280 — a line box centred
 *  in it sets MPlantin italic's baseline at 273.7 px at 54 px. */
export const NICKNAME_LINE_BOX = { x: 230, y: 238, w: 1040, h: 42 } as const;

/** The name's size and its floor (HD px; even, so whole at 750). */
export const NICKNAME_LINE_PX = 54;
export const NICKNAME_LINE_FLOOR_PX = 40;
/** The name's ink: print's white. */
export const NICKNAME_LINE_INK = "#ffffff";
const HD_WIDTH = 1500;
const HD_HEIGHT = 2100;

const pct = (px: number, of: number) => (px / of) * 100;

/** A Rect (percent of the card) from an HD box. */
function rectOf(box: { x: number; y: number; w: number; h: number }) {
  return {
    leftPct: pct(box.x, HD_WIDTH),
    topPct: pct(box.y, HD_HEIGHT),
    widthPct: pct(box.w, HD_WIDTH),
    heightPct: pct(box.h, HD_HEIGHT),
  };
}

export const NICKNAME_PLATE_RECT = rectOf(NICKNAME_PLATE_BOX);
export const FLOATING_NICKNAME_PLATE_RECT = rectOf(FLOATING_NICKNAME_PLATE_BOX);
export const NICKNAME_LINE_RECT = rectOf(NICKNAME_LINE_BOX);

/** A floating slot's pill (TODO 6.3c): its own, else the spells'. */
export function floatingNicknamePillOf(slot: { floating?: FloatingNicknameSlot }): FloatingNicknamePill {
  return slot.floating?.pill ?? FLOATING_NICKNAME_PILL;
}

/** The borderless plate's box and its name line's, risen with the slot's
 *  pill — the plate by `rise`, the line by `lineRise` (else `rise`) (HD px;
 *  6.3a's own boxes where neither rises). */
export function floatingNicknameBoxesOf(slot: { floating?: FloatingNicknameSlot }): {
  plate: { x: number; y: number; w: number; h: number };
  line: { x: number; y: number; w: number; h: number };
} {
  const pill = floatingNicknamePillOf(slot);
  return {
    plate: { ...FLOATING_NICKNAME_PLATE_BOX, y: FLOATING_NICKNAME_PLATE_BOX.y - pill.rise },
    line: { ...NICKNAME_LINE_BOX, y: NICKNAME_LINE_BOX.y - (pill.lineRise ?? pill.rise) },
  };
}

/** …as card rects (the renderers'): 6.3a's own objects where neither the
 *  plate nor its line rises. */
function floatingNicknameRectsOf(slot: { floating?: FloatingNicknameSlot }) {
  const pill = floatingNicknamePillOf(slot);
  if (pill.rise === 0 && (pill.lineRise ?? 0) === 0) return { plate: FLOATING_NICKNAME_PLATE_RECT, line: NICKNAME_LINE_RECT };
  const boxes = floatingNicknameBoxesOf(slot);
  return { plate: rectOf(boxes.plate), line: rectOf(boxes.line) };
}

/** The nickname a card prints: its text, trimmed; null for none / blank. */
export function cardNickname(nickname: string | null | undefined): string | null {
  const text = typeof nickname === "string" ? nickname.trim() : "";
  return text ? text : null;
}

/**
 * The card page's document title (TODO 6.3, decided 2026-10-21): the card's
 * NAME first — the H1, the slug, the canonical, the JSON-LD `name`, the deck
 * lists and the hubs all say it, as Scryfall titles a flavour-name printing
 * by its Oracle name — with the nickname in brackets, as Card Conjurer names
 * the file ("Fleecemane Lion (Wakandan War Panther)"), so a search for
 * either name finds the page. The name alone for every card without one.
 */
export function cardTitleWithNickname(name: string, nickname: string | null | undefined): string {
  const shown = cardNickname(nickname);
  return shown && shown !== name ? `${name} (${shown})` : name;
}

/**
 * The card page's line under its H1 (TODO 6.3, owner Round 80): "Printed
 * as" only where the card's frame PRINTS the nickname in its title bar —
 * on any other frame (the 2003 frame, a borderless one) the card shows its
 * name, so the nickname is "Also known as". Null without a nickname.
 */
export function nicknamePageLine(
  nickname: string | null | undefined,
  layout: { nickname?: NicknameSlot },
  /** The card's frame style: the borderless plate is printed only with the
   *  card's switch on (TODO 6.3a). */
  frameStyle?: NicknamePlateStyle | null,
): { label: "Printed as" | "Also known as"; nickname: string } | null {
  const shown = cardNickname(nickname);
  if (!shown) return null;
  return { label: frameDrawsNickname(layout, frameStyle) ? "Printed as" : "Also known as", nickname: shown };
}

/** The frame style keys the plate reads (FrameStyle's): the borderless
 *  plate's switch (TODO 6.3a). */
export type NicknamePlateStyle = { nicknamePlate?: unknown };

/** The borderless plate's switch is on (TODO 6.3a): exactly `true` — absent
 *  and `false` are a stored card's look before the plate (its name in the
 *  pill), as every anatomy switch reads (lib/cards/anatomy.ts anatomyOn). */
export function nicknamePlateOn(frameStyle: NicknamePlateStyle | null | undefined): boolean {
  return frameStyle?.nicknamePlate === true;
}

/** Whether a frame prints the nickname WHATEVER the card's switch says —
 *  the bordered frames' plate (6.3), never the borderless one (6.3a), which
 *  its owner may switch off. What an import's short-form `~` is judged by
 *  (lib/scryfall/import-mapper.ts everyLandingPrintsNickname, independent
 *  check S1): on a frame whose plate can be switched off, `~` would draw
 *  the FULL name where Oracle reads the short one. */
export function frameAlwaysDrawsNickname(layout: { nickname?: NicknameSlot }): boolean {
  return Boolean(layout.nickname) && !layout.nickname?.floating;
}

/** Whether a card on this frame PRINTS its nickname (the creator's note
 *  under the field, the card page's line, `~`): a frame that declares the
 *  plate — a borderless one (TODO 6.3a) only with the card's switch on —
 *  or the on-art line (the source-material frame, TODO 4.36b: always). */
export function frameDrawsNickname(layout: { nickname?: NicknameSlot }, frameStyle?: NicknamePlateStyle | null): boolean {
  if (!layout.nickname) return false;
  return !layout.nickname.floating || nicknamePlateOn(frameStyle);
}

/** Whether a card draws the BORDERLESS plate (TODO 6.3a): a floating slot,
 *  a nickname, the switch on. What the crowned master's cut reads
 *  (components/cards/frame-layer.tsx nicknameCrownSplitFor). */
export function floatingNicknameDrawn(
  layout: { nickname?: NicknameSlot },
  nickname: string | null | undefined,
  frameStyle: NicknamePlateStyle | null | undefined,
): boolean {
  return Boolean(layout.nickname?.floating) && cardNickname(nickname) !== null && nicknamePlateOn(frameStyle);
}

/** The two rim colours of a master key (`wu` → w | u, `wu-h` the same,
 *  `g` → g | g) in `palette`, through the slot's keyMap; an unknown key
 *  reads as `c`. */
function rimOf(palette: Readonly<Record<string, Rgb>>, masterKey: string, keyMap?: NicknameSlot["keyMap"]): readonly [Rgb, Rgb] {
  const key = masterKey.replace(/-legendary$/, "").replace(/-h$/, "");
  const colour = (k: string): Rgb => palette[keyMap?.[k] ?? k] ?? palette.c;
  if (key.length === 2 && palette[key[0]] && palette[key[1]]) return [colour(key[0]), colour(key[1])];
  const one = colour(key);
  return [one, one];
}

/** The two pinline colours of a master key (`wu` → w | u, `wu-h` the same,
 *  `g` → g | g), through the slot's keyMap; an unknown key reads as `c`. */
export function nicknamePinlineOf(masterKey: string, keyMap?: NicknameSlot["keyMap"]): readonly [Rgb, Rgb] {
  return rimOf(NICKNAME_PINLINE, masterKey, keyMap);
}

/** Whether a master key is a CROWNED twin (`r-legendary`, TODO 4.6f). */
export function isCrownedMasterKey(masterKey: string): boolean {
  return masterKey.endsWith("-legendary");
}

/** The borderless plate's two rim colours (TODO 6.3a): the pill's rim, or
 *  — on a crowned master — the crown band's. */
export function floatingNicknameRimOf(masterKey: string, keyMap?: NicknameSlot["keyMap"]): readonly [Rgb, Rgb] {
  return rimOf(isCrownedMasterKey(masterKey) ? BORDERLESS_NICKNAME_CROWN_RIM : BORDERLESS_NICKNAME_RIM, masterKey, keyMap);
}

const svgUrl = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
const rgb = (c: Rgb) => `rgb(${c.join(",")})`;

/** The plate's centre line (HD px): down the left side from the window's
 *  top pinline, along the bottom, up the mirror side. */
const PLATE_PATH = "M148 227 C177 251 192 240 212 297.5 L1288 297.5 C1308 240 1323 251 1352 227";

const artCache = new Map<string, string>();

/** The plate as an inline SVG `data:` URL, drawn over NICKNAME_PLATE_RECT:
 *  the dark wash (clipped below the frame's own black line under the
 *  pinline, y ≥ 237), the black keylines (y ≥ 232: never over the frame's
 *  pinline), the pinline-coloured rim (y ≥ 223: it joins the frame's). */
export function nicknamePlateArt(masterKey: string, keyMap?: NicknameSlot["keyMap"]): string {
  const [left, right] = nicknamePinlineOf(masterKey, keyMap);
  const id = `${rgb(left)}|${rgb(right)}`;
  let url = artCache.get(id);
  if (url) return url;
  const { x, y, w, h } = NICKNAME_PLATE_BOX;
  const same = left.every((v, i) => v === right[i]);
  const rim = same ? rgb(left) : "url(#rim)";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">` +
    `<defs>` +
    `<clipPath id="wash"><rect x="${x}" y="237" width="${w}" height="${y + h - 237}"/></clipPath>` +
    `<clipPath id="keyline"><rect x="${x}" y="232" width="${w}" height="${y + h - 232}"/></clipPath>` +
    `<clipPath id="pinline"><rect x="${x}" y="223" width="${w}" height="${y + h - 223}"/></clipPath>` +
    (same
      ? ""
      : `<linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="600" y1="0" x2="900" y2="0"><stop offset="0" stop-color="${rgb(left)}"/><stop offset="1" stop-color="${rgb(right)}"/></linearGradient>`) +
    `</defs>` +
    `<path d="${PLATE_PATH} Z" fill="rgb(16,16,22)" fill-opacity="0.6" clip-path="url(#wash)"/>` +
    `<path d="${PLATE_PATH}" fill="none" stroke="rgb(0,0,0)" stroke-width="16" stroke-linejoin="round" clip-path="url(#keyline)"/>` +
    `<path d="${PLATE_PATH}" fill="none" stroke="${rim}" stroke-width="10" stroke-linejoin="round" clip-path="url(#pinline)"/>` +
    `</svg>`;
  url = svgUrl(svg);
  artCache.set(id, url);
  return url;
}

/** The plate's left centre line (PLATE_PATH's first cubic), as HD px. */
const PLATE_CURVE = [
  [148, 227],
  [177, 251],
  [192, 240],
  [212, 297.5],
] as const;

/** The left centre line's x at row `y` (HD px), from 227 down to 297.5. */
export function plateCurveXAt(y: number): number {
  const [p0, p1, p2, p3] = PLATE_CURVE;
  const at = (t: number, k: 0 | 1) => {
    const u = 1 - t;
    return u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k];
  };
  // The curve's y rises on [0, 1] past y 241 (it bulges near the top), so
  // the LAST crossing is the side the plate's rim shows.
  let x = p3[0];
  for (let i = 0; i < 400; i += 1) {
    const t0 = i / 400;
    const t1 = (i + 1) / 400;
    const y0 = at(t0, 1);
    const y1 = at(t1, 1);
    if ((y0 - y) * (y1 - y) <= 0 && y0 !== y1) {
      const f = (y - y0) / (y1 - y0);
      x = at(t0, 0) + f * (at(t1, 0) - at(t0, 0));
    }
  }
  return x;
}

/** The plate's rim stroke half-width with its keyline (HD px): the black
 *  stroke is 16 wide under the 10 px rim, so anything within ±8 px of the
 *  centre line is under it. */
const RIM_STROKE_HALF_PX = 8;

/** The crown's two FEET the cut takes back (TODO 6.3a): windows onto the
 *  CROWNED master itself, rows 236–260 (its feet end at row 257; the two
 *  masters are the same pixels from 258), from x 80 to the plate's rim —
 *  a staircase of 4-row steps whose right edges each lie under the rim's
 *  stroke on every row of the step (never past the plate's interior, never
 *  short of the stroke's outer edge), so the master's own bevel, texture
 *  and outline run on below the seam with no edge of ours to see. Mirrored
 *  about x 750 for the right foot.
 *  The SEAM row itself (236) is drawn once already — the split's top half
 *  runs a px past its seam (FRAME_SPLIT_OVERLAP_PX) — so its window starts
 *  inside the crown's outline, at x 90 (x 1410 on the right): the outline's
 *  anti-aliased pixels there (α 6 / 238 / 254 at x 84 / 88 / 89) drawn a
 *  second time would darken; the plain master under it is see-through
 *  there, and its pill keyline from x 104 is what the window covers. Every
 *  other row is drawn once. The renderers round each EDGE (never a size),
 *  so the windows tile the rows at 750 px too. */
export const NICKNAME_CROWN_FOOT_WINDOWS_PX: readonly { x: number; y: number; w: number; h: number }[] = (() => {
  const left: { x: number; y: number; w: number; h: number }[] = [];
  for (let y0 = NICKNAME_CROWN_CUT_PX; y0 < 260; y0 += 4) {
    const right = 2 * Math.ceil((plateCurveXAt(y0 + 4) - (RIM_STROKE_HALF_PX - 1)) / 2);
    if (y0 === NICKNAME_CROWN_CUT_PX) {
      left.push({ x: 90, y: y0, w: right - 90, h: 1 }, { x: 80, y: y0 + 1, w: right - 80, h: 3 });
    } else {
      left.push({ x: 80, y: y0, w: right - 80, h: 4 });
    }
  }
  return [...left, ...left.map((box) => ({ ...box, x: 1500 - box.x - box.w }))];
})();

/** …as card rects (the renderers' windows). */
export const NICKNAME_CROWN_FOOT_WINDOWS = NICKNAME_CROWN_FOOT_WINDOWS_PX.map((box) => rectOf(box));

/** The whole card, a frame master's own box (a window's image). */
export const FULL_CARD_RECT = { leftPct: 0, topPct: 0, widthPct: 100, heightPct: 100 } as const;

const floatingArtCache = new Map<string, string>();

/** The BORDERLESS plate (TODO 6.3a) as an inline SVG `data:` URL over the
 *  slot's plate rect — 6.3's shape, hung from the floating pill's bottom
 *  rim: the wash (α 0.67, below the pill's keyline, y ≥ 237), the black
 *  keylines (y ≥ 233: never over the pill's rim, rows 222–232), the rim in
 *  the pill's colours (y ≥ 222: it joins the pill's). On a CROWNED master
 *  (`-legendary`, drawn cut at NICKNAME_CROWN_CUT_PX) the rim is the
 *  crown's colour and a keyline closes the cut crown band inside the plate
 *  (rows 233–237); the crown's two feet the cut took are the master's own
 *  pixels (NICKNAME_CROWN_FOOT_WINDOWS, drawn by the renderers right after
 *  the frame), never drawn here. A walker's pill (TODO 6.3c,
 *  WALKER_NICKNAME_PILL) moves the clips onto its own rows; the drawing is
 *  in 6.3a's rows and its rect rises instead. */
export function floatingNicknamePlateArt(
  masterKey: string,
  slot: Pick<NicknameSlot, "keyMap"> & { floating?: FloatingNicknameSlot },
): string {
  const [left, right] = floatingNicknameRimOf(masterKey, slot.keyMap);
  const crowned = isCrownedMasterKey(masterKey);
  const [rampFrom, rampTo] = slot.floating?.ramp ?? [600, 900];
  const pill = floatingNicknamePillOf(slot);
  // The pill's rows in the drawing's own (6.3a's) rows.
  const rimFrom = pill.rimFrom + pill.rise;
  const keylineRow = pill.keylineFrom + pill.rise;
  const washFrom = pill.washFrom + pill.rise;
  const id = `${rgb(left)}|${rgb(right)}|${crowned ? "crown" : "pill"}|${rampFrom}-${rampTo}|${rimFrom}-${keylineRow}-${washFrom}`;
  let url = floatingArtCache.get(id);
  if (url) return url;
  const { x, y, w, h } = FLOATING_NICKNAME_PLATE_BOX;
  const same = left.every((v, i) => v === right[i]);
  const rim = same ? rgb(left) : "url(#rim)";
  const keylineFrom = crowned ? washFrom : keylineRow;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">` +
    `<defs>` +
    `<clipPath id="wash"><rect x="${x}" y="${washFrom}" width="${w}" height="${y + h - washFrom}"/></clipPath>` +
    `<clipPath id="keyline"><rect x="${x}" y="${keylineFrom}" width="${w}" height="${y + h - keylineFrom}"/></clipPath>` +
    `<clipPath id="pinline"><rect x="${x}" y="${rimFrom}" width="${w}" height="${y + h - rimFrom}"/></clipPath>` +
    (crowned ? `<clipPath id="inside"><path d="${PLATE_PATH} Z"/></clipPath>` : "") +
    (same
      ? ""
      : `<linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="${rampFrom}" y1="0" x2="${rampTo}" y2="0"><stop offset="0" stop-color="${rgb(left)}"/><stop offset="1" stop-color="${rgb(right)}"/></linearGradient>`) +
    `</defs>` +
    `<path d="${PLATE_PATH} Z" fill="rgb(16,16,22)" fill-opacity="0.67" clip-path="url(#wash)"/>` +
    `<path d="${PLATE_PATH}" fill="none" stroke="rgb(0,0,0)" stroke-width="16" stroke-linejoin="round" clip-path="url(#keyline)"/>` +
    (crowned ? `<rect x="${x}" y="${keylineRow}" width="${w}" height="${washFrom - keylineRow}" fill="rgb(0,0,0)" clip-path="url(#inside)"/>` : "") +
    `<path d="${PLATE_PATH}" fill="none" stroke="${rim}" stroke-width="10" stroke-linejoin="round" clip-path="url(#pinline)"/>` +
    `</svg>`;
  url = svgUrl(svg);
  floatingArtCache.set(id, url);
  return url;
}

/** The name line fitted to the plate (or to an on-art line's box, TODO
 *  4.36b): the text both renderers draw (cut with one "…" only past the
 *  floor) and its size as a fraction of the card's width (an even HD px:
 *  whole at the 750 px target). */
export function fitNicknameLine(
  name: string,
  segments?: readonly MarkupSegment[] | null,
  line: { room: number; px: number; floorPx: number } = { room: NICKNAME_LINE_BOX.w, px: NICKNAME_LINE_PX, floorPx: NICKNAME_LINE_FLOOR_PX },
): { text: string; sizePct: number } {
  const room = line.room;
  // A styled name's spans (cards.title_markup) set ROMAN here — the plate's
  // name is italic — measured in the roman face (lib/cards/styled-line.ts).
  const measure = withMarkupMeasure((s: string) => displayTextWidthEm(s, { face: "bodyItalic" }), segments, NICKNAME_LINE_MARKUP);
  const em = measure(name);
  let px = line.px;
  while (px > line.floorPx && em * px > room) px -= 2;
  const text = em * px > room ? truncateDisplayLine(name, room / px, measure) : name;
  return { text, sizePct: px / HD_WIDTH };
}

/** The plate's name line as the styled runs read it: MPlantin, italic. */
const NICKNAME_LINE_MARKUP = { face: TYPE_FACES.body, italic: true } as const;

/** What a face draws for its nickname — null when it draws none (the
 *  frame declares no plate, the nickname is blank, or there is no
 *  nickname: every card before 0141). `titleText` replaces the name in the
 *  title bar; the plate is drawn with the frame; `line` is the card's own
 *  name on it. */
export type NicknameDrawing = {
  titleText: string;
  /** The plate the line sits on — null for an on-art line (TODO 4.36b). */
  plate: { href: string; rect: typeof NICKNAME_PLATE_RECT } | null;
  /** The name line; `align` / `outline` only on an on-art line (TODO 4.36b:
   *  left, in the frame's stroke) — the plate's is centred, unstroked. */
  line: { text: string; sizePct: number; rect: typeof NICKNAME_LINE_RECT; align?: "start"; outline?: TextOutline };
  /** The windows onto the card's own (crowned) master the renderers draw
   *  right after the frame (TODO 6.3a): the crown's two feet, which the
   *  crowned master's cut under the plate would take
   *  (NICKNAME_CROWN_FOOT_WINDOWS). Empty on every other card. */
  crownFeet: readonly (typeof NICKNAME_CROWN_FOOT_WINDOWS)[number][];
};

/** The name line as a text slot both renderers' bands draw: MPlantin
 *  italic, white, centred in its box, at the fitted size — an on-art line
 *  (TODO 4.36b) set LEFT in its box, in the frame's stroke (the bands'
 *  outline layer / stroke copies, lib/cards/text-outline.ts). */
export function nicknameLineSlot(drawing: NicknameDrawing): TextSlot {
  return {
    rect: drawing.line.rect,
    sizePct: drawing.line.sizePct,
    colorHex: NICKNAME_LINE_INK,
    align: drawing.line.align ?? "center",
    font: "body",
    italic: true,
    weight: 400,
    ...(drawing.line.outline ? { outline: drawing.line.outline } : {}),
  };
}

/** What both renderers draw for a card's nickname, from its frame's slot:
 *  6.3's plate on the bordered frames, the borderless plate (TODO 6.3a)
 *  where the card's switch is on (`frameStyle.nicknamePlate === true`) —
 *  null otherwise, so a card without one (or a stored borderless card that
 *  never switched it on) draws exactly as before. */
export function resolveNickname(
  layout: { nickname?: NicknameSlot },
  nickname: string | null | undefined,
  title: string,
  masterKey: string,
  frameStyle?: NicknamePlateStyle | null,
  /** The name's markup (its `*…*` spans, lib/cards/styled-line.ts
   *  bandSegments): the plate's line is fitted with it. */
  titleSegments?: readonly MarkupSegment[] | null,
): NicknameDrawing | null {
  const shown = cardNickname(nickname);
  const slot = layout.nickname;
  if (!slot || !shown) return null;
  if (slot.onArt) {
    // The on-art line (TODO 4.36b): no plate, the name LEFT in its box.
    const art = slot.onArt;
    return {
      titleText: shown,
      plate: null,
      line: {
        ...fitNicknameLine(title, titleSegments, { room: art.box.w, px: art.px, floorPx: art.floorPx }),
        rect: rectOf(art.box),
        align: "start",
        outline: art.outline,
      },
      crownFeet: [],
    };
  }
  if (slot.floating && !nicknamePlateOn(frameStyle)) return null;
  const line = fitNicknameLine(title, titleSegments);
  const rects = slot.floating ? floatingNicknameRectsOf(slot) : { plate: NICKNAME_PLATE_RECT, line: NICKNAME_LINE_RECT };
  return {
    titleText: shown,
    plate: slot.floating
      ? { href: floatingNicknamePlateArt(masterKey, slot), rect: rects.plate }
      : { href: nicknamePlateArt(masterKey, slot.keyMap), rect: rects.plate },
    line: { ...line, rect: rects.line },
    crownFeet: slot.floating && isCrownedMasterKey(masterKey) ? NICKNAME_CROWN_FOOT_WINDOWS : [],
  };
}
