import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 5: a dungeon's card page offers the ways into a deck every
// card has — "Add to deck", "Build a deck around", "Remix into a deck" —
// (v1's gate, cardCanJoinDeck, is gone). The page is a server component
// whose reads the card-page tests hold by its source
// (card-page-layout.test.ts); so are these three. The deck lists the dungeon
// with its dungeons (migration 0221, dungeons-in-decks-actions.test.ts).
// ---------------------------------------------------------------------------

const page = readFileSync(join(process.cwd(), "components/cards/card-detail-content.tsx"), "utf8");

describe("the card page offers a dungeon a deck, as any card", () => {
  it("no gate of a card type is left on the page", () => {
    expect(page).not.toMatch(/cardCanJoinDeck|deck-joinable/);
  });
  it("Add to deck: any public card of another maker", () => {
    expect(page).toContain('{!isOwner && card.visibility === "public" ? (\n                <AddToDeckButton');
  });
  it("Build a deck around: a public card or the owner's own", () => {
    expect(page).toContain('const canBuildAround = card.visibility === "public" || isOwner;');
  });
  it("Remix into a deck: another maker's card that isn't public", () => {
    expect(page).toContain('label={!isOwner && card.visibility !== "public" ? "Remix into a deck" : undefined}');
  });
});
