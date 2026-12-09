import { describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// TODO 5.13a, the independent check of #876 (M1), through the REAL
// createCardAction: a NEW battle whose back is a planeswalker and names no
// body is refused — "A back face can be a creature, …" on
// back_face.card_type. Since 5.13b a back that NAMES a body is judged as
// every back is (the walker bodies exist): the spell's ▼ body is refused as
// the wrong body, the walker's ▼ body saves where it is verified. A battle REMIX that keeps its parent's legacy planeswalker back
// (an import from before the walker-face drop) saves as before, and so does
// a battle's legacy back of any other type. The real form's half is
// tests/unit/components/creator-battle-walker-back.test.tsx.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({ verified: [] as string[], existing: null as unknown, client: null as unknown, reads: 0 }));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
  getCurrentUsername: async () => "tester",
  getCurrentProfile: async () => ({ id: USER, is_admin: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), isAdminConfigured: () => false }));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: async () => state.verified }));
vi.mock("@/lib/cards/queries", () => ({
  getCardById: async () => {
    state.reads += 1;
    return state.existing;
  },
  isSlugTakenForCurrentUser: async () => false,
}));
vi.mock("@/lib/billing/entitlements", () => ({
  getEntitlements: async () => ({ premiumFrames: true, removeWatermark: false, cardCapacity: -1 }),
}));
vi.mock("@/lib/cards/bake-render", () => ({ bakeAndPersistCardRender: vi.fn() }));
vi.mock("@/lib/decks/membership", () => ({ addCustomCardEntryToDeck: vi.fn() }));
vi.mock("@/lib/analytics/funnel-server", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/cards/revalidate", () => ({
  purgeHiddenCard: vi.fn(),
  purgeHiddenCards: vi.fn(),
  revalidateCardListSurfaces: vi.fn(),
  revalidateCardPaths: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { createCardAction } from "@/lib/cards/actions";
import { DFC_BACK_BODY_MISMATCH, DFC_BACK_TYPE_REFUSED } from "@/lib/cards/dfc-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

const GAME = "33333333-3333-4333-8333-333333333333";
const PARENT = "44444444-4444-4444-8444-444444444444";

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "cards" && (called(calls, "insert") || called(calls, "update"))) return { data: { id: CARD, slug: "x" }, error: null };
    return { data: null, error: null, count: 0 };
  });
  state.client = stub.client;
  return stub;
}

const written = (stub: ReturnType<typeof db>) => {
  const entry = stub.forTable("cards").find((e) => called(e.calls, "insert"));
  return payloadOf(entry?.calls ?? [], "insert") as Record<string, unknown> | undefined;
};

const WALKER_BACK = { title: "Teferi Akosa of Zhalfir", card_type: "planeswalker", supertype: "Legendary", subtypes: ["Teferi"], loyalty: "4", rules_text: "+1: Up.\n−2: Hit." };

function battle(back: Record<string, unknown>, over: Record<string, unknown> = {}) {
  return {
    title: "Invasion of New Phyrexia",
    game_system_id: GAME,
    cost: "{X}{G}{W}{U}",
    color_identity: ["white"],
    card_type: "battle",
    subtypes: ["Siege"],
    defense: "6",
    rules_text: "When this Siege enters, put X +1/+1 counters on target creature.",
    art_url: "https://example.com/art.png",
    visibility: "public",
    frame_style: { template: "battle" },
    back_face: back,
    ...over,
  };
}

function run(payload: Record<string, unknown>, existing: unknown = null) {
  state.verified = FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)));
  state.existing = existing;
  state.reads = 0;
  const stub = db();
  return createCardAction(payload as never).then((result) => ({ result, row: written(stub) }));
}

