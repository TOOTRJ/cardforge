import type { RegionMetrics } from "./compare";

// ---------------------------------------------------------------------------
// What the preview may differ from the bake by (TODO 3.11) — three layers,
// each stricter than the one before:
//
//   1. LIMITS — what ANY region of ANY case may measure: an offset of at most
//      one CSS pixel, and the difference two rasterisers leave on the same
//      layout. Derived from the first full measurement (2026-10-12, the table
//      in the PR) plus a margin.
//   2. KNOWN_DIFFERENCES — the measurements that are over a limit TODAY. Each
//      is a real, described difference between the two renderers with its
//      numbers and the bounds it may not leave — the suite's list of open
//      findings (as ART_WINDOW_KNOWN_FAILURES is the art window's). Fixing
//      one means striking it: an entry nothing needs any more fails the run.
//      Never raise a LIMIT to make a case pass — describe the difference
//      here, or fix it.
//   3. tests/parity/baseline/<platform>/<case>.json (tests/parity/baseline.ts)
//      — every region's offset as recorded on the platform the run is on. Today's offset must be within ±1 px of it and
//      its difference within BASELINE_MARGIN: a text 2 px from where it was
//      is caught whichever way it moved, including "towards the bake" (a
//      one-sided limit would let a preview-only nudge through whenever it
//      happens to cancel a known offset). Re-record it with
//      `npm run test:parity -- --update` (CI's numbers: the red run prints
//      them; tests/parity/README.md) — the update rewrites only the cases
//      that are new or left this tolerance, and refuses a value over a LIMIT
//      that no known difference names.
// ---------------------------------------------------------------------------

export type SizeName = "750" | "hd";

export type Measured = {
  id: string;
  size: SizeName;
  regions: Record<string, RegionMetrics>;
  /** The whole card (mad and hot only). */
  card: RegionMetrics;
  /** The worst tile of the whole card. */
  tile: { mad: number; x: number; y: number };
  /** The named regions as fractions of the card (failure texts only). */
  rects?: Record<string, { x: number; y: number; w: number; h: number }>;
  /** Every tile's mad, row by row (tests/parity/compare.ts tileMap). */
  tiles: { tile: number; cols: number; rows: number; mads: number[] };
};

/** The shift search's reach, px. */
export function searchRadius(size: SizeName): number {
  return size === "hd" ? 8 : 5;
}

/** The whole-card tile, px (a thirtieth of a portrait card's width — about
 *  the size of an inline pip). */
export function tileSize(size: SizeName): number {
  return size === "hd" ? 50 : 25;
}

export type Limits = {
  /** |dx| and |dy| of a region, px — one CSS pixel. */
  shift: number;
  /** A region's mean absolute difference, 0–255. */
  mad: number;
  /** A region's share of "another picture" pixels, 0–1. */
  hot: number;
  /** The whole card's mean absolute difference. */
  cardMad: number;
  /** The worst whole-card tile's mean absolute difference. */
  tileMad: number;
};

/**
 * Measured 2026-10-12 on CI's runner (linux; macOS measures the same to
 * within a pixel) over the 34 cases, 276 regions a size:
 *
 *   750  offsets: 0 px on 178 regions across / 201 down, ±1 on 58 / 59,
 *        ±2 on 31 / 16, more on 9 (the known differences below);
 *        region mad ≤ 27.0, hot ≤ 21 %, card mad ≤ 6.4, worst tile ≤ 84.0
 *   hd   offsets: 0 px on 203 / 117, ±1 on 68 / 68, ±2 on 5 / 58, −3 down
 *        on 33 (the known difference below);
 *        region mad ≤ 15.5, hot ≤ 14 %, card mad ≤ 4.9, worst tile ≤ 56.9
 *
 * The offset limit is 2 px at both sizes (at HD: one CSS pixel). The
 * difference limits are the worst measured plus about 15 %.
 */
export const LIMITS: Record<SizeName, Limits> = {
  "750": { shift: 2, mad: 31, hot: 0.25, cardMad: 7.5, tileMad: 95 },
  hd: { shift: 2, mad: 18, hot: 0.17, cardMad: 5.8, tileMad: 65 },
};

export type Metric = "dx" | "dy" | "mad" | "hot" | "cardMad" | "tileMad";

export type KnownDifference = {
  /** A short name (the report and a stale-entry failure print it). */
  name: string;
  size: SizeName;
  /** The cases it is measured on. */
  cases: RegExp;
  /** The regions ("card" for cardMad / tileMad). */
  regions: readonly string[];
  metric: Metric;
  /** The bounds the measurement may not leave (inclusive). */
  min: number;
  max: number;
  /** A `tileMad` entry only: the named region every tile over the limit
   *  must touch (the case's region rects) — a worst tile ANYWHERE else on
   *  the card over the limit is not this difference and fails the run. */
  tilesIn?: string;
  /** What differs, and why it is believed to — a finding, not an excuse. */
  why: string;
};

