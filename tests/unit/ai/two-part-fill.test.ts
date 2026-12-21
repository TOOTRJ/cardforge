import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { fillPromptNote, type CardFillLocked, type CardFillResult } from "@/lib/ai/card-fill-shared";
import {
  fillSendsKeptPart,
  isKeptPartKind,
  keptPartColourRefusal,
  keptPartFillNote,
  leftPartColours,
  withKeptPartColours,
  type KeptOtherPart,
} from "@/lib/ai/two-part-fill";

// TODO 4.27's Room follow-up (e): a PLAIN fill (Card type unticked) of a
// split, aftermath or Room card designs the LEFT part alone; the right part
// rides along as kept context, and its colour stays in the card's whole
// colour (M2). The jobs themselves are driven in job-payloads-pinned.test.ts
// (mocked model); the creator's side in creator-ai-layout-fill.test.tsx.

const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const everyCombo = (templates: string[]) => new Set(templates.flatMap((t) => COLOURS.map((k) => frameComboKey(t, k))));
const VERIFIED = everyCombo(["split", "aftermath", "room", "m15borderlessroom", "m15"]);

const ICE: KeptOtherPart = { kind: "split", title: "Ice", cost: "{1}{U}", rules_text: "Tap target permanent.\nDraw a card.", color_identity: ["blue"], template: "split", part_color: true };
const RITE: KeptOtherPart = { kind: "aftermath", title: "Regrowth Rite", cost: "{3}{G}", rules_text: "Create two 2/2 green Wolf creature tokens.", color_identity: ["green"], template: "aftermath", part_color: true };
const HALL: KeptOtherPart = { kind: "room", title: "Hall of Portraits", cost: "{3}{U}", rules_text: "When you unlock this door, draw two cards.", color_identity: ["blue"], template: "room", part_color: true };

const COLOUR_FILL = ["color_identity", "cost"] as const;

describe("which fills send the kept right part", () => {
  it("split, aftermath and Room — never a flip card, a page kind or a one-part kind", () => {
    for (const kind of ["split", "aftermath", "room"]) expect(isKeptPartKind(kind)).toBe(true);
    for (const kind of ["flip", "adventure", "prepare", "omen", "saga", "creature", "transform", null, undefined]) expect(isKeptPartKind(kind)).toBe(false);
  });

  it("a Colour or a Cost fill with Card type unticked", () => {
    expect(fillSendsKeptPart(["color_identity"])).toBe(true);
    expect(fillSendsKeptPart(["cost"])).toBe(true);
    expect(fillSendsKeptPart(["cost", "title", "art"])).toBe(true);
    expect(fillSendsKeptPart(["card_type", "color_identity", "cost"])).toBe(false);
    expect(fillSendsKeptPart(["rules_text", "title", "art"])).toBe(false);
  });
});

