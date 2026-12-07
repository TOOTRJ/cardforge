import { beforeEach, describe, expect, it, vi } from "vitest";
import { called, chainClient, type ChainAnswer } from "@/tests/stubs/supabase-chain";

// ---------------------------------------------------------------------------
// The fuse dress in the creator (TODO 4.7's fuse, owner Q1 + Q3 of #873 "as
// recommended") — the pure rules of lib/creator/fuse-follow.ts:
//   • the follow's frame: split ↔ fuse on the halves' Fuse line, the split
//     kind only, the bar's own reading of a Fuse line;
//   • the follow's gate AGREES with the save's: for every card state and
//     tick list below, fuseFollowSaveRefusal says "saves" exactly where the
//     real createCardAction saves the card on that frame (its frame gate in
//     the first part's colour, its second-part colour gate, its kind gate);
//   • the note's state and Add Fuse's text.
// The creator wiring is creator-fuse-follow.test.tsx.
// ---------------------------------------------------------------------------

const USER = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const GAME = "33333333-3333-4333-8333-333333333333";

const state = vi.hoisted(() => ({ verified: [] as string[], client: null as unknown }));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
  getCurrentUser: async () => ({ id: USER }),
  getCurrentUsername: async () => "tester",
  getCurrentProfile: async () => ({ id: USER, is_admin: false }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(), isAdminConfigured: () => false }));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: async () => state.verified }));
vi.mock("@/lib/cards/queries", () => ({ getCardById: async () => null, isSlugTakenForCurrentUser: async () => false }));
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
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";
import { isFuseFrame } from "@/lib/cards/fuse-frame";
import { CARD_KIND_VALUES } from "@/lib/creator/card-kinds";
import {
  FUSE_DRESS,
  fuseBarNoteOf,
  fuseFollowFrameFor,
  fuseFollowSaveRefusal,
  halvesHoldFuseLine,
  withFuseLineAdded,
  type FuseFollowCard,
} from "@/lib/creator/fuse-follow";
import { FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS, type ColorIdentity, type FrameTemplate } from "@/types/card";

describe("the dress the follow moves a card onto", () => {
  it("is the split frame's one fuse skin — the profile with a fuse bar", () => {
    expect(FRAME_TEMPLATE_VALUES.filter((t) => isFuseFrame(t))).toEqual([FUSE_DRESS.template]);
    expect(TEMPLATE_SKIN_VARIANTS[FUSE_DRESS.base]).toContain(FUSE_DRESS.template);
    expect(isFuseFrame(FUSE_DRESS.base)).toBe(false);
  });
});

describe("halvesHoldFuseLine: the bar's own reading of a Fuse line", () => {
  it("a paragraph that IS a Fuse line, in either half", () => {
    expect(halvesHoldFuseLine(`Destroy target artifact.\n${FUSE_LINE_TEXT}`, null)).toBe(true);
    expect(halvesHoldFuseLine("Destroy target artifact.", `Destroy target enchantment.\n${FUSE_LINE_TEXT}`)).toBe(true);
    expect(halvesHoldFuseLine("Fuse", "")).toBe(true);
    expect(halvesHoldFuseLine("  fuse.  ", null)).toBe(true);
    expect(halvesHoldFuseLine("Draw a card.\nFuse (Cast both.)", undefined)).toBe(true);
  });

  it("never a fuse word inside a sentence, nor no text at all", () => {
    expect(halvesHoldFuseLine("Fuse the halves of target card.", "Fuse (Cast both.) Draw a card.")).toBe(false);
    expect(halvesHoldFuseLine(null, null)).toBe(false);
    expect(halvesHoldFuseLine("", undefined)).toBe(false);
  });
});

describe("fuseFollowFrameFor: split ↔ fuse on the halves' Fuse line, the split kind only", () => {
  it("split → fuse once a half holds one; fuse → split once none does", () => {
    expect(fuseFollowFrameFor("split", "split", true)).toBe("fuse");
    expect(fuseFollowFrameFor("split", "fuse", false)).toBe("split");
    expect(fuseFollowFrameFor("split", "split", false)).toBe("split");
    expect(fuseFollowFrameFor("split", "fuse", true)).toBe("fuse");
  });

  it("every other kind and template as it is", () => {
    for (const kind of CARD_KIND_VALUES.filter((k) => k !== "split")) {
      expect(fuseFollowFrameFor(kind, "split", true), kind).toBe("split");
      expect(fuseFollowFrameFor(kind, "fuse", false), kind).toBe("fuse");
      expect(fuseFollowFrameFor(kind, "m15", true), kind).toBe("m15");
    }
    for (const template of ["aftermath", "m15", "room"] as FrameTemplate[]) {
      expect(fuseFollowFrameFor("split", template, true), template).toBe(template);
      expect(fuseFollowFrameFor("split", template, false), template).toBe(template);
    }
  });
});

