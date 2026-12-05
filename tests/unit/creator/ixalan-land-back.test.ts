import { describe, expect, it } from "vitest";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { adoptedBackColorIdentity } from "@/lib/cards/dfc-adopt";
import { DFC_BACK_BODY_MISMATCH, DFC_BACK_COLOR_SET, resolveDfcBackFace, type DfcBackFacePayload } from "@/lib/cards/dfc-gate";
import {
  IXALAN_LAND_BACK_BODY,
  backBodyFor,
  bodyFor,
  dfcBodyOf,
  dfcIconFamilyForBackBody,
  frontBodyFor,
  isDeclaredDfcBody,
  isDfcBackBody,
  ixalanLandBackBodyFor,
  templateHasBackFace,
} from "@/lib/cards/dfc";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { landManaColorIdentity } from "@/lib/cards/land-mana-colour";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { KIND_DEFS, templateRefusesKind, type CardKind } from "@/lib/creator/card-kinds";
import {
  NEW_LAND_BACK_COLOUR_FOLLOW,
  NEW_OFF_PARCHMENT_COLOUR,
  landBackColourFor,
  remixLandBackColour,
  stepLandBackColourFollow,
  stepOffParchmentColour,
} from "@/lib/creator/land-back-colour";
import { creatorBackBodyFor } from "@/lib/creator/saga-back";

// ---------------------------------------------------------------------------
// TODO 5.8 — the Ixalan parchment land back (`ixalanlandback`, owner
// 2026-12-05): the LAND back of a COMPASS-family transform card. An ADDITION
// behind verification: a compass land back wears it only where it is
// published in the colour the back wears — else exactly the plain land back
// it derived before — and the server's gate, the creator and the import
// agree (`backBodyFor`). Its colour is the land's own mana (gold for "any
// colour", the grey land for colourless). The import's half is
// tests/unit/scryfall/ixalan-land-back-imports.test.ts, the renderers'
// tests/unit/render/ixalan-land-back.test.tsx.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const verified = (...templates: string[]) => new Set(templates.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const PLAIN = verified("m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandback");
const WITH_BODY = verified("m15dfcfront", "m15dfcback", "m15dfcbackleft", "m15dfclandback", IXALAN_LAND_BACK_BODY);

/** XLN #74's back, as the import reads it. */
const AZCANTA: DfcBackFacePayload = {
  title: "Azcanta, the Sunken Ruin",
  card_type: "land",
  supertype: "Legendary",
  subtypes: [],
  rules_text:
    "(Transforms from Search for Azcanta.)\n{T}: Add {U}.\n{2}{U}, {T}: Look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in any order.",
};

/** XLN #250's back: a land that adds colourless mana. */
const TREASURE_COVE: DfcBackFacePayload = {
  title: "Treasure Cove",
  card_type: "land",
  subtypes: [],
  rules_text: "(Transforms from Treasure Map.)\n{T}: Add {C}.\n{T}, Sacrifice a Treasure: Draw a card.",
};

describe("the profile", () => {
  it("is a transform LAND back body with the icon at the left — never a card's own template, never a front", () => {
    expect(dfcBodyOf(IXALAN_LAND_BACK_BODY)).toEqual({ layout: "transform", role: "back", well: "left", land: true });
    expect(isDfcBackBody(IXALAN_LAND_BACK_BODY)).toBe(true);
    expect(templateHasBackFace(IXALAN_LAND_BACK_BODY)).toBe(false);
    expect(isDeclaredDfcBody(IXALAN_LAND_BACK_BODY)).toBe(true);
    for (const kind of Object.keys(KIND_DEFS) as CardKind[]) expect(templateRefusesKind(IXALAN_LAND_BACK_BODY, kind), kind).toBe(true);
  });

  it("prints no cost, no P/T, no colour dot, no crown, no pairs, no stamp — and M15's collector line", () => {
    const profile = getFrameProfile(IXALAN_LAND_BACK_BODY);
    expect(profile.hideCost).toBe(true);
    expect(profile.pt).toBeUndefined();
    expect(profile.indicator).toBeUndefined();
    const anatomy = frameAnatomyOf(IXALAN_LAND_BACK_BODY);
    expect(anatomy.crown).toBe(false);
    expect(anatomy.twoColor).toEqual([]);
    expect((profile.overlays ?? []).some((overlay) => overlay.anatomy === "holoStamp")).toBe(false);
    expect(profile.collector).toBeDefined();
  });

  it("sets the name and the type line CENTRED, the name in small caps, and the set symbol centred under the name", () => {
    const profile = getFrameProfile(IXALAN_LAND_BACK_BODY);
    expect(profile.title.align).toBe("center");
    expect(profile.title.smallCaps).toBe(0.75);
    expect(profile.type.align).toBe("center");
    expect(profile.symbolAlign).toBe("center");
    const symbol = profile.symbolRect!;
    // Card Conjurer's box, 180 × 86 px about (750, 244).
    expect(((symbol.leftPct + symbol.widthPct / 2) / 100) * 1500).toBeCloseTo(750, 5);
    expect(((symbol.topPct + symbol.heightPct / 2) / 100) * 2100).toBeCloseTo(244, 5);
  });

  it("pairs with the transform FRONT (the compass family's back alone)", () => {
    expect(frontBodyFor(IXALAN_LAND_BACK_BODY, "enchantment")).toBe("m15dfcfront");
    expect(frontBodyFor(IXALAN_LAND_BACK_BODY, "artifact")).toBe("m15dfcfront");
    expect(dfcIconFamilyForBackBody(IXALAN_LAND_BACK_BODY)).toBe("compass");
  });
});

