import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { getFrameProfile } from "@/lib/cards/template-layout";

// ---------------------------------------------------------------------------
// The fuse dress and the AI (TODO 4.7's fuse). Since the dress's AI PR (owner
// Q10–Q16 "as recommended", 2026-12-09; lib/ai/fuse-design.ts) the designer
// is taught it: the AI dialog's Split kind offers "Split | Fuse"
// (lib/ai/layout-design.ts AI_LAYOUT_SKINS), a fuse design lands on it where
// both halves' colours are verified there and each half the AI wrote ends
// with its Fuse line (layoutFitOf) — else on split, the maker told; a fill of
// the rules text keeps a half's Fuse line (mergeFuseFill); a printing's remix
// lands where its import lands, and an own fuse card's keeps the dress while
// a half holds its Fuse line (keptOwnFrame).
// What stays: no ONE-FACED design is a split card, so the generated landing
// (resolveGeneratedFrame, the random pool) never reads the dress —
// withoutFuseFrames (the mutate frame's withoutMutateFrame, beside it until
// the mutate AI PR, is gone).
// ---------------------------------------------------------------------------

/** True on a frame whose profile has `fuseBar` (the split frame's fuse
 *  dress) — read from the CODE profile, like every switch; never a list of
 *  templates. */
export function isFuseFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).fuseBar);
}

/** The verified combos with the fuse dress left out — what a ONE-FACED
 *  generated landing reads (resolveGeneratedFrame, the random pool): no
 *  one-faced design is a split card. Hot (every generated frame reads it): the
 *  templates are known once, a key is tested by its prefix, a list holding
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
