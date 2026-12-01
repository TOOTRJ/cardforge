import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { chainClient, type ChainAnswer, type ChainCall } from "@/tests/stubs/supabase-chain";

const db = vi.hoisted(() => ({
  answer: null as null | ((calls: unknown[]) => { data?: unknown; error?: { message: string } | null }),
  calls: [] as unknown[][],
}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () =>
    chainClient((_table: string, calls: ChainCall[]): ChainAnswer => {
      db.calls.push(calls);
      return db.answer ? db.answer(calls) : {};
    }).client,
}));

import { GET } from "@/app/render-cdn/[...path]/route";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../../..");
const readRepo = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

/** A module's STATIC import specifiers, in order: `import … from "x"`,
 *  a bare `import "x"`, `export … from "x"` — never `import type`, never a
 *  dynamic `import("x")`. */
function staticSpecifiers(source: string): string[] {
  return [...source.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\s+from\s+)?["']([^"']+)["']/gm)].map((m) => m[1]);
}

/** The repo file a specifier names, or null for a package. */
function resolveInRepo(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null;
  if (base === null) return null;
  for (const ext of ["", ".ts", ".tsx", ".mjs", ".js", "/index.ts", "/index.tsx"]) {
    const candidate = path.normalize(base + ext);
    if (/\.(tsx?|mjs|js)$/.test(candidate) && existsSync(path.join(ROOT, candidate))) return candidate;
  }
  throw new Error(`unresolved import ${spec} in ${from}`);
}

/** Every repo module reachable from `entry` through static imports (each
 *  with its specifiers), and every package they name. */
function staticImportGraph(entry: string): { graph: Map<string, string[]>; external: Set<string> } {
  const graph = new Map<string, string[]>();
  const external = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (graph.has(file)) continue;
    const specs = staticSpecifiers(readRepo(file));
    graph.set(file, specs);
    for (const spec of specs) {
      const next = resolveInRepo(file, spec);
      if (next === null) external.add(spec);
      else queue.push(next);
    }
  }
  return { graph, external };
}

// ---------------------------------------------------------------------------
// /render-cdn's UPRIGHT copy (owner 2026-11-30): `?v=…&turn=upright` on a
// landscape card's FRONT bake is that bake turned a quarter turn
// ANTICLOCKWISE, as the card is printed — the picture the play exports hand
// to TTS, Cockatrice and Draftmancer. Turned here from the stored object on a
// miss (nothing new is stored), under every rule the plain copy obeys: the
// per-miss read (which also names the template — the turn only for a
// landscape frame), the busy-storage answers, the one-year immutable header
// and the `card-<id>` tag purgeCardCdnCache deletes. Anything else asked
// with `turn` is the short-cached 404.
// ---------------------------------------------------------------------------

const OWNER = "11111111-1111-4111-8111-111111111111";
const CARD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const IMMUTABLE = "public, max-age=31536000, s-maxage=31536000, immutable";
const NOT_FOUND_CACHE = "public, max-age=60";
const RED = [0xe0, 0x10, 0x10];
const BLUE = [0x10, 0x20, 0xd0];

/** A landscape image with its TOP-LEFT quadrant red, the rest blue (or a
 *  portrait one: the bake a card had on its frame before). */
async function marked(format: "png" | "webp", [width, height]: [number, number] = [70, 50]): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set([...(x < width / 2 && y < height / 2 ? RED : BLUE), 255], (y * width + x) * 4);
  }
  const img = sharp(data, { raw: { width, height, channels: 4 } });
  return format === "png" ? img.png().toBuffer() : img.webp({ lossless: true }).toBuffer();
}

