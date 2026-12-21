import { describe, expect, it } from "vitest";
import {
  TALL_WALKER_MIN_ROWS,
  followWalkerRows,
  framesForKind,
  hasRowDress,
  isRowDress,
  rowDressBaseFor,
  templateRefusesKind,
  walkerRowCount,
  walkerRowsFrameFits,
  walkerRowsFrameFitsWhere,
  walkerRowsFrameFor,
} from "@/lib/creator/card-kinds";
import { resolveDeckCardFrame, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { editFrameFollow } from "@/lib/creator/edit-frame-follow";
import { walkerPairOf, walkerTallDropsPair } from "@/lib/creator/walker-tall";
import { resolvePublishedFrame } from "@/lib/creator/frame-resolve";
import { frameFitsImport, type ImportChooserPatch } from "@/lib/creator/import-frame-choice";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CARD_KIND_VALUES } from "@/lib/creator/card-kinds";
import type { FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.33: the borderless planeswalker's tall box follows the PRINTED
// ability rows — a loyalty ability is a row, a run of statics shares one —
// automatically, in every path (the creator, the pickers, the AI's frame
// pick, the import chooser; the registry's own rule is in
// tests/unit/scryfall/frame-signatures.test.ts). Checked against 16 prints.
// ---------------------------------------------------------------------------

const EVERY_COLOUR = ["w", "u", "b", "r", "g", "c", "m"];
const allOf = (...templates: string[]) =>
  new Set(templates.flatMap((t) => EVERY_COLOUR.map((k) => frameComboKey(t as FrameTemplate, k))));

const BASRI = "+1: Put a +1/+1 counter on up to one target creature.\n−2: Whenever one or more nontoken creatures attack this turn, create that many 1/1 white Soldier creature tokens.\n−6: You get an emblem.";
const TEFERI = "You may activate loyalty abilities of Teferi on any player's turn any time you could cast an instant.\n+1: Draw a card, then discard a card.\n−3: Target creature you don't control phases out.\n−10: Take two extra turns after this one.";
const EMPEROR = "Flash\nAs long as The Wandering Emperor entered this turn, you may activate her loyalty abilities any time you could cast an instant.\n+1: Put a +1/+1 counter on up to one target creature.\n−1: Create a 2/2 white Samurai creature token with vigilance.\n−2: Exile target tapped creature. You gain 2 life.";
const JACE_MIRROR = "Kicker {1}{U}\nWhen Jace, Mirror Mage enters, if Jace was kicked, create a token that's a copy of Jace.\n+1: Scry 2.\n0: Draw a card and reveal it.";
const ELSPETH_ESCAPE = "−1: Up to two target creatures you control each get +2/+1 until end of turn.\n−2: Create two 1/1 white Human Soldier creature tokens.\n−3: You gain 5 life.\nEscape—{4}{W}{W}, Exile four other cards from your graveyard.";

describe("the printed rows (walkerRowCount)", () => {
  it("counts a loyalty ability as a row and a run of statics as one, as the prints set them", () => {
    expect(walkerRowCount({ rulesText: BASRI })).toBe(3); // M21 #280, regular
    expect(walkerRowCount({ rulesText: TEFERI })).toBe(4); // M21 #281, tall
    expect(walkerRowCount({ rulesText: EMPEROR })).toBe(4); // NEO #303: Flash + a static share a row
    expect(walkerRowCount({ rulesText: JACE_MIRROR })).toBe(3); // ZNR #281: regular
    expect(walkerRowCount({ rulesText: ELSPETH_ESCAPE })).toBe(4); // THB #255: a static after the abilities
    expect(walkerRowCount({ rulesText: "" })).toBe(0);
    expect(walkerRowCount({ rulesText: null })).toBe(0);
  });

  it("reads the renderers' rows: the structured ones first, then the creator's row editor", () => {
    const faceContent = {
      v: 1 as const,
      loyalty: { abilities: [{ cost: "+1", text: "A" }, { cost: "-2", text: "B" }, { cost: "-3", text: "C" }, { cost: "-8", text: "D" }] },
    };
    expect(walkerRowCount({ faceContent, rulesText: BASRI })).toBe(4);
    expect(walkerRowCount({ editorRows: [{ cost: "", text: "Static" }, { cost: "", text: "Static 2" }, { cost: "+1", text: "A" }], rulesText: TEFERI })).toBe(2);
    // Empty editor rows don't count: the rules text decides.
    expect(walkerRowCount({ editorRows: [{ cost: "+1", text: "  " }], rulesText: TEFERI })).toBe(4);
  });
});

describe("the rows pick the box", () => {
  it("regular for three rows or fewer, tall for four or more — within each walker pair only (the borderless walkers; the bordered ones since TODO 4.7's tall walker)", () => {
    expect(TALL_WALKER_MIN_ROWS).toBe(4);
    for (const start of ["m15borderlesspw", "m15borderlesspwtall"] as FrameTemplate[]) {
      expect(walkerRowsFrameFor("planeswalker", start, 3)).toBe("m15borderlesspw");
      expect(walkerRowsFrameFor("planeswalker", start, 4)).toBe("m15borderlesspwtall");
      expect(walkerRowsFrameFor("planeswalker", start, 6)).toBe("m15borderlesspwtall");
    }
    for (const start of ["m15pw", "m15pwtall"] as FrameTemplate[]) {
      expect(walkerRowsFrameFor("planeswalker", start, 3)).toBe("m15pw");
      expect(walkerRowsFrameFor("planeswalker", start, 4)).toBe("m15pwtall");
    }
    for (const other of ["mh2sketchpw", "m15", "fullart", "m15borderless"] as FrameTemplate[]) {
      expect(walkerRowsFrameFor("planeswalker", other, 5)).toBe(other);
    }
    expect(walkerRowsFrameFor("creature", "m15borderlesspw", 5)).toBe("m15borderlesspw");
    expect(walkerRowsFrameFits("planeswalker", "m15borderlesspwtall", 3)).toBe(false);
    expect(walkerRowsFrameFits("planeswalker", "m15borderlesspw", 3)).toBe(true);
    expect(walkerRowsFrameFits("planeswalker", "m15pw", 9)).toBe(false);
    expect(walkerRowsFrameFits("planeswalker", "m15pwtall", 9)).toBe(true);
    expect(walkerRowsFrameFits("planeswalker", "mh2sketchpw", 9)).toBe(true);
  });

  it("the tall box is a row dress: no chip of its own, the Borderless Planeswalker chip stands for it", () => {
    expect(isRowDress("planeswalker", "m15borderlesspwtall")).toBe(true);
    expect(isRowDress("planeswalker", "m15borderlesspw")).toBe(false);
    expect(hasRowDress("planeswalker", "m15borderlesspw")).toBe(true);
    expect(rowDressBaseFor("planeswalker", "m15borderlesspwtall")).toBe("m15borderlesspw");
    // …and the bordered walker's (TODO 4.7's tall walker): the Planeswalker
    // standard chip stands for both.
    expect(isRowDress("planeswalker", "m15pwtall")).toBe(true);
    expect(isRowDress("planeswalker", "m15pw")).toBe(false);
    expect(hasRowDress("planeswalker", "m15pw")).toBe(true);
    expect(rowDressBaseFor("planeswalker", "m15pwtall")).toBe("m15pw");
    expect(rowDressBaseFor("planeswalker", "m15pw")).toBe("m15pw");
    expect(hasRowDress("planeswalker", "mh2sketchpw")).toBe(false);
  });

  it("the creator follows the rows both ways, and leaves every other frame alone", () => {
    expect(followWalkerRows({ kind: "planeswalker", template: "m15borderlesspw", rows: 4 })).toBe("m15borderlesspwtall");
    expect(followWalkerRows({ kind: "planeswalker", template: "m15borderlesspwtall", rows: 3 })).toBe("m15borderlesspw");
    expect(followWalkerRows({ kind: "planeswalker", template: "m15borderlesspwtall", rows: 5 })).toBeNull();
    expect(followWalkerRows({ kind: "planeswalker", template: "m15pw", rows: 5 })).toBe("m15pwtall");
    expect(followWalkerRows({ kind: "planeswalker", template: "m15pwtall", rows: 2 })).toBe("m15pw");
    expect(followWalkerRows({ kind: "planeswalker", template: "m15pw", rows: 3 })).toBeNull();
    expect(followWalkerRows({ kind: "planeswalker", template: "mh2sketchpw", rows: 2 })).toBeNull();
  });

  it("dresses planeswalkers only: the server refuses the borderless walkers on every other kind", () => {
    for (const kind of CARD_KIND_VALUES) {
      for (const template of ["m15pwtall", "m15borderlesspw", "m15borderlesspwtall"] as FrameTemplate[]) {
        expect(templateRefusesKind(template, kind), `${template} ${kind}`).toBe(kind !== "planeswalker");
      }
    }
    const offered = framesForKind("planeswalker", allOf("m15pw", "m15borderlesspw", "m15borderlesspwtall"));
    // (…and the extended-art walker, TODO 4.5b b2: a Variations pick with no
    // tall twin — tests/unit/creator/extended-walker-frame.test.ts.)
    expect(offered.filter((c) => c.group === "skin").map((c) => c.template)).toEqual(["m15pwtall", "m15borderlesspw", "m15borderlesspwtall", "extendedartpw"]);
    expect(framesForKind("creature", allOf("m15borderlesspw")).some((c) => c.template.startsWith("m15borderlesspw"))).toBe(false);
  });

  it("an unpublished tall box never stands in for another frame", () => {
    // m15pw isn't published in white here: the fallback is never the tall
    // box, whatever its colours.
    const keys = allOf("m15borderlesspwtall");
    const res = resolvePublishedFrame({
      kind: "planeswalker",
      candidates: ["m15pw"],
      colorKey: "w",
      verifiedKeys: keys,
      prefer: "frame",
    });
    expect(res.status === "frame-switched" ? res.template : null).not.toBe("m15borderlesspwtall");
  });
});

describe("the AI's frame pick takes the same rule", () => {
  const verified = allOf("m15pw", "m15borderlesspw", "m15borderlesspwtall");
  it("a request for either borderless walker lands on the one the rows pick", () => {
    for (const requested of ["m15borderlesspw", "m15borderlesspwtall"] as FrameTemplate[]) {
      expect(
        resolveGeneratedFrame({ cardType: "planeswalker", requested, colorIdentity: ["white"], verifiedKeys: verified, face: { cardType: "planeswalker", rulesText: TEFERI } }),
      ).toBe("m15borderlesspwtall");
      expect(
        resolveGeneratedFrame({ cardType: "planeswalker", requested, colorIdentity: ["white"], verifiedKeys: verified, face: { cardType: "planeswalker", rulesText: BASRI } }),
      ).toBe("m15borderlesspw");
    }
  });

  it("random never draws the box the rows don't pick", () => {
    for (let i = 0; i < 12; i += 1) {
      const pick = resolveGeneratedFrame({
        cardType: "planeswalker",
        requested: "random",
        colorIdentity: ["white"],
        verifiedKeys: verified,
        face: { cardType: "planeswalker", rulesText: BASRI },
        random: () => i / 12,
      });
      expect(pick).not.toBe("m15borderlesspwtall");
    }
  });
});

// ---------------------------------------------------------------------------
// TODO 4.7's tall walker: the BORDERED walker's tall box (m15pwtall) is
// m15pw's twin. m15pw is every walker's standard and the import's landing,
// so until m15pwtall is verified in a colour the regular box still dresses
// four rows there (walkerRowsFrameFitsWhere) — in the AI's pick and in the
// import chooser — and the tall box never stands in for anything.
// ---------------------------------------------------------------------------

describe("the bordered tall walker: m15pw stands in until m15pwtall is verified (TODO 4.7's tall walker)", () => {
  it("walkerRowsFrameFitsWhere: the regular box fits four rows only while its tall twin isn't available", () => {
    const none = () => false;
    const all = () => true;
    expect(walkerRowsFrameFitsWhere("planeswalker", "m15pw", 4, none)).toBe(true);
    expect(walkerRowsFrameFitsWhere("planeswalker", "m15pw", 4, all)).toBe(false);
    expect(walkerRowsFrameFitsWhere("planeswalker", "m15pw", 3, all)).toBe(true);
    // The tall box never stands in for the regular one.
    expect(walkerRowsFrameFitsWhere("planeswalker", "m15pwtall", 3, none)).toBe(false);
    expect(walkerRowsFrameFitsWhere("planeswalker", "m15pwtall", 4, none)).toBe(true);
    // …the borderless pair the same way.
    expect(walkerRowsFrameFitsWhere("planeswalker", "m15borderlesspw", 4, none)).toBe(true);
    expect(walkerRowsFrameFitsWhere("planeswalker", "m15borderlesspw", 4, all)).toBe(false);
    // Any other frame as walkerRowsFrameFits says.
    expect(walkerRowsFrameFitsWhere("planeswalker", "mh2sketchpw", 2, none)).toBe(true);
  });

  it("the AI keeps a four-row walker on m15pw where the tall box isn't published, and takes the tall box where it is", () => {
    const before = allOf("m15pw");
    for (const requested of ["m15pw", "m15pwtall"] as FrameTemplate[]) {
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested, colorIdentity: ["white"], verifiedKeys: before, face: { cardType: "planeswalker", rulesText: TEFERI } }), requested).toBe("m15pw");
    }
    for (let i = 0; i < 12; i += 1) {
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "random", colorIdentity: ["white"], verifiedKeys: before, face: { cardType: "planeswalker", rulesText: TEFERI }, random: () => i / 12 })).toBe("m15pw");
    }
    const after = allOf("m15pw", "m15pwtall");
    for (const requested of ["m15pw", "m15pwtall"] as FrameTemplate[]) {
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested, colorIdentity: ["white"], verifiedKeys: after, face: { cardType: "planeswalker", rulesText: TEFERI } }), requested).toBe("m15pwtall");
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested, colorIdentity: ["white"], verifiedKeys: after, face: { cardType: "planeswalker", rulesText: BASRI } }), requested).toBe("m15pw");
    }
    for (let i = 0; i < 12; i += 1) {
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "random", colorIdentity: ["white"], verifiedKeys: after, face: { cardType: "planeswalker", rulesText: BASRI }, random: () => i / 12 })).not.toBe("m15pwtall");
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "random", colorIdentity: ["white"], verifiedKeys: after, face: { cardType: "planeswalker", rulesText: TEFERI }, random: () => i / 12 })).not.toBe("m15pw");
    }
  });

  it("the import chooser offers m15pw for a four-row walker until m15pwtall is verified in its colour", () => {
    const patch = { kind: "planeswalker", card_type: "planeswalker", supertype: "Legendary", subtypes_text: "Teferi", title: "Teferi, Master of Time", rules_text: TEFERI, color_identity: ["blue"] } as unknown as ImportChooserPatch;
    const before = allOf("m15pw");
    expect(frameFitsImport("m15pw", { kind: "planeswalker", verifiedKeys: before, patch })).toBe(true);
    expect(frameFitsImport("m15pwtall", { kind: "planeswalker", verifiedKeys: before, patch })).toBe(false);
    const after = allOf("m15pw", "m15pwtall");
    expect(frameFitsImport("m15pw", { kind: "planeswalker", verifiedKeys: after, patch })).toBe(false);
    expect(frameFitsImport("m15pwtall", { kind: "planeswalker", verifiedKeys: after, patch })).toBe(true);
    const three = { ...patch, rules_text: BASRI } as ImportChooserPatch;
    expect(frameFitsImport("m15pw", { kind: "planeswalker", verifiedKeys: after, patch: three })).toBe(true);
    expect(frameFitsImport("m15pwtall", { kind: "planeswalker", verifiedKeys: after, patch: three })).toBe(false);
  });

  it("an unpublished tall box never stands in for another frame", () => {
    const res = resolvePublishedFrame({ kind: "planeswalker", candidates: ["m15pw"], colorKey: "w", verifiedKeys: allOf("m15pwtall"), prefer: "frame" });
    expect(res.status === "frame-switched" ? res.template : null).not.toBe("m15pwtall");
  });
});

