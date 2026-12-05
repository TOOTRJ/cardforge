// ---------------------------------------------------------------------------
// The mutate frame (TODO 4.7's mutate; owner 2026-12-04, 13 answers) — what
// the printed cards measured, as DATA, and the recipe's parameters. No scan
// and no Card Conjurer file is read by any build: these numbers are the
// record (as scripts/lib/station-2025.mjs holds the station frame's).
//
// Read 2026-12-04 (design-backup/mutate/research): the 60 paper printings of
// the 2020 bordered design (IKO 30, C20 4 + the oversized #12, the Ikoria
// promos 20, PL22 #3, DMC #154 / #163, MOC #275, PLST IKO-47) — Scryfall PNG
// scans (745 x 1040) resampled to 1500 x 2100 with lanczos3. Every figure is
// HD px on a 1500 x 2100 card, in the published M15 master's rows.
//
// THE MASTERS ARE PIPGLYPH'S OWN DERIVATION from the published M15 masters:
// the 2020 design IS the M15 frame (title bar, art window, type bar, box,
// pinlines, plate, stamp notch and collector line within 0–3 px of
// m15/<key> on every print aligned) with three changes —
//   1. the TYPE BAR is see-through (the art runs on under it);
//   2. the top of the text box is the MUTATE BAND, see-through too;
//   3. under the band, the box opens again with its own top shadow (the
//      SEPARATOR: print's dark line, 3–5 px, the box's paper below).
// Card Conjurer's 'Mutate' pack (8 masters, on its OLDER M15 drawing: the
// title bar ~5 px and the lower half 1–2 px off the published masters) puts
// the band and the separator in the same rows (its line 1582–1585; print's
// darkest row 1584 median, 1583.0–1585.8 on the 26 prints whose box edge
// reads cleanly) and both see-through parts at alpha 191 / 192 (0.75):
// owner answer 5 keeps 0.75 for both (print reads the band 0.76, median of
// 35; the type bar's estimate was too noisy to move it).
// ---------------------------------------------------------------------------

export const MUTATE_RECIPE = {
  templates: {
    // w u b r g m + the ten gold-split pairs (m15/<pair>: IKO's six
    // two-colour uncommons print M15's gold-split dress — #178 bg, #194 ur,
    // #196 wb, #199 / #213 gu, #202 rw; the other four pairs, by eye) and
    // the colourless key from the silver ARTIFACT frame (owner answer 8: no
    // colourless mutate card is printed; an artifact creature would wear it).
    m15mutate: {
      keys: ["w", "u", "b", "r", "g", "m", "c"],
      pairs: ["wu", "ub", "br", "rg", "gw", "wb", "ur", "bg", "rw", "gu"],
      from: { default: "m15", c: "m15artifact" },
    },
  },
  /** The type bar: rows inside its black outline, flood-filled from its
   *  middle (`seed`) through pixels lighter than `inkLuma` and outside the
   *  frame field; alpha → 255 − (255 − round(255 × opacity)) × ramp, the
   *  ramp rising from 0 at the bar's edge to 1 at `rampPx` inside it (Card
   *  Conjurer's bar: 246 at the top bevel, 191 eight rows in). */
  typeBar: { rows: [1183, 1302], seed: { x: 750, y: 1240 }, inkLuma: 70, opacity: 0.75, rampPx: 8, expectArea: null },
  /** The text box's interior (inside its pinline, the station recipe's
   *  rect: read off the masters). */
  box: { left: 110, right: 1390, top: 1314, bottom: 1937 },
  /** The mutate band: the box's rows from its top to `bottom`, alpha × opacity. */
  band: { bottom: 1581, opacity: 0.75 },
  /** The separator: the box's own top rows (its shadow, `rows`) painted again
   *  from `top`, opaque — print's dark line after the band, every pixel the
   *  published master's. The box below is the master's from `top` + the
   *  rows' count. */
  separator: { rows: [1314, 1321], top: 1582 },
};

/** What the prints measured (design-backup/mutate/research/data). */
export const MUTATE_MEASURED = {
  measured:
    "2026-12-04, the 60 paper printings of the 2020 bordered design + Card Conjurer's 'Mutate' pack at the pinned commit; Scryfall PNG 745 x 1040 resampled to 1500 x 2100 (lanczos3)",
  geometry: {
    /** Name bar, art window sides, type bar, box columns: M15's (aligned on
     *  19 prints: title dx −2..+3, window left 0..+2, type bar dy +0..+3). */
    m15: "within 0–3 px",
    /** The art window's black line under the picture: M15's (1166–1169). */
    windowBottom: 1166,
    typeBar: [1185, 1300],
    bandTop: 1314,
    /** The separator's darkest row, mapped through the type bar's black line
     *  (M15 1302) and the box's bottom edge (M15 1937.5): median of the 26
     *  prints whose box edge reads cleanly. */
    separatorCentre: 1584.1,
    boxBottom: 1937,
  },
  text: {
    /** The band always holds the mutate line in 4 lines; band and box are
     *  set at ONE size on every print (line pitch 56–63 px, mostly 60). */
    bandLines: 4,
    pitchPx: { min: 56, max: 63, mode: 60 },
    /** Ink columns: M15's (131–1373). */
    inkLeft: 131,
    inkRight: 1373,
    bandFirstAscender: 1340,
    bandLastBaseline: 1562,
  },
  opacity: { band: 0.76, typeBar: "0.94, noisy (art at the window's foot is not the art under the bar)" },
};
