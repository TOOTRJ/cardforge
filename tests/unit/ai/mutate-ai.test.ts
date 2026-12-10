import { describe, expect, it } from "vitest";
import { frameBrief, frameFitOf } from "@/lib/ai/frame-brief";
import { AI_DIALOG_KINDS, aiFrameOptions } from "@/lib/ai/frame-choices";
import { fillHiddenFieldsFor } from "@/lib/ai/card-fill-shared";
import { MUTATE_COLORLESS_RULE, MUTATE_SHAPE_RULES } from "@/lib/ai/mutate-design";
import { ownCardRemixFrame } from "@/lib/ai/remix-mechanics";
import { MUTATE_REMINDER } from "@/lib/cards/mutate";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { colorHintsForFrame, resolveDeckCardFrame, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { finalizeImportMatch, remixFrameFor } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { CARD_TYPE_VALUES, FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
import printingsFixture from "@/tests/unit/scryfall/fixtures/mutate-printings.json";
import mainLandings from "./fixtures/mutate-ai-main.json";
import { MUTATE_AI_DESIGNS, mutateAiLandings } from "./mutate-ai-landings";

// ---------------------------------------------------------------------------
// TODO 4.7's mutate — the frame's AI PR (owner answers 2026-12-09, all as
// recommended). PR 1 kept the AI off the frame (`withoutMutateFrame`,
// `mutateMainPatch`: never offered, never landed on, every remix of a
// mutate printing as main's import). The AI landings of a creature design
// with and without a Mutate line were recorded on main c57af78cf
// (fixtures/mutate-ai-main.json); they MOVE ON PURPOSE — and only these ways:
//   • the dialog offers the frame as the Creature kind's "Mutate" (Q8 (a));
//   • a design ASKED for it lands there only with its Mutate line first in
//     the grammar and no Human, where verified in its colour — else on M15,
//     the maker told why (main: the request fell back as for a frame not
//     published);
//   • a RANDOM / Surprise-me design with its Mutate line follows from M15
//     onto it where verified (the creator's follow), and so does a deck card
//     (no maker picked its frame); a frame picked by name sticks — M15
//     picked = M15, no other brief changes (Q8 (a));
//   • a remix of a printing lands where its import lands (Q14 (a)).
// ---------------------------------------------------------------------------

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const ALL = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
const LINE = `Mutate {1}{G}{G} ${MUTATE_REMINDER}`;
const GEMRAZER = `${LINE}\nReach, trample\nWhenever this creature mutates, destroy target artifact or enchantment an opponent controls.`;
const PRINTINGS = (printingsFixture as unknown as { printings: Record<string, ScryfallCard> }).printings;

describe("the dialog and the briefs (owner Q8 (a))", () => {
  it("offers the frame as the Creature kind's alone, in its published colours", () => {
    for (const kind of AI_DIALOG_KINDS) {
      const offered = aiFrameOptions(kind, ALL, null).filter((option) => isMutateFrame(option.template));
      if (kind !== "creature") {
        expect(offered, kind).toEqual([]);
        continue;
      }
      expect(offered.map((o) => [o.template, o.label, o.colorKeys])).toEqual([["m15mutate", "Mutate", KEYS]]);
    }
    // A pinned colour it isn't published in: an off chip with its reason.
    const greenOnly = new Set([frameComboKey("m15", "w"), frameComboKey("m15", "g"), frameComboKey("m15mutate", "g")]);
    expect(aiFrameOptions("creature", greenOnly, "w").find((o) => o.template === "m15mutate")!.offReason).toBe("Not published in white yet");
    // Nothing verified: nothing offered.
    expect(aiFrameOptions("creature", new Set([frameComboKey("m15", "g")]), null).some((o) => isMutateFrame(o.template))).toBe(false);
    expect(colorHintsForFrame("creature", "m15mutate", greenOnly)).toEqual(["green"]);
  });

  it("the frame's own brief is the mutate shape (the box's own budget, never the M15 300)", () => {
    const brief = frameBrief("m15mutate", "creature", undefined, { verifiedKeys: ALL, colorKeys: ["g"] });
    expect(brief).toContain(MUTATE_SHAPE_RULES);
    expect(brief).not.toContain("under about 300 characters");
    // (A green card is never colourless: no colourless rule.)
    expect(brief).not.toContain(MUTATE_COLORLESS_RULE);
  });

  it("where the design may be colourless, the brief says it is then an Artifact Creature (owner 2026-12-09: the frame's `c` is the artifact frame)", () => {
    expect(frameBrief("m15mutate", "creature", KEYS, { verifiedKeys: ALL, colorKeys: KEYS })).toContain(MUTATE_COLORLESS_RULE);
    expect(frameBrief("m15mutate", "creature", undefined, { verifiedKeys: ALL, colorKeys: ["c"] })).toContain(MUTATE_COLORLESS_RULE);
    expect(frameBrief("m15mutate", "creature", ["w", "g"], { verifiedKeys: ALL, colorKeys: ["w", "g"] })).not.toContain(MUTATE_COLORLESS_RULE);
  });

  it("names Mutate in NO other frame's brief: every other brief is what it was (no 'must NOT open with Mutate')", () => {
    let briefs = 0;
    for (const template of FRAME_TEMPLATE_VALUES) {
      if (isMutateFrame(template)) continue;
      for (const cardType of CARD_TYPE_VALUES) {
        for (const published of [undefined, { verifiedKeys: ALL, colorKeys: KEYS }]) {
          expect(frameBrief(template, cardType, undefined, published), `${template} ${cardType}`).not.toMatch(/mutate/i);
          briefs += 1;
        }
      }
    }
    expect(briefs).toBeGreaterThan(2000);
  });

  it("the rules-text fill is offered on the frame, as before (the fill keeps the card's Mutate line: locked.mutate_text)", () => {
    expect(fillHiddenFieldsFor("creature", "m15mutate")).toBeUndefined();
  });
});

const branch = mutateAiLandings(PRINTINGS);
const main = (mainLandings as { landings: Record<string, string | null> }).landings;

describe("the AI landings move only on purpose (main's: fixtures/mutate-ai-main.json)", () => {
  const moved = Object.entries(main).filter(([key, frame]) => branch[key] !== frame);
  const verifiedIn = (state: string, colour: string) => state === "all" || state === "m15-mutate" || (state === "white-only" && colour === "white");

  it("covers the same landings as main", () => {
    expect(Object.keys(branch).sort()).toEqual(Object.keys(main).sort());
    expect(moved.length).toBeGreaterThan(0);
  });

  it("a design with no Mutate line first (or a Human) never lands on the frame — on any path, in any state", () => {
    for (const [key, frame] of Object.entries(branch)) {
      const [path, , design] = key.split("|");
      if (path === "remix" || design === "mutate-line") continue;
      const landed = path === "fit" ? frame!.split("|")[0] : frame;
      expect(landed, key).not.toBe("m15mutate");
    }
  });

  it("every move: the frame asked for by name (onto it, or M15), the follow from M15, the deck, a printing's remix", () => {
    for (const [key, was] of moved) {
      const parts = key.split("|");
      const [path, state, design, colour] = parts;
      const now = branch[key];
      if (path === "remix") {
        expect(now, key).toBe("m15mutate");
        continue;
      }
      // M15 (or extended art) picked in the frame-first fill: never moved.
      expect(path, key).not.toBe("fit");
      if (path === "deck") {
        expect([design, was, now], key).toEqual(["mutate-line", "m15", "m15mutate"]);
        continue;
      }
      const requested = parts[4];
      // A frame named by the maker never follows ONTO the dress.
      expect(requested, key).not.toBe("m15");
      if (requested === "m15mutate") {
        // Main dropped the frame: the request fell back (null, or a random
        // draw). Now: the frame where the card wears it, else M15.
        // (A colourless creature with no Artifact word never wears it: the
        // frame's `c` is the artifact frame — owner 2026-12-09.)
        expect(now, key).toBe(design === "mutate-line" && verifiedIn(state!, colour!) && colour !== "colorless" ? "m15mutate" : "m15");
        continue;
      }
      // The random draw (or the fallback of a frame not published): M15
      // gave way to the dress for a design with its Mutate line.
      expect([design, was, now], key).toEqual(["mutate-line", "m15", "m15mutate"]);
      expect(colour, key).not.toBe("colorless");
    }
  });

  it("a colourless design with no Artifact word never lands on the frame — on any path (owner 2026-12-09)", () => {
    for (const [key, frame] of Object.entries(branch)) {
      if (!key.includes("|colorless|")) continue;
      const landed = key.startsWith("fit|") ? frame!.split("|")[0] : frame;
      expect(landed, key).not.toBe("m15mutate");
    }
    // The six landings the first cut of this PR moved onto the frame are
    // main's again, and a request for it by name means M15.
    for (const key of [
      "deck|all|mutate-line|colorless",
      "deck|m15-mutate|mutate-line|colorless",
      "resolve|m15-mutate|mutate-line|colorless|random|random",
      "resolve|m15-mutate|mutate-line|colorless|random|none",
      "resolve|m15-mutate|mutate-line|colorless|extendedart|random",
      "resolve|m15-mutate|mutate-line|colorless|m15mutate|random",
    ]) {
      expect(branch[key], key).toBe(main[key]);
      expect(branch[key], key).toBe("m15");
    }
    expect(branch["resolve|all|mutate-line|colorless|m15mutate|none"]).toBe("m15");
  });

  it("M15 picked = M15 (owner Q8 (a)): the frame-first fit and a request by name stay exact there", () => {
    for (const state of ["all", "m15-mutate", "white-only"]) {
      expect(branch[`fit|${state}|mutate-line|white|m15`], state).toBe("m15|true");
      expect(branch[`resolve|${state}|mutate-line|white|m15|none`], state).toBe("m15");
    }
  });

  it("a printing's remix lands where its import lands (owner Q14 (a)): the 86 of the 2020 design once ticked", () => {
    const remixMoves = moved.filter(([key]) => key.startsWith("remix|"));
    expect(remixMoves.length).toBe(86 + 86 + 9);
    for (const [key] of remixMoves) {
      const [, state, id] = key.split("|");
      const keys = state === "all" ? ALL : state === "m15-mutate" ? new Set(["m15", "m15mutate"].flatMap((t) => KEYS.map((k) => frameComboKey(t as FrameTemplate, k)))) : new Set([...ALL].filter((k) => k.endsWith("/w")));
      expect(finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS[id!]!), keys).frame_template, key).toBe("m15mutate");
    }
  });
});

