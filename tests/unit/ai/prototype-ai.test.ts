import { describe, expect, it } from "vitest";
import { AI_DIALOG_KINDS, aiFrameOptions, aiKindOffReason } from "@/lib/ai/frame-choices";
import { frameBrief } from "@/lib/ai/frame-brief";
import { EMBLEM_UNFILLED_FIELDS, fillHiddenFieldsFor } from "@/lib/ai/card-fill-shared";
import { LAYOUT_TEMPLATE } from "@/lib/ai/layout-design";
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { isPrototypeFrame } from "@/lib/cards/prototype-frame";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { pickFrameColorKey } from "@/lib/cards/frame-color-key";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES, type CardType, type FrameTemplate } from "@/types/card";
import printingsFixture from "@/tests/unit/scryfall/fixtures/prototype-printings.json";
import mainLandings from "./fixtures/prototype-ai-main.json";
import { aiLandings } from "./prototype-ai-landings";

// ---------------------------------------------------------------------------
// TODO 4.7 — the AI and the Prototype frame. PR 1 taught the AI nothing of
// it (owner decision 10: the first ticks with the rules-text fill hidden);
// the frame's AI PR teaches the designer the Prototype line
// (lib/ai/prototype-design.ts), and:
//   • the dialog offers the frame for its Prototype kind — never for another
//     kind — once a colour is verified;
//   • a per-field fill writes its rules text, the card's own Prototype line
//     kept (`prototype_text`);
//   • no other design lands on it: every landing of a design of another
//     kind (the card job, the deck AI, fills, the frame-first fill) is
//     main's, recorded on main (fixtures/prototype-ai-main.json);
//   • a remix of a printing lands where its IMPORT lands: main's landing
//     wherever the frame isn't verified in the printing's band colour, the
//     Prototype frame where it is;
//   • no other frame's brief names it;
//   • a remix of the maker's OWN prototype keeps the frame where the save's
//     gates pass it.
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const NO_PROTOTYPE = new Set([...ALL].filter((key) => !key.startsWith("prototype/")));
const printings = (printingsFixture as unknown as { printings: Record<string, ScryfallCard> }).printings;

