// ---------------------------------------------------------------------------
// TODO 4.7 — a prototype card through the REAL card actions (the server's
// print typography, lib/validation/print-typography.ts mapPrototypeParts):
// a stored text with Windows line ends ("\r\n") keeps each line's own end
// when the save converts the part it changed — never "\r\r\n" (#863 round
// 2, fix 5).
// ---------------------------------------------------------------------------
import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({ existing: null as unknown, client: null as unknown }));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
  getCurrentUsername: async () => "tester",
  getCurrentProfile: async () => ({ id: USER, is_admin: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), isAdminConfigured: () => false }));
vi.mock("@/lib/cards/frame-reviews", () => ({
  getVerifiedFrameKeys: async () => ["m15/w", "m15artifact/c", "prototype/w", "prototype/u", "prototype/r"],
}));
vi.mock("@/lib/cards/queries", () => ({
  getCardById: async () => state.existing,
  isSlugTakenForCurrentUser: async () => false,
}));
vi.mock("@/lib/billing/entitlements", () => ({
  getEntitlements: async () => ({ premiumFrames: false, removeWatermark: false, cardCapacity: -1 }),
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

import { updateCardAction } from "@/lib/cards/actions";

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "cards" && (called(calls, "insert") || called(calls, "update"))) return { data: { id: CARD, slug: "kesh" }, error: null };
    return { data: null, error: null, count: 0 };
  });
  state.client = stub.client;
  return stub;
}
const written = (stub: ReturnType<typeof db>, op: "insert" | "update") => {
  const entry = stub.forTable("cards").find((e) => called(e.calls, op));
  return payloadOf(entry?.calls ?? [], op) as Record<string, unknown> | undefined;
};
function stored(over: Record<string, unknown> = {}) {
  return {
    id: CARD,
    owner_id: USER,
    title: "Assembler",
    slug: "kesh",
    color_identity: ["white"],
    card_type: "creature",
    supertype: "Artifact",
    subtypes: ["Assembly-Worker"],
    cost: "{5}",
    rules_text: null,
    visibility: "public",
    art_url: "https://example.com/art.png",
    back_face: null,
    frame_preview: false,
    frame_style: { template: "prototype", finish: "regular" },
    face_content: null,
    ...over,
  };
}
beforeEach(() => {
  state.existing = null;
});

describe("updateCardAction on a prototype with Windows line ends (#863 round 2, fix 5)", () => {
  it("converts the edited part, each line keeping its own \\r\\n — never \\r\\r\\n", async () => {
    const t = `Flying -- "a"\r\nPrototype {1}{W} - 2/2\r\nHaste -- it's\r\nWard {2}`;
    state.existing = stored({ rules_text: t });
    const stub = db();
    const r = await updateCardAction(CARD, { rules_text: t.replace("Ward {2}", "Ward {3} -- it's") });
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    const out = written(stub, "update")?.rules_text as string;
    expect(out).not.toContain("\r\r");
    expect(out).toBe(`Flying -- "a"\r\nPrototype {1}{W} - 2/2\r\nHaste — it’s\r\nWard {3} — it’s`);
  });

  it("a box edit the form sends with a plain \\n after the line keeps the line's own \\r\\n", async () => {
    const t = `Prototype {1}{W} - 2/2\r\nHaste -- it's\r\nWard {2}`;
    state.existing = stored({ rules_text: t });
    const stub = db();
    const r = await updateCardAction(CARD, { rules_text: `Prototype {1}{W} - 2/2\r\nHaste -- it's\nWard {3}` });
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    expect(written(stub, "update")?.rules_text).toBe(`Prototype {1}{W} - 2/2\r\nHaste — it’s\nWard {3}`);
  });

  it("an untouched resend keeps the stored text byte for byte", async () => {
    const t = `Prototype {1}{W} - 2/2\r\nHaste -- it's\r\nWard {2}`;
    state.existing = stored({ rules_text: t });
    const stub = db();
    const r = await updateCardAction(CARD, { rules_text: t, rarity: "rare" });
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    const w = written(stub, "update");
    expect(w && "rules_text" in w ? w.rules_text : t).toBe(t);
  });
});
