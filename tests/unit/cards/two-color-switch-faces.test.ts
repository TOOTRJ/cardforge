import { describe, expect, it } from "vitest";
import { resolveTwoColor, twoColorSwitchFaces } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 5.13d (#905's independent check, F1): the ONE two-colour switch
// dresses both faces of a double-faced card, so the creator offers it where
// EITHER face draws a pair — a mono front over a two-colour back included
// (MH3 #237 / #242 / #245 / #247 / #251, KHM #114), which a new card starts
// on (NEW_CARD_ANATOMY) and must be able to turn off. Off, the back draws
// its mono master (resolveTwoColor → null). On the base of this PR the
// walker bodies have no pairs yet (#905, TODO 5.13g, adds them): the walker
// back joins the rule the day they exist — the spell back shows it today.
// ---------------------------------------------------------------------------

const MONO_FRONT = { template: "m15dfcfront", cardType: "creature", colors: ["blue"] as const, cost: "{U}" };
const PAIR_BACK = { template: "m15dfcback", cardType: "creature", colors: ["blue", "black"] as const, cost: null };

describe("which faces the two-colour switch dresses (twoColorSwitchFaces)", () => {
  it("a mono front over a two-colour back: the back alone — and off, the back draws its mono master", () => {
    expect(twoColorSwitchFaces(MONO_FRONT, PAIR_BACK)).toEqual({ front: false, back: true });
    const facts = { colors: [...PAIR_BACK.colors], cost: null, cardType: "creature" };
    expect(resolveTwoColor(getFrameProfile("m15dfcback"), { twoColor: true }, facts)).toMatchObject({ pair: "ub" });
    expect(resolveTwoColor(getFrameProfile("m15dfcback"), { twoColor: false }, facts)).toBeNull();
  });

  it("a two-colour front: the front, whatever the back", () => {
    const front = { ...MONO_FRONT, colors: ["blue", "black"] as const };
    expect(twoColorSwitchFaces(front, { ...PAIR_BACK, colors: ["blue"] })).toEqual({ front: true, back: false });
    expect(twoColorSwitchFaces(front, PAIR_BACK)).toEqual({ front: true, back: true });
  });

  it("never a back that draws no pair: a mono or plain multicolour back, a body with no pairs, no back body, or a front whose frame drops the switch at the save", () => {
    expect(twoColorSwitchFaces(MONO_FRONT, { ...PAIR_BACK, colors: ["blue"] }).back).toBe(false);
    expect(twoColorSwitchFaces(MONO_FRONT, { ...PAIR_BACK, colors: ["multicolor"] }).back).toBe(false);
    expect(twoColorSwitchFaces(MONO_FRONT, null).back).toBe(false);
    expect(twoColorSwitchFaces(MONO_FRONT, { ...PAIR_BACK, template: null }).back).toBe(false);
    // A one-faced card is the front's rule, as before.
    expect(twoColorSwitchFaces({ ...MONO_FRONT, template: "m15" }, null)).toEqual({ front: false, back: false });
    // The walker bodies have no pair masters on this base (#905 adds them).
    const pairless = getFrameProfile("m15pwdfcback").twoColorMasters ?? [];
    expect(twoColorSwitchFaces(MONO_FRONT, { ...PAIR_BACK, template: "m15pwdfcback", cardType: "planeswalker" }).back).toBe(pairless.length > 0);
    // A front whose frame has no pairs keeps no switch at the save
    // (normalizeAnatomy reads the FRONT): nothing to offer for its back.
    const walkerFrontPairs = getFrameProfile("m15pwdfcfront").twoColorMasters ?? [];
    expect(twoColorSwitchFaces({ ...MONO_FRONT, template: "m15pwdfcfront", cardType: "planeswalker" }, PAIR_BACK).back).toBe(walkerFrontPairs.length > 0);
  });
});
