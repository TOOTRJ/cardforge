// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import {
  BORDERLESS_NO_FACE,
  BORDERLESS_NO_WALKER_FACE,
  DfcFaceTypeSection,
  DfcIconFamilySection,
} from "@/components/creator/panels/dfc-setup-sections";
import {
  WALKER_BACK_COLOURLESS,
  WALKER_BACK_NOT_IN_BACK_COLOUR,
  WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR,
  WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR,
  walkerSwitchChipWords,
} from "@/lib/creator/walker-front-pair";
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
// only (owner Q3) and never on the land front — nor on a walker front (#904,
// owner Q2). The Front face's Planeswalker chip lights only where, in the
// colour it will wear, the walker front AND the walker back body behind it
// are verified — or switches the card's colour onto one where both are
// (#904's note: a planeswalker front types its back a planeswalker, and a
// card on an unverified back can't save; #907's check).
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
  it("the Front face row: the six and the Planeswalker, on its walker front where verified (with the walker back behind it)", () => {
    const verified = new Set(
      ["m15dfcfront", "m15dfclandfront", "m15mdfcfront", "m15mdfclandfront", "m15pwdfcfront", "m15pwdfcback", "m15pwmdfcfront", "m15pwmdfcback"].map((t) =>
        frameComboKey(t as never, "g"),
      ),
    );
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

  it("the Transform icons row: the spark over a planeswalker back only (owner Q3), never on the land front nor a walker front (#904, owner Q2)", () => {
    const onChange = vi.fn();
    for (const [backFaceType, frontTemplate, spark] of [
      [undefined, "m15dfcfront", false],
      ["creature", "m15dfcfront", false],
      ["planeswalker", "m15dfcfront", true],
      ["planeswalker", "m15pwdfcfront", false],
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

describe("the Front face's Planeswalker chip asks the walker back body too (#904's note)", () => {
  const keys = (pairs: [string, string][]) => new Set(pairs.map(([t, k]) => frameComboKey(t as never, k)));
  const front = () => chip("Front face type", /^Planeswalker/);

  it("the walker front ticked but no walker back: off, “Frames awaiting verification”, inert — never a card that can't save", () => {
    for (const [kind, frontBody] of [["transform", "m15pwdfcfront"], ["mdfc", "m15pwmdfcfront"]] as const) {
      const onPick = vi.fn();
      render(<DfcFaceTypeSection kind={kind} cardType="creature" colorKey="g" verifiedKeys={keys([["m15dfcfront", "g"], ["m15mdfcfront", "g"], [frontBody, "g"]])} onPick={onPick} />);
      expect(chipOff(front()), kind).toBe(true);
      expect(front().textContent, kind).toMatch(/Frames awaiting verification/);
      // (Verified nowhere: the Soon badge, as every frame awaiting a tick.)
      expect(front().textContent, kind).toMatch(/Soon$/);
      front().click();
      expect(onPick, kind).not.toHaveBeenCalled();
      // The other face types are untouched.
      expect(chipOff(chip("Front face type", /^Creature/)), kind).toBe(false);
      cleanup();
    }
  });

  it("…and with the walker back body its layout derives ticked in the card's colour: on (transform ▼ back, modal walker back)", () => {
    for (const [kind, frontBody, backBody] of [["transform", "m15pwdfcfront", "m15pwdfcback"], ["mdfc", "m15pwmdfcfront", "m15pwmdfcback"]] as const) {
      render(<DfcFaceTypeSection kind={kind} cardType="creature" colorKey="g" verifiedKeys={keys([[frontBody, "g"], [backBody, "g"]])} />);
      expect(chipOff(front()), kind).toBe(false);
      cleanup();
    }
  });

  it("a transform card's back body is its FAMILY's: the 2016–22 families the left back; the spark reads as the arrows on a walker front (owner Q2)", () => {
    const arrowsOnly = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]);
    const leftOnly = keys([["m15pwdfcfront", "g"], ["m15pwdfcbackleft", "g"]]);
    const sparkOnly = keys([["m15pwdfcfront", "g"], ["m15pwdfcbackspark", "g"]]);
    for (const [family, verified, on] of [
      ["arrows", arrowsOnly, true],
      ["arrows", leftOnly, false],
      [null, arrowsOnly, true],
      ["sunmoon", leftOnly, true],
      ["sunmoon", arrowsOnly, false],
      ["fan", leftOnly, true],
      ["spark", arrowsOnly, true],
      ["spark", sparkOnly, false],
    ] as const) {
      render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="g" verifiedKeys={verified} family={family} />);
      expect(chipOff(front()), `${family}`).toBe(!on);
      cleanup();
    }
  });

  it("the pair verified in another colour: on, and says picking it switches the colour — no Soon badge; a front and a back verified in two DIFFERENT colours are no pair", () => {
    // The front ticked in green and red, the back in red alone.
    const onPick = vi.fn();
    const verified = keys([["m15pwdfcfront", "g"], ["m15pwdfcfront", "r"], ["m15pwdfcback", "r"]]);
    render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="g" verifiedKeys={verified} onPick={onPick} />);
    expect(chipOff(front())).toBe(false);
    // (The front is in green: the BACK is what blocks it there — named.)
    expect(front().textContent).toContain(walkerSwitchChipWords("back"));
    expect(front().textContent).not.toMatch(/Soon/);
    front().click();
    expect(onPick).toHaveBeenCalledWith("planeswalker");
    cleanup();
    // In red the pair is there: the plain chip.
    render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="r" verifiedKeys={verified} />);
    expect(chipOff(front())).toBe(false);
    expect(front().textContent).not.toMatch(/picking it switches the colour/);
    cleanup();
    // The front in green alone and the back in red alone: no colour holds
    // both, so no switch — off, awaiting, with the badge.
    render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="u" verifiedKeys={keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "r"]])} />);
    expect(chipOff(front())).toBe(true);
    expect(front().textContent).toMatch(/Frames awaiting verification/);
    expect(front().textContent).toMatch(/Soon$/);
  });

  it("a back with its OWN colour is asked in that colour — and where that colour is the blocker, the chip says so (a colourless back in the walker face's own words), no Soon badge", () => {
    const greenPair = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]);
    render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="g" verifiedKeys={greenPair} backColorKey="g" />);
    expect(chipOff(front())).toBe(false);
    cleanup();
    for (const [backColorKey, words] of [["u", WALKER_BACK_NOT_IN_BACK_COLOUR], ["c", WALKER_BACK_COLOURLESS]] as const) {
      const onPick = vi.fn();
      render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="g" verifiedKeys={greenPair} backColorKey={backColorKey} onPick={onPick} />);
      expect(chipOff(front()), backColorKey).toBe(true);
      expect(front().textContent, backColorKey).toContain(words);
      expect(front().textContent, backColorKey).not.toMatch(/Frames awaiting verification|Soon/);
      front().click();
      expect(onPick, backColorKey).not.toHaveBeenCalled();
      cleanup();
    }
    // The front in green, the walker back in red, the back's own blue: a red
    // back would save — the back's colour is the blocker, never "waits"
    // (#907 round 3).
    render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="g" verifiedKeys={keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "r"]])} backColorKey="u" />);
    expect(chipOff(front())).toBe(true);
    expect(front().textContent).toContain(WALKER_BACK_NOT_IN_BACK_COLOUR);
    expect(front().textContent).not.toMatch(/Frames awaiting verification|Soon/);
    cleanup();
    // …the walker back verified nowhere: it waits.
    render(<DfcFaceTypeSection kind="transform" cardType="creature" colorKey="g" verifiedKeys={keys([["m15pwdfcfront", "g"]])} backColorKey="u" />);
    expect(front().textContent).toMatch(/Frames awaiting verification/);
    expect(front().textContent).toMatch(/Soon$/);
    cleanup();
    // A colourless back is a blocker even where its walker body is ticked in
    // `c` (the modal walker back has a real `c` master).
    render(<DfcFaceTypeSection kind="mdfc" cardType="creature" colorKey="g" verifiedKeys={keys([["m15pwmdfcfront", "g"], ["m15pwmdfcback", "g"], ["m15pwmdfcback", "c"]])} backColorKey="c" />);
    expect(chipOff(front())).toBe(true);
    expect(front().textContent).toContain(WALKER_BACK_COLOURLESS);
  });

  it("never colourless (#907 round 3): with the walker bodies ticked in `c`, a colourless card's chip switches off `c` (or waits), and `c` is never a switch target", () => {
    const inC = [["m15pwmdfcfront", "c"], ["m15pwmdfcback", "c"]] as [string, string][];
    // A colourless modal card, the pair in `c` alone: off, waiting.
    render(<DfcFaceTypeSection kind="mdfc" cardType="artifact" colorKey="c" verifiedKeys={keys(inC)} />);
    expect(chipOff(front())).toBe(true);
    expect(front().textContent).toMatch(/Frames awaiting verification/);
    cleanup();
    // …the pair in green too: on, saying a walker face is never colourless.
    render(<DfcFaceTypeSection kind="mdfc" cardType="artifact" colorKey="c" verifiedKeys={keys([...inC, ["m15pwmdfcfront", "g"], ["m15pwmdfcback", "g"]])} />);
    expect(chipOff(front())).toBe(false);
    expect(front().textContent).toContain(walkerSwitchChipWords("colourless"));
    cleanup();
    // A green card with the pair in `c` alone: waits — never a switch to `c`.
    render(<DfcFaceTypeSection kind="mdfc" cardType="creature" colorKey="g" verifiedKeys={keys(inC)} />);
    expect(chipOff(front())).toBe(true);
    expect(front().textContent).toMatch(/Frames awaiting verification/);
  });

  it("the chip already picked stays as it is", () => {
    render(<DfcFaceTypeSection kind="transform" cardType="planeswalker" colorKey="g" verifiedKeys={keys([["m15pwdfcfront", "g"]])} />);
    expect(front().getAttribute("aria-checked")).toBe("true");
    expect(chipOff(front())).toBe(false);
  });
});

