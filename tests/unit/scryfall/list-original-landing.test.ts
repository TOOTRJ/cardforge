import { describe, expect, it } from "vitest";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { RETRO_ORIGINAL_SETS, listSourceOf } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall } from "@/lib/scryfall/import-mapper";

// The List (`plst`) reprints older cards as they were printed, numbered after
// the printing they copy ("TMP-280") and dated 2019 → 2026. The 1997 frame's
// two date-only gaps read those dates: a copy of an ORIGINAL (1996–2003)
// landed `nearest` as a "timeshifted" card (dated 2019–20) or a "2021+
// reprint" (dated 2021 on) — 738 printings, all of them the originals' look
// (TODO 4.10e research, 2026-12-05). A copy of an original now lands like the
// original; a copy of a timeshifted card (TSB-…) names the timeshifted gap
// whatever its date; every other copy is read as before.

const listCopy = (collector_number: string, released_at: string, over: Partial<ScryfallCard> = {}) =>
  ({
    id: "5f2e8c34-7d1b-4e8f-9a7c-2b6d1e4f3a90",
    name: "Probe",
    set: "plst",
    set_type: "masters",
    collector_number,
    released_at,
    frame: "1997",
    border_color: "black",
    type_line: "Creature — Elf",
    mana_cost: "{G}",
    colors: ["G"],
    ...over,
  }) as ScryfallCard;

describe("listSourceOf — the set a List printing copies", () => {
  it("reads the code before the dash, on The List alone", () => {
    expect(listSourceOf("plst", "TMP-280")).toBe("TMP");
    expect(listSourceOf("PLST", " ugl-84 ")).toBe("UGL");
    expect(listSourceOf("plst", "TSB-119")).toBe("TSB");
    expect(listSourceOf("plst", "280")).toBeNull();
    expect(listSourceOf("tmp", "TMP-280")).toBeNull();
  });

  it("the originals' sets: Mirage 1996 → Scourge 2003, never a later redrawing or reprint", () => {
    for (const code of ["MIR", "TMP", "USG", "INV", "ODY", "ONS", "LGN", "SCG", "7ED", "P02", "UGL"]) expect(RETRO_ORIGINAL_SETS, code).toContain(code);
    for (const code of ["TSB", "TSR", "MH2", "DMR", "BRC", "H2R", "ME4", "LEA", "8ED"]) expect(RETRO_ORIGINAL_SETS, code).not.toContain(code);
  });
});

describe("imports — a List copy of an ORIGINAL 1997-frame card lands like the original", () => {
  it("exact on the retro family, whatever the copy's date", () => {
    for (const [collector, released] of [
      ["TMP-280", "2019-11-07"], // dated 2019: read as a timeshifted card before
      ["PLS-9", "2020-09-01"],
      ["APC-24", "2021-02-05"], // dated 2021+: read as a lighter reprint before
      ["USG-58", "2024-08-02"],
    ] as const) {
      expect(frameMatchFromScryfall(listCopy(collector, released)), collector).toMatchObject({ status: "exact", template: "retro", signature: "era/1997" });
    }
    expect(frameMatchFromScryfall(listCopy("ODY-323", "2024-08-02", { type_line: "Land", mana_cost: "", colors: [] }))).toMatchObject({
      status: "exact",
      template: "retroland",
      signature: "era/1997",
    });
  });

  it("every other gap still holds: a tombstone copy is the marks gap's, a silver-bordered one the border's", () => {
    expect(frameMatchFromScryfall(listCopy("ODY-233", "2024-08-02", { frame_effects: ["tombstone"] }))).toMatchObject({
      status: "nearest",
      template: "retro",
      gaps: ["marks"],
    });
    expect(frameMatchFromScryfall(listCopy("TMP-280", "2024-08-02", { border_color: "silver" }))).toMatchObject({
      status: "nearest",
      gaps: ["border"],
    });
    // (A gold border is drawn on this frame since TODO 4.69: no gap.)
    expect(frameMatchFromScryfall(listCopy("TMP-280", "2024-08-02", { border_color: "gold" }))).toMatchObject({ status: "exact", template: "retro" });
  });
});

describe("imports — every other List copy on the 1997 frame", () => {
  it("a copy of a Time Spiral timeshifted card is the timeshifted gap's, whatever its date", () => {
    for (const released of ["2019-11-07", "2024-08-02"]) {
      expect(frameMatchFromScryfall(listCopy("TSB-119", released, { type_line: "Land", mana_cost: "", colors: [] })), released).toMatchObject({
        status: "nearest",
        template: "retroland",
        signature: "era/1997+timeshifted-frame",
        gaps: ["timeshifted-frame"],
      });
    }
  });

  it("…but, as every date gap, never a copy with no date or one dated before Time Spiral (main's exact)", () => {
    const land = { type_line: "Land", mana_cost: "", colors: [] };
    expect(frameMatchFromScryfall(listCopy("TSB-119", "", land))).toMatchObject({ status: "exact", template: "retroland", signature: "era/1997" });
    const undated = { ...listCopy("TSB-119", "2019-11-07", land) } as Partial<ScryfallCard>;
    delete undated.released_at;
    expect(frameMatchFromScryfall(undated as ScryfallCard)).toMatchObject({ status: "exact", signature: "era/1997" });
    expect(frameMatchFromScryfall(listCopy("TSB-119", "2005-12-31", land))).toMatchObject({ status: "exact", signature: "era/1997" });
  });

  it("a copy of a 2021+ reprint, or of a source the originals' list doesn't name, reads as before", () => {
    expect(frameMatchFromScryfall(listCopy("TSR-392", "2021-07-23"))).toMatchObject({ status: "nearest", gaps: ["reprint-colours"] });
    expect(frameMatchFromScryfall(listCopy("ME4-12", "2024-08-02"))).toMatchObject({ status: "nearest", gaps: ["reprint-colours"] });
    expect(frameMatchFromScryfall(listCopy("ME2-5", "2020-09-01"))).toMatchObject({ status: "nearest", gaps: ["timeshifted-frame"] });
  });

  it("outside The List nothing moved: a 2006–20 printing is timeshifted, a 2021+ one a reprint", () => {
    const printing = (set: string, collector_number: string, released_at: string) =>
      ({ ...listCopy(collector_number, released_at), set, set_type: "expansion" }) as ScryfallCard;
    expect(frameMatchFromScryfall(printing("tsb", "1", "2006-10-06")).gaps).toEqual(["timeshifted-frame"]);
    expect(frameMatchFromScryfall(printing("tsr", "290", "2021-03-19")).gaps).toEqual(["reprint-colours"]);
    // A set code shaped like a List number outside The List is no List copy.
    expect(frameMatchFromScryfall(printing("tsr", "TMP-280", "2021-03-19")).gaps).toEqual(["reprint-colours"]);
    expect(frameMatchFromScryfall(printing("tmp", "280", "1997-10-14"))).toMatchObject({ status: "exact", template: "retro" });
  });
});
