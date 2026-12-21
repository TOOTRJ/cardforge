import { describe, expect, it } from "vitest";
import {
  BASIC_ONLY_FRAME_REASON,
  CARD_KIND_VALUES,
  KIND_DEFS,
  framesForKind,
  baseFrameFor,
  basicLandSeedForColorKey,
  isSeedableLandIdentity,
  isSingleBasicLand,
  kindFromCard,
  landIdentityHasBasicSeed,
  planKindChange,
  shouldClearBasicSeedForTitle,
  templateIsBasicOnly,
  templateRefusesKind,
  templateSupportsKind,
  toBasicLandIdentity,
  toNonbasicLandIdentity,
  withArtifactWord,
  withoutArtifactWord,
  borrowedFrameFits,
  borrowedTypeWord,
  isBorrowedVariation,
  typeLineHasWord,
  withTypeWord,
  withoutTypeWord,
  type CardKind,
} from "@/lib/creator/card-kinds";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import {
  FRAME_SET_ERA,
  FRAME_SET_LABELS,
  FRAME_TEMPLATE_LABELS,
  FRAME_TEMPLATE_SET,
  FRAME_TEMPLATE_VALUES,
  isPremiumFrameTemplate,
} from "@/types/card";
import { normalizeColorSelection } from "@/lib/creator/card-fields";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { showsPowerToughness } from "@/lib/cards/card-display";

const NO_VERIFIED: ReadonlySet<string> = new Set();

describe("kindFromCard", () => {
  it("derives the kind from the template for layout kinds (template wins)", () => {
    expect(kindFromCard("enchantment", "saga")).toBe("saga");
    expect(kindFromCard("creature", "adventure")).toBe("adventure");
    expect(kindFromCard("instant", "split")).toBe("split");
    expect(kindFromCard("sorcery", "aftermath")).toBe("aftermath");
    expect(kindFromCard("creature", "flip")).toBe("flip");
    // Even a mismatched stored card_type can't shake the template's kind.
    expect(kindFromCard("creature", "saga")).toBe("saga");
  });

  it("derives the kind from card_type for standards, skins, and showcase", () => {
    expect(kindFromCard("creature", "m15")).toBe("creature");
    expect(kindFromCard("planeswalker", "m15pw")).toBe("planeswalker");
    expect(kindFromCard("creature", "m15snow")).toBe("creature");
    expect(kindFromCard("instant", "m15devoid")).toBe("instant");
    expect(kindFromCard("creature", "lotr")).toBe("creature");
    expect(kindFromCard("land", "alphaland")).toBe("land");
  });

  it("maps the legacy 'spell' card_type to sorcery without needing a template", () => {
    expect(kindFromCard("spell", "m15")).toBe("sorcery");
    expect(kindFromCard("spell", undefined)).toBe("sorcery");
  });

  it("defaults to creature for empty type + unknown/retired templates", () => {
    expect(kindFromCard("", undefined)).toBe("creature");
    expect(kindFromCard(null, "regular")).toBe("creature");
  });

  it("round-trips every kind through planKindChange's patch", () => {
    for (const kind of CARD_KIND_VALUES) {
      const plan = planKindChange(kind, { cardType: "creature", template: "m15" });
      expect(kindFromCard(plan.patch.card_type, plan.patch.template)).toBe(kind);
    }
  });
});

