// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { DfcFaceTypeSection, DfcIconFamilySection } from "@/components/creator/panels/dfc-setup-sections";
import { BackFaceLockedRows, BackFaceTypeSection } from "@/components/creator/panels/back-face-panels";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { EMPTY_BACK_FACE, type FormValues } from "@/lib/creator/form-types";
import type { DfcLayout } from "@/lib/cards/dfc";

// ---------------------------------------------------------------------------
// TODO 5.13a — nothing is offered: the planeswalker is a double-faced face
// type and the spark an icon family, yet the Card step shows neither, exactly
// as before — no Planeswalker chip on the Front face or Back face rows (not
// even while the back HOLDS that type: a split's right half carried onto
// Battle / Transform, where no chip is picked and the row reads "Creature").
// Since TODO 5.13b the transform walker bodies exist, but the chips wait for
// the walker face's editor (5.13d, WALKER_FACES_IN_CREATOR); the Spark chip
// shows over a planeswalker back (owner Q3: 5.13d passes the type) or where a
// card already holds the family.
// ---------------------------------------------------------------------------

afterEach(cleanup);

const chips = (group: string) =>
  within(screen.getByRole("radiogroup", { name: group }))
    .getAllByRole("radio")
    .map((chip) => `${(chip.textContent ?? "").split(/(?=[A-Z][a-z]+ isn't|Frames|M15)/)[0]}${chip.getAttribute("aria-checked") === "true" ? "*" : ""}`);

function defaults(over: Partial<FormValues>): FormValues {
  return {
    card_type: "battle",
    supertype: "",
    subtypes_text: "",
    color_identity: ["white"],
    frame_style: { template: "battle" },
    back_face: { ...EMPTY_BACK_FACE },
    ...over,
  } as Partial<FormValues> as FormValues;
}

function BackHarness({ values, layout }: { values: Partial<FormValues>; layout: DfcLayout }) {
  const methods = useForm<FormValues>({ defaultValues: defaults(values) });
  return (
    <FormProvider {...methods}>
      <BackFaceTypeSection layout={layout} backBody={null} />
      <BackFaceLockedRows frontColorIdentity={["white"]} />
    </FormProvider>
  );
}

const SIX = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Land"];

describe("the Card step's double-faced rows offer no walker piece", () => {
  it("the Front face row: wave 1's six, no Planeswalker chip", () => {
    const verified = new Set(["m15dfcfront", "m15dfclandfront", "m15mdfcfront", "m15mdfclandfront"].map((t) => frameComboKey(t as never, "g")));
    for (const kind of ["transform", "mdfc"] as const) {
      render(<DfcFaceTypeSection kind={kind} cardType="creature" colorKey="g" verifiedKeys={verified} />);
      const names = chips("Front face type");
      expect(names, kind).toHaveLength(6);
      expect(names.some((name) => /planeswalker/i.test(name)), kind).toBe(false);
      cleanup();
    }
  });

  it("the Back face row: the six, and a back typed Planeswalker picks none and reads \"Creature\" — as before 5.13a", () => {
    for (const layout of ["transform", "modal"] as const) {
      render(<BackHarness layout={layout} values={{ back_face: { ...EMPTY_BACK_FACE, card_type: "creature" } }} />);
      expect(chips("Back face type").map((name) => name.replace(/\*$/, "")), layout).toEqual(SIX);
      expect(chips("Back face type").filter((name) => name.endsWith("*")), layout).toEqual(["Creature*"]);
      cleanup();
      render(<BackHarness layout={layout} values={{ back_face: { ...EMPTY_BACK_FACE, card_type: "planeswalker" } }} />);
      expect(chips("Back face type"), layout).toEqual(SIX);
      expect(screen.getByTestId("dfc-back-type").textContent, layout).toMatch(/^Back faceCreature/);
      // The locked rows (an edit / remix) say "Creature" too.
      expect(screen.getByTestId("dfc-back-type-locked").textContent, layout).toBe("Back face type: Creature");
      cleanup();
    }
  });

  it("the Transform icons row: the five pairs; the spark only over a planeswalker back (owner Q3) or where the card holds it", () => {
    const onChange = vi.fn();
    for (const backFaceType of [undefined, "creature", "planeswalker"]) {
      for (const family of ["arrows", "spark"]) {
        render(<DfcIconFamilySection family={family} onChange={onChange} backFaceType={backFaceType} />);
        const names = chips("Transform icon family");
        const spark = backFaceType === "planeswalker" || family === "spark";
        expect(names, `${backFaceType}/${family}`).toHaveLength(spark ? 6 : 5);
        expect(names.some((name) => /spark/i.test(name)), `${backFaceType}/${family}`).toBe(spark);
        // A stored "spark" reads as the spark since its back exists (5.13b).
        expect(names.filter((name) => name.endsWith("*")), `${backFaceType}/${family}`).toEqual([expect.stringMatching(family === "spark" ? /^Spark/ : /^Arrows/)]);
        cleanup();
      }
    }
  });
});
