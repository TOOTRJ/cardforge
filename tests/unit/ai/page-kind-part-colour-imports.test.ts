import { describe, expect, it } from "vitest";
import adventureFixture from "../scryfall/fixtures/adventure-part-colour-printings.json";
import omenFixture from "../scryfall/fixtures/omen-printings.json";
import prepareFixture from "../scryfall/fixtures/prepare-printings.json";
import { colorWordsFromLetters, deriveColorLetters } from "@/lib/ai/mtg-rules";
import {
  autofixLayoutParts,
  layoutFitOf,
  lintLayoutDesign,
  normalizeLayoutDesign,
  pageKindColourProblem,
  type LayoutDesignCard,
} from "@/lib/ai/layout-design";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// The page kinds' AI designs keep EACH PART's colour, AS IMPORTS DO (owner
// 2026-12-06, from #878's Q1; TODO 4.26's follow-up). For every captured
// printing that imports onto a page frame — adventure, Prepare, Omen — a
// design of the same card (its creature, its spell) is made the way the AI
// made it before (M2: the WHOLE card's colour, gold for a green creature
// with a black spell) and run through the engine's own lint, autofix and
// plan-time fit:
//   • the lint names the M2 colour as an error wherever the spell brings a
//     colour the creature lacks (and never otherwise);
//   • the autofix gives the card its CREATURE's colour — the colour the
//     import gives it (`color_identity`, the front face's);
//   • the fit, every colour verified, puts the page in the spell's own
//     colour — the import's `back_face.color_identity`.
// ---------------------------------------------------------------------------

type Printings = { printings: Record<string, ScryfallCard> };
const ALL: [string, ScryfallCard][] = [adventureFixture, prepareFixture, omenFixture].flatMap((fixture) =>
  Object.entries((fixture as unknown as Printings).printings),
);
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t as FrameTemplate, k))));
const PAGE_KIND: Partial<Record<string, "adventure" | "prepare" | "omen">> = { adventure: "adventure", prepare: "prepare", extendedartprepare: "prepare", omen: "omen" };

/** The printings a page kind designs: paper (no Alchemy), landing on a page
 *  frame, a creature beside an instant or sorcery. */
const CASES = ALL.flatMap(([key, card]) => {
  if ((card.set ?? "").startsWith("y")) return [];
  const kind = PAGE_KIND[frameMatchFromScryfall(card).template ?? ""];
  const [front, back] = card.card_faces ?? [];
  if (!kind || !front || !back || !/\bCreature\b/.test(front.type_line ?? "") || !/\b(Instant|Sorcery)\b/.test(back.type_line ?? "")) return [];
  return [{ key: `${card.set}-${card.collector_number}`, fixtureKey: key, card, kind }];
});

/** The printing as the AI would have designed it before (M2): the card's
 *  colour both parts' symbols. */
function m2DesignOf(card: ScryfallCard, kind: "adventure" | "prepare" | "omen"): LayoutDesignCard {
  const [front, back] = card.card_faces!;
  const subtypesOf = (typeLine: string | null | undefined) => (typeLine ?? "").split("—")[1]?.trim().split(/\s+/).filter(Boolean) ?? [];
  const design: LayoutDesignCard = {
    title: front!.name ?? "",
    cost: front!.mana_cost ?? "",
    card_type: "creature",
    supertype: /\bLegendary\b/.test(front!.type_line ?? "") ? "Legendary" : null,
    subtypes: subtypesOf(front!.type_line),
    color_identity: [],
    rules_text: front!.oracle_text ?? "",
    power: front!.power ?? "1",
    toughness: front!.toughness ?? "1",
    loyalty: null,
    defense: null,
    second_part: {
      title: back!.name ?? "",
      cost: back!.mana_cost ?? "",
      card_type: /\bInstant\b/.test(back!.type_line ?? "") ? "instant" : "sorcery",
      supertype: null,
      subtypes: subtypesOf(back!.type_line),
      rules_text: back!.oracle_text ?? "",
      power: null,
      toughness: null,
    },
  };
  const whole = [
    ...new Set([
      ...deriveColorLetters(design.cost, design.rules_text),
      ...deriveColorLetters(design.second_part!.cost, design.second_part!.rules_text),
    ]),
  ].sort();
  return normalizeLayoutDesign({ ...design, color_identity: colorWordsFromLetters(whole as never) }, kind);
}

