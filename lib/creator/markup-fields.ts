// ---------------------------------------------------------------------------
// The creator's display twins (italic text, migration 0219 —
// lib/cards/text-markup.ts): the NAME and the SUBTYPES keep their plain words
// in the form fields every reader looks at (`title`, `subtypes_text`, and
// the back face's) and their styled text beside them (`title_markup`,
// `subtypes_markup`). The field the maker types in is a view of the two
// (components/creator/markup-fields.tsx MarkupTwinInput). Pure.
// ---------------------------------------------------------------------------

import { hasTextMarkup, stripTextMarkup, twinMarkup } from "@/lib/cards/text-markup";
import { parseSubtypes } from "@/lib/creator/card-fields";

/** The styled text while it is still exactly the field's words (as typed —
 *  a space being typed at its end is kept), else the words. */
function viewOf(text: string, twin: string | null | undefined): string {
  return twin && hasTextMarkup(twin) && stripTextMarkup(twin) === text ? twin : text;
}

/** What the Name field shows. */
export function nameFieldText(title: string, titleMarkup: string | null | undefined): string {
  return viewOf(title, titleMarkup);
}

/** What the Subtypes field shows (its comma-separated text). */
export function subtypesFieldText(subtypesText: string, subtypesMarkup: string | null | undefined): string {
  return viewOf(subtypesText, subtypesMarkup);
}

/** A name as typed in the field → the words and the twin ("" without a
 *  span). */
export function typedName(typed: string): { text: string; twin: string } {
  return { text: stripTextMarkup(typed), twin: hasTextMarkup(typed) ? typed : "" };
}

/** The Subtypes field's text as typed → the words and the twin. */
export function typedSubtypes(typed: string): { text: string; twin: string } {
  return { text: stripTextMarkup(typed), twin: hasTextMarkup(typed) ? typed : "" };
}

/** The name's twin a save sends: the styled name while it holds a span and
 *  is the name's words exactly — else null. */
export function titleMarkupOut(title: string, titleMarkup: string | null | undefined): string | null {
  return twinMarkup(titleMarkup, title.trim());
}

/** The subtypes' twin a save sends (cards.printed_subtypes): the Subtypes
 *  field's styled text read as the subtypes are (parseSubtypes: comma or line
 *  separated, trimmed, ten at most), joined with spaces — while it holds a
 *  span and its words are the saved subtypes' (a span across a comma, "*Goblin,
 *  Wizard*", is one span across the joined words); else null. */
export function printedSubtypesOut(subtypesMarkup: string | null | undefined, subtypes: readonly string[]): string | null {
  if (!subtypesMarkup || !hasTextMarkup(subtypesMarkup)) return null;
  return twinMarkup(parseSubtypes(subtypesMarkup).join(" "), subtypes.join(" "));
}

/** The subtypes' styled twin after the CREATOR itself changed the words (a
 *  kind's pick wrote or took out its word — the Room's "Room", Room PR 2c,
 *  components/creator/borrowed-words.tsx): the same change made to the twin
 *  while the field shows it (a span, and the words before the change), kept
 *  only if it is then the words after it — else null, nothing to write (a
 *  twin out of step is shown and saved nowhere, as before). Without it the
 *  pick left the twin behind and the maker's italic subtypes were dropped
 *  from the save. */
export function subtypesTwinAfter(
  textBefore: string,
  twin: string | null | undefined,
  change: (text: string) => string,
): string | null {
  if (!twin || subtypesFieldText(textBefore, twin) !== twin) return null;
  const next = change(twin);
  return stripTextMarkup(next) === change(textBefore) ? next : null;
}