describe("the frame-first fit (the dialog's Mutate picked)", () => {
  const face = (over: Record<string, unknown> = {}) => ({ cardType: "creature" as const, subtypes: ["Beast"], supertype: null, title: "Gemrazer", rulesText: GEMRAZER, power: "4", toughness: "4", ...over });
  const fit = (over: Record<string, unknown> = {}, colorIdentity: string[] = ["green"], verifiedKeys: ReadonlySet<string> = ALL) =>
    frameFitOf({ template: "m15mutate", cardType: "creature", colorIdentity: colorIdentity as never, verifiedKeys, face: face(over) });

  it("a colourless one only as an Artifact Creature — else on Standard with the reason", () => {
    expect(fit({ supertype: "Artifact" }, ["colorless"])).toEqual({ frame: "m15mutate", exact: true, notice: null });
    expect(fit({}, ["colorless"])).toEqual({ frame: "m15", exact: false, notice: "A colorless mutate creature is an Artifact Creature, so it's on Standard." });
  });

  it("exact for a design in the grammar — a two-colour one on the gold-split pair's frame too (owner Q16 (a))", () => {
    expect(fit()).toEqual({ frame: "m15mutate", exact: true, notice: null });
    expect(fit({ rulesText: GEMRAZER.replace("{1}{G}{G}", "{1}{U}{R}") }, ["blue", "red", "multicolor"])).toEqual({ frame: "m15mutate", exact: true, notice: null });
  });

  it("kept on Standard with the real reason — the redo's note too", () => {
    expect(fit({ rulesText: "Reach, trample" })).toEqual({ frame: "m15", exact: false, notice: "Its text doesn't open with a Mutate line, so it's on Standard." });
    expect(fit({ rulesText: `Reach\n${LINE}` }).notice).toBe("Its Mutate line isn't its first line, so it's on Standard.");
    expect(fit({ subtypes: ["Human", "Warrior"] }).notice).toBe("A mutate creature is never a Human, so it's on Standard.");
    expect(fit({}, ["green"], new Set([frameComboKey("m15", "g"), frameComboKey("m15mutate", "w")])).notice).toBe(
      "The Mutate frame isn't published in green yet, so it's on Standard.",
    );
  });

  it("the card job asked for the frame by name: the same gate", () => {
    expect(resolveGeneratedFrame({ cardType: "creature", requested: "m15mutate", colorIdentity: ["green"], verifiedKeys: ALL, face: face(), fallback: "none" })).toBe("m15mutate");
    expect(resolveGeneratedFrame({ cardType: "creature", requested: "m15mutate", colorIdentity: ["green"], verifiedKeys: ALL, face: face({ rulesText: "Reach" }), fallback: "none" })).toBe("m15");
  });
});

