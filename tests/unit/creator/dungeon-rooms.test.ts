import { describe, expect, it } from "vitest";
import oracle from "../cards/fixtures/dungeon-oracle.json";
import { DUNGEON, dungeonMap, dungeonProblemMessage, isDungeonProblemMessage, parseDungeonText, type DungeonProblem } from "@/lib/cards/dungeon";
import {
  DUNGEON_EDITOR_ANCHOR,
  DUNGEON_EFFECT_LEADS_TO_NOTE,
  DUNGEON_ENTRY_ALONE_NOTE,
  DUNGEON_ENTRY_ANCHOR,
  DUNGEON_ENTRY_SHAPE_NOTE,
  DUNGEON_LEVELS_CAP_REASON,
  DUNGEON_NAME_BRACKETS_NOTE,
  DUNGEON_NAME_COMMA_NOTE,
  DUNGEON_NAME_DASH_NOTE,
  DUNGEON_ROOMS_CAP_REASON,
  DUNGEON_TEXT_ANCHOR,
  NEW_DUNGEON_ROOM_NAME,
  addDungeonLevel,
  addDungeonRoom,
  canRemoveDungeonLevel,
  canRemoveDungeonRoom,
  composeDungeonText,
  dungeonBlocked,
  dungeonDocOf,
  dungeonEditorView,
  dungeonErrorField,
  dungeonLevelAnchor,
  dungeonLinkChoices,
  dungeonNameGaps,
  dungeonRemovalNote,
  dungeonRewiring,
  dungeonRoomAnchor,
  dungeonRoomEffectNote,
  dungeonRoomNameNote,
  removeDungeonLevel,
  removeDungeonNameLink,
  removeDungeonRoom,
  renameDungeonRoom,
  setDungeonEntry,
  setDungeonLink,
  setDungeonRoomEffect,
  dungeonTextTypeset,
  tidyDungeonRoom,
  commitDungeonRoom,
  type DungeonEditorDoc,
} from "@/lib/creator/dungeon-rooms";
import { DUNGEON_SAMPLES } from "@/tests/visual/matrix";
import { dungeonRoomTypography } from "@/lib/validation/print-typography";

// The dungeon's room editor, its data (TODO 4.86, PR 2): the rooms are a
// VIEW of the one rules text — read from it, every change written back, a
// change rewriting only the lines it is about — grouped by the level the
// map (lib/cards/dungeon.ts) puts them on. The same rules through the form:
// tests/unit/components/creator-dungeon-rooms.test.tsx.

const byName = (name: string) => oracle.dungeons.find((d) => d.name === name)!.oracle_text;
const LOST_MINE = byName("Lost Mine of Phandelver");
const MAD_MAGE = byName("Dungeon of the Mad Mage");
const TOMB = byName("Tomb of Annihilation");
const UNDERCITY = byName("Undercity").split("\n").slice(1).join("\n");
const UNDERCITY_ORACLE = byName("Undercity");

const keyOf = (doc: DungeonEditorDoc, name: string) => doc.rooms.find((r) => r.name === name)!.key;
const lines = (text: string) => text.split("\n");
const levelsOf = (doc: DungeonEditorDoc) =>
  dungeonEditorView(doc).levels.map((level) => level.rooms.map((room) => doc.rooms[room.index]!.name));

describe("the doc is a view of the text", () => {
  it("reads every official dungeon and the samples back byte for byte", () => {
    for (const text of [LOST_MINE, MAD_MAGE, TOMB, UNDERCITY, DUNGEON_SAMPLES.short, DUNGEON_SAMPLES.long, DUNGEON_SAMPLES.wide]) {
      expect(composeDungeonText(dungeonDocOf(text))).toBe(text);
    }
  });
  it("keeps what a text holds outside Oracle's shape: blank lines, Windows line ends, a typed dash, lower-case links", () => {
    const odd = "\r\nGate - Scry 1.  (leads to: hall)\r\n\r\n  Hall -- Draw a card.\r\n";
    expect(composeDungeonText(dungeonDocOf(odd))).toBe(odd);
    const doc = dungeonDocOf(odd);
    expect(doc.rooms.map((r) => [r.name, r.effect])).toEqual([
      ["Gate", "Scry 1."],
      ["Hall", "Draw a card."],
    ]);
    // "hall" names Hall (the map folds case): a link to the room.
    expect(doc.rooms[0]!.links).toEqual([{ kind: "room", key: doc.rooms[1]!.key }]);
  });
  it("an empty text is a new dungeon's start and end, and writes nothing until something is typed", () => {
    const doc = dungeonDocOf("");
    expect(doc.rooms).toHaveLength(2);
    expect(composeDungeonText(doc)).toBe("");
    expect(levelsOf(doc)).toEqual([[""], [""]]);
    const [start, end] = doc.rooms.map((r) => r.key) as [string, string];
    const named = renameDungeonRoom(doc, start, "Cave");
    // The end has no name yet: no line, and no link to it.
    expect(composeDungeonText(named)).toBe("Cave");
    const both = renameDungeonRoom(named, end, "Temple");
    expect(composeDungeonText(both)).toBe("Cave (Leads to: Temple)\nTemple");
    expect(composeDungeonText(setDungeonRoomEffect(both, end, "Draw a card."))).toBe("Cave (Leads to: Temple)\nTemple — Draw a card.");
  });
});

