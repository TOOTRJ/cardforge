import { beforeEach, describe, expect, it, vi } from "vitest";
import listFixture from "../scryfall/fixtures/list-stamp-printings.json";
import listSourceSets from "../scryfall/fixtures/list-source-sets.json";
import collectorPrintings from "../scryfall/fixtures/collector-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The List's collector line through the AI deck remix (TODO 4.76 follow-up,
// #903's independent check): a List printing prints its SOURCE's line, and
// the remix lands where the import lands — so the job step fetches the
// source's set as POST /api/scryfall/named does (collectorSetCodeOf →
// getScryfallSet, one call per List entry) and the card saves the SOURCE's
// style, never its List date's. Run through the REAL job step — never
// through tests/unit/scryfall/list-line-main.ts, which puts main's line back
// for the recorded-outcome tests. Stubbed as prototype-omen-remix-jobs
// .test.ts: Supabase, the ledger, the model and the remix identity, the
// image generators, the Scryfall client (getScryfallSet answers from
// list-source-sets.json, or null) and the card actions (captured).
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
  identity: vi.fn(),
  job: null as unknown as Record<string, unknown>,
  stepKey: "card:0",
  answers: [] as (unknown[] | null)[],
  prompts: [] as string[],
  /** Image-model calls (the art a step pays for). */
  images: 0,
  /** getScryfallSet: the set objects it answers (null = Scryfall didn't). */
  sets: {} as Record<string, unknown>,
  setCalls: [] as string[],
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
vi.mock("@/lib/scryfall/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall/client")>();
  return {
    ...actual,
    getCardById: async () => s.printing,
    getScryfallSet: async (code: string) => {
      s.setCalls.push(code);
      const raw = s.sets[code];
      return raw ? actual.scryfallSetSchema.parse(raw) : null;
    },
  };
});
vi.mock("@/lib/cards/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cards/queries")>()),
  getCardById: async () => s.source,
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: async (args: { prompt: string }) => {
    s.prompts.push(args.prompt);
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
    return { ok: true, bytes: new Uint8Array([1, 2, 3]), contentType: "image/png" };
  };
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

import { runNextJobStep } from "@/lib/ai/generation-jobs";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { scryfallCardSchema, scryfallSetSchema } from "@/lib/scryfall/client";
import { createCardSchema } from "@/lib/validation/card";

const KEYS7 = ["w", "u", "b", "r", "g", "c", "m"];
/** Every combo ticked, the Prototype and Omen frames' too. */
const TICKED = FRAME_TEMPLATE_VALUES.flatMap((template) => KEYS7.map((k) => frameComboKey(template as FrameTemplate, k)));

function job(kind: string, plan: Record<string, unknown>, stepKey: string, extra: Record<string, unknown> = {}) {
  s.stepKey = stepKey;
  s.job = { id: "job-1", owner_id: USER, kind, status: "generating", request: {}, deck_id: null, error: null, plan, steps: [{ key: stepKey, label: "Card", status: "running" }], ...extra };
}

async function runStep() {
  const result = await runNextJobStep("job-1", s.stepKey);
  expect(result.ok).toBe(true);
  return { step: s.patched.at(-1)!, saved: s.created.at(-1) };
}

beforeEach(() => {
  s.created = [];
  s.patched = [];
  s.inserted = [];
  s.answers = [];
  s.prompts = [];
  s.images = 0;
  s.sets = { ...(listSourceSets.sets as Record<string, unknown>) };
  s.setCalls = [];
  s.verified = TICKED;
  s.spend.mockReset().mockResolvedValue({ ok: true, balance: 4, charged: true });
  s.refund.mockReset().mockResolvedValue(undefined);
  s.identity.mockReset().mockResolvedValue({ title: "Remixed Name", flavor_text: null, art_instruction: "A painted scene." });
  vi.restoreAllMocks();
});

const DECK = "44444444-4444-4444-8444-444444444444";
async function remixPrinting(raw: unknown) {
  const printing = scryfallCardSchema.parse(structuredClone(raw));
  s.printing = printing;
  const plan = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: printing.name, card_id: null, scryfall_id: printing.id }] };
  job("deck_remix", plan, "remix:0", { deck_id: DECK });
  return { printing, ...(await runStep()) };
}


const LIST = (listFixture as { printings: Record<string, unknown> }).printings;
const styleOf = (saved: Record<string, unknown> | undefined) => (saved?.frame_style as { collector?: unknown; listStamp?: unknown } | undefined) ?? {};

describe("the deck remix of a List printing keeps its SOURCE's collector line", () => {
  it("ZNR-16 (a 2024 List card reprinting a 2020 card): the 2015 style, as the import gives it — main drew the 2023 style", async () => {
    const { printing, step, saved } = await remixPrinting(LIST["plst-ZNR-16"]);
    expect(step.status).toBe("done");
    expect(s.setCalls).toEqual(["znr"]);
    expect(styleOf(saved).collector).toBe("2015");
    expect(styleOf(saved).listStamp).toBe(true);
    // …exactly the style the creator's import names for it.
    expect(mapScryfallToFormPatch(printing, { set: scryfallSetSchema.parse(s.sets.znr) }).printed_collector).toBe("2015");
    expect(createCardSchema.safeParse(saved).success).toBe(true);
  });

  it("a 2023+ source: the 2023 style, the source's (ZNR-16's text renumbered as MOM-13, Elspeth's Smite's List number)", async () => {
    s.sets.mom = { code: "mom", name: "March of the Machine", set_type: "expansion", released_at: "2023-04-21", card_count: 386, printed_size: 281 };
    const { step, saved } = await remixPrinting({ ...(LIST["plst-ZNR-16"] as Record<string, unknown>), collector_number: "MOM-13" });
    expect(step.status).toBe("done");
    expect(s.setCalls).toEqual(["mom"]);
    expect(styleOf(saved).collector).toBe("2023");
  });

  it("Scryfall can't answer the source's set: what the import route leaves — no style past the List date's reach (the save's new-card default), the 2015 style where the List date settles it", async () => {
    s.sets = {};
    const late = await remixPrinting(LIST["plst-ZNR-16"]);
    expect(late.step.status).toBe("done");
    expect(s.setCalls).toEqual(["znr"]);
    // The route's patch with no set: no style named.
    expect(mapScryfallToFormPatch(late.printing, { set: null }).printed_collector).toBeUndefined();
    expect(styleOf(late.saved).collector).toBeUndefined();
    // A List card released before the first 2023-style product (GRN-1, 2019).
    s.setCalls = [];
    const early = await remixPrinting(LIST["plst-GRN-1"]);
    expect(early.step.status).toBe("done");
    expect(mapScryfallToFormPatch(early.printing, { set: null }).printed_collector).toBe("2015");
    expect(styleOf(early.saved).collector).toBe("2015");
  });

  it("any other printing: no set call, its own style as before", async () => {
    const { printing, step, saved } = await remixPrinting((collectorPrintings as Record<string, unknown>)["dmu-107"]);
    expect(step.status).toBe("done");
    expect(s.setCalls).toEqual([]);
    expect(styleOf(saved).collector).toBe(mapScryfallToFormPatch(printing).printed_collector);
  });
});
