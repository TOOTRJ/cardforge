import { describe, expect, it } from "vitest";
import oracle from "./fixtures/dungeon-oracle.json";
import {
  DUNGEON,
  DUNGEON_TONE_KEY,
  DUNGEON_TONE_VALUES,
  dungeonEntryOf,
  dungeonFirstRoomLine,
  dungeonMap,
  dungeonNameKey,
  dungeonProblemMessage,
  dungeonProblems,
  dungeonSplitCells,
  dungeonToneForKey,
  dungeonToneOf,
  isDungeonEntryShaped,
  mapDungeonRooms,
  parseDungeonLine,
  parseDungeonText,
  serializeDungeonText,
  type DungeonProblem,
} from "@/lib/cards/dungeon";

// The dungeon's ONE grammar and map (TODO 4.86, owner decisions Q2 / Q4):
// Scryfall's Oracle shape, the map computed from it, every rule a typed
// problem. The four official dungeons' Oracle text (the fixture) is the
// reference: each reads with no problem and lands on print's rows.

const byName = (name: string) => oracle.dungeons.find((d) => d.name === name)!.oracle_text;
const LOST_MINE = byName("Lost Mine of Phandelver");
const MAD_MAGE = byName("Dungeon of the Mad Mage");
const TOMB = byName("Tomb of Annihilation");
// Undercity's first line is the entry reminder (the entry line, PR 4): the
// rooms alone here; UNDERCITY_ORACLE is the whole text.
const UNDERCITY_ORACLE = byName("Undercity");
const UNDERCITY = UNDERCITY_ORACLE.split("\n").slice(1).join("\n");
const UNDERCITY_ENTRY = UNDERCITY_ORACLE.split("\n")[0]!;

const kinds = (problems: DungeonProblem[]) => problems.map((p) => p.kind);

describe("parseDungeonLine", () => {
  it("reads Oracle's shape: name, em dash, effect, (Leads to: …)", () => {
    expect(parseDungeonLine("Cave Entrance — Scry 1. (Leads to: Goblin Lair, Mine Tunnels)", 0)).toEqual({
      name: "Cave Entrance",
      effect: "Scry 1.",
      leadsTo: ["Goblin Lair", "Mine Tunnels"],
      line: 0,
    });
  });
  it("reads a typed hyphen or two as the dash", () => {
    expect(parseDungeonLine("Forge - Draw a card. (Leads to: Arena)", 3)).toMatchObject({ name: "Forge", effect: "Draw a card.", leadsTo: ["Arena"] });
    expect(parseDungeonLine("Forge -- Draw a card.", 3)).toMatchObject({ name: "Forge", effect: "Draw a card.", leadsTo: [] });
  });
  it("splits at the FIRST spaced dash; an unspaced one is the effect's (-4/-0)", () => {
    expect(parseDungeonLine("Fungi Cavern — Target creature gets -4/-0 until your next turn.", 0)).toMatchObject({
      name: "Fungi Cavern",
      effect: "Target creature gets -4/-0 until your next turn.",
    });
  });
  it("a line with no dash is a name with no effect; one opening with a dash has no name", () => {
    expect(parseDungeonLine("Lost Level", 0)).toMatchObject({ name: "Lost Level", effect: "" });
    expect(parseDungeonLine("Lost Level —", 0)).toMatchObject({ name: "Lost Level", effect: "" });
    expect(parseDungeonLine("— Scry 2.", 0)).toMatchObject({ name: "", effect: "Scry 2." });
  });
  it("a blank line is no room", () => {
    expect(parseDungeonLine("   ", 4)).toBeNull();
    expect(parseDungeonText("A — Scry 1. (Leads to: B)\n\nB — Draw a card.").map((r) => r.line)).toEqual([0, 2]);
  });
});

describe("serializeDungeonText", () => {
  it("is parseDungeonText's inverse on Oracle's own text", () => {
    for (const d of oracle.dungeons) {
      const text = d.name === "Undercity" ? UNDERCITY : d.oracle_text;
      expect(serializeDungeonText(parseDungeonText(text))).toBe(text);
    }
  });
});

