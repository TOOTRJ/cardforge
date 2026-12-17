import { countsInDeck, type DeckCardEntry, type DeckFormat } from "@/types/deck";
import { typedForMatching } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// Format legality checks — soft, non-blocking warnings (PipGlyph is a custom
// card app, not a tournament judge). Pure + unit-tested.
//
// Rules per format (docs/DECKS_PLAN.md research):
//   Commander / Brawl        exactly 100 incl. commander, singleton
//   Standard Brawl           exactly 60 incl. commander, singleton
//   Oathbreaker              exactly 60 (planeswalker + signature + 58), singleton
//   Standard…Pauper/Vintage  60+ main, ≤4 copies across main+side, side ≤15
//   Limited                  40+ main, no copy limit
//   Casual                   anything goes
// Basic lands are exempt from every copy limit, as are the "a deck can have
// any number of cards named …" cards (fixed-count variants get their own cap).
// ---------------------------------------------------------------------------

export type DeckWarning = {
  code:
    | "deck_size"
    | "copy_limit"
    | "sideboard_size"
    | "commander_count"
    | "companion_count";
  message: string;
  /** A warning about specific cards (a copy limit, the commander or
   *  companion zone's rows): their entries, in the deck's order — the summary bar's issue list links to the first one's
   *  row (TODO DK11 (d)). Only when the entries came with their ids. */
  entryIds?: string[];
};

const BASIC_LAND_NAMES = new Set(
  [
    "Plains",
    "Island",
    "Swamp",
    "Mountain",
    "Forest",
    "Wastes",
    "Snow-Covered Plains",
    "Snow-Covered Island",
    "Snow-Covered Swamp",
    "Snow-Covered Mountain",
    "Snow-Covered Forest",
    "Snow-Covered Wastes",
  ].map((n) => n.toLowerCase()),
);

// "A deck can have any number of cards named …" (null = truly unlimited),
// plus the fixed-count variants.
const ANY_NUMBER_CARDS = new Map<string, number | null>(
  (
    [
      ["Relentless Rats", null],
      ["Rat Colony", null],
      ["Persistent Petitioners", null],
      ["Shadowborn Apostle", null],
      ["Dragon's Approach", null],
      ["Slime Against Humanity", null],
      ["Hare Apparent", null],
      ["Templar Knight", null],
      ["Cid, Timeless Artificer", null],
      ["Seven Dwarves", 7],
      ["Nazgûl", 9],
    ] as Array<[string, number | null]>
  ).map(([name, cap]) => [name.toLowerCase(), cap]),
);

export function isBasicLand(name: string): boolean {
  return BASIC_LAND_NAMES.has(name.trim().toLowerCase());
}

type FormatSpec = {
  /** Deck size across commander+companion+main (side excluded). */
  size: { exact?: number; min?: number };
  /** Max copies of one name across main+side (+commander). null = unlimited. */
  copyLimit: number | null;
  hasCommander: boolean;
  sideboardMax: number | null;
  /** Played as a multiplayer game (Commander, Oathbreaker). Absent = a 1v1
   *  game — the Brawl formats too, like every 60-card one. */
  multiplayer?: true;
};

const FORMAT_SPECS: Record<DeckFormat, FormatSpec> = {
  commander: { size: { exact: 100 }, copyLimit: 1, hasCommander: true, sideboardMax: null, multiplayer: true },
  brawl: { size: { exact: 100 }, copyLimit: 1, hasCommander: true, sideboardMax: null },
  standard_brawl: { size: { exact: 60 }, copyLimit: 1, hasCommander: true, sideboardMax: null },
  oathbreaker: { size: { exact: 60 }, copyLimit: 1, hasCommander: true, sideboardMax: null, multiplayer: true },
  standard: { size: { min: 60 }, copyLimit: 4, hasCommander: false, sideboardMax: 15 },
  pioneer: { size: { min: 60 }, copyLimit: 4, hasCommander: false, sideboardMax: 15 },
  modern: { size: { min: 60 }, copyLimit: 4, hasCommander: false, sideboardMax: 15 },
  legacy: { size: { min: 60 }, copyLimit: 4, hasCommander: false, sideboardMax: 15 },
  vintage: { size: { min: 60 }, copyLimit: 4, hasCommander: false, sideboardMax: 15 },
  pauper: { size: { min: 60 }, copyLimit: 4, hasCommander: false, sideboardMax: 15 },
  limited: { size: { min: 40 }, copyLimit: null, hasCommander: false, sideboardMax: null },
  casual: { size: {}, copyLimit: null, hasCommander: false, sideboardMax: null },
};

/** The size a format asks for — exact (Commander's 100) or a floor
 *  (Standard's 60+); neither for Casual. The deck page's summary bar
 *  (TODO DK5.9) counts against it, as validateDeck does. */
export function deckSizeRule(format: DeckFormat): { exact?: number; min?: number } {
  return FORMAT_SPECS[format].size;
}

/** True for the formats played with a commander zone. */
export function formatHasCommander(format: DeckFormat): boolean {
  return FORMAT_SPECS[format].hasCommander;
}

/** True for the formats played as a multiplayer game — Commander and
 *  Oathbreaker: no player skips the draw of their first turn (CR 103.8c),
 *  so every player is on the draw. Brawl and Standard Brawl are 1v1 games:
 *  the starting player skips it (CR 103.8a), as in every 60-card format. */
