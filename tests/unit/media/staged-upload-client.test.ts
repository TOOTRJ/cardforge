import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// The browser half of a profile picture or cover upload: the early check,
// then start → PUT to the signed URL in the PRIVATE staging bucket → finish
// (lib/media/staged-upload-client.ts, the one browser module that touches
// Storage). An 8 MB avatar or a 5 MB cover is past a Vercel Function's
// 4.5 MB request body, so the bytes never ride an action — and neither
// helper throws: every failure is a message its caller shows.
// ---------------------------------------------------------------------------

const MIB = 1024 * 1024;
const USER = "11111111-1111-4111-8111-111111111111";

const browser = vi.hoisted(() => ({
  buckets: [] as string[],
  puts: [] as { path: string; token: string; file: File; opts: unknown }[],
  putError: null as null | { message?: string; statusCode?: string | number },
  putThrows: false,
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: {
      from: (bucket: string) => {
        browser.buckets.push(bucket);
        return {
          uploadToSignedUrl: async (path: string, token: string, file: File, opts: unknown) => {
            if (browser.putThrows) throw new Error("network");
            browser.puts.push({ path, token, file, opts });
            return browser.putError ? { data: null, error: browser.putError } : { data: { path, fullPath: path }, error: null };
          },
        };
      },
    },
  }),
}));

const actions = vi.hoisted(() => ({
  startCover: vi.fn(),
  finishCover: vi.fn(),
  startProfile: vi.fn(),
  finishProfile: vi.fn(),
}));
vi.mock("@/lib/media/upload-cover-server", () => ({
  startCoverUploadAction: actions.startCover,
  finishCoverUploadAction: actions.finishCover,
}));
vi.mock("@/lib/profile/upload-server", () => ({
  startProfileMediaUploadAction: actions.startProfile,
  finishProfileMediaUploadAction: actions.finishProfile,
}));

import { uploadCoverImage } from "@/lib/media/upload-cover";
import { uploadProfileMediaFile } from "@/lib/profile/media-upload-client";

const COVER_NAME = "22222222-2222-4222-8222-222222222222.cover.upload";
const PROFILE_NAME = "22222222-2222-4222-8222-222222222222.profile.upload";
const started = (name: string) => ({ ok: true, name, path: `${USER}/${name}`, token: "signed-token" });
const COVER_DONE = { ok: true, publicUrl: `https://storage.test/set-covers/${USER}/a.webp`, path: `${USER}/a.webp`, width: 1600, height: 900 };
const PROFILE_DONE = { ok: true, publicUrl: `https://storage.test/profile-media/${USER}/avatar-a.png` };

const CONNECTION = "The upload didn't go through — check your connection and try again.";
const TYPE = "Only PNG, JPEG, WebP, and GIF images are allowed.";

const file = (size: number, type = "image/png") => new File([new Uint8Array(size)], "picture", { type });

beforeEach(() => {
  browser.buckets.length = 0;
  browser.puts.length = 0;
  browser.putError = null;
  browser.putThrows = false;
  actions.startCover.mockReset().mockResolvedValue(started(COVER_NAME));
  actions.finishCover.mockReset().mockResolvedValue(COVER_DONE);
  actions.startProfile.mockReset().mockResolvedValue(started(PROFILE_NAME));
  actions.finishProfile.mockReset().mockResolvedValue(PROFILE_DONE);
});

const FLOWS = [
  {
    label: "uploadCoverImage",
    max: 5 * MIB,
    tooLarge: "Cover image must be 5 MB or smaller.",
    done: COVER_DONE,
    name: COVER_NAME,
    run: (f: File) => uploadCoverImage(USER, f, { purpose: "deck-cover" }),
    start: actions.startCover,
    finish: actions.finishCover,
    startArgs: (f: File) => [{ size: f.size, type: f.type }],
    finishArgs: [COVER_NAME, "deck-cover"],
  },
  {
    label: "uploadProfileMediaFile",
    max: 8 * MIB,
    tooLarge: "Image must be 8 MB or smaller.",
    done: PROFILE_DONE,
    name: PROFILE_NAME,
    run: (f: File) => uploadProfileMediaFile("banner", f),
    start: actions.startProfile,
    finish: actions.finishProfile,
    startArgs: (f: File) => [{ kind: "banner", size: f.size, type: f.type }],
    finishArgs: ["banner", PROFILE_NAME],
  },
];

