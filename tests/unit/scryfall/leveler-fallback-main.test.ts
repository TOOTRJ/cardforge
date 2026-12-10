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
import fixture from "./fixtures/leveler-printings.json";
import { LIST_STAMP_KEYS } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// TODO 4.5e — a leveler printing REMIXES as on origin/main wherever the
// leveler frame is not verified in its colour — the creature on its era's
// frame (modern for the 2003 printings, m15 for the 2015 ones) — and, since
// PR 2 (the AI writes the levels' grammar), lands ON the leveler frame where
// it is, as its import does. Every one of the 63 leveler printings
// (fixtures/leveler-printings.json), on four lists of verified combos —
// production's (supabase/seed.sql), none, production's with the leveler
// frame ticked in w / u / g, and every combo there is — through every path
// a printing takes:
//   • the AI deck remix (scryfallRemixMechanics on the mapped patch,
//     Oracle's rules — lib/ai/generation-jobs.ts);
//   • Bulk Customize (planCustomizedCard on the finalized patch,
//     lib/tools/bulk-customize/server.ts importPatchOf);
//   • Re-art (planCustomizedCard on the finalized patch with Re-art's
//     choices — an AI picture, private; lib/tools/re-art/server.ts);
//   • the creator's import (the finalized patch and the colour / switches
//     it sets from it) — main's wherever the leveler frame is NOT verified
//     in the printing's colour (owner decision 2a), its match naming the
//     leveler frame with main's frame as its landing (`landOn`, as Omen's).
// …against fixtures/leveler-main-outcomes.json, recorded on origin/main
// fb08877a0 by this file with LEVELER_MAIN_CAPTURE set (#859). Where the
// leveler frame IS verified in the printing's colour, every remix path lands
// on it, the Leveler kind's creature with Scryfall's text.
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as { printings: Record<string, ScryfallCard> }).printings;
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
/** The leveler frame's combos (named by string: main has no such template). */
const LEVELER_TICKS = (colours: readonly string[]) => colours.map((k) => `m15leveler/${k}`);
const STATES: Record<string, ReadonlySet<string>> = {
  prod: productionKeys(),
  none: new Set(),
  "prod+leveler-wug": new Set([...productionKeys(), ...LEVELER_TICKS(["w", "u", "g"])]),
  all: new Set([...FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))), ...LEVELER_TICKS(KEYS)]),
};

/** JSON with its keys sorted: the same outcome however its object was built. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (key, v: unknown) =>
    // The List's stamp's keys (TODO 4.76) are list-stamp-landings-main.test.ts's.
    LIST_STAMP_KEYS.has(key)
      ? undefined
      : v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : v,
  );
}
const plain = <T,>(value: T): T => JSON.parse(canonical(value)) as T;

/** Re-art's choices (lib/tools/re-art/server.ts reartBulkChoices): an AI
 *  picture in the deck's style, the card private. */
const REART_CHOICES: typeof DEFAULT_BULK_CHOICES = { ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" };

/** The remix paths' outcomes for one printing on one list, as JSON. */
function remixOutcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: verified };
  return plain({
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  });
}

/** The creator's import of one printing on one list: the finalized patch
 *  (its match apart — this branch's names the leveler frame, `landOn`
 *  main's frame — and the main-landing record main never wrote), the
 *  frame it lands on and the colour / switches it sets. */
function importOutcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const landed = (finalized.frame_template ?? "m15") as FrameTemplate;
  const { frame_match: match, ...rest } = finalized as typeof finalized & { printed_leveler_main?: unknown };
  delete (rest as { printed_leveler_main?: unknown }).printed_leveler_main;
  return plain({ patch: rest, landing: match ? match.landOn ?? match.template : null, anatomy: importedAnatomy(finalized, landed) });
}

const capture = process.env.LEVELER_MAIN_CAPTURE;
const FIXTURE = path.join(process.cwd(), "tests/unit/scryfall/fixtures/leveler-main-outcomes.json");

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every printing's outcome", () => {
    const lines = Object.entries(PRINTINGS).flatMap(([key, card]) =>
      Object.entries(STATES).map(
        ([state, verified]) => `  ${JSON.stringify(`${key}|${state}`)}: ${JSON.stringify({ ...remixOutcomeOf(card, verified), import: importOutcomeOf(card, verified) })}`,
      ),
    );
    fs.writeFileSync(capture!, `{\n "base": "origin/main fb08877a0",\n "outcomes": {\n${lines.join(",\n")}\n }\n}\n`);
  }, 120_000);
});

