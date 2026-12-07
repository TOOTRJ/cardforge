import { describe, expect, it } from "vitest";
import { frameAnatomyOf, normalizeAnatomy } from "@/lib/cards/anatomy";
import { crownKeyFor } from "@/lib/cards/crown";
import { dfcBodyOf } from "@/lib/cards/dfc";
import { getFrameProfile } from "@/lib/cards/template-layout";
import {
  NO_CROWN_COLOUR_REASON,
  NO_CROWN_REASON,
  NOT_LEGENDARY_LOCKED_REASON,
  legendaryVariationOf,
  previewFrameStyleOf,
  withLegendaryWord,
  type LegendaryVariationInput,
} from "@/lib/creator/legendary-variation";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity, type FrameTemplate } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 3b.17 — the Variations section's "Legendary" entry, as rules (the
// chip: tests/unit/components/legendary-variation.test.tsx). It is the crown
// switch (`frame_style.crown`) and the word "Legendary", nothing else:
//   • OFFERED on every template whose PROFILES entry declares a crown (read
//     from the profiles, never a hand list), for a card type that prints
//     one, in a colour the crown is published in — disabled with a one-line
//     reason everywhere else;
//   • SELECTED only while the switch is exactly `true` AND a face has the
//     word (the crown is drawn);
//   • picking it on a card with no legendary face names the face that takes
//     the word; the word goes FIRST.
// ---------------------------------------------------------------------------

const input = (over: Partial<LegendaryVariationInput> = {}): LegendaryVariationInput => ({
  template: "m15",
  cardType: "creature",
  supertype: "",
  colorIdentity: ["white"],
  cost: "{2}{W}",
  crown: true,
  twoColor: true,
  ...over,
});

/** A card type each template can be judged with: the type its own kind
 *  saves, where that is a crownless one. */
function typeFor(template: FrameTemplate): string {
  const name = template as string;
  if (name.includes("token")) return "token";
  if (name === "emblem") return "emblem";
  if (name === "battle") return "battle";
  if (name.includes("pw") || name.includes("planeswalker")) return "planeswalker";
  if (name.includes("land")) return "land";
  return "creature";
}

describe("offered where the frame declares a crown — from the PROFILES data", () => {
  // (The battle — TODO 5.5 — wears the crown on its optional back alone,
  // and so does the double-faced saga front — 5.5 (b): their own blocks
  // below.)
  const fronts = FRAME_TEMPLATE_VALUES.filter((t) => dfcBodyOf(t)?.role !== "back" && !dfcBodyOf(t)?.battle && !dfcBodyOf(t)?.saga);
  const crowned = fronts.filter((t) => frameAnatomyOf(t).crown);
  const crownless = fronts.filter((t) => !frameAnatomyOf(t).crown);

  it("the crowned templates are the ones this entry was specified for (and no crownless one sneaks in)", () => {
    // Named by the item's text: m15, m15artifact, m15land, the wave-2
    // treatments of 4.6f and the DFC bodies of 5.1d.
    // (…and the saga frame since its own 4.6f family, 2026-11-25.)
    // (…and the 2014–19 arch tokens' gold crown, TODO 4.53b.)
    for (const named of ["m15", "m15artifact", "m15land", "m15borderless", "m15borderlessartifact", "extendedart", "m15snow", "m15snowland", "m15dfcfront", "m15dfclandfront", "m15mdfcfront", "m20token", "m20tokenartifacttext", "saga", "m15token", "m15tokentext", "m15tokentall", "m15tokenartifact", "m15tokenartifacttext", "m15tokenartifacttall"]) {
      expect(crowned, named).toContain(named);
    }
    for (const named of ["m15pw", "emblem", "retro", "modern", "alpha", "m15devoid", "m15borderlessland", "split", "m15mdfclandfront"]) {
      if (!(FRAME_TEMPLATE_VALUES as readonly string[]).includes(named)) continue;
      expect(crownless, named).toContain(named);
    }
  });

  it.each(crowned)("%s: offered, for a legendary card of its type in white", (template) => {
    const state = legendaryVariationOf(input({ template, cardType: typeFor(template), supertype: "Legendary" }));
    expect(state).toMatchObject({ available: true, reason: null, selected: true, switchShown: true, addsWordTo: null });
  });

  it.each(crownless)("%s: disabled with the reason, whatever the switch and the word say", (template) => {
    const state = legendaryVariationOf(input({ template, cardType: typeFor(template), supertype: "Legendary", crown: true }));
    expect(state).toEqual({ available: false, reason: NO_CROWN_REASON, selected: false, switchShown: false, addsWordTo: null });
  });

  it.each(crowned)("%s: whatever is offered, the save keeps (normalizeAnatomy) and both renderers' rule draws (crownKeyFor)", (template) => {
    const cardType = typeFor(template);
    expect(normalizeAnatomy({ template, crown: true }, template, cardType)).toMatchObject({ crown: true });
    expect(
      crownKeyFor(
        { colorIdentity: ["white"], cost: "{2}{W}", cardType, supertype: "Legendary", frameStyle: { crown: true } },
        getFrameProfile(template),
      ),
    ).not.toBeNull();
  });

  it.each(crownless)("%s: the save would drop the switch — which is why it is not offered", (template) => {
    expect("crown" in normalizeAnatomy({ template, crown: true }, template, typeFor(template))).toBe(false);
  });
});

