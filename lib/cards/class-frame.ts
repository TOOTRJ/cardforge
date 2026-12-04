import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { caseTextFits, classTextFits } from "@/lib/cards/class-case";

/** What the template's text column is (TODO 4.5e): `levels` on a CLASS
 *  frame, `solve` on a CASE frame, null on every other — read from the CODE
 *  profile's `classText`, like every switch; never a list of templates. */
export function classFrameSections(template: string | null | undefined): "levels" | "solve" | null {
  return getFrameProfile(normalizeFrameTemplate(template)).classText?.sections ?? null;
}

/** submittedRulesOf's option for a card on `template` (lib/creator/
 *  structured-rules.ts): `{ classFrame }` on a Class or Case frame, else
 *  nothing. */
export function classFrameOption(template: string | null | undefined): { classFrame?: "levels" | "solve" } {
  const sections = classFrameSections(template);
  return sections ? { classFrame: sections } : {};
}

/** True when the card's text may stand on `template` as far as the Class
 *  and Case frames go — the AI guard (owner decision: PR 1 holds the AI to
 *  the shape, PR 4 teaches it): a Class frame takes a text with at least one
 *  level line, a Case frame one with To solve and Solved; every other frame
 *  any text. */
export function classFrameFits(template: string | null | undefined, rulesText: string | null | undefined): boolean {
  const sections = classFrameSections(template);
  if (sections === "levels") return classTextFits(rulesText);
  if (sections === "solve") return caseTextFits(rulesText);
  return true;
}
