import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { frameAssetPath, frameColorKeysFor, partFactsOfBackFace, webpVariant } from "@/components/cards/frame-layer";
import { backPreviewData, frontPreviewData } from "@/lib/cards/faces";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { frameManifestKey } from "@/lib/frames/frame-url";
import { frameAssetPathsFor } from "@/lib/render/card-image";
import manifestJson from "@/lib/frames/frame-manifest.json";
import type { ColorIdentity, DfcIconFamily } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 5.13b — every object the four transform planeswalker bodies can ask
// the frames bucket for EXISTS in the manifest: the masters a face draws
// (frameColorKeysFor — what the bake preloads, PNG and the browser's WebP),
// and every plate, overlay, rider and badge it reads (frameAssetPathsFor —
// what the bake warms), over every colour a walker face may wear, a pair
// with the two-colour switch on, every icon family, and every anatomy
// switch a card can hold. A key no object answers fails the whole bake
// (FrameAssetUnavailableError).
//
// The walker PAIRS: the bodies spread the M15PW profile, never the m15pw
// PROFILES entry (#892's pairs), and declare their OWN since TODO 5.13g —
// the split dress (`<template>/<pair>`), each pair's shield (the front's
// own, a back's m15pw's) and the front's pair notches — so every pair a
// two-colour walker face may wear is asked for below.
// ---------------------------------------------------------------------------

type Entry = { sha256: string };
const files = (manifestJson as { files: Record<string, Entry> }).files;
const BODIES = ["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"] as const;
const FAMILIES: DfcIconFamily[] = ["arrows", "sunmoon", "moon", "compass", "fan", "spark"];
/** The back body bodyFor names for a walker back, by family. */
const BACK_BODY: Record<DfcIconFamily, string> = {
  arrows: "m15pwdfcback",
  sunmoon: "m15pwdfcbackleft",
  moon: "m15pwdfcbackleft",
  compass: "m15pwdfcbackleft",
  fan: "m15pwdfcbackleft",
  spark: "m15pwdfcbackspark",
};
const IDENTITIES: ColorIdentity[][] = [
  ["white"],
  ["blue"],
  ["black"],
  ["red"],
  ["green"],
  ["blue", "black", "red"],
  // Every pair (TODO 5.13g: the body's pair master and the pair's shield
  // and notch with the switch on).
  ["white", "blue"],
  ["white", "black"],
  ["blue", "black"],
  ["blue", "red"],
  ["black", "red"],
  ["black", "green"],
  ["red", "green"],
  ["red", "white"],
  ["green", "white"],
  ["green", "blue"],
];

/** A public frame path the bake may read: a manifest object, or a git file. */
function exists(publicPath: string): boolean {
  return Boolean(files[frameManifestKey(publicPath)]) || fs.existsSync(path.join(process.cwd(), "public", publicPath));
}

const WALKER_TEXT = "+2: Up to one target creature attacks this turn.\n−3: Draw a card.\n0: Untap target creature.";

/** A transform card whose front is a walker on the walker front body (or a
 *  creature on the spell front, ORI's shape) over a walker back. */
function transformCard(colors: ColorIdentity[], family: DfcIconFamily, walkerFront: boolean, cost: string): CardPreviewData {
  return {
    title: "Garruk Relentless",
    cost,
    cardType: walkerFront ? "planeswalker" : "creature",
    supertype: "Legendary",
    subtypes: walkerFront ? ["Garruk"] : ["Human", "Warrior"],
    rarity: "mythic",
    colorIdentity: colors,
    rulesText: walkerFront ? WALKER_TEXT : "Flying",
    flavorText: null,
    power: walkerFront ? null : "2",
    toughness: walkerFront ? null : "2",
    loyalty: walkerFront ? "3" : null,
    defense: null,
    artistCredit: "Edna",
    artUrl: null,
    artPosition: {},
    frameStyle: {
      template: walkerFront ? "m15pwdfcfront" : "m15dfcfront",
      finish: "regular",
      dfcIcon: family,
      // Every switch a stored card can hold — the drawn ones must find
      // their objects, the rest draw nothing.
      crown: true,
      twoColor: true,
      collector: "2023",
      stamp: "oval",
      listStamp: true,
    },
    setIconUrl: null,
    setIconCode: null,
    backFace: {
      title: "Garruk, the Veil-Cursed",
      cost: "",
      card_type: "planeswalker",
      supertype: "Legendary",
      subtypes: ["Garruk"],
      rules_text: WALKER_TEXT,
      loyalty: "3",
      power: null,
      toughness: null,
      frame_style: { template: BACK_BODY[family] },
      color_identity: colors,
    },
    faceContent: null,
    watermark: null,
  } as unknown as CardPreviewData;
}