describe("a new battle's planeswalker back", () => {
  it("is refused with no body named, in the words it always had; a body named takes every back's path (TODO 5.13b)", async () => {
    {
      const { result, row } = await run(battle(WALKER_BACK));
      expect(result).toEqual({ ok: false, fieldErrors: { "back_face.card_type": DFC_BACK_TYPE_REFUSED } });
      expect(row).toBeUndefined();
    }
    // 5.13b: a walker back body exists, so a back that NAMES a body is
    // judged as every back is — the spell's ▼ body is the wrong one for a
    // walker face…
    {
      const { result, row } = await run(battle({ ...WALKER_BACK, frame_style: { template: "m15dfcback" } }));
      expect(result).toEqual({ ok: false, fieldErrors: { "back_face.frame_style": DFC_BACK_BODY_MISMATCH } });
      expect(row).toBeUndefined();
    }
    // …and the walker's ▼ body (MOM's shape), verified, saves.
    {
      const { result, row } = await run(battle({ ...WALKER_BACK, frame_style: { template: "m15pwdfcback" } }));
      expect(result).toMatchObject({ ok: true });
      expect(row?.back_face).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwdfcback" } });
    }
    // A transform front's back always takes the body its type derives
    // (TODO 5.2): since 5.13b a walker back has one — the ▼ walker back
    // under the default family (MH3's creature-front walkers) — so it saves
    // where that body is verified, as every transform back does.
    const transform = await run({ ...battle(WALKER_BACK), card_type: "creature", power: "2", toughness: "2", defense: undefined, subtypes: [], frame_style: { template: "m15dfcfront" } });
    expect(transform.result).toMatchObject({ ok: true });
    expect(transform.row?.back_face).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwdfcback" } });
  });

  it("a battle's legacy back of another type saves as it always did", async () => {
    const creature = { title: "Some Phyrexian", card_type: "creature", power: "3", toughness: "3" };
    const { result, row } = await run(battle(creature));
    expect(result).toMatchObject({ ok: true });
    expect(row?.back_face).toMatchObject(creature);
    expect(row?.back_face).not.toHaveProperty("frame_style");
  });

  const parent = {
    id: PARENT,
    owner_id: USER,
    title: "Invasion of New Phyrexia",
    slug: "invasion-of-new-phyrexia",
    card_type: "battle",
    color_identity: ["white"],
    visibility: "public",
    frame_style: { template: "battle", finish: "regular" },
    back_face: WALKER_BACK,
    frame_preview: false,
  };

  it("a REMIX of a battle that sends its parent's very legacy planeswalker back saves it, as before 5.13a — the parent read once", async () => {
    const { result, row } = await run(battle(WALKER_BACK, { parent_card_id: PARENT }), parent);
    expect(result).toMatchObject({ ok: true });
    expect(row?.back_face).toMatchObject(WALKER_BACK);
    expect(row?.back_face).not.toHaveProperty("frame_style");
    expect(state.reads).toBe(1);
    // The parent's text as the save's typography leaves the sent back's: a
    // straight apostrophe stored before 6.11 is the same back.
    const straight = { ...WALKER_BACK, rules_text: "+1: It's up.\n−2: Hit." };
    const curled = await run(battle(straight, { parent_card_id: PARENT }), { ...parent, back_face: straight });
    expect(curled.result).toMatchObject({ ok: true });
  });

  it("a crafted remix keeps nothing: a parent that is no battle, or a back that isn't the parent's", async () => {
    const refused = { ok: false, fieldErrors: { "back_face.card_type": DFC_BACK_TYPE_REFUSED } };
    // A walker back on m15 (Chrollo's Tibalt), remixed onto the battle.
    const onM15 = await run(battle(WALKER_BACK, { parent_card_id: PARENT }), { ...parent, card_type: "creature", frame_style: { template: "m15", finish: "regular" } });
    expect(onM15.result).toEqual(refused);
    // Another walker back than the parent's.
    for (const sent of [{ ...WALKER_BACK, title: "Another Walker" }, { ...WALKER_BACK, rules_text: "+1: Win." }, { ...WALKER_BACK, loyalty: "9" }]) {
      expect((await run(battle(sent, { parent_card_id: PARENT }), parent)).result, JSON.stringify(sent)).toEqual(refused);
    }
    // A parent whose back is no legacy walker back.
    expect((await run(battle(WALKER_BACK, { parent_card_id: PARENT }), { ...parent, back_face: { title: "X", card_type: "creature" } })).result).toEqual(refused);
  });

  it("a remix whose parent can't be read fails as every remix of one does", async () => {
    const { result, row } = await run(battle(WALKER_BACK, { parent_card_id: PARENT }), null);
    expect(result).toEqual({ ok: false, fieldErrors: { parent_card_id: "The card to remix could not be found." } });
    expect(row).toBeUndefined();
    expect(state.reads).toBe(1);
  });
});
