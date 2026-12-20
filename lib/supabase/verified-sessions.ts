// The proxy's memory of the sign-ins Supabase has confirmed.
//
// `supabase.auth.getUser()` is a network call to Supabase Auth (a median
// 118 ms from production, 358 ms at the 95th percentile — 2026-12-19). The
// proxy made it on EVERY request that carried a session cookie: about
// 106,000 calls a day, each a wait for the signed-in visitor and a billed
// outbound call. The proxy still has to know the session is real — but not
// to ask again on the very next click.
//
// So an access token Supabase has just confirmed is remembered HERE, in the
// memory of this server instance, for five minutes. The rules:
//   * the WHOLE token is the key. A JWT's signature covers its payload, so a
//     token with another payload under a remembered signature is another
//     string and was never confirmed;
//   * only `updateSession` writes it, and only AFTER a `getUser()` answered
//     with a user for exactly that token;
//   * five minutes is how long a session revoked elsewhere (sign out
//     everywhere, a password change) can still pass the proxy on this
//     instance, on any path. A protected page's own check
//     (`getCurrentUser`) still ends it on that click; a public page that
//     reads through the cookie's client — the owner's private card or deck
//     — draws for it until the five minutes are over. (The database itself
//     honours the token until it runs out, an hour by default, whatever the
//     app does.) A shorter window is more calls; it is this one constant;
//   * it is per instance and lost on a restart: a miss costs one call.

/** How long a confirmed access token is taken as confirmed. Well under the
 *  token's own lifetime (an hour by default). */
export const VERIFIED_FOR_MS = 5 * 60_000;

/** The most tokens one instance remembers; the oldest go first. */
export const MAX_VERIFIED_TOKENS = 2_000;

/** token → when Supabase confirmed it. Insertion order is confirmation
 *  order (a re-confirmed token is re-inserted), so the first key is always
 *  the oldest. */
const verifiedAt = new Map<string, number>();

/** Did Supabase confirm this exact access token, on this instance, within
 *  the last five minutes? */
export function wasVerifiedRecently(accessToken: string, now: number = Date.now()): boolean {
  const at = verifiedAt.get(accessToken);
  if (at === undefined) return false;
  // `now < at`: the clock went back. Ask again rather than trust an age we
  // can't measure.
  if (now < at || now - at >= VERIFIED_FOR_MS) {
    verifiedAt.delete(accessToken);
    return false;
  }
  return true;
}

/** Supabase just answered with a user for this access token. */
export function rememberVerified(accessToken: string, now: number = Date.now()): void {
  verifiedAt.delete(accessToken);
  verifiedAt.set(accessToken, now);
  // Entries past their five minutes sit at the front; drop them, then the
  // oldest live ones while the map is over its size.
  for (const [token, at] of verifiedAt) {
    const expired = now < at || now - at >= VERIFIED_FOR_MS;
    if (!expired && verifiedAt.size <= MAX_VERIFIED_TOKENS) break;
    verifiedAt.delete(token);
  }
}

/** Supabase answered that this access token holds no user. */
export function forgetVerified(accessToken: string): void {
  verifiedAt.delete(accessToken);
}

/** Tests only. */
export function resetVerifiedSessions(): void {
  verifiedAt.clear();
}

/** Tests only. */
export function verifiedSessionCount(): number {
  return verifiedAt.size;
}
