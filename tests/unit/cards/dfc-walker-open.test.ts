import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// TODO 5.13b → 5.13d: the admissions walker faces OPEN once their editor
// turns lib/cards/walker-faces.ts on (mocked ON here; off as shipped —
// tests/unit/cards/dfc-walker-closed.test.ts). Through the REAL actions with
// every combo verified: a walker back saves on the walker back body its
// family derives (the ▼ walker back, the spark back, the 2016–22 back), a
// walker front on the walker front body, the spark family over a walker back
// — the gate's own refusals (the spark over a creature back, a walker on the
// spell front) in their 5.13a words — and an own card's remix keeps its
// walker back (a second picture: two credits). What 5.13d must still close
// before it turns the flag on is listed in #895 (never-printed combos).
// ---------------------------------------------------------------------------

vi.mock("@/lib/cards/walker-faces", async () => {
  const { SAVABLE_DFC_ICON_FAMILY_VALUES } = await import("@/types/card");
  return { WALKER_FACES_SAVABLE: true, SAVED_DFC_ICON_FAMILY_VALUES: SAVABLE_DFC_ICON_FAMILY_VALUES };
});

const state = vi.hoisted(() => ({ verified: [] as string[], existing: null as unknown, client: null as unknown }));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: "11111111-1111-4111-8111-111111111111" }),
  getCurrentUsername: async () => "tester",
  getCurrentProfile: async () => ({ id: "11111111-1111-4111-8111-111111111111", is_admin: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), isAdminConfigured: () => false }));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: async () => state.verified }));
vi.mock("@/lib/cards/queries", () => ({
  getCardById: async () => state.existing,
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

import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { createCardAction } from "@/lib/cards/actions";
import { DFC_FRONT_WALKER_MISMATCH, DFC_SPARK_NEEDS_WALKER_BACK } from "@/lib/cards/dfc-gate";
import { dfcFaceTypeSavable } from "@/lib/cards/dfc";
import { WALKER_FACES_SAVABLE } from "@/lib/cards/walker-faces";
import { CARD, CREATURE_BACK, EVERY_COMBO, OWN_WALKER_BACK_CARD, WALKER_BACK, WALKER_FRONT, transformPayload } from "./dfc-walker-save-cases";

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "cards" && (called(calls, "insert") || called(calls, "update"))) return { data: { id: CARD, slug: "x" }, error: null };
    return { data: null, error: null, count: 0 };
  });
  state.client = stub.client;
  return stub;
}
const written = (stub: ReturnType<typeof db>, op: "insert" | "update") => {
  const entry = stub.forTable("cards").find((e) => called(e.calls, op));
  return payloadOf(entry?.calls ?? [], op) as Record<string, unknown> | undefined;
};

beforeEach(() => {
  state.verified = EVERY_COMBO;
  state.existing = null;
});

const backTemplateOf = (stub: ReturnType<typeof db>) => (written(stub, "insert")?.back_face as { frame_style?: unknown } | undefined)?.frame_style;

describe("once walker faces are savable (the flag on: TODO 5.13d)", () => {
  it("the save takes a walker face where its body exists", () => {
    expect(WALKER_FACES_SAVABLE).toBe(true);
    expect(dfcFaceTypeSavable("transform", "back", "planeswalker")).toBe(true);
    expect(dfcFaceTypeSavable("transform", "front", "planeswalker")).toBe(true);
    // (The modal walker bodies are 5.13c's.)
    expect(dfcFaceTypeSavable("modal", "back", "planeswalker")).toBe(false);
  });

  it.each([
    ["a walker back under a creature front: the ▼ walker back (MH3)", {}, "m15pwdfcback"],
    ["…the spark family: the spark back (ORI)", { frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" } }, "m15pwdfcbackspark"],
    ["…a 2016–22 family: the dark left back (SOI)", { frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "sunmoon" } }, "m15pwdfcbackleft"],
  ])("saves %s", async (_label, over, body) => {
    const stub = db();
    expect(await createCardAction(transformPayload(over, WALKER_BACK) as never)).toMatchObject({ ok: true });
    expect(backTemplateOf(stub)).toEqual({ template: body });
  });

  it("saves a walker front on the walker front body over a walker back", async () => {
    const stub = db();
    expect(await createCardAction(transformPayload({ ...WALKER_FRONT, frame_style: { template: "m15pwdfcfront", finish: "regular", dfcIcon: "sunmoon" } }, { ...WALKER_BACK, color_identity: ["green"] }) as never)).toMatchObject({ ok: true });
    expect(backTemplateOf(stub)).toEqual({ template: "m15pwdfcbackleft" });
    expect((written(stub, "insert")?.frame_style as { template?: unknown }).template).toBe("m15pwdfcfront");
  });

  it("keeps the gate's own refusals: the spark over a creature back (owner Q3), a walker on the spell front", async () => {
    const spark = await createCardAction(transformPayload({ frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" } }, CREATURE_BACK) as never);
    expect(spark).toEqual({ ok: false, fieldErrors: { "back_face.frame_style": DFC_SPARK_NEEDS_WALKER_BACK } });
    const walker = await createCardAction(transformPayload({ ...WALKER_FRONT, frame_style: { template: "m15dfcfront", finish: "regular" } }, CREATURE_BACK) as never);
    expect(walker).toEqual({ ok: false, fieldErrors: { frame_style: DFC_FRONT_WALKER_MISMATCH } });
  });

  it("an own card's remix keeps its walker back on its body", () => {
    const kept = ownCardRemixFrame(OWN_WALKER_BACK_CARD as never, new Set(EVERY_COMBO));
    expect(kept.frame_template).toBe("m15dfcfront");
    expect(kept.back_face?.frame_style).toEqual({ template: "m15pwdfcback" });
    expect(CARD).toBeTruthy();
  });
});
