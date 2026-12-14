import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// A page built while the database could not be read keeps the old five-minute
// lifetime (lib/cache/render-health.ts). Most reads swallow a failure and
// draw "nothing" — a card that "does not exist", no comments, an empty row —
// and while every page lived five minutes that healed by itself. A page that
// lives a day must not hold a 404 for a public card because the database
// answered 429 once (the 2026-12 cache change's independent check).
// ---------------------------------------------------------------------------

const cache = vi.hoisted(() => ({
  /** Every unstable_cache made: its key and its lifetime. */
  made: [] as Array<{ key: string[]; revalidate: unknown }>,
  /** Times a cached function was called. */
  reads: 0,
  throws: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[], options: { revalidate?: unknown }) => {
    cache.made.push({ key, revalidate: options.revalidate });
    return async () => {
      cache.reads += 1;
      if (cache.throws) throw new Error("Invariant: incrementalCache missing in unstable_cache");
      return fn();
    };
  },
}));

import { DEGRADED_RENDER_SECONDS, TAG_PURGED_CACHE_SECONDS } from "@/lib/cache/lifetimes";
import { isTransientFailureStatus, readHealthFetch, shortenDegradedRender } from "@/lib/cache/render-health";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const answer = (status: number) => new Response(status === 204 ? null : "{}", { status });

beforeEach(() => {
  cache.reads = 0;
  cache.throws = false;
});
afterEach(() => vi.unstubAllGlobals());

describe("shortenDegradedRender", () => {
  it("reads a five-minute cached entry — what lowers a static page's own lifetime", async () => {
    await shortenDegradedRender();
    expect(cache.reads).toBe(1);
    expect(cache.made).toEqual([{ key: ["degraded-render"], revalidate: DEGRADED_RENDER_SECONDS }]);
    // The lifetime every page had before the header's reads went to a day.
    expect(DEGRADED_RENDER_SECONDS).toBe(300);
    expect(DEGRADED_RENDER_SECONDS).toBeLessThan(TAG_PURGED_CACHE_SECONDS);
    // One entry, however often it is asked for.
    await shortenDegradedRender();
    expect(cache.made).toHaveLength(1);
    expect(cache.reads).toBe(2);
  });

  it("never throws: outside a render there is nothing to shorten", async () => {
    cache.throws = true;
    await expect(shortenDegradedRender()).resolves.toBeUndefined();
  });
});

describe("a failure worth trying again", () => {
  it.each([408, 429, 500, 502, 503, 504, 520, 599])("%i is one", (status) => {
    expect(isTransientFailureStatus(status)).toBe(true);
  });

  // A 4xx fails the same way on every retry: a missing column, a refused
  // row, PostgREST's "no rows" for .single() — a page that got one is as
  // right as it will ever be.
  it.each([200, 201, 204, 206, 304, 400, 401, 403, 404, 406, 409, 416])("%i is not", (status) => {
    expect(isTransientFailureStatus(status)).toBe(false);
  });
});

describe("readHealthFetch", () => {
  it("hands a good answer through untouched and shortens nothing", async () => {
    const response = answer(200);
    const fetchSpy = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchSpy);
    const init = { method: "POST", body: "{}" };
    expect(await readHealthFetch("https://db.example.test/rest/v1/rpc/x", init)).toBe(response);
    expect(fetchSpy).toHaveBeenCalledWith("https://db.example.test/rest/v1/rpc/x", init);
    expect(cache.reads).toBe(0);
  });

  it.each([429, 503])("a %i shortens the render BEFORE the caller sees the answer, and hands it through", async (status) => {
    const response = answer(status);
    vi.stubGlobal("fetch", vi.fn(async () => response));
    const pending = readHealthFetch("https://db.example.test/rest/v1/cards");
    // The caller swallows the failure and may answer a 404 at once: the page
    // must already be marked short-lived by then.
    expect(await pending).toBe(response);
    expect(cache.reads).toBe(1);
  });

  it("no answer at all shortens the render and is thrown on to the caller", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(readHealthFetch("https://db.example.test/rest/v1/cards")).rejects.toThrow("fetch failed");
    expect(cache.reads).toBe(1);
  });

  it.each([404, 406])("a %i is an answer, not a failure", async (status) => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(status)));
    await readHealthFetch("https://db.example.test/rest/v1/cards");
    expect(cache.reads).toBe(0);
  });
});

describe("the server's database clients", () => {
  it.each(["lib/supabase/public.ts", "lib/supabase/server.ts"])("%s sends its requests through it", (file) => {
    const source = read(file);
    expect(source).toContain('import { readHealthFetch } from "@/lib/cache/render-health";');
    expect(source).toContain("global: { fetch: readHealthFetch },");
  });

  it("nothing in the module can throw at import — both clients load it", () => {
    const source = read("lib/cache/render-health.ts");
    // The cached function is made on first use, inside the try.
    expect(source).toMatch(/try \{\n\s+shortLife \?\?= unstable_cache\(/);
    expect(source).not.toMatch(/^const \w+ = unstable_cache\(/m);
  });
});
