// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import {
  CollectorSwitches,
  FOIL_FINISH_STAR_NOTE,
  NO_COLLECTOR_SLOT_NOTE,
  TRIANGLE_STAMP_HELP,
  TURNED_COLLECTOR_HELP,
  TURNED_STAMP_HELP,
  TWO_SHAPE_STAMP_HELP,
  collectorStyleExamples,
  holoStampAnswer,
} from "@/components/creator/panels/collector-panel";
import { ANATOMY_HINTS, COLLECTOR_ONLY_HINT } from "@/components/creator/panels/anatomy-panel";
import { NEW_CARD_ANATOMY } from "@/lib/cards/anatomy";
import type { FormValues } from "@/lib/creator/form-types";
import { chipOff } from "@/tests/unit/helpers/chip";
import type { FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.9b — the collector line's switches on the Set & collector info
// step (owner decisions 2026-09-29): a new card starts with the line on
// (the 2023 style), a stored card from before the line shows it OFF with
// the one-line hint "New: add a collector line and holofoil stamp" until
// its owner switches it on — then in the 2015 style for a stored
// "107/281"-style number, else 2023 — and an explicit "off" shows no
// hint; the style chips swap the two styles; the ★ switch writes `true`
// or takes the key away; a frame without the slot says so instead.
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

function Harness({
  frameStyle,
  stored = null,
  cardType = "creature",
  rarity = "mythic",
  collectorNumber = "",
  colorIdentity = ["black"],
  cost = "{2}{B}{B}",
}: {
  frameStyle: FrameStyle;
  stored?: FrameStyle | null;
  cardType?: string;
  rarity?: string;
  collectorNumber?: string;
  colorIdentity?: string[];
  cost?: string;
}) {
  const methods = useForm<FormValues>({
    defaultValues: {
      card_type: cardType as FormValues["card_type"],
      supertype: "",
      rarity: rarity as FormValues["rarity"],
      frame_style: frameStyle,
      collector_number: collectorNumber,
      color_identity: colorIdentity as FormValues["color_identity"],
      cost,
    } as Partial<FormValues> as FormValues,
  });
  const style = useWatch({ control: methods.control, name: "frame_style" });
  return (
    <FormProvider {...methods}>
      <CollectorSwitches stored={stored} />
      <output data-testid="style">{JSON.stringify(style)}</output>
    </FormProvider>
  );
}

const styleOf = () => JSON.parse(screen.getByTestId("style").textContent ?? "{}") as FrameStyle;
const lineSwitch = () => screen.getByRole("switch", { name: "Collector line" });
const starSwitch = () => screen.queryByRole("switch", { name: "Foil printing (★)" });
const stampSwitch = () => screen.queryByRole("switch", { name: "Holofoil stamp" });

describe("a new card", () => {
  it("starts with the line OFF (owner 2026-10-30), no hint; switched on, the 2023 style with its chips, the ★ off", () => {
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY }} />);
    expect(lineSwitch().getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(ANATOMY_HINTS.collector!)).toBeNull();
    expect(screen.queryByTestId("collector-style")).toBeNull();
    expect(starSwitch()).toBeNull();
    fireEvent.click(lineSwitch());
    expect(styleOf().collector).toBe("2023");
    expect(lineSwitch().getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("collector-style")).toBeTruthy();
    expect(starSwitch()?.getAttribute("aria-checked")).toBe("false");
    // The chips name each style with the card's own letter: "M 0040" / "040/281 M".
    expect(screen.getByRole("radio", { name: /Current \(M 0040\)/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /2015–2022 \(040\/281 M\)/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /2015–2022/ }));
    expect(styleOf().collector).toBe("2015");
    fireEvent.click(lineSwitch());
    expect(styleOf().collector).toBe("off");
    expect(screen.queryByTestId("collector-style")).toBeNull();
    expect(starSwitch()).toBeNull();
  });

  it("the ★ switch writes true, and takes the key away again; a Foil finish says the ★ prints anyway", () => {
    render(<Harness frameStyle={{ template: "m15", finish: "foil", collector: "2023" }} />);
    expect(screen.getByTestId("collector-foil-note").textContent).toBe(FOIL_FINISH_STAR_NOTE);
    fireEvent.click(starSwitch()!);
    expect(styleOf().star).toBe(true);
    fireEvent.click(starSwitch()!);
    expect("star" in styleOf()).toBe(false);
  });
});

