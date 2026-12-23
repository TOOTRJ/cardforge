import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.6.0 — bake/preview KEY parity. The preview builds every frame, plate
// and overlay URL from the key as given (frameImageUrl, resolveColorAsset,
// frameOverlayImageUrl); the bake's loader used to map any key outside
// FRAME_MASTER_KEYS to "c" for masters AND plates. A pair master ("wu") would
// then bake as the Eldrazi colourless frame while the preview showed the
// pair, and a crown keyed "l" as the "c" band. For every profile × every key
// it can produce — its colour keys, its type-dressed masters, its pair
// masters, its plates and its overlays — the bake reads the file the preview
// shows. Run with the anatomy 4.6a / 4.6b will declare
// (tests/unit/cards/anatomy-fixture.ts), so the pair and overlay keys exist.
// ---------------------------------------------------------------------------

vi.mock("@/lib/cards/template-layout", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/cards/template-layout")>();
  const { declaredGetFrameProfile } = await import("../cards/anatomy-fixture");
  return { ...real, getFrameProfile: declaredGetFrameProfile(real.getFrameProfile) };
});

import { frameAssetPath as previewFramePath, frameOverlayImageUrl as previewOverlayUrl } from "@/components/cards/frame-layer";
import {
  frameAssetPath as bakeFramePath,
  getFrameDataUrl,
  getFrameOverlayDataUrl,
  plateAssetPath as bakePlatePath,
} from "@/lib/render/card-frames";
import { FRAME_COLOR_KEYS, LEGENDARY_MASTER_KEYS, TWO_COLOR_MASTER_KEYS, legendaryMasterKey } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile, resolveColorAsset } from "@/lib/cards/template-layout";
import { plateKeyFor, resolveTwoColor } from "@/lib/cards/anatomy";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

function masterKeysOf(template: string): string[] {
  const profile = getFrameProfile(template);
  const keys = new Set<string>(FRAME_COLOR_KEYS);
  for (const dressed of Object.values(profile.artifactMasterKeys ?? {})) if (dressed) keys.add(dressed);
  for (const dress of profile.twoColorMasters ?? []) {
    for (const key of TWO_COLOR_MASTER_KEYS) {
      if (dress === "hybrid" ? key.endsWith("-h") : !key.endsWith("-h")) keys.add(key);
    }
  }
  // The crowned twins (4.6f): every master the profile paints, `-legendary`.
  if (profile.crownMasters) for (const key of [...keys]) keys.add(legendaryMasterKey(key));
  return [...keys];
}

function plateKeysOf(template: string): string[] {
  const profile = getFrameProfile(template);
  const keys = new Set<string>();
  for (const colorKey of FRAME_COLOR_KEYS) {
    keys.add(plateKeyFor(colorKey, null, profile));
    // An artifact's plate where the profile dresses it by type
    // (artifactPlateKeys, TODO 4.61).
    keys.add(plateKeyFor(colorKey, null, profile, { cardType: "artifact" }));
  }
  // A two-colour card's plate, read off the REAL look resolveTwoColor
  // produces (its `plateKey` included: a profile's twoColorPlate, or the
  // pair's own plate where FrameProfile.pairPlates says so — TODO 4.15d,
  // #886's re-check: a hand-built look without `plateKey` never asked for
  // `pt/wu` and let the bake read `pt/c`), for a gold-split and a hybrid
  // cost on each dress the profile declares.
  const on = { template, finish: "regular", twoColor: true } as never;
  const cardType = profile.twoColorForLands ? "land" : "creature";
  for (const cost of ["{1}{W}{U}", "{W/U}{W/U}"]) {
    const look = resolveTwoColor(profile, on, { colors: ["white", "blue"], cost, cardType });
    if (look) keys.add(plateKeyFor("m", look, profile));
  }
  return [...keys];
}

/** The strip rider's folder: a modal body's own — the modal walker bodies
 *  (TODO 5.13c) draw the plain modal bodies' pieces. */
