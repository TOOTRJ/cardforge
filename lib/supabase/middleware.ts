import { createServerClient } from "@supabase/ssr";
import { isSupabaseAuthCookieName } from "@/lib/supabase/session-cookie";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/supabase";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";
import { REFERRAL_PARAM, normalizeReferralCode } from "@/lib/referrals/rules";
import { getSupabaseEnv, isSupabaseConfigured } from "./env";
import { forgetVerified, rememberVerified, wasVerifiedRecently } from "./verified-sessions";

// /gallery and /decks are the PUBLIC community browses and are not
// protected. Personal libraries live under /dashboard and are covered by
// the /dashboard prefix.
// /create: proxy.ts rewrites COOKIE-LESS visitors to the guest creator before
// this runs, so the no-cookie fast path below never sees /create; a visitor
// whose cookie no longer holds a valid session gets the login redirect here,
// which proxy.ts turns into the guest creator too (carrying this response's
// cookies: the dead session's clears).
//
// Every signed-in-only route is listed so a signed-out visitor keeps their
// destination (`/login?redirectTo=…`). The (app) layout's own bare
// redirect("/login") stays as defense in depth, but it cannot know the path.
const PROTECTED_PREFIXES = [
  "/dashboard",
  "/create",
  "/settings",
  "/onboarding",
  "/feed",
  "/notifications",
  "/messages",
  "/feedback",
  "/admin",
];
// /card/… and /deck/… are public; only their editors are private.
const PROTECTED_PATTERN = /^\/(card|deck)\/.+\/edit\/?$/;
const AUTH_REDIRECT_PREFIXES = ["/login", "/signup"];

function pathMatches(path: string, prefixes: readonly string[]) {
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

function isProtectedPath(path: string) {
  return pathMatches(path, PROTECTED_PREFIXES) || PROTECTED_PATTERN.test(path);
}

function loginRedirect(request: NextRequest) {
  const redirectUrl = request.nextUrl.clone();
  const destination = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  redirectUrl.pathname = "/login";
  redirectUrl.search = "";
  redirectUrl.searchParams.set("redirectTo", destination);
  // A friend's link to a page that needs a sign-in: the code is buried in
  // `redirectTo`, where nothing reads it — the login page's own address
  // carries it too, so it is captured there.
  const code = normalizeReferralCode(request.nextUrl.searchParams.get(REFERRAL_PARAM));
  if (code) redirectUrl.searchParams.set(REFERRAL_PARAM, code);
  return NextResponse.redirect(redirectUrl);
}

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // If Supabase isn't configured, let everything through. Protected pages
  // will render their own friendly "configure Supabase" state.
  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  // No Supabase auth cookie → anonymous visitor → there is no session to
  // refresh and nothing to ask Supabase. Protected pages still get their
  // login redirect; auth pages need no redirect for a signed-out viewer.
  // Signed-in users (cookie present) take the path below.
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => isSupabaseAuthCookieName(c.name));
  if (!hasAuthCookie) {
    if (isProtectedPath(path)) return loginRedirect(request);
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  // How often this request's client wrote cookies (a refreshed token, a
  // cleared session) — see where a confirmed token is remembered below.
  let cookieWrites = 0;

  const { url, anonKey } = getSupabaseEnv();
  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookieWrites += 1;
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // 1. Read the session the cookie holds. `getSession()` asks Supabase for
  //    nothing while the access token has more than 90 seconds left, and
  //    refreshes it once it hasn't — writing the new cookies through setAll,
  //    which a Server Component can't do (the reason the proxy touches the
  //    session at all). A session whose refresh Supabase refuses is cleared
  //    by it. Only the token is read — never `session.user`, which nobody
  //    has verified. A failure here (Supabase unreachable) is no session.
  let accessToken: string | null = null;
  try {
    const { data } = await supabase.auth.getSession();
    accessToken = data.session?.access_token ?? null;
  } catch {
    accessToken = null;
  }

  const isProtected = isProtectedPath(path);
  const isAuthPage = pathMatches(path, AUTH_REDIRECT_PREFIXES);

  // 2. Is the session real? Ask Supabase (`getUser()`: a network call — a
  //    median 118 ms and a billed call, on EVERY request with a cookie
  //    until 2026-12) unless it confirmed this exact token in the last five
  //    minutes (lib/supabase/verified-sessions.ts). `getUser()` also clears
  //    a session Supabase no longer knows — on every path, public ones too:
  //    a page that reads through the cookie's client (the owner's private
  //    card or deck) must stop drawing for a session revoked elsewhere, and
  //    the database alone would honour its token until it runs out.
  //
  //    A sign-in page ALWAYS asks: it redirects a signed-in visitor AWAY,
  //    and a session revoked a minute ago, remembered as live, would bounce
  //    between /login and the page that sent it there.
  let signedIn = false;
  if (accessToken) {
    if (!isAuthPage && wasVerifiedRecently(accessToken)) {
      signedIn = true;
    } else {
      const writesBefore = cookieWrites;
      try {
        const result = await supabase.auth.getUser();
        signedIn = Boolean(result.data.user);
      } catch {
        signedIn = false;
      }
      if (!signedIn) {
        forgetVerified(accessToken);
      } else if (cookieWrites === writesBefore) {
        // Remembered only AFTER the answer, and only when no cookie moved
        // during the call: `getUser()` reads the session again, and a token
        // refreshed in between is not the one read above.
        rememberVerified(accessToken);
      }
    }
  }

  if (!signedIn && isProtected) {
    // Carry the cookies written above — a dead session's clears — or the
    // stale cookie outlives the redirect.
    const redirect = loginRedirect(request);
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  }

  if (signedIn && isAuthPage) {
    // Already signed in: go where the login link was headed, not always the
    // dashboard (an expired tab re-opening /login?redirectTo=/create).
    const destination = new URL(
      safeRedirectPath(request.nextUrl.searchParams.get("redirectTo")),
      request.nextUrl.origin,
    );
    // Carry the cookies written above: a token refreshed on this very
    // request would otherwise be dropped, and the browser would follow the
    // redirect with a refresh token Supabase has already used.
    const redirect = NextResponse.redirect(destination);
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  }

  return response;
}
