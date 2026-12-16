import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ub-vehicle-printings.json";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch, withVerification } from "@/lib/creator/frame-resolve";
import { FRAME_SIGNATURE_KEYS, FRAME_SIGNATURE_RULES } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { allFixturePrintings } from "./fixture-printings";

// ---------------------------------------------------------------------------
// The extended-art Universes Beyond Vehicle (the 4.25 follow-up's
// extended-art leftover, 2026-12-10): the registry's `ub/extendedart/vehicle`
// rule names `extendedartubvehicle` once it is verified in the card's colour
// — exact — and until then the import lands where it did before the frame
// existed (the `extendedart` rule): the extended-art frame, nearest — and,
// where THAT isn't verified in the colour, the bordered Vehicle frame once
// it is (the rule keeps the extended-art Vehicles' `landOnOnceVerified`) —
// the answer saying the extended-art Universes Beyond Vehicle frame isn't
// verified yet (`unverified`: the request log's "Not yet verified").
//   • fixtures/ub-vehicle-printings.json (4.25's: every Vehicle printing
//     Scryfall lists as Universes Beyond or triangle-stamped, 141) holds the
//     14 extended-art ones the rule takes;
//   • with the rule taken out of the registry, every printing the unit
//     fixtures hold lands exactly as with it on every list where the frame
//     isn't verified, and only the rule's printings move where it is.
// ---------------------------------------------------------------------------

const PRINTINGS = Object.fromEntries(
  Object.entries((fixture as { printings: Record<string, unknown> }).printings).map(([key, raw]) => [key, scryfallCardSchema.parse(raw) as ScryfallCard]),
);
const printing = (key: string) => {
  const card = PRINTINGS[key];
  if (!card) throw new Error(`no captured printing ${key}`);
  return card;
};

/** Production's verified combos (supabase/seed.sql's frame_reviews block). */
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of FRAME_COLOR_KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  return out;
}
const PROD = productionKeys();
const UBXV = FRAME_COLOR_KEYS.map((k) => frameComboKey("extendedartubvehicle", k));
const STATES: Record<string, ReadonlySet<string>> = {
  prod: PROD,
  none: new Set(),
  "prod+ubxvehicle": new Set([...PROD, ...UBXV]),
  all: new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)))),
};
/** The lists on which the frame is verified (and so a landing may move). */
const WITH_FRAME = new Set(["prod+ubxvehicle", "all"]);

/** The 14 extended-art Universes Beyond Vehicles (Scryfall 2026-12-10,
 *  `t:vehicle frame:extendedart stamp:triangle`). */
const EXTENDED = [
  "who-389", "who-455", "who-458", "who-980", "who-1046", "who-1049",
  "pip-370", "pip-431", "pip-436", "pip-898", "pip-959", "pip-964",
  "acr-167", "fic-116",
].sort();

/** What the bordered Vehicle frame stand-in says while the rule's own frame
 *  waits for its tick (vehicleDressStandIn, lib/scryfall/frame-signatures.ts). */
const STAND_IN_REASON = "PipGlyph's Universes Beyond extended-art Vehicle frame isn't verified in this colour yet, so the card lands on the bordered Vehicle frame for now";

const colourOf = (card: ScryfallCard) => {
  const colours = card.colors ?? [];
  return colours.length === 0 ? "c" : colours.length > 1 ? "m" : colours[0]!.toLowerCase();
};

