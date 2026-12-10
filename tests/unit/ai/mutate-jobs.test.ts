import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "../scryfall/fixtures/mutate-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate, the frame's AI PR — mutate creatures through the REAL
// jobs (plan and step) and the REAL credit wrapper, over stubbed Supabase,
// ledger helpers, model, remix identity, image generators, Scryfall client
// and card actions (no generation is run):
//   • the AI dialog's Mutate frame picked (owner Q8 (a)): briefed, linted and
//     judged in the frame's grammar and kept on it — or kept on Standard
//     with the reason, at PLAN time, nothing charged; M15 picked = M15; a
//     Surprise-me design with its Mutate line follows onto the frame;
//   • the deck remix (Q14 (a)): a printing lands where its import lands (a
//     two-colour one on the gold-split pair, Q16 (a)), an own card keeps the
//     frame, and a new name never touches the Mutate line — one that would
//     make or unmake one fails before the art, refunded once.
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
  /** The AI-provenance receipts the plans record (lib/cards/ai-provenance-server.ts). */
  receipt: vi.fn(),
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
vi.mock("@/lib/cards/ai-provenance-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cards/ai-provenance-server")>()),
  recordAiReceipt: s.receipt,
}));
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

import { REMIX_MUTATE_SHAPE_LOST, createCardFillJob, createCardGenerationJob, runNextJobStep } from "@/lib/ai/generation-jobs";
import { MUTATE_JUDGE_RULE, MUTATE_SHAPE_RULES } from "@/lib/ai/mutate-design";
import { MUTATE_REMINDER } from "@/lib/cards/mutate";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { createCardSchema } from "@/lib/validation/card";

const KEYS7 = ["w", "u", "b", "r", "g", "c", "m"];
const TICKED = FRAME_TEMPLATE_VALUES.flatMap((template) => KEYS7.map((k) => frameComboKey(template as FrameTemplate, k)));
/** M15 and the mutate frame alone: a random draw is deterministic. */
const M15_AND_MUTATE = ["m15", "m15mutate"].flatMap((template) => KEYS7.map((k) => frameComboKey(template as FrameTemplate, k)));

const LINE = `Mutate {1}{G}{G} ${MUTATE_REMINDER}`;
const BOX = "Reach, trample\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.";
const GEMRAZER = `${LINE}\n${BOX}`;
const design = (over: Record<string, unknown> = {}) => ({
  title: "Crystalgnaw Behemoth",
  cost: "{3}{G}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Beast"],
  rarity: "rare",
  color_identity: ["green"],
  rules_text: GEMRAZER,
  flavor_text: null,
  power: "4",
  toughness: "4",
  loyalty: null,
  defense: null,
  art_prompt: "A spiked beast shattering crystal.",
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
  s.receipt.mockReset().mockResolvedValue(undefined);
  vi.restoreAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const pick = (frame: string, over: Record<string, unknown> = {}) =>
  createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: { card_type: "creature" }, frame: frame as FrameTemplate | "random", designKind: "creature", ...over });

