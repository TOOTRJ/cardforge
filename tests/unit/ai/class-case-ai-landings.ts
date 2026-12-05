// The AI landings of a design that says Class or Case (TODO 4.5e; the #858
// check, round 3), every one keyed, on four verification states. The same
// function made tests/unit/ai/fixtures/class-case-ai-main.json on main
// (fb08877a0); tests/unit/ai/class-case-ai.test.ts holds the branch to it.
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameFitOf } from "@/lib/ai/frame-brief";
import { remixFrameFor } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity, type FrameTemplate } from "@/types/card";

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const LEVELS = "(Gain the next level as a sorcery to add its ability.)\nWhen this Class enters, draw a card.\n{1}{W}: Level 2\nCreatures you control get +1/+1.\n{3}{W}: Level 3\nScry 2.";
const SOLVE = "When this Case enters, draw a card.\nTo solve — You control three artifacts. (If unsolved, solve at the beginning of your end step.)\nSolved — Creatures you control get +1/+1.";

export function aiLandings(printings: Record<string, ScryfallCard>): Record<string, string | null> {
  // Every template this tree has, plus the Class and Case frames by name
  // (main has neither: a key that names no template there changes nothing).
  const templates = [...new Set([...FRAME_TEMPLATE_VALUES, "class", "case"])];
  const all = new Set(templates.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
  const states: Record<string, Set<string>> = {
    none: new Set(),
    all,
    "m15-nyx-class-case": new Set(["m15", "m15nyx", "class", "case"].flatMap((t) => KEYS.map((k) => frameComboKey(t, k)))),
    "white-only": new Set([...all].filter((k) => k.endsWith("/w"))),
  };
  const designs: Record<string, { subtypes: string[]; rulesText: string; supertype: string | null }> = {
    "class-levels": { subtypes: ["Class"], rulesText: LEVELS, supertype: null },
    "class-plain": { subtypes: ["Class"], rulesText: "Draw a card.", supertype: null },
    "case-sections": { subtypes: ["Case"], rulesText: SOLVE, supertype: null },
    "class-creature": { subtypes: ["Class"], rulesText: LEVELS, supertype: "Creature" },
  };
  const colours: ColorIdentity[][] = [["white"], ["blue"], ["multicolor"], ["colorless"]];
  const out: Record<string, string | null> = {};
  for (const [state, keys] of Object.entries(states)) {
    for (const [design, face] of Object.entries(designs)) {
      for (const colorIdentity of colours) {
        for (const requested of ["m15", "m15nyx", "random", "class", "case"]) {
          for (const fallback of ["random", "none"] as const) {
            out[`resolve|${state}|${design}|${colorIdentity}|${requested}|${fallback}`] = resolveGeneratedFrame({
              cardType: "enchantment",
              requested: requested as FrameTemplate,
              colorIdentity,
              verifiedKeys: keys,
              face: { ...face, cardType: "enchantment", title: "Scholar's Talent", flavorText: null },
              random: () => 0,
              fallback,
            });
          }
        }
        for (const template of ["m15", "m15nyx"] as const) {
          const fit = frameFitOf({ template, cardType: "enchantment", colorIdentity, verifiedKeys: keys, face: { ...face, cardType: "enchantment", title: "Scholar's Talent", flavorText: null } });
          out[`fit|${state}|${design}|${colorIdentity}|${template}`] = `${fit.frame}|${fit.exact}`;
        }
      }
    }
    for (const [key, printing] of Object.entries(printings)) {
      const remix = remixFrameFor(mapScryfallToFormPatch(printing) as never, keys);
      out[`remix|${state}|${key}`] = remix.ok ? remix.template : `refused`;
    }
  }
  return out;
}
