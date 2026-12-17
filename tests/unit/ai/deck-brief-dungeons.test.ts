import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5, fix round 1 (nit 1): the deck's dungeons are no cards of
// the deck — never counted, and never in the brief the AI designs a card
// "for this deck" from (`loadOwnedDeckContext`). The page and the exports
// read the same items; only the brief leaves them out.
// ---------------------------------------------------------------------------

const s = vi.hoisted(() => ({ items: [] as unknown[] }));

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), getCurrentUser: vi.fn(), getCurrentProfile: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), isAdminConfigured: () => false }));
vi.mock("@/lib/decks/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/decks/queries")>()),
  listDeckCards: async () => s.items,
}));

import { loadOwnedDeckContext } from "@/lib/ai/generation-jobs";

const OWNER = "11111111-1111-4111-8111-111111111111";
const DECK = { id: "d-1", slug: "ness", title: "Ness", description: null, format: "commander", cover_url: null, owner_id: OWNER, deck_type: null, bracket: null };

function client() {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data: DECK, error: null }),
  };
  return { from: () => chain } as never;
}

const item = (board: string, name: string, type_line: string) => ({ entry: { board, name, type_line }, card: null });

describe("the AI deck brief", () => {
  it("leaves the deck's dungeons out — the deck's cards, its commander and its sideboard stay", async () => {
    s.items = [
      item("commander", "Acererak the Archlich", "Legendary Creature — Zombie Wizard"),
      item("main", "Dungeon Map", "Artifact"),
      item("side", "Fly", "Enchantment — Aura"),
      item("dungeon", "Tomb of Annihilation", "Dungeon"),
      item("dungeon", "Lost Mine of Phandelver", "Dungeon"),
    ];
    const owned = await loadOwnedDeckContext(client(), DECK.id, OWNER);
    expect(owned?.context.cards.map((card) => card.name)).toEqual(["Acererak the Archlich", "Dungeon Map", "Fly"]);
    expect(owned?.context.hasCommander).toBe(true);
    // The items themselves are untouched (the page's own read).
    expect(owned?.items).toHaveLength(5);
  });
});
