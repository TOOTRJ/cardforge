import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifestJson from "@/lib/frames/frame-manifest.json";
import {
  CC_TEMPLATES,
  borderlessLandLayers,
  borderlessPairLayers,
  describeLayer,
  oldFramePairLayers,
  pairMasterLayers,
  snowPairLayers,
  extendedPairLayers,
} from "@/scripts/lib/cc-frames.mjs";
import {
  FRAME_MASTER_KEYS,
  TWO_COLOR_MASTER_KEYS,
  TWO_COLOR_PAIRS,
  sampleFramePreview,
} from "@/lib/cards/frame-reference-registry";
import { frameMasterKey } from "@/components/cards/frame-layer";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity, type FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.6b — the two-colour pair masters a profile declares are PUBLISHED:
// every template whose PROFILES entry has `twoColorMasters` has a bucket
// master (PNG + WebP, 1500 × 2100) for every pair of every dress it declares
// — gold-split `<pair>`, hybrid `<pair>-h` — built by the Card Conjurer
// importer from the recipe provenance records. A dress declared without its
// masters would bake a transparent frame; masters without a declaration
// are dead weight in the bucket.
// ---------------------------------------------------------------------------

type Entry = { hash: string; sha256: string; bytes: number; width: number; height: number };
const files = (manifestJson as { files: Record<string, Entry> }).files;
const provenance = JSON.parse(readFileSync("lib/cards/frame-sources.json", "utf8")) as Record<
  string,
  { colors: Record<string, string[]> }
>;

const KIND: Record<string, "m15" | "artifact" | "land"> = { m15: "m15", m15artifact: "artifact", m15land: "land" };
const SNOW_KIND: Record<string, "snow" | "snowland"> = { m15snow: "snow", m15snowland: "snowland" };
/** The templates whose pairs the Card Conjurer importer builds, and the
 *  recipe each reads: m15 / m15artifact / m15land through pairMasterLayers
 *  (4.6b), the borderless dresses through borderlessPairLayers (4.6f, wave
 *  2a), the snow pair through snowPairLayers (wave 2c), the borderless land
 *  through its own mono recipe with a letter pair (borderlessLandLayers,
 *  TODO 4.56). */
// (…and the 1997 land frame's reprint look, TODO 4.10e: retroland's recipe.)
const OLD_FRAME = ["modern", "modernland", "retroland", "retrolandreprint"];
const PAIR_TEMPLATES = ["m15", "m15artifact", "m15land", "m15borderless", "m15borderlessartifact", "m15borderlessland", "m15snow", "m15snowland", "extendedart", "extendedartland", "modern", "modernland", "retroland", "retrolandreprint"] as const;
/** The extended-art frame's (TODO 4.7 follow-up): 4.6b's recipe over the
 *  extended pack (extendedPairLayers), its land dress the land's. */
const EXTENDED_KIND: Record<string, "m15" | "land"> = { extendedart: "m15", extendedartland: "land" };
function recipeOf(template: string, key: string) {
  const [pair, hybrid] = key.split("-");
  const dress = hybrid ? "hybrid" : "split";
  // The old frames (TODO 4.6h): made of the template's own finished masters.
  if (OLD_FRAME.includes(template)) return oldFramePairLayers(template, pair);
  if (KIND[template]) return pairMasterLayers(pair, dress, KIND[template]);
  if (EXTENDED_KIND[template]) return extendedPairLayers(pair, dress, EXTENDED_KIND[template]);
  if (SNOW_KIND[template]) return snowPairLayers(pair, dress, SNOW_KIND[template]);
  if (template === "m15borderlessland") return borderlessLandLayers({ frame: "l", box: pair.split(""), pinline: pair.split("") });
  return borderlessPairLayers(pair, dress);
}

function declaredKeys(template: string): string[] {
  return (getFrameProfile(template).twoColorMasters ?? []).flatMap((dress) =>
    TWO_COLOR_PAIRS.map((pair) => (dress === "hybrid" ? `${pair}-h` : pair)),
  );
}

