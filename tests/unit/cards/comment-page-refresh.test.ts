import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, type ChainAnswer, type ChainCall } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// A comment and the static card page (lib/cards/comments-actions.ts).
//
// The page lives a day for a signed-out visitor, so a comment posted, edited
// or deleted refreshes it at once — by its path. The path needs the card's
// slug and its owner's handle, and the lookup that reads them answers null on
// ANY error. Without a fallback a deleted comment would stay on the page
// until tomorrow (it healed in five minutes before). So a page that can't be
// named is expired by the card's ID — the one tag a card's own page always
// carries (lib/cache/card-page-embeds.ts).
// ---------------------------------------------------------------------------

const CARD = "a0000000-0000-4000-a000-000000000001";
const COMMENT = "c0000000-0000-4000-a000-000000000002";
const USER = "d0000000-0000-4000-a000-000000000003";

const s = vi.hoisted(() => ({
  paths: [] as string[],
  tags: [] as Array<[string, unknown]>,
  /** What the card lookup for the revalidation answers. */
  lookup: "found" as "found" | "error" | "throws" | "missing",
  username: "dev_pro" as string | null,
  client: null as null | { from: (table: string) => unknown },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (route: string) => void s.paths.push(route),
  revalidateTag: (tag: string, profile: unknown) => void s.tags.push([tag, profile]),
  unstable_cache: <T,>(fn: T) => fn,
}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => s.client,
  getCurrentUser: async () => ({ id: USER }),
}));
vi.mock("@/lib/profile/username", () => ({ lookupUsername: async () => s.username }));

import { createCommentAction, deleteCommentAction } from "@/lib/cards/comments-actions";

function client() {
  return chainClient((table: string, calls: ChainCall[]): ChainAnswer => {
    if (table === "card_comments") {
      if (called(calls, "insert")) return { data: { id: COMMENT } };
      if (called(calls, "delete")) return { data: null };
      return { data: { card_id: CARD } };
    }
    // cards: the "may I comment" read, then the lookup for the revalidation.
    if (called(calls, "select", "visibility, owner_id")) return { data: { visibility: "public", owner_id: "someone" } };
    if (s.lookup === "throws") throw new Error("fetch failed");
    if (s.lookup === "error") return { data: null, error: { message: "upstream timeout" } };
    if (s.lookup === "missing") return { data: null };
    return { data: { slug: "the-long-night", owner_id: "someone" } };
  });
}

beforeEach(() => {
  s.paths = [];
  s.tags = [];
  s.lookup = "found";
  s.username = "dev_pro";
  s.client = client().client as never;
});

describe("a comment refreshes its card's static page", () => {
  it("by its path, when the card and its owner's handle can be read", async () => {
    expect(await deleteCommentAction(COMMENT)).toEqual({ ok: true, commentId: COMMENT });
    expect(s.paths).toEqual(
      expect.arrayContaining(["/card/dev_pro/the-long-night", "/profile/dev_pro", "/card/the-long-night"]),
    );
    expect(s.tags).toEqual([]);
  });

  it.each(["error", "throws", "missing"] as const)(
    "by the card's id when the lookup fails (%s) — a deleted comment never stays up for a day",
    async (lookup) => {
      s.lookup = lookup;
      expect(await deleteCommentAction(COMMENT)).toEqual({ ok: true, commentId: COMMENT });
      expect(s.paths).not.toContain("/card/dev_pro/the-long-night");
      expect(s.tags).toEqual([[`card-bake:${CARD}`, { expire: 0 }]]);
    },
  );

  it("by the card's id when only the owner's handle can't be read", async () => {
    s.username = null;
    expect(await createCommentAction(CARD, "Lovely frame.")).toEqual({ ok: true, commentId: COMMENT });
    expect(s.tags).toEqual([[`card-bake:${CARD}`, { expire: 0 }]]);
    // What can still be named is: the legacy redirector and the editor.
    expect(s.paths).toEqual(expect.arrayContaining(["/card/the-long-night", "/card/the-long-night/edit"]));
  });

  it("an admin's removal does the same (lib/moderation/actions.ts)", () => {
    const source = readFileSync(path.join(process.cwd(), "lib/moderation/actions.ts"), "utf8");
    expect(source).toMatch(
      /if \(card\?\.slug && ownerUsername\) \{\n\s+revalidateCardPaths\(card\.slug, ownerUsername\);\n\s+\} else if \(comment\?\.card_id\) \{[^}]*expireCardOwnPage\(\[comment\.card_id\]\);/,
    );
  });
});
