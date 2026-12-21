import { describe, expect, it } from "vitest";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { fillPromptNote, type CardFillLocked, type CardFillResult } from "@/lib/ai/card-fill-shared";
import { fillSendsKeptPart, isKeptPartKind, keptPartFillNote, withKeptPartColours, type KeptOtherPart } from "@/lib/ai/two-part-fill";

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

  it("the right part's colour is its cost's, its rules text's symbols and the part colour the card holds", () => {
    // No cost: its rules text's {U}.
    expect(fill({ color_identity: ["red"] }, { kind: "split", rules_text: "{U}: Draw a card." }).color_identity).toEqual(["red", "blue", "multicolor"]);
    // No cost or symbol: the part colour the card holds for it.
    expect(fill({ color_identity: ["red"] }, { kind: "split", title: "Ice", color_identity: ["blue"] }).color_identity).toEqual(["red", "blue", "multicolor"]);
    // A hybrid cost counts both its colours.
    expect(fill({ color_identity: ["red"] }, { kind: "split", cost: "{U/B}" }).color_identity).toEqual(["black", "red", "blue", "multicolor"]);
  });

  it("the left half's cost is the kept one when only the colour is designed", () => {
    const out = withKeptPartColours({ color_identity: ["red"] }, { cost: "{R}{R}", kept_part: ICE }, ["color_identity"], VERIFIED);
    expect(out).toMatchObject({ color_identity: ["red", "blue", "multicolor"], first_part_color: ["red"] });
  });

  it("a colour that already holds the right part's, or a bare gold, is left as designed", () => {
    const both: CardFillResult = { cost: "{1}{R}", color_identity: ["red", "blue", "multicolor"] };
    expect(withKeptPartColours(both, { kept_part: { ...ICE, part_color: undefined } }, [...COLOUR_FILL], VERIFIED)).toBe(both);
    const gold: CardFillResult = { cost: "{1}{R}", color_identity: ["multicolor"] };
    expect(withKeptPartColours(gold, { kept_part: { ...ICE, part_color: undefined } }, [...COLOUR_FILL], VERIFIED)).toBe(gold);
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

  it("with the look off, or on a frame that draws no part colour, only the whole colour moves", () => {
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, part_color: undefined })).toEqual({ cost: "{1}{R}", color_identity: ["red", "blue", "multicolor"] });
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, template: "m15" })).toEqual({ cost: "{1}{R}", color_identity: ["red", "blue", "multicolor"] });
    expect(fill({ cost: "{1}{R}", color_identity: ["red"] }, { ...ICE, template: undefined })).toEqual({ cost: "{1}{R}", color_identity: ["red", "blue", "multicolor"] });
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
