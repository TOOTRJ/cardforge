import { describe, expect, it } from "vitest";
import { scryfallCardSchema, scryfallSetSchema, type ScryfallCard, type ScryfallSet } from "@/lib/scryfall/client";
import {
  BOX_SET_PRINTED_SIZES,
  CARD_COUNT_SET_TYPES,
  PRINTED_SET_SIZES,
  collectorFieldsFromPrinting,
  collectorSetCodeOf,
  listStampOfPrinting,
  mapScryfallToFormPatch,
  needsScryfallSet,
} from "@/lib/scryfall/import-mapper";
import { COLLECTOR_SIZE_SCANS, COLLECTOR_SIZE_SETS, type CollectorSizeFamily } from "./fixtures/collector-size-printings";
import { mainCollectorFieldsOf, mainNeedsScryfallSet } from "./collector-size-main";
import { allFixturePrintings } from "./fixture-printings";

// ---------------------------------------------------------------------------
// The collector line's printed set size on import (the TODO 4.9a follow-up,
// owner 2026-12-10: "add the sizes, verified on scans per set type"). 4.9a
// stored the number alone where Scryfall holds no printed size (ELD prints
// "021/269"), for the box-type products (DDP #3 prints "003/080") and a
// token set's `card_count` where it prints its `printed_size` (TAFR #1
// prints "001/019" of 22 cards). Every expectation here is the stored form
// of what the printing's scan PRINTS (fixtures/collector-size-printings.ts:
// 425 scans, #1 and the last card of every set of the families, read
// 2026-12-10); collector-size-main.ts is main's rule, frozen, so each family
// shows what moved.
// ---------------------------------------------------------------------------

const scans = COLLECTOR_SIZE_SCANS.map((scan) => ({ ...scan, card: scryfallCardSchema.parse(scan.card) as ScryfallCard }));
const setOf = (card: ScryfallCard): ScryfallSet => {
  const set = COLLECTOR_SIZE_SETS[(card.set ?? "").toLowerCase()];
  if (!set) throw new Error(`no fixture set for ${card.set}`);
  return scryfallSetSchema.parse(set);
};
const keyOf = (card: ScryfallCard) => `${card.set}-${card.collector_number}`;

/** The number as the collector field stores it, from what the card prints:
 *  "003/080" → "3/80", "1/62" → "1/62", "270" → "270", and a 2023-style
 *  "T 0001" → "1" (the style prints no size). */
function storedFormOf(printed: string): string {
  const style2023 = /^[A-Z] (\d{4})$/.exec(printed);
  if (style2023) return String(Number(style2023[1]));
  const [number, size] = printed.split("/");
  return size === undefined ? String(Number(number)) : `${Number(number)}/${Number(size)}`;
}

const FAMILIES: readonly CollectorSizeFamily[] = [
  "expansion",
  "duel_deck",
  "box",
  "planechase_archenemy",
  "spellbook",
  "from_the_vault",
  "premium_arsenal",
  "token",
];

describe("the collector number an import stores is the one each scan prints", () => {
  it.each(FAMILIES)("%s: every scanned printing, and some moved from main", (family) => {
    const ofFamily = scans.filter((scan) => scan.family === family);
    expect(ofFamily.length).toBeGreaterThan(5);
    const wrong: string[] = [];
    const moved: string[] = [];
    for (const { card, printed } of ofFamily) {
      const set = setOf(card);
      const stored = collectorFieldsFromPrinting(card, set)?.collector_number;
      if (stored !== storedFormOf(printed)) wrong.push(`${keyOf(card)}: stores ${String(stored)}, prints ${printed}`);
      if (mainCollectorFieldsOf(card, set)?.collector_number !== stored) moved.push(keyOf(card));
    }
    expect(wrong).toEqual([]);
    // Without the follow-up, each family stored another number for some of
    // its scans (main's rule, collector-size-main.ts).
    expect(moved.length).toBeGreaterThan(0);
  });

  it("how many of the 425 scans main stored another number for, by family", () => {
    const moved = Object.fromEntries(FAMILIES.map((family) => [family, 0]));
    for (const { family, card } of scans) {
      const set = setOf(card);
      if (mainCollectorFieldsOf(card, set)?.collector_number !== collectorFieldsFromPrinting(card, set)?.collector_number) moved[family] += 1;
    }
    expect(scans).toHaveLength(425);
    expect(moved).toEqual({
      // The pinned sizes' main runs (of 72: the numbers past a run print
      // alone either way, and DBL / SLX print no size at all).
      expansion: 32,
      duel_deck: 54, // every one (main: the number alone)
      box: 23, // of 25: SLU and SLD print the number alone, as main stores it
      planechase_archenemy: 12,
      spellbook: 7,
      from_the_vault: 23,
      premium_arsenal: 12,
      // Of 220: the pinned token sets (a count that is not the printed size,
      // or no size printed) and the 2020–22 sets with a printed_size; the
      // other 137 print their card_count, as main stores it.
      token: 83,
    });
  });

  it("the stored code stays the printing's own (or its parent's for a token set)", () => {
    const code = (key: string) => {
      const scan = scans.find(({ card }) => keyOf(card) === key)!;
      return collectorFieldsFromPrinting(scan.card, setOf(scan.card))?.set_code;
    };
    expect(code("ddp-40")).toBe("DDP");
    expect(code("gk1-63")).toBe("GK1");
    expect(code("v16-16")).toBe("V16");
    expect(code("tafr-1")).toBe("AFR");
    expect(code("tevg-1")).toBe("EVG");
  });
});