describe("a change rewrites only the lines it is about", () => {
  const ODD = ["Gate - Scry 1.  (leads to: Hall, Well)", "Hall — Draw a card. (Leads to: Throne)", "Well  —  Scry 2. (Leads to: Throne)", "Throne — Win."].join("\n");

  it("an effect: its line alone, in Oracle's shape", () => {
    const doc = dungeonDocOf(ODD);
    const next = composeDungeonText(setDungeonRoomEffect(doc, keyOf(doc, "Hall"), "Draw two cards."));
    expect(lines(next)).toEqual([lines(ODD)[0], "Hall — Draw two cards. (Leads to: Throne)", lines(ODD)[2], lines(ODD)[3]]);
  });
  it("an effect is one line of the text: a line break typed in it is a space", () => {
    const doc = dungeonDocOf(ODD);
    const next = setDungeonRoomEffect(doc, keyOf(doc, "Hall"), "Draw\na card.");
    expect(lines(composeDungeonText(next))[1]).toBe("Hall — Draw a card. (Leads to: Throne)");
  });
  it("a rename: the room's line and every link to it follow; the linking line keeps its name and effect as typed", () => {
    const doc = dungeonDocOf(ODD);
    const next = composeDungeonText(renameDungeonRoom(doc, keyOf(doc, "Hall"), "Great Hall"));
    expect(lines(next)).toEqual([
      "Gate - Scry 1. (Leads to: Great Hall, Well)",
      "Great Hall — Draw a card. (Leads to: Throne)",
      lines(ODD)[2],
      lines(ODD)[3],
    ]);
    expect(dungeonMap(next).problems).toEqual([]);
  });
  it("a name typed half-way, emptied or the same as another's never moves a room to another level", () => {
    const doc = dungeonDocOf(LOST_MINE);
    const before = dungeonEditorView(doc).levels.map((l) => l.rooms.map((r) => r.key));
    const lair = keyOf(doc, "Goblin Lair");
    for (const name of ["", "Mine Tunnels", "Gob"]) {
      expect(dungeonEditorView(renameDungeonRoom(doc, lair, name)).levels.map((l) => l.rooms.map((r) => r.key))).toEqual(before);
    }
  });
  it("a link that named no room becomes a link to the room that takes the name — when the maker leaves its box, never as it is typed (#920 review 1)", () => {
    const doc = dungeonDocOf("Gate — Scry 1. (Leads to: Hall)\nThrone — Win.");
    expect(doc.rooms[0]!.links).toEqual([{ kind: "name", name: "Hall" }]);
    const throne = doc.rooms[1]!.key;
    // Typed: "Hall" on the way to "Hallway" takes nothing.
    const typed = renameDungeonRoom(doc, throne, "Hall");
    expect(typed.rooms[0]!.links).toEqual([{ kind: "name", name: "Hall" }]);
    const on = renameDungeonRoom(typed, throne, "Hallway");
    expect(on.rooms[0]!.links).toEqual([{ kind: "name", name: "Hall" }]);
    expect(composeDungeonText(on)).toBe("Gate — Scry 1. (Leads to: Hall)\nHallway — Win.");
    // Left with the name: the link is the room's.
    const next = commitDungeonRoom(typed, throne, null);
    expect(next.rooms[0]!.links).toEqual([{ kind: "room", key: throne }]);
    expect(composeDungeonText(next)).toBe("Gate — Scry 1. (Leads to: Hall)\nHall — Win.");
    // …and nothing to take: the link stays a name (the name the box was
    // left with is the room's own from now on).
    const left = commitDungeonRoom(on, throne, null);
    expect(left.rooms[0]!.links).toEqual([{ kind: "name", name: "Hall" }]);
    expect(left.rooms[1]!.written).toBe("Hallway");
  });
});

describe("links", () => {
  it("a tick writes the link in the rooms' reading order; an untick takes it out", () => {
    const doc = dungeonDocOf(LOST_MINE);
    const lair = keyOf(doc, "Goblin Lair");
    const fungi = keyOf(doc, "Fungi Cavern");
    const storeroom = keyOf(doc, "Storeroom");
    const on = setDungeonLink(doc, lair, fungi, true);
    expect(lines(composeDungeonText(on))[1]).toBe(
      "Goblin Lair — Create a 1/1 red Goblin creature token. (Leads to: Storeroom, Dark Pool, Fungi Cavern)",
    );
    const off = setDungeonLink(doc, lair, storeroom, false);
    expect(lines(composeDungeonText(off))[1]).toBe("Goblin Lair — Create a 1/1 red Goblin creature token. (Leads to: Dark Pool)");
    // Unticking every link: no "Leads to" at all.
    const none = setDungeonLink(off, lair, keyOf(doc, "Dark Pool"), false);
    expect(lines(composeDungeonText(none))[1]).toBe("Goblin Lair — Create a 1/1 red Goblin creature token.");
  });
  it("a link to a room listed ABOVE moves rooms down the text as little as the links need (paths only go down)", () => {
    // Tomb: Oubliette (level 2) is listed after Sandfall Cell (level 3).
    // Unticked from the end, it may lead to Sandfall Cell instead.
    const doc = dungeonDocOf(TOMB);
    const oubliette = keyOf(doc, "Oubliette");
    const off = setDungeonLink(doc, oubliette, keyOf(doc, "Cradle of the Death God"), false);
    const view = dungeonEditorView(off);
    expect(dungeonLinkChoices(off, view, oubliette).find((c) => c.label === "Sandfall Cell")).toMatchObject({ ticked: false, reason: null });
    const text = composeDungeonText(setDungeonLink(off, oubliette, keyOf(doc, "Sandfall Cell"), true));
    expect(parseDungeonText(text).map((r) => r.name)).toEqual(["Trapped Entry", "Veils of Fear", "Oubliette", "Sandfall Cell", "Cradle of the Death God"]);
    expect(dungeonMap(text).problems).toEqual([]);
    // Every line kept its characters but Oubliette's.
    expect(lines(text).filter((line) => lines(TOMB).includes(line))).toHaveLength(4);
    expect(lines(text)[2]).toBe("Oubliette — Discard a card and sacrifice a creature, an artifact, and a land. (Leads to: Sandfall Cell)");
  });
  it("a name link no room has is unticked by its name", () => {
    const doc = dungeonDocOf("Gate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.");
    expect(composeDungeonText(removeDungeonNameLink(doc, doc.rooms[0]!.key, "Nowhere"))).toBe("Gate — Scry 1. (Leads to: Throne)\nThrone — Win.");
  });
});