describe("the entry line (PR 4, owner Q11; CR 701.49d)", () => {
  it("Undercity's Oracle text: its first line is the entry line, the rooms are print's — no problem", () => {
    expect(UNDERCITY_ENTRY).toBe(`You can't enter this dungeon unless you "venture into Undercity."`);
    expect(dungeonEntryOf(UNDERCITY_ORACLE)).toEqual({ text: UNDERCITY_ENTRY, line: 0 });
    expect(parseDungeonText(UNDERCITY_ORACLE)).toEqual(parseDungeonText(UNDERCITY).map((room) => ({ ...room, line: room.line + 1 })));
    const map = dungeonMap(UNDERCITY_ORACLE);
    expect(map.problems).toEqual([]);
    expect(map.entry).toEqual({ text: UNDERCITY_ENTRY, line: 0 });
    expect(map.rooms.map((r) => r.name)).toEqual(dungeonMap(UNDERCITY).rooms.map((r) => r.name));
    expect(dungeonMap(UNDERCITY).entry).toBeNull();
  });
  it("is the FIRST non-blank line, when it reads as no room and another line follows", () => {
    expect(dungeonEntryOf("\n  Only the worthy.  \nGate — Scry 1.")).toEqual({ text: "Only the worthy.", line: 1 });
    // A lone line is still a room (it always was).
    expect(dungeonEntryOf("Only the worthy.")).toBeNull();
    expect(dungeonEntryOf("Only the worthy.\n\n")).toBeNull();
    // A line that reads as a room is the first room.
    for (const first of ["Gate — Scry 1.", "Gate —", "— Scry 1.", "Gate (Leads to: Vault)", "Gate - Scry 1.", "Gate -- Scry 1."]) {
      expect(dungeonEntryOf(`${first}\nVault — Draw a card.`), first).toBeNull();
    }
    // Only the first line: a dash-less line further down is a room with no
    // effect (its problem, as before).
    const later = dungeonMap("Gate — Scry 1. (Leads to: Vault)\nVault");
    expect(later.entry).toBeNull();
    expect(kinds(later.problems)).toContain("missing_effect");
  });
  it("its shape: no spaced dash anywhere and no “(Leads to: …)” — an unspaced dash and quotes are words", () => {
    expect(isDungeonEntryShaped(UNDERCITY_ENTRY)).toBe(true);
    expect(isDungeonEntryShaped("Creatures get -1/-0 here.")).toBe(true);
    expect(isDungeonEntryShaped("A well-lit hall")).toBe(true);
    expect(isDungeonEntryShaped("Deep — very deep")).toBe(false);
    expect(isDungeonEntryShaped("Enter (Leads to: Hall)")).toBe(false);
    expect(isDungeonEntryShaped("   ")).toBe(false);
  });
  it("round trip: serialize writes it first; parse + entry read back what was written", () => {
    const rooms = parseDungeonText(UNDERCITY_ORACLE);
    expect(serializeDungeonText(rooms, UNDERCITY_ENTRY)).toBe(UNDERCITY_ORACLE);
    expect(serializeDungeonText(rooms)).toBe(UNDERCITY);
    // No rooms: no entry line written.
    expect(serializeDungeonText([], UNDERCITY_ENTRY)).toBe("");
  });
  it("NOT the inverse for an entry that isn't entry-shaped (#922 review 4, the doc says so): written as typed, read back as a room", () => {
    const rooms = parseDungeonText(UNDERCITY);
    const text = serializeDungeonText(rooms, "Deep — very deep");
    expect(text.split("\n")[0]).toBe("Deep — very deep");
    expect(dungeonEntryOf(text)).toBeNull();
    expect(parseDungeonText(text)[0]).toMatchObject({ name: "Deep", effect: "very deep" });
  });
  it("a writer's dash-less FIRST room closes with its dash — it never reads back as the entry line", () => {
    const text = serializeDungeonText([
      { name: "Gate", effect: "", leadsTo: [] },
      { name: "Vault", effect: "Draw a card.", leadsTo: [] },
    ]);
    expect(text).toBe("Gate —\nVault — Draw a card.");
    expect(dungeonEntryOf(text)).toBeNull();
    expect(parseDungeonText(text).map((r) => r.name)).toEqual(["Gate", "Vault"]);
    expect(dungeonFirstRoomLine("Gate — Scry 1.")).toBe("Gate — Scry 1.");
    expect(dungeonFirstRoomLine("Gate (Leads to: Vault)")).toBe("Gate (Leads to: Vault)");
    // A lone room needs no dash (a lone line is a room).
    expect(serializeDungeonText([{ name: "Gate", effect: "", leadsTo: [] }])).toBe("Gate");
  });
  it("print typography's pass: the entry line is a box of its own — set as rules text, never a room's name; kept when asked, byte for byte", () => {
    const text = `  You can't enter.  \r\nGate — Scry 1. (Leads to: Vault)\r\nVault — Draw a card.`;
    const seen: string[] = [];
    const out = mapDungeonRooms(text, () => null, (entry) => {
      seen.push(entry);
      return entry.replace("'", "’");
    });
    expect(seen).toEqual(["You can't enter."]);
    // (The set words keep the line's own spacing and line ending.)
    expect(out).toBe(`  You can’t enter.  \r\nGate — Scry 1. (Leads to: Vault)\r\nVault — Draw a card.`);
    expect(mapDungeonRooms(text, () => null, () => null)).toBe(text);
  });
});