describe("the land's colour (its own \"Add …\" sentences)", () => {
  it.each([
    ["XLN #22 Adanto", "(Transforms from Legion's Landing.)\n{T}: Add {W}.\n{2}{W}, {T}: Create a 1/1 white Vampire creature token with lifelink.", ["white"]],
    ["XLN #173 Spitfire Bastion (a red cost too)", "{T}: Add {R}.\n{2}{R}, {T}: Spitfire Bastion deals 3 damage to any target.", ["red"]],
    ["XLN #235 Lost Vale", "(Transforms from Dowsing Dagger.)\n{T}: Add three mana of any one color.", ["multicolor"]],
    ["RIX #158 Winged Temple (a two-colour cost)", "{T}: Add one mana of any color.\n{1}{G}{U}, {T}: Target creature you control gains flying.", ["multicolor"]],
    ["RIX #173 Vault of Catlacan ({U} too)", "{T}: Add one mana of any color.\n{T}: Add {U} for each artifact you control.", ["multicolor"]],
    ["XLN #250 Treasure Cove", "(Transforms from Treasure Map.)\n{T}: Add {C}.\n{T}, Sacrifice a Treasure: Draw a card.", ["colorless"]],
    ["a land with no mana ability", "Lands you control have hexproof.", ["colorless"]],
    ["a hybrid", "{T}: Add {W/U}.", ["multicolor"]],
    ["two colours", "{T}: Add {R} or {G}.", ["multicolor"]],
    ["nothing", null, ["colorless"]],
    // Custom wordings for any colour (the independent check of #865):
    ["the color of your choice", "{T}: Add one mana of the color of your choice.", ["multicolor"]],
    ["any of the exiled card's colors", "{T}: Add one mana of any of the exiled card's colors.", ["multicolor"]],
    // A reminder inside a reminder is read as nothing, all of it.
    ["a nested reminder", "{T}: Add {U}. (Nested (reminder) text: Add {R}.)", ["blue"]],
    ["a Treasure's reminder", "{T}: Add {C}.\n{2}, {T}: Create a Treasure token. (It's an artifact with “{T}, Sacrifice this artifact: Add one mana of any color.”)", ["colorless"]],
  ])("%s", (_label, text, colour) => {
    expect(landManaColorIdentity(text)).toEqual(colour);
  });
});

