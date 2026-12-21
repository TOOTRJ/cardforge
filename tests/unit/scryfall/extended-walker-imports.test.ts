import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import printingsData from "../cards/fixtures/reference-printings.json";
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
// The extended-art planeswalker (TODO 4.5b b2): the registry's
// `planeswalker/extendedart` rule names `extendedartpw` once it is verified
// in the card's colour — exact — and until then the import lands where it
// did before the frame existed: m15pw, the family's walker, nearest (main
// matched the two printings by their set type, `masterpiece`, onto the same
// m15pw), the answer saying the extended-art walker frame isn't verified yet
// (`unverified`: the request log's "Not yet verified").
//   • Scryfall (2026-12-20, `t:planeswalker frame:extendedart`) holds TWO
//     such printings, both Ultimate Masters box toppers: PUMA #U2 Karn
//     Liberated (colourless) and #U10 Liliana of the Veil (black) — the
//     frame's references in cards/fixtures/reference-printings.json;
//   • with the rule taken out of the registry, every printing the unit
//     fixtures hold lands exactly as with it on every list where the frame
//     isn't verified, and only the rule's printings move where it is.
// ---------------------------------------------------------------------------

const printings = printingsData as Record<string, unknown>;
const KARN = "247689bc-b97c-4a2a-8854-1cde24a185b0";
const LILIANA = "1e945c79-6c1e-404a-8993-655851566928";
const byId = (id: string) => scryfallCardSchema.parse(printings[id]) as ScryfallCard;
const REFERENCES: ReadonlyArray<[id: string, colour: string]> = [
  [KARN, "c"],
  [LILIANA, "b"],
];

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
const XPW = FRAME_COLOR_KEYS.map((k) => frameComboKey("extendedartpw", k));
const STATES: Record<string, ReadonlySet<string>> = {
  prod: PROD,
  none: new Set(),
  "prod+xpw": new Set([...PROD, ...XPW]),
  all: new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)))),
};
/** The lists on which the frame is verified (and so a landing may move). */
const WITH_FRAME = new Set(["prod+xpw", "all"]);

describe("the rule", () => {
  it("is in the registry before the masterpiece rule that took the box toppers on main", () => {
    const keys = FRAME_SIGNATURE_KEYS as readonly string[];
    expect(keys).toContain("planeswalker/extendedart");
    expect(keys.indexOf("planeswalker/extendedart")).toBeLessThan(keys.indexOf("masterpiece"));
    // No production combo of the frame yet: every list but the two with it
    // reads it as unverified.
    expect(XPW.some((k) => PROD.has(k))).toBe(false);
  });

  it("takes the two extended-art walkers the fixtures hold and nothing else", () => {
    const taken = [...allFixturePrintings()].filter(([, card]) => frameMatchFromScryfall(card).signature === "planeswalker/extendedart").map(([key]) => key);
    expect(taken.sort()).toEqual([`tests/unit/cards/fixtures/reference-printings.json#${LILIANA}`, `tests/unit/cards/fixtures/reference-printings.json#${KARN}`]);
    for (const [id] of REFERENCES) {
      const card = byId(id);
      expect(card.set).toBe("puma");
      expect(card.frame_effects).toEqual(["extendedart"]);
      expect(card.security_stamp).toBe("oval");
    }
  });

  it("lands on m15pw, nearest and unverified, until the frame is verified in the colour — then exactly on it", () => {
    for (const [id, colour] of REFERENCES) {
      const match = frameMatchFromScryfall(byId(id));
      expect(match, id).toMatchObject({
        status: "nearest",
        template: "m15pw",
        signature: "planeswalker/extendedart",
        onceVerified: "extendedartpw",
        reason: "PipGlyph's extended-art planeswalker frame isn't verified yet",
      });
      expect(withVerification(match, colour, PROD), id).toMatchObject({ status: "nearest", template: "m15pw", unverified: true });
      expect(withVerification(match, colour, new Set([...PROD, frameComboKey("extendedartpw", colour)])), id).toMatchObject({
        status: "exact",
        template: "extendedartpw",
        reason: null,
      });
      // Ticked in another colour only: still waiting.
      const other = colour === "b" ? "w" : "b";
      expect(withVerification(match, colour, new Set([...PROD, frameComboKey("extendedartpw", other)])), id).toMatchObject({ template: "m15pw", unverified: true });
    }
  });

  it("the creator's import lands the same way: m15pw until verified, the new frame once it is", () => {
    for (const [id, colour] of REFERENCES) {
      const patch = mapScryfallToFormPatch(byId(id));
      expect(patch.frame_template, id).toBe("m15pw");
      expect(patch.card_type, id).toBe("planeswalker");
      expect(finalizeImportMatch(patch, PROD).frame_template, id).toBe("m15pw");
      expect(finalizeImportMatch(patch, new Set([...PROD, frameComboKey("extendedartpw", colour)])).frame_template, id).toBe("extendedartpw");
    }
  });

  it("a two-colour or hybrid extended-art walker (none printed) stays nearest on it once verified: the frame draws no pairs", () => {
    const base = byId(LILIANA);
    const gold = scryfallCardSchema.parse({ ...base, id: "00000000-0000-4000-8000-0000000045b2", collector_number: "U99", mana_cost: "{1}{B}{G}", colors: ["B", "G"], color_identity: ["B", "G"] }) as ScryfallCard;
    const ticked = withVerification(frameMatchFromScryfall(gold), "m", new Set([...PROD, frameComboKey("extendedartpw", "m")]));
    expect(ticked).toMatchObject({ status: "nearest", template: "extendedartpw" });
    expect(ticked.gaps).toEqual(expect.arrayContaining(["two-colour"]));
  });
});

