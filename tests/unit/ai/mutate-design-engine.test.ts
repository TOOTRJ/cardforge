import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate, the frame's AI PR — the design ENGINE with the model
// mocked (no generation is ever run): a slot on the mutate frame
// (`mutateFrame`) is spelt, linted and judged in its grammar — print's
// habits as warnings the judge reads (owner Q9 (a)); every other slot — a
// design that merely writes a Mutate line, a Card Idea (owner Q15 (b)), a
// fill of a mutate card's rules text — is what it always was.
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
import { MUTATE_JUDGE_RULE } from "@/lib/ai/mutate-design";
import { MUTATE_REMINDER } from "@/lib/cards/mutate";

const LINE = `Mutate {1}{G}{G} ${MUTATE_REMINDER}`;
const BOX = "Reach, trample\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.";
const creature = (over: Record<string, unknown> = {}) => ({
  title: "Gemrazer",
  cost: "{3}{G}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Beast"],
  rarity: "rare",
  color_identity: ["green"],
  rules_text: `${LINE}\n${BOX}`,
  flavor_text: null,
  power: "4",
  toughness: "4",
  loyalty: null,
  defense: null,
  art_prompt: "A spiked beast shattering crystal.",
  ...over,
});
const judge = () => s.calls.find((call) => call.model === "test/judge");

beforeEach(() => {
  s.calls = [];
  s.answers = [];
});

describe("a slot on the mutate frame", () => {
  it("print's shape: no judge call, the text as it came", async () => {
    s.answers = [[creature()]];
    const { cards, report } = await designCards({ slots: [{ cardType: "creature", mutateFrame: true }] });
    expect(report.judged).toBe(false);
    expect(cards[0]!.rules_text).toBe(`${LINE}\n${BOX}`);
  });

  it("a near-miss is put into print's spelling and place before the lint — no judge call", async () => {
    s.answers = [[creature({ rules_text: `Reach, trample\nmutate: 1GG\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.` })]];
    const { cards, report } = await designCards({ slots: [{ cardType: "creature", mutateFrame: true }] });
    expect(report.judged).toBe(false);
    expect(cards[0]!.rules_text).toBe(`${LINE}\n${BOX}`);
  });

  it("no Mutate line: the lint names it, the judge (told to keep the shape) fixes it", async () => {
    s.answers = [[creature({ rules_text: BOX })], [creature()]];
    const { cards, report } = await designCards({ slots: [{ cardType: "creature", mutateFrame: true }] });
    expect(report.judged).toBe(true);
    expect(judge()!.system).toContain(MUTATE_JUDGE_RULE);
    expect(judge()!.system).not.toContain(CLASS_CASE_JUDGE_RULE);
    expect(judge()!.prompt).toContain("opens with its Mutate line");
    expect(cards[0]!.rules_text).toBe(`${LINE}\n${BOX}`);
  });

  it("print's habits are warnings the judge reads (owner Q9 (a)) — and stay warnings, never a refusal", async () => {
    // No "mutates" trigger, a mutate cost in another colour.
    const off = creature({ rules_text: `Mutate {1}{U}{U} ${MUTATE_REMINDER}\nReach, trample`, color_identity: ["green", "blue", "multicolor"] });
    s.answers = [[off], null];
    const { cards, report } = await designCards({ slots: [{ cardType: "creature", mutateFrame: true }] });
    expect(report.judged).toBe(true);
    expect(judge()!.prompt).toContain("print's mutate costs are in the card's own colors");
    expect(judge()!.prompt).toContain('"Whenever this creature mutates, …"');
    expect(report.autofixed).toEqual([]);
    expect(cards[0]!.rules_text).toBe(off.rules_text);
    expect(report.warnings[0]!.issues.length).toBeGreaterThan(0);
  });

  it("the judge fails too: the machine fix makes no Mutate line up — the text stays off the frame", async () => {
    s.answers = [[creature({ rules_text: BOX })], null];
    const { cards, report } = await designCards({ slots: [{ cardType: "creature", mutateFrame: true }] });
    expect(report.autofixed).toEqual([0]);
    expect(cards[0]!.rules_text).toBe(BOX);
  });

  it("reads the maker's own symbols in the mutate cost (the #893 lesson)", async () => {
    const ownSymbols = [{ code: "EMBER", name: "Ember", manaValue: 1, baseColor: "R" as const }];
    const own = creature({ cost: "{3}{*EMBER}", color_identity: ["red"], rules_text: `Mutate {1}{*EMBER} ${MUTATE_REMINDER}\nWhenever this creature mutates, draw a card.` });
    s.answers = [[own]];
    const { report } = await designCards({ ownSymbols, slots: [{ cardType: "creature", mutateFrame: true }] });
    expect(report.judged).toBe(false);
  });
});

describe("every other slot is what it was", () => {
  it("a design that merely writes a Mutate line (Surprise me): no mutate lint, no judge, its text untouched", async () => {
    const later = creature({ rules_text: `Reach\nmutate 1GG` });
    s.answers = [[later]];
    const { cards, report } = await designCards({ slots: [{ cardType: "creature" }] });
    expect(s.calls).toHaveLength(1);
    expect(report.judged).toBe(false);
    expect(cards[0]!.rules_text).toBe(later.rules_text);
  });

  it("a Card Idea (owner Q15 (b)): designed without the frame's grammar", async () => {
    s.answers = [[creature(), creature({ title: "Second" }), creature({ title: "Third" })]];
    await generateCardIdeas({ cardType: "creature" } as never).catch(() => undefined);
    expect(s.calls.length).toBeGreaterThan(0);
    for (const call of s.calls) expect(call.prompt).not.toContain("It is a MUTATE creature");
  });

  it("a fill of a mutate card's rules text: told nothing of the shape, its Mutate line kept on the server", async () => {
    s.answers = [[creature({ rules_text: "Flying" })]];
    const out = await designCardFill({ want: ["rules_text"], locked: { title: "Gemrazer", card_type: "creature", cost: "{3}{G}", color_identity: ["green"], power: "4", toughness: "4", mutate_text: `${LINE}\nOld` }, steer: {} });
    expect(out.fields.rules_text).toBe(`${LINE}\nFlying`);
    expect(s.calls[0]!.prompt).not.toContain("It is a MUTATE creature");
    expect(s.calls.some((call) => call.model === "test/judge")).toBe(false);
  });
});
