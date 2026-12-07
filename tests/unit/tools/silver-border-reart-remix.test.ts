import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.78 — the two AI paths that save a REAL printing follow its silver
// border, as the creator's import does (gold's twin:
// gold-border-reart-remix.test.ts): Re-art (its Bulk Customize choices keep
// each printing's border, `border: "keep"`) and the paused deck remix
// (scryfallRemixMechanics carries the printing's anatomy). An Unstable card
// on the 2015 frame (UST #102 As Luck Would Have It) and an Unglued one on
// the 1997 frame (UGL #1 Charm School) save silver through both, where the
// base saved them black.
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
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_COLOR_KEYS } from "@/lib/creator/card-kinds";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { reartBulkChoices } from "@/lib/tools/re-art/server";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import printings from "../scryfall/fixtures/silver-border-printings.json";

const VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const P = printings as Record<string, unknown>;

describe.each([
  ["ust-102", "m15"],
  ["ugl-1", "retro"],
])("%s through the AI paths", (key, template) => {
  const card = scryfallCardSchema.parse(P[key]);

  it(`Re-art: its choices keep the printing's border, so the card saves silver on ${template}`, () => {
    const choices = reartBulkChoices({ preset: "surprise", theme: "" }, "private");
    expect(choices.border).toBe("keep");
    const result = planCustomizedCard({
      patch: finalizeImportMatch(mapScryfallToFormPatch(card, {}), VERIFIED),
      fallbackTitle: card.name,
      scryfallSet: card.set,
      choices,
      verifiedKeys: VERIFIED,
      removeWatermark: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.frame_style.template).toBe(template);
    expect(result.payload.frame_style.border).toBe("silver");
    expect(result.changes).not.toContain("border");
  });

  it("the deck remix: its mechanics carry the printing's silver border with the frame", () => {
    const result = scryfallRemixMechanics(mapScryfallToFormPatch(card), card.name, VERIFIED);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mechanics.frame_template).toBe(template);
    expect(result.mechanics.anatomy.border).toBe("silver");
  });
});
