import { describe, expect, it } from "vitest";
import { DFC_COLORLESS_WALKER } from "@/lib/cards/dfc-gate";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import { colorChoiceOf } from "@/lib/creator/color-choice";
import {
  WALKER_BACK_COLOURLESS,
  WALKER_BACK_NOT_IN_BACK_COLOUR,
  WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR,
  WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR,
  walkerBackBehind,
  walkerBackColorKeyOf,
  walkerColourBlocker,
  walkerColourWords,
  walkerFacesSave,
  walkerFamilyRefusal,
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

// ---------------------------------------------------------------------------
// #907's follow-up: AFTER the pick the same pair rule (walkerFacesSave) holds
// a card whose front IS a walker body — the Color row's chips and the cost
// prompt's "Switch" (walkerColourBlocker, through colorChoiceOf's
// `refusalFor`) and the Transform icons' chips (walkerFamilyRefusal) keep it
// on a colour and a family its walker back is verified in.
// ---------------------------------------------------------------------------

describe("walkerBackBehind: the walker back a walker FRONT body puts behind it", () => {
  it("the family's on a transform front (the spark read as the arrows), the modal walker back on a modal one; null on any other front", () => {
    expect(walkerBackBehind("m15pwdfcfront", "arrows")).toBe("m15pwdfcback");
    expect(walkerBackBehind("m15pwdfcfront", null)).toBe("m15pwdfcback");
    for (const family of ["sunmoon", "moon", "compass", "fan"]) expect(walkerBackBehind("m15pwdfcfront", family), family).toBe("m15pwdfcbackleft");
    expect(walkerBackBehind("m15pwdfcfront", "spark")).toBe("m15pwdfcback");
    expect(walkerBackBehind("m15pwmdfcfront", "sunmoon")).toBe("m15pwmdfcback");
    for (const front of ["m15dfcfront", "m15mdfcfront", "m15dfclandfront", "m15pwdfcback", "m15pw", "m15", null]) {
      expect(walkerBackBehind(front, "arrows"), String(front)).toBeNull();
    }
  });
});

describe("walkerFacesSave: the pair rule itself", () => {
  const verifiedKeys = keys([["m15pwdfcfront", "g"], ["m15pwdfcfront", "c"], ["m15pwdfcback", "r"], ["m15pwdfcback", "c"]]);
  it("the front in the card's colour; the back in its own colour, else the card's; never colourless, whatever `c` is ticked", () => {
    const save = (colorKey: string, backColorKey: "r" | "c" | "g" | null) =>
      walkerFacesSave({ front: "m15pwdfcfront", back: "m15pwdfcback", colorKey, backColorKey, verifiedKeys });
    expect(save("g", null)).toEqual({ front: true, back: false });
    expect(save("g", "r")).toEqual({ front: true, back: true });
    expect(save("r", null)).toEqual({ front: false, back: true });
    expect(save("c", null)).toEqual({ front: false, back: false });
    expect(save("g", "c")).toEqual({ front: true, back: false });
    expect(walkerFacesSave({ front: "m15pwdfcfront", back: null, colorKey: "g", backColorKey: null, verifiedKeys })).toEqual({ front: true, back: false });
  });
});

describe("walkerColourBlocker: a FRONT colour on a card whose front is a walker body (the Color row, the cost prompt's Switch)", () => {
  const blocker = (over: Partial<Parameters<typeof walkerColourBlocker>[0]> & { verifiedKeys: ReadonlySet<string> }) =>
    walkerColourBlocker({ front: "m15pwdfcfront", family: "arrows", colorKey: "r", backColorKey: null, ...over });

  it("null where both faces save in the colour; else what blocks it — the front, the back (following the front), or both", () => {
    expect(blocker({ verifiedKeys: keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "r"]]) })).toBeNull();
    expect(blocker({ verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "r"]]) })).toBe("front");
    expect(blocker({ verifiedKeys: keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "g"]]) })).toBe("back");
    expect(blocker({ verifiedKeys: keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]) })).toBe("faces");
  });

  it("the back the FAMILY derives: the 2016–22 families the left back; a modal front its walker back", () => {
    const arrowsBack = keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "r"]]);
    expect(blocker({ family: "sunmoon", verifiedKeys: arrowsBack })).toBe("back");
    expect(blocker({ family: "sunmoon", verifiedKeys: keys([["m15pwdfcfront", "r"], ["m15pwdfcbackleft", "r"]]) })).toBeNull();
    expect(blocker({ front: "m15pwmdfcfront", verifiedKeys: arrowsBack })).toBe("faces");
    expect(blocker({ front: "m15pwmdfcfront", verifiedKeys: keys([["m15pwmdfcfront", "r"], ["m15pwmdfcback", "r"]]) })).toBeNull();
  });

  it("a back with a colour of its own is judged in IT: the front's colour alone moves nothing there — and where it blocks, its own words", () => {
    // The walker back ticked in blue alone, the front in red: a red front
    // over the blue back saves.
    const blueBack = keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "u"]]);
    expect(blocker({ backColorKey: "u", verifiedKeys: blueBack })).toBeNull();
    expect(blocker({ backColorKey: null, verifiedKeys: blueBack })).toBe("back");
    // Its own colour not verified: that is the blocker (no front colour helps).
    expect(blocker({ backColorKey: "g", verifiedKeys: blueBack })).toBe("back-colour");
    expect(blocker({ backColorKey: "g", verifiedKeys: keys([["m15pwdfcback", "u"]]) })).toBe("back-colour");
    // A colourless back blocks before anything is verified.
    expect(blocker({ backColorKey: "c", verifiedKeys: keys([["m15pwdfcfront", "r"], ["m15pwdfcback", "c"]]) })).toBe("back-colourless");
  });

  it("never colourless: `c` is blocked whatever is ticked there", () => {
    expect(blocker({ colorKey: "c", verifiedKeys: keys([["m15pwdfcfront", "c"], ["m15pwdfcback", "c"]]) })).toBe("colourless");
    expect(blocker({ front: "m15pwmdfcfront", colorKey: "c", verifiedKeys: keys([["m15pwmdfcfront", "c"], ["m15pwmdfcback", "c"]]) })).toBe("colourless");
  });

  it("null on any front that is no walker body — the rule is the walker faces' alone", () => {
    for (const front of ["m15dfcfront", "m15mdfcfront", "m15dfclandfront", "m15pw", "m15", null]) {
      expect(blocker({ front, colorKey: "c", verifiedKeys: new Set() }), String(front)).toBeNull();
      expect(blocker({ front, verifiedKeys: new Set() }), String(front)).toBeNull();
    }
  });

  it("its words: the chip's (no colour named) and the Switch's sentence (the colour named); #907's chip words unchanged", () => {
    expect(walkerColourWords("front")).toBe("The planeswalker front isn't verified in this colour yet");
    expect(walkerColourWords("back")).toBe("The planeswalker back isn't verified in this colour yet");
    expect(walkerColourWords("faces")).toBe("The planeswalker faces aren't verified in this colour yet");
    expect(walkerColourWords("colourless")).toBe("A planeswalker face is never colourless");
    expect(walkerColourWords("back-colour")).toBe(WALKER_BACK_NOT_IN_BACK_COLOUR);
    expect(walkerColourWords("back-colourless")).toBe(WALKER_BACK_COLOURLESS);
    expect(walkerColourWords("back", "red")).toBe("The planeswalker back isn't verified in red yet.");
    expect(walkerColourWords("faces", "blue")).toBe("The planeswalker faces aren't verified in blue yet.");
    expect(walkerColourWords("back-colour", "red")).toBe(`${WALKER_BACK_NOT_IN_BACK_COLOUR}.`);
    expect(walkerColourWords("back-colourless", "red")).toBe(WALKER_BACK_COLOURLESS);
  });
});