const fetchMock = vi.fn();
let pngBake: Buffer;
let webpThumb: Buffer;
const stored = (bytes: Buffer, type: string) =>
  new Response(new Uint8Array(bytes), { status: 200, headers: { "content-type": type, "content-length": String(bytes.length), etag: '"abc"' } });

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.pipglyph.com");
  pngBake = await marked("png");
  webpThumb = await marked("webp");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => (url.includes(".thumb.webp") ? stored(webpThumb, "image/webp") : stored(pngBake, "image/png")));
  vi.stubGlobal("fetch", fetchMock);
  db.calls = [];
  // A public battle unless a test says otherwise.
  db.answer = () => ({ data: { id: CARD, frame_style: { template: "battle", finish: "regular" } } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const get = (file: string, query = "?v=123&turn=upright") =>
  GET(new NextRequest(`https://www.pipglyph.com/render-cdn/${OWNER}/${file}${query}`), {
    params: Promise.resolve({ path: [OWNER, file] }),
  });

async function pixels(res: Response) {
  const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (fx: number, fy: number) => {
    const i = (Math.floor(fy * info.height) * info.width + Math.floor(fx * info.width)) * 4;
    return data[i] > 150 && data[i + 2] < 80 ? "red" : data[i + 2] > 150 && data[i] < 80 ? "blue" : "other";
  };
  return { width: info.width, height: info.height, at };
}

describe("GET /render-cdn …&turn=upright", () => {
  it.each([
    ["the HD PNG", `${CARD}.png`, "image/png"],
    ["the tile WebP", `${CARD}.thumb.webp`, "image/webp"],
  ])("serves %s of a landscape card turned anticlockwise, in its own format, tagged and immutable", async (_label, file, type) => {
    const res = await get(file);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe(type);
    expect(res.headers.get("Cache-Control")).toBe(IMMUTABLE);
    expect(res.headers.get("Vercel-Cache-Tag")).toBe(`card-${CARD}`);
    const img = await pixels(res);
    expect([img.width, img.height]).toEqual([50, 70]);
    // Anticlockwise: the red top-left is now the BOTTOM-left (clockwise
    // would put it top-right).
    expect(img.at(0.25, 0.75)).toBe("red");
    expect(img.at(0.25, 0.25)).toBe("blue");
    expect(img.at(0.75, 0.25)).toBe("blue");
    // Storage is asked for the stored object, ?v= and all — never a new name.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`https://auth.pipglyph.com/storage/v1/object/public/card-renders/${OWNER}/${file}?v=123`);
  });

  it("a split is turned too; the same read asks for the template, by that card and owner, public or unlisted", async () => {
    db.answer = () => ({ data: { id: CARD, frame_style: { template: "split" } } });
    expect((await get(`${CARD}.png`)).status).toBe(200);
    const calls = db.calls[0] as { method: string; args: unknown[] }[];
    expect(calls).toEqual(
      expect.arrayContaining([
        { method: "select", args: ["id, frame_style"] },
        { method: "eq", args: ["id", CARD] },
        { method: "eq", args: ["owner_id", OWNER] },
        { method: "in", args: ["visibility", ["public", "unlisted"]] },
      ]),
    );
  });

  it("the plain copy is untouched: no turn, the stored bytes, the ordinary read", async () => {
    const res = await get(`${CARD}.png`, "?v=123");
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(pngBake)).toBe(true);
    expect(res.headers.get("ETag")).toBe('"abc"');
    const calls = db.calls[0] as { method: string; args: unknown[] }[];
    expect(calls).toEqual(expect.arrayContaining([{ method: "select", args: ["id"] }]));
  });

  it("a portrait card is never turned: a short-cached 404 with no tag, storage not asked", async () => {
    db.answer = () => ({ data: { id: CARD, frame_style: { template: "m15" } } });
    const res = await get(`${CARD}.png`);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe(NOT_FOUND_CACHE);
    expect(res.headers.get("Vercel-Cache-Tag")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["a back face's PNG", `${CARD}.back.png`, "?v=1&turn=upright"],
    ["a back face's thumb", `${CARD}.back.thumb.webp`, "?v=1&turn=upright"],
    ["another turn", `${CARD}.png`, "?v=1&turn=clockwise"],
    ["an empty turn", `${CARD}.png`, "?v=1&turn="],
  ])("%s is the short-cached 404 — no read, no storage", async (_label, file, query) => {
    const res = await get(file, query);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe(NOT_FOUND_CACHE);
    expect(db.calls).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a card not shown (private, hidden, deleted, another owner's) is the short-cached 404; a database with no answer a 503", async () => {
    db.answer = () => ({ data: null });
    const gone = await get(`${CARD}.png`);
    expect(gone.status).toBe(404);
    expect(gone.headers.get("Vercel-Cache-Tag")).toBeNull();
    db.answer = () => ({ error: { message: "down" } });
    const down = await get(`${CARD}.png`);
    expect(down.status).toBe(503);
    expect(down.headers.get("Cache-Control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a missing object is the short-cached 404", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("Object not found", { status: 400 }));
    const res = await get(`${CARD}.png`);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe(NOT_FOUND_CACHE);
  });

  it("bytes that can't be turned (not an image, or not a bake's format) → 503 no-store, never cached, never tagged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      fetchMock.mockImplementationOnce(async () => stored(Buffer.from("not a png"), "image/png"));
      const broken = await get(`${CARD}.png`);
      expect(broken.status).toBe(503);
      expect(broken.headers.get("Cache-Control")).toBe("no-store");
      expect(broken.headers.get("Vercel-Cache-Tag")).toBeNull();
      fetchMock.mockImplementationOnce(async () => stored(pngBake, "image/gif"));
      expect((await get(`${CARD}.png`)).status).toBe(503);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[render-cdn\] could not turn .* upright/));
    } finally {
      warn.mockRestore();
    }
  });
});