const ZOOMED_ART_CASES = /^m15\/r\/creature-short@(art-zero|art-zoom|art-zoom-3|exif6-stored|exif6-upload)$/;
const ZOOMED_ART_WHY =
  "Art at a zoom above 1 sits further RIGHT in the preview: +1 px at 750 and +2 at HD (+1 on one HD case on macOS) on every zoomed case — zooms 1.2, 1.3, 1.6 and 3, focal points 0, 0.3, 0.5 and 0.8 — and 0 at zoom 1 whatever the focal point. Measured on the coded picture's grid lines (2026-10-13, darwin): the BAKE's zoomed picture is where the arithmetic puts it in the whole-pixel window yoga lays out (58 + 635 px for the M15 window's 57.525 + 635.7 at 750: the centre line of a 3× zoom at 377.95 against 377.88 computed); the PREVIEW's is +0.6 CSS px from that at zoom 1.3, +0.7 at 1.6 and +1.0 at 3, the same at both sizes. Both renderers are given the same three declarations (object-position, scale(), transform-origin), so it is not a disagreement of ours in one line: Chromium snaps an untransformed picture's box to whole pixels (as yoga does — hence 0 at zoom 1) and scales a transformed one from its fractional box, and the zoom magnifies that sub-pixel difference. It grows slowly with the zoom, so at the maximum (4) it may pass the HD limit — no case measures that yet. Not fixed here: either renderer's fix is a layout question.";

/** The source-material frame's long boxes (TODO 4.36): the matrix's long
 *  text, Centred, and ~1,200 characters at the floor — and the same long
 *  text and type line under FCA's triangle (4.36a) and under the real-name
 *  line (4.36b), which measure the very same rules and type regions. */
const SOURCE_MATERIAL_LONG =
  /^sourcematerial\/(r\/creature-long@stamp-hd(@centred|@floor)?|r\/creature-long@nickname-hd|w\/creature-long@stamp-triangle-hd)$/;
/** …and the print-length case, whose shorter type line ("Creature — Human
 *  Soldier") sits AT the HD type mad limit (17.8 on darwin). */
const SOURCE_MATERIAL_TYPE_LINE =
  /^sourcematerial\/(r\/creature-long@stamp-hd(@centred|@floor|@print)?|r\/creature-long@nickname-hd|w\/creature-long@stamp-triangle-hd)$/;
const SOURCE_MATERIAL_SHRUNK_TITLE_WHY =
  "The source-material name band at 750 px holding a SHRUNK name: any name the fit sets smaller on this outlined band is drawn by the 750 px bake with Satori's own glyph advances, which drift from the browser's about 0.3 px a glyph at the shrunk size. The case is the nickname case (TODO 4.36b) because its name is the long one — the matrix's five-pip cost leaves \"Spider-Gwen, Web-Warrior\" ~30 px at 750 — measured 2026-12-21 (darwin): the bake's white ink 66–445 px against the preview's 65–438, the HD bake within 1 px. It is not the nickname's: the PR's independent check saw the same drift (title mad 22.4, worst tile 99) with NO nickname, the same words as a plain title, on main too — a plain title is a plain-text band as well (`bandSegments` is null for both). The on-art outline doubles the contrast of every misplaced edge, so the worst tile is the title's: tileMad 99.4 at 300,75 (darwin); an unshrunk name on a plain band (m15's nickname case, 40 px, no outline) is 1 px apart and inside every limit. The card's name under it (the real-name line, MPlantin italic) is inside the limits. Not traced further: the drift is the 750 px bake's advances in a shrunk band, on main as here.";
const SOURCE_MATERIAL_PITCH_WHY =
  "The source-material frame's long boxes at 750 px: the rules sit up to 5 px HIGHER in the preview, more the further down the box. The 750 px bake places each line at ITS OWN whole-px pitch (lib/cards/rules-layout.ts metricsFor: round(0.98 em) per target — 24 px at 48 HD px, where the HD bake's is 47, i.e. 23.5 at 750) and the preview draws the HD bake's positions on every frame; a long box drifts 0.5 px a line (measured 2026-12-02: line 9 of the matrix's long text 4 px apart, the floor's ~1,200 characters 6). Recorded (darwin / linux): the rules region's dy −3 / −3 (long, Centred) and −5 / −5 (floor), mad 32.2–45.6 / 32.4–46.3, hot 27–38 % / 28–39 %; the card's mad 9.2–12.4 / 9.3–12.7; the floor's worst tile 97.5 / 98.3, in the rules box at 300,925. On a plain box the drift stays inside the limits; the on-art outline (white ink in an 11 HD px black ring) doubles the contrast of every misplaced edge — the rules region's dy, mad and hot, and the card's mad with them. A fix is the shared rules layout's (a layout bump on every frame), not this frame's.";
