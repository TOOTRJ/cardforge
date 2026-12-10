import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CardPreviewData } from "@/components/cards/card-preview";
import { frameColorKeysFor, webpVariant } from "@/components/cards/frame-layer";
import { backPreviewData, frontPreviewData } from "@/lib/cards/faces";
import { getFrameProfile } from "@/lib/cards/template-layout";
import manifestJson from "@/lib/frames/frame-manifest.json";
import { frameAssetPath } from "@/lib/render/card-frames";
import { frameAssetPathsFor } from "@/lib/render/card-image";
import type { ColorIdentity, FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 5.13c: every master, plate and overlay the modal walker bodies can ask
// for EXISTS — in the frames manifest (the bucket) or in public/ (git). A
// profile that spreads another's could inherit a piece it has no object for
// (#892 gave m15pw's PROFILES entry the two-colour PAIRS — `twoColorMasters`
// and `pairPlates`, its own `<pair>` masters and shields; a body that
// declared them without building them would bake a transparent pixel or
// fail). So: the bodies declare their OWN split pairs (TODO 5.13g: built
// and published — `<template>/<pair>`, the shield m15pw's pair shield), no
// crown and no stamp, and every
// path a render of them names — the masters both renderers draw (PNG and
// the preview's WebP), what the bake preloads (frameAssetPathsFor: the
// loyalty shield, the strip rider, the badges) — over every colour and pair
// of colours, every switch a card may carry, both faces and every other
// face's colour, is one the manifest or public/ holds.
// ---------------------------------------------------------------------------

const files = (manifestJson as { files: Record<string, unknown> }).files;
const exists = (publicPath: string) => {
  const rel = publicPath.replace(/^\//, "").replace(/^frames\//, "");
  return rel in files || fs.existsSync(path.join(process.cwd(), "public", publicPath.replace(/^\//, "")));
};

const WALKERS = ["m15pwmdfcfront", "m15pwmdfcback"] as const;
const COLOURS: ColorIdentity[] = ["white", "blue", "black", "red", "green"];
const IDENTITIES: ColorIdentity[][] = [
  [],
  ...COLOURS.map((c) => [c]),
  ...COLOURS.flatMap((a, i) => COLOURS.slice(i + 1).map((b) => [a, b])),
  ["white", "blue", "black"],
];
const STYLES: Partial<FrameStyle>[] = [
  {},
  { twoColor: true },
  { crown: true },
  { stamp: "oval" },
  { stamp: "auto" },
  { stamp: "triangle" },
  { collector: "2023" },
  { collector: "2015", star: true },
  { finish: "foil" },
  { finish: "etched" },
  { twoColor: true, crown: true, stamp: "oval", collector: "2015" },
] as Partial<FrameStyle>[];
/** The other face's type and colours (the strip rider's key: a colour, gold,
 *  the land grey, the artifact silver, colourless). */
const OTHER_FACES: { card_type: string; colors: ColorIdentity[] }[] = [
  ...COLOURS.map((c) => ({ card_type: "creature", colors: [c] })),
  { card_type: "creature", colors: ["white", "blue"] },
  { card_type: "land", colors: [] },
  { card_type: "artifact", colors: [] },
  { card_type: "instant", colors: [] },
];

function walkerCard(template: string, colors: ColorIdentity[], style: Partial<FrameStyle>, other: { card_type: string; colors: ColorIdentity[] }): CardPreviewData {
  const walker = {
    title: "Rowan, Scholar of Sparks",
    cost: "{2}{R}",
    cardType: "planeswalker",
    supertype: "Legendary",
    subtypes: ["Rowan"],
    rarity: "mythic",
    colorIdentity: colors,
    rulesText: "Static ability.\n+1: Draw a card.\n0: Scry 1.\n−4: You get an emblem.",
    loyalty: "2",
  };
  const otherFace = {
    title: "Mila, Crafty Companion",
    cost: other.card_type === "land" ? null : "{1}{W}",
    card_type: other.card_type,
    supertype: "",
    subtypes: [],
    rules_text: "Flying",
    power: other.card_type === "creature" ? "2" : null,
    toughness: other.card_type === "creature" ? "3" : null,
    color_identity: other.colors,
  };
  const base = { artUrl: null, artPosition: {}, flavorText: null, artistCredit: "A. Artist", setIconUrl: null, setIconCode: null, faceContent: null, watermark: null, power: null, toughness: null, defense: null };
  if (template === "m15pwmdfcfront") {
    return frontPreviewData({
      ...base,
      ...walker,
      frameStyle: { template, finish: "regular", ...style },
      backFace: { ...otherFace, frame_style: { template: "m15mdfcback" } },
    } as unknown as CardPreviewData);
  }
  return backPreviewData({
    ...base,
    title: otherFace.title,
    cost: otherFace.cost,
    cardType: otherFace.card_type,
    supertype: "",
    subtypes: [],
    rarity: "mythic",
    colorIdentity: other.colors,
    rulesText: otherFace.rules_text,
    power: otherFace.power,
    toughness: otherFace.toughness,
    loyalty: null,
    frameStyle: { template: "m15mdfcfront", finish: "regular", ...style },
    backFace: {
      title: walker.title,
      cost: walker.cost,
      card_type: walker.cardType,
      supertype: walker.supertype,
      subtypes: walker.subtypes,
      rules_text: walker.rulesText,
      loyalty: walker.loyalty,
      color_identity: colors,
      frame_style: { template, ...style },
    },
  } as unknown as CardPreviewData)!;
}

describe("the modal walker bodies ask only for objects that exist (TODO 5.13c)", () => {
  it("declare the split pairs and their plates (TODO 5.13g), no crown and no stamp", () => {
    for (const t of WALKERS) {
      const p = getFrameProfile(t);
      expect(p.twoColorMasters, t).toEqual(["split"]);
      expect(p.pairPlates, t).toBe(true);
      expect(p.twoColorSplit, t).toBeUndefined();
      expect((p.overlays ?? []).map((o) => o.anatomy), t).toEqual(["mdfcStrip"]);
    }
    // (m15pw's entry has them since #892 — the bodies spread its PROFILE,
    // never its entry.)
    expect(getFrameProfile("m15pw").twoColorMasters).toEqual(["split", "hybrid"]);
  });

  it("every master (PNG + WebP), plate, badge and rider a render names is in the manifest or public/", () => {
    const missing = new Set<string>();
    const checked = new Set<string>();
    let renders = 0;
    for (const t of WALKERS) {
      for (const colors of IDENTITIES) {
        for (const style of STYLES) {
          for (const other of OTHER_FACES) {
            const card = walkerCard(t, colors, style, other);
            expect(card.frameStyle?.template, t).toBe(t);
            const layout = getFrameProfile(t);
            const masters = frameColorKeysFor(layout, card.colorIdentity as ColorIdentity[], card, card.frameStyle as never).map((key) => frameAssetPath(t, key));
            for (const p of [...masters, ...masters.map(webpVariant), ...frameAssetPathsFor(card)]) {
              checked.add(p);
              if (!exists(p)) missing.add(p);
            }
            renders += 1;
          }
        }
      }
    }
    expect(renders).toBeGreaterThan(500);
    // Not vacuous: the masters of every key, the loyalty shields, the strip
    // riders of both faces and the badges were all asked for.
    const all = [...checked];
    for (const t of WALKERS) for (const k of ["w", "u", "b", "r", "g", "m", "c"]) expect(checked, `${t}/${k}`).toContain(`/frames/${t}/${k}.png`);
    expect(all.filter((p) => p.includes("/loyalty/")).length).toBeGreaterThanOrEqual(7);
    expect(all.some((p) => p.startsWith("/frames/m15mdfcfront/strip/"))).toBe(true);
    expect(all.some((p) => p.startsWith("/frames/m15mdfcback/strip/"))).toBe(true);
    expect([...missing].sort()).toEqual([]);
  });
});
