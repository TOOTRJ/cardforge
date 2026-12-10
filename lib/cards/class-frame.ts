import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import type { FrameTemplate } from "@/types/card";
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
 *  and Case frames go — the creator's, the import's and an own card's
 *  remix's test: a Class frame takes a text with at least one level line, a
 *  Case frame one with To solve and Solved; every other frame any text. A
 *  GENERATED card is held to print's grammar instead (TODO 4.5e PR 4, the
 *  #893 check: lib/ai/class-case-design.ts generatedClassFrameFits). */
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
 *  lib/creator/card-kinds.ts; a test holds the two together). Since TODO
 *  4.5e PR 4 (the AI designer and its lint, owner answers 2026-12-09) the AI
 *  is taught both frames: the dialog offers them as the Enchantment kind's
 *  frames (lib/ai/frame-choices.ts), their briefs tell print's grammar
 *  (lib/ai/class-case-design.ts), and every OTHER frame's brief names these
 *  words only where saying one would really move the card onto a frame
 *  published in a colour the design may have (owner Q3 (a); lib/ai/
 *  frame-brief.ts) — the M15 frame and the Nyx dress of an enchantment.
 *  resolveGeneratedFrame's guard (generatedClassFrameFits) keeps a text
 *  outside print's grammar off them. */
export const CLASS_CASE_WORDS: readonly string[] = ["Class", "Case"];

/** The TEXTURED (starfield) look of each plain Class / Case frame (TODO
 *  4.5e PR 3, owner decision 11a): stored templates of their own, the plain
 *  body with the frame field the printed starfield. */
const TEXTURED_CLASS_LOOKS: Readonly<Record<string, FrameTemplate>> = { class: "classnyx", case: "casenyx" };

/** The textured look of a plain Class / Case frame (`class` → `classnyx`),
 *  or null for any other template. */
export function texturedClassLookOf(template: string | null | undefined): FrameTemplate | null {
  return template ? (TEXTURED_CLASS_LOOKS[template] ?? null) : null;
}

/** The plain frame of a textured Class / Case look (`classnyx` → `class`),
 *  or null for any other template. */
export function plainClassLookOf(template: string | null | undefined): FrameTemplate | null {
  const found = Object.entries(TEXTURED_CLASS_LOOKS).find(([, textured]) => textured === template);
  return found ? (found[0] as FrameTemplate) : null;
}

/** True on a textured Class / Case look (it draws the Nyx starfield). */
export function isTexturedClassLook(template: string | null | undefined): boolean {
  return plainClassLookOf(template) !== null;
}
