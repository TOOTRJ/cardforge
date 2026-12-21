import { describe, expect, it } from "vitest";

// The gates with walker faces SAVABLE (TODO 5.13d turned lib/cards/
// walker-faces.ts on with the editor). The crafted saves through the real
// actions are tests/unit/cards/dfc-walker-open.test.ts.

import {
  DEFAULT_DFC_ICON,
  DFC_FACE_TYPES,
  DFC_ICON_FAMILY_VALUES,
  DFC_NON_WALKER_FACE_TYPES,
  DFC_NON_WALKER_ICON_FAMILIES,
  WALKER_BACK_DFC_ICON,
  backBodyFor,
  bodyFor,
  dfcBodyFaceKind,
  dfcBodyOf,
  dfcFaceKindOf,
  dfcFaceTypeHasBody,
  dfcFaceTypeOffered,
  dfcFamilyFitsBack,
  dfcFamilyFitsFront,
  dfcIconFamilyForBackBody,
  dfcIconFamilyFromEffects,
  frontBodyFor,
  isDeclaredDfcBody,
  isDfcIconFamily,
  transformBackBodyFor,
  wornDfcFamily,
  WALKER_FACES_IN_CREATOR,
} from "@/lib/cards/dfc";
import { DFC_ICON_GLYPHS, dfcIconGlyph } from "@/lib/cards/dfc-icons";
import {
  DFC_BACK_TYPE_REFUSED,
  DFC_COLORLESS_WALKER,
  DFC_FRONT_TYPE_REFUSED,
  DFC_FRONT_WALKER_MISMATCH,
  DFC_SAGA_FRONT_NO_WALKER_BACK,
  DFC_SPARK_NEEDS_WALKER_BACK,
  DFC_SPARK_NOT_ON_LAND_FRONT,
  DFC_SPARK_NOT_ON_WALKER_FRONT,
  dfcFamilyOf,
  dfcFrontColorError,
  dfcFrontTypeError,
  resolveDfcBackFace,
} from "@/lib/cards/dfc-gate";
import { anatomyOn } from "@/lib/cards/anatomy";
import { dfcIconOf } from "@/lib/cards/faces";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { layoutLoyaltyRows, layoutProfileLoyaltyRows, loyaltyRowsRect, rowsRectAbove } from "@/lib/cards/loyalty-rows";
import { DFC_ICON_RIDER, MDFC_FLIPSIDE_FRONT, getFrameProfile } from "@/lib/cards/template-layout";
import {
  TALL_WALKER_MIN_ROWS,
  WALKER_ROW_TWINS,
  walkerRowCount,
  walkerRowTwinBase,
  walkerRowTwinsOf,
  walkerRowsTwinFor,
} from "@/lib/cards/walker-row-twins";
import { DFC_BACK_TYPES, DFC_FRONT_TYPES } from "@/lib/ai/dfc-design";
import {
  LAYOUT_KIND_CARD_TYPES,
  dfcFrontBodyFor,
  dfcFrontDressesKind,
  hasRowDress,
  isRowDress,
  rowDressBaseFor,
  walkerRowsFrameFor,
} from "@/lib/creator/card-kinds";
import { FRAME_TEMPLATE_VALUES, SAVABLE_DFC_ICON_FAMILY_VALUES, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 5.13a — the PLUMBING for double-faced planeswalker faces (research
// 2026-12-05, design-backup/dfc-walkers; the owner took every recommendation):
// the walker face kind, the spark family, the row twins keyed by template
// and the rows' bottom. 5.13a declared no walker body; since TODO 5.13b the
// TRANSFORM walker bodies exist (m15pwdfcfront and the three backs), since
// 5.13c the modal ones (named by the body tables since 5.13d), so a
// planeswalker face has a body on a bordered transform or modal card and the
// spark family a back. Walker faces are SAVABLE with their editor (5.13d:
// WALKER_FACES_SAVABLE and WALKER_FACES_IN_CREATOR together) — the gates
// admit a walker face where its body is verified, the creator offers it.
// ---------------------------------------------------------------------------

const WALKER_BACKS = { arrows: "m15pwdfcback", sunmoon: "m15pwdfcbackleft", moon: "m15pwdfcbackleft", compass: "m15pwdfcbackleft", fan: "m15pwdfcbackleft", spark: "m15pwdfcbackspark" } as const;

const LAYOUTS = ["transform", "modal"] as const;
const ROLES = ["front", "back"] as const;
const LOOKS = ["bordered", "borderless"] as const;

describe("the walker face kind", () => {
  it("a planeswalker face is a face of its own kind — never the spell body's, as it was by accident before", () => {
    expect(dfcFaceKindOf("planeswalker")).toBe("walker");
    expect(dfcFaceKindOf("land")).toBe("land");
    for (const type of ["creature", "artifact", "enchantment", "instant", "sorcery", null, undefined, ""]) {
      expect(dfcFaceKindOf(type), String(type)).toBe("spell");
    }
    // The walker bodies: a planeswalker face draws on them on a bordered
    // transform card — the front one body, the back by family (owner Q2,
    // 5.13b) — and on a modal one, one per role (5.13c's masters, 5.13d's
    // rows); no body on the borderless look (Q9: later); never the spell body.
    for (const family of DFC_ICON_FAMILY_VALUES) {
      expect(bodyFor("transform", "front", "planeswalker", family, "bordered"), family).toBe("m15pwdfcfront");
      expect(bodyFor("transform", "back", "planeswalker", family, "bordered"), family).toBe(WALKER_BACKS[family]);
      expect(bodyFor("modal", "front", "planeswalker", family, "bordered"), family).toBe("m15pwmdfcfront");
      expect(bodyFor("modal", "back", "planeswalker", family, "bordered"), family).toBe("m15pwmdfcback");
      for (const role of ROLES) {
        for (const layout of LAYOUTS) expect(bodyFor(layout, role, "planeswalker", family, "borderless"), `${layout}/${role}/${family}/borderless`).toBeNull();
      }
    }
    expect(backBodyFor("transform", { cardType: "planeswalker", supertype: "Legendary" })).toBe("m15pwdfcback");
    expect(transformBackBodyFor("arrows", "planeswalker")).toBe("m15pwdfcback");
    expect(transformBackBodyFor("spark", "planeswalker")).toBe("m15pwdfcbackspark");
  });

  it("the walker bodies declare `walker` — 5.13b's transform bodies and 5.13c's modal ones, all in the body tables (5.13d) — and the face kind of every body is its land / walker / spell flag", () => {
    const walkers = FRAME_TEMPLATE_VALUES.filter((t) => dfcBodyOf(t)?.walker);
    expect(walkers).toEqual(["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback", "m15pwmdfcfront", "m15pwmdfcback"]);
    for (const template of FRAME_TEMPLATE_VALUES) {
      const body = dfcBodyOf(template);
      expect(dfcBodyFaceKind(template), template).toBe(body ? (body.land ? "land" : body.walker ? "walker" : "spell") : null);
    }
    // Every one is in the body tables (the modal rows since 5.13d).
    for (const template of walkers) expect(isDeclaredDfcBody(template), template).toBe(true);
  });

  it("a face type HAS a body when any look and family has one for the layout and role — the six do, the planeswalker on either layout (5.13b / 5.13d)", () => {
    for (const layout of LAYOUTS)
      for (const role of ROLES) {
        for (const type of DFC_NON_WALKER_FACE_TYPES) expect(dfcFaceTypeHasBody(layout, role, type), `${layout}/${role}/${type}`).toBe(true);
        expect(dfcFaceTypeHasBody(layout, role, "planeswalker"), `${layout}/${role}`).toBe(true);
        for (const type of ["battle", "token", "emblem", "spell", null, undefined, ""]) expect(dfcFaceTypeHasBody(layout, role, type)).toBe(false);
      }
  });

  it("the creator offers a walker face since its editor (TODO 5.13d)", () => {
    expect(WALKER_FACES_IN_CREATOR).toBe(true);
    for (const layout of LAYOUTS)
      for (const role of ROLES) {
        expect(dfcFaceTypeOffered(layout, role, "planeswalker"), `${layout}/${role}`).toBe(true);
        for (const type of DFC_NON_WALKER_FACE_TYPES) expect(dfcFaceTypeOffered(layout, role, type), `${layout}/${role}/${type}`).toBe(true);
      }
  });

  it("the face types: the planeswalker joins the vocabulary; the AI keeps wave 1's six (owner Q10)", () => {
    expect([...DFC_FACE_TYPES]).toEqual([...DFC_NON_WALKER_FACE_TYPES, "planeswalker"]);
    for (const kind of ["transform", "mdfc", "dfc_saga"] as const) {
      expect(DFC_BACK_TYPES[kind], kind).toEqual(DFC_NON_WALKER_FACE_TYPES);
    }
    expect(DFC_FRONT_TYPES.transform).toEqual(DFC_NON_WALKER_FACE_TYPES);
    expect(DFC_FRONT_TYPES.mdfc).toEqual(DFC_NON_WALKER_FACE_TYPES);
    // The walker FRONT bodies are no layout templates of the kinds (TODO
    // 5.13d: no gallery tile, no default, no AI frame, no import landing
    // until 5.13e — the Front face row reaches them by the face type): the
    // kinds' card types stay the six (layout-kind-card-types.test.ts holds
    // the slot rule) …
    expect(LAYOUT_KIND_CARD_TYPES.transform).toEqual(DFC_NON_WALKER_FACE_TYPES);
    expect(LAYOUT_KIND_CARD_TYPES.mdfc).toEqual(DFC_NON_WALKER_FACE_TYPES);
    // … the front body a planeswalker face derives is the walker front on a
    // bordered transform or modal card, none on the borderless look, and no
    // front body dresses the planeswalker kind.
    expect(dfcFrontBodyFor("transform", "planeswalker", "bordered")).toBe("m15pwdfcfront");
    expect(dfcFrontBodyFor("mdfc", "planeswalker", "bordered")).toBe("m15pwmdfcfront");
    for (const kind of ["transform", "mdfc"] as const) expect(dfcFrontBodyFor(kind, "planeswalker", "borderless"), kind).toBeNull();
    for (const template of FRAME_TEMPLATE_VALUES) expect(dfcFrontDressesKind(template, "planeswalker"), template).toBe(false);
  });

  it("a back body's paired front: the walker front for a walker front face on a transform card (5.13b) and on a modal one (5.13c); a walker back's for a creature front, the spell front (ORI)", () => {
    expect(frontBodyFor("m15dfcback", "planeswalker")).toBe("m15pwdfcfront");
    expect(frontBodyFor("m15dfcbackleft", "planeswalker", "sunmoon")).toBe("m15pwdfcfront");
    expect(frontBodyFor("m15pwdfcback", "planeswalker")).toBe("m15pwdfcfront");
    expect(frontBodyFor("m15pwdfcbackspark", "creature", "spark")).toBe("m15dfcfront");
    expect(frontBodyFor("m15pwdfcbackleft", "planeswalker", "sunmoon")).toBe("m15pwdfcfront");
    // (The compare page and the walk-through pair a modal back with the
    // front its printing's front face wears: a walker front the modal walker
    // body, 5.13c.)
    expect(frontBodyFor("m15mdfcback", "planeswalker")).toBe("m15pwmdfcfront");
    expect(frontBodyFor("m15mdfcback", "creature")).toBe("m15mdfcfront");
    expect(frontBodyFor("m15pwmdfcback", "creature")).toBe("m15mdfcfront");
    expect(frontBodyFor("m15pwmdfcback", "planeswalker")).toBe("m15pwmdfcfront");
    expect(frontBodyFor("m15dfclandback", "land")).toBe("m15dfclandfront");
  });
});

describe("the spark family (owner Q3: a walker back's alone)", () => {
  it("is a family with its glyph pair — the spark on the front, the planeswalker in the back's well — both keys the rider publishes", () => {
    expect(WALKER_BACK_DFC_ICON).toBe("spark");
    expect(DFC_ICON_FAMILY_VALUES).toContain("spark");
    expect(DFC_ICON_GLYPHS.spark).toEqual({ front: "spark", back: "planeswalker" });
    for (const role of ["front", "back"] as const) expect(DFC_ICON_RIDER.keys).toContain(dfcIconGlyph("spark", role));
    expect([...DFC_NON_WALKER_ICON_FAMILIES]).toEqual(DFC_ICON_FAMILY_VALUES.filter((family) => family !== "spark"));
    // Since the spark back body (5.13b) a stored or sent "spark" reads as the
    // spark family (before, as arrows).
    expect(isDfcIconFamily("spark")).toBe(true);
    expect(dfcFamilyOf("spark")).toBe("spark");
    expect(dfcIconOf({ frameStyle: { template: "m15dfcfront", dfcIcon: "spark" } })).toBe("spark");
    expect(anatomyOn({ dfcIcon: "spark" }, "dfcIcon")).toBe(true);
  });

  it("is read from ORI's `originpwdfc` (the import's walker-face drop still keeps it off every card until 5.13e)", () => {
    expect(dfcIconFamilyFromEffects(["originpwdfc"])).toBe("spark");
    expect(dfcIconFamilyFromEffects(["legendary", "originpwdfc"])).toBe("spark");
    // The other effects as before.
    expect(dfcIconFamilyFromEffects(["sunmoondfc"])).toBe("sunmoon");
    expect(dfcIconFamilyFromEffects(["convertdfc"])).toBe(DEFAULT_DFC_ICON);
    expect(dfcIconFamilyFromEffects([])).toBe(DEFAULT_DFC_ICON);
  });

  it("fits only a planeswalker back; every other family any back", () => {
    for (const type of ["creature", "land", "artifact", "enchantment", "instant", "sorcery", null]) {
      expect(dfcFamilyFitsBack("spark", type), String(type)).toBe(false);
      for (const family of DFC_NON_WALKER_ICON_FAMILIES) expect(dfcFamilyFitsBack(family, type)).toBe(true);
    }
    expect(dfcFamilyFitsBack("spark", "planeswalker")).toBe(true);
    // The front is the spell front (ORI's creature fronts); no spell or land
    // back wears the spark; the walker back does — the spark back (5.13b).
    expect(bodyFor("transform", "front", "creature", "spark")).toBe("m15dfcfront");
    expect(bodyFor("transform", "back", "creature", "spark")).toBeNull();
    expect(bodyFor("transform", "back", "land", "spark")).toBeNull();
    expect(bodyFor("transform", "back", "planeswalker", "spark")).toBe("m15pwdfcbackspark");
    for (const template of FRAME_TEMPLATE_VALUES) if (template !== "m15pwdfcbackspark") expect(dfcIconFamilyForBackBody(template), template).not.toBe("spark");
    expect(dfcIconFamilyForBackBody("m15pwdfcbackspark")).toBe("spark");
    expect(dfcIconFamilyForBackBody("m15pwdfcback")).toBe("arrows");
    expect(dfcIconFamilyForBackBody("m15pwdfcbackleft")).toBe("sunmoon");
  });

  it("the save takes the families a transform back body exists for — the spark joins once a walker back does", () => {
    const withABack = DFC_ICON_FAMILY_VALUES.filter((family) =>
      LOOKS.some((look) => DFC_FACE_TYPES.some((type) => bodyFor("transform", "back", type, family, look) !== null)),
    );
    expect([...SAVABLE_DFC_ICON_FAMILY_VALUES]).toEqual(withABack);
    expect(SAVABLE_DFC_ICON_FAMILY_VALUES).toContain("spark");
  });
});

describe("the gates (5.13b: a walker face on its bodies, where verified)", () => {
  const VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k))));
  const FRONTS = FRAME_TEMPLATE_VALUES.filter((t) => dfcBodyOf(t)?.role === "front");
  const BACK = { title: "Gideon, Battle-Forged", card_type: "planeswalker", supertype: "Legendary", subtypes: ["Gideon"], loyalty: "3", rules_text: "+2: Up.\n+1: Hit.\n0: Become." };

  it("a planeswalker front: on a walker front body (transform or modal); any other front's body is the wrong one", () => {
    for (const front of FRONTS) {
      const body = dfcBodyOf(front)!;
      if (body.battle || body.saga) continue;
      expect(dfcFrontTypeError(front, "planeswalker"), front).toBe(body.walker ? null : DFC_FRONT_WALKER_MISMATCH);
    }
    // …and no other face type on a walker front.
    for (const type of DFC_NON_WALKER_FACE_TYPES) {
      expect(dfcFrontTypeError("m15pwdfcfront", type), type).toBe(DFC_FRONT_WALKER_MISMATCH);
      expect(dfcFrontTypeError("m15pwmdfcfront", type), type).toBe(DFC_FRONT_WALKER_MISMATCH);
    }
    // (A face type with no body at all is refused as a type.)
    expect(dfcFrontTypeError("m15dfcfront", "battle")).toBe(DFC_FRONT_TYPE_REFUSED);
  });

  it("a planeswalker back: on a bordered transform card the walker back its family derives (owner Q2), on a modal card the modal walker back, never a spell body named for it; under the saga front refused (never printed); a battle's body-less one refused (a legacy back is never a new one)", () => {
    for (const front of FRONTS)
      for (const family of DFC_NON_WALKER_ICON_FAMILIES)
        for (const skipVerification of [false, true]) {
          const body = dfcBodyOf(front)!;
          const none = resolveDfcBackFace({ frontTemplate: front, back: BACK, family, frontColorIdentity: ["white"], verifiedKeys: VERIFIED, skipVerification });
          const spell = resolveDfcBackFace({ frontTemplate: front, back: { ...BACK, frame_style: { template: "m15dfcback" } }, family, frontColorIdentity: ["white"], verifiedKeys: VERIFIED, skipVerification });
          const at = `${front}/${family}/${skipVerification}`;
          expect(spell.ok, at).toBe(false);
          if (body.saga) {
            expect(none, at).toEqual({ ok: false, field: "back_face.card_type", message: DFC_SAGA_FRONT_NO_WALKER_BACK });
            continue;
          }
          if (body.layout === "modal") {
            if (body.look === "borderless") {
              expect(none.ok, at).toBe(false);
              continue;
            }
            expect(none.ok && none.back?.frame_style, at).toEqual({ template: "m15pwmdfcback" });
            continue;
          }
          if (body.battle) {
            expect(none, at).toEqual({ ok: false, field: "back_face.card_type", message: DFC_BACK_TYPE_REFUSED });
            continue;
          }
          if (body.look === "borderless") {
            expect(none.ok, at).toBe(false);
            continue;
          }
          const derived = bodyFor("transform", "back", "planeswalker", family);
          expect(none.ok && none.back?.frame_style, at).toEqual({ template: derived });
        }
    // The battle's walker back NAMING its body takes the path every back
    // does: the ▼ walker back (a battle wears no family; MOM #239 prints it).
    expect(resolveDfcBackFace({ frontTemplate: "battle", back: { ...BACK, frame_style: { template: "m15pwdfcback" } }, family: null, frontColorIdentity: ["white"], verifiedKeys: VERIFIED }).ok).toBe(true);
  });

  it("a walker back is never colourless — the bodies have no colourless master (no colourless walker double-faced card was printed)", () => {
    const result = resolveDfcBackFace({ frontTemplate: "m15pwdfcfront", back: { ...BACK, color_identity: ["colorless"], supertype: "Legendary Artifact" }, family: "arrows", frontColorIdentity: ["white"], verifiedKeys: VERIFIED, skipVerification: true });
    expect(result).toEqual({ ok: false, field: "back_face.color_identity", message: DFC_COLORLESS_WALKER });
    expect(dfcFrontColorError("m15pwdfcfront", { cardType: "planeswalker", supertype: "Legendary Artifact" }, ["colorless"], null)).toBe(DFC_COLORLESS_WALKER);
  });

  it("a battle that already HOLDS a legacy planeswalker back keeps it — on an edit (its stored back) and in a remix (its parent's) — as before 5.13a", () => {
    const legacy = { ...BACK };
    const kept = resolveDfcBackFace({
      frontTemplate: "battle",
      back: legacy,
      family: null,
      frontColorIdentity: ["white"],
      verifiedKeys: VERIFIED,
      stored: { back: legacy, familyChanged: false },
    });
    expect(kept).toEqual({ ok: true, back: legacy, layout: null });
    // A remix keeps it only when its parent IS a battle holding that very
    // back — its card type and words (folded: the save's typography may
    // have curled a quote or a dash, and white space doesn't count).
    const remixOf = (template: string, back: Record<string, unknown> | null) => ({ parent: { template, back } });
    const spaced = { ...legacy, title: " Gideon,  Battle-Forged " };
    for (const input of [remixOf("battle", legacy), remixOf("battle", spaced)]) {
      expect(resolveDfcBackFace({ frontTemplate: "battle", back: legacy, family: null, frontColorIdentity: ["white"], verifiedKeys: VERIFIED, ...input })).toEqual({
        ok: true,
        back: legacy,
        layout: null,
      });
    }
    expect(
      resolveDfcBackFace({ frontTemplate: "battle", back: { ...legacy, rules_text: "+1: It’s up." }, family: null, frontColorIdentity: ["white"], verifiedKeys: VERIFIED, ...remixOf("battle", { ...legacy, rules_text: "+1: It's up." }) }).ok,
    ).toBe(true);
    // Not when the stored / parent back is another type or has a body, the
    // parent is no battle (a walker back on m15 — Chrollo's Tibalt), the sent
    // back isn't the parent's, or there is no parent.
    const creatureBack = { title: "Some Phyrexian", card_type: "creature" };
    for (const input of [
      { stored: { back: creatureBack, familyChanged: false } },
      remixOf("battle", creatureBack),
      remixOf("battle", { ...legacy, frame_style: { template: "m15dfcback" } }),
      remixOf("battle", null),
      remixOf("m15", legacy),
      remixOf("m15dfcfront", legacy),
      remixOf("battle", { ...legacy, title: "Another Walker" }),
      remixOf("battle", { ...legacy, rules_text: "+1: Something else." }),
      remixOf("battle", { ...legacy, loyalty: "5" }),
      remixOf("battle", { ...legacy, subtypes: ["Teferi"] }),
      remixOf("battle", { ...legacy, supertype: null }),
      { parent: null },
      {},
    ]) {
      expect(resolveDfcBackFace({ frontTemplate: "battle", back: legacy, family: null, frontColorIdentity: ["white"], verifiedKeys: VERIFIED, ...input }), JSON.stringify(input)).toEqual({
        ok: false,
        field: "back_face.card_type",
        message: DFC_BACK_TYPE_REFUSED,
      });
    }
    // A battle's legacy back of any other type is kept as it always was.
    expect(resolveDfcBackFace({ frontTemplate: "battle", back: creatureBack, family: null, frontColorIdentity: ["white"], verifiedKeys: VERIFIED }).ok).toBe(true);
  });

  it("the spark family (owner Q3) since its back exists: refused over a creature or land back, the spark back over a walker back — never on the land front (5.13d)", () => {
    const creature = { title: "Werewolf", card_type: "creature", power: "3", toughness: "3" };
    for (const front of FRONTS) {
      const body = dfcBodyOf(front)!;
      // (A walker front's and the saga front's backs are refused first by
      // their own rule — the combos print never made, TODO 5.13d.)
      if (body.layout !== "transform" || body.battle || body.walker || body.saga) continue;
      for (const back of [creature, { ...creature, card_type: "land" }]) {
        const spark = resolveDfcBackFace({ frontTemplate: front, back, family: "spark", frontColorIdentity: ["white"], verifiedKeys: VERIFIED });
        expect(spark, `${front}/${back.card_type}`).toEqual({ ok: false, field: "back_face.frame_style", message: DFC_SPARK_NEEDS_WALKER_BACK });
      }
    }
    const ori = resolveDfcBackFace({ frontTemplate: "m15dfcfront", back: BACK, family: "spark", frontColorIdentity: ["white"], verifiedKeys: VERIFIED });
    expect(ori.ok && ori.back?.frame_style).toEqual({ template: "m15pwdfcbackspark" });
    expect(resolveDfcBackFace({ frontTemplate: "m15dfclandfront", back: BACK, family: "spark", frontColorIdentity: ["colorless"], verifiedKeys: VERIFIED })).toEqual({
      ok: false,
      field: "frame_style",
      message: DFC_SPARK_NOT_ON_LAND_FRONT,
    });
    // …nor on a WALKER front (#904, owner Q2: ORI's and M19's spark fronts
    // are creatures), in its own words.
    expect(resolveDfcBackFace({ frontTemplate: "m15pwdfcfront", back: BACK, family: "spark", frontColorIdentity: ["white"], verifiedKeys: VERIFIED })).toEqual({
      ok: false,
      field: "frame_style",
      message: DFC_SPARK_NOT_ON_WALKER_FRONT,
    });
    // Every other family on the walker front saves, the back on its family's
    // walker body.
    for (const family of DFC_NON_WALKER_ICON_FAMILIES) {
      const ok = resolveDfcBackFace({ frontTemplate: "m15pwdfcfront", back: BACK, family, frontColorIdentity: ["white"], verifiedKeys: VERIFIED });
      expect(ok.ok && ok.back?.frame_style, family).toEqual({ template: family === "arrows" ? "m15pwdfcback" : "m15pwdfcbackleft" });
    }
  });

  it("the front side of the spark rule is ONE function: the spark fits the spell fronts alone — never the land or a walker front (#904, owner Q2); every other family fits every front", () => {
    for (const front of FRONTS) {
      const kind = dfcBodyFaceKind(front);
      expect(dfcFamilyFitsFront(WALKER_BACK_DFC_ICON, front), front).toBe(kind === "spell");
      for (const family of DFC_NON_WALKER_ICON_FAMILIES) expect(dfcFamilyFitsFront(family, front), `${front}/${family}`).toBe(true);
    }
    // A stored spark the front can't wear is read as the default family
    // (the gate's legacy pin, the creator's derivation).
    expect(wornDfcFamily("spark", "planeswalker", "m15pwdfcfront")).toBe(DEFAULT_DFC_ICON);
    expect(wornDfcFamily("spark", "planeswalker", "m15dfclandfront")).toBe(DEFAULT_DFC_ICON);
    expect(wornDfcFamily("spark", "planeswalker", "m15dfcfront")).toBe("spark");
    expect(wornDfcFamily("sunmoon", "planeswalker", "m15pwdfcfront")).toBe("sunmoon");
  });
});

