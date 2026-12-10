import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// ---------------------------------------------------------------------------
// WHAT THE MODEL IS TOLD — every call's SYSTEM prompt and output SCHEMA,
// pinned to origin/main (#861 round 2, TODO 4.5e PR 2).
//
// job-payloads-pinned.test.ts pins what the jobs SAVE and each design
// call's prompt; its designs are clean, so the judge and the machine repair
// never run there, and it records no system prompt and no schema (a judge
// told another rule passed it). This file drives the same real jobs (plan)
// over the plain cards, every saga / two-part kind and every double-faced
// kind of the AI dialog — clean, FLAWED (the lint's errors: the judge is
// asked) and flawed twice (the judge's answer still flawed: the machine
// repair runs) — and compares, byte for byte, every model call (system,
// schema, options, prompt) and what the plan stores with
// `fixtures/job-judge-main.json`, RECORDED by this same file on
// origin/main 87ded9070's lib/ (after #858; byte for byte what 7c4ea8b47
// recorded) — `JOB_JUDGE_UPDATE=1` rewrites it, only with the reason in the
// PR: a changed prompt is a changed product. Re-recorded once on purpose
// (feat/ai-part-colour, owner 2026-12-06 from #878's Q1): the six
// "layout fill · adventure / prepare · clean / judged / repaired" records'
// DESIGN prompt says the card is its creature's colour and the spell's page
// its own (PAGE_KIND_COLOR_RULE) where it said M2's "covers BOTH parts" —
// that one sentence, nothing else (no system prompt, schema, judge prompt
// or plan field moved; split / aftermath / flip / saga and every other
// record byte for byte main's).
//
// Texts (system prompts, schemas) are stored once, by a short hash, in the
// fixture's `texts`. The Leveler kind is NOT here: it is new (PR 2), and
// leveler-design-engine.test.ts holds what it is told.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";

