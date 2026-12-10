import { describe, expect, it } from "vitest";
import printingsFixture from "@/tests/unit/scryfall/fixtures/class-case-printings.json";
import {
  CASE_SHAPE_RULES,
  CLASS_CASE_JUDGE_RULE,
  CLASS_SHAPE_RULES,
  caseDesignProblems,
  caseDesignWarnings,
  caseTextProblems,
  classCaseFillNote,
  classCaseFillRefusal,
  classCaseFillShapeOf,
  classCaseFillText,
  classDesignProblems,
  classDesignWarnings,
  classTextProblems,
  generatedClassFrameFits,
  isClassStructureLine,
  splitSolveReminder,
  repairCaseText,
  repairClassText,
  sameClassCaseShape,
} from "@/lib/ai/class-case-design";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER, caseTextFits, classTextFits, parseCaseText, parseClassText } from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 4 — the Class and Case grammar in the AI engine, the pure
// half (owner answers 2026-12-09, all sixteen as recommended): print's
// shape told on those frames alone, the lint's errors and warnings, the
// machine fix that respells and orders but never invents, the per-field
// fill that keeps the card's structure byte for byte (Q6 (a)), and the
// remix's guard (Q14 (a)).
// ---------------------------------------------------------------------------

type Printing = { name: string; layout: string; oracle_text: string; mana_cost: string; colors?: string[] };
const PRINTINGS = Object.values((printingsFixture as unknown as { printings: Record<string, Printing> }).printings);
const byName = (layout: string) => [...new Map(PRINTINGS.filter((p) => p.layout === layout).map((p) => [p.name, p])).values()];

const CLERIC = "(Gain the next level as a sorcery to add its ability.)\nIf you would gain life, you gain that much life plus 1 instead.\n{3}{W}: Level 2\nWhenever you gain life, put a +1/+1 counter on target creature you control.\n{4}{W}: Level 3\nWhen this Class becomes level 3, return target creature card from your graveyard to the battlefield.";
const GATEWAY = "When this Case enters, choose target creature you don't control. Each creature you control deals 1 damage to that creature.\nTo solve — Three or more creatures attacked this turn. (If unsolved, solve at the beginning of your end step.)\nSolved — Creatures you control get +1/+0.";
const klass = (over: Record<string, unknown> = {}) => ({ title: "Cleric Class", cost: "{W}", card_type: "enchantment", supertype: null, subtypes: ["Class"], color_identity: ["white"] as never, rules_text: CLERIC, power: null, toughness: null, ...over });
const kase = (over: Record<string, unknown> = {}) => ({ title: "Case of the Gateway Express", cost: "{1}{W}", card_type: "enchantment", supertype: null, subtypes: ["Case"], color_identity: ["white"] as never, rules_text: GATEWAY, power: null, toughness: null, ...over });

describe("what the designer is told", () => {
  it("print's Class: the reminder word for word, three levels, two level lines, costs in the card's colours", () => {
    expect(CLASS_SHAPE_RULES).toContain(CLASS_REMINDER);
    expect(CLASS_SHAPE_RULES).toContain('"{1}{W}: Level 2"');
    expect(CLASS_SHAPE_RULES).toContain("EXACTLY three levels");
    expect(CLASS_SHAPE_RULES).toContain('subtypes ["Class"]');
  });
  it("print's Case: its own ability, To solve with the reminder, Solved — one colour or colourless", () => {
    expect(CASE_SHAPE_RULES).toContain(CASE_SOLVE_REMINDER);
    expect(CASE_SHAPE_RULES).toContain('"To solve — "');
    expect(CASE_SHAPE_RULES).toContain('"Solved — "');
    expect(CASE_SHAPE_RULES).toContain("ONE color, or colorless");
  });
  it("the judge keeps the shape", () => {
    expect(CLASS_CASE_JUDGE_RULE).toContain("leave the rest of that shape exactly as it is");
  });
});