describe("the links a room offers, and why one is off", () => {
  const choices = (text: string, room: string) => {
    const doc = dungeonDocOf(text);
    return dungeonLinkChoices(doc, dungeonEditorView(doc), keyOf(doc, room)).map((c) => ({
      label: c.label,
      place: c.place,
      ticked: c.ticked,
      reason: c.reason,
      problem: c.problem,
    }));
  };

  it("the start: one level down ticked; two levels down off — it would skip beside a room just below", () => {
    expect(choices(LOST_MINE, "Cave Entrance")).toEqual([
      { label: "Goblin Lair", place: "below", ticked: true, reason: null, problem: null },
      { label: "Mine Tunnels", place: "below", ticked: true, reason: null, problem: null },
      ...["Storeroom", "Dark Pool", "Fungi Cavern"].map((label) => ({
        label,
        place: "skip",
        ticked: false,
        reason: "it is two levels down, and this room already leads to the level just below it",
        problem: null,
      })),
    ]);
  });
  it("a room whose walls don't meet another's: too far apart for a door", () => {
    const lair = choices(LOST_MINE, "Goblin Lair");
    expect(lair.find((c) => c.label === "Fungi Cavern")).toEqual({
      label: "Fungi Cavern",
      place: "below",
      ticked: false,
      reason: "too far apart for a door",
      problem: null,
    });
    expect(lair.find((c) => c.label === "Storeroom")?.ticked).toBe(true);
    // The end is two levels down: off (this room leads just below it).
    expect(lair.find((c) => c.label === "Temple of Dumathoin")?.reason).toMatch(/two levels down/);
  });
  it("a room that skips a level: a room just below it is off, as all its ways out must skip", () => {
    expect(choices(TOMB, "Oubliette").find((c) => c.label === "Sandfall Cell")?.reason).toBe(
      "this room skips a level to “Cradle of the Death God”: all its ways out must skip",
    );
  });
  it("the end leads nowhere: it offers nothing", () => {
    expect(choices(LOST_MINE, "Temple of Dumathoin")).toEqual([]);
  });
  it("a room nothing reaches is offered to every room, and a link the map can't draw keeps its problem beside it", () => {
    const text = ["Gate — Scry 1. (Leads to: Hall, Throne)", "Hall — Draw a card. (Leads to: Throne)", "Cell — Scry 2. (Leads to: Throne)", "Throne — Win."].join("\n");
    const gate = choices(text, "Gate");
    expect(gate.find((c) => c.label === "Cell")).toMatchObject({ place: "unreached", ticked: false, reason: null });
    expect(gate.find((c) => c.label === "Throne")).toMatchObject({ ticked: true, problem: expect.stringContaining("two levels down") });
  });
  it("a name no room has is a ticked link to untick, with its words", () => {
    const named = choices("Gate — Scry 1. (Leads to: Nowhere)\nThrone — Win.", "Gate");
    expect(named.find((c) => c.label === "Nowhere")).toEqual({
      label: "Nowhere",
      place: "other",
      ticked: true,
      reason: null,
      problem: "No room is called “Nowhere”: untick it, or give a room that name.",
    });
  });
  it("a full level: a link that would put a fifth room on it is off, with the cap", () => {
    // The wide sample's second level holds four rooms; a room nothing
    // reaches, linked from the start, would be the fifth.
    const wide = DUNGEON_SAMPLES.wide.split("\n");
    const text = [...wide.slice(0, -1), "Side Door — Scry 1.", wide[wide.length - 1]].join("\n");
    expect(choices(text, "Tide Gate").find((c) => c.label === "Side Door")?.reason).toBe(
      `level 2 would hold 5 rooms (at most ${DUNGEON.maxRoomsPerLevel})`,
    );
  });
});

