import { describe, expect, it } from "vitest";
import fixture from "./fixtures/prototype-printings.json";
import { frameMatchFromScryfall, kindFromScryfall, mapScryfallToFormPatch, verifiedFrameMatchFromScryfall } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch, prototypeMainPatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { frameRequestFromImport } from "@/lib/frames/frame-requests";
import { parsePrototypeText } from "@/lib/cards/prototype";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7 — every prototype printing on Scryfall (49, captured 2026-12-04:
// tests/unit/scryfall/fixtures/prototype-printings.json) through the import
// (owner decisions 2, 3, 11):
//   • every printing is the Prototype kind; its oracle text IS the frame's
//     grammar (the Prototype line first), stored as it is;
//   • its colour is the BAND's — the prototype cost's, Scryfall's colour
//     identity (the card itself is colourless: main's import's colour);
//   • the 42 plain printings land EXACT on `prototype` once it is verified
//     in the band's colour; the 7 extended-art ones NEAREST on it (the
//     extended-art dress is the frame's PR 3);
//   • short of the frame in the colour, the import is main's: the
//     colourless creature on m15artifact / extendedart;
//   • no AI remix lands on the frame (the Prototype line is the AI PR's).
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as { printings: Record<string, ScryfallCard> }).printings;
const KEYS = Object.keys(PRINTINGS);
const card = (key: string) => PRINTINGS[key]!;
const EXTENDED = KEYS.filter((k) => (card(k).frame_effects ?? []).includes("extendedart"));
const PLAIN = KEYS.filter((k) => !EXTENDED.includes(k));
const KEYS7 = ["w", "u", "b", "r", "g", "m", "c"];
const ALL_VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS7.map((k) => `${t}/${k}`)));
const PROTOTYPE_UNVERIFIED = new Set([...ALL_VERIFIED].filter((k) => !k.startsWith("prototype/")));
const BAND: Record<string, string> = { W: "white", U: "blue", B: "black", R: "red", G: "green" };

describe("the prototype printings, imported", () => {
  it("captures all 49: 42 plain (33 paper, 9 digital), 7 extended art", () => {
    expect(KEYS).toHaveLength(49);
    expect(PLAIN).toHaveLength(42);
    expect(EXTENDED).toHaveLength(7);
    for (const key of KEYS) expect(card(key).layout, key).toBe("prototype");
  });

  it("is the Prototype kind, its oracle text stored as it is, its colour the band's", () => {
    for (const key of KEYS) {
      const printing = card(key);
      const patch = mapScryfallToFormPatch(printing);
      expect(kindFromScryfall(printing), key).toBe("prototype");
      expect(patch.kind, key).toBe("prototype");
      expect(patch.card_type, key).toBe("creature");
      expect(patch.supertype, key).toBe("Artifact");
      expect(patch.rules_text, key).toBe(printing.oracle_text);
      expect(parsePrototypeText(patch.rules_text).prototype, key).not.toBeNull();
      expect(patch.color_identity, key).toEqual((printing.color_identity ?? []).map((c) => BAND[c]));
      // Its own cost and P/T are the card's (CR 719.4).
      expect(patch.cost, key).toBe(printing.mana_cost);
      expect([patch.power, patch.toughness], key).toEqual([printing.power, printing.toughness]);
      // …and main's import is kept for the landing short of the frame.
      expect(patch.printed_prototype_main, key).toMatchObject({ kind: "creature", color_identity: ["colorless"] });
    }
  });

  it("the plain printings are EXACT on the Prototype frame once it is verified in the band's colour", () => {
    for (const key of PLAIN) {
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(card(key)), ALL_VERIFIED);
      expect(finalized.kind, key).toBe("prototype");
      expect(finalized.frame_match, key).toMatchObject({ status: "exact", template: "prototype" });
      expect(verifiedFrameMatchFromScryfall(card(key), ALL_VERIFIED).status, key).toBe("exact");
    }
  });

  it("the extended-art printings are NEAREST on it (no extended-art dress yet: the frame's PR 3)", () => {
    for (const key of EXTENDED) {
      expect(frameMatchFromScryfall(card(key)), key).toMatchObject({ status: "nearest", template: "prototype", blockedBy: "4.7" });
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(card(key)), ALL_VERIFIED);
      expect(finalized.kind, key).toBe("prototype");
      expect(finalized.frame_match?.status, key).toBe("nearest");
    }
  });

  it("short of the frame in the band's colour, the import LANDS as main's — the colourless creature on m15artifact / extendedart — and its match names the Prototype frame, not yet verified in the band's colour (#863 round 2)", () => {
    for (const key of KEYS) {
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(card(key)), PROTOTYPE_UNVERIFIED);
      const landing = EXTENDED.includes(key) ? "extendedart" : "m15artifact";
      expect(finalized.kind, key).toBe("creature");
      expect(finalized.color_identity, key).toEqual(["colorless"]);
      expect(finalized.frame_template, key).toBe(landing);
      const match = finalized.frame_match!;
      expect([match.template, match.status, match.landOn], key).toEqual(["prototype", "nearest", landing]);
      expect(match.signature, key).toBe(EXTENDED.includes(key) ? "prototype/extended" : "layout/2015");
      const band = BAND[(card(key).color_identity ?? [])[0]!]!;
      // Not yet verified in the band's colour — the extended-art ones too,
      // their missing dress still said (#863 round 3).
      expect(match.unverified, key).toBe(true);
      expect(match.reason, key).toContain(band);
      if (EXTENDED.includes(key)) expect(match.reason, key).toContain("no extended-art dress yet");
      // The record stays (nothing saves it); a second pass leaves the patch as it is.
      expect(finalized.printed_prototype_main, key).toBeDefined();
      expect(finalizeImportMatch(finalized, PROTOTYPE_UNVERIFIED), key).toEqual(finalized);
      // The printings grid says the same, and the request log names the
      // Prototype frame — never main's generic layout gap.
      expect(verifiedFrameMatchFromScryfall(card(key), PROTOTYPE_UNVERIFIED), key).toEqual(match);
      const request = frameRequestFromImport(finalized, { artImported: false, source: "import", landedTemplate: landing, verifiedKeys: PROTOTYPE_UNVERIFIED });
      expect(request && [request.signature, request.status, request.cause, request.template], key).toEqual([match.signature, "nearest", "unverified", landing]);
    }
  });

  it("an extended-art printing on the VERIFIED Prototype frame is filed as missing (its dress), never as unverified (#863 round 3)", () => {
    for (const key of EXTENDED) {
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(card(key)), ALL_VERIFIED);
      const match = finalized.frame_match!;
      expect([finalized.kind, match.template, match.status, match.unverified ?? false], key).toEqual(["prototype", "prototype", "nearest", false]);
      expect(match.reason, key).toContain("no extended-art dress yet");
      const request = frameRequestFromImport(finalized, { artImported: false, source: "import", landedTemplate: "prototype", verifiedKeys: ALL_VERIFIED });
      expect(request && [request.signature, request.cause], key).toEqual(["prototype/extended", "missing"]);
    }
  });

  it("no remix of a printing lands on the frame, verified or not", () => {
    for (const key of KEYS) {
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(card(key)), ALL_VERIFIED);
      const landing = remixFrameFor(finalized, ALL_VERIFIED);
      expect(landing.ok && landing.template, key).toBe(EXTENDED.includes(key) ? "extendedart" : "m15artifact");
      expect(prototypeMainPatch(finalized).color_identity, key).toEqual(["colorless"]);
    }
  });
});
