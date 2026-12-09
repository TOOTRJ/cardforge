import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// The Scryfall art import by plan (owner 2026-12-09): a free plan keeps 10 a
// minute and 150 a day; a PAID plan (lib/billing/paid-plan.ts) imports 100 a
// minute and 600 a day. Every other action is the same for everyone, and
// reads no plan.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";

const state = vi.hoisted(() => ({
  minute: 0,
  day: 0,
  paid: false,
  planReads: 0,
}));

vi.mock("@/lib/billing/paid-plan", () => ({
  hasPaidPlan: async () => {
    state.planReads += 1;
    return state.paid;
  },
}));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: [], error: null }),
    from: () => ({
      select: () => {
        const query = {
          eq: () => query,
          // The minute window starts a minute ago, the day window a day ago.
          gte: async (_column: string, since: string) => ({
            count: Date.now() - new Date(since).getTime() < 2 * 60_000 ? state.minute : state.day,
            error: null,
          }),
        };
        return query;
      },
    }),
  }),
  getCurrentUser: async () => ({ id: USER }),
}));

import {
  SCRYFALL_ACTION_WORDS,
  SCRYFALL_LIMITS,
  SCRYFALL_PAID_LIMITS,
  checkScryfallRateLimit,
  scryfallLimitsFor,
} from "@/lib/scryfall/rate-limit";
import { getScryfallUsageSnapshot } from "@/lib/scryfall/usage-queries";

beforeEach(() => {
  state.minute = 0;
  state.day = 0;
  state.paid = false;
  state.planReads = 0;
});

describe("the limits by plan", () => {
  it("a paid plan differs on the art import alone: 100 a minute, 600 a day", () => {
    expect(SCRYFALL_LIMITS.import_art).toEqual({ perMinute: 10, perDay: 150 });
    expect(SCRYFALL_PAID_LIMITS).toEqual({ import_art: { perMinute: 100, perDay: 600 } });
    expect(scryfallLimitsFor(false)).toEqual(SCRYFALL_LIMITS);
    expect(scryfallLimitsFor(true)).toEqual({ ...SCRYFALL_LIMITS, import_art: { perMinute: 100, perDay: 600 } });
  });
});

describe("checkScryfallRateLimit's art import", () => {
  it("a free plan: the 11th a minute and the 151st a day are refused", async () => {
    state.minute = 10;
    expect(await checkScryfallRateLimit(USER, "import_art")).toMatchObject({ ok: false, reason: "per_minute" });
    state.minute = 0;
    state.day = 150;
    expect(await checkScryfallRateLimit(USER, "import_art")).toMatchObject({ ok: false, reason: "per_day" });
    state.day = 149;
    expect(await checkScryfallRateLimit(USER, "import_art")).toEqual({ ok: true });
  });

  it("a paid plan: through 99 a minute and 599 a day; the 101st a minute and the 601st a day are refused", async () => {
    state.paid = true;
    state.minute = 99;
    state.day = 599;
    expect(await checkScryfallRateLimit(USER, "import_art")).toEqual({ ok: true });
    state.minute = 100;
    expect(await checkScryfallRateLimit(USER, "import_art")).toMatchObject({
      ok: false,
      reason: "per_minute",
      message: expect.stringContaining("100"),
    });
    state.minute = 0;
    state.day = 600;
    expect(await checkScryfallRateLimit(USER, "import_art")).toMatchObject({
      ok: false,
      reason: "per_day",
      message: expect.stringContaining("600"),
    });
  });

  it("every other action is the same on both plans and reads no plan", async () => {
    state.paid = true;
    state.day = SCRYFALL_LIMITS.restyle_art.perDay;
    expect(await checkScryfallRateLimit(USER, "restyle_art")).toMatchObject({ ok: false, reason: "per_day" });
    state.day = SCRYFALL_LIMITS.search.perDay;
    expect(await checkScryfallRateLimit(USER, "search")).toMatchObject({ ok: false, reason: "per_day" });
    expect(state.planReads).toBe(0);
  });
});

describe("the Settings usage panel's limits", () => {
  it("are the viewer's own plan's", async () => {
    expect((await getScryfallUsageSnapshot()).limits.import_art).toEqual({ perMinute: 10, perDay: 150 });
    state.paid = true;
    expect((await getScryfallUsageSnapshot()).limits.import_art).toEqual({ perMinute: 100, perDay: 600 });
    expect((await getScryfallUsageSnapshot()).limits.search).toEqual(SCRYFALL_LIMITS.search);
  });
});

describe("the refusal's words (owner 2026-12-09: plain words)", () => {
  it("say what was counted, the limit and when to try again — never the action's code name", async () => {
    state.minute = 10;
    expect(await checkScryfallRateLimit(USER, "import_art")).toEqual({
      ok: false,
      reason: "per_minute",
      retryAfterSeconds: 60,
      message: "Too many art imports at once — up to 10 a minute. Try again in a minute.",
    });
    state.minute = 0;
    state.day = 150;
    expect(await checkScryfallRateLimit(USER, "import_art")).toMatchObject({
      message: "You've reached today's limit of 150 art imports. Try again tomorrow.",
    });
    state.paid = true;
    state.day = 600;
    expect(await checkScryfallRateLimit(USER, "import_art")).toMatchObject({
      message: "You've reached today's limit of 600 art imports. Try again tomorrow.",
    });
    state.day = SCRYFALL_LIMITS.search.perDay;
    expect(await checkScryfallRateLimit(USER, "search")).toMatchObject({
      message: "You've reached today's limit of 2000 card searches. Try again tomorrow.",
    });
  });

  it("every action has its words, and none is a code name", () => {
    expect(Object.keys(SCRYFALL_ACTION_WORDS).sort()).toEqual(Object.keys(SCRYFALL_LIMITS).sort());
    for (const words of Object.values(SCRYFALL_ACTION_WORDS)) expect(words).not.toMatch(/_/);
  });
});
