import { describe, expect, it } from "vitest";
import fixture from "@/tests/unit/cards/fixtures/class-case-oracle.json";
import {
  CASE_SOLVE_REMINDER,
  CLASS_REMINDER,
  caseDocOf,
  caseDocText,
  caseSectionsMissing,
  classDocOf,
  classDocText,
  parseCaseText,
  parseClassText,
} from "@/lib/cards/class-case";
import { caseSections } from "@/lib/cards/class-layout";
import { classFrameFits, classFrameOption, classFrameSections } from "@/lib/cards/class-frame";
import {
  NEW_CLASS_DOC,
  canAddClassLevel,
  caseEditorDoc,
  caseEditorView,
  caseSectionProblem,
  classEditorDoc,
  classLevelCostProblem,
  firstLevelText,
  withAddedLevel,
  withCaseBox,
  withCaseReminder,
  withClassReminder,
  withFirstLevelText,
  withLevelCostAt,
  withLevelText,
  withoutLevel,
} from "@/lib/creator/class-rows";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import {
  classCaseFrameFits,
  framesForKind,
  subtypeFrameFits,
  subtypeFrameFor,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { submittedRulesOf, type StructuredRulesValues } from "@/lib/creator/structured-rules";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Class and Case frames in the creator (owner decisions
// 2026-12-04):
//   1. the rules text is the data — the editors are VIEWS of it; an edit
//      saves the text as the editor holds it — only the parts its maker
//      changed rewritten (the #858 check), a new card or a remix the
//      canonical text;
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

  it("refuses a card whose words say Creature — the frames print no P/T (the #858 check)", () => {
    const face = (supertype: string | null) => ({ cardType: "enchantment", supertype, subtypes: ["Class"], title: "X", rulesText: "Draw.\n{1}: Level 2" });
    expect(frameKindGateError("class", face(null))).toBeNull();
    expect(frameKindGateError("class", face("Legendary"))).toBeNull();
    expect(frameKindGateError("class", face("Creature"))).toBe(
      "The Class frame prints no power / toughness — it is for enchantments that are not creatures — pick another frame.",
    );
    expect(frameKindGateError("case", { ...face("Legendary Creature"), subtypes: ["Case"] })).toMatch(/^The Case frame prints no power/);
    // Every other frame as it was: an Enchantment Creature on M15 or Nyx.
    expect(frameKindGateError("m15", face("Creature"))).toBeNull();
    expect(classCaseFrameFits("m15nyx", { cardType: "enchantment", supertype: "Creature" })).toBe(true);
  });

  it("offers both frames under the Enchantment kind's Variations", () => {
    const verified = new Set(["class/w", "case/w", "m15/w", "m15nyx/w"]);
    const templates = framesForKind("enchantment", verified).map((f) => f.template);
    expect(templates).toEqual(expect.arrayContaining(["class", "case"]));
    expect(framesForKind("creature", verified).map((f) => f.template)).not.toContain("class");
  });
});

