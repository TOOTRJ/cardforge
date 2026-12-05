import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";

/** The template is a MUTATE frame (TODO 4.7's mutate): its profile declares
 *  `mutate` — the text box's see-through band holds the card's Mutate line,
 *  the creator shows the Mutate cost control, and the AI is kept off it
 *  until its own PR. Read from the CODE profile, like every switch; never a
 *  list of templates. */
export function isMutateFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).mutate);
}