const s = vi.hoisted(() => ({
  verified: [] as string[],
  printing: null as unknown,
  source: null as unknown,
  created: [] as Record<string, unknown>[],
  patched: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
  spend: vi.fn(),
  refund: vi.fn(),
  job: null as unknown as Record<string, unknown>,
  stepKey: "card:0",
  /** The model's answers, one per generateObject call. */
  answers: [] as unknown[][],
  calls: [] as { options: unknown; system: string | null; schema: string | null; prompt: string }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getCurrentUser: async () => ({ id: USER }),
  getCurrentProfile: async () => ({ display_name: "Tester", username: "tester", is_admin: false }),
  createClient: async () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => chain,
        update: () => chain,
        insert: (row: Record<string, unknown>) => {
          s.inserted.push(row);
          return { select: () => ({ single: async () => ({ data: { id: "job-1", ...row }, error: null }) }) };
        },
        maybeSingle: async () =>
          table === "ai_generation_jobs"
            ? { data: s.job, error: null }
            : { data: { id: "33333333-3333-4333-8333-333333333333" }, error: null },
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
  generateObject: async (args: Record<string, unknown> & { prompt: string; system?: string; schema?: unknown }) => {
    // Every call as the model would receive it: its SYSTEM prompt, its
    // output SCHEMA (as JSON Schema), its options and its prompt — the
    // prompt with the design-variety lines left out, as
    // job-payloads-pinned.test.ts leaves them out (random by design).
    const { prompt, system, schema, experimental_repairText: _repair, ...options } = args;
    void _repair;
    s.calls.push({
      options: JSON.parse(JSON.stringify(options)) as unknown,
      system: system ?? null,
      schema: schema ? JSON.stringify(z.toJSONSchema(schema as z.ZodType, { unrepresentable: "any" })) : null,
      prompt: prompt
        .split("\n")
        .filter((line) => !line.startsWith("Fresh design #") && !line.startsWith("This user already received"))
        .join("\n"),
    });
    return { object: { cards: s.answers.shift() ?? [] } };
  },
}));
vi.mock("@/lib/ai/provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/provider")>()),
  designModel: () => "test/design",
  judgeModel: () => "test/judge",
}));
vi.mock("@/lib/ai/remix", () => ({
  generateRemixIdentity: async (input: { secondHalf?: unknown }) => ({
    title: "Remixed Name",
    flavor_text: "New flavour.",
    art_instruction: "A painted scene.",
    ...(input.secondHalf ? { second_title: "Remixed Page", second_flavor_text: null, second_art_instruction: "The other side." } : {}),
  }),
}));
vi.mock("@/lib/ai/image-gen", async (importOriginal) => {
  const image = async () => ({ ok: true, bytes: new Uint8Array([1, 2, 3]), contentType: "image/png" });
  return {
    ...(await importOriginal<typeof import("@/lib/ai/image-gen")>()),
    generatePlainImage: image,
    generateImageWithFallbacks: image,
    restyleImage: image,
  };
});
vi.mock("@/lib/ai/random-art", () => ({
  persistGeneratedArt: async () => ({
    ok: true,
    publicUrl: `https://example.supabase.co/storage/v1/object/public/card-art/${USER}/x.png`,
  }),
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

import { createCardFillJob, createCardGenerationJob } from "@/lib/ai/generation-jobs";
import { LAYOUT_DESIGNS, WANT_ALL } from "./fixtures/layout-designs";
import { DFC_DESIGNS, DFC_FRONT } from "./fixtures/dfc-designs";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

const FIXTURE = join(process.cwd(), "tests/unit/ai/fixtures/job-judge-main.json");
const UPDATE = process.env.JOB_JUDGE_UPDATE === "1";
type Fixture = { records: Record<string, unknown>; texts: Record<string, string> };
const recorded: Fixture = existsSync(FIXTURE) ? (JSON.parse(readFileSync(FIXTURE, "utf8")) as Fixture) : { records: {}, texts: {} };
const fresh: Fixture = { records: {}, texts: {} };

/** A long text by its hash (stored once in `texts`). */
function ref(text: string | null): string | null {
  if (text === null) return null;
  const key = createHash("sha256").update(text).digest("hex").slice(0, 16);
  fresh.texts[key] = text;
  return key;
}

/** Compare with main's record (or record it), byte for byte. */
function pinned(name: string, value: unknown) {
  const wire = JSON.parse(JSON.stringify(value)) as unknown;
  fresh.records[name] = wire;
  if (UPDATE) return;
  expect(recorded.records, `no record for "${name}" — run with JOB_JUDGE_UPDATE=1 on main's lib/`).toHaveProperty([name]);
  const texts = (record: unknown) => JSON.stringify(record, (key, val: unknown) => ((key === "system" || key === "schema") && typeof val === "string" ? recorded.texts[val] ?? fresh.texts[val] ?? val : val));
  // The texts themselves first (a readable diff), then the whole record.
  expect(texts(wire), name).toBe(texts(recorded.records[name]));
  expect(JSON.stringify(wire), name).toBe(JSON.stringify(recorded.records[name]));
}

/** Every model call of the case so far, its long texts by hash. */
const calls = () => s.calls.map((call) => ({ ...call, system: ref(call.system), schema: ref(call.schema) }));
const judgeCalls = () => s.calls.filter((call) => (call.options as { model?: unknown }).model === "test/judge");

const EVERY = FRAME_TEMPLATE_VALUES.flatMap((template) => ["w", "u", "b", "r", "g", "c", "m"].map((colour) => frameComboKey(template as FrameTemplate, colour)));

const designed = (over: Record<string, unknown> = {}) => ({
  title: "Emberwake Tyrant",
  cost: "{3}{R}{R}",
  card_type: "creature",
  supertype: null,
  subtypes: ["Dragon"],
  rarity: "rare",
  color_identity: ["red"],
  rules_text: "Flying, haste\nWhenever Emberwake Tyrant attacks, it deals 2 damage to each player.",
  flavor_text: "Its allies learned to fly behind it.",
  power: "4",
  toughness: "4",
  loyalty: null,
  defense: null,
  art_prompt: "A crimson dragon over a caldera at dawn.",
  ...over,
});

/** A cost written without its braces ("{3}{R}{R}" → "3RR"): the lint's
 *  error on every card that has one. */
const braceless = (cost: string) => cost.replace(/[{}]/g, "");

const PLAIN: Record<string, ReturnType<typeof designed>> = {
  creature: designed(),
  instant: designed({ title: "Riptide Calculus", cost: "{1}{U}{U}", card_type: "instant", subtypes: [], color_identity: ["blue"], rules_text: "Counter target spell unless its controller pays {2}. Draw a card.", power: null, toughness: null }),
  planeswalker: designed({ title: "Veyra, Tide Oracle", cost: "{2}{U}{U}", card_type: "planeswalker", supertype: "Legendary", subtypes: ["Veyra"], color_identity: ["blue"], rules_text: "+1: Draw a card.\n-3: Return target creature to its owner's hand.", flavor_text: null, power: null, toughness: null, loyalty: "4" }),
};

type Design = Record<string, unknown> & { second_part?: Record<string, unknown> | null; back_face?: Record<string, unknown> | null; subtypes: string[] };

/** One flaw per saga / two-part kind, in the part the kind adds — each an
 *  ERROR of main's layout lint. */
const LAYOUT_FLAWS: Record<string, (card: Design) => Design> = {
  saga: (card) => ({ ...card, subtypes: card.subtypes.filter((subtype) => subtype.toLowerCase() !== "saga") }),
  adventure: (card) => ({ ...card, second_part: { ...card.second_part!, subtypes: [] } }),
  prepare: (card) => ({ ...card, second_part: { ...card.second_part!, power: "2", toughness: "2" } }),
  split: (card) => ({ ...card, second_part: { ...card.second_part!, cost: braceless(String(card.second_part!.cost)) } }),
  aftermath: (card) => ({ ...card, second_part: { ...card.second_part!, rules_text: "Create two 2/2 green Wolf creature tokens." } }),
  flip: (card) => ({ ...card, second_part: { ...card.second_part!, cost: "{2}" } }),
};
/** …and per double-faced kind, in its back face: a power / toughness where
 *  the back prints none, none where it prints one. */
const DFC_FLAW = (card: Design): Design => {
  const back = card.back_face!;
  const stats = back.power == null ? { power: "2", toughness: "2" } : { power: null, toughness: null };
  return { ...card, back_face: { ...back, ...stats } };
};

beforeEach(() => {
  s.created = [];
  s.patched = [];
  s.inserted = [];
  s.answers = [];
  s.calls = [];
  s.verified = EVERY;
  s.spend.mockReset().mockResolvedValue({ ok: true, balance: 4, charged: true });
  s.refund.mockReset().mockResolvedValue(undefined);
  vi.restoreAllMocks();
  vi.spyOn(Math, "random").mockReturnValue(0);
});

const plan = () => {
  const row = s.inserted.at(-1);
  return row ? { kind: row.kind, plan: row.plan, steps: row.steps } : null;
};
/** clean: the design passes; judged: flawed, the judge's answer clean;
 *  repaired: flawed, and the judge's answer flawed too — the machine
 *  repair runs (and whatever main does after it). */
const PASSES = ["clean", "judged", "repaired"] as const;
const answersFor = (pass: (typeof PASSES)[number], clean: unknown, flawed: unknown) =>
  pass === "clean" ? [[clean]] : pass === "judged" ? [[flawed], [clean]] : [[flawed], [flawed], [flawed], [flawed], [flawed], [flawed]];

describe("the single-card job's model calls (plain cards)", () => {
  it.each(Object.keys(PLAIN).flatMap((name) => PASSES.map((pass) => [name, pass] as const)))("%s · %s", async (name, pass) => {
    const card = PLAIN[name]!;
    s.answers = structuredClone(answersFor(pass, card, { ...card, cost: braceless(String(card.cost)) }));
    const out = await createCardGenerationJob({ theme: "embers", frame: "random", cardType: card.card_type as never });
    if (pass !== "clean") expect(judgeCalls().length, "the judge is asked").toBeGreaterThan(0);
    pinned(`card plan · ${name} · ${pass}`, { out: { ok: out.ok, error: out.ok ? null : out.error }, plan: plan(), calls: calls() });
  });
});

describe("the fill's model calls (plain cards)", () => {
  it.each(PASSES)("rules text of a creature · %s", async (pass) => {
    const card = PLAIN.creature!;
    s.answers = structuredClone(answersFor(pass, card, { ...card, cost: braceless(String(card.cost)) }));
    const out = await createCardFillJob({
      want: ["rules_text", "flavor_text", "cost"] as never,
      locked: { title: "Emberwake Tyrant", card_type: "creature", subtypes: ["Dragon"], color_identity: ["red"], power: "4", toughness: "4" } as never,
      steer: {},
      frame: undefined,
    });
    if (pass !== "clean") expect(judgeCalls().length, "the judge is asked").toBeGreaterThan(0);
    pinned(`fill plan · creature · ${pass}`, { out: { ok: out.ok, error: out.ok ? null : out.error }, plan: plan(), calls: calls() });
  });
});

describe("the AI dialog's sagas and two-part cards: every model call, the judge's and the repair's too", () => {
  const KINDS = ["saga", "adventure", "prepare", "split", "aftermath", "flip"] as const;
  it.each(KINDS.flatMap((kind) => PASSES.map((pass) => [kind, pass] as const)))("%s · %s", async (kind, pass) => {
    const clean = LAYOUT_DESIGNS[kind] as unknown as Design;
    s.answers = structuredClone(answersFor(pass, clean, LAYOUT_FLAWS[kind]!(structuredClone(clean))));
    const out = await createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: {}, frame: kind, layout: kind });
    if (pass !== "clean") expect(judgeCalls().length, "the judge is asked").toBeGreaterThan(0);
    pinned(`layout fill · ${kind} · ${pass}`, { out: { ok: out.ok, error: out.ok ? null : out.error }, plan: plan(), calls: calls() });
  });
});

describe("the AI dialog's double-faced cards: every model call, the judge's and the repair's too", () => {
  const KINDS = ["transform", "mdfc", "dfc_saga", "dfc_token"] as const;
  it.each(KINDS.flatMap((kind) => PASSES.map((pass) => [kind, pass] as const)))("%s · %s", async (kind, pass) => {
    const clean = DFC_DESIGNS[kind] as unknown as Design;
    s.answers = structuredClone(answersFor(pass, clean, DFC_FLAW(structuredClone(clean))));
    const out = await createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: {}, frame: DFC_FRONT[kind] as FrameTemplate, dfc: kind });
    if (pass !== "clean") expect(judgeCalls().length, "the judge is asked").toBeGreaterThan(0);
    pinned(`dfc fill · ${kind} · ${pass}`, { out: { ok: out.ok, error: out.ok ? null : out.error }, plan: plan(), calls: calls() });
  });
});

describe("the record", () => {
  it("is written on request, and otherwise names exactly the cases above", () => {
    if (UPDATE) {
      writeFileSync(FIXTURE, `${JSON.stringify(fresh, null, 1)}\n`);
      return;
    }
    expect(Object.keys(fresh.records).sort()).toEqual(Object.keys(recorded.records).sort());
    expect(Object.keys(fresh.texts).sort()).toEqual(Object.keys(recorded.texts).sort());
  });
});
