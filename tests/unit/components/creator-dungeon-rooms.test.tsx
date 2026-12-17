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
import {
  DUNGEON_TEXT_ANCHOR,
  NEW_DUNGEON_ROOM_NAME,
  createDungeonDraftStore,
  dungeonErrorField,
  type DungeonDraftStore,
} from "@/lib/creator/dungeon-rooms";
import { DUNGEON_SAMPLES } from "@/tests/visual/matrix";
import oracle from "../cards/fixtures/dungeon-oracle.json";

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

function Harness({
  rules,
  opened = null,
  pending = false,
  store,
}: {
  rules: string;
  opened?: string | null;
  pending?: boolean;
  store?: DungeonDraftStore;
}) {
  const form = useForm<FormValues>({
    // `pending`: the form's validation never answers (the creator's zod
    // resolver is async: an error stays as it was until it does).
    ...(pending ? { resolver: () => new Promise<never>(() => {}) } : {}),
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
      <DungeonRoomEditor rulesTextRef={ref} onInsertSymbol={(token) => ref.current?.insertToken(token)} openedRulesText={opened} draftStore={store} />
      <Probe />
    </FormProvider>
  );
}

const show = (rules: string, opened: string | null = null, { pending = false, store }: { pending?: boolean; store?: DungeonDraftStore } = {}) => {
  render(<Harness rules={rules} opened={opened} pending={pending} store={store} />);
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

describe("a removal says what it re-wired (#920: the owner's note)", () => {
  const LOST_MINE = oracle.dungeons.find((d) => d.name === "Lost Mine of Phandelver")!.oracle_text;
  const rewired = () => screen.getByTestId("dungeon-rewired");
  const removeFocused = async (name: string) => {
    const remove = screen.getByRole("button", { name });
    await act(async () => {
      remove.focus();
    });
    await click(remove);
  };
  it("Remove room on a map it re-wires: a polite status beside the checks names each change; the focus is the hand-off's", async () => {
    show(SHORT);
    // (There from the start, empty: a screen reader hears its words once.)
    expect(rewired().getAttribute("role")).toBe("status");
    expect(rewired().textContent).toBe("");
    await removeFocused("Remove Ink-Black Pool");
    expect(rewired().textContent).toBe(
      "Removing “Ink-Black Pool”: “Flooded Stair” now also leads to “Shelf of Drowned Names”; “Shelf of Drowned Names” is now reached from “Flooded Stair”.",
    );
    expect(screen.queryByRole("alert")).toBeNull();
    // useRowFocus's hand-off, unchanged: the next Remove, never <body>.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Reading Room" }));
    expect(lines(latest.rules)[0]).toBe("Flooded Stair — Scry 1. (Leads to: Reading Room, Shelf of Drowned Names)");
  });
  it("the next change to the rooms ends it — a tick", async () => {
    show(SHORT);
    await removeFocused("Remove Ink-Black Pool");
    expect(rewired().textContent).not.toBe("");
    const bell = box(roomNamed("Reading Room"), /^Bell Chamber/);
    expect(bell.checked).toBe(true);
    await click(bell);
    expect(lines(latest.rules)[1]).toBe("Reading Room — Draw a card, then discard a card. (Leads to: Copyist’s Cell)");
    expect(rewired().textContent).toBe("");
  });
  it("…a name typed, and a new removal (which re-wires nothing: nothing said)", async () => {
    show(SHORT);
    await removeFocused("Remove Ink-Black Pool");
    await change(nameBox("Reading Room"), "Reading Hall");
    expect(rewired().textContent).toBe("");
    await removeFocused("Remove level 2");
    expect(rewired().textContent).toContain("Removing level 2: “Flooded Stair” now leads to");
    await removeFocused("Remove Bell Chamber");
    expect(rewired().textContent).toBe("");
  });
  it("a removal that re-wires nothing says nothing: Lost Mine's Storeroom", async () => {
    show(LOST_MINE);
    await removeFocused("Remove Storeroom");
    expect(latest.rules).not.toContain("Storeroom —");
    expect(rewired().textContent).toBe("");
    expect(document.activeElement?.hasAttribute("data-row-remove")).toBe(true);
  });
  it("Remove level re-wiring several rooms: Lost Mine's second level", async () => {
    show(LOST_MINE);
    await removeFocused("Remove level 2");
    expect(rewired().textContent).toBe(
      "Removing level 2: “Cave Entrance” now leads to “Storeroom”, “Dark Pool” and “Fungi Cavern”; “Storeroom”, “Dark Pool” and “Fungi Cavern” are now reached from “Cave Entrance”.",
    );
    expect(document.activeElement?.hasAttribute("data-row-remove")).toBe(true);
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

// ---------------------------------------------------------------------------
// The independent review's round (#920): each of these failed on 2a2404041.
// ---------------------------------------------------------------------------

const nameBox = (title: string) => within(roomNamed(title)).getByRole("textbox", { name: "Name" }) as HTMLInputElement;
const fold = () => screen.getByText(DUNGEON_TEXT_SUMMARY).closest("details") as HTMLDetailsElement;
/** Typing, as a keyboard does: into whatever has the focus. */
const typeKeys = async (word: string) => {
  for (let i = 1; i <= word.length; i++) {
    const active = document.activeElement as HTMLInputElement;
    expect(active.tagName, `the focus after “${word.slice(0, i - 1)}”`).toBe("INPUT");
    await change(active, word.slice(0, i));
  }
};

describe("a rename never captures a link by the way (review 1)", () => {
  const STORED = ["Gate — Scry 1. (Leads to: Crypt)", "Crypt — Draw a card. (Leads to: End)", "Other — Scry 2. (Leads to: End)", "End — Win."];
  // The maker writes a link to a room no room is called yet, in the text.
  const TYPED = ["Gate — Scry 1. (Leads to: Crypt, Hall)", ...STORED.slice(1)];
  const start = async () => {
    show(STORED.join("\n"));
    await typeRich(screen.getByRole("textbox", { name: "Rules text" }), TYPED.join("\n"));
    expect(within(screen.getByRole("group", { name: "Not reached yet" })).getByRole("group", { name: /^Room / })).toBe(roomNamed("Other"));
    await act(async () => {
      nameBox("Other").focus();
    });
  };
  it("typed key by key past the dangling name: the box keeps the focus and the linking room's line is left as typed", async () => {
    await start();
    await typeKeys("Hallway");
    expect(lines(latest.rules)).toEqual([TYPED[0], TYPED[1], "Hallway — Scry 2. (Leads to: End)", TYPED[3]]);
    expect(screen.getByRole("group", { name: "Not reached yet" }).contains(document.activeElement)).toBe(true);
  });
  it("the name left AS the dangling name: the link is that room's once the maker leaves the box — and the focus moves on with the room", async () => {
    await start();
    await typeKeys("Hall");
    // Still where it was while typing.
    expect((document.activeElement as HTMLInputElement).value).toBe("Hall");
    expect(screen.getByRole("group", { name: "Not reached yet" }).contains(document.activeElement)).toBe(true);
    // Tab to its own "When you enter": the room moves to level 2 as it goes.
    const name = document.activeElement as HTMLInputElement;
    const effect = within(name.closest("fieldset") as HTMLElement).getByRole("textbox", { name: "When you enter" });
    await act(async () => {
      fireEvent.blur(name, { relatedTarget: effect });
    });
    expect(screen.queryByRole("group", { name: "Not reached yet" })).toBeNull();
    const moved = roomNamed("Hall");
    expect(level("Level 2").contains(moved)).toBe(true);
    expect(document.activeElement).toBe(within(moved).getByRole("textbox", { name: "When you enter" }));
    expect(lines(latest.rules)).toEqual([TYPED[0], TYPED[1], "Hall — Scry 2. (Leads to: End)", TYPED[3]]);
  });
});

describe("a box unticked that goes hands the focus on (review 2)", () => {
  const untick = async (input: HTMLInputElement) => {
    await act(async () => {
      input.focus();
    });
    await click(input);
  };
  it("to the next box of the room, else the one before", async () => {
    show("Gate — Scry 1. (Leads to: Nowhere, Elsewhere, Throne)\nThrone — Win.");
    await untick(box(roomNamed("Gate"), "Nowhere"));
    expect(document.activeElement).toBe(box(roomNamed("Gate"), "Elsewhere"));
    await untick(box(roomNamed("Gate"), "Elsewhere"));
    expect(document.activeElement).toBe(box(roomNamed("Gate"), "Throne"));
    expect(latest.rules).toBe("Gate — Scry 1. (Leads to: Throne)\nThrone — Win.");
  });
  it("a link that skipped too far: to the box before it", async () => {
    show("A — x. (Leads to: B, D)\nB — x. (Leads to: C)\nC — x. (Leads to: D)\nD — x.");
    const far = box(roomNamed("A"), /^D/);
    expect(far.checked).toBe(true);
    await untick(far);
    expect(within(linksOf(roomNamed("A"))).queryByRole("checkbox", { name: /^D/ })).toBeNull();
    expect(document.activeElement).toBe(box(roomNamed("A"), /^C/));
  });
  it("the room's last box: to its name", async () => {
    show("Gate — Scry 1. (Leads to: Throne)\nThrone — Win. (Leads to: Nowhere)");
    await untick(box(roomNamed("Throne"), "Nowhere"));
    expect(document.activeElement).toBe(nameBox("Throne"));
  });
});

describe("an error the form has not read again stays out of the text's fold (review 3)", () => {
  it("fixed in the editor before the form validates again: the fold stays shut", async () => {
    const text = "Gate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.";
    show(text, null, { pending: true });
    const message = dungeonTextError(text)!;
    await act(async () => {
      held.form!.setError("rules_text", { message });
    });
    expect(fold().open).toBe(false);
    await click(box(roomNamed("Gate"), "Nowhere"));
    expect(latest.rules).toBe("Gate — Scry 1. (Leads to: Throne)\nThrone — Win.");
    // (The form still holds the old message: it has not validated again.)
    expect(held.form!.getFieldState("rules_text").error?.message).toBe(message);
    expect(fold().open).toBe(false);
    expect(screen.getByRole("textbox", { name: "Rules text" }).getAttribute("aria-invalid")).not.toBe("true");
  });
});

describe("a name emptied or the same as another's keeps the room's links (review 5)", () => {
  const TEXT = "Gate — Scry 1. (Leads to: Hall, Crypt)\nHall — Draw a card. (Leads to: End)\nCrypt — Scry 2. (Leads to: End)\nEnd — Win.";
  it("emptied: the card keeps the name it had, and says so; across a step and back, nothing is lost", async () => {
    show(TEXT);
    await change(nameBox("Hall"), "");
    expect(latest.rules).toBe(TEXT);
    const empty = screen.getAllByRole("textbox", { name: "Name" }).find((el) => (el as HTMLInputElement).value === "")!;
    expect(described(empty)).toContain("still calls it “Hall”");
    // The text read again with no doc held (another form): the room is Hall.
    cleanup();
    show(latest.rules);
    expect(box(roomNamed("Gate"), "Hall").checked).toBe(true);
    // A new name: the link follows it.
    await change(nameBox("Hall"), "Hall Annex");
    expect(lines(latest.rules).slice(0, 2)).toEqual(["Gate — Scry 1. (Leads to: Hall Annex, Crypt)", "Hall Annex — Draw a card. (Leads to: End)"]);
  });
  it("emptied, then another step and back: the form holds the doc — the box is still empty and says so (#920 round 2, 1)", async () => {
    const store = createDungeonDraftStore();
    show(TEXT, null, { store });
    await change(nameBox("Hall"), "");
    cleanup();
    show(latest.rules, null, { store });
    const empty = screen.getAllByRole("textbox", { name: "Name" }).find((el) => (el as HTMLInputElement).value === "");
    expect(empty).toBeTruthy();
    expect(described(empty!)).toContain("still calls it “Hall”");
    expect(box(roomNamed("Gate"), /^Room \d/).checked).toBe(true);
    await change(empty!, "Hall Annex");
    expect(lines(latest.rules).slice(0, 2)).toEqual(["Gate — Scry 1. (Leads to: Hall Annex, Crypt)", "Hall Annex — Draw a card. (Leads to: End)"]);
  });
  it("emptied and named again in the same visit: the links were never lost", async () => {
    show(TEXT);
    await change(nameBox("Hall"), "");
    const empty = screen.getAllByRole("textbox", { name: "Name" }).find((el) => (el as HTMLInputElement).value === "")!;
    await change(empty, "Hall");
    expect(latest.rules).toBe(TEXT);
    expect(box(roomNamed("Gate"), "Hall").checked).toBe(true);
  });
  it("the same as another room's: the card keeps the name it had until the room has one of its own", async () => {
    show(TEXT);
    const hall = nameBox("Hall");
    await change(hall, "Crypt");
    expect(latest.rules).toBe(TEXT);
    expect(described(hall)).toContain("Another room is called “Crypt”");
    expect(described(hall)).toContain("still calls it “Hall”");
    cleanup();
    show(latest.rules);
    expect(box(roomNamed("Gate"), "Hall").checked).toBe(true);
    expect(box(roomNamed("Gate"), "Crypt").checked).toBe(true);
    await change(nameBox("Hall"), "Crypt Annex");
    expect(lines(latest.rules).slice(0, 2)).toEqual(["Gate — Scry 1. (Leads to: Crypt Annex, Crypt)", "Crypt Annex — Draw a card. (Leads to: End)"]);
  });
});

describe("the note says what the boxes show (#920 round 2, 2)", () => {
  it("a name the card keeps for a room whose box is empty: never “another room is called …”", async () => {
    show("Gate — Scry 1. (Leads to: Hall, Crypt)\nHall — Draw a card. (Leads to: End)\nCrypt — Scry 2. (Leads to: End)\nEnd — Win.");
    const crypt = nameBox("Crypt");
    await change(nameBox("Hall"), "");
    await change(crypt, "Hall");
    const note = described(crypt);
    expect(note).not.toContain("Another room is called");
    expect(note).toContain("“Hall”");
    expect(note).toContain("name box is empty");
    expect(note).toContain("“Crypt”");
  });
});

describe("the toolbar's words on a dungeon (review 7)", () => {
  it("“this dungeon”, never “this creature”", () => {
    show(SHORT);
    expect(screen.getByRole("button", { name: "Insert “this dungeon”" })).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// PR 4 — the ENTRY LINE's box (owner Q11): above the levels, one more box of
// the same one text.
// ---------------------------------------------------------------------------

describe("the entry line (PR 4)", () => {
  const UNDERCITY = oracle.dungeons.find((d) => d.name === "Undercity")!.oracle_text;
  const entryBox = () => screen.getByRole("textbox", { name: "Entry line" });
  it("sits above the levels, a one-line box with its help as its description — empty when the text has none", () => {
    show(SHORT);
    const entry = entryBox();
    expect(entry.textContent).toBe("");
    expect(entry.getAttribute("aria-multiline")).toBe("false");
    expect(described(entry)).toMatch(/Optional: words printed between the name and the map/);
    // Before the first level in the page's (and the keyboard's) order.
    const firstLevel = screen.getAllByTestId("dungeon-level")[0]!;
    expect(entry.compareDocumentPosition(firstLevel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("shows a stored entry line, and an untouched edit leaves the text byte for byte (its blur too)", async () => {
    show(UNDERCITY, UNDERCITY);
    expect(entryBox().textContent).toBe(UNDERCITY.split("\n")[0]);
    await focusAndBlur(entryBox());
    expect(latest.rules).toBe(UNDERCITY);
    // The rooms are Undercity's: "Secret Entrance" alone on level 1.
    expect(within(level(/^Level 1/)).getAllByRole("textbox", { name: "Name" }).map((el) => (el as HTMLInputElement).value)).toEqual(["Secret Entrance"]);
  });
  it("typed: written as the text's first line; set in print's typography when the maker leaves it", async () => {
    show(SHORT);
    await typeRich(entryBox(), `Only those who "know" may enter.`);
    expect(lines(latest.rules)[0]).toBe(`Only those who "know" may enter.`);
    expect(lines(latest.rules).slice(1).join("\n")).toBe(SHORT);
    await focusAndBlur(entryBox());
    expect(lines(latest.rules)[0]).toBe("Only those who “know” may enter.");
  });
  it("emptied: the line is gone from the text — the rooms as they were", async () => {
    show(UNDERCITY, UNDERCITY);
    await typeRich(entryBox(), "");
    expect(latest.rules).toBe(UNDERCITY.split("\n").slice(1).join("\n"));
  });
  it("words the card would read as a room: a note under the box (its description), never an alert", async () => {
    show(SHORT);
    await typeRich(entryBox(), "Deep — very deep");
    expect(described(entryBox())).toMatch(/can’t hold a spaced dash/);
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("two hyphens typed: an unspaced em dash on blur — the line stays the entry line, no note (#922 review 1)", async () => {
    for (const [typed, set] of [
      ["Beware--the dead walk here", "Beware—the dead walk here"],
      ["Beware--", "Beware—"],
      ["--beware", "—beware"],
    ] as const) {
      show(SHORT);
      await typeRich(entryBox(), typed);
      await focusAndBlur(entryBox());
      expect(entryBox().textContent, typed).toBe(set);
      expect(lines(latest.rules)[0], typed).toBe(set);
      expect(lines(latest.rules).slice(1).join("\n"), typed).toBe(SHORT);
      expect(described(entryBox()), typed).not.toMatch(/can’t hold a spaced dash/);
      cleanup();
    }
  });
  it("is not inside the Rooms group: its name is its own (#922 review 5)", () => {
    show(SHORT);
    const rooms = screen.getByRole("group", { name: "Rooms" });
    expect(within(rooms).queryByRole("textbox", { name: "Entry line" })).toBeNull();
    expect(entryBox().closest('[role="group"]')).toBeNull();
    expect(entryBox().getAttribute("aria-label")).toBe("Entry line");
  });
  it("Enter adds nothing (a line break would start a room)", async () => {
    show(SHORT);
    await typeRich(entryBox(), "Only the brave.");
    const before = latest.rules;
    await act(async () => {
      fireEvent.keyDown(entryBox(), { key: "Enter" });
    });
    expect(latest.rules).toBe(before);
  });
});
