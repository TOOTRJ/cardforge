import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// lib/billing/paid-plan.ts — "is this user on a paid plan right now", read by
// id with the service role (owner 2026-12-09: the upload counter and the
// Scryfall art import give paid plans more room). The answer is
// getEntitlements()'s isPaid for that profile; anything unreadable is free.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";

const state = vi.hoisted(() => ({
  configured: true,
  row: null as Record<string, unknown> | null,
  error: null as unknown,
  throws: false,
  reads: [] as { table: string; columns: string; id: unknown }[],
}));

vi.mock("@/lib/supabase/admin", () => ({
  isAdminConfigured: () => state.configured,
  createAdminClient: () => ({
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: (_column: string, id: unknown) => ({
          maybeSingle: async () => {
            state.reads.push({ table, columns, id });
            if (state.throws) throw new Error("network");
            return { data: state.row, error: state.error };
          },
        }),
      }),
    }),
  }),
}));

import { hasPaidPlan } from "@/lib/billing/paid-plan";

const profile = (over: Record<string, unknown> = {}) => ({
  is_admin: false,
  subscription_tier: "free",
  subscription_status: null,
  comp_tier: null,
  comp_expires_at: null,
  payment_failed_at: null,
  ...over,
});

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_BILLING_ENABLED", "true");
  state.configured = true;
  state.row = profile();
  state.error = null;
  state.throws = false;
  state.reads.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("hasPaidPlan", () => {
  it("reads the user's own profile by id, the billing columns only", async () => {
    await hasPaidPlan(USER);
    expect(state.reads).toEqual([
      {
        table: "profiles",
        columns: "is_admin, subscription_tier, subscription_status, comp_tier, comp_expires_at, payment_failed_at",
        id: USER,
      },
    ]);
  });

  it("is true for Plus and Pro while their perks apply: active, trialing, a past_due renewal inside the grace", async () => {
    for (const [tier, status, failedAt] of [
      ["plus", "active", null],
      ["pro", "active", null],
      ["plus", "trialing", null],
      ["pro", "past_due", new Date(Date.now() - DAY).toISOString()],
    ] as const) {
      state.row = profile({ subscription_tier: tier, subscription_status: status, payment_failed_at: failedAt });
      expect(await hasPaidPlan(USER), `${tier} ${status}`).toBe(true);
    }
  });

  it("is false for the free plan and for a paid plan whose perks have lapsed", async () => {
    for (const [tier, status, failedAt] of [
      ["free", null, null],
      ["plus", "canceled", null],
      ["pro", "unpaid", null],
      ["pro", "past_due", new Date(Date.now() - 30 * DAY).toISOString()],
    ] as const) {
      state.row = profile({ subscription_tier: tier, subscription_status: status, payment_failed_at: failedAt });
      expect(await hasPaidPlan(USER), `${tier} ${status}`).toBe(false);
    }
  });

  it("a comp counts while it runs, and an admin always does", async () => {
    state.row = profile({ comp_tier: "plus", comp_expires_at: new Date(Date.now() + DAY).toISOString() });
    expect(await hasPaidPlan(USER)).toBe(true);
    state.row = profile({ comp_tier: "pro", comp_expires_at: null });
    expect(await hasPaidPlan(USER)).toBe(true);
    state.row = profile({ comp_tier: "plus", comp_expires_at: new Date(Date.now() - DAY).toISOString() });
    expect(await hasPaidPlan(USER)).toBe(false);
    state.row = profile({ is_admin: true });
    expect(await hasPaidPlan(USER)).toBe(true);
  });

  it("is true for everyone while billing is off, without a read (the app is unlocked)", async () => {
    vi.stubEnv("NEXT_PUBLIC_BILLING_ENABLED", "");
    expect(await hasPaidPlan(USER)).toBe(true);
    expect(state.reads).toEqual([]);
  });

  it("fails toward FREE: an error, no row, a throw, no service role or no user", async () => {
    state.row = profile({ subscription_tier: "pro", subscription_status: "active" });
    state.error = { message: "timeout" };
    expect(await hasPaidPlan(USER)).toBe(false);
    state.error = null;
    state.row = null;
    expect(await hasPaidPlan(USER)).toBe(false);
    state.row = profile({ subscription_tier: "pro", subscription_status: "active" });
    state.throws = true;
    expect(await hasPaidPlan(USER)).toBe(false);
    state.throws = false;
    state.configured = false;
    expect(await hasPaidPlan(USER)).toBe(false);
    state.configured = true;
    expect(await hasPaidPlan("")).toBe(false);
  });
});
