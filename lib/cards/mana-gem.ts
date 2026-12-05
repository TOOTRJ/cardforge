// ---------------------------------------------------------------------------
// One mana pip of a CARD, as data — the ONE description both renderers draw:
//
//   - the bake's ManaGem (lib/render/card-image.tsx, Satori): the stored PNG;
//   - the preview's CardPip (components/cards/mana-cost-glyphs.tsx): the same
//     numbers in em of the disc, so the live card is the stored one.
//
// The BAKE is the truth here (every stored card was drawn by it): a change
// to a number below changes stored bakes and is a layout bump. Layout v49
// set five symbols on the prints' own drawings (the constants below).
//
// mana-font's own `.ms-cost` look (the pickers, deck lists, articles) is NOT
// this: it has its own untap disc, Phyrexian scale and snow glyphs, sets a
// split disc's halves by its own offsets in its own lighter colours, draws a
// disc behind the energy symbol and inks everything #111. A card's pip
// therefore takes no `.ms-cost` class at all.
//
// Client-safe; imports only the symbol style, the snow flake's path and the
// rules tokenizer's suffix helpers.
// ---------------------------------------------------------------------------

import { hybridHalves, inlineManaTintKey } from "@/lib/cards/rules-text";
import { SNOW_FLAKE_BOX, SNOW_FLAKE_PATH } from "@/lib/cards/snow-flake-path";
import { manaGlyphPx, styledSuffix, symbolImagePath, type SymbolStyleSpec } from "@/lib/cards/symbol-style";
import { isCustomSymbolSuffix } from "@/lib/symbols/symbol-token";

/** The disc's colour per tint key — mana-font's `.ms-cost` backgrounds. */
export const MANA_GEM_BG: Readonly<Record<string, string>> = {
  w: "#f0f2c0",
  u: "#b5cde3",
  b: "#aca29a",
  r: "#db8664",
  g: "#93b483",
  c: "#beb9b2",
};

/** The symbol's ink on every disc. */
export const MANA_SYMBOL_INK = "#150d08";

// ---------------------------------------------------------------------------
// Five symbols as the PRINTS draw them (layout v49, owner round 43,
// 2026-10-08) — measured on Scryfall PNGs, 2006 → 2025, scaled to the HD
// bake; the numbers are data here and docs/FRAMES.md "Symbols as printed"
// holds the measurements. ONE look on every symbol style: each symbol was
// first printed on the 2003 frame or the M15 one, in the same drawing since
// (untap: Shadowmoor 2008; Phyrexian: New Phyrexia 2011; snow: Coldsnap
// 2006; energy: Kaladesh 2016; two-colour Phyrexian: Kamigawa: Neon Dynasty
// 2022), and the 1997 and 1993 frames never printed one — a card on those
// takes the nearest printed look, the same one (the "original" style's
// five colour IMAGES are its own; these five symbols are the font's there
// too).
// ---------------------------------------------------------------------------

/** {Q}: a near-black disc and a white arrow 0.63 of the disc tall (9 prints,
 *  SHM 2008 → MB2 2024: disc #202123, arrow #fefdfe, 0.639 ± 0.008 tall,
 *  0.622 ± 0.011 wide; flat in the rules text). mana-font's arrow is 0.704 em
 *  tall, so its font size is `glyphOfDisc` of the disc. */
export const UNTAP_GEM = { bg: "#211f23", ink: "#ffffff", glyphOfDisc: 0.9 } as const;

/** A Phyrexian symbol is 0.904 ± 0.009 (cost, n = 11) / 0.913 ± 0.018 (rules
 *  text, n = 8) of ITS disc tall on the prints, NPH 2011 → EOC 2025;
 *  mana-font's is 1 em tall. */
export const PHYREXIAN_GLYPH_OF_DISC = 0.91;

