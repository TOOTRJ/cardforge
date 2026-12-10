import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// TODO 5.13d: walker faces are SAVABLE (lib/cards/walker-faces.ts
// WALKER_FACES_SAVABLE, on with the creator's WALKER_FACES_IN_CREATOR).
// Through the REAL createCardAction / updateCardAction and the own-card
// remix's frame, with EVERY combo verified, every crafted save of #895's
// independent check (R2 / R3 / R5) and the hostile payloads 5.13d adds:
//   • a walker back saves on the walker back body its family derives (the
//     ▼ walker back, the spark back, the 2016–22 back) — or a modal card's
//     modal walker back, its cost kept — a body named for it is that body
//     or refused;
//   • a walker front on its walker front body (transform and modal);
//   • the combos print never made, refused BEFORE the flag went on (#895's
//     note): a walker front over any back but a walker, a walker back under
//     the double-faced saga front, the spark on the land front;
//   • the gate's own refusals stay (the spark over a creature back, owner
//     Q3; a walker on the spell front; a colourless walker face);
//   • a stored "spark" a direct write gave a creature back (R1) edits with
//     no new refusal (the legacy pin), and draws the spark;
//   • an own card's remix with a walker face keeps its front alone (owner
//     Q10: the AI stays out).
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
import {
  DFC_BACK_BODY_MISMATCH,
  DFC_BACK_TYPE_REFUSED,
  DFC_COLORLESS_WALKER,
  DFC_FRONT_WALKER_MISMATCH,
  DFC_SAGA_FRONT_NO_WALKER_BACK,
  DFC_SPARK_NEEDS_WALKER_BACK,
  DFC_SPARK_NOT_ON_LAND_FRONT,
  DFC_WALKER_FRONT_NEEDS_WALKER_BACK,
  dfcFamilyOf,
} from "@/lib/cards/dfc-gate";
import { WALKER_FACES_IN_CREATOR, dfcFaceTypeSavable, isDfcIconFamily } from "@/lib/cards/dfc";
import { dfcIconOf, savedDfcIconOf } from "@/lib/cards/faces";
import { WALKER_FACES_SAVABLE } from "@/lib/cards/walker-faces";
import { createCardSchema } from "@/lib/validation/card";
import {
  CARD,
  CREATURE_BACK,
  EVERY_COMBO,
  GAME,
  OWN_WALKER_BACK_CARD,
  WALKER_BACK,
  WALKER_FRONT,
  storedLegacyWalkerBack,
  storedSparkRow,
  transformPayload,
} from "./dfc-walker-save-cases";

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

const backOf = (stub: ReturnType<typeof db>, op: "insert" | "update" = "insert") =>
  written(stub, op)?.back_face as Record<string, unknown> | undefined;
const refused = (field: string, message: string) => ({ ok: false, fieldErrors: { [field]: message } });

/** A modal card's create payload: a creature front on the modal spell front
 *  over `back` (Valki // Tibalt's shape). */
function modalPayload(over: Record<string, unknown> = {}, back: Record<string, unknown> = { ...WALKER_BACK, cost: "{5}{B}{R}" }) {
  return transformPayload({ frame_style: { template: "m15mdfcfront", finish: "regular" }, ...over }, back);
}

/** A battle (MOM #239 Invasion of New Phyrexia's shape) over `back`. */
function battlePayload(back: Record<string, unknown>) {
  return transformPayload(
    { card_type: "battle", subtypes: ["Siege"], defense: "6", power: undefined, toughness: undefined, frame_style: { template: "battle", finish: "regular" } },
    back,
  );
}

