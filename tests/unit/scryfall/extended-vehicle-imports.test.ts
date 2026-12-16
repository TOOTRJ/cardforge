import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/extended-vehicle-printings.json";
import ubFixture from "./fixtures/ub-vehicle-printings.json";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { frameRequestAnswered, frameRequestFromImport } from "@/lib/frames/frame-requests";
import { answeredSignaturePairs } from "@/lib/frames/requested-frames";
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
// The extended-art Vehicle in the regular dress (TODO 4.5f, 2026-12-10): the
// registry's `extendedart/vehicle` rule names `extendedartvehicle` once it is
// verified in the card's colour — exact — and until then the import lands
// where it did before the frame existed (the `extendedart` rule's `vehicle`
// gap): the extended-art frame, nearest — and, where THAT isn't verified in
// the colour, the bordered Vehicle frame once it is (the rule keeps the
// extended-art Vehicles' `landOnOnceVerified`) — the answer saying the
// extended-art Vehicle frame isn't verified yet (`unverified`: the request
// log's "Not yet verified").
//   • fixtures/extended-vehicle-printings.json holds the 26 extended-art
//     Vehicles of the regular dress (NEC / NEO 2022 → DFT 2025), and
//     ub-vehicle-printings.json the 9 oval-stamped Universes Beyond ones of
//     2026 (TMT, MSC, MSH, HOB) — the rule's 35 — and the 14 triangle-stamped
//     ones `ub/extendedart/vehicle` keeps;
//   • with the rule taken out of the registry, every printing the unit
//     fixtures hold lands exactly as with it on every list where the frame
//     isn't verified, and only the rule's printings move where it is.
// ---------------------------------------------------------------------------

const parse = (raw: unknown) => scryfallCardSchema.parse(raw) as ScryfallCard;
const REGULAR = Object.fromEntries(Object.entries((fixture as { printings: Record<string, unknown> }).printings).map(([key, raw]) => [key, parse(raw)]));
const UB = Object.fromEntries(Object.entries((ubFixture as { printings: Record<string, unknown> }).printings).map(([key, raw]) => [key, parse(raw)]));
const PRINTINGS: Record<string, ScryfallCard> = { ...UB, ...REGULAR };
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
const XV = FRAME_COLOR_KEYS.map((k) => frameComboKey("extendedartvehicle", k));
const STATES: Record<string, ReadonlySet<string>> = {
  prod: PROD,
  none: new Set(),
  "prod+xvehicle": new Set([...PROD, ...XV]),
  all: new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)))),
};
/** The lists on which the frame is verified (and so a landing may move). */
const WITH_FRAME = new Set(["prod+xvehicle", "all"]);

/** The 35 extended-art Vehicles outside the triangle dress (Scryfall
 *  2026-12-10, `t:vehicle frame:extendedart -stamp:triangle`). */
const REGULAR_KEYS = [
  "nec-39", "nec-49", "nec-76", "neo-448", "neo-458", "neo-497", "neo-499", "neo-500",
  "ncc-158", "ncc-184", "snc-408", "snc-424", "snc-438", "snc-440", "clb-598", "moc-108",
  "lcc-43", "lci-365", "lci-376", "lci-384", "mkc-338", "mkm-417", "otc-66", "m3c-56", "blc-71", "dft-423",
];
const UB_OVAL_KEYS = ["tmt-278", "msc-321", "msc-347", "msc-426", "msc-433", "msc-444", "msc-458", "msh-404", "hob-291"];
const EXTENDED = [...REGULAR_KEYS, ...UB_OVAL_KEYS].sort();
/** …and the 14 the Universes Beyond extended-art Vehicle rule keeps. */
const TRIANGLE = [
  "who-389", "who-455", "who-458", "who-980", "who-1046", "who-1049",
  "pip-370", "pip-431", "pip-436", "pip-898", "pip-959", "pip-964",
  "acr-167", "fic-116",
];

/** What the bordered Vehicle frame stand-in says while the rule's own frame
 *  waits for its tick (vehicleDressStandIn, lib/scryfall/frame-signatures.ts). */
const STAND_IN_REASON = "PipGlyph's extended-art Vehicle frame isn't verified in this colour yet, so the card lands on the bordered Vehicle frame for now";

