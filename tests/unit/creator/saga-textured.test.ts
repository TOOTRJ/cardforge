import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { frameKindGateError } from "@/lib/cards/frame-kind-gate";
import {
  CARD_KIND_VALUES,
  baseFrameFor,
  framesForKind,
  isLayoutSkin,
  kindFromCard,
  layoutFrameRefusedCardType,
  sagaCreatureDressReason,
  sagaCreatureFrameFits,
  sagaCreatureFrameFor,
  skinVariantsFor,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { resolveDeckCardFrame } from "@/lib/creator/frame-random";
import {
  SAGA_FRAME,
  TEXTURED_SAGA_FRAME,
  defaultSagaFrameIn,
  isSagaLookFrame,
  newSagaFrame,
  sagaLookToReturnTo,
} from "@/lib/creator/saga-frame-auto";
import { FRAME_TEMPLATE_LABELS, TEMPLATE_SKIN_VARIANTS } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.5d — the TEXTURED saga (`saganyx`) in the creator's rules: the Saga
// kind's Variations skin of the saga frame (TEMPLATE_SKIN_VARIANTS.saga), the
// kind's alone and a plain saga's alone (a saga whose words say Creature is
// the saga creature body's), and the default switch a NEW saga starts on
// (lib/creator/saga-frame-auto.ts). The form half:
// tests/unit/components/creator-saga-textured-default.test.tsx; imports:
// tests/unit/scryfall/saga-textured-imports.test.ts.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const verified = (...pairs: [string, string[]][]) => new Set(pairs.flatMap(([t, keys]) => keys.map((k) => frameComboKey(t, k))));

describe("the frame and the kind", () => {
  it("is the saga frame's first Variations skin: the Saga kind's, listed beside it, never a default or stand-in on its own", () => {
    // (…the Modern Horizons 2 sketch saga, TODO 4.67 follow-up, its second.)
    expect(TEMPLATE_SKIN_VARIANTS.saga).toEqual(["saganyx", "mh2sketchsaga"]);
    expect(FRAME_TEMPLATE_LABELS.saganyx).toBe("Saga (textured)");
    expect(skinVariantsFor("saga", "saga")).toEqual(["saganyx", "mh2sketchsaga"]);
    expect(baseFrameFor("saga", "saganyx")).toBe("saga");
    expect(kindFromCard("enchantment", "saganyx")).toBe("saga");
    expect(isLayoutSkin("saganyx")).toBe(true);
    expect(framesForKind("saga", new Set()).map((f) => f.template)).toContain("saganyx");
  });

  it("dresses the Saga kind alone, and a saga whose words say Creature never (the saga creature body's)", () => {
    for (const kind of CARD_KIND_VALUES) expect(templateRefusesKind("saganyx", kind), kind).toBe(kind !== "saga");
    expect(layoutFrameRefusedCardType("saganyx", "enchantment")).toBeNull();
    expect(layoutFrameRefusedCardType("saganyx", "creature")).toBe("creature");
    expect(frameKindGateError("saganyx", { cardType: "enchantment", subtypes: ["Saga"] } as never)).toBeNull();
    expect(frameKindGateError("saganyx", { cardType: "creature", supertype: "Enchantment", subtypes: ["Saga"] } as never)).not.toBeNull();
    // The summon SHAPE too (the #838 check): the enchantment card type with
    // "Creature" among its words — FIN's, as the creator and the importer
    // write it — is refused by the per-card half, the saga creature's rule
    // the other way round.
    const summon = { cardType: "enchantment", supertype: "Creature", subtypes: ["Saga"] };
    expect(sagaCreatureFrameFits("saganyx", summon)).toBe(false);
    expect(sagaCreatureFrameFits("saganyx", { cardType: "enchantment", supertype: "Legendary" })).toBe(true);
    expect(sagaCreatureFrameFits("saga", summon)).toBe(true);
    expect(sagaCreatureFrameFits("sagacreature", summon)).toBe(true);
    expect(sagaCreatureFrameFits("sagacreature", { cardType: "enchantment" })).toBe(false);
    expect(frameKindGateError("saganyx", summon as never)).toBe(`${sagaCreatureDressReason("saganyx")} — pick another frame.`);
    expect(sagaCreatureDressReason("saganyx")).toMatch(/not creatures/);
    expect(frameKindGateError("saga", summon as never)).toBeNull();
  });

  it("a saga whose words say Creature follows onto the saga creature body from either look; off it, the saga frame", () => {
    const creature = { cardType: "enchantment", supertype: "Creature" };
    expect(sagaCreatureFrameFor("saga", "saganyx", creature)).toBe("sagacreature");
    expect(sagaCreatureFrameFor("saga", "saga", creature)).toBe("sagacreature");
    expect(sagaCreatureFrameFor("saga", "sagacreature", { cardType: "enchantment" })).toBe("saga");
    expect(sagaCreatureFrameFor("saga", "saganyx", { cardType: "enchantment" })).toBe("saganyx");
    // Off the body, the look it came from (the #838 check: the maker's pick sticks).
    expect(sagaCreatureFrameFor("saga", "sagacreature", { cardType: "enchantment" }, "saganyx")).toBe("saganyx");
  });
});

describe("the default switch (lib/creator/saga-frame-auto.ts)", () => {
  it("a NEW saga starts on the textured saga where it is verified in its colour, else the saga frame", () => {
    expect([SAGA_FRAME, TEXTURED_SAGA_FRAME]).toEqual(["saga", "saganyx"]);
    const some = verified(["saga", KEYS], ["saganyx", ["w", "m"]]);
    expect(newSagaFrame("w", some)).toBe("saganyx");
    expect(newSagaFrame("m", some)).toBe("saganyx");
    expect(newSagaFrame("r", some)).toBe("saga");
    expect(newSagaFrame("w", new Set())).toBe("saga");
    // Never for a Legendary saga (none printed; the saga frame draws the
    // crown), a Creature one (the saga creature body's) or a colourless one
    // (the artifact stand-in) — the #838 check.
    const all = verified(["saga", KEYS], ["saganyx", KEYS]);
    expect(newSagaFrame("w", all, { cardType: "enchantment", supertype: "Legendary" })).toBe("saga");
    expect(newSagaFrame("w", all, { cardType: "enchantment", supertype: "Creature" })).toBe("saga");
    expect(newSagaFrame("c", all)).toBe("saga");
    expect(newSagaFrame("w", all, { cardType: "enchantment", supertype: "Snow" })).toBe("saganyx");
  });

  it("a colour picked after the type moves it between the two looks — on no other frame, and never onto an unverified combo", () => {
    const some = verified(["saga", ["w", "u", "r"]], ["saganyx", ["w"]]);
    expect(defaultSagaFrameIn("saga", "w", some)).toBe("saganyx");
    expect(defaultSagaFrameIn("saganyx", "u", some)).toBe("saga");
    expect(defaultSagaFrameIn("saganyx", "g", some)).toBeNull();
    for (const other of ["sagacreature", "sagadfcfront", "m15", null]) expect(defaultSagaFrameIn(other, "w", some), String(other)).toBeNull();
    expect(isSagaLookFrame("saga") && isSagaLookFrame("saganyx") && !isSagaLookFrame("sagacreature")).toBe(true);
    // The Legendary word moves it to the saga frame, its absence back.
    const all = verified(["saga", KEYS], ["saganyx", KEYS]);
    expect(defaultSagaFrameIn("saganyx", "w", all, { cardType: "enchantment", supertype: "Legendary Enchantment" })).toBe("saga");
    expect(defaultSagaFrameIn("saga", "w", all, { cardType: "enchantment", supertype: "Enchantment" })).toBe("saganyx");
    expect(defaultSagaFrameIn("saganyx", "c", all)).toBe("saga");
  });

  it("the look a saga comes back to (the creature body, the double-faced front): the switch's answer while it is on, else the maker's", () => {
    const all = verified(["saga", KEYS], ["saganyx", KEYS]);
    const some = verified(["saga", KEYS], ["saganyx", ["w"]]);
    const plain = { cardType: "enchantment" };
    expect(sagaLookToReturnTo({ switchOn: true, lastLook: "saga", colorKey: "w", verifiedKeys: all, words: plain })).toBe("saganyx");
    expect(sagaLookToReturnTo({ switchOn: true, lastLook: "saganyx", colorKey: "w", verifiedKeys: all, words: { ...plain, supertype: "Legendary" } })).toBe("saga");
    expect(sagaLookToReturnTo({ switchOn: false, lastLook: "saga", colorKey: "w", verifiedKeys: all, words: plain })).toBe("saga");
    expect(sagaLookToReturnTo({ switchOn: false, lastLook: "saganyx", colorKey: "w", verifiedKeys: all, words: plain })).toBe("saganyx");
    // The maker's textured pick, short of it in the colour: the saga frame.
    expect(sagaLookToReturnTo({ switchOn: false, lastLook: "saganyx", colorKey: "u", verifiedKeys: some, words: plain })).toBe("saga");
    expect(sagaLookToReturnTo({ switchOn: false, lastLook: null, colorKey: "w", verifiedKeys: all })).toBe("saga");
  });
});

describe("the AI deck's new saga (resolveDeckCardFrame)", () => {
  const saga = (colour: "green" | "red") => ({
    cardType: "enchantment" as const,
    colorIdentity: [colour],
    face: { cardType: "enchantment" as const, subtypes: ["Saga"], rulesText: "I — Draw a card.\nII — Scry 2." },
  });
  it("lands on the textured saga where it is verified in the card's colour, else the saga frame", () => {
    const keys = verified(["saga", KEYS], ["saganyx", ["g"]], ["m15", KEYS]);
    expect(resolveDeckCardFrame({ ...saga("green"), verifiedKeys: keys })).toBe("saganyx");
    expect(resolveDeckCardFrame({ ...saga("red"), verifiedKeys: keys })).toBe("saga");
  });

  it("…on the textured look's OWN verification, whatever the saga frame's (the #838 check)", () => {
    const keys = verified(["saga", ["w"]], ["saganyx", ["g"]], ["m15", KEYS]);
    expect(resolveDeckCardFrame({ ...saga("green"), verifiedKeys: keys })).toBe("saganyx");
  });

  it("never for a Legendary, a Creature or a colourless saga — the switch's rules", () => {
    const keys = verified(["saga", KEYS], ["saganyx", KEYS], ["m15", KEYS]);
    const legend = { ...saga("green"), face: { ...saga("green").face, supertype: "Legendary" } };
    expect(resolveDeckCardFrame({ ...legend, verifiedKeys: keys })).toBe("saga");
    // A saga creature with its body unverified: the saga frame, never the
    // textured look (sagaCreatureFrameFits refuses it there).
    const summon = { ...saga("green"), face: { ...saga("green").face, supertype: "Creature" } };
    expect(resolveDeckCardFrame({ ...summon, verifiedKeys: keys })).toBe("saga");
    expect(resolveDeckCardFrame({ ...summon, verifiedKeys: new Set([...keys, ...KEYS.map((k) => frameComboKey("sagacreature", k))]) })).toBe("sagacreature");
    const colourless = { ...saga("green"), colorIdentity: [] as never[] };
    expect(resolveDeckCardFrame({ ...colourless, verifiedKeys: keys })).toBe("saga");
  });
});