describe("a remix of the maker's OWN mutate card", () => {
  const source = (over: Record<string, unknown> = {}) =>
    ({
      frame_style: { template: "m15mutate" },
      color_identity: ["green"],
      card_type: "creature",
      supertype: null,
      subtypes: ["Beast"],
      title: "Gemrazer",
      cost: "{3}{G}",
      power: "4",
      toughness: "4",
      rules_text: GEMRAZER,
      ...over,
    }) as Parameters<typeof ownCardRemixFrame>[0];

  it("keeps the frame where the save's gates pass and the text keeps its Mutate line (PR 1 kept none)", () => {
    expect(ownCardRemixFrame(source(), ALL).frame_template).toBe("m15mutate");
    expect(ownCardRemixFrame(source({ rules_text: "Reach, trample" }), ALL).frame_template).toBeUndefined();
    expect(ownCardRemixFrame(source(), new Set([frameComboKey("m15", "g")])).frame_template).toBeUndefined();
  });

  it("…and a printing's remix of every design state, through remixFrameFor (the deck remix's landing)", () => {
    const patch = mapScryfallToFormPatch(PRINTINGS["iko-155"]!);
    expect(remixFrameFor(patch as never, ALL)).toMatchObject({ ok: true, template: "m15mutate" });
    expect(remixFrameFor(patch as never, new Set([...ALL].filter((key) => !key.startsWith("m15mutate/"))))).toMatchObject({ ok: true, template: "m15" });
  });
});

