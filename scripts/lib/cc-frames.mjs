// ---------------------------------------------------------------------------
// cc-frames.mjs — the pure half of the Card Conjurer importer
// (scripts/import-cc-frames.mjs; frames plan 4.3). Which Card Conjurer pack
// files make each PipGlyph template × colour, and the pixel operations that
// flatten them into our master format. Unit-tested
// (tests/unit/frames/cc-importer.test.ts); no I/O here.
//
// Source: the Investigamer/cardconjurer fork at a PINNED commit. Card
// Conjurer's own site was shut down after a Wizards of the Coast
// cease-and-desist (Nov 2022) and the fork carries no licence file, so the
// converted frames are NEVER committed to this public repo: they go to the
// frames storage bucket (docs/FRAMES.md) and lib/cards/frame-sources.json
// records exactly which source files made each one.
// ---------------------------------------------------------------------------

// The one card corner (TODO 3.26). Import-free .ts, loaded through Node's
// type stripping like import-cc-frames.mjs's edge-contract import.
import { applyCardCornerMask, cardCornerRadiusPx } from "../../lib/cards/card-corner.ts";
import { M15_HOLO_STAMP_OVAL, UB_STAMP_HOLE, roundTriangleDistance } from "../../lib/cards/holo-stamp.ts";
import { GOLD_2003_NARROW_PAIRS, PAIR_RAMPS, TWO_COLOR_PAIRS, pairSides, rampName, rampShare } from "./pair-ramp.mjs";
import { describeRegionTones, regionGain, stretchRange } from "./print-cut.mjs";
import { SEVENTH_BOX_BY_COLOUR, SEVENTH_TONES, retroGoldCut, seventhCut } from "./seventh-1997.mjs";
import { REPRINT_TONES, reprintCut } from "./seventh-reprint.mjs";
import { EIGHTH_MASTER_OF, EIGHTH_PLATE_TONES, eighthPrintRecipe } from "./eighth-2003.mjs";
import { FUTURE_MASTER_OF, flattenFutureRim, futureMasterPass, futurePrintRecipe } from "./future-2007.mjs";
import { FUTURE_REPRINT_MASTER_OF, futureReprintPrintRecipe } from "./future-2024.mjs";
import { NYX_CC_TEXT_BOX_ROWS, NYX_CC_TYPE_BAR_ROWS, NYX_TEXT_BOX_ALPHA, NYX_TYPE_BAR_ALPHA, toneNyxMaster } from "./nyx-tone.mjs";
import { NYX_RIM_TONES, toneNyxRim } from "./nyx-frame.mjs";
import {
  BORDERLESS_TEXTLESS_ERASE_ROWS,
  BORDERLESS_TEXTLESS_PASS_NOTE,
  BORDERLESS_TEXTLESS_TYPE_DY,
  toneBorderlessTextlessBars,
} from "./borderless-textless.mjs";

// The piecewise-linear re-cut and the region tone with an offset (TODO
// 4.10a): scripts/lib/print-cut.mjs, re-exported for the importer and tests.
export { clearWindowHalo, cutMaps, piecewiseMap, recutPiecewise, recutPlane, regionGain, squareCornersOnBlack, stretchRange, toneRegions } from "./print-cut.mjs";
export { seventhRegions } from "./seventh-1997.mjs";
export { eighthRegions } from "./eighth-2003.mjs";
export { futureRegions } from "./future-2007.mjs";

export const CC_REPO = "Investigamer/cardconjurer";
/** Pinned so a rerun reproduces the same pixels; bump deliberately. */
export const CC_COMMIT = "2fcddba8966156d484cedf54d8214996748dd5e1";
export const CC_RAW = `https://raw.githubusercontent.com/${CC_REPO}/${CC_COMMIT}`;

export const OUT_W = 1500;
export const OUT_H = 2100;
/** The masters' corner radius: the one card corner (TODO 3.26), 4.3 % of
 *  the short side = 64.5 px, never rounded (it was Math.round(1500 × 0.026)
 *  = 39 before). CC's frames have opaque black corners; ours are
 *  transparent. The bake cuts the same corner, so a master and a bake agree
 *  pixel for pixel. */
export const CORNER_RADIUS = cardCornerRadiusPx(OUT_W, OUT_H);
/** Same encode as scripts/generate-frame-webp.mjs. */
export const WEBP = { quality: 90, effort: 6 };

export const COLORS = ["w", "u", "b", "r", "g", "c", "m"];

const NEW = "img/frames/m15/new";
const REG = "img/frames/m15/regular";
const SNOW = "img/frames/m15/new/snow";
const DEVOID = "img/frames/m15/devoid";
const PW = "img/frames/planeswalker/regular";
/** CC's 'Tall' planeswalker pack (TODO 4.7's tall walker): m15pwtall. */
const PW_TALL = "img/frames/planeswalker/tall";
const PW_TALL_PACK = "packPlaneswalkerTall.js 'Tall' (groupPlaneswalker.js:5)";
/** CC's 'Extended Art' planeswalker pack (TODO 4.5b b2): extendedartpw. */
const PW_EXTENDED = "img/frames/planeswalker/boxTopper";
const PW_EXTENDED_PACK = "packPlaneswalkerBoxTopper.js 'Extended Art' (groupPlaneswalker.js:4)";
const TOKEN = "img/frames/token/m15/textless";
/** CC 'Regular (Bordered M15)' — the 2014–19 arch token with a text box
 *  (packTokenRegularM15.js; TODO 4.49 (b)). */
const TOKEN_REG = "img/frames/token/m15/regular";

/** A layer: a frame image, optionally shown only through a mask (its alpha),
 *  optionally at reduced opacity. */
const layer = (src, mask, opacity) => ({ src, ...(mask ? { mask } : {}), ...(opacity !== undefined ? { opacity } : {}) });
/** A layer whose alpha is LIFTED by `gain` (> 1) and clamped at 1 — a
 *  see-through master's rim made opaque with its anti-aliased edges kept in
 *  proportion (4.33's colourless walker: the pack's rim is α 234, so ×255/234
 *  takes it, and its join with the bottom bar, to 1). */
const lifted = (src, gain) => ({ src, gain });
/** A layer shown everywhere EXCEPT through a mask — how a borderless key
 *  drops a pack's Border mask (4.39). The mask is a region the frame image
 *  itself paints (its black ring), so the mask's COVERAGE is subtracted
 *  (alpha − mask alpha), not multiplied out: see compositeLayers. */
const outside = (src, mask) => ({ src, mask, invert: true });
/** A layer that REPLACES what is under it through a mask (4.34): where the
 *  mask covers, the layer's pixels stand instead of the ones below, not on
 *  top of them — a tinted box over a dark one would otherwise read darker
 *  than either. See compositeLayers. */
const replacing = (src, mask, extra = {}) => ({ src, mask, replace: true, ...extra });
/** A layer that RECOLOURS the layers below it and keeps their alpha (4.33's
 *  gold walker): through `mask`, at `opacity`, and weighted by a ramp of
 *  the layer's OWN luminance — 0 at or below `lumaRamp[0]`, 1 from
 *  `lumaRamp[1]` — so the layer's bright ground shows and its darker veins
 *  let the colour below through. Its alpha counts relative to the alpha
 *  below (as opaque as what is below = full weight), so a see-through bar
 *  (the tall walker's α 0.85 faces) is recoloured, never made more opaque.
 *  See compositeLayers. */
const recolour = (src, mask, { opacity, lumaRamp }) => ({ src, mask, recolour: true, opacity, lumaRamp });

/** The planeswalker loyalty shield's box on the 1500×2100 master: CC's
 *  maskLoyalty.png covers x 1197–1430, y 1844–1991 after the Lanczos
 *  downscale; padded so no anti-aliased edge is clipped. The M15PW
 *  profile's loyalty plateRect is this box in percent (a unit test keeps
 *  them in step). */
export const SHIELD_BOX = { x: 1194, y: 1841, width: 240, height: 154 };

/** Regular M15 P/T plates (CC keeps one set for regular, snow and tokens). */
const REG_PT = Object.fromEntries(COLORS.map((k) => [k, `${REG}/m15PT${k.toUpperCase()}.png`]));
const ARTIFACT_PT = { ...REG_PT, c: `${REG}/m15PTA.png` };
/** The Vehicle plate (TODO 4.5c): Card Conjurer's one brown `m15PTV.png`
 *  (381 × 209) under every colour key — every printed Vehicle wears it
 *  whatever its colour (cardFrameProperties: `pt = 'V'` for a type line
 *  that says Vehicle; 67 of 68 prints read, KLD 2016 → 2026). */
export const VEHICLE_PT_FILE = `${REG}/m15PTV.png`;
const VEHICLE_PT = Object.fromEntries(COLORS.map((k) => [k, VEHICLE_PT_FILE]));
/**
 * The Vehicle plate toned onto the prints (owner 2026-10-12): Card
 * Conjurer's plate is a saturated orange-brown — its face reads 110 / 73 /
 * 30 where the prints' median is 123 / 91 / 67 (52 plain black-bordered
 * Vehicles, KLD 2016 → 2026, the same box at HD: x 1165–1185, y 1915–1955).
 * A per-channel gain would need × 2.23 on blue and turns the bevel's light
 * rim lavender, so the tone keeps every pixel's hue: its colour is pulled
 * toward its own luminance (`saturation`) and the whole lifted (`luma`) —
 * out = luma × (L + saturation × (p − L)), L = Rec. 709 luminance — the
 * least-squares fit of the CC face onto the prints' (116 / 89 / 64 after,
 * measured in the same box: within 7 of the median on every channel).
 * Alpha untouched.
 */
export const VEHICLE_PLATE_TONE = Object.freeze({ luma: 1.235, saturation: 0.552 });
/** A plate tone on raw RGBA, in place (see VEHICLE_PLATE_TONE). */
export function tonePlateRgba8(data, { luma, saturation }) {
  for (let o = 0; o < data.length; o += 4) {
    const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    for (let c = 0; c < 3; c += 1) data[o + c] = Math.max(0, Math.min(255, Math.round(luma * (l + saturation * (data[o + c] - l)))));
  }
  return data;
}
/** A recipe letter → its file for a Vehicle: the bronze 'Vehicle Frame'
 *  where the artifact recipe names the artifact frame (`a`), the accurate
 *  M15 pack's file for every other letter. */
const vehicleFrameFile = (letter) => (letter === "a" ? `${NEW}/v.png` : m15FrameFile(letter));
/** The Nyx pack's folder (TODO 4.7; packM15NyxNew.js): seven whole masters,
 *  w u b r g m a, on the accurate M15 pack's geometry and masks. */
export const NYX = `${NEW}/nyx`;
/** A recipe letter → its file for the Nyx dress: the pack's starfield master
 *  for a colour, gold or the artifact silver; the regular pack's grey land
 *  frame for `l` (the hybrid dress's title and type bars — the Nyx pack has
 *  no land file, and its bars are the regular masters' own pixels). */
const nyxFrameFile = (letter) => (letter === "l" ? m15FrameFile(letter) : `${NYX}/${letter}.png`);
/** The Nyx dress's plates (TODO 4.7): the regular M15 plates, m15's seven
 *  images — the prints set the P/T on M15's own plate (no star on it: 0 %
 *  bright specks on the plate face of 58 prints), and the pack has none of
 *  its own. The colourless key keeps the grey colourless plate (m15PTC): it
 *  is the hybrid dress's plate (plateKeyFor), and the one colourless Nyx
 *  creature printed (CLB #1 Faceless One) reads 206 / 202 / 202 on its
 *  plate face — m15PTC's 210 / 202 / 197, not the artifact plate's bluer
 *  203 / 214 / 221. */
const NYX_PT = REG_PT;

/**
 * A coloured artifact is CC's cardFrameProperties recipe (creator-23.js
 * ~577-755, checked on Phyrexian Metamorph, Embercleave, Esper Sentinel):
 * the silver ARTIFACT frame + border, with the colour's pinline, title bar,
 * type bar and text box drawn through CC's masks. Layers go bottom → top in
 * CC's draw order. (The live MSE blend has it inside out — coloured border,
 * silver bars — TODO 4.16.)
 */
const colouredArtifact = (base, colour, baseMasks, colourMasks) => [
  ...baseMasks.map((m) => layer(base, m)),
  ...colourMasks.map((m) => layer(colour, m)),
];
/** CC's accurate-M15 masks, in its draw order (drawFrames reverses the
 *  frame list: Border, Frame, then Rules, Title, Type, Pinline on top). */
const M15_BASE_MASKS = [`${NEW}/border.png`, `${NEW}/frame.png`];
const M15_INTERIOR_MASKS = [`${NEW}/rules.png`, `${NEW}/title.png`, `${NEW}/type.png`, `${NEW}/pinline.png`];

/**
 * The two-colour pair masters (TODO 4.6b; design 2026-09-29 §1.2), a recipe
 * over the SAME Card Conjurer files as each template's verified masters,
 * drawn the way that template's masters are:
 *   • m15 / m15land — CC's whole image (m.png, a hybrid's two colours
 *     blended across the frame ramp, l.png) under the split regions, as their
 *     mono masters are the whole new/<k>.png / new/l<k>.png;
 *   • m15artifact — regions only, like its coloured artifacts
 *     (colouredArtifact): the artifact frame + border, the split text box,
 *     GOLD title and type bars, the split pinline.
 * Regions follow twoColorRecipe (CC's cardFrameProperties, corrected): a
 * split region is its two colours' files blended across the region's
 * UNTILTED ramp (pair-ramp.mjs PAIR_RAMPS: pinline 40→60 %W, a hybrid's
 * frame 44→57, text box 45→57) by a premultiplied lerp (pairLayer), then drawn
 * through CC's mask in CC's order (frame, rules, title, type, pinline).
 * Keys: gold-split `<pair>`, hybrid `<pair>-h`.
 */
const M15_MASK = {
  border: `${NEW}/border.png`,
  frame: `${NEW}/frame.png`,
  rules: `${NEW}/rules.png`,
  title: `${NEW}/title.png`,
  type: `${NEW}/type.png`,
  pinline: `${NEW}/pinline.png`,
};

/** A twoColorRecipe letter → its file in a `new/`-geometry pack: a colour,
 *  "m", "a" or "l" → <dir>/<k>.png; a land tint "wl" → <dir>/lw.png (CC
 *  reverses it). The accurate M15 pack and its snow twin
 *  (`m15/new/snow/`, packSnowNew.js: the same six masks, the same files by
 *  letter) resolve the same way. */
const packFrameFile = (dir) => (letter) =>
  letter.length === 2 && letter[1] === "l" ? `${dir}/l${letter[0]}.png` : `${dir}/${letter}.png`;
function m15FrameFile(letter) {
  return packFrameFile(NEW)(letter);
}
/** The snow pack's file of a letter (4.6f, wave 2c). */
const snowFrameFile = packFrameFile(SNOW);

// --- TODO 4.7 (wave 1): the extended-art frame. Card Conjurer's accurate
// 'Extended Art Frames' pack (packM15ExtendedArtNew.js, 2010 × 2814): the
// accurate M15 pack's title bar, type bar, text box and text layout (its
// loadTextOptions are packM15RegularNew.js's, number for number) with the
// art window opened to the card's side edges from the title bar to the type
// bar, and the M15 masks but its own Pinline. Files by letter as the M15
// pack's (packFrameFile): w u b r g m, `a` the artifact frame, `c` the
// see-through 'Eldrazi Frame', `v` the Vehicle frame, `l` / `l<k>` the land
// frames. PipGlyph builds w u b r g m c a, `v` (the extended-art Vehicle,
// extendedartvehicle, TODO 4.5f) and the land frames (extendedartland); the
// extended-art Spacecraft (4.27a step 2) builds on the published masters.
export const EXTENDED = `${NEW}/extended`;
export const extendedFrameFile = packFrameFile(EXTENDED);
/** The extended pack's masks (packM15ExtendedArtNew.js): the accurate M15
 *  pack's Title, Type, Rules, Frame and Border, and its OWN Pinline (the
 *  pinline stops at the art's side edges). */
export const EXTENDED_MASK = Object.freeze({ ...M15_MASK, pinline: `${EXTENDED}/pinline.png` });
/** The extended frames' two-colour pair masters (TODO 4.7 follow-up, owner
 *  Round 63): 4.6b's recipe (pairMasterLayers) over the extended pack's own
 *  files and masks — kind "m15" for extendedart (the gold-split and hybrid
 *  dresses), "land" for extendedartland (the grey land frame with the box
 *  and pinline in the two land tints). */
export const extendedPairLayers = (pair, dress, kind) => pairMasterLayers(pair, dress, kind, extendedFrameFile, EXTENDED_MASK);
/**
 * An extended-art VEHICLE's recipe — ONE for both extended packs (the
 * Universes Beyond one, extendedartubvehicle, the 4.25 follow-up of
 * 2026-12-10; the regular one, extendedartvehicle, TODO 4.5f): the pack's
 * bronze 'Vehicle Frame' (`<pack>/v.png`) drawn WHOLE, then the colour's
 * rules box, title bar, type bar and pinline REPLACING it through the
 * pack's masks (Card Conjurer's draw order). Card Conjurer draws the frame
 * itself through the M15 Border and Frame masks, whose union leaves out the
 * REGULAR art window — and the extended files paint the title bar's and the
 * type bar's shade into that window (rows 176–240 and 1150–1318 at HD, the
 * shade every extended print shows over the art): through the masks that
 * shade was lost (≈19,000 pixels on the Universes Beyond pack) and the
 * masks' meeting edges were left part-transparent. And the extended type
 * bar is SEE-THROUGH black (α 118–212 at HD; the regular pack's file reads
 * 164–223 at its 2010 px): drawn over the frame's own it doubled, so the
 * colour's regions stand INSTEAD of the frame's (`replacing`). So each
 * master is its extended frame's master of the same key everywhere but the
 * bronze frame field.
 *   • `layers(colour)` — one colour key's layers, `colour` the pack file of
 *     its bars and box (the artifact frame for a colourless Vehicle);
 *   • `pairLayers` — its pair masters: 4.6b's artifact recipe over the
 *     pack's files (the bronze frame where the recipe names the artifact
 *     frame, `a`), the frame drawn whole and the recipe's regions replacing
 *     it (the recipe's first two layers — the frame through the Border and
 *     Frame masks — dropped).
 */
export function extendedVehicleRecipe(vehicleFile, fileOf, masks) {
  const interior = [masks.rules, masks.title, masks.type, masks.pinline];
  const pairFileOf = (letter) => (letter === "a" ? vehicleFile : fileOf(letter));
  return Object.freeze({
    layers: (colour) => [layer(vehicleFile), ...interior.map((mask) => replacing(colour, mask))],
    pairLayers: (pair, dress, kind) => [
      layer(vehicleFile),
      ...pairMasterLayers(pair, dress, kind, pairFileOf, masks)
        .slice(2)
        .map((region) => ({ ...region, replace: true })),
    ],
  });
}
/** The regular extended pack's bronze 'Vehicle Frame' (TODO 4.5f): its
 *  silver artifact bars and box over the bronze riveted field, the
 *  see-through black type bar and the shade over the art, as every file of
 *  the pack (2010 × 2814). */
export const EXTENDED_VEHICLE_FRAME_FILE = `${EXTENDED}/v.png`;
export const EXTENDED_VEHICLE = extendedVehicleRecipe(EXTENDED_VEHICLE_FRAME_FILE, extendedFrameFile, EXTENDED_MASK);
const EXTENDED_ART_PACK =
  "packM15ExtendedArtNew.js 'Extended Art Frames' (Card Conjurer's Accurate group): the accurate M15 pack's bars, box and text layout with the art window opened to the side edges";
const EXTENDED_ART_PAIR_NOTE =
  "two-colour pair masters (TODO 4.7 follow-up, owner Round 63): 4.6b's recipe (twoColorRecipe kind 'm15'; the untilted ramps of scripts/lib/pair-ramp.mjs) over the pack's own files through its own masks (EXTENDED_MASK: the M15 Title, Type, Rules, Frame, Border and the pack's own Pinline) — gold-split <pair> = m.png whole with the text box (45→57 %W) and the pinline (40→60 %W) lerped between the two colour frames; hybrid <pair>-h = the two colour frames lerped across the frame ramp (44→57 %W) under the pack's grey l.png title and type bars, the split box and pinline (the grey plate pt/c). Measured 2026-10-14 (median |ΔRGB| over the master's opaque, non-black pixels): 20 gold-split prints, two per pair (SOS #353 / #357 / #358 / #359, FRC #96, FDN #476–483, OTJ #348 / #366 / #367, WOE #360, MKM #413, SOC #98, DSC #65, WOC #39) 10.0–22.7 for the pair against 15.3–38.0 for gold m.png, the pair lower on every one; 5 hybrid prints (STX #334 / #341, IKO #360, ECL #372 / #374) 8.7–15.7 for <pair>-h against 9.0–17.3 for the gold-split and 16.7–26.0 for gold";
const EXTENDED_ART_NOTES = [
  "re-sourced from Card Conjurer (TODO 4.7, owner Q6 2026-10-13): replaces the 744 px MSE magic-extended-art composite that scripts/build-variation-frames.mjs upscaled into git — its title bar sat 10 px low, its box ended 41 px high and it painted white rails beside the art where every print runs the art to the card's edge",
  "w u b r g m = the pack's colour frames whole (new/extended/<k>.png), downscaled once; no border is added — the prints have none beside the art (0 px of black border at the art rows: the median on 13 of 14 prints measured, the 14th's art itself dark at the edge)",
  "c = the pack's see-through 'Eldrazi Frame' (new/extended/c.png): the colourless non-artifact prints (STX #285, CMM #746, MSC #292) show the art through the bars and the box; the profile draws the art under it (underFrameArt)",
  "a = the pack's silver 'Artifact Frame' (new/extended/a.png), the master a colourless ARTIFACT paints (FrameProfile.artifactMasterKeys { c: 'a' }: BRO #376, CMR #692, BIG #92)",
  "plates = M15's (the pack draws the regular m15PT plates at M15's bounds): no objects of its own",
  EXTENDED_ART_PAIR_NOTE,
];
const EXTENDED_ART_LAND_NOTES = [
  "the extended-art LAND frame (TODO 4.7, owner Round 63 2026-10-14): the pack's land frames whole (new/extended/l.png, l<k>.png), downscaled once; no border added, as extendedart",
  "colourless land = the pack's grey 'Land Frame' l.png (FDN #487 Soulstone Sanctuary, BLB #368 Fountainport, DFT #425 Avishkar Raceway, MSC #491 Scavenger Grounds: median |ΔRGB| 3.3–3.7 against the print over the master's opaque pixels); w u b r g = l<k>.png (NEO #501–505, MH2 #480, ELD #386–389, M3C #81: 2.0–19.7); gold m = lm.png, the any-colour land (CMR #705 Command Tower, MSC #470 Exotic Orchard, KHM #373 The World Tree: 10.3–19.0)",
  "two-colour pair masters (TODO 4.7 follow-up, owner Round 63): 4.6b's LAND recipe (twoColorRecipe kind 'land') over the pack's files and its own masks (EXTENDED_MASK: the M15 Title, Type, Rules, Frame, Border and the pack's own Pinline) — <pair> = the grey land frame l.png whole with the text box (45→57 %W) and the pinline (40→60 %W) lerped between the two land tints l<a>.png / l<b>.png, first canonical colour on the left; measured 2026-10-14 on 17 two-colour extended-art lands (SOC #101 / #103 / #107, FRC #102, BRO #370, CLB #602 / #606, STX #360 / #365, CMR #709 / #711, M21 #390, THB #348 / #351, EOC #43, MSC #468 / #477): median |ΔRGB| over the master's opaque, non-black pixels 4.0–15.0 for the pair against 20.3–67.3 for the gold land frame lm.png and 22.0–44.0 for the grey l.png",
  "plates = M15's (a land creature: Dryad Arbor's kind)",
];

// --- TODO 4.72: extended art in the Nyx and snow dresses (owner approval
// 2026-12-01). The accurate extended pack (EXTENDED) has neither dress; Card
// Conjurer's older 'Extended Art (Regular)' pack (packM15BoxTopper.js) lists
// both — `extended/regular/nyx/<k>.png` (w u b r g m a) and
// `extended/regular/snow/<k>.png` (w u b r g m a and the land tints) — at
// 1500 × 2100, drawn on the REGULAR M15 pack's geometry (its masks are
// `m15/regular/m15Mask*.png`). Measured 2026-12-01 on Scryfall PNGs at
// 1500 × 2100 (the median |ΔRGB| over the candidate's opaque, non-black
// pixels, whole and inside the accurate pack's Frame mask, best of ±4 px):
//   • NYX (116 plain printings, THB 2020 → TRC 2026; six a colour read, w u
//     b r g, and the three-colour MSC #424): the prints carry the starfield
//     in the FRAME FIELD — the strips beside the title bar, the type bar and
//     the box — and nowhere else, the bars, box and pinline being the plain
//     extended frame's. The older pack's starfield is the closest drawing of
//     it (inside the Frame mask: w 8.7–9.0, u 12.0–13.0, b 9.3–10.0, r
//     12.0–12.3, g 11.0–12.7, gold 12.0) — closer than the accurate Nyx
//     pack's starfield (`m15/new/nyx`, m15nyx's: 13.3–18.7) and than the
//     extendedart master the import lands on today (34.0–58.0) — but the
//     older FILE whole is not: its bars and box are the regular geometry's,
//     2–3 px off the prints and green 27.7–31.0 over the whole master
//     against 13.7–17.0. So each master is the accurate extended file
//     (extendedart's, its alpha and geometry) RECOLOURED through the
//     accurate pack's Frame mask by the older pack's starfield: the frame
//     field's colour only, the extended file's alpha kept (the art window
//     stays open to the side edges) — 9.0–17.0 over the whole master, at or
//     below every other candidate on every print.
//   • SNOW (9 printings, all KHM 2021: #340 w, #341 / #344 / #345 u, #348 /
//     #351 b, #361 r, #362 g, #371 the colourless snow land): the snow
//     pack's frosted title bar, box, pinline and frame field around the
//     extended frame's BLACK type bar (white type ink, as extendedart). The
//     older pack's snow files draw that, but on the regular geometry; the
//     accurate snow pack (`m15/new/snow`, m15snow's) through the accurate
//     masks reads as close over the whole master (11.3–23.0 against
//     10.7–22.7) and closer in the frame field (11.3–18.7 against
//     11.7–21.7) and the pinline (b 13.7 / 15.7, g 14.7 against 23.3 /
//     17.7 / 33.0) — the extendedart master 15.7–50.0, m15snow whole
//     14.0–28.7. So each master is the accurate extended file recoloured
//     through the accurate Frame, Rules and Title masks and the extended
//     pack's own Pinline by the accurate snow pack's file of its letter —
//     the type bar stays the extended file's black.
// Both keep extendedart's geometry, slots and edges exactly.
export const EXTENDED_NYX = "img/frames/extended/regular/nyx";
const extendedNyxStarfield = (letter) => `${EXTENDED_NYX}/${letter}.png`;
/** One extended Nyx master: the accurate extended file of `base` with the
 *  older pack's starfield of `starfield` laid into its frame field (colour
 *  only, alpha kept). */
export const extendedNyxLayers = (base, starfield = base) => [
  layer(extendedFrameFile(base)),
  recolour(extendedNyxStarfield(starfield), EXTENDED_MASK.frame, {}),
];
/** The extended Nyx frame's gold-split pair: extendedart's pair recipe (the
 *  gold m.png whole, the split text box and pinline) with the GOLD starfield
 *  in the frame field — the two-colour prints' look (FDN #477, TRC #335 /
 *  #328, MSC #408 / #397 / #391, ECL #377, MAT #165). */
export const extendedNyxPairLayers = (pair, dress, kind) => {
  if (dress !== "split") throw new Error(`extendedNyxPairLayers: the extended Nyx frame draws the split dress only (${dress})`);
  return [...extendedPairLayers(pair, dress, kind), recolour(extendedNyxStarfield("m"), EXTENDED_MASK.frame, {})];
};
/** One extended snow master: the accurate extended file of `letter` with the
 *  accurate snow pack's file of the same letter laid into its frame field,
 *  text box, title bar and pinline (CC's draw order; colour only, alpha
 *  kept) — never its type bar, which the prints keep black: the extended
 *  file is laid back IN PLACE through the Type mask last, so the bar's whole
 *  band (rows 1178–1307 at 1500 × 2100, its edge rows and the pinline ring
 *  the Rules and Pinline masks reach into) is extendedart's, pixel for pixel
 *  — the snow pack's light inner pinline ring left a 1 px grey line along the
 *  bar's foot (row 1300: 43 against extendedart's 0) no print shows. */
export const extendedSnowLayers = (letter) => [
  layer(extendedFrameFile(letter)),
  ...["frame", "rules", "title", "pinline"].map((region) => recolour(snowFrameFile(letter), EXTENDED_MASK[region], {})),
  replacing(extendedFrameFile(letter), EXTENDED_MASK.type, { maskDilateRows: EXTENDED_SNOW_TYPE_BAND_DILATE }),
];
/** How far (rows of the 2010 × 2814 pack) the Type mask is grown up and down
 *  for the snow masters' type bar (extendedSnowLayers): the mask's own rows
 *  (1582–1748: 1180.6–1304.5 at 1500) plus the downscale's reach — Lanczos 3
 *  at 1500 / 2010 reads 3 / 0.746 ≈ 4 pack rows round each written row — so
 *  every written row of the bar's band, 1178–1307 with its anti-aliased
 *  edges, is the extended master's own pixels. Rows only (the bar's caps
 *  meet the snow field sideways); the pinline ring it reaches is the same
 *  colour in both packs (the extended and snow files agree there, every
 *  letter). */
export const EXTENDED_SNOW_TYPE_BAND_DILATE = 8;

/**
 * A mask's alpha grown `rows` rows up and down (8-bit RGBA, `width` ×
 * `height`): each pixel's alpha the largest within that many rows of it in
 * its own column — a vertical dilation, nothing sideways (a layer's
 * `maskDilateRows`, TODO 4.72: the extended snow masters' type bar band).
 * Returns a new buffer; colour channels copied as they are.
 */
export function dilateMaskRows(mask, width, height, rows) {
  if (!(Number.isInteger(rows) && rows > 0)) throw new Error(`dilateMaskRows: rows must be a positive integer (${rows})`);
  const out = Buffer.from(mask);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      let peak = 0;
      const from = Math.max(0, y - rows);
      const to = Math.min(height - 1, y + rows);
      for (let k = from; k <= to && peak < 255; k += 1) peak = Math.max(peak, mask[(k * width + x) * 4 + 3]);
      out[(y * width + x) * 4 + 3] = peak;
    }
  }
  return out;
}
const EXTENDED_NYX_PACK =
  "packM15ExtendedArtNew.js 'Extended Art Frames' (the masters' geometry) + packM15BoxTopper.js 'Extended Art (Regular)' (its 'Nyx Frame' starfields)";
const EXTENDED_SNOW_PACK =
  "packM15ExtendedArtNew.js 'Extended Art Frames' (the masters' geometry and black type bar) + packSnowNew.js 'Snow (Kaldheim)' (the frosted bars, box, pinline and field)";
const EXTENDED_NYX_NOTES = [
  "the extended-art Nyx dress (TODO 4.72, owner 2026-12-01): every key = the accurate extended pack's file (new/extended/<k>.png, extendedart's master, 2010x2814) RECOLOURED through the accurate pack's Frame mask by Card Conjurer's older 'Extended Art (Regular)' starfield of the same letter (extended/regular/nyx/<k>.png, 1500x2100, drawn at the base's size) — the frame field's colour only, the extended file's alpha kept, so the art still runs to the side edges; composited at 2010x2814, downscaled once",
  "measured 2026-12-01 (Scryfall PNGs at 1500x2100, the median |ΔRGB| over the master's opaque, non-black pixels inside the accurate Frame mask, best of ±4 px; six prints a colour): w 8.7–9.0 (DSK #368, FDN #449, MSC #301, TRC #241, SPM #247, EOE #319), u 12.0–13.0 (DSK #371 / #373, DFT #382, EOE #327, MSC #334, TLE #179), b 9.3–10.0 (DSK #374 / #377, CMM #762, TDC #67, SPM #258, EOE #331), r 12.0–12.3 (DSK #378 / #380, FDN #467, MH3 #457, DFT #385, SPM #263), g 11.0–12.7 (DSK #381 / #383, CMM #772, FDN #475, EOE #340), gold 12.0 (MSC #424) — against the accurate Nyx pack's starfield (m15/new/nyx) 13.3–18.7, the extendedart master 34.0–58.0 and the older file whole 10.3–31.0 over the whole master (its bars and box are the regular geometry's)",
  "colourless (c) = the extended pack's silver 'Artifact Frame' (new/extended/a.png) with the older pack's artifact starfield (nyx/a.png), as m15nyx's colourless key is the artifact starfield: no see-through master, no art under the frame; no colourless extended Nyx card is printed",
  "two-colour: the gold-split dress only — extendedart's pair recipe (m.png whole, the text box 45→57 %W and the pinline 40→60 %W lerped between the two colour frames, EXTENDED_MASK) with the gold starfield (nyx/m.png) in the frame field: FDN #477, TRC #335 / #328 / #319, MSC #408 / #397 / #391, ECL #377, TRK #476, MSH #417, MAT #165 print the gold starfield with the split box; no hybrid extended Nyx card is printed (none built)",
  "plates = M15's (the prints set the P/T on M15's own plate, as m15nyx's): no objects of its own",
];
const EXTENDED_SNOW_NOTES = [
  "the extended-art snow dress (TODO 4.72, owner 2026-12-01): every key = the accurate extended pack's file (new/extended/<k>.png, extendedart's master, 2010x2814) RECOLOURED by the accurate snow pack's file of the same letter (new/snow/<k>.png, m15snow's) through the accurate pack's Frame, Rules and Title masks and the extended pack's own Pinline, in Card Conjurer's draw order — colour only, the extended file's alpha kept; the BLACK type bar is the extended file's (KHM #340 / #341 / #345 / #348 / #351 / #362 print it, white type ink); composited at 2010x2814, downscaled once",
  "measured 2026-12-01 (Scryfall PNGs at 1500x2100, best of ±4 px; KHM #340 w, #341 / #344 / #345 u, #348 / #351 b, #361 r, #362 g): over the whole master 11.3–23.0, as close as the older pack's 'Extended Art (Regular)' snow file whole (extended/regular/snow/<k>.png, 10.7–22.7 — the regular geometry), and closer than it in the frame field (11.3–18.7 against 11.7–21.7) and the pinline (b 13.7 / 15.7, g 14.7 against 23.3 / 17.7 / 33.0); the extendedart master 15.7–50.0, the m15snow master whole 14.0–28.7",
  "colourless (c) = the extended 'Artifact Frame' recoloured by the snow ARTIFACT frame (snow/a.png), as m15snow's colourless key: colourless snow nonland cards are artifacts; gold m = m.png's; no colourless or gold extended snow card is printed",
  "no pair masters: no two-colour extended snow card is printed",
  "plates = m15snow's (the regular M15 plates, the colourless key the artifact plate): no objects of its own",
];
// The black-bordered textless promos (Store Championship, MagicFest,
// MagicCon, Secret Lair): Card Conjurer's 'Magic Fest Promos'
// (packMagicFest.js, groupTextless-4.js) — 1500 × 2100 masters with the
// black ring, a dark translucent title bar and the art down to the bottom
// ring inside a rim in the card's colour.
const TEXTLESS_PROMO = "img/frames/textless/magicFest";
const textlessPromoFile = (letter) => `${TEXTLESS_PROMO}/${letter}.png`;
const TEXTLESS_PROMO_PACK = "packMagicFest.js 'Magic Fest Promos' (groupTextless-4.js)";
const TEXTLESS_PROMO_NOTES = (colourless) => [
  "re-sourced from Card Conjurer (TODO 4.35 / 4.42, owner Q6 2026-10-13): replaces the 375 px MSE masters that scripts/build-variation-frames.mjs upscaled into git — the same black-bordered promo look, sharp, with the prints' DARK title bar (SCH #50, PF26 #7, FDN #718)",
  "w u b r g m = the pack's colour frames whole (textless/magicFest/<k>.png), native 1500x2100",
  colourless,
  "no type bar and no text box, as printed: the profile is `textless` (TODO 3.24)",
];
// The BORDERLESS textless frame (TODO 4.37; owner approval 2026-12-01): Card
// Conjurer's 'Textless Generic Showcase' (packTextlessGenericShowcase.js,
// groupTextless-4.js 'Generic Showcase') — 1500 × 2100 native, W U B R G M
// and its 'Artifact Frame' A (the `c` key, as the textless promos' silver
// rim) — moved and toned onto the borderless textless prints by
// scripts/lib/borderless-textless.mjs (what they measured, and the pass).
export const TEXTLESS_SHOWCASE = "img/frames/textless/genericShowcase";
/** The pack's file for a recipe key: `c` the 'Artifact Frame' (A); the
 *  pack's 'Colorless Frame' (L, a brown rim) is not imported. */
export const textlessShowcaseFile = (key) => `${TEXTLESS_SHOWCASE}/m15TextlessGenericShowcaseFrame${key === "c" ? "A" : key.toUpperCase()}.png`;
/** CC's erase box (img/black.png at bounds, destination-out) over the rows
 *  the recipe clears: BORDERLESS_TEXTLESS_ERASE_ROWS, the full width. */
export const BORDERLESS_TEXTLESS_ERASE = Object.freeze({
  leftPct: 0,
  topPct: (BORDERLESS_TEXTLESS_ERASE_ROWS[0] / 2100) * 100,
  widthPct: 100,
  heightPct: ((BORDERLESS_TEXTLESS_ERASE_ROWS[1] - BORDERLESS_TEXTLESS_ERASE_ROWS[0]) / 2100) * 100,
});
const BORDERLESS_TEXTLESS_PACK = "packTextlessGenericShowcase.js 'Textless Generic Showcase' (groupTextless-4.js 'Generic Showcase')";
const BORDERLESS_TEXTLESS_NOTES = [
  "the borderless textless frame (TODO 4.37 / 4.35 (a), owner approval 2026-12-01): w u b r g m = the pack's colour frames (textless/genericShowcase/m15TextlessGenericShowcaseFrame<K>.png), c = its 'Artifact Frame' (A: the silver rim, as the textless promos' colourless key); its 'Colorless Frame' (L, a brown rim) is not imported",
  "no print wears the pack's drawing whole (Scryfall 2026-12-01: the 15 borderless textless spells are five designs of their own — TRK #1701–1706 / #1701D, TLA #359–362, MSH #385 / SPM #242, FIN #551f, SLD #806), so it is moved onto what they share before the first tick (scripts/lib/borderless-textless.mjs): the type bar 32 px lower (the prints' rims), the see-through strip under it and the fins up the side edges erased (the art runs to the black bar), the bars' face toned dark (the colour on the rims only)",
  "the type bar is the pack's own title bar moved down 1644 px: the pack draws its type bar as the title bar moved 1612 px (every pixel inside the bar's columns but a 1–6 px anti-aliasing difference down the right cap), and the prints 32 px lower",
  "no plates of its own: the profile draws the dark borderless frame's (m15borderlessartifact/pt/<key>, published) — the prints' plate is a dark face inside the colour's rim, not the pack's textured nickname plates (m15/nickname/m15NicknamePT<K>.png)",
  "no crown and no pair masters: no print wears either (each legendary print's title ornament is its family's own; a multicoloured one wears one rim — gold `m` here)",
  "a type bar and no text box, as printed: the profile is `textless` with `textlessTypeLine` (TODO 3.24 / 4.48) — no rules, flavour or box; the type line and its set symbol on the moved bar",
];

// --- TODO 4.11 (wave 1, item 1): the Zendikar Expedition lands. Card
// Conjurer's two Expedition packs (groupShowcase-5.js), 1500 × 2100 native:
//   • 'ZNR Expeditions (2020)' (packExpeditionZNR-1.js,
//     `expedition/znr/expeditionNewFrame<K>.png`, W U B R G M L C) — the
//     Zendikar Rising Expeditions (ZNE #1–30): the hedron-stone frame with a
//     LIGHT translucent rules panel and type bar printed in dark ink;
//   • 'BFZ Expeditions (2015)' (packExpeditionBFZ-1.js,
//     `expedition/bfz/expeditionFrame<K>.png`, W U B R G M L A) — the
//     Battle for Zendikar / Oath Expeditions (EXP #1–45): the carved-stone
//     frame round an arched window, its own light rules panel.
// Each master is the pack's whole file, copied 1:1 (no resample).
export const EXPEDITION_ZNR = "img/frames/expedition/znr";
export const EXPEDITION_BFZ = "img/frames/expedition/bfz";
/** The pack file of a recipe letter (the pack's capitals). */
export const expeditionZnrFile = (letter) => `${EXPEDITION_ZNR}/expeditionNewFrame${letter.toUpperCase()}.png`;
export const expeditionBfzFile = (letter) => `${EXPEDITION_BFZ}/expeditionFrame${letter.toUpperCase()}.png`;
/** The BFZ pack's Pinline mask: where a coloured EXP land shows its colour
 *  on the land frame (expeditionlandbfz w u b r g). */
export const EXPEDITION_BFZ_PINLINE_MASK = `${EXPEDITION_BFZ}/expeditionMaskPinline.png`;
const EXPEDITION_TRANSFORM = "native 1500x2100, the frame image copied 1:1 (no resample), corners cut at the importer radius";
/**
 * The ZNR pack's two blocks, onto the ZNE prints (owner 2026-10-22; measured
 * 2026-10-22 on ZNE #21 / #22 / #27 / #28 / #29 / #30, each band registered
 * on its own — the print's pixel = the pack's moved by dy):
 *   • the title bar and its hedron stone (rows 150–235): −2 … −6, median −4
 *     (the light bar's run: print 99–206, the pack 104–209 → −4 both edges);
 *   • the lower block — the window's foot and the panel's top (1150–1230:
 *     +9 … +14), the type bar (top 1690–1740: +13 / +14; its foot and the
 *     stone 1790–1870: +8), the bottom stone's edge (1880–1950: +10 … +12):
 *     +11 as one piece ("Land" then sets at 1804 px, the prints' 1802–1806).
 * Only three runs of rows are flat on all seven masters — the top border
 * (0–59), the window's straight sides (730–776) and the bottom border
 * (1939–2099) — so the title block is rows 60–729 (−4: the top border
 * gives 4 rows) and the lower block rows 777–1938 (+11: the bottom border
 * gives 11), the window's straight sides taking the 15 rows between: whole
 * rows, byte for byte (shiftBlocksRgba8 throws on a zone that isn't flat).
 * The EXP pack's bars register within 0–2 px (title) and with no one offset
 * (type bar top +2 … +8, foot −1 … +7, stone −5 … +4 over nine prints): not
 * re-cut.
 */
export const EXPEDITION_ZNR_RECUT = Object.freeze({
  axis: "y",
  blocks: Object.freeze([Object.freeze({ from: 60, to: 730, by: -4 }), Object.freeze({ from: 777, to: 1939, by: 11 })]),
  why: "the pack's title bar sits 4 px below the ZNE prints' and its window foot, panel, type bar and bottom stone 11 px above them: rows 60–729 move 4 px up and rows 777–1938 move 11 px down, through the flat top border, window sides and bottom border",
});
/**
 * The EXP rules panel's opacity onto the prints (owner 2026-10-22): the
 * pack draws the panel white at α 128 (0.50); the prints' is ~0.65 —
 * measured from the art's continuity across the window / panel divider on
 * every EXP print (the art's luma just above the divider against just
 * below it, per 10-column bin: below = α·P + (1 − α)·above), on the twelve
 * where the art crosses it clearly (r > 0.8): the slope's reading 0.676,
 * the spread's 0.621 (the one biased high, the other low) — 0.65, α 166.
 * The land and gold frames' alpha is LIFTED by 166 / 128 (lifted(): ×gain,
 * clamped at 1), so the panel reads α 166, its anti-aliased rim and the
 * divider's dark line become opaque and every opaque or clear pixel keeps
 * its alpha.
 */
export const EXPEDITION_BFZ_PANEL_GAIN = 166 / 128;
const EXPEDITION_ZNR_PACK = "packExpeditionZNR-1.js 'ZNR Expeditions (2020)' (groupShowcase-5.js)";
const EXPEDITION_BFZ_PACK = "packExpeditionBFZ-1.js 'BFZ Expeditions (2015)' (groupShowcase-5.js)";
const EXPEDITION_ZNR_NOTES = [
  "re-sourced from Card Conjurer (TODO 4.11 wave 1, owner-approved 2026-10-21): replaces the 375 px MSE magic-m15-expedition masters that scripts/build-variation-frames.mjs upscaled 4x into git — the 2015 BFZ look (an opaque black box, light ink; b and g broken), where every reference printing (ZNE 2020) prints the light translucent panel with dark ink",
  "w u b r g m c = the pack's colour frames whole (expedition/znr/expeditionNewFrame<K>.png), native 1500x2100; the pack's 'Land Frame' L is not imported. Measured 2026-10-21 (median |ΔRGB| over the master's opaque pixels, prints at 1500x2100, best offset within ±6 / ±10 px; the MSE masters 100–108 on every one): colourless #21 Ancient Tomb, #28 Strip Mine, #30 Wasteland 18.3–20.7 on C (L ties: the same stone, a brown pinline where the prints' is grey); red #29 Valakut 20.7 on R (C 29.0, M 40.7); gold #22 Cavern of Souls, #27 Prismatic Vista 19.0–19.3 on M (C 32.0–34.7)",
  "two blocks moved onto the ZNE prints (EXPEDITION_ZNR_RECUT, owner 2026-10-22): rows 60–729 (the title bar and its stone) 4 px up and rows 777–1938 (the panel, the type bar and the bottom stone) 11 px down, through the flat top border, window sides and bottom border — whole rows, byte for byte",
  "two-colour lands (ZNE #11–20, #23–26, and the fetch lands, whose pinline prints their two colours) are not built here: until the pair masters (over the pack's Pinline mask), their import lands on the plain colourless master `c` as nearest",
];
const EXPEDITION_BFZ_NOTES = [
  "the 2015 BFZ / OGW Expeditions (EXP #1–45; TODO 4.11 wave 1): an ADDITION beside expeditionland, which keeps the 2020 ZNE look",
  "every EXP printing wears the pack's 'Land Frame' (expeditionFrameL.png: the beige carved stone, light bars) with its colours only in the PINLINE, but for the two any-colour lands (#39 Forbidden Orchard, #42 Mana Confluence), which print the gold frame. Measured 2026-10-21 (median |ΔRGB| over the master's opaque pixels, prints at 1500x2100, best offset within ±6 / ±10 px): colourless #36 Ancient Tomb, #41 Kor Haven, #43 Strip Mine, #45 Wasteland 21.0–23.7 on L against 26.0–30.3 on the pack's 'Colorless Frame' A; gold #39 / #42 27.0–31.3 on M against 33.7–35.3 on L; the UW duals #1 / #16 24.7–25.3 on L (A 28.3–29.3, U 31.3–32.7). #37 Dust Bowl and #38 Eye of Ugin read closest to the white frame W (20.3; L 38.3–38.7): a whiter print run",
  "c = the 'Land Frame' L whole; m = the 'Multicolored Frame' M whole; w u b r g = L with the colour frame's pinline laid in through the pack's Pinline mask (expeditionMaskPinline.png) — no mono-colour Expedition was printed in EXP, so a colour key follows the duals' rule (the colour in the pinline alone), never the pack's colour-stone frames, which no print wears",
  "the rules panel's alpha lifted ×166/128 onto the prints' ~0.65 (EXPEDITION_BFZ_PANEL_GAIN, owner 2026-10-22: the pack's 0.50 against 0.62–0.68 measured over twelve EXP prints) on every key — the L and M layers lifted, the colour's pinline over them unchanged",
  "two-colour lands (EXP #1–35, #40, whose pinline prints their two colours) are not built here: until the pair masters (over the pack's Pinline mask), their import lands on the land frame `c` as nearest",
];

// --- TODO 4.25: the Universes Beyond frames. Card Conjurer's accurate
// 'Universes Beyond' pack (packUBNew.js, groupAccurate.js: `m15/new/ub/`,
// 2010 × 2814) is the accurate M15 pack's geometry with the smooth,
// streaked art Universes Beyond printed from 40K (2022-10) to Final Fantasy
// (2025-06), through the SAME six masks and the same text layout — so the
// three templates are m15 / m15artifact / m15land's recipes over the UB
// files (packFrameFile), pairs included. The pack names a 'Colorless
// Frame' (`new/ub/c.png`) that is MISSING from Card Conjurer's tree. The
// colourless SPELL master is the print's SEE-THROUGH frame all the same
// (owner Round 57, decision 3; ACR #1, FIN #2, WHO #9 / #614 — every
// colourless non-artifact card on the frame): UB_SEE_THROUGH_LAYERS below.
// Recipes that ask the pack for a letter's FILE (the hybrid dress's grey
// bars, the plates' borrowings) still read the artifact frame for "c".
const UB = "img/frames/m15/new/ub";
const ubPackFile = packFrameFile(UB);
/** A recipe letter → the UB pack's file; the missing colourless frame is
 *  the pack's artifact frame (the colourless SPELL master is not built
 *  from it: UB_SEE_THROUGH_LAYERS). */
export const ubFrameFile = (letter) => ubPackFile(letter === "c" ? "a" : letter);

/**
 * The see-through colourless Universes Beyond frame (TODO 4.25 follow-up,
 * owner Round 57 decision 3). Two Card Conjurer drawings meet in it:
 *   • the ACCURATE pack's see-through 'Colorless Frame' (`new/c.png`, m15/c's
 *     own file) gives every edge, line, rim, bevel and ALPHA — the accurate
 *     Universes Beyond pack is that pack's geometry, so the Universes
 *     Beyond crown band, stamp notch and plates sit on it as on every other
 *     key;
 *   • the OLDER Universes Beyond pack's see-through colourless frame
 *     (`m15/ub/regular/c.png`, packUB.js) gives the PAPER — the smooth
 *     streaked bars and text box Universes Beyond prints — as COLOUR ONLY
 *     (`recolour`: the alpha below is kept), through the accurate pack's
 *     Title, Type and Rules masks and only PAPER ONTO PAPER: where that
 *     drawing is paper (its luma ≥ 190, nothing at or below 150; never its
 *     opaque rims, `maxAlpha`) AND the accurate drawing below is paper too
 *     (the same luma ramp on what is below). So neither drawing's lines,
 *     rims and bevels are touched — the older pack's sit 1–5 px off the
 *     accurate pack's and its bars end in another cap — and none of them
 *     reaches the master.
 * So the master's alpha is m15/c's, value for value: the same window, the
 * same translucent bars (212 / 255) and box (179 / 255), the same faint
 * wash over the frame field — and the same `underFrameArt` on the profile.
 */
export const UB_SEE_THROUGH_OLD = "img/frames/m15/ub/regular/c.png";
export const UB_SEE_THROUGH_PAPER = Object.freeze({ lumaRamp: Object.freeze([150, 190]), maxAlpha: 245 / 255 });
const UB_SEE_THROUGH_LAYERS = [
  layer(`${NEW}/c.png`),
  ...[`${NEW}/title.png`, `${NEW}/type.png`, `${NEW}/rules.png`].map((mask) =>
    ({
      ...recolour(UB_SEE_THROUGH_OLD, mask, { opacity: undefined, lumaRamp: [...UB_SEE_THROUGH_PAPER.lumaRamp] }),
      belowLumaRamp: [...UB_SEE_THROUGH_PAPER.lumaRamp],
      maxAlpha: UB_SEE_THROUGH_PAPER.maxAlpha,
    }),
  ),
];
/** The UB plates (packUBNew.js '… Power/Toughness', `m15/ub/pt/<k>.png`,
 *  282 × 154, drawn at M15's plate bounds): the colour's, gold, and for
 *  the colourless key the pack's grey 'Colorless' plate on the spell frame
 *  (the hybrid dress's plate too, as m15's pt/c is) and its silver
 *  'Artifact' plate on the artifact frame. */
const UB_PT_DIR = "img/frames/m15/ub/pt";
const UB_PT = Object.fromEntries(COLORS.map((k) => [k, `${UB_PT_DIR}/${k}.png`]));
const UB_ARTIFACT_PT = { ...UB_PT, c: `${UB_PT_DIR}/a.png` };
/** The Universes Beyond extended-art spell frame's plates (TODO 4.25): m15ub's
 *  seven (the grey 'Colorless' plate under `c`, which the hybrid dress
 *  draws) and the pack's silver 'Artifact' plate under `a` — the plate a
 *  colourless card paints there (FrameProfile.colorlessPlateKey), whose `c`
 *  master is the artifact frame. */
const UB_EXTENDED_PT = { ...UB_PT, a: `${UB_PT_DIR}/a.png` };
const ubPairLayers = (pair, dress, kind) => pairMasterLayers(pair, dress, kind, ubFrameFile);
/** The Universes Beyond Vehicle (TODO 4.25 follow-up, owner approval
 *  2026-12-07): the pack's bronze 'Vehicle Frame' (`new/ub/v.png`) where
 *  the artifact recipe names the artifact frame (`a`), the pack's file for
 *  every other letter — m15vehicle's vehicleFrameFile over the UB pack. */
export const UB_VEHICLE_FRAME_FILE = `${UB}/v.png`;
const ubVehicleFrameFile = (letter) => (letter === "a" ? UB_VEHICLE_FRAME_FILE : ubFrameFile(letter));
/** Its plate: the pack's one 'Vehicle Power/Toughness' (`m15/ub/pt/v.png`,
 *  282 × 154 — the smooth brown plate) under every colour key, as
 *  m15vehicle draws m15PTV under every key. */
export const UB_VEHICLE_PT_FILE = `${UB_PT_DIR}/v.png`;
const UB_VEHICLE_PT = Object.fromEntries(COLORS.map((k) => [k, UB_VEHICLE_PT_FILE]));
/**
 * That plate toned onto the prints before the first tick (VEHICLE_PLATE_TONE's
 * method — each pixel's colour pulled toward its own luminance and the whole
 * lifted, hue kept, alpha untouched; owner Round 57's rule for the Universes
 * Beyond frames). Read 2026-12-06 at 1500 × 2100 in the box the Vehicle
 * frame's tone was read in (x 1165–1185, y 1915–1955 — the face left of the
 * digits), the 10th–90th luma percentile's per-channel median: Card
 * Conjurer's face 73 / 43 / 21 where the prints' median is 92 / 58 / 37
 * (27 digital printings — WHO, PIP, ACR, FIN, FIC, LTR; each 84–98, 52–64,
 * 31–43; 40K's scans, PF23 #4 and the PFIN promos set aside for their cast).
 * The least-squares fit: × 1.333 on the luminance, × 0.794 on the colour —
 * 90 / 59 / 35 after, within 2 of the median on every channel.
 */
export const UB_VEHICLE_PLATE_TONE = Object.freeze({ luma: 1.333, saturation: 0.794 });
const UB_PACK = "packUBNew.js 'Universes Beyond' (groupAccurate.js): the accurate M15 pack's masks and text layout over the m15/new/ub files";
const UB_TONE_NOTE =
  "toned onto the prints before the first tick (owner Round 57, 2026-10-14; UB_PRINT_TONES through CC_SOURCE_TONES, recorded under sourceTones): the pack's green bars (g.png, lg.png), its gold bars and gold text box (m.png, lm.png) and its land-grey bars and text box (l.png) are multiplied by a per-channel gain through the pack's Title, Type and Rules masks as the FILE is loaded, so every master drawn from one of them — the gold-split and artifact pairs' gold bars, the hybrids' and the two-colour lands' grey bars — carries the same pixels; the frame field, the pinline, the border, the plates, the crowns and every other colour as Card Conjurer drew them";
const UB_PAIR_NOTE =
  "two-colour pair masters (TODO 4.25): 4.6b's recipe (twoColorRecipe; the untilted ramps of scripts/lib/pair-ramp.mjs) over the Universes Beyond pack's own files, through the accurate M15 masks the pack shares";

/**
 * The pack's green, gold and land-grey toned onto the prints BEFORE the
 * first tick (owner Round 57, 2026-10-14; afterwards it would be a
 * correction with a sweep). Card Conjurer drew three of the pack's tones
 * off the prints; every other region of every file is within about 8
 * levels a channel and stays as drawn. Each entry is one region of one
 * drawing: `from` = what the pack's file reads there, `to` = the prints'
 * centre, both the per-channel median of the region's paper (x 140–1360 ×
 * y 118–198 for the title bar, y 1198–1272 for the type bar; x 150–1350 ×
 * y 1350–1880 for the text box, at 1500 × 2100; sampled every 2 px, the
 * brightest 5 % and the darker 40 % — ink, rims — left out). The tone
 * (toneSourceRegions) multiplies the region's colour by to ÷ from through
 * the pack's OWN mask (its soft edge the weight), so the streaks, bevels
 * and rims keep their shading and black stays black — with the HUE kept on
 * the highlights: a plain per-channel gain turns a bevel's white (green:
 * × 1.087 / 1 / 1.085 makes the bar's streaks pink — tried, 2026-10-14; the
 * Vehicle plate's lesson, VEHICLE_PLATE_TONE), so the gain's COLOUR part
 * fades out between the region's own tone and white, where only the
 * luminance gain (luma(to) ÷ luma(from), one number for the three
 * channels) is left. A pixel at `from` lands on `to` exactly. Alpha
 * untouched.
 *
 * Three readings of print — Scryfall's images of the sets that wear the
 * frame (no scan is read by a build; the numbers are the recipe):
 *   • the builder's (9–13 prints a key, scans included): green title
 *     193, 215, 185; gold "7–12 darker";
 *   • the second reader's (#544's independent check; 8 green, 13 gold, 2
 *     grey-land prints): green title 187–194, 210–212, 176–182; gold title
 *     238–240, 218–220, 128–140, box 245, 234, 196; land title
 *     198, 187, 178, box 231, 227, 221;
 *   • Round 57's (143 OTHER printings, none of the 915 above, of 190 read —
 *     the date-stamped promos, the surge foils and 40K's and the Secret
 *     Lair's scans set aside for their cast; FIN, FIC, ACR, PIP, WHO, LTR,
 *     LTC; medians [min–max]):
 *       green, 27 spells — title 185, 211, 178 [180–194, 209–213, 173–182],
 *         type 180, 209, 173 [175–188, 206–212, 165–178] (box 215, 227, 215
 *         against the file's 219, 229, 218: left alone);
 *       gold, 29 spells of three colours or more — title 237, 219, 139
 *         [231–241, 216–222, 127–145], type 237, 219, 135, box 244, 234, 198
 *         [241–246, 233–235, 196–202]; the gold bars of 11 two-colour
 *         spells 239, 221, 134 / 239, 219, 130, of 6 two-colour artifacts
 *         241, 221, 135 / 241, 219, 129; 20 gold LANDS 240, 222, 133 /
 *         241, 222, 130, box 243, 234, 198. Two printings of one gold:
 *         WHO / ACR / LTC blue 122–131, FIN / FIC / PIP / LTR 133–145 —
 *         the target is between them;
 *       land grey, 32 lands with no colour — title 197, 185, 176
 *         [192–200, 182–187, 174–177], type 197, 185, 176, box 230, 226, 219
 *         [229–232, 224–227, 217–221]; the bars of 12 two-colour lands
 *         197, 184, 176 / 197, 184, 175; the three hybrid prints' grey bars
 *         (PIP #212 / #740, ACR #55) 198–202, 187–191, 177–179.
 * `to` is the centre the three readings agree on (the second reader's and
 * Round 57's use one method; the builder's green is 5 lighter in red).
 */
export const UB_PRINT_TONES = Object.freeze({
  g: Object.freeze({
    title: Object.freeze({ from: [173, 211, 165], to: [188, 211, 179] }),
    type: Object.freeze({ from: [170, 209, 162], to: [182, 209, 173] }),
  }),
  m: Object.freeze({
    title: Object.freeze({ from: [241, 227, 157], to: [239, 220, 135] }),
    type: Object.freeze({ from: [241, 226, 154], to: [238, 219, 132] }),
    rules: Object.freeze({ from: [249, 242, 213], to: [244, 234, 197] }),
  }),
  l: Object.freeze({
    title: Object.freeze({ from: [214, 210, 194], to: [197, 186, 177] }),
    type: Object.freeze({ from: [212, 208, 191], to: [197, 185, 176] }),
    rules: Object.freeze({ from: [220, 214, 195], to: [230, 226, 220] }),
  }),
});

/**
 * A pack FILE toned wherever it is drawn (the importer tones the file as it
 * loads it, before any mask, ramp or composite): file → `{ masks, tones }`,
 * region name → the pack's mask and the region's `{ from, to }`. Toning the
 * file, not a master, is what keeps every master built from it in step by
 * construction: the gold bars of the gold-split pairs and of a two-colour
 * artifact are m.png's, the grey bars of a hybrid and of a two-colour land
 * l.png's. The pack's tinted lands carry the SAME bars — lg.png's are
 * g.png's pixel for pixel, lm.png's bars and box m.png's (measured: 0 of
 * 563,640 and 0 of 2,471,640 channel values differ at 1500 × 2100) — so
 * they take the same tones (the prints agree: the 20 gold lands above; LTR
 * #260 and LTC #341, the green lands, 192 / 184, 211 / 210, 180 / 173).
 */
const ubSourceTone = (letter) =>
  Object.freeze({
    masks: Object.freeze(Object.fromEntries(Object.keys(UB_PRINT_TONES[letter]).map((region) => [region, M15_MASK[region]]))),
    tones: UB_PRINT_TONES[letter],
    table: `UB_PRINT_TONES.${letter}`,
  });
/**
 * The TEXTURED saga's bars and paper (TODO 4.5d, `saganyx`), toned onto the
 * prints before the first tick as the Universes Beyond pack's were (owner
 * Round 57). Read 2026-11-30 at 1500 × 2100 through the pack's own Title
 * (m15MaskTitle), Type (sagaMaskType) and Text (sagaMaskText) masks, each
 * region shrunk 6 px off its rims, ink left out (only the pixels at or above
 * the region's 40th luma percentile), the median per channel — on Card
 * Conjurer's file (`from`) and on the prints (`to`, their centre: every
 * print reads within 2 levels of it):
 *   u  SPM #28, HOB #50, TRK #86, TLE #94
 *   b  SPM #54, HOB #65, TRK #117, TMT #60
 *   g  SPM #105, HOB #124, TRK #183, TLA #185
 *   m  TDM #170, #215, #218, #220, #231 (the three-colour gold)
 * A region is toned only where a channel is off by 5 levels or more: w
 * (SPM #9, HOB #22 / #25, TRK #23) and r (FDC #156, SPM #83, HOB #90, TRK
 * #159, TLA #126) read within 4 of the file everywhere and are drawn as
 * Card Conjurer drew them, as are the frame field (the starfield), the
 * pinline, the ribbon, the border and the artifact file `a` (the colourless
 * stand-in: no print).
 */
export const SAGA_NYX_PRINT_TONES = Object.freeze({
  u: Object.freeze({
    title: Object.freeze({ from: [192, 216, 232], to: [183, 214, 230] }),
    type: Object.freeze({ from: [191, 216, 232], to: [183, 215, 231] }),
  }),
  b: Object.freeze({
    title: Object.freeze({ from: [191, 183, 181], to: [184, 178, 177] }),
    type: Object.freeze({ from: [198, 191, 189], to: [192, 185, 185] }),
    text: Object.freeze({ from: [236, 238, 237], to: [245, 245, 244] }),
  }),
  g: Object.freeze({
    text: Object.freeze({ from: [243, 246, 243], to: [235, 242, 238] }),
  }),
  m: Object.freeze({
    title: Object.freeze({ from: [218, 194, 134], to: [211, 188, 131] }),
    type: Object.freeze({ from: [217, 193, 131], to: [211, 188, 129] }),
    text: Object.freeze({ from: [251, 248, 240], to: [249, 246, 235] }),
  }),
});
/** The saga pack's masks the textured tones read through (the paths are
 *  SAGA_MASK_INPUTS' Title, Type and Text, spelled out: this table is read
 *  before that one is defined). */
const SAGA_NYX_TONE_MASKS = Object.freeze({
  title: "img/frames/m15/regular/m15MaskTitle.png",
  type: "img/frames/saga/sagaMaskType.png",
  text: "img/frames/saga/sagaMaskText.png",
});
const sagaNyxSourceTone = (letter) =>
  Object.freeze({
    masks: Object.freeze(Object.fromEntries(Object.keys(SAGA_NYX_PRINT_TONES[letter]).map((region) => [region, SAGA_NYX_TONE_MASKS[region]]))),
    tones: SAGA_NYX_PRINT_TONES[letter],
    table: `SAGA_NYX_PRINT_TONES.${letter}`,
  });

/**
 * The Class and Case body's TEXT COLUMN paper (TODO 4.5e; owner decision 7,
 * 2026-12-04): Card Conjurer's class pack draws it 1–20 levels lighter than
 * print, and our accurate M15 masters' box paper reads within 1–4 levels of
 * the prints, so the pack's paper is toned to M15's. Read 2026-12-04 at
 * 1500 × 2100, the median per channel of the pixels at or above the region's
 * 40th luma percentile (ink left out): `from` = the pack's file inside the
 * text column (770–1370 × 260–1740, 18 px off its rims), `to` = OUR m15
 * master's box (150–1350 × 1320–1840). The prints, for the record (the same
 * method on the column; every BLB / BLC / MKM print within 1 level of these):
 *   w 247, 246, 239 (BLB #5 / #6, MKM #8 / #9 / #10)
 *   u 227, 235, 243 (BLB #51 / #75, BLC #14, MKM #44 / #45)
 *   b 235, 233, 232 (BLB #83 / #111, MKM #79 / #80)
 *   r 241, 227, 217 (BLB #124 / #125, BLC #22, MKM #113 / #114)
 *   g 222, 231, 223 (BLB #179 / #180, BLC #31, MKM #155 / #156)
 * — m15's: w 249, 248, 240; u 223, 235, 246; b 236, 235, 233; r 245, 228,
 * 217; g 222, 233, 225 (AFR's 2021 scans read 2–10 bluer on every colour:
 * Scryfall's scanner, not the paper). The gold `m` has no printing of its
 * own (every two-colour Class prints the gold-split pairs, PR 2) and takes
 * M15's gold paper by the same rule. One region, the pack's Text mask
 * (`class/text.svg`, rasterised), as the file is loaded: the frame, bars,
 * pinline and border stay as Card Conjurer drew them (within 3–14 of the
 * BLB / MKM prints).
 */
export const CLASS_PRINT_TONES = Object.freeze({
  w: Object.freeze({ text: Object.freeze({ from: [253, 252, 248], to: [249, 248, 240] }) }),
  u: Object.freeze({ text: Object.freeze({ from: [239, 247, 252], to: [223, 235, 246] }) }),
  b: Object.freeze({ text: Object.freeze({ from: [236, 237, 236], to: [236, 235, 233] }) }),
  r: Object.freeze({ text: Object.freeze({ from: [252, 242, 239], to: [245, 228, 217] }) }),
  g: Object.freeze({ text: Object.freeze({ from: [242, 245, 242], to: [222, 233, 225] }) }),
  m: Object.freeze({ text: Object.freeze({ from: [251, 249, 240], to: [247, 241, 218] }) }),
});
/** The class pack's folder (img/frames/class: packClass.js and packCase.js
 *  load the same eight frames). */
export const CLASS_DIR = "img/frames/class";
const classSourceTone = (letter) =>
  Object.freeze({
    masks: Object.freeze({ text: `${CLASS_DIR}/text.svg` }),
    tones: CLASS_PRINT_TONES[letter],
    table: `CLASS_PRINT_TONES.${letter}`,
  });

export const CC_SOURCE_TONES = Object.freeze({
  ...Object.fromEntries(Object.keys(SAGA_NYX_PRINT_TONES).map((letter) => [`img/frames/saga/nyx/${letter}.png`, sagaNyxSourceTone(letter)])),
  ...Object.fromEntries(Object.keys(CLASS_PRINT_TONES).map((letter) => [`${CLASS_DIR}/${letter}.png`, classSourceTone(letter)])),
  [`${UB}/g.png`]: ubSourceTone("g"),
  [`${UB}/lg.png`]: ubSourceTone("g"),
  [`${UB}/m.png`]: ubSourceTone("m"),
  [`${UB}/lm.png`]: ubSourceTone("m"),
  [`${UB}/l.png`]: ubSourceTone("l"),
});

// --- TODO 4.25: the Universes Beyond EXTENDED-ART frames (owner approval
// 2026-11-25, item 2 of the easy Card Conjurer batch). Card Conjurer's
// 'Universes Beyond (Extended art)' (packUBExtendedArt.js,
// `m15/ub/extended/`) is 1500 × 2100 NATIVE and drawn on the REGULAR M15
// pack's geometry: its masks are `m15/regular/m15Mask*.png` (the Pinline
// its 'Super' one), its art window the extended frame's (the art to the
// card's side edges from the title bar to the type bar, a BLACK type bar),
// its plates the Universes Beyond pack's (`m15/ub/pt`), its stamp pieces
// the older Universes Beyond pack's (`m15/ub/regular/stamp`) and its
// crowns the FLOATING Universes Beyond crowns (`m15/ub/crowns/floating`,
// packUBLegendCrownsFloating.js). Files by letter: w u b r g m, `a` the
// artifact frame, `l` the land frame, `v` the Vehicle frame, and the land
// tints named letter FIRST (`wl` … `gl`, `ml` the any-colour gold land) —
// no `c.png` (the pack lists no colourless frame).
//
// Measured on the prints first (Scryfall PNGs at 1500 × 2100, 2026-11-25;
// 1,120 printings carry `frame:extendedart stamp:triangle`: WHO 406, PIP
// 334, FIN 98, FIC 94, LTR 94, LTC 76, ACR 18):
//   • GEOMETRY: the pack's bars, box and rims register on the prints within
//     ±3 px (best offset per region on 10 prints of w, b, g and the artifact
//     frame: the title bar 0…+4, the box's top and bottom −1, its side rims
//     −2…+3, the title bar's caps −2…+2) — at least as close as the accurate
//     extended frame (`extendedart`, whose box is 2–3 px wider each side and
//     whose bottom pinline ends 2 px lower: the pack's pinline ends at row
//     1947, the prints' at 1946–1947, extendedart's at 1949). Within that,
//     the pack's text layout is the extended frame's, so the profiles keep
//     EXTENDEDART's slots;
//   • TONES (the tone pass's method, below): the pack's paint IS the
//     accurate Universes Beyond pack's — g.png's title bar reads
//     173,211,165, m.png's 241,227,157 / 249,242,213, l.png's 214,210,194 /
//     220,214,195, value for value UB_PRINT_TONES' `from` — and the prints
//     agree with that pass's targets (UB_EXTENDED_PRINT_TONES);
//   • a coloured ARTIFACT prints the artifact frame's silver field with the
//     colour's bars and box (PIP #921 / #918, WHO #1065 / #474, ACR #155), a
//     colourless NON-artifact card a see-through frame (FIN #421, WHO #923 /
//     #332) — neither is built here (the spell frame paints the colour's
//     frame and `c` is the artifact frame, as m15ub's `c` was first); their
//     imports keep their landing (lib/scryfall/frame-signatures.ts
//     UB_EXTENDED_DRAWS).
const UB_EXTENDED = "img/frames/m15/ub/extended";
/** A recipe letter → the pack's file: w u b r g m a l v as named, a land
 *  tint `wl` … `gl` / the gold land `ml` as named (letter FIRST — the pack's
 *  own names, unlike the accurate packs' `l<k>`), and `c` the artifact
 *  frame (the pack draws no colourless frame). */
export const ubExtendedFrameFile = (letter) => `${UB_EXTENDED}/${letter === "c" ? "a" : letter}.png`;
/** The pack's masks (packUBExtendedArt.js): the REGULAR M15 pack's six,
 *  1500 × 2100, its Pinline the 'Super' one. */
export const UB_EXTENDED_MASK = Object.freeze({
  border: `${REG}/m15MaskBorder.png`,
  frame: `${REG}/m15MaskFrame.png`,
  rules: `${REG}/m15MaskRules.png`,
  title: `${REG}/m15MaskTitle.png`,
  type: `${REG}/m15MaskType.png`,
  pinline: `${REG}/m15MaskPinlineSuper.png`,
});
/** The extended Universes Beyond frames' two-colour pair masters: 4.6b's
 *  recipe (pairMasterLayers) over the pack's own files and masks — kind
 *  "m15" for extendedartub (the gold-split and hybrid dresses), "land" for
 *  extendedartubland. */
export const ubExtendedPairLayers = (pair, dress, kind) => pairMasterLayers(pair, dress, kind, ubExtendedFrameFile, UB_EXTENDED_MASK);
/** The extended Universes Beyond VEHICLE (the 4.25 follow-up's extended-art
 *  leftover, 2026-12-10): the pack's bronze 'Vehicle Frame'
 *  (`m15/ub/extended/v.png`), drawn by the extended-art Vehicle recipe
 *  (extendedVehicleRecipe) over the pack's files and masks. */
export const UB_EXTENDED_VEHICLE_FRAME_FILE = `${UB_EXTENDED}/v.png`;
const UB_EXTENDED_VEHICLE = extendedVehicleRecipe(UB_EXTENDED_VEHICLE_FRAME_FILE, ubExtendedFrameFile, UB_EXTENDED_MASK);
/**
 * The pack's tones onto the prints (as UB_PRINT_TONES; the tone pass's
 * method: the per-channel median of the region's paper at 1500 × 2100,
 * sampled every 2 px, the brightest 5 % and the darker 40 % left out —
 * title bar x 140–1360 × y 118–198, text box x 150–1350 × y 1350–1880; the
 * extended frame's type bar is black, so it has no tone). Read 2026-11-25
 * on 24 prints a colour (FIC, FIN, PIP, LTR, WHO, LTC, ACR; crowned and
 * plain), 16 three-colour gold, 24 two-colour gold-split, 24 colourless
 * artifacts, 12 colourless and 9 any-colour lands — medians [min–max]
 * against the file:
 *   • green title 186,211,177 [180–192, 207–212, 172–180] against
 *     173,211,165: Δ +13 / 0 / +12 → UB_PRINT_TONES.g.title (its target
 *     188,211,179). The box 216,227,215 against 219,229,218: left alone;
 *   • gold title 237,220,135 [234–244, 217–223, 123–137] (the two-colour
 *     spells' 241,221,132, the artifacts' 243,222,125, the any-colour lands'
 *     242,222,126), box 243,234,199 [241–245, 233–235, 195–201] (the lands'
 *     245,234,197) against 241,227,157 / 249,242,213: Δ up to −32 in blue →
 *     UB_PRINT_TONES.m (239,220,135 / 244,234,197);
 *   • land grey title 197,186,177 [195–200, 184–187, 174–178], box
 *     231,227,220 [230–232, 226–227, 219–221] (12 lands with no colour),
 *     the two-colour lands' title 198,185,176 (12), the hybrids' grey bars
 *     197,192,178 (2) against 214,210,194 / 220,214,195 → UB_PRINT_TONES.l
 *     (197,186,177 / 230,226,220);
 *   • BLUE title 180,210,238 [165–189, 204–212, 235–240] against
 *     166,208,239: Δ +14 / +2 / −1 — a tone of this frame's own (FIN / FIC
 *     read 165–173, PIP, LTR, LTC, WHO and ACR 176–189; the median is the
 *     target). The box 202,225,240 against 195,224,242 (Δ +7): left alone.
 *     The offset is these printings' own: 12 BORDERED blue printings of
 *     the same sets read 162–179 in red (median 171, within 5 of the
 *     file), so the bordered m15ub/u is left as it is;
 *   • within 8 a channel, left alone: white (title Δ 1 / −1 / −3, box
 *     8 / 6 / 6), black, red, the artifact silver (title 1 / −3 / −5, box
 *     4 / 0 / −1), the white and blue land tints' bars. The white land's box
 *     reads +16 in blue on ONE card (PIP #1055 / #527 Windbrisk Heights, its
 *     two printings): not a sample, left alone.
 * The pack's tinted land files carry their colour's bars: gl.png's title is
 * g.png's, ul.png's u.png's (within 2 levels), ml.png's title AND box
 * m.png's byte for byte — so they take the same tones.
 */
export const UB_EXTENDED_PRINT_TONES = Object.freeze({
  g: Object.freeze({ title: UB_PRINT_TONES.g.title }),
  m: Object.freeze({ title: UB_PRINT_TONES.m.title, rules: UB_PRINT_TONES.m.rules }),
  l: Object.freeze({ title: UB_PRINT_TONES.l.title, rules: UB_PRINT_TONES.l.rules }),
  u: Object.freeze({ title: Object.freeze({ from: [166, 208, 239], to: [180, 210, 238] }) }),
});
const ubExtendedSourceTone = (letter) =>
  Object.freeze({
    masks: Object.freeze(Object.fromEntries(Object.keys(UB_EXTENDED_PRINT_TONES[letter]).map((region) => [region, UB_EXTENDED_MASK[region]]))),
    tones: UB_EXTENDED_PRINT_TONES[letter],
    table: `UB_EXTENDED_PRINT_TONES.${letter}`,
  });
/** The pack files toned (sourceTonesOf reads it): the colour's file and its
 *  land tint share the bars, the gold land the gold file's bars and box. */
export const UB_EXTENDED_SOURCE_TONES = Object.freeze({
  [`${UB_EXTENDED}/g.png`]: ubExtendedSourceTone("g"),
  [`${UB_EXTENDED}/gl.png`]: ubExtendedSourceTone("g"),
  [`${UB_EXTENDED}/m.png`]: ubExtendedSourceTone("m"),
  [`${UB_EXTENDED}/ml.png`]: ubExtendedSourceTone("m"),
  [`${UB_EXTENDED}/l.png`]: ubExtendedSourceTone("l"),
  [`${UB_EXTENDED}/u.png`]: ubExtendedSourceTone("u"),
  [`${UB_EXTENDED}/ul.png`]: ubExtendedSourceTone("u"),
});
const UB_EXTENDED_PACK =
  "packUBExtendedArt.js 'Universes Beyond (Extended art)' (Card Conjurer's Universes Beyond group): 1500 × 2100 native, the regular M15 pack's masks, the extended art window and black type bar";
/**
 * The pack's SEAMS, sealed (TODO 4.25): every file is opaque outside the
 * art window but for ~790 hairline pixels at α 98–254 where its layers
 * don't quite meet — the title bar's caps (x 78 / 89–92 / 1407–1410 / 1421,
 * rows 60–185) and the text box's side rims (rows 1700–1899), the same
 * pixels on every file. Over the card they let the root's #101015 through
 * as dark hairlines no print shows, and the caps' run into the art window's
 * shade above the art slot (the art-window check, 7.6). So outside the art
 * slot's rows (EXTENDED_ART_SLOT: 176–1318 at HD) every pixel is made
 * opaque, its colour kept; the window and the type bar's shade are left as
 * drawn.
 */
export const UB_EXTENDED_SEAM_ROWS = Object.freeze({ from: 176, to: 1319 });
export function sealUbExtendedSeams(buf, width, height) {
  if (buf.length !== width * height * 4) throw new Error(`sealUbExtendedSeams: the image is not ${width}x${height} RGBA`);
  let sealed = 0;
  let minAlpha = 255;
  for (let y = 0; y < height; y += 1) {
    if (y >= UB_EXTENDED_SEAM_ROWS.from && y < UB_EXTENDED_SEAM_ROWS.to) continue;
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4 + 3;
      if (buf[o] === 255) continue;
      minAlpha = Math.min(minAlpha, buf[o]);
      buf[o] = 255;
      sealed += 1;
    }
  }
  return `${sealed} seam px outside rows ${UB_EXTENDED_SEAM_ROWS.from}–${UB_EXTENDED_SEAM_ROWS.to - 1} made opaque (α ${sealed ? minAlpha : "–"} … 254 → 255, colour kept)`;
}
/**
 * The extended-art planeswalker pack's SEAMS, sealed (TODO 4.5b b2): the
 * pack's shield is drawn a hair off its frame, so every file holds a
 * hairline at α 209–252 down the shield's right outline (x 1407–1410, rows
 * 1840–1932) — where the regular pack's masters are opaque. Inside the art
 * slot's rows the art shows through it (barely: ~12 %); below them it lets
 * the card root's #101015 through as a hairline no print shows, past the
 * slot (the art-window check, 7.6). So outside the slot's rows
 * (EXTENDEDARTPW's artSlot, CC's artBounds: 3.62 → 91.62 %H, rows 76–1924
 * at HD) every pixel is made opaque, its colour kept — as the Universes
 * Beyond extended pack's (sealUbExtendedSeams); the corners are cut after.
 */
export const EXTENDED_PW_SEAM_ROWS = Object.freeze({ from: 76, to: 1925 });
export function sealExtendedPwSeams(buf, width, height) {
  if (buf.length !== width * height * 4) throw new Error(`sealExtendedPwSeams: the image is not ${width}x${height} RGBA`);
  let sealed = 0;
  let minAlpha = 255;
  for (let y = 0; y < height; y += 1) {
    if (y >= EXTENDED_PW_SEAM_ROWS.from && y < EXTENDED_PW_SEAM_ROWS.to) continue;
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4 + 3;
      if (buf[o] === 255) continue;
      minAlpha = Math.min(minAlpha, buf[o]);
      buf[o] = 255;
      sealed += 1;
    }
  }
  return `${sealed} seam px outside rows ${EXTENDED_PW_SEAM_ROWS.from}–${EXTENDED_PW_SEAM_ROWS.to - 1} made opaque (α ${sealed ? minAlpha : "–"} … 254 → 255, colour kept)`;
}
const EXTENDED_PW_SEAM_NOTE =
  "the pack's seams sealed (sealExtendedPwSeams): its shield is drawn a hair off the frame, a hairline at α 209–252 down the shield's right outline (x 1407–1410, rows 1840–1932) on every file, where the regular pack is opaque — made opaque outside the art slot's rows 76–1924 (CC's artBounds), its colour kept, so no #101015 hairline shows past the slot (7.6); inside the slot's rows it is left as drawn (the art ~12 % through one pixel's width)";
const UB_EXTENDED_SEAM_NOTE =
  "the pack's seams sealed (sealUbExtendedSeams): ~790 hairline pixels at α 98–254 where its layers don't quite meet — the title bar's caps and the text box's side rims, the same pixels on every file — made opaque outside the art slot's rows 176–1318, their colour kept, so no #101015 hairline shows (no print has one) and the caps' seam no longer runs into the window's shade above the art slot (7.6); the window and the type bar's shade as drawn";
const UB_EXTENDED_TONE_NOTE =
  "toned onto the prints (UB_EXTENDED_PRINT_TONES through UB_EXTENDED_SOURCE_TONES, recorded under sourceTones): the pack's paint is the accurate Universes Beyond pack's value for value, so the bordered family's tone pass carries over — the green title bar (g.png, gl.png), the gold title bar and text box (m.png, ml.png) and the land-grey title bar and text box (l.png) — plus the blue title bar (u.png, ul.png: 14 lighter in red on the prints), each multiplied by its gain through the pack's own Title and Rules masks as the FILE is loaded; the black type bar, the frame field, the pinline, the border and every other colour as Card Conjurer drew them";
const UB_EXTENDED_PAIR_NOTE =
  "two-colour pair masters (TODO 4.25): 4.6b's recipe (twoColorRecipe; the untilted ramps of scripts/lib/pair-ramp.mjs) over the pack's own files through its own masks (UB_EXTENDED_MASK: the regular M15 pack's six, its 'Super' Pinline)";
/** Rec. 709 luminance of an RGB triple (tonePlateRgba8's). */
const luma709 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** One source tone, checked: `{ from, to }`, RGB 0–255, `from` no channel
 *  at 0 and darker than white. */
export function checkSourceTone(name, tone) {
  const rgb = (v) => Array.isArray(v) && v.length === 3 && v.every((c) => Number.isFinite(c) && c >= 0 && c <= 255);
  if (!tone || !rgb(tone.from) || !rgb(tone.to)) throw new Error(`toneSourceRegions: ${name} needs from / to as RGB (0–255)`);
  if (tone.from.some((c) => c < 1) || luma709(...tone.from) > 254) throw new Error(`toneSourceRegions: ${name} can't be toned from ${tone.from.join(", ")}`);
  if (tone.alpha !== undefined) {
    const a = tone.alpha;
    const level = (v) => Number.isInteger(v) && v >= 1 && v <= 254;
    if (!a || !level(a.from) || !level(a.to)) throw new Error(`toneSourceRegions: ${name}'s alpha needs from / to as levels 1–254`);
    if (tone.shift || tone.mode) throw new Error(`toneSourceRegions: ${name}'s alpha is a gain tone's alone`);
    // An alpha tone only ever makes a region MORE opaque (the transparency
    // scaled by at most × 1): a scale over 1 would lower drawn pixels' alpha
    // — a bevel or an outline thinned, a light pixel turned clear.
    if (a.to < a.from) throw new Error(`toneSourceRegions: ${name}'s alpha ${a.from} → ${a.to} would lower drawn pixels' alpha (transparency × ${((255 - a.to) / (255 - a.from)).toFixed(3)}); an alpha tone only raises it`);
  }
  if (tone.keepShade !== undefined) {
    const k = tone.keepShade;
    const band = k && k.fill;
    const order = k && k.order;
    const anchor = k && k.anchor;
    if (anchor !== undefined && !(Array.isArray(anchor) && anchor.length === 2 && anchor.every((v) => Number.isFinite(v) && v > 0 && v < 255))) {
      throw new Error(`toneSourceRegions: ${name}'s keepShade.anchor is two luminances (0–255)`);
    }
    if (order !== undefined && !(Array.isArray(order) && order.length === 3 && order.every((v) => Number.isFinite(v) && v >= 0 && v <= 255))) {
      throw new Error(`toneSourceRegions: ${name}'s keepShade.order is an RGB colour (0–255)`);
    }
    if (!tone.shift || !Array.isArray(band) || band.length !== 2 || !band.every(Number.isFinite) || !(band[0] < 1 && band[1] > 1)) {
      throw new Error(`toneSourceRegions: ${name}'s keepShade is a shifted tone's, and names its fill's luminance band: { fill: [lo < 1, hi > 1] } (× luma(from))`);
    }
  }
  return tone;
}
/** A shifted tone that KEEPS ITS SHADING (`keepShade: { fill: [lo, hi] }`,
 *  TODO 4.7's mutate, #862's checks): only the FLAT FILL takes the shift.
 *  A pixel is the flat fill by its luminance: inside the fill's OWN measured
 *  band, lo … hi × luma(from) (the caller measures it on the source, so the
 *  fill's whole texture tones as one), crossing over linearly beyond it — to
 *  nothing at black below it, by SHADE_KEPT.crossover.light × luma(from)
 *  above it — times the caller's `zone`
 *  (toneSourceRegions' options, 0–255 a pixel: where the region's own
 *  shading lies by its place, e.g. a rim row or a strip that a band can't
 *  tell from the fill). Every other pixel — a shadow, a rim, a highlight, a
 *  pair's own colour — keeps its hue: keepShadeTone. And the shift never
 *  carries a channel past the one leading a pixel where the tone keeps that
 *  pair's order itself (keepShadeTarget's hold; `keepShade.order`, when
 *  given, is the colour that order is judged against — print's read, when
 *  `to` has been fitted past it). */
/** SHADE_KEPT: `crossover.light` × luma(from) above the fill's band (below
 *  it the share falls to nothing at black). */
export const SHADE_KEPT = Object.freeze({
  crossover: Object.freeze({ light: 0.2 }),
});
/** The share of the shift a pixel takes under a `keepShade` tone (the rest
 *  is its hue kept): its luminance band's (1 inside the fill's band, 0 a
 *  crossover beyond it) times `zone` (0–1; 1 when the caller gives none). */
export function shadeShiftShare(px, tone, zone = 1) {
  const ratio = luma709(px[0], px[1], px[2]) / luma709(...tone.from);
  const [lo, hi] = tone.keepShade.fill;
  // Below the band the share falls linearly to nothing at BLACK (the widest
  // crossover there is: no step for a shadow's smooth gradient to cross);
  // above it, by SHADE_KEPT.crossover.light × luma(from).
  const { light } = SHADE_KEPT.crossover;
  const band = Math.min(1, Math.max(0, ratio / lo), Math.max(0, (hi + light - ratio) / light));
  return band * zone;
}
/** A pixel toned with its hue KEPT (keepShade's other end): its channels
 *  scaled together to the fill's luminance curve — black stays black, white
 *  white, `from`'s luminance goes to `to`'s (or, with `keepShade.anchor`
 *  [a, b], the fill's own mean luminance a to its toned b: the shading keeps
 *  its darkness against the fill as it is toned, not as `from` names it);
 *  × b ÷ a below it, the distance to white scaled by (255 − b) ÷ (255 − a)
 *  above it — the scale capped where the pixel's strongest
 *  channel would pass 255 (a light, saturated pixel: the ratios, and so
 *  every lead, kept exactly; its luminance a few levels short of the
 *  curve instead — #862's check: a clamp tied u's 232, 250, 253 at 255). */
export function keepShadeTone(px, tone) {
  const [fromLuma, toLuma] = tone.keepShade?.anchor ?? [luma709(...tone.from), luma709(...tone.to)];
  const l = luma709(px[0], px[1], px[2]);
  if (l <= 0) return [px[0], px[1], px[2]];
  const target = l <= fromLuma ? (l * toLuma) / fromLuma : 255 - ((255 - l) * (255 - toLuma)) / (255 - fromLuma);
  const top = Math.max(px[0], px[1], px[2]);
  const scale = Math.min(target / l, top > 0 ? 255 / top : Infinity);
  return [0, 1, 2].map((c) => px[c] * scale);
}
/** A `keepShade` tone's colour for one pixel (`h`: the shift's fade toward
 *  white there; `zone`: shadeShiftShare's): the shift on its share, the
 *  hue-kept tone (keepShadeTone) on the rest — and a channel the mix would
 *  carry past the one that leads the pixel is HELD under it (by min(1.5,
 *  the lead ÷ 2) levels, so rounding can't tie them), wherever the tone
 *  keeps that pair's order itself: from `from` to `to` the two channels
 *  stay in the same order, so a pixel turned round is the tone's doing, not
 *  print's. A pair the tone turns round (w's and b's near-grey bars, where
 *  print's read is a level or two the other way) is left to it. A hold
 *  moves the overtaking channel no further than it overshoots: neighbours
 *  stay neighbours (#862's check: cutting the whole shift instead made
 *  steps of 9 in the gold fill's blue). */
export function keepShadeTarget(px, tone, h, zone = 1) {
  const clamp = (v) => Math.min(255, Math.max(0, v));
  const shifted = [0, 1, 2].map((c) => clamp(px[c] + (tone.to[c] - tone.from[c]) * h));
  const kept = keepShadeTone(px, tone);
  const s = shadeShiftShare(px, tone, zone);
  const order = tone.keepShade.order ?? tone.to;
  const mixed = [0, 1, 2].map((c) => s * shifted[c] + (1 - s) * kept[c]);
  const out = [...mixed];
  const lead = [px[0], px[1], px[2]].indexOf(Math.max(px[0], px[1], px[2]));
  for (const c of [0, 1, 2]) {
    if (c === lead) continue;
    const before = Math.sign(tone.from[lead] - tone.from[c]);
    const after = Math.sign(order[lead] - order[c]);
    if (before !== 0 && after !== 0 && before !== after) continue; // the tone turns this pair round itself
    const need = Math.min(1.5, (px[lead] - px[c]) / 2);
    const over = out[c] - (out[lead] - need);
    if (over > 0) out[c] -= over;
  }
  // …and a hold keeps the mix's LUMINANCE: the held colour scaled back up
  // to it (its ratios, so every lead, kept; capped at 255), so a held pixel
  // and its unheld neighbour stay as light as each other (#862's check: a
  // pair's own end pixel, held, sat 10 levels darker than its neighbour).
  const before = luma709(...mixed);
  const after = luma709(...out);
  if (after > 0 && before > after) {
    const scale = Math.min(before / after, 255 / Math.max(...out));
    for (let c = 0; c < 3; c += 1) out[c] *= scale;
  }
  return out;
}
/** How much of what lies under a region still shows through it once an
 *  alpha tone is applied, as a share of what showed before: the
 *  transparency (255 − α) scaled from `from`'s to `to`'s. */
export function sourceToneAlphaScale(alpha) {
  return (255 - alpha.to) / (255 - alpha.from);
}
/** The gains of a source tone: per channel (to ÷ from) and the neutral one
 *  (luma(to) ÷ luma(from)) the highlights converge on. */
export function sourceToneGain(tone) {
  return {
    channel: tone.to.map((t, c) => t / tone.from[c]),
    neutral: luma709(...tone.to) / luma709(...tone.from),
    fromLuma: luma709(...tone.from),
  };
}
/**
 * Tone a pack file region by region (UB_PRINT_TONES; see it for the why).
 * `regions` maps a name to its coverage (bytes, 0–255, the image's size:
 * the pack's mask alpha), `tones` the same names to `{ from, to }`. Per
 * pixel and region: h = (255 − luma) ÷ (255 − luma(from)), clamped to
 * 0 … 1 (1 at the region's tone and below, 0 at white); the gain of a
 * channel is neutral + (to ÷ from − neutral) × h; the pixel's colour is
 * multiplied by 1 + (gain − 1) × coverage. Rounded, clamped; alpha kept —
 * but where a gain tone names an `alpha: { from, to }` (TODO 4.37: the
 * borderless light box, a TRANSLUCENT fill print sets more opaque than the
 * pack): there each pixel's transparency (255 − α) is multiplied by
 * (255 − to) ÷ (255 − from) — `from` becomes `to`, an opaque pixel stays
 * opaque, the drawing's bevels and shadows keep their order — blended by
 * coverage; a transparent pixel is never touched.
 * Regions are applied in the table's order (the pack's masks don't
 * overlap but for their soft edges). A region with no tone, or a tone with
 * no region, throws. Returns a new buffer.
 */
export function toneSourceRegions(buf, width, height, regions, tones, options = {}) {
  const n = width * height;
  if (buf.length !== n * 4) throw new Error(`toneSourceRegions: the image is not ${width}x${height} RGBA`);
  for (const name of Object.keys(regions)) if (!tones[name]) throw new Error(`toneSourceRegions: region ${name} has no tone`);
  const out = Buffer.from(buf);
  for (const [name, tone] of Object.entries(tones)) {
    const m = regions[name];
    if (!m || m.length !== n) throw new Error(`toneSourceRegions: tone ${name} has no ${width}x${height} region`);
    // A FLAT shade toned by its luminance (`mode: "luma"`, TODO 4.11 wave 2:
    // the Mystical Archive's colour shades, some with a 0 channel no gain
    // can lift): the pixel goes to `to` scaled by its luminance against
    // `from`'s (1 on the shade itself, less on its edge into black, at most
    // 1.25 toward a lighter neighbour), blended by the region's coverage.
    if (tone.mode === "luma") {
      checkLumaTone(name, tone);
      const fromL = luma709(...tone.from);
      for (let p = 0; p < n; p += 1) {
        if (m[p] === 0) continue;
        const o = p * 4;
        if (out[o + 3] === 0) continue;
        const w = m[p] / 255;
        const k = Math.min(1.25, luma709(out[o], out[o + 1], out[o + 2]) / fromL);
        for (let c = 0; c < 3; c += 1) {
          const target = Math.min(255, tone.to[c] * k);
          out[o + c] = Math.min(255, Math.max(0, Math.round(out[o + c] + (target - out[o + c]) * w)));
        }
      }
      continue;
    }
    checkSourceTone(name, tone);
    const { channel, neutral, fromLuma } = sourceToneGain(tone);
    const alphaScale = tone.alpha ? sourceToneAlphaScale(tone.alpha) : null;
    for (let p = 0; p < n; p += 1) {
      if (m[p] === 0) continue;
      const o = p * 4;
      if (out[o + 3] === 0) continue;
      const w = m[p] / 255;
      const h = Math.min(1, Math.max(0, (255 - luma709(out[o], out[o + 1], out[o + 2])) / (255 - fromLuma)));
      // A SHIFTED tone (TODO 4.11 wave 2, the stained glass): each channel
      // moved by (to − from), fading the same way toward white — the glass's
      // channels are far apart (the gold's blue 17 against print's 62), and
      // a gain would multiply a light streak's blue × 3.6 into violet.
      if (tone.shift) {
        // (…and with `keepShade`, only the flat fill takes the shift: every
        // other pixel keeps its hue — SHADE_KEPT, shadeShiftShare.)
        if (tone.keepShade) {
          const px = [out[o], out[o + 1], out[o + 2]];
          const zone = options.zone?.[name];
          const target = keepShadeTarget(px, tone, h, zone ? zone[p] / 255 : 1);
          for (let c = 0; c < 3; c += 1) out[o + c] = Math.min(255, Math.max(0, Math.round(px[c] + (target[c] - px[c]) * w)));
          continue;
        }
        for (let c = 0; c < 3; c += 1) out[o + c] = Math.min(255, Math.max(0, Math.round(out[o + c] + (tone.to[c] - tone.from[c]) * h * w)));
        continue;
      }
      const px = [out[o], out[o + 1], out[o + 2]];
      for (let c = 0; c < 3; c += 1) {
        const gain = neutral + (channel[c] - neutral) * h;
        out[o + c] = Math.min(255, Math.max(0, Math.round(px[c] * (1 + (gain - 1) * w))));
      }
      if (alphaScale !== null) {
        const a = out[o + 3];
        out[o + 3] = Math.min(255, Math.max(0, Math.round(a + (255 - a) * (1 - alphaScale) * w)));
      }
    }
  }
  return out;
}
/** A luminance tone (`mode: "luma"`), checked: RGB from / to, from not black. */
export function checkLumaTone(name, tone) {
  const rgb = (v) => Array.isArray(v) && v.length === 3 && v.every((c) => Number.isFinite(c) && c >= 0 && c <= 255);
  if (!tone || !rgb(tone.from) || !rgb(tone.to)) throw new Error(`toneSourceRegions: ${name} needs from / to as RGB (0–255)`);
  if (luma709(...tone.from) < 1) throw new Error(`toneSourceRegions: ${name} can't be toned by luminance from black`);
  if (tone.alpha !== undefined) throw new Error(`toneSourceRegions: ${name}'s alpha is a gain tone's alone`);
  return tone;
}
/** How provenance prints a source tone table: name → gains and from → to. */
export function describeSourceToneTable(tones) {
  return Object.fromEntries(
    Object.entries(tones).map(([name, t]) => {
      if (t.mode === "luma") return [name, `${t.from.join(", ")} → ${t.to.join(", ")}, each pixel scaled by its luminance against ${t.from.join(", ")}'s (at most × 1.25)`];
      if (t.shift) {
        // The hue-kept curve as keepShadeTone draws it: on the anchor when
        // the tone carries one (the fill's own mean luminance before and
        // after), else luma(from) → luma(to).
        const [fromLuma, toLuma] = t.keepShade?.anchor ?? [luma709(...t.from), luma709(...t.to)];
        const curve = t.keepShade?.anchor ? `on the fill's own mean luminance, ${fromLuma} → ${toLuma}: ` : "";
        const shade = t.keepShade
          ? `; its shading kept — the shift goes by luminance: a pixel in the fill's own measured band, ${t.keepShade.fill[0]}–${t.keepShade.fill[1]} × luma(from), takes it whole (whatever its place: the end bevels do), its share crossing over to nothing at black below the band and by ${SHADE_KEPT.crossover.light} × above it (a highlight takes part of it), and the region's own shading rows hold it back further; what a pixel doesn't take keeps its hue, its channels scaled together to the fill's luminance curve (${curve}× ${(toLuma / fromLuma).toFixed(3)} below the fill, the distance to white × ${((255 - toLuma) / (255 - fromLuma)).toFixed(3)} above it, capped at 255); and the shift never carries a channel past the one that leads a pixel where the tone keeps that pair's order itself (from → ${(t.keepShade.order ?? t.to).join(", ")}; held 1.5 levels under it)`
          : "";
        return [name, `${t.to.map((v, c) => `${v - t.from[c] >= 0 ? "+" : ""}${v - t.from[c]}`).join(" / ")} (${t.from.join(", ")} → ${t.to.join(", ")}), fading to nothing at white${shade}`];
      }
      const { channel, neutral } = sourceToneGain(t);
      const alpha = t.alpha
        ? `; alpha ${t.alpha.from} → ${t.alpha.to} (each pixel's transparency × ${sourceToneAlphaScale(t.alpha).toFixed(3)}: opaque kept opaque, transparent untouched)`
        : "";
      return [name, `× ${channel.map((g) => g.toFixed(3)).join(" / ")} (${t.from.join(", ")} → ${t.to.join(", ")}), fading to × ${neutral.toFixed(3)} on every channel at white${alpha}`];
    }),
  );
}
/** A pack file's tones (CC_SOURCE_TONES), or null. */
export function sourceTonesOf(src) {
  if (Object.hasOwn(CC_SOURCE_TONES, src)) return CC_SOURCE_TONES[src];
  // The leveler box's arrows and plates (TODO 4.5e, LEVELER_SOURCE_TONES —
  // defined with its recipe below; read at call time).
  if (Object.hasOwn(LEVELER_SOURCE_TONES, src)) return LEVELER_SOURCE_TONES[src];
  // The Universes Beyond extended-art files (TODO 4.25,
  // UB_EXTENDED_SOURCE_TONES).
  if (Object.hasOwn(UB_EXTENDED_SOURCE_TONES, src)) return UB_EXTENDED_SOURCE_TONES[src];
  // …the Universes Beyond full-art basics' (TODO 4.25, UB_BASIC_SOURCE_TONES —
  // defined with the basics below; read at call time).
  if (Object.hasOwn(UB_BASIC_SOURCE_TONES, src)) return UB_BASIC_SOURCE_TONES[src];
  // The LOTR ring's files (TODO 4.11, RING_SOURCE_TONES — defined with its
  // recipe below; read at call time).
  if (Object.hasOwn(RING_SOURCE_TONES, src)) return RING_SOURCE_TONES[src];
  // …the MKM dossier's crowns (TODO 4.11 wave 2, DOSSIER_SOURCE_TONES)…
  if (Object.hasOwn(DOSSIER_SOURCE_TONES, src)) return DOSSIER_SOURCE_TONES[src];
  // …the Doctor Who TARDIS's stripes, wedges and plate (TODO 4.11 wave 2,
  // TARDIS_SOURCE_TONES)…
  if (Object.hasOwn(TARDIS_SOURCE_TONES, src)) return TARDIS_SOURCE_TONES[src];
  // …the Innistrad: Double Feature fields, stone, pinlines, rims, crowns and
  // land stamps (TODO 5.9, DBL_SOURCE_TONES)…
  if (Object.hasOwn(DBL_SOURCE_TONES, src)) return DBL_SOURCE_TONES[src];
  // …the Modern Horizons 2 sketch's bars and fields (TODO 4.67,
  // MH2_SOURCE_TONES)…
  if (Object.hasOwn(MH2_SOURCE_TONES, src)) return MH2_SOURCE_TONES[src];
  // …and the MUL Tarkir dragon wings (TODO 4.11, TARKIR_SOURCE_TONES).
  if (Object.hasOwn(TARKIR_SOURCE_TONES, src)) return TARKIR_SOURCE_TONES[src];
  // …and the New Capenna Art Deco gold (TODO 4.11 wave 2, SNC_DECO_SOURCE_TONES).
  if (Object.hasOwn(SNC_DECO_SOURCE_TONES, src)) return SNC_DECO_SOURCE_TONES[src];
  // …and the Ravnica City's rims, roofs, box, crowns and gems (TODO 4.61,
  // RAVNICA_SOURCE_TONES).
  if (Object.hasOwn(RAVNICA_SOURCE_TONES, src)) return RAVNICA_SOURCE_TONES[src];
  // …and the Mystical Archive (TODO 4.11 wave 2, MA_SOURCE_TONES).
  if (Object.hasOwn(MA_SOURCE_TONES, src)) return MA_SOURCE_TONES[src];
  // …and the adventure's left-page paper (TODO 4.26a, ADVENTURE_SOURCE_TONES).
  if (Object.hasOwn(ADVENTURE_SOURCE_TONES, src)) return ADVENTURE_SOURCE_TONES[src];
  // …and the borderless light box's fill (TODO 4.37, BORDERLESS_LIGHT_SOURCE_TONES).
  if (Object.hasOwn(BORDERLESS_LIGHT_SOURCE_TONES, src)) return BORDERLESS_LIGHT_SOURCE_TONES[src];
  // …and the Ixalan parchment land back (TODO 5.8, IXALAN_SOURCE_TONES).
  if (Object.hasOwn(IXALAN_SOURCE_TONES, src)) return IXALAN_SOURCE_TONES[src];
  // …and the Dominaria United stained glass (TODO 4.11 wave 2, SG_SOURCE_TONES).
  return Object.hasOwn(SG_SOURCE_TONES, src) ? SG_SOURCE_TONES[src] : null;
}
/** The toned files a recipe draws, as provenance prints them: file → the
 *  table's name, each region's mask and its gain (describeSourceToneTable). */
export function describeSourceTones(def) {
  return describeFileTones(sourceFilesFor(def));
}
/** describeSourceTones for a list of pack files (a band's layers, a notch's
 *  pieces). */
export function describeFileTones(files) {
  const out = {};
  for (const file of files) {
    const tone = sourceTonesOf(file);
    if (!tone) continue;
    const gains = describeSourceToneTable(tone.tones);
    // A region is a pack mask, or (the LOTR ring, TODO 4.11) the pixels near
    // one flat colour of the file itself (nearRegionPlane).
    // …or (the MUL Tarkir wings, TODO 4.11) the pixels where the file
    // differs from another file (diffRegionPlane).
    // …or the file's coloured pixels (chromaRegionPlane), or the dark ground
    // inside a box where the file is the same as another (boxRegionPlane).
    // …and a clipped region (TODO 4.11 wave 2, the Mystical Archive): kept
    // inside / outside a mask, where the file is the same as another.
    const clipOf = (region) => {
      const c = tone.clip?.[region];
      if (!c) return "";
      return [
        c.mask ? `, inside ${c.mask}` : "",
        c.notMask ? `, outside ${c.notMask}` : "",
        c.diff ? `, where the file differs from ${c.diff.file} (max channel ≥ ${c.diff.full}; none at ${c.diff.none})` : "",
        c.notDiff ? `, where the file is the same as ${c.notDiff.file} (max channel ≤ ${c.notDiff.none}; none from ${c.notDiff.full})` : "",
        c.nearestIs ? `, where the nearest of ${c.nearestIs.among.map((x) => x.join(",")).join(" / ")} is ${c.nearestIs.among[c.nearestIs.index].join(",")}` : "",
        c.belowOutline ? `, in columns ${c.belowOutline.cols[0]}–${c.belowOutline.cols[1]} below the outline (per column, the last pixel of luma < ${c.belowOutline.dark} in rows ${c.belowOutline.rows[0]}–${c.belowOutline.rows[1] - 1})` : "",
        c.rows ? `, ${c.rows.keep} ${c.rows.fromPct.toFixed(2)}–${c.rows.toPct.toFixed(2)} %H (ramping across it)` : "",
      ].join("");
    };
    const whereBase = (region) => {
      if (tone.masks?.[region]) return `through ${tone.masks[region]}`;
      const n = tone.nearest?.[region];
      if (n) return `on the pixels whose nearest of ${n.among.map((x) => x.join(",")).join(" / ")} is ${n.among[n.index].join(",")}`;
      const d = tone.diff?.[region];
      if (d) {
        const split = d.lumaSplit ? `, the share of them with Rec. 601 luma ${d.lumaSplit.side} ${d.lumaSplit.split} (ramping across ± ${d.lumaSplit.half})` : "";
        return `on the pixels that differ from ${d.file} by ${d.none}–${d.full} levels (max channel; full from ${d.full})${split}`;
      }
      const c = tone.chroma?.[region];
      if (c) return `on the pixels of chroma (max − min channel) ${c.none}–${c.full} (full from ${c.full})`;
      // …or (the stained glass, TODO 4.11 wave 2) where two other files of
      // the drawing differ (geomRegionPlane).
      const g = tone.geom?.[region];
      if (g) {
        const rows = g.rows ? ` rows ${g.rows[0]}–${g.rows[1] - 1}` : "";
        const cols = g.cols ? ` columns ${g.cols.map(([c0, c1]) => `${c0}–${c1 - 1}`).join(" + ")}` : "";
        const minus = g.minus ? `, less where ${g.minus.a} differs from ${g.minus.b}` : "";
        return `on the pixels where ${g.a} differs from ${g.b} by ${g.none}–${g.full} levels (max channel; full from ${g.full})${rows}${cols}${minus}`;
      }
      const b = tone.box?.[region];
      if (b)
        return `inside ${b.rect.x},${b.rect.y} ${b.rect.width}×${b.rect.height} px${b.at ? ` (the piece drawn at ${b.at.x},${b.at.y})` : ""} ${b.luma[0] >= 255 ? "on every opaque pixel" : `on the dark ground (luma ≤ ${b.luma[0]}, none from ${b.luma[1]})`}${b.file ? ` where the file is the same as ${b.file} (max channel ≤ ${b.same.full}, none from ${b.same.none})` : ""}`;
      return `on the pixels within ${tone.near[region].full}–${tone.near[region].none} levels (max channel) of ${tone.tones[region].from.join(", ")}`;
    };
    const where = (region) => `${whereBase(region)}${clipOf(region)}`;
    out[file] = { table: tone.table, ...Object.fromEntries(Object.keys(tone.tones).map((region) => [region, `${where(region)}: ${gains[region]}`])) };
  }
  return Object.keys(out).length ? out : null;
}

/** A pair layer: the recipe region's left file blended into its right file
 *  across the region's ramp (lerpLayers over rampMask), through `mask`. */
function pairLayer(region, mask, fileOf = m15FrameFile) {
  return {
    src: fileOf(region.left),
    right: fileOf(region.right),
    ramp: [...region.ramp],
    ...(mask ? { mask } : {}),
  };
}

/** The layers of one pair master (see above). `kind`: "m15", "artifact" or
 *  "land"; `dress`: "split" or "hybrid" (hybrid only on "m15"). `fileOf`
 *  resolves a recipe letter to a pack file: the accurate M15 pack's (the
 *  default) or the snow pack's, whose masks are the same (snowPairLayers);
 *  `masks` the pack's own masks where they differ (the double-faced
 *  bodies' packs, TODO 5.1d: dfcPairLayers). */
export function pairMasterLayers(pair, dress, kind, fileOf = m15FrameFile, masks = M15_MASK) {
  const r = twoColorRecipe(pair, dress, kind);
  if (kind === "artifact") {
    return [
      layer(fileOf(r.frame.left), masks.border),
      layer(fileOf(r.frame.left), masks.frame),
      pairLayer(r.rules, masks.rules, fileOf),
      layer(fileOf(r.typeTitle), masks.title),
      layer(fileOf(r.typeTitle), masks.type),
      pairLayer(r.pinline, masks.pinline, fileOf),
    ];
  }
  const base = r.frame.right ? pairLayer(r.frame, undefined, fileOf) : layer(fileOf(r.frame.left));
  // The bars are the base's own unless the base is a split frame (hybrid:
  // grey l bars over a two-colour frame).
  const bars = r.frame.right
    ? [layer(fileOf(r.typeTitle), masks.title), layer(fileOf(r.typeTitle), masks.type)]
    : [];
  return [base, pairLayer(r.rules, masks.rules, fileOf), ...bars, pairLayer(r.pinline, masks.pinline, fileOf)];
}

/** A template's pair masters: `{ wu: layers, …, "wu-h": layers, … }`. */
function pairMasters(kind, dresses, layersOf = pairMasterLayers) {
  return Object.fromEntries(
    dresses.flatMap((dress) =>
      TWO_COLOR_PAIRS.map((pair) => [dress === "hybrid" ? `${pair}-h` : pair, layersOf(pair, dress, kind)]),
    ),
  );
}

// --- 4.6f (wave 2c): the snow pairs — m15snow (the white-bar pairs) and
// m15snowland (the snow dual lands). Card Conjurer's 'Snow (Kaldheim)' pack
// (packSnowNew.js, `m15/new/snow/<k>.png`) is the accurate M15 pack's
// geometry with frosted art, through the SAME six masks (groupAccurate.js
// lists both), so the pair recipe is 4.6b's over the snow files
// (pairMasterLayers with snowFrameFile): the dark ring rows of
// `new/snow/m.png` sit where `new/snow/w.png`'s do (rows 134–138 / 293–298
// / 310–317 and 1562–1569 / 1583–1587 / 1742–1747 / 2613–2619 at 2010 × 2814;
// u / r / g draw one row more at four of them, covering the gold's), unlike
// the borderless pack's M frame (one row higher than its colours, the #449
// hairline) — the snow pair masters are checked row by row for any gold of
// the m frame left inside the pinline mask's rows (legendary-masters.test.ts's
// method; wave 2c's snow-pair-masters test).
//
// Measured on KHM's three crowned snow pairs (#224 Narfi U|B, #223 Moritte
// G|U, #230 Svella R|G; WotC's renders) beside KHM's mono snow prints (#27
// Search for Glory w, #47 Berg Strider u, #104 Priest of the Haunted Edge b,
// #138 Frost Bite r, #193 Sculptor of Winter g, #244 Replicating Ring c):
//   • the frame BODY is the gold snow body on all three (the strip beside
//     the text box reads 152/142/126 left and 181/175/168 right on every
//     pair; CC's snow m.png reads 161/149/124 and 185/177/159 there; KHM's
//     u body reads 111/123/140), the P/T plate the gold plate (174/154/105 —
//     m15PTM; the monos print their colour's);
//   • the title and type BARS are white: 246–248 / 241–243 / 239–243 on
//     the three pairs against the monos' 248/245/249 (w), 240/239/248 (u),
//     237/233/240 (b), 246/235/236 (r), 238/237/242 (g), 244/242/249 (c) —
//     the whitest bar of the set but for w's, with a faint warm cast
//     (R − B +6 … +8, where w's is −1 and r's pink +10): the gold snow bar
//     at KHM's faint tint. CC's snow m.png bar (236/231/213, R − B +23) is
//     that bar at CC's tint strength — CC's u bar is as far from KHM's
//     (220/233/242 against 240/239/248) — but the owner's call (round 20,
//     2026-10-01: "white-bar pairs") is the print's absolute look, so the
//     bars are the pack's WHITE frame's (snow/w.png, 244/244/242) through
//     CC's Title and Type masks, warmed a quarter of the way to the gold
//     bar's (snow/m.png at SNOW_PAIR_BAR_GOLD_SHARE source-over through the
//     same masks): the least-squares share of (m − w) that reproduces the
//     prints' (pair − w) = (−1, −3, −8) against CC's (−8, −13, −29) is 0.26;
//     CC's m bar as it is would be one letter away (typeTitle "m");
//   • the pinline splits across 4.6b's ramp: the type-bar and text-box
//     rings of the three pairs and the ten snow duals (the KHM #248–274 run)
//     read a median 42.8 / 50.0 / 57.2 %W at 10 / 50 / 90 % (24 of the 26
//     ring readings within 40.8–45.1 / 49.1–51.4 / 55.5–59.4; Moritte's G|U
//     ring is too low in contrast to read), an untilted 41→59 — the 40→60
//     ramp's 42 / 50 / 58;
//   • the text box splits too, faintly on a nonland (KHM's snow box is
//     near-white: U|B reads 242/240/248 left and 245/242/248 right — the u
//     and b monos' 240/238/247 and 245/241/247) and as a colour wash on the
//     duals (saturation ×4 shows the two tints meeting at the centre);
//     the rules region takes the box ramp (45→57) as on m15 / m15land;
//   • the crown is the standard band (owner round 20, option A): KHM's snow
//     crown is the standard crown's shape and registration over a speckled
//     texture (Moritte's G|U split, de-shaded against KHM #179 Jorn's g and
//     J22 #12 Isu's u crown, reads 43.2 / 48.3 / 51.6 at 10 / 50 / 90 %
//     against the standard band's 46.0 / 50.0 / 54.0 — one measurable card,
//     cross-set references; the band is shared with m15, m15crown/<pair>).
// The snow LAND pairs are 4.6b's land recipe over the snow land files
// (snow/l.png whole — its neutral bars are every snow land's: the KHM
// basics and duals read R − B −1 … −9 on the title bar — the box and
// pinline split in the two land tints snow/l<k>.png), as KHM #248–274
// print (their type-bar and box rings are in the 24 readings above).
/** How far the white bar is warmed toward the gold snow bar (see above). */
export const SNOW_PAIR_BAR_GOLD_SHARE = 0.25;

/** The layers of one SNOW pair master (4.6f, wave 2c): the nonland
 *  ("snow") pair is the snow gold frame whole, the split text box, the
 *  white bars (snow/w.png's title and type regions warmed a quarter toward
 *  the gold bar's) and the split pinline; the snow LAND pair is the land
 *  recipe over the snow land files. Keys: `<pair>` (the split dress only —
 *  no hybrid snow print exists). */
export function snowPairLayers(pair, dress, kind) {
  if (dress !== "split") throw new Error(`snowPairLayers: the snow frames draw the split dress only (${dress})`);
  if (kind === "snowland") return pairMasterLayers(pair, "split", "land", snowFrameFile);
  if (kind !== "snow") throw new Error(`snowPairLayers: unknown kind ${kind}`);
  const r = twoColorRecipe(pair, "split", "m15");
  return [
    layer(snowFrameFile(r.frame.left)),
    pairLayer(r.rules, M15_MASK.rules, snowFrameFile),
    // The white bars: the pack's white frame's bar regions, in place of the
    // gold frame's, warmed a quarter toward the gold bar (prints: KHM #224 /
    // #223 / #230, white with a faint warm cast).
    layer(snowFrameFile("w"), M15_MASK.title),
    layer(snowFrameFile("w"), M15_MASK.type),
    layer(snowFrameFile(r.typeTitle), M15_MASK.title, SNOW_PAIR_BAR_GOLD_SHARE),
    layer(snowFrameFile(r.typeTitle), M15_MASK.type, SNOW_PAIR_BAR_GOLD_SHARE),
    pairLayer(r.pinline, M15_MASK.pinline, snowFrameFile),
  ];
}
const SNOW_PAIR_NOTE =
  "two-colour pair masters (TODO 4.6f, wave 2c; owner round 20, 2026-10-01): 4.6b's recipe over the snow pack's files through the same accurate-M15 masks — each split region's two colours blended across the UNTILTED ramp (pinline 40→60 %W, text box 45→57) by a premultiplied lerp (scripts/lib/pair-ramp.mjs), first canonical colour on the left; measured on KHM #224 / #223 / #230 and the ten KHM snow duals (#248–274): the pinline's rings 42–45 / 49–51 / 56–58 %W at 10 / 50 / 90 %";

/** How provenance records the pair masters (notes). */
const PAIR_NOTE =
  "two-colour pair masters (TODO 4.6b, owner decision 2026-09-29): a recipe over the same CC files as the verified masters — each split region's two colours blended across an UNTILTED ramp (pinline 40→60 %W, a hybrid's frame 44→57, text box 45→57) by a premultiplied lerp (scripts/lib/pair-ramp.mjs), never CC's tilted maskRightHalf.png stacking; first canonical colour on the left (WU WB UB UR BR BG RG RW GW GU); measured against the prints (design 2026-09-29 §1.2)";
/** CC's textless bordered token pack masks (packTokenTextlessM15.js). */
const TOKEN_BASE_MASKS = [`${REG}/m15MaskBorder.png`, `${TOKEN}/frame.svg`];
const TOKEN_INTERIOR_MASKS = [`${REG}/m15MaskTitle.png`, "img/frames/token/tokenMaskTextlessType.png", `${TOKEN}/pinline.svg`];
/** The same, from CC's regular (text-box) token pack (packTokenRegularM15.js:
 *  Pinline, Frame, Title, Type, Rules, Border). A coloured artifact keeps the
 *  silver box, as the text-box prints do (TC16 #9, TC18 #8 Thopter: a blue
 *  pinline and pill on the silver frame and box): the box (Rules) is drawn
 *  from the artifact frame with the border and frame, and the colour goes
 *  through the textless recipe's Title + Type + Pinline. */
const TOKEN_REG_RULES_MASK = "img/frames/token/tokenMaskRegularRules.png";
const TOKEN_REG_BASE_MASKS = [`${REG}/m15MaskBorder.png`, `${TOKEN_REG}/frame.svg`, TOKEN_REG_RULES_MASK];
const TOKEN_REG_INTERIOR_MASKS = [`${REG}/m15MaskTitle.png`, "img/frames/token/tokenMaskRegularType.png", `${TOKEN_REG}/pinline.svg`];

/**
 * The re-cut of CC's text-box token masters (TODO 4.49 (b), "measure
 * first"). CC's master draws the lower band ~3 %H above every print: the
 * art window ends at 1340 px (63.9 %H) and the type pill's outline runs
 * 1356–1477 (64.6–70.3 %H), where TDOM #2, TM19 #1, TC17 #9 and TWAR #16
 * end the art at ~1404–1409 px and print the pill's outline at 1420–1540
 * (Scryfall PNGs at 1500 × 2100; their title bars sit where CC's does,
 * ±1 px). The band from the window's straight sides through the top of the
 * text box moves down `shift` px as ONE piece — window edge, pill, box top,
 * the frame beside them — and the rows it opens above are the window's
 * straight sides again; the box keeps its bottom, so it is `shift` px
 * shorter. Each seam is cross-faded over `blend` rows (premultiplied),
 * inside the window's sides and inside the box, where the frame is a plain
 * texture. 64 px (3.05 %H) puts the pill, the window edge and the box's top
 * edge within 1 px of those prints; the alignment score (lib/frames/align.ts)
 * over the 19 reference prints ties 62 and 64 px (94.5 %) and prefers 64 on
 * the four ruler prints (95.0 %; CC as-is 93.1 %). Native px of the pack
 * (1500 × 2100).
 */
export const TOKEN_REGULAR_RECUT = { fromY: 1240, toY: 1560, shift: 64, blend: 24 };

const perColor = (fn, keys = COLORS) => Object.fromEntries(keys.map((k) => [k, fn(k)]));
const WUBRGM = ["w", "u", "b", "r", "g", "m"];

/**
 * The re-cut of CC's TEXTLESS token masters (m15token, m15tokenartifact;
 * TODO 4.49, owner decision 2026-09-29: the pill ~8 px lower). The fifteen
 * 2014–19 textless pins (TDOM #3/#4/#9/#11, TM19 #6/#8/#12, TBFZ #1/#7,
 * TWAR #5, TMH1 #8/#18, TEMN #1, TKLD #2, TC18 #7; Scryfall PNGs at
 * 1500 × 2100) print the window's bottom edge, the strip under it, the type
 * pill and the pill's shadow as ONE piece, 8.2 px below CC's on average
 * (edges measured per print: window edge +8.6, pill outline top +8.6 and
 * bottom +7.7; 4–11 px print to print, as they are cut), while the title
 * bar (−0.3), the frame texture under the pill and the black border
 * (+1.8) stay where CC draws them. So the band from the window's straight
 * sides (1640) through the pill's shadow (CC's last shadow row is 1856; the
 * texture starts at 1857) moves down `shift` px: the window is 8 px taller
 * (the art slot follows, lib/cards/template-layout.ts TOKEN_RECUT_PX), the
 * pill and its shadow cover the top 8 rows of the texture, and the texture,
 * the plate area, the border and the corners keep their place. The rows
 * opened at 1640 repeat the window's sides, cross-faded over `blend` rows;
 * the bottom seam fades over only `blendBottom` 2 rows, the shadow's own
 * tail (1863–1864), so the pill and its shadow keep their edges: a hard cut
 * there left the texture's jump at 1865 1.4–2.5× CC's own last shadow step
 * on the marbled colours (b, r, g, u); the 2-row fade brings it to CC's
 * (7.5 vs 7.8 on b, 14.7 vs 17.4 on r; the step before it is CC's too).
 * Native px of the pack (1500 × 2100).
 */
export const TOKEN_TEXTLESS_RECUT = { fromY: 1640, toY: 1857, shift: 8, blend: 24, blendBottom: 2 };
/** The textless token pack, as provenance names it. */
const TOKEN_TEXTLESS_PACK = "packTokenTextlessM15.js 'Textless (Bordered M15)'";

// --- 4.48 / 4.50 — the full-art token design (M20, 2019 → today): Card
// Conjurer's 'Textless', 'Short' and 'Tall' token packs (groupToken-2.js;
// packTokenTextless-1.js, packTokenShort-1.js, packTokenTall-1.js @2fcddba).
// 1500×2100 native (no resample): a black ring 60 px wide (the art runs to
// it: CC artBounds 4 / 2.86 / 92 × 89.53), the name pill (89–232 px) and the
// type pill (textless 1701–1844, short 1404–1547, tall 1170–1313) at ~α250,
// the translucent box (α≈205, `c` 166) from the pill to the colour strip at
// 1937–1948, black below. CC's 'Regular' pack (type pill at 64 %H) matches
// no print (4.48: 0 of 116) and is not imported; its 'Short' pack is the
// printed regular box.
const M20_TOKEN = "img/frames/token";
/** A height's master for a colour key: W/U/B/R/G/M/A, `c` = frameC. */
const m20TokenFrame = (dir, height, k) =>
  k === "c" ? `${M20_TOKEN}/${dir}/frameC.png` : `${M20_TOKEN}/${dir}/tokenFrame${k.toUpperCase()}${height}.png`;
/** Each pack's Pinline mask (its first mask): the pill rims, the box or
 *  lower-window outline and the colour strip. The tall pack lists the
 *  regular M15 masks; drawn through the colour master, the M15 pinline's
 *  art-window sides fall where the master is clear, so only its pills, box
 *  and strip take colour. */
const M20_TOKEN_PINLINE = {
  textless: `${M20_TOKEN}/tokenMaskTextlessPinline.png`,
  short: `${M20_TOKEN}/short/m15MaskPinlineSuperShort.png`,
  tall: `${REG}/m15MaskPinline.png`,
};
const M20_TOKEN_PACKS = {
  textless: { dir: "textless", height: "Textless", pack: "packTokenTextless-1.js 'Textless' (groupToken-2.js)" },
  short: { dir: "short", height: "Short", pack: "packTokenShort-1.js 'Short' (groupToken-2.js) — the printed regular box" },
  tall: { dir: "tall", height: "Tall", pack: "packTokenTall-1.js 'Tall' (groupToken-2.js)" },
};
/**
 * The re-cut of CC's TEXTLESS full-art token masters (m20token,
 * m20tokenartifact; TODO 4.48, "measure first"). Measured on 28 M20+
 * textless prints (Scryfall PNGs at 1500 × 2100; tfdn #1/#6/#12/#13/#15/
 * #18/#20, tmh3 #7, tcmm #1/#45, teoe #1, teoc #14, tdsk #7/#14, tsoc #8,
 * tm3c #7, tmkm #10, tlci #13, tfin #6, tpip #9, thob #8, tsos #5, tm20 #2,
 * t2xm #4, tscd #6, tc19 #26, tdmu #20, tmoc #25): the type pill prints as
 * ONE piece 4.8 px below CC's (profile correlation over the pill, 2023+
 * prints 4.1–4.9; its top outline +4.4, bottom outline +5.7, medians),
 * while the name pill (+1.3) and the colour strip (−1.0) sit where CC draws
 * them — the 'Short' (+0.9) and 'Tall' (+0.7) pills too, so only the
 * textless pack moves. The band from the pill's glow (1687) through its
 * bottom rim (1844; the lower window's own top edge) moves down `shift` px
 * over the top rows of the clear lower window; the rows it opens repeat the
 * clear window above it and the black ring beside it, row for row, so both
 * seams are hard cuts (no fade: nothing but the ring and clear art meets
 * them). Native px of the pack (1500 × 2100).
 */
export const M20_TOKEN_TEXTLESS_RECUT = { fromY: 1687, toY: 1845, shift: 5, blend: 0, blendBottom: 0 };

/** Each pack's own Type mask (packTokenTextless-1.js, packTokenShort-1.js;
 *  the tall pack lists M15's): the type pill from its black outline in —
 *  every pixel of the pill's interior, and nothing of the art window or
 *  the pill's glow (checked on every master, 2026-09-29). */
const M20_TOKEN_TYPE_MASK = {
  textless: `${M20_TOKEN}/tokenMaskTextlessType.png`,
  short: `${M20_TOKEN}/short/m15MaskTypeShort.png`,
  tall: `${REG}/m15MaskType.png`,
};
/** The three packs' Title mask (M15's): the name pill, outline included. */
const M20_TOKEN_TITLE_MASK = `${REG}/m15MaskTitle.png`;

/**
 * The type pill made SOLID, as printed (owner decision 2026-09-29, TODO
 * 4.48 / 4.50): CC draws its interior at α 204 (`c` 166), so a fifth of the
 * art showed through the pill; every M20+ print's pill is opaque cream (the
 * colour's light tint). A PipGlyph composite over CC's pixels: each pixel
 * the pack's Type mask covers keeps its colour and becomes opaque
 * (compositeFinish "opaque").
 */
export const M20_TOKEN_SOLID_TYPE_PILL = { op: "opaque" };

/**
 * The ARTIFACT templates' name pill darkened to the prints' slate (owner
 * decision 2026-09-29, TODO 4.50): CC's tokenFrameA pill is a silver
 * gradient (luminance ~77 at its middle, ~246 at its ends), where 16 M20+
 * artifact prints (TFDN #22/#23, TLCI #3/#17, TMKM #14, TDSK #7, TCMM #45,
 * TNEO #6, T2XM #8, TMH3 #13/#17/#18, TMOC #25, TSOC #8, TM3C #7, TEOC #14)
 * print a dark slate one — behind the name (x 420–1080 × y 135–190 px) the
 * median is rgb 59/64/67 (luminance 63; white ink 10.5 : 1), lighter towards
 * the caps. A flat slate drawn source-over CC's pill interior at 65 %: fitted
 * to those prints behind the name (median rgb 58/64/69, luminance 63, white
 * ink 10.5 : 1 on CC's pixels), the caps staying lighter as printed
 * (~105). Only the pixels CC draws translucent take it — full weight at
 * CC's interior α 230, none from α 244 (the rims, the bevel's outer rows,
 * the outline) — so the rims keep CC's silver or colour
 * (compositeFinish "tint").
 */
export const M20_ARTIFACT_NAME_SLATE = { op: "tint", rgb: [30, 40, 48], opacity: 0.65, alphaFull: 230, alphaNone: 244 };

/**
 * The artifact name pill made SOLID (owner decision round 14, 2026-09-29,
 * TODO 4.50): after the slate its interior was α ≈ 246, so a sliver of the
 * art still showed through; every print's name pill is opaque. Each pixel
 * M15's Title mask covers keeps its colour (the slate, the rims, the
 * outline) and becomes opaque — the mask covers nothing CC draws below
 * α 230 (no glow, no art window), so nothing new appears around the pill.
 */
export const M20_ARTIFACT_SOLID_NAME_PILL = { op: "opaque" };

/**
 * The type pill DARKENED to the prints (owner decision round 14, 2026-09-29,
 * TODO 4.48 / 4.50) — the same print-fitted "tint" as the artifact name
 * pill's slate, drawn source-over CC's translucent interior BEFORE the pill
 * is made solid. Measured behind the type line (the pill's interior rows
 * inset 25 px, x 620–1080, the ink left out; Scryfall PNGs at 1500 × 2100):
 *
 *   colourless (frameC, the plain templates' `c`): CC's pill is a flat grey
 *     209 (α 166) where 4 M20+ colourless prints (TEOE #1, TCMM #1, TMH3 #38,
 *     TFDN #26) print a warm grey — median rgb 176/165/160, luminance 167
 *     (157–180). A flat rgb 164/149/143 at 65 % puts the interior on
 *     176/165/160 (luminance 168).
 *   artifact (tokenFrameA, every colour of the artifact templates: a
 *     coloured artifact token keeps the silver pill): CC's is a flat
 *     rgb 181/197/203 (luminance 193, α 204) where 16 M20+ artifact prints
 *     (the slate's list) print a steel grey — median rgb 160/178/188,
 *     luminance 174 (160–190). A flat rgb 151/170/181 at 65 % puts the
 *     interior on 160/178/188 (luminance 174).
 *
 * Only CC's flat interior takes it (full weight at its α — 166 +2 / 204 +1 —
 * none from the first bevel α, 186 / 216): the bevel's light top rows and
 * dark left and bottom rows (α 211–247), the black outline and the
 * coloured rim outside the mask keep CC's pixels, as the prints keep a
 * lighter top bevel (~220) and a darker bottom one (~137) around the flat
 * interior. The five coloured pills are not touched (4–12 lighter than
 * the prints = the scans' offset; owner decision round 14).
 */
export const M20_COLOURLESS_TYPE_TINT = { op: "tint", rgb: [164, 149, 143], opacity: 0.65, alphaFull: 168, alphaNone: 186, colors: ["c"] };
export const M20_ARTIFACT_TYPE_TINT = { op: "tint", rgb: [151, 170, 181], opacity: 0.65, alphaFull: 205, alphaNone: 216 };

/**
 * The two-colour full-art token (TODO 4.48's central split; measured
 * 2026-10-15 on Scryfall's PNGs at 1500 × 2100, 32 two-colour M20+ prints,
 * all ten pairs, 2019 → 2026). A pair prints its two colours left to right
 * across ONE untilted ramp (PAIR_RAMPS.m20Token, 40→60 %W) on everything the
 * colour paints — the name pill, the rims, the translucent box and the
 * colour strip (TMKM #10 W|U, TMKM #13 G|W, TDMU #21 R|G) — while its TYPE
 * pill is neither colour: a neutral warm grey, the same on every pair
 * (median rgb 193/187/187, luminance 188, behind the type line on 16 regular
 * prints — 183–203; a mono white pill reads 217/214/207, black 182/167/168),
 * and its P/T plate is M15's grey colourless plate (204/197/192 on 11
 * prints; `m15/pt/c` reads 203/196/191 — FrameProfile.twoColorPlate).
 *
 * The master: the two colours' frames lerped whole (premultiplied,
 * blendPair), then CC's grey 'Land Frame' type pill IN PLACE of the lerped
 * one (`replace`, through the pack's Type mask — L's bevels and outline are
 * the pack's own), tinted to the prints and made solid like every pill
 * (M20_PAIR_TYPE_TINT, then M20_TOKEN_SOLID_TYPE_PILL). CC's L pill is a flat
 * rgb 214/207/203 at α 204; the tint puts it on 193/187/187. The artifact
 * templates keep their silver pills and box (4.50): the A frame whole and
 * the two colours' pinlines lerped through the pack's Pinline mask.
 */
export const M20_PAIR_TYPE_TINT = { op: "tint", rgb: [184, 178, 180], opacity: 0.65, alphaFull: 205, alphaNone: 216, colors: [...TWO_COLOR_PAIRS] };

/**
 * The WHITE half of a two-colour name pill, toned to print's metal (owner
 * Round 69, 2026-10-15: tone, never an outline on the name). CC's white pill
 * is near-white (our pair masters read 220/221/221 there), where every
 * white-pair print sets its white name on a mid metallic grey: on 17 prints
 * of the plain templates (TFRC #11, TECL #7 / #8, TINR #20, TMKM #10 / #12 /
 * #13, TRVR #15 / #17 / #19, TMOM #12, TVOW #15 / #16, TSOS #7 / #10 / #11,
 * TLCI #14 — Scryfall PNGs at 1500 × 2100, the pill's interior rows 110–212
 * on the white side, x 150–450 or 1050–1350, the darker 60 % so the name's
 * ink is left out) the median is rgb 109/109/105, luminance 108 (87–122),
 * the same on WU, WB, RW and GW. A per-channel GAIN (× target / ours) keeps
 * the white pill's own hue and its bevel's shading, applied only where the
 * white colour's share of the split is (rampGain: full on the white side,
 * fading across PAIR_RAMPS.m20Token) and only on the pill's translucent
 * interior (α ≤ 230 full, none from 244 — the rims and outline keep CC's
 * pixels). The black half stays as drawn; the artifact templates' slate pill
 * is untouched.
 */
export const M20_PAIR_WHITE_PILL_GAIN = Object.freeze([0.495, 0.493, 0.475]);
/** The pairs with a white half, and that half's side of the split. */
const WHITE_PAIR_SIDES = Object.freeze({ wu: "left", wb: "left", rw: "right", gw: "right" });
/** The finish entries that tone the white half (one per white pair). */
const m20PairWhitePillTone = () =>
  Object.entries(WHITE_PAIR_SIDES).map(([pair, side]) => ({
    op: "rampGain",
    gain: [...M20_PAIR_WHITE_PILL_GAIN],
    side,
    ramp: [...PAIR_RAMPS.m20Token],
    alphaFull: 230,
    alphaNone: 244,
    colors: [pair],
    mask: M20_TOKEN_TITLE_MASK,
  }));
export { WHITE_PAIR_SIDES as M20_WHITE_PAIR_SIDES };

/** A plain full-art token pair master's layers (see M20_PAIR_TYPE_TINT). */
function m20TokenPairLayers(dir, H, height, pair) {
  const [a, b] = pair.split("");
  return [
    { src: m20TokenFrame(dir, H, a), right: m20TokenFrame(dir, H, b), ramp: [...PAIR_RAMPS.m20Token] },
    { src: m20TokenFrame(dir, H, "l"), mask: M20_TOKEN_TYPE_MASK[height], replace: true },
  ];
}

/** An artifact full-art token pair master's layers: the silver A frame
 *  whole, the two colours' pinlines lerped (4.50's mono recipe, split). */
function m20TokenArtifactPairLayers(dir, H, height, pair) {
  const [a, b] = pair.split("");
  return [
    layer(m20TokenFrame(dir, H, "a")),
    { src: m20TokenFrame(dir, H, a), right: m20TokenFrame(dir, H, b), ramp: [...PAIR_RAMPS.m20Token], mask: M20_TOKEN_PINLINE[height] },
  ];
}

/** One full-art token template: the height's pack, plain or artifact. */
function m20TokenTemplate(height, artifact) {
  const { dir, height: H, pack } = M20_TOKEN_PACKS[height];
  const recut = height === "textless" ? M20_TOKEN_TEXTLESS_RECUT : undefined;
  // Owner decisions 2026-09-29: the type pill darkened to the prints (the
  // colourless one and the artifact one; round 14) and then solid on every
  // template, the artifact name pill slate and then solid (round 14).
  // Composited over CC's flattened pixels BEFORE the re-cut (the masks are
  // the packs' own geometry), in this order: a tint weighs CC's alpha, so it
  // goes before the op that makes those pixels opaque.
  const typeMask = M20_TOKEN_TYPE_MASK[dir];
  const finish = [
    { ...(artifact ? M20_ARTIFACT_TYPE_TINT : M20_COLOURLESS_TYPE_TINT), mask: typeMask },
    // TODO 4.48: a plain pair's grey type pill, tinted to the prints.
    ...(artifact ? [] : [{ ...M20_PAIR_TYPE_TINT, mask: typeMask }]),
    { ...M20_TOKEN_SOLID_TYPE_PILL, mask: typeMask },
    // TODO 4.48 (owner Round 69): a white pair's name pill, its white half
    // toned to print's metal (the artifact templates' pill is slate).
    ...(artifact ? [] : m20PairWhitePillTone()),
    ...(artifact
      ? [
          { ...M20_ARTIFACT_NAME_SLATE, mask: M20_TOKEN_TITLE_MASK },
          { ...M20_ARTIFACT_SOLID_NAME_PILL, mask: M20_TOKEN_TITLE_MASK },
        ]
      : []),
  ];
  const colors = artifact
    ? {
        c: [layer(m20TokenFrame(dir, H, "a"))],
        // 4.50: a coloured artifact token keeps the silver pills and box and
        // takes the colour on the pill rims, the pinline and the strip
        // (TDSK #7 Toy w, TSOC #8 Phyrexian Myr u, TMH3 #18 b, TMOC #25 r).
        ...perColor((k) => [layer(m20TokenFrame(dir, H, "a")), layer(m20TokenFrame(dir, H, k), M20_TOKEN_PINLINE[height])], WUBRGM),
        // TODO 4.48: the ten pairs, their pinlines split (FrameProfile.twoColorMasters).
        ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, m20TokenArtifactPairLayers(dir, H, height, pair)])),
      }
    : {
        ...perColor((k) => [layer(m20TokenFrame(dir, H, k))]),
        // TODO 4.48: the ten pairs (FrameProfile.twoColorMasters).
        ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, m20TokenPairLayers(dir, H, height, pair)])),
      };
  const notes = artifact
    ? [
        `source: CC '${H}' token pack Artifact Frame (tokenFrameA${H}.png) — TODO 4.50`,
        `coloured artifact tokens = the silver artifact master whole + the colour's master through the pack's Pinline mask (${M20_TOKEN_PINLINE[height]}): silver pills and box, the colour on the rims, pinline and strip, as TDSK #7 / TSOC #8 print; NOT 4.16's m15artifact recipe (the token pills stay silver)`,
      ]
    : [
        `source: CC '${H}' token pack (tokenFrame{W,U,B,R,G,M}${H}.png) — the full-art token design, M20 → today (TODO 4.48)`,
        `colourless = CC's frameC.png (charcoal pills, box α≈166; TEOE #1 Sliver, TMH3 #38 Eldrazi Spawn)`,
      ];
  notes.push(
    artifact
      ? "two-colour pair masters <pair>.png (TODO 4.48, measured on 32 two-colour M20+ prints): the silver artifact master whole + the pair's two colour masters lerped left to right across PAIR_RAMPS.m20Token (40→60 %W, untilted, premultiplied) through the pack's Pinline mask — the colours on the rims, pinline and strip, the pills and box silver; the plate is the artifact set's colourless one (FrameProfile.twoColorPlate) — PipGlyph composite of CC pixels"
      : `two-colour pair masters <pair>.png (TODO 4.48, measured on 32 two-colour M20+ prints: TMKM #10 W|U, TMKM #13 G|W, TDMU #21 R|G …): the pair's two colour masters lerped WHOLE left to right across PAIR_RAMPS.m20Token (40→60 %W, untilted, premultiplied — the name pill, rims, box and strip split there on the prints, 42.9 / 50.3 / 58.3 %W at 10 / 50 / 90 % on the strip), then CC's grey 'Land Frame' type pill (tokenFrameL${H}.png) in place of the lerped one through the pack's Type mask, tinted to the prints' neutral pill (median rgb 193/187/187 on 16 regular prints, every pair alike) and made solid; the plate is M15's grey colourless one (FrameProfile.twoColorPlate: the prints' 204/197/192) — PipGlyph composite of CC pixels`,
  );
  if (!artifact) {
    notes.push(
      `the WHITE half of a white pair's name pill (wu, wb: left; rw, gw: right) toned to print's metal (owner Round 69, 2026-10-15): a per-channel gain × ${M20_PAIR_WHITE_PILL_GAIN.join(" / ")} on the white side of PAIR_RAMPS.m20Token, fading across it, on the pill's translucent interior through M15's Title mask (α ≤ 230 full, none from 244: the rims and outline keep CC's pixels) — CC's 220/221/221 onto the median of 17 white-pair prints, rgb 109/109/105 (luminance 108, 87–122); hue and bevel kept; the black half and the artifact templates untouched — PipGlyph composite of CC pixels`,
    );
  }
  if (height === "short") notes.push("CC's 'Short' pack is the printed REGULAR box (type pill 66.9–73.7 %H; its 'Regular' pack at 64 %H matches no print, TODO 4.48); measured on 19 prints: pill +0.9 px, name pill +1.3, strip −1.0 — used as drawn");
  if (height === "tall") notes.push("measured on 16 tall prints: pill +0.7 px, name pill +1.3 — used as drawn");
  if (recut) notes.push("re-cut onto the prints (TODO 4.48, measure first): the type pill 5 px lower, as 28 M20+ textless prints print it (+4.8 px, correlation); PipGlyph composite of CC pixels");
  notes.push(
    artifact
      ? "the type pill darkened to the prints (owner decision round 14, 2026-09-29): a flat rgb 151/170/181 at 65 % source-over CC's flat silver interior (rgb 181/197/203, luminance 193, α 204) through the pack's Type mask, every colour — the interior on rgb 160/178/188 (luminance 174), the median of 16 M20+ artifact prints (luminance 160–190); the bevel, outline and rim keep CC's pixels — PipGlyph composite of CC pixels"
      : "the colourless (c) type pill darkened to the prints (owner decision round 14, 2026-09-29): a flat rgb 164/149/143 at 65 % source-over frameC's flat grey interior (209, α 166) through the pack's Type mask — the interior on rgb 176/165/160 (luminance 168), the median of 4 M20+ colourless prints (luminance 157–180); the bevel, outline and rim keep CC's pixels; the five coloured pills keep CC's colour — PipGlyph composite of CC pixels",
  );
  notes.push("the type pill SOLID, as every M20+ print's (owner decision 2026-09-29): CC's interior α 204 (c 166) made opaque in its own colour through the pack's Type mask — PipGlyph composite of CC pixels");
  if (artifact) {
    notes.push(
      "the name pill darkened to the prints' slate (owner decision 2026-09-29, TODO 4.50): a flat slate rgb 30/40/48 at 65 % source-over CC's translucent silver interior through M15's Title mask (the rims and outline keep CC's pixels) — behind the name luminance 63 and white ink 10.5 : 1, as 16 M20+ artifact prints (luminance 54–71, 9–11 : 1); CC's silver pill was 102–137 (3.5–5.7 : 1) — PipGlyph composite of CC pixels",
      "the name pill SOLID (owner decision round 14, 2026-09-29): after the slate its interior was α ≈ 246; every pixel M15's Title mask covers made opaque in its own colour (the mask covers nothing CC draws below α 230) — PipGlyph composite of CC pixels",
    );
  }
  return {
    colors,
    finish,
    ...(recut ? { recut } : {}),
    pack,
    transforms: `${recut ? m20TextlessRecutTransform(recut) : "native 1500x2100, pixels copied 1:1 (no resample), composited in CC's order, corners rounded to the importer radius"}; before any re-cut, PipGlyph composites over the flattened pixels: ${finish.map(describeFinish).join("; ")}`,
    notes,
  };
}

// --- 4.32 'Borderless (Alt)' — CC packBorderless.js (groupShowcase-5.js:49).
// 1500×2100 native (no resample): sides α0 down to the fins, the α128 black
// box and the translucent bars baked in, an opaque bottom bar from 92.24 % H
// with fins up the side edges from 78.67 % H. The P/T plate sits at
// 1146/1861 px, 274×140 (76.4/88.62/18.27×6.67 %). The pack's masks
// (genericShowcase/m15GenericShowcaseMaskPinline.png + the regular M15
// Title/Type/Rules/Border) are 4.34's land recipe; nothing here needs them.
const BORDERLESS = "img/frames/m15/borderless";
const borderlessFrame = (k) => `${BORDERLESS}/m15GenericShowcaseFrame${k.toUpperCase()}.png`;
/** The pack's P/T plates: one per colour, "Artifact" (a) and "Colorless" (l).
 *  (pt/c.png sits in the folder too, but the pack never lists it.) */
const BORDERLESS_PT = { ...perColor((k) => `${BORDERLESS}/pt/${k}.png`, WUBRGM), c: `${BORDERLESS}/pt/l.png` };

// --- 4.34 the borderless nonbasic land, from the same pack. Measured on the
// prints (2026-09-29, 50+ borderless land printings): a borderless land
// wears its colour on ALL THREE of its translucent parts — the title bar,
// the type bar and the text box — where a borderless spell tints only the
// title bar (its type bar and box are the dark α128 of the masters above).
// CC's pack draws the land look from no single file: its 'Land Frame' (L)
// is the spell look in grey, and CC's autoframe (creator-23.js
// autoBorderlessFrame) keeps the dark type bar and box too. So the land
// master is a PipGlyph composite of the pack's pixels, in four layers:
//   1. the colour's frame, whole (its title bar, pinline, bottom bar and
//      fins — the m15borderless master of that colour; L for colourless);
//   2. the TYPE BAR = the same frame's title bar, moved down onto it
//      (BORDERLESS_TITLE_TO_TYPE_DY): the print's type bar is its title bar
//      (same tint, bevels and caps), and CC's Title and Type masks match at
//      that shift (mean |Δα| 1.7 levels over the bar);
//   3. the TEXT BOX = the tinted box of CC's genericShowcase pack (its
//      neutral 'Land Frame', flat #9a9a9a α191 with its bevels and the
//      shadow under the type bar), re-tinted to the colour's title-bar tint
//      (retintStructure: every genericShowcase colour's box is that one
//      structure lerped from its tint to white or black, ≤ 0.06 levels
//      mean error) — the print's box tint is the title's (best fit over 52
//      box edges: the title colour, rms 22.8, against genericShowcase's own
//      tints 28.4 and the dark α128 box 68.6), at genericShowcase's α191;
//   4. the pinline, through the pack's Pinline mask, on top (it repairs the
//      pixels layers 2 and 3 replaced along its anti-aliased edge).
// Two-colour lands (the most printed kind: MID #281, OTJ #304, the RVR
// shocks, the MKM surveil lands) print the grey L bars with a SPLIT pinline
// and a split box: the ten pair masters `<pair>.png` (TODO 4.56) are the
// SAME function with `{ frame: "l", box: [x, y], pinline: [x, y] }` — the
// grey 'Land Frame' whole (its title bar, bottom bar and fins), its title
// bar moved onto the type bar, the tinted box in the two colours' own box
// tints (each colour's title-bar tint, as its mono master's box) and the
// two colours' pinlines, each pair lerped across ONE untilted ramp,
// PAIR_RAMPS.borderlessLand (39→61 %W, scripts/lib/pair-ramp.mjs), first
// canonical colour on the left. Measured on the 119 two-colour borderless
// lands that print this look (Scryfall 2026-10-06):
//   • the bars are the colourless land's grey: inside-against-art
//     regression (the art above and below the bar), α 0.71 on the title bar
//     (CC's L bar: 179 / 255 = 0.70), its tint 141/135/130 on the 69 digital
//     renders against 144/138/137 on the 13 colourless-land renders read the
//     same way — never gold (m reads 114/91/29), never a colour;
//   • each box half is that colour's mono box: MH3 #354's white box reads
//     121/117/93 over 102/98/25, and the white half of the pairs predicts
//     121/117/95 there (MH3 #351's red box 159/63/49, predicted 151/64/59);
//     the regression (side strips against the art beside the box, corrected
//     for its 0.89 under-read, found by covering the prints' own open art
//     with a known α and tint) puts the printed boxes at α 0.73–0.84 with a
//     duller tint than CC's
//     (w 124/120/108 against 166/155/133, r 149/40/34 against 130/22/14):
//     the mono masters' own difference from the prints, which the pairs
//     keep on purpose (a pair's halves ARE its two mono boxes);
//   • the split: 41.3 / 50.2 / 58.9 on the title and type rings (the
//     median of 420 rings; their mean 41.2 / 50.0 / 58.8) and 40.9 / 49.8 /
//     59.0 on the box's top band at 10 / 50 / 90 % — one ramp for
//     both, a little wider than the spells' 40→60, and not the bordered
//     frames' 45→57 for the box.
// No hairline can show (the #449 lesson): CC's L frame draws every ring row
// where the colour frames do, and the Pinline layer covers the L frame's own
// brown-grey ring whole (tests/unit/frames/borderless-land-pair-masters
// .test.ts holds each master to the two mono masters' lerp inside the ring
// and the box, row by row). `m` stays the three-and-more-colour land
// (Command Tower CMM #659): gold bars, box and pinline.
const GENERIC_SHOWCASE = "img/frames/m15/genericShowcase";
/** The pack's own Pinline mask (packBorderless.js lists it first). */
const BORDERLESS_PINLINE_MASK = `${GENERIC_SHOWCASE}/m15GenericShowcaseMaskPinline.png`;
/** The regular M15 masks the pack lists for its Type and Rules layers. */
const REG_TYPE_MASK = `${REG}/m15MaskType.png`;
const REG_RULES_MASK = `${REG}/m15MaskRules.png`;
/** From the title bar to the type bar on the pack's 1500×2100 frames, in
 *  native px: CC's Title mask spans rows 100–221 and its Type mask
 *  1181–1302 (both 122 rows; the row ends agree within 1 px at every row). */
export const BORDERLESS_TITLE_TO_TYPE_DY = 1081;
/** Where a colour's title-bar tint is read, in native px: the middle of the
 *  bar's flat interior (96–97.6 % of its pixels are that one RGBA). */
export const BORDERLESS_TINT_POINT = { x: 750, y: 160 };
/** The tinted box's structure: genericShowcase's neutral 'Land Frame', whose
 *  flat box is #9a9a9a — `from` is asserted against it when imported. */
export const TINTED_BOX_STRUCTURE = {
  src: `${GENERIC_SHOWCASE}/m15GenericShowcaseFrameL.png`,
  from: [154, 154, 154],
  /** A flat pixel of the box, where `from` is checked. */
  flatAt: { x: 750, y: 1600 },
};
/** The pack letter of a colour key's land dress: colourless is CC's 'Land
 *  Frame' (grey bars, the land's brown-grey pinline), never the see-through
 *  'Colorless Frame' of the spells. */
const borderlessLandLetter = (k) => (k === "c" ? "l" : k);

/**
 * The borderless land master's layers, bottom → top (see above): `frame`
 * dresses the title bar, the type bar and the bottom bar, `box` tints the
 * text box, `pinline` colours the pinline — each a pack letter (w u b r g m
 * l). A mono-colour land passes one letter three times; a pair master
 * (TODO 4.56) passes the grey `l` bars and a letter PAIR `[left, right]` for
 * the box and the pinline: the box structure re-tinted to each colour's
 * title-bar tint and the two frames' pinlines, each lerped across
 * PAIR_RAMPS.borderlessLand (39→61 %W, untilted, premultiplied).
 */
export function borderlessLandLayers({ frame, box, pinline }) {
  const tintOf = (letter) => ({ src: borderlessFrame(letter), ...BORDERLESS_TINT_POINT });
  const ramp = [...PAIR_RAMPS.borderlessLand];
  return [
    layer(borderlessFrame(frame)),
    replacing(borderlessFrame(frame), REG_TYPE_MASK, { dy: BORDERLESS_TITLE_TO_TYPE_DY }),
    replacing(TINTED_BOX_STRUCTURE.src, REG_RULES_MASK, {
      retint: Array.isArray(box)
        ? { from: TINTED_BOX_STRUCTURE.from, tintOf: tintOf(box[0]), tintOfRight: tintOf(box[1]), ramp }
        : { from: TINTED_BOX_STRUCTURE.from, tintOf: tintOf(box) },
    }),
    Array.isArray(pinline)
      ? { src: borderlessFrame(pinline[0]), right: borderlessFrame(pinline[1]), ramp, mask: BORDERLESS_PINLINE_MASK }
      : layer(borderlessFrame(pinline), BORDERLESS_PINLINE_MASK),
  ];
}

/** The ten borderless land pair masters (TODO 4.56): `{ wu: layers, … }`,
 *  the first canonical colour on the left. */
function borderlessLandPairs() {
  return Object.fromEntries(
    TWO_COLOR_PAIRS.map((pair) => {
      const sides = pair.split("");
      return [pair, borderlessLandLayers({ frame: "l", box: sides, pinline: sides })];
    }),
  );
}

// --- TODO 4.37 'Light box, dark ink' — CC's 'Borderless' pack
// (packGenericShowcase.js, groupShowcase-5.js:48). The pack's eight frames
// (W U B R G M, 'Artifact' A and 'Land' L; no colourless) are 'Borderless
// (Alt)''s geometry pixel for pixel — the same outlines, bevels, bottom bar
// and fins, the same Pinline mask — with the title bar and the type bar a
// translucent fill at α 230 and the text box at α 191 (its shadow under the
// type bar, its light bottom bevel), each in the frame's tint; W, U, B, R,
// G, M and L draw every ring row on the same rows (A is one row lower). The
// print's light borderless look — the light double-faced fronts Delver
// SLD #722 (u), Esika / Avacyn / Bloodline Keeper SLD #1155 / #1156 / #1157
// (g / w / b) and the ZNR / KHM pathways — is that structure in ONE light
// fill on every colour (the boxes read 185–231 over art of 62–207; the
// black card's as light as the white one's), the colour on the pinline
// alone. So each master is the pack's WHITE frame whole (its light bars and
// box, its bottom bar and fins) with the colour frame of the same pack
// drawn through the pack's Pinline mask on top; `c` (the pack has none) is
// 'Borderless (Alt)''s see-through colourless frame's grey pinline on the
// same white structure — a documented stand-in, no light colourless print
// known. The plate is CC's regular silver artifact plate (m15PTA, the bytes
// of m15artifact's `c`) under every key: the prints' light plates read the
// same silver on every colour (SLD #722 / #1155–1157), at M15's box.
/** The light box's white structure: the pack's 'White Frame'. */
export const BORDERLESS_LIGHT_STRUCTURE = `${GENERIC_SHOWCASE}/m15GenericShowcaseFrameW.png`;
/**
 * The light fill toned onto print (TODO 4.37, owner decision 2026-12-01).
 * The pack's 'White Frame' paints its title bar, type bar and text box in
 * ONE white, 252, 254, 255 — the bars at α 230, the box at α 191 — lighter,
 * warmer and (the box) more see-through than print. Read 2026-12-01 on the
 * four light double-faced fronts, ONE drop (Nana Qi & GodMachine,
 * 2023-05-08): Delver of Secrets SLD #722 (u), Esika SLD #1155 (g),
 * Archangel Avacyn SLD #1156 (w) and Bloodline Keeper SLD #1157 (b),
 * Scryfall's PNGs at 1500 × 2100 — each region's light pixels (luma > 140:
 * the fill with the art through it, ink and pips left out; the title bar
 * x 230–1100 × y 112–188, the type bar x 140–1100 × y 1195–1285, the box
 * x 130–1370 × y 1330–1900) against the art beside it (x 15–55 and
 * 1445–1485 on the bars' rows; x 20–85 and 1415–1480, y 1330–1640, beside
 * the box), mean R / G / B:
 *                     title bar         type bar          text box
 *   Delver #722       206 / 201 / 229   195 / 192 / 221   194 / 189 / 217
 *     art beside      145 / 146 / 188    99 /  62 /  96   112 /  60 / 102
 *   Esika #1155       179 / 199 / 221   183 / 204 / 223   191 / 207 / 224
 *     art beside       70 /  87 / 143   167 / 187 / 219   155 / 163 / 204
 *   Avacyn #1156      214 / 221 / 241   206 / 198 / 219   208 / 199 / 221
 *     art beside      192 / 173 / 190   205 / 118 / 132   168 /  81 / 117
 *   Bloodline #1157   204 / 212 / 231   187 / 194 / 215   199 / 207 / 230
 *     art beside      101 /  57 / 144   140 / 142 / 200   165 / 184 / 220
 * One least-squares fit over the twelve (a region = α × tint + (1 − α) × the
 * art beside it; ONE tint, one α for the two bars, one for the box): with
 * the bars at the pack's own α 230 (0.902) the tint is 203.2 / 211.1 / 231.3
 * and the box's α 0.885, rms 7.7 levels over the 36 readings — no better
 * with the bars' α left free (0.915; the box 0.895, the tint 202 / 210 /
 * 230). So, through the pack's own Title, Type and Rules masks (the regular
 * M15 pack's: they hold the fill whole, nothing of it outside them but the
 * outline's antialiasing): the fill's colour 252, 254, 255 → 203, 211, 231
 * in all three regions (a gain per channel, the bevels lighter than the fill
 * fading toward the neutral gain, the outline and shadows darkened with
 * it), the bars' alpha as drawn and the box's 191 → 226 (what shows through
 * it × 0.453: about 11 % of the art where the pack lets 25 % through).
 * Caveats: four printings of one drop, scanned; the art BESIDE a region
 * stands in for the art under it (the residuals reach 17 levels — Esika's
 * type bar); measured one region at a time at α 0.902 the title bar reads
 * lighter (208 / 218 / 237) and the type bar darker (197 / 205 / 226), within
 * the four cards' own spread (25 levels on a channel), so the pack's ONE
 * fill stays one. A second drop agrees on the ALPHA and not on the hue: the
 * 2026 one-faced light run (SLD #2387–#2391, #7080; its title bar dark) fits
 * its type bar at α 0.90 and its box at α 0.885, a WARM cream (box
 * 226 / 219 / 203) — print's tint is a drop's; this frame is the
 * double-faced fronts' look (a light title bar), so it takes theirs.
 */
export const BORDERLESS_LIGHT_PRINT_TONES = Object.freeze({
  title: Object.freeze({ from: [252, 254, 255], to: [203, 211, 231] }),
  type: Object.freeze({ from: [252, 254, 255], to: [203, 211, 231] }),
  rules: Object.freeze({ from: [252, 254, 255], to: [203, 211, 231], alpha: Object.freeze({ from: 191, to: 226 }) }),
});
/** The toned file (sourceTonesOf reads it): the white structure every light
 *  master is drawn on, through the regular M15 pack's masks — each clipped
 *  OFF the pack's Pinline mask, whose ring the Title mask's soft edge
 *  reaches: the pinline is the colour frame's on every key but `w`, whose
 *  ring is this file's own white and stays as drawn (the colour on the
 *  pinline alone; the tone is the fill's). */
const BORDERLESS_LIGHT_OFF_PINLINE = Object.freeze({ notMask: BORDERLESS_PINLINE_MASK });
export const BORDERLESS_LIGHT_SOURCE_TONES = Object.freeze({
  [BORDERLESS_LIGHT_STRUCTURE]: Object.freeze({
    masks: Object.freeze({ title: `${REG}/m15MaskTitle.png`, type: REG_TYPE_MASK, rules: REG_RULES_MASK }),
    clip: Object.freeze({ title: BORDERLESS_LIGHT_OFF_PINLINE, type: BORDERLESS_LIGHT_OFF_PINLINE, rules: BORDERLESS_LIGHT_OFF_PINLINE }),
    tones: BORDERLESS_LIGHT_PRINT_TONES,
    table: "BORDERLESS_LIGHT_PRINT_TONES",
  }),
});
/** The frame whose pinline a light master draws: the pack's own colour
 *  frame (w u b r g m), and for `c` 'Borderless (Alt)''s colourless frame
 *  (the pack lists none) — all on the white frame's ring rows. */
export const borderlessLightPinline = (k) =>
  k === "c" ? borderlessFrame("c") : `${GENERIC_SHOWCASE}/m15GenericShowcaseFrame${k.toUpperCase()}.png`;
/** A light master's layers, bottom → top: the white frame whole, then the
 *  key's pinline through the pack's Pinline mask (`w` is the white frame as
 *  it is: its own pinline is white). */
export function borderlessLightLayers(k) {
  if (k === "w") return [layer(BORDERLESS_LIGHT_STRUCTURE)];
  return [layer(BORDERLESS_LIGHT_STRUCTURE), layer(borderlessLightPinline(k), BORDERLESS_PINLINE_MASK)];
}
/** CC's regular silver artifact plate under every key (the light prints'
 *  one light plate), at M15's plate box. */
export const BORDERLESS_LIGHT_PT_FILE = `${REG}/m15PTA.png`;
const BORDERLESS_LIGHT_PT = Object.fromEntries(COLORS.map((k) => [k, BORDERLESS_LIGHT_PT_FILE]));

// --- 4.6f (wave 2a): the borderless legendary crown and the two-colour
// pinline on m15borderless / m15borderlessartifact — CC's autoBorderlessFrame
// (creator-23.js:1227–1266) with makeBorderlessFrameByLetter (:2034–2170)
// and cardFrameProperties's 'Borderless' style (:577–755).
//
// THE CROWN is CC's FLOATING crown (packM15LegendCrownsFloating.js), the one
// every crowned borderless print wears (FDN #294 / #309 / #324 / #330 /
// #336, DMU #435): 1500-native (1408×215), drawn 1:1 at 3.07/1.91/93.87×
// 10.24 %, its outline (1416×223) UNDER it at 2.8/1.72/94.4×10.62 — after
// CC ERASES the strip 3.94/2.77/92.14×1.77 % (rows 58–94 at HD), where the
// master's title-bar ring (the black outer line at rows 85–88 and, from row
// 89, the pinline ring in the frame's colour — white on W; one row higher on
// the gold frame — α 255 over x 94–1405) would show above the crown's inner
// edge and in its two end notches; the print's crown floats on the art and
// meets the bar on its own outline. An overlay can only add pixels, so the
// crown is baked into a second master per key, `<key>-legendary.png`
// (FrameProfile.crownMasters), beside the plain one; nothing else in the
// master changes (the plain masters rebuild byte-identical). The crown
// letter is the master's: the colour, M on the gold frame, C on
// m15borderless's see-through colourless frame, A on the artifact dress
// (its colourless master IS CC's artifact frame; CC's crown letter for an
// Artifact type line is A). CC's unlisted 'Artifact Legend Crown (Alt)' is
// not used (autoBorderlessFrame never picks it).
//
// THE PAIR: a two-colour borderless print splits only its PINLINE — the
// first colour left, the second right, around the title and type bars (FRA
// #376 / #377, HOB #213, TLA #306, BLC #86, MH2 #321, FRA #461; FDN
// #343–351); the bars, box and bottom bar keep the gold M frame's. So the
// pair master is the M frame with the two colours' frames lerped across the
// pinline ramp (40→60 %W, m15's: the uncrowned FDN pairs #344 / #345
// measure 42.0–43.4 / 50.2–51.2 / 58.4–59.0 at 10 / 50 / 90 % on both
// rings) through the pack's own Pinline mask — CC's Pinline / pinlineRight
// layers, untilted (its maskRightHalf.png tilts +1.35 %W). Under that
// pinline the split dress first takes CC's Rules and Type regions (the
// regular M15 masks CC's own stack lists for those layers) from the two
// colour frames, IN PLACE of the M frame's (`replace`): the box is the same
// dark α128 pixels on every colour, but CC's gold M frame draws its type-bar
// and box rings ONE ROW HIGHER than the colour frames (which agree with each
// other, and with L, pixel for pixel there), so with the M frame kept whole
// a 1 px line of the M ring's gold (246,210,98) stayed above the masked
// pinline at the text box's top and bottom edges — rows 1302 (1,276 px) and
// 1936 (1,278 px) at HD — which no print has (FDN #344 / #345 go black
// straight into the pinline; skeptic 2026-10-02, fixed in #449's review
// follow-up: the 20 split masters and twins re-cut, rows 1181–1936 only).
// The hybrid dress, on the L frame, needs no such layer. A HYBRID cost prints the same split
// pinline over CC's grey 'Land Frame' bars (2X2 #374 / #385, SPG #142 /
// #144, ECL #292–296: cardFrameProperties's typeTitle 'L' for a hybrid
// pair), so m15borderless builds a "hybrid" dress too, `<pair>-h`, on the L
// frame; the artifact dress keeps the split only, like m15artifact (a
// hybrid artifact falls back to it). The pair's crown is its two floating crowns
// lerped across PAIR_RAMPS.crownFloating (40→60: FDN's seven crowned pairs,
// de-shaded against the set's crowned monos inside the crown's alpha,
// measure 41.6 / 50.0 / 58.4 on the crown's top band and 41.6 / 50.2 / 58.8
// on its wrap — wider than the standard band's 45→55).
const CROWNS = "img/frames/m15/crowns";
/** CC's floating crown of a letter (w u b r g m a l c). */
const floatingCrown = (k) => `${CROWNS}/m15Crown${k.toUpperCase()}Floating.png`;
/** The floating crown's pieces at CC's bounds (card %), and the ramp its
 *  pairs split across. */
export const BORDERLESS_CROWN = Object.freeze({
  crown: Object.freeze({ leftPct: 3.07, topPct: 1.91, widthPct: 93.87, heightPct: 10.24 }),
  outline: Object.freeze({ leftPct: 2.8, topPct: 1.72, widthPct: 94.4, heightPct: 10.62 }),
  erase: Object.freeze({ leftPct: 3.94, topPct: 2.77, widthPct: 92.14, heightPct: 1.77 }),
  outlineSrc: `${CROWNS}/m15CrownFloatingOutline.png`,
  /** CC's 'Legend Crown Border Cover' on this frame: img/black.png, ERASED. */
  eraseSrc: "img/black.png",
  ramp: PAIR_RAMPS.crownFloating,
});
/** The crowned twin of a master key: `w` → `w-legendary`, `wu` →
 *  `wu-legendary` (lib/cards/frame-reference-registry.ts
 *  LEGENDARY_MASTER_SUFFIX). */
export const LEGENDARY_MASTER_SUFFIX = "-legendary";
export const legendaryKey = (k) => `${k}${LEGENDARY_MASTER_SUFFIX}`;
/** A layer drawn at CC's bounds (`at`, a card-% rect) instead of over the
 *  whole canvas: the image is resized to the box and placed there. */
const placed = (src, at, extra = {}) => ({ src, at: { ...at }, ...extra });
/** CC's erase (a pack's `erase: true`; makeBorderlessFrameByLetter's Crown
 *  Border Cover): the layer's alpha is CUT from the layers below
 *  (destination-out), nothing is drawn. */
const erasing = (src, at) => ({ src, at: { ...at }, erase: true });

/**
 * The floating crown's layers, drawn over a borderless master in CC's
 * order: the erased strip, the outline, the crown — one letter's crown, or a
 * pair's two crowns (`[a, b]`) lerped across the floating-crown ramp.
 */
export function borderlessCrownLayers(crown) {
  const [a, b] = Array.isArray(crown) ? crown : [crown, null];
  return [
    erasing(BORDERLESS_CROWN.eraseSrc, BORDERLESS_CROWN.erase),
    placed(BORDERLESS_CROWN.outlineSrc, BORDERLESS_CROWN.outline),
    b
      ? placed(floatingCrown(a), BORDERLESS_CROWN.crown, { right: floatingCrown(b), ramp: [...BORDERLESS_CROWN.ramp] })
      : placed(floatingCrown(a), BORDERLESS_CROWN.crown),
  ];
}

/** A borderless pair master's layers: the gold M frame (the "split" dress:
 *  gold bars, FDN #343–351) or CC's grey 'Land Frame' L (the "hybrid" dress:
 *  the grey bars every hybrid borderless print wears — 2X2 #374 / #385, SPG
 *  #142 / #144, ECL #292–296 — CC's typeTitle 'L' for a hybrid pair), then
 *  the pair's two frames lerped across the pinline ramp through the pack's
 *  Pinline mask. Keys: `<pair>` and `<pair>-h`. */
export function borderlessPairLayers(pair, dress = "split") {
  const [a, b] = pair.split("");
  /** The pair's two frames lerped across the pinline ramp, through `mask`. */
  const colours = (mask, extra = {}) => ({
    src: borderlessFrame(a),
    right: borderlessFrame(b),
    ramp: [...PAIR_RAMPS.pinline],
    mask,
    ...extra,
  });
  return [
    layer(borderlessFrame(dress === "hybrid" ? "l" : "m")),
    // CC's gold M frame draws its type bar and text box ONE ROW HIGHER than
    // the colour frames (which agree with each other, and with L, pixel for
    // pixel there): under the masked pinline the M frame's own ring row
    // would stay — a 1 px gold line above the box's top and bottom pinline
    // (rows 1302 and 1936). So the gold dress takes CC's Rules and Type
    // regions from the colour frames, IN PLACE of the M frame's (`replace`:
    // source-over would double the translucent box). The L frame needs none.
    ...(dress === "hybrid" ? [] : [colours(REG_RULES_MASK, { replace: true }), colours(REG_TYPE_MASK, { replace: true })]),
    colours(BORDERLESS_PINLINE_MASK),
  ];
}

/**
 * A borderless template's colour map (4.32's seven masters, unchanged, plus
 * 4.6f's): `frameOf` names the pack frame of a colour key (the see-through C,
 * or the artifact dress's A for its colourless), `crownOf` the crown letter
 * (the same letters), `dresses` the pair dresses the profile declares
 * (FrameProfile.twoColorMasters: "split", and m15borderless's "hybrid").
 * Every master gets its crowned twin: the seven colours, and the pairs of
 * each dress.
 */
function borderlessMasters(frameOf, crownOf, dresses) {
  /** @type {Record<string, Array<{ src: string }>>} */
  const out = {};
  for (const k of COLORS) {
    out[k] = [layer(borderlessFrame(frameOf(k)))];
    out[legendaryKey(k)] = [layer(borderlessFrame(frameOf(k))), ...borderlessCrownLayers(crownOf(k))];
  }
  for (const dress of dresses) {
    for (const pair of TWO_COLOR_PAIRS) {
      const key = dress === "hybrid" ? `${pair}-h` : pair;
      out[key] = borderlessPairLayers(pair, dress);
      out[legendaryKey(key)] = [...borderlessPairLayers(pair, dress), ...borderlessCrownLayers(pair.split(""))];
    }
  }
  return out;
}
const BORDERLESS_ANATOMY_NOTES = [
  "legendary crown (TODO 4.6f, wave 2a): CC's FLOATING crown (packM15LegendCrownsFloating.js) baked into a second master per key, <key>-legendary.png, as autoBorderlessFrame draws it — the strip 3.94/2.77/92.14×1.77 % ERASED from the frame (CC's Crown Border Cover with erase: the master's title-bar ring there), the outline at 2.8/1.72/94.4×10.62 % under the crown at 3.07/1.91/93.87×10.24 %, all 1500-native (no resample); the crown letter is the master's (C for the see-through colourless frame, A for the artifact dress, M for gold); the plain masters are untouched",
  "two-colour pair masters (TODO 4.6f, wave 2a): the gold M frame with the pair's two frames lerped across the UNTILTED pinline ramp 40→60 %W (scripts/lib/pair-ramp.mjs) through the pack's Pinline mask — the prints split only the pinline (FRA #376 / #377, HOB #213, TLA #306, BLC #86, MH2 #321, FRA #461, FDN #343–351), first canonical colour on the left; under it the same lerp replaces CC's Rules and Type regions (the regular M15 masks), because the gold frame draws its type-bar and box rings one row higher than the colour frames and would leave a 1 px gold line above the box's top and bottom pinline (rows 1302 / 1936 at HD) that no print has; a pair's crown is its two floating crowns lerped across 40→60 (PAIR_RAMPS.crownFloating, measured on FDN's crowned pairs), <pair>-legendary.png",
  "hybrid pair masters <pair>-h.png (m15borderless only, TODO 4.6f): CC's grey 'Land Frame' L (the grey bars every hybrid borderless print wears — 2X2 #374 / #385, SPG #142 / #144, ECL #292–296; cardFrameProperties's typeTitle 'L' for a hybrid pair) with the same split pinline; their crowned twins <pair>-h-legendary.png; the P/T plate is the pack's 'Colorless Power/Toughness' (plateKeyFor's grey 'c' = pt/l.png), as CC's pt 'C' for an L typeTitle",
];

// --- 4.33 'Borderless' and 'Tall Borderless' planeswalkers — CC
// packPlaneswalkerBorderless.js / packPlaneswalkerTallBorderless.js
// (groupPlaneswalker.js:3 and :6). 1500×2100 native (no resample): the
// regular planeswalker master without its frame body and border — title bar
// 57–211 px, type bar 1160–1313 (tall: 1022–1175), the ability window x
// 180–1383 with its badge rim, the shield, an opaque bottom bar from 1922 px
// and fins up the side edges from ~80 % H; everything else α 0, so the art
// runs to the top and side edges. The regular pack lists W U B R G M,
// 'Artifact' (a) and 'Land' (l) and no colourless frame; the tall pack adds
// 'Colorless' (c). The ability stripes are the renderer's (CC draws them
// before the frame), so the shield is cut out of each master and drawn again
// above them, as on m15pw.
const PW_BORDERLESS = "img/frames/planeswalker/borderless";
const PW_TALL_BORDERLESS = "img/frames/planeswalker/tallBorderless";
const PW_LOYALTY_MASK = "img/frames/planeswalker/maskLoyalty.png";
/** The regular pack's 'Artifact Frame' (our colourless walker) is
 *  see-through: bars α 191, the ability window's rim α 234 — every other
 *  colour's rim, and the tall pack's 'Colorless Frame' rim in the same
 *  colour, are α 255. Its alpha × 255/234 (clamped at 1) makes the rim and
 *  its join with the bottom bar opaque; the bars go 0.75 → 0.82 (the tall
 *  pack's colourless bars are 0.85). */
export const PW_COLOURLESS_RIM_GAIN = 255 / 234;
/** The gold (m) walker's bar faces, MATCHED TO THE PRINTS (owner round 15,
 *  2026-09-29). CC's 'Multicolored Frame' paints the title and type faces a
 *  flat tan; every mono-gold borderless walker print — the 13 exact ones:
 *  Tamiyo BLC #100, Narset IKO #278, Nicol Bolas MED #GR4, Sarkhan MED #WS8,
 *  Jace FRC #1, Nicol Bolas MED #WS6, Dakkon MH2 #304, Dihada MH2 #305,
 *  Nicol Bolas SLC #2017, Lord Windgrace SLD #1184 and SPG #14, Nicol Bolas
 *  SLD #1246, Aminatou SLD #1421 — prints a pale cream face veined with
 *  that gold. So the pack's own 'White Frame' is drawn over the m frame
 *  through CC's Title and Type masks (the pack's own way of mixing frames)
 *  as a recolour at 90 %, weighted by the white face's luminance from 235
 *  (its grey marble veins: the gold shows) to 250 (its brightest ground:
 *  90 % white) — fitted to the 26 bars' pooled face colour and luminance
 *  quantiles. On the face rectangles of
 *  tests/unit/frames/fixtures/gold-walker-prints.json: prints luma 202 per
 *  bar on average (168–235, interquartile 189–212), red − blue 60
 *  (interquartile 44–78); ours 204 and 56; CC's tan 183 and 80, outside
 *  both. The gold rims (Pinline), the window, the shield, the bottom bar
 *  and the alpha stay the m frame's. tests/unit/frames/gold-walker-faces
 *  .test.ts holds a built master to the prints' range. */
export const PW_GOLD_FACE = Object.freeze({ opacity: 0.9, lumaRamp: Object.freeze([235, 250]) });
const PW_TITLE_MASK = `${PW}/planeswalkerMaskTitle.png`;
const PW_TYPE_MASK = `${PW}/planeswalkerMaskType.png`;
const PW_TALL_TYPE_MASK = "img/frames/planeswalker/tall/planeswalkerTallMaskType.png";
/** The gold walker: the m frame, its title and type faces recoloured with
 *  the pack's white frame through CC's Title and Type masks (PW_GOLD_FACE). */
const goldWalker = (folder, typeMask) => [
  layer(`${folder}/m.png`),
  recolour(`${folder}/w.png`, PW_TITLE_MASK, PW_GOLD_FACE),
  recolour(`${folder}/w.png`, typeMask, PW_GOLD_FACE),
];
const PW_BORDERLESS_PACK = "packPlaneswalkerBorderless.js 'Borderless' (groupPlaneswalker.js:3)";
const PW_TALL_BORDERLESS_PACK = "packPlaneswalkerTallBorderless.js 'Tall Borderless' (groupPlaneswalker.js:6)";

// --- 4.39 'Fullart Basics (2022)' — CC packTextlessBasics2022.js
// (groupTextless-4.js:5). 1500×2100 native, opaque black ring; a title bar
// and a type bar with the mana-symbol socket at its left end. The pack's
// masks are maskPinline, the regular M15 Title, maskType and maskBorder; the
// borderless key needs only the last.
const BASICS_2022 = "img/frames/textless/2022";
const BASICS_2022_BORDER_MASK = `${BASICS_2022}/maskBorder.png`;
/** Frame per colour key: CC has no colourless basic, so `c` (Wastes) wears
 *  the pack's "Colorless Frame" l.png. */
const basics2022Frame = (k) => `${BASICS_2022}/${k === "c" ? "l" : k}.png`;
/** The 168×168 mana-symbol discs (bounds 62/1752 px = 4.13/83.43/11.2×8.0 %),
 *  drawn by the profile's basic-land symbol slot (TODO 3.24). No `m`: there
 *  is no multicolour basic land. */
const BASICS_2022_SYMBOLS = Object.fromEntries(["w", "u", "b", "r", "g", "c"].map((k) => [k, `${BASICS_2022}/s${k}.png`]));

// --- 4.40 / 4.41 — the older full-art basic designs, black-bordered.
// 'Fullart Basics (ZEN)' (packZendikarBasic-1.js, groupTextless-4.js:7):
// the stone ring around a window, the title bar, and the split type bar with
// a centred medallion (BFZ, OGW, AKH, HOU, ZNR; MH1's snow and ZEN / J14 on
// the 2003 frame are the same design, nearest). 'Fullart Basics (SNC)'
// (packTextlessBasicsSNC.js, :5): the same bars with the art under a white
// ring, no stone. 'Fullart Basics (THB)' (packTextlessBasics.js, :6): the
// title bar and a plain "Basic Land — Plains" bar, no symbol (THB, 2XM,
// DMU, SPM, SOS, PLG25). All 1500×2100 native with an opaque black border.
const ZEN_BASICS = "img/frames/textless/zendikar";
const SNC_BASICS = "img/frames/snc/basics";
const THB_BASICS = "img/frames/textless/basics";
/** Frame per colour key: no colourless basic in these packs either, so `c`
 *  (Wastes — OGW #183 / #184 print the stone design) wears the packs'
 *  'Colorless Frame' l.png. */
const olderBasicFrame = (folder, k) => `${folder}/${k === "c" ? "l" : k}.png`;
/** The ZEN pack's Frame mask: the field around the window, the title bar and
 *  the type bar (the stone ring on the prints). */
const ZEN_BASICS_FRAME_MASK = `${ZEN_BASICS}/frame.png`;
/** The medallion's mana symbols, both split-bar packs' (600×600 SVG, drawn
 *  at bounds 42/78.67/16×11.43 %), published as `symbol/<key>.png`. No `m`. */
/** The white sun, PipGlyph's shading over CC's shape (owner Round 64:
 *  CC's is white with a lavender rim, fainter than print's shaded cream sun
 *  on the cream medallion). Px of the 600 × 600 symbol, which the
 *  medallion draws at 228 px of the HD card (× 0.38): the shadow 4 px left
 *  and 5 px down at HD, blurred ~2 px, near-black, as BFZ #250 / SNC #272 print it. */
export const WHITE_MEDALLION_SYMBOL = { fill: [246, 244, 234], shadow: [38, 30, 24], shadowOpacity: 1, dx: -8, dy: 14, blur: 3 };
const ZEN_BASICS_SYMBOLS = Object.fromEntries(["w", "u", "b", "r", "g", "c"].map((k) => [k, `${ZEN_BASICS}/s${k}.svg`]));
/** The medallion of both split-bar packs, measured on their masters (the
 *  same circle: α 1 from 1621 px at x 750, half-widths 36 / 74 / 101 / 120 px
 *  at rows 1625 / 1640 / 1660 / 1680 — centre (750, 1772), r 151). */
const SPLIT_BAR_MEDALLION = { cx: 750, cy: 1772, r: 151, pad: 2, feather: 2 };
/**
 * The ZEN pack onto its prints (TODO 4.40; the 52 black-bordered stone-ring
 * printings BFZ #250–274, OGW #183–184, AKH #250–254, HOU #185–189, ZNR
 * #266–280, Scryfall PNGs at 1500×2100, medians — measured 2026-10-14): the
 * title bar (top 104 / 104, bottom 232 / 233), the window's sides (112 / 115,
 * 1386 / 1387), the medallion (top 1640 / 1640, bottom 1917 / 1918) and the
 * black border (1948 / 1947) sit where the pack draws them; the TYPE BAR sits
 * 7 px lower on every printing (inner top 1716 → 1723, range 1721–1729;
 * bottom 1845 → 1851). So the bar moves 7 px down and the medallion stays.
 */
export const ZEN_BASIC_RECUT = { bar: { fromY: 1690, toY: 1868, dy: 7 }, medallion: { ...SPLIT_BAR_MEDALLION, dy: 0 } };
/**
 * The SNC pack onto its prints (SNC #272–281; measured 2026-10-14): the bar
 * prints 13 px higher than the pack draws it (dark rim 1711 → 1698–1701,
 * inner top 1716 → 1702–1706, bottom rim 1833 / 1845 → 1820 / 1832) and the
 * medallion 18 px higher (top rim 1636 → 1616–1617, inner 1640 → 1620–1622;
 * bottom 1901 / 1905 / 1916 → 1884 / 1888 / 1900). The title bar and the
 * window's sides are the pack's within 1–4 px. BRO #278–287 is NOT this
 * look (no ring round the window, the bars ~80 px lower): nearest.
 * The art's lower edge rides the bar: the prints end it 13–17 px above the
 * pack (x 300: 1930–1932 vs 1948; x 100, in the rounded corner: ~1862 vs
 * 1868), so the moved band runs on through the corners to the border's
 * black (row 1960), and the medallion's old cap below the bar (rows from
 * 1856) is cleared to the art before it moves.
 */
export const SNC_BASIC_RECUT = {
  bar: { fromY: 1690, toY: 1960, dy: -13 },
  medallion: { ...SPLIT_BAR_MEDALLION, dy: -18, keepRows: [1696, 1856] },
};

// --- 4.25 / 4.39 — the Universes Beyond full-art basic: Card Conjurer's
// 'Fullart Basics (Universes Beyond)' (packTextlessBasics2022UB.js,
// groupTextless-4.js:4): the 2022 design — a title bar, then "Basic Land —
// Plains" with the symbol in a disc at its left end — painted in the
// Universes Beyond pack's smooth, streaked bars, with the triangle stamp
// under the type bar. 1500×2100 native; its masks are the 2022 pack's
// (maskPinline, the regular M15 Title, maskType, maskBorder), and every
// file's ALPHA is the 2022 pack's value for value (0 of 3,150,000 pixels
// differ on w, u and l: the same geometry as `m15fullartland`), so the
// profile is m15fullartland's. Its discs are the 2022 pack's s?.png (the
// pack names the same files).
//
// Measured on the prints first (Scryfall PNGs at 1500 × 2100, 2026-11-30;
// `t:basic is:fullart stamp:triangle`, 100 black-bordered printings): 87
// print this design — LTR #272–281 and #713–722, PIP #317–326 and
// #845–854, ACR #101–110, FIN #294–309 (#309 the Wastes) and #572–576, FIC
// #478–482, SLD #795★ (a Wastes) and #1939–1943, and REX #21–25 (two faces
// of it, a reversible card) — and 13 Secret Lair basics print the
// Universes Beyond bars with NO disc (SLD #448–452, #704–706, #1088–1092):
// not this pack's, nearest.
//   • GEOMETRY: the prints' bars, the band under the type bar and the black
//     border sit where FDN's 2022 printings put them (the same rows within
//     1 px at x 400 on LTR, PIP, ACR, FIN and FDN #286), which
//     m15fullartland already reproduces: no re-cut;
//   • TONES (the tone pass's method — UB_PRINT_TONES': the per-channel
//     median of the region's paper, sampled every 2 px, the brightest 5 %
//     and the darker 40 % left out — title bar x 140–1360 × y 118–198, type
//     bar x 260–1360 × y 1775–1895, past the disc): see UB_BASIC_PRINT_TONES.
const UB_BASICS = "img/frames/textless/2022/ub";
/** Frame per colour key: `c` (Wastes: FIN #309, SLD #795★) wears the pack's
 *  'Colorless Frame' l.png, the land grey. */
export const ubBasicsFrame = (k) => `${UB_BASICS}/${k === "c" ? "l" : k}.png`;
/** The pack's masks the tone reads (1500 × 2100, the files' own size). */
const UB_BASICS_MASK = Object.freeze({
  title: `${REG}/m15MaskTitle.png`,
  type: `${BASICS_2022}/maskType.png`,
});
/**
 * The pack's tones onto the prints (owner Round 57's rule for the Universes
 * Beyond family: toned before the first tick, onto the FILE, so every master
 * drawn from it follows). Read 2026-11-30 on 16 prints a colour (LTR, PIP,
 * ACR, FIN, REX and SLD #1939–1943; FIC #478–482 set aside — its five
 * images read 15–30 levels off every other set's, a cast of their own — and
 * the two Wastes, FIN #309 and SLD #795★), medians [min–max] against the
 * file:
 *   • the TITLE bar carries the accurate Universes Beyond pack's paint
 *     value for value (u 166,208,239, g 173,211,165, l 214,210,194 — as
 *     UB_PRINT_TONES' `from`), and the prints read as the bordered family's
 *     do: blue 181,211,239 [167–188, 207–213, 237–241] (Δ +15 in red, as
 *     UB_EXTENDED_PRINT_TONES.u), green 193,213,183 [183–197, 207–214,
 *     181–185] (Δ +20 / +2 / +18), the Wastes' land grey FIN #309
 *     196,185,177 (UB_PRINT_TONES.l.title's target, 197,186,177; SLD #795★
 *     reads the file's own 218,213,194 — one Secret Lair print, set aside);
 *     white, black and red within 6 a channel: left alone;
 *   • the TYPE bar (and the disc's face, which the pack's Type mask holds)
 *     is painted LIGHTER than the title bar in every file (w 233,225,207
 *     against its title's 222,217,200) where every print darkens it: white
 *     217,208,188 [213–219, 204–209, 185–189], blue 166,202,235 [152–173,
 *     197–204, 233–237], black 199,195,191 [197–205, 193–203, 189–200], red
 *     247,183,155 [238–252, 181–187, 150–157], green 180,207,171 [173–186,
 *     200–208, 166–172], the Wastes FIN #309 190,179,171 and SLD #795★
 *     201,185,175 (their mean). The control: the 2022 pack against FDN /
 *     DSK / TDM reads within 2–8 on both bars, so the reading is the pack's,
 *     not the method's.
 */
export const UB_BASIC_PRINT_TONES = Object.freeze({
  w: Object.freeze({
    type: Object.freeze({ from: [233, 225, 207], to: [217, 208, 188] }),
  }),
  u: Object.freeze({
    title: Object.freeze({ from: [166, 208, 239], to: [181, 211, 239] }),
    type: Object.freeze({ from: [168, 218, 255], to: [166, 202, 235] }),
  }),
  b: Object.freeze({
    type: Object.freeze({ from: [214, 207, 200], to: [199, 195, 191] }),
  }),
  r: Object.freeze({
    type: Object.freeze({ from: [253, 180, 136], to: [247, 183, 155] }),
  }),
  g: Object.freeze({
    title: Object.freeze({ from: [173, 211, 165], to: [193, 213, 183] }),
    type: Object.freeze({ from: [193, 233, 182], to: [180, 207, 171] }),
  }),
  l: Object.freeze({
    title: UB_PRINT_TONES.l.title,
    type: Object.freeze({ from: [219, 211, 193], to: [196, 182, 173] }),
  }),
});
const ubBasicSourceTone = (letter) =>
  Object.freeze({
    masks: Object.freeze(Object.fromEntries(Object.keys(UB_BASIC_PRINT_TONES[letter]).map((region) => [region, UB_BASICS_MASK[region]]))),
    tones: UB_BASIC_PRINT_TONES[letter],
    table: `UB_BASIC_PRINT_TONES.${letter}`,
  });
/** The pack files toned (sourceTonesOf reads it); m.png — the gold frame,
 *  built so the key has a master and never offered — as drawn. */
export const UB_BASIC_SOURCE_TONES = Object.freeze(
  Object.fromEntries(Object.keys(UB_BASIC_PRINT_TONES).map((letter) => [`${UB_BASICS}/${letter}.png`, ubBasicSourceTone(letter)])),
);
/**
 * The triangle stamp's notch on the Universes Beyond full-art basic (TODO
 * 4.25): print hangs the stamp under the type bar, in a black notch the
 * border runs up into round it across the band of art under the bar (the
 * art shows either side). The pack's piece is its 'Gray Holo Stamp'
 * (ub/grayStamp.png, 186 × 82 at its stampBounds 657/1907 px, 1:1 — the
 * pack is 1500 px native): a black trapezoid from the bar's foot down to
 * the border with the triangle in it, the same piece for every colour. Its
 * grey triangle is a capture of the hologram's shape: blacked out whole
 * (grown 1 px), then the Universes Beyond hole (lib/cards/holo-stamp.ts
 * UB_STAMP_HOLE — the prints' triangle here: its top edge at 1920–1921 px
 * on LTR #276 / #277, PIP #321, ACR #105, FIN #300, the apex at 1988–1991,
 * 707–795 px wide at row 1950 against the hole's face 708–793) plus 2 px
 * cut clear and the 2 px round it painted black. The box: 2 px round the
 * piece across, and down past the hole's foot (1999 px) and its ring.
 */
export const UB_BASIC_NOTCH_BOX = Object.freeze({ x: 655, y: 1905, width: 190, height: 100 });
export const UB_BASIC_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "c", "m"]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "c", "m"].map((k) => [k, `${UB_BASICS}/grayStamp.png`]))),
  placeAt: Object.freeze({ x: 657, y: 1907, width: 186, height: 82 }),
  compositeSize: Object.freeze({ width: 1500, height: 2100 }),
  shape: Object.freeze({
    size: Object.freeze({ width: UB_BASIC_NOTCH_BOX.width, height: UB_BASIC_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (UB_BASIC_NOTCH_BOX.x / 1500) * 100,
      topPct: (UB_BASIC_NOTCH_BOX.y / 2100) * 100,
      widthPct: (UB_BASIC_NOTCH_BOX.width / 1500) * 100,
      heightPct: (UB_BASIC_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  stampShape: `${UB_BASICS}/grayStamp.png`,
});

// --- 4.52 'Planeswalker Emblems' — CC packEmblem.js: ONE master, the M20
// design (2019-07-12 on: TM20 #11, TFDN #24 / #25, TBLB #30, TDSK #17,
// TFRA #16). 1500×2100 native, opaque black border; the planeswalker spark
// is clear (α 0) from 11.67 to 66.38 %H and its tail runs on down through
// the type bar and the text box as 80 % white (α 204), so the art shows
// faintly under it as the prints show it (CC's artBounds run to 90.44 %H).
const EMBLEM = "img/frames/token/emblem/frame.png";

/**
 * The emblem's spark ray, bridged over at the art window's top (owner
 * decision 2026-09-29, "exact slot + frame bridged over the tip"). The art
 * window is Scryfall's art_crop box at the prints' scale, from 250.4 px, and
 * the one part of the spark above it is the top of the centre ray: CC's ray
 * runs up to the silver bar under the name (its clear rows start under the
 * bar's black shadow, 233–246), where an art_crop has no pixels. So the
 * frame's silver closes over the ray's top instead and the ray ends 18 px
 * short of the bar, at 251 — the first row the art covers whole:
 *
 * - rows [fromY, toY) × columns [x0, x1) — the bar's shadow and the silver
 *   under it, across the ray and its two edges — take the frame on either
 *   side (each row's pixel at `anchors[0]` and `anchors[1]`, the plain silver
 *   beyond the ray's highlight line and its outline), blended across, so the
 *   bar's shadow runs on unbroken and the silver below it joins up; left of
 *   the ray, the frame's own pixels (its bevel and highlight line) fade back
 *   in over the last `fadeRows` rows above the new tip;
 * - the tip is the spark's own edge turned across the top: the colour
 *   profile of the ray's right edge (its dark outline into the silver, by
 *   distance from the edge's α-½ line, sampled on rows [edgeRows) of the
 *   composite itself) is drawn by distance from the new tip — its top edge at
 *   `toY`, its corners rounded to `radius` — and it lightens towards the
 *   left edge (× the fraction across, to the power `fadePow`), which has no
 *   outline: the side rays' tips are drawn that way, dark over the top right
 *   and light down the left.
 *
 * Everything above `toY` is opaque, so nothing but the art window's own
 * picture shows in the ray. Native px of the pack (1500 × 2100).
 */
export const EMBLEM_RAY_BRIDGE = {
  fromY: 233,
  toY: 251,
  x0: 723,
  x1: 780,
  anchors: [720, 780],
  fadeRows: 5,
  radius: 4,
  fadePow: 2,
  edgeRows: [255, 301],
};

/**
 * The emblem's name pill, toned onto the prints (owner evidence
 * 2026-09-29: our pill read luma 94–97 against the prints' 54–60, the name's
 * ink included). Why: CC's pack draws frame.png ALONE — packEmblem.js has no
 * darkening layer and creator-23.js does nothing for version 'emblem' — and
 * that file paints the pill as a light gradient, luma ~140 at the ends to
 * ~50 at the centre (median 90 over the name band, rows 128–199 ×
 * 150–1349), where the six M20-design prints (TFDN #24 / #25, TM20 #11,
 * TDSK #17, TBLB #30, TFRA #16; Scryfall PNGs at 1500 × 2100) print a dark
 * pill, luma ~97 at the ends and 45–60 across its length. (The silver, the
 * type pill and the text box are toned too: EMBLEM_SILVER_TONE,
 * EMBLEM_TYPE_PILL_TONE, EMBLEM_TEXT_BOX_TONE.)
 *
 * The pill's body — rows [fromY, toY): under CC's top highlight (105–110,
 * kept), above its lower lip (211–216, kept); the pixels 4-connected to
 * `seed` whose luma is ≥ `minLuma`, which the pill's dark outline bounds —
 * has its colour multiplied by `gain`, piecewise-linear in the distance from
 * the pill's centre (`centreX`), fitted by least squares on the prints'
 * per-pixel median with their name ink masked out: mean |Δluma| 40.3 → 5.2,
 * the band's median 90 → 52 (the prints' 52). CC leaves a 30 px band down
 * the pill's middle at α 242 (the spark's ray drawn on through the bar,
 * showing the art under it); the prints' pill is opaque, so the toned body
 * is. Native px of the pack (1500 × 2100).
 */
export const EMBLEM_NAME_PILL_TONE = {
  seed: { x: 750, y: 160 },
  fromY: 111,
  toY: 211,
  minLuma: 30,
  centreX: 749.5,
  /** [distance from centreX in px, gain] — held at the last knot past it. */
  gain: [
    [0, 0.8],
    [100, 0.6],
    [200, 0.64],
    [300, 0.54],
    [400, 0.52],
    [500, 0.58],
    [600, 0.66],
    [700, 0.83],
  ],
};

/**
 * The emblem's silver, toned onto the prints (owner decisions 2026-09-29:
 * round 12 "the silver ~30–45 luma lighter" than the six M20-design prints;
 * round 12b "fit each side separately"). CC's silver — the ring down both
 * sides and the body round the spark — is lit evenly, left and right alike;
 * the prints' is not: beside the spark's base it reads 113–122 on the left
 * and 178–187 on the right (CC 160 and 179), beside the text box 117–122 and
 * 162–168 (CC 149 both), and the right rail is the darkest silver on the
 * card (78–92, the left 117–124; CC 137–142).
 *
 * The silver is every pixel of rows [bodyFromY, bodyToY) — from the name
 * bar's shadow down to the type bar's rim: the silver, the spark's outline,
 * the bar's shadow — but the spark's tail and the glow above the type bar
 * (CC paints both pure white, translucent: they stay as drawn), and in the
 * rows [fromY, bodyFromY) and [bodyToY, toY) beside the bars, each row from
 * either edge inwards up to the first pixel of luma ≥ `stopLuma` (a bar's
 * light rim: the rims, the bars and the box keep CC's tone, which the prints
 * match or print lighter). Its colour is multiplied by a gain bilinear in the
 * SIGNED offset x − `centreX` (knots `dx`, the left half negative) and the
 * row (knots `rows`), held past the outer knots; `gain[row][dx]`. Each half
 * has its own five knots, fitted on its own side of the prints, and the
 * centre segment (±100 px) runs straight from one side's inner knot to the
 * other's, so the field is continuous everywhere: no seam at the centre line
 * and, bilinear, no step anywhere (no banding). The gains are a
 * least-squares fit of the prints' per-pixel median in the 50 px squares of
 * pure silver (the round-12 square map) and in 20-row slices of the rails and
 * the strips beside the bars, smoothed (second differences) and held to
 * 0.45–1.2, with each region's median — per side — pinned to the prints'
 * median (within 1.4 luma); the first row is 1 (the flat strip above the name
 * bar, which the prints print as a brushed pattern CC doesn't draw, keeps
 * CC's tone). A gain, not a fill: CC's highlights and shading stay.
 * Native px of the pack (1500 × 2100).
 */
export const EMBLEM_SILVER_TONE = {
  fromY: 60,
  bodyFromY: 233,
  bodyToY: 1407,
  toY: 1946,
  stopLuma: 170,
  centreX: 749.5,
  dx: [-680, -590, -450, -300, -100, 100, 300, 450, 590, 680],
  rows: [60, 150, 300, 500, 700, 900, 1100, 1300, 1407, 1550, 1750, 1946],
  gain: [
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [0.79, 0.87, 0.92, 0.9, 0.96, 0.99, 0.99, 1.08, 0.99, 0.85],
    [0.95, 0.85, 0.82, 0.74, 0.91, 0.96, 0.9, 1.2, 1.07, 0.8],
    [0.92, 0.86, 0.88, 0.84, 0.81, 0.81, 0.82, 1.14, 1, 0.7],
    [0.74, 0.82, 1.11, 0.78, 0.6, 1.08, 1.2, 1.19, 0.84, 0.55],
    [0.68, 0.8, 1.1, 0.9, 0.76, 1.11, 1.2, 1.2, 0.78, 0.45],
    [0.77, 0.94, 0.85, 1.2, 1.14, 1.12, 1.17, 1.08, 0.77, 0.45],
    [0.91, 1, 0.69, 0.72, 1.2, 1.2, 0.99, 0.97, 0.8, 0.85],
    [0.82, 0.89, 0.67, 0.5, 1.15, 1.2, 0.98, 0.96, 0.87, 0.98],
    [0.84, 0.82, 0.72, 0.65, 0.97, 1.05, 0.95, 0.93, 0.99, 1.07],
    [0.8, 0.79, 0.79, 0.8, 0.84, 0.87, 0.86, 0.91, 1.03, 1.14],
    [0.62, 0.7, 0.81, 0.86, 0.83, 0.8, 0.82, 0.88, 0.96, 1.03],
  ],
};

/**
 * The emblem's type pill, toned onto the prints (owner decision 2026-09-29:
 * it read 238 against the prints' 219–228). Its body — rows [fromY, toY),
 * under CC's top highlight (1422–1428, kept, as the prints print one); the
 * pixels 4-connected to `seed` with luma ≥ `minLuma`, which the pill's dark
 * outline bounds — has its colour multiplied by `gain`, a least-squares fit
 * on the prints' per-pixel median with "Emblem" and the set symbol masked
 * out (one gain: the fit by distance from the centre varied 0.93–0.98). The
 * spark's tail crosses the pill as CC's translucent white: it is toned with
 * the pill and keeps its alpha (`keepAlpha`), so the art still shows through
 * it. Native px of the pack.
 */
export const EMBLEM_TYPE_PILL_TONE = {
  seed: { x: 400, y: 1470 },
  fromY: 1429,
  toY: 1530,
  minLuma: 150,
  centreX: 749.5,
  gain: [[0, 0.94]],
  keepAlpha: true,
};

/**
 * The emblem's text box, toned onto the prints (owner decision 2026-09-29:
 * only if the prints measurably differ — they do: CC's box reads 237 where
 * all six prints read 226–232, a light blue-grey). Its interior — rows
 * [fromY, toY), the pixels 4-connected to `seed` with luma ≥ `minLuma`,
 * inside the box's light rim (202, kept: the prints print it lighter) — has
 * its colour multiplied by `gain`, a least-squares fit on the prints'
 * per-pixel median with the rules text masked out (one gain: by distance it
 * varied 0.94–0.98). The spark's tail keeps its alpha, as in the type pill.
 * Native px of the pack.
 */
export const EMBLEM_TEXT_BOX_TONE = {
  seed: { x: 400, y: 1700 },
  fromY: 1556,
  toY: 1938,
  minLuma: 215,
  centreX: 749.5,
  gain: [[0, 0.96]],
  keepAlpha: true,
};

/** The emblem's tones, in the order the importer applies them (their
 *  regions don't overlap). */
export const EMBLEM_TONES = [EMBLEM_NAME_PILL_TONE, EMBLEM_SILVER_TONE, EMBLEM_TYPE_PILL_TONE, EMBLEM_TEXT_BOX_TONE];

// ---------------------------------------------------------------------------
// The portrait layouts (TODO 4.21a, design 2026-09-29 §3.1 / §3.5 / §3.6):
// flip, adventure and aftermath from CC's own packs, each a native 1500×2100
// master copied 1:1. They replace the 241–375 px MSE composites
// (build-flip-frame.mjs, build-adventure-frame.mjs, build-aftermath-frame.mjs)
// that sat 30–80 px low (flip) or on softer, re-drawn paper (adventure,
// aftermath). Every colour is the pack's own file but for the colourless
// keys the packs lack (notes). Flip's P/T plates — one per creature half,
// as every printed M15 flip creature carries (C18 #134, CM2 #71; owner
// decision 2026-09-29: a correction) — are cut from CC's `<k>pt.png` (both
// plates in one image, drawn at FLIP_PT_BOUNDS through the pack's Top PT /
// Bottom PT masks) into pt/<k>-top.png and pt/<k>-bottom.png.
// ---------------------------------------------------------------------------
const FLIP = "img/frames/m15/flip";
const ADVENTURE = "img/frames/adventure/regular";
const AFTERMATH = "img/frames/m15/aftermath";
/** Where packFlip.js draws the P/T image (`bounds`): a 1360×1000 image at
 *  this box of the card, fractions of the card — 56/478 px, so 1:1. */
export const FLIP_PT_BOUNDS = { x: 0.0374, y: 0.2277, width: 0.9067, height: 0.4762 };
/** The pack's 'Top PT' / 'Bottom PT' masks: the card's top and bottom
 *  halves (rows 0–1049, 1050–2099), so each plate is cut on its own. */
export const FLIP_PT_MASKS = { top: "img/frames/topHalfSharp.svg", bottom: "img/frames/bottomHalfSharp.svg" };
/** Each plate's box on the 1500×2100 card, padded past its soft shadow (the
 *  image's alpha reaches 1179–1416 × 478–632 and 56–293 × 1324–1478 px; the
 *  bodies, α ≥ 128, 1200–1415 × 485–611 and 77–292 × 1331–1457). The FLIP
 *  profile's plateRects are these boxes in percent (a unit test keeps them
 *  in step). The bottom plate is drawn upside-down in the source, as the
 *  print shows it: the renderers draw it at its box unturned. */
export const FLIP_PT_BOXES = {
  top: { x: 1176, y: 475, width: 243, height: 160 },
  bottom: { x: 53, y: 1321, width: 243, height: 160 },
};
/** CC's flip P/T image per colour key (the 'Colorless Power/Toughness'
 *  cpt.png for c). */
const FLIP_PT_IMAGES = perColor((k) => `${FLIP}/${k}pt.png`);
/**
 * The re-cut of CC's flip masters' LOWER HALF onto the prints (TODO 4.21a
 * follow-up, layout v39; owner decision round 22, 2026-10-02). CC drew the
 * bottom half as the top half turned about the window's centre (the type
 * bars mirror about row 969.5, the name bars too); the two printed M15 flips
 * are not that symmetric. Measured on C18 #134 Budoka Gardener and CM2 #71
 * Nezumi Graverobber (Scryfall PNGs at 1500 × 2100, the master's profile
 * blurred to the scan's softness, per-band correlation and half-level
 * crossings, both prints within 0.5 px of each other): the window's inner
 * line and the type bar's dark top band (its outline and bevel) print 7 px
 * HIGHER than CC's (the line centred on rows 1311–1313 against CC's 1318.5,
 * the band's top edge 1324 against 1331.5; a per-band correlation 8.2 / 6.3
 * and 8.3 / 5.4), the bar's bottom outline and the text box's top edge 5 px
 * higher (the bar's bottom edge 1444.7 against 1449.7, the box's edge
 * 1466.5 against 1470.8; correlation 4.8–5.1 / 5.4–6.2), while the
 * upside-down name bar sits where CC draws it (−2 px, the other way, inside
 * the scans' tolerance). The print's own art edge reads 1308.5 by the
 * half-contrast detector, but that reading carries the scan's blur (the
 * same detector puts the window's TOP edge 3.5 px off on a line that agrees
 * within 0.5 px): the line is the mark. The top name bar, type bar, window
 * top and cost stay where v38 put them. So two pieces move up, split inside
 * the bevel's flat grey plateau (CC rows 1337–1342, luma ≈ 122 across the
 * bar): rows [fromY, splitY) — the window's lower rows, the inner line, the
 * pinline, the bar's outline and the first rows of its bevel — 7 px, and
 * rows [splitY, toY) — the rest of the bevel, the bar's face, its bottom
 * outline, the pinline below and the text box's top edge into its paper —
 * 5 px. The two rows that opens are the plateau repeated (the print's dark
 * top band is itself 3–5 px taller than CC's), cross-faded over
 * `blendSplit` rows (only the bar's 45° end-cap chamfers cross them; the
 * left one lies under the bottom plate). The top seam is inside the
 * window, where only the frame's side texture meets it (cross-faded over
 * `blendTop` rows, as the tokens' re-cuts); the bottom seam inside the
 * paper (`blendBottom`). Every row above fromY − 7 and from toY on is
 * CC's, byte for byte; the result: the window ends on row 1309 (CC's
 * 1316), the line on 1310–1313, the bar's face 1339–1444 on every colour
 * (both prints' 1339–1444; CC's 1344–1449), its bottom outline centred on
 * 1447 (the prints'), the paper from 1467 (CC's 1472) — held by
 * tests/unit/frames/flip-lower-block.test.ts. Native px of the pack
 * (1500 × 2100).
 */
export const FLIP_LOWER_RECUT = {
  fromY: 1290,
  splitY: 1340,
  toY: 1500,
  shiftTop: -7,
  shiftBottom: -5,
  blendTop: 24,
  blendSplit: 3,
  blendBottom: 24,
};
const NATIVE_1500 = "native 1500x2100, pixels copied 1:1 (no resample), corners rounded to the importer radius";

// ---------------------------------------------------------------------------
// The landscape layouts (TODO 4.21b, design 2026-09-29 §3.2 / §3.3 / §4.2):
// split and battle from CC's own packs, the first LANDSCAPE recipes
// (`orientation: "landscape"`, a 2100×1500 master cut at the one card corner
// — 64.5 px, 4.3 % of the SHORT side, as the bake cuts a landscape card).
// They replace the MSE composites in git (build-split-frame.mjs: two
// 240×345 half-frames on a black canvas, no coloured body round either
// half, the title bars 31 px above the prints'; the "375 m15 battle" module:
// no border, no siege arc, no icon, no defense shield — a transparent ring).
//   • split — the pack draws the card PORTRAIT (1500×2100) with every text
//     at −90°; `transform: "rotate-cw"` turns the composite a quarter turn
//     clockwise, a pure pixel permutation (rotateCwRgba8: no resample), so
//     the text is upright and the pack's "Right" set lands on our right half;
//   • battle — the pack's canvas is 2814×2010 (resetCardIrregularities);
//     `transform: "downscale"` is ONE Lanczos pass to 2100×1500, the M15
//     family's one-downscale rule (2010×2814 → 1500×2100, the same ratio).
// ---------------------------------------------------------------------------
const SPLIT = "img/frames/m15/split";
const FUSE = "img/frames/m15/split/fuse";
const BATTLE = "img/frames/m15/battle";
/** A landscape master's size: the portrait one turned. */
export const LANDSCAPE_OUT = Object.freeze({ width: OUT_H, height: OUT_W });
/** The size a recipe's masters are written at: 2100×1500 for a landscape
 *  recipe (`orientation: "landscape"`), else 1500×2100. */
export function outputSizeOf(def) {
  return def.orientation === "landscape" ? { ...LANDSCAPE_OUT } : { width: OUT_W, height: OUT_H };
}
/**
 * An 8-bit RGBA image turned a quarter turn CLOCKWISE: the pixel at (x, y)
 * of the `width × height` source lands at (height − 1 − y, x) of the
 * `height × width` result. A permutation of the pixels — nothing is
 * resampled, so every value of the source is in the result exactly once
 * (split's `transform: "rotate-cw"`). Returns a new buffer.
 */
export function rotateCwRgba8(buf, width, height) {
  if (buf.length !== width * height * 4) throw new Error(`rotateCwRgba8: ${buf.length} bytes is not ${width}×${height} RGBA`);
  const out = Buffer.alloc(buf.length);
  for (let y = 0; y < height; y += 1) {
    const tx = height - 1 - y;
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4;
      buf.copy(out, (x * height + tx) * 4, from, from + 4);
    }
  }
  return out;
}
/**
 * Whole blocks of an 8-bit RGBA image moved along one axis through the FLAT
 * zones between them (TODO 4.21b: the split's two halves and the battle's
 * two blocks, onto the prints — SPLIT_HALF_RECUT, BATTLE_BLOCK_RECUT).
 * `spec.axis` "x" moves columns, "y" rows. `spec.blocks` lists the blocks in
 * order: lines [from, to) of the source, landing `by` px further along
 * (negative = toward 0). Everything outside the blocks is a ZONE — before
 * the first block, between two, after the last — and a zone only grows or
 * shrinks, so it must be flat: each of its lines identical to the next over
 * the image's whole other side (the black border, the spine between the
 * split's halves, the battle's art window between its border and arc). The
 * result then holds every block byte for byte, `by` px from where it was,
 * and every zone as its one line repeated: nothing is resampled or blended
 * and no pixel of a block is lost. Throws when a zone isn't flat, when a
 * block leaves the image, when two blocks would meet (a zone keeps ≥ 1
 * line; an empty one stays empty) or when the blocks are out of order.
 * Returns a new buffer.
 *
 * `spec.resampleZones` (the fuse dress, TODO 4.7's fuse) names zones — by
 * index: 0 before the first block, i between block i − 1 and block i — that
 * need not be flat: each LINE of such a zone (each row, for axis "x") is
 * resampled to the zone's new length (Lanczos-3, premultiplied, the zone's
 * own pixels only — edge-replicated, never a block's), so a line that is
 * one colour across the zone comes out byte for byte the one line repeated,
 * as a flat zone does. Card Conjurer's fuse pack joins the split halves'
 * name and type bars and runs its fuse bar across the spine: those rows
 * are stretched, every black row is what split's flat spine gives.
 */
export function shiftBlocksRgba8(buf, width, height, spec) {
  if (buf.length !== width * height * 4) throw new Error(`shiftBlocksRgba8: ${buf.length} bytes is not ${width}×${height} RGBA`);
  const { axis, blocks } = spec;
  if (axis !== "x" && axis !== "y") throw new Error(`shiftBlocksRgba8: axis ${JSON.stringify(axis)}`);
  const lines = axis === "x" ? width : height;
  const across = axis === "x" ? height : width;
  const bad = (why) => new Error(`shiftBlocksRgba8: ${why} ${JSON.stringify({ axis, blocks, lines })}`);
  if (!Array.isArray(blocks) || blocks.length === 0) throw bad("no blocks");
  // Line `line` of the source equals line `other`, over the whole other side.
  const sameLine = (line, other) => {
    for (let i = 0; i < across; i += 1) {
      const a = (axis === "x" ? i * width + line : line * width + i) * 4;
      const b = (axis === "x" ? i * width + other : other * width + i) * 4;
      if (buf[a] !== buf[b] || buf[a + 1] !== buf[b + 1] || buf[a + 2] !== buf[b + 2] || buf[a + 3] !== buf[b + 3]) return false;
    }
    return true;
  };
  // src[t] = the source line the result's line t shows.
  const src = new Int32Array(lines).fill(-1);
  let sourceAt = 0;
  let targetAt = 0;
  // The zones resampled line by line (spec.resampleZones), filled last.
  const resampleZones = new Set(spec.resampleZones ?? []);
  for (const z of resampleZones) if (!Number.isInteger(z) || z < 0 || z > blocks.length) throw bad(`no zone ${z} to resample`);
  const resampled = [];
  let zoneIndex = 0;
  const zone = (sourceEnd, targetEnd) => {
    const had = sourceEnd - sourceAt;
    const has = targetEnd - targetAt;
    if (had < 0 || has < 0) throw bad("blocks out of order or overlapping");
    if (had === 0 ? has !== 0 : has < 1) throw bad(`the zone at source ${sourceAt}–${sourceEnd} can't become ${has} lines`);
    if (resampleZones.has(zoneIndex)) {
      if (had < 1) throw bad(`the zone at source ${sourceAt}–${sourceEnd} has no lines to resample`);
      resampled.push({ s0: sourceAt, s1: sourceEnd, t0: targetAt, t1: targetEnd });
      zoneIndex += 1;
      return;
    }
    zoneIndex += 1;
    for (let line = sourceAt + 1; line < sourceEnd; line += 1) {
      if (!sameLine(sourceAt, line)) throw bad(`the zone ${sourceAt}–${sourceEnd} is not flat: line ${line} differs from line ${sourceAt}`);
    }
    for (let t = targetAt; t < targetEnd; t += 1) src[t] = sourceAt;
  };
  for (const block of blocks) {
    const { from, to, by } = block;
    if (![from, to, by].every(Number.isInteger) || !(to > from) || from < 0 || to > lines || from + by < 0 || to + by > lines) throw bad("bad block");
    zone(from, from + by);
    for (let line = from; line < to; line += 1) src[line + by] = line;
    sourceAt = to;
    targetAt = to + by;
  }
  zone(lines, lines);
  const out = Buffer.alloc(buf.length);
  if (axis === "y") {
    for (let t = 0; t < lines; t += 1) if (src[t] >= 0) buf.copy(out, t * width * 4, src[t] * width * 4, (src[t] + 1) * width * 4);
  } else {
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      for (let t = 0; t < lines; t += 1) {
        if (src[t] < 0) continue;
        const from = (row + src[t]) * 4;
        buf.copy(out, (row + t) * 4, from, from + 4);
      }
    }
  }
  for (const z of resampled) resampleZoneLines(buf, out, width, height, axis, z);
  return out;
}

/** The Lanczos-3 kernel. */
function lanczos3(x) {
  if (x === 0) return 1;
  if (x <= -3 || x >= 3) return 0;
  const px = Math.PI * x;
  return (3 * Math.sin(px) * Math.sin(px / 3)) / (px * px);
}
/**
 * One resampled zone of shiftBlocksRgba8: every line across the zone (each
 * row's columns s0…s1 − 1, for axis "x") resampled onto t0…t1 − 1 of `out`
 * — Lanczos-3 on premultiplied RGBA, the taps edge-replicated inside the
 * zone (a block's pixel never reaches it), each channel rounded and clamped.
 * A line of one colour across the zone comes out that colour exactly.
 */
function resampleZoneLines(buf, out, width, height, axis, { s0, s1, t0, t1 }) {
  const nS = s1 - s0;
  const nT = t1 - t0;
  const scale = nS / nT;
  const support = scale > 1 ? 3 * scale : 3;
  const kernelScale = scale > 1 ? 1 / scale : 1;
  // Each target's taps and weights, once.
  const taps = [];
  for (let t = 0; t < nT; t += 1) {
    const centre = (t + 0.5) * scale - 0.5;
    const lo = Math.floor(centre - support) + 1;
    const hi = Math.floor(centre + support);
    const list = [];
    let sum = 0;
    for (let i = lo; i <= hi; i += 1) {
      const w = lanczos3((centre - i) * kernelScale);
      if (w === 0) continue;
      list.push([Math.min(nS - 1, Math.max(0, i)), w]);
      sum += w;
    }
    taps.push(list.map(([i, w]) => [i, w / sum]));
  }
  const across = axis === "x" ? height : width;
  const at = (k, line) => (axis === "x" ? k * width + line : line * width + k) * 4;
  for (let k = 0; k < across; k += 1) {
    for (let t = 0; t < nT; t += 1) {
      let a = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      // One colour across the zone: that colour, exactly (no arithmetic).
      const first = at(k, s0 + taps[t][0][0]);
      let same = true;
      for (const [i] of taps[t]) {
        const p = at(k, s0 + i);
        if (buf[p] !== buf[first] || buf[p + 1] !== buf[first + 1] || buf[p + 2] !== buf[first + 2] || buf[p + 3] !== buf[first + 3]) {
          same = false;
          break;
        }
      }
      const o = at(k, t0 + t);
      if (same) {
        buf.copy(out, o, first, first + 4);
        continue;
      }
      for (const [i, w] of taps[t]) {
        const p = at(k, s0 + i);
        const alpha = buf[p + 3];
        a += w * alpha;
        r += w * alpha * buf[p];
        g += w * alpha * buf[p + 1];
        b += w * alpha * buf[p + 2];
      }
      const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
      const alpha = clamp(a);
      out[o + 3] = alpha;
      if (a <= 0) {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
      } else {
        out[o] = clamp(r / a);
        out[o + 1] = clamp(g / a);
        out[o + 2] = clamp(b / a);
      }
    }
  }
}
/** Where a line of the source lands after `spec`'s blocks moved (the `by`
 *  of the block that holds it), or null inside a zone — a zone's lines have
 *  no one place. */
export function shiftedLine(spec, line) {
  const block = spec.blocks.find((b) => line >= b.from && line < b.to);
  return block ? line + block.by : null;
}
/** How provenance records a block shift. */
export function describeBlockShift(spec, width, height) {
  const lines = spec.axis === "x" ? width : height;
  const unit = spec.axis === "x" ? "columns" : "rows";
  const zones = [];
  let at = 0;
  let landed = 0;
  const resampled = new Set(spec.resampleZones ?? []);
  const kind = (i) => (resampled.has(i) ? "resampled line by line" : "flat");
  spec.blocks.forEach((b, i) => {
    if (b.from > at) zones.push(`${unit} ${at}–${b.from - 1} (${kind(i)}) → ${b.from + b.by - landed} px`);
    at = b.to;
    landed = b.to + b.by;
  });
  if (lines > at) zones.push(`${unit} ${at}–${lines - 1} (${kind(spec.blocks.length)}) → ${lines - landed} px`);
  return {
    axis: spec.axis,
    blocks: spec.blocks.map((b) => ({ ...b })),
    zones,
    why: spec.why,
    lossless: resampled.size
      ? "each block is copied byte for byte; each flat zone is one flat line repeated (checked: every line of it is identical); each resampled zone's lines are Lanczos-3 resampled to its new length on premultiplied RGBA, the zone's own pixels only, edge-replicated — a line of one colour across it comes out byte for byte that colour"
      : "each block is copied byte for byte; each zone between them is one flat line repeated (checked: every line of a zone is identical) — no resample, no blend",
  };
}
/**
 * The split's halves, onto the prints (TODO 4.21b, measured 2026-10-06 on
 * MH2 #123 Fast // Furious, MH2 #60 Said // Done, TSR #161 Dead // Gone and
 * TSR #186 Rough // Tumble, each registered edge by edge against the turned
 * master). Card Conjurer's pack draws the collector border 160 px thick
 * where the prints' is 147–148 (a regular M15 print's is 148), so its left
 * half sits 13–14 px right of the prints' at its left edges and 7–11 px at
 * its right ones, its right half 5–6 px right at its left edges and on the
 * prints' at its right ones. The left half (columns 160–1081 of the turned
 * master: body, name bar, window, type bar, text box) moves 11 px LEFT, the
 * right half (1118–2040) 3 px left: every edge of both halves then lies
 * within 3.6 px of the four prints' mean (5.4 px of any one print; the
 * pack's lay up to 14.3 / 16.4 px off). The collector border (columns
 * 0–159), the spine (1082–1117) and the right border (2041–2099) are flat
 * black — the zones the move runs through. Rows are the pack's (within
 * 2.7 px of the prints).
 */
export const SPLIT_HALF_RECUT = Object.freeze({
  axis: "x",
  blocks: Object.freeze([Object.freeze({ from: 160, to: 1082, by: -11 }), Object.freeze({ from: 1118, to: 2041, by: -3 })]),
  why: "the pack's collector border is 160 px, the prints' 147–148: the left half moves 11 px left, the right half 3 px, onto MH2 #123 / #60 and TSR #161 / #186 (every edge within 3.6 px of the four prints' mean, 5.4 of any one; the pack's up to 14.3 / 16.4)",
});
/**
 * The battle's two blocks, onto the prints (TODO 4.21b + 4.21d, measured
 * 2026-10-06 on nine MOM battles — #1, #21, #22, #63, #115, #147, #149,
 * #190, #230 — registered edge by edge).
 *   • The LOWER block (4.21b): the prints set the type bar's top 5.3–5.5 px
 *     lower than the pack, its bottom and the text box's top 4.6, the box's
 *     bottom 2.5 (1.8–4.6), the shield's top 2.8 and its bottom 5.0. Rows
 *     842–1467 of the downscaled master (the type bar, the text box, the
 *     shield and the arc's foot) move 4 px DOWN: those edges then lie
 *     within 1.5 px of the nine prints' mean (2.3 px of any one).
 *   • The TOP block (4.21d): the prints set the name pill 2.5 px (its top)
 *     and 1.4 px (its bottom) HIGHER than the pack, and the icon with it.
 *     Rows 57–362 (the pill, the icon, the arc's upper curve) move 2 px UP:
 *     the pill's top and bottom lie −0.5 / +0.6 px from the prints' mean.
 *     The one edge the move takes off the prints is the top border's inner
 *     edge (−0.7 → +1.3 px); 3 px up is worse (+2.3).
 * The zones the moves run through are flat on all seven masters: rows 0–56
 * (the top border: 57 → 55 rows), rows 363–841 (the art window between the
 * arc's straight stretch and the right border: 479 → 485 rows) and rows
 * 1468–1499 (the bottom border: 32 → 28 rows). What no flat zone reaches —
 * the bars' right ends, the shield, the icon's rings — is BATTLE_RIGHT_RECUT
 * and BATTLE_ICON_RECUT below.
 */
export const BATTLE_BLOCK_RECUT = Object.freeze({
  axis: "y",
  blocks: Object.freeze([Object.freeze({ from: 57, to: 363, by: -2 }), Object.freeze({ from: 842, to: 1468, by: 4 })]),
  why: "the pack's name pill and icon sit 1.4–2.5 px below the nine MOM prints' and its type bar, text box and shield 2.5–5.5 px above them: rows 57–362 move 2 px up (the pill's top and bottom within 0.6 px of the prints' mean) and rows 842–1467 move 4 px down (those edges within 1.5 px of the mean, 2.3 of any one; the pack's up to 5.5 / 6.3)",
});
/**
 * The split pack's two half masks, named for the half each covers AFTER the
 * clockwise turn (design D2): CC's 'Bottom Half' (bottom.svg, portrait rows
 * 1000–2099) is our LEFT half, its 'Top Half' (top.svg, rows 0–999) our
 * RIGHT half — plain rectangles meeting at X `packSeamX` of the pack's
 * turned card (1100 px, 52.38 %W: inside its flat black spine, columns
 * 1082–1117). Importer INPUTS only: the importer rasterises and turns them,
 * checks each is the plain rectangle recorded here (halfMaskFindings) and
 * writes the seam into the provenance — no `mask/*` object is ever
 * published. `seamX` is that seam on OUR master, whose halves
 * SPLIT_HALF_RECUT moved: the middle of its spine (columns 1071–1114), 1093
 * px (52.05 %W) — where TODO 4.26's per-half colour cuts between two
 * masters (a hard seam through flat black, FrameProfile.twoColorSplit's
 * machinery), never a mask asset. The importer holds both seams inside
 * their spine (seamInsideSpine).
 */
export const SPLIT_HALF_MASKS = Object.freeze({
  left: `${SPLIT}/bottom.svg`,
  right: `${SPLIT}/top.svg`,
  packSeamX: 1100,
  seamX: 1093,
});
/**
 * The fuse dress's halves, onto the prints (TODO 4.7's fuse; research
 * 2026-12-04, design-backup/mutate/research). Card Conjurer's 'Fuse' pack
 * (packFuse.js) is its split pack with three changes — each half's text box
 * about 85 px shorter, a full-width bar along the bottom ("Fuse (You may
 * cast one or both halves of this card from your hand.)") and the two
 * halves' name and type bars JOINED across the spine — and its halves sit
 * where the split pack's do: the prints' bar ends 11 px left of the pack's
 * on the left (CMR #456 / GK1 #45 / DMC #174: the bar's paper from 182–187
 * px, the pack's 192–203) and 3–7 px on the right (print 2000–2014, the
 * pack 2006–2021), the halves as split's (SPLIT_HALF_RECUT). So the same two
 * blocks move — but the pack's spine (columns 1082–1117) is NOT flat: the
 * joined name bars (rows 133–190), the joined type bars (829–875) and the
 * fuse bar (1336–1443) cross it. Those rows are RESAMPLED across the spine
 * (36 → 44 px, Lanczos-3: resampleZones), every other row of it is black
 * and comes out byte for byte the split recut's. The joints' tips then meet
 * at x ≈ 1092.5 (the pack's 1099.5), where print's meet (CMR #456, GK1 #45:
 * 1091–1095), and the bar's paper runs from the left half's end to the
 * right half's, as print's does.
 */
export const FUSE_HALF_RECUT = Object.freeze({
  axis: "x",
  blocks: SPLIT_HALF_RECUT.blocks,
  resampleZones: Object.freeze([1]),
  why: "split's recut (SPLIT_HALF_RECUT: the left half 11 px left, the right half 3 px, onto MH2 #123 / #60 and TSR #161 / #186; the fuse prints' bar ends sit 11 px left and 3–7 px left of the pack's on CMR #456 / GK1 #45 / DMC #174) with the spine resampled line by line (36 → 44 px): the fuse pack's joined name bars (rows 133–190), joined type bars (829–875) and fuse bar (1336–1443) cross it; every other row of it is flat black",
});
/**
 * The fuse bar's two colours (TODO 4.7's fuse; TODO 4.26's per-part colour):
 * every fuse card printed on the 2015 frame is two colours, and print FADES
 * the bar — its paper and both rims — from the left half's colour to the
 * right half's across the seam, where the halves themselves meet hard in
 * the black spine. Measured 2026-12-05 (Scryfall PNGs turned onto the
 * 2100 × 1500 card, each column's median of the rows, smoothed 13 px; the
 * 10 / 50 / 90 % crossings of the channel the two colours differ in): the
 * paper (rows 1356–1363, 1421–1428 — clear of the text) GK1 #45 Turn //
 * Burn 1059 / 1100 / 1147, TMC #35 1052 / 1095 / 1136; the bottom rim
 * (1435–1439) GK1 1048 / 1087 / 1139, TMC 1048 / 1089 / 1144, CMR #456
 * 1042 / 1080 / 1130, DMC #174 1053 / 1100 / 1139; the top rim (1340–1346)
 * GK1 1048 / 1085 / 1137, TMC 1050 / 1088 / 1143, CMR 1048 / 1087 / 1138,
 * DMC 1057 / 1099 / 1141 — means 1050.5 / 1091.0 / 1139.4: a linear ramp of
 * about 111 px centred on the seam. (Card Conjurer's own half masks fade
 * wider, x ≈ 1015 → 1220.) Ours: linear from x 1036 to 1148 (112 px,
 * centred on the master's seam, 1092 — 10 / 50 / 90 % at 1047 / 1092 /
 * 1137), over the bar's rows 1336–1443 (its top rim under the spine's foot
 * to its bottom rim; the halves' bodies end at row 1335). Two pieces per
 * key, each that key's master cut and its alpha ramped — `barfade/in/<key>`
 * (columns 1036–1091, alpha rising 0 → ½: the SECOND part's colour, drawn
 * over the first part's master) and `barfade/out/<key>` (1092–1147, alpha
 * falling ½ → 0: the FIRST part's colour, drawn over the second's) — so the
 * card reads the two masters lerped across the ramp, one hard seam
 * nowhere. Every edge is even (whole px at the 1050 bake).
 */
export const FUSE_BAR_FADE = Object.freeze({ seamX: 1092, x0: 1036, x1: 1148, y0: 1336, y1: 1444 });
/** A fuse bar piece's box on the master: `in` left of the seam, `out` right. */
export function fuseBarFadeBox(fade, side) {
  if (side !== "in" && side !== "out") throw new Error(`fuseBarFadeBox: side ${JSON.stringify(side)}`);
  const x = side === "in" ? fade.x0 : fade.seamX;
  return { x, y: fade.y0, width: (side === "in" ? fade.seamX : fade.x1) - x, height: fade.y1 - fade.y0 };
}
/** The ramp's share of the piece's colour at master column `x`: rising 0 → 1
 *  across the ramp for `in`, falling for `out` (pixel centres). */
export function fuseBarFadeShare(fade, side, x) {
  const t = Math.min(1, Math.max(0, (x + 0.5 - fade.x0) / (fade.x1 - fade.x0)));
  return side === "in" ? t : 1 - t;
}
/** A fuse bar piece: the master's pixels in the side's box, each alpha times
 *  the ramp's share (rounded), colour as the master's. */
export function cutFuseBarFade(master, width, height, fade, side) {
  if (master.length !== width * height * 4) throw new Error(`cutFuseBarFade: ${master.length} bytes is not ${width}×${height} RGBA`);
  const box = fuseBarFadeBox(fade, side);
  if (box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) throw new Error(`cutFuseBarFade: the box ${JSON.stringify(box)} leaves the ${width}×${height} master`);
  const out = Buffer.alloc(box.width * box.height * 4);
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const from = ((box.y + y) * width + box.x + x) * 4;
      const to = (y * box.width + x) * 4;
      master.copy(out, to, from, from + 3);
      out[to + 3] = Math.round(master[from + 3] * fuseBarFadeShare(fade, side, box.x + x));
    }
  }
  return { piece: out, box };
}
/** Every way a fuse master's bar is not what the fade pieces assume: a
 *  pixel of the bar's box that isn't opaque (the pieces are lerps of two
 *  opaque masters). */
export function fuseBarFadeFindings(master, width, height, fade) {
  const failures = [];
  let clear = 0;
  for (let y = fade.y0; y < fade.y1; y += 1) for (let x = fade.x0; x < fade.x1; x += 1) if (master[(y * width + x) * 4 + 3] !== 255) clear += 1;
  if (clear) failures.push(`${clear} px of the bar's fade box (x ${fade.x0}–${fade.x1 - 1}, y ${fade.y0}–${fade.y1 - 1}) are not opaque`);
  return failures;
}
/** How provenance records the fade pieces. */
export function describeFuseBarFade(fade) {
  return {
    ...fade,
    output: "barfade/in/<key>.png (columns x0 … seamX − 1) and barfade/out/<key>.png (seamX … x1 − 1), rows y0 … y1 − 1, + .webp: each key's published master cut, its alpha × a linear ramp (in: rising 0 → ½, out: falling ½ → 0, pixel centres) — drawn with the per-part colour on where the two parts' masters differ: the second part's `in` over the first master, the first part's `out` over the second (lib/cards/template-layout.ts FUSE_BAR_FADE_SLOTS)",
    measured: "print fades the bar (paper and both rims) across the seam: 10 / 50 / 90 % at 1050.5 / 1091.0 / 1139.4 px, the mean of GK1 #45, TMC #35, CMR #456 and DMC #174 (FUSE_BAR_FADE in scripts/lib/cc-frames.mjs); ours 1047 / 1092 / 1137",
  };
}
/** The flat zone between a two-block shift's blocks — the spine between the
 *  split's halves — before (`pack`) and after (`master`) the move: [x0, x1). */
export function spineOf(shift) {
  const [a, b] = shift.blocks;
  return { pack: { x0: a.to, x1: b.from }, master: { x0: a.to + a.by, x1: b.from + b.by } };
}
/** Every way a recipe's two seams are not inside their spine: the pack's
 *  mask seam in the pack's, the master's in the moved one (each strictly
 *  inside, so a half's own pixels never cross it). */
export function seamInsideSpine(masks, shift) {
  const spine = spineOf(shift);
  const failures = [];
  if (!(masks.packSeamX > spine.pack.x0 && masks.packSeamX < spine.pack.x1)) failures.push(`the pack's seam x ${masks.packSeamX} is outside its spine ${spine.pack.x0}–${spine.pack.x1 - 1}`);
  if (!(masks.seamX > spine.master.x0 && masks.seamX < spine.master.x1)) failures.push(`the master's seam x ${masks.seamX} is outside its spine ${spine.master.x0}–${spine.master.x1 - 1}`);
  return failures;
}
/**
 * What a turned half mask covers on a `width × height` card, and every way
 * it is not the plain rectangle `expect` (columns x0 … x1 − 1, every row):
 * a pixel that is neither clear nor solid (α 2–253: only the one
 * anti-aliased seam column may be soft, and it reads α ≤ 1 or ≥ 254), a
 * solid pixel outside the rectangle, a clear one inside it. Empty
 * `failures` = the mask is that rectangle.
 */
export function halfMaskFindings(mask, width, height, expect) {
  let x0 = width;
  let x1 = 0;
  let soft = 0;
  let outside = 0;
  let inside = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = mask[(y * width + x) * 4 + 3];
      const solid = a >= 254;
      if (!solid && a > 1) soft += 1;
      if (solid) {
        if (x < x0) x0 = x;
        if (x + 1 > x1) x1 = x + 1;
        if (x < expect.x0 || x >= expect.x1) outside += 1;
      } else if (x >= expect.x0 && x < expect.x1) inside += 1;
    }
  }
  const failures = [];
  if (soft) failures.push(`${soft} px are neither clear nor solid`);
  if (outside) failures.push(`${outside} solid px outside x ${expect.x0}–${expect.x1 - 1}`);
  if (inside) failures.push(`${inside} clear px inside x ${expect.x0}–${expect.x1 - 1}`);
  return { x0, x1, failures };
}
/** How provenance records a recipe's half masks (never published). */
export function describeHalfMasks(masks, width) {
  const pct = (x) => Math.round((x / width) * 10000) / 100;
  return {
    left: { src: masks.left, covers: `x 0–${masks.packSeamX - 1} of the pack's turned ${width} px card, every row` },
    right: { src: masks.right, covers: `x ${masks.packSeamX}–${width - 1}, every row` },
    packSeam: `x ${masks.packSeamX} px (${pct(masks.packSeamX)} %W) after the clockwise turn, inside the pack's flat black spine`,
    seam: `x ${masks.seamX} px (${pct(masks.seamX)} %W) on the master, the middle of its spine after the halves moved`,
    published: false,
    use: "importer inputs only (rasterised, turned and checked to be these plain rectangles): TODO 4.26's per-half colour is a hard seam between two masters at the master's seam, no mask asset",
  };
}
/**
 * The battle's PAINTED defense shield (TODO 4.21b; owner decision
 * 2026-09-29: the defense is drawn in the frame's own shield, the drawn
 * badge is gone): the pack's 'Defense' mask and the box of its solid
 * pixels (α ≥ 128) on the 2100×1500 MASTER, HD px — the shield the frame
 * paints across the text box's bottom-right corner, on every colour: the
 * pack's box 1881,1300 164×166, 4 px lower with the rest of the lower block
 * (BATTLE_BLOCK_RECUT) and `dx` 12 px further RIGHT, over the right border,
 * where nine MOM prints set theirs (TODO 4.21d: the black interior's
 * centroid +11.7 px on the pack — BATTLE_RIGHT_RECUT lifts the shield
 * through this mask and sets it there). The importer rasterises the mask at
 * the master's size, moves it as it moved the master, holds its box to this
 * one (paintedShieldFindings) and records it; the mask is never published —
 * the shield stays in the master. The BATTLE profile's `defense.paintedRect`
 * (lib/cards/template-layout.ts BATTLE_SHIELD_RECT) is this box in card
 * percent, the rules text's keep-out on every battle; a unit test holds the
 * two together.
 */
export const BATTLE_SHIELD = Object.freeze({
  mask: `${BATTLE}/maskDefense.png`,
  dx: 12,
  box: Object.freeze({ x: 1893, y: 1304, width: 164, height: 166 }),
});
/** The box of a mask's solid pixels (α ≥ 128) on a `width × height` card,
 *  or null when it has none. */
export function solidBoxOf(mask, width, height) {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (mask[(y * width + x) * 4 + 3] < 128) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
/** How far a block shift moves a box that lies inside ONE of its blocks
 *  (`{ dx, dy }`), or null when the box reaches into a zone or across two
 *  blocks — it has no one place then. No shift = no move. */
export function boxMoveOf(shift, box) {
  if (!shift) return { dx: 0, dy: 0 };
  const [from, to] = shift.axis === "x" ? [box.x, box.x + box.width] : [box.y, box.y + box.height];
  const block = shift.blocks.find((b) => from >= b.from && to <= b.to);
  if (!block) return null;
  return shift.axis === "x" ? { dx: block.by, dy: 0 } : { dx: 0, dy: block.by };
}
/**
 * Every way a painted shield is not what the recipe records: the pack
 * mask's solid box, moved as `shift` moved the master's block it lies in,
 * and then `spec.dx` px right (a shield the recipe sets aside, TODO 4.21d),
 * differs from `spec.box` (the box on the master) — or the box straddles a
 * block's edge — or (with a `master`) the master is see-through (α < 250)
 * somewhere under the mask's solid pixels: the shield is paint on every
 * colour, the colourless frame's translucent text box included, so the art
 * never shows through the defense value. `mask` is the pack's, unmoved.
 */
export function paintedShieldFindings(spec, mask, width, height, master, shift) {
  const failures = [];
  const packBox = solidBoxOf(mask, width, height);
  const blockMove = packBox ? boxMoveOf(shift, packBox) : null;
  const move = blockMove ? { dx: blockMove.dx + (spec.dx ?? 0), dy: blockMove.dy } : null;
  if (packBox && !move) failures.push(`the mask's solid box ${packBox.x},${packBox.y} ${packBox.width}×${packBox.height} is not inside one block of the shift`);
  const box = packBox && move ? { x: packBox.x + move.dx, y: packBox.y + move.dy, width: packBox.width, height: packBox.height } : null;
  const same = box && box.x === spec.box.x && box.y === spec.box.y && box.width === spec.box.width && box.height === spec.box.height;
  if (!same && (box || !packBox)) {
    failures.push(`the mask's solid box lands at ${box ? `${box.x},${box.y} ${box.width}×${box.height}` : "nowhere (it is empty)"}, the recipe records ${spec.box.x},${spec.box.y} ${spec.box.width}×${spec.box.height}`);
  }
  if (master && packBox && move) {
    let thin = 0;
    for (let y = packBox.y; y < packBox.y + packBox.height; y += 1) {
      for (let x = packBox.x; x < packBox.x + packBox.width; x += 1) {
        if (mask[(y * width + x) * 4 + 3] >= 254 && master[((y + move.dy) * width + x + move.dx) * 4 + 3] < 250) thin += 1;
      }
    }
    if (thin) failures.push(`${thin} px of the master are see-through under the shield`);
  }
  return { box, failures };
}
/** How provenance records a painted shield (never cut, never published). */
export function describePaintedShield(spec) {
  return {
    mask: spec.mask,
    ...(spec.dx ? { dx: spec.dx } : {}),
    box: { ...spec.box },
    published: false,
    use: "the shield is the master's own paint: the importer holds the pack's Defense mask to this box (HD px) and every master to solid paint under it; the profile draws the defense value inside it and keeps the rules text out of it",
  };
}
/**
 * The battle's RIGHT SIDE, onto the prints (TODO 4.21d; owner round 33,
 * 2026-10-06: re-cut before the first battle tick). After the block moves
 * the pack still leaves nine MOM prints (#1, #21, #22, #63, #115, #147,
 * #149, #190, #230; print − master, HD px, + = right) by: the name pill's
 * right end +10.0, the type bar's +8.6, the text box's right edge +7.6 and
 * the shield +11.7 (its black interior's centroid; the prints' shield lies
 * OVER the right border, the pack's stops at it). No flat zone crosses the
 * bars, so their paper is STRETCHED and the shield lifted and set aside —
 * every row and column below is the MASTER's, after BATTLE_BLOCK_RECUT:
 *   • `bands` — three column stretches (recutColumns): inside a band's rows
 *     the columns [fromX, toX) land `by` px right and each row fades from
 *     itself to itself `by` px back over the `blend` columns from `fromX` —
 *     opened INSIDE each bar's own paper, where every line a row crosses is
 *     horizontal, so only the mottled paper is blended. The clear window
 *     columns [toX, clearTo) give up `by` columns (held to one colour a
 *     row). The name pill +10 (its end then +0.1 px from the prints'
 *     mean); the type bar and the text box with its arrow notch +8 (+0.7 /
 *     −0.3; +9 puts the bar at −0.3 but the box at −1.3); the box's corner
 *     under the shield the same +8, with the shield erased first.
 *   • `erase` — the shield's footprint (the Defense mask's every covered
 *     pixel, grown `grow` px) repainted with what is beside it
 *     (eraseMaskFootprint): from `borderX` on the border's edge as on row
 *     `refRow` (black from `sideToRow`); black from `bottomRow`; from
 *     `boxEndX` and above `sideToRow` the box's rim and the clear window of
 *     row `refRow`; above `tipToRow` each column continued from above (the
 *     box's rim runs into the top tip); else the paper mirrored from the
 *     left of the row. What shows of it once the shield is set back is a
 *     4 px crescent along the shield's left-facing edges.
 *   • the shield itself is BATTLE_SHIELD: lifted through its mask and drawn
 *     `dx` 12 px right, source-OVER what is under it (setThroughMask) — a
 *     plain replace would leave its anti-aliased edge see-through on top of
 *     the opaque border. Its tips end at x 2056, short of the right edge's
 *     42 px band.
 * Result on the nine prints: pill end +0.1, type bar end +0.7, box edge
 * −0.3, shield −0.3.
 */
export const BATTLE_RIGHT_RECUT = Object.freeze({
  fromX: 1820,
  blend: 24,
  bands: Object.freeze([
    Object.freeze({ name: "name pill", rows: Object.freeze([0, 600]), toX: 1998, by: 10, clearTo: 2012 }),
    Object.freeze({ name: "type bar + text box", rows: Object.freeze([600, 1300]), toX: 2010, by: 8, clearTo: 2036 }),
    Object.freeze({ name: "text box under the shield", rows: Object.freeze([1300, 1472]), toX: 2030, by: 8 }),
  ]),
  erase: Object.freeze({ grow: 1, borderX: 2037, boxEndX: 1986, refRow: 1295, tipToRow: 1326, sideToRow: 1425, bottomRow: 1448 }),
  why: "nine MOM prints end the name pill 10.0 px, the type bar 8.6 px and the text box 7.6 px further right than the pack and set the shield 11.7 px right, over the border: the pill's paper is stretched 10 px, the type bar's and the text box's 8 px (a 24-column cross-fade inside each bar's own paper) and the shield, lifted through the pack's Defense mask, is set 12 px right — those edges within 0.7 px of the prints' mean",
});
/**
 * The battle ICON's three flat rings, redrawn (TODO 4.21d): the pack's dark
 * disc is 5 % large (r 54.9 px against the prints' 52.0) and sits
 * concentric in its rim, where nine MOM prints set it 1.4 px above the
 * rim's centre (8 px of rim above the disc, 11 below). Inside `repaint` px
 * of the rim's centre (`rim`, pixel-INDEX coordinates on the master, the
 * top block's 2 px up included) every pixel is repainted by its distance
 * from `centre`: black to `disc`, white to `white`, black to `ring`, then
 * the rim's own colour — sampled per angle `rimSample` px from the rim's
 * centre, where every key's rim is flat — with 1 px linear edges. The
 * pack's triangle is kept: its pixels inside `triangle.radius` of the rim's
 * centre, `triangle.dx` px along x. A REDRAW of flat geometry at the
 * prints' half-level radii (52.0 / 58.4 / 62.4 on six prints, five
 * directions), not the pack's pixels — provenance says so. What it leaves:
 * the rim's outer radius (72.0 against 72.2) and the triangle (58 × 49 px
 * against 57 × 48.5) already agree.
 */
export const BATTLE_ICON_RECUT = Object.freeze({
  rim: Object.freeze({ x: 290.5, y: 129.5 }),
  centre: Object.freeze({ x: 289.1, y: 128.1 }),
  disc: 52.0,
  white: 58.5,
  ring: 62.3,
  repaint: 65,
  rimSample: 67,
  triangle: Object.freeze({ radius: 40, dx: -1 }),
  why: "the pack's icon disc is r 54.6 px and concentric in its rim; nine MOM prints draw it r 52.0, 1.4 px above the rim's centre: the three rings are redrawn as flat anti-aliased circles at the prints' radii (52.0 / 58.5 / 62.3) about the prints' centre, the rim's colour continued inward, the pack's triangle kept 1 px left",
});
/** What the battle recipe re-cuts after its block moves (`printRecut`). */
export const BATTLE_PRINT_RECUT = Object.freeze({ right: BATTLE_RIGHT_RECUT, icon: BATTLE_ICON_RECUT });
/**
 * Stretch a band of an 8-bit RGBA image to the RIGHT (recutBand's seam
 * turned a quarter turn; BATTLE_RIGHT_RECUT): inside rows [rows[0],
 * rows[1]) the columns [fromX, toX) land `by` px further right, and over
 * the `blend` columns from `fromX` each row fades — premultiplied — from
 * itself to itself `by` px back: out[x] = (1 − t)·row[x] + t·row[x − by],
 * t = (x − fromX + 1) / (blend + 1); from fromX + blend on it is
 * row[x − by]. So `by` columns are gained across the fade, none is copied
 * twice at full weight, and the columns [toX, toX + by) are covered. With
 * `clearTo`, every row must be ONE colour over the columns [toX, clearTo)
 * (clearTo ≥ toX + by: the zone that gives up the columns is flat, so
 * nothing but that colour is lost) — it throws otherwise. Rows outside the
 * band keep every byte. Returns a new buffer.
 * @param {Buffer} buf
 * @param {number} width
 * @param {number} height
 * @param {{ rows: readonly number[], fromX: number, toX: number, by: number, blend: number, clearTo?: number, name?: string }} band
 */
export function recutColumns(buf, width, height, { rows, fromX, toX, by, blend, clearTo }) {
  if (buf.length !== width * height * 4) throw new Error(`recutColumns: ${buf.length} bytes is not ${width}×${height} RGBA`);
  const [r0, r1] = rows ?? [];
  const ok =
    [r0, r1, fromX, toX, by, blend].every(Number.isInteger) &&
    r0 >= 0 &&
    r1 > r0 &&
    r1 <= height &&
    by > 0 &&
    blend >= 0 &&
    fromX - by >= 0 &&
    fromX + blend <= toX &&
    toX + by <= width &&
    (clearTo == null || (Number.isInteger(clearTo) && clearTo >= toX + by && clearTo <= width));
  if (!ok) throw new Error(`recutColumns: bad band ${JSON.stringify({ rows, fromX, toX, by, blend, clearTo, width, height })}`);
  if (clearTo != null) {
    for (let y = r0; y < r1; y += 1) {
      const first = (y * width + toX) * 4;
      for (let x = toX + 1; x < clearTo; x += 1) {
        const i = (y * width + x) * 4;
        if (buf[i] !== buf[first] || buf[i + 1] !== buf[first + 1] || buf[i + 2] !== buf[first + 2] || buf[i + 3] !== buf[first + 3]) {
          throw new Error(`recutColumns: row ${y} is not one colour over columns ${toX}–${clearTo - 1} (column ${x} differs): the band would cover it`);
        }
      }
    }
  }
  const out = Buffer.from(buf);
  for (let y = r0; y < r1; y += 1) {
    const row = y * width * 4;
    buf.copy(out, row + (fromX + by) * 4, row + fromX * 4, row + toX * 4);
    for (let x = fromX; x < fromX + blend; x += 1) {
      const t = (x - fromX + 1) / (blend + 1);
      const ia = row + x * 4;
      const ib = row + (x - by) * 4;
      const aa = (buf[ia + 3] / 255) * (1 - t);
      const ab = (buf[ib + 3] / 255) * t;
      const alpha = aa + ab;
      const clear = Math.round(alpha * 255) === 0;
      for (let c = 0; c < 3; c += 1) out[ia + c] = clear ? 0 : Math.round((buf[ia + c] * aa + buf[ib + c] * ab) / alpha);
      out[ia + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}
/**
 * Repaint a mask's footprint with what is beside it (BATTLE_RIGHT_RECUT
 * `erase`: the battle's shield, before the text box under it is stretched
 * and the shield set back 12 px right). `cover` is the mask's coverage on
 * the image (one byte a pixel); the footprint is every pixel it covers at
 * all, grown `grow` px (4-neighbours). Each footprint pixel takes, by the
 * first rule that holds (every source pixel is the INPUT's, outside the
 * footprint):
 *   x ≥ borderX                → row refRow's pixel of that column above
 *                                sideToRow (the border's inner edge), black
 *                                (0, 0, 0, 255) from it on;
 *   y ≥ bottomRow              → black (the bottom border);
 *   x ≥ boxEndX, y < sideToRow → row refRow's pixel of that column (the
 *                                box's rim and the clear window);
 *   y < tipToRow               → its column mirrored about the footprint's
 *                                top in that column (lines continued down);
 *   else                       → its row mirrored about the footprint's
 *                                left end in that row (the paper).
 * Returns a new buffer.
 */
export function eraseMaskFootprint(buf, width, height, cover, { grow, borderX, boxEndX, refRow, tipToRow, sideToRow, bottomRow }) {
  if (buf.length !== width * height * 4 || cover.length !== width * height) throw new Error(`eraseMaskFootprint: the image or the cover is not ${width}×${height}`);
  let foot = new Uint8Array(width * height);
  for (let i = 0; i < cover.length; i += 1) foot[i] = cover[i] > 0 ? 1 : 0;
  for (let n = 0; n < grow; n += 1) {
    const grown = Uint8Array.from(foot);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (!foot[y * width + x]) continue;
        if (y > 0) grown[(y - 1) * width + x] = 1;
        if (y < height - 1) grown[(y + 1) * width + x] = 1;
        if (x > 0) grown[y * width + x - 1] = 1;
        if (x < width - 1) grown[y * width + x + 1] = 1;
      }
    }
    foot = grown;
  }
  const colTop = new Int32Array(width).fill(-1);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      if (foot[y * width + x]) {
        colTop[x] = y;
        break;
      }
    }
  }
  const out = Buffer.from(buf);
  const BLACK = [0, 0, 0, 255];
  for (let y = 0; y < height; y += 1) {
    let left = -1;
    for (let x = 0; x < width; x += 1) {
      if (!foot[y * width + x]) continue;
      if (left < 0) left = x;
      const o = (y * width + x) * 4;
      let from = -1;
      if (x >= borderX) from = y < sideToRow ? refRow * width + x : -1;
      else if (y >= bottomRow) from = -1;
      else if (x >= boxEndX && y < sideToRow) from = refRow * width + x;
      else if (y < tipToRow) from = Math.max(0, colTop[x] - 1 - (y - colTop[x])) * width + x;
      else from = y * width + Math.max(0, left - 1 - (x - left));
      if (from < 0) out.set(BLACK, o);
      else buf.copy(out, o, from * 4, from * 4 + 4);
    }
  }
  return out;
}
/**
 * Draw `src` through a mask, `dx` px to the right, source-OVER `dst`
 * (BATTLE_SHIELD's `dx`): a pixel of `src` at (x − dx, y) covers (x, y) by
 * its own alpha times the mask's coverage there (`cover`, one byte a
 * pixel, at `src`'s place), premultiplied — so an edge pixel that was
 * anti-aliased against a clear window stays an edge pixel over whatever is
 * under it, and an opaque pixel under it stays opaque. Returns a new
 * buffer.
 */
export function setThroughMask(dst, src, cover, width, height, dx) {
  if (dst.length !== width * height * 4 || src.length !== dst.length || cover.length !== width * height) throw new Error(`setThroughMask: an input is not ${width}×${height}`);
  if (!Number.isInteger(dx) || dx < 0 || dx >= width) throw new Error(`setThroughMask: dx ${dx}`);
  const out = Buffer.from(dst);
  for (let y = 0; y < height; y += 1) {
    for (let x = dx; x < width; x += 1) {
      const m = cover[y * width + x - dx];
      if (!m) continue;
      const s = (y * width + x - dx) * 4;
      const o = (y * width + x) * 4;
      const sa = (src[s + 3] / 255) * (m / 255);
      if (sa === 0) continue;
      const da = (dst[o + 3] / 255) * (1 - sa);
      const alpha = sa + da;
      // A trace of cover over a clear pixel that rounds to nothing leaves
      // the pixel as it is (no colour under α 0).
      if (Math.round(alpha * 255) === 0) continue;
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round((src[s + c] * sa + dst[o + c] * da) / alpha);
      out[o + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}
/**
 * Redraw the battle icon's rings (BATTLE_ICON_RECUT): every pixel within
 * `repaint` px of `rim` (the rim's centre; pixel-index coordinates — a
 * pixel's centre is its index) becomes, by its distance d from `centre`,
 * black for d ≤ disc, white to `white`, black to `ring` and beyond it the
 * rim's own colour (the input's pixel `rimSample` px from `rim` at the
 * pixel's angle), each boundary a 1 px linear edge (coverage r + 0.5 − d,
 * clamped to 0–1); inside `triangle.radius` of `rim` the input's own pixel
 * `triangle.dx` px back along x is kept instead (the pack's triangle,
 * moved). Everything is opaque. Returns a new buffer.
 */
export function redrawBattleIcon(buf, width, height, { rim, centre, disc, white, ring, repaint, rimSample, triangle }) {
  if (buf.length !== width * height * 4) throw new Error(`redrawBattleIcon: ${buf.length} bytes is not ${width}×${height} RGBA`);
  const reach = Math.max(repaint, rimSample) + Math.abs(triangle.dx) + 1;
  if (!(disc < white && white < ring && ring < repaint && repaint < rimSample) || rim.x - reach < 0 || rim.y - reach < 0 || rim.x + reach >= width || rim.y + reach >= height) {
    throw new Error(`redrawBattleIcon: bad icon ${JSON.stringify({ rim, centre, disc, white, ring, repaint, rimSample, triangle })}`);
  }
  const out = Buffer.from(buf);
  const cov = (r, d) => Math.min(1, Math.max(0, r + 0.5 - d));
  for (let y = Math.floor(rim.y - repaint); y <= Math.ceil(rim.y + repaint); y += 1) {
    for (let x = Math.floor(rim.x - repaint); x <= Math.ceil(rim.x + repaint); x += 1) {
      if (Math.hypot(x - rim.x, y - rim.y) > repaint) continue;
      const o = (y * width + x) * 4;
      if (Math.hypot(x - triangle.dx - rim.x, y - rim.y) <= triangle.radius) {
        buf.copy(out, o, (y * width + x - triangle.dx) * 4, (y * width + x - triangle.dx) * 4 + 4);
        continue;
      }
      const angle = Math.atan2(y - rim.y, x - rim.x);
      const sample = (Math.round(rim.y + rimSample * Math.sin(angle)) * width + Math.round(rim.x + rimSample * Math.cos(angle))) * 4;
      const d = Math.hypot(x - centre.x, y - centre.y);
      const [cDisc, cWhite, cRing] = [cov(disc, d), cov(white, d), cov(ring, d)];
      // rim·(1 − ring) + black·(ring − white) + white·(white − disc) + black·disc
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(buf[sample + c] * (1 - cRing) + 255 * (cWhite - cDisc));
      out[o + 3] = Math.round(buf[sample + 3] * (1 - cRing) + 255 * cRing);
    }
  }
  return out;
}
/**
 * The battle master re-cut onto the prints (TODO 4.21d), after the block
 * moves and before the corner is cut: the shield's footprint erased, the
 * three bands stretched, the shield set `shield.dx` px right and the icon's
 * rings redrawn — in that order. `mask` is the pack's Defense mask (RGBA)
 * at the master's size, UNMOVED: it rides `shift` as the master's lower
 * block did. `spec` = { shift, shield (BATTLE_SHIELD), right
 * (BATTLE_RIGHT_RECUT), icon (BATTLE_ICON_RECUT) }. With no bands, no
 * shield `dx` and no icon it returns the input's bytes. Returns a new
 * buffer.
 * @param {Buffer} master
 * @param {Buffer} mask
 * @param {number} width
 * @param {number} height
 * @param {{ shift: any, shield: any, right?: any, icon?: any }} spec
 */
export function recutBattleOntoPrints(master, mask, width, height, { shift, shield, right, icon }) {
  if (master.length !== width * height * 4 || mask.length !== master.length) throw new Error(`recutBattleOntoPrints: the master or the mask is not ${width}×${height} RGBA`);
  let out = Buffer.from(master);
  if (right) {
    const packBox = solidBoxOf(mask, width, height);
    const move = packBox ? boxMoveOf(shift, packBox) : null;
    if (!move) throw new Error("recutBattleOntoPrints: the Defense mask is empty or not inside one block of the shift");
    // The mask's coverage where the master's shield is.
    const cover = new Uint8Array(width * height);
    for (let y = 0; y < height; y += 1) {
      const ty = y + move.dy;
      if (ty < 0 || ty >= height) continue;
      for (let x = 0; x < width; x += 1) {
        const tx = x + move.dx;
        if (tx >= 0 && tx < width) cover[ty * width + tx] = mask[(y * width + x) * 4 + 3];
      }
    }
    out = eraseMaskFootprint(out, width, height, cover, right.erase);
    for (const band of right.bands) out = recutColumns(out, width, height, { fromX: right.fromX, blend: right.blend, ...band });
    out = setThroughMask(out, master, cover, width, height, shield.dx);
  }
  if (icon) out = redrawBattleIcon(out, width, height, icon);
  return out;
}
/** How provenance records the battle's re-cut (TODO 4.21d). */
export function describeBattleRecut({ shield, right, icon }) {
  return {
    order: "after the block moves, before the corner cut: the shield's footprint erased, the bands stretched, the shield set right, the icon's rings redrawn",
    columns: {
      fromX: right.fromX,
      blend: right.blend,
      bands: right.bands.map((b) => ({ name: b.name, rows: [...b.rows], toX: b.toX, by: b.by, ...(b.clearTo == null ? {} : { clearTo: b.clearTo }) })),
      how: "inside a band's rows the columns [fromX, toX) land `by` px right; over the `blend` columns from fromX each row is a premultiplied cross-fade of itself with itself `by` px back (the bar's own paper, where every line a row crosses is horizontal); the columns [toX, clearTo) are one colour a row (checked) and give up `by` columns",
      why: right.why,
    },
    shield: {
      mask: shield.mask,
      dx: shield.dx,
      erase: { ...right.erase },
      how: "the shield's footprint (the mask's every covered pixel, grown 1 px) is repainted with the paper, rim, window and border beside it, the text box under it is stretched, then the pack's own shield pixels — lifted through the mask — are drawn `dx` px right, source-over (premultiplied; the shield's alpha times the mask's coverage)",
    },
    icon: {
      rim: { ...icon.rim },
      centre: { ...icon.centre },
      radii: { disc: icon.disc, white: icon.white, ring: icon.ring },
      repaint: icon.repaint,
      rimSample: icon.rimSample,
      triangle: { ...icon.triangle },
      how: "a REDRAW of flat geometry, not the pack's pixels: inside `repaint` px of the rim's centre the three rings are flat anti-aliased circles about `centre` (black, white, black; 1 px linear edges), the rim's own colour — sampled per angle `rimSample` px out — continued inward; the pack's triangle is kept, its pixels `triangle.dx` px along x",
      why: icon.why,
    },
  };
}
const SPLIT_TRANSFORM =
  "native 1500x2100 (the pack draws the card portrait, its text at −90°), turned a quarter turn CLOCKWISE to 2100x1500 — a pixel permutation, no resample: source (x, y) → (2099 − y, x); then the two halves moved onto the prints through the flat black border and spine (shift: the left half 11 px left, the right half 3 px — whole blocks, byte for byte); corners rounded to the importer radius (64.5 px, 4.3 % of the 1500 px short side)";
const FUSE_TRANSFORM =
  "native 1500x2100 (the pack draws the card portrait, its text at −90°), turned a quarter turn CLOCKWISE to 2100x1500 — a pixel permutation, no resample: source (x, y) → (2099 − y, x); then the two halves moved onto the prints as split's (shift: the left half 11 px left, the right half 3 px — whole blocks, byte for byte), the spine between them resampled row by row from 36 to 44 px (Lanczos-3, premultiplied: its black rows come out byte for byte, the joined name and type bars and the fuse bar stretch across it); corners rounded to the importer radius (64.5 px, 4.3 % of the 1500 px short side)";
const BATTLE_TRANSFORM =
  "native 2814x2010 (the pack's landscape canvas), downscaled ONCE with Lanczos to 2100x1500 (the M15 family's one-downscale rule: the same 1.34 ratio as 2010x2814 → 1500x2100); then two blocks moved onto the prints through the flat rows between them (shift: the name pill and icon 2 px up, the type bar, text box and shield 4 px down — whole rows, byte for byte); then the right side re-cut onto the prints (printRecut: the name pill's paper stretched 10 px right, the type bar's and text box's 8 px, the shield lifted through the pack's Defense mask and set 12 px right over the border, the icon's three rings redrawn at the prints' radii); corners rounded to the importer radius (64.5 px, 4.3 % of the 1500 px short side)";

// ---------------------------------------------------------------------------
// The saga (TODO 4.21c = 3.7; design 2026-09-29 §3.4, owner decisions
// 2026-09-29): Card Conjurer's 'Regular Frames' saga pack, native
// 1500 × 2100, copied 1:1 — the chapter RIBBON is in each master (x 66–166
// with its gold outlines, full width from the fold under the reminder block,
// ≈ 610 px, down to 1663 px, then tapering to its tip at 1748 px — 18–26 px
// lower than the DOM prints' tip, as the pack draws it), where the 375 px
// MSE cut (magic-m15-saga, in git until
// now) had a flat cream rail and a window that started 26 px left of the
// prints'. Keys w u b r g m are the pack's `sagaFrame<K>.png`; `c` is its
// 'Land Frame' (`l.png`) — the only printed colourless saga is a land, MH2
// #259 Urza's Saga (owner decision 2026-09-29); the pack's 'Artifact Frame'
// (sagaFrameA) is not built (no profile key paints it). Against the prints
// (Scryfall PNGs at 1500 × 2100; DOM #21 / #42 / #90 / #122 / #173, 40K
// #126, LTC #58, MH2 #259) every bar, the window and the rail's outline
// register within the scans' ±1–3 px: no re-cut.
//
// The rail's two bitmaps are the pack's own, drawn by versionSaga.js and by
// both of our renderers: the chapter badge (`sagaChapter.png`, a 118 × 132
// gold hexagon — the prints' measures 119–120 × 130–132) and the row divider
// (`sagaDivider.png`, 592 × 9: a soft dark line over a white one, fading out
// to the right, drawn 6 px tall), published at native size as
// saga/chapter/badge.png and saga/chapter/divider.png (SAGA_CHAPTER_PIECES).
//
// The pack's nine masks (SAGA_MASK_INPUTS) are importer INPUTS: recorded
// here and in provenance, fetched into the cache with the masters, and never
// published — no `saga/mask/*` object. The two-colour saga's pair masters
// (TODO 4.6f, sagaPairLayers below) draw through four of them: the ribbon
// split by Banner / Banner (Right), the text box's paper and the pinline
// across ramps through Text and Pinline (Text (Right)'s own ramp is
// narrower than print's and stays an input).
// ---------------------------------------------------------------------------
const SAGA = "img/frames/saga";
/** packSagaRegular.js `masks`, by the pack's own names (design D2). */
export const SAGA_MASK_INPUTS = Object.freeze({
  Pinline: `${SAGA}/sagaMaskPinline.png`,
  Title: `${REG}/m15MaskTitle.png`,
  Type: `${SAGA}/sagaMaskType.png`,
  Frame: `${SAGA}/sagaMaskFrame.png`,
  Banner: `${SAGA}/sagaMaskBanner.png`,
  "Banner (Right)": `${SAGA}/sagaMaskBannerRight.png`,
  Text: `${SAGA}/sagaMaskText.png`,
  "Text (Right)": `${SAGA}/sagaMaskTextRight.png`,
  Border: `${SAGA}/sagaMaskBorder.png`,
});
// ---------------------------------------------------------------------------
// The Class and Case body (TODO 4.5e; owner decisions 2026-12-04): Card
// Conjurer's class pack (packClass.js, packCase.js — the SAME eight frames,
// img/frames/class/<k>.png, 1500 × 2100 NATIVE). The art is a tall column on
// the LEFT (115–747 × 237–1758 on every colour), the text a column on the
// RIGHT (752–1385), the title bar M15's and the type bar the saga body's.
// Measured on the prints first (Scryfall PNGs at 1500 × 2100, 2026-12-04:
// AFR / CLB / BLB / BLC 62 plain Class printings, MKM / MKC 24 plain Case
// printings): every edge within 2–3 px of the pack's, the frame and bars
// within 3–14 levels (BLB / MKM; median |ΔRGB|), the text column's paper
// 1–20 levels too light — toned to M15's (CLASS_PRINT_TONES).
// ---------------------------------------------------------------------------
/** packClass.js `masks`, by the pack's own names — importer inputs, never
 *  published (the two-colour pairs of PR 2 draw through Pinline and Text). */
export const CLASS_MASK_INPUTS = Object.freeze({
  Pinline: `${CLASS_DIR}/pinline.svg`,
  Title: `${REG}/m15MaskTitle.png`,
  Type: `${SAGA}/sagaMaskType.png`,
  Frame: `${CLASS_DIR}/frame.svg`,
  Text: `${CLASS_DIR}/text.svg`,
  "Text, Right Half": `${CLASS_DIR}/textRight.png`,
  Border: `${CLASS_DIR}/border.svg`,
});
/** w u b r g m = the pack's frames whole; `c` = the pack's artifact frame
 *  STANDING IN (never verified, never offered: owner decision 12 — the one
 *  printed colourless Case, MKM #1, is the see-through frame, PR 3). */
const CLASS_COLORS = Object.freeze({
  ...perColor((k) => [layer(`${CLASS_DIR}/${k}.png`)], WUBRGM),
  c: [layer(`${CLASS_DIR}/a.png`)],
});

// ---------------------------------------------------------------------------
// The Class's two-colour pair masters (TODO 4.5e PR 2; owner decision 10a,
// 2026-12-04: an addition each card opts into, `frame_style.twoColor`):
// `class/<pair>` (gold-split). Card Conjurer has no two-colour Class recipe
// (packClass.js lists its masks — 'Text, Right Half' among them — for a user
// to stack by hand), so this is 4.6b's recipe (twoColorRecipe) carried onto
// the pack's OWN masks (CLASS_MASK_INPUTS): its Pinline and its Text, over
// the same (toned) pack files as the one-colour masters.
//
// What print does (Scryfall 2026-12-05: `layout:class c=2`, the plain
// black-bordered printings — AFR #217 Bard Class R|G, #222 Fighter Class
// R|W, #228 Monk Class W|U, #230 Rogue Class U|B, #233 Sorcerer Class U|R,
// their 15 promos, BLC #36 Fisher's Talent G|U; read at 1500 × 2100):
//   • the frame body and both bars GOLD (m.png);
//   • the pinline split across 4.6b's 40→60 %W: each title and type ring's
//     own left-end and right-end colours as 0 and 1, the rows' median
//     profile crosses 10 / 50 / 90 % at 41–42 / 49–50 / 57–58 %W on all 21
//     (PAIR_RAMPS.pinline: 42 / 50 / 58); the column's outer lines are the
//     first colour on the left (x 100–110) and the second on the right
//     (1389–1399) — the art / text divider is the frame's black, not the
//     pinline;
//   • the text column's PAPER shading from the first colour's paper to the
//     second's across the column: each column's median paper (the brightest
//     40 % of the column's pixels, rows 260–1740) de-shaded between the
//     print's own two ends, one untilted ramp fitted to the 11 prints whose
//     two papers differ (the six cards and the five promo-pack promos; the
//     embossed and datestamped promos' scans read washed) — 830 → 1335 px,
//     55.3 → 89.0 %W (10 / 50 / 90 at 58.7 / 72.2 / 85.6 %W; the cards' own
//     fits run 53–61 → 77–100 %W) — CLASS_PAIR_TEXT_RAMP, 55 → 89 %W. The
//     pack's 'Text, Right Half' (a hard edge at 1063 px) stays an input.
// No hybrid Class was printed on paper (YSOS #13 Advanced Floral
// Invocations, B/G, is an Arena card), so the Class draws the gold-split
// dress only. No two-colour CASE was printed (Scryfall `layout:case c=2`:
// none), so the Case builds no pairs: its seven masters stay the Class's,
// byte for byte. Verification: a pair rides the template's `m` tick
// (4.6b's V-A), referenced to the two-colour Classes.
// ---------------------------------------------------------------------------

/** The text column paper's split, [from, to] in % of the card's width (see
 *  above): 825 → 1335 px. */
export const CLASS_PAIR_TEXT_RAMP = Object.freeze([55, 89]);

/** The pack's masks the pair masters draw through. */
export const CLASS_PAIR_MASK = Object.freeze({ pinline: CLASS_MASK_INPUTS.Pinline, text: CLASS_MASK_INPUTS.Text });

/** The layers of one Class pair master (see above): `dress` "split" only. */
export function classPairLayers(pair, dress) {
  const [a, b] = pairSides(pair);
  if (dress !== "split") throw new Error(`classPairLayers: no ${dress} dress (no hybrid Class was printed on paper)`);
  const file = (k) => `${CLASS_DIR}/${k}.png`;
  const split = (mask, ramp) => ({ src: file(a), right: file(b), ramp: [...ramp], mask });
  return [layer(file("m")), split(CLASS_PAIR_MASK.text, CLASS_PAIR_TEXT_RAMP), split(CLASS_PAIR_MASK.pinline, PAIR_RAMPS.pinline)];
}

/** The Class's masters: the seven, then the ten gold-split pairs. */
const CLASS_PAIR_COLORS = Object.freeze({ ...CLASS_COLORS, ...pairMasters("m15", ["split"], (pair, dress) => classPairLayers(pair, dress)) });

const CLASS_PAIR_NOTE =
  "two-colour pair masters on the Class (TODO 4.5e PR 2, owner decision 10a): Card Conjurer has no two-colour Class recipe, so 4.6b's (twoColorRecipe) carried onto the pack's own masks (classPairLayers) — gold-split <pair> = class/m.png whole (its paper toned as the monos'), the text column's paper split from the first colour's (toned) paper to the second's across 55→89 %W (CLASS_PAIR_TEXT_RAMP, measured on 11 AFR / BLC prints) and the pinline (pinline.svg) across 40→60 %W; no hybrid dress (none printed on paper); the Case builds no pairs (no two-colour Case was printed)";

/** The Case's coloured masters: the Class's (the same eight frames). Its
 *  `c` is built elsewhere (CASE_SEE_THROUGH_EXCLUDED). */
const CASE_COLORS = Object.freeze(Object.fromEntries(Object.entries(CLASS_COLORS).filter(([k]) => k !== "c")));
const CASE_SEE_THROUGH_EXCLUDED =
  "built by scripts/build-case-see-through.mjs (TODO 4.5e PR 3): the SEE-THROUGH colourless Case MKM #1 prints — the transform that turns m15/w into m15/c laid on class/w through this pack's masks (provenance key caseseethrough); the pack's artifact frame (class/a.png) stood in before";
const CLASS_NOTES = [
  "source: CC 'Class' / 'Case' packs (packClass.js, packCase.js): the SAME eight frames (class/<k>.png) — the M15 title bar, the art in a tall column on the left (115–747 × 237–1758 on every colour), the text in a column on the right (752–1385), the saga body's type bar (its Type mask is sagaMaskType) and foot; measured on 62 plain Class printings (AFR, CLB, BLB, BLC) and 24 plain Case printings (MKM, MKC): every edge within 2–3 px",
  "w u b r g m = the pack's frames whole; the text column's paper toned to OUR m15 masters' box paper (CLASS_PRINT_TONES through CC_SOURCE_TONES, recorded under sourceTones; the prints read within 1–4 levels of m15's paper, the pack's 1–20 lighter) — the frame, bars, pinline and border as Card Conjurer drew them",
  "colourless = the pack's 'Artifact Frame' (class/a.png) STANDING IN — never verified, never offered (owner decision 12, 2026-12-04): the one printed colourless Case (MKM #1 Case of the Shattered Pact) wears the SEE-THROUGH colourless frame, a later build (TODO 4.5e PR 3); no Class or Case was printed as an artifact or a land, so the pack's 'Land Frame' (class/l.png) is not built",
  "the pack's level header (class/header.png) is not published: both renderers draw our own header (lib/cards/class-art.ts, measured from print — owner decision 8); its masks (Pinline, Title, Type, Frame, Text, 'Text, Right Half', Border) are importer inputs, recorded as maskInputs and never published",
  "no crown (no legendary Class or Case is printed); the holofoil stamp's notch is PipGlyph's own piece (classholostamp, scripts/build-class-stamp.mjs: the black border lifted into the frame foot along print's arch, TODO 4.5e PR 2)",
];
/** The Case's notes: the Class's, its colourless line the see-through
 *  master's (TODO 4.5e PR 3). */
const CASE_NOTES = CLASS_NOTES.map((note) =>
  note.startsWith("colourless = ")
    ? "colourless = NOT this pack's: the SEE-THROUGH colourless Case MKM #1 Case of the Shattered Pact prints (TODO 4.5e PR 3, scripts/build-case-see-through.mjs, provenance key caseseethrough); the pack's 'Artifact Frame' stood in before (never verified, never offered); no Case was printed as an artifact or a land, so the pack's 'Land Frame' (class/l.png) is not built"
    : note,
);
/** The rail's bitmaps (versionSaga.js): published path under the template's
 *  folder → the pack's file. The SAGA profile's `chapters.badge.assetPath` /
 *  `chapters.divider.assetPath` name these objects (a unit test keeps them
 *  in step). */
export const SAGA_CHAPTER_PIECES = Object.freeze({
  "chapter/badge": `${SAGA}/sagaChapter.png`,
  "chapter/divider": `${SAGA}/sagaDivider.png`,
});

// ---------------------------------------------------------------------------
// The saga's two-colour pair masters (TODO 4.6f; owner 2026-11-25):
// `saga/<pair>` (gold-split). Card Conjurer has no two-colour saga recipe
// (creator-23.js's cardFrameProperties knows none of the pack's masks; a
// user stacks them by hand), so this is 4.6b's recipe (twoColorRecipe)
// carried onto the pack's OWN masks (SAGA_MASK_INPUTS) — its Pinline, its
// Text box, its Banner and Banner (Right) — over the same pack files as the
// seven one-colour masters, and the pack's own 'Banner Pinstripe
// (Multicolored)' (sagaMidStripe.png) at its bounds.
//
// What print does (Scryfall 2026-11-25: `layout:saga frame:2015 c=2`, the
// black-bordered plain printings — KHM #201–234's twenty two-colour sagas,
// WOE #200 The Apprentice's Folly, the reprints CLB #846, CMM #916, LCC
// #272; read at 1500 × 2100):
//   • the frame body, both bars and the ribbon's gold outlines GOLD (m.png:
//     at row 1000, x 1410–1440, the body right of the window reads R
//     191–242, G 172–232, B 75–177 on KHM #201 / #219, LCC #272 and WOE
//     #200 — the gold master's 191–216, 166–196, 90–113 there — and the
//     strip left of the ribbon is gold on all four);
//   • the pinline (the rail's left line, the window's right line, both bars'
//     rings) split across 4.6b's 40→60 %W: WOE #200's rail-top ring reads
//     the blue 3,107,165 to x 600 and the red 208,75,51 from x 900; the
//     window's right line is the SECOND colour on every print (WOE #200 red,
//     KHM #201 green, KHM #219 black);
//   • the RIBBON in two halves — the first colour through the pack's Banner,
//     the second through Banner (Right) (x 115/120–165 from row 543) — with a
//     dark seam between them (KHM #215 at row 1000: blue x 72–108, black
//     110–121, red 124–152, gold outlines at 64–70 and 156–162): the pack's
//     pinstripe, 13 × 1000 px black (α 233) at x 109, rows 642–1641
//     (SAGA_PAIR_PINSTRIPE_AT, CC's bounds; KHM #215's seam runs ~650 →
//     ~1600);
//   • the text box's PAPER split from the first colour's paper to the
//     second's (WOE #200's blue paper 228,234,241 at x 180 → the red's
//     239,225,216 at x 720): each column's median over the chapter rows
//     de-shaded between the print's own two ends, the 17 prints whose two
//     papers differ by 6 levels or more cross 10 / 50 / 90 % at 273 / 435 /
//     607 px (median; 18.2 / 29.0 / 40.5 %W; WOE #200 255 / 435 / 607, CMM
//     #916 262 / 398 / 555) — SAGA_PAIR_TEXT_RAMP, 15 → 43 %W (10 / 50 / 90
//     at 18.3 / 29.0 / 40.2 %W), wider than the pack's Text (Right) mask
//     (277 → 582 px: 20.5 / 28.6 / 36.7 %W), which stays an input.
// No HYBRID saga was printed (Scryfall `layout:saga is:hybrid`: none), so
// the saga draws the gold-split dress only (an all-hybrid cost draws it
// too, as m15artifact's does). The folded back of the ribbon above the
// first chapter is the GOLD master's on a pair: the Banner mask covers the
// ribbon's front only, so sagaFrameM's tan-brown fold (128,101,72) shows
// through — as print's fold is tan to gold-brown on every saga. It is the
// one-colour masters that paint the fold in the card's colour (a correction
// of those, not this addition). The crown over a pair is the
// saga's own band of the pair (sagacrown/<pair>, built by
// scripts/build-saga-crown.mjs). Verification: a pair rides the template's
// `m` tick (4.6b's V-A).
// ---------------------------------------------------------------------------

/** The text box paper's split, [from, to] in % of the card's width (see
 *  above): 225 → 645 px, 10 / 50 / 90 % at 18.3 / 29.0 / 40.2 %W. */
export const SAGA_PAIR_TEXT_RAMP = Object.freeze([15, 43]);

/** The pack's 'Banner Pinstripe (Multicolored)' bounds (packSagaRegular.js:
 *  x 0.0727, y 0.3058, 0.0087 × 0.4762 of the card), as a card-% rect: 13 ×
 *  1000 px at 109, 642 — its native size, no resample. */
export const SAGA_PAIR_PINSTRIPE_AT = Object.freeze({ leftPct: 7.27, topPct: 30.58, widthPct: 0.87, heightPct: 47.62 });

/** The pack's masks and the pinstripe the pair masters draw through. */
export const SAGA_PAIR_MASK = Object.freeze({
  pinline: SAGA_MASK_INPUTS.Pinline,
  text: SAGA_MASK_INPUTS.Text,
  banner: SAGA_MASK_INPUTS.Banner,
  bannerRight: SAGA_MASK_INPUTS["Banner (Right)"],
  pinstripe: `${SAGA}/sagaMidStripe.png`,
});

/** The regular saga pack's master for a colour letter. */
const sagaRegularFile = (k) => `${SAGA}/regular/sagaFrame${k.toUpperCase()}.png`;
/** The TEXTURED saga pack's ('Nyx Frames', packSagaNyx.js) master for a
 *  colour letter: the same masks, the frame field a starfield (TODO 4.5d). */
export const sagaNyxFile = (k) => `${SAGA}/nyx/${k}.png`;

/** The layers of one saga pair master (see above): `dress` "split" only (no
 *  hybrid saga was printed). `file` names the pack's master for a colour
 *  letter — the regular pack's, or the textured pack's (`saganyx`, TODO
 *  4.5d: the same masks and the same gold-split dress on print). */
export function sagaPairLayers(pair, dress, file = sagaRegularFile) {
  const [a, b] = pairSides(pair);
  if (dress !== "split") throw new Error(`sagaPairLayers: no ${dress} dress (no hybrid saga was printed)`);
  const split = (mask, ramp) => ({ src: file(a), right: file(b), ramp: [...ramp], mask });
  return [
    layer(file("m")),
    split(SAGA_PAIR_MASK.text, SAGA_PAIR_TEXT_RAMP),
    layer(file(a), SAGA_PAIR_MASK.banner),
    layer(file(b), SAGA_PAIR_MASK.bannerRight),
    placed(SAGA_PAIR_MASK.pinstripe, SAGA_PAIR_PINSTRIPE_AT),
    split(SAGA_PAIR_MASK.pinline, PAIR_RAMPS.pinline),
  ];
}

const SAGA_PAIR_NOTE =
  "two-colour pair masters (TODO 4.6f, owner 2026-11-25): Card Conjurer has no two-colour saga recipe, so 4.6b's (twoColorRecipe) carried onto the pack's own masks (sagaPairLayers) — gold-split <pair> = sagaFrameM.png whole, the text box's paper split across 15→43 %W (SAGA_PAIR_TEXT_RAMP, measured on 17 KHM / WOE / CMM / CLB / LCC prints), the ribbon's first colour through Banner and its second through Banner (Right) with the pack's pinstripe (sagaMidStripe.png at its bounds) on the seam, and the pinline across 40→60 %W; no hybrid dress (none printed)";

// ---------------------------------------------------------------------------
// The planeswalker's two-colour pair masters (the walker pairs — the
// prerequisite of TODO 5.13g; owner 2026-12-09, under the 2026-12-05 rule
// that walker frames are built without asking first): `m15pw/<pair>`
// (gold-split) and `m15pw/<pair>-h` (hybrid). Card Conjurer has no
// two-colour walker recipe (cardFrameProperties knows no planeswalker
// pack; a user stacks the masks by hand), so this is 4.6b's recipe carried
// onto the walker pack's OWN masks (packPlaneswalkerRegular.js: Pinline,
// Title, Type, Frame, Border) over the same pack files as the seven
// one-colour masters.
//
// What print does (Scryfall 2026-12-09: `t:planeswalker frame:2015
// border:black -is:dfc -is:digital c=2 -is:showcase -is:extendedart`, 316
// printings of 110 designs; one printing of each read at 1500 × 2100 against
// the published masters, the data in design-backup/walker-pairs/research/):
//   • the pack's Pinline region is the walker's coloured RIM — the band round
//     the title bar, down both sides of the window, round the type bar, down
//     the ability box's left rail and under it — and it SPLITS on every
//     two-colour print: the first colour on the left (the rail, the left
//     side), the second on the right (the rim's median colour beside the
//     window nearest the first colour's master on the left and the second's
//     on the right on 93 of the 100 designs read — the rest ONE's compleated
//     walkers and scans whose 22 px band the registration missed);
//   • the split is steeper than M15's pinline: PAIR_RAMPS.walkerRim, 44.5 →
//     56.25 %W (10 / 50 / 90 % at 45.7 / 50.4 / 55.1 on 219 clean fits of
//     84 designs — the bottom rim under the box too, read on the uncommons
//     with no stamp over it);
//   • a GOLD two-colour walker (90 designs, KTK 2014 → MBC 2026) prints the
//     gold master everywhere else: the frame field (its stone, beside the
//     window) gold on both sides (nearer the gold master than the side's own
//     colour, pixel for pixel, on both sides of 79 of the 90; the rest ties
//     within 4 levels on red's brown stone, or NEO / ONE's compleated
//     walkers, whose stone is darker), both bars gold (median 218,197,135
//     against the gold master's 210,186,123; WAR's one-colour walkers print
//     their own bars 1–8 % light), the shield's surround gold — `<pair>` =
//     the gold master whole with the rim split through Pinline. One look before it: the M15
//     set itself (M15 #210 Garruk, Apex Predator, 2014) prints pale bars —
//     the first set of the frame, not followed (KTK #202 on are gold);
//   • a HYBRID walker (the ten WAR uncommons #227–236, every pair once: every
//     coloured pip a two-colour hybrid) splits the frame field too — its
//     stone the first colour's on the left and the second's on the right
//     (nearer that colour's master than the gold one, pixel for pixel, on
//     both sides of all ten) —
//     with GREY bars: 194,189,192 on the title bar and 193,188,191 on the
//     type bar (all ten within 6 levels), a smooth neutral grey. The pack's
//     only grey is the colourless walker's (the artifact frame, A), which is
//     translucent (α 191 on the bars) and cool (206,211,214), so the bars are
//     A's through Title and Type with their alpha LIFTED to opaque (×255/191,
//     clamped) and their colour toned per channel onto print
//     (WALKER_HYBRID_BAR_TONE: × 0.913 / 0.886 / 0.858 → 188,187,184 — the
//     prints' grey read in master terms through WAR's three one-colour black
//     walkers, whose bars print × 1.032 / 1.011 / 1.045 their master's);
//     `<pair>-h` = the two colour masters lerped WHOLE across the ramp, those
//     bars over it. (PH17 #2 Inzerva, whose {2/U}{2/R} pips are one-colour
//     hybrid, prints the gold dress, as twoColorDressOf reads it.)
//   • the loyalty shield is the same drawing on every key; its edge pixels
//     hold what is under it (the rim and stone at 80–96 %W — the SECOND
//     colour's rim on a pair), so each pair master's shield is cut out of
//     that master like the monos' (loyalty/<pair>.png, FrameProfile.
//     pairPlates), never the gold one's.
// No crown (no 2015-frame walker prints one). The stamp notch over the
// bottom rim is m15pwholostamp/<pair> (HOLO_STAMP_NOTCHES: the rim tinted
// per column, read off the pair master). Verification: a pair rides the
// template's `m` tick (4.6b's V-A), the owner signs the pair sheet off.
// ---------------------------------------------------------------------------

/** The walker pack's masks the pair masters draw through. */
export const WALKER_PAIR_MASK = Object.freeze({
  pinline: `${PW}/planeswalkerMaskPinline.png`,
  title: `${PW}/planeswalkerMaskTitle.png`,
  type: `${PW}/planeswalkerMaskType.png`,
});
/** A walker recipe letter → its pack file (the colourless key is the pack's
 *  artifact walker, A — the m15pw `c` master). */
export const walkerFrameFile = (k) => `${PW}/planeswalkerFrame${k === "c" ? "A" : k.toUpperCase()}.png`;
/** The hybrid dress's grey bars (see above): the artifact walker's bars,
 *  their alpha lifted to opaque and their colour toned onto print. */
export const WALKER_HYBRID_BAR_TONE = Object.freeze({ lift: 255 / 191, rgbGain: Object.freeze([0.913, 0.886, 0.858]) });

/** The layers of one walker pair master (see above): `dress` "split" (the
 *  gold master, the rim split) or "hybrid" (the two colour masters split
 *  whole, the grey bars over them). `fileOf` resolves a letter to a pack
 *  file (the walker pack's by default — a walker body with the same masks
 *  passes its own). `ramp` and `pinline` name the split's ramp and the rim's
 *  mask: the walker's own by default — the double-faced walker bodies
 *  (TODO 5.13g, scripts/build-dfc-walker-frames.mjs) pass their masters,
 *  the rim mask with their pieces' rims and, on the ▼ back, its wider ramp
 *  (PAIR_RAMPS.walkerDfcBackRim).
 *  @param {string} pair
 *  @param {string} dress
 *  @param {(letter: string) => string} [fileOf]
 *  @param {{ ramp?: readonly number[]; pinline?: string }} [options] */
export function walkerPairLayers(pair, dress, fileOf = walkerFrameFile, { ramp = PAIR_RAMPS.walkerRim, pinline = WALKER_PAIR_MASK.pinline } = {}) {
  const [a, b] = pairSides(pair);
  const split = (mask) => ({ src: fileOf(a), right: fileOf(b), ramp: [...ramp], ...(mask ? { mask } : {}) });
  if (dress === "split") return [layer(fileOf("m")), split(pinline)];
  if (dress !== "hybrid") throw new Error(`walkerPairLayers: no ${dress} dress`);
  const bar = (mask) => ({ src: fileOf("c"), mask, gain: WALKER_HYBRID_BAR_TONE.lift, rgbGain: [...WALKER_HYBRID_BAR_TONE.rgbGain] });
  return [split(), bar(WALKER_PAIR_MASK.title), bar(WALKER_PAIR_MASK.type)];
}

const WALKER_PAIR_NOTE =
  "two-colour pair masters (the walker pairs, the prerequisite of TODO 5.13g, 2026-12-09): Card Conjurer has no two-colour walker recipe, so 4.6b's carried onto the walker pack's own masks (walkerPairLayers), the rim split across 44.5→56.25 %W (PAIR_RAMPS.walkerRim: 10 / 50 / 90 % at 45.7 / 50.4 / 55.1 on 84 two-colour 2015-frame walker designs, KTK 2014 → MBC 2026) — gold-split <pair> = planeswalkerFrameM.png whole with the rim (Pinline) split, as the 90 gold two-colour designs print; hybrid <pair>-h = the two colour frames lerped whole across the same ramp (the stone and the rim split, as WAR #227–236 print) with GREY bars: the artifact walker's (planeswalkerFrameA.png) through Title and Type, its alpha lifted to opaque (× 255/191) and its colour toned onto the prints' neutral grey (× 0.913 / 0.886 / 0.858: 188,187,184); the loyalty shield cut out of each pair master (loyalty/<pair>.png, loyalty/<pair>-h.png); first canonical colour on the left";

// ---------------------------------------------------------------------------
// The Ixalan parchment land back (TODO 5.8; owner 2026-12-05): Card
// Conjurer's 'Ixalan Maps' pack (packIxalan.js, groupShowcase-5.js — our gap
// audit had filed it under 4.70 as "not mapped to a printing"; it IS the
// land back Ixalan and Rivals of Ixalan print behind every compass-family
// card: 54 printings, XLN / RIX and their prerelease, Buy-a-Box, From the
// Vault, Judge and The List twins). Seven 1500 × 2100 NATIVE files,
// `ixalan/ixalanFrame<K>.png` for W U B R G M and L — the grey land the
// colourless-mana lands print — each the whole frame: the black border, the
// parchment title bar with the land icon at its left, the art window
// (60–1439 × 230–1180 px, torn edges, the same on all seven), the scroll
// banner and the opaque parchment page, the rims in the colour of the land's
// mana. The pack's type icons (customs) and P/T plates are not built: a land
// back prints neither.
//
// Measured on the prints first (Scryfall PNGs at 1500 × 2100, 2026-12-05;
// design-backup/ixalan-land-back/research): every feature of the drawing —
// the icon, the torn edges, the banner's ends, the box's rims and foot —
// registers on 19 prints within the scans' own +1…+6 px offset (the icon 4
// px further right on print), so nothing is re-cut. Tones: IXALAN_PRINT_TONES.
// ---------------------------------------------------------------------------
export const IXALAN = "img/frames/ixalan";
/** A recipe letter → the pack's file: w u b r g m, and `l` (the grey land:
 *  our `c`). */
export const ixalanFrameFile = (letter) => `${IXALAN}/ixalanFrame${letter.toUpperCase()}.png`;
/** The file a key's regions are read against (where its rims differ and its
 *  parchment is the same): the blue one's, the red one's for the blue. */
export const IXALAN_REF = Object.freeze({ w: "u", u: "r", b: "u", r: "u", g: "u", m: "u", l: "u" });
/** The regions, derived from the masters themselves (no scan is read by a
 *  build): `title` and `box` = the opaque pixels of their rectangle where
 *  the file is the SAME as its reference (the parchment: the rims, which
 *  every colour draws in its own, left out — and the icon, left of x 210);
 *  `rim` = where the file DIFFERS from its reference. The gold file's
 *  parchment is tinted (16–40 levels off the others'), so its two cuts sit
 *  higher. */
export const IXALAN_REGION_RECTS = Object.freeze({
  title: Object.freeze({ x: 210, y: 40, width: 1230, height: 188 }),
  box: Object.freeze({ x: 140, y: 1335, width: 1220, height: 610 }),
});
const ixalanSame = (letter) => (letter === "m" ? { full: 40, none: 60 } : { full: 16, none: 40 });
const ixalanDiff = (letter) => (letter === "m" ? { full: 60, none: 40 } : { full: 40, none: 16 });
/**
 * The pack onto print by the house rule (a region whose per-channel median
 * is 9 levels or more off print's is toned; the rest as Card Conjurer drew
 * it). Read 2026-12-05 through the regions above, each print registered per
 * region on the pack's drawing (its torn edges, banner ends and box rims):
 * `from` = the pack's file read at the SCANS' resolution (745 px and back up,
 * so a thin rim is blurred alike on both), `to` = the prints' centre; the
 * parchment regions with the darker 40 % (ink) and the brightest 5 % left
 * out, a rim whole.
 *   w  XLN #22            title 206,180,134 → 207,180,123 (rim 214,204,183 → 210,196,175: Δ8)
 *   u  XLN #74            title 205,179,133 → 196,173,127; rim 37,45,72 → 54,59,83
 *   b  XLN #90, V17 #2    rim 44,31,20 → 58,48,35 (title Δ8)
 *   r  XLN #173           title 205,179,133 → 205,174,123; rim 88,17,3 → 107,35,10
 *   g  XLN #191, P22 #10  rim 59,59,21 → 61,72,25 (title Δ4)
 *   m  XLN #235, #243 and RIX #158, #160, #165, #166, #173, #176, #179 —
 *      title 209,184,136 → 205,177,122, box 209,194,169 → 208,191,160 (the
 *      XLN prints: Rivals of Ixalan's scans read 8–12 darker on every
 *      parchment, gold and grey alike — the scanner's, not the paper's, as
 *      AFR's for the class pack — so the paper's target is Ixalan's), rim
 *      124,100,46 → 126,100,37 (all nine)
 *   l  XLN #234, #249, #250  every region within 8 — as drawn
 * The banners (all within 8 on Ixalan's prints) and the other boxes (within
 * 8) are as drawn. A parchment region takes a per-channel gain fading to the
 * neutral one toward white (toneSourceRegions); a RIM is SHIFTED (`shift`:
 * each channel moved by to − from, fading toward white) — its lines are
 * thin, and a gain on the red rim's blue (× 3.3) lit its anti-aliased edge
 * pink.
 */
export const IXALAN_PRINT_TONES = Object.freeze({
  w: Object.freeze({
    title: Object.freeze({ from: [206, 180, 134], to: [207, 180, 123] }),
  }),
  u: Object.freeze({
    title: Object.freeze({ from: [205, 179, 133], to: [196, 173, 127] }),
    rim: Object.freeze({ from: [37, 45, 72], to: [54, 59, 83], shift: true }),
  }),
  b: Object.freeze({
    rim: Object.freeze({ from: [44, 31, 20], to: [58, 48, 35], shift: true }),
  }),
  r: Object.freeze({
    title: Object.freeze({ from: [205, 179, 133], to: [205, 174, 123] }),
    rim: Object.freeze({ from: [88, 17, 3], to: [107, 35, 10], shift: true }),
  }),
  g: Object.freeze({
    rim: Object.freeze({ from: [59, 59, 21], to: [61, 72, 25], shift: true }),
  }),
  m: Object.freeze({
    title: Object.freeze({ from: [209, 184, 136], to: [205, 177, 122] }),
    box: Object.freeze({ from: [209, 194, 169], to: [208, 191, 160] }),
    rim: Object.freeze({ from: [124, 100, 46], to: [126, 100, 37], shift: true }),
  }),
});
/** A toned file's regions: the parchment through `box` (the rectangle, every
 *  opaque pixel — luma ≤ 255 — where the file is the same as its
 *  reference), a rim through `diff`. */
const ixalanSourceTone = (letter) => {
  const tones = IXALAN_PRINT_TONES[letter];
  const ref = ixalanFrameFile(IXALAN_REF[letter]);
  const box = {};
  for (const region of ["title", "box"]) {
    if (tones[region]) box[region] = Object.freeze({ file: ref, rect: IXALAN_REGION_RECTS[region], luma: [255, 256], same: ixalanSame(letter) });
  }
  return Object.freeze({
    ...(Object.keys(box).length ? { box: Object.freeze(box) } : {}),
    ...(tones.rim ? { diff: Object.freeze({ rim: Object.freeze({ file: ref, ...ixalanDiff(letter) }) }) } : {}),
    tones,
    table: `IXALAN_PRINT_TONES.${letter}`,
  });
};
export const IXALAN_SOURCE_TONES = Object.freeze(
  Object.fromEntries(Object.keys(IXALAN_PRINT_TONES).map((letter) => [ixalanFrameFile(letter), ixalanSourceTone(letter)])),
);
const IXALAN_NOTES = [
  "source: CC 'Ixalan Maps' pack (packIxalan.js, groupShowcase-5.js): seven whole frames, 1500 × 2100 NATIVE — the parchment title bar with the land icon at its left, the art window (60–1439 × 230–1180 px, torn edges, the same on all seven), the scroll banner and the opaque parchment page, the rims in the land's mana colour: the land back Ixalan and Rivals of Ixalan print behind every compass-family card (XLN / RIX, 2017–18: 54 printings with the prerelease, Buy-a-Box, From the Vault, Judge and The List twins). Our gap audit had filed the pack under 4.70 as 'not mapped to a printing'",
  "keys: w u b r g m = the pack's colour frames (ixalanFrameW … M.png); c = its grey land (ixalanFrameL.png) — the rim a land that taps for colourless prints (XLN #234 / #249 / #250); a land that taps for any colour prints gold (m), two-colour fronts included (RIX #158 …): no pairs",
  "registered on 19 prints (the icon, the torn edges, the banner's ends, the box's rims and foot): within the scans' own +1…+6 px offset, the icon 4 px further right on print — nothing re-cut",
  "toned onto the prints before the first tick (IXALAN_PRINT_TONES through IXALAN_SOURCE_TONES, recorded under sourceTones): the regions derived from the masters themselves — the title bar's and the box's parchment where a file is the same as its reference file, the rims where it differs (no scan is read by a build) — a parchment by a per-channel gain, a rim shifted; the banners, the grey land and every region within 8 levels of print as drawn",
  "the land icon is the masters' (the compass family's back glyph, drawn into every file as the ▼ is into the ▼ back's); the pack's type icons (for customs) and P/T plates are not built: a land back prints neither; no crown (no legendary parchment back prints one), no stamp (never on a back)",
];

// ---------------------------------------------------------------------------
// The transform bodies (TODO 5.1a; design 2026-10-02, design-next/5/final.md
// §2.1 / §2.3, frames.md §1.1–1.4 / §3.6 / §4.4): Card Conjurer's 'Transform
// (Front)', 'Transform (Back)' (the 2016–22 look, the icon well EMPTY at the
// left) and 'Transform (Back) (New)' (the ▼ baked at the RIGHT, every
// transform printed since 2022-11) packs, 1500 × 2100 native, copied 1:1 —
// the icon well, the grey reverse-P/T tab and the ▼ are the masters'. Keys
// w u b r g m from the colour frames, `a` the pack's 'Artifact Frame' and
// `c` the same artifact master STANDING IN (design D2: no colourless
// transform face printed on the plain M15 frame; EMN's Eldrazi backs are
// see-through, TODO 5.11), the land pair ONE master under every key (as the
// emblem: verified on `c`). The backs' dark bars and greyed box are TONED
// onto the prints before the first tick (DFC_BACK_TONES); the dark back
// P/T plates are the pack's own `pt<K>.png` (285 × 156, white digits; `c`
// takes the artifact plate). The 12 icon glyphs are a RIDER set
// (CC_RIDERS.dfcicon), rasterised at 220 px.
// ---------------------------------------------------------------------------
const TRANSFORM = "img/frames/m15/transform/regular";
const TRANSFORM_ICONS = "img/frames/m15/transform/icons";
/** The pack's masks, in CC's draw order (Border, Frame, Rules, Title, Type,
 *  Pinline); the backs' Rules mask and the Type mask are the regular M15
 *  pack's (2010 × 2814, resized to the working size like any mask). */
const TRANSFORM_MASK = {
  frontTitle: `${TRANSFORM}/maskTitle.png`,
  backTitle: `${TRANSFORM}/maskTitle.png`,
  newBackTitle: `${TRANSFORM}/new/maskTitle.png`,
  type: REG_TYPE_MASK,
  rules: REG_RULES_MASK,
  frontRules: `${TRANSFORM}/maskRulesFront.png`,
};
/** The dark back P/T plates per colour key: the pack's `pt<K>.png`; the
 *  colourless stand-in draws the artifact plate (as m15tokenartifact's c). */
const DFC_BACK_PT = perColor((k) => `${TRANSFORM}/pt${(k === "c" ? "a" : k).toUpperCase()}.png`);
/** A transform master's file for a colour key: the colour's, or the
 *  artifact frame for `a` and the `c` stand-in. */
const transformFrame = (prefix, k) => `${TRANSFORM}/${prefix}${(k === "c" ? "a" : k).toUpperCase()}.png`;

/**
 * The backs' tone pass (TODO 5.1a, design D1 / §2.3: "tone the backs onto
 * the prints before the first tick"): per colour key, the title and type
 * bars and the text box of CC's back masters have their colour multiplied by
 * a gain through the pack's Title, Type and Rules masks (toneMasked), with a
 * luminance ramp (DFC_BACK_TONE_LUMA_RAMP) that leaves the white ring of the
 * icon well, the ▼ glyph and the bars' light rims as CC draws them — a flat
 * multiplier, so CC's bevels and lips keep their shading; the frame body and
 * the plates are untouched (the prints don't darken the body either). Fitted
 * on the medians of the bars' flat face (x 1000–1150, rows 118–205 / 1200–
 * 1290 at HD, clear of the name and type ink) and of the box (x 300–1100,
 * rows 1340–1920, the rules ink inside the median) of the 2015-frame
 * transform back scans in the design folder and nine more fetched for the
 * fit (Scryfall PNGs resized to 1500 × 2100, Lanczos), against the same
 * regions of CC's masters (scratchpad dfc-1a/print-lumas.json, dfc-1a/
 * tones.json):
 *   w  bars 168 → 156 (VOW #12, MID #13 / #27, INR #32: 158 / 148 / 153 / 165), box 196 → 203 (205 / 198 / 201 / 209)
 *   u  bars 118 → 96 (SOI #88, LCI #60, INR #60, ECL #124, MID #47: 90 / 104 / 98 / 100 / 86), box 201 → 191
 *   b  bars 91 → 79 (FIN #125, MID #126 / #100, INR #287 / #107: 78 / 75 / 63 / 91 / 89), box 170 → 160
 *   r  bars 78 → 97 (NEO #141, INR #179, MID #143: 90 / 108 / 93 — CC's red back is DARKER than the prints), box 172 → 182
 *   g  bars 81 → 67 (SOI #203, INR #193, MID #169: 72 / 75 / 54), box 186 → 176
 *   m  bars 130 → 137 (MOM #43 / #36, BOT #13: 141 / 136 / 147), box 205 → 187
 *   a  bars 143 → 126 (MID #256, LCI #262: 117 / 135), box 180 → 181
 *   l  bars 127 → 155 (FIN #31: 167 / 142 — CC's land back is a dark-barred
 *      land where the one FIN / TLA print is light, with DARK name and type
 *      ink), box 158 → 209
 * `c` is the artifact stand-in and takes `a`'s. The old (2016–22) and new
 * (2022-11+) back packs have the same tones key for key (measured), so one
 * table serves both. The design's own numbers (G bars → ≈ 65, U → ≈ 100,
 * W → ≈ 140; bars ×0.72–0.80) read the bars' whole height, outlines
 * included; the gains here are the flat face's, which is what a multiplier
 * moves.
 */
export const DFC_BACK_TONES = Object.freeze({
  w: Object.freeze({ bars: 0.93, box: 1.03 }),
  u: Object.freeze({ bars: 0.81, box: 0.95 }),
  b: Object.freeze({ bars: 0.87, box: 0.94 }),
  r: Object.freeze({ bars: 1.23, box: 1.06 }),
  g: Object.freeze({ bars: 0.83, box: 0.95 }),
  m: Object.freeze({ bars: 1.05, box: 0.91 }),
  a: Object.freeze({ bars: 0.88, box: 1.0 }),
  c: Object.freeze({ bars: 0.88, box: 1.0 }),
  l: Object.freeze({ bars: 1.22, box: 1.32 }),
});
/** The gain fades to 1 between these lumas: the well's white ring, the ▼
 *  and the bars' light rims (≥ 245) stay as CC draws them; the bars' flat
 *  face (≤ 172 on every key) and the box (≤ 206) take the whole gain. */
export const DFC_BACK_TONE_LUMA_RAMP = Object.freeze([215, 245]);

/** One back body's tones for a colour key: the Title and Type masks at the
 *  bars' gain, the Rules mask at the box's (toneMasked, in that order). */
export function dfcBackTones(titleMask, key) {
  const t = DFC_BACK_TONES[key];
  if (!t) throw new Error(`dfcBackTones: no tone for key ${key}`);
  return [
    { mask: titleMask, gain: t.bars, lumaRamp: [...DFC_BACK_TONE_LUMA_RAMP], region: "title bar" },
    { mask: TRANSFORM_MASK.type, gain: t.bars, lumaRamp: [...DFC_BACK_TONE_LUMA_RAMP], region: "type bar" },
    { mask: TRANSFORM_MASK.rules, gain: t.box, lumaRamp: [...DFC_BACK_TONE_LUMA_RAMP], region: "text box" },
  ];
}

/** How provenance describes a back body's tone pass. */
function dfcBackToneTransform(titleMask) {
  return `${NATIVE_1500}; then the title bar (through ${titleMask}), the type bar (through ${TRANSFORM_MASK.type}) and the text box (through ${TRANSFORM_MASK.rules}) have their colour multiplied by the key's gain (DFC_BACK_TONES: bars / box per colour), fading to ×1 between luma ${DFC_BACK_TONE_LUMA_RAMP[0]} and ${DFC_BACK_TONE_LUMA_RAMP[1]} so the well's white ring, the ▼ and the light rims keep CC's tone; the frame body and the plates untouched`;
}

const DFC_FRONT_NOTES = [
  "source: CC 'Transform (Front)' (packM15TransformFront.js, groupDFC.js): the M15 frame with the icon WELL at the left of the name bar (a black disc with a white ring, outer circle x 84–220 × y 98–236 at HD, CC's default ▲ drawn in it — the icon rider overdraws it with the family's glyph) and the pentagonal grey reverse-P/T TAB cut out of the text box's right edge (x 1392–1440, y 1745–1848), both the master's; the prints put the well at 84–225 and the tab at 1398–1441 (MID #169, INR #60, MOM #43), within 2–4 px",
  "the name starts at 16.7 %W (prints 249–252 px: SOI #203, MID #169, INR #60 / #193, XLN #22; CC's pack says 0.16 = 240) — the profile's title inset, not a pixel of the master (design D5)",
  "colourless `c` = the pack's 'Artifact Frame' (frontA.png) as a RENDER STAND-IN (design D2): no colourless non-artifact transform FRONT was printed on the plain M15 frame (EMN's Eldrazi are backs, see-through — TODO 5.11); the row is ticked against an ARTIFACT print (LCI #60 Inverted Iceberg) and offered only to a face whose type line says Artifact (colorlessFaceAllowed)",
  "P/T plate = M15's (m15/pt/<k>.png): the pack draws CC's m15PT<K>.png at M15's bounds; the reverse P/T in the tab is text (the profile's reversePt slot, #777, Beleren small caps), drawn only when the back prints a P/T — the tab prints EMPTY otherwise, as XLN #22 / VOW #12 / LCI #158 do (owner decision Q7)",
  "the legendary crown (TODO 5.1d): the m15dfccrown overlay — our m15crown band cut through CC's transform crown twin's alpha around the well (CC_OVERLAY_BANDS.m15dfccrown); the two-colour PAIR masters (5.1d / 5.12): 4.6b's split recipe over this pack's files and masks — frontM.png whole, the text box and the pinline lerped from the two colour fronts (dfcPairLayers); no hybrid dress: no hybrid-cost transform front was printed on the 2015 frame (MH3's hybrids are modal)",
];

const DFC_BACK_NOTES = (pack, side) => [
  `source: CC '${pack}': the M15 frame with DARK title and type bars (white name and type ink), a greyed text box (dark rules ink) and the icon well at the ${side} — the 'new' back's ▼ is baked in the master at the right (outer circle x 1280–1418, 6 px right of the prints' 1271–1413: accepted in wave 1, a re-cut for the sheet to flag), the old back's well is an EMPTY black disc at the left (84–220) the icon rider fills with the family's back glyph (moon, Emrakul, land, open fan)`,
  "toned onto the prints before the first tick (DFC_BACK_TONES, design D1): CC's bars read 20–30 luma off the prints on most keys — too light on w u b g a, too DARK on r and the land back, gold within 7 — and its boxes 5–20 light; per-key gains through the pack's Title / Type / Rules masks, the white ring, the ▼ and the light rims kept by a luma ramp; the body and the plates untouched",
  "P/T plates = the pack's dark `pt<K>.png` (285 × 156, interior luma W 160 U 95 B 85 R 75 G 69 M 122 A 112, within the prints' G 69–95 / U 93–106), drawn at M15's plate box with WHITE digits; the colourless stand-in takes the artifact plate; ONE set, m15dfcback/pt/<k>.png, which the 2016–22 back's profile draws too",
  "colourless `c` = the pack's 'Artifact Frame' as a RENDER STAND-IN (design D2), ticked against an artifact print (LCI #262 Sunbird Effigy / MID #256 Mystic Monstrosity); a colourless Eldrazi or Avatar back (EMN #63, TLA #203) prints a see-through frame CC lacks — TODO 5.11",
  "no mana cost (the profile's hideCost: a transform back never prints one); the colour-indicator dot is the renderers' (lib/cards/color-indicator.ts), on every coloured back; the pack's 'Vehicle Frame' (new/backV.png, ptV) is TODO 5.10",
  "the legendary crown (TODO 5.1d): the m15dfccrown / m15dfccrownright overlay (our m15crown band cut through CC's transform crown twin's alpha around the well; the ▼ back's well is at the right); the two-colour PAIR masters (5.1d): the prints split a two-colour BACK's pinline rings and text box over the gold bars, as the front's (MOM #43 G|W, MID #218 W|U, MID #246 R|G, EMN #191 R|G, STX #149 B|R measured 2026-10-05 — the design's \"gold backs never split\" was wrong), so the split recipe over this pack's back files: backM.png whole, the box and the pinline lerped from the two colour backs, the gold bars at m's gain and the box at the two colours' box gains lerped across the rules ramp (dfcPairBackTones)",
];

const DFC_LAND_NOTES = (file, print) => [
  `source: CC 'Transform' ${file} — the pack's 'Land Frame', the M15 land body (stone texture) with the transform pieces; ONE master under every colour key, as the emblem's (a land face has no frame colour of its own here), verified on \`c\` against ${print}`,
];

/** The icon riders (CC_RIDERS.dfcicon): CC's 14 icon files less the two no
 *  DFC prints (Lesson, Hammer — BOT prints the plain ▲ / ▼), each a black
 *  disc with the white glyph, keyed by the glyph's name in lowercase (the
 *  frames bucket's keys are lowercase: MANIFEST_KEY). The family → glyph
 *  map is lib/cards/dfc.ts DFC_ICON_GLYPHS (a unit test holds its keys to
 *  this list). */
export const DFC_ICON_FILES = Object.freeze({
  default: `${TRANSFORM_ICONS}/default.png`,
  downarrow: `${TRANSFORM_ICONS}/downArrow.png`,
  sun: `${TRANSFORM_ICONS}/sun.svg`,
  moon: `${TRANSFORM_ICONS}/moon.svg`,
  fullmoon: `${TRANSFORM_ICONS}/fullmoon.svg`,
  emrakul: `${TRANSFORM_ICONS}/emrakul.svg`,
  compass: `${TRANSFORM_ICONS}/compass.svg`,
  land: `${TRANSFORM_ICONS}/land.svg`,
  spark: `${TRANSFORM_ICONS}/spark.svg`,
  planeswalker: `${TRANSFORM_ICONS}/planeswalker.svg`,
  fanclosed: `${TRANSFORM_ICONS}/fanClosed.svg`,
  fanopen: `${TRANSFORM_ICONS}/fanOpen.svg`,
});
/** The riders' published size: 2× the 110 px CC draws them at (icon bounds
 *  0.0734 W = 110 px), so the HD bake never upsamples a glyph. */
export const DFC_ICON_SIZE = 220;

// ---------------------------------------------------------------------------
// The modal (MDFC) bodies (TODO 5.1b; design 2026-10-02, design-next/5/
// final.md §2.1 / §2.3, frames.md §1.5 / §3.5 / §3.6 / §4.4): Card
// Conjurer's 'Modal Regular' pack (packModalRegular.js, groupModal-1.js),
// 1500 × 2100 native, copied 1:1 — the drop-shaped icon HOUSING at the left
// of the name bar (a white fill with the black ▲ on a front, the bar's tone
// with the white ▲▼ on a back), its ring, the flipside STRIP at the bottom
// left (dark on a front, light on a back, with CC's ◀ at its tip) and the
// strip's box are the masters'; only the strip's two texts are drawn (the
// profile's `flipside` slots, lib/cards/template-layout.ts). Keys w u b r g
// m from the colour frames, `a` the pack's artifact frame and `c` the same
// artifact master STANDING IN (design D2: STX #154 Pestilent Cauldron is
// the one colourless modal face printed on this frame — a front; every
// KHM artifact back is a COLOURED artifact, drawn on its colour's body in
// wave 1 as LCI #60 is on the transform bodies). The backs' dark bars and
// box are TONED onto the prints before the first tick (MDFC_BACK_TONES: the
// STX / MSH spell backs; MDFC_LAND_BACK_TONES: the ZNR / MH3 land backs —
// the two sets print the bars 10–30 luma apart on u, b and g, so each
// template has its own table). The land pair is a PipGlyph recipe (no CC
// coloured modal land exists): the colour's modal master with its frame
// BODY (and, on the front, its text box) REPLACED through the pack's own
// `frame.svg` / `textbox.svg` masks by the 2015 coloured land tint
// (`m15/new/l<k>.png`, the m15land masters' own file, downscaled the same
// way) — the pathways (ZNR #258–261, KHM #252) print the stone land body,
// the colour's pinline, the land tint's box and the modal housing and
// strip; the land backs (ZNR #12 / #90 / #134 / #189, MH3 #241) the stone
// body under the colour's dark bars, housing and light box. `c` = the
// pack's grey land modal (`l.png` / `lb.png`) and `m` = the gold land tint
// under the gold modal pieces, both stand-ins with no print. The modal
// back's P/T plates are the transform pack's dark ones (m15dfcback/pt:
// MSH #18 She-Hulk's gold plate reads 117 against ptM's 123); no plates
// of its own.
// ---------------------------------------------------------------------------
const MODAL = "img/frames/modal/regular";
/** The pack's masks (SVG, 1500 × 2100), in CC's draw order: Flipside
 *  (reminder), Pinline, Title, Type (the regular M15 pack's PNG), Rules
 *  (textbox), MDFC Arrow, Frame, Border. */
const MODAL_MASK = {
  reminder: `${MODAL}/reminder.svg`,
  pinline: `${MODAL}/pinline.svg`,
  title: `${MODAL}/title.svg`,
  type: REG_TYPE_MASK,
  rules: `${MODAL}/textbox.svg`,
  frame: `${MODAL}/frame.svg`,
  border: `${MODAL}/border.svg`,
};
/** The spell bodies' colour keys this importer builds: every one but `c`,
 *  which is the SEE-THROUGH colourless frame since TODO 5.11a — PipGlyph's
 *  composite, scripts/build-mdfc-colourless-frames.mjs (the artifact
 *  master stood in before; a colourless ARTIFACT face wears `a`). */
const MDFC_SPELL_KEYS = ["w", "u", "b", "r", "g", "m"];
const MDFC_COLOURLESS_EXCLUDED =
  "built by scripts/build-mdfc-colourless-frames.mjs (TODO 5.11a): the SEE-THROUGH colourless frame — m15/c's field, bars and box with this pack's housing and strip (provenance key mdfccolourless); the artifact master stood in before";
/** A modal master's file for a colour key: the colour's, the artifact
 *  frame for `a` and the `c` stand-in; `b` suffixed for a back. */
const modalFrame = (k, back) => `${MODAL}/${k === "c" ? "a" : k}${back ? "b" : ""}.png`;
/** The 2015 coloured land tint a modal land face takes its body (and, on
 *  the front, its box) from: the m15land masters' own files. */
const modalLandTint = (k) => `${NEW}/l${k}.png`;

/**
 * The modal backs' tone pass (TODO 5.1b, design D1 / §2.3): per colour key,
 * the title bar (with the housing's fill, whose tone is the bar's — CC's
 * Title mask holds both), the type bar and the text box of CC's back
 * masters multiplied through the pack's masks (toneMasked, the transform
 * backs' DFC_BACK_TONE_LUMA_RAMP keeping the white ▲▼ and the bars' light
 * rims). Fitted on the medians of the bars' flat face (x 1000–1150, rows
 * 118–205 / 1200–1290 at HD) and of the box (x 300–1100, rows 1340–1920) of
 * the reference scans resized to 1500 × 2100 (Lanczos), against the same
 * regions of CC's masters (scratchpad dfc-1b/measure.json):
 *   the spell backs (STX's two-colour cards, one colour per face, and
 *   MSH #18's gold back — the only 2015-frame modal backs that are spells):
 *   w  bars 188 → 178 (STX #150 Revel in Silence 176 / 181), box 205 → 217
 *   u  bars 123 → 107 (STX #147 Echoing Equation 107 / 106), box 208 → 204
 *   b  bars  91 →  88 (STX #148 Search for Blex 86 / 90), box 172 → 177
 *   r  bars  91 → 107 (STX #159 Flamethrower Sonata 108 / 106 — CC's red
 *      back is DARKER than the print, as the transform one), box 186 → 200
 *   g  bars  88 →  78 (STX #151 Journey to the Oracle 79 / 76), box 182 → 193
 *   m  bars 147 → 133 (MSH #18 The Sensational She-Hulk 135 / 131), box 201 → 183
 *   a  no print: every artifact modal back is a COLOURED artifact (KHM
 *      #15 Sword of the Realms is white, KHM #112 Tergrid's Lantern black),
 *      so CC's artifact back stands as it is; `c` takes `a`'s;
 *   the land backs (MDFC_LAND_BACK_TONES, the ZNR / MH3 land backs, whose
 *   bars print darker than the spell backs' on u and g and lighter on b):
 *   w  bars 188 → 179 (ZNR #12 Emeria 179 / 179), box 205 → 218
 *   u  bars 123 →  91 (MH3 #241 Soporific Springs 91 / 91), box 208 → 201
 *   b  bars  91 →  99 (ZNR #90 Agadeem 102 / 96), box 172 → 189
 *   r  bars  91 → 100 (ZNR #134 Akoum Teeth 101 / 98), box 186 → 198
 *   g  bars  88 →  69 (ZNR #189 Kazandu Valley 68 / 69), box 182 → 188
 *   m  the spell back's (a stand-in, no gold modal land printed); `c`
 *      (CC's grey land modal, no print) is left as it is.
 * The design's own numbers (`ub` ×0.76, `rb` ×1.15, `ab` ×1.35) read the
 * land backs for u and r and KHM #15 for `a`; the gains here are per
 * template, each on its own references.
 *
 * The STRIP (TODO 5.1d; the 5.1b skeptic's finding, 2026-10-05): the backs'
 * flipside strip — CC's light tab at the text box's bottom left — reads
 * 14–44 luma darker than every mono-colour print's on u, b, r and g (and
 * 38 on the gold back), so the whole tab takes a gain through the pack's
 * Flipside mask (`reminder.svg` covers the tab from the border's inner
 * edge to its chevron's tip, so the ◀ and the outline stay dark: a
 * multiplier keeps dark pixels dark). Fitted on the tab's text-free fill
 * (the median luma of rows 1872–1876 and 1938–1942, x 110–640 at HD, the
 * skeptic's regions) of the reference scans — the same references as the
 * bars, one table per template — against CC's backs (scratchpad
 * dfc-1d/research/strips.json), to the luma the clamped channels give:
 *   the spell backs (m15mdfcback):
 *   u  208.2 → 220.0 (STX #147 Echoing Equation 220)
 *   b  175.2 → 221.0 (STX #148 Search for Blex 223, KHM #112 Tergrid's
 *      Lantern 219 — the skeptic's "b 216" averaged the land back in)
 *   r  212.4 → 230.3 (STX #159 Flamethrower Sonata; a 255 clamp on R)
 *   g  200.6 → 228.9 (STX #151 Journey to the Oracle — read inside the
 *      tab: the builder's 224.4 had a row on the tab's top outline, which
 *      sits 3 px lower on this scan; KHM #181 The Ringhart Crest 233.8)
 *   m  194.6 → 233.0 (KHM #168 The Prismatic Bridge — a five-colour GOLD
 *      modal back, 233 — and STX #149's B|R back 233; MSH's gold backs read
 *      228–245: the skeptic's "no mono-gold print" missed Esika's back; a
 *      255 clamp on R, the tab a shade yellower than the prints' neutral
 *      231/232/233 — a gain moves luma, not hue)
 *   w  238.1 — untouched: within the prints' spread (STX #150 230, KHM #15
 *      249, KHM #21 / STX #155 beside them)
 *   the land backs (m15mdfclandback):
 *   u  208.2 → 230.7 (MH3 #241 Soporific Springs)
 *   b  175.2 → 212.4 (ZNR #90 Agadeem, the Undercrypt; the pathways'
 *      b backs ZNR #259 / #261 read 240 / 229 — the reference row's print)
 *   r  212.4 → 227.8 (ZNR #134 Akoum Teeth 226.3, MH3 #246 Boggart Trawler's
 *      back 229.2)
 *   g  200.6 → 218.1 (ZNR #189 Kazandu Valley)
 *   w  238.1 — untouched (ZNR #12 Emeria 237.3)
 *   m  the spell back's (a stand-in); `a` / `c` untouched (no print).
 * The front strips are within 5–11 of the prints (5.1b) and stay.
 */
export const MDFC_BACK_TONES = Object.freeze({
  w: Object.freeze({ bars: 0.947, box: 1.059 }),
  u: Object.freeze({ bars: 0.866, box: 0.981, strip: 1.056 }),
  b: Object.freeze({ bars: 0.967, box: 1.029, strip: 1.263 }),
  r: Object.freeze({ bars: 1.182, box: 1.075, strip: 1.097 }),
  g: Object.freeze({ bars: 0.886, box: 1.06, strip: 1.141 }),
  m: Object.freeze({ bars: 0.905, box: 0.91, strip: 1.213 }),
  a: Object.freeze({ bars: 1, box: 1 }),
  c: Object.freeze({ bars: 1, box: 1 }),
});
export const MDFC_LAND_BACK_TONES = Object.freeze({
  w: Object.freeze({ bars: 0.95, box: 1.063 }),
  u: Object.freeze({ bars: 0.74, box: 0.966, strip: 1.106 }),
  b: Object.freeze({ bars: 1.088, box: 1.099, strip: 1.211 }),
  r: Object.freeze({ bars: 1.099, box: 1.065, strip: 1.082 }),
  g: Object.freeze({ bars: 0.783, box: 1.033, strip: 1.088 }),
  m: MDFC_BACK_TONES.m,
});

/** One modal back body's tones for a colour key from `table`: the pack's
 *  Title mask (the bar and the housing's fill) and the regular Type mask at
 *  the bars' gain, the pack's Rules mask at the box's, and — since 5.1d —
 *  the pack's Flipside mask (the whole tab) at the strip's (toneMasked, in
 *  that order); none for a key the table doesn't name (the grey land modal
 *  `c`) or whose gains are 1 (the artifact stand-in), no strip tone for a
 *  key with none (w, within the prints' spread). */
export function mdfcBackTones(key, table = MDFC_BACK_TONES) {
  const t = table[key];
  if (!t) return [];
  const tones = [
    { mask: MODAL_MASK.title, gain: t.bars, lumaRamp: [...DFC_BACK_TONE_LUMA_RAMP], region: "title bar + housing" },
    { mask: MODAL_MASK.type, gain: t.bars, lumaRamp: [...DFC_BACK_TONE_LUMA_RAMP], region: "type bar" },
    { mask: MODAL_MASK.rules, gain: t.box, lumaRamp: [...DFC_BACK_TONE_LUMA_RAMP], region: "text box" },
    ...(t.strip !== undefined ? [{ mask: MODAL_MASK.reminder, gain: t.strip, lumaRamp: [...DFC_BACK_TONE_LUMA_RAMP], region: "flipside strip" }] : []),
  ];
  return tones.filter((tone) => tone.gain !== 1);
}

/** How provenance describes a modal back's tone pass. */
function mdfcBackToneTransform(table) {
  const name = table === MDFC_LAND_BACK_TONES ? "MDFC_LAND_BACK_TONES" : "MDFC_BACK_TONES";
  return `then the title bar and the housing's fill (through ${MODAL_MASK.title}), the type bar (through ${MODAL_MASK.type}), the text box (through ${MODAL_MASK.rules}) and — on u, b, r, g and m (TODO 5.1d) — the whole flipside strip (through ${MODAL_MASK.reminder}: the tab, its ◀ and its outline, which a multiplier keeps dark) have their colour multiplied by the key's gain (${name}: bars / box / strip per colour), fading to ×1 between luma ${DFC_BACK_TONE_LUMA_RAMP[0]} and ${DFC_BACK_TONE_LUMA_RAMP[1]} so the white ▲▼ and the light rims keep CC's tone; the frame body, the pinline and the plates untouched`;
}

/** How provenance describes the land pair's recipe. */
const MODAL_LAND_TRANSFORM = (front) =>
  `native 1500x2100 (the modal master's size): CC's modal ${front ? "front" : "back"} copied 1:1, then its frame body${front ? " and its text box" : ""} REPLACED (a premultiplied lerp by the mask's alpha) through the pack's ${MODAL_MASK.frame}${front ? ` and ${MODAL_MASK.rules}` : ""} by the 2015 coloured land tint (m15/new/l<k>.png, 2010x2814 resized to 1500x2100 with Lanczos — the m15land masters' own downscale); corners rounded to the importer radius`;

const MDFC_FRONT_NOTES = [
  "source: CC 'Modal Regular' (packModalRegular.js, groupModal-1.js): the M15 frame with the drop-shaped icon HOUSING at the left of the name bar (a white fill, its ring, the black ▲ — tip x 41, circle to 201, rows 97–236 at HD; the prints' 44 / 198–205 / 98–236, within 3 px), the dark flipside STRIP at the bottom left in the colour's tone (x 64–690 × y 1866–1948 with its ◀; the prints' 64–681..694 × 1861..1866–1948, 6–10 luma lighter than theirs) and the strip's box cut into the text box's paper — all the master's; only the strip's two texts are drawn (the profile's `flipside` slots: the other face's last type word in Beleren Bold from CC's box at 6.8 %W, its cost or mana line in the rules font ending at 43.2 %W)",
  "the name starts at 16.7 %W (prints 247–252 px: ZNR #12, KHM #15, STX #147's back, ZNR #258; CC's pack says 0.1614 = 242) — the profile's title inset (the transform bodies' DFC_ICON_FACE_TITLE_LEFT_PCT), not a pixel of the master (design D5)",
  "colourless: a colourless ARTIFACT face wears the pack's 'Artifact Frame' (a.png, artifactMasterKeys); `c` was that master as a RENDER STAND-IN (design D2) until TODO 5.11a made it the SEE-THROUGH colourless frame, STX #6 Wandering Archaic's (scripts/build-mdfc-colourless-frames.mjs — not this importer, provenance key mdfccolourless)",
  "P/T plate = M15's (m15/pt/<k>.png): the pack draws CC's m15PT<K>.png at M15's bounds",
  "the strip is painted in the MASTER's colour: on a two-colour modal card the prints paint it in the colour of the face it DESCRIBES (STX #147's green front carries a blue strip, the pathways their back's) — an owner question of the 5.1b review, left as the masters paint it (TODO 5.1c); on a pair master the gold m.png's strip (split) or the two colour fronts' strips lerped across the frame ramp (hybrid)",
  "the legendary crown (TODO 5.1d): the m15mdfccrown overlay (our m15crown band cut through CC's modal crown twin's alpha around the housing); the two-colour PAIR masters (5.1d / 5.12): 4.6b's recipe over this pack's files and masks — the split dress m.png whole with the box and the pinline lerped from the two colour fronts (STX #149 Extus W|B, MSH #219 King T'Challa W|U print it), the hybrid dress the two fronts lerped across the frame ramp under CC's grey Land frame's bars (l.png through the Title and Type masks: the housing's fill is the Title mask's) with the split box and pinline (MH3 #252–261's ten hybrid fronts print it; the grey plate pt/c)",
];

const MDFC_BACK_NOTES = [
  "source: CC 'Modal Regular' backs (<k>b.png): the M15 frame with DARK title and type bars (white name and type ink), the housing in the bar's tone with the white ▲▼, a greyed text box (dark rules ink), and the LIGHT flipside strip (its ◀ dark) — the prints' back strip is light with DARK text (CC's pack says white: ours follows the print)",
  "toned onto the prints before the first tick (MDFC_BACK_TONES, design D1): CC's bars read 3–16 luma light on w u b g m and 16 dark on r, its boxes 5–18 off; per-key gains through the pack's Title / Type / Rules masks, the white ▲▼ and the light rims kept by a luma ramp; the body, the pinline and the strip untouched; the artifact back untoned (no colourless modal back was printed)",
  "P/T plates = the transform pack's dark `pt<K>.png` as m15dfcback/pt/<k>.png (MSH #18 She-Hulk's gold plate reads 117 against ptM's 123): the profile draws that set, no plates of its own",
  "a cost prints as on any card (the profile's hideCost is off: KHM / STX / MSH backs carry one); no colour indicator (no modal back prints one)",
  "colourless: a colourless ARTIFACT back would wear the pack's 'Artifact Frame' back (ab.png, artifactMasterKeys; every artifact modal back printed is a coloured artifact — KHM #15 Sword of the Realms white, KHM #112 Tergrid's Lantern black); `c` was that master as a RENDER STAND-IN until TODO 5.11a made it the SEE-THROUGH colourless frame, STX #6's back Explore the Vastlands (scripts/build-mdfc-colourless-frames.mjs, provenance key mdfccolourless)",
  "the strip toned onto the prints (TODO 5.1d, the 5.1b skeptic's finding): CC's light tab reads 12–44 luma darker than the prints' on u b r g and 38 on the gold back — a gain through the pack's Flipside mask (the whole tab: the ◀ and the outline stay dark), the spell backs on STX #147 / #148 + KHM #112 / #159 / #151 and KHM #168's gold back, the land backs on MH3 #241, ZNR #90 / #134 + MH3 #246 / #189; w within the prints' spread, untouched; the KHM scans read 5–13 lighter than STX's on every key (u KHM #40 242 vs STX #147 220, r KHM #123 237 vs STX #159 230, g KHM #181 234 vs STX #151 229, b KHM #112 219 vs STX #148 223): the fitted targets sit on STX, with b on both",
  "the legendary crown (TODO 5.1d): the m15mdfccrown overlay, as on the front; the two-colour PAIR masters (5.1d): the prints split a two-colour modal BACK's rings and box over the gold bars (STX #149's B|R back, MSH #18 / #219 / #23 / #49 / #80's crowned gold-barred pair backs), so the split recipe over this pack's back files: mb.png whole, the box and the pinline lerped from the two colour backs, the gold bars and strip at m's gains and the box at the two colours' box gains lerped across the rules ramp (dfcPairBackTones)",
];

const MDFC_LAND_NOTES = (front) => [
  `a PipGlyph recipe (no CC coloured modal land exists; design frames.md §4.4): the colour's modal ${front ? "front" : "back"} with its frame body${front ? " and text box" : ""} replaced through the pack's own masks by the 2015 coloured land tint (m15/new/l<k>.png — the m15land masters' file, the same Lanczos downscale) — ${front ? "the pathways print the stone land body, the colour's pinline, the land tint's box and the modal housing and strip (ZNR #258–261, KHM #252)" : "the land backs print the stone land body under the colour's dark bars and housing, the modal back's light box (ZNR #12 / #90 / #134 / #189: a neutral light box; MH3 #241 a bluer one) and light strip"}; the housing, its ring, the pinline and the strip are the modal master's pixels`,
  "keys w u b r g from the five land tints, m the gold land tint under the gold modal pieces (a stand-in: no gold modal land was printed), c = CC's grey land modal (l.png / lb.png) as it is (a stand-in: no colourless modal land was printed) — c and m are never offered (no reference)",
  "no cost (hideCost) and no P/T (a land face prints none)",
];

// ---------------------------------------------------------------------------
// The two-colour PAIR masters of the double-faced bodies (TODO 5.1d / 5.12):
// 4.6b's recipe (twoColorRecipe, kind "m15") over each body's OWN pack files
// and masks — the gold frame whole, the text box lerped across the rules
// ramp (45→57 %W) through the pack's Rules mask, the pinline lerped across
// the pinline ramp (40→60) through the pack's Pinline mask; the hybrid dress
// (the modal front only: MH3 #252–261 print it) the two colour fronts lerped
// across the frame ramp (44→57) under CC's grey Land frame's bars. Measured
// on the prints (scratchpad dfc-1d/research/pairs.json, per-row crossings of
// the title ring at HD): the 2023+ printings split at 40→60 (LCI #233
// 41.7 / 49.5 / 57.4; MH3's hybrids 41–43 / 49–52 / 58–60, their frame
// band 46–49 / 50–54 / 55–57), the Innistrad-era ones (MID #218 / #231,
// INR #241) narrower, 45.5 / 51 / 56 — the one 40→60 ramp of 4.6b serves
// every pair master (the FDN / TLA prints' 42 / 50 / 58), within 4 %W of
// Innistrad's. The BACKS print the split dress too (the design's "gold
// backs never split" was wrong: MOM #43's G|W back reads 44,74,47 →
// 133,135,129 across the title ring, MID #218's W|U, MID #246's R|G, EMN
// #191's R|G and STX #149's B|R the same, each with a gold bar), with a
// gold crown? No — the split crown (MID #246's back: a red leg and a green
// leg): so the transform and modal spell backs build the split dress over
// their back files, toned like their mono backs — the gold bars (and the
// modal strip) at m's gains, the lerped box at the two colours' box gains
// lerped across the same ramp (dfcPairBackTones; toneMasked's ramped gain).
// No pair on a land body (a land face has no colour pair in print; the
// pathways and the MH3 land backs are mono) and no hybrid dress on the
// transform front (no hybrid-cost transform front was printed on the 2015
// frame) or on a back (MH3's hybrid fronts have land backs).
// ---------------------------------------------------------------------------

/** A transform pack letter → its file: a colour, "m" (frontM / backM),
 *  "a" (the artifact frame) or "l" (the land frame). */
const transformPairFile = (prefix) => (letter) => transformFrame(prefix, letter);
/** The modal pack's letter → its file (`l` = the pack's grey Land frame). */
const modalPairFile = (back) => (letter) => modalFrame(letter, back);

/** The five bodies that build pair masters: each its pack's files
 *  (`fileOf`) and masks, the dresses, and — on a back — its tone table and
 *  Title mask. */
export const DFC_PAIR_BODIES = Object.freeze({
  m15dfcfront: {
    fileOf: transformPairFile("front"),
    masks: { rules: TRANSFORM_MASK.frontRules, pinline: `${TRANSFORM}/maskPinlineFront.png`, title: TRANSFORM_MASK.frontTitle, type: TRANSFORM_MASK.type },
    dresses: ["split"],
  },
  m15dfcback: {
    fileOf: transformPairFile("new/back"),
    masks: { rules: TRANSFORM_MASK.rules, pinline: `${TRANSFORM}/new/maskPinlineBack.png`, title: TRANSFORM_MASK.newBackTitle, type: TRANSFORM_MASK.type },
    dresses: ["split"],
    back: { tones: DFC_BACK_TONES, titleMask: TRANSFORM_MASK.newBackTitle, typeMask: TRANSFORM_MASK.type, rulesMask: TRANSFORM_MASK.rules },
  },
  m15dfcbackleft: {
    fileOf: transformPairFile("back"),
    masks: { rules: TRANSFORM_MASK.rules, pinline: `${TRANSFORM}/maskPinlineBack.png`, title: TRANSFORM_MASK.backTitle, type: TRANSFORM_MASK.type },
    dresses: ["split"],
    back: { tones: DFC_BACK_TONES, titleMask: TRANSFORM_MASK.backTitle, typeMask: TRANSFORM_MASK.type, rulesMask: TRANSFORM_MASK.rules },
  },
  m15mdfcfront: {
    fileOf: modalPairFile(false),
    masks: { rules: MODAL_MASK.rules, pinline: MODAL_MASK.pinline, title: MODAL_MASK.title, type: MODAL_MASK.type },
    dresses: ["split", "hybrid"],
  },
  m15mdfcback: {
    fileOf: modalPairFile(true),
    masks: { rules: MODAL_MASK.rules, pinline: MODAL_MASK.pinline, title: MODAL_MASK.title, type: MODAL_MASK.type },
    dresses: ["split"],
    back: { tones: MDFC_BACK_TONES, titleMask: MODAL_MASK.title, typeMask: MODAL_MASK.type, rulesMask: MODAL_MASK.rules, stripMask: MODAL_MASK.reminder },
  },
});

/** The layers of one pair master of a double-faced body: 4.6b's "m15"
 *  recipe over the body's pack (pairMasterLayers with its files and masks).
 *  Keys: `<pair>` (split), `<pair>-h` (hybrid, the modal front). */
export function dfcPairLayers(body, pair, dress) {
  const def = DFC_PAIR_BODIES[body];
  if (!def) throw new Error(`dfcPairLayers: ${body} builds no pair masters`);
  if (!def.dresses.includes(dress)) throw new Error(`dfcPairLayers: ${body} builds no ${dress} dress`);
  return pairMasterLayers(pair, dress, "m15", def.fileOf, def.masks);
}

/** A body's pair masters, `{ wu: layers, …, "wu-h": layers, … }`. */
function dfcPairMasters(body) {
  return pairMasters("m15", DFC_PAIR_BODIES[body].dresses, (pair, dress) => dfcPairLayers(body, pair, dress));
}

/** The pair's two colour letters of a pair master key (`wu` or `wu-h`),
 *  or null for any other key. */
export function pairOfMasterKey(key) {
  const pair = key.endsWith("-h") ? key.slice(0, -2) : key;
  return TWO_COLOR_PAIRS.includes(pair) ? pair.split("") : null;
}

/** A pair BACK's tones: the gold bars (and, on the modal back, the strip)
 *  at m's gains — they are backM's own pixels — and the lerped text box at
 *  the two colours' box gains lerped across the rules ramp (the box under
 *  it is lerped across the same ramp), through the body's masks. */
export function dfcPairBackTones(body, pair) {
  const def = DFC_PAIR_BODIES[body]?.back;
  if (!def) throw new Error(`dfcPairBackTones: ${body} is no back body with pair masters`);
  const [a, b] = pairSidesOf(pair);
  const m = def.tones.m;
  const ramp = [...DFC_BACK_TONE_LUMA_RAMP];
  return [
    { mask: def.titleMask, gain: m.bars, lumaRamp: ramp, region: def.stripMask ? "title bar + housing" : "title bar" },
    { mask: def.typeMask, gain: m.bars, lumaRamp: ramp, region: "type bar" },
    { mask: def.rulesMask, gain: { left: def.tones[a].box, right: def.tones[b].box, ramp: [...PAIR_RAMPS.rules] }, lumaRamp: ramp, region: "text box" },
    ...(def.stripMask && m.strip !== undefined ? [{ mask: def.stripMask, gain: m.strip, lumaRamp: ramp, region: "flipside strip" }] : []),
  ].filter((tone) => tone.gain !== 1);
}

function pairSidesOf(pair) {
  if (!TWO_COLOR_PAIRS.includes(pair)) throw new Error(`not a pair in printed order: ${pair}`);
  return pair.split("");
}

/** A back body's tones for ANY key: a pair's (dfcPairBackTones) or the
 *  colour's (`monoTones`). */
function dfcBackTonesFor(body, monoTones) {
  return (key) => {
    const pair = pairOfMasterKey(key);
    return pair ? dfcPairBackTones(body, pair.join("")) : monoTones(key);
  };
}

// ---------------------------------------------------------------------------
// The flipside strip RIDERS of the modal bodies (TODO 5.1c): on a two-colour
// modal card the prints paint the strip in the colour of the face it
// DESCRIBES — STX #147's green front carries a blue strip for Echoing
// Equation, the pathways' fronts their back's colour, KHM #114 Valki's front
// the B/R back's gold — while every master paints it in its OWN colour. So
// each modal template publishes its masters' tabs as PIECES, `<template>/
// strip/<key>.png`: the tab of the key's master (the exact bytes the bucket
// serves — a mono-colour card's rider is its own master's tab, which is why
// the renderers draw a rider only when the other face's key differs) cut
// through CC's Flipside mask (`reminder.svg`, the whole tab from the
// border's inner edge to the chevron's tip, so the ◀ and the outline stay
// dark) — the mask's full-alpha interior, ERODED by one pixel so the cut runs
// inside the tab's 4-px dark outline (a cross-colour rider then meets this
// master's own outline on both sides of the cut: the outermost ring of the
// tab is luma 0 on every master, so the seam is black on black), and then
// SNAPPED to the 2 × 2 pixel blocks of the HD grid (a block is kept whole
// when every pixel of it is inside the eroded interior, else dropped —
// `snapToBlocks`, `stripRiderInterior`): the 750 px bake's 2:1 resample
// reads exactly one block per pixel, so the piece's alpha lands 0 / 255
// there too and a piece drawn over its own master is byte-identical at HD
// AND at 750 (measured through the bake's rasteriser on all 28 own-key
// pieces: 0 px at both; the un-snapped eroded cut was 1–6 px at ≤ 7 levels
// at 750 on the chevron's diagonals, the plain mask's cut 35 px at ≤ 45).
// The snapped cut's edge stays in the outline (its opaque edge pixels luma
// ≤ 12, their clear neighbours ≤ 1 — the fill is never reached: eroding by
// three or more would). The piece's box is x 44–701 × y 1866–1955 at HD
// (the mask's bbox 45–701 × 1866–1955 grown to an even origin and size, so
// the slot maps 1:1 at HD and 2:1 at 750, and the blocks stay aligned).
// Keys: a template's own colour keys, plus `l` on the SPELL bodies — the
// grey land modal's tab (`l.png` / `lb.png`, the land pair's `c` master byte
// for byte) for a two-colour LAND other face (MH3 #252–261's ten hybrid
// fronts print it: 113,99,88, the land grey) and, on a back, for a front in
// the hybrid dress (MH3's land backs: 218,210,206, a warm light grey, never
// gold); the land bodies map `l` to their own `c`. The pieces are cut from
// PUBLISHED masters (this run's own output first, else a local copy at the
// manifest's sha256) after the template loop, like the cut crowns.
// ---------------------------------------------------------------------------

/** The piece's box at HD (even origin and size; the mask's bbox grown). */
export const MDFC_STRIP_BOX = Object.freeze({ x: 44, y: 1866, width: 658, height: 90 });
/** The cut runs this many px inside the mask's full-alpha interior. */
export const MDFC_STRIP_ERODE_PX = 1;
/** The cut is then snapped to blocks this many px square on the HD grid
 *  (2 = the 750 bake's 2:1 resample reads one block per pixel). */
export const MDFC_STRIP_SNAP_PX = 2;
const MDFC_STRIP_SPELL_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "a"]);
const MDFC_STRIP_LAND_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "c"]);
/** A template's strip spec: the mask, the box, the erosion, its own keys and
 *  the extra keys cut from ANOTHER published master (`l` from the land
 *  pair's grey `c`). */
function mdfcStripCut(keys, extra) {
  return Object.freeze({ mask: MODAL_MASK.reminder, box: MDFC_STRIP_BOX, erode: MDFC_STRIP_ERODE_PX, snap: MDFC_STRIP_SNAP_PX, keys, ...(extra ? { extra: Object.freeze(extra) } : {}) });
}
export const MDFC_STRIP_CUTS = Object.freeze({
  m15mdfcfront: mdfcStripCut(MDFC_STRIP_SPELL_KEYS, { l: "m15mdfclandfront/c" }),
  m15mdfcback: mdfcStripCut(MDFC_STRIP_SPELL_KEYS, { l: "m15mdfclandback/c" }),
  m15mdfclandfront: mdfcStripCut(MDFC_STRIP_LAND_KEYS),
  m15mdfclandback: mdfcStripCut(MDFC_STRIP_LAND_KEYS),
});

/** Every key a template's strip spec publishes: its own, then the extras. */
export function stripRiderKeys(spec) {
  return [...spec.keys, ...Object.keys(spec.extra ?? {})];
}
/** The published master a strip piece is cut from (`<template>/<key>`). */
export function stripRiderSourceOf(template, key, spec) {
  if (spec.keys.includes(key)) return `${template}/${key}`;
  const extra = spec.extra?.[key];
  if (!extra) throw new Error(`stripRiderSourceOf: ${template} publishes no strip piece ${key}`);
  return extra;
}
/** How provenance prints one strip piece's recipe. */
export function describeStripRider(template, key, spec, sha) {
  return [
    `${stripRiderSourceOf(template, key, spec)}.png (the published master, sha256 ${sha.slice(0, 12)}) cut at x ${spec.box.x}–${spec.box.x + spec.box.width - 1} × y ${spec.box.y}–${spec.box.y + spec.box.height - 1} through the full-alpha interior of ${spec.mask} eroded by ${spec.erode} px and snapped to ${spec.snap} × ${spec.snap} px blocks of the HD grid (the tab's own colour, alpha 255 inside the cut, 0 outside — never a partial pixel, and none at the 750 bake either)`,
  ];
}

// ---------------------------------------------------------------------------
// The adventure's spell PAGE in the spell's own colour (TODO 4.26, owner
// decision 2026-10-22: pre-cut pieces). The storybook's LEFT page — its name
// bar, type bar, paper, curled edge and the left half of the spine — prints
// in the SPELL's colour and the right page in the creature's: WOE #221
// Callous Sell-Sword // Burn Together is a red page beside a black frame; of
// the plain 2015-frame adventure printings, every one whose spell is another
// colour is a mono spell beside a mono (or colourless) creature (WOE #221–241,
// LCI #231, the WOE / LCI promos; the colourless artifacts HOB #170 / #174 /
// #176 and FIN's Towns #283–293, on the `c` master — CC's artifact frame,
// verified; TDM's Omens, whose page is their own, draw it too, unmeasured). Card Conjurer paints it by drawing the spell's frame
// through the pack's `bookLeft` mask over the creature's; we publish that
// cut as PIECES, `adventure/page/<key>.png`: each key's PUBLISHED master
// (the bytes the bucket serves) cropped to the mask's box, its alpha the
// mask's (bookLeft is native 1500 × 2100: no resample) — the colour the
// master's everywhere, so a piece over its own master is that master. The
// renderers draw it through the `partPage` overlay slot Prepare's page uses
// (lib/cards/template-layout.ts ADVENTURE_PAGE), keyed by the spell's
// colour, only where it differs from the creature's: no new renderer code,
// no mask published, nothing composited at render.
//   • Keys: the five colours and gold `m` (a gold spell's page: WOE #220
//     Beluna prints the gold master's own page). The two-colour PAIR pages
//     CC builds with `bookLeftMulticolor` (the first colour's page ramped
//     into the second's, x ≈ 360 → 560) are NOT built: no adventure prints
//     a two-colour spell page beside a creature of other colours — the
//     two-colour spells (MKM #212, MH3 #196, ELD #212's hybrid, HOB #166)
//     sit on creatures of the same pair, whose master already paints the
//     page — so the slot maps a pair to the gold page (keyMap). No
//     colourless PAGE: no adventure SPELL is colourless (a colourless
//     creature with a coloured spell takes that colour's page).
//   • The box: the mask's alpha reaches x 73–752 × y 1313–1937; the piece is
//     x 72–753 × y 1312–1937 (an even origin and size: whole px at the 750
//     bake), every px of the mask inside it.
// ---------------------------------------------------------------------------

/** The page piece's box at HD (even origin and size; the mask's bbox grown). */
export const ADVENTURE_PAGE_BOX = Object.freeze({ x: 72, y: 1312, width: 682, height: 626 });
/** The keys the page publishes. */
export const ADVENTURE_PAGE_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m"]);
/** The adventure template's page spec (CC_TEMPLATES.adventure.page). */
export const ADVENTURE_PAGE_CUT = Object.freeze({
  mask: `${ADVENTURE}/bookLeft.png`,
  box: ADVENTURE_PAGE_BOX,
  keys: ADVENTURE_PAGE_KEYS,
  /** CC's two-colour page mask — read by no recipe (no print shows a pair
   *  page beside a creature of other colours); kept as provenance. */
  unused: Object.freeze({ bookLeftMulticolor: `${ADVENTURE}/bookLeftMulticolor.png` }),
});

/** How provenance prints one page piece's recipe. */
export function describeAdventurePage(template, key, spec, sha) {
  const { box } = spec;
  return [
    `${template}/${key}.png (the published master, sha256 ${sha.slice(0, 12)}) cut at x ${box.x}–${box.x + box.width - 1} × y ${box.y}–${box.y + box.height - 1} through the alpha of ${spec.mask} (native 1500 × 2100; the master's colour on every px, alpha × the mask's)`,
  ];
}

/**
 * What a cut page piece must be (TODO 4.26): every px of the mask's alpha
 * inside the box (none of the page cut off), the piece's alpha the mask's
 * times the master's, and its colour the master's wherever it shows.
 * `master` and `mask` are raw 8-bit RGBA at width × height; returns the
 * counts and the failures.
 */
export function adventurePageFindings(piece, master, mask, width, height, box) {
  let opaque = 0;
  let partial = 0;
  let alphaOff = 0;
  let colourOff = 0;
  let maskOutsideBox = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = (y * width + x) * 4;
      const inBox = x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
      if (!inBox) {
        if (mask[p + 3] > 0) maskOutsideBox += 1;
        continue;
      }
      const o = ((y - box.y) * box.width + (x - box.x)) * 4;
      const want = Math.round((master[p + 3] * mask[p + 3]) / 255);
      if (piece[o + 3] !== want) alphaOff += 1;
      if (piece[o + 3] === 255) opaque += 1;
      else if (piece[o + 3] > 0) partial += 1;
      if (piece[o + 3] > 0 && (piece[o] !== master[p] || piece[o + 1] !== master[p + 1] || piece[o + 2] !== master[p + 2])) colourOff += 1;
    }
  }
  const failures = [];
  if (maskOutsideBox > 0) failures.push(`${maskOutsideBox} px of the mask fall outside the box`);
  if (alphaOff > 0) failures.push(`${alphaOff} px whose alpha is not the mask's × the master's`);
  if (colourOff > 0) failures.push(`${colourOff} px whose colour is not the master's`);
  if (opaque === 0) failures.push("the piece is empty");
  return { opaque, partial, alphaOff, colourOff, maskOutsideBox, failures };
}

// ---------------------------------------------------------------------------
// The adventure's LEFT page's PAPER toned onto print (TODO 4.26a, owner
// 2026-10-28: a correction, with Nyx's lower half in one bump). Card
// Conjurer's 'Adventure' masters paint the storybook's left page — the
// spell's page — 30–54 levels a channel darker than every print, on every
// colour (a one-colour adventure too: ELD #115). The house tone rule (the
// ring's, #607): the raw median of the Scryfall PNGs (745 × 1040, read at
// 1500 × 2100) against the master's, over the same clean interior — the
// paper x 120–699 × y 1540–1899, its ink (luma 30 under the region's
// median, grown 3 px) left out of both — and a region off by ≥ 9 levels on
// a channel is toned. Measured 2026-10-28 on the plain 2015-frame printings
// whose spell is the creature's colour (ELD, WOE, HOB; MH3 / MKM / WOE's
// gold), median [min – max] of the printings:
//   w 12 prints  221,214,216 [213,209,202 – 224,218,219]   master 179,176,170  (42 / 38 / 46 off)
//   u 16 prints  176,194,207 [166,193,207 – 191,203,224]   master 129,160,179  (47 / 34 / 28)
//   b 10 prints  175,173,169 [168,168,166 – 194,190,194]   master 143,140,139  (32 / 33 / 30)
//   r 11 prints  203,179,164 [203,177,154 – 210,191,187]   master 172,140,126  (31 / 39 / 38)
//   g 14 prints  192,198,201 [178,184,175 – 198,202,206]   master 146,153,148  (46 / 45 / 53)
//   m  3 prints  196,192,186 [178,190,164 – 204,194,195]   master 164,157,135  (32 / 35 / 51)
// (the paper's lowest rows, y 1800–1904, read the same within 3 levels).
// Every key is toned; `a` — the colourless creatures' artifact frame — has
// no print of its left page (no adventure spell is colourless) and stays as
// drawn. Through toneSourceRegions as the FILE loads (the CC_SOURCE_TONES
// pattern: per-channel gain at the paper's tone, fading to the neutral gain
// toward white, so the paper's mottling keeps its shading), so the masters
// AND the page pieces cut from them (adventure/page/<key>) carry the same
// pixels. The region is the pack's `bookLeft` mask MINUS the page's two
// bars: inside it, only columns 97–748 (the paper between the curled page
// edge's outline and the spine's — the curled edge and the spine are
// another drawing, not paper, and print colours them otherwise) and, per
// column, only the rows BELOW the type bar's bottom outline (its last
// pixel of luma < 90 in rows 1470–1539, read off the file: row 1505–1506
// across the page, curving down to 1528 at the bars' rounded end). The bars
// — rows 1312–1506 and the round end — are untouched, so Prepare's page
// bars, read from these masters' bars (scripts/lib/prepare-2026.mjs
// barSources), are byte for byte what they were.
// ---------------------------------------------------------------------------

/** The left page's paper, master → print (see above), per colour key. */
export const ADVENTURE_PAPER_TONES = Object.freeze({
  w: Object.freeze({ from: [179, 176, 170], to: [221, 214, 216] }),
  u: Object.freeze({ from: [129, 160, 179], to: [176, 194, 207] }),
  b: Object.freeze({ from: [143, 140, 139], to: [175, 173, 169] }),
  r: Object.freeze({ from: [172, 140, 126], to: [203, 179, 164] }),
  g: Object.freeze({ from: [146, 153, 148], to: [192, 198, 201] }),
  m: Object.freeze({ from: [164, 157, 135], to: [196, 192, 186] }),
});
/** The paper inside bookLeft: the columns between the two outlines, the
 *  rows below the type bar's bottom outline (found per column in `rows`,
 *  the last pixel darker than luma `dark`). */
export const ADVENTURE_PAPER_REGION = Object.freeze({ cols: Object.freeze([97, 748]), rows: Object.freeze([1470, 1540]), dark: 90 });

/**
 * The pixels BELOW an outline, column by column (TODO 4.26a): for each
 * column in `cols` (inclusive), the last row in [rows[0], rows[1]) whose
 * Rec. 601 luma is under `dark` is the outline's bottom; every row below
 * it is 255, every row at or above it 0, and every column outside `cols`
 * 0. A column with no dark pixel in the window is refused (the outline the
 * recipe was read off is not there). Pure; `data` raw RGBA.
 */
export function belowOutlinePlane(data, width, height, { cols, rows, dark }) {
  if (data.length !== width * height * 4) throw new Error(`belowOutlinePlane: the image is not ${width}x${height} RGBA`);
  const plane = new Uint8Array(width * height);
  const missing = [];
  for (let x = cols[0]; x <= cols[1]; x += 1) {
    let bottom = -1;
    for (let y = rows[0]; y < rows[1]; y += 1) {
      const o = (y * width + x) * 4;
      if (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2] < dark) bottom = y;
    }
    if (bottom < 0) {
      missing.push(x);
      continue;
    }
    for (let y = bottom + 1; y < height; y += 1) plane[y * width + x] = 255;
  }
  if (missing.length) throw new Error(`belowOutlinePlane: no outline darker than ${dark} in rows ${rows[0]}–${rows[1] - 1} at ${missing.length} columns (first ${missing[0]})`);
  return plane;
}
/**
 * The HYBRID two-colour adventure's grey left page (TODO 4.6f; see
 * ADVENTURE_PAIR_LAYERS below): the pack's 'Land Frame' (l.png) through
 * bookLeft — the grey bars and paper ELD #212 Oakhame Ranger // Bring Back
 * and HOB #166 Thranduil, Sindarin Liege // Silvan Rally print — its paper
 * toned onto those two prints by 4.26a's house rule (the same region, the
 * same reading): print 210,206,205 (HOB #166) and 221,213,218 (ELD #212),
 * their median (of two: the mean) against the file's 177,174,173. Read by
 * the hybrid pair masters alone — no one-colour master draws l.png.
 */
export const ADVENTURE_HYBRID_PAPER_TONE = Object.freeze({ from: Object.freeze([177, 174, 173]), to: Object.freeze([216, 210, 212]) });

/** One adventure pack file's left-page paper tone (sourceTonesOf's shape). */
const adventurePaperTone = (key, tone, table) => [
  `${ADVENTURE}/${key}.png`,
  Object.freeze({
    masks: Object.freeze({ paper: `${ADVENTURE}/bookLeft.png` }),
    clip: Object.freeze({ paper: Object.freeze({ belowOutline: ADVENTURE_PAPER_REGION }) }),
    tones: Object.freeze({ paper: tone }),
    table,
  }),
];

/** The adventure masters' files toned (sourceTonesOf reads it): each
 *  colour's (ADVENTURE_PAPER_TONES) and the hybrid pairs' grey page
 *  (ADVENTURE_HYBRID_PAPER_TONE). */
export const ADVENTURE_SOURCE_TONES = Object.freeze(
  Object.fromEntries([
    ...Object.entries(ADVENTURE_PAPER_TONES).map(([key, tone]) => adventurePaperTone(key, tone, `ADVENTURE_PAPER_TONES.${key}`)),
    adventurePaperTone("l", ADVENTURE_HYBRID_PAPER_TONE, "ADVENTURE_HYBRID_PAPER_TONE"),
  ]),
);

// ---------------------------------------------------------------------------
// The adventure's two-colour pair masters (TODO 4.6f; owner 2026-11-22):
// `adventure/<pair>` (gold-split) and `adventure/<pair>-h` (hybrid). Card
// Conjurer has no two-colour adventure recipe (creator-23.js's
// cardFrameProperties knows none of the pack's masks), so this is 4.6b's
// recipe (twoColorRecipe) carried onto the pack's OWN masks — its Pinline
// (pinline.svg), the regular M15 Title / Type masks it lists, and the two
// pages of its storybook (bookLeft.png, bookRight.png) — over the same
// pack files as the seven one-colour masters, loaded the same way (the
// left page's paper toned, ADVENTURE_SOURCE_TONES).
//
// What print does (Scryfall 2026-11-22: `layout:adventure frame:2015 c=2`,
// the black-bordered plain printings — MKM #212 Kellan, Inquisitive Prodigy
// G|U and MH3 #196 Ondu Knotmaster W|B gold; ELD #212 Oakhame Ranger G|W
// and HOB #166 Thranduil, Sindarin Liege G|U hybrid; read at 1500 × 2100,
// each column's median de-shaded against our two one-colour masters):
//   • gold-split — the gold frame and gold bars (m.png), the pinline split
//     across 4.6b's 40→60 %W (the art ring, the type-bar ring and the
//     book's foot), and EACH PAGE split about its own centre, not the
//     card's: the left page's bars and paper cross from the first colour to
//     the second around x 400–450 (MKM #212's name bar 50 % at ~430, type
//     bar ~400; MH3 #196's ~390 and ~450, its paper ~420 — the page runs x
//     73–752, centre 412), the right page's paper around x 1090–1130 (MKM
//     ~1105, MH3 ~1120 — the page runs 752–1410). Both pages ramp over
//     about 240 px: ADVENTURE_PAIR_PAGE_RAMPS, 300 → 540 and 990 → 1230;
//   • hybrid — the two colours' frames across the hybrid frame ramp (44→57
//     %W), CC's grey 'Land Frame' bars (l.png through Title and Type), the
//     LEFT page grey — the spell's page in the hybrid's own grey, bars and
//     paper (ELD #212, HOB #166: the creature's and the spell's cost are
//     both hybrid) — the right page split as the gold-split's (HOB #166
//     ~1110) and the pinline split; the grey plate pt/c (plateKeyFor).
// The crown is the adventure's own band (adventurecrown/<pair>, built by
// scripts/build-adventure-crown.mjs). Verification: a pair rides the
// template's `m` tick (4.6b's V-A).
// ---------------------------------------------------------------------------

/** The pages' own splits, [from, to] in % of the card's width (see above):
 *  the left page x 300 → 540 (10 / 50 / 90 % at 324 / 420 / 516), the
 *  right page x 990 → 1230 (1014 / 1110 / 1206). */
export const ADVENTURE_PAIR_PAGE_RAMPS = Object.freeze({
  left: Object.freeze([20, 36]),
  right: Object.freeze([66, 82]),
});

/** The pack's masks the pair masters draw through (packAdventure.js). */
export const ADVENTURE_MASK = Object.freeze({
  title: `${REG}/m15MaskTitle.png`,
  type: `${REG}/m15MaskType.png`,
  pageLeft: `${ADVENTURE}/bookLeft.png`,
  pageRight: `${ADVENTURE}/bookRight.png`,
  pinline: `${ADVENTURE}/pinline.svg`,
});

/** The layers of one adventure pair master (see above): `dress` "split"
 *  (the gold-split `<pair>`) or "hybrid" (`<pair>-h`). */
export function adventurePairLayers(pair, dress) {
  const [a, b] = pairSides(pair);
  const file = (k) => `${ADVENTURE}/${k}.png`;
  const split = (mask, ramp) => ({ src: file(a), right: file(b), ramp: [...ramp], ...(mask ? { mask } : {}) });
  const rightPageAndPinline = [split(ADVENTURE_MASK.pageRight, ADVENTURE_PAIR_PAGE_RAMPS.right), split(ADVENTURE_MASK.pinline, PAIR_RAMPS.pinline)];
  if (dress === "hybrid") {
    return [
      split(undefined, PAIR_RAMPS.frame),
      layer(file("l"), ADVENTURE_MASK.title),
      layer(file("l"), ADVENTURE_MASK.type),
      layer(file("l"), ADVENTURE_MASK.pageLeft),
      ...rightPageAndPinline,
    ];
  }
  if (dress !== "split") throw new Error(`adventurePairLayers: no ${dress} dress`);
  return [layer(file("m")), split(ADVENTURE_MASK.pageLeft, ADVENTURE_PAIR_PAGE_RAMPS.left), ...rightPageAndPinline];
}

const ADVENTURE_PAIR_NOTE =
  "two-colour pair masters (TODO 4.6f, owner 2026-11-22): Card Conjurer has no two-colour adventure recipe, so 4.6b's (twoColorRecipe) carried onto the pack's own masks (adventurePairLayers) — gold-split <pair> = m.png whole with each storybook PAGE split about its own centre (bookLeft 300→540 px, bookRight 990→1230 px: ADVENTURE_PAIR_PAGE_RAMPS, measured on MKM #212 / MH3 #196 / HOB #166) and the pinline (pinline.svg) across 40→60 %W; hybrid <pair>-h = the two colours' frames across the frame ramp (44→57 %W) under the pack's grey 'Land Frame' bars (l.png through the regular M15 Title and Type masks) and grey LEFT page (l.png through bookLeft, its paper toned onto ELD #212 / HOB #166: ADVENTURE_HYBRID_PAPER_TONE), the right page and the pinline split as the gold-split's (the grey plate pt/c)";

// ---------------------------------------------------------------------------
// The Nyx Constellation frame's masters (template `nyx`, TODO 4.17f; owner
// 2026-10-28, with 4.26a in one bump). Until now MSE's Theros constellation
// masters, in git (public/frames/nyx), built by build-variation-frames.mjs;
// registered per card against the same card's regular THB printing
// (docs/FRAMES.md "The constellation frame on its prints"), their type bar
// sat 5.2 px (top) / 3.7 px (bottom) and the text box's bottom 6.0 px LOW
// against THB #258–268 (median of 11). Card Conjurer's 'Nyx Showcase'
// (packM15NyxShowcase.js, img/frames/m15/nyxShowcase/<k>.png, 1500 × 2100)
// is the same drawing — the title bar and its starfield the same, the same
// flat rim colours, the same 50 % black bar and box — on the regular M15
// pack's geometry. Registered against the MSE masters (row profiles,
// median over the text-free columns, every key): the type bar's top
// −5.0 px, its bottom −5.4, the box's bottom −8.1 — print's −5.2 / −3.7 /
// −6.0 to within 2.1 px (−0.2 / +1.8 / +2.1, Round 59's reading) — and the
// title bar −1.2, the side rims −0.7 / −0.2 (under the scans' 1.3 px
// registration: they were on print and stay there). So the masters are the
// pack's, whole (no re-cut: nothing is left to move onto print), with the
// two passes the MSE masters had, as recipe steps on the native master
// (nyxShowcasePass): v37's darkness (the bar's black α 150, the box's α
// 171; scripts/lib/nyx-tone.mjs on the pack's rows) and v55's rim on the M15
// family's tones (scripts/lib/nyx-frame.mjs — the pack's flat rims are
// MSE's colours, so the same `from`s). Colourless: the pack has no
// colourless frame but its 'Artifact Frame' (a.png: a silver rim over a
// blue-grey starfield), where MSE's `c` was bronze; its rim is toned onto
// MSE's bronze (NYX_RIM_TONES.c), the tone the constellation crown's `a`
// band was tinted to (Round 59), so crown and rim stay one metal. No print
// is colourless. The P/T plate stays M15's (the pack draws Card Conjurer's
// nickname plates at M15's bounds; the profile's plate is m15/pt).
// ---------------------------------------------------------------------------
const NYX_SHOWCASE = "img/frames/m15/nyxShowcase";
/** The Nyx Constellation's own pass over a native master (TODO 4.17f):
 *  v37's bar / box darkness on the pack's rows, then v55's rim tone. */
function nyxShowcasePass(data, width, height, key) {
  const dark = toneNyxMaster(data, width, height, { barRows: NYX_CC_TYPE_BAR_ROWS, boxRows: NYX_CC_TEXT_BOX_ROWS });
  const tone = NYX_RIM_TONES[key];
  const rim = tone ? toneNyxRim(data, width, height, tone) : null;
  return `bar ${dark.bar} px / box ${dark.box} px darkened; ${rim ? `rim ${rim.flat} px of ${tone.from.join(",")} → ${tone.to.join(",")} (${rim.changed} px changed)` : "rim as drawn"}`;
}
const NYX_SHOWCASE_PASS_NOTES = [
  `v37's darkness (TODO 4.17e, scripts/lib/nyx-tone.mjs): the pack's 50 % black re-toned to α ${NYX_TYPE_BAR_ALPHA} in the type bar (rows ${NYX_CC_TYPE_BAR_ROWS[0]}–${NYX_CC_TYPE_BAR_ROWS[1] - 1}) and α ${NYX_TEXT_BOX_ALPHA} in the text box (rows ${NYX_CC_TEXT_BOX_ROWS[0]}–${NYX_CC_TEXT_BOX_ROWS[1] - 1}), the frame's edge over it keeping its colour and coverage`,
  `v55's rim (owner Rounds 59 / 61, scripts/lib/nyx-frame.mjs NYX_RIM_TONES): the flat rim and its edges onto the M15 family's tones — ${Object.entries(NYX_RIM_TONES)
    .map(([k, t]) => `${k} ${t.from.join(",")} → ${t.to.join(",")}`)
    .join("; ")}; u as drawn (the family's own)`,
];
const NYX_SHOWCASE_NOTES = [
  "source: CC 'Nyx Showcase' (packM15NyxShowcase.js): the Theros constellation showcase (THB #258–268) on the regular M15 pack's geometry — replaces the MSE masters in git (public/frames/nyx, scripts/build-variation-frames.mjs), whose type bar sat 5.2 / 3.7 px and box bottom 6.0 px low against print (TODO 4.17f); registered against them: title bar −1.2, side rims −0.7 / −0.2, type bar −5.0 / −5.4, box bottom −8.1 px",
  "colourless = the pack's 'Artifact Frame' (a.png; the pack draws no colourless frame), its rim toned onto MSE's bronze 172,148,132 — the tone the constellation crown's a band carries (Round 59); no print is colourless",
  "P/T plate = M15's (m15/pt/<k>.png): the pack draws CC's nickname plates at M15's bounds, so the NYX profile keeps M15's plate and box",
  "the crown band is not built here: nyxcrown/<key> (scripts/build-nyx-crown.mjs) fades its arms into this rim over rows 372–408",
];

const MDFC_STRIP_NOTE =
  "the flipside strip RIDERS (TODO 5.1c, strip/<key>.png): this template's masters' tabs cut through CC's Flipside mask (reminder.svg, the whole tab — the ◀ and the outline stay dark), eroded 1 px so the cut runs inside the tab's dark outline and snapped to the HD grid's 2 × 2 px blocks so the 750 bake's 2:1 resample reads whole blocks (a piece over its own master is byte-identical at HD and at 750); drawn by both renderers over the strip the master paints, keyed by the OTHER face's colour (the prints paint the strip in the colour of the face it describes: STX #147, the pathways, KHM #114), only when that key differs from the master's own; `l` = the grey land modal's tab (the land pair's c master) for a two-colour land other face (MH3 #252–261's hybrid fronts) and, on a back, a front in the hybrid dress";

const DFC_PAIR_NOTE =
  "two-colour pair masters (TODO 5.1d / 5.12): 4.6b's recipe over this body's own Card Conjurer pack files and masks — the gold frame whole, the text box lerped across the UNTILTED rules ramp (45→57 %W) through the pack's Rules mask, the pinline across the pinline ramp (40→60) through the pack's Pinline mask, by a premultiplied lerp (scripts/lib/pair-ramp.mjs), first canonical colour on the left (WU WB UB UR BR BG RG RW GW GU); measured on the prints' title rings (per-row crossings at HD): LCI #233 41.7 / 49.5 / 57.4, MH3 #252 42.2 / 51.9 / 59.7, the Innistrad printings (MID #218 / #231, INR #241) 45.5 / 51 / 56 — the 40→60 ramp of the FDN / TLA prints serves every DFC face";

/**
 * template → { colors: colour → layers, finish?, plates?, symbols?, shield?,
 * plateTone?, ptCut?, pieces?, maskInputs?, recut?, recutUp?, bridge?, tones?, excluded?,
 * orientation?, transform?, shift?, halfMasks?, paintedShield?, pack?,
 * transforms?, notes }.
 * `finish` composites PipGlyph layers over each flattened composite, before
 * any re-cut (compositeFinish; the full-art tokens' type pill darkened and
 * solid, the artifact name pill's slate made solid, owner decisions
 * 2026-09-29); an entry with `colors` applies to those colour keys only
 * (finishFor).
 * `plates` are written at native size to <template>/pt/<colour>.png;
 * `symbols` (a basic land's mana-symbol disc, TODO 3.24) the same way to
 * <template>/symbol/<colour>.png, for the colours listed only.
 * `shield` cuts part of each built master out through a mask (its alpha)
 * into <template>/loyalty/<colour>.png, cropped to `box`.
 * `ptCut` (4.21a's flip) draws a pack's two-plate P/T image at `bounds` on
 * the card and cuts it through each named mask into its `boxes` entry:
 * <template>/pt/<colour>-<name>.png, one plate per creature half.
 * `recut` moves a band of each composite down before the downscale
 * (recutBand; the textless tokens, TOKEN_TEXTLESS_RECUT; the text-box
 * tokens, TOKEN_REGULAR_RECUT); `recutUp` moves a block UP in two pieces
 * (recutBlockUp; the flip masters' lower half, FLIP_LOWER_RECUT).
 * `bridge` closes the frame over the top of a clear ray (bridgeRayTip; the
 * emblem's spark, EMBLEM_RAY_BRIDGE), after any re-cut.
 * `tones` multiply regions of each composite by print-fitted gains, in
 * order, before the downscale (applyTone: toneSilver for the emblem's
 * silver, EMBLEM_SILVER_TONE; toneRegion for an outlined region — its name
 * pill, type pill and text box, EMBLEM_NAME_PILL_TONE, EMBLEM_TYPE_PILL_TONE,
 * EMBLEM_TEXT_BOX_TONE).
 * `orientation: "landscape"` (4.21b's split and battle) writes 2100×1500
 * masters (outputSizeOf), by its `transform`: "rotate-cw" turns the
 * composite a quarter turn clockwise without resampling (rotateCwRgba8; the
 * pack draws the card portrait), "downscale" resizes the pack's landscape
 * canvas once. `shift` then moves whole blocks of the 2100×1500 master
 * through the flat zones between them, onto the prints (shiftBlocksRgba8:
 * SPLIT_HALF_RECUT, BATTLE_BLOCK_RECUT) — before the corner is cut.
 * `halfMasks` (split) names the pack's two half masks for the
 * half each covers after the turn and the seam between them: importer
 * inputs the importer checks and records, never published. `paintedShield`
 * (battle) names the pack's Defense mask and the box of the shield the
 * master paints: checked and recorded, never published (BATTLE_SHIELD).
 * `printRecut` (battle, TODO 4.21d) re-cuts what no block move reaches,
 * after the shift and before the corner: the bars' right ends stretched,
 * the shield set right through its mask, the icon's rings redrawn
 * (recutBattleOntoPrints: BATTLE_RIGHT_RECUT, BATTLE_ICON_RECUT).
 * `pieces` (4.21c's saga: its chapter badge and row divider) are a pack's
 * own bitmaps written at native size to <template>/<name>.png; `maskInputs`
 * are pack masks RECORDED for a later recipe (the two-colour saga's pair
 * masters, TODO 4.6f) — fetched into the cache, listed in provenance, never
 * written to the build folder.
 * `excluded` colours are NOT built: the template keeps its current master
 * for them. `pack` / `transforms` name the CC pack and what was done to its
 * pixels (recorded in provenance). `notes` records every substitution, so
 * provenance says why a colour is not a 1:1 Card Conjurer file.
 */
// ---------------------------------------------------------------------------
// TODO 4.10a (layout v46): the 1997 frame — `retro`, `retroland` — on the
// ORIGINAL cards of 1996–2003 (owner 2026-10-07, round 38). Seven keys are
// Card Conjurer's "Seventh Edition" drawing (packSeventh.js: sharp 2 px
// lines, one geometry for every colour), which as drawn carries the 2021+
// REPRINTS' colours (white frame 215 luma against the originals' 157) on a
// frame 5 px off centre with a text box 8–9 px short — so each master is
// RE-CUT edge by edge onto the prints (a piecewise-linear map per axis; the
// text box's anchors are per colour, the prints' boxes differ) and TONED
// region by region onto the prints' medians (mean and contrast in the frame
// body and the text box, a per-channel gain per bevel side): the steps are
// scripts/lib/print-cut.mjs, the numbers scripts/lib/seventh-1997.mjs.
// GOLD keeps today's MSE artwork (Card Conjurer's gold failed the eye: less
// detail than MSE's, twice the prints' contrast, violet bevels), cut edge by
// edge with the same map so its window and frame box are the other seven's;
// it is not toned (MSE's gold is the prints' colour, ΔE 2.6).
// ---------------------------------------------------------------------------
const SEVENTH = "img/frames/seventh/regular";
/** A source that is a file of THIS repo, not of Card Conjurer's: the MSE
 *  gold master the 1997 gold frame is cut from (the importer reads it from
 *  the checkout; it is MSE-derived, so it may live in git). */
export const REPO_SOURCE_PREFIX = "repo:";
export const RETRO_GOLD_MSE = `${REPO_SOURCE_PREFIX}scripts/frame-inputs/retro-m-mse.png`;
/** How far into the MSE gold's art ring the white window's fade reaches
 *  (grey 85 → 112 → 153 → 208 → 236 on the last five px; the ring's own
 *  inner shadow is 30–45): cleared by clearWindowHalo. */
export const RETRO_GOLD_WINDOW_HALO_PX = 6;
/** The pack's Pinline mask: a land's coloured rings (NOT the bevels). */
const SEVENTH_RINGS_MASK = `${SEVENTH}/pinline.svg`;

/** Which Seventh recipe (a key of SEVENTH_TONES / SEVENTH_TEXT_BOX) builds
 *  a template's colour key; null = the MSE gold. */
export const SEVENTH_RECIPE_OF = Object.freeze({
  retro: Object.freeze({ w: "w", u: "u", b: "b", r: "r", g: "g", c: "a", m: null }),
  retroland: Object.freeze({ w: "wl", u: "ul", b: "bl", r: "rl", g: "gl", c: "l", m: "ml" }),
});

/** A 1997 master's print recipe (the importer's `printRecipe`): the re-cut,
 *  and — but for the MSE gold — the region tones, whether the text box is
 *  cut by colour and the mask of a land's rings. */
export function seventhPrintRecipe(template, key, { cutOf = key } = {}) {
  const recipe = SEVENTH_RECIPE_OF[template]?.[key];
  if (recipe === undefined) throw new Error(`seventhPrintRecipe: ${template}/${key} is no 1997 master`);
  // A two-colour land's side (TODO 4.6h): the key's own drawing and tones on
  // ANOTHER key's cut — the plain land's, whose box the dual lands print.
  const cutRecipe = SEVENTH_RECIPE_OF[template]?.[cutOf];
  if (cutOf !== key && (cutRecipe === undefined || cutRecipe === null || recipe === null)) {
    throw new Error(`seventhPrintRecipe: ${template}/${key} can't take the cut of ${cutOf}`);
  }
  // The MSE master's corners are already cut: flattened onto black first.
  // …and its art window was cut out of a white rectangle on a 375 px JPEG:
  // the grey → white fade that leaves on the ring's last px is cleared.
  if (recipe === null) return { cut: retroGoldCut(), squareCorners: true, windowHalo: RETRO_GOLD_WINDOW_HALO_PX };
  return {
    cut: seventhCut(cutOf === key ? recipe : cutRecipe),
    tones: SEVENTH_TONES[recipe],
    byColour: SEVENTH_BOX_BY_COLOUR.includes(recipe),
    ...(template === "retroland" ? { rings: SEVENTH_RINGS_MASK } : {}),
  };
}

// ---------------------------------------------------------------------------
// TODO 4.10e: the 1997 frame's 2021+ REPRINT look — `retroreprint`,
// `retrolandreprint` (owner 2026-12-05) — the same Seventh drawing re-cut
// onto the 2024 reprints (Ravnica Remastered, MH3, Innistrad Remastered),
// its colours AS DRAWN but for blue, black and gold, which are toned onto
// the prints with 4.10a's recipe A. The numbers: scripts/lib/seventh-
// reprint.mjs. Every key is Card Conjurer's (gold too: on the reprints the
// pack's gold drawing is the printed one).
// ---------------------------------------------------------------------------
/** Which Seventh file (and box) builds a reprint template's colour key. */
export const REPRINT_RECIPE_OF = Object.freeze({
  retroreprint: Object.freeze({ w: "w", u: "u", b: "b", r: "r", g: "g", m: "m", a: "a", c: "c" }),
  // The land frame's `m` is the plain land, as `c` (owner 2026-12-05): the
  // reprints' three-colour lands print its orange box (BRC #173 / #179).
  retrolandreprint: Object.freeze({ w: "wl", u: "ul", b: "bl", r: "rl", g: "gl", c: "l", m: "l" }),
});

/** A reprint master's print recipe: the re-cut onto the 2024 prints, and the
 *  region tones where the key is toned (black's box cut by colour, as the
 *  originals' black). `cutOf` (a two-colour land's side, 4.6h): the key's
 *  own drawing on ANOTHER key's cut — the plain land's. */
export function reprintPrintRecipe(template, key, { cutOf = key } = {}) {
  const recipe = REPRINT_RECIPE_OF[template]?.[key];
  if (recipe === undefined) throw new Error(`reprintPrintRecipe: ${template}/${key} is no reprint master`);
  const cutRecipe = REPRINT_RECIPE_OF[template]?.[cutOf];
  if (cutRecipe === undefined) throw new Error(`reprintPrintRecipe: ${template}/${key} can't take the cut of ${cutOf}`);
  const tones = REPRINT_TONES[recipe];
  return {
    cut: reprintCut(cutRecipe),
    ...(tones ? { tones, byColour: SEVENTH_BOX_BY_COLOUR.includes(recipe) } : {}),
    // A land's regions are read, never toned: its two-colour pairs blend the
    // box through them (4.6h), the rings their own region as on retroland.
    ...(template === "retrolandreprint" ? { regionsOnly: true, rings: SEVENTH_RINGS_MASK } : {}),
  };
}

/** A print recipe AS DRAWN — a pair's `untoned` side (TODO 4.10e): its cut
 *  and what it reads (`regionsOnly`, `rings`), never its region tones. */
export function untonedRecipe(recipe) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { tones, byColour, ...asDrawn } = recipe;
  return asDrawn;
}

const REPRINT_TRANSFORM =
  "native 1500x2100 (c.png 2010x2814, worked at 1500x2100); re-cut onto the 2024 reprints edge by edge (printRecipe.cut: one piecewise-linear map per axis through [source px, print px] anchors — outer frame, art window, text box, the columns centred on the originals' 749.7 px; Catmull-Rom, premultiplied, one resample); blue, black and gold then toned region by region (printRecipe.tones: (in − from) + to in the frame body and the text box — the drawing's texture kept — and × to ÷ from per bevel and trim side, black's near-black sides by an offset); corners rounded to the importer radius";
const REPRINT_NOTES = [
  "the 2021+ REPRINTS on the 1997 frame (owner 2026-12-05, TODO 4.10e), defined by the newest family — Ravnica Remastered, Modern Horizons 3 and its timeshifts, Innistrad Remastered, Commander Masters' basics: one identical design. The pack's drawing is theirs; as drawn it is their colour on w r g, the artifact, the colourless and the plain land (frame body / box ΔE ≤ 6.5 / 7.6), and blue, black, gold and the basic lands' boxes are toned onto them; every constant read off the per-pixel median of each key's prints once (scripts/lib/seventh-reprint.mjs) — no scan is read by the build",
  "the originals (Mirage 1996 → Scourge 2003) are `retro` / `retroland`; Time Spiral's timeshifted 2006 redrawing is neither (it imports nearest)",
];

/** How provenance records a print recipe. */
export function describePrintRecipe(recipe) {
  const range = (anchors) => {
    const { min, max } = stretchRange(anchors);
    return `${min.toFixed(3)}–${max.toFixed(3)}`;
  };
  return {
    cut: {
      ...recipe.cut,
      localStretch: { y: range(recipe.cut.y), xUpper: range(recipe.cut.xUpper), xLower: range(recipe.cut.xLower) },
    },
    ...(recipe.tones ? { tones: describeRegionTones(recipe.tones) } : {}),
    ...(recipe.regionsOnly ? { regions: "read from the drawing's own lines for the two-colour pairs (4.6h); not toned — the colours are the drawing's" } : {}),
    ...(recipe.squareCorners ? { corners: "the source's cut corners flattened onto black before the re-cut" } : {}),
    ...(recipe.windowHalo ? { windowHalo: `the last ${recipe.windowHalo} px of the art ring take the ring's colour ${recipe.windowHalo + 1} px out (the white window's fade on the JPEG source); alpha untouched` } : {}),
    ...(recipe.byColour ? { textBox: "cut by colour (no drawn outline), no trim ring" } : {}),
    ...(recipe.rings ? { rings: `${recipe.rings} = region "pin"` } : {}),
    ...(recipe.regionMasks ? { regions: Object.fromEntries(Object.entries(recipe.regionMasks).map(([name, rel]) => [name, `${rel} (moved with the cut)`])) } : {}),
    ...(recipe.regions ? { regions: "read off the re-cut master itself: each bar's and the text box's row runs between their outlines (scripts/lib/future-2007.mjs FUTURE_REGION_SCAN), the rest of the opaque frame inside the black border" } : {}),
  };
}

const SEVENTH_TRANSFORM =
  "native 1500x2100; re-cut onto the 1996–2003 prints edge by edge (printRecipe.cut: one piecewise-linear map per axis through [source px, print px] anchors — outer frame, art window, text box; the art rows' and the text-box rows' column maps lerped across the type band; Catmull-Rom, premultiplied, one resample), then toned region by region (printRecipe.tones: (in − from) × k + to per channel in the frame body and the text box, × to ÷ from per side of the outer bevel, the art bevel and the text box's trim; regions cut from the drawing's own lines and moved with the same map); corners rounded to the importer radius";
const SEVENTH_NOTES = [
  "the ORIGINAL cards (Mirage 1996 → Scourge 2003), not the 2021+ reprints whose colours the pack carries (owner 2026-10-07); every constant read off the prints once: outer frame and art window on 21 white prints, each colour's text box and tones on the per-pixel median of its prints (9 sets; white 21; the basic lands 7) — no scan is read by the build",
  "known drawing caveats the owner accepted (round 38): blue is a flat-shaded redraw (hard-edged shapes where the print has brushwork), green's plank has no grain, black's parchment keeps a burnt rim",
];

// ---------------------------------------------------------------------------
// TODO 4.10b: the 2003 frame — `modern`, `modernland` — on the prints of the
// frame's LATER drawing (Champions of Kamigawa 2004 → Journey into Nyx
// 2014; Eighth Edition → Fifth Dawn draw the title bar and the left inner
// edges 6–8 px differently: no second master). Card Conjurer's "8th Edition"
// drawing (pack8th.js) is sharp (outer edge 1.7–2.2 px wide, the MSE
// conversion's 6.2–6.8) but about 1 % small and, like the MSE art, 10–25
// luma light on most bands — so every master is RE-CUT with ONE piecewise-
// linear map per axis (the 2003 prints' edges do not differ by colour) and
// TONED through the pack's own five masks onto its prints' medians: the
// steps are scripts/lib/print-cut.mjs, the numbers scripts/lib/eighth-2003.mjs.
// A LIVE pair (owner 2026-10-07: the artwork swapped in the same sweep as
// the text fix).
// ---------------------------------------------------------------------------
const EIGHTH = "img/frames/8th";
const EIGHTH_TRANSFORM =
  "native 1500x2100; re-cut onto the 2004–2014 prints (printRecipe.cut: one piecewise-linear map per axis through [source px, print px] anchors — the outer frame, the type bar's top and bottom lines, the text box's top, bottom and right lines; Catmull-Rom, premultiplied, one resample), then toned region by region (printRecipe.tones: (in − from) × k + to per channel where the prints are darker, × to ÷ from where they are lighter; the regions are the pack's Frame / Title / Type / Rules / Pinline masks moved with the same map, the pinline taken out of the other four); corners rounded to the importer radius";
const EIGHTH_NOTES = [
  "the frame's LATER drawing (CHK 2004 → JOU 2014, black-bordered); every constant read off the prints once (proof 2, 2026-10-07): the edges on 34 white prints and confirmed per key, the tones on the per-pixel median of each master's prints — no scan is read by the build",
  "known drawing caveats (proof 2): the pack's white body is a blocky mottling where the prints have marble veins and its keylines are flat; the black frame's body is left as drawn (its sides read 10–20 luma under the prints' grey stone); every key has clean digital bevels, not the prints' soft ones",
];
/** The pack's P/T plates (322 × 176) per colour key: `c` is the ARTIFACT
 *  plate, as the master is. */
const EIGHTH_PT = Object.freeze(Object.fromEntries(COLORS.map((k) => [k, `${EIGHTH}/pt/${EIGHTH_MASTER_OF.modern[k]}.png`])));
/** Each plate's per-channel gain onto its prints' plate (EIGHTH_PLATE_TONES;
 *  the importer's `plateGains`: colour key → [r, g, b]). */
const EIGHTH_PT_GAINS = Object.freeze(
  Object.fromEntries(COLORS.map((k) => [k, Object.freeze(regionGain(EIGHTH_PLATE_TONES[EIGHTH_MASTER_OF.modern[k]]).map((g) => Math.round(g * 1000) / 1000))])),
);

// ---------------------------------------------------------------------------
// TODO 4.15: the futureshifted frame — `future`, `futureland` — on the prints
// of Future Sight 2007 (owner 2026-12-05: the originals are the reference).
// Card Conjurer's 'Future Shifted' drawing (packFutureRegular.js, 744 × 1039)
// is upscaled ONCE to the master's 1500 × 2100 (the recipe's workSize), then
// RE-CUT onto the prints with one piecewise-linear map per axis and TONED
// region by region onto their colours (scripts/lib/future-2007.mjs; the
// steps are scripts/lib/print-cut.mjs). The pack's type icon disc is drawn
// EMPTY: the card type's glyph is the renderers' (the Mana font's), never a
// pixel of the pack's masks.
// ---------------------------------------------------------------------------
const FUTURE = "img/frames/future/regular";
const FUTURE_TRANSFORM =
  "744x1039 → 1500x2100 once (Lanczos, the recipe's workSize), then re-cut onto the 2007 prints (printRecipe.cut: one piecewise-linear map per axis through [source px, print px] anchors — the outer frame, the type icon's disc, the title bar's top, bottom and right end, the type bar's lines, the text box's left, right and bottom edges; the art rows' and the text box rows' column maps lerped across the type bar; Catmull-Rom, premultiplied, one resample), then toned region by region (printRecipe.tones: (in − from) × k + to per channel, × to ÷ from where the prints are lighter; the regions read off the re-cut master's own outlines); corners rounded to the importer radius";
const FUTURE_NOTES = [
  "Future Sight 2007's futureshifted frame (FUT, black-bordered), not the 2024 Mystery Booster 2 redrawing (brighter colours, a blue-silver artifact frame, the name and type line set lower: a follow-up); every constant read off the prints once (design-backup/future-sight/research, 2026-12-05): the edges on 20 prints, the tones on the per-pixel median of each master's prints — no scan is read by the build",
  "the pack's art window, translucent type bar and see-through text-box top are kept as drawn: the art shows through all three on every print; the type icon's disc is empty (the renderers draw the card type's glyph)",
  "the pack is 744 px wide, about half the master's: its edges are soft at 1500 px (the MSE conversion, the other source, is 375 px)",
];
/** Why the importer leaves the futureshifted land's colour keys alone
 *  (TODO 4.15b). */
const FUTURE_LAND_DERIVED = "the coloured futureshifted land (TODO 4.15b) is PipGlyph's own derivation of the published masters: scripts/build-future-frames.mjs";
/** The pack's P/T plates (129 × 81, native size) per colour key: `c` is the
 *  lilac colourless frame's plate and `a` the ARTIFACT plate, as the masters
 *  are (the profile's artifactPlateKeys { c: "a" }, TODO 4.15b). */
const FUTURE_PT = Object.freeze(Object.fromEntries([...COLORS, "a"].map((k) => [k, `${FUTURE}/futurePT${FUTURE_MASTER_OF.future[k]}.png`])));
/** The 2024 redrawing's two colours (TODO 4.15b's 2024 part): the rim pairs
 *  and the hybrid split are PipGlyph's own derivation of the published
 *  masters, never this run's. */
const FUTURE_REPRINT_PAIRS_DERIVED = "the 2024 futureshifted two-colour rim and hybrid split (TODO 4.15b's 2024 part) are PipGlyph's own derivation of the published masters: scripts/build-future-frames.mjs --only reprint-pairs";
const FUTURE_REPRINT_TRANSFORM = FUTURE_TRANSFORM.replace("onto the 2007 prints", "onto the 2007 prints (the 2024 prints' geometry is theirs)").replace("toned region by region", "toned region by region onto the 2024 prints");
const FUTURE_REPRINT_NOTES = [
  "the 2024 REDRAWING of the futureshifted frame (TODO 4.15d): Mystery Booster 2 (2024-08-02) and every futureshifted printing since — the 2007 geometry (4.15's cut, FUTURE_CUT) with brighter colours and a blue-silver artifact frame; every key toned region by region onto the per-pixel median of its 2024 prints (scripts/lib/future-2024.mjs FUTURE_TONES_2024: W 9, U B R G A 8, M 3, L 3 prints; design-backup/future-followups/pr-b, 2026-12-06) — no scan is read by the build",
  ...FUTURE_NOTES.slice(1),
];

// ---------------------------------------------------------------------------
// TODO 4.6h: two colours on the old frames — `modern` (the 2003 gold card),
// `modernland` and `retroland` (the two-colour lands of 2003 and of 1999 on).
// Card Conjurer's two packs carry NO two-colour master for either era: the
// 8th pack is fifteen single masters and five masks, the Seventh pack
// fourteen and a "Dual Land" mask of nested rectangles that no print wears
// (the prints blend left to right). So a pair master is SYNTHESISED from this
// template's own finished masters — the pack's drawings after their re-cut
// and their tones, i.e. the published single-colour masters before the
// corner cut — never from a scan:
//   • the BASE master whole (the gold frame; the plain land), then
//   • the split regions, each the pair's two masters blended across the
//     region's untilted ramp (scripts/lib/pair-ramp.mjs, a premultiplied
//     lerp, first canonical colour on the left) through the region's
//     coverage — the pack's own masks moved with the cut (2003), the
//     drawing's own lines (1997).
// What the prints do (measured 2026-10-08, the numbers beside PAIR_RAMPS):
//   • 2003 gold, Ravnica 2005 on: gold body, gold bars and the gold P/T
//     plate; the pinline and the text box in the two colours. The pinline's
//     blend is wide and soft on seven pairs, narrow and straight on bg, gw
//     and rw (GOLD_2003_NARROW_PAIRS); the box's is wide on all ten;
//   • 2003 lands, Eighth Edition 2003 on: the plain land's body and grey
//     bars; the pinline and the box in the two land colours, one narrow ramp;
//   • 1997 lands, Sixth Edition 1999 on: the plain land whole — its gold
//     outer and art rings too — with the box and the box's ring in the two
//     colours, one ramp. Both sides are built on the PLAIN land's cut (the
//     basics' boxes sit up to 2.5 px off it; the dual prints' box is the
//     plain land's within 1 px).
// ---------------------------------------------------------------------------
/** A layer that is one of the template's own finished masters (after the
 *  re-cut and the tones): whole, or — with `right` — blended into another
 *  across `ramp` and laid in through the named regions' coverage. */
const builtLayer = (key, extra = {}) => ({ built: key, ...extra });

/** True for a recipe made of the template's finished masters. */
export function isBuiltRecipe(layers) {
  return Array.isArray(layers) && layers.length > 0 && layers.every((l) => typeof l.built === "string");
}

/** The regions a 1997 land's box is: its face and the four sides of its ring. */
const SEVENTH_BOX_REGIONS = Object.freeze(["text", "trimL", "trimT", "trimR", "trimB"]);

/** The layers of one old-frame pair master (see above). */
export function oldFramePairLayers(template, pair) {
  const [a, b] = pairSides(pair);
  switch (template) {
    case "modern":
      return [
        builtLayer("m"),
        builtLayer(a, { right: b, ramp: [...PAIR_RAMPS.gold2003Rules], regions: ["text"] }),
        builtLayer(a, {
          right: b,
          ramp: [...(GOLD_2003_NARROW_PAIRS.includes(pair) ? PAIR_RAMPS.gold2003PinlineNarrow : PAIR_RAMPS.gold2003Pinline)],
          regions: ["pin"],
        }),
      ];
    case "modernland":
      return [builtLayer("c"), builtLayer(a, { right: b, ramp: [...PAIR_RAMPS.land2003], regions: ["text", "pin"] })];
    case "retroland":
      return [builtLayer("c"), builtLayer(a, { right: b, ramp: [...PAIR_RAMPS.land1997], regions: [...SEVENTH_BOX_REGIONS], cutOf: "c" })];
    // The reprints' two-colour lands (TODO 4.10e) print the same look: the
    // plain land whole, the box and its ring blended in the two colours —
    // each side the pack's coloured land AS DRAWN (`untoned`): the basics'
    // box tone is the five basic masters' alone, and Ravnica Remastered's
    // duals print their boxes lighter than the basics' (#870 check).
    case "retrolandreprint":
      return [builtLayer("c"), builtLayer(a, { right: b, ramp: [...PAIR_RAMPS.land1997], regions: [...SEVENTH_BOX_REGIONS], cutOf: "c", untoned: true })];
    default:
      throw new Error(`oldFramePairLayers: ${template} draws no old-frame pairs`);
  }
}

/** A template's ten old-frame pair masters: `{ wu: layers, … }`. */
const oldFramePairs = (template) => Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, oldFramePairLayers(template, pair)]));

const OLD_PAIR_NOTE = {
  modern:
    "two-colour pair masters <pair>.png (TODO 4.6h): SYNTHESISED, no Card Conjurer two-colour file exists for this frame — the finished gold master whole, with the pair's two finished colour masters blended left to right (a premultiplied lerp, scripts/lib/pair-ramp.mjs; first canonical colour on the left) inside the text box and the pinline (the pack's Rules and Pinline masks, moved with the cut); the gold bars, body and P/T plate stay gold. Measured on 52 two-colour gold prints, Ravnica 2005 → Journey into Nyx 2014: the box blends across a smoothstep 25→73 %W on every pair, the pinline across a smoothstep 25→71 on wu wb ub ur br rg gu and a straight 42→59 on bg gw rw (the pairs whose prints mostly wear the narrow blend: 8 of 8, 6 of 7, 6 of 8). Hybrid cards (a split frame body, grey bars, a grey plate) are not built",
  modernland:
    "two-colour pair masters <pair>.png (TODO 4.6h): SYNTHESISED, no Card Conjurer two-colour file exists for this frame — the finished plain land whole (its body and grey bars: the dual lands' bars read 202/190/182 against the plain land's 196/182/171 and the basics' 40 further off), with the pair's two finished coloured-land masters blended left to right across one straight ramp 42→59 %W inside the text box and the pinline (the pack's Rules and Pinline masks, moved with the cut). Measured on 36 two-colour lands, Eighth Edition 2003 → Theros 2013, all ten pairs: pinline 41.5→58.5, box 41.8→58.8",
  retroland:
    "two-colour pair masters <pair>.png (TODO 4.6h): SYNTHESISED — the pack's 'Dual Land' mask (nested rectangles) is not what the prints do. The finished plain land whole (its gold outer and art rings: the dual prints' rings read 174/131/56 against the plain land's 185/142/53 and a basic's 55/90/107), with the pair's two coloured lands — each the pack's drawing with its own tones, on the PLAIN land's cut — blended left to right across one straight ramp 40→60 %W inside the text box and its ring. Measured on 36 two-colour lands, Sixth Edition 1999 → Onslaught 2002: box 40.0→59.9, ring 39.9→59.5; the lands of 1997 and 1998 (Fifth Edition, Tempest, Anthologies: 11 of 11) print the plain land's orange box and are not this look",
  retrolandreprint:
    "two-colour pair masters <pair>.png (TODO 4.10e, as retroland's 4.6h pairs): SYNTHESISED from this template's own finished masters — the plain land whole, with the pair's two coloured lands (the pack's drawings as drawn, on the PLAIN land's cut) blended left to right across the same straight ramp 40→60 %W inside the text box and its ring: Ravnica Remastered's twenty two-colour lands (#396–415) print the box in the two colours on the plain land's frame. The sides are AS DRAWN, never the basics' box tone (the #870 check, 2026-12-05): their boxes read ΔE76 1.7–7.7 (mean 4.5) from the twenty duals' — the per-strip MEDIANS of the box's margins (x 250–430 and 1070–1250, y 1745–1830; by the strips' means 1.8–11.6) — where the basics' tone put them 6.0–16.8 (mean 12.9) off — the duals print their boxes lighter than the basics'",
};

// ---------------------------------------------------------------------------
// TODO 4.11 (wave 1, owner-approved 2026-10-22): the Zendikar Rising hedron
// showcase — template `fullart` (the key is history: the frame is not full
// art; ZNR #290–313) — re-sourced from Card Conjurer's 'Zendikar Rising'
// pack (packZendikarRising.js, groupShowcase-5.js:42), 1500 × 2100 native.
// It replaces the 375 px MSE `zendikar` masters that
// scripts/build-variation-frames.mjs upscaled 4× into git (they lacked MSE's
// hedron `back` layer). Self-contained: the recipe (CC_TEMPLATES.fullart),
// its crown band (CC_OVERLAY_BANDS.fullartcrown) and the stamp notch it
// splits off each master (`notch`) read only the constants below.
// ---------------------------------------------------------------------------
const ZNR = "img/frames/m15/zendikarRising";
const ZNR_NICKNAME = "img/frames/m15/nickname";
const znrFile = (part, letter) => `${ZNR}/m15ZendikarRising${part}${letter.toUpperCase()}.png`;
/** CC's bounds for the pack's title pill ends ('… Title', bounds3) and its
 *  crown ('… Crown', bounds2), card %. Both images are their box's size,
 *  so they are placed 1:1 (rectPx: 56, 55, 1388 × 229 and 44, 49, 1412 ×
 *  245). */
export const ZNR_TITLE_BOUNDS = Object.freeze({ leftPct: 3.74, topPct: 2.62, widthPct: 92.54, heightPct: 10.91 });
export const ZNR_CROWN_BOUNDS = Object.freeze({ leftPct: 2.94, topPct: 2.34, widthPct: 94.14, heightPct: 11.67 });
/** The pack's P/T plates, by colour key (CC lists the 'Nickname' pack's
 *  plates for blue, red, green, artifact and land; its own for white, black,
 *  gold and colourless). 282 × 154 each, at M15's plate bounds. */
const ZNR_PT = Object.freeze({
  w: znrFile("PT", "w"),
  u: `${ZNR_NICKNAME}/m15NicknamePTU.png`,
  b: znrFile("PT", "b"),
  r: `${ZNR_NICKNAME}/m15NicknamePTR.png`,
  g: `${ZNR_NICKNAME}/m15NicknamePTG.png`,
  m: znrFile("PT", "m"),
  c: znrFile("PT", "c"),
});
/** One master: the colour's frame whole, then its title pill's ends at CC's
 *  bounds (CC draws the title piece over the frame). */
const znrMasterLayers = (k) => [layer(znrFile("Frame", k)), placed(znrFile("Title", k), ZNR_TITLE_BOUNDS)];

/**
 * The holofoil stamp's notch, split OFF every master (TODO 4.11): CC's
 * frames paint the text box's bottom rim arched over a hologram oval on
 * every key, where the ZNR prints arch it only on a rare or mythic (#292
 * Felidar Retreat, #298, #300, #303, #305, #307, #308, #312, #313) and run
 * the rim straight under the box on a common or uncommon (#290, #293, #296,
 * #301 …). So each master is written PLAIN — the arch, its bevel and the
 * oval replaced by the straight bar (each column under the arch copied from
 * the straight bar beside it, `refX`) and the hedron texture the arch hid
 * filled ALONG ITS OWN RIDGES: the box's hedron lines run parallel to the
 * V's two edges (45°), so a pixel left of the centre takes the one `srcDiag`
 * px up and to the left, a pixel right of it the one up and to the right —
 * the same ridge, the same distance from the V's edge — cross-faded over
 * `feather` rows above and across the centre's 16 columns (owner
 * 2026-10-22: a horizontal copy, 192 px out, left a soft rounded mound
 * under the V's tip; the ridges now run on through the patch) — and the
 * pixels that differ
 * are written beside it as the notch piece (`<template>/holostamp/<key>`,
 * the `box`), the oval cut clear (our oval art is drawn over it,
 * lib/cards/holo-stamp-art.ts). Drawn over the plain master the piece gives
 * back CC's pixels exactly, outside the cut.
 * `archTop`: the arch rim's first row (luma > 240 on the white master) by
 * |x − 750|, read off CC's W frame (symmetric within 1 px; every key's
 * geometry is the same file's).
 */
export const ZNR_NOTCH = Object.freeze({
  centerX: 750,
  archTop: Object.freeze([
    [0, 1905], [18, 1905], [22, 1906], [30, 1907], [38, 1909], [46, 1910], [50, 1911.5], [54, 1913], [58, 1914],
    [62, 1916], [66, 1917.5], [70, 1919.5], [74, 1921.5], [78, 1924.5], [82, 1927.5], [86, 1930.5], [90, 1934.5], [94, 1937],
  ].map((p) => Object.freeze(p))),
  /** The arch's bevel and shadow above its rim (the straight bar's bevel
   *  runs 1930–1936 above its rim at 1937–1947). */
  bevelRows: 10,
  feather: 6,
  /** The straight bar's first bevel row, its rim and the black below. */
  barTop: 1930,
  rimRows: Object.freeze([1937, 1947]),
  bottom: 2004,
  halfWidth: 96,
  refX: Object.freeze({ left: 600, right: 900 }),
  srcDiag: 64,
  /** The piece's box (1:1 at HD) and the oval CC paints in the notch
   *  (685–814 × 1927–1990 on every key), cut clear with `cutMarginPx`. */
  box: Object.freeze({ x: 640, y: 1880, width: 220, height: 125 }),
  oval: Object.freeze({ x: 685, y: 1927, width: 130, height: 64 }),
  cutMarginPx: 2,
});

/** Whether HD pixel (x, y) is inside the notch's oval cut (ZNR_NOTCH.oval
 *  grown by `cutMarginPx`): the pixels the piece leaves clear for our oval
 *  art. */
export function inZnrOvalCut(x, y, spec = ZNR_NOTCH) {
  const { oval, cutMarginPx } = spec;
  const rx = oval.width / 2 + cutMarginPx;
  const ry = oval.height / 2 + cutMarginPx;
  return ((x + 0.5 - (oval.x + oval.width / 2)) / rx) ** 2 + ((y + 0.5 - (oval.y + oval.height / 2)) / ry) ** 2 <= 1;
}

/** The pixels a published plain master and its notch piece draw together:
 *  the piece laid over the master's box (its opaque pixels replace, a clear
 *  one shows the master — the piece holds no translucent pixel), and the
 *  oval cut cleared to 0,0,0,0 whatever drew it. Pure; RGBA8 in, a new
 *  buffer out. The importer records the sha256 of this over CC's own master
 *  (ZNR_NOTCH restoration, frame-sources.json), and a test holds the
 *  published pair to it. */
export function restoredZnrMaster(plain, piece, width, height, spec = ZNR_NOTCH) {
  const out = Buffer.from(plain);
  const { box } = spec;
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const p = (y * box.width + x) * 4;
      if (piece[p + 3] === 0) continue;
      if (piece[p + 3] !== 255) throw new Error(`restoredZnrMaster: a translucent piece pixel at (${box.x + x}, ${box.y + y})`);
      piece.copy(out, ((box.y + y) * width + box.x + x) * 4, p, p + 4);
    }
  }
  return clearZnrOvalCut(out, width, spec);
}

/** The oval cut cleared to 0,0,0,0 in a full master (in place; returned). */
export function clearZnrOvalCut(buf, width, spec = ZNR_NOTCH) {
  const { oval, cutMarginPx } = spec;
  for (let y = oval.y - cutMarginPx - 1; y <= oval.y + oval.height + cutMarginPx; y += 1) {
    for (let x = oval.x - cutMarginPx - 1; x <= oval.x + oval.width + cutMarginPx; x += 1) {
      if (inZnrOvalCut(x, y, spec)) buf.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4);
    }
  }
  return buf;
}

function znrArchTop(dx, table = ZNR_NOTCH.archTop) {
  const a = Math.abs(dx);
  if (a >= table[table.length - 1][0]) return table[table.length - 1][1];
  for (let i = 1; i < table.length; i += 1) {
    const [x1, y1] = table[i];
    if (a <= x1) {
      const [x0, y0] = table[i - 1];
      return y0 + ((y1 - y0) * (a - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

/**
 * Split one finished 1500 × 2100 master (RGBA8) into the PLAIN master and
 * the notch piece (ZNR_NOTCH). Pure. Returns `{ plain, piece, findings }`:
 * `piece` is the box's RGBA8 — CC's pixels where the plain master differs,
 * clear elsewhere and inside the oval cut — and `findings.failures` lists
 * what the importer refuses (the plain bar not straight under the arch, an
 * empty piece).
 */
export function splitZnrNotch(buf, width, height, spec = ZNR_NOTCH) {
  if (width !== OUT_W || height !== OUT_H) throw new Error(`splitZnrNotch: a ${OUT_W}×${OUT_H} master, not ${width}×${height}`);
  const plain = Buffer.from(buf);
  const at = (x, y) => (y * width + x) * 4;
  const { centerX, halfWidth, bevelRows, feather, barTop, bottom, srcDiag, refX } = spec;
  for (let x = centerX - halfWidth; x <= centerX + halfWidth; x += 1) {
    const dx = x - centerX;
    // Under the bar's bevel: the straight bar's own column beside the arch.
    const ref = dx < 0 ? refX.left : refX.right;
    for (let y = barTop; y <= bottom; y += 1) buf.copy(plain, at(x, y), at(ref, y), at(ref, y) + 4);
    // Above it: the hedron texture the arch hid, from further along its own
    // ridges (the two halves cross-faded over the centre's 16 columns).
    const top = znrArchTop(dx, spec.archTop) - bevelRows;
    if (top >= barTop) continue;
    const share = Math.min(1, Math.max(0, (dx + 8) / 16));
    for (let y = Math.max(0, Math.floor(top - feather)); y < barTop; y += 1) {
      const w = Math.min(1, Math.max(0, (y - (top - feather)) / feather));
      if (w === 0) continue;
      const l = at(x - srcDiag, y - srcDiag);
      const r = at(x + srcDiag, y - srcDiag);
      const o = at(x, y);
      for (let c = 0; c < 4; c += 1) {
        const src = buf[l + c] * (1 - share) + buf[r + c] * share;
        plain[o + c] = Math.round(buf[o + c] * (1 - w) + src * w);
      }
    }
  }
  const { box } = spec;
  const piece = Buffer.alloc(box.width * box.height * 4);
  let kept = 0;
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const cx = box.x + x;
      const cy = box.y + y;
      const o = at(cx, cy);
      const p = (y * box.width + x) * 4;
      if (inZnrOvalCut(cx, cy, spec)) continue;
      let same = true;
      for (let c = 0; c < 4; c += 1) if (buf[o + c] !== plain[o + c]) same = false;
      if (same) continue;
      buf.copy(piece, p, o, o + 4);
      kept += 1;
    }
  }
  const failures = [];
  // The plain bar runs straight under the arch: every rim row equals the
  // reference column's, column by column.
  for (let x = centerX - halfWidth; x <= centerX + halfWidth; x += 1) {
    const ref = x < centerX ? refX.left : refX.right;
    for (let y = spec.rimRows[0]; y <= spec.rimRows[1]; y += 1) {
      for (let c = 0; c < 4; c += 1) if (plain[at(x, y) + c] !== buf[at(ref, y) + c]) failures.push(`the plain rim at (${x}, ${y}) is not the straight bar's`);
    }
    if (failures.length) break;
  }
  if (kept === 0) failures.push("the notch piece is empty (the master has no arch?)");
  return { plain, piece, findings: { failures, kept } };
}

/** The ZNR crown band (TODO 4.11): the pack's crown (its two pill ends, the
 *  frame's own corner pieces untouched) at CC's bounds over a clear canvas,
 *  1:1, rows 0–299 kept. It covers the title pill's ends whole (checked by
 *  eye on all nine keys against #300 Moraug, #312 Omnath, #313 Phylath:
 *  CC draws it over the title piece). Keys: the masters' w u b r g m c and
 *  the ten pairs — the first colour's crown left, the second's right,
 *  lerped across PAIR_RAMPS.crown (the crown is two ends: the ramp crosses
 *  nothing drawn), as #313 Phylath (R|G over the gold frame) prints it. */
export const ZNR_CROWN_BAND = Object.freeze({
  crown: ZNR_CROWN_BOUNDS,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  rows: 300,
});

export function znrCrownLayers(key) {
  if (!ZNR_CROWN_BAND.keys.includes(key)) throw new Error(`znrCrownLayers: no crown for key ${key}`);
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [placed(znrFile("Crown", a), ZNR_CROWN_BOUNDS, { right: znrFile("Crown", b), ramp: [...PAIR_RAMPS.crown] })];
  }
  return [placed(znrFile("Crown", key), ZNR_CROWN_BOUNDS)];
}

/** What the importer checks on the full ZNR crown composite: nothing drawn
 *  at or below the band's last row, nothing drawn over the middle of the
 *  title pill (the crown is its two ends only: x 330–1170 clear). */
export function znrCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  let peakRow = -1;
  const failures = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = buf[(y * width + x) * 4 + 3];
      if (a === 0) continue;
      lastAlphaRow = y;
      if (peakRow < 0) peakRow = y;
      if (x >= 330 && x <= 1170) failures.push(`α ${a} at (${x}, ${y}): the crown draws only the pill's ends`);
      if (failures.length > 3) break;
    }
  }
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  return { failures, lastAlphaRow, peakRow, summary: `first drawn row ${peakRow}` };
}

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild, wave 2 item 2): the Strixhaven MYSTICAL
// ARCHIVE showcase (`mysticalarchive`; STA #1–63, the English run, 2021 —
// 58 mono-colour and 5 two-colour instants and sorceries) from Card
// Conjurer's 'Mystical Archive (STA)' pack (packMysticalArchive.js,
// `img/frames/mysticalArchive/`, 2010 × 2814 — red.png 2693 × 3770 — each
// downscaled ONCE to 1500 × 2100). An ADDITION: a new template, no stored
// card sits on it. Self-contained: the template and its stamp notch read
// only the constants below.
//   NOT this frame: the Japanese run STA #64–126 (CC's separate SVG pack
//   'Japanese Mystical Archive': a vertical name panel over the art's left
//   side, no title bar) and the 2026 Secrets of Strixhaven archive SOA
//   #1–195 (`frame_effects ∋ inverted`: the same ornament with NAVY title
//   and text boxes set in WHITE, and its Japanese and 'silverscroll' runs);
//   both stay on the borderless family's `borderless/mystical-archive` rule.
//   • masters: the pack's frames whole — w u b r g, m (gold: no print; a
//     card of three colours or more, or a pair with the two-colour switch
//     off), `a` the pack's silver 'Artifact Frame' (FrameProfile.
//     artifactMasterKeys { c: "a" }) and `c` the pack's 'Land Frame' (its
//     c.png) — the scroll's split (#604), unprinted: the run is every one
//     an instant or a sorcery.
//   • two colours (FrameProfile.twoColorMasters ["split"], opt-in per card):
//     <pair> = the GOLD master with the first colour's lines through the
//     pack's 'Pinline' mask and the second's through its 'Pinline (Right)'
//     mask — Card Conjurer's masks, and the prints' look (STA #59 Despark
//     w|b, #60 Electrolyze u|r, #61 Growth Spiral g|u, #62 Lightning Helix
//     r|w, #63 Putrefy b|g): the colour LINES split right of centre (x ≥
//     827, a diagonal through the type bar's foot), the wide BANDS a mono
//     card wears in its colour (above and below the title bar, between the
//     art and the type bar, the box's outer sides) the gold master's pale
//     gold on both halves. Every pack file is one drawing: the masters
//     differ only where the colour is (the lines and the bands).
//   • borderless (Scryfall `border_color: borderless`): the art runs under
//     the frame from edge to edge (CC's artBounds 0 / 0.1205 / 1 × 0.7539),
//     the ornament to the card's TOP edge (design), beside the art the side
//     edges clear, the footer black: lib/frames/edge-contract.ts
//     MYSTICAL_ARCHIVE_EDGES. The importer cuts the one card corner at the
//     two BOTTOM corners only (`keepCorners`, as the LOTR ring's): the top
//     corners are the ornament's — square-corners.ts "frame".
//   • plates: the pack's eight P/T plates (424 × 213 at its ptBounds 1135 /
//     1848, 317 × 159 px of 1500 × 2100): no print (the run has no
//     creature); the colourless key the artifact's, as the scroll's.
//   • toned onto print (MA_PRINT_TONES, the ring's one rule: raw scan
//     medians, a region ≥ 9 levels off toned): the paper, the gold and each
//     colour's lines and bands. The footer stays TRUE black (print 6,7,4:
//     within 8 levels of the pack's 0,0,0).
//   • geometry as drawn: print's title bar sits 3–5 px higher than the
//     pack's, its type bar 1 px lower, its text box 2–4 px lower with its
//     foot 7 px lower (row 1950 against the pack's 1943) — every line runs
//     across textured paper or ornament, never a flat zone, so nothing is
//     re-cut; the slots are measured on print, each against its own line.
//   • not built: the pack's 'Crown' band (crowns/<k>.png) — no print wears
//     it (the run has no legendary card; Card Conjurer's own drawing).
// ---------------------------------------------------------------------------
export const MA = "img/frames/mysticalArchive";
const MA_PACK = "packMysticalArchive.js 'Mystical Archive (STA)' (the Strixhaven Mystical Archive showcase; groupShowcase-5.js)";
/** The pack's 'Pinline' and 'Pinline (Right)' masks (1500 × 2100 SVGs). */
export const MA_PINLINE = `${MA}/pinline.svg`;
export const MA_PINLINE_RIGHT = `${MA}/pinlineRight.svg`;
/** The pack's frame file for a colour key (`c` its 'Land Frame', `a` its
 *  'Artifact Frame'). */
const maFrameFile = (k) => `${MA}/${k}.png`;
/** The pack's plates by colour key (the colourless card's is the
 *  artifact's: the plate follows the colour key, as on the scroll). */
const MA_PT = Object.freeze(perColor((k) => `${MA}/pt/${k === "c" ? "a" : k}.png`));
/**
 * The pack against print by the ring's one rule (raw scan medians; a
 * region ≥ 9 levels off on any channel is toned), measured on the STA
 * prints (Scryfall PNGs at 1500 × 2100, ≥ 250 ms apart; the median of the
 * per-print medians): w #1–11, u #12–23, b #24–35, r #36–47, g #48–58 (the
 * 58 mono prints), the gold master on the five pairs #59–63.
 *   • paper — the title bar, type bar and text box (130–1370 × 110–210,
 *     130–1250 × 1195–1290, 130–1370 × 1340–1930 px; ink |Δluma| > 45 from
 *     a region's median left out): pack 238,220,157, print 240,224,183
 *     (quartiles 236–240 / 221–226 / 180–184; every colour within 2 / 6 / 2
 *     of it) — 26 off in blue: toned. Over the file's paper pixels (near
 *     it: full within 30 levels, none past 50 — so the darker, yellower
 *     paper of the field above the title bar, 234,207,133, is toned with
 *     it: 235,211,155 after, print 235,216,163 over the same 14,600 px,
 *     within 8) where the file is the same as another colour's (the gold
 *     master's pale colour, 240,228,140, is near the paper);
 *   • gold — the ornament's flat gold (255,210,15 in every file; its pixels
 *     eroded 4 px, 44,000 px a master): print 244,206,87 (every colour
 *     within 1 level) — 72 off in blue: toned, over the pixels near it
 *     (full within 4 levels, none past 40);
 *   • the colour — every pack file paints its colour in two or three FLAT
 *     SHADES (a light one, a darker one, and on most a darkest one: r's
 *     234,31,42 and 152,11,22; u's 4,119,192, 0,96,144 and 0,72,113 …),
 *     each in the colour LINES inside the pack's 'Pinline' mask and the wide
 *     BANDS outside it. Each shade × place is measured on the pixels of that
 *     shade, where the file differs from another colour's, eroded 6 px (so a
 *     print's own black outlines, up to 5 px off the pack's, stay out; 8 px
 *     moves no median more than 3 levels) — `MA_PRINT_TONES.colour`, line /
 *     band. A shade's region is the file's pixels NEAREST that shade (of the
 *     file's shades and black: an anti-aliased edge goes to the closer) where
 *     the file differs from another colour's file, clipped inside / outside
 *     the Pinline mask. Every shade × place is ≥ 9 off but b's darkest
 *     (72,71,73 against print's 71,67,74: as drawn). A shade the lines never
 *     carry (the darkest ones) takes its band tone there. The gold master
 *     (m) is measured on the five pairs' bands (their lines are the two
 *     colours'); its lines take the band tones. a and c have no print: as
 *     drawn.
 *   • the plates (no print: the run has no creature) — the same shades, so
 *     each colour plate's shades take that colour's BAND tones (where the
 *     plate differs from another colour's plate), its gold and paper the
 *     frame's (where it is the same — so the gold plate's pale shade, near
 *     the paper, keeps its own tone).
 *   • the footer: pack 0,0,0, print 6,7,4 — within 8: as drawn.
 * (Until the review of #619 the colour was measured as ONE tone a place on
 * the colour region eroded 4 px: the darker shades and the prints' outlines
 * pulled every median 10–25 levels dark.)
 */
const MA_SHADE = (from, line, band) => Object.freeze({ from: Object.freeze(from), ...(line ? { line: Object.freeze(line) } : {}), ...(band ? { band: Object.freeze(band) } : {}) });
export const MA_PRINT_TONES = Object.freeze({
  paper: Object.freeze({ from: [238, 220, 157], to: [240, 224, 183] }),
  gold: Object.freeze({ from: [255, 210, 15], to: [244, 206, 87] }),
  /** Per key, every flat shade of the pack file (light → dark) and its
   *  print tone in the lines and the bands (none: as drawn). */
  colour: Object.freeze({
    w: Object.freeze([MA_SHADE([247, 246, 245], [241, 237, 244], [241, 237, 245]), MA_SHADE([243, 241, 231], [233, 227, 225], [233, 227, 225]), MA_SHADE([184, 177, 170], null, [160, 139, 141])]),
    u: Object.freeze([MA_SHADE([4, 119, 192], [32, 94, 184], [30, 91, 181]), MA_SHADE([0, 96, 144], [21, 64, 136], [22, 68, 144]), MA_SHADE([0, 72, 113], null, [20, 53, 113])]),
    b: Object.freeze([MA_SHADE([47, 52, 48], [61, 57, 54], [60, 55, 54]), MA_SHADE([100, 100, 101], [118, 115, 124], [118, 116, 126]), MA_SHADE([72, 71, 73], null, null)]),
    r: Object.freeze([MA_SHADE([234, 31, 42], [193, 62, 39], [202, 64, 40]), MA_SHADE([152, 11, 22], [126, 28, 27], [127, 30, 30])]),
    g: Object.freeze([MA_SHADE([5, 113, 46], [56, 108, 79], [53, 106, 79]), MA_SHADE([0, 62, 11], [35, 70, 50], [35, 70, 50]), MA_SHADE([0, 27, 0], null, [24, 47, 33])]),
    m: Object.freeze([MA_SHADE([240, 228, 140], null, [235, 218, 142]), MA_SHADE([245, 212, 80], null, [203, 173, 70]), MA_SHADE([158, 128, 34], null, [133, 109, 42])]),
  }),
});
/** The paper and the gold: the pixels near the tone's colour. */
export const MA_PAPER_NEAR = Object.freeze({ full: 30, none: 50 });
export const MA_GOLD_NEAR = Object.freeze({ full: 4, none: 40 });
/** The colour region: where a file differs from another colour's file. */
export const MA_COLOUR_DIFF = Object.freeze({ full: 40, none: 16 });
/** The black of the outlines, a candidate of every shade split (with the
 *  paper and the gold). */
const MA_BLACK = Object.freeze([0, 0, 0]);
/** The other colour's file a master is compared with (u's is g's). */
const maReferenceOf = (k) => maFrameFile(k === "u" ? "g" : "u");
/**
 * One pack file's tone entry. Every file: the paper and the gold. A
 * whole-card master (`card`): the paper only where the file is the same as
 * another colour's; each shade × place of its colour (w u b r g m) where
 * the file differs from another colour's, the shade nearest, inside (line)
 * or outside (band) the Pinline mask. A plate the same against another
 * colour's plate, every shade with its band tone.
 */
function maSourceTone(key, { card }) {
  const tones = { paper: MA_PRINT_TONES.paper, gold: MA_PRINT_TONES.gold };
  const near = { paper: MA_PAPER_NEAR, gold: MA_GOLD_NEAR };
  const nearest = {};
  const clip = {};
  const shades = MA_PRINT_TONES.colour[key] ?? [];
  // The candidates a pixel goes to the nearest of: the shades, the outlines'
  // black, the paper and the gold.
  const among = Object.freeze([...shades.map((s) => s.from), MA_BLACK, MA_PRINT_TONES.paper.from, MA_PRINT_TONES.gold.from]);
  // The other colour's file: the master's, or the plate's (every plate is one
  // drawing too — the colour's shades round the same paper face).
  const other = Object.freeze({ file: card ? maReferenceOf(key) : `${MA}/pt/${key === "u" ? "g" : "u"}.png`, ...MA_COLOUR_DIFF });
  clip.paper = Object.freeze({ notDiff: other });
  shades.forEach((s, i) => {
    const places = card ? [["line", s.line ?? s.band, { mask: MA_PINLINE }], ["band", s.band, { notMask: MA_PINLINE }]] : [["band", s.band, {}]];
    for (const [place, to, side] of places) {
      if (!to) continue;
      const name = `${place}${i}`;
      tones[name] = Object.freeze({ from: s.from, to, mode: "luma" });
      nearest[name] = Object.freeze({ among, index: i });
      clip[name] = Object.freeze({ diff: other, ...side });
    }
  });
  return Object.freeze({
    near: Object.freeze(near),
    ...(Object.keys(nearest).length ? { nearest: Object.freeze(nearest) } : {}),
    ...(Object.keys(clip).length ? { clip: Object.freeze(clip) } : {}),
    tones: Object.freeze(tones),
    table: `MA_PRINT_TONES (${key})`,
  });
}
/** The archive's toned files: the eight masters and the eight plates. */
export const MA_SOURCE_TONES = Object.freeze(
  Object.fromEntries(
    ["w", "u", "b", "r", "g", "m", "a", "c"].flatMap((k) => [
      [maFrameFile(k), maSourceTone(k, { card: true })],
      [`${MA}/pt/${k}.png`, maSourceTone(k, { card: false })],
    ]),
  ),
);
const MA_NOTES = [
  "w u b r g m = the pack's colour frames whole (mysticalArchive/<k>.png, 2010x2814; r.png 2693x3770), each downscaled ONCE to 1500x2100 (Lanczos) — as the Strixhaven Mystical Archive prints them (STA #1–63, English); m (gold) has no print: a card of three colours or more, or two with the two-colour switch off",
  "a = the pack's silver 'Artifact Frame' (mysticalArchive/a.png): the master a colourless ARTIFACT paints (FrameProfile.artifactMasterKeys { c: 'a' }); c = the pack's 'Land Frame' (mysticalArchive/c.png) — the scroll's split (#604), unprinted (the run is 63 instants and sorceries)",
  "two-colour pair masters <pair>.png (FrameProfile.twoColorMasters ['split'], opt-in per card): the gold frame (m.png) with the first colour's frame through the pack's 'Pinline' mask and the second's through its 'Pinline (Right)' mask (pinlineRight.svg, x ≥ 827) — as the prints split them (STA #59 Despark w|b, #60 Electrolyze u|r, #61 Growth Spiral g|u, #62 Lightning Helix r|w, #63 Putrefy b|g): the colour lines left and right, the wide bands a mono card wears in its colour the gold master's on both halves",
  "borderless: the art under the frame edge to edge; the ornament runs to the card's top edge (design), the side edges are clear beside the art, the footer black. The one card corner is cut at the two BOTTOM corners only (keepCorners): the top corners are the ornament's (lib/frames/square-corners.ts 'frame'); a round output cuts them at render",
  "plates = the pack's eight plates (mysticalArchive/pt/<k>.png, 424x213 at its ptBounds 1135/1848, 317x159 px): no print (the run has no creature); c = the artifact's plate (the plate follows the colour key, as on the scroll)",
  `toned onto the prints (MA_PRINT_TONES, the ring's rule — raw scan medians over the 58 mono-colour prints, a region ≥ 9 levels off toned; recorded under sourceTones): the paper ${MA_PRINT_TONES.paper.from.join(",")} → ${MA_PRINT_TONES.paper.to.join(",")} (26 off in blue), the gold ${MA_PRINT_TONES.gold.from.join(",")} → ${MA_PRINT_TONES.gold.to.join(",")} (72 off in blue), and each colour's two or three flat SHADES in their two places — the lines inside the Pinline mask and the bands outside it, where the file differs from another colour's, each shade measured on its own pixels eroded 6 px and toned by luminance (MA_PRINT_TONES.colour) — w u b r g on the mono prints, m's on the two-colour prints' gold bands (a and c have no print: as drawn); the plates' shades take their colour's band tones (where a plate differs from another colour's plate), their paper and gold the frame's (where it is the same); the footer stays true black (print 6,7,4)`,
  "geometry as drawn: print's title bar 3–5 px higher, its type bar 1 px lower, its text box 2–4 px lower and its foot 7 px lower (row 1950 against 1943) — the lines cross textured paper and ornament, never a flat zone, so nothing is re-cut and the slots are measured on print",
  "not built: the pack's 'Crown' band (mysticalArchive/crowns/<k>.png) — no print wears it (the run has no legendary card)",
];
/**
 * The archive's OVAL stamp notch (TODO 4.11): PipGlyph's own drawing
 * (scripts/frame-inputs/mystical-archive-stamp-arch.svg — the pack draws
 * no stamp): the plain black arch the run's 45 rares and mythics raise into
 * the text box's foot round the hologram — no rim on print — its top edge
 * measured column by column on the per-pixel median of the 45 stamped
 * prints (top 1911.7 px on x 746–750, its feet at 658 / 846), 1:1 in its
 * 204 × 94 box at 650, 1908. The hologram oval (MA_STAMP_OVAL_PX, the
 * prints': 134 × 64 on 750, 1964) plus 2 px is cut clear and the 2 px round
 * it painted black; our own oval art covers it. One piece for every key —
 * the seven and the ten pairs (the arch is black on every colour).
 */
export const MA_STAMP_ARCH = `${REPO_SOURCE_PREFIX}scripts/frame-inputs/mystical-archive-stamp-arch.svg`;
export const MA_NOTCH_BOX = Object.freeze({ x: 650, y: 1908, width: 204, height: 94 });
/** The stamp's oval, card px: the prints' hologram (687–813 × 1934–1995
 *  at luma 80 on the 45 stamped prints' median, centred on 750 / 1964.5)
 *  at the 134 × 64 size of M15's and the sourcebook's ovals. */
export const MA_STAMP_OVAL_PX = Object.freeze({ x: 683, y: 1932, width: 134, height: 64 });
/** Every key the masters paint — the seven and the ten pairs (a pair's
 *  notch is its own key, as every pair-drawing frame's; one piece for all,
 *  the arch black on every colour). */
export const MA_NOTCH_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]);
export const MA_NOTCH = Object.freeze({
  keys: MA_NOTCH_KEYS,
  pieces: Object.freeze(Object.fromEntries(MA_NOTCH_KEYS.map((k) => [k, MA_STAMP_ARCH]))),
  placeAt: Object.freeze({ x: MA_NOTCH_BOX.x, y: MA_NOTCH_BOX.y, width: MA_NOTCH_BOX.width, height: MA_NOTCH_BOX.height }),
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  shape: Object.freeze({
    size: Object.freeze({ width: MA_NOTCH_BOX.width, height: MA_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (MA_NOTCH_BOX.x / 1500) * 100,
      topPct: (MA_NOTCH_BOX.y / 2100) * 100,
      widthPct: (MA_NOTCH_BOX.width / 1500) * 100,
      heightPct: (MA_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  oval: Object.freeze({
    leftPct: (MA_STAMP_OVAL_PX.x / 1500) * 100,
    topPct: (MA_STAMP_OVAL_PX.y / 2100) * 100,
    widthPct: (MA_STAMP_OVAL_PX.width / 1500) * 100,
    heightPct: (MA_STAMP_OVAL_PX.height / 2100) * 100,
  }),
});

const ZNR_PACK = "packZendikarRising.js 'Zendikar Rising' (groupShowcase-5.js:42)";
// TODO 4.11 (showcase rebuild, wave 1): the Lord of the Rings SCROLL
// showcase (`lotrscroll`; LTR #452–730 and LTC #411–490) from Card
// Conjurer's 'Scroll' pack (packScroll.js, `img/frames/scroll/`, 2010 ×
// 2814). Its masters replace the 646 px MSE drawing (layout v62's
// correction). Self-contained: the template, its crown band and its stamp
// notch read only the constants below.
//   • masters: the pack's eight frames whole, each downscaled ONCE to
//     1500 × 2100 (Lanczos, as m15ub's) — w u b r g, m (gold: three
//     colours or more, and today a pair), `a` the pack's light-blue
//     'Artifact Frame' (FrameProfile.artifactMasterKeys { c: "a" }: every
//     colourless nonland printing of the run is an artifact — Shire
//     Scarecrow #700, The One Ring #697, LTC #485–489) and `c` the pack's
//     brown 'Land Frame' (the pack has no colourless frame: a colourless
//     card that is no artifact is a LAND on print — Shire Terrace #712; a
//     coloured land wears its colour's frame, as The Shire #711 (green),
//     The Black Gate LTC #490 and Barad-dûr #704 do. A colourless creature
//     that is neither an artifact nor a land draws the brown land master
//     with the artifact's plate: no print has that shape). Each frame keeps the
//     pack's translucent parchment wash over the art window (the 'No Art
//     Overlay' mask, which drops it, is not used: every print shows the
//     wash at the window's edges).
//   • plates: the pack's seven scroll P/T plates (435 × 266 at the pack's
//     ptBounds) — the colourless key the artifact's light-blue plate.
//   • not built: the pack's 'Multicolored Bars' (the gold bars of a
//     two-colour card over the colour halves through maskRightHalf.png) —
//     the two-colour dress is a follow-up; the pack's sagas (SagaLTR, 4.5d).
// ---------------------------------------------------------------------------
export const SCROLL = "img/frames/scroll";
/** The scroll pack's plates, by colour key (the colourless card's is the
 *  artifact's light-blue plate: the pack draws no land plate). */
const SCROLL_PT = Object.freeze(perColor((k) => `${SCROLL}/pt/${k === "c" ? "a" : k}.png`));
const SCROLL_PACK = "packScroll.js 'Scroll' (the Lord of the Rings scroll showcase; groupShowcase-5.js)";
const SCROLL_NOTES = [
  "w u b r g m = the pack's colour frames whole (scroll/<k>.png, 2010x2814), downscaled once to 1500x2100 (Lanczos) — as the LTR scroll showcase prints them (LTR #452–730, LTC #411–490), the parchment wash over the art window included (the pack's 'No Art Overlay' mask, which drops it, is not used)",
  "a = the pack's light-blue 'Artifact Frame' (scroll/a.png): the master a colourless ARTIFACT paints (FrameProfile.artifactMasterKeys { c: 'a' }; LTR #687–703, LTC #485–489)",
  "c = the pack's brown 'Land Frame' (scroll/l.png): the pack draws no colourless frame, and a colourless printing that is not an artifact is a land (LTR #712 Shire Terrace); a coloured land wears its colour's frame (LTR #711 The Shire green, LTC #490 The Black Gate, LTR #704 Barad-dûr)",
  "a colourless creature that is neither an artifact nor a land draws c (the brown land master) with the artifact's light-blue plate — no print has that shape (every colourless creature of the run is an artifact creature)",
  "plates = the pack's seven scroll plates (scroll/pt/<k>.png, 435x266 at the pack's ptBounds 1492/2422 px of 2010x2814); c = the artifact's light-blue plate (the pack has no land plate; LTR #700 Shire Scarecrow prints it)",
  "not built: the 'Multicolored Bars' overlay and maskRightHalf.png (the two-colour dress: the colour frames split down the card under gold bars — a follow-up; a two-colour card draws the gold master today) and the pack's scroll sagas (SagaLTR, TODO 4.5d)",
];
/**
 * The scroll's legendary crown (TODO 4.11): the pack's 'Legendary Crown'
 * (`scroll/crowns/<k>.png`, 1909 × 70 at crownBounds 49 / 43 px of the
 * 2010 × 2814 card) — the rolled top edge of the title scroll a legendary
 * print carries (LTR #470 Gandalf the White, #526 The Watcher in the Water,
 * LTC #422 Denethor against #457 / #700 / LTC #412). A generic band: the
 * crown placed at its bounds on a clear 2010 × 2814 canvas, downscaled once,
 * cropped to rows 0–99 of the HD card (the crown ends at row 86). No cover
 * strip, no pairs (the template draws no pair masters).
 */
export const SCROLL_CROWN_BAND = Object.freeze({
  source: `${SCROLL}/crowns`,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l"]),
  crown: Object.freeze({ leftPct: (49 / 2010) * 100, topPct: (43 / 2814) * 100, widthPct: (1909 / 2010) * 100, heightPct: (70 / 2814) * 100 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  rows: 100,
});
/** The scroll crown band's one layer for a key. */
export function scrollCrownLayers(key) {
  if (!SCROLL_CROWN_BAND.keys.includes(key)) throw new Error(`scrollCrownLayers: no crown for key ${key}`);
  return [placed(`${SCROLL_CROWN_BAND.source}/${key}.png`, SCROLL_CROWN_BAND.crown)];
}
/**
 * What the importer checks on the full 1500 × 2100 scroll-crown composite
 * (pure): nothing below the band's rows; the crown's top edge (the first
 * row with any alpha) where the pack draws it (row 32: 43 / 2814 × 2100,
 * the Lanczos ringing up to 3 px above it); and
 * the band clear outside x 34–1465 (the crown's bounds, 36.6–1461.2, and
 * that ringing), so it never repaints the black border.
 */
export function scrollCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  let firstAlphaRow = -1;
  for (let y = 0; y < rows && firstAlphaRow < 0; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        firstAlphaRow = y;
        break;
      }
    }
  }
  let outside = 0;
  for (let y = 0; y < rows; y += 1) {
    for (const x of [0, 33, 1466, width - 1]) outside = Math.max(outside, buf[(y * width + x) * 4 + 3]);
  }
  const failures = [];
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (firstAlphaRow < 29 || firstAlphaRow > 34) failures.push(`the crown's first row is ${firstAlphaRow}, the pack's bounds put it at 32 (the resample's ringing 2 px above)`);
  if (outside > 0) failures.push(`α ${outside} outside the crown's bounds and the resample's ringing (x 34–1465)`);
  return { lastAlphaRow, peakRow: firstAlphaRow, failures, summary: `first alpha row ${firstAlphaRow}, α outside the bounds ${outside}` };
}

/**
 * The scroll's triangle stamp notch (TODO 4.11): the pack's per-colour
 * piece (`scroll/stamps/<k>.png`, 349 × 181) at its stampBounds (834 / 2518
 * of 2010 × 2814 → 622.4 / 1879.1 + 260.4 × 135.1 px at HD), composited on
 * the whole card and downscaled with it, then cut to SCROLL_NOTCH_BOX — the
 * whole px round it — and drawn 1:1 there (lib/cards/template-layout.ts
 * LOTRSCROLL_HOLO_STAMP's rect).
 */
export const SCROLL_NOTCH_BOX = Object.freeze({ x: 620, y: 1877, width: 266, height: 140 });
export const SCROLL_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l"]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "a", "l"].map((k) => [k, `${SCROLL}/stamps/${k}.png`]))),
  placeAt: Object.freeze({ x: 834, y: 2518, width: 349, height: 181 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  shape: Object.freeze({
    size: Object.freeze({ width: SCROLL_NOTCH_BOX.width, height: SCROLL_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (SCROLL_NOTCH_BOX.x / 1500) * 100,
      topPct: (SCROLL_NOTCH_BOX.y / 2100) * 100,
      widthPct: (SCROLL_NOTCH_BOX.width / 1500) * 100,
      heightPct: (SCROLL_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
});

/**
 * A scroll notch piece's hologram, blacked out and cut (in place): every
 * pixel inside the cut grown by `blackoutPx` becomes the trapezoid's opaque
 * black — the pack's triangle is drawn ~2 px larger and higher than the
 * stamp's hole, so its edge would otherwise survive round our cut — then
 * every pixel inside the cut itself transparent (cutOval). `fillRgb` (TODO
 * 4.11 wave 2: the Breaking News charcoal strip) paints the ring another
 * opaque colour than black — the piece's own ground round the hologram.
 */
/** The colour a notch's blacked-out ring and capture are painted unless
 *  the notch names its own (`fillRgb`). */
export const NOTCH_BLACK = Object.freeze([0, 0, 0]);
export function blackoutAndCut(buf, shape, cut, marginPx, blackoutPx, fillRgb = NOTCH_BLACK) {
  const { width, height } = shape.size;
  const inside = cutInside(shape, cut, marginPx);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!inside(x, y, blackoutPx)) continue;
      const o = (y * width + x) * 4;
      buf[o] = fillRgb[0];
      buf[o + 1] = fillRgb[1];
      buf[o + 2] = fillRgb[2];
      buf[o + 3] = 255;
    }
  }
  cutOval(buf, shape, cut, marginPx);
  return buf;
}

/**
 * What the importer (and the unit test, on the published objects) checks
 * on a scroll notch piece (8-bit RGBA at the box's size, pure): every
 * pixel inside the cut is transparent; the blacked-out ring round it is
 * opaque black; the piece's corners are clear (the pack's piece stops
 * inside its box) — and, given the pack's stamp shape (`stamp`: gray.png's
 * alpha at the same bounds, downscaled with the card and cut to the box),
 * nothing of it lies outside the cut and its ring above α 8 (the resample's
 * ringing): no pixel of the hologram capture is published.
 * @param {Uint8Array | null} [stamp]
 */
export function pieceNotchFindings(buf, shape, cut, marginPx, blackoutPx, stamp = null, fillRgb = NOTCH_BLACK) {
  const { width, height } = shape.size;
  const inside = cutInside(shape, cut, marginPx);
  let cutClear = true;
  let ringBlack = true;
  let stampOutside = 0;
  let opaque = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      const o = p * 4;
      if (buf[o + 3] === 255) opaque += 1;
      if (inside(x, y, 0)) {
        if (buf[o + 3] !== 0 || buf[o] || buf[o + 1] || buf[o + 2]) cutClear = false;
        continue;
      }
      if (inside(x, y, blackoutPx)) {
        if (buf[o + 3] !== 255 || buf[o] !== fillRgb[0] || buf[o + 1] !== fillRgb[1] || buf[o + 2] !== fillRgb[2]) ringBlack = false;
        continue;
      }
      if (stamp) stampOutside = Math.max(stampOutside, stamp[p]);
    }
  }
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((p) => buf[p * 4 + 3]);
  const failures = [];
  if (!cutClear) failures.push("a pixel inside the cut is not transparent");
  if (!ringBlack) failures.push(`a pixel in the ${blackoutPx} px ring round the cut is not opaque ${fillRgb === NOTCH_BLACK ? "black" : fillRgb.join(",")}`);
  if (stampOutside > 8) failures.push(`the pack's stamp shape reaches α ${stampOutside} outside the cut and its ring`);
  if (corners.some((a) => a !== 0)) failures.push(`the box's corners are not clear (α ${corners.join(", ")})`);
  return { cutClear, ringBlack, stampOutside, opaque, failures };
}

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild, wave 2): the Murders at Karlov Manor DOSSIER
// showcase (`dossier`; MKM #336–376, their invisible-ink twins #377–389 and
// #433 — Scryfall's `dossier` promo type, 55 printings, every one a creature)
// from Card Conjurer's 'Dossier' pack (packDossier.js, `img/frames/dossier/`,
// 2010 × 2814). An ADDITION: a new template, no stored card sits on it.
// Self-contained: the template, its crown band and its stamp notch read only
// the constants below.
//   • masters: the pack's seven frames whole, each downscaled ONCE to 1500 ×
//     2100 (Lanczos) — w u b r g, m (gold: three colours or more) and `c` =
//     the pack's 'Artifact Frame' (dossier/a.png, the slate accent): the
//     pack draws no colourless frame, and the run's one colourless printing
//     is an artifact creature (#376 Magnetic Snuffler, which prints it).
//   • the ten two-colour PAIR masters (the "split" dress, opt-in per card
//     like every two-colour dress): print draws a two-colour card's accents
//     — the photo corners, the rules of the title and type bands, the two
//     seals — in its first colour on the left and its second on the right
//     (pair order; 28 of the run's printings), the rules ramping between:
//     the two masters lerped across DOSSIER_PAIR_RAMP (the pack has no
//     two-colour dress of its own). The masters differ only on the accents,
//     the seals and the photo's paper, so the ramp crosses those alone.
//   • a real black border top, right and bottom, cut at the one card corner;
//     the folder's tan edge runs to the LEFT edge, as on every print (the
//     edge contract's `design`).
//   • plates: the pack's one P/T tag (pt.png, 392 × 195 at its ptBounds
//     1538 / 2468) under every key.
//   • tones (the ring's one rule: raw scan medians, a region toned only
//     where ≥ 9 levels off — DOSSIER_PRINT_TONES): the parchment, the folder
//     edge, the accents and the tag are within 4 levels of print, as drawn;
//     the green and blue CROWNS are toned (the pack draws them 11–12 levels
//     off the frame's own accents, which print uses for the crown too).
//   • geometry kept as drawn: print is the pack's drawing (the stamp's arch
//     within 1 px, the parchment's lines within 1–2 px), so nothing is
//     re-cut. The title and type bands are TILTED (the pack's rules rise
//     ~1° and ~0.7°, and print sets the name and the type line along them);
//     PipGlyph draws its text level, on each band's middle.
// ---------------------------------------------------------------------------
export const DOSSIER = "img/frames/dossier";
const DOSSIER_PACK = "packDossier.js 'Dossier' (the Murders at Karlov Manor dossier showcase; groupShowcase-5.js 'Dossier (MKM)')";
/** A colour key's pack file: `c` draws the pack's artifact frame. */
const dossierFile = (dir, k) => `${DOSSIER}/${dir}${k === "c" ? "a" : k}.png`;
/**
 * The two-colour split, in % of the card's width (scripts/lib/pair-ramp.mjs
 * blendPair: the second colour's share 0 → 1 between the two): measured on
 * the MKM two-colour prints (Scryfall PNGs at 1500 × 2100), the colour of
 * each band's thin rules column by column projected between the same
 * rule's colour on two mono prints of its two colours, smoothed over 15
 * px — 10 / 50 / 90 % at 44.7 / 52.2 / 57.6 (the title band's lower rule,
 * 12 prints), 44.3 / 52.1 / 57.5 (its upper rule, 11), 45.2 / 52.2 / 57.2
 * and 45.8 / 51.9 / 56.9 (the type band's two rules) → 43.5 → 59.5 (45.1 /
 * 51.5 / 57.9).
 */
export const DOSSIER_PAIR_RAMP = Object.freeze([43.5, 59.5]);
/**
 * The two-colour CROWN's split: the crown's colour band (rows 76–84 px,
 * x 60–1400) on the run's two-colour legends (#356, #359, #360, #362, #363,
 * #365, #370, #373), the same projection: 10 / 50 / 90 % medians 42.5 /
 * 49.7 / 55.9 %W (the 10 % point read on the five whose ramp is clean) →
 * 40.5 → 57.5 (42.2 / 49 / 55.8). A little left of the frame's own rules,
 * as on print.
 */
export const DOSSIER_CROWN_RAMP = Object.freeze([40.5, 57.5]);
/**
 * The pack's colours against print by the ring's one rule (raw scan
 * medians over every MKM dossier print that shows the region, the
 * invisible-ink twins #377–389 / #433 left out — their scans carry the
 * ink's cast; Scryfall PNGs at 1500 × 2100; a region ≥ 9 levels off is
 * toned):
 *   • parchment (title band, type band, text box; ink left out): pack
 *     247,240,227 / 248,241,228 / 247,240,228, print 245,240,227 /
 *     245,240,228 / 244,239,227 — ≤ 3: as drawn;
 *   • the folder's tan edge (x 8–22): 185,160,112 / 181,158,109 — 4: as drawn;
 *   • the accents (the photo's corners, 41 mono prints): w 174,158,116 /
 *     171,157,115, u 42,92,158 / 42,92,157, b 58,49,72 / 58,50,72, r
 *     141,47,27 / 140,47,27, g 43,96,50 / 43,96,49, m 191,142,50 /
 *     189,140,48, a 102,124,145 / 102,124,145 — ≤ 3: as drawn;
 *   • the P/T tag's face: 231,220,197 / 229,220,197 — 2: as drawn;
 *   • the crowns' colour band: w 170,155,113 / 168,154,112 (#337), b
 *     59,50,71 / 58,49,72 (#344, #362, #366, #370), r 139,47,27 /
 *     139,47,27, m 188,140,50 / 187,139,48 (#368) — as drawn; g
 *     46,107,55 → 43,96,49 (#352 and the green end of #356, #362, #371,
 *     #372, #373, #375: 11 / 6 off) and u 50,89,168 → 43,92,156 (the blue
 *     end of #355, #359, #360, #365, #366, #373: 7 / 12 off) — TONED, the
 *     crown file's own flat fill (nearRegionPlane) as it loads; the
 *     artifact crown has no print (no colourless legend): as drawn.
 */
export const DOSSIER_PRINT_TONES = Object.freeze({
  crown: Object.freeze({
    g: Object.freeze({ from: [46, 107, 55], to: [43, 96, 49] }),
    u: Object.freeze({ from: [50, 89, 168], to: [43, 92, 156] }),
  }),
});
/** The crown's fill region: the file's pixels within `full` levels (max
 *  channel) of the tone's `from`, none past `none` (the fill's anti-aliased
 *  edge into the parchment between). */
export const DOSSIER_CROWN_NEAR = Object.freeze({ full: 12, none: 36 });
/** The dossier pack's toned files: the green and blue crowns. */
export const DOSSIER_SOURCE_TONES = Object.freeze(
  Object.fromEntries(
    Object.entries(DOSSIER_PRINT_TONES.crown).map(([k, tone]) => [
      `${DOSSIER}/crown/${k}.png`,
      Object.freeze({ near: Object.freeze({ crown: DOSSIER_CROWN_NEAR }), tones: Object.freeze({ crown: tone }), table: `DOSSIER_PRINT_TONES.crown.${k}` }),
    ]),
  ),
);
const DOSSIER_PT = Object.freeze(perColor(() => `${DOSSIER}/pt.png`));
const DOSSIER_NOTES = [
  "w u b r g m = the pack's colour frames whole (dossier/<k>.png, 2010x2814), downscaled once to 1500x2100 (Lanczos) — as the MKM dossier showcase prints them (MKM #336–389, #433)",
  "c = the pack's slate 'Artifact Frame' (dossier/a.png): the pack draws no colourless frame, and the run's one colourless printing is an artifact creature that prints it (MKM #376 Magnetic Snuffler)",
  `the ten pairs (wu wb ub ur br bg rg rw gw gu, the "split" dress) = the pair's two colour frames lerped across ${DOSSIER_PAIR_RAMP[0]} → ${DOSSIER_PAIR_RAMP[1]} %W of the card (scripts/lib/pair-ramp.mjs blendPair) at the pack's size, then downscaled once: print draws a two-colour card's accents — the photo's corners, the title and type bands' rules, the two seals — in the first colour on the left and the second on the right, the rules ramping between (MKM #354–375 but #368, #383–389); the pack has no two-colour dress of its own`,
  "a real black border top, right and bottom, cut at the one card corner; the folder's tan edge runs to the left edge (design), as on every print",
  "plates = the pack's one 'Power/Toughness Box' (dossier/pt.png, 392x195 at its ptBounds 1538/2468 px of 2010x2814) under every key",
  "the parchment, the folder's edge, the accents and the tag against print by the ring's rule (raw scan medians, a region ≥ 9 levels off is toned): within 4 levels, as drawn (DOSSIER_PRINT_TONES)",
  "geometry as drawn: the pack is print's drawing (the stamp's arch within 1 px, the bands' rules within 1–2 px) — nothing is re-cut; the title and type bands are tilted on the pack as on print",
];
/**
 * The dossier's legendary crown (TODO 4.11): the pack's 'Legendary Crown'
 * (`dossier/crown/<k>.png`, 1790 × 419 at crownBounds 33 / 0 px of the
 * 2010 × 2814 card) — the torn paper strip in the card's colour every
 * legendary print carries above the title band (MKM #337, #344, #350, #352
 * and every legendary pair and gold card of #354–375; the non-legendary
 * #336, #343, #358 print none). A generic band: the crown placed at its bounds on
 * a clear 2010 × 2814 canvas, downscaled once, cropped to rows 0–315 of the
 * HD card (the crown ends at row 312.7; its strip down the folder's left
 * edge is the master's own pixels). Keys: the masters' w u b r g m c (c the
 * artifact crown) and the ten pairs, the first colour's crown left and the
 * second's right across DOSSIER_CROWN_RAMP (print's two-colour legends
 * ramp their crown so). The green and blue crowns toned onto print
 * (DOSSIER_SOURCE_TONES).
 */
export const DOSSIER_CROWN_BAND = Object.freeze({
  source: `${DOSSIER}/crown`,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  crown: Object.freeze({ leftPct: (33 / 2010) * 100, topPct: 0, widthPct: (1790 / 2010) * 100, heightPct: (419 / 2814) * 100 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  rows: 316,
});
/** The dossier crown band's one layer for a key (a pair's two crowns lerped
 *  across DOSSIER_CROWN_RAMP). */
export function dossierCrownLayers(key) {
  if (!DOSSIER_CROWN_BAND.keys.includes(key)) throw new Error(`dossierCrownLayers: no crown for key ${key}`);
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [placed(dossierFile("crown/", a), DOSSIER_CROWN_BAND.crown, { right: dossierFile("crown/", b), ramp: [...DOSSIER_CROWN_RAMP] })];
  }
  return [placed(dossierFile("crown/", key), DOSSIER_CROWN_BAND.crown)];
}
/**
 * What the importer checks on the full 1500 × 2100 dossier-crown composite
 * (pure): nothing at or below the band's last row; the crown (near) opaque
 * at its top (the black above the strip, α ≥ 250 at row 5 — the pack's
 * black crown reads 254) — it reaches the card's top edge; and the band clear outside x 22–1363 (the crown's bounds, 24.6–
 * 1360.4, and the resample's ringing), so it never repaints the master's
 * clip or its right border.
 */
export function dossierCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  let outside = 0;
  for (let y = 0; y < rows; y += 1) {
    for (const x of [0, 21, 1364, width - 1]) outside = Math.max(outside, buf[(y * width + x) * 4 + 3]);
  }
  const topAlpha = buf[(5 * width + 700) * 4 + 3];
  const failures = [];
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (topAlpha < 250) failures.push(`the crown's top is α ${topAlpha} at (700, 5), the pack draws it (near) opaque to the card's top edge`);
  if (outside > 0) failures.push(`α ${outside} outside the crown's bounds and the resample's ringing (x 22–1363)`);
  return { lastAlphaRow, peakRow: 0, failures, summary: `top α ${topAlpha}, α outside the bounds ${outside}` };
}
/**
 * The dossier's OVAL stamp notch (TODO 4.11): the pack's one 'Holo Stamp'
 * (`dossier/stamp.png`, 295 × 134 at its bounds 857 / 2540 of 2010 × 2814 —
 * the black border arched up into the page's foot round the hologram, as
 * every stamped print draws it: the arch's top on 1909 px at the centre
 * against the pack's 1908, its feet on the page's foot 1943–1946 against
 * 1942–1945) composited on the whole card and downscaled with it, then cut
 * to DOSSIER_NOTCH_BOX — 2 px round the piece (639.7–859.9 × 1895.5–
 * 1995.5) — and drawn 1:1 there, its rows above the arch cleared (the
 * master's own page shows there). The pack paints a capture of WotC's oval
 * in the well 5–7 px BELOW where print sets the hologram (DOSSIER_CAPTURE_PX
 * against DOSSIER_STAMP_OVAL_PX): the capture is painted opaque black first
 * (grown 2 px — the well is black round the hologram on print), then the
 * prints' oval plus 2 px cut clear and the 2 px round it painted black. Our
 * own oval art covers the cut (lib/cards/holo-stamp-art.ts). One piece for
 * every key, the ten pairs' too (the masters and the pair masters are the
 * same page under the arch).
 */
export const DOSSIER_NOTCH_BOX = Object.freeze({ x: 637, y: 1893, width: 226, height: 106 });
/** The stamp's oval, card px: the PRINTS' hologram — lit from 686 to 816
 *  across its middle row and from 1921 to 1987 down the card's centre on
 *  29 of the 31 stamped MKM prints without the invisible ink (Scryfall PNGs
 *  at 1500 × 2100, every one the same within 1 px; #357 / #362 have rules
 *  ink over the arch and were not read) — 133 × 67 at 685, 1921. */
export const DOSSIER_STAMP_OVAL_PX = Object.freeze({ x: 685, y: 1921, width: 133, height: 67 });
/** The pack's capture in the well, card px (its lit pixels once placed and
 *  downscaled: 684–816 × 1928–1992) — painted black before the cut. */
export const DOSSIER_CAPTURE_PX = Object.freeze({ x: 684, y: 1928, width: 133, height: 65 });
export const DOSSIER_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS].map((k) => [k, `${DOSSIER}/stamp.png`]))),
  placeAt: Object.freeze({ x: 857, y: 2540, width: 295, height: 134 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  shape: Object.freeze({
    size: Object.freeze({ width: DOSSIER_NOTCH_BOX.width, height: DOSSIER_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (DOSSIER_NOTCH_BOX.x / 1500) * 100,
      topPct: (DOSSIER_NOTCH_BOX.y / 2100) * 100,
      widthPct: (DOSSIER_NOTCH_BOX.width / 1500) * 100,
      heightPct: (DOSSIER_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  oval: Object.freeze({
    leftPct: (DOSSIER_STAMP_OVAL_PX.x / 1500) * 100,
    topPct: (DOSSIER_STAMP_OVAL_PX.y / 2100) * 100,
    widthPct: (DOSSIER_STAMP_OVAL_PX.width / 1500) * 100,
    heightPct: (DOSSIER_STAMP_OVAL_PX.height / 2100) * 100,
  }),
  /** The capture's pixels in the notch box: the well's lit pixels (luma >
   *  60) inside the ellipse inscribed in box x 44–182, rows 32–102 — the
   *  capture's own oval (684–816 × 1928–1992 px) and 3 px round it; the
   *  arch's parchment shoulders at the box's top corners lie outside it —
   *  painted black before the cut. */
  capture: Object.freeze({ x0: 44, x1: 182, y0: 32, y1: 102, minLuma: 60, oval: true }),
  /** The piece's rows above the arch (card rows 1893–1905; the arch's
   *  anti-aliased top starts on 1907) are the master's own page — the
   *  pack's parchment there is within 3 levels of the masters' — and are
   *  cleared: the downscale rang at the piece's top edge (row 1896 read
   *  255,255,244, a light line across the page). */
  clearAboveY: 1906,
});

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild, wave 2): the Doctor Who TARDIS showcase
// (`tardis`; WHO #535–564, their serialized twins #552z–564z and their
// surge-foil twins #1126–1155 — 73 printings, every one single-faced and
// borderless on the 2015 frame, every one a creature but #551 / #1142 TARDIS
// (an artifact Vehicle), each with the Universes Beyond triangle stamp —
// Scryfall 2026-10-28) from Card Conjurer's 'TARDIS' pack (packTARDIS.js,
// `img/frames/tardis/`, 1500 × 2100 NATIVE: nothing is resampled). An
// ADDITION: a new template, no stored card sits on it. Self-contained: the
// template and its stamp notch read only the constants below.
//   • masters: the pack's frames — w u b r g, m (gold: three colours or
//     more) and `c` = the pack's 'Artifact Frame' (tardis/a.png, the steel
//     stripe): the pack's Land frame 404s in the tree and it draws no
//     colourless one; the run's two colourless printings are artifacts
//     (#550 Cyberman Patrol, #551 TARDIS), and print gives them the steel.
//     Each master is the frame WITH the pack's 'Legendary Crown'
//     (tardis/crowns/<k>.png, 1270 × 450 at its bounds 115 / 45, 1:1) —
//     the angled brace under the title bar at the window's top corners, its
//     wedge in the card's colour: print draws it on EVERY printing of the
//     run, legendary or not (#538 Dalek Squadron, #549 Weeping Angel, #550
//     Cyberman Patrol carry it as the legends do), so it is the frame's own
//     drawing here, not an opt-in crown. (The one exception is #551 / #1142
//     TARDIS, whose art — the police box's open doors — fills the window
//     past the brace; a card is drawn on the frame as the rest of the run
//     prints it.)
//   • the ten two-colour PAIR masters (the "split" dress, opt-in per card):
//     print draws a two-colour card's left stripe and wedge in its first
//     colour and the right ones in its second (pair order; #541–545, #547–
//     549, #552–564 — 21 of the 30 base printings). The masters differ only
//     on the stripes and wedges (x 61–346 and 1156–1439, measured on all
//     seven), so the pair is the two masters lerped across TARDIS_PAIR_RAMP,
//     a span of identical pixels.
//   • a real black border at the top and the bottom (0,0,0 on the pack and on
//     print), cut at the one card corner; the police box's blue sides run to
//     the left and right edges as print draws them (borderless: the edge
//     contract's `design`).
//   • plates: the pack's one P/T box (pt.png, 299 × 173 at its ptBounds
//     1133 / 1850, 1:1) under every key.
//   • tones (the ring's one rule: raw scan medians, a region toned only
//     where ≥ 9 levels off — TARDIS_PRINT_TONES): each stripe's body and
//     light strip (the steel body aside) and every wedge (the steel one
//     aside) are toned; the blue box, the bars and the plate are within 8
//     levels, as drawn.
//   • geometry kept as drawn: the run is WotC's digital file (its black reads
//     0,0,0 and its blue the pack's within 7 levels), and the pack is that
//     drawing at the same size — the bars, box, plate and stamp housing sit
//     within 2–3 px of print, all of it one shift of the scans' crop — so
//     nothing is re-cut.
// ---------------------------------------------------------------------------
export const TARDIS = "img/frames/tardis";
const TARDIS_PACK = "packTARDIS.js 'TARDIS' (the Doctor Who TARDIS showcase; groupShowcase-5.js 'TARDIS (WHO)')";
/** A colour key's pack file: `c` draws the pack's artifact frame. */
const tardisFile = (dir, k) => `${TARDIS}/${dir}${k === "c" ? "a" : k}.png`;
/** The pack's crown at its bounds (115 / 45, 1270 × 450 of the 1500 × 2100
 *  card: 1:1). */
export const TARDIS_CROWN_AT = Object.freeze({ leftPct: (115 / 1500) * 100, topPct: (45 / 2100) * 100, widthPct: (1270 / 1500) * 100, heightPct: (450 / 2100) * 100 });
/**
 * The two-colour split, % of the card's width: any span between the
 * masters' last coloured column on the left (346 px, the left wedge's tip)
 * and their first on the right (1156 px) draws the same pixels — print
 * gives the left stripe and wedge the pair's first colour and the right
 * ones its second, with nothing coloured between. The ramp is the standard
 * band's 45 → 55, inside that span.
 */
export const TARDIS_PAIR_RAMP = Object.freeze([45, 55]);
/**
 * The pack's colours against print by the ring's one rule (raw scan medians
 * over the run's 30 base printings, WHO #535–564 — the serialized and
 * surge-foil twins are the same frame under a foil, not read; Scryfall PNGs at 1500 ×
 * 2100; a region ≥ 9 levels off on a channel is toned). Each print is read
 * REGISTERED on the pack's drawing (the scans sit 3 px right of it and 2 px
 * higher at the top, 1 px lower at the box: the best fit of the frame's
 * opaque pixels band by band), so a thin region's interior is its own on
 * both. The regions are interiors, read per side with the side's colour (a
 * pair's left with its first colour, its right with its second):
 *   • the stripe's BODY (down both sides of the box, x 62–78 / 1421–1437:
 *     the pixels where the colour's frame file differs from the blue one —
 *     the white one for the blue and steel files — darker than the stripe's
 *     light strip, eroded 2 px across and 4 down): w 176,171,165 →
 *     206,190,155 (30 off), u 6,103,154 → 0,101,166 (12), b 44,39,40 →
 *     61,67,77 (37), r 131,16,6 → 133,33,26 (20), g 16,91,11 → 21,92,44
 *     (33), gold 175,132,51 → 182,127,25 (26) — TONED; the steel
 *     71,113,135 → 72,113,140 (5): as drawn;
 *   • the stripe's LIGHT strip (its 5 px highlight column, x 79–84 /
 *     1430–1435: the same pixels lighter than the body, eroded 1 px across
 *     and 4 down — the pack draws it as the colour paled toward white, print
 *     as the colour lit): w 241,236,230 → 250,243,226 (9), u 163,207,231 →
 *     0,155,218 (163), b 117,112,113 → 117,121,127 (14), r 198,91,81 →
 *     212,43,41 (48), g 91,161,86 → 93,165,67 (19), gold 239,199,122 →
 *     249,217,41 (81), the steel 175,217,239 → 196,214,228 (21) — TONED
 *     (one gain on the whole stripe turned the red's and green's light
 *     strips lilac and sky blue: their blue channel × 4.5 / × 4);
 *   • the wedge (the brace's colour, x 115–346 / 1156–1384, rows 264–298,
 *     eroded 4 px; #551's left out, its art covers them): w 209,203,195 →
 *     195,180,146 (49), u 5,94,140 → 0,96,157 (17), b 54,48,49 → 64,70,80
 *     (31), r 156,19,7 → 126,32,25 (30), g 19,109,13 → 18,86,41 (28), gold
 *     209,157,60 → 172,120,25 (37) — TONED; the steel 62,104,126 →
 *     69,108,133 (7, #550 alone): as drawn;
 *   • the box's blue panels (780–1100 × 1700–1830): 3,39,85 → 0,40,78 (7);
 *     the sides' blue (18–52 × 500–1000): 5,70,126 → 0,65,120 (6); the
 *     title bar 1,1,1 → 0,0,0, the type bar 0,0,0 → 2,3,3; the P/T box's
 *     blue rim (the plate's pixels with blue > 80, eroded 2 px) 7,70,125 →
 *     0,63,117 (8) — as drawn.
 * Through toneSourceRegions: a per-channel gain at the region's tone, fading
 * to the neutral (luma) gain toward white.
 */
export const TARDIS_PRINT_TONES = Object.freeze({
  stripe: Object.freeze({
    w: Object.freeze({ from: [176, 171, 165], to: [206, 190, 155] }),
    u: Object.freeze({ from: [6, 103, 154], to: [0, 101, 166] }),
    b: Object.freeze({ from: [44, 39, 40], to: [61, 67, 77] }),
    r: Object.freeze({ from: [131, 16, 6], to: [133, 33, 26] }),
    g: Object.freeze({ from: [16, 91, 11], to: [21, 92, 44] }),
    m: Object.freeze({ from: [175, 132, 51], to: [182, 127, 25] }),
  }),
  stripeLight: Object.freeze({
    w: Object.freeze({ from: [241, 236, 230], to: [250, 243, 226] }),
    u: Object.freeze({ from: [163, 207, 231], to: [0, 155, 218] }),
    b: Object.freeze({ from: [117, 112, 113], to: [117, 121, 127] }),
    r: Object.freeze({ from: [198, 91, 81], to: [212, 43, 41] }),
    g: Object.freeze({ from: [91, 161, 86], to: [93, 165, 67] }),
    m: Object.freeze({ from: [239, 199, 122], to: [249, 217, 41] }),
    a: Object.freeze({ from: [175, 217, 239], to: [196, 214, 228] }),
  }),
  wedge: Object.freeze({
    w: Object.freeze({ from: [209, 203, 195], to: [195, 180, 146] }),
    u: Object.freeze({ from: [5, 94, 140], to: [0, 96, 157] }),
    b: Object.freeze({ from: [54, 48, 49], to: [64, 70, 80] }),
    r: Object.freeze({ from: [156, 19, 7], to: [126, 32, 25] }),
    g: Object.freeze({ from: [19, 109, 13], to: [18, 86, 41] }),
    m: Object.freeze({ from: [209, 157, 60], to: [172, 120, 25] }),
  }),
});
/** The stripe / wedge region: full coverage where the file differs from the
 *  pack's blue file of its kind (the white one, for the blue and the steel
 *  files) by ≥ `full` levels (max channel), none at ≤ `none`. */
export const TARDIS_ACCENT_DIFF = Object.freeze({ full: 40, none: 16 });
/** The stripe's body / light split: the Rec. 601 luma between the body's and
 *  the light strip's (pack medians: w 174 / 237, u 79 / 196, b 41 / 114, r
 *  51 / 124, g 59 / 132, gold 140 / 205, steel 105 / 205), the coverage
 *  ramping across ± TARDIS_STRIPE_SPLIT_HALF — the body's share below it,
 *  the light strip's above. */
export const TARDIS_STRIPE_SPLIT = Object.freeze({ w: 210, u: 138, b: 76, r: 85, g: 95, m: 172, a: 157 });
export const TARDIS_STRIPE_SPLIT_HALF = 15;
/** The blue file a TARDIS file's accent is read against (its own colour's
 *  pixels are those that differ from it). */
const tardisAccentRef = (dir, key) => `${TARDIS}/${dir}${key === "u" || key === "a" ? "w" : "u"}.png`;
/** A frame file's tone entry: its stripe's body and light strip. */
function tardisFrameTone(key) {
  const diff = {};
  const tones = {};
  const split = TARDIS_STRIPE_SPLIT[key];
  for (const [region, side] of [["stripe", "below"], ["stripeLight", "above"]]) {
    if (!TARDIS_PRINT_TONES[region][key]) continue;
    diff[region] = Object.freeze({ file: tardisAccentRef("", key), ...TARDIS_ACCENT_DIFF, lumaSplit: Object.freeze({ split, half: TARDIS_STRIPE_SPLIT_HALF, side }) });
    tones[region] = TARDIS_PRINT_TONES[region][key];
  }
  return Object.freeze({ diff: Object.freeze(diff), tones: Object.freeze(tones), table: `TARDIS_PRINT_TONES (${key})` });
}
/** The TARDIS pack's toned files: every frame file (its stripe; the steel
 *  file its light strip alone) and every crown but the steel one (its
 *  wedges). */
export const TARDIS_SOURCE_TONES = Object.freeze(
  Object.fromEntries([
    ...["w", "u", "b", "r", "g", "m", "a"].map((k) => [`${TARDIS}/${k}.png`, tardisFrameTone(k)]),
    ...Object.keys(TARDIS_PRINT_TONES.wedge).map((k) => [
      `${TARDIS}/crowns/${k}.png`,
      Object.freeze({
        diff: Object.freeze({ wedge: Object.freeze({ file: tardisAccentRef("crowns/", k), ...TARDIS_ACCENT_DIFF }) }),
        tones: Object.freeze({ wedge: TARDIS_PRINT_TONES.wedge[k] }),
        table: `TARDIS_PRINT_TONES.wedge.${k}`,
      }),
    ]),
  ]),
);
const TARDIS_PT = Object.freeze(perColor(() => `${TARDIS}/pt.png`));
/** A key's master: the frame and its crown at the crown's bounds, as every
 *  print of the run draws them. */
const tardisMasterLayers = (k) => [layer(tardisFile("", k)), placed(tardisFile("crowns/", k), TARDIS_CROWN_AT)];
/** A pair's master: the two frames and the two crowns lerped across
 *  TARDIS_PAIR_RAMP. */
function tardisPairLayers(pair) {
  const [a, b] = pairSides(pair);
  return [
    { src: tardisFile("", a), right: tardisFile("", b), ramp: [...TARDIS_PAIR_RAMP] },
    placed(tardisFile("crowns/", a), TARDIS_CROWN_AT, { right: tardisFile("crowns/", b), ramp: [...TARDIS_PAIR_RAMP] }),
  ];
}
const TARDIS_NOTES = [
  "w u b r g m = the pack's colour frames (tardis/<k>.png, 1500x2100 NATIVE — no resample), each with the pack's 'Legendary Crown' (tardis/crowns/<k>.png, 1270x450) at its bounds 115/45 px, 1:1 — the angled brace under the title bar at the window's top corners, its wedge in the card's colour, which print draws on EVERY printing of the run, legendary or not (WHO #538 Dalek Squadron, #549 Weeping Angel, #550 Cyberman Patrol as the legends do): the frame's own drawing on this showcase, not an opt-in crown",
  "c = the pack's 'Artifact Frame' and crown (tardis/a.png, crowns/a.png, the steel stripe and wedge): the pack draws no colourless frame (and its Land frame and crown 404 in the tree); the run's two colourless printings are artifacts that print the steel (WHO #550 Cyberman Patrol, #551 TARDIS)",
  `the ten pairs (wu wb ub ur br bg rg rw gw gu, the "split" dress) = the pair's two frames and two crowns lerped across ${TARDIS_PAIR_RAMP[0]} → ${TARDIS_PAIR_RAMP[1]} %W (scripts/lib/pair-ramp.mjs blendPair): print draws a two-colour card's left stripe and wedge in its first colour and the right ones in its second (WHO #541–545, #547–549, #552–564); the masters differ only on x 61–346 and 1156–1439, so the ramp crosses identical pixels`,
  "a real black border at the top and the bottom (0,0,0 on the pack and on print), cut at the one card corner; the police box's blue sides run to the left and right edges (borderless — the edge contract's design), as print draws them",
  "plates = the pack's one 'Power/Toughness' box (tardis/pt.png, 299x173 at its ptBounds 1133/1850 px, 1:1) under every key",
  "toned onto the prints by one rule, the ring's (raw scan medians over WHO #535–564, each print registered on the pack's drawing, a region ≥ 9 levels off is toned — TARDIS_PRINT_TONES through TARDIS_SOURCE_TONES, recorded under sourceTones), as each FILE loads, so the masters and pairs drawn from it agree: each stripe's body and its light strip (the pixels where the frame file differs from the blue one — the white one for the blue and steel files — split by luma; the steel body is within 5 levels and stays as drawn) and every crown's wedge but the steel one (within 7); the box, the bars and the P/T box are within 8 levels and stay as drawn",
  "geometry as drawn: the pack is print's drawing at print's size — the bars, the box, the plate and the stamp housing sit within 2–3 px of the scans (one shift, the scans' crop) — so nothing is re-cut",
];
/**
 * The TARDIS showcase's triangle stamp notch (TODO 4.11): the pack's one
 * 'Gold Holo Stamp' (`tardis/stamp.png`, 176 × 80 at its stampBounds 662 /
 * 1909: a black trapezoid over the box's foot round the stamp) — 1:1 at HD,
 * no resample — cut to TARDIS_NOTCH_BOX: 1 px round the piece and 9 px past
 * its foot, so the Universes Beyond hole (apex 1992.5, lib/cards/holo-stamp.ts
 * UB_STAMP_HOLE — the run's prints set the stamp there: 686–816 px wide at
 * row 1925, 708–793 at 1950, the apex on 1990–1991, every one) and its ring
 * fit. The pack paints a capture of WotC's hologram in the trapezoid (its
 * triangle 693–806 × 1922–1985 px, inside the hole's cut — the rounded hole
 * reaches up to 1918): every lit pixel of it is painted opaque black first
 * (grown 1 px: belt and braces, the importer holds it), then the hole plus
 * 2 px cut clear and the 2 px round it painted black. Our own
 * triangle art covers the cut (lib/cards/holo-stamp-art.ts). One piece under
 * every key, the ten pairs' too (every master is the same box under it).
 */
export const TARDIS_NOTCH_BOX = Object.freeze({ x: 661, y: 1908, width: 178, height: 90 });
export const TARDIS_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS].map((k) => [k, `${TARDIS}/stamp.png`]))),
  placeAt: Object.freeze({ x: 662, y: 1909, width: 176, height: 80 }),
  compositeSize: Object.freeze({ width: 1500, height: 2100 }),
  shape: Object.freeze({
    size: Object.freeze({ width: TARDIS_NOTCH_BOX.width, height: TARDIS_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (TARDIS_NOTCH_BOX.x / 1500) * 100,
      topPct: (TARDIS_NOTCH_BOX.y / 2100) * 100,
      widthPct: (TARDIS_NOTCH_BOX.width / 1500) * 100,
      heightPct: (TARDIS_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  /** The capture's pixels in the notch box: the trapezoid's lit pixels (luma
   *  > 40) on box x 27–150, rows 10–82 — the pack's triangle (693–806 ×
   *  1922–1985 px) and 4 px round it. */
  capture: Object.freeze({ x0: 27, x1: 150, y0: 10, y1: 82, minLuma: 40 }),
});

// ---------------------------------------------------------------------------
// TODO 4.61: the RAVNICA CITY showcase (`ravnicacity`; Scryfall's
// `ravnicacity` promo type) from Card Conjurer's 'Ravnica City (MOM)' pack
// (packRavnica.js, `img/frames/ravnica/`, 1500 × 2100 NATIVE: nothing is
// resampled). An ADDITION: a new template, no stored card sits on it.
// Self-contained: the template, its crown band and its stamp notch read only
// the constants below.
//
// Printings (Scryfall 2026-12-01): Multiverse Legends' five Ravnica legends
// ×3 (MUL #35, #45, #46, #53, #61, their halo-foil twins #165, #175, #176,
// #183, #191 and the serialized "z" printings), March of the Machine #303
// Borborygmos and Fblthp, The Aftermath #90 / #219 Niv-Mizzet, Supreme, and
// Murders at Karlov Manor #317–323 with their serialized twins (#317z keeps
// the promo type, #318z–#323z drop it) — 32 printings, every one a
// black-bordered LEGENDARY CREATURE on the 2015 frame, every one two colours
// or more (rw, br ×3, wb ×2, ub, gw, gu; Niv-Mizzet ×3 five colours,
// Borborygmos three).
//
// Measured on the prints first (Scryfall PNGs at 1500 × 2100; the plain
// printings, the foil twins' scans left out — their foil noise):
//   • GEOMETRY: print IS the pack's drawing. Each print registered on the
//     pack's master by an affine per axis (gradient match on 8 vertical and
//     6 horizontal frame patches: the pillars at four heights a side, the
//     title and type bars, the box's foot) leaves every patch within 1.5 px
//     — the residual of a uniform scan scale (MUL / MOM / MAT 2023 scans
//     ×1.0062–1.0068 tall, MKM 2024's ×0.9983), never a part drawn apart.
//     MKM's run is the same drawing as MUL's: nothing is re-cut;
//   • the TWO-COLOUR SPLIT: print draws a two-colour card's coloured pieces
//     — the bars' rims, the towers' and domes' roofs, the pillars' crests,
//     the crown, the P/T plate's gems — in its first colour on the left and
//     its second on the right (pair order, all 10 two-colour printings), the
//     bars' rims ramping 10 / 50 / 90 % at 45.3 / 51.8 / 57.2 %W (medians
//     over 4 rims × 10 prints; each rim column projected between the rim's
//     own left- and right-end colours, smoothed over 15 px) — RAVNICA_PAIR_RAMP;
//     the crown's dome splits HARD down its cream centre rib
//     (RAVNICA_CROWN_RAMP);
//   • the BARS AND THE BOX are ONE parchment for every colour: print's title
//     and type bars read 224,196,136 / 220,196,145 and its box 213,204,190
//     on every printing, gold and two-colour alike (the halves of a
//     blue-black Lazav as beige as a gold Niv-Mizzet's) — the pack's GOLD
//     file's bars within 4 levels of print — where the pack tints them per
//     colour (blue bars on u.png, pink on r.png …: Card Conjurer's own, no
//     printing wears them). So every master's title bar, type bar and text
//     box is m.png's, through the pack's own inner masks (RAVNICA_FILL_MASKS);
//   • the P/T PLATE's face is the gold plate's beige on every print (the
//     pack tints it per colour too); only its four gems take the colour —
//     so every plate is pt/m.png with the colour's gems laid in through the
//     pack's own Highlights masks (RAVNICA_PLATE_GEMS);
//   • TONES: the ring's one rule — raw scan medians on the recipe's own
//     regions, a region ≥ 9 levels off is toned (RAVNICA_PRINT_TONES), as
//     each FILE loads.
// ---------------------------------------------------------------------------
export const RAVNICA = "img/frames/ravnica";
const RAVNICA_PACK = "packRavnica.js 'Ravnica City (MOM)' (the Ravnica City showcase of Multiverse Legends, March of the Machine, The Aftermath and Murders at Karlov Manor; Card Conjurer's showcase group)";
/** A colour key's pack file: w u b r g m, `a` the pack's 'Artifact Frame',
 *  `c` its 'Colorless Frame'. */
export const ravnicaFile = (dir, k) => `${RAVNICA}/${dir}${k}.png`;
/** The pack's inner masks the bars' and the box's parchment is laid through
 *  (packRavnica.js: Title, Type, Rules). */
export const RAVNICA_FILL_MASKS = Object.freeze({
  title: `${RAVNICA}/maskTitleInner.png`,
  type: `${RAVNICA}/maskTypeInner.png`,
  rules: `${RAVNICA}/maskRules.png`,
});
/** The two-colour split, % of the card's width (scripts/lib/pair-ramp.mjs
 *  blendPair, linear): print's rims cross 10 / 50 / 90 % at 45.3 / 51.8 /
 *  57.2 %W → 44 → 58.5 (45.45 / 51.25 / 57.05). */
export const RAVNICA_PAIR_RAMP = Object.freeze([44, 58.5]);
/** The crown's split: HARD down the dome's cream centre rib (746–752 px on
 *  the crown's row 50, the same cream in every colour's crown), as every
 *  two-colour print splits it — the 6 px ramp lies on the rib. */
export const RAVNICA_CROWN_RAMP = Object.freeze([49.75, 50.15]);
/**
 * The pack's colours against print (the ring's rule: raw scan medians, a
 * region ≥ 9 levels off is toned; Scryfall PNGs at 1500 × 2100, each print
 * registered on the pack by its affine; a two-colour print's first colour
 * read on x < 560, its second on x > 940; the 14 plain printings — n = the
 * halves read). Regions, as the recipe draws them (RAVNICA_SOURCE_TONES):
 *   • `rim` — the rims of the bars and the box: where the colour's file
 *     differs from c.png (16 → 40 levels, max channel) on the title bar's
 *     rows 80–239, the type bar's 1160–1321 and the box's from 1322 down,
 *     each bar's and the box's inner mask left out (the parchment);
 *   • `accent` — the towers', domes', roofs' and crests' colour along the
 *     window: the same difference on rows 240–1159;
 *   • `rules` — m.png's text box through the pack's Rules mask (the bars
 *     through Title / Type read 224,197,140 / 221,195,145 against print's
 *     224,196,136 / 220,196,145, n 14: as drawn);
 *   • `crown` — where crowns/<k>.png differs from the reference crown (u.png
 *     for w, w.png for the rest; 16 → 40);
 *   • `gems` — pt/<k>.png through the Highlights masks (the plate's face,
 *     pt/m.png, reads 227,208,162 against print's 224,203,159: as drawn).
 * Medians (file → print, q1–q3 of the prints):
 *   w  rim 209,203,196 → 227,219,206 (217–231) · accent 194,188,180 vs
 *      189,181,175 (as drawn) · crown 198,192,184 → 207,200,191 · gems
 *      218,217,216 → 212,209,201 (n 5)
 *   u  rim 40,91,164 → 52,94,156 · accent 38,85,151 → 77,94,143 · crown
 *      40,89,157 → 58,90,147 · gems 32,71,126 → 62,102,162 (n 2)
 *   b  rim 83,75,80 → 68,64,72 · accent 77,69,71 vs 70,62,71 (as drawn) ·
 *      crown 82,74,77 → 60,55,64 · gems 88,78,77 → 85,83,90 (n 6)
 *   r  rim 176,52,20 → 164,35,37 · accent 141,43,24 → 140,51,50 · crown
 *      166,49,22 → 149,42,41 · gems 197,65,26 → 163,50,50 (n 5)
 *   g  rim 30,101,20 → 68,116,58 · accent 25,82,25 → 70,103,65 · crown
 *      29,90,22 → 59,96,56 · gems 32,121,26 → 80,132,65 (n 2)
 *   m  rim 201,163,56 → 185,150,50 · accent 174,136,69 → 164,126,59 ·
 *      crown 176,136,62 → 161,126,54 · gems 216,193,73 → 188,174,68 · rules
 *      222,214,204 → 213,204,190 (n 8; rules n 14)
 * The artifact (`a`) and colourless (`c`) files have no print (no artifact
 * or colourless card of the run): as drawn.
 */
export const RAVNICA_PRINT_TONES = Object.freeze({
  frame: Object.freeze({
    w: Object.freeze({ rim: Object.freeze({ from: [209, 203, 196], to: [227, 219, 206] }) }),
    u: Object.freeze({ rim: Object.freeze({ from: [40, 91, 164], to: [52, 94, 156] }), accent: Object.freeze({ from: [38, 85, 151], to: [77, 94, 143] }) }),
    b: Object.freeze({ rim: Object.freeze({ from: [83, 75, 80], to: [68, 64, 72] }) }),
    r: Object.freeze({ rim: Object.freeze({ from: [176, 52, 20], to: [164, 35, 37] }), accent: Object.freeze({ from: [141, 43, 24], to: [140, 51, 50] }) }),
    g: Object.freeze({ rim: Object.freeze({ from: [30, 101, 20], to: [68, 116, 58] }), accent: Object.freeze({ from: [25, 82, 25], to: [70, 103, 65] }) }),
    m: Object.freeze({
      rim: Object.freeze({ from: [201, 163, 56], to: [185, 150, 50] }),
      accent: Object.freeze({ from: [174, 136, 69], to: [164, 126, 59] }),
      rules: Object.freeze({ from: [222, 214, 204], to: [213, 204, 190] }),
    }),
  }),
  crown: Object.freeze({
    w: Object.freeze({ from: [198, 192, 184], to: [207, 200, 191] }),
    u: Object.freeze({ from: [40, 89, 157], to: [58, 90, 147] }),
    b: Object.freeze({ from: [82, 74, 77], to: [60, 55, 64] }),
    r: Object.freeze({ from: [166, 49, 22], to: [149, 42, 41] }),
    g: Object.freeze({ from: [29, 90, 22], to: [59, 96, 56] }),
    m: Object.freeze({ from: [176, 136, 62], to: [161, 126, 54] }),
  }),
  gems: Object.freeze({
    w: Object.freeze({ from: [218, 217, 216], to: [212, 209, 201] }),
    u: Object.freeze({ from: [32, 71, 126], to: [62, 102, 162] }),
    b: Object.freeze({ from: [88, 78, 77], to: [85, 83, 90] }),
    r: Object.freeze({ from: [197, 65, 26], to: [163, 50, 50] }),
    g: Object.freeze({ from: [32, 121, 26], to: [80, 132, 65] }),
    m: Object.freeze({ from: [216, 193, 73], to: [188, 174, 68] }),
  }),
});
/** A colour piece of a frame or crown file: where it differs from the
 *  reference file by `none` → `full` levels (max channel). */
export const RAVNICA_COLOUR_DIFF = Object.freeze({ full: 40, none: 16 });
/** The rims' rows — the title bar's, the type bar's and the box's (each
 *  with its inner mask left out: the parchment); the window's rows between
 *  are `accent` (the towers, domes and crests). */
export const RAVNICA_RIM_ROWS = Object.freeze({ title: Object.freeze([80, 240]), type: Object.freeze([1160, 1322]), box: Object.freeze([1322, 2100]) });
const ravnicaFrameTone = (k) => {
  const t = RAVNICA_PRINT_TONES.frame[k];
  if (!t) return null;
  const geom = {};
  const tones = {};
  const clip = {};
  const masks = {};
  const piece = (rows) => Object.freeze({ a: ravnicaFile("", k), b: ravnicaFile("", "c"), ...RAVNICA_COLOUR_DIFF, rows: Object.freeze([...rows]) });
  if (t.rim) {
    for (const [region, rows, mask] of [
      ["rimTitle", RAVNICA_RIM_ROWS.title, RAVNICA_FILL_MASKS.title],
      ["rimType", RAVNICA_RIM_ROWS.type, RAVNICA_FILL_MASKS.type],
      ["rimBox", RAVNICA_RIM_ROWS.box, RAVNICA_FILL_MASKS.rules],
    ]) {
      geom[region] = piece(rows);
      clip[region] = Object.freeze({ notMask: mask });
      tones[region] = t.rim;
    }
  }
  if (t.accent) {
    geom.accent = piece([RAVNICA_RIM_ROWS.title[1], RAVNICA_RIM_ROWS.type[0]]);
    tones.accent = t.accent;
  }
  if (t.rules) {
    masks.rules = RAVNICA_FILL_MASKS.rules;
    tones.rules = t.rules;
  }
  return Object.freeze({
    ...(Object.keys(masks).length ? { masks: Object.freeze(masks) } : {}),
    ...(Object.keys(geom).length ? { geom: Object.freeze(geom) } : {}),
    ...(Object.keys(clip).length ? { clip: Object.freeze(clip) } : {}),
    tones: Object.freeze(tones),
    table: `RAVNICA_PRINT_TONES.frame.${k}`,
  });
};
/** The P/T plate's place on the card (packRavnica.js ptBounds 1152 / 1855,
 *  287 × 145 — the file's own size, 1:1). */
export const RAVNICA_PT_AT = Object.freeze({ x: 1152, y: 1855, width: 287, height: 145 });
/** The pack's two gem masks (packRavnica.js ptMasks 'Highlights (Left)' /
 *  '(Right)'), card-sized: the plate's four gems. */
export const RAVNICA_GEM_MASKS = Object.freeze([`${RAVNICA}/pt/highlightsLeft.png`, `${RAVNICA}/pt/highlightsRight.png`]);
export const RAVNICA_SOURCE_TONES = Object.freeze({
  ...Object.fromEntries(
    ["w", "u", "b", "r", "g", "m"].flatMap((k) => {
      const frame = ravnicaFrameTone(k);
      return [
        ...(frame ? [[ravnicaFile("", k), frame]] : []),
        [
          ravnicaFile("crowns/", k),
          Object.freeze({
            diff: Object.freeze({ crown: Object.freeze({ file: ravnicaFile("crowns/", k === "w" ? "u" : "w"), ...RAVNICA_COLOUR_DIFF }) }),
            tones: Object.freeze({ crown: RAVNICA_PRINT_TONES.crown[k] }),
            table: `RAVNICA_PRINT_TONES.crown.${k}`,
          }),
        ],
        [
          ravnicaFile("pt/", k),
          Object.freeze({
            masks: Object.freeze({ gemsLeft: RAVNICA_GEM_MASKS[0], gemsRight: RAVNICA_GEM_MASKS[1] }),
            maskAt: Object.freeze({ x: RAVNICA_PT_AT.x, y: RAVNICA_PT_AT.y }),
            tones: Object.freeze({ gemsLeft: RAVNICA_PRINT_TONES.gems[k], gemsRight: RAVNICA_PRINT_TONES.gems[k] }),
            table: `RAVNICA_PRINT_TONES.gems.${k}`,
          }),
        ],
      ];
    }),
  ),
});
/** Every master's parchment: m.png laid over the colour's frame through the
 *  pack's inner Title, Type and Rules masks (the pixels REPLACE the
 *  colour's tinted bars and box). */
const ravnicaFills = () => [
  replacing(ravnicaFile("", "m"), RAVNICA_FILL_MASKS.title),
  replacing(ravnicaFile("", "m"), RAVNICA_FILL_MASKS.type),
  replacing(ravnicaFile("", "m"), RAVNICA_FILL_MASKS.rules),
];
/** A master's layers: the colour's file (a pair's two lerped across
 *  RAVNICA_PAIR_RAMP), then the gold file's parchment (m.png is its own). */
export function ravnicaMasterLayers(key) {
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [{ src: ravnicaFile("", a), right: ravnicaFile("", b), ramp: [...RAVNICA_PAIR_RAMP] }, ...ravnicaFills()];
  }
  if (!["w", "u", "b", "r", "g", "m", "c", "a"].includes(key)) throw new Error(`ravnicaMasterLayers: no master for key ${key}`);
  return key === "m" ? [layer(ravnicaFile("", "m"))] : [layer(ravnicaFile("", key)), ...ravnicaFills()];
}
/** The plates: pt/m.png (the beige face every print wears) with the colour
 *  plate's gems laid in through the Highlights masks; `c` the colourless
 *  plate's gems, `a` the artifact's. The gold plate is the file itself. The
 *  plate follows the master drawn (the profile's artifactPlateKeys beside
 *  its artifactMasterKeys — plateKeyFor): a colourless artifact paints `a`
 *  on the artifact master, any other colourless card `c` on the colourless
 *  one. */
export const RAVNICA_PT = Object.freeze({ ...perColor(() => ravnicaFile("pt/", "m")), a: ravnicaFile("pt/", "m") });
export const RAVNICA_PLATE_GEMS = Object.freeze(
  Object.fromEntries(
    ["w", "u", "b", "r", "g", "c", "a"].map((k) => [k, Object.freeze({ src: ravnicaFile("pt/", k), masks: RAVNICA_GEM_MASKS, at: RAVNICA_PT_AT })]),
  ),
);
/**
 * A plate with another plate's pixels laid in through card-sized masks
 * (TODO 4.61: the Ravnica City plate's gems): `base` and `layer` are 8-bit
 * RGBA at the plate's own size (`width` × `height`), drawn at `at` on the
 * card; each mask is the card's (`cardWidth` wide), its alpha read at the
 * plate's place, the masks' union (max) the layer's share — every channel
 * lerped base → layer by it. Pure: returns a new buffer.
 */
export function layThroughMasksAt(base, layer, width, height, masks, cardWidth, at) {
  if (base.length !== width * height * 4 || layer.length !== base.length) throw new Error(`layThroughMasksAt: the plates are not ${width}x${height} RGBA`);
  const out = Buffer.from(base);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const m = (at.y + y) * cardWidth + at.x + x;
      let share = 0;
      for (const mask of masks) share = Math.max(share, mask[m * 4 + 3] / 255);
      if (share === 0) continue;
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c += 1) out[o + c] = Math.round(base[o + c] + (layer[o + c] - base[o + c]) * share);
    }
  }
  return out;
}
const RAVNICA_NOTES = [
  "w u b r g = the pack's colour frames (ravnica/<k>.png, 1500x2100 NATIVE — no resample) with the GOLD file's title bar, type bar and text box laid over them through the pack's inner masks (maskTitleInner / maskTypeInner / maskRules, replacing): every Ravnica City print wears one beige parchment whatever its colours (title 224,196,136, type 220,196,145, box 213,204,190 on all 14 plain printings, gold and two-colour alike) where the pack tints them per colour; m = the gold file whole",
  "a = the pack's 'Artifact Frame' (ravnica/a.png): the master a colourless ARTIFACT paints (FrameProfile.artifactMasterKeys { c: 'a' }); c = the pack's 'Colorless Frame' (ravnica/c.png) — each with the gold parchment. The run prints neither (every printing is a two-, three- or five-colour legend): the colour pieces as drawn",
  `the ten pairs (wu wb ub ur br bg rg rw gw gu, the "split" dress, opt-in per card like every two-colour dress) = the pair's two colour files lerped across ${RAVNICA_PAIR_RAMP[0]} → ${RAVNICA_PAIR_RAMP[1]} %W (scripts/lib/pair-ramp.mjs blendPair), the gold parchment laid over: print draws a two-colour card's rims, roofs and crests in its first colour on the left and its second on the right, the rims crossing 10 / 50 / 90 % at 45.3 / 51.8 / 57.2 %W (4 rims × 10 two-colour prints) — the pack's own 'Right Half' replacement mask (ravnica/maskRight.png, 41 → 60 %W) is wider than print and is not read`,
  "a real black border all round, cut at the one card corner (print's border is black on every scan)",
  `plates = the gold plate (ravnica/pt/m.png, 287x145 at its ptBounds ${RAVNICA_PT_AT.x}/${RAVNICA_PT_AT.y} px, 1:1) — the beige face every print wears — with the colour plate's four gems laid in through the pack's Highlights masks (pt/highlightsLeft.png + pt/highlightsRight.png, at the plate's place); m = the gold plate whole; c / a the colourless and artifact plates' gems (no print) — the plate follows the master drawn (the profile's artifactPlateKeys beside artifactMasterKeys): a colourless artifact paints a, any other colourless card c. A two-colour card drawn as its pair master paints the gold plate (plateKeyFor): print sets its first colour's gems left and its second's right — not built`,
  "toned onto the prints by the ring's rule (raw scan medians on the recipe's own regions, each print registered on the pack's drawing, a region ≥ 9 levels off is toned — RAVNICA_PRINT_TONES through RAVNICA_SOURCE_TONES, recorded under sourceTones), as each FILE loads, so the masters, pairs, crowns and plates drawn from it agree: every colour's rims (the bars' and the box's, their parchment left out), the towers' and domes' colour of u r g and gold (w and b within 7: as drawn), the gold box, every colour's crown and every colour's gems; the bars, the gold plate's face, the stone and the border within 5 levels, as drawn",
  "geometry as drawn: print IS the pack's drawing (each print's affine registration onto the pack leaves every frame patch within 1.5 px; MKM's 2024 run is the same drawing as MUL's) — nothing is re-cut",
];
/**
 * The Ravnica City crown (TODO 4.61): the pack's 'Crown' (`ravnica/crowns/
 * <k>.png`, 1318 × 91 at crownBounds 91 / 0 px, 1:1) — the domed roofline
 * above the title bar every print of the run carries (all 32 are legendary).
 * The file is opaque (RGB): its ornament on the border's black, and its last
 * four rows (87–90) the title bar's rim, which the master draws itself — so
 * the band is cropped to rows 0–86 and the master's own rim (a pair's split
 * across the frame's ramp) shows under it. Keys: the masters' w u b r g m c
 * a and the ten pairs, the first colour's crown left and the second's right
 * across RAVNICA_CROWN_RAMP. Toned as each file loads (RAVNICA_SOURCE_TONES).
 */
export const RAVNICA_CROWN_BAND = Object.freeze({
  source: `${RAVNICA}/crowns`,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", "a", ...TWO_COLOR_PAIRS]),
  crown: Object.freeze({ leftPct: (91 / 1500) * 100, topPct: 0, widthPct: (1318 / 1500) * 100, heightPct: (91 / 2100) * 100 }),
  compositeSize: Object.freeze({ width: 1500, height: 2100 }),
  rows: 87,
});
/** The Ravnica City crown band's one layer for a key (a pair's two crowns
 *  lerped across RAVNICA_CROWN_RAMP). */
export function ravnicaCrownLayers(key) {
  if (!RAVNICA_CROWN_BAND.keys.includes(key)) throw new Error(`ravnicaCrownLayers: no crown for key ${key}`);
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [placed(ravnicaFile("crowns/", a), RAVNICA_CROWN_BAND.crown, { right: ravnicaFile("crowns/", b), ramp: [...RAVNICA_CROWN_RAMP] })];
  }
  return [placed(ravnicaFile("crowns/", key), RAVNICA_CROWN_BAND.crown)];
}
/**
 * What the importer checks on the full 1500 × 2100 Ravnica-crown composite
 * (pure): the crown opaque over its bounds' rows 0–86 (x 91–1408: the file
 * is RGB — its ornament on the border's black); clear outside x 91–1408 and
 * below row 90 (the file's own last row), so it never repaints the border's
 * shoulders or the master below the band.
 */
export function ravnicaCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  let minInside = 255;
  let outside = 0;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = buf[(y * width + x) * 4 + 3];
      if (x >= 91 && x <= 1408) minInside = Math.min(minInside, a);
      else outside = Math.max(outside, a);
    }
  }
  const failures = [];
  if (lastAlphaRow > 90) failures.push(`alpha down to row ${lastAlphaRow}, past the crown's last row (90)`);
  if (minInside < 255) failures.push(`the crown is α ${minInside} inside its bounds (x 91–1408, rows 0–${rows - 1}): the file is opaque`);
  if (outside > 0) failures.push(`α ${outside} outside the crown's bounds (x 91–1408)`);
  return { lastAlphaRow, peakRow: 0, failures, summary: `α ≥ ${minInside} inside the bounds, ${outside} outside; the file's rows ${rows}–90 (the title bar's rim) cropped` };
}
/**
 * The Ravnica City OVAL stamp notch (TODO 4.61): the pack's one 'Holo Stamp'
 * (`ravnica/stamp.png`, 187 × 96 at its bounds 656 / 1886, 1:1 — the box's
 * foot arched up round a black well, the arch's top on 1893 px) cut to
 * RAVNICA_NOTCH_BOX: 1 px round the piece and 13 px past its foot, so the
 * prints' oval and its ring fit. The pack paints a capture of WotC's oval in
 * the well (688–813 × 1916–1978 px), 6–11 px ABOVE where print sets it:
 * every lit pixel of it is painted opaque black first (grown 2 px — the well
 * is black round the hologram on print), then the prints' oval plus 2 px cut
 * clear and the 2 px round it painted black. Our own oval art covers the cut
 * (lib/cards/holo-stamp-art.ts). One piece under every key, the ten pairs'
 * too (every master is the same box foot under the arch).
 */
export const RAVNICA_NOTCH_BOX = Object.freeze({ x: 655, y: 1885, width: 189, height: 110 });
/** The stamp's oval, card px: the PRINTS' hologram — lit from 685 to 814 on
 *  its middle row and from 1922/1923 to 1988 down the card's centre on the
 *  seven MKM prints (every one the same within 1 px; the MUL / MOM / MAT
 *  scans' darker holograms agree within their noise) — 130 × 67 at 685,
 *  1922. */
export const RAVNICA_STAMP_OVAL_PX = Object.freeze({ x: 685, y: 1922, width: 130, height: 67 });
/** The pack's capture in the well, card px (686–815 × 1916–1978 lit). */
export const RAVNICA_CAPTURE_PX = Object.freeze({ x: 686, y: 1916, width: 130, height: 63 });
export const RAVNICA_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS].map((k) => [k, `${RAVNICA}/stamp.png`]))),
  placeAt: Object.freeze({ x: 656, y: 1886, width: 187, height: 96 }),
  compositeSize: Object.freeze({ width: 1500, height: 2100 }),
  shape: Object.freeze({
    size: Object.freeze({ width: RAVNICA_NOTCH_BOX.width, height: RAVNICA_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (RAVNICA_NOTCH_BOX.x / 1500) * 100,
      topPct: (RAVNICA_NOTCH_BOX.y / 2100) * 100,
      widthPct: (RAVNICA_NOTCH_BOX.width / 1500) * 100,
      heightPct: (RAVNICA_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  oval: Object.freeze({
    leftPct: (RAVNICA_STAMP_OVAL_PX.x / 1500) * 100,
    topPct: (RAVNICA_STAMP_OVAL_PX.y / 2100) * 100,
    widthPct: (RAVNICA_STAMP_OVAL_PX.width / 1500) * 100,
    heightPct: (RAVNICA_STAMP_OVAL_PX.height / 2100) * 100,
  }),
  /** The capture's pixels in the notch box: the well's lit pixels (luma >
   *  60) inside the ellipse inscribed in box x 27–164, rows 27–98 — the
   *  capture (686–815 × 1916–1978 px) and 4 px round it; the arch's rim,
   *  above and beside it, lies outside the ellipse. */
  capture: Object.freeze({ x0: 27, x1: 164, y0: 27, y1: 98, minLuma: 60, oval: true }),
});

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild, wave 2): the Outlaws of Thunder Junction
// BREAKING NEWS showcase (`breakingnews`; the bonus sheet OTP #1–65, "The
// Prosperity Post" front page) from Card Conjurer's 'Breaking News' pack
// (packBreakingNews.js, `img/frames/breakingNews/`, 2010 × 2814). An
// ADDITION: a new template, no stored card sits on it. Self-contained: the
// template, its crown band and its stamp notch read only the constants
// below.
//   • masters: the pack's frames whole, each downscaled ONCE to 1500 × 2100
//     (Lanczos) — w u b r g, m (gold: three colours or more — OTP #40, #44,
//     #58, #59), `a` the pack's slate 'Artifact Frame' (artifactMasterKeys
//     { c: "a" }: OTP #61–64) and `c` the pack's brown 'Land Frame' (the
//     pack draws no colourless frame; the run's one colourless non-artifact
//     is a land, #65 Dust Bowl, which prints it).
//   • the ten two-colour PAIR masters (the "split" dress, opt-in per card
//     like every two-colour dress): print draws a two-colour card's page —
//     the masthead's wash, the bands' rules, the side bars — in its first
//     colour on the left and its second on the right (pair order; 21 of the
//     run's 65), split through a distressed edge 700–820 px across: the two
//     colour frames lerped across BREAKING_NEWS_PAIR_RAMP (the pack has no
//     two-colour dress of its own).
//   • edges: the page runs to the top and side edges (design: a borderless
//     page, its top corners the pack's paper), and the bottom strip is the
//     pack's own charcoal (64,58,60 on every print, where OTJ's regular
//     black border reads 0,0,0 on the same scans: print's own tone, kept —
//     design, never held dark at the corner).
//   • plates: the pack's P/T 'box' per key (pt/<k>.png, 406 × 200 at its
//     ptBounds 1507 / 2464) — the colourless key the artifact's (the pack
//     draws no land plate; OTP #64 Unlicensed Hearse prints the artifact's).
//   • tones (the ring's one rule: raw scan medians on clean interiors, a
//     region toned only where ≥ 9 levels off — BREAKING_NEWS_PRINT_TONES):
//     every region within 6 levels of print; nothing toned.
//   • geometry kept as drawn: print is the pack's drawing (the bands' rules
//     and the strip's top within 0.22 % of the height, the scans' own
//     63 × 88 mm aspect), so nothing is re-cut.
// ---------------------------------------------------------------------------
export const BREAKING_NEWS = "img/frames/breakingNews";
const BREAKING_NEWS_PACK = "packBreakingNews.js 'Breaking News' (the Outlaws of Thunder Junction Breaking News showcase; groupShowcase-5.js 'Breaking News (OTP)')";
/** A colour key's pack file: `c` draws the pack's land frame, `a` its
 *  artifact frame. */
const breakingNewsFile = (dir, k) => `${BREAKING_NEWS}/${dir}${k === "c" ? "l" : k}.png`;
/**
 * The two-colour split, in % of the card's width (scripts/lib/pair-ramp.mjs
 * blendPair: the second colour's share 0 → 1 between the two): measured on
 * the 21 two-colour OTP prints (Scryfall PNGs at 1500 × 2100), each pixel of
 * the bands' six coloured rules (rows 188–190, 331–333, 1215–1216,
 * 1243–1245, 1348–1350) projected between the same pixel's median on the
 * run's mono prints of its two colours, smoothed over 15 px — 10 / 90 % at
 * 46.7 / 54.6 %W on every print (the 50 % point 49.8 or 52.1: print splits
 * through one fixed distressed edge, speckled, the same on all 21) →
 * 45.7 → 55.6 (46.7 / 50.65 / 54.6). Our split is the smooth lerp across it.
 */
export const BREAKING_NEWS_PAIR_RAMP = Object.freeze([45.7, 55.6]);
/**
 * The pack's colours against print by the ring's one rule (raw scan
 * medians over the run's mono prints of each key — w 6, u 7, b 7, r 7, g 6,
 * m 4, a 4, l 1; Scryfall PNGs at 1500 × 2100; a region ≥ 9 levels off is
 * toned), on clean interiors:
 *   • the title band's rule (rows 188–190, its middle rows): w 243,236,203 /
 *     239,234,202, u 44,105,145 / 48,105,141, b 44,41,40 / 47,43,43, r
 *     138,43,29 / 134,42,30, g 95,126,47 / 97,122,48, m 180,129,51 /
 *     176,128,49, a 114,120,130 / 114,119,128, l 76,51,42 / 77,51,43 — ≤ 4;
 *   • the page (title band 205–222, type band 1318–1338): ≤ 4 on every key;
 *   • the masthead's wash (1180–1260 × 45–75): ≤ 8;
 *   • the side bars (x 8–18 and 1487–1497, rows 600–1100): ≤ 6;
 *   • the bottom strip: 64,58,60 / 64,58,60 — 0;
 *   • the artifact P/T box's face (#64): ≤ 6.
 * Nothing toned.
 */
export const BREAKING_NEWS_PRINT_TONES = Object.freeze({});
/** The Breaking News master corners the importer leaves SQUARE — all four:
 *  the page runs into the top corners and the charcoal strip into the
 *  bottom ones on print (design; lib/frames/square-corners.ts "frame"), so a
 *  square output keeps what the pack draws there (its strip's charcoal; the
 *  pack's own black corner wedge at the top); every round output cuts them
 *  at render. */
export const BREAKING_NEWS_KEEP_CORNERS = Object.freeze(["tl", "tr", "bl", "br"]);
const BREAKING_NEWS_PT = Object.freeze(perColor((k) => `${BREAKING_NEWS}/pt/${k === "c" ? "a" : k}.png`));
const BREAKING_NEWS_NOTES = [
  "w u b r g m = the pack's colour frames whole (breakingNews/<k>.png, 2010x2814), downscaled once to 1500x2100 (Lanczos) — as the OTP Breaking News showcase prints them (OTP #1–65)",
  "a = the pack's slate 'Artifact Frame' (breakingNews/a.png): the master a colourless ARTIFACT paints (FrameProfile.artifactMasterKeys { c: 'a' }; OTP #61–64)",
  "c = the pack's brown 'Land Frame' (breakingNews/l.png): the pack draws no colourless frame, and the run's one colourless non-artifact is a land that prints it (OTP #65 Dust Bowl)",
  `the ten pairs (wu wb ub ur br bg rg rw gw gu, the "split" dress) = the pair's two colour frames lerped across ${BREAKING_NEWS_PAIR_RAMP[0]} → ${BREAKING_NEWS_PAIR_RAMP[1]} %W of the card (scripts/lib/pair-ramp.mjs blendPair) at the pack's size, then downscaled once: print draws a two-colour card's page in the first colour on the left and the second on the right, split through one distressed edge (OTP #34–60's pairs); the pack has no two-colour dress of its own`,
  "the page runs to the top and side edges (design); the bottom strip is the pack's charcoal, 64,58,60 as on every print (design: print's own tone, not the regular black border)",
  "plates = the pack's 'Power/Toughness Box' per key (breakingNews/pt/<k>.png, 406x200 at its ptBounds 1507/2464 px of 2010x2814); c = the artifact's (the pack draws no land plate)",
  "the page, the accents, the masthead, the side bars, the strip and the plates against print by the ring's rule (raw scan medians on clean interiors, a region ≥ 9 levels off is toned): within 6 levels, as drawn (BREAKING_NEWS_PRINT_TONES)",
  "geometry as drawn: the pack is print's drawing (the bands' rules and the strip within the scans' own 0.22 % aspect) — nothing is re-cut",
];
/**
 * The Breaking News legendary crown (TODO 4.11): the pack's 'Legendary
 * Crown' (`breakingNews/crown/<k>.png`, 1965 × 72 at crownBounds 4 / 2 px of
 * the 2010 × 2814 card) — the coloured rule with its notched V across the
 * page's top edge that a legendary print carries (OTP #63 Mindslaver against
 * #61 Contagion Engine / #62 Grindstone). A generic band: the crown placed
 * at its bounds on a clear 2010 × 2814 canvas, downscaled once, cropped to
 * rows 0–59 of the HD card (the crown ends at row 55.2). Keys: w u b r g m,
 * a (the artifact's), l (the land's) and the ten pairs, the first colour's
 * crown left and the second's right across the frame's own ramp
 * (BREAKING_NEWS_PAIR_RAMP: no two-colour legend of the run prints one).
 */
export const BREAKING_NEWS_CROWN_BAND = Object.freeze({
  source: `${BREAKING_NEWS}/crown`,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l", ...TWO_COLOR_PAIRS]),
  crown: Object.freeze({ leftPct: (4 / 2010) * 100, topPct: (2 / 2814) * 100, widthPct: (1965 / 2010) * 100, heightPct: (72 / 2814) * 100 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  rows: 60,
});
/** The Breaking News crown band's one layer for a key (a pair's two crowns
 *  lerped across BREAKING_NEWS_PAIR_RAMP). */
export function breakingNewsCrownLayers(key) {
  if (!BREAKING_NEWS_CROWN_BAND.keys.includes(key)) throw new Error(`breakingNewsCrownLayers: no crown for key ${key}`);
  const file = (k) => `${BREAKING_NEWS_CROWN_BAND.source}/${k}.png`;
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [placed(file(a), BREAKING_NEWS_CROWN_BAND.crown, { right: file(b), ramp: [...BREAKING_NEWS_PAIR_RAMP] })];
  }
  return [placed(file(key), BREAKING_NEWS_CROWN_BAND.crown)];
}
/**
 * What the importer checks on the full 1500 × 2100 Breaking News crown
 * composite (pure): nothing at or below the band's last row; the crown
 * opaque on its rule (α ≥ 250 at (750, 20), the V's middle — the pack
 * draws it opaque); and the band clear at the card's side edges (x 0 and
 * 1499: the crown's bounds are 3.0–1469.9 px), so it never repaints the
 * page's edge.
 */
export function breakingNewsCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  let outside = 0;
  for (let y = 0; y < rows; y += 1) {
    for (const x of [0, width - 1]) outside = Math.max(outside, buf[(y * width + x) * 4 + 3]);
  }
  const ruleAlpha = buf[(20 * width + 750) * 4 + 3];
  const failures = [];
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (ruleAlpha < 250) failures.push(`the crown's rule is α ${ruleAlpha} at (750, 20), the pack draws it opaque`);
  if (outside > 0) failures.push(`α ${outside} at the card's side edges (x 0 / ${width - 1})`);
  return { lastAlphaRow, peakRow: 0, failures, summary: `rule α ${ruleAlpha}, α at the side edges ${outside}` };
}
/**
 * The Breaking News OVAL stamp notch (TODO 4.11): the pack's one 'Holo
 * Stamp' (`breakingNews/stamp.png`, 447 × 116 at its bounds 781 / 2555 of
 * 2010 × 2814 — the charcoal strip raised in a tab into the page's foot
 * round the hologram, as every stamped print draws it: the tab's top on
 * 1908 px at the centre against print's 1912, within the scans' own
 * 0.22 % aspect) composited on the whole card and downscaled with it, then
 * cut to BREAKING_NEWS_NOTCH_BOX — 2 px round the piece (582.8–916.4 ×
 * 1906.9–1993.4) — and drawn 1:1 there, its outer 7 px at the sides and its
 * rows from 1990 down cleared (`clearOutside`): there the piece is the
 * strip's flat charcoal over the master's same charcoal, and the downscale
 * rang at its bounds (a +6 level line one px inside them). The pack paints a capture of
 * WotC's oval in the tab 7 px BELOW where print sets the hologram at its
 * top (BREAKING_NEWS_CAPTURE_PX against BREAKING_NEWS_STAMP_OVAL_PX): the
 * capture is painted the strip's opaque charcoal first (grown 2 px — the
 * tab is charcoal round the hologram on print), then the prints' oval plus
 * 2 px cut clear and the 2 px round it painted charcoal (`fillRgb`). Our own
 * oval art covers the cut (lib/cards/holo-stamp-art.ts). One piece for
 * every key, the ten pairs' too (every master is the same strip under the
 * tab).
 */
export const BREAKING_NEWS_NOTCH_BOX = Object.freeze({ x: 581, y: 1905, width: 338, height: 91 });
/** The stamp's oval, card px: the PRINTS' hologram — lit from 686 to 815/816
 *  across its middle rows and from 1921 to 1987 down the card's centre on
 *  all 45 stamped OTP prints (Scryfall PNGs at 1500 × 2100; 23 end on 815,
 *  22 on 816) — 132 × 67 at 685, 1921. */
export const BREAKING_NEWS_STAMP_OVAL_PX = Object.freeze({ x: 685, y: 1921, width: 132, height: 67 });
/** The pack's capture in the tab, card px (its lit pixels once placed and
 *  downscaled: 685–814 × 1928–1990) — painted charcoal before the cut. */
export const BREAKING_NEWS_CAPTURE_PX = Object.freeze({ x: 685, y: 1928, width: 130, height: 63 });
/** The strip's charcoal (every print and the pack: 64,58,60) — the colour
 *  the capture and the ring round the cut are painted. */
export const BREAKING_NEWS_STRIP_RGB = Object.freeze([64, 58, 60]);
const BREAKING_NEWS_NOTCH_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l", ...TWO_COLOR_PAIRS]);
export const BREAKING_NEWS_NOTCH = Object.freeze({
  keys: BREAKING_NEWS_NOTCH_KEYS,
  pieces: Object.freeze(Object.fromEntries(BREAKING_NEWS_NOTCH_KEYS.map((k) => [k, `${BREAKING_NEWS}/stamp.png`]))),
  placeAt: Object.freeze({ x: 781, y: 2555, width: 447, height: 116 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  shape: Object.freeze({
    size: Object.freeze({ width: BREAKING_NEWS_NOTCH_BOX.width, height: BREAKING_NEWS_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (BREAKING_NEWS_NOTCH_BOX.x / 1500) * 100,
      topPct: (BREAKING_NEWS_NOTCH_BOX.y / 2100) * 100,
      widthPct: (BREAKING_NEWS_NOTCH_BOX.width / 1500) * 100,
      heightPct: (BREAKING_NEWS_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  oval: Object.freeze({
    leftPct: (BREAKING_NEWS_STAMP_OVAL_PX.x / 1500) * 100,
    topPct: (BREAKING_NEWS_STAMP_OVAL_PX.y / 2100) * 100,
    widthPct: (BREAKING_NEWS_STAMP_OVAL_PX.width / 1500) * 100,
    heightPct: (BREAKING_NEWS_STAMP_OVAL_PX.height / 2100) * 100,
  }),
  /** The capture's pixels in the notch box: the tab's lit pixels (luma >
   *  80; the charcoal reads 59) inside the ellipse inscribed in box x
   *  101–236, rows 20–88 — the capture's own oval (685–814 × 1928–1990 px)
   *  and 3 px round it; the page's foot at the box's top corners lies
   *  outside it — painted charcoal before the cut. */
  capture: Object.freeze({ x0: 101, x1: 236, y0: 20, y1: 88, minLuma: 80, oval: true }),
  /** Card px the piece keeps (the rest cleared): x 590–909, rows above
   *  1990 — outside them it is the strip's flat charcoal over the master's
   *  same charcoal (64,58,60 on both), where the downscale rang at the
   *  piece's bounds. */
  clearOutside: Object.freeze({ x0: 590, x1: 909, y1: 1989 }),
});

// ---------------------------------------------------------------------------
// TODO 5.9 (its one-faced part; owner 2026-11-25, the easy Card Conjurer
// batch, item 3): the Innistrad: DOUBLE FEATURE frame (`doublefeature`,
// `doublefeatureland`) — the black-and-white "silver screen" dress every
// DBL printing wears (2022; 535 printings, `frame_effects: inverted`: 437
// one-faced — 423 spells, artifacts and creatures and 14 lands — and 98
// transform cards, which stay 5.9's and are not built here) — from Card
// Conjurer's 'Double Feature (DBL)' pack (packDoubleFeature.js,
// `img/frames/doubleFeature/`, 2010 × 2814; groupDFC.js). An ADDITION: two
// new templates, no stored card sits on either. Self-contained: the
// templates, their crown band and their stamp notches read only the
// constants below.
//   • geometry: the REGULAR M15 frame's — the pack draws through the regular
//     M15 masks (m15/regular/m15Mask*.png) and its window, bars, box and
//     plate sit where the accurate M15 masters' do (window 116–1383 ×
//     238–1164 px on every key, M15's own; the title bar from 104, the type
//     bar from 1172) — so nothing is re-cut; the masters are the pack's
//     files whole, downscaled ONCE to 1500 × 2100 (Lanczos), as m15ub's and
//     m15nyx's are.
//   • masters (doublefeature): w u b r g, m (gold — every two-colour DBL
//     card prints gold: #209, #216, #223 …; no pair dress), `a` = the pack's
//     'Artifact Frame' (the blue-grey patterned field), which EVERY artifact
//     of the run prints whatever its colour (#23 Hedgewitch's Mask white,
//     #111 Mask of Griselbrand black, #142 Geistflame Reservoir red, #171
//     Bramble Armor green; the profile's artifactMasterKeys maps every key
//     there), and `c` the same file: the pack draws no colourless frame and
//     the run prints no colourless non-artifact spell.
//   • masters (doublefeatureland): `c` = the pack's grey stone 'Land Frame'
//     (#261 / #530 Evolving Wilds, #262 Field of Ruin, #534 Voldaren
//     Estate), w u b r g = its land tints (<k>l.png: the stone with the
//     pinline in the colour), m = ml.png (the gold land: #534 Voldaren
//     Estate, an any-colour land, prints it); and the ten
//     two-colour PAIRS every dual of the run prints (#260 Deserted Beach …
//     #533 Sundown Pass): 4.6b's land recipe over the pack's own files and
//     masks — l.png whole, the pinline (and the box, the same pixels in every
//     tint) lerped between the two land tints, the first colour on the left.
//     The tints differ from l.png ONLY inside the Pinline mask (194,038 of
//     194,708 differing pixels; the rest the mask's anti-aliased edge).
//   • plates: the pack's 'Power/Toughness' per key (pt/<k>.png, 353 × 179 at
//     its bounds 1555 / 2492 of 2010 × 2814 — a dark face in a rim of the
//     card's colour), `c` the artifact's; the land frame has none of its own
//     (pt/l.png 404s): a land creature draws the spell frame's.
//   • tones (the ring's one rule: raw scan medians, a region toned only where
//     ≥ 9 levels off — DBL_PRINT_TONES): Card Conjurer drew the colours far
//     brighter and more saturated than print (the blue field 49,164,238
//     against print's 44,89,172) — every coloured region is toned: the frame
//     field, the land stone and pinlines, the plates' rims, the crowns and
//     the land stamps' arches; the bars, the box and the plate faces are
//     within 8–10 levels of the scans' (whose own black reads 22,19,14 — the
//     scanner's black point, not print's), as drawn.
// ---------------------------------------------------------------------------
export const DBL = "img/frames/doubleFeature";
const DBL_PACK = "packDoubleFeature.js 'Double Feature (DBL)' (groupDFC.js)";
/** A recipe letter → the pack's file: w u b r g m, `a` (the artifact frame),
 *  `l` (the land frame) and the land tints, named colour first (`wl.png` —
 *  where the accurate M15 pack names them `lw.png`). */
export const dblFrameFile = (letter) => `${DBL}/${letter}.png`;
/** The pack's masks: the REGULAR M15 pack's six (packDoubleFeature.js's
 *  `masks`), resized to the pack's card like every mask. */
const DBL_MASK_DIR = "img/frames/m15/regular";
export const DBL_MASK = Object.freeze({
  border: `${DBL_MASK_DIR}/m15MaskBorder.png`,
  frame: `${DBL_MASK_DIR}/m15MaskFrame.png`,
  rules: `${DBL_MASK_DIR}/m15MaskRules.png`,
  title: `${DBL_MASK_DIR}/m15MaskTitle.png`,
  type: `${DBL_MASK_DIR}/m15MaskType.png`,
  pinline: `${DBL_MASK_DIR}/m15MaskPinline.png`,
});
/**
 * The pack's colours onto print by the ring's one rule (raw scan medians, a
 * region ≥ 9 levels off on a channel is toned). Measured 2026-11-25 on the
 * run's one-faced printings (Scryfall PNGs, 745 × 1040, read at 1500 ×
 * 2100), each registered on the pack's master by the bars' edges and the
 * window's sides; the pack read at the SCANS' resolution (downscaled to
 * 745 px and back up), so a thin region is blurred alike on both:
 *   • the frame FIELD (the pixels where the colour's frame differs from the
 *     white one — the blue one for the white — in the side strips beside the
 *     window, eroded 2 px; over the regular M15 Frame mask as the file
 *     loads): w 189,189,189 → 196,196,200 (11 prints), u 49,164,238 →
 *     44,89,172 (12), b 172,36,177 → 71,29,100 (14), r 213,33,24 → 147,27,18
 *     (10), g 58,193,67 → 67,116,54 (11), gold 176,140,38 → 173,129,48 (23),
 *     the artifact's 133,149,151 → 98,109,106 (18) — TONED, every key;
 *     and, BELOW the type bar (rows 1340–1900; the pack's field turns
 *     another hue there, the green toward yellow, the blue toward cyan, which
 *     print does less), a second tone, the two meeting across the type bar's
 *     rows (DBL_FIELD_SPLIT): w 223,223,223 → 182,184,185, u 86,196,215 →
 *     84,138,142, b 172,81,152 → 98,43,104, r 207,71,48 → 148,46,29, g
 *     138,195,68 → 95,134,65, gold 191,169,64 → 158,138,63 — TONED; the
 *     artifact's pattern keeps one tone (its lower field reads as its
 *     upper);
 *   • the land STONE (the land frame's field, the same pixels in every tint):
 *     49,49,49 → 60,54,50 (all 14 lands) — TONED;
 *   • the land PINLINE (its core: the most saturated pixel of each row of
 *     the line beside the window and the box — the white's the brightest —
 *     each side read with its colour, a dual's left with its first): w
 *     248,250,250 → 229,230,239, u 14,195,238 → 60,150,191, b 180,40,152 →
 *     96,44,117, r 255,48,30 → 184,42,16, g 147,215,62 → 105,154,63 (4 duals
 *     each), gold 255,222,19 → 212,166,57 (#534 Voldaren Estate, both
 *     sides) — TONED, every one by its luminance (a thin flat line: a
 *     per-channel gain lifts the near-zero channel of its anti-aliased edge
 *     into a fringe — the blue's red × 4.3 drew it pink); the grey land's
 *     pinline is dark (37,34,33 against 36,38,28), as drawn;
 *   • the plate's RIM (the plate's pixels that differ from another key's
 *     plate, eroded 2 px; each plate registered on its own): w 227,226,227
 *     → 202,198,200 (8), u 0,194,223 → 75,156,179 (10; a 0 channel, toned
 *     by its luminance), b 186,52,151 → 122,46,121 (9), r 236,41,34 →
 *     182,36,25 (5), g 160,211,63 → 118,169,80 (9), gold 252,209,32 →
 *     217,187,81 (20), the artifact's 203,220,219 → 162,180,176 (2) —
 *     TONED; the face (38,35,36 against 34–37,34–38,26–31) as drawn;
 *   • the CROWN (the crown's pixels that differ from another key's crown,
 *     above row 110, eroded 2 px; each crown registered on its own): w
 *     155,158,161 → 112,117,118 (2), u 0,74,116 → 11,30,69 (2; by its
 *     luminance), b 69,22,105 → 27,16,62 (4), g 17,99,37 → 23,55,22 (1),
 *     gold 102,75,1 → 63,40,14 (14; by its luminance), the artifact's
 *     69,96,104 → 40,62,66 (2) — TONED; red unprinted (the run has no
 *     mono-red legend, one-faced or transform), as drawn;
 *   • the land STAMP's arch (the coloured pinline lifted over the oval):
 *     toned onto the pinline's print colour from the piece's own (w 255 —
 *     by its luminance —, u 104,218,230, b 176,48,142, r 255,63,37, g
 *     146,198,57; gold 255,223,33), by its luminance like the pinline.
 *   The plates' rims are flat colours too: toned by their luminance.
 * Through toneSourceRegions: a per-channel gain at the region's tone, fading
 * to the neutral (luma) gain toward white — or, for a tone `mode: "luma"`,
 * the tone's colour at each pixel's own luminance (at most × 1.25).
 */
export const DBL_PRINT_TONES = Object.freeze({
  field: Object.freeze({
    w: Object.freeze({ from: [189, 189, 189], to: [196, 196, 200] }),
    u: Object.freeze({ from: [49, 164, 238], to: [44, 89, 172] }),
    b: Object.freeze({ from: [172, 36, 177], to: [71, 29, 100] }),
    r: Object.freeze({ from: [213, 33, 24], to: [147, 27, 18] }),
    g: Object.freeze({ from: [58, 193, 67], to: [67, 116, 54] }),
    m: Object.freeze({ from: [176, 140, 38], to: [173, 129, 48] }),
    a: Object.freeze({ from: [133, 149, 151], to: [98, 109, 106] }),
  }),
  fieldLow: Object.freeze({
    w: Object.freeze({ from: [223, 223, 223], to: [182, 184, 185] }),
    u: Object.freeze({ from: [86, 196, 215], to: [84, 138, 142] }),
    b: Object.freeze({ from: [172, 81, 152], to: [98, 43, 104] }),
    r: Object.freeze({ from: [207, 71, 48], to: [148, 46, 29] }),
    g: Object.freeze({ from: [138, 195, 68], to: [95, 134, 65] }),
    m: Object.freeze({ from: [191, 169, 64], to: [158, 138, 63] }),
  }),
  landField: Object.freeze({ from: [49, 49, 49], to: [60, 54, 50] }),
  pinline: Object.freeze({
    w: Object.freeze({ from: [248, 250, 250], to: [229, 230, 239], mode: "luma" }),
    u: Object.freeze({ from: [14, 195, 238], to: [60, 150, 191], mode: "luma" }),
    b: Object.freeze({ from: [180, 40, 152], to: [96, 44, 117], mode: "luma" }),
    r: Object.freeze({ from: [255, 48, 30], to: [184, 42, 16], mode: "luma" }),
    g: Object.freeze({ from: [147, 215, 62], to: [105, 154, 63], mode: "luma" }),
    m: Object.freeze({ from: [255, 222, 19], to: [212, 166, 57], mode: "luma" }),
  }),
  rim: Object.freeze({
    w: Object.freeze({ from: [227, 226, 227], to: [202, 198, 200], mode: "luma" }),
    u: Object.freeze({ from: [0, 194, 223], to: [75, 156, 179], mode: "luma" }),
    b: Object.freeze({ from: [186, 52, 151], to: [122, 46, 121], mode: "luma" }),
    r: Object.freeze({ from: [236, 41, 34], to: [182, 36, 25], mode: "luma" }),
    g: Object.freeze({ from: [160, 211, 63], to: [118, 169, 80], mode: "luma" }),
    m: Object.freeze({ from: [252, 209, 32], to: [217, 187, 81], mode: "luma" }),
    a: Object.freeze({ from: [203, 220, 219], to: [162, 180, 176], mode: "luma" }),
  }),
  crown: Object.freeze({
    w: Object.freeze({ from: [155, 158, 161], to: [112, 117, 118] }),
    u: Object.freeze({ from: [0, 74, 116], to: [11, 30, 69], mode: "luma" }),
    b: Object.freeze({ from: [69, 22, 105], to: [27, 16, 62] }),
    g: Object.freeze({ from: [17, 99, 37], to: [23, 55, 22] }),
    m: Object.freeze({ from: [102, 75, 1], to: [63, 40, 14], mode: "luma" }),
    a: Object.freeze({ from: [69, 96, 104], to: [40, 62, 66] }),
  }),
  stamp: Object.freeze({
    w: Object.freeze({ from: [255, 255, 255], to: [229, 230, 239], mode: "luma" }),
    u: Object.freeze({ from: [104, 218, 230], to: [60, 150, 191], mode: "luma" }),
    b: Object.freeze({ from: [176, 48, 142], to: [96, 44, 117], mode: "luma" }),
    r: Object.freeze({ from: [255, 63, 37], to: [184, 42, 16], mode: "luma" }),
    g: Object.freeze({ from: [146, 198, 57], to: [105, 154, 63], mode: "luma" }),
    m: Object.freeze({ from: [255, 223, 33], to: [212, 166, 57], mode: "luma" }),
  }),
});
/**
 * A region's share by row for a `rows` clip (TODO 5.9): `keep: "above"` is
 * 1 above `fromPct` (of the height), 0 below `toPct`, linear between (a row's
 * centre); `"below"` the complement — the two sides of one band sum to 1.
 * Pure.
 */
export function rowsClipShare({ fromPct, toPct, keep }, height) {
  if (!(toPct > fromPct) || (keep !== "above" && keep !== "below")) throw new Error(`rowsClipShare: bad rows ${JSON.stringify({ fromPct, toPct, keep })}`);
  const share = new Float64Array(height);
  for (let y = 0; y < height; y += 1) {
    const pct = ((y + 0.5) / height) * 100;
    const below = Math.min(1, Math.max(0, (pct - fromPct) / (toPct - fromPct)));
    share[y] = keep === "below" ? below : 1 - below;
  }
  return share;
}
/** The Double Feature field's two tones meet across the type bar (its rows
 *  1150–1330 at HD — the field there runs behind the bar's ends): the upper
 *  tone above, the lower below. */
export const DBL_FIELD_SPLIT = Object.freeze({ fromPct: (1150 / 2100) * 100, toPct: (1330 / 2100) * 100 });
/** A plate's rim, a crown's colour and a land stamp's arch: the pixels where
 *  the file differs from another key's of the same kind by ≥ `full` levels
 *  (max channel), none at ≤ `none` — the dark faces, outlines and black the
 *  two share are left alone. */
export const DBL_ACCENT_DIFF = Object.freeze({ full: 40, none: 16 });
/** The file a key's accent is read against: the white one's (the blue one,
 *  for the white and the artifact's, whose pale rim the white one's is
 *  within 40 levels of). */
const dblAccentRef = (dir, key) => `${DBL}/${dir}${key === "w" || key === "a" ? "u" : "w"}.png`;
const dblAccentTone = (dir, key, region, tone, table) =>
  Object.freeze({
    diff: Object.freeze({ [region]: Object.freeze({ file: dblAccentRef(dir, key), ...DBL_ACCENT_DIFF }) }),
    tones: Object.freeze({ [region]: tone }),
    table,
  });
/** The Double Feature pack's toned files (DBL_PRINT_TONES): every frame file
 *  (its field through the Frame mask), every land file (its stone, and a
 *  tint's pinline through the Pinline mask), every plate and crown but the
 *  red crown (unprinted), and the coloured land stamps. */
export const DBL_SOURCE_TONES = Object.freeze(
  Object.fromEntries([
    ...Object.entries(DBL_PRINT_TONES.field).map(([k, tone]) => {
      const low = DBL_PRINT_TONES.fieldLow[k];
      // The field in two tones where the pack's gradient turns another hue
      // below the type bar (DBL_FIELD_SPLIT); the artifact's in one.
      if (!low) return [dblFrameFile(k), Object.freeze({ masks: Object.freeze({ field: DBL_MASK.frame }), tones: Object.freeze({ field: tone }), table: `DBL_PRINT_TONES.field.${k}` })];
      return [
        dblFrameFile(k),
        Object.freeze({
          masks: Object.freeze({ field: DBL_MASK.frame, fieldLow: DBL_MASK.frame }),
          clip: Object.freeze({ field: Object.freeze({ rows: Object.freeze({ ...DBL_FIELD_SPLIT, keep: "above" }) }), fieldLow: Object.freeze({ rows: Object.freeze({ ...DBL_FIELD_SPLIT, keep: "below" }) }) }),
          tones: Object.freeze({ field: tone, fieldLow: low }),
          table: `DBL_PRINT_TONES.field.${k} + DBL_PRINT_TONES.fieldLow.${k}`,
        }),
      ];
    }),
    [dblFrameFile("l"), Object.freeze({ masks: Object.freeze({ field: DBL_MASK.frame }), tones: Object.freeze({ field: DBL_PRINT_TONES.landField }), table: "DBL_PRINT_TONES.landField" })],
    ...Object.entries(DBL_PRINT_TONES.pinline).map(([k, tone]) => [
      dblFrameFile(`${k}l`),
      Object.freeze({
        masks: Object.freeze({ field: DBL_MASK.frame, pinline: DBL_MASK.pinline }),
        tones: Object.freeze({ field: DBL_PRINT_TONES.landField, pinline: tone }),
        table: `DBL_PRINT_TONES.landField + DBL_PRINT_TONES.pinline.${k}`,
      }),
    ]),
    ...Object.entries(DBL_PRINT_TONES.rim).map(([k, tone]) => [`${DBL}/pt/${k}.png`, dblAccentTone("pt/", k, "rim", tone, `DBL_PRINT_TONES.rim.${k}`)]),
    ...Object.entries(DBL_PRINT_TONES.crown).map(([k, tone]) => [`${DBL}/crowns/${k}.png`, dblAccentTone("crowns/", k, "crown", tone, `DBL_PRINT_TONES.crown.${k}`)]),
    ...Object.entries(DBL_PRINT_TONES.stamp).map(([k, tone]) => [
      `${DBL}/stamps/${k}.png`,
      Object.freeze({
        diff: Object.freeze({ arch: Object.freeze({ file: `${DBL}/stamps/stamp.png`, ...DBL_ACCENT_DIFF }) }),
        tones: Object.freeze({ arch: tone }),
        table: `DBL_PRINT_TONES.stamp.${k}`,
      }),
    ]),
  ]),
);
/** The spell frame's plates: the pack's per key; the colourless key the
 *  artifact's (its master is the artifact frame). */
const DBL_PT = Object.freeze(perColor((k) => `${DBL}/pt/${k === "c" ? "a" : k}.png`));
const DBL_NOTES = [
  "w u b r g m = the pack's colour frames whole (doubleFeature/<k>.png, 2010x2814), downscaled once to 1500x2100 (Lanczos) — as every DBL printing draws them (Innistrad: Double Feature, 2022: the black-and-white 'silver screen' frame, Scryfall `inverted`); the pack's window, bars, box and plate are the regular M15 frame's, so nothing is re-cut",
  "m = gold: every two-colour DBL card prints the gold frame (#209 Angelfire Ignition, #216 Dawnhart Wardens, #223 Florian …) — no pair dress",
  "a = the pack's 'Artifact Frame' (doubleFeature/a.png, the blue-grey patterned field): EVERY artifact of the run prints it, whatever its colour (#23 Hedgewitch's Mask white, #111 Mask of Griselbrand black, #142 Geistflame Reservoir red, #171 Bramble Armor green, #252 The Celestus colourless) — FrameProfile.artifactMasterKeys maps every colour key to it",
  "c = the same artifact frame: the pack draws no colourless frame and the run prints no colourless non-artifact spell",
  "plates = the pack's 'Power/Toughness' per key (doubleFeature/pt/<k>.png, 353x179 at its bounds 1555/2492 of 2010x2814 — a dark face in a rim of the card's colour, white digits on print); c = the artifact's",
  "toned onto the prints (DBL_PRINT_TONES through DBL_SOURCE_TONES, recorded under sourceTones) as each FILE loads: the frame field through the regular M15 Frame mask (every key: Card Conjurer drew the colours far brighter and more saturated than print — the blue 49,164,238 against 44,89,172) and the plates' rims; the bars, the box and the plate faces within 8–10 levels of the scans, as drawn",
];
const DBL_LAND_NOTES = [
  "c = the pack's grey stone 'Land Frame' (doubleFeature/l.png) whole, downscaled once to 1500x2100 (Lanczos): the run's colourless lands print it (#261 / #530 Evolving Wilds, #262 Field of Ruin — not #534 Voldaren Estate, an any-colour land on the gold m)",
  "w u b r g = the pack's land tints (doubleFeature/<k>l.png: the stone with the pinline in the colour); m = ml.png (gold: #534 Voldaren Estate, an any-colour land, prints it)",
  "the ten two-colour PAIRS (the 'split' dress — every dual of the run: #260 Deserted Beach, #263 Haunted Ridge, #265 Overgrown Farmland, #266 Rockfall Vale, #267 Shipwreck Marsh, #528 Deathcap Glade, #529 Dreamroot Cascade, #531 Shattered Sanctum, #532 Stormcarved Coast, #533 Sundown Pass) = 4.6b's land recipe (twoColorRecipe kind 'land') over the pack's own files and masks (the regular M15 masks): l.png whole, the pinline (40→60 %W) and the box (45→57 %W, the same pixels in every tint) lerped between the two land tints, first canonical colour on the left — the tints differ from l.png only inside the Pinline mask",
  "toned onto the prints (DBL_PRINT_TONES): the stone (49,49,49 → 60,54,50) and each tint's pinline (the white 248,250,250 → 229,230,239, the red 255,48,30 → 184,42,16 …) as the file loads, so every master and pair drawn from it carries the same pixels; the gold pinline 255,222,19 → 212,166,57 (#534); the grey land's dark pinline as drawn. The pack's pinline is drawn ~2x as wide as print's (10 px against 6–7 at HD): a drawing difference, kept (no flat zone to re-cut it through)",
  "no plates of its own (the pack's pt/l.png 404s): a land creature draws the spell frame's plates (the profile's plateAssetPathTemplate)",
];
/**
 * The Double Feature legendary crown (TODO 5.9): the pack's 'Legend Crown'
 * (`doubleFeature/crowns/<k>.png`, 2010 × 341 at crownBounds 0 / 0 of the
 * 2010 × 2814 card) — the whole top of the card: the black border, the
 * crown's arch over the title bar in the card's colour and the bar's frame,
 * the bar itself left clear — which every legendary DBL print carries (#1
 * Adeline, #59 Lier, #103 Gisa, #223 Florian, #252 The Celestus …; plain:
 * #8, #43). A generic band: the crown placed at its bounds on a clear
 * 2010 × 2814 canvas, downscaled once, the card corner cut, cropped to rows
 * 0–257 of the HD card (the crown ends at 254.5). Keys: w u b r g, m (gold),
 * a (the artifact's — every artifact, any colour: the profile's
 * artifactKeyMap, and the colourless key, keyMap c → a). The pack's land
 * crown 404s: no crown on the land frame.
 */
export const DBL_CROWN_BAND = Object.freeze({
  source: `${DBL}/crowns`,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a"]),
  crown: Object.freeze({ leftPct: 0, topPct: 0, widthPct: 100, heightPct: (341 / 2814) * 100 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  rows: 258,
});
/** The Double Feature crown band's one layer for a key. */
export function dblCrownLayers(key) {
  if (!DBL_CROWN_BAND.keys.includes(key)) throw new Error(`dblCrownLayers: no crown for key ${key}`);
  return [placed(`${DBL_CROWN_BAND.source}/${key}.png`, DBL_CROWN_BAND.crown)];
}
/**
 * What the importer checks on the full 1500 × 2100 Double Feature crown
 * composite (pure): nothing at or below the band's last row; the crown
 * opaque across the card's top (α ≥ 250 at (750, 20), the border's black, and
 * at (40, 150), the side border beside the bar — the pack draws the whole
 * top); and the title bar's interior clear (α 0 at (750, 160): the master's
 * own bar shows there).
 */
export function dblCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  const alphaAt = (x, y) => buf[(y * width + x) * 4 + 3];
  const top = alphaAt(750, 20);
  const side = alphaAt(40, 150);
  const bar = alphaAt(750, 160);
  const failures = [];
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (top < 250) failures.push(`the crown's top is α ${top} at (750, 20), the pack draws it opaque`);
  if (side < 250) failures.push(`the crown's side is α ${side} at (40, 150), the pack draws it opaque`);
  if (bar > 0) failures.push(`α ${bar} inside the title bar at (750, 160), the pack leaves it clear`);
  return { lastAlphaRow, peakRow: 0, failures, summary: `top α ${top}, side α ${side}, bar α ${bar}` };
}
/**
 * The Double Feature OVAL stamp notches (TODO 5.9): the pack's 'Holo Stamp'
 * pieces (`doubleFeature/stamps/*.png`, 264 × 130 at its stampBounds 873 /
 * 2539 of 2010 × 2814 — the text box's foot arched up round the hologram:
 * the spell piece's arch the box's dark rim, each land piece's the pinline
 * in its colour) composited on the whole card and downscaled with it, then
 * cut to DBL_NOTCH_BOX (1 px round the piece and 3 px past its foot, so the
 * oval's cut fits) and drawn 1:1 there. Two things are dropped from each
 * piece: its soft white glow above the arch (α ≤ 45 — print draws the box
 * dark to the arch) and the pack's capture of WotC's hologram in the well
 * (686–814 × 1928–1989 px once placed: painted opaque black first, grown
 * 2 px); then the prints' oval — M15's (lib/cards/holo-stamp.ts
 * M15_HOLO_STAMP_OVAL, 683–817 × 1926–1993: the 49 stamped DBL prints read
 * lit from 683–698 to 801–813 across and from 1924–1945 down to 1985–1992,
 * the physical hologram where the bordered frame sets it) plus 2 px is cut
 * clear and the 2 px round it painted black. Our own oval art covers the cut
 * (lib/cards/holo-stamp-art.ts).
 *   • spells (doublefeatureholostamp): the pack's one 'Holo Stamp' under
 *     every key;
 *   • lands (doublefeaturelandholostamp): a tint's own piece (stamps/<k>.png,
 *     its arch toned with the pinline — DBL_PRINT_TONES.stamp), the grey land
 *     the spell piece (its pinline is dark), and the ten pairs the two
 *     colours' pieces lerped across the pinline's ramp (40→60 %W — the
 *     notch's 650–850 px sit inside it), as #266 Rockfall Vale prints the arch
 *     from red into green.
 */
export const DBL_NOTCH_BOX = Object.freeze({ x: 650, y: 1893, width: 200, height: 103 });
const dblNotchShape = Object.freeze({
  size: Object.freeze({ width: DBL_NOTCH_BOX.width, height: DBL_NOTCH_BOX.height }),
  bounds: Object.freeze({
    leftPct: (DBL_NOTCH_BOX.x / 1500) * 100,
    topPct: (DBL_NOTCH_BOX.y / 2100) * 100,
    widthPct: (DBL_NOTCH_BOX.width / 1500) * 100,
    heightPct: (DBL_NOTCH_BOX.height / 2100) * 100,
  }),
});
const DBL_NOTCH_BASE = Object.freeze({
  placeAt: Object.freeze({ x: 873, y: 2539, width: 264, height: 130 }),
  compositeSize: Object.freeze({ width: 2010, height: 2814 }),
  shape: dblNotchShape,
  oval: M15_HOLO_STAMP_OVAL,
  /** The capture's pixels in the notch box: the well's lit pixels (luma >
   *  60) inside the ellipse inscribed in box x 33–167, rows 34–99 — the
   *  capture (686–814 × 1928–1989 px) and 3 px round it; the arch (its
   *  lowest row 1921 at the centre) and its feet lie outside it. */
  capture: Object.freeze({ x0: 33, x1: 167, y0: 34, y1: 99, minLuma: 60, oval: true }),
  /** The pieces' soft glow above the arch (α ≤ 45 at the pack's size, ≤ 47
   *  once downscaled): pixels under this alpha are cleared. */
  clearAlphaBelow: 50,
});
const DBL_SPELL_NOTCH_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "a", "c"]);
export const DBL_NOTCH = Object.freeze({
  ...DBL_NOTCH_BASE,
  keys: DBL_SPELL_NOTCH_KEYS,
  pieces: Object.freeze(Object.fromEntries(DBL_SPELL_NOTCH_KEYS.map((k) => [k, `${DBL}/stamps/stamp.png`]))),
});
const DBL_LAND_NOTCH_KEYS = Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]);
const dblLandStamp = (k) => `${DBL}/stamps/${k === "c" ? "stamp" : k}.png`;
export const DBL_LAND_NOTCH = Object.freeze({
  ...DBL_NOTCH_BASE,
  keys: DBL_LAND_NOTCH_KEYS,
  pieces: Object.freeze(
    Object.fromEntries(
      DBL_LAND_NOTCH_KEYS.map((k) => {
        if (!TWO_COLOR_PAIRS.includes(k)) return [k, dblLandStamp(k)];
        const [a, b] = pairSides(k);
        return [k, Object.freeze({ src: dblLandStamp(a), right: dblLandStamp(b), ramp: Object.freeze([...PAIR_RAMPS.pinline]) })];
      }),
    ),
  ),
});

// ---------------------------------------------------------------------------
// TODO 4.67: the Modern Horizons 2 SKETCH showcase (`mh2sketch` and its
// artifact dress `mh2sketchartifact`; MH2 #327–380, 2021 — Scryfall's
// `set:mh2 frame:showcase`, 54 printings) from Card Conjurer's 'Sketch Cards
// (MH2)' pack (packMH2.js, `img/frames/mh2/`, 1500 × 2100 NATIVE: nothing is
// resampled). ADDITIONS: two new templates, no stored card sits on them.
// Self-contained: the templates, the crown band and the plates read only the
// constants below (the stamp's notch is the published masters' own foot
// lifted: scripts/lib/borderless-stamp.mjs MH2_SKETCH_STAMP_FOLDERS).
//
// Print read 2026-12-01 on the 54 Scryfall PNGs (745 × 1040, read at
// 1500 × 2100, each registered on the pack's master by the frame's side
// strips and the window's columns — measuring only; no scan is read by a
// build):
//   • the run is 48 printings of this frame and SIX of other designs, which
//     keep their landing: the three walkers (#363 Dakkon, #367 Geyadrone
//     Dihada, #368 Grist — a sketch WALKER body), #376 Road // Ruin (a
//     sketch AFTERMATH card), #380 Urza's Saga (a sketch SAGA) and #378
//     Dermotaxi (a sketch VEHICLE: a riveted brown frame — the pack's
//     'Vehicle Frame' is commented out and 404s at the pinned commit);
//   • geometry: the pack is the regular M15 frame's — its window 115–1384 ×
//     237–1165 px on every key (the accurate masters' 116–1383 × 238–1164),
//     its text layout the M15 pack's (packMH2.js loadTextOptions) — so
//     nothing is re-cut, and the profiles keep the Card Conjurer M15 slots;
//   • masters: the pack's colour frames whole (w u b r g, m gold: three
//     colours or more — #365 Garth One-Eye — and a pair with the two-colour
//     switch off); `c` = the pack's 'Artifact Frame' (a.png, the steel-grey
//     sketch): the run's colourless printings are artifacts (#379 Kaldra
//     Compleat; #378 is the Vehicle), and the pack draws no colourless
//     frame;
//   • a COLOURED ARTIFACT prints the artifact frame's field under the
//     colour's bars, box and pinline (#328 Esper Sentinel w, #341 Thought
//     Monitor u — their side fields the artifact's grey, read against #330 /
//     #340's colour fields) on the ARTIFACT plate (all four artifact
//     creatures on this frame read silver, #328 / #341 / #360 / #364):
//     `mh2sketchartifact`, CC's own recipe for a coloured artifact over this
//     pack's masks (a.png whole, the colour through Pinline, Title and Type);
//   • two colours (FrameProfile.twoColorMasters): the gold-split dress — the
//     gold field and bars, the pinline and the box in the pair's two colours,
//     the first on the left (#361, #366, #369–374, #377: 9 prints) on the
//     gold plate (#366, #373) — and the hybrid dress, #375 Ravenous
//     Squirrel ({B/G}): the two colours' fields split down the card under the
//     ARTIFACT frame's silver bars (its title bar 239,237,249 against a.png's
//     245,243,252 — the land frame's warm grey reads 224,221,217) on the
//     silver plate. A two-colour ARTIFACT (#360 Arcbound Shikari, #362
//     Combine Chrysalis, #364 Ethersworn Sphinx) is the artifact field under
//     GOLD bars, the split box and pinline, on the silver plate. The split
//     follows 4.6b's untilted ramp (pinline 40 → 60 %W), NOT the pack's
//     'Pinline/Rules (Right Half)' mask: print's box foot turns from the
//     first colour to the second at ~740 px (#369, #371, #373, #374, under
//     the stamp's arch on #371), where the pack's mask turns it at 533 px; on
//     the box the mask's own ramp (667 → 875) and print agree with 40 → 60
//     within the texture;
//   • the crown (`mh2sketchcrown`, opt-in per card; legendary printings
//     import with it on): the pack's 'Legend Crown' per key at its bounds
//     (0 / 0, 1500 × 391, 1:1) — the black top of the card and the sketched
//     arch over the title bar, the bar itself clear — as every legend of the
//     run prints it (#365 gold, #366 r|w, #370 g|u, #377 g|w, #379 the
//     artifact's); a pair's two crowns are BLENDED across the card, the
//     first colour's spatter fading into the second's (#366's red over white,
//     #370's green over blue, #377's green over white): the two crowns
//     lerped across the same 40 → 60 %W, not the pack's hard 'Right Half for
//     Legend Crowns' seam (x 748–778). No land crown (the pack draws none;
//     no land prints the frame);
//   • plates: the pack's seven 'Power/Toughness' boxes (<k>pt.png, 306 × 151
//     at its bounds 0.748 / 0.8796 = 1122, 1847 px, 1:1): the colour's on a
//     mono card, gold on a gold-split pair, the artifact's (silver) on every
//     artifact (both templates' `c`, and every key of the artifact dress)
//     and on the hybrid dress (the spell frame's pt/c); each a patch of
//     the card's corner round the plate (opaque; the gold and silver ones
//     clear on the paper only), its paper, box foot and black cleared outside
//     each plate's own rim as the importer writes it (MH2_PLATE_RIMS,
//     owner 2026-12-02);
//   • the stamp: an oval on every rare and mythic (24 of the 48), the box's
//     foot — its ink line, the colour strip and the black under it — lifted
//     over the hologram (MH2_SKETCH_STAMP_FOLDERS); no collector line change
//     (the 2021 footer, M15's rows);
//   • tones (MH2_PRINT_TONES): the ring's one rule — raw scan medians, a
//     region ≥ 9 levels off on a channel is toned (the scans' own black reads
//     22,19,14 and their whitest paper 251–254: the scanner's points, not
//     print's).
// ---------------------------------------------------------------------------
export const MH2 = "img/frames/mh2";
const MH2_PACK = "packMH2.js 'Sketch Cards (MH2)' (the Modern Horizons 2 sketch showcase; groupShowcase-5.js 'Sketch Cards (MH2)')";
/** A recipe letter → the pack's file: w u b r g m, `a` the artifact frame
 *  (also the colourless key's — mh2FrameFile("c") is a.png). */
export const mh2FrameFile = (letter) => `${MH2}/${letter === "c" ? "a" : letter}.png`;
/** The pack's masks (packMH2.js `masks`): its own 'Pinline/Rules' (the
 *  pinline AND the text box, one mask), Title, Type and Frame, and the
 *  regular M15 pack's Border — 1500 × 2100 like the frames. */
export const MH2_MASK = Object.freeze({
  pinline: `${MH2}/pinline.png`,
  title: `${MH2}/title.png`,
  type: `${MH2}/type.png`,
  frame: `${MH2}/frame.png`,
  border: `${REG}/m15MaskBorder.png`,
});
/**
 * The pack's colours onto print by the ring's one rule (raw scan medians, a
 * region ≥ 9 levels off on a channel is toned; a region read on fewer than
 * three prints is left as drawn — one scan is no median). Measured
 * 2026-12-01 on the run's printings (Scryfall PNGs at 1500 × 2100), each
 * registered on the pack's master of its key; each region the pack's own
 * mask shrunk 6 px, read as the per-channel median of its paper — the pixels
 * from its 40th to its 95th luma percentile (ink, rims and specks left out);
 * the pack read the same way at the SCANS' resolution (745 px and back), so
 * a textured region blurs alike on both:
 *   • TONED — the black title bar 250,245,254 → 240,237,250 (7 prints),
 *     the red 254,248,252 → 247,235,237 (5: print's bar pinker), the red
 *     FIELD 244,210,200 → 235,204,194 (5), the green field 221,227,224 →
 *     214,218,216 (6), and the GOLD type bar 251,243,238 → 244,237,228 (13:
 *     #365 and the twelve gold-split prints' bars, the artifact pairs' too
 *     — print's gold is warmer); the gold TITLE bar (255,254,253 →
 *     249,244,239, 13) by the type bar's tone, the same paint: its paper
 *     reads white on the pack, and no gain can be read from white;
 *   • as drawn: the WHITE title bar (254,254,255 → 248,245,248, 6 prints —
 *     9 off on one channel, but white paper on the pack: nothing to tone
 *     from, and print's bar is that paper a shade darker, as the scans' own
 *     blank paper is); within 8 levels: every key's text box (print's blank paper
 *     reads 252–254 where the pack's is 255: the scans' white point), the
 *     other bars (blue title 8, blue type 5, white type 8, black type 6, red
 *     type 6, green title 7, green type 5), the white, blue and black fields
 *     (1, 5, 8), the gold field (5–6, 10 prints); the artifact frame, the
 *     crowns and the plates (one print a key at most: no median).
 * Through toneSourceRegions: a per-channel gain at the region's tone (on
 * these near-white bars the gain itself), fading to the neutral (luma) gain
 * toward white; as each FILE loads, so the masters, pairs and coloured
 * artifacts drawn from it agree.
 */
export const MH2_PRINT_TONES = Object.freeze({
  b: Object.freeze({ title: Object.freeze({ from: [250, 245, 254], to: [240, 237, 250] }) }),
  r: Object.freeze({
    title: Object.freeze({ from: [254, 248, 252], to: [247, 235, 237] }),
    frame: Object.freeze({ from: [244, 210, 200], to: [235, 204, 194] }),
  }),
  g: Object.freeze({ frame: Object.freeze({ from: [221, 227, 224], to: [214, 218, 216] }) }),
  // The gold title bar by the gold TYPE bar's tone (the same paint): its own
  // paper reads white on the pack (luma > 254), from which no gain can be
  // read (toneSourceRegions' gain fades to neutral at white).
  m: Object.freeze({
    title: Object.freeze({ from: [251, 243, 238], to: [244, 237, 228] }),
    type: Object.freeze({ from: [251, 243, 238], to: [244, 237, 228] }),
  }),
});
/** The MH2 pack's toned files (MH2_PRINT_TONES): each region through the
 *  pack's own mask of that name. */
export const MH2_SOURCE_TONES = Object.freeze(
  Object.fromEntries(
    Object.entries(MH2_PRINT_TONES).map(([letter, tones]) => [
      mh2FrameFile(letter),
      Object.freeze({
        masks: Object.freeze(Object.fromEntries(Object.keys(tones).map((region) => [region, MH2_MASK[region]]))),
        tones,
        table: `MH2_PRINT_TONES.${letter}`,
      }),
    ]),
  ),
);
/** The two-colour split's ramp, % of the card's width: 4.6b's untilted
 *  pinline ramp, for the pinline and the box (one mask in this pack) and the
 *  crown alike (see above). */
export const MH2_PAIR_RAMP = Object.freeze([...PAIR_RAMPS.pinline]);
/** A hybrid's two colour fields: 4.6b's frame ramp. */
export const MH2_HYBRID_FIELD_RAMP = Object.freeze([...PAIR_RAMPS.frame]);
/** The spell frame's plates by colour key: the colour's; `c` (the colourless
 *  key, and the hybrid dress's plate) the artifact's silver. */
const MH2_PT = Object.freeze(perColor((k) => `${MH2}/${k === "c" ? "a" : k}pt.png`));
/** The artifact dress's plates: the artifact's silver under every key, as
 *  every artifact of the run prints it (#328, #341, #360, #364). */
const MH2_ARTIFACT_PT = Object.freeze(perColor(() => `${MH2}/apt.png`));
/**
 * The plates' RIM (TODO 4.67, owner 2026-12-02): each of the pack's
 * 'Power/Toughness' images is a 306 × 151 patch of the card's corner — the
 * text box's paper above and left of the plate, the box foot, the black
 * border; opaque on five of them, the gold and silver plates already clear
 * on the paper but not on the box foot or the black — drawn over the rules
 * text, so the rules kept out of the whole patch (a long text fell to the
 * 42 px floor). Each plate is cleared outside its OWN rim (alpha × the
 * coverage of its outline within MARGIN px — scripts/lib/plate-rim.mjs; the
 * colour is never touched, and the master under it shows): the outline is
 * traced on that plate's pixels by traceRimPolygon with the inputs below and
 * recorded as data (MH2_PLATE_RIMS, printed by scripts/trace-plate-rims.mjs,
 * which --check holds to the pack's files; so does
 * tests/unit/frames/mh2-plate-rims.test.ts where the source cache is). No
 * pixel of the OUTLINE loses alpha — the black side's every non-black
 * pixel, and on the paper side the outline's dark (luma < 60) out to the
 * paper past it, whatever runs into it with no paper between — judged by
 * scripts/lib/plate-rim-check.mjs outlineBites, which reads pixels only
 * (never the tracer), on the pack's files and on the published plates
 * (that test). The paper, the hatch strokes standing apart from the
 * outline, lighter stubs, the box foot and the patch's black go.
 *
 * Per plate, by its letter in the pack (`a` the artifact's silver, which the
 * spell frame's `c` and every key of the artifact dress draw): `mode` (the
 * opaque plates' outline, or the gold and silver plates' own alpha edge),
 * the paper's luma beside the outline, the black border's seeds, the left
 * side's GUIDE (rows → x, read on the plate: the outline's place, within
 * WINDOW px) down to the last row above the box foot's black, and the top's
 * guide (columns → y) from the top-left corner to the top line's end;
 * `top.soft` (b: its top line blurs into the paper — the edge follows the
 * blur), `top.clip` (the gold plate's double rule, below) and
 * `overFrameDark` (the regions cut although the outline's rule would keep
 * them), each with its reason.
 */
/**
 * The gold plate's right side runs on up past its top line into the patch's
 * black corner (plate x 280–283, rows 4–12: black, its tip anti-aliased,
 * with the pack's clear paper above it). The outline's rule keeps it — a cut
 * leaves black under paper in column 281 — and it alone set the keep-out's
 * top 3 px above the gold posts' (PLATE_INK top 4 px, not 7), so a long
 * text fell from 52 px to 44 on every key. It lies over every master that
 * draws the gold plate's pure black (the frame's dark column: m and the ten
 * gold-split pairs, luma 0), so cutting it changes nothing visible (owner
 * 2026-12-02, option 2): the tracer puts the top there at the region's foot
 * and scripts/lib/plate-rim-check.mjs outlineBites allows a bite only when
 * every pixel it lost lies inside the region (tests/unit/frames/
 * mh2-plate-rims.test.ts proves the master's black under it).
 */
/**
 * The gold plate's top is a DOUBLE RULE: an upper stroke at rows 7–8 joined
 * to the main line (rows 13–14) by short posts. Kept whole from the upper
 * stroke's top, row 7, and cut above it — EVERY stroke tip that rises past
 * row 7 is cut there (rows 4–6: 59 half-opaque pixels over 35 columns, the
 * corner's black at x 277–279 among them; the stroke itself dips to them at
 * x 82–83 and 243–245). Cutting the upper stroke between the posts left black knobs
 * standing on the line (the independent check, 2026-12-02); row 7 is the
 * posts' own top, so the keep-out loses nothing (a long text keeps 52 px).
 * The tracer sets the top line there; outlineBites allows a bite only above
 * it (`overFrameDark`'s rule: every pixel lost inside the region).
 */
export const MH2_GOLD_DOUBLE_RULE = Object.freeze({
  row: 7,
  reason: "the gold plate's double rule kept whole from its upper stroke's top, row 7, and every stroke tip cut above it: the posts' own top, where a long text keeps 52 px",
});
export const MH2_GOLD_TOP_RIGHT_RUN = Object.freeze({
  x: Object.freeze([280, 283]),
  y: Object.freeze([4, 12]),
  reason: "the gold plate's right side running up past its top line into the patch's black corner, over the masters' pure black (owner 2026-12-02: cut so a long text keeps 52 px)",
});
export const MH2_PLATE_RIM_TRACE = Object.freeze({
  w: Object.freeze({ mode: "outline", core: 60, paper: 235, seeds: [[0, 150], [305, 150], [305, 60]], left: { guide: [[19, 59], [25, 56], [30, 53], [35, 51], [40, 48], [45, 46], [50, 45], [60, 44], [101, 44], [102, 47]], to: 102 }, top: { guide: [[59, 18], [278, 18]], from: 59, to: 252 } }),
  u: Object.freeze({ mode: "outline", core: 100, paper: 235, seeds: [[0, 150], [305, 150], [305, 60]], left: { guide: [[19, 60], [22, 58], [28, 53], [35, 50], [40, 48], [45, 46], [50, 45], [101, 45], [102, 46]], to: 102 }, top: { guide: [[60, 18], [200, 18], [228, 16], [278, 16]], from: 60, to: 252 } }),
  b: Object.freeze({ mode: "outline", core: 60, paper: 235, seeds: [[0, 150], [305, 150], [305, 60]], left: { guide: [[16, 58], [20, 54], [25, 51], [30, 48], [35, 46], [40, 44], [50, 42], [60, 40], [101, 40], [102, 44]], to: 102 }, top: { guide: [[58, 17], [278, 16]], from: 58, to: 252, soft: true } }),
  r: Object.freeze({ mode: "outline", core: 60, paper: 235, seeds: [[0, 150], [305, 150], [305, 60]], left: { guide: [[15, 57], [18, 56], [22, 53], [30, 50], [40, 49], [50, 48], [60, 47], [80, 47], [90, 48], [99, 50], [102, 51]], to: 102 }, top: { guide: [[57, 16], [150, 15], [278, 14]], from: 57, to: 252 } }),
  g: Object.freeze({ mode: "outline", core: 60, paper: 235, seeds: [[0, 150], [305, 150], [305, 60]], left: { guide: [[18, 60], [20, 57], [25, 54], [30, 51], [35, 49], [40, 47], [45, 46], [50, 45], [55, 44], [101, 44], [102, 46]], to: 102 }, top: { guide: [[60, 19], [278, 19]], from: 60, to: 252 } }),
  m: Object.freeze({
    mode: "alpha",
    paper: 235,
    seeds: [[0, 150], [305, 150], [305, 60]],
    left: { guide: [[14, 53], [16, 52], [18, 50], [20, 49], [24, 47], [28, 46], [30, 45], [40, 43], [50, 40], [60, 39], [70, 37], [99, 38], [100, 38]], to: 100 },
    top: { guide: [[53, 14], [278, 14]], from: 53, to: 282, clip: MH2_GOLD_DOUBLE_RULE },
    overFrameDark: Object.freeze([MH2_GOLD_TOP_RIGHT_RUN]),
  }),
  a: Object.freeze({ mode: "alpha", paper: 235, seeds: [[0, 150], [305, 150], [305, 60]], left: { guide: [[20, 60], [22, 57], [26, 57], [30, 55], [40, 49], [50, 46], [60, 44], [70, 41], [100, 42]], to: 100 }, top: { guide: [[60, 15], [120, 14], [216, 13], [278, 14]], from: 60, to: 282 } }),
});
const rimOutline = (points) => Object.freeze(points.map((p) => Object.freeze(p)));
/** The traced outlines in the plate image's px (data: `node
 *  scripts/trace-plate-rims.mjs` prints this block). */
export const MH2_PLATE_RIMS = Object.freeze({
  w: rimOutline([[59,18],[60,18],[60,16],[73,16],[73,20],[80,21],[80,18],[83,15],[85,15],[85,21],[94,21],[94,20],[110,21],[110,19],[111,19],[111,21],[113,21],[113,20],[114,21],[115,20],[117,20],[117,21],[126,21],[126,19],[127,19],[127,21],[133,21],[133,19],[135,21],[139,21],[139,20],[141,20],[141,21],[146,21],[146,20],[147,21],[152,21],[152,19],[155,20],[157,17],[159,17],[160,20],[164,20],[164,18],[168,18],[168,19],[171,19],[172,21],[174,21],[174,19],[176,20],[176,18],[178,18],[178,19],[184,19],[184,18],[190,18],[190,19],[191,18],[193,18],[193,19],[194,18],[204,18],[204,19],[207,19],[207,18],[210,18],[210,19],[217,19],[217,20],[218,20],[218,18],[221,19],[221,20],[222,20],[222,18],[226,18],[226,19],[230,18],[230,19],[235,19],[236,21],[239,21],[239,19],[243,19],[243,18],[250,18],[250,19],[253,18],[253,20],[259,20],[259,19],[280,20],[280,19],[285,19],[285,20],[279,20],[279,21],[283,21],[284,24],[287,24],[287,26],[289,27],[291,33],[293,34],[293,37],[294,37],[293,39],[294,39],[295,45],[297,45],[296,47],[297,47],[297,51],[299,53],[299,60],[300,60],[300,63],[301,63],[301,94],[300,94],[300,100],[299,100],[299,107],[298,107],[298,110],[297,110],[297,115],[295,117],[295,121],[293,122],[293,126],[291,127],[291,130],[289,131],[289,134],[286,137],[287,140],[285,140],[284,143],[270,143],[270,144],[68,144],[68,143],[66,143],[65,140],[63,139],[63,137],[61,136],[56,124],[55,124],[55,121],[54,121],[54,118],[53,118],[53,115],[52,115],[52,111],[51,111],[50,103],[44,103],[44,100],[40,100],[41,98],[43,98],[43,91],[42,91],[43,64],[44,64],[43,50],[46,49],[45,45],[48,42],[51,41],[51,40],[47,40],[47,38],[50,37],[49,36],[49,31],[51,31],[52,28],[54,28],[54,26],[51,25],[51,24],[59,23],[59,21],[58,21]]),
  u: rimOutline([[60,18],[66,18],[66,21],[67,21],[70,16],[72,18],[75,18],[75,19],[77,19],[77,17],[78,18],[92,17],[93,19],[96,19],[96,18],[102,18],[102,19],[105,19],[105,18],[106,19],[110,19],[110,18],[113,18],[113,19],[118,19],[118,18],[122,18],[122,19],[128,19],[128,18],[141,19],[141,17],[145,17],[145,19],[147,19],[147,18],[150,18],[150,19],[153,19],[153,18],[154,19],[165,19],[165,18],[166,19],[170,19],[170,18],[171,19],[172,18],[196,19],[196,17],[201,18],[201,16],[203,17],[203,15],[204,16],[208,16],[208,15],[209,16],[224,16],[224,15],[249,16],[249,14],[250,15],[253,14],[253,16],[257,15],[258,17],[262,17],[263,15],[267,15],[267,17],[275,17],[277,15],[285,15],[285,22],[287,23],[288,27],[290,28],[290,30],[291,30],[291,32],[294,36],[294,39],[296,41],[296,45],[298,47],[300,60],[301,60],[301,66],[302,66],[301,102],[300,102],[300,108],[299,108],[299,111],[298,111],[298,116],[296,118],[296,122],[294,124],[294,127],[293,127],[290,135],[288,136],[288,138],[287,138],[287,140],[284,144],[67,144],[66,141],[64,140],[64,138],[62,137],[60,131],[58,130],[57,126],[56,126],[55,120],[54,120],[53,115],[52,115],[52,110],[51,110],[50,103],[43,103],[43,91],[42,91],[42,88],[40,88],[40,81],[42,81],[42,72],[43,72],[43,66],[41,65],[41,60],[45,59],[45,55],[44,55],[43,50],[48,45],[48,42],[49,42],[48,37],[51,36],[51,29],[53,28],[53,27],[50,27],[51,26],[50,24],[53,23],[53,22],[57,22],[58,20],[60,20]]),
  b: rimOutline([[58,12],[60,11],[60,17],[65,17],[65,20],[66,19],[71,19],[71,21],[73,21],[73,15],[75,17],[79,17],[82,14],[82,17],[83,17],[85,12],[86,12],[86,21],[91,21],[91,15],[94,16],[95,18],[101,18],[101,19],[106,18],[106,17],[107,18],[114,17],[114,18],[124,18],[124,19],[126,19],[127,16],[129,16],[130,18],[133,18],[133,17],[141,18],[141,17],[148,17],[148,16],[153,17],[155,15],[157,15],[159,17],[161,17],[161,16],[173,17],[175,15],[187,16],[187,15],[200,15],[200,14],[204,14],[206,16],[221,16],[221,15],[223,15],[223,16],[230,16],[230,15],[233,16],[233,15],[241,15],[242,12],[243,12],[243,18],[246,18],[246,12],[247,12],[247,15],[250,15],[250,18],[251,17],[253,17],[253,18],[283,18],[283,21],[284,21],[285,25],[287,26],[290,37],[292,39],[295,39],[295,41],[296,41],[298,51],[299,51],[299,54],[297,54],[297,55],[300,55],[301,69],[302,69],[302,96],[301,96],[300,109],[299,109],[299,114],[298,114],[295,126],[294,126],[289,138],[287,139],[287,141],[284,144],[67,144],[64,141],[64,139],[62,138],[62,136],[61,136],[60,132],[58,131],[58,128],[57,128],[57,126],[55,124],[50,103],[37,103],[37,80],[39,79],[38,64],[40,63],[41,58],[42,58],[42,56],[40,56],[40,52],[43,50],[43,47],[36,47],[36,46],[38,44],[40,44],[41,42],[43,42],[44,39],[46,39],[48,34],[40,34],[40,33],[42,33],[46,29],[50,29],[50,25],[58,17]]),
  r: rimOutline([[57,20],[59,18],[59,15],[60,16],[77,16],[77,15],[79,15],[79,17],[81,19],[83,14],[84,14],[84,11],[85,11],[85,17],[93,16],[93,18],[97,18],[97,16],[98,16],[98,18],[101,18],[101,16],[107,16],[107,17],[112,16],[113,17],[113,15],[115,15],[116,18],[121,18],[121,16],[129,16],[129,17],[133,18],[133,16],[136,17],[136,15],[138,15],[139,18],[143,18],[143,15],[145,15],[145,17],[146,16],[149,17],[149,15],[150,15],[151,18],[155,18],[155,15],[158,17],[158,15],[161,16],[161,14],[165,14],[165,16],[168,16],[168,14],[174,14],[174,18],[177,18],[177,17],[181,16],[181,14],[184,14],[184,16],[187,16],[187,14],[190,14],[191,17],[193,17],[193,15],[195,16],[195,14],[199,14],[199,17],[201,17],[202,14],[205,14],[205,16],[208,16],[208,14],[217,14],[218,17],[220,17],[221,14],[224,14],[224,16],[225,16],[225,14],[230,14],[230,16],[232,16],[232,14],[238,14],[239,18],[241,18],[244,15],[244,13],[245,13],[245,16],[247,16],[247,15],[251,16],[251,13],[252,13],[253,16],[275,16],[275,17],[276,16],[285,16],[285,20],[273,20],[273,21],[286,22],[287,25],[289,26],[293,36],[294,36],[294,40],[291,40],[291,41],[274,41],[274,42],[295,42],[298,46],[299,53],[300,53],[301,67],[302,67],[302,94],[301,94],[300,106],[299,106],[299,109],[298,109],[298,111],[299,111],[298,112],[298,117],[297,117],[296,123],[294,125],[294,128],[293,128],[290,136],[288,137],[288,139],[286,140],[286,142],[284,144],[67,144],[65,142],[64,138],[62,137],[62,135],[60,134],[60,128],[58,127],[58,124],[57,124],[57,122],[56,122],[56,120],[54,118],[51,103],[42,103],[42,91],[41,91],[41,86],[42,85],[47,85],[47,82],[42,82],[42,78],[41,78],[41,70],[48,70],[48,69],[41,69],[41,67],[43,67],[42,64],[44,64],[43,63],[44,49],[46,47],[46,42],[48,40],[48,36],[50,36],[49,34],[51,34],[50,29],[53,29],[52,27],[53,27],[53,25],[55,25],[55,24],[52,24],[52,23],[56,23],[56,20],[58,20],[57,19],[58,16],[57,16]]),
  g: rimOutline([[60,22],[69,22],[69,21],[80,22],[80,20],[83,20],[83,21],[85,20],[86,22],[207,22],[207,19],[212,19],[212,20],[216,20],[216,19],[219,19],[219,20],[228,20],[228,19],[229,20],[285,20],[286,24],[290,28],[290,30],[291,30],[291,32],[294,36],[294,39],[296,41],[298,51],[299,51],[299,54],[300,54],[301,68],[302,68],[302,96],[301,96],[301,104],[300,104],[299,114],[298,114],[298,118],[296,120],[295,126],[294,126],[289,138],[286,140],[286,142],[284,144],[66,144],[66,142],[64,141],[64,139],[60,135],[60,133],[58,131],[58,128],[57,128],[57,126],[55,124],[55,121],[54,121],[54,118],[53,118],[53,115],[52,115],[52,111],[51,111],[50,103],[40,103],[41,77],[42,77],[41,65],[44,65],[44,63],[45,63],[45,55],[46,55],[45,50],[47,50],[48,44],[50,42],[50,38],[53,35],[53,31],[54,31],[54,29],[56,27],[56,24],[60,24]]),
  m: rimOutline([[53,7],[280,7],[280,13],[283,13],[283,20],[286,24],[286,27],[288,28],[288,31],[290,33],[290,36],[291,36],[291,39],[292,39],[292,42],[293,42],[293,45],[294,45],[294,48],[295,48],[295,51],[296,51],[295,55],[297,55],[298,79],[299,79],[299,87],[294,92],[294,93],[297,93],[297,97],[295,98],[295,100],[296,100],[295,108],[294,108],[290,123],[289,123],[283,137],[281,139],[273,140],[273,141],[251,141],[251,142],[229,142],[229,143],[67,143],[67,142],[65,142],[66,138],[62,138],[62,136],[60,135],[60,133],[59,133],[57,127],[56,127],[56,124],[55,124],[55,121],[54,121],[54,118],[53,118],[53,115],[52,115],[50,103],[46,103],[45,101],[38,101],[40,96],[39,96],[39,86],[38,86],[38,83],[37,83],[37,67],[39,65],[39,55],[40,55],[41,45],[42,45],[42,42],[43,42],[44,32],[45,32],[45,30],[47,28],[47,24],[48,24],[50,18],[53,15]]),
  a: rimOutline([[60,17],[61,16],[70,16],[70,15],[113,16],[113,15],[162,15],[162,14],[211,14],[211,13],[255,13],[255,14],[263,14],[263,15],[283,15],[283,16],[285,16],[285,21],[288,24],[288,26],[290,27],[290,29],[291,29],[294,37],[295,37],[295,40],[297,42],[297,45],[298,45],[298,48],[299,48],[299,53],[300,53],[300,58],[301,58],[301,64],[302,64],[302,96],[301,96],[301,102],[300,102],[300,107],[299,107],[299,110],[298,110],[298,114],[297,114],[295,123],[292,127],[293,130],[292,130],[290,136],[288,137],[288,139],[286,140],[286,142],[284,144],[67,144],[65,142],[65,140],[63,139],[62,135],[60,134],[60,131],[59,131],[57,125],[56,125],[57,122],[55,122],[55,116],[53,115],[53,110],[52,110],[52,107],[51,107],[51,103],[42,103],[44,95],[41,93],[44,90],[43,89],[44,86],[42,84],[42,79],[43,79],[43,76],[44,76],[43,66],[42,65],[45,64],[45,62],[46,62],[46,58],[47,58],[47,54],[48,54],[48,50],[49,50],[48,47],[50,47],[49,43],[51,43],[51,39],[56,34],[56,31],[58,29],[57,26],[59,26]]),
});
/** A template's plates' outlines by colour key — the files MH2_PT and
 *  MH2_ARTIFACT_PT draw. */
const MH2_PT_RIMS = Object.freeze(perColor((k) => MH2_PLATE_RIMS[k === "c" ? "a" : k]));
const MH2_ARTIFACT_PT_RIMS = Object.freeze(perColor(() => MH2_PLATE_RIMS.a));
/** A coloured artifact (the artifact dress's w u b r g m): the artifact
 *  frame whole, then the colour's pinline and box, title bar and type bar
 *  through the pack's masks — CC's own recipe (creator-23.js
 *  cardFrameProperties), as #328 / #341 print it. */
const mh2ColouredArtifact = (k) => [layer(mh2FrameFile("a")), layer(mh2FrameFile(k), MH2_MASK.pinline), layer(mh2FrameFile(k), MH2_MASK.title), layer(mh2FrameFile(k), MH2_MASK.type)];
/** The split pinline and box (one mask in this pack): the pair's two files
 *  lerped across MH2_PAIR_RAMP through the Pinline/Rules mask. */
const mh2SplitPinline = (a, b) => ({ src: mh2FrameFile(a), right: mh2FrameFile(b), ramp: [...MH2_PAIR_RAMP], mask: MH2_MASK.pinline });
/**
 * The layers of one MH2 pair master. `kind` "m15" (the spell frame) or
 * "artifact" (its artifact dress); `dress` "split" or "hybrid" (the spell
 * frame only):
 *   • split: the gold frame whole, the split pinline and box;
 *   • hybrid: the two colour frames lerped across the frame ramp, the
 *     ARTIFACT frame's title and type bars (#375 Ravenous Squirrel), the
 *     split pinline and box;
 *   • artifact: the artifact frame whole, the GOLD title and type bars, the
 *     split pinline and box (#360, #362, #364).
 */
export function mh2PairLayers(pair, dress, kind) {
  const [a, b] = pairSides(pair);
  if (kind === "artifact") {
    if (dress !== "split") throw new Error(`mh2PairLayers: the artifact dress draws the split pair only (${dress})`);
    return [layer(mh2FrameFile("a")), layer(mh2FrameFile("m"), MH2_MASK.title), layer(mh2FrameFile("m"), MH2_MASK.type), mh2SplitPinline(a, b)];
  }
  if (kind !== "m15") throw new Error(`mh2PairLayers: unknown kind ${kind}`);
  if (dress === "hybrid") {
    return [
      { src: mh2FrameFile(a), right: mh2FrameFile(b), ramp: [...MH2_HYBRID_FIELD_RAMP] },
      layer(mh2FrameFile("a"), MH2_MASK.title),
      layer(mh2FrameFile("a"), MH2_MASK.type),
      mh2SplitPinline(a, b),
    ];
  }
  if (dress !== "split") throw new Error(`mh2PairLayers: unknown dress ${dress}`);
  return [layer(mh2FrameFile("m")), mh2SplitPinline(a, b)];
}
const MH2_TONE_NOTE =
  "toned onto the prints by the ring's one rule (raw scan medians over the run's mono-colour, gold and colourless printings, each registered on the pack's master; a region ≥ 9 levels off on a channel is toned — MH2_PRINT_TONES through MH2_SOURCE_TONES, recorded under sourceTones) as each FILE loads, so every master and pair drawn from it carries the same pixels";
const MH2_NOTES = [
  "w u b r g m = the pack's colour frames whole (mh2/<k>.png, 1500x2100 NATIVE — no resample), as the Modern Horizons 2 sketch showcase prints them (MH2 #327–380 but the walkers #363 / #367 / #368, the aftermath #376, the saga #380 and the Vehicle #378: 48 printings); the pack's window, bars, box and plate are the regular M15 frame's, so nothing is re-cut",
  "c = the pack's 'Artifact Frame' (mh2/a.png, the steel-grey sketch): the pack draws no colourless frame, and the run's colourless printing is an artifact that prints it (#379 Kaldra Compleat)",
  `two-colour pair masters (the split dress: #361, #366, #369–374, #377 — the gold field and bars, the pinline and box in the pair's colours, first on the left; the hybrid dress <pair>-h: #375 Ravenous Squirrel — the two colour fields lerped across ${MH2_HYBRID_FIELD_RAMP[0]} → ${MH2_HYBRID_FIELD_RAMP[1]} %W under the artifact frame's silver bars): the split pinline and box are the pair's two files lerped across ${MH2_PAIR_RAMP[0]} → ${MH2_PAIR_RAMP[1]} %W (4.6b's untilted pinline ramp) through the pack's one Pinline/Rules mask — not the pack's 'Pinline/Rules (Right Half)' mask, which turns the box's foot at 533 px where print turns it at ~740 (#369, #371, #373, #374)`,
  "plates = the pack's 'Power/Toughness' boxes (mh2/<k>pt.png, 306x151 at its bounds 1122/1847 px, 1:1): the colour's; c = the artifact's silver (apt.png) — the colourless key's and the hybrid dress's plate (#375 prints it); a gold-split pair draws pt/m; each is a patch of the card's corner, its paper, box foot and border cleared outside that plate's own traced rim (MH2_PLATE_RIMS, owner 2026-12-02) so the rules keep out of the plate alone",
  MH2_TONE_NOTE,
];
const MH2_ARTIFACT_NOTES = [
  "c = the pack's 'Artifact Frame' whole (mh2/a.png): #379 Kaldra Compleat; coloured artifacts (w u b r g m) = that frame with the colour's pinline and text box, title bar and type bar through the pack's Pinline/Rules, Title and Type masks — CC's own coloured-artifact recipe over this pack, as #328 Esper Sentinel (w) and #341 Thought Monitor (u) print it: the artifact's grey field, the colour's bars and box",
  `the ten pairs (the split dress) = the artifact frame whole, the GOLD title and type bars (mh2/m.png through Title and Type), the pinline and box lerped between the pair's two files across ${MH2_PAIR_RAMP[0]} → ${MH2_PAIR_RAMP[1]} %W through the Pinline/Rules mask (#360 Arcbound Shikari r|w, #362 Combine Chrysalis g|u, #364 Ethersworn Sphinx w|u); no hybrid dress (no hybrid artifact is printed)`,
  "plates = the pack's artifact plate (mh2/apt.png, 306x151 at 1122/1847 px, 1:1) under every key: every artifact of the run prints the silver plate whatever its colour (#328, #341, #360, #364); its paper cleared outside its own traced rim (MH2_PLATE_RIMS.a)",
  MH2_TONE_NOTE,
];
/**
 * The sketch showcase's legendary crown (TODO 4.67): the pack's 'Legend
 * Crown' per key (`mh2/crowns/<k>.png`, 1500 × 391 at its bounds 0 / 0 of the
 * 1500 × 2100 card: 1:1) — the card's black top and the sketched arch over
 * the title bar, the bar itself clear — cut at the one card corner and
 * cropped to rows 0–390. Keys: w u b r g, m (gold), a (the artifact's: the
 * colourless key maps c → a) and the ten pairs, the first colour's crown and
 * the second's lerped across MH2_PAIR_RAMP (print blends a pair's crowns:
 * #366, #370, #377).
 */
export const MH2_CROWN_BAND = Object.freeze({
  source: `${MH2}/crowns`,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", ...TWO_COLOR_PAIRS]),
  crown: Object.freeze({ leftPct: 0, topPct: 0, widthPct: 100, heightPct: (391 / 2100) * 100 }),
  compositeSize: Object.freeze({ width: 1500, height: 2100 }),
  rows: 391,
});
/** The MH2 crown band's one layer for a key (a pair's two crowns lerped). */
export function mh2CrownLayers(key) {
  if (!MH2_CROWN_BAND.keys.includes(key)) throw new Error(`mh2CrownLayers: no crown for key ${key}`);
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [placed(`${MH2_CROWN_BAND.source}/${a}.png`, MH2_CROWN_BAND.crown, { right: `${MH2_CROWN_BAND.source}/${b}.png`, ramp: [...MH2_PAIR_RAMP] })];
  }
  return [placed(`${MH2_CROWN_BAND.source}/${key}.png`, MH2_CROWN_BAND.crown)];
}
/**
 * What the importer checks on the full 1500 × 2100 MH2 crown composite
 * (pure): nothing at or below the band's last row; the crown opaque across
 * the card's top (α ≥ 250 at (750, 20), the border's black, and at (40, 150),
 * the side border beside the bar — the pack draws the whole top); and the
 * title bar's interior clear (α 0 at (750, 160): the master's own bar shows
 * there).
 */
export function mh2CrownFindings(buf, width, height, rows) {
  return dblCrownFindings(buf, width, height, rows);
}

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild, wave 1): the Lord of the Rings RING showcase
// (`lotr`; LTR #302–331 and their surge-foil twins #794–823 — sixty
// printings, every one a legendary creature) from Card Conjurer's 'Ring'
// pack (packRing.js, `img/frames/lotr/`, 1500 × 2100 NATIVE: nothing is
// resampled). Its masters replace the 646 px MSE drawing (layout v65's
// correction). Self-contained: the template, its crown band and its stamp
// notch read only the constants below.
//   • masters: the pack's eight frames whole — w u b r g, m (gold: three
//     colours or more, and today a pair), `a` the pack's blue-grey
//     'Artifact Frame' (FrameProfile.artifactMasterKeys { c: "a" }) and `c`
//     the pack's brown 'Land Frame' (the pack has no colourless frame; the
//     scroll's split, #604: a colourless card that is no artifact is a land
//     on that run's prints). The ring run prints NONE of the three
//     (sixty legendary creatures: 14 mono, 12 two-colour, 4 gold) — `a` and
//     `c` follow the scroll's rule unprinted.
//   • the frame field runs to the card's TOP and SIDE edges (as every print
//     has it: no border there) and the bottom is the black border's
//     shoulders: the edge contract's `design` edges (lib/frames/
//     edge-contract.ts). The importer cuts the one card corner at the two
//     BOTTOM corners only (`keepCorners`); the top corners are design — a
//     square output keeps the frame field there (lib/frames/square-corners.ts
//     "frame"), and every round output cuts it anyway (the renderer's card
//     corner).
//   • the art window is the pack's round one, cut off by the title and type
//     bars: see-through (α < 16) on 150–1350 × 254–1160 px, its soft white
//     foot (α 90) down to row 1170, everything else opaque — so the pack's
//     own artBounds (149 / 252 / 1202 × 918) cover it as a plain slot, and
//     the frame hides the slot's corners round the circle.
//   • plates: the pack's eight P/T plates (268 × 134 at ptBounds 1148 /
//     1857) — the colourless key the artifact's plate (the plate follows the
//     colour key; the scroll's rule).
//   • not built: the pack's two-colour dress (replacementMasks 'Right Half'
//     = `lotr/maskRightHalf.png`: the colour frames split down the card —
//     LTR #316 / #318–327 / #330, 24 of the 60 printings: a follow-up, a
//     two-colour card draws the gold master today).
// ---------------------------------------------------------------------------
export const RING = "img/frames/lotr";
/** The ring pack's plates, by colour key (the colourless card's is the
 *  artifact's: the plate follows the colour key, as on the scroll). */
const RING_PT = Object.freeze(perColor((k) => `${RING}/pt/${k === "c" ? "a" : k}.png`));
const RING_PACK = "packRing.js 'Ring' (the Lord of the Rings ring showcase; groupShowcase-5.js)";
/** The ring's master corners the importer leaves SQUARE: the frame field
 *  runs into them on print (lib/frames/square-corners.ts "frame"). */
export const RING_KEEP_CORNERS = Object.freeze(["tl", "tr"]);

/**
 * The ring pack's colours toned onto its prints (owner 2026-10-22, the #607
 * review: Card Conjurer's text-box paper is 40–60 levels off print on u / b
 * / r / g, where the MSE masters were within ~3). Measured on the Scryfall
 * PNGs at 1500 × 2100 (LTR #302–306 w, #307–308 u, #309–311 b, #312 r,
 * #313–315 g, #317 / #328 / #329 / #331 gold; the scans of one colour agree
 * to 1 level, so the medians are these):
 *   • paper — the 85th luma percentile of the box 200–1100 × 1700–1820 px
 *     (the colour of the paper's light ground, its texture under it):
 *       w 218,212,191 → 213,206,179;  u 123,165,195 → 163,188,216;
 *       b 156,157,156 → 204,202,202;  r 210,136,126 → 216,177,146;
 *       g 123,170,141 → 184,202,188;  gold 228,208,155 → 212,187,133.
 *     Every key is ≥ 9 levels off on a channel (w 12 in blue, gold 16–22),
 *     so every colour key is toned; the pack's `a` and `l` frames have no
 *     print and stay as drawn.
 *   • frame field — CC paints the field, the bars' faces and the plate's
 *     face one flat colour; on print the field, the plate's face and (but
 *     on blue) the bars agree within 3 levels (median of the three): r
 *     118,34,34 → 108,46,41; g 13,68,45 → 36,65,48. Left as drawn: w
 *     (134,123,105 vs 134,127,108), b (44,43,39 vs 47,46,42), gold
 *     (158,124,78 vs 159,126,73) — ≤ 5 levels — and blue (44,51,103 vs
 *     46,52,94): its prints set the bars LIGHTER (60,69,106) than the field,
 *     so one tone of CC's single colour would move the bars 12 off to fix
 *     the field by 9.
 * Through toneSourceRegions (UB_PRINT_TONES' function): per-channel gain at
 * the region's tone, fading to the neutral gain toward white, so a
 * highlight keeps its hue. The paper region is the pack's own Rules mask
 * (lotr/rules.png); the field region the pixels of the FILE near its flat
 * colour (nearRegionPlane: full within 2 levels, none past 24 — the cream
 * inscription and rims are far from it), so the crowns and plates, which
 * repaint the field, take the same tone as the masters.
 */
export const RING_PRINT_TONES = Object.freeze({
  paper: Object.freeze({
    w: Object.freeze({ from: [218, 212, 191], to: [213, 206, 179] }),
    u: Object.freeze({ from: [123, 165, 195], to: [163, 188, 216] }),
    b: Object.freeze({ from: [156, 157, 156], to: [204, 202, 202] }),
    r: Object.freeze({ from: [210, 136, 126], to: [216, 177, 146] }),
    g: Object.freeze({ from: [123, 170, 141], to: [184, 202, 188] }),
    m: Object.freeze({ from: [228, 208, 155], to: [212, 187, 133] }),
  }),
  field: Object.freeze({
    r: Object.freeze({ from: [118, 34, 34], to: [108, 46, 41] }),
    g: Object.freeze({ from: [13, 68, 45], to: [36, 65, 48] }),
  }),
});
/** The field region: full coverage within `full` levels (max channel) of
 *  the tone's `from`, none past `none`, linear between. */
export const RING_FIELD_NEAR = Object.freeze({ full: 2, none: 24 });
/**
 * A region of an image's OWN pixels: the coverage plane (0–255) of the
 * pixels near `rgb` — 255 within `full` levels on every channel, 0 past
 * `none` on any, linear between; a transparent pixel 0. Pure.
 */
export function nearRegionPlane(buf, width, height, rgb, { full, none }) {
  const n = width * height;
  if (buf.length !== n * 4) throw new Error(`nearRegionPlane: the image is not ${width}x${height} RGBA`);
  if (!(none > full && full >= 0)) throw new Error(`nearRegionPlane: bad range ${full}–${none}`);
  const plane = new Uint8Array(n);
  for (let p = 0; p < n; p += 1) {
    const o = p * 4;
    if (buf[o + 3] === 0) continue;
    const d = Math.max(Math.abs(buf[o] - rgb[0]), Math.abs(buf[o + 1] - rgb[1]), Math.abs(buf[o + 2] - rgb[2]));
    plane[p] = d <= full ? 255 : d >= none ? 0 : Math.round((255 * (none - d)) / (none - full));
  }
  return plane;
}
/** One ring file's tone entry: the paper through the Rules mask (a file
 *  drawn on the whole card, or at `at` — the stamp piece, its box cut from
 *  the mask), the field by its own colour. */
function ringSourceTone(key, { paper, at = null }) {
  const tones = {};
  const masks = {};
  const near = {};
  if (paper && RING_PRINT_TONES.paper[key]) {
    tones.paper = RING_PRINT_TONES.paper[key];
    masks.paper = `${RING}/rules.png`;
  }
  if (RING_PRINT_TONES.field[key]) {
    tones.field = RING_PRINT_TONES.field[key];
    near.field = RING_FIELD_NEAR;
  }
  if (!Object.keys(tones).length) return null;
  return Object.freeze({ masks: Object.freeze(masks), near: Object.freeze(near), ...(at ? { maskAt: at } : {}), tones: Object.freeze(tones), table: `RING_PRINT_TONES (${key})` });
}
/** The ring's toned files: masters (paper + field), crowns and plates
 *  (field), stamp pieces (paper, the mask cut at the piece's place). */
export const RING_SOURCE_TONES = Object.freeze(
  Object.fromEntries(
    ["w", "u", "b", "r", "g", "m"].flatMap((k) =>
      [
        [`${RING}/${k}.png`, ringSourceTone(k, { paper: true })],
        [`${RING}/crown/${k}.png`, ringSourceTone(k, { paper: false })],
        [`${RING}/pt/${k}.png`, ringSourceTone(k, { paper: false })],
        [`${RING}/stamp/${k}.png`, ringSourceTone(k, { paper: true, at: { x: 644, y: 1893 } })],
      ].filter(([, t]) => t !== null),
    ),
  ),
);
const RING_NOTES = [
  "w u b r g m = the pack's colour frames whole (lotr/<k>.png, 1500x2100 NATIVE — no resample), as the LTR ring showcase prints them (LTR #302–331, #794–823)",
  "a = the pack's blue-grey 'Artifact Frame' (lotr/a.png): the master a colourless ARTIFACT paints (FrameProfile.artifactMasterKeys { c: 'a' }); c = the pack's brown 'Land Frame' (lotr/l.png) — the pack draws no colourless frame. The ring run prints neither (sixty legendary creatures, every one coloured): the scroll's split (#604) applied unprinted",
  "corners: the one card corner cut at the two BOTTOM corners (the black border's shoulders, as on every Card Conjurer master); the TOP corners kept square — the frame field runs to the card's top and side edges on every print, so a square output keeps it there (lib/frames/square-corners.ts 'frame'); a round output cuts it at render",
  "plates = the pack's eight plates (lotr/pt/<k>.png, 268x134 at ptBounds 1148/1857 px); c = the artifact's plate (the plate follows the colour key); the land plate is not published (no land creature prints on the frame)",
  "toned onto the prints (owner 2026-10-22; RING_PRINT_TONES through RING_SOURCE_TONES, recorded under sourceTones): the text-box paper of w u b r g and gold through the pack's Rules mask, and the frame field of r and g (the field, the bars' faces and the plate's face — one flat colour in the pack — by their own colour), as each FILE loads, so the masters, crowns, plates and stamp pieces drawn from it agree",
  "geometry as drawn (owner 2026-10-22): the pack draws its top block (edge inscription, title bar and rim) 12 px lower than the prints and its box bottom and plate 6 px higher — known and accepted; no flat zone allows a lossless re-cut of the top (the rim would thicken), so the slots ride the pack's own bars",
  "not built: the two-colour dress (replacementMasks 'Right Half' = lotr/maskRightHalf.png: the colour frames split down the card under the pack's bars — LTR #316, #318–327, #330 and their twins; a follow-up — a two-colour card draws the gold master today)",
];
/**
 * The ring's legendary crown (TODO 4.11): the pack's 'Legendary Crown'
 * (`lotr/crown/<k>.png`, 1500 × 272 at crownBounds 0 / 0) — the scalloped
 * cream title bar every print of the run carries (all sixty are
 * legendary), with the frame field round it: it repaints the whole top of
 * the card, so the band is rows 0–271 at 1:1, its two top corners kept
 * square as the masters' are.
 */
export const RING_CROWN_BAND = Object.freeze({
  source: `${RING}/crown`,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l"]),
  crown: Object.freeze({ leftPct: 0, topPct: 0, widthPct: 100, heightPct: (272 / 2100) * 100 }),
  compositeSize: Object.freeze({ width: 1500, height: 2100 }),
  rows: 272,
});
/** The ring crown band's one layer for a key. */
export function ringCrownLayers(key) {
  if (!RING_CROWN_BAND.keys.includes(key)) throw new Error(`ringCrownLayers: no crown for key ${key}`);
  return [placed(`${RING_CROWN_BAND.source}/${key}.png`, RING_CROWN_BAND.crown)];
}
/**
 * What the importer checks on the full 1500 × 2100 ring-crown composite
 * (pure): nothing below the band's rows; the frame field opaque across the
 * band's top row and down both side edges (the crown repaints the card's
 * top edge to edge — its corners kept square, `keepCorners`); and the
 * title bar's interior see-through (the master's own bar shows there:
 * x 200–1300 on row 170).
 */
export function ringCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  let edgeMin = 255;
  for (let x = 0; x < width; x += 1) edgeMin = Math.min(edgeMin, buf[x * 4 + 3]);
  for (let y = 0; y < rows; y += 1) edgeMin = Math.min(edgeMin, buf[(y * width) * 4 + 3], buf[(y * width + width - 1) * 4 + 3]);
  let interior = 0;
  for (let x = 200; x <= 1300; x += 1) interior = Math.max(interior, buf[(170 * width + x) * 4 + 3]);
  const failures = [];
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (edgeMin < 255) failures.push(`the frame field is α ${edgeMin} on the card's top or side edge (the crown repaints it edge to edge)`);
  if (interior > 0) failures.push(`the title bar's interior is α ${interior} on row 170 (the master's own bar shows there)`);
  return { lastAlphaRow, peakRow: 0, failures, summary: `edge α ≥ ${edgeMin}, title interior α ≤ ${interior}` };
}

/**
 * The ring's triangle stamp notch (TODO 4.11): the pack's per-colour
 * 'Holo Stamp' (`lotr/stamp/<k>.png`, 212 × 95 at stampBounds 644 / 1893:
 * the text box's rim stepped up round a black trapezoid) — 1:1 at HD, no
 * resample — cut to RING_NOTCH_BOX: 1 px round the piece (its soft edge
 * stops inside the box) and 10 px past its foot, so the Universes Beyond
 * hole (apex 1992.5) and its ring fit inside: below
 * the piece the box is clear but for that black ring, over the master's own
 * black border (lib/cards/template-layout.ts LOTR_HOLO_STAMP's rect).
 */
export const RING_NOTCH_BOX = Object.freeze({ x: 643, y: 1892, width: 214, height: 106 });
export const RING_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l"]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "a", "l"].map((k) => [k, `${RING}/stamp/${k}.png`]))),
  placeAt: Object.freeze({ x: 644, y: 1893, width: 212, height: 95 }),
  compositeSize: Object.freeze({ width: 1500, height: 2100 }),
  shape: Object.freeze({
    size: Object.freeze({ width: RING_NOTCH_BOX.width, height: RING_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (RING_NOTCH_BOX.x / 1500) * 100,
      topPct: (RING_NOTCH_BOX.y / 2100) * 100,
      widthPct: (RING_NOTCH_BOX.width / 1500) * 100,
      heightPct: (RING_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
});

/**
 * The pack's hologram capture blacked out of a ring notch piece (in place,
 * before blackoutAndCut): every pixel where the pack's stamp shape
 * (`stamp`: gray.png's alpha at the piece's place, cut to the box) is
 * non-zero, grown by `growPx` (Chebyshev), becomes opaque black. The pack
 * draws its triangle 8–10 px HIGHER than the printed stamp (gray.png's top
 * edge at 1915 px, the stamp hole's at 1924.6), so the hole's own ring
 * leaves a strip of it above the cut: the shape itself goes, then the hole.
 */
export function blackoutStampShape(buf, stamp, width, height, growPx, fillRgb = NOTCH_BLACK) {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let hit = false;
      for (let dy = -growPx; dy <= growPx && !hit; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -growPx; dx <= growPx; dx += 1) {
          const xx = x + dx;
          if (xx >= 0 && xx < width && stamp[yy * width + xx] > 0) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) continue;
      const o = (y * width + x) * 4;
      buf[o] = fillRgb[0];
      buf[o + 1] = fillRgb[1];
      buf[o + 2] = fillRgb[2];
      buf[o + 3] = 255;
    }
  }
  return buf;
}

/**
 * What the importer (and the unit test, on the published objects) checks
 * on a ring notch piece beside pieceNotchFindings (pure): every pixel where
 * the pack's stamp shape is non-zero is opaque black or transparent — no
 * pixel of the hologram capture is published.
 */
export function stampShapeBlackFindings(buf, stamp, width, height, fillRgb = NOTCH_BLACK) {
  let leaks = 0;
  for (let p = 0; p < width * height; p += 1) {
    if (!stamp[p]) continue;
    const o = p * 4;
    if (buf[o + 3] === 0) continue;
    if (buf[o + 3] !== 255 || buf[o] !== fillRgb[0] || buf[o + 1] !== fillRgb[1] || buf[o + 2] !== fillRgb[2]) leaks += 1;
  }
  return { leaks, failures: leaks ? [`${leaks} px of the pack's stamp shape are neither opaque ${fillRgb === NOTCH_BLACK ? "black" : fillRgb.join(",")} nor clear`] : [] };
}

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild, wave 2): the Streets of New Capenna ART DECO
// showcase (`sncartdeco`; SNC #296–340 — the 45 three-colour cards of the
// five families, 2022 — and their gilded-foil twins #361–405: 90 printings,
// every one single-faced, black-bordered, on the 2015 frame) from Card
// Conjurer's 'Golden Age (SNC)' pack (packSNCGilded.js,
// `img/frames/snc/gilded/`, 1500 × 2100 NATIVE: nothing is resampled). Card
// Conjurer names its packs the other way round from the prints: its 'Art
// Deco (SNC)' pack (packSNCArtDeco.js, snc/artDeco/) draws the pale Golden
// Age cards SNC #341–359 (Elspeth, Giada, the lands), and its 'Golden Age'
// pack is the black-and-gold filigree #296–340 print. An ADDITION: a new
// template, no stored card sits on it.
//   • ONE master for every key: the pack's 'Regular Frame' (gilded/m.png)
//     is the one gold filigree all 90 printings wear (every one is three
//     colours: GRW GUW BRU BGR BUW); the pack's 'GildedColored' frames
//     (gilded/colored/<k>.png, silver for the mono colours) are Card
//     Conjurer's own — no printing wears them — and are not imported.
//   • its crowned twin under every key (`<k>-legendary`, the profile's
//     crownMasters): the pack's 'Legendary Frame' (gilded/legendary/m.png),
//     the arch over the title bar every legendary printing of the run carries
//     (30 of 90). It is a whole master because the arch changes the
//     translucent bar under it (28,300 pixels differ, 10,843 of them
//     translucent) — no overlay can draw that.
//   • a real black border all round (the edge contract's ALL_BORDER), cut at
//     the one card corner; the prints' border is the black of SNC's own
//     regular printings on the same scans (22,19,14 both — the woodland rule):
//     true black, as drawn.
//   • the art runs under the title bar, the type bar and the text box (α 127
//     on 98–1399 × 116–1933, the twin's arch from 79): the profile's
//     underFrameArt; the window (α < 250 on 120–1379 × 238–1167) is its own
//     slot, the two meeting on the opaque gold round it.
//   • plates: the pack's one P/T plate (gilded/pt/m.png, 254 × 134 at its
//     bounds 1156 / 1857, 1:1) under every key.
//   • geometry kept as drawn: registered on the 45 non-gilded prints, the
//     pack's pillars, art-foot rim, type bar and box rim sit within 0–2 px of
//     print's; the plain prints draw their title bar 6–7 px LOWER than the
//     pack (the legendary prints and the pack's twin within 1 px), but the
//     pillars run unbroken from the title bar to the box, a gold texture no
//     row of which repeats (rows 69–1949 hold no two equal rows): no flat
//     zone, so nothing is re-cut and the slots ride the pack's own bars.
// ---------------------------------------------------------------------------
export const SNC_DECO = "img/frames/snc/gilded";
const SNC_DECO_PACK = "packSNCGilded.js 'Golden Age (SNC)' — the Streets of New Capenna Art Deco showcase, SNC #296–340 / #361–405 (groupShowcase-5.js; CC's 'Art Deco (SNC)' pack draws the Golden Age cards #341–359)";
/**
 * The pack's gold against print by the ring's one rule (raw scan medians; a
 * region ≥ 9 levels off is toned), the 45 non-gilded prints (#296–340;
 * Scryfall PNGs at 1500 × 2100), each registered block by block (the title
 * bar, each pillar, the type bars, the box) on the pack's gold, the median
 * of every print's median:
 *   • the gold (the pack's pixels of chroma ≥ 45, eroded 2 px for the read —
 *     the pillars, rims, title and type bars' rings and the box's frame):
 *     181,156,71 → 207,180,115 (quartiles 206–208 / 179–182 / 113–119) —
 *     26 / 24 / 44 off: TONED;
 *   • the plate's gold rim (30 creatures): 176,152,68 → 202,164,98 — 26 / 12
 *     / 30 off: TONED;
 *   • the plate's dark face: 20,16,24 → 20,19,21 — 3: as drawn;
 *   • the black border: 0,0,0, where the prints read 22,19,14 — and SNC's
 *     own regular black-bordered printings on the same scans read 22,19,14
 *     too (16 cards, #1–17): print's true black, as drawn.
 * The translucent bars and box lie over each card's art: no raw median to
 * tone by — as drawn (α 127). The gilded twins (#361–405) print the gold as
 * an embossed foil that scans near-black (25,24,13): a finish, not read.
 * Through toneSourceRegions on the file's own gold (chromaRegionPlane): a
 * per-channel gain at the region's tone, fading to the neutral gain toward
 * white.
 */
export const SNC_DECO_PRINT_TONES = Object.freeze({
  gold: Object.freeze({ from: [181, 156, 71], to: [207, 180, 115] }),
  plateGold: Object.freeze({ from: [176, 152, 68], to: [202, 164, 98] }),
});
/** The gold region: the file's pixels of chroma (max − min channel) ≥
 *  `full`, none at ≤ `none`: the pack's gold reads 40–110, its brown box
 *  ornaments 31–33 and the dark bars below them — so neither is toned. */
export const SNC_DECO_GOLD_CHROMA = Object.freeze({ full: 45, none: 34 });
export const SNC_DECO_SOURCE_TONES = Object.freeze({
  ...Object.fromEntries(
    [`${SNC_DECO}/m.png`, `${SNC_DECO}/legendary/m.png`].map((file) => [
      file,
      Object.freeze({ chroma: Object.freeze({ gold: SNC_DECO_GOLD_CHROMA }), tones: Object.freeze({ gold: SNC_DECO_PRINT_TONES.gold }), table: "SNC_DECO_PRINT_TONES (gold)" }),
    ]),
  ),
  [`${SNC_DECO}/pt/m.png`]: Object.freeze({ chroma: Object.freeze({ plateGold: SNC_DECO_GOLD_CHROMA }), tones: Object.freeze({ plateGold: SNC_DECO_PRINT_TONES.plateGold }), table: "SNC_DECO_PRINT_TONES (plateGold)" }),
});
/**
 * The translucent title bar, type bar and text box as dark as print's
 * (owner, #622 review): the pack draws all three black at α 127 (0.50);
 * print's are near-black with only faint art through. Measured 2026-10-28 on
 * the 45 non-gilded prints (Scryfall PNGs at 1500 × 2100) by fitting `out =
 * α·c + (1 − α)·art` on pixel pairs ACROSS each region's opaque rim — the art
 * seen through the window just outside it against the same column seen
 * through the region (the title bar: window rows 252–275 against bar rows
 * 190–198; the type bar: window rows 1142–1165 against bar rows 1205–1212;
 * the text box: the type bar's foot 1275–1282, the art under it recovered
 * with the type bar's fit, against the box's top 1331–1337), kept only where
 * the art is a flat field on both sides (σ < 10–20 levels over the band;
 * white ink left out). The layer colour fits at 15–18 on every channel, below
 * the 22 the same scans read on the card's true-black border: black, as the
 * pack draws it — so only α moves. Per region, the median α of the pairs
 * (stable within 0.03 as the flatness threshold moves 10 → 20):
 *   • the title bar: 0.74 (quartiles 0.56–0.80; 2,050 pairs);
 *   • the type bar:  0.81 (0.74–0.88; 793 pairs, 26 prints);
 *   • the text box:  0.82 (0.77–0.86; 1,872 pairs, all 45 prints).
 * The box's mean luma on #297 / #298 agrees: print 44 / 46, ours at α 0.50
 * 86 / 73 — α 0.82 / 0.77 for the same art.
 * Applied by `liftTranslucency` to each band's rows: a pixel at the pack's
 * α (`from`) takes the band's α; one between it and opaque (the rims'
 * anti-aliased edges) keeps its place on that ramp; below `from` it scales
 * with it. Colour untouched.
 */
export const SNC_DECO_TRANSLUCENCY = Object.freeze({
  from: 127,
  bands: Object.freeze([
    Object.freeze({ name: "title bar", y0: 40, y1: 237, alpha: Math.round(0.74 * 255) }),
    Object.freeze({ name: "type bar", y0: 1168, y1: 1319, alpha: Math.round(0.81 * 255) }),
    Object.freeze({ name: "text box", y0: 1320, y1: 1960, alpha: Math.round(0.82 * 255) }),
  ]),
});
/** Pure: a copy of `buf` (8-bit RGBA, `width` wide) with each band's
 *  translucent pixels re-weighted onto its α (see SNC_DECO_TRANSLUCENCY). */
export function liftTranslucency(buf, width, height, { from, bands }) {
  if (buf.length !== width * height * 4) throw new Error(`liftTranslucency: the image is not ${width}x${height} RGBA`);
  const out = Buffer.from(buf);
  for (const { y0, y1, alpha } of bands) {
    if (!(alpha > from && alpha < 255)) throw new Error(`liftTranslucency: α ${alpha} is not between ${from} and 255`);
    for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y += 1) {
      for (let x = 0; x < width; x += 1) {
        const o = (y * width + x) * 4 + 3;
        const a = out[o];
        if (a === 0 || a === 255) continue;
        out[o] = a >= from ? Math.round(255 - ((255 - a) * (255 - alpha)) / (255 - from)) : Math.round((a * alpha) / from);
      }
    }
  }
  return out;
}
/**
 * A see-through dot in the right pillar's fin, outside the window (the pack's
 * anti-aliasing: x 1378–1379 on row 969, α 232 / 143, between opaque gold at
 * 1377 and 1380): inside the window's slot it showed the WINDOW's art layer
 * where the under-frame layer belongs (#622 review). Filled opaque from its
 * two neighbours on the row, interpolated — the gold the pillar draws round
 * it. Every other see-through pixel inside the slot is the window's own
 * (tests/unit/frames/snc-art-deco-importer.test.ts holds it).
 */
export const SNC_DECO_DOT_FILLS = Object.freeze([Object.freeze({ y: 969, x0: 1378, x1: 1379 })]);
/** Pure: a copy of `buf` with each run's pixels interpolated, opaque,
 *  between the opaque pixels either side of it on its row. */
export function fillDots(buf, width, runs) {
  const out = Buffer.from(buf);
  for (const { y, x0, x1 } of runs) {
    const l = (y * width + x0 - 1) * 4;
    const r = (y * width + x1 + 1) * 4;
    if (out[l + 3] !== 255 || out[r + 3] !== 255) throw new Error(`fillDots: the run ${x0}–${x1} on row ${y} has no opaque neighbour on each side`);
    for (let x = x0; x <= x1; x += 1) {
      const t = (x - x0 + 1) / (x1 - x0 + 2);
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(out[l + c] * (1 - t) + out[r + c] * t);
      out[o + 3] = 255;
    }
  }
  return out;
}
const SNC_DECO_NOTES = [
  "w u b r g c m = the pack's 'Regular Frame' (snc/gilded/m.png, 1500x2100 NATIVE — no resample), byte for byte: the one gold filigree all 90 printings wear (every card of the run is three colours); the pack's 'GildedColored' frames (snc/gilded/colored/<k>.png) are Card Conjurer's own — no printing wears them — and are not imported",
  "<k>-legendary = the pack's 'Legendary Frame' (snc/gilded/legendary/m.png): the arch over the title bar all 30 legendary printings carry, baked into its own master under every key (the profile's crownMasters) — the arch changes the translucent bar under it, which no overlay can draw",
  "Card Conjurer's names run the other way round from print: its 'Art Deco (SNC)' pack (snc/artDeco/) is the pale Golden Age frame of SNC #341–359, its 'Golden Age (SNC)' pack this black-and-gold Art Deco frame of #296–340 / #361–405",
  "a real black border all round, cut at the one card corner (print's border is the black of SNC's own regular printings on the same scans, 22,19,14 both: true black)",
  "plates = the pack's one 'Power/Toughness' plate (snc/gilded/pt/m.png, 254x134, at its bounds 1156/1857 px, 1:1) under every key",
  `the gold toned onto print by the ring's rule (raw scan medians, the 45 non-gilded prints registered block by block; a region ≥ 9 levels off is toned): the frame's gold ${SNC_DECO_PRINT_TONES.gold.from.join(",")} → ${SNC_DECO_PRINT_TONES.gold.to.join(",")}, the plate's gold rim ${SNC_DECO_PRINT_TONES.plateGold.from.join(",")} → ${SNC_DECO_PRINT_TONES.plateGold.to.join(",")} (the file's pixels of chroma ≥ ${SNC_DECO_GOLD_CHROMA.full}); the plate's dark face within 3 levels and the black border print's true black, as drawn; the translucent bars and box lie over the art (no raw median), as drawn; the gilded twins' foil scans near-black and is not read`,
  "geometry as drawn: the pillars, the art's foot rim, the type bar and the box rim within 0–2 px of print; the plain prints' title bar 6–7 px lower than the pack's (the legendary prints' within 1 px of the twin's), across gold pillars with no flat zone — nothing is re-cut, the slots ride the pack's bars",
  `the translucent title bar, type bar and text box as dark as print's (owner, #622 review): the pack's α 0.50 lifted to ${SNC_DECO_TRANSLUCENCY.bands.map((b) => `${b.name} ${(b.alpha / 255).toFixed(2)}`).join(", ")} — fitted as out = α·c + (1 − α)·art on pixel pairs across each region's opaque rim on the 45 non-gilded prints (flat art fields only); the layer colour fits black (15–18 against the border's 22 on the same scans), so only α moves; the rims' anti-aliased edges keep their place on the ramp (SNC_DECO_TRANSLUCENCY, liftTranslucency)`,
  "a see-through dot in the right pillar's fin (x 1378–1379 on row 969, the pack's anti-aliasing), inside the window's slot but not the window's, filled opaque from its neighbours — the window layer and the under-frame layer now meet on opaque gold all round (SNC_DECO_DOT_FILLS)",
];

// TODO 4.11 (showcase rebuild, wave 2): the Wilds of Eldraine ENCHANTING
// TALES showcase (`enchantingtales`; the bonus sheet WOT #1–63, 2023 — 63
// printings, every one a mono-coloured enchantment, Auras and Bitterblossom's
// Kindred Enchantment among them, none legendary, none a creature) from Card
// Conjurer's 'Enchanting Tales' pack (packEnchantingTales.js,
// `img/frames/enchantingTales/`, 2010 × 2814: downscaled ONCE to 1500 ×
// 2100, Lanczos, as the scroll's). NOT WOT #64–83 (and their confetti-foil
// twins #84–103): the anime-style borderless reprints of twenty of the same
// cards, another design (dark translucent boxes, no swirls) the pack does not
// draw. An ADDITION: a new template, no stored card sits on it.
//   • masters: the pack's six colour frames whole — w u b r g, and m (gold,
//     no print: the run is mono-coloured) — and `c` = the WHITE frame: the
//     pack draws no colourless (or artifact, or land) frame and no
//     colourless card prints on it; the white page is CC's own nearest
//     neutral (its swirls 142,138,118, its bars 208,205,183).
//   • BORDERLESS as printed (Scryfall `border_color: borderless`): the
//     swirled frame field runs to the top edge and down both sides above
//     the art and beside the text box (design), the art to the side edges
//     between them, the dark footer in the colour's own tone (w 72,71,61, u
//     8,38,60 …) to the bottom edge — the importer cuts the one card corner.
//   • the art runs under the WHOLE frame from the title bar down: see-
//     through across the card's width from row 116 (the top-right shoulder)
//     to the type bar, and on under the translucent text box (α 204 on w,
//     222 on the others — print shows the art through it) to row 1931 —
//     CC's artBounds (0 / 111 / 1500 × 1821 px) cover it.
//   • plates: the pack's six P/T plates (499 × 276, drawn at its bounds
//     1535 / 2458 of 2010 × 2814 → 1145.5 / 1834.3 px, 278.4 × 153.7) — c the
//     white one. No print draws one (the run has no creature).
//   • geometry: the pack's LOWER block (type bar, text box, rim) is 3 px
//     below print and moved up onto it through the flat zones round it
//     (ETALES_LOWER_RECUT, lossless); its TOP block (swirls, title bar) is
//     3.5 px above print and kept as drawn — no flat zone lies above it —
//     so the name and cost row ride the pack's bar. Across, every bar edge
//     registers within a pixel.
//   • tones: nothing toned — every opaque region is within 5 levels of the
//     raw scan medians (ETALES_PRINT_TONE).
// ---------------------------------------------------------------------------
export const ETALES = "img/frames/enchantingTales";
/**
 * The pack's top rows made solid (ETALES' masters, before the corner cut):
 * Card Conjurer leaves a translucent crease (α 200–254, ~12 px wide) along
 * its own rounded corner at the two TOP corners (466–976 px a key at HD),
 * and the GOLD frame's swirls are near-opaque across its whole top band —
 * 3,136 px more at α 228–254 over x 35–1480 of rows 0–79 (one of them the
 * edge band's α 0.93 at x 1313) — so every pixel of rows 0–80 with α ≥ 128
 * takes α 255 in its own colour (3,282 px on the gold master). No art reaches above row 111
 * (the art slot), so nothing there is meant to be seen through — and the
 * corners are kept square (ETALES_KEEP_CORNERS), so a square output shows
 * the swirls there solid.
 */
export const ETALES_SOLID_ROWS = Object.freeze({ y0: 0, y1: 80, minAlpha: 128 });
/**
 * The pack's LOWER block moved onto print (TODO 4.11 wave 2), in the
 * written 1500 × 2100 master's rows, after the downscale: the type bar, the
 * text box, its bottom rim and the footer's top — rows 1163–1953 — 3 px up,
 * through the two FLAT zones round it (shiftBlocksRgba8: every row of each
 * identical across the card on every key, so nothing is resampled or
 * blended): the see-through art rows 472–1162 above (3 rows fewer) and the
 * footer's flat rows 1954–2099 below (3 rows more). Registered on the 63
 * prints (every edge, each against the pack's): the type bar's outlines at
 * 1167 / 1188 / 1299 px on print against 1171 / 1191 / 1302, the box's
 * bottom rim at 1929 against 1932, the footer's top 1947 against 1950 — 3 px
 * low, every column; across, every bar edge within a pixel. The TOP block
 * (the swirls and the title bar, rows 0–471) is kept as drawn: print draws
 * it 3.5 px lower (the bar's outlines 83 / 100.5 / 219.5 / 238.5 against 79
 * / 97 / 216 / 235) but no flat zone lies above it (the swirls run to the
 * card's top edge), so the name and the cost row ride the pack's bar.
 */
export const ETALES_LOWER_RECUT = Object.freeze({
  axis: "y",
  blocks: Object.freeze([Object.freeze({ from: 0, to: 472, by: 0 }), Object.freeze({ from: 1163, to: 1954, by: -3 })]),
});
/** Every corner is design (the swirled field at the top, the colour's
 *  footer at the bottom, opaque to the card's corner on every key): the
 *  importer keeps all four square, so a square output keeps them
 *  (lib/frames/square-corners.ts "frame"); every round output cuts them at
 *  render. */
export const ETALES_KEEP_CORNERS = Object.freeze(["tl", "tr", "bl", "br"]);
/**
 * Every pixel of an 8-bit RGBA image within `within` levels (max channel) of
 * `tone` — but not exactly it — takes that tone, its alpha kept (in place;
 * TODO 4.11 wave 2: the Enchanting Tales notch's well and the slightly
 * darker ring Card Conjurer draws on its outer ellipse, flattened into the
 * master's footer tone so the piece meets the footer with no line). Returns
 * how many pixels changed.
 */
export function flattenNearToneRgba8(buf, tone, within) {
  if (buf.length % 4 !== 0) throw new Error("flattenNearToneRgba8: not RGBA");
  if (!(Array.isArray(tone) && tone.length >= 3 && within >= 0 && within < 32)) throw new Error(`flattenNearToneRgba8: bad tone ${tone} / ${within}`);
  let changed = 0;
  for (let o = 0; o < buf.length; o += 4) {
    if (buf[o + 3] === 0) continue;
    const d = Math.max(Math.abs(buf[o] - tone[0]), Math.abs(buf[o + 1] - tone[1]), Math.abs(buf[o + 2] - tone[2]));
    if (d > within || d === 0) continue;
    buf[o] = tone[0];
    buf[o + 1] = tone[1];
    buf[o + 2] = tone[2];
    changed += 1;
  }
  return changed;
}
/**
 * A notch piece's rows from `fromRow` down: every pixel of the piece (α >
 * 0) outside its cut takes `tone`, opaque (in place; TODO 4.11 wave 2: the Enchanting
 * Tales piece below the text box's rim, where it lies on the master's flat
 * footer — the well and the pack's soft outer ellipse there become the
 * footer itself, so nothing of the piece's edge shows). The cut (`cut` grown
 * by `marginPx`, cutInside) stays transparent. Returns how many pixels
 * changed.
 */
export function fillRowsOutsideCut(buf, shape, cut, marginPx, fromRow, tone) {
  const { width, height } = shape.size;
  if (buf.length !== width * height * 4) throw new Error(`fillRowsOutsideCut: the piece is not ${width}x${height} RGBA`);
  if (!(fromRow >= 0 && fromRow < height)) throw new Error(`fillRowsOutsideCut: bad row ${fromRow}`);
  const inside = cutInside(shape, cut, marginPx);
  let changed = 0;
  for (let y = fromRow; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (inside(x, y, 0)) continue;
      const o = (y * width + x) * 4;
      // The piece's own pixels only: what it leaves clear stays clear (the
      // master's footer, the same tone, shows there).
      if (buf[o + 3] === 0) continue;
      if (buf[o] === tone[0] && buf[o + 1] === tone[1] && buf[o + 2] === tone[2] && buf[o + 3] === 255) continue;
      buf[o] = tone[0];
      buf[o + 1] = tone[1];
      buf[o + 2] = tone[2];
      buf[o + 3] = 255;
      changed += 1;
    }
  }
  return changed;
}
/**
 * Make the rows `y0` ≤ y < `y1` of an 8-bit RGBA image solid where they are
 * nearly so (in place): every pixel with `minAlpha` ≤ α < 255 takes α 255,
 * its colour kept. Returns how many pixels changed. Pure but for the buffer.
 */
export function solidifyRowsRgba8(buf, width, height, { y0, y1, minAlpha }) {
  if (buf.length !== width * height * 4) throw new Error(`solidifyRowsRgba8: the image is not ${width}x${height} RGBA`);
  if (!(y0 >= 0 && y1 <= height && y1 > y0 && minAlpha > 0 && minAlpha < 255)) throw new Error(`solidifyRowsRgba8: bad rows ${y0}–${y1} or α ${minAlpha}`);
  let changed = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4 + 3;
      if (buf[o] >= minAlpha && buf[o] < 255) {
        buf[o] = 255;
        changed += 1;
      }
    }
  }
  return changed;
}
const ETALES_PACK = "packEnchantingTales.js 'Enchanting Tales' (the Wilds of Eldraine bonus-sheet showcase, WOT #1–63; groupShowcase-5.js)";
/** The pack's file for a colour key: the white frame stands in for the
 *  colourless key (the pack draws none; no colourless card prints). */
const etalesFile = (dir, k) => `${ETALES}/${dir}${k === "c" ? "w" : k}.png`;
const ETALES_PT = Object.freeze(perColor((k) => etalesFile("pt/", k)));
/**
 * The pack against print by the ring's one rule (raw scan medians; a region
 * ≥ 9 levels off is toned): per colour, the median of the per-print medians
 * of the 63 WOT #1–63 PNGs at 1500 × 2100 (12–13 a colour; ink — |Δluma| >
 * 45 from the region's median — left out of the bars, box and footer)
 * against the pack's over the same pixels. Regions: the title bar (120–1380
 * × 100–195), the type bar (120–1250 × 1195–1285), the footer (60–1440 ×
 * 1945–2090) and the swirled frame field (the top band 100–1400 × 0–70, the
 * lower sides 5–80 / 1420–1495 × 1420–1900):
 *   w: bars 208,205,183 → 208,204,183; footer 72,71,61 → 72,71,61; field
 *      142,138,118 → 142,137,117;
 *   u: bars 150,196,227 → 150,195,227; footer 8,38,60 → 9,39,60; field
 *      5,75,105 → 4,74,104 (sides 1,67,99 → 5,68,98);
 *   b: bars 186,180,189 → 186,179,188; footer 22,12,21 → 23,13,22; field
 *      73,48,61 → 72,48,61;
 *   r: bars 223,189,179 → 222,188,178; footer 73,25,20 → 72,26,20; field
 *      98,26,17 → 97,26,16;
 *   g: bars 215,219,189 → 214,219,190; footer 49,54,22 → 49,55,23; field
 *      79,88,37 → 78,87,38.
 * Within 5 levels everywhere: as drawn. The text box is translucent over
 * the art (print shows the art through it), so it has no raw median to tone
 * by (the ghostfire's rule); its pack colour is kept. Gold has no print.
 */
export const ETALES_PRINT_TONE = Object.freeze({
  w: Object.freeze({ bars: [[208, 205, 183], [208, 204, 183]], footer: [[72, 71, 61], [72, 71, 61]], field: [[142, 138, 118], [142, 137, 117]] }),
  u: Object.freeze({ bars: [[150, 196, 227], [150, 195, 227]], footer: [[8, 38, 60], [9, 39, 60]], field: [[5, 75, 105], [4, 74, 104]] }),
  b: Object.freeze({ bars: [[186, 180, 189], [186, 179, 188]], footer: [[22, 12, 21], [23, 13, 22]], field: [[73, 48, 61], [72, 48, 61]] }),
  r: Object.freeze({ bars: [[223, 189, 179], [222, 188, 178]], footer: [[73, 25, 20], [72, 26, 20]], field: [[98, 26, 17], [97, 26, 16]] }),
  g: Object.freeze({ bars: [[215, 219, 189], [214, 219, 190]], footer: [[49, 54, 22], [49, 55, 23]], field: [[79, 88, 37], [78, 87, 38]] }),
});
const ETALES_NOTES = [
  "w u b r g m = the pack's colour frames whole (enchantingTales/<k>.png, 2010x2814), downscaled once to 1500x2100 (Lanczos) — as the Wilds of Eldraine Enchanting Tales showcase prints them (WOT #1–63); gold has no print (the run is mono-coloured)",
  "c = the pack's WHITE frame (enchantingTales/w.png): the pack draws no colourless, artifact or land frame and no colourless card prints on it; the white page is the pack's own nearest neutral",
  "borderless as printed: the swirled frame field to the top edge and down the sides above the art and beside the text box, the art to the side edges between them, the dark footer in the colour's own tone to the bottom edge; all four corners are design and kept square (keepCorners) — every round output cuts them at render",
  "the art under the whole frame from the title bar down: see-through across the card's width to the type bar, and on under the translucent text box (α 204 on w, 222 on the others, as print shows the art through it) to row 1931 — CC's artBounds (0/111, 1500x1821 px)",
  "plates = the pack's six P/T plates (enchantingTales/pt/<k>.png, 499x276, drawn at the pack's bounds 1535/2458 px, 373x206 of 2010x2814); c = the white one; no print draws one (the run has no creature)",
  `the pack against print by the ring's rule (raw scan medians over the bars, the footer and the swirled field, ink left out; a region ≥ 9 levels off is toned): within 5 levels on every colour (ETALES_PRINT_TONE) — nothing is toned; the text box is translucent over the art, so it has no raw median to tone by, and keeps the pack's colour`,
  "geometry: the LOWER block (rows 1163–1953 of the master: the type bar, the text box, its rim, the footer's top) moved 3 px UP onto the 63 prints through the flat zones round it (ETALES_LOWER_RECUT: the see-through art rows 472–1162 above, the footer's flat rows 1954–2099 below — every row of each identical across the card on every key; shiftBlocksRgba8, byte for byte, after the downscale); the TOP block (swirls, title bar) kept as drawn, 3.5 px above print's — no flat zone lies above it — so the name and the cost row ride the pack's bar; across, every bar edge registers within a pixel",
  "the top rows made solid after the downscale (ETALES_SOLID_ROWS: rows 0–80, α ≥ 128 → 255, the colour kept): the pack's translucent crease along its own rounded TOP corners (α 200–254) on every key, and on the gold frame the near-opaque swirls across its whole top band (3,136 px more at α 228–254, x 35–1480; 3,282 made solid in all); no art reaches above row 111",
  "no legendary crown: the pack draws none and no printing of the run is legendary",
  "not built: WOT #64–103, the anime-style borderless reprints — another design, not in the pack",
];
/**
 * The Enchanting Tales OVAL stamp notch (TODO 4.11 wave 2): the pack's
 * per-colour 'Holo Stamp' (`enchantingTales/stamp/<k>.png`, 306 × 176,
 * drawn at stampBounds 890 / 2548, 229 × 132 of 2010 × 2814 → 664.2 /
 * 1901.5 px, 170.9 × 98.5 at HD) — the text box's bottom rim arched up over
 * a well in the footer's own tone round the hologram oval — resampled ONCE
 * to its HD box, 171 × 99, placed ON PRINT at 666, 1898: 3 px up with the
 * master's lower block (ETALES_LOWER_RECUT: its ends meet the box's moved
 * rim) and 2 px right of the pack's bounds (the 45 stamped prints' arch runs
 * 678–825 px, centre 751.5, where the pack's placed piece ran 674–824,
 * 749), cut to ETALES_NOTCH_BOX (1 px round it). The prints'
 * oval (ETALES_STAMP_OVAL_PX) plus 2 px is cut clear; the well round it
 * stays the footer's own tone, as print draws it (no black ring:
 * blackoutPx 0). The rares and mythics of the run print it (`security_stamp:
 * oval`, 45 of 63), the uncommons don't.
 */
export const ETALES_NOTCH_BOX = Object.freeze({ x: 665, y: 1897, width: 173, height: 101 });
/**
 * The well flattened into the footer (TODO 4.11 wave 2, review of #618):
 * Card Conjurer draws the piece's well in the footer's tone but its outer
 * ellipse 4–8 levels darker (w 65,65,53 / 70,69,57 against the footer's
 * 72,71,61) — a faint oval line round the stamp that print does not have.
 * Every pixel of the cut piece within `within` levels of the master's
 * footer (read from the same key's master at `at`, a flat footer pixel)
 * takes that tone, its alpha kept (flattenNearToneRgba8) — the well inside
 * the arch — and from `footerFromRow` down (card row 1948: below the box's
 * rim, where the piece lies on the master's flat footer, rows 1947 on) every
 * pixel of the piece outside the cut IS the footer, opaque (fillRowsOutsideCut): the
 * pack's soft outer ellipse there — its 4–8 levels darker ring and its light
 * low-α fringe — leaves no line. The rim, the box and the cut are untouched.
 */
export const ETALES_WELL_TONE = Object.freeze({ master: "enchantingtales", at: Object.freeze({ x: 750, y: 2060 }), within: 12, footerFromRow: 51 });
/** The stamp's oval, card px: the PRINTS' hologram — the 45 stamped WOT
 *  prints' bright pixels at 688–814 × 1923–1986 (the median over the dark-
 *  footed prints, every one within a pixel), 127 × 64. The pack's own
 *  capture (687–815 × 1921–1983 where the piece is placed) lies inside it
 *  and the cut's 2 px. */
export const ETALES_STAMP_OVAL_PX = Object.freeze({ x: 688, y: 1923, width: 127, height: 64 });
export const ETALES_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c"]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "c"].map((k) => [k, etalesFile("stamp/", k)]))),
  /** The piece's own size: resampled once to placeAt's. */
  nativeSize: Object.freeze({ width: 306, height: 176 }),
  placeAt: Object.freeze({ x: 666, y: 1898, width: 171, height: 99 }),
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  shape: Object.freeze({
    size: Object.freeze({ width: ETALES_NOTCH_BOX.width, height: ETALES_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (ETALES_NOTCH_BOX.x / 1500) * 100,
      topPct: (ETALES_NOTCH_BOX.y / 2100) * 100,
      widthPct: (ETALES_NOTCH_BOX.width / 1500) * 100,
      heightPct: (ETALES_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  oval: Object.freeze({
    leftPct: (ETALES_STAMP_OVAL_PX.x / 1500) * 100,
    topPct: (ETALES_STAMP_OVAL_PX.y / 2100) * 100,
    widthPct: (ETALES_STAMP_OVAL_PX.width / 1500) * 100,
    heightPct: (ETALES_STAMP_OVAL_PX.height / 2100) * 100,
  }),
  /** The capture's pixels in the notch box: the ellipse inscribed in x
   *  20–152, rows 20–92 of the box (the pack's hologram, at card x 687–815 ×
   *  1921–1983 where the piece is placed, lies inside it; the box's corners
   *  hold the text box's light rim and the piece's soft outer edge, which
   *  are no capture), its lit pixels (luma > 120 — the well round the
   *  hologram is the footer's darker tone, its anti-aliased inner edge
   *  ≤ 106 on the white piece), which the importer holds inside the cut. */
  capture: Object.freeze({ x0: 20, x1: 152, y0: 20, y1: 92, minLuma: 120, oval: true }),
});

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild): the Multiverse Legends TARKIR "Dragon Wing"
// showcase (`tarkirdragon`; MUL #1 / #131 / #131z Anafenza, Kin-Tree Spirit
// — white — and #60 / #190 / #190z Taigam, Ojutai Master — white-blue: six
// printings of two legendary creatures, every one rare, each with the oval
// stamp) from Card Conjurer's 'Tarkir' pack (packTarkir.js, "Tarkir Sketch
// (MOM)", `img/frames/tarkir/`, 1500 × 2100 NATIVE: nothing is resampled).
// Its masters replace the 646 px MSE drawing (a layout correction).
// Self-contained: the template, its crown band and its stamp notch read only
// the constants below.
//   • masters: the pack's six colour frames whole — w u b r g and m (gold:
//     three colours or more; a pair draws its two colours' halves,
//     FrameProfile.twoColorSplit) — and `c` = the pack's 'Artifact Frame'
//     (tarkir/a.png, the silver-blue wings): the pack's Colorless frame is
//     commented out of packTarkir.js and 404s in the tree, so the
//     colourless card takes the frame Card Conjurer itself offers it. No
//     print exists (the run is a white and a white-blue legend).
//   • every master is the SAME drawing but for its dragon wings: two masters
//     differ only on x 47–442 and 1069–1457 (any difference, measured on all
//     seven; the wings run down the box's sides, x 58–182 and 1329–1440), so the
//     profile's hard two-colour seam at 50 %W crosses identical pixels — as
//     the pack's own 'Right Half' mask (tarkir/maskFrame.png, a ramp across
//     41.7–61.3 %W) does.
//   • a real black border all round (the edge contract's ALL_BORDER), cut
//     at the one card corner by the importer.
//   • the art window is see-through (α < 16) on 144–1349 × 244–1157 px with
//     a soft shadow round it (α < 250 on 131–1365 × 232–1158) on every key:
//     the profile's slot covers it with the art-window check's spare.
//   • plates: the pack's P/T plates (274 × 150 — the white one 273 × 150,
//     stretched to ptBounds — at ptBounds 1155 / 1850, 274 × 150) — the
//     colourless key the artifact's.
//   • geometry kept as drawn: registered region by region on the prints, the
//     pack's top block (crown, title bar) sits 6 px lower than print and its
//     box bottom, plate and stamp 6 px higher (the type bar within 1 px) —
//     print is the same drawing 0.66 % taller (and 0.4 % wider), a scale no
//     flat zone can re-cut (the wings run unbroken from the title bar to the
//     box). The slots ride the pack's own bars.
// ---------------------------------------------------------------------------
export const TARKIR = "img/frames/tarkir";
/** The pack's 'Artifact Frame' file stands in for its missing Colorless
 *  one (master, plate and crown alike). */
const tarkirFile = (dir, k) => `${TARKIR}/${dir}${k === "c" ? "a" : k}.png`;
const TARKIR_PT = Object.freeze(perColor((k) => tarkirFile("pt/", k)));
const TARKIR_PACK = "packTarkir.js 'Tarkir' (\"Tarkir Sketch (MOM)\" — the Multiverse Legends Tarkir dragon-wing showcase; groupShowcase-5.js)";

/**
 * The pack's colours toned onto the prints (TODO 4.11) by ONE rule — the
 * ring's (#607): the raw median of the Scryfall PNGs at 1500 × 2100 against
 * the pack's, over the same pixels (each print registered on the pack's
 * drawing; text and misregistered outlines, |Δluma| > 45, left out of both),
 * and any region off by ≥ 9 levels on a channel is toned. Per region (pack →
 * print, MUL #1 / #60; the halo-foil twins #131 / #190 print another ink
 * and are not read):
 *   • the w wings (the pixels where the colour's file differs from the
 *     artifact file by ≥ 40 levels, eroded 3 px): 207,178,138 →
 *     202,180,152 (#1's two wings and #60's left: 207,183,159 / 195,174,152 /
 *     202,180,149) — 14 off in blue: TONED;
 *   • the u wings: 56,110,211 → 75,105,177 (#60's right) — 19 / 34 off: TONED;
 *   • the text box (its dark ground, 130–1370 × 1330–1900): 53,53,52 →
 *     61,61,61 (#1) and 66,65,67 (#60), their mean 64,63,64 — 11 off: TONED;
 *   • the w plate's tan ends (the plate's coloured pixels, chroma ≥ 30):
 *     214,190,154 → 201,183,164 (#1) — 13 off: TONED;
 *   • the title bar's face: 197,197,197 → 198,198,201 (both) — 4: as drawn;
 *   • the type bar's face: 191,190,190 → 193,192,194 / 192,191,193 — 4: as
 *     drawn;
 *   • the plate's face: 201,202,203 → 196,199,201 / 196,198,198 — 5: as drawn;
 *   • the gold plate's ends (chroma ≥ 30): 188,146,56 → 187,151,51 (#60) —
 *     5: as drawn.
 * b r g, the gold wings and the artifact silver have no print: as drawn.
 * Through toneSourceRegions: a per-channel gain at the region's tone, fading
 * to the neutral (luma) gain toward white.
 */
export const TARKIR_PRINT_TONES = Object.freeze({
  wing: Object.freeze({
    w: Object.freeze({ from: [207, 178, 138], to: [202, 180, 152] }),
    u: Object.freeze({ from: [56, 110, 211], to: [75, 105, 177] }),
  }),
  box: Object.freeze({ from: [53, 53, 52], to: [64, 63, 64] }),
  plateEnds: Object.freeze({
    w: Object.freeze({ from: [214, 190, 154], to: [201, 183, 164] }),
  }),
});
/** The wing region: full coverage where the file differs from the pack's
 *  artifact file by ≥ `full` levels (max channel), none at ≤ `none`. */
export const TARKIR_WING_DIFF = Object.freeze({ full: 40, none: 16 });
/**
 * The text box region: inside the box (`rect`, card px — the masters' box
 * interior, 110–1390 × 1311–1925), on its dark ground (luma ≤ `luma[0]`
 * full, ≥ `luma[1]` none: the silver ornaments are lighter) and where the
 * file is the SAME as another master (max channel diff ≤ `same.full` full,
 * ≥ `same.none` none: the dragon wings that run down the box's sides,
 * x 58–182 and 1329–1440, are not the box). Every master draws the same box.
 */
export const TARKIR_BOX_REGION = Object.freeze({
  rect: Object.freeze({ x: 110, y: 1311, width: 1280, height: 614 }),
  luma: Object.freeze([110, 150]),
  same: Object.freeze({ full: 8, none: 24 }),
});
/** The plate ends' region: the plate's coloured pixels — chroma (max −
 *  min channel) ≥ `full` full, ≤ `none` none; the face is grey. */
export const TARKIR_PLATE_CHROMA = Object.freeze({ full: 30, none: 12 });
/**
 * A region of an image where it DIFFERS from a reference image of the same
 * size (both 8-bit RGBA): the coverage plane (0–255) — 255 where the max
 * channel difference is ≥ `full`, 0 at ≤ `none` or where either pixel is
 * transparent, linear between. The Tarkir pack draws every colour as one
 * drawing whose dragon wings alone change (TODO 4.11), so the region is
 * the colour's own wing pixels. With `lumaSplit` (TODO 4.11 wave 2: the TARDIS
 * stripe's body and its light strip, two regions of one difference) the
 * coverage is split by the pixel's own Rec. 601 luma: `side: "below"` keeps
 * the share 1 − s, `"above"` the share s, s ramping 0 → 1 across
 * `split ± half` — the two sides of one split sum to the plain coverage.
 * Pure.
 *
 * @param {Uint8Array | Buffer} buf
 * @param {Uint8Array | Buffer} ref
 * @param {number} width
 * @param {number} height
 * @param {{ full: number, none: number, lumaSplit?: { split: number, half: number, side: string } | null }} opts
 */
export function diffRegionPlane(buf, ref, width, height, { full, none, lumaSplit: luma = null }) {
  const n = width * height;
  if (buf.length !== n * 4 || ref.length !== n * 4) throw new Error(`diffRegionPlane: the images are not ${width}x${height} RGBA`);
  if (!(full > none && none >= 0)) throw new Error(`diffRegionPlane: bad range ${none}–${full}`);
  if (luma && !(luma.half > 0 && (luma.side === "below" || luma.side === "above"))) throw new Error(`diffRegionPlane: bad luma split ${JSON.stringify(luma)}`);
  const plane = new Uint8Array(n);
  for (let p = 0; p < n; p += 1) {
    const o = p * 4;
    if (buf[o + 3] === 0 || ref[o + 3] === 0) continue;
    const d = Math.max(Math.abs(buf[o] - ref[o]), Math.abs(buf[o + 1] - ref[o + 1]), Math.abs(buf[o + 2] - ref[o + 2]));
    let cover = d >= full ? 1 : d <= none ? 0 : (d - none) / (full - none);
    if (luma && cover > 0) {
      const l = 0.299 * buf[o] + 0.587 * buf[o + 1] + 0.114 * buf[o + 2];
      const s = Math.min(1, Math.max(0, (l - (luma.split - luma.half)) / (2 * luma.half)));
      cover *= luma.side === "above" ? s : 1 - s;
    }
    plane[p] = Math.round(255 * cover);
  }
  return plane;
}
/**
 * A region of an image's own pixels whose NEAREST colour (max-channel
 * distance) of `among` is `among[index]`: 255 there, 0 elsewhere; a
 * transparent pixel 0. Pure. (TODO 4.11 wave 2: the Mystical Archive's
 * colour shades — `among` lists the file's flat shades and the black of its
 * outlines, so an anti-aliased edge goes to whichever it is closest to.)
 */
export function nearestRegionPlane(buf, width, height, { among, index }) {
  const n = width * height;
  if (buf.length !== n * 4) throw new Error(`nearestRegionPlane: the image is not ${width}x${height} RGBA`);
  if (!Array.isArray(among) || !(index >= 0 && index < among.length)) throw new Error("nearestRegionPlane: bad colour list or index");
  const plane = new Uint8Array(n);
  for (let p = 0; p < n; p += 1) {
    const o = p * 4;
    if (buf[o + 3] === 0) continue;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < among.length; i += 1) {
      const c = among[i];
      const d = Math.max(Math.abs(buf[o] - c[0]), Math.abs(buf[o + 1] - c[1]), Math.abs(buf[o + 2] - c[2]));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best === index) plane[p] = 255;
  }
  return plane;
}
/** A region of an image's coloured pixels: chroma (max − min channel) ≥
 *  `full` → 255, ≤ `none` → 0, linear between; a transparent pixel 0. Pure. */
export function chromaRegionPlane(buf, width, height, { full, none }) {
  const n = width * height;
  if (buf.length !== n * 4) throw new Error(`chromaRegionPlane: the image is not ${width}x${height} RGBA`);
  if (!(full > none && none >= 0)) throw new Error(`chromaRegionPlane: bad range ${none}–${full}`);
  const plane = new Uint8Array(n);
  for (let p = 0; p < n; p += 1) {
    const o = p * 4;
    if (buf[o + 3] === 0) continue;
    const c = Math.max(buf[o], buf[o + 1], buf[o + 2]) - Math.min(buf[o], buf[o + 1], buf[o + 2]);
    plane[p] = c >= full ? 255 : c <= none ? 0 : Math.round((255 * (c - none)) / (full - none));
  }
  return plane;
}
/** The text box region of a whole-card master (TARKIR_BOX_REGION): the
 *  product of the box rect, the dark-ground ramp and the same-as-`ref`
 *  ramp. A PIECE drawn at `at` (card px — the stamp notch, whose arch
 *  carries the box's ground round it) reads the rect at that place and has
 *  no `ref` (null): no wing reaches it. Pure; the images 8-bit RGBA at
 *  `width × height`. */
export function boxRegionPlane(buf, ref, width, height, { rect, luma, same, at = { x: 0, y: 0 } }) {
  const n = width * height;
  if (buf.length !== n * 4 || (ref && ref.length !== n * 4)) throw new Error(`boxRegionPlane: the images are not ${width}x${height} RGBA`);
  const ramp = (v, full, none) => (full < none ? (v <= full ? 1 : v >= none ? 0 : (none - v) / (none - full)) : 0);
  const plane = new Uint8Array(n);
  for (let y = Math.max(0, rect.y - at.y); y < Math.min(height, rect.y + rect.height - at.y); y += 1) {
    for (let x = Math.max(0, rect.x - at.x); x < Math.min(width, rect.x + rect.width - at.x); x += 1) {
      const p = y * width + x;
      const o = p * 4;
      if (buf[o + 3] === 0) continue;
      const l = 0.299 * buf[o] + 0.587 * buf[o + 1] + 0.114 * buf[o + 2];
      const d = ref ? Math.max(Math.abs(buf[o] - ref[o]), Math.abs(buf[o + 1] - ref[o + 1]), Math.abs(buf[o + 2] - ref[o + 2])) : 0;
      plane[p] = Math.round(255 * ramp(l, luma[0], luma[1]) * (ref ? ramp(d, same.full, same.none) : 1));
    }
  }
  return plane;
}
/** A master's tone entry: its box (against another master: the artifact
 *  file, or the white one for the artifact file itself) and, for w / u, its
 *  wings (against the artifact file). */
function tarkirMasterTone(key) {
  const tones = { box: TARKIR_PRINT_TONES.box };
  const diff = {};
  if (TARKIR_PRINT_TONES.wing[key]) {
    tones.wing = TARKIR_PRINT_TONES.wing[key];
    diff.wing = Object.freeze({ file: `${TARKIR}/a.png`, ...TARKIR_WING_DIFF });
  }
  return Object.freeze({
    ...(Object.keys(diff).length ? { diff: Object.freeze(diff) } : {}),
    box: Object.freeze({ box: Object.freeze({ file: `${TARKIR}/${key === "a" ? "w" : "a"}.png`, ...TARKIR_BOX_REGION }) }),
    tones: Object.freeze(tones),
    table: `TARKIR_PRINT_TONES (${key})`,
  });
}
/** The Tarkir pack's toned files: every master (the box; w and u their
 *  wings too), the w and u crowns (their wings), the w plate (its ends) and
 *  the stamp notch piece (the box's ground its arch carries round it, at its
 *  place on the card — else it composites darker than the toned box, a
 *  faint halo round the arch). */
export const TARKIR_SOURCE_TONES = Object.freeze(
  Object.fromEntries([
    ...["w", "u", "b", "r", "g", "m", "a"].map((k) => [`${TARKIR}/${k}.png`, tarkirMasterTone(k)]),
    ...Object.keys(TARKIR_PRINT_TONES.wing).map((k) => [
      `${TARKIR}/crowns/${k}.png`,
      Object.freeze({
        diff: Object.freeze({ wing: Object.freeze({ file: `${TARKIR}/crowns/a.png`, ...TARKIR_WING_DIFF }) }),
        tones: Object.freeze({ wing: TARKIR_PRINT_TONES.wing[k] }),
        table: `TARKIR_PRINT_TONES (${k})`,
      }),
    ]),
    [
      `${TARKIR}/stamp.png`,
      Object.freeze({
        box: Object.freeze({ box: Object.freeze({ rect: TARKIR_BOX_REGION.rect, luma: TARKIR_BOX_REGION.luma, at: Object.freeze({ x: 638, y: 1888 }) }) }),
        tones: Object.freeze({ box: TARKIR_PRINT_TONES.box }),
        table: "TARKIR_PRINT_TONES (box: the stamp piece)",
      }),
    ],
    ...Object.keys(TARKIR_PRINT_TONES.plateEnds).map((k) => [
      `${TARKIR}/pt/${k}.png`,
      Object.freeze({
        chroma: Object.freeze({ plateEnds: TARKIR_PLATE_CHROMA }),
        tones: Object.freeze({ plateEnds: TARKIR_PRINT_TONES.plateEnds[k] }),
        table: `TARKIR_PRINT_TONES (${k})`,
      }),
    ]),
  ]),
);
const TARKIR_NOTES = [
  "w u b r g m = the pack's colour frames whole (tarkir/<k>.png, 1500x2100 NATIVE — no resample), as the MUL Tarkir showcase prints them (MUL #1 / #131 / #131z white, #60 / #190 / #190z white-blue); one drawing whose dragon wings alone take the colour (any two masters differ only on x 47–442 and 1069–1457), so a two-colour card's hard seam at 50 %W (FrameProfile.twoColorSplit) crosses identical pixels, as the pack's own 'Right Half' ramp (tarkir/maskFrame.png, 41.7–61.3 %W) does",
  "c = the pack's 'Artifact Frame' (tarkir/a.png, the silver-blue wings): the pack's Colorless frame is commented out of packTarkir.js and is not in the tree, so a colourless card wears the frame Card Conjurer offers it; no colourless card prints on the frame",
  "a real black border all round, cut at the one card corner",
  "plates = the pack's P/T plates (tarkir/pt/<k>.png, 274x150 — the white one 273x150, stretched to ptBounds — drawn at ptBounds 1155/1850 px, 274x150); c = the artifact's plate",
  "toned onto the prints by one rule, the ring's (raw scan medians; a region ≥ 9 levels off is toned — TARKIR_PRINT_TONES through TARKIR_SOURCE_TONES, recorded under sourceTones), as each FILE loads, so the masters, crowns and plates drawn from it agree: the w and u dragon wings (the pixels where the colour's file differs from the artifact file), every master's text box (its dark ground inside the box, where the master is the same as another) and the w plate's tan ends (its coloured pixels); the bars, the plate's face and the gold plate's ends are within 5 levels and stay as drawn, as do b r g, gold and the artifact silver (no print)",
  "geometry as drawn: the pack's top block (crown, title bar) sits 6 px lower than the prints and its box bottom, plate and stamp 6 px higher, the type bar within 1 px — print is the same drawing 0.66 % taller and 0.4 % wider, which no flat zone can re-cut (the wings run unbroken from the title bar to the box); the slots ride the pack's own bars",
];

/** The two-colour crown's ramp: the pack's own 'Right Half' mask
 *  (tarkir/maskFrame.png: α 0 at x ≤ 625, 255 at ≥ 920, straight between —
 *  41.7 → 61.3 %W), across which MUL #60 Taigam's crown turns from the
 *  white wing's tan to the blue (its centre bulb, 159,144,152 on print,
 *  the two blended). */
export const TARKIR_PAIR_RAMP = Object.freeze([41.7, 61.3]);
/** CC's crownBounds (180/1500, 51/2100, 1145 × 65 px: the image's own
 *  size, so 1:1). */
export const TARKIR_CROWN_BOUNDS = Object.freeze({ leftPct: (180 / 1500) * 100, topPct: (51 / 2100) * 100, widthPct: (1145 / 1500) * 100, heightPct: (65 / 2100) * 100 });
/**
 * The Tarkir legendary crown (TODO 4.11): the pack's 'Legend Crown'
 * (`tarkir/crowns/<k>.png`, 1145 × 65 at crownBounds 180 / 51) — the row of
 * dragon-wing spikes along the title bar's top that all six printings
 * carry (both legends) — 1:1 over a clear card, rows 0–119 kept. Keys: the
 * masters' w u b r g m c (c = the artifact crown, as the master) and the
 * ten pairs: the first colour's crown left, the second's right, across
 * TARKIR_PAIR_RAMP (MUL #60 prints its white-blue crown so).
 */
export const TARKIR_CROWN_BAND = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  crown: TARKIR_CROWN_BOUNDS,
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  rows: 120,
});
/** The Tarkir crown band's one layer for a key. */
export function tarkirCrownLayers(key) {
  if (!TARKIR_CROWN_BAND.keys.includes(key)) throw new Error(`tarkirCrownLayers: no crown for key ${key}`);
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [placed(tarkirFile("crowns/", a), TARKIR_CROWN_BOUNDS, { right: tarkirFile("crowns/", b), ramp: [...TARKIR_PAIR_RAMP] })];
  }
  return [placed(tarkirFile("crowns/", key), TARKIR_CROWN_BOUNDS)];
}
/** What the importer checks on the full Tarkir crown composite (pure):
 *  nothing above the crown's bounds (row 51) or at or below the band's
 *  last row, and the spikes drawn (alpha reaches 255). */
export function tarkirCrownFindings(buf, width, height, rows) {
  let firstRow = -1;
  let lastAlphaRow = -1;
  let peak = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = buf[(y * width + x) * 4 + 3];
      if (a === 0) continue;
      if (firstRow < 0) firstRow = y;
      lastAlphaRow = y;
      peak = Math.max(peak, a);
    }
  }
  const failures = [];
  if (firstRow < 51) failures.push(`α from row ${firstRow}, above the crown's bounds (row 51)`);
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (peak < 255) failures.push(`the crown is never opaque (α ≤ ${peak})`);
  return { lastAlphaRow, peakRow: firstRow, failures, summary: `rows ${firstRow}–${lastAlphaRow}` };
}

/**
 * The Tarkir showcase's OVAL stamp notch (TODO 4.11): the pack's one 'Holo
 * Stamp' (`tarkir/stamp.png`, 225 × 101 at stampBounds 638 / 1888 — the
 * text box's bottom rim arched over a black well round the hologram oval;
 * every colour's master has the same rim there) — 1:1 at HD, no resample —
 * cut to TARKIR_NOTCH_BOX: 1 px round the piece and 8 px past its foot, so
 * the oval cut and its black ring fit (below the piece the box is clear but
 * for that ring, over the master's own black border). The prints' oval (134
 * × 64 on the well's centre, TARKIR_STAMP_OVAL_PX — it covers the capture
 * the pack paints in the well, 685–815 × 1924.5–1987.5 px) is cut clear with
 * 2 px, the 2 px round it painted black, and our own oval art covers it
 * (lib/cards/holo-stamp-art.ts).
 * Its own piece per key (all seven the same pixels), as the masters'.
 */
export const TARKIR_NOTCH_BOX = Object.freeze({ x: 637, y: 1887, width: 227, height: 110 });
/** The stamp's oval, card px: the PRINTS' hologram — 134 × 64 (MUL #1 /
 *  #60 / #131 / #190: its ink 132–133 px across the widest row, 62–65 rows
 *  down the centre, inside a thin dark edge; M15's oval is 134 × 67, so the
 *  print agrees with it in width only) — on the centre of the pack's own
 *  well (750, 1956), whose capture (685–815 × 1924.5–1987.5, the ink at
 *  luma > 70) it covers. */
export const TARKIR_STAMP_OVAL_PX = Object.freeze({ x: 683, y: 1924, width: 134, height: 64 });
/** The pack's capture in the well, card px — what the cut must cover. */
export const TARKIR_CAPTURE_PX = Object.freeze({ x: 685, y: 1924.5, width: 130, height: 63 });
export const TARKIR_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c"]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "c"].map((k) => [k, `${TARKIR}/stamp.png`]))),
  placeAt: Object.freeze({ x: 638, y: 1888, width: 225, height: 101 }),
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  shape: Object.freeze({
    size: Object.freeze({ width: TARKIR_NOTCH_BOX.width, height: TARKIR_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (TARKIR_NOTCH_BOX.x / 1500) * 100,
      topPct: (TARKIR_NOTCH_BOX.y / 2100) * 100,
      widthPct: (TARKIR_NOTCH_BOX.width / 1500) * 100,
      heightPct: (TARKIR_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  oval: Object.freeze({
    leftPct: (TARKIR_STAMP_OVAL_PX.x / 1500) * 100,
    topPct: (TARKIR_STAMP_OVAL_PX.y / 2100) * 100,
    widthPct: (TARKIR_STAMP_OVAL_PX.width / 1500) * 100,
    heightPct: (TARKIR_STAMP_OVAL_PX.height / 2100) * 100,
  }),
  /** The capture's pixels in the notch box (the well's lit pixels: x
   *  45–179, rows 39 on — the rim's own light pixels lie outside it), which
   *  the importer holds inside the cut and its ring. */
  capture: Object.freeze({ x0: 45, x1: 179, y0: 39, y1: 109, minLuma: 60 }),
});
/**
 * The hologram capture's plane in a placed notch piece (pure; 8-bit RGBA at
 * the box's size): α of every pixel inside `capture`'s box whose luma is
 * above `minLuma`, 0 elsewhere — what pieceNotchFindings holds inside the
 * cut and its ring (TODO 4.11: the Tarkir pack paints its capture in the
 * piece itself, with no separate shape file). With `oval`, only the pixels
 * inside the ellipse inscribed in the box count (TODO 4.11 wave 2: the MKM
 * dossier's well, whose arch shoulders — lit parchment — reach the box's
 * top corners; the Enchanting Tales piece, whose box corners hold the text
 * box's light rim and the piece's own soft edge).
 */
export function capturePlane(buf, width, height, { x0, x1, y0, y1, minLuma, oval = false }) {
  const plane = new Uint8Array(width * height);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = (x1 - x0) / 2 + 0.5;
  const ry = (y1 - y0) / 2 + 0.5;
  for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y += 1) {
    for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x += 1) {
      if (oval && ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
      const o = (y * width + x) * 4;
      if (buf[o + 3] === 0) continue;
      if ((buf[o] + buf[o + 1] + buf[o + 2]) / 3 > minLuma) plane[y * width + x] = buf[o + 3];
    }
  }
  return plane;
}

// ---------------------------------------------------------------------------
// TODO 4.11 (showcase rebuild, wave 2 item 1): the Dungeons & Dragons
// SOURCEBOOK showcase (`dndsourcebook`; Adventures in the Forgotten Realms
// AFR #299–349, 2021, and Commander Legends: Battle for Baldur's Gate CLB
// #375–450, 2022 — 127 printings; AFR #350–358, the nine lands of the same
// run, print the 'Dungeon Module' cover instead and are not this frame) from
// Card Conjurer's 'D&D Sourcebook' pack (packDNDSourcebook.js,
// `img/frames/dndSourcebook/`, 1500 × 2100 NATIVE: nothing is resampled).
// An ADDITION: a new template, no stored card sits on it.
//   • ONE master for every key: the pack draws one parchment page for every
//     colour, and so does print — a sourcebook card's colour is its ART's
//     background (a white card's pale pink, a blue's teal …), never the
//     frame's: the parchment's median is the same within print's own spread
//     whatever the colour (DND_PRINT_TONE below). So w u b r g c m are all
//     `frame.png`, byte for byte.
//   • a real black border all round (the edge contract's ALL_BORDER), cut
//     at the one card corner by the importer; the page's own rounded
//     corners are the pack's drawing.
//   • the art window is see-through on 133–1399 × 237–1175 px (α < 1) with
//     torn, half-transparent edges reaching 93–1439 × 227–1180 (α < 250):
//     the profile's slot covers that with the art-window check's spare.
//   • plates: the pack's one P/T plate (pt.png, 260 × 132, 1:1) under every
//     key; the profile draws it where print sets it (1167 / 1867), 6 px
//     right of and below the pack's ptBounds (1161 / 1861).
//   • geometry kept as drawn: print is the same page with its lines a few px
//     higher — the title rule 1.5 (AFR) / 5 (CLB) px, the art's foot and
//     the type rule 4–5 / 7.5 px — and its page's foot 3.5–4.5 px lower; the
//     lines run across textured parchment, never a flat zone, so nothing is
//     re-cut, and the slots ride the pack's own lines.
// ---------------------------------------------------------------------------
export const DND = "img/frames/dndSourcebook";
const DND_PACK = "packDNDSourcebook.js 'D&D Sourcebook' (the Adventures in the Forgotten Realms / Battle for Baldur's Gate sourcebook showcase; groupShowcase-5.js)";
/**
 * The parchment against print by the ring's one rule (raw scan medians; a
 * region ≥ 9 levels off is toned): the page's median over its title band,
 * type band and text box (100–1400 × 80–210, 1200–1295, 1340–1880 px; the
 * ink, |Δluma| > 45 from the region's median, left out) on all 127
 * sourcebook prints (Scryfall PNGs at 1500 × 2100), the median of the
 * per-print medians, against the pack's over the same pixels:
 *   • the pack 219,178,139 — print 217,181,144 (AFR 214,174,137, CLB
 *     218,183,146; the prints' quartiles 213–219 / 174–184 / 138–148): 2 /
 *     3 / 5 off — as drawn.
 * Nothing is toned.
 */
export const DND_PRINT_TONE = Object.freeze({ pack: Object.freeze([219, 178, 139]), print: Object.freeze([217, 181, 144]), afr: Object.freeze([214, 174, 137]), clb: Object.freeze([218, 183, 146]) });
const DND_PT = Object.freeze(perColor(() => `${DND}/pt.png`));
const DND_NOTES = [
  "w u b r g c m = the pack's one 'Frame' (dndSourcebook/frame.png, 1500x2100 NATIVE — no resample), byte for byte: the pack and print draw one parchment page for every colour (a sourcebook card's colour is its art's background), so there is no colour master to draw",
  "a real black border all round, cut at the one card corner; the page's own rounded corners are the pack's drawing",
  "plates = the pack's one 'Power/Toughness' plate (dndSourcebook/pt.png, 260x132, native size) under every key; the profile draws it 1:1 where print sets it (1167/1867 px, the median of 115 creatures), 6 px right of and below the pack's ptBounds (1161/1861)",
  `the parchment against print by the ring's rule (raw scan medians over the title band, type band and text box, ink left out; a region ≥ 9 levels off is toned): the pack ${DND_PRINT_TONE.pack.join(",")}, the 127 sourcebook prints ${DND_PRINT_TONE.print.join(",")} (AFR ${DND_PRINT_TONE.afr.join(",")}, CLB ${DND_PRINT_TONE.clb.join(",")}) — within 5 levels, as drawn: nothing is toned`,
  "geometry as drawn: print's lines sit a few px higher (the title rule 1.5 / 5 px on AFR / CLB, the art's foot and the type rule 4–5 / 7.5 px) and its page's foot 3.5–4.5 px lower; the lines cross textured parchment, never a flat zone, so nothing is re-cut and the slots ride the pack's own lines",
  "no legendary crown: the pack's 'Legend Crown' (dndSourcebook/crown.png) is not on print — none of the run's legendary printings (AFR #303, #304, #317, #323, #333, #335–347 and CLB's legends) prints one — so it is neither built nor published",
];

/**
 * The sourcebook's OVAL stamp notch (TODO 4.11): the pack's one 'Holo Stamp'
 * (`dndSourcebook/holo.png`, 186 × 78 at its bounds 657 / 1917 — the black
 * border arched up into the page's foot round the hologram oval) — 1:1 at
 * HD, no resample — cut to DND_NOTCH_BOX: 1 px round the piece and 8 px past
 * its foot, so the oval cut and its black ring fit (below the piece the box
 * is clear but for that ring, over the master's own black border). The
 * prints' oval (134 × 64 on the well's centre, DND_STAMP_OVAL_PX — it
 * covers the capture the pack paints in the well, 685–815 × 1930–1993 px)
 * is cut clear with 2 px, the 2 px round it painted black, and our own oval
 * art covers it (lib/cards/holo-stamp-art.ts). Its own piece per key (all
 * seven the same pixels), as the masters.
 */
export const DND_NOTCH_BOX = Object.freeze({ x: 656, y: 1916, width: 188, height: 88 });
/** The stamp's oval, card px: the PRINTS' hologram — 134 × 64 (the 49
 *  stamped prints: its right edge at 816–818, its foot at 1991–1994; the
 *  Tarkir and M15 prints' 134 across) — on the centre of the pack's own
 *  well (750, 1961), whose capture (DND_CAPTURE_PX) it covers. */
export const DND_STAMP_OVAL_PX = Object.freeze({ x: 683, y: 1929, width: 134, height: 64 });
/** The pack's capture in the well, card px — what the cut must cover
 *  (the piece's lit pixels, luma > 60: x 28–157, rows 13–75). */
export const DND_CAPTURE_PX = Object.freeze({ x: 685, y: 1930, width: 130, height: 63 });
export const DND_NOTCH = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c"]),
  pieces: Object.freeze(Object.fromEntries(["w", "u", "b", "r", "g", "m", "c"].map((k) => [k, `${DND}/holo.png`]))),
  placeAt: Object.freeze({ x: 657, y: 1917, width: 186, height: 78 }),
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  shape: Object.freeze({
    size: Object.freeze({ width: DND_NOTCH_BOX.width, height: DND_NOTCH_BOX.height }),
    bounds: Object.freeze({
      leftPct: (DND_NOTCH_BOX.x / 1500) * 100,
      topPct: (DND_NOTCH_BOX.y / 2100) * 100,
      widthPct: (DND_NOTCH_BOX.width / 1500) * 100,
      heightPct: (DND_NOTCH_BOX.height / 2100) * 100,
    }),
  }),
  oval: Object.freeze({
    leftPct: (DND_STAMP_OVAL_PX.x / 1500) * 100,
    topPct: (DND_STAMP_OVAL_PX.y / 2100) * 100,
    widthPct: (DND_STAMP_OVAL_PX.width / 1500) * 100,
    heightPct: (DND_STAMP_OVAL_PX.height / 2100) * 100,
  }),
  /** The capture's pixels in the notch box (the well's lit pixels: x
   *  29–158, rows 14–76 of the box), which the importer holds inside the
   *  cut and its ring. */
  capture: Object.freeze({ x0: 29, x1: 158, y0: 14, y1: 76, minLuma: 60 }),
});

// TODO 4.11 (showcase rebuild, wave 2): the Dominaria United STAINED GLASS
// showcase (`stainedglass`; DMU #287–368 — 41 legends and their 41 textured-
// foil twins, 2022 — and the nine Multiverse Legends Dominaria legends MUL
// #5, #12, #19, #22, #24, #55, #56, #58, #59 with their halo-foil and
// serialized twins, 2023: 109 printings, every one a legendary creature,
// none colourless, an artifact, a land or a walker; DMU #369–371 are the
// Phyrexian-script Sheoldred and the two Ajani walkers, another design) from
// Card Conjurer's 'Stained Glass (DMU)' pack (packDMUStainedGlass.js,
// `img/frames/dmu/stainedGlass/`, 1500 × 2100 NATIVE: nothing is
// resampled). An ADDITION: a new template, no stored card sits on it.
//   • masters: the pack's six frames whole — w u b r g m — with a real black
//     border all round, cut at the one card corner. `c` = the gold `m`
//     frame: the pack draws no colourless (nor artifact, nor land) frame and
//     no printing of the run is colourless, so there is no print to follow
//     (the combo stays unverified; nothing imports onto it).
//   • the two-colour PAIR masters (`<pair>`, the split dress): the gold frame
//     whole, its text box the pair's two boxes lerped across SG_BOX_RAMP
//     through the pack's own 'Rules' mask (rules.svg) — 30 of the 41 DMU
//     legends and 4 of the 9 MUL ones are two-colour (72 printings with
//     their twins), and every one prints
//     gold bars, a gold plate and a box that turns from the first colour to
//     the second (DMU #295 Balmor U|R, #292 Aron W|B, MUL #55 Radha R|G).
//   • plates: the pack's six (pt/<k>.png, 262 × 127 at its ptBounds 1162 /
//     1863 px, 1:1); `c` the gold plate.
//   • the stamp notch, split OFF every master (SG_NOTCH): the pack draws the
//     box's foot arched over a black well on every key, where the run arches
//     only a rare's or mythic's (DMU #287, #290 …; DMU #292, #295 and every
//     uncommon run the rim straight).
//   • toned onto print by the ring's one rule (SG_PRINT_TONES).
//   • geometry as drawn: the bars sit within 1–2 px of print's, the box's
//     foot 4 px above it and the frame 4 px wider each side (print's frame is
//     0.6 % narrower: a scan's scale); the band above the title bar is 8 px
//     taller than print's (its panes from 52 px, print's from 61) and the
//     crown's dome rim 8 px higher (31 against 39) — textured glass, never a
//     flat zone, so nothing is re-cut.
// ---------------------------------------------------------------------------
export const SG = "img/frames/dmu/stainedGlass";
/** A pack file by colour key: `c` draws the gold one (no colourless file,
 *  no colourless print). */
const sgFile = (dir, k) => `${SG}/${dir}${k === "c" ? "m" : k}.png`;
export const SG_PACK = "packDMUStainedGlass.js 'Stained Glass (DMU)' (the Dominaria United stained-glass showcase; groupShowcase-5.js)";
/** The pack's 'Rules' mask: the text box's interior, its foot the arch over
 *  the stamp well (CC's own path: straight at 1922 px, the arch from x 659
 *  to 841 rising to 1895 at the centre). */
export const SG_RULES_MASK = `${SG}/rules.svg`;
/** The pack's 'Inner Crown' mask: the crown's dome of glass (x 434–1066,
 *  y 48–85 px). */
export const SG_CROWN_MASK = `${SG}/crown.svg`;
/** The two-colour box ramp, % of the card's width: measured on the run's
 *  two-colour prints (Scryfall PNGs at 1500 × 2100), the box's text-free top
 *  rows 1320–1336, each print's left-end and right-end colours taken as 0
 *  and 1 — the median profile of the 34 that read (contrast > 40) crosses
 *  10 / 50 / 90 % at 47.1 / 51.5 / 55.8 %W; a straight 46 → 57 gives 47.1 /
 *  51.5 / 55.9. */
export const SG_BOX_RAMP = Object.freeze([46, 57]);
/** …and the crown's dome: rows 58–76, the dome's two ends as 0 and 1 — 64
 *  prints cross 47.8 / 50.3 / 52.6 %W; a straight 47 → 53 gives 47.6 / 50.0
 *  / 52.4. */
export const SG_CROWN_RAMP = Object.freeze([47, 53]);

/**
 * The pack's colours toned onto the prints by the ring's ONE rule (#607):
 * raw scan medians (Scryfall PNGs at 1500 × 2100) against the pack's over the
 * same pixels, ink (|Δluma| > 45 from the region's median) left out of both,
 * and a region off by ≥ 9 levels on a channel is toned — by a per-channel
 * SHIFT (`shift: true`, a labelled exception to the ring's gain: below). The regions are the
 * pack's own glass — where its blue and red files differ by ≥ 40 levels, the
 * pixels every colour paints in its own glass (the lead and the rims are the
 * same in every mono file), eroded 3 px — by rows: the title bar's glass
 * (with the panes beside the window's top, rows 100–215 read), the type
 * bar's (1185–1300), the text box's (1320–1845); the gold frame's LEAD (its
 * rims: where m differs from u but u not from r, rows 1320–1900); the
 * crown's dome (rows 50–80, x 440–1060) and side panes (rows 62–80 — print's
 * panes start 8 px lower) of each colour's crown file at its bounds; the
 * plate's face. The prints read, by key: the base printings (the textured /
 * halo-foil / serialized twins print other foils and are not read) — w DMU
 * #287 MUL #5; u MUL #12; b DMU #288–290 MUL #19; r DMU #291 MUL #22 / #24;
 * the gold box and dome the six three-colour-or-more legends (DMU #302,
 * #313, #317–319, #327); the gold bars, lead, panes and plate those and the
 * 34 two-colour legends (30 DMU + 4 MUL: they print gold bars); a colour's box and dome also
 * from the two-colour boxes' ends (the first colour left of 46 %W, the second
 * right of 57). Per region, pack → print (off):
 *   • w: title 167,144,97 → 171,152,109 (12) TONED; type 135,117,74 →
 *     144,123,81 (9) TONED; box 91,73,55 → 93,71,60 (5); dome 237,210,125 →
 *     207,189,116 (30) TONED; panes 68,54,47 → 81,63,50 (13) TONED; plate
 *     150,134,97 → 156,139,102 (6);
 *   • u: title 19,108,171 → 41,104,181 (22); type 14,79,149 → 22,62,149
 *     (17); box 52,62,100 → 54,62,115 (15); dome 12,91,171 → 35,78,172 (23);
 *     panes 40,46,74 → 31,41,76 (9); plate 14,79,147 → 22,61,149 (18) — all
 *     TONED;
 *   • b: title 91,86,114 → 108,104,138 (24) TONED; type 74,61,84 → 79,65,98
 *     (14) TONED; box 56,57,62 → 56,55,67 (5); dome 80,73,146 → 70,64,147
 *     (10) TONED; panes 44,41,41 → 41,39,44 (3); plate 80,62,96 → 82,65,112
 *     (16) TONED;
 *   • r: title 167,37,34 → 165,35,47 (13); type 147,29,23 → 144,29,37 (14);
 *     box 119,49,30 → 119,46,40 (10); dome 151,33,25 → 121,31,44 (30) —
 *     TONED; panes 89,38,31 → 89,34,35 (4); plate 174,51,34 → 136,29,33 (38)
 *     TONED;
 *   • g (no mono print: the box and dome from the pairs' ends): box 31,73,32
 *     → 44,71,46 (14), dome 27,121,53 → 49,92,68 (29) — TONED; its bars,
 *     panes and plate have no print: as drawn;
 *   • m: title 178,118,17 → 188,150,62 (45); type 173,116,20 → 180,137,59
 *     (39); box 99,68,12 → 108,71,29 (17); lead 99,71,49 → 90,61,62 (13);
 *     dome 167,109,20 → 153,97,42 (22); panes 67,49,29 → 66,45,41 (12);
 *     plate 195,140,15 → 171,131,56 (41) — all TONED.
 * Through toneSourceRegions' SHIFT (`tone.shift`): each channel moved by
 * (to − from), fading to nothing toward white — NOT the ring's per-channel
 * gain, which on the gold (its blue 17 against print's 62: × 3.6) turned the
 * glass's light streaks and the lead lines violet (built, looked at,
 * dropped). The gold LEAD is toned wherever the gold frame's lead is (the
 * frame field's, the bars' and the box's rims alike), not only on the rows
 * it was read on (1320–1900): it is one metal drawn one way all over the
 * frame, and toned whole it moves toward print everywhere the independent
 * check read it (2026-10-28).
 */
export const SG_PRINT_TONES = Object.freeze({
  title: Object.freeze({
    w: Object.freeze({ from: [167, 144, 97], to: [171, 152, 109], shift: true }),
    u: Object.freeze({ from: [19, 108, 171], to: [41, 104, 181], shift: true }),
    b: Object.freeze({ from: [91, 86, 114], to: [108, 104, 138], shift: true }),
    r: Object.freeze({ from: [167, 37, 34], to: [165, 35, 47], shift: true }),
    m: Object.freeze({ from: [178, 118, 17], to: [188, 150, 62], shift: true }),
  }),
  type: Object.freeze({
    w: Object.freeze({ from: [135, 117, 74], to: [144, 123, 81], shift: true }),
    u: Object.freeze({ from: [14, 79, 149], to: [22, 62, 149], shift: true }),
    b: Object.freeze({ from: [74, 61, 84], to: [79, 65, 98], shift: true }),
    r: Object.freeze({ from: [147, 29, 23], to: [144, 29, 37], shift: true }),
    m: Object.freeze({ from: [173, 116, 20], to: [180, 137, 59], shift: true }),
  }),
  box: Object.freeze({
    u: Object.freeze({ from: [52, 62, 100], to: [54, 62, 115], shift: true }),
    r: Object.freeze({ from: [119, 49, 30], to: [119, 46, 40], shift: true }),
    g: Object.freeze({ from: [31, 73, 32], to: [44, 71, 46], shift: true }),
    m: Object.freeze({ from: [99, 68, 12], to: [108, 71, 29], shift: true }),
  }),
  lead: Object.freeze({
    m: Object.freeze({ from: [99, 71, 49], to: [90, 61, 62], shift: true }),
  }),
  dome: Object.freeze({
    w: Object.freeze({ from: [237, 210, 125], to: [207, 189, 116], shift: true }),
    u: Object.freeze({ from: [12, 91, 171], to: [35, 78, 172], shift: true }),
    b: Object.freeze({ from: [80, 73, 146], to: [70, 64, 147], shift: true }),
    r: Object.freeze({ from: [151, 33, 25], to: [121, 31, 44], shift: true }),
    g: Object.freeze({ from: [27, 121, 53], to: [49, 92, 68], shift: true }),
    m: Object.freeze({ from: [167, 109, 20], to: [153, 97, 42], shift: true }),
  }),
  panes: Object.freeze({
    w: Object.freeze({ from: [68, 54, 47], to: [81, 63, 50], shift: true }),
    u: Object.freeze({ from: [40, 46, 74], to: [31, 41, 76], shift: true }),
    m: Object.freeze({ from: [67, 49, 29], to: [66, 45, 41], shift: true }),
  }),
  plate: Object.freeze({
    u: Object.freeze({ from: [14, 79, 147], to: [22, 61, 149], shift: true }),
    b: Object.freeze({ from: [80, 62, 96], to: [82, 65, 112], shift: true }),
    r: Object.freeze({ from: [174, 51, 34], to: [136, 29, 33], shift: true }),
    m: Object.freeze({ from: [195, 140, 15], to: [171, 131, 56], shift: true }),
  }),
});
/** The glass: where the pack's blue and red files differ (max channel, full
 *  coverage from `full`, none at `none` levels) — the same drawing's glass
 *  in every file of its kind; the lead and the rims are the same pixels. */
export const SG_GLASS_DIFF = Object.freeze({ full: 40, none: 16 });
/** The glass is lighter than the lead: a toned file's own pixels count from
 *  luma 24 (none) to 40 (whole) — the lead lines inside the glass (luma
 *  10–30), which the files draw a little differently by colour, stay as
 *  drawn. */
export const SG_GLASS_LUMA = Object.freeze([24, 40]);
/** The rows of a master's three glass regions (card px): the title bar's
 *  glass (between its dark keylines, 105–107 and 207–210 px, kept 2 px off
 *  them: their anti-aliased edge would take the tone), the type bar's (1188
 *  / 1292–1294), the text box down to its FOOT (1922 px, where the Rules
 *  mask's straight edge meets the rim: below it the rim's own highlight
 *  differs between the blue and red files, rows 1932–1949, and is not
 *  glass). The frame field's panes about the window are not toned: they are
 *  glass too, but the gold frame's are the bronze of its lead, and a bar's
 *  tone would carry its colour onto them. */
export const SG_GLASS_ROWS = Object.freeze({ title: Object.freeze([110, 205]), type: Object.freeze([1193, 1289]), box: Object.freeze([1312, 1922]) });
/** …and the bars' columns: the glass between the end caps' rims (x 88–1411
 *  on the title bar's middle row). */
export const SG_BAR_COLS = Object.freeze([Object.freeze([88, 1412])]);
/** The crown's dome, in the crown file's own columns (card x 434–1066, the
 *  file placed at 170): its glass there is the dome, elsewhere the panes. */
export const SG_CROWN_DOME_COLS = Object.freeze([264, 896]);
const sgGlass = (dir, extra = {}) => Object.freeze({ a: `${SG}/${dir}u.png`, b: `${SG}/${dir}r.png`, ...SG_GLASS_DIFF, luma: SG_GLASS_LUMA, ...extra });
/** One master file's tone entry (w u b r g m): its glass by rows; the gold
 *  file's lead too. */
function sgMasterTone(key) {
  const geom = {};
  const tones = {};
  for (const region of ["title", "type", "box"]) {
    const t = SG_PRINT_TONES[region][key];
    if (!t) continue;
    tones[region] = t;
    // The bars' glass between their end caps (the field panes beside the
    // caps are the frame's, not the bar's).
    geom[region] = sgGlass("", { rows: SG_GLASS_ROWS[region], ...(region === "box" ? {} : { cols: SG_BAR_COLS }) });
  }
  if (SG_PRINT_TONES.lead[key]) {
    tones.lead = SG_PRINT_TONES.lead[key];
    // The gold frame's own lead: where m differs from u, less the glass.
    geom.lead = Object.freeze({ a: `${SG}/m.png`, b: `${SG}/u.png`, ...SG_GLASS_DIFF, minus: Object.freeze({ a: `${SG}/u.png`, b: `${SG}/r.png`, ...SG_GLASS_DIFF }) });
  }
  if (!Object.keys(tones).length) return null;
  return Object.freeze({ geom: Object.freeze(geom), tones: Object.freeze(tones), table: `SG_PRINT_TONES (${key})` });
}
/** A crown file's tone entry: its dome and its panes. */
function sgCrownTone(key) {
  const geom = {};
  const tones = {};
  if (SG_PRINT_TONES.dome[key]) {
    tones.dome = SG_PRINT_TONES.dome[key];
    geom.dome = sgGlass("crowns/", { cols: Object.freeze([SG_CROWN_DOME_COLS]) });
  }
  if (SG_PRINT_TONES.panes[key]) {
    tones.panes = SG_PRINT_TONES.panes[key];
    geom.panes = sgGlass("crowns/", { cols: Object.freeze([Object.freeze([0, SG_CROWN_DOME_COLS[0]]), Object.freeze([SG_CROWN_DOME_COLS[1], 1160])]) });
  }
  if (!Object.keys(tones).length) return null;
  return Object.freeze({ geom: Object.freeze(geom), tones: Object.freeze(tones), table: `SG_PRINT_TONES (${key} crown)` });
}
/** A plate file's tone entry: its coloured face. */
function sgPlateTone(key) {
  if (!SG_PRINT_TONES.plate[key]) return null;
  return Object.freeze({ geom: Object.freeze({ plate: sgGlass("pt/") }), tones: Object.freeze({ plate: SG_PRINT_TONES.plate[key] }), table: `SG_PRINT_TONES (${key} plate)` });
}
/** The Stained Glass pack's toned files, by path (null entries left out). */
export const SG_SOURCE_TONES = Object.freeze(
  Object.fromEntries(
    ["w", "u", "b", "r", "g", "m"].flatMap((k) =>
      [
        [`${SG}/${k}.png`, sgMasterTone(k)],
        [`${SG}/crowns/${k}.png`, sgCrownTone(k)],
        [`${SG}/pt/${k}.png`, sgPlateTone(k)],
      ].filter(([, t]) => t),
    ),
  ),
);
/**
 * A region where two OTHER files of one drawing differ (8-bit RGBA, the same
 * size): diffRegionPlane over `a` and `b`, kept to `rows` / `cols` (the
 * file's own px; `cols` a list of [x0, x1) ranges), less the `minus` pair's
 * region where it is given (`minusA`, `minusB` and the spec's `minus`).
 * TODO 4.11 wave 2: the Stained Glass pack draws every colour as one drawing
 * whose glass alone changes, so two files' difference is the glass. Pure.
 */
export function geomRegionPlane(a, b, width, height, spec, minusA = null, minusB = null, self = null) {
  const plane = diffRegionPlane(a, b, width, height, spec);
  if (spec.luma && !self) throw new Error("geomRegionPlane: a luma floor needs the toned file's own pixels");
  const sub = spec.minus ? diffRegionPlane(minusA, minusB, width, height, spec.minus) : null;
  const [y0, y1] = spec.rows ?? [0, height];
  const cols = spec.cols ?? [[0, width]];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      if (plane[p] === 0) continue;
      const inside = y >= y0 && y < y1 && cols.some(([c0, c1]) => x >= c0 && x < c1);
      let v = inside ? Math.max(0, plane[p] - (sub ? sub[p] : 0)) : 0;
      // …and only where the file itself is lighter than `luma` (its dark
      // lead lines, which two colours' files draw a little differently, are
      // not glass): 0 at or below luma[0], whole from luma[1].
      if (v && spec.luma) {
        const o = p * 4;
        const l = 0.299 * self[o] + 0.587 * self[o + 1] + 0.114 * self[o + 2];
        v = Math.round(v * Math.min(1, Math.max(0, (l - spec.luma[0]) / (spec.luma[1] - spec.luma[0]))));
      }
      plane[p] = v;
    }
  }
  return plane;
}

/** The pair masters' layers: the gold frame whole, then the box — the pair's
 *  two colour files lerped across SG_BOX_RAMP — through the pack's Rules
 *  mask. */
export function sgPairLayers(pair) {
  const [a, b] = pairSides(pair);
  return [layer(sgFile("", "m")), { src: sgFile("", a), right: sgFile("", b), ramp: [...SG_BOX_RAMP], mask: SG_RULES_MASK }];
}

/**
 * The stamp notch split OFF every master (TODO 4.11 wave 2): the pack paints
 * the box's foot arched over a black well on every key; the run's rares and
 * mythics print the arch (`security_stamp: oval`, 45 of 109), its uncommons
 * run the box's rim straight under the box. So each master is written PLAIN
 * — under the box (from `barTop`) the arch's span is the straight bar, each
 * row the straight rim's own two pixels just outside the arch's bevel
 * (columns `span.x0 − 1` and `span.x1 + 1`, where the pack's rim is still
 * straight) blended across the span: the rim's own shading drifts along x
 * (up to 30 levels over 50 px), so a copied column would leave a step; above
 * it, the box's glass
 * the arch hid is the column's own glass STRETCHED down onto the straight
 * foot: rows `warpTop` → the arch's top in that column (the first row the
 * pack's Rules mask leaves the box) re-drawn over `warpTop` → `barTop`, so
 * the two lead lines that meet on the arch's crown run on down to the rim,
 * as the run's uncommons print them (DMU #292, #306, MUL #56: the V's tip on
 * the straight rim) — and the pixels that differ are written beside it as
 * the notch piece (`<template>/holostamp/<key>`, the `box`), the oval cut
 * clear (our oval art is drawn over it, lib/cards/holo-stamp-art.ts). Drawn
 * over the plain master the piece gives back the pack's pixels exactly,
 * outside the cut. The well is the pack's own black (no hologram painted).
 * `oval`: print's hologram, 130 × 63 on the pack's well — the run's 45
 * stamped prints centre it 25.5 px below their straight rim's top (1963.5
 * against 1938), 1959.5 on the pack's (its rim at 1934): CC's own 'Rare
 * Stamp' centre (683, 1926, 134 × 67) to the half pixel; its lit ink spans
 * 123 × 57 inside a thin silver edge.
 */
export const SG_NOTCH = Object.freeze({
  kind: "warp",
  mask: SG_RULES_MASK,
  centerX: 750,
  /** The arch's columns: its bevel leaves the straight rim at x 648 and
   *  joins it again at 850 (the pack's u: every column outside is the
   *  straight rim's shading; inside it differs by 49+ levels). */
  span: Object.freeze({ x0: 648, x1: 850 }),
  warpTop: 1780,
  barTop: 1922,
  /** The rows above the mask's edge the stretch leaves out (its soft edge
   *  and the rim's first highlight). */
  edgeRows: 3,
  bottom: 2004,
  box: Object.freeze({ x: 640, y: 1776, width: 220, height: 230 }),
  oval: Object.freeze({ x: 685, y: 1928, width: 130, height: 63 }),
  cutMarginPx: 2,
});

/**
 * Split one finished 1500 × 2100 master (RGBA8) into the PLAIN master and the
 * notch piece (SG_NOTCH; `mask` the Rules mask rasterised at 1500 × 2100,
 * RGBA8). Pure. Returns `{ plain, piece, findings }` as splitZnrNotch does:
 * `findings.failures` lists what the importer refuses (the plain rim not the
 * straight bar's under the arch, an arch the mask doesn't name, an empty
 * piece).
 */
export function splitWarpNotch(buf, width, height, mask, spec = SG_NOTCH) {
  if (width !== OUT_W || height !== OUT_H) throw new Error(`splitWarpNotch: a ${OUT_W}×${OUT_H} master, not ${width}×${height}`);
  if (mask.length !== buf.length) throw new Error("splitWarpNotch: the mask is not the master's size");
  const plain = Buffer.from(buf);
  const at = (x, y) => (y * width + x) * 4;
  const { span, warpTop, barTop, bottom } = spec;
  const failures = [];
  let archColumns = 0;
  const left = span.x0 - 1;
  const right = span.x1 + 1;
  // The straight foot's two anchor columns: no arch in the mask there.
  for (const x of [left, right]) {
    for (let y = warpTop; y < barTop - 1; y += 1) if (mask[at(x, y) + 3] < 128) failures.push(`the anchor column ${x} is inside the arch (row ${y})`);
  }
  for (let x = span.x0; x <= span.x1; x += 1) {
    const t = (x - left) / (right - left);
    for (let y = barTop; y <= bottom; y += 1) {
      const o = at(x, y);
      for (let c = 0; c < 4; c += 1) plain[o + c] = Math.round(buf[at(left, y) + c] * (1 - t) + buf[at(right, y) + c] * t);
    }
    // The arch's top in this column: the first row the box's interior ends.
    let top = barTop;
    for (let y = warpTop; y < barTop; y += 1) {
      if (mask[at(x, y) + 3] < 128) {
        top = y;
        break;
      }
    }
    if (top >= barTop) continue;
    archColumns += 1;
    // The glass only: the rows the mask's soft edge lends the rim's first
    // highlight (`edgeRows` above the first row outside) are left out.
    const end = top - spec.edgeRows;
    const scale = (end - warpTop) / (barTop - warpTop);
    for (let y = warpTop; y < barTop; y += 1) {
      const sy = warpTop + (y + 0.5 - warpTop) * scale - 0.5;
      const y0 = Math.max(warpTop, Math.floor(sy));
      const y1 = Math.min(end - 1, y0 + 1);
      const t = Math.min(1, Math.max(0, sy - y0));
      const o = at(x, y);
      for (let c = 0; c < 4; c += 1) plain[o + c] = Math.round(buf[at(x, y0) + c] * (1 - t) + buf[at(x, y1) + c] * t);
    }
  }
  if (archColumns === 0) failures.push("the mask names no arch in the notch's span");
  const { box } = spec;
  const piece = Buffer.alloc(box.width * box.height * 4);
  let kept = 0;
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const cx = box.x + x;
      const cy = box.y + y;
      const o = at(cx, cy);
      if (inZnrOvalCut(cx, cy, spec)) continue;
      let same = true;
      for (let c = 0; c < 4; c += 1) if (buf[o + c] !== plain[o + c]) same = false;
      if (same) continue;
      buf.copy(piece, (y * box.width + x) * 4, o, o + 4);
      kept += 1;
    }
  }
  // Every pixel the split touched lies inside the piece's box.
  if (span.x0 < box.x || span.x1 >= box.x + box.width || warpTop < box.y || bottom >= box.y + box.height) failures.push("the re-drawn columns leave the piece's box");
  // The plain foot is opaque under the arch (no well left in it).
  for (let x = span.x0; x <= span.x1 && !failures.length; x += 1) {
    for (let y = barTop; y <= bottom; y += 1) if (plain[at(x, y) + 3] !== 255) failures.push(`the plain foot at (${x}, ${y}) is not opaque`);
  }
  if (kept === 0) failures.push("the notch piece is empty (the master has no arch?)");
  return { plain, piece, findings: { failures, kept, archColumns } };
}

/** CC's crown bounds (bounds2: 0.1134 / 0.0139 / 0.7734 × 0.0262 → 170 /
 *  29, 1160 × 55 px: the image's own size, so 1:1). */
export const SG_CROWN_BOUNDS = Object.freeze({ leftPct: (170 / 1500) * 100, topPct: (29 / 2100) * 100, widthPct: (1160 / 1500) * 100, heightPct: (55 / 2100) * 100 });
/**
 * The Stained Glass legendary crown (TODO 4.11 wave 2): the pack's 'Legend
 * Crown' (`crowns/<k>.png`, 1160 × 55 at its bounds 170 / 29) — the dome of
 * glass over the title bar and the panes either side, in the card's colour,
 * which every printing of the run carries (all 109 are legendary) — 1:1 over
 * a clear card, rows 0–119 kept. Keys: w u b r g m, c (the gold crown, as
 * the master) and the ten pairs: the GOLD crown with its dome's glass the
 * pair's two domes lerped across SG_CROWN_RAMP through the pack's 'Inner
 * Crown' mask (DMU #310 Radha R|G, #292 Aron W|B: gold rim and panes, the
 * dome red into green).
 */
export const SG_CROWN_BAND = Object.freeze({
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  crown: SG_CROWN_BOUNDS,
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  rows: 120,
});
/** The crown band's layers for a key. */
export function sgCrownLayers(key) {
  if (!SG_CROWN_BAND.keys.includes(key)) throw new Error(`sgCrownLayers: no crown for key ${key}`);
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = pairSides(key);
    return [placed(sgFile("crowns/", "m"), SG_CROWN_BOUNDS), placed(sgFile("crowns/", a), SG_CROWN_BOUNDS, { right: sgFile("crowns/", b), ramp: [...SG_CROWN_RAMP], mask: SG_CROWN_MASK })];
  }
  return [placed(sgFile("crowns/", key), SG_CROWN_BOUNDS)];
}
/** What the importer checks on the full crown composite (pure): nothing
 *  above the crown's bounds (row 29) or at or below the band's last row, the
 *  crown drawn opaque. */
export function sgCrownFindings(buf, width, height, rows) {
  let firstRow = -1;
  let lastAlphaRow = -1;
  let peak = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = buf[(y * width + x) * 4 + 3];
      if (a === 0) continue;
      if (firstRow < 0) firstRow = y;
      lastAlphaRow = y;
      peak = Math.max(peak, a);
    }
  }
  const failures = [];
  if (firstRow < 29) failures.push(`α from row ${firstRow}, above the crown's bounds (row 29)`);
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (peak < 255) failures.push(`the crown is never opaque (α ≤ ${peak})`);
  return { lastAlphaRow, peakRow: firstRow, failures, summary: `rows ${firstRow}–${lastAlphaRow}` };
}
const SG_PT = Object.freeze(perColor((k) => sgFile("pt/", k)));
const SG_NOTES = [
  "w u b r g m = the pack's six frames whole (dmu/stainedGlass/<k>.png, 1500x2100 NATIVE — no resample), as the run prints them (DMU #287–368, MUL #5 / #12 / #19 / #22 / #24 / #55 / #56 / #58 / #59 and their halo-foil and serialized twins): coloured glass in bronze lead, gold bars on every two-colour card",
  "c = the gold frame (m.png): the pack has no colourless, artifact or land frame (packDMUStainedGlass.js lists none; dmu/stainedGlass/{a,c,l}.png are not in the tree) and no printing of the run is colourless — every one is a legendary creature — so a colourless card has no print to follow; the combo stays unverified",
  `two-colour pair masters <pair> (the split dress): m.png whole, then the text box — the pair's two colour files lerped (premultiplied) across ${rampName(SG_BOX_RAMP)} — through the pack's Rules mask (rules.svg); the bars, rims, panes and plate stay gold, as DMU #292 Aron (W|B), #295 Balmor (U|R), #310 Radha (R|G) and MUL #56 Raff (U|W) print them; first canonical colour on the left (WU WB UB UR BR BG RG RW GW GU)`,
  "a real black border all round (the scans read 22,19,14 there, the same as DMU's regular printings #1–6 and MUL #66 / #67 on the same scans: black), cut at the one card corner",
  "plates = the pack's 'Power/Toughness' plates (dmu/stainedGlass/pt/<k>.png, 262x127 at its ptBounds 1162/1863 px, 1:1); c = the gold plate, as the two-colour cards print it",
  "the stamp notch split off every master (SG_NOTCH): the arch and its well written as holostamp/<key>.png, the master written with the straight bar under the box and the box's glass the arch hid stretched down onto it (the lead lines that meet on the arch's crown run on to the rim, as the uncommons print them)",
  "toned onto the prints by one rule, the ring's (raw scan medians; a region ≥ 9 levels off is toned — SG_PRINT_TONES through SG_SOURCE_TONES, recorded under sourceTones), as each FILE loads, so the masters, pairs, crowns, notch pieces and plates drawn from it agree: the glass of the title and type bars and of the text box (where the pack's blue and red files differ), the gold frame's lead, the crowns' domes and panes, the plates' faces; what is within 8 levels, and the green bars, panes and plate (no print), stay as drawn",
  "geometry as drawn: the bars within 1–2 px of print's, the box's foot 4 px above it, the frame 4 px wider each side (print's frame 0.6 % narrower), the band above the title bar 8 px taller (print's panes from 61 px, the pack's from 52) and the crown's dome rim 8 px higher; the arch over the stamp well is the pack's (taller and narrower than print's, whose rim is thinner) — textured glass, never a flat zone: nothing is re-cut",
  "no crown in the masters: the crown is its own band (stainedglasscrown), opt-in per card — every printing of the run is legendary and prints it",
];

// --- TODO 4.5e: the LEVELER frame (owner decisions 2026-12-04, 1a–10a). ----
// Rise of the Eldrazi's level-up creatures in their 2015 design (DDP 2015 →
// LCC 2023: 14 black-bordered printings in white, blue and green, plus MB2
// #23 white-bordered). Card Conjurer's 'Levelers (Zendikar)' pack
// (packLevelers.js, groupStandard-3.js) draws exactly that design at
// 1500 × 2100: a whole M15 card of the OLDER 'regular' generation whose text
// box is three tone bands, with two "LEVEL" arrows over the left pinline and
// a sheet of three P/T plates (pt/<k>.png, 282 × 560 at CC's bounds). Read
// on the prints (design-backup/leveler/research, 2026-12-04): its box
// registers within a few px — band edges 1511.8 / 1716 against print's
// 1512 / 1714, the plates −2…+5 px, the arrows −4…+2 px — and its band
// tones within 1–6 levels; its title and type bars are 1–4 px off print,
// where the published M15 masters are 0–2. So each master is the PUBLISHED
// recipe's M15 master (m15/<k>, the accurate pack's 2010 px file resampled
// once, as its own master is) with the leveler pack's box, its pinline round
// the box, its arrows and its plates drawn over it through the pack's own
// masks — at the pack's native 1500 × 2100 (`workSize`: no resample of the
// box). The colourless key is the artifact frame (CC's 'a' over the accurate
// artifact file): no leveler is colourless, and the pack draws no
// see-through box.
const LEVELERS = "img/frames/levelers/regular";
/** The pack's masks (packLevelers.js), 1500 × 2100 SVGs. */
export const LEVELER_MASK = Object.freeze({
  box: `${LEVELERS}/text.svg`,
  levelMid: `${LEVELERS}/levelMid.svg`,
  levelBottom: `${LEVELERS}/levelBottom.svg`,
  pinline: `${LEVELERS}/pinline.svg`,
});
/** Card Conjurer's bounds of the plate sheet (packLevelers.js: x .7574,
 *  y .6415, 0.188 × 0.2667 — 1136, 1347, 282 × 560 px: the sheet's own size,
 *  no resample). */
export const LEVELER_PT_AT = Object.freeze({ leftPct: 75.74, topPct: 64.15, widthPct: 18.8, heightPct: 26.67 });
/** Where the plate sheet lands on the card, px (rectPx of LEVELER_PT_AT). */
const LEVELER_PT_PX = Object.freeze({ x: 1136, y: 1347 });
/** The pack's PINLINE is drawn only beside the text box's RIGHT edge (x
 *  1380 on, rows 1314–1936 — the box's own rows): M15's pinline there is
 *  1–2 px narrower than the pack's, and the pack's box meets the pack's
 *  pinline, not M15's (no light sliver between the box's dark right bevel
 *  and the blue pinline, as print has none: CMA #40 reads 193 / 168 / 159 /
 *  115 / 69 across x 1382–1390). Everywhere else — the box's top, bottom
 *  and left pinlines, the stamp notch's foot — the M15 master's stays. */
export const LEVELER_PINLINE_ROWS = Object.freeze({ x: 1380, y: 1314, width: 120, height: 623 });
export const LEVELER_WORK_SIZE = Object.freeze({ width: 1500, height: 2100 });
export const levelerFrameFile = (k) => `${LEVELERS}/${k === "c" ? "a" : k}.png`;
export const levelerPlateFile = (k) => `${LEVELERS}/pt/${k === "c" ? "a" : k}.png`;
/** The three plates of the sheet, px of the CARD (box regions at the sheet's
 *  place): each from the row between two plates to the next. */
const LEVELER_PLATE_ROWS = Object.freeze([
  Object.freeze({ x: 1136, y: 1347, width: 282, height: 165 }),
  Object.freeze({ x: 1136, y: 1512, width: 282, height: 205 }),
  Object.freeze({ x: 1136, y: 1717, width: 282, height: 190 }),
]);
/**
 * The pack's tones onto the prints (owner decisions 6a and Q11, 2026-12-04:
 * before the first tick). The tone pass's method (UB_EXTENDED_PRINT_TONES): the
 * per-channel median of the region's paper at 1500 × 2100, sampled every
 * 2 px, the brightest 5 % and the darker 40 % left out — the arrows' faces
 * x 104–196 × y 1556–1670 / 1770–1884, the plates' faces x 1196–1386 ×
 * y 1376–1456 / 1574–1654 / 1782–1862 — on the 2015 printings: blue CMA #40,
 * LCC #148; white DDP #3 / #4 / #5, MB2 #23; green DDP #10, CMA #121, MH1
 * #168, C21 #196 (design-backup/leveler/research, paper-tones.json). The
 * pack's file → the prints' median:
 *   • BLUE arrows 151,187,210 → 128,182,219 and 105,151,179 → 98,158,195
 *     (Δ 12 / 10: the pack's are greyer), plates 177,208,227 → 169,202,225,
 *     138,180,205 → 148,188,214, 104,151,179 → 108,164,196 (Δ 5 / 9 / 11);
 *   • WHITE plates 244,245,238 → 237,230,218, 228,218,207 → 223,210,190,
 *     211,194,176 → 209,190,169 (Δ 14 / 10 / 4: the pack's are colder);
 *   • WHITE arrows 230,221,210 → 222,210,187 and 211,195,176 → 203,188,166
 *     (Δ 14 / 8) and GREEN plates 190,208,199 → 200,211,206 and 168,190,179
 *     → 179,198,185 (Δ 7 / 8) — owner Q11, 2026-12-04: the same pass, before
 *     the first tick.
 * Left as drawn (not in the owner's decisions): every band (Δ 1–6), the
 * green arrows (Δ 5 / 9) and the green third plate (Δ 4) — and b r m c,
 * which no 2015 leveler prints.
 */
export const LEVELER_PRINT_TONES = Object.freeze({
  u: Object.freeze({
    arrow2: Object.freeze({ from: [151, 187, 210], to: [128, 182, 219] }),
    arrow3: Object.freeze({ from: [105, 151, 179], to: [98, 158, 195] }),
    plate1: Object.freeze({ from: [177, 208, 227], to: [169, 202, 225] }),
    plate2: Object.freeze({ from: [138, 180, 205], to: [148, 188, 214] }),
    plate3: Object.freeze({ from: [104, 151, 179], to: [108, 164, 196] }),
  }),
  w: Object.freeze({
    arrow2: Object.freeze({ from: [230, 221, 210], to: [222, 210, 187] }),
    arrow3: Object.freeze({ from: [211, 195, 176], to: [203, 188, 166] }),
    plate1: Object.freeze({ from: [244, 245, 238], to: [237, 230, 218] }),
    plate2: Object.freeze({ from: [228, 218, 207], to: [223, 210, 190] }),
    plate3: Object.freeze({ from: [211, 194, 176], to: [209, 190, 169] }),
  }),
  g: Object.freeze({
    plate1: Object.freeze({ from: [190, 208, 199], to: [200, 211, 206] }),
    plate2: Object.freeze({ from: [168, 190, 179], to: [179, 198, 185] }),
  }),
});
const levelerArrowTone = (letter) => {
  const tones = LEVELER_PRINT_TONES[letter];
  return Object.freeze({
    masks: Object.freeze({ arrow2: LEVELER_MASK.levelMid, arrow3: LEVELER_MASK.levelBottom }),
    tones: Object.freeze({ arrow2: tones.arrow2, arrow3: tones.arrow3 }),
    table: `LEVELER_PRINT_TONES.${letter} (arrows)`,
  });
};
/** The plates a colour's table tones (green: the first two — its third is
 *  within 4 levels of print). */
const levelerPlateTone = (letter) => {
  const tones = LEVELER_PRINT_TONES[letter];
  const all = Object.freeze({ luma: Object.freeze([256, 257]), at: LEVELER_PT_PX });
  const plates = ["plate1", "plate2", "plate3"].filter((name) => Object.hasOwn(tones, name));
  return Object.freeze({
    box: Object.freeze(Object.fromEntries(plates.map((name) => [name, Object.freeze({ rect: LEVELER_PLATE_ROWS[Number(name.slice(-1)) - 1], ...all })]))),
    tones: Object.freeze(Object.fromEntries(plates.map((name) => [name, tones[name]]))),
    table: `LEVELER_PRINT_TONES.${letter} (plates)`,
  });
};
/** The pack files toned (sourceTonesOf reads it). */
export const LEVELER_SOURCE_TONES = Object.freeze({
  [levelerFrameFile("u")]: levelerArrowTone("u"),
  [levelerPlateFile("u")]: levelerPlateTone("u"),
  [levelerFrameFile("w")]: levelerArrowTone("w"),
  [levelerPlateFile("w")]: levelerPlateTone("w"),
  [levelerPlateFile("g")]: levelerPlateTone("g"),
});
/** One master of the leveler frame: the M15 master's file, then the pack's
 *  box, its pinline beside the box's right edge, its two arrows and the
 *  plate sheet. */
export const levelerLayers = (k) => [
  layer(k === "c" ? `${NEW}/a.png` : `${NEW}/${k}.png`),
  layer(levelerFrameFile(k), LEVELER_MASK.box),
  { ...layer(levelerFrameFile(k), LEVELER_MASK.pinline), within: LEVELER_PINLINE_ROWS },
  layer(levelerFrameFile(k), LEVELER_MASK.levelMid),
  layer(levelerFrameFile(k), LEVELER_MASK.levelBottom),
  placed(levelerPlateFile(k), LEVELER_PT_AT),
];
/**
 * A layer's mask kept to a rectangle of the working canvas (`within`, TODO
 * 4.5e): the mask's coverage inside `rect` (px), none outside; a layer with
 * no mask is the rectangle itself. 8-bit RGBA, `width × height`; returns a
 * new buffer (only its alpha is read).
 */
export function clipMaskToRect(mask, width, height, rect) {
  const n = width * height;
  if (mask && mask.length !== n * 4) throw new Error(`clipMaskToRect: the mask is not ${width}x${height} RGBA`);
  const { x, y, width: w, height: h } = rect;
  if (!(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height)) {
    throw new Error(`clipMaskToRect: ${JSON.stringify(rect)} leaves the ${width}x${height} canvas`);
  }
  const out = Buffer.alloc(n * 4);
  for (let yy = y; yy < y + h; yy += 1) {
    for (let xx = x; xx < x + w; xx += 1) {
      const o = (yy * width + xx) * 4 + 3;
      out[o] = mask ? mask[o] : 255;
    }
  }
  return out;
}
const LEVELER_PACK =
  "packLevelers.js 'Levelers (Zendikar)' (groupStandard-3.js): 1500 × 2100 native, the older 'regular' M15 generation; its box, pinline, arrows and plate sheet only — the rest is the published M15 recipe's";

export const CC_TEMPLATES = {
  // TODO 4.11 wave 2: the D&D Sourcebook showcase (see DND above) — one
  // master for every key.
  dndsourcebook: {
    colors: perColor(() => [layer(`${DND}/frame.png`)]),
    plates: DND_PT,
    pack: DND_PACK,
    notes: DND_NOTES,
  },
  // TODO 4.11 wave 2: the Dominaria United Stained Glass showcase (see SG
  // above) — the six frames, `c` the gold one, the ten pair masters; the
  // stamp notch split off every master.
  stainedglass: {
    colors: {
      ...perColor((k) => [layer(sgFile("", k))]),
      ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, sgPairLayers(pair)])),
    },
    plates: SG_PT,
    notch: SG_NOTCH,
    pack: SG_PACK,
    notes: SG_NOTES,
  },
  // TODO 4.11: the MUL Tarkir dragon-wing showcase (see TARKIR above).
  tarkirdragon: {
    colors: perColor((k) => [layer(tarkirFile("", k))]),
    plates: TARKIR_PT,
    pack: TARKIR_PACK,
    notes: TARKIR_NOTES,
  },
  // TODO 4.11: the Lord of the Rings ring showcase (see RING above).
  lotr: {
    colors: {
      ...perColor((k) => [layer(`${RING}/${k === "c" ? "l" : k}.png`)]),
      a: [layer(`${RING}/a.png`)],
    },
    plates: RING_PT,
    keepCorners: RING_KEEP_CORNERS,
    pack: RING_PACK,
    notes: RING_NOTES,
  },
  // TODO 4.11: the Lord of the Rings scroll showcase (see SCROLL above).
  lotrscroll: {
    colors: {
      ...perColor((k) => [layer(`${SCROLL}/${k === "c" ? "l" : k}.png`)]),
      a: [layer(`${SCROLL}/a.png`)],
    },
    plates: SCROLL_PT,
    pack: SCROLL_PACK,
    notes: SCROLL_NOTES,
  },
  // TODO 4.11 wave 2: the Murders at Karlov Manor dossier showcase (see
  // DOSSIER above) — and its ten two-colour pairs, lerped.
  dossier: {
    colors: {
      ...perColor((k) => [layer(dossierFile("", k))]),
      ...Object.fromEntries(
        TWO_COLOR_PAIRS.map((pair) => {
          const [a, b] = pairSides(pair);
          return [pair, [{ src: dossierFile("", a), right: dossierFile("", b), ramp: [...DOSSIER_PAIR_RAMP] }]];
        }),
      ),
    },
    plates: DOSSIER_PT,
    pack: DOSSIER_PACK,
    notes: DOSSIER_NOTES,
  },
  // TODO 4.11 wave 2: the Strixhaven Mystical Archive showcase (see MA above).
  mysticalarchive: {
    colors: {
      ...perColor((k) => [layer(maFrameFile(k))]),
      a: [layer(maFrameFile("a"))],
      ...Object.fromEntries(
        TWO_COLOR_PAIRS.map((pair) => [pair, [layer(maFrameFile("m")), layer(maFrameFile(pair[0]), MA_PINLINE), layer(maFrameFile(pair[1]), MA_PINLINE_RIGHT)]]),
      ),
    },
    plates: MA_PT,
    keepCorners: RING_KEEP_CORNERS,
    pack: MA_PACK,
    notes: MA_NOTES,
  },
  // TODO 4.11 wave 2: the Doctor Who TARDIS showcase (see TARDIS above) —
  // each master the frame and its brace, and the ten two-colour pairs.
  tardis: {
    colors: {
      ...perColor((k) => tardisMasterLayers(k)),
      ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, tardisPairLayers(pair)])),
    },
    plates: TARDIS_PT,
    pack: TARDIS_PACK,
    notes: TARDIS_NOTES,
  },
  // TODO 4.61: the Ravnica City showcase (see RAVNICA above) — the colour
  // frames under the gold parchment, the artifact frame `a`, and the ten
  // two-colour pairs, lerped; the plates the gold plate with each colour's
  // gems.
  ravnicacity: {
    colors: {
      ...perColor((k) => ravnicaMasterLayers(k)),
      a: ravnicaMasterLayers("a"),
      ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, ravnicaMasterLayers(pair)])),
    },
    plates: RAVNICA_PT,
    plateGems: RAVNICA_PLATE_GEMS,
    pack: RAVNICA_PACK,
    transforms: "native 1500x2100, no resample; each file toned as it loads (RAVNICA_SOURCE_TONES); corners rounded to the importer radius",
    notes: RAVNICA_NOTES,
  },
  // TODO 5.9 (one-faced): the Innistrad: Double Feature frame (see DBL
  // above) — the pack's colour frames whole, `a` and `c` its artifact frame.
  doublefeature: {
    colors: {
      ...perColor((k) => [layer(dblFrameFile(k === "c" ? "a" : k))]),
      a: [layer(dblFrameFile("a"))],
    },
    plates: DBL_PT,
    pack: DBL_PACK,
    notes: DBL_NOTES,
  },
  // …and its land frame: the grey stone, the tints, and the ten duals
  // through the pack's own masks.
  doublefeatureland: {
    colors: {
      ...perColor((k) => [layer(dblFrameFile(k === "c" ? "l" : `${k}l`))]),
      ...pairMasters("land", ["split"], (pair, dress, kind) => pairMasterLayers(pair, dress, kind, dblFrameFile, DBL_MASK)),
    },
    pack: DBL_PACK,
    notes: DBL_LAND_NOTES,
  },
  // TODO 4.67: the Modern Horizons 2 sketch showcase (see MH2 above) — the
  // pack's colour frames whole, `c` its artifact frame, and the two-colour
  // dresses (gold-split and hybrid) through the pack's masks.
  mh2sketch: {
    colors: {
      ...perColor((k) => [layer(mh2FrameFile(k))]),
      ...pairMasters("m15", ["split", "hybrid"], mh2PairLayers),
    },
    plates: MH2_PT,
    plateRims: MH2_PT_RIMS,
    pack: MH2_PACK,
    notes: MH2_NOTES,
  },
  // …and its artifact dress: the artifact frame's field under the colour's
  // bars and box (CC's coloured-artifact recipe), the gold-bar pairs.
  mh2sketchartifact: {
    colors: {
      c: [layer(mh2FrameFile("a"))],
      ...perColor((k) => mh2ColouredArtifact(k), WUBRGM),
      ...pairMasters("artifact", ["split"], mh2PairLayers),
    },
    plates: MH2_ARTIFACT_PT,
    plateRims: MH2_ARTIFACT_PT_RIMS,
    pack: MH2_PACK,
    notes: MH2_ARTIFACT_NOTES,
  },
  // TODO 4.11 wave 2: the Wilds of Eldraine Enchanting Tales showcase (see
  // ETALES above) — the pack's six frames, `c` the white one.
  enchantingtales: {
    colors: perColor((k) => [layer(etalesFile("", k))]),
    shift: ETALES_LOWER_RECUT,
    shiftOnOutput: true,
    solidRows: ETALES_SOLID_ROWS,
    keepCorners: ETALES_KEEP_CORNERS,
    plates: ETALES_PT,
    pack: ETALES_PACK,
    notes: ETALES_NOTES,
  },
  // TODO 4.11 wave 2: the Outlaws of Thunder Junction Breaking News showcase
  // (see BREAKING_NEWS above) — and its ten two-colour pairs, lerped.
  breakingnews: {
    colors: {
      ...perColor((k) => [layer(breakingNewsFile("", k))]),
      a: [layer(breakingNewsFile("", "a"))],
      ...Object.fromEntries(
        TWO_COLOR_PAIRS.map((pair) => {
          const [a, b] = pairSides(pair);
          return [pair, [{ src: breakingNewsFile("", a), right: breakingNewsFile("", b), ramp: [...BREAKING_NEWS_PAIR_RAMP] }]];
        }),
      ),
    },
    plates: BREAKING_NEWS_PT,
    keepCorners: BREAKING_NEWS_KEEP_CORNERS,
    pack: BREAKING_NEWS_PACK,
    notes: BREAKING_NEWS_NOTES,
  },
  m15: {
    colors: {
      ...perColor((k) => [layer(`${NEW}/${k}.png`)]),
      ...pairMasters("m15", ["split", "hybrid"]),
    },
    plates: REG_PT,
    notes: [
      "colourless = CC's see-through 'Eldrazi' frame (new/c.png): the M15 profile draws the art under the frame for 'c' (underFrameArt, TODO 4.17), like printed colourless Eldrazi (owner decision 2026-09-25)",
      `${PAIR_NOTE}. Gold-split <pair> = m.png with the split text box and pinline (FDN #122 / #123 / #115 / #651 / #126); hybrid <pair>-h = the two colours' frames split across the frame ramp, CC's grey land bars (l.png title + type), the split text box and pinline, drawn with the grey plate pt/c (TLA #212, TLA #223–252)`,
    ],
  },
  m15artifact: {
    colors: {
      c: [layer(`${NEW}/a.png`)],
      ...perColor((k) => colouredArtifact(`${NEW}/a.png`, `${NEW}/${k}.png`, M15_BASE_MASKS, M15_INTERIOR_MASKS), WUBRGM),
      ...pairMasters("artifact", ["split"]),
    },
    plates: ARTIFACT_PT,
    notes: [
      "coloured artifacts = artifact frame + border, colour pinline/title/type/text box through CC's masks",
      `${PAIR_NOTE}. <pair> = the artifact frame + border, GOLD title and type bars (m.png), the split text box and pinline, drawn with the gold plate pt/m (DFT #188–220 gearhulks, MH3 #195, EOE #223); no hybrid dress (no hybrid plate on this template yet: a hybrid artifact draws the gold-split master)`,
    ],
  },
  // TODO 4.5c: the Vehicle frame — Card Conjurer's own recipe for a type
  // line that says Vehicle (creator-23.js cardFrameProperties: frame 'V'
  // through the Frame and Border masks, the colour's — or the artifact's —
  // pinline, title bar, type bar and text box on top, pt 'V'): m15artifact's
  // recipe with the bronze 'Vehicle Frame' (new/v.png) where the silver
  // artifact frame is. A NEW template (docs/FRAMES.md "A template never
  // gains a kind"): no stored card sits on it.
  m15vehicle: {
    colors: {
      ...perColor((k) => colouredArtifact(`${NEW}/v.png`, `${NEW}/${k === "c" ? "a" : k}.png`, M15_BASE_MASKS, M15_INTERIOR_MASKS)),
      // The ten two-colour Vehicles (owner 2026-10-12; DFT #188–220, NEO
      // #231, MKM #215): m15artifact's pair recipe — gold title and type
      // bars, the text box and the pinline split between the two colours —
      // over the bronze frame.
      ...pairMasters("artifact", ["split"], (pair, dress, kind) => pairMasterLayers(pair, dress, kind, vehicleFrameFile)),
    },
    plates: VEHICLE_PT,
    plateTone: VEHICLE_PLATE_TONE,
    pack: "packM15RegularNew.js 'Vehicle Frame' + 'Vehicle Power/Toughness' (groupAccurate.js; creator-23.js cardFrameProperties draws a Vehicle this way)",
    notes: [
      "every key = the bronze 'Vehicle Frame' (new/v.png) through CC's Border and Frame masks, then the colour's pinline, title bar, type bar and text box through CC's masks (colourless: the artifact frame's silver, new/a.png; gold for two colours or more, new/m.png) — CC's recipe for a Vehicle, m15artifact's with v.png for a.png; as KLD #235, NEO #9, WAR #24, DFT #188 print",
      "plates = CC's one brown Vehicle plate (m15PTV.png, 381x209) under every colour key (pt/<k>.png, seven names, one image): a printed Vehicle's plate is brown whatever its colour; the profile draws WHITE digits on it",
      `the plate is TONED onto the prints (plateTone: luma x ${VEHICLE_PLATE_TONE.luma}, saturation x ${VEHICLE_PLATE_TONE.saturation} about each pixel's own luminance — hue kept, alpha untouched): CC's face reads 110/73/30, the prints' median 123/91/67 over 52 plain Vehicles (KLD 2016 - 2026); 116/89/64 after`,
      `${PAIR_NOTE}. <pair> = the bronze Vehicle frame + border, GOLD title and type bars (m.png), the split text box and pinline — m15artifact's pair recipe with v.png for a.png — drawn with the same brown plate (DFT #188-220, NEO #231, MKM #215); no hybrid dress`,
    ],
  },
  // TODO 4.7: the Nyx dress — the printed enchantment frame (Theros 2013 on
  // the 2003 frame; on the 2015 frame C15 2015 → today: every enchantment
  // creature and enchantment artifact, and since Foundations 2024 every
  // enchantment). Card Conjurer's 'Nyx (Theros)' of the accurate M15 pack:
  // seven whole masters at 2010 × 2814 whose title bar, type bar, text box,
  // pinline and border are the regular M15 masters' own pixels (mean
  // difference 0.00–0.20 inside each of CC's five masks, 46–62 inside the
  // Frame mask: only the frame field is redrawn, as a starfield). A NEW
  // template (docs/FRAMES.md "A template never gains a kind"): no stored
  // card sits on it.
  m15nyx: {
    colors: {
      ...perColor((k) => [layer(nyxFrameFile(k === "c" ? "a" : k))]),
      // The two-colour dresses, as m15's (TODO 4.6b): gold-split — the gold
      // starfield under the split text box and pinline (THB #220, NEO #225,
      // FRC #52) — and hybrid — the two colours' starfields split across the
      // frame ramp under CC's grey land bars (HOB #155, FRA #134).
      ...pairMasters("m15", ["split", "hybrid"], (pair, dress, kind) => pairMasterLayers(pair, dress, kind, nyxFrameFile)),
    },
    plates: NYX_PT,
    pack: "packM15NyxNew.js 'Nyx (Theros)' (groupAccurate.js)",
    notes: [
      "every colour key = Card Conjurer's whole Nyx master (new/nyx/<k>.png, 2010x2814), downscaled once: the regular M15 master of that letter with its frame field redrawn as a starfield — inside CC's Title, Type, Rules, Pinline and Border masks the two files differ by a mean 0.00-0.20 of 255, inside the Frame mask by 46-62 (measured on all seven, 2026-10-13)",
      "colourless = the pack's 'Artifact Frame' (new/nyx/a.png): the pack draws no see-through colourless starfield, and the two colourless prints on the plain 2015 frame (CLB #1 Faceless One, SOC #131 Eldrazi Conscription) wear a silver-grey starfield; no art under the frame",
      "an Enchantment Artifact wears its COLOUR's starfield, never an artifact frame with coloured bars: C15 #86 / A25 #42 / LCC #146 Bident of Thassa (blue), CP2 #5 Whip of Erebos (black), EOC #88 Hammer of Purphoros (red)",
      "plates = the regular M15 plates (the pack has none: the prints set the P/T on M15's own plate, with no star on it) — m15's seven images under pt/<k>.png; the colourless key keeps the grey m15PTC, which is the hybrid dress's plate too (CLB #1 Faceless One's plate face reads 206/202/202: m15PTC's 210/202/197, not the artifact plate's 203/214/221)",
      `${PAIR_NOTE}. Gold-split <pair> = the gold starfield master (nyx/m.png) with the split text box and pinline (THB #220, NEO #225, C20 #226, FRC #52); hybrid <pair>-h = the two colours' starfield masters split across the frame ramp, the regular pack's grey land bars (l.png title + type: the Nyx pack has no land file and its bars are the regular masters' own), the split text box and pinline (HOB #155, FRA #134, ECC #121)`,
    ],
  },
  // TODO 4.5e: the leveler frame (see LEVELER_MASK above). A NEW template:
  // no stored card sits on it.
  m15leveler: {
    colors: perColor(levelerLayers),
    workSize: LEVELER_WORK_SIZE,
    pack: LEVELER_PACK,
    notes: [
      "every key = the published recipe's M15 master — the accurate pack's new/<k>.png (colourless: the artifact frame, new/a.png), resampled once to 1500 x 2100 as its own master is — with the 'Levelers' pack's box drawn over it at the pack's native size through the pack's own masks: the three tone bands (text.svg), the pack's pinline beside the box's right edge only (pinline.svg within x 1380+, rows 1314-1936: M15's is 1-2 px narrower there, and the pack's box meets the pack's pinline), the two LEVEL arrows (levelMid.svg, levelBottom.svg) and the three-plate sheet (pt/<k>.png at the pack's bounds, 1136,1347 282x560 — no resample). Above the box every pixel is M15's: the title bar, the art window, the type bar, the frame field, the border",
      "measured on the 2015 printings first (DDP #3 #4 #5 #10, CMA #40 #121, MH1 #168, C21 #196, LCC #148, MB2 #23; design-backup/leveler/research): band edges 1512 / 1714 (the pack 1511.8 / 1716), plates within -2..+5 px of the pack's, arrows within -4..+2, band tones within 1-6 levels",
      "the blue arrows and plates, the white arrows and plates and the green first two plates toned onto the prints before the first tick (owner decision 6a, and Q11 for the white arrows and green plates: LEVELER_PRINT_TONES through LEVELER_SOURCE_TONES, recorded under sourceTones) — each multiplied by its gain through the pack's own arrow masks / per plate as the FILE is loaded; every other pixel of the pack as Card Conjurer drew it",
      "colourless = the artifact frame (new/a.png) with the pack's artifact box (a.png, pt/a.png): no leveler is printed colourless and the pack draws no see-through box; black, red, gold and the artifact frame have no 2015-frame print to check against (the owner's eye)",
      "no plate overlay: the plates are the master's pixels; the profile draws the digits on them (lib/cards/leveler-layout.ts)",
    ],
  },
  // TODO 4.25: the Universes Beyond frames — three NEW templates (no stored
  // card sits on them), m15 / m15artifact / m15land's recipes over the UB
  // pack's files.
  m15ub: {
    colors: {
      ...perColor((k) => (k === "c" ? UB_SEE_THROUGH_LAYERS : [layer(ubFrameFile(k))])),
      ...pairMasters("m15", ["split", "hybrid"], ubPairLayers),
    },
    plates: UB_PT,
    pack: UB_PACK,
    notes: [
      "w u b r g m = the pack's colour frames whole (new/ub/<k>.png), as m15's are new/<k>.png",
      "colourless (c) = the print's SEE-THROUGH frame (owner Round 57, decision 3; ACR #1, FIN #2, WHO #9 / #614): the pack lists a 'Colorless Frame' new/ub/c.png that is not in Card Conjurer's tree at this commit (404), so it is built from two of its drawings — the accurate pack's see-through colourless frame (new/c.png, m15/c's own file: every edge, rim, bevel and the alpha, value for value) with the OLDER Universes Beyond pack's see-through colourless frame (m15/ub/regular/c.png) as colour only through the accurate pack's Title, Type and Rules masks, paper onto paper only — weighted by that drawing's own luma AND by the luma of the accurate drawing below (each 0 at or below 150, whole from 190) and never where the older drawing is opaque (its rims): neither drawing's lines, rims or bevels are touched (the older pack's sit 1–5 px off the accurate geometry). The M15UB profile draws the art under the frame for 'c' (underFrameArt), as m15 does. Until 2026-10-14 this key was the pack's artifact frame, borrowed (never verified, no card on it)",
      "plates = the pack's own smooth plates (m15/ub/pt/<k>.png, 282x154, at M15's plate bounds); c = its grey 'Colorless' plate, which the hybrid dress draws too",
      UB_TONE_NOTE,
      `${UB_PAIR_NOTE}. Gold-split <pair> = m.png with the split text box and pinline (40K #104, LTR #287, PIP #210); hybrid <pair>-h = the two colours' frames split across the frame ramp, the pack's land-grey bars (l.png title + type), the split text box and pinline, drawn with the grey plate pt/c (ACR #55 / #60, PIP #212)`,
    ],
  },
  m15ubartifact: {
    colors: {
      c: [layer(`${UB}/a.png`)],
      ...perColor((k) => colouredArtifact(`${UB}/a.png`, `${UB}/${k}.png`, M15_BASE_MASKS, M15_INTERIOR_MASKS), WUBRGM),
      ...pairMasters("artifact", ["split"], ubPairLayers),
    },
    plates: UB_ARTIFACT_PT,
    pack: UB_PACK,
    notes: [
      "colourless = the pack's artifact frame whole (new/ub/a.png); coloured artifacts = that frame + border with the colour's pinline, title bar, type bar and text box through CC's accurate-M15 masks — m15artifact's recipe over the UB files (40K #25 / #54, FIN #23, PIP #538)",
      "plates = the pack's plates; c = its silver 'Artifact' plate (m15/ub/pt/a.png)",
      UB_TONE_NOTE,
      `${UB_PAIR_NOTE}. <pair> = the artifact frame + border, GOLD title and type bars (m.png), the split text box and pinline, drawn with the gold plate pt/m (40K #106 / #110, WHO #119, PIP #211); no hybrid dress`,
    ],
  },
  // TODO 4.25 follow-up (owner approval 2026-12-07): the Universes Beyond
  // Vehicle — m15vehicle's recipe (Card Conjurer's own for a type line that
  // says Vehicle: frame 'V' through the Frame and Border masks, the
  // colour's — or the artifact's — pinline, title bar, type bar and text
  // box on top, pt 'V') over the UB pack's files. A NEW template: no stored
  // card sits on it.
  m15ubvehicle: {
    colors: {
      ...perColor((k) => colouredArtifact(UB_VEHICLE_FRAME_FILE, `${UB}/${k === "c" ? "a" : k}.png`, M15_BASE_MASKS, M15_INTERIOR_MASKS)),
      ...pairMasters("artifact", ["split"], (pair, dress, kind) => pairMasterLayers(pair, dress, kind, ubVehicleFrameFile)),
    },
    plates: UB_VEHICLE_PT,
    plateTone: UB_VEHICLE_PLATE_TONE,
    pack: `${UB_PACK}; its 'Vehicle Frame' + 'Vehicle Power/Toughness' (creator-23.js cardFrameProperties draws a Vehicle this way)`,
    notes: [
      "every key = the pack's bronze 'Vehicle Frame' (new/ub/v.png) through CC's Border and Frame masks, then the colour's pinline, title bar, type bar and text box through CC's accurate-M15 masks (colourless: the pack's artifact frame, new/ub/a.png; gold for two colours or more, new/ub/m.png) — m15vehicle's recipe over the UB files, m15ubartifact's with v.png for a.png",
      "plates = the pack's one brown Vehicle plate (m15/ub/pt/v.png, 282x154) under every colour key (pt/<k>.png, seven names, one image), as m15vehicle draws m15PTV under every key; the profile draws WHITE digits on it",
      `the plate is TONED onto the prints (plateTone: luma x ${UB_VEHICLE_PLATE_TONE.luma}, saturation x ${UB_VEHICLE_PLATE_TONE.saturation} about each pixel's own luminance — hue kept, alpha untouched): CC's face reads 73/43/21, the prints' median 92/58/37 over 27 digital printings (WHO, PIP, ACR, FIN, FIC, LTR); 90/59/35 after`,
      "measured 2026-12-06 against the 44 plain printings (median |ΔRGB| over the master's opaque, non-black pixels, the plate drawn, best offset within ±3 px): 5.3–17 on the digital printings and 10–26 on 40K's scans, against m15vehicle's 13.3–40 — closer on 40 of 44 (the other four are scans: 40K #158★ / #162★, PF23 #4, PFIN #60s); the bronze rims 4.3–10.7 against m15vehicle's 22.7–26 on the digital printings",
      UB_TONE_NOTE,
      `${UB_PAIR_NOTE}. <pair> = the bronze Vehicle frame + border, GOLD title and type bars (m.png), the split text box and pinline — m15ubartifact's pair recipe with v.png for a.png — drawn with the same brown plate (ACR #58 Jackdaw); no hybrid dress`,
    ],
  },
  m15ubland: {
    colors: {
      ...perColor((k) => [layer(k === "c" ? `${UB}/l.png` : `${UB}/l${k}.png`)]),
      ...pairMasters("land", ["split"], ubPairLayers),
    },
    pack: UB_PACK,
    notes: [
      "colourless land = the pack's land frame new/ub/l.png; a coloured land its tinted one (new/ub/l<k>.png; gold lm for three colours or more)",
      UB_TONE_NOTE,
      `${UB_PAIR_NOTE}. <pair> = the land frame l.png with the split text box and pinline in the two land tints, as 40K #268, PIP #297 and LTR #258 print`,
      "no plates of its own: a land creature draws the UB spell frame's plates (the profile's plateAssetPathTemplate)",
    ],
  },
  m15land: {
    colors: {
      ...perColor((k) => [layer(k === "c" ? `${NEW}/l.png` : `${NEW}/l${k}.png`)]),
      ...pairMasters("land", ["split"]),
    },
    notes: [
      "colourless land = CC's land frame new/l.png",
      `${PAIR_NOTE}. <pair> = CC's land frame l.png (grey frame and bars) with the split text box and pinline in the two land tints (new/l<k>.png), as MKM #259–271 and LTR #258 print`,
    ],
  },
  // 4.6f (wave 2c): the ten white-bar pair masters (snowPairLayers) beside
  // the seven monos; the legendary crown is the standard band over them
  // (M15_CROWN on the m15snow entry, keyMap c → a: no new objects).
  m15snow: {
    colors: {
      ...perColor((k) => [layer(k === "c" ? `${SNOW}/a.png` : `${SNOW}/${k}.png`)]),
      ...pairMasters("snow", ["split"], snowPairLayers),
    },
    plates: ARTIFACT_PT,
    notes: [
      "colourless snow = CC's snow artifact frame (colourless snow nonland prints are artifacts)",
      `${SNOW_PAIR_NOTE}. <pair> = the snow gold frame m.png whole (the gold body KHM #224 / #223 / #230 print) with the split text box, WHITE title and type bars — the pack's white frame w.png through CC's Title and Type masks, warmed a quarter of the way to the gold bar (m.png at ${Math.round(SNOW_PAIR_BAR_GOLD_SHARE * 100)}% through the same masks: the prints' bars are the whitest of KHM's but for w's, with a faint warm cast; owner round 20: white bars) — and the split pinline, drawn with the gold plate pt/m as the prints are; no hybrid dress (no hybrid snow print exists)`,
    ],
  },
  m15snowland: {
    colors: {
      ...perColor((k) => [layer(k === "c" ? `${SNOW}/l.png` : `${SNOW}/l${k}.png`)]),
      ...pairMasters("snowland", ["split"], snowPairLayers),
    },
    notes: [
      `${SNOW_PAIR_NOTE}. <pair> = CC's snow land frame l.png (the grey body and neutral white bars every KHM snow land prints) with the split text box and pinline in the two snow land tints (snow/l<k>.png), as the ten KHM snow duals #248–274 print`,
    ],
  },
  m15devoid: {
    // Every CC devoid frame is see-through (text box alpha ~179): the
    // M15DEVOID profile draws the art under the whole frame (4.17).
    colors: perColor((k) => [
      layer(k === "c" ? `${NEW}/c.png` : `${DEVOID}/m15DevoidFrame${k.toUpperCase()}.png`),
    ]),
    plates: perColor(() => `${DEVOID}/m15DevoidPT.png`),
    notes: [
      "see-through frames: the art runs under the whole frame (underFrameArt)",
      "true colourless = the colourless 'Eldrazi' frame; devoid colours keep their pinline",
    ],
  },
  m15pw: {
    colors: {
      ...perColor((k) => [layer(`${PW}/planeswalkerFrame${k === "c" ? "A" : k.toUpperCase()}.png`)]),
      // The walker pairs (the prerequisite of TODO 5.13g): the gold-split
      // and hybrid dresses over the pack's own masks (walkerPairLayers).
      ...pairMasters("m15pw", ["split", "hybrid"], (pair, dress) => walkerPairLayers(pair, dress)),
    },
    // CC draws the ability stripes BEFORE the frame, so the shield its
    // masters paint sits on top of them. Ours are an overlay above the frame
    // and washed the shield out (owner review 2026-09-25), so each master's
    // shield is cut out through CC's loyalty mask and drawn again as the
    // loyalty plate, above the stripes — the pair masters' too (their own
    // rim under its edge: FrameProfile.pairPlates).
    shield: { mask: "img/frames/planeswalker/maskLoyalty.png", box: SHIELD_BOX },
    notes: [
      "colourless planeswalker = CC's artifact planeswalker frame",
      "the loyalty shield is the master's own pixels cut out through CC's maskLoyalty.png (loyalty/<colour>.png), drawn above the ability stripes",
      WALKER_PAIR_NOTE,
    ],
  },
  // TODO 4.7's tall walker (4.7-tall; the prerequisite of 5.13f): Card
  // Conjurer's 'Tall' planeswalker pack — m15pw's drawing with the type bar
  // and the ability window's top 138 px higher, for four printed ability
  // rows or more (TALL_WALKER_SHIFT_PCT). The regular box's twin: the rows
  // pick it (lib/cards/walker-row-twins.ts WALKER_ROW_TWINS), never a pick.
  m15pwtall: {
    colors: perColor((k) => [layer(`${PW_TALL}/planeswalkerTall${k === "c" ? "A" : k.toUpperCase()}.png`)]),
    // As on m15pw: CC draws the ability stripes before the frame, so each
    // master's shield is cut out and drawn again above them.
    shield: { mask: "img/frames/planeswalker/maskLoyalty.png", box: SHIELD_BOX },
    pack: PW_TALL_PACK,
    transforms: "native 1500x2100, pixels copied 1:1 (no resample), corners rounded to the importer radius; the loyalty shield cut out through maskLoyalty.png",
    notes: [
      "the bordered tall planeswalker (four printed ability rows or more): the pack's frames whole, as m15pw's are the 'Regular' pack's — on w u b r g m the title bar (rows 0–231, within 4 levels), the shield (within 9 levels on 0.06 % of its box) and the foot and bottom bar (from row 1928, within 2) are the regular pack's; the type bar and the ability window's top 138 px higher, the side field between them re-drawn",
      "measured on 26 mono / colourless / three-colour tall prints (2014–2026, Scryfall PNGs at 1500x2100, the type-bar band's edge profile cross-correlated with the master's): the type bar sits −4 … +3 px from print (median −1), the same rows on every colour",
      "colourless planeswalker = CC's artifact planeswalker frame (planeswalkerTallA.png), see-through like m15pw's c (body α ≈ 166, the type bar α ≈ 191): the art runs under the whole frame for c, as on m15pw. It is a cooler silver than the regular pack's (the bottom bar 181/187/199 against 182/182/182; the title bar up to 59 levels apart) — the pack's own, kept (TDM #1 and DFT #231 print the cooler bars)",
      "the pack's 'Land Frame' (planeswalkerTallL.png) is not listed by the pack and not imported: no land walker prints on it",
      "the loyalty shield is the master's own pixels cut out through CC's maskLoyalty.png (loyalty/<colour>.png), drawn above the ability stripes, as on m15pw",
    ],
  },
  // TODO 4.5b b2's extended-art planeswalker: Card Conjurer's 'Extended
  // Art' planeswalker pack (BoxTopper) — m15pw's drawing with the art run
  // to the side edges and the title and type bars see-through over it.
  // Owner 2026-09-29: follow the pack and the prints (PUMA #U2 Karn, #U10
  // Liliana) — the colourless key is the pack's 'Colorless Frame' (l.png).
  extendedartpw: {
    colors: perColor((k) => [layer(`${PW_EXTENDED}/${k === "c" ? "l" : k}.png`)]),
    // As on m15pw: CC draws the ability stripes before the frame, so each
    // master's shield is cut out and drawn again above them.
    shield: { mask: "img/frames/planeswalker/maskLoyalty.png", box: SHIELD_BOX },
    masterPass: (master, width, height) => sealExtendedPwSeams(master, width, height),
    pack: PW_EXTENDED_PACK,
    transforms: "native 1500x2100, pixels copied 1:1 (no resample), the seams sealed outside the art slot's rows, corners rounded to the importer radius; the loyalty shield cut out through maskLoyalty.png",
    notes: [
      "the extended-art planeswalker (PUMA #U2 Karn Liberated and #U10 Liliana of the Veil, the only two extended-art walker printings Scryfall lists, 2026-12-20): the pack's frames whole — m15pw's geometry (against the 'Regular' pack's masters: the bottom bar from row 1996 identical, the shield's box within 8 levels on 99.25 % of its pixels, the box's foot from row 1841 on 99.58 %) with the art window open to the side edges between the title bar's border (row 222) and the type bar (row 1175), and the title bar (rows 77–191) and the type bar (rows 1175–1314) see-through over the art",
      "colourless planeswalker = the pack's 'Colorless Frame' (l.png; owner 2026-09-29: Karn Liberated is colourless, not an artifact): an OPAQUE rim, so no art runs under the frame for c. The pack's 'Artifact Frame' (a.png: a see-through silver rim, α 197) is not imported",
      "the loyalty shield is the master's own pixels cut out through CC's maskLoyalty.png (loyalty/<colour>.png), drawn above the ability stripes, as on m15pw",
      EXTENDED_PW_SEAM_NOTE,
    ],
  },
  m15token: {
    colors: {
      ...perColor((k) => [layer(`${TOKEN}/${k}.png`)], WUBRGM),
      // Printed colourless creature tokens (BFZ Eldrazi Scion, MH1
      // Shapeshifter, WAR Spirit) have a SEE-THROUGH grey frame with the art
      // running under it. CC's bordered token pack has no such frame, so it
      // is a PipGlyph composite of CC's silver token frame: opaque border,
      // black title bar and window pinline, translucent frame + type bar.
      c: [
        layer(`${TOKEN}/a.png`, `${REG}/m15MaskBorder.png`),
        layer(`${TOKEN}/a.png`, `${TOKEN}/frame.svg`, 0.35),
        layer(`${TOKEN}/a.png`, "img/frames/token/tokenMaskTextlessType.png", 0.8),
        layer(`${TOKEN}/a.png`, `${REG}/m15MaskTitle.png`),
        layer(`${TOKEN}/a.png`, `${TOKEN}/pinline.svg`),
      ],
    },
    recut: TOKEN_TEXTLESS_RECUT,
    pack: TOKEN_TEXTLESS_PACK,
    transforms: textlessRecutTransform(TOKEN_TEXTLESS_RECUT),
    notes: [
      "source: CC 'Textless (Bordered M15)' — its geometry matches the M15TOKEN profile (art 12.5–81.3 %, type bar ~82 %)",
      "colourless creature token = PipGlyph composite: CC's silver token frame at 35 % (frame) / 80 % (type bar) opacity over the art, like printed BFZ/MH1/WAR colourless tokens (owner decision 2026-09-25)",
      "re-cut onto the prints (TODO 4.49, owner decision 2026-09-29): the window's bottom edge, the type pill and its shadow 8 px lower, as the fifteen 2014–19 textless pins print them; PipGlyph composite of CC pixels",
    ],
  },
  m15tokenartifact: {
    colors: {
      c: [layer(`${TOKEN}/a.png`)],
      ...perColor((k) => colouredArtifact(`${TOKEN}/a.png`, `${TOKEN}/${k}.png`, TOKEN_BASE_MASKS, TOKEN_INTERIOR_MASKS), WUBRGM),
    },
    recut: TOKEN_TEXTLESS_RECUT,
    pack: TOKEN_TEXTLESS_PACK,
    transforms: textlessRecutTransform(TOKEN_TEXTLESS_RECUT),
    notes: [
      "coloured artifact tokens = artifact token frame, colour pinline/title/type through CC's token masks",
      "re-cut onto the prints like m15token (TODO 4.49, owner decision 2026-09-29)",
    ],
  },
  // TODO 4.49 (b) — the 2014–19 arch token with a text box (CC 'Regular
  // (Bordered M15)'), re-cut onto the prints (TOKEN_REGULAR_RECUT).
  m15tokentext: {
    colors: {
      ...perColor((k) => [layer(`${TOKEN_REG}/${k}.png`)], WUBRGM),
      // Built like m15token's `c`: printed colourless text-box tokens (BFZ /
      // OGW Eldrazi Scion) are see-through over the art, the box too.
      c: [
        layer(`${TOKEN_REG}/a.png`, `${REG}/m15MaskBorder.png`),
        layer(`${TOKEN_REG}/a.png`, `${TOKEN_REG}/frame.svg`, 0.35),
        layer(`${TOKEN_REG}/a.png`, "img/frames/token/tokenMaskRegularType.png", 0.8),
        layer(`${TOKEN_REG}/a.png`, TOKEN_REG_RULES_MASK, 0.8),
        layer(`${TOKEN_REG}/a.png`, `${REG}/m15MaskTitle.png`),
        layer(`${TOKEN_REG}/a.png`, `${TOKEN_REG}/pinline.svg`),
      ],
    },
    recut: TOKEN_REGULAR_RECUT,
    pack: "packTokenRegularM15.js 'Regular (Bordered M15)'",
    transforms: recutTransform(TOKEN_REGULAR_RECUT),
    notes: [
      "source: CC 'Regular (Bordered M15)' — the arch token with a cream type pill and a text box, re-cut onto the prints (TODO 4.49 (b)): CC's lower band sits ~3 %H above TXLN #10, TDOM #2, TM19 #1 and TC17 #9",
      "colourless = PipGlyph composite like m15token's: CC's silver token frame at 35 % (frame) / 80 % (type pill and text box) opacity over the art, as BFZ #2 / OGW #1 Eldrazi Scion print",
    ],
  },
  // Its artifact dress (4.48's model, owner 2026-09-29: artifact tokens get
  // their own templates), mirroring m15tokenartifact.
  m15tokenartifacttext: {
    colors: {
      c: [layer(`${TOKEN_REG}/a.png`)],
      ...perColor(
        (k) => colouredArtifact(`${TOKEN_REG}/a.png`, `${TOKEN_REG}/${k}.png`, TOKEN_REG_BASE_MASKS, TOKEN_REG_INTERIOR_MASKS),
        WUBRGM,
      ),
    },
    recut: TOKEN_REGULAR_RECUT,
    pack: "packTokenRegularM15.js 'Regular (Bordered M15)'",
    transforms: recutTransform(TOKEN_REGULAR_RECUT),
    notes: [
      "source: CC 'Regular (Bordered M15)' Artifact Frame (a.png), re-cut onto the prints like m15tokentext (TODO 4.49 (b))",
      "coloured artifact tokens = the silver token frame + border and box, the colour through CC's Title, Type and Pinline masks (TC16 #9, TC18 #8 Thopter print a blue pinline and pill on the silver frame and box)",
    ],
  },
  // TODO 4.48 — the full-art token design (M20 → today), three printed
  // heights: textless (re-cut onto the prints), the regular box (CC
  // 'Short') and the tall box.
  m20token: m20TokenTemplate("textless", false),
  m20tokentext: m20TokenTemplate("short", false),
  m20tokentall: m20TokenTemplate("tall", false),
  // TODO 4.50 — their artifact templates (owner 2026-09-29: artifact tokens
  // get their own templates, picked from the Artifact type word).
  m20tokenartifact: m20TokenTemplate("textless", true),
  m20tokenartifacttext: m20TokenTemplate("short", true),
  m20tokenartifacttall: m20TokenTemplate("tall", true),
  // 4.32 — the standard borderless frame (2019+): art to the card edge.
  // 4.6f (wave 2a) adds the floating legendary crown as `<key>-legendary`
  // masters and the ten pinline-split pair masters (borderlessMasters).
  m15borderless: {
    colors: borderlessMasters(
      (k) => k,
      (k) => k,
      ["split", "hybrid"],
    ),
    plates: BORDERLESS_PT,
    pack: "packBorderless.js 'Borderless (Alt)' (groupShowcase-5.js:49) + the floating crown of packM15LegendCrownsFloating.js (4.6f)",
    transforms:
      "native 1500x2100, pixels copied 1:1 (no resample), corners rounded to the importer radius; a -legendary master erases CC's strip and draws the outline and the floating crown at CC's bounds, 1:1; a pair master draws the pinline region as the two frames lerped across the untilted pinline ramp (4.6f)",
    notes: [
      "colourless = CC's see-through colourless frame (m15GenericShowcaseFrameC.png): the art runs under the frame, as on m15 'c' (4.17)",
      "colourless P/T plate = the pack's 'Colorless Power/Toughness' pt/l.png (the unlisted pt/c.png is not used)",
      "CC's 'Land Frame' (m15GenericShowcaseFrameL.png) is not imported here: it is 4.34's m15borderlessland",
      ...BORDERLESS_ANATOMY_NOTES,
    ],
  },
  // 4.32 — its artifact skin, mirroring m15artifact. 4.6f: the same crowned
  // twins and pairs; its colourless crown is CC's artifact crown (A).
  m15borderlessartifact: {
    colors: borderlessMasters(
      // A coloured artifact wears the colour frame (see notes).
      (k) => (k === "c" ? "a" : k),
      (k) => (k === "c" ? "a" : k),
      ["split"],
    ),
    plates: { ...BORDERLESS_PT, c: `${BORDERLESS}/pt/a.png` },
    pack: "packBorderless.js 'Borderless (Alt)' (groupShowcase-5.js:49) + the floating crown of packM15LegendCrownsFloating.js (4.6f)",
    transforms:
      "native 1500x2100, pixels copied 1:1 (no resample), corners rounded to the importer radius; a -legendary master erases CC's strip and draws the outline and the floating crown at CC's bounds, 1:1; a pair master draws the pinline region as the two frames lerped across the untilted pinline ramp (4.6f)",
    notes: [
      "colourless artifact = CC's 'Artifact Frame' (m15GenericShowcaseFrameA.png) with the 'Artifact Power/Toughness' plate pt/a.png",
      "coloured artifacts = the colour frame, whole (same bytes as m15borderless). 4.16's recipe (artifact frame + border, colour interior) keeps the ARTIFACT frame only where the colour doesn't draw: the frame body and the border. A full-bleed frame has no frame body, and the Border region (bottom bar + fins) of the Artifact frame matches every colour's (premultiplied; measured 2026-09-26). Drawn through the pack's masks it would only add damage: a partial-alpha seam row at 92.76-92.81 % H between the Pinline and Border masks, and the bars' outer bevel (0.13 % of the frame's alpha lies outside the five masks)",
      ...BORDERLESS_ANATOMY_NOTES,
      "colourless artifact crown = CC's 'Artifact Legend Crown' (m15CrownAFloating.png) on the artifact frame; the coloured and pair masters are the same bytes as m15borderless's",
    ],
  },
  // TODO 4.37 — the borderless frame's LIGHT box (borderlessLightLayers):
  // the 'Borderless' pack's white structure, the colour on the pinline.
  m15borderlesslight: {
    colors: perColor((k) => borderlessLightLayers(k)),
    plates: BORDERLESS_LIGHT_PT,
    pack: "packGenericShowcase.js 'Borderless' (groupShowcase-5.js:48) + the colourless pinline of packBorderless.js 'Borderless (Alt)' (groupShowcase-5.js:49)",
    transforms:
      "native 1500x2100, pixels copied 1:1 (no resample); the pack's 'White Frame' whole, then the key's frame of the same pack through the pack's Pinline mask (c: 'Borderless (Alt)''s colourless frame); corners rounded to the importer radius",
    notes: [
      "the print's light borderless look (TODO 4.37, 2026-11-30): the light double-faced fronts SLD #722 (u), #1155 (g), #1156 (w), #1157 (b) and the ZNR / KHM pathways set the light fill on every colour — the black card's bars and box as light as the white one's — the colour on the pinline alone; CC's own per-colour tints (a saturated blue, a dark black) match no light print",
      "the light fill toned onto print (owner decision 2026-12-01; BORDERLESS_LIGHT_PRINT_TONES through BORDERLESS_LIGHT_SOURCE_TONES, recorded under sourceTones): the white structure's title bar, type bar and text box — one white, 252, 254, 255 — multiplied by a per-channel gain to 203, 211, 231 through the regular M15 pack's Title, Type and Rules masks as the FILE is loaded, and the box's alpha 191 → 226 (each pixel's transparency × 0.453; the bars' α 230 as drawn), so every master and the holofoil notch cut from them carry the same pixels. One least-squares fit over the four light double-faced fronts of one drop (Nana Qi & GodMachine, 2023-05-08: SLD #722, #1155, #1156, #1157; Scryfall's scans), each region against the art beside it, rms 7.7 levels; the 2026 one-faced light run (SLD #2387–#2391, #7080) fits the same alphas (type bar 0.90, box 0.885) in a warm cream (box 226 / 219 / 203) — the tint is the drop's, this frame takes the double-faced fronts'",
      "the pack's eight frames share 'Borderless (Alt)''s geometry and Pinline mask; W U B R G M draw every ring row on the white frame's rows (its 'Artifact Frame' A is one row lower, and is not used)",
      "colourless = a documented stand-in: the pack lists no colourless frame and no light colourless print is known; the white structure with 'Borderless (Alt)''s see-through colourless frame's grey pinline (192/191/188, on the same rows)",
      "gold (m) = the pack's 'Multicolored Frame' pinline on the white structure — no light gold print is known either",
      "red = the pack's own pinline (201/71/37; 'Borderless (Alt)''s is 239/56/39): the light red prints (Cragcrown / Needleverge Pathway ZNR #287 / #288, SLU #16 / #19) read 204–245 / 67–88 / 42–60 on the title bar's ring, nearer the pack's; the other keys' pinlines are the same in both packs",
      "P/T plate = CC's regular 'Artifact Power/Toughness' m15PTA.png (m15artifact's c) under every key, drawn at M15's plate box: the prints' light plates read one light silver on every colour (SLD #722 / #1155–1157), at M15's place",
      "no crowned twins and no pair masters: no light-box print wears a crown or a two-colour pinline (Scryfall 2026-11-30)",
    ],
  },
  // 4.34 — the borderless nonbasic land: the colour on the title bar, the
  // type bar AND the text box (borderlessLandLayers). 4.56 adds the ten
  // two-colour pair masters from the same function (borderlessLandPairs).
  m15borderlessland: {
    colors: {
      ...perColor((k) => {
        const letter = borderlessLandLetter(k);
        return borderlessLandLayers({ frame: letter, box: letter, pinline: letter });
      }),
      ...borderlessLandPairs(),
    },
    pack: "packBorderless.js 'Borderless (Alt)' (groupShowcase-5.js:49) + the text-box structure of packGenericShowcase.js 'Borderless' (groupShowcase-5.js:48)",
    transforms: `native 1500x2100, no resample; a PipGlyph composite of the packs' pixels: the colour's frame whole, its title bar moved down ${BORDERLESS_TITLE_TO_TYPE_DY} px onto the type bar (replacing it through CC's Type mask), genericShowcase's neutral text box re-tinted to the colour's title-bar tint (the flat pixel at (${BORDERLESS_TINT_POINT.x}, ${BORDERLESS_TINT_POINT.y})) at its own alpha (replacing the dark box through CC's Rules mask), the pinline through the pack's Pinline mask on top; a pair master draws the box and the pinline as its two colours' lerped across the untilted ${rampName(PAIR_RAMPS.borderlessLand)} (4.56); corners rounded to the importer radius`,
    notes: [
      "the print's land look (2026-09-29, 50+ borderless land printings): title bar, type bar and text box all wear the colour's title-bar tint; a borderless spell tints only its title bar (m15borderless)",
      "colourless = CC's 'Land Frame' (m15GenericShowcaseFrameL.png): grey bars and box, the land's brown-grey pinline (the prints' #a5988a on CMM #663 / FRA #379), never the see-through 'Colorless Frame'",
      "m = the three-and-more-colour land (gold bars, box and pinline: CMM #659, SNC #291); two-colour lands print grey L bars with a split pinline and box — the pair masters below",
      `two-colour pair masters <pair>.png (TODO 4.56): the same function with the grey 'Land Frame' L for the frame (its title bar, the type bar moved from it, the bottom bar and fins) and the pair's two letters for the box and the pinline — the box structure re-tinted to each colour's title-bar tint and the two colours' frames through the pack's Pinline mask, each pair blended across ONE UNTILTED ramp ${PAIR_RAMPS.borderlessLand[0]}→${PAIR_RAMPS.borderlessLand[1]} %W by a premultiplied lerp (scripts/lib/pair-ramp.mjs), first canonical colour on the left; measured on the 119 two-colour borderless lands that print the tinted look (MID #281, OTJ #304, the RVR shocks, the MKM surveil lands, CLU …; Scryfall 2026-10-06): the rings read 41.3 / 50.2 / 58.9 %W and the box's top band 40.9 / 49.8 / 59.0 at 10 / 50 / 90 %, the bars the colourless land's grey`,
      "no P/T plates of its own: a land creature prints on m15borderless's plates (the profile's plateAssetPathTemplate)",
    ],
  },
  // 4.33 — the light borderless planeswalker (3 ability rows).
  m15borderlesspw: {
    colors: {
      ...perColor((k) => [layer(`${PW_BORDERLESS}/${k}.png`)], WUBRGM),
      // Gold = the prints' pale cream faces (PW_GOLD_FACE; see notes).
      m: goldWalker(PW_BORDERLESS, PW_TYPE_MASK),
      // No colourless frame in the pack: `c` is its 'Artifact Frame', a
      // see-through frame (bars α 0.75, rim α 0.92), its alpha lifted so the
      // rim is opaque (PW_COLOURLESS_RIM_GAIN; see notes).
      c: [lifted(`${PW_BORDERLESS}/a.png`, PW_COLOURLESS_RIM_GAIN)],
    },
    shield: { mask: PW_LOYALTY_MASK, box: SHIELD_BOX },
    pack: PW_BORDERLESS_PACK,
    transforms: "native 1500x2100, pixels copied 1:1 (no resample), corners rounded to the importer radius; the loyalty shield cut out through maskLoyalty.png",
    notes: [
      "colourless = the pack's 'Artifact Frame' (borderless/a.png): the pack lists no colourless frame. It is the colourless look — the tall pack's 'Colorless Frame' rim is the same colour (197/203/217), and Ugin M21 #279 and Karn DMU #372 print its see-through grey bars (Karn's stained glass shows through them); the tall pack's own 'Artifact Frame' is a different, white-rimmed one",
      "colourless rim made opaque: the frame's alpha × 255/234 (clamped at 1) takes the rim (α 234) and its join with the bottom bar to 1, as the tall pack's Colorless rim and both prints have it, and the see-through bars from α 0.75 to 0.82 (the tall pack's colourless bars are 0.85). As shipped, the rim's lower edge (1922–1957 px) runs past the art slot, so the card root's #101015 showed through it (7.6), and the bottom bar band was α 0.92–0.96 there (7.7)",
      "gold (m) = MATCHED TO THE PRINTS (owner round 15, 2026-09-29): the pack's 'Multicolored Frame' with its title and type faces recoloured by the pack's 'White Frame' through CC's Title and Type masks at 90 %, weighted by the white face's luminance from 235 (its grey veins: the gold shows) to 250 (PW_GOLD_FACE), fitted to the prints. The 13 exact mono-gold borderless walker prints (BLC #100, IKO #278, MED #GR4/#WS6/#WS8, FRC #1, MH2 #304/#305, SLC #2017, SLD #1184/#1246/#1421, SPG #14; 26 bars; Scryfall scans registered on the gold rims, text left out) print pale cream faces veined with the gold: mean 221/201/160, luma 202 per bar (168–235, interquartile 189–212), red − blue 60 (interquartile 44–78). Ours: 219/204/163, luma 204, red − blue 56. CC's flat tan was 205/182/125, luma 183, red − blue 80. Rims, window, shield, bottom bar and alpha are the m frame's",
      "the pack's 'Land Frame' (borderless/l.png) is not imported: no land walker prints on it",
      "the loyalty shield is the master's own pixels cut out through CC's maskLoyalty.png (loyalty/<colour>.png), drawn above the ability stripes, as on m15pw",
    ],
  },
  // 4.33 — its tall twin (4 ability rows), auto-picked by the row count.
  m15borderlesspwtall: {
    colors: {
      ...perColor((k) => [layer(`${PW_TALL_BORDERLESS}/${k}.png`)]),
      // Gold = the prints' pale cream faces (PW_GOLD_FACE; see notes); the
      // tall pack's see-through faces (α 0.85) keep their alpha.
      m: goldWalker(PW_TALL_BORDERLESS, PW_TALL_TYPE_MASK),
    },
    shield: { mask: PW_LOYALTY_MASK, box: SHIELD_BOX },
    pack: PW_TALL_BORDERLESS_PACK,
    transforms: "native 1500x2100, pixels copied 1:1 (no resample), corners rounded to the importer radius; the loyalty shield cut out through maskLoyalty.png",
    notes: [
      "colourless = the pack's own 'Colorless Frame' (tallBorderless/c.png)",
      "gold (m) = MATCHED TO THE PRINTS (owner round 15, 2026-09-29): the pack's 'Multicolored Frame' with its title and type faces recoloured by the pack's 'White Frame' through CC's Title and Type masks at 90 %, weighted by the white face's luminance from 235 (its grey veins: the gold shows) to 250 (PW_GOLD_FACE), fitted to the prints. The 13 exact mono-gold borderless walker prints (BLC #100, IKO #278, MED #GR4/#WS6/#WS8, FRC #1, MH2 #304/#305, SLC #2017, SLD #1184/#1246/#1421, SPG #14; 26 bars; Scryfall scans registered on the gold rims, text left out) print pale cream faces veined with the gold: mean 221/201/160, luma 202 per bar (168–235, interquartile 189–212), red − blue 60 (interquartile 44–78). Ours: 219/204/163, luma 204, red − blue 56. CC's flat tan was 205/182/125, luma 183, red − blue 80. Rims, window, shield, bottom bar and alpha are the m frame's (its see-through faces stay α 0.85)",
      "the pack's 'Artifact Frame' (tallBorderless/a.png) and 'Land Frame' (tallBorderless/l.png) are not imported: no artifact or land walker dress",
      "the loyalty shield is the master's own pixels cut out through CC's maskLoyalty.png (loyalty/<colour>.png), drawn above the ability stripes, as on m15pw",
    ],
  },
  // TODO 4.7 (wave 1, owner Q6 2026-10-13): the extended-art frame
  // re-sourced from Card Conjurer's accurate 'Extended Art Frames' pack
  // (EXTENDED_ART_PACK; it replaces the 744 px MSE masters that
  // scripts/build-variation-frames.mjs upscaled into git). Each master is
  // the pack's whole file, downscaled once — no border is added: the prints
  // run the art to the card's side edges between the title bar and the type
  // bar (EXTENDED_ART_EDGES in lib/frames/edge-contract.ts).
  extendedart: {
    colors: {
      ...perColor((k) => [layer(extendedFrameFile(k))]),
      // The colourless ARTIFACT's master (FrameProfile.artifactMasterKeys
      // { c: "a" }): the pack's silver 'Artifact Frame'. `c` itself is the
      // see-through 'Eldrazi Frame' a colourless non-artifact prints.
      a: [layer(extendedFrameFile("a"))],
      ...pairMasters("m15", ["split", "hybrid"], extendedPairLayers),
    },
    pack: EXTENDED_ART_PACK,
    notes: EXTENDED_ART_NOTES,
  },
  // The extended-art LAND frame (TODO 4.7, owner Round 63 2026-10-14): the
  // same pack's land frames — the grey frame and bars of `l` with the box
  // and title bar in the land tints of `l<k>` — as m15land is M15's. A land
  // on extended art prints these (FDN #487, NEO #501–505, MSC #470); on the
  // spell masters a colourless land showed its art through the see-through
  // `c` frame.
  extendedartland: {
    colors: {
      ...perColor((k) => [layer(extendedFrameFile(k === "c" ? "l" : `${k}l`))]),
      ...pairMasters("land", ["split"], extendedPairLayers),
    },
    pack: EXTENDED_ART_PACK,
    notes: EXTENDED_ART_LAND_NOTES,
  },
  // TODO 4.25: the Universes Beyond EXTENDED-ART frames — two NEW templates
  // (no stored card sits on them), extendedart / extendedartland's recipes
  // over the Universes Beyond extended pack (UB_EXTENDED; 1500 × 2100
  // native, no resample). The plates are m15ub's (the pack draws the same
  // `m15/ub/pt` files): no objects of their own.
  extendedartub: {
    colors: {
      ...perColor((k) => [layer(ubExtendedFrameFile(k))]),
      ...pairMasters("m15", ["split", "hybrid"], ubExtendedPairLayers),
    },
    masterPass: (master, width, height) => sealUbExtendedSeams(master, width, height),
    plates: UB_EXTENDED_PT,
    pack: UB_EXTENDED_PACK,
    notes: [
      "the Universes Beyond extended-art frame (TODO 4.25, owner 2026-11-25): w u b r g m = the pack's colour frames whole (m15/ub/extended/<k>.png), native 1500x2100 — the prints (WHO, PIP, FIN, FIC, LTR, LTC, ACR, 2023–25) register on them within ±3 px",
      "colourless (c) = the pack's 'Artifact Frame' (m15/ub/extended/a.png): the pack lists no colourless frame; a colourless ARTIFACT prints it (FIC #228, ACR #307, PIP #1015, WHO #1071). The three colourless NON-artifact printings (FIN #421, WHO #923 / #332) print a see-through frame, not built: their import keeps its landing",
      "a coloured artifact prints the artifact frame's silver field with the colour's bars and box (PIP #921, WHO #1065): not built — the frame paints the colour's master, as extendedart does, and the import keeps its landing",
      "plates = the pack's own (`m15/ub/pt/<k>.png`, drawn at M15's plate bounds): w u b r g m and the grey 'Colorless' plate c — the hybrid dress's (PIP #1003 / #475) — as m15ub's, and the silver 'Artifact' plate under a: the plate a colourless card paints here (FrameProfile.colorlessPlateKey), the `c` master being the artifact frame — WHO #1071 Solemn Simulacrum's plate face reads 197,209,216 / 205,215,221 (the median of its light pixels left / right of the digits, at HD), a bake on the artifact plate 191,207,220 / 201,214,222, on the grey one 216,209,201 / 232,227,221",
      UB_EXTENDED_TONE_NOTE,
      UB_EXTENDED_SEAM_NOTE,
      `${UB_EXTENDED_PAIR_NOTE}. Gold-split <pair> = m.png whole with the split text box and pinline (ACR #166 Assassin's Trophy, PIP #1007 Wake the Past, LTR #782, WHO #1069: gold bars, the pinline in the two colours); hybrid <pair>-h = the two colour frames split across the frame ramp under the pack's grey l.png title and type bars, the split box and pinline, drawn with the grey plate (PIP #1003 / #475 Biomass Mutation)`,
    ],
  },
  // TODO 4.72: extended art in the Nyx and snow dresses — two NEW templates
  // (no stored card sits on them), extendedart's master of each letter
  // recoloured in the dress's regions (see EXTENDED_NYX above). The plates
  // are M15's / m15snow's: no objects of their own.
  extendedartnyx: {
    colors: {
      ...perColor((k) => extendedNyxLayers(k === "c" ? "a" : k)),
      ...pairMasters("m15", ["split"], extendedNyxPairLayers),
    },
    pack: EXTENDED_NYX_PACK,
    notes: EXTENDED_NYX_NOTES,
  },
  extendedartsnow: {
    colors: perColor((k) => extendedSnowLayers(k === "c" ? "a" : k)),
    pack: EXTENDED_SNOW_PACK,
    notes: EXTENDED_SNOW_NOTES,
  },
  extendedartubland: {
    colors: {
      ...perColor((k) => [layer(ubExtendedFrameFile(k === "c" ? "l" : `${k}l`))]),
      ...pairMasters("land", ["split"], ubExtendedPairLayers),
    },
    masterPass: (master, width, height) => sealUbExtendedSeams(master, width, height),
    pack: UB_EXTENDED_PACK,
    notes: [
      "the Universes Beyond extended-art LAND frame (TODO 4.25): the pack's land frames whole, native 1500x2100 — c = the grey 'Land Frame' l.png (PIP #1054 Treasure Vault, WHO #1124 War Room, PIP #1034 Scavenger Grounds: 12 lands with no colour); w u b r g = the tinted ones, named letter first (wl.png … gl.png: PIP #1055 Windbrisk Heights, WHO #1054 Trenzalore Clocktower, LTC #160 The Black Gate); gold m = ml.png, the any-colour land (WHO #1084 / PIP #1023 Exotic Orchard, PIP #1039 Spire of Industry, WHO #1053 Gallifrey Council Chamber)",
      UB_EXTENDED_TONE_NOTE,
      UB_EXTENDED_SEAM_NOTE,
      `${UB_EXTENDED_PAIR_NOTE}. <pair> = the grey land frame l.png whole with the text box and pinline in the two land tints (<a>l.png / <b>l.png), first canonical colour on the left — 180 of the pack's 214 land printings are two-colour lands (PIP #1049–1056, WHO #1118–1125: the grey bars, the split box)`,
      "no plates of its own: a land creature draws m15ub's (the profile's plateAssetPathTemplate; c = the grey 'Colorless' plate, the colourless land's)",
    ],
  },
  // The extended-art Universes Beyond VEHICLE (the 4.25 follow-up's
  // leftover, 2026-12-10): m15ubvehicle's recipe — Card Conjurer's own for a
  // type line that says Vehicle (frame 'V' through the Border and Frame
  // masks, the colour's — or the artifact's — rules, title, type and
  // pinline on top) — over the Universes Beyond EXTENDED pack's files and
  // masks. A NEW template: no stored card sits on it. Its plates are
  // m15ubvehicle's (the pack draws the same `m15/ub/pt/v.png`, toned the
  // same): no objects of their own.
  extendedartubvehicle: {
    colors: {
      ...perColor((k) => UB_EXTENDED_VEHICLE.layers(ubExtendedFrameFile(k === "c" ? "a" : k))),
      ...pairMasters("artifact", ["split"], UB_EXTENDED_VEHICLE.pairLayers),
    },
    masterPass: (master, width, height) => sealUbExtendedSeams(master, width, height),
    pack: `${UB_EXTENDED_PACK}; its 'Vehicle Frame' (m15/ub/extended/v.png — creator-23.js cardFrameProperties draws a Vehicle this way)`,
    notes: [
      "every key = the pack's bronze 'Vehicle Frame' (m15/ub/extended/v.png) WHOLE, then the colour's rules box, title bar, type bar and pinline REPLACING it through the pack's Rules, Title, Type and Pinline masks (UB_EXTENDED_MASK: the regular M15 pack's, its 'Super' Pinline) — colourless: the pack's artifact frame (a.png), as extendedartub's c; m15ubvehicle's recipe over the extended files, native 1500x2100",
      "the frame drawn WHOLE, not through the Border and Frame masks as Card Conjurer draws it: their union leaves out the REGULAR art window, into which the extended files paint the title bar's and the type bar's shade over the art (rows 176–240 and 1150–1318) — through the masks that shade was lost and the masks' meeting edges left ≈18,000 pixels part-transparent; and the colour's regions REPLACE the frame's (replacing), since the extended type bar is see-through black (α 118–212) that doubled when drawn over the frame's own — so each master is extendedartub's of the same key everywhere but the bronze frame field",
      UB_EXTENDED_TONE_NOTE,
      UB_EXTENDED_SEAM_NOTE,
      `${UB_EXTENDED_PAIR_NOTE}. <pair> = the bronze Vehicle frame + border, GOLD title and type bars (m.png), the split text box and pinline — m15ubvehicle's pair recipe over the extended files (ACR #167 Jackdaw); no hybrid dress`,
      "no plates of its own: the profile draws m15ubvehicle's toned brown plate (/frames/m15ubvehicle/pt, the same m15/ub/pt/v.png under every key) with white digits",
    ],
  },
  // The extended-art VEHICLE in the regular dress (TODO 4.5f's first
  // bullet, owner approval 2026-12-10; #906's owner question 2): the
  // extended-art Universes Beyond Vehicle's recipe (extendedVehicleRecipe)
  // over the regular extended pack — extendedart's files and masks, its
  // bronze 'Vehicle Frame' (new/extended/v.png). A NEW template: no stored
  // card sits on it. Its plates are m15vehicle's (the prints set the P/T on
  // the same brown plate, toned the same): no objects of their own.
  extendedartvehicle: {
    colors: {
      ...perColor((k) => EXTENDED_VEHICLE.layers(extendedFrameFile(k === "c" ? "a" : k))),
      ...pairMasters("artifact", ["split"], EXTENDED_VEHICLE.pairLayers),
    },
    pack: `${EXTENDED_ART_PACK}; its 'Vehicle Frame' (new/extended/v.png — creator-23.js cardFrameProperties draws a Vehicle this way)`,
    notes: [
      "every key = the pack's bronze 'Vehicle Frame' (new/extended/v.png) WHOLE, then the colour's rules box, title bar, type bar and pinline REPLACING it through the pack's Rules, Title, Type and Pinline masks (EXTENDED_MASK: the accurate M15 pack's, the extended pack's own Pinline) — colourless: the pack's silver artifact frame (a.png), the master extendedart's colourless artifact paints; extendedartubvehicle's recipe (extendedVehicleRecipe) over the regular extended files, downscaled once from 2010x2814",
      "the frame drawn WHOLE, not through the Border and Frame masks as Card Conjurer draws it: their union leaves out the REGULAR art window, into which the extended files paint the title bar's and the type bar's shade over the art — and the colour's regions REPLACE the frame's (replacing), since the extended type bar is see-through black that doubles when drawn over the frame's own — so each master is extendedart's of the same key everywhere but the bronze frame field",
      `two-colour pair masters: 4.6b's ARTIFACT recipe (twoColorRecipe kind 'artifact'; the untilted ramps of scripts/lib/pair-ramp.mjs) over the pack's own files through its own masks (EXTENDED_MASK). <pair> = the bronze Vehicle frame + border, GOLD title and type bars (m.png), the split text box and pinline — m15vehicle's pair recipe over the extended files (NEC #76 Shorikai w|u, LCI #384 The Belligerent u|r, MKM #417 Kylox's Voltstrider u|r); no hybrid dress`,
      "no plates of its own: the profile draws m15vehicle's toned brown plate (/frames/m15vehicle/pt, CC's m15PTV under every key, VEHICLE_PLATE_TONE) with white digits",
    ],
  },
  // TODO 4.35 / 4.42 (owner Q6 2026-10-13): the textless pair re-sourced
  // from Card Conjurer's 'Magic Fest Promos' (TEXTLESS_PROMO_PACK) — the
  // black-bordered textless promos' look the MSE masters drew softly. One
  // set of masters for both templates; the land's colourless key is the
  // pack's brown land rim, the spell's the silver one.
  m15textless: {
    colors: {
      ...perColor((k) => [layer(textlessPromoFile(k === "c" ? "a" : k))]),
    },
    pack: TEXTLESS_PROMO_PACK,
    transforms: "native 1500x2100, the frame image copied 1:1 (no resample), corners cut at the importer radius",
    notes: TEXTLESS_PROMO_NOTES("colourless = the pack's silver 'Artifact Frame' (a.png): every colourless textless promo wears the silver rim, artifact or not (PF26 #1 Wayfarer's Bauble, SLD #2783 Sol Ring, SCH #32 Void Winnower, SLP #52 Kozilek's Command)"),
  },
  m15textlessland: {
    colors: {
      ...perColor((k) => [layer(textlessPromoFile(k === "c" ? "l" : k))]),
    },
    pack: TEXTLESS_PROMO_PACK,
    transforms: "native 1500x2100, the frame image copied 1:1 (no resample), corners cut at the importer radius",
    notes: TEXTLESS_PROMO_NOTES("colourless = the pack's brown 'Colorless Frame' (l.png), the land rim (PF23 #3 Reliquary Tower, PW25 #17 Command Tower)"),
  },
  // TODO 4.37 (owner approval 2026-12-01): the BORDERLESS textless frame — a
  // NEW template (no stored card sits on it). Per key, three layers in CC's
  // order at the pack's native 1500 × 2100: the frame whole, its rows
  // 237–1947 erased with CC's own erase (the pack's type bar, the strip
  // under it and the fins), and the frame again moved down 1644 px — its
  // title bar drawn as the type bar where the prints draw it (nothing else
  // of the frame's top 456 rows is painted). Then the bars' face toned onto
  // the prints' dark (the masterPass). scripts/lib/borderless-textless.mjs.
  m15borderlesstextless: {
    colors: perColor((k) => [
      layer(textlessShowcaseFile(k)),
      erasing("img/black.png", BORDERLESS_TEXTLESS_ERASE),
      { ...layer(textlessShowcaseFile(k)), dy: BORDERLESS_TEXTLESS_TYPE_DY },
    ]),
    pack: BORDERLESS_TEXTLESS_PACK,
    transforms: `native 1500x2100, no resample; the frame's rows ${BORDERLESS_TEXTLESS_ERASE_ROWS[0]}–${BORDERLESS_TEXTLESS_ERASE_ROWS[1] - 1} erased (CC's erase: img/black.png at bounds, destination-out) and the frame drawn again ${BORDERLESS_TEXTLESS_TYPE_DY} px lower (its title bar as the type bar, whole rows, byte for byte), then the bars' face toned (the master pass); corners cut at the importer radius`,
    masterPass: toneBorderlessTextlessBars,
    masterPassNotes: BORDERLESS_TEXTLESS_PASS_NOTE,
    notes: BORDERLESS_TEXTLESS_NOTES,
  },
  // TODO 4.11 (wave 1): the Expedition lands — the 2020 ZNE look on the
  // existing template (a correction) and the 2015 EXP look as a template of
  // its own (an addition). See EXPEDITION_ZNR above.
  expeditionland: {
    colors: perColor((k) => [layer(expeditionZnrFile(k))]),
    // The title block 4 px up, the lower block 11 px down, onto the ZNE
    // prints (EXPEDITION_ZNR_RECUT); the EXPEDITIONLAND profile rides it.
    shift: EXPEDITION_ZNR_RECUT,
    pack: EXPEDITION_ZNR_PACK,
    transforms: `${EXPEDITION_TRANSFORM}; then two blocks moved onto the ZNE prints through the flat rows between them (shift: rows 60–729 4 px up, rows 777–1938 11 px down — whole rows, byte for byte)`,
    notes: EXPEDITION_ZNR_NOTES,
  },
  expeditionlandbfz: {
    colors: {
      ...perColor(
        (k) => [lifted(expeditionBfzFile("l"), EXPEDITION_BFZ_PANEL_GAIN), layer(expeditionBfzFile(k), EXPEDITION_BFZ_PINLINE_MASK)],
        ["w", "u", "b", "r", "g"],
      ),
      c: [lifted(expeditionBfzFile("l"), EXPEDITION_BFZ_PANEL_GAIN)],
      m: [lifted(expeditionBfzFile("m"), EXPEDITION_BFZ_PANEL_GAIN)],
    },
    pack: EXPEDITION_BFZ_PACK,
    transforms: `${EXPEDITION_TRANSFORM}; the frame's alpha lifted ×166/128 (the rules panel α 128 → 166, onto the prints' ~0.65)`,
    notes: EXPEDITION_BFZ_NOTES,
  },
  // 4.39 — the black-bordered full-art basic (P23+ left-medallion design).
  m15fullartland: {
    colors: perColor((k) => [layer(basics2022Frame(k))]),
    symbols: BASICS_2022_SYMBOLS,
    pack: "packTextlessBasics2022.js 'Fullart Basics (2022)' (groupTextless-4.js:5)",
    transforms: "native 1500x2100, the full frame image copied 1:1 (no resample), corners rounded to the importer radius; symbol discs native 168x168",
    notes: [
      "the full composite: the pack's frame image with its black ring (Pinline, Title, Type and Border all drawn)",
      "colourless (Wastes) = the pack's 'Colorless Frame' l.png + the colourless disc sc.png: no left-medallion Wastes was ever printed (owner visual sign-off before it is verified)",
      "m = the pack's 'Multicolored Frame' m.png, built so the key has a master; no multicolour basic exists, so no symbol disc and never offered",
    ],
  },
  // 4.39 — the borderless full-art basic: the same composite minus the ring
  // (owner decision 4.35(a): fullartland stays borderless; light bars).
  fullartland: {
    colors: perColor((k) => [outside(basics2022Frame(k), BASICS_2022_BORDER_MASK)]),
    symbols: BASICS_2022_SYMBOLS,
    pack: "packTextlessBasics2022.js 'Fullart Basics (2022)' (groupTextless-4.js:5)",
    transforms: "native 1500x2100, no resample; the frame image with its Border mask's coverage erased (alpha - mask alpha, floored at 0: the ring's anti-aliased inner edge leaves no residue), corners rounded to the importer radius; symbol discs native 168x168",
    notes: [
      "re-sourced from CC (4.39): replaces the 744 px MSE magic-m15-full-art-basic-land-symbol composite that scripts/build-variation-frames.mjs upscaled",
      "borderless = m15fullartland without the Border mask (owner decision 4.35(a)); the bars keep their bevels and drop shadows",
      "light bars, as on the 263 bordered printings (owner decision 2026-09-26): FRA #382–396 print dark bars and resolve nearest",
      "colourless (Wastes) = the pack's 'Colorless Frame' l.png + the colourless disc sc.png (owner visual sign-off before it is verified)",
      "m = the pack's 'Multicolored Frame' m.png, built so the key keeps a master (the MSE build dressed m as colourless); no multicolour basic exists, so no symbol disc and never offered",
    ],
  },
  // 4.40 — the Zendikar-style full-art basic: the stone ring, the split
  // type bar and its centred medallion (BFZ, OGW, AKH, HOU, ZNR).
  m15fullartlandzen: {
    colors: perColor((k) => [
      { ...layer(olderBasicFrame(ZEN_BASICS, k)), barRecut: true },
      { ...replacing(olderBasicFrame(ZEN_BASICS, "c"), ZEN_BASICS_FRAME_MASK), maskBarRecut: true },
    ]),
    barRecut: ZEN_BASIC_RECUT,
    symbols: ZEN_BASICS_SYMBOLS,
    symbolShading: { w: WHITE_MEDALLION_SYMBOL },
    pack: "packZendikarBasic-1.js 'Fullart Basics (ZEN)' (groupTextless-4.js:7)",
    transforms: "native 1500x2100, no resample; the colour's frame with its type bar moved onto the prints (ZEN_BASIC_RECUT), the 'Colorless Frame' stone laid over the frame field through the pack's Frame mask (moved with the bar), corners rounded to the importer radius; medallion symbols rasterised from the pack's 600x600 SVGs",
    notes: [
      "the stone ring: every print of the look wears the SAME brown stone round the window whatever its colour (BFZ #250 / #255 / #260 / #265 / #270, OGW #183, AKH, HOU, ZNR); the pack paints each colour's own frame texture there, so every key takes the pack's 'Colorless Frame' (l.png) stone through its Frame mask — Card Conjurer's own pixels, the tone checked against the prints in the PR's sheet",
      "the type bar moved 7 px down onto the 52 prints (ZEN_BASIC_RECUT): the title bar, the window, the medallion and the border were the pack's within 1 px; the medallion is drawn back over the moved bar from the pack's own pixels",
      "colourless (Wastes, OGW #183 / #184) = the pack's 'Colorless Frame' l.png + the colourless medallion symbol sc.svg",
      "m = the pack's 'Multicolored Frame' m.png, built so the key has a master; no multicolour basic exists, so no symbol and never offered",
      "MH1's snow basics (#250–254) print this design with snow-covered bars (CC textless/snowBasics, whose masters paint their symbol into the medallion): nearest on this frame, not imported here",
    ],
  },
  // 4.40 — the plain-ring full-art basic (SNC): the same bars, the art under
  // a white ring.
  m15fullartlandsnc: {
    colors: perColor((k) => [{ ...layer(olderBasicFrame(SNC_BASICS, k)), barRecut: true }]),
    barRecut: SNC_BASIC_RECUT,
    symbols: ZEN_BASICS_SYMBOLS,
    symbolShading: { w: WHITE_MEDALLION_SYMBOL },
    pack: "packTextlessBasicsSNC.js 'Fullart Basics (SNC)' (groupTextless-4.js:5)",
    transforms: "native 1500x2100, no resample; the colour's frame with its type bar and medallion moved onto the prints (SNC_BASIC_RECUT), corners rounded to the importer radius; medallion symbols rasterised from the ZEN pack's 600x600 SVGs (the SNC pack names the same files)",
    notes: [
      "the bar moved 13 px up and the medallion 18 px up onto SNC #272–281 (SNC_BASIC_RECUT); the medallion's old place below the bar is cleared to the art (α 0), as the pack leaves it beside",
      "BRO #278–287 is another look (no ring round the window, the bars lower): nearest on this frame",
      "colourless = the pack's 'Colorless Frame' l.png (no SNC Wastes was printed); m = the pack's 'Multicolored Frame', never offered",
    ],
  },
  // 4.25 / 4.39 — the Universes Beyond full-art basic: the 2022 design in
  // the Universes Beyond bars (LTR, PIP, ACR, FIN, FIC, REX, SLD), its
  // triangle stamp the m15fullartlandubholostamp notch.
  m15fullartlandub: {
    colors: perColor((k) => [layer(ubBasicsFrame(k))]),
    symbols: BASICS_2022_SYMBOLS,
    pack: "packTextlessBasics2022UB.js 'Fullart Basics (Universes Beyond)' (groupTextless-4.js:4)",
    transforms:
      "native 1500x2100, the full frame image copied 1:1 (no resample), toned onto the prints as the file is loaded (UB_BASIC_PRINT_TONES), corners rounded to the importer radius; symbol discs native 168x168 (the 2022 pack's s?.png, which this pack names)",
    notes: [
      "the full composite: the pack's frame image (Pinline, Title, Type and Border all drawn) — its alpha the 2022 pack's value for value, so the art window, the bars and the disc are m15fullartland's geometry; the prints (LTR, PIP, ACR, FIN, REX, SLD) register on it as FDN's 2022 printings do: no re-cut",
      "toned onto the prints before the first tick (UB_BASIC_PRINT_TONES through UB_BASIC_SOURCE_TONES, recorded under sourceTones): the title bar's blue, green and land grey as the bordered Universes Beyond family's (the same paint in the file), and every colour's type bar and disc face, which the pack paints lighter than its title bar where every print darkens it — each multiplied by its gain through the pack's own Title and Type masks as the FILE is loaded; the white, black and red title bars, the pinline and the border as Card Conjurer drew them",
      "colourless (Wastes, FIN #309 / SLD #795★) = the pack's 'Colorless Frame' l.png + the colourless disc sc.png",
      "m = the pack's 'Multicolored Frame' m.png, untoned, built so the key has a master; no multicolour basic exists, so no symbol disc and never offered",
      "the triangle stamp is the m15fullartlandubholostamp notch (UB_BASIC_NOTCH: the pack's 'Gray Holo Stamp' piece, its capture blacked out, the Universes Beyond hole cut), drawn by the profile's holoStamp overlay; the pack's 'Gold Holo Stamp' (a rare's, SLD #1939–1943) is a capture too and is not read",
      "SLD #448–452, #704–706 and #1088–1092 print the Universes Beyond bars with NO disc — another design: nearest on this frame's landing",
    ],
  },
  // 4.41 — the plain-bar full-art basic: the title bar and a "Basic Land —
  // Plains" bar, no symbol (THB, 2XM, DMU, SPM, SOS, PLG25).
  m15fullartlandthb: {
    colors: perColor((k) => [layer(olderBasicFrame(THB_BASICS, k))]),
    pack: "packTextlessBasics.js 'Fullart Basics (THB)' (groupTextless-4.js:6)",
    transforms: "native 1500x2100, the full frame image copied 1:1 (no resample), corners rounded to the importer radius",
    notes: [
      "the pack's geometry is the prints' (31 printings, 2026-10-14): type bar inner top 1778 / 1779 (range 1776–1782), bottom 1906 / 1906, title bar 104 / 104 and 232 / 235 — no re-cut",
      "colourless = the pack's 'Colorless Frame' l.png (no plain-bar Wastes was printed; PLG25 #2's 'Basic Land' prints the white frame); the pack's 'Artifact Frame' a.png is not imported; m = the 'Multicolored Frame', never offered",
    ],
  },
  // TODO 4.11 (wave 1): the Zendikar Rising hedron showcase — see the
  // ZNR_* block above.
  fullart: {
    colors: perColor((k) => znrMasterLayers(k)),
    plates: ZNR_PT,
    notch: ZNR_NOTCH,
    pack: ZNR_PACK,
    transforms:
      "native 1500x2100, no resample: the colour's frame whole and its title pill's ends at CC's bounds (1:1); then the stamp notch split off (ZNR_NOTCH: the master written with the straight bar under the box, the arch, its bevel and the oval as the piece holostamp/<key>.png, 220x125 at 640, 1880, the oval cut clear); corners rounded to the importer radius",
    notes: [
      "w u b r g m = the pack's colour frames whole (m15ZendikarRisingFrame<K>.png) with the colour's 'Title' pill ends on top; c = its see-through 'Colorless Frame' (FrameC; not 'Colorless Frame (2)', CAlt, whose only difference is a see-through notch) with the colourless title ends — the art runs under the whole frame on every key (the profile's art slot is CC's art bounds 4/2.86/92x86.48 %, the box and the V translucent)",
      "the pack's 'Artifact Frame' and 'Land Frame' (and their title, crown and plate) are not imported: no ZNR showcase printing is colourless, and the template has no artifact or land master (a colourless artifact draws c, as the MSE masters did)",
      "plates (pt/<k>.png, native 282x154 at M15's plate bounds) = the pack's own for w, b, m and c (m15ZendikarRisingPT<K>.png) and the 'Nickname' pack's for u, r and g (m15NicknamePT<K>.png), as the pack lists them; the profile prints dark digits on the light w / m / c plates and white ones on the rest, as ZNR #290–313 print them",
      "the holofoil stamp: CC paints the arched rim and a hologram oval on every key; the prints arch only a rare's or mythic's box (commons and uncommons run the rim straight). So each master is written plain and the arch is its own piece — see ZNR_NOTCH; the piece's oval is cut clear and our oval art drawn over it",
      "the source has never been in git: the MSE zendikar masters it replaces (public/frames/fullart, built by scripts/build-variation-frames.mjs) were deleted with this recipe",
    ],
  },
  // 4.52 — the emblem (M20 design, today's look). CR 114: an emblem has no
  // colour, and every printed one is on this silver frame whatever the
  // planeswalker's colour; the emblem kind forces colourless, so `c` is
  // the one key with a reference. The other six keys are the same master,
  // built so each key has one (the 7-master contract every template ships:
  // a stray coloured card on the frame still draws it); never offered.
  emblem: {
    colors: perColor(() => [layer(EMBLEM)]),
    bridge: EMBLEM_RAY_BRIDGE,
    tones: EMBLEM_TONES,
    pack: "packEmblem.js 'Planeswalker Emblems'",
    transforms: emblemTransform(EMBLEM_RAY_BRIDGE, EMBLEM_TONES),
    notes: [
      "source: CC 'Planeswalker Emblems' (packEmblem.js), the M20 design: the source's name in the dark title bar, a silver frame with the art in a planeswalker-spark cut-out, a type bar reading \"Emblem\", a light text box (TFDN #24 / #25, TBLB #30, TDSK #17, TFRA #16)",
      "every colour key = the same silver master (CR 114: an emblem is colourless; the emblem kind forces c). w/u/b/r/g/m are built so each key has a master and are never offered",
      "the spark's tail through the type bar and the text box is CC's own 80 % white (alpha 204) over the art, as the prints show the art faintly there",
      "the name pill's body is toned onto the prints (EMBLEM_NAME_PILL_TONE): CC's pack draws frame.png alone, and its pill is a light gradient (median luma 90 over the name band) where the six M20-design prints print a dark one (52); the gain by distance from the pill's centre is a least-squares fit on the prints, and the body is made opaque as printed",
      "the frame's silver closes over the top of the spark's centre ray (EMBLEM_RAY_BRIDGE, owner decision 2026-09-29): the art window is Scryfall's art_crop box at the prints' scale (from 250.4 px), where the prints' ray runs on up to the bar with art in it; the ray ends at 251 px, its tip drawn with the profile of its own right edge, and the bar's shadow and the silver run across",
      "the silver (EMBLEM_SILVER_TONE), the type pill (EMBLEM_TYPE_PILL_TONE) and the text box (EMBLEM_TEXT_BOX_TONE) are toned onto the six prints (owner decision 2026-09-29): CC's read 10–32 luma over the prints' median by region; gains fitted on the prints; the spark's tail keeps its alpha; the light rims keep CC's tone",
      "the silver is fitted on each side separately (owner decision 2026-09-29, round 12b): CC lights its silver evenly, the prints do not (beside the spark's base 113–122 on the left, 178–187 on the right; CC 160 and 179), so the gain runs on the signed offset from the centre and by row, each half on its own knots, joined across the centre without a seam, each region's median per side on the prints'",
    ],
  },
  // 4.21a — the Kamigawa flip layout on the M15 frame (C18 #134 Budoka
  // Gardener, CM2 #71 Nezumi Graverobber: the only M15-frame flip prints).
  flip: {
    colors: perColor((k) => [layer(`${FLIP}/${k}.png`)]),
    ptCut: { image: FLIP_PT_IMAGES, bounds: FLIP_PT_BOUNDS, masks: FLIP_PT_MASKS, boxes: FLIP_PT_BOXES },
    recutUp: FLIP_LOWER_RECUT,
    pack: "packFlip.js 'Flip'",
    transforms: `${flipLowerRecutTransform(FLIP_LOWER_RECUT)}; P/T plates: the pack's two-plate image drawn at its bounds (56/478 px, 1:1) and cut through the Top PT / Bottom PT masks into each plate's box, native size`,
    notes: [
      "source: CC 'Flip' (packFlip.js): the top creature's name bar, text box and type bar, the shared art window, the upside-down bottom creature's type bar, text box and name bar — replaces the MSE magic-m15-flip composite (build-flip-frame.mjs), which sat 30–80 px low from the title bar down against C18 #134 and CM2 #71",
      "the lower half re-cut onto the prints (TODO 4.21a follow-up, layout v39; owner decision 2026-10-02): CC drew the bottom half as the top half turned, and C18 #134 / CM2 #71 are not that symmetric — the window's inner line and the upside-down type bar's dark top band print 7 px higher than CC's, the bar's bottom outline and the text box's top edge 5 px higher, the upside-down name bar where CC has it; two pieces move up (FLIP_LOWER_RECUT), split inside the bar's flat bevel plateau, every row above 1283 and from 1500 on CC's byte for byte; the top half, the cost and the P/T plates are untouched",
      "colourless = CC's see-through 'Colorless Frame' (flip/c.png): the FLIP profile draws the art under the frame for 'c' (underFrameArt on UNDER_FRAME_RECT, layout v35's rect; owner decision 2026-09-29), as m15/c does; never offered until a print exists",
      "P/T plates (owner decision 2026-09-29, a correction): CC's <k>pt.png holds both plates — the top creature's upright, the bottom creature's upside-down — drawn at packFlip.js's bounds and cut through the pack's Top PT / Bottom PT masks (the card's halves) into pt/<k>-top.png and pt/<k>-bottom.png; a plate draws only when its half has a P/T, as on M15; cpt.png is the 'Colorless Power/Toughness' plate",
      "no crown: the legendary bottom halves of C18 #134 and CM2 #71 print none",
    ],
  },
  // 4.21a — the Eldraine adventure frame: M15's bars and window over the
  // open storybook (ELD #115 Bonecrusher Giant and every ELD / WOE / MKM
  // adventure print).
  adventure: {
    colors: {
      ...perColor((k) => [layer(`${ADVENTURE}/${k}.png`)], WUBRGM),
      c: [layer(`${ADVENTURE}/a.png`)],
      // TODO 4.6f: the two-colour pair masters, both dresses (adventurePairLayers).
      ...pairMasters("m15", ["split", "hybrid"], (pair, dress) => adventurePairLayers(pair, dress)),
    },
    pack: "packAdventure.js 'Adventure'",
    transforms: NATIVE_1500,
    // TODO 4.26: the spell's page in its own colour — pieces cut from the
    // published masters through CC's bookLeft mask (ADVENTURE_PAGE_CUT).
    page: ADVENTURE_PAGE_CUT,
    notes: [
      "source: CC 'Adventure' (packAdventure.js): the M15 frame with the storybook's two pages — replaces the MSE composite (build-adventure-frame.mjs: the MSE m15 master + double_page + null_page), whose window ran 10 / 6 px narrow and whose paper was re-drawn",
      "colourless = CC's 'Artifact Frame' (adventure/a.png; the pack has no other colourless frame): colourless adventures ARE printed — the artifacts HOB #170 / #174 / #176 and FIN's Towns #283–293 — and `adventure/c` is verified on production (supabase/seed.sql lists adventure in all seven keys; corrected 2026-10-22, 4.26 — the 4.21a note said no colourless adventure was printed and the key would never be ticked); a colourless creature with a coloured spell draws the spell's page over it (HOB #170: `page/w` over `adventure/c`, TODO 4.26)",
      "P/T plate = M15's (m15/pt/<k>.png): the pack draws CC's m15PT<K>.png at M15's bounds, so the ADVENTURE profile keeps M15's plate and box",
      "the book masks are not published: bookLeft cuts the spell's PAGE pieces (TODO 4.26, page/<key>.png — the published masters' left page through its alpha, drawn by the partPage overlay slot where the spell's colour differs from the creature's: WOE #221 a red page beside a black frame); bookLeftMulticolor (a two-colour page) is read by nothing, as no print shows a pair page beside a creature of other colours; bookLeft and bookRight split the two pages of the pair masters (TODO 4.6f, below)",
      ADVENTURE_PAIR_NOTE,
      "the legendary crown (TODO 4.6f): the adventurecrown overlay — our m15crown band with its arms' last rows faded (scripts/build-adventure-crown.mjs), the pack's title bar sitting on M15's rows (the bar's top outline rows 100–103 on both, its bottom 1 px higher here) while its pinline is the regular pack's other tone on w, b, r, g, m and c",
    ],
  },
  // 4.17f — the Theros Beyond Death constellation showcase (template `nyx`,
  // THB #258–268), re-sourced from Card Conjurer's 'Nyx Showcase': the MSE
  // masters' drawing on the regular M15 pack's geometry, whose type bar and
  // text box sit on print where MSE's sat 4–6 px low (see NYX_SHOWCASE).
  nyx: {
    colors: {
      ...perColor((k) => [layer(`${NYX_SHOWCASE}/${k}.png`)], WUBRGM),
      c: [layer(`${NYX_SHOWCASE}/a.png`)],
    },
    pack: "packM15NyxShowcase.js 'Nyx Showcase'",
    transforms: NATIVE_1500,
    masterPass: nyxShowcasePass,
    masterPassNotes: NYX_SHOWCASE_PASS_NOTES,
    notes: NYX_SHOWCASE_NOTES,
  },
  // 4.21a — the Amonkhet aftermath frame (AKH Insult // Injury and the 27
  // AKH / HOU prints).
  aftermath: {
    colors: {
      ...perColor((k) => [layer(`${AFTERMATH}/${k}.png`)], WUBRGM),
      c: [layer(`${AFTERMATH}/a.png`)],
    },
    pack: "packAftermath.js 'Aftermath'",
    transforms: NATIVE_1500,
    notes: [
      "source: CC 'Aftermath' (packAftermath.js): the upright top half and the sideways bottom half with textured cream text boxes — replaces the MSE stack (build-aftermath-frame.mjs: two per-colour pieces with flat white boxes)",
      "colourless = CC's 'Artifact Frame' (aftermath/a.png) as a RENDER STAND-IN only (owner decision 2026-09-29): no colourless aftermath was ever printed and the pack has no colourless frame; never offered (no reference, never ticked)",
      "gold (m) is built for the key but needs TODO 4.26: every printed two-colour aftermath is mono // mono (21 mixed, 6 same-colour), none gold // gold — flagged in the registry, never ticked until a print or 4.26",
      "the pack's top / bottom masks are plain rectangles cutting the card at y 1139 (54.24 %H): 4.26's per-half colour is a hard seam, no mask asset (not published)",
    ],
  },
  // 4.21b — the M15 split frame (MH2 #123 Fast // Furious, MH2 #60 Said //
  // Done, C16 #239 Trial // Error): two upright half-cards side by side on a
  // landscape card, each with its own coloured body, name bar, window, thin
  // type bar and text box.
  split: {
    orientation: "landscape",
    transform: "rotate-cw",
    colors: {
      ...perColor((k) => [layer(`${SPLIT}/${k}.png`)], WUBRGM),
      c: [layer(`${SPLIT}/a.png`)],
    },
    shift: SPLIT_HALF_RECUT,
    halfMasks: SPLIT_HALF_MASKS,
    pack: "packSplit.js 'Split'",
    transforms: SPLIT_TRANSFORM,
    notes: [
      "source: CC 'Split' (packSplit.js): the two half-cards of the M15 split frame, each a coloured body round its name bar, art window, thin type bar and text box — replaces the MSE composite (build-split-frame.mjs: two 240×345 magic-m15-split-fusable half-frames on a black canvas), which drew no coloured body round either half, set the title bars 31 px above the prints' and both windows 37 px high (the left one 69 px left of the prints': 133–952 × 201–800 px against 202–1018 × 238–796)",
      "the pack draws the card PORTRAIT with its text turned −90°: the importer turns each composite a quarter turn clockwise (a pixel permutation, no resample), so the text reads upright and the pack's 'Right' texts and art window are our right half, its 'Left' texts our left half",
      "colourless = CC's 'Artifact Frame' (split/a.png) as a RENDER STAND-IN only (owner decision 2026-09-29): no colourless split was ever printed and the pack has no colourless frame, so the key keeps a master for a stray colourless card and is never offered (no reference, never ticked)",
      "the two halves are moved onto the prints (SPLIT_HALF_RECUT): the pack's collector border is 160 px where MH2 #123 / #60 and TSR #161 / #186 print 147–148, so the left half moves 11 px left and the right half 3 px, through the flat black border and spine — every pixel of both halves is the pack's, byte for byte, and every edge of both lies within 3.6 px of the four prints' mean (5.4 px of any one print; the pack's up to 14.3 / 16.4)",
      "the pack's 'Top Half' / 'Bottom Half' masks (top.svg, bottom.svg) are plain rectangles cutting the PORTRAIT card at y 1000: after the turn 'Bottom Half' is the LEFT half (x 0–1099) and 'Top Half' the RIGHT half (x 1100–2099), the seam at x 1100 (52.38 %W) inside the pack's spine — importer inputs, checked and recorded (halfMasks), never published; on the master, whose halves moved, the seam is the middle of its spine, x 1093: TODO 4.26's per-half colour is a hard seam between two masters there, no mask asset",
      "gold (m) is the pack's 'Multicolored Frame' on BOTH halves (C16 #239 Trial // Error, the only gold // gold M15 split outside a showcase — printed in the frame's 2016 arrangement, its collector line along the bottom border); a mixed split (GRN's hybrid // gold, a mono // mono of two colours) needs TODO 4.26",
      "the pack hides the set symbol (setSymbolBounds off the card) and has no fuse dress here (split/fuse/ is its own pack): neither is built",
    ],
  },
  // TODO 4.7's fuse — the split frame's FUSE dress (CMR #456 Wear // Tear,
  // GK1 #45 Turn // Burn, DMC #174, MOC #343, TMC #35): the split halves
  // with shorter text boxes over a full-width fuse bar, their name and type
  // bars joined across the spine.
  fuse: {
    orientation: "landscape",
    transform: "rotate-cw",
    colors: {
      ...perColor((k) => [layer(`${FUSE}/${k}.png`)], WUBRGM),
      c: [layer(`${FUSE}/a.png`)],
    },
    shift: FUSE_HALF_RECUT,
    barFade: FUSE_BAR_FADE,
    pack: "packFuse.js 'Fuse'",
    transforms: FUSE_TRANSFORM,
    notes: [
      "source: CC 'Fuse' (packFuse.js): its split pack's two half-cards with three changes — each half's text box about 85 px shorter, a full-width fuse bar along the bottom (CC prints 'Fuse {i}(You may cast one or both halves of this card from your hand.){/i}' there as a fixed reminder; PipGlyph draws the card's own Fuse line, lib/cards/fuse.ts) and the halves' name and type bars JOINED across the spine, as the 2015-frame fuse prints draw them",
      "the pack draws the card PORTRAIT with its text turned −90°, as the split pack: turned a quarter turn clockwise (no resample), its 'Right' texts our right half",
      "the halves moved onto the prints as split's (FUSE_HALF_RECUT = SPLIT_HALF_RECUT's two blocks: the left half 11 px left, the right half 3 px) — the prints' bar ends sit 11 px and 3–7 px left of the pack's (CMR #456, GK1 #45, DMC #174) as the split prints' halves do — but the pack's spine is not flat (the joined bars and the fuse bar cross it), so it is resampled row by row from 36 to 44 px (resampleZones): every black row of it byte for byte the split recut's, the joints' tips meeting at x ≈ 1092.5 as print's (1091–1095)",
      "the bar's rows are the pack's (its paper 1351–1428, print's 1354–1431 on CMR #456 / DMC #174: 3 px high, like split's rows; no flat zone lies above the bar to move it through): the bar's text is placed on the master's own bar",
      "colourless = CC's 'Artifact Frame' (split/fuse/a.png) as a RENDER STAND-IN only, as split's: no colourless fuse card was printed; never offered (no reference, never ticked). No b, g or gold fuse card is printed on the 2015 frame (Magic Online's PIO renders only): built, never referenced",
      "the pack's 'Top Half' / 'Bottom Half' masks (split/fuse/top.png, bottom.png) are not read: they fade the halves into each other across x ≈ 1015–1220 on the bar's rows, wider than print (FUSE_BAR_FADE); the per-part colour is split's hard seam through the spine (x 1092) and the bar's fade pieces (barFade)",
      "the fade pieces (barFade, FUSE_BAR_FADE): each key's finished master cut at the bar's rows 1336–1443, columns 1036–1091 (in) and 1092–1147 (out), alpha × a linear ramp — print's two-colour bar (GK1 #45 blue → red, CMR #456 red → white) fades 10 / 50 / 90 % at 1050.5 / 1091.0 / 1139.4 px",
    ],
  },
  // 4.21b — the March of the Machine battle (Siege) frame, front face (MOM
  // #149 Invasion of Tarkir and the 36 MOM battles): the black border with
  // the siege arc down its left, the battle icon at the name bar's left end,
  // full art under a name pill, a type bar and a text box, and the defense
  // shield painted across the text box's bottom-right corner.
  battle: {
    orientation: "landscape",
    transform: "downscale",
    colors: perColor((k) => [layer(`${BATTLE}/${k}.png`)]),
    shift: BATTLE_BLOCK_RECUT,
    paintedShield: BATTLE_SHIELD,
    printRecut: BATTLE_PRINT_RECUT,
    pack: "packBattle.js 'Battle'",
    transforms: BATTLE_TRANSFORM,
    notes: [
      "source: CC 'Battle' (packBattle.js), 2814×2010: the black border with the siege arc, the battle icon in the name bar's left end, the name pill, the type bar, the text box and the defense shield — replaces the MSE 'm15 mainframe battles' master, which had no border, arc, icon or shield (a transparent ring: the art window was the whole card, and the defense sat on a drawn disc)",
      "two blocks are moved onto the prints (BATTLE_BLOCK_RECUT): the nine MOM battles measured print the type bar, the text box and the shield 2.5–5.5 px lower than the pack draws them and the name pill 1.4–2.5 px higher, so rows 842–1467 of the downscaled master move 4 px down and rows 57–362 (the pill, the icon, the arc's upper curve) 2 px up, through the flat rows of the top border, the art window and the bottom border — byte for byte, to within 1.5 px of the prints' mean (the top border's inner edge goes from −0.7 to +1.3 px)",
      "the right side is re-cut onto the prints (BATTLE_RIGHT_RECUT, TODO 4.21d; owner round 33, 2026-10-06): the prints end the name pill 10.0 px, the type bar 8.6 px and the text box 7.6 px further right than the pack, which no flat zone can give — each bar's paper is stretched instead (a 24-column premultiplied cross-fade of each row with itself, opened inside the bar's own mottled paper from column 1820: the pill +10 px, the type bar and the text box +8 px), the clear window columns after each bar giving up as many; those ends then lie +0.1 / +0.7 / −0.3 px from the nine prints' mean",
      "the defense shield is the pack's own pixels, lifted through the pack's Defense mask and set 12 px right, over the right border, where the prints print theirs (the pack's stops at the border; +11.7 px by the black interior's centroid, −0.3 after): its old footprint is repainted with the paper, the box's rim, the window and the border beside it (a 4 px crescent of that fill shows along its left-facing edges) and the shield is drawn source-over, so the border under its anti-aliased edge stays opaque",
      "the battle icon's rings are REDRAWN, not the pack's pixels (BATTLE_ICON_RECUT): the pack's dark disc is r 54.6 px, concentric in its rim; the prints' is r 52.0, 1.4 px above the rim's centre — inside r 65 of the rim's centre the black disc (r 52.0), the white ring (to 58.5) and the black ring (to 62.3) are flat anti-aliased circles about the prints' centre, the rim's own colour continued inward, the pack's triangle kept 1 px left; the rim's outer edge and everything outside it are the pack's",
      "the defense shield is the MASTER's own painted shield (the pack's Defense mask region, moved with the lower block and set 12 px right): the BATTLE profile draws the defense value in it in white and nothing else (owner decision 2026-09-29: the drawn badge is gone); it is on every battle, so the rules text keeps out of it whether or not a value is drawn",
      "left as the pack has it: the bottom border's edge (−3.1 px: the prints' box rim is 2 px thinner), the siege arc down the left, and the name pill's left end (a plain concave arc on the pack, a bracket on the prints)",
      "colourless = CC's see-through 'Colorless Frame' (battle/c.png), as MOM #1 Invasion of Ravnica prints: its name pill, type bar and text box are translucent down to the bottom border, so the BATTLE profile draws the art under the frame for 'c' in a LANDSCAPE under-frame rect that runs to the bottom border (underFrameArt; owner decision 2026-09-29) — the art-window check fails the import without it",
      "the pack's Pinline / Title / Type / Rules / Defense / Border masks and its 'Holo Stamp' are not used and not published; its 'Artifact Frame' and 'Land Frame' are not built (no artifact or land battle was printed)",
      "the grey reverse-P/T line the pack draws for the back face (its 'Reverse PT' text) and a legendary back face's crown are double-faced anatomy (TODO 5.5): not drawn",
    ],
  },
  // 4.21c — the saga (DOM #21 History of Benalia and every 2015-frame saga
  // print): the title bar, the chapter rail with its ribbon, the tall art
  // column, the type bar.
  saga: {
    colors: {
      ...perColor((k) => [layer(`${SAGA}/regular/sagaFrame${k.toUpperCase()}.png`)], WUBRGM),
      c: [layer(`${SAGA}/regular/l.png`)],
      // TODO 4.6f: the two-colour pair masters, gold-split only (sagaPairLayers).
      ...pairMasters("m15", ["split"], (pair, dress) => sagaPairLayers(pair, dress)),
    },
    pieces: SAGA_CHAPTER_PIECES,
    maskInputs: SAGA_MASK_INPUTS,
    pack: "packSagaRegular.js 'Regular Frames' (groupSaga-1.js; versionSaga.js draws the chapter badges and dividers)",
    transforms: `${NATIVE_1500}; the chapter badge and the row divider published at native size (118x132, 592x9)`,
    notes: [
      "source: CC 'Regular Frames' saga pack (packSagaRegular.js): the M15 title bar, the chapter rail with the reminder block and the RIBBON the chapter badges sit on, the art column on the right, the type bar — replaces the 375 px MSE cut (magic-m15-saga.mse-style, import-mse-profiles.mjs), which had no ribbon and whose window started 26 px left of the prints'",
      "colourless = CC's 'Land Frame' (saga/regular/l.png), the land saga (owner decision 2026-09-29): the only printed colourless saga is MH2 #259 Urza's Saga, an Enchantment Land; a colourless non-land saga wears it too (none was printed)",
      "the pack's 'Artifact Frame' (sagaFrameA.png) is not built: no SAGA profile key paints an artifact master",
      "the chapter badge (sagaChapter.png) and the row divider (sagaDivider.png) are the pack's own bitmaps, published as chapter/badge.png and chapter/divider.png and drawn by both renderers where lib/cards/saga-rail.ts puts them; the numerals are text (MPlantin — the prints' Plantin semibold is TODO 4.8)",
      "the pack's masks (Pinline, Title, Type, Frame, Banner, Banner (Right), Text, Text (Right), Border) are importer inputs, recorded as maskInputs and never published — the two-colour pair masters (TODO 4.6f, below) draw through Pinline, Text, Banner and Banner (Right), and the pinstripe addon 'Banner Pinstripe (Multicolored)' (sagaMidStripe.png) on their ribbon's seam; its 'Holo Stamp' addon is not drawn (4.9d)",
      SAGA_PAIR_NOTE,
      "the legendary crown (TODO 4.6f): the sagacrown overlay — our m15crown band with its arms' last rows faded (scripts/build-saga-crown.mjs), the pack's title bar on M15's rows (its Title mask is m15MaskTitle) while its pinline is the regular pack's other tone (r 239,56,39, the adventure pack's) on w, b, r, g and m (u's is the band's; the land frame's, which the colourless key wears with the land crown l, within 9 levels)",
    ],
  },
  // TODO 4.5e — the Class and Case body (CLASS_* above): the same eight
  // frames under two templates — `class` draws the level headers, `case`
  // the To solve / Solved dividers (both lib/cards/class-layout.ts).
  class: {
    // …and the ten gold-split pairs (TODO 4.5e PR 2, classPairLayers).
    colors: CLASS_PAIR_COLORS,
    maskInputs: CLASS_MASK_INPUTS,
    pack: "packClass.js 'Class' (versionClass.js draws the level headers; packCase.js loads the same eight frames)",
    transforms: NATIVE_1500,
    notes: [...CLASS_NOTES, CLASS_PAIR_NOTE],
  },
  case: {
    // `c` is the SEE-THROUGH colourless Case (TODO 4.5e PR 3, MKM #1):
    // scripts/build-case-see-through.mjs, never this pack's artifact frame.
    colors: CASE_COLORS,
    excluded: { c: CASE_SEE_THROUGH_EXCLUDED },
    maskInputs: CLASS_MASK_INPUTS,
    pack: "packCase.js 'Case' (the same eight frames as packClass.js; its text is one box with two bars)",
    transforms: NATIVE_1500,
    notes: CASE_NOTES,
  },
  // TODO 4.5d — the TEXTURED (Nyx) saga, the saga's print from Tarkir:
  // Dragonstorm (2025-04) on: Card Conjurer's 'Nyx Frames' saga pack
  // (packSagaNyx.js) — the regular pack's geometry and masks with the frame
  // field a starfield — and the same gold-split pairs.
  saganyx: {
    colors: {
      ...perColor((k) => [layer(sagaNyxFile(k))], WUBRGM),
      // No colourless textured saga is printed black-bordered (SLC #21 /
      // #48 Urza's Saga are borderless posters): the pack's 'Artifact
      // Frame' stands in, as on sagacreature.
      c: [layer(sagaNyxFile("a"))],
      ...pairMasters("m15", ["split"], (pair, dress) => sagaPairLayers(pair, dress, sagaNyxFile)),
    },
    maskInputs: SAGA_MASK_INPUTS,
    pack: "packSagaNyx.js 'Nyx Frames' (groupSaga-1.js; versionSaga.js draws the chapter badges and dividers)",
    transforms: NATIVE_1500,
    notes: [
      "source: CC 'Nyx Frames' saga pack (packSagaNyx.js): the regular saga pack's geometry — the same nine masks, title bar, rail, ribbon, art column and type bar — with the frame field a starfield: the textured saga every black-bordered one-faced saga prints from Tarkir: Dragonstorm (2025-04) on (Scryfall's `enchantment` frame effect on `layout:saga`, 2025-04 → 2026-11)",
      "colourless = the pack's 'Artifact Frame' (saga/nyx/a.png) STANDING IN: no colourless textured saga is printed with a black border (SLC #21 / #48 Urza's Saga are borderless posters, 4.38); the `saga` template's land frame has no textured twin",
      "the chapter badge and the row divider are the saga's published pieces (saga/chapter/badge.png, saga/chapter/divider.png: the textured prints set the same gold hexagon); the pack's P/T plates and 'Holo Stamp' are not built (a plain saga prints no P/T; 4.9d)",
      "two-colour pair masters (gold-split <pair>): the saga's recipe over the textured files (sagaPairLayers with sagaNyxFile) — 15 black-bordered two-colour textured sagas (EOC #52, ECC #120, TMT #154, MSH #203 / #205 / #212 / #231, TRC #83 / #104 / #107, TRK #226 / #228 / #241 / #257, PLST EOC-52; Scryfall 2026-11-30) print the gold bars, the ribbon in its two colours with the dark seam and the pinline split, as the regular saga's pairs; no hybrid (none printed)",
      "no legendary crown: no legendary textured saga is printed (Scryfall 2026-11-30: 0 of the black-bordered one-faced textured sagas say Legendary)",
      "toned onto the prints before the first tick (SAGA_NYX_PRINT_TONES through CC_SOURCE_TONES, recorded under sourceTones): u's bars, b's bars and paper, g's paper and the gold m's bars and paper, multiplied by a per-channel gain through the pack's Title, Type and Text masks as the FILE is loaded — so the gold-split pairs' gold and their paper halves follow; w and r read within 4 levels of the prints and are as Card Conjurer drew them",
    ],
  },
  // 5.5 (b) — the double-faced saga's FRONT (NEO #141 Fable of the
  // Mirror-Breaker and every transforming Saga): the saga master with the
  // transform icon well in its title bar and the reverse-P/T tab at the
  // ribbon's foot.
  sagadfcfront: {
    colors: {
      ...perColor((k) => [layer(`${SAGA}/dfc/${k}.png`)], WUBRGM),
      c: [layer(`${SAGA}/dfc/l.png`)],
    },
    pack: "packSagaDFC.js 'Saga (Transform)' (groupSaga-1.js; versionSaga.js draws the chapter badges and dividers)",
    transforms: NATIVE_1500,
    notes: [
      "source: CC 'Saga (Transform)' pack (packSagaDFC.js, 7 masters): the 4.21c saga master pixel for pixel but in two places — the title bar is the transform front's (its icon well at the left, rows 89–223) and the ribbon is cut 110 px short (its tip at 1635 px) for the grey reverse-P/T tab notched into the left border; the art window is the saga's (752–1384 × 237–1758 px on all seven)",
      "colourless = the pack's 'Land Frame' (saga/dfc/l.png), as the saga's (owner decision 2026-09-29); the pack has no artifact frame",
      "the icon in the well is the profile's icon rider (DFC_ICON_RIDER, the card's family — NEO's closed fan, TLA's ▲): the well is painted empty, as on the transform front's masters; the back's P/T is text (SAGA_DFC_REVERSE_PT, left-aligned at the tab, as the prints and the pack's 'Reverse PT' set it)",
      "the chapter badge and the row divider are the saga's published pieces (saga/chapter/badge.png, saga/chapter/divider.png); the pack's masks (Pinline, Title — the transform pack's maskTitle.png — Type, Frame, Banner, Banner (Right), Rules, Rules (Right), Border) and its 'Holo Stamp' are not used and not published",
    ],
  },
  // --- TODO 5.1a: the transform bodies (see the section above CC_TEMPLATES).
  m15dfcfront: {
    colors: { ...perColor((k) => [layer(transformFrame("front", k))]), a: [layer(transformFrame("front", "a"))], ...dfcPairMasters("m15dfcfront") },
    // No plates of its own: the profile draws M15's (m15/pt/<k>.png), which
    // the pack draws at M15's bounds.
    pack: "packM15TransformFront.js 'Transform (Front)' (groupDFC.js)",
    transforms: NATIVE_1500,
    notes: [...DFC_FRONT_NOTES, DFC_PAIR_NOTE],
  },
  m15dfcback: {
    colors: { ...perColor((k) => [layer(transformFrame("new/back", k))]), a: [layer(transformFrame("new/back", "a"))], ...dfcPairMasters("m15dfcback") },
    plates: DFC_BACK_PT,
    tones: dfcBackTonesFor("m15dfcback", (k) => dfcBackTones(TRANSFORM_MASK.newBackTitle, k)),
    pack: "packM15TransformBackNew.js 'Transform (Back) (New)' (groupDFC.js)",
    transforms: dfcBackToneTransform(TRANSFORM_MASK.newBackTitle),
    notes: [...DFC_BACK_NOTES("Transform (Back) (New)", "RIGHT, with the ▼ baked in"), DFC_PAIR_NOTE],
  },
  m15dfcbackleft: {
    colors: { ...perColor((k) => [layer(transformFrame("back", k))]), a: [layer(transformFrame("back", "a"))], ...dfcPairMasters("m15dfcbackleft") },
    // The same dark plates as the ▼ back: the profile draws m15dfcback's.
    tones: dfcBackTonesFor("m15dfcbackleft", (k) => dfcBackTones(TRANSFORM_MASK.backTitle, k)),
    pack: "packM15TransformBack.js 'Transform (Back)' (groupDFC.js)",
    transforms: dfcBackToneTransform(TRANSFORM_MASK.backTitle),
    notes: [...DFC_BACK_NOTES("Transform (Back)", "LEFT, an empty black disc"), DFC_PAIR_NOTE],
  },
  m15dfclandfront: {
    colors: perColor(() => [layer(`${TRANSFORM}/frontL.png`)]),
    // M15's plates, as m15dfcfront.
    pack: "packM15TransformFront.js 'Transform (Front)' Land Frame (groupDFC.js)",
    transforms: NATIVE_1500,
    notes: [
      ...DFC_LAND_NOTES("frontL.png", "INR #287 Westvale Abbey"),
      "the icon well and the reverse-P/T tab are the master's, as on m15dfcfront; the tab prints the back's P/T when the back is a creature (INR #287 prints Ormendahl's 9/7) and empty otherwise",
      "P/T plate = M15's (m15/pt/<k>.png, the profile's): a land creature front (none printed) would draw it; no plate set of its own",
    ],
  },
  m15dfclandback: {
    colors: perColor(() => [layer(`${TRANSFORM}/new/backL.png`)]),
    tones: () => dfcBackTones(TRANSFORM_MASK.newBackTitle, "l"),
    pack: "packM15TransformBackNew.js 'Transform (Back) (New)' Land Frame (groupDFC.js)",
    transforms: dfcBackToneTransform(TRANSFORM_MASK.newBackTitle),
    notes: [
      ...DFC_LAND_NOTES("new/backL.png", "FIN #31 Cooking Campsite"),
      "toned onto FIN #31 (the one plain M15 land back scanned: the FIN / TLA land backs; XLN / RIX / LCI print the parchment land back CC lacks, TODO 5.8): CC's land back has DARK bars (luma 127) and a grey box (158) where the print has light tan bars (155) with DARK name and type ink and a cream box (209) — bars ×1.22, box ×1.32 through the masks, the rims kept; the profile prints dark ink on it",
      "no P/T plate (a land back prints none) and no indicator; no cost (hideCost)",
    ],
  },
  // --- TODO 5.8: the Ixalan parchment land back (see IXALAN above).
  ixalanlandback: {
    colors: { ...perColor((k) => [layer(ixalanFrameFile(k))], WUBRGM), c: [layer(ixalanFrameFile("l"))] },
    pack: "packIxalan.js 'Ixalan Maps' (groupShowcase-5.js)",
    transforms: NATIVE_1500,
    notes: IXALAN_NOTES,
  },
  // --- TODO 5.1b: the modal bodies (see the section above CC_TEMPLATES).
  m15mdfcfront: {
    colors: { ...perColor((k) => [layer(modalFrame(k, false))], MDFC_SPELL_KEYS), a: [layer(modalFrame("a", false))], ...dfcPairMasters("m15mdfcfront") },
    excluded: { c: MDFC_COLOURLESS_EXCLUDED },
    // No plates of its own: the profile draws M15's (m15/pt/<k>.png).
    pack: "packModalRegular.js 'Modal Regular' fronts (groupModal-1.js)",
    transforms: NATIVE_1500,
    strip: MDFC_STRIP_CUTS.m15mdfcfront,
    notes: [...MDFC_FRONT_NOTES, DFC_PAIR_NOTE, MDFC_STRIP_NOTE],
  },
  m15mdfcback: {
    colors: { ...perColor((k) => [layer(modalFrame(k, true))], MDFC_SPELL_KEYS), a: [layer(modalFrame("a", true))], ...dfcPairMasters("m15mdfcback") },
    excluded: { c: MDFC_COLOURLESS_EXCLUDED },
    // The transform pack's dark plates: the profile draws m15dfcback's.
    tones: dfcBackTonesFor("m15mdfcback", (k) => mdfcBackTones(k, MDFC_BACK_TONES)),
    pack: "packModalRegular.js 'Modal Regular' backs (groupModal-1.js)",
    transforms: `${NATIVE_1500}; ${mdfcBackToneTransform(MDFC_BACK_TONES)}`,
    strip: MDFC_STRIP_CUTS.m15mdfcback,
    notes: [...MDFC_BACK_NOTES, DFC_PAIR_NOTE, MDFC_STRIP_NOTE],
  },
  m15mdfclandfront: {
    colors: perColor((k) =>
      k === "c"
        ? [layer(`${MODAL}/l.png`)]
        : [layer(modalFrame(k, false)), replacing(modalLandTint(k), MODAL_MASK.frame), replacing(modalLandTint(k), MODAL_MASK.rules)],
    ),
    pack: "packModalRegular.js 'Modal Regular' fronts + packM15RegularNew.js land tints (a PipGlyph recipe)",
    transforms: MODAL_LAND_TRANSFORM(true),
    strip: MDFC_STRIP_CUTS.m15mdfclandfront,
    notes: [...MDFC_LAND_NOTES(true), MDFC_STRIP_NOTE],
  },
  m15mdfclandback: {
    colors: perColor((k) => (k === "c" ? [layer(`${MODAL}/lb.png`)] : [layer(modalFrame(k, true)), replacing(modalLandTint(k), MODAL_MASK.frame)])),
    tones: (k) => mdfcBackTones(k, MDFC_LAND_BACK_TONES),
    pack: "packModalRegular.js 'Modal Regular' backs + packM15RegularNew.js land tints (a PipGlyph recipe)",
    transforms: `${MODAL_LAND_TRANSFORM(false)}; ${mdfcBackToneTransform(MDFC_LAND_BACK_TONES)}`,
    strip: MDFC_STRIP_CUTS.m15mdfclandback,
    notes: [...MDFC_LAND_NOTES(false), MDFC_STRIP_NOTE],
  },
  // --- TODO 4.10a: the 1997 frame (see the section above CC_TEMPLATES).
  retro: {
    colors: {
      ...perColor((k) => [layer(`${SEVENTH}/${k}.png`)], ["w", "u", "b", "r", "g"]),
      c: [layer(`${SEVENTH}/a.png`)],
      m: [layer(RETRO_GOLD_MSE)],
    },
    printRecipe: (key) => seventhPrintRecipe("retro", key),
    pack: "packSeventh.js 'Seventh Edition' (w u b r g, a) + MSE magic-old mcard.jpg (m)",
    transforms: SEVENTH_TRANSFORM,
    notes: [
      ...SEVENTH_NOTES,
      "c = the pack's ARTIFACT frame a.png, as before (the 1997 frame printed no colourless non-artifact before 2021; the pack's c.png is MH3's 2024 frame)",
      "m = today's MSE gold (scripts/frame-inputs/retro-m-mse.png, the former public/frames/retro/m.png: magic-old mcard.jpg at 1500×2100, window cut, corners normalised), re-cut with the same edge map and NOT toned — Card Conjurer's gold failed proof 1 by eye; its art ring stays the MSE drawing's (up to 4.8 px wider than the gold prints')",
    ],
  },
  retroland: {
    colors: {
      c: [layer(`${SEVENTH}/l.png`)],
      ...perColor((k) => [layer(`${SEVENTH}/${k}l.png`)], ["w", "u", "b", "r", "g"]),
      m: [layer(`${SEVENTH}/l.png`), replacing(`${SEVENTH}/m.png`, `${SEVENTH}/rules.svg`)],
      ...oldFramePairs("retroland"),
    },
    printRecipe: (key) => seventhPrintRecipe("retroland", key),
    // A pair's sides: the coloured land on the plain land's cut (4.6h).
    builtSideRecipe: (key, cutOf) => seventhPrintRecipe("retroland", key, { cutOf }),
    pack: "packSeventh.js 'Seventh Edition' lands (l, wl ul bl rl gl)",
    transforms: SEVENTH_TRANSFORM,
    notes: [
      ...SEVENTH_NOTES,
      "c = the plain land l.png (the orange box of Fifth Edition 1997 on); w–g = the pack's coloured land boxes (wl … gl: the land frame, the box and its rings in the colour), toned onto the seven black-bordered basics of each colour (MIR, TMP, USG, MMQ, INV, ODY, ONS); the rings (the pack's Pinline mask) are their own region",
      "m = a render STAND-IN, never ticked: the plain land with the pack's gold text box laid in through its Rules mask, the box toned onto the gold prints' box. No three-colour 1997 land was measured; two-colour lands print a blend (TODO 4.6h)",
      OLD_PAIR_NOTE.retroland,
    ],
  },
  // --- TODO 4.10e: the 1997 frame's 2021+ reprint look (see reprintPrintRecipe).
  retroreprint: {
    colors: {
      ...perColor((k) => [layer(`${SEVENTH}/${k}.png`)], ["w", "u", "b", "r", "g", "m"]),
      // The 2024 COLOURLESS frame (MH3 #384–389, INR #329–332) and the
      // artifact frame a colourless ARTIFACT paints (FrameProfile.
      // artifactMasterKeys { c: "a" }).
      c: [layer(`${SEVENTH}/c.png`)],
      a: [layer(`${SEVENTH}/a.png`)],
    },
    // c.png is drawn at 2010 × 2814: every key is worked at the master's
    // 1500 × 2100, where the re-cut's px are.
    workSize: { width: 1500, height: 2100 },
    printRecipe: (key) => reprintPrintRecipe("retroreprint", key),
    pack: "packSeventh.js 'Seventh Edition' (w u b r g m, a, c)",
    transforms: REPRINT_TRANSFORM,
    notes: [
      ...REPRINT_NOTES,
      "c = the pack's c.png, the 2024 COLOURLESS (Eldrazi) frame, drawn at 2010 × 2814 and worked at 1500 × 2100 (Modern Horizons 3 #384–389, Innistrad Remastered #329–332: frame body / box ΔE 0.7 / 0.8, as drawn); a = the pack's ARTIFACT frame, the master a colourless artifact paints",
      "m = the pack's GOLD drawing, toned (on the reprints the pack's gold is the printed drawing; the originals' retro/m keeps the MSE artwork)",
    ],
  },
  retrolandreprint: {
    colors: {
      c: [layer(`${SEVENTH}/l.png`)],
      ...perColor((k) => [layer(`${SEVENTH}/${k}l.png`)], ["w", "u", "b", "r", "g"]),
      // The plain land, as `c` (owner 2026-12-05): no stand-in.
      m: [layer(`${SEVENTH}/l.png`)],
      ...oldFramePairs("retrolandreprint"),
    },
    printRecipe: (key) => reprintPrintRecipe("retrolandreprint", key),
    // A pair's sides: the coloured land on the plain land's cut (4.6h).
    builtSideRecipe: (key, cutOf) => reprintPrintRecipe("retrolandreprint", key, { cutOf }),
    pack: "packSeventh.js 'Seventh Edition' lands (l, wl ul bl rl gl)",
    transforms: REPRINT_TRANSFORM,
    notes: [
      ...REPRINT_NOTES,
      "c = the plain land l.png (the orange box: Ravnica Remastered #464–466, MH3 #437), as drawn; w–g = the pack's coloured land boxes, the box moved by an offset onto Commander Masters' and Innistrad Remastered's basics (#437–451, #288–297; read on the box's margins, clear of the mana symbol), the land frame as drawn",
      "m = the PLAIN land l.png, the same drawing as c (owner 2026-12-05): the reprints' three-colour lands print its orange box — BRC #179 Crumbling Necropolis reads ΔE2000 0.7–3.2 from its own set's plain lands (Ash Barrens #174, Buried Ruin #177, Myriad Landscape #190, Reliquary Tower #196; the box face's median, ink left out), BRC #173 Arcane Sanctum the same drawing on a paler, pinker scan (5.2–6.3); against this master 6.1 and 10.6 (ΔE76 12.8 / 24.3), where the gold-box stand-in it replaces read 19.7 and 15.7 (ΔE76 32.7 / 22.0) — BRC's own plain lands read 5.6–8.2 from the master (Commander 2022's printing; the 2024 family's, which the masters follow, 2.4). Ticked with the frame's other keys: the two-colour pairs ride the m tick (owner V-A), and a two-colour land with its switch off draws the plain land",
      OLD_PAIR_NOTE.retrolandreprint,
    ],
  },
  // --- TODO 4.10b: the 2003 frame (see the section above CC_TEMPLATES).
  modern: {
    colors: { ...perColor((k) => [layer(`${EIGHTH}/${EIGHTH_MASTER_OF.modern[k]}.png`)]), ...oldFramePairs("modern") },
    printRecipe: (key) => eighthPrintRecipe("modern", key),
    plates: EIGHTH_PT,
    plateGains: EIGHTH_PT_GAINS,
    pack: "pack8th.js '8th Edition' (w u b r g m, a) + its P/T plates",
    transforms: EIGHTH_TRANSFORM,
    notes: [
      ...EIGHTH_NOTES,
      "c = the pack's ARTIFACT frame a.png, as before (the pack's c.png is the translucent Eldrazi frame: TODO 4.10d); m = the pack's gold, the look of a THREE-colour card (a two-colour gold card wears two-colour pinlines: TODO 4.6h)",
      "P/T plates = the pack's own (322 × 176, native size), each multiplied by a per-channel gain onto its prints' plate face (plateGains: gold × 0.90 / 0.84 / 0.64, blue × 0.86 / 0.91 / 0.94, red × 1.08 / 1.09 / 1.15, the rest within 5 %), drawn at the printed box through the profile's plateRect; c takes the artifact plate; `modernland` draws this set",
      OLD_PAIR_NOTE.modern,
    ],
  },
  modernland: {
    colors: { ...perColor((k) => [layer(`${EIGHTH}/${EIGHTH_MASTER_OF.modernland[k]}.png`)]), ...oldFramePairs("modernland") },
    printRecipe: (key) => eighthPrintRecipe("modernland", key),
    pack: "pack8th.js '8th Edition' lands (l, wl ul bl rl gl, ml)",
    transforms: EIGHTH_TRANSFORM,
    notes: [
      ...EIGHTH_NOTES,
      "c = the plain land l.png, toned on 13 lands with no colour of their own; w–g = the pack's coloured land frames (wl … gl), toned on the eight basics of each colour (CHK RAV TSP LRW ALA ISD RTR THS); m = the pack's gold land ml.png, toned on 9 three- and five-colour lands (two-colour lands print a blend: TODO 4.6h)",
      OLD_PAIR_NOTE.modernland,
    ],
  },
  // --- TODO 4.15: the futureshifted frame (see the section above CC_TEMPLATES).
  future: {
    workSize: { width: OUT_W, height: OUT_H },
    colors: perColor((k) => [layer(`${FUTURE}/futureFrame${FUTURE_MASTER_OF.future[k]}.png`)], [...COLORS, "a"]),
    printRecipe: (key) => futurePrintRecipe("future", key),
    masterPass: futureMasterPass,
    plates: FUTURE_PT,
    pack: "packFutureRegular.js 'Future Shifted' (W U B R G M A) + its P/T plates",
    transforms: FUTURE_TRANSFORM,
    notes: [
      ...FUTURE_NOTES,
      "a = the pack's ARTIFACT frame futureFrameA.png (the 2007 artifacts, FUT #167 / #168) — a colourless artifact paints it (artifactMasterKeys { c: \"a\" }); c = the pack's lilac colourless frame futureFrameC.png (TODO 4.15b: FUT #115 Ghostfire, the one colourless non-artifact printing), SEE-THROUGH as printed (its body α 0.6, the art drawn under it), re-cut, kept as drawn (one print, whose colour is the frame over its own art); m = the pack's gold, kept as drawn — FUT printed no gold card (the 2024 redrawing's five-colour cards are its prints)",
      "P/T plates = the pack's own (129 × 81, native size), kept as drawn (the white and blue faces sit within 3 % of their prints'), drawn at the printed box through the profile's plateRect; a takes the artifact plate, c the lilac plate (artifactPlateKeys { c: \"a\" })",
    ],
  },
  futureland: {
    workSize: { width: OUT_W, height: OUT_H },
    colors: perColor((k) => [layer(`${FUTURE}/futureFrame${FUTURE_MASTER_OF.futureland[k]}.png`)]),
    // The coloured lands (TODO 4.15b) — one colour and the ten pairs — are
    // PipGlyph's own derivation of the published masters, masters and plates
    // both (scripts/build-future-frames.mjs): this run builds `c` and `m` only.
    excluded: Object.fromEntries([...["w", "u", "b", "r", "g"], ...TWO_COLOR_PAIRS].map((k) => [k, FUTURE_LAND_DERIVED])),
    printRecipe: (key) => futurePrintRecipe("futureland", key),
    masterPass: flattenFutureRim,
    plates: perColor(() => `${FUTURE}/futurePTL.png`),
    pack: "packFutureRegular.js 'Future Shifted' land frame (L) + its land P/T plate",
    transforms: FUTURE_TRANSFORM,
    notes: [
      ...FUTURE_NOTES,
      "c = the pack's land frame futureFrameL.png, toned on Zoetic Cavern (FUT #180, the 2007 drawing's one land with no colour); m = the SAME plain land, the render stand-in of a land of three colours or more (no 2007 print; the 2024 gold land is TODO 4.15d's) whose tick also publishes the ten pairs (4.6h's rule)",
      "w u b r g and the ten pairs are NOT this run's (TODO 4.15b): PipGlyph's own derivation of the published masters, scripts/build-future-frames.mjs",
      "P/T plate = the pack's land plate futurePTL.png under c and m (a land creature's; native size, kept as drawn); the coloured lands' plates are the derivation's",
    ],
  },
  // TODO 4.15d: the futureshifted frame's 2024 redrawing — 4.15's cut, the
  // 2024 prints' tones (scripts/lib/future-2024.mjs).
  futurereprint: {
    workSize: { width: OUT_W, height: OUT_H },
    colors: perColor((k) => [layer(`${FUTURE}/futureFrame${FUTURE_REPRINT_MASTER_OF.futurereprint[k]}.png`)]),
    printRecipe: (key) => futureReprintPrintRecipe("futurereprint", key),
    masterPass: flattenFutureRim,
    excluded: Object.fromEntries(TWO_COLOR_PAIRS.flatMap((pair) => [pair, `${pair}-h`]).map((k) => [k, FUTURE_REPRINT_PAIRS_DERIVED])),
    // No plates of this run's: the 2024 plates are the pack's toned onto the
    // 2024 prints (scripts/build-future-frames.mjs --only reprint-plates).
    pack: "packFutureRegular.js 'Future Shifted' (W U B R G M A)",
    transforms: FUTURE_REPRINT_TRANSFORM,
    notes: [
      ...FUTURE_REPRINT_NOTES,
      "c = the pack's ARTIFACT frame futureFrameA.png toned onto the 2024 prints' blue-silver (every colourless 2024 printing is an artifact: no lilac frame); m = the pack's gold toned onto the 2024 five-colour cards (MB2 #138, PF25 #3 / #15)",
      "P/T plates: NOT this run's — the pack's plates toned onto the 2024 prints' (scripts/build-future-frames.mjs --only reprint-plates, provenance futurereprintplates)",
    ],
  },
  futurelandreprint: {
    workSize: { width: OUT_W, height: OUT_H },
    colors: perColor((k) => [layer(`${FUTURE}/futureFrame${FUTURE_REPRINT_MASTER_OF.futurelandreprint[k]}.png`)]),
    printRecipe: (key) => futureReprintPrintRecipe("futurelandreprint", key),
    masterPass: flattenFutureRim,
    plates: perColor(() => `${FUTURE}/futurePTL.png`),
    pack: "packFutureRegular.js 'Future Shifted' land frame (L) + its land P/T plate",
    transforms: FUTURE_REPRINT_TRANSFORM,
    notes: [
      ...FUTURE_REPRINT_NOTES,
      "every key = the pack's land frame futureFrameL.png toned onto the 2024 plain lands (MB2 #239–#241); c and m are printed plain (m: a land tapping for every colour, MB2 #240, #256, #257, MBC #79, #80), w u b r g its render stand-ins (the 2024 drawing printed no land in one or two colours), never ticked",
      "P/T plate = the pack's land plate futurePTL.png under every key (native size, kept as drawn)",
    ],
  },
  // TODO 4.11 wave 2: the New Capenna Art Deco showcase (see SNC_DECO
  // above) — one master and its crowned twin under every key.
  sncartdeco: {
    colors: {
      ...perColor(() => [layer(`${SNC_DECO}/m.png`)]),
      ...Object.fromEntries(COLORS.map((k) => [legendaryKey(k), [layer(`${SNC_DECO}/legendary/m.png`)]])),
    },
    plates: perColor(() => `${SNC_DECO}/pt/m.png`),
    translucency: SNC_DECO_TRANSLUCENCY,
    dotFills: SNC_DECO_DOT_FILLS,
    pack: SNC_DECO_PACK,
    transforms: `native 1500x2100, no resample; the gold toned as the file loads (SNC_DECO_SOURCE_TONES); the translucent bars and box lifted onto print's opacity (${SNC_DECO_TRANSLUCENCY.bands.map((b) => `${b.name} α ${b.alpha}`).join(", ")}, from ${SNC_DECO_TRANSLUCENCY.from}); the fin's see-through dot filled (SNC_DECO_DOT_FILLS); corners rounded to the importer radius`,
    notes: SNC_DECO_NOTES,
  },
};

/** A template's tones for a colour key: the same list for every key (the
 *  emblem), or per key (the transform backs, DFC_BACK_TONES). */
export function tonesFor(def, key) {
  if (!def.tones) return [];
  return typeof def.tones === "function" ? def.tones(key) : def.tones;
}

/** How provenance describes the text-box tokens' re-cut (TOKEN_REGULAR_RECUT). */
function recutTransform(r) {
  return `native 1500x2100, no resample; composited in CC's order, then re-cut: rows ${r.fromY}–${r.toY - 1} (the window's straight sides through the top of the text box) moved down ${r.shift} px as one piece, the rows opened above them filled from the window's sides, each seam cross-faded over ${r.blend} rows (premultiplied); corners rounded to the importer radius`;
}

/** How provenance describes the flip masters' lower-half re-cut
 *  (FLIP_LOWER_RECUT, layout v39). */
function flipLowerRecutTransform(r) {
  return `native 1500x2100, no resample; the lower half re-cut onto the prints: rows ${r.fromY}–${r.splitY - 1} (the window's lower rows, its inner line, the pinline, the upside-down type bar's outline and the first rows of its bevel) moved up ${-r.shiftTop} px and rows ${r.splitY}–${r.toY - 1} (the rest of the bevel, the bar's face, its bottom outline, the pinline below and the text box's top edge into its paper) moved up ${-r.shiftBottom} px, the ${r.shiftBottom - r.shiftTop} rows opened between them the bevel plateau repeated and the ${-r.shiftBottom} rows opened below the block the paper under it; the seams cross-faded over ${r.blendTop} rows inside the window, ${r.blendSplit} at the split and ${r.blendBottom} inside the paper (premultiplied); every row above ${r.fromY + r.shiftTop} and from ${r.toY} on copied 1:1; corners rounded to the importer radius`;
}

/** How provenance describes the textless tokens' re-cut (TOKEN_TEXTLESS_RECUT). */
function textlessRecutTransform(r) {
  return `native 1500x2100, no resample; composited in CC's order, then re-cut: rows ${r.fromY}–${r.toY - 1} (the window's straight sides through the type pill's shadow) moved down ${r.shift} px as one piece over the top ${r.shift} rows of the frame texture below them, the rows opened above them filled from the window's sides and cross-faded over ${r.blend} rows, the shadow's last ${r.blendBottom} rows faded into the texture (premultiplied); corners rounded to the importer radius`;
}

/** How provenance describes the emblem's touches (EMBLEM_RAY_BRIDGE, then
 *  EMBLEM_TONES). */
function emblemTransform(b, [pill, silver, type, box]) {
  const gains = pill.gain.map(([d, g]) => `${g} at ${d}`).join(", ");
  return [
    "native 1500x2100, pixels copied 1:1 (no resample) but for these touches:",
    `the spark's centre ray bridged over (rows ${b.fromY}–${b.toY - 1}, columns ${b.x0}–${b.x1 - 1} blended across from columns ${b.anchors[0]} and ${b.anchors[1]}, opaque; the ray's tip at row ${b.toY}, corners rounded to ${b.radius} px, drawn with its own right edge's profile, sampled on rows ${b.edgeRows[0]}–${b.edgeRows[1] - 1});`,
    `the name pill's body (rows ${pill.fromY}–${pill.toY - 1}, the pixels 4-connected to (${pill.seed.x}, ${pill.seed.y}) with luma ≥ ${pill.minLuma}, inside the pill's dark outline) has its colour multiplied by a gain piecewise-linear in the distance from x ${pill.centreX} (${gains} px) and is made opaque;`,
    `the silver (rows ${silver.bodyFromY}–${silver.bodyToY - 1} but for the spark's pure-white tail and glow; rows ${silver.fromY}–${silver.bodyFromY - 1} and ${silver.bodyToY}–${silver.toY - 1} from either edge to the first pixel of luma ≥ ${silver.stopLuma}) has its colour multiplied by a gain bilinear in the signed offset from x ${silver.centreX} — each half fitted on its own side of the prints, the centre segment joining them — and the row (${silver.gain.length} × ${silver.dx.length} knots, ${Math.min(...silver.gain.flat())}–${Math.max(...silver.gain.flat())});`,
    `the type pill's body (rows ${type.fromY}–${type.toY - 1}) × ${type.gain[0][1]} and the text box (rows ${box.fromY}–${box.toY - 1}, inside its light rim) × ${box.gain[0][1]}, alpha kept;`,
    "corners rounded to the importer radius",
  ].join(" ");
}

/** How provenance describes the full-art textless tokens' re-cut
 *  (M20_TOKEN_TEXTLESS_RECUT). */
function m20TextlessRecutTransform(r) {
  return `native 1500x2100, no resample; composited in CC's order, then re-cut: rows ${r.fromY}–${r.toY - 1} (the type pill with its glow and bottom rim) moved down ${r.shift} px as one piece over the top ${r.shift} rows of the clear lower window, the rows opened above them repeating the clear window and the black ring (hard cuts: only the ring and clear art meet either seam); corners rounded to the importer radius`;
}

/** Templates deliberately NOT imported yet, and why. */
export const CC_DEFERRED = {};

/**
 * Composite RGBA layers (each `{ data, mask?, invert?, opacity?, gain?, recolour?, lumaRamp? }`, raw 8-bit
 * RGBA of the same size; `mask` may be a LIST, whose alphas multiply — CC's
 * intersection) in order: a layer's alpha is multiplied by its
 * mask's ALPHA, then drawn source-over onto the accumulator — exactly CC's
 * drawFrames (a black canvas, the masks drawn 'source-in', the image drawn
 * 'source-in', the result 'source-over'). CC's masks are solid colours
 * (title red, rules green, border black): only their alpha means anything.
 * `invert` keeps the layer everywhere EXCEPT the mask by SUBTRACTING the
 * mask's coverage: alpha − mask alpha (floored at 0). The one inverted mask
 * (4.39's Border) outlines a region the frame image paints itself, and on
 * its anti-aliased inner edge the frame's alpha IS the ring's coverage (the
 * art window is clear): subtraction leaves 0 there. alpha × (1 − mask
 * alpha) left alpha × (1 − alpha) — a 1 px line of α 10–14 at the ring's
 * straight inner edges, up to 64 at its rounded corners — a faint rounded
 * rectangle over the art (owner evidence 2026-09-26). The two agree wherever
 * the mask is 0 or 255 or the frame is opaque (the bars that reach into the
 * ring). `gain` then lifts the layer's alpha and clamps it at 1 (4.33's
 * colourless walker rim). `replace` (4.34) puts the layer IN PLACE of what
 * is under it where the mask covers: a premultiplied lerp from the
 * accumulator to the layer by the mask's alpha (the layer's own alpha kept),
 * so a tinted box stands instead of the dark one below, and the mask's
 * anti-aliased edge blends the two. A `recolour` layer (4.33's gold walker)
 * changes only the colour below it — weight = its alpha relative to the
 * alpha below (at most 1) × mask × opacity × its luminance ramp — and keeps
 * the alpha. Returns a Float32Array RGBA with alpha in 0..1.
 */
export function compositeLayers(images, width, height) {
  const n = width * height;
  const acc = new Float32Array(n * 4);
  for (const [i, img] of images.entries()) {
    if (img.recolour && i === 0) throw new Error("compositeLayers: a recolour layer needs a layer below it");
    for (let p = 0; p < n; p += 1) {
      const o = p * 4;
      let a = img.data[o + 3] / 255;
      if (img.replace && i > 0) {
        const m = img.mask ? img.mask[o + 3] / 255 : 1;
        if (m === 0) continue;
        if (img.opacity !== undefined) a *= img.opacity;
        const ab = acc[o + 3];
        const outA = ab * (1 - m) + a * m;
        for (let c = 0; c < 3; c += 1) {
          acc[o + c] = outA === 0 ? 0 : (acc[o + c] * ab * (1 - m) + img.data[o + c] * a * m) / outA;
        }
        acc[o + 3] = outA;
        continue;
      }
      if (img.erase) {
        // CC's erase (destination-out, TODO 4.6f): the layer's alpha cuts
        // what is below; its colour is never drawn.
        if (i === 0) throw new Error("compositeLayers: an erase layer needs a layer below it");
        if (img.opacity !== undefined) a *= img.opacity;
        acc[o + 3] *= 1 - a;
        continue;
      }
      if (img.recolour) {
        // Colour only: mix into what is below by the layer's weight, keep
        // the alpha below (see `recolour`).
        const below = acc[o + 3];
        if (below === 0 || a === 0) continue;
        let w = Math.min(1, a / below);
        if (img.mask) w *= img.mask[o + 3] / 255;
        if (img.opacity !== undefined) w *= img.opacity;
        if (img.lumaRamp) {
          const [lo, hi] = img.lumaRamp;
          const lum = 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2];
          w *= Math.min(1, Math.max(0, (lum - lo) / (hi - lo)));
        }
        // Paper onto paper only (the see-through Universes Beyond frame):
        // a layer pixel more opaque than `maxAlpha` is that drawing's rim,
        // never its paper; and the colour BELOW must be paper too — its
        // luma ramps the weight the same way, so the lines, rims and bevels
        // of the layers below keep their own pixels.
        if (img.maxAlpha !== undefined && a > img.maxAlpha) continue;
        if (img.belowLumaRamp) {
          const [lo, hi] = img.belowLumaRamp;
          const lum = 0.299 * acc[o] + 0.587 * acc[o + 1] + 0.114 * acc[o + 2];
          w *= Math.min(1, Math.max(0, (lum - lo) / (hi - lo)));
        }
        if (w === 0) continue;
        for (let c = 0; c < 3; c += 1) acc[o + c] = acc[o + c] * (1 - w) + img.data[o + c] * w;
        continue;
      }
      if (img.mask) {
        // A list of masks is CC's intersection (each drawn 'source-in'):
        // their alphas multiply (TODO 4.6.0 — a region through a ramp).
        const m = Array.isArray(img.mask)
          ? img.mask.reduce((k, mask) => k * (mask[o + 3] / 255), 1)
          : img.mask[o + 3] / 255;
        a = img.invert ? Math.max(0, a - m) : a * m;
      }
      if (img.opacity !== undefined) a *= img.opacity;
      if (img.gain !== undefined) a = Math.min(1, a * img.gain);
      if (i === 0) {
        acc[o] = img.data[o];
        acc[o + 1] = img.data[o + 1];
        acc[o + 2] = img.data[o + 2];
        acc[o + 3] = a;
        continue;
      }
      if (a === 0) continue;
      const ab = acc[o + 3];
      const outA = a + ab * (1 - a);
      for (let c = 0; c < 3; c += 1) {
        acc[o + c] = outA === 0 ? 0 : (img.data[o + c] * a + acc[o + c] * ab * (1 - a)) / outA;
      }
      acc[o + 3] = outA;
    }
  }
  return acc;
}

/**
 * Move a horizontal band of an 8-bit RGBA image down (TOKEN_TEXTLESS_RECUT,
 * TOKEN_REGULAR_RECUT): rows [fromY, toY) land `shift` px lower, the `shift`
 * rows that opens at fromY repeat the rows just above it, and the rows below
 * the moved band keep their place, so the band covers the top `shift` rows
 * of what was below it. Each seam is cross-faded in premultiplied space: the top one over
 * `blend` rows, from the original rows into the repeated ones; the bottom
 * one over `blendBottom` rows (default `blend`; 0 = a hard cut), from the
 * moved rows into the original ones. Returns a new buffer.
 */
export function recutBand(buf, width, height, { fromY, toY, shift, blend, blendBottom = blend }) {
  if (
    !(shift > 0) ||
    !(fromY >= shift) ||
    !(toY > fromY) ||
    toY + shift > height ||
    !(blend >= 0) ||
    !(blendBottom >= 0) ||
    fromY + blend > toY + shift - blendBottom
  ) {
    throw new Error(`recutBand: bad band ${JSON.stringify({ fromY, toY, shift, blend, blendBottom, height })}`);
  }
  const out = Buffer.from(buf);
  const row = width * 4;
  const mix = (y, a, b, t) => {
    // premultiplied lerp of row a (weight 1 − t) and row b (weight t) into y
    for (let x = 0; x < width; x += 1) {
      const ia = a * row + x * 4;
      const ib = b * row + x * 4;
      const o = y * row + x * 4;
      const aa = (buf[ia + 3] / 255) * (1 - t);
      const ab = (buf[ib + 3] / 255) * t;
      const alpha = aa + ab;
      for (let c = 0; c < 3; c += 1) {
        out[o + c] = alpha === 0 ? 0 : Math.round((buf[ia + c] * aa + buf[ib + c] * ab) / alpha);
      }
      out[o + 3] = Math.round(alpha * 255);
    }
  };
  for (let y = fromY; y < toY + shift; y += 1) {
    const src = y - shift;
    if (y < fromY + blend) mix(y, y, src, (y - fromY + 1) / (blend + 1));
    else if (y >= toY + shift - blendBottom) mix(y, src, y, (y - (toY + shift - blendBottom) + 1) / (blendBottom + 1));
    else buf.copy(out, y * row, src * row, (src + 1) * row);
  }
  return out;
}

/**
 * The split-bar full-art basics (TODO 4.40): move the type BAR and the
 * MEDALLION that sits on it onto the prints, each by its own whole-px
 * distance (ZEN_BASIC_RECUT, SNC_BASIC_RECUT — measured on every printing
 * of the look). Three steps on an 8-bit RGBA image, nothing resampled:
 *   1. where the medallion is moved (`medallion.dy` ≠ 0), its disc
 *      (radius r + pad) outside the bar's rows (`medallion.keepRows`, else
 *      the moved band's) is cleared to the row's own
 *      pixel just beside the disc (`clearAt`, the art window's α 0 on
 *      these packs — asserted: a cleared pixel must come from α 0);
 *   2. the bar's rows [fromY, toY) move by `bar.dy` (either way); the rows
 *      it leaves repeat the nearest row outside the band (the window's α 0
 *      and the border's black, which run straight down there);
 *   3. the medallion's disc is drawn back from the SOURCE at its own move,
 *      over the moved bar, its edge feathered over `feather` px from the
 *      radius r + pad.
 * Returns a new buffer.
 */
export function recutBarAndMedallion(buf, width, height, { bar, medallion }) {
  const { fromY, toY, dy } = bar;
  const { cx, cy, r, pad, feather, dy: mdy } = medallion;
  const ints = [fromY, toY, dy, cx, cy, r, pad, feather, mdy];
  if (!ints.every(Number.isInteger) || !(toY > fromY) || fromY + Math.min(dy, 0) < 0 || toY + Math.max(dy, 0) > height || !(r > 0) || pad < 0 || feather < 1) {
    throw new Error(`recutBarAndMedallion: bad recut ${JSON.stringify({ bar, medallion, height })}`);
  }
  const row = width * 4;
  const out = Buffer.from(buf);
  const R = r + pad;
  // The bar's own rows inside the disc (default: the moved band's).
  const [keepFrom, keepTo] = medallion.keepRows ?? [fromY, toY];
  // 1. the old medallion's caps, outside the bar, cleared.
  if (mdy !== 0) {
    for (let y = Math.max(0, cy - R); y <= Math.min(height - 1, cy + R); y += 1) {
      if (y >= keepFrom && y < keepTo) continue;
      const half = Math.sqrt(Math.max(0, R * R - (y - cy) * (y - cy)));
      const x0 = Math.max(0, Math.floor(cx - half) - 1);
      const x1 = Math.min(width - 1, Math.ceil(cx + half) + 1);
      const beside = y * row + Math.max(0, x0 - 1) * 4;
      if (buf[beside + 3] !== 0) {
        throw new Error(`recutBarAndMedallion: the pixel beside the medallion at (${x0 - 1}, ${y}) is not clear (α ${buf[beside + 3]})`);
      }
      for (let x = x0; x <= x1; x += 1) buf.copy(out, y * row + x * 4, beside, beside + 4);
    }
  }
  // 2. the bar's rows moved; the rows it leaves repeat the nearest row
  // outside the band.
  const moved = Buffer.from(out);
  const lo = Math.min(fromY, fromY + dy);
  const hi = Math.max(toY, toY + dy);
  for (let y = lo; y < hi; y += 1) {
    let src = y - dy;
    if (src >= fromY && src < toY) {
      moved.copy(out, y * row, src * row, (src + 1) * row);
    } else {
      src = dy > 0 ? fromY - 1 : toY;
      moved.copy(out, y * row, src * row, (src + 1) * row);
    }
  }
  // 3. the medallion, from the source, at its own move.
  const ncy = cy + mdy;
  for (let y = Math.max(0, ncy - R - feather); y <= Math.min(height - 1, ncy + R + feather); y += 1) {
    const sy = y - mdy;
    if (sy < 0 || sy >= height) continue;
    for (let x = Math.max(0, cx - R - feather); x <= Math.min(width - 1, cx + R + feather); x += 1) {
      const d = Math.hypot(x - cx, y - ncy);
      const t = d <= R ? 1 : d >= R + feather ? 0 : 1 - (d - R) / feather;
      if (t === 0) continue;
      const o = y * row + x * 4;
      const s = sy * row + x * 4;
      const as = (buf[s + 3] / 255) * t;
      const ao = (out[o + 3] / 255) * (1 - t);
      const a = as + ao;
      for (let c = 0; c < 3; c += 1) out[o + c] = a === 0 ? 0 : Math.round((buf[s + c] * as + out[o + c] * ao) / a);
      out[o + 3] = Math.round(a * 255);
    }
  }
  return out;
}

/**
 * PipGlyph's own WHITE medallion symbol (TODO 4.40, owner Round 64): CC's
 * white sun (`sw.svg`) keeps only its SHAPE — its alpha — and is repainted
 * as the prints draw it (BFZ #250, AKH #250, MH1 #250, SNC #272, BRO #278:
 * a cream-white sun barely lighter than the bar, set off by a soft dark
 * shadow down and to the left and a dark line round the central disc):
 * every covered pixel takes `fill`, and under the shape a shadow of the
 * shape — moved by (dx, dy) px, box-blurred `blur` px three times (≈ a
 * gaussian), in `shadow` at `shadowOpacity` — shows through its gaps and
 * past its edges. 8-bit RGBA in, a new buffer out; nothing else of CC's
 * pixels (its lavender rim) is kept.
 */
export function shadeWhiteMedallionSymbol(buf, width, height, { fill, shadow, shadowOpacity, dx, dy, blur }) {
  const n = width * height;
  const shape = new Float32Array(n);
  for (let p = 0; p < n; p += 1) shape[p] = buf[p * 4 + 3] / 255;
  // The shadow's coverage: the shape moved, then blurred (separable boxes).
  let sh = new Float32Array(n);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sx = x - dx;
      const sy = y - dy;
      if (sx >= 0 && sy >= 0 && sx < width && sy < height) sh[y * width + x] = shape[sy * width + sx];
    }
  }
  const boxPass = (src, horizontal) => {
    const out = new Float32Array(n);
    const len = horizontal ? width : height;
    const lines = horizontal ? height : width;
    for (let l = 0; l < lines; l += 1) {
      let acc = 0;
      const at = (i) => (horizontal ? l * width + i : i * width + l);
      for (let i = -blur; i <= blur; i += 1) acc += i >= 0 && i < len ? src[at(i)] : 0;
      for (let i = 0; i < len; i += 1) {
        out[at(i)] = acc / (2 * blur + 1);
        const add = i + blur + 1;
        const drop = i - blur;
        if (add < len) acc += src[at(add)];
        if (drop >= 0) acc -= src[at(drop)];
      }
    }
    return out;
  };
  for (let k = 0; k < 3; k += 1) sh = boxPass(boxPass(sh, true), false);
  const out = Buffer.alloc(n * 4);
  for (let p = 0; p < n; p += 1) {
    const a = shape[p];
    const s = Math.min(1, sh[p]) * shadowOpacity * (1 - a);
    const alpha = a + s;
    const o = p * 4;
    for (let c = 0; c < 3; c += 1) out[o + c] = alpha === 0 ? 0 : Math.round((fill[c] * a + shadow[c] * s) / alpha);
    out[o + 3] = Math.round(alpha * 255);
  }
  return out;
}

/** The provenance line of a white medallion symbol's shading. */
export function describeWhiteMedallionSymbol({ fill, shadow, shadowOpacity, dx, dy, blur }) {
  return `PipGlyph's own shading of CC's white sun: its alpha (shape) only, filled ${fill.join(",")}, over a shadow of the shape moved ${dx},${dy} px, blurred ${blur} px ×3, in ${shadow.join(",")} at ${Math.round(shadowOpacity * 100)} % (owner Round 64: the prints' shaded cream sun, BFZ #250 / AKH #250 / MH1 #250 / SNC #272 / BRO #278)`;
}

/** The provenance line of a recutBarAndMedallion recipe. */
export function describeBarRecut({ bar, medallion }) {
  const way = (d) => (d === 0 ? "kept in place" : `moved ${Math.abs(d)} px ${d > 0 ? "down" : "up"}`);
  return `the type bar (rows ${bar.fromY}–${bar.toY - 1}) ${way(bar.dy)} and the medallion (centre ${medallion.cx}, ${medallion.cy}, r ${medallion.r} + ${medallion.pad}) ${way(medallion.dy)}, onto the prints (no resample; the rows the bar leaves repeat the window's clear row / the border's black, the medallion drawn back over the bar with a ${medallion.feather} px feathered edge)`;
}

/**
 * Move a block of an 8-bit RGBA image UP in two pieces (FLIP_LOWER_RECUT):
 * rows [fromY, splitY) land `shiftTop` px higher and rows [splitY, toY)
 * `shiftBottom` px higher (both negative, the top piece moving at least as
 * far), so the rows between the two pieces' new places — splitY + shiftTop
 * up to splitY + shiftBottom — repeat the bottom piece's first rows, and
 * the rows the bottom piece leaves at [toY + shiftBottom, toY) repeat the
 * rows just below it; everything above fromY + shiftTop and from toY on
 * keeps its place. Three seams, each cross-faded in premultiplied space (0
 * = a hard cut): the top one over `blendTop` rows from the original rows
 * into the moved ones, the split over `blendSplit` rows from the top piece's
 * continuation into the bottom piece, the bottom over `blendBottom` rows
 * from the moved rows into the original ones. Returns a new buffer.
 */
export function recutBlockUp(buf, width, height, { fromY, splitY, toY, shiftTop, shiftBottom, blendTop, blendSplit, blendBottom }) {
  const ok =
    Number.isInteger(shiftTop) &&
    Number.isInteger(shiftBottom) &&
    shiftTop < 0 &&
    shiftBottom < 0 &&
    shiftTop <= shiftBottom &&
    Number.isInteger(fromY) &&
    Number.isInteger(splitY) &&
    Number.isInteger(toY) &&
    fromY + shiftTop >= 0 &&
    fromY < splitY &&
    splitY < toY &&
    toY - shiftBottom <= height &&
    [blendTop, blendSplit, blendBottom].every((b) => Number.isInteger(b) && b >= 0) &&
    fromY + shiftTop + blendTop <= splitY + shiftTop &&
    splitY + shiftTop + blendSplit <= toY - blendBottom;
  if (!ok) {
    throw new Error(
      `recutBlockUp: bad block ${JSON.stringify({ fromY, splitY, toY, shiftTop, shiftBottom, blendTop, blendSplit, blendBottom, height })}`,
    );
  }
  const out = Buffer.from(buf);
  const row = width * 4;
  const mix = (y, a, b, t) => {
    // premultiplied lerp of row a (weight 1 − t) and row b (weight t) into y
    for (let x = 0; x < width; x += 1) {
      const ia = a * row + x * 4;
      const ib = b * row + x * 4;
      const o = y * row + x * 4;
      const aa = (buf[ia + 3] / 255) * (1 - t);
      const ab = (buf[ib + 3] / 255) * t;
      const alpha = aa + ab;
      for (let c = 0; c < 3; c += 1) {
        out[o + c] = alpha === 0 ? 0 : Math.round((buf[ia + c] * aa + buf[ib + c] * ab) / alpha);
      }
      out[o + 3] = Math.round(alpha * 255);
    }
  };
  const topStart = fromY + shiftTop;
  const split = splitY + shiftTop;
  // The top piece: its rows, `shiftTop` higher; the first `blendTop` rows
  // fade from the original rows into it.
  for (let y = topStart; y < split; y += 1) {
    const src = y - shiftTop;
    if (y < topStart + blendTop) mix(y, y, src, (y - topStart + 1) / (blendTop + 1));
    else buf.copy(out, y * row, src * row, (src + 1) * row);
  }
  // The bottom piece, `shiftBottom` higher, extended over the rows the two
  // moves open between them (its own first rows again) and below it (the
  // rows under the block); the split fades from the top piece's
  // continuation into it, the bottom seam from it into the original rows.
  for (let y = split; y < toY; y += 1) {
    const src = y - shiftBottom;
    if (y < split + blendSplit) mix(y, y - shiftTop, src, (y - split + 1) / (blendSplit + 1));
    else if (y >= toY - blendBottom) mix(y, src, y, (y - (toY - blendBottom) + 1) / (blendBottom + 1));
    else buf.copy(out, y * row, src * row, (src + 1) * row);
  }
  return out;
}

/**
 * Move every row of an 8-bit RGBA image down `dy` px (4.34: the borderless
 * land's title bar onto its type bar). The rows it opens at the top are
 * transparent; rows pushed past the bottom are dropped. Returns a new
 * buffer.
 */
export function shiftRows(buf, width, height, dy) {
  if (!Number.isInteger(dy) || dy < 0 || dy >= height) {
    throw new Error(`shiftRows: bad shift ${dy} for ${height} rows`);
  }
  const out = Buffer.alloc(buf.length);
  const row = width * 4;
  buf.copy(out, dy * row, 0, (height - dy) * row);
  return out;
}

/**
 * The RGBA at (x, y) of an 8-bit RGBA image, asserted FLAT: its 5×5
 * neighbourhood is that one value (4.34: a title bar's tint is read from
 * the middle of its flat interior, so a source that moved fails the import
 * instead of tinting a box with a bevel's colour).
 */
export function flatPixelAt(buf, width, height, { x, y }) {
  const at = (px, py) => {
    const o = (py * width + px) * 4;
    return [buf[o], buf[o + 1], buf[o + 2], buf[o + 3]];
  };
  const value = at(x, y);
  for (let py = y - 2; py <= y + 2; py += 1) {
    for (let px = x - 2; px <= x + 2; px += 1) {
      if (px < 0 || py < 0 || px >= width || py >= height || at(px, py).some((v, c) => v !== value[c])) {
        throw new Error(`flatPixelAt: (${x}, ${y}) is not in a flat region (${at(px, py)} at (${px}, ${py}) vs ${value})`);
      }
    }
  }
  return value;
}

/**
 * Re-tint a NEUTRAL structure (4.34: genericShowcase's grey 'Land Frame'
 * text box, flat `from`, its bevels lighter and its shadow darker) to the
 * colour `to`: each pixel is `from` lerped toward white or black by some t,
 * and becomes `to` lerped the same way by the same t — the relation every
 * genericShowcase colour frame's box has to its own tint. t is read from
 * the pixel's channel mean (a neutral structure's channels agree); alpha is
 * kept. Returns a new buffer.
 */
/** A layer's colour multiplied per channel as it loads (a layer's
 *  `rgbGain`: the walker pairs' hybrid bars toned onto print —
 *  WALKER_HYBRID_BAR_TONE), alpha untouched; clamped at 255. Returns a new
 *  8-bit RGBA buffer. */
export function scaleRgbRgba8(buf, gain) {
  if (!Array.isArray(gain) || gain.length !== 3 || !gain.every((g) => Number.isFinite(g) && g >= 0)) {
    throw new Error(`scaleRgbRgba8: bad gain ${JSON.stringify(gain)}`);
  }
  const out = Buffer.from(buf);
  for (let o = 0; o < out.length; o += 4) {
    for (let c = 0; c < 3; c += 1) out[o + c] = Math.min(255, Math.round(buf[o + c] * gain[c]));
  }
  return out;
}

export function retintStructure(buf, from, to) {
  const out = Buffer.from(buf);
  const f = (from[0] + from[1] + from[2]) / 3;
  if (!(f > 0 && f < 255)) throw new Error(`retintStructure: \`from\` must be a mid tone, got ${from}`);
  for (let o = 0; o < buf.length; o += 4) {
    const v = (buf[o] + buf[o + 1] + buf[o + 2]) / 3;
    const lighter = v >= f;
    const t = lighter ? (v - f) / (255 - f) : 1 - v / f;
    for (let c = 0; c < 3; c += 1) {
      out[o + c] = Math.round(lighter ? to[c] + t * (255 - to[c]) : to[c] * (1 - t));
    }
  }
  return out;
}

/** Rec. 601 luma of the 8-bit RGBA pixel at byte offset `o`. */
function lumaAt(buf, o) {
  return 0.299 * buf[o] + 0.587 * buf[o + 1] + 0.114 * buf[o + 2];
}

/** A piecewise-linear gain ([[d, g], …], d ascending) at distance `d`,
 *  held at the first / last knot outside them. */
export function gainAt(knots, d) {
  if (d <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i += 1) {
    const [d1, g1] = knots[i];
    if (d <= d1) {
      const [d0, g0] = knots[i - 1];
      return g0 + ((g1 - g0) * (d - d0)) / (d1 - d0);
    }
  }
  return knots[knots.length - 1][1];
}

/**
 * Tone one region of an 8-bit RGBA image (EMBLEM_NAME_PILL_TONE,
 * EMBLEM_TYPE_PILL_TONE, EMBLEM_TEXT_BOX_TONE): the pixels 4-connected to
 * `seed` within rows [fromY, toY) whose luma is ≥ `minLuma` — a darker
 * outline bounds the region — get their colour multiplied by
 * gainAt(gain, |x − centreX|) (rounded, clamped to 255) and alpha 255, or
 * their own alpha with `keepAlpha`. Everything else is copied as it is.
 * Returns a new buffer.
 */
export function toneRegion(buf, width, height, { seed, fromY, toY, minLuma, centreX, gain, keepAlpha = false }) {
  const knotsOk =
    Array.isArray(gain) &&
    gain.length > 0 &&
    gain.every(([d, g], i) => Number.isFinite(d) && Number.isFinite(g) && g >= 0 && (i === 0 || d > gain[i - 1][0]));
  if (
    !(fromY >= 0) ||
    !(toY > fromY) ||
    toY > height ||
    !knotsOk ||
    !(seed.x >= 0 && seed.x < width && seed.y >= fromY && seed.y < toY)
  ) {
    throw new Error(`toneRegion: bad tone ${JSON.stringify({ seed, fromY, toY, minLuma, gain, width, height })}`);
  }
  const out = Buffer.from(buf);
  const start = seed.y * width + seed.x;
  if (lumaAt(buf, start * 4) < minLuma) {
    throw new Error(`toneRegion: the seed (${seed.x}, ${seed.y}) is darker than luma ${minLuma} — not inside the region`);
  }
  const taken = new Uint8Array(width * height);
  const stack = [start];
  taken[start] = 1;
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    const y = (p - x) / width;
    const o = p * 4;
    const g = gainAt(gain, Math.abs(x - centreX));
    for (let c = 0; c < 3; c += 1) out[o + c] = Math.min(255, Math.round(buf[o + c] * g));
    if (!keepAlpha) out[o + 3] = 255;
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]) {
      if (nx < 0 || nx >= width || ny < fromY || ny >= toY) continue;
      const q = ny * width + nx;
      if (taken[q] || lumaAt(buf, q * 4) < minLuma) continue;
      taken[q] = 1;
      stack.push(q);
    }
  }
  return out;
}

/** Knots at `v`: the segment [i, i + 1] and the fraction along it, held
 *  at the ends. */
function knotAt(knots, v) {
  if (v <= knots[0]) return [0, 0];
  const last = knots.length - 1;
  if (v >= knots[last]) return [Math.max(0, last - 1), last === 0 ? 0 : 1];
  let i = 0;
  while (v > knots[i + 1]) i += 1;
  return [i, (v - knots[i]) / (knots[i + 1] - knots[i])];
}

/** EMBLEM_SILVER_TONE's gain at (dx, y), dx = x − centreX (negative on the
 *  left): bilinear in the knots `dx` × `rows`, held past the outer ones — so
 *  each half follows its own knots and the segment between the halves'
 *  innermost knots joins them without a seam. */
export function silverGainAt({ dx: dxKnots, rows, gain }, dx, y) {
  const [i, t] = knotAt(dxKnots, dx);
  const [j, u] = knotAt(rows, y);
  const i1 = Math.min(i + 1, dxKnots.length - 1);
  const j1 = Math.min(j + 1, rows.length - 1);
  return (
    gain[j][i] * (1 - t) * (1 - u) + gain[j][i1] * t * (1 - u) + gain[j1][i] * (1 - t) * u + gain[j1][i1] * t * u
  );
}

/**
 * Tone the emblem's silver (EMBLEM_SILVER_TONE): in rows [bodyFromY,
 * bodyToY) every pixel with alpha > 0 but the translucent pure-white ones
 * (the spark's tail and glow); in rows [fromY, bodyFromY) and [bodyToY,
 * toY), each row from either edge inwards up to (not including) its first
 * pixel of luma ≥ `stopLuma` — the silver beside the bars, not the bars'
 * rims. Colour × silverGainAt(spec, x − centreX, y), rounded, clamped to
 * 255; alpha kept. Returns a new buffer.
 */
export function toneSilver(buf, width, height, spec) {
  const { fromY, bodyFromY, bodyToY, toY, stopLuma, centreX, dx, rows, gain } = spec;
  const ascending = (k) => Array.isArray(k) && k.length > 0 && k.every((v, i) => Number.isFinite(v) && (i === 0 || v > k[i - 1]));
  if (
    !(fromY >= 0 && fromY <= bodyFromY && bodyFromY < bodyToY && bodyToY <= toY && toY <= height) ||
    !ascending(dx) ||
    !ascending(rows) ||
    !Array.isArray(gain) ||
    gain.length !== rows.length ||
    !gain.every((r) => Array.isArray(r) && r.length === dx.length && r.every((g) => Number.isFinite(g) && g >= 0))
  ) {
    throw new Error(`toneSilver: bad tone ${JSON.stringify({ fromY, bodyFromY, bodyToY, toY, dx, rows, width, height })}`);
  }
  const out = Buffer.from(buf);
  const tone = (x, y) => {
    const o = (y * width + x) * 4;
    if (buf[o + 3] === 0) return;
    const g = silverGainAt(spec, x - centreX, y);
    for (let c = 0; c < 3; c += 1) out[o + c] = Math.min(255, Math.round(buf[o + c] * g));
  };
  for (let y = fromY; y < toY; y += 1) {
    if (y >= bodyFromY && y < bodyToY) {
      for (let x = 0; x < width; x += 1) {
        const o = (y * width + x) * 4;
        const pureWhite = buf[o] === 255 && buf[o + 1] === 255 && buf[o + 2] === 255;
        if (pureWhite && buf[o + 3] < 255) continue;
        tone(x, y);
      }
      continue;
    }
    let x = 0;
    for (; x < width && lumaAt(buf, (y * width + x) * 4) < stopLuma; x += 1) tone(x, y);
    // A row with no rim (the strip above the name bar) was toned whole.
    for (let r = width - 1; r > x && lumaAt(buf, (y * width + r) * 4) < stopLuma; r -= 1) tone(r, y);
  }
  return out;
}

/**
 * Tone a MASKED region of an 8-bit RGBA image (TODO 5.1a, the transform
 * backs' bars and box — DFC_BACK_TONES): every pixel the mask's alpha
 * covers has its colour multiplied by `gain`, weighted by the mask's
 * coverage (an anti-aliased mask edge blends) and faded to ×1 across the
 * pixel's own luma from `lumaRamp[0]` (the whole gain) to `lumaRamp[1]`
 * (none) — the well's white ring, the ▼ glyph and the light rims inside
 * CC's Title mask keep their tone while the bar's flat face takes the gain.
 * Rounded, clamped to 255; alpha kept. Returns a new buffer. `mask` is the
 * mask's raw RGBA at the image's size.
 */
export function toneMasked(buf, width, height, mask, { gain, lumaRamp = [...DFC_BACK_TONE_LUMA_RAMP] }) {
  const [lo, hi] = lumaRamp;
  const ramped = isRampedGain(gain);
  if ((!ramped && !(Number.isFinite(gain) && gain >= 0)) || !(lo >= 0 && hi > lo && hi <= 255)) {
    throw new Error(`toneMasked: bad tone ${JSON.stringify({ gain, lumaRamp })}`);
  }
  const n = width * height;
  if (!mask || mask.length !== n * 4) throw new Error(`toneMasked: the mask is not ${width}x${height} RGBA`);
  // A ramped gain (TODO 5.1d, a pair back's text box): the left colour's
  // gain lerped into the right's across the ramp, per column — the box
  // under it is the two colours' boxes lerped across the same ramp.
  const gainAt = ramped ? rampedGainRow(gain, width) : null;
  const out = Buffer.from(buf);
  for (let p = 0; p < n; p += 1) {
    const o = p * 4;
    const m = mask[o + 3] / 255;
    if (m === 0 || buf[o + 3] === 0) continue;
    const l = lumaAt(buf, o);
    // 1 at or below lo, 0 at or above hi (smoothstep between).
    const t = l <= lo ? 1 : l >= hi ? 0 : 1 - ((l - lo) / (hi - lo)) ** 2 * (3 - 2 * ((l - lo) / (hi - lo)));
    const g = 1 + ((gainAt ? gainAt[p % width] : gain) - 1) * m * t;
    if (g === 1) continue;
    for (let c = 0; c < 3; c += 1) out[o + c] = Math.min(255, Math.round(buf[o + c] * g));
  }
  return out;
}

/** A tone gain that changes across the card: `{ left, right, ramp }` — the
 *  left gain up to the ramp's start, the right from its end, lerped between
 *  (pair-ramp.mjs rampShare; TODO 5.1d, the pair backs' box). */
export function isRampedGain(gain) {
  return Boolean(gain) && typeof gain === "object" && Number.isFinite(gain.left) && Number.isFinite(gain.right) && Array.isArray(gain.ramp);
}

/** The per-column gains of a ramped gain over `width` columns (pixel
 *  centres, % of the width — the ramp mask's own rule). */
export function rampedGainRow({ left, right, ramp }, width) {
  if (!(left >= 0 && right >= 0)) throw new Error(`rampedGainRow: bad gains ${left} / ${right}`);
  const row = new Float64Array(width);
  for (let x = 0; x < width; x += 1) row[x] = left + (right - left) * rampShare(((x + 0.5) / width) * 100, ramp);
  return row;
}

/** One entry of a recipe's `tones`: the silver (it has `bodyFromY`), a
 *  masked region (it names a `mask`; `masks` maps the mask path to its raw
 *  RGBA at the image's size) or an outlined region (toneRegion). */
export function applyTone(buf, width, height, tone, masks = {}) {
  if ("bodyFromY" in tone) return toneSilver(buf, width, height, tone);
  if ("mask" in tone) return toneMasked(buf, width, height, masks[tone.mask], tone);
  return toneRegion(buf, width, height, tone);
}

/**
 * Close the frame over the top of a clear ray (EMBLEM_RAY_BRIDGE; see it for
 * the why). On an 8-bit RGBA composite:
 *  1. the ray's right edge profile — on rows [edgeRows), the edge's α-½ line
 *     (scanning right from x0 + 10 for the first α ≥ ½ past the clear run)
 *     and the mean colour 0–10 px outside it, by whole px of distance; the
 *     outline's colour is the mean at 2–4 px, the silver's at 10;
 *  2. the ray's two edges at row `toY` (the α-½ lines of the clear run
 *     scanning right from x0), xl and xr;
 *  3. rows [fromY, toY) × columns [x0, x1): each row's pixels at the two
 *     anchors blended across (alpha 255); left of xl, the frame's own pixels
 *     fade back in over the last `fadeRows` rows;
 *  4. the tip: every pixel within the profile's reach of the rounded-top
 *     cut-out (top edge at toY, from xl to xr, corners of `radius`) — above
 *     it, or in its rounded corners — takes the outline's colour mixed
 *     towards the silver under it by the profile at that distance, and
 *     towards it again by ((xr − x) / (xr − xl)) ^ fadePow (light at the
 *     left edge); a rounded corner's pixels take its alpha from the distance
 *     (½ px anti-aliasing), never less than their own.
 * Returns a new buffer.
 */
export function bridgeRayTip(buf, width, height, { fromY, toY, x0, x1, anchors, fadeRows, radius, fadePow, edgeRows }) {
  if (
    !(fromY >= 0 && toY > fromY && toY + radius + 1 < height) ||
    !(anchors[0] >= 0 && anchors[0] < x0 && x0 < x1 && x1 <= anchors[1] && anchors[1] < width) ||
    !(fadeRows > 0 && fadeRows <= toY - fromY) ||
    !(radius >= 0 && fadePow > 0) ||
    !(edgeRows[0] > toY && edgeRows[1] > edgeRows[0] && edgeRows[1] <= height)
  ) {
    throw new Error(`bridgeRayTip: bad bridge ${JSON.stringify({ fromY, toY, x0, x1, anchors, fadeRows, radius, fadePow, edgeRows })}`);
  }
  const at = (x, y) => (y * width + x) * 4;
  const alpha = (x, y) => buf[at(x, y) + 3] / 255;
  const rgb = (x, y) => [buf[at(x, y)], buf[at(x, y) + 1], buf[at(x, y) + 2]];
  const luma3 = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  /** The α-½ lines of the first clear run right of `from` on row y. */
  const edges = (y, from) => {
    let x = from;
    while (x < x1 && alpha(x, y) >= 0.5) x += 1;
    if (x >= x1 || x === 0) return null;
    const left = x - 0.5 + (alpha(x - 1, y) - 0.5) / (alpha(x - 1, y) - alpha(x, y));
    while (x < x1 && alpha(x, y) < 0.5) x += 1;
    if (x >= x1) return null;
    const right = x - 0.5 + (0.5 - alpha(x - 1, y)) / (alpha(x, y) - alpha(x - 1, y));
    return { left, right, firstOpaque: x };
  };
  // 1. The right edge's profile.
  const sums = Array.from({ length: 11 }, () => [0, 0, 0, 0]);
  for (let y = edgeRows[0]; y < edgeRows[1]; y += 1) {
    const e = edges(y, x0);
    if (!e) throw new Error(`bridgeRayTip: no clear ray on row ${y}`);
    for (let x = e.firstOpaque; x <= e.firstOpaque + 10 && x < width; x += 1) {
      const d = Math.round(x + 0.5 - e.right);
      if (d < 0 || d > 10) continue;
      const c = rgb(x, y);
      for (let k = 0; k < 3; k += 1) sums[d][k] += c[k];
      sums[d][3] += 1;
    }
  }
  const mean = (d) => {
    if (!sums[d][3]) throw new Error(`bridgeRayTip: no edge sample ${d} px out`);
    return sums[d].slice(0, 3).map((v) => v / sums[d][3]);
  };
  const outline = [0, 1, 2].map((k) => (mean(2)[k] + mean(3)[k] + mean(4)[k]) / 3);
  const lo = luma3(outline);
  const hi = luma3(mean(10));
  /** 0 = the outline, 1 = the silver, at `d` px out (0 inside 2 px). */
  const profile = [0, 0, ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => Math.min(1, Math.max(0, (luma3(mean(d)) - lo) / (hi - lo))))];
  const profileAt = (d) => {
    if (d >= 10) return 1;
    const i = Math.floor(d);
    return profile[i] + (profile[i + 1] - profile[i]) * (d - i);
  };
  // 2. The ray's edges where its new tip sits.
  const tip = edges(toY, x0);
  if (!tip) throw new Error(`bridgeRayTip: no clear ray on row ${toY}`);
  const { left: xl, right: xr } = tip;
  const out = Buffer.from(buf);
  // 3. The silver closed over.
  const base = new Float64Array((toY - fromY) * (x1 - x0) * 3);
  for (let y = fromY; y < toY; y += 1) {
    const a = rgb(anchors[0], y);
    const b = rgb(anchors[1], y);
    for (let x = x0; x < x1; x += 1) {
      const t = (x - anchors[0]) / (anchors[1] - anchors[0]);
      const keep = x + 0.5 < xl ? Math.min(1, Math.max(0, (y + 0.5 - (toY - fadeRows)) / fadeRows)) : 0;
      const own = rgb(x, y);
      const o = at(x, y);
      const bi = ((y - fromY) * (x1 - x0) + (x - x0)) * 3;
      for (let k = 0; k < 3; k += 1) {
        const v = (a[k] * (1 - t) + b[k] * t) * (1 - keep) + own[k] * keep;
        base[bi + k] = v;
        out[o + k] = Math.round(v);
      }
      out[o + 3] = 255;
    }
  }
  // 4. The tip.
  const leftSilver = rgb(Math.floor(xl) - 1, toY);
  for (let y = fromY; y <= toY + Math.ceil(radius); y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const qx = Math.max(xl + radius - cx, cx - (xr - radius), 0);
      const qy = Math.max(toY + radius - cy, 0);
      const d = Math.hypot(qx, qy) - radius;
      const o = at(x, y);
      if (y >= toY && (d <= -0.5 || buf[o + 3] === 255)) continue;
      if (d >= 10) continue;
      const f = Math.min(1, Math.max(0, (xr - cx) / (xr - xl))) ** fadePow;
      const p = profileAt(Math.max(d, 0));
      const w = p + (1 - p) * f;
      const under = y < toY ? [0, 1, 2].map((k) => base[((y - fromY) * (x1 - x0) + (x - x0)) * 3 + k]) : cx < (xl + xr) / 2 ? leftSilver : outline;
      for (let k = 0; k < 3; k += 1) out[o + k] = Math.min(255, Math.max(0, Math.round(outline[k] * (1 - w) + under[k] * w)));
      out[o + 3] = y < toY ? 255 : Math.max(buf[o + 3], Math.round(Math.min(1, Math.max(0, d + 0.5)) * 255));
    }
  }
  return out;
}

/** Alpha out everything outside a rounded rectangle (1 px anti-aliased). */
export function roundCorners(acc, width, height, radius) {
  const r = radius;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cx = x < r ? r - x - 0.5 : x >= width - r ? x - (width - r) + 0.5 : 0;
      const cy = y < r ? r - y - 0.5 : y >= height - r ? y - (height - r) + 0.5 : 0;
      if (cx === 0 || cy === 0) continue;
      const d = Math.sqrt(cx * cx + cy * cy) - r;
      if (d <= -0.5) continue;
      const k = d >= 0.5 ? 0 : 0.5 - d;
      acc[(y * width + x) * 4 + 3] *= k;
    }
  }
}

/** Same as roundCorners, on 8-bit RGBA (after the final downscale): the
 *  card corner mask the bake applies too (lib/cards/card-corner.ts, TODO
 *  3.26), so a master and a bake cut at one radius agree pixel for pixel. */
export function roundCornersRgba8(buf, width, height, radius, keep = []) {
  // A recipe's `keepCorners` (TODO 4.11: the ring's top corners, design that
  // runs into the corner on print): those corner boxes are put back after
  // the cut, so a square output keeps them (lib/frames/square-corners.ts
  // "frame"); every round output cuts them at render.
  const n = Math.ceil(radius);
  const boxes = keep.map((corner) => {
    const x0 = corner === "tr" || corner === "br" ? width - n : 0;
    const y0 = corner === "bl" || corner === "br" ? height - n : 0;
    const saved = Buffer.alloc(n * n * 4);
    for (let y = 0; y < n; y += 1) Buffer.from(buf.buffer, buf.byteOffset, buf.length).copy(saved, y * n * 4, ((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + n) * 4);
    return { x0, y0, saved };
  });
  applyCardCornerMask(buf, width, height, radius);
  for (const { x0, y0, saved } of boxes) {
    for (let y = 0; y < n; y += 1) buf.set(saved.subarray(y * n * 4, (y + 1) * n * 4), ((y0 + y) * width + x0) * 4);
  }
}

/** Crop `box` out of an 8-bit RGBA image, keeping only what the mask's
 *  ALPHA covers (same size as the image; alpha multiplied, colour kept). */
export function cutThroughMask(buf, mask, width, box) {
  const out = Buffer.alloc(box.width * box.height * 4);
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const src = ((box.y + y) * width + box.x + x) * 4;
      const dst = (y * box.width + x) * 4;
      out[dst] = buf[src];
      out[dst + 1] = buf[src + 1];
      out[dst + 2] = buf[src + 2];
      out[dst + 3] = Math.round((buf[src + 3] * mask[src + 3]) / 255);
    }
  }
  return out;
}

/**
 * A mask's full-alpha INTERIOR as a 0/1 map, eroded by `erodePx` pixels
 * (4-neighbourhood iterations): 1 where the mask's alpha is 255 and every
 * pixel within `erodePx` of it is too (TODO 5.1c: the strip rider's cut
 * runs inside the tab's dark outline). `mask` is raw RGBA at width × height.
 */
export function insideMaskEroded(mask, width, height, erodePx) {
  const n = width * height;
  if (!mask || mask.length !== n * 4) throw new Error(`insideMaskEroded: the mask is not ${width}x${height} RGBA`);
  if (!(Number.isInteger(erodePx) && erodePx >= 0)) throw new Error(`insideMaskEroded: bad erosion ${erodePx}`);
  let cur = new Uint8Array(n);
  for (let p = 0; p < n; p += 1) cur[p] = mask[p * 4 + 3] === 255 ? 1 : 0;
  for (let i = 0; i < erodePx; i += 1) {
    const next = new Uint8Array(n);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const p = y * width + x;
        next[p] = cur[p] && cur[p - 1] && cur[p + 1] && cur[p - width] && cur[p + width] ? 1 : 0;
      }
    }
    cur = next;
  }
  return cur;
}

/**
 * A 0/1 map snapped to `block` × `block` px blocks aligned to the image's
 * origin: a block is kept whole when every pixel of it is set, else dropped
 * (TODO 5.1c: with `block` 2 the 750 bake's 2:1 resample reads exactly one
 * block per output pixel, so the cut's alpha lands 0 / 255 there too). A
 * `block` of 1 is the map itself.
 */
export function snapToBlocks(map, width, height, block) {
  if (!(Number.isInteger(block) && block >= 1)) throw new Error(`snapToBlocks: bad block ${block}`);
  if (map.length !== width * height) throw new Error(`snapToBlocks: the map is not ${width}x${height}`);
  if (block === 1) return map;
  const out = new Uint8Array(width * height);
  for (let y = 0; y + block <= height; y += block) {
    for (let x = 0; x + block <= width; x += block) {
      let all = true;
      for (let dy = 0; dy < block && all; dy += 1) for (let dx = 0; dx < block; dx += 1) if (!map[(y + dy) * width + x + dx]) { all = false; break; }
      if (!all) continue;
      for (let dy = 0; dy < block; dy += 1) for (let dx = 0; dx < block; dx += 1) out[(y + dy) * width + x + dx] = 1;
    }
  }
  return out;
}

/** The strip rider's cut for a template's spec (MDFC_STRIP_CUTS): the
 *  mask's full-alpha interior, eroded by `spec.erode` px and snapped to
 *  `spec.snap`-px blocks of the HD grid. `mask` is raw RGBA at width ×
 *  height. */
export function stripRiderInterior(mask, width, height, spec) {
  return snapToBlocks(insideMaskEroded(mask, width, height, spec.erode), width, height, spec.snap);
}

/**
 * The strip rider piece of one master (TODO 5.1c): `box` cropped out of the
 * master's 8-bit RGBA, the colour the master's everywhere, the alpha the
 * master's where `inside` (insideMaskEroded) is set and 0 elsewhere — never
 * a partial pixel of the cut's own, so a piece drawn 1:1 over its master is
 * the master (0 px differ at HD, and at the 750 bake too when `inside` is
 * the block-snapped interior of stripRiderInterior).
 */
export function cutStripRider(master, inside, width, box) {
  const out = Buffer.alloc(box.width * box.height * 4);
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const sx = box.x + x;
      const sy = box.y + y;
      const src = (sy * width + sx) * 4;
      const dst = (y * box.width + x) * 4;
      out[dst] = master[src];
      out[dst + 1] = master[src + 1];
      out[dst + 2] = master[src + 2];
      out[dst + 3] = inside[sy * width + sx] ? master[src + 3] : 0;
    }
  }
  return out;
}

/**
 * What a cut strip piece must be: alpha 255 inside the eroded mask and 0
 * outside (no partial pixel — the master is opaque there), the colour the
 * master's on every opaque pixel, nothing inside the mask left clear, and
 * the mask's interior entirely inside the box. Returns the counts and the
 * failures.
 */
export function stripRiderFindings(piece, master, inside, width, height, box) {
  let opaque = 0;
  let partial = 0;
  let colourOff = 0;
  let outsideAlpha = 0;
  let insideClear = 0;
  let insideOutsideBox = 0;
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const sx = box.x + x;
      const sy = box.y + y;
      const src = (sy * width + sx) * 4;
      const dst = (y * box.width + x) * 4;
      const a = piece[dst + 3];
      const inner = inside[sy * width + sx] === 1;
      if (a === 255) opaque += 1;
      else if (a > 0) partial += 1;
      if (inner && a === 0) insideClear += 1;
      if (!inner && a !== 0) outsideAlpha += 1;
      if (a > 0 && (piece[dst] !== master[src] || piece[dst + 1] !== master[src + 1] || piece[dst + 2] !== master[src + 2])) colourOff += 1;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (inside[y * width + x] && (x < box.x || x >= box.x + box.width || y < box.y || y >= box.y + box.height)) insideOutsideBox += 1;
    }
  }
  const failures = [];
  if (partial) failures.push(`${partial} partial-alpha px (the cut must be 0 / 255)`);
  if (colourOff) failures.push(`${colourOff} px whose colour is not the master's`);
  if (outsideAlpha) failures.push(`${outsideAlpha} px with alpha outside the eroded mask`);
  if (insideClear) failures.push(`${insideClear} px clear inside the eroded mask (the master has a clear pixel in the tab?)`);
  if (insideOutsideBox) failures.push(`${insideOutsideBox} px of the eroded mask fall outside the piece's box`);
  if (opaque === 0) failures.push("no opaque pixel at all");
  return { opaque, partial, colourOff, outsideAlpha, insideClear, insideOutsideBox, failures };
}

/** Float accumulator → 8-bit RGBA bytes. */
export function toRgba8(acc) {
  const out = Buffer.alloc(acc.length);
  for (let i = 0; i < acc.length; i += 4) {
    out[i] = Math.round(acc[i]);
    out[i + 1] = Math.round(acc[i + 1]);
    out[i + 2] = Math.round(acc[i + 2]);
    out[i + 3] = Math.round(acc[i + 3] * 255);
  }
  return out;
}

/** One layer as provenance prints it: "src", "src through mask",
 *  "src through maskA ∩ maskB", "src outside mask", "… at 35%", "… recolouring
 *  the layers below …", and 4.34's "src moved down N px replacing through
 *  mask", "src re-tinted from r,g,b to the tint of other at (x, y) replacing
 *  through mask". */
export function describeLayer(l) {
  // One of the template's own finished masters (TODO 4.6h, builtLayer).
  if (typeof l.built === "string") {
    const on = l.cutOf ? ` (each on the cut of ${l.cutOf}${l.untoned ? ", as drawn: no tones" : ""})` : l.untoned ? " (each as drawn: no tones)" : "";
    return l.right
      ? `(built:${l.built} | built:${l.right} across ${rampName(l.ramp)})${on} through the regions ${l.regions.join(" + ")}`
      : `built:${l.built}`;
  }
  const moved = l.dy ? ` moved down ${l.dy} px` : l.barRecut ? " with its bar and medallion moved onto the prints (barRecut)" : "";
  // A pair's box (TODO 4.56): re-tinted twice, the two lerped across a ramp.
  const tintAt = (t) => `${t.src} at (${t.x}, ${t.y})`;
  const tint = l.retint
    ? l.retint.tintOfRight
      ? ` re-tinted from ${l.retint.from.join(",")} to the tints of (${tintAt(l.retint.tintOf)} | ${tintAt(l.retint.tintOfRight)} across ${rampName(l.retint.ramp)})`
      : ` re-tinted from ${l.retint.from.join(",")} to the tint of ${tintAt(l.retint.tintOf)}`
    : "";
  const masks = Array.isArray(l.mask) ? l.mask.join(" ∩ ") : l.mask;
  const mask = masks ? ` ${l.replace ? "replacing through" : l.invert ? "outside" : "through"} ${masks}${l.maskBarRecut ? " (the mask's bar and medallion moved as the frame's: barRecut)" : ""}${l.maskDilateRows ? ` (dilated ${l.maskDilateRows} rows up and down: maskDilateRows)` : ""}` : "";
  const gain = l.gain !== undefined ? ` with its alpha ×${l.gain.toFixed(4)} (clamped at 1)` : "";
  // A layer's colour toned per channel as it loads (the walker pairs'
  // hybrid bars, scaleRgbRgba8).
  const rgb = l.rgbGain ? ` with its colour × ${l.rgbGain.join(" / ")}` : "";
  // A pair layer (pairLayer, TODO 4.6b): two files blended across a ramp.
  const src = l.right ? `(${l.src} | ${l.right} across ${rampName(l.ramp)})` : l.src;
  // A layer at CC's bounds (4.6f's floating crown pieces), and CC's erase.
  const at = l.at ? ` at ${l.at.leftPct}/${l.at.topPct}/${l.at.widthPct}×${l.at.heightPct} %` : "";
  if (l.erase) return `${src}${at} erased from the layers below (CC's erase: destination-out)`;
  if (l.recolour) {
    const ramp = l.lumaRamp ? `, weighted by its own luminance from ${l.lumaRamp[0]} (0) to ${l.lumaRamp[1]} (full)` : "";
    const below = l.belowLumaRamp ? ` and by the luminance below from ${l.belowLumaRamp[0]} (0) to ${l.belowLumaRamp[1]} (full)` : "";
    const cap = l.maxAlpha !== undefined ? `, never where its own alpha is above ${Math.round(l.maxAlpha * 255)}` : "";
    return `${src}${mask} recolouring the layers below (their alpha kept)${l.opacity !== undefined ? ` at ${Math.round(l.opacity * 100)}%` : ""}${ramp}${below}${cap}`;
  }
  // A layer kept to a rectangle (TODO 4.5e: the leveler pack's pinline).
  const within = l.within ? ` within ${l.within.x},${l.within.y} ${l.within.width}×${l.within.height} px` : "";
  return `${src}${at}${moved}${tint}${rgb}${mask}${within}${l.opacity !== undefined ? ` at ${Math.round(l.opacity * 100)}%` : ""}${gain}`;
}

/** One `finish` composite as provenance prints it. */
export function describeFinish(f) {
  const only = f.colors ? ` (colour${f.colors.length > 1 ? "s" : ""} ${f.colors.join(", ")} only)` : "";
  if (f.op === "opaque") return `every pixel through ${f.mask} made opaque in its own colour (α' = α + (255 − α) × mask)${only}`;
  if (f.op === "tint") {
    return `a flat rgb(${f.rgb.join(", ")}) at ${Math.round(f.opacity * 100)}% source-over through ${f.mask}, on the pixels CC draws translucent (full weight at α ≤ ${f.alphaFull}, none at α ≥ ${f.alphaNone})${only}`;
  }
  if (f.op === "rampGain") {
    return `a gain × ${f.gain.join(" / ")} on the ${f.side} side of the ${f.ramp.join("→")} %W ramp (fading across it) through ${f.mask}, on the pixels CC draws translucent (full weight at α ≤ ${f.alphaFull}, none at α ≥ ${f.alphaNone})${only}`;
  }
  throw new Error(`describeFinish: unknown op ${JSON.stringify(f)}`);
}

/** The `finish` composites one colour of a template takes, in order: a
 *  composite with `colors` applies to those colour keys only (round 14's
 *  colourless type pill: the plain templates' `c`). */
export function finishFor(def, key) {
  return (def.finish ?? []).filter((f) => !f.colors || f.colors.includes(key));
}

/**
 * The `finish` composites (TODO 4.48 / 4.50, owner decisions 2026-09-29):
 * PipGlyph composites over an 8-bit RGBA composite of CC's layers, each
 * through a mask (its ALPHA, same size as the image; `masks` maps the mask
 * path to its raw RGBA), in order. Colours are straight (not premultiplied).
 *   "opaque" — each pixel the mask covers keeps its colour and gains
 *              coverage: α' = α + (255 − α) × mask. (Every pixel a pack's
 *              Type mask covers is pill: its outline, bevel and interior.)
 *   "tint"   — a flat `rgb` drawn source-over at `opacity` × mask × w,
 *              where w = 1 at α ≤ alphaFull, 0 at α ≥ alphaNone, linear
 *              between: only what CC draws translucent takes it.
 * Returns a new buffer.
 */
export function compositeFinish(buf, width, height, finish, masks) {
  const out = Buffer.from(buf);
  const n = width * height;
  for (const f of finish) {
    const mask = masks[f.mask];
    if (!mask || mask.length !== n * 4) throw new Error(`compositeFinish: no ${width}x${height} mask for ${f.mask}`);
    for (let p = 0; p < n; p += 1) {
      const o = p * 4;
      const m = mask[o + 3] / 255;
      if (m === 0) continue;
      const a = out[o + 3];
      if (f.op === "opaque") {
        out[o + 3] = Math.round(a + (255 - a) * m);
        continue;
      }
      if (f.op === "rampGain") {
        // A per-channel gain on one SIDE of a pair's ramp (TODO 4.48: the
        // white half of a two-colour name pill toned to print's metal): full
        // weight where that side's share is 1, fading across the ramp, only on
        // what CC draws translucent (alphaFull / alphaNone, as "tint"); hue
        // and bevel kept (a multiplication, not a flat colour).
        const x = p % width;
        const share = rampShare(((x + 0.5) / width) * 100, f.ramp);
        const side = f.side === "left" ? 1 - share : share;
        const wa = a <= f.alphaFull ? 1 : a >= f.alphaNone ? 0 : (f.alphaNone - a) / (f.alphaNone - f.alphaFull);
        const w = m * side * wa;
        if (w === 0) continue;
        for (let c = 0; c < 3; c += 1) out[o + c] = Math.min(255, Math.max(0, Math.round(out[o + c] * (1 + (f.gain[c] - 1) * w))));
        continue;
      }
      if (f.op !== "tint") throw new Error(`compositeFinish: unknown op ${f.op}`);
      const w = a <= f.alphaFull ? 1 : a >= f.alphaNone ? 0 : (f.alphaNone - a) / (f.alphaNone - f.alphaFull);
      const t = f.opacity * m * w;
      if (t === 0) continue;
      const ab = a / 255;
      const outA = t + ab * (1 - t);
      for (let c = 0; c < 3; c += 1) {
        out[o + c] = Math.round((f.rgb[c] * t + out[o + c] * ab * (1 - t)) / outA);
      }
      out[o + 3] = Math.round(outA * 255);
    }
  }
  return out;
}


/** The crowned twins a template with its crown baked into the masters may
 *  build (TODO 4.6f: the borderless floating crown): the seven colours, the
 *  ten pairs and the ten hybrid pairs, each `-legendary`
 *  (lib/cards/frame-reference-registry.ts LEGENDARY_MASTER_KEYS). */
// …and `a-legendary`: the artifact stand-in's crowned twin on the borderless
// double-faced bodies (TODO 5.7; built by scripts/build-dfc-borderless-frames.mjs).
export const LEGENDARY_MASTER_KEYS = [...[...COLORS, ...TWO_COLOR_PAIRS, ...TWO_COLOR_PAIRS.map((pair) => `${pair}-h`)].map(legendaryKey), legendaryKey("a")];

/** Every master key a recipe may name, in build order: the seven colours,
 *  then the two-colour pair masters (TODO 4.6b: gold-split `<pair>`, hybrid
 *  `<pair>-h`; lib/cards/frame-reference-registry.ts TWO_COLOR_MASTER_KEYS),
 *  then the crowned twins (4.6f). */
export const MASTER_KEYS = ["a", ...COLORS, ...TWO_COLOR_PAIRS, ...TWO_COLOR_PAIRS.map((pair) => `${pair}-h`), ...LEGENDARY_MASTER_KEYS];

/** The masters a template builds (every key its recipe names, minus
 *  `excluded`), in MASTER_KEYS order. */
export function builtColors(def) {
  return MASTER_KEYS.filter((k) => def.colors[k] && !def.excluded?.[k]);
}

/** Every Card Conjurer file a template needs (layers, masks, plates,
 *  symbol discs). */
export function sourceFilesFor(def) {
  const files = new Set();
  for (const layers of Object.values(def.colors)) {
    for (const l of layers) {
      // A finished master of this template (4.6h) is no pack file.
      if (typeof l.built === "string") continue;
      files.add(l.src);
      if (l.right) files.add(l.right);
      // A procedural mask (a ramp) is no Card Conjurer file.
      for (const mask of Array.isArray(l.mask) ? l.mask : l.mask ? [l.mask] : []) {
        if (!mask.startsWith("procedural:")) files.add(mask);
      }
      if (l.retint) files.add(l.retint.tintOf.src);
      if (l.retint?.tintOfRight) files.add(l.retint.tintOfRight.src);
    }
  }
  for (const f of def.finish ?? []) files.add(f.mask);
  // The mask a warp notch splits the arch through (TODO 4.11 wave 2: the
  // stained glass's Rules mask).
  if (def.notch?.mask) files.add(def.notch.mask);
  for (const plate of Object.values(def.plates ?? {})) files.add(plate);
  // A plate's gems laid in through masks (TODO 4.61: the Ravnica City).
  for (const gems of Object.values(def.plateGems ?? {})) {
    files.add(gems.src);
    for (const mask of gems.masks) files.add(mask);
  }
  for (const symbol of Object.values(def.symbols ?? {})) files.add(symbol);
  if (def.shield) files.add(def.shield.mask);
  for (const src of Object.values(def.ptCut?.image ?? {})) files.add(src);
  for (const mask of Object.values(def.ptCut?.masks ?? {})) files.add(mask);
  // A recipe's half masks (4.21b's split) and its painted shield's mask
  // (battle): importer inputs, checked and recorded.
  if (def.halfMasks) for (const src of [def.halfMasks.left, def.halfMasks.right]) files.add(src);
  if (def.paintedShield) files.add(def.paintedShield.mask);
  // The mask a template's page pieces are cut through (TODO 4.26: the
  // adventure's bookLeft).
  if (def.page) files.add(def.page.mask);
  // A pack's own bitmaps published beside the masters, and the masks kept
  // for a later recipe (4.21c's saga).
  for (const src of Object.values(def.pieces ?? {})) files.add(src);
  for (const src of Object.values(def.maskInputs ?? {})) files.add(src);
  // A masked tone's mask (TODO 5.1a, the transform backs); a print recipe's
  // rings mask (TODO 4.10a, the 1997 lands).
  for (const key of builtColors(def)) {
    for (const tone of tonesFor(def, key)) if (tone.mask) files.add(tone.mask);
    const printRecipe = isBuiltRecipe(def.colors[key]) ? null : def.printRecipe?.(key);
    if (printRecipe?.rings) files.add(printRecipe.rings);
    // …and its region masks (TODO 4.10b, the 2003 frame).
    for (const mask of Object.values(printRecipe?.regionMasks ?? {})) files.add(mask);
  }
  // A toned file's masks (CC_SOURCE_TONES; the LOTR ring's Rules mask, TODO
  // 4.11): importer inputs too.
  for (const file of [...files]) for (const mask of Object.values(sourceTonesOf(file)?.masks ?? {})) files.add(mask);
  // …and a clipped region's masks and reference files (the Mystical
  // Archive, TODO 4.11 wave 2).
  for (const file of [...files]) for (const c of Object.values(sourceTonesOf(file)?.clip ?? {})) for (const f of [c.mask, c.notMask, c.diff?.file, c.notDiff?.file]) if (f) files.add(f);
  // …and a diff region's reference file (the MUL Tarkir wings, TODO 4.11).
  for (const file of [...files]) for (const d of [...Object.values(sourceTonesOf(file)?.diff ?? {}), ...Object.values(sourceTonesOf(file)?.box ?? {})]) if (d.file) files.add(d.file);
  return [...files].sort();
}

/** The pixel box a pack draws an image at (`bounds`, fractions of the card)
 *  on a `width × height` card — CC's drawImage at its bounds, to the
 *  nearest pixel. */
export function boundsPx(bounds, width, height) {
  return {
    x: Math.round(bounds.x * width),
    y: Math.round(bounds.y * height),
    width: Math.round(bounds.width * width),
    height: Math.round(bounds.height * height),
  };
}

/** How provenance records a `ptCut` (4.21a's flip plates). */
export function describePtCut(cut, width, height) {
  const at = boundsPx(cut.bounds, width, height);
  return {
    image: { ...cut.image },
    bounds: cut.bounds,
    drawnAt: `${at.width}x${at.height} at (${at.x}, ${at.y}) of the ${width}x${height} card`,
    masks: { ...cut.masks },
    boxes: Object.fromEntries(Object.entries(cut.boxes).map(([name, box]) => [name, { ...box }])),
    output: `pt/<colour>-<${Object.keys(cut.boxes).join("|")}>.png, native size`,
  };
}

// ---------------------------------------------------------------------------
// Two-colour frames and the crown band (TODO 4.6.0 — the importer half of
// the plumbing, additive: nothing above builds with it yet; 4.6a / 4.6b
// build the crown bands and pair masters with it). Design 2026-09-29 §1.1 /
// §1.2, measured on the prints:
//   • every split ramp is UNTILTED — the prints measure 0.00 ± 0.36 %W from
//     10.8 to 55.9 %H, where CC's maskRightHalf.png tilts +1.35 %W;
//   • a mixed cost (hybrid and mono pips) prints GOLD-SPLIT, not hybrid;
//   • a pair is a premultiplied LERP of the two colours' layers, never CC's
//     stacking: opaque pixels come out the same, but stacking doubles a
//     translucent edge (the crown's shadow over the art, α 160 against 99).
// ---------------------------------------------------------------------------

// The ramps (PAIR_RAMPS: pinline 40→60, a hybrid's frame band 44→57, text
// box 45→57, crown 45→55 %W), the untilted ramp mask, the premultiplied lerp
// and the ten pairs live in ./pair-ramp.mjs ONLY — the one module the pair
// masters (4.6b) and the pair crown bands (4.6a) both read; import them from
// there, never through this file.

/**
 * What each region of a two-colour master is made of — a pure port of Card
 * Conjurer's cardFrameProperties (creator-23.js:577–755, its default M15
 * style) with the corrections above. `kind`: "m15" (a nonland card),
 * "artifact" (the m15artifact frame) or "land" (m15land); `dress`: "split"
 * (the gold card) or "hybrid". Keys are CC's frame letters, lower-cased:
 * a colour (w u b r g), "m" gold, "a" artifact, "l" the land / grey bars;
 * a land's colour regions are its land tints ("wl"). `right` is the
 * second colour through the region's ramp (PAIR_RAMPS), null for a
 * region drawn whole. `pt` is the plate (none on a land). A hybrid ARTIFACT
 * is the gold-split recipe: m15artifact has no hybrid plate yet (`pt/h`).
 */
export function twoColorRecipe(pair, dress, kind) {
  if (!TWO_COLOR_PAIRS.includes(pair)) throw new Error(`twoColorRecipe: not a pair in printed order: ${pair}`);
  const [a, b] = pair.split("");
  if (kind === "land") {
    return {
      frame: { left: "l", right: null },
      pinline: { left: `${a}l`, right: `${b}l`, ramp: PAIR_RAMPS.pinline },
      rules: { left: `${a}l`, right: `${b}l`, ramp: PAIR_RAMPS.rules },
      typeTitle: "l",
      pt: null,
      crown: { left: a, right: b, ramp: PAIR_RAMPS.crown },
    };
  }
  const hybrid = dress === "hybrid" && kind !== "artifact";
  return {
    frame: kind === "artifact"
      ? { left: "a", right: null }
      : hybrid
        ? { left: a, right: b, ramp: PAIR_RAMPS.frame }
        : { left: "m", right: null },
    pinline: { left: a, right: b, ramp: PAIR_RAMPS.pinline },
    rules: { left: a, right: b, ramp: PAIR_RAMPS.rules },
    typeTitle: hybrid ? "l" : "m",
    pt: hybrid ? "c" : "m",
    crown: { left: a, right: b, ramp: PAIR_RAMPS.crown },
  };
}

/**
 * The standard legendary crown band (TODO 4.6a; design §1.1): CC's
 * `img/frames/m15/crowns/new/<key>.png` (1922 × 493, native 2010 × 2814)
 * over CC's black "Legend Crown Border Cover", composited at 2010 × 2814,
 * downscaled once to 1500 × 2100, corner cut, and cropped to the rows the
 * band covers — the overlay FrameProfile.overlays stretches over
 * 0 / 0 / 100 × 19.52 %. Rects in card %.
 */
export const CROWN_BAND = {
  source: "img/frames/m15/crowns/new",
  keys: ["w", "u", "b", "r", "g", "m", "a", "l", "c"],
  crown: { leftPct: 2.19, topPct: 1.88, widthPct: 95.62, heightPct: 17.52 },
  cover: { leftPct: 0, topPct: 0, widthPct: 100, heightPct: 4.87 },
  compositeSize: { width: 2010, height: 2814 },
  rows: 410,
};

/** The top `rows` rows of an 8-bit RGBA image (the crown band's crop). */
export function cropRows(buf, width, rows) {
  return Buffer.from(buf.subarray(0, width * rows * 4));
}

// ---------------------------------------------------------------------------
// Overlay bands (TODO 4.6a): printed anatomy drawn OVER a frame master
// (FrameProfile.overlays in lib/cards/template-layout.ts). Built by
// scripts/import-cc-frames.mjs (`--only m15crown`) into
// .frames-build/<folder>/<key>.png + .webp, published to the bucket like a
// master, never committed.
// ---------------------------------------------------------------------------

/** The crown band's keys, in the order the importer builds them: CC's nine
 *  crown letters (w u b r g, m gold, a artifact silver, l land grey, c the
 *  colourless grey), then the ten pairs in printed order — a pair is the
 *  first colour's crown on the left, lerped into the second's through the
 *  untilted crown ramp (pair-ramp.mjs PAIR_RAMPS.crown, 45→55 %W: the same
 *  module and the same canonical order as 4.6b's pair masters). The
 *  profile's slot lists the same keys (lib/cards/template-layout.ts
 *  M15_CROWN; a unit test holds them together). */
export const CROWN_BAND_KEYS = [...CROWN_BAND.keys, ...TWO_COLOR_PAIRS];

/**
 * The Nyx inner crown (TODO 4.7): Card Conjurer's 'Inner Crown (Nyx)'
 * (packM15InnerCrownsNew.js, `img/frames/m15/innerCrowns/new/nyx/<k>.png`,
 * 1353 × 64 at the pack's native 2010 × 2814) — the starfield strip a
 * legendary Nyx print carries INSIDE its crown, between the crown's arch
 * and the title bar, where a plain legendary card's crown is flat. CC draws
 * it over the crown at 329 / 70 px (16.37 / 2.49 / 67.31 × 2.27 %); here it
 * is the last layer of the crown band's composite, 1:1 at native size, so a
 * crowned Nyx card draws ONE band (`m15nyxcrown/<key>.png`: the m15crown
 * recipe + this strip). Keys: the Nyx masters' seven letters.
 */
export const NYX_INNER_CROWN = {
  source: "img/frames/m15/innerCrowns/new/nyx",
  box: { x: 329, y: 70, width: 1353, height: 64 },
  keys: ["w", "u", "b", "r", "g", "m", "a"],
};

/** The Nyx crown band's keys: the seven letters, then the ten pairs (the
 *  crown AND the strip split through the crown ramp, as m15crown's pairs). */
export const NYX_CROWN_BAND_KEYS = [...NYX_INNER_CROWN.keys, ...TWO_COLOR_PAIRS];

/** One key's inner-crown layer: a letter's strip, or a pair's two strips
 *  lerped through the crown ramp. */
export function innerCrownRecipe(inner, key) {
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = key.split("");
    return { left: `${inner.source}/${a}.png`, right: `${inner.source}/${b}.png`, ramp: PAIR_RAMPS.crown };
  }
  if (!inner.keys.includes(key)) throw new Error(`innerCrownRecipe: no inner crown for key ${key}`);
  return { left: `${inner.source}/${key}.png`, right: null, ramp: null };
}

/** How provenance prints an inner-crown layer. */
export function describeInnerCrown(inner, recipe) {
  const strip = recipe.right ? `${recipe.left} ⟷ ${recipe.right} lerped through ${rampName(recipe.ramp)}` : recipe.left;
  return `${strip} at ${inner.box.x},${inner.box.y} ${inner.box.width}×${inner.box.height} px of the 2010×2814 composite (1:1), over the crown`;
}

/**
 * The Universes Beyond crown band (TODO 4.25): CC's 'Legend Crowns
 * (Universes Beyond)' of its accurate group (packUBLegendCrownsNew.js,
 * `img/frames/m15/ub/crowns/new/<key>.png`) — the standard crown's
 * geometry, bounds, masks and border cover with the UB pack's smooth art,
 * so the same recipe at the same rects. "c" is the colourless crown of
 * the see-through spell frame (TODO 4.25 follow-up): the pack's
 * `ub/crowns/new/c.png`, which is the M15 pack's colourless crown byte for
 * byte (sha1 7861428e…) — so `m15ubcrown/c` is `m15crown/c`'s pixels, under
 * this band's own name. The artifact and land frames map their colourless
 * key to "a" and "l".
 */
export const UB_CROWN_BAND = Object.freeze({
  ...CROWN_BAND,
  source: "img/frames/m15/ub/crowns/new",
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l", "c"]),
});
export const UB_CROWN_BAND_KEYS = [...UB_CROWN_BAND.keys, ...TWO_COLOR_PAIRS];

/** CC's 'Legend Crown Border Cover': img/black.png (1×1 black) stretched
 *  over the cover rect, drawn under the crown and over the frame. */
const CROWN_COVER_SRC = "img/black.png";

// --- 4.6f (wave 2b): the extended-art legendary crown, an OVERLAY band.
// CC's autoExtendedArtFrame (creator-23.js:1311–1362) draws, for a
// Legendary card, the same FLOATING crown as the borderless frame — but with
// its 'Crown Border Cover' as a BLACK strip (makeExtendedArtFrameByLetter
// :2296–2365: img/black.png at 3.94/2.77/92.14×1.77 %, NOT erased) under the
// crown (3.07/1.91/93.87×10.24 %), and the outline ON TOP (2.8/1.72/94.4×
// 10.62 %: pushed first, and drawFrames draws the list reversed, :388). The
// prints: FDN #442 / #455 / #463 / #466 / #470 stop the crown under the title
// bar with art beside and below it. Nothing is erased, so the crown is an
// overlay band over the extendedart masters: composited 1:1 at 1500×2100
// (every piece is 1500-native), cropped to the outline's rows 0–259. One key
// per colour: the colours, gold, and the colourless grey (CC's C crown; no
// pair keys — the frame draws no pair masters, so a two-colour legend wears
// the gold crown). Since TODO 4.7 the masters are Card Conjurer's own
// extended frames, so the band sits at CC's bounds (EXTENDED_CROWN's slot
// starts at row 0; it sat 10 px lower over the old MSE masters).
export const EXTENDED_CROWN_BAND = Object.freeze({
  source: CROWNS,
  // The seven colour keys, then (TODO 4.7 follow-up, owner Round 63) the
  // ten pairs, the first colour's crown lerped into the second's across
  // PAIR_RAMPS.crownFloating (40→60 %W, the borderless pairs'; FRC #96 R|W,
  // FDN #479 W|B print the split crown over the pair masters). No `a`: a
  // colourless artifact keeps CC's grey C crown (owner Round 67 — C measured
  // closer on 8 of 11 scans).
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  cover: BORDERLESS_CROWN.erase,
  crown: BORDERLESS_CROWN.crown,
  outline: BORDERLESS_CROWN.outline,
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  rows: 260,
});

/** The extended-art crown band's layers for a key, in CC's draw order: the
 *  black cover strip (drawn, not erased), the floating crown, the outline
 *  on top. */
export function extendedCrownLayers(key) {
  if (!EXTENDED_CROWN_BAND.keys.includes(key)) throw new Error(`extendedCrownLayers: no crown for key ${key}`);
  const pair = TWO_COLOR_PAIRS.includes(key) ? key.split("") : null;
  return [
    placed(BORDERLESS_CROWN.eraseSrc, EXTENDED_CROWN_BAND.cover),
    pair
      ? placed(floatingCrown(pair[0]), EXTENDED_CROWN_BAND.crown, { right: floatingCrown(pair[1]), ramp: [...BORDERLESS_CROWN.ramp] })
      : placed(floatingCrown(key), EXTENDED_CROWN_BAND.crown),
    placed(BORDERLESS_CROWN.outlineSrc, EXTENDED_CROWN_BAND.outline),
  ];
}

/**
 * The Universes Beyond extended-art crown (TODO 4.25): the extended-art
 * crown's recipe (EXTENDED_CROWN_BAND: the black cover strip drawn, the
 * crown, the outline on top, 1:1 at 1500 × 2100, rows 0–259) over the
 * Universes Beyond FLOATING crowns ('Floating Legend Crowns (Universes
 * Beyond)', packUBLegendCrownsFloating.js, `m15/ub/crowns/floating/<k>.png`,
 * 1408 × 215 at the M15 floating crown's bounds — the same outline, cover
 * strip and bounds). Measured 2026-11-25 on 35 crowned prints (Scryfall
 * PNGs at 1500 × 2100; the band composited over the pack's master of the
 * print's colour, the median |ΔRGB| over the crown's pixels, best of ±4 px):
 * the Universes Beyond crown 1.0–16.7 (median 6.3) against the M15 floating
 * crown's 9.0–31.3 (median 17.7) — closer on every print; a colourless
 * legendary ARTIFACT wears the silver A crown (1.7–2.7 against the grey C
 * crown's 2.0–3.7 on FIC #193, ACR #170, PIP #960, LTR #793, WHO #1070 — A
 * closer on all five), so the spell frame keys its colourless card (the
 * artifact frame) by `a`; a legendary land its colour's crown (WHO #1054
 * blue 1.7, LTC #160 black 4.7, the any-colour lands WHO #1053 / ACR #171
 * gold 3.0 / 3.3 — the grey L crown 51–94), and `l` the colourless land's.
 * Keys: eight of the pack's nine crowns (w u b r g, m gold, a artifact, l
 * land — never its grey `c`, which neither frame draws: the spell frame maps
 * c → a, the land frame c → l) and the ten pairs (the two crowns lerped
 * across the floating crowns' 40→60 %W ramp, as extendedcrown's: the
 * prints' split crown on PIP #955 W|U, LTR #779 R|G, WHO #997 B|R, FIN #501
 * G|U).
 */
export const UB_EXTENDED_CROWN_BAND = Object.freeze({
  ...EXTENDED_CROWN_BAND,
  source: "img/frames/m15/ub/crowns/floating",
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "a", "l", ...TWO_COLOR_PAIRS]),
});
const ubFloatingCrown = (k) => `${UB_EXTENDED_CROWN_BAND.source}/${k}.png`;
/** The Universes Beyond extended-art crown band's layers for a key, in CC's
 *  draw order (extendedCrownLayers' with the Universes Beyond crowns). */
export function ubExtendedCrownLayers(key) {
  if (!UB_EXTENDED_CROWN_BAND.keys.includes(key)) throw new Error(`ubExtendedCrownLayers: no crown for key ${key}`);
  const pair = TWO_COLOR_PAIRS.includes(key) ? key.split("") : null;
  return [
    placed(BORDERLESS_CROWN.eraseSrc, UB_EXTENDED_CROWN_BAND.cover),
    pair
      ? placed(ubFloatingCrown(pair[0]), UB_EXTENDED_CROWN_BAND.crown, { right: ubFloatingCrown(pair[1]), ramp: [...BORDERLESS_CROWN.ramp] })
      : placed(ubFloatingCrown(key), UB_EXTENDED_CROWN_BAND.crown),
    placed(BORDERLESS_CROWN.outlineSrc, UB_EXTENDED_CROWN_BAND.outline),
  ];
}

/**
 * The extended-art NYX crown (TODO 4.72): the extended-art crown's recipe
 * (EXTENDED_CROWN_BAND: the black cover strip drawn, the floating crown, the
 * outline on top, 1:1 at 1500 × 2100, rows 0–259) with Card Conjurer's
 * older Nyx inner crown — the starfield strip between the crown's arch and
 * the title bar — between the crown and the outline, as CC's
 * autoExtendedArtFrame draws a legendary Nyx card (creator-23.js:1311–1362:
 * 'Inner Crown' at 16.4/2.39/67.2×2.39 %, `m15/innerCrowns/m15InnerCrown
 * <L>Nyx.png`, 1008 × 50 — 1500-native, 1:1). Every crowned extended Nyx
 * print carries the strip (MSC #305 w, ECL #361 / THB #311 b, NEO #480 /
 * THB #325 g, MAT #165 G|W, MSC #403 / CMM #773 gold). Measured 2026-12-01
 * (the band over the extended Nyx master of the print's colour, the median
 * |ΔRGB| over the band's opaque pixels, best of ±4 px): with the strip 11.0
 * –56.0, without it 14.3–57.0 — never worse, lower on seven of the eight;
 * the accurate pack's Nyx strip (m15nyxcrown's) reads the same within 0.4.
 * Keys: w u b r g, m and the ten pairs (the two crowns AND the two strips
 * lerped across the floating crowns' 40→60 %W ramp, as extendedcrown's
 * pairs) — and `c`, the colourless card's crown: extended art's grey C
 * crown with NO strip, extendedcrown/c's own layers (owner Round 67: a
 * colourless card on extended art wears the grey C crown, whatever master
 * it paints; no colourless extended Nyx card is printed and Card Conjurer
 * draws no C Nyx strip), so the band is keyed by the card's colour and the
 * profile maps nothing.
 */
export const EXTENDED_NYX_CROWN_BAND = Object.freeze({
  ...EXTENDED_CROWN_BAND,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS]),
  inner: Object.freeze({ leftPct: 16.4, topPct: 2.39, widthPct: 67.2, heightPct: 2.39 }),
});
const extendedNyxInnerCrown = (k) => `img/frames/m15/innerCrowns/m15InnerCrown${k.toUpperCase()}Nyx.png`;
/** The extended-art Nyx crown band's layers for a key, in CC's draw order:
 *  the cover strip, the crown, the Nyx strip, the outline on top — but `c`,
 *  extended art's grey C crown with no strip (extendedCrownLayers("c")). */
export function extendedNyxCrownLayers(key) {
  if (!EXTENDED_NYX_CROWN_BAND.keys.includes(key)) throw new Error(`extendedNyxCrownLayers: no crown for key ${key}`);
  if (key === "c") return extendedCrownLayers("c");
  const pair = TWO_COLOR_PAIRS.includes(key) ? key.split("") : null;
  const ramp = [...BORDERLESS_CROWN.ramp];
  return [
    placed(BORDERLESS_CROWN.eraseSrc, EXTENDED_NYX_CROWN_BAND.cover),
    pair
      ? placed(floatingCrown(pair[0]), EXTENDED_NYX_CROWN_BAND.crown, { right: floatingCrown(pair[1]), ramp })
      : placed(floatingCrown(key), EXTENDED_NYX_CROWN_BAND.crown),
    pair
      ? placed(extendedNyxInnerCrown(pair[0]), EXTENDED_NYX_CROWN_BAND.inner, { right: extendedNyxInnerCrown(pair[1]), ramp })
      : placed(extendedNyxInnerCrown(key), EXTENDED_NYX_CROWN_BAND.inner),
    placed(BORDERLESS_CROWN.outlineSrc, EXTENDED_NYX_CROWN_BAND.outline),
  ];
}

/**
 * What the importer checks on the full 1500 × 2100 extended-crown composite
 * before it crops the band (pure): `lastAlphaRow` must be below the band's
 * rows; `peakRow`, the first opaque row at the centre column, is the
 * outline's peak at 36 ± 1 (CC's 0.0172 × 2100); the cover strip is opaque
 * black in a crown dip (x 446, row 70: rows 58–94 of the strip, above the
 * crown's edge at row 90 there).
 */
export function extendedCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  const cx = Math.floor(width / 2);
  let peakRow = -1;
  for (let y = 0; y < rows && peakRow < 0; y += 1) if (buf[(y * width + cx) * 4 + 3] >= 250) peakRow = y;
  const dip = (70 * width + Math.round(width * 0.2973)) * 4;
  const cover = [buf[dip], buf[dip + 1], buf[dip + 2], buf[dip + 3]];
  const failures = [];
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (Math.abs(peakRow - 36) > 1) failures.push(`the outline's peak at row ${peakRow}, CC's is 36 ± 1`);
  if (cover[3] !== 255 || cover[0] + cover[1] + cover[2] > 30) failures.push(`the cover strip at (446, 70) is ${cover}, not opaque black`);
  return { lastAlphaRow, peakRow, cover, failures };
}

// ---------------------------------------------------------------------------
// The double-faced bodies' crowns (TODO 5.1d; the 4.6f note of the 5.0
// design): CUT bands. Card Conjurer's own DFC crowns — 'Legend Crowns'
// (packTransformLegendCrowns.js: `m15/transform/crowns/regular/<k>.png`,
// cut around the LEFT well; `regular/new/<k>.png`, cut around the ▼ back's
// RIGHT well) and 'Regular Legend Crowns' (packModalLegendCrowns.js:
// `modal/crowns/regular/<k>.png`, cut around the housing), all 1418 × 350 at
// 0.0274 / 0.0191 / 0.9454 × 0.1667 (x 41, y 40, 1:1 at HD) — carry the OLDER
// flat crown art (a smooth gradient), not the textured band our m15crown is
// built from (`crowns/new`), so none of them is published. The honest route
// (the design's words) is a cut of OUR band through the twins' alpha — with
// one more step, because our band has no pixels where the twin has crown:
// the band's hole is cut for the plain M15 bar (x 92 → 1408), while a DFC
// bar starts past the well (x 228) and the crown wraps the well all round
// (MID #246 Tovolar, VOW #21, MOM #190 Zilortha's ▼ back, KHM #112 Tergrid
// both faces: the crown's texture continues to the well's ring, with the
// ring on top). So, inside the WELL REGION (DFC_CROWN_WELLS: the columns
// from the band's leg to the inset bar, rows 93–225):
//   • the alpha is the twin's — the well's circle (or the drop housing)
//     cleared, the crown around it, the bar's edge where the bar starts;
//   • the colour is the band's own LEG texture (its interior columns,
//     mirror-tiled across the region on the same rows — the mottle the
//     prints show around the well, never CC's flat gradient) — or, on the
//     modal body, the band's own leg pixels where the housing's tip cuts
//     into the leg — darkened only where the twin is darker than half its
//     own leg (DFC_CROWN_SHADE_KNEE): CC's outline around the hole, not its
//     smooth gradient (the prints' annulus reads 0.8–1.0 of the leg: MID
//     #246 front 1.04, its back 0.97, VOW #21 0.78, MOM #190 0.80);
//   • the wrap under the bar keeps the band's own pixels and geometry (the
//     twin's wrap ends 3 rows higher): both holes end above it — the
//     transform twins' well is a circle (fitted on the twin's hole, 0.8 px:
//     (143.6, 160.5) r 60.9 on the left, rows 100–221), the modal twin's a
//     teardrop whose point reaches x 59 at row 160 and whose bottom is at
//     row 218 — so the region's rows 93–225 take them whole.
// Everything outside the region is the m15crown band byte for byte: the
// same crown the owner signed off on m15, on a bar the transform and modal
// packs draw within 1 px of the accurate pack's (the dark ring rows 100–103
// / 218–221 against 100–103 / 219–222). Measured against the twins
// (scratchpad dfc-1d/research/twins.json): outside the well columns the
// twin's alpha lies entirely INSIDE the band's (0 twin-only pixels in
// x 280–1220; the band's extra pixels there are its cover and the wrap's
// last 3 rows), and the twins' alphas are the same for every colour letter
// (the `a` twin differs by ≤ 48 levels on 3,077 px). Keys: the band's
// colours, `m`, `a`, `l` (no `c`: a DFC body's colourless is the artifact
// stand-in, `c` → `a`, or a land's `l`) and the ten pairs — a pair's cut
// reads the twin of the colour whose half the well is in.
// ---------------------------------------------------------------------------

/** CC's DFC crown bounds (card %): every twin is 1418 × 350 placed at
 *  (41, 40) — 1:1 at HD. */
export const DFC_CROWN_TWIN_BOUNDS = Object.freeze({ leftPct: 2.74, topPct: 1.91, widthPct: 94.54, heightPct: 16.67 });
/** The twins' native size. */
export const DFC_CROWN_TWIN_SIZE = Object.freeze({ width: 1418, height: 350 });
/** Below this share of the twin's own leg luminance a twin pixel darkens
 *  the cut (its outline around the hole); above it the band's texture
 *  shows as it is. */
export const DFC_CROWN_SHADE_KNEE = 0.5;
/** The well regions, in band pixels (1500 × 410): `region` — the columns
 *  and rows that take the twin's alpha and the synthesised colour (the
 *  twin's hole lies inside them: rows 100–221 on the transform twins,
 *  104–218 on the modal one); `keep` — within the region, band pixels left
 *  of `x1` keep their own colour (the modal leg the housing's tip cuts
 *  into); `texture` — the band's leg columns the fill is tiled from
 *  (mirror-tiled from the region's inner edge); `ref` — where the twin's
 *  leg luminance is read; `circleRows` — the twin's hole rows a circle is
 *  fitted on, a measurement of the well (null on the modal twin: its hole
 *  is a teardrop). */
export const DFC_CROWN_WELLS = Object.freeze({
  left: Object.freeze({
    side: "left",
    region: Object.freeze({ x0: 80, x1: 236, y0: 93, y1: 225 }),
    keep: null,
    texture: Object.freeze({ x0: 60, x1: 78 }),
    ref: Object.freeze({ x0: 60, x1: 78, y0: 105, y1: 230 }),
    circleRows: Object.freeze([Object.freeze([100, 221])]),
  }),
  right: Object.freeze({
    side: "right",
    region: Object.freeze({ x0: 1264, x1: 1420, y0: 93, y1: 225 }),
    keep: null,
    texture: Object.freeze({ x0: 1422, x1: 1440 }),
    ref: Object.freeze({ x0: 1422, x1: 1440, y0: 105, y1: 230 }),
    circleRows: Object.freeze([Object.freeze([100, 221])]),
  }),
  modal: Object.freeze({
    side: "left",
    region: Object.freeze({ x0: 40, x1: 236, y0: 93, y1: 225 }),
    keep: Object.freeze({ x1: 84 }),
    texture: Object.freeze({ x0: 60, x1: 78 }),
    ref: Object.freeze({ x0: 60, x1: 78, y0: 105, y1: 230 }),
    circleRows: null,
  }),
});
/** A twin (1418 × 350 raw RGBA) placed on a 1500 × `rows` canvas at CC's
 *  bounds, 1:1. */
export function placeTwin(twin, rows = CROWN_BAND.rows) {
  const box = rectPx(DFC_CROWN_TWIN_BOUNDS, OUT_W, OUT_H);
  if (box.width !== DFC_CROWN_TWIN_SIZE.width || box.height !== DFC_CROWN_TWIN_SIZE.height) throw new Error(`placeTwin: CC's bounds are ${box.width}x${box.height} at HD, the twins 1418x350`);
  return placeOnCanvas(twin, box, OUT_W, rows);
}

/**
 * The well's circle, fitted (algebraic least squares) on the chords of the
 * twin's hole: on each of the well's circle rows, the longest run of
 * alpha < 128 inside the region's columns is the hole; its ends (±½ px) are
 * the points. Returns { cx, cy, r, points, maxErr } — maxErr the worst
 * point's distance from the circle.
 */
export function fitWellCircle(placedTwin, well, width = OUT_W) {
  const { region, circleRows } = well;
  if (!circleRows) return null;
  const pts = [];
  for (const [r0, r1] of circleRows) {
    for (let y = r0; y <= r1; y += 1) {
      let best = null;
      let start = null;
      for (let x = region.x0; x <= region.x1; x += 1) {
        const clear = x < region.x1 && placedTwin[(y * width + x) * 4 + 3] < 128;
        if (clear && start === null) start = x;
        if (!clear && start !== null) {
          if (!best || x - start > best[1] - best[0]) best = [start, x];
          start = null;
        }
      }
      if (best && best[1] - best[0] > 10) pts.push([best[0] - 0.5, y], [best[1] - 0.5, y]);
    }
  }
  if (pts.length < 6) throw new Error("fitWellCircle: too few hole chords");
  let Sxx = 0, Sxy = 0, Syy = 0, Sx = 0, Sy = 0, S = 0, Sxz = 0, Syz = 0, Sz = 0;
  for (const [x, y] of pts) {
    const z = x * x + y * y;
    Sxx += x * x; Sxy += x * y; Syy += y * y; Sx += x; Sy += y; S += 1; Sxz += x * z; Syz += y * z; Sz += z;
  }
  const A = [[Sxx, Sxy, Sx], [Sxy, Syy, Sy], [Sx, Sy, S]];
  const b = [-Sxz, -Syz, -Sz];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A);
  const sol = [0, 1, 2].map((i) => det(A.map((row, j) => row.map((v, k) => (k === i ? b[j] : v)))) / D);
  const cx = -sol[0] / 2;
  const cy = -sol[1] / 2;
  const r = Math.sqrt(cx * cx + cy * cy - sol[2]);
  let maxErr = 0;
  for (const [x, y] of pts) maxErr = Math.max(maxErr, Math.abs(Math.hypot(x - cx, y - cy) - r));
  return { cx, cy, r, points: pts.length, maxErr };
}

/** The twin's leg luminance (mean over `ref`, opaque pixels only). */
export function twinLegLuma(placedTwin, well, width = OUT_W) {
  const { ref } = well;
  let sum = 0;
  let n = 0;
  for (let y = ref.y0; y < ref.y1; y += 1) {
    for (let x = ref.x0; x < ref.x1; x += 1) {
      const o = (y * width + x) * 4;
      if (placedTwin[o + 3] < 250) continue;
      sum += lumaAt(placedTwin, o);
      n += 1;
    }
  }
  if (n < 100) throw new Error("twinLegLuma: the twin has no opaque leg at the reference columns");
  return sum / n;
}

/** The band's texture column a region column reads: the leg's interior
 *  columns mirror-tiled from the region's inner edge outward. */
export function textureColumn(x, well) {
  const { texture, region, side } = well;
  const w = texture.x1 - texture.x0;
  const k = side === "left" ? x - region.x0 : region.x1 - 1 - x;
  const m = ((k % (2 * w)) + 2 * w) % (2 * w);
  const t = m < w ? m : 2 * w - 1 - m;
  return side === "left" ? texture.x0 + t : texture.x1 - 1 - t;
}

/**
 * One DFC crown piece: `band` (our m15crown band, 1500 × 410 raw RGBA) cut
 * through `placedTwin` (the CC twin placed by placeTwin) at `well` — see the
 * section comment. Returns { piece, circle, refLuma } (`circle` null on a
 * well with no circle rows, the modal teardrop).
 */
export function cutCrownBand(band, placedTwin, well, width = OUT_W, rows = CROWN_BAND.rows) {
  const { region, keep } = well;
  const circle = fitWellCircle(placedTwin, well, width);
  const refLuma = twinLegLuma(placedTwin, well, width);
  const piece = Buffer.from(band);
  const shadeOf = (o) => {
    if (placedTwin[o + 3] === 0) return 1;
    const l = lumaAt(placedTwin, o) / refLuma;
    return Math.min(1, l / DFC_CROWN_SHADE_KNEE);
  };
  for (let y = region.y0; y <= region.y1 && y < rows; y += 1) {
    for (let x = region.x0; x < region.x1; x += 1) {
      const o = (y * width + x) * 4;
      const kept = keep && x < keep.x1 && band[o + 3] >= 250;
      const src = kept ? o : (y * width + textureColumn(x, well)) * 4;
      const shade = shadeOf(o);
      for (let c = 0; c < 3; c += 1) piece[o + c] = Math.round(band[src + c] * shade);
      piece[o + 3] = placedTwin[o + 3];
    }
  }
  return { piece, circle, refLuma };
}

/**
 * The last row of the twin's hole (the well or the housing): the lowest row
 * from the region's top down to 40 rows past its bottom with a clear run
 * (alpha < 128) of at least 20 px that starts and ends strictly inside the
 * region's inner columns — the bar's hole reaches the region's right edge
 * and the rows past the twin's wrap are clear edge to edge, so neither
 * counts. The hole must end inside the region (the transform twins' circle
 * ends at row 221, the modal teardrop at 218).
 */
export function twinHoleBottom(placedTwin, well, width = OUT_W, rows = CROWN_BAND.rows) {
  const { region } = well;
  const x0 = region.x0 + 20;
  const x1 = region.x1 - 20;
  let bottom = -1;
  for (let y = region.y0; y <= Math.min(rows - 1, region.y1 + 40); y += 1) {
    let start = null;
    for (let x = x0; x <= x1; x += 1) {
      const clear = x < x1 && placedTwin[(y * width + x) * 4 + 3] < 128;
      if (clear && start === null) start = x;
      if (!clear && start !== null) {
        if (start > x0 && x < x1 && x - start >= 20) bottom = y;
        start = null;
      }
    }
  }
  return bottom;
}

/**
 * What the importer (and the unit test, on the published pieces) checks on a
 * cut band: outside the well region the piece IS the band; inside the
 * region its alpha is the twin's; the twin's hole ends inside the region's
 * rows (twinHoleBottom — the band's wrap below it is kept, 3 rows longer
 * than the twin's); on a well with circle rows the fitted circle is a circle
 * (maxErr ≤ 1.5 px) of the expected size and the piece is clear inside it;
 * the fill's colour is the band's leg's (within 8 levels per channel, over
 * the unshaded fill).
 */
export function cutCrownFindings(piece, band, placedTwin, well, circle, width = OUT_W, rows = CROWN_BAND.rows) {
  const { region, keep } = well;
  const failures = [];
  let outsideDiff = 0;
  let alphaDiff = 0;
  let circleLeak = 0;
  const holeBottom = twinHoleBottom(placedTwin, well, width, rows);
  const fill = [0, 0, 0];
  const leg = [0, 0, 0];
  let nFill = 0;
  let nLeg = 0;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      const inCols = x >= region.x0 && x < region.x1;
      const inRegion = inCols && y >= region.y0 && y <= region.y1;
      if (!inRegion) {
        if (piece[o] !== band[o] || piece[o + 1] !== band[o + 1] || piece[o + 2] !== band[o + 2] || piece[o + 3] !== band[o + 3]) outsideDiff += 1;
        continue;
      }
      if (piece[o + 3] !== placedTwin[o + 3]) alphaDiff += 1;
      const d = circle ? Math.hypot(x + 0.5 - circle.cx, y + 0.5 - circle.cy) : Infinity;
      if (circle && d < circle.r - 2 && piece[o + 3] !== 0) circleLeak += 1;
      if (piece[o + 3] >= 250 && !(keep && x < keep.x1) && (!circle || d > circle.r + 6)) {
        // Unshaded fill only: where the twin is at least its leg's brightness.
        const l = lumaAt(placedTwin, o);
        if (l >= DFC_CROWN_SHADE_KNEE * 255 * 0.75) { for (let c = 0; c < 3; c += 1) fill[c] += piece[o + c]; nFill += 1; }
      }
    }
  }
  for (let y = well.ref.y0; y < well.ref.y1; y += 1) {
    for (let x = well.texture.x0; x < well.texture.x1; x += 1) {
      const o = (y * width + x) * 4;
      if (band[o + 3] < 250) continue;
      for (let c = 0; c < 3; c += 1) leg[c] += band[o + c];
      nLeg += 1;
    }
  }
  const fillMean = nFill ? fill.map((v) => Math.round(v / nFill)) : null;
  const legMean = nLeg ? leg.map((v) => Math.round(v / nLeg)) : null;
  if (outsideDiff) failures.push(`${outsideDiff} px outside the well region differ from the band`);
  if (alphaDiff) failures.push(`${alphaDiff} px inside the well region do not take the twin's alpha`);
  if (holeBottom < 0 || holeBottom > region.y1) failures.push(`the twin's hole ends at row ${holeBottom}, outside the well region's rows ${region.y0}–${region.y1}`);
  if (circle && circle.maxErr > 1.5) failures.push(`the twin's hole is not a circle (worst point ${circle.maxErr.toFixed(2)} px off)`);
  if (circle && !(circle.r > 55 && circle.r < 66)) failures.push(`the well's circle has radius ${circle.r.toFixed(1)}, expected 55–66`);
  if (circleLeak) failures.push(`${circleLeak} px inside the well's circle are not clear`);
  return { outsideDiff, alphaDiff, circleLeak, holeBottom, fillMean, legMean, failures };
}

/** The cut crown folders, by bucket folder: the twin's pack dir and the
 *  well. */
export const DFC_CROWN_CUTS = Object.freeze({
  m15dfccrown: Object.freeze({ twinDir: "img/frames/m15/transform/crowns/regular", well: DFC_CROWN_WELLS.left, pack: "Transform 'Legend Crowns' (packTransformLegendCrowns.js: the front / 2016–22 back crown, cut around the LEFT well)" }),
  m15dfccrownright: Object.freeze({ twinDir: "img/frames/m15/transform/crowns/regular/new", well: DFC_CROWN_WELLS.right, pack: "Transform 'Legend Crowns' (packTransformLegendCrowns.js: the '(Back)' crown of the ▼ back, cut around the RIGHT well)" }),
  m15mdfccrown: Object.freeze({ twinDir: "img/frames/modal/crowns/regular", well: DFC_CROWN_WELLS.modal, pack: "Modal 'Regular Legend Crowns' (packModalLegendCrowns.js: cut around the housing)" }),
});
/** The cut bands' keys: the band's colours, m, a, l (never c) and the pairs. */
export const DFC_CROWN_KEYS = Object.freeze([...CROWN_BAND.keys.filter((k) => k !== "c"), ...TWO_COLOR_PAIRS]);

/** The twin letter a cut band key reads: the key, or — for a pair — the
 *  colour whose half the well is in (the first on a left well, the second
 *  on the right). */
export function twinLetterFor(key, well) {
  if (TWO_COLOR_PAIRS.includes(key)) return well.side === "right" ? key[1] : key[0];
  if (!DFC_CROWN_KEYS.includes(key)) throw new Error(`twinLetterFor: no DFC crown for key ${key}`);
  return key;
}

/** A cut band's recipe for a key: the band it cuts and the twin it reads. */
export function cutCrownRecipe(folder, key) {
  const def = DFC_CROWN_CUTS[folder];
  if (!def) throw new Error(`cutCrownRecipe: no cut crown folder ${folder}`);
  return { band: `m15crown/${key}`, twin: `${def.twinDir}/${twinLetterFor(key, def.well)}.png`, well: def.well };
}

/** How provenance prints a cut band key's recipe. */
export function describeCutCrown(folder, key, bandSha) {
  const r = cutCrownRecipe(folder, key);
  const w = r.well;
  return [
    `${r.band}.png (the published band, sha256 ${bandSha.slice(0, 12)}) cut at the well region x ${w.region.x0}–${w.region.x1 - 1} × y ${w.region.y0}–${w.region.y1} through the alpha of ${r.twin} at ${DFC_CROWN_TWIN_BOUNDS.leftPct}/${DFC_CROWN_TWIN_BOUNDS.topPct}/${DFC_CROWN_TWIN_BOUNDS.widthPct}×${DFC_CROWN_TWIN_BOUNDS.heightPct} % (1:1)`,
    `the colour inside the region: the band's leg columns ${w.texture.x0}–${w.texture.x1 - 1} mirror-tiled on the same rows${w.keep ? ` (the band's own pixels left of x ${w.keep.x1})` : ""}, darkened where the twin is below ${DFC_CROWN_SHADE_KNEE} of its leg's luminance (its outline round the hole); the wrap under the bar the band's own (both holes end above it)`,
  ];
}

/** Every Card Conjurer file a cut band folder reads (the band is ours). */
export function cutCrownSourceFiles(folder) {
  return [...new Set(DFC_CROWN_KEYS.map((key) => cutCrownRecipe(folder, key).twin))].sort();
}

const DFC_CROWN_NOTES = (what, bodies) => [
  `the legendary crown on ${bodies} (TODO 5.1d): OUR m15crown band — the textured 'Legend Crowns (New)' art the owner signed off on m15 — cut through the alpha of Card Conjurer's ${what}, which carries the OLDER flat crown art and is never published; outside the well region the piece is the band byte for byte`,
  "inside the well region (the columns from the band's leg to the inset bar, rows 93–225) the alpha is the twin's (the well cleared, the crown round it — the prints wrap the crown round the well with the ring on top: MID #246, VOW #21, MOM #190, KHM #112) and the colour the band's own leg texture mirror-tiled on the same rows (the band has no pixels there: its hole is the plain M15 bar's), darkened only where the twin is darker than half its own leg (CC's outline round the hole, never its gradient — the prints' annulus reads 0.8–1.0 of the leg); the wrap under the bar is the band's own: the transform twins' well is a circle ((143.6, 160.5) r 60.9 on the left, fitted ≤ 1 px, rows 100–221), the modal twin's hole a teardrop (its point at x 59, row 160; its bottom at row 218) — both end above the wrap",
  "keys: the band's w u b r g, m (gold), a (the artifact stand-in's silver: a DFC body's colourless is `c` → `a`), l (the land grey) and the ten pairs (the pair band cut through the twin of the colour whose half the well is in); never c",
];

const NYX_CROWN_NOTES = [
  "the legendary crown of the Nyx dress (TODO 4.7), drawn over the m15nyx masters: the m15crown band's recipe — the black 'Legend Crown Border Cover', then the crown — with Card Conjurer's Nyx inner crown (innerCrowns/new/nyx/<k>.png, 1353x64) on top at the pack's bounds (329/70 px of 2010x2814: 16.37/2.49/67.31x2.27 %), composited at 2010x2814, downscaled once, corners cut, rows 0–409 kept",
  "keys: w u b r g, m (gold), a (the colourless key's silver: m15nyx maps c → a) and the ten pairs — the first colour's crown and strip on the left, the second's on the right, through m15crown's untilted crown ramp 45→55 %W; never l or c (no Nyx land or see-through master)",
];

// --- TODO 4.48: the M20 full-art token's legendary crown, an OVERLAY band.
// Every crowned M20+ token (51 printings, 2020 → 2026: TFDN #13 Scion of the
// Deep, TTDC #18, TCMM #60, TAFR #8 / #13, TOTJ #6, TLTR #20, TM3C #11 …)
// wears Card Conjurer's FLOATING crown — the borderless frame's — round its
// name pill: at CC's borderless bounds (crown 3.07/1.91/93.87×10.24 %, the
// outline UNDER it at 2.8/1.72/94.4×10.62 %, both 1500-native, 1:1) its
// scallops, wings and wrap sit on the prints' (measured 2026-10-15 against
// the crown's edge into the black border, 1500 × 2100: the top edge +2.5 px
// on the 2023+ prints — the name pill itself prints +1.3 px below CC's, used
// as drawn (4.48) — the wings +4 / +1 px; the 2021 AFR scans −1 px). The
// crown's hole is the pill's interior: it repaints only the pill's rims and
// ends (rows 89–103 and 218–232 at full width, ~36 px at each end), as the
// prints' crown carries the rims. Nothing is erased or covered: the token
// master has no ring at the top for the crown to replace (its border is the
// black card edge). Composited over a clear canvas and cropped to the
// outline's rows 0–259. Keys: the colours, gold (`m`, also a pair drawn
// gold), CC's grey C crown (the plain templates' charcoal `c`), CC's silver
// A crown (the artifact templates' `c` → `a`: TNEO #16 Tamiyo's Notebook,
// TONE #9) and the ten pairs — the first colour's crown on the left, the
// second's on the right, lerped across the token's own split
// (PAIR_RAMPS.m20Token, 40→60 %W: TDMU #21 R|G, TMKM #13 G|W).
export const M20_TOKEN_CROWN_BAND = Object.freeze({
  source: CROWNS,
  keys: Object.freeze(["w", "u", "b", "r", "g", "m", "c", "a", ...TWO_COLOR_PAIRS]),
  crown: BORDERLESS_CROWN.crown,
  outline: BORDERLESS_CROWN.outline,
  compositeSize: Object.freeze({ width: OUT_W, height: OUT_H }),
  rows: 260,
});

/** The M20 token crown band's layers for a key, in CC's draw order (the
 *  borderless frame's): the outline, then the crown — a pair's two crowns
 *  lerped across the token's split. */
export function m20TokenCrownLayers(key) {
  if (!M20_TOKEN_CROWN_BAND.keys.includes(key)) throw new Error(`m20TokenCrownLayers: no crown for key ${key}`);
  const crown = TWO_COLOR_PAIRS.includes(key)
    ? placed(floatingCrown(key[0]), M20_TOKEN_CROWN_BAND.crown, { right: floatingCrown(key[1]), ramp: [...PAIR_RAMPS.m20Token] })
    : placed(floatingCrown(key), M20_TOKEN_CROWN_BAND.crown);
  return [placed(BORDERLESS_CROWN.outlineSrc, M20_TOKEN_CROWN_BAND.outline), crown];
}

/** The pill interior the crown must leave alone (1500 × 2100 px): CC's
 *  name pill between its rims, inside its rounded ends. */
export const M20_TOKEN_PILL_HOLE = Object.freeze({ x0: 120, x1: 1380, y0: 106, y1: 216 });

/**
 * What the importer checks on the full 1500 × 2100 M20 token crown
 * composite before it crops the band (pure): `lastAlphaRow` below the
 * band's rows; `peakRow`, the first opaque row at the centre column, the
 * outline's peak at 36 ± 1 (CC's 0.0172 × 2100); and NOTHING over the name
 * pill's interior (M20_TOKEN_PILL_HOLE: the pill and its text show through).
 */
export function m20TokenCrownFindings(buf, width, height, rows) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  const cx = Math.floor(width / 2);
  let peakRow = -1;
  for (let y = 0; y < rows && peakRow < 0; y += 1) if (buf[(y * width + cx) * 4 + 3] >= 250) peakRow = y;
  const h = M20_TOKEN_PILL_HOLE;
  let holeMaxAlpha = 0;
  for (let y = h.y0; y < h.y1; y += 1) for (let x = h.x0; x < h.x1; x += 1) holeMaxAlpha = Math.max(holeMaxAlpha, buf[(y * width + x) * 4 + 3]);
  const failures = [];
  if (lastAlphaRow >= rows) failures.push(`alpha down to row ${lastAlphaRow}, past the band's ${rows} rows`);
  if (Math.abs(peakRow - 36) > 1) failures.push(`the outline's peak at row ${peakRow}, CC's is 36 ± 1`);
  if (holeMaxAlpha > 0) failures.push(`α ${holeMaxAlpha} over the name pill's interior`);
  return { lastAlphaRow, peakRow, holeMaxAlpha, failures, summary: `pill interior α ≤ ${holeMaxAlpha}` };
}

/** The overlay bands the importer builds, by bucket folder. */
export const CC_OVERLAY_BANDS = {
  // TODO 4.11: the Lord of the Rings scroll's crown — a generic band, the
  // pack's crown at its own bounds (SCROLL_CROWN_BAND).
  // TODO 4.11: the Lord of the Rings ring's crown — a generic band, the
  // pack's crown at its own bounds, 1:1 (RING_CROWN_BAND).
  lotrcrown: {
    pack: RING_PACK,
    band: RING_CROWN_BAND,
    keys: RING_CROWN_BAND.keys,
    layers: ringCrownLayers,
    findings: ringCrownFindings,
    keepCorners: RING_KEEP_CORNERS,
    notes: [
      "the ring showcase's legendary crown (TODO 4.11): the pack's 'Legendary Crown' (lotr/crown/<k>.png, 1500x272 at crownBounds 0/0) at 1:1 — the scalloped cream title bar with the frame field round it, which every print of the run carries (all sixty are legendary: LTR #302–331, #794–823); it repaints the card's whole top, its two top corners kept square like the masters'",
      "keys = the pack's eight crowns: w u b r g, m (gold), a (the artifact's blue-grey — a colourless artifact draws master a) and l (the land's brown — the template's keyMap c → l); no pairs (no pair masters)",
      "its field toned with the masters' (RING_SOURCE_TONES)",
    ],
  },
  // TODO 4.61: the Ravnica City crown — a generic band, the pack's opaque
  // roofline at its own bounds, 1:1, cropped above the title bar's rim; the
  // pairs split hard down the dome's rib (RAVNICA_CROWN_BAND).
  ravnicacitycrown: {
    pack: RAVNICA_PACK,
    band: RAVNICA_CROWN_BAND,
    keys: RAVNICA_CROWN_BAND.keys,
    layers: ravnicaCrownLayers,
    findings: ravnicaCrownFindings,
    notes: [
      `the Ravnica City showcase's crown (TODO 4.61): the pack's 'Crown' (ravnica/crowns/<k>.png, 1318x91, RGB — its domed roofline on the border's black) at its crownBounds (91/1500, 0) on a clear 1500x2100 canvas, 1:1 (no resample), cropped to rows 0–${RAVNICA_CROWN_BAND.rows - 1}: the file's last four rows are the title bar's top rim, which the master draws itself (a pair's rim split across the frame's ramp) — every print of the run (32, all legendary) carries it`,
      `keys = the masters' w u b r g m, c (the 'Colorless Crown'), a (the 'Artifact Crown': artifactKeyMap { c: 'a' }) and the ten pairs, the first colour's crown left and the second's right across ${RAVNICA_CROWN_RAMP[0]} → ${RAVNICA_CROWN_RAMP[1]} %W — the dome's cream centre rib, where every two-colour print splits its crown hard`,
      "every crown but the colourless and artifact ones toned onto print as the file loads (RAVNICA_PRINT_TONES.crown: the pixels where it differs from the reference crown)",
    ],
  },
  // TODO 4.11 wave 2: the dossier's crown — a generic band, the pack's
  // crown at its own bounds, the pairs lerped (DOSSIER_CROWN_BAND).
  dossiercrown: {
    pack: DOSSIER_PACK,
    band: DOSSIER_CROWN_BAND,
    keys: DOSSIER_CROWN_BAND.keys,
    layers: dossierCrownLayers,
    findings: dossierCrownFindings,
    notes: [
      "the dossier showcase's legendary crown (TODO 4.11): the pack's 'Legendary Crown' (dossier/crown/<k>.png, 1790x419) at its crownBounds (33/2010, 0) on a clear 2010x2814 canvas, downscaled once to 1500x2100 (Lanczos) and cropped to rows 0–315 — the torn paper strip in the card's colour above the title band that every legendary dossier print carries (MKM #337, #344, #350, #352, #354–375's legends; plain: #336, #343, #358). No cover strip: the crown is drawn over the master's own top",
      `keys = the pack's seven crowns (w u b r g, m gold, c = the artifact's slate crown/a.png) and the ten pairs, the first colour's crown left and the second's right lerped across ${DOSSIER_CROWN_RAMP[0]} → ${DOSSIER_CROWN_RAMP[1]} %W (print's two-colour legends: #356, #359, #360, #362, #363, #365, #370, #373)`,
      "the green and blue crowns toned onto print as the file loads (DOSSIER_PRINT_TONES: the pack draws them 11–12 levels off the frame's own accents, which print uses for the crown too)",
    ],
  },
  // TODO 5.9: the Double Feature crown — a generic band, the pack's crown
  // (the card's whole top) at its own bounds (DBL_CROWN_BAND).
  doublefeaturecrown: {
    pack: DBL_PACK,
    band: DBL_CROWN_BAND,
    keys: DBL_CROWN_BAND.keys,
    layers: dblCrownLayers,
    findings: dblCrownFindings,
    notes: [
      "the Double Feature legendary crown (TODO 5.9): the pack's 'Legend Crown' (doubleFeature/crowns/<k>.png, 2010x341 at crownBounds 0/0 of the 2010x2814 card) on a clear 2010x2814 canvas, downscaled once to 1500x2100 (Lanczos), the card corner cut, cropped to rows 0–257 — the whole top of the card (the black border, the crown's arch over the title bar in the card's colour, the bar's frame; the bar itself left clear) that every legendary DBL print carries (#1 Adeline, #59 Lier, #103 Gisa, #223 Florian, #252 The Celestus; plain: #8, #43)",
      "keys = the pack's seven crowns: w u b r g, m (gold), a (the artifact's — every artifact of the run, any colour, prints the artifact frame: the profile's artifactKeyMap, and keyMap c → a); the pack's land crown 404s, so the land frame draws none",
      "toned onto the prints as the file loads (DBL_PRINT_TONES.crown: the crowns' colour where it differs from another key's crown): Card Conjurer drew them far brighter than print; the red crown, which no DBL print shows, as drawn",
    ],
  },
  // TODO 4.67: the sketch showcase's crown — a generic band, the pack's
  // crown at its own bounds (1:1), the pairs lerped (MH2_CROWN_BAND).
  mh2sketchcrown: {
    pack: MH2_PACK,
    band: MH2_CROWN_BAND,
    keys: MH2_CROWN_BAND.keys,
    layers: mh2CrownLayers,
    findings: mh2CrownFindings,
    notes: [
      "the sketch showcase's legendary crown (TODO 4.67): the pack's 'Legend Crown' (mh2/crowns/<k>.png, 1500x391 at crownBounds 0/0 of the 1500x2100 card) at 1:1, the card corner cut, cropped to rows 0–390 — the card's black top and the sketched arch over the title bar, the bar itself left clear — that every legend of the run prints (MH2 #365 Garth One-Eye gold, #366 General Ferrous Rokiric r|w, #370 Lonis g|u, #377 Sythis g|w, #379 Kaldra Compleat the artifact's)",
      `keys = the pack's seven crowns (w u b r g, m gold, a the artifact's — the colourless key maps c → a) and the ten pairs, the first colour's crown and the second's lerped across ${MH2_PAIR_RAMP[0]} → ${MH2_PAIR_RAMP[1]} %W: print blends a two-colour legend's crowns, the first colour's spatter fading into the second's (#366, #370, #377) — not the pack's hard 'Right Half for Legend Crowns' seam (mh2/crowns/rightHalf.png, x 748–778)`,
      "no land crown: the pack draws none and no land prints the frame",
    ],
  },
  // TODO 4.11 wave 2: the Breaking News crown — a generic band, the pack's
  // crown at its own bounds, the pairs lerped (BREAKING_NEWS_CROWN_BAND).
  breakingnewscrown: {
    pack: BREAKING_NEWS_PACK,
    band: BREAKING_NEWS_CROWN_BAND,
    keys: BREAKING_NEWS_CROWN_BAND.keys,
    keepCorners: ["tl", "tr"],
    layers: breakingNewsCrownLayers,
    findings: breakingNewsCrownFindings,
    notes: [
      "the Breaking News showcase's legendary crown (TODO 4.11): the pack's 'Legendary Crown' (breakingNews/crown/<k>.png, 1965x72) at its crownBounds (4/2010, 2/2814) on a clear 2010x2814 canvas, downscaled once to 1500x2100 (Lanczos) and cropped to rows 0–59 — the coloured rule with its notched V across the page's top edge that the run's legendary print carries (OTP #63 Mindslaver; plain: #61, #62). No cover strip: the crown is drawn over the master's own top",
      `keys = the pack's eight crowns (w u b r g, m gold, a the artifact's, l the land's — the template's keyMap c → l, artifactKeyMap c → a) and the ten pairs, the first colour's crown left and the second's right lerped across the frame's own ${BREAKING_NEWS_PAIR_RAMP[0]} → ${BREAKING_NEWS_PAIR_RAMP[1]} %W (no two-colour legend of the run prints one)`,
      "nothing toned (BREAKING_NEWS_PRINT_TONES)",
    ],
  },
  lotrscrollcrown: {
    pack: SCROLL_PACK,
    band: SCROLL_CROWN_BAND,
    keys: SCROLL_CROWN_BAND.keys,
    layers: scrollCrownLayers,
    findings: scrollCrownFindings,
    notes: [
      "the scroll showcase's legendary crown (TODO 4.11): the pack's 'Legendary Crown' (scroll/crowns/<k>.png, 1909x70) at its crownBounds (49/2010, 43/2814) on a clear 2010x2814 canvas, downscaled once to 1500x2100 (Lanczos) and cropped to rows 0–99 — the rolled top edge of the title scroll every legendary scroll print carries (LTR #470, #526, LTC #422; plain: #457, #700, LTC #412). No cover strip: the crown is drawn over the master's own title scroll",
      "keys = the pack's eight crowns: w u b r g, m (gold), a (the artifact's light blue — a colourless artifact draws master a) and l (the land's brown — the template's keyMap c → l); no pairs (no pair masters)",
    ],
  },
  // TODO 4.48: the M20 full-art token's crown — a generic band, the
  // borderless frame's floating crown at its own bounds.
  m20tokencrown: {
    pack: "M15 'Legend Crowns (Floating)' (packM15LegendCrownsFloating.js), drawn as CC's autoBorderlessFrame draws the crown and its outline (creator-23.js:1227–1266) — over the full-art token masters (groupToken-2.js)",
    band: M20_TOKEN_CROWN_BAND,
    keys: M20_TOKEN_CROWN_BAND.keys,
    layers: m20TokenCrownLayers,
    findings: m20TokenCrownFindings,
    notes: [
      "the full-art token's legendary crown (TODO 4.48): CC's floating crown with its outline UNDER it, at CC's borderless bounds (crown 3.07/1.91/93.87x10.24 %, outline 2.8/1.72/94.4x10.62 %), composited 1:1 at 1500x2100 (every piece 1500-native) over a clear canvas and cropped to rows 0–259 (the outline's extent); nothing erased or covered — an overlay band over the m20token* masters (frames bucket)",
      "measured 2026-10-15 on 11 crowned M20+ prints (Scryfall PNGs at 1500x2100; TFDN #13, TOTJ #6, TTDC #18 / #19, TMOM #6, TLCC #7, TLTR #20, TCMM #60, TAFR #8 / #13, TM3C #11): the crown's top edge into the black border +2.5 px from CC's on the 2023+ prints (median), its wings +4 / +1 px — used as drawn, as the name pill (+1.3 px, TODO 4.48); the crown's hole is the pill's interior (rows 104–217 between the ends: α 0 there, checked), so it repaints only the pill's rims and ends, as the prints' crown carries them",
      "keys = w u b r g, m (gold: three or more colours, or a pair drawn gold), c (CC's grey C crown, on the plain templates' charcoal colourless), a (CC's silver A crown, the artifact templates' colourless: keyMap c → a; TNEO #16, TONE #9) and the ten pairs — the first colour's crown on the left, the second's on the right, lerped (premultiplied) across PAIR_RAMPS.m20Token (40→60 %W, the token's own split: TDMU #21 R|G, TMKM #13 G|W)",
    ],
  },
  // 4.6f (wave 2b): the extended-art crown — a generic band (`layers` /
  // `findings`), composited 1:1 at the card's size.
  extendedcrown: {
    pack: "M15 'Legend Crowns (Floating)' (packM15LegendCrownsFloating.js), drawn as CC's autoExtendedArtFrame does (creator-23.js:1311–1362, makeExtendedArtFrameByLetter :2296–2365)",
    band: EXTENDED_CROWN_BAND,
    keys: EXTENDED_CROWN_BAND.keys,
    layers: extendedCrownLayers,
    findings: extendedCrownFindings,
    notes: [
      "the extended-art legendary crown (TODO 4.6f, wave 2b): CC's floating crown over its BLACK 'Crown Border Cover' strip (drawn, not erased — the borderless frame erases it) with the outline ON TOP, as autoExtendedArtFrame draws them, composited 1:1 at 1500x2100 (every piece 1500-native) and cropped to rows 0–259 (the outline's extent); an overlay band over the extendedart masters (Card Conjurer's extended frames since TODO 4.7, frames bucket)",
      "keys = the seven colour keys of the extendedart template: w u b r g, m (gold: a three-colour card, or a pair drawn gold), c (CC's colourless crown, over the see-through colourless master and the artifact one alike: the overlay is keyed by the card's colour — owner Round 67 kept it after CC's artifact crown measured no closer: C nearer on 8 of 11 colourless legendary artifacts); CC's artifact crowns (and their 'Alt') are not used",
      "the ten pairs (TODO 4.7 follow-up): the pair's two floating crowns lerped across PAIR_RAMPS.crownFloating (40→60 %W, the borderless pairs' measure), first canonical colour on the left, drawn over the pair masters; measured 2026-10-14 on ten crowned two-colour extended-art prints (FRC #96, FDN #476 / #479 / #481–483, WOE #360, OTJ #366 / #367, WOC #39): median |ΔRGB| over the band's visible pixels 15.3–24.0 against 51.0–121.7 for the gold crown",
      "the band's slot is CC's bounds (lib/cards/template-layout.ts EXTENDED_CROWN, from row 0): since TODO 4.7 the extendedart masters are Card Conjurer's extended frames, whose title bar tops out at 4.98 %H as FDN #442 / #455 print it (over the old MSE masters, whose bar topped out at 5.43 %H, the slot sat 10 px lower)",
    ],
  },
  // TODO 4.25: the Universes Beyond extended-art crown — the extendedcrown
  // recipe over the Universes Beyond floating crowns.
  extendedartubcrown: {
    pack: "'Floating Legend Crowns (Universes Beyond)' (packUBLegendCrownsFloating.js), drawn as the extended-art crown is (extendedcrown: CC's autoExtendedArtFrame order)",
    band: UB_EXTENDED_CROWN_BAND,
    keys: UB_EXTENDED_CROWN_BAND.keys,
    layers: ubExtendedCrownLayers,
    findings: extendedCrownFindings,
    notes: [
      "the Universes Beyond extended-art legendary crown (TODO 4.25, owner 2026-11-25): the pack's FLOATING crown (m15/ub/crowns/floating/<k>.png, 1408x215 at the M15 floating crown's bounds 3.07/1.91/93.87x10.24 %) over the BLACK cover strip (3.94/2.77/92.14x1.77 %, drawn) with the M15 floating outline ON TOP (2.8/1.72/94.4x10.62 %) — extendedcrown's recipe and slot, composited 1:1 at 1500x2100 and cropped to rows 0–259; an overlay band over the extendedartub and extendedartubland masters",
      "measured 2026-11-25 on 35 crowned prints (WHO, PIP, FIN, FIC, LTR, LTC, ACR; the band over the pack's master of the print's colour, the median |ΔRGB| over the crown's pixels, best of ±4 px): this crown 1.0–16.7 (median 6.3) against the M15 floating crown's 9.0–31.3 (median 17.7), closer on all 35",
      "keys = eight of the pack's nine crowns: w u b r g, m (gold), a (the artifact silver: a colourless legendary ARTIFACT wears it — FIC #193, ACR #170, PIP #960, LTR #793, WHO #1070 read 1.7–2.7 against the grey C crown's 2.0–3.7 — so the spell frame, whose colourless master is the artifact frame, maps c → a) and l (the land grey: the land frame maps c → l); not the pack's grey colourless C crown, which neither frame draws; a legendary land wears its colour's crown (WHO #1054 Trenzalore Clocktower blue, LTC #160 The Black Gate black, the any-colour WHO #1053 / ACR #171 gold)",
      "the ten pairs: the pair's two floating crowns lerped across PAIR_RAMPS.crownFloating (40→60 %W, as extendedcrown's), first canonical colour on the left, drawn over the pair masters (PIP #955 Rex W|U, LTR #779 Doors of Durin R|G, WHO #997 The Dalek Emperor B|R, FIN #501 Omega G|U)",
    ],
  },
  // TODO 4.72: the extended-art Nyx crown — the extendedcrown recipe with
  // CC's older Nyx inner crown between the crown and the outline.
  extendedartnyxcrown: {
    pack: "M15 'Legend Crowns (Floating)' (packM15LegendCrownsFloating.js) + the older 'Inner Crowns' Nyx strips (m15/innerCrowns/m15InnerCrown<L>Nyx.png), drawn as CC's autoExtendedArtFrame draws a legendary Nyx card (creator-23.js:1311–1362, makeExtendedArtFrameByLetter :2296–2385)",
    band: EXTENDED_NYX_CROWN_BAND,
    keys: EXTENDED_NYX_CROWN_BAND.keys,
    layers: extendedNyxCrownLayers,
    findings: extendedCrownFindings,
    notes: [
      "the extended-art Nyx dress's legendary crown (TODO 4.72, owner 2026-12-01): extendedcrown's recipe and slot — the BLACK cover strip (3.94/2.77/92.14x1.77 %, drawn), CC's floating crown (3.07/1.91/93.87x10.24 %), then the Nyx inner crown (the starfield strip between the crown's arch and the title bar: m15/innerCrowns/m15InnerCrown<L>Nyx.png, 1008x50 at 16.4/2.39/67.2x2.39 %, 1:1) and the floating outline ON TOP (2.8/1.72/94.4x10.62 %), as CC's autoExtendedArtFrame draws a legendary Nyx card — composited 1:1 at 1500x2100 (every piece 1500-native) and cropped to rows 0–259; an overlay band over the extendedartnyx masters",
      "measured 2026-12-01 on eight crowned extended Nyx prints (MSC #305 w, ECL #361 b, THB #311 b, NEO #480 g, THB #325 g, MAT #165 G|W, MSC #403 and CMM #773 gold; the band over the extended Nyx master of the print's colour, the median |ΔRGB| over the band's opaque pixels, best of ±4 px): with the strip 11.0–56.0, without it 14.3–57.0 — lower on seven, equal on one (MSC #305); the accurate pack's Nyx strip (innerCrowns/new/nyx, m15nyxcrown's) within 0.4 of the older one",
      "keys = w u b r g, m (gold: a three-colour card, or a pair drawn gold) and the ten pairs — the two floating crowns and the two strips lerped across PAIR_RAMPS.crownFloating (40→60 %W, extendedcrown's), first canonical colour on the left (MAT #165 Calix G|W prints the green crown on the left) — and c: extended art's grey C crown with NO strip, extendedcrown/c's layers (owner Round 67: a colourless card on extended art wears the grey C crown whatever master it paints; no colourless extended Nyx card is printed and Card Conjurer draws no C Nyx strip)",
    ],
  },
  m15crown: {
    pack: "M15 'Legend Crowns (New)' (packM15LegendCrownsNew.js, groupAccurate.js — the pack the M15 masters come from)",
    band: CROWN_BAND,
    keys: CROWN_BAND_KEYS,
    notes: [
      "the standard legendary crown, drawn over the m15, m15artifact and m15land masters (TODO 4.6a; design 2026-09-29 §1.1): CC's autoM15NewFrame draws the black 'Legend Crown Border Cover' then the crown after the P/T plate — here composited alone at 2010x2814, downscaled once, corners cut, rows 0–409 kept",
      "a pair (wu … gu) is the first colour's crown on the left, the second's on the right, blended through an UNTILTED ramp 45→55 %W (the prints' crown split, each pixel de-shaded against the two single-colour crowns, measures 45.5 / 49.3 / 53.6 %W at 10 / 50 / 90 % on FDN's gold pairs, 46.4 / 49.4 / 53.6 on TLA's hybrids) as a premultiplied lerp — CC's stacking (maskRightHalf.png, tilted +1.35 %W) would double the crown's shadow over the art",
      "the older 'regular' crowns (crowns/m15Crown?.png, 1900x469) are a different pack and never mixed in",
    ],
  },
  // TODO 4.7: the Nyx dress's crown — the m15crown recipe with CC's Nyx
  // inner crown as its last layer (`inner`).
  m15nyxcrown: {
    pack: "M15 'Legend Crowns (New)' (packM15LegendCrownsNew.js) + 'Inner Crowns' Nyx (packM15InnerCrownsNew.js), groupAccurate.js",
    band: CROWN_BAND,
    keys: NYX_CROWN_BAND_KEYS,
    inner: NYX_INNER_CROWN,
    notes: NYX_CROWN_NOTES,
  },
  // TODO 4.25: the Universes Beyond crown — the same recipe over the UB
  // pack's crowns.
  m15ubcrown: {
    pack: "'Legend Crowns (Universes Beyond)' (packUBLegendCrownsNew.js, groupAccurate.js — the pack the Universes Beyond masters come from)",
    band: UB_CROWN_BAND,
    keys: UB_CROWN_BAND_KEYS,
    notes: [
      "the Universes Beyond legendary crown, drawn over the m15ub, m15ubartifact and m15ubland masters (TODO 4.25): m15crown's recipe — the black 'Legend Crown Border Cover', then the crown at the same bounds (the pack's own: 44/2010, 53/2814, 1922x493) — over the UB pack's smooth crowns, composited at 2010x2814, downscaled once, corners cut, rows 0–409 kept",
      "keys: w u b r g, m (gold), a (the artifact silver), l (the land grey) and c (the colourless crown of the see-through spell frame, TODO 4.25 follow-up: the pack's ub/crowns/new/c.png, the M15 pack's colourless crown byte for byte — m15crown/c's pixels under this band's name), then the ten pairs, the first colour's crown lerped into the second's through the untilted 45→55 %W crown ramp as m15crown's are",
      "the pack's FLOATING crowns (m15/ub/crowns/floating, packUBLegendCrownsFloating.js) belong to the UB full-art / extended looks and are not imported; the older 'regular' UB crowns (m15/ub/crowns/m15Crown?.png) are a different pack and never mixed in",
    ],
  },
  // TODO 5.1d: the double-faced bodies' crowns — our m15crown band cut
  // through CC's DFC crown twins' alpha round the well / housing (`cut`).
  m15dfccrown: {
    pack: DFC_CROWN_CUTS.m15dfccrown.pack,
    band: CROWN_BAND,
    keys: DFC_CROWN_KEYS,
    cut: DFC_CROWN_CUTS.m15dfccrown,
    notes: DFC_CROWN_NOTES("transform 'Legend Crown' twin (m15/transform/crowns/regular/<k>.png, cut round the LEFT well)", "the transform front, the transform land front and the 2016–22 transform back"),
  },
  m15dfccrownright: {
    pack: DFC_CROWN_CUTS.m15dfccrownright.pack,
    band: CROWN_BAND,
    keys: DFC_CROWN_KEYS,
    cut: DFC_CROWN_CUTS.m15dfccrownright,
    notes: DFC_CROWN_NOTES("transform 'Legend Crown (Back)' twin (m15/transform/crowns/regular/new/<k>.png, cut round the ▼ back's RIGHT well)", "the ▼ transform back"),
  },
  m15mdfccrown: {
    pack: DFC_CROWN_CUTS.m15mdfccrown.pack,
    band: CROWN_BAND,
    keys: DFC_CROWN_KEYS,
    cut: DFC_CROWN_CUTS.m15mdfccrown,
    notes: DFC_CROWN_NOTES("modal 'Regular Legend Crown' twin (modal/crowns/regular/<k>.png, cut round the housing — its tip reaches into the crown's leg, which keeps its own pixels under the twin's alpha)", "the modal front and the modal back"),
  },
  // TODO 4.11: the MUL Tarkir dragon-wing showcase's crown — a generic band,
  // the pack's crown at its own bounds, 1:1 (TARKIR_CROWN_BAND).
  tarkirdragoncrown: {
    pack: TARKIR_PACK,
    band: TARKIR_CROWN_BAND,
    keys: TARKIR_CROWN_BAND.keys,
    layers: tarkirCrownLayers,
    findings: tarkirCrownFindings,
    notes: [
      "the Tarkir showcase's legendary crown (TODO 4.11): the pack's 'Legend Crown' (tarkir/crowns/<k>.png, 1145x65 at crownBounds 180/51 px) at 1:1 over a clear card, rows 0–119 kept — the row of dragon-wing spikes along the title bar's top that every printing of the run carries (MUL #1, #60 and their twins are all legendary); drawn over the master's own bar",
      `keys = w u b r g, m (gold), c (the artifact crown, tarkir/crowns/a.png — the master c is the artifact frame) and the ten pairs: the first colour's crown left, the second's right, lerped across ${rampName(TARKIR_PAIR_RAMP)} — the pack's own 'Right Half' mask (tarkir/maskFrame.png) — as MUL #60 Taigam (white-blue) prints it, its centre bulb the two blended`,
      "the w and u crowns toned with the masters (TARKIR_SOURCE_TONES)",
    ],
  },
  // TODO 4.11 wave 2: the Dominaria United Stained Glass crown — a generic
  // band (SG_CROWN_BAND), the pack's crown at its bounds, 1:1; a pair's dome
  // through the pack's Inner Crown mask.
  stainedglasscrown: {
    pack: SG_PACK,
    band: SG_CROWN_BAND,
    keys: SG_CROWN_BAND.keys,
    layers: sgCrownLayers,
    findings: sgCrownFindings,
    notes: [
      "the stained-glass legendary crown (TODO 4.11 wave 2): the pack's 'Legend Crown' (dmu/stainedGlass/crowns/<k>.png, 1160x55 at its bounds 170/29 px) at 1:1 over a clear card, rows 0–119 kept — the dome of glass over the title bar and the panes either side, in the card's colour, which every printing of the run carries (all 109 are legendary: DMU #287–368, MUL #5 … #59 and twins); drawn over the master's own band",
      `keys = w u b r g m, c (the gold crown, as the master: no colourless print) and the ten pairs: the GOLD crown, its dome's glass the pair's two domes lerped (premultiplied) across ${rampName(SG_CROWN_RAMP)} through the pack's Inner Crown mask (crown.svg), as DMU #310 Radha (R|G) and #292 Aron (W|B) print it — gold rim and panes, the dome turning from the first colour to the second`,
      "the domes and panes toned with the masters (SG_PRINT_TONES); the crown's dome rim reaches 8 px higher than print's and its panes start 8 px higher (print's band is shorter): as drawn",
    ],
  },
  // TODO 4.11 (wave 1): the Zendikar Rising hedron showcase's crown — a
  // generic band (ZNR_CROWN_BAND), the pack's crown at CC's bounds, 1:1.
  fullartcrown: {
    pack: `${ZNR_PACK}: its '… Crown' pieces`,
    band: ZNR_CROWN_BAND,
    keys: ZNR_CROWN_BAND.keys,
    layers: znrCrownLayers,
    findings: znrCrownFindings,
    notes: [
      "the ZNR showcase's legendary crown (TODO 4.11): the pack's crown (m15ZendikarRisingCrown<K>.png, 1412x245 — the title pill's two ends drawn bigger, with their hedron points) at CC's bounds 2.94/2.34/94.14x11.67 % over a clear canvas, 1:1 at 1500x2100, rows 0–299 kept; nothing erased — it covers the title piece's ends whole, as CC draws it over them; an overlay band over the fullart masters (frames bucket)",
      "keys = w u b r g, m (gold: three or more colours, or a pair — the template draws no pair masters), c (the colourless crown over the see-through frame) and the ten pairs: the first colour's crown on the left, the second's on the right, lerped across PAIR_RAMPS.crown (45→55 %W, where neither end draws anything) — #313 Phylath, World Sculptor prints the red end left and the green right over its gold bars; the pack's A and L crowns are not imported (no artifact or land master)",
      "the prints: #300 Moraug (R), #312 Omnath (4 colours: gold), #313 Phylath (R|G) — the ends' outline and points land on CC's within 2 px once the title bar is registered",
    ],
  },
};

// ---------------------------------------------------------------------------
// Rider sets (TODO 5.1a): small images a profile draws at a slot keyed by
// something other than the card's colour — the transform icon glyphs, keyed
// by the icon family's glyph for the face's role (FrameOverlaySlot
// `anatomy: "dfcIcon"`, lib/cards/anatomy.ts resolveFrameOverlays). Built
// by scripts/import-cc-frames.mjs (`--only dfcicon`) into
// .frames-build/<folder>/<key>.png + .webp at `size` × `size`, published
// like a master, never committed.
// ---------------------------------------------------------------------------

/** The rider sets the importer builds, by bucket folder. */
/** The 1993 frame's five colour symbols (TODO 4.10c / 4.24, symbol style
 *  "original" — lib/cards/symbol-style.ts): Card Conjurer's old set, one
 *  600 × 600 SVG per colour holding the WHOLE pip (its pale disc and the
 *  1993 drawing). Rasterised at 216 px — three times the 72 px cost disc of
 *  the HD bake, so no bake upsamples one. The folder and the letters are
 *  the style's (ORIGINAL_SYMBOL_FOLDER, ORIGINAL_SYMBOL_LETTERS; a unit test
 *  holds them together). */
export const MANA_ORIGINAL_SIZE = 216;
export const MANA_ORIGINAL_FILES = Object.fromEntries(["w", "u", "b", "r", "g"].map((c) => [c, `img/manaSymbols/old/old${c}.svg`]));

export const CC_RIDERS = {
  manaoriginal: {
    pack: "img/manaSymbols/old (the set CC's creator loads for its Alpha / Beta / Unlimited and Legends packs: manaSymbols 'old' in creator-23.js)",
    size: MANA_ORIGINAL_SIZE,
    files: MANA_ORIGINAL_FILES,
    output: `${MANA_ORIGINAL_SIZE}x${MANA_ORIGINAL_SIZE} mana symbols (a whole pip each: the disc in its own colour and the 1993 drawing in black; clear outside the disc)`,
    notes: [
      "the 1993 frame's five colour symbols (TODO 4.10c / 4.24; symbol style \"original\" on agclassic and alphaland): mana-font has only the old sun (`w-original`), so all five come from this ONE set and are drawn as images in the cost row and the rules text, through the path an owner's custom pip uses — never a font glyph on our own disc",
      "proof 3 (2026-10-08, Scryfall scans of 14 sets on the 1993 frame): the ringed twelve-ray sun is printed by nine sets, Alpha 1993 → Fallen Empires 1994 (LEA LEB 2ED ARN ATQ 3ED LEG DRK FEM); Fourth Edition 1995, Ice Age, Chronicles, Homelands and Alliances print today's sun. The drop, skull, flame and tree are today's shapes drawn to fill the disc; Alpha / Beta / Unlimited print a rougher skull than this file's",
      "each SVG is rasterised at 216 px (sharp, density 300, Lanczos): three times the HD bake's 72 px cost disc, so neither bake upsamples; generic and hybrid symbols, {C}, {X} and {T} stay the font's (the era's {T} is mana-font `tap-3ed`, Revised's tilted T)",
    ],
  },
  dfcicon: {
    pack: "packM15TransformTypes.js 'Transform Icons' (groupDFC.js) — the 12 of CC's 14 icon files that a printing wears",
    size: DFC_ICON_SIZE,
    files: DFC_ICON_FILES,
    notes: [
      "the transform icon glyphs (TODO 5.1a; design 2026-10-02 §2.1, frames.md §1.4 / §4.6): each file is a black disc with the glyph in white — CC draws it INSIDE the master's well at 5.94 / 5.05 / 7.34 × 5.24 % (89 / 106, 110 × 110 px at HD), replacing the default ▲ the front master carries; rasterised at 220 px (2× the drawn 110, so the HD bake never upsamples; sharp at density 300 for the SVGs, Lanczos for the two PNGs)",
      "the family → glyph map (lib/cards/dfc.ts DFC_ICON_GLYPHS): arrows ▲ `default` / ▼ `downarrow` (BOT 2022-11 → today; the ▼ is baked into the m15dfcback master, so `downarrow` is published but drawn by no wave-1 profile); sunmoondfc `sun` / `moon` (SOI, EMN, MID, VOW); mooneldrazidfc `fullmoon` / `emrakul` (EMN); compasslanddfc `compass` / `land` (XLN, RIX, LCI); fandfc `fanclosed` / `fanopen` (NEO); originpwdfc `spark` / `planeswalker` (ORI — the walker bodies, TODO 5.13, ask first)",
      "keys are lowercase (the frames bucket's object keys are: downarrow, fanclosed, fanopen); CC's Lesson and Hammer icons have no DFC printing (BOT prints the plain ▲ / ▼) and are not built; the silver / SLD waxing-and-waning moon and upside-down families have no file",
    ],
  },
};

/** A card-% rect as a pixel box on a W × H canvas (CC's bounds, rounded). */
export function rectPx(rect, width, height) {
  return {
    x: Math.round((rect.leftPct / 100) * width),
    y: Math.round((rect.topPct / 100) * height),
    width: Math.round((rect.widthPct / 100) * width),
    height: Math.round((rect.heightPct / 100) * height),
  };
}

/** A W × H transparent 8-bit RGBA canvas with `img` (box.width ×
 *  box.height RGBA) placed at the box — CC drawing an image at its bounds. */
export function placeOnCanvas(img, box, width, height) {
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < box.height; y += 1) {
    const ty = box.y + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < box.width; x += 1) {
      const tx = box.x + x;
      if (tx < 0 || tx >= width) continue;
      img.copy(out, (ty * width + tx) * 4, (y * box.width + x) * 4, (y * box.width + x) * 4 + 4);
    }
  }
  return out;
}

/**
 * One crown band key's recipe: the black cover, then the crown — a mono key
 * CC's crown letter as it is, a pair the first colour's crown lerped into
 * the second's through the crown ramp. Throws for a key the band doesn't
 * build.
 */
export function crownBandRecipe(key, band = CROWN_BAND) {
  if (TWO_COLOR_PAIRS.includes(key)) {
    const [a, b] = key.split("");
    return {
      cover: CROWN_COVER_SRC,
      left: `${band.source}/${a}.png`,
      right: `${band.source}/${b}.png`,
      ramp: PAIR_RAMPS.crown,
    };
  }
  if (!band.keys.includes(key)) throw new Error(`crownBandRecipe: no crown for key ${key}`);
  return { cover: CROWN_COVER_SRC, left: `${band.source}/${key}.png`, right: null, ramp: null };
}

const pctBox = (r) => `${r.leftPct}/${r.topPct}/${r.widthPct}×${r.heightPct} %`;

/** How provenance prints a crown band key's recipe. */
export function describeCrownBand(recipe, band = CROWN_BAND) {
  const crown = recipe.right
    ? `${recipe.left} ⟷ ${recipe.right} lerped through ${rampName(recipe.ramp)}`
    : recipe.left;
  return [`${recipe.cover} over ${pctBox(band.cover)}`, `${crown} at ${pctBox(band.crown)}`];
}

/** Every Card Conjurer file the crown band reads. */
export function crownBandSourceFiles(keys = CROWN_BAND_KEYS, band = CROWN_BAND) {
  const files = new Set();
  for (const key of keys) {
    const recipe = crownBandRecipe(key, band);
    files.add(recipe.cover);
    files.add(recipe.left);
    if (recipe.right) files.add(recipe.right);
  }
  return [...files].sort();
}

/**
 * What the importer checks on a full 1500 × 2100 crown composite before it
 * crops the band (pure; the numbers go in its log and the unit test):
 *   • `lastAlphaRow` — the lowest row with any alpha; the crop keeps rows
 *     0 … rows − 1, so it must be below `rows`;
 *   • `peakRow` — the first row at the card's centre column that is not the
 *     cover's black (the crown's peak; the prints: row 42 ± 2 at HD);
 *   • `artMaxAlpha` / `artPartial` — inside `artSlot` (card %), the most
 *     opaque pixel and the share with α > 0.05: the crown only shadows the
 *     top of the art, never covers it — α ≤ 119 in the M15 slot, where the
 *     frame's own window edge sits over the darkest of it; α ≤ 79 on the art
 *     you can see, rows 238–244 px (all 19 bands, after v35). The importer
 *     refuses a band above 127.
 */
export function crownBandFindings(buf, width, height, rows, artSlot) {
  let lastAlphaRow = -1;
  for (let y = height - 1; y >= 0 && lastAlphaRow < 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (buf[(y * width + x) * 4 + 3] > 0) {
        lastAlphaRow = y;
        break;
      }
    }
  }
  const cx = Math.floor(width / 2);
  let peakRow = -1;
  for (let y = 0; y < rows; y += 1) {
    const o = (y * width + cx) * 4;
    if (buf[o + 3] > 0 && buf[o] + buf[o + 1] + buf[o + 2] > 3 * 40) {
      peakRow = y;
      break;
    }
  }
  const box = rectPx(artSlot, width, height);
  let artMaxAlpha = 0;
  let artPartial = 0;
  for (let y = box.y; y < box.y + box.height; y += 1) {
    for (let x = box.x; x < box.x + box.width; x += 1) {
      const a = buf[(y * width + x) * 4 + 3];
      if (a > artMaxAlpha) artMaxAlpha = a;
      if (a > 0.05 * 255) artPartial += 1;
    }
  }
  return { lastAlphaRow, peakRow, artMaxAlpha, artPartialPct: (artPartial / (box.width * box.height)) * 100 };
}

// ---------------------------------------------------------------------------
// The holofoil stamp's notch pieces (TODO 4.9c): Card Conjurer's holo-stamp
// arch, drawn OVER a master (FrameOverlaySlot "holoStamp" — lib/cards/
// template-layout.ts M15_HOLO_STAMP / M15PW_HOLO_STAMP), built by
// scripts/import-cc-frames.mjs (`--only m15holostamp,m15pwholostamp`) into
// .frames-build/<folder>/<key>.png + .webp and published to the bucket like a
// master, never committed.
//
// Every one of CC's pieces holds a capture of WotC's hologram inside its
// oval (the planeswalker symbol tiled in silver — all 11 M15 and 8 walker
// pieces; `m15/holoStamps/stamp.png` too), so NOTHING of a piece reaches the
// bucket as it is (owner 2026-09-29: cleaned of any hologram capture before
// the bucket). The recipe takes ONE piece per pack as the arch's GEOMETRY —
// CC's U, the one flat saturated rim (0,117,190), which decomposes exactly
// into its three sources (the translucent white bevel, the rim, the black)
// — tints the rim to the master's own bar (sampled where it is flat), keeps
// the bevel and the black, and cuts the oval region (the slot's oval plus
// HOLO_STAMP_CUT_MARGIN_PX) to transparent. The tint is the point, not a
// convenience: CC's holo pack predates its accurate M15 pack, so its W rim
// is a bluish white (252,254,255) against our cream bar (244,243,236), its
// R (239,56,39) and G (0,123,67) more saturated than ours (209,77,53 /
// 42,108,69), its C (192,191,188) darker than our grey (223,224,224) —
// only U matches. The walker rims match our walker masters exactly, so the
// tinted w u b r g m reproduce CC's own pieces; the colourless walker, which
// CC has no piece for, is sampled like the rest. The snow and devoid frames
// carry no pieces of their own: their bars are M15's pixels (snow) or the
// colourless grey (devoid), so their entries map onto these keys.
//
// The two-colour PAIR frames (the 4.9c follow-up, owner round 26,
// 2026-10-03) take the same geometry with the rim tinted PER COLUMN: a pair
// master's bar under the notch is its pinline layer, the two colours lerped
// across PAIR_RAMPS.pinline (40→60 %W = 600–900 px) — and the notch sits at
// 654–846 px, INSIDE the ramp, so its left foot stands on an ≈ 20 % blend
// and its right on ≈ 80 %. One flat tint can't meet both; the rim takes the
// bar's own colour at each column, read off the pair master itself (rows
// 1940–1947 at every x of the piece's bounds), so the arch is that bar
// lifted — the foot matches the bar pixel for pixel on both sides and the
// rim runs through the ramp over the oval exactly as the pinline does. ONE
// piece per pair serves every pair master: the bar's flat rows (1941–1949)
// are the same bytes on m15/<pair>, m15/<pair>-h (the hybrid dress's grey
// L bars are its title and type bars; its text-box pinline is the pair's),
// m15artifact/<pair>, m15land/<pair> and the snow pairs m15snow/<pair> /
// m15snowland/<pair> (4.6f wave 2c; their white bars are the title and type
// bars, and the snow pack's pinline is M15's — measured: the bar under the
// notch is m15's pair bar at every column; the land and snow pairs differ
// only on the bar's anti-aliased top rows, by ≤ 5 levels, as the mono `l`
// key does on m15land) — the importer refuses the key if any of them drifts.
// ---------------------------------------------------------------------------

/** Where a master's bar is sampled (card px): the centre column's run of
 *  flat bar rows — every sampled pixel must agree within `tolerance`. A
 *  per-column key (`rampKeys`) reads the same rows at every column of the
 *  piece's bounds instead of `x`. */
const M15_BAR_SAMPLE = Object.freeze({ x: 750, rows: [1940, 1947], tolerance: 2 });
const M15PW_BAR_SAMPLE = Object.freeze({ x: 750, rows: [1932, 1935], tolerance: 2 });

/** The mono keys of the M15 notch (the colour's bar; m gold; c the
 *  colourless grey; a the artifact silver; l the land taupe). */
const M15_NOTCH_MONO_KEYS = ["w", "u", "b", "r", "g", "m", "a", "l", "c"];

/** The Universes Beyond notch's box on the 1500 × 2100 card (TODO 4.25):
 *  CC's 637.97, 1891.04 + 222.58 × 102.24 on whole pixels. */
export const UB_NOTCH_BOX = Object.freeze({ x: 638, y: 1891, width: 223, height: 102 });
/** The piece row its feet are read at (the bar's rows 1940–1947 at HD). */
const UB_NOTCH_FOOT_Y = 1944 - UB_NOTCH_BOX.y;
const UB_NOTCH_MONO_KEYS = ["w", "u", "b", "r", "g", "m", "a", "l", "c"];

/** The Universes Beyond EXTENDED-ART notch's box on the 1500 × 2100 card
 *  (TODO 4.25): the pack's piece is 224 × 102 at 638.1, 1891.05 px, 1:1. */
export const UB_EXTENDED_NOTCH_BOX = Object.freeze({ x: 638, y: 1891, width: 224, height: 102 });
/** Its mono keys: the spell frame's seven (c = its artifact-frame master)
 *  and the land frame's colourless grey. */
const UB_EXTENDED_NOTCH_MONO_KEYS = ["w", "u", "b", "r", "g", "m", "c", "l"];
/** The extended Universes Beyond masters' bottom pinline: rows 1939–1947
 *  (black from 1948), flat at x 750 on every master. */
const UB_EXTENDED_BAR_SAMPLE = Object.freeze({ x: 750, rows: [1939, 1947], tolerance: 2 });

/** The notch pieces the importer builds, by bucket folder. `shape` is the
 *  CC piece whose geometry every key takes, at CC's bounds (1:1 at HD);
 *  `arc` its rim colour; `barOf` the master (template/key under the build
 *  or cache dir) whose bar tints each key's rim; `oval` the slot's oval.
 *  `rampKeys` are the keys tinted PER COLUMN (the pairs: their bar is a
 *  ramp), and `barSharedBy` names the other masters each of those keys is
 *  drawn over, whose bar must be the sampled one's within the tolerance at
 *  every column — else the importer refuses the key (a dress whose bar
 *  drifted needs its own key). */
export const HOLO_STAMP_NOTCHES = {
  m15holostamp: {
    pack: "M15 'Holo Stamps' (packM15HoloStamps.js)",
    shape: {
      src: "img/frames/m15/holoStamps/m15HoloStampU.png",
      size: { width: 192, height: 96 },
      // 2 px below CC's bounds (90.34 %): see M15_HOLO_STAMP's note.
      bounds: { leftPct: 43.6, topPct: 90.34 + (2 / 2100) * 100, widthPct: 12.8, heightPct: 4.58 },
      arc: [0, 117, 190],
    },
    keys: [...M15_NOTCH_MONO_KEYS, ...TWO_COLOR_PAIRS],
    barOf: {
      w: "m15/w",
      u: "m15/u",
      b: "m15/b",
      r: "m15/r",
      g: "m15/g",
      m: "m15/m",
      c: "m15/c",
      a: "m15artifact/c",
      l: "m15land/c",
      // A pair's rim is read off m15's gold-split pair master, per column.
      ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, `m15/${pair}`])),
    },
    rampKeys: [...TWO_COLOR_PAIRS],
    // Every other pair master the pair key is drawn over (the hybrid dress,
    // the artifact and land pairs, 4.6f wave 2c's snow and snow-land
    // pairs): the importer checks each one's bar under the notch against
    // the sampled one at every column.
    barSharedBy: Object.fromEntries(
      TWO_COLOR_PAIRS.map((pair) => [
        pair,
        // …and the Vehicle frame's pairs (TODO 4.5c): m15artifact's
        // pinline layer over the bronze frame.
        // …and the Nyx dress's pairs (TODO 4.7): m15's pinline layer over
        // the starfield masters, both dresses.
        // …and the mutate frame's pairs (TODO 4.7's mutate): m15's own pair
        // masters with the type bar and the box's top cut see-through — the
        // bottom bar untouched (scripts/build-mutate-frames.mjs).
        // …and the extended-art Vehicle's pairs (TODO 4.5f): the extended
        // pack's pinline layer (M15's pixels below the box) over its bronze
        // frame.
        [`m15/${pair}-h`, `m15artifact/${pair}`, `m15vehicle/${pair}`, `m15nyx/${pair}`, `m15nyx/${pair}-h`, `m15mutate/${pair}`, `m15land/${pair}`, `m15snow/${pair}`, `m15snowland/${pair}`, `extendedartvehicle/${pair}`],
      ]),
    ),
    barSample: M15_BAR_SAMPLE,
    oval: { leftPct: 45.54, topPct: 91.72, widthPct: 8.94, heightPct: 3.2 },
    cutMarginPx: 2,
    notes: [
      "the holofoil stamp's notch on the M15 family (TODO 4.9c): CC's arch — the text box's bottom pinline lifted over the stamp with its bevel — 1:1 at HD, 2 px below CC's bounds 43.6/90.34/12.8×4.58 % (654–846 × 1899–1995 px): the piece's rim foot is 11 rows, cut for CC's older M15 bar, and our accurate-pack bar is 12 (1938–1949), so at CC's bounds the foot stood 1 px proud of the bar's top and its black covered the bar's last 2 rows — a step at both feet; 2 px lower the foot's bottom edge is the bar's",
      "ONE geometry for every key: CC's U piece (its bevel, rim and black decomposed exactly), the rim tinted to OUR master's bar sampled at x 750, rows 1940–1947 (flat within 2 levels) — CC's per-key pieces predate its accurate M15 pack and their rims don't match our bars (W bluish white vs cream, R and G over-saturated, C darker); the unused CC pieces W B R G M A L C A2 A3 were fetched and inspected, never published",
      "a = the artifact silver sampled from m15artifact/c (the nearest of CC's three artifact rims is A2, 222,223,224); l = the land taupe from m15land/c; the snow frames' bars are these pixels and the devoid frames' the colourless grey, so their PROFILES entries map onto these keys",
      "the ten two-colour PAIR keys (the 4.9c follow-up, owner round 26, 2026-10-03): the same geometry with the rim tinted PER COLUMN to the pair master's own bar — the pinline layer lerped across the untilted 40→60 %W ramp (scripts/lib/pair-ramp.mjs), which the notch's 654–846 px sit inside — read off m15/<pair>.png at rows 1940–1947 for every column of the piece's bounds (each column flat within 2 levels), so the foot is the bar it stands on at every column of both feet and the arch runs through the ramp as the pinline does; one piece per pair serves m15/<pair>-h (the hybrid dress's grey L bars are its title and type bars; its text-box pinline is the pair's), m15artifact/<pair>, m15land/<pair> and the snow pairs m15snow/<pair> and m15snowland/<pair> (4.6f wave 2c: their WHITE bars are the title and type bars too; the snow pack's pinline is M15's, so the bar under the notch is m15's pair bar byte for byte at every column), whose bars are checked against the sample at every column (the land and snow pairs differ only on the bar's anti-aliased top rows above the sampled ones — row 1938, ≤ 5 levels — like the mono l key on m15land) — the importer refuses a pair whose shared masters drift",
      "the oval region — the slot's oval 45.54/91.72/8.94×3.2 % (683–817 × 1926–1993) plus 2 px — is cut to transparent in CARD coordinates (the piece's hologram, 685–815 × 1930–1993 once placed, sits inside), whatever CC's piece held there (its hologram capture: the planeswalker symbol tiled, WotC's mark), and the black around it is CC's own; our oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut with a 3 px black margin",
    ],
  },
  // TODO 4.25: the Universes Beyond TRIANGLE stamp's notch.
  m15ubholostamp: {
    pack: "'Universes Beyond' holo stamps (packUBNew.js '… Holo Stamp', groupAccurate.js)",
    shape: {
      src: "img/frames/m15/new/ub/stamp/u.png",
      nativeSize: { width: 299, height: 137 },
      size: { width: UB_NOTCH_BOX.width, height: UB_NOTCH_BOX.height },
      bounds: {
        leftPct: (UB_NOTCH_BOX.x / 1500) * 100,
        topPct: (UB_NOTCH_BOX.y / 2100) * 100,
        widthPct: (UB_NOTCH_BOX.width / 1500) * 100,
        heightPct: (UB_NOTCH_BOX.height / 2100) * 100,
      },
      arc: [0, 117, 190],
    },
    keys: [...UB_NOTCH_MONO_KEYS, ...TWO_COLOR_PAIRS],
    barOf: {
      w: "m15ub/w",
      u: "m15ub/u",
      b: "m15ub/b",
      r: "m15ub/r",
      g: "m15ub/g",
      m: "m15ub/m",
      c: "m15ub/c",
      a: "m15ubartifact/c",
      l: "m15ubland/c",
      ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, `m15ub/${pair}`])),
    },
    rampKeys: [...TWO_COLOR_PAIRS],
    barSharedBy: Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, [`m15ub/${pair}-h`, `m15ubartifact/${pair}`, `m15ubland/${pair}`]])),
    barSample: M15_BAR_SAMPLE,
    triangle: UB_STAMP_HOLE,
    cutMarginPx: 2,
    notes: [
      `the Universes Beyond triangle stamp's notch (TODO 4.25): CC's piece — the text box's bottom pinline stepped up and over the stamp with its bevel — is 299x137 on the pack's 2015-wide card (bounds 857/2015, 2534/2814), so it is resampled ONCE (Lanczos) to ${UB_NOTCH_BOX.width}x${UB_NOTCH_BOX.height} at ${UB_NOTCH_BOX.x},${UB_NOTCH_BOX.y} px of the 1500x2100 card (CC's box is 637.97,1891.04 + 222.58x102.24), the resampling's ringing snapped back onto the flat rim and black (snapResampledPiece), and drawn 1:1 from there`,
      "ONE geometry for every key, as m15holostamp: CC's U piece (its rim the exact 0,117,190, decomposed into bevel, rim and black), the rim tinted to OUR master's bar sampled at x 750, rows 1940–1947; CC's own per-key pieces carry the same flat rims (w 244,243,236, r 209,77,53, m 233,212,125, a 223,225,225, l 165,152,138 — the accurate pack's pinlines), so the tinted keys reproduce them outside the cut",
      "keys: w u b r g, m (gold), a (the artifact silver, sampled from m15ubartifact/c), l (the land taupe, from m15ubland/c) and c (the see-through spell frame's white rim, sampled from m15ub/c — TODO 4.25 follow-up, as m15holostamp's c is from m15/c); then the ten pairs, the rim tinted PER COLUMN to m15ub/<pair>.png's bar (the pinline's 40→60 %W ramp, which the notch sits inside), the same bar on the hybrid, artifact and land pair masters (checked column by column)",
      "the triangle — CC's 'Gray Holo Stamp' shape fitted (lib/cards/holo-stamp.ts UB_STAMP_HOLE) plus 2 px — is cut to transparent: every colour piece holds a capture of WotC's hologram there, which is never published; our own triangle bitmap (lib/cards/holo-stamp-art.ts) covers the cut. The pack's gray.png is the fit's reference only and is not read by the build",
    ],
  },
  // TODO 4.25: the Universes Beyond EXTENDED-ART triangle notch — the
  // m15ubholostamp recipe over the older Universes Beyond pack's own U piece,
  // which the extended pack draws (1:1 at HD: the pack is 1500 px native).
  extendedartubholostamp: {
    pack: "'Universes Beyond (Extended art)' holo stamps (packUBExtendedArt.js '… Holo Stamp': m15/ub/regular/stamp)",
    shape: {
      src: "img/frames/m15/ub/regular/stamp/u.png",
      size: { width: UB_EXTENDED_NOTCH_BOX.width, height: UB_EXTENDED_NOTCH_BOX.height },
      bounds: {
        leftPct: (UB_EXTENDED_NOTCH_BOX.x / 1500) * 100,
        topPct: (UB_EXTENDED_NOTCH_BOX.y / 2100) * 100,
        widthPct: (UB_EXTENDED_NOTCH_BOX.width / 1500) * 100,
        heightPct: (UB_EXTENDED_NOTCH_BOX.height / 2100) * 100,
      },
      arc: [0, 117, 190],
    },
    keys: [...UB_EXTENDED_NOTCH_MONO_KEYS, ...TWO_COLOR_PAIRS],
    barOf: {
      w: "extendedartub/w",
      u: "extendedartub/u",
      b: "extendedartub/b",
      r: "extendedartub/r",
      g: "extendedartub/g",
      m: "extendedartub/m",
      c: "extendedartub/c",
      l: "extendedartubland/c",
      ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, `extendedartub/${pair}`])),
    },
    rampKeys: [...TWO_COLOR_PAIRS],
    barSharedBy: Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, [`extendedartub/${pair}-h`, `extendedartubland/${pair}`]])),
    barSample: UB_EXTENDED_BAR_SAMPLE,
    triangle: UB_STAMP_HOLE,
    cutMarginPx: 2,
    notes: [
      `the Universes Beyond extended-art triangle stamp's notch (TODO 4.25): the pack's piece — the text box's bottom pinline stepped up and over the stamp with its bevel — is the OLDER Universes Beyond pack's (m15/ub/regular/stamp/<k>.png, ${UB_EXTENDED_NOTCH_BOX.width}x${UB_EXTENDED_NOTCH_BOX.height}, at the pack's bounds 0.4254/0.9005/0.1494x0.0486 = 638.1, 1891.05 px), drawn 1:1 at ${UB_EXTENDED_NOTCH_BOX.x},${UB_EXTENDED_NOTCH_BOX.y}: its foot is the extended masters' pinline rows 1939–1947 (black from 1948 on both — the prints' black from 1947–1948), where m15ubholostamp's is the accurate pack's (to 1949): that piece over these masters stood 2 px proud at both feet, in the accurate pack's rim colours (gold 233,212,125 against this pack's 246,210,98)`,
      "ONE geometry for every key, as m15ubholostamp: the pack's U piece (its rim the exact 0,117,190, decomposed into bevel, rim and black), the rim tinted to OUR master's bar sampled at x 750, rows 1939–1947 (flat on every master); the pack's own per-key pieces carry its pinlines' flat rims (w 252,254,255 …), so the tinted keys reproduce them outside the cut",
      "keys: w u b r g, m (gold), c (the spell frame's colourless master, the artifact frame — its silver, from extendedartub/c), l (the land grey, from extendedartubland/c: the land frame maps c → l); then the ten pairs, the rim tinted PER COLUMN to extendedartub/<pair>.png's bar (the pinline's 40→60 %W ramp, which the notch sits inside), the same bar on the hybrid and land pair masters (checked column by column)",
      "the triangle — UB_STAMP_HOLE (lib/cards/holo-stamp.ts) plus 2 px, as m15ubholostamp's — is cut to transparent: the piece holds a capture of WotC's hologram there (inside the hole: 0 lit pixels of it outside), which is never published; our own triangle bitmap (lib/cards/holo-stamp-art.ts) covers the cut",
    ],
  },
  // TODO 4.25: the Universes Beyond full-art basic's triangle notch — the
  // pack's one 'Gray Holo Stamp' piece for every key, 1:1, its capture
  // blacked out and the hole cut (UB_BASIC_NOTCH).
  m15fullartlandubholostamp: {
    pack: "packTextlessBasics2022UB.js 'Gray Holo Stamp' (textless/2022/ub/grayStamp.png)",
    pieces: UB_BASIC_NOTCH.pieces,
    keys: UB_BASIC_NOTCH.keys,
    shape: UB_BASIC_NOTCH.shape,
    placeAt: UB_BASIC_NOTCH.placeAt,
    compositeSize: UB_BASIC_NOTCH.compositeSize,
    triangle: UB_STAMP_HOLE,
    cutMarginPx: 2,
    blackoutPx: 2,
    stampShape: UB_BASIC_NOTCH.stampShape,
    blackoutStampGrowPx: 1,
    notes: [
      `the Universes Beyond full-art basic's triangle stamp notch (TODO 4.25): the pack's 'Gray Holo Stamp' (textless/2022/ub/grayStamp.png, 186x82) — a black trapezoid from the type bar's foot down to the border with the stamp in it, where print runs the border up round the stamp across the band of art under the bar — at its stampBounds (657/1907 px), 1:1 (the pack is 1500 px native), cut to its box ${UB_BASIC_NOTCH_BOX.width}x${UB_BASIC_NOTCH_BOX.height} at ${UB_BASIC_NOTCH_BOX.x},${UB_BASIC_NOTCH_BOX.y} px — 2 px round the piece across and down past the hole's foot and its ring; below the piece the box is clear but for that ring, over the master's black border`,
      "keys = the masters' w u b r g c m, every one the same piece: the notch is the border's black, the same under every colour",
      "the hologram: the piece's own grey triangle (a capture of the stamp's shape) is blacked out whole, grown 1 px, then the Universes Beyond hole (lib/cards/holo-stamp.ts UB_STAMP_HOLE — the prints' triangle on LTR #276 / #277, PIP #321, ACR #105, FIN #300: its top edge at 1920–1921 px, the apex 1988–1991) plus 2 px cut to transparent and the 2 px round it painted black: no pixel of the capture is published; our own triangle bitmap (lib/cards/holo-stamp-art.ts) covers the cut",
    ],
  },
  // TODO 4.11: the Lord of the Rings scroll's triangle notch — the pack's
  // own piece per key, composited like the masters (SCROLL_NOTCH).
  // TODO 4.11: the Lord of the Rings ring's triangle notch — the pack's own
  // piece per key, 1:1 (RING_NOTCH).
  lotrholostamp: {
    pack: RING_PACK,
    pieces: RING_NOTCH.pieces,
    keys: RING_NOTCH.keys,
    shape: RING_NOTCH.shape,
    placeAt: RING_NOTCH.placeAt,
    compositeSize: RING_NOTCH.compositeSize,
    triangle: UB_STAMP_HOLE,
    cutMarginPx: 2,
    blackoutPx: 2,
    stampShape: `${RING}/stamp/gray.png`,
    blackoutStampGrowPx: 1,
    notes: [
      `the ring showcase's triangle stamp notch (TODO 4.11): the pack's per-colour 'Holo Stamp' (lotr/stamp/<k>.png, 212x95) — the text box's rim stepped up round a black trapezoid over the stamp — at its stampBounds (644/1893 px), 1:1 (the pack is 1500 px native), cut to its box ${RING_NOTCH_BOX.width}x${RING_NOTCH_BOX.height} at ${RING_NOTCH_BOX.x},${RING_NOTCH_BOX.y} px — 1 px round the piece and 10 px past its foot, so the stamp hole's apex (1992.5) and its ring fit; below the piece the box is clear but for that ring, over the master's black border`,
      "the pack's OWN piece per key (w u b r g, m gold, a the artifact's blue-grey, l the land's brown — the template maps a colourless land's c → l and a colourless artifact's c → a): the rim is the text box's own edge in the frame's colour, so m15holostamp's one-geometry tint does not apply; no pairs (no pair masters)",
      "the hologram: the pack's 'Gray Holo Stamp' shape (lotr/stamp/gray.png) placed the same way, grown 1 px, painted opaque black — the pack draws its triangle 8–10 px HIGHER than the printed stamp (its top edge at 1915 px against the hole's 1924.6; LTR #302 / #313 print the Universes Beyond stamp, the hole 687–812 × 1924.6–1992.5) — then the Universes Beyond hole (lib/cards/holo-stamp.ts UB_STAMP_HOLE) plus 2 px cut to transparent and the 2 px round it painted black: no pixel of the capture is published; our own triangle bitmap (lib/cards/holo-stamp-art.ts) covers the cut",
    ],
  },
  // TODO 4.11 wave 2: the D&D Sourcebook's OVAL notch — the pack's one
  // piece, 1:1, its hologram oval cut (DND_NOTCH).
  dndsourcebookholostamp: {
    pack: DND_PACK,
    pieces: DND_NOTCH.pieces,
    keys: DND_NOTCH.keys,
    shape: DND_NOTCH.shape,
    placeAt: DND_NOTCH.placeAt,
    compositeSize: DND_NOTCH.compositeSize,
    oval: DND_NOTCH.oval,
    capture: DND_NOTCH.capture,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the sourcebook's oval stamp notch (TODO 4.11): the pack's one 'Holo Stamp' (dndSourcebook/holo.png, 186x78) — the black border arched up into the page's foot round the hologram oval — at its bounds (657/1917 px), 1:1 (the pack is 1500 px native), cut to its box ${DND_NOTCH_BOX.width}x${DND_NOTCH_BOX.height} at ${DND_NOTCH_BOX.x},${DND_NOTCH_BOX.y} px — 1 px round the piece and 8 px past its foot, so the cut's black ring fits; below the piece the box is clear but for that ring, over the master's black border`,
      "keys = the masters' w u b r g m c, every one the same piece: the pack draws one stamp, and every master is the same page",
      `the hologram: the pack paints a capture of WotC's oval in the well (${DND_CAPTURE_PX.x}–${DND_CAPTURE_PX.x + DND_CAPTURE_PX.width} × ${DND_CAPTURE_PX.y}–${DND_CAPTURE_PX.y + DND_CAPTURE_PX.height} px, measured on the piece); the prints' oval (${DND_STAMP_OVAL_PX.width} × ${DND_STAMP_OVAL_PX.height} at ${DND_STAMP_OVAL_PX.x}, ${DND_STAMP_OVAL_PX.y} — the 49 stamped AFR / CLB prints, on the well's centre) plus 2 px is cut to transparent and the 2 px round it painted opaque black, and the importer holds every lit pixel of the well inside the cut and its ring: no pixel of the capture is published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
    ],
  },
  // TODO 4.11 wave 2: the Mystical Archive's OVAL notch — PipGlyph's own
  // black arch (the pack draws none), 1:1, its hologram oval cut (MA_NOTCH).
  mysticalarchiveholostamp: {
    pack: `${MA_PACK} — the pack draws no stamp: the arch is PipGlyph's own drawing, measured on the prints`,
    pieces: MA_NOTCH.pieces,
    keys: MA_NOTCH.keys,
    shape: MA_NOTCH.shape,
    placeAt: MA_NOTCH.placeAt,
    compositeSize: MA_NOTCH.compositeSize,
    oval: MA_NOTCH.oval,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the archive's oval stamp notch (TODO 4.11): PipGlyph's own drawing (scripts/frame-inputs/mystical-archive-stamp-arch.svg, ${MA_NOTCH_BOX.width}x${MA_NOTCH_BOX.height} at ${MA_NOTCH_BOX.x},${MA_NOTCH_BOX.y} px, 1:1) — the plain black arch the run's 45 rares and mythics raise into the text box's foot round the hologram (no rim on print), its top edge measured column by column on the per-pixel median of the 45 stamped STA prints (top 1911.7 px, feet at 658 / 846); black down to row 1956, over the master's black footer (from row 1944)`,
      "keys = the masters' w u b r g m c and the ten pairs, every one the same piece (the arch is black on every colour)",
      `the hologram: the prints' oval (${MA_STAMP_OVAL_PX.width} × ${MA_STAMP_OVAL_PX.height} at ${MA_STAMP_OVAL_PX.x}, ${MA_STAMP_OVAL_PX.y}, centred on 750 / 1964 — the 45 stamped prints) plus 2 px cut to transparent and the 2 px round it painted opaque black; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
    ],
  },
  // TODO 4.11: the MUL Tarkir showcase's OVAL notch — the pack's one piece,
  // 1:1, its hologram oval cut (TARKIR_NOTCH).
  tarkirdragonholostamp: {
    pack: TARKIR_PACK,
    pieces: TARKIR_NOTCH.pieces,
    keys: TARKIR_NOTCH.keys,
    shape: TARKIR_NOTCH.shape,
    placeAt: TARKIR_NOTCH.placeAt,
    compositeSize: TARKIR_NOTCH.compositeSize,
    oval: TARKIR_NOTCH.oval,
    capture: TARKIR_NOTCH.capture,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the Tarkir showcase's oval stamp notch (TODO 4.11): the pack's one 'Holo Stamp' (tarkir/stamp.png, 225x101) — the text box's bottom rim arched over a black well round the hologram oval — at its stampBounds (638/1888 px), 1:1 (the pack is 1500 px native), cut to its box ${TARKIR_NOTCH_BOX.width}x${TARKIR_NOTCH_BOX.height} at ${TARKIR_NOTCH_BOX.x},${TARKIR_NOTCH_BOX.y} px — 1 px round the piece and 8 px past its foot, so the cut's black ring fits; below the piece the box is clear but for that ring, over the master's black border`,
      "keys = the masters' w u b r g m c, every one the same piece: the pack draws one stamp for every colour, and the masters' rim under it is the same pixels on every key (they differ only on the wings)",
      `the hologram: the pack paints a capture of WotC's oval in the well (${TARKIR_CAPTURE_PX.x}–${TARKIR_CAPTURE_PX.x + TARKIR_CAPTURE_PX.width} × ${TARKIR_CAPTURE_PX.y}–${TARKIR_CAPTURE_PX.y + TARKIR_CAPTURE_PX.height} px, measured on the piece); the prints' oval (${TARKIR_STAMP_OVAL_PX.width} × ${TARKIR_STAMP_OVAL_PX.height} at ${TARKIR_STAMP_OVAL_PX.x}, ${TARKIR_STAMP_OVAL_PX.y} — MUL #1 / #60 / #131 / #190, on the well's centre) plus 2 px is cut to transparent and the 2 px round it painted opaque black, and the importer holds every lit pixel of the well inside the cut and its ring: no pixel of the capture is published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
    ],
  },
  // TODO 5.9: the Double Feature OVAL notches — the pack's pieces placed
  // and downscaled with the card, their glow and capture dropped, the
  // prints' oval cut (DBL_NOTCH, DBL_LAND_NOTCH).
  doublefeatureholostamp: {
    pack: DBL_PACK,
    pieces: DBL_NOTCH.pieces,
    keys: DBL_NOTCH.keys,
    shape: DBL_NOTCH.shape,
    placeAt: DBL_NOTCH.placeAt,
    compositeSize: DBL_NOTCH.compositeSize,
    oval: DBL_NOTCH.oval,
    capture: DBL_NOTCH.capture,
    clearAlphaBelow: DBL_NOTCH.clearAlphaBelow,
    blackoutCapturePx: 2,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the Double Feature oval stamp notch (TODO 5.9): the pack's 'Holo Stamp' (doubleFeature/stamps/stamp.png, 264x130 — the text box's dark foot arched up round the hologram) placed at its stampBounds (873/2010, 2539/2814) on a clear 2010x2814 canvas, downscaled ONCE with the canvas (Lanczos, as the masters are) and cut to its box ${DBL_NOTCH_BOX.width}x${DBL_NOTCH_BOX.height} at ${DBL_NOTCH_BOX.x},${DBL_NOTCH_BOX.y} px of the 1500x2100 card, drawn 1:1 from there`,
      "keys = the masters' w u b r g m, a and c, every one the same piece (every master is the same dark box under the arch)",
      `the piece's soft white glow above the arch (α ≤ 45 — print draws the box dark to the arch) is cleared (α < ${DBL_NOTCH.clearAlphaBelow} once downscaled); the pack's capture of WotC's oval in the well (686–814 × 1928–1989 px once placed) is painted opaque black (grown 2 px), then the prints' oval — M15's (M15_HOLO_STAMP_OVAL: the physical hologram sits where the bordered frame sets it, 49 stamped DBL prints) — plus 2 px is cut to transparent and the 2 px round it painted black: no pixel of the capture is published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
    ],
  },
  doublefeaturelandholostamp: {
    pack: DBL_PACK,
    pieces: DBL_LAND_NOTCH.pieces,
    keys: DBL_LAND_NOTCH.keys,
    shape: DBL_LAND_NOTCH.shape,
    placeAt: DBL_LAND_NOTCH.placeAt,
    compositeSize: DBL_LAND_NOTCH.compositeSize,
    oval: DBL_LAND_NOTCH.oval,
    capture: DBL_LAND_NOTCH.capture,
    clearAlphaBelow: DBL_LAND_NOTCH.clearAlphaBelow,
    blackoutCapturePx: 2,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the Double Feature land's oval stamp notch (TODO 5.9): the pack's 'Land Holo Stamp' per colour (doubleFeature/stamps/<k>.png, 264x130 — the pinline in the colour arched up round the hologram) at its stampBounds, placed and downscaled with the card and cut to the spell notch's box (${DBL_NOTCH_BOX.width}x${DBL_NOTCH_BOX.height} at ${DBL_NOTCH_BOX.x},${DBL_NOTCH_BOX.y} px)`,
      "keys = w u b r g, m (gold: #534 Voldaren Estate), c (the grey land, whose pinline is dark: the spell piece) and the ten pairs — the two colours' pieces lerped (premultiplied) across the pinline's ramp (40→60 %W, the notch inside it) on the pack's card before the downscale, as the duals print the arch from their first colour into their second (#266 Rockfall Vale, #260 Deserted Beach)",
      "each tint's arch toned onto its pinline's print colour as the file loads (DBL_PRINT_TONES.stamp: the pixels where the piece differs from the spell piece); the glow, the capture and the cut as the spell notch's",
    ],
  },
  // TODO 4.11 wave 2: the Doctor Who TARDIS's triangle notch — the pack's
  // one piece, 1:1, its capture blacked out, the Universes Beyond hole cut
  // (TARDIS_NOTCH).
  tardisholostamp: {
    pack: TARDIS_PACK,
    pieces: TARDIS_NOTCH.pieces,
    keys: TARDIS_NOTCH.keys,
    shape: TARDIS_NOTCH.shape,
    placeAt: TARDIS_NOTCH.placeAt,
    compositeSize: TARDIS_NOTCH.compositeSize,
    triangle: UB_STAMP_HOLE,
    capture: TARDIS_NOTCH.capture,
    blackoutCapturePx: 1,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the TARDIS showcase's triangle stamp notch (TODO 4.11): the pack's one 'Gold Holo Stamp' (tardis/stamp.png, 176x80) — a black trapezoid over the box's foot round the stamp — at its stampBounds (662/1909 px), 1:1 (the pack is 1500 px native), cut to its box ${TARDIS_NOTCH_BOX.width}x${TARDIS_NOTCH_BOX.height} at ${TARDIS_NOTCH_BOX.x},${TARDIS_NOTCH_BOX.y} px — 1 px round the piece and 9 px past its foot, so the stamp hole's apex (1992.5) and its ring fit; below the piece the box is clear but for that ring, over the master's black border`,
      "keys = the masters' w u b r g m c and the ten pairs, every one the same piece (every master is the same box under the trapezoid)",
      "the hologram: the pack paints a capture of WotC's hologram in the trapezoid (its triangle 693–806 × 1922–1985 px) — every lit pixel of it is painted opaque black first (grown 1 px), then the Universes Beyond hole (lib/cards/holo-stamp.ts UB_STAMP_HOLE: the run's prints set the stamp there, 686–816 px wide at row 1925, 708–793 at 1950, the apex on 1990–1991) plus 2 px cut to transparent and the 2 px round it painted black: no pixel of the capture is published; our own triangle bitmap (lib/cards/holo-stamp-art.ts) covers the cut. The pack's 'Gray Holo Stamp' is not read",
    ],
  },
  // TODO 4.61: the Ravnica City's OVAL notch — the pack's one piece, 1:1,
  // its capture blacked out, the prints' oval cut (RAVNICA_NOTCH).
  ravnicacityholostamp: {
    pack: RAVNICA_PACK,
    pieces: RAVNICA_NOTCH.pieces,
    keys: RAVNICA_NOTCH.keys,
    shape: RAVNICA_NOTCH.shape,
    placeAt: RAVNICA_NOTCH.placeAt,
    compositeSize: RAVNICA_NOTCH.compositeSize,
    oval: RAVNICA_NOTCH.oval,
    capture: RAVNICA_NOTCH.capture,
    blackoutCapturePx: 2,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the Ravnica City showcase's oval stamp notch (TODO 4.61): the pack's one 'Holo Stamp' (ravnica/stamp.png, 187x96) — the box's foot arched up round a black well, its top on 1893 px — at its bounds (656/1886 px), 1:1 (the pack is 1500 px native), cut to its box ${RAVNICA_NOTCH_BOX.width}x${RAVNICA_NOTCH_BOX.height} at ${RAVNICA_NOTCH_BOX.x},${RAVNICA_NOTCH_BOX.y} px — 1 px round the piece and 13 px past its foot, so the prints' oval and its ring fit; below the piece the box is clear but for that ring, over the master's black border`,
      "keys = the masters' w u b r g m c and the ten pairs, every one the same piece (every master is the same box foot under the arch)",
      `the hologram: the pack paints a capture of WotC's oval in the well (${RAVNICA_CAPTURE_PX.x}–${RAVNICA_CAPTURE_PX.x + RAVNICA_CAPTURE_PX.width - 1} × ${RAVNICA_CAPTURE_PX.y}–${RAVNICA_CAPTURE_PX.y + RAVNICA_CAPTURE_PX.height - 1} px), 6–11 px above where print sets it — every lit pixel of it is painted opaque black first (grown 2 px; print's well is black round the hologram), then the prints' oval (${RAVNICA_STAMP_OVAL_PX.width} × ${RAVNICA_STAMP_OVAL_PX.height} at ${RAVNICA_STAMP_OVAL_PX.x}, ${RAVNICA_STAMP_OVAL_PX.y} — the seven MKM prints, all within 1 px) plus 2 px is cut to transparent and the 2 px round it painted black: no pixel of the capture is published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
    ],
  },
  // TODO 4.11 wave 2: the dossier's OVAL notch — the pack's one piece,
  // placed and downscaled with the card, its capture blacked out, the
  // prints' oval cut (DOSSIER_NOTCH).
  dossierholostamp: {
    pack: DOSSIER_PACK,
    pieces: DOSSIER_NOTCH.pieces,
    keys: DOSSIER_NOTCH.keys,
    shape: DOSSIER_NOTCH.shape,
    placeAt: DOSSIER_NOTCH.placeAt,
    compositeSize: DOSSIER_NOTCH.compositeSize,
    oval: DOSSIER_NOTCH.oval,
    capture: DOSSIER_NOTCH.capture,
    clearAboveY: DOSSIER_NOTCH.clearAboveY,
    blackoutCapturePx: 2,
    cutMarginPx: 2,
    blackoutPx: 2,
    notes: [
      `the dossier's oval stamp notch (TODO 4.11): the pack's one 'Holo Stamp' (dossier/stamp.png, 295x134) — the black border arched up into the page's foot round the hologram — placed at its bounds (857/2010, 2540/2814) on a clear 2010x2814 canvas, downscaled ONCE with the canvas (Lanczos, as the masters are) and cut to its box ${DOSSIER_NOTCH_BOX.width}x${DOSSIER_NOTCH_BOX.height} at ${DOSSIER_NOTCH_BOX.x},${DOSSIER_NOTCH_BOX.y} px of the 1500x2100 card, drawn 1:1 from there; the arch is print's (its top 1908 px against print's 1909, its feet 1942–1945 against 1943–1946)`,
      "keys = the masters' w u b r g m c and the ten pairs, every one the same piece (the masters and the pair masters are the same page under the arch)",
      `the hologram: the pack paints a capture of WotC's oval in the well (${DOSSIER_CAPTURE_PX.x}–${DOSSIER_CAPTURE_PX.x + DOSSIER_CAPTURE_PX.width} × ${DOSSIER_CAPTURE_PX.y}–${DOSSIER_CAPTURE_PX.y + DOSSIER_CAPTURE_PX.height} px once placed and downscaled), 5–7 px below where print sets it — every lit pixel of it is painted opaque black first (grown 2 px; print's well is black round the hologram), then the prints' oval (${DOSSIER_STAMP_OVAL_PX.width} × ${DOSSIER_STAMP_OVAL_PX.height} at ${DOSSIER_STAMP_OVAL_PX.x}, ${DOSSIER_STAMP_OVAL_PX.y} — 29 stamped MKM prints, all within 1 px) plus 2 px is cut to transparent and the 2 px round it painted black: no pixel of the capture is published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
    ],
  },
  // TODO 4.11 wave 2: the Enchanting Tales OVAL notch — the pack's piece per
  // colour, resampled once to its HD box, its hologram oval cut
  // (ETALES_NOTCH).
  enchantingtalesholostamp: {
    pack: ETALES_PACK,
    pieces: ETALES_NOTCH.pieces,
    keys: ETALES_NOTCH.keys,
    shape: ETALES_NOTCH.shape,
    nativeSize: ETALES_NOTCH.nativeSize,
    placeAt: ETALES_NOTCH.placeAt,
    compositeSize: ETALES_NOTCH.compositeSize,
    oval: ETALES_NOTCH.oval,
    capture: ETALES_NOTCH.capture,
    cutMarginPx: 2,
    blackoutPx: 0,
    wellTone: ETALES_WELL_TONE,
    notes: [
      `the Enchanting Tales oval stamp notch (TODO 4.11 wave 2): the pack's 'Holo Stamp' per colour (enchantingTales/stamp/<k>.png, 306x176) — the text box's bottom rim arched up over a well in the footer's own tone round the hologram oval — drawn at its stampBounds (890/2548, 229x132 of 2010x2814 = 664.2/1901.5, 170.9x98.5 px at HD): resampled ONCE (Lanczos) to ${ETALES_NOTCH.placeAt.width}x${ETALES_NOTCH.placeAt.height} and placed on print at ${ETALES_NOTCH.placeAt.x},${ETALES_NOTCH.placeAt.y} px — 3 px up with the master's lower block (ETALES_LOWER_RECUT) and 2 px right (the 45 stamped prints' arch centred on 751.5 px) — cut to its box ${ETALES_NOTCH_BOX.width}x${ETALES_NOTCH_BOX.height} at ${ETALES_NOTCH_BOX.x},${ETALES_NOTCH_BOX.y} px (1 px round the piece)`,
      "keys = the masters' w u b r g m and c (the white piece, as the c master is the white frame)",
      `the hologram: the pack paints a capture of WotC's oval in the well; the prints' oval (${ETALES_STAMP_OVAL_PX.width} × ${ETALES_STAMP_OVAL_PX.height} at ${ETALES_STAMP_OVAL_PX.x}, ${ETALES_STAMP_OVAL_PX.y} — the 45 stamped WOT prints) plus 2 px is cut to transparent and the importer holds every lit pixel of the oval's box inside the cut: no pixel of the capture is published; the well round the cut keeps the footer's own tone (no black ring, blackoutPx 0: print draws none); our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
      "the well flattened into the master's footer tone (ETALES_WELL_TONE: every pixel within 12 levels of the same key's footer, read at 750, 2060 on the master, takes it, alpha kept; from the piece's row 51 — card row 1948, the master's flat footer — every pixel of the piece outside the cut is the footer tone, opaque; what the piece leaves clear stays clear): the pack draws the well's outer ellipse 4–8 levels darker than the footer with a light low-α fringe, a faint line print does not have",
    ],
  },
  // TODO 4.11 wave 2: the Breaking News OVAL notch — the pack's one piece,
  // placed and downscaled with the card, its capture painted the strip's
  // charcoal, the prints' oval cut (BREAKING_NEWS_NOTCH).
  breakingnewsholostamp: {
    pack: BREAKING_NEWS_PACK,
    pieces: BREAKING_NEWS_NOTCH.pieces,
    keys: BREAKING_NEWS_NOTCH.keys,
    shape: BREAKING_NEWS_NOTCH.shape,
    placeAt: BREAKING_NEWS_NOTCH.placeAt,
    compositeSize: BREAKING_NEWS_NOTCH.compositeSize,
    oval: BREAKING_NEWS_NOTCH.oval,
    capture: BREAKING_NEWS_NOTCH.capture,
    clearOutside: BREAKING_NEWS_NOTCH.clearOutside,
    blackoutCapturePx: 2,
    cutMarginPx: 2,
    blackoutPx: 2,
    fillRgb: BREAKING_NEWS_STRIP_RGB,
    notes: [
      `the Breaking News oval stamp notch (TODO 4.11): the pack's one 'Holo Stamp' (breakingNews/stamp.png, 447x116) — the charcoal strip raised in a tab into the page's foot round the hologram — placed at its bounds (781/2010, 2555/2814) on a clear 2010x2814 canvas, downscaled ONCE with the canvas (Lanczos, as the masters are) and cut to its box ${BREAKING_NEWS_NOTCH_BOX.width}x${BREAKING_NEWS_NOTCH_BOX.height} at ${BREAKING_NEWS_NOTCH_BOX.x},${BREAKING_NEWS_NOTCH_BOX.y} px of the 1500x2100 card, drawn 1:1 from there; the tab is print's (its top 1908 px at the centre against print's 1912, the scans' own 0.22 % aspect)`,
      "keys = the masters' w u b r g m, a, l and the ten pairs, every one the same piece (every master is the same strip under the tab)",
      `the hologram: the pack paints a capture of WotC's oval in the tab (${BREAKING_NEWS_CAPTURE_PX.x}–${BREAKING_NEWS_CAPTURE_PX.x + BREAKING_NEWS_CAPTURE_PX.width} × ${BREAKING_NEWS_CAPTURE_PX.y}–${BREAKING_NEWS_CAPTURE_PX.y + BREAKING_NEWS_CAPTURE_PX.height} px once placed and downscaled), 7 px below where print sets its top — every lit pixel of it is painted the strip's opaque charcoal (${BREAKING_NEWS_STRIP_RGB.join(",")}) first (grown 2 px; print's tab is charcoal round the hologram), then the prints' oval (${BREAKING_NEWS_STAMP_OVAL_PX.width} × ${BREAKING_NEWS_STAMP_OVAL_PX.height} at ${BREAKING_NEWS_STAMP_OVAL_PX.x}, ${BREAKING_NEWS_STAMP_OVAL_PX.y} — all 45 stamped OTP prints within 1 px) plus 2 px is cut to transparent and the 2 px round it painted charcoal: no pixel of the capture is published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut`,
    ],
  },
  lotrscrollholostamp: {
    pack: SCROLL_PACK,
    pieces: SCROLL_NOTCH.pieces,
    keys: SCROLL_NOTCH.keys,
    shape: SCROLL_NOTCH.shape,
    placeAt: SCROLL_NOTCH.placeAt,
    compositeSize: SCROLL_NOTCH.compositeSize,
    triangle: UB_STAMP_HOLE,
    cutMarginPx: 2,
    blackoutPx: 2,
    stampShape: `${SCROLL}/stamps/gray.png`,
    notes: [
      `the scroll showcase's triangle stamp notch (TODO 4.11): the pack's per-colour 'Holo Stamp' (scroll/stamps/<k>.png, 349x181) — the text box's parchment edge stepped up and round a black trapezoid over the stamp — placed at its stampBounds (834/2010, 2518/2814) on a clear 2010x2814 canvas, downscaled ONCE with the canvas (Lanczos, as the masters are) and cut to its box ${SCROLL_NOTCH_BOX.width}x${SCROLL_NOTCH_BOX.height} at ${SCROLL_NOTCH_BOX.x},${SCROLL_NOTCH_BOX.y} px of the 1500x2100 card, drawn 1:1 from there`,
      "the pack's OWN piece per key (w u b r g, m gold, a the artifact's light blue, l the land's brown — the template maps a colourless land's c → l and a colourless artifact's c → a): the scroll's rim is textured parchment in the frame's colour, not one flat bar, so m15holostamp's one-geometry tint does not apply; no pairs (no pair masters)",
      "the triangle — the Universes Beyond stamp's (lib/cards/holo-stamp.ts UB_STAMP_HOLE: the scroll prints wear the same physical stamp, LTR #457 / #470 / #700, LTC #412: 705–797 px wide at row 1950, apex 1992–1993, against the hole's 708–793 / 1992.5) plus 2 px — is cut to transparent, and the 2 px round the cut painted the trapezoid's opaque black: every colour piece holds a capture of the hologram there, drawn ~2 px larger and higher than the stamp (the pack's 'Gray Stamp' gray.png, 680–822 × 1914–1997 px once placed and downscaled, against the hole's 680.4–818.8 × 1917.9–1999.2), which is never published; our own triangle bitmap (lib/cards/holo-stamp-art.ts) covers the cut with its 3 px black margin. gray.png is read only by the check: placed and downscaled like a piece, it reaches α ≤ 8 outside the cut and its ring",
    ],
  },
  m15pwholostamp: {
    pack: "Planeswalker 'Holo Stamps' (packPlaneswalkerHoloStamps.js)",
    shape: {
      src: "img/frames/planeswalker/holo/u.png",
      size: { width: 182, height: 107 },
      bounds: { leftPct: 43.94, topPct: 90.15, widthPct: 12.14, heightPct: 5.1 },
      arc: [0, 117, 190],
    },
    keys: ["w", "u", "b", "r", "g", "m", "c", ...TWO_COLOR_PAIRS],
    barOf: {
      w: "m15pw/w",
      u: "m15pw/u",
      b: "m15pw/b",
      r: "m15pw/r",
      g: "m15pw/g",
      m: "m15pw/m",
      c: "m15pw/c",
      // The walker pairs (the prerequisite of TODO 5.13g): a pair's rim is
      // read off m15pw's gold-split pair master, per column.
      ...Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, `m15pw/${pair}`])),
    },
    rampKeys: [...TWO_COLOR_PAIRS],
    // The bar's ramp provenance names (the walker's rim splits on its own
    // ramp, not the M15 pinline's).
    barRamp: { name: "walker rim", ramp: [...PAIR_RAMPS.walkerRim] },
    // The hybrid dress's bottom rim is the same lerp of the two colour
    // masters (the split dress lays it through Pinline over the gold, the
    // hybrid lerps the masters whole): checked at every column.
    barSharedBy: Object.fromEntries(TWO_COLOR_PAIRS.map((pair) => [pair, [`m15pw/${pair}-h`]])),
    barSample: M15PW_BAR_SAMPLE,
    oval: { leftPct: 45.54, topPct: 91.72 - (7 / 2100) * 100, widthPct: 8.94, heightPct: 3.2 },
    cutMarginPx: 2,
    notes: [
      "the planeswalker's notch (TODO 4.9c): CC's walker arch — a flat rim under a black line, no bevel, as the walker's box prints — at CC's bounds 43.94/90.15/12.14×5.1 % (659–841 × 1893–2000 px, 1:1 at HD)",
      "the same recipe as m15holostamp over the walker masters' bars (x 750, rows 1928–1935): CC's own walker rims match them exactly, so w u b r g m reproduce CC's pieces outside the cut; c — the colourless walker's grey (181,181,181), which CC has no piece for — is sampled like the rest",
      "the oval sits 7 px higher than M15's (45.54/91.39/8.94×3.2 %: 683–817 × 1919–1986), where CC's walker piece holds its hologram; cut to transparent plus 2 px like M15's",
      "the ten two-colour PAIR keys (the walker pairs, the prerequisite of TODO 5.13g, 2026-12-09): the same geometry with the rim tinted PER COLUMN to the pair master's own bottom rim — the two colour masters lerped across the untilted 44.5→56.25 %W ramp (PAIR_RAMPS.walkerRim), which the notch's 659–841 px straddle — read off m15pw/<pair>.png at rows 1932–1935 for every column of the piece's bounds, so the arch runs through the split as the rim does (Teferi, Hero of Dominaria DOM #207 and Ral, Storm Conduit WAR #211 print it so); one piece per pair serves m15pw/<pair>-h too (its bottom rim is the same lerp), checked against the sample at every column",
    ],
  },
  // The tall planeswalker's notch (TODO 4.7's tall walker): m15pwholostamp's
  // recipe over the tall masters' bars. The 'Tall' pack's bar under the
  // notch is the 'Regular' pack's on w u b r g m (the same bytes come out),
  // and a cooler silver on its colourless (artifact) frame.
  m15pwtallholostamp: {
    pack: "Planeswalker 'Holo Stamps' (packPlaneswalkerHoloStamps.js)",
    shape: {
      src: "img/frames/planeswalker/holo/u.png",
      size: { width: 182, height: 107 },
      bounds: { leftPct: 43.94, topPct: 90.15, widthPct: 12.14, heightPct: 5.1 },
      arc: [0, 117, 190],
    },
    keys: ["w", "u", "b", "r", "g", "m", "c"],
    barOf: { w: "m15pwtall/w", u: "m15pwtall/u", b: "m15pwtall/b", r: "m15pwtall/r", g: "m15pwtall/g", m: "m15pwtall/m", c: "m15pwtall/c" },
    barSample: M15PW_BAR_SAMPLE,
    oval: { leftPct: 45.54, topPct: 91.72 - (7 / 2100) * 100, widthPct: 8.94, heightPct: 3.2 },
    cutMarginPx: 2,
    notes: [
      "the tall planeswalker's notch (TODO 4.7's tall walker): m15pwholostamp's arch, bounds, oval and cut over the tall masters' bars (x 750, rows 1932–1935)",
      "the 'Tall' pack's bottom bar is the 'Regular' pack's on w u b r g m, so those pieces are m15pwholostamp's; its colourless (artifact) frame's bar is a cooler silver (181/187/199 against 182/182/182), sampled like the rest",
      "the oval (45.54/91.39/8.94×3.2 %, 7 px higher than M15's) cut to transparent plus 2 px like m15pwholostamp's: CC's piece holds a capture of WotC's hologram there, which is never published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut",
    ],
  },
  // The extended-art planeswalker's notch (TODO 4.5b b2): m15pwholostamp's
  // recipe over the extended masters' bars — PUMA #U2 and #U10 print the
  // walker's oval in its notch.
  extendedartpwholostamp: {
    pack: "Planeswalker 'Holo Stamps' (packPlaneswalkerHoloStamps.js)",
    shape: {
      src: "img/frames/planeswalker/holo/u.png",
      size: { width: 182, height: 107 },
      bounds: { leftPct: 43.94, topPct: 90.15, widthPct: 12.14, heightPct: 5.1 },
      arc: [0, 117, 190],
    },
    keys: ["w", "u", "b", "r", "g", "m", "c"],
    barOf: { w: "extendedartpw/w", u: "extendedartpw/u", b: "extendedartpw/b", r: "extendedartpw/r", g: "extendedartpw/g", m: "extendedartpw/m", c: "extendedartpw/c" },
    barSample: M15PW_BAR_SAMPLE,
    oval: { leftPct: 45.54, topPct: 91.72 - (7 / 2100) * 100, widthPct: 8.94, heightPct: 3.2 },
    cutMarginPx: 2,
    notes: [
      "the extended-art planeswalker's notch (TODO 4.5b b2): m15pwholostamp's arch, bounds, oval and cut over the extended masters' bars (x 750, rows 1932–1935) — PUMA #U2 and #U10 print the oval stamp in the walker's notch",
      "the oval (45.54/91.39/8.94×3.2 %, 7 px higher than M15's) cut to transparent plus 2 px like m15pwholostamp's: CC's piece holds a capture of WotC's hologram there, which is never published; our own oval bitmap (lib/cards/holo-stamp-art.ts) covers the cut",
    ],
  },
};

/** The flat bar colour of a master (8-bit RGBA, W × H) at the sample: the
 *  mean of the rows, every pixel within the tolerance of it, or a throw. */
export function sampleBar(master, width, sample) {
  const [r0, r1] = sample.rows;
  const px = [];
  for (let y = r0; y <= r1; y += 1) {
    const o = (y * width + sample.x) * 4;
    if (master[o + 3] !== 255) throw new Error(`bar sample at (${sample.x}, ${y}) is not opaque (α ${master[o + 3]})`);
    px.push([master[o], master[o + 1], master[o + 2]]);
  }
  const mean = [0, 1, 2].map((c) => Math.round(px.reduce((s, p) => s + p[c], 0) / px.length));
  for (const p of px) {
    for (let c = 0; c < 3; c += 1) {
      if (Math.abs(p[c] - mean[c]) > sample.tolerance) throw new Error(`bar sample at x ${sample.x} rows ${r0}–${r1} is not flat: ${p} vs ${mean}`);
    }
  }
  return mean;
}

/**
 * A master's bar at EVERY column of a notch shape's bounds (a per-column
 * tint, `rampKeys`): `sample`'s rows read at each card x from the shape's
 * left edge across its width, each column flat within the tolerance (the
 * untilted ramp lerps two flat bars, so every column is flat) — one
 * `[r, g, b]` per piece column, or a throw. The mono keys read one column
 * (sampleBar); this is the pair's bar as it is, never two constants lerped.
 */
export function sampleBarColumns(master, width, sample, shape) {
  const origin = rectPx(shape.bounds, OUT_W, OUT_H);
  const out = [];
  for (let i = 0; i < shape.size.width; i += 1) out.push(sampleBar(master, width, { ...sample, x: origin.x + i }));
  return out;
}

/** True when `tint` is a per-column tint (one `[r, g, b]` per piece
 *  column) rather than one flat colour. */
export function isColumnTint(tint) {
  return Array.isArray(tint[0]);
}

/** The tint at a piece column: the column's own for a per-column tint,
 *  the one flat colour otherwise. */
export function tintAt(tint, x) {
  return isColumnTint(tint) ? tint[x] : tint;
}

/**
 * The gap between two bars at every column, for the shared-bar check: the
 * largest channel difference and the first column it is found at. Both
 * are per-column tints of the same length.
 */
export function columnTintGap(a, b) {
  let max = 0;
  let at = null;
  for (let x = 0; x < a.length; x += 1) {
    for (let c = 0; c < 3; c += 1) {
      const d = Math.abs(a[x][c] - b[x][c]);
      if (d > max) {
        max = d;
        at = x;
      }
    }
  }
  return { max, at };
}

/**
 * One notch key from the shape piece (8-bit RGBA at its native size): each
 * pixel decomposed into the bevel's white, the rim (`arc`) and black —
 * w = r / 255 (only the white has red), a = (b − 255 w) / arc.b, k = the
 * rest — and recomposed with `tint` for the rim (one flat colour, or the
 * pixel's own column of a per-column tint), the alpha untouched; then every
 * pixel whose centre lies inside the cut ellipse made transparent. The
 * ellipse is the slot's oval grown by the margin, in the piece's own pixels
 * (CC's bounds rounded to whole card px: the piece is 1:1 at HD).
 */
export function buildNotch(shape, piece, tint, oval, cutMarginPx) {
  const { width, height } = shape.size;
  const out = Buffer.alloc(width * height * 4);
  const [, , arcB] = shape.arc;
  const perColumn = isColumnTint(tint);
  if (perColumn && tint.length !== width) throw new Error(`buildNotch: a per-column tint needs ${width} columns, got ${tint.length}`);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    const a = piece[o + 3];
    if (a === 0) continue;
    const t = perColumn ? tint[i % width] : tint;
    const w = Math.min(1, piece[o] / 255);
    const arc = Math.max(0, Math.min(1 - w, (piece[o + 2] - 255 * w) / arcB));
    for (let c = 0; c < 3; c += 1) out[o + c] = Math.round(Math.min(255, 255 * w + t[c] * arc));
    out[o + 3] = a;
  }
  cutOval(out, shape, oval, cutMarginPx);
  return out;
}

/**
 * Whether a piece pixel's centre lies inside a notch's cut grown by `grow`
 * px — the slot's oval (a card-percent rect: an ellipse) or a round
 * triangle in card px (`{ points, radius }`: the Universes Beyond stamp,
 * TODO 4.25), each grown by the margin first.
 */
export function cutInside(shape, cut, marginPx) {
  const origin = rectPx(shape.bounds, OUT_W, OUT_H);
  if (cut.points) {
    return (x, y, grow = 0) => roundTriangleDistance(cut, x + 0.5 + origin.x, y + 0.5 + origin.y) <= marginPx + grow;
  }
  const e = cutEllipse(shape, cut, marginPx);
  return (x, y, grow = 0) => {
    const dx = (x + 0.5 - e.cx) / (e.rx + grow);
    const dy = (y + 0.5 - e.cy) / (e.ry + grow);
    return dx * dx + dy * dy <= 1;
  };
}

/** The cut a notch folder declares: its triangle, else its oval. */
export const notchCutOf = (def) => def.triangle ?? def.oval;

/**
 * A shape piece that is NOT 1:1 at HD (`shape.nativeSize`: the Universes
 * Beyond stamp is 299 × 137 on a 2015-wide card) brought to `shape.size`:
 * the caller resamples it (Lanczos), and this takes the resampling's
 * ringing back out of the flat regions — an opaque pixel within `slack`
 * levels of the rim colour becomes the rim colour, one within `slack` of
 * black becomes black — so the rim decomposes exactly as a native piece's
 * does. In place.
 */
export function snapResampledPiece(shape, piece, slack = 10) {
  const [ar, ag, ab] = shape.arc;
  for (let o = 0; o < piece.length; o += 4) {
    if (piece[o + 3] < 250) continue;
    if (Math.abs(piece[o] - ar) <= slack && Math.abs(piece[o + 1] - ag) <= slack && Math.abs(piece[o + 2] - ab) <= slack) {
      piece[o] = ar;
      piece[o + 1] = ag;
      piece[o + 2] = ab;
      piece[o + 3] = 255;
    } else if (piece[o] <= slack && piece[o + 1] <= slack && piece[o + 2] <= slack) {
      piece[o] = 0;
      piece[o + 1] = 0;
      piece[o + 2] = 0;
      piece[o + 3] = 255;
    }
  }
  return piece;
}

/** The cut ellipse of a shape's slot oval, in the piece's pixels. */
export function cutEllipse(shape, oval, marginPx) {
  const origin = rectPx(shape.bounds, OUT_W, OUT_H);
  const cx = ((oval.leftPct + oval.widthPct / 2) / 100) * OUT_W - origin.x;
  const cy = ((oval.topPct + oval.heightPct / 2) / 100) * OUT_H - origin.y;
  return { cx, cy, rx: ((oval.widthPct / 100) * OUT_W) / 2 + marginPx, ry: ((oval.heightPct / 100) * OUT_H) / 2 + marginPx };
}

/** Make every pixel whose centre lies inside the cut (the ellipse, or the
 *  round triangle — cutInside) transparent. */
export function cutOval(buf, shape, oval, marginPx) {
  const { width, height } = shape.size;
  const inside = cutInside(shape, oval, marginPx);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (inside(x, y)) buf.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4);
    }
  }
}

/**
 * What the importer (and the unit test, on the published objects) checks
 * on a built notch (8-bit RGBA at the shape's size, pure):
 *   • `cutClear` — every pixel inside the cut ellipse is fully transparent;
 *   • `ringBlack` — the pixels in the 4 px band outside the cut are CC's
 *     black (r + g + b ≤ 60 at any alpha: the piece's bottom row is a
 *     half-transparent black) or transparent: nothing of the hologram
 *     survives at the cut's edge;
 *   • `foot` — the rim's foot (the piece's row at the bar's height, at
 *     every column of both feet where CC's piece is solid rim: NOTCH_FOOT's
 *     runs, or one point `{ x, y }`) is the tint of that column, so the
 *     arch joins the master's bar without a seam — on a pair, the bar's
 *     own ramp colour on each side;
 *   • `alphaKept` — outside the cut, the alpha is the shape piece's.
 */
export function notchFindings(buf, shape, piece, tint, oval, cutMarginPx, foot) {
  const { width, height } = shape.size;
  const inside = cutInside(shape, oval, cutMarginPx);
  let cutClear = true;
  let ringBlack = true;
  let alphaKept = true;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      if (inside(x, y, 0)) {
        if (buf[o + 3] !== 0 || buf[o] || buf[o + 1] || buf[o + 2]) cutClear = false;
        continue;
      }
      if (piece && buf[o + 3] !== piece[o + 3]) alphaKept = false;
      if (inside(x, y, 4) && buf[o + 3] !== 0 && buf[o] + buf[o + 1] + buf[o + 2] > 60) ringBlack = false;
    }
  }
  let footOk = true;
  let footPx = null;
  let footFailure = null;
  for (const x of footColumns(foot)) {
    const fo = (foot.y * width + x) * 4;
    const have = [buf[fo], buf[fo + 1], buf[fo + 2], buf[fo + 3]];
    const want = tintAt(tint, x);
    footPx ??= have;
    if (have[3] === 255 && [0, 1, 2].every((c) => Math.abs(have[c] - want[c]) <= 1)) continue;
    footOk = false;
    footFailure = `the rim's foot at (${x}, ${foot.y}) is ${have}, the tint there is ${want}`;
    break;
  }
  const failures = [];
  if (!cutClear) failures.push("a pixel inside the cut ellipse is not transparent");
  if (!ringBlack) failures.push("a pixel in the 4 px band outside the cut is neither CC's black nor transparent");
  if (footFailure) failures.push(footFailure);
  if (piece && !alphaKept) failures.push("the alpha outside the cut differs from the shape piece's");
  return { cutClear, ringBlack, footOk, footPx, alphaKept, failures };
}

/** The piece columns a foot reads: the runs' every column, or the one x. */
export function footColumns(foot) {
  if (foot.runs) return foot.runs.flatMap(([x0, x1]) => Array.from({ length: x1 - x0 + 1 }, (_, i) => x0 + i));
  return [foot.x];
}

/**
 * Whether CC's piece is solid rim (exactly `arc`, opaque) at every column
 * a foot reads — the importer refuses a foot the source piece doesn't
 * hold, so the published-object test (which has no piece) reads real rim.
 */
export function footRunsSolid(shape, piece, foot) {
  const { width } = shape.size;
  const [ar, ag, ab] = shape.arc;
  const off = [];
  for (const x of footColumns(foot)) {
    const o = (foot.y * width + x) * 4;
    if (piece[o] !== ar || piece[o + 1] !== ag || piece[o + 2] !== ab || piece[o + 3] !== 255) off.push(x);
  }
  return off;
}

/** Where a notch's rim foot is read (piece px): the row at the bar's
 *  height, and the columns of BOTH feet that are solid rim in CC's piece
 *  there (measured on the U pieces, 2026-10-03; footRunsSolid holds it) —
 *  654 + 4…12 and 654 + 180…188 at HD on M15, each foot inside the pair
 *  ramp on its own side. */
export const NOTCH_FOOT = Object.freeze({
  m15holostamp: Object.freeze({ y: 44, runs: Object.freeze([Object.freeze([4, 12]), Object.freeze([180, 188])]) }),
  // The Universes Beyond notch (TODO 4.25): both feet of the resampled
  // piece, 638 + 2…10 and 638 + 212…220 at HD.
  m15ubholostamp: Object.freeze({ y: UB_NOTCH_FOOT_Y, runs: Object.freeze([Object.freeze([2, 10]), Object.freeze([212, 220])]) }),
  // The Universes Beyond extended-art notch (TODO 4.25): both feet of the
  // pack's 1:1 piece at row 1944, 638 + 20…42 and 638 + 183…204 at HD.
  extendedartubholostamp: Object.freeze({ y: 1944 - UB_EXTENDED_NOTCH_BOX.y, runs: Object.freeze([Object.freeze([20, 42]), Object.freeze([183, 204])]) }),
  m15pwholostamp: Object.freeze({ y: 36, runs: Object.freeze([Object.freeze([2, 12]), Object.freeze([170, 181])]) }),
  m15pwtallholostamp: Object.freeze({ y: 36, runs: Object.freeze([Object.freeze([2, 12]), Object.freeze([170, 181])]) }),
  extendedartpwholostamp: Object.freeze({ y: 36, runs: Object.freeze([Object.freeze([2, 12]), Object.freeze([170, 181])]) }),
});

/** Every Card Conjurer file a notch folder reads. */
export function notchSourceFiles(def) {
  // A notch made of the pack's own piece per key (TODO 4.11: the scroll).
  if (def.pieces) {
    // (A pair's piece, TODO 5.9: its two pieces lerped — notchPieceFiles.)
    const pieces = [...new Set(Object.values(def.pieces).flatMap(notchPieceFiles))];
    // …and a toned piece's mask (the LOTR ring's Rules mask, TODO 4.11).
    const masks = pieces.flatMap((src) => [...Object.values(sourceTonesOf(src)?.masks ?? {}), ...[...Object.values(sourceTonesOf(src)?.diff ?? {}), ...Object.values(sourceTonesOf(src)?.box ?? {})].map((d) => d.file).filter(Boolean)]);
    return [...new Set([...pieces, ...masks, ...(def.stampShape ? [def.stampShape] : [])])].sort();
  }
  return [def.shape.src];
}

/** A per-column tint in three words: its colour at the piece's first,
 *  centre and last column, with their card x. */
export function describeColumnTint(def, tint) {
  const origin = rectPx(def.shape.bounds, OUT_W, OUT_H);
  const w = def.shape.size.width;
  const at = (i) => `${tint[i].join(",")} at x ${origin.x + i}`;
  return `${at(0)} → ${at(Math.floor(w / 2))} → ${at(w - 1)}`;
}

/** How provenance prints one notch key's recipe: a flat tint names its
 *  colour and sample column; a per-column tint (a pair) names the bar's
 *  ramp across the piece and the masters that share it. */
/** The pack files one notch piece is made of: a file, or (TODO 5.9: a Double
 *  Feature dual's) the two pieces lerped `{ src, right, ramp }`. */
export function notchPieceFiles(piece) {
  return typeof piece === "string" ? [piece] : [piece.src, piece.right];
}
/** How provenance names one notch piece. */
export function describeNotchPiece(piece) {
  return typeof piece === "string" ? piece : `${piece.src} ⟷ ${piece.right} lerped (premultiplied) across ${rampName(piece.ramp)}`;
}

export function describeNotch(def, key, tint) {
  const origin = rectPx(def.shape.bounds, OUT_W, OUT_H);
  const rows = `rows ${def.barSample.rows[0]}–${def.barSample.rows[1]}`;
  const rim = isColumnTint(tint)
    ? `rim tinted per column to ${def.barOf[key]}.png's bar across x ${origin.x}–${origin.x + def.shape.size.width - 1} (${rows}; ${describeColumnTint(def, tint)} — the ${def.barRamp?.name ?? "pinline"}'s ${rampName(def.barRamp?.ramp ?? PAIR_RAMPS.pinline)}), the same bar on ${(def.barSharedBy?.[key] ?? []).map((rel) => `${rel}.png`).join(", ")}`
    : `rim tinted to ${def.barOf[key]}.png's bar (${tint.join(",")}) sampled at x ${def.barSample.x}, ${rows}`;
  return [
    `${def.shape.src} (the arch's geometry: bevel, rim and black) at ${def.shape.bounds.leftPct}/${def.shape.bounds.topPct}/${def.shape.bounds.widthPct}×${def.shape.bounds.heightPct} %`,
    rim,
    def.triangle
      ? `the triangle ${def.triangle.points.map((p) => p.join(",")).join(" / ")} px, corner radius ${def.triangle.radius}, plus ${def.cutMarginPx} px cut to transparent`
      : `the oval ${def.oval.leftPct}/${def.oval.topPct.toFixed(2)}/${def.oval.widthPct}×${def.oval.heightPct} % plus ${def.cutMarginPx} px cut to transparent`,
  ];
}
