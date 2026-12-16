import { describe, expect, it } from "vitest";
import { AI_CARD_TYPES, DESIGNABLE_CARD_TYPES, designedCardsSchema } from "@/lib/ai/card-design";

// ---------------------------------------------------------------------------
// TODO 4.86 (owner decision Q10): no AI in v1 — a dungeon is never a type a
// design may come back as, fresh or pinned (the emblem's rule, one step
// further: an emblem may be pinned by a fill, a dungeon not even that; the
// jobs route refuses a fill of one — tests/unit/api/ai-jobs-route.test.ts).
// ---------------------------------------------------------------------------

const design = (card_type: string) => ({
  title: "The Drowned Archive",
  cost: "—",
  card_type,
  supertype: null,
  subtypes: [],
  rarity: "common",
  color_identity: ["colorless"],
  rules_text: "Flooded Stair — Scry 1. (Leads to: Index)\nIndex — Draw a card.",
  flavor_text: null,
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  art_prompt: "A drowned library seen from above.",
});

describe("the AI and the dungeon", () => {
  it("never lists the dungeon as a design type, fresh or pinned", () => {
    expect(DESIGNABLE_CARD_TYPES).not.toContain("dungeon");
    expect(AI_CARD_TYPES).not.toContain("dungeon");
    expect(AI_CARD_TYPES).toContain("emblem");
  });
  it("refuses a design that comes back as a dungeon, in either schema", () => {
    for (const allowEmblem of [false, true]) {
      expect(designedCardsSchema(allowEmblem).safeParse({ cards: [design("dungeon")] }).success, String(allowEmblem)).toBe(false);
      expect(designedCardsSchema(allowEmblem).safeParse({ cards: [design("enchantment")] }).success).toBe(true);
    }
  });
});
