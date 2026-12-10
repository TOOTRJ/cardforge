import { describe, expect, it } from "vitest";
import { frameBrief, frameFitOf } from "@/lib/ai/frame-brief";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { EMBLEM_UNFILLED_FIELDS, fillHiddenFieldsFor } from "@/lib/ai/card-fill-shared";
import { CASE_SHAPE_RULES, CLASS_SHAPE_RULES } from "@/lib/ai/class-case-design";
import { CLASS_CASE_WORDS, isClassCaseFrame } from "@/lib/cards/class-frame";
import { subtypeDressOf } from "@/lib/creator/card-kinds";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { colorHintsForFrame, resolveDeckCardFrame, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import printingsFixture from "@/tests/unit/scryfall/fixtures/class-case-printings.json";
import mainLandings from "./fixtures/class-case-ai-main.json";
import { aiLandings } from "./class-case-ai-landings";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 4 — the AI and the Class and Case frames (owner answers
// 2026-12-09, all sixteen as recommended). PR 1 kept the AI off both frames
// (the #858 check: `withoutClassCaseFrames`, no brief naming the words, no
// rules fill) and held every AI landing of a design that says Class or Case
// to main's (fixtures/class-case-ai-main.json, recorded on main fb08877a0).
// PR 4 teaches the designer print's grammar, so those landings MOVE ON
// PURPOSE — and only these ways:
//   • the dialog offers the four frames as the Enchantment kind's frames
//     (Q2 (a)), in print's colours (Q16 (a): a Case never gold, a textured
//     look one colour);
//   • another frame's brief names Class / Case only where saying it would
//     really move the card (Q3 (a)): an enchantment on M15 or the Nyx dress,
//     the dress published in a colour the design may have;
//   • a design in the grammar, with no Creature word, lands on its frame
//     where verified in its colour — the textured look first for a new card
//     (Q5 (a)), a plain frame asked for by name sticking; a Case never gold;
//   • a remix of a printing lands where its import lands (Q14 (a));
//   • the per-field rules fill is offered on the frames (Q6 (a)).
// Every other landing of the matrix is main's, byte for byte.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const STATES: [string, Parameters<typeof frameBrief>[3]][] = [
  ["no published map", undefined],
  ["nothing verified", { verifiedKeys: new Set(), colorKeys: KEYS }],
  ["everything verified", { verifiedKeys: ALL, colorKeys: KEYS }],
  ["everything verified, white only", { verifiedKeys: ALL, colorKeys: ["w"] }],
  ["only the textured Class, blue", { verifiedKeys: new Set(["m15/u", "m15nyx/u", "classnyx/u"]), colorKeys: ["u"] }],
  ["the Case in gold only", { verifiedKeys: new Set(["m15/m", "case/m"]), colorKeys: ["m"] }],
];
const CLASS_LOOKS = ["class", "case", "classnyx", "casenyx"];
/** Print's colours of each look (Q16 (a)). */
const PRINT_COLOURS: Record<string, string[]> = {
  class: KEYS,
  case: ["w", "u", "b", "r", "g", "c"],
  classnyx: ["w", "u", "b", "r", "g"],
  casenyx: ["w", "u", "b", "r", "g"],
};
const DRESS_OF: Record<string, string[]> = { Class: ["class", "classnyx"], Case: ["case", "casenyx"] };

describe("the AI is taught both frames (PR 4)", () => {
  it("holds the words to the frames' own subtype dresses", () => {
    expect([...CLASS_CASE_WORDS].sort()).toEqual([subtypeDressOf("class"), subtypeDressOf("case")].sort());
    expect(FRAME_TEMPLATE_VALUES.filter(isClassCaseFrame).sort()).toEqual(["case", "casenyx", "class", "classnyx"]);
  });

  it("names Class or Case in another frame's brief ONLY where saying it would move the card (owner Q3 (a)) — an enchantment on M15 or Nyx, the dress published in a colour the design may have", () => {
    let briefs = 0;
    let named = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (isClassCaseFrame(template)) continue;
      for (const cardType of CARD_TYPE_VALUES) {
        for (const [state, published] of STATES) {
          for (const colorKeys of [undefined, KEYS]) {
            const brief = frameBrief(template, cardType, colorKeys, published);
            briefs += 1;
            for (const word of CLASS_CASE_WORDS) {
              const moves =
                cardType === "enchantment" &&
                (template === "m15" || template === "m15nyx") &&
                (!published || published.colorKeys.some((key) => DRESS_OF[word]!.some((dress) => PRINT_COLOURS[dress]!.includes(key) && published.verifiedKeys.has(`${dress}/${key}`))));
              expect(brief.includes(`"${word}"`), `${template} ${cardType} ${state} ${word}`).toBe(moves);
              if (moves) named += 1;
            }
          }
        }
      }
    }
    expect(briefs).toBeGreaterThan(7000);
    // (main named the words nowhere; #858's first cut named them in 308 of
    // 5,110 briefs, on every card type.)
    expect(named).toBe(28);
  });

  it("a Class / Case frame's own brief is print's grammar, the other word forbidden", () => {
    const klass = frameBrief("class", "enchantment", undefined, { verifiedKeys: ALL, colorKeys: ["w"] });
    expect(klass).toContain(CLASS_SHAPE_RULES);
    expect(klass).toContain('Its subtypes must include "Class".');
    expect(klass).toMatch(/Its subtypes must NOT include [^.]*"Case"\./);
    expect(klass).not.toContain(CASE_SHAPE_RULES);
    const kase = frameBrief("casenyx", "enchantment", undefined, { verifiedKeys: ALL, colorKeys: ["u"] });
    expect(kase).toContain(CASE_SHAPE_RULES);
    expect(kase).toMatch(/Its subtypes must NOT include [^.]*"Class"\./);
    // (A free colour is held to print's: never gold for a Case.)
    expect(frameBrief("case", "enchantment", ["w", "u", "c"], { verifiedKeys: ALL, colorKeys: ["w", "u", "c"] })).toContain("Its color must be white or blue or colorless");
  });

  it("offers the four frames as the Enchantment kind's frames (owner Q2 (a)) in print's colours, and to no other kind", () => {
    for (const kind of AI_DIALOG_KINDS) {
      const offered = aiFrameOptions(kind, ALL, null);
      const looks = offered.filter((option) => isClassCaseFrame(option.template));
      if (kind !== "enchantment") {
        expect(looks, kind).toEqual([]);
        continue;
      }
      expect(Object.fromEntries(looks.map((option) => [option.template, option.colorKeys]))).toEqual({
        class: KEYS,
        case: ["w", "u", "b", "r", "g", "c"],
        classnyx: ["w", "u", "b", "r", "g"],
        casenyx: ["w", "u", "b", "r", "g"],
      });
    }
    // A pinned gold card: the Case is an off chip, the Class is not.
    const gold = aiFrameOptions("enchantment" as never, ALL, "m");
    expect(gold.find((o) => o.template === "case")!.offReason).toBe("Not published in multicolor yet");
    expect(gold.find((o) => o.template === "class")!.offReason).toBeNull();
    // Nothing verified: nothing offered.
    expect(aiFrameOptions("enchantment" as never, new Set(["m15/w"]), null).filter((o) => isClassCaseFrame(o.template))).toEqual([]);
  });

  it("offers the rules-text fill on a Class or Case frame (owner Q6 (a)) — the emblem's hidden fields unchanged", () => {
    for (const template of CLASS_LOOKS) expect(fillHiddenFieldsFor("enchantment", template)).toBeUndefined();
    expect(fillHiddenFieldsFor("emblem", "emblem")).toBe(EMBLEM_UNFILLED_FIELDS);
  });
});

