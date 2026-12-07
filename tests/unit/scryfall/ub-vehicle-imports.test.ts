import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ub-vehicle-printings.json";
import { frameComboKey, FRAME_COLOR_KEYS } from "@/lib/cards/frame-reference-registry";
import { colorWord } from "@/components/cards/frame-layer";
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
// The Universes Beyond Vehicle (TODO 4.25 follow-up, owner approval
// 2026-12-07): the registry's `ub/vehicle` rule names `m15ubvehicle` once it
// is verified in the card's colour — exact — and until then the import lands
// where it did before the frame existed (the `vehicle/2015` rule's
// `universes-beyond` gap): the Vehicle frame where IT is verified
// (`onceVerifiedFallback`), else the artifact frame — the answer saying the
// Universes Beyond Vehicle isn't verified in the colour yet (`unverified`:
// the request log's "Not yet verified").
//   • fixtures/ub-vehicle-printings.json: every Vehicle printing Scryfall
//     lists as Universes Beyond or triangle-stamped (141, 2026-12-06) — the
//     44 plain ones the rule takes and every other dress;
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
const UBV = FRAME_COLOR_KEYS.map((k) => frameComboKey("m15ubvehicle", k));
const STATES: Record<string, ReadonlySet<string>> = {
  prod: PROD,
  none: new Set(),
  "prod+ubvehicle": new Set([...PROD, ...UBV]),
  all: new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)))),
};
/** The lists on which the frame is verified (and so a landing may move). */
const WITH_FRAME = new Set(["prod+ubvehicle", "all"]);

/** The 44 plain printings the rule takes (Scryfall 2026-12-06). */
const PLAIN = [
  "40k-156", "40k-156★", "40k-158", "40k-158★", "40k-160", "40k-160★", "40k-161", "40k-161★", "40k-162", "40k-162★",
  "40k-163", "40k-163★", "40k-167", "40k-167★",
  "ltr-89", "pf23-4",
  "who-93", "who-171", "who-177", "who-179", "who-187", "who-698", "who-776", "who-782", "who-784", "who-792",
  "pip-22", "pip-128", "pip-141", "pip-550", "pip-656", "pip-669",
  "acr-58", "acr-68",
  "fin-24", "fin-47", "fin-60", "fin-64", "fin-110", "fin-252", "fin-267",
  "fic-45", "pfin-60s", "pfin-267s",
].sort();

const colourOf = (card: ScryfallCard) => {
  const colours = card.colors ?? [];
  return colours.length === 0 ? "c" : colours.length > 1 ? "m" : colours[0]!.toLowerCase();
};

