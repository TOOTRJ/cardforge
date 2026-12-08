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
import { SECOND_PART_WORDS } from "@/lib/creator/second-part";
import { undrawnSentence } from "@/components/creator/fuse-bar-note";
import {
  FUSE_DRESS,
  fuseBarNoteOf,
  fuseFollowFrameFor,
  fuseFollowSaveRefusal,
  fuseFollowStep,
  fuseFollowTarget,
  halvesHoldFuseLine,
  intendedSecondPartColors,
  withFuseLineAdded,
  type FuseFollowCard,
  type FuseFollowInputs,
  type FuseFollowState,
} from "@/lib/creator/fuse-follow";
import { FRAME_TEMPLATE_VALUES, TEMPLATE_SKIN_VARIANTS, type ColorIdentity, type FrameTemplate } from "@/types/card";
import { partColorFromCost } from "@/lib/cards/part-color";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";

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

describe("fuseFollowTarget: one answer for the card as it stands (M1 of #877's check)", () => {
  const only = (...keys: string[]) => new Set(keys);
  /** Wear {1}{R} // Tear with the given second-part cost, its colour still
   *  the cost's to fill unless `colors` says it was picked. */
  const wearTear = (over: {
    template?: FrameTemplate;
    holds?: boolean;
    colors?: ColorIdentity[];
    partColor?: boolean;
    cost?: string;
    backColors?: ColorIdentity[];
    followsCost?: boolean;
    kind?: FuseFollowState["kind"];
  } = {}): FuseFollowState => ({
    kind: over.kind ?? "split",
    template: over.template ?? "split",
    holdsFuseLine: over.holds ?? true,
    card: {
      cardType: "instant",
      supertype: null,
      subtypes: [],
      title: "Wear",
      rulesText: "Destroy target artifact.",
      colorIdentity: over.colors ?? ["red"],
      frameStyle: { partColor: over.partColor ?? true },
    },
    secondPart: { colors: over.backColors ?? [], cost: over.cost ?? "", followsCost: over.followsCost ?? true },
  });
  const keysOf = (pickable: Set<string>, published: Set<string> = pickable) => ({ pickable, published });
  const SPLIT = ["split/r", "split/w", "split/u"];

  it("the second part's cost asks for its colour: white with fuse/r alone keeps a card OFF the dress, whichever frame it wears", () => {
    const keys = keysOf(only(...SPLIT, "fuse/r"));
    for (const template of ["split", "fuse"] as FrameTemplate[]) {
      expect(fuseFollowTarget(wearTear({ template, cost: "{W}" }), keys), template).toBe("split");
      // …with the colour the colour follow left on the dress ([]: white
      // isn't verified there) — still the cost's white that is asked.
      expect(fuseFollowTarget(wearTear({ template, cost: "{W}", backColors: [] }), keys), template).toBe("split");
      // A red second half: the dress.
      expect(fuseFollowTarget(wearTear({ template, cost: "{R}" }), keys), template).toBe("fuse");
      // No cost yet: the card's colour alone.
      expect(fuseFollowTarget(wearTear({ template, cost: "" }), keys), template).toBe("fuse");
    }
    expect(intendedSecondPartColors({ colors: [], cost: "{W}", followsCost: true })).toEqual(["white"]);
    expect(intendedSecondPartColors({ colors: ["blue"], cost: "{W}", followsCost: false })).toEqual(["blue"]);
  });

  it("a colour picked in the row (or an import's) is the one asked", () => {
    const keys = keysOf(only(...SPLIT, "fuse/r", "fuse/u"));
    expect(fuseFollowTarget(wearTear({ cost: "{W}", backColors: ["blue"], followsCost: false }), keys)).toBe("fuse");
    expect(fuseFollowTarget(wearTear({ cost: "{R}", backColors: ["white"], followsCost: false }), keys)).toBe("split");
  });

  it("the look off: the card's colour alone", () => {
    const keys = keysOf(only(...SPLIT, "fuse/r"));
    expect(fuseFollowTarget(wearTear({ cost: "{W}", partColor: false }), keys)).toBe("fuse");
  });

  it("no Fuse line: split where it saves, else the card stays on the dress — never onto it", () => {
    expect(fuseFollowTarget(wearTear({ template: "fuse", holds: false }), keysOf(only(...SPLIT, "fuse/r")))).toBe("split");
    expect(fuseFollowTarget(wearTear({ template: "fuse", holds: false }), keysOf(only("split/w", "fuse/r")))).toBe("fuse");
    expect(fuseFollowTarget(wearTear({ template: "split", holds: false }), keysOf(only("fuse/r")))).toBe("split");
  });

  it("the way back reads the second part as the colour follow would leave it on split (none where split lacks its colour)", () => {
    // White verified on the dress, not on split: back on split the half
    // prints in the card's colour, and the save passes.
    const keys = keysOf(only("split/r", "fuse/r", "fuse/w"));
    expect(fuseFollowTarget(wearTear({ template: "fuse", holds: false, cost: "{W}", backColors: ["white"] }), keys)).toBe("split");
  });

  it("an admin's frame preview: the frame gate counts the previewed combos; the second part's colour the published ones, unless the save is itself a preview (L1)", () => {
    const published = only(...SPLIT, "fuse/r");
    const pickable = only(...published, "fuse/w", "fuse/u");
    /** The creator's answer (isFramePreviewSave): the frame combo in the
     *  card's colour is previewed, not published. */
    const preview = (colorKey: string) => (template: FrameTemplate) => !published.has(`${template}/${colorKey}`);
    const keys = (colorKey: string) => ({ pickable, published, previewSave: preview(colorKey) });
    // P5: fuse/r published (no preview save) and fuse/w only previewed —
    // the server's part gate would refuse white.
    expect(fuseFollowTarget(wearTear({ cost: "{W}" }), keys("r"))).toBe("split");
    // A red // red card: the dress.
    expect(fuseFollowTarget(wearTear({ cost: "{R}" }), keys("r"))).toBe("fuse");
    // A blue card on a previewed combo is a flagged preview the server
    // doesn't gate: its white half is judged on the pickable set.
    expect(fuseFollowTarget(wearTear({ colors: ["blue"], cost: "{W}" }), keys("u"))).toBe("fuse");
    // …and nothing of the dress published at all (dev before its tick):
    // every save on it is a preview.
    const nothing = only(...SPLIT);
    const allPreviewed = { pickable: only(...SPLIT, "fuse/r", "fuse/w"), published: nothing, previewSave: (t: FrameTemplate) => t === "fuse" };
    expect(fuseFollowTarget(wearTear({ cost: "{W}" }), allPreviewed)).toBe("fuse");
    // Without a preview the same sets are one: no previewSave, no preview.
    expect(fuseFollowTarget(wearTear({ cost: "{W}" }), { pickable, published })).toBe("split");
  });

  it("…and a save that is no preview is gated on the published set in the FIRST part's own colour (the re-check's L1: Turn // Burn)", () => {
    // Everything published but the dress in blue, which the admin previews.
    const published = only(...SPLIT, "split/m", "fuse/r", "fuse/w", "fuse/m");
    const pickable = only(...published, "fuse/u");
    // The flag the payload carries reads the card's colour (gold: fuse/m is
    // published → no preview); the action then gates in frameGateColors'
    // colour — the first part's blue.
    const previewSave = (template: FrameTemplate) => !published.has(`${template}/m`);
    const turnBurn: FuseFollowState = {
      ...wearTear({ colors: ["multicolor"], cost: "{1}{R}", backColors: ["red"], followsCost: false }),
      card: { ...wearTear().card, colorIdentity: ["multicolor"], frameStyle: { partColor: true, firstPartColor: ["blue"] } },
    };
    expect(fuseFollowTarget(turnBurn, { pickable, published, previewSave })).toBe("split");
    // The action agrees: its frame gate refuses the dress in blue.
    expect(fuseFollowSaveRefusal("fuse", { ...turnBurn.card, backColors: ["red"] }, published)).toMatch(/blue/);
    // Give // Take's green first half: the same.
    const giveTake: FuseFollowState = {
      ...turnBurn,
      card: { ...turnBurn.card, frameStyle: { partColor: true, firstPartColor: ["green"] } },
      secondPart: { colors: ["blue"], cost: "{2}{U}", followsCost: false },
    };
    expect(fuseFollowTarget(giveTake, { pickable, published, previewSave })).toBe("split");
    // With fuse/u published too, Turn // Burn wears the dress.
    expect(fuseFollowTarget(turnBurn, { pickable, published: only(...published, "fuse/u"), previewSave: () => false })).toBe("fuse");
  });

  it("any other kind or frame as it is", () => {
    const keys = keysOf(only(...SPLIT, "fuse/r"));
    expect(fuseFollowTarget(wearTear({ kind: "aftermath", template: "split" }), keys)).toBe("split");
    expect(fuseFollowTarget(wearTear({ template: "aftermath" as FrameTemplate }), keys)).toBe("aftermath");
    expect(fuseFollowTarget(wearTear({ template: "m15" as FrameTemplate }), keys)).toBe("m15");
  });

  it("the frame a card wears never changes the answer where either frame saves (order independence)", () => {
    const tickLists = [
      [...SPLIT],
      [...SPLIT, "fuse/r"],
      [...SPLIT, "fuse/r", "fuse/w"],
      ["split/r", "fuse/r", "fuse/w"],
      ["split/w", "fuse/r"],
      [...SPLIT, "fuse/w", "fuse/u", "fuse/m"],
    ];
    let compared = 0;
    for (const ticks of tickLists) {
      const keys = keysOf(new Set(ticks));
      for (const holds of [true, false]) {
        for (const colors of [["red"], ["white"], ["multicolor"]] as ColorIdentity[][]) {
          for (const partColor of [true, false]) {
            for (const cost of ["", "{W}", "{R}", "{U}", "{W}{U}"]) {
              for (const followsCost of [true, false]) {
                const state = (template: FrameTemplate) =>
                  wearTear({ template, holds, colors, partColor, cost, followsCost, backColors: followsCost ? [] : ["white"] });
                const fromSplit = fuseFollowTarget(state("split"), keys);
                const fromFuse = fuseFollowTarget(state("fuse"), keys);
                const stuck = fromSplit === "split" && fromFuse === "fuse";
                if (!stuck) {
                  expect(fromSplit, JSON.stringify({ ticks, holds, colors, partColor, cost, followsCost })).toBe(fromFuse);
                  compared += 1;
                }
                // …and "stuck" is only ever a card split refuses (with its
                // second part as the colour follow leaves it there) — and,
                // with a Fuse line, the dress too.
                if (stuck) {
                  const fromCost = partColorFromCost(cost);
                  const onSplit = !followsCost
                    ? (["white"] as ColorIdentity[])
                    : fromCost.length > 0 && keys.pickable.has(`split/${pickFrameColorKey([...fromCost])}`)
                      ? fromCost
                      : [];
                  const card = state("split").card;
                  expect(fuseFollowSaveRefusal("split", { ...card, backColors: onSplit }, keys.pickable)).not.toBeNull();
                  if (holds) {
                    const asked = followsCost ? fromCost : (["white"] as ColorIdentity[]);
                    expect(fuseFollowSaveRefusal("fuse", { ...card, backColors: asked }, keys.pickable)).not.toBeNull();
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(400);
  });
});

describe("fuseFollowStep: the follow moves only a frame it would itself have chosen (N1 of the re-check)", () => {
  const keys = { pickable: new Set(["split/r", "split/w", "fuse/r"]), published: new Set(["split/r", "split/w", "fuse/r"]) };
  const inputs = (over: { holds?: boolean; cost?: string; partColor?: boolean; colors?: ColorIdentity[] } = {}): FuseFollowInputs => ({
    kind: "split",
    holdsFuseLine: over.holds ?? true,
    card: {
      cardType: "instant",
      supertype: null,
      subtypes: [],
      title: "Fast",
      rulesText: "x",
      colorIdentity: over.colors ?? ["red"],
      frameStyle: { partColor: over.partColor ?? true },
    },
    secondPart: { colors: [], cost: over.cost ?? "{2}{R}", followsCost: true },
  });
  const step = (template: FrameTemplate, previous: FuseFollowInputs, next: FuseFollowInputs, settledHere = false) =>
    fuseFollowStep({ template, previous, next, settledHere }, keys);

  it("a frame that agrees with the follow follows", () => {
    expect(step("split", inputs({ holds: false }), inputs())).toBe("fuse");
    expect(step("fuse", inputs(), inputs({ holds: false }))).toBe("split");
    expect(step("fuse", inputs(), inputs({ cost: "{W}" }))).toBe("split");
  });

  it("a frame it would not have chosen stands (Fast // Furious settled on split, E7)", () => {
    // Settled on split with a Fuse line the dress is verified for: the follow
    // would say fuse — the import said split.
    expect(step("split", inputs(), inputs({ partColor: false }))).toBe("split");
    expect(step("split", inputs({ partColor: false }), inputs())).toBe("split");
    expect(step("split", inputs(), inputs({ cost: "{3}{R}" }))).toBe("split");
  });

  it("…until the maker's edits make the answer the frame's own; then it follows", () => {
    // The line off: the answer is split, the frame it wears — no move…
    expect(step("split", inputs(), inputs({ holds: false }))).toBe("split");
    // …and the next edit follows.
    expect(step("split", inputs({ holds: false }), inputs({ cost: "{3}{R}" }))).toBe("fuse");
  });

  it("a round trip back to the settled inputs never moves", () => {
    expect(step("split", inputs({ holds: false }), inputs(), true)).toBe("split");
    expect(step("fuse", inputs({ holds: false }), inputs({ holds: false }), true)).toBe("fuse");
  });

  it("the inputs before an edit are judged with THEIR OWN preview flag (the second re-check's PREV)", () => {
    // An admin previews the dress; everything is published but fuse/u and
    // fuse/w. The flag the payload carries reads the judged card's colour.
    const published = new Set(["split/r", "split/w", "split/u", "fuse/r", "fuse/b", "fuse/g", "fuse/c", "fuse/m"]);
    const pickable = new Set([...published, "fuse/u", "fuse/w"]);
    const k = {
      pickable,
      published,
      previewSave: (template: FrameTemplate, card: FuseFollowState["card"]) => !published.has(`${template}/${pickFrameColorKey([...(card.colorIdentity ?? [])])}`),
    };
    const blueW = inputs({ colors: ["blue"], cost: "{W}" });
    const redW = inputs({ colors: ["red"], cost: "{W}" });
    // Blue with a white half wears the dress as a flagged preview…
    expect(fuseFollowTarget({ ...blueW, template: "split" }, k)).toBe("fuse");
    // …and made red there, the save is no preview: the white half is
    // refused on the published set — the card goes back to split.
    expect(fuseFollowStep({ template: "fuse", previous: blueW, next: redW, settledHere: false }, k)).toBe("split");
    expect(fuseFollowSaveRefusal("fuse", { ...redW.card, backColors: ["white"] }, published)).toMatch(/white/);
  });

  it("…and with a preview session, any order still ends where one evaluation of the final card says (M1)", () => {
    const published = new Set(["split/r", "split/w", "split/u", "fuse/r", "fuse/b", "fuse/g", "fuse/c", "fuse/m"]);
    const pickable = new Set([...published, "fuse/u", "fuse/w"]);
    const k = {
      pickable,
      published,
      previewSave: (template: FrameTemplate, card: FuseFollowState["card"]) => !published.has(`${template}/${pickFrameColorKey([...(card.colorIdentity ?? [])])}`),
    };
    const edits: Record<string, (x: FuseFollowInputs) => FuseFollowInputs> = {
      line: (x) => ({ ...x, holdsFuseLine: true }),
      costW: (x) => ({ ...x, secondPart: { ...x.secondPart!, cost: "{W}" } }),
      red: (x) => ({ ...x, card: { ...x.card, colorIdentity: ["red"] } }),
      pcOff: (x) => ({ ...x, card: { ...x.card, frameStyle: { partColor: false } } }),
    };
    const permutations = <T,>(items: T[]): T[][] =>
      items.length <= 1 ? [items] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
    let checked = 0;
    for (const set of [["costW", "line", "red"], ["costW", "line", "red", "pcOff"], ["line", "red", "pcOff"]]) {
      const start = inputs({ holds: false, cost: "", colors: ["blue"] });
      const final = set.reduce((x, name) => edits[name]!(x), start);
      const single = fuseFollowTarget({ ...final, template: "split" }, k);
      expect(fuseFollowTarget({ ...final, template: "fuse" }, k)).toBe(single);
      for (const order of permutations(set)) {
        let template: FrameTemplate = "split";
        let state = start;
        for (const name of order) {
          const next = edits[name]!(state);
          template = fuseFollowStep({ template, previous: state, next, settledHere: false }, k);
          state = next;
        }
        expect(template, order.join(" > ")).toBe(single);
        checked += 1;
      }
    }
    expect(checked).toBe(6 + 24 + 6);
  });

  it("a card the maker typed: any order of the same edits ends where one evaluation of the final card says (M1)", () => {
    type Edit = (state: FuseFollowInputs) => FuseFollowInputs;
    const edits: Record<string, Edit> = {
      line: (x) => ({ ...x, holdsFuseLine: true }),
      costW: (x) => ({ ...x, secondPart: { ...x.secondPart!, cost: "{W}" } }),
      white: (x) => ({ ...x, card: { ...x.card, colorIdentity: ["white"] } }),
      pcOff: (x) => ({ ...x, card: { ...x.card, frameStyle: { partColor: false } } }),
    };
    const permutations = <T,>(items: T[]): T[][] =>
      items.length <= 1 ? [items] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
    const tickLists = [
      ["split/r", "split/w", "fuse/r"],
      ["split/r", "split/w", "fuse/r", "fuse/w"],
      ["split/r", "fuse/r", "fuse/w"],
      ["split/r", "split/w", "fuse/w"],
    ];
    // (Each edit sets a field of its own, so every order makes the same card.)
    const sets = [["line", "costW", "white"], ["line", "costW", "pcOff"], ["line", "pcOff", "white"], ["line", "white", "pcOff", "costW"]];
    let checked = 0;
    for (const ticks of tickLists) {
      const k = { pickable: new Set(ticks), published: new Set(ticks) };
      for (const set of sets) {
        const start: FuseFollowInputs = { ...inputs({ holds: false, cost: "" }) };
        const final = set.reduce((x, name) => edits[name]!(x), start);
        const fromSplit = fuseFollowTarget({ ...final, template: "split" }, k);
        const fromFuse = fuseFollowTarget({ ...final, template: "fuse" }, k);
        if (fromSplit !== fromFuse) continue; // a card neither frame saves
        for (const order of permutations(set)) {
          let template: FrameTemplate = "split";
          let state = start;
          for (const name of order) {
            const next = edits[name]!(state);
            template = fuseFollowStep({ template, previous: state, next, settledHere: false }, k);
            state = next;
          }
          expect(template, JSON.stringify({ ticks, order })).toBe(fromSplit);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe("the note (Q3)", () => {
  const none = { first: 0, second: 0 };
  it("Add Fuse while no half holds a Fuse line", () => {
    expect(fuseBarNoteOf("Destroy target artifact.", "Destroy target enchantment.")).toEqual({ addFuse: true, barHalf: null, undrawn: none });
    expect(fuseBarNoteOf(null, null)).toEqual({ addFuse: true, barHalf: null, undrawn: none });
    expect(fuseBarNoteOf("Fuse the halves.", null)).toEqual({ addFuse: true, barHalf: null, undrawn: none });
    expect(fuseBarNoteOf(`x\n${FUSE_LINE_TEXT}`, null)).toEqual({ addFuse: false, barHalf: "first", undrawn: none });
    expect(fuseBarNoteOf(null, `x\n${FUSE_LINE_TEXT}`)).toEqual({ addFuse: false, barHalf: "second", undrawn: none });
  });

  it("names every Fuse line the bar never draws — the bar prints the first half's first, else the second half's first", () => {
    // The same line twice (Oracle's way): nothing more to say.
    expect(fuseBarNoteOf(`a\n${FUSE_LINE_TEXT}`, `b\n${FUSE_LINE_TEXT}`).undrawn).toEqual(none);
    expect(fuseBarNoteOf(`a\n${FUSE_LINE_TEXT}`, `b\n  ${FUSE_LINE_TEXT}  `).undrawn).toEqual(none);
    // The second half's different line.
    expect(fuseBarNoteOf("a\nFuse", `b\n${FUSE_LINE_TEXT}`)).toEqual({ addFuse: false, barHalf: "first", undrawn: { first: 0, second: 1 } });
    expect(fuseBarNoteOf(`a\n${FUSE_LINE_TEXT}`, "b\nFuse (Cast both.)").undrawn).toEqual({ first: 0, second: 1 });
    // A SECOND different line in the bar's own half.
    expect(fuseBarNoteOf(`a\n${FUSE_LINE_TEXT}\nFuse`, null)).toEqual({ addFuse: false, barHalf: "first", undrawn: { first: 1, second: 0 } });
    // The second half's second line when the first half has none.
    expect(fuseBarNoteOf("a", `b\n${FUSE_LINE_TEXT}\nFuse`)).toEqual({ addFuse: false, barHalf: "second", undrawn: { first: 0, second: 1 } });
    // Both halves.
    expect(fuseBarNoteOf("a\nFuse\nFuse (x)", "b\nFuse (y)").undrawn).toEqual({ first: 1, second: 1 });
    // The second half alone, one line: its line IS the bar's.
    expect(fuseBarNoteOf("a", "b\nFuse (Cast both.)").undrawn).toEqual(none);
  });

  it("the sentence says where they are and whose line the bar prints", () => {
    const words = SECOND_PART_WORDS.split!;
    const say = (front: string | null, back: string | null) => undrawnSentence(fuseBarNoteOf(front, back), words);
    expect(say(`a\n${FUSE_LINE_TEXT}`, `b\n${FUSE_LINE_TEXT}`)).toBeNull();
    expect(say("a", "b")).toBeNull();
    expect(say("a\nFuse", `b\n${FUSE_LINE_TEXT}`)).toBe("The right half’s different Fuse line isn’t drawn: the bar prints the left half’s.");
    expect(say(`a\n${FUSE_LINE_TEXT}\nFuse`, null)).toBe("The left half’s different Fuse line isn’t drawn: the bar prints the left half’s first.");
    expect(say("a", `b\n${FUSE_LINE_TEXT}\nFuse`)).toBe("The right half’s different Fuse line isn’t drawn: the bar prints the right half’s first.");
    expect(say("a\nFuse\nFuse (x)", "b\nFuse (y)")).toBe("Both halves’ different Fuse lines aren’t drawn: the bar prints the left half’s first.");
    expect(say("a\nFuse", "b\nFuse (x)\nFuse (y)")).toBe("The right half’s different Fuse lines aren’t drawn: the bar prints the left half’s.");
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