const SOURCE_MATERIAL_RISE_WHY =
  "The source-material type line at HD: the preview's text sits 3 px above the bake's (hd-text-rise, as on every borderless frame — m15borderless's \"Instant\" too), and the on-art outline's black ring under the white ink doubles the contrast of that rise into the type region's mad and hot on a long full-size line (\"Legendary Creature — Human Soldier Wizard Advisor\"; 49 of the 247 printings are legendary creatures): type mad 23.0 / 23.6 and hot 18.2 / 18.5 % (darwin / linux). The print-length case's shorter line (\"Creature — Human Soldier\") sits at the mad limit — 17.8 on darwin, linux's a little higher as every value here — so the mad entry names it too. Not traced further (hd-text-rise).";

const SOURCE_MATERIAL_KNOWN_DIFFERENCES: readonly KnownDifference[] = [
  { name: "source-material-750-pitch-dy", size: "750", cases: SOURCE_MATERIAL_LONG, regions: ["rules"], metric: "dy", min: -6, max: -3, why: SOURCE_MATERIAL_PITCH_WHY },
  { name: "source-material-750-pitch-mad", size: "750", cases: SOURCE_MATERIAL_LONG, regions: ["rules"], metric: "mad", min: 31, max: 51, why: SOURCE_MATERIAL_PITCH_WHY },
  { name: "source-material-750-pitch-hot", size: "750", cases: SOURCE_MATERIAL_LONG, regions: ["rules"], metric: "hot", min: 0.25, max: 0.43, why: SOURCE_MATERIAL_PITCH_WHY },
  { name: "source-material-750-pitch-card", size: "750", cases: SOURCE_MATERIAL_LONG, regions: ["card"], metric: "cardMad", min: 7.5, max: 14, why: SOURCE_MATERIAL_PITCH_WHY },
  {
    name: "source-material-750-floor-tile",
    size: "750",
    cases: /^sourcematerial\/r\/creature-long@stamp-hd@floor$/,
    regions: ["card"],
    metric: "tileMad",
    min: 95,
    max: 108,
    tilesIn: "rules",
    why: `${SOURCE_MATERIAL_PITCH_WHY} At the floor the worst tile is in the rules box (\`tilesIn\`: one anywhere else fails the run).`,
  },
  {
    name: "source-material-750-shrunk-title-tile",
    size: "750",
    cases: /^sourcematerial\/r\/creature-long@nickname-hd$/,
    regions: ["card"],
    metric: "tileMad",
    min: 95,
    max: 110,
    tilesIn: "title",
    why: `${SOURCE_MATERIAL_SHRUNK_TITLE_WHY} (\`tilesIn\`: a tile over the limit anywhere but the name band fails the run.)`,
  },
  { name: "source-material-hd-type-mad", size: "hd", cases: SOURCE_MATERIAL_TYPE_LINE, regions: ["type"], metric: "mad", min: 18, max: 26, why: SOURCE_MATERIAL_RISE_WHY },
  { name: "source-material-hd-type-hot", size: "hd", cases: SOURCE_MATERIAL_LONG, regions: ["type"], metric: "hot", min: 0.17, max: 0.21, why: SOURCE_MATERIAL_RISE_WHY },
  {
    name: "source-material-hd-floor-rules-mad",
    size: "hd",
    cases: /^sourcematerial\/r\/creature-long@stamp-hd@floor$/,
    regions: ["rules"],
    metric: "mad",
    min: 18,
    max: 28,
    why: `${SOURCE_MATERIAL_RISE_WHY} At the floor's 42 px the rules' own rise (1–2 px, hd-text-rise) over twenty-odd outlined lines does the same to the rules region.`,
  },
  {
    name: "source-material-hd-floor-rules-hot",
    size: "hd",
    cases: /^sourcematerial\/r\/creature-long@stamp-hd@floor$/,
    regions: ["rules"],
    metric: "hot",
    min: 0.17,
    max: 0.23,
    why: `${SOURCE_MATERIAL_RISE_WHY} At the floor's 42 px the rules' own rise (1–2 px) over twenty-odd outlined lines does the same to the rules region.`,
  },
  {
    name: "source-material-hd-floor-card",
    size: "hd",
    cases: /^sourcematerial\/r\/creature-long@stamp-hd@floor$/,
    regions: ["card"],
    metric: "cardMad",
    min: 5.8,
    max: 9.3,
    why: `${SOURCE_MATERIAL_RISE_WHY} At the floor's 42 px the whole card's mad follows its rules region.`,
  },
];

