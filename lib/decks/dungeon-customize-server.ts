import "server-only";

import { unstable_cache } from "next/cache";
import { getCardCollection, SCRYFALL_COLLECTION_MAX, type ScryfallCard } from "@/lib/scryfall/client";
import { getVerifiedFrameKeys } from "@/lib/cards/frame-reviews";
import { importPatchOf } from "@/lib/tools/bulk-customize/server";
import { importLandsAsDungeon } from "@/lib/decks/dungeon-customize";
import { chunkIds } from "@/lib/supabase/select-all-rows";
import { DUNGEON_BOARD } from "@/types/deck";

// ---------------------------------------------------------------------------
// The owner's deck page marks the lines of its dungeons that Customize may
// start from (lib/decks/dungeon-customize.ts): a printing with no card,
// whose import lands as a dungeon. The printings are read through the shared
// Scryfall client (POST /cards/collection) and kept a day in Next's data
// cache, keyed by the sorted ids — a deck with no such line calls nothing.
// FAIL CLOSED: an unanswered lookup or an unread frame list marks nothing,
// so the line offers no Customize (never one that would be refused after
// the creator opened).
// ---------------------------------------------------------------------------

const CACHE_SECONDS = 86_400;
const CALL_TIMEOUT_MS = 4_000;

/** A line the rule asks about: on the dungeons, a printing, no card. */
type MarkableItem = {
  entry: { board: string; scryfall_id: string | null; card_id: string | null };
  card: unknown;
  dungeonCustomize?: true;
};

function asksAboutCustomize(item: MarkableItem): boolean {
  return item.entry.board === DUNGEON_BOARD && Boolean(item.entry.scryfall_id) && !item.entry.card_id && !item.card;
}

async function readPrintings(ids: readonly string[]): Promise<ScryfallCard[]> {
  const cards: ScryfallCard[] = [];
  for (const chunk of chunkIds([...ids], SCRYFALL_COLLECTION_MAX)) {
    const result = await getCardCollection(
      chunk.map((id) => ({ id })),
      { timeoutMs: CALL_TIMEOUT_MS },
    );
    // A failure throws: the day's entry keeps only an answer.
    if (!result) throw new Error("scryfall_collection_failed");
    cards.push(...result.cards);
  }
  return cards;
}

let cachedRead: ((ids: readonly string[]) => Promise<ScryfallCard[]>) | null = null;
function printingsOf(ids: readonly string[]): Promise<ScryfallCard[]> {
  cachedRead ??= unstable_cache(readPrintings, ["deck-dungeon-printings-v1"], { revalidate: CACHE_SECONDS });
  return cachedRead(ids);
}

/** The items, each line of the dungeons that Customize may start from
 *  marked `dungeonCustomize: true` (the others as they were). */
export async function markDungeonCustomize<T extends MarkableItem>(items: readonly T[]): Promise<T[]> {
  const ids = [...new Set(items.filter(asksAboutCustomize).map((item) => item.entry.scryfall_id!.toLowerCase()))].sort();
  if (ids.length === 0) return [...items];
  let landsAsDungeon: Set<string>;
  try {
    const [cards, verified] = await Promise.all([printingsOf(ids), getVerifiedFrameKeys()]);
    const verifiedKeys = new Set(verified);
    landsAsDungeon = new Set();
    for (const card of cards) {
      if (importLandsAsDungeon(await importPatchOf(card, verifiedKeys))) landsAsDungeon.add(card.id.toLowerCase());
    }
  } catch (error) {
    console.warn("[decks] the dungeons' printings couldn't be read for Customize:", error instanceof Error ? error.message : error);
    return [...items];
  }
  return items.map((item) =>
    asksAboutCustomize(item) && landsAsDungeon.has(item.entry.scryfall_id!.toLowerCase()) ? { ...item, dungeonCustomize: true as const } : item,
  );
}