describe("the frame request log", () => {
  it("logs a printing that waits for the tick as 'Not yet verified' — never as a frame to build", () => {
    for (const [id, colour] of REFERENCES) {
      const patch = mapScryfallToFormPatch(byId(id));
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: PROD }), id).toMatchObject({
        signature: "planeswalker/extendedart",
        status: "nearest",
        cause: "unverified",
        template: "m15pw",
      });
      expect(frameRequestFromImport(patch, { artImported: false, source: "import", verifiedKeys: new Set([...PROD, frameComboKey("extendedartpw", colour)]) }), id).toBeNull();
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

describe("the rule moves the extended-art walkers' landing and nothing else", () => {
  it("without it, every fixture printing lands the same wherever the frame isn't verified — and where it is, only the rule's printings move", () => {
    const all = allFixturePrintings();
    expect(all.size).toBeGreaterThan(4000);
    const outcomes = () =>
      new Map([...all].map(([key, card]) => [key, Object.fromEntries(Object.entries(STATES).map(([state, verified]) => [state, landingHash(card, verified)]))]));
    const withRule = outcomes();

    const rules = FRAME_SIGNATURE_RULES as unknown as { key: string }[];
    const at = rules.findIndex((rule) => rule.key === "planeswalker/extendedart");
    expect(at).toBeGreaterThanOrEqual(0);
    const [removed] = rules.splice(at, 1);
    let without = new Map<string, Record<string, string>>();
    try {
      without = outcomes();
    } finally {
      rules.splice(at, 0, removed!);
    }
    expect(FRAME_SIGNATURE_RULES.some((rule) => rule.key === "planeswalker/extendedart")).toBe(true);

    const changed: string[] = [];
    const moved = new Set<string>();
    let taken = 0;
    for (const [key, card] of all) {
      const ours = frameMatchFromScryfall(card).signature === "planeswalker/extendedart";
      if (ours) taken += 1;
      for (const state of Object.keys(STATES)) {
        if (withRule.get(key)![state] === without.get(key)![state]) continue;
        if (ours && WITH_FRAME.has(state)) moved.add(key);
        else changed.push(`${key} (${state})`);
      }
    }
    expect(changed).toEqual([]);
    // The two box toppers — and both move once the frame is verified.
    expect(taken).toBe(2);
    expect(moved.size).toBe(taken);
  }, 1_800_000);
});
