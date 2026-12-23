import { describe, expect, it } from "vitest";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { scryfallRemixMechanics } from "@/lib/ai/remix-mechanics";
import {
  NEW_CARD_ANATOMY,
  frameAnatomyOf,
  importedAnatomy,
  importedFormAnatomy,
  newCardFrameStyle,
  qualifiesForCrown,
  resolveTwoColor,
  twoColorFitsTemplate,
} from "@/lib/cards/anatomy";
import { crownKeyFor } from "@/lib/cards/crown";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_COLOR_KEYS } from "@/lib/creator/card-kinds";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity, type FrameStyle } from "@/types/card";
import printings from "../scryfall/fixtures/anatomy-printings.json";
import signaturePrintings from "../scryfall/fixtures/signature-printings.json";
import dfcPrintings from "../scryfall/fixtures/dfc-import-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.6a / 4.6b, owner round 17 (2026-09-30) — IMPORTS = PRINTING-ONLY.
// An import names a switch only where its printing says something about it:
// the crown for a Legendary printing (on with the `legendary` frame effect,
// off without it — the M15–RIX legendaries, kept as built by the owner's
// pick (a), 2026-09-30 — and off on a Legendary showcase), the two-colour
// frame (and its pair) for a two-colour printing. A NONlegendary showcase
// names no crown, like any nonlegendary printing (owner pick (b),
// 2026-09-30). Every other
// switch is left out, so the save stamps the NEW-card default (on) — and a
// card later made Legendary, or given a pair, starts with the piece on like
// any new card, where an explicit `false` from the import used to keep it
// off. The creator (its form holds NEW_CARD_ANATOMY under the printing's
// switches, importedFormAnatomy) and the AI deck remix (the printing's
// switches alone, stamped by createCardAction's newCardFrameStyle) store the
// same frame style for every printing.
// Fixtures: the real Scryfall printings of import-anatomy.test.ts.
// ---------------------------------------------------------------------------

const P = printings as unknown as Record<string, ScryfallCard>;
const S = signaturePrintings as unknown as Record<string, ScryfallCard>;
const EVERY_COMBO: ReadonlySet<string> = new Set(
  FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))),
);

/** What each path stores for a printing, on the frame the remix lands on. */
function stored(key: string, card: ScryfallCard = P[key]) {
  const patch = mapScryfallToFormPatch(card);
  const remix = scryfallRemixMechanics(patch, key, EVERY_COMBO);
  if (!remix.ok) throw new Error(`${key}: ${remix.error}`);
  const { frame_template: template, card_type: cardType, color_identity: colors } = remix.mechanics;
  // The AI deck remix (executeDeckRemixStep → createCardAction).
  const ai = newCardFrameStyle({ template, ...remix.mechanics.anatomy }, cardType);
  // The creator: the form's switches after the import, saved the same way.
  const imported = importedAnatomy(patch, template);
  const creator = newCardFrameStyle({ template, ...importedFormAnatomy(imported.style) }, cardType);
  return { patch, template, cardType, colors, ai, creator, style: remix.mechanics.anatomy };
}