const PRINTINGS = (printingsFixture as unknown as { printings: Record<string, ScryfallCard> }).printings;
const branch = aiLandings(PRINTINGS);
const main = (mainLandings as { landings: Record<string, string | null> }).landings;

describe("the AI landings move only on purpose (main's: fixtures/class-case-ai-main.json)", () => {
  const moved = Object.entries(main).filter(([key, frame]) => branch[key] !== frame);

  it("every move is onto a Class / Case look, of a design in the grammar with no Creature word — never a plain-text Class or a creature", () => {
    expect(Object.keys(main).length).toBeGreaterThan(900);
    expect(moved.length).toBeGreaterThan(0);
    for (const [key] of moved) {
      const [path, , design] = key.split("|");
      const to = branch[key]!;
      if (path === "remix") continue;
      const frame = path === "fit" ? to.split("|")[0]! : to;
      expect(isClassCaseFrame(frame), `${key}: ${main[key]} → ${to}`).toBe(true);
      expect(["class-levels", "case-sections"], key).toContain(design);
      // The Class's design moves onto a Class look, the Case's onto a Case.
      expect(frame.startsWith(design === "class-levels" ? "class" : "case"), key).toBe(true);
    }
    // A design outside the grammar, or one whose words say Creature, lands
    // where main's did in every state and colour.
    expect(moved.filter(([key]) => /\|(class-plain|class-creature)\|/.test(key))).toEqual([]);
  });

  it("the frame-first fill picked on M15 / Nyx: a design in the grammar is no longer exact there (the brief now forbids the word) — never a fit that was refused", () => {
    for (const [key, frame] of moved.filter(([key]) => key.startsWith("fit|"))) {
      expect(frame!.endsWith("|true"), key).toBe(true);
      expect(branch[key]!.endsWith("|false"), key).toBe(true);
    }
  });

  it("a gold Case never lands on a Case frame; a gold Class lands on the plain Class (its gold-split pair), never the textured look", () => {
    for (const [key, frame] of Object.entries(branch)) {
      if (!key.includes("|multicolor|") || !frame) continue;
      const landed = key.startsWith("fit|") ? frame.split("|")[0]! : frame;
      if (key.startsWith("remix|")) continue;
      expect(["case", "casenyx", "classnyx"], key).not.toContain(landed);
    }
    expect(branch["resolve|all|class-levels|multicolor|m15|none"]).toBe("class");
    expect(branch["resolve|all|case-sections|multicolor|m15|none"]).toBe("m15");
  });

  it("a NEW Class / Case lands on its textured look where verified in its one colour (owner Q5 (a)); a plain look asked for by name sticks", () => {
    expect(branch["resolve|all|class-levels|white|m15|none"]).toBe("classnyx");
    expect(branch["resolve|white-only|case-sections|white|m15nyx|none"]).toBe("casenyx");
    expect(branch["resolve|all|class-levels|white|class|none"]).toBe("class");
    expect(branch["resolve|all|case-sections|blue|case|none"]).toBe("case");
    // …and only the frames verified: M15, Nyx, the plain Class / Case.
    expect(branch["resolve|m15-nyx-class-case|class-levels|white|m15|none"]).toBe("class");
    // The textured Class alone verified in blue: it stands in for the plain one.
    const texturedOnly = new Set(["m15/u", "m15nyx/u", "classnyx/u"]);
    const face = { cardType: "enchantment" as const, subtypes: ["Class"], supertype: null, title: "X", rulesText: "Draw.\n{1}{U}: Level 2\nScry 1.\n{3}{U}: Level 3\nDraw two." };
    expect(resolveGeneratedFrame({ cardType: "enchantment", requested: "m15", colorIdentity: ["blue"], verifiedKeys: texturedOnly, face, fallback: "none" })).toBe("classnyx");
    expect(resolveGeneratedFrame({ cardType: "enchantment", requested: "random", colorIdentity: ["blue"], verifiedKeys: texturedOnly, face, random: () => 0 })).toBe("classnyx");
    expect(resolveGeneratedFrame({ cardType: "enchantment", requested: "class", colorIdentity: ["blue"], verifiedKeys: texturedOnly, face, fallback: "none" })).toBe("classnyx");
  });

  it("a remix of every printing lands where its import lands (owner Q14 (a))", () => {
    const KEYS_OF: Record<string, Set<string>> = {
      none: new Set(),
      all: new Set([...new Set([...FRAME_TEMPLATE_VALUES, "class", "case"])].flatMap((t) => KEYS.map((k) => frameComboKey(t as FrameTemplate, k)))),
    };
    for (const [state, keys] of Object.entries(KEYS_OF)) {
      for (const [id, printing] of Object.entries(PRINTINGS)) {
        const patch = mapScryfallToFormPatch(printing);
        const imported = finalizeImportMatch(patch, keys);
        const landing = imported.frame_match && !imported.frame_match.reject ? (imported.frame_match.landOn ?? imported.frame_match.template) : null;
        const remix = remixFrameFor(patch as never, keys);
        expect(remix.ok, `${state} ${id}`).toBe(state === "all");
        if (remix.ok && landing && isClassCaseFrame(landing)) expect(remix.template, `${state} ${id}`).toBe(landing);
        if (remix.ok && !isClassCaseFrame(remix.template)) expect(remix.template, `${state} ${id}`).toBe("m15");
        expect(branch[`remix|${state}|${id}`]).toBe(remix.ok ? remix.template : "refused");
      }
    }
    // Every printing's remix moves only onto a Class / Case look.
    for (const [key] of moved.filter(([key]) => key.startsWith("remix|"))) expect(isClassCaseFrame(branch[key]!), key).toBe(true);
    expect(moved.filter(([key]) => key.startsWith("remix|")).length).toBe(210);
  });

  it("the frame-first fill picked on the Class frame is exact for a Class in the grammar", () => {
    const face = { cardType: "enchantment" as const, subtypes: ["Class"], supertype: null, title: "X", rulesText: "(Gain the next level as a sorcery to add its ability.)\nDraw.\n{1}{W}: Level 2\nScry 1.\n{3}{W}: Level 3\nDraw two." };
    expect(frameFitOf({ template: "class", cardType: "enchantment", colorIdentity: ["white"], verifiedKeys: ALL, face })).toEqual({ frame: "class", exact: true, notice: null });
    // Plain text: kept on M15, the maker told why.
    expect(frameFitOf({ template: "class", cardType: "enchantment", colorIdentity: ["white"], verifiedKeys: ALL, face: { ...face, rulesText: "Draw a card." } })).toEqual({
      frame: "m15",
      exact: false,
      notice: "Its text has no level lines, so it's on Standard.",
    });
    // A gold Case: kept on M15, the colour named.
    const kase = { ...face, subtypes: ["Case"], rulesText: "Draw.\nTo solve — X. (If unsolved, solve at the beginning of your end step.)\nSolved — Y." };
    expect(frameFitOf({ template: "case", cardType: "enchantment", colorIdentity: ["white", "blue", "multicolor"], verifiedKeys: ALL, face: kase }).notice).toBe(
      "A Case is one color or colorless, so it's on Standard.",
    );
  });
});

