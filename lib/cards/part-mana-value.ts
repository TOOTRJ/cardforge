// ---------------------------------------------------------------------------
// The frames whose two parts are ONE split card (CR 709.4: a split card's
// mana value is the total of its halves' costs): split and its fuse dress
// (TODO 4.7's fuse), aftermath — an aftermath card is a split card — and the
// Room's two doors (TODO 4.27).
// Adventure, flip and Prepare are not: their mana value is the main part's.
// ONE list: the card page's "Mana value", the deck views
// (lib/decks/effective-entry.ts) and the play exports
// (lib/tools/play-exports/build.ts). Pure.
// ---------------------------------------------------------------------------

import { manaValueOfCost } from "@/lib/cards/mana-value";
import type { SymbolMeanings } from "@/lib/symbols/symbol-token";

export const SPLIT_MANA_VALUE_TEMPLATES: ReadonlySet<string> = new Set(["split", "fuse", "aftermath", "room", "m15borderlessroom"]);

/** True when a card on `template` totals its two parts' costs. */
export function sumsPartsManaValue(template: string | null | undefined): boolean {
  return SPLIT_MANA_VALUE_TEMPLATES.has(template ?? "");
}

/** A card's mana value: its cost's, or — on a split-card frame with a
 *  second part that has a cost — both parts' (CR 709.4). Null when neither
 *  part has a cost. */
export function cardManaValue(
  template: string | null | undefined,
  cost: string | null | undefined,
  secondPartCost: string | null | undefined,
  meanings?: SymbolMeanings | null,
): number | null {
  const front = cost?.trim() ? manaValueOfCost(cost, meanings) : null;
  const back = sumsPartsManaValue(template) && secondPartCost?.trim() ? manaValueOfCost(secondPartCost, meanings) : null;
  if (back === null) return front;
  return (front ?? 0) + back;
}
