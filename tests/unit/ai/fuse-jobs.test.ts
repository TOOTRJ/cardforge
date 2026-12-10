import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "../scryfall/fixtures/fuse-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse, its AI PR (owner Q10–Q16 "as recommended", 2026-12-09),
// through the REAL fill job (plan + step), the REAL deck remix step and the
// REAL credit wrapper over stubbed Supabase, ledger, model and image calls —
// no generation is run:
//   • the Split kind's "Fuse" frame picked (Q10 (a)): briefed in print's
//     shape, linted and judged for each half's Fuse line, kept on the dress
//     where BOTH halves' colours are verified there — Oracle's text, the Fuse
//     line ending each half (Q11 (a)) — else on split, the line in each box,
//     the maker told, no redo (Q12 (a)); a half the AI wrote out of shape is
//     designed again once, then kept on split and told;
//   • "Surprise me" on a card already on the dress designs for it; the Split
//     frame picked on one is the maker's pick: split's prompt;
//   • a fill of the rules text on the dress keeps the half's Fuse line
//     (`fuse_text`), the receipt the text the creator receives;
//   • a printing's remix lands where its import lands, an own fuse card's
//     keeps the dress, and a new name never makes, unmakes or rewrites a Fuse
//     line — a step that would is failed before the art and refunded (Q14 (a)).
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

import { REMIX_FUSE_SHAPE_LOST, createCardFillJob, runNextJobStep } from "@/lib/ai/generation-jobs";
import { FUSE_JUDGE_RULE, FUSE_SHAPE_RULES } from "@/lib/ai/fuse-design";
import { layoutShapeRules } from "@/lib/ai/layout-design";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { createCardSchema } from "@/lib/validation/card";

const KEYS7 = ["w", "u", "b", "r", "g", "c", "m"];
const TICKED = FRAME_TEMPLATE_VALUES.flatMap((template) => KEYS7.map((k) => frameComboKey(template as FrameTemplate, k)));
/** Every combo but the dress's, with the dress in `colours` only. */
const dressIn = (colours: readonly string[]) => [...TICKED.filter((key) => !key.startsWith("fuse/")), ...colours.map((k) => frameComboKey("fuse", k))];

const half = (effect: string) => `${effect}\n${FUSE_LINE_TEXT}`;
const design = (over: Record<string, unknown> = {}) => ({
  title: "Kindle",
  cost: "{1}{R}",
  card_type: "instant",
  supertype: null,
  subtypes: [],
  rarity: "uncommon",
  color_identity: ["red", "white"],
  rules_text: half("Kindle deals 3 damage to any target."),
  flavor_text: null,
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  art_prompt: "A forge fire meeting a healing spring.",
  second_part: {
    title: "Quench",
    cost: "{W}",
    card_type: "instant",
    supertype: null,
    subtypes: [],
    rules_text: half("You gain 4 life."),
    power: null,
    toughness: null,
  },
  ...over,
});
const WANT_ALL = ["card_type", "color_identity", "title", "cost", "rules_text", "flavor_text", "art"];
const designCalls = () => s.calls.filter((call) => call.model === "test/design");
const judgeCalls = () => s.calls.filter((call) => call.model === "test/judge");
const plan = () => s.inserted.at(-1)?.plan as (Record<string, unknown> & { frame_template: string | null; frame_notice?: string; fields: Record<string, unknown> }) | undefined;

function job(kind: string, stored: Record<string, unknown>, stepKey: string, extra: Record<string, unknown> = {}) {
  s.stepKey = stepKey;
  s.job = { id: "job-1", owner_id: USER, kind, status: "generating", request: {}, deck_id: null, error: null, plan: stored, steps: [{ key: stepKey, label: "Card", status: "running" }], ...extra };
}

