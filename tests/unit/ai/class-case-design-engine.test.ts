import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 4 — the design ENGINE with the model mocked (no generation is
// ever run): a slot on a Class / Case frame (`classFrame`) is spelt, linted
// and judged in print's grammar; every other slot — a design that merely
// SAYS Class, a Card Idea (owner Q15 (b)) — is what it always was.
// ---------------------------------------------------------------------------

type Call = { system: string; prompt: string; model: string };
const s = vi.hoisted(() => ({
  calls: [] as Call[],
  /** One answer per call; `null` = the call throws (the judge is best-effort). */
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
import { generateCardIdeas } from "@/lib/ai/card-ideas";
import { CLASS_CASE_JUDGE_RULE } from "@/lib/ai/class-case-design";
import { CLASS_REMINDER } from "@/lib/cards/class-case";

const ONE_LEVEL = `When this Class enters, draw a card.\n{1}{W}: Level 2\nScry 1.`;
const klass = (over: Record<string, unknown> = {}) => ({
  title: "Lanternwright's Calling",
  cost: "{1}{W}",
  card_type: "enchantment",
  supertype: null,
  subtypes: ["Class"],
  rarity: "rare",
  color_identity: ["white"],
  rules_text: ONE_LEVEL,
  flavor_text: null,
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  art_prompt: "A lantern-lit study hall at dusk.",
  ...over,
});

beforeEach(() => {
  s.calls = [];
  s.answers = [];
});

describe("a slot on a Class / Case frame", () => {
  it("is spelt, linted and judged in print's grammar — the judge told to keep the shape", async () => {
    s.answers = [[klass()], [klass()]];
    const { report } = await designCards({ slots: [{ cardType: "enchantment", classFrame: "levels" }] });
    expect(report.judged).toBe(true);
    const judge = s.calls.find((call) => call.model === "test/judge")!;
    expect(judge.system).toContain(CLASS_CASE_JUDGE_RULE);
    expect(judge.prompt).toContain("exactly three levels");
  });

  it("the judge fails too: the machine fix respells and adds the reminder, never a level", async () => {
    s.answers = [[klass()], null];
    const { cards, report } = await designCards({ slots: [{ cardType: "enchantment", classFrame: "levels" }] });
    expect(report.autofixed).toEqual([0]);
    expect(cards[0]!.rules_text).toBe(`${CLASS_REMINDER}\n${ONE_LEVEL}`);
  });
});

describe("the maker's own symbols in a level cost (the #893 re-check)", () => {
  const OWN = `${CLASS_REMINDER}\nDraw.\n{1}{*EMBER}: Level 2\nScry 1.\n{3}{*EMBER}: Level 3\nDraw two.`;
  const ownSymbols = [{ code: "EMBER", name: "Ember", manaValue: 1, baseColor: "R" as const }];
  it("a design on the Class frame passes the lint — no judge call", async () => {
    s.answers = [[klass({ cost: "{R}", color_identity: ["red"], rules_text: OWN })]];
    const { cards, report } = await designCards({ ownSymbols, slots: [{ cardType: "enchantment", classFrame: "levels" }] });
    expect(report.judged).toBe(false);
    expect(cards[0]!.rules_text).toBe(OWN);
  });
  it("a fill of a Class's rules text keeps it", async () => {
    s.answers = [[klass({ cost: "{R}", color_identity: ["red"], rules_text: OWN })]];
    const out = await designCardFill({ want: ["rules_text"], locked: { title: "X", card_type: "enchantment", subtypes: ["Class"], cost: "{R}", color_identity: ["red"], class_text: "" }, steer: {}, ownSymbols });
    expect(out.fields.rules_text).toBe(OWN);
  });
});

describe("every other slot is what it was", () => {
  it("a design that merely says Class: no Class lint, no judge, its text untouched", async () => {
    s.answers = [[klass()]];
    const { cards, report } = await designCards({ slots: [{ cardType: "enchantment" }] });
    expect(s.calls).toHaveLength(1);
    expect(report.judged).toBe(false);
    expect(cards[0]!.rules_text).toBe(ONE_LEVEL);
    expect(s.calls[0]!.system).not.toContain("CLASS");
  });

  it("a Card Idea (owner Q15 (b)): designed without the frame's grammar", async () => {
    s.answers = [[klass(), klass({ title: "Second Thought" }), klass({ title: "Third Thought" })]];
    await generateCardIdeas({ cardType: "enchantment" } as never).catch(() => undefined);
    expect(s.calls.length).toBeGreaterThan(0);
    for (const call of s.calls) expect(call.prompt).not.toContain("It is a CLASS");
  });

  it("a fill of a card's flavour on a Class frame sends no class grammar (the rules text is not wanted)", async () => {
    s.answers = [[klass({ flavor_text: "New." })]];
    const out = await designCardFill({ want: ["flavor_text"], locked: { title: "X", card_type: "enchantment", subtypes: ["Class"], rules_text: ONE_LEVEL }, steer: {} });
    expect(out.fields).toEqual({ flavor_text: "New." });
    expect(s.calls[0]!.prompt).not.toContain("It is a CLASS");
  });
});
