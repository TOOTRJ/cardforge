import { describe, expect, it } from "vitest";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import { FRAME_TEMPLATE_VALUES, type CardType } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7, PR 1 — no AI path lands a card on the Prototype frame until the
// frame's AI PR teaches the designer its line (owner decision 10). With
// EVERY frame verified in every colour:
//   • the AI dialog never offers the frame, for any kind;
//   • a generated card never lands on it — asked for by name, at random,
//     or as the deck's fallback — even a colourless Artifact Creature whose
//     text opens with a Prototype line (the kind gate: the frame dresses the
//     Prototype kind alone, which no generated card is).
// The remixes of a printing are held in
// tests/unit/scryfall/prototype-imports.test.ts and the fixture recorded on
// main (prototype-fallback-main.test.ts).
// ---------------------------------------------------------------------------

const KEYS7 = ["w", "u", "b", "r", "g", "m", "c"];
const ALL_VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS7.map((k) => `${t}/${k}`)));

describe("the Prototype frame and the AI (PR 1)", () => {
  it("is never offered in the AI dialog", () => {
    for (const kind of AI_DIALOG_KINDS) {
      for (const colorKey of [null, ...KEYS7] as const) {
        const offered = aiFrameOptions(kind, ALL_VERIFIED, colorKey as never).map((o) => o.template);
        expect(offered, `${kind} / ${colorKey}`).not.toContain("prototype");
      }
    }
  });

  it("never lands a generated card on it — by name, at random or as a fallback", () => {
    const face = {
      supertype: "Artifact",
      subtypes: ["Construct"],
      rulesText: `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}\nVigilance`,
      flavorText: null,
      power: "4",
      toughness: "4",
    };
    const cardTypes: CardType[] = ["creature", "artifact"];
    const colours = [[], ["white"], ["blue"], ["multicolor"]] as const;
    for (const cardType of cardTypes) {
      const typed = { ...face, cardType };
      for (const colorIdentity of colours) {
        for (const fallback of ["random", "none"] as const) {
          const byName = resolveGeneratedFrame({ cardType, requested: "prototype", colorIdentity: [...colorIdentity] as never, verifiedKeys: ALL_VERIFIED, face: typed, fallback, random: () => 0 });
          expect(byName, `${cardType} ${colorIdentity.join("+")} by name (${fallback})`).not.toBe("prototype");
        }
        for (let roll = 0; roll < 1; roll += 0.01) {
          const drawn = resolveGeneratedFrame({ cardType, requested: "random", colorIdentity: [...colorIdentity] as never, verifiedKeys: ALL_VERIFIED, face: typed, random: () => roll });
          expect(drawn, `${cardType} ${colorIdentity.join("+")} at ${roll}`).not.toBe("prototype");
        }
      }
    }
  });
});
