import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "../scryfall/fixtures/class-case-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 4 — Classes and Cases through the REAL jobs (plan and step)
// and the REAL credit wrapper, over stubbed Supabase, ledger helpers, model,
// remix identity, image generators, Scryfall client and card actions (no
// generation is run):
//   • the AI dialog's Class / Case frame picked (owner Q2 (a)): briefed in
//     print's grammar, linted and judged in it, kept on the frame — or kept
//     elsewhere with the reason, at PLAN time, nothing charged;
//   • a fill of the rules text on a card on one (Q6 (a)): its structure kept
//     byte for byte, its parts written — or refused at PLAN time (no job, no
//     spend) when the card's structure is odd or the answer out of shape;
//   • the deck remix (Q14 (a)): a printing lands where its import lands, a
//     new name never touches a level line, the reminder or a section's
//     words, and one that would make or unmake one fails before the art —
//     refunded once.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const SOURCE_ID = "22222222-2222-4222-8222-222222222222";

const s = vi.hoisted(() => ({
  verified: [] as string[],
  printing: null as unknown,
  source: null as unknown,
  created: [] as Record<string, unknown>[],
  patched: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
  spend: vi.fn(),
  refund: vi.fn(),
  identity: vi.fn(),
  job: null as unknown as Record<string, unknown>,
  stepKey: "fill:0",
  answers: [] as (unknown[] | null)[],
  calls: [] as { system: string; prompt: string; model: string }[],
  images: 0,
}));

vi.mock("@/lib/supabase/server", () => ({
  getCurrentUser: async () => ({ id: USER }),
  getCurrentProfile: async () => ({ display_name: "Tester", username: "tester", is_admin: false }),
  createClient: async () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        order: () => chain,
        limit: () => chain,
        update: () => chain,
        insert: (row: Record<string, unknown>) => {
          s.inserted.push(row);
          return { select: () => ({ single: async () => ({ data: { id: "job-1", ...row }, error: null }) }) };
        },
        maybeSingle: async () =>
          table === "ai_generation_jobs" ? { data: s.job, error: null } : { data: { id: "33333333-3333-4333-8333-333333333333" }, error: null },
        then: (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null }),
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "claim_job_step") return { data: { job: s.job, step_key: s.stepKey }, error: null };
      if (name === "patch_job_step") {
        s.patched.push(args.p_patch as Record<string, unknown>);
        return { data: s.job, error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
  }),
}));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: async () => s.verified }));
vi.mock("@/lib/cards/capacity", () => ({ getCardCapacity: async () => null }));
vi.mock("@/lib/scryfall/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scryfall/client")>()),
  getCardById: async () => s.printing,
}));
vi.mock("@/lib/cards/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cards/queries")>()),
  getCardById: async () => s.source,
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: async (args: { system: string; prompt: string; model: string }) => {
    s.calls.push({ system: args.system, prompt: args.prompt, model: args.model });
    const cards = s.answers.shift();
    if (cards === null) throw new Error("model unavailable");
    return { object: { cards: cards ?? [] } };
  },
}));
vi.mock("@/lib/ai/provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/provider")>()),
  designModel: () => "test/design",
  judgeModel: () => "test/judge",
}));
vi.mock("@/lib/ai/remix", () => ({ generateRemixIdentity: s.identity }));
vi.mock("@/lib/ai/image-gen", async (importOriginal) => {
  const image = async () => {
    s.images += 1;
    return { ok: true, bytes: new Uint8Array([1, 2, 3]), contentType: "image/png", promptIndex: 0 };
  };
  return {
    ...(await importOriginal<typeof import("@/lib/ai/image-gen")>()),
    generatePlainImage: image,
    generateImageWithFallbacks: image,
    restyleImage: image,
  };
});
vi.mock("@/lib/ai/random-art", () => ({
  persistGeneratedArt: async () => ({ ok: true, publicUrl: `https://example.supabase.co/storage/v1/object/public/card-art/${USER}/x.png` }),
}));
vi.mock("@/lib/ai/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/rate-limit")>()),
  logAiCall: async () => undefined,
  spendCredits: s.spend,
  refundCredits: s.refund,
}));
vi.mock("@/lib/cards/actions", () => ({
  createCardAction: async (payload: Record<string, unknown>) => {
    s.created.push(payload);
    return { ok: true, cardId: "card-1", slug: "made" };
  },
  updateCardAction: async () => ({ ok: true }),
}));

