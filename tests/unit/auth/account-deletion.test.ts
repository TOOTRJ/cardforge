import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// deleteAccountAction — the order matters: refuse unless the user typed
// DELETE; stop Stripe billing FIRST (a deleted subscriber must never keep
// paying); best-effort storage cleanup; hard-delete the auth user; sign the
// browser out. Stripe refusing to cancel keeps the account intact. Once the
// account is gone, every one of its cards' cached copies is dropped: the
// site's own pages IN THE REQUEST (they live a day, and a callback after the
// response is lost with a stopped function), the CDN's copies (share images
// and /render-cdn bakes — tag card-<id>) after the response.
// ---------------------------------------------------------------------------

const s = vi.hoisted(() => ({
  user: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "x@example.test" } as null | { id: string; email: string },
  configured: true,
  stripeConfigured: true,
  customerId: "cus_123" as string | null,
  subs: [] as Array<{ id: string; status: string }>,
  cancelThrows: false,
  deleteError: null as null | { message: string },
  files: { "card-art": [{ name: "a.png" }] } as Record<string, Array<{ name: string }>>,
  removed: [] as Array<[string, string[]]>,
  cancelled: [] as string[],
  signOut: vi.fn(async () => ({ error: null })),
  deleteUser: vi.fn(),
  /** The user's card ids, as the cards table answers them (paged). */
  cardIds: [] as string[],
  cardsError: null as null | { message: string },
  cardPages: [] as Array<[number, number]>,
  /** The card ids handed to the CDN purge (after the response). */
  purged: [] as string[][],
  /** The card ids whose pages and lists were revalidated (in the request). */
  revalidated: [] as string[][],
  purgedPages: [] as string[],
  /** The people whose card-page embeds were expired. */
  embeds: [] as string[][],
  /** Times every card page was expired at once. */
  everyCardPage: 0,
  afterTasks: [] as Array<() => unknown>,
  seq: [] as string[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getCurrentUser: async () => s.user,
  createClient: async () => ({ auth: { signOut: s.signOut } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  isAdminConfigured: () => s.configured,
  createAdminClient: () => ({
    from: (table: string) =>
      table === "cards"
        ? {
            select: () => ({
              eq: () => ({
                order: () => ({
                  range: async (from: number, to: number) => {
                    s.cardPages.push([from, to]);
                    s.seq.push("read:cards");
                    if (s.cardsError) return { data: null, error: s.cardsError };
                    // A server cap of 2 rows: the list must still be complete.
                    return { data: s.cardIds.slice(from, Math.min(to + 1, from + 2)).map((id) => ({ id, slug: `${id}-slug` })), error: null };
                  },
                }),
              }),
            }),
          }
        : {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { stripe_customer_id: s.customerId } }) }),
            }),
          },
    storage: {
      from: (bucket: string) => ({
        list: async () => ({ data: s.files[bucket] ?? [] }),
        remove: async (paths: string[]) => {
          s.removed.push([bucket, paths]);
          s.seq.push(`remove:${bucket}`);
          return { error: null };
        },
      }),
    },
    auth: { admin: { deleteUser: s.deleteUser } },
  }),
}));
vi.mock("@/lib/stripe/client", () => ({
  isStripeConfigured: () => s.stripeConfigured,
  getStripe: () => ({
    subscriptions: {
      list: async () => ({ data: s.subs }),
      cancel: async (id: string, params?: { cancellation_details?: { comment?: string } }) => {
        if (s.cancelThrows) throw new Error("stripe down");
        // The webhook reads this comment to skip the "come back" offer.
        expect(params?.cancellation_details?.comment).toBe("pipglyph:account_deleted");
        s.cancelled.push(id);
      },
    },
  }),
}));
vi.mock("@/lib/billing/entitlements", () => ({ getEntitlements: vi.fn() }));
vi.mock("@/lib/billing/flags", () => ({ isBillingEnabled: () => true }));
vi.mock("next/server", () => ({ after: (task: () => unknown) => void s.afterTasks.push(task) }));
vi.mock("@/lib/cards/revalidate", () => ({
  revalidateHiddenCards: (cards: Array<{ id: string; slug?: string | null; ownerUsername?: string | null }>) => {
    s.revalidated.push(cards.map((card) => card.id));
    s.purgedPages.push(...cards.map((card) => `/card/${card.ownerUsername}/${card.slug}`));
    s.seq.push("revalidate");
  },
  revalidateEveryCardPage: () => {
    s.everyCardPage += 1;
  },
}));
vi.mock("@/lib/cards/cache-purge", () => ({
  purgeCardCdnCache: async (ids: string[]) => {
    s.purged.push(ids);
    s.seq.push("purge");
  },
}));
// Other people's card pages that show the account (a comment, a tile, a
// deck) are static for a day: expired by the person's tag.
vi.mock("@/lib/cache/card-page-embeds", () => ({
  expireProfileEmbeds: (ids: string[]) => {
    s.embeds.push(ids);
    s.seq.push("embeds");
  },
}));
// The handle, read before the account goes, names each card's static page.
vi.mock("@/lib/profile/username", () => ({ lookupUsername: async () => "gone_user" }));

