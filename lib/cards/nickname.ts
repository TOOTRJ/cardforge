import { displayTextWidthEm, truncateDisplayLine } from "@/lib/cards/display-metrics";
import type { TextSlot } from "@/lib/cards/template-layout";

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
//     crowned master ABOVE y 237 and its plain master below
//     (NICKNAME_CROWN_CUT_PX — the frame-split machinery's horizontal seam,
//     components/cards/frame-layer.tsx nicknameCrownSplitFor), and the plate
//     redraws the crown's two feet the cut takes, in the crown's colour.
// The look is an ADDITION drawn only with the card's switch on
// (`frame_style.nicknamePlate === true`): a borderless card stored with a
// nickname before it keeps the look it has (its name in the pill, no
// plate) until its owner switches it on; a new card starts on.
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
};

/** The borderless plate (TODO 6.3a): `ramp` is the pair masters' rim ramp
 *  (HD px; absent = the spells' 600 → 900). */
export type FloatingNicknameSlot = { ramp?: readonly [number, number] };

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

/** Whether a frame OFFERS a nickname plate at all — the bordered frames'
 *  (6.3, always drawn) and the borderless ones (6.3a, drawn with the card's
 *  switch on). What an import's landing is judged by: a new card's switch
 *  starts on. */
export function frameOffersNickname(layout: { nickname?: NicknameSlot }): boolean {
  return Boolean(layout.nickname);
}