/** {S}: the disc of a generic pip and a WHITE flake 0.92 of the disc across
 *  with a dark outline 0.056 of the flake wide (6 rules-text flakes and 2
 *  cost flakes on 7 prints, CSP 2006 → J22 2022, the same drawing
 *  throughout). mana-font's `s` is that flake as an outline 0.085 wide with
 *  no fill, so a card draws the prints' from the font's WHITE parts instead
 *  (lib/cards/snow-flake-path.ts): the parts stroked `outlineOfDisc` of the
 *  disc in the ink, then filled — and grown `fillOfDisc` — in white on top:
 *  a thin dark line round and between white petals. `flakeOfDisc` is the
 *  drawing's square, outline included. */
export const SNOW_GEM = { flakeOfDisc: 0.94, fill: "#ffffff", outlineOfDisc: 0.062, fillOfDisc: 0.012 } as const;

/** {E}: the bare symbol — no disc, no shadow — 0.895 ± 0.012 of a text
 *  pip's disc tall and 0.883 ± 0.016 wide, advancing like a pip (18 symbols
 *  on 9 prints, KLD 2016 → DRC 2025). mana-font's is 0.863 em tall. */
export const ENERGY_GEM = { glyphOfDisc: 1.04 } as const;

/** A two-colour Phyrexian disc ({G/U/P}): each half's symbol 0.453 ± 0.051
 *  of the disc tall, centred 0.169 ± 0.029 of the diameter up-left /
 *  down-right of the disc's centre (5 discs: NEO, DMU, ONE). Its em box's
 *  corner, as SPLIT_GEM. */
export const PHYREXIAN_SPLIT_GEM = {
  halfOfDisc: 0.45,
  top: { top: 0.096, left: 0.105 },
  bottom: { top: 0.436, left: 0.445 },
} as const;

/** A one-colour Phyrexian suffix the font has a symbol for ("wp"; never
 *  "cp", which no card draws). */
const isPhyrexian = (suffix: string) => /^[wubrg]p$/.test(suffix);
/** A two-colour Phyrexian suffix ("gup"). */
const isSplitPhyrexian = (suffix: string) => /^[wubrg]{2}p$/.test(suffix) && suffix[0] !== suffix[1];

/** The style's large-pip factor: a cost's (a SymbolStyleSpec), a rules
 *  text's (inlineSymbolStyle's spec, or the layout's RulesMetrics, which
 *  carries the same number). */
export type LargePipScale = Pick<SymbolStyleSpec, "largePipScale">;

/** True for a LARGE pip (layout v53, TODO 3.21, owner round 49): every
 *  split disc — a hybrid ({W/U}, {C/W}), a twobrid ({2/W}), a two-colour
 *  Phyrexian symbol ({G/U/P}) — and the Phyrexian symbol ({W/P}). The prints
 *  set them all on ONE disc, about 85 HD px in a cost on the 2003 and the M15
 *  frame alike (hybrid 84.9 ± 1.3 / 85.1 ± 1.2 on 93 prints, twobrid 85.0 /
 *  85.1 on 26, Phyrexian 84.8 / 84.6 on 21, two-colour Phyrexian 84.7 on 5;
 *  2005 → 2026) and 1.28 of the plain pip beside them in rules text (9
 *  cards). Up to v52 only the Phyrexian symbols were. */
export function isLargePip(symbol: string): boolean {
  const suffix = symbol.toLowerCase();
  return isPhyrexian(suffix) || hybridHalves(suffix) != null;
}

/** How much larger than a plain pip's disc `symbol` is drawn where
 *  `symbols` is the style of the place it is set in — the frame's style for
 *  a COST, its inlineSymbolStyle for RULES text: the style's
 *  `largePipScale` for a large pip (isLargePip), 1 for every other. THE one
 *  answer: the rules layout (pipWidthPx / pipTopOf), the cost row beside the
 *  name (costRowTerms), a detached cost's width (manaCostWidthPct) and both
 *  renderers (manaGemSpec's `discPx`) read it; a new measure of a pip reads
 *  it too. */
export function pipScale(symbol: string, symbols: LargePipScale): number {
  return isLargePip(symbol) ? symbols.largePipScale : 1;
}