describe("walker faces are savable (TODO 5.13d)", () => {
  it("both flags are on, together; a walker face has a body on either layout", () => {
    expect(WALKER_FACES_SAVABLE).toBe(true);
    expect(WALKER_FACES_IN_CREATOR).toBe(true);
    for (const layout of ["transform", "modal"] as const) {
      for (const role of ["front", "back"] as const) expect(dfcFaceTypeSavable(layout, role, "planeswalker"), `${layout}/${role}`).toBe(true);
    }
  });

  it.each([
    ["a walker back under a creature front, no body named: the ▼ walker back (MH3)", transformPayload({}, WALKER_BACK), "m15pwdfcback"],
    ["…naming the ▼ walker back", transformPayload({}, { ...WALKER_BACK, frame_style: { template: "m15pwdfcback" } }), "m15pwdfcback"],
    ["…the spark family: the spark back (ORI)", transformPayload({ frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" } }, WALKER_BACK), "m15pwdfcbackspark"],
    ["…a 2016–22 family: the dark left back (SOI)", transformPayload({ frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "sunmoon" } }, WALKER_BACK), "m15pwdfcbackleft"],
    ["a walker back on a battle, naming the ▼ walker back (MOM #239)", battlePayload({ ...WALKER_BACK, frame_style: { template: "m15pwdfcback" } }), "m15pwdfcback"],
  ])("saves %s", async (_label, payload, body) => {
    const stub = db();
    expect(await createCardAction(payload as never)).toMatchObject({ ok: true });
    expect(backOf(stub)?.frame_style).toEqual({ template: body });
    // (A transform back prints no cost.)
    expect(backOf(stub)).not.toHaveProperty("cost");
  });

  it("saves a walker front on the walker front body over a walker back — arrows and the 2016–22 families", async () => {
    for (const [family, body] of [["arrows", "m15pwdfcback"], ["sunmoon", "m15pwdfcbackleft"]] as const) {
      const stub = db();
      const payload = transformPayload({ ...WALKER_FRONT, frame_style: { template: "m15pwdfcfront", finish: "regular", dfcIcon: family } }, { ...WALKER_BACK, color_identity: ["green"] });
      expect(await createCardAction(payload as never), family).toMatchObject({ ok: true });
      expect(backOf(stub)?.frame_style).toEqual({ template: body });
      expect((written(stub, "insert")?.frame_style as { template?: unknown }).template).toBe("m15pwdfcfront");
    }
  });

  it("a modal card: the modal walker back keeps its cost; a walker front on the modal walker front (STX Rowan // Will)", async () => {
    const back = db();
    expect(await createCardAction(modalPayload() as never)).toMatchObject({ ok: true });
    expect(backOf(back)?.frame_style).toEqual({ template: "m15pwmdfcback" });
    expect(backOf(back)?.cost).toBe("{5}{B}{R}");
    const front = db();
    const payload = modalPayload({ ...WALKER_FRONT, frame_style: { template: "m15pwmdfcfront", finish: "regular" } }, { ...WALKER_BACK, cost: "{4}{U}{U}" });
    expect(await createCardAction(payload as never)).toMatchObject({ ok: true });
    expect(backOf(front)?.frame_style).toEqual({ template: "m15pwmdfcback" });
    expect((written(front, "insert")?.frame_style as { template?: unknown }).template).toBe("m15pwmdfcfront");
  });

  it.each([
    ["a walker back naming the SPELL ▼ back", transformPayload({}, { ...WALKER_BACK, frame_style: { template: "m15dfcback" } }), refused("back_face.frame_style", DFC_BACK_BODY_MISMATCH)],
    ["a battle's walker back naming no body (a legacy back is never a new one)", battlePayload(WALKER_BACK), refused("back_face.card_type", DFC_BACK_TYPE_REFUSED)],
    ["a walker front over a creature back (never printed)", transformPayload(WALKER_FRONT, { ...CREATURE_BACK, frame_style: { template: "m15dfcback" } }), refused("back_face.card_type", DFC_WALKER_FRONT_NEEDS_WALKER_BACK)],
    ["…over a land back", transformPayload(WALKER_FRONT, { title: "Field", card_type: "land", rules_text: "{T}: Add {G}.", art_url: "https://example.com/b.png", color_identity: ["colorless"] }), refused("back_face.card_type", DFC_WALKER_FRONT_NEEDS_WALKER_BACK)],
    ["a modal walker front over a creature back (never printed)", modalPayload({ ...WALKER_FRONT, frame_style: { template: "m15pwmdfcfront", finish: "regular" } }, CREATURE_BACK), refused("back_face.card_type", DFC_WALKER_FRONT_NEEDS_WALKER_BACK)],
    [
      "a walker back under the double-faced saga front (never printed)",
      transformPayload({ card_type: "enchantment", subtypes: ["Saga"], power: undefined, toughness: undefined, rules_text: "I — Draw a card.\nII — Draw a card.", frame_style: { template: "sagadfcfront", finish: "regular" } }, WALKER_BACK),
      refused("back_face.card_type", DFC_SAGA_FRONT_NO_WALKER_BACK),
    ],
    [
      "the spark on the LAND front over a walker back (never printed: spark/a)",
      transformPayload({ card_type: "land", cost: undefined, power: undefined, toughness: undefined, subtypes: [], color_identity: ["colorless"], frame_style: { template: "m15dfclandfront", finish: "regular", dfcIcon: "spark" } }, { ...WALKER_BACK, color_identity: ["white"] }),
      refused("frame_style", DFC_SPARK_NOT_ON_LAND_FRONT),
    ],
    ["the spark over a creature back (owner Q3)", transformPayload({ frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" } }, CREATURE_BACK), refused("back_face.frame_style", DFC_SPARK_NEEDS_WALKER_BACK)],
    ["a walker on the SPELL front", transformPayload({ ...WALKER_FRONT, frame_style: { template: "m15dfcfront", finish: "regular" } }, CREATURE_BACK), refused("frame_style", DFC_FRONT_WALKER_MISMATCH)],
    ["a colourless walker back", transformPayload({}, { ...WALKER_BACK, color_identity: ["colorless"] }), refused("back_face.color_identity", DFC_COLORLESS_WALKER)],
  ])("refuses %s — nothing written", async (_label, payload, outcome) => {
    const stub = db();
    expect(await createCardAction(payload as never)).toEqual(outcome);
    expect(written(stub, "insert")).toBeUndefined();
  });

  it("the schema takes the spark now (the gate judges where it may go)", () => {
    expect(createCardSchema.safeParse(transformPayload({ frame_style: { template: "m15dfcfront", finish: "regular", dfcIcon: "spark" } }, WALKER_BACK)).success).toBe(true);
    expect(isDfcIconFamily("spark")).toBe(true);
  });

  it("a crafted patch that moves a stored LEGACY walker back (Chrollo's Tibalt) onto the bodies: the walker back body its type derives — the owner's own act", async () => {
    state.existing = storedLegacyWalkerBack();
    const transform = db();
    expect(await updateCardAction(CARD, { frame_style: { template: "m15dfcfront", finish: "regular" } })).toMatchObject({ ok: true });
    expect(backOf(transform, "update")?.frame_style).toEqual({ template: "m15pwdfcback" });
    // (A transform back prints no cost — as any legacy back moved there.)
    expect(backOf(transform, "update")).not.toHaveProperty("cost");
    const modal = db();
    expect(await updateCardAction(CARD, { frame_style: { template: "m15mdfcfront", finish: "regular" } })).toMatchObject({ ok: true });
    expect(backOf(modal, "update")?.frame_style).toEqual({ template: "m15pwmdfcback" });
    expect(backOf(modal, "update")?.cost).toBe("{5}{B}{R}");
    // An edit that leaves its frame alone never moves it.
    const retitle = db();
    expect(await updateCardAction(CARD, { title: "Valki, God of Lies!" })).toMatchObject({ ok: true });
    expect(backOf(retitle, "update")).toBeUndefined();
  });

  it("a stored \"spark\" over a creature back (R1, a direct write) edits with no new refusal — the legacy pin — and draws the spark", async () => {
    state.existing = storedSparkRow();
    const stub = db();
    const result = await updateCardAction(CARD, { back_face: { ...CREATURE_BACK, title: "Insectile Horror", color_identity: ["blue"] } });
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
    expect(backOf(stub, "update")?.frame_style).toEqual({ template: "m15dfcback" });
    const frameStyle = storedSparkRow().frame_style as never;
    expect(dfcFamilyOf("spark")).toBe("spark");
    expect(savedDfcIconOf({ frameStyle })).toBe("spark");
    expect(dfcIconOf({ frameStyle })).toBe("spark");
    // An edit that SETS the family judges it: another family re-derives the
    // back; the spark asked for again over a creature back is refused.
    const moved = db();
    expect(await updateCardAction(CARD, { frame_anatomy: { dfcIcon: "sunmoon" } } as never)).toMatchObject({ ok: true });
    expect(backOf(moved, "update")?.frame_style).toEqual({ template: "m15dfcbackleft" });
  });

  it("an own card's remix with a walker face keeps its front alone — the default landing, one face (owner Q10)", () => {
    expect(ownCardRemixFrame(OWN_WALKER_BACK_CARD as never, new Set(EVERY_COMBO))).toEqual({});
    const walkerFront = {
      ...OWN_WALKER_BACK_CARD,
      ...WALKER_FRONT,
      frame_style: { template: "m15pwdfcfront", finish: "regular", dfcIcon: "arrows" },
      color_identity: ["red"],
    };
    expect(ownCardRemixFrame(walkerFront as never, new Set(EVERY_COMBO))).toEqual({});
    // (A battle keeps its front on its own frame.)
    const battle = {
      title: "Invasion of New Phyrexia",
      card_type: "battle",
      subtypes: ["Siege"],
      color_identity: ["white"],
      frame_style: { template: "battle", finish: "regular" },
      back_face: { ...WALKER_BACK, frame_style: { template: "m15pwdfcback" }, color_identity: ["white"] },
    };
    expect(ownCardRemixFrame(battle as never, new Set(EVERY_COMBO))).toEqual({ frame_template: "battle" });
  });

  it("a plain transform save is untouched", async () => {
    const stub = db();
    expect(await createCardAction(transformPayload() as never)).toMatchObject({ ok: true });
    expect(backOf(stub)?.frame_style).toEqual({ template: "m15dfcback" });
    expect(GAME).toBeTruthy();
  });
});
