import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/fuse-printings.json";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { FRAME_SIGNATURE_RULES } from "@/lib/scryfall/frame-signatures";
import { frameMatchFromScryfall } from "@/lib/scryfall/import-mapper";
// A List printing's collector line as main wrote it (the TODO 4.76 follow-up
// moves it; list-collector-line.test.ts holds the move).
import { mapScryfallToFormPatchAsMainListLine as mapScryfallToFormPatch } from "./list-line-main";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { allFixturePrintings } from "./fixture-printings";
import { LIST_STAMP_KEYS } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// The fuse gap (TODO 4.7's fuse; research 2026-12-04 in
// design-backup/mutate/research): PipGlyph's split frame draws no fuse bar,
// so a fuse printing on the 2015 frame is `nearest` there (the `fuse` gap),
// and a Mystery Booster playtest fuse card `nearest` under the `playtest`
// gap (fuse-imports.test.ts pins every one). The gap moves their MATCH —
// status, signature, gaps, reason, item — and nothing else:
//   1. every fuse printing (fixtures/fuse-printings.json, 46) LANDS as on
//      origin/main on four lists of verified combos — the creator's import
//      (finalizeImportMatch's patch and frame), the AI deck remix
//      (scryfallRemixMechanics on Oracle's rules), Bulk Customize and Re-art
//      (planCustomizedCard) — and a 2003-frame one matches as on main too:
//      fixtures/fuse-main-landings.json, recorded on origin/main by this
//      file with FUSE_MAIN_CAPTURE set to the base (re-record there, never
//      on a branch, if main moves a fuse printing);
//   2. the fuse rule catches nothing else: with its rules taken out of the
//      registry, every printing the unit fixtures hold (fixture-printings.ts,
//      some 4,600) imports, remixes and customizes exactly as with them, on
//      the same four lists — a fuse printing on the 2015 frame but for its
//      match.
// (Before the PR, every fixture printing's outcome on the four lists was
// also compared, hash for hash, with one recorded on origin/main fb08877a0:
// 4,589 printings, no difference but the fuse printings' match.)
// Since the fuse dress (TODO 4.7's fuse) "every combo" here leaves the
// dress's own ticks out — the recording's list, which knew no such template:
// what a fuse printing does once the dress is verified is
// fuse-dress-imports.test.ts's. The 2003-frame printings' match moved with
// it too (`fuse/older`: layout/older's words, a key of its own, the dress
// named once verified); their landing is still main's.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];

/** Production's verified combos (supabase/seed.sql's frame_reviews block). */
function productionKeys(): Set<string> {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "") ?? "";
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const out = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const k of KEYS) out.add(frameComboKey(template as never, k));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) out.add(frameComboKey(template as never, colour));
  return out;
}
const STATES: Record<string, ReadonlySet<string>> = {
  prod: productionKeys(),
  none: new Set(),
  "prod+split": new Set([...productionKeys(), ...KEYS.map((k) => frameComboKey("split", k))]),
  // (Every combo but the fuse dress's own — main's "all": see above.)
  all: new Set(FRAME_TEMPLATE_VALUES.filter((t) => t !== "fuse").flatMap((t) => KEYS.map((k) => frameComboKey(t, k)))),
};

/** JSON with its keys sorted: the same outcome however its object was built. */
function canonical(value: unknown): string {
  return (
    JSON.stringify(value, (key, v: unknown) =>
      // The List's stamp's keys (TODO 4.76) are list-stamp-landings-main.test.ts's.
      LIST_STAMP_KEYS.has(key)
        ? undefined
        : v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
          : v,
    ) ?? "null"
  );
}
const hash = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex").slice(0, 16);

/** Re-art's choices (lib/tools/re-art/server.ts reartBulkChoices). */
const REART_CHOICES: typeof DEFAULT_BULK_CHOICES = { ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" };

/** A printing's landing on one list — everything but the registry's match
 *  (the finalized one, and — since the fuse dress, TODO 4.7's fuse — the
 *  STATIC one a fuse printing's import keeps beside it, `printed_fuse_main`:
 *  a match, held by matchOf below). */
function landingOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: verified };
  const { frame_match: match, printed_fuse_main: _static, ...patch } = finalized as typeof finalized & { frame_match?: Record<string, unknown> };
  void _static;
  return {
    import: patch,
    // Where the import lands: the match's own frame, or the one it lands on.
    landing: match ? (match.landOn ?? match.template ?? null) : null,
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  };
}

/** The registry's match on one list: the static one and the one the import
 *  carries (with, for a fuse printing, the static one it keeps beside it). */
function matchOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified) as { frame_match?: unknown; printed_fuse_main?: unknown };
  return {
    static: frameMatchFromScryfall(card),
    finalized: finalized.frame_match ?? null,
    ...(finalized.printed_fuse_main ? { kept: finalized.printed_fuse_main } : {}),
  };
}

const everyList = <T,>(fn: (verified: ReadonlySet<string>) => T) => Object.values(STATES).map((verified) => fn(verified));
const landingHash = (card: ScryfallCard) => hash(everyList((verified) => landingOf(card, verified)));
const matchHash = (card: ScryfallCard) => hash(everyList((verified) => matchOf(card, verified)));

