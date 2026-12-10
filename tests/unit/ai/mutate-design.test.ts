import { describe, expect, it } from "vitest";
import {
  MUTATE_BOX_BUDGET,
  MUTATE_JUDGE_RULE,
  MUTATE_SHAPE_RULES,
  generatedMutateFrameFits,
  isMutateStructureLine,
  lintMutateDesign,
  mutateDesignProblems,
  mutateDesignWarnings,
  mutateDressFor,
  mutateMoveReason,
  mutateTextProblems,
  repairMutateText,
  sameMutateShape,
} from "@/lib/ai/mutate-design";
import { MUTATE_REMINDER, splitMutateText } from "@/lib/cards/mutate";
import type { SymbolMeanings } from "@/lib/symbols/symbol-token";
import type { ScryfallCard } from "@/lib/scryfall/client";
import printingsFixture from "@/tests/unit/scryfall/fixtures/mutate-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate, the frame's AI PR (owner answers 2026-12-09: Q8 (a),
// Q9 (a), Q14 (a)) — the pure half: the brief, the lint (the frame's needs
// as errors, print's habits as warnings), the machine fix, the landing gate,
// the follow and the remix's guard. No model call.
// ---------------------------------------------------------------------------

const LINE = `Mutate {1}{G}{G} ${MUTATE_REMINDER}`;
const GEMRAZER = `${LINE}\nReach, trample\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.`;
const card = (over: Partial<Parameters<typeof mutateDesignProblems>[0]> = {}) => ({
  title: "Gemrazer",
  cost: "{3}{G}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Beast"],
  rules_text: GEMRAZER,
  ...over,
});
const PRINTINGS = (printingsFixture as unknown as { printings: Record<string, ScryfallCard> }).printings;

describe("what the designer and the judge are told", () => {
  it("the shape: a creature, never a Human, the Mutate line first word for word, the box's budget", () => {
    expect(MUTATE_SHAPE_RULES).toContain('card_type "creature"');
    expect(MUTATE_SHAPE_RULES).toContain('"Human"');
    expect(MUTATE_SHAPE_RULES).toContain(LINE);
    expect(MUTATE_SHAPE_RULES).toContain(`under about ${MUTATE_BOX_BUDGET} characters`);
    expect(MUTATE_JUDGE_RULE).toMatch(/Mutate line first/);
  });

  it("the box's budget holds print's longest box (213 characters)", () => {
    const longest = Math.max(...Object.values(PRINTINGS).map((p) => splitMutateText(p.oracle_text ?? "").box.trim().length));
    expect(longest).toBe(213);
    expect(Math.abs(MUTATE_BOX_BUDGET - longest)).toBeLessThanOrEqual(5);
  });
});

