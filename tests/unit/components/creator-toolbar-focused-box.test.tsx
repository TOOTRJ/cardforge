// @vitest-environment happy-dom
import { useEffect, useRef, type ComponentType } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LevelerEditor } from "@/components/creator/panels/leveler-editor";
import { StationEditor } from "@/components/creator/panels/station-editor";
import { CaseEditor, ClassEditor } from "@/components/creator/panels/class-editor";
import type { PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER } from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// ONE toolbar over several rules boxes (components/creator/use-focused-box.ts):
// its Italic — and its symbols — act on the box the maker was LAST in, never
// on the first box by default. The #910 check: Italic over "First" in a
// leveler's Level 5+ box dropped `**` at the end of the intro instead.
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

const latest = { rules: "" };
function Probe() {
  const rules = useWatch({ name: "rules_text" }) as string;
  useEffect(() => {
    latest.rules = rules;
  });
  return null;
}

type EditorProps = {
  rulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  onInsertSymbol: (token: string) => void;
  openedRulesText: string | null;
};

function Harness({ Editor, rulesText, values }: { Editor: ComponentType<EditorProps>; rulesText: string; values: Record<string, unknown> }) {
  const form = useForm({
    defaultValues: {
      rules_text: rulesText,
      supertype: "",
      color_identity: ["white"],
      cost: "{W}",
      rarity: "common",
      flavor_text: "",
      power: "",
      toughness: "",
      station_pt_tier: null,
      ...values,
    },
  });
  const ref = useRef<PipTextEditorHandle | null>(null);
  return (
    <FormProvider {...form}>
      {/* The form's own routing: the first box (card-creator-form.tsx insertSymbol). */}
      <Editor rulesTextRef={ref} onInsertSymbol={(token) => ref.current?.insertToken(token)} openedRulesText={rulesText} />
      <Probe />
    </FormProvider>
  );
}

/** Focus the box named `name`, select `word` in it, and press the toolbar's Italic. */
async function italicIn(name: string, word: string) {
  const box = document.querySelector(`[data-field="${name}"]`) as HTMLElement | null;
  if (!box) throw new Error(`no box ${name}`);
  await act(async () => {
    box.focus();
    fireEvent.focusIn(box);
  });
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  let node: Text | null = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if ((n.textContent ?? "").includes(word)) {
      node = n as Text;
      break;
    }
  }
  if (!node) throw new Error(`no "${word}" in ${name}`);
  const at = node.textContent!.indexOf(word);
  const range = document.createRange();
  range.setStart(node, at);
  range.setEnd(node, at + word.length);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  await act(async () => {
    const button = screen.getByRole("button", { name: /^Italic, / });
    fireEvent.mouseDown(button);
    fireEvent.click(button);
  });
}

const stars = (text: string) => (text.match(/\*/g) ?? []).length;

describe("the toolbar's Italic acts on the box the maker was in", () => {
  it("a leveler's level box", async () => {
    const text = "Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-4\n2/2\nLEVEL 5+\n5/5\nFirst strike";
    render(
      <Harness
        Editor={LevelerEditor as ComponentType<EditorProps>}
        rulesText={text}
        values={{ card_type: "creature", subtypes_text: "Human Knight", frame_style: { template: "m15leveler", finish: "regular" }, power: "1", toughness: "1" }}
      />,
    );
    await italicIn("leveler_level_1", "First");
    expect(latest.rules).toBe(text.replace("First strike", "*First* strike"));
  });

  it("a station's tier box", async () => {
    const text = "Flying\n2+ | Draw a card.\n8+ | Lifelink";
    render(
      <Harness
        Editor={StationEditor as ComponentType<EditorProps>}
        rulesText={text}
        values={{ card_type: "artifact", subtypes_text: "Spacecraft", frame_style: { template: "m15station", finish: "regular" } }}
      />,
    );
    await italicIn("station_tier_0", "Draw");
    expect(latest.rules).toContain("*Draw* a card.");
    expect(stars(latest.rules)).toBe(2);
  });

  it("a Class's later level box", async () => {
    const text = `${CLASS_REMINDER}\nWhen this Class enters, draw a card.\n\n{W}: Level 2\nCreatures you control get +1/+1.\n{2}{W}: Level 3\nWhenever you attack, scry 1.`;
    render(
      <Harness
        Editor={ClassEditor as ComponentType<EditorProps>}
        rulesText={text}
        values={{ card_type: "enchantment", subtypes_text: "Class", frame_style: { template: "class", finish: "regular" } }}
      />,
    );
    await italicIn("class_level_3", "scry");
    expect(latest.rules).toContain("*scry* 1.");
    expect(stars(latest.rules)).toBe(2);
  });

  it("a Case's Solved box", async () => {
    const text = `When this Case enters, it's revealed.\nTo solve — You control three artifacts. ${CASE_SOLVE_REMINDER}\nSolved — Draw a card.`;
    render(
      <Harness
        Editor={CaseEditor as ComponentType<EditorProps>}
        rulesText={text}
        values={{ card_type: "enchantment", subtypes_text: "Case", frame_style: { template: "case", finish: "regular" } }}
      />,
    );
    await italicIn("case_solved", "Draw");
    expect(latest.rules).toContain("*Draw* a card.");
    expect(stars(latest.rules)).toBe(2);
  });

  it("the first box until another has had the focus (the fallback)", async () => {
    const text = "Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-4\n2/2\nLEVEL 5+\n5/5\nFirst strike";
    render(
      <Harness
        Editor={LevelerEditor as ComponentType<EditorProps>}
        rulesText={text}
        values={{ card_type: "creature", subtypes_text: "Human Knight", frame_style: { template: "m15leveler", finish: "regular" }, power: "1", toughness: "1" }}
      />,
    );
    await italicIn("leveler_intro", "sorcery");
    expect(latest.rules).toBe(text.replace("only as a sorcery.", "only as a *sorcery*."));
  });
});