const colourOf = (card: ScryfallCard) => {
  const colours = card.colors ?? [];
  return colours.length === 0 ? "c" : colours.length > 1 ? "m" : colours[0]!.toLowerCase();
};

describe("the registry's extendedart/vehicle rule", () => {
  it("sits before the extended-art rule, after the Universes Beyond one", () => {
    expect(FRAME_SIGNATURE_KEYS).toContain("extendedart/vehicle");
    expect(FRAME_SIGNATURE_KEYS.indexOf("extendedart/vehicle")).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("extendedart"));
    expect(FRAME_SIGNATURE_KEYS.indexOf("extendedart/vehicle")).toBeGreaterThan(FRAME_SIGNATURE_KEYS.indexOf("ub/extendedart/vehicle"));
  });

  it("takes the 35 extended-art Vehicles outside the triangle dress and nothing else of the fixtures", () => {
    expect(Object.keys(REGULAR).sort()).toEqual([...REGULAR_KEYS].sort());
    const taken = Object.entries(PRINTINGS)
      .filter(([, card]) => frameMatchFromScryfall(card).signature === "extendedart/vehicle")
      .map(([key]) => key)
      .sort();
    expect(taken).toEqual(EXTENDED);
    // The triangle-stamped ones keep the Universes Beyond extended-art Vehicle's rule.
    for (const key of TRIANGLE) expect(frameMatchFromScryfall(printing(key)).signature, key).toBe("ub/extendedart/vehicle");
  });

  it.each(EXTENDED)("%s: the extended-art frame as before, the Vehicle frame where that isn't verified — exact on the extended-art Vehicle once that is", (key) => {
    const card = printing(key);
    const colour = colourOf(card);
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({
      signature: "extendedart/vehicle",
      status: "nearest",
      template: "extendedart",
      reason: "PipGlyph's extended-art Vehicle frame isn't verified yet",
      blockedBy: "4.5f",
      onceVerified: "extendedartvehicle",
      onceVerifiedMatch: { status: "exact", reason: null },
      // The extended-art Vehicles' stand-in, as the extended-art rule names
      // it — with its own words (main's `+vehicle` gap said them; #909's
      // rule had dropped them, the TODO 4.5f follow-up).
      landOnOnceVerified: { template: "m15vehicle", reason: STAND_IN_REASON },
    });
    expect(match.onceVerifiedFallback).toBeUndefined();
    // Production's list and the dev database's (the extended-art frame
    // ticked in every colour): the extended-art frame, nearest — the landing
    // main gave it.
    expect(withVerification(match, colour, PROD)).toMatchObject({ status: "nearest", template: "extendedart" });
    expect(finalizeImportMatch(mapScryfallToFormPatch(card), PROD).frame_template).toBe("extendedart");
    // …and finalizing twice is finalizing once.
    const once = finalizeImportMatch(mapScryfallToFormPatch(card), PROD);
    const twice = finalizeImportMatch(once, PROD);
    expect(twice.frame_template).toBe("extendedart");
    expect(twice.frame_match).toEqual(once.frame_match);
    // Nothing ticked: the extended-art frame, as main.
    expect(finalizeImportMatch(mapScryfallToFormPatch(card), new Set()).frame_template).toBe("extendedart");
    // The extended-art frame not ticked in the colour, the Vehicle frame is:
    // the Vehicle frame (the stand-in), as main.
    const vehicleOnly = new Set([...PROD].filter((k) => !k.startsWith("extendedart/")));
    expect(finalizeImportMatch(mapScryfallToFormPatch(card), vehicleOnly).frame_template).toBe("m15vehicle");
    // …saying why, and waiting for the extended-art Vehicle frame's tick
    // (the request log's "Not yet verified"), in ONE pass as in two.
    const standIn = withVerification(match, colour, vehicleOnly);
    expect(standIn).toMatchObject({ status: "nearest", template: "extendedart", landOn: "m15vehicle", reason: STAND_IN_REASON, unverified: true });
    // A second pass (the creator's request log, a remix re-finalizing)
    // reads the very same answer, words included.
    expect(withVerification(standIn, colour, vehicleOnly)).toEqual(standIn);
    // Ticked in the colour: exact (the floating crown, the split, the stamp
    // and the collector line are drawn).
    const ticked = withVerification(match, colour, STATES["prod+xvehicle"]!);
    expect(ticked).toMatchObject({ status: "exact", template: "extendedartvehicle", reason: null });
    expect(ticked.gaps).toBeUndefined();
    // Ticked in another colour only: nothing moves.
    const other = colour === "r" ? "w" : "r";
    expect(finalizeImportMatch(mapScryfallToFormPatch(card), new Set([...PROD, frameComboKey("extendedartvehicle", other)])).frame_template).toBe("extendedart");
    // The patch: the frame follows, the oval stamp named.
    const patch = mapScryfallToFormPatch(card);
    expect(finalizeImportMatch(patch, STATES["prod+xvehicle"]!).frame_template).toBe("extendedartvehicle");
    expect(patch.printed_stamp).toBe("oval");
  });

  it("the pairs and the legends name their pieces; the collector line follows the printing's era", () => {
    for (const key of ["nec-76", "lci-384", "mkm-417"]) expect(mapScryfallToFormPatch(printing(key)).printed_two_color, key).toBe(true);
    for (const key of ["nec-76", "lcc-43", "lci-384", "msc-347", "msc-433"]) expect(mapScryfallToFormPatch(printing(key)).printed_crown, key).toBe(true);
    expect(mapScryfallToFormPatch(printing("neo-499")).printed_crown).toBeFalsy();
    for (const key of ["nec-39", "neo-448", "ncc-158", "snc-424", "clb-598"]) expect(mapScryfallToFormPatch(printing(key)).printed_collector, key).toBe("2015");
    for (const key of ["moc-108", "lci-365", "mkm-417", "blc-71", "msc-321"]) expect(mapScryfallToFormPatch(printing(key)).printed_collector, key).toBe("2023");
  });

  it("no fixture printing reaches the old extendedart+vehicle signature any more", () => {
    const old: string[] = [];
    for (const [key, card] of allFixturePrintings()) if (frameMatchFromScryfall(card).signature === "extendedart+vehicle") old.push(key);
    expect(old).toEqual([]);
  });

  it("every other Vehicle the fixtures hold keeps its rule and its landing, whatever is ticked", () => {
    const others = Object.keys(PRINTINGS).filter((key) => !EXTENDED.includes(key));
    expect(others).toHaveLength(Object.keys(UB).length - UB_OVAL_KEYS.length);
    for (const key of others) {
      const card = printing(key);
      const match = frameMatchFromScryfall(card);
      expect(match.signature, key).not.toBe("extendedart/vehicle");
      expect(match.onceVerified, key).not.toBe("extendedartvehicle");
      for (const verified of Object.values(STATES)) {
        const after = withVerification(match, colourOf(card), verified);
        expect(after.landOn ?? after.template, key).not.toBe("extendedartvehicle");
      }
    }
  });

  it("an etched or inverted extended-art Vehicle (none printed) keeps the extended-art rule and its gaps", () => {
    const base = printing("neo-499");
    for (const [label, over] of [
      ["etched", { frame_effects: ["extendedart", "etched"], finishes: ["etched"] }],
      ["inverted", { frame_effects: ["extendedart", "inverted"] }],
    ] as const) {
      const card = scryfallCardSchema.parse({ ...base, id: "00000000-0000-4000-8000-000000000499", collector_number: "9499", ...over }) as ScryfallCard;
      const match = frameMatchFromScryfall(card);
      expect(match.signature, label).not.toBe("extendedart/vehicle");
      expect(match.onceVerified, label).not.toBe("extendedartvehicle");
      expect(withVerification(match, "c", STATES.all!).template, label).not.toBe("extendedartvehicle");
    }
  });

  it("a white-bordered, double-faced, reversible or meld extended-art Vehicle (none printed) never takes the rule", () => {
    const base = printing("neo-499");
    const face = (over: Record<string, unknown>) => ({
      object: "card_face",
      name: base.name,
      mana_cost: base.mana_cost,
      type_line: base.type_line,
      oracle_text: base.oracle_text,
      colors: [],
      power: base.power,
      toughness: base.toughness,
      ...over,
    });
    const back = face({ name: "Probe Back", mana_cost: "", type_line: "Artifact Creature — Construct", oracle_text: "Trample", power: "6", toughness: "6" });
    for (const [label, over] of [
      ["white border", { border_color: "white" }],
      ["transform", { layout: "transform", card_faces: [face({}), back], frame_effects: ["extendedart", "sunmoondfc"] }],
      ["modal", { layout: "modal_dfc", card_faces: [face({}), back] }],
      // (A transform or modal printing is the double-faced gap's before this
      // rule; a reversible card and a meld half are layouts no earlier rule
      // takes — the rule's `layouts: ["normal"]` keeps them out.)
      ["reversible card", { layout: "reversible_card", card_faces: [face({}), face({})] }],
      ["meld", { layout: "meld" }],
    ] as const) {
      const card = scryfallCardSchema.parse({ ...base, id: "00000000-0000-4000-8000-0000000004b9", collector_number: "9599", ...over }) as ScryfallCard;
      const match = frameMatchFromScryfall(card);
      expect(match.signature, label).not.toBe("extendedart/vehicle");
      expect(match.onceVerified, label).not.toBe("extendedartvehicle");
      expect(withVerification(match, "c", STATES.all!).template, label).not.toBe("extendedartvehicle");
    }
  });

  it("a hybrid Vehicle (none printed) stays nearest on it once verified: the frame draws no hybrid dress", () => {
    const base = printing("mkm-417");
    const hybrid = scryfallCardSchema.parse({ ...base, id: "00000000-0000-4000-8000-0000000004a7", collector_number: "9417", mana_cost: "{1}{U/R}{U/R}" }) as ScryfallCard;
    const ticked = withVerification(frameMatchFromScryfall(hybrid), "m", new Set([...PROD, frameComboKey("extendedartvehicle", "m")]));
    expect(ticked).toMatchObject({ status: "nearest", template: "extendedartvehicle", gaps: ["two-colour-hybrid"] });
    // …while the printed pair (gold bars, the split box) is exact there.
    expect(withVerification(frameMatchFromScryfall(base), "m", new Set([...PROD, frameComboKey("extendedartvehicle", "m")]))).toMatchObject({ status: "exact", template: "extendedartvehicle" });
  });

  it("a pair lands on its pair key's frame: the verification key is the gold `m`", () => {
    for (const key of ["nec-76", "lci-384", "mkm-417"]) {
      const card = printing(key);
      expect(colourOf(card)).toBe("m");
      const ticked = withVerification(frameMatchFromScryfall(card), "m", new Set([...PROD, frameComboKey("extendedartvehicle", "m")]));
      expect(ticked).toMatchObject({ status: "exact", template: "extendedartvehicle" });
    }
  });
});