describe("a stored card (an edit)", () => {
  it("key-less: off with the hint; switching on picks 2015 for a number with a set size, else 2023", () => {
    render(<Harness frameStyle={{ template: "m15", finish: "regular" }} stored={{ template: "m15", finish: "regular" }} collectorNumber="107/281" />);
    expect(lineSwitch().getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("anatomy-hint-collector").textContent).toBe("New: add a collector line and holofoil stamp");
    fireEvent.click(lineSwitch());
    expect(styleOf().collector).toBe("2015");
    expect(screen.queryByTestId("anatomy-hint-collector")).toBeNull();
    cleanup();
    render(<Harness frameStyle={{ template: "m15", finish: "regular" }} stored={{ template: "m15", finish: "regular" }} collectorNumber="107" />);
    fireEvent.click(lineSwitch());
    expect(styleOf().collector).toBe("2023");
  });

  it("an explicit off shows no hint; a stored style shows on", () => {
    render(<Harness frameStyle={{ template: "m15", collector: "off" }} stored={{ template: "m15", collector: "off" }} />);
    expect(lineSwitch().getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByTestId("anatomy-hint-collector")).toBeNull();
    cleanup();
    render(<Harness frameStyle={{ template: "m15", collector: "2015", star: true }} stored={{ template: "m15", collector: "2015", star: true }} />);
    expect(lineSwitch().getAttribute("aria-checked")).toBe("true");
    expect(starSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByTestId("anatomy-hint-collector")).toBeNull();
  });

  it("a remix (no stored card) starts on with no hint", () => {
    render(<Harness frameStyle={{ template: "m15", collector: "2023" }} />);
    expect(lineSwitch().getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByTestId("anatomy-hint-collector")).toBeNull();
  });
});

describe("where the frame has no slot", () => {
  it("says the frame prints its own footer, and offers no switch", () => {
    // (No MSE showcase stands in any more: the LOTR ring has the slot since
    // TODO 4.11, the Avatar since v69, the Bloomburrow anime since v70.)
    for (const template of ["extendedart", "saga", "m20token"] as const) {
      render(<Harness frameStyle={{ template, collector: "2023" }} />);
      expect(screen.getByTestId("collector-no-slot").textContent).toBe(NO_COLLECTOR_SLOT_NOTE);
      expect(screen.queryByRole("switch", { name: "Collector line" })).toBeNull();
      cleanup();
    }
  });
});

