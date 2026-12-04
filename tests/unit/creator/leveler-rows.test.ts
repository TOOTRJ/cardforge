import { describe, expect, it } from "vitest";
import {
  DEFAULT_FIRST_RANGE,
  composeLevelerText,
  extraLevelLines,
  hasLevelUpLine,
  levelNumberOf,
  levelUpLine,
  levelerRowsOfText,
  withFirstRange,
} from "@/lib/creator/leveler-rows";
import { levelerCutNote, levelerCutOf } from "@/lib/creator/leveler-fit";
import { parseLevelerText } from "@/lib/cards/leveler";

// ---------------------------------------------------------------------------
// TODO 4.5e — the leveler editor's data: a VIEW of the one rules text
// (Scryfall's shape), two levels (owner decision 9a: the second range starts
// at the first's end + 1), nothing written on open, and the "text really
// cut" note read from the layout (owner decision 3a).
// ---------------------------------------------------------------------------

const CARAVAN_ESCORT = "Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-4\n2/2\nLEVEL 5+\n5/5\nFirst strike";

describe("the leveler editor's rows (lib/creator/leveler-rows.ts)", () => {
  it("reads a stored text's rows, and writes them back byte for byte", () => {
    const rows = levelerRowsOfText(CARAVAN_ESCORT);
    expect(rows.levelsWritten).toBe(true);
    expect(rows.levels.map((l) => [l.from, l.to, l.power, l.toughness, l.text])).toEqual([
      [1, 4, "2", "2", ""],
      [5, null, "5", "5", "First strike"],
    ]);
    expect(composeLevelerText(rows)).toBe(CARAVAN_ESCORT);
  });

  it("shows two empty levels on a text with none, and writes nothing until one is filled in", () => {
    const rows = levelerRowsOfText("Flying");
    expect(rows.levelsWritten).toBe(false);
    expect(rows.levels.map((l) => [l.from, l.to])).toEqual([
      [DEFAULT_FIRST_RANGE.from, DEFAULT_FIRST_RANGE.to],
      [DEFAULT_FIRST_RANGE.to + 1, null],
    ]);
    expect(composeLevelerText(rows)).toBe("Flying");
    expect(composeLevelerText({ ...rows, levelsWritten: true })).toBe("Flying\nLEVEL 1-3\nLEVEL 4+");
  });

  it("starts the second range right after the first one ends (owner decision 9a)", () => {
    const rows = withFirstRange(levelerRowsOfText(CARAVAN_ESCORT), 2, 6);
    expect(composeLevelerText(rows)).toBe(CARAVAN_ESCORT.replace("LEVEL 1-4", "LEVEL 2-6").replace("LEVEL 5+", "LEVEL 7+"));
    // An end below the start is a one-level range.
    expect(composeLevelerText(withFirstRange(rows, 5, 3)).split("\n")).toContain("LEVEL 5-5");
  });

  it("writes a level's P/T only when both values are there (an incomplete one would read as an ability)", () => {
    const rows = levelerRowsOfText(CARAVAN_ESCORT);
    const half = { ...rows, levels: [{ ...rows.levels[0]!, toughness: "" }, rows.levels[1]!] };
    const text = composeLevelerText(half);
    expect(text).not.toContain("2/\n");
    expect(parseLevelerText(text).levels[0]!.power).toBe("");
  });

  it("keeps the maker's text as typed (a trailing space survives the round trip)", () => {
    const rows = levelerRowsOfText(CARAVAN_ESCORT);
    const typed = { ...rows, levels: [rows.levels[0]!, { ...rows.levels[1]!, text: "First strike " }] };
    expect(composeLevelerText(typed).endsWith("First strike ")).toBe(true);
  });

  it("reads a level number: 1 to 98 for the first range", () => {
    expect(levelNumberOf("4", 98)).toBe(4);
    expect(levelNumberOf("98", 98)).toBe(98);
    expect(levelNumberOf("99", 98)).toBeNull();
    expect(levelNumberOf("0", 98)).toBeNull();
    expect(levelNumberOf("", 98)).toBeNull();
    expect(levelNumberOf("1a", 98)).toBeNull();
  });

  it("names a third level line kept in the second level's text", () => {
    expect(extraLevelLines(`${CARAVAN_ESCORT}\nLEVEL 9+`)).toEqual(["LEVEL 9+"]);
    expect(extraLevelLines(CARAVAN_ESCORT)).toEqual([]);
  });

  it("writes the Level up line every printed leveler opens with", () => {
    expect(levelUpLine("{2}{W}")).toBe("Level up {2}{W} ({2}{W}: Put a level counter on this. Level up only as a sorcery.)");
    expect(hasLevelUpLine(levelUpLine())).toBe(true);
    expect(hasLevelUpLine("Flying\nlevel up {1}")).toBe(true);
    expect(hasLevelUpLine("Put a level counter on it.")).toBe(false);
  });
});

describe("the leveler editor's cut note (lib/creator/leveler-fit.ts)", () => {
  const base = { template: "m15leveler", cardType: "creature", colorIdentity: ["white" as const], rarity: "common" };

  it("says nothing while every band holds its text", () => {
    expect(levelerCutOf({ ...base, rulesText: CARAVAN_ESCORT })).toBeNull();
    expect(levelerCutOf({ ...base, template: "m15", rulesText: CARAVAN_ESCORT })).toBeNull();
  });

  it("names the band whose text is cut", () => {
    const huge = Array.from({ length: 40 }, () => "Flying, vigilance, trample and lifelink.").join(" ");
    const cut = levelerCutOf({ ...base, rulesText: CARAVAN_ESCORT.replace("First strike", huge) });
    expect(cut).toEqual({ top: false, levels: [1] });
    expect(levelerCutNote(cut!, ["1-4", "5+"])).toContain("level 5+");
  });
});