describe("the 2014–19 arch token (TODO 4.53b): a token's own gold crown", () => {
  const ARCH = ["m15token", "m15tokentext", "m15tokentall", "m15tokenartifact", "m15tokenartifacttext", "m15tokenartifacttall"] as const;

  it("a new token on the arch is offered the crown in every colour; picking it puts Legendary first in its type words", () => {
    for (const template of ARCH) {
      for (const colorIdentity of [["red"], ["colorless"], ["multicolor"], ["green", "white"]] as const) {
        const fresh = legendaryVariationOf(input({ template, cardType: "token", supertype: "Creature", colorIdentity: [...colorIdentity], cost: "" }));
        expect(fresh, `${template} ${colorIdentity.join("+")}`).toEqual({ available: true, reason: null, selected: false, switchShown: false, addsWordTo: "front" });
      }
      const legend = legendaryVariationOf(input({ template, cardType: "token", supertype: "Legendary Creature", colorIdentity: ["black"], cost: "" }));
      expect(legend, template).toEqual({ available: true, reason: null, selected: true, switchShown: true, addsWordTo: null });
      // Switched off by its maker: shown, not selected.
      expect(legendaryVariationOf(input({ template, cardType: "token", supertype: "Legendary Creature", crown: false, cost: "" })), template).toMatchObject({ available: true, selected: false, switchShown: true });
    }
    expect(withLegendaryWord("Artifact Creature")).toBe("Legendary Artifact Creature");
  });

  it("an edit of a stored token that is not legendary: the locked type line's reason", () => {
    expect(legendaryVariationOf(input({ template: "m15tokentext", cardType: "token", supertype: "Creature", cost: "", typeLineLocked: true }))).toMatchObject({
      available: false,
      reason: NOT_LEGENDARY_LOCKED_REASON,
    });
  });
});