describe("the whole card's colour after a Colour fill (M2)", () => {
  const fill = (fields: CardFillResult, kept: KeptOtherPart, locked: CardFillLocked = {}, verified = VERIFIED) =>
    withKeptPartColours(fields, { ...locked, kept_part: kept }, [...COLOUR_FILL], verified);

  it("split: Fire's red and Ice's blue, Fire's own red named, the look on", () => {
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, ICE)).toEqual({
      cost: "{1}{R}",
      color_identity: ["red", "blue", "multicolor"],
      part_color: true,
      first_part_color: ["red"],
    });
  });

  it("aftermath: the aftermath half's green kept in the card's colour", () => {
    expect(fill({ cost: "{2}{R}", color_identity: ["red"] }, RITE)).toEqual({
      cost: "{2}{R}",
      color_identity: ["green", "red", "multicolor"],
      part_color: true,
      first_part_color: ["red"],
    });
  });

  it("Room: the right door's blue kept, on the Room frame and on the borderless Room", () => {
    const want = { cost: "{1}{W}", color_identity: ["blue", "white", "multicolor"], part_color: true, first_part_color: ["white"] };
    expect(fill({ cost: "{1}{W}", color_identity: ["white"] }, HALL)).toEqual(want);
    expect(fill({ cost: "{1}{W}", color_identity: ["white"] }, { ...HALL, template: "m15borderlessroom" })).toEqual(want);
  });

  it("the right part's colour is its cost's, its rules text's symbols and — while it is drawn — the part colour the card holds", () => {
    // No cost: its rules text's {U}.
    expect(fill({ color_identity: ["red"] }, { kind: "split", rules_text: "{U}: Draw a card." }).color_identity).toEqual(["red", "blue", "multicolor"]);
    // No cost or symbol: the part colour the card holds for it, the look on.
    expect(fill({ color_identity: ["red"] }, { kind: "split", title: "Ice", color_identity: ["blue"], template: "split", part_color: true }).color_identity).toEqual(["red", "blue", "multicolor"]);
    // A hybrid cost counts both its colours.
    expect(fill({ color_identity: ["red"] }, { kind: "split", cost: "{U/B}" }).color_identity).toEqual(["black", "red", "blue", "multicolor"]);
  });

  it("with the look off, the part colour the card holds is not drawn and adds nothing — a colour picked there once is no colour of the card's", () => {
    // Ice's cost and text are blue; a green picked in its colour row, then
    // the look switched off: blue joins the card's colour, never green.
    const stale: KeptOtherPart = { ...ICE, color_identity: ["green"], part_color: undefined };
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, stale).color_identity).toEqual(["red", "blue", "multicolor"]);
    // …and a part with no cost or symbol adds nothing at all.
    expect(fill({ color_identity: ["red"] }, { kind: "split", title: "Ice", color_identity: ["blue"], template: "split" }).color_identity).toEqual(["red"]);
    // (On a frame that draws no part colour, the same.)
    expect(fill({ color_identity: ["red"] }, { kind: "split", title: "Ice", color_identity: ["blue"], template: "m15", part_color: true }).color_identity).toEqual(["red"]);
    // With the look on the same green is the part's drawn colour.
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, color_identity: ["green"] }).color_identity).toEqual(["green", "red", "blue", "multicolor"]);
  });

  it("the left half's cost is the kept one when only the colour is designed", () => {
    const out = withKeptPartColours({ color_identity: ["red"] }, { cost: "{R}{R}", kept_part: ICE }, ["color_identity"], VERIFIED);
    expect(out).toMatchObject({ color_identity: ["red", "blue", "multicolor"], first_part_color: ["red"] });
  });

  it("a colour that already holds the right part's, or a bare gold, is left as designed", () => {
    const both: CardFillResult = { cost: "{1}{R}", color_identity: ["red", "blue", "multicolor"] };
    expect(withKeptPartColours(both, { kept_part: { ...ICE, part_color: undefined } }, [...COLOUR_FILL], VERIFIED)).toEqual({ ...both, part_color: false });
    const gold: CardFillResult = { cost: "{1}{R}", color_identity: ["multicolor"] };
    expect(withKeptPartColours(gold, { kept_part: { ...ICE, part_color: undefined } }, [...COLOUR_FILL], VERIFIED)).toEqual({ ...gold, part_color: false });
    // (…and the first half's own colour still named where the look is on.)
    expect(fill(gold, ICE)).toEqual({ ...gold, part_color: true, first_part_color: ["red"] });
  });

  it("a left part in the whole card's colour names no first-half colour (the switch is the look as it was)", () => {
    expect(fill({ cost: "{1}{U}", color_identity: ["blue"] }, ICE)).toEqual({ cost: "{1}{U}", color_identity: ["blue"], part_color: true });
  });

  it("each part in its own colour only where both are verified on the frame (M1) — else the look off", () => {
    const noBlackSplit = new Set([...VERIFIED].filter((key) => key !== frameComboKey("split", "b")));
    expect(fill({ cost: "{1}{B}", color_identity: ["black"] }, ICE, {}, noBlackSplit)).toEqual({
      cost: "{1}{B}",
      color_identity: ["black", "blue", "multicolor"],
      part_color: false,
    });
    const noBlueRoom = new Set([...VERIFIED].filter((key) => key !== frameComboKey("room", "u")));
    expect(fill({ cost: "{1}{W}", color_identity: ["white"] }, HALL, {}, noBlueRoom)).toMatchObject({ part_color: false });
  });

  it("with the look off, on a frame that draws no part colour or on an unknown one: the whole colour, and the look named off — no first-half colour of the card before the fill stays", () => {
    const off = { cost: "{1}{R}", color_identity: ["red", "blue", "multicolor"], part_color: false };
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, part_color: undefined })).toEqual(off);
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, template: "m15" })).toEqual(off);
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, template: undefined })).toEqual(off);
    // A left part in the card's colour already, the look off: still named.
    expect(fill({ cost: "{1}{U}", color_identity: ["blue"] }, { ...ICE, part_color: undefined })).toEqual({ cost: "{1}{U}", color_identity: ["blue"], part_color: false });
  });

  it("every other fill's fields are returned untouched", () => {
    const fields: CardFillResult = { cost: "{1}{R}", color_identity: ["red"] };
    // No kept part.
    expect(withKeptPartColours(fields, {}, [...COLOUR_FILL], VERIFIED)).toBe(fields);
    // A Cost fill: the colour is the card's own, kept by the maker.
    const cost: CardFillResult = { cost: "{1}{R}" };
    expect(withKeptPartColours(cost, { color_identity: ["multicolor"], kept_part: ICE }, ["cost"], VERIFIED)).toBe(cost);
    // A fill that writes the type is the layout fill's.
    expect(withKeptPartColours(fields, { kept_part: ICE }, ["card_type", "color_identity", "cost"], VERIFIED)).toBe(fields);
  });
});

