import { describe, expect, it } from "vitest";
import { importedAnatomy, newCardFrameStyle } from "@/lib/cards/anatomy";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameRequestAnswered, printedBorderOfRowSet } from "@/lib/frames/frame-requests";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { ALPHA_WHITE_BORDER_SETS, signatureDrawnOn } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch, printedBorderOf } from "@/lib/scryfall/import-mapper";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import printings from "./fixtures/white-border-1993-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.30b — imports of the 1993 frame's white border (owner 2026-12-09:
// UNLIMITED's). An Unlimited printing (2ED) is EXACT on `agclassic` /
// `alphaland` and imports with the border white; every LATER white-bordered
// printing on the frame — Revised, Summer Magic, Fourth Edition, Chronicles,
// the starter sets — is another drawing and lands as it always has: nearest,
// now by its own gap (`later-white-1993`, TODO 4.30c — the border gap is
// drawn on the pair now), and imported BLACK. Fixtures: real Scryfall
// printings, trimmed — part of the suite-wide fixture set
// (tests/unit/scryfall/fixture-printings.ts), so the "nothing else moves"
// guards (list-stamp-landings-main.test.ts) hold them to main's too.
// ---------------------------------------------------------------------------

const P = printings as unknown as Record<string, ScryfallCard>;
const EVERY_COMBO = new Set((["agclassic", "alphaland"] as const).flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));

describe("Unlimited (2ED): exact on the pair, the border white", () => {
  it.each([
    ["2ed-40", "agclassic"],
    ["2ed-53", "agclassic"],
    ["2ed-99", "agclassic"],
    ["2ed-175", "agclassic"],
    ["2ed-191", "agclassic"],
    ["2ed-270", "agclassic"],
    ["2ed-256", "agclassic"],
    ["2ed-287", "alphaland"],
    ["2ed-300", "alphaland"],
  ])("%s → exact on %s, saved white", (key, template) => {
    const card = P[key];
    expect(card.border_color).toBe("white");
    expect(frameMatchFromScryfall(card)).toMatchObject({ status: "exact", template, signature: "era/1993" });
    const patch = mapScryfallToFormPatch(card);
    expect(patch.printed_border).toBe("white");
    expect(patch.printed_border_unlimited).toBe(true);
    const style = importedAnatomy(patch, template).style;
    expect(style.border).toBe("white");
    expect(newCardFrameStyle({ template, ...style } as Parameters<typeof newCardFrameStyle>[0], patch.card_type ?? "creature").border).toBe("white");
    // Once the colour is verified, the finalized import names the frame and
    // carries the border too; Bulk Customize's "each printing's border" keeps it.
    const finalized = finalizeImportMatch(patch, EVERY_COMBO);
    expect(finalized.frame_template).toBe(template);
    expect(finalized.printed_border).toBe("white");
    const plan = planCustomizedCard({ patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: EVERY_COMBO, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true });
    expect(plan.ok ? "ok" : JSON.stringify(plan), key).toBe("ok");
    if (plan.ok) expect(plan.payload.frame_style.border, key).toBe("white");
  });
});

describe("a later white-bordered printing: nearest by its own gap, black on the 1993 frame, white elsewhere — as main", () => {
  it.each(["3ed-40", "3ed-291", "sum-40", "4ed-50", "chr-2", "itp-65"])("%s", (key) => {
    const card = P[key];
    expect(card.border_color).toBe("white");
    expect(card.frame).toBe("1993");
    const m = frameMatchFromScryfall(card);
    expect(m).toMatchObject({ status: "nearest", signature: "era/1993+later-white-1993", blockedBy: "4.30c" });
    expect(m.gaps?.[0]).toBe("later-white-1993");
    expect(m.template === "agclassic" || m.template === "alphaland").toBe(true);
    // The import names its white, as main — and no Unlimited mark — so the
    // 1993 pair (whose white is Unlimited's: importedOnlyFrom) leaves it off
    // and the 1997 / 2003 frames draw it (TODO 4.30b, per landing).
    const patch = mapScryfallToFormPatch(card);
    expect(patch.printed_border).toBe("white");
    expect("printed_border_unlimited" in patch).toBe(false);
    expect("border" in importedAnatomy(patch, m.template).style).toBe(false);
    const elsewhere = m.template === "alphaland" ? ["retroland", "modernland"] : ["retro", "modern"];
    for (const t of elsewhere) expect(importedAnatomy(patch, t).style.border, t).toBe("white");
  });

  it("the rule reads the SET, never a date: a trimmed later printing with no date stays nearest and black", () => {
    const undated = { ...P["4ed-50"], released_at: undefined } as ScryfallCard;
    expect(frameMatchFromScryfall(undated)).toMatchObject({ status: "nearest", gaps: ["later-white-1993"] });
    expect(printedBorderOf(undated)).toEqual({ printed_border: "white" });
    expect(ALPHA_WHITE_BORDER_SETS).toEqual(["2ed"]);
    // …and the white of the 1997 / 2003 frames, and every gold and silver,
    // are read as before.
    // Every other white, gold and silver printing names its border as main
    // did; only an Unlimited printing carries the mark the 1993 pair asks for.
    for (const [frame, set, border] of [["1997", "5ed", "white"], ["2003", "9ed", "white"], ["1997", "wc99", "gold"], ["1993", "ptc", "gold"], ["2015", "ust", "silver"]] as const) {
      expect(printedBorderOf({ frame, set, border_color: border } as ScryfallCard), `${frame} ${set}`).toEqual({ printed_border: border });
    }
    expect(printedBorderOf({ frame: "1993", set: "2ed", border_color: "white" } as ScryfallCard)).toEqual({ printed_border: "white", printed_border_unlimited: true });
    expect(printedBorderOf({ frame: "1993", set: "2ED", border_color: "White " } as ScryfallCard)).toEqual({ printed_border: "white", printed_border_unlimited: true });
  });
});

describe("request rows", () => {
  const row = (signature: string, template: string | null, setCode: string | null) => ({ signature, template, setCode });
  it("an Unlimited \"+border\" row on the pair is answered; Revised's, Fourth Edition's and a gold one stay open", () => {
    expect(printedBorderOfRowSet("2ed")).toBe("white");
    expect(signatureDrawnOn("era/1993+border", "agclassic", "white")).toBe(true);
    expect(signatureDrawnOn("era/1993+border", "alphaland", "white")).toBe(true);
    expect(signatureDrawnOn("era/1993+border", "agclassic", "gold")).toBe(false);
    expect(frameRequestAnswered(row("era/1993+border", "agclassic", "2ed"), new Set())).toBe(true);
    expect(frameRequestAnswered(row("era/1993+border", "alphaland", "2ED"), new Set())).toBe(true);
    for (const set of ["3ed", "sum", "4ed", "chr", "itp", "ptc"]) {
      expect(frameRequestAnswered(row("era/1993+border", "agclassic", set), new Set()), set).toBe(false);
    }
    // The later drawings' own gap is never drawn anywhere.
    expect(signatureDrawnOn("era/1993+later-white-1993", "agclassic", "white")).toBe(false);
  });
});
