import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER } from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// TODO 4.5e — the Class and Case frames' text through the card ACTIONS'
// print typography (the #858 check, round 3): the text is the editor's
// boxes — a Class's level 1 and each level's text, a Case's own text and its
// two sections — between lines no box holds. An EDIT converts only the boxes
// it changed: every other part saves byte for byte (its straight quotes, its
// "--", its line ends); a NEW card is still converted whole. (At aaed0bca3
// the whole text was converted: level 1's `That's all -- "really".` saved as
// `That’s all — “really”.` on a save that edited level 3.)
// Harness: tests/unit/cards/print-typography-save.test.ts.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const GAME = "33333333-3333-4333-8333-333333333333";

const state = vi.hoisted(() => ({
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
vi.mock("@/lib/cards/frame-reviews", () => ({
  getVerifiedFrameKeys: async () => ["m15/w", "class/w", "case/w"],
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

import { createCardAction, updateCardAction } from "@/lib/cards/actions";

function db() {
  const stub = chainClient((table, calls): ChainAnswer => {
    if (table === "cards" && (called(calls, "insert") || called(calls, "update"))) {
      return { data: { id: CARD, slug: "kesh" }, error: null };
    }
    return { data: null, error: null, count: 0 };
  });
  state.client = stub.client;
  return stub;
}

const written = (stub: ReturnType<typeof db>, op: "insert" | "update") => {
  const entry = stub.forTable("cards").find((e) => called(e.calls, op));
  return payloadOf(entry?.calls ?? [], op) as Record<string, unknown> | undefined;
};

function payload(over: Record<string, unknown> = {}) {
  return {
    title: "Kesh, Emberforge Warden",
    game_system_id: GAME,
    cost: "{2}{R}{R}",
    color_identity: ["red"],
    supertype: "Legendary",
    card_type: "creature",
    power: "3",
    toughness: "4",
    art_url: "https://example.com/art.png",
    visibility: "public",
    frame_style: { template: "m15", finish: "regular" },
    ...over,
  };
}

function stored(over: Record<string, unknown> = {}) {
  return {
    id: CARD,
    owner_id: USER,
    title: "Kesh",
    slug: "kesh",
    color_identity: ["red"],
    card_type: "creature",
    supertype: "Legendary",
    subtypes: [],
    rules_text: null,
    visibility: "public",
    art_url: "https://example.com/art.png",
    back_face: null,
    frame_preview: false,
    frame_style: { template: "m15", finish: "regular" },
    set_code: "DMU",
    collector_number: "107/281",
    lang: "en",
    ...over,
  };
}

beforeEach(() => {
  state.existing = null;
});


const CLASS_TEXT = `${CLASS_REMINDER}\nThat's all -- "really".\n{W}: Level 2\nIt's a token's "home".\n{2}{W}: Level 3\nScry 1.`;
const CASE_TEXT = `When this Case enters, it's "open".\nTo solve -- You've got three artifacts. ${CASE_SOLVE_REMINDER}\nSolved - Draw a card.`;
const classCard = (rules_text: string) =>
  stored({ card_type: "enchantment", supertype: null, subtypes: ["Class"], color_identity: ["white"], frame_style: { template: "class", finish: "regular" }, rules_text, face_content: null });
const caseCard = (rules_text: string) =>
  stored({ card_type: "enchantment", supertype: null, subtypes: ["Case"], color_identity: ["white"], frame_style: { template: "case", finish: "regular" }, rules_text, face_content: null });

describe("updateCardAction — a Class / Case edit converts only the boxes it changed", () => {
  it("a Class with level 3 edited: level 3 converted, every other line as stored", async () => {
    state.existing = classCard(CLASS_TEXT);
    const stub = db();
    const result = await updateCardAction(CARD, { rules_text: CLASS_TEXT.replace("Scry 1.", "Scry 1. It's done.") });
    expect(result).toMatchObject({ ok: true });
    expect(written(stub, "update")?.rules_text).toBe(CLASS_TEXT.replace("Scry 1.", "Scry 1. It’s done."));
  });

  it("…stored with CRLF: the untouched lines keep their own line ends", async () => {
    const crlf = CLASS_TEXT.replace(/\n/g, "\r\n");
    state.existing = classCard(crlf);
    const stub = db();
    await updateCardAction(CARD, { rules_text: crlf.replace("Scry 1.", "Scry 2. It's done.") });
    expect(written(stub, "update")?.rules_text).toBe(crlf.replace("Scry 1.", "Scry 2. It’s done."));
  });

  it("a Case with only Solved edited: its own text and To solve as stored", async () => {
    state.existing = caseCard(CASE_TEXT);
    const stub = db();
    await updateCardAction(CARD, { rules_text: CASE_TEXT.replace("Draw a card.", "Draw a card. It's \"solved\".") });
    expect(written(stub, "update")?.rules_text).toBe(CASE_TEXT.replace("Draw a card.", "Draw a card. It’s “solved”."));
  });

  it("the solve reminder ticked off: the reminder's words go, To solve's own as stored (the #858 check, round 4)", async () => {
    state.existing = caseCard(CASE_TEXT);
    const stub = db();
    const off = CASE_TEXT.replace(` ${CASE_SOLVE_REMINDER}`, "");
    await updateCardAction(CARD, { rules_text: off });
    expect(written(stub, "update")?.rules_text).toBe(off);
    expect(written(stub, "update")?.rules_text).toContain(`To solve -- You've got three artifacts.`);
  });

  it("…and ticked on again over a stored card without it: the reminder added, the rest as stored", async () => {
    const off = CASE_TEXT.replace(` ${CASE_SOLVE_REMINDER}`, "");
    state.existing = caseCard(off);
    const stub = db();
    await updateCardAction(CARD, { rules_text: CASE_TEXT });
    expect(written(stub, "update")?.rules_text).toBe(CASE_TEXT);
  });

  it("resent as stored: written back byte for byte", async () => {
    state.existing = caseCard(CASE_TEXT);
    const stub = db();
    await updateCardAction(CARD, { rules_text: CASE_TEXT, rarity: "rare" });
    expect(written(stub, "update")?.rules_text).toBe(CASE_TEXT);
  });
});

describe("createCardAction — a NEW Class / Case is still converted whole", () => {
  it("every box, the level lines' and the sections' words included", async () => {
    const stub = db();
    const result = await createCardAction(
      payload({ card_type: "enchantment", supertype: undefined, subtypes: ["Class"], cost: "{1}{W}", color_identity: ["white"], power: undefined, toughness: undefined, frame_style: { template: "class", finish: "regular" }, rules_text: CLASS_TEXT }),
    );
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
    expect(written(stub, "insert")?.rules_text).toBe(`${CLASS_REMINDER}\nThat’s all — “really”.\n{W}: Level 2\nIt’s a token’s “home”.\n{2}{W}: Level 3\nScry 1.`);
  });
});
