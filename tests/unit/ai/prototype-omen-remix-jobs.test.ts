import { beforeEach, describe, expect, it, vi } from "vitest";
import prototypeFixture from "../scryfall/fixtures/prototype-printings.json";
import omenFixture from "../scryfall/fixtures/omen-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7 / 4.27, the Prototype and Omen frames' AI PR — the deck remix of
// each through the real job step, every frame ticked:
//   • a PROTOTYPE: an own card keeps its frame, and a new name never
//     touches its Prototype line (a card titled "2" keeps its 2/2 and its
//     {2}); one that would make a Prototype line fails the step before the
//     art, refunded once; a printing lands on the frame in its band's colour
//     with Scryfall's text, saving nothing of the import's record;
//   • an OMEN: an own card keeps its frame and its spell on the page, the
//     spell renamed as the creature's Omen; a printing lands on the frame.
// The twin of leveler-jobs.test.ts, stubbed as there: Supabase, the ledger
// helpers (the REAL credit wrapper runs over them), the model and the remix
// identity (no generation is run), the image generators, the Scryfall client
// and the card actions (captured).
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

import { REMIX_PROTOTYPE_SHAPE_LOST, runNextJobStep } from "@/lib/ai/generation-jobs";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import { scryfallCardSchema } from "@/lib/scryfall/client";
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
  s.verified = TICKED;
  s.spend.mockReset().mockResolvedValue({ ok: true, balance: 4, charged: true });
  s.refund.mockReset().mockResolvedValue(undefined);
  s.identity.mockReset().mockResolvedValue({ title: "Remixed Name", flavor_text: null, art_instruction: "A painted scene." });
  vi.restoreAllMocks();
});

const DECK = "44444444-4444-4444-8444-444444444444";
async function remixOwn(source: Record<string, unknown>) {
  s.source = source;
  const plan = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: source.title, card_id: SOURCE_ID, scryfall_id: null }] };
  job("deck_remix", plan, "remix:0", { deck_id: DECK });
  return runStep();
}
async function remixPrinting(raw: unknown) {
  const printing = scryfallCardSchema.parse(structuredClone(raw));
  s.printing = printing;
  const plan = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: printing.name, card_id: null, scryfall_id: printing.id }] };
  job("deck_remix", plan, "remix:0", { deck_id: DECK });
  return { printing, ...(await runStep()) };
}

describe("the deck remix of the user's own prototype", () => {
  const LINE = `Prototype {2}{W} — 2/2 ${PROTOTYPE_REMINDER}`;
  // (The name ends its line once, so a new name with a line break in it can
  // make a line of the Prototype line's shape.)
  const text = (name: string) => `${LINE}\nWhenever ${name} attacks, you gain 2 life.\nProtection from ${name}`;
  const row = (title: string, over: Record<string, unknown> = {}) => ({
    id: SOURCE_ID,
    title,
    cost: "{6}",
    card_type: "creature",
    supertype: "Artifact",
    subtypes: ["Construct"],
    rarity: "uncommon",
    color_identity: ["white"],
    rules_text: text(title),
    flavor_text: null,
    power: "5",
    toughness: "5",
    loyalty: null,
    defense: null,
    art_url: null,
    back_face: null,
    face_content: null,
    frame_style: { template: "prototype" },
    ...over,
  });

  it("keeps the frame (PR 1 moved it off) and its Prototype line; the new name follows into the abilities", async () => {
    const { step, saved } = await remixOwn(row("Bastion Sentry"));
    expect(saved).toMatchObject({ frame_style: { template: "prototype" }, rules_text: text("Remixed Name"), title: "Remixed Name", color_identity: ["white"] });
    expect(createCardSchema.safeParse(saved).success).toBe(true);
    expect(step.status).toBe("done");
    expect(s.refund).not.toHaveBeenCalled();
  });

  it("a card titled \"2\": its Prototype line — {2}{W} — 2/2 — is never renamed; the abilities' \"2\" is", async () => {
    const { step, saved } = await remixOwn(row("2"));
    expect(step.status).toBe("done");
    expect(saved!.rules_text).toBe(`${LINE}\nWhenever Remixed Name attacks, you gain Remixed Name life.\nProtection from Remixed Name`);
  });

  it("a new name that would make a Prototype line fails the step before the art — refunded once", async () => {
    s.identity.mockResolvedValue({ title: "Bad\nPrototype {1}{W} — 1/1", flavor_text: null, art_instruction: "A painted scene." });
    const { step, saved } = await remixOwn(row("Bastion Sentry"));
    expect(step).toMatchObject({ status: "failed", error: REMIX_PROTOTYPE_SHAPE_LOST, spend_ref: null });
    expect(saved).toBeUndefined();
    expect(s.images).toBe(0);
    expect(s.spend).toHaveBeenCalledTimes(1);
    expect(s.refund).toHaveBeenCalledTimes(1);
  });

  it("the frame not verified in its colour: the default landing, as before", async () => {
    s.verified = TICKED.filter((key) => key !== "prototype/w");
    const { step, saved } = await remixOwn(row("Bastion Sentry"));
    expect(step.status).toBe("done");
    expect((saved!.frame_style as { template?: string } | undefined)?.template).not.toBe("prototype");
  });
});

