import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";

/** The template is a LEVELER frame (TODO 4.5e): its profile declares
 *  `levels` — the text box is three fixed bands, the creator shows the level
 *  editor, and the AI writes the text in the leveler's shape. Read from the
 *  CODE profile, like every switch; never a list of templates. */
export function isLevelerFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).levels);
}
