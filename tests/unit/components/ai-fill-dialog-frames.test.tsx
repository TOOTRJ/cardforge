// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

// ---------------------------------------------------------------------------
// The AI fill dialog's theme, style, kind and frame (the AI dialog redesign,
// PR 1; owner, milestone 1). The kinds are the one-faced kinds the AI can
// make and, since PR 2, the saga and the one-picture two-part layouts —
// each only where its one frame is published (the same off-chip rule); the frames are EVERY frame of the kind published in some colour —
// the dresses too (Nyx and the artifact frame on a creature, the Vehicle,
// the token's text box and height): the design is made for the frame picked
// (lib/ai/frame-brief.ts). A colour the card keeps leaves a frame not
// published in it as an off chip with its reason. Single-select rows are
// one tab stop; labels print as written.
// ---------------------------------------------------------------------------

vi.mock("@/components/billing/credit-meter", () => ({ CreditMeter: () => null }));
const billing = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/billing/flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/flags")>()),
  isBillingEnabled: () => billing.on,
}));

import { AiFillDialog, type AiFillOptions } from "@/components/creator/ai-fill-dialog";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import type { CardFillField } from "@/lib/ai/card-fill-shared";
import type { FrameColorKey } from "@/lib/creator/card-kinds";
import { chipOff } from "../helpers/chip";

const ALL_COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const VERIFIED = [
  ...["m15", "m15artifact", "m15snow", "m15token", "m15tokenartifact", "m15tokentext", "m20token", "m20tokentall", "m15vehicle"].flatMap(
    (template) => ALL_COLOURS.map((colour) => frameComboKey(template, colour)),
  ),
  // Nyx in white and blue only.
  frameComboKey("m15nyx", "w"),
  frameComboKey("m15nyx", "u"),
];

/** …with the saga and split frames published (PR 2): saga in green only. */
const WITH_LAYOUTS = [...VERIFIED, frameComboKey("saga", "g"), ...ALL_COLOURS.map((colour) => frameComboKey("split", colour))];

afterEach(() => {
  cleanup();
  billing.on = false;
});

function open({
  fields = ["card_type", "color_identity", "title", "art"] as CardFillField[],
  colorKey = null as FrameColorKey | null,
  verified = VERIFIED,
} = {}) {
  const onGenerate = vi.fn<(options: AiFillOptions) => void>();
  render(
    <AiFillDialog
      open
      onOpenChange={() => {}}
      initialFields={fields}
      revise={false}
      statsLabel="Power / toughness"
      statsAvailable
      verifiedFrameKeys={verified}
      colorKey={colorKey}
      generating={false}
      onGenerate={onGenerate}
    />,
  );
  return onGenerate;
}

const group = (name: string) => screen.getByRole("radiogroup", { name });
const pickKind = (label: string) => fireEvent.click(within(group("Card kind")).getByRole("radio", { name: new RegExp(`^${label}(?!,)`) }));
const openFrames = () => fireEvent.click(screen.getByRole("button", { name: /Choose a frame/ }));
const frameRadio = (name: RegExp) => within(screen.getByRole("radiogroup", { name: /^Frames for/ })).getByRole("radio", { name });
const generate = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Generate/ }));
  });
};

