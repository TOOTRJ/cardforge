// ---------------------------------------------------------------------------
// The List's stamp (TODO 4.76; research 2026-12-06,
// design-backup/list-stamp/) — the small white planeswalker symbol The List
// (Scryfall `set:plst`, 5,742 printings) prints in the bottom-left corner of
// its reprints, as a card's own switch: FrameStyle.listStamp (`true` or
// absent). An ADDITION under the owner rule (docs/FRAMES.md "Printed pieces a
// card switches on"): opt-in per card, no layout bump, no sweep, no badge; a
// NEW card starts OFF (a reprint marker is a printing's, never a default) and
// an import of a `plst` printing turns it on where its frame draws it.
//
// What print shows (155 List printings read on Scryfall's PNGs, resized to
// 1500 × 2100, across every frame and release date; the stamp sits on the
// same pixels on every card of a look, so each look was fitted on the MEAN
// of its printings):
//   • the 2015 frame: the symbol alone, white, on the black bottom border
//     left of the collector line (2,317 printings dated 2020-09-01 on; 67
//     read): 53.5–89.0 × 1966.7–2030.4 px;
//   • the 2003 and Future Sight frames: a BLACK TAB cut into the frame's
//     lower-left corner (its top-right corner rounded) with the symbol on it
//     (913 + 11; 33 + 5 read): tab to x 115.25 from y 1957, radius 38;
//   • the 1997 frame: the same, 14 px higher and 3 px further right (713;
//     19 read): tab to x 118.5 from y 1943, radius 42.5;
//   • the FRONT face only (no back of a transform or modal List card prints
//     it), beside the holofoil oval, never instead of it (986 List rares and
//     mythics print both).
// The symbol is the planeswalker symbol at a uniform scale: mana-font's
// `planeswalker` glyph (the font public/fonts/mana.ttf is; SIL OFL 1.1),
// fitted to each look's mean (rms of the luma residual 26–31, the scans'
// sharpening halo included). Card Conjurer's 'TheList' SVGs draw the same
// glyph at nearly the same places (its M15 stamp 1 px left and 2 px higher,
// its "old" tab 114 / 1957 / 35.5 — the 2003 frame's); none of its files is
// read.
// Not built (owner questions, design-backup/list-stamp/README.md): the
// Mystery Booster List's OWN look (1,788 printings dated 2019-11-07 and
// 2020-03-13: a symbol 20 % larger and 17 px further left; on the old frames
// a narrow tab, radius 10–15) — they take the look above; the landscape
// cards (split, Room: the stamp turns with the card); a coloured border —
// white, gold or silver (The List printed none of them — not drawn there).
//
// DRAWN, not an asset: ONE inline SVG on the HD canvas (the tab, when the
// look has one, then the glyph), stretched over the whole card — the same
// `data:` URL in the browser preview and the Satori bake, drawn ABOVE both
// finish sheens with the holofoil oval (a real stamp is ink, and the tab is
// printed black over the foil frame), under every text layer.
//
// Client-safe; its one import (card-border.ts) imports only the two border
// drawings, which have none of their own.
// ---------------------------------------------------------------------------

import { resolveCardBorder, type CardBorderProfile } from "@/lib/cards/card-border";
import type { FrameTemplate } from "@/types/card";

/** The black tab cut into an old frame's lower-left corner, HD px: from the
 *  card's left edge to `rightPx`, from `topPx` to the card's bottom, its top
 *  right corner a quarter circle of `radiusPx`. */
export type ListStampTab = { rightPx: number; topPx: number; radiusPx: number };

/** A template's stamp (FrameProfile.listStamp), in the px of its 1500 ×
 *  2100 master. */
export type ListStampSlot = {
  /** Where the glyph's 32-unit box is drawn: its top-left corner (HD px)
   *  and the px per unit (uniform). */
  glyph: { leftPx: number; topPx: number; scale: number };
  /** The symbol's ink: the frame's own white. */
  fillHex: string;
  /** The black tab under it (the 1997, 2003 and Future Sight frames). */
  tab?: ListStampTab;
};

