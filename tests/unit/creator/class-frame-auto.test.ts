import { describe, expect, it } from "vitest";
import { classLookAvailable, classLookBase, classLookFor, defaultClassFrameIn, newClassFrame, texturedClassLookFits } from "@/lib/creator/class-frame-auto";
import { isTexturedClassLook, plainClassLookOf, texturedClassLookOf } from "@/lib/cards/class-frame";
import { subtypeFrameFor, subtypeFrameFits, isPickOnlyDress } from "@/lib/creator/card-kinds";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 3 — the textured Class / Case switch (owner answers of
// 2026-12-06): a NEW Class / Case starts on its textured look where that is
// verified in its colour; never a gold, two-colour or colourless card (none
// was printed textured); the plain frame is the way back.
// ---------------------------------------------------------------------------

const keys = (...list: string[]) => new Set(list);

describe("the textured Class / Case looks", () => {
  it("pair each plain frame with its textured look, both ways", () => {
    expect(texturedClassLookOf("class")).toBe("classnyx");
    expect(texturedClassLookOf("case")).toBe("casenyx");
    expect(plainClassLookOf("classnyx")).toBe("class");
    expect(plainClassLookOf("casenyx")).toBe("case");
    expect(texturedClassLookOf("m15")).toBeNull();
    expect(plainClassLookOf("m15nyx")).toBeNull();
    expect(isTexturedClassLook("classnyx")).toBe(true);
    expect(isTexturedClassLook("class")).toBe(false);
    expect(classLookBase("class")).toBe("class");
    expect(classLookBase("casenyx")).toBe("case");
    expect(classLookBase("saganyx")).toBeNull();
  });

  it("are subtype dresses a card PICKS — the Class / Case subtype gates them, the follow never names them", () => {
    expect(subtypeFrameFits("classnyx", ["Class"])).toBe(true);
    expect(subtypeFrameFits("classnyx", ["Case"])).toBe(false);
    expect(subtypeFrameFits("casenyx", ["Case"])).toBe(true);
    expect(isPickOnlyDress("classnyx")).toBe(true);
    expect(isPickOnlyDress("casenyx")).toBe(true);
    // From M15 the follow lands on the plain frame (the switch takes it on).
    expect(subtypeFrameFor("m15", ["Class"])).toBe("class");
    // A card ON a textured look keeps it while its subtypes still say it…
    expect(subtypeFrameFor("classnyx", ["Class"])).toBe("classnyx");
    // …and goes back to the base when they don't.
    expect(subtypeFrameFor("classnyx", [])).toBe("m15");
    expect(subtypeFrameFor("casenyx", ["Class"])).toBe("class");
  });
});

describe("newClassFrame / defaultClassFrameIn", () => {
  it("takes a one-colour card to the textured look where it is verified in the colour, else the plain frame", () => {
    const verified = keys("class/w", "classnyx/w", "class/u", "case/u", "casenyx/u");
    expect(newClassFrame("class", "w", verified)).toBe("classnyx");
    expect(newClassFrame("class", "u", verified)).toBe("class");
    expect(newClassFrame("case", "u", verified)).toBe("casenyx");
    expect(newClassFrame("case", "w", verified)).toBe("case");
  });

  it("never moves a gold, two-colour or colourless card to a textured look (none printed)", () => {
    const verified = keys("class/m", "classnyx/m", "case/c", "casenyx/c", "class/c", "classnyx/c");
    expect(texturedClassLookFits("m")).toBe(false);
    expect(texturedClassLookFits("c")).toBe(false);
    for (const k of ["w", "u", "b", "r", "g"]) expect(texturedClassLookFits(k)).toBe(true);
    expect(newClassFrame("class", "m", verified)).toBe("class");
    expect(newClassFrame("case", "c", verified)).toBe("case");
    expect(newClassFrame("class", "c", verified)).toBe("class");
  });

  it("moves a card the switch holds on or off the textured look with its colour", () => {
    const verified = keys("class/w", "classnyx/w", "class/m", "class/u");
    expect(defaultClassFrameIn("class", "w", verified)).toBe("classnyx");
    expect(defaultClassFrameIn("classnyx", "m", verified)).toBe("class");
    expect(defaultClassFrameIn("classnyx", "u", verified)).toBe("class");
    expect(defaultClassFrameIn("m15", "w", verified)).toBeNull();
  });

  it("lets the follow through to a plain frame whose textured look alone is verified in the colour", () => {
    expect(classLookAvailable("class", "w", keys("classnyx/w"))).toBe(true);
    expect(classLookAvailable("class", "m", keys("classnyx/m"))).toBe(false);
    expect(classLookAvailable("class", "w", keys())).toBe(false);
    expect(classLookAvailable("m15vehicle", "w", keys("m15vehicle/w"))).toBe(true);
    expect(classLookAvailable("m15vehicle", "w", keys())).toBe(false);
  });
});

describe("classLookFor — a Class retyped as a Case (and back), or a card arriving on the Class / Case", () => {
  const all = keys("class/u", "case/u", "classnyx/u", "casenyx/u", "case/w", "class/w");
  it("takes the textured look where asked for and verified in the colour", () => {
    expect(classLookFor("case", "u", all, true)).toBe("casenyx");
    expect(classLookFor("case", "w", all, true)).toBe("case"); // casenyx/w unverified
  });
  it("keeps a plain look plain where the maker picked it", () => {
    expect(classLookFor("case", "u", all, false)).toBe("case");
  });
  it("never answers a look the save refuses: the textured one where it alone is verified, else null", () => {
    expect(classLookFor("case", "u", keys("casenyx/u"), false)).toBe("casenyx");
    expect(classLookFor("case", "u", keys("casenyx/u"), true)).toBe("casenyx");
    expect(classLookFor("case", "m", keys("casenyx/m"), true)).toBeNull(); // never gold
    expect(classLookFor("case", "r", keys(), true)).toBeNull();
  });
});