// -- The gate agrees with the save ---------------------------------------------

function db() {
  state.client = chainClient((table, calls): ChainAnswer => {
    if (table === "cards" && called(calls, "insert")) return { data: { id: CARD, slug: "wear" }, error: null };
    return { data: null, error: null, count: 0 };
  }).client;
}

type Case = {
  colors: ColorIdentity[];
  firstPartColor?: ColorIdentity[];
  partColor?: boolean;
  backColors: ColorIdentity[];
};

/** The new card's payload on `template` — what the creator sends for the
 *  card state (a Wear // Tear made by hand). */
function payloadOf(template: FrameTemplate, c: Case) {
  return {
    title: "Wear",
    game_system_id: GAME,
    cost: "{1}{R}",
    color_identity: c.colors,
    card_type: "instant",
    rarity: "uncommon",
    rules_text: `Destroy target artifact.\n${FUSE_LINE_TEXT}`,
    art_url: "https://example.com/art.png",
    visibility: "public",
    frame_style: {
      template,
      finish: "regular",
      ...(c.partColor !== undefined ? { partColor: c.partColor } : {}),
      ...(c.firstPartColor ? { firstPartColor: c.firstPartColor } : {}),
    },
    back_face: {
      title: "Tear",
      cost: "{W}",
      card_type: "instant",
      rules_text: `Destroy target enchantment.\n${FUSE_LINE_TEXT}`,
      color_identity: c.backColors,
    },
  };
}

const cardOf = (c: Case): FuseFollowCard => ({
  cardType: "instant",
  supertype: null,
  subtypes: [],
  title: "Wear",
  rulesText: `Destroy target artifact.\n${FUSE_LINE_TEXT}`,
  colorIdentity: c.colors,
  frameStyle: { partColor: c.partColor, firstPartColor: c.firstPartColor },
  backColors: c.backColors,
});

const CASES: Case[] = [];
for (const colors of [["red"], ["white"], ["multicolor"], ["colorless"]] as ColorIdentity[][]) {
  for (const firstPartColor of [undefined, ["red"]] as (ColorIdentity[] | undefined)[]) {
    for (const partColor of [undefined, true, false]) {
      for (const backColors of [[], ["white"], ["red"], ["red", "white"]] as ColorIdentity[][]) {
        CASES.push({ colors, firstPartColor, partColor, backColors });
      }
    }
  }
}

const TICKS: Record<string, string[]> = {
  "nothing of the dress": ["split/r", "split/w", "split/m", "split/c"],
  "fuse/r": ["split/r", "split/w", "fuse/r"],
  "fuse/r and fuse/w": ["split/r", "split/w", "fuse/r", "fuse/w"],
  "fuse/m": ["split/m", "fuse/m"],
  "fuse/w and fuse/c": ["fuse/w", "fuse/c"],
  "every fuse colour": ["fuse/w", "fuse/u", "fuse/b", "fuse/r", "fuse/g", "fuse/c", "fuse/m"],
};

