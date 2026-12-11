import { describe, expect, it } from "vitest";
import fixture from "./fixtures/list-stamp-printings.json";
import sourceSets from "./fixtures/list-source-sets.json";
import { scryfallCardSchema, scryfallSetSchema, type ScryfallCard, type ScryfallSet } from "@/lib/scryfall/client";
import {
  COLLECTOR_2023_FROM,
  COLLECTOR_2023_STYLE_EARLY_FROM,
  collectorFieldsFromPrinting,
  collectorSetCodeOf,
  collectorStyleOfPrinting,
  listSourceOfPrinting,
  listStampOfPrinting,
  mapScryfallToFormPatch,
  needsScryfallSet,
  starOfPrinting,
} from "@/lib/scryfall/import-mapper";
import { mainListLineOf } from "./list-line-main";

// ---------------------------------------------------------------------------
// The List's collector line (TODO 4.76 follow-up). A List printing (Scryfall
// `plst`, numbered "<source code>-<source number>") is its SOURCE card
// reprinted with the stamp — and the line under it is the source's: "KHM-174"
// prints "174/285 C" over "KHM • EN" in the 2015 style, never "PLST" or its
// List date's style (read on Scryfall's scans, 2026-12-10: 50 List printings
// beside their sources and 4.76's 155-scan corner sample). So its collector fields and style are what the
// import of the source printing writes, read from the SOURCE set
// (collectorSetCodeOf). Fixtures: list-stamp-printings.json (59 List
// printings across every frame family, 4.76's) and list-source-sets.json
// (their source sets, /sets/<code>). Every expectation marked "print" was
// read off that printing's scan.
// ---------------------------------------------------------------------------

const printings = Object.values(fixture.printings).map((raw) => scryfallCardSchema.parse(raw) as ScryfallCard);
const byNumber = new Map(printings.map((card) => [card.collector_number, card]));
const printing = (number: string): ScryfallCard => {
  const card = byNumber.get(number);
  if (!card) throw new Error(`no fixture List printing ${number}`);
  return card;
};
const sets = sourceSets.sets as Record<string, unknown>;
const setFor = (card: ScryfallCard): ScryfallSet => {
  const code = collectorSetCodeOf(card);
  if (!code || !sets[code]) throw new Error(`no source set for ${card.collector_number}`);
  return scryfallSetSchema.parse(sets[code]);
};

describe("listSourceOfPrinting — the source a List number names", () => {
  it.each([
    ["KHM-174", "khm", "174"],
    ["TAFR-1", "tafr", "1"],
    ["M19-185j", "m19", "185j"],
    ["JUD-78†", "jud", "78†"],
    ["SLX-18", "slx", "18"],
  ])("%s → %s #%s", (number, set, collector) => {
    expect(listSourceOfPrinting({ set: "plst", collector_number: number })).toEqual({ set, collector_number: collector });
  });

  it("names none for a printing off The List, or a List number with no source in it", () => {
    expect(listSourceOfPrinting({ set: "khm", collector_number: "174" })).toBeNull();
    expect(listSourceOfPrinting({ set: "plst", collector_number: "174" })).toBeNull();
    expect(listSourceOfPrinting({ set: "plst", collector_number: "" })).toBeNull();
  });

  it("every fixture List printing names its source, and the fixture holds its set", () => {
    expect(printings).toHaveLength(59);
    for (const card of printings) {
      expect(listStampOfPrinting(card), card.collector_number ?? "").toBe(true);
      const source = listSourceOfPrinting(card);
      expect(source, card.collector_number ?? "").not.toBeNull();
      expect(collectorSetCodeOf(card)).toBe(source!.set);
      expect(sets[source!.set], card.collector_number ?? "").toBeDefined();
    }
  });
});

describe("collectorSetCodeOf — the one set an import fetches for the line", () => {
  it("a List printing's SOURCE set, always (never plst)", () => {
    const card = printing("KHM-266");
    expect(needsScryfallSet(card)).toBe(true);
    expect(collectorSetCodeOf(card)).toBe("khm");
    // …a 2023+ List date too, whose own set main never fetched.
    expect(collectorSetCodeOf(printing("SOS-88"))).toBe("sos");
  });

  it("none for a List number that names no source — the import fills nothing", () => {
    const card = { ...printing("GRN-1"), collector_number: "1" };
    expect(collectorSetCodeOf(card)).toBeNull();
    expect(collectorFieldsFromPrinting(card, scryfallSetSchema.parse(sets.grn))).toBeUndefined();
  });

  it("any other printing: its own set, where needsScryfallSet asks for it", () => {
    const khm = { ...printing("KHM-266"), set: "khm", collector_number: "266", set_type: "expansion", released_at: "2021-02-05" };
    expect(collectorSetCodeOf(khm)).toBe("khm");
    const fdn = { ...khm, set: "fdn", collector_number: "16", released_at: "2024-11-15" };
    expect(collectorSetCodeOf(fdn)).toBeNull();
  });
});