describe("framesForKind", () => {
  it("yields at least one frame for every kind, even with nothing verified", () => {
    for (const kind of CARD_KIND_VALUES) {
      expect(framesForKind(kind, NO_VERIFIED).length, kind).toBeGreaterThan(0);
    }
  });

  it("never leaks an era that lacks the kind (no classic/retro/modern planeswalker)", () => {
    for (const kind of ["planeswalker", "battle"] as CardKind[]) {
      const eras = framesForKind(kind, NO_VERIFIED).map((f) => f.era);
      expect(eras).not.toContain("classic");
      expect(eras).not.toContain("retro");
      expect(eras).not.toContain("modern");
    }
    // Tokens exist in m15 only: no old-border token frame (the Alpha token
    // was retired, TODO 4.54; the 1997 / 2003 ones are 4.43).
    const tokenEras = framesForKind("token", NO_VERIFIED).map((f) => f.era);
    expect(tokenEras).not.toContain("classic");
    expect(tokenEras).toContain("m15");
    expect(tokenEras).not.toContain("retro");
    expect(tokenEras).not.toContain("modern");
  });

  it("gives layout kinds exactly their template family, nothing else", () => {
    // (…and the double-faced saga front, TODO 5.5 (b): a saga with a back.)
    // (…and the saga creature, TODO 4.5d: a saga whose words say Creature.)
    // (…and the textured saga, TODO 4.5d: the saga frame's Variations skin.)
    // (…and the Modern Horizons 2 sketch saga, TODO 4.67 follow-up: its
    // second skin.)
    expect(framesForKind("saga", NO_VERIFIED).map((f) => f.template)).toEqual([
      "saga",
      "saganyx",
      "mh2sketchsaga",
      "sagadfcfront",
      "sagacreature",
    ]);
    // (…and the split frame's fuse dress, TODO 4.7's fuse: its one skin.)
    expect(framesForKind("split", NO_VERIFIED).map((f) => f.template)).toEqual([
      "split",
      "fuse",
    ]);
    // No skins, no showcase for layout kinds.
    for (const f of framesForKind("adventure", NO_VERIFIED)) {
      expect(f.group).toBe("layout");
    }
  });

  it("brings each era standard exactly its own skin variants", () => {
    const skinsFor = (kind: CardKind) =>
      framesForKind(kind, NO_VERIFIED)
        .filter((f) => f.group === "skin")
        .map((f) => f.template);
    // A creature also borrows the M15 artifact frame (TODO 1.7), its
    // borderless dress (4.32) and its Universes Beyond dress (4.25). Each
    // standard's Universes Beyond frame (4.25) is the last of its skins.
    // (The eras come in order, each standard with its own skins: the 1997
    // frame's reprint look, TODO 4.10e, is Retro (1997)'s, before M15's —
    // and the futureshifted textless body, TODO 4.15c, Future Sight's.)
    expect(skinsFor("creature")).toEqual([
      "retroreprint",
      "futuretextless",
      // …and the futureshifted frame's 2024 redrawing (TODO 4.15d).
      "futurereprint",
      "m15snow",
      "m15devoid",
      "m15borderless",
      // …and its light box (TODO 4.37), beside it.
      "m15borderlesslight",
      "m15ub",
      // …and the mutate frame (TODO 4.7's mutate), the creature kind's own
      // skin of m15 — after m15's own skins, as the Enchantment kind's Nyx.
      "m15mutate",
      "m15artifact",
      "m15borderlessartifact",
      // …and the Nyx dress (TODO 4.7), an Enchantment Creature's frame.
      "m15nyx",
      "m15ubartifact",
      // …and the M15 treatments (the picker's groups, 2026-10-13): extended
      // art and the textless frame, variations of the kind's M15 standard
      // since they left the showcase group — last, after the kind's own.
      "extendedart",
      // …and extended art's Universes Beyond dress (TODO 4.25), in template order.
      "extendedartub",
      // …and its Nyx dress (TODO 4.72: an Enchantment Creature borrows it)
      // and its snow dress.
      "extendedartnyx",
      "extendedartsnow",
      "m15textless",
      // …and the borderless textless frame (TODO 4.37), beside it.
      "m15borderlesstextless",
      // …and the source-material frame (TODO 4.36), the Full Art set's last.
      "sourcematerial",
    ]);
    for (const kind of ["instant", "sorcery"] as CardKind[]) {
      expect(skinsFor(kind)).toEqual(["retroreprint", "futuretextless", "futurereprint", "m15snow", "m15devoid", "m15borderless", "m15borderlesslight", "m15ub", "extendedart", "extendedartub", "extendedartsnow", "m15textless", "m15borderlesstextless", "sourcematerial"]);
    }
    // The Nyx dress is the Enchantment kind's own skin of m15 — never an
    // instant's or a sorcery's, whose standard is m15 too.
    // (…after m15's own skins, the Universes Beyond frame among them.)
    expect(skinsFor("enchantment")).toEqual([
      "retroreprint", "futuretextless", "futurereprint",
      "m15snow", "m15devoid", "m15borderless", "m15borderlesslight", "m15ub", "m15nyx",
      // …and the Class and Case frames (TODO 4.5e), the kind's subtype dresses,
      // each beside its textured look (PR 3).
      "class", "classnyx", "case", "casenyx",
      "extendedart", "extendedartub", "extendedartnyx", "extendedartsnow", "m15textless", "m15borderlesstextless", "sourcematerial",
    ]);
    // …and the Vehicle frame (TODO 4.5c), a subtype dress of the artifact frame.
    // …and the station frame (TODO 4.27a), a Spacecraft's, and the
    // Universes Beyond artifact frame (4.25); an Enchantment Artifact
    // borrows the Nyx dress.
    // …and the Spacecraft's borderless and extended-art dresses (4.27a step
    // 2), after the station frame (the extended-art one a treatment, in
    // template order). …and the Universes Beyond Vehicle (4.25 follow-up),
    // after the Universes Beyond artifact frame. …and its extended-art dress
    // (a 4.25 follow-up), a treatment, in template order.
    expect(skinsFor("artifact")).toEqual([
      "retroreprint", "futuretextless", "futurereprint",
      "m15borderlessartifact", "m15vehicle", "m15station", "m15borderlessstation", "m15ubartifact", "m15ubvehicle", "m15nyx", "extendedart", "extendedartstation", "extendedartub", "extendedartubvehicle", "extendedartvehicle", "extendedartnyx", "m15textless", "m15borderlesstextless", "sourcematerial",
    ]);
    // The land's borderless dress (4.34) — and the station frame (TODO
    // 4.27a), a Planet's — and the Universes Beyond land frame (4.25).
    // …and the land's M15 treatments: the full-art basics and the textless
    // land join extended art and the textless frame.
    expect(skinsFor("land")).toEqual([
      // (…the 1997 land frame's reprint look, TODO 4.10e, first: Retro's era —
      // then the futureshifted land's 2024 redrawing, TODO 4.15d.)
      "retrolandreprint",
      "futurelandreprint",
      "m15snowland", "m15borderlessland", "m15stationland", "m15ubland",
      // …and extended art's Universes Beyond land dress (TODO 4.25).
      "extendedartland", "extendedartubland", "m15fullartland", "fullartland",
      // …and the older full-art basic designs (TODO 4.40 / 4.41), and the
      // Universes Beyond one (TODO 4.25 / 4.39).
      "m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb", "m15fullartlandub",
      "m15textless", "m15textlessland",
      // …and the source-material frame (TODO 4.36), every kind it dresses.
      "sourcematerial",
    ]);
    // The artifact dress, 4.49 (b)'s text-box variations and 4.48 / 4.50's
    // full-art heights (the artifact ones are type-word dresses: the pickers
    // hide them, isTypeWordDress).
    expect(skinsFor("token")).toEqual([
      "m15tokenartifact", "m15tokentext", "m15tokenartifacttext",
      // …and the arch's tall box (TODO 4.55).
      "m15tokentall", "m15tokenartifacttall",
      "m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall",
      // …and their Nyx dress (TODO 4.51): an Enchantment token's.
      "m20tokennyx", "m20tokennyxtext", "m20tokennyxtall", "m20tokenartifactnyx", "m20tokenartifactnyxtext", "m20tokenartifactnyxtall",
      "extendedart", "m15textless",
    ]);
    // The bordered walker's tall box (TODO 4.7's tall walker) and 4.33's
    // borderless planeswalkers; each tall one is a row dress (the pickers
    // hide it, isRowDress). …and the extended-art walker (TODO 4.5b b2), an
    // M15 treatment like extended art: a Variations pick of its own.
    expect(skinsFor("planeswalker")).toEqual(["m15pwtall", "m15borderlesspw", "m15borderlesspwtall", "extendedartpw"]);
    // A standard with its own geometry and no skin set stays bare.
    expect(skinsFor("battle")).toEqual([]);
  });

  it("appends showcase treatments for every standard kind", () => {
    const groups = framesForKind("creature", NO_VERIFIED).map((f) => f.group);
    expect(groups).toContain("showcase");
    const eras = framesForKind("land", NO_VERIFIED).map((f) => f.era);
    expect(eras).toContain("showcase");
  });

  it("gates every combo on verification — nothing is grandfathered", () => {
    // With nothing verified, EVERY frame tile is gated.
    for (const f of framesForKind("creature", NO_VERIFIED)) {
      expect(f.availableColorKeys).toEqual([]);
    }

    // Publishing a combo makes exactly that color available.
    const oneCombo = new Set([frameComboKey("saga", "g")]);
    const saga = framesForKind("saga", oneCombo)[0];
    expect(saga.availableColorKeys).toEqual(["g"]);
    const m15 = framesForKind(
      "creature",
      new Set([frameComboKey("m15", "w")]),
    ).find((f) => f.template === "m15");
    expect(m15?.availableColorKeys).toEqual(["w"]);
  });
});