describe("the AI dialog's Mutate frame picked (owner Q8 (a))", () => {
  it("briefed in the frame's grammar, kept EXACTLY on it — nothing charged at plan time", async () => {
    s.answers = [[design()]];
    const out = await pick("m15mutate");
    expect(out.ok).toBe(true);
    expect(designCalls()).toHaveLength(1);
    expect(designCalls()[0]!.prompt).toContain(MUTATE_SHAPE_RULES);
    expect(judgeCalls()).toHaveLength(0);
    expect(plan()!.frame_template).toBe("m15mutate");
    expect(plan()).not.toHaveProperty("frame_notice");
    expect(plan()!.fields.rules_text).toBe(GEMRAZER);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a near-miss Mutate line is put into print's spelling and place before the lint — no judge call", async () => {
    s.answers = [[design({ rules_text: `Reach, trample\nMutate 1GG.\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.` })]];
    expect((await pick("m15mutate")).ok).toBe(true);
    expect(judgeCalls()).toHaveLength(0);
    expect(plan()!.fields.rules_text).toBe(GEMRAZER);
    expect(plan()!.frame_template).toBe("m15mutate");
  });

  it("no Mutate line: the judge (told to keep the shape) is asked first; its fix lands on the frame", async () => {
    s.answers = [[design({ rules_text: BOX })], [design()]];
    expect((await pick("m15mutate")).ok).toBe(true);
    expect(judgeCalls()).toHaveLength(1);
    expect(judgeCalls()[0]!.system).toContain(MUTATE_JUDGE_RULE);
    expect(plan()!.frame_template).toBe("m15mutate");
  });

  const OFF: Record<string, { answer: ReturnType<typeof design>; notice: string; problem: string }> = {
    "no Mutate line, twice": {
      answer: design({ rules_text: BOX }),
      notice: "Its text doesn't open with a Mutate line, so it's on Standard.",
      problem: "opens with its Mutate line",
    },
    "a Human": {
      answer: design({ subtypes: ["Human", "Warrior"] }),
      notice: "A mutate creature is never a Human, so it's on Standard.",
      problem: "never a Human",
    },
    "a mutate cost that isn't mana": {
      answer: design({ rules_text: `Mutate {T} ${MUTATE_REMINDER}\n${BOX}` }),
      notice: "Its mutate cost isn't mana, so it's on Standard.",
      problem: "isn't valid mana",
    },
  };
  it.each(Object.keys(OFF))("%s: redone once with the problems, then kept on Standard with the reason — nothing charged at plan time", async (name) => {
    const { answer, notice, problem } = OFF[name]!;
    s.answers = Array.from({ length: 8 }, () => [structuredClone(answer)]);
    const out = await pick("m15mutate");
    expect(out.ok).toBe(true);
    expect(designCalls()).toHaveLength(2);
    expect(designCalls()[1]!.prompt).toContain(`YOUR LAST DESIGN MISSED THIS FRAME: ${notice.replace(/, so it's on .*$/, "")}.`);
    expect(designCalls()[1]!.prompt).toContain("It must be fixed:");
    expect(designCalls()[1]!.prompt).toContain(problem);
    expect(plan()!.frame_template).toBe("m15");
    expect(plan()!.frame_notice).toBe(notice);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("print's habits never refuse a design: no \"mutates\" trigger is a warning the judge reads, the card still on the frame (owner Q9 (a))", async () => {
    const plain = design({ rules_text: `${LINE}\nReach, trample` });
    s.answers = [[plain], [plain]];
    expect((await pick("m15mutate")).ok).toBe(true);
    expect(judgeCalls()).toHaveLength(1);
    expect(designCalls()).toHaveLength(1);
    expect(plan()!.frame_template).toBe("m15mutate");
    expect(plan()).not.toHaveProperty("frame_notice");
  });

  it("M15 picked = M15: no mutate brief, a design with a Mutate line stays there", async () => {
    s.answers = [[design()]];
    expect((await pick("m15")).ok).toBe(true);
    expect(designCalls()[0]!.prompt).not.toContain(MUTATE_SHAPE_RULES);
    expect(designCalls()[0]!.prompt).not.toMatch(/mutate/i);
    expect(plan()!.frame_template).toBe("m15");
  });

  it("Surprise me: a design that writes a Mutate line follows onto the frame where verified — and stays where it is when it isn't", async () => {
    s.verified = M15_AND_MUTATE;
    s.answers = [[design()]];
    expect((await pick("random")).ok).toBe(true);
    expect(designCalls()[0]!.prompt).not.toContain(MUTATE_SHAPE_RULES);
    expect(plan()!.frame_template).toBe("m15mutate");
    s.verified = M15_AND_MUTATE.filter((key) => !key.startsWith("m15mutate/"));
    s.answers = [[design()]];
    expect((await pick("random")).ok).toBe(true);
    expect(plan()!.frame_template).toBe("m15");
  });

  it("…and a design that follows keeps print's spelling of its line (as the frame picked does); one that doesn't follow keeps its text", async () => {
    const own = `mutate {1}{g}{g} (Put it on a creature you own.)\n${BOX}`;
    s.verified = M15_AND_MUTATE;
    s.answers = [[design({ rules_text: own })]];
    expect((await pick("random")).ok).toBe(true);
    expect(plan()!.frame_template).toBe("m15mutate");
    expect(plan()!.fields.rules_text).toBe(GEMRAZER);
    // The receipt holds the respelt text — the text the creator applies.
    expect(s.receipt).toHaveBeenLastCalledWith(USER, "fill", [expect.objectContaining({ rules_text: GEMRAZER })]);
    s.verified = M15_AND_MUTATE.filter((key) => !key.startsWith("m15mutate/"));
    s.answers = [[design({ rules_text: own })]];
    expect((await pick("random")).ok).toBe(true);
    expect(plan()!.frame_template).toBe("m15");
    expect(plan()!.fields.rules_text).toBe(own);
  });

  it("the card job: a design that lands on the frame is respelt the same way", async () => {
    s.verified = M15_AND_MUTATE;
    s.answers = [[design({ rules_text: `mutate {1}{g}{g}\n${BOX}` })]];
    const out = await createCardGenerationJob({ cardType: "creature", frame: "random" } as never);
    expect(out.ok).toBe(true);
    const stored = s.inserted.at(-1)!.plan as { card: { rules_text: string }; frame_template: string };
    expect(stored.frame_template).toBe("m15mutate");
    expect(stored.card.rules_text).toBe(GEMRAZER);
    // …and so does its receipt: the text the step saves.
    expect(s.receipt).toHaveBeenLastCalledWith(USER, "job", [expect.objectContaining({ rules_text: GEMRAZER })]);
  });

  it("a colourless creature with no Artifact word is redone, then kept on Standard with the reason (owner 2026-12-09) — an Artifact Creature lands", async () => {
    const colourless = design({ cost: "{4}", color_identity: ["colorless"], rules_text: `Mutate {3} ${MUTATE_REMINDER}\n${BOX}` });
    s.answers = Array.from({ length: 8 }, () => [structuredClone(colourless)]);
    expect((await pick("m15mutate")).ok).toBe(true);
    expect(designCalls()[1]!.prompt).toContain("A colorless mutate creature is an Artifact Creature");
    expect(plan()!.frame_template).toBe("m15");
    expect(plan()!.frame_notice).toBe("A colorless mutate creature is an Artifact Creature, so it's on Standard.");
    s.inserted = [];
    s.calls = [];
    s.answers = [[{ ...colourless, supertype: "Artifact" }]];
    expect((await pick("m15mutate")).ok).toBe(true);
    expect(plan()!.frame_template).toBe("m15mutate");
    expect(s.spend).not.toHaveBeenCalled();
  });
});

describe("the deck remix of a mutate card (owner Q14 (a))", () => {
  const printings = (fixture as { printings: Record<string, unknown> }).printings;
  it.each([
    ["iko-155", false],
    ["iko-194", true],
  ] as const)("the printing %s lands where its import lands, with Oracle's text (a two-colour one on its gold-split pair, Q16 (a))", async (key, pair) => {
    const printing = scryfallCardSchema.parse(structuredClone(printings[key]));
    s.printing = printing;
    const stored = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: printing.name, card_id: null, scryfall_id: printing.id }] };
    job("deck_remix", stored, "remix:0", { deck_id: "44444444-4444-4444-8444-444444444444" });
    expect((await runNextJobStep("job-1", "remix:0")).ok).toBe(true);
    const saved = s.created.at(-1)!;
    expect((saved.frame_style as { template: string }).template).toBe("m15mutate");
    expect(saved.rules_text).toBe(printing.oracle_text);
    if (pair) expect(saved.frame_style).toMatchObject({ twoColor: true });
    expect(createCardSchema.safeParse(saved).success).toBe(true);
    expect(s.patched.at(-1)!.status).toBe("done");
  });

  const row = (title: string, over: Record<string, unknown> = {}) => ({
    id: SOURCE_ID,
    title,
    cost: "{3}{G}",
    card_type: "creature",
    supertype: null,
    subtypes: ["Beast"],
    rarity: "rare",
    color_identity: ["green"],
    // (The name ends a line once, so a new name with a line break in it can
    // make a line of the Mutate line's shape.)
    rules_text: `${LINE}\nReach\nWhenever this creature mutates, reveal ${title}`,
    flavor_text: null,
    power: "4",
    toughness: "4",
    loyalty: null,
    defense: null,
    art_url: null,
    back_face: null,
    face_content: null,
    frame_style: { template: "m15mutate" },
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

  it("an own mutate card keeps its frame (PR 1 kept none); the new name follows into its abilities", async () => {
    const { step, saved } = await remix(row("Crystalgnaw Behemoth"));
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ frame_style: { template: "m15mutate" }, title: "Remixed Name" });
    expect(saved!.rules_text).toBe(row("Remixed Name").rules_text);
    expect(createCardSchema.safeParse(saved).success).toBe(true);
  });

  it("a card titled \"Mutate\": its Mutate line is never renamed", async () => {
    const { step, saved } = await remix(row("Mutate"));
    expect(step.status).toBe("done");
    expect(saved!.rules_text!.toString().startsWith(`${LINE}\n`)).toBe(true);
  });

  it("an own card with no Mutate line first lands off the frame (the band would print empty)", async () => {
    const { step, saved } = await remix(row("Crystalgnaw Behemoth", { rules_text: "Reach" }));
    expect(step.status).toBe("done");
    expect((saved!.frame_style as { template?: string } | undefined)?.template).not.toBe("m15mutate");
  });

  it("a new name that would make a Mutate line fails the step before the art — refunded once", async () => {
    s.identity.mockResolvedValue({ title: "Bad\nMutate {9}", flavor_text: null, art_instruction: "A painted scene." });
    const { step, saved } = await remix(row("Crystalgnaw Behemoth"));
    expect(step).toMatchObject({ status: "failed", error: REMIX_MUTATE_SHAPE_LOST, spend_ref: null });
    expect(saved).toBeUndefined();
    expect(s.images).toBe(0);
    expect(s.refund).toHaveBeenCalledTimes(1);
  });
});
