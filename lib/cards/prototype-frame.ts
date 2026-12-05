import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// The Prototype frame and the AI (TODO 4.7, PR 1; owner decision 10) — as
// lib/cards/class-frame.ts holds the Class and Case frames: until the
// frame's AI PR teaches the designer the Prototype line, the AI is taught
// nothing of it. No AI path lands a card on it (the card job, the deck AI,
// a fill, a remix of a printing — withoutPrototypeFrames, read by
// resolveGeneratedFrame and remixFrameFor beside withoutClassCaseFrames;
// the kind gate keeps every generated creature off it besides), the AI
// dialog never offers it (lib/ai/frame-choices.ts aiFrameOptions), and no
// per-field fill writes its rules text (PROTOTYPE_UNFILLED_FIELDS,
// lib/ai/card-fill-shared.ts). A remix of the maker's OWN prototype keeps
// no Prototype frame (lib/ai/remix-mechanics.ts keptOwnFrame).
// ---------------------------------------------------------------------------

/** True on a frame whose profile has `prototype` (the Prototype frame) —
 *  read from the CODE profile, like every switch; never a list of
 *  templates. */
export function isPrototypeFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).prototype);
}

/** The verified combos with the Prototype frame's left out — what an AI
 *  path lands a card by until the frame's AI PR. Hot, as
 *  withoutClassCaseFrames: the templates are known once, a key is tested by
 *  its prefix, a list holding none comes back as it is, and one that does is
 *  filtered once per list. */
export function withoutPrototypeFrames(verifiedKeys: ReadonlySet<string>): ReadonlySet<string> {
  const templates = prototypeTemplates();
  let found = false;
  for (const key of verifiedKeys) {
    if (templates.has(key.slice(0, key.indexOf("/")))) {
      found = true;
      break;
    }
  }
  if (!found) return verifiedKeys;
  const cached = WITHOUT_PROTOTYPE.get(verifiedKeys);
  if (cached) return cached;
  const out = new Set([...verifiedKeys].filter((key) => !templates.has(key.slice(0, key.indexOf("/")))));
  WITHOUT_PROTOTYPE.set(verifiedKeys, out);
  return out;
}

/** The Prototype templates (the profiles with `prototype`), read once. */
let PROTOTYPE_TEMPLATES: ReadonlySet<string> | null = null;
function prototypeTemplates(): ReadonlySet<string> {
  PROTOTYPE_TEMPLATES ??= new Set(FRAME_TEMPLATE_VALUES.filter((template) => getFrameProfile(template).prototype));
  return PROTOTYPE_TEMPLATES;
}
/** withoutPrototypeFrames' answer per list. */
const WITHOUT_PROTOTYPE = new WeakMap<ReadonlySet<string>, ReadonlySet<string>>();
