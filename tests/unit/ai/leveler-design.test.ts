import { describe, expect, it } from "vitest";
import fixture from "../scryfall/fixtures/leveler-printings.json";
import {
  LEVELER_SHAPE_RULES,
  isLevelerDesignShape,
  isLevelerStructureLine,
  levelerDesignProblems,
  levelerFillNote,
  levelerFillRefusal,
  levelerFillText,
  repairLevelerText,
  sameLevelerShape,
} from "@/lib/ai/leveler-design";
import { levelLineOf } from "@/lib/cards/leveler";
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

describe("the machine fix's edge cases and its properties, fuzzed (#861 round 2)", () => {
  it("reads a cost of one or two digits only, and never eats the space before something that isn't one", () => {
    expect(repairLevelerText("level up 100")).toBe("Level up 100");
    expect(repairLevelerText("Level up 12")).toBe("Level up {12}");
    expect(repairLevelerText("level up 2x")).toBe("Level up 2x");
    expect(repairLevelerText("Level up — {2}")).toBe("Level up — {2}");
    expect(repairLevelerText("Level up (2)")).toBe("Level up (2)");
    expect(repairLevelerText("level  up")).toBe("Level up");
    expect(repairLevelerText("Level up{2}{U} (…)")).toBe("Level up {2}{U} (…)");
    // (…and a level line's numbers are read whole: found by the fuzz below.)
    expect(repairLevelerText("Level 9 – 10 / X")).toBe("Level 9 – 10 / X");
    expect(repairLevelerText("Level 9 – 10 0/X")).toBe("LEVEL 9-10\n0/X");
  });

  it("never joins a second range past the last level a LEVEL line can name", () => {
    const at99 = [LEVEL_UP, "LEVEL 1-99", "2/3", "LEVEL 7+", "3/4"].join("\n");
    expect(repairLevelerText(at99)).toBe(at99);
    expect(repairLevelerText(repairLevelerText(at99))).toBe(at99);
    // (…98 still joins: "LEVEL 99+" is a level line.)
    expect(repairLevelerText(at99.replace("1-99", "1-98"))).toBe(at99.replace("1-99", "1-98").replace("LEVEL 7+", "LEVEL 99+"));
  });

  it("over 40,000 texts: idempotent, never a line dropped, never a LEVEL line added, never a number not derived from the text", () => {
    // A seeded generator (mulberry32): the same 40,000 texts every run.
    let seed = 0x4c45_5645;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)]!;
    const num = () => String(pick([0, 1, 2, 3, 4, 5, 7, 9, 10, 12, 98, 99, 100, 101, 120]));
    const word = (text: string) => [...text].map((c) => (rand() < 0.5 ? c.toUpperCase() : c.toLowerCase())).join("");
    const space = () => pick(["", " ", "  ", "\t"]);
    const pt = () => `${pick(["0", "1", "2", "10", "X", "*", "+1", "−1", "100"])}${space()}/${space()}${pick(["0", "1", "3", "12", "X", "*", "+1"])}`;
    const lines = [
      () => `${word(pick(["level", "levels", "LEVEL"]))}${pick([" ", "  "])}${num()}${space()}${pick(["-", "–", "—", " to ", "+", " or more", " or higher", "", " "])}${pick(["", num()])}${pick(["", ":", "."])}${pick(["", ` ${pt()}`])}`,
      () => pt(),
      () => `${word("level")}${pick([" ", "  "])}${word("up")}${pick(["", " ", "  "])}${pick(["", "2", "12", "100", "{2}", "{1}{U}", "— {2}", "(2)", "2x", "{X}"])}${pick(["", " ({2}: Put a level counter on this. Level up only as a sorcery.)", ".", " and more"])}`,
      () => pick(["Flying", "First strike", "", "Whenever this creature attacks, draw a card.", "LEVEL", "Level", "level 3", "Put a level counter on it.", "3", "Level up"]),
    ];
    const integers = (text: string) => (text.match(/\d+/g) ?? []).map(Number);
    const levelLines = (text: string) => text.split(/\r\n|\r|\n/).filter((line) => levelLineOf(line) !== null).length;
    const levelish = (text: string) => text.split(/\r\n|\r|\n/).filter((line) => /\blevels?\s+\d/i.test(line)).length;
    // (Plain checks, one expect at the end: 40,000 expects are slow on a
    // busy runner.)
    const failures: string[] = [];
    for (let i = 0; i < 40_000; i += 1) {
      const count = 1 + Math.floor(rand() * 9);
      let text = "";
      for (let k = 0; k < count; k += 1) text += pick(lines)() + (k === count - 1 ? "" : pick(["\n", "\n", "\r\n", "\r"]));
      const once = repairLevelerText(text);
      const at = JSON.stringify(text);
      if (repairLevelerText(once) !== once) failures.push(`not idempotent: ${at}`);
      if (once.split(/\r\n|\r|\n/).length < text.split(/\r\n|\r|\n/).length) failures.push(`a line dropped: ${at}`);
      if (levelLines(once) > levelish(text)) failures.push(`a LEVEL line added: ${at}`);
      const from = new Set(integers(text));
      for (const n of integers(once)) {
        if (!(from.has(n) || from.has(n - 1) || from.has(n + 1))) failures.push(`${n} not derived: ${JSON.stringify(once)} from ${at}`);
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  }, 60_000);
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

describe("a card whose own levels the fill won't guess at — refused, never rewritten (#861 round 2)", () => {
  const designed = [LEVEL_UP, "LEVEL 2-5", "9/9", "Hexproof", "LEVEL 6+", "9/9", "Hexproof, haste"].join("\n");
  /** Three LEVEL lines: the third (with its P/T and abilities) was read as
   *  the second level's abilities and replaced. */
  const THREE = [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying", "LEVEL 4-6", "3/4", "Flying", "LEVEL 7+", "5/5", "Trample"].join("\n");
  /** One LEVEL line: read as "no levels", its LEVEL and P/T lines replaced. */
  const ONE = [LEVEL_UP, "LEVEL 1-3", "2/3", "Flying"].join("\n");
  /** Two LEVEL lines, the first with no P/T line under it: accepted out of
   *  shape. */
  const BARE = [LEVEL_UP, "LEVEL 1-3", "Flying", "LEVEL 4+", "3/4", "Trample"].join("\n");

  it.each([
    ["three LEVEL lines", THREE, /it has 3 LEVEL lines, and a leveler has two\./],
    ["one LEVEL line", ONE, /it has one LEVEL line, and a leveler has two\./],
    ["a LEVEL line with no P/T line", BARE, /"LEVEL 1-3" has no power\/toughness line under it\./],
  ])("%s: no text comes back (the fill is refused), and the refusal says what to fix", (_name, current, problem) => {
    expect(levelerFillText(current, designed)).toBeNull();
    const refusal = levelerFillRefusal(current);
    expect(refusal).toMatch(/^Fix this card's levels first: /);
    expect(refusal).toMatch(problem);
    expect(refusal).toMatch(/Nothing was charged\.$/);
    expect(levelerFillRefusal(current, true)).toMatch(/Nothing was applied and nothing was charged\.$/);
  });

  it("a card with its two levels and their P/Ts, or with no LEVEL line, is filled — and no LEVEL or P/T line of it is ever touched", () => {
    expect(levelerFillRefusal(SHAPED)).toBeNull();
    expect(levelerFillRefusal("")).toBeNull();
    expect(levelerFillRefusal("Flying")).toBeNull();
    const out = levelerFillText(SHAPED, designed)!;
    const structure = (text: string) => text.split("\n").filter((line) => levelLineOf(line) !== null || /^\d+\/\d+$/.test(line));
    expect(structure(out)).toEqual(structure(SHAPED));
  });
});

describe("the remix's guard (sameLevelerShape)", () => {
  it("holds a renamed text to the source's levels", () => {
    expect(sameLevelerShape(SHAPED, SHAPED.replace("this creature", "Tidewatch"))).toBe(true);
    expect(sameLevelerShape(SHAPED, SHAPED.replace("Flying\nWhenever", "LEVEL 9+\nWhenever"))).toBe(false);
    expect(sameLevelerShape(SHAPED, SHAPED.replace("LEVEL 4+", "LEVEL 5+"))).toBe(false);
  });

  it("holds it to its P/T lines and its Level up line too — a card titled \"3\" renamed everywhere fails (#861 round 2)", () => {
    expect(sameLevelerShape(SHAPED, SHAPED.replace("2/3", "2/Remixed Name"))).toBe(false);
    expect(sameLevelerShape(SHAPED, SHAPED.replace("3/4", "Remixed Name/4"))).toBe(false);
    expect(sameLevelerShape(SHAPED, SHAPED.replace("Level up {1}{U}", "Level up {Remixed Name}{U}"))).toBe(false);
    // The lines it reads are the ones the renaming leaves alone.
    expect(["LEVEL 1-3", "3/3", "Level up {3} ({3}: Put a level counter on this.)", "  2 / 3 "].every(isLevelerStructureLine)).toBe(true);
    expect(["Flying", "Whenever 3 attacks, draw a card.", "Level 3"].some(isLevelerStructureLine)).toBe(false);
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
