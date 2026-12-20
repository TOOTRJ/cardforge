import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// updateSession (lib/supabase/middleware.ts) — WHEN the proxy asks Supabase
// whether a session is real.
//
// Until 2026-12 it asked on every request that carried a session cookie
// (`getUser()`, a network call: a median 118 ms and a billed outbound call,
// about 106,000 a day). It now:
//   * reads the session from the cookie on every such request
//     (`getSession()`: no call unless the token is about to run out, when it
//     refreshes it and writes the new cookies);
//   * asks NOTHING on a public page or an API route — nothing there depends
//     on the answer, and the page verifies for itself;
//   * asks on a PROTECTED page, but takes a token Supabase confirmed in the
//     last five minutes (on this instance) as confirmed;
//   * ALWAYS asks on a sign-in page, which redirects a signed-in visitor
//     away — a revoked session remembered as live would bounce between
//     /login and the page that sent it there.
// ---------------------------------------------------------------------------

const COOKIE = "sb-abcdefgh-auth-token";

const s = vi.hoisted(() => ({
  /** The access token of the session the cookie holds; null = no session
   *  the client can read or refresh (it clears the cookie). */
  token: "token-a" as string | null,
  /** Does Supabase still know the session? */
  live: true,
  /** getSession() finds the token about to run out and refreshes to this. */
  refreshTo: null as string | null,
  /** getUser()'s own read of the session refreshes to this. */
  refreshInGetUser: null as string | null,
  getUserThrows: false,
  getSessionCalls: 0,
  getUserCalls: 0,
}));

vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseEnv: () => ({ url: "http://supabase.test", anonKey: "anon" }),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: {
      cookies: {
        setAll: (cookies: { name: string; value: string; options: Record<string, unknown> }[]) => void;
      };
    },
  ) => {
    const write = (value: string) =>
      options.cookies.setAll([
        { name: COOKIE, value, options: value ? { path: "/" } : { maxAge: 0, path: "/" } },
      ]);
    return {
      auth: {
        getSession: async () => {
          s.getSessionCalls += 1;
          if (s.token === null) {
            write("");
            return { data: { session: null } };
          }
          if (s.refreshTo) {
            s.token = s.refreshTo;
            s.refreshTo = null;
            write(`session:${s.token}`);
          }
          return {
            data: {
              session: {
                access_token: s.token,
                // Nobody has verified this: the proxy must never read it.
                get user(): never {
                  throw new Error("updateSession read session.user");
                },
              },
            },
          };
        },
        getUser: async () => {
          s.getUserCalls += 1;
          if (s.getUserThrows) throw new Error("fetch failed");
          if (s.refreshInGetUser) {
            s.token = s.refreshInGetUser;
            s.refreshInGetUser = null;
            write(`session:${s.token}`);
          }
          if (!s.live) {
            write("");
            return { data: { user: null } };
          }
          return { data: { user: { id: "u1" } } };
        },
      },
    };
  },
}));

import { updateSession } from "@/lib/supabase/middleware";
import {
  MAX_VERIFIED_TOKENS,
  VERIFIED_FOR_MS,
  forgetVerified,
  rememberVerified,
  resetVerifiedSessions,
  verifiedSessionCount,
  wasVerifiedRecently,
} from "@/lib/supabase/verified-sessions";

const request = (path: string) =>
  new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: `${COOKIE}=session` } });
const locationOf = (response: Response) => response.headers.get("location");
const pathOf = (response: Response) => new URL(locationOf(response) ?? "http://none/none").pathname;

const PUBLIC = ["/", "/gallery", "/card/ember-sphinx/storm-drake", "/pricing", "/api/me", "/api/version", "/api/ai/jobs", "/auth/callback"];
const PROTECTED = ["/dashboard", "/create", "/settings", "/onboarding", "/feed", "/notifications", "/messages/abc", "/feedback", "/admin/users", "/card/storm-drake/edit", "/deck/burn/edit"];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
  s.token = "token-a";
  s.live = true;
  s.refreshTo = null;
  s.refreshInGetUser = null;
  s.getUserThrows = false;
  s.getSessionCalls = 0;
  s.getUserCalls = 0;
  resetVerifiedSessions();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a public page or an API route", () => {
  it("never asks Supabase who the visitor is — it only reads the session", async () => {
    for (const path of PUBLIC) {
      const response = await updateSession(request(path));
      expect(locationOf(response), path).toBeNull();
    }
    expect(s.getSessionCalls).toBe(PUBLIC.length);
    expect(s.getUserCalls).toBe(0);
    // …and confirms nothing a protected page could then lean on.
    expect(verifiedSessionCount()).toBe(0);
  });

  it("still refreshes a token that is about to run out, and hands the new cookies on", async () => {
    s.refreshTo = "token-b";
    const response = await updateSession(request("/gallery"));
    expect(response.cookies.get(COOKIE)?.value).toBe("session:token-b");
    expect(locationOf(response)).toBeNull();
    expect(s.getUserCalls).toBe(0);
  });

  it("still clears a cookie that holds no session, without a redirect", async () => {
    s.token = null;
    const response = await updateSession(request("/gallery"));
    expect(response.headers.get("set-cookie")).toContain(`${COOKIE}=;`);
    expect(locationOf(response)).toBeNull();
    expect(s.getUserCalls).toBe(0);
  });

  it("lets a session Supabase no longer knows through as the hint it always was", async () => {
    s.live = false;
    const response = await updateSession(request("/card/ember-sphinx/storm-drake"));
    expect(locationOf(response)).toBeNull();
    expect(s.getUserCalls).toBe(0);
  });
});

