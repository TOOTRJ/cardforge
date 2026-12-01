// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CardPreview, type CardPreviewData } from "@/components/cards/card-preview";
import { shownFaceIsLandscape } from "@/lib/cards/card-orientation";

// ---------------------------------------------------------------------------
// The card page's Rotate toggle (owner 2026-11-30) is offered while the face
// the live preview SHOWS is landscape — never read from the URL alone
// (`?face=back` on a card with no back shows the front). shownFaceIsLandscape
// restates CardPreview's own showFlip / swapsShape as a pure answer; this
// holds the two together on the REAL preview: the box it draws (7:5 or 5:7)
// for every kind of back, on both faces.
// ---------------------------------------------------------------------------

afterEach(cleanup);

const CASES: Array<[string, CardPreviewData]> = [
  ["split (a two-part frame: never flips)", { title: "Fire // Ice", cardType: "instant", frameStyle: { template: "split" } } as CardPreviewData],
  ["battle with no back", { title: "Invasion", cardType: "battle", frameStyle: { template: "battle" } } as CardPreviewData],
  [
    "battle with its own back (a portrait body, TODO 5.5)",
    {
      title: "Invasion",
      cardType: "battle",
      frameStyle: { template: "battle" },
      backFace: { title: "Sieged", card_type: "creature", frame_style: { template: "m15dfcback" }, color_identity: ["green"] },
    } as unknown as CardPreviewData,
  ],
  [
    "battle with a LEGACY back (no body: drawn in the front's box)",
    { title: "Invasion", cardType: "battle", frameStyle: { template: "battle" }, backFace: { title: "Old back" } } as unknown as CardPreviewData,
  ],
  ["a portrait card", { title: "Bolt", cardType: "instant", frameStyle: { template: "m15" } } as CardPreviewData],
  [
    "a portrait transform card",
    {
      title: "Village Elder",
      cardType: "creature",
      frameStyle: { template: "m15dfcfront" },
      backFace: { title: "Elder Wolf", card_type: "creature", frame_style: { template: "m15dfcback" }, color_identity: ["green"] },
    } as unknown as CardPreviewData,
  ],
];

describe("shownFaceIsLandscape agrees with the box CardPreview draws", () => {
  it.each(CASES.flatMap(([name, card]) => (["front", "back"] as const).map((face) => [`${name}, ${face}`, card, face] as const)))(
    "%s",
    (_name, card, face) => {
      const { container } = render(<CardPreview {...card} face={face} onFaceChange={() => {}} />);
      const root = container.firstElementChild!;
      const drawnLandscape = root.classList.contains("aspect-[7/5]");
      expect(root.classList.contains(drawnLandscape ? "aspect-[7/5]" : "aspect-[5/7]")).toBe(true);
      expect(shownFaceIsLandscape(card, face)).toBe(drawnLandscape);
    },
  );

  it("the cases cover both answers on the back face", () => {
    const backs = CASES.map(([, card]) => shownFaceIsLandscape(card, "back"));
    expect(backs).toContain(true);
    expect(backs).toContain(false);
  });
});