describe("the registry's ub/extendedart/vehicle rule", () => {
  it("sits before the Universes Beyond extended-art rule and the extended-art rule, which keep the rest", () => {
    expect(FRAME_SIGNATURE_KEYS).toContain("ub/extendedart/vehicle");
    expect(FRAME_SIGNATURE_KEYS.indexOf("ub/extendedart/vehicle")).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("ub/extendedart"));
    expect(FRAME_SIGNATURE_KEYS.indexOf("ub/extendedart/vehicle")).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("extendedart"));
  });

  it("takes the 14 extended-art Universes Beyond Vehicles of the 141 and nothing else — never the 2026 oval-stamped ones", () => {
    expect(Object.keys(PRINTINGS)).toHaveLength(141);
    const taken = Object.entries(PRINTINGS)
      .filter(([, card]) => frameMatchFromScryfall(card).signature === "ub/extendedart/vehicle")
      .map(([key]) => key)
      .sort();
    expect(taken).toEqual(EXTENDED);
    for (const key of ["tmt-278", "msc-321", "msc-347", "msc-426", "msc-433", "msc-444", "msc-458", "msh-404", "hob-291"]) {
      expect(frameMatchFromScryfall(printing(key)).signature, key).not.toBe("ub/extendedart/vehicle");
    }
  });

  it.each(EXTENDED)("%s: the extended-art frame as before, the Vehicle frame where that isn't verified — exact on the extended-art Universes Beyond Vehicle once that is", (key) => {
    const card = printing(key);
    const colour = colourOf(card);
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({
      signature: "ub/extendedart/vehicle",
      status: "nearest",
      template: "extendedart",
      reason: "PipGlyph's Universes Beyond extended-art Vehicle frame isn't verified yet",
      blockedBy: "4.25",
      onceVerified: "extendedartubvehicle",
      onceVerifiedMatch: { status: "exact", reason: null },
      // The extended-art Vehicles' stand-in, as the extended-art rule names
      // it — with its own words (the TODO 4.5f follow-up).
      landOnOnceVerified: { template: "m15vehicle", reason: STAND_IN_REASON },
    });
    expect(match.onceVerifiedFallback).toBeUndefined();
    // Production's list (the extended-art frame ticked): the extended-art
    // frame, nearest — the landing main gave it.
    const onProd = withVerification(match, colour, PROD);
    expect(onProd).toMatchObject({ status: "nearest", template: "extendedart" });
    expect(finalizeImportMatch(mapScryfallToFormPatch(card), PROD).frame_template).toBe("extendedart");
    // …and finalizing twice is finalizing once.
    const twice = finalizeImportMatch(finalizeImportMatch(mapScryfallToFormPatch(card), PROD), PROD);
    expect(twice.frame_template).toBe("extendedart");
    expect(twice.frame_match).toEqual(finalizeImportMatch(mapScryfallToFormPatch(card), PROD).frame_match);
    // The extended-art frame not ticked in the colour, the Vehicle frame is:
    // the Vehicle frame (the stand-in), as main.
    const vehicleOnly = new Set([...PROD].filter((k) => !k.startsWith("extendedart/")));
    expect(finalizeImportMatch(mapScryfallToFormPatch(card), vehicleOnly).frame_template).toBe("m15vehicle");
    // …saying why, and waiting for the Universes Beyond extended-art Vehicle
    // frame's tick (the request log's "Not yet verified").
    const standIn = withVerification(match, colour, vehicleOnly);
    expect(standIn).toMatchObject({ status: "nearest", landOn: "m15vehicle", reason: STAND_IN_REASON, unverified: true });
    // A second pass reads the very same answer, words included.
    expect(withVerification(standIn, colour, vehicleOnly)).toEqual(standIn);
    // Ticked in the colour: exact (the floating crown, the split and the stamp are drawn).
    const ticked = withVerification(match, colour, STATES["prod+ubxvehicle"]!);
    expect(ticked).toMatchObject({ status: "exact", template: "extendedartubvehicle", reason: null });
    expect(ticked.gaps).toBeUndefined();
    // Ticked in another colour only: nothing moves.
    const other = colour === "r" ? "w" : "r";
    expect(finalizeImportMatch(mapScryfallToFormPatch(card), new Set([...PROD, frameComboKey("extendedartubvehicle", other)])).frame_template).toBe("extendedart");
    // The patch: the frame follows, the triangle stamp named.
    const patch = mapScryfallToFormPatch(card);
    expect(finalizeImportMatch(patch, STATES["prod+ubxvehicle"]!).frame_template).toBe("extendedartubvehicle");
    expect(patch.printed_stamp).toBe("triangle");
  });

  it("the two-colour Jackdaw (ACR #167, u|r) and the legends name their pieces", () => {
    const jackdaw = mapScryfallToFormPatch(printing("acr-167"));
    expect(jackdaw.printed_two_color).toBe(true);
    expect(jackdaw.printed_crown).toBe(true);
    expect(mapScryfallToFormPatch(printing("who-455")).printed_crown).toBe(true);
    expect(mapScryfallToFormPatch(printing("who-458")).printed_crown).toBeFalsy();
  });

  it("every other Universes Beyond Vehicle keeps its rule and its landing, whatever is ticked", () => {
    const others = Object.keys(PRINTINGS).filter((key) => !EXTENDED.includes(key));
    expect(others).toHaveLength(127);
    for (const key of others) {
      const card = printing(key);
      const match = frameMatchFromScryfall(card);
      expect(match.signature, key).not.toBe("ub/extendedart/vehicle");
      expect(match.onceVerified, key).not.toBe("extendedartubvehicle");
      for (const verified of Object.values(STATES)) {
        const after = withVerification(match, colourOf(card), verified);
        expect(after.landOn ?? after.template, key).not.toBe("extendedartubvehicle");
      }
    }
  });
});

