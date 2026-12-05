// @vitest-environment happy-dom
import { useEffect, useRef, type ReactNode } from "react";
import { FormProvider, useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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

/** The harness's form, for a test that resets it as CardCreatorForm does. */
const harness: { form: UseFormReturn<Record<string, unknown>> | null } = { form: null };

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
  useEffect(() => {
    harness.form = form as unknown as UseFormReturn<Record<string, unknown>>;
  });
  return (
    <FormProvider {...form}>
      <LevelerEditor rulesTextRef={ref} onInsertSymbol={() => {}} />
      {children}
      <Probe />
    </FormProvider>
  );
}

afterEach(() => cleanup());

/** A pip editor box (contenteditable, named by `data-field`) typed into. */
async function typeRich(name: string, value: string) {
  const el = document.querySelector(`[data-field="${name}"]`);
  if (!el) throw new Error(`no editor named ${name}`);
  await act(async () => {
    el.textContent = value;
    fireEvent.input(el);
  });
}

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

  it("re-reads its rows when the text changes under it — a paste into the top band — and the next edit writes only its part (#859 check 3)", async () => {
    render(<Harness rulesText="" />);
    // A card's whole oracle text pasted into the top band: the card draws
    // both levels, and so does the editor.
    await typeRich("leveler_intro", CARAVAN_ESCORT);
    expect(latest.rules).toBe(CARAVAN_ESCORT);
    expect((screen.getByLabelText("First level's highest level") as HTMLInputElement).value).toBe("4");
    expect(screen.getByTestId("leveler-second-range").textContent).toBe("Level 5+");
    expect((screen.getByLabelText("Level 5+ power") as HTMLInputElement).value).toBe("5");
    // (The top band box holds the Level up line alone — no level line.)
    expect(document.querySelector('[data-field="leveler_intro"]')!.textContent).not.toMatch(/LEVEL/);
    // Level 1's power: that line alone (it wrote "…First strike\nLEVEL 1-3\nLEVEL 4+").
    fireEvent.change(screen.getByLabelText("Level 1-4 power"), { target: { value: "3" } });
    expect(latest.rules).toBe(CARAVAN_ESCORT.replace("LEVEL 1-4\n2/2", "LEVEL 1-4\n3/2"));
  });

  it("shows a stored card's odd ranges as the text holds them, quiet until the maker touches them (#859 check 4)", () => {
    const lone = "Level up {1}\nLEVEL 3+\n3/3\nFlying";
    render(<Harness rulesText={lone} />);
    expect((screen.getByLabelText("First level's lowest level") as HTMLInputElement).value).toBe("3");
    expect((screen.getByLabelText("First level's highest level") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("leveler-range-note")).toBeNull();
    fireEvent.change(screen.getByLabelText("Level 3+ power"), { target: { value: "4" } });
    expect(latest.rules).toBe(lone.replace("3/3", "4/3"));
    expect(screen.queryByTestId("leveler-range-note")).toBeNull();
  });

  it("keeps a stored LEVEL 5+ after a LEVEL 1-2 (and a third level's -5) when another row changes (#859 check 4)", () => {
    const stored = "Level up {1}\nLEVEL 1-2\n1/1\nLEVEL 3-5\n2/2\nFlying\nLEVEL 6+\n4/4\nTrample";
    render(<Harness rulesText={stored} />);
    expect(screen.getByTestId("leveler-second-range").textContent).toBe("Level 3-5");
    fireEvent.change(screen.getByLabelText("Level 1-2 toughness"), { target: { value: "3" } });
    expect(latest.rules).toBe(stored.replace("1/1", "1/3"));
  });

  it("never tidies a box the maker only focused and left (an edit changes no field its maker didn't touch)", async () => {
    const typed = "Level up {1} (Tap it -- it's a test.)\nLEVEL 1-2\n1/1\nit's \"quoted\"\nLEVEL 3+\n2/2\ncan't block";
    render(<Harness rulesText={typed} />);
    for (const name of ["leveler_intro", "leveler_level_0", "leveler_level_1"]) {
      const el = document.querySelector(`[data-field="${name}"]`)!;
      fireEvent.focus(el);
      fireEvent.blur(el);
    }
    expect(latest.rules).toBe(typed);
    // …and tidies a box the maker typed in, that box alone.
    await typeRich("leveler_level_1", "can't block -- ever");
    fireEvent.blur(document.querySelector('[data-field="leveler_level_1"]')!);
    expect(latest.rules).toBe(typed.replace("can't block", "can’t block — ever"));
  });

  it("still tidies a box typed after a save when the save's refresh REBASES the form (keepValues), and forgets it when a reset replaces the text", async () => {
    const stored = "Level up {1}\nLEVEL 1-2\n1/1\nLEVEL 3+\n2/2\ncan't block";
    render(<Harness rulesText={stored} />);
    // The same-card rebase while the form is dirty (CardCreatorForm: reset
    // with keepValues): the box typed in is still the maker's.
    await typeRich("leveler_level_1", "can't block -- ever");
    await act(async () => {
      harness.form!.reset({ ...harness.form!.getValues(), rules_text: stored }, { keepValues: true, keepDirty: true, keepErrors: true });
    });
    fireEvent.blur(document.querySelector('[data-field="leveler_level_1"]')!);
    expect(latest.rules).toBe(stored.replace("can't block", "can’t block — ever"));
    // A reset that REPLACES the text (another card, the refresh of a clean
    // form): what it holds was not typed here — nothing is tidied.
    await typeRich("leveler_level_1", "can't fly -- ever");
    await act(async () => {
      harness.form!.reset({ ...harness.form!.getValues(), rules_text: stored });
    });
    fireEvent.blur(document.querySelector('[data-field="leveler_level_1"]')!);
    expect(latest.rules).toBe(stored);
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