describe("the battle (TODO 5.5): the crown is its back's — the ten MOM legendary backs", () => {
  const battle = (over: Partial<LegendaryVariationInput> = {}) =>
    input({ template: "battle", cardType: "battle", supertype: "", cost: "{2}{W}", backCardType: "creature", backSupertype: "", hasBackFace: true, ...over });

  it("the battle front draws none, so the entry offers the BACK: it adds the word to the back", () => {
    expect(legendaryVariationOf(battle())).toEqual({ available: true, reason: null, selected: false, switchShown: false, addsWordTo: "back" });
    expect(legendaryVariationOf(battle({ backSupertype: "Legendary" }))).toEqual({ available: true, reason: null, selected: true, switchShown: true, addsWordTo: null });
  });

  it("a battle with no back, a back that prints no crown (an enchantment is fine — a planeswalker's isn't built), or a locked type line without the word: not offered", () => {
    expect(legendaryVariationOf(battle({ hasBackFace: false, backSupertype: "Legendary" }))).toMatchObject({ available: false, reason: NO_CROWN_REASON });
    expect(legendaryVariationOf(battle({ backCardType: "enchantment", backSupertype: "Legendary" }))).toMatchObject({ available: true, switchShown: true });
    expect(legendaryVariationOf(battle({ typeLineLocked: true }))).toMatchObject({ available: false, reason: NOT_LEGENDARY_LOCKED_REASON });
  });

  it("a family on a battle is ignored: the back is the ▼ back", () => {
    expect(legendaryVariationOf(battle({ dfcIcon: "sunmoon", backSupertype: "Legendary" }))).toMatchObject({ available: true, selected: true });
  });

  it("the save keeps the switch on a battle (normalizeAnatomy); the battle front's renderer rule draws none", () => {
    expect(normalizeAnatomy({ template: "battle", crown: true }, "battle", "battle")).toMatchObject({ crown: true });
    expect(
      crownKeyFor(
        { colorIdentity: ["white"], cost: "{2}{W}", cardType: "battle", supertype: "Legendary", frameStyle: { crown: true } },
        getFrameProfile("battle"),
      ),
    ).toBeNull();
  });
});

describe("the double-faced saga front (TODO 5.5 (b)): the crown is its back's — TLA #117's legendary back", () => {
  const saga = (over: Partial<LegendaryVariationInput> = {}) =>
    input({ template: "sagadfcfront", cardType: "enchantment", supertype: "", cost: "{2}{B}", backCardType: "creature", backSupertype: "", hasBackFace: true, ...over });

  it("the saga front draws none, so the entry offers the BACK: it adds the word to the back", () => {
    expect(legendaryVariationOf(saga())).toEqual({ available: true, reason: null, selected: false, switchShown: false, addsWordTo: "back" });
    expect(legendaryVariationOf(saga({ backSupertype: "Legendary" }))).toEqual({ available: true, reason: null, selected: true, switchShown: true, addsWordTo: null });
  });

  it("the back follows the card's family: NEO's fans put it on the 2016–22 back, which draws the crown too", () => {
    expect(legendaryVariationOf(saga({ dfcIcon: "fan", backSupertype: "Legendary" }))).toMatchObject({ available: true, selected: true });
  });

  it("the save keeps the switch (normalizeAnatomy); the saga front's renderer rule draws none", () => {
    expect(normalizeAnatomy({ template: "sagadfcfront", crown: true }, "sagadfcfront", "enchantment")).toMatchObject({ crown: true });
    expect(
      crownKeyFor(
        { colorIdentity: ["black"], cost: "{2}{B}", cardType: "enchantment", supertype: "Legendary", frameStyle: { crown: true } },
        getFrameProfile("sagadfcfront"),
      ),
    ).toBeNull();
  });
});

describe("the card type and the colour", () => {
  it.each(["planeswalker", "token", "battle", "emblem"])("a %s never prints the standard crown, even on a frame that draws one", (cardType) => {
    expect(legendaryVariationOf(input({ cardType, supertype: "Legendary" }))).toMatchObject({ available: false, reason: NO_CROWN_REASON });
  });

  it("every colour key of every crowned template is published — or the reason names the colour", () => {
    const colours: ColorIdentity[][] = [["white"], ["blue"], ["black"], ["red"], ["green"], ["multicolor"], ["colorless"], ["white", "blue"], ["white", "blue", "black"]];
    for (const template of FRAME_TEMPLATE_VALUES.filter((t) => frameAnatomyOf(t).crown && dfcBodyOf(t)?.role !== "back" && !dfcBodyOf(t)?.battle && !dfcBodyOf(t)?.saga)) {
      for (const colorIdentity of colours) {
        const cardType = typeFor(template);
        const state = legendaryVariationOf(input({ template, cardType, colorIdentity, supertype: "Legendary" }));
        const drawn =
          crownKeyFor({ colorIdentity, cost: "{2}{W}", cardType, supertype: "Legendary", frameStyle: { crown: true, twoColor: true } }, getFrameProfile(template)) !== null;
        expect(state.available, `${template} ${colorIdentity.join("+")}`).toBe(drawn);
        if (!drawn) expect(state.reason).toBe(NO_CROWN_COLOUR_REASON);
      }
    }
  });
});