/** Whether a card on this frame PRINTS its nickname (the creator's note
 *  under the field, the card page's line, `~`): a frame that declares the
 *  plate — a borderless one (TODO 6.3a) only with the card's switch on. */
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

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The crown's LEFT foot the cut takes (TODO 6.3a): the crowned master's
 *  rows 236–257 left of the plate — its fill (the crown's colour, to the
 *  rim's centre line, which the rim then covers) and its outline (the
 *  master's black edge, x 85–93, and its bottom, rows 250–258). Mirrored
 *  about x 750 for the right foot. */
function crownFoot(mirror: boolean): { fill: string; outline: string } {
  const mx = (x: number) => r1(mirror ? 1500 - x : x);
  // The fill starts under the outline (x 89–91), so no art shows between.
  const fillPts: [number, number][] = [
    [89, 236],
    [91, 250],
  ];
  for (let y = 250; y >= 236; y -= 2) fillPts.push([plateCurveXAt(y), y]);
  const fill = `M${fillPts.map(([x, y]) => `${mx(x)} ${y}`).join(" L")} Z`;
  const outline = `M${mx(88.5)} 236 L${mx(90.5)} 250 L${mx(94)} 254 L${mx(plateCurveXAt(254))} 254`;
  return { fill, outline };
}

const floatingArtCache = new Map<string, string>();

/** The BORDERLESS plate (TODO 6.3a) as an inline SVG `data:` URL over
 *  FLOATING_NICKNAME_PLATE_RECT — 6.3's shape, hung from the floating
 *  pill's bottom rim: the wash (α 0.67, below the pill's keyline, y ≥ 237),
 *  the black keylines (y ≥ 233: never over the pill's rim, rows 222–232),
 *  the rim in the pill's colours (y ≥ 222: it joins the pill's). On a
 *  CROWNED master (`-legendary`, drawn cut at NICKNAME_CROWN_CUT_PX) the
 *  rim is the crown's colour, a keyline closes the cut crown band over the
 *  plate (rows 233–237), and the crown's two feet the cut took are drawn
 *  back in the crown's colour with the master's outline. */
export function floatingNicknamePlateArt(
  masterKey: string,
  slot: Pick<NicknameSlot, "keyMap"> & { floating?: FloatingNicknameSlot },
): string {
  const [left, right] = floatingNicknameRimOf(masterKey, slot.keyMap);
  const crowned = isCrownedMasterKey(masterKey);
  const [rampFrom, rampTo] = slot.floating?.ramp ?? [600, 900];
  const id = `${rgb(left)}|${rgb(right)}|${crowned ? "crown" : "pill"}|${rampFrom}-${rampTo}`;
  let url = floatingArtCache.get(id);
  if (url) return url;
  const { x, y, w, h } = FLOATING_NICKNAME_PLATE_BOX;
  const same = left.every((v, i) => v === right[i]);
  const rim = same ? rgb(left) : "url(#rim)";
  const keylineFrom = crowned ? 237 : 233;
  const feet = crowned ? [crownFoot(false), crownFoot(true)] : [];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">` +
    `<defs>` +
    `<clipPath id="wash"><rect x="${x}" y="237" width="${w}" height="${y + h - 237}"/></clipPath>` +
    `<clipPath id="keyline"><rect x="${x}" y="${keylineFrom}" width="${w}" height="${y + h - keylineFrom}"/></clipPath>` +
    `<clipPath id="pinline"><rect x="${x}" y="222" width="${w}" height="${y + h - 222}"/></clipPath>` +
    (crowned ? `<clipPath id="inside"><path d="${PLATE_PATH} Z"/></clipPath>` : "") +
    (same
      ? ""
      : `<linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="${rampFrom}" y1="0" x2="${rampTo}" y2="0"><stop offset="0" stop-color="${rgb(left)}"/><stop offset="1" stop-color="${rgb(right)}"/></linearGradient>`) +
    `</defs>` +
    `<path d="${PLATE_PATH} Z" fill="rgb(16,16,22)" fill-opacity="0.67" clip-path="url(#wash)"/>` +
    `<path d="${PLATE_PATH}" fill="none" stroke="rgb(0,0,0)" stroke-width="16" stroke-linejoin="round" clip-path="url(#keyline)"/>` +
    (crowned
      ? `<rect x="${x}" y="233" width="${w}" height="4" fill="rgb(0,0,0)" clip-path="url(#inside)"/>` +
        `<path d="${feet[0]!.fill}" fill="${rgb(left)}"/>` +
        `<path d="${feet[1]!.fill}" fill="${rgb(right)}"/>` +
        feet
          .map((foot) => `<path d="${foot.outline}" fill="none" stroke="rgb(0,0,0)" stroke-width="8" stroke-linejoin="round"/>`)
          .join("")
      : "") +
    `<path d="${PLATE_PATH}" fill="none" stroke="${rim}" stroke-width="10" stroke-linejoin="round" clip-path="url(#pinline)"/>` +
    `</svg>`;
  url = svgUrl(svg);
  floatingArtCache.set(id, url);
  return url;
}

/** The name line fitted to the plate: the text both renderers draw (cut
 *  with one "…" only past the floor) and its size as a fraction of the
 *  card's width (an even HD px: whole at the 750 px target). */
export function fitNicknameLine(name: string): { text: string; sizePct: number } {
  const room = NICKNAME_LINE_BOX.w;
  const em = displayTextWidthEm(name, { face: "bodyItalic" });
  let px = NICKNAME_LINE_PX;
  while (px > NICKNAME_LINE_FLOOR_PX && em * px > room) px -= 2;
  const text =
    em * px > room
      ? truncateDisplayLine(name, room / px, (s) => displayTextWidthEm(s, { face: "bodyItalic" }))
      : name;
  return { text, sizePct: px / HD_WIDTH };
}

/** What a face draws for its nickname — null when it draws none (the
 *  frame declares no plate, the nickname is blank, or there is no
 *  nickname: every card before 0141). `titleText` replaces the name in the
 *  title bar; the plate is drawn with the frame; `line` is the card's own
 *  name on it. */
export type NicknameDrawing = {
  titleText: string;
  plate: { href: string; rect: typeof NICKNAME_PLATE_RECT };
  line: { text: string; sizePct: number; rect: typeof NICKNAME_LINE_RECT };
};

/** The name line as a text slot both renderers' bands draw: MPlantin
 *  italic, white, centred in its box, at the fitted size. */
export function nicknameLineSlot(drawing: NicknameDrawing): TextSlot {
  return {
    rect: drawing.line.rect,
    sizePct: drawing.line.sizePct,
    colorHex: NICKNAME_LINE_INK,
    align: "center",
    font: "body",
    italic: true,
    weight: 400,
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
): NicknameDrawing | null {
  const shown = cardNickname(nickname);
  const slot = layout.nickname;
  if (!slot || !shown) return null;
  if (slot.floating && !nicknamePlateOn(frameStyle)) return null;
  const line = fitNicknameLine(title);
  return {
    titleText: shown,
    plate: slot.floating
      ? { href: floatingNicknamePlateArt(masterKey, slot), rect: FLOATING_NICKNAME_PLATE_RECT }
      : { href: nicknamePlateArt(masterKey, slot.keyMap), rect: NICKNAME_PLATE_RECT },
    line: { ...line, rect: NICKNAME_LINE_RECT },
  };
}