/** The printings the gap names: a fuse split card on the 2015 frame. */
const isFuse2015 = (card: ScryfallCard) =>
  card.layout === "split" && card.frame === "2015" && (card.keywords ?? []).some((k) => k.toLowerCase() === "fuse");
/** …and the fuse printings on an older frame (DGM's): `fuse/older` since
 *  the fuse dress (TODO 4.7's fuse). */
const isFuseOlder = (card: ScryfallCard) =>
  card.layout === "split" && card.frame !== "2015" && (card.keywords ?? []).some((k) => k.toLowerCase() === "fuse");

const FUSE_PRINTINGS = Object.fromEntries(
  Object.entries((fixture as { printings: Record<string, unknown> }).printings).map(([key, raw]) => [key, scryfallCardSchema.parse(raw) as ScryfallCard]),
);
const FIXTURE = path.join(process.cwd(), "tests/unit/scryfall/fixtures/fuse-main-landings.json");
const capture = process.env.FUSE_MAIN_CAPTURE;

type Recorded = {
  base: string;
  states: string[];
  /** Printing → hash of its landing on every list, in `states` order. */
  landings: Record<string, string>;
  /** Printing → hash of its match on every list. */
  matches: Record<string, string>;
};

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every fuse printing's landing and match", () => {
    const out: Recorded = { base: capture!, states: Object.keys(STATES), landings: {}, matches: {} };
    for (const [key, card] of Object.entries(FUSE_PRINTINGS)) {
      out.landings[key] = landingHash(card);
      out.matches[key] = matchHash(card);
    }
    fs.writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + "\n");
  });
});

describe.skipIf(Boolean(capture))("the fuse gap moves the fuse printings' match and nothing else (TODO 4.7)", () => {
  const main = JSON.parse(fs.existsSync(FIXTURE) ? fs.readFileSync(FIXTURE, "utf8") : "null") as Recorded;

  it("every fuse printing lands as on main on every list; a 2003-frame one matches as on main too", () => {
    expect(main.states).toEqual(Object.keys(STATES));
    expect(Object.keys(main.landings).sort()).toEqual(Object.keys(FUSE_PRINTINGS).sort());
    const landed: string[] = [];
    const matched: string[] = [];
    for (const [key, card] of Object.entries(FUSE_PRINTINGS)) {
      if (landingHash(card) !== main.landings[key]) landed.push(key);
      const same = matchHash(card) === main.matches[key];
      // The 2015 printings' match is what moved — and, since the fuse dress,
      // the 2003 ones' (their key); every other one's is main's.
      if (same === (isFuse2015(card) || isFuseOlder(card))) matched.push(`${key} (${same ? "unchanged" : "changed"})`);
    }
    expect(landed).toEqual([]);
    expect(matched).toEqual([]);
  });

  it("without the fuse rule every fixture printing's outcome is the same — but a 2015 fuse printing's match", () => {
    const printings = allFixturePrintings();
    expect(printings.size).toBeGreaterThan(4000);
    const withRule = new Map([...printings].map(([key, card]) => [key, { match: matchHash(card), landing: landingHash(card) }]));

    const rules = FRAME_SIGNATURE_RULES as unknown as { key: string }[];
    const removed: { at: number; rule: { key: string } }[] = [];
    for (let at = rules.length - 1; at >= 0; at -= 1) {
      if (rules[at]!.key.startsWith("fuse/")) removed.unshift({ at, rule: rules.splice(at, 1)[0]! });
    }
    let without = new Map<string, { match: string; landing: string }>();
    try {
      // The fuse rule and its gap rules (playtest, fuse and layout/2015's).
      const keys = removed.map((r) => r.rule.key);
      expect(keys).toContain("fuse/2015");
      expect(keys).toContain("fuse/2015+fuse");
      expect(keys).toContain("fuse/2015+playtest");
      // …and the 2003 printings' rule (TODO 4.7's fuse dress).
      expect(keys).toContain("fuse/older");
      without = new Map([...printings].map(([key, card]) => [key, { match: matchHash(card), landing: landingHash(card) }]));
    } finally {
      for (const { at, rule } of removed) rules.splice(at, 0, rule);
    }
    expect(FRAME_SIGNATURE_RULES.some((rule) => rule.key === "fuse/2015")).toBe(true);

    const changed: string[] = [];
    let fuse = 0;
    let older = 0;
    for (const [key, card] of printings) {
      const a = withRule.get(key)!;
      const b = without.get(key)!;
      if (a.landing !== b.landing) changed.push(`${key}: landing`);
      if (isFuse2015(card) || isFuseOlder(card)) {
        if (isFuse2015(card)) fuse += 1;
        else older += 1;
        if (a.match === b.match) changed.push(`${key}: the fuse printing's match didn't move`);
      } else if (a.match !== b.match) changed.push(`${key}: match`);
    }
    expect(changed).toEqual([]);
    // The fuse fixture's 2015 printings (24), the part-colour fixture's
    // Wear // Tear CMR #456 — and, since the fuse dress (TODO 4.7's fuse),
    // its four references in the reference-printings fixture (CMR #456, DMC
    // #174, MOC #343, GK1 #45).
    expect(fuse).toBe(29);
    // …and its 2003-frame printings (21), and any other fixture's DGM card.
    expect(older).toBeGreaterThanOrEqual(21);
  }, 600_000);
});