describe("fuseFollowSaveRefusal agrees with createCardAction, case for case", () => {
  beforeEach(() => db());

  it.each(Object.entries(TICKS))("ticked: %s — on the dress and back on split", async (_name, ticks) => {
    state.verified = ticks;
    const verified = new Set(ticks);
    let saved = 0;
    let refused = 0;
    for (const template of [FUSE_DRESS.template, FUSE_DRESS.base] as FrameTemplate[]) {
      for (const c of CASES) {
        const result = await createCardAction(payloadOf(template, c) as never);
        const gateRefused =
          !result.ok && Boolean(result.fieldErrors?.frame_style || result.fieldErrors?.["back_face.color_identity"]);
        // (Nothing else refuses these payloads: a refusal is the gates'.)
        expect(result.ok || gateRefused, JSON.stringify({ template, c, result })).toBe(true);
        expect(fuseFollowSaveRefusal(template, cardOf(c), verified) === null, JSON.stringify({ template, c })).toBe(result.ok);
        if (result.ok) saved += 1;
        else refused += 1;
      }
    }
    // Each list both saves and refuses something (the matrix bites) — but
    // the one that ticks nothing of the dress, whose dress cases all refuse.
    expect(refused).toBeGreaterThan(0);
    if (ticks.some((key) => key.startsWith("fuse/"))) expect(saved).toBeGreaterThan(0);
  });

  it("names the colours a follow honours: the first part's own, and the second part's while each part is in its own colour", () => {
    const only = (...keys: string[]) => new Set(keys);
    const wearTear = (over: Partial<Case> = {}): FuseFollowCard => cardOf({ colors: ["red"], backColors: ["white"], ...over });
    // Both halves' colours verified: the move saves.
    expect(fuseFollowSaveRefusal("fuse", wearTear(), only("fuse/r", "fuse/w"))).toBeNull();
    // Red alone: the white half would be refused — the card stays.
    expect(fuseFollowSaveRefusal("fuse", wearTear(), only("fuse/r"))).toMatch(/second part's colour/);
    // …unless the look is off: the whole card in its own colour.
    expect(fuseFollowSaveRefusal("fuse", wearTear({ partColor: false }), only("fuse/r"))).toBeNull();
    // A gold card whose first half names its own red (an import's): gated
    // in red, never in gold.
    expect(fuseFollowSaveRefusal("fuse", wearTear({ colors: ["multicolor"], firstPartColor: ["red"] }), only("fuse/r", "fuse/w"))).toBeNull();
    expect(fuseFollowSaveRefusal("fuse", wearTear({ colors: ["multicolor"], firstPartColor: ["red"] }), only("fuse/m", "fuse/w"))).toMatch(/isn't available/);
    // …and in gold when the look is off.
    expect(fuseFollowSaveRefusal("fuse", wearTear({ colors: ["multicolor"], firstPartColor: ["red"], partColor: false }), only("fuse/m"))).toBeNull();
  });
});

describe("the note (Q3)", () => {
  it("Add Fuse while no half holds a Fuse line", () => {
    expect(fuseBarNoteOf("Destroy target artifact.", "Destroy target enchantment.")).toEqual({ addFuse: true, secondDropped: false });
    expect(fuseBarNoteOf(null, null)).toEqual({ addFuse: true, secondDropped: false });
    expect(fuseBarNoteOf("Fuse the halves.", null)).toEqual({ addFuse: true, secondDropped: false });
    expect(fuseBarNoteOf(`x\n${FUSE_LINE_TEXT}`, null)).toEqual({ addFuse: false, secondDropped: false });
    expect(fuseBarNoteOf(null, `x\n${FUSE_LINE_TEXT}`)).toEqual({ addFuse: false, secondDropped: false });
  });

  it("the second half's DIFFERENT Fuse line is the one the bar never draws", () => {
    // The same line twice (Oracle's way): nothing more to say.
    expect(fuseBarNoteOf(`a\n${FUSE_LINE_TEXT}`, `b\n${FUSE_LINE_TEXT}`).secondDropped).toBe(false);
    expect(fuseBarNoteOf(`a\n${FUSE_LINE_TEXT}`, `b\n  ${FUSE_LINE_TEXT}  `).secondDropped).toBe(false);
    // Different: the bar prints the first half's.
    expect(fuseBarNoteOf("a\nFuse", `b\n${FUSE_LINE_TEXT}`).secondDropped).toBe(true);
    expect(fuseBarNoteOf(`a\n${FUSE_LINE_TEXT}`, "b\nFuse (Cast both.)").secondDropped).toBe(true);
    // The second half alone: its line IS the bar's.
    expect(fuseBarNoteOf("a", "b\nFuse (Cast both.)").secondDropped).toBe(false);
  });

  it("Add Fuse appends the canonical line as the first half's last paragraph", () => {
    expect(withFuseLineAdded("Destroy target artifact.")).toBe(`Destroy target artifact.\n${FUSE_LINE_TEXT}`);
    expect(withFuseLineAdded("Destroy target artifact.\n\n")).toBe(`Destroy target artifact.\n${FUSE_LINE_TEXT}`);
    expect(withFuseLineAdded("")).toBe(FUSE_LINE_TEXT);
    expect(withFuseLineAdded(null)).toBe(FUSE_LINE_TEXT);
    expect(FUSE_LINE_TEXT).toBe("Fuse (You may cast one or both halves of this card from your hand.)");
    expect(halvesHoldFuseLine(withFuseLineAdded("Destroy target artifact."), null)).toBe(true);
  });
});