describe("imports = printing-only (owner round 17, 2026-09-30)", () => {
  it("the creator and the AI deck remix store the same switches for every printing", () => {
    for (const key of Object.keys(P)) {
      const got = stored(key);
      expect(got.creator, key).toEqual(got.ai);
    }
  });

  it("a switch the printing names none for gets the new-card default wherever the frame can draw it", () => {
    let unnamedCrowns = 0;
    let unnamedPairs = 0;
    for (const key of Object.keys(P)) {
      const { patch, template, cardType, ai, style } = stored(key);
      if (patch.printed_crown === undefined) {
        expect("crown" in style, key).toBe(false);
        if (frameAnatomyOf(template).crown) {
          expect(ai.crown, key).toBe(true);
          unnamedCrowns += 1;
        }
      }
      if (patch.printed_two_color === undefined) {
        expect("twoColor" in style, key).toBe(false);
        if (twoColorFitsTemplate(template, cardType)) {
          expect(ai.twoColor, key).toBe(true);
          unnamedPairs += 1;
        }
      }
    }
    // The fixtures hold both kinds on m15-family frames (not a vacuous pass).
    expect(unnamedCrowns).toBeGreaterThan(0);
    expect(unnamedPairs).toBeGreaterThan(0);
  });

  it("an import never stores false for a nonlegendary or one-colour printing", () => {
    // Daemogoth Woe-Eater STX #175 (not Legendary), Arahbo FDN #2 (mono
    // white), Muldrotha FDN #243 (three colours), Fabled Passage ELD #244.
    expect(stored("stx-175").ai).toMatchObject({ crown: true, twoColor: true });
    expect(stored("fdn-2").ai).toMatchObject({ crown: true, twoColor: true });
    expect(stored("fdn-243").ai).toMatchObject({ crown: true, twoColor: true });
    expect(stored("eld-244").ai).toMatchObject({ crown: true, twoColor: true });
    // …and so none of them draws anything its printing doesn't: the crown
    // needs Legendary, the two-colour frame a stored pair.
    expect(crownKeyFor({ colorIdentity: ["black", "green"], cardType: "creature", supertype: "", frameStyle: stored("stx-175").ai }, getFrameProfile("m15"))).toBeNull();
    expect(resolveTwoColor(getFrameProfile("m15"), stored("fdn-2").ai, { colors: ["white"], cost: "{3}{W}{W}", cardType: "creature" })).toBeNull();
  });

  it("made Legendary later, a nonlegendary import wears the crown like any new card", () => {
    const { ai, colors } = stored("stx-175");
    expect(qualifiesForCrown({ cardType: "creature", supertype: "Legendary" })).toBe(true);
    expect(
      crownKeyFor(
        { colorIdentity: colors as ColorIdentity[], cost: "{1}{B}{B/G}{G}", cardType: "creature", supertype: "Legendary", frameStyle: ai },
        getFrameProfile("m15"),
      ),
    ).toBe("bg");
  });

  it("given a pair later, a one-colour import wears the two-colour frame like any new card", () => {
    const { ai } = stored("fdn-2");
    expect(resolveTwoColor(getFrameProfile("m15"), ai, { colors: ["white", "blue"], cost: "{1}{W}{U}", cardType: "creature" })?.masterKey).toBe("wu");
  });

  it("a crownless Legendary printing and a Legendary showcase stay OFF — explicit false", () => {
    // M15 #3 Avacyn (M15–RIX: no `legendary` effect — owner 2026-09-29).
    expect(stored("m15-3").ai).toMatchObject({ template: "m15", crown: false });
    // MUL #66 Anafenza (a showcase signature, landing on m15) — Q6 → b.
    expect(stored("mul-66").ai).toMatchObject({ template: "m15", crown: false });
    // TLA #338 Yue (Scryfall's `showcase` effect) where it lands on m15.
    // (The LTR ring prints its own crown since TODO 4.11: ON, below.)
    const tla = mapScryfallToFormPatch(S["tla-338"]);
    expect(tla.printed_crown).toBe(false);
    const onM15: FrameStyle = { template: "m15", ...importedFormAnatomy(importedAnatomy(tla, "m15").style) };
    expect(newCardFrameStyle(onM15, tla.card_type)).toMatchObject({ crown: false });
  });

  it("a NONlegendary showcase names no crown: the new-card default, the same through the creator and the AI deck remix (owner pick (b), 2026-09-30)", () => {
    // Every showcase printing among the fixtures (Scryfall's `showcase`
    // effect), plus MUL's etched run (a registry showcase signature).
    const all = { ...S, ...P };
    const showcases = Object.keys(all).filter(
      (key) => (all[key].frame_effects ?? []).includes("showcase") || key.startsWith("mul-"),
    );
    let defaultedOnCrownFrames = 0;
    let offOnCrownFrames = 0;
    let crownedShowcases = 0;
    for (const key of showcases) {
      const { patch, template, ai, creator, style } = stored(key, all[key]);
      expect(creator, key).toEqual(ai);
      const legendary = /\bLegendary\b/.test(all[key].type_line ?? "");
      // The one showcase that PRINTS the standard crown (owner 2026-10-13):
      // the THB constellation frame, #258–268 — its import follows the
      // printing onto `nyx`, crown on.
      // …and the LTR ring (#302–331, TODO 4.11): its own scalloped crown,
      // which its frame draws — on wherever it lands with one.
      if (/^ltr-3(0[2-9]|[12][0-9]|3[01])$/.test(key)) {
        expect(legendary, key).toBe(true);
        expect(patch.printed_crown, key).toBe(true);
        if (frameAnatomyOf(template).crown) expect(ai.crown, key).toBe(true);
        crownedShowcases += 1;
        continue;
      }
      // …and the MUL Tarkir dragon wings (MUL #1 / #60 and their twins, TODO
      // 4.11): the pack's spikes, which its frame draws.
      if (/^mul-(1|60|131|190)z?$/.test(key)) {
        expect(legendary, key).toBe(true);
        expect(patch.printed_crown, key).toBe(true);
        if (frameAnatomyOf(template).crown) expect(ai.crown, key).toBe(true);
        crownedShowcases += 1;
        continue;
      }
      // …and the Bloomburrow anime (BLB #343–355, TODO 4.11 layout v70): its
      // 12 creatures are legendary under the flourish above the name box —
      // the anime frame's OWN crown: the import lands on the standard frame
      // (1.18), where it stays OFF (a Legendary showcase's, Q6 → b), and it
      // is ON when the card is put on the anime frame. #353 Ral, a walker,
      // names none: the crown doesn't print on a planeswalker.
      if (key === "blb-353") {
        expect(patch.printed_crown, key).toBeUndefined();
        continue;
      }
      if (/^blb-3(4[3-9]|5[0-2]|5[45])$/.test(key)) {
        expect(legendary, key).toBe(true);
        expect(patch.printed_crown, key).toBe(true);
        expect(template, key).toBe("m15");
        expect(ai.crown, key).toBe(false);
        expect(creator.crown, key).toBe(false);
        expect(importedAnatomy(patch, "bloomanime").style.crown, key).toBe(true);
        expect(importedAnatomy(patch, "m15").style.crown, key).toBe(false);
        crownedShowcases += 1;
        continue;
      }
      // …and MUL's Dominaria legends (TODO 4.11 wave 2): the Stained Glass
      // dome, which its frame draws — on wherever it lands with one.
      if (/^mul-(5|12|19|22|24|55|56|58|59|135|142|149|152|154|185|186|188|189)z?$/.test(key)) {
        expect(legendary, key).toBe(true);
        expect(patch.printed_crown, key).toBe(true);
        if (frameAnatomyOf(template).crown) expect(ai.crown, key).toBe(true);
        crownedShowcases += 1;
        continue;
      }
      if (/^thb-2(5[89]|6[0-8])$/.test(key)) {
        expect(legendary, key).toBe(true);
        expect(template, key).toBe("nyx");
        expect(patch.printed_crown, key).toBe(true);
        expect(ai.crown, key).toBe(true);
        crownedShowcases += 1;
        continue;
      }
      if (legendary) {
        expect(patch.printed_crown, key).toBe(false);
      } else {
        expect(patch.printed_crown, key).toBeUndefined();
        expect("crown" in style, key).toBe(false);
      }
      // TDM #327 lands on its own clan showcase once that is verified (TODO
      // 4.36 part B): print draws no crown there, and the frame none.
      if (key === "tdm-327") {
        expect([template, "crown" in ai], key).toEqual(["tdmclan", false]);
        continue;
      }
      if (!frameAnatomyOf(template).crown) continue;
      if (legendary) {
        // MUL #66 lands on m15: the crown stays OFF (Q6 → b).
        expect(ai.crown, key).toBe(false);
        offOnCrownFrames += 1;
      } else {
        // DSK #389 / #398, STA #1, FDN #428 on m15, TRK #392 on m15land:
        // the new-card default, drawn only once the card is Legendary.
        expect(ai.crown, key).toBe(true);
        defaultedOnCrownFrames += 1;
      }
    }
    expect(defaultedOnCrownFrames).toBeGreaterThanOrEqual(4);
    // (2 since TODO 4.11 wave 2: MUL #5 is a Stained Glass legend, crowned;
    // 1 since TODO 4.36 part B: TDM #327 is on its clan showcase.)
    expect(offOnCrownFrames).toBeGreaterThanOrEqual(1);
    expect(crownedShowcases).toBeGreaterThanOrEqual(1);
  });

  it("made Legendary later, a nonlegendary showcase import wears the crown like any new card (DSK #389 on m15)", () => {
    const { template, cardType, colors, ai } = stored("dsk-389", S["dsk-389"]);
    expect(template).toBe("m15");
    // Stored as imported, it draws nothing: not Legendary.
    expect(
      crownKeyFor({ colorIdentity: colors as ColorIdentity[], cost: "{3}{U}{U}", cardType, supertype: "Enchantment", frameStyle: ai }, getFrameProfile("m15")),
    ).toBeNull();
    // Made Legendary: the crown draws in its colour.
    expect(
      crownKeyFor({ colorIdentity: colors as ColorIdentity[], cost: "{3}{U}{U}", cardType, supertype: "Legendary Enchantment", frameStyle: ai }, getFrameProfile("m15")),
    ).toBe("u");
  });

  it("a two-colour printing and a crowned one name their switches ON", () => {
    // (…and the stamp the printing carries, 4.9c: Scryfall's security_stamp
    // — these fixtures are unstamped printings, so "none".)
    expect(stored("fdn-122").style).toEqual({ crown: true, twoColor: true, collector: "2023", stamp: "none" }); // Kykar (FDN, 2024: the 2023 line)
    expect(stored("fdn-122").colors).toEqual(["white", "blue"]);
    expect(stored("mkm-264").style).toEqual({ twoColor: true, collector: "2023", stamp: "none" }); // Meticulous Archive (a land)
    expect(stored("fdn-2").style).toEqual({ crown: true, collector: "2023", stamp: "none" });
    expect(NEW_CARD_ANATOMY).toEqual({ crown: true, twoColor: true, collector: "off", stamp: "auto" });
  });
});

