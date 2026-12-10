import { describe, expect, it } from "vitest";
import { DFC_ICON_GLYPH_KEYS, DFC_ICON_GLYPHS, DFC_ICON_PRINT_KEYS, dfcIconGlyph } from "@/lib/cards/dfc-icons";
import {
  dfcIconFamilyForBackBody,
  DEFAULT_DFC_ICON,
  DFC_ICON_FAMILY_VALUES,
  DFC_NON_WALKER_ICON_FAMILIES,
  backBodyError,
  bodyFor,
  colorlessFaceAllowed,
  dfcBodyOf,
  dfcLookOf,
  isDeclaredDfcBody,
  faceUnderTest,
  frontBodyFor,
  isDfcBackBody,
  isDfcIconFamily,
  isDrawnDfcIconFamily,
  templateHasBackFace,
  transformBackBodyFor,
} from "@/lib/cards/dfc";
import { CARD_FACE_VALUES, isCardFace, parseCardFace, scryfallFaceIndex } from "@/lib/cards/card-face";
import { frameProfileOverrideSchema } from "@/lib/cards/profile-override";
import { DFC_ICON_RIDER, getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES, SAVABLE_DFC_ICON_FAMILY_VALUES } from "@/types/card";
import { SAVED_DFC_ICON_FAMILY_VALUES, WALKER_FACES_SAVABLE } from "@/lib/cards/walker-faces";

// ---------------------------------------------------------------------------
// TODO 5.0a / 5.1a — lib/cards/dfc.ts on the REAL profiles: the five
// transform bodies (5.1a) are the only double-faced bodies (the modal ones
// are 5.1b's), so the predicates answer for exactly them, the body table has
// its transform rows, and a back body can be stored under a transform front
// only. The declared-profile half (what the predicates answer on a fixture
// profile) is tests/unit/cards/dfc-declared.test.ts.
// ---------------------------------------------------------------------------

describe("the vocabulary", () => {
  it("six families a face draws and a save reads, arrows the default (owner decision Q5); the spark (TODO 5.13a) draws since its walker back exists (5.13b) and saves since walker faces do (5.13d)", () => {
    expect([...DFC_ICON_FAMILY_VALUES]).toEqual(["arrows", "sunmoon", "moon", "compass", "fan", "spark"]);
    expect([...SAVABLE_DFC_ICON_FAMILY_VALUES]).toEqual(["arrows", "sunmoon", "moon", "compass", "fan", "spark"]);
    expect([...SAVED_DFC_ICON_FAMILY_VALUES]).toEqual(["arrows", "sunmoon", "moon", "compass", "fan", "spark"]);
    expect(WALKER_FACES_SAVABLE).toBe(true);
    expect(DEFAULT_DFC_ICON).toBe("arrows");
    for (const family of SAVABLE_DFC_ICON_FAMILY_VALUES) expect(isDrawnDfcIconFamily(family), family).toBe(true);
    for (const family of SAVED_DFC_ICON_FAMILY_VALUES) expect(isDfcIconFamily(family), family).toBe(true);
    expect(isDfcIconFamily("spark")).toBe(true);
    for (const bad of ["Spark", "Arrows", "", null, undefined, 1, true, {}, ["arrows"]]) {
      expect(isDfcIconFamily(bad), String(bad)).toBe(false);
      expect(isDrawnDfcIconFamily(bad), String(bad)).toBe(false);
    }
  });
});