describe("AI fill dialog — kinds", () => {
  it("lists the kinds the AI can make — the saga, the leveler (TODO 4.5e), the prototype (TODO 4.7) and two-part layouts (PR 2; the Omen, TODO 4.27; the Room, Room PR 2c) and the double-faced kinds (PR 3) too — never a battle, a walker face or an emblem", () => {
    open();
    const kinds = within(group("Card kind")).getAllByRole("radio").map((chip) => chip.textContent);
    expect(kinds).toEqual([
      "Surprise me",
      "Creature",
      "Instant",
      "Sorcery",
      "Artifact",
      "Enchantment",
      "LandNo frame published yet",
      "PlaneswalkerNo frame published yet",
      "Token",
      "SagaNo frame published yet",
      "AdventureNo frame published yet",
      "PrepareNo frame published yet",
      // The Omen (TODO 4.27): dark until its frame is ticked.
      "OmenNo frame published yet",
      // The leveler (TODO 4.5e, PR 2): dark until its frame is ticked.
      "LevelerNo frame published yet",
      // The prototype (TODO 4.7, the frame's AI PR): dark until its frame
      // is ticked.
      "PrototypeNo frame published yet",
      "SplitNo frame published yet",
      "AftermathNo frame published yet",
      // The Room (Room PR 2c): dark until its frame is ticked.
      "RoomNo frame published yet",
      "FlipNo frame published yet",
      // The double-faced kinds (PR 3): each where its front AND its default
      // back are published — a token pair wherever a token frame is.
      "TransformNo frame published yet",
      "Modal double-facedNo frame published yet",
      "Saga, two facesNo frame published yet",
      "Token, two faces",
    ]);
  });

  it("a saga or two-part kind lights where its one frame is published (never the double-faced saga front)", () => {
    open({ verified: [...WITH_LAYOUTS, frameComboKey("sagadfcfront", "w")] });
    const chip = (name: string) => within(group("Card kind")).getByRole("radio", { name: new RegExp(`^${name}(?!,)`) });
    expect(chip("Saga").getAttribute("aria-disabled")).toBeNull();
    expect(chip("Split").getAttribute("aria-disabled")).toBeNull();
    expect(chipOff(chip("Adventure"))).toBe(true);
    pickKind("Saga");
    openFrames();
    const frames = within(screen.getByRole("radiogroup", { name: "Frames for a saga" })).getAllByRole("radio");
    expect(frames.map((frame) => frame.textContent?.replace(/\s+/g, " ").trim())).toEqual(["Surprise meAny frame published for it", expect.stringMatching(/^Saga/)]);
  });

  // Room PR 2c: the Room is designed on the bordered Room frame alone — its
  // borderless dress is a pick in the creator, never one the AI is asked for.
  it("a Room lights where the Room frame is published, and offers it alone — never the borderless Room", () => {
    open({ verified: [...VERIFIED, ...ALL_COLOURS.flatMap((colour) => [frameComboKey("room", colour), frameComboKey("m15borderlessroom", colour)])] });
    pickKind("Room");
    openFrames();
    const frames = within(screen.getByRole("radiogroup", { name: /^Frames for an? room$/i })).getAllByRole("radio");
    expect(frames.map((frame) => frame.textContent?.replace(/\s+/g, " ").trim())).toEqual(["Surprise meAny frame published for it", expect.stringMatching(/^Room/)]);
  });

  it("a kind with no published frame is an off chip that says why — seen and in its name", () => {
    open();
    const walker = within(group("Card kind")).getByRole("radio", { name: "Planeswalker No frame published yet" });
    expect(chipOff(walker)).toBe(true);
    expect(within(walker).getByText("No frame published yet")).toBeTruthy();
    fireEvent.click(walker);
    expect(walker.getAttribute("aria-checked")).toBe("false");
  });

  it("is not offered while the card type isn't being written", () => {
    open({ fields: ["title", "art"] });
    expect(screen.queryByRole("radiogroup", { name: "Card kind" })).toBeNull();
  });
});

describe("AI fill dialog — frames", () => {
  it("offers the dresses a creature can wear, each designed for (owner, milestone 1)", () => {
    open();
    pickKind("Creature");
    openFrames();
    for (const name of [/^Standard/, /^Snow/, /^Artifact/, /^Nyx/]) {
      expect(frameRadio(name).getAttribute("aria-disabled"), String(name)).toBeNull();
    }
  });

  it("offers a token its text boxes and heights, an artifact its Vehicle frame", () => {
    open();
    pickKind("Token");
    openFrames();
    for (const name of [/^Token \(2014–2019\)\s*M15/, /^Artifact Token \(2014–2019\)/, /^Token \(2014–2019\), text box/, /^Token, tall text box/]) {
      expect(frameRadio(name), String(name)).toBeTruthy();
    }
    cleanup();
    open();
    pickKind("Artifact");
    openFrames();
    expect(frameRadio(/^Vehicle/)).toBeTruthy();
  });

  it("a KEPT colour leaves a frame not published in it off, with its reason; a free colour offers it", () => {
    open({ fields: ["card_type", "title"], colorKey: "r" });
    pickKind("Creature");
    openFrames();
    const nyx = frameRadio(/^Nyx/);
    expect(chipOff(nyx)).toBe(true);
    expect(nyx.textContent).toContain("Not published in red yet");
    cleanup();
    open({ colorKey: "r" });
    pickKind("Creature");
    openFrames();
    expect(frameRadio(/^Nyx/).getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(frameRadio(/^Nyx/));
    expect(screen.getByText(/designed for Nyx, in white or blue/)).toBeTruthy();
  });

  it("each single-select row is one tab stop, its labels as written", () => {
    open();
    for (const name of ["Theme presets", "Art style presets", "Card kind"]) {
      const chips = within(group(name)).getAllByRole("radio");
      expect(chips.filter((chip) => chip.tabIndex !== -1), name).toHaveLength(1);
    }
    const ink = within(group("Art style presets")).getByRole("radio", { name: "Ink and wash" });
    expect(ink.querySelector(".capitalize")).toBeNull();
  });
});

describe("AI fill dialog — what Generate sends", () => {
  it("Surprise me everywhere: the kind and frame left to the AI, no preset words", async () => {
    const onGenerate = open();
    await generate();
    expect(onGenerate.mock.calls[0]![0]).toEqual({
      want: ["title", "art", "card_type", "color_identity"],
      theme_preset: undefined,
      theme_twist: undefined,
      style_preset: undefined,
      style_twist: undefined,
      design_kind: "surprise",
      card_type: undefined,
      rarity: undefined,
      frame: "random",
      deck_id: undefined,
    });
  });

  it("presets, twists, a kind and a frame — the server assembles the words", async () => {
    const onGenerate = open();
    fireEvent.click(within(group("Theme presets")).getByRole("radio", { name: "Gothic horror" }));
    fireEvent.change(screen.getByLabelText(/Your twist on the theme/), { target: { value: "  lighthouse keepers " } });
    fireEvent.click(within(group("Art style presets")).getByRole("radio", { name: "Stained glass" }));
    pickKind("Creature");
    openFrames();
    fireEvent.click(frameRadio(/^Nyx/));
    await generate();
    expect(onGenerate.mock.calls[0]![0]).toMatchObject({
      theme_preset: "gothic-horror",
      theme_twist: "lighthouse keepers",
      style_preset: "stained-glass",
      design_kind: "creature",
      card_type: "creature",
      frame: "m15nyx",
    });
    expect(onGenerate.mock.calls[0]![0]).not.toHaveProperty("theme");
  });

  it("a twist is capped at 160 characters", () => {
    open();
    const input = screen.getByLabelText(/Your twist on the style/) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "x".repeat(300) } });
    expect(input.value).toHaveLength(160);
  });

  it("a saga or two-part kind names its layout, never a card type; a kept colour leaves its frame off with the reason", async () => {
    billing.on = true;
    const onGenerate = open({ verified: WITH_LAYOUTS });
    pickKind("Split");
    openFrames();
    fireEvent.click(frameRadio(/^Split/));
    await generate();
    expect(onGenerate.mock.calls[0]![0]).toMatchObject({ design_kind: "split", card_type: undefined, frame: "split" });
    expect(screen.getByText("Uses 1 credit — one picture for both parts")).toBeTruthy();
    cleanup();
    open({ verified: WITH_LAYOUTS, fields: ["card_type", "title"], colorKey: "r" });
    pickKind("Saga");
    openFrames();
    const saga = frameRadio(/^Saga/);
    expect(chipOff(saga)).toBe(true);
    expect(saga.textContent).toContain("Not published in red yet");
  });

  it("a new kind starts its frame on Surprise me", async () => {
    const onGenerate = open();
    pickKind("Creature");
    openFrames();
    fireEvent.click(frameRadio(/^Nyx/));
    pickKind("Artifact");
    await generate();
    expect(onGenerate.mock.calls[0]![0]).toMatchObject({ design_kind: "artifact", frame: "random" });
  });
});