describe("a List printing's collector line is its SOURCE's", () => {
  it.each([
    // [List number, set code, stored number, style, what the print shows]
    ["GRN-1", "GRN", "1/259", "2015", "print: 001/259 C · GRN • EN"],
    ["DOM-12", "DOM", "12/269", "2015", "print: 012/269 U · DOM • EN"],
    ["HOU-150", "HOU", "150/199", "2015", "print: 150/199 U · HOU • EN"],
    ["AKH-3", "AKH", "3/269", "2015", "print: 003/269 C · AKH • EN (2020 List date)"],
    ["MH1-220", "MH1", "220/254", "2015", "print: 220/254 C · MH1 • EN"],
    ["AFR-248", "AFR", "248/281", "2015", "print: 248/281 C · AFR • EN"],
    ["THB-264", "THB", "264", "2015", "print: 264 U · THB • EN (a showcase past the size: alone)"],
    ["AFR-343", "AFR", "343", "2015", "print: 343 U · AFR • EN"],
    ["ZNR-16", "ZNR", "16/280", "2015", "print: 016/280 R · ZNR • EN — on a 2024 List card, the source's 2015 style"],
    ["XLN-22", "XLN", "22/279", "2015", "print: 022/279 R · XLN • EN — a 2023-05 List card"],
    ["ORI-23", "ORI", "23/272", "2015", "print: 023/272 M · ORI • EN"],
    ["IKO-47", "IKO", "47/274", "2015", "print: 047/274 C · IKO • EN"],
    ["C15-70", "C15", "70/342", "2015", "a pre-ZNC commander deck: the whole deck set's count (C15-43 prints 043/342)"],
    ["TSTX-8", "STX", "8/9", "2015", "print: 008/009 E · STX • EN — a token set prints its parent"],
    // The printed set size of the 4.9a follow-up, through the source: a
    // pinned expansion size, a token set's printed_size and a duel deck's
    // static size (each read off the List printing's own scan).
    ["ELD-21", "ELD", "21/269", "2015", "print: 021/269 C · ELD • EN — ELD's 269, pinned (Scryfall holds no printed size)"],
    ["TAFR-1", "AFR", "1/19", "2015", "print: 001/019 T · AFR • EN — the token set's printed_size, not its 22 cards"],
    ["DD1-26", "DD1", "26/62", "off", "print: … Wizards of the Coast, Inc. 26/62 — a 2003-frame duel deck"],
    ["DDD-2", "DDD", "2/63", "off", "print: … Wizards of the Coast LLC 2/63"],
    ["SOS-88", "SOS", "88", "2023", "a 2026 source: the 2023 style (MOM-13 prints U 0013 · MOM • EN)"],
    ["EOE-101", "EOE", "101", "2023", "a 2025 source: the 2023 style"],
    ["DSK-3", "DSK", "3", "2023", "a 2024 source: the 2023 style"],
    ["APC-24", "APC", "24/143", "off", "the 1997 frame prints no line: the source's fields, no style"],
    ["CMD-102", "CMD", "102/318", "off", "the 2003 frame: the same"],
    ["FUT-167", "FUT", "167/180", "off", "Future Sight: the same"],
  ] as const)("%s → %s · %s · %s (%s)", (number, setCode, stored, style, _why) => {
    void _why;
    const card = printing(number);
    const set = setFor(card);
    expect(collectorFieldsFromPrinting(card, set)).toEqual({ set_code: setCode, collector_number: stored, lang: card.lang });
    expect(collectorStyleOfPrinting(card, set)).toBe(style);
    const patch = mapScryfallToFormPatch(card, { set });
    expect(patch.collector).toEqual({ set_code: setCode, collector_number: stored, lang: card.lang });
    expect(patch.printed_collector).toBe(style);
  });

  it("never PLST, never the List number, on any fixture List printing", () => {
    for (const card of printings) {
      const fields = collectorFieldsFromPrinting(card, setFor(card))!;
      expect(fields.set_code, card.collector_number ?? "").not.toBe("PLST");
      expect(fields.collector_number ?? "", card.collector_number ?? "").not.toContain("-");
    }
  });

  it("the style is the SOURCE's date, not the List printing's: the List cards from 2023-03-26 on that reprint an older card print the 2015 style", () => {
    const moved = printings.filter(
      (card) => card.frame === "2015" && (card.released_at ?? "") >= COLLECTOR_2023_FROM && collectorStyleOfPrinting(card, setFor(card)) === "2015",
    );
    expect(moved.map((card) => card.collector_number).sort()).toEqual(
      ["BRO-79", "GRN-224", "IKO-47", "KHM-224", "KHM-266", "KHM-50", "ORI-23", "TAFR-1", "TGRN-1", "XLN-22", "ZNR-16", "ZNR-30", "TSTX-8"].sort(),
    );
    // main drew every one of them in the 2023 style.
    for (const card of moved) expect(mainListLineOf(card).printed_collector, card.collector_number ?? "").toBe("2023");
  });

  it("keeps the List printing's own language and ★ (its finishes)", () => {
    const card = { ...printing("GRN-1"), lang: "es" };
    expect(collectorFieldsFromPrinting(card, setFor(card))?.lang).toBe("es");
    expect(starOfPrinting({ finishes: ["foil"] })).toBe(true);
    const foil = { ...printing("ZNR-16"), finishes: ["foil"] };
    expect(mapScryfallToFormPatch(foil, { set: setFor(foil) }).printed_star).toBe(true);
    expect(mapScryfallToFormPatch(printing("ZNR-16"), { set: setFor(printing("ZNR-16")) }).printed_star).toBeUndefined();
  });

  it("reads only the SOURCE's set: plst's own set object (a caller's old habit) fills nothing", () => {
    const plst = scryfallSetSchema.parse({ code: "plst", name: "The List", set_type: "masters", released_at: "2020-09-26", card_count: 5739 });
    const card = printing("KHM-266");
    expect(collectorFieldsFromPrinting(card, plst)).toBeUndefined();
    expect(mapScryfallToFormPatch(card, { set: plst }).collector).toBeUndefined();
  });
});

