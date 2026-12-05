import { describe, expect, it } from "vitest";
import fixture from "./fixtures/leveler-printings.json";
import { frameMatchFromScryfall, kindFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { parseLevelerText, serializeLeveler } from "@/lib/cards/leveler";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.5e — every leveler printing on Scryfall (63, captured 2026-12-04:
// tests/unit/scryfall/fixtures/leveler-printings.json) through the import
// (owner decision 2a):
//   • every creature leveler is the Leveler kind; its oracle text IS the
//     frame's grammar (two levels, each with its P/T), stored as it is;
//   • the 14 black-bordered 2015 printings land EXACT on `m15leveler` once
//     it is verified in the colour; the 45 on the 2003 frame, the white-
//     bordered MB2 #23 and the two Secret Lair borderless ones NEAREST on it
//     (the 2003 design is TODO 4.5e's PR 3; the white border 4.30; the
//     borderless layout frames 4.38);
//   • short of the frame in the colour, the import is main's landing — the
//     creature on m15 (modern for a 2003 printing, m15 for the borderless);
//   • the playtest land (MB2 #620) keeps its own kind and main's landing;
//   • no AI remix lands on the frame (its levels' grammar is PR 2's).
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as { printings: Record<string, ScryfallCard> }).printings;
const KEYS = Object.keys(PRINTINGS);
const card = (key: string) => {
  const found = PRINTINGS[key];
  if (!found) throw new Error(`no captured printing ${key}`);
  return found;
};
const PLAYTEST = "mb2-620";
const CREATURES = KEYS.filter((k) => k !== PLAYTEST);
const BLACK_2015 = CREATURES.filter((k) => card(k).frame === "2015" && card(k).border_color === "black");
const OLD_2003 = CREATURES.filter((k) => card(k).frame === "2003");
const KEYS7 = ["w", "u", "b", "r", "g", "m", "c"];
const ALL_VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS7.map((k) => `${t}/${k}`)));
const LEVELER_UNVERIFIED = new Set([...ALL_VERIFIED].filter((k) => !k.startsWith("m15leveler/")));

