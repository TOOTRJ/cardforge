import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.7 / 4.27, the Prototype and Omen frames' AI PR — the design ENGINE
// with the model mocked (no generation is ever run): what the designer and
// the judge are told about a prototype and an Omen card, what happens to one
// that comes back out of shape, and what a per-field fill of a prototype's
// rules text hands back. `ai`'s generateObject is the one stub; the prompts,
// the lint, the judge loop, the autofix and designCardFill are the real ones.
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
import { PROTOTYPE_JUDGE_RULE, PROTOTYPE_SHAPE_RULES, PrototypeTextUnfitError } from "@/lib/ai/prototype-design";
import { LEVELER_JUDGE_RULE } from "@/lib/ai/leveler-design";
import { OMEN_REMINDER, layoutFrameBrief } from "@/lib/ai/layout-design";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import { OMEN, PROTOTYPE } from "./fixtures/layout-designs";

const LINE = `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}`;
const SHAPED = `${LINE}\nVigilance`;
const prototype = (over: Record<string, unknown> = {}) => ({ ...structuredClone(PROTOTYPE), ...over });
const design = (card: Record<string, unknown>, answers: (unknown[] | null)[] = []) => {
  s.answers = [[card], ...answers];
  return designCards({ slots: [{ cardType: "creature", layout: "prototype", note: layoutFrameBrief("prototype") }] });
};
const judgeCalls = () => s.calls.filter((call) => call.model === "test/judge");

beforeEach(() => {
  s.calls = [];
  s.answers = [];
});

describe("the designer and the judge are told print's grammar — for a prototype only", () => {
  it("the prototype slot's note carries the shape; the judge keeps the Prototype line (never the leveler's rule)", async () => {
    await design(prototype({ rules_text: "Vigilance" }), [[prototype()]]);
    expect(s.calls[0]!.prompt).toContain(PROTOTYPE_SHAPE_RULES);
    expect(judgeCalls()).toHaveLength(1);
    expect(judgeCalls()[0]!.system).toContain(PROTOTYPE_JUDGE_RULE);
    expect(judgeCalls()[0]!.system).not.toContain(LEVELER_JUDGE_RULE);
  });

  it("every other design's prompts are what they were: no prototype words in the system prompt or the note", async () => {
    s.answers = [[prototype({ rules_text: "Flying", supertype: null, title: "Plain Creature", cost: "{2}{W}" })]];
    await designCards({ slots: [{ cardType: "creature" }] });
    expect(s.calls[0]!.system).not.toMatch(/prototype/i);
    expect(s.calls[0]!.prompt).not.toContain(PROTOTYPE_SHAPE_RULES);
  });
});

describe("a designed prototype comes out in the printed shape", () => {
  it("a well-formed prototype passes untouched — no judge call", async () => {
    const { cards } = await design(prototype());
    expect(cards[0]!.rules_text).toBe(SHAPED);
    expect(judgeCalls()).toHaveLength(0);
  });

  it("a near-miss of the line is respelt before the lint — no judge call", async () => {
    const { cards } = await design(prototype({ rules_text: "Vigilance\nPrototype: {1}{w}, 2/2" }));
    expect(cards[0]!.rules_text).toBe(SHAPED);
    expect(judgeCalls()).toHaveLength(0);
  });

  it("no Artifact word and another colour: the lint names them, the judge is asked; its answer still wrong, the autofix gives the kind's word and the prototype's colour", async () => {
    const wrong = prototype({ supertype: null, color_identity: ["blue"] });
    const { cards } = await design(wrong, [[structuredClone(wrong)]]);
    expect(judgeCalls()[0]!.prompt).toMatch(/Artifact Creature/);
    expect(judgeCalls()[0]!.prompt).toMatch(/color_identity \["white"\]/);
    expect(cards[0]).toMatchObject({ supertype: "Artifact", color_identity: ["white"] });
  });

  it("the judge fails too: nothing invents a Prototype line — the text stays as it was (and never lands on the frame)", async () => {
    const { cards } = await design(prototype({ rules_text: "Vigilance" }), [null]);
    expect(cards[0]!.rules_text).toBe("Vigilance");
  });
});