describe("which back wears it", () => {
  it("a compass-family LAND back on the bordered look — nothing else", () => {
    expect(ixalanLandBackBodyFor("transform", { cardType: "land" }, "compass", "bordered")).toBe(IXALAN_LAND_BACK_BODY);
    expect(ixalanLandBackBodyFor("transform", { cardType: "land" }, "arrows", "bordered")).toBeNull();
    expect(ixalanLandBackBodyFor("transform", { cardType: "land" }, "sunmoon", "bordered")).toBeNull();
    expect(ixalanLandBackBodyFor("transform", { cardType: "land" }, "compass", "borderless")).toBeNull();
    expect(ixalanLandBackBodyFor("transform", { cardType: "creature" }, "compass", "bordered")).toBeNull();
    expect(ixalanLandBackBodyFor("modal", { cardType: "land" }, "compass", "bordered")).toBeNull();
  });

  it("backBodyFor offers it where published, else the plain land back exactly as before; bodyFor (the table) is unchanged", () => {
    expect(backBodyFor("transform", { cardType: "land" }, "compass", "bordered", () => true)).toBe(IXALAN_LAND_BACK_BODY);
    expect(backBodyFor("transform", { cardType: "land" }, "compass", "bordered", () => false)).toBe("m15dfclandback");
    expect(backBodyFor("transform", { cardType: "land" }, "arrows", "bordered", () => true)).toBe("m15dfclandback");
    expect(backBodyFor("transform", { cardType: "creature" }, "compass", "bordered", () => true)).toBe("m15dfcbackleft");
    for (const family of ["arrows", "sunmoon", "moon", "compass", "fan"] as const) {
      expect(bodyFor("transform", "back", "land", family), family).toBe("m15dfclandback");
    }
  });
  it("the GREY parchment is the colourless land's alone: a colourless back whose text adds a colour keeps the plain land back", () => {
    const land = (rulesText: string | null, colorIdentity: string[]) =>
      backBodyFor("transform", { cardType: "land", rulesText, colorIdentity: colorIdentity as never }, "compass", "bordered", () => true);
    expect(land(AZCANTA.rules_text as string, ["colorless"])).toBe("m15dfclandback");
    expect(land(AZCANTA.rules_text as string, [])).toBe("m15dfclandback");
    expect(land(TREASURE_COVE.rules_text as string, ["colorless"])).toBe(IXALAN_LAND_BACK_BODY);
    expect(land(null, ["colorless"])).toBe(IXALAN_LAND_BACK_BODY);
    // A colour the back wears is the maker's (the follow's, or a pick).
    expect(land(AZCANTA.rules_text as string, ["blue"])).toBe(IXALAN_LAND_BACK_BODY);
    expect(land(AZCANTA.rules_text as string, ["red"])).toBe(IXALAN_LAND_BACK_BODY);
    // Without the colour or the text (the import, the reference checks: the
    // colour is the text's there), the family's answer alone.
    expect(backBodyFor("transform", { cardType: "land", rulesText: AZCANTA.rules_text as string }, "compass", "bordered", () => true)).toBe(IXALAN_LAND_BACK_BODY);
    expect(backBodyFor("transform", { cardType: "land", colorIdentity: ["colorless"] }, "compass", "bordered", () => true)).toBe(IXALAN_LAND_BACK_BODY);
  });
});