describe("PRINTED_SET_SIZES — the sizes pinned from the scans", () => {
  it("every pin is read on a scan of its set, and is what that scan prints", () => {
    for (const [code, size] of Object.entries(PRINTED_SET_SIZES)) {
      const read = scans.filter(({ card }) => card.set === code);
      expect(read.length, code).toBeGreaterThan(0);
      for (const { card, printed } of read) {
        const printedSize = storedFormOf(printed).split("/")[1];
        // A pinned size: every scan of the run prints it (a number past it
        // prints alone from ELD on); a pinned "alone": no scan prints one.
        if (size === null) expect(printedSize, keyOf(card)).toBeUndefined();
        else if (printedSize !== undefined) expect(Number(printedSize), keyOf(card)).toBe(size);
        else expect(Number(card.collector_number) > size, keyOf(card)).toBe(true);
      }
    }
  });

  it("no pin repeats what the set-type rule reads from Scryfall's set (each one corrects it)", () => {
    for (const [code, size] of Object.entries(PRINTED_SET_SIZES)) {
      const set = scryfallSetSchema.parse(COLLECTOR_SIZE_SETS[code]);
      const ruleReads = set.set_type === "token" ? (set.printed_size ?? set.card_count ?? null) : (set.printed_size ?? null);
      expect(["expansion", "core", "masters", "draft_innovation", "token"], code).toContain(set.set_type);
      expect(ruleReads, code).not.toBe(size);
    }
  });

  it("is keyed by Scryfall's lower-case code, and names no box-type set (those are BOX_SET_PRINTED_SIZES)", () => {
    for (const code of Object.keys(PRINTED_SET_SIZES)) {
      expect(code).toMatch(/^[a-z0-9]{2,6}$/);
      expect(Object.keys(BOX_SET_PRINTED_SIZES), code).not.toContain(code);
    }
  });
});

