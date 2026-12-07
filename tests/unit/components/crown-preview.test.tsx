// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CardPreview, type CardPreviewData } from "@/components/cards/card-preview";
import { frameMasterKey, frameOverlayImageUrl, pickFrameColorKey } from "@/components/cards/frame-layer";
import { resolveFrameOverlays } from "@/lib/cards/anatomy";
import { EXTENDED_CROWN, M15_CROWN, getFrameProfile } from "@/lib/cards/template-layout";
import type { ColorIdentity } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.6a — the legendary crown in the LIVE PREVIEW on the real profiles,
// held to what the bake draws (tests/unit/render/crown-bake.test.tsx): for
// every parity case the preview paints the same band (the WebP twin of the
// bake's PNG), keyed the same, over the same rect — the top 410 / 2100 of
// the card — right after the frame master and under every text layer, and
// inside both finish masks; nothing at all where the bake draws nothing.
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Kesh, Emberforge Warden",
    cost: "{2}{W}",
    cardType: "creature",
    supertype: "Legendary",
    subtypes: ["Dwarf"],
    colorIdentity: ["white"],
    power: "3",
    toughness: "4",
    frameStyle: { template: "m15", finish: "regular", crown: true },
    brandMark: false,
    ...over,
  };
}

/** What the bake draws for `data` (the same rule: resolveFrameOverlays). */
function bakeOverlays(data: CardPreviewData) {
  const colors = data.colorIdentity as ColorIdentity[] | undefined;
  return resolveFrameOverlays(getFrameProfile(data.frameStyle?.template), data.frameStyle, {
    colors,
    cost: data.cost,
    cardType: data.cardType,
    supertype: data.supertype,
    colorKey: pickFrameColorKey(colors),
  });
}

const overlaysOf = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("[data-frame-overlay]")];

const cases: Array<[string, Partial<CardPreviewData>, string]> = [
  ["mono white", {}, "w"],
  ["three colours: gold", { colorIdentity: ["white", "blue", "black"], cost: "{W}{U}{B}" }, "m"],
  ["a pair, drawn gold", { colorIdentity: ["white", "blue"], cost: "{1}{W}{U}" }, "m"],
  ["colourless m15: the see-through grey", { colorIdentity: ["colorless"], cost: "{10}" }, "c"],
  ["colourless artifact: silver", { cardType: "artifact", colorIdentity: ["colorless"], cost: "{5}", frameStyle: { template: "m15artifact", crown: true } }, "a"],
  ["blue artifact: its colour", { cardType: "artifact", colorIdentity: ["blue"], cost: "{1}{U}", frameStyle: { template: "m15artifact", crown: true } }, "u"],
  ["white land: its colour", { cardType: "land", cost: null, colorIdentity: ["white"], frameStyle: { template: "m15land", crown: true } }, "w"],
  ["colourless land: the land grey", { cardType: "land", cost: null, colorIdentity: ["colorless"], frameStyle: { template: "m15land", crown: true } }, "l"],
  // TODO 4.6f (wave 2c): the snow frames share the STANDARD band — a
  // colourless snow card's master is CC's snow artifact frame (the silver
  // crown), a colourless snow land's the land grey; a snow pair with the
  // two-colour switch on wears the split band over its white-bar pair.
  ["blue snow creature (J22 #12): its colour", { colorIdentity: ["blue"], cost: "{3}{U}{U}", supertype: "Legendary Snow", frameStyle: { template: "m15snow", crown: true } }, "u"],
  ["colourless snow artifact: silver", { cardType: "artifact", colorIdentity: ["colorless"], cost: "{3}", supertype: "Legendary Snow", frameStyle: { template: "m15snow", crown: true } }, "a"],
  ["a snow pair, drawn gold", { colorIdentity: ["blue", "black"], cost: "{3}{U}{B}", supertype: "Legendary Snow", frameStyle: { template: "m15snow", crown: true } }, "m"],
  ["a snow pair with the two-colour switch on (KHM #224): the split band", { colorIdentity: ["blue", "black"], cost: "{3}{U}{B}", supertype: "Legendary Snow", frameStyle: { template: "m15snow", crown: true, twoColor: true } }, "ub"],
  ["colourless snow land (DMR #244): the land grey", { cardType: "land", cost: null, colorIdentity: ["colorless"], supertype: "Legendary Snow", frameStyle: { template: "m15snowland", crown: true } }, "l"],
];