describe("the Transform icons row on a walker front keeps a verified walker back (#907's follow-up)", () => {
  const keys = (pairs: [string, string][]) => new Set(pairs.map(([t, k]) => frameComboKey(t as never, k)));
  const family = (name: RegExp) => chip("Transform icon family", name);
  const LEFT = [/^Sun \/ moon/, /^Moon \/ Emrakul/, /^Compass \/ land/, /^Fans/];

  it("a family whose walker back isn't verified in the card's colour is off, inert, with its reason; the families whose back is, on", () => {
    const onChange = vi.fn();
    // The ▼ walker back ticked in green, the 2016–22 left back nowhere.
    render(
      <DfcIconFamilySection
        family="arrows"
        onChange={onChange}
        backFaceType="planeswalker"
        frontTemplate="m15pwdfcfront"
        colorKey="g"
        verifiedKeys={keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]])}
      />,
    );
    for (const name of LEFT) {
      expect(chipOff(family(name)), String(name)).toBe(true);
      expect(family(name).textContent, String(name)).toContain(WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR);
      family(name).click();
    }
    expect(onChange).not.toHaveBeenCalled();
    expect(chipOff(family(/^Arrows/))).toBe(false);
    cleanup();
    // The left back ticked in green too: every family on, with its own words.
    render(
      <DfcIconFamilySection
        family="arrows"
        onChange={onChange}
        backFaceType="planeswalker"
        frontTemplate="m15pwdfcfront"
        colorKey="g"
        verifiedKeys={keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"], ["m15pwdfcbackleft", "g"]])}
      />,
    );
    for (const name of LEFT) expect(chipOff(family(name)), String(name)).toBe(false);
    family(/^Sun \/ moon/).click();
    expect(onChange).toHaveBeenCalledWith("sunmoon");
  });

  it("a back with its own colour is asked in it, and the chip names the back face's colour", () => {
    const leftInBlue = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "u"], ["m15pwdfcbackleft", "u"]]);
    render(<DfcIconFamilySection family="arrows" onChange={vi.fn()} backFaceType="planeswalker" frontTemplate="m15pwdfcfront" colorKey="g" backColorKey="u" verifiedKeys={leftInBlue} />);
    expect(chipOff(family(/^Sun \/ moon/))).toBe(false);
    cleanup();
    render(<DfcIconFamilySection family="arrows" onChange={vi.fn()} backFaceType="planeswalker" frontTemplate="m15pwdfcfront" colorKey="g" backColorKey="r" verifiedKeys={leftInBlue} />);
    expect(chipOff(family(/^Sun \/ moon/))).toBe(true);
    expect(family(/^Sun \/ moon/).textContent).toContain(WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR);
  });

  it("the family already picked stays — a stored card keeps its back as stored", () => {
    // Stored on the sun / moon, whose left back isn't ticked (any more).
    render(
      <DfcIconFamilySection
        family="sunmoon"
        onChange={vi.fn()}
        backFaceType="planeswalker"
        frontTemplate="m15pwdfcfront"
        colorKey="g"
        backColorKey="g"
        verifiedKeys={keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]])}
      />,
    );
    expect(family(/^Sun \/ moon/).getAttribute("aria-checked")).toBe("true");
    expect(chipOff(family(/^Sun \/ moon/))).toBe(false);
    expect(chipOff(family(/^Arrows/))).toBe(false);
    expect(chipOff(family(/^Fans/))).toBe(true);
  });

  it("an edit's stored back body: a family that derives it again is on, ticked or not (the save keeps an unchanged body)", () => {
    render(
      <DfcIconFamilySection
        family="sunmoon"
        onChange={vi.fn()}
        backFaceType="planeswalker"
        frontTemplate="m15pwdfcfront"
        colorKey="g"
        backColorKey="g"
        verifiedKeys={keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]])}
        storedBackBody="m15pwdfcbackleft"
      />,
    );
    for (const name of LEFT) expect(chipOff(family(name)), String(name)).toBe(false);
    expect(chipOff(family(/^Arrows/))).toBe(false);
  });

  it("any other front: nothing asked — a spell front's families are as before", () => {
    render(<DfcIconFamilySection family="arrows" onChange={vi.fn()} backFaceType="planeswalker" frontTemplate="m15dfcfront" colorKey="g" verifiedKeys={new Set()} />);
    for (const name of [/^Arrows/, ...LEFT, /^Spark/]) expect(chipOff(family(name)), String(name)).toBe(false);
  });
});
