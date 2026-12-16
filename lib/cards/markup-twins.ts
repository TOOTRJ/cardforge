import { hasTextMarkup, stripTextMarkup, twinMarkup } from "@/lib/cards/text-markup";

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

// ---------------------------------------------------------------------------
// An EDIT's styled subtypes (TODO 6.31 follow-up). A saved card's subtypes
// are LOCKED on an edit (the creator never sends `subtypes` there:
// lib/creator/revise.ts), but their STYLING is display only — so an edit may
// send `printed_subtypes`, the stars of the STORED words and nothing else.
// The server holds it to that: a twin whose words (stripTextMarkup) are not
// the stored subtypes', or one sent beside subtypes that differ from the
// stored ones ITEM BY ITEM (a regroup — ["Time", "Lord Doctor"] for
// ["Time Lord", "Doctor"] — joins to the same words), is REFUSED with a
// typed field error — never stored as null (the maker asked for italic
// words, and a save that quietly dropped them is a card they did not make),
// and never a way to change the words: a twin's save leaves `subtypes` as
// stored. Null (or a blank) takes the styling off and is always accepted.
//
// The words are compared as the database's CHECK reads them
// (`cards_printed_subtypes_twin`, 0219: `array_to_string(subtypes, ' ')`,
// nothing dropped, nothing trimmed). The app only ever stores trimmed,
// non-empty subtypes (cardSubtypesBaseSchema) — for those `joined` is that
// string exactly; a row written outside the app with a blank, padded or
// null entry is refused in words that say so (no edit can fix it: the
// subtypes are locked; a remix's are tidied).
//
// A back face / second part is sent whole with its subtypes (they are
// editable there), so its twin is judged against the words it carries, as
// on a new card (backFaceTwins).
// ---------------------------------------------------------------------------

export const SUBTYPES_WORDS_LOCKED_CODE = "SUBTYPES_WORDS_LOCKED";
export const SUBTYPES_WORDS_LOCKED_MESSAGE =
  "An edit can set the subtypes' words in italic, never change them — they are the card's own. Reload the card and try again.";
export const SUBTYPES_UNTIDY_MESSAGE =
  "This card's subtypes were saved with a blank or space-padded entry, so an edit can't set them in italic. A remix of the card can.";

/** Whether two subtype lists are the same, item by item. */
function sameItems(a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((item, i) => item === y[i]);
}

/** Whether every stored subtype is what the app writes: a non-empty,
 *  trimmed text (so `joined` is the CHECK's `array_to_string` exactly). */
function tidyItems(items: readonly (string | null)[] | null | undefined): boolean {
  return (items ?? []).every((item) => typeof item === "string" && item !== "" && item === item.trim());
}

/** Whether an edit's `printed_subtypes` restyles the STORED subtypes: its
 *  words exactly theirs, and no other subtypes sent (none, or the stored
 *  ones item by item). Print typography leaves such a twin's characters
 *  alone (lib/validation/print-typography.ts). */
export function restylesStoredSubtypes(
  data: Pick<TwinFace, "subtypes" | "printed_subtypes">,
  stored: Pick<TwinFace, "subtypes">,
): boolean {
  return (
    (data.subtypes === undefined || sameItems(data.subtypes, stored.subtypes)) &&
    typeof data.printed_subtypes === "string" &&
    stripTextMarkup(data.printed_subtypes).trim() === joined(stored.subtypes).trim()
  );
}

/** Whether an edit's `title_markup` restyles the STORED title: the title
 *  not renamed (unsent, or sent as stored) and the twin's words exactly
 *  the stored title's. Print typography leaves such a twin's characters
 *  alone — curling a quote of "Urza's *Tower*" under an unchanged
 *  "Urza's Tower" made it the twin of other words, stored as null. */
export function restylesStoredTitle(
  data: { title?: string | null; title_markup?: string | null },
  stored: { title?: string | null },
): boolean {
  if (typeof data.title_markup !== "string") return false;
  const storedTitle = (stored.title ?? "").trim();
  if (typeof data.title === "string" && data.title.trim() !== storedTitle) return false;
  return stripTextMarkup(data.title_markup).trim() === storedTitle;
}

/** The refusal an edit's `printed_subtypes` meets, or null when the save may
 *  go on: none sent, a clear (null / blank), or the stars of the stored
 *  words — never a twin of other words, never one beside subtypes that
 *  differ item by item, never one over subtypes the CHECK reads otherwise. */