describe("without the source's set (Scryfall didn't answer, or a caller that fetches none)", () => {
  it("fills no collector fields — never PLST, never a guessed size", () => {
    for (const card of printings) {
      expect(collectorFieldsFromPrinting(card, undefined), card.collector_number ?? "").toBeUndefined();
      expect(mapScryfallToFormPatch(card).collector, card.collector_number ?? "").toBeUndefined();
    }
  });

  it("names the style only where the List printing's own date settles it: before the first 2023-style product, the 2015 style; old frames off; else none", () => {
    for (const card of printings) {
      const style = collectorStyleOfPrinting(card);
      if (card.frame !== "2015") expect(style, card.collector_number ?? "").toBe("off");
      else if ((card.released_at ?? "") < COLLECTOR_2023_STYLE_EARLY_FROM) expect(style, card.collector_number ?? "").toBe("2015");
      else expect(style, card.collector_number ?? "").toBeUndefined();
      // …and it never contradicts the style the source's set gives.
      if (style !== undefined) expect(collectorStyleOfPrinting(card, setFor(card)), card.collector_number ?? "").toBe(style);
    }
    const patch = mapScryfallToFormPatch(printing("SOS-88"));
    expect("printed_collector" in patch && patch.printed_collector === undefined).toBe(true);
  });
});

describe("every other printing is untouched", () => {
  it("a printing off The List keeps its own set, number and date's style", () => {
    const khm = { ...printing("KHM-266"), set: "khm", collector_number: "266", set_type: "expansion", released_at: "2021-02-05" };
    const set = scryfallSetSchema.parse(sets.khm);
    // KHM prints its main run's 285 (KHM #1 "001/285"), pinned since the
    // TODO 4.9a follow-up — main stored "266" (Scryfall holds no size).
    expect(collectorFieldsFromPrinting(khm, set)).toEqual({ set_code: "KHM", collector_number: "266/285", lang: "en" });
    expect(collectorStyleOfPrinting(khm)).toBe("2015");
    expect(collectorStyleOfPrinting(khm, set)).toBe("2015");
  });
});