describe("the holofoil stamp (TODO 4.9c)", () => {
  it("a new rare starts on Auto with the chips and the live answer; Always and Never write the frame's oval and none; the switch itself toggles auto / none", () => {
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY }} rarity="rare" />);
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Rare → stamp");
    expect(screen.queryByTestId("anatomy-hint-stamp")).toBeNull();
    expect(screen.getByRole("radio", { name: "Auto: rares & mythics" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Always" }));
    expect(styleOf().stamp).toBe("oval");
    fireEvent.click(screen.getByRole("radio", { name: "Never" }));
    expect(styleOf().stamp).toBe("none");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Rare → no stamp");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("auto");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("none");
  });

  it("a new common on Auto shows the switch off with the honest answer; Always switches it on — and so does the switch itself (the frame's shape, never a dead click)", () => {
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY }} rarity="common" />);
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Common → no stamp");
    fireEvent.click(screen.getByRole("radio", { name: "Always" }));
    expect(styleOf().stamp).toBe("oval");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Common → stamp");
    // The switch: off writes Never; on, for a card the auto rule would not
    // stamp, writes the frame's shape (what "Always" writes) — "auto" would
    // draw nothing on a common and leave the switch off.
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("none");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("oval");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Common → stamp");
  });

  it("a stored key-less common: the hint's 'switch it on' adds the stamp (Always), not a dead 'auto'", () => {
    render(<Harness frameStyle={{ template: "m15", finish: "regular" }} stored={{ template: "m15", finish: "regular" }} rarity="common" />);
    expect(screen.getByTestId("anatomy-hint-stamp").textContent).toBe(ANATOMY_HINTS.stamp);
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("oval");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByTestId("anatomy-hint-stamp")).toBeNull();
  });

  it("a stored card from before the stamp shows the hint under the stamp (and under a key-less collector line); an explicit Never shows none", () => {
    render(<Harness frameStyle={{ template: "m15", finish: "regular" }} stored={{ template: "m15", finish: "regular" }} rarity="rare" />);
    expect(screen.getByTestId("anatomy-hint-collector").textContent).toBe(ANATOMY_HINTS.collector);
    expect(screen.getByTestId("anatomy-hint-stamp").textContent).toBe(ANATOMY_HINTS.stamp);
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("auto");
    expect(screen.queryByTestId("anatomy-hint-stamp")).toBeNull();
    cleanup();
    // A card saved between 4.9b and 4.9c: the line on, the stamp key absent.
    render(<Harness frameStyle={{ template: "m15", collector: "2023" }} stored={{ template: "m15", collector: "2023" }} rarity="rare" />);
    expect(screen.queryByTestId("anatomy-hint-collector")).toBeNull();
    expect(screen.getByTestId("anatomy-hint-stamp").textContent).toBe(ANATOMY_HINTS.stamp);
    cleanup();
    render(<Harness frameStyle={{ template: "m15", stamp: "none" }} stored={{ template: "m15", stamp: "none" }} rarity="rare" />);
    expect(screen.queryByTestId("anatomy-hint-stamp")).toBeNull();
  });

  it("a token or an emblem has no stamp control, and its collector hint names the line alone", () => {
    render(<Harness frameStyle={{ template: "m15token", finish: "regular" }} stored={{ template: "m15token", finish: "regular" }} cardType="token" rarity="rare" />);
    expect(stampSwitch()).toBeNull();
    expect(screen.getByTestId("anatomy-hint-collector").textContent).toBe(COLLECTOR_ONLY_HINT);
    cleanup();
    render(<Harness frameStyle={{ template: "emblem", ...NEW_CARD_ANATOMY }} cardType="emblem" rarity="common" />);
    expect(stampSwitch()).toBeNull();
    cleanup();
    // A token TYPE on a notched frame: hidden too (never a stamp).
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY }} cardType="token" rarity="rare" />);
    expect(stampSwitch()).toBeNull();
  });

  it("a two-colour card drawn as its pair master gets the stamp like any rare: no pair note (the 4.9c follow-up)", () => {
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY }} rarity="rare" colorIdentity={["white", "blue"]} cost="{W}{U}" />);
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Rare → stamp");
    expect(screen.queryByTestId("stamp-pair-note")).toBeNull();
    expect(screen.getByTestId("collector-switches").textContent).not.toMatch(/no stamp notch/);
  });

  it("on a Universes Beyond frame Auto stamps a common: the switch is on, the chip and the answer say so, Never still writes none", () => {
    render(<Harness frameStyle={{ template: "m15ub", ...NEW_CARD_ANATOMY }} rarity="common" />);
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Auto: every rarity" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("radio", { name: "Auto: rares & mythics" })).toBeNull();
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Common → matte grey triangle");
    fireEvent.click(screen.getByRole("radio", { name: "Always" }));
    expect(styleOf().stamp).toBe("triangle");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Common → matte grey triangle");
    fireEvent.click(screen.getByRole("radio", { name: "Never" }));
    expect(styleOf().stamp).toBe("none");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Common → no stamp");
    // Switching it back on writes "auto" (it draws for a common here).
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("auto");
  });

  it("on a Universes Beyond frame a rare's Auto answers the silver triangle; an M15 common's Auto still answers no stamp", () => {
    render(<Harness frameStyle={{ template: "m15ub", ...NEW_CARD_ANATOMY }} rarity="rare" />);
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Rare → silver triangle");
    cleanup();
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY }} rarity="common" />);
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Common → no stamp");
  });

  it("on a Room (a turned card) both rows say the LEFT border; an M15 card's say the bottom", () => {
    render(<Harness frameStyle={{ template: "room", ...NEW_CARD_ANATOMY, collector: "2023" }} rarity="rare" cardType="enchantment" />);
    expect(document.getElementById("anatomy-collector-help")?.textContent).toBe(TURNED_COLLECTOR_HELP);
    expect(document.getElementById("anatomy-stamp-help")?.textContent).toBe(TURNED_STAMP_HELP);
    cleanup();
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY, collector: "2023" }} rarity="rare" />);
    expect(document.getElementById("anatomy-collector-help")?.textContent).toMatch(/in the bottom border/);
    expect(document.getElementById("anatomy-stamp-help")?.textContent).toMatch(/in the bottom border/);
  });

  it("the live answer reads the rarity and the type", () => {
    expect(holoStampAnswer("auto", { cardType: "creature", rarity: "mythic" })).toBe("Mythic → stamp");
    expect(holoStampAnswer("auto", { cardType: "creature", rarity: "uncommon" })).toBe("Uncommon → no stamp");
    expect(holoStampAnswer("oval", { cardType: "creature", rarity: "common" })).toBe("Common → stamp");
    expect(holoStampAnswer("none", { cardType: "creature", rarity: "rare" })).toBe("Rare → no stamp");
    expect(holoStampAnswer("auto", { cardType: "creature", rarity: null })).toBe("No rarity → no stamp");
  });
});

