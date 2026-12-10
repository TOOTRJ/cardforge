import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/omen-printings.json";
import mainLandings from "./fixtures/omen-main-landings.json";
import { importedAnatomy } from "@/lib/cards/anatomy";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { frameMatchFromScryfall, kindFromScryfall } from "@/lib/scryfall/import-mapper";
// A List printing's collector line as main wrote it (the TODO 4.76 follow-up
// moves it; list-collector-line.test.ts holds the move).
import { mapScryfallToFormPatchAsMainListLine as mapScryfallToFormPatch } from "./list-line-main";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { withoutListStampKeys } from "./list-stamp-keys";

// ---------------------------------------------------------------------------
// TODO 4.27 (the layout family's first step) — every Omen printing on
// Scryfall (37, captured 2026-12-02: tests/unit/scryfall/fixtures/
// omen-printings.json) through the import:
//   • an Omen printing (layout "adventure", its second face an Omen) is the
//     Omen kind and KEEPS the spell as the back face, which the Omen frame
//     draws as its left-hand page (main imported it as an adventure on the
//     adventure frame, nearest with the `omen` gap);
//   • the 24 plain printings (TDM, PTDM, PLST and the three Alchemy YTDM)
//     land EXACT on `omen` once it is verified in the card's colour — their
//     spell's page in its own colour is drawn (the `part-colour` gap drawn
//     there); short of the tick, main's landing: the adventure kind on the
//     adventure frame, the spell its storybook page;
//   • the 10 draconic showcase printings stay nearest (the showcase frame,
//     landing on the Omen frame), and the 3 borderless reversible ones
//     nearest on the borderless frame with the `omen` gap (Scryfall files
//     them as reversible cards: the creature alone).
// ---------------------------------------------------------------------------

