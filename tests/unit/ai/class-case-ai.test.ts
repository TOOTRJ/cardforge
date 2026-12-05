import { describe, expect, it } from "vitest";
import { frameBrief } from "@/lib/ai/frame-brief";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { CLASS_CASE_UNFILLED_FIELDS, EMBLEM_UNFILLED_FIELDS, fillHiddenFieldsFor } from "@/lib/ai/card-fill-shared";
import { CLASS_CASE_WORDS, isClassCaseFrame } from "@/lib/cards/class-frame";
import { subtypeDressOf } from "@/lib/creator/card-kinds";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES } from "@/types/card";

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
    expect(FRAME_TEMPLATE_VALUES.filter(isClassCaseFrame).sort()).toEqual(["case", "class"]);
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