export function formatIsMultiplayer(format: DeckFormat): boolean {
  return FORMAT_SPECS[format].multiplayer === true;
}

type Entry = Pick<DeckCardEntry, "name" | "board" | "quantity"> & { id?: string };

export function validateDeck(
  format: DeckFormat,
  entries: Entry[],
): DeckWarning[] {
  // An empty deck (nothing outside the maybeboard) has nothing to check
  // yet — a brand-new deck was told it is 100 cards short and has no
  // commander (deck audit 2026-10-28, M5).
  if (!entries.some((entry) => countsInDeck(entry.board) && entry.quantity > 0)) return [];
  const spec = FORMAT_SPECS[format];
  const warnings: DeckWarning[] = [];

  let deckSize = 0;
  let sideSize = 0;
  let commanderCount = 0;
  let companionCount = 0;
  const copiesByName = new Map<string, number>();
  const idsByName = new Map<string, string[]>();
  const commanderIds: string[] = [];
  const companionIds: string[] = [];

  for (const entry of entries) {
    // The maybeboard and the dungeons are no part of the deck (CR 309.2).
    if (!countsInDeck(entry.board)) continue;
    if (entry.board === "side") {
      sideSize += entry.quantity;
    } else {
      deckSize += entry.quantity;
    }
    if (entry.board === "commander") {
      commanderCount += entry.quantity;
      if (entry.id) commanderIds.push(entry.id);
    }
    if (entry.board === "companion") {
      companionCount += entry.quantity;
      if (entry.id) companionIds.push(entry.id);
    }

    // A custom card's entry is named by its title, stored as print sets it
    // since TODO 6.11 (“Dragon’s Approach”); an imported entry and the lists
    // above hold the typed name. One name either way.
    const key = typedForMatching(entry.name.trim().toLowerCase());
    copiesByName.set(key, (copiesByName.get(key) ?? 0) + entry.quantity);
    if (entry.id) idsByName.set(key, [...(idsByName.get(key) ?? []), entry.id]);
  }

  // Companions live outside the deck proper in every format that has them.
  const countedSize = deckSize - companionCount;

  if (spec.size.exact !== undefined && countedSize !== spec.size.exact) {
    warnings.push({
      code: "deck_size",
      message: `${formatLabel(format)} decks are exactly ${spec.size.exact} cards including the commander — this one has ${countedSize}.`,
    });
  } else if (spec.size.min !== undefined && countedSize < spec.size.min) {
    warnings.push({
      code: "deck_size",
      message: `${formatLabel(format)} decks need at least ${spec.size.min} cards — this one has ${countedSize}.`,
    });
  }

  if (spec.copyLimit !== null) {
    for (const [key, copies] of copiesByName) {
      if (isBasicLand(key)) continue;
      const anyNumberCap = ANY_NUMBER_CARDS.has(key)
        ? ANY_NUMBER_CARDS.get(key)
        : undefined;
      // undefined = normal card; null = unlimited; number = its own cap.
      const limit =
        anyNumberCap === undefined
          ? spec.copyLimit
          : anyNumberCap === null
            ? null
            : anyNumberCap;
      if (limit !== null && copies > limit) {
        warnings.push({
          code: "copy_limit",
          message:
            limit === 1
              ? `“${titleCase(key)}” appears ${copies}× — ${formatLabel(format)} is singleton (basics excepted).`
              : `“${titleCase(key)}” appears ${copies}× — the limit is ${limit} copies across mainboard and sideboard.`,
          ...(idsByName.has(key) ? { entryIds: idsByName.get(key) } : {}),
        });
      }
    }
  }

  if (spec.sideboardMax !== null && sideSize > spec.sideboardMax) {
    warnings.push({
      code: "sideboard_size",
      message: `Sideboards are capped at ${spec.sideboardMax} cards — this one has ${sideSize}.`,
    });
  }

  if (spec.hasCommander) {
    if (commanderCount === 0) {
      warnings.push({
        code: "commander_count",
        message: `No commander set — add one to the Commander zone.`,
      });
    } else if (commanderCount > 2) {
      warnings.push({
        code: "commander_count",
        message: `${commanderCount} commanders — at most 2 (partners) are allowed.`,
        ...(commanderIds.length > 0 ? { entryIds: commanderIds } : {}),
      });
    }
  } else if (commanderCount > 0 && format !== "casual") {
    warnings.push({
      code: "commander_count",
      message: `${formatLabel(format)} doesn't use a commander zone.`,
      ...(commanderIds.length > 0 ? { entryIds: commanderIds } : {}),
    });
  }

  if (companionCount > 1) {
    warnings.push({
      code: "companion_count",
      message: `Only one companion is allowed — this deck has ${companionCount}.`,
      ...(companionIds.length > 0 ? { entryIds: companionIds } : {}),
    });
  }

  return warnings;
}

function formatLabel(format: DeckFormat): string {
  switch (format) {
    case "standard_brawl":
      return "Standard Brawl";
    case "oathbreaker":
      return "Oathbreaker";
    default:
      return format.charAt(0).toUpperCase() + format.slice(1);
  }
}

function titleCase(lower: string): string {
  return lower.replace(/(^|\s|-)\p{L}/gu, (c) => c.toUpperCase());
}
