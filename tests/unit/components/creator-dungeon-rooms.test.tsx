// @vitest-environment happy-dom
import { useEffect, useRef } from "react";
import { FormProvider, useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { defaultValuesFor } from "@/lib/creator/card-fields";
import type { FormValues } from "@/lib/creator/form-types";
import type { PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { DungeonRoomEditor, DUNGEON_TEXT_SUMMARY } from "@/components/creator/panels/dungeon-room-editor";
import { DUNGEON_PROBLEMS_HEADING, DUNGEON_READY_NOTE } from "@/components/creator/panels/dungeon-notes-lines";
import { DUNGEON, dungeonTextError } from "@/lib/cards/dungeon";
import { DUNGEON_TEXT_ANCHOR, NEW_DUNGEON_ROOM_NAME, dungeonErrorField } from "@/lib/creator/dungeon-rooms";
import { DUNGEON_SAMPLES } from "@/tests/visual/matrix";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 2 — the dungeon's ROOM EDITOR: a view of the one rules text
// (lib/creator/dungeon-rooms.ts). Levels are named groups, each room a group
// of its own (Name, When you enter, Leads to), its ways out checkboxes — one
// the map can't draw is aria-disabled with its reason in its name and no
// handler — a removed room hands the focus on, an added one takes it, and
// a change rewrites only the lines it is about. Through the real form (the
// save, a blocked save's focus): creator-dungeon-rooms-save.test.tsx.
// ---------------------------------------------------------------------------

afterEach(() => cleanup());

const SHORT = DUNGEON_SAMPLES.short;
const lines = (text: string) => text.split("\n");
const latest = { rules: "" };
const held: { form: UseFormReturn<FormValues> | null } = { form: null };

function Probe() {
  const rules = useWatch<FormValues>({ name: "rules_text" }) as string;
  useEffect(() => {
    latest.rules = rules;
  });
  return null;
}

function Harness({ rules, opened = null }: { rules: string; opened?: string | null }) {
  const form = useForm<FormValues>({
    defaultValues: {
      ...defaultValuesFor(undefined, []),
      title: "The Drowned Archive",
      card_type: "dungeon",
      color_identity: ["colorless"],
      rarity: "common",
      frame_style: { ...defaultValuesFor(undefined, []).frame_style, template: "dungeon" },
      rules_text: rules,
    } as FormValues,
  });
  useEffect(() => {
    held.form = form;
  });
  const ref = useRef<PipTextEditorHandle | null>(null);
  return (
    <FormProvider {...form}>
      <DungeonRoomEditor rulesTextRef={ref} onInsertSymbol={(token) => ref.current?.insertToken(token)} openedRulesText={opened} />
      <Probe />
    </FormProvider>
  );
}

const show = (rules: string, opened: string | null = null) => {
  render(<Harness rules={rules} opened={opened} />);
  latest.rules = rules;
};
const level = (name: string | RegExp) => screen.getByRole("group", { name });
const room = (name: string | RegExp) => screen.getByRole("group", { name });
const roomNamed = (title: string) => {
  const input = screen.getAllByRole("textbox", { name: "Name" }).find((el) => (el as HTMLInputElement).value === title);
  if (!input) throw new Error(`no room called ${title}`);
  return input.closest("fieldset") as HTMLElement;
};
const linksOf = (fieldset: HTMLElement) => within(fieldset).getByRole("group", { name: "Leads to" });
const box = (fieldset: HTMLElement, name: string | RegExp) => within(linksOf(fieldset)).getByRole("checkbox", { name }) as HTMLInputElement;
const described = (el: Element) =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
const reactProps = (el: Element) => {
  const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
  return (key ? (el as unknown as Record<string, Record<string, unknown>>)[key] : {}) ?? {};
};
const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
const change = async (el: Element, value: string) => {
  await act(async () => {
    fireEvent.change(el, { target: { value } });
  });
};
/** A pip editor (contenteditable) typed into. */
const typeRich = async (el: Element, value: string) => {
  await act(async () => {
    el.textContent = value;
    fireEvent.input(el);
  });
};
const focusAndBlur = async (el: HTMLElement) => {
  await act(async () => {
    el.focus();
    fireEvent.focus(el);
  });
  await act(async () => {
    fireEvent.blur(el);
  });
};
const effectOf = (fieldset: HTMLElement) => within(fieldset).getByRole("textbox", { name: "When you enter" });

describe("levels top to bottom, each a named group of rooms", () => {
  it("reads the rooms out of the text: the start alone on level 1, the end on the last, the text's order inside a level", () => {
    show(SHORT);
    const levels = screen.getAllByTestId("dungeon-level");
    const levelNames = ["Level 1 — start", "Level 2", "Level 3", "Level 4 — end"];
    expect(levelNames.map((name) => level(name))).toEqual(levels);
    expect(described(level("Level 2"))).toBe(`2 of ${DUNGEON.maxRoomsPerLevel} rooms`);
    const names = (group: HTMLElement) =>
      within(group)
        .getAllByRole("textbox", { name: "Name" })
        .map((el) => (el as HTMLInputElement).value);
    expect(levels.map(names)).toEqual([
      ["Flooded Stair"],
      ["Ink-Black Pool", "Reading Room"],
      ["Shelf of Drowned Names", "Bell Chamber", "Copyist’s Cell"],
      ["The Silent Index"],
    ]);
    // Each room a group (its legend): numbered down the map, the start and
    // the end said.
    expect(within(levels[0]!).getByRole("group", { name: "Room 1, the start" })).toBeTruthy();
    expect(within(levels[2]!).getByRole("group", { name: "Room 5" })).toBeTruthy();
    expect(within(levels[3]!).getByRole("group", { name: "Room 7, the end" })).toBeTruthy();
    expect(effectOf(room("Room 2")).textContent).toBe("Each opponent mills two cards.");
    // Opening it writes nothing.
    expect(latest.rules).toBe(SHORT);
  });
  it("says the room that stretches down through a level (Tomb's Oubliette)", () => {
    show(
      [
        "Trapped Entry — Each player loses 1 life. (Leads to: Veils of Fear, Oubliette)",
        "Veils of Fear — Each player loses 2 life. (Leads to: Sandfall Cell)",
        "Sandfall Cell — Each player loses 2 life. (Leads to: Cradle of the Death God)",
        "Oubliette — Discard a card. (Leads to: Cradle of the Death God)",
        "Cradle of the Death God — Create The Atropal.",
      ].join("\n"),
    );
    expect(described(level("Level 3"))).toBe(`1 of ${DUNGEON.maxRoomsPerLevel} rooms. “Oubliette” stretches down through this level.`);
  });
});

describe("a room's ways out are checkboxes", () => {
  it("one the map can't draw is OFF: aria-disabled (never disabled), its reason in its name, no handler — a click changes nothing", async () => {
    show(SHORT);
    const start = room("Room 1, the start");
    const boxes = within(linksOf(start)).getAllByRole("checkbox") as HTMLInputElement[];
    const skip = "skips a level — it is two levels down, and this room already leads to the level just below it";
    expect(boxes.map((b) => [b.labels?.[0]?.textContent, b.checked])).toEqual([
      ["Ink-Black Pool", true],
      ["Reading Room", true],
      [`Shelf of Drowned Names · ${skip}`, false],
      [`Bell Chamber · ${skip}`, false],
      [`Copyist’s Cell · ${skip}`, false],
    ]);
    const off = box(start, /^Shelf of Drowned Names/);
    expect(off.getAttribute("aria-disabled")).toBe("true");
    expect(off.disabled).toBe(false);
    expect(off.tabIndex).not.toBe(-1);
    expect(reactProps(off).onChange).toBeUndefined();
    expect(reactProps(off).onClick).toBeUndefined();
    await click(off);
    expect(off.checked).toBe(false);
    expect(latest.rules).toBe(SHORT);
    // …and one it can draw is live.
    expect(box(start, "Ink-Black Pool").getAttribute("aria-disabled")).toBeNull();
  });
  it("too far apart for a door: a room whose walls don't meet another's", () => {
    show(SHORT);
    expect(box(roomNamed("Ink-Black Pool"), /^Copyist’s Cell/).labels?.[0]?.textContent).toBe("Copyist’s Cell — too far apart for a door");
  });
  it("a tick (Space on a checkbox is its click) writes that room's line and no other; ticked back, the text is as it was", async () => {
    show(SHORT);
    const reading = roomNamed("Reading Room");
    await click(box(reading, "Bell Chamber"));
    expect(lines(latest.rules)).toEqual([
      ...lines(SHORT).slice(0, 2),
      "Reading Room — Draw a card, then discard a card. (Leads to: Copyist’s Cell)",
      ...lines(SHORT).slice(3),
    ]);
    await click(box(roomNamed("Reading Room"), "Bell Chamber"));
    expect(latest.rules).toBe(SHORT);
  });
  it("a name no room has is a ticked box with its problem beside it; unticked, the link goes", async () => {
    show("Gate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.");
    const nowhere = box(roomNamed("Gate"), "Nowhere");
    expect(nowhere.checked).toBe(true);
    expect(described(nowhere)).toBe("No room is called “Nowhere”: untick it, or give a room that name.");
    await click(nowhere);
    expect(latest.rules).toBe("Gate — Scry 1. (Leads to: Throne)\nThrone — Win.");
  });
  it("the end leads nowhere, and says so", () => {
    show(SHORT);
    const end = linksOf(room("Room 7, the end"));
    expect(within(end).queryAllByRole("checkbox")).toEqual([]);
    expect(described(end)).toBe("The end leads nowhere: reaching it completes the dungeon.");
  });
});

describe("names and effects", () => {
  it("a rename rewrites every link to the room; the other lines keep their characters", async () => {
    show(SHORT);
    await change(within(roomNamed("Reading Room")).getByRole("textbox", { name: "Name" }), "Great Reading Room");
    expect(lines(latest.rules)).toEqual([
      "Flooded Stair — Scry 1. (Leads to: Ink-Black Pool, Great Reading Room)",
      lines(SHORT)[1],
      "Great Reading Room — Draw a card, then discard a card. (Leads to: Bell Chamber, Copyist’s Cell)",
      ...lines(SHORT).slice(3),
    ]);
  });
  it("a name that can't read back out of the text says why, as its description (never an alert)", async () => {
    show(SHORT);
    const name = within(roomNamed("Reading Room")).getByRole("textbox", { name: "Name" });
    await change(name, "Reading Room, East");
    expect(described(name)).toContain("can’t hold a comma");
    expect(document.querySelectorAll("[role='alert']")).toHaveLength(0);
  });
  it("an effect is ONE line (a line break would start another room): Enter adds nothing", async () => {
    show(SHORT);
    const effect = effectOf(room("Room 2"));
    expect(effect.getAttribute("aria-multiline")).toBe("false");
    await typeRich(effect, "Each opponent mills three cards.");
    expect(lines(latest.rules)[1]).toBe("Ink-Black Pool — Each opponent mills three cards. (Leads to: Shelf of Drowned Names, Bell Chamber)");
    const before = latest.rules;
    await act(async () => {
      fireEvent.keyDown(effect, { key: "Enter" });
    });
    expect(latest.rules).toBe(before);
  });
  it("print typography on blur — never on a room the card opened with", async () => {
    const opened = "Muiral's Graveyard — Scry 1. (Leads to: Hall)\nHall — Draw a card.";
    show(opened, opened);
    await focusAndBlur(within(roomNamed("Muiral's Graveyard")).getByRole("textbox", { name: "Name" }));
    expect(latest.rules).toBe(opened);
    const hall = roomNamed("Hall");
    await typeRich(effectOf(hall), 'Draw a card - "Now".');
    await focusAndBlur(effectOf(roomNamed("Hall")));
    expect(latest.rules).toBe("Muiral's Graveyard — Scry 1. (Leads to: Hall)\nHall — Draw a card — “Now”.");
  });
});

describe("adding and removing", () => {
  it("a room added to a level takes the focus, its name selected to type over", async () => {
    show(SHORT);
    await click(screen.getByRole("button", { name: "Add a room to level 3" }));
    const input = document.activeElement as HTMLInputElement;
    expect(input.value).toBe(NEW_DUNGEON_ROOM_NAME);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, NEW_DUNGEON_ROOM_NAME.length]);
    expect(input.closest("[data-testid='dungeon-level']")).toBe(level("Level 3"));
  });
  it("a level added above the end: its room takes the focus", async () => {
    show(SHORT);
    await click(screen.getByRole("button", { name: "Add a level above the end" }));
    expect(screen.getAllByTestId("dungeon-level")).toHaveLength(5);
    expect((document.activeElement as HTMLInputElement).value).toBe(NEW_DUNGEON_ROOM_NAME);
    expect(lines(latest.rules).at(-2)).toBe(`${NEW_DUNGEON_ROOM_NAME} (Leads to: The Silent Index)`);
  });
  it("a full level's Add is off with the cap's words in its name — no handler", () => {
    show(DUNGEON_SAMPLES.wide);
    const add = screen.getByRole("button", { name: `Add a room to level 2 — level 2 holds at most ${DUNGEON.maxRoomsPerLevel} rooms` });
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect((add as HTMLButtonElement).disabled).toBe(false);
    expect(reactProps(add).onClick).toBeUndefined();
  });
  it("a removed room hands the focus on — to the next Remove, never <body>", async () => {
    show(SHORT);
    const remove = screen.getByRole("button", { name: "Remove Bell Chamber" });
    await act(async () => {
      remove.focus();
    });
    await click(remove);
    expect(screen.queryByRole("button", { name: "Remove Bell Chamber" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Copyist’s Cell" }));
    expect(latest.rules).not.toContain("Bell Chamber —");
  });
  it("a removed level hands the focus on too", async () => {
    show(SHORT);
    const remove = screen.getByRole("button", { name: "Remove level 2" });
    await act(async () => {
      remove.focus();
    });
    await click(remove);
    expect(screen.getAllByTestId("dungeon-level")).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Shelf of Drowned Names" }));
  });
  it("the start and the end have no Remove; a level's last room goes with its level", () => {
    show(SHORT);
    for (const name of ["Flooded Stair", "The Silent Index"]) {
      expect(screen.queryByRole("button", { name: `Remove ${name}` })).toBeNull();
    }
    expect(screen.queryByRole("button", { name: "Remove level 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove level 4" })).toBeNull();
  });
  it("a room nothing reaches is listed apart, offered to the rooms above, and can be removed", async () => {
    const text = "Gate — Scry 1. (Leads to: Hall)\nHall — Draw a card. (Leads to: Throne)\nCell — Scry 2. (Leads to: Throne)\nThrone — Win.";
    show(text);
    const apart = screen.getByRole("group", { name: "Not reached yet" });
    expect(within(apart).getByRole("group", { name: "Room 4" })).toBeTruthy();
    expect(within(apart).getByRole("button", { name: "Remove Cell" })).toBeTruthy();
    await click(box(roomNamed("Gate"), "Cell · not reached yet"));
    expect(lines(latest.rules)).toEqual(["Gate — Scry 1. (Leads to: Hall, Cell)", ...lines(text).slice(1)]);
    expect(screen.queryByRole("group", { name: "Not reached yet" })).toBeNull();
    expect(within(level("Level 2")).getAllByRole("textbox", { name: "Name" }).map((el) => (el as HTMLInputElement).value)).toEqual(["Hall", "Cell"]);
  });
});

describe("a new dungeon", () => {
  it("shows print's shape to fill in — a start and an end — and writes only what is typed", async () => {
    show("");
    expect(screen.getAllByTestId("dungeon-level")).toEqual([level("Level 1 — start"), level("Level 2 — end")]);
    expect(latest.rules).toBe("");
    const [start, end] = screen.getAllByRole("textbox", { name: "Name" });
    await change(start!, "Flooded Stair");
    expect(latest.rules).toBe("Flooded Stair");
    await change(end!, "The Silent Index");
    expect(latest.rules).toBe("Flooded Stair (Leads to: The Silent Index)\nThe Silent Index");
  });
});

describe("the checks and the text", () => {
  it("live checks: ready, or what keeps it from being saved — notes, never alerts", async () => {
    show(SHORT);
    expect(screen.getByTestId("dungeon-ready").textContent).toBe(DUNGEON_READY_NOTE);
    await click(box(roomNamed("Ink-Black Pool"), "Shelf of Drowned Names"));
    expect(screen.queryByTestId("dungeon-ready")).toBeNull();
    expect(screen.getByText(DUNGEON_PROBLEMS_HEADING)).toBeTruthy();
    expect(screen.getByTestId("dungeon-problems").textContent).toContain("Shelf of Drowned Names");
    expect(document.querySelectorAll("[role='alert'], [aria-live]")).toHaveLength(0);
  });
  it("the plain text stays one fold away; what is typed there shows as rooms", async () => {
    show(SHORT);
    const summary = screen.getByText(DUNGEON_TEXT_SUMMARY);
    expect(summary.closest("details")?.open).toBe(false);
    const text = screen.getByRole("textbox", { name: "Rules text" });
    expect(text.getAttribute("data-field-anchor")).toBe(DUNGEON_TEXT_ANCHOR);
    await typeRich(text, DUNGEON_SAMPLES.long);
    expect(screen.getAllByTestId("dungeon-level")).toHaveLength(4);
    expect((screen.getAllByRole("textbox", { name: "Name" })[0] as HTMLInputElement).value).toBe("Ossuary Gate");
  });
  it("a blocked save's error sits on the part that fixes it (the room's ways out), as its description", async () => {
    const text = "Gate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.";
    show(text);
    const message = dungeonTextError(text)!;
    await act(async () => {
      held.form!.setError("rules_text", { message });
    });
    const links = linksOf(roomNamed("Gate"));
    expect(links.getAttribute("data-field-anchor")).toBe(dungeonErrorField(text, message));
    expect(described(links)).toBe(message);
    // …and nowhere else as an error: beside it, the checks' list names it.
    expect(screen.getAllByText(message).map((el) => el.closest("[data-testid='dungeon-problems']") !== null || links.contains(el))).toEqual([true, true]);
  });
  it("an error the map does not make opens the text's fold and sits there", async () => {
    show(SHORT);
    await act(async () => {
      held.form!.setError("rules_text", { message: "Up to 4000 characters." });
    });
    const text = screen.getByRole("textbox", { name: "Rules text" });
    expect(text.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(DUNGEON_TEXT_SUMMARY).closest("details")?.open).toBe(true);
  });
});
