import { describe, expect, it } from "vitest";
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
  dfcFamilyFitsBack,
  dfcIconFamilyForBackBody,
  dfcIconFamilyFromEffects,
  frontBodyFor,
  isDeclaredDfcBody,
  isDfcIconFamily,
  transformBackBodyFor,
} from "@/lib/cards/dfc";
import { DFC_ICON_GLYPHS, dfcIconGlyph } from "@/lib/cards/dfc-icons";
import { DFC_BACK_TYPE_REFUSED, DFC_FRONT_TYPE_REFUSED, dfcFamilyOf, dfcFrontTypeError, resolveDfcBackFace } from "@/lib/cards/dfc-gate";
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
// and the rows' bottom — with no walker body declared, so nothing is
// offered and nothing moves (the replay in the PR: every fixture printing's
// import, remix and Bulk Customize / Re-art plan byte-identical to main's).
// ---------------------------------------------------------------------------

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
    // No walker body is declared yet (5.13b's transform bodies, 5.13c's
    // modal ones): a planeswalker face has no body anywhere — REFUSED, never
    // drawn on the spell body.
    for (const layout of LAYOUTS)
      for (const role of ROLES)
        for (const look of LOOKS)
          for (const family of DFC_ICON_FAMILY_VALUES) {
            expect(bodyFor(layout, role, "planeswalker", family, look), `${layout}/${role}/${family}/${look}`).toBeNull();
          }
    expect(backBodyFor("transform", { cardType: "planeswalker", supertype: "Legendary" })).toBeNull();
    expect(transformBackBodyFor("arrows", "planeswalker")).toBeNull();
  });

  it("the modal walker bodies (5.13c) are the only walker bodies declared — with no table row yet — and the face kind of every body is its land / walker / spell flag", () => {
    const walkers = FRAME_TEMPLATE_VALUES.filter((template) => dfcBodyOf(template)?.walker);
    expect(walkers).toEqual(["m15pwmdfcfront", "m15pwmdfcback"]);
    for (const template of FRAME_TEMPLATE_VALUES) {
      const body = dfcBodyOf(template);
      expect(dfcBodyFaceKind(template), template).toBe(body ? (body.land ? "land" : body.walker ? "walker" : "spell") : null);
    }
    // Declared, never named by the body tables until the editor's walker
    // faces (5.13d): no face derives them, so nothing is offered.
    for (const template of walkers) expect(isDeclaredDfcBody(template), template).toBe(false);
  });

  it("a face type HAS a body when any look and family has one for the layout and role — the six do, the planeswalker not yet", () => {
    for (const layout of LAYOUTS)
      for (const role of ROLES) {
        for (const type of DFC_NON_WALKER_FACE_TYPES) expect(dfcFaceTypeHasBody(layout, role, type), `${layout}/${role}/${type}`).toBe(true);
        expect(dfcFaceTypeHasBody(layout, role, "planeswalker")).toBe(false);
        for (const type of ["battle", "token", "emblem", "spell", null, undefined, ""]) expect(dfcFaceTypeHasBody(layout, role, type)).toBe(false);
      }
  });

  it("the face types: the planeswalker joins the vocabulary; the AI keeps wave 1's six (owner Q10)", () => {
    expect([...DFC_FACE_TYPES]).toEqual([...DFC_NON_WALKER_FACE_TYPES, "planeswalker"]);
    for (const kind of ["transform", "mdfc", "dfc_saga"] as const) {
      expect(DFC_BACK_TYPES[kind], kind).toEqual(DFC_NON_WALKER_FACE_TYPES);
    }
    expect(DFC_FRONT_TYPES.transform).toEqual(DFC_NON_WALKER_FACE_TYPES);
    expect(DFC_FRONT_TYPES.mdfc).toEqual(DFC_NON_WALKER_FACE_TYPES);
    // The Transform / Modal kinds' templates have no loyalty slot until a
    // walker FRONT body exists (5.13b / 5.13d): their card types stay the six
    // (layout-kind-card-types.test.ts holds the slot rule) …
    expect(LAYOUT_KIND_CARD_TYPES.transform).toEqual(DFC_NON_WALKER_FACE_TYPES);
    expect(LAYOUT_KIND_CARD_TYPES.mdfc).toEqual(DFC_NON_WALKER_FACE_TYPES);
    // … no front body is offered for it, and no front body dresses the
    // planeswalker kind (the spell front never did).
    for (const kind of ["transform", "mdfc"] as const)
      for (const look of LOOKS) expect(dfcFrontBodyFor(kind, "planeswalker", look), `${kind}/${look}`).toBeNull();
    for (const template of FRAME_TEMPLATE_VALUES) expect(dfcFrontDressesKind(template, "planeswalker"), template).toBe(false);
  });

  it("a back body's paired front for a walker front face: the transform's spell front (no transform walker front exists); the modal walker front since 5.13c", () => {
    expect(frontBodyFor("m15dfcback", "planeswalker")).toBe("m15dfcfront");
    expect(frontBodyFor("m15dfcbackleft", "planeswalker", "sunmoon")).toBe("m15dfcfront");
    // (The compare page and the walk-through pair a modal back with the
    // front its printing's front face wears: a walker front the walker body.)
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
    // …but a stored or sent "spark" reads as none until a spark back body
    // exists: draws, edits and remixes as before 5.13a (as arrows).
    expect(isDfcIconFamily("spark")).toBe(false);
    expect(dfcFamilyOf("spark")).toBe(DEFAULT_DFC_ICON);
    expect(dfcIconOf({ frameStyle: { template: "m15dfcfront", dfcIcon: "spark" } })).toBe(DEFAULT_DFC_ICON);
    expect(anatomyOn({ dfcIcon: "spark" }, "dfcIcon")).toBe(false);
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
    // back wears the spark; no body names it a back's family yet.
    expect(bodyFor("transform", "front", "creature", "spark")).toBe("m15dfcfront");
    expect(bodyFor("transform", "back", "creature", "spark")).toBeNull();
    expect(bodyFor("transform", "back", "land", "spark")).toBeNull();
    for (const template of FRAME_TEMPLATE_VALUES) expect(dfcIconFamilyForBackBody(template), template).not.toBe("spark");
  });

  it("the save takes the families a transform back body exists for — the spark joins once a walker back does", () => {
    const withABack = DFC_ICON_FAMILY_VALUES.filter((family) =>
      LOOKS.some((look) => DFC_FACE_TYPES.some((type) => bodyFor("transform", "back", type, family, look) !== null)),
    );
    expect([...SAVABLE_DFC_ICON_FAMILY_VALUES]).toEqual(withABack);
    expect(SAVABLE_DFC_ICON_FAMILY_VALUES).not.toContain("spark");
  });
});