/**
 * The planeswalker symbol in a 32 × 32 box: mana-font 1.18.0's
 * `svg/planeswalker.svg`, its one path as published (sha256 `dad080c5…1fe7`;
 * the font public/fonts/mana.ttf draws the same glyph). Licence: the Mana
 * font's SIL Open Font License 1.1, its notice and text in
 * public/fonts/mana-OFL.txt (the symbol itself is Wizards of the Coast's).
 * A unit test holds the path equal to the package's file.
 */
export const LIST_STAMP_GLYPH_PATH =
  "M15.996 0c0.041 0.076 0.047 0.163 0.063 0.246 0.066 0.441 0.091 0.886 0.125 1.33 0.076 1.183 0.137 2.367 0.211 3.55 0.125 1.934 0.268 3.87 0.548 5.79 0.137 0.906 0.3 1.812 0.577 2.686 0.367 0.027 0.734 0.054 1.1 0.094 0.181-0.535 0.27-1.095 0.363-1.651 0.083-0.519 0.153-1.041 0.217-1.563 0.249-2.039 0.423-4.086 0.611-6.131 0.043-0.421 0.071-0.845 0.14-1.263 0.035 0.090 0.043 0.188 0.058 0.283 0.041 0.286 0.071 0.574 0.102 0.861 0.197 1.912 0.37 3.827 0.616 5.734 0.113 0.875 0.238 1.749 0.405 2.616 0.112 0.566 0.232 1.134 0.434 1.677 0.34 0.104 0.678 0.218 1.005 0.358 0.103-0.235 0.18-0.48 0.252-0.726 0.183-0.638 0.31-1.291 0.42-1.944 0.239-1.41 0.379-2.834 0.566-4.252 0.049-0.323 0.082-0.652 0.184-0.964 0.050 0.134 0.065 0.277 0.088 0.417 0.090 0.64 0.152 1.284 0.216 1.927 0.065 0.699 0.135 1.397 0.187 2.096 0.002-0.008 0.006-0.024 0.008-0.032-0.001 0.098 0.009 0.196 0.019 0.294 0.143 1.685 0.281 3.371 0.406 5.058-0.959 0.363-1.866 0.861-2.695 1.463-1.11 0.806-2.075 1.803-2.876 2.916-0.835 1.16-1.495 2.443-1.969 3.791-0.596 1.696-0.933 3.474-1.114 5.26-0.059 0.548-0.095 1.099-0.151 1.647-0.020 0.146-0.024 0.301-0.094 0.434h-0.035c-0.065-0.099-0.069-0.22-0.087-0.333-0.043-0.364-0.067-0.73-0.1-1.094-0.084-0.983-0.204-1.965-0.388-2.935-0.302-1.587-0.757-3.154-1.468-4.608-0.813-1.668-1.933-3.197-3.336-4.417-1.040-0.905-2.235-1.635-3.525-2.124 0.178-2.348 0.366-4.695 0.585-7.040 0.074-0.762 0.145-1.524 0.249-2.282 0.022-0.138 0.039-0.278 0.080-0.412 0.005 0.001 0.016 0.003 0.022 0.004 0.085 0.274 0.118 0.561 0.161 0.844 0.149 1.096 0.261 2.197 0.417 3.293 0.125 0.878 0.265 1.755 0.48 2.616 0.096 0.374 0.201 0.749 0.354 1.105 0.327-0.141 0.666-0.253 1.006-0.359 0.127-0.338 0.218-0.688 0.3-1.039 0.124-0.545 0.222-1.095 0.31-1.647 0.356-2.277 0.564-4.574 0.796-6.867 0.042-0.412 0.083-0.825 0.137-1.236 0.020-0.13 0.031-0.263 0.073-0.389 0.046 0.287 0.071 0.577 0.1 0.866 0.183 1.947 0.345 3.896 0.567 5.839 0.107 0.923 0.221 1.847 0.385 2.762 0.074 0.386 0.147 0.775 0.279 1.147 0.366-0.033 0.732-0.066 1.099-0.091 0.274-0.862 0.435-1.755 0.572-2.648 0.149-1 0.256-2.005 0.345-3.012 0.152-1.717 0.248-3.437 0.346-5.157 0.048-0.762 0.084-1.525 0.165-2.284 0.021-0.169 0.039-0.34 0.089-0.503z";