describe("the registry's ub/vehicle rule", () => {
  it("sits before the Vehicle rule, which keeps its Universes Beyond gap for the rest", () => {
    expect(FRAME_SIGNATURE_KEYS).toContain("ub/vehicle");
    expect(FRAME_SIGNATURE_KEYS).toContain("vehicle/2015+universes-beyond");
    expect(FRAME_SIGNATURE_KEYS.indexOf("ub/vehicle")).toBeLessThan(FRAME_SIGNATURE_KEYS.indexOf("vehicle/2015+universes-beyond"));
  });

  it("takes the 44 plain Universes Beyond Vehicles of the 141 and nothing else", () => {
    expect(Object.keys(PRINTINGS)).toHaveLength(141);
    const taken = Object.entries(PRINTINGS)
      .filter(([, card]) => frameMatchFromScryfall(card).signature === "ub/vehicle")
      .map(([key]) => key)
      .sort();
    expect(taken).toEqual(PLAIN);
  });

  it.each(PLAIN)("%s: the Vehicle frame where it is verified, the artifact frame where it isn't — exact on the Universes Beyond Vehicle once that is", (key) => {
    const card = printing(key);
    const colour = colourOf(card);
    const match = frameMatchFromScryfall(card);
    expect(match).toMatchObject({
      signature: "ub/vehicle",
      status: "nearest",
      template: "m15artifact",
      reason: "PipGlyph's Universes Beyond Vehicle frame isn't verified yet",
      blockedBy: "4.25",
      onceVerified: "m15ubvehicle",
      onceVerifiedMatch: { status: "exact", reason: null },
      onceVerifiedFallback: {
        template: "m15vehicle",
        match: {
          status: "nearest",
          reason: "this printing wears the Universes Beyond dress, which PipGlyph draws on its plain spell, artifact and land frames only",
          blockedBy: "4.25",
          gaps: ["universes-beyond"],
        },
      },
    });
    // Production's list (the Vehicle frame ticked in every colour): the
    // Vehicle frame, nearest, the dress its gap — the landing main gave it —
    // the answer saying what it waits for (the frame is built: a tick).
    const onProd = withVerification(match, colour, PROD);
    expect(onProd).toMatchObject({
      status: "nearest",
      template: "m15vehicle",
      reason: `PipGlyph's Universes Beyond Vehicle frame isn't verified in ${colorWord(colour)} yet`,
      unverified: true,
      gaps: ["universes-beyond"],
    });
    expect(onProd.blockedBy).toBeUndefined();
    // …and finalizing twice is finalizing once (never read back as an exact
    // match downgraded).
    const twice = finalizeImportMatch(finalizeImportMatch(mapScryfallToFormPatch(card), PROD), PROD);
    expect(twice.frame_template).toBe("m15vehicle");
    expect(twice.frame_match).toEqual(finalizeImportMatch(mapScryfallToFormPatch(card), PROD).frame_match);
    // Nothing ticked: the artifact frame, "not yet verified".
    expect(withVerification(match, colour, new Set())).toMatchObject({ status: "nearest", template: "m15artifact", unverified: true });
    // Ticked in the colour: exact (the crown, the split and the stamp are drawn).
    const ticked = withVerification(match, colour, STATES["prod+ubvehicle"]!);
    expect(ticked).toMatchObject({ status: "exact", template: "m15ubvehicle", reason: null });
    expect(ticked.gaps).toBeUndefined();
    // Ticked in another colour only: nothing moves.
    const other = colour === "u" ? "r" : "u";
    expect(withVerification(match, colour, new Set([...PROD, frameComboKey("m15ubvehicle", other)]))).toMatchObject({ template: "m15vehicle" });
    // The patch: the frame follows, and every other field is the landing's
    // own (the crown and the split switched on where the printing wears them).
    const patch = mapScryfallToFormPatch(card);
    expect(finalizeImportMatch(patch, PROD).frame_template).toBe("m15vehicle");
    expect(finalizeImportMatch(patch, STATES["prod+ubvehicle"]!).frame_template).toBe("m15ubvehicle");
    expect(patch.printed_stamp).toBe("triangle");
  });

  it("the two-colour Jackdaw (ACR #58, u|r) and the legends name their pieces", () => {
    const jackdaw = mapScryfallToFormPatch(printing("acr-58"));
    expect(jackdaw.printed_two_color).toBe(true);
    expect(jackdaw.printed_crown).toBe(true);
    expect(mapScryfallToFormPatch(printing("who-171")).printed_crown).toBe(true);
    expect(mapScryfallToFormPatch(printing("who-177")).printed_crown).toBeFalsy();
  });

  it("every other Universes Beyond Vehicle keeps its rule and its landing, whatever is ticked", () => {
    const others = Object.keys(PRINTINGS).filter((key) => !PLAIN.includes(key));
    expect(others).toHaveLength(97);
    for (const key of others) {
      const card = printing(key);
      const match = frameMatchFromScryfall(card);
      expect(match.signature, key).not.toBe("ub/vehicle");
      expect(match.onceVerified, key).not.toBe("m15ubvehicle");
      for (const verified of Object.values(STATES)) {
        const after = withVerification(match, colourOf(card), verified);
        expect(after.landOn ?? after.template, key).not.toBe("m15ubvehicle");
      }
    }
    // The extended-art ones keep the Vehicle frame as their stand-in landing.
    expect(frameMatchFromScryfall(printing("who-458"))).toMatchObject({ template: "extendedart", landOnOnceVerified: { template: "m15vehicle" } });
  });
});

