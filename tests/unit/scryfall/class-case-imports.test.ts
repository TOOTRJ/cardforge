import { describe, expect, it } from "vitest";
import fixture from "./fixtures/class-case-printings.json";
import { frameMatchFromScryfall, kindFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { classTextFits, caseTextFits } from "@/lib/cards/class-case";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { importedAnatomy, resolveTwoColor } from "@/lib/cards/anatomy";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// TODO 4.5e — every Class and Case printing on Scryfall (100, captured
// 2026-12-04: tests/unit/scryfall/fixtures/class-case-printings.json)
// through the import (owner decisions 2026-12-04):
//   • the Enchantment kind, its Class / Case subtype and Scryfall's oracle
//     text — the text the frame draws (no row is written);
//   • short of the frame in the card's colour: main's landing, M15 — the
//     note naming 4.5e now, where main's named 4.27;
//   • once the frame is verified: EXACT on `class` / `case` for a plain
//     printing — the two-colour Classes on their gold-split pairs since PR 2
//     (riding the `m` tick, the switch on as printed) and every stamped one
//     with its stamp; NEAREST there for the textured 2026 printings (the
//     starfield look, PR 3); the colourless Case (MKM #1) lands on main's
//     M15 whatever is ticked — its print is the see-through frame (PR 3),
//     never `case/c`'s artifact stand-in (owner decision 12; the #858
//     check); the borderless one-offs stay 4.38's.
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as { printings: Record<string, ScryfallCard> }).printings;
const card = (key: string) => {
  const found = PRINTINGS[key];
  if (!found) throw new Error(`no captured printing ${key}`);
  return found;
};
const KEYS = Object.keys(PRINTINGS);
const ALL = FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `${t}/${k}`));
/** Every frame verified but the two frames' `c` (never offered). */
const VERIFIED = new Set(ALL.filter((k) => k !== "class/c" && k !== "case/c"));
/** …and with neither frame verified in any colour. */
const UNVERIFIED = new Set(ALL.filter((k) => !k.startsWith("class/") && !k.startsWith("case/")));
const plain = (key: string) => card(key).border_color === "black";
const textured = (key: string) => (card(key).frame_effects ?? []).includes("enchantment");
const twoColour = (key: string) => (card(key).colors ?? []).length === 2;
const hybrid = (key: string) => twoColour(key) && /\{[WUBRG]\/[WUBRG]\}/.test(card(key).mana_cost ?? "");

