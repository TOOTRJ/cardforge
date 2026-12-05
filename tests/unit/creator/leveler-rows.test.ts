import { describe, expect, it } from "vitest";
import {
  DEFAULT_FIRST_RANGE,
  applyLevelerEdit,
  extraLevelLines,
  hasLevelUpLine,
  levelNumberOf,
  levelUpLine,
  levelerRowsOfText,
} from "@/lib/creator/leveler-rows";
import { levelerCutNote, levelerCutOf } from "@/lib/creator/leveler-fit";
import { parseLevelerText } from "@/lib/cards/leveler";

// ---------------------------------------------------------------------------
// TODO 4.5e — the leveler editor's data: a VIEW of the one rules text
// (Scryfall's shape), two levels (owner decision 9a: the second range starts
// at the first's end + 1 — written when the maker edits the first range, or
// when a card gets its first levels), nothing written on open, and a change
// rewrites ONLY its own part of the text: every other line keeps its
// characters (an edit never changes what its maker did not touch). The
// "text really cut" note is read from the layout (owner decision 3a).
// ---------------------------------------------------------------------------

const CARAVAN_ESCORT = "Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-4\n2/2\nLEVEL 5+\n5/5\nFirst strike";
const lines = (text: string) => text.split("\n");
/** The lines of `after` that differ from `before`'s, by index (same count). */
function changedLines(before: string, after: string): number[] {
  const a = lines(before);
  const b = lines(after);
  expect(b).toHaveLength(a.length);
  return a.flatMap((line, i) => (line === b[i] ? [] : [i]));
}

