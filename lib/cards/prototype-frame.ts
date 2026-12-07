import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import { prototypeBandColors, prototypeCostFitsBox, prototypeSpansOf } from "@/lib/cards/prototype";
import { prototypeCostWidthPx } from "@/lib/cards/prototype-layout";

// ---------------------------------------------------------------------------
// The Prototype frame and the AI (TODO 4.7). Until the frame's AI PR the AI
// was taught nothing of it, as the Class and Case frames until theirs. Since
// that PR the designer writes the Prototype line (lib/ai/prototype-design.ts):
// the AI dialog offers the frame for its Prototype kind (lib/ai/
// frame-choices.ts — the kind gate keeps every design of another kind off
// it), a fill of the rules text keeps the card's own line (`prototype_text`,
// lib/ai/card-fill.ts), every remix of a printing lands where its import
// lands (remixFrameFor → finalizeImportMatch) and a remix of the maker's own
// prototype keeps the frame where the save's gates pass it (lib/ai/
// remix-mechanics.ts keptOwnFrame).
// ---------------------------------------------------------------------------

/** True on a frame whose profile has `prototype` (the Prototype frame) —
 *  read from the CODE profile, like every switch; never a list of
 *  templates. */
export function isPrototypeFrame(template: string | null | undefined): boolean {
  return Boolean(getFrameProfile(normalizeFrameTemplate(template)).prototype);
}

/** True when `template` can draw a generated card with this rules text: any
 *  frame but the Prototype frame, and that one only for a text whose
 *  Prototype line it draws as print does — its band in a colour the cost
 *  names, the cost inside print's longest box (resolveGeneratedFrame's
 *  gate; the kind gate keeps every design of another kind off the frame
 *  besides). */
export function prototypeFrameFits(template: string | null | undefined, rulesText: string | null | undefined): boolean {
  if (!isPrototypeFrame(template)) return true;
  const line = prototypeSpansOf(rulesText).line;
  if (!line || prototypeBandColors(line.cost).length === 0) return false;
  return prototypeCostFitsBox(prototypeCostWidthPx(line.cost, getFrameProfile(normalizeFrameTemplate(template))));
}
