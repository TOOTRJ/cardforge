import { describe, expect, it } from "vitest";
import fixture from "@/tests/unit/cards/fixtures/class-case-oracle.json";
import {
  CASE_SOLVE_REMINDER,
  CLASS_MAX_LEVELS,
  CLASS_REMINDER,
  caseSectionLines,
  caseTextFits,
  classLevelsWithoutCost,
  classTextFits,
  extraClassLevelLines,
  hasSolveReminder,
  parseCaseText,
  parseClassText,
  serializeCaseText,
  serializeClassText,
  withSolveReminder,
} from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Class and Case TEXT: the card's one rules text in
// Scryfall's own shape (owner decision 1, 2026-12-04: no face_content). Every
// paper Class and Case Scryfall has (fixtures/class-case-oracle.json) reads
// as its levels / sections and writes back to its own text, byte for byte.
// ---------------------------------------------------------------------------

type Row = { layout: string; printing: string; oracle: string };
const cards = (fixture as { cards: Row[] }).cards;
const classes = cards.filter((c) => c.layout === "class");
const cases = cards.filter((c) => c.layout === "case");

describe("a Class's text", () => {
  it("every printed Class reads as the reminder and three levels, and writes back to its own oracle text", () => {
    expect(classes.length).toBeGreaterThanOrEqual(33);
    for (const card of classes) {
      const parsed = parseClassText(card.oracle);
      expect(parsed.reminder, card.printing).toBe(true);
      expect(parsed.levels.map((l) => l.level), card.printing).toEqual([1, 2, 3]);
      expect(parsed.levels.slice(1).every((l) => /^(\{[^}]+\})+$/.test(l.cost)), card.printing).toBe(true);
      expect(serializeClassText(parsed), card.printing).toBe(card.oracle);
      expect(classTextFits(card.oracle)).toBe(true);
      expect(classLevelsWithoutCost(card.oracle)).toEqual([]);
    }
  });

  it("keeps a level's paragraphs together (AFR #202's and TMT #67's level 3 have two)", () => {
    const ninja = classes.find((c) => c.oracle.includes("sneak abilities"))!;
    const level3 = parseClassText(ninja.oracle).levels[2]!;
    expect(level3.cost).toBe("{B}");
    expect(level3.text.split("\n")).toHaveLength(2);
  });

  it("reads the reminder only as print's own first line", () => {
    expect(parseClassText(`${CLASS_REMINDER}\nDraw a card.`).reminder).toBe(true);
    expect(parseClassText(`  (gain the next level as a sorcery  to add its ability.)\nDraw a card.`).reminder).toBe(true);
    const other = parseClassText("(This is something else.)\nDraw a card.");
    expect(other.reminder).toBe(false);
    expect(other.levels[0]!.text).toBe("(This is something else.)\nDraw a card.");
    // Not the first line: level 1's text.
    expect(parseClassText(`Draw a card.\n${CLASS_REMINDER}`).reminder).toBe(false);
  });

  it("reads a level line with no cost yet (the editor's new row), and asks for its cost", () => {
    const text = `${CLASS_REMINDER}\nDraw a card.\n: Level 2\n{3}{W}: Level 3\nGain 3 life.`;
    const parsed = parseClassText(text);
    expect(parsed.levels.map((l) => [l.level, l.cost, l.text])).toEqual([
      [1, "", "Draw a card."],
      [2, "", ""],
      [3, "{3}{W}", "Gain 3 life."],
    ]);
    expect(classLevelsWithoutCost(text)).toEqual([2]);
  });

  it("draws four levels at most: a fifth level line stays in the last level's text as typed", () => {
    const text = ["A.", "{1}: Level 2", "B.", "{2}: Level 3", "C.", "{3}: Level 4", "D.", "{4}: Level 5", "E."].join("\n");
    const parsed = parseClassText(text);
    expect(parsed.levels).toHaveLength(CLASS_MAX_LEVELS);
    expect(parsed.levels[3]!.text).toBe("D.\n{4}: Level 5\nE.");
    expect(extraClassLevelLines(text)).toEqual(["{4}: Level 5"]);
    expect(serializeClassText(parsed)).toBe(text);
  });

  it("a text with no level line is no Class (the AI guard)", () => {
    expect(classTextFits("Flying")).toBe(false);
    expect(classTextFits(`${CLASS_REMINDER}\nFlying`)).toBe(false);
    expect(classTextFits("")).toBe(false);
  });

  it("writes the canonical text: no blank lines, an empty level 1 left out, Windows line ends read", () => {
    const parsed = parseClassText(`${CLASS_REMINDER}\r\n\r\n{2}{W} :  level 2\r\n\r\nGain 2 life.\r\n`);
    expect(serializeClassText(parsed)).toBe(`${CLASS_REMINDER}\n{2}{W}: Level 2\nGain 2 life.`);
  });
});

describe("a Case's text", () => {
  it("every printed Case reads as its text, To solve and Solved, and writes back to its own oracle text", () => {
    expect(cases.length).toBeGreaterThanOrEqual(13);
    for (const card of cases) {
      const parsed = parseCaseText(card.oracle);
      expect(parsed.text, card.printing).not.toBe("");
      expect(parsed.toSolve, card.printing).not.toBeNull();
      expect(parsed.solved, card.printing).not.toBeNull();
      // Every MKM / MKC Case prints the solve reminder; MBC #62 Case of the
      // Lost Witness (2026, an acorn card from Alchemy's MKM) prints none.
      expect(hasSolveReminder(parsed.toSolve), card.printing).toBe(card.printing !== "MBC #62");
      expect(serializeCaseText(parsed), card.printing).toBe(card.oracle);
      expect(caseTextFits(card.oracle)).toBe(true);
    }
  });

  it("keeps each section's words as stored for the frame to draw", () => {
    const sections = caseSectionLines("Draw a card.\nTo solve -- You have no cards in hand.\nSolved - Draw two cards.\nThen gain 2 life.");
    expect(sections.text).toEqual(["Draw a card."]);
    expect(sections.toSolve).toEqual(["To solve -- You have no cards in hand."]);
    expect(sections.solved).toEqual(["Solved - Draw two cards.", "Then gain 2 life."]);
    const parsed = parseCaseText("Draw a card.\nTo solve -- You have no cards in hand.\nSolved - Draw two cards.");
    expect(parsed).toEqual({ text: "Draw a card.", toSolve: "You have no cards in hand.", solved: "Draw two cards." });
  });

  it("opens each section once, in whichever order the text has them (the #858 check)", () => {
    const parsed = parseCaseText("Solved — A.\nTo solve — B.\nTo solve — C.");
    expect(parsed.toSolve).toBe("B.\nTo solve — C.");
    expect(parsed.solved).toBe("A.");
  });

  it("a text without both sections is no Case (the AI guard)", () => {
    expect(caseTextFits("Draw a card.")).toBe(false);
    expect(caseTextFits("Draw a card.\nTo solve — X.")).toBe(false);
    expect(caseTextFits("Draw a card.\nSolved — X.")).toBe(false);
  });

  it("puts the solve reminder on and off the end of To solve", () => {
    expect(withSolveReminder("You control seven or more lands.", true)).toBe(`You control seven or more lands. ${CASE_SOLVE_REMINDER}`);
    expect(withSolveReminder(`You control seven or more lands. ${CASE_SOLVE_REMINDER}`, false)).toBe("You control seven or more lands.");
    expect(withSolveReminder("", true)).toBe(CASE_SOLVE_REMINDER);
    expect(withSolveReminder("X.", false)).toBe("X.");
  });
});