describe("the Class and Case printings, imported", () => {
  it("captures all 100: 73 Classes, 27 Cases", () => {
    expect(KEYS).toHaveLength(100);
    expect(KEYS.filter((k) => card(k).layout === "class")).toHaveLength(73);
    expect(KEYS.filter((k) => card(k).layout === "case")).toHaveLength(27);
  });

  it("is the Enchantment kind with its subtype and Scryfall's text — which draws on the frame", () => {
    for (const key of KEYS) {
      const printing = card(key);
      const patch = mapScryfallToFormPatch(printing);
      expect(kindFromScryfall(printing), key).toBe("enchantment");
      expect(patch.card_type, key).toBe("enchantment");
      expect(patch.subtypes_text, key).toBe(printing.layout === "class" ? "Class" : "Case");
      expect(patch, key).not.toHaveProperty("face_content");
      // The text in the frame's grammar (lib/cards/class-case.ts): a level
      // line on every Class, both sections on every Case.
      expect(printing.layout === "class" ? classTextFits(patch.rules_text) : caseTextFits(patch.rules_text), key).toBe(true);
    }
  });

  it("names the frame and the reason for every printing", () => {
    const table: Record<string, number> = {};
    for (const key of KEYS) {
      const m = frameMatchFromScryfall(card(key));
      const row = `${m.status} ${m.template}${m.onceVerified ? `→${m.onceVerified}` : ""} ${m.signature} ${m.blockedBy ?? "-"}`;
      table[row] = (table[row] ?? 0) + 1;
    }
    expect(table).toEqual({
      "nearest m15→class class/2015 4.5e": 41,
      "nearest m15→class class/2015+two-colour 4.5e": 21,
      "nearest m15→class class/2015+two-colour-hybrid 4.5e": 1,
      "nearest m15→class class/2015+nyx 4.5e": 7,
      // (The two Arena Cases among them.)
      "nearest m15→case case/2015 4.5e": 25,
      // MKM #1: the see-through Case (PR 3) — never exact on `case/c`, the
      // artifact frame standing in (the #858 check).
      "nearest case case/colourless 4.5e": 1,
      "nearest m15→case case/2015+nyx 4.5e": 1,
      "nearest m15borderless borderless/layout 4.38": 2,
      "unsupported m15borderless borderless/poster -": 1,
    });
  });

  it("lands EXACT on its frame once verified in its colour — nearest where the frame doesn't draw the print yet", () => {
    const table: Record<string, number> = {};
    for (const key of KEYS) {
      const patch = finalizeImportMatch(mapScryfallToFormPatch(card(key)), VERIFIED);
      expect(patch.kind, key).toBe("enchantment");
      const row = `${patch.frame_match?.status} ${patch.frame_template}`;
      table[row] = (table[row] ?? 0) + 1;
      if (!plain(key)) continue;
      if (card(key).colors?.length === 0) {
        // MKM #1: the see-through colourless Case (PR 3) — main's M15.
        expect(patch.frame_template, key).toBe("m15");
      } else {
        expect(patch.frame_template, key).toBe(card(key).layout);
        // The two-colour Classes are exact since PR 2 (the gold-split pairs,
        // riding the `m` tick), the switch on as printed; the textured 2026
        // printings stay nearest (the starfield, PR 3).
        // (YSOS #13, an Arena card, is a HYBRID two-colour Class: no hybrid
        // dress is built — none was printed on paper — so it stays nearest
        // with that gap, and DRAWS the gold-split pair: the next test.)
        expect(patch.frame_match?.status, key).toBe(textured(key) || hybrid(key) ? "nearest" : "exact");
        expect(patch.printed_two_color, key).toBe(twoColour(key) ? true : undefined);
        // What the card draws on its landing: every two-colour Class its
        // pair's gold-split master (the switch on, the pair as its colour).
        const { style, colorIdentity } = importedAnatomy(patch, patch.frame_template);
        const look = resolveTwoColor(getFrameProfile(patch.frame_template ?? ""), style, { colors: colorIdentity, cost: patch.cost ?? null, cardType: patch.card_type ?? null });
        expect(look, key).toEqual(twoColour(key) ? { pair: patch.color_pair, dress: "split", masterKey: patch.color_pair } : null);
        // The stamp follows the printing (PR 2: the notch on both frames).
        expect(patch.printed_stamp, key).toBe(card(key).security_stamp === "oval" ? "oval" : "none");
      }
    }
    expect(table).toEqual({
      "exact class": 62,
      "nearest class": 8,
      "exact case": 25,
      "nearest case": 1,
      // MKM #1 (main's M15), and the borderless one-offs where main landed
      // them: M15 (4.38's).
      "nearest m15": 3,
      "unsupported m15": 1,
    });
  });

  it("draws the Arena hybrid Class (YSOS #13) on the gold-split pair — the hybrid dress falls back to split, as on every split-only frame", () => {
    // PR 2 (the #869 check): with `class/m` ticked the import lands on
    // `class` NEAREST (the `two-colour-hybrid` gap: no hybrid dress, none
    // printed on paper) with the switch ON and the pair as its colour, and
    // resolveTwoColor falls back from the hybrid dress to the split one —
    // where main drew the plain gold frame (["multicolor"], no pair
    // masters). A new hybrid-cost Class in the creator draws the same.
    const patch = finalizeImportMatch(mapScryfallToFormPatch(card("ysos-13")), VERIFIED);
    expect(hybrid("ysos-13")).toBe(true);
    expect(patch.frame_template).toBe("class");
    expect(patch.frame_match?.status).toBe("nearest");
    expect(patch.frame_match?.gaps).toEqual(["two-colour-hybrid"]);
    const { style, colorIdentity } = importedAnatomy(patch, "class");
    expect(style.twoColor).toBe(true);
    expect(colorIdentity).toEqual(["black", "green"]);
    expect(resolveTwoColor(getFrameProfile("class"), style, { colors: colorIdentity, cost: "{B/G}", cardType: "enchantment" })).toEqual({ pair: "bg", dress: "split", masterKey: "bg" });
    // Off, the gold frame — the look main drew.
    expect(resolveTwoColor(getFrameProfile("class"), { twoColor: false }, { colors: colorIdentity, cost: "{B/G}", cardType: "enchantment" })).toBeNull();
  });

  it("is main's landing short of the frame in its colour — the match naming the frame it waits for", () => {
    for (const key of KEYS) {
      const printing = card(key);
      const patch = finalizeImportMatch(mapScryfallToFormPatch(printing), UNVERIFIED);
      expect(patch.kind, key).toBe("enchantment");
      // M15 for every printing, as main landed them (the borderless ones too).
      expect(patch.frame_template, key).toBe("m15");
      expect(patch.rules_text, key).toBe(printing.oracle_text);
      if (!plain(key)) continue;
      if (printing.colors?.length === 0) {
        // MKM #1: the see-through frame it waits for, landing on M15.
        expect(patch.frame_match, key).toMatchObject({ status: "nearest", template: "case", landOn: "m15", signature: "case/colourless", blockedBy: "4.5e" });
        continue;
      }
      // …and the match: the Class / Case frame, not yet verified in the
      // colour (main's said "PipGlyph has no Class layout yet", 4.27).
      expect(patch.frame_match, key).toMatchObject({ status: "nearest", template: "m15", signature: expect.stringMatching(/^(class|case)\/2015/), onceVerified: printing.layout });
    }
  });

  it("never lands the colourless Case EXACT on `case/c` — the artifact frame standing in — even with it ticked (the #858 check)", () => {
    const printing = card("mkm-1");
    expect(printing.colors).toEqual([]);
    for (const verified of [VERIFIED, new Set(ALL)]) {
      const patch = finalizeImportMatch(mapScryfallToFormPatch(printing), verified);
      expect(patch.frame_template).toBe("m15");
      expect(patch.frame_match).toMatchObject({ status: "nearest", template: "case", landOn: "m15", blockedBy: "4.5e" });
    }
  });
});
