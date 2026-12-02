import { describe, expect, it } from "vitest";
import fixture from "./fixtures/prepare-printings.json";
import { frameMatchFromScryfall, kindFromScryfall, mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { importFramePlan } from "@/lib/creator/import-frame-choice";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.27 — every Prepare printing on Scryfall (124, captured 2026-10-21:
// tests/unit/scryfall/fixtures/prepare-printings.json) through the import:
//   • the Prepare kind KEEPS the spell — the second face is the card's back
//     face, which the frame draws as its page (main imported the creature
//     alone on M15, the spell a back face no frame drew: the `layout` gap);
//   • the bordered printings land EXACT on `prepare` once it is verified in
//     the card's colour — nearest, and the creature on M15 as on main, while
//     it isn't;
//   • the rest say why: a two-colour card's split frame (4.6f), a spell
//     page of another colour (4.26), extended art (no Prepare dress), and
//     the two TEXTLESS printings keep main's landing (the creature on the
//     textless frames).
// ---------------------------------------------------------------------------

const PRINTINGS = (fixture as { printings: Record<string, ScryfallCard> }).printings;
const card = (key: string) => {
  const found = PRINTINGS[key];
  if (!found) throw new Error(`no captured printing ${key}`);
  return found;
};
const KEYS = Object.keys(PRINTINGS);
const ALL_VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "m", "c"].map((k) => `${t}/${k}`)));
// (…and its extended-art dress, TODO 4.27b.)
const PREPARE_UNVERIFIED = new Set([...ALL_VERIFIED].filter((k) => !k.startsWith("prepare/") && !k.startsWith("extendedartprepare/")));
/** The Prepare frame ticked, its extended-art dress not. */
const DRESS_UNVERIFIED = new Set([...ALL_VERIFIED].filter((k) => !k.startsWith("extendedartprepare/")));