describe("a designed Omen card", () => {
  it("its slot's note carries the Omen's shape and the shared layout judge's rule", async () => {
    const loose = structuredClone(OMEN);
    loose.second_part = { ...loose.second_part!, subtypes: [], rules_text: "Create a 3/3 green Beast creature token." };
    s.answers = [[loose], [structuredClone(loose)]];
    const { cards } = await designCards({ slots: [{ cardType: "creature", layout: "omen", note: layoutFrameBrief("omen") }] });
    expect(s.calls[0]!.prompt).toContain('subtypes are ["Omen"]');
    expect(judgeCalls()[0]!.system).toContain("a card with `second_part` keeps it complete");
    expect(cards[0]!.second_part).toMatchObject({ subtypes: ["Omen"], rules_text: `Create a 3/3 green Beast creature token. ${OMEN_REMINDER}` });
  });
});

describe("a designed page kind's colour reads the maker's own symbols (card-design.ts's lintDesign)", () => {
  it("a creature costing {3}{*NIGHT} (a black symbol of the maker's) beside a black Omen is black — no lint error, no judge call", async () => {
    const own = structuredClone(OMEN);
    own.cost = "{3}{*NIGHT}";
    own.color_identity = ["black"];
    own.second_part = { ...own.second_part!, cost: "{1}{B}", rules_text: `Destroy target creature with mana value 3 or less. ${OMEN_REMINDER}` };
    s.answers = [[own]];
    const { cards } = await designCards({
      slots: [{ cardType: "creature", layout: "omen", note: layoutFrameBrief("omen") }],
      ownSymbols: [{ code: "NIGHT", name: "Night Mark", manaValue: 2, baseColor: "B" }],
    });
    expect(judgeCalls()).toHaveLength(0);
    expect(cards[0]).toMatchObject({ cost: "{3}{*NIGHT}", color_identity: ["black"] });
  });
});

describe("the per-field fill of a prototype's rules text", () => {
  const fillRules = (current: string, answer: string, want: string[] = ["rules_text"]) => {
    s.answers = [[prototype({ rules_text: answer })], [prototype({ rules_text: answer })]];
    return designCardFill({
      want: want as never,
      locked: { title: "Bastion Sentry", card_type: "creature", supertype: "Artifact", cost: "{6}", color_identity: ["white"], power: "5", toughness: "5", prototype_text: current },
      steer: {},
    });
  };

  it("keeps the card's own Prototype line and writes the box under it", async () => {
    const current = "Prototype {3}{W} — 3/3\nFirst strike";
    const { fields } = await fillRules(current, `Prototype {1}{U} — 1/1 ${PROTOTYPE_REMINDER}\nFlying`);
    expect(fields.rules_text).toBe("Prototype {3}{W} — 3/3\nFlying");
    expect(s.calls[0]!.prompt).toContain('already has its prototype: "Prototype {3}{W} — 3/3"');
  });

  it("writes a whole prototype's text where the card has none yet", async () => {
    const { fields } = await fillRules("", SHAPED);
    expect(fields.rules_text).toBe(SHAPED);
    expect(s.calls[0]!.prompt).toContain("write the WHOLE rules_text in that shape, the Prototype line first");
  });

  it("refuses a text with no Prototype line — thrown at plan time, nothing charged", async () => {
    await expect(fillRules("", "Flying, vigilance")).rejects.toBeInstanceOf(PrototypeTextUnfitError);
    await expect(fillRules("", "Flying, vigilance", ["rules_text", "flavor_text"])).rejects.toThrow(/nothing was applied/);
  });

  it("a fill of another card, or one that doesn't write the rules text, is what it always was", async () => {
    s.answers = [[prototype({ rules_text: "Flying" })]];
    const plain = await designCardFill({ want: ["rules_text"], locked: { card_type: "creature" }, steer: {} });
    expect(plain.fields.rules_text).toBe("Flying");
    expect(s.calls[0]!.prompt).not.toContain(PROTOTYPE_SHAPE_RULES);
    s.calls = [];
    s.answers = [[prototype()]];
    const title = await designCardFill({ want: ["title"], locked: { card_type: "creature", rules_text: SHAPED, prototype_text: SHAPED }, steer: {} });
    expect(title.fields.rules_text).toBeUndefined();
    expect(s.calls[0]!.prompt).not.toContain(PROTOTYPE_SHAPE_RULES);
  });
});