describe("adding and removing rooms and levels", () => {
  it("a room added to a level goes after its rooms, reached from above and leading below, with no new problem", () => {
    const doc = dungeonDocOf(MAD_MAGE);
    const added = addDungeonRoom(doc, 2);
    if (!("doc" in added)) throw new Error(added.reason);
    const text = composeDungeonText(added.doc);
    expect(levelsOf(added.doc)[2]).toEqual(["Goblin Bazaar", "Twisted Caverns", NEW_DUNGEON_ROOM_NAME]);
    // Its line waits for an effect (the checks say so) — nothing else is wrong.
    expect(dungeonMap(text).problems.map((p) => p.kind)).toEqual(["missing_effect"]);
    expect(lines(text)[4]).toBe(`${NEW_DUNGEON_ROOM_NAME} (Leads to: Lost Level)`);
    // Every line of the text kept its characters but the one it is reached from.
    expect(lines(text)[1]).toBe(`Dungeon Level — Scry 1. (Leads to: Goblin Bazaar, Twisted Caverns, ${NEW_DUNGEON_ROOM_NAME})`);
    expect(lines(MAD_MAGE).filter((line) => lines(text).includes(line))).toHaveLength(8);
  });
  it("where no room above and below can reach it with every door kept, it is added all the same — the checks say what to fix", () => {
    // Lost Mine's second level split three ways: Goblin Lair and Dark Pool,
    // Mine Tunnels and Fungi Cavern no longer share wall for a door.
    const added = addDungeonRoom(dungeonDocOf(LOST_MINE), 1);
    if (!("doc" in added)) throw new Error(added.reason);
    expect(levelsOf(added.doc)[1]).toEqual(["Goblin Lair", "Mine Tunnels", NEW_DUNGEON_ROOM_NAME]);
    expect(dungeonMap(composeDungeonText(added.doc)).problems.map((p) => p.kind)).toEqual(["missing_effect", "no_door", "no_door"]);
  });
  it("a second new room takes the next free name", () => {
    const one = addDungeonRoom(dungeonDocOf(LOST_MINE), 1);
    if (!("doc" in one)) throw new Error(one.reason);
    const two = addDungeonRoom(one.doc, 2);
    if (!("doc" in two)) throw new Error(two.reason);
    expect(two.doc.rooms.find((r) => r.key === two.key)!.name).toBe(`${NEW_DUNGEON_ROOM_NAME} 2`);
  });
  it("is refused on the start's and the end's level, on a full level and in a full dungeon — with the cap's words", () => {
    const doc = dungeonDocOf(DUNGEON_SAMPLES.wide);
    expect(addDungeonRoom(doc, 0)).toHaveProperty("reason");
    expect(addDungeonRoom(doc, 2)).toHaveProperty("reason");
    expect(addDungeonRoom(doc, 1)).toEqual({ reason: `level 2 holds at most ${DUNGEON.maxRoomsPerLevel} rooms` });
    const twelve = ["A — x. (Leads to: B1, B2, B3)", ...[1, 2, 3].map((n) => `B${n} — x. (Leads to: C${n})`), ...[1, 2, 3].map((n) => `C${n} — x. (Leads to: D${n})`), ...[1, 2, 3].map((n) => `D${n} — x. (Leads to: Z)`), "Y — x. (Leads to: Z)", "Z — x."];
    expect(addDungeonRoom(dungeonDocOf(twelve.join("\n")), 1)).toEqual({ reason: DUNGEON_ROOMS_CAP_REASON });
    expect(addDungeonLevel(dungeonDocOf(twelve.join("\n")))).toEqual({ reason: DUNGEON_ROOMS_CAP_REASON });
  });
  it("a level added above the end: every way into the end now leads to the new room, which leads to the end", () => {
    const doc = dungeonDocOf(LOST_MINE);
    const added = addDungeonLevel(doc);
    if (!("doc" in added)) throw new Error(added.reason);
    expect(levelsOf(added.doc)).toEqual([...levelsOf(doc).slice(0, -1), [NEW_DUNGEON_ROOM_NAME], ["Temple of Dumathoin"]]);
    const text = composeDungeonText(added.doc);
    expect(lines(text).slice(3, 6).every((line) => line.endsWith(`(Leads to: ${NEW_DUNGEON_ROOM_NAME})`))).toBe(true);
    expect(lines(text)[6]).toBe(`${NEW_DUNGEON_ROOM_NAME} (Leads to: Temple of Dumathoin)`);
  });
  it("a level added to a one-room dungeon is its new end; a ninth level is refused", () => {
    const one = addDungeonLevel(dungeonDocOf("Gate — Scry 1."));
    if (!("doc" in one)) throw new Error(one.reason);
    expect(composeDungeonText(one.doc)).toBe(`Gate — Scry 1. (Leads to: ${NEW_DUNGEON_ROOM_NAME})\n${NEW_DUNGEON_ROOM_NAME}`);
    const eight = Array.from({ length: 8 }, (_, i) => (i < 7 ? `R${i} — x. (Leads to: R${i + 1})` : `R${i} — x.`)).join("\n");
    expect(addDungeonLevel(dungeonDocOf(eight))).toEqual({ reason: DUNGEON_LEVELS_CAP_REASON });
  });
  it("a room removed keeps the path through it: a room only it reached is reached from a room that led to it", () => {
    const doc = dungeonDocOf(DUNGEON_SAMPLES.short);
    const text = composeDungeonText(removeDungeonRoom(doc, keyOf(doc, "Ink-Black Pool")));
    expect(parseDungeonText(text).map((r) => r.name)).not.toContain("Ink-Black Pool");
    // Shelf of Drowned Names was reached only through it: the start leads
    // there now (the room moves up a level, and stretches down).
    expect(lines(text)[0]).toBe("Flooded Stair — Scry 1. (Leads to: Reading Room, Shelf of Drowned Names)");
    expect(lines(text).slice(1)).toEqual(lines(DUNGEON_SAMPLES.short).slice(2));
    expect(dungeonMap(text).problems).toEqual([]);
  });
  it("a level removed: the rooms above lead to the rooms below", () => {
    const doc = dungeonDocOf(LOST_MINE);
    const text = composeDungeonText(removeDungeonLevel(doc, 1));
    expect(lines(text)[0]).toBe("Cave Entrance — Scry 1. (Leads to: Storeroom, Dark Pool, Fungi Cavern)");
    expect(lines(text).slice(1)).toEqual(lines(LOST_MINE).slice(3));
    expect(dungeonMap(text).problems).toEqual([]);
  });
  it("never removes the start or the end; a room has its own Remove beside others on its level, a level between them its own", () => {
    const doc = dungeonDocOf(LOST_MINE);
    expect(removeDungeonRoom(doc, keyOf(doc, "Cave Entrance"))).toBe(doc);
    expect(removeDungeonRoom(doc, keyOf(doc, "Temple of Dumathoin"))).toBe(doc);
    const view = dungeonEditorView(doc);
    expect(canRemoveDungeonRoom(view, keyOf(doc, "Cave Entrance"))).toBe(false);
    expect(canRemoveDungeonRoom(view, keyOf(doc, "Goblin Lair"))).toBe(true);
    expect([0, 1, 2, 3].map((level) => canRemoveDungeonLevel(view, level))).toEqual([false, true, true, false]);
    const mage = dungeonDocOf(MAD_MAGE);
    // A level of one room: the room goes with its level.
    expect(canRemoveDungeonRoom(dungeonEditorView(mage), keyOf(mage, "Dungeon Level"))).toBe(false);
  });
});