// (…and the transform planeswalker bodies, TODO 5.13b.)
const TRANSFORM_FRONTS = ["m15dfcfront", "m15dfclandfront", "m15borderlessdfcfront", "m15pwdfcfront"] as const;
// (…and the double-faced saga back, TODO 5.5 (b) PR 2: a Saga back face;
// the saga creature back, TODO 4.5d part B: a saga CREATURE back face; the
// Ixalan parchment land back, TODO 5.8: a compass-family LAND back; the
// transform planeswalker backs, TODO 5.13b.)
const WALKER_BACKS = ["m15pwdfcbackspark", "m15pwdfcbackleft", "m15pwdfcback"] as const;
const TRANSFORM_BACKS = ["m15dfcback", "m15dfcbackleft", "m15dfclandback", "m15borderlessdfcback", "sagadfcback", "sagacreaturedfcback", "ixalanlandback", ...WALKER_BACKS] as const;
// The modal bodies (TODO 5.1b), and the modal WALKER bodies (TODO 5.13c:
// declared, in no body table yet — dfc-walker-plumbing.test.ts).
const MODAL_FRONTS = ["m15mdfcfront", "m15mdfclandfront", "m15borderlessmdfcfront", "m15pwmdfcfront"] as const;
const MODAL_BACKS = ["m15mdfcback", "m15mdfclandback", "m15borderlessmdfcback", "m15pwmdfcback"] as const;
// The battle front (TODO 5.5): a transform front whose back is optional;
// the double-faced saga front (5.5 (b)): the Saga kind's transform front.
const DFC_FRONTS = [...TRANSFORM_FRONTS, ...MODAL_FRONTS, "battle", "sagadfcfront"] as const;
const DFC_BACKS = [...TRANSFORM_BACKS, ...MODAL_BACKS] as const;
const DFC_BODIES = [...DFC_FRONTS, ...DFC_BACKS] as const;

