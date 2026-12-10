// The AI landings of a CREATURE design (TODO 4.7's mutate, its AI PR), with
// and without a Mutate line, every one keyed, on four verification states.
// The same function made tests/unit/ai/fixtures/mutate-ai-main.json on main
// (c57af78cf); tests/unit/ai/mutate-ai.test.ts holds the branch to it.
import { resolveDeckCardFrame, resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameFitOf } from "@/lib/ai/frame-brief";
import { remixFrameFor } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES, type ColorIdentity, type FrameTemplate } from "@/types/card";

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const REMINDER =
  "(If you cast this spell for its mutate cost, put it over or under target non-Human creature you own. They mutate into the creature on top plus all abilities from under it.)";
const BOX = "Flying\nWhenever this creature mutates, draw a card.";

/** The designs, each a creature: print's shape, the line on a later line,
 *  a line with no braces, none at all, a Human. */
export const MUTATE_AI_DESIGNS: Record<string, { subtypes: string[]; rulesText: string; supertype: string | null }> = {
  "mutate-line": { subtypes: ["Beast"], rulesText: `Mutate {2}{G} ${REMINDER}\n${BOX}`, supertype: null },
  "mutate-later": { subtypes: ["Beast"], rulesText: `Flying\nMutate {2}{G} ${REMINDER}`, supertype: null },
  "mutate-bare": { subtypes: ["Beast"], rulesText: `Mutate 2G\n${BOX}`, supertype: null },
  plain: { subtypes: ["Beast"], rulesText: BOX, supertype: null },
  "mutate-human": { subtypes: ["Human", "Wizard"], rulesText: `Mutate {2}{G} ${REMINDER}\n${BOX}`, supertype: null },
};

export function mutateAiLandings(printings: Record<string, ScryfallCard>): Record<string, string | null> {
  const all = new Set(FRAME_TEMPLATE_VALUES.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
  const states: Record<string, Set<string>> = {
    none: new Set(),
    all,
    "m15-mutate": new Set(["m15", "m15mutate"].flatMap((t) => KEYS.map((k) => frameComboKey(t as FrameTemplate, k)))),
    "white-only": new Set([...all].filter((k) => k.endsWith("/w"))),
  };
  const colours: ColorIdentity[][] = [["white"], ["green"], ["multicolor"], ["colorless"]];
  const out: Record<string, string | null> = {};
  for (const [state, keys] of Object.entries(states)) {
    for (const [design, face] of Object.entries(MUTATE_AI_DESIGNS)) {
      for (const colorIdentity of colours) {
        const card = { ...face, cardType: "creature" as const, title: "Gemrazer", flavorText: null, power: "4", toughness: "4" };
        for (const requested of ["m15", "m15mutate", "random", "extendedart"]) {
          for (const fallback of ["random", "none"] as const) {
            out[`resolve|${state}|${design}|${colorIdentity}|${requested}|${fallback}`] = resolveGeneratedFrame({
              cardType: "creature",
              requested: requested as FrameTemplate,
              colorIdentity,
              verifiedKeys: keys,
              face: card,
              random: () => 0,
              fallback,
            });
          }
        }
        for (const template of ["m15", "extendedart"] as const) {
          const fit = frameFitOf({ template, cardType: "creature", colorIdentity, verifiedKeys: keys, face: card });
          out[`fit|${state}|${design}|${colorIdentity}|${template}`] = `${fit.frame}|${fit.exact}`;
        }
        out[`deck|${state}|${design}|${colorIdentity}`] = resolveDeckCardFrame({ cardType: "creature", colorIdentity, verifiedKeys: keys, face: card });
      }
    }
    for (const [key, printing] of Object.entries(printings)) {
      const remix = remixFrameFor(mapScryfallToFormPatch(printing) as never, keys);
      out[`remix|${state}|${key}`] = remix.ok ? remix.template : `refused`;
    }
  }
  return out;
}