/** The glyph's ink inside its 32-unit box (the path's own extremes). */
export const LIST_STAMP_GLYPH_INK = { left: 7.079, top: 0, right: 24.917, bottom: 32.002 } as const;

/** The tab's black: the masters' own border black (#000 on every 1997, 2003
 *  and Future Sight master), so the tab runs into the border seamlessly. */
export const LIST_STAMP_TAB_HEX = "#000000";

/**
 * The 2015-frame templates that declare M15_LIST_STAMP (lib/cards/
 * template-layout.ts, with the measured looks): every PORTRAIT FRONT of the black-bordered 2015 frame
 * — each master black (#000) under the stamp, which
 * tests/unit/cards/list-stamp.test.ts holds on every master it can read.
 * Left out, each with its reason (LIST_STAMP_LEFT_OUT): the borderless
 * frames, the landscape cards, the back bodies, the frames whose foot is
 * not black there, the 1993 frame (no List printing), and the older frames
 * (their own looks below).
 */
export const LIST_STAMP_M15_TEMPLATES: readonly FrameTemplate[] = [
  "m15",
  "m15land",
  "m15snowland",
  "m15artifact",
  "m15vehicle",
  "m15nyx",
  "m15station",
  "m15stationland",
  "m15ub",
  "m15ubartifact",
  "m15ubland",
  "m15snow",
  "m15devoid",
  "m15pw",
  "m15token",
  "m15tokenartifact",
  "m15tokentext",
  "m15tokenartifacttext",
  "m15tokentall",
  "m15tokenartifacttall",
  "emblem",
  "m20token",
  "m20tokentext",
  "m20tokentall",
  "m20tokenartifact",
  "m20tokenartifacttext",
  "m20tokenartifacttall",
  "m20tokennyx",
  "m20tokennyxtext",
  "m20tokennyxtall",
  "m20tokenartifactnyx",
  "m20tokenartifactnyxtext",
  "m20tokenartifactnyxtall",
  "m15dfcfront",
  "m15dfclandfront",
  "m15mdfcfront",
  "m15mdfclandfront",
  "saga",
  "saganyx",
  "sagadfcfront",
  "sagacreature",
  "adventure",
  "prepare",
  "omen",
  "m15leveler",
  "m15mutate",
  "prototype",
  "flip",
  "aftermath",
  "class",
  "case",
  "lotr",
  "lotrscroll",
  "mysticalarchive",
  "avatar",
  "tarkirdraconic",
  "tarkirghostfire",
  "tarkirdragon",
  "sncartdeco",
  "fullart",
  "dndsourcebook",
  "dossier",
  "stainedglass",
  "tardis",
  "ravnicacity",
  "doublefeature",
  "doublefeatureland",
  "mh2sketch",
  "mh2sketchartifact",
  "mh2sketchaftermath",
  "mh2sketchsaga",
  "mh2sketchpw",
  "extendedart",
  "extendedartland",
  "extendedartstation",
  "extendedartprepare",
  "extendedartub",
  "extendedartubland",
  "extendedartnyx",
  "extendedartsnow",
  "m15fullartland",
  "m15fullartlandzen",
  "m15fullartlandsnc",
  "m15fullartlandthb",
  "m15fullartlandub",
  "m15textless",
  "m15textlessland",
  "expeditionland",
  "expeditionlandbfz",
  "nyx",
  // The Universes Beyond Vehicle (a 4.25 follow-up), the UB skins' kin —
  // last, so the visual matrix's @list colours of the frames above stay.
  "m15ubvehicle",
  // The textured Class and Case (TODO 4.5e PR 3), the plain pair's looks —
  // last for the same reason.
  "classnyx",
  "casenyx",
  // The transform planeswalker front (TODO 5.13b): the List prints its
  // faces (SOI #243 / MID #211 Arlinn) — last for the same reason.
  "m15pwdfcfront",
  // The bordered tall walker (TODO 4.7's tall walker): m15pw's foot, black
  // under the stamp (the pack's bottom rows are the regular pack's) — after the
  // transform walker front, last for the same reason.
  "m15pwtall",
  // The extended-art Universes Beyond Vehicle (a 4.25 follow-up):
  // extendedartub's foot, black under the stamp — last for the same reason.
  "extendedartubvehicle",
  // …and the regular extended-art Vehicle (TODO 4.5f): extendedart's foot
  // (M15's pixels below the box), black under the stamp — last for the
  // same reason.
  "extendedartvehicle",
  // …and the extended-art planeswalker (TODO 4.5b b2): m15pw's foot (the
  // pack's rows from 1996 are the regular pack's, byte for byte), black
  // under the stamp — last for the same reason.
  "extendedartpw",
  // The Tarkir ghostfire walker bodies (TODO 4.5b b3): the base frame's
  // black footer — last for the same reason.
  "tarkirghostfirepw",
  "tarkirghostfirepwtall",
];

