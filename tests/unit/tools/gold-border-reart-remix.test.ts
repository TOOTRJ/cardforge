import { describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// TODO 4.69 — the two AI paths that save a REAL printing follow its gold
// border, as the creator's import does (the #879 check, L1): Re-art (its
// Bulk Customize choices keep each printing's border, `border: "keep"`) and
// the paused deck remix (scryfallRemixMechanics carries the printing's
// anatomy). A World Championship printing on the 2003 frame — WC04 #jn86
// Eternal Witness — saves gold through both, where main saved it black.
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
import printings from "../scryfall/fixtures/gold-border-printings.json";

const VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));
const WITNESS = scryfallCardSchema.parse((printings as Record<string, unknown>)["wc04-jn86"]);

describe("a World Championship printing through the AI paths", () => {
  it("Re-art: its choices keep the printing's border, so the card saves gold on the 2003 frame", () => {
    const choices = reartBulkChoices({ preset: "surprise", theme: "" }, "private");
    expect(choices.border).toBe("keep");
    const result = planCustomizedCard({
      patch: finalizeImportMatch(mapScryfallToFormPatch(WITNESS, {}), VERIFIED),
      fallbackTitle: WITNESS.name,
      scryfallSet: WITNESS.set,
      choices,
      verifiedKeys: VERIFIED,
      removeWatermark: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.frame_style.template).toBe("modern");
    expect(result.payload.frame_style.border).toBe("gold");
    expect(result.changes).not.toContain("border");
  });

  it("the deck remix: its mechanics carry the printing's gold border with the frame", () => {
    const result = scryfallRemixMechanics(mapScryfallToFormPatch(WITNESS), WITNESS.name, VERIFIED);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mechanics.frame_template).toBe("modern");
    expect(result.mechanics.anatomy.border).toBe("gold");
  });
});
