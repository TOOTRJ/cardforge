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
  expireRecentlyChangedCardPages,
  SAFETY_NET_CARDS_MAX,
  SAFETY_NET_HIDDEN_MAX,
  SCHEDULED_PURGE_INTERVAL_MS,
  SCHEDULED_PURGE_LOOKBACK_MS,
} from "@/lib/cache/scheduled-purges";
import { CARD_PAGE_ROUTE } from "@/lib/cards/revalidate";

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

// ---------------------------------------------------------------------------
// The static card page's safety net (same cron): a card's change expires the
// pages that show it from the request that made it, but what a callback
// after the response expires is lost with a stopped function — so each run
// expires again the pages of the cards whose row or picture changed since
// the last two runs.
// ---------------------------------------------------------------------------

type Changed = {
  /** Public and unlisted cards whose row changed… */
  edited?: string[];
  /** …the ones of them that are unlisted now. */
  unlisted?: string[];
  baked?: string[];
  /** Private cards whose row changed: drafts, and cards that left view. */
  hidden?: string[];
  symbolOwners?: string[];
  error?: string;
};

function changedClient(changed: Changed) {
  return chainClient((table, calls) => {
    if (changed.error) return { data: null, error: { message: changed.error } };
    if (table === "custom_symbols") return { data: (changed.symbolOwners ?? []).map((owner_id) => ({ owner_id })) };
    if (called(calls, "eq", "visibility")) return { data: (changed.hidden ?? []).map((id) => ({ id })) };
    if (called(calls, "gt", "updated_at")) {
      return {
        data: (changed.edited ?? []).map((id) => ({
          id,
          visibility: changed.unlisted?.includes(id) ? "unlisted" : "public",
        })),
      };
    }
    return { data: (changed.baked ?? []).map((id) => ({ id })) };
  });
}

const sweep = (changed: Changed) => {
  const db = changedClient(changed);
  return { db, result: expireRecentlyChangedCardPages(db.client as never, NOW) };
};
const expiredTags = () => spies.revalidateTag.mock.calls.map(([tag]) => tag);

