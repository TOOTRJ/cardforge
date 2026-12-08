import { describe, expect, it } from "vitest";
import { importedAnatomy, newCardFrameStyle } from "@/lib/cards/anatomy";
import { printedBorderOfRowSet } from "@/lib/frames/frame-requests";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { signatureDrawnOn } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import printings from "./fixtures/silver-border-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.78 — "imports follow the printing" for the silver border. Census
// 2026-12-06 over all 667 `border:silver` printings: 584 go nearest → EXACT
// on the same template and import silver (83 retro — Unglued; 170 modern +
// 2 modernland — Unhinged; 247 m15, 73 m15artifact, 9 m15land — Unstable,
// Unsanctioned, The List's Unfinity foils, Secret Lair…), 51 keep another
// gap (the host / augment layouts, the tombstone mark, a reprint's colours)
// and import silver; tokens, the split / flip / adventure / DFC printings and
// the unsupported ones land as before (their frames draw no silver). Over
// every other fixture printing of the suite 3 change, each a silver one:
// import-printings.json (UNH, exact on modern), old-frame-pair-printings.json
// (UNH, exact on modern), signature-printings.json (a host, nearest on its
// layout gap alone). Fixtures: real Scryfall printings, trimmed.
// ---------------------------------------------------------------------------

const P = printings as unknown as Record<string, ScryfallCard>;
const match = (card: ScryfallCard) => {
  const m = frameMatchFromScryfall(card);
  return [m.status, m.template, (m.gaps ?? []).join("+")];
};
const savedBorder = (card: ScryfallCard, template: string) => {
  const patch = mapScryfallToFormPatch(card);
  return newCardFrameStyle({ template: template as never, ...importedAnatomy(patch, template).style }, patch.card_type ?? "creature").border;
};

describe("silver-bordered printings on the frames that draw the border", () => {
  it.each([
    ["ugl-1", "retro"],
    ["ugl-70", "retro"],
    ["unh-24", "modern"],
    ["unh-121", "modern"],
    ["unh-134", "modernland"],
    ["ust-102", "m15"],
    ["ust-140", "m15artifact"],
    ["ust-165a", "m15land"],
    ["und-5", "m15"],
    ["und-2", "m15"],
  ])("%s: exact on `%s`, silver", (key, template) => {
    expect(P[key].border_color).toBe("silver");
    expect(match(P[key])).toEqual(["exact", template, ""]);
    expect(mapScryfallToFormPatch(P[key]).printed_border).toBe("silver");
    expect(savedBorder(P[key], template)).toBe("silver");
  });

  it("a legendary Unsanctioned card imports with its crown and its silver", () => {
    const patch = mapScryfallToFormPatch(P["und-5"]);
    const style = newCardFrameStyle({ template: "m15", ...importedAnatomy(patch, "m15").style }, patch.card_type ?? "creature");
    expect(style).toMatchObject({ crown: true, border: "silver" });
  });

  it("a host card stays nearest on its layout gap alone, and imports silver", () => {
    expect(match(P["ust-1"])).toEqual(["nearest", "m15", "layout"]);
    expect(savedBorder(P["ust-1"], "m15")).toBe("silver");
  });
});

describe("what doesn't change", () => {
  it("a silver token lands where it did, and the save drops the border (no token frame draws it)", () => {
    const m = frameMatchFromScryfall(P["h17-4"]);
    expect(m.gaps ?? []).toContain("border");
    expect(m.reason).toMatch(/silver border on this frame yet/);
    // The gap names silver's own item, never the white border's 4.30.
    expect(m.blockedBy).toBe("4.78");
    expect(savedBorder(P["h17-4"], m.template!)).toBeUndefined();
  });

  it("an unsupported printing stays unsupported", () => {
    expect(frameMatchFromScryfall(P["unh-106"]).status).toBe("unsupported");
  });
});

describe("a \"+border\" request row from an Un-set", () => {
  it("is answered where the frame draws silver, read off its set", () => {
    for (const set of ["ugl", "unh", "ust", "UND"]) expect(printedBorderOfRowSet(set), set).toBe("silver");
    expect(signatureDrawnOn("era/1997+border", "retro", "silver")).toBe(true);
    expect(signatureDrawnOn("era/2015+border", "m15", "silver")).toBe(true);
    expect(signatureDrawnOn("era/1993+border", "agclassic", "silver")).toBe(false);
  });
});