describe("GET /render-cdn …&turn=upright — storage that is busy", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    warn.mockRestore();
  });
  const getThroughRetries = async () => {
    const pending = get(`${CARD}.png`);
    await vi.runAllTimersAsync();
    return pending;
  };

  it("a 429 is a 503 no-store with Retry-After, storage asked once", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 429 }));
    const res = await getThroughRetries();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Retry-After")).toBe("5");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a 5xx is tried once more — after reading the card again, template included — then served turned (and read once more after the turn)", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("", { status: 503 }));
    const res = await getThroughRetries();
    expect(res.status).toBe(200);
    expect(res.headers.get("Vercel-Cache-Tag")).toBe(`card-${CARD}`);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(db.calls).toHaveLength(3);
    const img = await pixels(res);
    expect([img.width, img.height]).toEqual([50, 70]);
  });

  it("a card no longer landscape (re-framed) by the second read is the 404, storage not asked again", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 503 }));
    let reads = 0;
    db.answer = () => {
      reads += 1;
      return { data: { id: CARD, frame_style: { template: reads === 1 ? "battle" : "m15" } } };
    };
    const res = await getThroughRetries();
    expect(res.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("still no answer on the second try → 503 no-store", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 502 }));
    const res = await getThroughRetries();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("GET /render-cdn …&turn=upright — hardening (the independent check, 2026-11-30)", () => {
  it("reads the card ONCE MORE after the turn: hidden meanwhile (a hide's purge ran) → the short-cached 404, untagged, never the picture", async () => {
    let reads = 0;
    db.answer = () => {
      reads += 1;
      return reads === 1 ? { data: { id: CARD, frame_style: { template: "battle" } } } : { data: null };
    };
    const res = await get(`${CARD}.png`);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe(NOT_FOUND_CACHE);
    expect(res.headers.get("Vercel-Cache-Tag")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reads).toBe(2);
    // …and a database with no answer then is a 503 nobody caches.
    reads = 0;
    db.answer = () => {
      reads += 1;
      return reads === 1 ? { data: { id: CARD, frame_style: { template: "battle" } } } : { error: { message: "down" } };
    };
    const down = await get(`${CARD}.png`);
    expect(down.status).toBe(503);
    expect(down.headers.get("Cache-Control")).toBe("no-store");
    expect(down.headers.get("Vercel-Cache-Tag")).toBeNull();
  });

  it("a PORTRAIT object under a landscape row (moved onto split, re-bake not landed) is never turned: 503 no-store, untagged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const portrait = await marked("png", [50, 70]);
      fetchMock.mockImplementation(async () => stored(portrait, "image/png"));
      const res = await get(`${CARD}.png`);
      expect(res.status).toBe(503);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("Vercel-Cache-Tag")).toBeNull();
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not a landscape picture \(50 × 70\)/));
    } finally {
      warn.mockRestore();
    }
  });

  it.each([
    ["another key", "?v=1&turn=upright&x=1"],
    ["a second v", "?v=1&v=2&turn=upright"],
    ["a second turn", "?v=1&turn=upright&turn=upright"],
    ["a cache-buster", "?turn=upright&cb=123"],
    // The same parameters spelt another way (compared as SENT, not parsed):
    ["an encoded key", "?v=1&tur%6E=upright"],
    ["an empty pair", "?v=1&&turn=upright"],
    ["a trailing &", "?v=1&turn=upright&"],
    ["an encoded stamp", "?v=%31&turn=upright"],
    ["another order", "?turn=upright&v=1"],
    ["an empty stamp", "?v=&turn=upright"],
  ])("%s on the upright path is the short-cached 404 — no read, no storage, no turn", async (_label, query) => {
    const res = await get(`${CARD}.png`, query);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe(NOT_FOUND_CACHE);
    expect(db.calls).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the canonical spellings — `?v=<stamp>&turn=upright`, `?turn=upright` — are served, whatever the stamp; the plain path's query is left as it was", async () => {
    expect((await get(`${CARD}.png`, "?turn=upright")).status).toBe(200);
    // Any stamp, not only the card's (an export's URL outlives a re-bake).
    expect((await get(`${CARD}.png`, "?v=1764567890123&turn=upright")).status).toBe(200);
    // The plain path still proxies whatever it is asked (a pre-existing
    // hole, cheap there — the route's header says so).
    expect((await get(`${CARD}.png`, "?v=1&x=1")).status).toBe(200);
  });

  it("the route never loads sharp or the frame profiles up front — walked through its whole STATIC import graph; the turn's module is imported on the upright path only", async () => {
    const { graph, external } = staticImportGraph("app/render-cdn/[...path]/route.ts");
    // No module that loads sharp: sharp itself, the turn, the thumb maker…
    expect([...external]).not.toContain("sharp");
    for (const forbidden of ["lib/render/upright-image.ts", "lib/cards/render-thumb.ts", "lib/cards/template-layout.ts", "lib/cards/card-orientation.ts", "lib/render/card-image.tsx"]) {
      expect(graph.has(forbidden), forbidden).toBe(false);
    }
    // …and nothing in the graph that imports sharp itself.
    for (const [file, specs] of graph) expect(specs.includes("sharp"), file).toBe(false);
    expect(readRepo("app/render-cdn/[...path]/route.ts")).toContain('await import("@/lib/render/upright-image")');
  });

  it("the import walk sees a bare import and a transitive one (so a mutation that adds either fails the test above)", () => {
    expect(staticSpecifiers('import "sharp";\nimport { x } from "@/lib/cards/render-thumb";\nconst y = await import("z");\nimport type { T } from "w";')).toEqual([
      "sharp",
      "@/lib/cards/render-thumb",
    ]);
    // render-thumb loads sharp: reached through it, the walk finds sharp.
    const { graph, external } = staticImportGraph("lib/cards/render-thumb.ts");
    expect(external.has("sharp")).toBe(true);
    expect(graph.get("lib/cards/render-thumb.ts")).toContain("sharp");
  });
});

