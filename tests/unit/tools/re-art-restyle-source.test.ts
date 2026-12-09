import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// The pictures a restyle starts from (Re-art deck, 0212), fetched by the
// SERVER — so each is held to an address the server may fetch:
//
//   * a card's own stored art (lib/tools/re-art/restyle-source.ts): the
//     column is its owner's to write, so only the app's own storage (and
//     Scryfall) is ever requested — never an address a card names;
//   * a printing's art (lib/scryfall/art-crop.ts fetchScryfallArtCrop):
//     the ART CROP alone, never the print scan (a restyle of a whole card
//     would repaint its frame and text), charged to the caller's art quota
//     only once a picture resolved, and never stored (the module holds no
//     storage writer: the one that stores a printing's picture is
//     import-art.ts, whose callers count an upload).
// ---------------------------------------------------------------------------

const m = vi.hoisted(() => ({
  fetchImage: vi.fn(),
  log: vi.fn(),
  quality: vi.fn(),
}));

vi.mock("@/lib/scryfall/client", () => ({ fetchScryfallImage: m.fetchImage, assessPrintImageQuality: m.quality }));
vi.mock("@/lib/scryfall/rate-limit", () => ({ logScryfallCall: m.log }));

import { fetchStoredArt, storedArtExists } from "@/lib/tools/re-art/restyle-source";
import { fetchScryfallArtCrop } from "@/lib/scryfall/art-crop";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ScryfallCard } from "@/lib/scryfall/client";

const OWN = "https://x.supabase.co/storage/v1/object/public/card-art/u1/mine.png";
const answer = (body: Uint8Array, contentType = "image/png", ok = true) =>
  ({ ok, headers: new Headers({ "content-type": contentType }), arrayBuffer: async () => body.buffer }) as unknown as Response;

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  m.quality.mockReturnValue("ok");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a card's own stored art", () => {
  it("is fetched from the app's own storage, as the image it is", async () => {
    const fetched = vi.fn(async (...args: [string, RequestInit?]) => answer(new Uint8Array([1, 2, 3, args.length])));
    vi.stubGlobal("fetch", fetched);
    const art = await fetchStoredArt(OWN);
    expect(art).toEqual({ bytes: new Uint8Array([1, 2, 3, 2]), contentType: "image/png" });
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0][0]).toBe(OWN);
    // The address was judged, not where it leads: no redirect is followed.
    expect(fetched.mock.calls[0][1]).toMatchObject({ redirect: "error" });
  });

  it("a file the server says is too large is not read at all", async () => {
    const body = vi.fn(async () => new Uint8Array([1]).buffer);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, headers: new Headers({ "content-type": "image/png", "content-length": String(26 * 1024 * 1024) }), arrayBuffer: body }) as unknown as Response),
    );
    expect(await fetchStoredArt(OWN)).toBeNull();
    expect(body).not.toHaveBeenCalled();
  });

  it("an address the server may not fetch is never requested: another host, plain http, a site path, nothing", async () => {
    const fetched = vi.fn(async () => answer(new Uint8Array([1])));
    vi.stubGlobal("fetch", fetched);
    for (const address of [
      "https://elsewhere.example/art.png",
      "http://x.supabase.co/storage/v1/object/public/card-art/u1/mine.png",
      "https://pipglyph.com/defaults/avatars/avatar-18.webp",
      "/defaults/avatars/avatar-18.webp",
      "file:///etc/passwd",
      "",
      null,
      undefined,
    ]) {
      expect(await fetchStoredArt(address)).toBeNull();
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it("anything but a picture is no art: a refused request, a page, nothing at all, a failed connection", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(new Uint8Array([1]), "image/png", false)));
    expect(await fetchStoredArt(OWN)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => answer(new Uint8Array([1]), "text/html")));
    expect(await fetchStoredArt(OWN)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => answer(new Uint8Array())));
    expect(await fetchStoredArt(OWN)).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connect ETIMEDOUT");
      }),
    );
    expect(await fetchStoredArt(OWN)).toBeNull();
  });
});