describe("what a removal re-wired, said in words (#920: the owner's note)", () => {
  const removed = (text: string, name: string) => {
    const doc = dungeonDocOf(text);
    return { doc, next: removeDungeonRoom(doc, keyOf(doc, name)) };
  };
  it("a room that led only to the removed room now leads where it led; the room below is reached from it", () => {
    const { doc, next } = removed(
      ["Gate — Scry 1. (Leads to: Hall)", "Hall — Draw a card. (Leads to: Crypt)", "Crypt — Scry 2. (Leads to: End)", "End — Win."].join("\n"),
      "Hall",
    );
    expect(dungeonRewiring(doc, next)).toEqual(["“Gate” now leads to “Crypt”", "“Crypt” is now reached from “Gate”"]);
    expect(dungeonRemovalNote("“Hall”", doc, next)).toBe("Removing “Hall”: “Gate” now leads to “Crypt”; “Crypt” is now reached from “Gate”.");
  });
  it("a parent re-wired: the room below is ALSO reached from another room", () => {
    const { doc, next } = removed(
      [
        "Gate — Scry 1. (Leads to: A, B)",
        "A — Scry 1. (Leads to: Hall)",
        "B — Scry 1. (Leads to: Crypt)",
        "Hall — Draw a card. (Leads to: Crypt)",
        "Crypt — Scry 2. (Leads to: End)",
        "End — Win.",
      ].join("\n"),
      "Hall",
    );
    expect(dungeonRewiring(doc, next)).toEqual(["“A” now leads to “Crypt”", "“Crypt” is now also reached from “A”"]);
  });
  it("a child re-wired: Tomb's Sandfall Cell, reached only through Veils of Fear, is reached from the entry — which keeps its other way", () => {
    const { doc, next } = removed(TOMB, "Veils of Fear");
    expect(dungeonRemovalNote("“Veils of Fear”", doc, next)).toBe(
      "Removing “Veils of Fear”: “Trapped Entry” now also leads to “Sandfall Cell”; “Sandfall Cell” is now reached from “Trapped Entry”.",
    );
  });
  it("several parents given the same room: named together", () => {
    const { doc, next } = removed(
      [
        "Gate — Scry 1. (Leads to: A, B)",
        "A — Scry 1. (Leads to: Hall)",
        "B — Scry 1. (Leads to: Hall)",
        "Hall — Draw a card. (Leads to: Crypt)",
        "Crypt — Scry 2. (Leads to: End)",
        "End — Win.",
      ].join("\n"),
      "Hall",
    );
    expect(dungeonRewiring(doc, next)).toEqual(["“A” and “B” now lead to “Crypt”", "“Crypt” is now reached from “A” and “B”"]);
  });
  it("a level removed re-wires several rooms: Lost Mine's second level", () => {
    const doc = dungeonDocOf(LOST_MINE);
    expect(dungeonRemovalNote("level 2", doc, removeDungeonLevel(doc, 1))).toBe(
      "Removing level 2: “Cave Entrance” now leads to “Storeroom”, “Dark Pool” and “Fungi Cavern”; “Storeroom”, “Dark Pool” and “Fungi Cavern” are now reached from “Cave Entrance”.",
    );
  });
  it("a removal that re-wires nothing says nothing: Lost Mine's Storeroom", () => {
    const { doc, next } = removed(LOST_MINE, "Storeroom");
    expect(dungeonRewiring(doc, next)).toEqual([]);
    expect(dungeonRemovalNote("“Storeroom”", doc, next)).toBeNull();
  });
  it("an unnamed room is called what the editor calls it", () => {
    const doc = dungeonDocOf(["Gate — Scry 1. (Leads to: Hall)", "Hall — Draw a card. (Leads to: End)", "End — Win."].join("\n"));
    const unnamed = renameDungeonRoom(doc, keyOf(doc, "End"), "");
    const next = removeDungeonRoom(unnamed, keyOf(doc, "Hall"));
    // (The end's box is empty: the text keeps “End”, the editor names it.)
    expect(dungeonRewiring(unnamed, next)).toEqual(["“Gate” now leads to “Room 2”", "“Room 2” is now reached from “Gate”"]);
  });
});