import { REMIX_CLASS_CASE_SHAPE_LOST, createCardFillJob, runNextJobStep } from "@/lib/ai/generation-jobs";
import { CASE_SHAPE_RULES, CLASS_CASE_JUDGE_RULE, CLASS_SHAPE_RULES } from "@/lib/ai/class-case-design";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER } from "@/lib/cards/class-case";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { createCardSchema } from "@/lib/validation/card";

const KEYS7 = ["w", "u", "b", "r", "g", "c", "m"];
const TICKED = FRAME_TEMPLATE_VALUES.flatMap((template) => KEYS7.map((k) => frameComboKey(template as FrameTemplate, k)));
/** Every combo ticked but the textured looks': the plain Class / Case. */
const PLAIN = TICKED.filter((key) => !/^(class|case)nyx\//.test(key));

const LEVELS = `${CLASS_REMINDER}\nWhen this Class enters, draw a card.\n{1}{W}: Level 2\nCreatures you control get +1/+0.\n{3}{W}: Level 3\nWhen this Class becomes level 3, create two 1/1 white Soldier creature tokens.`;
const SOLVE = `When this Case enters, scry 2.\nTo solve — You control three or more enchantments. ${CASE_SOLVE_REMINDER}\nSolved — At the beginning of your upkeep, draw a card.`;
const design = (over: Record<string, unknown> = {}) => ({
  title: "Lanternwright's Calling",
  cost: "{1}{W}",
  card_type: "enchantment",
  supertype: null,
  subtypes: ["Class"],
  rarity: "rare",
  color_identity: ["white"],
  rules_text: LEVELS,
  flavor_text: null,
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  art_prompt: "A lantern-lit study hall at dusk.",
  ...over,
});
const WANT_ALL = ["card_type", "color_identity", "title", "cost", "rules_text", "flavor_text", "art"];
const designCalls = () => s.calls.filter((call) => call.model === "test/design");
const judgeCalls = () => s.calls.filter((call) => call.model === "test/judge");
const plan = () => s.inserted.at(-1)?.plan as (Record<string, unknown> & { frame_template: string | null; fields: Record<string, unknown> }) | undefined;

function job(kind: string, stored: Record<string, unknown>, stepKey: string, extra: Record<string, unknown> = {}) {
  s.stepKey = stepKey;
  s.job = { id: "job-1", owner_id: USER, kind, status: "generating", request: {}, deck_id: null, error: null, plan: stored, steps: [{ key: stepKey, label: "Card", status: "running" }], ...extra };
}

beforeEach(() => {
  s.created = [];
  s.patched = [];
  s.inserted = [];
  s.answers = [];
  s.calls = [];
  s.images = 0;
  s.verified = TICKED;
  s.spend.mockReset().mockResolvedValue({ ok: true, balance: 4, charged: true });
  s.refund.mockReset().mockResolvedValue(true);
  s.identity.mockReset().mockResolvedValue({ title: "Remixed Name", flavor_text: null, art_instruction: "A painted scene." });
  vi.restoreAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const pick = (frame: string, over: Record<string, unknown> = {}) =>
  createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: { card_type: "enchantment" }, frame: frame as FrameTemplate, designKind: "enchantment", ...over });

describe("the AI dialog's Class / Case frame picked (owner Q2 (a))", () => {
  it("a Class: briefed in print's grammar, kept EXACTLY on the frame picked — the plain look sticks (Q5 (a)); nothing charged at plan time", async () => {
    s.answers = [[design()]];
    const out = await pick("class");
    expect(out.ok).toBe(true);
    expect(designCalls()).toHaveLength(1);
    expect(designCalls()[0]!.prompt).toContain(CLASS_SHAPE_RULES);
    expect(designCalls()[0]!.prompt).not.toContain(CASE_SHAPE_RULES);
    expect(judgeCalls()).toHaveLength(0);
    expect(plan()!.frame_template).toBe("class");
    expect(plan()).not.toHaveProperty("frame_notice");
    expect(plan()!.fields.rules_text).toBe(LEVELS);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a near-miss is put into print's spelling before the lint — no judge call", async () => {
    s.answers = [[design({ rules_text: "When this Class enters, draw a card.\nLevel 2 — {1}{W}\nCreatures you control get +1/+0.\n{3}{W} level 3\nWhen this Class becomes level 3, create two 1/1 white Soldier creature tokens." })]];
    const out = await pick("class");
    expect(out.ok).toBe(true);
    expect(judgeCalls()).toHaveLength(0);
    expect(plan()!.fields.rules_text).toBe(LEVELS);
  });

  it("a design with one level line: the lint names it, the judge (told to keep the shape) fixes it", async () => {
    const short = design({ rules_text: `${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2\nScry 1.` });
    s.answers = [[short], [design()]];
    const out = await pick("class");
    expect(out.ok).toBe(true);
    expect(judgeCalls()).toHaveLength(1);
    expect(judgeCalls()[0]!.system).toContain(CLASS_CASE_JUDGE_RULE);
    expect(judgeCalls()[0]!.prompt).toContain("exactly three levels");
    expect(plan()!.frame_template).toBe("class");
  });

  it("a Case, one colour: on the Case frame; the textured look picked by name too", async () => {
    s.answers = [[design({ subtypes: ["Case"], rules_text: SOLVE })]];
    expect((await pick("case")).ok).toBe(true);
    expect(designCalls()[0]!.prompt).toContain(CASE_SHAPE_RULES);
    expect(plan()!.frame_template).toBe("case");
    s.answers = [[design({ subtypes: ["Case"], rules_text: SOLVE })]];
    expect((await pick("casenyx")).ok).toBe(true);
    expect(plan()!.frame_template).toBe("casenyx");
  });

  it("plain text twice: redone once, then kept on Standard and the maker told why — at plan time, nothing charged", async () => {
    const plain = design({ rules_text: "When this Class enters, draw a card." });
    s.answers = [[plain], [plain], [plain], [plain], [plain], [plain]];
    const out = await pick("class");
    expect(out.ok).toBe(true);
    expect(designCalls().length).toBeGreaterThanOrEqual(2);
    expect(designCalls()[1]!.prompt).toContain("YOUR LAST DESIGN MISSED THIS FRAME: Its text has no level lines.");
    expect(plan()!.frame_template).toBe("m15");
    expect(plan()!.frame_notice).toBe("Its text has no level lines, so it's on Standard.");
    expect(s.spend).not.toHaveBeenCalled();
  });

  // The #893 check: each of these was planned ON the frame with no notice,
  // its credit charged at the step, and the creator's own save then blocked
  // the last two. Now: redone once with the problems, then kept on Standard
  // with the reason — at plan time, nothing charged there.
  const OUT_OF_GRAMMAR: Record<string, { frame: string; answer: ReturnType<typeof design>; notice: string; problem: string }> = {
    "a 4-level Class (its last level line printed as level 4's text)": {
      frame: "class",
      answer: design({ rules_text: `${LEVELS}\n{7}{W}: Level 4\nYou win the game.` }),
      notice: "Its levels aren't print's three, each with its cost and ability, so it's on Standard.",
      problem: "A Class has exactly three levels",
    },
    "a level line with no cost": {
      frame: "class",
      answer: design({ rules_text: LEVELS.replace("{1}{W}: Level 2", ": Level 2") }),
      notice: "Its levels aren't print's three, each with its cost and ability, so it's on Standard.",
      problem: '": Level 2" needs its cost before it',
    },
    "an empty To solve": {
      frame: "case",
      answer: design({ subtypes: ["Case"], rules_text: `When this Case enters, scry 2.\nTo solve — ${CASE_SOLVE_REMINDER}\nSolved — At the beginning of your upkeep, draw a card.` }),
      notice: "Its To solve and Solved aren't each written once, so it's on Standard.",
      problem: '"To solve —" has no condition',
    },
  };
  it.each(Object.keys(OUT_OF_GRAMMAR))("%s: redone once with the problems, then kept OFF the frame with the reason — nothing charged at plan time", async (name) => {
    const { frame, answer, notice, problem } = OUT_OF_GRAMMAR[name]!;
    s.answers = Array.from({ length: 8 }, () => [structuredClone(answer)]);
    const out = await pick(frame);
    expect(out.ok).toBe(true);
    expect(designCalls()).toHaveLength(2);
    expect(designCalls()[1]!.prompt).toContain("Its rules text must be fixed:");
    expect(designCalls()[1]!.prompt).toContain(problem);
    expect(plan()!.frame_template).toBe("m15");
    expect(plan()!.frame_notice).toBe(notice);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a gold Case is never kept on the Case frame (owner Q16 (a))", async () => {
    const gold = design({ subtypes: ["Case"], rules_text: SOLVE.replace("scry 2", "add {U}"), color_identity: ["white", "blue", "multicolor"], cost: "{W}{U}" });
    s.answers = [[gold], [gold], [gold], [gold], [gold], [gold]];
    const out = await pick("case");
    expect(out.ok).toBe(true);
    expect(designCalls()[0]!.prompt).toContain("Its color is ONE color, or colorless");
    expect(plan()!.frame_template).toBe("m15");
    expect(plan()!.frame_notice).toBe("A Case is one color or colorless, so it's on Standard.");
  });

  it("the dialog's M15 picked for an enchantment: the brief now says the words would move it", async () => {
    s.answers = [[design({ subtypes: [], rules_text: "When this enchantment enters, draw a card." })]];
    await pick("m15");
    expect(designCalls()[0]!.prompt).toMatch(/Its subtypes must NOT include [^.]*"Class" or "Case"\./);
  });
});

describe("a fill of the rules text on a card on a Class / Case frame (owner Q6 (a))", () => {
  const CLASS_LOCKED = { title: "Lanternwright's Calling", card_type: "enchantment", subtypes: ["Class"], color_identity: ["white"], cost: "{1}{W}" };
  const fill = (locked: Record<string, unknown>, want = ["rules_text"]) => createCardFillJob({ want: want as never, locked: locked as never, steer: {} });

  it("keeps the card's reminder and level lines byte for byte and writes each level's ability; the step hands that text over at one credit", async () => {
    const own = `${CLASS_REMINDER}\nOld one.\n{2}{w}: level 2\nOld two.\n{5}{W}: Level 3\nOld three.`;
    s.answers = [[design()]];
    const out = await fill({ ...CLASS_LOCKED, class_text: own });
    expect(out.ok).toBe(true);
    expect(designCalls()[0]!.prompt).toContain('already has its level lines: "{2}{w}: level 2" and "{5}{W}: Level 3"');
    const merged = `${CLASS_REMINDER}\nWhen this Class enters, draw a card.\n{2}{w}: level 2\nCreatures you control get +1/+0.\n{5}{W}: Level 3\nWhen this Class becomes level 3, create two 1/1 white Soldier creature tokens.`;
    expect(plan()!.fields.rules_text).toBe(merged);
    job("card_fill", plan()!, "fill:0");
    s.job.steps = s.inserted.at(-1)!.steps as never;
    expect((await runNextJobStep("job-1", "fill:0")).ok).toBe(true);
    expect((s.patched.at(-1)!.fill as Record<string, unknown>).rules_text).toBe(merged);
    expect(s.spend).toHaveBeenCalledTimes(1);
  });

  it("a Case: its words and its reminder kept, its parts written", async () => {
    const own = "Old own.\nTo solve -- Old condition.\nSolved -- Old payoff.";
    s.answers = [[design({ subtypes: ["Case"], rules_text: SOLVE })]];
    const out = await fill({ ...CLASS_LOCKED, subtypes: ["Case"], case_text: own });
    expect(out.ok).toBe(true);
    expect(plan()!.fields.rules_text).toBe("When this Case enters, scry 2.\nTo solve -- You control three or more enchantments.\nSolved -- At the beginning of your upkeep, draw a card.");
  });

  it("an odd structure (one level line) is refused BEFORE the AI is asked: no job, no spend", async () => {
    const out = await fill({ ...CLASS_LOCKED, class_text: `${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2\nScry.` });
    expect(out).toMatchObject({ ok: false, code: "CLASS_CASE_TEXT_UNFIT" });
    expect(!out.ok && out.error).toMatch(/^Fix this Class's levels first: it has one level line/);
    expect(s.calls).toHaveLength(0);
    expect(s.inserted).toHaveLength(0);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("an answer out of shape, after the judge and the machine fix, is refused at plan time: no job, no spend", async () => {
    const flat = design({ rules_text: "Flying" });
    s.answers = [[flat], [flat]];
    const out = await fill({ ...CLASS_LOCKED, class_text: "" }, ["rules_text", "flavor_text"]);
    expect(out).toMatchObject({ ok: false, code: "CLASS_CASE_TEXT_UNFIT", error: "The AI couldn't write this Class's levels, so nothing was applied and nothing was charged. Try again or write them yourself." });
    expect(s.inserted).toHaveLength(0);
    expect(s.spend).not.toHaveBeenCalled();
  });
});

describe("the deck remix of a Class / Case (owner Q14 (a))", () => {
  const row = (title: string, over: Record<string, unknown> = {}) => ({
    id: SOURCE_ID,
    title,
    cost: "{2}",
    card_type: "enchantment",
    supertype: null,
    subtypes: ["Class"],
    rarity: "rare",
    color_identity: ["white"],
    // (The name ends a line once, so a new name with a line break in it can
    // make a line of the levels' shape.)
    rules_text: `${CLASS_REMINDER}\nWhenever ${title} gains a level, scry 1.\n{2}{W}: Level 2\nCreatures you control get +1/+0.\n{4}{W}: Level 3\nDraw a card, then reveal ${title}`,
    flavor_text: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    art_url: null,
    back_face: null,
    face_content: null,
    frame_style: { template: "class" },
    ...over,
  });
  async function remix(source: Record<string, unknown>) {
    s.source = source;
    const stored = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: source.title, card_id: SOURCE_ID, scryfall_id: null }] };
    job("deck_remix", stored, "remix:0", { deck_id: "44444444-4444-4444-8444-444444444444" });
    const result = await runNextJobStep("job-1", s.stepKey);
    expect(result.ok).toBe(true);
    return { step: s.patched.at(-1)!, saved: s.created.at(-1) };
  }

  it("an own Class keeps its frame; the new name follows into its abilities", async () => {
    const { step, saved } = await remix(row("Scholar's Talent"));
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ frame_style: { template: "class" }, title: "Remixed Name" });
    expect(saved!.rules_text).toBe(row("Remixed Name").rules_text);
    expect(createCardSchema.safeParse(saved).success).toBe(true);
  });

  it("a Class titled \"2\": its level lines are never renamed", async () => {
    const { step, saved } = await remix(row("2"));
    expect(step.status).toBe("done");
    expect(saved!.rules_text).toContain("\n{2}{W}: Level 2\n");
    expect(saved!.rules_text).toContain("Whenever Remixed Name gains a level");
  });

  it("a new name that would make a level line fails the step before the art — refunded once", async () => {
    s.identity.mockResolvedValue({ title: "Bad\n{9}: Level 4", flavor_text: null, art_instruction: "A painted scene." });
    const { step, saved } = await remix(row("Scholar's Talent"));
    expect(step).toMatchObject({ status: "failed", error: REMIX_CLASS_CASE_SHAPE_LOST, spend_ref: null });
    expect(saved).toBeUndefined();
    expect(s.images).toBe(0);
    expect(s.refund).toHaveBeenCalledTimes(1);
  });

  it("a Case's section words are held too: a name that rewrote one fails", async () => {
    const kase = row("Solved", {
      subtypes: ["Case"],
      frame_style: { template: "case" },
      rules_text: `When this Case enters, scry 1.\nTo solve — You control three artifacts. ${CASE_SOLVE_REMINDER}\nSolved — Draw a card.`,
    });
    s.identity.mockResolvedValue({ title: "Resolved", flavor_text: null, art_instruction: "A painted scene." });
    const { step } = await remix(kase);
    // (The renaming replaces the card's name as a word: "Solved —" would
    // read "Resolved —" and the section would be lost — refused, refunded.)
    expect(step).toMatchObject({ status: "failed", error: REMIX_CLASS_CASE_SHAPE_LOST });
    expect(s.created).toHaveLength(0);
    expect(s.refund).toHaveBeenCalledTimes(1);
  });

  const printings = (fixture as { printings: Record<string, unknown> }).printings;
  it.each([
    ["afr-6", PLAIN, "class"],
    ["afr-217", PLAIN, "class"],
    ["mkm-8", PLAIN, "case"],
  ] as const)("the printing %s lands where its import lands, with Scryfall's text", async (key, verified, frame) => {
    s.verified = [...verified];
    const printing = scryfallCardSchema.parse(structuredClone(printings[key]));
    s.printing = printing;
    const stored = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: printing.name, card_id: null, scryfall_id: printing.id }] };
    job("deck_remix", stored, "remix:0", { deck_id: "44444444-4444-4444-8444-444444444444" });
    expect((await runNextJobStep("job-1", "remix:0")).ok).toBe(true);
    const saved = s.created.at(-1)!;
    expect((saved.frame_style as { template: string }).template).toBe(frame);
    expect(saved.rules_text).toBe(printing.oracle_text);
    // A two-colour Class rides its gold-split pair, as the import does (Q16 (a)).
    if (key === "afr-217") expect(saved.frame_style).toMatchObject({ twoColor: true });
    expect(s.patched.at(-1)!.status).toBe("done");
  });
});
