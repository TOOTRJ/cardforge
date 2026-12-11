// ---------------------------------------------------------------------------
// The italic STAMP (lib/cards/markup-twins.ts withItalicStamp): both card
// actions mark a row whose rules areas or Types words hold a `*…*` span
// `frame_style.markup: "italic"`, so migration 0219 — should it reach the
// database after the save (the deploy window, the #910 check) — never flags
// a card saved as italic text literal. Never on a card without a span; a
// "literal" flag stays until its owner's switch; an untouched edit of a
// card without spans writes no frame_style.
// ---------------------------------------------------------------------------
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  called,
  chainClient,
  payloadOf,
  type ChainAnswer,
} from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// Strong language makes a card private (owner policy 2026-10-28,
// lib/moderation/profanity.ts) — in BOTH card actions, which every save
// path goes through (the creator, the AI jobs, the deck remix, an import),
// and in My Cards' bulk publish. Never a refusal; a typed notice says why. A
// clean card saves exactly as before. An EDIT that makes a public card
// private this way leaves view through the one existing path (the purge
// after the write, the deferred bake removing a private card's render), and
// an edit of a card already in view that adds no strong language is left
// alone (no retroactive change). The word is ROT13'd: the repo is public.
// ---------------------------------------------------------------------------


const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const GAME = "33333333-3333-4333-8333-333333333333";