/** Every text slot a profile can name (tests/parity/regions.ts) — and the
 *  Prototype frame's band TEXT (TODO 4.7; never its cost or its P/T, regions
 *  of their own held to the limits alone). */
const TEXT_REGIONS = ["title", "cost", "type", "symbol", "rules", "stat", "second.title", "second.type", "second.rules", "page.title", "page.rules", "prototype.text"] as const;

/**
 * Every entry is a difference between the two renderers that exists TODAY
 * (measured 2026-10-12, CI's runner and macOS alike) — nothing here was
 * introduced or excused by this suite. Bounds: the measured value, and one
 * pixel further out. "Why" says what is seen; where the cause was not traced
 * it says so.
 */
export const KNOWN_DIFFERENCES: readonly KnownDifference[] = [
  {
    name: "hd-text-rise",
    size: "hd",
    cases: /./,
    regions: TEXT_REGIONS,
    metric: "dy",
    min: -4,
    max: -3,
    why:
      "At HD the preview's text sits ABOVE the bake's by 1 to 3 px (1.5 CSS px) — names, type lines, rules and set symbols on most templates (the short M15 creature: name, type line and rules all −3), and the Prototype band's text (TODO 4.7) at its 60 px rung (the five-symbol case's −3; at its 62 px the band reads −1). The 750 px comparison shows the same rise as −1 / −2. How many regions rise by how much moves with the matrix (tmp/parity/report.md is the record; the 2026-10 counts this entry once gave are gone). Seen on every text face; not traced further (the two engines place a line's baseline from the font's metrics independently). The frame, the art, the plates and the band's cost and P/T (regions of their own) do not move with it.",
  },
  {
    name: "750-emblem-title-end",
    size: "750",
    cases: /^emblem\//,
    regions: ["cost"],
    metric: "dx",
    min: -4,
    max: -3,
    why:
      "The emblem's long name (it has no cost: this region is the name band's right end) runs 3 px further LEFT in the preview at 750 px; the two agree across at HD (0). Since layout v75 (TODO 3.37 (d)) both renderers set the shrunk name at the stored HD bake's px halved — 28.5 px here — so it is no longer the 750 bake's own floored size (the +4…+5 this entry measured before, which v75 removed on the left-well title and the 1997 type line): at that one fractional size Satori sets the name a few px WIDER than Chromium. A difference of the two text engines at a half-pixel size; not traced to a constant.",
  },
  {
    name: "750-token-flavour-end",
    size: "750",
    cases: /^m15tokentext\//,
    regions: ["stat"],
    metric: "dx",
    min: -4,
    max: -3,
    why:
      "On the arch token with a text box the last flavour line (italic; it runs into the P/T plate's region) ends 3 px further LEFT in the preview at 750 px: the italic line is narrower there than in the 750 px bake. The P/T digits themselves agree; at HD the region measures 0 across.",
  },
  {
    name: "750-artist-line-end",
    size: "750",
    // (The two arch-token cases of TODO 4.53 draw the same artist line as
    // m15tokentext's: the footer is M15TOKEN's on all four arch frames. The
    // short battle — TODO 5.5 (a)'s case, the one short battle the matrix
    // has — draws it TURNED down the left border. The arch's tall box, TODO
    // 4.55, draws m15tokentext's footer too: +3 / 0 at 750 on both its cases,
    // darwin 2026-10-18. The 1993 LAND frame prints the same `Illus.` line
    // as agclassic — TODO 4.30b's alphaland/g/land-short@white, its first
    // parity case: +3 / −1 at 750 on CI's runner, 2026-12-09. The italic
    // text's small-caps token, m15token/c/token-long@italic-name (v81), draws
    // that same artist line: +3 / 0 at 750, darwin 2026-12-11.)
    cases: /^(agclassic|alphaland|m15tokentext|m15tokentall|m15tokenartifacttall)\/|^m15token\/c\/token-long@(small-caps|italic-name)$|^m15tokenartifact\/u\/token-long@small-caps-lower$|^battle\/w\/battle-short@back$/,
    regions: ["footer"],
    metric: "dx",
    min: 3,
    max: 4,
    why:
      "The artist line (letter-spaced small capitals; `Illus. …` on the 1993 frame) is WIDER in the preview at 750 px: it ends 2 px further right on most cases and 3 px on the 1993 frame (and on the arch token on macOS). At HD the same line is NARROWER in the preview by about 6 px — within the limits there, but the worst tile of most HD cases (56.9). Both renderers start the line at the same x; they disagree about its letter-spacing or advances. Not traced. The short battle's line — the same small capitals turned a quarter turn down the left border (FrameProfile.footerTurn) — sits 3 px further right in the preview at 750 px on CI's runner (2 on macOS; 0 across and 1–2 down at HD); measured 2026-10-16 the same on EVERY short battle, the one-faced ones (battle/w, u and r/battle-short, main's look) as on battle/w/battle-short@back — the back of its own (TODO 5.5 (a)) moves nothing in that band (darwin: footer 2,0 · 2.3 on all four at 750, 2,-1 · 1.8 at HD).",
  },
  // --- TODO 4.9d: the first parity case with the collector line's mark on
  // LINE 1 (no plate). Not introduced by 4.9d: m15's own no-plate collector
  // card (m15/u/instant-short@collector-noplate, 4.9b, no parity pick of its
  // own) measures the same +3 / −1 at 750 and +2 / −2 at HD (darwin,
  // 2026-10-15). --------------------------------------------------------------
  {
    name: "750-collector-mark-line-1",
    size: "750",
    // (…and TODO 4.11 wave 1's 2015 Expedition: a land, no plate, the mark
    // on line 1 of EXPEDITION_BFZ_COLLECTOR's rows — +3 / −1 at 750 and
    // +2 / −1 at HD, darwin 2026-10-22; the 2020 Expedition's long case
    // reads +2 at 750, within the limit.)
    // (…and TODO 4.37's borderless light box: the same card on the light
    // box, the same +3 at 750 — darwin 2026-11-30.)
    cases: /^(m15borderless\/b\/instant-short@stamp-collector-2015|m15borderlesslight\/w\/instant-short@stamp-collector-2015|expeditionlandbfz\/u\/land-short@collector-2015)$/,
    regions: ["stat"],
    metric: "dx",
    min: 3,
    max: 4,
    why:
      "The © slot's pipglyph.com mark on line 1 (a card that draws no plate: its right end at 93.54 %W, inside the P/T slot's region) is NARROWER in the preview at 750 px: the right end agrees, the star starts 3 px further right. At HD the region measures +2 across, within the limit. It is the mark as 4.9b draws it on every collector card without a plate — m15's no-plate instant measures the same +3 — seen here because this is the first parity case whose line-1 mark falls inside a scored region. A width difference of the 750 px bake's mark text, like the other 750-only entries; not traced to a constant.",
  },
  // --- TODO 4.5d: the saga creature's short cases print FIN #36's long type
  // line ("Enchantment Creature — Saga Knight"), which its measured fit
  // shrinks: the first parity cases with a SHRUNK type line on a saga's
  // band. (The plain saga's band is the same width — the saga creature only
  // raises it — and no saga case had a type line long enough to shrink.) ---
  ...(["dx", "mad", "hot"] as const).map(
    (metric): KnownDifference => ({
      name: `750-shrunk-saga-type-line-${metric}`,
      size: "750",
      cases: /^sagacreature\/(w\/saga-short|u\/saga-short@stamp)$/,
      regions: ["type"],
      metric,
      ...(metric === "dx" ? { min: -5, max: -4 } : metric === "mad" ? { min: 32, max: 41 } : { min: 0.26, max: 0.31 }),
      why:
        "The shrunk type line (TODO 4.5d's short saga creature: \"Enchantment Creature — Saga Knight\", set at the stored HD bake's px halved since layout v75) ends 4 px further LEFT in the preview at 750 px — the Satori line is WIDER at that one fractional size, as 750-emblem-title-end's name; the region's difference follows its glyphs (mad 33–39, hot 27–30 %). At HD the same line agrees (0 across, mad ≤ 9). A difference of the two text engines at a half-pixel size, not of the saga creature's band; not traced to a constant.",
    }),
  ),
  {
    name: "750-shrunk-saga-type-line-tile",
    size: "750",
    cases: /^sagacreature\/w\/saga-short$/,
    regions: ["card"],
    metric: "tileMad",
    min: 95,
    max: 97,
    why: "The worst tile of the short white saga creature at 750 px is the shrunk type line's end (750-shrunk-saga-type-line-dx): 95.6, the limit's 95 plus the one tile.",
  },
  // (TODO 3.37's three 750-walker-phyrexian-cost entries struck at layout
  // v61: the walkers' 70 px disc is a whole 35 px at 750, and the preview's
  // row and the bake's now agree there, as 750-cost-row-width's did.)
  // --- TODO 5.11a: the first parity case whose P/T holds a pair that pulls
  // in (Wandering Archaic's printed 4/4). Not introduced by 5.11a: every
  // centred P/T with a kerned pair draws so on main. --------------------------
  {
    name: "hd-kerned-pt-centre",
    size: "hd",
    cases: /^m15mdfcfront\/c\/mdfc-short$/,
    regions: ["stat"],
    metric: "dx",
    min: 5,
    max: 7,
    why:
      "The P/T 4/4 sits 6 px further RIGHT in the preview at HD (2 at 750, within the limit). Beleren kerns `/4` by −271 units (lib/cards/font-metrics.ts statKerning): the browser centres the KERNED run in the plate's box, Satori lays the run out in a box the sum of its advances wide, centres that box and draws the run kerned from its left — so the bake's ink sits half the kerning (−11 px at 86 px, StatSlot.endKerned's own example) left of the preview's. The end-aligned slots correct it in the bake (endKerned); the centred plates do not, on any frame (the same code draws every M15 plate — not measured on another case: no other parity case prints a kerned P/T). A fix moves every stored P/T with a kerned pair — a layout bump, an owner question, not this PR's.",
  },
  {
    name: "hd-kerned-pt-centre-tile",
    size: "hd",
    cases: /^m15mdfcfront\/c\/mdfc-short$/,
    regions: ["card"],
    metric: "tileMad",
    min: 62,
    max: 72,
    tilesIn: "stat",
    why: "The worst tile of the same card is the P/T's (hd-kerned-pt-centre: the digits 6 px apart): 66.8 on macOS, over the 65 limit by that tile alone — scoped to it (`tilesIn`: every tile over the limit touches the P/T's region; one anywhere else fails the run).",
  },
  // --- TODO 4.86: the dungeon with no picture of its maker's prints no
  // artist line (decision Q6), so its © slot's pipglyph.com mark is the
  // footer band's ONLY ink — the first parity cases where it is. Measured
  // the same on darwin and CI's linux (2026-12-16): +3 / 0 at HD, 0 at 750;
  // the own-picture case (its credit in the band) reads 0 / 0. -------------
  {
    name: "hd-dungeon-mark-alone",
    size: "hd",
    // PR 4's two cases (the entry line, the one-line rooms) are floor-only
    // dungeons too: the mark alone in the band, the same +3.
    cases: /^dungeon\/(b\/dungeon-long|c\/dungeon-short|c\/dungeon-short@wide|b\/dungeon-short@entry|u\/dungeon-short@one-line)$/,
    regions: ["footer"],
    metric: "dx",
    min: 3,
    max: 4,
    why:
      "The © slot's pipglyph.com mark (end-aligned at 93.6 %W, MPlantin's slot, the mark's own face) is NARROWER in the preview at HD: the right end agrees within a pixel, the star starts 4 px further right (darwin: ink 1185–1400 in the bake, 1189–1401 in the preview). It is the width difference 750-collector-mark-line-1 describes on the collector line's mark — the same mark text, here at the dungeon's 28.5 px — seen because nothing else is in the band. Not traced to a constant; not the dungeon's own drawing (its names and rooms are inside every limit).",
  },
  // The source-material frame's on-art outline (TODO 4.36): a black outline
  // under white text turns two places the renderers set a text differently
  // on EVERY frame into regions over their limits — never the outline's
  // own shape (the @print and @symbols cases are inside every limit).
  ...SOURCE_MATERIAL_KNOWN_DIFFERENCES,
];