describe("dungeonMap — the four official dungeons", () => {
  it("each reads with no problem", () => {
    for (const text of [LOST_MINE, MAD_MAGE, TOMB, UNDERCITY]) expect(dungeonProblems(text)).toEqual([]);
  });
  it("Lost Mine: rows 1-2-3-1 at 16 / 8+8 / 5+6+5 / 16, doors centred on the overlaps (print's cells)", () => {
    const map = dungeonMap(LOST_MINE);
    expect(map.levels).toBe(4);
    expect(map.rooms.map((r) => [r.level, ...r.span])).toEqual([
      [0, 0, 16],
      [1, 0, 8],
      [1, 8, 16],
      [2, 0, 5],
      [2, 5, 11],
      [2, 11, 16],
      [3, 0, 16],
    ]);
    // Print (research §2): 4 and 12; 2.5, 6.5, 9.5, 13.5; 2.5, 8, 13.5.
    expect(map.doors.map((d) => d.centre)).toEqual([4, 12, 2.5, 6.5, 9.5, 13.5, 2.5, 8, 13.5]);
  });
  it("Mad Mage: seven levels 1-1-2-1-2-1-1", () => {
    const map = dungeonMap(MAD_MAGE);
    expect(map.levels).toBe(7);
    const perLevel = Array.from({ length: map.levels }, (_, l) => map.rooms.filter((r) => r.level === l).length);
    expect(perLevel).toEqual([1, 1, 2, 1, 2, 1, 1]);
  });
  it("Tomb: Oubliette skips a level and STRETCHES down; Sandfall Cell takes the other half of its row", () => {
    const map = dungeonMap(TOMB);
    const room = (name: string) => map.rooms.find((r) => r.name === name)!;
    expect(map.levels).toBe(4);
    expect(room("Oubliette")).toMatchObject({ level: 1, lastRow: 2, span: [8, 16] });
    expect(room("Veils of Fear")).toMatchObject({ level: 1, lastRow: 1, span: [0, 8] });
    expect(room("Sandfall Cell")).toMatchObject({ level: 2, span: [0, 8] });
    expect(room("Cradle of the Death God")).toMatchObject({ level: 3, span: [0, 16] });
    // Oubliette's door is on the wall under ITS last row, over Cradle.
    const door = map.doors.find((d) => map.rooms[d.from]!.name === "Oubliette")!;
    expect(door).toMatchObject({ row: 2, overlap: [8, 16], centre: 12 });
  });
  it("Undercity: 1-2-3-2-1", () => {
    const map = dungeonMap(UNDERCITY);
    const perLevel = Array.from({ length: map.levels }, (_, l) => map.rooms.filter((r) => r.level === l).length);
    expect(perLevel).toEqual([1, 2, 3, 2, 1]);
  });
});