export function printedSubtypesEditRefusal(
  data: Pick<TwinFace, "subtypes" | "printed_subtypes">,
  stored: { subtypes?: readonly (string | null)[] | null },
): string | null {
  const twin = data.printed_subtypes;
  if (twin === undefined || twin === null || twin.trim() === "") return null;
  if (!tidyItems(stored.subtypes)) return SUBTYPES_UNTIDY_MESSAGE;
  if (data.subtypes !== undefined && !sameItems(data.subtypes, stored.subtypes as readonly string[] | null | undefined)) {
    return SUBTYPES_WORDS_LOCKED_MESSAGE;
  }
  return stripTextMarkup(twin).trim() === joined(stored.subtypes as readonly string[] | null | undefined).trim()
    ? null
    : SUBTYPES_WORDS_LOCKED_MESSAGE;
}

// ---------------------------------------------------------------------------
// The italic STAMP (frame_style.markup = "italic"). Migration 0219 flags
// every row whose rules areas or Types words hold a span and whose
// frame_style names no `markup` — the cards stored BEFORE italic text. On a
// merge Vercel can serve this code before Supabase has applied 0219 (its
// runner lags or fails silently, docs/ENVIRONMENTS.md §4): a card SAVED by
// this code meanwhile is italic text by design, baked italic at v81, and
// 0219 must not turn it literal afterwards. So both card actions stamp every
// row they write whose texts hold a span — the key 0219 skips. Never on a
// card without one (an edit that takes the last span out takes the stamp
// off), and a "literal" flag stays: its owner's switch (an edit's
// frame_anatomy.markup: "italic") takes it off, and the stamp follows.
// Drawn as an absent key draws (markupLiteral reads "literal" alone).
// ---------------------------------------------------------------------------

/** The texts migration 0219 reads: rules, every string of face_content,
 *  the Types words, and a back face's rules and Types words. */
export type StampTexts = {
  rules_text?: string | null;
  printed_types?: string | null;
  face_content?: unknown;
  back_face?: unknown;
};

/** Whether any text 0219 reads holds a span (its SQL is TEXT_MARKUP_SQL,
 *  this grammar). */
export function rulesAreasHoldSpan(row: StampTexts): boolean {
  const back = row.back_face && typeof row.back_face === "object" ? (row.back_face as Record<string, unknown>) : null;
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const strings: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === "string") strings.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(row.face_content);
  return [row.rules_text, row.printed_types, text(back?.rules_text), text(back?.printed_types), ...strings].some((t) => hasTextMarkup(t));
}

/** `frameStyle` with the stamp as the row's texts call for: "italic" added
 *  where a span is and no key is, taken off where no span is; a "literal"
 *  flag left alone. The very same object when nothing changes. */
export function withItalicStamp<S extends Record<string, unknown> | null | undefined>(frameStyle: S, row: StampTexts): S | Record<string, unknown> {
  const current = frameStyle?.markup;
  if (current === "literal") return frameStyle;
  const spans = rulesAreasHoldSpan(row);
  if (spans && current !== "italic") return { ...(frameStyle ?? {}), markup: "italic" };
  if (!spans && current === "italic") {
    const { markup: _stamp, ...rest } = frameStyle as Record<string, unknown>;
    void _stamp;
    return rest;
  }
  return frameStyle;
}

// ---------------------------------------------------------------------------
// A database migration 0219 has not reached yet (the deploy window) has no
// twin columns: a save that names one is refused by PostgREST (PGRST204,
// "Could not find the 'title_markup' column…"; 42703 on a read). The save
// is NOT retried without the twin — the maker asked for italic words, and a
// card saved without them, said or not, is a card they did not make — it is
// refused with words that say what to do. Only a card with a styled name or
// subtypes names the columns, so no other save meets it.
// ---------------------------------------------------------------------------

export const ITALIC_TWINS_UNAVAILABLE_CODE = "ITALIC_TWINS_UNAVAILABLE";
export const ITALIC_TWINS_UNAVAILABLE_MESSAGE =
  "Italic words in a card's name or subtypes can't be saved for a few minutes while the site finishes an update. Take the italics off the name and subtypes to save now, or try again shortly.";

/** Whether a write's error is the database not having a twin column yet. */
export function isMissingTwinColumn(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error || (error.code !== "PGRST204" && error.code !== "42703")) return false;
  return /\b(title_markup|printed_subtypes)\b/.test(error.message ?? "");
}