describe("the server's gate (resolveDfcBackFace)", () => {
  const create = (back: DfcBackFacePayload, family: string, keys: ReadonlySet<string>) =>
    resolveDfcBackFace({ frontTemplate: "m15dfcfront", back, family, frontColorIdentity: ["blue"], verifiedKeys: keys });

  it("a NEW compass card's land back: the parchment where published in its colour, the plain land back otherwise", () => {
    const on = create({ ...AZCANTA, color_identity: ["blue"] }, "compass", WITH_BODY);
    expect(on.ok && on.back?.frame_style).toEqual({ template: IXALAN_LAND_BACK_BODY });
    expect(on.ok && on.back?.color_identity).toEqual(["blue"]);
    const off = create({ ...AZCANTA, color_identity: ["colorless"] }, "compass", PLAIN);
    expect(off.ok && off.back?.frame_style).toEqual({ template: "m15dfclandback" });
    // …a tick in another colour publishes nothing for this one.
    const other = create({ ...AZCANTA, color_identity: ["blue"] }, "compass", new Set([...PLAIN, frameComboKey(IXALAN_LAND_BACK_BODY, "r")]));
    expect(other.ok && other.back?.frame_style).toEqual({ template: "m15dfclandback" });
  });

  it("an arrows card's land back never wears it: a crafted payload naming it is refused", () => {
    const crafted = create({ ...AZCANTA, color_identity: ["blue"], frame_style: { template: IXALAN_LAND_BACK_BODY } }, "arrows", WITH_BODY);
    expect(crafted).toMatchObject({ ok: false, field: "back_face.frame_style", message: DFC_BACK_BODY_MISMATCH });
  });

  it("an EDIT keeps the stored body — a compass card saved on the plain land back stays there; only a family change re-derives", () => {
    const stored = { ...AZCANTA, color_identity: ["colorless" as const], frame_style: { template: "m15dfclandback" } };
    const kept = resolveDfcBackFace({
      frontTemplate: "m15dfcfront",
      back: { ...stored, title: "Azcanta, Renamed" },
      family: "compass",
      frontColorIdentity: ["blue"],
      verifiedKeys: WITH_BODY,
      stored: { back: stored, familyChanged: false },
    });
    expect(kept.ok && kept.back?.frame_style).toEqual({ template: "m15dfclandback" });
    const moved = resolveDfcBackFace({
      frontTemplate: "m15dfcfront",
      back: stored,
      family: "compass",
      frontColorIdentity: ["blue"],
      verifiedKeys: WITH_BODY,
      stored: { back: { ...stored }, familyChanged: true },
    });
    // (The colour stays the stored one — locked, owner 2026-10-05 — and the
    // grey parchment is the colourless land's alone: a blue land stored
    // colourless stays on the plain land back, never grey behind blue.)
    expect(moved.ok && moved.back?.frame_style).toEqual({ template: "m15dfclandback" });
    expect(moved.ok && moved.back?.color_identity).toEqual(["colorless"]);
    // A colourless land re-derives onto the grey parchment.
    const cove = { ...TREASURE_COVE, color_identity: ["colorless" as const], frame_style: { template: "m15dfclandback" } };
    const grey = resolveDfcBackFace({
      frontTemplate: "m15dfcfront",
      back: cove,
      family: "compass",
      frontColorIdentity: ["colorless"],
      verifiedKeys: WITH_BODY,
      stored: { back: { ...cove }, familyChanged: true },
    });
    expect(grey.ok && grey.back?.frame_style).toEqual({ template: IXALAN_LAND_BACK_BODY });
  });

  it("a NEW colourless back of a coloured land keeps the plain land back; a colourless land wears the grey parchment", () => {
    const blueLand = create({ ...AZCANTA, color_identity: ["colorless"] }, "compass", WITH_BODY);
    expect(blueLand.ok && blueLand.back?.frame_style).toEqual({ template: "m15dfclandback" });
    const cove = create({ ...TREASURE_COVE, color_identity: ["colorless"] }, "compass", WITH_BODY);
    expect(cove.ok && cove.back?.frame_style).toEqual({ template: IXALAN_LAND_BACK_BODY });
  });

  it("the back's colour is locked on an edit of a parchment back, as every back's", () => {
    const stored = { ...AZCANTA, color_identity: ["blue" as const], frame_style: { template: IXALAN_LAND_BACK_BODY } };
    const refused = resolveDfcBackFace({
      frontTemplate: "m15dfcfront",
      back: { ...stored, color_identity: ["green"] },
      family: "compass",
      frontColorIdentity: ["blue"],
      verifiedKeys: WITH_BODY,
      stored: { back: stored, familyChanged: false },
    });
    expect(refused).toMatchObject({ ok: false, field: "back_face.color_identity", message: DFC_BACK_COLOR_SET });
  });
});

