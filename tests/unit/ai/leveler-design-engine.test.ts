import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.5e, PR 2 — the design ENGINE with the model mocked (no generation
// is ever run): what the designer and the judge are told about a leveler,
// what happens to one that comes back out of shape, and what a per-field
// fill of a leveler's rules text hands back. `ai`'s generateObject is the one
// stub; the prompts, the lint, the judge loop, the autofix and
// designCardFill are the real ones.
// ---------------------------------------------------------------------------

type Call = { system: string; prompt: string; model: string; schema?: unknown };
const s = vi.hoisted(() => ({
  calls: [] as { system: string; prompt: string; model: string }[],
  /** One answer per call, in order: the design, then the judge. `null` = the
   *  call throws (the judge is best-effort). */
  answers: [] as (unknown[] | null)[],
}));

vi.mock("ai", () => ({
  generateObject: async (args: Call) => {
    s.calls.push(args);
    const cards = s.answers.shift();
    if (cards === null) throw new Error("model unavailable");
    return { object: { cards: cards ?? [] } };
  },
}));
vi.mock("@/lib/ai/provider", () => ({ designModel: () => "test/design", judgeModel: () => "test/judge" }));

import { designCards } from "@/lib/ai/card-design";
import { designCardFill } from "@/lib/ai/card-fill";
import { LEVELER_JUDGE_RULE, LEVELER_SHAPE_RULES, LevelerTextUnfitError, isLevelerDesignShape } from "@/lib/ai/leveler-design";
import { layoutFrameBrief } from "@/lib/ai/layout-design";

const LEVEL_UP = "Level up {1}{U} ({1}{U}: Put a level counter on this. Level up only as a sorcery.)";
const SHAPED = [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying", "LEVEL 4+", "3/4", "Flying", "Whenever this creature attacks, draw a card."].join("\n");

const leveler = (over: Record<string, unknown> = {}) => ({
  title: "Tidewatch Initiate",
  cost: "{1}{U}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Merfolk", "Wizard"],
  rarity: "uncommon",
  color_identity: ["blue"],
  rules_text: SHAPED,
  flavor_text: null,
  power: "1",
  toughness: "2",
  loyalty: null,
  defense: null,
  art_prompt: "A young merfolk wizard rising on a column of seawater above a tidal shrine.",
  ...over,
});

const design = (rules: string, answers: (unknown[] | null)[] = []) => {
  s.answers = [[leveler({ rules_text: rules })], ...answers];
  return designCards({ slots: [{ cardType: "creature", layout: "leveler", note: layoutFrameBrief("leveler") }] });
};
const judgeCalls = () => s.calls.filter((call) => call.model === "test/judge");

beforeEach(() => {
  s.calls = [];
  s.answers = [];
});

describe("the designer and the judge are told print's grammar — for a leveler only", () => {
  it("the leveler slot's note carries the shape; the judge keeps the levels", async () => {
    await design("Flying", [[leveler()]]);
    expect(s.calls[0]!.prompt).toContain(LEVELER_SHAPE_RULES);
    expect(judgeCalls()).toHaveLength(1);
    expect(judgeCalls()[0]!.system).toContain(LEVELER_JUDGE_RULE);
  });

  it("every other design's prompts are what they were: no leveler words in the system prompt, the layout judge's own rule", async () => {
    s.answers = [[leveler({ rules_text: "Flying", title: "Plain Creature" })]];
    await designCards({ slots: [{ cardType: "creature" }] });
    expect(s.calls[0]!.system).not.toMatch(/LEVEL|leveler/);
    expect(s.calls[0]!.prompt).not.toContain(LEVELER_SHAPE_RULES);
    expect(judgeCalls()).toHaveLength(0);
  });
});

describe("a designed leveler comes out in the printed shape", () => {
  it("a well-formed leveler passes untouched — no judge call", async () => {
    const { cards } = await design(SHAPED);
    expect(cards[0]!.rules_text).toBe(SHAPED);
    expect(judgeCalls()).toHaveLength(0);
  });

  it("one out of shape: the lint names it, the judge is asked, and its fix is what comes back", async () => {
    const { cards } = await design([LEVEL_UP, "LEVEL 1-3", "Flying"].join("\n"), [[leveler()]]);
    expect(judgeCalls()[0]!.prompt).toMatch(/exactly two LEVEL lines/);
    expect(cards[0]!.rules_text).toBe(SHAPED);
  });

  it("the judge leaves a near-miss: the machine respells it", async () => {
    const loose = SHAPED.replace("LEVEL 1-3", "Level 1–3:").replace("LEVEL 4+", "Level 5 or more");
    const { cards } = await design(loose, [null]);
    expect(cards[0]!.rules_text).toBe(SHAPED);
  });

  it("the judge fails too: nothing invents a level — the text stays out of shape (and never lands on the frame)", async () => {
    const one = [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying"].join("\n");
    const { cards } = await design(one, [null]);
    expect(cards[0]!.rules_text).toBe(one);
    expect(isLevelerDesignShape(cards[0]!.rules_text)).toBe(false);
  });
});

describe("the per-field fill of a leveler's rules text", () => {
  const fillRules = (current: string, answer: string, want: string[] = ["rules_text"]) => {
    s.answers = [[leveler({ rules_text: answer })], [leveler({ rules_text: answer })]];
    return designCardFill({
      want: want as never,
      locked: { title: "Tidewatch Initiate", card_type: "creature", cost: "{1}{U}", color_identity: ["blue"], power: "1", toughness: "2", leveler_text: current },
      steer: {},
    });
  };

  it("keeps the card's levels — their lines and P/Ts — and writes the Level up line and each level's abilities", async () => {
    const current = [LEVEL_UP, "LEVEL 2-4", "3/3", "", "LEVEL 5+", "6/6", "Trample"].join("\n");
    const { fields } = await fillRules(current, SHAPED);
    expect(fields.rules_text).toBe([LEVEL_UP, "LEVEL 2-4", "3/3", "Flying", "LEVEL 5+", "6/6", "Flying", "Whenever this creature attacks, draw a card."].join("\n"));
    expect(s.calls[0]!.prompt).toContain('"LEVEL 2-4" with 3/3 and "LEVEL 5+" with 6/6');
  });

  it("writes a whole leveler text where the card has no levels yet", async () => {
    const { fields } = await fillRules("", SHAPED);
    expect(fields.rules_text).toBe(SHAPED);
    expect(s.calls[0]!.prompt).toContain("write the WHOLE rules_text in that shape");
  });

  it("refuses a text out of the leveler's shape — thrown at plan time, nothing charged", async () => {
    await expect(fillRules("", "Flying, vigilance")).rejects.toBeInstanceOf(LevelerTextUnfitError);
    await expect(fillRules("", "Flying, vigilance", ["rules_text", "flavor_text"])).rejects.toThrow(/nothing was applied/);
  });

  it.each([
    ["a third LEVEL line", [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying", "LEVEL 4-6", "3/4", "Flying", "LEVEL 7+", "5/5", "Trample"].join("\n"), /it has 3 LEVEL lines/],
    ["one LEVEL line", [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying"].join("\n"), /it has one LEVEL line/],
    ["a LEVEL line with no P/T line", [LEVEL_UP, "LEVEL 1-3", "Flying", "LEVEL 4+", "3/4"].join("\n"), /"LEVEL 1-3" has no power\/toughness line/],
  ])("a card with %s is refused BEFORE the AI is asked — no line of its levels rewritten or dropped (#861 round 2)", async (_name, current, problem) => {
    const refused = fillRules(current, SHAPED);
    await expect(refused).rejects.toBeInstanceOf(LevelerTextUnfitError);
    await expect(fillRules(current, SHAPED)).rejects.toThrow(problem);
    await expect(fillRules(current, SHAPED)).rejects.toThrow(/^Fix this card's levels first: /);
    expect(s.calls).toEqual([]);
  });

  it("a fill of another card, or one that doesn't write the rules text, is what it always was", async () => {
    s.answers = [[leveler({ rules_text: "Flying" })]];
    const plain = await designCardFill({ want: ["rules_text"], locked: { card_type: "creature" }, steer: {} });
    expect(plain.fields.rules_text).toBe("Flying");
    expect(s.calls[0]!.prompt).not.toContain(LEVELER_SHAPE_RULES);
    s.calls = [];
    s.answers = [[leveler()]];
    const title = await designCardFill({ want: ["title"], locked: { card_type: "creature", rules_text: SHAPED, leveler_text: SHAPED }, steer: {} });
    expect(title.fields.rules_text).toBeUndefined();
    expect(s.calls[0]!.prompt).not.toContain(LEVELER_SHAPE_RULES);
  });
});
