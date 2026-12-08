import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { FRAME_TEMPLATE_VALUES, type FrameTemplate } from "@/types/card";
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
  // Hot: every generated frame and every remix reads it, over a list of up
  // to every template × key (the #858 check, round 4: through the profiles
  // per key it put seconds on CI's sweeps). The templates are known once;
  // a key is tested by its prefix; a list holding none comes back as it is,
  // and one that does is filtered once per list.
  const templates = classCaseTemplates();
  let found = false;
  for (const key of verifiedKeys) {
    if (templates.has(key.slice(0, key.indexOf("/")))) {
      found = true;
      break;
    }
  }
  if (!found) return verifiedKeys;
  const cached = WITHOUT_CLASS_CASE.get(verifiedKeys);
  if (cached) return cached;
  const out = new Set([...verifiedKeys].filter((key) => !templates.has(key.slice(0, key.indexOf("/")))));
  WITHOUT_CLASS_CASE.set(verifiedKeys, out);
  return out;
}

/** The Class and Case templates (the profiles with `classText`), read once. */
let CLASS_CASE_TEMPLATES: ReadonlySet<string> | null = null;
function classCaseTemplates(): ReadonlySet<string> {
  CLASS_CASE_TEMPLATES ??= new Set(FRAME_TEMPLATE_VALUES.filter((template) => getFrameProfile(template).classText));
  return CLASS_CASE_TEMPLATES;
}
/** withoutClassCaseFrames' answer per list (a list is not changed in place:
 *  the verified keys are built once and read). */
const WITHOUT_CLASS_CASE = new WeakMap<ReadonlySet<string>, ReadonlySet<string>>();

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