describe("the Class editor's parts (decisions 1, 3, 4; the #858 check)", () => {
  it("shows a new Class print's shape — the reminder and three levels — and writes nothing until typed", () => {
    expect(classEditorDoc("")).toEqual(NEW_CLASS_DOC);
    expect(NEW_CLASS_DOC.reminder?.text).toBe(CLASS_REMINDER);
    expect(NEW_CLASS_DOC.levels.map((l) => l.level)).toEqual([2, 3]);
    // Typing in level 1 writes the whole shape, its levels numbered by place.
    const typed = classDocText(withFirstLevelText(NEW_CLASS_DOC, "Draw a card."));
    expect(typed).toBe(`${CLASS_REMINDER}\nDraw a card.\n: Level 2\n: Level 3`);
    expect(firstLevelText(classEditorDoc(typed))).toBe("Draw a card.");
    expect(classDocText(classEditorDoc(typed))).toBe(typed);
  });

  it("reads every printed Class — and any text — back byte for byte", () => {
    for (const card of cards.filter((c) => c.layout === "class")) {
      const doc = classDocOf(card.oracle);
      expect(doc.reminder?.text, card.printing).toBe(CLASS_REMINDER);
      expect(doc.levels, card.printing).toHaveLength(2);
      expect(classDocText(doc), card.printing).toBe(card.oracle);
    }
    for (const text of ["\nDraw.\n\n{W} :  level 0\n  Gain 2 life.\n", "(gain the next level as a sorcery to add its ability.)\n{1}: Level 7", "Draw.\n{1}: Level 2\n{2}: Level 3\n{3}: Level 4\n{4}: Level 5\nX"]) {
      expect(classDocText(classDocOf(text))).toBe(text);
    }
  });

  it("rewrites only the part its maker changed — the number a level line holds kept", () => {
    const stored = `${CLASS_REMINDER}\nDraw a card.\n{W}: level 0\nThat's it.\n{2}{W} :  Level 3\nGain 2 life.`;
    const doc = classDocOf(stored);
    expect(doc.levels.map((l) => l.level)).toEqual([0, 3]);
    // Another level's text: "{W}: level 0" and its "That's" stay as stored.
    expect(classDocText(withLevelText(doc, 1, "Gain 3 life."))).toBe(stored.replace("Gain 2 life.", "Gain 3 life."));
    // A cost: that line's cost alone.
    expect(classDocText(withLevelCostAt(doc, 0, "{1}{W}"))).toBe(stored.replace("{W}: level 0", "{1}{W}: level 0"));
    // Level 1's text, the reminder.
    expect(classDocText(withFirstLevelText(doc, "Scry 1."))).toBe(stored.replace("Draw a card.", "Scry 1."));
    expect(classDocText(withClassReminder(doc, false))).toBe(stored.replace(`${CLASS_REMINDER}\n`, ""));
    // A stored variant of the reminder is kept while on.
    const variant = classDocOf("(gain the next level as a sorcery  to add its ability.)\nX\n{1}: Level 2");
    expect(withClassReminder(variant, true).reminder?.text).toBe("(gain the next level as a sorcery  to add its ability.)");
  });

  it("keeps every untouched line's own line end — a CRLF text stays CRLF (the #858 check, round 3)", () => {
    const stored = `${CLASS_REMINDER}\r\nDraw a card.\r\n{W}: Level 2\r\nGain 2 life.\r\n{2}{W}: Level 3\r\nScry 1.`;
    const doc = classDocOf(stored);
    expect(classDocText(doc)).toBe(stored);
    expect(classDocText(withLevelText(doc, 1, "Scry 2."))).toBe(stored.replace("Scry 1.", "Scry 2."));
    expect(classDocText(withLevelCostAt(doc, 0, "{1}{W}"))).toBe(stored.replace("{W}: Level 2", "{1}{W}: Level 2"));
    // A part that gains a line: its new line ends as the text does.
    expect(classDocText(withFirstLevelText(doc, "Draw a card.\nScry 1."))).toBe(stored.replace("Draw a card.\r\n", "Draw a card.\r\nScry 1.\r\n"));
    expect(classDocText(withAddedLevel(doc))).toBe(`${stored}\r\n: Level 4`);
    const kase = `Draw.\r\nTo solve -- X.\r\nSolved - Y.`;
    const caseDoc = caseDocOf(kase);
    expect(caseDocText(caseDoc)).toBe(kase);
    expect(caseDocText(withCaseBox(caseDoc, "solved", "Z.", false))).toBe(kase.replace("Y.", "Z."));
    expect(caseDocText(withCaseBox(caseDoc, "text", "Scry 1.", false))).toBe(kase.replace("Draw.", "Scry 1."));
  });

  it("numbers by place only when a level is added or removed", () => {
    const doc = classDocOf(`Draw.\n{W}: level 0\nA.\n{2}{W}: Level 3\nB.`);
    expect(classDocText(withAddedLevel(doc))).toBe(`Draw.\n{W}: level 2\nA.\n{2}{W}: Level 3\nB.\n: Level 4`);
    expect(classDocText(withoutLevel(doc, 0))).toBe(`Draw.\n{2}{W}: Level 2\nB.`);
    expect(canAddClassLevel(doc)).toBe(true);
    expect(canAddClassLevel(withAddedLevel(doc))).toBe(false);
    expect(classLevelCostProblem([4])).toBe("Pick a cost for level 4, or remove it.");
    expect(classLevelCostProblem([2, 3])).toBe("Pick a cost for levels 2 and 3, or remove them.");
  });

  it("draws the reminder line as stored (print = stored)", () => {
    expect(parseClassText("(gain the next level as a sorcery to add its ability.)\nX").reminderLine).toBe(
      "(gain the next level as a sorcery to add its ability.)",
    );
  });
});