describe("BOX_SET_PRINTED_SIZES — the box-type products' sizes, static", () => {
  /** Sets the table lists with no scan of their own in the fixture: TD2 is
   *  Magic Online's duel deck, read on its List reprints (TD2-62 prints
   *  "62/88", TD2-69 "069/088"). */
  const READ_ELSEWHERE: Record<string, string> = { td2: "62/88" };

  it("every size is read on a scan of its set (TD2 on its List reprints), and is what it prints", () => {
    for (const [code, size] of Object.entries(BOX_SET_PRINTED_SIZES)) {
      const set = scryfallSetSchema.parse(COLLECTOR_SIZE_SETS[code]);
      expect([...CARD_COUNT_SET_TYPES, "box"], code).toContain(set.set_type);
      if (size === null) {
        // The number alone: only the oversized planes and schemes, the sets
        // with a parent.
        expect(set.parent_set_code, code).toBeTruthy();
        continue;
      }
      if (READ_ELSEWHERE[code]) {
        expect(Number(READ_ELSEWHERE[code].split("/")[1]), code).toBe(size);
        continue;
      }
      const read = scans.filter(({ card }) => card.set === code);
      expect(read.length, code).toBeGreaterThan(0);
      for (const { card, printed } of read) expect(Number(storedFormOf(printed).split("/")[1]), keyOf(card)).toBe(size);
    }
  });

  it("where it differs from Scryfall's card_count, the count holds cards outside the printed run (or one short)", () => {
    const differ = Object.entries(BOX_SET_PRINTED_SIZES)
      .filter(([code, size]) => size !== null && size !== scryfallSetSchema.parse(COLLECTOR_SIZE_SETS[code]).card_count)
      .map(([code, size]) => `${code} ${size} (count ${scryfallSetSchema.parse(COLLECTOR_SIZE_SETS[code]).card_count})`);
    expect(differ).toEqual(["dd2 62 (count 64)", "gs1 40 (count 41)", "v17 15 (count 16)", "cc2 8 (count 9)", "e02 47 (count 48)", "gn3 136 (count 135)"]);
  });

  it("a tabled printing stores the same with the live set, a set Scryfall couldn't answer, and none", () => {
    const tabled = scans.filter(({ card }) => Object.prototype.hasOwnProperty.call(BOX_SET_PRINTED_SIZES, card.set ?? ""));
    expect(tabled.length).toBeGreaterThan(100);
    for (const { card, printed } of tabled) {
      expect(needsScryfallSet(card), keyOf(card)).toBe(false);
      expect(collectorSetCodeOf(card), keyOf(card)).toBeNull();
      const live = collectorFieldsFromPrinting(card, setOf(card));
      expect(live?.collector_number, keyOf(card)).toBe(storedFormOf(printed));
      expect(collectorFieldsFromPrinting(card, null), keyOf(card)).toEqual(live);
      expect(collectorFieldsFromPrinting(card, undefined), keyOf(card)).toEqual(live);
    }
  });
});

describe("which printings read a set, and which keep the number alone", () => {
  const scan = (key: string) => scans.find(({ card }) => keyOf(card) === key)!.card;

  it("a 2015-era box-type printing the table lists needs no set call; Secret Lair neither", () => {
    for (const key of ["ddp-1", "dd1-1", "gk1-1", "gn3-1", "e02-1", "pca-1", "hop-1", "e01-1", "ss1-1", "v14-1", "drb-1", "h09-1", "cc1-1", "cm1-1"]) {
      expect(needsScryfallSet(scan(key)), key).toBe(false);
      expect(collectorSetCodeOf(scan(key)), key).toBeNull();
    }
    // Secret Lair (a box set too) and its Ultimate Edition print the number
    // alone, as before: no call.
    expect(needsScryfallSet(scan("slu-1"))).toBe(false);
    expect(needsScryfallSet(scan("sld-1458"))).toBe(false);
    expect(collectorFieldsFromPrinting(scan("slu-1"), null)).toEqual({ set_code: "SLU", collector_number: "1", lang: "en" });
  });

  it("a box-type product the table doesn't list reads its live set's count — and without it fills nothing", () => {
    // A duel deck Scryfall might add (none since 2018): the type's rule.
    const future = { ...scan("ddp-40"), set: "ddz", set_name: "Duel Decks: Future" };
    const ddz: ScryfallSet = { code: "ddz", set_type: "duel_deck", released_at: "2015-08-28", card_count: 70 };
    expect(needsScryfallSet(future)).toBe(true);
    expect(collectorSetCodeOf(future)).toBe("ddz");
    expect(collectorFieldsFromPrinting(future, ddz)?.collector_number).toBe("40/70");
    expect(collectorFieldsFromPrinting(future, null)).toBeUndefined();
    expect(mapScryfallToFormPatch(future).collector).toBeUndefined();
    // …and a future box set prints the number alone, as Secret Lair: no call.
    const box = { ...future, set: "zzb", set_type: "box" };
    expect(needsScryfallSet(box)).toBe(false);
    expect(collectorFieldsFromPrinting(box, null)?.collector_number).toBe("40");
  });

  it("a pinned set still asks for its set as its type does; a 2023-era printing never does", () => {
    expect(needsScryfallSet(scan("eld-21"))).toBe(true);
    expect(needsScryfallSet(scan("tafr-1"))).toBe(true);
    expect(collectorFieldsFromPrinting(scan("eld-21"), null)).toBeUndefined();
    const later = { ...scan("ddp-40"), released_at: "2023-03-26" };
    expect(needsScryfallSet(later)).toBe(false);
    expect(collectorFieldsFromPrinting(later, null)?.collector_number).toBe("40");
    expect(collectorFieldsFromPrinting({ ...scan("eld-21"), released_at: "2023-03-26" }, null)?.collector_number).toBe("21");
  });

  it("a Planechase or Archenemy set with a parent is its oversized planes or schemes: the number alone, as before", () => {
    // OPCA #43 prints "043/086 PCA" (the parent's code), OHOP #1 "1/40":
    // left as main stores them (set code and number alone) — a gap of its own.
    const plane = { ...scan("pca-78"), set: "opca", collector_number: "43", layout: "planar", type_line: "Plane — Mongseng" };
    const opca = scryfallSetSchema.parse(COLLECTOR_SIZE_SETS.opca);
    for (const set of [opca, null, undefined]) {
      expect(collectorFieldsFromPrinting(plane, set)).toEqual({ set_code: "OPCA", collector_number: "43", lang: "en" });
    }
    // An untabled oversized set reads the same off its live set (the parent).
    const untabled = { ...plane, set: "ozzz" };
    expect(collectorFieldsFromPrinting(untabled, { ...opca, code: "ozzz" })?.collector_number).toBe("43");
  });

  it("a token set: printed_size where Scryfall holds one, else card_count — the pins aside", () => {
    // TAFR: 22 cards, printed_size 19 — #1 prints 001/019, #22 prints 022.
    expect(collectorFieldsFromPrinting(scan("tafr-1"), setOf(scan("tafr-1")))?.collector_number).toBe("1/19");
    expect(collectorFieldsFromPrinting(scan("tafr-22"), setOf(scan("tafr-22")))?.collector_number).toBe("22");
    expect(mainCollectorFieldsOf(scan("tafr-1"), setOf(scan("tafr-1")))?.collector_number).toBe("1/22");
    // TDOM: no printed_size — its card_count, as before (001/016).
    expect(collectorFieldsFromPrinting(scan("tdom-1"), setOf(scan("tdom-1")))?.collector_number).toBe("1/16");
  });
});

