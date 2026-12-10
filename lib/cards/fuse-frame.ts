import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// The fuse dress and the AI (TODO 4.7's fuse) — as lib/cards/class-frame.ts
// holds the Class and Case frames (and lib/cards/prototype-frame.ts held the
// Prototype frame until its AI PR): until the dress's AI PR teaches the
// designer the fuse bar
// (one Fuse line, printed once, the halves' boxes shorter), the AI is
// taught nothing of it. No AI path lands a card on it — the card job, the
// deck AI, a fill, a remix of a printing (the deck remix, Bulk Customize and
// Re-art, which resolve their frame through remixFrameFor), the estimate —
// withoutFuseFrames, read by resolveGeneratedFrame and remixFrameFor (the
// mutate frame's withoutMutateFrame was the last beside it until its AI PR);
// the AI dialog never offers it (lib/ai/
// frame-choices.ts aiFrameOptions); and a remix of the maker's OWN fuse card
// keeps no fuse frame (lib/ai/remix-mechanics.ts keptOwnFrame): it lands on
// the split frame, the AI's text in both boxes, as main's.
// ---------------------------------------------------------------------------

/** True on a frame whose profile has `fuseBar` (the split frame's fuse
 *  dress) — read from the CODE profile, like every switch; never a list of
 *  templates. */
export function isFuseFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).fuseBar);
}

/** The verified combos with the fuse dress left out — what an AI path lands
 *  a card by until the dress's AI PR. Hot (every generated frame and
 *  every remix reads it): the templates are known once, a key is tested by its prefix, a list holding
 *  none comes back as it is, and one that does is filtered once per list. */
export function withoutFuseFrames(verifiedKeys: ReadonlySet<string>): ReadonlySet<string> {
  const templates = fuseTemplates();
  let found = false;
  for (const key of verifiedKeys) {
    if (templates.has(key.slice(0, key.indexOf("/")))) {
      found = true;
      break;
    }
  }
  if (!found) return verifiedKeys;
  const cached = WITHOUT_FUSE.get(verifiedKeys);
  if (cached) return cached;
  const out = new Set([...verifiedKeys].filter((key) => !templates.has(key.slice(0, key.indexOf("/")))));
  WITHOUT_FUSE.set(verifiedKeys, out);
  return out;
}

/** The fuse templates (the profiles with `fuseBar`), read once. */
let FUSE_TEMPLATES: ReadonlySet<string> | null = null;
function fuseTemplates(): ReadonlySet<string> {
  FUSE_TEMPLATES ??= new Set(FRAME_TEMPLATE_VALUES.filter((template) => getFrameProfile(template).fuseBar));
  return FUSE_TEMPLATES;
}
/** withoutFuseFrames' answer per list. */
const WITHOUT_FUSE = new WeakMap<ReadonlySet<string>, ReadonlySet<string>>();