describe("the leveler editor's rows (lib/creator/leveler-rows.ts)", () => {
  it("reads a stored text's rows as the text holds them", () => {
    const rows = levelerRowsOfText(CARAVAN_ESCORT);
    expect(rows.intro).toBe("Level up {2} ({2}: Put a level counter on this. Level up only as a sorcery.)");
    expect(rows.levels.map((l) => [l.from, l.to, l.power, l.toughness, l.text, l.inText])).toEqual([
      [1, 4, "2", "2", "", true],
      [5, null, "5", "5", "First strike", true],
    ]);
  });

  it("shows two empty levels on a text with none, and writes them only once one is filled in", () => {
    const rows = levelerRowsOfText("Flying");
    expect(rows.levels.map((l) => [l.from, l.to, l.inText])).toEqual([
      [DEFAULT_FIRST_RANGE.from, DEFAULT_FIRST_RANGE.to, false],
      [DEFAULT_FIRST_RANGE.to + 1, null, false],
    ]);
    // A new card's first level: both, in Scryfall's shape, after the top band.
    expect(applyLevelerEdit("Flying", { part: "abilities", level: 1, text: "Trample" })).toBe("Flying\nLEVEL 1-3\nLEVEL 4+\nTrample");
    expect(applyLevelerEdit("", { part: "pt", level: 0, power: "2", toughness: "2" })).toBe("LEVEL 1-3\n2/2\nLEVEL 4+");
  });

  it("starts the second range right after the first one ends — when the maker edits the first range (owner decision 9a)", () => {
    const next = applyLevelerEdit(CARAVAN_ESCORT, { part: "range", from: 2, to: 6 });
    expect(next).toBe(CARAVAN_ESCORT.replace("LEVEL 1-4", "LEVEL 2-6").replace("LEVEL 5+", "LEVEL 7+"));
    expect(changedLines(CARAVAN_ESCORT, next)).toEqual([1, 3]);
  });

  it("writes a level's P/T only when both values are there (an incomplete one would read as an ability)", () => {
    const half = applyLevelerEdit(CARAVAN_ESCORT, { part: "pt", level: 0, power: "2", toughness: "" });
    expect(half).not.toContain("2/\n");
    expect(half).toBe(CARAVAN_ESCORT.replace("LEVEL 1-4\n2/2\n", "LEVEL 1-4\n"));
    expect(parseLevelerText(half).levels[0]!.power).toBe("");
    // …and puts it back where it was once both are typed.
    expect(applyLevelerEdit(half, { part: "pt", level: 0, power: "3", toughness: "2" })).toBe(CARAVAN_ESCORT.replace("2/2", "3/2"));
  });

  it("keeps the maker's text as typed (a trailing space and a trailing new line survive the round trip)", () => {
    const spaced = applyLevelerEdit(CARAVAN_ESCORT, { part: "abilities", level: 1, text: "First strike " });
    expect(spaced.endsWith("First strike ")).toBe(true);
    expect(levelerRowsOfText(spaced).levels[1]!.text).toBe("First strike ");
    const newline = applyLevelerEdit(CARAVAN_ESCORT, { part: "abilities", level: 0, text: "Vigilance\n" });
    expect(levelerRowsOfText(newline).levels[0]!.text).toBe("Vigilance\n");
  });

  describe("an edit of one part leaves every other line byte for byte (#859 check 4)", () => {
    it("a stored LEVEL 1-2 … LEVEL 5+ shows 5+ and keeps it when level 1's power changes", () => {
      const stored = "Level up {1}\nLEVEL 1-2\n2/2\nFlying\nLEVEL 5+\n4/4\nFirst strike";
      const rows = levelerRowsOfText(stored);
      expect(rows.levels[1]!.from).toBe(5);
      const next = applyLevelerEdit(stored, { part: "pt", level: 0, power: "3", toughness: "2" });
      expect(next).toBe(stored.replace("2/2", "3/2"));
      expect(changedLines(stored, next)).toEqual([2]);
    });

    it("a lone LEVEL 3+ keeps its one level when its P/T or abilities change", () => {
      const stored = "Level up {1}\nLEVEL 3+\n3/3\nFlying";
      const rows = levelerRowsOfText(stored);
      expect([rows.levels[0]!.from, rows.levels[0]!.to, rows.levels[0]!.inText, rows.levels[1]!.inText]).toEqual([3, null, true, false]);
      expect(applyLevelerEdit(stored, { part: "pt", level: 0, power: "4", toughness: "4" })).toBe(stored.replace("3/3", "4/4"));
      expect(applyLevelerEdit(stored, { part: "abilities", level: 0, text: "Reach" })).toBe(stored.replace("Flying", "Reach"));
      expect(applyLevelerEdit(stored, { part: "intro", text: "Level up {2}" })).toBe(stored.replace("{1}", "{2}"));
    });

    it("a third level (LEVEL 3-5 … LEVEL 6+) keeps its -5 and its last level when level 1 changes", () => {
      const stored = "Level up {1}\nLEVEL 1-2\n1/1\nLEVEL 3-5\n2/2\nFlying\nLEVEL 6+\n4/4\nTrample";
      expect(levelerRowsOfText(stored).levels[1]!.to).toBe(5);
      expect(extraLevelLines(stored)).toEqual(["LEVEL 6+"]);
      const next = applyLevelerEdit(stored, { part: "pt", level: 0, power: "2", toughness: "1" });
      expect(changedLines(stored, next)).toEqual([2]);
      const abilities = applyLevelerEdit(stored, { part: "abilities", level: 0, text: "Vigilance" });
      expect(abilities).toBe(stored.replace("LEVEL 1-2\n1/1\n", "LEVEL 1-2\n1/1\nVigilance\n"));
    });

    it("keeps every other line's characters: its case, its spaces, its Windows line end", () => {
      const stored = "level up {2}  \r\nLevel 1–4\r\n2/2\r\nlevel 5+\r\n5/5\r\nFirst strike";
      const next = applyLevelerEdit(stored, { part: "abilities", level: 1, text: "First strike, vigilance" });
      expect(next).toBe("level up {2}  \r\nLevel 1–4\r\n2/2\r\nlevel 5+\r\n5/5\r\nFirst strike, vigilance");
      const pt = applyLevelerEdit(stored, { part: "pt", level: 0, power: "3", toughness: "3" });
      expect(pt).toBe(stored.replace("2/2", "3/3"));
    });

    it("adds a level's P/T line right after its level line when the text holds none", () => {
      const stored = "Level up {1}\nLEVEL 1-7\n{T}: Add {C}.\nLEVEL 8+\nScry 1.";
      expect(applyLevelerEdit(stored, { part: "pt", level: 1, power: "1", toughness: "1" })).toBe("Level up {1}\nLEVEL 1-7\n{T}: Add {C}.\nLEVEL 8+\n1/1\nScry 1.");
    });

    it("adds the second level after a lone first one (an open first range closes on its start)", () => {
      expect(applyLevelerEdit("LEVEL 3+\n3/3", { part: "abilities", level: 1, text: "Flying" })).toBe("LEVEL 3-3\n3/3\nLEVEL 4+\nFlying");
      expect(applyLevelerEdit("LEVEL 1-2\n1/1", { part: "pt", level: 1, power: "2", toughness: "2" })).toBe("LEVEL 1-2\n1/1\nLEVEL 3+\n2/2");
    });
  });

  it("reads a level number: 1 to 98 for the first range", () => {
    expect(levelNumberOf("4", 98)).toBe(4);
    expect(levelNumberOf("98", 98)).toBe(98);
    expect(levelNumberOf("99", 98)).toBeNull();
    expect(levelNumberOf("0", 98)).toBeNull();
    expect(levelNumberOf("", 98)).toBeNull();
    expect(levelNumberOf("1a", 98)).toBeNull();
  });

  it("names a third level line kept in the second level's text (the grammar's own level-line test)", () => {
    expect(extraLevelLines(`${CARAVAN_ESCORT}\nLEVEL 9+`)).toEqual(["LEVEL 9+"]);
    expect(extraLevelLines(`${CARAVAN_ESCORT}\nlevel 9–12`)).toEqual(["level 9–12"]);
    expect(extraLevelLines(CARAVAN_ESCORT)).toEqual([]);
  });

  it("reads a P/T past blank lines after its level line (#859 check 5a)", () => {
    const parsed = parseLevelerText("LEVEL 1-2\n\n2/2\nFlying\nLEVEL 3+\n3/3");
    expect([parsed.levels[0]!.power, parsed.levels[0]!.toughness, parsed.levels[0]!.text]).toEqual(["2", "2", "Flying"]);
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

  it("names the band whose text is cut, and says what the card does with it", () => {
    const huge = Array.from({ length: 40 }, () => "Flying, vigilance, trample and lifelink.").join(" ");
    const cut = levelerCutOf({ ...base, rulesText: CARAVAN_ESCORT.replace("First strike", huge) });
    expect(cut).toEqual({ top: false, levels: [1] });
    expect(levelerCutNote(cut!, ["1-4", "5+"])).toContain("level 5+");
    expect(levelerCutNote(cut!, ["1-4", "5+"])).toMatch(/from its first line and cuts off the end/);
  });

  it("says nothing on a stamped card whose last band only TOUCHES the arch — nothing is cut (#859 check, round 4)", () => {
    const lines = ["Whenever this creature", "attacks it deals", "damage to each creature"].join("\n");
    const rulesText = `Level up {1}{U} ({1}{U}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-2\n2/2\nFlying\nLEVEL 3+\n3/3\n${lines}`;
    for (const rarity of ["rare", "common"]) {
      const card = { ...base, frameStyle: { template: "m15leveler", finish: "regular", stamp: "auto" } as never, colorIdentity: ["blue" as const], cost: "{1}{U}", rarity, rulesText, title: "X" };
      expect(levelerCutOf(card), rarity).toBeNull();
    }
  });

  it("measures a ~ as the card's name, as the renderers draw it (#859 check 5f)", () => {
    // Eight ~s: a short name holds in the band, a 70-character one can't.
    const text = CARAVAN_ESCORT.replace("First strike", Array.from({ length: 8 }, () => "~").join(" "));
    const short = levelerCutOf({ ...base, rulesText: text, title: "X" });
    const long = levelerCutOf({ ...base, rulesText: text, title: "Kargan Dragonlord of the Shatterskull Pass, Warden of the Eldrazi Gates" });
    expect(short).toBeNull();
    expect(long).toEqual({ top: false, levels: [1] });
  });
});