/**
 * Differences that are INSIDE the limits and still not noise (TODO 3.37):
 * systematic, described, and recorded on every case they name. Nothing
 * judges a run by them — the baseline already holds each of these offsets
 * to ±1 px and the limit is one step past them — but the unit run
 * (parity-matrix.test.ts) fails when a named case no longer records the
 * offset: fixed means struck, like a known difference.
 */
export const WITHIN_LIMIT_DIFFERENCES: readonly KnownDifference[] = [
  {
    name: "750-zoomed-art-right",
    size: "750",
    cases: ZOOMED_ART_CASES,
    regions: ["art"],
    metric: "dx",
    min: 1,
    max: 2,
    why: ZOOMED_ART_WHY,
  },
  {
    name: "hd-zoomed-art-right",
    size: "hd",
    cases: ZOOMED_ART_CASES,
    regions: ["art"],
    metric: "dx",
    min: 1,
    max: 2,
    why: ZOOMED_ART_WHY,
  },
];

/** How far a measurement may be from its recorded baseline. */
export const BASELINE_MARGIN = {
  /** dx and dy, px, either way. */
  shift: 1,
  mad: (recorded: number) => recorded * 1.5 + 2,
  hot: (recorded: number) => recorded * 1.5 + 0.03,
  cardMad: (recorded: number) => recorded * 1.3 + 0.5,
  /** One tile against its recorded step's upper bound. */
  tileMad: (recorded: number) => recorded * 1.3 + 4,
} as const;

