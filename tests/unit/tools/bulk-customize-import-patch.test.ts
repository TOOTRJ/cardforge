import { beforeEach, describe, expect, it, vi } from "vitest";
import listPrintings from "../scryfall/fixtures/list-stamp-printings.json";
import listSourceSets from "../scryfall/fixtures/list-source-sets.json";
import collectorPrintings from "../scryfall/fixtures/collector-printings.json";
import collectorSets from "../scryfall/fixtures/collector-sets.json";
import { COLLECTOR_SIZE_SCANS } from "../scryfall/fixtures/collector-size-printings";

// ---------------------------------------------------------------------------
// Bulk Customize's import of a printing (lib/tools/bulk-customize/server.ts
// importPatchOf) fetches the ONE set its collector line reads — the
// printing's own where the line needs it, a List printing's SOURCE set (TODO
// 4.76 follow-up) — as POST /api/scryfall/named does. The plan's set symbol
// then reads the source's printed code (planner printingSetSymbolCode): a
// List card wears its source's symbol, as it prints.
// ---------------------------------------------------------------------------

const m = vi.hoisted(() => ({ set: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ isAdminConfigured: () => false, createAdminClient: vi.fn() }));
vi.mock("@/lib/scryfall/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scryfall/client")>()),
  getScryfallSet: m.set,
}));

import { importPatchOf } from "@/lib/tools/bulk-customize/server";
import { printingSetSymbolCode } from "@/lib/tools/bulk-customize/planner";
import { scryfallCardSchema, scryfallSetSchema } from "@/lib/scryfall/client";

const SETS = { ...(collectorSets as Record<string, unknown>), ...(listSourceSets.sets as Record<string, unknown>) };

beforeEach(() => {
  m.set.mockReset().mockImplementation(async (code: string) => (SETS[code] ? scryfallSetSchema.parse(SETS[code]) : null));
});

describe("importPatchOf — the set the collector line reads", () => {
  it("a List printing: its SOURCE's set, and the source's line", async () => {
    const card = scryfallCardSchema.parse(listPrintings.printings["plst-KHM-50"]);
    const patch = await importPatchOf(card, new Set());
    expect(m.set).toHaveBeenCalledTimes(1);
    expect(m.set).toHaveBeenCalledWith("khm");
    // KHM's 285 is pinned from the scans (KHM #174 prints "174/285"; the
    // TODO 4.9a follow-up) — Scryfall holds no printed size for it.
    expect(patch.collector).toEqual({ set_code: "KHM", collector_number: "50/285", lang: "en" });
    expect(patch.printed_collector).toBe("2015");
    // The plan's printing set symbol: plst has no glyph, KHM's is drawn.
    expect(printingSetSymbolCode(card.set, patch.collector?.set_code)).toBe("khm");
  });

  it("any other printing: its own set where the line needs it, none where it doesn't", async () => {
    const dmu = scryfallCardSchema.parse(collectorPrintings["dmu-107"]);
    expect((await importPatchOf(dmu, new Set())).collector).toEqual({ set_code: "DMU", collector_number: "107/281", lang: "en" });
    expect(m.set).toHaveBeenCalledWith("dmu");
    m.set.mockClear();
    const fdn = scryfallCardSchema.parse(collectorPrintings["fdn-1"]);
    expect((await importPatchOf(fdn, new Set())).collector).toEqual({ set_code: "FDN", collector_number: "1", lang: "en" });
    expect(m.set).not.toHaveBeenCalled();
  });

  it("a box-type product keeps its printed size when Scryfall can't answer for the set (the scans' static table)", async () => {
    // The 4.9a follow-up's independent check: a box-type printing that read
    // its count off the live set lost every collector field on a failed
    // read — and the plan still saved the "2015" line, with nothing in it.
    m.set.mockResolvedValue(null);
    const scanned = (key: string) => scryfallCardSchema.parse(COLLECTOR_SIZE_SCANS.find(({ card }) => `${card.set}-${card.collector_number}` === key)!.card);
    // DDP #40 prints "040/080", GK1 #63 "063/127", SS1 #4 "004/008".
    expect((await importPatchOf(scanned("ddp-40"), new Set())).collector).toEqual({ set_code: "DDP", collector_number: "40/80", lang: "en" });
    expect((await importPatchOf(scanned("gk1-63"), new Set())).collector).toEqual({ set_code: "GK1", collector_number: "63/127", lang: "en" });
    expect((await importPatchOf(scanned("ss1-4"), new Set())).collector).toEqual({ set_code: "SS1", collector_number: "4/8", lang: "en" });
    expect(m.set).not.toHaveBeenCalled();
  });
});