// The #896 re-check: a TWO-COLOUR walker keeps m15pw's pair dress — the tall
// box draws no pairs yet — on the paths that don't land through the
// creator's colour chips: the AI's frame pick (R1), an edit's follow (R2)
// and the import chooser (R3). Everything ticked.
describe("a two-colour walker keeps m15pw's pair dress (the walker pairs; the tall box's are a later step)", () => {
  const ALL = allOf("m15pw", "m15pwtall", "m15borderlesspw", "m15borderlesspwtall");
  const WU = ["white", "blue"] as const;

  it("walkerPairOf / walkerTallDropsPair: a pair with the switch on, or a Multicolor card's cost pair", () => {
    expect(walkerPairOf({ colors: [...WU], twoColor: true })).toBe("wu");
    expect(walkerPairOf({ colors: [...WU], twoColor: false })).toBeNull();
    expect(walkerPairOf({ colors: ["multicolor"], twoColor: true, cost: "{1}{W}{U}" })).toBe("wu");
    expect(walkerPairOf({ colors: ["multicolor"], twoColor: true, cost: "{B}{R}{U}" })).toBeNull();
    expect(walkerPairOf({ colors: ["white"], twoColor: true, cost: "{1}{W}{U}" })).toBeNull();
    expect(walkerTallDropsPair("m15pwtall", { colors: [...WU], twoColor: true })).toBe(true);
    expect(walkerTallDropsPair("m15pw", { colors: [...WU], twoColor: true })).toBe(false);
    // (The borderless regular box draws no pairs: nothing to drop.)
    expect(walkerTallDropsPair("m15borderlesspwtall", { colors: [...WU], twoColor: true })).toBe(false);
  });

  it("R1 — the AI: a white/blue four-row walker lands on m15pw, asked onto it, onto the tall box, at random and in a deck; a mono one on the tall box", () => {
    const face = { cardType: "planeswalker" as const, rulesText: TEFERI };
    for (const requested of ["m15pw", "m15pwtall"] as FrameTemplate[]) {
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested, colorIdentity: [...WU], verifiedKeys: ALL, face }), requested).toBe("m15pw");
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested, colorIdentity: ["blue"], verifiedKeys: ALL, face }), requested).toBe("m15pwtall");
    }
    for (let i = 0; i < 12; i += 1) {
      expect(resolveGeneratedFrame({ cardType: "planeswalker", requested: "random", colorIdentity: [...WU], verifiedKeys: ALL, face, random: () => i / 12 })).not.toBe("m15pwtall");
    }
    expect(resolveDeckCardFrame({ cardType: "planeswalker", colorIdentity: [...WU], verifiedKeys: ALL, face })).toBe("m15pw");
    expect(resolveDeckCardFrame({ cardType: "planeswalker", colorIdentity: ["blue"], verifiedKeys: ALL, face })).toBe("m15pwtall");
    // (Three colours are gold on either box: the tall one.)
    expect(resolveDeckCardFrame({ cardType: "planeswalker", colorIdentity: ["blue", "black", "red"], verifiedKeys: ALL, face })).toBe("m15pwtall");
  });

  it("R2 — an edit: a stored two-colour three-row m15pw walker given a fourth row keeps m15pw while its pair look is on", () => {
    const stored = { card_type: "planeswalker", supertype: "Legendary", rules_text: BASRI };
    const next = { ...stored, rules_text: TEFERI };
    const follow = (twoColor: boolean | undefined, colorIdentity: string[], verifiedKeys?: ReadonlySet<string>) =>
      editFrameFollow({ storedTemplate: "m15pw", stored, next, colorIdentity: colorIdentity as never, verifiedKeys, twoColor });
    expect(follow(true, [...WU], ALL)).toEqual({ template: "m15pw", moved: null });
    // (…the server's first look, with no verified set, says so too.)
    expect(follow(true, [...WU])).toEqual({ template: "m15pw", moved: null });
    // The look off (gold), or one colour: onto the tall box.
    expect(follow(false, [...WU], ALL)).toEqual({ template: "m15pwtall", moved: "m15pwtall" });
    expect(follow(undefined, ["blue"], ALL)).toEqual({ template: "m15pwtall", moved: "m15pwtall" });
  });

  it("R3 — the import chooser: a printing that prints the two-colour frame keeps m15pw and is never offered the tall box", () => {
    const patch = {
      kind: "planeswalker",
      card_type: "planeswalker",
      supertype: "Legendary",
      subtypes_text: "Ajani",
      title: "Ajani, Sleeper Agent",
      rules_text: TEFERI,
      color_identity: ["multicolor"],
      color_pair: "gw",
      printed_two_color: true,
    } as unknown as ImportChooserPatch;
    expect(frameFitsImport("m15pw", { kind: "planeswalker", verifiedKeys: ALL, patch })).toBe(true);
    expect(frameFitsImport("m15pwtall", { kind: "planeswalker", verifiedKeys: ALL, patch })).toBe(false);
    // A gold printing (no two-colour frame): the tall box, as its rows pick.
    const gold = { ...patch, printed_two_color: undefined, color_pair: undefined } as unknown as ImportChooserPatch;
    expect(frameFitsImport("m15pw", { kind: "planeswalker", verifiedKeys: ALL, patch: gold })).toBe(false);
    expect(frameFitsImport("m15pwtall", { kind: "planeswalker", verifiedKeys: ALL, patch: gold })).toBe(true);
  });
});
