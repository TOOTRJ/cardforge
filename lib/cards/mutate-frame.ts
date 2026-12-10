import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";

/** The template is a MUTATE frame (TODO 4.7's mutate): its profile declares
 *  `mutate` — the text box's see-through band holds the card's Mutate line
 *  and the creator shows the Mutate cost control. Read from the CODE
 *  profile, like every switch; never a list of templates.
 *
 *  Since the frame's AI PR (owner answers 2026-12-09, Q8 / Q9 / Q14) the AI
 *  is taught it (lib/ai/mutate-design.ts): the dialog offers it as a frame
 *  of the Creature kind (lib/ai/frame-choices.ts), a design lands on it only
 *  with its Mutate line first in the grammar (resolveGeneratedFrame's
 *  generatedMutateFrameFits) — by name, or by the follow of a random /
 *  Surprise-me design (mutateDressFor; a frame picked by name sticks) — and
 *  every remix of a mutate printing lands where its import lands
 *  (remixFrameFor → finalizeImportMatch). */
export function isMutateFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).mutate);
}
