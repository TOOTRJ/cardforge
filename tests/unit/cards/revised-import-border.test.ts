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
// keeps the card's own border — its stored switch — but never a white the
// frame it lands on draws only from ANOTHER printing (WhiteBorderSlot
// .importedOnlyFrom: the 1993 pair's white is Unlimited's, 4.30b): black
// there, as an import and a frame switch land it. Which cards it moves:
// a WHITE card whose import lands on the 1993 pair from any printing but
// Unlimited — nothing else (every fixture printing, below).
// ---------------------------------------------------------------------------

const BORDERS = ["black", "white", "gold", "silver"] as const;

describe("revisedImportBorder", () => {
  it("only the 1993 pair's white is one printing's own", () => {
    const own = FRAME_TEMPLATE_VALUES.filter((template) => getFrameProfile(template).whiteBorder?.importedOnlyFrom !== undefined);
    expect(own).toEqual(["agclassic", "alphaland"]);
  });

  it("a white on the 1993 pair from a printing that isn't Unlimited: black — from Unlimited: white", () => {
    for (const template of ["agclassic", "alphaland"]) {
      expect(revisedImportBorder("white", {}, template), template).toBe("black");
      expect(revisedImportBorder("white", { printed_border_unlimited: true }, template), template).toBe("white");
    }
  });

  it("every other border, and a white on any other frame, is kept", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      for (const kept of BORDERS) {
        if (kept === "white" && (template === "agclassic" || template === "alphaland")) continue;
        expect(revisedImportBorder(kept, {}, template), `${kept} on ${template}`).toBe(kept);
        expect(revisedImportBorder(kept, { printed_border_unlimited: true }, template), `${kept} on ${template}`).toBe(kept);
      }
    }
    // (No frame yet: the default profile.)
    expect(revisedImportBorder("white", {}, null)).toBe("white");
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
        const after = revisedImportBorder(kept, patch, landed);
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
