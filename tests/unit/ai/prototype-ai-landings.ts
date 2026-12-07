// The AI landings of a design with a Prototype line (TODO 4.7, PR 1; owner
// decision 10), every one keyed, on four verification states. The same
// function made tests/unit/ai/fixtures/prototype-ai-main.json on main
// (87ded9070, its requests for the Prototype frame BY NAME left out: main has
// no such template); tests/unit/ai/prototype-ai.test.ts holds the branch to
// it — every landing but a prototype printing's remix onto the frame where it
// is verified in the band's colour (the frame's AI PR).
import { resolveGeneratedFrame } from "@/lib/creator/frame-random";
import { frameFitOf } from "@/lib/ai/frame-brief";
import { remixFrameFor } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import type { ScryfallCard } from "@/lib/scryfall/client";
import { FRAME_TEMPLATE_VALUES, type CardType, type ColorIdentity, type FrameTemplate } from "@/types/card";

const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const REMINDER = "(You may cast this spell with different mana cost, color, and size. It keeps its abilities and types.)";
const LINE = `Prototype {1}{W} — 2/2 ${REMINDER}\nVigilance`;

export function aiLandings(printings: Record<string, ScryfallCard>): Record<string, string | null> {
  // Every template this tree has, plus the Prototype frame by name (main has
  // none: a key that names no template there changes nothing).
  const templates = [...new Set([...FRAME_TEMPLATE_VALUES, "prototype"])];
  const all = new Set(templates.flatMap((t) => KEYS.map((k) => frameComboKey(t, k))));
  const states: Record<string, Set<string>> = {
    none: new Set(),
    all,
    "m15-artifact-prototype": new Set(["m15", "m15artifact", "extendedart", "prototype"].flatMap((t) => KEYS.map((k) => frameComboKey(t, k)))),
    "white-only": new Set([...all].filter((k) => k.endsWith("/w"))),
  };
  const designs: Record<string, { cardType: CardType; supertype: string | null; subtypes: string[]; rulesText: string; power: string | null; toughness: string | null }> = {
    "artifact-creature-line": { cardType: "creature", supertype: "Artifact", subtypes: ["Construct"], rulesText: LINE, power: "4", toughness: "4" },
    "creature-line": { cardType: "creature", supertype: null, subtypes: ["Construct"], rulesText: LINE, power: "4", toughness: "4" },
    "artifact-creature-plain": { cardType: "creature", supertype: "Artifact", subtypes: ["Construct"], rulesText: "Vigilance", power: "4", toughness: "4" },
    "artifact-line": { cardType: "artifact", supertype: null, subtypes: [], rulesText: LINE, power: null, toughness: null },
  };
  const colours: ColorIdentity[][] = [["white"], ["blue"], ["multicolor"], ["colorless"]];
  const out: Record<string, string | null> = {};
  for (const [state, keys] of Object.entries(states)) {
    for (const [design, face] of Object.entries(designs)) {
      for (const colorIdentity of colours) {
        for (const requested of ["m15", "m15artifact", "random", "prototype"]) {
          for (const fallback of ["random", "none"] as const) {
            out[`resolve|${state}|${design}|${colorIdentity}|${requested}|${fallback}`] = resolveGeneratedFrame({
              cardType: face.cardType,
              requested: requested as FrameTemplate,
              colorIdentity,
              verifiedKeys: keys,
              face: { ...face, title: "Steel Prototype", flavorText: null },
              random: () => 0,
              fallback,
            });
          }
        }
        for (const template of ["m15", "m15artifact"] as const) {
          const fit = frameFitOf({ template, cardType: face.cardType, colorIdentity, verifiedKeys: keys, face: { ...face, title: "Steel Prototype", flavorText: null } });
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
