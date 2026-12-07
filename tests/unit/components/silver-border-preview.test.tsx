// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FormProvider, useForm, useWatch } from "react-hook-form";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

import { CardPreview } from "@/components/cards/card-preview";
import { AnatomyPanel } from "@/components/creator/panels/anatomy-panel";
import { NEW_CARD_ANATOMY } from "@/lib/cards/anatomy";
import { silverBorderDataUrl } from "@/lib/cards/silver-border";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { FormValues } from "@/lib/creator/form-types";
import type { FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.78 in the browser: the PREVIEW draws the silver border from the same
// data: URL the bake draws — the crowned 2015 shape when the card draws its
// crown; the creator's Border row offers Silver where the frame draws it
// (Black | Silver on the 2015 frame, Black | White | Gold | Silver on the old
// frames); a gallery tile backs the picture with the silver (and, on the 2015
// frame, the black of its foot below). The bake: silver-border-bake.test.tsx.
// ---------------------------------------------------------------------------

afterEach(cleanup);

function preview(frameStyle: Record<string, unknown>, over: Record<string, unknown> = {}) {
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
      {...over}
    />,
  );
  return container;
}
const borderImg = (container: HTMLElement) => container.querySelector<HTMLImageElement>("[data-silver-border]");

describe("CardPreview — the silver border", () => {
  it.each(["retro", "modern", "m15", "m15artifact", "m15land"])("%s: one image, the bake's own bytes", (template) => {
    const img = borderImg(preview({ template, border: "silver" }));
    expect(img).not.toBeNull();
    expect(img!.getAttribute("src")).toBe(silverBorderDataUrl(getFrameProfile(template).silverBorder!));
    expect(img!.style.zIndex).toBe("5");
  });

  it("a legendary 2015 card with its crown drawn takes the crowned shape", () => {
    const img = borderImg(preview({ template: "m15", border: "silver", crown: true }, { supertype: "Legendary" }));
    expect(img!.getAttribute("src")).toBe(silverBorderDataUrl({ shape: "m15" }, false, true));
    cleanup();
    // …and its crown switched off, the plain one.
    const off = borderImg(preview({ template: "m15", border: "silver", crown: false }, { supertype: "Legendary" }));
    expect(off!.getAttribute("src")).toBe(silverBorderDataUrl({ shape: "m15" }));
  });

  it("nothing for a black-bordered card or a frame that declares no silver border", () => {
    for (const style of [{ template: "m15" }, { template: "m15", border: "white" }, { template: "m15borderless", border: "silver" }, { template: "agclassic", border: "silver" }]) {
      expect(borderImg(preview(style)), JSON.stringify(style)).toBeNull();
      cleanup();
    }
  });
});

function Harness({ template }: { template: string }) {
  const methods = useForm<FormValues>({
    defaultValues: {
      card_type: "creature",
      supertype: "",
      cost: "{2}{R}",
      color_identity: ["red"],
      frame_style: { template, ...NEW_CARD_ANATOMY } as FrameStyle,
      title: "",
      subtypes_text: "",
    } as Partial<FormValues> as FormValues,
  });
  const style = useWatch({ control: methods.control, name: "frame_style" });
  return (
    <FormProvider {...methods}>
      <AnatomyPanel which={["twoColor", "border"]} pairRow={false} />
      <output data-testid="style">{JSON.stringify(style)}</output>
    </FormProvider>
  );
}
const row = () => screen.queryByRole("radiogroup", { name: "Border" });

describe("the creator's Border row", () => {
  it.each([
    ["retro", ["Black", "White", "Gold", "Silver"]],
    ["modernland", ["Black", "White", "Gold", "Silver"]],
    ["m15", ["Black", "Silver"]],
    ["m15artifact", ["Black", "Silver"]],
    ["m15land", ["Black", "Silver"]],
  ])("%s: %j, Black on a new card", (template, chips) => {
    render(<Harness template={template} />);
    expect(within(row()!).getAllByRole("radio").map((r) => r.textContent)).toEqual(chips);
    expect(within(row()!).getByRole("radio", { name: "Black" }).getAttribute("aria-checked")).toBe("true");
    const help = document.getElementById(row()!.getAttribute("aria-describedby") ?? "");
    expect(help?.textContent).toMatch(/Un-sets printed it \(Unglued, Unhinged, Unstable, Unsanctioned\)/);
    fireEvent.click(within(row()!).getByRole("radio", { name: "Silver" }));
    expect(JSON.parse(screen.getByTestId("style").textContent ?? "{}").border).toBe("silver");
  });
});

describe("a gallery tile of a silver-bordered card", () => {
  it("sits on its silver — the 2015 frame's on silver over its black foot — the literals the module's silver", async () => {
    const { BakedCardThumbnail } = await import("@/components/cards/baked-card-thumbnail");
    const { SILVER_BORDER_HEX } = await import("@/lib/cards/silver-border");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.pipglyph.com");
    const base = "https://auth.pipglyph.com/storage/v1/object/public/card-renders/d0000000-0000-4000-a000-000000000002/c0000000-0000-4000-a000-000000000074";
    const tile = (frameStyle: Record<string, unknown>) => {
      const { container } = render(
        <BakedCardThumbnail renderedImageUrl={`${base}.png`} renderedThumbUrl={`${base}.thumb.webp`} title="Dawnwatch Lancer" previewData={{ title: "Dawnwatch Lancer", frameStyle } as never} />,
      );
      const img = container.querySelector("img");
      cleanup();
      return img?.className ?? "";
    };
    expect(tile({ template: "retro", border: "silver" })).toContain(`bg-[${SILVER_BORDER_HEX}]`);
    expect(tile({ template: "m15", border: "silver" })).toContain(`bg-[linear-gradient(${SILVER_BORDER_HEX}_50%,#101015_50%)]`);
    expect(tile({ template: "m15borderless", border: "silver" })).toContain("bg-[#101015]");
    vi.unstubAllEnvs();
    const source = readFileSync(join(process.cwd(), "lib/cards/card-border.ts"), "utf8");
    expect(source).toContain(`"bg-[${SILVER_BORDER_HEX}]"`);
    expect(source).toContain(`"bg-[linear-gradient(${SILVER_BORDER_HEX}_50%,#101015_50%)]"`);
  });
});
