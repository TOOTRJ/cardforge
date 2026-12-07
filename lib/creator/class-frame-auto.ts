// ---------------------------------------------------------------------------
// The creator's textured Class / Case (TODO 4.5e PR 3; owner decisions 11a
// and its answers of 2026-12-06) — the default switch of the Class / Case
// subtype follow:
//
//   * A NEW Class or Case — an Enchantment whose subtypes come to say Class
//     or Case (the subtype follow, lib/creator/card-kinds.ts SUBTYPE_DRESSES)
//     — starts on its TEXTURED look (`classnyx`, `casenyx`: every Class and
//     Case printed in 2026) where that is VERIFIED in the card's colour
//     (newClassFrame), else on the plain Class / Case, as before. Per colour,
//     as every creator frame is gated (frame_reviews): until the owner
//     verifies a textured look nothing changes — the textured Case is blue
//     only (MBC #62) until other colours are ticked.
//   * Never for a GOLD, TWO-COLOUR or COLOURLESS card: none was printed
//     textured (the looks' `m` and `c` are stand-ins, never referenced) — a
//     two-colour Class keeps its gold-split pair on the plain Class, a
//     colourless Case the see-through `case/c`.
//   * While the card wears the switch's pick, a colour chosen after the type
//     moves it on or off the textured look (defaultClassFrameIn). A frame the
//     maker picks ends that — the plain Class / Case in Variations is the way
//     back, and it sticks; so does a frame an import or an AI fill names.
//   * Stored cards keep their frame (an ADDITION: no bump, no sweep, no
//     badge); imports follow the printing (`class/nyx/2015`, `case/nyx/2015`).
//
// Pure and client-safe.
// ---------------------------------------------------------------------------

import { isFrameComboAvailable } from "@/lib/cards/frame-availability";
import { plainClassLookOf, texturedClassLookOf } from "@/lib/cards/class-frame";
import type { FrameTemplate } from "@/types/card";

/** The colour keys a textured look is printed in: one colour only. */
const TEXTURED_COLOR_KEYS: ReadonlySet<string> = new Set(["w", "u", "b", "r", "g"]);

/** True when the switch may put a card of frame colour key `colorKey` on a
 *  textured Class / Case look at all (a one-colour card). */
export function texturedClassLookFits(colorKey: string): boolean {
  return TEXTURED_COLOR_KEYS.has(colorKey);
}

/** The plain Class / Case frame of a Class / Case look (`classnyx` →
 *  `class`, `class` → `class`), or null for any other template. */
export function classLookBase(template: string | null | undefined): FrameTemplate | null {
  if (texturedClassLookOf(template)) return template as FrameTemplate;
  return plainClassLookOf(template);
}

/** True when a card of `colorKey` may wear `dress` through the switch: the
 *  frame itself, or — for a plain Class / Case — its textured look, where
 *  either is verified in that colour. */
export function classLookAvailable(dress: FrameTemplate, colorKey: string, verifiedKeys: ReadonlySet<string>): boolean {
  if (isFrameComboAvailable(dress, colorKey, verifiedKeys)) return true;
  const textured = texturedClassLookOf(dress);
  return Boolean(textured && texturedClassLookFits(colorKey) && isFrameComboAvailable(textured, colorKey, verifiedKeys));
}

/** The frame a NEW card on the plain Class / Case `plain` starts on in
 *  `colorKey`: its textured look where that is verified there (and the
 *  colour allows it), else `plain`. */
export function newClassFrame(plain: FrameTemplate, colorKey: string, verifiedKeys: ReadonlySet<string>): FrameTemplate {
  const textured = texturedClassLookOf(plain);
  return textured && texturedClassLookFits(colorKey) && isFrameComboAvailable(textured, colorKey, verifiedKeys) ? textured : plain;
}

/** The switch's answer for a card on a Class / Case look in `colorKey`
 *  (the plain frame or its textured look): newClassFrame of its plain
 *  frame — or null for any other template. */
export function defaultClassFrameIn(current: string | null | undefined, colorKey: string, verifiedKeys: ReadonlySet<string>): FrameTemplate | null {
  const plain = classLookBase(current);
  return plain ? newClassFrame(plain, colorKey, verifiedKeys) : null;
}