describe("the frame request log", () => {
  const TICKED = STATES["prod+ubvehicle"]!;

  it("logs a printing that waits for the tick as 'Not yet verified' — never as a frame to build", () => {
    for (const key of PLAIN) {
      const patch = mapScryfallToFormPatch(printing(key));
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: PROD }), key).toMatchObject({
        signature: "ub/vehicle",
        status: "nearest",
        cause: "unverified",
        template: "m15vehicle",
      });
      // …as it does with nothing ticked (the artifact frame its landing).
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: new Set() }), key).toMatchObject({
        signature: "ub/vehicle",
        cause: "unverified",
        template: "m15artifact",
      });
      // Ticked in its colour: exact, nothing to log.
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: TICKED }), key).toBeNull();
    }
  });

  it("no printing reaches the old signature any more", () => {
    for (const [key, card] of Object.entries(PRINTINGS)) expect(frameMatchFromScryfall(card).signature, key).not.toBe("vehicle/2015+universes-beyond");
  });

  it("answers the old vehicle/2015+universes-beyond rows once the frame is verified in every printed colour", () => {
    const rows = ["m15vehicle", "m15artifact"].map((template) => ({ signature: "vehicle/2015+universes-beyond", template, setCode: "fin" }));
    for (const row of rows) {
      expect(frameRequestAnswered(row, PROD), row.template).toBe(false);
      // Ticked in some colours only: still open (a row carries no colour).
      expect(frameRequestAnswered(row, new Set([...PROD, frameComboKey("m15ubvehicle", "c"), frameComboKey("m15ubvehicle", "u")])), row.template).toBe(false);
      // Every colour a Universes Beyond Vehicle prints in (no green one).
      expect(frameRequestAnswered(row, TICKED), row.template).toBe(true);
      const printed = new Set([...PROD, ...["w", "u", "b", "r", "c", "m"].map((k) => frameComboKey("m15ubvehicle", k))]);
      expect(frameRequestAnswered(row, printed), row.template).toBe(true);
      expect(answeredSignaturePairs(printed), row.template).toContain(`vehicle/2015+universes-beyond|${row.template}`);
      expect(answeredSignaturePairs(PROD), row.template).not.toContain(`vehicle/2015+universes-beyond|${row.template}`);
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

describe("the rule moves the Universes Beyond Vehicles' landing and nothing else", () => {
  it("without it, every fixture printing lands the same wherever the frame isn't verified — and where it is, only the rule's printings move", () => {
    const printings = allFixturePrintings();
    expect(printings.size).toBeGreaterThan(4000);
    const outcomes = () =>
      new Map([...printings].map(([key, card]) => [key, Object.fromEntries(Object.entries(STATES).map(([state, verified]) => [state, landingHash(card, verified)]))]));
    const withRule = outcomes();

    const rules = FRAME_SIGNATURE_RULES as unknown as { key: string }[];
    const at = rules.findIndex((rule) => rule.key === "ub/vehicle");
    expect(at).toBeGreaterThanOrEqual(0);
    const [removed] = rules.splice(at, 1);
    let without = new Map<string, Record<string, string>>();
    try {
      without = outcomes();
    } finally {
      rules.splice(at, 0, removed!);
    }
    expect(FRAME_SIGNATURE_RULES.some((rule) => rule.key === "ub/vehicle")).toBe(true);

    const changed: string[] = [];
    const moved = new Set<string>();
    let taken = 0;
    for (const [key, card] of printings) {
      const ours = frameMatchFromScryfall(card).signature === "ub/vehicle";
      if (ours) taken += 1;
      for (const state of Object.keys(STATES)) {
        if (withRule.get(key)![state] === without.get(key)![state]) continue;
        if (ours && WITH_FRAME.has(state)) moved.add(key);
        else changed.push(`${key} (${state})`);
      }
    }
    expect(changed).toEqual([]);
    // The fixture's 44, the reference fixture's 13 references, WHO #187 /
    // #792 in the TARDIS fixture and 40K #156 in the Universes Beyond one —
    // and every one of them moves once the frame is verified.
    expect(taken).toBe(60);
    expect(moved.size).toBe(taken);
  }, 1_800_000);
});
