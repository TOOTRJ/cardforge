import { describe, expect, it } from "vitest";
import { computeDeckAnalytics } from "@/lib/decks/analytics";
import { effectiveEntryFields } from "@/lib/decks/effective-entry";
import { manaValueOfCost } from "@/lib/cards/mana-value";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import type { DeckCardEntry } from "@/types/deck";

// ---------------------------------------------------------------------------
// TODO 4.7 — a prototype's MANA VALUE is its own cost's (CR 719.4: in every
// zone but the stack and the battlefield, and there when not cast
// prototyped, it has only its normal characteristics). The Prototype line's
// cost is text: no deck count, curve or export reads it. Its colours are its
// band's — the card's stored colour, Commander's colour identity (CR 903.4 /
// 903.4e) — which the deck's format check needs.
// ---------------------------------------------------------------------------

/** A PipGlyph original on the Prototype frame in a deck (no printing). */
function entry(over: Partial<DeckCardEntry> = {}): DeckCardEntry {
  return {
    id: "e",
    deck_id: "d",
    board: "main",
    quantity: 1,
    position: 0,
    card_id: "c",
    scryfall_id: null,
    source: "link",
    name: "Steel Prototype",
    set_code: null,
    collector_number: null,
    type_line: null,
    mana_cost: null,
    mana_value: null,
    color_identity: [],
    rarity: "rare",
    image_url: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  } as DeckCardEntry;
}

const CARD = {
  title: "Steel Prototype",
  cost: "{6}",
  supertype: "Artifact",
  card_type: "creature",
  subtypes: ["Angel"],
  printed_types: null,
  rules_text: `Prototype {1}{W}{W} — 3/3 ${PROTOTYPE_REMINDER}\nFlying`,
  color_identity: ["white"],
  art_url: "https://x/steel.png",
  frame_style: { template: "prototype" },
};

describe("a prototype in a deck", () => {
  it("counts its own cost's mana value — never the Prototype line's", () => {
    const fields = effectiveEntryFields(entry(), CARD as never);
    expect(fields.cost).toBe("{6}");
    expect(fields.manaValue).toBe(6);
    expect(manaValueOfCost(CARD.cost)).toBe(6);
  });

  it("counts its band's colour — Commander's colour identity (CR 903.4e)", () => {
    expect(effectiveEntryFields(entry(), CARD as never).colors).toEqual(["W"]);
  });

  it("puts it at 6 on the curve and in the average", () => {
    const analytics = computeDeckAnalytics([{ entry: entry(), card: CARD as never }]);
    expect(analytics.totalManaValue).toBe(6);
  });
});
