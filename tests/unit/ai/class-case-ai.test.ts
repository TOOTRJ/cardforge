import { describe, expect, it } from "vitest";
import { frameBrief } from "@/lib/ai/frame-brief";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { CLASS_CASE_UNFILLED_FIELDS, EMBLEM_UNFILLED_FIELDS, fillHiddenFieldsFor } from "@/lib/ai/card-fill-shared";
import { CLASS_CASE_WORDS, isClassCaseFrame } from "@/lib/cards/class-frame";
import { subtypeDressOf } from "@/lib/creator/card-kinds";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import printingsFixture from "@/tests/unit/scryfall/fixtures/class-case-printings.json";
import mainLandings from "./fixtures/class-case-ai-main.json";
import { aiLandings } from "./class-case-ai-landings";

// ---------------------------------------------------------------------------
// TODO 4.5e — the AI and the Class and Case frames in PR 1 (the #858 check,
// owner decision 6 ruled 2026-12-04): the AI is taught NEITHER frame until
// PR 4 (the designer and its lint). "PR 1 has only an AI guard":
//   • no other frame's brief names Class or Case — every brief is main's
//     (a dress word published nowhere moves nothing and is never mentioned:
//     the module's own rule; 451fbd1dc added "must NOT include Class or
//     Case" to 308 of 5,110 briefs, M15 and Nyx on every card type);
//   • the dialog never offers either frame (a design asked for one would
//     miss it, be redone, then land on M15);
//   • no per-field fill writes a Class's or a Case's rules text (a free
//     text showed as level 1 alone) — every other field's fill stays.
// The guard itself (resolveGeneratedFrame's classFrameFits) is
// tests/unit/creator/class-case-frame.test.ts's.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const STATES: [string, Parameters<typeof frameBrief>[3]][] = [
  ["no published map", undefined],
  ["nothing verified", { verifiedKeys: new Set(), colorKeys: KEYS }],
  ["everything verified", { verifiedKeys: ALL, colorKeys: KEYS }],
  ["everything verified, white only", { verifiedKeys: ALL, colorKeys: ["w"] }],
];

describe("the AI is taught neither frame until PR 4", () => {
  it("holds the words to the frames' own subtype dresses", () => {
    expect([...CLASS_CASE_WORDS].sort()).toEqual([subtypeDressOf("class"), subtypeDressOf("case")].sort());
    // (…and their textured looks, PR 3: Class / Case frames by profile.)
    expect(FRAME_TEMPLATE_VALUES.filter(isClassCaseFrame).sort()).toEqual(["case", "casenyx", "class", "classnyx"]);
  });

  it("names Class or Case in no other frame's brief — any card type, any verification state", () => {
    let briefs = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (isClassCaseFrame(template)) continue;
      for (const cardType of CARD_TYPE_VALUES) {
        for (const [state, published] of STATES) {
          for (const colorKeys of [undefined, KEYS]) {
            const brief = frameBrief(template, cardType, colorKeys, published);
            briefs += 1;
            expect(brief, `${template} ${cardType} ${state}`).not.toMatch(/"Class"|"Case"/);
          }
        }
      }
    }
    expect(briefs).toBeGreaterThan(5000);
  });

  it("never offers either frame in the AI dialog, whatever is verified", () => {
    for (const kind of AI_DIALOG_KINDS) {
      for (const colorKey of [null, "w", "c"] as const) {
        const offered = aiFrameOptions(kind, ALL, colorKey).map((option) => option.template);
        expect(offered.filter(isClassCaseFrame), `${kind} ${colorKey}`).toEqual([]);
      }
    }
    // (…while the Enchantment kind's other frames are still offered.)
    expect(aiFrameOptions("enchantment" as never, ALL, null).map((o) => o.template)).toEqual(expect.arrayContaining(["m15", "m15nyx"]));
  });

  it("hides the rules-text fill on a Class or Case frame — and nothing else", () => {
    expect(fillHiddenFieldsFor("enchantment", "class")).toBe(CLASS_CASE_UNFILLED_FIELDS);
    expect(fillHiddenFieldsFor("enchantment", "case")).toEqual(["rules_text"]);
    expect(fillHiddenFieldsFor("enchantment", "m15")).toBeUndefined();
    expect(fillHiddenFieldsFor("enchantment", "m15nyx")).toBeUndefined();
    expect(fillHiddenFieldsFor("emblem", "emblem")).toBe(EMBLEM_UNFILLED_FIELDS);
  });
});

describe("no AI path lands a card on either frame in PR 1 (the #858 check, round 3)", () => {
  const branch = aiLandings((printingsFixture as unknown as { printings: Parameters<typeof aiLandings>[0] }).printings);

  it("every landing of a design that says Class or Case is main's — the card job, the deck AI, fills, the frame-first fill on M15 / Nyx, a remix of every printing", () => {
    const main = (mainLandings as { landings: Record<string, string | null> }).landings;
    expect(Object.keys(main).length).toBeGreaterThan(900);
    const differs = Object.entries(main).filter(([key, frame]) => branch[key] !== frame).map(([key, frame]) => `${key}: main ${frame}, here ${branch[key]}`);
    expect(differs).toEqual([]);
    // (The frame-first fill picked on M15 / Nyx stays exact there.)
    expect(Object.entries(branch).filter(([key, fit]) => key.startsWith("fit|") && !fit!.startsWith("null") && !fit!.endsWith("|true"))).toEqual([]);
  });

  it("…and a request for either frame BY NAME (never offered) lands on its base, never on it", () => {
    const named = Object.entries(branch).filter(([key]) => key.startsWith("resolve|") && ["class", "case"].includes(key.split("|")[4]!));
    expect(named.length).toBeGreaterThan(0);
    for (const [key, frame] of named) expect(frame === null || !isClassCaseFrame(frame), key).toBe(true);
    expect(
      resolveGeneratedFrame({
        cardType: "enchantment",
        requested: "class" as FrameTemplate,
        colorIdentity: ["white"],
        verifiedKeys: ALL,
        face: { cardType: "enchantment", subtypes: ["Class"], rulesText: "Draw.\n{1}: Level 2\nScry 1.", supertype: null, title: "X" },
        fallback: "none",
      }),
    ).toBe("m15");
  });

  it("a remix of the maker's OWN Class keeps its frame only with a text in the grammar and no Creature word", () => {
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
