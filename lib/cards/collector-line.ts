// ---------------------------------------------------------------------------
// The collector line's CONTENT (TODO 4.9b, design 2026-09-29 §2.2): what the
// two lines in the bottom border say for a card, in the two printed styles.
// Pure — the card's own data and the printed language table, nothing else
// — so the preview, the bake, the creator and the card page read ONE set of
// rules. lib/cards/collector-layout.ts places what this returns.
//
// The prints (scans 2026-09-29/30, the 4.9 design's §1.1):
//   • "2015" style, M15 (2014-07) → the last printings of 2023-03-21:
//     line 1 is the number padded to three, "/" the set size where the set
//     prints one, both padded ("107/281", "001/016"), then the rarity letter
//     in a COLUMN above line 2's brush (DMU #107 "107/281   M", ONC #114
//     "114   R", TDOM #1 "001/016   T");
//   • "2023" style, from 2023-03-26 (SLD #1242) on: the letter first, then
//     the number padded to four, no set size ("R 1242", "M 0001", "L 0280",
//     "E 0024");
//   • line 2 on both: the printed set code, a separator (• — or ★ on a
//     foil-only printing: KLD #265 "KLD★EN", ONC #29 etched "ONC★EN"), the
//     printed language code, then the brush and the artist.
// The letter: T on a token (whatever rarity is stored — owner 2026-09-29),
// E on an emblem, L on a BASIC land, else C / U / R / M by rarity. Empty
// fields are left out, never invented, and no "Wizards", ™ or licensor line
// is ever printed.
// ---------------------------------------------------------------------------

import { printedLangCode } from "@/lib/cards/collector-fields";

/** The two printed styles of the line. */
export const COLLECTOR_STYLES = ["2015", "2023"] as const;
export type CollectorStyle = (typeof COLLECTOR_STYLES)[number];

/** What `frame_style.collector` holds: a style (the line is drawn) or an
 *  explicit "off" (the owner's choice, which shows no hint). Absent is a
 *  stored card from before the line shipped: today's look, with the hint. */
export const COLLECTOR_SWITCH_VALUES = ["2015", "2023", "off"] as const;
export type CollectorSwitch = (typeof COLLECTOR_SWITCH_VALUES)[number];

export function isCollectorStyle(value: unknown): value is CollectorStyle {
  return value === "2015" || value === "2023";
}

export function isCollectorSwitch(value: unknown): value is CollectorSwitch {
  return isCollectorStyle(value) || value === "off";
}

/** The style the switch draws, or null for "off" / absent / anything else. */
export function collectorStyleOf(value: unknown): CollectorStyle | null {
  return isCollectorStyle(value) ? value : null;
}

/** The style an EXISTING card gets when its owner switches the line on
 *  (design 2026-09-29 §4.1): "2015" when its stored number carries a set
 *  size ("107/281" — a 2015-era import), else "2023". */
export function collectorStyleForNumber(stored: string | null | undefined): CollectorStyle {
  return /^\d+\/\d+$/.test((stored ?? "").trim()) ? "2015" : "2023";
}

/** The templates whose PROFILES entry carries a collector slot (wave 1,
 *  TODO 4.9b): the black-bordered M15 family, the 2014–19 token frames (and
 *  their text-box twins), the planeswalker and the emblem — every one
 *  through M15's slot. tests/unit/cards/collector-profiles.test.ts holds the
 *  profiles to this list; lib/cards/frame-reference-registry.ts reads it
 *  for the walkthrough's sample. Never a base another profile spreads. */
