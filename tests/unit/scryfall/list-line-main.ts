// ---------------------------------------------------------------------------
// The List's collector line as origin/main imported it BEFORE the TODO 4.76
// follow-up (lib/scryfall/import-mapper.ts listSourceOf): a `plst` printing
// was read as a printing of its own — the set code "PLST", its List number
// ("KHM-174") and the style of its List date — where the follow-up reads its
// SOURCE's line. The tests that hold every fixture printing's outcome to a
// recording made on origin/main (the "*-main" fixtures, recorded without a
// set object, as they map) map through `mapScryfallToFormPatchAsMainListLine`:
// the branch's patch with a List printing's two collector keys put back to
// main's, so everything downstream — the landing, the anatomy, the remix and
// the plans — is held to main's as before. What the follow-up changes is
// list-collector-line.test.ts's to hold, and only a plst printing moves.
//
// The collector line's printed set size (the TODO 4.9a follow-up) moves the
// collector FIELDS of printings off The List too (a box-type product now
// needs its set; a size Scryfall lacks is pinned): the same helper puts
// every other printing's `collector` back to main's (collector-size-main.ts,
// main's rule frozen), and collector-set-size.test.ts holds what moves.
// ---------------------------------------------------------------------------

import {
  COLLECTOR_2023_FROM,
  listStampOfPrinting,
  mapScryfallToFormPatch,
  type ScryfallImportPatch,
} from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { isValidCollectorNumber, isValidSetCode, normalizeSetCode } from "@/lib/cards/collector-fields";
import { DEFAULT_CARD_LANG, isCardLang } from "@/lib/cards/collector-fields";
import { mainCollectorFieldsOf } from "./collector-size-main";

/** main's collector keys for a List printing mapped with NO set object:
 *  `plst` is a "masters" set, so a List printing dated before
 *  COLLECTOR_2023_FROM needed its (size-less) set and got no fields; a later
 *  one got "PLST" and its List number as stored; the style was its List
 *  date's (the 2015 frame), "off" on any other frame. */
export function mainListLineOf(card: ScryfallCard): Pick<ScryfallImportPatch, "collector" | "printed_collector"> {
  const released = (card.released_at ?? "").trim();
  const recent = !released || released >= COLLECTOR_2023_FROM;
  const number = (card.collector_number ?? "").trim();
  const code = normalizeSetCode("plst");
  const collector = recent
    ? {
        set_code: isValidSetCode(code) ? code : null,
        collector_number: number && isValidCollectorNumber(number) ? number : null,
        lang: isCardLang(card.lang) ? card.lang : DEFAULT_CARD_LANG,
      }
    : undefined;
  const style = (card.frame ?? "").trim() !== "2015" ? "off" : recent ? "2023" : "2015";
  return { collector, printed_collector: style };
}

/** mapScryfallToFormPatch with a List printing's collector keys as main
 *  wrote them (mainListLineOf), and every other printing's collector fields
 *  as main wrote them (mainCollectorFieldsOf: the printed set size's
 *  follow-up moves them); every other key untouched. */
export function mapScryfallToFormPatchAsMainListLine(
  card: ScryfallCard,
  options?: Parameters<typeof mapScryfallToFormPatch>[1],
): ScryfallImportPatch {
  const patch = mapScryfallToFormPatch(card, options);
  if (!listStampOfPrinting(card)) {
    const main = mainCollectorFieldsOf(card, options?.set);
    if (JSON.stringify(main) === JSON.stringify(patch.collector)) return patch;
    return Object.fromEntries(Object.entries(patch).map(([key, value]) => (key === "collector" ? [key, main] : [key, value]))) as ScryfallImportPatch;
  }
  const main = mainListLineOf(card);
  // In place, key order kept: some of those tests compare JSON strings.
  return Object.fromEntries(
    Object.entries(patch).map(([key, value]) =>
      key === "collector" ? [key, main.collector] : key === "printed_collector" ? [key, main.printed_collector] : [key, value],
    ),
  ) as ScryfallImportPatch;
}
