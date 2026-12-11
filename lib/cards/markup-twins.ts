import { twinMarkup } from "@/lib/cards/text-markup";

// ---------------------------------------------------------------------------
// What a save stores of italic text's DISPLAY TWINS (migration 0219,
// lib/cards/text-markup.ts): `cards.title_markup` / `printed_subtypes` and
// the same keys in `back_face`. Both card actions run every payload through
// these, so a twin is stored only while it holds a span AND strips to the
// column it styles (twinMarkup) — a stale one (the name changed by anything
// that did not restyle it) is dropped, never stored, and the DB's
// `cards_*_twin` CHECKs (which are only a floor: the twin differs from its
// column by stars alone) can never refuse a save the app makes.
//
// A card without italic words carries no key: a new card's insert names
// none, an edit sends none, and every pinned payload stays main's.
// ---------------------------------------------------------------------------

type TwinFace = {
  title?: string | null;
  title_markup?: string | null;
  subtypes?: readonly string[] | null;
  printed_subtypes?: string | null;
};

const joined = (subtypes: readonly string[] | null | undefined) => (subtypes ?? []).filter(Boolean).join(" ");

/** A second face's twins as stored: each key only while it is a live twin
 *  of the face's own name / subtypes. */
function backFaceTwins<B extends TwinFace>(back: B): B {
  if (back.title_markup === undefined && back.printed_subtypes === undefined) return back;
  const { title_markup: titleMarkup, printed_subtypes: printedSubtypes, ...rest } = back;
  const name = twinMarkup(titleMarkup, back.title);
  const subtypes = twinMarkup(printedSubtypes, joined(back.subtypes));
  return { ...rest, ...(name ? { title_markup: name } : {}), ...(subtypes ? { printed_subtypes: subtypes } : {}) } as B;
}

/**
 * A NEW card's payload with its twins as stored: each column only while it
 * is a live twin (else the key is dropped — the insert stores NULL), the
 * back face's likewise.
 */
export function withMarkupTwins<T extends TwinFace & { back_face?: TwinFace | null }>(data: T): T {
  const out = { ...data };
  if (out.title_markup !== undefined) {
    const twin = twinMarkup(out.title_markup, out.title);
    if (twin) out.title_markup = twin;
    else delete out.title_markup;
  }
  if (out.printed_subtypes !== undefined) {
    const twin = twinMarkup(out.printed_subtypes, joined(out.subtypes));
    if (twin) out.printed_subtypes = twin;
    else delete out.printed_subtypes;
  }
  if (out.back_face) out.back_face = backFaceTwins(out.back_face);
  return out;
}

/**
 * An EDIT's patch with its twins as they will be stored, judged on the card
 * as it will be saved (the patch over the stored row):
 *   * a twin the patch sends is stored only while it is live (null when it
 *     is not — which clears the column);
 *   * a patch that renames the card (or changes its subtypes) without
 *     sending the twin CLEARS a stored twin the new words leave stale — the
 *     maker changed the words, and their old styling no longer fits them;
 *   * a patch that names neither leaves the columns alone (an edit never
 *     changes a field its maker did not touch).
 * A back face the patch sends is judged on its own.
 */
export function withMarkupTwinsUpdate<T extends TwinFace & { back_face?: TwinFace | null }>(
  data: T,
  stored: TwinFace,
): T {
  const out = { ...data };
  const title = data.title !== undefined ? data.title : stored.title;
  if (data.title_markup !== undefined) {
    out.title_markup = twinMarkup(data.title_markup, title);
  } else if (data.title !== undefined && stored.title_markup && !twinMarkup(stored.title_markup, title)) {
    out.title_markup = null;
  }
  const subtypes = joined(data.subtypes !== undefined ? data.subtypes : stored.subtypes);
  if (data.printed_subtypes !== undefined) {
    out.printed_subtypes = twinMarkup(data.printed_subtypes, subtypes);
  } else if (data.subtypes !== undefined && stored.printed_subtypes && !twinMarkup(stored.printed_subtypes, subtypes)) {
    out.printed_subtypes = null;
  }
  if (out.back_face) out.back_face = backFaceTwins(out.back_face);
  return out;
}