describe("planKindChange", () => {
  it("remaps within the current era when it has an equivalent frame", () => {
    expect(
      planKindChange("planeswalker", { cardType: "creature", template: "m15" }),
    ).toEqual({
      action: "apply",
      patch: { card_type: "planeswalker", template: "m15pw" },
    });
    expect(
      planKindChange("land", { cardType: "creature", template: "retro" }),
    ).toEqual({
      action: "apply",
      patch: { card_type: "land", template: "retroland" },
    });
  });

  it("asks before leaving an era that lacks the kind — never a silent fallback", () => {
    const plan = planKindChange("planeswalker", {
      cardType: "creature",
      template: "agclassic",
    });
    expect(plan.action).toBe("confirm");
    if (plan.action === "confirm") {
      expect(plan.reason).toBe("era-lacks-kind");
      expect(plan.message).toContain("Classic");
      expect(plan.patch).toEqual({
        card_type: "planeswalker",
        template: "m15pw",
      });
    }

    expect(
      planKindChange("battle", { cardType: "creature", template: "retro" })
        .action,
    ).toBe("confirm");
    expect(
      planKindChange("token", { cardType: "creature", template: "modern" })
        .action,
    ).toBe("confirm");
    // Showcase frames have no type mapping — any standard-kind change asks.
    expect(
      planKindChange("land", { cardType: "creature", template: "lotr" }).action,
    ).toBe("confirm");
  });

  it("applies layout kinds deterministically and force-enables the inline second face", () => {
    for (const kind of ["adventure", "split", "aftermath", "flip"] as CardKind[]) {
      const plan = planKindChange(kind, {
        cardType: "creature",
        template: "agclassic",
      });
      expect(plan.action).toBe("apply");
      expect(plan.patch.template).toBe(KIND_DEFS[kind].layoutTemplates?.[0]);
      expect(plan.patch.has_back_face).toBe(true);
    }
    // Saga is a layout kind but its face is single — no forced back face.
    const saga = planKindChange("saga", {
      cardType: "creature",
      template: "m15",
    });
    expect(saga.action).toBe("apply");
    expect(saga.patch).toEqual({ card_type: "enchantment", template: "saga" });
  });

  it("tolerates legacy/unknown current templates by normalizing to the default frame", () => {
    const plan = planKindChange("land", {
      cardType: "creature",
      template: "regular",
    });
    expect(plan).toEqual({
      action: "apply",
      patch: { card_type: "land", template: "m15land" },
    });
  });
});