/** `symbol`'s drawn diameter in whole px where a plain pip's is `pipPx`. */
export function pipDiscPx(symbol: string, pipPx: number, symbols: LargePipScale): number {
  return Math.round(pipPx * pipScale(symbol, symbols));
}

/** How many whole px ABOVE a plain pip's top `symbol`'s disc starts in a
 *  line of rules text: a larger disc keeps the plain pip's centre (the
 *  odd px below), as the prints do (+0.1 ± 0.5 px in a cost, −1.1 ± 1.7 in
 *  text). 0 for a plain pip. */
export function pipRisePx(symbol: string, pipPx: number, symbols: LargePipScale): number {
  return Math.floor((pipDiscPx(symbol, pipPx, symbols) - pipPx) / 2);
}

/** A split (hybrid / twobrid) disc: a 135° two-colour fill, each half's
 *  symbol at `halfOfDisc` of the diameter, its em box's corner at these
 *  fractions of the diameter from the disc's top-left. */
export const SPLIT_GEM = {
  angleDeg: 135,
  halfOfDisc: 0.42,
  top: { top: 0.07, left: 0.1 },
  bottom: { top: 0.5, left: 0.52 },
} as const;

export type ManaGemHalf = {
  /** The half's own mana-font suffix ("w", "2"). */
  suffix: string;
  bg: string;
  /** Its em box's corner in the disc, whole px. */
  topPx: number;
  leftPx: number;
};

/** The snow flake as both renderers draw it: ONE inline SVG `sizePx`
 *  square, centred on the disc — `d` drawn twice, first filled and stroked
 *  `outlineWidth` in the pip's ink, then filled and stroked `fillWidth` in
 *  `fill` on top (mitre joins, limit SNOW_FLAKE_MITRE). Widths are in the
 *  viewBox's units. */
export type SnowFlakeSpec = {
  sizePx: number;
  viewBox: string;
  d: string;
  outlineWidth: number;
  fillWidth: number;
  fill: string;
};

/** The mitre limit of the flake's strokes: its petals' sharp tips are cut
 *  square past it, as the prints' are. */
export const SNOW_FLAKE_MITRE = 2.5;

/** A socketed pip's ring (SymbolStyleSpec.costRing, TODO 4.15: the
 *  futureshifted cost). The pip's BOX is the ring's outer diameter; the
 *  spec's own `discPx` is then the face inside it, centred. */
export type ManaGemRing = {
  /** The pip's box — the ring's outer diameter — whole px. */
  outerPx: number;
  /** The ring (and, for a face it paints, the face) as ONE inline SVG data
   *  URL: the same string in both renderers. */
  href: string;
};

export type ManaGemSpec = (
  | {
      /** A PLACEHOLDER (layout v76): the card owner's own symbol (`{*CODE}`,
       *  suffix `*code`) with no picture in their map — a plain colourless
       *  disc with nothing on it, at a plain pip's size and with its shadow.
       *  The picture itself, when there is one, is the owner's override
       *  (lib/pips/override.ts), drawn before this is asked. */
      kind: "blank";
      suffix: string;
      /** The pip's diameter, whole px: always a plain pip's. */
      discPx: number;
      bg: string;
    }
  | {
      /** A whole pip as ONE image — the disc and its drawing (a style's
       *  `symbolImages`: the 1993 frame's five colour symbols, TODO 4.10c).
       *  Drawn in the disc's box, round, like an owner's custom pip. */
      kind: "image";
      suffix: string;
      /** The pip's diameter, whole px: always a plain pip's. */
      discPx: number;
      /** The image's public path (the frames bucket resolves it: the bake
       *  through getFrameAssetDataUrl after frameAssetPathsFor warmed it,
       *  the preview through frameUrl). */
      path: string;
    }
  | {
      kind: "solid";
      /** The mana-font suffix drawn — the style's own {T} already applied. */
      suffix: string;
      /** The disc's drawn diameter, whole px: the plain pip's, or a
       *  Phyrexian symbol's larger one (pipDiscPx). */
      discPx: number;
      /** The disc's fill; null = no disc and NO shadow, the symbol alone
       *  ({E}) in a pip's box. */
      bg: string | null;
      /** Drawn INSTEAD of the font's symbol when present ({S}). */
      flake?: SnowFlakeSpec;
      ink: string;
      /** The symbol's font size, whole px. */
      glyphPx: number;
    }
  | {
      kind: "split";
      suffix: string;
      /** The disc's drawn diameter, whole px (pipDiscPx). */
      discPx: number;
      ink: string;
      /** The disc's fill (a CSS gradient both renderers take as written). */
      background: string;
      /** Each half symbol's font size, whole px. */
      halfPx: number;
      top: ManaGemHalf;
      bottom: ManaGemHalf;
    }
) & {
  /** Set on a COST pip of a style with a `costRing` (the futureshifted
   *  frame): the socket drawn round the pip, which is drawn at `discPx`
   *  inside it. */
  ring?: ManaGemRing;
};

