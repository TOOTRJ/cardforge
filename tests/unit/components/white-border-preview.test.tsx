// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm, useWatch } from "react-hook-form";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

import { CardPreview } from "@/components/cards/card-preview";
import { AnatomyPanel } from "@/components/creator/panels/anatomy-panel";
import { NEW_CARD_ANATOMY } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { whiteBorderDataUrl } from "@/lib/cards/white-border";
import type { FormValues } from "@/lib/creator/form-types";
import type { FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.30 in the browser: the PREVIEW draws the white border from the same
// data: URL the bake draws (lib/cards/white-border.ts — one image over the
// whole card, right after the frame, under every text layer), only for a
// card whose border says "white" on a frame that declares it; and the
// creator's border row (a switch until TODO 4.69 added Gold: now Black |
// White | Gold chips) — Black on a new card, shown only on those frames,
// writing "white" into the form (Black on a card that opened without the
// key takes it back out, #883's check H2). The bake half:
// tests/unit/render/white-border-bake.test.tsx; in Chromium at 750 and HD:
// the PR's parity run.
// ---------------------------------------------------------------------------

afterEach(cleanup);

function preview(frameStyle: Record<string, unknown>) {
  const { container } = render(
    <CardPreview
      title="Border Sentinel"
      cost="{2}{R}"
      cardType="creature"
      subtypes={["Soldier"]}
      colorIdentity={["red"]}
      rulesText="Vigilance"
      power="2"
      toughness="3"
      artistCredit="A. Painter"
      frameStyle={frameStyle as FrameStyle}
      brandMark
    />,
  );
  return container;
}

describe("CardPreview — the white border", () => {
  it.each(["retro", "modern"])("%s: one image over the whole card, the bake's own bytes, over the frame", (template) => {
    const container = preview({ template, border: "white" });
    const images = container.querySelectorAll<HTMLImageElement>("[data-white-border]");
    expect(images).toHaveLength(1);
    const img = images[0];
    expect(img.getAttribute("src")).toBe(whiteBorderDataUrl(getFrameProfile(template).whiteBorder!));
    expect(img.className).toContain("absolute");
    expect(img.className).toContain("inset-0");
    expect(img.style.zIndex).toBe("5");
    expect(img.getAttribute("aria-hidden")).toBe("true");
  });

  it("nothing for a black-bordered card, an unknown value, or a frame that declares no white border", () => {
    for (const style of [{ template: "modern" }, { template: "modern", border: "black" }, { template: "modern", border: "silver" }, { template: "m15", border: "white" }, { template: "alphatoken", border: "white" }]) {
      expect(preview(style).querySelector("[data-white-border]"), JSON.stringify(style)).toBeNull();
      cleanup();
    }
  });

  it("changes no text layer: the same footer, mark and name markup as the black-bordered card", () => {
    const strip = (html: string) => html.replace(/<img[^>]*data-white-border[^>]*>/, "");
    const white = strip(preview({ template: "modern", border: "white" }).innerHTML);
    cleanup();
    const black = preview({ template: "modern" }).innerHTML;
    expect(white).toBe(black);
  });
});

function Harness({ template, stored = false, border }: { template: string; stored?: boolean; border?: "white" }) {
  const frameStyle = (stored ? { template, ...(border ? { border } : {}) } : { template, ...NEW_CARD_ANATOMY }) as FrameStyle;
  const methods = useForm<FormValues>({
    defaultValues: {
      card_type: "creature",
      supertype: "",
      cost: "{2}{R}",
      color_identity: ["red"],
      frame_style: frameStyle,
      title: "",
      subtypes_text: "",
    } as Partial<FormValues> as FormValues,
  });
  const style = useWatch({ control: methods.control, name: "frame_style" });
  return (
    <FormProvider {...methods}>
      <AnatomyPanel which={["twoColor", "border"]} stored={stored ? { frameStyle, colorIdentity: ["red"] } : null} pairRow={false} />
      <output data-testid="style">{JSON.stringify(style)}</output>
    </FormProvider>
  );
}
const borderRow = () => screen.queryByRole("radiogroup", { name: "Border" });
const whiteChip = () => within(borderRow()!).getByRole("radio", { name: "White" });
const blackChip = () => within(borderRow()!).getByRole("radio", { name: "Black" });
const style = () => JSON.parse(screen.getByTestId("style").textContent ?? "{}") as Record<string, unknown>;

describe("the creator's border row", () => {
  it.each(["retro", "retroland", "modern", "modernland"])("%s: shown, BLACK on a new card, with plain copy and no hint", (template) => {
    render(<Harness template={template} />);
    expect(borderRow()).not.toBeNull();
    expect(whiteChip().getAttribute("aria-checked")).toBe("false");
    expect(blackChip().getAttribute("aria-checked")).toBe("true");
    expect("border" in style()).toBe(false);
    expect(screen.getByText(/as core sets printed until 2007/)).toBeTruthy();
    expect(screen.queryByTestId("anatomy-hint-border")).toBeNull();
  });

  it("White writes \"white\"; Black on a card that opened without the key takes it back out (#883's check, H2: no change)", () => {
    render(<Harness template="modern" />);
    fireEvent.click(whiteChip());
    expect(style().border).toBe("white");
    expect(whiteChip().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(blackChip());
    expect("border" in style()).toBe(false);
    expect(blackChip().getAttribute("aria-checked")).toBe("true");
    expect(whiteChip().getAttribute("aria-checked")).toBe("false");
  });

  it("a card that OPENED white, picked back to Black, holds \"black\" — the key that takes a stored white off (frameStyleWithPick keeps it)", () => {
    render(<Harness template="retro" stored border="white" />);
    fireEvent.click(blackChip());
    expect(style().border).toBe("black");
    expect(blackChip().getAttribute("aria-checked")).toBe("true");
    // …and the White chip, shown as picked again, is no write: "black" is
    // replaced only by a real pick.
    fireEvent.click(whiteChip());
    expect(style().border).toBe("white");
    fireEvent.click(whiteChip());
    expect(style().border).toBe("white");
  });

  it("the chip shown as picked writes nothing (#883's re-check: ChipGroup fires onChange for it too)", () => {
    // A colour the frame doesn't draw (a white printing landed on the 2015
    // frame keeps `border: "white"`): the row shows Black, and Black is no
    // write — the form keeps exactly what it held.
    render(<Harness template="m15" stored border="white" />);
    expect(blackChip().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(blackChip());
    expect(style().border).toBe("white");
  });

  it("a stored white-bordered card opens on White; a stored black one on Black, with no \"New:\" hint", () => {
    render(<Harness template="retro" stored border="white" />);
    expect(whiteChip().getAttribute("aria-checked")).toBe("true");
    cleanup();
    render(<Harness template="retro" stored />);
    expect(blackChip().getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByTestId("anatomy-hint-border")).toBeNull();
  });

  // (The 1993 pair offers Black | White since TODO 4.30b:
  // white-border-1993-preview.test.tsx.)
  it.each(["alphatoken", "m15borderless", "split"])("%s: not shown — the frame draws no white border", (template) => {
    render(<Harness template={template} />);
    expect(borderRow()).toBeNull();
  });
});

describe("a gallery tile of a white-bordered card", () => {
  it("sits on the card's own white, never on #101015 (no grey arc round the corners); every other tile is unchanged", async () => {
    const { BakedCardThumbnail } = await import("@/components/cards/baked-card-thumbnail");
    const { WHITE_BORDER_HEX } = await import("@/lib/cards/white-border");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.pipglyph.com");
    const base = "https://auth.pipglyph.com/storage/v1/object/public/card-renders/d0000000-0000-4000-a000-000000000002/c0000000-0000-4000-a000-000000000074";
    const tile = (frameStyle: Record<string, unknown>) => {
      const { container } = render(
        <BakedCardThumbnail renderedImageUrl={`${base}.png`} renderedThumbUrl={`${base}.thumb.webp`} title="Dawnwatch Lancer" previewData={{ title: "Dawnwatch Lancer", frameStyle } as never} />,
      );
      const img = container.querySelector("img:not([data-white-border])");
      cleanup();
      return img?.className ?? "";
    };
    const white = tile({ template: "modern", border: "white" });
    expect(WHITE_BORDER_HEX).toBe("#ececea");
    expect(white).toContain("bg-[#ececea]");
    expect(white).not.toContain("bg-[#101015]");
    for (const style of [{ template: "modern" }, { template: "modern", border: "black" }, { template: "m15", border: "white" }, {}]) {
      expect(tile(style), JSON.stringify(style)).toContain("bg-[#101015]");
    }
    vi.unstubAllEnvs();
  });
});
