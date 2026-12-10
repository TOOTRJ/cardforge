// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

import { CardPreview } from "@/components/cards/card-preview";
import { AnatomyPanel } from "@/components/creator/panels/anatomy-panel";
import { NEW_CARD_ANATOMY } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { whiteBorderDataUrl } from "@/lib/cards/white-border";
import type { FormValues } from "@/lib/creator/form-types";
import type { FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.30b in the browser — the bake's twin (white-border-1993-bake.test.tsx;
// in Chromium: the parity cases agclassic/r/creature-short@white and
// alphaland/g/land-short@white): on a white-bordered 1993 card the face's root
// is translated 0.4 cqw DOWN (6 px of a 1500 px card) and the border image,
// inside it, as far back UP — so the frame, the art and every line of text
// move and the border stays on the card's edge; the mark takes the dark flat
// ink. A black-bordered 1993 card, and every white card of another frame,
// draw no transform at all. The creator offers Black | White on the pair.
// ---------------------------------------------------------------------------

afterEach(cleanup);

function preview(frameStyle: Record<string, unknown>) {
  const { container } = render(
    <CardPreview
      title="Northern Paladin"
      cost="{2}"
      cardType="creature"
      subtypes={["Knight"]}
      colorIdentity={["white"]}
      rulesText="Vigilance"
      power="3"
      toughness="3"
      artistCredit="Douglas Shuler"
      frameStyle={frameStyle as FrameStyle}
      brandMark
    />,
  );
  return container;
}
/** The face's root: the absolute box every layer of the card is drawn in. */
const faceRoot = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-white-border]")?.parentElement ?? container.querySelector<HTMLElement>(".absolute.inset-0");

describe("CardPreview — the 1993 frame's white border", () => {
  it.each(["agclassic", "alphaland"])("%s: the face 0.4 cqw down, the border image (the bake's bytes) 0.4 cqw back up", (template) => {
    const container = preview({ template, border: "white" });
    const img = container.querySelector<HTMLImageElement>("[data-white-border]")!;
    expect(img.getAttribute("src")).toBe(whiteBorderDataUrl(getFrameProfile(template).whiteBorder!));
    expect(img.style.transform).toBe("translateY(-0.400cqw)");
    expect(img.style.zIndex).toBe("5");
    const root = img.parentElement!;
    expect(root.className).toBe("absolute inset-0");
    expect(root.style.transform).toBe("translateY(0.400cqw)");
  });

  it("the mark in the dark flat ink on the white; its light ink with its shadow on the black", () => {
    const white = preview({ template: "agclassic", border: "white" }).querySelector<HTMLElement>('[data-brand-mark="copyright"]')!;
    expect(white.style.color).toBe("#17120c");
    expect(white.style.textShadow).toBe("");
    cleanup();
    const black = preview({ template: "agclassic" }).querySelector<HTMLElement>('[data-brand-mark="copyright"]')!;
    expect(black.style.color.replace(/ /g, "")).toBe("rgba(255,255,255,0.82)");
    expect(black.style.textShadow).not.toBe("");
  });

  it("no move on a black-bordered 1993 card, or on another frame's white card: the face's root has no style, the border image no transform", () => {
    for (const style of [{ template: "agclassic" }, { template: "agclassic", border: "black" }, { template: "agclassic", border: "gold" }, { template: "retro", border: "white" }, { template: "modern", border: "white" }]) {
      const container = preview(style);
      const root = faceRoot(container)!;
      expect(root.className, JSON.stringify(style)).toBe("absolute inset-0");
      expect(root.getAttribute("style"), JSON.stringify(style)).toBeNull();
      const img = container.querySelector<HTMLImageElement>("[data-white-border]");
      if (img) expect(img.style.transform, JSON.stringify(style)).toBe("");
      cleanup();
    }
  });

  it("changes nothing else in the markup: the white card is the black card plus the border, the two translates and the mark's ink", () => {
    const strip = (html: string) =>
      html
        .replace(/<img[^>]*data-white-border[^>]*>/, "")
        .replace(/ style="transform: translateY\(0\.400cqw\);"/, "")
        .replace(/color: (#17120c|rgba\(255, ?255, ?255, ?0\.82\));( text-shadow: [^;"]*;)?/g, "MARK-INK;")
        .replace(/fill="(#17120c|rgba\(255,255,255,0\.82\))"/g, 'fill="MARK-INK"');
    const white = strip(preview({ template: "agclassic", border: "white" }).innerHTML);
    cleanup();
    const black = strip(preview({ template: "agclassic" }).innerHTML);
    expect(white).toBe(black);
  });
});

function Harness({ template }: { template: string }) {
  const methods = useForm<FormValues>({
    defaultValues: {
      card_type: template === "alphaland" ? "land" : "creature",
      supertype: "",
      cost: template === "alphaland" ? "" : "{2}{W}",
      color_identity: ["white"],
      frame_style: { template, ...NEW_CARD_ANATOMY } as FrameStyle,
      title: "",
      subtypes_text: "",
    } as Partial<FormValues> as FormValues,
  });
  return (
    <FormProvider {...methods}>
      <AnatomyPanel which={["border"]} stored={null} pairRow={false} />
    </FormProvider>
  );
}

describe("the creator's border row on the 1993 frame", () => {
  it.each(["agclassic", "alphaland"])("%s: Black | White, Black on a new card", (template) => {
    render(<Harness template={template} />);
    const row = screen.getByRole("radiogroup", { name: "Border" });
    expect(within(row).getAllByRole("radio").map((chip) => chip.textContent)).toEqual(["Black", "White"]);
    expect(within(row).getByRole("radio", { name: "Black" }).getAttribute("aria-checked")).toBe("true");
  });
});