// ---------------------------------------------------------------------------
// The futureshifted cost pip (TODO 4.15; SymbolStyleSpec.costRing): a pip in
// a socket — a bevelled ring round a face. Read off the Future Sight 2007
// prints (FUT #31 {2}{W}{W}, #52 {X}{U}{U}, #91 {6}{B}{B}, #122 {4}{R}, #153
// {1}{G}, #167 {2}; design-backup/future-sight/research): about 105 HD px
// across, the face 0.76 of it; a one-colour pip's face a darker shade of its
// colour, lighter up-left, under a light glyph of the same hue; a generic
// pip's face silver under a black numeral; the ring bevelled light up-left
// and dark down-right in the pip's colour — a generic, colourless, hybrid or
// other pip's ring in the FRAME's colour (#52's {X} blue, #122's {4} red).
// ---------------------------------------------------------------------------

/** A tone pair: the colour up-left, the colour down-right. */
type ToneStops = readonly [string, string];

export const FUTURE_PIP = {
  /** The faces a ring paints, per kind of symbol, with the glyph's ink. */
  faces: {
    w: { face: ["#e2dfd2", "#a6a291"], glyph: "#f8f6ee" },
    u: { face: ["#7fa4d0", "#365b8f"], glyph: "#dde9f6" },
    b: { face: ["#4c4c4e", "#18181a"], glyph: "#d2cfce" },
    r: { face: ["#e69670", "#ab482c"], glyph: "#fbe1d3" },
    g: { face: ["#80a985", "#325c3a"], glyph: "#e1efdc" },
    generic: { face: ["#d6d9de", "#8b919a"], glyph: "#141414" },
  } satisfies Record<string, { face: ToneStops; glyph: string }>,
  /** The ring's bevel per colour key (a one-colour pip's own; any other
   *  pip's the frame's: `c` the artifact frame's grey, `m` the gold). */
  rings: {
    w: ["#f5f2e7", "#8c8877"],
    u: ["#abc8ea", "#284a7a"],
    b: ["#a2a2a4", "#1e1e20"],
    r: ["#f6bb9d", "#83301b"],
    g: ["#b4d6b2", "#22472a"],
    c: ["#eeeeee", "#727477"],
    m: ["#f4e4a9", "#8c6a20"],
  } satisfies Record<string, ToneStops>,
  /** The thin dark line round the ring, and the one between ring and face. */
  outline: "#1c1b19",
  innerLine: "#2a2824",
} as const;

/** The generic face's symbols: numbers, the variables and {C}. */
const isGenericFace = (suffix: string) => /^\d+$/.test(suffix) || ["x", "y", "z", "c"].includes(suffix);

/** The socket as ONE SVG (viewBox 0 0 100 100; the face, when `face` is
 *  given, painted in it — else left to the pip drawn on top). Its text is
 *  fixed for the inputs, so both renderers draw the same picture. */