describe("selected = the switch is on AND the crown is drawn", () => {
  it("a new card that is not legendary: the switch is on (the new-card default) but the entry is not selected; picking adds the word to the front", () => {
    expect(legendaryVariationOf(input({ supertype: "", crown: true }))).toEqual({
      available: true,
      reason: null,
      selected: false,
      switchShown: false,
      addsWordTo: "front",
    });
  });

  it("a legendary card: selected with the switch on; off, absent (every card stored before the crown) and anything else are not", () => {
    expect(legendaryVariationOf(input({ supertype: "Legendary", crown: true })).selected).toBe(true);
    for (const crown of [false, undefined, null, "true", 1]) {
      const state = legendaryVariationOf(input({ supertype: "Legendary", crown }));
      expect(state, String(crown)).toMatchObject({ available: true, selected: false, switchShown: true, addsWordTo: null });
    }
  });

  it("the whole word only: \"Lengendary\" is not legendary", () => {
    expect(legendaryVariationOf(input({ supertype: "Lengendary Snow" }))).toMatchObject({ selected: false, addsWordTo: "front" });
    expect(legendaryVariationOf(input({ supertype: "legendary snow" }))).toMatchObject({ selected: true, addsWordTo: null });
  });
});

describe("an edit or a remix: the type line is locked", () => {
  it("a stored card that is not legendary: disabled with the reason — the word is never written there", () => {
    expect(legendaryVariationOf(input({ supertype: "Snow", crown: undefined, typeLineLocked: true }))).toEqual({
      available: false,
      reason: NOT_LEGENDARY_LOCKED_REASON,
      selected: false,
      switchShown: false,
      addsWordTo: null,
    });
  });

  it("a stored legendary card: offered, and reflects the stored switch", () => {
    expect(legendaryVariationOf(input({ supertype: "Legendary", crown: true, typeLineLocked: true }))).toMatchObject({ available: true, selected: true, addsWordTo: null });
    expect(legendaryVariationOf(input({ supertype: "Legendary", crown: undefined, typeLineLocked: true }))).toMatchObject({ available: true, selected: false, addsWordTo: null });
  });

  it("a frame with no crown keeps its own reason", () => {
    // (The saga drew none until TODO 4.6f; the aftermath draws none.)
    expect(legendaryVariationOf(input({ template: "aftermath", cardType: "sorcery", typeLineLocked: true })).reason).toBe(NO_CROWN_REASON);
  });
});