describe("the transform bodies (5.1a), the modal bodies (5.1b) and every other template", () => {
  it("exactly the bodies declare `dfc`: the fronts (a back face of their own — the battle's optional, 5.5; the saga's, 5.5 (b)), the backs (never a card's own), each of its layout", () => {
    expect(FRAME_TEMPLATE_VALUES.length).toBeGreaterThan(40);
    for (const template of FRAME_TEMPLATE_VALUES) {
      const body = getFrameProfile(template).dfc;
      if ((DFC_BODIES as readonly string[]).includes(template)) {
        expect(body, template).toBeDefined();
        expect(body!.layout, template).toBe(template.includes("mdfc") ? "modal" : "transform");
        expect(dfcBodyOf(template), template).toEqual(body);
        continue;
      }
      expect(body, template).toBeUndefined();
      expect(dfcBodyOf(template), template).toBeNull();
      expect(templateHasBackFace(template), template).toBe(false);
      expect(isDfcBackBody(template), template).toBe(false);
    }
    for (const front of DFC_FRONTS) {
      expect(templateHasBackFace(front), front).toBe(true);
      expect(isDfcBackBody(front), front).toBe(false);
      expect(getFrameProfile(front).dfc?.well, front).toBe("left");
    }
    for (const back of DFC_BACKS) {
      expect(templateHasBackFace(back), back).toBe(false);
      expect(isDfcBackBody(back), back).toBe(true);
    }
    // The modal housing is at the left of every modal face.
    for (const t of MODAL_BACKS) expect(getFrameProfile(t).dfc?.well, t).toBe("left");
    expect(getFrameProfile("m15mdfclandfront").dfc?.land).toBe(true);
    expect(getFrameProfile("m15mdfclandback").dfc?.land).toBe(true);
    for (const t of ["m15mdfcfront", "m15mdfcback"]) expect(getFrameProfile(t).dfc?.land, t).toBeUndefined();
    // The ▼ back's well is at the right; the 2016–22 back's at the left.
    expect(getFrameProfile("m15dfcback").dfc?.well).toBe("right");
    expect(getFrameProfile("m15dfcbackleft").dfc?.well).toBe("left");
    expect(getFrameProfile("m15dfclandback").dfc?.well).toBe("right");
    // The Ixalan parchment land back (TODO 5.8): the land icon at the left.
    expect(getFrameProfile("ixalanlandback").dfc).toEqual({ layout: "transform", role: "back", well: "left", land: true });
    // The land pair says so.
    expect(getFrameProfile("m15dfclandfront").dfc?.land).toBe(true);
    expect(getFrameProfile("m15dfclandback").dfc?.land).toBe(true);
    for (const t of ["m15dfcfront", "m15dfcback", "m15dfcbackleft"]) expect(getFrameProfile(t).dfc?.land, t).toBeUndefined();
    // An unknown or empty template reads as m15 (no body).
    for (const template of [undefined, null, "", "{}", "no-such-frame"]) {
      expect(templateHasBackFace(template), String(template)).toBe(false);
      expect(isDfcBackBody(template), String(template)).toBe(false);
    }
  });

  it("bodyFor: the transform rows — the front by face kind, the back by family (arrows → the ▼ back, the four left families → the 2016–22 back), a land back whatever the family; the modal rows by face kind alone (5.1b)", () => {
    for (const faceType of ["creature", "artifact", "instant", "enchantment", null, undefined]) {
      expect(bodyFor("transform", "front", faceType), `front ${faceType}`).toBe("m15dfcfront");
      expect(bodyFor("transform", "back", faceType), `back ${faceType} (default family)`).toBe("m15dfcback");
      expect(bodyFor("transform", "back", faceType, "arrows"), `back ${faceType} arrows`).toBe("m15dfcback");
      for (const family of ["sunmoon", "moon", "compass", "fan"] as const) {
        expect(bodyFor("transform", "back", faceType, family), `back ${faceType} ${family}`).toBe("m15dfcbackleft");
      }
    }
    expect(bodyFor("transform", "front", "land")).toBe("m15dfclandfront");
    for (const family of DFC_NON_WALKER_ICON_FAMILIES) expect(bodyFor("transform", "back", "land", family), family).toBe("m15dfclandback");
    // The spark (TODO 5.13a, owner Q3) is a walker back's alone: no spell or
    // land back wears it — and its front is the spell front, as ORI prints.
    expect(bodyFor("transform", "back", "land", "spark")).toBeNull();
    expect(bodyFor("transform", "back", "creature", "spark")).toBeNull();
    expect(bodyFor("transform", "front", "creature", "spark")).toBe("m15dfcfront");
    expect(transformBackBodyFor("sunmoon", "creature")).toBe("m15dfcbackleft");
    expect(transformBackBodyFor("arrows", "land")).toBe("m15dfclandback");
    // The modal rows (5.1b): the spell pair for every non-land face, the
    // land pair for a land — whatever the family (the housing has none).
    for (const faceType of ["creature", "artifact", "instant", "enchantment", null, undefined]) {
      expect(bodyFor("modal", "front", faceType), `modal front ${faceType}`).toBe("m15mdfcfront");
      for (const family of DFC_ICON_FAMILY_VALUES) expect(bodyFor("modal", "back", faceType, family), `modal back ${faceType} ${family}`).toBe("m15mdfcback");
    }
    expect(bodyFor("modal", "front", "land")).toBe("m15mdfclandfront");
    for (const family of DFC_ICON_FAMILY_VALUES) expect(bodyFor("modal", "back", "land", family), family).toBe("m15mdfclandback");
    for (const front of ["m15mdfcfront", "m15mdfclandfront"] as const) expect(templateHasBackFace(front)).toBe(true);
    for (const back of ["m15mdfcback", "m15mdfclandback"] as const) expect(isDfcBackBody(back)).toBe(true);
    // A modal back has no family: dfcIconFamilyForBackBody names none.
    expect(dfcIconFamilyForBackBody("m15mdfcback")).toBeNull();
    // Every body bodyFor names IS a body of that role.
    for (const front of TRANSFORM_FRONTS) expect(templateHasBackFace(front)).toBe(true);
    for (const back of TRANSFORM_BACKS) expect(isDfcBackBody(back)).toBe(true);
  });

  it("the icon glyphs: one per family per role, every key one the riders publish; the ▼ is published but drawn by no wave-1 body", () => {
    expect(Object.keys(DFC_ICON_GLYPHS).sort()).toEqual([...DFC_ICON_FAMILY_VALUES].sort());
    for (const family of DFC_ICON_FAMILY_VALUES) {
      for (const role of ["front", "back"] as const) {
        expect(DFC_ICON_GLYPH_KEYS as readonly string[], `${family}/${role}`).toContain(dfcIconGlyph(family, role));
      }
      expect(dfcIconGlyph(family, "front")).not.toBe(dfcIconGlyph(family, "back"));
    }
    expect(dfcIconGlyph("arrows", "front")).toBe("default");
    expect(dfcIconGlyph("arrows", "back")).toBe("downarrow");
    expect(dfcIconGlyph("sunmoon", "front")).toBe("sun");
    expect(dfcIconGlyph("sunmoon", "back")).toBe("moon");
    expect(dfcIconGlyph("moon", "back")).toBe("emrakul");
    expect(dfcIconGlyph("compass", "back")).toBe("land");
    expect(dfcIconGlyph("fan", "front")).toBe("fanclosed");
    // The riders' keys are the profile's slot keys (lib/cards/template-layout.ts DFC_ICON_RIDER) — lowercase, the bucket's —
    // and, since TODO 5.13b, the spark family's glyphs re-cut onto print (owner Q7).
    expect([...DFC_ICON_RIDER.keys]).toEqual([...DFC_ICON_GLYPH_KEYS, ...DFC_ICON_PRINT_KEYS]);
    for (const key of DFC_ICON_PRINT_KEYS) expect(key).toBe(key.toLowerCase());
    for (const key of DFC_ICON_GLYPH_KEYS) expect(key).toBe(key.toLowerCase());
    // The ▼ back carries no rider slot; the front and the 2016–22 back one.
    // Since 5.1d the crown (cut round the well) draws BEFORE the rider on
    // every transform body with a printed legendary face; the ▼ land back
    // has none (no print).
    expect(getFrameProfile("m15dfcback").overlays?.map((o) => o.anatomy)).toEqual(["crown"]);
    expect(getFrameProfile("m15dfclandback").overlays).toBeUndefined();
    expect(getFrameProfile("m15dfcfront").overlays?.map((o) => o.anatomy)).toEqual(["crown", "dfcIcon"]);
    expect(getFrameProfile("m15dfclandfront").overlays?.map((o) => o.anatomy)).toEqual(["crown", "dfcIcon"]);
    expect(getFrameProfile("m15dfcbackleft").overlays?.map((o) => o.anatomy)).toEqual(["crown", "dfcIcon"]);
  });

  it("colorlessFaceAllowed: the ordinary gate's business on a non-DFC template (always true); on a DFC body only an Artifact face (D2)", () => {
    for (const template of ["m15", "m15artifact", "m15land", "m15borderless", "emblem", "agclassic", undefined]) {
      expect(colorlessFaceAllowed(template, { cardType: "creature", supertype: null }, new Set<string>()), String(template)).toBe(true);
      expect(colorlessFaceAllowed(template, { cardType: "artifact" }, new Set<string>()), String(template)).toBe(true);
      expect(colorlessFaceAllowed(template, null, new Set<string>()), String(template)).toBe(true);
    }
    for (const body of ["m15dfcfront", "m15dfcback", "m15dfcbackleft"] as const) {
      expect(colorlessFaceAllowed(body, { cardType: "artifact" }, new Set<string>()), body).toBe(true);
      expect(colorlessFaceAllowed(body, { cardType: "creature", supertype: "Artifact" }, new Set<string>()), body).toBe(true);
      expect(colorlessFaceAllowed(body, { cardType: "creature", supertype: null }, new Set<string>()), body).toBe(false);
      expect(colorlessFaceAllowed(body, { cardType: "enchantment" }, new Set<string>()), body).toBe(false);
      expect(colorlessFaceAllowed(body, null, new Set<string>()), body).toBe(false);
    }
    // The land pair: one master under every key, no stand-in — its `c` is
    // any (land) face's.
    for (const body of ["m15dfclandfront", "m15dfclandback"] as const) {
      expect(colorlessFaceAllowed(body, { cardType: "land" }, new Set<string>()), body).toBe(true);
      expect(colorlessFaceAllowed(body, { cardType: "creature", supertype: null }, new Set<string>()), body).toBe(true);
      expect(colorlessFaceAllowed(body, null, new Set<string>()), body).toBe(true);
    }
  });

  it("backBodyError: a body-less back face is always fine; a back body only under a DFC FRONT, and only a back body (the layout match is the gate's, lib/cards/dfc-gate.ts)", () => {
    const legacy = { title: "Avacyn, the Purifier", card_type: "creature" };
    for (const front of FRAME_TEMPLATE_VALUES) {
      expect(backBodyError(front, legacy), front).toBeNull();
      expect(backBodyError(front, null), front).toBeNull();
      expect(backBodyError(front, undefined), front).toBeNull();
      if ((DFC_FRONTS as readonly string[]).includes(front)) {
        for (const back of DFC_BACKS) expect(backBodyError(front, { frame_style: { template: back } }), `${front} / ${back}`).toBeNull();
        expect(backBodyError(front, { frame_style: { template: "m15" } }), front).toBe("Not a back-face frame.");
        expect(backBodyError(front, { frame_style: { template: "m15dfcfront" } }), front).toBe("Not a back-face frame.");
        expect(backBodyError(front, { frame_style: { template: "m15mdfcfront" } }), front).toBe("Not a back-face frame.");
        continue;
      }
      // A token template (TODO 5.5 (c)): its back is another token of its
      // design (tests/unit/cards/token-pair.test.ts) — never a DFC body.
      if (/^m(15|20)token/.test(front)) {
        expect(backBodyError(front, { frame_style: { template: "m15" } }), front).toBe("Not a back-face frame.");
        expect(backBodyError(front, { frame_style: { template: "m15dfcback" } }), front).toBe("Not a back-face frame.");
        continue;
      }
      expect(backBodyError(front, { frame_style: { template: "m15" } }), front).toBe("This frame has no back face of its own.");
      expect(backBodyError(front, { frame_style: { template: "m15dfcback" } }), front).toBe("This frame has no back face of its own.");
    }
    expect(backBodyError(undefined, { frame_style: { template: "m15dfcback" } })).toBe("This frame has no back face of its own.");
    // An empty frame_style is no body.
    expect(backBodyError("m15dfcfront", { frame_style: {} })).toBeNull();
  });
});