describe("basic-land auto-identity", () => {
  it("seeds the basic matching the frame color, none for multicolor", () => {
    // Wastes is "Basic Land" with NO land type in the rules.
    expect(basicLandSeedForColorKey("c")).toEqual({
      title: "Wastes",
      supertype: "Basic",
      subtypes_text: "",
    });
    expect(basicLandSeedForColorKey("g")).toEqual({
      title: "Forest",
      supertype: "Basic",
      subtypes_text: "Forest",
    });
    expect(basicLandSeedForColorKey("g")?.title).toBe("Forest");
    expect(basicLandSeedForColorKey("m")).toBeNull();
    expect(basicLandSeedForColorKey("nope")).toBeNull();
  });

  it("treats empty or exactly-seeded identities as rewritable, user text as owned", () => {
    expect(
      isSeedableLandIdentity({ title: "", supertype: "", subtypes_text: "" }),
    ).toBe(true);
    expect(
      isSeedableLandIdentity({
        title: "Forest",
        supertype: "Basic",
        subtypes_text: "Forest",
      }),
    ).toBe(true);
    // A renamed card is user-owned even with the seeded subtype intact.
    expect(
      isSeedableLandIdentity({
        title: "Mystic Grove",
        supertype: "Basic",
        subtypes_text: "Forest",
      }),
    ).toBe(false);
    // Mixed seed (title from one basic, subtype from another) is user-owned.
    expect(
      isSeedableLandIdentity({
        title: "Forest",
        supertype: "Basic",
        subtypes_text: "Island",
      }),
    ).toBe(false);
    expect(
      isSeedableLandIdentity({
        title: "Forest",
        supertype: "",
        subtypes_text: "Forest",
      }),
    ).toBe(false);
    // The Wastes seed (no subtype) and a legacy Wastes draft are both seeds.
    expect(
      isSeedableLandIdentity({ title: "Wastes", supertype: "Basic", subtypes_text: "" }),
    ).toBe(true);
    expect(
      isSeedableLandIdentity({ title: "Wastes", supertype: "Basic", subtypes_text: "Wastes" }),
    ).toBe(true);
  });

  it("REGRESSION 2026-09-14: renaming a seeded basic drops the seed so the text box appears", () => {
    const renamed = { title: "Command Tower", supertype: "Basic", subtypes_text: "Plains" };
    expect(landIdentityHasBasicSeed(renamed)).toBe(true);
    expect(shouldClearBasicSeedForTitle(renamed)).toBe(true);
    expect(toNonbasicLandIdentity(renamed)).toEqual({
      title: "Command Tower",
      supertype: "",
      subtypes_text: "",
    });
    // A basic's own name keeps the seed; an empty title changes nothing yet.
    expect(shouldClearBasicSeedForTitle({ title: "Forest", supertype: "Basic", subtypes_text: "Forest" })).toBe(false);
    expect(shouldClearBasicSeedForTitle({ title: "Snow-Covered Forest", supertype: "Basic", subtypes_text: "Forest" })).toBe(false);
    expect(shouldClearBasicSeedForTitle({ title: "", supertype: "Basic", subtypes_text: "Forest" })).toBe(false);
    // User-typed identity is never a seed residue.
    expect(landIdentityHasBasicSeed({ title: "Breeding Pool", supertype: "Basic", subtypes_text: "Forest, Island" })).toBe(false);
    expect(landIdentityHasBasicSeed({ title: "X", supertype: "Legendary", subtypes_text: "Forest" })).toBe(false);
  });

  it("toNonbasic keeps user-typed subtypes and other supertypes; toBasic adds Basic + the color's type", () => {
    expect(
      toNonbasicLandIdentity({ title: "X", supertype: "Legendary Basic", subtypes_text: "Forest, Island" }),
    ).toEqual({ title: "X", supertype: "Legendary", subtypes_text: "Forest, Island" });
    expect(
      toBasicLandIdentity({ title: "Elven Grove", supertype: "", subtypes_text: "" }, "g"),
    ).toEqual({ title: "Elven Grove", supertype: "Basic", subtypes_text: "Forest" });
    expect(
      toBasicLandIdentity({ title: "X", supertype: "Legendary", subtypes_text: "Elf" }, "r"),
    ).toEqual({ title: "X", supertype: "Basic Legendary", subtypes_text: "Mountain, Elf" });
    // Already has a basic type: no duplicate; Wastes adds no subtype.
    expect(
      toBasicLandIdentity({ title: "X", supertype: "", subtypes_text: "Island" }, "g"),
    ).toEqual({ title: "X", supertype: "Basic", subtypes_text: "Island" });
    expect(
      toBasicLandIdentity({ title: "Wastes", supertype: "", subtypes_text: "" }, "c"),
    ).toEqual({ title: "Wastes", supertype: "Basic", subtypes_text: "" });
    expect(toBasicLandIdentity({ title: "X", supertype: "", subtypes_text: "" }, "m")).toBeNull();
  });
});

describe("normalizeColorSelection", () => {
  it("collapses 2+ real colors to multicolor, passes singles through", () => {
    expect(normalizeColorSelection(["white", "blue"])).toEqual(["multicolor"]);
    expect(normalizeColorSelection(["red"])).toEqual(["red"]);
    expect(normalizeColorSelection(["multicolor"])).toEqual(["multicolor"]);
    expect(normalizeColorSelection(["colorless"])).toEqual(["colorless"]);
    expect(normalizeColorSelection([])).toEqual([]);
    // A real color beside colorless keeps the real color.
    expect(normalizeColorSelection(["colorless", "green"])).toEqual(["green"]);
    // Duplicates don't fake a multicolor.
    expect(normalizeColorSelection(["red", "red"])).toEqual(["red"]);
  });

  it("keeps exactly two real colors as the card's pair on a frame that draws the two-colour frame (TODO 4.6b)", () => {
    const keepPair = { keepPair: true };
    // Printed order, whatever order they came in; the AI's multicolor token dropped.
    expect(normalizeColorSelection(["blue", "white"], keepPair)).toEqual(["white", "blue"]);
    expect(normalizeColorSelection(["blue", "white", "multicolor"], keepPair)).toEqual(["white", "blue"]);
    expect(normalizeColorSelection(["green", "red"], keepPair)).toEqual(["red", "green"]);
    // Three colours stay one gold multicolor; singles pass through.
    expect(normalizeColorSelection(["white", "blue", "black"], keepPair)).toEqual(["multicolor"]);
    expect(normalizeColorSelection(["multicolor"], keepPair)).toEqual(["multicolor"]);
    expect(normalizeColorSelection(["red"], keepPair)).toEqual(["red"]);
    // Elsewhere a pair is the gold multicolor, as before.
    expect(normalizeColorSelection(["blue", "white"], { keepPair: false })).toEqual(["multicolor"]);
  });
});

describe("baseFrameFor", () => {
  it("maps skins to their base and showcase to the kind's M15 standard", () => {
    expect(baseFrameFor("creature", "m15snow")).toBe("m15");
    expect(baseFrameFor("creature", "m15devoid")).toBe("m15");
    expect(baseFrameFor("land", "m15snowland")).toBe("m15land");
    expect(baseFrameFor("token", "m15tokenartifact")).toBe("m15token");
    expect(baseFrameFor("creature", "lotr")).toBe("m15");
    expect(baseFrameFor("land", "avatar")).toBe("m15land");
    // Standards and layouts are their own base.
    expect(baseFrameFor("creature", "retro")).toBe("retro");
    expect(baseFrameFor("creature", "m15")).toBe("m15");
    expect(baseFrameFor("saga", "saga")).toBe("saga");
    // TODO 1.7: the artifact frame is a creature's variation of m15, but an
    // artifact's own standard.
    expect(baseFrameFor("creature", "m15artifact")).toBe("m15");
    expect(baseFrameFor("artifact", "m15artifact")).toBe("m15artifact");
  });
});