describe("walkerFamilyRefusal: a Transform icons chip on a card whose front is a walker body", () => {
  const refusal = (over: Partial<Parameters<typeof walkerFamilyRefusal>[0]> & { verifiedKeys: ReadonlySet<string> }) =>
    walkerFamilyRefusal({ front: "m15pwdfcfront", family: "sunmoon", colorKey: "g", backColorKey: null, ...over });

  it("off where the walker back that family derives isn't verified in the card's colour (the back following the front)", () => {
    const arrowsOnly = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]);
    const leftOnly = keys([["m15pwdfcfront", "g"], ["m15pwdfcbackleft", "g"]]);
    expect(refusal({ verifiedKeys: arrowsOnly })).toBe(WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR);
    expect(refusal({ verifiedKeys: leftOnly })).toBeNull();
    expect(refusal({ family: "arrows", verifiedKeys: leftOnly })).toBe(WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR);
    expect(refusal({ family: "arrows", verifiedKeys: arrowsOnly })).toBeNull();
    // (The spark reads as the arrows on a walker front.)
    expect(refusal({ family: "spark", verifiedKeys: arrowsOnly })).toBeNull();
    // The left back ticked in another colour only: off.
    expect(refusal({ verifiedKeys: keys([["m15pwdfcbackleft", "r"]]) })).toBe(WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR);
  });

  it("a back with its own colour: asked in it — the card's colour is not the back's", () => {
    const leftInBlue = keys([["m15pwdfcfront", "g"], ["m15pwdfcbackleft", "u"]]);
    expect(refusal({ backColorKey: "u", verifiedKeys: leftInBlue })).toBeNull();
    expect(refusal({ backColorKey: null, verifiedKeys: leftInBlue })).toBe(WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR);
    expect(refusal({ backColorKey: "r", verifiedKeys: leftInBlue })).toBe(WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR);
  });

  it("never colourless: a colourless back (or a colourless card's following one) is off, whatever is ticked in `c`", () => {
    const leftInC = keys([["m15pwdfcbackleft", "c"]]);
    expect(refusal({ backColorKey: "c", verifiedKeys: leftInC })).toBe(WALKER_BACK_COLOURLESS);
    expect(refusal({ colorKey: "c", verifiedKeys: leftInC })).toBe(DFC_COLORLESS_WALKER);
  });

  it("an edit's stored back body: a family deriving it again is on, ticked or not — any other body is judged", () => {
    const arrowsOnly = keys([["m15pwdfcfront", "g"], ["m15pwdfcback", "g"]]);
    expect(refusal({ storedBack: "m15pwdfcbackleft", backColorKey: "g", verifiedKeys: arrowsOnly })).toBeNull();
    expect(refusal({ family: "fan", storedBack: "m15pwdfcbackleft", backColorKey: "g", verifiedKeys: new Set() })).toBeNull();
    expect(refusal({ family: "arrows", storedBack: "m15pwdfcbackleft", backColorKey: "g", verifiedKeys: keys([["m15pwdfcbackleft", "g"]]) })).toBe(
      WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR,
    );
    expect(refusal({ storedBack: null, backColorKey: "g", verifiedKeys: arrowsOnly })).toBe(WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR);
  });

  it("the front never moves with the family, so it is never the reason; and any front but a walker body: null", () => {
    // The walker front verified nowhere: the family still asks its back alone.
    expect(refusal({ verifiedKeys: keys([["m15pwdfcbackleft", "g"]]) })).toBeNull();
    for (const front of ["m15dfcfront", "m15dfclandfront", "sagadfcfront", null]) {
      expect(refusal({ front, verifiedKeys: new Set() }), String(front)).toBeNull();
    }
  });
});

