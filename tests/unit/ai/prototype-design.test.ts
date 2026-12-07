import { describe, expect, it } from "vitest";
import fixture from "../scryfall/fixtures/prototype-printings.json";
import {
  PROTOTYPE_JUDGE_RULE,
  PROTOTYPE_SHAPE_RULES,
  isPrototypeStructureLine,
  prototypeDesignProblems,
  prototypeDesignWarnings,
  prototypeFillColors,
  prototypeFillNote,
  prototypeFillText,
  prototypeTextProblems,
  repairPrototypeText,
  samePrototypeShape,
} from "@/lib/ai/prototype-design";
import {
  autofixLayoutFront,
  autofixLayoutParts,
  layoutDesignPart,
  layoutFitOf,
  layoutFrameBrief,
  layoutHasSecondPart,
  layoutPrecheckError,
  lintLayoutDesign,
  normalizeLayoutDesign,
  type LayoutDesignCard,
} from "@/lib/ai/layout-design";
import { lintCardDesign } from "@/lib/ai/mtg-rules";
import { designedCardsSchema } from "@/lib/ai/card-design";
import { applyRemixNames } from "@/lib/ai/remix-names";
import { PROTOTYPE_REMINDER, parsePrototypeText, prototypeLineOf } from "@/lib/cards/prototype";
import { prototypeFrameFits } from "@/lib/cards/prototype-frame";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { PROTOTYPE } from "./fixtures/layout-designs";

// ---------------------------------------------------------------------------
// TODO 4.7, the Prototype frame's AI PR — prototypes in the AI engine, the
// pure half (lib/ai/prototype-design.ts): the shape the designer is told,
// the lint's errors and warnings, the machine fix (the Prototype line's
// spelling, its reminder and its place — never a line invented), the
// per-field fill that keeps the card's own Prototype line, the remix's
// guard, and the Prototype kind in the layout engine.
// ---------------------------------------------------------------------------

const LINE = `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}`;
const SHAPED = `${LINE}\nVigilance`;
type Printing = { name: string; set: string; collector_number: string; oracle_text: string; mana_cost: string };
const printings = Object.values((fixture as unknown as { printings: Record<string, Printing> }).printings);
const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => COLOURS.map((k) => frameComboKey(t as FrameTemplate, k))));
const designCard = (over: Partial<LayoutDesignCard> = {}): LayoutDesignCard => ({ ...(structuredClone(PROTOTYPE) as unknown as LayoutDesignCard), ...over });

describe("what the designer and the judge are told", () => {
  it("print's shape: an Artifact Creature, the Prototype line first and word for word, its colour the prototype's", () => {
    expect(PROTOTYPE_SHAPE_RULES).toContain('supertype "Artifact"');
    expect(PROTOTYPE_SHAPE_RULES).toContain(`its FIRST line is the Prototype line, word for word: "${LINE}"`);
    expect(PROTOTYPE_SHAPE_RULES).toContain("color_identity is the prototype cost's color");
    expect(layoutFrameBrief("prototype").includes(PROTOTYPE_SHAPE_RULES)).toBe(true);
    expect(PROTOTYPE_JUDGE_RULE).toContain("the Prototype line first");
  });

  it("is a creature with no field beside its rules text: no second part, no rows", () => {
    expect(layoutHasSecondPart("prototype")).toBe(false);
    expect(layoutDesignPart("prototype")).toBeNull();
    const shape = designedCardsSchema(false, "prototype").shape.cards.element.shape as Record<string, unknown>;
    expect("second_part" in shape || "saga" in shape || "back_face" in shape).toBe(false);
  });
});