/** A tile's mad as ONE character of the baseline: steps of TILE_STEP, the
 *  last step open-ended. */
const TILE_STEP = 2;
const TILE_DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const encodeTile = (mad: number) => TILE_DIGITS[Math.min(TILE_DIGITS.length - 1, Math.floor(mad / TILE_STEP))];
/** The upper bound of a recorded tile's step — none for the last, OPEN-ENDED
 *  step ("z": 70 or more). The file cannot say how far past 70 such a tile
 *  was, so the baseline holds it to nothing; the limit layer does
 *  (LIMITS.tileMad — 95 at 750, 65 at HD, both under "z"'s old reading — or
 *  a bounded `tileMad` known difference). Read as 72 it allowed
 *  72 × 1.3 + 4 = 97.6 whatever had been recorded: a tile measured over
 *  that failed its own fresh baseline on every run (the source-material
 *  floor case's 98.3 on linux, TODO 4.36). */
const decodeTile = (digit: string) => {
  const step = TILE_DIGITS.indexOf(digit);
  return step === TILE_DIGITS.length - 1 ? Number.POSITIVE_INFINITY : (step + 1) * TILE_STEP;
};

/** One case at one size as the baseline records it (one line of
 *  tests/parity/baseline/<platform>/<case>.json): per region
 *  [dx, dy, mad, hot]; the card's [mad, hot]; every tile's mad as one
 *  character (rows joined). */
