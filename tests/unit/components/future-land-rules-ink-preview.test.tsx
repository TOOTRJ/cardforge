// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CardPreview, type CardPreviewData } from "@/components/cards/card-preview";
import { getFrameProfile, rulesInkHex } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// The futureshifted land's pairs (TODO 4.15b): the RULES ink follows the
// pair's box — white on the dark boxes (FUT #175 Graven Cairns, #176 Grove,
// #179 River of Tears), dark on the light ones (#177 Horizon Canopy, #178
// Nimbus Maze) — through `rules.inkByColorKey`, which both renderers read
// with rulesInkHex. The bake's half is tests/unit/render/future-followups-
// bake.test.tsx; this is the preview's (CardPreview's main rules box).
// ---------------------------------------------------------------------------

const land = (colorIdentity: string[], twoColor = true): CardPreviewData =>
  ({
    title: "Probe Grove",
    cost: null,
    cardType: "land",
    subtypes: [],
    colorIdentity,
    rulesText: "{T}: Add one mana of either color.",
    flavorText: null,
    power: null,
    toughness: null,
    frameStyle: { template: "futureland", finish: "regular", ...(twoColor ? { twoColor: true } : {}) },
  }) as unknown as CardPreviewData;

/** The main rules box's inline `color`, as written. */
function rulesColor(data: CardPreviewData): string {
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<CardPreview {...data} />), "text/html");
  const box = doc.querySelector('[data-testid="rules-box"]');
  expect(box, "a rules box").not.toBeNull();
  return /(?:^|;)\s*color:\s*([^;]+)/.exec(box!.getAttribute("style") ?? "")?.[1].trim() ?? "";
}

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};
const norm = (css: string) => (css.startsWith("#") ? rgb(css) : css.replace(/\s+/g, " "));

describe("the futureshifted land's rules ink in the PREVIEW (rulesInkHex)", () => {
  const profile = getFrameProfile("futureland");
  const light = rulesInkHex(profile.rules, "ub");
  const dark = profile.rules.colorHex;

  it("prints white on the dark pairs' box", () => {
    expect(light).not.toBe(dark);
    expect(norm(rulesColor(land(["blue", "black"])))).toBe(norm(light));
    expect(norm(rulesColor(land(["red", "green"])))).toBe(norm(light));
  });

  it("prints dark on the light pairs' box, on the plain land and with the switch off", () => {
    expect(norm(rulesColor(land(["white", "blue"])))).toBe(norm(dark));
    expect(norm(rulesColor(land(["green", "white"])))).toBe(norm(dark));
    expect(norm(rulesColor(land(["colorless"], false)))).toBe(norm(dark));
    // The switch off: the gold `m` (the plain land) — its box is light.
    expect(norm(rulesColor(land(["blue", "black"], false)))).toBe(norm(dark));
  });
});