describe("dungeonMap — the rules (Q4), each a typed problem", () => {
  it("no rooms", () => {
    expect(kinds(dungeonProblems(""))).toEqual(["empty"]);
    expect(kinds(dungeonProblems("\n \n"))).toEqual(["empty"]);
  });
  it("names unique (case and print's quotes aside)", () => {
    expect(kinds(dungeonProblems("Gate — Scry 1. (Leads to: Hall)\nhall — Draw a card. (Leads to: Hall)\nHall — Scry 2."))).toContain("duplicate_name");
    expect(dungeonNameKey("Muiral’s  Graveyard")).toBe(dungeonNameKey("muiral's graveyard"));
  });
  it("a link by a curly-quoted name finds the typed one", () => {
    expect(dungeonProblems("Gate — Scry 1. (Leads to: Muiral’s Graveyard)\nMuiral's Graveyard — Draw a card.")).toEqual([]);
  });
  it("exactly one start: every room but the first needs a way in", () => {
    const problems = dungeonProblems("A — Scry 1. (Leads to: C)\nB — Scry 1. (Leads to: C)\nC — Draw a card.");
    expect(problems).toContainEqual({ kind: "no_way_in", room: "B" });
  });
  it("exactly one end: every room but the last needs a way out", () => {
    const problems = dungeonProblems("A — Scry 1. (Leads to: B, C)\nB — Scry 1.\nC — Draw a card.");
    expect(problems).toContainEqual({ kind: "no_way_out", room: "B" });
  });
  it("no loops: a link leads to a room listed later", () => {
    const problems = dungeonProblems("A — Scry 1. (Leads to: B)\nB — Scry 1. (Leads to: A, C)\nC — Draw a card.");
    expect(problems).toContainEqual({ kind: "leads_up", from: "B", to: "A" });
    expect(kinds(dungeonProblems("A — Scry 1. (Leads to: A, B)\nB — Draw a card."))).toContain("leads_up");
  });
  it("an unknown name", () => {
    expect(dungeonProblems("A — Scry 1. (Leads to: Nowhere, B)\nB — Draw a card.")).toContainEqual({ kind: "unknown_room", from: "A", to: "Nowhere" });
  });
  it("a room needs an effect and a name", () => {
    expect(kinds(dungeonProblems("A — Scry 1. (Leads to: B)\nB"))).toContain("missing_effect");
    expect(kinds(dungeonProblems("A — Scry 1.\n— Draw a card."))).toContain("missing_name");
  });
  it("a link skips one level at most", () => {
    // A → D skips two levels (B, C in between on the longest path).
    const text = "A — Scry 1. (Leads to: B, D)\nB — Scry 1. (Leads to: C)\nC — Scry 1. (Leads to: D)\nD — Draw a card.";
    expect(kinds(dungeonProblems(text))).toContain("skips_too_far");
    // …and a room whose ONLY way out skips two levels: drawn (it stretches)
    // and still refused — print's Oubliette skips one.
    const far = "S — Scry 1. (Leads to: A, B)\nA — Scry 1. (Leads to: C)\nC — Scry 1. (Leads to: E)\nE — Scry 1. (Leads to: D)\nB — Scry 1. (Leads to: D)\nD — Draw a card.";
    expect(dungeonProblems(far)).toEqual([{ kind: "skips_too_far", from: "B", to: "D" }]);
    // One level skipped is print's rule, and no problem.
    const one = "S — Scry 1. (Leads to: A, B)\nA — Scry 1. (Leads to: C)\nC — Scry 1. (Leads to: D)\nB — Scry 1. (Leads to: D)\nD — Draw a card.";
    expect(dungeonProblems(one)).toEqual([]);
  });
  it("a room that skips a level skips with every way out", () => {
    const text = "A — Scry 1. (Leads to: B, C)\nB — Scry 1. (Leads to: C, D)\nC — Scry 1. (Leads to: D)\nD — Draw a card.";
    // B (level 1) leads to C (level 2) and D (level 3).
    expect(dungeonProblems(text)).toContainEqual({ kind: "mixed_skip", from: "B", to: "D" });
  });
  it("the door rule: linked rooms share at least 2 cells of wall", () => {
    // Level 1: four rooms of 4 cells; level 2: one room of 16. The outer
    // rooms of level 1 overlap level 2's room fully — fine. Now make the
    // level-2 rooms three (5 + 6 + 5): room 1 [0,4] → [5,11] shares nothing.
    const text = [
      "A — Scry 1. (Leads to: B1, B2, B3, B4)",
      "B1 — Scry 1. (Leads to: C2)",
      "B2 — Scry 1. (Leads to: C1)",
      "B3 — Scry 1. (Leads to: C2)",
      "B4 — Scry 1. (Leads to: C3)",
      "C1 — Scry 1. (Leads to: D)",
      "C2 — Scry 1. (Leads to: D)",
      "C3 — Scry 1. (Leads to: D)",
      "D — Draw a card.",
    ].join("\n");
    const problems = dungeonProblems(text);
    // B1 [0,4] → C2 [5,11]: no common wall. B2 [4,8] → C1 [0,5]: 1 cell.
    expect(problems).toContainEqual({ kind: "no_door", from: "B1", to: "C2" });
    expect(problems).toContainEqual({ kind: "no_door", from: "B2", to: "C1" });
    // B3 [8,12] → C2 [5,11]: 3 cells — a door.
    expect(problems).not.toContainEqual({ kind: "no_door", from: "B3", to: "C2" });
  });
  it("the caps: rooms a level, levels, rooms", () => {
    const wide = ["A — Scry 1. (Leads to: B1, B2, B3, B4, B5)", ...[1, 2, 3, 4, 5].map((n) => `B${n} — Scry 1. (Leads to: Z)`), "Z — Draw a card."].join("\n");
    expect(dungeonProblems(wide)).toContainEqual({ kind: "level_too_wide", level: 2, count: 5 });
    const deep = Array.from({ length: DUNGEON.maxLevels + 1 }, (_, i) => (i === DUNGEON.maxLevels ? `R${i} — Draw a card.` : `R${i} — Scry 1. (Leads to: R${i + 1})`)).join("\n");
    expect(kinds(dungeonProblems(deep))).toContain("too_many_levels");
    expect(kinds(dungeonProblems(deep.split("\n").slice(1).join("\n").replace(/^R1 /, "R1 ")))).not.toContain("too_many_levels");
  });
  it("every problem has words", () => {
    const all: DungeonProblem[] = [
      { kind: "empty" },
      { kind: "missing_name", line: 2 },
      { kind: "missing_effect", room: "A" },
      { kind: "duplicate_name", room: "A" },
      { kind: "unknown_room", from: "A", to: "B" },
      { kind: "leads_up", from: "A", to: "B" },
      { kind: "no_way_in", room: "A" },
      { kind: "no_way_out", room: "A" },
      { kind: "skips_too_far", from: "A", to: "B" },
      { kind: "mixed_skip", from: "A", to: "B" },
      { kind: "no_door", from: "A", to: "B" },
      { kind: "level_too_wide", level: 2, count: 5 },
      { kind: "too_many_levels", count: 9 },
      { kind: "too_many_rooms", count: 15 },
    ];
    for (const p of all) expect(dungeonProblemMessage(p).length).toBeGreaterThan(10);
    expect(dungeonProblemMessage({ kind: "no_way_out", room: "Lost *Level*" })).toContain("“Lost Level”");
  });
});