describe("a page kind's design keeps each part's colour as its import does", () => {
  it("reads every captured page-frame printing (the fixtures hold the cards with a page of another colour)", () => {
    expect(CASES.length).toBeGreaterThan(100);
    const kinds = new Set(CASES.map((c) => c.kind));
    expect([...kinds].sort()).toEqual(["adventure", "omen", "prepare"]);
    // …among them the owner's example, TDM #178 Disruptive Stormbrood.
    expect(CASES.map((c) => c.key)).toContain("tdm-178");
    // Many with a spell of a colour the creature lacks (M2 made those gold),
    // on every kind; and few where the creature's text names a colour its
    // cost doesn't (whose card colour the test can't hold to the import's).
    const brings = CASES.filter(({ card }) => {
      const [front, back] = card.card_faces!;
      const creature = deriveColorLetters(front!.mana_cost, front!.oracle_text);
      return deriveColorLetters(back!.mana_cost, back!.oracle_text).some((letter) => !creature.includes(letter));
    });
    expect(brings.length).toBeGreaterThanOrEqual(20);
    expect(new Set(brings.map((c) => c.kind))).toEqual(new Set(["adventure", "omen", "prepare"]));
    const textColours = CASES.filter(({ card }) => {
      const front = card.card_faces![0]!;
      return deriveColorLetters(front.mana_cost, null).join() !== deriveColorLetters(front.mana_cost, front.oracle_text).join();
    });
    expect(textColours.length).toBeLessThan(CASES.length / 10);
  });

  it.each(CASES.map((c) => [c.key, c] as const))("%s", (_key, { card, kind }) => {
    const patch = mapScryfallToFormPatch(card);
    const design = m2DesignOf(card, kind);
    const [front, back] = card.card_faces!;
    const creature = deriveColorLetters(front!.mana_cost, front!.oracle_text);
    const spellBrings = deriveColorLetters(back!.mana_cost, back!.oracle_text).some((letter) => !creature.includes(letter));
    // The M2 colour is an error exactly where the spell brings a colour the
    // creature lacks.
    expect(pageKindColourProblem(design, kind) !== null).toBe(spellBrings);
    const fixed = autofixLayoutParts(design, kind);
    expect(lintLayoutDesign(fixed, kind).errors).toEqual([]);
    // The card in its creature's colour — the import's (where the creature's
    // rules text names no colour its cost doesn't: the AI's colour counts
    // both, the frame's colour the cost's).
    const costOnly = deriveColorLetters(front!.mana_cost, null);
    if (costOnly.join() === creature.join()) {
      expect(pickFrameColorKey(fixed.color_identity)).toBe(pickFrameColorKey(patch.color_identity));
    }
    // The page in the spell's own colour, the import's.
    const fit = layoutFitOf(kind, { ...fixed, second_part: fixed.second_part ?? null }, EVERY);
    expect(fit.ok, fit.reason ?? "").toBe(true);
    expect(fit.partColour.on).toBe(true);
    expect(fit.partColour.second).toEqual(patch.back_face?.color_identity ?? []);
  });

  it("the owner's example: TDM #178 Disruptive Stormbrood is green with a black page — on production's Omen ticks too", () => {
    const stormbrood = CASES.find((c) => c.key === "tdm-178")!;
    const fixed = autofixLayoutParts(m2DesignOf(stormbrood.card, "omen"), "omen");
    expect(fixed.color_identity).toEqual(["green"]);
    const ticks = new Set(["w", "u", "b", "r", "g"].map((k) => frameComboKey("omen", k)));
    expect(layoutFitOf("omen", { ...fixed, second_part: fixed.second_part ?? null }, ticks)).toEqual({
      ok: true,
      reason: null,
      partColour: { on: true, second: ["black"] },
    });
    expect(mapScryfallToFormPatch(stormbrood.card)).toMatchObject({ color_identity: ["green"], back_face: { color_identity: ["black"] } });
  });
});