export type BaselineCase = {
  regions: Record<string, [number, number, number, number]>;
  card: [number, number];
  tiles: string;
};

const round = (value: number, digits: number) => Number(value.toFixed(digits));

export function baselineKey(m: Pick<Measured, "id" | "size">): string {
  return `${m.id}@${m.size}`;
}

export function toBaselineCase(m: Measured): BaselineCase {
  return {
    regions: Object.fromEntries(
      Object.entries(m.regions).map(([name, r]) => [name, [r.dx, r.dy, round(r.mad, 1), round(r.hot, 3)] as [number, number, number, number]]),
    ),
    card: [round(m.card.mad, 2), round(m.card.hot, 3)],
    tiles: m.tiles.mads.map(encodeTile).join(""),
  };
}

export type OverLimit = { region: string; metric: Metric; value: number; limit: number };

/** Layer 1: every measurement of a case that is over a LIMIT. */
export function overLimits(m: Measured): OverLimit[] {
  const limits = LIMITS[m.size];
  const out: OverLimit[] = [];
  for (const [region, r] of Object.entries(m.regions)) {
    if (Math.abs(r.dx) > limits.shift) out.push({ region, metric: "dx", value: r.dx, limit: limits.shift });
    if (Math.abs(r.dy) > limits.shift) out.push({ region, metric: "dy", value: r.dy, limit: limits.shift });
    if (r.mad > limits.mad) out.push({ region, metric: "mad", value: r.mad, limit: limits.mad });
    if (r.hot > limits.hot) out.push({ region, metric: "hot", value: r.hot, limit: limits.hot });
  }
  if (m.card.mad > limits.cardMad) out.push({ region: "card", metric: "cardMad", value: m.card.mad, limit: limits.cardMad });
  if (m.tile.mad > limits.tileMad) out.push({ region: "card", metric: "tileMad", value: m.tile.mad, limit: limits.tileMad });
  return out;
}

/** The known differences that name this over-limit measurement at all. */
export function knownFor(m: Pick<Measured, "id" | "size">, over: Pick<OverLimit, "region" | "metric">): KnownDifference[] {
  return KNOWN_DIFFERENCES.filter(
    (k) => k.size === m.size && k.metric === over.metric && k.regions.includes(over.region) && k.cases.test(m.id),
  );
}

const fmt = (metric: Metric, value: number) =>
  metric === "dx" || metric === "dy" ? `${value > 0 ? "+" : ""}${value} px` : metric === "hot" ? `${(value * 100).toFixed(1)} %` : value.toFixed(1);

/** The tiles of a case over the tileMad limit, each touching the region
 *  `name` (its rect from the case) — false when the run has no rect for it. */
function tilesOverLimitIn(m: Measured, name: string): boolean {
  const r = m.rects?.[name];
  if (!r) return false;
  const limit = LIMITS[m.size].tileMad;
  const width = m.tiles.cols * m.tiles.tile;
  const height = (width * m.tiles.rows) / m.tiles.cols;
  return m.tiles.mads.every((mad, i) => {
    if (mad <= limit) return true;
    const x = (i % m.tiles.cols) * m.tiles.tile;
    const y = Math.floor(i / m.tiles.cols) * m.tiles.tile;
    return x + m.tiles.tile > r.x * width && x < (r.x + r.w) * width && y + m.tiles.tile > r.y * height && y < (r.y + r.h) * height;
  });
}

/** Whether the known difference `k` (one knownFor names) covers this
 *  over-limit measurement: inside its bounds, and — for a `tilesIn` entry —
 *  every tile over the limit inside its region. */
export function knownCovers(k: KnownDifference, m: Measured, over: Pick<OverLimit, "metric" | "value">): boolean {
  if (over.value < k.min || over.value > k.max) return false;
  return !(over.metric === "tileMad" && k.tilesIn) || tilesOverLimitIn(m, k.tilesIn);
}