describe("the lint", () => {
  it("every printed Class and Case text is clean (no error) — the grammar is print's", () => {
    const classes = byName("class");
    const cases = byName("case");
    expect(classes.length).toBe(35);
    expect(cases.length).toBe(15);
    for (const card of classes) expect(classTextProblems(card.oracle_text), card.name).toEqual([]);
    for (const card of cases) expect(caseTextProblems(card.oracle_text), card.name).toEqual([]);
  });

  it("a Class: no level line, the wrong count, a level line with no cost, a level with no ability, the wrong numbers", () => {
    expect(classTextProblems("Draw a card.")[0]).toMatch(/prints three levels/);
    expect(classTextProblems(`${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2\nScry 1.`)[0]).toMatch(/exactly three levels .* 1 level line\./);
    expect(classTextProblems(`${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2\nScry 1.\n{2}{W}: Level 3\nGain 1.\n{3}{W}: Level 4\nGain 2.`)[0]).toMatch(/3 level lines/);
    expect(classTextProblems(`${CLASS_REMINDER}\nDraw.\n: Level 2\nScry 1.\n{2}{W}: Level 3\nGain 1.`)).toEqual(['": Level 2" needs its cost before it: "{2}{W}: Level 2".']);
    expect(classTextProblems(`${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2\n{2}{W}: Level 3\nGain 1.`)).toEqual(["Level 2 has no ability: write it under its level line."]);
    expect(classTextProblems(`${CLASS_REMINDER}\n{1}{W}: Level 2\nScry.\n{2}{W}: Level 3\nGain 1.`)).toEqual(["Level 1 has no ability: write it before the first level line."]);
    expect(classTextProblems(`${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 3\nScry.\n{2}{W}: Level 2\nGain 1.`)).toHaveLength(2);
  });

  it("a Class's type line: an enchantment, never a creature, its subtype", () => {
    expect(classDesignProblems(klass())).toEqual([]);
    expect(classDesignProblems(klass({ supertype: "Creature" })).map((i) => i.message)).toEqual([expect.stringMatching(/never a creature/)]);
    expect(classDesignProblems(klass({ subtypes: ["Aura"] })).map((i) => i.message)).toEqual(['Its subtypes must include "Class".']);
    expect(classDesignProblems(klass({ card_type: "creature" }))[0]!.message).toMatch(/card_type "enchantment"/);
  });

  it("a Class's warnings: the reminder, a level cost off the card's colours, a level 3 no dearer than level 2", () => {
    expect(classDesignWarnings(klass())).toEqual([]);
    expect(classDesignWarnings(klass({ rules_text: CLERIC.split("\n").slice(1).join("\n") })).map((i) => i.message)).toEqual([expect.stringMatching(/opens with print's reminder/)]);
    expect(classDesignWarnings(klass({ rules_text: CLERIC.replace("{3}{W}: Level 2", "{3}{U}: Level 2") })).map((i) => i.message)).toEqual([expect.stringMatching(/Level 2's cost \{3\}\{U\} names U/)]);
    expect(classDesignWarnings(klass({ rules_text: CLERIC.replace("{4}{W}: Level 3", "{1}{W}: Level 3") })).map((i) => i.field)).toEqual(["balance"]);
  });

  it("a Case: both sections, each with words, one of each — and one colour or none", () => {
    expect(caseDesignProblems(kase())).toEqual([]);
    expect(caseTextProblems("Draw a card.")[0]).toMatch(/prints three parts/);
    expect(caseTextProblems("Draw.\nTo solve — X. (If unsolved, solve at the beginning of your end step.)")[0]).toMatch(/prints three parts/);
    expect(caseTextProblems(`Draw.\nTo solve — ${CASE_SOLVE_REMINDER}\nSolved — Scry 1.`)).toEqual(['"To solve —" has no condition: write what its controller must do.']);
    expect(caseTextProblems(`${GATEWAY}\nSolved — Again.`)).toEqual(['A Case has ONE "To solve —" line and ONE "Solved —" line.']);
    expect(caseDesignProblems(kase({ color_identity: ["white", "blue", "multicolor"] })).map((i) => i.field)).toEqual(["color_identity"]);
    expect(caseDesignProblems(kase({ color_identity: ["colorless"] }))).toEqual([]);
  });

  it("a Case's warnings: its own ability, the solve reminder, print's order", () => {
    expect(caseDesignWarnings(kase())).toEqual([]);
    const own = caseDesignWarnings(kase({ rules_text: GATEWAY.split("\n").slice(1).join("\n") }));
    expect(own.map((i) => i.message)).toEqual([expect.stringMatching(/opens with its own ability/)]);
    const reminder = caseDesignWarnings(kase({ rules_text: GATEWAY.replace(` ${CASE_SOLVE_REMINDER}`, "") }));
    expect(reminder.map((i) => i.message)).toEqual([expect.stringMatching(/ends with print's reminder/)]);
    const [own1, solve, solved] = GATEWAY.split("\n");
    expect(caseDesignWarnings(kase({ rules_text: [own1, solved, solve].join("\n") })).map((i) => i.message)).toEqual(['"To solve —" comes before "Solved —".']);
  });
});

describe("the machine fix — spelling and order, never invention", () => {
  it("a Class: near-miss level lines respelt and renumbered by place, the reminder put first", () => {
    const rough = "Draw a card.\nLevel 2 — {1}{w}\nScry 1.\n3WW level 5\nGain 2 life.";
    const fixed = repairClassText(rough);
    expect(fixed).toBe(`${CLASS_REMINDER}\nDraw a card.\n{1}{W}: Level 2\nScry 1.\n{3}{W}{W}: Level 3\nGain 2 life.`);
    expect(classTextProblems(fixed)).toEqual([]);
    expect(repairClassText(fixed)).toBe(fixed);
    // The reminder moved up from where it was, said once.
    expect(repairClassText(`Draw.\n(gain the next level as a sorcery to add its ability.)\n{1}: Level 2\nScry.\n{2}: Level 3\nGain.`)).toBe(`${CLASS_REMINDER}\nDraw.\n{1}: Level 2\nScry.\n{2}: Level 3\nGain.`);
  });

  it("…never a level line, a cost or a reminder made up: a text with no level line comes back as it was", () => {
    expect(repairClassText("Draw a card.\nLevel 2\nScry 1.")).toBe("Draw a card.\nLevel 2\nScry 1.");
    expect(repairClassText("Draw a card.")).toBe("Draw a card.");
    // A single level line keeps its count: nothing is added.
    expect(parseClassText(repairClassText("Draw.\n{1}{W}: Level 2\nScry.")).levels).toHaveLength(2);
  });

  it("a Case: its words respelt, print's order, the solve reminder at To solve's end", () => {
    const rough = "When this Case enters, scry 1.\nSolved: Draw a card.\nTO SOLVE - You control three artifacts.";
    const fixed = repairCaseText(rough);
    expect(fixed).toBe(`When this Case enters, scry 1.\nTo solve — You control three artifacts. ${CASE_SOLVE_REMINDER}\nSolved — Draw a card.`);
    expect(caseTextProblems(fixed)).toEqual([]);
    expect(repairCaseText(fixed)).toBe(fixed);
    expect(repairCaseText(GATEWAY)).toBe(GATEWAY);
  });

  it("…never a section made up: a text without both sections comes back as it was", () => {
    expect(repairCaseText("Draw.\nTo solve: X.")).toBe("Draw.\nTo solve: X.");
    expect(repairCaseText("Draw a card.")).toBe("Draw a card.");
  });
});

describe("the per-field fill of the rules text (owner Q6 (a))", () => {
  const DESIGNED_CLASS = `${CLASS_REMINDER}\nNew level one.\n{2}{W}: Level 2\nNew level two.\n{5}{W}: Level 3\nNew level three.`;
  const DESIGNED_CASE = `When this Case enters, draw a card.\nTo solve — You control four enchantments. ${CASE_SOLVE_REMINDER}\nSolved — Scry 2.`;

  it("reads the card's structure: none, print's (kept), or odd (refused before the AI is asked)", () => {
    expect(classCaseFillShapeOf("", "levels").kind).toBe("none");
    expect(classCaseFillShapeOf("Draw a card.", "levels").kind).toBe("none");
    expect(classCaseFillShapeOf(CLERIC, "levels").kind).toBe("kept");
    expect(classCaseFillShapeOf("Draw.\n{1}: Level 2\nScry.", "levels")).toEqual({ kind: "odd", problem: expect.stringMatching(/one level line/) });
    expect(classCaseFillShapeOf(`${CLERIC}\n{9}: Level 4\nWin.`, "levels")).toEqual({ kind: "odd", problem: expect.stringMatching(/3 level lines/) });
    expect(classCaseFillShapeOf("", "solve").kind).toBe("none");
    expect(classCaseFillShapeOf(GATEWAY, "solve").kind).toBe("kept");
    expect(classCaseFillShapeOf("Draw.\nSolved — Scry.", "solve")).toEqual({ kind: "odd", problem: expect.stringMatching(/no "To solve —"/) });
    expect(classCaseFillRefusal(CLERIC, "levels")).toBeNull();
    expect(classCaseFillRefusal("Draw.\n{1}: Level 2\nScry.", "levels", true)).toMatch(/^Fix this Class's levels first: .* Nothing was applied and nothing was charged\.$/);
    expect(classCaseFillRefusal("Draw.\nSolved — Scry.", "solve")).toMatch(/^Fix this Case's sections first: .* Nothing was charged\.$/);
  });

  it("a Class: the reminder and level lines kept byte for byte (their spelling, numbers, line ends) and each level's ability written", () => {
    const own = "(gain the next level as a sorcery to add its ability.)\r\nOld one.\r\n{3}{w}: level 2\r\nOld two.\r\n{4}{W}: Level 3\r\nOld three.";
    const out = classCaseFillText(own, "levels", DESIGNED_CLASS)!;
    expect(out).toBe("(gain the next level as a sorcery to add its ability.)\r\nNew level one.\r\n{3}{w}: level 2\r\nNew level two.\r\n{4}{W}: Level 3\r\nNew level three.");
  });

  it("…a level line with NO cost yet takes the designed one (a gap its maker left), every other character kept", () => {
    const own = `${CLASS_REMINDER}\n: Level 2\n{4}{W}: Level 3\nKeep me?`;
    expect(classCaseFillText(own, "levels", DESIGNED_CLASS)).toBe(`${CLASS_REMINDER}\nNew level one.\n{2}{W}: Level 2\nNew level two.\n{4}{W}: Level 3\nNew level three.`);
  });

  it("…a Class with no reminder keeps none", () => {
    const own = CLERIC.split("\n").slice(1).join("\n");
    expect(classCaseFillText(own, "levels", DESIGNED_CLASS)!.split("\n")[0]).toBe("New level one.");
  });

  it("a Case: its words, order and solve reminder (or none) kept; its parts written", () => {
    expect(classCaseFillText(GATEWAY, "solve", DESIGNED_CASE)).toBe(
      `When this Case enters, draw a card.\nTo solve — You control four enchantments. ${CASE_SOLVE_REMINDER}\nSolved — Scry 2.`,
    );
    const ownOrder = "Solved -- Old.\nTo solve -- Old condition.";
    expect(classCaseFillText(ownOrder, "solve", DESIGNED_CASE)).toBe("When this Case enters, draw a card.\nSolved -- Scry 2.\nTo solve -- You control four enchantments.");
  });

  it("an empty stored condition: the written one and the kept reminder with ONE space between (the #893 check)", () => {
    const own = `Old own.\nTo solve — ${CASE_SOLVE_REMINDER}\nSolved — Old payoff.`;
    expect(classCaseFillText(own, "solve", DESIGNED_CASE)).toBe(`When this Case enters, draw a card.\nTo solve — You control four enchantments. ${CASE_SOLVE_REMINDER}\nSolved — Scry 2.`);
  });

  it("section words with no space after them keep their words and gain one space before the text (never \"Solved —NEW\")", () => {
    const own = `Old own.\nTo solve —Old condition.\nSolved —`;
    expect(classCaseFillText(own, "solve", DESIGNED_CASE)).toBe("When this Case enters, draw a card.\nTo solve — You control four enchantments.\nSolved — Scry 2.");
  });

  it("a solve reminder with odd inner spacing is kept as stored — never taken for the condition and dropped", () => {
    const odd = "(If  unsolved,  solve at the beginning of your end step.)";
    const own = `Old own.\nTo solve — Old condition.  ${odd}\nSolved — Old payoff.`;
    expect(classCaseFillText(own, "solve", DESIGNED_CASE)).toBe(`When this Case enters, draw a card.\nTo solve — You control four enchantments.  ${odd}\nSolved — Scry 2.`);
    expect(splitSolveReminder(`X.  ${odd}`)).toEqual({ condition: "X.", reminder: `  ${odd}` });
    expect(splitSolveReminder(odd)).toEqual({ condition: "", reminder: odd });
    expect(splitSolveReminder("X. (Something else.)")).toEqual({ condition: "X. (Something else.)", reminder: "" });
  });

  it("a Case whose stored text has its own ability never loses it to an answer with none — refused (null)", () => {
    const noOwn = DESIGNED_CASE.split("\n").slice(1).join("\n");
    expect(classCaseFillText(GATEWAY, "solve", noOwn)).toBeNull();
    // (A Case that had none may stay so.)
    expect(classCaseFillText(GATEWAY.split("\n").slice(1).join("\n"), "solve", noOwn)).toBe(`To solve — You control four enchantments. ${CASE_SOLVE_REMINDER}\nSolved — Scry 2.`);
  });

  it("no structure yet: the designed text whole — repaired into print's spelling", () => {
    expect(classCaseFillText("", "levels", "Draw.\nLevel 2: {1}{W}\nScry.\nLevel 3: {2}{W}\nGain 1.")).toBe(`${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2\nScry.\n{2}{W}: Level 3\nGain 1.`);
    expect(classCaseFillText("", "solve", "Draw.\nSolved: Scry.\nTo solve: X.")).toBe(`Draw.\nTo solve — X. ${CASE_SOLVE_REMINDER}\nSolved — Scry.`);
  });

  it("a designed text out of print's shape is refused (null) — never poured onto the frame", () => {
    expect(classCaseFillText(CLERIC, "levels", "Flying")).toBeNull();
    expect(classCaseFillText("", "levels", "Draw.\n{1}{W}: Level 2\nScry.")).toBeNull();
    expect(classCaseFillText(GATEWAY, "solve", "Draw a card.")).toBeNull();
    expect(classCaseFillText("Draw.\n{1}: Level 2\nScry.", "levels", DESIGNED_CLASS)).toBeNull();
  });

  it("the note tells print's shape and the card's own structure", () => {
    expect(classCaseFillNote("", "levels")).toContain("write the WHOLE rules_text in that shape");
    expect(classCaseFillNote(CLERIC, "levels")).toContain('"{3}{W}: Level 2" and "{4}{W}: Level 3"');
    expect(classCaseFillNote(`${CLASS_REMINDER}\n: Level 2\n{4}{W}: Level 3`, "levels")).toContain("giving a cost only to a level line that has none");
    expect(classCaseFillNote(GATEWAY, "solve")).toContain('already has its "To solve —" and "Solved —" lines');
  });
});

describe("the AI's landing gate (the #893 check): print's grammar, stricter than the creator's", () => {
  it("a Class / Case frame takes a generated text only with no lint error; any other frame any text", () => {
    expect(generatedClassFrameFits("class", CLERIC)).toBe(true);
    expect(generatedClassFrameFits("classnyx", CLERIC)).toBe(true);
    // A fourth level (its line read as level 4's text by the frame), a level
    // line with no cost, a level with no ability: off the frame.
    expect(generatedClassFrameFits("class", `${CLERIC}\n{7}{W}: Level 4\nWin the game.`)).toBe(false);
    expect(generatedClassFrameFits("class", CLERIC.replace("{3}{W}: Level 2", ": Level 2"))).toBe(false);
    expect(generatedClassFrameFits("class", `${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2`)).toBe(false);
    // A Case with an empty To solve, or two Solved lines.
    expect(generatedClassFrameFits("case", GATEWAY)).toBe(true);
    expect(generatedClassFrameFits("case", `Draw.\nTo solve — ${CASE_SOLVE_REMINDER}\nSolved — Scry.`)).toBe(false);
    expect(generatedClassFrameFits("case", `${GATEWAY}\nSolved — Again.`)).toBe(false);
    expect(generatedClassFrameFits("m15", "Flying")).toBe(true);
  });
});

describe("a level cost may name the maker's OWN symbol (the #893 re-check)", () => {
  const EMBER = { EMBER: { manaValue: 1, baseColor: "R" as const } };
  const OWN = `${CLASS_REMINDER}\nDraw.\n{1}{*EMBER}: Level 2\nScry 1.\n{3}{*EMBER}: Level 3\nDraw two.`;
  it("the lint reads it with the owner's meanings; the landing gate reads the owner's token as valid; an unknown code with meanings is no mana", () => {
    expect(classTextProblems(OWN, EMBER)).toEqual([]);
    expect(classTextProblems(OWN)).toEqual([]);
    expect(generatedClassFrameFits("class", OWN)).toBe(true);
    expect(classTextProblems(OWN, { OTHER: { manaValue: 1, baseColor: null } })).toEqual([
      'The cost of "{1}{*EMBER}: Level 2" isn\'t valid mana — use curly-brace symbols such as {2}{W}.',
      'The cost of "{3}{*EMBER}: Level 3" isn\'t valid mana — use curly-brace symbols such as {2}{W}.',
    ]);
    // (Its colour and mana value count where the meanings are held: no warning.)
    expect(classDesignWarnings(klass({ cost: "{R}", color_identity: ["red"], rules_text: OWN }), EMBER)).toEqual([]);
  });
  it("the fill keeps such a text — never refused for the maker's own symbol", () => {
    expect(classCaseFillText("", "levels", OWN, EMBER)).toBe(OWN);
    expect(classCaseFillText(CLERIC, "levels", OWN, EMBER)).toContain("\n{3}{W}: Level 2\nScry 1.\n");
  });
});

describe("the remix's renamed text (owner Q14 (a))", () => {
  it("a Class's reminder and level lines hold no name", () => {
    expect(isClassStructureLine(CLASS_REMINDER)).toBe(true);
    expect(isClassStructureLine("{2}{W}: Level 2")).toBe(true);
    expect(isClassStructureLine("When this Class becomes level 3, draw.")).toBe(false);
  });

  it("the guard: the same structure byte for byte, in order — a source outside the grammar has none to keep", () => {
    expect(sameClassCaseShape(CLERIC, CLERIC.replace("target creature card", "a creature card"), "levels")).toBe(true);
    expect(sameClassCaseShape(CLERIC, CLERIC.replace("{3}{W}: Level 2", "{3}{W}: Level Two"), "levels")).toBe(false);
    expect(sameClassCaseShape("Draw.", "Draw.", "levels")).toBe(false);
    expect(sameClassCaseShape(GATEWAY, GATEWAY.replace("Each creature", "Every creature"), "solve")).toBe(true);
    expect(sameClassCaseShape(GATEWAY, GATEWAY.replace("Solved — ", "Solved: "), "solve")).toBe(false);
    expect(sameClassCaseShape(GATEWAY, GATEWAY.replace(` ${CASE_SOLVE_REMINDER}`, ""), "solve")).toBe(false);
  });

  it("(every printed text has a structure to keep)", () => {
    for (const card of byName("class")) expect(classTextFits(card.oracle_text) && sameClassCaseShape(card.oracle_text, card.oracle_text, "levels"), card.name).toBe(true);
    for (const card of byName("case")) expect(caseTextFits(card.oracle_text) && sameClassCaseShape(card.oracle_text, card.oracle_text, "solve"), card.name).toBe(true);
    expect(parseCaseText(GATEWAY).solved).toBe("Creatures you control get +1/+0.");
  });
});