const stripFolderOf = (template: string) => template.replace(/^m15pwmdfc/, "m15mdfc");

describe("bake path = preview path", () => {
  it("every frame master a profile can paint, pair masters and crowned twins included", () => {
    let pairKeys = 0;
    let crownedKeys = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const key of masterKeysOf(template)) {
        expect(bakeFramePath(template, key), `${template}/${key}`).toBe(previewFramePath(template, key));
        if ((TWO_COLOR_MASTER_KEYS as readonly string[]).includes(key)) pairKeys += 1;
        if ((LEGENDARY_MASTER_KEYS as readonly string[]).includes(key)) crownedKeys += 1;
      }
    }
    // Not vacuous: m15's 20, m15artifact's and m15land's 10 each, the
    // borderless frames' 10 and 20 (4.6f, wave 2a), the snow frames' 10
    // each (wave 2c), the double-faced spell faces' 10 each but the modal
    // front's 20 (5.1d: 60), the borderless land's 10 (4.56); the crowned
    // twins of every borderless master (7 + 20 and 7 + 10).
    // …and the old frames' 10 each (4.6h: modern, modernland, retroland).
    // …and the Vehicle frame's 10 (4.5c), the Nyx dress's 20 (4.7).
    // …and the Universes Beyond frames' 20 + 10 + 10 (4.25).
    // …and the extended-art frame's 20 and its land dress's 10 (4.7 follow-up).
    // …and the Spacecraft's borderless dress's 7 crowned twins (4.27a step 2).
    // …and the full-art tokens' 10 each (4.48's central split: 60), and the
    // borderless double-faced bodies' 10 each (TODO 5.7: 40).
    // …and the Prepare frame's 20 (4.26: both dresses with the page).
    // …and the MKM dossier's 10 (4.11 wave 2: the pack's colour frames lerped).
    // …and the Dominaria United stained glass's 10 (4.11 wave 2).
    // …and the Strixhaven Mystical Archive's 10 (4.11 wave 2: the split).
    // …and the Doctor Who TARDIS's 10 (4.11 wave 2: its frames and braces lerped).
    // …and the OTJ Breaking News' 10 (4.11 wave 2: the same, across print's split).
    // …and the extended-art Prepare dress's 20 (4.27b: the Prepare pairs' lower half).
    // …and the Universes Beyond extended-art dress's 30 (4.25: the spell
    // frame's two dresses, the land's split).
    // …and the adventure's 20 (4.6f: both dresses, each storybook page split).
    // …and the saga's 10 (4.6f: the gold-split, the ribbon in its two colours).
    // …and the Innistrad: Double Feature land's 10 (TODO 5.9: the duals' split pinline).
    // …and the textured saga's 10 (TODO 4.5d: the saga's gold-split over its masters).
    // …and extended art's Nyx dress's 10 (TODO 4.72: the gold-split).
    // …and the Ravnica City's 10 (TODO 4.61: its colour frames lerped under the gold parchment).
    // …and the Modern Horizons 2 sketch's 30 (TODO 4.67: the spell frame's two
    // dresses, the artifact dress's gold-bar split).
    // …and its walker's 10 (a 4.67 follow-up: the hybrid drawing as the split).
    // …and the mutate frame's 10 (TODO 4.7's mutate: m15's gold-split under
    // its see-through bars).
    // …and the Class's 10 (TODO 4.5e PR 2: the gold-split, the paper and the pinline split).
    // …and the 1997 land frame's reprint look's 10 (TODO 4.10e: retroland's).
    // …and the futureshifted land's 10 (TODO 4.15b: the rim and box blended).
    // …and the futureshifted 2024 redrawing's 20 (TODO 4.15d: the rim split
    // and the hybrid split).
    // …and the Universes Beyond Vehicle's 10 (a 4.25 follow-up: m15ubartifact's split).
    // …and the 2015 planeswalker's 20 (the walker pairs: the rim split, gold and hybrid).
    // …and the extended-art Universes Beyond Vehicle's 10 (a 4.25 follow-up: the split).
    // …and the double-faced walker bodies' 60 (TODO 5.13g: the split on each of the six).
    // …and the extended-art Vehicle's 10 (TODO 4.5f: the split over the bronze frame).
    expect(pairKeys).toBe(790);
    // …and the borderless double-faced bodies' 18 crowned twins each (TODO
    // 5.7: the seven colour keys, the artifact stand-in's `a`, ten pairs).
    // …and the New Capenna Art Deco's 7 (TODO 4.11 wave 2: its pack's
    // 'Legendary Frame' under every colour key).
    expect(crownedKeys).toBe(51 + 4 * 18 + 7);
  });

  it("every stat plate a profile can paint (a hybrid pair's grey 'c' included)", () => {
    let plates = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      const profile = getFrameProfile(template);
      for (const slot of [profile.pt, profile.loyalty, profile.defense]) {
        if (!slot?.plateAssetPathTemplate) continue;
        for (const key of plateKeysOf(template)) {
          expect(bakePlatePath(slot.plateAssetPathTemplate, key), `${template} ${key}`).toBe(
            resolveColorAsset(slot.plateAssetPathTemplate, key),
          );
          plates += 1;
        }
      }
    }
    expect(plates).toBeGreaterThan(100);
  });

  it("every overlay key a slot publishes resolves to its own path, and the bake's loader never swaps in another", () => {
    // The crown bands: m15crown (4.6a), the extended-art band (4.6f) and the
    // Nyx dress's band (4.7: m15nyxcrown);
    // the transform icon riders (5.1a): dfcicon, keyed by the glyph; the
    // holofoil stamp's notch pieces (4.9c): m15holostamp on the M15
    // family, the walker's own m15pwholostamp.
    let riders = 0;
    let notches = 0;
    let strips = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const slot of getFrameProfile(template).overlays ?? []) {
        // The double-faced bodies' crowns (5.1d): the band cut round the
        // LEFT well (the transform front, the land front, the 2016–22 back),
        // the RIGHT well (the ▼ back) or the modal housing.
        const dfcCrown =
          template === "m15dfcback"
            ? "m15dfccrownright"
            : template.startsWith("m15mdfc")
              ? "m15mdfccrown"
              : template.startsWith("m15dfc")
                ? "m15dfccrown"
                : null;
        // The Universes Beyond frames (4.25): their own crown band and
        // triangle notch.
        // …and the saga creature's triangle (4.5d): the same notch pieces.
        // (…and the Universes Beyond Vehicle, a 4.25 follow-up: the same two.)
        const ub = template === "m15ub" || template === "m15ubartifact" || template === "m15ubland" || template === "m15ubvehicle" || (template === "sagacreature" && slot.anatomy === "holoStamp");
        // The modal strip riders (5.1c): each modal template's own strip
        // folder, <template>/strip/<key>.
        const folder =
          slot.anatomy === "dfcIcon"
            ? "dfcicon"
            : slot.anatomy === "partPage"
              ? // The Prepare spell's page in its own colour (4.26) — its
                // extended-art dress draws the Prepare frame's (4.27b).
                `${template === "extendedartprepare" ? "prepare" : template}/page`
            : slot.anatomy === "mdfcStrip"
              ? // (…the modal walker bodies, TODO 5.13c, draw the plain
                // modal bodies' own pieces.)
                `${stripFolderOf(template)}/strip`
            : slot.anatomy === "partBar"
              ? // The fuse bar's fade pieces (TODO 4.7's fuse), each side its own
                // folder — and the Room's rims faded door to door (4.27 Room PR 2;
                // its borderless dress, Room PR 2b, draws the same pieces).
                template === "room" || template === "m15borderlessroom"
                ? `room/rimfade/${slot.side}`
                : `${template}/barfade/${slot.side}`
            : slot.anatomy === "holoStamp"
              ? // The Zendikar Rising hedron showcase (4.11): the notch split
                // off its own masters, beside them.
                template === "fullart"
                ? "fullart/holostamp"
                : template === "m15pw" || template === "m15pwdfcfront"
                ? // (…and the transform planeswalker front's, TODO 5.13b: m15pw's slot.)
                  "m15pwholostamp"
                : template === "m15pwtall"
                ? // …and its tall twin's (TODO 4.7's tall walker).
                  "m15pwtallholostamp"
                : template === "extendedartpw"
                ? // …and the extended-art walker's (TODO 4.5b b2).
                  "extendedartpwholostamp"
                : template === "extendedartub" || template === "extendedartubland" || template === "extendedartubvehicle"
                ? // The Universes Beyond extended-art dress's own piece (4.25; and its
                  // Vehicle's, a 4.25 follow-up).
                  "extendedartubholostamp"
                : ub
                  ? "m15ubholostamp"
                  : // The borderless frames (4.9d): their own lifted arch,
                    // the land's and the station's over their own masters.
                    template === "m15borderless" || template === "m15borderlessartifact"
                    ? "m15borderlessholostamp"
                    : template === "m15borderlesspw" || template === "m15borderlesspwtall"
                      ? "m15borderlesspwholostamp"
                    : template === "m15borderlessland"
                      ? "m15borderlesslandholostamp"
                    : template === "m15borderlesslight"
                      ? // …and the light box's (4.37), over its own masters.
                        "m15borderlesslightholostamp"
                    : template === "m15borderlesstextless"
                      ? // …and the borderless textless frame's (4.37): ONE piece, its black bar's dome.
                        "m15borderlesstextlessholostamp"
                    : template === "sourcematerial" || template === "tdmclan"
                      ? // …and the source-material frame's (4.36): ONE piece, its black bar's dome —
                        // and FCA's triangle notch (4.36a), its second slot's ONE piece; the
                        // Tarkir: Dragonstorm clan showcase's (4.36 part B) the oval's, by reference.
                        slot.stamp.shape === "triangle"
                        ? "sourcematerialtriangleholostamp"
                        : "sourcematerialholostamp"
                      : template === "m15borderlessstation"
                        ? "m15borderlessstationholostamp"
                        : template === "lotrscroll"
                          ? // The Lord of the Rings scroll's own piece per key (4.11).
                            "lotrscrollholostamp"
                          : template === "lotr"
                            ? // …and the ring's.
                              "lotrholostamp"
                            : template === "tarkirdragon"
                              ? // …and the MUL Tarkir dragon wings' oval piece.
                                "tarkirdragonholostamp"
                              : template === "tarkirdraconic"
                                ? // …and the Tarkir draconic's own MSE stamp (4.11).
                                  "tarkirdraconicholostamp"
                                : template === "bloomburrow"
                                  ? // …and the Bloomburrow woodland's (4.11, v69).
                                    "bloomburrowholostamp"
                                  : template === "bloomanime"
                                    ? // …and the Bloomburrow anime's (4.11, v70).
                                      "bloomanimeholostamp"
                                    : template === "sncartdeco"
                                      ? // …and the New Capenna Art Deco's lifted rim (4.11 wave 2).
                                        "sncartdecoholostamp"
                                    : template === "dndsourcebook"
                                      ? // …and the D&D Sourcebook's oval piece (4.11 wave 2).
                                        "dndsourcebookholostamp"
                                    : template === "dossier"
                                      ? // …and the MKM dossier's oval piece (4.11 wave 2).
                                        "dossierholostamp"
                                    : template === "enchantingtales"
                                      ? // …and the Enchanting Tales' (4.11 wave 2).
                                        "enchantingtalesholostamp"
                                    : template === "stainedglass"
                                      ? // …and the Dominaria United stained glass's arch, split off its masters (4.11 wave 2).
                                        "stainedglass/holostamp"
                                    : template === "mysticalarchive"
                                      ? // …and the Strixhaven Mystical Archive's own arch (4.11 wave 2).
                                        "mysticalarchiveholostamp"
                                    : template === "tardis"
                                      ? // …and the Doctor Who TARDIS's trapezoid (4.11 wave 2).
                                        "tardisholostamp"
                                    : template === "ravnicacity"
                                      ? // …and the Ravnica City's arch (TODO 4.61).
                                        "ravnicacityholostamp"
                                    : template === "breakingnews"
                                      ? // …and the OTJ Breaking News' oval tab (4.11 wave 2).
                                        "breakingnewsholostamp"
                                    : template === "doublefeature"
                                      ? // …and the Innistrad: Double Feature's arch (TODO 5.9).
                                        "doublefeatureholostamp"
                                    : template === "doublefeatureland"
                                      ? // …and its land's, a tint's arch per colour, the duals' lerped.
                                        "doublefeaturelandholostamp"
                                    : template === "mh2sketch" || template === "mh2sketchartifact"
                                      ? // …and the Modern Horizons 2 sketch's lifted foot (TODO 4.67).
                                        "mh2sketchholostamp"
                                    : template === "mh2sketchpw"
                                      ? // …and its walker's (a 4.67 follow-up: the walkers' arch).
                                        "mh2sketchpwholostamp"
                                    : template === "prepare" || template === "extendedartprepare"
                                      ? // …and the Prepare frame's lifted foot, both looks (4.27b).
                                        "prepareholostamp"
                                    : template === "omen"
                                      ? // …and the Omen frame's lifted foot (4.27).
                                        "omenholostamp"
                                    : template === "m15fullartlandub"
                                      ? // …and the Universes Beyond full-art basic's black notch (4.25 / 4.39).
                                        "m15fullartlandubholostamp"
                                    : template === "class" || template === "case" || template === "classnyx" || template === "casenyx"
                                      ? // …and the Class and Case frames' risen border (4.5e PR 2; their textured looks, PR 3).
                                        "classholostamp"
                                    : template === "room" || template === "m15borderlessroom"
                                      ? // …and the Room's (4.27 Room PR 2): ONE piece, the left border risen
                                        // (its borderless dress's too, Room PR 2b: the same border).
                                        "roomholostamp"
                                      : "m15holostamp"
              : template === "fullart"
                ? // The Zendikar Rising hedron showcase's crown band (4.11).
                  "fullartcrown"
                : template === "extendedart" || template === "extendedartland" || template === "extendedartstation" || template === "extendedartprepare" || template === "extendedartvehicle"
                ? // (…and the extended-art Vehicle's, TODO 4.5f.)
                  "extendedcrown"
                : template === "extendedartub" || template === "extendedartubland" || template === "extendedartubvehicle"
                ? // The Universes Beyond extended-art floating crown (4.25; and its
                  // Vehicle's, a 4.25 follow-up).
                  "extendedartubcrown"
                : template === "extendedartnyx"
                ? // Extended art's Nyx crown: the band with the starfield strip (4.72).
                  "extendedartnyxcrown"
                : template === "extendedartsnow"
                ? // …and its snow dress: extended art's own band (4.72).
                  "extendedcrown"
                : ub
                  ? "m15ubcrown"
                : template === "m15nyx"
                  ? // The Nyx dress's crown (4.7): the band with the starfield strip.
                    "m15nyxcrown"
                  : template === "sagacreaturedfcback"
                    ? // …cut round the ▼ well on the saga creature's back (4.5d part B).
                      "m15nyxdfccrownright"
                  : template === "nyx"
                    ? // The Nyx Constellation frame's crown: that band, its arms faded.
                      "nyxcrown"
                  : template === "adventure"
                    ? // The adventure's crown (4.6f): the m15crown band, its arms faded.
                      "adventurecrown"
                    : template.startsWith("m20token")
                      ? // The full-art token's floating crown band (4.48).
                        "m20tokencrown"
                    : template.startsWith("m15token")
                      ? // …and the 2014–19 arch's gold one (4.53b).
                        "m15tokencrown"
                      : template === "lotrscroll"
                        ? // The Lord of the Rings scroll's own crown band (4.11).
                          "lotrscrollcrown"
                        : template === "lotr"
                          ? // …and the ring's.
                            "lotrcrown"
                          : template === "tarkirdragon"
                            ? // …and the MUL Tarkir dragon wings' spikes.
                              "tarkirdragoncrown"
                            : template === "bloomburrow"
                              ? // …and the Bloomburrow woodland's leaves (4.11, v69).
                                "bloomburrowcrown"
                              : template === "bloomanime"
                                ? // …and the Bloomburrow anime's flourish (4.11, v70).
                                  "bloomanimecrown"
                                : template === "dossier"
                                  ? // …and the MKM dossier's torn strip (4.11 wave 2).
                                    "dossiercrown"
                                : template === "ravnicacity"
                                  ? // …and the Ravnica City's roofline (TODO 4.61).
                                    "ravnicacitycrown"
                                : template === "stainedglass"
                                  ? // …and the Dominaria United stained glass's dome (4.11 wave 2).
                                    "stainedglasscrown"
                                : template === "breakingnews"
                                  ? // …and the OTJ Breaking News' notched rule (4.11 wave 2).
                                    "breakingnewscrown"
                                : template === "saga"
                                  ? // …and the saga's (4.6f): the m15crown band, its arms faded.
                                    "sagacrown"
                                : template === "doublefeature"
                                  ? // …and the Innistrad: Double Feature's (TODO 5.9: the card's whole top).
                                    "doublefeaturecrown"
                                : template === "mh2sketch" || template === "mh2sketchartifact"
                                  ? // …and the Modern Horizons 2 sketch's (TODO 4.67: the card's black top and the sketched arch).
                                    "mh2sketchcrown"
                                  : (dfcCrown ?? "m15crown");
        for (const key of slot.keys) {
          expect(slot.assetPathTemplate.replace("{key}", key), `${template} ${slot.anatomy}`).toBe(`/frames/${folder}/${key}.png`);
          if (slot.anatomy === "holoStamp") notches += 1;
          if (slot.anatomy === "dfcIcon") {
            // The preview's frameOverlayImageUrl and the bake's loader read
            // the same manifest key (the bake's data URL is null here: no
            // bucket in a unit test — never a stand-in).
            expect(previewOverlayUrl(slot.assetPathTemplate.replace("{key}", key))).toContain(`dfcicon/${key}.`);
            riders += 1;
          }
          if (slot.anatomy === "mdfcStrip") {
            expect(previewOverlayUrl(slot.assetPathTemplate.replace("{key}", key))).toContain(`${stripFolderOf(template)}/strip/${key}.`);
            strips += 1;
          }
        }
        // A keyMap only ever points at a key the slot publishes.
        for (const to of Object.values(slot.keyMap ?? {})) expect(slot.keys, `${template} ${slot.anatomy} keyMap → ${to}`).toContain(to);
      }
    }
    // The four rider slots × 12 glyphs (m15dfcfront, m15dfclandfront,
    // m15dfcbackleft, and the borderless front's, TODO 5.7) — and the double-
    // faced saga front's (5.5 (b)): five.
    // …and since 5.13b the walker rider on three walker bodies (the front,
    // the spark back, the left-icon back), every slot with the 8 re-cut
    // print keys beside the 12 glyphs (spark/<w u b r g m a>,
    // planeswalker/print): eight slots × 20.
    expect(riders).toBe(8 * (12 + 8));
    // The four modal strip slots (5.1c): 9 keys on each spell body (w u b r
    // g m a + l, and the see-through `c` since TODO 5.11a), 7 on each land
    // body (w u b r g m c).
    // …and the borderless modal pair's 7 each (TODO 5.7: no `l`).
    // …and the modal walker bodies' 9 each (TODO 5.13c: the spell bodies' slots).
    expect(strips).toBe(9 + 9 + 7 + 7 + 7 + 7 + 9 + 9);
    // Not vacuous: 9 bar keys + the 10 pairs (the 4.9c follow-up) × the eight
    // M15-family entries (the Vehicle frame's since 4.5c, the Nyx dress's since 4.7) + the walker's 7 (+ its 10 pairs since the walker pairs, 2026-12-09) — and none on a DFC body, the
    // transform (5.1a) and modal (5.1b) bodies alike (no holoStamp on a back
    // body, ever; the fronts take it as their own addition later).
    // …and the station frame's two entries (TODO 4.27a): the parents' notch
    // slot, so — with the Nyx dress (TODO 4.7) — ten M15-family entries;
    // …and the Universes Beyond triangle's 9 bar keys + 10 pairs on its
    // three entries (4.25); and the Spacecraft's extended-art dress's (4.27a
    // step 2: M15's bottom border) — eleven.
    // …and the borderless family's own pieces (4.9d): 8 bar keys + 10
    // pairs on m15borderless and its artifact dress, the land's 7 + 10, the
    // station's 7; and the borderless walkers' 7 on each of their two
    // entries (owner Round 70).
    // …and the Lord of the Rings scroll's 8 keys (4.11, the pack's own pieces),
    // the Zendikar Rising hedron showcase's 7 (4.11), the LOTR ring's 8 and
    // the MUL Tarkir dragon wings' 7, and the Tarkir draconic's 7 (4.11,
    // MSE's own stamp per key; `c` the steel rim), and the Bloomburrow
    // woodland's 7 (4.11, v69), the Bloomburrow anime's 7 (4.11, v70), and
    // the D&D Sourcebook's 7 (4.11 wave 2, the pack's one oval piece under
    // every key), and the MKM dossier's 7 + 10 pairs (4.11 wave 2, the
    // pack's one oval piece under every key and pair), and the Enchanting
    // Tales' 7 (4.11 wave 2, the pack's piece per colour), and the New Capenna Art Deco's 7
    // (4.11 wave 2, its lifted gold rim), and the Dominaria United stained
    // glass's 7 + 10 pairs (4.11 wave 2: the arch split off every master and
    // pair master), and the Strixhaven Mystical Archive's 7 + 10 pairs (4.11
    // wave 2: one black arch under every key), and the Doctor Who TARDIS's
    // 7 + 10 pairs (4.11 wave 2, the pack's one trapezoid under every key
    // and pair), and the OTJ Breaking News' 8 + 10 pairs (4.11 wave 2, the
    // pack's one oval tab under every key and pair: a and l).
    // …and the Innistrad: Double Feature's (TODO 5.9): the spell piece under
    // 8 keys (a and c), the land's 7 + 10 pairs.
    // …and the saga creature's (TODO 4.5d): the Universes Beyond slot whole,
    // its 9 bar keys + 10 pairs.
    // …and the Prepare frame's lifted foot (4.27b): 7 keys + the 20 pair
    // masters (keyed by the master: both dresses), on both of its looks.
    // …and the Universes Beyond extended-art dress's own piece (4.25): 8 bar
    // keys + 10 pairs on each of its two entries.
    // …and the Innistrad: Double Feature's (TODO 5.9): 8 spell keys, 7 land
    // keys + 10 pairs.
    // …and the Universes Beyond full-art basic's (TODO 4.25 / 4.39): the
    // pack's one notch under its 7 keys, no pairs.
    // …and the borderless textless frame's (TODO 4.37): its ONE piece.
    // …and the borderless light box's (TODO 4.37): its 7 keys, no pair.
    // …and the Ravnica City's (TODO 4.61): the pack's one arch under 7 keys
    // + 10 pairs.
    // …and the source-material frame's (TODO 4.36): its ONE piece.
    // …and the Modern Horizons 2 sketch's lifted foot (TODO 4.67): 7 keys + 10
    // pairs on each of its two entries.
    // …and the Omen frame's lifted foot (TODO 4.27): its 7 keys, no pairs —
    // and each key with each of the six other colours' pages on it (the
    // page runs down into the arch: `<key>/page-<page>`, pageKeyed) — and the leveler frame's (TODO 4.5e): M15's slot, so
    // twelve M15-family entries — and the mutate frame's (TODO 4.7's mutate),
    // M15's slot with its pairs, and the Prototype frame's (TODO 4.7): the
    // same slot, its keys the artifact's (keyMap), so fourteen.
    // …and the Modern Horizons 2 sketch walker's (a 4.67 follow-up): 7 keys +
    // 10 pairs.
    // …and the Class and Case frames' (TODO 4.5e PR 2): ONE key each (`k`,
    // the black border risen — the same piece over every master) — and
    // their textured looks' (PR 3): the same one key each.
    // …and the Universes Beyond Vehicle's (a 4.25 follow-up): the Universes
    // Beyond slot whole, its 9 bar keys + 10 pairs.
    // …and the bordered tall walker's (TODO 4.7's tall walker): the
    // walker's 7 keys, its own pieces.
    // …and the transform planeswalker front's (TODO 5.13b): m15pw's piece
    // under its own six colour keys — no `c` (no colourless walker face) —
    // and m15pw's ten pair notches since 5.13g.
    // …and the extended-art Universes Beyond Vehicle's (a 4.25 follow-up):
    // extendedartub's slot whole, its 8 bar keys + 10 pairs.
    // …and the extended-art Vehicle's (TODO 4.5f): m15vehicle's slot whole,
    // its 9 bar keys + 10 pairs.
    // …and the Room's (TODO 4.27 Room PR 2): ONE key (`k`, the left border
    // risen — the same piece over every master) — and its borderless
    // dress's (Room PR 2b): the same one key.
    // …and the extended-art walker's (TODO 4.5b b2): its own pieces under the
    // walker's 7 keys, no pair.
    // …and the source-material frame's second slot, FCA's triangle (TODO
    // 4.36a): its ONE piece.
    // …and the Tarkir: Dragonstorm clan showcase's (TODO 4.36 part B): the
    // source-material frame's ONE oval piece, by reference.
    expect(notches).toBe(7 + 1 + 7 + 6 + 10 + (9 + 10) * 14 + (7 + 10) + (9 + 10) * 3 + (8 + 10) * 2 + (7 + 10) + 7 + 7 * 2 + 8 + 7 + 8 + 7 + 7 + 7 + 7 + 7 + (7 + 10) + 7 + 7 + (7 + 10) + (7 + 10) + (7 + 10) + (8 + 10) + (9 + 10) + (7 + 20) * 2 + (8 + 10) * 2 + 8 + (7 + 10) + 7 + 1 + 7 + (7 + 10) + 1 + (7 + 10) * 2 + (7 + 7 * 6) + (7 + 10) + 1 * 4 + (9 + 10) + (8 + 10) + (9 + 10) + 1 + 1 + 1);
    for (const template of [
      "m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandfront", "m15dfclandback",
      "m15mdfcfront", "m15mdfcback", "m15mdfclandfront", "m15mdfclandback",
    ] as const) {
      expect((getFrameProfile(template).overlays ?? []).some((slot) => slot.anatomy === "holoStamp"), template).toBe(false);
    }
    // A master outside the list still reads as "c" (no stored card has one;
    // a git master: tarkirdraconic — tarkirdragon left git with TODO 4.11);
    // an overlay that isn't there is nothing — never the "c" band.
    const colourless = getFrameDataUrl("tarkirdraconic", "c");
    expect(getFrameDataUrl("tarkirdraconic", "zz")).toBe(colourless);
    expect(getFrameOverlayDataUrl("/frames/tarkirdraconic/zz.png")).toBeNull();
    expect(getFrameOverlayDataUrl("/frames/tarkirdraconic/w.png")).toBe(getFrameDataUrl("tarkirdraconic", "w"));
  });
});
