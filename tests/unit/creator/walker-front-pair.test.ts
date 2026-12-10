import { describe, expect, it } from "vitest";
import { DFC_COLORLESS_WALKER } from "@/lib/cards/dfc-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import { WALKER_BACK_NOT_IN_BACK_COLOUR, walkerBackColorKeyOf, walkerFrontPick } from "@/lib/creator/walker-front-pair";

// ---------------------------------------------------------------------------
// The Front face's Planeswalker pick (TODO 5.13d; #904's note on Q3, #907's
// check): ONE answer for the chip and the pick — both faces must save, the
// walker front in the card's colour and the walker back behind it in the
// colour IT wears; a switch of the card's colour lands only where the PAIR
// is verified.
// ---------------------------------------------------------------------------

const keys = (pairs: [string, string][]) => new Set(pairs.map(([t, k]) => frameComboKey(t, k)));
const pick = (over: Partial<Parameters<typeof walkerFrontPick>[0]> & { verifiedKeys: ReadonlySet<string> }) =>
  walkerFrontPick({ kind: "transform", look: "bordered", family: null, colorKey: "g", backColorKey: null, ...over });

describe("walkerFrontPick", () => {
  it("exact where both faces are verified in the card's colour (transform ▼ back, modal walker back)", () => {
    expect(pick({ verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]) })).toEqual({ status: "exact", front: "m15pwdfcfront", colorKey: "g" });
    expect(pick({ kind: "mdfc", verifiedKeys: keys([["m15pwmdfcfront", "g"], ["m15pwmdfcback", "g"]]) })).toEqual({ status: "exact", front: "m15pwmdfcfront", colorKey: "g" });
  });

  it("a switch of the card's colour lands only on a colour where the PAIR is verified — never the first colour the front alone is", () => {
    // The front in white, blue and red; the back in red alone: red, not white.
    const verifiedKeys = keys([["m15pwdfcfront", "w"], ["m15pwdfcfront", "u"], ["m15pwdfcfront", "r"], ["m15pwdfcback", "r"]]);
    expect(pick({ verifiedKeys })).toEqual({ status: "colour-switched", front: "m15pwdfcfront", colorKey: "r", fromColorKey: "g" });
    // The front and the back in two different colours: no pair, no switch.
    expect(pick({ verifiedKeys: keys([["m15pwdfcfront", "w"], ["m15pwdfcback", "r"]]) })).toEqual({ status: "unavailable" });
    // Nothing verified.
    expect(pick({ verifiedKeys: new Set() })).toEqual({ status: "unavailable" });
  });

  it("the resolver it replaces for this pick stands the SPELL front in for the walker front (no gallery frame) — the reason the pick never goes through it", () => {
    const verifiedKeys = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"], ["m15dfcfront", "r"], ["m15dfcback", "r"]]);
    expect(resolvePublishedFrame({ kind: "transform", candidates: ["m15pwdfcfront"], colorKey: "r", verifiedKeys, prefer: "frame" })).toMatchObject({
      status: "frame-switched",
      template: "m15dfcfront",
    });
    expect(pick({ colorKey: "r", verifiedKeys })).toEqual({ status: "colour-switched", front: "m15pwdfcfront", colorKey: "g", fromColorKey: "r" });
  });

  it("the back's body is the family's on a transform card (the spark reads as the arrows on a walker front)", () => {
    const left = keys([["m15pwdfcfront", "g"], ["m15pwdfcbackleft", "g"]]);
    const arrows = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]);
    expect(pick({ family: "sunmoon", verifiedKeys: left })?.status).toBe("exact");
    expect(pick({ family: "sunmoon", verifiedKeys: arrows })?.status).toBe("unavailable");
    expect(pick({ family: "spark", verifiedKeys: arrows })?.status).toBe("exact");
    expect(pick({ family: "spark", verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcbackspark", "g"]]) })?.status).toBe("unavailable");
    // A modal card has no family.
    expect(pick({ kind: "mdfc", family: "sunmoon", verifiedKeys: keys([["m15pwmdfcfront", "g"], ["m15pwmdfcback", "g"]]) })?.status).toBe("exact");
  });

  it("a back with its own colour is asked in it; where that colour blocks, the answer says so — no card colour would help", () => {
    const greenPair = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]);
    expect(pick({ backColorKey: "g", verifiedKeys: greenPair })?.status).toBe("exact");
    expect(pick({ backColorKey: "u", verifiedKeys: greenPair })).toEqual({ status: "back-colour", message: WALKER_BACK_NOT_IN_BACK_COLOUR });
    expect(pick({ backColorKey: "c", verifiedKeys: greenPair })).toEqual({ status: "back-colour", message: DFC_COLORLESS_WALKER });
    // The back's own colour verified, the front not in the card's: a switch
    // onto a colour the front is verified in.
    const frontInRed = keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "u"]]);
    expect(pick({ backColorKey: "u", verifiedKeys: frontInRed })).toEqual({ status: "colour-switched", front: "m15pwdfcfront", colorKey: "r", fromColorKey: "g" });
    // No colour holds the pair: it waits.
    expect(pick({ backColorKey: "u", verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "r"]]) })?.status).toBe("unavailable");
  });

  it("no walker front on the borderless look: null (the chip says so itself)", () => {
    expect(pick({ look: "borderless", verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]) })).toBeNull();
    expect(walkerFrontPick({ kind: "creature", look: "bordered", family: null, colorKey: "g", backColorKey: null, verifiedKeys: new Set() })).toBeNull();
  });
});

describe("walkerBackColorKeyOf: the colour the back wears once the front is a planeswalker", () => {
  it("its own; none follows the front; a TRANSFORM land back's colourless is handed back to the front, a MODAL land back keeps its own", () => {
    expect(walkerBackColorKeyOf("transform", "creature", ["blue"])).toBe("u");
    expect(walkerBackColorKeyOf("transform", "creature", [])).toBeNull();
    expect(walkerBackColorKeyOf("transform", "creature", null)).toBeNull();
    expect(walkerBackColorKeyOf("transform", "land", ["colorless"])).toBeNull();
    expect(walkerBackColorKeyOf("mdfc", "land", ["blue"])).toBe("u");
    expect(walkerBackColorKeyOf("mdfc", "artifact", ["colorless"])).toBe("c");
  });
});
