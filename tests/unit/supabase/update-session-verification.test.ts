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
//   * asks whether it is real at most once per access token per five
//     minutes (on this instance) — on EVERY path. A public page is asked
//     about too: `getUser()` is what clears a session revoked elsewhere, and
//     a public page that reads through the cookie's client (the owner's
//     private card or deck) would otherwise draw for it until the token
//     runs out, an hour;
//   * ALWAYS asks on a sign-in page, which redirects a signed-in visitor
//     away — a revoked session remembered as live would bounce between
//     /login and the page that sent it there.
// ---------------------------------------------------------------------------

const COOKIE = "sb-abcdefgh-auth-token";

const s = vi.hoisted(() => ({
  /** The access token of the session the cookie holds; null = no session
   *  the client can use. */
  token: "token-a" as string | null,
  /** With no token: "refused" = a session that is not one, or whose refresh
   *  Supabase refuses — the client CLEARS the cookie; "undecodable" = a
   *  cookie it cannot even decode, which it treats as absent and leaves
   *  alone (as it always did). */
  dead: "refused" as "refused" | "undecodable",
  /** Does Supabase still know the session? */
  live: true,
  /** getSession() finds the token about to run out and refreshes to this. */
  refreshTo: null as string | null,
  /** getUser()'s own read of the session refreshes to this. */
  refreshInGetUser: null as string | null,
  getUserThrows: false,
  /** Supabase unreachable while a token is refreshed: the client throws. */
  getSessionThrows: false,
  /** getUser() waits for this before it answers (two requests at once). */
  gate: null as Promise<void> | null,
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
          if (s.getSessionThrows) throw new TypeError("fetch failed");
          if (s.token === null) {
            if (s.dead === "refused") write("");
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
          if (s.gate) await s.gate;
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
/** Lets every pending promise run (setImmediate is not faked here). */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const locationOf = (response: Response) => response.headers.get("location");
const pathOf = (response: Response) => new URL(locationOf(response) ?? "http://none/none").pathname;

const PUBLIC = ["/", "/gallery", "/card/ember-sphinx/storm-drake", "/pricing", "/api/me", "/api/version", "/api/ai/jobs", "/auth/callback"];
const PROTECTED = ["/dashboard", "/create", "/settings", "/onboarding", "/feed", "/notifications", "/messages/abc", "/feedback", "/admin/users", "/card/storm-drake/edit", "/deck/burn/edit"];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
  s.token = "token-a";
  s.dead = "refused";
  s.live = true;
  s.getSessionThrows = false;
  s.gate = null;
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

describe("every page and route", () => {
  it("asks once per token, then takes it as confirmed for five minutes — public pages, API routes and protected pages alike", async () => {
    for (const path of [...PUBLIC, ...PROTECTED, ...PUBLIC]) {
      const response = await updateSession(request(path));
      expect(locationOf(response), path).toBeNull();
    }
    expect(s.getSessionCalls).toBe(PUBLIC.length * 2 + PROTECTED.length);
    expect(s.getUserCalls).toBe(1);

    vi.setSystemTime(Date.now() + VERIFIED_FOR_MS - 1);
    await updateSession(request("/gallery"));
    expect(s.getUserCalls).toBe(1);
    vi.setSystemTime(Date.now() + 1);
    await updateSession(request("/gallery"));
    expect(s.getUserCalls).toBe(2);
  });

  it("a public page's question is the one a protected page then leans on, and the other way round", async () => {
    await updateSession(request("/api/me"));
    await updateSession(request("/dashboard"));
    expect(s.getUserCalls).toBe(1);
    resetVerifiedSessions();
    await updateSession(request("/dashboard"));
    await updateSession(request("/card/ember-sphinx/storm-drake"));
    expect(s.getUserCalls).toBe(2);
  });

  it("refreshes a token that is about to run out, hands the new cookies on, and asks about the new token", async () => {
    await updateSession(request("/gallery"));
    s.refreshTo = "token-b";
    const response = await updateSession(request("/gallery"));
    expect(response.cookies.get(COOKIE)?.value).toBe("session:token-b");
    expect(locationOf(response)).toBeNull();
    expect(s.getUserCalls).toBe(2);
  });
});

describe("a public page or an API route", () => {
  it("a session Supabase no longer knows is CLEARED there too: the page behind it reads as a signed-out visitor", async () => {
    // The owner's private card or deck is read through the cookie's client
    // with no question of its own; the database honours the token until it
    // runs out. So the proxy's question is what ends a revoked session here.
    s.live = false;
    for (const path of ["/card/ember-sphinx/storm-drake", "/deck/burn", "/api/me"]) {
      const incoming = request(path);
      const response = await updateSession(incoming);
      expect(locationOf(response), path).toBeNull();
      expect(response.headers.get("set-cookie"), path).toContain(`${COOKIE}=;`);
      // …on THIS request: what the page reads is already the cleared cookie.
      expect(incoming.cookies.get(COOKIE)?.value, path).toBe("");
    }
    expect(s.getUserCalls).toBe(3);
    expect(verifiedSessionCount()).toBe(0);
  });

  it("a session revoked INSIDE the five minutes is cleared once they are over (and not before: the trade)", async () => {
    await updateSession(request("/card/ember-sphinx/storm-drake"));
    s.live = false;

    vi.setSystemTime(Date.now() + VERIFIED_FOR_MS - 1);
    const inside = await updateSession(request("/card/ember-sphinx/storm-drake"));
    expect(inside.headers.get("set-cookie")).toBeNull();
    expect(s.getUserCalls).toBe(1);

    vi.setSystemTime(Date.now() + 1);
    const after = await updateSession(request("/card/ember-sphinx/storm-drake"));
    expect(after.headers.get("set-cookie")).toContain(`${COOKIE}=;`);
    expect(locationOf(after)).toBeNull();
    expect(s.getUserCalls).toBe(2);
  });

  it("a session the client cannot use is cleared with no call and no redirect", async () => {
    s.token = null;
    const response = await updateSession(request("/gallery"));
    expect(response.headers.get("set-cookie")).toContain(`${COOKIE}=;`);
    expect(locationOf(response)).toBeNull();
    expect(s.getUserCalls).toBe(0);
  });

  it("a cookie the client cannot decode is left as it is: no call, no redirect, nothing written", async () => {
    s.token = null;
    s.dead = "undecodable";
    const response = await updateSession(request("/gallery"));
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(locationOf(response)).toBeNull();
    expect(s.getUserCalls).toBe(0);
  });

  it("Supabase unreachable while the session is read is no session — never an error page", async () => {
    s.getSessionThrows = true;
    const response = await updateSession(request("/gallery"));
    expect(response.status).toBe(200);
    expect(locationOf(response)).toBeNull();
    expect(s.getUserCalls).toBe(0);
    expect(pathOf(await updateSession(request("/dashboard")))).toBe("/login");
    expect(verifiedSessionCount()).toBe(0);
  });

  it("a call that fails clears nothing and remembers nothing: the page still renders, asked again next time", async () => {
    s.getUserThrows = true;
    const response = await updateSession(request("/gallery"));
    expect(locationOf(response)).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(verifiedSessionCount()).toBe(0);
    s.getUserThrows = false;
    await updateSession(request("/gallery"));
    expect(s.getUserCalls).toBe(2);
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

  it("a session the client cannot use is sent to /login with no call at all, its cookie cleared", async () => {
    s.token = null;
    const response = await updateSession(request("/create"));
    expect(pathOf(response)).toBe("/login");
    expect(response.headers.get("set-cookie")).toContain(`${COOKIE}=;`);
    expect(s.getUserCalls).toBe(0);
  });

  it("a cookie the client cannot decode is sent to /login with no call (and is left, as it always was)", async () => {
    s.token = null;
    s.dead = "undecodable";
    const response = await updateSession(request("/create"));
    expect(pathOf(response)).toBe("/login");
    expect(s.getUserCalls).toBe(0);
  });

  it("two requests at once: the second does not pass on a question the first has not had answered", async () => {
    let open: () => void = () => {};
    s.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const first = updateSession(request("/dashboard"));
    await settle();
    expect(s.getUserCalls).toBe(1);
    const second = updateSession(request("/settings"));
    await settle();
    // Not remembered before the answer: the second asks for itself…
    expect(s.getUserCalls).toBe(2);
    expect(verifiedSessionCount()).toBe(0);
    // …and the answer, when it comes, is "no" for both.
    s.live = false;
    open();
    expect(pathOf(await first)).toBe("/login");
    expect(pathOf(await second)).toBe("/login");
    expect(verifiedSessionCount()).toBe(0);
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

  it("carries a token refreshed on this very request onto its redirect", async () => {
    // Without it the browser follows the redirect with the old cookie — a
    // refresh token Supabase has already used.
    s.refreshTo = "token-b";
    const read = await updateSession(request("/login"));
    expect(pathOf(read)).toBe("/dashboard");
    expect(read.cookies.get(COOKIE)?.value).toBe("session:token-b");

    s.refreshInGetUser = "token-c";
    const asked = await updateSession(request("/signup"));
    expect(pathOf(asked)).toBe("/dashboard");
    expect(asked.cookies.get(COOKIE)?.value).toBe("session:token-c");
  });

  it("a session the client cannot use renders the page: no call, no redirect, cookie cleared", async () => {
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