describe("the leveler printings, imported", () => {
  it("captures all 63: 45 on the 2003 frame, 14 black-bordered 2015, MB2 #23 white, two borderless and the playtest land", () => {
    expect(KEYS).toHaveLength(63);
    expect(OLD_2003).toHaveLength(45);
    expect(BLACK_2015).toHaveLength(14);
    expect(CREATURES.filter((k) => card(k).border_color === "white")).toEqual(["mb2-23"]);
    expect(CREATURES.filter((k) => card(k).border_color === "borderless").sort()).toEqual(["sld-1222", "sld-1281"]);
    for (const key of KEYS) expect(card(key).layout, key).toBe("leveler");
  });

  it("is the Leveler kind, its oracle text the frame's grammar — two levels, each with its P/T — stored as it is", () => {
    for (const key of CREATURES) {
      const printing = card(key);
      const patch = mapScryfallToFormPatch(printing);
      expect(kindFromScryfall(printing), key).toBe("leveler");
      expect(patch.kind, key).toBe("leveler");
      expect(patch.card_type, key).toBe("creature");
      expect(patch.rules_text, key).toBe(printing.oracle_text);
      const parsed = parseLevelerText(patch.rules_text);
      expect(parsed.levels, key).toHaveLength(2);
      for (const level of parsed.levels) {
        expect(level.power, key).not.toBe("");
        expect(level.toughness, key).not.toBe("");
      }
      expect(parsed.levels[0]!.to, key).not.toBeNull();
      expect(parsed.levels[1]!.to, key).toBeNull();
      // Every printing's second range starts right after the first's end.
      expect(parsed.levels[1]!.from, key).toBe(parsed.levels[0]!.to! + 1);
      expect(parsed.intro, key).toMatch(/^Level up /);
      expect(serializeLeveler(parsed.intro, parsed.levels), key).toBe(printing.oracle_text);
    }
  });

  it("names the leveler frame: exact on the 14 black-bordered 2015 printings, nearest on the rest", () => {
    for (const key of CREATURES) {
      const match = frameMatchFromScryfall(card(key));
      expect(match.template, key).toBe("m15leveler");
      expect(match.status, key).toBe(BLACK_2015.includes(key) ? "exact" : "nearest");
    }
    for (const key of OLD_2003) {
      const match = frameMatchFromScryfall(card(key));
      expect(match.signature, key).toBe("leveler/older");
      expect(match.blockedBy, key).toBe("4.5e");
    }
    expect(frameMatchFromScryfall(card("mb2-23")).blockedBy).toBe("4.30");
    expect(frameMatchFromScryfall(card("sld-1222")).blockedBy).toBe("4.38");
  });

  it("lands on the frame once it is verified in the colour", () => {
    for (const key of CREATURES) {
      const done = finalizeImportMatch(mapScryfallToFormPatch(card(key)), ALL_VERIFIED);
      expect(done.kind, key).toBe("leveler");
      expect(done.frame_template, key).toBeUndefined();
      expect(done.frame_match?.template, key).toBe("m15leveler");
      expect(done.frame_match?.landOn, key).toBeUndefined();
      expect(done.frame_match?.status, key).toBe(BLACK_2015.includes(key) ? "exact" : "nearest");
      // (main's landing stays on the finalized patch, for a second pass.)
      expect(done.printed_leveler_main, key).toEqual({ frame_template: card(key).frame === "2003" ? "modern" : "m15" });
    }
  });

  it("short of it, is main's import: the creature on the frame main landed it on", () => {
    for (const key of CREATURES) {
      const printing = card(key);
      const done = finalizeImportMatch(mapScryfallToFormPatch(printing), LEVELER_UNVERIFIED);
      const main = printing.frame === "2003" ? "modern" : "m15";
      expect(done.kind, key).toBe("creature");
      expect(done.frame_template, key).toBe(main);
      expect(done.frame_match?.landOn, key).toBe(main);
      expect(done.frame_match?.status, key).toBe("nearest");
      expect(done.rules_text, key).toBe(printing.oracle_text);
      expect(done.printed_leveler_main, key).toEqual({ frame_template: main });
    }
  });

  it("finalized twice — Bulk Customize and Re-art finalize the import, then the remix again — lands as once with the second list, or stays where it fell (#861 round 2)", () => {
    // The 2003 printings are the ones whose main landing is NOT the m15
    // default: a second pass that lost the record landed them on m15.
    const older = CREATURES.filter((key) => card(key).frame === "2003");
    expect(older.length).toBeGreaterThan(0);
    for (const key of CREATURES) {
      const mapped = mapScryfallToFormPatch(card(key));
      const once = (keys: ReadonlySet<string>) => finalizeImportMatch(mapped, keys);
      const twice = (a: ReadonlySet<string>, b: ReadonlySet<string>) => finalizeImportMatch(finalizeImportMatch(mapped, a), b);
      // A wider list, then a narrower one: the narrower one's landing.
      expect(twice(ALL_VERIFIED, LEVELER_UNVERIFIED), key).toEqual(once(LEVELER_UNVERIFIED));
      // The same list twice: the same patch.
      expect(twice(ALL_VERIFIED, ALL_VERIFIED), key).toEqual(once(ALL_VERIFIED));
      expect(twice(LEVELER_UNVERIFIED, LEVELER_UNVERIFIED), key).toEqual(once(LEVELER_UNVERIFIED));
      // Fallen back once, it stays there whatever the second list: never
      // the creature kind on the leveler frame.
      expect(twice(LEVELER_UNVERIFIED, ALL_VERIFIED), key).toEqual(once(LEVELER_UNVERIFIED));
    }
    for (const key of older) {
      const done = finalizeImportMatch(finalizeImportMatch(mapScryfallToFormPatch(card(key)), ALL_VERIFIED), LEVELER_UNVERIFIED);
      expect([done.kind, done.frame_template, done.frame_match?.landOn], key).toEqual(["creature", "modern", "modern"]);
    }
  });

  it("keeps the playtest land (MB2 #620) on main's landing, its own kind", () => {
    const printing = card(PLAYTEST);
    expect(kindFromScryfall(printing)).toBe("land");
    const match = frameMatchFromScryfall(printing);
    expect([match.status, match.template]).toEqual(["nearest", "m15land"]);
    // Its gap is 4.5e's (`leveler`), no longer 4.27's `layout`.
    expect([match.signature, match.blockedBy, match.reason]).toEqual(["era/2015+leveler", "4.5e", "PipGlyph's leveler frame draws creatures only"]);
    const done = finalizeImportMatch(mapScryfallToFormPatch(printing), ALL_VERIFIED);
    expect([done.kind, done.frame_template]).toEqual(["land", "m15land"]);
  });

  it("an AI remix lands where the import does (PR 2): the leveler frame once verified in its colour, main's landing short of it", () => {
    for (const key of CREATURES) {
      const printing = card(key);
      const remix = remixFrameFor(mapScryfallToFormPatch(printing), ALL_VERIFIED);
      expect(remix.ok, key).toBe(true);
      if (!remix.ok) continue;
      expect(remix.template, key).toBe("m15leveler");
      expect(remix.card_type, key).toBe("creature");
      const before = remixFrameFor(mapScryfallToFormPatch(printing), LEVELER_UNVERIFIED);
      expect(before.ok, key).toBe(true);
      if (!before.ok) continue;
      expect(before.template, key).toBe(printing.frame === "2003" ? "modern" : "m15");
      expect(before.card_type, key).toBe("creature");
    }
  });
});