describe("templateSupportsKind", () => {
  it("answers from the kind's full gallery, ignoring verification", () => {
    expect(templateSupportsKind("saga", "saga")).toBe(true);
    expect(templateSupportsKind("saga", "creature")).toBe(false);
    expect(templateSupportsKind("m15pw", "planeswalker")).toBe(true);
    expect(templateSupportsKind("m15", "planeswalker")).toBe(false);
    expect(templateSupportsKind("m15artifact", "artifact")).toBe(true);
    // An Artifact Creature is a creature on the artifact frame (TODO 1.7);
    // no other kind borrows it.
    expect(templateSupportsKind("m15artifact", "creature")).toBe(true);
    // …with its P/T box: the artifact frame is M15's geometry with its own
    // P/T plates, and the renderers show P/T for the creature card type.
    expect(getFrameProfile("m15artifact").pt?.plateAssetPathTemplate).toBe(
      "/frames/m15artifact/pt/{color}.png",
    );
    expect(showsPowerToughness("creature")).toBe(true);
    for (const kind of ["instant", "sorcery", "enchantment", "land", "token", "planeswalker"] as const) {
      expect(templateSupportsKind("m15artifact", kind)).toBe(false);
    }
    // Skins ride with their base kind; showcase dresses any standard kind.
    expect(templateSupportsKind("m15snow", "creature")).toBe(true);
    expect(templateSupportsKind("lotr", "instant")).toBe(true);
    // Type-restricted showcase treatments stay restricted — but a creature
    // borrows Nyx for an Enchantment Creature (owner decision A3), with
    // M15's P/T plate (NYX is the M15 profile).
    expect(templateSupportsKind("nyx", "creature")).toBe(true);
    expect(getFrameProfile("nyx").pt?.plateAssetPathTemplate).toBe("/frames/m15/pt/{color}.png");
    expect(templateSupportsKind("nyx", "enchantment")).toBe(true);
    for (const kind of ["instant", "sorcery", "artifact", "land", "token", "planeswalker", "battle"] as const) {
      expect(templateSupportsKind("nyx", kind), kind).toBe(false);
    }
    expect(templateSupportsKind("fullartland", "land")).toBe(true);
    expect(templateSupportsKind("fullartland", "creature")).toBe(false);
  });

  // TODO 0.26: these three profiles have no loyalty slot, no loyaltyRows and
  // no defense shield, so a planeswalker or a battle on them prints no stat.
  it("keeps planeswalkers and battles off the frames with no stat overlay", () => {
    expect(templateSupportsKind("fullart", "planeswalker")).toBe(false);
    expect(templateSupportsKind("m15textless", "battle")).toBe(false);
    for (const template of ["fullart", "m15textless", "extendedart"] as const) {
      expect(templateSupportsKind(template, "planeswalker")).toBe(false);
      expect(templateSupportsKind(template, "battle")).toBe(false);
      // Every other standard kind still gets them — but a land on extended
      // art wears its land dress (TODO 4.7, owner Round 63).
      for (const kind of ["creature", "instant", "sorcery", "artifact", "enchantment", "land", "token"] as const) {
        expect(templateSupportsKind(template, kind), `${template} ${kind}`).toBe(!(template === "extendedart" && kind === "land"));
      }
    }
    for (const kind of CARD_KIND_VALUES) {
      expect(templateSupportsKind("extendedartland", kind), kind).toBe(kind === "land");
    }
    // The planeswalker/battle galleries lose exactly those three.
    const pw = framesForKind("planeswalker", NO_VERIFIED).map((f) => f.template);
    expect(pw).toContain("m15pw");
    expect(pw).not.toContain("fullart");
    expect(pw).not.toContain("m15textless");
    expect(pw).not.toContain("extendedart");
  });
});

describe("templateRefusesKind", () => {
  it("refuses only what a showcase restriction leaves out", () => {
    expect(templateRefusesKind("fullart", "planeswalker")).toBe(true);
    expect(templateRefusesKind("extendedart", "battle")).toBe(true);
    expect(templateRefusesKind("nyx", "artifact")).toBe(true);
    expect(templateRefusesKind("nyx", "creature")).toBe(false);
    expect(templateRefusesKind("fullartland", "creature")).toBe(true);
    expect(templateRefusesKind("fullart", "creature")).toBe(false);
    // TODO 4.5a: the Ring frame prints P/T only — no loyalty, no defense.
    expect(templateRefusesKind("lotr", "planeswalker")).toBe(true);
    expect(templateRefusesKind("lotr", "creature")).toBe(false);
  });

  it("never refuses a border-era frame an off-kind legacy card sits on", () => {
    // templateSupportsKind says no (the gallery offers m15artifact/m15token)…
    expect(templateSupportsKind("m15", "artifact")).toBe(false);
    expect(templateSupportsKind("m15", "token")).toBe(false);
    // …but the server gate must keep those saved cards savable.
    expect(templateRefusesKind("m15", "artifact")).toBe(false);
    expect(templateRefusesKind("m15", "token")).toBe(false);
    expect(templateRefusesKind("saga", "creature")).toBe(false);
  });
});

// TODO 4.5a: eight IP showcases print P/T only — no loyalty shield, no
// ability rows, no defense shield — so a planeswalker on them printed plain
// ability lines and no loyalty, and a battle no defense. They now refuse the
// two kinds (and, like fullart / m15textless / extendedart, every layout kind,
// which they never dressed: 8 × 7 = 56 refusals).
const STAT_LESS_SHOWCASES = [
  "lotr",
  "lotrscroll",
  "avatar",
  "bloomburrow",
  "bloomanime",
  "tarkirdraconic",
  "tarkirghostfire",
  "tarkirdragon",
] as const;

