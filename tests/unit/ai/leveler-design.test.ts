import { describe, expect, it } from "vitest";
import fixture from "../scryfall/fixtures/leveler-printings.json";
import {
  LEVELER_SHAPE_RULES,
  isLevelerDesignShape,
  levelerDesignProblems,
  levelerFillNote,
  levelerFillText,
  repairLevelerText,
  sameLevelerShape,
} from "@/lib/ai/leveler-design";
import {
  autofixLayoutParts,
  layoutDesignPart,
  layoutFitOf,
  layoutFrameBrief,
  layoutHasSecondPart,
  layoutPrecheckError,
  lintLayoutDesign,
  type LayoutDesignCard,
} from "@/lib/ai/layout-design";
import { designedCardsSchema } from "@/lib/ai/card-design";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { LEVELER } from "./fixtures/layout-designs";

// ---------------------------------------------------------------------------
// TODO 4.5e, PR 2 — levelers in the AI engine, the pure half
// (lib/ai/leveler-design.ts): the shape the designer is told, the lint's
// errors, the machine fix (spellings and dashes, the ranges joined — never a
// level invented), the per-field fill that keeps the card's levels, the
// remix's guard, and the Leveler kind in the layout engine.
// ---------------------------------------------------------------------------

const LEVEL_UP = "Level up {1}{U} ({1}{U}: Put a level counter on this. Level up only as a sorcery.)";
const SHAPED = [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying", "LEVEL 4+", "3/4", "Flying", "Whenever this creature attacks, draw a card."].join("\n");
const printings = Object.values((fixture as { printings: Record<string, { oracle_text: string; type_line: string }> }).printings).filter((card) =>
  card.type_line.startsWith("Creature"),
);
const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => COLOURS.map((k) => frameComboKey(t as FrameTemplate, k))));
const designCard = (over: Partial<LayoutDesignCard> = {}): LayoutDesignCard => ({ ...(structuredClone(LEVELER) as unknown as LayoutDesignCard), ...over });

describe("the lint (levelerDesignProblems)", () => {
  it("passes every printed leveler's text, and the fixture's", () => {
    expect(printings.length).toBe(62);
    for (const card of printings) expect(levelerDesignProblems(card.oracle_text), card.oracle_text).toEqual([]);
    expect(isLevelerDesignShape(SHAPED)).toBe(true);
  });

  it("names a text with no Level up line", () => {
    expect(levelerDesignProblems(SHAPED.replace(`${LEVEL_UP}\n`, ""))[0]).toMatch(/opens with its Level up line/);
  });

  it("names a text that hasn't exactly two LEVEL lines", () => {
    const one = [LEVEL_UP, "LEVEL 1+", "2/3", "Flying"].join("\n");
    expect(levelerDesignProblems(one).join(" ")).toMatch(/exactly two LEVEL lines .* has 1/);
    expect(levelerDesignProblems(`${SHAPED}\nLEVEL 8+\n5/5`).join(" ")).toMatch(/has 3/);
    expect(levelerDesignProblems("Flying").join(" ")).toMatch(/has 0/);
  });

  it("names a LEVEL line with no power/toughness line under it", () => {
    expect(levelerDesignProblems(SHAPED.replace("LEVEL 4+\n3/4\n", "LEVEL 4+\n")).join(" ")).toMatch(/"LEVEL 4\+" needs its power\/toughness/);
  });

  it("names ranges that don't join up and rise", () => {
    expect(levelerDesignProblems(SHAPED.replace("LEVEL 4+", "LEVEL 5+")).join(" ")).toMatch(/starts right after the first one ends: "LEVEL 4\+"/);
    expect(levelerDesignProblems(SHAPED.replace("LEVEL 1-3", "LEVEL 3-1")).join(" ")).toMatch(/runs down/);
    expect(levelerDesignProblems(SHAPED.replace("LEVEL 1-3", "LEVEL 1+")).join(" ")).toMatch(/The first level is a range/);
    expect(levelerDesignProblems(SHAPED.replace("LEVEL 4+", "LEVEL 4-6")).join(" ")).toMatch(/The second level is open-ended/);
  });
});