describe("GET /render-cdn …&turn=upright — the object's body under the busy rules", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    warn.mockRestore();
  });
  const getThroughRetries = async () => {
    const pending = get(`${CARD}.png`);
    await vi.runAllTimersAsync();
    return pending;
  };
  /** An image answer whose body never finishes (`cancel` recorded). */
  const stalled = (cancelled: { count: number }) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([137, 80, 78, 71]));
        },
        cancel() {
          cancelled.count += 1;
        },
      }),
      { status: 200, headers: { "content-type": "image/png" } },
    );
  /** An image answer whose body breaks off. */
  const dropped = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.error(new TypeError("terminated"));
        },
      }),
      { status: 200, headers: { "content-type": "image/png" } },
    );

  it("a body that stalls is busy storage: cancelled (not awaited), the card read again, one more try — served turned", async () => {
    const cancelled = { count: 0 };
    fetchMock.mockImplementationOnce(async () => stalled(cancelled));
    const res = await getThroughRetries();
    expect(res.status).toBe(200);
    expect(cancelled.count).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Before, before the second try, and after the turn.
    expect(db.calls).toHaveLength(3);
    expect(warn).not.toHaveBeenCalled();
  });

  it("a body that breaks off is busy storage too; still broken on the second try → 503 no-store and ONE log line", async () => {
    fetchMock.mockImplementation(async () => dropped());
    const res = await getThroughRetries();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Vercel-Cache-Tag")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(`[render-cdn] storage had no answer for ${OWNER}/${CARD}.png: body dropped`);
  });

  it("two stalls → 503 no-store, one log line naming the body timeout", async () => {
    fetchMock.mockImplementation(async () => stalled({ count: 0 }));
    const res = await getThroughRetries();
    expect(res.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(`[render-cdn] storage had no answer for ${OWNER}/${CARD}.png: body timeout`);
  });

  it("a declared length past the cap is cancelled unread: 503 no-store, no turn, no retry", async () => {
    const cancelled = { count: 0 };
    fetchMock.mockImplementation(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            // Nothing ever arrives: an answer read would hang until the clock.
            pull: () => new Promise<void>(() => {}),
            cancel() {
              cancelled.count += 1;
            },
          }),
          { status: 200, headers: { "content-type": "image/png", "content-length": String(26 * 1024 * 1024) } },
        ),
    );
    const res = await getThroughRetries();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(cancelled.count).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/could not turn .* upright: source of 27262976 bytes/));
  });

  it("an undeclared body is cut off at the cap: cancelled there, 503 no-store", async () => {
    const cancelled = { count: 0 };
    let sent = 0;
    const chunk = new Uint8Array(9 * 1024 * 1024);
    fetchMock.mockImplementation(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              sent += 1;
              controller.enqueue(chunk);
            },
            cancel() {
              cancelled.count += 1;
            },
          }),
          { status: 200, headers: { "content-type": "image/png" } },
        ),
    );
    const res = await getThroughRetries();
    expect(res.status).toBe(503);
    expect(cancelled.count).toBe(1);
    // Three 9 MB chunks pass 25 MB: it stops there, never reading on.
    expect(sent).toBeLessThanOrEqual(4);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