/** The combos supabase/seed.sql verifies (production's list). */
function seedVerifiedKeys(): Set<string> {
  const sql = readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8");
  const block = /-- frame_reviews:begin\n([\s\S]*?)-- frame_reviews:end/.exec(sql)?.[1].replace(/--.*$/gm, "");
  if (!block) throw new Error("frame_reviews block missing from seed.sql");
  const everyColour = /unnest\(array\[([^\]]*)\]\)\s+as t/.exec(block)?.[1] ?? "";
  const keys = new Set<string>();
  for (const [, template] of everyColour.matchAll(/'([^']+)'/g)) for (const colour of ["w", "u", "b", "r", "g", "c", "m"]) keys.add(frameComboKey(template, colour));
  for (const [, template, colour] of block.matchAll(/\('([^']+)',\s*'([wubrgcm])',\s*true/g)) keys.add(frameComboKey(template, colour));
  return keys;
}
/** JSON with every object's keys sorted (undefined dropped, as JSON does) —
 *  the probe's, which wrote omen-main-landings.json. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]])) : v,
  );
}
type MainLanding = { kind: string; frame_template: string | null; printed_part_color: false | null; style: Record<string, unknown>; colorIdentity: string[] | null; patch: string };
const MAIN = mainLandings as unknown as { main: string; sets: Record<string, Record<string, MainLanding>> };

const PRINTINGS = (fixture as unknown as { printings: Record<string, ScryfallCard> }).printings;
const card = (key: string) => {
  const found = PRINTINGS[key];
  if (!found) throw new Error(`no captured printing ${key}`);
  return found;
};
const KEYS = Object.keys(PRINTINGS);
const ALL_VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `${t}/${k}`)));
const OMEN_UNVERIFIED = new Set([...ALL_VERIFIED].filter((k) => !k.startsWith("omen/")));
const isReversible = (key: string) => card(key).layout === "reversible_card";
const isShowcase = (key: string) => (card(key).frame_effects ?? []).includes("showcase");

describe("the Omen printings, imported", () => {
  it("captures all 37", () => {
    expect(KEYS).toHaveLength(37);
    expect(KEYS.filter(isShowcase)).toHaveLength(10);
    expect(KEYS.filter(isReversible).sort()).toEqual(["tdm-378", "tdm-379", "tdm-381"]);
  });

  it("is the Omen kind and keeps the spell as the back face — but a reversible printing", () => {
    for (const key of KEYS) {
      const printing = card(key);
      const patch = mapScryfallToFormPatch(printing);
      if (isReversible(key)) {
        expect(kindFromScryfall(printing), key).toBe("creature");
        continue;
      }
      expect(kindFromScryfall(printing), key).toBe("omen");
      expect(patch.kind, key).toBe("omen");
      expect(patch.card_type, key).toBe("creature");
      expect(patch.title, key).toBe(printing.card_faces![0]!.name);
      const spell = printing.card_faces![1]!;
      expect(patch.back_face, key).toMatchObject({ title: spell.name, cost: spell.mana_cost, rules_text: spell.oracle_text });
      expect(["instant", "sorcery"], key).toContain(patch.back_face!.card_type);
      expect(patch.back_face!.subtypes_text, key).toBe("Omen");
    }
  });

  it("names the frame and the reason for every printing", () => {
    const table: Record<string, number> = {};
    for (const key of KEYS) {
      const m = frameMatchFromScryfall(card(key));
      const row = `${m.status} ${m.template}${m.landOn ? `→${m.landOn}` : ""} ${m.signature} ${m.blockedBy ?? "-"}`;
      table[row] = (table[row] ?? 0) + 1;
    }
    expect(table).toEqual({
      // The plain printings — the Stormbroods' pages in their spells' own
      // colours (the `part-colour` gap, drawn by the page overlay) and
      // YTDM #26's gold creature included.
      "exact omen layout/2015 -": 24,
      // The draconic showcase (TDM #292–322): its own frame, landing on the
      // Omen frame (the Omen kind wears it alone).
      "nearest tarkirdraconic→omen showcase/tdm/draconic -": 10,
      // The borderless reversible printings (TDM #378, #379, #381): the
      // creature on the borderless frame, the Omen page a gap there.
      "nearest m15borderless→m15 borderless/standard+omen 4.27": 3,
    });
    // TDM #136 Bloomvine Regent // Claim Territory: the reference.
    expect(frameMatchFromScryfall(card("tdm-136"))).toMatchObject({ status: "exact", template: "omen" });
  });

  it("keeps the spell's own colour, from its cost (TODO 4.26)", () => {
    const backColour = (key: string) => mapScryfallToFormPatch(card(key)).back_face?.color_identity;
    expect(backColour("tdm-136")).toEqual(["green"]);
    // TDM #178 Disruptive Stormbrood: a green creature, a black Omen page.
    expect(mapScryfallToFormPatch(card("tdm-178")).color_identity).toEqual(["green"]);
    expect(backColour("tdm-178")).toEqual(["black"]);
    // …and the part-colour look on (no `printed_part_color: false`), as the
    // printing draws it.
    expect(mapScryfallToFormPatch(card("tdm-178")).printed_part_color).toBeUndefined();
  });

  it("lands exact on the frame once it is verified in the colour; nearest, as an adventure, while it isn't", () => {
    const patch = mapScryfallToFormPatch(card("tdm-136"));
    expect(finalizeImportMatch(patch, ALL_VERIFIED)).toMatchObject({ kind: "omen", frame_match: { status: "exact", template: "omen" } });
    expect(finalizeImportMatch(patch, OMEN_UNVERIFIED).frame_match?.status).toBe("nearest");
    // The AI deck remix lands where the import does (remixFrameFor).
    expect(remixFrameFor(patch, ALL_VERIFIED)).toEqual({ ok: true, template: "omen", card_type: "creature" });
    expect(remixFrameFor(patch, OMEN_UNVERIFIED)).toMatchObject({ ok: true, template: "adventure", card_type: "creature" });
  });

  it("short of the frame in the colour, imports as main did: the adventure kind on the adventure frame, the spell its page", () => {
    for (const key of KEYS) {
      if (isReversible(key)) continue;
      const printing = card(key);
      const patch = mapScryfallToFormPatch(printing);
      const finalized = finalizeImportMatch(patch, OMEN_UNVERIFIED);
      expect(finalized.kind, key).toBe("adventure");
      // (A layout kind keeps frame_template unset: the kind fixes the frame.)
      expect(finalized.frame_template, key).toBeUndefined();
      expect(finalized.frame_match, key).toMatchObject({ status: "nearest", template: isShowcase(key) ? "tarkirdraconic" : "omen", landOn: "adventure" });
      expect(finalized.back_face?.title, key).toBe(printing.card_faces![1]!.name);
      const plan = importFramePlan(finalized, OMEN_UNVERIFIED, "m15");
      expect(plan.mode, key).toBe("choose");
      if (plan.mode === "choose") expect(plan.preselected, key).toEqual({ template: "adventure" });
      expect(remixFrameFor(patch, OMEN_UNVERIFIED), key).toMatchObject({ ok: true, template: "adventure" });
    }
    // Published in green alone: a green card is the Omen kind, a blue one an adventure.
    const greenOnly = new Set([...OMEN_UNVERIFIED, "omen/g"]);
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("tdm-136")), greenOnly).kind).toBe("omen");
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("tdm-51")), greenOnly).kind).toBe("adventure");
  });

  // The independent check of #856: the fallback kept the OMEN frame's
  // part-colour verdict (off wherever the Omen frame isn't verified) on the
  // adventure landing, where main left the look on — 14 printings lost the
  // page in the spell's colour. The fallback is main's import, field for
  // field: main's own code's output, captured (omen-main-landings.json).
  it("short of the frame, imports exactly as main did: the whole patch, the part colour and the anatomy", () => {
    const withoutOmen = (keys: ReadonlySet<string>) => new Set([...keys].filter((k) => !k.startsWith("omen/")));
    const sets: Record<string, Set<string>> = {
      seed: withoutOmen(seedVerifiedKeys()),
      all: OMEN_UNVERIFIED,
      "all-but-adventure-b": new Set([...OMEN_UNVERIFIED].filter((k) => k !== "adventure/b")),
    };
    expect(Object.keys(MAIN.sets).sort()).toEqual(Object.keys(sets).sort());
    const stormbroods = ["tdm-178", "tdm-213", "tdm-221", "tdm-232", "tdm-234", "ytdm-5", "ytdm-26"];
    for (const [name, verified] of Object.entries(sets)) {
      const rows = MAIN.sets[name]!;
      expect(Object.keys(rows).sort(), name).toEqual(KEYS.filter((k) => !isReversible(k)).sort());
      for (const [key, want] of Object.entries(rows)) {
        const { frame_match: match, ...patch } = finalizeImportMatch(mapScryfallToFormPatch(card(key)), verified);
        // (The match still names the Omen frame: what the chooser and the
        // request log say is missing — the one intended difference.)
        expect(match?.landOn, `${name} ${key}`).toBe("adventure");
        const anatomy = importedAnatomy(patch, patch.frame_template ?? "adventure");
        expect(
          {
            kind: patch.kind,
            frame_template: patch.frame_template ?? null,
            printed_part_color: patch.printed_part_color ?? null,
            // (The List's stamp's keys, TODO 4.76, are list-stamp-landings-main.test.ts's.)
            style: withoutListStampKeys(anatomy.style),
            colorIdentity: anatomy.colorIdentity ?? null,
            patch: createHash("sha256").update(canonical(withoutListStampKeys(patch))).digest("hex").slice(0, 16),
          },
          `${name} ${key}`,
        ).toEqual(want);
      }
      // Not vacuous: the page in the spell's colour stays ON where main's
      // was (every set but the one without the adventure's black page).
      for (const key of stormbroods.filter((k) => rows[k])) {
        if (name !== "all-but-adventure-b") expect(rows[key]!.printed_part_color, `${name} ${key}`).toBeNull();
      }
    }
    expect(Object.values(MAIN.sets["all-but-adventure-b"]!).filter((r) => r.printed_part_color === false).length).toBeGreaterThan(0);
  });

  // A future "omen" layout value (isOmenCard) is read everywhere the kind
  // is: the part colours, the page's colour, the registry's facts.
  it("reads a future \"omen\" layout as today's Omen printings", () => {
    for (const key of KEYS.filter((k) => !isReversible(k))) {
      const printing = card(key);
      const future = { ...printing, layout: "omen" } as ScryfallCard;
      expect(kindFromScryfall(future), key).toBe("omen");
      expect(mapScryfallToFormPatch(future), key).toEqual(mapScryfallToFormPatch(printing));
      expect(frameMatchFromScryfall(future), key).toEqual(frameMatchFromScryfall(printing));
    }
  });

  it("a page of another colour needs that colour verified too, or the look goes off (M1)", () => {
    // TDM #178: green creature, black Omen page. Green alone: the Omen kind,
    // the page drawn in the card's own colour (the look off).
    const patch = mapScryfallToFormPatch(card("tdm-178"));
    const greenOnly = new Set([...OMEN_UNVERIFIED, "omen/g"]);
    expect(finalizeImportMatch(patch, greenOnly)).toMatchObject({ kind: "omen", printed_part_color: false });
    const both = new Set([...greenOnly, "omen/b"]);
    const finalized = finalizeImportMatch(patch, both);
    expect(finalized.kind).toBe("omen");
    expect(finalized.printed_part_color).toBeUndefined();
  });
});
