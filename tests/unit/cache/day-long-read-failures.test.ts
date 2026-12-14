import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// The header's day-long reads when the database can't be read
// (lib/updates/queries.ts, lib/challenges/queries.ts, lib/creator/lab.ts).
//
// While they lived five minutes a failed read cached as "nothing" healed by
// itself. At a day it would empty the ribbon, bring back a banner an admin
// switched off, hide the challenge pill or switch the lab off — site-wide,
// until tomorrow. So:
//   * the cached function THROWS on a failed read (unstable_cache stores only
//     what a function returns);
//   * its wrapper draws the fallback for this request, logs it, and keeps the
//     page being built to five minutes (lib/cache/render-health.ts);
//   * the next request reads the table again.
//
// unstable_cache is stood in for by a store with Next's rule: a resolved
// value is kept for the key, a rejection is not. (The fourth day-long read,
// the frame overrides: tests/unit/cards/frame-profile-overrides-read.test.ts.)
// ---------------------------------------------------------------------------

type Answer = { data?: unknown; error?: { message: string } | null };

const state = vi.hoisted(() => ({
  /** What each table answers, per read: the last entry repeats. */
  answers: {} as Record<string, Answer[]>,
  reads: {} as Record<string, number>,
  store: new Map<string, unknown>(),
  shortened: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: <T>(fn: T) => fn }));
vi.mock("next/cache", () => ({
  unstable_cache:
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>, keyParts: string[]) =>
    async (...args: A): Promise<R> => {
      const key = keyParts.join("/");
      if (state.store.has(key)) return state.store.get(key) as R;
      const value = await fn(...args); // a throw stores nothing
      state.store.set(key, value);
      return value;
    },
}));
vi.mock("@/lib/build-id", () => ({ BUILD_ID: "test-build" }));
vi.mock("@/lib/cache/render-health", () => ({
  shortenDegradedRender: async () => {
    state.shortened += 1;
  },
}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      const answer = async () => {
        const list = state.answers[table] ?? [{ data: null }];
        const index = state.reads[table] ?? 0;
        state.reads[table] = index + 1;
        const next = list[Math.min(index, list.length - 1)];
        return { data: next.data ?? null, error: next.error ?? null };
      };
      for (const method of ["select", "eq", "lte", "gt", "order", "limit"]) builder[method] = () => builder;
      builder.maybeSingle = answer;
      builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        answer().then(resolve, reject);
      return builder;
    },
  }),
}));
// The challenges module's other imports are not what is under test.
vi.mock("@/lib/cards/queries", () => ({ listPublicCardsRich: vi.fn() }));

import { getBannerContent, getNewsFeed, isBannerEnabled } from "@/lib/updates/queries";
import { getNavChallenge } from "@/lib/challenges/queries";
import { getCreatorLabMode } from "@/lib/creator/lab";
import { DEFAULT_CREATOR_LAB_MODE } from "@/lib/creator/lab-shared";

const DOWN = { error: { message: "upstream connect error (503)" } };
const UPDATE = { id: "u1", kind: "update", title: "New frames", show_in_banner: true, banner_scope: "site" };
const WINDOW = { starts_at: "2026-12-01T00:00:00.000Z", ends_at: "2026-12-31T00:00:00.000Z" };

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  state.answers = {};
  state.reads = {};
  state.store.clear();
  state.shortened = 0;
  error?.mockRestore();
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the what's-new ribbon and /news", () => {
  it("a good read is cached and shortens nothing", async () => {
    state.answers.site_updates = [{ data: [UPDATE] }];
    expect((await getNewsFeed()).updates).toHaveLength(1);
    expect((await getNewsFeed()).updates).toHaveLength(1);
    expect(state.reads.site_updates).toBe(1);
    expect(state.shortened).toBe(0);
  });

  it("a failed read is never stored as an empty ribbon: none for this request, the page five minutes, the next request reads again", async () => {
    state.answers.site_updates = [DOWN, { data: [UPDATE] }];
    expect(await getNewsFeed()).toEqual({ updates: [], upcoming: [] });
    expect(state.store.size).toBe(0);
    expect(state.shortened).toBe(1);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/site_updates could not be read.*not cached/));
    // The database is back: the ribbon is too, at once — not tomorrow.
    expect((await getNewsFeed()).updates).toHaveLength(1);
    expect(state.reads.site_updates).toBe(2);
    expect(state.shortened).toBe(1);
  });

  it("a banner an admin switched off does not come back for a day because its switch could not be read", async () => {
    state.answers.site_settings = [DOWN, { data: { value: { enabled: false } } }];
    // On for this request (the fallback it always had) — and not stored.
    expect(await isBannerEnabled()).toBe(true);
    expect(state.store.size).toBe(0);
    expect(state.shortened).toBe(1);
    expect(await isBannerEnabled()).toBe(false);
    expect(await isBannerEnabled()).toBe(false);
    expect(state.reads.site_settings).toBe(2);
  });

  it("the banner's content shortens the page when either read fails", async () => {
    state.answers.site_updates = [{ data: [UPDATE] }];
    state.answers.site_settings = [DOWN];
    const content = await getBannerContent();
    expect(content.enabled).toBe(true);
    expect(content.site.headline).toMatchObject({ id: "u1" });
    expect(state.shortened).toBe(1);
  });
});

describe("the header's challenge pill", () => {
  it("no challenge is an answer: cached, nothing shortened", async () => {
    state.answers.challenges = [{ data: null }];
    expect(await getNavChallenge()).toBeNull();
    expect(await getNavChallenge()).toBeNull();
    expect(state.reads.challenges).toBe(1);
    expect(state.shortened).toBe(0);
  });

  it("a failed read is never stored as \"no challenge\": no pill for this request, the page five minutes, the next request reads again", async () => {
    state.answers.challenges = [DOWN, { data: WINDOW }];
    expect(await getNavChallenge()).toBeNull();
    expect(state.store.size).toBe(0);
    expect(state.shortened).toBe(1);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/challenge could not be read.*not cached/));
    expect(await getNavChallenge()).toEqual(WINDOW);
    expect(state.reads.challenges).toBe(2);
  });
});

describe("the creator lab switch", () => {
  it("a failed read is never stored as \"off\": the default for this request, the page five minutes, the next request reads again", async () => {
    state.answers.site_settings = [DOWN, { data: { value: { mode: "admins" } } }];
    expect(await getCreatorLabMode()).toBe(DEFAULT_CREATOR_LAB_MODE);
    expect(state.store.size).toBe(0);
    expect(state.shortened).toBe(1);
    expect(await getCreatorLabMode()).toBe("admins");
    expect(await getCreatorLabMode()).toBe("admins");
    expect(state.reads.site_settings).toBe(2);
    expect(state.shortened).toBe(1);
  });
});