describe("the editor's layout", () => {
  it("levels top to bottom, the text's order inside a level — Tomb's Oubliette on the second level, stretching down", () => {
    const doc = dungeonDocOf(TOMB);
    expect(levelsOf(doc)).toEqual([["Trapped Entry"], ["Veils of Fear", "Oubliette"], ["Sandfall Cell"], ["Cradle of the Death God"]]);
    const view = dungeonEditorView(doc);
    expect(view.levels[2]!.passing.map((r) => r.label)).toEqual(["Oubliette"]);
    expect(view.levels.map((l) => [l.start, l.end])).toEqual([
      [true, false],
      [false, false],
      [false, false],
      [false, true],
    ]);
    expect([...view.rooms.values()].sort((a, b) => a.number - b.number).map((r) => r.label)).toEqual([
      "Trapped Entry",
      "Veils of Fear",
      "Oubliette",
      "Sandfall Cell",
      "Cradle of the Death God",
    ]);
  });
  it("a room nothing reaches is listed apart, and an unnamed room is called by its number", () => {
    const doc = dungeonDocOf("Gate — Scry 1. (Leads to: Throne)\n — Scry 2. (Leads to: Throne)\nThrone — Win.");
    const view = dungeonEditorView(doc);
    expect(view.unreached.map((r) => r.label)).toEqual(["Room 3"]);
    expect(view.levels.map((l) => l.rooms.map((r) => r.label))).toEqual([["Gate"], ["Throne"]]);
  });
});

describe("a room's own words", () => {
  it("a name that can't read back out of the text, and why", () => {
    expect(dungeonRoomNameNote("Goblin Lair")).toBeNull();
    expect(dungeonRoomNameNote("Muiral’s Graveyard")).toBeNull();
    expect(dungeonRoomNameNote("Trap!")).toBeNull();
    expect(dungeonRoomNameNote("Hall - East")).toBe(DUNGEON_NAME_DASH_NOTE);
    expect(dungeonRoomNameNote("Hall, East")).toBe(DUNGEON_NAME_COMMA_NOTE);
    expect(dungeonRoomNameNote("Hall (East)")).toBe(DUNGEON_NAME_BRACKETS_NOTE);
  });
  it("an effect that ends with a “Leads to” of its own", () => {
    expect(dungeonRoomEffectNote("Scry 1.", false)).toBeNull();
    expect(dungeonRoomEffectNote("Scry 1. (Leads to: Hall)", false)).toBe(DUNGEON_EFFECT_LEADS_TO_NOTE);
  });
  it("print typography: the name a name's, the effect rules text's", () => {
    expect(dungeonRoomTypography({ name: "Muiral's Graveyard", effect: 'Target creature can\'t block - "Run!"' })).toEqual({
      name: "Muiral’s Graveyard",
      effect: "Target creature can’t block — “Run!”",
    });
    // Two hyphens in a name: an unspaced dash (a spaced one would part it).
    expect(dungeonRoomTypography({ name: "Hall--East", effect: "" }).name).toBe("Hall—East");
    // A leading "* " / "- " is a name's, never a list bullet.
    expect(dungeonRoomTypography({ name: "* Vault", effect: "" }).name).toBe("* Vault");
  });
});

describe("print typography of an EDIT: the rooms the maker changed, never the others", () => {
  const OPENED = "Muiral's Graveyard — Scry 1. (Leads to: Hall)\nHall — Draw a card.";
  it("a blur leaves a room the card opened with as it is — its links changing is no edit of its words", () => {
    const doc = dungeonDocOf(OPENED);
    const muiral = keyOf(doc, "Muiral's Graveyard");
    expect(tidyDungeonRoom(doc, muiral, OPENED)).toBe(doc);
    const unlinked = setDungeonLink(doc, muiral, keyOf(doc, "Hall"), false);
    expect(tidyDungeonRoom(unlinked, muiral, OPENED)).toBe(unlinked);
    // On a new card (nothing opened) the same room is set as print sets it.
    expect(composeDungeonText(tidyDungeonRoom(doc, muiral, null))).toBe("Muiral’s Graveyard — Scry 1. (Leads to: Hall)\nHall — Draw a card.");
  });
  it("a room's effect edited: that box alone is set — the name the card opened with stays as written (#920 round 2, 3)", () => {
    const doc = dungeonDocOf(OPENED);
    const edited = setDungeonRoomEffect(doc, keyOf(doc, "Muiral's Graveyard"), 'Scry 1 - "then" draw.');
    expect(composeDungeonText(tidyDungeonRoom(edited, keyOf(doc, "Muiral's Graveyard"), OPENED))).toBe(
      "Muiral's Graveyard — Scry 1 — “then” draw. (Leads to: Hall)\nHall — Draw a card.",
    );
  });
  it("the plain text box's blur: room by room, never a “Leads to” by itself", () => {
    const opened = "Gate — Scry 1. (Leads to: Muiral's Graveyard)\nMuiral's Graveyard — Scry 1.";
    const typed = "Gate — Scry 1 - now. (Leads to: Muiral's Graveyard)\nMuiral's Graveyard — Scry 1.";
    expect(dungeonTextTypeset(typed, opened)).toBe("Gate — Scry 1 — now. (Leads to: Muiral's Graveyard)\nMuiral's Graveyard — Scry 1.");
    expect(dungeonTextTypeset(opened, opened)).toBe(opened);
  });
});