describe("the lint", () => {
  it("print's shape has no error — every one of the 146 printings' Oracle text", () => {
    expect(mutateDesignProblems(card())).toEqual([]);
    for (const [key, printing] of Object.entries(PRINTINGS)) {
      expect(mutateTextProblems(printing.oracle_text), key).toEqual([]);
    }
  });

  it("ERRORS (the frame's needs): no Mutate line, not the first line, a cost that isn't mana or names none, two lines, not a creature, a Human", () => {
    expect(mutateTextProblems("Flying")[0]).toMatch(/^A mutate card's rules text opens with its Mutate line/);
    expect(mutateTextProblems(`Flying\n${LINE}`)[0]).toMatch(/^The Mutate line is the FIRST line/);
    expect(mutateTextProblems(`Mutate {T} ${MUTATE_REMINDER}\nFlying`)[0]).toMatch(/isn't valid mana/);
    expect(mutateTextProblems(`Mutate {0} ${MUTATE_REMINDER}\nFlying`)[0]).toMatch(/names no mana/);
    expect(mutateTextProblems(`${LINE}\n${LINE}`)).toEqual(["A mutate card has ONE Mutate line, the first."]);
    expect(mutateDesignProblems(card({ card_type: "artifact" })).map((i) => i.message)).toEqual(['A mutate card is card_type "creature" — never artifact.']);
    expect(mutateDesignProblems(card({ subtypes: ["Human", "Wizard"] }))[0]!.message).toMatch(/never a Human/);
    // A colourless one is an Artifact Creature (the frame's `c` is the
    // artifact frame — owner 2026-12-09); a design that says no colours is
    // not judged on them.
    expect(mutateDesignProblems(card({ color_identity: ["colorless"] }))[0]!.message).toMatch(/^A colorless mutate creature is an Artifact Creature/);
    expect(mutateDesignProblems(card({ color_identity: ["colorless"], supertype: "Artifact" }))).toEqual([]);
    expect(mutateDesignProblems(card({ color_identity: ["green"] }))).toEqual([]);
    expect(mutateDesignProblems(card())).toEqual([]);
  });

  it("WARNINGS only (owner Q9 (a)): the reminder, the cost's colours and mana value, no \"mutates\" trigger, the box's budget — nothing refused", () => {
    expect(mutateDesignWarnings(card())).toEqual([]);
    const messages = (over: Parameters<typeof card>[0]) => mutateDesignWarnings(card(over)).map((issue) => issue.message);
    expect(messages({ rules_text: "Mutate {1}{G}{G}\nReach\nWhenever this creature mutates, draw a card." })[0]).toMatch(/print's reminder/);
    expect(messages({ rules_text: GEMRAZER.replace("{1}{G}{G}", "{1}{U}{U}") })[0]).toMatch(/names U — print's mutate costs are in the card's own colors \(G\)/);
    expect(messages({ rules_text: GEMRAZER.replace("{1}{G}{G}", "{7}{G}") })[0]).toMatch(/mana value 8\) is more than 2 from the card's own \(4\)/);
    expect(messages({ rules_text: `${LINE}\nReach` })[0]).toMatch(/"Whenever this creature mutates, …"/);
    expect(messages({ rules_text: `${LINE}\nWhenever this creature mutates, ${"draw a card and ".repeat(20)}scry 1.` })[0]).toMatch(/the box holds about 210/);
    // …and none of them is an error.
    expect(lintMutateDesign(card({ rules_text: `${LINE}\nReach` })).errors).toEqual([]);
  });

  it("reads the OWNER's symbols in every cost it parses (the #893 lesson)", () => {
    const meanings: SymbolMeanings = { EMBER: { manaValue: 1, baseColor: "R" } };
    const ember = card({ cost: "{3}{*EMBER}", rules_text: `Mutate {1}{*EMBER} ${MUTATE_REMINDER}\nWhenever this creature mutates, draw a card.` });
    expect(mutateDesignProblems(ember, meanings)).toEqual([]);
    expect(mutateDesignWarnings(ember, meanings)).toEqual([]);
    // Not the owner's symbol: the cost isn't mana.
    expect(mutateTextProblems(`Mutate {1}{*NOPE} ${MUTATE_REMINDER}`, meanings)[0]).toMatch(/isn't valid mana/);
    // Without the meanings (the landing gate) a {*CODE} reads as valid —
    // whether it is the owner's is the general lint's and the save's question.
    expect(mutateTextProblems(`Mutate {*EMBER} ${MUTATE_REMINDER}`)).toEqual([]);
  });
});

describe("the machine fix: spelling and place, never a cost made up", () => {
  it("respells a near line and puts print's reminder on it", () => {
    for (const near of ["mutate {1}{g}{g}", "Mutate: {1}{G}{G}.", "Mutate 1GG", "MUTATE — 1GG (Put it on a creature.)", `Mutate {1}{G}{G} (paraphrased reminder)`]) {
      expect(repairMutateText(`${near}\nReach`), near).toBe(`${LINE}\nReach`);
    }
  });

  it("moves a Mutate line found later to the top, every other line as it was", () => {
    expect(repairMutateText(`Reach\n\nMutate 1GG\nTrample`)).toBe(`${LINE}\nReach\n\nTrample`);
    expect(repairMutateText(`\nMutate {1}{G}{G}`)).toBe(`${LINE}`);
  });

  it("invents nothing: no Mutate line (or one with no cost) stays as it is; idempotent; print's text kept byte for byte", () => {
    for (const text of ["Flying", "Mutate", "Mutated creatures get +1/+1.", "Mutate bug", "Whenever this creature mutates, draw a card."]) {
      expect(repairMutateText(text), text).toBe(text);
    }
    expect(repairMutateText(GEMRAZER)).toBe(GEMRAZER);
    const crlf = GEMRAZER.replace(/\n/g, "\r\n");
    expect(repairMutateText(crlf)).toBe(crlf);
    // A text it REWRITES comes back with "\n" line ends (its comment says so).
    expect(repairMutateText("Reach\r\nMutate 1GG")).toBe(`${LINE}\nReach`);
    // A bare cost in lower case is no cost, by design.
    expect(repairMutateText("mutate 1gg\nReach")).toBe("mutate 1gg\nReach");
    const once = repairMutateText("Reach\nmutate 2u");
    expect(repairMutateText(once)).toBe(once);
  });
});

describe("the landing gate and the follow (owner Q8 (a))", () => {
  it("the mutate frame takes a text in the grammar on a card that is no Human; every other frame any text", () => {
    expect(generatedMutateFrameFits("m15mutate", GEMRAZER, ["Beast"])).toBe(true);
    expect(generatedMutateFrameFits("m15mutate", "Flying", ["Beast"])).toBe(false);
    expect(generatedMutateFrameFits("m15mutate", `Reach\n${LINE}`, ["Beast"])).toBe(false);
    expect(generatedMutateFrameFits("m15mutate", GEMRAZER, ["Human", "Wizard"])).toBe(false);
    expect(generatedMutateFrameFits("m15", "Flying", ["Human"])).toBe(true);
  });

  it("a random draw follows from M15 onto the dress; a frame named never follows ONTO it, and the dress named means M15 when the card can't wear it", () => {
    const all = () => true;
    const face = { rulesText: GEMRAZER, subtypes: ["Beast"] };
    expect(mutateDressFor("creature", "m15", face, all, { follow: true })).toBe("m15mutate");
    expect(mutateDressFor("creature", "m15", face, all, { follow: false })).toBe("m15");
    expect(mutateDressFor("creature", "m15", face, () => false, { follow: true })).toBe("m15");
    expect(mutateDressFor("creature", "m15mutate", face, all, { follow: false })).toBe("m15mutate");
    expect(mutateDressFor("creature", "m15mutate", { rulesText: "Flying" }, all, { follow: false })).toBe("m15");
    expect(mutateDressFor("creature", "m15mutate", face, () => false, { follow: false })).toBe("m15");
    // Other frames and kinds as they are.
    expect(mutateDressFor("creature", "extendedart", face, all, { follow: true })).toBe("extendedart");
    expect(mutateDressFor("artifact", "m15", face, all, { follow: true })).toBe("m15");
  });

  it("the notice names the real reason, in the gates' order", () => {
    const where = "so it's on Standard.";
    const reason = (over: Partial<Parameters<typeof mutateMoveReason>[0]>) => mutateMoveReason({ cardType: "creature", subtypes: ["Beast"], rulesText: GEMRAZER, where, ...over });
    expect(reason({ cardType: "artifact" })).toBe("A mutate card is a creature, so it's on Standard.");
    expect(reason({ subtypes: ["Human"] })).toBe("A mutate creature is never a Human, so it's on Standard.");
    expect(reason({ colorKey: "c" })).toBe("A colorless mutate creature is an Artifact Creature, so it's on Standard.");
    expect(reason({ colorKey: "c", supertype: "Artifact" })).toBeNull();
    expect(reason({ rulesText: "Flying" })).toBe("Its text doesn't open with a Mutate line, so it's on Standard.");
    expect(reason({ rulesText: `Reach\n${LINE}` })).toBe("Its Mutate line isn't its first line, so it's on Standard.");
    expect(reason({ rulesText: `Mutate {T} ${MUTATE_REMINDER}` })).toBe("Its mutate cost isn't mana, so it's on Standard.");
    expect(reason({ rulesText: `${LINE}\n${LINE}` })).toBe("It has more than one Mutate line, so it's on Standard.");
    expect(reason({ unpublishedColour: "green" })).toBe("The Mutate frame isn't published in green yet, so it's on Standard.");
    expect(reason({})).toBeNull();
  });
});

describe("the remix's renamed text (owner Q14 (a))", () => {
  it("a Mutate line holds no name; the guard wants the source's line first, byte for byte, and no line made or unmade", () => {
    expect(isMutateStructureLine(LINE)).toBe(true);
    expect(isMutateStructureLine("Whenever Gemrazer mutates, draw a card.")).toBe(false);
    expect(sameMutateShape(GEMRAZER, GEMRAZER.replace("Reach", "Reach, vigilance"))).toBe(true);
    expect(sameMutateShape(GEMRAZER, GEMRAZER.replace("{1}{G}{G}", "{2}{G}"))).toBe(false);
    expect(sameMutateShape(GEMRAZER, `${GEMRAZER}\nMutate {9} ${MUTATE_REMINDER}`)).toBe(false);
    expect(sameMutateShape(GEMRAZER, `Bad\n${GEMRAZER}`)).toBe(false);
    // A source with no Mutate line first has no band to keep.
    expect(sameMutateShape("Flying", "Flying")).toBe(false);
  });
});
