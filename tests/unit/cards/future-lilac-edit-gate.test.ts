import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";
import { ARTIFACT_MASTER_UNVERIFIED, LILAC_UNVERIFIED, frameGateError } from "@/lib/cards/frame-availability";
import { FUTURE_LILAC_KEY } from "@/lib/cards/future-ticks";

// ---------------------------------------------------------------------------
// The Future Sight frame's lilac `c` through the card ACTIONS (TODO 4.15b,
// #882's re-check, N1): a colourless card on `future` that is no artifact
// paints the lilac see-through frame, published only by a `c` tick at
// FUTURE_FOLLOWUPS_LAYOUT_VERSION or later (FUTURE_LILAC_KEY). Production's
// `c` tick is older: it verified the ARTIFACT frame alone. So an EDIT that
// makes a stored colourless artifact no artifact — its card type, or
// "Artifact" dropped from an Artifact Creature's supertype — is gated like a
// frame change (becomesLilac in updateCardAction), and the gate says what is
// missing in its own words (LILAC_UNVERIFIED, N2).
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  verified: [] as string[],
  existing: null as unknown,
  client: null as unknown,
}));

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

import { updateCardAction } from "@/lib/cards/actions";

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "cards" && (called(calls, "insert") || called(calls, "update"))) {
      return { data: { id: CARD, slug: "whetwheel" }, error: null };
    }
    return { data: null, error: null, count: 0 };
  });
  state.client = stub.client;
  return stub;
}

const updated = (stub: ReturnType<typeof db>) => {
  const entry = stub.forTable("cards").find((e) => called(e.calls, "update"));
  return payloadOf(entry?.calls ?? [], "update") as Record<string, unknown> | undefined;
};

/** A stored colourless artifact on the Future Sight frame (Whetwheel, FUT #168). */
function artifactOnFuture(over: Record<string, unknown> = {}) {
  return {
    id: CARD,
    owner_id: USER,
    title: "Whetwheel",
    slug: "whetwheel",
    color_identity: ["colorless"],
    card_type: "artifact",
    rarity: "rare",
    supertype: null,
    subtypes: [],
    rules_text: null,
    flavor_text: null,
    power: null,
    toughness: null,
    visibility: "public",
    art_url: "https://example.com/art.png",
    back_face: null,
    frame_preview: false,
    frame_style: { template: "future", finish: "regular" },
    ...over,
  };
}

/** Production's ticks today (2026-12-07): every colour of `future` at v78 —
 *  no lilac key — and the plain land's `c`. */
const PROD_NOW = ["future/w", "future/u", "future/b", "future/r", "future/g", "future/c", "future/m", "futureland/c"];

describe("an edit that makes a colourless artifact on `future` no artifact (the lilac's tick)", () => {
  beforeEach(() => {
    state.verified = PROD_NOW;
    state.existing = null;
  });

  it("is refused when it changes the card type, with the lilac's own words", async () => {
    const stub = db();
    state.existing = artifactOnFuture();
    const r = await updateCardAction(CARD, { card_type: "creature", power: "2", toughness: "2" });
    expect(r).toMatchObject({ ok: false, fieldErrors: { frame_style: LILAC_UNVERIFIED } });
    expect(updated(stub)).toBeUndefined();
  });

  it("is refused when it drops 'Artifact' from an Artifact Creature's supertype", async () => {
    const stub = db();
    state.existing = artifactOnFuture({ card_type: "creature", supertype: "Artifact", power: "2", toughness: "2" });
    const r = await updateCardAction(CARD, { supertype: "Legendary" });
    expect(r).toMatchObject({ ok: false, fieldErrors: { frame_style: LILAC_UNVERIFIED } });
    expect(updated(stub)).toBeUndefined();
  });

  it("saves once the lilac is published (a `c` tick at the bump or later)", async () => {
    state.verified = [...PROD_NOW, FUTURE_LILAC_KEY];
    const stub = db();
    state.existing = artifactOnFuture();
    const r = await updateCardAction(CARD, { card_type: "creature", power: "2", toughness: "2" });
    expect(r.ok).toBe(true);
    expect(updated(stub)?.card_type).toBe("creature");
  });

  it("leaves every other edit of the stored artifact alone (no gate: a retitle saves)", async () => {
    const stub = db();
    state.existing = artifactOnFuture();
    const r = await updateCardAction(CARD, { title: "Whetwheel Prime" });
    expect(r.ok).toBe(true);
    expect(updated(stub)?.title).toBe("Whetwheel Prime");
  });

  it("…and an artifact that stays one when another word goes (Legendary Artifact → Artifact)", async () => {
    const stub = db();
    state.existing = artifactOnFuture({ card_type: "creature", supertype: "Legendary Artifact", power: "2", toughness: "2" });
    const r = await updateCardAction(CARD, { supertype: "Artifact" });
    expect(r.ok).toBe(true);
    expect(updated(stub)?.supertype).toBe("Artifact");
  });

  it("gates a coloured card's type change on `future` as before: nothing (no lilac outside `c`)", async () => {
    const stub = db();
    state.existing = artifactOnFuture({ color_identity: ["red"], card_type: "artifact" });
    const r = await updateCardAction(CARD, { card_type: "creature", power: "2", toughness: "2" });
    expect(r.ok).toBe(true);
    expect(updated(stub)?.card_type).toBe("creature");
  });
});

describe("frameGateError's words for the two looks of `future/c`", () => {
  const keys = new Set(PROD_NOW);
  it("a colourless card that is no artifact, short of the lilac key: the lilac's own message", () => {
    expect(frameGateError("future", ["colorless"], keys, { cardType: "creature", supertype: null })).toBe(LILAC_UNVERIFIED);
  });
  it("a colourless artifact with the `c` tick: published", () => {
    expect(frameGateError("future", ["colorless"], keys, { cardType: "artifact", supertype: null })).toBeNull();
  });
  it("the artifact master's words stay the artifact's (Innistrad: Double Feature, a coloured artifact short of its `c` review)", () => {
    expect(frameGateError("doublefeature", ["red"], new Set(["doublefeature/r"]), { cardType: "artifact", supertype: null })).toBe(ARTIFACT_MASTER_UNVERIFIED);
  });
});
