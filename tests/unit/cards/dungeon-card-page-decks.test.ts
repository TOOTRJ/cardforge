import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.86, owner decision Q9: a dungeon's card page offers no way into a
// deck in v1 — no "Add to deck", no "Build a deck around", no "Remix into a
// deck" label — each gated by the one rule, cardCanJoinDeck
// (lib/decks/deck-joinable.ts). The page is a server component whose reads
// the card-page tests hold by its source (card-page-layout.test.ts); so are
// these three gates. The server refuses the same (dungeon-not-in-decks.test.ts,
// create-deck-first-card.test.ts).
// ---------------------------------------------------------------------------

const page = readFileSync(join(process.cwd(), "components/cards/card-detail-content.tsx"), "utf8");

describe("the card page offers a dungeon no deck", () => {
  it("Add to deck: only for a card that may join one", () => {
    expect(page).toContain('{!isOwner && card.visibility === "public" && cardCanJoinDeck(card) ? (\n                <AddToDeckButton');
  });
  it("Build a deck around: never around a dungeon", () => {
    expect(page).toContain('const canBuildAround = (card.visibility === "public" || isOwner) && cardCanJoinDeck(card);');
  });
  it("Remix keeps its plain label on a dungeon (no \"into a deck\")", () => {
    expect(page).toContain('label={!isOwner && card.visibility !== "public" && cardCanJoinDeck(card) ? "Remix into a deck" : undefined}');
  });
});