/** Every master and asset path a face's bake reads. */
function pathsOf(face: CardPreviewData): string[] {
  const template = face.frameStyle?.template as string;
  const profile = getFrameProfile(template);
  const keys = frameColorKeysFor(profile, face.colorIdentity as ColorIdentity[], face, face.frameStyle, partFactsOfBackFace(face.backFace), face.nickname);
  const masters = keys.flatMap((key) => [frameAssetPath(template as never, key), webpVariant(frameAssetPath(template as never, key))]);
  return [...masters, ...frameAssetPathsFor(face)];
}

describe("the transform planeswalker bodies ask the bucket only for objects it holds (TODO 5.13b)", () => {
  it("declare the split pairs and their plates (TODO 5.13g) — never m15pw's hybrid dress; only the front's stamp has pair notches", () => {
    expect(getFrameProfile("m15pw").twoColorMasters).toEqual(["split", "hybrid"]);
    for (const template of BODIES) {
      const profile = getFrameProfile(template);
      expect(profile.twoColorMasters, template).toEqual(["split"]);
      expect(profile.pairPlates, template).toBe(true);
      for (const slot of profile.overlays ?? []) {
        for (const key of slot.keys) expect(key, `${template} ${slot.anatomy}`).not.toMatch(/-h$/);
        const pairs = slot.keys.filter((key) => /^(wu|wb|ub|ur|br|bg|rg|rw|gw|gu)$/.test(key));
        expect(pairs, `${template} ${slot.anatomy}`).toEqual(slot.anatomy === "holoStamp" ? ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"] : []);
      }
    }
  });

  it("every overlay key a body publishes is an object", () => {
    for (const template of BODIES) {
      for (const slot of getFrameProfile(template).overlays ?? []) {
        for (const key of slot.keys) {
          const publicPath = slot.assetPathTemplate.replace("{key}", key);
          expect(exists(publicPath), `${template} ${slot.anatomy} ${publicPath}`).toBe(true);
        }
      }
    }
  });

  it("every master, plate, rider, badge and notch a walker face reads exists — every colour, family and switch", () => {
    const missing = new Set<string>();
    const asked = new Set<string>();
    for (const colors of IDENTITIES) {
      for (const family of FAMILIES) {
        for (const walkerFront of [true, false]) {
          // (ORI's creature fronts carry the spark; a walker front any family.)
          if (!walkerFront && family !== "spark") continue;
          for (const cost of ["{3}{G}", "{2}{W/U}{W/U}"]) {
            const card = transformCard(colors, family, walkerFront, cost);
            const faces = [frontPreviewData(card), backPreviewData(card)].filter((f): f is CardPreviewData => Boolean(f));
            expect(faces, `${colors.join("")} ${family}`).toHaveLength(2);
            for (const face of faces) {
              for (const p of pathsOf(face)) {
                if (!/m15pwdfc|dfcicon|m15pw\/|m15pwholostamp/.test(p)) continue;
                asked.add(p);
                if (!exists(p)) missing.add(`${face.frameStyle?.template}: ${p}`);
              }
            }
          }
        }
      }
    }
    expect([...missing].sort()).toEqual([]);
    // Not vacuous: each body's masters and the front's own shield were asked.
    for (const template of BODIES) {
      for (const key of ["w", "u", "b", "r", "g", "m"]) expect(asked, `${template}/${key}`).toContain(`/frames/${template}/${key}.png`);
    }
    for (const key of ["w", "u", "b", "r", "g", "m"]) expect(asked).toContain(`/frames/m15pwdfcfront/loyalty/${key}.png`);
    // …and every pair's master, shield and (on the front) notch (TODO 5.13g).
    for (const pair of ["wu", "wb", "ub", "ur", "br", "bg", "rg", "rw", "gw", "gu"]) {
      for (const template of BODIES) expect(asked, `${template}/${pair}`).toContain(`/frames/${template}/${pair}.png`);
      expect(asked).toContain(`/frames/m15pwdfcfront/loyalty/${pair}.png`);
      expect(asked).toContain(`/frames/m15pw/loyalty/${pair}.png`);
      expect(asked).toContain(`/frames/m15pwholostamp/${pair}.png`);
    }
    expect([...asked].some((p) => p.startsWith("/frames/dfcicon/spark/"))).toBe(true);
    expect(asked).toContain("/frames/dfcicon/planeswalker/print.png");
    expect([...asked].some((p) => p.startsWith("/frames/m15pwholostamp/"))).toBe(true);
  });
});