describe("what moves over every fixture printing (the recordings' printings)", () => {
  const printings = [...allFixturePrintings().entries()].filter(([, card]) => !listStampOfPrinting(card));

  it("mapped with NO set (as the recordings map): only the 2015-era box-type printings, whose size is static", () => {
    const moved = printings
      .filter(([, card]) => JSON.stringify(collectorFieldsFromPrinting(card, undefined)) !== JSON.stringify(mainCollectorFieldsOf(card, undefined)))
      .map(([, card]) => card);
    for (const card of moved) {
      // The table's size, with no call (main and the branch alike need none).
      expect(Object.keys(BOX_SET_PRINTED_SIZES), keyOf(card)).toContain(card.set);
      expect(needsScryfallSet(card) || mainNeedsScryfallSet(card), keyOf(card)).toBe(false);
      expect(collectorFieldsFromPrinting(card, undefined)?.collector_number, keyOf(card)).toMatch(/^\d+\/\d+$/);
    }
    const byType: Record<string, number> = {};
    for (const card of moved) byType[card.set_type ?? ""] = (byType[card.set_type ?? ""] ?? 0) + 1;
    // The same printings as with their set, below (GS1's "T1", not a
    // number, and CC2's #9, past the size, store as main did).
    expect(byType).toEqual({ duel_deck: 12, from_the_vault: 4, spellbook: 3, box: 2 });
  });

  it("mapped with their set (as an import does): only the families above, every moved number in the run's size", () => {
    const moved: Record<string, number> = {};
    let read = 0;
    for (const [, card] of printings) {
      const raw = COLLECTOR_SIZE_SETS[(card.set ?? "").toLowerCase()];
      if (!raw) continue;
      read += 1;
      const set = scryfallSetSchema.parse(raw);
      const now = collectorFieldsFromPrinting(card, set);
      const before = mainCollectorFieldsOf(card, set);
      if (JSON.stringify(now) === JSON.stringify(before)) continue;
      // Only the number moves, never the code or the language.
      expect({ ...now, collector_number: null }, keyOf(card)).toEqual({ ...before, collector_number: null });
      moved[card.set_type ?? ""] = (moved[card.set_type ?? ""] ?? 0) + 1;
    }
    expect(read).toBeGreaterThan(300);
    // (token: 62, and the 5 TAFR / TCLB printings of TODO 4.86 PR 3's
    // dungeon-printings.json — TAFR #20–22 past its printed 19, TCLB's 20.)
    expect(moved).toEqual({ expansion: 51, masters: 5, core: 1, draft_innovation: 1, duel_deck: 12, box: 2, spellbook: 3, from_the_vault: 4, token: 67 });
  });
});
