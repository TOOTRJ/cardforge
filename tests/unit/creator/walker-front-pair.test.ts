import { describe, expect, it } from "vitest";
import { DFC_COLORLESS_WALKER } from "@/lib/cards/dfc-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import {
  WALKER_BACK_COLOURLESS,
  WALKER_BACK_NOT_IN_BACK_COLOUR,
  walkerBackColorKeyOf,
  walkerFrontPick,
  walkerSwitchChipWords,
  walkerSwitchToast,
} from "@/lib/creator/walker-front-pair";

// ---------------------------------------------------------------------------
// The Front face's Planeswalker pick (TODO 5.13d; #904's note on Q3, #907's
// check): ONE answer for the chip and the pick — both faces must save, the
// walker front in the card's colour and the walker back behind it in the
// colour IT wears; a switch of the card's colour lands only where the PAIR
// is verified — and never colourless (#907 round 3: a walker face is never
// colourless, whatever `c` is ticked or previewed).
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
    expect(pick({ verifiedKeys })).toEqual({ status: "colour-switched", front: "m15pwdfcfront", colorKey: "r", fromColorKey: "g", blocker: "faces" });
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
    expect(pick({ colorKey: "r", verifiedKeys })).toEqual({ status: "colour-switched", front: "m15pwdfcfront", colorKey: "g", fromColorKey: "r", blocker: "faces" });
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
    expect(pick({ backColorKey: "c", verifiedKeys: greenPair })).toEqual({ status: "back-colour", message: WALKER_BACK_COLOURLESS });
    // The back's own colour verified, the front not in the card's: a switch
    // onto a colour the front is verified in — the FRONT named.
    const frontInRed = keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "u"]]);
    expect(pick({ backColorKey: "u", verifiedKeys: frontInRed })).toEqual({ status: "colour-switched", front: "m15pwdfcfront", colorKey: "r", fromColorKey: "g", blocker: "front" });
    // The front in green, the walker back in red, the back's own colour blue:
    // a red back would save — the back's colour is the blocker, never "waits"
    // (#907 round 3).
    expect(pick({ backColorKey: "u", verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "r"]]) })).toEqual({ status: "back-colour", message: WALKER_BACK_NOT_IN_BACK_COLOUR });
    // …the walker back verified nowhere a walker may wear: it waits.
    expect(pick({ backColorKey: "u", verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "c"]]) })?.status).toBe("unavailable");
    expect(pick({ backColorKey: "u", verifiedKeys: keys([["m15pwdfcfront", "g"]]) })?.status).toBe("unavailable");
  });

  it("never colourless (#907 round 3): `c` holds no pair, a colourless card switches off it, a colourless back blocks — even with the walker bodies ticked in `c`", () => {
    const inC = (front: string, back: string) => [[front, "c"], [back, "c"]] as [string, string][];
    // (a) a colourless modal card with the pair ticked in `c` alone: no pick.
    expect(pick({ kind: "mdfc", colorKey: "c", colorIdentity: ["colorless"], verifiedKeys: keys(inC("m15pwmdfcfront", "m15pwmdfcback")) })).toEqual({ status: "unavailable" });
    // …and with the pair in green too: the switch to green, the colourless named.
    expect(
      pick({ kind: "mdfc", colorKey: "c", colorIdentity: ["colorless"], verifiedKeys: keys([...inC("m15pwmdfcfront", "m15pwmdfcback"), ["m15pwmdfcfront", "g"], ["m15pwmdfcback", "g"]]) }),
    ).toEqual({ status: "colour-switched", front: "m15pwmdfcfront", colorKey: "g", fromColorKey: "c", blocker: "colourless" });
    // (b) a green modal card with the pair in `c` and gold only: gold, never colourless.
    expect(
      pick({ kind: "mdfc", verifiedKeys: keys([...inC("m15pwmdfcfront", "m15pwmdfcback"), ["m15pwmdfcfront", "m"], ["m15pwmdfcback", "m"]]) }),
    ).toEqual({ status: "colour-switched", front: "m15pwmdfcfront", colorKey: "m", fromColorKey: "g", blocker: "faces" });
    // …the same on a transform card.
    expect(pick({ verifiedKeys: keys([...inC("m15pwdfcfront", "m15pwdfcback"), ["m15pwdfcfront", "m"], ["m15pwdfcback", "m"]]) })?.status).toBe("colour-switched");
    expect(pick({ verifiedKeys: keys(inC("m15pwdfcfront", "m15pwdfcback")) })).toEqual({ status: "unavailable" });
    // (c) the back's own colour colourless, `m15pwmdfcback/c` ticked: blocked,
    // before any verification — and in the back's words.
    expect(pick({ kind: "mdfc", backColorKey: "c", verifiedKeys: keys([["m15pwmdfcfront", "g"], ["m15pwmdfcback", "g"], ["m15pwmdfcback", "c"]]) })).toEqual({
      status: "back-colour",
      message: WALKER_BACK_COLOURLESS,
    });
    expect(pick({ kind: "mdfc", backColorKey: "c", verifiedKeys: new Set() })).toEqual({ status: "back-colour", message: WALKER_BACK_COLOURLESS });
    // The back's words are DFC_COLORLESS_WALKER's, said of the back face.
    expect(WALKER_BACK_COLOURLESS).toBe(`${DFC_COLORLESS_WALKER.slice(0, -1)} for the back face.`);
    expect(WALKER_BACK_COLOURLESS).toMatch(/never colourless — pick a colour for the back face\.$/);
  });

  it("names what blocks it in the card's colour: the front alone, the back alone, both, or colourless — on the chip and in the toast", () => {
    const front = keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "g"], ["m15pwdfcback", "r"]]);
    const back = keys([["m15pwdfcfront", "g"], ["m15pwdfcfront", "r"], ["m15pwdfcback", "r"]]);
    const both = keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "r"]]);
    expect(pick({ verifiedKeys: front })).toMatchObject({ status: "colour-switched", blocker: "front" });
    expect(pick({ verifiedKeys: back })).toMatchObject({ status: "colour-switched", blocker: "back" });
    expect(pick({ verifiedKeys: both })).toMatchObject({ status: "colour-switched", blocker: "faces" });
    expect(walkerSwitchChipWords("front")).toBe("The planeswalker front isn't verified in this colour yet — picking it switches the colour");
    expect(walkerSwitchChipWords("back")).toBe("The planeswalker back isn't verified in this colour yet — picking it switches the colour");
    expect(walkerSwitchChipWords("faces")).toBe("The planeswalker faces aren't verified in this colour yet — picking it switches the colour");
    expect(walkerSwitchChipWords("colourless")).toBe("A planeswalker face is never colourless — picking it switches the colour");
    expect(walkerSwitchToast("front", "green", "red")).toBe("The planeswalker front isn't verified in green yet — switched the colour to red.");
    expect(walkerSwitchToast("colourless", "colourless", "white")).toBe("A planeswalker face is never colourless — switched the colour to white.");
  });

  it("a gold card's switch prefers its own colours where one holds the pair, then key order (#907 round 3)", () => {
    // Blue-black, the pair in white and black: black (its own), not white.
    const verifiedKeys = keys([["m15pwdfcfront", "w"], ["m15pwdfcback", "w"], ["m15pwdfcfront", "b"], ["m15pwdfcback", "b"]]);
    expect(pick({ colorKey: "m", colorIdentity: ["blue", "black"], verifiedKeys })).toMatchObject({ status: "colour-switched", colorKey: "b" });
    // None of its own colours holds it: key order.
    expect(pick({ colorKey: "m", colorIdentity: ["red", "green"], verifiedKeys })).toMatchObject({ status: "colour-switched", colorKey: "w" });
    // No identity given: key order.
    expect(pick({ colorKey: "m", verifiedKeys })).toMatchObject({ status: "colour-switched", colorKey: "w" });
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
