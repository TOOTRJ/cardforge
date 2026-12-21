import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// POST /api/ai/jobs pre-flight — the checks that decide whether a paid job
// starts at all: batch size defaults (never the 100-card ceiling by
// omission), the saved-card cap (403 CARD_CAPACITY with the numbers), the
// credit balance (402 INSUFFICIENT_CREDITS), the one Pro gate (deck-aware
// card design), and the deck-remix refusal for an empty/foreign deck.
//
// The AI deck pause (TODO DK1, lib/ai/deck-ai-pause.ts) is mocked OFF by
// default so the deck checks above keep being held for the day it lifts;
// its own block at the end turns it on.
// ---------------------------------------------------------------------------

const s = vi.hoisted(() => ({
  /** isDeckAiPaused()'s answer. */
  deckAiPaused: false,
  tier: "free" as "free" | "plus" | "pro",
  credits: 10,
  capacity: { used: 0, cap: 50, tier: "free" } as { used: number; cap: number; tier: "free" | "plus" | "pro" } | null,
  remixable: 5,
  /** Remixable entries that are double-faced (two credits each, TODO 5.4). */
  doubleFaced: 0,
  /** Emblems the estimate leaves out (owner 2026-10-13). */
  emblems: 0,
  /** The AI rate limit's answer. */
  rate: { ok: true } as Record<string, unknown>,
  /** How often the deck remix's estimate (its Scryfall work) ran. */
  estimateCalls: 0,
  created: [] as Array<{ kind: string; input: Record<string, unknown> }>,
  /** What createCardFillJob answers instead of a job (a refused plan). */
  fillRefusal: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/ai/deck-ai-pause", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/deck-ai-pause")>()),
  isDeckAiPaused: () => s.deckAiPaused,
}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  getCurrentUser: async () => ({ id: "user-1" }),
  getCurrentProfile: async () => ({ is_admin: false }),
}));
vi.mock("@/lib/ai/provider", () => ({ isDesignAiConfigured: () => true }));
vi.mock("@/lib/billing/flags", () => ({ isBillingEnabled: () => true }));
vi.mock("@/lib/ai/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/rate-limit")>()),
  checkAiRateLimit: async () => s.rate,
  checkRandomCardDailyLimit: async () => ({ ok: true }),
  checkDailyActionLimit: async () => ({ ok: true }),
  getFreshCreditBalance: async () => s.credits,
}));
vi.mock("@/lib/billing/entitlements", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/entitlements")>();
  const RANK = { free: 0, plus: 1, pro: 2 };
  return {
    ...actual,
    getEntitlements: async () => ({ credits: s.credits, effectiveTier: s.tier, isPaid: s.tier !== "free" }),
    requireTier: async (min: "free" | "plus" | "pro") => {
      if (RANK[s.tier] < RANK[min]) throw new actual.UpgradeRequiredError(min);
      return { credits: s.credits, effectiveTier: s.tier };
    },
  };
});
vi.mock("@/lib/cards/capacity", () => ({ getCardCapacity: async () => s.capacity }));
// The deck remix's estimate (TODO 5.4): `remixable` entries, `doubleFaced`
// of them priced at two credits (both faces painted).
vi.mock("@/lib/ai/remix-estimate", () => ({
  estimateDeckRemix: async () => {
    s.estimateCalls += 1;
    return {
      cards: s.remixable,
      credits: s.remixable + s.doubleFaced,
      doubleFaced: s.doubleFaced,
      skipped: 0,
      emblems: s.emblems,
      unresolved: 0,
      creditsByEntry: Object.fromEntries(
        Array.from({ length: s.remixable }, (_, i) => [`entry-${i}`, i < s.doubleFaced ? 2 : 1]),
      ),
    };
  },
}));
vi.mock("@/lib/ai/generation-jobs", () => {
  const record = (kind: string) => async (input: Record<string, unknown>) => {
    s.created.push({ kind, input });
    return { ok: true, job: { id: `job-${kind}`, steps: [], plan: { fields: { title: "Unpaid text" } } }, deckSlug: "deck-slug" };
  };
  return {
    createCardGenerationJob: record("card"),
    createCardFillJob: async (input: Record<string, unknown>) =>
      s.fillRefusal ?? record("card_fill")(input),
    createDeckGenerationJob: record("deck"),
    createDeckRemixJob: record("deck_remix"),
  };
});