async function stepOf(stored: Record<string, unknown>) {
  job("card_fill", stored, "fill:0");
  expect((await runNextJobStep("job-1", "fill:0")).ok).toBe(true);
  return s.patched.at(-1)! as { status: string; fill?: Record<string, unknown> };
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
  s.identity.mockReset().mockResolvedValue({ title: "Spark", second_title: "Scorch", flavor_text: null, art_instruction: "A painted scene." });
  vi.restoreAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const fill = (frame: string, over: Record<string, unknown> = {}) =>
  createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: {}, frame: frame as FrameTemplate, layout: "split", ...over });

describe("the Split kind's Fuse frame picked (owner Q10 (a))", () => {
  it("briefed in print's shape, kept EXACTLY on the dress — each half in its own colour, Oracle's text, one picture in both windows", async () => {
    s.answers = [[design()]];
    const out = await fill("fuse");
    expect(out.ok).toBe(true);
    expect(designCalls()).toHaveLength(1);
    expect(designCalls()[0]!.prompt).toContain(FUSE_SHAPE_RULES);
    expect(designCalls()[0]!.prompt).not.toContain(layoutShapeRules("split"));
    expect(judgeCalls()).toHaveLength(0);
    expect(plan()!.frame_template).toBe("fuse");
    expect(plan()).not.toHaveProperty("frame_notice");
    expect(plan()!.fields).toMatchObject({
      rules_text: half("Kindle deals 3 damage to any target."),
      part_color: true,
      first_part_color: ["red"],
      back_face: { title: "Quench", card_type: "instant", cost: "{W}", rules_text: half("You gain 4 life."), color_identity: ["white"] },
    });
    expect(s.spend).not.toHaveBeenCalled();
    const step = await stepOf(plan()!);
    expect(step.status).toBe("done");
    expect(step.fill).toMatchObject({ frame_template: "fuse" });
    expect((step.fill!.back_face as Record<string, unknown>).art_url).toBe(step.fill!.art_url);
    expect(s.images).toBe(1);
    expect(s.spend.mock.calls.map((call) => [call[0], call[1]])).toEqual([[1, "fill_card"]]);
  });

  it("a half's colour the dress isn't published in: ONE design, on split with the Fuse line in each box, the maker told (Q12 (a))", async () => {
    s.verified = dressIn(["r", "m"]);
    s.answers = [[design()]];
    expect((await fill("fuse")).ok).toBe(true);
    expect(designCalls()).toHaveLength(1);
    expect(plan()!.frame_template).toBe("split");
    expect(plan()!.frame_notice).toBe("The Fuse frame isn't published in white yet, so it's on Split, its Fuse line printed in each half's box.");
    expect(plan()!.fields.rules_text).toBe(half("Kindle deals 3 damage to any target."));
    expect((plan()!.fields.back_face as Record<string, unknown>).rules_text).toBe(half("You gain 4 life."));
    // (The colours the dress is published in are what the designer was told.)
    expect(designCalls()[0]!.prompt).toContain("Each part's color must be red or multicolor");
    const step = await stepOf(plan()!);
    expect(step.fill).toMatchObject({ frame_template: "split", frame_notice: plan()!.frame_notice });
  });

  it("a half without its Fuse line: the lint names it, the judge is told to keep the lines — and the machine fix appends print's", async () => {
    const missing = design({ second_part: { ...design().second_part, rules_text: "You gain 4 life." } });
    s.answers = [[missing], [structuredClone(missing)]];
    expect((await fill("fuse")).ok).toBe(true);
    expect(judgeCalls()).toHaveLength(1);
    expect(judgeCalls()[0]!.system).toContain(FUSE_JUDGE_RULE);
    expect(judgeCalls()[0]!.prompt).toContain("second_part's rules_text must end with ONE line");
    expect(plan()!.frame_template).toBe("fuse");
    expect((plan()!.fields.back_face as Record<string, unknown>).rules_text).toBe(half("You gain 4 life."));
  });

  it("a line written another way or inside the effect is put into print's words before the lint — no judge call", async () => {
    s.answers = [[design({ rules_text: "Kindle deals 3 damage to any target. Fuse (Cast both.)" })]];
    expect((await fill("fuse")).ok).toBe(true);
    expect(judgeCalls()).toHaveLength(0);
    expect(plan()!.fields.rules_text).toBe(half("Kindle deals 3 damage to any target."));
  });

  it("a half with nothing but its Fuse line: designed again ONCE, told why; twice, REFUSED at plan time — never a credit for an effectless half on split (the #899 check, F4)", async () => {
    const empty = design({ second_part: { ...design().second_part, rules_text: FUSE_LINE_TEXT } });
    s.answers = [[empty], [structuredClone(empty)], [design()]];
    expect((await fill("fuse")).ok).toBe(true);
    expect(designCalls()).toHaveLength(2);
    expect(designCalls()[1]!.prompt).toContain("YOUR LAST DESIGN COULD NOT BE PUT ON THE FUSE FRAME: Its right half has no effect above its Fuse line.");
    expect(plan()!.frame_template).toBe("fuse");

    s.inserted = [];
    s.calls = [];
    s.answers = [[empty], [structuredClone(empty)], [empty], [structuredClone(empty)]];
    const out = await fill("fuse");
    expect(out).toMatchObject({
      ok: false,
      code: "frame_unfit",
      error: "Its right half has no effect above its Fuse line, so the AI's design can't go on the Fuse frame. Try again, or pick the Split frame. No credits were used.",
    });
    expect(designCalls()).toHaveLength(2);
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("halves of two card types: a warning the judge reads, never a refusal (Q13 (b))", async () => {
    const mixed = design({ second_part: { ...design().second_part, card_type: "sorcery" } });
    s.answers = [[mixed], [structuredClone(mixed)]];
    expect((await fill("fuse")).ok).toBe(true);
    expect(judgeCalls()[0]!.prompt).toContain("same card type");
    expect(plan()!.frame_template).toBe("fuse");
    expect((plan()!.fields.back_face as Record<string, unknown>).card_type).toBe("sorcery");
  });

  it("a kept rules text with no Fuse line: the bar would be empty — refused BEFORE any model call, nothing charged (F4)", async () => {
    const out = await fill("fuse", {
      want: ["card_type", "color_identity", "title", "cost", "art"],
      locked: { rules_text: "Kindle deals 3 damage to any target.", back_face: { rules_text: "You gain 4 life." } },
    });
    expect(out).toMatchObject({ ok: false, code: "frame_unfit", error: expect.stringContaining("The rules text you kept has no Fuse line for the Fuse frame's bar.") });
    expect(s.calls).toEqual([]);
    expect(s.inserted).toEqual([]);
  });

  it("a kept colour neither the dress nor split is published in: refused before any model call; one split has lands there, the maker told (F3, Q12 (a))", async () => {
    s.verified = dressIn(["r", "w"]).filter((key) => key !== "split/g");
    const green = await fill("fuse", { want: ["card_type", "title", "cost", "rules_text", "art"], locked: { color_identity: ["green"] } });
    expect(green).toMatchObject({ ok: false, code: "frame_unfit", error: expect.stringContaining("Neither the Fuse frame nor the Split frame is published in green yet.") });
    expect(s.calls).toEqual([]);
    const blue = design({ cost: "{1}{U}", color_identity: ["blue"], second_part: { ...design().second_part, cost: "{U}" } });
    s.answers = [[blue]];
    expect((await fill("fuse", { want: ["card_type", "title", "cost", "rules_text", "art"], locked: { color_identity: ["blue"] } })).ok).toBe(true);
    expect(plan()!.frame_template).toBe("split");
    expect(plan()!.frame_notice).toBe("The Fuse frame isn't published in blue yet, so it's on Split, its Fuse line printed in each half's box.");
  });

  it("…while a kept half with its Fuse line in the first half alone (the creator's Add Fuse) stays on the dress", async () => {
    s.answers = [[design()]];
    const out = await fill("fuse", {
      want: ["card_type", "color_identity", "title", "cost", "art"],
      locked: { rules_text: half("Kindle deals 3 damage to any target."), back_face: { rules_text: "You gain 4 life." } },
    });
    expect(out.ok).toBe(true);
    expect(plan()!.frame_template).toBe("fuse");
    expect(plan()!.fields).not.toHaveProperty("rules_text");
  });
});

describe("a split / aftermath skin's second window (the #899 check, F6)", () => {
  it("a fill kept on the MH2 sketch aftermath shows its one picture in both windows, as aftermath does", async () => {
    const red = {
      title: "Cleave",
      cost: "{2}{R}",
      card_type: "sorcery",
      supertype: null,
      subtypes: [],
      rarity: "uncommon",
      color_identity: ["red"],
      rules_text: "Cleave deals 4 damage to target creature.",
      flavor_text: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      art_prompt: "A cleft hillside.",
      second_part: { title: "Cinderfall", cost: "{3}{R}", card_type: "sorcery", supertype: null, subtypes: [], rules_text: "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nCinderfall deals 2 damage to each creature.", power: null, toughness: null },
    };
    s.answers = [[red]];
    const out = await createCardFillJob({ want: WANT_ALL as never, locked: {}, steer: {}, frame: "aftermath", layout: "aftermath", layoutSkin: "mh2sketchaftermath" });
    expect(out.ok).toBe(true);
    expect(plan()!.frame_template).toBe("mh2sketchaftermath");
    const step = await stepOf(plan()!);
    expect((step.fill!.back_face as Record<string, unknown>).art_url).toBe(step.fill!.art_url);
  });
});

describe("Surprise me and the Split pick on a card already on the dress", () => {
  it("Surprise me on a card on the dress: designed for it, kept there", async () => {
    s.answers = [[design()]];
    expect((await fill("random", { layoutSkin: "fuse" })).ok).toBe(true);
    expect(designCalls()[0]!.prompt).toContain(FUSE_SHAPE_RULES);
    expect(plan()!.frame_template).toBe("fuse");
  });

  it("Split picked on a card on the dress: split's prompt, the split frame, nothing said", async () => {
    const split = design({ rules_text: "Kindle deals 3 damage to any target.", second_part: { ...design().second_part, rules_text: "You gain 4 life." } });
    s.answers = [[split]];
    expect((await fill("split", { layoutSkin: "fuse" })).ok).toBe(true);
    expect(designCalls()[0]!.prompt).toContain(layoutShapeRules("split"));
    expect(designCalls()[0]!.prompt).not.toContain(FUSE_SHAPE_RULES);
    expect(plan()!.frame_template).toBe("split");
    expect(plan()).not.toHaveProperty("frame_notice");
  });

  it("…even where the maker KEPT a text with its Fuse lines: the Split pick is theirs", async () => {
    s.answers = [[design()]];
    const out = await fill("split", {
      layoutSkin: "fuse",
      want: ["card_type", "color_identity", "title", "cost", "art"],
      locked: { rules_text: half("Kindle deals 3 damage to any target."), back_face: { rules_text: half("You gain 4 life.") } },
    });
    expect(out.ok).toBe(true);
    expect(plan()!.frame_template).toBe("split");
  });
});

describe("a fill of the rules text on the dress keeps the half's Fuse line (`fuse_text`)", () => {
  const LOCKED = { card_type: "instant" as const, title: "Kindle", cost: "{1}{R}", color_identity: ["red" as const] };

  it("the card's own line as typed, the effect above it — the receipt the text the creator receives", async () => {
    s.answers = [[design({ rules_text: half("Kindle deals 4 damage to target creature.") })]];
    const out = await createCardFillJob({ want: ["rules_text"] as never, locked: { ...LOCKED, fuse_text: "Old effect.\nFuse (Cast both.)" }, steer: {} });
    expect(out.ok).toBe(true);
    expect(designCalls()[0]!.prompt).toContain("LEFT HALF of a FUSE split card");
    expect(designCalls()[0]!.prompt).toContain('The card keeps its own Fuse line ("Fuse (Cast both.)")');
    expect(plan()!.fields.rules_text).toBe("Kindle deals 4 damage to target creature.\nFuse (Cast both.)");
  });

  it("a half with none: print's line — the bar never empties", async () => {
    s.answers = [[design({ rules_text: "Kindle deals 4 damage to target creature." })]];
    expect((await createCardFillJob({ want: ["rules_text"] as never, locked: { ...LOCKED, fuse_text: "" }, steer: {} })).ok).toBe(true);
    expect(plan()!.fields.rules_text).toBe(half("Kindle deals 4 damage to target creature."));
  });
});

describe("the deck remix of a fuse card (owner Q14 (a))", () => {
  const printings = (fixture as { printings: Record<string, unknown> }).printings;

  it("CMR #456 Wear // Tear lands where its import lands — the dress with both halves' colours ticked, Oracle's text in both halves", async () => {
    s.verified = dressIn(["r", "w"]);
    const printing = scryfallCardSchema.parse(structuredClone(printings["cmr-456"]));
    s.printing = printing;
    const stored = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: printing.name, card_id: null, scryfall_id: printing.id }] };
    job("deck_remix", stored, "remix:0", { deck_id: "44444444-4444-4444-8444-444444444444" });
    expect((await runNextJobStep("job-1", "remix:0")).ok).toBe(true);
    expect(s.patched.at(-1)!.status).toBe("done");
    const saved = s.created.at(-1)!;
    expect(saved.frame_style).toMatchObject({ template: "fuse", firstPartColor: ["red"] });
    expect(saved.rules_text).toBe(half("Destroy target artifact."));
    expect((saved.back_face as Record<string, unknown>).rules_text).toBe(half("Destroy target enchantment."));
    expect(createCardSchema.safeParse(saved).success).toBe(true);
  });

  const row = (title: string, over: Record<string, unknown> = {}) => ({
    id: SOURCE_ID,
    title,
    cost: "{1}{R}",
    card_type: "instant",
    supertype: null,
    subtypes: [],
    rarity: "uncommon",
    color_identity: ["multicolor"],
    rules_text: half(`${title} deals 3 damage to any target.`),
    flavor_text: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    art_url: null,
    back_face: { title: "Quench", cost: "{W}", card_type: "instant", supertype: null, subtypes: [], rules_text: half("You gain 4 life."), color_identity: ["white"] },
    face_content: null,
    frame_style: { template: "fuse", partColor: true, firstPartColor: ["red"] },
    ...over,
  });
  async function remix(source: Record<string, unknown>) {
    s.source = source;
    const stored = { deck_title: "Deck", style: "watercolour", theme: null, skipped: 0, entries: [{ board: "main", quantity: 1, name: source.title, card_id: SOURCE_ID, scryfall_id: null }] };
    job("deck_remix", stored, "remix:0", { deck_id: "44444444-4444-4444-8444-444444444444" });
    expect((await runNextJobStep("job-1", s.stepKey)).ok).toBe(true);
    return { step: s.patched.at(-1)!, saved: s.created.at(-1) };
  }

  it("an own fuse card keeps the dress; the new names follow into its effects, never its Fuse lines", async () => {
    const { step, saved } = await remix(row("Fuse"));
    expect(step.status).toBe("done");
    expect(saved).toMatchObject({ title: "Spark", frame_style: { template: "fuse" } });
    expect(saved!.rules_text).toBe(half("Spark deals 3 damage to any target."));
    expect((saved!.back_face as Record<string, unknown>).rules_text).toBe(half("You gain 4 life."));
  });

  it("a new name that would make a Fuse line fails the step before the art — refunded once", async () => {
    s.identity.mockResolvedValue({ title: "Fuse", second_title: "Scorch", flavor_text: null, art_instruction: "A painted scene." });
    const { step, saved } = await remix(row("Kindle", { rules_text: `Kindle deals 3 damage to any target.\nKindle\n${FUSE_LINE_TEXT}` }));
    expect(step).toMatchObject({ status: "failed", error: REMIX_FUSE_SHAPE_LOST, spend_ref: null });
    expect(saved).toBeUndefined();
    expect(s.images).toBe(0);
    expect(s.refund).toHaveBeenCalledTimes(1);
  });
});
