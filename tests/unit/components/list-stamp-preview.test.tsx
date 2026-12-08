// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm, useWatch, type UseFormReturn } from "react-hook-form";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

import { CardPreview } from "@/components/cards/card-preview";
import { ListStampSwitch } from "@/components/creator/panels/collector-panel";
import { NEW_CARD_ANATOMY, newCardFrameStyle } from "@/lib/cards/anatomy";
import { listStampDataUrl } from "@/lib/cards/list-stamp";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { FormValues } from "@/lib/creator/form-types";
import type { FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.76 in the browser: the PREVIEW draws The List's stamp from the same
// data: URL the bake draws (lib/cards/list-stamp.ts — one image over the
// whole card, above the sheens with the holofoil oval, under every text
// layer), only for a card whose switch is `true` on a frame that declares
// it, never with the white border, never on a back face; and the creator's
// switch — OFF on a new card, shown only where it draws, writing `true` or
// no key at all. The bake half: tests/unit/render/list-stamp-bake.test.tsx;
// in Chromium at 750 and HD: the PR's parity cases.
// ---------------------------------------------------------------------------

afterEach(cleanup);

function preview(frameStyle: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const { container } = render(
    <CardPreview
      title="Listed Sentinel"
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
      {...extra}
    />,
  );
  return container;
}

describe("CardPreview — The List's stamp", () => {
  it.each(["m15", "modern", "retro", "m20token", "emblem"])("%s: one image over the whole card, the bake's own bytes, over the sheens", (template) => {
    const container = preview({ template, listStamp: true });
    const images = container.querySelectorAll<HTMLImageElement>("[data-list-stamp]");
    expect(images).toHaveLength(1);
    const img = images[0]!;
    expect(img.getAttribute("src")).toBe(listStampDataUrl(getFrameProfile(template).listStamp!));
    expect(img.className).toContain("inset-0");
    expect(img.style.zIndex).toBe("7");
    expect(img.getAttribute("aria-hidden")).toBe("true");
  });

  it("nothing when off, on a frame without it, or with a coloured border", () => {
    for (const style of [{ template: "m15" }, { template: "m15", listStamp: false }, { template: "m15borderless", listStamp: true }, { template: "split", listStamp: true }, { template: "modern", listStamp: true, border: "white" }, { template: "retro", listStamp: true, border: "gold" }]) {
      expect(preview(style).querySelector("[data-list-stamp]"), JSON.stringify(style)).toBeNull();
      cleanup();
    }
  });

  it("changes no other layer: the same markup as the card without it", () => {
    const strip = (html: string) => html.replace(/<img[^>]*data-list-stamp[^>]*>/, "");
    const on = strip(preview({ template: "modern", listStamp: true }).innerHTML);
    cleanup();
    expect(on).toBe(preview({ template: "modern" }).innerHTML);
  });

  it("a double-faced card: on the front only", () => {
    const back = { title: "Back", card_type: "creature", color_identity: ["red"], power: "4", toughness: "4" };
    // A legacy back (no body: the front's frame) and a back with its own body.
    for (const [template, backFace] of [["m15", back], ["m15dfcfront", { ...back, frame_style: { template: "m15dfcback" } }]] as const) {
      const container = preview({ template, listStamp: true, ...(template === "m15dfcfront" ? { dfcIcon: "sun" } : {}) }, { backFace });
      expect(container.querySelectorAll("[data-list-stamp]"), template).toHaveLength(1);
      cleanup();
    }
  });
});

/** The harness's form, for a test that changes a field the way another
 *  control would (the frame picker, the border choice). */
const harnessForm: { current: UseFormReturn<FormValues> | null } = { current: null };

function Harness({ template, stored, border }: { template: string; stored?: boolean; border?: "white" | "gold" }) {
  const frameStyle = { template, ...NEW_CARD_ANATOMY, ...(stored ? { listStamp: true } : {}), ...(border ? { border } : {}) } as FrameStyle;
  const methods = useForm<FormValues>({
    defaultValues: { card_type: "creature", color_identity: ["red"], frame_style: frameStyle, title: "" } as Partial<FormValues> as FormValues,
  });
  useEffect(() => {
    harnessForm.current = methods;
  }, [methods]);
  const style = useWatch({ control: methods.control, name: "frame_style" });
  return (
    <FormProvider {...methods}>
      <ListStampSwitch />
      {/* The live preview of the same form, as the creator draws it. */}
      <CardPreview title="Listed Sentinel" cardType="creature" colorIdentity={["red"]} frameStyle={style as FrameStyle} brandMark />
    </FormProvider>
  );
}
const listSwitch = () => screen.queryByRole("switch", { name: "The List stamp" });
/** The form's own frame style — not its JSON, which hides a key set to
 *  undefined. */
const formStyle = () => harnessForm.current!.getValues("frame_style") as Record<string, unknown>;
const previewDrawsStamp = () => document.querySelector("[data-list-stamp]") !== null;

describe("the creator's switch", () => {
  it.each(["m15", "m15artifact", "m20token", "emblem", "retro", "modern", "future"])("%s: shown, OFF on a new card, described by its help, no hint", (template) => {
    render(<Harness template={template} />);
    const sw = listSwitch();
    expect(sw).not.toBeNull();
    expect(sw!.getAttribute("aria-checked")).toBe("false");
    expect(document.getElementById(sw!.getAttribute("aria-describedby")!)?.textContent).toMatch(/planeswalker symbol The List prints/);
    expect(Object.hasOwn(formStyle(), "listStamp")).toBe(false);
    expect(screen.queryByTestId("anatomy-hint-listStamp")).toBeNull();
  });

  it("on writes `true`; off leaves the form no value — and the save stores no key (a new card sends what it always did)", () => {
    render(<Harness template="m15" />);
    expect(Object.hasOwn(formStyle(), "listStamp")).toBe(false);
    fireEvent.click(listSwitch()!);
    expect(formStyle().listStamp).toBe(true);
    expect(listSwitch()!.getAttribute("aria-checked")).toBe("true");
    expect(previewDrawsStamp()).toBe(true);
    fireEvent.click(listSwitch()!);
    expect(formStyle().listStamp).toBeUndefined();
    expect(previewDrawsStamp()).toBe(false);
    expect(Object.hasOwn(newCardFrameStyle(formStyle() as FrameStyle, "creature"), "listStamp")).toBe(false);
  });

  it("a white border the frame does not draw hides nothing: Retro → white → M15 keeps the switch, and it turns the stamp off", () => {
    render(<Harness template="retro" />);
    fireEvent.click(listSwitch()!);
    expect(previewDrawsStamp()).toBe(true);
    // The white border on Retro: no stamp, no switch (The List printed none).
    act(() => harnessForm.current!.setValue("frame_style.border", "white"));
    expect(listSwitch()).toBeNull();
    expect(previewDrawsStamp()).toBe(false);
    // M15 picked: the form still holds "white", which M15 does not draw —
    // the card is black-bordered, the stamp drawn, and its switch shown.
    act(() => harnessForm.current!.setValue("frame_style.template", "m15"));
    expect(formStyle()).toMatchObject({ template: "m15", border: "white", listStamp: true });
    expect(previewDrawsStamp()).toBe(true);
    expect(listSwitch()!.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(listSwitch()!);
    expect(previewDrawsStamp()).toBe(false);
    // Saved: neither the border (M15 has none) nor the stamp.
    const saved = newCardFrameStyle(formStyle() as FrameStyle, "creature");
    expect(Object.hasOwn(saved, "listStamp")).toBe(false);
    expect(Object.hasOwn(saved, "border")).toBe(false);
  });

  it("a stored List card opens with it on", () => {
    render(<Harness template="modern" stored />);
    expect(listSwitch()!.getAttribute("aria-checked")).toBe("true");
  });

  it.each(["m15borderless", "split", "room", "agclassic", "m15dfcback"])("%s: not shown — the frame draws no stamp", (template) => {
    render(<Harness template={template} />);
    expect(listSwitch()).toBeNull();
  });

  it("not shown with a coloured border where the frame draws it: The List printed none", () => {
    for (const template of ["retro", "retroland", "modern", "modernland"]) {
      for (const border of ["white", "gold"] as const) {
        render(<Harness template={template} border={border} />);
        expect(listSwitch(), `${template} ${border}`).toBeNull();
        cleanup();
      }
    }
  });

  it("a gold border the frame does not draw hides nothing: the reprint look stays stamped", () => {
    render(<Harness template="retroreprint" border="gold" stored />);
    expect(listSwitch()!.getAttribute("aria-checked")).toBe("true");
    expect(previewDrawsStamp()).toBe(true);
  });
});