describe("the lint (prototypeTextProblems / prototypeDesignProblems)", () => {
  it("passes every printed prototype's text (the Alchemy ones print no reminder), and the fixture design", () => {
    expect(printings.length).toBe(49);
    for (const card of printings) expect(prototypeTextProblems(card.oracle_text), `${card.set} #${card.collector_number}`).toEqual([]);
    const design = normalizeLayoutDesign(designCard(), "prototype");
    expect(prototypeDesignProblems(design)).toEqual([]);
    expect(prototypeDesignWarnings(design)).toEqual([]);
    expect(lintLayoutDesign(design, "prototype")).toEqual({ errors: [], warnings: [] });
    expect(lintCardDesign(design).errors).toEqual([]);
  });

  it("names a text with no Prototype line (an empty band)", () => {
    expect(prototypeTextProblems("Vigilance")[0]).toMatch(/opens with its Prototype line, word for word/);
    expect(prototypeTextProblems("")[0]).toMatch(/opens with its Prototype line/);
    expect(prototypeTextProblems("Prototype — a smaller version")[0]).toMatch(/opens with its Prototype line/);
  });

  it("names a second Prototype line, a cost with no colour and a cost too wide for print's longest box", () => {
    expect(prototypeTextProblems(`${SHAPED}\n${LINE}`)).toEqual(["A prototype has ONE Prototype line."]);
    expect(prototypeTextProblems(SHAPED.replace("{1}{W}", "{3}")).join(" ")).toMatch(/names no color/);
    expect(prototypeTextProblems(SHAPED.replace("{1}{W}", "{1}{W}{W}{W}{W}{W}")).join(" ")).toMatch(/too wide for print's longest cost box/);
    // Five plain symbols fit; three hybrids among five don't (the box's rule).
    expect(prototypeTextProblems(SHAPED.replace("{1}{W}", "{1}{W}{W}{W}{W}"))).toEqual([]);
    expect(prototypeTextProblems(SHAPED.replace("{1}{W}", "{1}{W/U}{W/U}{W/U}{W}")).join(" ")).toMatch(/too wide/);
  });

  it("holds a design to the Artifact word and the prototype's colour (gold for two or more)", () => {
    expect(prototypeDesignProblems(designCard({ supertype: null })).join(" ")).toMatch(/Artifact Creature/);
    expect(prototypeDesignProblems(designCard({ supertype: "Legendary Artifact" }))).toEqual([]);
    expect(prototypeDesignProblems(designCard({ color_identity: ["blue"] }))).toEqual([
      'A prototype card is its prototype\'s color: color_identity ["white"] (the band is printed in it).',
    ]);
    const gold = SHAPED.replace("{1}{W}", "{1}{W}{U}");
    expect(prototypeDesignProblems(designCard({ rules_text: gold, color_identity: ["multicolor"] }))).toEqual([]);
    expect(prototypeDesignProblems(designCard({ rules_text: gold, color_identity: ["white", "blue", "multicolor"] })).join(" ")).toMatch(/\["multicolor"\]/);
  });

  it("warns — never refuses — a coloured card cost and a prototype that isn't the cheaper cast", () => {
    expect(prototypeDesignWarnings({ cost: "{4}{W}", rules_text: SHAPED })).toEqual(["A prototype's own mana cost is generic, as print's ({7}): its color is the prototype's."]);
    expect(prototypeDesignWarnings({ cost: "{2}", rules_text: SHAPED })[0]).toMatch(/mana value 2\) is the cheaper way/);
    expect(prototypeDesignWarnings({ cost: "{6}", rules_text: SHAPED })).toEqual([]);
    const lint = lintLayoutDesign(designCard({ cost: "{1}{W}" }), "prototype");
    expect(lint.errors).toEqual([]);
    expect(lint.warnings.map((w) => w.field)).toEqual(["cost", "balance"]);
  });

  it("needs the card's own power and toughness", () => {
    expect(lintLayoutDesign(designCard({ power: null }), "prototype").errors.map((e) => e.message)).toContain("A prototype is a creature: it needs its own power and toughness.");
  });
});

