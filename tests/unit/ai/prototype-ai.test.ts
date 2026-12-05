import { describe, expect, it } from "vitest";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { frameBrief } from "@/lib/ai/frame-brief";
import { CLASS_CASE_UNFILLED_FIELDS, EMBLEM_UNFILLED_FIELDS, PROTOTYPE_UNFILLED_FIELDS, fillHiddenFieldsFor } from "@/lib/ai/card-fill-shared";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { isPrototypeFrame, withoutPrototypeFrames } from "@/lib/cards/prototype-frame";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES, type CardType, type FrameTemplate } from "@/types/card";
import printingsFixture from "@/tests/unit/scryfall/fixtures/prototype-printings.json";
import mainLandings from "./fixtures/prototype-ai-main.json";
import { aiLandings } from "./prototype-ai-landings";

// ---------------------------------------------------------------------------
// TODO 4.7, PR 1 — the AI and the Prototype frame (owner decision 10: the
// first ticks after PR 1 with the rules-text AI fill hidden on the frame).
// The AI is taught nothing of the frame until its AI PR, as the Class and
// Case frames until theirs (tests/unit/ai/class-case-ai.test.ts):
//   • the dialog never offers it, for any kind, whatever is verified;
//   • no per-field fill writes its rules text (the designer doesn't write
//     the Prototype line: a fill would wipe the card's prototype) — every
//     other field's fill stays;
//   • no AI path lands a card on it — every landing of a design with a
//     Prototype line (the card job, the deck AI, fills, the frame-first fill,
//     a remix of every printing) is main's, recorded on main
//     (fixtures/prototype-ai-main.json); asked for BY NAME it lands on its
//     base, never on it;
//   • no brief names it;
//   • a remix of the maker's OWN prototype keeps no Prototype frame.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));

describe("the AI is taught nothing of the Prototype frame (PR 1)", () => {
  it("names one frame: the profile with `prototype`", () => {
    expect(FRAME_TEMPLATE_VALUES.filter(isPrototypeFrame)).toEqual(["prototype"]);
    const left = withoutPrototypeFrames(ALL);
    expect([...left].some((key) => key.startsWith("prototype/"))).toBe(false);
    expect(left.size).toBe(ALL.size - KEYS.length);
    // A list holding none comes back as it is; one that does, once per list.
    const none = new Set(["m15/w"]);
    expect(withoutPrototypeFrames(none)).toBe(none);
    expect(withoutPrototypeFrames(ALL)).toBe(left);
  });

  it("is never offered in the AI dialog, whatever is verified", () => {
    for (const kind of AI_DIALOG_KINDS) {
      for (const colorKey of [null, ...KEYS] as const) {
        const offered = aiFrameOptions(kind, ALL, colorKey as never).map((o) => o.template);
        expect(offered.filter(isPrototypeFrame), `${kind} / ${colorKey}`).toEqual([]);
      }
    }
    // (…while the creature's artifact frame is still offered.)
    expect(aiFrameOptions("creature" as never, ALL, null).map((o) => o.template)).toEqual(expect.arrayContaining(["m15", "m15artifact"]));
  });

  it("hides the rules-text fill on the frame — and nothing else", () => {
    expect(fillHiddenFieldsFor("prototype", "prototype")).toBe(PROTOTYPE_UNFILLED_FIELDS);
    expect(PROTOTYPE_UNFILLED_FIELDS).toEqual(["rules_text"]);
    expect(fillHiddenFieldsFor("creature", "m15artifact")).toBeUndefined();
    expect(fillHiddenFieldsFor("creature", "m15")).toBeUndefined();
    expect(fillHiddenFieldsFor("enchantment", "class")).toBe(CLASS_CASE_UNFILLED_FIELDS);
    expect(fillHiddenFieldsFor("emblem", "emblem")).toBe(EMBLEM_UNFILLED_FIELDS);
  });

  it("names the frame in no brief", () => {
    let briefs = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (isPrototypeFrame(template)) continue;
      for (const cardType of CARD_TYPE_VALUES) {
        const brief = frameBrief(template, cardType, KEYS, { verifiedKeys: ALL, colorKeys: KEYS });
        briefs += 1;
        expect(brief, `${template} ${cardType}`).not.toMatch(/prototype/i);
      }
    }
    expect(briefs).toBeGreaterThan(1000);
  });
});

describe("no AI path lands a card on the Prototype frame in PR 1", () => {
  const branch = aiLandings((printingsFixture as unknown as { printings: Parameters<typeof aiLandings>[0] }).printings);

  it("every landing of a design with a Prototype line is main's — the card job, the deck AI, fills, the frame-first fill, a remix of every printing", () => {
    const main = (mainLandings as { landings: Record<string, string | null> }).landings;
    expect(Object.keys(main).length).toBeGreaterThan(600);
    const differs = Object.entries(main).filter(([key, frame]) => branch[key] !== frame).map(([key, frame]) => `${key}: main ${frame}, here ${branch[key]}`);
    expect(differs).toEqual([]);
  });

  it("…and a request for it BY NAME (never offered) never lands on it", () => {
    const named = Object.entries(branch).filter(([key]) => key.startsWith("resolve|") && key.split("|")[4] === "prototype");
    expect(named.length).toBeGreaterThan(0);
    for (const [key, frame] of named) expect(frame === null || !isPrototypeFrame(frame), key).toBe(true);
  });

  it("…at random either, on any roll", () => {
    const face = {
      supertype: "Artifact",
      subtypes: ["Construct"],
      rulesText: `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}\nVigilance`,
      flavorText: null,
      power: "4",
      toughness: "4",
    };
    for (const cardType of ["creature", "artifact"] as CardType[]) {
      for (const colorIdentity of [[], ["white"], ["blue"], ["multicolor"]] as const) {
        for (let roll = 0; roll < 1; roll += 0.01) {
          const drawn = resolveGeneratedFrame({ cardType, requested: "random", colorIdentity: [...colorIdentity] as never, verifiedKeys: ALL, face: { ...face, cardType }, random: () => roll });
          expect(drawn, `${cardType} ${colorIdentity.join("+")} at ${roll}`).not.toBe("prototype");
        }
      }
    }
  });

  it("a remix of the maker's OWN prototype keeps no Prototype frame", () => {
    const source = {
      frame_style: { template: "prototype" as FrameTemplate },
      color_identity: ["white"],
      card_type: "creature",
      supertype: "Artifact",
      subtypes: ["Construct"],
      title: "Steel Prototype",
      rules_text: `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}\nVigilance`,
    } as Parameters<typeof ownCardRemixFrame>[0];
    expect(ownCardRemixFrame(source, ALL).frame_template).toBeUndefined();
  });
});
