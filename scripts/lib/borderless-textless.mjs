// ---------------------------------------------------------------------------
// The BORDERLESS TEXTLESS frame (TODO 4.37's "Textless", resolving 4.35 (a);
// owner approval 2026-12-01) — what the prints measured, as DATA, and the
// pass that tones Card Conjurer's 'Textless Generic Showcase' onto them
// (scripts/lib/cc-frames.mjs CC_TEMPLATES.m15borderlesstextless). No scan is
// read by a build: the numbers below are the recipe.
//
// Card Conjurer's pack (packTextlessGenericShowcase.js @2fcddba, frames
// bucket only) is the dark borderless frame's geometry with no text box: the
// borderless title bar (rows 85–236), a type bar that IS that title bar moved
// down 1612 px (rows 1697–1848: every pixel inside the bar's columns the
// title bar's, but a 1–6 px anti-aliasing difference down the right cap), a
// see-through strip under it inside a coloured outline (1849–1947), the black
// bottom bar from row 1948, and the dark frame's fins up the side edges from
// row 1652. Its bars are a translucent face (α 229, the gold's 230) in the
// colour — the rim's own red, blue, green; a beige grey on the white, the
// silver's grey on the artifact frame — inside a coloured rim between black
// outlines.
//
// Measured 2026-12-01 on Scryfall's PNGs (745 × 1040) resampled to 1500 ×
// 2100 (measuring only; nothing committed). Scryfall's borderless textless
// spells are 15 printings of five designs, each its own (`is:textless
// border:borderless`, the basics, tokens and posters aside): the Star Trek
// headliner autograph cards TRK #1701–1706 / #1701D (7), the Avatar neon
// showcase TLA #359–362 (4), the Infinity Stones MSH #385 / SPM #242 (2), the
// serialized Chocobo FIN #551f and the Miku Command Tower SLD #806. None is
// Card Conjurer's drawing; what they share is what the recipe moves the
// drawing onto:
//   • the TITLE BAR where the pack and the dark borderless frame draw it (the
//     bar's rims on TRK #1701 / #1702 / #1704 and TLA #360 at 84–88 and
//     226.5–234.5 px; the pack's 89–99 and 222–232) — kept;
//   • the TYPE BAR 32 px LOWER than the pack draws it: the bar's two rims
//     (the colour bands, read across x 560–640) at 1737–1741 / 1868–1872.5 px
//     on the six coloured Star Trek cards, 1739 / 1873–1874 on the four
//     Avatar cards, 1733 / 1863.5 on MSH #385 — the pack's rims centre on
//     1706 and 1839: +31…+35 / +29…+35 on those ten, +27 / +24.5 on the Mind
//     Stone; SPM #242 (+15) and FIN #551f (−2.5) are the outliers. The median
//     is +32, and the bar keeps its height (130–134 px rim to rim on print,
//     133 in the pack);
//   • NO see-through strip under the type bar and NO fins: the art runs down
//     to the black bar between the type bar and it (TRK, MSH, SPM: the bar's
//     top edge straight at 1945–1947 / 1960 / 1955 px, the pack's 1948; the
//     Avatar and Chocobo cards run their art to the card's foot);
//   • DARK bars with the colour on the rims, never a face in the colour: the
//     bars' faces read 33–73 luma at the card on the Star Trek cards whatever
//     their colour (Kirk's red 54 / 45 / 46, Spock's blue 77 / 62 / 54, Data's
//     blue 45 / 30 / 30, Janeway's green 68 / 53 / 58), 63 and 14 on the two
//     Stones (their rims gold), 47 on the Chocobo — the median 47. The Avatar
//     cards' faces are translucent and tinted by their art (their neon design);
//   • the P/T plate hanging under the type bar's right end (TRK x 1169–1421 ×
//     1871–1985, TLA 1162–1420 × …1977, FIN 1176–… × 1850–1960): a dark face
//     inside a rim in the colour — the dark borderless frame's own plates
//     (`m15borderlessartifact/pt`, at its box 1146–1420 × 1861–2001), not the
//     pack's textured nickname plates;
//   • the stamp's oval on the black bar's top edge, the bar raised into a
//     dome round it (TRK, MSH, SPM; the borderless frames' arch, lifted from
//     these masters by scripts/build-borderless-stamp.mjs), and the collector
//     line in the black bar where every borderless frame prints it.
// ---------------------------------------------------------------------------

/** The pack draws its type bar as its title bar moved down this far (rows
 *  85–236 → 1697–1848). */
export const CC_TITLE_TO_TYPE_DY = 1612;
/** …and the prints draw it this much lower still (the median of the rims'
 *  offsets, above). */
export const PRINT_TYPE_BAR_DY = 32;
/** The recipe's type bar: the pack's title bar moved down 1644 px (rows
 *  85–236 → 1729–1880). lib/cards/template-layout.ts
 *  BORDERLESS_TEXTLESS_TYPE_BAR_DY_PX moves the type line with it (a unit
 *  test holds them together). */
export const BORDERLESS_TEXTLESS_TYPE_DY = CC_TITLE_TO_TYPE_DY + PRINT_TYPE_BAR_DY;

/** The rows the recipe erases from the pack's frame (CC's own erase,
 *  destination-out): from under the title bar's outline to the black bar —
 *  the pack's type bar, the strip under it and the fins (from row 1652) —
 *  so the art shows there, as on the prints. */
