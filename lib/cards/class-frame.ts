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

/** True on a Class or Case frame (a profile with `classText`). */
export function isClassCaseFrame(template: string | null | undefined): boolean {
  return classFrameSections(template) !== null;
}

/** The subtype words the Class and Case frames dress (SUBTYPE_DRESSES in
 *  lib/creator/card-kinds.ts; a test holds the two together). Until TODO
 *  4.5e PR 4 (the AI designer and its lint) the AI is taught NEITHER frame
 *  (the #858 check): never offered one (lib/ai/frame-choices.ts
 *  aiFrameOptions), never told to use or avoid the words in another frame's
 *  brief (lib/ai/frame-brief.ts — every brief is main's), and no per-field
 *  fill writes a Class's or a Case's rules text (CLASS_CASE_UNFILLED_FIELDS,
 *  lib/ai/card-fill-shared.ts). resolveGeneratedFrame's guard
 *  (classFrameFits) still keeps a text outside the grammar off them. */
export const CLASS_CASE_WORDS: readonly string[] = ["Class", "Case"];

/** The verified combos with the Class and Case frames' left out — what an
 *  AI path lands a card by until TODO 4.5e PR 4 (the #858 check, round 3:
 *  no AI path puts a card on either frame in PR 1 — the card job, the deck
 *  AI, a fill, a remix of a printing; the design stays on the frame main
 *  gave it). resolveGeneratedFrame and remixFrameFor read through it; a
 *  remix of the user's OWN card on one keeps it only through the save's own
 *  gates (ownCardRemixFrame). */
export function withoutClassCaseFrames(verifiedKeys: ReadonlySet<string>): ReadonlySet<string> {
  let any = false;
  for (const key of verifiedKeys) if (isClassCaseFrame(key.split("/")[0])) any = true;
  if (!any) return verifiedKeys;
  return new Set([...verifiedKeys].filter((key) => !isClassCaseFrame(key.split("/")[0])));
}