// ---------------------------------------------------------------------------
// TODO 5.4 — the double-faced printings: the creator and the AI deck remix
// store the same frame style for every transform printing that lands on
// its bodies, the icon FAMILY included (the printing's, Q5), and the family
// is dropped where the landing isn't a transform front body.
// ---------------------------------------------------------------------------

const D = dfcPrintings as unknown as Record<string, ScryfallCard>;

describe("the double-faced printings (TODO 5.4)", () => {
  it("the creator and the AI deck remix store the same frame style, family included", () => {
    for (const key of ["mid-169", "inr-60", "vow-157", "mom-36", "bot-1", "xln-22", "lci-26"]) {
      const got = stored(key, D[key]!);
      expect(got.template, key).toBe("m15dfcfront");
      expect(got.creator, key).toEqual(got.ai);
      expect(got.ai.dfcIcon, key).toBe(got.patch.printed_dfc_icon);
      expect(got.style.dfcIcon, key).toBe(got.patch.printed_dfc_icon);
    }
    // The families, per printing: no effect → arrows, sunmoondfc → sunmoon,
    // compasslanddfc → compass, convertdfc → arrows.
    expect(stored("inr-60", D["inr-60"]!).ai.dfcIcon).toBe("arrows");
    expect(stored("mid-169", D["mid-169"]!).ai.dfcIcon).toBe("sunmoon");
    expect(stored("xln-22", D["xln-22"]!).ai.dfcIcon).toBe("compass");
    expect(stored("bot-1", D["bot-1"]!).ai.dfcIcon).toBe("arrows");
  });

  it("a printing that keeps today's landing names no family, and the standard frame stores none", () => {
    for (const key of ["ori-60", "emn-63", "znr-12", "mom-20"]) {
      const got = stored(key, D[key]!);
      expect(got.patch.printed_dfc_icon, key).toBeUndefined();
      expect(got.ai.dfcIcon, key).toBeUndefined();
      expect(got.creator, key).toEqual(got.ai);
    }
  });
});
