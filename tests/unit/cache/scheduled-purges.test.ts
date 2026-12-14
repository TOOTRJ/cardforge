import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, type ChainCall } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// The header reads that change by the clock (lib/cache/scheduled-purges.ts):
// a site update whose scheduled time passed, a challenge whose window opened
// or closed. Their reads live a day, so the ten-minute cron expires the tag —
// at once, only when a time fell inside its last two runs, and never "to be
// safe" when the table can't be read.
// ---------------------------------------------------------------------------

const spies = vi.hoisted(() => ({ revalidateTag: vi.fn(), updateTag: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ ...spies, unstable_cache: <T,>(fn: T) => fn }));
vi.mock("@/lib/challenges/queries", () => ({ CHALLENGE_NAV_TAG: "challenge-nav" }));
vi.mock("@/lib/updates/queries", () => ({ SITE_UPDATES_TAG: "site-updates" }));

import {
  expireDueScheduledReads,
  SCHEDULED_PURGE_INTERVAL_MS,
  SCHEDULED_PURGE_LOOKBACK_MS,
} from "@/lib/cache/scheduled-purges";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const SINCE = new Date(NOW.getTime() - SCHEDULED_PURGE_LOOKBACK_MS).toISOString();

type Counts = { updates?: number | null; opened?: number | null; closed?: number | null; error?: string };

/** A client whose three counts are scripted: site updates, challenges that
 *  opened, challenges that closed. */
function clientWith(counts: Counts) {
  return chainClient((table, calls) => {
    if (counts.error) return { count: null, error: { message: counts.error } };
    if (table === "site_updates") return { count: counts.updates ?? 0 };
    return { count: (called(calls, "gt", "starts_at") ? counts.opened : counts.closed) ?? 0 };
  });
}

const argsOf = (calls: ChainCall[], method: string) => calls.filter((call) => call.method === method).map((call) => call.args);
const run = (counts: Counts) => {
  const db = clientWith(counts);
  return { db, result: expireDueScheduledReads(db.client as never, NOW) };
};

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockClear();
});

describe("expireDueScheduledReads", () => {
  it("looks back two runs of the cron and a little more", () => {
    expect(SCHEDULED_PURGE_INTERVAL_MS).toBe(600_000);
    expect(SCHEDULED_PURGE_LOOKBACK_MS).toBeGreaterThan(2 * SCHEDULED_PURGE_INTERVAL_MS);
    expect(SCHEDULED_PURGE_LOOKBACK_MS).toBeLessThan(3 * SCHEDULED_PURGE_INTERVAL_MS);
  });

  it("purges nothing when no time passed", async () => {
    const { result } = run({});
    expect(await result).toEqual({ siteUpdates: false, challengeNav: false });
    expect(spies.revalidateTag).not.toHaveBeenCalled();
  });

  it("expires the ribbon when a published update's time passed", async () => {
    const { db, result } = run({ updates: 1 });
    expect(await result).toEqual({ siteUpdates: true, challengeNav: false });
    expect(spies.revalidateTag.mock.calls).toEqual([["site-updates", { expire: 0 }]]);
    const [read] = db.forTable("site_updates");
    // Published rows only (a draft's time means nothing), inside the window.
    expect(argsOf(read.calls, "eq")).toEqual([["is_published", true]]);
    expect(argsOf(read.calls, "gt")).toEqual([["publish_at", SINCE]]);
    expect(argsOf(read.calls, "lte")).toEqual([["publish_at", NOW.toISOString()]]);
  });

  it.each([
    ["opened", { opened: 1 }, "starts_at"],
    ["closed", { closed: 2 }, "ends_at"],
  ] as const)("expires the pill when a challenge's window %s", async (_name, counts, column) => {
    const { db, result } = run(counts);
    expect(await result).toEqual({ siteUpdates: false, challengeNav: true });
    expect(spies.revalidateTag.mock.calls).toEqual([["challenge-nav", { expire: 0 }]]);
    const read = db.forTable("challenges").find((entry) => called(entry.calls, "gt", column))!;
    expect(argsOf(read.calls, "gt")).toEqual([[column, SINCE]]);
    expect(argsOf(read.calls, "lte")).toEqual([[column, NOW.toISOString()]]);
  });

  it("expires each tag once, and at once — never stale-while-revalidate", async () => {
    await run({ updates: 3, opened: 1, closed: 1 }).result;
    expect(spies.revalidateTag.mock.calls).toEqual([
      ["site-updates", { expire: 0 }],
      ["challenge-nav", { expire: 0 }],
    ]);
    expect(spies.updateTag).not.toHaveBeenCalled();
  });

  it("a table that can't be read is logged and purges nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await run({ error: "timeout" }).result).toEqual({ siteUpdates: false, challengeNav: false });
    expect(spies.revalidateTag).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });
});