describe("dungeonSplitCells", () => {
  it("print's spans on the 16-cell grid", () => {
    expect(dungeonSplitCells(16, 1)).toEqual([16]);
    expect(dungeonSplitCells(16, 2)).toEqual([8, 8]);
    expect(dungeonSplitCells(16, 3)).toEqual([5, 6, 5]);
    expect(dungeonSplitCells(16, 4)).toEqual([4, 4, 4, 4]);
    expect(dungeonSplitCells(16, 5)).toEqual([3, 3, 4, 3, 3]);
  });
});

describe("the tones (Q5)", () => {
  it("map onto the colour keys frame_reviews allows; stone is the colourless key", () => {
    expect(DUNGEON_TONE_KEY).toEqual({ stone: "c", slate: "u", moss: "g", amethyst: "b" });
    for (const tone of DUNGEON_TONE_VALUES) expect(dungeonToneForKey(DUNGEON_TONE_KEY[tone])).toBe(tone);
    expect(new Set(Object.values(DUNGEON_TONE_KEY)).size).toBe(4);
  });
  it("absent or unknown = stone", () => {
    expect(dungeonToneOf(null)).toBe("stone");
    expect(dungeonToneOf({})).toBe("stone");
    expect(dungeonToneOf({ dungeonTone: "lava" })).toBe("stone");
    expect(dungeonToneOf({ dungeonTone: "moss" })).toBe("moss");
  });
});

describe("the seeded and sample dungeons are dungeons the creator saves", () => {
  it("every room text in supabase/seeds/61_dungeons.sql and the visual matrix's samples reads with no problem", async () => {
    const { readFileSync } = await import("node:fs");
    const { DUNGEON_SAMPLES } = await import("@/tests/visual/matrix");
    const seed = readFileSync("supabase/seeds/61_dungeons.sql", "utf8");
    const texts = [...seed.matchAll(/E'((?:[^']|'')*)'/g)].map((m) => m[1]!.replace(/''/g, "'").replace(/\\n/g, "\n"));
    expect(texts).toHaveLength(3);
    // (The entry line sample is a line, not a map: the matrix prints it
    // above the short map — PR 4.)
    const { entry, ...maps } = DUNGEON_SAMPLES;
    for (const text of [...texts, ...Object.values(maps), `${entry}\n${maps.short}`]) expect(dungeonProblems(text), text.slice(0, 40)).toEqual([]);
    expect(dungeonEntryOf(`${entry}\n${maps.short}`)?.text).toBe(entry);
  });
});