export function futureRingHref(ring: ToneStops, face: ToneStops | null): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<defs><linearGradient id="r" x1="0.15" y1="0.1" x2="0.85" y2="0.9">` +
    `<stop offset="0" stop-color="${ring[0]}"/><stop offset="1" stop-color="${ring[1]}"/></linearGradient>` +
    (face
      ? `<radialGradient id="f" cx="0.4" cy="0.36" r="0.72"><stop offset="0" stop-color="${face[0]}"/><stop offset="1" stop-color="${face[1]}"/></radialGradient>`
      : "") +
    `</defs>` +
    `<circle cx="50" cy="50" r="50" fill="${FUTURE_PIP.outline}"/>` +
    `<circle cx="50" cy="50" r="47.6" fill="url(#r)"/>` +
    `<circle cx="50" cy="50" r="39.4" fill="${FUTURE_PIP.innerLine}"/>` +
    (face ? `<circle cx="50" cy="50" r="38" fill="url(#f)"/>` : "") +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** The flake for a disc `discPx` wide: the path's box plus its outline
 *  spans a square SNOW_GEM.flakeOfDisc of the disc, centred in it. */
function snowFlakeSpec(discPx: number): SnowFlakeSpec {
  const [x0, y0, x1, y1] = SNOW_FLAKE_BOX;
  const sizePx = Math.round(discPx * SNOW_GEM.flakeOfDisc);
  const outlinePx = discPx * SNOW_GEM.outlineOfDisc;
  // px per path unit.
  const unit = (sizePx - 2 * outlinePx) / Math.max(x1 - x0, y1 - y0);
  const side = sizePx / unit;
  const n = (v: number) => Number(v.toFixed(3));
  return {
    sizePx,
    viewBox: `${n((x0 + x1) / 2 - side / 2)} ${n((y0 + y1) / 2 - side / 2)} ${n(side)} ${n(side)}`,
    d: SNOW_FLAKE_PATH,
    outlineWidth: n((2 * outlinePx) / unit),
    fillWidth: n((2 * discPx * SNOW_GEM.fillOfDisc) / unit),
    fill: SNOW_GEM.fill,
  };
}

/** The pip `symbol` (a mana-font suffix, before the style's own {T}) where a
 *  PLAIN pip's disc is `pipPx` wide, in `symbols`' style. Geometry is in the
 *  whole px the bake draws; `discPx` is the disc it draws them on (larger
 *  than `pipPx` for a Phyrexian symbol). Whether the font HAS the symbol is
 *  the caller's to ask (the bake: its codepoint map; the preview:
 *  hasManaGlyph) — a solid pip without one is not drawn at all, a split disc
 *  always is. */
export function manaGemSpec(symbol: string, pipPx: number, symbols: SymbolStyleSpec, ringKey?: string | null): ManaGemSpec {
  const ring = symbols.costRing;
  if (!ring) return plainManaGemSpec(symbol, pipPx, symbols);
  // A socketed cost pip (the futureshifted frame): the box is the ring's,
  // the pip inside it at the face's size.
  const outerPx = pipDiscPx(styledSuffix(symbols, symbol), pipPx, symbols);
  const facePx = Math.round(outerPx * ring.faceOfDisc);
  const inner = plainManaGemSpec(symbol, facePx, symbols);
  const suffix = inner.suffix;
  const own = ["w", "u", "b", "r", "g"].includes(suffix) ? suffix : null;
  const rings = FUTURE_PIP.rings as Record<string, ToneStops>;
  const ringTone = rings[own ?? ringKey ?? "c"] ?? rings.c;
  const faceTone = inner.kind === "solid" && !inner.flake && suffix !== "untap" && suffix !== "e" && !/p$/.test(suffix)
    ? own
      ? FUTURE_PIP.faces[own as "w"]
      : isGenericFace(suffix)
        ? FUTURE_PIP.faces.generic
        : null
    : null;
  const href = futureRingHref(ringTone, faceTone ? faceTone.face : null);
  if (faceTone && inner.kind === "solid") {
    return { ...inner, bg: "transparent", ink: faceTone.glyph, glyphPx: Math.round(facePx * ring.glyphOfFace), ring: { outerPx, href } };
  }
  return { ...inner, ring: { outerPx, href } };
}

/**
 * The socket round an owner's own PICTURE on a socketed cost (TODO 4.15:
 * a W/U/B/R/G/C picture override, a `{*CODE}` with a picture): the ring
 * alone — the picture is the face — and the face's size, the picture drawn
 * there in the middle of the ring. The ring is the pip's own colour for a
 * one-colour symbol, else the frame's (`ringKey`), as manaGemSpec rings a
 * glyph pip. Null on a style with no `costRing`: the picture is the plain
 * pip there.
 */
export function pictureSocket(
  suffix: string | null,
  pipPx: number,
  symbols: SymbolStyleSpec,
  ringKey?: string | null,
): { ring: ManaGemRing; facePx: number } | null {
  const ring = symbols.costRing;
  if (!ring) return null;
  const outerPx = suffix ? pipDiscPx(styledSuffix(symbols, suffix), pipPx, symbols) : pipPx;
  const own = suffix && ["w", "u", "b", "r", "g"].includes(suffix) ? suffix : null;
  const rings = FUTURE_PIP.rings as Record<string, ToneStops>;
  const tone = rings[own ?? ringKey ?? "c"] ?? rings.c;
  return { ring: { outerPx, href: futureRingHref(tone, null) }, facePx: Math.round(outerPx * ring.faceOfDisc) };
}

function plainManaGemSpec(symbol: string, pipPx: number, symbols: SymbolStyleSpec): ManaGemSpec {
  const suffix = styledSuffix(symbols, symbol);
  // An owner's own symbol with no picture: the placeholder disc.
  if (isCustomSymbolSuffix(suffix)) return { kind: "blank", suffix, discPx: pipPx, bg: MANA_GEM_BG.c };
  // A style's own image for the symbol (the 1993 frame's five colours): a
  // whole pip, always a plain pip's disc.
  const imagePath = symbolImagePath(symbols, suffix);
  if (imagePath) return { kind: "image", suffix, discPx: pipPx, path: imagePath };
  const discPx = pipDiscPx(suffix, pipPx, symbols);
  const halves = hybridHalves(suffix);
  if (halves) {
    // A two-colour Phyrexian disc: the Phyrexian symbol in each half.
    const phyrexian = isSplitPhyrexian(suffix);
    const geo = phyrexian ? PHYREXIAN_SPLIT_GEM : SPLIT_GEM;
    const topBg = MANA_GEM_BG[halves.top] ?? MANA_GEM_BG.c;
    const bottomBg = MANA_GEM_BG[halves.bottom] ?? MANA_GEM_BG.c;
    return {
      kind: "split",
      suffix,
      discPx,
      ink: MANA_SYMBOL_INK,
      background: `linear-gradient(${SPLIT_GEM.angleDeg}deg, ${topBg} 50%, ${bottomBg} 50%)`,
      halfPx: Math.round(discPx * geo.halfOfDisc),
      top: {
        suffix: phyrexian ? "p" : halves.top,
        bg: topBg,
        topPx: Math.round(discPx * geo.top.top),
        leftPx: Math.round(discPx * geo.top.left),
      },
      bottom: {
        suffix: phyrexian ? "p" : halves.bottom,
        bg: bottomBg,
        topPx: Math.round(discPx * geo.bottom.top),
        leftPx: Math.round(discPx * geo.bottom.left),
      },
    };
  }
  const bg = MANA_GEM_BG[inlineManaTintKey(suffix)] ?? MANA_GEM_BG.c;
  const solid = { kind: "solid", suffix, discPx, bg, ink: MANA_SYMBOL_INK, glyphPx: manaGlyphPx(discPx) } as const;
  if (suffix === "untap") {
    return { ...solid, bg: UNTAP_GEM.bg, ink: UNTAP_GEM.ink, glyphPx: Math.round(discPx * UNTAP_GEM.glyphOfDisc) };
  }
  if (suffix === "s") return { ...solid, flake: snowFlakeSpec(discPx) };
  if (suffix === "e") return { ...solid, bg: null, glyphPx: Math.round(discPx * ENERGY_GEM.glyphOfDisc) };
  if (isPhyrexian(suffix)) return { ...solid, glyphPx: Math.round(discPx * PHYREXIAN_GLYPH_OF_DISC) };
  return solid;
}

// ---------------------------------------------------------------------------
// Which suffixes mana-font has a glyph for — the browser's copy of the
// bake's codepoint map (lib/render/card-fonts.ts parses mana.css on the
// server; that file is server-only). The bake draws NOTHING for a suffix
// without one — no disc, no room — so the preview must know too, or it
// leaves an empty disc where the stored card has none ({C/P}, {3/W},
// {21}…).
//
// Only what a card's text can reach: tokenSuffix
// (components/cards/mana-cost-glyphs.tsx) yields digits, one to three
// characters, "tap" / "untap", and a style swaps "tap" for its own.
// tests/unit/cards/mana-gem.test.ts holds this list to the installed
// mana.css (every reachable suffix with a codepoint, no other).
// ---------------------------------------------------------------------------

// Generic numbers are built, never written out (a written-out numeric mana
// class would be read by Tailwind as a margin utility:
// tests/unit/content/mana-class-collision.test.ts).
const GENERIC_NUMBERS = [...Array.from({ length: 21 }, (_, n) => String(n)), String(100), String(1_000_000)];

const MANA_GLYPH_SUFFIXES: ReadonlySet<string> = new Set([
  ...GENERIC_NUMBERS,
  // colours, colourless, variables, snow, energy and the other one-letter symbols
  ..."w u b r g c x y z s e d h l p".split(" "),
  // hybrid, twobrid, colourless-hybrid and Phyrexian classes
  ..."wu wb ub ur br bg rw rg gw gu".split(" "),
  ...["w", "u", "b", "r", "g"].flatMap((c) => [`2${c}`, `c${c}`, `${c}p`]),
  // two-colour Phyrexian (a card draws its own split disc for any pair)
  ..."wup wbp ubp urp brp bgp rwp rgp gwp gup".split(" "),
  "tk",
  // tap and untap, every era's
  ..."tap untap tap-alt tap-3ed tap-4ed".split(" "),
]);

/** True when mana-font has a glyph for `suffix` (a class suffix, lower case,
 *  the style's {T} already applied) — the bake's getManaCodepoint ≠ null. */
export function hasManaGlyph(suffix: string): boolean {
  return MANA_GLYPH_SUFFIXES.has(suffix.toLowerCase());
}

/** The reachable suffixes with a glyph (tests). */
export function manaGlyphSuffixes(): string[] {
  return [...MANA_GLYPH_SUFFIXES];
}

/** True when a card draws anything for `symbol` in `symbols`' style: a split
 *  disc always, an owner's own symbol always (its picture, else the
 *  placeholder — layout v76), a one-colour pip only with a glyph. */
export function drawsManaGem(symbol: string, symbols: SymbolStyleSpec): boolean {
  const suffix = styledSuffix(symbols, symbol);
  return (
    isCustomSymbolSuffix(suffix) ||
    symbolImagePath(symbols, suffix) != null ||
    hybridHalves(suffix) != null ||
    hasManaGlyph(suffix)
  );
}

/** The symbol images a card's text asks `symbols` for — the public paths of
 *  every pip in `texts` (mana costs and rules text, braces or not) the
 *  style draws as an image. The bake warms exactly these
 *  (lib/render/card-image.tsx frameAssetPathsFor): an image it reads
 *  synchronously and has not warmed draws as a transparent pixel. */
export function symbolImagePathsIn(texts: readonly (string | null | undefined)[], symbols: SymbolStyleSpec): string[] {
  if (!symbols.symbolImages) return [];
  const found = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(/\{([^{}]+)\}/g)) {
      const path = symbolImagePath(symbols, match[1].trim());
      if (path) found.add(path);
    }
  }
  return [...found];
}