describe("the AI's landing holds a design to PRINT's grammar (the #893 check)", () => {
  const REMINDER = "(Gain the next level as a sorcery to add its ability.)";
  const PRINT = `${REMINDER}\nDraw.\n{1}{W}: Level 2\nScry 1.\n{3}{W}: Level 3\nDraw two.`;
  const face = (rulesText: string, subtypes = ["Class"]) => ({ cardType: "enchantment" as const, subtypes, supertype: null, title: "X", rulesText });
  const OUT_OF_GRAMMAR: Record<string, [string, string[]]> = {
    "a fourth level": [`${PRINT}\n{7}{W}: Level 4\nWin.`, ["Class"]],
    "a level line with no cost": [PRINT.replace("{1}{W}: Level 2", ": Level 2"), ["Class"]],
    "an empty To solve": ["Draw.\nTo solve — (If unsolved, solve at the beginning of your end step.)\nSolved — Scry.", ["Case"]],
  };
  it.each(Object.keys(OUT_OF_GRAMMAR))("%s: the card job (by name, at random) and the deck card step keep it off the Class / Case frame", (name) => {
    const [text, subtypes] = OUT_OF_GRAMMAR[name]!;
    const word = subtypes[0]!.toLowerCase();
    for (const requested of [word, `${word}nyx`, "m15", "random"] as const) {
      const landed = resolveGeneratedFrame({ cardType: "enchantment", requested: requested as FrameTemplate, colorIdentity: ["white"], verifiedKeys: ALL, face: face(text, subtypes), random: () => 0 });
      expect(isClassCaseFrame(landed), `${requested} → ${landed}`).toBe(false);
    }
    expect(resolveDeckCardFrame({ cardType: "enchantment", colorIdentity: ["white"], verifiedKeys: ALL, face: face(text, subtypes) })).toBe("m15");
    // (The creator's own gate is the looser one, unchanged: a maker sees the editor's notes.)
    expect(resolveDeckCardFrame({ cardType: "enchantment", colorIdentity: ["white"], verifiedKeys: ALL, face: face(PRINT) })).toBe("classnyx");
  });
});