export const COLLECTOR_TEMPLATES = [
  "m15",
  "m15land",
  "m15snowland",
  "m15artifact",
  "m15vehicle",
  "m15nyx",
  "m15station",
  "m15stationland",
  // The Spacecraft's extended-art dress (TODO 4.27a step 2): its bottom
  // border is M15's, pixel for pixel, and its prints carry the line.
  "extendedartstation",
  // The extended-art Vehicle (TODO 4.5f): its bottom border (from row 1941
  // at HD) is m15vehicle's, pixel for pixel, and its prints carry the line
  // (NEC / NEO / SNC 2022 the 2015 style, MOC 2023 on the 2023 one).
  "extendedartvehicle",
  // The Prepare frame and its extended-art dress (TODO 4.27b): SOS / SOC /
  // FRA set both lines on M15's rows, as the set's plain M15 cards.
  "prepare",
  "extendedartprepare",
  // The Omen frame (TODO 4.27): TDM sets both lines on M15's rows on its
  // Omen cards as on the set's plain M15 ones (TDM #21 / #136 against #3 /
  // #150, ink for ink).
  "omen",
  // The leveler frame (TODO 4.5e): its bottom border is M15's, pixel for
  // pixel, and its 2015 printings carry the line (DDP 2015, LCC 2023).
  "m15leveler",
  // The mutate frame (TODO 4.7's mutate): its bottom border is M15's, pixel
  // for pixel, and its printings carry the line (IKO 2020's, DMC / MOC's
  // 2023 style).
  "m15mutate",
  // The Prototype frame (TODO 4.7): its bottom border is M15 artifact's,
  // pixel for pixel, and its printings carry the line (BRO 2022 in the
  // 2015 style, MH3 2024 in the 2023 one).
  "prototype",
  // The borderless frames (TODO 4.9d, owner Round 66): the prints set both
  // lines in the black bottom bar exactly where the bordered frame does.
  "m15borderless",
  "m15borderlessartifact",
  // …and the light box (TODO 4.37): the same black bottom bar (SLD #722,
  // #1155–1157 print both lines there).
  "m15borderlesslight",
  "m15borderlessland",
  "m15borderlessstation",
  // …and the borderless textless frame (TODO 4.37): the same black bottom
  // bar (TRK #1701–1706, MSH #385, SPM #242 print both lines there).
  "m15borderlesstextless",
  // …and the source-material frame (TODO 4.36): the same black bottom bar
  // (MAR, TLE, PZA, FCA print both lines there).
  "sourcematerial",
  // …and the clan showcase (TODO 4.36 part B): the same two rows on its
  // black body (TDM #327 / #330: the © on line 2 under a P/T, else line 1).
  "tdmclan",
  // …and the borderless planeswalkers (owner Round 70, 2026-10-16): the same
  // two rows, the © line on line 2 beside the loyalty shield (IKO #277, AFR
  // #285, FDN #417, UNF #276, SLP #55, MH3 #444).
  "m15borderlesspw",
  "m15borderlesspwtall",
  "m15ub",
  "m15ubartifact",
  "m15ubland",
  // The Universes Beyond Vehicle (TODO 4.25 follow-up): its bottom border
  // is m15ubartifact's, pixel for pixel, as m15vehicle's is m15artifact's.
  "m15ubvehicle",
  // The Zendikar Rising hedron showcase (TODO 4.11, wave 1): ZNR #290–313
  // print the 2015 line where M15 does.
  "fullart",
  "m15snow",
  "m15devoid",
  "m15pw",
  // …and its tall twin (TODO 4.7's tall walker): the same foot and bottom
  // bar, the © slot on line 2 beside the shield (M15PW_COLLECTOR).
  "m15pwtall",
  // …and its extended-art dress (TODO 4.5b b2): the bottom bar from row 1996
  // is m15pw's, byte for byte, and PUMA #U2 / #U10 print the 2015 line
  // there ("U02/040 S" over "UMA★EN"), the © on line 2 (M15PW_COLLECTOR).
  "extendedartpw",
  "m15token",
  "m15tokenartifact",
  "m15tokentext",
  "m15tokenartifacttext",
  "m15tokentall",
  "m15tokenartifacttall",
  "emblem",
  // The transform bodies (TODO 5.1a): both faces print the card's ONE
  // collector line through M15's slot (design D8; the © slot follows each
  // face's own drawn plate).
  "m15dfcfront",
  "m15dfcback",
  "m15dfcbackleft",
  "m15dfclandfront",
  "m15dfclandback",
  // …and the transform planeswalker bodies (TODO 5.13b), through m15pw's
  // slot (M15PW_COLLECTOR: the mark off the shield's line).
  "m15pwdfcfront",
  "m15pwdfcbackspark",
  "m15pwdfcbackleft",
  "m15pwdfcback",
  // …and the modal bodies (5.1b), the same way.
  "m15mdfcfront",
  "m15mdfcback",
  "m15mdfclandfront",
  "m15mdfclandback",
  // …and the modal walker bodies (TODO 5.13c): STX #156 / #153 and KHM
  // #114 set both lines in the black bottom bar under the strip, as m15pw's
  // walkers (the © slot on line 2, M15PW_COLLECTOR).
  "m15pwmdfcfront",
  "m15pwmdfcback",
  // The saga creature (TODO 4.5d): FIN's summons print both lines in the
  // black bottom bar where M15 does — the body's foot is M15's.
  "sagacreature",
  // …and its double-faced back (TODO 4.5d, part B): FIN #16's back sets
  // both lines on the same rows.
  "sagacreaturedfcback",
  // The Ixalan parchment land back (TODO 5.8): XLN / RIX print both lines on
  // M15's rows (XLN #74's within 2 px) — the black foot is M15's.
  "ixalanlandback",
  // The Class and Case frames (TODO 4.5e): every BLB / BLC / MKM / TMT print
  // sets both lines on M15's rows (line 1 ink 1965–1988, line 2 1999–2027,
  // from x 97–99) — the body's black foot is M15's.
  "class",
  "case",
  // …and their textured looks (TODO 4.5e PR 3): the plain masters' foot.
  "classnyx",
  "casenyx",
  // The Lord of the Rings scroll (TODO 4.11, Card Conjurer's 'Scroll'): its
  // black bottom border is the M15 pack's, and LTR / LTC set both lines
  // there within 1–2 px of M15's slot (LTR #470, #712, LTC #422).
  "lotrscroll",
  // The Strixhaven Mystical Archive (TODO 4.11 wave 2, Card Conjurer's
  // 'Mystical Archive (STA)'): its black footer sets both lines on M15's
  // rows (line 1 at 1993, line 2 at 2032 px, from x 98 — the 63 prints'
  // medians), so M15's slot.
  "mysticalarchive",
  // The Expeditions (TODO 4.11 wave 1): both looks print the line in the
  // black border under the stone — M15's slot on each look's printed rows
  // (EXPEDITION_ZNR_COLLECTOR, EXPEDITION_BFZ_COLLECTOR).
  "expeditionland",
  "expeditionlandbfz",
  // …and the ring (TODO 4.11, Card Conjurer's 'Ring'): its black bottom
  // border sets both lines where M15's slot does on LTR #302–331.
  "lotr",
  // …and the MUL Tarkir showcase (TODO 4.11, Card Conjurer's 'Tarkir'): its
  // black bottom border sets both lines where the ZNE Expeditions do
  // (EXPEDITION_ZNR_COLLECTOR) on MUL #1, #60, #131 and #190.
  "tarkirdragon",
  // …and the Tarkir: Dragonstorm showcases (TODO 4.11, their MSE masters
  // with the black footer painted, layout v68): TDM #292–326 and #399–408
  // set both lines on M15's rows (line 1 at 1990–1991 px, line 2 at 2029 —
  // the regular TDM printings the same, by the same reading).
  "tarkirdraconic",
  "tarkirghostfire",
  // …and the Avatar and the Bloomburrow woodland (TODO 4.11, layout v69):
  // TLA / TLE / BLB set both lines on M15's rows (1988 / 2027, the © line
  // ending at 1396 — their regular printings the same), on the footer their
  // masters now paint.
  "avatar",
  "bloomburrow",
  // The Bloomburrow anime (TODO 4.11, layout v70): BLB #343–355 set both
  // lines on M15's rows on the footer its master now paints.
  "bloomanime",
  // The New Capenna Art Deco showcase (TODO 4.11 wave 2): SNC #296–340 /
  // #361–405 set both lines on M15's rows within 2 px (line 1's ink ending
  // 1991, line 2's 2029, as the Tarkir draconic's) in the black border.
  "sncartdeco",
  // …and the D&D Sourcebook showcase (TODO 4.11 wave 2, Card Conjurer's 'D&D
  // Sourcebook'): AFR #299–349 and CLB #375–450 set both lines in the black
  // border under the page, 4 px below M15's rows (DNDSOURCEBOOK_COLLECTOR).
  "dndsourcebook",
  // The MKM dossier showcase (TODO 4.11 wave 2, Card Conjurer's 'Dossier'):
  // MKM #336–389 / #433 set both lines in the black border under the page,
  // 4–5 px above M15's rows and 2 px left of its pen (DOSSIER_COLLECTOR).
  "dossier",
  // …and the Enchanting Tales showcase (TODO 4.11 wave 2, Card Conjurer's
  // 'Enchanting Tales'): WOT #1–63 set both lines in the colour's dark
  // footer, 3–4 px above M15's rows (ENCHANTINGTALES_COLLECTOR).
  "enchantingtales",
  // …and the Dominaria United Stained Glass showcase (TODO 4.11 wave 2,
  // Card Conjurer's 'Stained Glass (DMU)'): DMU #287–368 and MUL's Dominaria
  // legends set both lines in the black border, 4 px below M15's rows
  // (STAINEDGLASS_COLLECTOR).
  "stainedglass",
  // …and the Doctor Who TARDIS showcase (TODO 4.11 wave 2, Card Conjurer's
  // 'TARDIS'): WHO #535–564 / #1126–1155 set both lines in the black border
  // under the box, 6 / 5 px above M15's rows (TARDIS_COLLECTOR).
  "tardis",
  // …and the Ravnica City showcase (TODO 4.61, Card Conjurer's 'Ravnica City
  // (MOM)'): MUL's Ravnica legends, MOM #303, MAT #90 / #219 and MKM
  // #317–323 set both lines in the black border under the box, 3 px above
  // M15's rows (RAVNICACITY_COLLECTOR).
  "ravnicacity",
  // The OTJ Breaking News showcase (TODO 4.11 wave 2, Card Conjurer's
  // 'Breaking News'): OTP #1–65 set both lines in the charcoal strip under
  // the page, 10 / 9.5 px above M15's rows on the pack's page
  // (BREAKING_NEWS_COLLECTOR).
  "breakingnews",
  // …and the Innistrad: Double Feature frame and its land dress (TODO 5.9,
  // Card Conjurer's 'Double Feature (DBL)'): DBL's printings set both lines
  // in the black border under the box on M15's rows (M15_COLLECTOR).
  "doublefeature",
  "doublefeatureland",
  // …and the Modern Horizons 2 sketch showcase and its artifact dress (TODO
  // 4.67, Card Conjurer's 'Sketch Cards (MH2)'): MH2 #327–380 set both lines
  // in the black border under the box on M15's rows (M15_COLLECTOR).
  "mh2sketch",
  "mh2sketchartifact",
  // …and its walker (a 4.67 follow-up): #363 / #367 / #368 the same way,
  // the walker's slot (M15PW_COLLECTOR: the © on line 2).
  "mh2sketchpw",
  // The Room (TODO 4.27, Room PR 2): DSK / PDSK / DSC set both lines down
  // the landscape card's LEFT border — the portrait card's bottom border,
  // turned — 4 px above M15's rows in the unturned card (ROOM_COLLECTOR,
  // the slot TURNED).
  "room",
  // …and its borderless dress (Room PR 2b): DSK #334–343 the same way, on
  // the same left border.
  "m15borderlessroom",
  // The Tarkir ghostfire walker bodies (TODO 4.5b b3): TDM #399 / #401 set
  // both lines on the black footer as the base frame's cards do, the © on
  // line 2 (M15PW_COLLECTOR) — last, so the cases above keep their colours.
  "tarkirghostfirepw",
  "tarkirghostfirepwtall",
] as const;

