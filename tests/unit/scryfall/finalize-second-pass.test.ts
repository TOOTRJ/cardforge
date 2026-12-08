import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import partColourFixture from "./fixtures/part-colour-printings.json";
import fuseFixture from "./fixtures/fuse-printings.json";
import adventureFixture from "./fixtures/adventure-part-colour-printings.json";
import { allFixturePrintings } from "./fixture-printings";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// A patch finalized twice (finalizeImportMatch): Bulk Customize and Re-art
// finalize the import, then the remix finalizes it again. What the first
// pass decided that can be read back is decided AGAIN by the second, so a
// second pass with another list lands the card as a single pass with that
// list would:
//   • the per-part colour verdict (`printed_part_color: false`, TODO 4.26):
//     a split card finalized with its halves unverified, then with them
//     ticked, keeps the look ON — it kept the first pass's "off";
//   • an EXACT match the first pass marked "not yet verified in <colour>"
//     (withVerification's last step) is exact again once its frame is
//     ticked — it stayed "not yet verified".
// A first pass that consumed or rewrote more (a frame named once verified
// taken, a fallback's kind, a Room's record, a double-faced body) is not
// read back here: those families keep their own records, or none.
// ---------------------------------------------------------------------------

/** The combos supabase/seed.sql verifies (production's list). */
function seedVerifiedKeys(): Set<string> {
  const sql = readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "");
  if (!block) throw new Error("frame_reviews block missing from seed.sql");
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const keys = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const colour of KEYS) keys.add(frameComboKey(template, colour));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) keys.add(frameComboKey(template, colour));
  return keys;
}
/** JSON with every object's keys sorted (undefined dropped, as JSON does). */
function canonical(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : v,
    ) ?? "null"
  );
}

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const ALL: ReadonlySet<string> = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const NONE: ReadonlySet<string> = new Set();
const SEED = seedVerifiedKeys();
const ticks = (template: string, keys = KEYS) => keys.map((k) => frameComboKey(template, k));
const allBut = (...keys: string[]) => new Set([...ALL].filter((k) => !keys.includes(k)));

const printingsOf = (fixture: unknown) => (fixture as { printings: Record<string, ScryfallCard> }).printings;
const SPLIT_ADVENTURE: Record<string, ScryfallCard> = {
  ...printingsOf(partColourFixture),
  ...Object.fromEntries(Object.entries(printingsOf(fuseFixture)).map(([k, v]) => [`fuse:${k}`, v])),
  ...Object.fromEntries(Object.entries(printingsOf(adventureFixture)).map(([k, v]) => [`adventure:${k}`, v])),
};

describe("a split card finalized twice lands as a single pass would", () => {
  it("DMR #215 Fire // Ice: nothing ticked, then the split frame — the look ON, exact, never 'not yet verified'", () => {
    const card = printingsOf(partColourFixture)["dmr-215"]!;
    const ticked = new Set([...SEED, ...ticks("split")]);
    const first = finalizeImportMatch(mapScryfallToFormPatch(card), NONE);
    // (The first pass, nothing verified: the look off, "not yet verified".)
    expect(first.printed_part_color).toBe(false);
    expect(first.frame_match).toMatchObject({ status: "nearest", unverified: true });
    const twice = finalizeImportMatch(first, ticked);
    expect(twice.printed_part_color).toBeUndefined();
    expect(twice.frame_match?.status).toBe("exact");
    expect(twice.frame_match?.reason).toBeNull();
    expect((twice.frame_match as { unverified?: boolean }).unverified).toBeUndefined();
    expect(canonical(twice)).toBe(canonical(finalizeImportMatch(mapScryfallToFormPatch(card), ticked)));
    // …and back: ticked, then nothing — the look off and "not yet verified"
    // again, as a single pass with nothing ticked.
    const back = finalizeImportMatch(finalizeImportMatch(mapScryfallToFormPatch(card), ticked), NONE);
    expect(canonical(back)).toBe(canonical(first));
  });

  it("every split, aftermath, fuse and adventure printing, every ordered pair of lists", () => {
    const LISTS: Record<string, ReadonlySet<string>> = {
      none: NONE,
      seed: SEED,
      "seed + split": new Set([...SEED, ...ticks("split")]),
      "seed + split/r": new Set([...SEED, ...ticks("split", ["r"])]),
      "seed + aftermath": new Set([...SEED, ...ticks("aftermath")]),
      "seed + adventure": new Set([...SEED, ...ticks("adventure")]),
      all: ALL,
      "all but split/m": allBut("split/m"),
      "all but split/u and adventure/u": allBut("split/u", "adventure/u"),
    };
    const moved: string[] = [];
    let judged = 0;
    for (const [key, card] of Object.entries(SPLIT_ADVENTURE)) {
      const mapped = mapScryfallToFormPatch(card);
      // (An Omen printing in the adventure fixture — TDM #178 Disruptive
      // Stormbrood — is the Omen kind: its fallback rewrites the kind.)
      if (!["split", "aftermath", "adventure"].includes(String(mapped.kind))) continue;
      judged += 1;
      for (const [b, second] of Object.entries(LISTS)) {
        const once = canonical(finalizeImportMatch(mapped, second));
        for (const [a, first] of Object.entries(LISTS)) {
          const twice = canonical(finalizeImportMatch(finalizeImportMatch(mapped, first), second));
          if (twice !== once) moved.push(`${key}: ${a} → ${b}`);
        }
      }
    }
    expect(moved).toEqual([]);
    expect(judged).toBe(70);
  });
});

