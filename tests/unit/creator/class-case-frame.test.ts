import { describe, expect, it } from "vitest";
import fixture from "@/tests/unit/cards/fixtures/class-case-oracle.json";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER, parseClassText } from "@/lib/cards/class-case";
import { classFrameFits, classFrameOption, classFrameSections } from "@/lib/cards/class-frame";
import {
  NEW_CASE_ROWS,
  NEW_CLASS_ROWS,
  canAddClassLevel,
  caseRowsOfText,
  classLevelCostProblem,
  classRowsOfText,
  composeCaseText,
  composeClassText,
} from "@/lib/creator/class-rows";
import {
  framesForKind,
  subtypeFrameFits,
  subtypeFrameFor,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { submittedRulesOf, type StructuredRulesValues } from "@/lib/creator/structured-rules";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Class and Case frames in the creator (owner decisions
// 2026-12-04):
//   1. the rules text is the data — the editors are VIEWS of it; an
//      untouched edit saves the stored text byte for byte, a new card, a
//      remix or an edited text the canonical text;
//   2. looks of the Enchantment kind, followed from the Class / Case subtype
//      (the Vehicle's SUBTYPE_DRESSES), from M15 or the Nyx dress a new
//      enchantment starts on — "Standard" the way back;
//   3. a new Class starts with print's three levels, up to four;
//   4. the reminder filled in on a new card, and removable.
// ---------------------------------------------------------------------------

type Row = { layout: string; printing: string; oracle: string };
const cards = (fixture as { cards: Row[] }).cards;

describe("the frames' sections and the AI guard", () => {
  it("reads the frame's sections from its profile", () => {
    expect(classFrameSections("class")).toBe("levels");
    expect(classFrameSections("case")).toBe("solve");
    expect(classFrameSections("m15")).toBeNull();
    expect(classFrameOption("class")).toEqual({ classFrame: "levels" });
    expect(classFrameOption("m15nyx")).toEqual({});
  });

  it("lets a generated card onto a frame only with a text of its shape", () => {
    const klass = cards.find((c) => c.layout === "class")!.oracle;
    const kase = cards.find((c) => c.layout === "case")!.oracle;
    expect(classFrameFits("class", klass)).toBe(true);
    expect(classFrameFits("class", "Flying")).toBe(false);
    expect(classFrameFits("case", kase)).toBe(true);
    expect(classFrameFits("case", klass)).toBe(false);
    expect(classFrameFits("m15", "Flying")).toBe(true);
  });
});

describe("the subtype follow (decision 2)", () => {
  it("dresses the Enchantment kind alone, and only a card whose subtypes say the word", () => {
    for (const template of ["class", "case"] as const) {
      expect(templateRefusesKind(template, "enchantment")).toBe(false);
      for (const kind of ["creature", "artifact", "instant", "sorcery", "land", "token", "saga"] as const) {
        expect(templateRefusesKind(template, kind), `${template} ${kind}`).toBe(true);
      }
    }
    expect(subtypeFrameFits("class", ["Class"])).toBe(true);
    expect(subtypeFrameFits("class", ["Case"])).toBe(false);
    expect(subtypeFrameFits("case", ["case"])).toBe(true);
    expect(subtypeFrameFits("case", [])).toBe(false);
  });

  it("follows from M15 and from the Nyx dress a new enchantment starts on, and back to M15", () => {
    expect(subtypeFrameFor("m15", ["Class"])).toBe("class");
    expect(subtypeFrameFor("m15nyx", ["Class"])).toBe("class");
    expect(subtypeFrameFor("m15nyx", ["Case"])).toBe("case");
    expect(subtypeFrameFor("class", ["Class"])).toBe("class");
    expect(subtypeFrameFor("class", [])).toBe("m15");
    expect(subtypeFrameFor("case", ["Class"])).toBe("class");
    // A card on the Nyx dress whose subtypes say neither stays there.
    expect(subtypeFrameFor("m15nyx", ["Aura"])).toBe("m15nyx");
    // Not yet verified: no move.
    expect(subtypeFrameFor("m15nyx", ["Class"], () => false)).toBe("m15nyx");
    // The other dresses are untouched.
    expect(subtypeFrameFor("m15artifact", ["Vehicle"])).toBe("m15vehicle");
  });

  it("offers both frames under the Enchantment kind's Variations", () => {
    const verified = new Set(["class:w", "case:w", "m15:w", "m15nyx:w"]);
    const templates = framesForKind("enchantment", verified).map((f) => f.template);
    expect(templates).toEqual(expect.arrayContaining(["class", "case"]));
    expect(framesForKind("creature", verified).map((f) => f.template)).not.toContain("class");
  });
});

describe("the Class editor's rows (decisions 1, 3, 4)", () => {
  it("shows a new Class print's shape — the reminder and three levels — and writes nothing until typed", () => {
    expect(classRowsOfText("")).toEqual(NEW_CLASS_ROWS);
    expect(NEW_CLASS_ROWS.reminder).toBe(true);
    expect(NEW_CLASS_ROWS.levels).toHaveLength(2);
    // Typing in level 1 writes the whole shape, its levels' numbers by place.
    const typed = composeClassText({ ...NEW_CLASS_ROWS, first: "Draw a card." });
    expect(typed).toBe(`${CLASS_REMINDER}\nDraw a card.\n: Level 2\n: Level 3`);
    expect(classRowsOfText(typed)).toEqual({ ...NEW_CLASS_ROWS, first: "Draw a card." });
  });

  it("reads every printed Class back as the rows that compose its own text", () => {
    for (const card of cards.filter((c) => c.layout === "class")) {
      const rows = classRowsOfText(card.oracle);
      expect(rows.reminder, card.printing).toBe(true);
      expect(rows.levels, card.printing).toHaveLength(2);
      expect(composeClassText(rows), card.printing).toBe(card.oracle);
    }
  });

  it("removes the reminder, adds levels up to four, and asks for a level's cost", () => {
    const rows = classRowsOfText(cards.find((c) => c.layout === "class")!.oracle);
    expect(parseClassText(composeClassText({ ...rows, reminder: false })).reminder).toBe(false);
    const four = { ...rows, levels: [...rows.levels, { cost: "", text: "" }] };
    expect(canAddClassLevel(rows)).toBe(true);
    expect(canAddClassLevel(four)).toBe(false);
    expect(parseClassText(composeClassText(four)).levels.map((l) => l.level)).toEqual([1, 2, 3, 4]);
    expect(classLevelCostProblem([4])).toBe("Pick a cost for level 4, or remove it.");
    expect(classLevelCostProblem([2, 3])).toBe("Pick a cost for levels 2 and 3, or remove them.");
  });
});

describe("the Case editor's rows", () => {
  it("shows a new Case both sections with the solve reminder on", () => {
    expect(caseRowsOfText("")).toEqual(NEW_CASE_ROWS);
    expect(composeCaseText({ ...NEW_CASE_ROWS, text: "Draw a card." })).toBe(`Draw a card.\nTo solve — ${CASE_SOLVE_REMINDER}\nSolved — `);
  });

  it("reads every printed Case back as the rows that compose its own text", () => {
    for (const card of cards.filter((c) => c.layout === "case")) {
      const rows = caseRowsOfText(card.oracle);
      expect(composeCaseText(rows), card.printing).toBe(card.oracle);
    }
  });
});

describe("the save (decision 1)", () => {
  const values = (rules_text: string): StructuredRulesValues => ({
    rules_text,
    loyalty_abilities: [],
    saga_intro: "",
    saga_chapters: [],
    saga_creature_text: "",
  });
  const klass = cards.find((c) => c.layout === "class")!.oracle;

  it("keeps an untouched edit's text byte for byte, whatever its spelling", () => {
    const stored = `${CLASS_REMINDER}\n\nDraw a card.\n{2}{W} :  level 2\nGain 2 life.`;
    const out = submittedRulesOf("enchantment", values(stored), { opened: values(stored), classFrame: "levels" });
    expect(out).toEqual({ rulesText: stored.trim(), faceContent: null });
  });

  it("writes the canonical text for an edited text, a new card and a remix — and never a row", () => {
    const typed = `${CLASS_REMINDER}\n\nDraw a card.\n{2}{W} :  level 2\nGain 2 life.`;
    const canonical = `${CLASS_REMINDER}\nDraw a card.\n{2}{W}: Level 2\nGain 2 life.`;
    expect(submittedRulesOf("enchantment", values(typed), { opened: values(klass), classFrame: "levels" })).toEqual({ rulesText: canonical, faceContent: null });
    expect(submittedRulesOf("enchantment", values(typed), { classFrame: "levels" })).toEqual({ rulesText: canonical, faceContent: null });
    expect(submittedRulesOf("enchantment", values("Draw.\nTo solve -- X.\nSolved - Y."), { classFrame: "solve" })).toEqual({
      rulesText: "Draw.\nTo solve — X.\nSolved — Y.",
      faceContent: null,
    });
  });

  it("leaves every other frame's save as it was", () => {
    const typed = "Draw a card.\n\nGain 2 life.";
    expect(submittedRulesOf("enchantment", values(typed), {})).toEqual({ rulesText: typed, faceContent: null });
  });
});
