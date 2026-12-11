// ---------------------------------------------------------------------------
// The collector fields as origin/main (e07e200cc) imported them for a
// printing OFF The List, BEFORE the collector line's printed set size (the
// TODO 4.9a follow-up, lib/scryfall/import-mapper.ts PRINTED_SET_SIZES /
// BOX_SET_PRINTED_SIZES): a frozen copy of main's rule — a set Scryfall holds no
// `printed_size` for stored the number alone, the box-type products stored
// the number alone (and needed no set), a token set its `card_count`. The
// tests that hold every fixture printing's outcome to a recording made on
// origin/main map through list-line-main.ts, which puts these fields back;
// collector-set-size.test.ts holds what the follow-up moves, and only the
// collector fields move. Never edit it to follow the branch: it is main's.
// ---------------------------------------------------------------------------

import { isValidCollectorNumber, isValidSetCode, normalizeSetCode, DEFAULT_CARD_LANG, isCardLang } from "@/lib/cards/collector-fields";
import type { ScryfallCard, ScryfallSet } from "@/lib/scryfall/client";
import type { ImportedCollectorFields } from "@/lib/scryfall/import-mapper";

const COLLECTOR_2023_FROM = "2023-03-26";
const OVERSIZE_NUMBER_ALONE_FROM = "2019-10-04";
const DECK_SET_COUNT_PRINTED_BEFORE = "2020-09-25";
const PRINTED_SET_CODE_EXCEPTIONS: Readonly<Record<string, string>> = { pw23: "PRM" };
const PARENT_CODE_SET_TYPES: ReadonlySet<string> = new Set(["token", "memorabilia", "promo"]);
const PRINTED_SIZE_SET_TYPES: ReadonlySet<string> = new Set(["expansion", "core", "masters", "draft_innovation"]);

const lower = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

function is2023Style(releasedAt: string | null | undefined): boolean {
  const date = (releasedAt ?? "").trim();
  return !date || date >= COLLECTOR_2023_FROM;
}

/** main's needsScryfallSet, for a printing off The List. */
export function mainNeedsScryfallSet(card: ScryfallCard): boolean {
  const setType = lower(card.set_type);
  const needsParent = PARENT_CODE_SET_TYPES.has(setType) && !PRINTED_SET_CODE_EXCEPTIONS[lower(card.set)];
  const needsSize =
    !is2023Style(card.released_at) && (PRINTED_SIZE_SET_TYPES.has(setType) || setType === "token" || setType === "commander");
  return needsParent || needsSize;
}

function positiveCount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function mainPrintedSize(card: ScryfallCard, set: ScryfallSet | null): number | null {
  const setType = lower(card.set_type);
  if (PRINTED_SIZE_SET_TYPES.has(setType)) return positiveCount(set?.printed_size);
  if (setType === "token") return positiveCount(set?.card_count);
  if (setType === "commander") {
    const printed = positiveCount(set?.printed_size);
    if (printed) return printed;
    const released = (card.released_at ?? "").trim();
    return released && released < DECK_SET_COUNT_PRINTED_BEFORE ? positiveCount(set?.card_count) : null;
  }
  return null;
}

function mainNumber(card: ScryfallCard, set: ScryfallSet | null): string | null {
  const number = (card.collector_number ?? "").trim();
  if (!number) return null;
  let stored = number;
  if (!is2023Style(card.released_at) && /^[0-9]+$/.test(number)) {
    const size = mainPrintedSize(card, set);
    const released = (card.released_at ?? "").trim();
    if (size && !(Number(number) > size && released >= OVERSIZE_NUMBER_ALONE_FROM)) stored = `${number}/${size}`;
  }
  return isValidCollectorNumber(stored) ? stored : null;
}

function mainSetCode(card: ScryfallCard, set: ScryfallSet | null): string | null {
  const code = lower(card.set);
  if (!code) return null;
  const parent = PARENT_CODE_SET_TYPES.has(lower(card.set_type)) ? set?.parent_set_code?.trim() : undefined;
  const normalized = normalizeSetCode(PRINTED_SET_CODE_EXCEPTIONS[code] ?? (parent || code));
  return isValidSetCode(normalized) ? normalized : null;
}

/** main's collectorFieldsFromPrinting for a printing off The List. */
export function mainCollectorFieldsOf(card: ScryfallCard, set: ScryfallSet | null | undefined): ImportedCollectorFields | undefined {
  if (mainNeedsScryfallSet(card) && !set) return undefined;
  return {
    set_code: mainSetCode(card, set ?? null),
    collector_number: mainNumber(card, set ?? null),
    lang: isCardLang(card.lang) ? card.lang : DEFAULT_CARD_LANG,
  };
}