describe("the machine fix (repairPrototypeText) — print's spelling and place, never a line made up", () => {
  it("sets the Prototype line as print does: the cost's letters, the dash, print's reminder word for word", () => {
    expect(repairPrototypeText("Prototype: {1}{w}, 2/2\nVigilance")).toBe(SHAPED);
    expect(repairPrototypeText("prototype {1}{W} 2/2\nVigilance")).toBe(SHAPED);
    expect(repairPrototypeText("Prototype {1}{W} - 2/2 (You may cast it smaller.)\nVigilance")).toBe(SHAPED);
    expect(repairPrototypeText("Prototype {1}{W} — 2/2\nVigilance")).toBe(SHAPED);
    expect(repairPrototypeText("PROTOTYPE {1}{W} — x/*\nVigilance")).toBe(SHAPED.replace("2/2", "X/*"));
  });

  it("moves the line to the top, every other line as it was", () => {
    expect(repairPrototypeText(`Vigilance\n${LINE}\nTrample`)).toBe(`${LINE}\nVigilance\nTrample`);
    expect(repairPrototypeText(`\n\n${LINE}\nVigilance`)).toBe(SHAPED);
    expect(repairPrototypeText(`Vigilance\r\nprototype {1}{W} - 2/2`)).toBe(`${LINE}\nVigilance`);
  });

  it("never invents a line, a cost or a number; leaves a text in shape — every printing — byte for byte; idempotent", () => {
    for (const text of ["Vigilance", "", "Prototype", "Prototype 1W — 2/2", "Prototype {1}{W} — two/two", "Cast it as a prototype for {1}{W}."]) {
      expect(repairPrototypeText(text)).toBe(text);
    }
    for (const card of printings.filter((p) => p.oracle_text.includes(PROTOTYPE_REMINDER))) expect(repairPrototypeText(card.oracle_text)).toBe(card.oracle_text);
    expect(repairPrototypeText(SHAPED.replace("\n", "\r\n"))).toBe(SHAPED.replace("\n", "\r\n"));
    // (An Alchemy printing's line gains print's reminder.)
    const alchemy = printings.find((p) => !p.oracle_text.includes(PROTOTYPE_REMINDER))!;
    const fixed = repairPrototypeText(alchemy.oracle_text);
    expect(parsePrototypeText(fixed).prototype?.reminder).toBe(PROTOTYPE_REMINDER);
    expect(parsePrototypeText(fixed).rest).toBe(parsePrototypeText(alchemy.oracle_text).rest);
    for (const text of ["Prototype: {1}{w}, 2/2\nVigilance", `Vigilance\n${LINE}`, "x\n\nprototype {2}{u}{u} 3/3 (old)\r\ny", SHAPED]) {
      expect(repairPrototypeText(repairPrototypeText(text)), text).toBe(repairPrototypeText(text));
    }
  });

  it("is applied to a DESIGN before the lint (normalizeLayoutDesign), and the autofix gives it the Artifact word and the prototype's colour", () => {
    const loose = designCard({ rules_text: "Vigilance\nprototype: {1}{w}, 2/2" });
    expect(normalizeLayoutDesign(loose, "prototype").rules_text).toBe(SHAPED);
    // (Every other kind's design is the same object.)
    const plain = designCard();
    expect(normalizeLayoutDesign(plain, "adventure")).toBe(plain);
    const broken = designCard({ supertype: null, color_identity: ["blue"] });
    expect(lintLayoutDesign(broken, "prototype").errors.length).toBe(2);
    const fixed = autofixLayoutParts(autofixLayoutFront(broken, "prototype"), "prototype");
    expect(fixed.supertype).toBe("Artifact");
    expect(fixed.color_identity).toEqual(["white"]);
    expect(lintLayoutDesign(fixed, "prototype").errors).toEqual([]);
    // A text with no Prototype line stays as short as it was — and off the frame.
    const none = autofixLayoutParts(designCard({ rules_text: "Vigilance" }), "prototype");
    expect(none.rules_text).toBe("Vigilance");
    expect(lintLayoutDesign(none, "prototype").errors.length).toBeGreaterThan(0);
  });
});

describe("the per-field fill of a prototype's rules text (prototypeFillText)", () => {
  const designed = `Prototype {2}{U} — 1/1 ${PROTOTYPE_REMINDER}\nFlying\nWhen this creature enters, draw a card.`;

  it("keeps the card's own Prototype line — its characters, line end and place — and writes the box under it", () => {
    const current = `prototype {1}{W} - 2/2\r\nVigilance`;
    expect(prototypeFillText(current, designed)).toBe(`prototype {1}{W} - 2/2\r\nFlying\nWhen this creature enters, draw a card.`);
    expect(prototypeFillText(SHAPED, "Flying")).toBe(`${LINE}\nFlying`);
    expect(prototypeLineOf(prototypeFillText(SHAPED, designed)!.split("\n")[0]!)?.cost).toBe("{1}{W}");
  });

  it("writes a whole prototype's text where the card has no Prototype line yet — in shape, or refused (null: nothing charged)", () => {
    expect(prototypeFillText("", designed)).toBe(designed);
    expect(prototypeFillText("Vigilance", "flying\nPrototype: {2}{u}, 1/1")).toBe(`Prototype {2}{U} — 1/1 ${PROTOTYPE_REMINDER}\nflying`);
    expect(prototypeFillText("", "Flying")).toBeNull();
    expect(prototypeFillText("", designed.replace("{2}{U}", "{4}"))).toBeNull();
    // (…and never a second Prototype line written into a card's box.)
    expect(prototypeFillText(SHAPED, `${designed}\nPrototype {3}{U} — 2/2`)).toBeNull();
  });

  it("the colour a fill writes is the prototype's; with no colour named, as it was", () => {
    expect(prototypeFillColors(SHAPED, ["blue"])).toEqual(["white"]);
    expect(prototypeFillColors("Vigilance", ["blue"])).toEqual(["blue"]);
  });

  it("tells the designer the shape, and the line to keep", () => {
    expect(prototypeFillNote("")).toContain("write the WHOLE rules_text in that shape, the Prototype line first");
    const note = prototypeFillNote(SHAPED);
    expect(note).toContain(`already has its prototype: "${LINE}"`);
    expect(note).toContain("Keep that line exactly as it is, first");
    expect(note.startsWith(PROTOTYPE_SHAPE_RULES)).toBe(true);
  });
});

