import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainClient, payloadOf, type ChainAnswer } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// The server-side verification gate in the card actions (TODO 0.13; tests
// TODO 0.18). A (template, colour) pair saves only when the admin has
// published it in /admin/frame-compare — the server twin of the picker's
// chips, so a stale page or a crafted payload can't get past:
//
//   * create: the gate reads the card's OWN colour the way the renderer
//     does (none → colourless, two or more → multicolour) and resolves a
//     missing template to the default frame;
//   * update: the gate runs only when the patch CHANGES the frame or the
//     colour, so a card saved on a since-withdrawn frame (the picker's
//     "legacy pin") stays editable while its frame and colour are left
//     alone — and the same colours in another order, or the same template
//     sent again by the full edit form, are not a change; a stored legacy
//     template ("regular") is judged as the default frame.
//
// Every account here is a plain user (the admin preview path has its own
// tests in card-actions-frame-preview.test.ts).
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const GAME = "33333333-3333-4333-8333-333333333333";

const state = vi.hoisted(() => ({
  verified: [] as string[],
  verifiedReads: 0,
  /** The frame list read fails (a PostgREST / pooler hiccup). */
  verifiedFails: false,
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
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({}),
  isAdminConfigured: () => true,
}));
vi.mock("@/lib/cards/frame-reviews", async () => {
  const { VerifiedFramesUnavailableError } = await import("@/lib/cards/frame-list-unavailable");
  return {
    getVerifiedFrameKeys: async () => {
      state.verifiedReads += 1;
      if (state.verifiedFails) throw new VerifiedFramesUnavailableError("connection pool exhausted");
      return state.verified;
    },
  };
});
vi.mock("@/lib/cards/queries", () => ({
  getCardById: async () => state.existing,
  isSlugTakenForCurrentUser: async () => false,
}));
vi.mock("@/lib/billing/entitlements", () => ({
  getEntitlements: async () => ({ premiumFrames: true, removeWatermark: true, cardCapacity: -1 }),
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
import {
  DUNGEON_IN_DECK_MESSAGE,
  DUNGEON_IN_OTHERS_DECKS,
  DUNGEON_NOT_IN_DECKS,
  dungeonDeckMovesMessage,
} from "@/lib/decks/deck-dungeons";

function db() {
  const stub = chainClient((table): ChainAnswer =>
    table === "cards" ? { data: { id: CARD, slug: "test" }, error: null } : { error: null },
  );
  state.client = stub.client;
  return stub;
}

const cardWrites = (stub: ReturnType<typeof chainClient>) => stub.forTable("cards");
const updateOf = (stub: ReturnType<typeof chainClient>) =>
  payloadOf(stub.forTable("cards").at(-1)!.calls, "update") as Record<string, unknown>;

/** A plain creature — the kind gate has nothing to say about it. */
function payload(overrides: Record<string, unknown> = {}) {
  return {
    title: "Gatekeeper",
    game_system_id: GAME,
    card_type: "creature",
    color_identity: ["white"],
    subtypes: ["Human"],
    power: "2",
    toughness: "2",
    frame_style: { template: "m15" },
    visibility: "public",
    art_url: "https://example.com/art.png",
    ...overrides,
  };
}

/** A stored card on the Ring frame in blue — withdrawn in these tests. */
function storedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: CARD,
    owner_id: USER,
    slug: "gatekeeper",
    title: "Gatekeeper",
    card_type: "creature",
    supertype: null,
    subtypes: ["Human"],
    rules_text: null,
    power: "2",
    toughness: "2",
    color_identity: ["blue"],
    frame_style: { template: "lotr" },
    visibility: "public",
    art_url: "https://example.com/art.png",
    back_face: null,
    ...overrides,
  };
}

const refusal = (colourWord: string) => ({
  ok: false,
  fieldErrors: { frame_style: `That frame isn't available in ${colourWord} yet — pick another frame or colour.` },
});

beforeEach(() => {
  // Published: the M15 frame in white, blue and gold; the Ring frame in white.
  state.verified = ["m15/w", "m15/u", "m15/m", "lotr/w"];
  state.verifiedReads = 0;
  state.verifiedFails = false;
  state.existing = null;
});

describe("createCardAction — verification gate", () => {
  it("saves a published pair", async () => {
    const stub = db();
    expect(await createCardAction(payload())).toMatchObject({ ok: true, cardId: CARD });
    expect(cardWrites(stub)).toHaveLength(1);
    expect(state.verifiedReads).toBe(1);
  });

  it("refuses an unpublished colour of a published frame, naming the colour, and writes nothing", async () => {
    const stub = db();
    expect(await createCardAction(payload({ color_identity: ["red"] }))).toEqual(refusal("red"));
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("refuses a frame published in no colour at all", async () => {
    const stub = db();
    expect(
      await createCardAction(payload({ frame_style: { template: "battle" }, color_identity: ["white"] })),
    ).toMatchObject({ ok: false, fieldErrors: { frame_style: expect.stringMatching(/isn't available in white/) } });
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("reads the colour like the renderer: two colours are the gold frame, none is colourless", async () => {
    db();
    expect(await createCardAction(payload({ color_identity: ["white", "blue"] }))).toMatchObject({ ok: true });
    state.verified = ["m15/w", "m15/u"];
    expect(await createCardAction(payload({ color_identity: ["white", "blue"] }))).toEqual(refusal("multicolor"));
    expect(await createCardAction(payload({ color_identity: [] }))).toEqual(refusal("colorless"));
  });

  it("resolves a card with no template to the default frame", async () => {
    db();
    const noTemplate = payload();
    delete (noTemplate as { frame_style?: unknown }).frame_style;
    expect(await createCardAction(noTemplate)).toMatchObject({ ok: true });

    state.verified = ["lotr/w"];
    expect(await createCardAction(noTemplate)).toEqual(refusal("white"));
  });
});

describe("updateCardAction — verification gate", () => {
  beforeEach(() => {
    state.existing = storedRow();
  });

  it("keeps a card on a withdrawn frame editable while its frame and colour are left alone", async () => {
    const stub = db();
    expect(await updateCardAction(CARD, { title: "Renamed" })).toMatchObject({ ok: true });
    expect(updateOf(stub).title).toBe("Renamed");
    // Nothing to check: the gate isn't consulted at all.
    expect(state.verifiedReads).toBe(0);
  });

  it("treats the same template sent again, or the same colours in another order, as no change", async () => {
    const stub = db();
    expect(
      await updateCardAction(CARD, { title: "Resaved", frame_style: { template: "lotr" }, color_identity: ["blue"] }),
    ).toMatchObject({ ok: true });

    state.existing = storedRow({ color_identity: ["blue", "red"] });
    expect(await updateCardAction(CARD, { color_identity: ["red", "blue"] })).toMatchObject({ ok: true });
    expect(cardWrites(stub)).toHaveLength(2);
    expect(state.verifiedReads).toBe(0);
  });

  it("refuses a colour change onto an unpublished colour of the card's frame", async () => {
    const stub = db();
    expect(await updateCardAction(CARD, { color_identity: ["green"] })).toEqual(refusal("green"));
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("refuses a frame change onto an unpublished pair, judged in the card's stored colour", async () => {
    const stub = db();
    // The stored colour is blue; the Ring frame is only published in white.
    state.existing = storedRow({ frame_style: { template: "m15" } });
    expect(await updateCardAction(CARD, { frame_style: { template: "lotr" } })).toEqual(refusal("blue"));
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("judges a stored legacy template as the default frame when the colour changes", async () => {
    const stub = db();
    // "regular" predates the picker; the renderers draw it as M15.
    state.existing = storedRow({ frame_style: { template: "regular" }, color_identity: ["white"] });
    expect(await updateCardAction(CARD, { color_identity: ["blue"] })).toMatchObject({ ok: true });
    expect(await updateCardAction(CARD, { color_identity: ["red"] })).toEqual(refusal("red"));
    expect(cardWrites(stub)).toHaveLength(1);
  });

  it("lets a card move OFF a withdrawn pair onto a published one", async () => {
    const stub = db();
    expect(await updateCardAction(CARD, { color_identity: ["white"] })).toMatchObject({ ok: true });
    expect(await updateCardAction(CARD, { frame_style: { template: "m15" } })).toMatchObject({ ok: true });
    expect(cardWrites(stub)).toHaveLength(2);
  });
});

// TODO 5.9: Innistrad: Double Feature dresses EVERY colour of artifact as its
// one artifact master; a white tick was made against white non-artifacts and
// never saw it. A white artifact there saves only once `c` (the colourless
// artifacts' row, which shows the master) is ticked too.
describe("the artifact master on Double Feature", () => {
  const ARTIFACT_REFUSAL = {
    ok: false,
    fieldErrors: {
      frame_style: "That frame's artifact version isn't available yet — pick another frame, or a type that isn't an artifact.",
    },
  };
  const mask = (overrides: Record<string, unknown> = {}) =>
    payload({
      title: "Hedgewitch's Mask",
      card_type: "artifact",
      subtypes: ["Equipment"],
      power: undefined,
      toughness: undefined,
      frame_style: { template: "doublefeature" },
      ...overrides,
    });

  beforeEach(() => {
    state.verified = ["doublefeature/w", "m15/w"];
  });

  it("refuses a white artifact on the white tick alone, and saves it once `c` is ticked", async () => {
    const stub = db();
    expect(await createCardAction(mask())).toEqual(ARTIFACT_REFUSAL);
    expect(await createCardAction(mask({ card_type: "creature", supertype: "Artifact", subtypes: ["Golem"], power: "2", toughness: "2" }))).toEqual(
      ARTIFACT_REFUSAL,
    );
    expect(cardWrites(stub)).toHaveLength(0);
    state.verified = ["doublefeature/w", "doublefeature/c", "m15/w"];
    expect(await createCardAction(mask())).toMatchObject({ ok: true });
  });

  it("saves a white non-artifact on the white tick alone", async () => {
    db();
    expect(await createCardAction(payload({ frame_style: { template: "doublefeature" } }))).toMatchObject({ ok: true });
  });

  it("refuses an edit that moves a white artifact onto it, or makes a card on it an artifact", async () => {
    const stub = db();
    state.existing = storedRow({ card_type: "artifact", subtypes: ["Equipment"], power: null, toughness: null, color_identity: ["white"], frame_style: { template: "m15" } });
    expect(await updateCardAction(CARD, { frame_style: { template: "doublefeature" } })).toEqual(ARTIFACT_REFUSAL);
    state.existing = storedRow({ color_identity: ["white"], frame_style: { template: "doublefeature" } });
    expect(await updateCardAction(CARD, { supertype: "Artifact" })).toEqual(ARTIFACT_REFUSAL);
    expect(cardWrites(stub)).toHaveLength(0);
    // A card already on it, its type left alone, stays editable.
    expect(await updateCardAction(CARD, { title: "Renamed" })).toMatchObject({ ok: true });
  });
});

// A failed read of the frame list (the 2026-11-10 pooler incident) is never
// "nothing is verified": the save is refused in words that say try again,
// never "That frame isn't available in <colour> yet", and nothing is written.
describe("a frame list that can't be read", () => {
  const unavailable = {
    ok: false,
    code: "FRAME_LIST_UNAVAILABLE",
    formError: "We couldn't check the frame list just now — try again.",
  };

  it("refuses a new card in words that say try again, and writes nothing", async () => {
    const stub = db();
    state.verifiedFails = true;
    expect(await createCardAction(payload())).toEqual(unavailable);
    expect(cardWrites(stub)).toHaveLength(0);
    // The list back: the same card saves.
    state.verifiedFails = false;
    expect(await createCardAction(payload())).toMatchObject({ ok: true });
  });

  it("refuses an edit that moves the frame or the colour the same way", async () => {
    state.existing = storedRow({ frame_style: { template: "m15" } });
    const stub = db();
    state.verifiedFails = true;
    expect(await updateCardAction(CARD, { color_identity: ["white"] })).toEqual(unavailable);
    expect(await updateCardAction(CARD, { frame_style: { template: "lotr" } })).toEqual(unavailable);
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("still saves an edit that leaves the frame and colour alone — it reads no list", async () => {
    state.existing = storedRow();
    const stub = db();
    state.verifiedFails = true;
    expect(await updateCardAction(CARD, { title: "Renamed" })).toMatchObject({ ok: true });
    expect(updateOf(stub).title).toBe("Renamed");
    expect(state.verifiedReads).toBe(0);
  });

  // The editor resends the back face on every token and double-faced edit
  // (`null` for a one-faced token — editBackFacePayload), and those frames
  // take a back body: the back gate read the list for a plain retitle. It
  // reads it now only when the gate looks at it — a stored back left alone
  // never — so none of these edits is refused by an outage.
  it.each(["m15token", "m20token", "m15tokentext"])("still saves a retitle of a one-faced token on %s", async (template) => {
    state.existing = storedRow({
      card_type: "token",
      supertype: "Creature",
      subtypes: ["Soldier"],
      title: "Soldier",
      power: "1",
      toughness: "1",
      color_identity: ["white"],
      frame_style: { template },
      back_face: null,
    });
    const stub = db();
    state.verifiedFails = true;
    expect(await updateCardAction(CARD, { title: "Soldier Captain", color_identity: ["white"], back_face: null })).toMatchObject({ ok: true });
    expect(updateOf(stub).title).toBe("Soldier Captain");
    expect(state.verifiedReads).toBe(0);
  });

  const back = {
    title: "Moonrage Brute",
    card_type: "creature",
    subtypes: ["Werewolf"],
    power: "3",
    toughness: "3",
    rules_text: "Daybound",
    art_url: "https://example.com/back.png",
    frame_style: { template: "m15dfcback" },
    color_identity: ["white"],
  };
  const transform = () =>
    storedRow({
      title: "Brutal Cathar",
      frame_style: { template: "m15dfcfront" },
      color_identity: ["white"],
      back_face: back,
    });

  it("still saves a retitle of a transform card, its back resent as stored", async () => {
    state.existing = transform();
    const stub = db();
    state.verifiedFails = true;
    expect(await updateCardAction(CARD, { title: "Brutal Captain", color_identity: ["white"], back_face: { ...back } })).toMatchObject({ ok: true });
    expect(updateOf(stub).title).toBe("Brutal Captain");
    expect(state.verifiedReads).toBe(0);
  });

  it("still saves Re-art's new pictures on both faces of a two-faced card", async () => {
    state.existing = transform();
    const stub = db();
    state.verifiedFails = true;
    const result = await updateCardAction(CARD, {
      art_url: "https://example.com/new-front.png",
      back_face: { ...back, art_url: "https://example.com/new-back.png" },
    });
    expect(result).toMatchObject({ ok: true });
    expect(updateOf(stub).art_url).toBe("https://example.com/new-front.png");
    expect((updateOf(stub).back_face as { art_url: string }).art_url).toBe("https://example.com/new-back.png");
    expect(state.verifiedReads).toBe(0);
  });

  it("still saves a retitle of a transform card whose back is a Saga on the saga back", async () => {
    const { power: _power, toughness: _toughness, ...words } = back;
    void _power;
    void _toughness;
    const sagaBack = { ...words, card_type: "enchantment", subtypes: ["Saga"], rules_text: "I — Draw a card.", frame_style: { template: "sagadfcback" } };
    state.existing = storedRow({ frame_style: { template: "m15dfcfront" }, color_identity: ["white"], back_face: sagaBack });
    const stub = db();
    state.verifiedFails = true;
    expect(await updateCardAction(CARD, { title: "Renamed", back_face: { ...sagaBack } })).toMatchObject({ ok: true });
    expect(updateOf(stub).title).toBe("Renamed");
    expect(state.verifiedReads).toBe(0);
  });

  it("still reads the list — and says try again — when the edit moves the back onto another body", async () => {
    state.existing = transform();
    const stub = db();
    state.verifiedFails = true;
    // A changed family re-derives the back's body: the gate checks it.
    expect(await updateCardAction(CARD, { frame_anatomy: { dfcIcon: "moon" } })).toEqual(unavailable);
    expect(cardWrites(stub)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// TODO 4.86 — the dungeon on the server (the independent check of #918):
//   • its stone's TONE is what the frame is gated in (decision Q5): a create
//     or an edit onto an unverified tone is refused, a verified one saves;
//   • the floor is its picture (Q6): a public dungeon with no art of its own
//     stays public (every other card's rule unchanged);
//   • its rooms keep the map's rules and caps on a new or changed text (an
//     untouched edit is never asked);
//   • a card in decks MAY become one (TODO 4.86 PR 5): the server reads no
//     deck — the database moves its entries onto each deck's dungeons
//     (migration 0221's cards_move_dungeon_entries).
// ---------------------------------------------------------------------------

const ROOMS = "Gate — Scry 1. (Leads to: Vault)\nVault — Draw a card.";
function dungeonPayload(overrides: Record<string, unknown> = {}) {
  const out: Record<string, unknown> = payload({
    title: "The Vault",
    card_type: "dungeon",
    color_identity: ["colorless"],
    subtypes: [],
    rules_text: ROOMS,
    frame_style: { template: "dungeon" },
    art_url: undefined,
    ...overrides,
  });
  // (A dungeon has no P/T: the creature payload's are left out.)
  delete out.power;
  delete out.toughness;
  return out;
}
function storedDungeon(overrides: Record<string, unknown> = {}) {
  return storedRow({
    title: "The Vault",
    card_type: "dungeon",
    subtypes: [],
    power: null,
    toughness: null,
    color_identity: ["colorless"],
    rules_text: ROOMS,
    frame_style: { template: "dungeon" },
    art_url: null,
    ...overrides,
  });
}
/** A stub whose deck_cards read names `entries` rows, and whose cards
 *  write answers `cardsError`. */
function dbWith({ entries = [] as unknown[], cardsError = null as null | { message: string }, entriesError = null as null | { message: string } } = {}) {
  const stub = chainClient((table): ChainAnswer =>
    table === "cards"
      ? cardsError
        ? { data: null, error: cardsError }
        : { data: { id: CARD, slug: "test" }, error: null }
      : table === "deck_cards"
        ? entriesError
          ? { data: null, error: entriesError }
          : { data: entries, error: null }
        : { error: null },
  );
  state.client = stub.client;
  return stub;
}
const insertOf = (stub: ReturnType<typeof chainClient>) =>
  payloadOf(stub.forTable("cards").at(-1)!.calls, "insert") as Record<string, unknown>;

describe("a dungeon's stone is gated (TODO 4.86, Q5)", () => {
  beforeEach(() => {
    state.verified = ["dungeon/c", "dungeon/g"];
  });
  it("a create on an unverified tone is refused; on a verified one it saves", async () => {
    const stub = dbWith();
    expect(await createCardAction(dungeonPayload({ frame_style: { template: "dungeon", dungeonTone: "slate" } }))).toMatchObject({
      ok: false,
      fieldErrors: { frame_style: expect.stringMatching(/isn't available/) },
    });
    expect(cardWrites(stub)).toHaveLength(0);
    expect(await createCardAction(dungeonPayload({ frame_style: { template: "dungeon", dungeonTone: "moss" } }))).toMatchObject({ ok: true });
  });
  it("an edit to an unverified tone is refused; to a verified one it saves the tone", async () => {
    state.existing = storedDungeon();
    let stub = dbWith();
    expect(await updateCardAction(CARD, { frame_anatomy: { dungeonTone: "amethyst" } })).toMatchObject({
      ok: false,
      fieldErrors: { frame_style: expect.stringMatching(/isn't available/) },
    });
    expect(stub.forTable("cards").some((e) => e.calls.some((c) => c.method === "update"))).toBe(false);
    stub = dbWith();
    expect(await updateCardAction(CARD, { frame_anatomy: { dungeonTone: "moss" } })).toMatchObject({ ok: true });
    expect(updateOf(stub).frame_style).toMatchObject({ template: "dungeon", dungeonTone: "moss" });
  });
});

describe("a dungeon's floor is its picture (TODO 4.86, Q6)", () => {
  beforeEach(() => {
    state.verified = ["dungeon/c", "m15/w"];
  });
  it("a public dungeon with no art of its own is stored public — a card with no art still lands private", async () => {
    let stub = dbWith();
    expect(await createCardAction(dungeonPayload())).toMatchObject({ ok: true });
    expect(insertOf(stub).visibility).toBe("public");
    stub = dbWith();
    expect(await createCardAction(payload({ art_url: undefined }))).toMatchObject({ ok: true });
    expect(insertOf(stub).visibility).toBe("private");
  });
  it("an edit leaves an artless public dungeon public", async () => {
    state.existing = storedDungeon({ visibility: "private" });
    const stub = dbWith();
    expect(await updateCardAction(CARD, { visibility: "public" })).toMatchObject({ ok: true });
    expect(updateOf(stub).visibility).toBe("public");
  });
});

describe("a dungeon's rooms keep the map's rules on the server (TODO 4.86, Q4)", () => {
  beforeEach(() => {
    state.verified = ["dungeon/c"];
  });
  it("a new dungeon whose map breaks a rule is refused on the rules field", async () => {
    const stub = dbWith();
    expect(await createCardAction(dungeonPayload({ rules_text: "Gate — Scry 1. (Leads to: Nowhere)\nVault — Draw a card." }))).toMatchObject({
      ok: false,
      fieldErrors: { rules_text: expect.stringMatching(/Nowhere/) },
    });
    expect(cardWrites(stub)).toHaveLength(0);
  });

  // The caps, in texts the schema's 4,000 characters let through (the map's
  // own rule refuses them, nothing before it).
  it("the caps: 13 short rooms, or 5 rooms on one level, are refused on the rules field", async () => {
    const stub = dbWith();
    // 1-4-4-3-1: five levels of at most four rooms, thirteen in all.
    const level = (names: string[], next: string[]) => names.map((name) => `${name} — Scry 1. (Leads to: ${next.join(", ")})`);
    const thirteen = [
      ...level(["Gate"], ["A1", "A2", "A3", "A4"]),
      ...level(["A1", "A2", "A3", "A4"], ["B1", "B2", "B3", "B4"]),
      ...level(["B1", "B2", "B3", "B4"], ["C1", "C2", "C3"]),
      ...level(["C1", "C2", "C3"], ["End"]),
      "End — Draw a card.",
    ].join("\n");
    expect(thirteen.length).toBeLessThan(4000);
    expect(await createCardAction(dungeonPayload({ rules_text: thirteen }))).toMatchObject({
      ok: false,
      fieldErrors: { rules_text: "The dungeon has 13 rooms: it holds at most 12." },
    });
    const fiveWide = [...level(["Gate"], ["A1", "A2", "A3", "A4", "A5"]), ...level(["A1", "A2", "A3", "A4", "A5"], ["End"]), "End — Draw a card."].join("\n");
    expect(await createCardAction(dungeonPayload({ rules_text: fiveWide }))).toMatchObject({
      ok: false,
      fieldErrors: { rules_text: "Level 2 has 5 rooms: a level holds at most 4." },
    });
    expect(cardWrites(stub)).toHaveLength(0);
  });

  it("a 600-room text is refused too — by the schema's 4,000-character cap, before the map is read", async () => {
    dbWith();
    const many = Array.from({ length: 600 }, (_, i) => (i === 599 ? `R${i} — Scry 1.` : `R${i} — Scry 1. (Leads to: R${i + 1})`)).join("\n");
    expect(many.length).toBeGreaterThan(4000);
    expect(await createCardAction(dungeonPayload({ rules_text: many }))).toMatchObject({ ok: false, fieldErrors: { rules_text: expect.any(String) } });
  });
  it("an edit that changes the rooms is asked; an untouched one never is", async () => {
    const broken = "Gate — Scry 1.\nVault — Draw a card.";
    state.existing = storedDungeon({ rules_text: broken });
    let stub = dbWith();
    expect(await updateCardAction(CARD, { title: "The Old Vault", rules_text: broken })).toMatchObject({ ok: true });
    expect(updateOf(stub).title).toBe("The Old Vault");
    stub = dbWith();
    expect(await updateCardAction(CARD, { rules_text: `${broken}\nCellar — Scry 2.` })).toMatchObject({
      ok: false,
      fieldErrors: { rules_text: expect.any(String) },
    });
  });
});

describe("a card in decks may become a dungeon (TODO 4.86 PR 5)", () => {
  beforeEach(() => {
    state.verified = ["dungeon/c", "m15/w"];
    state.existing = storedRow({ color_identity: ["white"], frame_style: { template: "m15" } });
  });
  const toDungeon = { card_type: "dungeon", rules_text: ROOMS, frame_style: { template: "dungeon" }, color_identity: ["colorless"], subtypes: [] };
  const OTHER = "99999999-9999-4999-8999-999999999999";
  const deckRow = (deck: string, board: string, owner: string, title: string) => ({
    deck_id: deck,
    board,
    decks: { title, slug: title.toLowerCase().replace(/\s+/g, "-"), owner_id: owner },
  });

  // Fix round 1 (F1): the database moves the entries in the MAKER's own
  // decks only (and refuses while another person's deck links the card) —
  // the save reads which of the maker's decks it moves, and says so.
  it("saves, and says which of the maker's own decks moved onto their dungeons", async () => {
    const stub = dbWith({
      entries: [
        deckRow("d1", "main", USER, "Goblins"),
        deckRow("d1", "side", USER, "Goblins"),
        deckRow("d2", "maybe", USER, "Dragons"),
        deckRow("d3", "dungeon", USER, "Already There"),
      ],
    });
    const result = await updateCardAction(CARD, toDungeon);
    expect(result).toMatchObject({
      ok: true,
      dungeonDeckMoves: { direction: "in", decks: [{ title: "Goblins", slug: "goblins" }, { title: "Dragons", slug: "dragons" }] },
    });
    if (!result.ok || !result.dungeonDeckMoves) throw new Error("no notice");
    expect(dungeonDeckMovesMessage(result.dungeonDeckMoves)).toBe(
      "Now a dungeon: it moved to the dungeons of “Goblins” and “Dragons” — listed once, never counted.",
    );
    // The entries are read by the card, embedding the deck by its key's NAME.
    const read = stub.forTable("deck_cards")[0]!.calls;
    expect(read.find((c) => c.method === "select")?.args[0]).toMatch(/decks!deck_cards_deck_id_fkey\(title, slug, owner_id\)/);
    expect(read).toContainEqual({ method: "eq", args: ["card_id", CARD] });
    expect(stub.forTable("cards").some((e) => e.calls.some((c) => c.method === "update"))).toBe(true);
  });

  it("a card in no deck of the maker's: no notice", async () => {
    dbWith({ entries: [] });
    const result = await updateCardAction(CARD, toDungeon);
    expect(result.ok).toBe(true);
    expect(result).not.toHaveProperty("dungeonDeckMoves");
  });

  it("an edit that doesn't cross the line reads no deck", async () => {
    const stub = dbWith({ entries: [deckRow("d1", "main", USER, "Goblins")] });
    expect(await updateCardAction(CARD, { title: "Gatekeeper II" })).toMatchObject({ ok: true });
    expect(stub.forTable("deck_cards")).toEqual([]);
  });

  it("out of the dungeons: back onto the main deck, and the notice says so", async () => {
    state.existing = storedDungeon({ color_identity: ["white"] });
    dbWith({ entries: [deckRow("d1", "dungeon", USER, "Goblins"), deckRow("d2", "main", USER, "Elves")] });
    const result = await updateCardAction(CARD, {
      card_type: "creature",
      frame_style: { template: "m15" },
      color_identity: ["white"],
      power: "2",
      toughness: "2",
      rules_text: "Flying",
    });
    expect(result).toMatchObject({ ok: true, dungeonDeckMoves: { direction: "out", decks: [{ title: "Goblins", slug: "goblins" }] } });
    if (!result.ok || !result.dungeonDeckMoves) throw new Error("no notice");
    expect(dungeonDeckMovesMessage(result.dungeonDeckMoves)).toBe(
      "No longer a dungeon: it moved onto the main deck of “Goblins” (a dungeon has no other board to go back to) — move it where it belongs.",
    );
  });

  it("entries that couldn't be read are said as “your decks”, never as none", async () => {
    dbWith({ entriesError: { message: "connection reset" } });
    const result = await updateCardAction(CARD, toDungeon);
    expect(result).toMatchObject({ ok: true, dungeonDeckMoves: { direction: "in", decks: null } });
    if (!result.ok || !result.dungeonDeckMoves) throw new Error("no notice");
    expect(dungeonDeckMovesMessage(result.dungeonDeckMoves)).toBe("Now a dungeon: it moved to the dungeons of your decks — listed once, never counted.");
  });

  it("refused while other people's decks hold it: a typed refusal that never says how many (owner 2026-12-19), never the database's words", async () => {
    dbWith({
      entries: [deckRow("d1", "main", USER, "Goblins"), deckRow("d9", "main", OTHER, "Theirs")],
      cardsError: { message: "dungeon_in_others_decks — this card is in other people's decks, so it can't become a dungeon or stop being one" },
    });
    expect(await updateCardAction(CARD, toDungeon)).toEqual({
      ok: false,
      code: DUNGEON_IN_OTHERS_DECKS,
      formError: "This card is in other people's decks, so it can't become a dungeon.",
    });
  });

  it("…and out of the dungeons: the same refusal in its words", async () => {
    state.existing = storedDungeon({ color_identity: ["white"] });
    dbWith({ cardsError: { message: "dungeon_in_others_decks — this card is in other people's decks" } });
    expect(
      await updateCardAction(CARD, { card_type: "creature", frame_style: { template: "m15" }, color_identity: ["white"], power: "2", toughness: "2", rules_text: "Flying" }),
    ).toEqual({
      ok: false,
      code: DUNGEON_IN_OTHERS_DECKS,
      formError: "This card is in other people's decks, so it can't stop being a dungeon.",
    });
  });

  it("a database still on round 1's guard (a count in its message) never has that count said", async () => {
    dbWith({ cardsError: { message: "dungeon_in_others_decks: 3 — this card is in other people's decks, so it can't become a dungeon or stop being one" } });
    const result = await updateCardAction(CARD, toDungeon);
    expect(result).toEqual({ ok: false, code: DUNGEON_IN_OTHERS_DECKS, formError: "This card is in other people's decks, so it can't become a dungeon." });
    if (result.ok) throw new Error("saved");
    expect(result.formError).not.toMatch(/\d/);
  });

  it("0220's guard (a database 0221 hasn't reached) reads in words too (F8)", async () => {
    dbWith({ cardsError: { message: "dungeon_not_in_decks: a card in a deck can't become a dungeon yet" } });
    expect(await updateCardAction(CARD, toDungeon)).toEqual({ ok: false, code: DUNGEON_NOT_IN_DECKS, formError: DUNGEON_IN_DECK_MESSAGE });
  });

  // The re-check: a card BECOMING a dungeon has its text read as rooms even
  // when the edit leaves the text alone — "Flying" is no map.
  it("a card that becomes a dungeon with its old text unchanged is asked for rooms", async () => {
    state.existing = storedRow({ color_identity: ["white"], frame_style: { template: "m15" }, rules_text: "Flying" });
    const stub = dbWith();
    const sameText: Record<string, unknown> = { ...toDungeon };
    delete sameText.rules_text;
    expect(await updateCardAction(CARD, sameText)).toMatchObject({ ok: false, fieldErrors: { rules_text: expect.any(String) } });
    expect(stub.forTable("cards").some((e) => e.calls.some((c) => c.method === "update"))).toBe(false);
  });
});