describe("the face under test (TODO 5.0b) on the real profiles: a back body is always its back, every other template the face asked for", () => {
  it("every non-back template is compared on the front unless the view asks for the back; a back body always on the back", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      if ((DFC_BACKS as readonly string[]).includes(template)) {
        expect(faceUnderTest(template), template).toBe("back");
        expect(faceUnderTest(template, "front"), template).toBe("back");
        continue;
      }
      expect(faceUnderTest(template), template).toBe("front");
      expect(faceUnderTest(template, null), template).toBe("front");
      expect(faceUnderTest(template, "front"), template).toBe("front");
      expect(faceUnderTest(template, "back"), template).toBe("back");
    }
    expect(faceUnderTest(undefined, "back")).toBe("back");
    expect(faceUnderTest("no-such-frame")).toBe("front");
  });

  it("frontBodyFor pairs the five backs with the front bodies bodyFor names (its own layout's), and is null for every other template", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      if ((DFC_BACKS as readonly string[]).includes(template)) continue;
      expect(frontBodyFor(template), template).toBeNull();
      expect(frontBodyFor(template, "land"), template).toBeNull();
    }
    expect(frontBodyFor(undefined)).toBeNull();
    // A spell front wears the transform front, a land front the land front
    // — for every back body (the compare view and the walk-through build
    // the card this way, from the printing's front type).
    for (const back of TRANSFORM_BACKS.filter((b) => dfcLookOf(b) === "bordered")) {
      expect(frontBodyFor(back), back).toBe("m15dfcfront");
      expect(frontBodyFor(back, "creature"), back).toBe("m15dfcfront");
      expect(frontBodyFor(back, "land"), back).toBe("m15dfclandfront");
      // …and a planeswalker front the walker front (TODO 5.13b).
      expect(frontBodyFor(back, "planeswalker"), back).toBe("m15pwdfcfront");
    }
    // …and a modal back with the modal fronts (5.1b).
    for (const back of MODAL_BACKS.filter((b) => dfcLookOf(b) === "bordered")) {
      expect(frontBodyFor(back), back).toBe("m15mdfcfront");
      expect(frontBodyFor(back, "creature"), back).toBe("m15mdfcfront");
      expect(frontBodyFor(back, "land"), back).toBe("m15mdfclandfront");
      // A walker front face wears the modal walker front (TODO 5.13c).
      expect(frontBodyFor(back, "planeswalker"), back).toBe("m15pwmdfcfront");
    }
    // A borderless back (TODO 5.7) pairs with the borderless front of its
    // layout — its look's one front, whatever the front's type (no
    // borderless land front exists).
    for (const [back, front] of [
      ["m15borderlessdfcback", "m15borderlessdfcfront"],
      ["m15borderlessmdfcback", "m15borderlessmdfcfront"],
    ] as const) {
      expect(frontBodyFor(back), back).toBe(front);
      expect(frontBodyFor(back, "creature"), back).toBe(front);
      expect(frontBodyFor(back, "land"), back).toBe(front);
    }
  });

  it("the look (TODO 5.7): a borderless front's back is borderless — the spell faces and today's arrows only; the bordered table is unchanged", () => {
    for (const template of FRAME_TEMPLATE_VALUES) {
      const borderless = ["m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback"].includes(template);
      expect(dfcLookOf(template), template).toBe(borderless ? "borderless" : "bordered");
    }
    for (const faceType of ["creature", "artifact", "enchantment", "instant", "sorcery"]) {
      expect(bodyFor("transform", "front", faceType, "arrows", "borderless"), faceType).toBe("m15borderlessdfcfront");
      expect(bodyFor("transform", "back", faceType, "arrows", "borderless"), faceType).toBe("m15borderlessdfcback");
      for (const family of DFC_ICON_FAMILY_VALUES.filter((f) => f !== "arrows")) {
        expect(bodyFor("transform", "back", faceType, family, "borderless"), `${faceType} ${family}`).toBeNull();
      }
      expect(bodyFor("modal", "front", faceType, "arrows", "borderless"), faceType).toBe("m15borderlessmdfcfront");
      expect(bodyFor("modal", "back", faceType, "arrows", "borderless"), faceType).toBe("m15borderlessmdfcback");
      // The default look is the bordered table, as before.
      expect(bodyFor("transform", "front", faceType), faceType).toBe("m15dfcfront");
    }
    for (const role of ["front", "back"] as const) {
      expect(bodyFor("transform", role, "land", "arrows", "borderless"), role).toBeNull();
      expect(bodyFor("modal", role, "land", "arrows", "borderless"), role).toBeNull();
    }
    expect(transformBackBodyFor("arrows", "creature", "borderless")).toBe("m15borderlessdfcback");
    expect(dfcIconFamilyForBackBody("m15borderlessdfcback")).toBe("arrows");
    for (const t of ["m15borderlessdfcfront", "m15borderlessdfcback", "m15borderlessmdfcfront", "m15borderlessmdfcback"]) {
      expect(isDeclaredDfcBody(t), t).toBe(true);
    }
  });

  it("the face vocabulary: two faces, Scryfall's indexes, a URL value parsed strictly", () => {
    expect([...CARD_FACE_VALUES]).toEqual(["front", "back"]);
    expect(scryfallFaceIndex("front")).toBe(0);
    expect(scryfallFaceIndex("back")).toBe(1);
    expect(parseCardFace("back")).toBe("back");
    expect(parseCardFace("front")).toBe("front");
    expect(parseCardFace(["back", "front"])).toBe("back");
    for (const bad of ["Back", "BACK", "1", "", null, undefined, []]) {
      expect(parseCardFace(bad as never), String(bad)).toBeNull();
      expect(isCardFace(bad), String(bad)).toBe(false);
    }
  });
});

describe("code-owned", () => {
  it("the admin override schema refuses a `dfc` declaration (like overlays and the pair masters)", () => {
    const base = frameProfileOverrideSchema.safeParse({});
    expect(base.success).toBe(true);
    const crafted = frameProfileOverrideSchema.safeParse({ dfc: { layout: "transform", role: "front", well: "left" } });
    expect(crafted.success).toBe(false);
  });
});
