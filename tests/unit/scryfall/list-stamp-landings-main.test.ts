import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { DEFAULT_BULK_CHOICES } from "@/lib/tools/bulk-customize/model";
import { planCustomizedCard } from "@/lib/tools/bulk-customize/planner";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { allFixturePrintings } from "./fixture-printings";

// ---------------------------------------------------------------------------
// The List's stamp (TODO 4.76) is an import ADDITION: a `plst` printing names
// it (`printed_list_stamp`) and lands with `frame_style.listStamp` where its
// frame draws the stamp. Nothing else may move. This file holds every
// printing the unit fixtures hold (fixture-printings.ts, some 4,700 — The
// List's own fixture, fixtures/list-stamp-printings.json, among them) to its
// outcome on origin/main on three lists of verified combos — the creator's
// import (finalizeImportMatch's patch and the frame it lands on), the AI deck
// remix (scryfallRemixMechanics on Oracle's rules), Bulk Customize and Re-art
// (planCustomizedCard):
//   1. with every List-stamp key taken out (`printed_list_stamp`,
//      `listStamp`), every printing's outcome is main's, hash for hash;
//   2. a printing that is not on The List carries no such key at all;
//   3. a `plst` printing carries `printed_list_stamp: true` on its import,
//      and gains `listStamp: true` on a plan exactly where its landing frame
//      draws the stamp.
// fixtures/list-stamp-main-landings.json is recorded on origin/main by this
// file with LIST_STAMP_MAIN_CAPTURE set to the base (re-record there, never
// on a branch, if main moves a fixture printing's outcome).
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
  all: new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k)))),
};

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

/** The List stamp's keys, wherever they sit in an outcome. */
const LIST_KEYS = new Set(["printed_list_stamp", "listStamp"]);
function withoutListKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutListKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([k]) => !LIST_KEYS.has(k))
        .map(([k, v]) => [k, withoutListKeys(v)]),
    );
  }
  return value;
}
/** Every List-stamp value an outcome holds, by its path. */
function listKeysIn(value: unknown, at = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  if (Array.isArray(value)) value.forEach((v, i) => listKeysIn(v, `${at}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (LIST_KEYS.has(k)) out[`${at}.${k}`] = v;
      else listKeysIn(v, `${at}.${k}`, out);
    }
  }
  return out;
}

/** Re-art's choices (lib/tools/re-art/server.ts reartBulkChoices). */
const REART_CHOICES: typeof DEFAULT_BULK_CHOICES = { ...DEFAULT_BULK_CHOICES, art: "ai", visibility: "private" };

function outcomeOf(card: ScryfallCard, verified: ReadonlySet<string>) {
  const finalized = finalizeImportMatch(mapScryfallToFormPatch(card), verified);
  const bulkInput = { patch: finalized, fallbackTitle: card.name, scryfallSet: card.set, verifiedKeys: verified };
  return {
    import: finalized,
    remix: scryfallRemixMechanics(mapScryfallToFormPatch(card, { oracleRules: true }), card.name, verified),
    bulk: planCustomizedCard({ ...bulkInput, choices: { ...DEFAULT_BULK_CHOICES, setSymbol: "printing" }, removeWatermark: true }),
    reart: planCustomizedCard({ ...bulkInput, choices: REART_CHOICES, removeWatermark: false }),
  };
}
const everyList = (card: ScryfallCard) => Object.values(STATES).map((verified) => outcomeOf(card, verified));

const FIXTURE = path.join(process.cwd(), "tests/unit/scryfall/fixtures/list-stamp-main-landings.json");
const capture = process.env.LIST_STAMP_MAIN_CAPTURE;

type Recorded = {
  base: string;
  states: string[];
  /** Printing → hash of its outcome on every list, in `states` order. */
  outcomes: Record<string, string>;
};

const isList = (card: ScryfallCard) => (card.set ?? "").trim().toLowerCase() === "plst";

describe.skipIf(!capture)("recording (on origin/main)", () => {
  it("writes every fixture printing's outcome", () => {
    const out: Recorded = { base: capture!, states: Object.keys(STATES), outcomes: {} };
    for (const [key, card] of allFixturePrintings()) out.outcomes[key] = hash(everyList(card));
    fs.writeFileSync(FIXTURE, JSON.stringify(out, null, 0) + "\n");
  }, 600_000);
});

describe.skipIf(Boolean(capture))("The List's stamp moves the plst printings' stamp and nothing else (TODO 4.76)", () => {
  const main = JSON.parse(fs.existsSync(FIXTURE) ? fs.readFileSync(FIXTURE, "utf8") : "null") as Recorded;

  it("every fixture printing's outcome is main's but for the List-stamp keys; only a plst printing has them", () => {
    expect(main.states).toEqual(Object.keys(STATES));
    const printings = allFixturePrintings();
    expect(printings.size).toBeGreaterThan(4000);
    expect(Object.keys(main.outcomes).sort()).toEqual([...printings.keys()].sort());

    const moved: string[] = [];
    const strangers: string[] = [];
    const listWithout: string[] = [];
    let list = 0;
    let gained = 0;
    for (const [key, card] of printings) {
      const outcome = everyList(card);
      if (hash(withoutListKeys(outcome)) !== main.outcomes[key]) moved.push(key);
      const keys = listKeysIn(outcome);
      if (!isList(card)) {
        if (Object.keys(keys).length > 0) strangers.push(key);
        continue;
      }
      list += 1;
      // The import always names it; every value is `true`.
      if (!outcome.every((o) => (o.import as { printed_list_stamp?: unknown }).printed_list_stamp === true)) listWithout.push(key);
      if (Object.values(keys).some((v) => v !== true)) listWithout.push(`${key} (a value other than true)`);
      if (Object.keys(keys).some((k) => k.endsWith(".listStamp"))) gained += 1;
    }
    expect(moved).toEqual([]);
    expect(strangers).toEqual([]);
    expect(listWithout).toEqual([]);
    // The fixtures' List printings (fixtures/list-stamp-printings.json and
    // those in other files): each one, and most land where the stamp is
    // drawn (a landscape split, a Room and a layout short of its frame are
    // the exceptions — list-stamp-imports.test.ts names them).
    expect(list).toBeGreaterThanOrEqual(59);
    expect(gained).toBeGreaterThanOrEqual(50);
  }, 600_000);
});