export type CollectorLetter = "T" | "E" | "L" | "C" | "U" | "R" | "M";

const RARITY_LETTER: Readonly<Record<string, CollectorLetter>> = {
  common: "C",
  uncommon: "U",
  rare: "R",
  mythic: "M",
};

function hasWord(text: string | null | undefined, word: string): boolean {
  return (text ?? "").split(/\s+/).some((part) => part.toLowerCase() === word.toLowerCase());
}

/** The facts the letter reads. */
export type CollectorLetterFacts = {
  cardType?: string | null;
  supertype?: string | null;
  rarity?: string | null;
};

/**
 * The rarity letter, in order: T on a token (a stored token rarity is
 * ignored), E on an emblem, L on a basic land (the word Basic in the
 * supertype of a land), else the rarity's C / U / R / M — or null when the
 * card has none of these (an unrated card prints no letter).
 */
export function collectorLetter(card: CollectorLetterFacts): CollectorLetter | null {
  if (card.cardType === "token") return "T";
  if (card.cardType === "emblem") return "E";
  if (card.cardType === "land" && hasWord(card.supertype, "Basic")) return "L";
  return RARITY_LETTER[(card.rarity ?? "").toLowerCase()] ?? null;
}

/** A piece of a number: text in the collector face, or the ★ path (a ★
 *  stored in a number — Scryfall's "265★"). */