describe("a blocked save: the part that fixes its first problem", () => {
  const blocked = (text: string) => dungeonBlocked(text);
  it("names the problem as the save does", () => {
    const text = "Gate — Scry 1. (Leads to: Nowhere)\nThrone — Win.";
    expect(blocked(text)?.message).toBe(dungeonProblemMessage(dungeonMap(text).problems[0]!));
    expect(blocked(LOST_MINE)).toBeNull();
  });
  it("routes each problem to its room's name, effect, links, the room or its level", () => {
    expect(blocked("")?.field).toBe(dungeonRoomAnchor(0, "name"));
    expect(blocked("Gate — Scry 1. (Leads to: Hall)\n — x (Leads to: Throne)\nHall — y. (Leads to: Throne)\nThrone — Win.")?.field).toBe(
      dungeonRoomAnchor(1, "name"),
    );
    expect(blocked("Gate — Scry 1. (Leads to: Hall)\nHall")?.field).toBe(dungeonRoomAnchor(1, "effect"));
    expect(blocked("Gate — Scry 1. (Leads to: Hall)\nHall — x. (Leads to: Hall)\nHall — y.")?.field).toBe(dungeonRoomAnchor(2, "name"));
    expect(blocked("Gate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.")?.field).toBe(dungeonRoomAnchor(0, "links"));
    expect(blocked("Gate — Scry 1. (Leads to: Throne)\nCell — x. (Leads to: Throne)\nThrone — Win.")?.field).toBe(dungeonRoomAnchor(1));
    expect(blocked("Gate — Scry 1. (Leads to: Hall, Throne)\nHall — x.\nThrone — Win.")?.field).toBe(dungeonRoomAnchor(1, "links"));
    const wide = ["A — x. (Leads to: B1, B2, B3, B4, B5)", ...[1, 2, 3, 4, 5].map((n) => `B${n} — x. (Leads to: Z)`), "Z — x."].join("\n");
    expect(blocked(wide)?.field).toBe(dungeonLevelAnchor(1));
    const tall = Array.from({ length: 9 }, (_, i) => (i < 8 ? `R${i} — x. (Leads to: R${i + 1})` : `R${i} — x.`)).join("\n");
    expect(blocked(tall)?.field).toBe(DUNGEON_EDITOR_ANCHOR);
  });
  it("an error the map does not make (the text's length) is fixed in the plain text box", () => {
    expect(dungeonErrorField(LOST_MINE, "Up to 4000 characters.")).toBe(DUNGEON_TEXT_ANCHOR);
    const text = "Gate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.";
    expect(dungeonErrorField(text, blocked(text)!.message)).toBe(dungeonRoomAnchor(0, "links"));
    expect(dungeonErrorField(text, null)).toBeNull();
  });
});

describe("the review's round (#920)", () => {
  it("a map problem of a text that is no longer this one is routed nowhere — never to the text's fold (review 3)", () => {
    const text = "Gate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.";
    const stale = dungeonBlocked(text)!.message;
    const fixed = "Gate — Scry 1. (Leads to: Throne)\nThrone — Win.";
    expect(dungeonErrorField(fixed, stale)).toBeNull();
    // …nor while another of the map's problems is the text's first.
    const other = "Gate — Scry 1. (Leads to: Throne)\nThrone — Win.\nCell — Scry 2.";
    expect(dungeonBlocked(other)!.message).not.toBe(stale);
    expect(dungeonErrorField(other, stale)).toBeNull();
    expect(dungeonErrorField(other, dungeonBlocked(other)!.message)).toBe(dungeonBlocked(other)!.field);
    // An error the map never makes still goes to the text.
    expect(dungeonErrorField(fixed, "Up to 4000 characters.")).toBe(DUNGEON_TEXT_ANCHOR);
  });
  it("a name typed and taken back key by key, never left: the text holds no fragment of it (round 2, 1)", () => {
    let doc = dungeonDocOf("");
    const start = doc.rooms[0]!.key;
    doc = setDungeonRoomEffect(doc, start, "Scry 1.");
    for (const name of ["G", "Ga", "Gat", "Gate", "Gat", "Ga", "G", ""]) doc = renameDungeonRoom(doc, start, name);
    const text = composeDungeonText(doc);
    expect(text).not.toMatch(/^G/);
    // The map says the room has no name: the save waits, on its name box.
    expect(dungeonBlocked(text)?.field).toBe(dungeonRoomAnchor(0, "name"));
  });
  it("every message of the map is known as the map's, whatever its rooms and numbers; nothing else is", () => {
    const problems: DungeonProblem[] = [
      { kind: "empty" },
      { kind: "missing_name", line: 3 },
      { kind: "missing_effect", room: "Hall (East)" },
      { kind: "duplicate_name", room: "Mind—Flayer Den" },
      { kind: "unknown_room", from: "Gate", to: "Nowhere $&" },
      { kind: "leads_up", from: "A", to: "B" },
      { kind: "no_way_in", room: "Cell" },
      { kind: "no_way_out", room: "Cell" },
      { kind: "skips_too_far", from: "A", to: "D" },
      { kind: "mixed_skip", from: "A", to: "C" },
      { kind: "no_door", from: "A", to: "C" },
      { kind: "level_too_wide", level: 2, count: 5 },
      { kind: "too_many_levels", count: 9 },
      { kind: "too_many_rooms", count: 13 },
    ];
    for (const problem of problems) expect(isDungeonProblemMessage(dungeonProblemMessage(problem)), problem.kind).toBe(true);
    for (const other of ["Up to 4000 characters.", "Required", "", "“Gate” leads"]) expect(isDungeonProblemMessage(other)).toBe(false);
  });
});