describe("expireRecentlyChangedCardPages", () => {
  it("expires nothing when no card changed", async () => {
    expect(await sweep({}).result).toEqual({ cards: 0, everyCardPage: false, hidden: 0, symbolOwners: 0 });
    expect(spies.revalidateTag).not.toHaveBeenCalled();
    expect(spies.revalidatePath).not.toHaveBeenCalled();
  });

  it("reads the rows that changed inside the look-back: the row's own time and the picture's", async () => {
    const { db, result } = sweep({ edited: ["a"], baked: ["b"] });
    await result;
    const [edited, baked] = db.forTable("cards");
    // `updated_at` moves on an edit or a change of visibility, never on a
    // like, a view or a render write (migration 0162's trigger) — a column
    // that moved on those would expire every visited card every ten minutes.
    expect(argsOf(edited.calls, "gt")).toEqual([["updated_at", SINCE]]);
    expect(argsOf(baked.calls, "gt")).toEqual([["rendered_at", SINCE]]);
    // One row past the batch is enough to know there are too many to name.
    expect(argsOf(edited.calls, "limit")).toEqual([[SAFETY_NET_CARDS_MAX + 1]]);
    expect(argsOf(baked.calls, "limit")).toEqual([[SAFETY_NET_CARDS_MAX + 1]]);
  });

  it("counts only cards that HAVE a page: a saved draft expires nothing", async () => {
    // A private card has no static page and no tile on anyone's. Drafts are
    // the busiest writes of all: counted, they pushed the look-back past the
    // batch and EVERY card page was expired every ten minutes (production,
    // 2026-12-14 — the day the safety net shipped).
    const { db, result } = sweep({ edited: ["a"], baked: ["a"] });
    await result;
    const [edited, baked, hidden] = db.forTable("cards");
    for (const read of [edited, baked]) {
      expect(argsOf(read.calls, "in")).toEqual([["visibility", ["public", "unlisted"]]]);
    }
    // The private rows are a read of their own, which counts toward nothing.
    expect(argsOf(hidden.calls, "eq")).toEqual([["visibility", "private"]]);
    expect(db.forTable("cards")).toHaveLength(3);
  });

  it("a card that left view and whose own purge was lost is expired everywhere it could still be", async () => {
    // The request that made it private was stopped between the write and its
    // purge: the card's page, its tile on its owner's pages and its place in
    // a listing would otherwise stay a day.
    const { db, result } = sweep({ hidden: ["p"] });
    expect(await result).toEqual({ cards: 0, everyCardPage: false, hidden: 1, symbolOwners: 0 });
    expect(expiredTags().sort()).toEqual(["card-bake:p", "card-embed:p", "card-listed:p"]);
    expect(spies.revalidatePath).not.toHaveBeenCalled();
    const hidden = db.forTable("cards")[2];
    expect(argsOf(hidden.calls, "gt")).toEqual([["updated_at", SINCE]]);
    expect(argsOf(hidden.calls, "order")).toEqual([["updated_at", { ascending: false }]]);
    expect(argsOf(hidden.calls, "limit")).toEqual([[SAFETY_NET_HIDDEN_MAX]]);
  });

  it("drafts never expire every card page, however many were saved", async () => {
    // Nothing says a private card was ever public, so a draft is named too —
    // by tags no page holds, which rebuilds nothing.
    const drafts = Array.from({ length: SAFETY_NET_HIDDEN_MAX }, (_, i) => `draft-${i}`);
    expect(await sweep({ hidden: drafts }).result).toEqual({
      cards: 0,
      everyCardPage: false,
      hidden: SAFETY_NET_HIDDEN_MAX,
      symbolOwners: 0,
    });
    expect(spies.revalidatePath).not.toHaveBeenCalled();
    expect(expiredTags()).toHaveLength(3 * SAFETY_NET_HIDDEN_MAX);
  });

  it("a card that went unlisted loses its place in the listings; a public one keeps it", async () => {
    await sweep({ edited: ["a", "u"], unlisted: ["u"] }).result;
    expect(expiredTags().filter((tag) => tag.startsWith("card-listed:"))).toEqual(["card-listed:u"]);
  });

  it("with every card page expired, no card is named as well", async () => {
    const many = Array.from({ length: SAFETY_NET_CARDS_MAX + 1 }, (_, i) => `card-${i}`);
    const result = await sweep({ edited: many, unlisted: ["card-0"], hidden: ["p"] }).result;
    expect(result).toMatchObject({ everyCardPage: true, hidden: 1 });
    expect(expiredTags()).toEqual([]);
    expect(spies.revalidatePath.mock.calls).toEqual([[CARD_PAGE_ROUTE, "page"]]);
  });

  it("expires each changed card's own page and the pages that draw it, once, at once", async () => {
    // A save: the row at the save, the picture when its bake landed.
    expect(await sweep({ edited: ["a", "b"], baked: ["b", "c"] }).result).toEqual({
      cards: 3,
      everyCardPage: false,
      hidden: 0,
      symbolOwners: 0,
    });
    expect(spies.revalidateTag.mock.calls).toEqual([
      ...["a", "b", "c"].map((id) => [`card-bake:${id}`, { expire: 0 }]),
      ...["a", "b", "c"].map((id) => [`card-embed:${id}`, { expire: 0 }]),
    ]);
    expect(spies.revalidatePath).not.toHaveBeenCalled();
  });

  it("names a busy twenty minutes of saves card by card — more than a sweep's batch", async () => {
    // 51 cards fell to "every card page" (a sweep's batch); a hundred-odd
    // public saves in the look-back is a busy hour, not a sweep.
    const busy = Array.from({ length: SAFETY_NET_CARDS_MAX }, (_, i) => `card-${i}`);
    expect(await sweep({ edited: busy }).result).toEqual({
      cards: SAFETY_NET_CARDS_MAX,
      everyCardPage: false,
      hidden: 0,
      symbolOwners: 0,
    });
    expect(spies.revalidatePath).not.toHaveBeenCalled();
    expect(expiredTags()).toHaveLength(2 * SAFETY_NET_CARDS_MAX);
    expect(SAFETY_NET_CARDS_MAX).toBeGreaterThan(50);
  });

  it("never expires the pages that only LIST a changed card among other people's newest", async () => {
    // That row is on every page of the card's type: expired here, every
    // creature page was rebuilt every ten minutes (production, 2026-12-14).
    await sweep({ edited: ["a"], baked: ["a", "b"] }).result;
    expect(expiredTags().filter((tag) => tag.startsWith("card-listed:"))).toEqual([]);
    expect(expiredTags().sort()).toEqual(["card-bake:a", "card-bake:b", "card-embed:a", "card-embed:b"]);
  });

  it("past its limit it expires every card page once — a renderer sweep in full flow", async () => {
    const many = Array.from({ length: SAFETY_NET_CARDS_MAX + 1 }, (_, i) => `card-${i}`);
    expect(await sweep({ baked: many }).result).toEqual({
      cards: SAFETY_NET_CARDS_MAX + 1,
      everyCardPage: true,
      hidden: 0,
      symbolOwners: 0,
    });
    expect(spies.revalidatePath.mock.calls).toEqual([[CARD_PAGE_ROUTE, "page"]]);
    expect(expiredTags()).toEqual([]);
  });

  it("expires the pages of an owner whose own symbols changed", async () => {
    const { db, result } = sweep({ symbolOwners: ["u1", "u1", "u2"] });
    expect(await result).toEqual({ cards: 0, everyCardPage: false, hidden: 0, symbolOwners: 2 });
    expect(spies.revalidateTag.mock.calls).toEqual([
      ["profile-embed:u1", { expire: 0 }],
      ["profile-embed:u2", { expire: 0 }],
    ]);
    const [read] = db.forTable("custom_symbols");
    expect(argsOf(read.calls, "gt")).toEqual([["updated_at", SINCE]]);
  });

  it("a table that can't be read is logged and expires nothing — never every page to be safe", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sweep({ error: "timeout" }).result).toEqual({ cards: 0, everyCardPage: false, hidden: 0, symbolOwners: 0 });
    expect(spies.revalidateTag).not.toHaveBeenCalled();
    expect(spies.revalidatePath).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(4);
    warn.mockRestore();
  });
});