export const BORDERLESS_TEXTLESS_ERASE_ROWS = Object.freeze([237, 1948]);
/** The first row of the black bottom bar (the pack's, kept 1:1). */
export const BORDERLESS_TEXTLESS_BAR_TOP = 1948;
/** The bars' rows in the finished master: the title bar and the moved type
 *  bar (each the pack's rows 85–236 with its anti-aliased edges). */
export const BORDERLESS_TEXTLESS_BAR_ROWS = Object.freeze([
  Object.freeze([85, 237]),
  Object.freeze([85 + BORDERLESS_TEXTLESS_TYPE_DY, 237 + BORDERLESS_TEXTLESS_TYPE_DY]),
]);

/** The bars' translucent face (the pack's α 229 — the gold's 230 — the
 *  only paint in the bars that isn't opaque: the rims and outlines are
 *  α 255, their outer anti-aliasing black). A pixel at or under FACE_ALPHA is
 *  all face; between it and 255 the share falls to 0 (the face's edge into
 *  the black outline). */
export const FACE_ALPHA = 230;

/** The prints' dark face (above: the Star Trek cards' faces read 33–73 luma
 *  at the card, their median 47, over art that shows through about a tenth
 *  of the pack's α 229 face) — one dark warm grey on every key: no print
 *  tints the face with the card's colour. */
export const PRINT_FACE = Object.freeze([44, 39, 40]);

/** Each key's face as the pack paints it (the per-channel median of the
 *  title bar's face, x 300–1200 × rows 130–199, on the pack's file): `c`
 *  is the 'Artifact Frame' (A), the silver rim every colourless printing of
 *  the textless frames wears. */
export const CC_FACE = Object.freeze({
  w: Object.freeze([175, 164, 145]),
  u: Object.freeze([0, 117, 190]),
  b: Object.freeze([39, 38, 36]),
  r: Object.freeze([239, 56, 39]),
  g: Object.freeze([0, 123, 67]),
  m: Object.freeze([130, 108, 64]),
  c: Object.freeze([154, 154, 154]),
});

/** At most this much lighter than the face a pixel stays (the bevel's light
 *  rows: the luma tone's cap, toneSourceRegions' `mode: "luma"`). */
export const FACE_HIGHLIGHT_CAP = 1.25;

const luma709 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** The share of a pixel that is the bars' face, by its alpha (0 on a
 *  transparent or an opaque pixel). */
export function faceShare(alpha) {
  if (alpha === 0 || alpha >= 255) return 0;
  if (alpha <= FACE_ALPHA) return 1;
  return (255 - alpha) / (255 - FACE_ALPHA);
}

/**
 * The bars toned onto the prints, in place, on a finished 8-bit RGBA master
 * (the recipe's masterPass, every key alike): in the bars' rows, each pixel
 * of the translucent face goes to PRINT_FACE scaled by its luminance against
 * the key's CC_FACE (the bevel's light and dark rows keep their shading, the
 * light ones at most FACE_HIGHLIGHT_CAP over), blended by its face share;
 * the rims, the outlines and every other pixel as the pack drew them. Alpha
 * untouched. Returns what it did, for the importer's log.
 */
export function toneBorderlessTextlessBars(buf, width, height, key) {
  const from = CC_FACE[key];
  if (!from) throw new Error(`toneBorderlessTextlessBars: no face for key ${JSON.stringify(key)}`);
  if (buf.length !== width * height * 4) throw new Error(`toneBorderlessTextlessBars: the master is not ${width}×${height} RGBA`);
  const fromLuma = luma709(...from);
  let toned = 0;
  for (const [y0, y1] of BORDERLESS_TEXTLESS_BAR_ROWS) {
    if (y1 > height) throw new Error(`toneBorderlessTextlessBars: rows ${y0}–${y1} past the master's ${height}`);
    for (let y = y0; y < y1; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const o = (y * width + x) * 4;
        const w = faceShare(buf[o + 3]);
        if (w === 0) continue;
        const k = Math.min(FACE_HIGHLIGHT_CAP, luma709(buf[o], buf[o + 1], buf[o + 2]) / fromLuma);
        for (let c = 0; c < 3; c += 1) {
          const target = Math.min(255, PRINT_FACE[c] * k);
          buf[o + c] = Math.min(255, Math.max(0, Math.round(buf[o + c] + (target - buf[o + c]) * w)));
        }
        toned += 1;
      }
    }
  }
  // The erase (destination-out) leaves the erased paint's colour under α 0;
  // the pack's own clear pixels are 0, 0, 0, 0 — so are these.
  let cleared = 0;
  for (let o = 0; o < buf.length; o += 4) {
    if (buf[o + 3] !== 0 || (buf[o] | buf[o + 1] | buf[o + 2]) === 0) continue;
    buf[o] = 0;
    buf[o + 1] = 0;
    buf[o + 2] = 0;
    cleared += 1;
  }
  return `the bars' face toned onto print's dark ${PRINT_FACE.join(", ")} from ${from.join(", ")} (${toned} px); ${cleared} clear px' colour zeroed`;
}

/** How provenance describes the pass. */
export const BORDERLESS_TEXTLESS_PASS_NOTE = `the bars' translucent face (α ≤ ${FACE_ALPHA}, the share falling to 0 at α 255) toned by its luminance onto the prints' dark face ${PRINT_FACE.join(", ")} from each key's CC face (CC_FACE), the light bevel rows at most × ${FACE_HIGHLIGHT_CAP}; the rims, outlines, bottom bar and alpha as Card Conjurer drew them; every clear pixel's colour 0, 0, 0 (the erase leaves the erased paint's colour under α 0) (scripts/lib/borderless-textless.mjs)`;