const EVERY_COMBO: ReadonlySet<string> = new Set(
  FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))),
);

const drawsWalker = (template: (typeof FRAME_TEMPLATE_VALUES)[number]) => {
  const profile = getFrameProfile(template);
  return Boolean(profile.loyalty && profile.loyaltyRows);
};
const drawsBattle = (template: (typeof FRAME_TEMPLATE_VALUES)[number]) =>
  Boolean(getFrameProfile(template).defense);

describe("frames with no walker or battle anatomy (TODO 4.5a)", () => {
  it("the eight IP showcases draw neither (the reason they refuse)", () => {
    for (const template of STAT_LESS_SHOWCASES) {
      expect(FRAME_SET_ERA[FRAME_TEMPLATE_SET[template]], template).toBe("showcase");
      expect(drawsWalker(template), template).toBe(false);
      expect(drawsBattle(template), template).toBe(false);
    }
  });

  it("offers a planeswalker only on a frame that draws the loyalty shield and the ability rows, a battle only on one with the defense shield", () => {
    const walkers = framesForKind("planeswalker", EVERY_COMBO).map((f) => f.template);
    const battles = framesForKind("battle", EVERY_COMBO).map((f) => f.template);
    expect(walkers.filter((t) => !drawsWalker(t))).toEqual([]);
    expect(battles.filter((t) => !drawsBattle(t))).toEqual([]);
    expect(walkers).toContain("m15pw");
    expect(battles).toContain("battle");
  });

  it("the server refuses the two kinds on every showcase or borderless frame without the anatomy", () => {
    const treatments = FRAME_TEMPLATE_VALUES.filter(
      (t) => FRAME_SET_ERA[FRAME_TEMPLATE_SET[t]] === "showcase" || FRAME_TEMPLATE_SET[t] === "borderless",
    );
    expect(treatments).toEqual(expect.arrayContaining([...STAT_LESS_SHOWCASES]));
    const leaks = treatments.flatMap((t) => [
      ...(!drawsWalker(t) && !templateRefusesKind(t, "planeswalker") ? [`${t}/planeswalker`] : []),
      ...(!drawsBattle(t) && !templateRefusesKind(t, "battle") ? [`${t}/battle`] : []),
    ]);
    expect(leaks).toEqual([]);
  });

  it("refuses exactly planeswalker, battle, the layout kinds (the two double-faced kinds among them, 5.1a / 5.2; the Prepare and Omen kinds and the Room, 4.27; the Leveler, 4.5e; the Prototype, 4.7) and the emblem and the dungeon (4.86) on the eight — 128 pairs — and keeps every standard kind", () => {
    const refused: string[] = [];
    for (const template of STAT_LESS_SHOWCASES) {
      for (const kind of CARD_KIND_VALUES) {
        // The emblem wears its own frame and nothing else (TODO 6.23) — and
        // so does the dungeon (TODO 4.86).
        const standard =
          KIND_DEFS[kind].layoutTemplates === null &&
          kind !== "planeswalker" &&
          kind !== "battle" &&
          kind !== "emblem" &&
          kind !== "dungeon";
        expect(templateRefusesKind(template, kind), `${template}/${kind}`).toBe(!standard);
        expect(templateSupportsKind(template, kind), `${template}/${kind}`).toBe(standard);
        if (!standard) refused.push(`${template}/${kind}`);
      }
    }
    expect(refused).toHaveLength(128);
  });

  it("drops them from the planeswalker and battle galleries only", () => {
    const walkers = framesForKind("planeswalker", EVERY_COMBO).map((f) => f.template);
    const battles = framesForKind("battle", EVERY_COMBO).map((f) => f.template);
    const creatures = framesForKind("creature", EVERY_COMBO).map((f) => f.template);
    const lands = framesForKind("land", EVERY_COMBO).map((f) => f.template);
    for (const template of STAT_LESS_SHOWCASES) {
      expect(walkers, template).not.toContain(template);
      expect(battles, template).not.toContain(template);
      expect(creatures, template).toContain(template);
      expect(lands, template).toContain(template);
    }
  });
});

describe("basic-only frames", () => {
  const land = (supertype: string, subtypes: string[], title: string, rulesText = "") => ({
    cardType: "land",
    supertype,
    subtypes,
    title,
    rulesText,
  });

  it("flags only the full-art basic land frames", () => {
    expect(templateIsBasicOnly("fullartland")).toBe(true);
    expect(templateIsBasicOnly("m15fullartland")).toBe(true);
    for (const template of ["m15land", "m15textlessland", "expeditionland", "fullart", "m15"] as const) {
      expect(templateIsBasicOnly(template)).toBe(false);
    }
    expect(BASIC_ONLY_FRAME_REASON).toBe("Full-art basic frames are for basic lands");
  });

  it("recognises one basic land, Wastes and snow basics included", () => {
    expect(isSingleBasicLand(land("Basic", ["Plains"], "Plains"))).toBe(true);
    expect(isSingleBasicLand(land("Basic Snow", ["Island"], "Snow-Covered Island"))).toBe(true);
    expect(isSingleBasicLand(land("Basic", [], "Wastes"))).toBe(true);
    // Legacy/AI shape the renderers already print as a basic.
    expect(isSingleBasicLand(land("", ["Forest"], "Forest"))).toBe(true);
  });

  it("keeps nonbasics and dual-typed lands out", () => {
    // Hallowed Fountain — the shockland from the full-art research bake C.
    expect(
      isSingleBasicLand(
        land("", ["Plains", "Island"], "Hallowed Fountain", "({T}: Add {W} or {U}.)"),
      ),
    ).toBe(false);
    // A dual with no rules text still isn't one basic (3b.4)…
    expect(isSingleBasicLand(land("", ["Plains", "Island"], "Tundra"))).toBe(false);
    // …nor is a Basic supertype carrying two basic types.
    expect(isSingleBasicLand(land("Basic", ["Plains", "Island"], "Plains"))).toBe(false);
    expect(isSingleBasicLand(land("", [], "Command Tower", "{T}: Add one mana."))).toBe(false);
    expect(isSingleBasicLand({ ...land("Basic", ["Plains"], "Plains"), cardType: "creature" })).toBe(false);
  });
});