describe("the creator", () => {
  const base = {
    layout: "transform" as const,
    backType: "land",
    backSubtypes: [],
    family: "compass" as const,
    look: "bordered" as const,
    frontColorIdentity: ["blue" as const],
  };

  it("derives the server's body: the parchment where published in the back's colour, the stored body on an edit", () => {
    expect(creatorBackBodyFor({ ...base, mode: "create", backColorIdentity: ["blue"], verifiedKeys: WITH_BODY })).toBe(IXALAN_LAND_BACK_BODY);
    expect(creatorBackBodyFor({ ...base, mode: "create", backColorIdentity: ["colorless"], verifiedKeys: PLAIN })).toBe("m15dfclandback");
    expect(
      creatorBackBodyFor({
        ...base,
        mode: "edit",
        backColorIdentity: ["colorless"],
        verifiedKeys: WITH_BODY,
        storedBackTemplate: "m15dfclandback",
        storedFamily: "compass",
      }),
    ).toBe("m15dfclandback");
  });

  it("with the back's text, the server's grey rule too: a colourless back of a coloured land keeps the plain land back", () => {
    const withText = { ...base, mode: "create" as const, backRulesText: AZCANTA.rules_text as string, verifiedKeys: WITH_BODY };
    expect(creatorBackBodyFor({ ...withText, backColorIdentity: ["colorless"] })).toBe("m15dfclandback");
    expect(creatorBackBodyFor({ ...withText, backColorIdentity: ["blue"] })).toBe(IXALAN_LAND_BACK_BODY);
    expect(creatorBackBodyFor({ ...withText, backRulesText: TREASURE_COVE.rules_text as string, backColorIdentity: ["colorless"] })).toBe(IXALAN_LAND_BACK_BODY);
  });

  it("a NEW compass land back's colour follows its text where the parchment is published, colourless otherwise", () => {
    const input = { layout: "transform" as const, backType: "land", family: "compass" as const, look: "bordered" as const, rulesText: AZCANTA.rules_text as string };
    expect(landBackColourFor({ ...input, verifiedKeys: WITH_BODY })).toEqual(["blue"]);
    expect(landBackColourFor({ ...input, verifiedKeys: PLAIN })).toEqual(["colorless"]);
    // Any other back is not the follow's: another family's land back, a spell back.
    expect(landBackColourFor({ ...input, family: "arrows", verifiedKeys: WITH_BODY })).toBeNull();
    expect(landBackColourFor({ ...input, backType: "creature", verifiedKeys: WITH_BODY })).toBeNull();
    expect(landBackColourFor({ ...input, layout: "modal", verifiedKeys: WITH_BODY })).toBeNull();
  });

  it("the follow writes the rule's colour from the land type's colourless, follows the text, and ends at a pick", () => {
    let state = NEW_LAND_BACK_COLOUR_FOLLOW;
    let step = stepLandBackColourFollow(state, ["colorless"], ["blue"]);
    expect(step.write).toEqual(["blue"]);
    state = step.state;
    // The text now adds any colour.
    step = stepLandBackColourFollow(state, ["blue"], ["multicolor"]);
    expect(step.write).toEqual(["multicolor"]);
    state = step.state;
    // The maker picks green: the follow ends.
    step = stepLandBackColourFollow(state, ["green"], ["blue"]);
    expect(step.write).toBeNull();
    expect(step.state.following).toBe(false);
    expect(stepLandBackColourFollow(step.state, ["green"], ["red"]).write).toBeNull();
    // Leaving the land back starts it again.
    expect(stepLandBackColourFollow(step.state, ["green"], null).state).toEqual(NEW_LAND_BACK_COLOUR_FOLLOW);
  });

  it("leaving the compass family gives a transform land back colourless again (the plain land back's one colour) — never a maker's pick", () => {
    const leave = { restoreOnLeave: true };
    // The follow takes colourless and writes blue…
    let step = stepLandBackColourFollow(NEW_LAND_BACK_COLOUR_FOLLOW, ["colorless"], ["blue"], leave);
    expect(step.write).toEqual(["blue"]);
    // …Arrows: blue goes back to colourless.
    expect(stepLandBackColourFollow(step.state, ["blue"], null, leave).write).toEqual(["colorless"]);
    // (Only for a transform land back still on the plain land back's side: a
    // back that left the land type, or the modal layout, is left alone.)
    expect(stepLandBackColourFollow(step.state, ["blue"], null).write).toBeNull();
    // A maker's pick after the follow stays theirs.
    step = stepLandBackColourFollow(step.state, ["green"], ["blue"], leave);
    expect(stepLandBackColourFollow(step.state, ["green"], null, leave).write).toBeNull();
    // A colour something else wrote that IS the rule's (the AI fill's land
    // colour) keeps the follow: it is given back on leaving too.
    let fill = stepLandBackColourFollow(NEW_LAND_BACK_COLOUR_FOLLOW, ["colorless"], ["colorless"], leave);
    fill = stepLandBackColourFollow(fill.state, ["multicolor"], ["multicolor"], leave);
    expect(fill.write).toBeNull();
    expect(stepLandBackColourFollow(fill.state, ["multicolor"], null, leave).write).toEqual(["colorless"]);
    // An import or an AI fill writes the land type AND its land's colour
    // together: the follow's first read already sees blue — and still gives
    // back colourless, the plain land back's one colour (never the colour
    // it found).
    const imported = stepLandBackColourFollow(NEW_LAND_BACK_COLOUR_FOLLOW, ["blue"], ["blue"], leave);
    expect(imported.write).toBeNull();
    expect(stepLandBackColourFollow(imported.state, ["blue"], null, leave).write).toEqual(["colorless"]);
    // A follow that wrote nothing gives nothing back.
    const same = stepLandBackColourFollow(NEW_LAND_BACK_COLOUR_FOLLOW, ["colorless"], ["colorless"], leave);
    expect(stepLandBackColourFollow(same.state, ["colorless"], null, leave).write).toBeNull();
  });

  it("an edit or remix of a back saved ON the parchment: off the compass it goes colourless, back on it the saved colour returns", () => {
    const input = { storedBackTemplate: IXALAN_LAND_BACK_BODY, storedColour: ["blue" as const] };
    let step = stepOffParchmentColour(NEW_OFF_PARCHMENT_COLOUR, { ...input, leaving: false, current: ["blue"] });
    expect(step.write).toBeNull();
    step = stepOffParchmentColour(step.state, { ...input, leaving: true, current: ["blue"] });
    expect(step.write).toEqual(["colorless"]);
    expect(stepOffParchmentColour(step.state, { ...input, leaving: true, current: ["colorless"] }).write).toBeNull();
    expect(stepOffParchmentColour(step.state, { ...input, leaving: false, current: ["colorless"] }).write).toEqual(["blue"]);
    // Nothing for a back saved on another body, or a grey parchment.
    expect(stepOffParchmentColour(NEW_OFF_PARCHMENT_COLOUR, { ...input, storedBackTemplate: "m15dfclandback", leaving: true, current: ["blue"] }).write).toBeNull();
    expect(stepOffParchmentColour(NEW_OFF_PARCHMENT_COLOUR, { ...input, storedColour: ["colorless"], leaving: true, current: ["colorless"] }).write).toBeNull();
  });

  it("the follow never starts over a colour the maker set (\"follows the front\" included), and writes nothing where the rule agrees", () => {
    expect(stepLandBackColourFollow(NEW_LAND_BACK_COLOUR_FOLLOW, ["red"], ["blue"]).write).toBeNull();
    expect(stepLandBackColourFollow(NEW_LAND_BACK_COLOUR_FOLLOW, [], ["blue"]).write).toBeNull();
    expect(stepLandBackColourFollow(NEW_LAND_BACK_COLOUR_FOLLOW, ["colorless"], ["colorless"]).write).toBeNull();
  });
});