/** …with the double-faced bodies published (PR 3): transform and the saga
 *  front in red and white, the default back with them; no modal back. */
const WITH_DFC = [
  ...VERIFIED,
  ...["m15dfcfront", "m15dfcback", "sagadfcfront"].flatMap((template) => ["r", "w"].map((colour) => frameComboKey(template, colour))),
  frameComboKey("m15mdfcfront", "u"),
];

describe("AI fill dialog — double-faced kinds (PR 3)", () => {
  it("a double-faced kind lights only where its front AND its default back are published", () => {
    open({ verified: WITH_DFC });
    const chip = (name: string) => within(group("Card kind")).getByRole("radio", { name: new RegExp(`^${name}`) });
    expect(chip("Transform").getAttribute("aria-disabled")).toBeNull();
    expect(chip("Saga, two faces").getAttribute("aria-disabled")).toBeNull();
    expect(chip("Token, two faces").getAttribute("aria-disabled")).toBeNull();
    // A modal front with no modal back published: off, with its reason.
    expect(chipOff(chip("Modal double-faced"))).toBe(true);
    expect(chip("Modal double-faced").textContent).toContain("No frame published yet");
    // Never a battle or a walker face.
    expect(within(group("Card kind")).queryByRole("radio", { name: /^Battle/ })).toBeNull();
  });

  it("lists the kind's FRONT frames; a kept colour leaves one not published in it off with the reason", () => {
    open({ verified: WITH_DFC, fields: ["card_type", "title"], colorKey: "g" });
    pickKind("Transform");
    openFrames();
    const front = frameRadio(/^Transform front/);
    expect(chipOff(front)).toBe(true);
    expect(front.textContent).toContain("Not published in green yet");
  });

  it("prices TWO credits — one picture per face — before anyone pays, and names the kind, never a card type", async () => {
    billing.on = true;
    const onGenerate = open({ verified: WITH_DFC });
    pickKind("Transform");
    expect(screen.getByText("Uses 2 credits — one picture per face")).toBeTruthy();
    openFrames();
    fireEvent.click(frameRadio(/^Transform front/));
    await generate();
    expect(onGenerate.mock.calls[0]![0]).toMatchObject({ design_kind: "transform", card_type: undefined, frame: "m15dfcfront" });
    cleanup();
    // Without the artwork ticked nothing is painted: one credit, as any fill.
    open({ verified: WITH_DFC, fields: ["card_type", "title"] });
    pickKind("Saga, two faces");
    expect(screen.getByText("Uses 1 credit")).toBeTruthy();
  });
});