describe("the frame request log", () => {
  const TICKED = STATES["prod+ubxvehicle"]!;

  it("logs a printing that waits for the tick as 'Not yet verified' — never as a frame to build", () => {
    for (const key of EXTENDED) {
      const patch = mapScryfallToFormPatch(printing(key));
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: PROD }), key).toMatchObject({
        signature: "ub/extendedart/vehicle",
        status: "nearest",
        cause: "unverified",
        template: "extendedart",
      });
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: new Set() }), key).toMatchObject({
        signature: "ub/extendedart/vehicle",
        cause: "unverified",
        template: "extendedart",
      });
      // Ticked in its colour: exact, nothing to log.
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: TICKED }), key).toBeNull();
    }
  });

  it("logs a printing on the Vehicle frame stand-in as 'Not yet verified' too — the import's own patch and the creator's", () => {
    // The extended-art frame not ticked in the colour, the Vehicle frame is
    // (TODO 4.5f, #909's check: main logged it as a frame to build).
    const vehicleOnly = new Set([...PROD].filter((k) => !k.startsWith("extendedart/")));
    for (const key of EXTENDED) {
      const patch = mapScryfallToFormPatch(printing(key));
      const expected = { signature: "ub/extendedart/vehicle", status: "nearest", cause: "unverified", template: "m15vehicle" };
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: vehicleOnly }), key).toMatchObject(expected);
      const named = finalizeImportMatch(patch, vehicleOnly);
      expect(named.frame_match, key).toMatchObject({ landOn: "m15vehicle", reason: STAND_IN_REASON, unverified: true });
      expect(
        frameRequestFromImport(named, { artImported: false, source: "import", verifiedKeys: vehicleOnly, landedTemplate: named.frame_template }),
        key,
      ).toMatchObject(expected);
    }
  });
});

/** JSON with its keys sorted: the same outcome however its object was built. */
function canonical(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : v,
    ) ?? "null"
  );
}
const hash = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex").slice(0, 16);
const REART_CHOICES: typeof DEFAULT_BULK_CHOICES = { ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" };

/** A printing's landing on one list — everything but the registry's match:
 *  the creator's import, the AI deck remix, Bulk Customize and Re-art. */
function landingHash(card: ScryfallCard, verified: ReadonlySet<string>): string {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: verified };
  const { frame_match: match, ...patch } = finalized as typeof finalized & { frame_match?: Record<string, unknown> };
  return hash({
    import: patch,
    landing: match ? (match.landOn ?? match.template ?? null) : null,
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  });
}

describe("the rule moves the extended-art Universes Beyond Vehicles' landing and nothing else", () => {
  it("without it, every fixture printing lands the same wherever the frame isn't verified — and where it is, only the rule's printings move", () => {
    const printings = allFixturePrintings();
    expect(printings.size).toBeGreaterThan(4000);
    const outcomes = () =>
      new Map([...printings].map(([key, card]) => [key, Object.fromEntries(Object.entries(STATES).map(([state, verified]) => [state, landingHash(card, verified)]))]));
    const withRule = outcomes();

    const rules = FRAME_SIGNATURE_RULES as unknown as { key: string }[];
    const at = rules.findIndex((rule) => rule.key === "ub/extendedart/vehicle");
    expect(at).toBeGreaterThanOrEqual(0);
    const [removed] = rules.splice(at, 1);
    let without = new Map<string, Record<string, string>>();
    try {
      without = outcomes();
    } finally {
      rules.splice(at, 0, removed!);
    }
    expect(FRAME_SIGNATURE_RULES.some((rule) => rule.key === "ub/extendedart/vehicle")).toBe(true);

    const changed: string[] = [];
    const moved = new Set<string>();
    let taken = 0;
    for (const [key, card] of printings) {
      const ours = frameMatchFromScryfall(card).signature === "ub/extendedart/vehicle";
      if (ours) taken += 1;
      for (const state of Object.keys(STATES)) {
        if (withRule.get(key)![state] === without.get(key)![state]) continue;
        if (ours && WITH_FRAME.has(state)) moved.add(key);
        else changed.push(`${key} (${state})`);
      }
    }
    expect(changed).toEqual([]);
    // The fixture's 14, the reference fixture's eight references and PIP
    // #964 / WHO #1046 in 4.25's extended-art fixture — and every one of
    // them moves once the frame is verified.
    expect(taken).toBe(24);
    expect(moved.size).toBe(taken);
  }, 1_800_000);
});
