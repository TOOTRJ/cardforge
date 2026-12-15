import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// GET /api/cron/publish-articles — cronRouteGuard first, then the header's
// scheduled purges, the static card page's safety net and the release (each
// on its own: one failing never holds the others back).

const state = vi.hoisted(() => ({
  configured: true,
  announce: vi.fn(async () => ({ announced: ["a"], heldBack: [], indexNow: true })),
  scheduled: vi.fn(async () => ({ siteUpdates: false, challengeNav: true })),
  changedCards: vi.fn(async () => ({ cards: 2, everyCardPage: false, hidden: 0, symbolOwners: 0 })),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({}),
  isAdminConfigured: () => state.configured,
}));
vi.mock("@/lib/content/article-publish", () => ({ announceDueArticles: state.announce }));
vi.mock("@/lib/cache/scheduled-purges", () => ({
  expireDueScheduledReads: state.scheduled,
  expireRecentlyChangedCardPages: state.changedCards,
}));

import { GET } from "@/app/api/cron/publish-articles/route";

const get = (auth = "Bearer s3cret") =>
  GET(new Request("https://www.pipglyph.com/api/cron/publish-articles", { headers: { authorization: auth } }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  state.configured = true;
  state.announce.mockClear();
  state.scheduled.mockClear();
  state.changedCards.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/publish-articles", () => {
  it("refuses a wrong bearer before any work", async () => {
    expect((await get("Bearer nope")).status).toBe(401);
    expect(state.announce).not.toHaveBeenCalled();
    expect(state.scheduled).not.toHaveBeenCalled();
    expect(state.changedCards).not.toHaveBeenCalled();
  });

  it("answers 503 without the service role", async () => {
    state.configured = false;
    expect((await get()).status).toBe(503);
  });

  it("announces what is due", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      announced: ["a"],
      heldBack: [],
      indexNow: true,
      scheduled: { siteUpdates: false, challengeNav: true },
      changedCards: { cards: 2, everyCardPage: false, hidden: 0, symbolOwners: 0 },
    });
  });

  it("a failed safety net is logged and the release still runs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.changedCards.mockRejectedValueOnce(new Error("cards unreadable"));
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      announced: ["a"],
      scheduled: { siteUpdates: false, challengeNav: true },
      changedCards: { error: "cards unreadable" },
    });
    expect(warn).toHaveBeenCalledWith("[scheduled-purges] changed cards: cards unreadable");
    warn.mockRestore();
  });

  it("a failed scheduled purge is logged and the release still runs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.scheduled.mockRejectedValueOnce(new Error("tag store down"));
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, announced: ["a"], scheduled: { error: "tag store down" } });
    expect(warn).toHaveBeenCalledWith("[scheduled-purges] tag store down");
    warn.mockRestore();
  });

  it("answers 500 on a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.announce.mockRejectedValueOnce(new Error("db down"));
    const res = await get();
    expect(res.status).toBe(500);
    // The header's purges and the card pages' safety net ran first, on their own.
    expect(state.scheduled).toHaveBeenCalledTimes(1);
    expect(state.changedCards).toHaveBeenCalledTimes(1);
    expect(await res.json()).toEqual({
      ok: false,
      error: "db down",
      scheduled: { siteUpdates: false, challengeNav: true },
      changedCards: { cards: 2, everyCardPage: false, hidden: 0, symbolOwners: 0 },
    });
  });
});