describe("a protected page", () => {
  it("asks once, then takes the same token as confirmed for five minutes", async () => {
    for (const path of PROTECTED) {
      const response = await updateSession(request(path));
      expect(locationOf(response), path).toBeNull();
    }
    expect(s.getUserCalls).toBe(1);

    vi.setSystemTime(Date.now() + VERIFIED_FOR_MS - 1);
    expect(locationOf(await updateSession(request("/dashboard")))).toBeNull();
    expect(s.getUserCalls).toBe(1);

    vi.setSystemTime(Date.now() + 1);
    expect(locationOf(await updateSession(request("/dashboard")))).toBeNull();
    expect(s.getUserCalls).toBe(2);
    // …and that answer starts five more minutes.
    vi.setSystemTime(Date.now() + VERIFIED_FOR_MS - 1);
    await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(2);
  });

  it("asks again about a refreshed token — a new token was never confirmed", async () => {
    await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(1);
    s.refreshTo = "token-b";
    const response = await updateSession(request("/dashboard"));
    expect(response.cookies.get(COOKIE)?.value).toBe("session:token-b");
    expect(s.getUserCalls).toBe(2);
    await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(2);
  });

  it("the whole token is what was confirmed: another payload under the same signature is asked about", async () => {
    s.token = "header.payload-of-u1.signature";
    await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(1);
    s.token = "header.payload-of-someone-else.signature";
    s.live = false;
    const response = await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(2);
    expect(pathOf(response)).toBe("/login");
  });

  it("a session Supabase does not know is sent to /login with its cookie cleared, and is not remembered", async () => {
    s.live = false;
    const response = await updateSession(request("/dashboard/cards?tab=drafts"));
    expect(pathOf(response)).toBe("/login");
    expect(new URL(locationOf(response) ?? "").searchParams.get("redirectTo")).toBe("/dashboard/cards?tab=drafts");
    expect(response.headers.get("set-cookie")).toContain(`${COOKIE}=;`);
    expect(verifiedSessionCount()).toBe(0);
  });

  it("a cookie that holds no session is sent to /login with no call at all", async () => {
    s.token = null;
    const response = await updateSession(request("/create"));
    expect(pathOf(response)).toBe("/login");
    expect(response.headers.get("set-cookie")).toContain(`${COOKIE}=;`);
    expect(s.getUserCalls).toBe(0);
  });

  it("a call that fails is not a sign-in: /login, nothing remembered, asked again next time", async () => {
    s.getUserThrows = true;
    expect(pathOf(await updateSession(request("/dashboard")))).toBe("/login");
    expect(verifiedSessionCount()).toBe(0);
    s.getUserThrows = false;
    expect(locationOf(await updateSession(request("/dashboard")))).toBeNull();
    expect(s.getUserCalls).toBe(2);
  });

  it("a token refreshed DURING the check is not the one read before it: nothing is remembered", async () => {
    s.refreshInGetUser = "token-b";
    const response = await updateSession(request("/dashboard"));
    expect(locationOf(response)).toBeNull();
    expect(response.cookies.get(COOKIE)?.value).toBe("session:token-b");
    expect(verifiedSessionCount()).toBe(0);
    await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(2);
    expect(wasVerifiedRecently("token-b")).toBe(true);
    expect(wasVerifiedRecently("token-a")).toBe(false);
  });

  it("never reads the unverified user the cookie carries", async () => {
    // The fake session's `user` throws on read, on every path in this file.
    for (const path of ["/gallery", "/dashboard", "/login"]) {
      await expect(updateSession(request(path)), path).resolves.toBeDefined();
    }
  });
});

