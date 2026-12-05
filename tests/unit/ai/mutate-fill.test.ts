import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate (#862's check, round 2): a per-field fill of the rules
// text on the mutate frame is merged on the SERVER — the card's own Mutate
// line kept character for character, the fill written as the box under it
// (`locked.mutate_text`, lib/ai/card-fill.ts) — so the fill's receipt (the
// fields the plan records, lib/ai/generation-jobs.ts) is the very text the
// creator receives and claims (AI provenance). The design engine runs with
// the model mocked (no generation is run): `ai`'s generateObject is the one
// stub, as in leveler-design-engine.test.ts.
// ---------------------------------------------------------------------------

const s = vi.hoisted(() => ({ answers: [] as (unknown[] | null)[], prompts: [] as string[] }));
vi.mock("ai", () => ({
  generateObject: async (args: { prompt: string }) => {
    s.prompts.push(args.prompt);
    const cards = s.answers.shift();
    if (cards === null || cards === undefined) throw new Error("model unavailable");
    return { object: { cards } };
  },
}));
vi.mock("@/lib/ai/provider", () => ({ designModel: () => "test/design", judgeModel: () => "test/judge" }));

import { designCardFill } from "@/lib/ai/card-fill";
import { MUTATE_REMINDER } from "@/lib/cards/mutate";

const LINE = `Mutate {1}{G}{G} ${MUTATE_REMINDER}`;
const design = (rules: string) => ({
  title: "Gemrazer",
  cost: "{3}{G}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Beast"],
  rarity: "rare",
  color_identity: ["green"],
  rules_text: rules,
  flavor_text: null,
  power: "4",
  toughness: "4",
  loyalty: null,
  defense: null,
  art_prompt: "A spiked beast shattering crystal.",
});
const fill = (rules: string, mutateText?: string) => {
  s.answers = [[design(rules)], null];
  return designCardFill({
    want: ["rules_text"],
    locked: {
      title: "Gemrazer",
      card_type: "creature",
      cost: "{3}{G}",
      color_identity: ["green"],
      power: "4",
      toughness: "4",
      ...(mutateText !== undefined ? { mutate_text: mutateText } : {}),
    },
    steer: {},
  });
};

beforeEach(() => {
  s.answers = [];
  s.prompts = [];
});

describe("a fill of a mutate card's rules text (TODO 4.7's mutate)", () => {
  it("keeps the card's own Mutate line and writes the box under it — on the server, so the receipt is that text", async () => {
    const { fields } = await fill("Reach, trample\nWhenever this creature attacks, draw a card.", `${LINE}\nOld box`);
    expect(fields.rules_text).toBe(`${LINE}\nReach, trample\nWhenever this creature attacks, draw a card.`);
  });

  it("drops a Mutate line of the fill's own, keeps a reminder of the maker's own and the card's line end", async () => {
    const own = "Mutate {2}{G} (Bob's own words.)";
    const { fields } = await fill(`Mutate {5} ${MUTATE_REMINDER}\nFlying`, `${own}\r\nOld box`);
    expect(fields.rules_text).toBe(`${own}\r\nFlying`);
  });

  it("tells the designer nothing of the line (PR 1 keeps the AI off the frame), and a card without it fills as before", async () => {
    await fill("Flying", `${LINE}\nOld box`);
    expect(s.prompts.join("\n")).not.toContain("Mutate {1}{G}{G}");
    const { fields } = await fill("Flying");
    expect(fields.rules_text).toBe("Flying");
  });
});
