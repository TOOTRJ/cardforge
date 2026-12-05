import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch, verifiedFrameMatchFromScryfall } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import rooms from "./fixtures/room-printings.json";
import prepares from "./fixtures/prepare-printings.json";
import parts from "./fixtures/part-colour-printings.json";
import omens from "./fixtures/omen-printings.json";
import levelers from "./fixtures/leveler-printings.json";
import classCases from "./fixtures/class-case-printings.json";

// ---------------------------------------------------------------------------
// The printings grid (/api/scryfall/printings → trimPrinting →
// verifiedFrameMatchFromScryfall) says what the import does: for the layout
// kinds whose landing finalizeImportMatch decides beyond the match's own
// colour, the grid's match IS the finalized patch's.
//   • a Room (TODO 4.27): on the Room frame once ticked in its FIRST door's
//     colour — a two-colour Room too (it read "not yet verified in
//     multicolor") — else main's import, its match too: an unmodelled
//     layout on M15 (it said "nearest · Room frame" with no landing);
//   • a Prepare creature (TODO 4.27): the creature on M15 short of the frame;
//   • an Omen creature (TODO 4.27): the ADVENTURE kind on the adventure
//     frame short of the Omen frame (it said "nearest · Omen frame" with no
//     landing);
//   • a split / aftermath card drawn in each half's colour (TODO 4.26):
//     verified per part, as the import does;
//   • a leveler (TODO 4.5e): the leveler frame once ticked in its colour,
//     else main's landing (m15, or modern for a 2003 printing) — all 63
//     printings, the playtest land among them;
//   • a Class or a Case (TODO 4.5e): M15 short of the frame in its colour,
//     the frame once ticked; the colourless Case on M15 whatever is ticked.
// On three lists: none, production's (supabase/seed.sql), and production's
// with every Room / Prepare / Omen / leveler / Class / Case colour ticked.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  return out;
}
const PROD = productionKeys();
const TICKED = new Set([...PROD, ...["w", "u", "b", "r", "g"].flatMap((k) => [`room/${k}`, `prepare/${k}`, `omen/${k}`, `m15leveler/${k}`, `class/${k}`, `case/${k}`])]);
const LISTS: Record<string, ReadonlySet<string>> = { none: new Set(), prod: PROD, ticked: TICKED };

const printingsOf = (data: unknown) =>
  Object.entries((data as { printings: Record<string, ScryfallCard> }).printings).filter(([key]) => !key.startsWith("_"));

describe.each([
  ["Room", printingsOf(rooms)],
  ["Prepare", printingsOf(prepares)],
  ["Omen", printingsOf(omens)],
  ["split / aftermath", printingsOf(parts)],
  ["leveler", printingsOf(levelers)],
  ["Class / Case", printingsOf(classCases)],
] as const)("the printings grid on a %s printing", (_label, printings) => {
  it("names the match the import finalizes", () => {
    expect(printings.length).toBeGreaterThan(0);
    for (const [key, card] of printings) {
      for (const [list, verified] of Object.entries(LISTS)) {
        const grid = verifiedFrameMatchFromScryfall(card, verified);
        const imported = finalizeImportMatch(mapScryfallToFormPatch(card), verified).frame_match;
        expect(grid, `${key} on ${list}`).toEqual(imported);
      }
    }
  });
});

describe("a two-colour Room in the grid (TODO 4.27)", () => {
  const office = printingsOf(rooms).find(([key]) => key === "dsk-227")![1];

  it("is the Room frame once its doors' colours are ticked — never 'not yet verified in multicolor'", () => {
    const match = verifiedFrameMatchFromScryfall(office, TICKED);
    expect(match.status).toBe("exact");
    expect(match.template).toBe("room");
    expect(match.reason ?? "").not.toMatch(/multicolor/);
  });

  it("short of the frame, says what main's import says: no Room layout yet, on M15", () => {
    const match = verifiedFrameMatchFromScryfall(office, PROD);
    expect(match.landOn ?? match.template).toBe("m15");
    expect(match.reason).toMatch(/no Room layout yet/);
  });
});

describe("an Omen in the grid (TODO 4.27)", () => {
  // TDM #178 Disruptive Stormbrood: a green creature, a black Omen page.
  const stormbrood = printingsOf(omens).find(([key]) => key === "tdm-178")![1];

  it("short of the Omen frame, lands where the import does: the adventure frame", () => {
    const match = verifiedFrameMatchFromScryfall(stormbrood, PROD);
    expect(match).toMatchObject({ status: "nearest", template: "omen", landOn: "adventure" });
  });

  it("is the Omen frame, exact, once its colour is ticked", () => {
    expect(verifiedFrameMatchFromScryfall(stormbrood, TICKED)).toMatchObject({ status: "exact", template: "omen" });
  });
});