// TODO 1.7: picking the Artifact variation on a creature makes it an
// Artifact Creature (the Card step writes the word), and leaving it undoes it.
describe("withArtifactWord / withoutArtifactWord", () => {
  it("adds Artifact after the other supertype words, once", () => {
    expect(withArtifactWord("")).toBe("Artifact");
    expect(withArtifactWord(undefined)).toBe("Artifact");
    expect(withArtifactWord("Legendary")).toBe("Legendary Artifact");
    expect(withArtifactWord("Legendary  Snow")).toBe("Legendary Snow Artifact");
    expect(withArtifactWord("Legendary Artifact")).toBe("Legendary Artifact");
    expect(withArtifactWord("artifact")).toBe("artifact");
  });

  it("takes out only the Artifact word", () => {
    expect(withoutArtifactWord("Legendary Artifact")).toBe("Legendary");
    expect(withoutArtifactWord("Artifact")).toBe("");
    expect(withoutArtifactWord("Snow Artifact")).toBe("Snow");
    expect(withoutArtifactWord("Legendary")).toBe("Legendary");
    expect(withoutArtifactWord(null)).toBe("");
  });

  it("does the same for the Enchantment word Nyx dresses (A3)", () => {
    expect(withTypeWord("Legendary", "Enchantment")).toBe("Legendary Enchantment");
    expect(withTypeWord("Legendary Enchantment", "Enchantment")).toBe("Legendary Enchantment");
    expect(withoutTypeWord("Legendary Artifact Enchantment", "Enchantment")).toBe("Legendary Artifact");
    expect(withoutTypeWord("Legendary Artifact", "Enchantment")).toBe("Legendary Artifact");
  });
});