/** The older frames' looks (the tab), declared on these PROFILES entries:
 *  the 1997 frame's (RETRO_LIST_STAMP) and the 2003 frame's, which the
 *  Future Sight frame's List printings share (MODERN_LIST_STAMP) — both in
 *  lib/cards/template-layout.ts, beside the frames' own white inks. */
export type ListStampTabLook = "1997" | "2003";
export const LIST_STAMP_TAB_TEMPLATES: Readonly<Partial<Record<FrameTemplate, ListStampTabLook>>> = {
  retro: "1997",
  retroland: "1997",
  retroreprint: "1997",
  retrolandreprint: "1997",
  modern: "2003",
  modernland: "2003",
  future: "2003",
  futureland: "2003",
};

/** Every template that declares no stamp, and why — a new template is a
 *  decision (the unit test fails on one in neither list). */
export const LIST_STAMP_LEFT_OUT: Readonly<Partial<Record<FrameTemplate, string>>> = {
  m15borderless: "borderless: The List prints no borderless card",
  m15borderlessartifact: "borderless",
  m15borderlesslight: "borderless",
  m15borderlessland: "borderless",
  m15borderlessstation: "borderless",
  m15borderlesspw: "borderless",
  m15borderlesspwtall: "borderless",
  m15borderlessdfcfront: "borderless",
  m15borderlessdfcback: "borderless (and a back)",
  m15borderlessmdfcfront: "borderless",
  m15borderlessmdfcback: "borderless (and a back)",
  m15borderlesstextless: "borderless",
  sourcematerial: "borderless (the source-material frame)",
  tdmclan: "borderless (the Tarkir: Dragonstorm clan showcase)",
  battle: "landscape: the stamp turns with the card (not built)",
  split: "landscape: the stamp turns with the card (not built)",
  fuse: "landscape: the stamp turns with the card (not built)",
  room: "landscape: the stamp turns with the card (not built)",
  m15borderlessroom: "landscape: the stamp turns with the card (not built)",
  dungeon: "a dungeon: The List prints none (TODO 4.86)",
  m15dfcback: "a back face: print stamps the front only",
  m15dfcbackleft: "a back face",
  m15dfclandback: "a back face",
  m15pwdfcbackspark: "a back face",
  m15pwdfcbackleft: "a back face",
  m15pwdfcback: "a back face",
  m15mdfcback: "a back face",
  m15mdfclandback: "a back face",
  ixalanlandback: "a back face",
  sagadfcback: "a back face",
  sagacreaturedfcback: "a back face",
  enchantingtales: "no black under the stamp (the colour's footer)",
  breakingnews: "no black under the stamp (the charcoal strip)",
  fullartland: "no black under the stamp (the art runs under it)",
  bloomburrow: "no black under the stamp (the woodland footer its masters paint)",
  bloomanime: "no black under the stamp (the footer its masters paint)",
  agclassic: "the 1993 frame: The List prints none",
  alphaland: "the 1993 frame: The List prints none",
  futuretextless: "the futureshifted textless body: The List prints none (its foot under the tab not measured)",
  futurereprint: "the futureshifted frame's 2024 redrawing: The List prints none (its List copies are the 2007 printings)",
  futurelandreprint: "the futureshifted frame's 2024 redrawing: The List prints none",
  m15pwmdfcfront: "the modal walker front (TODO 5.13c): not declared yet — The List's walker-faced modal printing is a back (PLST STX-153); its corner beside the strip a follow-up",
  m15pwmdfcback: "a back face",
};

