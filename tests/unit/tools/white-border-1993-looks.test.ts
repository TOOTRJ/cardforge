import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.30b — the white border per LANDING (the #894 check's bug): the
// 1993 frame's white is UNLIMITED's, so a white printing of any other set
// keeps its white on every OTHER frame that draws one — the 1997 and 2003
// frames, through every path that puts it there — exactly as main, and is
// black on the 1993 frame, as on main; an Unlimited printing is white there.
// Over every look Bulk Customize offers (keep / 1993 / 1997 / 2003), the
// import's frame chooser (importedAnatomy per frame: the tile, and the frame
// the pick lands on) and the deck remix — a hand frame switch after the
// import lands is the creator's (TODO 4.30d,
// creator-import-border-frame-switch.test.tsx) — for an Unlimited (2ED), a Revised
// (3ED), a Fourth Edition (4ED) and a Seventh Edition (7ED, the 1997 frame)
// printing. (`main` below is what origin/main gave each, read 2026-12-09.)
// ---------------------------------------------------------------------------

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ isAdminConfigured: () => false, createAdminClient: vi.fn() }));
vi.mock("@/lib/decks/queries", () => ({ listDeckPageCards: vi.fn() }));
vi.mock("@/lib/scryfall/rate-limit", () => ({ checkScryfallRateLimit: vi.fn(), logScryfallCall: vi.fn() }));
vi.mock("@/lib/cards/frame-reviews", () => ({ getVerifiedFrameKeys: vi.fn(async () => []) }));
vi.mock("@/lib/billing/entitlements", () => ({ getEntitlements: vi.fn(async () => ({ removeWatermark: false })) }));
vi.mock("@/lib/ai/random-art", () => ({ discardGeneratedArt: vi.fn() }));
vi.mock("@/lib/tools/bulk-customize/server", () => ({ fetchBulkPrintings: vi.fn(), importPatchOf: vi.fn() }));

import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { importedAnatomy, newCardFrameStyle } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_COLOR_KEYS } from "@/lib/creator/card-kinds";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { previewFromImportPatch } from "@/lib/scryfall/preview-from-patch";
import { DEFAULT_BULK_CHOICES, type BulkLook } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import printings1993 from "../scryfall/fixtures/white-border-1993-printings.json";
import printingsCore from "../scryfall/fixtures/white-border-printings.json";

const VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const card = (fixtures: unknown, key: string): ScryfallCard => scryfallCardSchema.parse((fixtures as Record<string, unknown>)[key]) as ScryfallCard;
const UNLIMITED = card(printings1993, "2ed-40");
const REVISED = card(printings1993, "3ed-40");
const FOURTH = card(printings1993, "4ed-50");
const SEVENTH = card(printingsCore, "7ed-42");

/** The border a Bulk Customize plan saves for `look`, its frame with it. */
function bulk(printing: ScryfallCard, look: BulkLook): [string, string] {
  const result = planCustomizedCard({
    patch: finalizeImportMatch(mapScryfallToFormPatch(printing, {}), VERIFIED),
    fallbackTitle: printing.name,
    scryfallSet: printing.set,
    choices: { ...DEFAULT_BULK_CHOICES, look, setSymbol: "printing" },
    verifiedKeys: VERIFIED,
    removeWatermark: true,
  });
  if (!result.ok) throw new Error(`${printing.set} ${look}: ${JSON.stringify(result)}`);
  return [String(result.payload.frame_style.template), result.payload.frame_style.border ?? "black"];
}

/** What a frame of the import's chooser stores (its tile, and the frame the
 *  pick lands on): importedAnatomy at that frame, through the save. */
function chosen(printing: ScryfallCard, template: string): string {
  const patch = mapScryfallToFormPatch(printing);
  const style = newCardFrameStyle({ template, ...importedAnatomy(patch, template).style } as Parameters<typeof newCardFrameStyle>[0], patch.card_type ?? "creature");
  return style.border ?? "black";
}

describe("Bulk Customize — every old-frame look, the printing's border kept", () => {
  it.each([
    // printing, keep, 1993, 1997, 2003 — and main's, where it differs
    ["Unlimited (2ED)", UNLIMITED, ["agclassic", "white"], ["agclassic", "white"], ["retro", "white"], ["modern", "white"]],
    ["Revised (3ED)", REVISED, ["agclassic", "black"], ["agclassic", "black"], ["retro", "white"], ["modern", "white"]],
    ["Fourth Edition (4ED)", FOURTH, ["agclassic", "black"], ["agclassic", "black"], ["retro", "white"], ["modern", "white"]],
    ["Seventh Edition (7ED)", SEVENTH, ["retro", "white"], ["agclassic", "black"], ["retro", "white"], ["modern", "white"]],
  ] as const)("%s", (_name, printing, keep, classic, retro, modern) => {
    expect(bulk(printing, "keep")).toEqual(keep);
    expect(bulk(printing, "classic")).toEqual(classic);
    expect(bulk(printing, "retro")).toEqual(retro);
    expect(bulk(printing, "modern")).toEqual(modern);
  });
  // main: the same table but 2ED's two 1993 rows, black (the 1993 frame
  // drew no border) — every 1997 / 2003 row white, every other 1993 row black.
});

describe("the import's frame chooser — importedAnatomy per frame (each option, and a pick moved from one option to another)", () => {
  it.each([
    ["Unlimited (2ED)", UNLIMITED, { agclassic: "white", retro: "white", modern: "white", m15: "black" }],
    ["Revised (3ED)", REVISED, { agclassic: "black", retro: "white", modern: "white", m15: "black" }],
    ["Fourth Edition (4ED)", FOURTH, { agclassic: "black", retro: "white", modern: "white", m15: "black" }],
    ["Seventh Edition (7ED)", SEVENTH, { agclassic: "black", retro: "white", modern: "white", m15: "black" }],
  ] as const)("%s", (_name, printing, byFrame) => {
    for (const [template, border] of Object.entries(byFrame)) expect(chosen(printing, template), template).toBe(border);
    // A pick moved from one option to another follows the printing on the new
    // frame (the chooser re-reads it): 1993 ↔ 1997 both ways. (So does a hand
    // switch on the Frame step AFTER the import lands since TODO 4.30d.)
    expect([chosen(printing, "agclassic"), chosen(printing, "retro")]).toEqual([byFrame.agclassic, byFrame.retro]);
    // The import names the printing's white whatever the frame, as main; only
    // an Unlimited printing carries the mark the 1993 pair asks for.
    const patch = mapScryfallToFormPatch(printing);
    expect(patch.printed_border).toBe("white");
    expect(patch.printed_border_unlimited ?? null).toBe(printing.set === "2ed" ? true : null);
    // The reference preview the frame-compare page draws agrees.
    expect(previewFromImportPatch(patch, printing.name, "agclassic").frameStyle?.border ?? "black").toBe(byFrame.agclassic);
    expect(previewFromImportPatch(patch, printing.name, "retro").frameStyle?.border ?? "black").toBe("white");
  });
});

describe("the deck remix", () => {
  it.each([
    ["Unlimited (2ED)", UNLIMITED, "agclassic", "white"],
    ["Revised (3ED)", REVISED, "agclassic", undefined],
    ["Seventh Edition (7ED)", SEVENTH, "retro", "white"],
  ] as const)("%s lands on its frame with the border that frame shows of it", (_name, printing, template, border) => {
    const result = scryfallRemixMechanics(mapScryfallToFormPatch(printing), printing.name, VERIFIED);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mechanics.frame_template).toBe(template);
    expect(result.mechanics.anatomy.border).toBe(border);
  });
});