describe("the walker box's two heights, keyed by template (owner Q5)", () => {
  it("three pairs today — the bordered walker's (TODO 4.7's tall walker), the borderless walker's (4.33) and the ghostfire walker's (4.5b b3) — the planeswalker kind's, as ROW_DRESSES was", () => {
    expect(WALKER_ROW_TWINS).toEqual({ m15pw: "m15pwtall", m15borderlesspw: "m15borderlesspwtall", tarkirghostfirepw: "tarkirghostfirepwtall" });
    expect(walkerRowTwinsOf("tarkirghostfirepwtall")).toEqual({ regular: "tarkirghostfirepw", tall: "tarkirghostfirepwtall" });
    expect(walkerRowTwinsOf("m15borderlesspw")).toEqual({ regular: "m15borderlesspw", tall: "m15borderlesspwtall" });
    expect(walkerRowTwinsOf("m15borderlesspwtall")).toEqual({ regular: "m15borderlesspw", tall: "m15borderlesspwtall" });
    expect(walkerRowTwinsOf("m15pw")).toEqual({ regular: "m15pw", tall: "m15pwtall" });
    expect(walkerRowTwinsOf("m15pwtall")).toEqual({ regular: "m15pw", tall: "m15pwtall" });
    expect(walkerRowTwinsOf("mh2sketchpw")).toBeNull();
    expect(walkerRowTwinBase("m15borderlesspwtall")).toBe("m15borderlesspw");
    expect(walkerRowTwinBase("m15dfcback")).toBe("m15dfcback");
    for (let rows = 0; rows <= 7; rows += 1) {
      const pick = rows >= TALL_WALKER_MIN_ROWS ? "m15borderlesspwtall" : "m15borderlesspw";
      expect(walkerRowsTwinFor("m15borderlesspw", rows), String(rows)).toBe(pick);
      expect(walkerRowsTwinFor("m15borderlesspwtall", rows), String(rows)).toBe(pick);
      expect(walkerRowsTwinFor("m15pw", rows)).toBe(rows >= TALL_WALKER_MIN_ROWS ? "m15pwtall" : "m15pw");
      expect(walkerRowsTwinFor("mh2sketchpw", rows)).toBe("mh2sketchpw");
      // The kind-keyed creator rule reads the same pair, for its kind only.
      expect(walkerRowsFrameFor("planeswalker", "m15borderlesspw", rows)).toBe(pick);
      expect(walkerRowsFrameFor("creature", "m15borderlesspw", rows)).toBe("m15borderlesspw");
    }
    expect(isRowDress("planeswalker", "m15borderlesspwtall")).toBe(true);
    expect(hasRowDress("planeswalker", "m15borderlesspw")).toBe(true);
    expect(rowDressBaseFor("planeswalker", "m15borderlesspwtall")).toBe("m15borderlesspw");
    for (const kind of ["creature", "transform", "mdfc"] as const) {
      expect(isRowDress(kind, "m15borderlesspwtall"), kind).toBe(false);
      expect(hasRowDress(kind, "m15borderlesspw"), kind).toBe(false);
    }
  });

  it("no walker double-faced body has a twin yet, so the gate's exception has nothing to act on", () => {
    for (const [regular, tall] of Object.entries(WALKER_ROW_TWINS) as [FrameTemplate, FrameTemplate][]) {
      expect(dfcBodyOf(regular), regular).toBeNull();
      expect(dfcBodyOf(tall), tall).toBeNull();
    }
  });

  it("a back's rows are counted from its rules text (no face_content on a back, Q4)", () => {
    expect(walkerRowCount({ rulesText: "+1: A.\n−2: B.\n−8: C." })).toBe(3);
    expect(walkerRowCount({ rulesText: "Static one.\nStatic two.\n+1: A.\n−2: B.\n−8: C." })).toBe(4);
    expect(walkerRowCount({ rulesText: null })).toBe(0);
  });
});

