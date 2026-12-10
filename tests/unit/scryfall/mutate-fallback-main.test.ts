import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { importedAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
// A List printing's collector line as main wrote it (the TODO 4.76 follow-up
// moves it; list-collector-line.test.ts holds the move).
import { mapScryfallToFormPatchAsMainListLine as mapScryfallToFormPatch } from "./list-line-main";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import fixture from "./fixtures/mutate-printings.json";
import { LIST_STAMP_KEYS } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — PR 1 held every remix of a mutate printing to
// origin/main's landing, whatever was verified (the AI didn't write the
// Mutate line yet). Since the frame's AI PR (owner Q14 (a), 2026-12-09) a
// remix lands where its IMPORT lands: on the mutate frame wherever the
// import lands there (`mutate/2015`, verified in the printing's colour),
// and EXACTLY as main everywhere else — this file holds both halves. Every
// one of the 146 mutate printings (fixtures/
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
// to the base (re-record there, never on a branch). The import's landing is
// the one rule of the move (finalizeImportMatch, the creator's own).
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

describe.skipIf(Boolean(capture))("a mutate printing remixes where its import lands — as on origin/main wherever that isn't the mutate frame (TODO 4.7's mutate)", () => {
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

  type Planned = { ok: boolean; payload?: { frame_style?: { template?: string }; rules_text?: string } };
  type Outcome = { remix: { ok: boolean; mechanics?: { frame_template?: string; rules_text?: string } }; bulk: Planned; reart: Planned };
  const importLanding = (card: ScryfallCard, verified: ReadonlySet<string>) =>
    finalizeImportMatch(mapScryfallToFormPatch(card), verified).frame_template ?? "m15";

  it("the deck remix, Bulk Customize and Re-art land every printing exactly as main wherever its import doesn't land on the mutate frame", () => {
    const changed: string[] = [];
    let compared = 0;
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        if (importLanding(card, verified) === "m15mutate") continue;
        compared += 1;
        if (hash(remixOutcomeOf(card, verified)) !== main().remix[`${key}|${state}`]) changed.push(`${key}|${state}`);
      }
    }
    expect(changed).toEqual([]);
    // (production's list and none: every printing, as main.)
    expect(compared).toBeGreaterThanOrEqual(146 * 2);
  }, 120_000);

  it("…and onto the mutate frame wherever its import lands there (owner Q14 (a)) — its Oracle text whole, the deck remix too", () => {
    let moved = 0;
    let reart = 0;
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        if (importLanding(card, verified) !== "m15mutate") continue;
        moved += 1;
        const outcome = remixOutcomeOf(card, verified) as unknown as Outcome;
        expect(outcome.remix.ok, `${key}|${state}`).toBe(true);
        expect(outcome.remix.mechanics?.frame_template, `${key}|${state}`).toBe("m15mutate");
        expect(outcome.remix.mechanics?.rules_text, `${key}|${state}`).toBe(card.oracle_text);
        // (Bulk Customize makes nothing of a printing it would leave the
        // real card — no set symbol for C20's oversized #12 — as on main.)
        for (const planned of [outcome.bulk, outcome.reart]) {
          if (planned.ok) expect(planned.payload?.frame_style?.template, `${key}|${state}`).toBe("m15mutate");
        }
        if (outcome.reart.ok) reart += 1;
      }
    }
    expect(reart).toBe(moved);
    // The 86 printings of the 2020 bordered design, on the two lists that
    // tick the frame.
    expect(moved).toBe(86 * 2);
  }, 120_000);

  it("IKO #155 Gemrazer: M15 short of the tick, the mutate frame once ticked", () => {
    const card = PRINTINGS["iko-155"]!;
    for (const [state, frame] of [["prod", "m15"], ["none", "m15"], ["prod+mutate", "m15mutate"], ["all", "m15mutate"]] as const) {
      const outcome = remixOutcomeOf(card, STATES[state]!) as unknown as Outcome;
      if (state === "none") {
        expect(outcome.remix.ok, state).toBe(false);
        continue;
      }
      expect(outcome.remix.mechanics?.frame_template, state).toBe(frame);
      expect(outcome.bulk.payload?.frame_style?.template, state).toBe(frame);
      expect(outcome.reart.payload?.frame_style?.template, state).toBe(frame);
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
