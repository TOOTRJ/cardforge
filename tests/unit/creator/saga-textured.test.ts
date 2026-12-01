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
  sagaCreatureFrameFor,
  skinVariantsFor,
  templateRefusesKind,
} from "@/lib/creator/card-kinds";
import { resolveDeckCardFrame } from "@/lib/creator/frame-random";
import { SAGA_FRAME, TEXTURED_SAGA_FRAME, defaultSagaFrameIn, isSagaLookFrame, newSagaFrame } from "@/lib/creator/saga-frame-auto";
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
  it("is the saga frame's one Variations skin: the Saga kind's, listed beside it, never a default or stand-in on its own", () => {
    expect(TEMPLATE_SKIN_VARIANTS.saga).toEqual(["saganyx"]);
    expect(FRAME_TEMPLATE_LABELS.saganyx).toBe("Saga (textured)");
    expect(skinVariantsFor("saga", "saga")).toEqual(["saganyx"]);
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
  });

  it("a saga whose words say Creature follows onto the saga creature body from either look; off it, the saga frame", () => {
    const creature = { cardType: "enchantment", supertype: "Creature" };
    expect(sagaCreatureFrameFor("saga", "saganyx", creature)).toBe("sagacreature");
    expect(sagaCreatureFrameFor("saga", "saga", creature)).toBe("sagacreature");
    expect(sagaCreatureFrameFor("saga", "sagacreature", { cardType: "enchantment" })).toBe("saga");
    expect(sagaCreatureFrameFor("saga", "saganyx", { cardType: "enchantment" })).toBe("saganyx");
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
  });

  it("a colour picked after the type moves it between the two looks — on no other frame, and never onto an unverified combo", () => {
    const some = verified(["saga", ["w", "u", "r"]], ["saganyx", ["w"]]);
    expect(defaultSagaFrameIn("saga", "w", some)).toBe("saganyx");
    expect(defaultSagaFrameIn("saganyx", "u", some)).toBe("saga");
    expect(defaultSagaFrameIn("saganyx", "g", some)).toBeNull();
    for (const other of ["sagacreature", "sagadfcfront", "m15", null]) expect(defaultSagaFrameIn(other, "w", some), String(other)).toBeNull();
    expect(isSagaLookFrame("saga") && isSagaLookFrame("saganyx") && !isSagaLookFrame("sagacreature")).toBe(true);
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
});
