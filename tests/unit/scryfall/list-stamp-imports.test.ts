import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/list-stamp-printings.json";
import { newCardFrameStyle } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { listStampOfPrinting, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { previewFromImportPatch } from "@/lib/scryfall/preview-from-patch";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES, type FrameStyle } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.76 — an import of a printing on The List (Scryfall `set:plst`)
// turns the stamp on where its frame draws it. Fixtures: 59 List printings
// across its frame families and both of its looks (fixtures/
// list-stamp-printings.json, Scryfall 2026-12-06). What every OTHER fixture
// printing does is list-stamp-landings-main.test.ts's (nothing moves).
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
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));

const PRINTINGS = Object.fromEntries(
  Object.entries((fixture as { printings: Record<string, unknown> }).printings).map(([key, raw]) => [key, scryfallCardSchema.parse(raw) as ScryfallCard]),
);

/** Where a printing lands and what it SAVES there: the Re-art plan's
 *  payload (the import, finalized and planned as a new card) through the
 *  save's own rule. */
function saved(card: ScryfallCard, verified: ReadonlySet<string>): { template: string; style: FrameStyle } {
  const patch = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const plan = planCustomizedCard({
    patch,
    fallbackTitle: card.name,
    scryfallSet: card.set,
    verifiedKeys: verified,
    choices: { ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" },
    removeWatermark: false,
  }) as { ok: boolean; payload?: { frame_style: FrameStyle; card_type: string } };
  expect(plan.ok, card.collector_number ?? undefined).toBe(true);
  const style = newCardFrameStyle(plan.payload!.frame_style, plan.payload!.card_type);
  return { template: String(style.template), style };
}

describe("listStampOfPrinting", () => {
  it("is `true` for The List and undefined for anything else", () => {
    expect(listStampOfPrinting({ set: "plst" })).toBe(true);
    expect(listStampOfPrinting({ set: " PLST " })).toBe(true);
    for (const set of ["grn", "mb1", "plist", "sld", "", undefined]) expect(listStampOfPrinting({ set } as never), String(set)).toBeUndefined();
  });
});

describe("The List's printings", () => {
  it("each names the stamp on its import", () => {
    expect(Object.keys(PRINTINGS)).toHaveLength(59);
    for (const [key, card] of Object.entries(PRINTINGS)) expect(mapScryfallToFormPatch(card).printed_list_stamp, key).toBe(true);
  });

  it("on production's verified frames every one saves with the stamp", () => {
    const by: Record<string, number> = {};
    for (const [key, card] of Object.entries(PRINTINGS)) {
      const { template, style } = saved(card, PROD);
      expect(style.listStamp, `${key} on ${template}`).toBe(true);
      by[template] = (by[template] ?? 0) + 1;
    }
    expect(by.m15).toBeGreaterThan(10);
    expect(by.modern).toBeGreaterThan(5);
    expect(by.retro).toBeGreaterThan(3);
  });

  it("with every frame verified: each lands on its own frame with the stamp, but a landscape split or Room (not built)", () => {
    const expected: Record<string, string> = {
      "plst-GRN-1": "m15",
      "plst-EVE-108": "modern",
      "plst-DD1-26": "modernland",
      "plst-APC-24": "retro",
      "plst-TSB-119": "retroland",
      "plst-DMR-271": "retro",
      "plst-FUT-167": "future",
      "plst-FUT-174": "futureland",
      "plst-TAFR-1": "m20tokentext",
      "plst-TSTX-8": "emblem",
      "plst-XLN-22": "m15dfcfront",
      "plst-ZNR-30": "m15mdfcfront",
      "plst-ELD-21": "adventure",
      "plst-DOM-57": "saga",
      "plst-HOU-150": "aftermath",
      "plst-CHK-202": "flip",
      "plst-ROE-72": "m15leveler",
      "plst-AKH-97": "m15pw",
      "plst-EOE-101": "m15station",
    };
    const without: string[] = [];
    for (const [key, card] of Object.entries(PRINTINGS)) {
      const { template, style } = saved(card, ALL);
      if (expected[key]) expect(template, key).toBe(expected[key]);
      if (style.listStamp !== true) without.push(`${key} → ${template}`);
    }
    // (plst-DGM-122, a DGM fuse card, is Re-arted where its import lands —
    // the split frame's fuse dress, nearest, once verified: TODO 4.7's fuse,
    // its AI PR, owner Q14 (a) — a landscape skin with no List-stamp slot.)
    expect(without).toEqual(["plst-DGM-122 → fuse", "plst-APC-131 → split", "plst-GRN-224 → split", "plst-DSK-3 → room"]);
  });

  it("the import chooser's reference preview draws it where the frame does", () => {
    const card = PRINTINGS["plst-EVE-108"]!;
    const patch = mapScryfallToFormPatch(card);
    expect(previewFromImportPatch(patch, card.name, "modern").frameStyle?.listStamp).toBe(true);
    expect("listStamp" in (previewFromImportPatch(patch, card.name, "m15borderless").frameStyle ?? {})).toBe(false);
    const other = mapScryfallToFormPatch({ ...card, set: "eve", collector_number: "108" } as ScryfallCard);
    expect("printed_list_stamp" in other).toBe(false);
    expect("listStamp" in (previewFromImportPatch(other, card.name, "modern").frameStyle ?? {})).toBe(false);
  });
});
