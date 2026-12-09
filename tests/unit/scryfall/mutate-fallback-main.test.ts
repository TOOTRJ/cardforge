import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { importedAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import fixture from "./fixtures/mutate-printings.json";
import { LIST_STAMP_KEYS } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — a mutate printing REMIXES exactly as on origin/main,
// whatever is verified: the AI doesn't write the Mutate line yet (the
// frame's own PR), so every remix path lands the card where main's import
// did — the creature on the M15 frame (or its showcase / borderless
// landing). Every one of the 146 mutate printings (fixtures/
// mutate-printings.json), on four lists of verified combos — production's
// (supabase/seed.sql), none, production's with the mutate frame ticked in
// every colour, and every combo there is — through every path a printing
// takes:
//   • the AI deck remix (scryfallRemixMechanics on the mapped patch,
//     Oracle's rules — lib/ai/generation-jobs.ts);
//   • Bulk Customize (planCustomizedCard on the finalized patch,
//     lib/tools/bulk-customize/server.ts importPatchOf);
//   • Re-art (planCustomizedCard on the finalized patch with Re-art's
//     choices — an AI picture, private; lib/tools/re-art/server.ts);
//   • the creator's import (the finalized patch — its match apart — and the
//     colour / switches it sets from it): main's wherever the mutate frame
//     is NOT verified in the printing's colour (owner answer 9: main's
//     landing until verified).
// …against fixtures/mutate-main-outcomes.json — a hash per printing and
// list, recorded on origin/main by this file with MUTATE_MAIN_CAPTURE set
// to the base (re-record there, never on a branch).
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as unknown as { printings: Record<string, ScryfallCard> }).printings;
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
/** The mutate frame's combos (named by string: main has no such template). */
const MUTATE_TICKS = KEYS.map((k) => `m15mutate/${k}`);
const STATES: Record<string, ReadonlySet<string>> = {
  prod: productionKeys(),
  none: new Set(),
  "prod+mutate": new Set([...productionKeys(), ...MUTATE_TICKS]),
  all: new Set([...FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))), ...MUTATE_TICKS]),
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

/** The remix paths' outcomes for one printing on one list. */
function remixOutcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: verified };
  return {
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  };
}

/** The creator's import of one printing on one list: the finalized patch
 *  (its match apart — this branch's names the mutate frame — and the
 *  main-landing record main never wrote), the frame it lands on and the
 *  colour / switches it sets. */
function importOutcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const landed = (finalized.frame_template ?? "m15") as FrameTemplate;
  const { frame_match: match, ...rest } = finalized as typeof finalized & { printed_mutate_main?: unknown };
  delete (rest as { printed_mutate_main?: unknown }).printed_mutate_main;
  return { patch: rest, landing: match ? (match.landOn ?? match.template) : null, anatomy: importedAnatomy(finalized, landed) };
}

const capture = process.env.MUTATE_MAIN_CAPTURE;
const FIXTURE = path.join(process.cwd(), "tests/unit/scryfall/fixtures/mutate-main-outcomes.json");
type Recorded = { base: string; states: string[]; remix: Record<string, string>; import: Record<string, string> };

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every printing's outcome", () => {
    const out: Recorded = { base: capture!, states: Object.keys(STATES), remix: {}, import: {} };
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        out.remix[`${key}|${state}`] = hash(remixOutcomeOf(card, verified));
        out.import[`${key}|${state}`] = hash(importOutcomeOf(card, verified));
      }
    }
    fs.writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + "\n");
  }, 120_000);
});

describe.skipIf(Boolean(capture))("a mutate printing remixes as on origin/main (TODO 4.7's mutate)", () => {
  const main = () => JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as Recorded;
  const mutateVerified = (card: ScryfallCard, verified: ReadonlySet<string>) =>
    verified.has(`m15mutate/${pickFrameColorKey(finalizeImportMatch(mapScryfallToFormPatch(card), new Set()).color_identity ?? [])}`);

  it("covers the 146 printings on every list", () => {
    expect(Object.keys(PRINTINGS)).toHaveLength(146);
    expect(main().states).toEqual(Object.keys(STATES));
    expect(Object.keys(main().remix).sort()).toEqual(
      Object.keys(PRINTINGS).flatMap((key) => Object.keys(STATES).map((state) => `${key}|${state}`)).sort(),
    );
  });

  it("the deck remix, Bulk Customize and Re-art land every printing exactly as main, on every list", () => {
    const changed: string[] = [];
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        if (hash(remixOutcomeOf(card, verified)) !== main().remix[`${key}|${state}`]) changed.push(`${key}|${state}`);
      }
    }
    expect(changed).toEqual([]);
  }, 120_000);

  it("…on the M15 frame, never the mutate frame, once it is ticked too (IKO #155 Gemrazer)", () => {
    const card = PRINTINGS["iko-155"]!;
    type Planned = { payload?: { frame_style?: { template?: string } } };
    for (const state of ["prod+mutate", "all"]) {
      const outcome = remixOutcomeOf(card, STATES[state]!) as { remix: { mechanics?: { frame_template?: string } }; bulk: Planned; reart: Planned };
      expect(outcome.remix.mechanics?.frame_template, state).toBe("m15");
      expect(outcome.bulk.payload?.frame_style?.template, state).toBe("m15");
      expect(outcome.reart.payload?.frame_style?.template, state).toBe("m15");
    }
  });

  it("the creator's import is main's wherever the mutate frame isn't verified in the printing's colour", () => {
    let compared = 0;
    const changed: string[] = [];
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        if (mutateVerified(card, verified)) continue;
        compared += 1;
        if (hash(importOutcomeOf(card, verified)) !== main().import[`${key}|${state}`]) changed.push(`${key}|${state}`);
      }
    }
    expect(changed).toEqual([]);
    expect(compared).toBeGreaterThanOrEqual(146 * 2);
  });
});