describe("the machine fix (repairLevelerText) — spellings and dashes, never a level made up", () => {
  it("sets each level line, P/T line and the Level up line as print does", () => {
    const loose = ["level up 2 (2: Put a level counter on this. Level up only as a sorcery.)", "Level 1–3:", "2 / 3", "Flying", "Levels 4 or more", "3/4", "Trample"].join("\n");
    expect(repairLevelerText(loose)).toBe(["Level up {2} (2: Put a level counter on this. Level up only as a sorcery.)", "LEVEL 1-3", "2/3", "Flying", "LEVEL 4+", "3/4", "Trample"].join("\n"));
  });

  it("splits a P/T written on its level line's own row", () => {
    expect(repairLevelerText([LEVEL_UP, "LEVEL 1-3 2/3", "Flying", "Level 4+: 3/4"].join("\n"))).toBe([LEVEL_UP, "LEVEL 1-3", "2/3", "Flying", "LEVEL 4+", "3/4"].join("\n"));
  });

  it("joins the ranges up: the second starts right after the first ends", () => {
    expect(repairLevelerText(SHAPED.replace("LEVEL 4+", "LEVEL 6+"))).toBe(SHAPED);
    expect(repairLevelerText(SHAPED.replace("LEVEL 1-3", "LEVEL 1+"))).toBe(SHAPED);
    expect(repairLevelerText(SHAPED.replace("LEVEL 4+", "LEVEL 4-9"))).toBe(SHAPED);
  });

  it("never invents a level, a line or a number — and leaves every other line byte for byte", () => {
    const one = [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying"].join("\n");
    expect(repairLevelerText(one)).toBe(one);
    expect(repairLevelerText("Flying\nLevel 3")).toBe("Flying\nLevel 3");
    expect(repairLevelerText("Flying")).toBe("Flying");
    expect(isLevelerDesignShape(repairLevelerText(one))).toBe(false);
    for (const card of printings) expect(repairLevelerText(card.oracle_text)).toBe(card.oracle_text);
    const crlf = SHAPED.replace(/\n/g, "\r\n").replace("LEVEL 1-3", "Level 1–3");
    expect(repairLevelerText(crlf)).toBe(SHAPED.replace(/\n/g, "\r\n"));
  });
});

describe("the per-field fill of a leveler's rules text (levelerFillText)", () => {
  const designed = [LEVEL_UP, "LEVEL 2-5", "9/9", "Hexproof", "LEVEL 6+", "9/9", "Hexproof, haste"].join("\n");

  it("keeps the card's two levels — their lines and P/Ts byte for byte — and writes the Level up line and each level's abilities", () => {
    const current = "Level up {2}\r\nLEVEL 1-3\r\n2/3\r\n\r\nLEVEL 4+\r\n3/4\r\nFlying";
    expect(levelerFillText(current, designed)).toBe(`${LEVEL_UP}\r\nLEVEL 1-3\r\n2/3\r\nHexproof\r\nLEVEL 4+\r\n3/4\r\nHexproof, haste`);
  });

  it("writes a whole leveler text where the card has no levels yet", () => {
    expect(levelerFillText("", designed)).toBe(designed);
    expect(levelerFillText("Flying", designed)).toBe(designed);
  });

  it("repairs the designed text first, and refuses one out of shape (null: the fill is refused, nothing charged)", () => {
    expect(levelerFillText("", designed.replace("LEVEL 2-5", "Level 2–5"))).toBe(designed);
    expect(levelerFillText("", "Flying, vigilance")).toBeNull();
    expect(levelerFillText(SHAPED, [LEVEL_UP, "LEVEL 1-3", "2/3"].join("\n"))).toBeNull();
  });

  it("tells the designer the shape, and the levels to keep", () => {
    expect(levelerFillNote("")).toContain("write the WHOLE rules_text in that shape");
    const note = levelerFillNote(SHAPED);
    expect(note).toContain('"LEVEL 1-3" with 2/3 and "LEVEL 4+" with 3/4');
    expect(note).toContain("Keep those level lines and power/toughness lines exactly");
    expect(note.startsWith(LEVELER_SHAPE_RULES)).toBe(true);
  });
});

describe("the remix's guard (sameLevelerShape)", () => {
  it("holds a renamed text to the source's levels", () => {
    expect(sameLevelerShape(SHAPED, SHAPED.replace("this creature", "Tidewatch"))).toBe(true);
    expect(sameLevelerShape(SHAPED, SHAPED.replace("Flying\nWhenever", "LEVEL 9+\nWhenever"))).toBe(false);
    expect(sameLevelerShape(SHAPED, SHAPED.replace("LEVEL 4+", "LEVEL 5+"))).toBe(false);
  });
});

describe("the Leveler kind in the layout engine (lib/ai/layout-design.ts)", () => {
  it("has no second part and writes no field beside its text", () => {
    expect(layoutHasSecondPart("leveler")).toBe(false);
    expect(layoutDesignPart("leveler")).toBeNull();
    const card = designedCardsSchema(false, "leveler").shape.cards.element;
    expect(Object.keys(card.shape)).not.toContain("second_part");
    expect(Object.keys(card.shape)).not.toContain("saga");
  });

  it("briefs the designer with print's grammar — one colour sentence, no second part", () => {
    const brief = layoutFrameBrief("leveler", ["u", "w"]);
    expect(brief).toContain('"Leveler"');
    expect(brief).toContain(LEVELER_SHAPE_RULES);
    expect(brief).toContain("Its color must be blue or white");
    expect(brief).not.toContain("BOTH parts");
  });

  it("lints the levels as errors, and the base power / toughness", () => {
    expect(lintLayoutDesign(designCard(), "leveler")).toEqual({ errors: [], warnings: [] });
    const lint = lintLayoutDesign(designCard({ rules_text: "Flying", power: null }), "leveler");
    expect(lint.errors.map((e) => e.field)).toEqual(["rules_text", "rules_text", "power"]);
  });

  it("the autofix respells the levels, and makes none up", () => {
    const fixed = autofixLayoutParts(designCard({ rules_text: SHAPED.replace("LEVEL 1-3", "Level 1–3") }), "leveler");
    expect(fixed.rules_text).toBe(SHAPED);
    expect(autofixLayoutParts(designCard({ rules_text: "Flying" }), "leveler").rules_text).toBe("Flying");
  });

  it("lands a design on the leveler frame only in shape, verified in its colour", () => {
    const face = { ...designCard(), second_part: null };
    expect(layoutFitOf("leveler", face, EVERY)).toMatchObject({ ok: true });
    expect(layoutFitOf("leveler", { ...face, rules_text: "Flying" }, EVERY).ok).toBe(false);
    const blueOff = new Set([...EVERY].filter((key) => key !== "m15leveler/u"));
    expect(layoutFitOf("leveler", face, blueOff).ok).toBe(false);
  });

  it("refuses, before any model call, a kept text that is no leveler's levels", () => {
    const kept = (rules: string) => layoutPrecheckError({ kind: "leveler", want: ["title", "art"], lockedRules: rules, lockedColors: ["blue"], verifiedKeys: EVERY });
    expect(kept("Flying")).toMatch(/can't be a leveler's levels/);
    expect(kept(SHAPED)).toBeNull();
    expect(layoutPrecheckError({ kind: "leveler", want: ["rules_text"], lockedRules: "Flying", lockedColors: ["blue"], verifiedKeys: EVERY })).toBeNull();
  });
});

describe("a remix of the maker's own leveler card keeps the frame where the save's gates pass (PR 2)", () => {
  const source = {
    title: "Tidewatch Initiate",
    card_type: "creature",
    supertype: null,
    subtypes: ["Merfolk", "Wizard"],
    color_identity: ["blue"],
    rules_text: SHAPED,
    frame_style: { template: "m15leveler", finish: "regular" },
    back_face: null,
  };

  it("keeps m15leveler where it is verified in the card's colour, else lands as any card does", () => {
    expect(ownCardRemixFrame(source as never, EVERY, {}).frame_template).toBe("m15leveler");
    const blueOff = new Set([...EVERY].filter((key) => key !== "m15leveler/u"));
    expect(ownCardRemixFrame(source as never, blueOff, {}).frame_template).toBeUndefined();
  });
});