describe("the source-material frame's two stamp shapes (TODO 4.36a)", () => {
  const stampRow = () => screen.getByRole("radiogroup", { name: "Holofoil stamp" });
  const chipNames = () => [...stampRow().querySelectorAll("[role='radio']")].map((chip) => chip.textContent);
  // ChipGroup's single-select row (CLAUDE.md): one tab stop, no chip off.
  const tabStops = () => [...stampRow().querySelectorAll("[role='radio']")].filter((chip) => chip.getAttribute("tabindex") !== "-1");

  it("offers four chips in one radiogroup — Auto: rares & mythics / Oval / Triangle / Never — with the two-shape help", () => {
    render(<Harness frameStyle={{ template: "sourcematerial", ...NEW_CARD_ANATOMY }} rarity="rare" />);
    expect(chipNames()).toEqual(["Auto: rares & mythics", "Oval", "Triangle", "Never"]);
    expect(tabStops()).toHaveLength(1);
    expect([...stampRow().querySelectorAll("[role='radio']")].some((chip) => chipOff(chip))).toBe(false);
    expect(document.getElementById("anatomy-stamp-help")?.textContent).toBe(TWO_SHAPE_STAMP_HELP);
    fireEvent.click(screen.getByRole("radio", { name: "Oval" }));
    expect(styleOf().stamp).toBe("oval");
    fireEvent.click(screen.getByRole("radio", { name: "Triangle" }));
    expect(styleOf().stamp).toBe("triangle");
    expect(screen.getByRole("radio", { name: "Triangle" }).getAttribute("aria-checked")).toBe("true");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Rare → silver triangle");
  });

  it("Triangle, then the switch off and on again, gives the triangle back — and so does Never, then the switch", () => {
    render(<Harness frameStyle={{ template: "sourcematerial", ...NEW_CARD_ANATOMY }} rarity="rare" />);
    fireEvent.click(screen.getByRole("radio", { name: "Triangle" }));
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("none");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("triangle");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Never" }));
    expect(styleOf().stamp).toBe("none");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("triangle");
  });

  it("an opened card on the triangle (an FCA import) keeps it through off and on", () => {
    const style: FrameStyle = { template: "sourcematerial", ...NEW_CARD_ANATOMY, stamp: "triangle" };
    render(<Harness frameStyle={style} stored={style} rarity="uncommon" />);
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("none");
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("triangle");
  });

  it("with no triangle to restore the switch is as before: a rare's Auto, a common's oval; picking Oval forgets the triangle", () => {
    render(<Harness frameStyle={{ template: "sourcematerial", ...NEW_CARD_ANATOMY, stamp: "none" }} rarity="rare" />);
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("auto");
    fireEvent.click(screen.getByRole("radio", { name: "Triangle" }));
    fireEvent.click(screen.getByRole("radio", { name: "Oval" }));
    fireEvent.click(screen.getByRole("radio", { name: "Never" }));
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("auto");
    cleanup();
    render(<Harness frameStyle={{ template: "sourcematerial", ...NEW_CARD_ANATOMY, stamp: "none" }} rarity="common" />);
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("oval");
  });

  it("an uncommon on the triangle answers the matte grey triangle; Auto answers no stamp (the oval's rule)", () => {
    render(<Harness frameStyle={{ template: "sourcematerial", ...NEW_CARD_ANATOMY }} rarity="uncommon" />);
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Uncommon → no stamp");
    fireEvent.click(screen.getByRole("radio", { name: "Triangle" }));
    expect(styleOf().stamp).toBe("triangle");
    expect(stampSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("stamp-answer").textContent).toBe("Uncommon → matte grey triangle");
    expect(holoStampAnswer("triangle", { cardType: "creature", rarity: "uncommon" }, "oval", "triangle")).toBe("Uncommon → matte grey triangle");
  });

  it("the three-chip frames are unchanged: M15's oval and the Universes Beyond triangle keep Auto / Always / Never and their help", () => {
    render(<Harness frameStyle={{ template: "m15", ...NEW_CARD_ANATOMY }} rarity="rare" />);
    expect(chipNames()).toEqual(["Auto: rares & mythics", "Always", "Never"]);
    expect(tabStops()).toHaveLength(1);
    expect(document.getElementById("anatomy-stamp-help")?.textContent).not.toBe(TWO_SHAPE_STAMP_HELP);
    // Always, Never, the switch: "auto" as before (no shape is remembered).
    fireEvent.click(screen.getByRole("radio", { name: "Always" }));
    fireEvent.click(screen.getByRole("radio", { name: "Never" }));
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("auto");
    cleanup();
    render(<Harness frameStyle={{ template: "m15ub", ...NEW_CARD_ANATOMY }} rarity="common" />);
    expect(chipNames()).toEqual(["Auto: every rarity", "Always", "Never"]);
    expect(document.getElementById("anatomy-stamp-help")?.textContent).toBe(TRIANGLE_STAMP_HELP);
    fireEvent.click(screen.getByRole("radio", { name: "Always" }));
    expect(styleOf().stamp).toBe("triangle");
    fireEvent.click(stampSwitch()!);
    fireEvent.click(stampSwitch()!);
    expect(styleOf().stamp).toBe("auto");
  });
});

describe("the chip examples", () => {
  it("read the card's letter and number — a token's T, an emblem's E, a sample number when none is filled", () => {
    expect(collectorStyleExamples({ cardType: "creature", rarity: "rare", collectorNumber: "107/281" })).toEqual({ "2023": "R 0107", "2015": "107/281 R" });
    expect(collectorStyleExamples({ cardType: "token", rarity: "rare", collectorNumber: "1/16" })).toEqual({ "2023": "T 0001", "2015": "001/016 T" });
    expect(collectorStyleExamples({ cardType: "emblem", collectorNumber: "24" })).toEqual({ "2023": "E 0024", "2015": "024 E" });
    expect(collectorStyleExamples({ cardType: "creature", rarity: null, collectorNumber: null })).toEqual({ "2023": "R 0040", "2015": "040/281 R" });
  });
});