/** Layers 1 + 2: the over-limit measurements no known difference covers. */
export function limitFailures(m: Measured): string[] {
  const out: string[] = [];
  for (const over of overLimits(m)) {
    const known = knownFor(m, over);
    if (known.some((k) => knownCovers(k, m, over))) continue;
    const limit = over.metric === "dx" || over.metric === "dy" ? `±${over.limit} px` : fmt(over.metric, over.limit);
    out.push(
      known.length
        ? `${over.region}: ${over.metric} ${fmt(over.metric, over.value)} is outside the known difference "${known[0].name}" (${fmt(over.metric, known[0].min)} … ${fmt(over.metric, known[0].max)}; limit ${limit})`
        : `${over.region}: ${over.metric} ${fmt(over.metric, over.value)} is over the limit (${limit}) and no known difference names it`,
    );
  }
  return out;
}

/** The named regions a tile at (x, y) px touches — for the failure text. */
function regionsAt(m: Measured, x: number, y: number): string {
  const width = m.tiles.cols * m.tiles.tile;
  const height = (width * m.tiles.rows) / m.tiles.cols;
  const names = Object.keys(m.rects ?? {}).filter((name) => {
    const r = m.rects![name];
    return x + m.tiles.tile > r.x * width && x < (r.x + r.w) * width && y + m.tiles.tile > r.y * height && y < (r.y + r.h) * height;
  });
  return names.length ? names.join("+") : "no named region";
}

/** Layer 3: the measurements that left their recorded baseline. */
export function baselineFailures(m: Measured, base: BaselineCase | undefined): string[] {
  if (!base) return [`not in tests/parity/baseline/ for this platform — record it (npm run test:parity -- --update; CI's half: tests/parity/README.md)`];
  const out: string[] = [];
  const margin = BASELINE_MARGIN;
  for (const [region, r] of Object.entries(m.regions)) {
    const b = base.regions[region];
    if (!b) {
      out.push(`${region}: a region the baseline has not got — record it`);
      continue;
    }
    const [dx, dy, mad, hot] = b;
    if (Math.abs(r.dx - dx) > margin.shift || Math.abs(r.dy - dy) > margin.shift) {
      out.push(`${region}: the preview sits at ${r.dx},${r.dy} px against the bake — it was ${dx},${dy} (±${margin.shift})`);
    }
    if (r.mad > margin.mad(mad)) out.push(`${region}: mad ${r.mad.toFixed(1)} — it was ${mad} (at most ${margin.mad(mad).toFixed(1)})`);
    if (r.hot > margin.hot(hot)) out.push(`${region}: hot ${(r.hot * 100).toFixed(1)} % — it was ${(hot * 100).toFixed(1)} % (at most ${(margin.hot(hot) * 100).toFixed(1)} %)`);
  }
  if (m.card.mad > margin.cardMad(base.card[0])) {
    out.push(`card: mad ${m.card.mad.toFixed(2)} — it was ${base.card[0]} (at most ${margin.cardMad(base.card[0]).toFixed(2)})`);
  }
  if (typeof base.tiles !== "string" || base.tiles.length !== m.tiles.mads.length) {
    out.push("card: the baseline's tile grid is not this run's — record it");
    return out;
  }
  // The tiles that left their recorded step: the worst few, by how far.
  const moved = m.tiles.mads
    .map((mad, i) => ({ mad, i, most: margin.tileMad(decodeTile(base.tiles[i])) }))
    .filter((t) => t.mad > t.most)
    .sort((a, b) => b.mad - b.most - (a.mad - a.most));
  if (moved.length) {
    const where = moved
      .slice(0, 4)
      .map((t) => {
        const x = (t.i % m.tiles.cols) * m.tiles.tile;
        const y = Math.floor(t.i / m.tiles.cols) * m.tiles.tile;
        return `${x},${y} (${regionsAt(m, x, y)}: ${t.mad.toFixed(1)}, at most ${t.most.toFixed(1)})`;
      })
      .join("; ");
    out.push(`tiles: ${moved.length} of ${m.tiles.mads.length} differ more than recorded — ${where}`);
  }
  return out;
}

/** Everything wrong with one case. `base` is null on a platform the baseline
 *  has no section for (layers 1 and 2 still hold). */
export function judge(m: Measured, base: BaselineCase | undefined | null): string[] {
  return [...limitFailures(m), ...(base === null ? [] : baselineFailures(m, base))];
}

/** The known differences no measurement of a FULL run needs any more. */
export function staleKnownDifferences(run: readonly Measured[]): KnownDifference[] {
  return KNOWN_DIFFERENCES.filter(
    (k) => !run.some((m) => overLimits(m).some((over) => knownFor(m, over).includes(k) && knownCovers(k, m, over))),
  );
}