const state = vi.hoisted(() => ({
  existing: null as unknown,
  client: null as unknown,
  admin: {} as unknown,
}));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
  getCurrentUsername: async () => "tester",
  getCurrentProfile: async () => ({ id: USER, is_admin: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => state.admin,
  isAdminConfigured: () => false,
}));
vi.mock("@/lib/cards/frame-reviews", () => ({
  getVerifiedFrameKeys: async () => ["m15/w", "split/w"],
}));
vi.mock("@/lib/cards/queries", () => ({
  getCardById: async () => state.existing,
  isSlugTakenForCurrentUser: async () => false,
}));
vi.mock("@/lib/billing/entitlements", () => ({
  getEntitlements: async () => ({ premiumFrames: true, removeWatermark: true, cardCapacity: -1 }),
}));
vi.mock("@/lib/cards/bake-render", () => ({ bakeAndPersistCardRender: vi.fn() }));
vi.mock("@/lib/decks/membership", () => ({ addCustomCardEntryToDeck: async () => undefined }));
vi.mock("@/lib/analytics/funnel-server", () => ({ recordActivity: async () => undefined }));
vi.mock("@/lib/cards/revalidate", () => ({
  purgeHiddenCard: vi.fn(),
  purgeHiddenCards: vi.fn(),
  revalidateCardListSurfaces: vi.fn(),
  revalidateCardPages: vi.fn(),
  revalidateCardPaths: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { createCardAction, updateCardAction } from "@/lib/cards/actions";

function db() {
  const stub = chainClient((table): ChainAnswer =>
    table === "cards" ? { data: { id: CARD, slug: "test" }, error: null } : { error: null },
  );
  state.client = stub.client;
  return stub;
}
const insertOf = (stub: ReturnType<typeof chainClient>) =>
  payloadOf(stub.forTable("cards").at(-1)!.calls, "insert") as Record<string, unknown>;
const updateOf = (stub: ReturnType<typeof chainClient>) =>
  payloadOf(stub.forTable("cards").at(-1)!.calls, "update") as Record<string, unknown>;

function payload(overrides: Record<string, unknown> = {}) {
  return {
    title: "Grim Tidings",
    game_system_id: GAME,
    card_type: "creature",
    color_identity: ["white"],
    subtypes: ["Human"],
    power: "2",
    toughness: "2",
    rules_text: "Flying",
    frame_style: { template: "m15" },
    visibility: "public",
    art_url: "https://example.com/art.png",
    ...overrides,
  };
}

const row = (overrides: Record<string, unknown> = {}) => ({
  id: CARD,
  owner_id: USER,
  slug: "grim",
  title: "Grim Tidings",
  card_type: "creature",
  supertype: null,
  subtypes: ["Human"],
  rules_text: "Flying",
  flavor_text: null,
  tags: [],
  color_identity: ["white"],
  frame_style: { template: "m15" },
  visibility: "public",
  art_url: "https://example.com/art.png",
  back_face: null,
  ...overrides,
});


beforeEach(() => {
  state.existing = null;
});

const markupOf = (style: unknown) => (style as { markup?: unknown } | null | undefined)?.markup;

describe("createCardAction — the italic stamp", () => {
  it("a new card whose rules hold a span is stamped (its template and other keys kept)", async () => {
    const stub = db();
    await createCardAction(payload({ rules_text: "Flying, *haste*" }));
    const style = insertOf(stub).frame_style as Record<string, unknown>;
    expect(style.markup).toBe("italic");
    expect(style.template).toBe("m15");
  });

  it("…or whose Types words / walker rows hold one", async () => {
    let stub = db();
    await createCardAction(payload({ printed_types: "*Legendary* Creature", supertype: "Legendary" }));
    expect(markupOf(insertOf(stub).frame_style)).toBe("italic");
    stub = db();
    await createCardAction(
      payload({
        card_type: "planeswalker",
        subtypes: ["Ajani"],
        power: undefined,
        toughness: undefined,
        loyalty: "3",
        rules_text: undefined,
        face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Gain *1* life." }] } },
      }),
    );
    expect(markupOf(insertOf(stub).frame_style)).toBe("italic");
  });

  it("never on a card without one: no span, stars that are no span, a flavour's span (0219 never reads flavour)", async () => {
    for (const over of [{ rules_text: "Flying" }, { rules_text: "*/* and X * Y" }, { flavor_text: "*Ages* pass." }]) {
      const stub = db();
      await createCardAction(payload(over));
      expect(insertOf(stub).frame_style, JSON.stringify(over)).not.toHaveProperty("markup");
    }
  });

  it("a remix of a flagged card keeps the flag (its parent's look)", async () => {
    const stub = db();
    await createCardAction(payload({ rules_text: "Flying, *haste*", frame_style: { template: "m15", markup: "literal" } }));
    expect(markupOf(insertOf(stub).frame_style)).toBe("literal");
  });
});

describe("updateCardAction — the italic stamp", () => {
  it("an edit of a card without spans writes no frame_style", async () => {
    state.existing = row();
    const stub = db();
    await updateCardAction(CARD, { rules_text: "Flying", flavor_text: "Hold." });
    expect(updateOf(stub)).not.toHaveProperty("frame_style");
  });

  it("an edit that types a span stamps the stored frame_style (every other key as stored)", async () => {
    state.existing = row({ frame_style: { template: "m15", crown: true } });
    const stub = db();
    await updateCardAction(CARD, { rules_text: "Flying, *haste*" });
    expect(updateOf(stub).frame_style).toEqual({ template: "m15", crown: true, markup: "italic" });
  });

  it("an edit of a card already stamped, or flagged, writes no frame_style", async () => {
    for (const markup of ["italic", "literal"]) {
      state.existing = row({ rules_text: "Flying, *haste*", frame_style: { template: "m15", markup } });
      const stub = db();
      await updateCardAction(CARD, { flavor_text: "Hold." });
      expect(updateOf(stub), markup).not.toHaveProperty("frame_style");
    }
  });

  it("the owner's switch on a flagged card: the flag comes off and the stamp goes on", async () => {
    state.existing = row({ rules_text: "Flying, *haste*", frame_style: { template: "m15", markup: "literal" } });
    const stub = db();
    await updateCardAction(CARD, { frame_anatomy: { markup: "italic" } });
    expect(markupOf(updateOf(stub).frame_style)).toBe("italic");
  });

  it("an edit that takes the last span out takes the stamp off", async () => {
    state.existing = row({ rules_text: "Flying, *haste*", frame_style: { template: "m15", markup: "italic" } });
    const stub = db();
    await updateCardAction(CARD, { rules_text: "Flying, haste" });
    expect(updateOf(stub).frame_style).toEqual({ template: "m15" });
  });

  it("a span in a walker's rows sent by the edit stamps it", async () => {
    state.existing = row({ card_type: "planeswalker", subtypes: ["Ajani"], rules_text: null, face_content: null });
    const stub = db();
    await updateCardAction(CARD, { face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Gain *1* life." }] } } });
    expect(markupOf(updateOf(stub).frame_style)).toBe("italic");
  });
});

describe("a styled name or subtypes before migration 0219 (the twin columns missing)", () => {
  const missingTwin = () => {
    const stub = chainClient((table, calls): ChainAnswer => {
      if (table !== "cards") return { error: null };
      if (called(calls, "insert") || called(calls, "update")) {
        return { data: null, error: { code: "PGRST204", message: "Could not find the 'title_markup' column of 'cards' in the schema cache" } };
      }
      return { data: { id: CARD, slug: "test" }, error: null };
    });
    state.client = stub.client;
    return stub;
  };

  it("a new card is refused with words that say what to do — never saved without its italics", async () => {
    missingTwin();
    const result = await createCardAction(payload({ title_markup: "*Grim* Tidings" }));
    expect(result).toMatchObject({ ok: false, code: "ITALIC_TWINS_UNAVAILABLE" });
    expect((result as { formError?: string }).formError).toMatch(/can't be saved for a few minutes/);
  });

  it("an edit likewise", async () => {
    state.existing = row();
    missingTwin();
    const result = await updateCardAction(CARD, { title_markup: "*Grim* Tidings" });
    expect(result).toMatchObject({ ok: false, code: "ITALIC_TWINS_UNAVAILABLE" });
  });

  it("any other refusal keeps its own words", async () => {
    const stub = chainClient((table, calls): ChainAnswer =>
      table === "cards" && called(calls, "insert") ? { data: null, error: { code: "PGRST204", message: "Could not find the 'nickname' column" } } : { error: null },
    );
    state.client = stub.client;
    const result = await createCardAction(payload());
    expect(result).toMatchObject({ ok: false, formError: "Could not find the 'nickname' column" });
  });
});
