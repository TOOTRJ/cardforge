import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// TODO 5.13b, #895's independent check (R2 / R3 / R5): the transform walker
// bodies DRAW (the admin compare page, the frame preview, the review sheets)
// but walker faces aren't SAVABLE until their editor (5.13d):
// lib/cards/walker-faces.ts WALKER_FACES_SAVABLE is off, the server's twin of
// the creator's WALKER_FACES_IN_CREATOR. Through the REAL createCardAction /
// updateCardAction and the own-card remix's frame, with EVERY combo verified,
// each crafted save the check ran is refused exactly as on main — in main's
// words, nothing written — and a stored "spark" (R1, a direct API write)
// edits as on main (no new refusal) while its face DRAWS the spark. The
// admissions 5.13d will open are tests/unit/cards/dfc-walker-open.test.ts.
// ---------------------------------------------------------------------------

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
import { createCardAction, updateCardAction } from "@/lib/cards/actions";
import { DFC_BACK_TYPE_REFUSED, DFC_FRONT_TYPE_REFUSED, dfcFamilyOf } from "@/lib/cards/dfc-gate";
import { dfcFaceTypeHasBody, dfcFaceTypeSavable, isDfcIconFamily } from "@/lib/cards/dfc";
import { dfcIconOf, savedDfcIconOf } from "@/lib/cards/faces";
import { WALKER_FACES_SAVABLE } from "@/lib/cards/walker-faces";
import { createCardSchema } from "@/lib/validation/card";
import { CARD, CREATURE_BACK, EVERY_COMBO, GAME, OWN_WALKER_BACK_CARD, WALKER_BACK, WALKER_FRONT, storedLegacyWalkerBack, storedSparkRow, transformPayload } from "./dfc-walker-save-cases";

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

const BACK_TYPE = { ok: false, fieldErrors: { "back_face.card_type": DFC_BACK_TYPE_REFUSED } };
const FRONT_TYPE = { ok: false, fieldErrors: { frame_style: DFC_FRONT_TYPE_REFUSED } };

describe("walker faces are not savable until their editor (TODO 5.13d)", () => {
  it("the flag is off, and the gate's face types are main's — the bodies exist and draw", () => {
    expect(WALKER_FACES_SAVABLE).toBe(false);
    expect(dfcFaceTypeHasBody("transform", "back", "planeswalker")).toBe(true);
    for (const role of ["front", "back"] as const) {
      expect(dfcFaceTypeSavable("transform", role, "planeswalker"), role).toBe(false);
      expect(dfcFaceTypeSavable("modal", role, "planeswalker"), role).toBe(false);
      expect(dfcFaceTypeSavable("transform", role, "creature"), role).toBe(true);
    }
  });

  it.each([
    ["a walker back under a creature front (ORI / MH3's shape), no body named", transformPayload({}, WALKER_BACK)],
    ["…naming the ▼ walker back", transformPayload({}, { ...WALKER_BACK, frame_style: { template: "m15pwdfcback" } })],
    ["…naming the spell ▼ back", transformPayload({}, { ...WALKER_BACK, frame_style: { template: "m15dfcback" } })],
    ["a walker back under the double-faced saga front", transformPayload({ card_type: "enchantment", subtypes: ["Saga"], power: undefined, toughness: undefined, rules_text: "I — Draw a card.\nII — Draw a card.", frame_style: { template: "sagadfcfront", finish: "regular" } }, WALKER_BACK)],
    ["a walker back on a battle, naming the ▼ walker back", transformPayload({ card_type: "battle", subtypes: ["Siege"], defense: "5", power: undefined, toughness: undefined, frame_style: { template: "battle", finish: "regular" } }, { ...WALKER_BACK, frame_style: { template: "m15pwdfcback" } })],
  ])("refuses %s — main's words, nothing written", async (_label, payload) => {
    const stub = db();
    expect(await createCardAction(payload as never)).toEqual(BACK_TYPE);
    expect(written(stub, "insert")).toBeUndefined();
  });

  it("refuses a walker FRONT — on the walker front body over a creature back, and on the spell front — as a type, in main's words", async () => {
    for (const payload of [
      transformPayload(WALKER_FRONT, { ...CREATURE_BACK, frame_style: { template: "m15dfcback" } }),
      transformPayload(WALKER_FRONT, WALKER_BACK),
      transformPayload({ ...WALKER_FRONT, frame_style: { template: "m15dfcfront", finish: "regular" } }, CREATURE_BACK),
    ]) {
      const stub = db();
      expect(await createCardAction(payload as never), JSON.stringify(payload.frame_style)).toEqual(FRONT_TYPE);
      expect(written(stub, "insert")).toBeUndefined();
    }
  });

  it("refuses the spark family in a payload, as main's schema did — a land front with the spark over a walker back included", async () => {
    const land = transformPayload(
      { card_type: "land", cost: undefined, power: undefined, toughness: undefined, subtypes: [], color_identity: ["colorless"], frame_style: { template: "m15dfclandfront", finish: "regular", dfcIcon: "spark" } },
      WALKER_BACK,
    );
    expect(createCardSchema.safeParse(land).success).toBe(false);
    const stub = db();
    const result = await createCardAction(land as never);
    expect(result.ok).toBe(false);
    expect(result.ok ? null : result.fieldErrors).toHaveProperty("frame_style");
    expect(written(stub, "insert")).toBeUndefined();
    const spark = await createCardAction(transformPayload({ frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" } }, WALKER_BACK) as never);
    expect(spark.ok).toBe(false);
  });

  it("refuses a crafted patch that moves a stored legacy walker back (Chrollo's Tibalt) onto the transform bodies — nothing written", async () => {
    state.existing = storedLegacyWalkerBack();
    const stub = db();
    expect(await updateCardAction(CARD, { frame_style: { template: "m15dfcfront", finish: "regular" } })).toEqual(BACK_TYPE);
    expect(written(stub, "update")).toBeUndefined();
  });

  it("an own card's remix keeps no walker back — the default landing, one face (one credit), as main", () => {
    const kept = ownCardRemixFrame(OWN_WALKER_BACK_CARD as never, new Set(EVERY_COMBO));
    expect(kept.back_face).toBeUndefined();
    expect(kept).toEqual({});
  });

  it("a stored \"spark\" (R1, a direct write) edits as on main — no new refusal — while its face DRAWS the spark", async () => {
    state.existing = storedSparkRow();
    const stub = db();
    const result = await updateCardAction(CARD, { back_face: { ...CREATURE_BACK, title: "Insectile Horror", color_identity: ["blue"] } });
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
    expect((written(stub, "update")?.back_face as { frame_style?: unknown } | undefined)?.frame_style).toEqual({ template: "m15dfcback" });
    // The save side reads it as main did; the face draws the spark (5.13b).
    expect(isDfcIconFamily("spark")).toBe(false);
    expect(dfcFamilyOf("spark")).toBe("arrows");
    const frameStyle = storedSparkRow().frame_style as never;
    expect(savedDfcIconOf({ frameStyle })).toBe("arrows");
    expect(dfcIconOf({ frameStyle })).toBe("spark");
  });

  it("a plain transform save is untouched by the flag", async () => {
    const stub = db();
    expect(await createCardAction(transformPayload() as never)).toMatchObject({ ok: true });
    expect((written(stub, "insert")?.back_face as { frame_style?: unknown }).frame_style).toEqual({ template: "m15dfcback" });
    expect(GAME).toBeTruthy();
  });
});