describe("a whole colour the card's frame isn't published in is refused at plan time (before any charge)", () => {
  const SPLIT_R_U = new Set(["r", "u"].map((key) => frameComboKey("split", key)));
  const refusal = (fields: CardFillResult, kept: KeptOtherPart, verified: ReadonlySet<string>, want: readonly string[] = COLOUR_FILL) => {
    const locked: CardFillLocked = { kept_part: kept };
    const out = withKeptPartColours(fields, locked, want as never, verified);
    return keptPartColourRefusal(out, locked, want as never, verified);
  };

  it("split published in red and blue but not gold, the look off: Fire // Ice's red and blue can't be saved — refused, in plain words", () => {
    expect(refusal({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, part_color: undefined }, SPLIT_R_U)).toBe(
      "With its right half kept, this card would be blue and red, and its frame isn't published in multicolor yet. Try again, or set the card's colors yourself. No credits were used.",
    );
  });

  it("…and the look on but turned off by M1 (black not published): the whole gold is judged, and refused", () => {
    expect(refusal({ cost: "{1}{B}", color_identity: ["black"] }, ICE, SPLIT_R_U)).toMatch(/^With its right half kept, this card would be blue and black, and its frame isn't published in multicolor yet\./);
  });

  it("each part in its own colour where both are published: the first half is what the frame paints — no refusal", () => {
    expect(refusal({ cost: "{1}{R}", color_identity: ["red"] }, ICE, SPLIT_R_U)).toBeNull();
  });

  it("a whole colour the frame is published in: no refusal", () => {
    expect(refusal({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, part_color: undefined }, VERIFIED)).toBeNull();
    // (A left part in the right part's colour: the card is blue alone.)
    expect(refusal({ cost: "{1}{U}", color_identity: ["blue"] }, { ...ICE, part_color: undefined }, SPLIT_R_U)).toBeNull();
  });

  it("the Room's words; nothing for a Cost fill, any other fill or an unknown frame", () => {
    const roomUW = new Set(["w", "u"].map((key) => frameComboKey("room", key)));
    expect(refusal({ cost: "{1}{W}", color_identity: ["white"] }, { ...HALL, part_color: undefined }, roomUW)).toMatch(/^With its right door kept, this card would be white and blue/);
    expect(keptPartColourRefusal({ cost: "{1}{R}" }, { color_identity: ["multicolor"], kept_part: ICE }, ["cost"], SPLIT_R_U)).toBeNull();
    expect(keptPartColourRefusal({ color_identity: ["red", "blue", "multicolor"] }, { kept_part: ICE }, ["card_type", "color_identity"], SPLIT_R_U)).toBeNull();
    expect(keptPartColourRefusal({ color_identity: ["red", "blue", "multicolor"] }, {}, [...COLOUR_FILL], SPLIT_R_U)).toBeNull();
    expect(refusal({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, template: undefined }, SPLIT_R_U)).toBeNull();
  });
});

describe("a Cost fill tells the designer the left part's own colours", () => {
  it("from its cost as it stands, else its first-half colour — none when neither names one", () => {
    expect(leftPartColours("{1}{R}", null)).toEqual(["red"]);
    expect(leftPartColours("{W}{U}", ["red"])).toEqual(["blue", "white", "multicolor"]);
    expect(leftPartColours("{3}", ["red"])).toEqual(["red"]);
    expect(leftPartColours("", ["multicolor"])).toBeUndefined();
    expect(leftPartColours(null, null)).toBeUndefined();
  });

  it("names them beside the card's kept colour — words for one colour and for two, in print's order", () => {
    const one = keptPartFillNote({ color_identity: ["multicolor"], kept_part: { ...ICE, left_colors: ["red"] } }, ["cost"])!;
    expect(one).toContain("The left half's own color is red: its mana cost keeps to it.");
    const two = keptPartFillNote({ color_identity: ["multicolor"], kept_part: { ...HALL, left_colors: ["blue", "white", "multicolor"] } }, ["cost"])!;
    expect(two).toContain("The left door's own colors are white and blue: its mana cost keeps to them.");
    // A hand-made request's repeated colour is named once.
    const repeated = keptPartFillNote({ color_identity: ["multicolor"], kept_part: { ...ICE, left_colors: ["red", "red"] } }, ["cost"])!;
    expect(repeated).toContain("The left half's own color is red: its mana cost keeps to it.");
    // Never on a Colour fill: the colour is what is designed.
    expect(keptPartFillNote({ kept_part: { ...ICE, left_colors: ["red"] } }, [...COLOUR_FILL])).not.toContain("own color is");
  });
});

describe("the designer is told the right part is kept", () => {
  it("split, aftermath and Room each in their own words, with the kept part's name, cost and rules text", () => {
    const split = fillPromptNote({ title: "Fire", kept_part: ICE }, [...COLOUR_FILL]);
    expect(split).toContain("This card is a split card, and this fill designs its left half alone.");
    expect(split).toContain('Its right half is kept as it is and is not part of your output (title "Ice"; mana cost {1}{U}; rules text "Tap target permanent.\nDraw a card.").');
    expect(split).toContain("The left half's mana cost is its own: never the right half's cost, nor both added together.");
    expect(split).toContain("color_identity is the left half's own (the mana symbols of its own cost and rules text): the right half's color is added to the card's afterwards.");
    const aftermath = keptPartFillNote({ kept_part: RITE }, [...COLOUR_FILL])!;
    expect(aftermath).toContain("This card is an aftermath card, and this fill designs its top half alone. Its aftermath half is kept");
    const room = keptPartFillNote({ kept_part: HALL }, [...COLOUR_FILL])!;
    expect(room).toContain("This card is a Room, and this fill designs its left door alone. Its right door is kept");
  });

  it("a Cost fill with the card's colour kept: that colour covers both parts", () => {
    const note = keptPartFillNote({ color_identity: ["multicolor"], kept_part: HALL }, ["cost"])!;
    expect(note).toContain("The kept color identity is the whole card's and covers both doors: the left door's mana cost uses its own colors from it.");
    expect(note).not.toContain("color_identity is the left door's own");
  });

  it("an italic span's stars are never the AI's to read", () => {
    expect(keptPartFillNote({ kept_part: { kind: "split", rules_text: "Draw a card. *Quickly.*" } }, ["cost"])).toContain('rules text "Draw a card. Quickly."');
  });

  it("nothing for any other fill — the prompt is what it was", () => {
    const locked: CardFillLocked = { title: "Fire", cost: "{1}{R}" };
    expect(fillPromptNote({ ...locked, kept_part: ICE }, ["rules_text"])).toBe(fillPromptNote(locked, ["rules_text"]));
    expect(fillPromptNote({ ...locked, kept_part: ICE }, ["card_type", "color_identity", "cost"])).toBe(fillPromptNote(locked, ["card_type", "color_identity", "cost"]));
    expect(keptPartFillNote(locked, [...COLOUR_FILL])).toBeNull();
  });
});
