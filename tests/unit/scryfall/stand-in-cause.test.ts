import { describe, expect, it } from "vitest";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { allFixturePrintings } from "./fixture-printings";

// ---------------------------------------------------------------------------
// A STAND-IN landing (FrameMatch.landOnOnceVerified: a printing whose own
// dress has no plate or tiers lands on the bordered Vehicle or Station frame
// once THAT is verified in its colour) is a frame to BUILD in the request log
// ("missing") — unless the match names a frame once verified that would be
// exact there and only waits for its tick: then it is "Not yet verified"
// ("unverified"), in ONE pass of withVerification as in the creator's two
// (the TODO 4.5f follow-up, #909's check — main logged `extendedart/vehicle`
// and #906's `ub/extendedart/vehicle` as "missing" from the importer's own
// patch, and their stand-in's words were dropped).
// Every printing the unit fixtures hold, on two lists where every stand-in
// can land: every combo but the extended-art frames (the Vehicle frame and
// the bordered station frame ticked, the dresses not).
// ---------------------------------------------------------------------------

const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const without = (...templates: string[]) => new Set([...EVERY].filter((key) => !templates.includes(key.slice(0, key.indexOf("/")))));
const LISTS: Record<string, ReadonlySet<string>> = {
  "no extended-art Vehicle frame": without("extendedart", "extendedartvehicle", "extendedartubvehicle"),
  "no extended-art station frame": without("extendedart", "extendedartstation"),
};

describe("a stand-in landing's request-log cause", () => {
  it("every fixture printing on a stand-in: 'unverified' exactly where the frame named once verified would be exact", () => {
    const table: Record<string, number> = {};
    const words: Record<string, number> = {};
    for (const [key, card] of allFixturePrintings()) {
      const match = frameMatchFromScryfall(card);
      const standIn = match.landOnOnceVerified?.template;
      if (!standIn) continue;
      for (const [list, verified] of Object.entries(LISTS)) {
        const patch = mapScryfallToFormPatch(card);
        const finalized = finalizeImportMatch(patch, verified);
        if (finalized.frame_match?.landOn !== standIn) continue;
        const row = frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: verified });
        // The creator's: the route's finalized patch, logged against the list again.
        const twice = frameRequestFromImport(finalized, { artImported: false, source: "import", verifiedKeys: verified, landedTemplate: finalized.frame_template });
        expect(twice?.cause, key).toBe(row?.cause);
        // …and finalizing twice is finalizing once: the same landing and
        // the same words (the stand-in's answer, never "not yet verified in
        // <colour>" on a second pass).
        const again = finalizeImportMatch(finalized, verified);
        expect(again.frame_template, key).toBe(finalized.frame_template);
        expect(again.frame_match?.reason, key).toBe(finalized.frame_match?.reason);
        expect(again.frame_match?.unverified, key).toBe(finalized.frame_match?.unverified);
        const at = `${list} | ${match.signature} → ${standIn}: ${row?.cause ?? "none"}`;
        table[at] = (table[at] ?? 0) + 1;
        // …and what it SAYS: the stand-in's words where the plate or the
        // tiers are what the match is about, else the match's own.
        const said = finalized.frame_match.reason === match.reason ? "its own words" : "the stand-in's words";
        const whose = `${match.signature}: ${said}`;
        words[whose] = (words[whose] ?? 0) + 1;
      }
    }
    expect(table).toEqual({
      // The frame named once verified is built and waits for its tick.
      "no extended-art Vehicle frame | extendedart/vehicle → m15vehicle: unverified": 49,
      "no extended-art Vehicle frame | ub/extendedart/vehicle → m15vehicle: unverified": 24,
      "no extended-art station frame | extendedart+station → m15station: unverified": 15,
      // No frame of their own to wait for (the Vehicle plate on a borderless
      // or Double Feature dress; the borderless station frames are picks,
      // never an import's landing): a frame to build.
      "no extended-art Vehicle frame | borderless/standard+vehicle → m15vehicle: missing": 10,
      "no extended-art station frame | borderless/standard+vehicle → m15vehicle: missing": 10,
      "no extended-art Vehicle frame | double-feature → m15vehicle: missing": 2,
      "no extended-art station frame | double-feature → m15vehicle: missing": 2,
      "no extended-art Vehicle frame | borderless/standard+station → m15station: missing": 3,
      "no extended-art station frame | borderless/standard+station → m15station: missing": 3,
      "no extended-art Vehicle frame | borderless/showcase+station → m15stationland: missing": 1,
      "no extended-art station frame | borderless/showcase+station → m15stationland: missing": 1,
    });
    // (Both lists counted.) A gap rule whose own gap the stand-in draws, or
    // a rule naming its own frame once verified, says the stand-in's words;
    // a rule whose words are about something else keeps them (Double
    // Feature's dress, the borderless showcase Planets' showcase).
    expect(words).toEqual({
      "extendedart/vehicle: the stand-in's words": 49,
      "ub/extendedart/vehicle: the stand-in's words": 24,
      "extendedart+station: the stand-in's words": 15,
      "borderless/standard+vehicle: the stand-in's words": 20,
      "borderless/standard+station: the stand-in's words": 6,
      "double-feature: its own words": 4,
      "borderless/showcase+station: its own words": 2,
    });
  }, 120_000);
});