describe("the Prepare printings, imported", () => {
  it("captures all 124", () => {
    expect(KEYS).toHaveLength(124);
    for (const key of KEYS) expect(card(key).layout, key).toBe("prepare");
  });

  it("is the Prepare kind and keeps the spell as the back face — but a textless printing", () => {
    for (const key of KEYS) {
      const printing = card(key);
      const patch = mapScryfallToFormPatch(printing);
      const textless = printing.textless === true;
      expect(kindFromScryfall(printing), key).toBe(textless ? "creature" : "prepare");
      expect(patch.kind, key).toBe(textless ? "creature" : "prepare");
      expect(patch.card_type, key).toBe("creature");
      expect(patch.title, key).toBe(printing.card_faces![0]!.name);
      const spell = printing.card_faces![1]!;
      expect(patch.back_face, key).toMatchObject({ title: spell.name, cost: spell.mana_cost, rules_text: spell.oracle_text });
      expect(["instant", "sorcery"], key).toContain(patch.back_face!.card_type);
    }
    expect(KEYS.filter((k) => card(k).textless === true).sort()).toEqual(["fra-402", "sos-306"]);
  });

  it("names the frame and the reason for every printing", () => {
    const table: Record<string, number> = {};
    for (const key of KEYS) {
      const m = frameMatchFromScryfall(card(key));
      const row = `${m.status} ${m.template}${m.landOn ? `→${m.landOn}` : ""} ${m.signature} ${m.blockedBy ?? "-"}`;
      table[row] = (table[row] ?? 0) + 1;
    }
    // TODO 4.26: the 22 two-colour printings (the pair masters, both
    // dresses) and the 5 whose spell's page is another colour (the page
    // overlay) are EXACT now — they were nearest with the two-colour (4.6f)
    // and part-colour (4.26) gaps: 66 + 12 + 10 + 5 = 93.
    expect(table).toEqual({
      "exact prepare layout/2015 -": 93,
      // TODO 4.27b: the extended-art printings on their own dress (they
      // were nearest on the extended-art frame, landing on `prepare`).
      "exact extendedartprepare extendedart -": 29,
      // FRA #402, a serialized headliner (TODO 4.27c; its own rule since
      // 2026-11-30, the promos' textless design being 4.42a's).
      "nearest m15textless textless/2015/headliner 4.27c": 1,
      "nearest modern textless/old-frame 4.43": 1,
    });
    // SOS #109 Blazing Firesinger // Seething Song: the reference.
    expect(frameMatchFromScryfall(card("sos-109"))).toMatchObject({ status: "exact", template: "prepare" });
    // SOS #170 Abigale: a W/B creature (the gold-split pair master) with
    // its hybrid spell's grey page (TODO 4.26) — exact.
    expect(frameMatchFromScryfall(card("sos-170"))).toMatchObject({ status: "exact", template: "prepare" });
    // FRA #3 Blossom-Blessed Angel: a white creature, a {G/W} spell on a
    // grey page — exact.
    expect(frameMatchFromScryfall(card("fra-3"))).toMatchObject({ status: "exact", template: "prepare" });
    // The textless printings keep main's landing (the creature kind on the
    // textless frame, the spell a legacy back); FRA #402's reason is the
    // serialized headliner's own look (4.27c) since 2026-11-30.
    expect(frameMatchFromScryfall(card("fra-402"))).toMatchObject({ status: "nearest", template: "m15textless", blockedBy: "4.27c" });
  });

  it("keeps the spell's own colour, from its cost (TODO 4.26)", () => {
    const backColour = (key: string) => mapScryfallToFormPatch(card(key)).back_face?.color_identity;
    expect(backColour("sos-109")).toEqual(["red"]);
    // A hybrid spell: the pair (its grey page — the dress is the cost's).
    expect(backColour("sos-170")).toEqual(["white", "black"]);
    expect(backColour("fra-3")).toEqual(["green", "white"]);
    // A gold spell: the pair (the gold page).
    expect(backColour("soc-45")).toEqual(["white", "black"]);
    // A mono spell on a two-colour creature (YFRA #27: a red page).
    expect(backColour("yfra-27")).toEqual(["red"]);
    // The creature's colours stay Scryfall's card colours.
    expect(mapScryfallToFormPatch(card("fra-3")).color_identity).toEqual(["white"]);
  });

  it("a legendary printing wears the crown (SOS #55 Jadzi, exact)", () => {
    const patch = mapScryfallToFormPatch(card("sos-55"));
    expect(patch.printed_crown).toBe(true);
    expect(patch.frame_match).toMatchObject({ status: "exact", template: "prepare" });
  });

  it("lands exact on the frame once it is verified in the colour; nearest, and the creature on M15, while it isn't", () => {
    const patch = mapScryfallToFormPatch(card("sos-109"));
    expect(finalizeImportMatch(patch, ALL_VERIFIED).frame_match).toMatchObject({ status: "exact", template: "prepare" });
    expect(finalizeImportMatch(patch, PREPARE_UNVERIFIED).frame_match?.status).toBe("nearest");
    // The AI deck remix lands where the import does (remixFrameFor).
    expect(remixFrameFor(patch, ALL_VERIFIED)).toEqual({ ok: true, template: "prepare", card_type: "creature" });
    expect(remixFrameFor(patch, PREPARE_UNVERIFIED)).toMatchObject({ ok: true, template: "m15", card_type: "creature" });
  });

  it("short of the frame in the colour, imports as main did: the creature kind on the printing's own landing", () => {
    // (The Prepare kind wears the Prepare frame alone: kept on an
    // unpublished frame, the chooser had nothing to offer — "No frame for
    // this card type is published" — and the creator a kind no published
    // frame dresses. Gold stays unpublished: no plain gold page prints.)
    for (const key of KEYS) {
      const printing = card(key);
      if (printing.textless === true) continue;
      const patch = mapScryfallToFormPatch(printing);
      const finalized = finalizeImportMatch(patch, PREPARE_UNVERIFIED);
      const extended = (printing.frame_effects ?? []).includes("extendedart");
      expect(finalized.kind, key).toBe("creature");
      expect(finalized.frame_template, key).toBe(extended ? "extendedart" : "m15");
      expect(finalized.frame_match, key).toMatchObject({ status: "nearest", template: extended ? "extendedartprepare" : "prepare" });
      expect(finalized.frame_match?.landOn, key).toBe(extended ? "extendedart" : "m15");
      // The spell stays, a legacy back as on main.
      expect(finalized.back_face?.title, key).toBe(printing.card_faces![1]!.name);
      const plan = importFramePlan(finalized, PREPARE_UNVERIFIED, "m15");
      expect(plan.mode, key).toBe("choose");
      if (plan.mode === "choose") expect(plan.preselected, key).toEqual({ template: extended ? "extendedart" : "m15" });
      expect(remixFrameFor(patch, PREPARE_UNVERIFIED), key).toMatchObject({ ok: true, template: extended ? "extendedart" : "m15" });
    }
    // Published in red, not in gold: a red card is the Prepare kind, a gold one the creature.
    const redOnly = new Set([...PREPARE_UNVERIFIED, "prepare/r"]);
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("sos-109")), redOnly).kind).toBe("prepare");
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("sos-198")), redOnly).kind).toBe("creature");
  });

  it("with GOLD ticked, every two-colour printing is the Prepare kind on its pair master — exact since 4.26", () => {
    // Print draws a two-colour Prepare card on the split frame with its page
    // in the SPELL's colour — the pair masters and the page overlays since
    // TODO 4.26 (they were the gold master, nearest with the two-colour gap:
    // owner Round 79's known close stand-in). A pair is verified with its
    // gold key. The 22 bordered ones land EXACT on `prepare`, the 5
    // extended-art ones move onto it from the extended-art frame; every
    // one-colour printing still imports as main did until its own tick.
    const goldOnly = new Set([...PREPARE_UNVERIFIED, "prepare/m"]);
    const rows: Record<string, number> = {};
    for (const key of KEYS) {
      const printing = card(key);
      if (printing.textless === true || (printing.colors ?? []).length < 2) continue;
      const finalized = finalizeImportMatch(mapScryfallToFormPatch(printing), goldOnly);
      expect(finalized.kind, key).toBe("prepare");
      expect(finalized.color_identity, key).toEqual(["multicolor"]);
      const m = finalized.frame_match!;
      const row = `${m.status} ${m.template}${m.landOn ? `→${m.landOn}` : ""} ${m.blockedBy ?? "-"}`;
      rows[row] = (rows[row] ?? 0) + 1;
    }
    expect(rows).toEqual({ "exact prepare -": 22, "nearest extendedartprepare→prepare -": 5 });
    expect(remixFrameFor(mapScryfallToFormPatch(card("sos-170")), goldOnly)).toEqual({ ok: true, template: "prepare", card_type: "creature" });
    expect(finalizeImportMatch(mapScryfallToFormPatch(card("sos-109")), goldOnly).kind).toBe("creature");
  });

  it("lands the extended-art printings on their own dress once it is verified, on `prepare` (nearest) while only that is (TODO 4.27b)", () => {
    const extended = KEYS.filter((k) => (card(k).frame_effects ?? []).includes("extendedart"));
    expect(extended).toHaveLength(29);
    for (const key of extended) {
      const patch = mapScryfallToFormPatch(card(key));
      expect(patch.frame_match, key).toMatchObject({ status: "exact", template: "extendedartprepare" });
      // Verified: the Prepare kind, exact on the dress — the remix there too.
      const onDress = finalizeImportMatch(patch, ALL_VERIFIED);
      expect(onDress.kind, key).toBe("prepare");
      expect(onDress.frame_match, key).toMatchObject({ status: "exact", template: "extendedartprepare" });
      expect(onDress.frame_match?.landOn, key).toBeUndefined();
      expect(remixFrameFor(patch, ALL_VERIFIED), key).toMatchObject({ ok: true, template: "extendedartprepare" });
      // Only the Prepare frame verified: the Prepare kind on it, nearest,
      // "not yet verified" naming the dress (the request log's cause).
      const onPrepare = finalizeImportMatch(patch, DRESS_UNVERIFIED);
      expect(onPrepare.kind, key).toBe("prepare");
      expect(onPrepare.frame_match, key).toMatchObject({ status: "nearest", template: "extendedartprepare", landOn: "prepare", unverified: true });
      expect(remixFrameFor(patch, DRESS_UNVERIFIED), key).toMatchObject({ ok: true, template: "prepare" });
    }
    // SOS #318 Jadzi (legendary): the crown on the dress.
    expect(mapScryfallToFormPatch(card("sos-318")).printed_crown).toBe(true);
  });
});