describe("the Case editor's parts (the #858 check)", () => {
  it("shows a new Case its sections with the solve reminder on, and writes only what is typed", () => {
    const doc = caseEditorDoc("");
    expect(caseEditorView(doc)).toEqual({ text: "", toSolve: "", solveReminder: true, solved: "" });
    // Typing the Case's own text adds no section.
    expect(caseDocText(withCaseBox(doc, "text", "Draw a card.", true))).toBe("Draw a card.");
    // Typing To solve writes it, with the reminder.
    const solving = withCaseBox(withCaseBox(doc, "text", "Draw a card.", true), "toSolve", "You attacked.", true);
    expect(caseDocText(solving)).toBe(`Draw a card.\nTo solve — You attacked. ${CASE_SOLVE_REMINDER}`);
    expect(caseDocText(withCaseBox(solving, "solved", "Gain 2 life.", true))).toBe(`Draw a card.\nTo solve — You attacked. ${CASE_SOLVE_REMINDER}\nSolved — Gain 2 life.`);
    // The reminder taken off before To solve is typed: written without it.
    expect(caseDocText(withCaseBox(withCaseReminder(doc, false), "toSolve", "X.", false))).toBe("To solve — X.");
  });

  it("reads every printed Case back byte for byte, and changes one section alone", () => {
    for (const card of cards.filter((c) => c.layout === "case")) {
      const doc = caseDocOf(card.oracle);
      expect(caseDocText(doc), card.printing).toBe(card.oracle);
      const view = caseEditorView(doc);
      expect(caseDocText(withCaseBox(doc, "solved", view.solved, view.solveReminder)), card.printing).toBe(card.oracle);
    }
    const stored = "Draw.\nTo solve -- you can't lose.\nSolved - Gain 2 life.";
    const doc = caseDocOf(stored);
    expect(caseDocText(withCaseBox(doc, "text", "Scry 1.", false))).toBe("Scry 1.\nTo solve -- you can't lose.\nSolved - Gain 2 life.");
  });

  it("never gains a second line when Solved comes before To solve", () => {
    const stored = "Draw.\nSolved — Gain 2 life.\nTo solve — X.";
    const doc = caseDocOf(stored);
    expect(doc.order).toEqual(["solved", "toSolve"]);
    expect(caseDocText(doc)).toBe(stored);
    const view = caseEditorView(doc);
    expect(view.toSolve).toBe("X.");
    const edited = caseDocText(withCaseBox(doc, "toSolve", "Y.", view.solveReminder));
    expect(edited).toBe("Draw.\nSolved — Gain 2 life.\nTo solve — Y.");
    expect(edited.match(/To solve/g)).toHaveLength(1);
    // …and the frame draws it in its order, each line once.
    expect(caseSections(stored)).toEqual(["Draw.", "Solved — Gain 2 life.", "To solve — X."]);
    expect(parseCaseText(stored)).toEqual({ text: "Draw.", toSolve: "X.", solved: "Gain 2 life." });
  });

  it("asks for an empty To solve or Solved", () => {
    expect(caseSectionsMissing("Draw.")).toEqual(["toSolve", "solved"]);
    expect(caseSectionsMissing(`Draw.\nTo solve — ${CASE_SOLVE_REMINDER}\nSolved — X.`)).toEqual(["toSolve"]);
    expect(caseSectionsMissing("To solve — Y.\nSolved — ")).toEqual(["solved"]);
    expect(caseSectionsMissing(cards.find((c) => c.layout === "case")!.oracle)).toEqual([]);
    expect(caseSectionProblem(["toSolve", "solved"])).toBe("Write what solves the Case (To solve) and what it does once solved (Solved).");
    expect(caseSectionProblem(["solved"])).toBe("Write what the Case does once solved (Solved).");
  });
});

describe("the save (decision 1; the #858 check)", () => {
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

  it("keeps an edited text as the editor holds it — the lines its maker didn't touch as stored", () => {
    const edited = `${CLASS_REMINDER}\n\nDraw two cards.\n{2}{W} :  level 0\nGain 2 life.`;
    expect(submittedRulesOf("enchantment", values(edited), { opened: values(klass), classFrame: "levels" })).toEqual({ rulesText: edited, faceContent: null });
  });

  it("writes the canonical text for a new card and a remix — and never a row", () => {
    const typed = `${CLASS_REMINDER}\n\nDraw a card.\n{2}{W} :  level 2\nGain 2 life.`;
    const canonical = `${CLASS_REMINDER}\nDraw a card.\n{2}{W}: Level 2\nGain 2 life.`;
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