describe("the AI dialog and the fill on the Prototype frame", () => {
  it("names one frame: the profile with `prototype`", () => {
    expect(FRAME_TEMPLATE_VALUES.filter(isPrototypeFrame)).toEqual(["prototype"]);
    expect(LAYOUT_TEMPLATE.prototype).toBe("prototype");
  });

  it("offers it for the Prototype kind alone, and only once a colour is verified", () => {
    for (const kind of AI_DIALOG_KINDS) {
      for (const colorKey of [null, ...KEYS] as const) {
        const offered = aiFrameOptions(kind, ALL, colorKey as never).map((o) => o.template);
        if (kind === "prototype") expect(offered, `${kind} / ${colorKey}`).toEqual(["prototype"]);
        else expect(offered.filter(isPrototypeFrame), `${kind} / ${colorKey}`).toEqual([]);
      }
    }
    expect(aiKindOffReason("prototype", NO_PROTOTYPE)).toBe("No frame published yet");
    expect(aiKindOffReason("prototype", new Set([...NO_PROTOTYPE, "prototype/w"]))).toBeNull();
    // (…while the creature's artifact frame is still offered.)
    expect(aiFrameOptions("creature" as never, ALL, null).map((o) => o.template)).toEqual(expect.arrayContaining(["m15", "m15artifact"]));
  });

  it("offers the rules-text fill on the frame (PR 1 hid it) — every other card's hidden fields as before", () => {
    expect(fillHiddenFieldsFor("prototype", "prototype")).toBeUndefined();
    expect(fillHiddenFieldsFor("creature", "m15artifact")).toBeUndefined();
    expect(fillHiddenFieldsFor("creature", "m15")).toBeUndefined();
    // (…and the Class / Case frames' since their AI PR, TODO 4.5e PR 4.)
    expect(fillHiddenFieldsFor("enchantment", "class")).toBeUndefined();
    expect(fillHiddenFieldsFor("emblem", "emblem")).toBe(EMBLEM_UNFILLED_FIELDS);
  });

  it("names the frame in no other frame's brief", () => {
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

describe("where the AI lands a card — main's everywhere but a prototype printing's remix onto the verified frame", () => {
  const branch = aiLandings(printings as unknown as Parameters<typeof aiLandings>[0]);
  const main = (mainLandings as { landings: Record<string, string | null> }).landings;
  const STATES: Record<string, ReadonlySet<string>> = {
    none: new Set(),
    all: new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k)))),
    "m15-artifact-prototype": new Set(["m15", "m15artifact", "extendedart", "prototype"].flatMap((t) => KEYS.map((k) => frameComboKey(t, k)))),
    "white-only": new Set([...ALL].filter((k) => k.endsWith("/w"))),
  };
  /** The prototype frame verified in the printing's band colour (the
   *  colour its import lands with on the frame). */
  const bandVerified = (key: string, state: string) => {
    const card = printings[key]!;
    const band = finalizeImportMatch(mapScryfallToFormPatch(card), STATES.all!).color_identity ?? [];
    return STATES[state]!.has(frameComboKey("prototype", pickFrameColorKey([...band])));
  };

  it("every landing of a design (the card job, the deck AI, fills, the frame-first fill) is main's", () => {
    expect(Object.keys(main).length).toBeGreaterThan(600);
    const designs = Object.entries(main).filter(([key]) => !key.startsWith("remix|"));
    expect(designs.length).toBeGreaterThan(500);
    const differs = designs.filter(([key, frame]) => branch[key] !== frame).map(([key, frame]) => `${key}: main ${frame}, here ${branch[key]}`);
    expect(differs).toEqual([]);
  });

  it("…and a request for it BY NAME, for a design of another kind, never lands on it", () => {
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

  it("a remix of a printing is main's wherever the frame isn't verified in its band's colour, and lands on the frame where it is — as its import does", () => {
    const remixes = Object.entries(main).filter(([key]) => key.startsWith("remix|"));
    expect(remixes.length).toBe(196);
    const changes: string[] = [];
    let onFrame = 0;
    for (const [key, frame] of remixes) {
      const [, state, printing] = key.split("|") as [string, string, string];
      if (!bandVerified(printing, state)) {
        if (branch[key] !== frame) changes.push(`${key}: main ${frame}, here ${branch[key]}`);
        continue;
      }
      expect(branch[key], key).toBe("prototype");
      onFrame += 1;
    }
    expect(changes).toEqual([]);
    // "all" and "m15-artifact-prototype": every printing; "white-only": the
    // white bands (BRO #34 / #35 / #38 and their reprints).
    expect(onFrame).toBe(49 + 49 + Object.keys(printings).filter((key) => bandVerified(key, "white-only")).length);
    expect(Object.keys(printings).filter((key) => bandVerified(key, "white-only")).length).toBeGreaterThan(5);
  });
});

describe("a remix of the maker's OWN prototype", () => {
  const source = {
    frame_style: { template: "prototype" as FrameTemplate },
    color_identity: ["white"],
    card_type: "creature",
    supertype: "Artifact",
    subtypes: ["Construct"],
    title: "Steel Prototype",
    rules_text: `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}\nVigilance`,
  } as Parameters<typeof ownCardRemixFrame>[0];

  it("keeps the frame where the save's gates pass it (published in its colour, the kind gate)", () => {
    expect(ownCardRemixFrame(source, ALL)).toEqual({ frame_template: "prototype" });
    expect(ownCardRemixFrame(source, new Set([...NO_PROTOTYPE, "prototype/w"]))).toEqual({ frame_template: "prototype" });
  });

  it("…and lands as before — the default landing — where they don't", () => {
    expect(ownCardRemixFrame(source, NO_PROTOTYPE)).toEqual({});
    expect(ownCardRemixFrame(source, new Set([...NO_PROTOTYPE, "prototype/u"]))).toEqual({});
    // (A card on the frame that isn't a creature fails the kind gate.)
    expect(ownCardRemixFrame({ ...source, card_type: "artifact" }, ALL)).toEqual({});
  });

  // The #878 check (L2): the frame was kept whatever the text said.
  it("…and as before where its text isn't a Prototype line the frame draws: none, a cost with no colour, a cost too wide for the box", () => {
    expect(ownCardRemixFrame({ ...source, rules_text: "Vigilance" }, ALL)).toEqual({});
    expect(ownCardRemixFrame({ ...source, rules_text: null }, ALL)).toEqual({});
    expect(ownCardRemixFrame({ ...source, rules_text: source.rules_text!.replace("{1}{W}", "{3}") }, ALL)).toEqual({});
    expect(ownCardRemixFrame({ ...source, rules_text: source.rules_text!.replace("{1}{W}", "{1}{W}{W}{W}{W}{W}") }, ALL)).toEqual({});
    // (A card kept in another colour than its band is the maker's — an edit
    // and a remix keep a card's colour, decision 4 — and keeps the frame.)
    expect(ownCardRemixFrame({ ...source, rules_text: source.rules_text!.replace("{1}{W}", "{1}{U}") }, ALL)).toEqual({ frame_template: "prototype" });
  });
});