describe("the frame request log", () => {
  const TICKED = STATES["prod+xvehicle"]!;

  it("logs a printing that waits for the tick as 'Not yet verified' — never as a frame to build", () => {
    for (const key of EXTENDED) {
      const patch = mapScryfallToFormPatch(printing(key));
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: PROD }), key).toMatchObject({
        signature: "extendedart/vehicle",
        status: "nearest",
        cause: "unverified",
        template: "extendedart",
      });
      // Ticked in its colour: exact, nothing to log.
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: TICKED }), key).toBeNull();
    }
  });

  it("logs a printing on the Vehicle frame stand-in as 'Not yet verified' too — the import's own patch and the creator's", () => {
    // The extended-art frame not ticked in the colour, the Vehicle frame is
    // (TODO 4.5f, #909's check: main logged it as a frame to build — a
    // 'missing' row — from the importer's patch).
    const vehicleOnly = new Set([...PROD].filter((k) => !k.startsWith("extendedart/")));
    for (const key of EXTENDED) {
      const patch = mapScryfallToFormPatch(printing(key));
      const expected = { signature: "extendedart/vehicle", status: "nearest", cause: "unverified", template: "m15vehicle" };
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: vehicleOnly }), key).toMatchObject(expected);
      // /api/scryfall/named finalizes the patch and the creator logs it
      // against the list again (finalizing twice).
      const named = finalizeImportMatch(patch, vehicleOnly);
      expect(named.frame_match, key).toMatchObject({ landOn: "m15vehicle", reason: STAND_IN_REASON, unverified: true });
      expect(
        frameRequestFromImport(named, { artImported: false, source: "import", verifiedKeys: vehicleOnly, landedTemplate: named.frame_template }),
        key,
      ).toMatchObject(expected);
      // The extended-art Vehicle frame ticked in another colour only: still waiting.
      const other = colourOf(printing(key)) === "r" ? "w" : "r";
      expect(
        frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: new Set([...vehicleOnly, frameComboKey("extendedartvehicle", other)]) }),
        key,
      ).toMatchObject(expected);
    }
  });

  it("…but a printing the extended-art Vehicle frame would draw only NEAREST stays a frame to build on the stand-in (a hybrid Vehicle, none printed)", () => {
    const base = printing("mkm-417");
    const hybrid = scryfallCardSchema.parse({ ...base, id: "00000000-0000-4000-8000-0000000004a8", collector_number: "9418", mana_cost: "{1}{U/R}{U/R}" }) as ScryfallCard;
    const vehicleOnly = new Set([...PROD].filter((k) => !k.startsWith("extendedart/")));
    const after = withVerification(frameMatchFromScryfall(hybrid), "m", vehicleOnly);
    // (…its rule's own words: the extended-art Vehicle frame is no answer to
    // it either — never "isn't verified in this colour yet".)
    expect(after).toMatchObject({ status: "nearest", landOn: "m15vehicle", reason: "PipGlyph's extended-art Vehicle frame isn't verified yet" });
    expect(after.unverified).toBeUndefined();
    expect(frameRequestFromImport(mapScryfallToFormPatch(hybrid), { artImported: false, source: "import", verifiedKeys: vehicleOnly })).toMatchObject({ cause: "missing", template: "m15vehicle" });
  });

  it("answers the old extendedart+vehicle rows once the frame is verified in every printed colour", () => {
    const rows = ["extendedart", "m15vehicle"].map((template) => ({ signature: "extendedart+vehicle", template, setCode: "neo" }));
    for (const row of rows) {
      expect(frameRequestAnswered(row, PROD), row.template).toBe(false);
      // Ticked in some colours only: still open (a row carries no colour).
      expect(frameRequestAnswered(row, new Set([...PROD, frameComboKey("extendedartvehicle", "c"), frameComboKey("extendedartvehicle", "u")])), row.template).toBe(false);
      // Every colour an extended-art Vehicle prints in: all seven.
      expect(frameRequestAnswered(row, TICKED), row.template).toBe(true);
      expect(answeredSignaturePairs(TICKED), row.template).toContain(`extendedart+vehicle|${row.template}`);
      expect(answeredSignaturePairs(PROD), row.template).not.toContain(`extendedart+vehicle|${row.template}`);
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

describe("the rule moves the extended-art Vehicles' landing and nothing else", () => {
  it("without it, every fixture printing lands the same wherever the frame isn't verified — and where it is, only the rule's printings move", () => {
    const printings = allFixturePrintings();
    expect(printings.size).toBeGreaterThan(4000);
    const outcomes = () =>
      new Map([...printings].map(([key, card]) => [key, Object.fromEntries(Object.entries(STATES).map(([state, verified]) => [state, landingHash(card, verified)]))]));
    const withRule = outcomes();

    const rules = FRAME_SIGNATURE_RULES as unknown as { key: string }[];
    const at = rules.findIndex((rule) => rule.key === "extendedart/vehicle");
    expect(at).toBeGreaterThanOrEqual(0);
    const [removed] = rules.splice(at, 1);
    let without = new Map<string, Record<string, string>>();
    try {
      without = outcomes();
    } finally {
      rules.splice(at, 0, removed!);
    }
    expect(FRAME_SIGNATURE_RULES.some((rule) => rule.key === "extendedart/vehicle")).toBe(true);

    const changed: string[] = [];
    const moved = new Set<string>();
    let taken = 0;
    for (const [key, card] of printings) {
      const ours = frameMatchFromScryfall(card).signature === "extendedart/vehicle";
      if (ours) taken += 1;
      for (const state of Object.keys(STATES)) {
        if (withRule.get(key)![state] === without.get(key)![state]) continue;
        if (ours && WITH_FRAME.has(state)) moved.add(key);
        else changed.push(`${key} (${state})`);
      }
    }
    expect(changed).toEqual([]);
    // The two fixtures' 35, the frame's 13 references in reference-printings
    // .json and extendedart's own colourless reference there (NEO #497
    // Mechtitan Core) — and every one of them moves once the frame is
    // verified.
    expect(taken).toBe(49);
    expect(moved.size).toBe(taken);
  }, 1_800_000);
});