describe("the notice names each reason (the #893 check) — it is the redo's note too", () => {
  const PRINT = "(Gain the next level as a sorcery to add its ability.)\nDraw.\n{1}{W}: Level 2\nScry 1.\n{3}{W}: Level 3\nDraw two.";
  const fit = (template: string, cardType: string, colorIdentity: string[], over: Record<string, unknown> = {}) =>
    frameFitOf({ template: template as FrameTemplate, cardType: cardType as never, colorIdentity: colorIdentity as never, verifiedKeys: ALL, face: { cardType: cardType as never, subtypes: ["Class"], supertype: null, title: "X", rulesText: PRINT, ...over } });

  it("a gold Class picked on the textured look lands on the plain Class: the colour", () => {
    expect(fit("classnyx", "enchantment", ["white", "blue", "multicolor"])).toEqual({ frame: "class", exact: false, notice: "The textured look is printed in one color only, so it's on Class." });
  });
  it("a card type the frame doesn't dress: the card type, never the colour", () => {
    expect(fit("class", "creature", ["white", "blue", "multicolor"], { power: "2", toughness: "2" }).notice).toMatch(/^A Class is an enchantment, so it's on /);
    expect(fit("case", "instant", ["white"], { subtypes: ["Case"] }).notice).toMatch(/^A Case is an enchantment, so it's on /);
    expect(fit("case", "enchantment", ["white", "blue", "multicolor"], { subtypes: ["Case"], supertype: "Creature", power: "1", toughness: "1" }).notice).toMatch(/^A Case is never a creature, so it's on /);
  });
  it("the text: no level lines, or levels out of print's shape", () => {
    expect(fit("class", "enchantment", ["white"], { rulesText: "Draw." }).notice).toBe("Its text has no level lines, so it's on Standard.");
    expect(fit("class", "enchantment", ["white"], { rulesText: `${PRINT}\n{7}{W}: Level 4\nWin.` }).notice).toBe("Its levels aren't print's three, each with its cost and ability, so it's on Standard.");
    // An EMPTY section has its own words; a section written twice the last (the #893 re-check).
    const REMINDER = "(If unsolved, solve at the beginning of your end step.)";
    expect(fit("case", "enchantment", ["white"], { subtypes: ["Case"], rulesText: `Draw.\nTo solve — ${REMINDER}\nSolved — Scry.` }).notice).toBe("Its To solve has no condition, so it's on Standard.");
    expect(fit("case", "enchantment", ["white"], { subtypes: ["Case"], rulesText: `Draw.\nTo solve — X. ${REMINDER}\nSolved — ` }).notice).toBe("Its Solved has no payoff, so it's on Standard.");
    expect(fit("case", "enchantment", ["white"], { subtypes: ["Case"], rulesText: `Draw.\nTo solve — X. ${REMINDER}\nSolved — Scry.\nSolved — Again.` }).notice).toBe("Its To solve and Solved aren't each written once, so it's on Standard.");
  });
});

describe("a frame's colour hints are print's colours (the #893 check)", () => {
  it("a Case never gold, a textured look one colour — as the dialog and the resolver", () => {
    expect(colorHintsForFrame("enchantment", "case", ALL)).toEqual(["white", "blue", "black", "red", "green", "colorless"]);
    expect(colorHintsForFrame("enchantment", "classnyx", ALL)).toEqual(["white", "blue", "black", "red", "green"]);
    expect(colorHintsForFrame("enchantment", "class", ALL)).toContain("multicolor");
    expect(colorHintsForFrame("enchantment", "m15", ALL)).toContain("multicolor");
  });
});

describe("a remix of the maker's OWN Class or Case", () => {
  it("keeps its frame only with a text in the grammar and no Creature word", () => {
    const source = (over: Record<string, unknown>) => ({
      frame_style: { template: "class" },
      color_identity: ["white"],
      card_type: "enchantment",
      supertype: null,
      subtypes: ["Class"],
      title: "Scholar's Talent",
      rules_text: "Draw a card.\n{1}{W}: Level 2\nScry 1.",
      ...over,
    }) as Parameters<typeof ownCardRemixFrame>[0];
    expect(ownCardRemixFrame(source({}), ALL).frame_template).toBe("class");
    expect(ownCardRemixFrame(source({ rules_text: "Draw a card." }), ALL).frame_template).toBeUndefined();
    expect(ownCardRemixFrame(source({ supertype: "Creature" }), ALL).frame_template).toBeUndefined();
  });
});