describe("the gates (no walker body: every walker face refused as before)", () => {
  const VERIFIED = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k))));
  const FRONTS = FRAME_TEMPLATE_VALUES.filter((t) => dfcBodyOf(t)?.role === "front");
  const BACK = { title: "Gideon, Battle-Forged", card_type: "planeswalker", supertype: "Legendary", subtypes: ["Gideon"], loyalty: "3", rules_text: "+2: Up.\n+1: Hit.\n0: Become." };

  it("a planeswalker front on every front body: the type refused, in the words it always had", () => {
    for (const front of FRONTS) {
      const body = dfcBodyOf(front)!;
      if (body.battle || body.saga) continue;
      expect(dfcFrontTypeError(front, "planeswalker"), front).toBe(DFC_FRONT_TYPE_REFUSED);
    }
  });

  it("a planeswalker back under every front body — with a body named, with none (a battle's legacy back too): the type refused, in the words it always had", () => {
    for (const front of FRONTS)
      for (const family of DFC_NON_WALKER_ICON_FAMILIES)
        for (const back of [BACK, { ...BACK, frame_style: { template: "m15dfcback" } }] as (typeof BACK & { frame_style?: { template: string } })[]) {
          for (const skipVerification of [false, true]) {
            const result = resolveDfcBackFace({ frontTemplate: front, back, family, frontColorIdentity: ["white"], verifiedKeys: VERIFIED, skipVerification });
            expect(result, `${front}/${family}/${back.frame_style?.template ?? "none"}`).toEqual({ ok: false, field: "back_face.card_type", message: DFC_BACK_TYPE_REFUSED });
          }
        }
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

  it("a stored or sent \"spark\" family reads as arrows on every transform front, as before 5.13a — the Q3 refusal waits for a spark back body", () => {
    const creature = { title: "Werewolf", card_type: "creature", power: "3", toughness: "3" };
    for (const front of FRONTS) {
      if (dfcBodyOf(front)!.layout !== "transform") continue;
      for (const back of [creature, { ...creature, card_type: "land" }]) {
        const spark = resolveDfcBackFace({ frontTemplate: front, back, family: "spark", frontColorIdentity: ["white"], verifiedKeys: VERIFIED });
        const arrows = resolveDfcBackFace({ frontTemplate: front, back, family: "arrows", frontColorIdentity: ["white"], verifiedKeys: VERIFIED });
        expect(spark, `${front}/${back.card_type}`).toEqual(arrows);
      }
    }
  });
});

describe("the walker box's two heights, keyed by template (owner Q5)", () => {
  it("one pair today — the borderless walker's (4.33) — the planeswalker kind's, as ROW_DRESSES was", () => {
    expect(WALKER_ROW_TWINS).toEqual({ m15borderlesspw: "m15borderlesspwtall" });
    expect(walkerRowTwinsOf("m15borderlesspw")).toEqual({ regular: "m15borderlesspw", tall: "m15borderlesspwtall" });
    expect(walkerRowTwinsOf("m15borderlesspwtall")).toEqual({ regular: "m15borderlesspw", tall: "m15borderlesspwtall" });
    expect(walkerRowTwinsOf("m15pw")).toBeNull();
    expect(walkerRowTwinBase("m15borderlesspwtall")).toBe("m15borderlesspw");
    expect(walkerRowTwinBase("m15dfcback")).toBe("m15dfcback");
    for (let rows = 0; rows <= 7; rows += 1) {
      const pick = rows >= TALL_WALKER_MIN_ROWS ? "m15borderlesspwtall" : "m15borderlesspw";
      expect(walkerRowsTwinFor("m15borderlesspw", rows), String(rows)).toBe(pick);
      expect(walkerRowsTwinFor("m15borderlesspwtall", rows), String(rows)).toBe(pick);
      expect(walkerRowsTwinFor("m15pw", rows)).toBe("m15pw");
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

describe("isDeclaredDfcBody is unchanged (no walker row)", () => {
  it("names exactly the declared bodies", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (isDeclaredDfcBody(template)) expect(dfcBodyOf(template), template).not.toBeNull();
    }
  });
});