describe("the rows' bottom (owner Q6) — read by the layout, declared by the modal walker bodies (5.13c)", () => {
  const ABILITIES = [
    { cost: "+1", text: "Draw a card." },
    { cost: "−2", text: "Deal 3 damage to any target." },
    { cost: "−7", text: "You get an emblem with a long text that wraps over a few lines of the box." },
  ];

  it("only the modal walker bodies declare one — at the strip's top, both renderers' row boxes reading loyaltyRowsRect (tests/unit/render/mdfc-walker-rows-bake.test.tsx)", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const rows = getFrameProfile(template).loyaltyRows;
      if (!rows) continue;
      if (template === "m15pwmdfcfront" || template === "m15pwmdfcback") {
        expect(rows.rowsBottomPct, template).toBe(MDFC_FLIPSIDE_FRONT.keepOut.topPct);
        expect(loyaltyRowsRect(getFrameProfile(template)).heightPct, template).toBeLessThan(getFrameProfile(template).rules.rect.heightPct);
        continue;
      }
      expect(rows.rowsBottomPct, template).toBeUndefined();
      expect(loyaltyRowsRect(getFrameProfile(template)), template).toBe(getFrameProfile(template).rules.rect);
    }
  });

  it("absent, the rows are exactly as before; set, the rows end there", () => {
    const profile = getFrameProfile("m15pw");
    const rect = profile.rules.rect;
    expect(rowsRectAbove(rect, null)).toBe(rect);
    expect(rowsRectAbove(rect, undefined)).toBe(rect);
    // At or below the slot's own bottom: the slot itself.
    expect(rowsRectAbove(rect, rect.topPct + rect.heightPct)).toBe(rect);
    expect(rowsRectAbove(rect, 100)).toBe(rect);
    const bottom = rect.topPct + rect.heightPct - 3;
    const above = rowsRectAbove(rect, bottom);
    expect({ ...above, heightPct: 0 }).toEqual({ ...rect, heightPct: 0 });
    expect(above.heightPct).toBeCloseTo(rect.heightPct - 3, 9);

    const plain = layoutProfileLoyaltyRows(profile, ABILITIES, 7 / 5);
    expect(layoutProfileLoyaltyRows({ ...profile, loyaltyRows: { ...profile.loyaltyRows!, rowsBottomPct: undefined } }, ABILITIES, 7 / 5)).toEqual(plain);
    const cut = layoutProfileLoyaltyRows({ ...profile, loyaltyRows: { ...profile.loyaltyRows!, rowsBottomPct: bottom } }, ABILITIES, 7 / 5);
    expect(cut.text[0]!.input.rect.heightPct).toBeCloseTo(rect.heightPct - 3, 6);
    expect(plain.text[0]!.input.rect).toEqual(rect);
    // The plain call takes the same input.
    expect(layoutLoyaltyRows({ abilities: ABILITIES, rect, baseSizePct: 0.04, aspect: 7 / 5, rowsBottomPct: bottom }).text[0]!.input.rect.heightPct).toBeCloseTo(rect.heightPct - 3, 6);
  });
});

describe("isDeclaredDfcBody names the declared bodies — the walker rows' too (5.13b)", () => {
  it("names exactly the declared bodies", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (isDeclaredDfcBody(template)) expect(dfcBodyOf(template), template).not.toBeNull();
    }
    for (const template of ["m15pwdfcfront", "m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"] as const) expect(isDeclaredDfcBody(template), template).toBe(true);
  });
});
