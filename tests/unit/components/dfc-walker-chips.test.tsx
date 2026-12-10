// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { BORDERLESS_NO_FACE, BORDERLESS_NO_WALKER_FACE, DfcFaceTypeSection, DfcIconFamilySection } from "@/components/creator/panels/dfc-setup-sections";
import { BACK_WALKER_AWAITING, BackFaceLockedRows, BackFaceTypeSection } from "@/components/creator/panels/back-face-panels";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { DFC_SAGA_FRONT_NO_WALKER_BACK, DFC_WALKER_FRONT_NEEDS_WALKER_BACK } from "@/lib/cards/dfc-gate";
import { EMPTY_BACK_FACE, type FormValues } from "@/lib/creator/form-types";
import type { DfcLayout } from "@/lib/cards/dfc";
import { chipOff } from "@/tests/unit/helpers/chip";

// ---------------------------------------------------------------------------
// TODO 5.13d — the walker faces' chips (WALKER_FACES_IN_CREATOR, on with the
// save's WALKER_FACES_SAVABLE): the Front face and Back face rows offer the
// Planeswalker; the Back face row keeps it off where print never made it
// (under the double-faced saga front) and offers a walker front's back
// nothing else (a walker front turns into a walker), and off with "Frames
// awaiting verification" until a walker back body is published in some
// colour; the Transform icons row offers the spark over a planeswalker back
// only (owner Q3) and never on the land front.
// ---------------------------------------------------------------------------

afterEach(cleanup);

// A chip's label: its leading word (the type, or the family's name).
const LABEL = /^(Creature|Instant|Sorcery|Artifact|Enchantment|Land|Planeswalker|Arrows|Sun \/ moon|Moon \/ Emrakul|Compass \/ land|Fans|Spark \/ planeswalker)/;
const chips = (group: string) =>
  within(screen.getByRole("radiogroup", { name: group }))
    .getAllByRole("radio")
    .map((chip) => `${LABEL.exec(chip.textContent ?? "")?.[1] ?? chip.textContent}${chip.getAttribute("aria-checked") === "true" ? "*" : ""}`);
const chip = (group: string, name: RegExp) => within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name });

function defaults(over: Partial<FormValues>): FormValues {
  return {
    card_type: "creature",
    supertype: "",
    subtypes_text: "",
    color_identity: ["white"],
    frame_style: { template: "m15dfcfront" },
    back_face: { ...EMPTY_BACK_FACE },
    ...over,
  } as Partial<FormValues> as FormValues;
}

function BackHarness({ values, layout, verified = null }: { values: Partial<FormValues>; layout: DfcLayout; verified?: ReadonlySet<string> | null }) {
  const methods = useForm<FormValues>({ defaultValues: defaults(values) });
  return (
    <FormProvider {...methods}>
      <BackFaceTypeSection layout={layout} backBody={null} verifiedFrameKeys={verified} />
      <BackFaceLockedRows frontColorIdentity={["white"]} />
    </FormProvider>
  );
}

const SEVEN = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Land", "Planeswalker"];