export type CollectorNumberRun = { kind: "text"; text: string } | { kind: "star" };

function splitStars(text: string): CollectorNumberRun[] {
  const out: CollectorNumberRun[] = [];
  text.split("★").forEach((part, i) => {
    if (i > 0) out.push({ kind: "star" });
    if (part) out.push({ kind: "text", text: part });
  });
  return out;
}

const NUMERIC = /^(\d+)(?:\/(\d+))?$/;

/**
 * The number as the style prints it. "2015": the digits and any stored set
 * size each padded to three ("1/16" → "001/016", "107/281" as it is).
 * "2023": the digits padded to four, with any "/size" dropped ("9" →
 * "0009", "107/281" → "0107"). A non-numeric number ("237a", "H13",
 * "XLN-117") prints as stored, in either style; a ★ in it becomes the ★
 * run, a † the font's glyph. Nothing for an empty number.
 */
export function collectorNumberRuns(stored: string | null | undefined, style: CollectorStyle): CollectorNumberRun[] {
  const number = (stored ?? "").trim();
  if (!number) return [];
  const m = NUMERIC.exec(number);
  if (!m) return splitStars(number);
  const [, digits, size] = m;
  if (style === "2023") return [{ kind: "text", text: digits.padStart(4, "0") }];
  return [{ kind: "text", text: size ? `${digits.padStart(3, "0")}/${size.padStart(3, "0")}` : digits.padStart(3, "0") }];
}