describe("the preview draws the bake's crown", () => {
  it.each(cases)("%s → the %s band, the bake's file and rect", (_label, over, key) => {
    const data = card(over);
    const [bake] = bakeOverlays(data);
    expect(bake).toMatchObject({ anatomy: "crown", key, path: `/frames/m15crown/${key}.png` });
    const { container } = render(<CardPreview {...data} />);
    const [crown, ...rest] = overlaysOf(container);
    expect(rest).toHaveLength(0);
    expect(crown.dataset.overlayKey).toBe(key);
    // The WebP twin of the PNG the bake reads (frameUrl: the bucket object).
    expect(crown.style.backgroundImage).toContain(frameOverlayImageUrl(bake.path));
    expect(frameOverlayImageUrl(bake.path)).toContain(`m15crown/${key}.`);
    // The same rect as the bake: the top 410 / 2100 of the card, full width.
    expect(crown.style.top).toBe("0%");
    expect(crown.style.left).toBe("0%");
    expect(crown.style.width).toBe("100%");
    expect(parseFloat(crown.style.height)).toBeCloseTo(M15_CROWN.rect.heightPct, 6);
    expect(bake.rect).toEqual(M15_CROWN.rect);
    // Right after the frame master, at its z-index: over it, under the text.
    const layer = crown.parentElement!;
    expect(container.querySelector("[data-frame-key]")!.nextElementSibling).toBe(layer);
    expect(layer.style.zIndex).toBe("5");
  });

  // TODO 4.6f (wave 2b): the extended-art frame's band — CC's floating
  // crown, 1500 × 260, over rows 0–259 of the card (CC's bounds: the
  // masters are CC's extended frames since layout v58).
  it.each([
    ["white", { frameStyle: { template: "extendedart", crown: true } }, "w"],
    ["three colours: gold", { colorIdentity: ["white", "blue", "black"], cost: "{W}{U}{B}", frameStyle: { template: "extendedart", crown: true } }, "m"],
    ["a pair, two-colour off: gold", { colorIdentity: ["white", "blue"], cost: "{1}{W}{U}", frameStyle: { template: "extendedart", crown: true } }, "m"],
    ["a pair, two-colour on: the split crown (4.7 follow-up)", { colorIdentity: ["white", "blue"], cost: "{1}{W}{U}", frameStyle: { template: "extendedart", crown: true, twoColor: true } }, "wu"],
    ["a colourless artifact: the grey C crown (owner Round 67)", { colorIdentity: ["colorless"], cost: "{3}", cardType: "artifact", power: null, toughness: null, frameStyle: { template: "extendedart", crown: true } }, "c"],
    ["colourless: the grey crown", { colorIdentity: ["colorless"], cost: "{10}", frameStyle: { template: "extendedart", crown: true } }, "c"],
  ] as Array<[string, Partial<CardPreviewData>, string]>)("extended art, %s → the %s band at the extended-art slot", (_label, over, key) => {
    const data = card(over);
    const [bake] = bakeOverlays(data);
    expect(bake).toMatchObject({ anatomy: "crown", key, path: `/frames/extendedcrown/${key}.png`, rect: EXTENDED_CROWN.rect });
    const { container } = render(<CardPreview {...data} />);
    const [crown, ...rest] = overlaysOf(container);
    expect(rest).toHaveLength(0);
    expect(crown.dataset.overlayKey).toBe(key);
    expect(crown.style.backgroundImage).toContain(frameOverlayImageUrl(bake.path));
    expect(parseFloat(crown.style.top)).toBeCloseTo(0, 6);
    expect(parseFloat(crown.style.height)).toBeCloseTo((260 / 2100) * 100, 6);
    expect(container.querySelector("[data-frame-key]")!.nextElementSibling).toBe(crown.parentElement);
    cleanup();
  });

  it("draws nothing where the bake draws nothing: absent, off, not Legendary, a planeswalker, a token, a frame without the crown", () => {
    for (const data of [
      card({ frameStyle: { template: "m15" } }),
      card({ frameStyle: { template: "m15", crown: false } }),
      card({ supertype: null }),
      card({ cardType: "planeswalker", loyalty: "3", frameStyle: { template: "m15pw", crown: true } }),
      // (A token on m15: that crown is no token's. The arch draws a token's
      // own gold crown since TODO 4.53b — arch-token-crown-preview.test.tsx.)
      card({ cardType: "token", frameStyle: { template: "m15", crown: true } }),
      card({ frameStyle: { template: "m15devoid", crown: true } }),
      card({ frameStyle: { template: "m15borderlessland", crown: true } }),
    ]) {
      expect(bakeOverlays(data), JSON.stringify(data.frameStyle)).toEqual([]);
      const { container } = render(<CardPreview {...data} />);
      expect(container.querySelector("[data-frame-overlays]"), JSON.stringify(data.frameStyle)).toBeNull();
      cleanup();
    }
  });

  // TODO 4.6f (wave 2a): on the borderless frames the crown is no band but
  // the master's crowned twin (`<key>-legendary`, FrameProfile.crownMasters)
  // — the preview paints that master, the bake's frameMasterKey, with no
  // overlay element at all; off, absent or not Legendary paints the plain one.
  it.each([
    ["mono black", { colorIdentity: ["black"], cost: "{1}{B}{B}", frameStyle: { template: "m15borderless", crown: true } }, "b-legendary"],
    ["colourless: the see-through frame's twin", { colorIdentity: ["colorless"], cost: "{10}", frameStyle: { template: "m15borderless", crown: true } }, "c-legendary"],
    ["three colours: gold", { colorIdentity: ["white", "blue", "black"], cost: "{W}{U}{B}", frameStyle: { template: "m15borderless", crown: true } }, "m-legendary"],
    ["a pair drawn gold", { colorIdentity: ["white", "blue"], cost: "{1}{W}{U}", frameStyle: { template: "m15borderless", crown: true } }, "m-legendary"],
    ["a pair drawn as its pair: the split pinline and crown", { colorIdentity: ["white", "blue"], cost: "{1}{W}{U}", frameStyle: { template: "m15borderless", crown: true, twoColor: true } }, "wu-legendary"],
    ["a hybrid pair: the grey-barred dress and its crown", { colorIdentity: ["white", "blue"], cost: "{W/U}{W/U}", frameStyle: { template: "m15borderless", crown: true, twoColor: true } }, "wu-h-legendary"],
    ["a colourless artifact on the artifact dress", { cardType: "artifact", colorIdentity: ["colorless"], cost: "{3}", frameStyle: { template: "m15borderlessartifact", crown: true } }, "c-legendary"],
  ] as Array<[string, Partial<CardPreviewData>, string]>)("borderless, %s → the %s master, no overlay", (_label, over, key) => {
    const data = card(over);
    const profile = getFrameProfile(data.frameStyle?.template);
    const colors = data.colorIdentity as ColorIdentity[] | undefined;
    expect(frameMasterKey(profile, colors, data, data.frameStyle)).toBe(key);
    expect(bakeOverlays(data)).toEqual([]);
    const { container } = render(<CardPreview {...data} />);
    const frame = container.querySelector<HTMLElement>("[data-frame-key]")!;
    expect(frame.dataset.frameKey).toBe(key);
    expect(frame.style.backgroundImage).toContain(`${data.frameStyle?.template}/${key}.`);
    expect(container.querySelector("[data-frame-overlays]")).toBeNull();
    // Off, absent, or not Legendary: the plain master.
    for (const plain of [
      { ...data, frameStyle: { ...data.frameStyle, crown: false } },
      { ...data, frameStyle: { ...data.frameStyle, crown: undefined } },
      { ...data, supertype: null },
    ]) {
      expect(frameMasterKey(profile, colors, plain, plain.frameStyle)).toBe(key.replace(/-legendary$/, ""));
    }
    cleanup();
  });

  it.each(["foil", "etched"] as const)("%s: the finish's mask holds the crown band over the bake's rect", (finish) => {
    const { container } = render(<CardPreview {...card({ frameStyle: { template: "m15", finish, crown: true } })} />);
    const band = [...container.querySelector("mask")!.querySelectorAll("image")].at(-1)!;
    expect(band.getAttribute("href")).toContain("m15crown/w.");
    expect(Number(band.getAttribute("width"))).toBe(1500);
    expect(Number(band.getAttribute("height"))).toBeCloseTo(410, 1);
  });
});