describe("the deck remix of a prototype printing", () => {
  const printings = (prototypeFixture as { printings: Record<string, unknown> }).printings;
  it("lands on the Prototype frame once it is verified in its band's colour, the card in that colour, with Scryfall's text — and saves nothing of the import's record", async () => {
    const { printing, step, saved } = await remixPrinting(printings["bro-34"]);
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ frame_style: { template: "prototype" }, color_identity: ["white"], card_type: "creature", rules_text: printing.oracle_text });
    expect(JSON.stringify(saved)).not.toContain("printed_prototype_main");
    expect(createCardSchema.safeParse(saved).success).toBe(true);
  });

  it("short of it: main's landing — the colourless creature on the artifact frame", async () => {
    s.verified = TICKED.filter((key) => !key.startsWith("prototype/"));
    const { step, saved } = await remixPrinting(printings["bro-34"]);
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ frame_style: { template: "m15artifact" }, color_identity: ["colorless"] });
  });
});

describe("the deck remix of an Omen", () => {
  beforeEach(() => {
    s.identity.mockResolvedValue({ title: "Remixed Name", flavor_text: null, art_instruction: "A painted scene.", second_title: "Remixed Omen", second_flavor_text: null, second_art_instruction: null });
  });
  const SPELL = "Create a 3/3 green Beast creature token. (Then shuffle this card into its owner's library.)";
  const own = {
    id: SOURCE_ID,
    title: "Thornback Regent",
    cost: "{4}{G}",
    card_type: "creature",
    supertype: null,
    subtypes: ["Dragon"],
    rarity: "rare",
    color_identity: ["green"],
    rules_text: "Flying",
    flavor_text: null,
    power: "4",
    toughness: "4",
    loyalty: null,
    defense: null,
    art_url: null,
    back_face: { title: "Call of the Grove", cost: "{1}{G}", card_type: "sorcery", subtypes: ["Omen"], rules_text: SPELL, color_identity: ["green"] },
    face_content: null,
    frame_style: { template: "omen" },
  };

  it("an own Omen keeps its frame and its spell on the page, the spell renamed", async () => {
    const { step, saved } = await remixOwn(own);
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ frame_style: { template: "omen" }, title: "Remixed Name", back_face: { title: "Remixed Omen", cost: "{1}{G}", rules_text: SPELL } });
    expect(createCardSchema.safeParse(saved).success).toBe(true);
  });

  it("an Omen printing lands on the Omen frame, its spell on the page", async () => {
    const printings = ((omenFixture as { printings?: Record<string, unknown> }).printings ?? omenFixture) as Record<string, unknown>;
    const { step, saved } = await remixPrinting(printings["tdm-21"]);
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ frame_style: { template: "omen" }, back_face: { title: "Remixed Omen", cost: "{1}{W}" } });
  });
});