/** The facts the two lines read. */
export type CollectorContentFacts = CollectorLetterFacts & {
  setCode?: string | null;
  collectorNumber?: string | null;
  lang?: string | null;
  artistCredit?: string | null;
  /** The card's finish: a foil or etched card prints the ★ separator
   *  (owner 2026-10-02: etched is a foil treatment, every etched print
   *  carries the ★). */
  finish?: string | null;
  /** FrameStyle.star — the foil-printing flag (owner 2026-09-29: a separate
   *  ★ with no sheen, free for every plan). */
  star?: boolean | null;
};

export type CollectorLine1 = {
  style: CollectorStyle;
  letter: CollectorLetter | null;
  number: CollectorNumberRun[];
};

export type CollectorLine2 = {
  /** The printed set code, upper case, or null. */
  setCode: string | null;
  /** The printed language code (EN, SP, KR …), or null for a language no
   *  scan has verified a printed code for — never invented. */
  language: string | null;
  /** The separator between set code and language: the ★ for a foil or
   *  etched card or the ★ flag, else the •. Drawn only between two present
   *  pieces. */
  separator: "star" | "dot";
  /** The artist, as stored (the brush precedes it); null prints no brush. */
  artist: string | null;
};

export type CollectorContent = { line1: CollectorLine1; line2: CollectorLine2 };

/** What the two lines say for `card` in `style`. */
export function collectorContent(card: CollectorContentFacts, style: CollectorStyle): CollectorContent {
  const setCode = (card.setCode ?? "").trim().toUpperCase() || null;
  const artist = (card.artistCredit ?? "").trim() || null;
  return {
    line1: { style, letter: collectorLetter(card), number: collectorNumberRuns(card.collectorNumber, style) },
    line2: {
      setCode,
      language: printedLangCode(card.lang),
      separator: card.star === true || card.finish === "foil" || card.finish === "etched" ? "star" : "dot",
      artist,
    },
  };
}

/** Line 1's text in the "2023" style: the letter, a space, the number — or
 *  whichever of the two the card has. Null when it has neither. */
export function collectorLine1Text2023(line1: CollectorLine1): string | null {
  const number = line1.number.map((run) => (run.kind === "text" ? run.text : "★")).join("");
  const parts = [line1.letter, number].filter((part): part is string => Boolean(part));
  return parts.length ? parts.join(" ") : null;
}

// ---------------------------------------------------------------------------
// The two glyphs no card font has — our own flat paths, drawn identically by
// both renderers (the ROSE_STAR_PATH pattern): the ★ separator and the
// brush before the artist.
// ---------------------------------------------------------------------------

/** The ★ (a five-point star, points at r 10 and waist at r 4 on a 20 × 20
 *  box, apex up). */
export const COLLECTOR_STAR_VIEWBOX = "0 0 20 20";
export const COLLECTOR_STAR_PATH =
  "M10 0 L12.35 6.76 L19.51 6.91 L13.8 11.24 L15.88 18.09 L10 14 L4.12 18.09 L6.2 11.24 L0.49 6.91 L7.65 6.76 Z";

/** The brush before the artist (the prints' paintbrush glyph: a leaf-shaped
 *  bristle body pointing right, a notched tail on the left, a slit along
 *  its back — DMU #107 at 10×), on a 40 × 24 box. The slit is a hole:
 *  draw with fill-rule evenodd (both renderers do; Satori keeps it). */
export const COLLECTOR_BRUSH_VIEWBOX = "0 0 40 24";
export const COLLECTOR_BRUSH_PATH =
  "M0 5 C10 0.5 26 2 40 12.5 C26 23 10 23.5 0 19 L6 12 Z M7 11 C14 6.5 22 5 30 6 C22 6.6 14 8.4 7.8 12.4 Z";