describe("the designs the landings read", () => {
  it("are what they say", () => {
    expect(Object.keys(MUTATE_AI_DESIGNS).sort()).toEqual(["mutate-bare", "mutate-human", "mutate-later", "mutate-line", "plain"]);
  });
});

describe("the deck follow (owner Q2 2026-12-09: kept; only FROM M15)", () => {
  const deck = (over: Record<string, unknown> = {}, colorIdentity: string[] = ["green"]) =>
    resolveDeckCardFrame({
      cardType: "creature",
      colorIdentity: colorIdentity as never,
      verifiedKeys: ALL,
      face: { cardType: "creature", subtypes: ["Beast"], supertype: null, title: "Gemrazer", rulesText: GEMRAZER, power: "4", toughness: "4", ...over },
    });

  it("a plain creature with its Mutate line: M15 → the mutate frame", () => {
    expect(deck()).toBe("m15mutate");
    expect(deck({ rulesText: "Reach" })).toBe("m15");
  });

  it("an Artifact, an Enchantment or a Snow creature keeps the dress its words chose — as main", () => {
    expect(deck({ supertype: "Artifact" })).toBe("m15artifact");
    expect(deck({ supertype: "Enchantment" })).toBe("m15nyx");
    expect(deck({ supertype: "Snow" })).toBe("m15snow");
    // …as the same words without a Mutate line land.
    expect(deck({ supertype: "Artifact", rulesText: "Reach" })).toBe("m15artifact");
    expect(deck({ supertype: "Enchantment", rulesText: "Reach" })).toBe("m15nyx");
    expect(deck({ supertype: "Snow", rulesText: "Reach" })).toBe("m15snow");
  });

  it("a colourless creature with no Artifact word stays on M15", () => {
    expect(deck({}, ["colorless"])).toBe("m15");
  });
});