describe("the entry line (PR 4, owner Q11): a box of its own above the levels", () => {
  it("is read from the text's first line, and the text reads back byte for byte (Oracle's Undercity; blank lines, Windows line ends)", () => {
    const doc = dungeonDocOf(UNDERCITY_ORACLE);
    expect(doc.entry?.text).toBe(UNDERCITY_ORACLE.split("\n")[0]);
    expect(doc.rooms.map((r) => r.name)).toEqual(dungeonDocOf(UNDERCITY).rooms.map((r) => r.name));
    expect(composeDungeonText(doc)).toBe(UNDERCITY_ORACLE);
    const odd = "\r\n  Only the brave.  \r\n\r\nGate — Scry 1. (Leads to: Hall)\r\nHall — Draw a card.";
    expect(dungeonDocOf(odd).entry).toMatchObject({ text: "Only the brave.", gap: [""] });
    expect(composeDungeonText(dungeonDocOf(odd))).toBe(odd);
    // Every other change keeps it as it was.
    const renamed = renameDungeonRoom(dungeonDocOf(odd), dungeonDocOf(odd).rooms[1]!.key, "Hall Two");
    expect(lines(composeDungeonText(renamed).replace(/\r/g, "")).slice(0, 3)).toEqual(["", "  Only the brave.  ", ""]);
  });
  it("typed: written first; edited: its words; emptied: gone, its blank lines with it", () => {
    const doc = dungeonDocOf(LOST_MINE);
    expect(doc.entry).toBeNull();
    const typed = setDungeonEntry(doc, "Only the brave.");
    expect(composeDungeonText(typed)).toBe(`Only the brave.\n${LOST_MINE}`);
    expect(dungeonMap(composeDungeonText(typed)).problems).toEqual([]);
    expect(dungeonDocOf(composeDungeonText(typed)).entry?.text).toBe("Only the brave.");
    // Spaces round the words are not written while it is typed.
    expect(lines(composeDungeonText(setDungeonEntry(doc, "  Only the brave. ")))[0]).toBe("Only the brave.");
    // Emptied: the text is the rooms', byte for byte.
    expect(composeDungeonText(setDungeonEntry(typed, ""))).toBe(LOST_MINE);
    const removed = setDungeonEntry(dungeonDocOf(UNDERCITY_ORACLE), "   ");
    expect(composeDungeonText(removed)).toBe(UNDERCITY);
    expect(composeDungeonText(setDungeonEntry(dungeonDocOf("\n\nGo in.\nGate — Scry 1. (Leads to: End)\nEnd — Win."), ""))).toBe(
      "Gate — Scry 1. (Leads to: End)\nEnd — Win.",
    );
  });
  it("an untouched entry line keeps its characters; the same words typed again are the same line", () => {
    const text = `  You can't enter.  \nGate — Scry 1. (Leads to: End)\nEnd — Win.`;
    const doc = dungeonDocOf(text);
    expect(composeDungeonText(setDungeonEntry(doc, "You can't enter."))).toBe(text);
    expect(lines(composeDungeonText(setDungeonEntry(doc, "You can't come in.")))[0]).toBe("You can't come in.");
  });
  it("with no entry line, a FIRST room that would read as one is written with its dash — a room never turns into the entry line", () => {
    const doc = dungeonDocOf("");
    const [start, end] = doc.rooms.map((r) => r.key) as [string, string];
    // The start leads nowhere yet, a name alone; the end typed below it.
    const unlinked = setDungeonLink(renameDungeonRoom(renameDungeonRoom(doc, start, "Cave"), end, "Temple"), start, end, false);
    const text = composeDungeonText(unlinked);
    expect(text).toBe("Cave —\nTemple");
    expect(dungeonDocOf(text).entry).toBeNull();
    expect(dungeonDocOf(text).rooms.map((r) => r.name)).toEqual(["Cave", "Temple"]);
    // …but after an entry line, no dash is needed (the entry is the first line).
    expect(composeDungeonText(setDungeonEntry(unlinked, "Go in."))).toBe("Go in.\nCave\nTemple");
  });
  it("what the save waits for: an entry line the card would read as a room, or an entry line with no room after it", () => {
    const shaped = setDungeonEntry(dungeonDocOf(LOST_MINE), "Deep — very deep");
    expect(dungeonNameGaps(shaped)[0]).toEqual({ key: "entry", field: DUNGEON_ENTRY_ANCHOR, message: DUNGEON_ENTRY_SHAPE_NOTE });
    expect(dungeonErrorField(composeDungeonText(shaped), DUNGEON_ENTRY_SHAPE_NOTE, shaped)).toBe(DUNGEON_ENTRY_ANCHOR);
    const alone = setDungeonEntry(dungeonDocOf(""), "Go in.");
    expect(composeDungeonText(alone)).toBe("Go in.");
    expect(dungeonNameGaps(alone)[0]).toMatchObject({ field: dungeonRoomAnchor(0, "name"), message: DUNGEON_ENTRY_ALONE_NOTE });
    // A stale one (fixed a moment ago) is routed nowhere.
    expect(dungeonErrorField(LOST_MINE, DUNGEON_ENTRY_SHAPE_NOTE, dungeonDocOf(LOST_MINE))).toBeNull();
    expect(dungeonNameGaps(setDungeonEntry(dungeonDocOf(LOST_MINE), "Go in."))).toEqual([]);
  });
  it("a room's anchors count the TEXT's rooms — the entry line is none of them", () => {
    const view = dungeonEditorView(dungeonDocOf(UNDERCITY_ORACLE));
    expect([...view.rooms.values()].map((r) => r.textIndex)).toEqual(parseDungeonText(UNDERCITY_ORACLE).map((_, i) => i));
    const broken = `Go in.\nGate — Scry 1. (Leads to: Nowhere, Throne)\nThrone — Win.`;
    expect(dungeonBlocked(broken)?.field).toBe(dungeonRoomAnchor(0, "links"));
  });
});