describe.skipIf(Boolean(capture))("a leveler printing remixes as on origin/main (TODO 4.5e)", () => {
  type Recorded = { remix: unknown; bulk: unknown; reart: unknown; import: unknown };
  let recorded: Record<string, Recorded> | null = null;
  const main = () => (recorded ??= (JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as { outcomes: Record<string, Recorded> }).outcomes);
  // (The Leveler kind's printings only: the playtest land, MB2 #620, keeps
  // its own kind and main's landing on every list.)
  const levelerVerified = (card: ScryfallCard, verified: ReadonlySet<string>) =>
    mapScryfallToFormPatch(card).kind === "leveler" &&
    verified.has(`m15leveler/${pickFrameColorKey(finalizeImportMatch(mapScryfallToFormPatch(card), new Set()).color_identity ?? [])}`);

  it("covers the 63 printings on every list", () => {
    expect(Object.keys(PRINTINGS)).toHaveLength(63);
    expect(Object.keys(main()).sort()).toEqual(
      Object.keys(PRINTINGS).flatMap((key) => Object.keys(STATES).map((state) => `${key}|${state}`)).sort(),
    );
  });

  it("the deck remix, Bulk Customize and Re-art land every printing exactly as main wherever the leveler frame isn't verified in its colour", () => {
    const changed: string[] = [];
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        if (levelerVerified(card, verified)) continue;
        const id = `${key}|${state}`;
        const { import: _import, ...recordedRemix } = main()[id]!;
        void _import;
        if (canonical(remixOutcomeOf(card, verified)) !== canonical(recordedRemix)) changed.push(id);
      }
    }
    if (changed.length > 0) {
      const [key, state] = changed[0]!.split("|") as [string, string];
      const { import: _import, ...recordedRemix } = main()[changed[0]!]!;
      void _import;
      expect(remixOutcomeOf(PRINTINGS[key]!, STATES[state]!), changed[0]).toEqual(recordedRemix);
    }
    expect(changed).toEqual([]);
  });

  it("…and where it IS verified, every remix path lands on the leveler frame (PR 2) — the 2003 printings too (ROE #15 Caravan Escort)", () => {
    type Planned = { payload?: { frame_style?: { template?: string }; card_type?: string; rules_text?: string } };
    let landed = 0;
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        if (!levelerVerified(card, verified)) continue;
        const outcome = remixOutcomeOf(card, verified) as { remix: { mechanics?: { frame_template?: string; card_type?: string } }; bulk: Planned; reart: Planned };
        const id = `${key}|${state}`;
        expect(outcome.remix.mechanics?.frame_template, id).toBe("m15leveler");
        expect(outcome.remix.mechanics?.card_type, id).toBe("creature");
        // (A plan Bulk Customize / Re-art refuses — nothing would change on
        // a printing PipGlyph has no set symbol for — is refused as on main.)
        for (const path of ["bulk", "reart"] as const) {
          const planned = outcome[path];
          if (planned.payload) {
            expect(planned.payload.frame_style?.template, `${id} ${path}`).toBe("m15leveler");
            expect(planned.payload.rules_text, `${id} ${path}`).toBe(card.oracle_text);
          } else {
            expect(planned, `${id} ${path}`).toEqual(main()[id]![path]);
          }
        }
        landed += 1;
      }
    }
    expect(landed).toBeGreaterThan(62);
    const roe15 = remixOutcomeOf(PRINTINGS["roe-15"]!, STATES["prod+leveler-wug"]!) as { bulk: Planned; reart: Planned };
    expect(roe15.bulk.payload?.frame_style?.template).toBe("m15leveler");
    expect(roe15.reart.payload?.frame_style?.template).toBe("m15leveler");
  });

  it("the creator's import is main's wherever the leveler frame isn't verified in the printing's colour", () => {
    let compared = 0;
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        if (levelerVerified(card, verified)) continue;
        compared += 1;
        expect(importOutcomeOf(card, verified), `${key}|${state}`).toEqual(main()[`${key}|${state}`]!.import);
      }
    }
    expect(compared).toBeGreaterThan(63 * 2);
  });
});
