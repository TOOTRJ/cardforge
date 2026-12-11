// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, render } from "@testing-library/react";
import { CardPreview, type CardPreviewData } from "@/components/cards/card-preview";
import { SLANT_DEG } from "@/lib/cards/styled-line";

// ---------------------------------------------------------------------------
// Italic text in the LIVE PREVIEW (the bake's twin, layout v81): a styled
// name and type line drawn as runs, the styled ones slanted by the ONE
// constant; the nickname plate's name with an upright span; the rules'
// spans italic; a flagged card's stars as typed; the stars never drawn; and
// a card without markup rendered byte for byte as before (no runs at all).
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

function card(over: Partial<CardPreviewData> = {}): CardPreviewData {
  return {
    title: "Grizzly Bears",
    cost: "{1}{G}",
    cardType: "creature",
    supertype: "Legendary",
    subtypes: ["Bear", "Warrior"],
    rarity: "common",
    colorIdentity: ["green"],
    power: "2",
    toughness: "2",
    rulesText: "Flying",
    frameStyle: { template: "m15", finish: "regular" },
    brandMark: true,
    ...over,
  };
}

const markup = (over: Partial<CardPreviewData> = {}) => renderToStaticMarkup(<CardPreview {...card(over)} />);

describe("the styled name and type line", () => {
  it("draw as runs, the styled ones slanted — and never a star", () => {
    const { container } = render(<CardPreview {...card({ titleMarkup: "*Grizzly* Bears", printedTypes: "*Legendary* Creature", printedSubtypes: "Bear *Warrior*" })} />);
    const styled = Array.from(container.querySelectorAll<HTMLElement>('[data-styled-run="styled"]'));
    expect(styled.map((el) => el.textContent?.replace(/ /g, " "))).toEqual(["Grizzly", "Legendary", "Warrior"]);
    for (const el of styled) expect(el.style.transform).toBe(`skewX(-${SLANT_DEG}deg)`);
    const plainRuns = Array.from(container.querySelectorAll<HTMLElement>('[data-styled-run="plain"]'));
    for (const el of plainRuns) expect(el.style.transform).toBe("");
    expect(container.textContent).not.toContain("*");
  });

  it("a stale twin is drawn as the plain words", () => {
    const { container } = render(<CardPreview {...card({ titleMarkup: "*Grizzly* Bear", printedSubtypes: "*Elf* Warrior" })} />);
    expect(container.querySelector("[data-styled-line]")).toBeNull();
  });

  it("a card without markup renders exactly as before: no runs", () => {
    const plain = markup();
    expect(plain).not.toContain("data-styled-line");
    // The twins' keys absent or null change nothing.
    expect(markup({ titleMarkup: null, printedSubtypes: null })).toBe(plain);
  });
});

describe("the nickname plate's italic name", () => {
  it("sets a styled span upright (MPlantin roman), the rest italic", () => {
    const { container } = render(<CardPreview {...card({ nickname: "Ursa Major", titleMarkup: "*Grizzly* Bears" })} />);
    const plate = container.querySelector("[data-nickname-line]")!;
    const runs = Array.from(plate.querySelectorAll<HTMLElement>("[data-styled-run]"));
    expect(runs.map((el) => [el.textContent, el.style.fontStyle])).toEqual([
      ["Grizzly", "normal"],
      ["Bears", "italic"],
    ]);
    // The title bar prints the nickname, plain.
    expect(container.textContent?.replace(/\u00a0/g, " ")).toContain("Ursa Major");
  });
});

describe("the rules", () => {
  it("draws a span italic and a flagged card's stars as typed", () => {
    const italic = render(<CardPreview {...card({ rulesText: "Flying, *vigilance*" })} />).container;
    expect(italic.textContent).not.toContain("*vigilance*");
    cleanup();
    const flagged = render(<CardPreview {...card({ rulesText: "Flying, *vigilance*", frameStyle: { template: "m15", finish: "regular", markup: "literal" } })} />).container;
    expect(flagged.textContent).toContain("*vigilance*");
  });
});