describe("the Card step's double-faced rows offer the walker faces (TODO 5.13d)", () => {
  it("the Front face row: the six and the Planeswalker, on its walker front where verified", () => {
    const verified = new Set(["m15dfcfront", "m15dfclandfront", "m15mdfcfront", "m15mdfclandfront", "m15pwdfcfront", "m15pwmdfcfront"].map((t) => frameComboKey(t as never, "g")));
    for (const kind of ["transform", "mdfc"] as const) {
      render(<DfcFaceTypeSection kind={kind} cardType="creature" colorKey="g" verifiedKeys={verified} />);
      expect(chips("Front face type").map((name) => name.replace(/\*$/, "")), kind).toEqual(SEVEN);
      expect(chipOff(chip("Front face type", /^Planeswalker/)), kind).toBe(false);
      cleanup();
      // Its walker front verified nowhere: dark, with the reason.
      render(<DfcFaceTypeSection kind={kind} cardType="creature" colorKey="g" verifiedKeys={new Set()} />);
      expect(chip("Front face type", /^Planeswalker/).textContent, kind).toMatch(/Frames awaiting verification/);
      cleanup();
    }
  });

  it("a borderless card: the Front face's Planeswalker chip is off in the walker's own words, never the land's (#904 check, F3)", () => {
    const verified = new Set(["m15borderlessdfcfront", "m15pwdfcfront"].map((t) => frameComboKey(t as never, "g")));
    render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="g" verifiedKeys={verified} look="borderless" />);
    expect(chipOff(chip("Front face type", /^Planeswalker/))).toBe(true);
    expect(chip("Front face type", /^Planeswalker/).textContent).toContain(BORDERLESS_NO_WALKER_FACE);
    expect(chip("Front face type", /^Land/).textContent).toContain(BORDERLESS_NO_FACE);
  });

  it("the Back face row: the seven; a back typed Planeswalker picks its chip", () => {
    for (const layout of ["transform", "modal"] as const) {
      render(<BackHarness layout={layout} values={{ back_face: { ...EMPTY_BACK_FACE, card_type: "creature" } }} />);
      expect(chips("Back face type").map((name) => name.replace(/\*$/, "")), layout).toEqual(SEVEN);
      expect(chips("Back face type").filter((name) => name.endsWith("*")), layout).toEqual(["Creature*"]);
      cleanup();
      render(<BackHarness layout={layout} values={{ back_face: { ...EMPTY_BACK_FACE, card_type: "planeswalker" } }} />);
      expect(chips("Back face type").filter((name) => name.endsWith("*")), layout).toEqual(["Planeswalker*"]);
      expect(screen.getByTestId("dfc-back-type").textContent, layout).toMatch(/^Back facePlaneswalker/);
      expect(screen.getByTestId("dfc-back-type-locked").textContent, layout).toBe("Back face type: Planeswalker");
      cleanup();
    }
  });

  it("never-printed backs are off with their reason: a walker front's back is a walker; the saga front's never one", () => {
    render(<BackHarness layout="transform" values={{ card_type: "planeswalker", frame_style: { template: "m15pwdfcfront" }, back_face: { ...EMPTY_BACK_FACE, card_type: "planeswalker" } }} />);
    for (const name of [/^Creature/, /^Land/, /^Instant/]) {
      expect(chipOff(chip("Back face type", name)), String(name)).toBe(true);
      expect(chip("Back face type", name).textContent).toContain(DFC_WALKER_FRONT_NEEDS_WALKER_BACK);
    }
    expect(chipOff(chip("Back face type", /^Planeswalker/))).toBe(false);
    cleanup();
    render(<BackHarness layout="transform" values={{ card_type: "enchantment", frame_style: { template: "sagadfcfront" }, back_face: { ...EMPTY_BACK_FACE, card_type: "creature" } }} />);
    expect(chipOff(chip("Back face type", /^Planeswalker/))).toBe(true);
    expect(chip("Back face type", /^Planeswalker/).textContent).toContain(DFC_SAGA_FRONT_NO_WALKER_BACK);
    expect(chipOff(chip("Back face type", /^Creature/))).toBe(false);
  });

  it("the Planeswalker back is off until a walker back body is published in some colour (the family's: the spark's back for the spark)", () => {
    const none = new Set([frameComboKey("m15dfcback", "w")]);
    render(<BackHarness layout="transform" values={{}} verified={none} />);
    expect(chipOff(chip("Back face type", /^Planeswalker/))).toBe(true);
    expect(chip("Back face type", /^Planeswalker/).textContent).toContain(BACK_WALKER_AWAITING);
    cleanup();
    render(<BackHarness layout="transform" values={{}} verified={new Set([frameComboKey("m15pwdfcback", "r")])} />);
    expect(chipOff(chip("Back face type", /^Planeswalker/))).toBe(false);
    cleanup();
    render(<BackHarness layout="modal" values={{ frame_style: { template: "m15mdfcfront" } }} verified={new Set([frameComboKey("m15pwmdfcback", "u")])} />);
    expect(chipOff(chip("Back face type", /^Planeswalker/))).toBe(false);
  });

  it("the Transform icons row: the spark over a planeswalker back only (owner Q3), never on the land front", () => {
    const onChange = vi.fn();
    for (const [backFaceType, frontTemplate, spark] of [
      [undefined, "m15dfcfront", false],
      ["creature", "m15dfcfront", false],
      ["planeswalker", "m15dfcfront", true],
      ["planeswalker", "m15pwdfcfront", true],
      ["planeswalker", "m15dfclandfront", false],
    ] as const) {
      render(<DfcIconFamilySection family="arrows" onChange={onChange} backFaceType={backFaceType} frontTemplate={frontTemplate} />);
      const names = chips("Transform icon family");
      expect(names.some((name) => /spark/i.test(name)), `${backFaceType}/${frontTemplate}`).toBe(spark);
      cleanup();
    }
    // A card that wears it shows it picked (a stored row).
    render(<DfcIconFamilySection family="spark" onChange={onChange} backFaceType="creature" frontTemplate="m15dfcfront" />);
    expect(chips("Transform icon family").filter((name) => name.endsWith("*"))).toEqual([expect.stringMatching(/^Spark/)]);
  });
});
