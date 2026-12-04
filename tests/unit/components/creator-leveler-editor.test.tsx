// @vitest-environment happy-dom
import { useEffect, useRef, type ReactNode } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LevelerEditor } from "@/components/creator/panels/leveler-editor";
import { AbilitiesPanel } from "@/components/creator/panels/abilities-panel";
import type { PipTextEditorHandle } from "@/components/creator/pip-text-editor";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Text step's level editor is a VIEW of the one rules text:
// opening a card writes nothing (an edit never changes a field its maker
// didn't touch), a level's P/T or range writes Scryfall's shape back, the
// second range follows the first (owner decision 9a), and on the leveler
// frame the Card step's P/T inputs are the BASE power / toughness.
// ---------------------------------------------------------------------------

const CARAVAN_ESCORT = "Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-4\n2/2\nLEVEL 5+\n5/5\nFirst strike";

/** The form's rules text as the editor last wrote it (read in an effect). */
const latest = { rules: "" };
function Probe() {
  const rules = useWatch({ name: "rules_text" }) as string;
  useEffect(() => {
    latest.rules = rules;
  });
  return null;
}

function Harness({ rulesText, children }: { rulesText: string; children?: ReactNode }) {
  const form = useForm({
    defaultValues: {
      rules_text: rulesText,
      card_type: "creature",
      subtypes_text: "Human Knight",
      supertype: "",
      frame_style: { template: "m15leveler", finish: "regular" },
      color_identity: ["white"],
      cost: "{W}",
      rarity: "common",
      flavor_text: "",
      power: "1",
      toughness: "1",
    },
  });
  const ref = useRef<PipTextEditorHandle | null>(null);
  return (
    <FormProvider {...form}>
      <LevelerEditor rulesTextRef={ref} onInsertSymbol={() => {}} />
      {children}
      <Probe />
    </FormProvider>
  );
}

afterEach(() => cleanup());

describe("the leveler editor (components/creator/panels/leveler-editor.tsx)", () => {
  it("shows a stored card's levels and writes nothing on open", () => {
    render(<Harness rulesText={CARAVAN_ESCORT} />);
    expect((screen.getByLabelText("First level's lowest level") as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText("First level's highest level") as HTMLInputElement).value).toBe("4");
    expect(screen.getByTestId("leveler-second-range").textContent).toBe("Level 5+");
    expect((screen.getByLabelText("Level 5+ power") as HTMLInputElement).value).toBe("5");
    expect(latest.rules).toBe(CARAVAN_ESCORT);
  });

  it("writes a level's new P/T back into the text, in Scryfall's shape", () => {
    render(<Harness rulesText={CARAVAN_ESCORT} />);
    fireEvent.change(screen.getByLabelText("Level 1-4 power"), { target: { value: "3" } });
    expect(latest.rules).toBe(CARAVAN_ESCORT.replace("LEVEL 1-4\n2/2", "LEVEL 1-4\n3/2"));
  });

  it("moves the second range when the first one's end changes", () => {
    render(<Harness rulesText={CARAVAN_ESCORT} />);
    fireEvent.change(screen.getByLabelText("First level's highest level"), { target: { value: "6" } });
    expect(latest.rules).toContain("LEVEL 1-6\n2/2\nLEVEL 7+");
    expect(screen.getByTestId("leveler-second-range").textContent).toBe("Level 7+");
  });

  it("keeps the text while a range number isn't one, and says why", () => {
    render(<Harness rulesText={CARAVAN_ESCORT} />);
    fireEvent.change(screen.getByLabelText("First level's highest level"), { target: { value: "" } });
    expect(latest.rules).toBe(CARAVAN_ESCORT);
    expect(screen.getByTestId("leveler-range-note")).toBeTruthy();
  });

  it("adds the Level up line when the top band has none", () => {
    render(<Harness rulesText="LEVEL 1-2\n1/1\nLEVEL 3+\n2/2" />);
    fireEvent.click(screen.getByTestId("leveler-add-level-up"));
    expect(latest.rules.startsWith("Level up {1} ({1}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-2")).toBe(true);
  });

  it("labels the Card step's P/T as the BASE power / toughness on the leveler frame", () => {
    render(
      <Harness rulesText={CARAVAN_ESCORT}>
        <AbilitiesPanel statVis={{ pt: true, loyalty: false, defense: false }} />
      </Harness>,
    );
    expect(screen.getByText("Base power")).toBeTruthy();
    expect(screen.getByText("Base toughness")).toBeTruthy();
  });
});
