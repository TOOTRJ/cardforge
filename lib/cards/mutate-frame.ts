import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

/** The template is a MUTATE frame (TODO 4.7's mutate): its profile declares
 *  `mutate` — the text box's see-through band holds the card's Mutate line,
 *  the creator shows the Mutate cost control, and the AI is kept off it
 *  until its own PR. Read from the CODE profile, like every switch; never a
 *  list of templates. */
export function isMutateFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).mutate);
}

/** The verified combos with the mutate frame left out — what an AI path
 *  lands a card by until the frame's AI PR teaches the designer the Mutate
 *  line (TODO 4.7's mutate, PR 1; the pattern the Class and Case frames
 *  followed until their AI PR, TODO 4.5e PR 4): no generated card (the card job, the
 *  deck AI, a fill's frame) is drawn onto it at random or by name, and a
 *  remix never lands there — a mutate printing's remix lands where main's
 *  import did (mutateMainPatch, lib/creator/frame-resolve.ts).
 *  resolveGeneratedFrame and remixFrameFor read through it. */
export function withoutMutateFrame(verifiedKeys: ReadonlySet<string>): ReadonlySet<string> {
  const templates = mutateTemplates();
  let found = false;
  for (const key of verifiedKeys) {
    if (templates.has(key.slice(0, key.indexOf("/")))) {
      found = true;
      break;
    }
  }
  if (!found) return verifiedKeys;
  const cached = WITHOUT_MUTATE.get(verifiedKeys);
  if (cached) return cached;
  const out = new Set([...verifiedKeys].filter((key) => !templates.has(key.slice(0, key.indexOf("/")))));
  WITHOUT_MUTATE.set(verifiedKeys, out);
  return out;
}

/** The mutate templates (the profiles with `mutate`), read once. */
let MUTATE_TEMPLATES: ReadonlySet<string> | null = null;
function mutateTemplates(): ReadonlySet<string> {
  MUTATE_TEMPLATES ??= new Set(FRAME_TEMPLATE_VALUES.filter((template) => getFrameProfile(template).mutate));
  return MUTATE_TEMPLATES;
}
/** withoutMutateFrame's answer per list (a list is not changed in place). */
const WITHOUT_MUTATE = new WeakMap<ReadonlySet<string>, ReadonlySet<string>>();