describe("a double-faced card: one switch, both faces", () => {
  const dfc = (over: Partial<LegendaryVariationInput> = {}) =>
    input({ template: "m15dfcfront", dfcIcon: "arrows", backCardType: "creature", backSupertype: "", ...over });

  it("neither face legendary: picking adds the word to the FRONT", () => {
    expect(dfc()).toBeDefined();
    expect(legendaryVariationOf(dfc())).toMatchObject({ available: true, selected: false, addsWordTo: "front" });
  });

  it("only the back legendary (MOM #43's shape): the crown is drawn there, so the entry is selected and writes no word", () => {
    expect(legendaryVariationOf(dfc({ backSupertype: "Legendary" }))).toMatchObject({
      available: true,
      selected: true,
      switchShown: true,
      addsWordTo: null,
    });
  });

  it("a back body that draws none never counts: a transform land back", () => {
    // The front (a creature on m15dfcfront) still can: the word goes there.
    expect(legendaryVariationOf(dfc({ backCardType: "land", backSupertype: "Legendary" }))).toMatchObject({
      available: true,
      selected: false,
      addsWordTo: "front",
    });
  });

  it("the back is judged on the body the FORM derives for it (backBody: creatorBackBodyFor) — a Saga back's saga body draws none, a saga creature back's does", () => {
    expect(frameAnatomyOf("sagadfcback").crown).toBeFalsy();
    expect(frameAnatomyOf("sagacreaturedfcback").crown).toBe(true);
    const legendarySagaBack = { backCardType: "enchantment", backSupertype: "Legendary" } as const;
    // On the saga back (5.5 (b)) the back draws no crown: the word goes to the front.
    expect(legendaryVariationOf(dfc({ ...legendarySagaBack, backBody: "sagadfcback" }))).toMatchObject({
      available: true,
      selected: false,
      switchShown: false,
      addsWordTo: "front",
    });
    // Where the form derives the ▼ back (the saga back unpublished), it does.
    expect(legendaryVariationOf(dfc({ ...legendarySagaBack, backBody: "m15dfcback" }))).toMatchObject({ selected: true, switchShown: true });
    // FIN's summons (4.5d part B): the saga creature back wears the crown.
    expect(
      legendaryVariationOf(dfc({ backCardType: "creature", backSupertype: "Legendary Enchantment", backBody: "sagacreaturedfcback" })),
    ).toMatchObject({ available: true, selected: true, switchShown: true, addsWordTo: null });
    // A battle's back is the ▼ back whatever body is passed.
    expect(
      legendaryVariationOf(
        input({ template: "battle", cardType: "battle", supertype: "", cost: "{2}{W}", backCardType: "creature", backSupertype: "Legendary", hasBackFace: true, backBody: "sagadfcback" }),
      ),
    ).toMatchObject({ available: true, selected: true });
  });

  it("the modal land front draws no crown and the save drops its switch: not offered, whatever the back is", () => {
    const state = legendaryVariationOf(
      input({ template: "m15mdfclandfront", cardType: "land", backCardType: "creature", backSupertype: "Legendary" }),
    );
    expect(state).toMatchObject({ available: false, reason: NO_CROWN_REASON, switchShown: false });
  });
});

describe("the word goes first", () => {
  it.each([
    ["", "Legendary"],
    [null, "Legendary"],
    ["Artifact", "Legendary Artifact"],
    ["Snow  Artifact", "Legendary Snow Artifact"],
    ["Elite", "Legendary Elite"],
    ["Legendary Artifact", "Legendary Artifact"],
    ["snow legendary", "snow legendary"],
  ])("%j → %j", (before, after) => {
    expect(withLegendaryWord(before)).toBe(after);
  });
});

describe("the live preview draws the crown the save keeps (previewFrameStyleOf)", () => {
  it.each(FRAME_TEMPLATE_VALUES.filter((t) => dfcBodyOf(t)?.role !== "back"))("%s: the previewed switch is the saved one", (template) => {
    for (const crown of [true, false]) {
      const style = { template, crown, twoColor: true, finish: "regular" };
      const saved = normalizeAnatomy({ template, crown }, template, typeFor(template));
      const previewed = previewFrameStyleOf(style);
      expect("crown" in previewed, `${template} ${crown}`).toBe("crown" in saved);
      expect(previewed.crown).toBe(saved.crown);
      // Nothing else is touched, and an unchanged style is the SAME object.
      expect({ ...previewed, crown }).toEqual(style);
      if ("crown" in saved) expect(previewed).toBe(style);
    }
  });

  it("the one card it changes: a modal land front, whose legendary back body would draw the crown the save drops", () => {
    expect(frameAnatomyOf("m15mdfclandfront").crown).toBe(false);
    expect(frameAnatomyOf("m15mdfcback").crown).toBe(true);
    expect(previewFrameStyleOf({ template: "m15mdfclandfront", crown: true, collector: "2023" })).toEqual({
      template: "m15mdfclandfront",
      collector: "2023",
    });
  });

  it("a style with no switch, and no style at all, pass through", () => {
    const bare = { template: "m15mdfclandfront" };
    expect(previewFrameStyleOf(bare)).toBe(bare);
    expect(previewFrameStyleOf(null)).toBeNull();
    expect(previewFrameStyleOf(undefined)).toBeUndefined();
  });
});