import { POST } from "@/app/api/ai/jobs/route";

const DECK_ID = "11111111-1111-4111-8111-111111111111";
const post = async (body: unknown) => {
  const res = await POST(
    new Request("http://x/api/ai/jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
};

beforeEach(() => {
  s.deckAiPaused = false;
  s.tier = "free";
  s.credits = 10;
  s.capacity = { used: 0, cap: 50, tier: "free" };
  s.remixable = 5;
  s.doubleFaced = 0;
  s.rate = { ok: true };
  s.estimateCalls = 0;
  s.emblems = 0;
  s.created = [];
  s.fillRefusal = null;
});

describe("POST /api/ai/jobs", () => {
  it("defaults a deck without a size to the 3-card batch, never the 100-card ceiling", async () => {
    const { status } = await post({ kind: "deck", theme: "goblins", format: "commander" });
    expect(status).toBe(200);
    expect(s.created).toEqual([expect.objectContaining({ kind: "deck", input: expect.objectContaining({ size: 3 }) })]);
  });

  it("keeps a deck type the list knows and drops any other before the plan call (DK5.14)", async () => {
    await post({ kind: "deck", theme: "goblins", format: "commander", deck_type: "goblins" });
    await post({ kind: "deck", theme: "goblins", format: "commander", deck_type: "Goblin Horde" });
    expect(s.created[0]).toEqual(expect.objectContaining({ input: expect.objectContaining({ deckType: "goblins" }) }));
    expect(s.created[1]).toEqual(expect.objectContaining({ input: expect.objectContaining({ deckType: undefined }) }));
  });

  it("refuses an over-cap batch up front with 403 CARD_CAPACITY and the numbers", async () => {
    s.capacity = { used: 48, cap: 50, tier: "free" };
    const { status, json } = await post({ kind: "deck", theme: "x", format: "commander", size: 5 });
    expect(status).toBe(403);
    expect(json.code).toBe("CARD_CAPACITY");
    expect(String(json.error)).toContain("2 slots left");
    expect(s.created).toHaveLength(0);
  });

  it("answers 402 INSUFFICIENT_CREDITS before spending a plan call", async () => {
    s.credits = 1;
    const { status, json } = await post({ kind: "deck", theme: "x", format: "commander", size: 3 });
    expect(status).toBe(402);
    expect(json).toMatchObject({ code: "INSUFFICIENT_CREDITS", needed: 3, balance: 1 });
    expect(s.created).toHaveLength(0);
  });

  it("gates deck-aware card design behind Pro — the only tier gate on this route", async () => {
    const free = await post({ kind: "card", theme: "x", deck_id: DECK_ID });
    expect(free.status).toBe(403);
    expect(free.json.code).toBe("UPGRADE_REQUIRED");
    s.tier = "pro";
    const pro = await post({ kind: "card", theme: "x", deck_id: DECK_ID });
    expect(pro.status).toBe(200);
    expect(s.created.map((c) => c.kind)).toEqual(["card"]);
    // A card WITHOUT a deck needs no tier at all.
    s.tier = "free";
    expect((await post({ kind: "card", theme: "x" })).status).toBe(200);
  });

  it("refuses a deck remix with nothing to remix (or a deck that isn't the caller's) with a 400", async () => {
    s.remixable = 0;
    const { status, json } = await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" });
    expect(status).toBe(400);
    expect(String(json.error)).toMatch(/no cards to remix/);
    s.remixable = 5;
    expect((await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" })).status).toBe(200);
  });

  // Emblems are not remixed (owner 2026-10-13): the estimate leaves them
  // out of `cards` and `credits`, so the pre-check never asks a credit for
  // one, and a deck of emblems alone is refused in plain words.
  it("never charges for an emblem: a deck of emblems alone is refused, a mixed one needs its other cards' credits only", async () => {
    s.remixable = 0;
    s.emblems = 2;
    const only = await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" });
    expect(only.status).toBe(400);
    expect(String(only.json.error)).toBe("That deck has only emblems, and emblems aren't remixed.");
    expect(s.created).toHaveLength(0);

    s.remixable = 2;
    s.emblems = 1;
    s.credits = 2;
    const mixed = await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" });
    expect(mixed.status).toBe(200);
    s.credits = 1;
    const short = await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" });
    expect(short.status).toBe(402);
    expect(short.json).toMatchObject({ needed: 2 });
  });

  it("a rate-limited caller is refused BEFORE the deck remix's estimate does its Scryfall work", async () => {
    s.rate = { ok: false, reason: "per_minute", retryAfterSeconds: 30, message: "Slow down." };
    const { status } = await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" });
    expect(status).toBe(429);
    expect(s.estimateCalls).toBe(0);
    expect(s.created).toHaveLength(0);
  });

  // TODO 5.4 (owner Q4): a deck remix's double-faced entries cost TWO
  // credits — the estimate prices them, the pre-check needs them, and the
  // plan's per-entry credits reach the job so each step reserves its own.
  it("prices a deck remix's double-faced entries at two credits before anything is spent", async () => {
    s.remixable = 3;
    s.doubleFaced = 2;
    s.credits = 4;
    const short = await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" });
    expect(short.status).toBe(402);
    expect(short.json).toMatchObject({ code: "INSUFFICIENT_CREDITS", needed: 5, balance: 4 });
    expect(String(short.json.error)).toMatch(/3 cards, 2 of them double-faced at 2 credits/);
    expect(s.created).toHaveLength(0);

    s.credits = 5;
    const ok = await post({ kind: "deck_remix", deck_id: DECK_ID, style: "ink" });
    expect(ok.status).toBe(200);
    expect(s.created).toEqual([
      expect.objectContaining({
        kind: "deck_remix",
        input: expect.objectContaining({ creditsByEntry: { "entry-0": 2, "entry-1": 2, "entry-2": 1 } }),
      }),
    ]);
  });

  it("rejects a malformed body and an unknown kind", async () => {
    expect((await post({ kind: "sets", theme: "x" })).status).toBe(400);
    const res = await POST(new Request("http://x/api/ai/jobs", { method: "POST", body: "not json" }));
    expect(res.status).toBe(400);
  });
});

// TODO 6.23: a per-field fill on an open emblem pins the card's own type
// (`locked`), while the design types the dialogs offer stay the nine
// standard ones (emblems are kept out until asked).
describe("POST /api/ai/jobs — an emblem's per-field fill", () => {
  it("accepts an emblem as the locked card type, and never as a design type", async () => {
    const locked = await post({ kind: "card_fill", want: ["art"], locked: { card_type: "emblem", title: "Kaito" } });
    expect(locked.status).toBe(200);
    expect(s.created.at(-1)?.kind).toBe("card_fill");
    const steered = await post({ kind: "card_fill", want: ["card_type"], steer: { card_type: "emblem" } });
    expect(steered.status).toBe(400);
    const designed = await post({ kind: "card", card_type: "emblem" });
    expect(designed.status).toBe(400);
  });
});

// TODO 4.86 (owner decision Q10): no AI on a dungeon in v1 — a fill of an
// open dungeon is refused before any job or credit; a dungeon is never a
// design type.
describe("POST /api/ai/jobs — no AI on a dungeon", () => {
  it("refuses a fill whose pinned card type or frame is the dungeon's, and never designs one", async () => {
    for (const body of [
      { kind: "card_fill", want: ["art"], locked: { card_type: "dungeon", title: "The Drowned Archive" } },
      { kind: "card_fill", want: ["rules_text"], locked: { card_type: "dungeon" } },
      { kind: "card_fill", want: ["art"], locked: {}, art_frame: "dungeon" },
    ]) {
      const refused = await post(body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
      expect(String(refused.json.error)).toContain("doesn't make dungeons");
    }
    expect(s.created).toHaveLength(0);
    const steered = await post({ kind: "card_fill", want: ["card_type"], steer: { card_type: "dungeon" } });
    expect(steered.status).toBe(400);
    const designed = await post({ kind: "card", card_type: "dungeon" });
    expect(designed.status).toBe(400);
    expect(s.created).toHaveLength(0);
  });
});

// Owner 2026-10-14: a station card's per-field fill whose empty tier came
// back empty is refused at plan time — the route passes the refusal on with
// its code (no job, no credit) for the fill dialog's message.
describe("POST /api/ai/jobs — a station fill refused at plan time", () => {
  it("answers the refusal with 422 (an expected outcome, not a gateway fault), its code and message; no job is created", async () => {
    s.fillRefusal = {
      ok: false,
      code: "STATION_TIER_UNFILLED",
      error: "The AI couldn't write that tier — nothing was charged. Try again or write it yourself.",
    };
    const { status, json } = await post({ kind: "card_fill", want: ["rules_text"], locked: { card_type: "artifact", subtypes: ["Spacecraft"], station_text: "Station\n3+ | " } });
    expect(status).toBe(422);
    expect(json).toEqual(s.fillRefusal);
    expect(s.created).toHaveLength(0);
  });

  it("any other refused plan answers as it did on main: no code", async () => {
    s.fillRefusal = { ok: false, error: "AI card design failed: boom" };
    const { status, json } = await post({ kind: "card_fill", want: ["title"], locked: {} });
    expect(status).toBe(502);
    expect(json).toEqual({ ok: false, error: "AI card design failed: boom" });
  });
});

// TODO 4.48b: an art fill names the creator's frame so the picture is
// painted in its window's shape — a KNOWN template only, never a refused
// fill: anything else is dropped (the art is then painted for the default).
describe("POST /api/ai/jobs — the art fill's frame", () => {
  it("passes a known template on as artFrame; drops an unknown one without refusing the fill", async () => {
    const known = await post({ kind: "card_fill", want: ["art"], locked: { card_type: "token" }, art_frame: "m20token" });
    expect(known.status).toBe(200);
    expect(s.created.at(-1)?.input).toMatchObject({ artFrame: "m20token" });
    for (const art_frame of ["regular", "../../etc", 42, { template: "m15" }]) {
      const dropped = await post({ kind: "card_fill", want: ["art"], locked: {}, art_frame });
      expect(dropped.status, String(art_frame)).toBe(200);
      expect((s.created.at(-1)?.input as Record<string, unknown>).artFrame).toBeUndefined();
    }
  });
});

// TODO 4.27's Room follow-up (e): a plain Colour / Cost fill of a split,
// aftermath or Room card names the right part the maker keeps — passed on
// to the plan, its strings clipped like every pin, and anything malformed
// dropped, never a refused fill; the price is the fill's one credit.
describe("POST /api/ai/jobs — a two-part card's kept right part", () => {
  const KEPT = { kind: "room", title: "Hall of Portraits", cost: "{3}{U}", rules_text: "When you unlock this door, draw two cards.", color_identity: ["blue"], template: "room", part_color: true, left_colors: ["white"] };

  it("passes it on in the locked fields", async () => {
    const { status, json } = await post({ kind: "card_fill", want: ["color_identity", "cost"], locked: { title: "Mildewed Study", kept_part: KEPT } });
    expect(status).toBe(200);
    expect(json.credits).toBeDefined();
    expect((s.created.at(-1)?.input as { locked: Record<string, unknown> }).locked.kept_part).toEqual(KEPT);
  });

  it("clips its text and drops what isn't a pin — never refusing the fill", async () => {
    const long = await post({ kind: "card_fill", want: ["cost"], locked: { kept_part: { ...KEPT, title: "x".repeat(400), template: "../../etc", part_color: "yes", color_identity: ["teal"], left_colors: "white" } } });
    expect(long.status).toBe(200);
    const kept = (s.created.at(-1)?.input as { locked: { kept_part: Record<string, unknown> } }).locked.kept_part;
    expect((kept.title as string).length).toBeLessThan(400);
    expect(kept.template).toBeUndefined();
    expect(kept.part_color).toBeUndefined();
    expect(kept.color_identity).toBeUndefined();
    expect(kept.left_colors).toBeUndefined();
    expect(kept).toMatchObject({ kind: "room", cost: KEPT.cost, rules_text: KEPT.rules_text });
    for (const kind of ["flip", "adventure", 42]) {
      const dropped = await post({ kind: "card_fill", want: ["cost"], locked: { title: "Fire", kept_part: { ...KEPT, kind } } });
      expect(dropped.status, String(kind)).toBe(200);
      expect((s.created.at(-1)?.input as { locked: Record<string, unknown> }).locked.kept_part, String(kind)).toBeUndefined();
    }
  });
});

// TODO 4.27b: a layout fill names the Variations skin the card wears (the
// extended-art Prepare dress) so the plan keeps it — a skin of THAT kind's
// frame only; anything else is dropped, never a refused fill.
describe("POST /api/ai/jobs — a layout fill's skin", () => {
  it("passes a skin of the kind's frame on as layoutSkin; drops anything else", async () => {
    const kept = await post({ kind: "card_fill", want: ["card_type", "title"], locked: {}, design_kind: "prepare", layout_skin: "extendedartprepare" });
    expect(kept.status).toBe(200);
    expect(s.created.at(-1)?.input).toMatchObject({ layout: "prepare", layoutSkin: "extendedartprepare" });
    for (const [design_kind, layout_skin] of [
      ["prepare", "prepare"],
      ["prepare", "extendedart"],
      ["adventure", "extendedartprepare"],
      ["prepare", "../../etc"],
      ["prepare", 42],
    ] as const) {
      const dropped = await post({ kind: "card_fill", want: ["card_type", "title"], locked: {}, design_kind, layout_skin });
      expect(dropped.status, `${design_kind} · ${String(layout_skin)}`).toBe(200);
      expect((s.created.at(-1)?.input as Record<string, unknown>).layoutSkin, `${design_kind} · ${String(layout_skin)}`).toBeUndefined();
    }
  });
});

// 2026-10-28 (fix/ai-generation-live): the fill's pinned context is the open
// form as it stands — a value outside a limit (a 31-character tag, a long
// subtype, a legacy "spell" type, a deck theme past the dialog's maxLength)
// used to refuse the WHOLE generation with "Invalid generation request.".
// It is clipped or dropped now; the request itself is never refused for it.
describe("POST /api/ai/jobs — a fill's pins never refuse the generation", () => {
  it("clips a pin past its limit and drops an unknown type", async () => {
    const { status } = await post({
      kind: "card_fill",
      want: ["rules_text"],
      locked: {
        card_type: "spell",
        subtypes: ["Dragon".repeat(8), ...Array.from({ length: 12 }, (_, i) => `Sub${i}`)],
        tags: ["a".repeat(31), ...Array.from({ length: 14 }, (_, i) => `tag${i}`)],
        power: "123456789012345678",
      },
      theme: "t".repeat(400),
    });
    expect(status).toBe(200);
    const input = s.created.at(-1)!.input as {
      locked: { card_type?: string; subtypes: string[]; tags: string[]; power: string };
      theme: string;
    };
    expect(input.locked.card_type).toBeUndefined();
    expect(input.locked.subtypes).toHaveLength(10);
    expect(input.locked.subtypes[0]).toHaveLength(40);
    expect(input.locked.tags).toHaveLength(12);
    expect(input.locked.tags[0]).toHaveLength(30);
    expect(input.locked.power).toHaveLength(16);
    expect(input.theme).toHaveLength(300);
  });

  it("the plan never leaves the server: a fill's text is not handed over before the step charges", async () => {
    for (const body of [
      { kind: "card_fill", want: ["rules_text"], locked: {} },
      { kind: "card", theme: "embers" },
      { kind: "deck", theme: "goblins", format: "commander" },
    ]) {
      const { status, json } = await post(body);
      expect(status).toBe(200);
      expect(json.job).toMatchObject({ id: expect.any(String) });
      expect(json.job).not.toHaveProperty("plan");
      expect(JSON.stringify(json)).not.toContain("Unpaid text");
    }
  });

  it("a refused request says no credits were used", async () => {
    const { status, json } = await post({ kind: "card_fill", want: [] });
    expect(status).toBe(400);
    expect(String(json.error)).toContain("No credits were used.");
  });

  it("a refused plan passes its failure kind on (its message already says nothing was used)", async () => {
    s.fillRefusal = {
      ok: false,
      code: "design_busy",
      error: "The AI service is busy right now. Wait a minute, then try again. No credits were used.",
    };
    const { status, json } = await post({ kind: "card_fill", want: ["title"], locked: {} });
    expect(status).toBe(502);
    expect(json).toEqual(s.fillRefusal);
  });
});

// The AI dialog redesign (PR 1): the theme / style presets and the maker's
// twists are assembled HERE (lib/ai/presets.ts assemblePrompt), the twist
// first; the dialog's kind steers the type and makes the fill frame-first.
// Every one of them is cleaned, clipped or dropped — never a refusal — and a
// request that names none of them reaches the job exactly as before.
describe("POST /api/ai/jobs — the dialog's presets, twists and kind", () => {
  it("assembles the theme and style from presets and twists, the twist first", async () => {
    const { status } = await post({
      kind: "card_fill",
      want: ["card_type", "title", "art"],
      locked: {},
      theme_preset: "gothic-horror",
      theme_twist: "lighthouse keepers",
      style_preset: "stained-glass",
      design_kind: "creature",
      frame: "m15nyx",
    });
    expect(status).toBe(200);
    const input = s.created.at(-1)!.input as Record<string, unknown>;
    expect(String(input.theme)).toMatch(/^lighthouse keepers \(the maker's own words: they outrank the preset and any spark, never the frame or the rules\) — set in gothic horror/);
    expect(String(input.style)).toMatch(/^stained glass: /);
    expect(input.assembled).toEqual({ artStyle: "stained glass", styleArt: expect.stringMatching(/^Art direction: a stained-glass window/) });
    expect(input.designKind).toBe("creature");
    expect(input.steer).toEqual({ card_type: "creature" });
    expect(input.frame).toBe("m15nyx");
  });

  it("cleans and clips a twist, drops an unknown preset or kind — never refuses", async () => {
    const { status } = await post({
      kind: "card_fill",
      want: ["card_type", "title"],
      locked: {},
      theme_preset: "not-a-preset",
      theme_twist: `  ${"x".repeat(400)}\u0000 `,
      style_preset: 42,
      style_twist: ["no"],
      design_kind: "battle",
    });
    expect(status).toBe(200);
    const input = s.created.at(-1)!.input as Record<string, unknown>;
    expect(input.theme).toBe("x".repeat(160));
    expect(input.style).toBeUndefined();
    expect(input).not.toHaveProperty("designKind");
  });

  it("Surprise me leaves the type free; a kind is ignored when the type isn't being written", async () => {
    await post({ kind: "card_fill", want: ["card_type", "title"], locked: {}, design_kind: "surprise" });
    expect(s.created.at(-1)!.input).toMatchObject({ designKind: "surprise", steer: {} });
    await post({ kind: "card_fill", want: ["title"], locked: {}, design_kind: "creature" });
    expect(s.created.at(-1)!.input).not.toHaveProperty("designKind");
  });

  it("a saga or two-part kind (PR 2) names its layout, never a card type; the second part's pins are read leniently", async () => {
    await post({
      kind: "card_fill",
      want: ["card_type", "title"],
      locked: { back_face: { title: "Frostbind", rules_text: "x".repeat(5000) } },
      steer: { card_type: "creature" },
      design_kind: "split",
      frame: "split",
    });
    const input = s.created.at(-1)!.input as Record<string, unknown> & { steer: Record<string, unknown>; locked: { back_face: Record<string, string> } };
    expect(input).toMatchObject({ layout: "split", frame: "split" });
    expect(input).not.toHaveProperty("designKind");
    expect(input.steer.card_type).toBeUndefined();
    expect(input.locked.back_face.title).toBe("Frostbind");
    expect(input.locked.back_face.rules_text).toHaveLength(4000);
    // …and not while the type isn't being written.
    await post({ kind: "card_fill", want: ["title"], locked: {}, design_kind: "saga" });
    expect(s.created.at(-1)!.input).not.toHaveProperty("layout");
  });

  it("a double-faced kind (PR 3) names its kind, never a card type, and is priced at TWO credits before anything is planned", async () => {
    const body = {
      kind: "card_fill",
      want: ["card_type", "title", "art"],
      locked: { back_face: { title: "Kept" } },
      steer: { card_type: "creature" },
      design_kind: "transform",
      frame: "m15dfcfront",
    };
    s.credits = 1;
    const short = await post(body);
    expect(short.status).toBe(402);
    expect(short.json).toMatchObject({ code: "INSUFFICIENT_CREDITS", needed: 2, balance: 1 });
    expect(String(short.json.error)).toContain("one picture per face");
    expect(s.created).toHaveLength(0);
    s.credits = 2;
    const { status } = await post(body);
    expect(status).toBe(200);
    const input = s.created.at(-1)!.input as Record<string, unknown> & { steer: Record<string, unknown> };
    expect(input).toMatchObject({ dfc: "transform", frame: "m15dfcfront" });
    expect(input).not.toHaveProperty("dfcIcon");
    // The card's icon family travels with it; an unknown one is dropped.
    await post({ ...body, dfc_icon: "sunmoon" });
    expect(s.created.at(-1)!.input).toMatchObject({ dfcIcon: "sunmoon" });
    await post({ ...body, dfc_icon: "spiral" });
    expect(s.created.at(-1)!.input).not.toHaveProperty("dfcIcon");
    expect(input).not.toHaveProperty("designKind");
    expect(input).not.toHaveProperty("layout");
    expect(input.steer.card_type).toBeUndefined();
    // Without the artwork ticked nothing is painted: one credit, as any fill.
    s.credits = 1;
    expect((await post({ ...body, want: ["card_type", "title"] })).status).toBe(200);
    // …and not while the type isn't being written.
    await post({ kind: "card_fill", want: ["title", "art"], locked: {}, design_kind: "transform" });
    expect(s.created.at(-1)!.input).not.toHaveProperty("dfc");
  });

  it("a request that names none of them reaches the job as before (its own theme and style)", async () => {
    await post({ kind: "card_fill", want: ["title"], locked: {}, theme: "embers", style: "oil" });
    const input = s.created.at(-1)!.input as Record<string, unknown>;
    expect(input).toMatchObject({ theme: "embers", style: "oil" });
    expect(input).not.toHaveProperty("assembled");
    expect(input).not.toHaveProperty("designKind");
  });

  it("a design that didn't fit the frame picked is an expected outcome (422), nothing created", async () => {
    s.fillRefusal = {
      ok: false,
      code: "frame_unfit",
      error: "The AI's design didn't fit the frame you picked. Try again, or let it choose the frame with Surprise me. No credits were used.",
    };
    const { status, json } = await post({ kind: "card_fill", want: ["card_type"], locked: {}, design_kind: "creature", frame: "m15nyx" });
    expect(status).toBe(422);
    expect(json).toEqual(s.fillRefusal);
  });
});

// AI deck building is paused (owner 2026-10-28, TODO DK1): a NEW deck build,
// "Add with AI" into a deck and a deck remix are refused with DECK_AI_PAUSED
// before the rate limit, the remix's Scryfall estimate and any credit check —
// and the creator's AI, deck-aware design included, stays open (D5).
describe("POST /api/ai/jobs — while AI deck building is paused", () => {
  beforeEach(() => {
    s.deckAiPaused = true;
  });

  it.each([
    ["a new deck build", { kind: "deck", theme: "goblins", format: "commander", size: 3 }],
    ["Add with AI into a deck", { kind: "deck", deck_id: DECK_ID, size: 3 }],
    ["a deck remix", { kind: "deck_remix", deck_id: DECK_ID, style: "ink" }],
  ])("refuses %s with 403 DECK_AI_PAUSED, before any limit, estimate or credit", async (_label, body) => {
    // A caller the rate limit would refuse, with no credits: the pause still
    // answers first, so neither is looked at.
    s.rate = { ok: false, reason: "per_minute", retryAfterSeconds: 30, message: "Slow down." };
    s.credits = 0;
    const { status, json } = await post(body);
    expect(status).toBe(403);
    expect(json).toEqual({
      ok: false,
      code: "DECK_AI_PAUSED",
      error: "AI deck building is paused while we rebuild decks. It's coming back soon. No credits were used.",
    });
    expect(s.estimateCalls).toBe(0);
    expect(s.created).toHaveLength(0);
  });

  it("a malformed deck request is still the malformed-request answer", async () => {
    expect((await post({ kind: "deck_remix", deck_id: "not-a-uuid", style: "ink" })).status).toBe(400);
  });

  it("the creator's AI stays open — a card, a fill, and deck-aware design on Pro (D5)", async () => {
    s.tier = "pro";
    expect((await post({ kind: "card", theme: "x" })).status).toBe(200);
    expect((await post({ kind: "card", theme: "x", deck_id: DECK_ID })).status).toBe(200);
    expect((await post({ kind: "card_fill", want: ["title"], locked: {}, deck_id: DECK_ID })).status).toBe(200);
    expect(s.created.map((c) => c.kind)).toEqual(["card", "card", "card_fill"]);
    expect(s.created[1].input).toMatchObject({ deckId: DECK_ID });
  });
});