import { deleteAccountAction } from "@/lib/account/actions";

const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeEach(() => {
  s.user = { id: USER, email: "x@example.test" };
  s.configured = true;
  s.stripeConfigured = true;
  s.customerId = "cus_123";
  s.subs = [];
  s.cancelThrows = false;
  s.deleteError = null;
  s.removed = [];
  s.cancelled = [];
  s.signOut.mockClear();
  s.deleteUser.mockReset().mockImplementation(async () => {
    s.seq.push("deleteUser");
    return { error: s.deleteError };
  });
  s.cardIds = [];
  s.cardsError = null;
  s.cardPages = [];
  s.purged = [];
  s.revalidated = [];
  s.purgedPages = [];
  s.embeds = [];
  s.everyCardPage = 0;
  s.afterTasks = [];
  s.seq = [];
});

const runAfterTasks = async () => {
  for (const task of s.afterTasks.splice(0)) await task();
};

describe("deleteAccountAction", () => {
  it("needs a signed-in user and the literal confirmation", async () => {
    s.user = null;
    expect(await deleteAccountAction({ confirm: "DELETE" })).toEqual({ ok: false, error: "You're not signed in." });
    s.user = { id: USER, email: "x@example.test" };
    expect((await deleteAccountAction({ confirm: "delete me" })).ok).toBe(false);
    expect(s.deleteUser).not.toHaveBeenCalled();
  });

  it("refuses without the service role rather than half-deleting", async () => {
    s.configured = false;
    expect((await deleteAccountAction({ confirm: "delete" })).ok).toBe(false);
    expect(s.deleteUser).not.toHaveBeenCalled();
  });

  it("keeps the account when Stripe refuses to cancel a live subscription", async () => {
    s.subs = [{ id: "sub_live", status: "active" }];
    s.cancelThrows = true;
    const result = await deleteAccountAction({ confirm: " DELETE " });
    expect(result.ok).toBe(false);
    expect(s.deleteUser).not.toHaveBeenCalled();
    expect(s.removed).toEqual([]);
  });

  it("cancels every live subscription (skipping ended ones), clears storage, deletes, signs out", async () => {
    s.subs = [
      { id: "sub_live", status: "active" },
      { id: "sub_trial", status: "trialing" },
      { id: "sub_old", status: "canceled" },
      { id: "sub_dead", status: "incomplete_expired" },
    ];
    s.files = { "card-art": [{ name: "a.png" }], "profile-media": [{ name: "avatar.webp" }] };
    expect(await deleteAccountAction({ confirm: "DELETE" })).toEqual({ ok: true });
    expect(s.cancelled).toEqual(["sub_live", "sub_trial"]);
    expect(s.removed).toEqual([
      ["card-art", [`${USER}/a.png`]],
      ["profile-media", [`${USER}/avatar.webp`]],
    ]);
    expect(s.deleteUser).toHaveBeenCalledWith(USER);
    expect(s.signOut).toHaveBeenCalledTimes(1);
  });

  it("skips Stripe entirely for accounts without a customer, and reports a failed delete", async () => {
    s.customerId = null;
    s.subs = [{ id: "sub_live", status: "active" }];
    s.deleteError = { message: "auth down" };
    const result = await deleteAccountAction({ confirm: "DELETE" });
    expect(result).toEqual({
      ok: false,
      error: "Couldn't delete your account. Please try again or contact support.",
    });
    expect(s.cancelled).toEqual([]);
    expect(s.signOut).not.toHaveBeenCalled();
  });

  it("drops every card's cached copies once the account is gone — the site's pages in the request, the CDN after it, the whole list however the server pages it", async () => {
    s.cardIds = ["c1", "c2", "c3", "c4", "c5"];
    expect(await deleteAccountAction({ confirm: "DELETE" })).toEqual({ ok: true });
    // Read before the cascade takes the rows.
    expect(s.seq.indexOf("read:cards")).toBeLessThan(s.seq.indexOf("deleteUser"));
    // IN THE REQUEST, once the account is gone: each card's static page
    // (TODO CP2a) by its path under the owner's handle, the lists, and the
    // other people's card pages that showed the account. They live a day —
    // nothing of it may wait for a callback a stopped function never ends.
    expect(s.revalidated).toEqual([["c1", "c2", "c3", "c4", "c5"]]);
    expect(s.purgedPages).toEqual(["c1", "c2", "c3", "c4", "c5"].map((id) => `/card/gone_user/${id}-slug`));
    expect(s.embeds).toEqual([[USER]]);
    expect(s.seq.indexOf("deleteUser")).toBeLessThan(s.seq.indexOf("revalidate"));
    expect(s.seq.indexOf("revalidate")).toBeLessThan(s.seq.indexOf("embeds"));
    // Only the CDN's copies wait for the response (many purge calls).
    expect(s.purged).toEqual([]);
    await runAfterTasks();
    expect(s.purged).toEqual([["c1", "c2", "c3", "c4", "c5"]]);
    expect(s.seq.at(-1)).toBe("purge");
    // Paged until an empty page, never trusting a short page to be the last.
    expect(s.cardPages.map(([from]) => from)).toEqual([0, 2, 4, 5]);
  });

  it("purges nothing when the account survives, or when there are no cards; a failed card read doesn't stop the deletion", async () => {
    s.cardIds = ["c1"];
    s.deleteError = { message: "auth down" };
    expect((await deleteAccountAction({ confirm: "DELETE" })).ok).toBe(false);
    await runAfterTasks();
    expect(s.purged).toEqual([]);
    expect(s.revalidated).toEqual([]);
    expect(s.embeds).toEqual([]);

    s.deleteError = null;
    s.cardIds = [];
    expect(await deleteAccountAction({ confirm: "DELETE" })).toEqual({ ok: true });
    await runAfterTasks();
    expect(s.purged).toEqual([]);
    expect(s.revalidated).toEqual([]);
    // No cards, yet the account's comments and decks sat on other pages.
    expect(s.embeds).toEqual([[USER]]);
    expect(s.everyCardPage).toBe(0);

    s.cardsError = { message: "read failed" };
    s.cardIds = ["c1"];
    expect(await deleteAccountAction({ confirm: "DELETE" })).toEqual({ ok: true });
    await runAfterTasks();
    expect(s.purged).toEqual([]);
    // The cards it could not read can't be named, and the pages that only
    // LIST one among other people's cards hold no tag of the account's:
    // every card page once, never a deleted card's tile left up for a day.
    expect(s.everyCardPage).toBe(1);
  });
});