describe("any printing whose first pass only marked its match and part colour", () => {
  // The fix's contract over every fixture printing: where the first pass
  // changed nothing but the match's status / reason / mark and the part
  // colour verdict, a second pass with ANY list is a single pass with it.
  const LISTS: Record<string, ReadonlySet<string>> = { none: NONE, seed: SEED, all: ALL };
  const MARK_FIELDS = new Set(["status", "reason", "unverified"]);
  const onlyMarked = (mapped: Record<string, unknown>, first: Record<string, unknown>) => {
    for (const key of new Set([...Object.keys(mapped), ...Object.keys(first)])) {
      if (canonical(mapped[key]) === canonical(first[key])) continue;
      if (key === "printed_part_color") continue;
      if (key !== "frame_match") return false;
      const m = (mapped[key] ?? {}) as Record<string, unknown>;
      const f = (first[key] ?? {}) as Record<string, unknown>;
      for (const field of new Set([...Object.keys(m), ...Object.keys(f)])) {
        if (!MARK_FIELDS.has(field) && canonical(m[field]) !== canonical(f[field])) return false;
      }
    }
    return true;
  };

  it("lands as a single pass would", () => {
    const moved: string[] = [];
    let judged = 0;
    for (const [key, card] of allFixturePrintings()) {
      const mapped = mapScryfallToFormPatch(card);
      if (!mapped.frame_match) continue;
      for (const [a, first] of Object.entries(LISTS)) {
        const firstPass = finalizeImportMatch(mapped, first);
        if (!onlyMarked(mapped as Record<string, unknown>, firstPass as Record<string, unknown>)) continue;
        for (const [b, second] of Object.entries(LISTS)) {
          judged += 1;
          const twice = canonical(finalizeImportMatch(firstPass, second));
          if (twice !== canonical(finalizeImportMatch(mapped, second))) moved.push(`${key}: ${a} → ${b}`);
        }
      }
    }
    expect(moved).toEqual([]);
    // (Thousands of pairs — never a vacuous sweep.)
    expect(judged).toBeGreaterThan(20_000);
    // Every fixture printing × every ordered pair of lists: seconds on a busy
    // CI runner, and the fixtures only grow — never vitest's 5 s default.
  }, 120_000);

  it("a mapped patch carries neither mark: a single pass is unchanged by the read-back", () => {
    const marked: string[] = [];
    for (const [key, card] of allFixturePrintings()) {
      const mapped = mapScryfallToFormPatch(card) as { printed_part_color?: unknown; frame_match?: { unverified?: unknown } };
      if (mapped.printed_part_color !== undefined || mapped.frame_match?.unverified !== undefined) marked.push(key);
    }
    expect(marked).toEqual([]);
  }, 120_000);
});