describe("a sign-in page", () => {
  it("always asks, even about a token confirmed a second ago, and sends a signed-in visitor on", async () => {
    await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(1);
    for (const path of ["/login", "/signup", "/login?redirectTo=%2Fcreate"]) {
      const response = await updateSession(request(path));
      expect(locationOf(response), path).not.toBeNull();
    }
    expect(s.getUserCalls).toBe(4);
    expect(pathOf(await updateSession(request("/login?redirectTo=%2Fcreate")))).toBe("/create");
  });

  it("a session revoked inside the five minutes passes a protected page, then ENDS at /login — no bounce", async () => {
    await updateSession(request("/dashboard"));
    s.live = false;

    // The proxy still takes it as confirmed; the page's own check
    // (getCurrentUser) is what sends the visitor to /login.
    expect(locationOf(await updateSession(request("/dashboard")))).toBeNull();

    // /login asks, finds no user, clears the cookie and stays put.
    const login = await updateSession(request("/login"));
    expect(locationOf(login)).toBeNull();
    expect(login.headers.get("set-cookie")).toContain(`${COOKIE}=;`);

    // And the token is forgotten: a protected page asks again at once.
    const calls = s.getUserCalls;
    expect(pathOf(await updateSession(request("/dashboard")))).toBe("/login");
    expect(s.getUserCalls).toBe(calls + 1);
  });

  it("a cookie that holds no session renders the page: no call, no redirect, cookie cleared", async () => {
    s.token = null;
    const response = await updateSession(request("/login"));
    expect(locationOf(response)).toBeNull();
    expect(response.headers.get("set-cookie")).toContain(`${COOKIE}=;`);
    expect(s.getUserCalls).toBe(0);
  });

  it("never skips the question, however recently it asked it", async () => {
    await updateSession(request("/login"));
    await updateSession(request("/login"));
    await updateSession(request("/signup"));
    expect(s.getUserCalls).toBe(3);
  });
});

describe("the memory of confirmed tokens (lib/supabase/verified-sessions.ts)", () => {
  const T0 = 1_800_000_000_000;

  it("holds a token for five minutes, to the millisecond", () => {
    rememberVerified("t", T0);
    expect(wasVerifiedRecently("t", T0)).toBe(true);
    expect(wasVerifiedRecently("t", T0 + VERIFIED_FOR_MS - 1)).toBe(true);
    expect(wasVerifiedRecently("t", T0 + VERIFIED_FOR_MS)).toBe(false);
    // …and an expired entry is gone, not kept for a clock that goes back.
    expect(wasVerifiedRecently("t", T0)).toBe(false);
    expect(verifiedSessionCount()).toBe(0);
  });

  it("knows nothing it was not told, and forgets on request", () => {
    expect(wasVerifiedRecently("t", T0)).toBe(false);
    rememberVerified("t", T0);
    forgetVerified("t");
    expect(wasVerifiedRecently("t", T0)).toBe(false);
  });

  it("a clock that went back is a reason to ask again", () => {
    rememberVerified("t", T0);
    expect(wasVerifiedRecently("t", T0 - 1)).toBe(false);
  });

  it("a five-minute window starts again when a token is confirmed again", () => {
    rememberVerified("t", T0);
    rememberVerified("t", T0 + VERIFIED_FOR_MS - 1);
    expect(wasVerifiedRecently("t", T0 + VERIFIED_FOR_MS + 10)).toBe(true);
    expect(verifiedSessionCount()).toBe(1);
  });

  it("drops entries past their five minutes when a new one arrives", () => {
    rememberVerified("old-1", T0);
    rememberVerified("old-2", T0 + 1);
    rememberVerified("new", T0 + VERIFIED_FOR_MS + 1);
    expect(verifiedSessionCount()).toBe(1);
    expect(wasVerifiedRecently("new", T0 + VERIFIED_FOR_MS + 1)).toBe(true);
  });

  it("never grows past its size: the oldest confirmation goes first", () => {
    for (let i = 0; i < MAX_VERIFIED_TOKENS; i += 1) rememberVerified(`t${i}`, T0 + i);
    expect(verifiedSessionCount()).toBe(MAX_VERIFIED_TOKENS);
    // Confirming t0 again makes t1 the oldest.
    rememberVerified("t0", T0 + MAX_VERIFIED_TOKENS);
    rememberVerified("one-more", T0 + MAX_VERIFIED_TOKENS + 1);
    expect(verifiedSessionCount()).toBe(MAX_VERIFIED_TOKENS);
    expect(wasVerifiedRecently("t1", T0 + MAX_VERIFIED_TOKENS + 1)).toBe(false);
    expect(wasVerifiedRecently("t0", T0 + MAX_VERIFIED_TOKENS + 1)).toBe(true);
    expect(wasVerifiedRecently("one-more", T0 + MAX_VERIFIED_TOKENS + 1)).toBe(true);
  });
});
