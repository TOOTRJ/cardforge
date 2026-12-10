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
import { goldBorderDataUrl } from "@/lib/cards/gold-border";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { FormValues } from "@/lib/creator/form-types";
import type { FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.69 in the browser: the PREVIEW draws the gold border from the same
// data: URL the bake draws (lib/cards/gold-border.ts — one image over the
// whole card, right after the frame, under every text layer), only for a
// card whose border says "gold" on a frame that declares it; the creator's
// border row — Black | White | Gold, one tab stop, BLACK on a new card,
// shown only on those frames; and a gallery tile backed with the gold. The
// bake half: tests/unit/render/gold-border-bake.test.tsx; in Chromium at
// 750 and HD: tests/parity (retro/r/creature-short@gold).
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

describe("CardPreview — the gold border", () => {
  it.each(["retro", "retroland", "modern", "modernland"])("%s: one image over the whole card, the bake's own bytes, over the frame", (template) => {
    const container = preview({ template, border: "gold" });
    const images = container.querySelectorAll<HTMLImageElement>("[data-gold-border]");
    expect(images).toHaveLength(1);
    expect(container.querySelector("[data-white-border]")).toBeNull();
    const img = images[0];
    expect(img.getAttribute("src")).toBe(goldBorderDataUrl(getFrameProfile(template).goldBorder!));
    expect(img.className).toContain("absolute");
    expect(img.className).toContain("inset-0");
    expect(img.style.zIndex).toBe("5");
    expect(img.getAttribute("aria-hidden")).toBe("true");
  });

  it("nothing for a black-bordered card, a stray value, or a frame that declares no gold border", () => {
    for (const style of [{ template: "retro" }, { template: "retro", border: "black" }, { template: "retro", border: "Gold" }, { template: "m15", border: "gold" }, { template: "agclassic", border: "gold" }, { template: "retroreprint", border: "gold" }]) {
      expect(preview(style).querySelector("[data-gold-border]"), JSON.stringify(style)).toBeNull();
      cleanup();
    }
  });

  it("changes no text layer: the same markup as the black-bordered card but the one image", () => {
    const strip = (html: string) => html.replace(/<img[^>]*data-gold-border[^>]*>/, "");
    const gold = strip(preview({ template: "retro", border: "gold" }).innerHTML);
    cleanup();
    expect(gold).toBe(preview({ template: "retro" }).innerHTML);
  });
});

function Harness({ template, stored = false, border }: { template: string; stored?: boolean; border?: "white" | "gold" }) {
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
const chip = (name: string) => within(borderRow()!).getByRole("radio", { name });
const style = () => JSON.parse(screen.getByTestId("style").textContent ?? "{}") as Record<string, unknown>;

describe("the creator's border row", () => {
  it.each(["retro", "retroland", "modern", "modernland"])("%s: Black | White | Gold, BLACK on a new card, described by its help", (template) => {
    render(<Harness template={template} />);
    const row = borderRow();
    expect(row).not.toBeNull();
    // (…and Silver since TODO 4.78.)
    expect(within(row!).getAllByRole("radio").map((r) => r.textContent).slice(0, 3)).toEqual(["Black", "White", "Gold"]);
    expect(chip("Black").getAttribute("aria-checked")).toBe("true");
    expect(chip("Gold").getAttribute("aria-checked")).toBe("false");
    expect("border" in style()).toBe(false);
    const help = document.getElementById(row!.getAttribute("aria-describedby") ?? "");
    expect(help?.textContent).toMatch(/World Championship decks/);
    expect(help?.textContent).toMatch(/core sets printed until 2007/);
    // No role on the wrapper (FieldGroup's `control` shape): the radiogroup
    // is the one control named for the field, and no switch is left.
    expect(row!.closest("[data-anatomy='border']")?.getAttribute("role")).toBeNull();
    expect(screen.queryByRole("switch", { name: /border/i })).toBeNull();
  });

  it("is ONE tab stop: the picked chip; the arrows move the focus and never pick; Space / Enter (a click) picks", () => {
    render(<Harness template="retro" />);
    const tabStops = within(borderRow()!).getAllByRole("radio").filter((r) => r.tabIndex !== -1);
    expect(tabStops.map((r) => r.textContent)).toEqual(["Black"]);
    chip("Black").focus();
    fireEvent.keyDown(chip("Black"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(chip("White"));
    fireEvent.keyDown(chip("White"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(chip("Gold"));
    expect("border" in style()).toBe(false);
    fireEvent.click(chip("Gold"));
    expect(style().border).toBe("gold");
    expect(chip("Gold").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(chip("White"));
    expect(style().border).toBe("white");
    // Black on a new card (no border key) takes the key back out: re-picking
    // the card's own border is no change (#883's check, H2).
    fireEvent.click(chip("Black"));
    expect("border" in style()).toBe(false);
    expect(chip("Black").getAttribute("aria-checked")).toBe("true");
  });

  it("a stored gold-bordered card opens on Gold; a stored white one on White; a black one on Black, with no \"New:\" hint", () => {
    render(<Harness template="modern" stored border="gold" />);
    expect(chip("Gold").getAttribute("aria-checked")).toBe("true");
    cleanup();
    render(<Harness template="modern" stored border="white" />);
    expect(chip("White").getAttribute("aria-checked")).toBe("true");
    cleanup();
    render(<Harness template="modern" stored />);
    expect(chip("Black").getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByTestId("anatomy-hint-border")).toBeNull();
  });

  // (The 1993 pair shows Black | White since TODO 4.30b — no Gold:
  // white-border-1993-preview.test.tsx.)
  it.each(["alphatoken", "retroreprint", "m15borderless", "split"])("%s: not shown — the frame draws no coloured border", (template) => {
    render(<Harness template={template} />);
    expect(borderRow()).toBeNull();
  });
});

describe("a gallery tile of a gold-bordered card", () => {
  it("sits on the card's own gold, never on #101015; the literal is the module's gold", async () => {
    const { BakedCardThumbnail } = await import("@/components/cards/baked-card-thumbnail");
    const { GOLD_BORDER_HEX } = await import("@/lib/cards/gold-border");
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
    expect(GOLD_BORDER_HEX).toBe("#a7884b");
    const gold = tile({ template: "retro", border: "gold" });
    expect(gold).toContain(`bg-[${GOLD_BORDER_HEX}]`);
    expect(gold).not.toContain("bg-[#101015]");
    for (const style of [{ template: "retro" }, { template: "m15", border: "gold" }]) expect(tile(style), JSON.stringify(style)).toContain("bg-[#101015]");
    vi.unstubAllEnvs();
    // Tailwind reads the class from the source: it is written out there.
    expect(readFileSync(join(process.cwd(), "lib/cards/card-border.ts"), "utf8")).toContain(`"bg-[${GOLD_BORDER_HEX}]"`);
  });
});
