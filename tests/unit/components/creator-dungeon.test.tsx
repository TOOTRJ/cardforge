// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { defaultValuesFor } from "@/lib/creator/card-fields";
import { cardFormSchemaFor } from "@/lib/creator/form-schema";
import type { FormValues } from "@/lib/creator/form-types";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { dungeonProblemMessage } from "@/lib/cards/dungeon";
import { DUNGEON_TOO_MUCH_TEXT, dungeonNotesOf, dungeonSaveProblem } from "@/lib/creator/dungeon-notes";
import { DUNGEON_SAMPLES } from "@/tests/visual/matrix";
import { DungeonToneSection } from "@/components/creator/panels/dungeon-tone";
import { DungeonNotesLines } from "@/components/creator/panels/dungeon-notes-lines";
import * as textPanel from "@/components/creator/panels/text-panel";
import { IdentityPanel } from "@/components/creator/panels/identity-panel";
import { chipOff } from "../helpers/chip";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 1 — the dungeon in the creator (minimal: PR 2 brings the room
// editor): its Stone row in place of the colours (a tone not yet verified is
// aria-disabled with its reason), its name with no Types field, the map's
// problems as notes under the rules field and a new or edited text with one
// waiting to be saved (never an untouched edit), "too much text" past the
// floor — a note, never a gate.
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

const VALID = DUNGEON_SAMPLES.short;
const base = (): FormValues =>
  ({
    ...defaultValuesFor(undefined, []),
    title: "The Drowned Archive",
    card_type: "dungeon",
    color_identity: ["colorless"],
    rarity: "common",
    frame_style: { ...defaultValuesFor(undefined, []).frame_style, template: "dungeon" },
    rules_text: VALID,
  }) as FormValues;
const rulesIssue = (values: FormValues, opened: Parameters<typeof cardFormSchemaFor>[0] = null) =>
  cardFormSchemaFor(opened).safeParse(values).error?.issues.find((i) => i.path.join(".") === "rules_text")?.message ?? null;

describe("the save waits for a map with problems (owner decision Q4)", () => {
  it("a new dungeon whose map breaks a rule is asked to fix the first problem", () => {
    expect(rulesIssue(base())).toBeNull();
    const broken = "Gate — Scry 1. (Leads to: Hall)\nCellar — Scry 1. (Leads to: Hall)\nHall — Draw a card.";
    expect(rulesIssue({ ...base(), rules_text: broken })).toBe(dungeonSaveProblem(broken));
    expect(rulesIssue({ ...base(), rules_text: broken })).toContain("Cellar");
  });
  it("an untouched edit is never asked", () => {
    const broken = "Gate — Scry 1.\nHall — Draw a card.";
    const opened = { rules_text: broken } as Parameters<typeof cardFormSchemaFor>[0];
    expect(rulesIssue({ ...base(), rules_text: broken }, opened)).toBeNull();
    expect(rulesIssue({ ...base(), rules_text: `${broken} ` }, opened)).not.toBeNull();
  });
  it("too much text is a note, never a gate", () => {
    expect(dungeonNotesOf({ rulesText: DUNGEON_SAMPLES.tooMuch }).cut).toBe(true);
    expect(rulesIssue({ ...base(), rules_text: DUNGEON_SAMPLES.tooMuch })).toBeNull();
  });
});

function NotesHarness({ rules }: { rules: string }) {
  const methods = useForm<FormValues>({ defaultValues: { ...base(), rules_text: rules } });
  return (
    <FormProvider {...methods}>
      <DungeonNotesLines />
    </FormProvider>
  );
}

describe("the notes under the rules field", () => {
  it("live beside the room editor alone — the Text panel re-exports nothing of them (#920 review)", () => {
    expect(Object.keys(textPanel)).not.toContain("DungeonNotesLines");
    expect(Object.keys(textPanel)).not.toContain("DUNGEON_NOTES_ID");
  });

  it("list every problem in the maker's words", () => {
    const text = "Gate — Scry 1. (Leads to: Nowhere)\nHall — Draw a card.";
    render(<NotesHarness rules={text} />);
    const items = within(screen.getByTestId("dungeon-problems")).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(dungeonNotesOf({ rulesText: text }).problems.map(dungeonProblemMessage));
    expect(items.some((t) => t?.includes("Nowhere"))).toBe(true);
  });
  it("say \"too much text\" past the floor, and nothing for a map that fits", () => {
    render(<NotesHarness rules={DUNGEON_SAMPLES.tooMuch} />);
    expect(screen.getByTestId("dungeon-too-much-text").textContent).toBe(DUNGEON_TOO_MUCH_TEXT);
    cleanup();
    render(<NotesHarness rules={VALID} />);
    expect(screen.queryByTestId("dungeon-notes")).toBeNull();
  });
});

function ToneHarness({ verified }: { verified: string[] }) {
  const methods = useForm<FormValues>({ defaultValues: base() });
  const tone = useWatch({ control: methods.control, name: "frame_style.dungeonTone" });
  return (
    <FormProvider {...methods}>
      <DungeonToneSection verifiedKeys={new Set(verified)} />
      <output data-testid="tone">{tone ?? "none"}</output>
    </FormProvider>
  );
}

describe("the Stone row (owner decision Q5)", () => {
  it("offers the four tones; one not verified is aria-disabled with its reason, and the pick writes frame_style.dungeonTone", () => {
    render(<ToneHarness verified={[frameComboKey("dungeon", "c"), frameComboKey("dungeon", "g")]} />);
    const group = screen.getByRole("radiogroup", { name: "Dungeon stone" });
    const chips = within(group).getAllByRole("radio");
    expect(chips.map((c) => c.textContent?.split(/(?=Grey|Blue|Green|Purple)/)[0])).toEqual(["Stone", "Slate — awaiting verification", "Moss", "Amethyst — awaiting verification"]);
    expect(chipOff(chips[1]!)).toBe(true);
    expect(chipOff(chips[2]!)).toBe(false);
    fireEvent.click(chips[2]!);
    expect(screen.getByTestId("tone").textContent).toBe("moss");
    fireEvent.click(chips[1]!);
    expect(screen.getByTestId("tone").textContent).toBe("moss");
  });
});

function IdentityHarness() {
  const methods = useForm<FormValues>({ defaultValues: base() });
  return (
    <FormProvider {...methods}>
      <IdentityPanel dungeon />
    </FormProvider>
  );
}

describe("the Identity step on a dungeon", () => {
  it("asks for the name and offers no Types, subtype or nickname (a dungeon prints no type line)", () => {
    render(<IdentityHarness />);
    expect(screen.getByText(/prints in the title bar, in small capitals/)).toBeTruthy();
    expect(screen.queryByTestId("type-line-fields")).toBeNull();
    expect(screen.queryByText(/More options — nickname/)).toBeNull();
    expect(screen.queryByText(/More options — subtype/)).toBeNull();
  });
});
