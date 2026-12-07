// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { DfcFaceTypeSection, DfcIconFamilySection } from "@/components/creator/panels/dfc-setup-sections";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 5.13a — nothing is offered: the planeswalker is a double-faced face
// type and the spark an icon family, yet with no walker body the Card step
// shows neither — no Planeswalker chip on the Front face row, no Spark chip
// on the Transform icons row (owner Q3: the spark only with a planeswalker
// back, which no card can have before the walker bodies).
// ---------------------------------------------------------------------------

afterEach(cleanup);

const chipNames = (group: string) =>
  within(screen.getByRole("radiogroup", { name: group }))
    .getAllByRole("radio")
    .map((chip) => chip.textContent ?? "");

describe("the Card step's double-faced rows offer no walker piece", () => {
  it("the Front face row: wave 1's six, no Planeswalker chip", () => {
    const verified = new Set(["m15dfcfront", "m15dfclandfront", "m15mdfcfront", "m15mdfclandfront"].map((t) => frameComboKey(t as never, "g")));
    for (const kind of ["transform", "mdfc"] as const) {
      render(<DfcFaceTypeSection kind={kind} cardType="creature" colorKey="g" verifiedKeys={verified} />);
      const names = chipNames("Front face type");
      expect(names, kind).toHaveLength(6);
      expect(names.some((name) => /planeswalker/i.test(name)), kind).toBe(false);
      cleanup();
    }
  });

  it("the Transform icons row: the five pairs — the spark only over a planeswalker back", () => {
    const onChange = vi.fn();
    render(<DfcIconFamilySection family="arrows" onChange={onChange} />);
    expect(chipNames("Transform icon family").some((name) => /spark/i.test(name))).toBe(false);
    expect(chipNames("Transform icon family")).toHaveLength(5);
    cleanup();
    render(<DfcIconFamilySection family="arrows" onChange={onChange} backFaceType="creature" />);
    expect(chipNames("Transform icon family")).toHaveLength(5);
    cleanup();
    // (5.13d passes the back's type: a planeswalker back offers it.)
    render(<DfcIconFamilySection family="arrows" onChange={onChange} backFaceType="planeswalker" />);
    expect(chipNames("Transform icon family").some((name) => /spark/i.test(name))).toBe(true);
  });
});
