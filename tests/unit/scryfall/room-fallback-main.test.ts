import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { importedAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
// A List printing's collector line as main wrote it (the TODO 4.76 follow-up
// moves it; list-collector-line.test.ts holds the move).
import { mapScryfallToFormPatchAsMainListLine as mapScryfallToFormPatch } from "./list-line-main";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import type { FrameTemplate } from "@/types/card";
import fixture from "./fixtures/room-printings.json";
import { LIST_STAMP_KEYS } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// TODO 4.27 — a Room short of the Room frame imports EXACTLY as on
// origin/main: production's state from the merge until the owner ticks
// `room`, and any Room whose colour is not ticked after. Every one of the 63
// Room printings (fixtures/room-printings.json), on two lists of verified
// combos — production's (supabase/seed.sql) and none (every combo but the
// Room frame's lands each printing as production's does) — through every
// path a printing takes:
//   • the creator: the named route's finalized patch (finalizeImportMatch)
//     and the colour / switches it sets from it (importedAnatomy);
//   • the AI deck remix (scryfallRemixMechanics on the mapped patch, Oracle's
//     rules — lib/ai/generation-jobs.ts);
//   • Bulk Customize (planCustomizedCard on the finalized patch).
// …against fixtures/room-main-outcomes.json, recorded on origin/main
// 7d1655729 by this file with ROOM_MAIN_CAPTURE set: the whole finalized
// patch, its frame match too ("PipGlyph has no Room layout yet", the
// `layout` gap — what the creator's chip, its frame chooser and the
// frame-request log read).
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
const STATES: Record<string, ReadonlySet<string>> = {
  prod: productionKeys(),
  none: new Set(),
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

/** Every path's outcome for one printing on one list, as JSON. */
function outcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const landed = (finalized.frame_template ?? "m15") as FrameTemplate;
  return plain({
    patch: finalized,
    anatomy: importedAnatomy(finalized, landed),
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({
      patch: finalized,
      fallbackTitle: card.name,
      scryfallSet: card.set,
      choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" },
      verifiedKeys: verified,
      removeWatermark: true,
    }),
  });
}

const capture = process.env.ROOM_MAIN_CAPTURE;
const FIXTURE = path.join(process.cwd(), "tests/unit/scryfall/fixtures/room-main-outcomes.json");

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every printing's outcome", () => {
    const lines = Object.entries(PRINTINGS).flatMap(([key, card]) =>
      Object.entries(STATES).map(([state, verified]) => `  ${JSON.stringify(`${key}|${state}`)}: ${JSON.stringify(outcomeOf(card, verified))}`),
    );
    fs.writeFileSync(capture!, `{\n "base": "origin/main 7d1655729",\n "outcomes": {\n${lines.join(",\n")}\n }\n}\n`);
  });
});

describe.skipIf(Boolean(capture))("a Room short of the Room frame imports as on origin/main (TODO 4.27)", () => {
  let recorded: Record<string, unknown> | null = null;
  const main = () => (recorded ??= (JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as { outcomes: Record<string, unknown> }).outcomes);

  it("covers the 63 printings on every list", () => {
    expect(Object.keys(PRINTINGS)).toHaveLength(63);
    expect(Object.keys(main()).sort()).toEqual(
      Object.keys(PRINTINGS).flatMap((key) => Object.keys(STATES).map((state) => `${key}|${state}`)).sort(),
    );
  });

  it("the creator, the deck remix and Bulk Customize land every printing exactly as main", () => {
    const changed: string[] = [];
    for (const [key, card] of Object.entries(PRINTINGS)) {
      for (const [state, verified] of Object.entries(STATES)) {
        const id = `${key}|${state}`;
        const now = outcomeOf(card, verified);
        if (canonical(now) !== canonical(main()[id])) changed.push(id);
      }
    }
    // (On a failure, the first one in full.)
    if (changed.length > 0) {
      const [key, state] = changed[0]!.split("|") as [string, string];
      expect(outcomeOf(PRINTINGS[key]!, STATES[state]!), changed[0]).toEqual(main()[changed[0]!]);
    }
    expect(changed).toEqual([]);
  });

  it("…its match main's: an unmodelled layout, on M15", () => {
    for (const [key, card] of Object.entries(PRINTINGS)) {
      const match = finalizeImportMatch(mapScryfallToFormPatch(card), STATES.prod!).frame_match;
      expect(match?.template, key).not.toBe("room");
      expect(match?.landOn ?? match?.template, key).toBe("m15");
      // The borderless ten main's `borderless/layout`, the 53 others the
      // `layout` gap.
      expect(match?.reason ?? "", key).toMatch(card.border_color === "borderless" ? /borderless layout/ : /no Room layout yet/);
    }
  });

  it("once the Room frame is ticked in a door's colour, the import lands there instead", () => {
    const ticked = new Set([...STATES.prod!, ...["w", "u", "b", "r", "g"].map((k) => `room/${k}`)]);
    for (const [key, card] of Object.entries(PRINTINGS)) {
      const now = finalizeImportMatch(mapScryfallToFormPatch(card), ticked);
      expect(now.kind, key).toBe("room");
      expect("printed_room_fallback" in now, key).toBe(false);
    }
  });
});