/** True when a frame style asks for the stamp (the ONE render rule:
 *  exactly `true`). */
export function wantsListStamp(style: { listStamp?: unknown } | null | undefined): boolean {
  return style?.listStamp === true;
}

/**
 * The stamp a card draws on a profile, or null: the profile declares it,
 * the card's switch is on, and the card is not drawn with a coloured border
 * (The List printed no white-, gold- or silver-bordered card, and the tab is the
 * border's black) — a border the card names but its frame does not draw
 * leaves it black, so the stamp stays (lib/cards/card-border.ts, the
 * renderers' rule). Both renderers and the creator read this.
 */
export function resolveListStamp(
  profile: { listStamp?: ListStampSlot } & CardBorderProfile,
  style: { listStamp?: unknown; border?: unknown } | null | undefined,
): ListStampSlot | null {
  if (!profile.listStamp || !wantsListStamp(style)) return null;
  if (resolveCardBorder(profile, style)) return null;
  return profile.listStamp;
}

/** A frame style with The List's stamp taken off — what a BACK face draws
 *  with (print stamps the front only; lib/cards/faces.ts backPreviewData,
 *  the preview's back faces). The same object when it names none. */
export function withoutListStamp<T extends object>(style: T): T {
  if (!("listStamp" in style)) return style;
  const out = { ...style } as T & { listStamp?: unknown };
  delete out.listStamp;
  return out;
}

/** The symbol's ink box, HD px — for the tests and the research sheets. */
export function listStampInkBox(slot: ListStampSlot): { left: number; top: number; right: number; bottom: number } {
  const { leftPx, topPx, scale } = slot.glyph;
  return {
    left: leftPx + LIST_STAMP_GLYPH_INK.left * scale,
    top: topPx + LIST_STAMP_GLYPH_INK.top * scale,
    right: leftPx + LIST_STAMP_GLYPH_INK.right * scale,
    bottom: topPx + LIST_STAMP_GLYPH_INK.bottom * scale,
  };
}

/** A number for the SVG: at most 3 decimals, no trailing zeros. */
function n(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/**
 * The stamp as an SVG document on the HD portrait canvas: the tab (a black
 * path from the card's edges, its top-right corner a quarter circle) when
 * the look has one, then the glyph. Stretched over the whole card by both
 * renderers (`preserveAspectRatio="none"`, like the frame master).
 */
export function listStampSvg(slot: ListStampSlot): string {
  const t = slot.tab;
  const tab = t
    ? `<path fill="${LIST_STAMP_TAB_HEX}" d="M0 ${n(t.topPx)}H${n(t.rightPx - t.radiusPx)}A${n(t.radiusPx)} ${n(t.radiusPx)} 0 0 1 ${n(t.rightPx)} ${n(t.topPx + t.radiusPx)}V2100H0Z"/>`
    : "";
  const { leftPx, topPx, scale } = slot.glyph;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 2100" width="1500" height="2100" preserveAspectRatio="none">` +
    tab +
    `<path fill="${slot.fillHex}" transform="translate(${n(leftPx)} ${n(topPx)}) scale(${n(scale)})" d="${LIST_STAMP_GLYPH_PATH}"/>` +
    `</svg>`
  );
}

const cache = new Map<string, string>();

/** listStampSvg as a data: URL — what an <img> takes. Memoized by its text
 *  (three values exist). */
export function listStampDataUrl(slot: ListStampSlot): string {
  const svg = listStampSvg(slot);
  let url = cache.get(svg);
  if (!url) {
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    cache.set(svg, url);
  }
  return url;
}

/** The full-card rect the stamp image is stretched over. */
export const LIST_STAMP_RECT = { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 } as const;