describe("a printing's art", () => {
  const CROP = "https://cards.scryfall.io/art_crop/front/8/2/824b.jpg";
  const BACK = "https://cards.scryfall.io/art_crop/back/8/2/824b.jpg";
  const card = (over: Partial<ScryfallCard> = {}) =>
    ({ id: "sf-1", name: "Krenko, Mob Boss", image_uris: { art_crop: CROP, normal: "https://cards.scryfall.io/normal/front/8/2/824b.jpg" }, ...over }) as ScryfallCard;
  const picture = (bytes = [5, 5]) => ({ blob: new Blob([new Uint8Array(bytes)]), contentType: "image/jpeg" });

  it("is the art crop — never the print scan — charged to the restyle's own quota once it is in hand, and never stored", async () => {
    m.fetchImage.mockResolvedValue(picture());
    const art = await fetchScryfallArtCrop("u1", card(), "front");
    expect(art).toEqual({ ok: true, bytes: new Uint8Array([5, 5]), contentType: "image/jpeg" });
    expect(m.fetchImage).toHaveBeenCalledWith(CROP);
    // Its own action — never import_art (150 a day free, for art a maker keeps).
    expect(m.log.mock.calls).toEqual([["u1", "restyle_art"]]);
    expect(m.fetchImage.mock.invocationCallOrder[0]).toBeLessThan(m.log.mock.invocationCallOrder[0]);
    // Never stored: the module holds no storage writer at all.
    const source = readFileSync(join(process.cwd(), "lib/scryfall/art-crop.ts"), "utf8");
    expect(source).not.toMatch(/user-storage|userFolder|\.upload\(|createAdminClient/);
  });

  it("a printing with only a print scan has no art to restyle: nothing is fetched or charged", async () => {
    const result = await fetchScryfallArtCrop("u1", card({ image_uris: { normal: "https://cards.scryfall.io/normal/front/8/2/824b.jpg" } } as Partial<ScryfallCard>), "front");
    expect(result).toEqual({ ok: false, error: "Scryfall has no art for this card to restyle." });
    expect(m.fetchImage).not.toHaveBeenCalled();
    expect(m.log).not.toHaveBeenCalled();
  });

  it("a double-faced card's faces each have their own art; a card with one face has no back", async () => {
    m.fetchImage.mockResolvedValue(picture());
    const dfc = card({ image_uris: undefined, card_faces: [{ image_uris: { art_crop: CROP } }, { image_uris: { art_crop: BACK } }] } as Partial<ScryfallCard>);
    await fetchScryfallArtCrop("u1", dfc, "front");
    await fetchScryfallArtCrop("u1", dfc, "back");
    expect(m.fetchImage.mock.calls.map(([address]) => address)).toEqual([CROP, BACK]);
    m.log.mockClear();
    expect(await fetchScryfallArtCrop("u1", card(), "back")).toEqual({ ok: false, error: "This card has no back face." });
    expect(m.log).not.toHaveBeenCalled();
  });

  it("a placeholder scan, a download that fails and an empty file are each said, never repainted", async () => {
    m.quality.mockReturnValueOnce("unusable");
    expect(await fetchScryfallArtCrop("u1", card(), "front")).toMatchObject({ ok: false, error: expect.stringMatching(/placeholder image/) });
    expect(m.fetchImage).not.toHaveBeenCalled();
    m.fetchImage.mockResolvedValueOnce(null);
    expect(await fetchScryfallArtCrop("u1", card(), "front")).toMatchObject({ ok: false, error: expect.stringMatching(/Could not download/) });
    m.fetchImage.mockResolvedValueOnce(picture([]));
    expect(await fetchScryfallArtCrop("u1", card(), "front")).toMatchObject({ ok: false, error: expect.stringMatching(/can't be used/) });
    // None of them spent the quota: only a picture in hand does.
    expect(m.log).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Whether a picture Re-art has on record is still in storage (0215) — asked
// before an earlier picture is put back on a card. A row from before
// pictures were kept can name a file the tool removed since; a card must
// never be given a dead picture, and "storage was busy" must never read as
// "gone" (the picture would be taken off the list for good).
// ---------------------------------------------------------------------------

describe("whether a stored picture is still there", () => {
  const status = (code: number) => ({ ok: code >= 200 && code < 300, status: code, headers: new Headers() }) as unknown as Response;
  let fetched: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks the object's own address with a HEAD — no body, no redirect followed, five seconds", async () => {
    fetched.mockResolvedValue(status(200));
    expect(await storedArtExists(OWN)).toBe("yes");
    expect(fetched).toHaveBeenCalledTimes(1);
    const [address, options] = fetched.mock.calls[0];
    expect(address).toBe(OWN);
    expect(options).toMatchObject({ method: "HEAD", redirect: "error", cache: "no-store" });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it("storage saying it isn't there is “no”", async () => {
    for (const code of [400, 404, 410]) {
      fetched.mockResolvedValue(status(code));
      expect(await storedArtExists(OWN), String(code)).toBe("no");
    }
  });

  it("storage that is busy, broken or silent is “unknown” — never “no”", async () => {
    for (const code of [408, 429, 500, 502, 503]) {
      fetched.mockResolvedValue(status(code));
      expect(await storedArtExists(OWN), String(code)).toBe("unknown");
    }
    fetched.mockRejectedValue(new Error("timeout"));
    expect(await storedArtExists(OWN)).toBe("unknown");
  });

  it("a picture that is no object of our storage (a built-in one) was never ours to remove: “yes”, and nothing is requested", async () => {
    for (const url of ["https://pipglyph.com/defaults/banners/banner-07.webp", "https://elsewhere.example/art.png", "/defaults/avatars/avatar-01.webp"]) {
      expect(await storedArtExists(url), url).toBe("yes");
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it("no address at all is “no”", async () => {
    expect(await storedArtExists(null)).toBe("no");
    expect(await storedArtExists("")).toBe("no");
    expect(fetched).not.toHaveBeenCalled();
  });
});