describe("a remix (a new card) that moves a compass land back onto the parchment", () => {
  const input = {
    layout: "transform" as const,
    backType: "land",
    family: "compass" as const,
    look: "bordered" as const,
    rulesText: AZCANTA.rules_text as string,
    storedBackTemplate: "m15dfclandback",
  };
  const only = (...keys: string[]) => new Set([...PLAIN, ...keys.map((k) => frameComboKey(IXALAN_LAND_BACK_BODY, k))]);

  it("takes the land's colour where the parchment is published in it — never its stored colourless", () => {
    expect(remixLandBackColour({ ...input, verifiedKeys: only("c", "u") })).toEqual(["blue"]);
    expect(remixLandBackColour({ ...input, rulesText: "{T}: Add one mana of any color.", verifiedKeys: only("m") })).toEqual(["multicolor"]);
  });

  it("keeps the colour it was saved with otherwise: not published in the land's colour, a back already on the parchment, any other back", () => {
    // (`c` alone: the gate then keeps the plain land back — the grey master
    // is the colourless land's.)
    expect(remixLandBackColour({ ...input, verifiedKeys: only("c") })).toBeNull();
    expect(remixLandBackColour({ ...input, storedBackTemplate: IXALAN_LAND_BACK_BODY, verifiedKeys: only("c", "u") })).toBeNull();
    expect(remixLandBackColour({ ...input, family: "arrows", verifiedKeys: only("c", "u") })).toBeNull();
    expect(remixLandBackColour({ ...input, backType: "creature", verifiedKeys: only("c", "u") })).toBeNull();
    expect(remixLandBackColour({ ...input, layout: "modal", verifiedKeys: only("c", "u") })).toBeNull();
    expect(remixLandBackColour({ ...input, look: "borderless", verifiedKeys: only("c", "u") })).toBeNull();
  });
});

describe("the one-click move", () => {
  it("gives a parchment back its land's colour, the plain land back colourless — as before", () => {
    expect(adoptedBackColorIdentity(IXALAN_LAND_BACK_BODY, ["blue"], AZCANTA.rules_text as string)).toEqual(["blue"]);
    expect(adoptedBackColorIdentity("m15dfclandback", ["blue"], AZCANTA.rules_text as string)).toEqual(["colorless"]);
  });
});