describe.each(FLOWS)("$label", (flow) => {
  it("uploads a file past a Function's 4.5 MB body: start → PUT into the private staging bucket → finish", async () => {
    const big = file(flow.max, "image/jpeg");
    expect(await flow.run(big)).toEqual(flow.done);
    expect(flow.start).toHaveBeenCalledWith(...flow.startArgs(big));
    expect(browser.buckets).toEqual(["card-art-incoming"]);
    expect(browser.puts).toHaveLength(1);
    expect(browser.puts[0]).toMatchObject({ path: `${USER}/${flow.name}`, token: "signed-token", opts: { contentType: "image/jpeg", upsert: false } });
    expect(browser.puts[0].file).toBe(big);
    expect(flow.finish).toHaveBeenCalledWith(...flow.finishArgs);
  });

  it("refuses a file over its own cap, a non-image, an undeclared type and an empty file — before any call", async () => {
    expect(await flow.run(file(flow.max + 1))).toEqual({ ok: false, error: flow.tooLarge });
    expect(await flow.run(file(10, "text/plain"))).toEqual({ ok: false, error: TYPE });
    expect(await flow.run(file(10, "image/svg+xml"))).toEqual({ ok: false, error: TYPE });
    expect(await flow.run(file(10, ""))).toEqual({ ok: false, error: TYPE });
    expect(await flow.run(file(0))).toEqual({ ok: false, error: "Empty file." });
    expect(flow.start).not.toHaveBeenCalled();
    expect(browser.puts).toEqual([]);
  });

  it("passes the start's refusal through (the rate limit's typed error included) and stops", async () => {
    const limited = { ok: false, error: "You're uploading too fast — try again in a minute.", code: "UPLOAD_RATE_LIMITED", retryAfterSeconds: 17 };
    flow.start.mockResolvedValue(limited);
    expect(await flow.run(file(1000))).toEqual(limited);
    expect(browser.puts).toEqual([]);
    expect(flow.finish).not.toHaveBeenCalled();
  });

  it("a refused PUT is the path's own message, and no finish is attempted", async () => {
    browser.putError = { statusCode: "413", message: "The object exceeded the maximum allowed size" };
    expect(await flow.run(file(1000))).toEqual({ ok: false, error: flow.tooLarge });
    browser.putError = { statusCode: "415", message: "mime type image/png is not supported" };
    expect(await flow.run(file(1000))).toEqual({ ok: false, error: TYPE });
    browser.putError = { statusCode: "400", message: "invalid signature" };
    expect(await flow.run(file(1000))).toEqual({ ok: false, error: CONNECTION });
    expect(flow.finish).not.toHaveBeenCalled();
  });

  it("the finish's answer is the result (a flagged image included)", async () => {
    const flagged = { ok: false, error: "That image was flagged by our content filter and can't be used." };
    flow.finish.mockResolvedValue(flagged);
    expect(await flow.run(file(1000))).toEqual(flagged);
  });

  it("never throws: a dropped connection at the start, the PUT or the finish is a message", async () => {
    flow.start.mockRejectedValueOnce(new Error("network"));
    await expect(flow.run(file(1000))).resolves.toEqual({ ok: false, error: CONNECTION });
    browser.putThrows = true;
    await expect(flow.run(file(1000))).resolves.toEqual({ ok: false, error: CONNECTION });
    browser.putThrows = false;
    flow.finish.mockRejectedValueOnce(new Error("network"));
    await expect(flow.run(file(1000))).resolves.toEqual({ ok: false, error: CONNECTION });
  });
});

it("a cover with no purpose (a set icon) is finished with none", async () => {
  expect(await uploadCoverImage(USER, file(1000))).toEqual(COVER_DONE);
  expect(actions.finishCover).toHaveBeenCalledWith(COVER_NAME, null);
});
