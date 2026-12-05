import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "../scryfall/fixtures/leveler-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.5e, PR 2 (#861 round 2) — the deck remix of a LEVELER through the
// real job step, the leveler frame ticked: a new name never touches the
// card's LEVEL, P/T or Level up lines (a card titled "3" keeps its "3/3"
// and its {3}), one that would make a level line fails the step before the
// art and is refunded once, and a printing lands on the frame with
// Scryfall's text. The twin of station-jobs.test.ts. Stubbed as there:
// Supabase, the ledger helpers (the REAL credit wrapper runs over them),
// the model and the remix identity (no generation is run), the image
// generators, the Scryfall client and the card actions (captured).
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
  stepKey: "card:0",
  answers: [] as (unknown[] | null)[],
  prompts: [] as string[],
  /** Image-model calls (the art a step pays for). */
  images: 0,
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

import { REMIX_LEVELER_SHAPE_LOST, runNextJobStep } from "@/lib/ai/generation-jobs";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { createCardSchema } from "@/lib/validation/card";

const KEYS7 = ["w", "u", "b", "r", "g", "c", "m"];
/** Every combo ticked, the leveler frame's too. */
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
  s.verified = TICKED;
  s.spend.mockReset().mockResolvedValue({ ok: true, balance: 4, charged: true });
  s.refund.mockReset().mockResolvedValue(undefined);
  s.identity.mockReset().mockResolvedValue({ title: "Remixed Name", flavor_text: null, art_instruction: "A painted scene." });
  vi.restoreAllMocks();
});

describe("the deck remix of the user's own leveler", () => {
  const LEVEL_UP = "Level up {3} ({3}: Put a level counter on this. Level up only as a sorcery.)";
  // (The name ends its line once, so a new name with a line break in it
  // can make a line of the levels' shape.)
  const text = (name: string) => [LEVEL_UP, "LEVEL 1-4", "3/3", "Flying", "LEVEL 5+", "6/6", `Flying\nWhenever ${name} attacks, draw a card.\nProtection from ${name}`].join("\n");
  const row = (title: string, over: Record<string, unknown> = {}) => ({
    id: SOURCE_ID,
    title,
    cost: "{1}{U}",
    card_type: "creature",
    supertype: null,
    subtypes: ["Merfolk"],
    rarity: "uncommon",
    color_identity: ["blue"],
    rules_text: text(title),
    flavor_text: null,
    power: "1",
    toughness: "2",
    loyalty: null,
    defense: null,
    art_url: null,
    back_face: null,
    face_content: null,
    frame_style: { template: "m15leveler" },
    ...over,
  });
  async function remix(source: Record<string, unknown>) {
    s.source = source;
    const plan = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: source.title, card_id: SOURCE_ID, scryfall_id: null }] };
    job("deck_remix", plan, "remix:0", { deck_id: "44444444-4444-4444-8444-444444444444" });
    return runStep();
  }

  it("keeps the frame and its levels; the new name follows into the abilities", async () => {
    const { step, saved } = await remix(row("Tidewatch Initiate"));
    expect(saved).toMatchObject({ frame_style: { template: "m15leveler" }, rules_text: text("Remixed Name"), title: "Remixed Name" });
    expect(createCardSchema.safeParse(saved).success).toBe(true);
    expect(step.status).toBe("done");
    expect(s.refund).not.toHaveBeenCalled();
  });

  it("a card titled \"3\": its \"3/3\", its LEVEL lines and its Level up {3} are never renamed — the abilities' \"3\" is (main of #861: \"Remixed Name/Remixed Name\" saved)", async () => {
    const { step, saved } = await remix(row("3"));
    expect(step.status).toBe("done");
    expect(saved!.rules_text).toBe(text("Remixed Name"));
    expect(saved!.rules_text).toContain("\n3/3\n");
    expect(saved!.rules_text).toContain("Level up {3} ({3}:");
  });

  it("a new name that would make a LEVEL line fails the step before the art — refunded once", async () => {
    s.identity.mockResolvedValue({ title: "Bad\nLEVEL 9+", flavor_text: null, art_instruction: "A painted scene." });
    const { step, saved } = await remix(row("Tidewatch Initiate"));
    expect(step).toMatchObject({ status: "failed", error: REMIX_LEVELER_SHAPE_LOST, spend_ref: null });
    expect(saved).toBeUndefined();
    expect(s.images).toBe(0);
    expect(s.spend).toHaveBeenCalledTimes(1);
    expect(s.refund).toHaveBeenCalledTimes(1);
  });
});

describe("the deck remix of a leveler printing", () => {
  const printings = (fixture as { printings: Record<string, unknown> }).printings;
  it("lands on the leveler frame once it is verified in its colour, with Scryfall's text — and saves nothing of the import's record", async () => {
    const printing = scryfallCardSchema.parse(structuredClone(printings["ddp-5"]));
    s.printing = printing;
    const plan = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: printing.name, card_id: null, scryfall_id: printing.id }] };
    job("deck_remix", plan, "remix:0", { deck_id: "44444444-4444-4444-8444-444444444444" });
    const { step, saved } = await runStep();
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ frame_style: { template: "m15leveler" }, rules_text: printing.oracle_text });
    expect(JSON.stringify(saved)).not.toContain("printed_leveler_main");
  });
});