describe("colorChoiceOf's refusalFor (the Color row and the cost prompt's Switch share it)", () => {
  const verifiedKeys = keys([["m15pwdfcfront", "g"], ["m15pwdfcfront", "r"], ["m15pwdfcback", "g"]]);
  const refusalFor = (key: string) => {
    const b = walkerColourBlocker({ front: "m15pwdfcfront", family: "arrows", colorKey: key, backColorKey: null, verifiedKeys });
    return b ? walkerColourWords(b) : null;
  };
  it("a colour it refuses is off with its words — even where the frame alone is verified there", () => {
    const red = colorChoiceOf({ template: "m15pwdfcfront", selection: ["green"], colors: ["red"], refusalFor, verifiedKeys });
    expect(red.reachable).toBe(false);
    expect(red.refusedOn).toEqual({ frame: "m15pwdfcfront", key: "r", reason: walkerColourWords("back") });
    // …and its words win over the frame's own refusal (they name both faces).
    const blue = colorChoiceOf({ template: "m15pwdfcfront", selection: ["green"], colors: ["blue"], refusalFor, verifiedKeys });
    expect(blue.refusedOn).toEqual({ frame: "m15pwdfcfront", key: "u", reason: walkerColourWords("faces") });
  });
  it("never asked for the card's own colour; open where it says nothing", () => {
    const asked: string[] = [];
    const spy = (key: string) => {
      asked.push(key);
      return refusalFor(key);
    };
    expect(colorChoiceOf({ template: "m15pwdfcfront", selection: ["green"], colors: ["green"], refusalFor: spy, verifiedKeys }).reachable).toBe(true);
    expect(asked).toEqual([]);
    expect(colorChoiceOf({ template: "m15pwdfcfront", selection: ["red"], colors: ["green"], refusalFor: spy, verifiedKeys }).refusedOn).toBeNull();
    expect(asked).toEqual(["g"]);
  });
});
