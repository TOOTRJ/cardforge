import { beforeEach, describe, expect, it, vi } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { LAYOUT_DESIGNS, SAGA, SPLIT, WANT_ALL } from "./fixtures/layout-designs";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";

// ---------------------------------------------------------------------------
// Sagas and two-part cards from the AI dialog (PR 2), driven through the
// REAL fill job (plan + step) and the REAL credit wrapper over stubbed
// Supabase, ledger helpers, model and image calls — design → plan → step →
// what the creator is handed, for every kind:
//
//   - the design is made for the kind's one frame (the brief names its shape)
//     and kept there; a design that can't be saved there is redone once with
//     why, then refused at PLAN time (no job, nothing reserved);
//   - a saga's rows come back as its rules text; a two-part card's second
//     part as the creator's back_face fields, only those its frame draws;
//   - each part in its own colour where the frame draws it (on where both
//     colours are verified, off where not); color_identity the WHOLE card's
//     on a split / aftermath card (M2), the CREATURE's on a page kind —
//     adventure, Prepare, Omen (owner 2026-12-06): its spell's page its own;
//   - ONE picture, one credit.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";

const s = vi.hoisted(() => ({
  verified: [] as string[],
  inserted: [] as Record<string, unknown>[],
  patched: [] as Record<string, unknown>[],
  spend: vi.fn(),
  refund: vi.fn(),
  job: null as unknown as Record<string, unknown>,
  answers: [] as unknown[][],
  prompts: [] as string[],
  imagePrompts: [] as string[][],
  imageCalls: 0,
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
        maybeSingle: async () => (table === "ai_generation_jobs" ? { data: s.job, error: null } : { data: null, error: null }),
        then: (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null }),
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "claim_job_step") return { data: { job: s.job, step_key: "fill:0" }, error: null };
      if (name === "patch_job_step") {
        s.patched.push(args.p_patch as Record<string, unknown>);
        return { data: s.job, error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
  }),
}));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: async () => s.verified }));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: async (args: { prompt: string }) => {
    s.prompts.push(args.prompt);
    return { object: { cards: s.answers.shift() ?? [] } };
  },
}));
vi.mock("@/lib/ai/provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/provider")>()),
  designModel: () => "test/design",
  judgeModel: () => "test/judge",
}));
vi.mock("@/lib/ai/image-gen", async (importOriginal) => {
  const image = async (prompts: string[]) => {
    s.imageCalls += 1;
    s.imagePrompts.push(prompts);
    return { ok: true, bytes: new Uint8Array([1, 2, 3]), contentType: "image/png", promptIndex: 0 };
  };
  return {
    ...(await importOriginal<typeof import("@/lib/ai/image-gen")>()),
    generatePlainImage: image,
    generateImageWithFallbacks: image,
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

import { createCardFillJob, runNextJobStep } from "@/lib/ai/generation-jobs";
import { LAYOUT_TEMPLATE, sagaReminder, type AiLayoutKind } from "@/lib/ai/layout-design";
import { frameArtBrief } from "@/lib/ai/frame-art-brief";

const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = FRAME_TEMPLATE_VALUES.flatMap((template) => COLOURS.map((colour) => frameComboKey(template as FrameTemplate, colour)));
const designPrompts = () => s.prompts.filter((prompt) => prompt.includes("Fresh design #"));
const plan = () => s.inserted.at(-1)!.plan as Record<string, unknown> & { fields: Record<string, unknown>; frame_template: string | null; art_brief?: string };

beforeEach(() => {
  s.verified = EVERY;
  s.inserted = [];
  s.patched = [];
  s.answers = [];
  s.prompts = [];
  s.imagePrompts = [];
  s.imageCalls = 0;
  s.spend.mockReset().mockResolvedValue({ ok: true, balance: 4, charged: true });
  s.refund.mockReset().mockResolvedValue(true);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const fill = (layout: AiLayoutKind, over: Record<string, unknown> = {}) =>
  createCardFillJob({
    want: WANT_ALL as never,
    locked: {},
    steer: {},
    frame: LAYOUT_TEMPLATE[layout],
    layout,
    ...over,
  });

async function stepOf(stored: Record<string, unknown>) {
  s.job = { id: "job-1", owner_id: USER, kind: "card_fill", status: "generating", request: {}, deck_id: null, error: null, plan: stored, steps: [{ key: "fill:0", label: "Card", status: "running" }] };
  const result = await runNextJobStep("job-1", "fill:0");
  expect(result.ok).toBe(true);
  return s.patched.at(-1)! as { status: string; fill?: Record<string, unknown>; spend_ref?: string };
}

/** What the creator is handed for each kind, the art aside. */
const HANDED: Record<AiLayoutKind, Record<string, unknown>> = {
  saga: {
    card_type: "enchantment",
    subtypes: ["Saga"],
    color_identity: ["green"],
    rules_text: `${sagaReminder(3)}\nI — Draw a card.\nII, III — Create a 2/2 green Bear creature token.`,
    frame_template: "saga",
  },
  adventure: {
    card_type: "creature",
    power: "4",
    toughness: "4",
    frame_template: "adventure",
    back_face: { card_type: "instant", supertype: null, subtypes: ["Adventure"], title: "Stomp Through", cost: "{1}{G}", rules_text: "Target creature you control gets +2/+2 until end of turn.", color_identity: ["green"] },
    part_color: true,
  },
  prepare: {
    card_type: "creature",
    frame_template: "prepare",
    back_face: { card_type: "sorcery", supertype: null, subtypes: [], title: "Gentle Recall", cost: "{W}", rules_text: "You gain 3 life.", color_identity: ["white"] },
    part_color: true,
  },
  // The Omen (TODO 4.27): the spell on its page, "— Omen", in its own
  // colour where the frame draws it.
  omen: {
    card_type: "creature",
    power: "4",
    toughness: "4",
    frame_template: "omen",
    back_face: {
      card_type: "sorcery",
      supertype: null,
      subtypes: ["Omen"],
      title: "Call of the Grove",
      cost: "{1}{G}",
      rules_text: "Create a 3/3 green Beast creature token. (Then shuffle this card into its owner's library.)",
      color_identity: ["green"],
    },
    part_color: true,
  },
  // The prototype (TODO 4.7, the frame's AI PR): its Prototype line in its
  // one rules text, no second part, on the Prototype frame in its colour.
  prototype: {
    card_type: "creature",
    supertype: "Artifact",
    cost: "{6}",
    color_identity: ["white"],
    power: "5",
    toughness: "5",
    rules_text: LAYOUT_DESIGNS.prototype.rules_text,
    frame_template: "prototype",
  },
  // The leveler (TODO 4.5e, PR 2): its levels in its one rules text, no
  // second part, on the leveler frame.
  leveler: {
    card_type: "creature",
    power: "1",
    toughness: "2",
    rules_text: LAYOUT_DESIGNS.leveler.rules_text,
    frame_template: "m15leveler",
  },
  split: {
    card_type: "instant",
    // The WHOLE card's colour (M2) — the first half's own is frame data.
    color_identity: ["red", "blue", "multicolor"],
    frame_template: "split",
    back_face: { card_type: "instant", supertype: null, subtypes: [], title: "Frostbind", cost: "{1}{U}", rules_text: "Tap target permanent. Draw a card.", color_identity: ["blue"] },
    part_color: true,
    first_part_color: ["red"],
  },
  aftermath: {
    card_type: "sorcery",
    color_identity: ["red", "green", "multicolor"],
    frame_template: "aftermath",
    back_face: {
      card_type: "sorcery",
      title: "Regrowth Rite",
      cost: "{3}{G}",
      rules_text: "Aftermath (Cast this spell only from your graveyard. Then exile it.)\nCreate two 2/2 green Wolf creature tokens.",
      color_identity: ["green"],
    },
    part_color: true,
    first_part_color: ["red"],
  },
  // The Room (Room PR 2c): ONE enchantment, "Enchantment — Room", the whole
  // card's colour (M2), each door in its own colour; the right door the
  // left door's type, as the import lands it (its title, cost and rules are
  // the model's), no P/T, no picture of its own.
  room: {
    card_type: "enchantment",
    supertype: null,
    subtypes: ["Room"],
    color_identity: ["white", "blue", "multicolor"],
    power: null,
    toughness: null,
    frame_template: "room",
    back_face: {
      card_type: "enchantment",
      supertype: null,
      subtypes: ["Room"],
      title: "Hall of Portraits",
      cost: "{3}{U}",
      rules_text: "When you unlock this door, draw two cards.",
      color_identity: ["blue"],
    },
    part_color: true,
    first_part_color: ["white"],
  },
  flip: {
    card_type: "creature",
    supertype: "Legendary",
    frame_template: "flip",
    // No cost (a flipped side has none), its own P/T.
    back_face: { card_type: "creature", supertype: "Legendary", subtypes: ["Human", "Wizard"], title: "Ashen Pyromancer", rules_text: expect.stringContaining("Ashen Pyromancer deals 1 damage"), power: "3", toughness: "3" },
  },
};

describe("design → plan → step → what the creator is handed, per kind", () => {
  it.each(Object.keys(HANDED) as AiLayoutKind[])("%s", async (kind) => {
    s.answers = [[structuredClone(LAYOUT_DESIGNS[kind])]];
    const out = await fill(kind);
    expect(out.ok).toBe(true);
    // ONE design, briefed with the kind's frame and shape; the schema's
    // extra field is asked for by name.
    expect(designPrompts()).toHaveLength(1);
    expect(designPrompts()[0]).toContain("FRAME (the maker picked it — design the card FOR it)");
    expect(designPrompts()[0]).toContain(
      kind === "saga" ? "Write `saga`" : kind === "leveler" ? "It is a LEVELER" : kind === "prototype" ? "It is a PROTOTYPE creature" : "Write `second_part`",
    );
    expect(plan().frame_template).toBe(LAYOUT_TEMPLATE[kind]);
    // (No brief at all where the frame has no direction of its own — the
    // leveler's window is M15's.)
    expect(plan().art_brief ?? "").toBe(frameArtBrief(LAYOUT_TEMPLATE[kind]));
    expect(s.spend).not.toHaveBeenCalled();
    // The one step: one picture, one credit.
    const step = await stepOf(plan());
    expect(step.status).toBe("done");
    expect(step.fill).toMatchObject(HANDED[kind]);
    expect(step.fill!.art_url).toMatch(/card-art/);
    expect(s.imageCalls).toBe(1);
    expect(s.spend.mock.calls.map((call) => [call[0], call[1]])).toEqual([[1, "fill_card"]]);
    expect(s.refund).not.toHaveBeenCalled();
    // A second part never carries a field its frame never draws.
    const back = (step.fill!.back_face ?? {}) as Record<string, unknown>;
    for (const key of ["flavor_text", "artist_credit", "loyalty", "defense"]) expect(back, `${kind} ${key}`).not.toHaveProperty(key);
    // A split / aftermath half's own window shows the SAME stored picture
    // (owner 2026-10-28) — painted once, one credit; no other part gets one.
    if (kind === "split" || kind === "aftermath") expect(back.art_url).toBe(step.fill!.art_url);
    else expect(back, `${kind} art_url`).not.toHaveProperty("art_url");
    if (kind !== "flip") {
      expect(back).not.toHaveProperty("power");
      expect(back).not.toHaveProperty("toughness");
    } else {
      expect(back).not.toHaveProperty("cost");
    }
    if (kind === "saga" || kind === "leveler" || kind === "prototype") expect(step.fill).not.toHaveProperty("back_face");
  });

  it("the art is the card's one picture, with the frame's direction", async () => {
    s.answers = [[structuredClone(SPLIT)]];
    await fill("split");
    const step = await stepOf(plan());
    expect(s.imagePrompts[0]![0]).toContain("ONE picture shown in BOTH halves' windows");
    // Painted ONCE and stored once; the same URL in both windows.
    expect(s.imageCalls).toBe(1);
    expect((step.fill!.back_face as Record<string, unknown>).art_url).toBe(step.fill!.art_url);
  });

  // TODO 4.27b: the card's Variations skin of the frame (the extended-art
  // Prepare dress) is kept where the filled card fits there — never moved
  // back to `prepare` without a word.
  it("a card on the extended-art Prepare dress is planned and handed back on it, where it is verified", async () => {
    s.answers = [[structuredClone(LAYOUT_DESIGNS.prepare)]];
    expect((await fill("prepare", { layoutSkin: "extendedartprepare" })).ok).toBe(true);
    expect(plan().frame_template).toBe("extendedartprepare");
    expect(plan().art_face).toMatchObject({ template: "extendedartprepare" });
    expect(plan().art_brief).toBe(frameArtBrief("prepare"));
    const step = await stepOf(plan());
    expect(step.fill).toMatchObject({ frame_template: "extendedartprepare" });
  });

  it("…and on the Prepare frame where the dress isn't verified in the card's colour (one design, no refusal)", async () => {
    s.verified = EVERY.filter((key) => !key.startsWith("extendedartprepare/"));
    s.answers = [[structuredClone(LAYOUT_DESIGNS.prepare)]];
    expect((await fill("prepare", { layoutSkin: "extendedartprepare" })).ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(plan().frame_template).toBe("prepare");
  });

  // Room PR 2c: the borderless Room is a PICK — never a landing — but a
  // card already on it keeps it where the filled card fits there, as the
  // extended-art Prepare dress.
  it("a card on the borderless Room is planned and handed back on it, where it is verified", async () => {
    s.answers = [[structuredClone(LAYOUT_DESIGNS.room)]];
    expect((await fill("room", { layoutSkin: "m15borderlessroom" })).ok).toBe(true);
    expect(plan().frame_template).toBe("m15borderlessroom");
    expect(plan().fields).toMatchObject({ part_color: true, first_part_color: ["white"], back_face: { color_identity: ["blue"] } });
    const step = await stepOf(plan());
    expect(step.fill).toMatchObject({ frame_template: "m15borderlessroom" });
  });

  it("…and on the bordered Room where the borderless one isn't verified in the card's colour (one design, no refusal)", async () => {
    s.verified = EVERY.filter((key) => !key.startsWith("m15borderlessroom/"));
    s.answers = [[structuredClone(LAYOUT_DESIGNS.room)]];
    expect((await fill("room", { layoutSkin: "m15borderlessroom" })).ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(plan().frame_template).toBe("room");
  });

  it("a fill that doesn't paint leaves the second half's window as it is", async () => {
    s.answers = [[structuredClone(SPLIT)]];
    await fill("split", { want: WANT_ALL.filter((field) => field !== "art") });
    const step = await stepOf(plan());
    expect(step.fill!.back_face).not.toHaveProperty("art_url");
    expect(s.imageCalls).toBe(0);
  });
});

describe("the fit, at plan time — nothing reserved before it", () => {
  it("a design that can't be saved on the frame is redone ONCE, told why", async () => {
    const broken = { ...structuredClone(SPLIT), second_part: null };
    s.answers = [[broken], [], [structuredClone(SPLIT)]];
    const out = await fill("split");
    expect(out.ok).toBe(true);
    expect(designPrompts()).toHaveLength(2);
    expect(designPrompts()[1]).toContain("YOUR LAST DESIGN COULD NOT BE PUT ON THIS FRAME: A two-part card needs its second_part.");
    expect((plan().fields.back_face as Record<string, unknown>).title).toBe("Frostbind");
  });

  it("twice: refused with frame_unfit — no job, nothing reserved, and it says so", async () => {
    const broken = { ...structuredClone(SPLIT), second_part: null };
    s.answers = [[broken], [], [structuredClone(broken)], []];
    const out = await fill("split");
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(!out.ok && out.error).toContain("No credits were used.");
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a saga whose rows the judge can't mend is repaired by the autofix (renumbered, never invented) and kept", async () => {
    const offset = { ...structuredClone(SAGA), saga: { intro: null, chapters: [{ numerals: [2], text: "Draw a card." }, { numerals: [3, 4], text: "Create a 2/2 green Bear creature token." }] } };
    s.answers = [[offset], []];
    const out = await fill("saga");
    expect(out.ok).toBe(true);
    expect(plan().fields.rules_text).toBe(`${sagaReminder(3)}\nI — Draw a card.\nII, III — Create a 2/2 green Bear creature token.`);
  });

  it("a saga keeping a rules text with no chapters is refused before any model call", async () => {
    const out = await fill("saga", { want: ["card_type", "title", "art"], locked: { rules_text: "Draw a card." } });
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(s.prompts).toEqual([]);
  });

  it("a second part's colour not verified on the frame: the look OFF, the card's whole colour — never a refusal", async () => {
    s.verified = EVERY.filter((key) => key !== "split/u");
    s.answers = [[structuredClone(SPLIT)]];
    const out = await fill("split");
    expect(out.ok).toBe(true);
    expect(plan().fields).toMatchObject({ part_color: false, back_face: { color_identity: [] } });
    expect(plan().fields).not.toHaveProperty("first_part_color");
  });

  it("a free colour is held to the colours the frame is published in", async () => {
    s.verified = [...EVERY.filter((key) => !key.startsWith("saga/")), "saga/g"];
    s.answers = [[structuredClone(SAGA)]];
    await fill("saga");
    expect(designPrompts()[0]).toContain("Its color must be green");
    expect(designPrompts()[0]).toContain("color: green.");
  });

  it("a kept colour that doesn't cover the second part: redone, then refused", async () => {
    // (A clean design: no judge call between the two.)
    s.answers = [[structuredClone(SPLIT)], [structuredClone(SPLIT)]];
    const out = await fill("split", { want: ["card_type", "title", "cost", "rules_text", "art"], locked: { color_identity: ["red"] } });
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(s.inserted).toEqual([]);
  });
});

// The #636 check's four plan / fill disagreements, each as it was probed.
describe("the plan judges the card the fill makes (the #636 check)", () => {
  it("a KEPT gold colour (the creator's two-colour card) is no refusal: one design, the parts' own colours on", async () => {
    s.answers = [[structuredClone(SPLIT)]];
    const out = await fill("split", { want: ["card_type", "title", "cost", "rules_text", "art"], locked: { color_identity: ["multicolor"] } });
    expect(out.ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(plan().fields).toMatchObject({ part_color: true, first_part_color: ["red"], back_face: { color_identity: ["blue"] } });
    expect(plan().fields).not.toHaveProperty("color_identity");
  });

  it("a new card's default stats, kept, are no saga's: no refusal, and the designer is never told to keep a 1/1", async () => {
    s.answers = [[structuredClone(SAGA)]];
    const out = await fill("saga", { want: ["card_type", "color_identity", "title", "cost", "rules_text", "art"], locked: { power: "1", toughness: "1" } });
    expect(out.ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(designPrompts()[0]).not.toContain("stats 1/1");
  });

  it("Title and Cost unticked on a card with no second part yet: the AI writes the half's name and cost — the very part the fit judged", async () => {
    s.answers = [[structuredClone(SPLIT)]];
    const out = await fill("split", { want: ["card_type", "color_identity", "rules_text", "art"] });
    expect(out.ok).toBe(true);
    const back = plan().fields.back_face as Record<string, unknown>;
    expect(back).toMatchObject({ title: "Frostbind", cost: "{1}{U}", color_identity: ["blue"] });
    // …while the front's own unticked title and cost stay the maker's.
    expect(plan().fields).not.toHaveProperty("title");
    expect(plan().fields).not.toHaveProperty("cost");
  });

  it("a kept colour the frame isn't published in, or a kept saga text that is no saga's: refused before any model call, in its own words", async () => {
    s.verified = [...EVERY.filter((key) => !key.startsWith("saga/")), "saga/g"];
    const colour = await fill("saga", { want: ["card_type", "title", "rules_text", "art"], locked: { color_identity: ["red"] } });
    expect(colour).toMatchObject({ ok: false, code: "frame_unfit", error: expect.stringContaining("isn't published in red yet") });
    const rows = await fill("saga", { want: ["card_type", "title", "art"], locked: { rules_text: "I — Draw a card.\nIII — Scry 2." } });
    expect(rows).toMatchObject({ ok: false, code: "frame_unfit", error: expect.stringContaining("Tick Rules text so the AI writes them") });
    expect(!rows.ok && rows.error).not.toContain("Surprise me");
    expect(s.prompts).toEqual([]);
    expect(s.inserted).toEqual([]);
  });
});

describe("what the maker keeps", () => {
  it("the second part's kept fields are pinned for the designer and never written back", async () => {
    s.answers = [[structuredClone(SPLIT)]];
    const out = await fill("split", {
      want: ["card_type", "color_identity", "cost", "rules_text"],
      locked: { title: "Emberlash", back_face: { title: "Frostbind" } },
    });
    expect(out.ok).toBe(true);
    expect(designPrompts()[0]).toContain('Its second part already exists in part. Keep these EXACTLY as given in second_part, verbatim: title "Frostbind".');
    const back = plan().fields.back_face as Record<string, unknown>;
    expect(back).not.toHaveProperty("title");
    expect(back).toMatchObject({ cost: "{1}{U}", rules_text: "Tap target permanent. Draw a card." });
  });

  it("a one-faced fill asks for what it always did: no layout field, no layout words", async () => {
    s.answers = [[{ ...structuredClone(LAYOUT_DESIGNS.adventure), second_part: undefined }]];
    const out = await createCardFillJob({ want: ["card_type", "title"] as never, locked: {}, steer: { card_type: "creature" }, frame: "m15", designKind: "creature" });
    expect(out.ok).toBe(true);
    expect(designPrompts()[0]).not.toContain("second_part");
    expect(plan().fields).not.toHaveProperty("back_face");
    expect(plan().fields).not.toHaveProperty("part_color");
  });
});

// Room PR 2c: a Room, planned — the shape print gives it, judged before
// anything is reserved.
describe("a Room, planned", () => {
  it("the designer is told print's shape: two doors, one type line, the reminder never in a door", async () => {
    s.answers = [[structuredClone(LAYOUT_DESIGNS.room)]];
    expect((await fill("room")).ok).toBe(true);
    const prompt = designPrompts()[0]!;
    expect(prompt).toContain("It is a ROOM card");
    expect(prompt).toContain('subtypes ["Room"]');
    expect(prompt).toContain("Never write the unlock reminder");
  });

  it("the unlock reminder a door was written with is taken out of BOTH doors — the frame prints it once", async () => {
    const reminder = "(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)";
    const design = structuredClone(LAYOUT_DESIGNS.room);
    design.rules_text = `${design.rules_text}\n${reminder}`;
    design.second_part = { ...design.second_part!, rules_text: `${design.second_part!.rules_text}\n${reminder}` };
    s.answers = [[design]];
    expect((await fill("room")).ok).toBe(true);
    expect(plan().fields.rules_text).toBe(LAYOUT_DESIGNS.room.rules_text);
    expect((plan().fields.back_face as Record<string, unknown>).rules_text).toBe("When you unlock this door, draw two cards.");
  });

  it("a door's colour not verified on the frame: the look OFF, the card's whole colour — never a refusal", async () => {
    s.verified = EVERY.filter((key) => key !== "room/u");
    s.answers = [[structuredClone(LAYOUT_DESIGNS.room)]];
    expect((await fill("room")).ok).toBe(true);
    expect(plan().fields).toMatchObject({ color_identity: ["white", "blue", "multicolor"], part_color: false, back_face: { color_identity: [] } });
    expect(plan().fields).not.toHaveProperty("first_part_color");
  });

  it("a creature written for a Room is put back into print's shape by the machine: an enchantment, no stats, its Room subtype", async () => {
    const creature = { ...structuredClone(LAYOUT_DESIGNS.room), card_type: "creature", subtypes: ["Spirit"], power: "2", toughness: "2" };
    s.answers = [[creature], []];
    expect((await fill("room")).ok).toBe(true);
    expect(plan().fields).toMatchObject({ card_type: "enchantment", subtypes: ["Room", "Spirit"], power: null, toughness: null });
    expect(plan().fields.back_face).toMatchObject({ card_type: "enchantment", subtypes: ["Room", "Spirit"] });
  });

  it("a Room with no right door twice is refused with frame_unfit — no job, nothing reserved", async () => {
    const broken = { ...structuredClone(LAYOUT_DESIGNS.room), second_part: null };
    s.answers = [[broken], [], [structuredClone(broken)], []];
    const out = await fill("room");
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(!out.ok && out.error).toContain("No credits were used.");
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a kept colour that doesn't cover the right door: redone, then refused", async () => {
    s.answers = [[structuredClone(LAYOUT_DESIGNS.room)], [structuredClone(LAYOUT_DESIGNS.room)]];
    const out = await fill("room", { want: ["card_type", "title", "cost", "rules_text", "art"], locked: { color_identity: ["white"] } });
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(s.inserted).toEqual([]);
  });

  it("the right door's rules text the maker KEEPS is theirs: pinned, never written back — the reminder in it is theirs to keep", async () => {
    const kept = "Draw a card. (You may cast either half.)";
    s.answers = [[{ ...structuredClone(LAYOUT_DESIGNS.room), second_part: { ...LAYOUT_DESIGNS.room.second_part!, rules_text: kept } }]];
    const out = await fill("room", {
      want: ["card_type", "color_identity", "title", "cost", "art"],
      locked: { rules_text: "When you unlock this door, scry 2.", back_face: { rules_text: kept } },
    });
    expect(out.ok).toBe(true);
    const back = plan().fields.back_face as Record<string, unknown>;
    expect(back).not.toHaveProperty("rules_text");
    expect(back).toMatchObject({ card_type: "enchantment", subtypes: ["Room"], title: "Hall of Portraits", cost: "{3}{U}" });
  });
});

// TODO 4.5e, PR 2: the leveler's fills, planned.
describe("a leveler, planned", () => {
  it("a design whose levels the judge and the machine can't mend twice is refused with frame_unfit — no job, nothing reserved", async () => {
    const broken = { ...structuredClone(LAYOUT_DESIGNS.leveler), rules_text: "Flying" };
    s.answers = [[broken], [], [structuredClone(broken)], []];
    const out = await fill("leveler");
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(designPrompts()[1]).toContain("YOUR LAST DESIGN COULD NOT BE PUT ON THIS FRAME: A leveler's text opens with its Level up line");
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a per-field fill of a leveler card's rules text keeps its levels (the plain fill, its kind kept)", async () => {
    const current = LAYOUT_DESIGNS.leveler.rules_text.replace("LEVEL 1-3\n2/3", "LEVEL 2-3\n4/4").replace("LEVEL 4+\n3/4", "LEVEL 4+\n5/5");
    s.answers = [[structuredClone(LAYOUT_DESIGNS.leveler)]];
    const out = await createCardFillJob({
      want: ["rules_text"] as never,
      locked: { title: "Tidewatch Initiate", card_type: "creature", cost: "{1}{U}", color_identity: ["blue"], power: "1", toughness: "2", leveler_text: current },
      steer: {},
    });
    expect(out.ok).toBe(true);
    expect(plan().fields.rules_text).toBe(current);
  });

  it("a card whose own levels are odd (a third LEVEL line) is refused before the AI is asked: LEVELER_TEXT_UNFIT, no job, nothing reserved (#861 round 2)", async () => {
    const current = `${LAYOUT_DESIGNS.leveler.rules_text}\nLEVEL 7+\n5/5\nTrample`;
    s.answers = [[structuredClone(LAYOUT_DESIGNS.leveler)]];
    const out = await createCardFillJob({
      want: ["rules_text", "flavor_text"] as never,
      locked: { title: "Tidewatch Initiate", card_type: "creature", cost: "{1}{U}", color_identity: ["blue"], power: "1", toughness: "2", leveler_text: current },
      steer: {},
    });
    expect(out).toMatchObject({ ok: false, code: "LEVELER_TEXT_UNFIT" });
    expect(!out.ok && out.error).toBe(
      "Fix this card's levels first: it has 3 LEVEL lines, and a leveler has two. The AI keeps a leveler's LEVEL and power/toughness lines exactly as they are, so it won't guess at them. Nothing was applied and nothing was charged.",
    );
    expect(s.prompts).toEqual([]);
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("…and one that comes back out of the leveler's shape is refused at plan time: LEVELER_TEXT_UNFIT, no job, nothing reserved", async () => {
    s.answers = [[{ ...structuredClone(LAYOUT_DESIGNS.leveler), rules_text: "Flying, vigilance" }], []];
    const out = await createCardFillJob({
      want: ["rules_text"] as never,
      locked: { title: "Tidewatch Initiate", card_type: "creature", cost: "{1}{U}", color_identity: ["blue"], power: "1", toughness: "2", leveler_text: "" },
      steer: {},
    });
    expect(out).toMatchObject({ ok: false, code: "LEVELER_TEXT_UNFIT" });
    expect(!out.ok && out.error).toContain("nothing was charged");
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });
});

// TODO 4.7, the Prototype frame's AI PR: the prototype's fills, planned.
describe("a prototype, planned", () => {
  const SHAPED = LAYOUT_DESIGNS.prototype.rules_text;
  const locked = { title: "Bastion Sentry", card_type: "creature", supertype: "Artifact", cost: "{6}", color_identity: ["white"], power: "5", toughness: "5" };

  it("a design whose Prototype line is misspelt, out of place and of another colour is put right before the lint: one design, no judge, on the frame", async () => {
    const loose = { ...structuredClone(LAYOUT_DESIGNS.prototype), rules_text: "Vigilance\nprototype: {1}{w}, 2/2" };
    s.answers = [[loose]];
    expect((await fill("prototype")).ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(plan().fields.rules_text).toBe(SHAPED);
    expect(plan().frame_template).toBe("prototype");
  });

  it("a design of another colour than its prototype: the judge is asked, then the autofix gives it the prototype's colour", async () => {
    const blue = { ...structuredClone(LAYOUT_DESIGNS.prototype), color_identity: ["blue"] };
    s.answers = [[blue], [structuredClone(blue)]];
    expect((await fill("prototype")).ok).toBe(true);
    expect(plan().fields.color_identity).toEqual(["white"]);
  });

  it("a design with no Prototype line twice is refused with frame_unfit — no job, nothing reserved", async () => {
    const broken = { ...structuredClone(LAYOUT_DESIGNS.prototype), rules_text: "Vigilance" };
    s.answers = [[broken], [], [structuredClone(broken)], []];
    const out = await fill("prototype");
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(designPrompts()[1]).toContain("YOUR LAST DESIGN COULD NOT BE PUT ON THIS FRAME: A prototype's rules text opens with its Prototype line");
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("the frame not verified in the prototype's colour: no fit, refused at plan time", async () => {
    s.verified = EVERY.filter((key) => key !== "prototype/w");
    s.answers = [[structuredClone(LAYOUT_DESIGNS.prototype)], [structuredClone(LAYOUT_DESIGNS.prototype)]];
    const out = await fill("prototype");
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(s.inserted).toEqual([]);
  });

  it("a kept rules text that is no prototype's is refused before any model call", async () => {
    const out = await fill("prototype", { want: ["card_type", "title", "art"], locked: { rules_text: "Vigilance" } });
    expect(out).toMatchObject({ ok: false, code: "frame_unfit", error: expect.stringContaining("can't be a prototype's") });
    expect(s.prompts).toEqual([]);
  });

  it("a per-field fill of a prototype card's rules text keeps its Prototype line byte for byte and writes the box under it", async () => {
    const current = `prototype {2}{W} - 3/3\r\nFirst strike`;
    s.answers = [[{ ...structuredClone(LAYOUT_DESIGNS.prototype), rules_text: `Prototype {1}{U} — 1/1 ${PROTOTYPE_REMINDER}\nFlying\nWard {2}` }]];
    const out = await createCardFillJob({ want: ["rules_text"] as never, locked: { ...locked, prototype_text: current } as never, steer: {} });
    expect(out.ok).toBe(true);
    expect(plan().fields.rules_text).toBe("prototype {2}{W} - 3/3\r\nFlying\nWard {2}");
    // The designer is told the line to keep.
    expect(designPrompts()[0]).toContain('already has its prototype: "prototype {2}{W} - 3/3"');
  });

  it("…writes a whole prototype's text where the card has none yet, the colour it writes the prototype's", async () => {
    s.answers = [[{ ...structuredClone(LAYOUT_DESIGNS.prototype), color_identity: ["blue"], rules_text: `Prototype {1}{U} — 1/1 ${PROTOTYPE_REMINDER}\nFlying` }]];
    const out = await createCardFillJob({
      want: ["rules_text", "color_identity"] as never,
      locked: { ...locked, color_identity: undefined, prototype_text: "" } as never,
      steer: {},
    });
    expect(out.ok).toBe(true);
    expect(plan().fields).toMatchObject({ rules_text: `Prototype {1}{U} — 1/1 ${PROTOTYPE_REMINDER}\nFlying`, color_identity: ["blue"] });
  });

  it("…and refuses one that comes back with no Prototype line: PROTOTYPE_TEXT_UNFIT, no job, nothing reserved", async () => {
    s.answers = [[{ ...structuredClone(LAYOUT_DESIGNS.prototype), rules_text: "Flying, vigilance" }], []];
    const out = await createCardFillJob({ want: ["rules_text", "flavor_text"] as never, locked: { ...locked, prototype_text: "" } as never, steer: {} });
    expect(out).toMatchObject({ ok: false, code: "PROTOTYPE_TEXT_UNFIT" });
    expect(!out.ok && out.error).toBe(
      "The AI couldn't write this prototype's Prototype line, so nothing was applied and nothing was charged. Try again or fill in the Prototype row yourself.",
    );
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  // The #878 check (nit): a request naming the card's text beside the card
  // type (never the creator's) answered a gateway fault.
  it("a crafted request with the card's text AND the card type is the same refusal: PROTOTYPE_TEXT_UNFIT, no job, nothing reserved", async () => {
    s.answers = [[{ ...structuredClone(LAYOUT_DESIGNS.prototype), rules_text: "Vigilance" }], []];
    const out = await fill("prototype", { locked: { prototype_text: "" } });
    expect(out).toMatchObject({ ok: false, code: "PROTOTYPE_TEXT_UNFIT" });
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a fill of a card on another frame asks for what it always did: no prototype words", async () => {
    s.answers = [[structuredClone(LAYOUT_DESIGNS.adventure)]];
    const out = await createCardFillJob({ want: ["rules_text"] as never, locked: { title: "Hearthwood Giant", card_type: "creature" } as never, steer: {} });
    expect(out.ok).toBe(true);
    expect(designPrompts()[0]).not.toMatch(/prototype/i);
  });
});

// TODO 4.27, the Omen frame's AI step: the Omen's fills, planned.
describe("an Omen card, planned", () => {
  it("a spell with no Omen subtype and no reminder: judged, then repaired by the autofix (the effect never rewritten) and kept on the frame", async () => {
    const loose = structuredClone(LAYOUT_DESIGNS.omen);
    loose.second_part = { ...loose.second_part!, subtypes: ["Adventure"], rules_text: "Create a 3/3 green Beast creature token." };
    s.answers = [[loose], [structuredClone(loose)]];
    expect((await fill("omen")).ok).toBe(true);
    expect(plan().frame_template).toBe("omen");
    expect(plan().fields.back_face).toMatchObject({ subtypes: ["Omen"], rules_text: "Create a 3/3 green Beast creature token. (Then shuffle this card into its owner's library.)" });
  });

  // Owner 2026-12-06 (#878's Q1): the page kinds keep EACH PART's colour,
  // as their imports do. Before, this design was gold (M2) and refused where
  // `omen/m` isn't verified — production's ticks.
  const stormbrood = (colors: string[]) => {
    const design = structuredClone(LAYOUT_DESIGNS.omen);
    design.second_part = { ...design.second_part!, cost: "{1}{B}", rules_text: "Destroy target creature with power 3 or less. (Then shuffle this card into its owner's library.)" };
    design.color_identity = colors;
    return design;
  };

  it("a page of another colour than the creature (TDM #178's shape): the card in the creature's colour, the page in the spell's — on production's ticks, gold unticked", async () => {
    s.verified = EVERY.filter((key) => key !== "omen/m" && key !== "omen/c");
    s.answers = [[stormbrood(["green"])]];
    const out = await fill("omen");
    expect(out.ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(plan().frame_template).toBe("omen");
    expect(plan().fields).toMatchObject({ color_identity: ["green"], part_color: true, back_face: { cost: "{1}{B}", color_identity: ["black"] } });
    expect((plan() as { art_face?: { color_identity?: string[] } }).art_face?.color_identity).toEqual(["green"]);
    // …and what the step hands the creator.
    const step = await stepOf(plan());
    expect(step.fill).toMatchObject({ color_identity: ["green"], part_color: true, back_face: { color_identity: ["black"] }, frame_template: "omen" });
  });

  it("a design that makes it gold (M2's habit): the lint names it, the judge is asked, the autofix gives the creature's colour", async () => {
    s.verified = EVERY.filter((key) => key !== "omen/m" && key !== "omen/c");
    const gold = stormbrood(["black", "green", "multicolor"]);
    s.answers = [[gold], [structuredClone(gold)]];
    const out = await fill("omen");
    expect(out.ok).toBe(true);
    expect(s.prompts.some((prompt) => prompt.includes("An Omen card is its creature's color (green)"))).toBe(true);
    expect(plan().fields).toMatchObject({ color_identity: ["green"], part_color: true, back_face: { color_identity: ["black"] } });
  });

  it("the spell's colour not verified: redone once, told to hold the spell to the creature's colour — then kept with a spell of the creature's colour (its page on)", async () => {
    s.verified = EVERY.filter((key) => key !== "omen/b");
    s.answers = [[stormbrood(["green"])], [structuredClone(LAYOUT_DESIGNS.omen)]];
    const out = await fill("omen");
    expect(out.ok).toBe(true);
    expect(designPrompts()).toHaveLength(2);
    expect(designPrompts()[1]).toContain(
      "YOUR LAST DESIGN COULD NOT BE PUT ON THIS FRAME: The spell's own color (black) isn't published on the Omen frame's page yet, so the spell would be printed in the creature's color (green): give the spell a mana cost of the creature's color.",
    );
    expect(plan().fields).toMatchObject({ color_identity: ["green"], part_color: true, back_face: { color_identity: ["green"] } });
  });

  it("…twice: refused with frame_unfit at plan time — no job, nothing reserved", async () => {
    s.verified = EVERY.filter((key) => key !== "omen/b");
    s.answers = [[stormbrood(["green"])], [stormbrood(["green"])]];
    const out = await fill("omen");
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  // #891's check: a spell cost the MAKER keeps (Cost unticked) can't be
  // given the creature's colour by any design — where its own page isn't
  // verified the plan falls back to main's answer (M2: the card's colour
  // covering both parts, the look off) where THAT is verified, and refuses
  // in its own words, before any charge, only where it isn't either.
  const keptSpellCost = { want: ["card_type", "color_identity", "title", "rules_text", "art"], locked: { cost: "{2}{G}", back_face: { cost: "{1}{B}" } } };

  it("a KEPT spell cost whose page isn't verified, the colour the AI's: main's whole card, the look off — where gold is verified (one design, no refusal)", async () => {
    s.verified = EVERY.filter((key) => key !== "omen/b");
    s.answers = [[stormbrood(["green"])]];
    const out = await fill("omen", keptSpellCost);
    expect(out.ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(plan().frame_template).toBe("omen");
    expect(plan().fields).toMatchObject({ color_identity: ["black", "green", "multicolor"], part_color: false, back_face: { color_identity: [] } });
    expect(plan().fields.back_face).not.toHaveProperty("cost");
    expect((plan() as { art_face?: { color_identity?: string[] } }).art_face?.color_identity).toEqual(["black", "green", "multicolor"]);
  });

  it("…and where gold isn't verified either: refused at plan time, naming the kept cost — no job, nothing reserved", async () => {
    s.verified = EVERY.filter((key) => key !== "omen/b" && key !== "omen/m");
    s.answers = [[stormbrood(["green"])], [stormbrood(["green"])]];
    const out = await fill("omen", keptSpellCost);
    expect(out).toMatchObject({ ok: false, code: "frame_unfit" });
    expect(!out.ok && out.error).toBe(
      "The spell's mana cost you kept ({1}{B}) is black: the Omen frame's page isn't published in black yet, and the frame isn't published in both parts' colors (multicolor) either. Tick Cost so the AI writes the spell's cost, or keep a cost in a color its page is published in. No credits were used.",
    );
    expect(s.inserted).toEqual([]);
    expect(s.spend).not.toHaveBeenCalled();
  });

  it("a KEPT colour: the spell's page its own where verified (M2 refused it), and the designer told the page's colours", async () => {
    s.verified = EVERY.filter((key) => key !== "omen/m" && key !== "omen/c");
    s.answers = [[stormbrood(["green"])]];
    const out = await fill("omen", { want: ["card_type", "title", "cost", "rules_text", "art"], locked: { color_identity: ["green"] } });
    expect(out.ok).toBe(true);
    expect(designPrompts()[0]).toContain("The spell's color (its mana cost's) must be white or blue or black or red or green, or the creature's — its page is published in no other.");
    expect(plan().fields).not.toHaveProperty("color_identity");
    expect(plan().fields).toMatchObject({ part_color: true, back_face: { color_identity: ["black"] } });
  });
});

describe("the other page kinds keep each part's colour too; split keeps M2", () => {
  it.each(["adventure", "prepare"] as const)("%s: a black spell beside the creature — the card the creature's colour, the page black", async (kind) => {
    const design = structuredClone(LAYOUT_DESIGNS[kind]);
    design.second_part = { ...design.second_part!, cost: "{1}{B}", rules_text: "Target opponent discards a card." };
    s.answers = [[design]];
    const out = await fill(kind);
    expect(out.ok).toBe(true);
    expect(designPrompts()).toHaveLength(1);
    expect(plan().fields).toMatchObject({ color_identity: design.color_identity, part_color: true, back_face: { color_identity: ["black"] } });
  });

  it("split: the whole card's colour covers both halves (M2), as before", async () => {
    s.answers = [[structuredClone(SPLIT)]];
    const out = await fill("split");
    expect(out.ok).toBe(true);
    expect(plan().fields).toMatchObject({ color_identity: ["red", "blue", "multicolor"], part_color: true, first_part_color: ["red"], back_face: { color_identity: ["blue"] } });
    expect(designPrompts()[0]).toContain("color_identity covers BOTH parts' mana symbols (the whole card).");
  });
});