describe("the remix's renamed text", () => {
  it("never renames on the Prototype line — a card titled \"2\" keeps its 2/2 and its {2}", () => {
    const text = `Prototype {2}{W} — 2/2 ${PROTOTYPE_REMINDER}\nWhen 2 enters, you gain 2 life.`;
    expect(isPrototypeStructureLine(text.split("\n")[0]!)).toBe(true);
    expect(isPrototypeStructureLine("When 2 enters, you gain 2 life.")).toBe(false);
    const named = applyRemixNames({ title: "2", rules_text: text }, { title: "Brass Warden" }, { keepLine: isPrototypeStructureLine });
    expect(named.ok && named.rules_text).toBe(`Prototype {2}{W} — 2/2 ${PROTOTYPE_REMINDER}\nWhen Brass Warden enters, you gain Brass Warden life.`);
    expect(samePrototypeShape(text, named.ok ? named.rules_text : null)).toBe(true);
    // Without the guard's keepLine the renaming would have rewritten it.
    const loose = applyRemixNames({ title: "2", rules_text: text }, { title: "Brass Warden" });
    expect(samePrototypeShape(text, loose.ok ? loose.rules_text : null)).toBe(false);
  });

  it("the guard: the same Prototype lines, character for character, in order", () => {
    expect(samePrototypeShape(SHAPED, SHAPED.replace("Vigilance", "Trample"))).toBe(true);
    expect(samePrototypeShape(SHAPED, "Vigilance")).toBe(false);
    expect(samePrototypeShape(SHAPED, SHAPED.replace("2/2", "3/3"))).toBe(false);
    expect(samePrototypeShape("Vigilance", "Prototype {1}{W} — 2/2\nVigilance")).toBe(false);
    // A source with no Prototype line has no shape to keep on the frame (the
    // #878 check): never "the same" — the band would print empty.
    expect(samePrototypeShape("Vigilance", "Vigilance")).toBe(false);
    expect(samePrototypeShape("", "")).toBe(false);
    expect(samePrototypeShape(null, null)).toBe(false);
  });
});

describe("a kept text, and the plan's fit", () => {
  it("a kept rules text that is no prototype's, or a prototype of another colour than the one kept, is refused before any model call", () => {
    const at = (lockedRules: string, lockedColors: string[] | null = null, want = ["card_type", "title"]) =>
      layoutPrecheckError({ kind: "prototype", want, lockedRules, lockedColors: lockedColors as never, verifiedKeys: EVERY });
    expect(at("Vigilance")).toMatch(/^The rules text you kept can't be a prototype's — A prototype's rules text opens with its Prototype line/);
    expect(at("Vigilance")).toContain("No credits were used.");
    expect(at(SHAPED)).toBeNull();
    expect(at(SHAPED, ["white"])).toBeNull();
    expect(at(SHAPED, ["blue"])).toBe("The prototype you kept is white, and a prototype card is its prototype's color. Tick Colors so the AI follows it, or change the prototype's cost. No credits were used.");
    // Colours written: the AI follows the line.
    expect(at(SHAPED, ["blue"], ["card_type", "color_identity"])).toBeNull();
    // Rules written: nothing to check.
    expect(at("Vigilance", ["blue"], ["card_type", "rules_text"])).toBeNull();
  });

  it("fits where the frame is verified in the prototype's colour, never with the text out of shape", () => {
    const face = { ...normalizeLayoutDesign(designCard(), "prototype"), second_part: null };
    expect(layoutFitOf("prototype", face, EVERY)).toEqual({ ok: true, reason: null, partColour: {} });
    const noWhite = new Set([...EVERY].filter((key) => key !== "prototype/w"));
    expect(layoutFitOf("prototype", face, noWhite).ok).toBe(false);
    expect(layoutFitOf("prototype", { ...face, rules_text: "Vigilance" }, EVERY)).toMatchObject({ ok: false, reason: expect.stringContaining("Prototype line") });
    expect(layoutFitOf("prototype", { ...face, card_type: "artifact", power: null, toughness: null }, EVERY).ok).toBe(false);
  });

  it("resolveGeneratedFrame's gate: the frame only for a text it draws as print does", () => {
    expect(prototypeFrameFits("m15", "Vigilance")).toBe(true);
    expect(prototypeFrameFits("prototype", SHAPED)).toBe(true);
    expect(prototypeFrameFits("prototype", "Vigilance")).toBe(false);
    expect(prototypeFrameFits("prototype", SHAPED.replace("{1}{W}", "{3}"))).toBe(false);
    expect(prototypeFrameFits("prototype", SHAPED.replace("{1}{W}", "{1}{W}{W}{W}{W}{W}"))).toBe(false);
  });
});