describe("the declared pair masters", () => {
  it("are 40 in wave 1 (m15 gold-split + hybrid, m15artifact and m15land gold-split), 30 more in wave 2a (the borderless pinline split, and m15borderless's hybrid) and 20 more in wave 2c (the snow pair's split)", () => {
    const declared = Object.fromEntries(
      FRAME_TEMPLATE_VALUES.map((t) => [t, declaredKeys(t).length] as const).filter(([, n]) => n > 0),
    );
    // …and 60 more in 5.1d: the double-faced spell faces' split, the modal
    // front's hybrid too; and the borderless land's ten (TODO 4.56).
    expect(declared).toEqual({
      m15: 20, m15land: 10, m15snowland: 10, m15artifact: 10, m15borderless: 20, m15borderlessartifact: 10, m15borderlessland: 10, m15snow: 10,
      m15dfcfront: 10, m15dfcback: 10, m15dfcbackleft: 10, m15mdfcfront: 20, m15mdfcback: 10,
      // …and 30 on the old frames (TODO 4.6h): the 2003 gold card, the 2003
      // and 1997 two-colour lands.
      modern: 10, modernland: 10, retroland: 10,
      // …and the 1997 land frame's reprint look's ten (TODO 4.10e: built as
      // retroland's, Ravnica Remastered's duals).
      retrolandreprint: 10,
      // …and the futureshifted land's ten (TODO 4.15b: PipGlyph's own
      // derivation, scripts/build-future-frames.mjs --only lands).
      futureland: 10,
      // …and its 2024 redrawing's twenty (TODO 4.15d: the rim split and the
      // hybrid split, scripts/build-future-frames.mjs --only reprint-pairs).
      futurereprint: 20,
      // …and the Vehicle frame's ten (TODO 4.5c, owner 2026-10-12).
      m15vehicle: 10,
      // The Nyx dress (TODO 4.7): m15's two dresses over the starfield.
      m15nyx: 20,
      // …and the mutate frame's ten (TODO 4.7's mutate): m15's split, its
      // bars and band see-through (scripts/build-mutate-frames.mjs).
      m15mutate: 10,
      // …and the Universes Beyond frames' forty (TODO 4.25): their M15
      // twins' dresses.
      m15ub: 20, m15ubartifact: 10, m15ubland: 10,
      // …and the Universes Beyond Vehicle's ten (a 4.25 follow-up: m15ubartifact's
      // split over the bronze frame).
      m15ubvehicle: 10,
      // …and the full-art tokens' sixty (TODO 4.48's central split).
      m20token: 10, m20tokentext: 10, m20tokentall: 10, m20tokenartifact: 10, m20tokenartifacttext: 10, m20tokenartifacttall: 10,
      // …and the extended-art frame's thirty (TODO 4.7 follow-up, owner
      // Round 63): m15's two dresses, the land dress's split.
      extendedart: 20, extendedartland: 10,
      // …and the Prepare frame's twenty (TODO 4.26): m15's two dresses with
      // the page (scripts/build-prepare-frames.mjs).
      prepare: 20,
      // …and its extended-art dress (TODO 4.27b): the same twenty, merged
      // under the extended-art top.
      extendedartprepare: 20,
      // …and the Universes Beyond extended-art dress (TODO 4.25): the
      // extended frames' dresses over the Universes Beyond extended pack.
      extendedartub: 20, extendedartubland: 10,
      // …and its Vehicle's extended-art dress (a 4.25 follow-up): the split
      // over the bronze frame.
      extendedartubvehicle: 10,
      // …and the regular extended-art Vehicle (TODO 4.5f): the same split.
      extendedartvehicle: 10,
      // …and extended art's Nyx dress (TODO 4.72): the gold-split alone.
      extendedartnyx: 10,
      // …and the adventure's twenty (TODO 4.6f): 4.6b's two dresses on the
      // pack's own masks, each storybook page split
      // (tests/unit/frames/adventure-crown-pairs.test.ts).
      adventure: 20,
      // …and the borderless double-faced bodies' forty (TODO 5.7):
      // m15borderless's pinline split, grafted.
      m15borderlessdfcfront: 10, m15borderlessdfcback: 10, m15borderlessmdfcfront: 10, m15borderlessmdfcback: 10,
      // …and the MKM dossier's ten (TODO 4.11 wave 2): the pack's two colour
      // frames lerped across print's ramp
      // (tests/unit/frames/mkm-dossier-importer.test.ts).
      dossier: 10,
      // …and the Dominaria United stained glass's ten (TODO 4.11 wave 2):
      // the gold frame, the box the pair's two boxes split
      // (tests/unit/frames/stained-glass-importer.test.ts).
      stainedglass: 10,
      // …and the Strixhaven Mystical Archive's ten (TODO 4.11 wave 2): the
      // gold frame with the two colours' lines through the pack's Pinline
      // masks (tests/unit/frames/mystical-archive-importer.test.ts).
      mysticalarchive: 10,
      // …and the Doctor Who TARDIS's ten (TODO 4.11 wave 2): its frames and
      // braces lerped across a span of identical pixels
      // (tests/unit/frames/who-tardis-importer.test.ts).
      tardis: 10,
      // …and the Ravnica City's ten (TODO 4.61): its colour frames lerped
      // across print's ramp under the gold parchment
      // (tests/unit/frames/ravnica-city-importer.test.ts).
      ravnicacity: 10,
      // …and the OTJ Breaking News' ten (TODO 4.11 wave 2): the same, across
      // print's split (tests/unit/frames/otp-breaking-news-importer.test.ts).
      breakingnews: 10,
      // …and the saga's ten (TODO 4.6f): 4.6b's gold-split on the pack's own
      // masks, the ribbon in its two colours; no hybrid saga was printed
      // (tests/unit/frames/saga-crown-pairs.test.ts).
      saga: 10,
      // …and the textured saga's ten (TODO 4.5d): the same dress over the
      // textured files (tests/unit/frames/saga-textured-recipe.test.ts).
      saganyx: 10,
      // …and the Innistrad: Double Feature land's ten (TODO 5.9): the stone
      // with the pinline lerped between two land tints
      // (tests/unit/frames/dbl-double-feature-importer.test.ts).
      doublefeatureland: 10,
      // …and the Modern Horizons 2 sketch's (TODO 4.67): the gold-split and
      // hybrid dresses on the spell frame, the gold-bar split on its artifact
      // dress (tests/unit/frames/mh2-sketch-importer.test.ts).
      mh2sketch: 20,
      mh2sketchartifact: 10,
      // …and its walker's (a 4.67 follow-up): the split dress, drawn from the
      // pack's hybrid pair masters (tests/unit/frames/mh2-sketch-walker.test.ts).
      mh2sketchpw: 10,
      // …and the Class's ten (TODO 4.5e PR 2): 4.6b's gold-split on the class
      // pack's own masks (tests/unit/frames/class-case-importer.test.ts).
      class: 10,
      // …and the 2015 planeswalker's twenty (the walker pairs, 2026-12-09):
      // the rim split, gold and hybrid (tests/unit/frames/walker-pair-masters.test.ts).
      m15pw: 20,
      // …and the double-faced walker bodies' sixty (TODO 5.13g): the split
      // dress on each of the six (tests/unit/frames/walker-dfc-pair-masters.test.ts).
      m15pwdfcfront: 10, m15pwdfcbackspark: 10, m15pwdfcbackleft: 10, m15pwdfcback: 10, m15pwmdfcfront: 10, m15pwmdfcback: 10,
    });
    // Every pair key is a master key the bake's loader knows (never "c").
    for (const key of TWO_COLOR_MASTER_KEYS) expect(FRAME_MASTER_KEYS as readonly string[]).toContain(key);
  });

  it.each(PAIR_TEMPLATES)("%s: each is in the frames bucket, PNG + WebP, full size", (template) => {
    for (const key of declaredKeys(template)) {
      const png = files[`${template}/${key}.png`];
      expect(png, `${template}/${key}.png`).toBeDefined();
      expect([png.width, png.height], `${template}/${key}`).toEqual([1500, 2100]);
      expect(files[`${template}/${key}.webp`], `${template}/${key}.webp`).toBeDefined();
    }
  });

  it("no template has a pair master it doesn't declare", () => {
    for (const key of Object.keys(files)) {
      const [template, name] = key.split("/");
      // Frame templates only: an overlay folder (4.6a's m15crown/<pair>.png
      // crown bands) is no frame master.
      if (!(FRAME_TEMPLATE_VALUES as readonly string[]).includes(template)) continue;
      const master = name?.replace(/\.(png|webp)$/, "");
      if (!master || !(TWO_COLOR_MASTER_KEYS as readonly string[]).includes(master) || key.split("/").length !== 2) continue;
      expect(declaredKeys(template), key).toContain(master);
    }
  });

  it.each(PAIR_TEMPLATES)("%s: provenance records the importer's recipe for each", (template) => {
    for (const key of declaredKeys(template)) {
      const layers = recipeOf(template, key);
      expect(provenance[template].colors[key], `${template}/${key}`).toEqual(layers.map(describeLayer));
      expect((CC_TEMPLATES as Record<string, { colors: Record<string, unknown> }>)[template].colors[key]).toEqual(layers);
    }
  });
});

describe("verification (owner decision 2026-09-29, V-A: a pair rides its template's m tick)", () => {
  it.each(PAIR_TEMPLATES)(
    "%s: the compare page's m sample stays the GOLD master — an m re-tick never judges a pair by accident",
    (template) => {
      const sample = sampleFramePreview(template, "m");
      const profile = getFrameProfile(template);
      const style = sample.frameStyle as FrameStyle;
      expect(style).not.toHaveProperty("twoColor");
      expect(frameMasterKey(profile, sample.colorIdentity as ColorIdentity[], sample, style)).toBe("m");
    },
  );
});

