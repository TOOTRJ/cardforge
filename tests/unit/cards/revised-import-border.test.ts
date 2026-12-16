import { describe, expect, it } from "vitest";
import { revisedImportBorder } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { allFixturePrintings } from "../scryfall/fixture-printings";

// ---------------------------------------------------------------------------
// TODO 4.30e (owner-approved): an import in a REVISE mode (a remix, an edit)
// keeps the card's own border — its stored switch, on the frame it is the
// card's own on — but on any OTHER frame the import moves it to, never a
// white that frame draws only from ANOTHER printing (WhiteBorderSlot
// .importedOnlyFrom: the 1993 pair's white is Unlimited's, 4.30b): black
// there, as an import and a frame switch land it. Which cards it moves: a
// WHITE card that is not on the 1993 pair, whose import moves it there from
// any printing but Unlimited — nothing else (every fixture printing, below).
// A white card already on the pair keeps its white (nothing moved: the #916
// check).
// ---------------------------------------------------------------------------

const BORDERS = ["black", "white", "gold", "silver"] as const;

describe("revisedImportBorder", () => {
  it("only the 1993 pair's white is one printing's own", () => {
    const own = FRAME_TEMPLATE_VALUES.filter((template) => getFrameProfile(template).whiteBorder?.importedOnlyFrom !== undefined);
    expect(own).toEqual(["agclassic", "alphaland"]);
  });

  it("a white moved onto the 1993 pair from a printing that isn't Unlimited: black — from Unlimited: white", () => {
    for (const template of ["agclassic", "alphaland"]) {
      for (const from of ["retro", "modern", "m15", null]) {
        expect(revisedImportBorder({ border: "white", template: from }, {}, template), `${from} → ${template}`).toBe("black");
        expect(revisedImportBorder({ border: "white", template: from }, { printed_border_unlimited: true }, template), `${from} → ${template}`).toBe("white");
      }
    }
    // (…and from one of the pair onto the other: a move.)
    expect(revisedImportBorder({ border: "white", template: "agclassic" }, {}, "alphaland")).toBe("black");
  });

  it("a white card ALREADY on the frame keeps its white: nothing moved", () => {
    for (const template of ["agclassic", "alphaland"]) {
      expect(revisedImportBorder({ border: "white", template }, {}, template), template).toBe("white");
    }
  });

  it("every other border, and a white on any other frame, is kept", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const border of BORDERS) {
        if (border === "white" && (template === "agclassic" || template === "alphaland")) continue;
        for (const from of ["retro", "agclassic", null]) {
          expect(revisedImportBorder({ border, template: from }, {}, template), `${border} ${from} → ${template}`).toBe(border);
          expect(revisedImportBorder({ border, template: from }, { printed_border_unlimited: true }, template), `${border} ${from} → ${template}`).toBe(border);
        }
      }
    }
    // (No frame yet: the default frame, m15.)
    expect(revisedImportBorder({ border: "white", template: "retro" }, {}, null)).toBe("white");
  });

  it("over every fixture printing: only a white card whose import lands on the 1993 pair, from anything but Unlimited, moves — to black", () => {
    // Every combo ticked: each printing lands where its import names it.
    const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
    const moved: Record<string, number> = {};
    let printings = 0;
    let unlimitedKept = 0;
    for (const [key, card] of allFixturePrintings()) {
      printings += 1;
      const patch = finalizeImportMatch(mapScryfallToFormPatch(card), EVERY);
      const landed = patch.frame_template ?? patch.frame_match?.landOn ?? patch.frame_match?.template ?? null;
      const onPair = landed === "agclassic" || landed === "alphaland";
      const unlimited = (card.set ?? "").toLowerCase() === "2ed";
      for (const kept of BORDERS) {
        // A card on the 1997 frame (the common case 4.30e names) — and the
        // same card already on the landing, which never moves.
        expect(revisedImportBorder({ border: kept, template: landed }, patch, landed), key).toBe(kept);
        const after = revisedImportBorder({ border: kept, template: "retro" }, patch, landed);
        if (kept === "white" && onPair && unlimited) unlimitedKept += 1;
        if (after === kept) {
          // …and never kept where it should move.
          expect(kept === "white" && onPair && !unlimited, key).toBe(false);
          continue;
        }
        expect({ kept, after, frame: card.frame, unlimited }, key).toEqual({ kept: "white", after: "black", frame: "1993", unlimited: false });
        const set = (card.set ?? "").toLowerCase();
        moved[set] = (moved[set] ?? 0) + 1;
      }
    }
    expect(printings).toBeGreaterThan(4000);
    // The fixtures' 1993-frame printings but Unlimited's (copies counted):
    // Alpha, Beta, Arabian Nights, Legends and the other black-bordered sets
    // as much as Revised and the later white ones.
    expect(moved).toEqual({
      "3ed": 2,
      "4ed": 3,
      all: 2,
      arn: 1,
      chr: 1,
      ice: 6,
      itp: 9,
      lea: 7,
      leb: 6,
      leg: 2,
      ptc: 1,
      rqs: 1,
      sum: 2,
    });
    // (Unlimited's own keep the white.)
    expect(unlimitedKept).toBeGreaterThan(0);
  }, 120_000);
});