// Owner decision A3 (2026-09-29): a creature borrows the Nyx showcase the
// way it borrows the artifact frame (1.7) — for an Enchantment Creature
// (the Theros Beyond Death constellation gods).
describe("borrowed frames and their type words", () => {
  it("offers Nyx to the creature gallery as a showcase treatment, borrowed", () => {
    const nyx = framesForKind("creature", NO_VERIFIED).find((f) => f.template === "nyx");
    expect(nyx?.group).toBe("showcase");
    expect(isBorrowedVariation("creature", "nyx")).toBe(true);
    // The Enchantment kind's own showcase, never borrowed there.
    expect(isBorrowedVariation("enchantment", "nyx")).toBe(false);
    // A showcase maps to the kind's M15 standard.
    expect(baseFrameFor("creature", "nyx")).toBe("m15");
  });

  it("names the word each borrowed frame dresses the card as", () => {
    expect(borrowedTypeWord("creature", "m15artifact")).toBe("Artifact");
    expect(borrowedTypeWord("creature", "m15borderlessartifact")).toBe("Artifact");
    expect(borrowedTypeWord("creature", "nyx")).toBe("Enchantment");
    expect(borrowedTypeWord("artifact", "m15artifact")).toBeNull();
    expect(borrowedTypeWord("enchantment", "nyx")).toBeNull();
    expect(borrowedTypeWord("creature", "lotr")).toBeNull();
  });

  it("fits a borrowed frame only to a card whose type line says its word", () => {
    const god = { cardType: "creature", supertype: "Legendary Enchantment" };
    const elves = { cardType: "creature", supertype: "" };
    const golem = { cardType: "creature", supertype: "Artifact" };
    expect(borrowedFrameFits("creature", "nyx", god)).toBe(true);
    expect(borrowedFrameFits("creature", "nyx", elves)).toBe(false);
    expect(borrowedFrameFits("creature", "nyx", golem)).toBe(false);
    expect(borrowedFrameFits("creature", "m15artifact", golem)).toBe(true);
    expect(borrowedFrameFits("creature", "m15artifact", god)).toBe(false);
    // A frame the kind doesn't borrow always fits as far as borrowing goes.
    expect(borrowedFrameFits("creature", "m15", elves)).toBe(true);
    expect(borrowedFrameFits("enchantment", "nyx", { cardType: "enchantment" })).toBe(true);
    // The card type itself counts as the word.
    expect(typeLineHasWord({ cardType: "enchantment" }, "Enchantment")).toBe(true);
    expect(typeLineHasWord({ cardType: "creature", supertype: "enchantment" }, "Enchantment")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Frames plan 4.32 (the borderless M15 frame) and 4.39 (full-art basics).
// ---------------------------------------------------------------------------

describe("the borderless M15 frame (4.32)", () => {
  const all = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));

  it("is a skin of the M15 standard (and of the M15 artifact frame), in its own M15-era Borderless set", () => {
    expect(FRAME_TEMPLATE_SET.m15borderless).toBe("borderless");
    expect(FRAME_TEMPLATE_SET.m15borderlessartifact).toBe("borderless");
    expect(FRAME_SET_LABELS.borderless).toBe("Borderless");
    expect(FRAME_SET_ERA.borderless).toBe("m15");
    expect(baseFrameFor("creature", "m15borderless")).toBe("m15");
    expect(baseFrameFor("instant", "m15borderless")).toBe("m15");
    expect(baseFrameFor("artifact", "m15borderlessartifact")).toBe("m15artifact");
    // An Artifact Creature borrows the artifact dress under its own M15
    // standard, like m15artifact (1.7).
    expect(baseFrameFor("creature", "m15borderlessartifact")).toBe("m15");
    const creature = framesForKind("creature", all).filter((f) => f.group === "skin").map((f) => f.template);
    expect(creature).toContain("m15borderless");
    // Offered once, never also as a showcase treatment.
    for (const kind of CARD_KIND_VALUES) {
      const templates = framesForKind(kind, all).map((f) => f.template);
      expect(new Set(templates).size, kind).toBe(templates.length);
    }
  });

  it("dresses creature, instant, sorcery, enchantment and artifact only", () => {
    const allowed: CardKind[] = ["creature", "instant", "sorcery", "enchantment"];
    for (const kind of CARD_KIND_VALUES) {
      expect(templateSupportsKind("m15borderless", kind), kind).toBe(allowed.includes(kind));
    }
    expect(templateSupportsKind("m15borderlessartifact", "artifact")).toBe(true);
    expect(templateSupportsKind("m15borderlessartifact", "creature")).toBe(true);
    // The server refuses every other kind (CC's pack has no planeswalker,
    // land, token or battle frame — 4.33 / 4.34 / 4.37) and lets a
    // coloured artifact keep the colour frame.
    for (const kind of ["planeswalker", "land", "token", "battle", "saga", "adventure"] as CardKind[]) {
      expect(templateRefusesKind("m15borderless", kind), kind).toBe(true);
      expect(templateRefusesKind("m15borderlessartifact", kind), kind).toBe(true);
    }
    for (const kind of [...allowed, "artifact"] as CardKind[]) {
      expect(templateRefusesKind("m15borderless", kind), kind).toBe(false);
    }
    expect(templateRefusesKind("m15borderlessartifact", "instant")).toBe(true);
    // …but an Artifact Creature keeps the artifact dress it borrows.
    expect(templateRefusesKind("m15borderlessartifact", "creature")).toBe(false);
    expect(templateRefusesKind("m15borderlessartifact", "artifact")).toBe(false);
  });

  it("a kind change keeps the M15 era (no prompt), landing on the kind's M15 standard", () => {
    expect(planKindChange("instant", { cardType: "creature", template: "m15borderless" })).toEqual({
      action: "apply",
      patch: { card_type: "instant", template: "m15" },
    });
  });

  it("is never premium: Wizards trade dress stays free", () => {
    for (const template of ["m15borderless", "m15borderlessartifact", "m15fullartland", "fullartland"] as const) {
      expect(isPremiumFrameTemplate(template), template).toBe(false);
    }
  });
});

describe("the borderless land (4.34)", () => {
  const all = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k))));

  it("is a skin of the M15 land frame in the Borderless set, for the Land kind only — basics and nonbasics", () => {
    expect(FRAME_TEMPLATE_SET.m15borderlessland).toBe("borderless");
    expect(FRAME_TEMPLATE_LABELS.m15borderlessland).toBe("Borderless Land");
    expect(baseFrameFor("land", "m15borderlessland")).toBe("m15land");
    for (const kind of CARD_KIND_VALUES) {
      expect(templateSupportsKind("m15borderlessland", kind), kind).toBe(kind === "land");
      expect(templateRefusesKind("m15borderlessland", kind), kind).toBe(kind !== "land");
    }
    // Not basic-only: a nonbasic's rules print on its tinted box (unlike
    // fullartland's bare art, 0.26).
    expect(templateIsBasicOnly("m15borderlessland")).toBe(false);
    const land = framesForKind("land", all).filter((f) => f.group === "skin").map((f) => f.template);
    // (…beside the station frame, TODO 4.27a: a Planet's subtype dress, and
    // the Universes Beyond land frame, 4.25 — and, after them, the land's
    // M15 treatments, 2026-10-13.)
    // (…after Retro (1997)'s own, the land frame's reprint look, TODO 4.10e.)
    // (…and the futureshifted land's 2024 redrawing, TODO 4.15d, Future Sight's.)
    expect(land.slice(0, 2)).toEqual(["retrolandreprint", "futurelandreprint"]);
    expect(land.slice(2, 6)).toEqual(["m15snowland", "m15borderlessland", "m15stationland", "m15ubland"]);
    expect(land.slice(6)).toEqual([
      "extendedartland", "extendedartubland", "m15fullartland", "fullartland",
      "m15fullartlandzen", "m15fullartlandsnc", "m15fullartlandthb", "m15fullartlandub",
      "m15textless", "m15textlessland",
      // …and the source-material frame (TODO 4.36): its nonbasic lands too.
      "sourcematerial",
    ]);
    // Offered to no other kind.
    for (const kind of CARD_KIND_VALUES.filter((k) => k !== "land")) {
      expect(framesForKind(kind, all).map((f) => f.template), kind).not.toContain("m15borderlessland");
    }
    expect(isPremiumFrameTemplate("m15borderlessland")).toBe(false);
  });

  it("a kind change leaves it for the new kind's M15 standard", () => {
    expect(planKindChange("creature", { cardType: "land", template: "m15borderlessland" })).toEqual({
      action: "apply",
      patch: { card_type: "creature", template: "m15" },
    });
  });
});

describe("the full-art basics (4.39)", () => {
  it("are showcase treatments of the land kind in the Full Art set, basic lands only", () => {
    for (const template of ["m15fullartland", "fullartland"] as const) {
      expect(FRAME_TEMPLATE_SET[template]).toBe("fullartset");
      expect(baseFrameFor("land", template)).toBe("m15land");
      expect(templateIsBasicOnly(template)).toBe(true);
      for (const kind of CARD_KIND_VALUES) {
        expect(templateSupportsKind(template, kind), `${template} ${kind}`).toBe(kind === "land");
      }
    }
  });
});
