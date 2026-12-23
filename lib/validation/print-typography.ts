// ---------------------------------------------------------------------------
// Print typography on input (TODO 6.11) — what a maker types on a plain
// keyboard becomes the characters a printed card sets:
//
//   "quoted"            → “quoted”
//   can't, {T}'s, '90s  → can’t, {T}’s, ’90s
//   'quoted'            → ‘quoted’
//   Landfall - Whenever → Landfall — Whenever   (so the ability word is italic)
//   Landfall--Whenever  → Landfall — Whenever   (rules: the dash is spaced)
//   wait--what          → wait—what             (names, flavor: as typed)
//   Choose one -        → Choose one —
//   - Destroy / * Draw  → • Destroy / • Draw    (rules only, start of a line)
//   -Serra / -- Serra   → —Serra                (flavor only: the attribution)
//   goblin wizard       → Goblin Wizard         (a type-line part: each word
//                                                capitalised, TODO 3b.16)
//
// WHERE it runs (one function, the same answer everywhere):
//   * the creator, when a field loses focus (and when an AI fill, an idea or
//     a Scryfall import pours text into the form) — the field and the live
//     preview show the result at once, so nothing changes unseen at save;
//   * the server, on every save (lib/cards/actions.ts) — the one gate the
//     creator, the AI jobs, the deck remix and a crafted payload all pass.
//
// It never rewrites what is already right (a pasted ’ or — stays), never
// reads inside a `{…}` symbol token or a URL, and is idempotent. It converts
// to NOTHING a face cannot draw: the characters each field may gain are
// listed in PRINT_TYPOGRAPHY_CHARACTERS and a unit test holds that list to
// the ink of every face that field is drawn in (MPlantin, MPlantin italic,
// Beleren). That is why there is no U+2212 minus here: MPlantin maps it to
// an EMPTY glyph and both renderers set it as a hyphen (lib/cards/
// rules-box.ts) — "-1/-1" and "X-1" stay as typed. An ellipsis stays three
// full stops (the item never asked for one).
//
// No stored card changes by itself: a NEW card is converted whole, an EDIT
// only in the fields whose text the save changes (withPrintTypographyUpdate).
//
// Pure; shared client + server.
// ---------------------------------------------------------------------------

import { sagaCreatureTextAfterRows, splitSagaCreatureText } from "@/lib/cards/saga-creature";
import { capitalizeTypeWords, typesFieldText } from "@/lib/cards/type-line-field";
import type { CardType, FaceContent } from "@/types/card";
import {
  loyaltyFromRulesText,
  sagaFromRulesText,
  sagaMarkersFromRulesText,
  serializeLoyalty,
  serializeSaga,
  serializeSagaMarkers,
} from "@/lib/cards/face-content";
import { parseStationText, serializeStation } from "@/lib/cards/station";
import { mapClassCaseParts } from "@/lib/cards/class-case";
import { classFrameSections } from "@/lib/cards/class-frame";
import { mapLevelerParts } from "@/lib/cards/leveler";
import { mapMutateParts } from "@/lib/cards/mutate";
import { isMutateFrame } from "@/lib/cards/mutate-frame";
import { isDungeonFrame } from "@/lib/cards/dungeon-row";
import { dungeonEntryOf, mapDungeonRooms, parseDungeonText } from "@/lib/cards/dungeon";
import { mapPrototypeParts } from "@/lib/cards/prototype";
import { kindFromCard } from "@/lib/creator/card-kinds";
import { dfcBodyOf } from "@/lib/cards/dfc";
import { loyaltyLineParts } from "@/lib/cards/card-display";
import { restyleOnto, stripTextMarkup } from "@/lib/cards/text-markup";

/** How a field is read: a card name, a type-line part (supertype, subtype),
 *  rules-style text (rules, a loyalty row, a saga's intro and chapters) or
 *  flavor text. */
export type TypographyField = "name" | "type" | "rules" | "flavor";

/** Every character the conversion can put into a field that the maker did
 *  not type. Held to each face's ink by tests/unit/validation/
 *  print-typography.test.ts — add one here only with its ink. */
export const PRINT_TYPOGRAPHY_CHARACTERS: Readonly<Record<TypographyField, readonly string[]>> = {
  name: ["‘", "’", "“", "”", "—"],
  type: ["‘", "’", "“", "”", "—"],
  rules: ["‘", "’", "“", "”", "—", "•"],
  flavor: ["‘", "’", "“", "”", "—"],
};

// A `{…}` symbol token (never read inside: `{W/U}`, `{CHAOS}`, anything in
// braces on one line) or a URL up to its next whitespace.
const PROTECTED = /\{[^{}\n]*\}|(?:https?:\/\/|www\.)\S+/gi;

/** Words that open with an apostrophe (an elision), not with a quote. */
const ELISIONS = /^(?:tis|twas|twere|twill|til|em|n)(?![\p{L}\p{N}])/iu;

/** After these a quote OPENS: the start, whitespace, an opening bracket, a
 *  dash, or another opening quote — unless nothing follows it there: after a
 *  dash, a bracket or an opening quote, a quote that ends the line or stands
 *  before a space CLOSES (“So shouldn’t we—” is cut-off speech, as cards
 *  print it; `""` is an empty pair). After a space or at the start it still
 *  opens, so a quote typed last — the maker about to click a symbol in —
 *  is an opening one. */
function opensAfter(prev: string | undefined, next: string | undefined): boolean {
  if (prev === undefined || /\s/.test(prev)) return true;
  if (!/[([{—–‘“]/.test(prev)) return false;
  return next !== undefined && !/\s/.test(next);
}

/** Two hyphens (never part of a longer rule of them) → an em dash, with the
 *  spaces and tabs round them: kept as typed, or — in rules text — made one
 *  space each side (none at the start or the end of the line). One pass over
 *  the line: a regex with a leading `[ \t]*` re-reads a long run of spaces
 *  from every position in it. */
function doubleHyphens(text: string, spaced: boolean): string {
  const runs = /-{2,}/g;
  const isGap = (ch: string | undefined) => ch === " " || ch === "\t";
  let out = "";
  let done = 0;
  // Whether anything but space stands before the dash on its line.
  let inked = false;
  for (let run = runs.exec(text); run; run = runs.exec(text)) {
    const from = run.index;
    const to = from + run[0].length;
    if (run[0].length !== 2) continue;
    let before = from;
    while (before > done && isGap(text[before - 1])) before -= 1;
    let after = to;
    while (after < text.length && isGap(text[after])) after += 1;
    const lead = text.slice(done, before);
    out += lead;
    if (spaced) {
      inked ||= /\S/.test(lead);
      out += `${inked ? " " : ""}—${after === text.length ? "" : " "}`;
      inked = true;
    } else {
      out += `${text.slice(before, from)}—${text.slice(to, after)}`;
    }
    done = after;
    runs.lastIndex = after;
  }
  return out + text.slice(done);
}

function convertLine(rawLine: string, field: TypographyField, spacedDashes: boolean = field === "rules"): string {
  // A pasted Windows line ending stays where it is and is never read as the
  // line's last character ("Choose one -\r").
  const carriage = rawLine.endsWith("\r") ? "\r" : "";
  const line = carriage ? rawLine.slice(0, -1) : rawLine;
  // The protected spans are lifted out, the line's plain text converted with
  // a private-use placeholder standing where each was (so "{T}'s" still
  // reads as a letter-like thing before the apostrophe), then put back.
  const kept: string[] = [];
  let text = line.replace(PROTECTED, (match) => {
    kept.push(match);
    return "";
  });

  // --- The start of a line ---
  if (field === "rules") {
    // A list item: "- Destroy…" / "* Destroy…" → "• Destroy…". Never a
    // loyalty line typed with a spaced sign ("- 3: …").
    text = text.replace(/^(\s*)[*-](\s+)(?=\S)(?!(?:\d+|X)\s*:)/i, "$1•$2");
  } else if (field === "flavor") {
    // An attribution: "-Serra" / "-- Serra" → "—Serra", as cards print it.
    // (Not before another dash: "- —x" read again would lose its hyphen.)
    text = text.replace(/^(\s*)--?[ \t]*(?=[^\s\d—–-])/, "$1—");
  }

  // --- Dashes ---
  // Two hyphens (never part of a longer rule of them): an em dash. Rules
  // text sets its dashes spaced ("Landfall — Whenever"); a name or a flavor
  // line keeps the spacing it was typed with ("wait—what").
  text = doubleHyphens(text, spacedDashes);
  // A spaced hyphen between two words, or closing a line ("Choose one -").
  // Never before a number: "5 - 2" is a subtraction. Never beside another
  // dash or hyphen ("a - - b" stays: reading it one dash at a time would
  // give a different answer on a second pass).
  text = text.replace(/([^\s—–-]) - (?=[^\s\d—–-])/g, "$1 — ").replace(/([^\s—–-]) -$/, "$1 —");

  // --- Quotes ---
  if (text.includes('"') || text.includes("'")) {
    const out: string[] = [];
    let prev: string | undefined;
    // A `*…*` span's stars are never printed (lib/cards/text-markup.ts —
    // flavour's upright words, every other field's italic ones: `*"Red
    // Box"*`): a quote is read through them, so the one that opens a span
    // opens and the one that ends it closes.
    const throughStars = true;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      let next = i + 1;
      while (throughStars && text[next] === "*") next += 1;
      const following = text[next];
      let set = ch;
      if (ch === '"') {
        set = opensAfter(prev, following) ? "“" : "”";
      } else if (ch === "'") {
        // '90s, 'tis: an apostrophe although it opens the word. (The longest
        // elision is five letters; the slice keeps a long text linear. In
        // flavour it starts past the upright markup's stars, as `following`
        // does: '*tis* is an elision too.)
        const rest = text.slice(next, next + 7);
        const elision = /^\d/.test(rest) || ELISIONS.test(rest);
        set = opensAfter(prev, following) && !elision ? "‘" : "’";
      }
      out.push(set);
      if (!(throughStars && ch === "*")) prev = set;
    }
    text = out.join("");
  }

  // A type-line part prints each word with a capital (TODO 3b.16, owner
  // 2026-10-09): "goblin wizard" → "Goblin Wizard" — never inside a
  // protected span (still lifted out here).
  if (field === "type") text = capitalizeTypeWords(text);

  let next = 0;
  return text.replace(//g, () => kept[next++] ?? "") + carriage;
}

/** `text` as a printed card sets it. Line breaks, leading and trailing
 *  space and everything inside `{…}` or a URL are kept as they are. */
export function printTypography(text: string, field: TypographyField): string {
  return typeset(text, field);
}

function typeset(text: string, field: TypographyField, spacedDashes?: boolean): string {
  if (!text) return text;
  // (A private-use placeholder in the text itself would be mistaken for a
  // protected span: such a text is left alone.)
  if (text.includes("")) return text;
  return text
    .split("\n")
    .map((line) => convertLine(line, field, spacedDashes))
    .join("\n");
}

/** printTypography that never grows a text past `max` characters (only the
 *  spaced rules dash adds any): a text it would push over keeps its typed
 *  form, so a save never fails on a length the maker did not type. */
function within(text: string, field: TypographyField, max: number): string {
  const converted = printTypography(text, field);
  return converted.length > max && converted.length > text.length ? text : converted;
}

/** A dungeon room's words as print sets them (TODO 4.86) — the ONE rule for
 *  a room, on both sides: its NAME as a name ("--" an unspaced dash — a
 *  spaced one would part it from its effect — and never a list bullet: a
 *  "* Vault" stays a "* Vault"), its EFFECT as rules text. The room editor's
 *  blur (lib/creator/dungeon-rooms.ts tidyDungeonRoom) and every pass over a
 *  dungeon's text (dungeonRulesTypography) read it. */
export function dungeonRoomTypography(room: { name: string; effect: string }): { name: string; effect: string } {
  return { name: printTypography(room.name, "name"), effect: printTypography(room.effect, "rules") };
}

/** The boxes of a dungeon an edit leaves as they are: a room's name, its
 *  effect, the entry line the stored card holds (each box on its own — an
 *  edit of a room's effect never sets its name). */
export type DungeonKeptBoxes = {
  name: (name: string) => boolean;
  effect: (effect: string) => boolean;
  entry: (entry: string) => boolean;
};

/** A dungeon's entry line as print sets it (TODO 4.86 PR 4): rules text,
 *  but two hyphens are an UNSPACED em dash, kept as typed (the name and
 *  flavour rule) — the rules field's spaced dash ("Beware--the dead" →
 *  "Beware — the dead", "Beware--" → "Beware —", "--beware" → "— beware")
 *  would turn the line into a ROOM (lib/cards/dungeon.ts reads a spaced dash
 *  as a room's separator). So an entry-shaped line stays one
 *  (isDungeonEntryShaped): every other rule of rules text either leaves the
 *  shape as it is or is about characters an entry-shaped line can't hold
 *  (a spaced hyphen, a leading "- "). ONE rule — the room editor's blur
 *  (commitDungeonEntry) and every pass over the text (setEntry below). */
export function dungeonEntryTypography(entry: string): string {
  return typeset(entry, "rules", false);
}

/** The boxes the text `opened` holds (an edit's stored text; null: none —
 *  a new card's every box is set), as a form control hands them back —
 *  `same(typed, stored)`: the caller's reading of "unchanged". */
export function dungeonKeptBoxesOf(
  opened: string | null | undefined,
  same: (typed: string, stored: string) => boolean = (typed, stored) => typed.trim() === stored.trim(),
): DungeonKeptBoxes {
  const rooms = parseDungeonText(opened ?? "");
  const names = new Map(rooms.map((room) => [room.name.trim(), room.name]));
  const effects = new Map(rooms.map((room) => [room.effect.trim(), room.effect]));
  const entry = dungeonEntryOf(opened ?? "");
  const entries = new Map(entry ? [[entry.text, entry.text]] : []);
  const kept = (texts: Map<string, string>) => (typed: string) => {
    const stored = texts.get(typed.trim());
    return stored !== undefined && same(typed, stored);
  };
  return { name: kept(names), effect: kept(effects), entry: kept(entries) };
}

/** A dungeon's rules text as print sets it: room by room, box by box
 *  (dungeonRoomTypography) — never the whole text as rules text, which
 *  would set a "* Vault" as a list item and part a "Mind--Flayer Den" in
 *  two — and every link to a room whose name was set follows it
 *  (lib/cards/dungeon.ts mapDungeonRooms). `keep`: the boxes an edit leaves
 *  as they are — a name or an effect the stored card holds, each on its own
 *  (dungeonKeptBoxesOf; none on a new card). The room editor's blur
 *  (lib/creator/dungeon-rooms.ts), the plain text box's (dungeonTextTypeset)
 *  and the server's pass (`apply`, below). */
export function dungeonRulesTypography(text: string, keep: DungeonKeptBoxes | null = null): string {
  return mapDungeonRooms(
    text,
    (room) => {
      const keepName = keep?.name(room.name) ?? false;
      const keepEffect = keep?.effect(room.effect) ?? false;
      if (keepName && keepEffect) return null;
      const set = dungeonRoomTypography(room);
      return { name: keepName ? room.name : set.name, effect: keepEffect ? room.effect : set.effect };
    },
    // The entry line (Undercity's), a box of its own: rules text.
    (entry) => (keep?.entry(entry) ? null : dungeonEntryTypography(entry)),
  );
}

// ---------------------------------------------------------------------------
// Matching — a search reads typed and printed characters as the same
// ---------------------------------------------------------------------------

// TYPED_FORMS and typedForMatching() live in a dependency-free module of
// their own (lib/validation/typed-forms.ts) so a small client island can
// fold the same way without this file's imports; they stay exported here.
export { TYPED_FORMS, typedForMatching } from "@/lib/validation/typed-forms";

// ---------------------------------------------------------------------------
// The creator form — which field is which
// ---------------------------------------------------------------------------

/** The field kind of a creator form field by its name (`rules_text`,
 *  `back_face.title`, `loyalty_abilities.2.text`…), or null for a field the
 *  conversion never touches (costs, stats, the artist, tags, the footer
 *  mark, the collector fields). */
export function typographyFieldOf(name: string): TypographyField | null {
  // The nickname is a printed name too (TODO 6.3) — the front's, and a
  // double-faced back's own (TODO 6.3b).
  if (name === "nickname" || name === "back_face.nickname") return "name";
  const key = name.replace(/^back_face\./, "");
  if (key === "title") return "name";
  if (key === "supertype" || key === "subtypes_text" || key === "printed_types") return "type";
  // (…and the saga creature's box, TODO 4.5d: rules text after the chapters.)
  if (key === "rules_text" || key === "saga_intro" || key === "saga_creature_text") return "rules";
  if (/^(?:loyalty_abilities|saga_chapters)\.\d+\.text$/.test(key)) return "rules";
  if (key === "flavor_text") return "flavor";
  return null;
}

type TextPatch = {
  title?: string;
  /** The creator's display twins (italic text): the name / the Subtypes
   *  field's text WITH its spans — converted WITH their words
   *  (twinTypography), so a twin stays the twin of the words it styles (a
   *  remix of `goblin *wizard*` opens its field as `Goblin, *Wizard*`, never
   *  a stale twin). */
  title_markup?: string;
  subtypes_markup?: string;
  nickname?: string;
  supertype?: string;
  printed_types?: string | null;
  subtypes_text?: string;
  rules_text?: string;
  flavor_text?: string;
};

/**
 * A display twin (italic text: the name's / the subtypes' styled text)
 * converted WITH its words — `before` → `after`, its column as sent and as
 * it will be saved. Converted on its own, a twin goes out of step wherever a
 * rule reads a word whole and a star splits it (`*Fire -* Ice`, `Route 5 -
 * *2*`, `--` with a span edge between its hyphens, `'T*is*`: the twin's `‘`,
 * the words' `’`), or where the words are converted item by item (a kept
 * `goblin` beside an added `wizard`): stale, and dropped. So while its words
 * ARE the column's — as sent, or as converted — the twin is the CONVERTED
 * WORDS with its style carried onto them (restyleOnto): it strips to
 * `after` exactly. The words left as they were (an edit's unchanged name,
 * locked subtypes) leave its characters as they were. Any other twin is
 * stale (dropped, or an edit's refused, later): converted on its own, as
 * before. Pure; idempotent (a second pass aligns a text with itself).
 */
export function twinTypography(
  twin: string,
  before: string | null | undefined,
  after: string | null | undefined,
  field: TypographyField,
): string {
  if (typeof after === "string") {
    const words = stripTextMarkup(twin).trim();
    if (words === (before ?? "").trim() || printTypography(words, field) === after.trim()) {
      const restyled = restyleOnto(twin.trim(), after.trim());
      if (restyled !== null) return restyled;
    }
  }
  return printTypography(twin, field);
}

/** A face's subtypes as their twin is joined (cards.printed_subtypes). */
const joinedSubtypes = (subtypes: readonly (string | null)[] | null | undefined) => (subtypes ?? []).filter(Boolean).join(" ");

function textPatch<T extends TextPatch>(patch: T): T {
  const out = { ...patch };
  if (typeof out.title === "string") out.title = printTypography(out.title, "name");
  if (typeof out.title_markup === "string") out.title_markup = twinTypography(out.title_markup, patch.title, out.title, "name");
  if (typeof out.nickname === "string") out.nickname = printTypography(out.nickname, "name");
  if (typeof out.supertype === "string") out.supertype = printTypography(out.supertype, "type");
  if (typeof out.printed_types === "string") out.printed_types = printTypography(out.printed_types, "type");
  if (typeof out.subtypes_text === "string") out.subtypes_text = printTypography(out.subtypes_text, "type");
  if (typeof out.subtypes_markup === "string") {
    out.subtypes_markup = twinTypography(out.subtypes_markup, patch.subtypes_text, out.subtypes_text, "type");
  }
  if (typeof out.rules_text === "string") out.rules_text = printTypography(out.rules_text, "rules");
  if (typeof out.flavor_text === "string") out.flavor_text = printTypography(out.flavor_text, "flavor");
  return out;
}

/** A patch poured into the creator form (an AI fill, an idea, a Scryfall
 *  import, a remix's starting values): its text fields — and its second
 *  face's, and its loyalty / saga rows — as print sets them. Keys that are
 *  absent stay absent. */
export function printTypographyPatch<
  T extends TextPatch & {
    back_face?: TextPatch | null;
    saga_intro?: string;
    saga_creature_text?: string;
    loyalty_abilities?: ReadonlyArray<{ text: string }>;
    saga_chapters?: ReadonlyArray<{ text: string }>;
  },
>(patch: T): T {
  const out = textPatch(patch);
  if (out.back_face) out.back_face = textPatch(out.back_face);
  if (typeof out.saga_intro === "string") out.saga_intro = printTypography(out.saga_intro, "rules");
  if (typeof out.saga_creature_text === "string") out.saga_creature_text = printTypography(out.saga_creature_text, "rules");
  if (out.loyalty_abilities) {
    out.loyalty_abilities = out.loyalty_abilities.map((row) => ({ ...row, text: printTypography(row.text, "rules") }));
  }
  if (out.saga_chapters) {
    out.saga_chapters = out.saga_chapters.map((row) => ({ ...row, text: printTypography(row.text, "rules") }));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The server — a card payload as it is saved
// ---------------------------------------------------------------------------

// The lengths the schemas allow (lib/validation/card.ts); only rules-style
// text can grow, by one character per unspaced "--".
const RULES_MAX = 4000;
const ROW_MAX = 600;
const INTRO_MAX = 400;

type LoyaltyRow = { cost: string | null; text: string };
type SagaRow = { numerals: number[]; text: string };
type StationRow = { threshold: number; text: string; pt?: true };
type FaceContentText = {
  loyalty?: { abilities: LoyaltyRow[] };
  saga?: { intro?: string | null; chapters: SagaRow[] };
  /** The station frame's top band and tiers (TODO 4.27a). */
  station?: { intro?: string | null; tiers: StationRow[] };
};

type FaceText = {
  title?: string;
  /** Italic text's display twins (migration 0219): the name / subtypes with
   *  their `*…*` spans, converted as their columns are (a quote is read
   *  through the stars) — so a twin still strips to its converted column;
   *  null = an edit that cleared it. */
  title_markup?: string | null;
  printed_subtypes?: string | null;
  /** The face's nickname (the front's, TODO 6.3; a back's own, TODO 6.3b);
   *  null = an edit that emptied the front's. */
  nickname?: string | null;
  supertype?: string;
  /** The Types field as typed (TODO 3b.16); null = the built line. */
  printed_types?: string | null;
  subtypes?: string[];
  /** null = an edit that EMPTIED the field (updateCardSchema): nothing to
   *  convert, and it passes through to clear the column. */
  rules_text?: string | null;
  flavor_text?: string | null;
};

/** The text of a card payload the conversion reads (a structural slice of
 *  createCardSchema / updateCardSchema's output). */
export type TypographyPayload = FaceText & {
  back_face?: FaceText | null;
  face_content?: FaceContentText | null;
  /** Its template: a new dungeon's text is set room by room (an edit's is
   *  read from the stored row's when the patch names none). */
  frame_style?: unknown;
};

/** The same text of a stored row. */
export type StoredTypographyText = {
  title?: string | null;
  title_markup?: string | null;
  printed_subtypes?: string | null;
  nickname?: string | null;
  supertype?: string | null;
  printed_types?: string | null;
  card_type?: string | null;
  subtypes?: readonly string[] | null;
  rules_text?: string | null;
  flavor_text?: string | null;
  back_face?: unknown;
  face_content?: unknown;
  /** Its template tells a walker / saga from the card type alone. */
  frame_style?: unknown;
};

/** The rows as the creator serializes them into `rules_text`. */
function serializedRows(face: FaceContentText): string | null {
  if (face.loyalty) return serializeLoyalty(face.loyalty.abilities);
  if (face.saga) return serializeSaga(face.saga.intro, face.saga.chapters);
  if (face.station) return serializeStation(face.station.intro, face.station.tiers);
  return null;
}

/** A text as the editor and the schema hand it back: no carriage returns (a
 *  form control's value has none) and trimmed (every text schema trims). */
function asResent(text: string): string {
  return text.replace(/\r/g, "").trim();
}

/** Whether `next` is the stored text `stored`, resent: equal once both are
 *  read as the editor hands a text back. A row written outside the form (a
 *  seed, an old import) may hold a trailing space or a Windows line ending
 *  the form cannot send back — that difference is not an edit, and must not
 *  convert the field. Shared by the server's edit rule and the editor's
 *  blur. */
export function sameStoredText(next: string, stored: string | null | undefined): boolean {
  return next === (stored ?? "") || asResent(next) === asResent(stored ?? "");
}

/** Whether a field's text is converted: always on a new card; on an edit
 *  only when the save changes it (`stored` is what the row holds). */
type Changed = (next: string, stored: string | null | undefined) => boolean;

function faceText<T extends FaceText>(face: T, stored: StoredTypographyText | null, changed: Changed): T {
  const out = { ...face };
  // (The name's and the subtypes' words as sent: their twins follow them.)
  const titleSent = typeof out.title === "string" ? out.title : (stored?.title ?? null);
  const subtypesSent = out.subtypes ? joinedSubtypes(out.subtypes) : stored ? joinedSubtypes(stored.subtypes) : null;
  if (typeof out.title === "string" && changed(out.title, stored?.title)) {
    out.title = printTypography(out.title, "name");
  }
  if (typeof out.nickname === "string" && changed(out.nickname, stored?.nickname)) {
    out.nickname = printTypography(out.nickname, "name");
  }
  if (typeof out.supertype === "string" && changed(out.supertype, stored?.supertype)) {
    out.supertype = printTypography(out.supertype, "type");
  }
  // The Types field: "as stored" is the line the face PRINTS — the stored
  // text, else the line built from its supertype and card type, which is
  // what the editor shows and resends for a card nobody typed one for.
  if (typeof out.printed_types === "string") {
    const shown = stored
      ? typesFieldText({
          cardType: (stored.card_type ?? null) as CardType | null,
          supertype: stored.supertype,
          printedTypes: stored.printed_types,
        })
      : null;
    if (changed(out.printed_types, shown)) out.printed_types = printTypography(out.printed_types, "type");
  }
  if (out.subtypes) {
    const kept = new Set((stored?.subtypes ?? []).map(asResent));
    out.subtypes = out.subtypes.map((subtype) => (changed(subtype, kept.has(asResent(subtype)) ? subtype : null) ? printTypography(subtype, "type") : subtype));
  }
  // The display twins follow their words (twinTypography): converted WITH
  // them — an edit's restyle of words it left as they were (an unchanged
  // name, locked subtypes, a kept old-style subtype) keeps its characters.
  if (typeof out.title_markup === "string" && changed(out.title_markup, stored?.title_markup)) {
    const titleSaved = typeof out.title === "string" ? out.title : (stored?.title ?? null);
    out.title_markup = twinTypography(out.title_markup, titleSent, titleSaved, "name");
  }
  if (typeof out.printed_subtypes === "string" && changed(out.printed_subtypes, stored?.printed_subtypes)) {
    const subtypesSaved = out.subtypes ? joinedSubtypes(out.subtypes) : stored ? joinedSubtypes(stored.subtypes) : null;
    out.printed_subtypes = twinTypography(out.printed_subtypes, subtypesSent, subtypesSaved, "type");
  }
  if (typeof out.flavor_text === "string" && changed(out.flavor_text, stored?.flavor_text)) {
    out.flavor_text = printTypography(out.flavor_text, "flavor");
  }
  return out;
}

/** The row texts a stored card holds: its structured rows — and, for a
 *  walker or a saga saved before the structured editor (rules_text alone,
 *  no face_content), the rows the editor PARSES out of that text when it
 *  opens the card (lib/creator/card-fields.ts structuredRowsFrom) and sends
 *  back on every save. Without them such a card's every row would count as
 *  changed, and be converted by a save that edited none of them. */
function storedRowTexts(stored: StoredTypographyText | null): Set<string> {
  const texts = new Set<string>();
  const face = (stored?.face_content ?? null) as FaceContentText | null;
  for (const row of face?.loyalty?.abilities ?? []) if (typeof row?.text === "string") texts.add(asResent(row.text));
  for (const row of face?.saga?.chapters ?? []) if (typeof row?.text === "string") texts.add(asResent(row.text));
  if (typeof face?.saga?.intro === "string") texts.add(asResent(face.saga.intro));
  // A station card's top band and tiers, each a box of the tier editor — its
  // rows, and the rows its text holds (a card stored as plain text).
  for (const row of face?.station?.tiers ?? []) if (typeof row?.text === "string") texts.add(asResent(row.text));
  if (typeof face?.station?.intro === "string") texts.add(asResent(face.station.intro));
  if (stored?.rules_text && /^\d{1,2}\+\s*\|/m.test(stored.rules_text)) {
    const station = parseStationText(stored.rules_text.replace(/\r/g, ""));
    for (const row of station.tiers) texts.add(asResent(row.text));
    if (station.intro) texts.add(asResent(station.intro));
    // …and every tier LINE the text holds, past the three a card draws: a
    // fourth line sits in tier 3's text as typed, and becomes a tier of its
    // own when its maker removes another — a box they never typed in, which
    // a save must not typeset (the independent check of #549).
    const every = parseStationText(stored.rules_text.replace(/\r/g, ""), false, Number.POSITIVE_INFINITY);
    for (const row of every.tiers) texts.add(asResent(row.text));
  }
  // A leveler's top band and each level's abilities (TODO 4.5e), each a box
  // of the level editor: the parts its text holds.
  if (stored?.rules_text && storedKindOf(stored) === "leveler") {
    mapLevelerParts(stored.rules_text, (part) => {
      texts.add(asResent(part));
      return part;
    });
  }
  // …and a mutate card's two parts (TODO 4.7's mutate): its Mutate line and
  // the box's text below it — the band and the box, each its own part.
  if (stored?.rules_text && isMutateFrame(storedTemplateOf(stored))) {
    mapMutateParts(stored.rules_text, (part) => {
      texts.add(asResent(part));
      return part;
    });
  }
  // A prototype's box (TODO 4.7): every line but the Prototype line — the
  // abilities box of the Prototype editor; the line is the band's row.
  if (stored?.rules_text && storedKindOf(stored) === "prototype") {
    mapPrototypeParts(stored.rules_text, (part) => {
      texts.add(asResent(part));
      return part;
    });
  }
  // A Class's levels and a Case's sections (TODO 4.5e), each a box of the
  // Class / Case editor: the parts its text holds.
  const classSections = stored?.rules_text ? storedClassSectionsOf(stored) : null;
  if (stored?.rules_text && classSections) {
    mapClassCaseParts(stored.rules_text, classSections, (part) => {
      texts.add(asResent(part));
      return part;
    });
  }
  if (stored?.rules_text) {
    const text = stored.rules_text.replace(/\r/g, "");
    for (const row of loyaltyFromRulesText(text)) texts.add(asResent(row.text));
    const saga = sagaFromRulesText(text);
    for (const row of saga.chapters) texts.add(asResent(row.text));
    if (saga.intro) texts.add(asResent(saga.intro));
    // …and a saga creature's box (TODO 4.5d): the lines after its chapters,
    // a field of the editor of their own.
    const creature = splitSagaCreatureText(text).creatureText;
    if (creature) texts.add(asResent(creature));
    // …and, beside stored rows, the text after their serialization (what the
    // editor opens that field with: lib/cards/saga-creature.ts).
    const afterRows = sagaCreatureTextAfterRows(face as unknown as FaceContent | null, text);
    if (afterRows) texts.add(asResent(afterRows));
  }
  return texts;
}

/**
 * A stored walker's / saga's rows saved as PLAIN TEXT — or a leveler's text,
 * its parts the level editor's boxes, or a Class's or a Case's text, its
 * parts the editor's boxes (TODO 4.5e), or a prototype's, the Prototype
 * editor's line and box (TODO 4.7): more rows (or a
 * later chapter) than `face_content` stores, so the creator sends the rows
 * serialized and no `face_content` (lib/creator/structured-rules.ts). Each
 * line is still a row of the editor — a field of its own: read back out of
 * the text, a row the stored card already holds keeps its characters, and
 * only an edited row is converted. (Converted whole, the text re-set the
 * quotes of every row on a save that edited one — and the saved card no
 * longer read as the preview.) Null when this is not such a save: another
 * kind, a new card, or a text that is not the creator's serialization.
 */
function plainTextRows(
  text: string,
  stored: StoredTypographyText | null,
  row: (text: string, max: number) => string,
): string | null {
  if (!stored) return null;
  const kind = storedKindOf(stored);
  // A leveler (TODO 4.5e): its text is the level editor's boxes — the top
  // band and each level's abilities — between the level and P/T lines,
  // which no editor box holds (lib/cards/leveler.ts mapLevelerParts). A box
  // the stored card already holds keeps its characters; only an edited one
  // is converted, and the level and P/T lines never are.
  if (kind === "leveler") return mapLevelerParts(text, (part) => row(part, RULES_MAX));
  // A prototype (TODO 4.7): its text is the Prototype editor's two parts —
  // the Prototype line (its cost, P/T and print's reminder, written by the
  // editor in Scryfall's shape) and the abilities box, every other line
  // (lib/cards/prototype.ts mapPrototypeParts). The box the stored card
  // already holds keeps its characters; only an edited one is converted,
  // and the Prototype line never is.
  if (kind === "prototype") return mapPrototypeParts(text, (part) => row(part, RULES_MAX));
  // A Class or a Case (TODO 4.5e; the #858 check): its text is the Class /
  // Case editor's boxes — level 1's and each level's text, the Case's own
  // text and its two sections after their words — between lines no box
  // holds (the reminder, the level lines, the sections' words; lib/cards/
  // class-case.ts mapClassCaseParts). A box the stored card already holds
  // keeps its characters and its line ends; only an edited one is
  // converted.
  const classSections = storedClassSectionsOf(stored);
  if (classSections) return mapClassCaseParts(text, classSections, (part) => row(part, RULES_MAX));
  // A mutate card (TODO 4.7's mutate): its text is two parts — the Mutate
  // line (the band's, which the Mutate cost control and the reminder tick
  // write) and the box's text below it. A part the stored card already
  // holds keeps its characters; only an edited one is converted.
  if (isMutateFrame(storedTemplateOf(stored))) return mapMutateParts(text, (part) => row(part, RULES_MAX));
  if (kind === "planeswalker") {
    const rows = loyaltyFromRulesText(text);
    if (rows.length === 0 || serializeLoyalty(rows) !== text) return null;
    return serializeLoyalty(rows.map((r) => ({ ...r, text: row(r.text, ROW_MAX) })));
  }
  if (kind === "saga") {
    // By MARKER, not by number: a row saved under its stored marker
    // ("I, XI —", a numeral the editor has no number for) is the creator's
    // serialization too, and read as numbers it lost that numeral — the
    // text no longer matched, and the whole of it was converted.
    const saga = sagaMarkersFromRulesText(text);
    if (saga.rows.length === 0 || serializeSagaMarkers(saga.intro, saga.rows) !== text) return null;
    return serializeSagaMarkers(
      saga.intro === null ? null : row(saga.intro, INTRO_MAX),
      saga.rows.map((r) => ({ ...r, text: row(r.text, ROW_MAX) })),
    );
  }
  return null;
}

/** The stored card's kind, by its card type and frame. */
function storedKindOf(stored: StoredTypographyText): ReturnType<typeof kindFromCard> {
  return kindFromCard((stored.card_type ?? null) as CardType | null, storedTemplateOf(stored));
}

/** The stored card's frame template, or null. */
function storedTemplateOf(stored: StoredTypographyText): string | null {
  return templateOf(stored.frame_style);
}

/** A frame_style's template (a payload's or a stored row's), or null. */
function templateOf(frameStyle: unknown): string | null {
  const template = (frameStyle as { template?: unknown } | null | undefined)?.template;
  return typeof template === "string" ? template : null;
}

/** The stored card's Class / Case text sections (TODO 4.5e), by its frame:
 *  "levels" on a Class frame, "solve" on a Case frame, else null. */
function storedClassSectionsOf(stored: StoredTypographyText): "levels" | "solve" | null {
  const template = (stored.frame_style as { template?: unknown } | null | undefined)?.template;
  return typeof template === "string" ? classFrameSections(template) : null;
}

function apply<T extends TypographyPayload>(data: T, stored: StoredTypographyText | null, changed: Changed): T {
  let out = faceText(data, stored, changed);

  // The rows of a planeswalker or a saga, each its own field in the editor:
  // a row whose text the stored card already holds is left as it is.
  const rawFace = out.face_content ?? null;
  let face = rawFace;
  // (ONE rule for a row's text, the front walker's and a walker back's: a
  // text the stored face already holds as a row is kept as sent.)
  const rowOf = (kept: ReadonlySet<string>) => (text: string, max: number) =>
    changed(text, kept.has(asResent(text)) ? text : null) ? within(text, "rules", max) : text;
  const row = rowOf(storedRowTexts(stored));
  if (rawFace) {
    face = {
      ...rawFace,
      ...(rawFace.loyalty
        ? { loyalty: { ...rawFace.loyalty, abilities: rawFace.loyalty.abilities.map((r) => ({ ...r, text: row(r.text, ROW_MAX) })) } }
        : {}),
      ...(rawFace.saga
        ? {
            saga: {
              ...rawFace.saga,
              intro: typeof rawFace.saga.intro === "string" ? row(rawFace.saga.intro, INTRO_MAX) : rawFace.saga.intro,
              chapters: rawFace.saga.chapters.map((r) => ({ ...r, text: row(r.text, ROW_MAX) })),
            },
          }
        : {}),
      ...(rawFace.station
        ? {
            station: {
              ...rawFace.station,
              intro: typeof rawFace.station.intro === "string" ? row(rawFace.station.intro, ROW_MAX) : rawFace.station.intro,
              tiers: rawFace.station.tiers.map((r) => ({ ...r, text: row(r.text, ROW_MAX) })),
            },
          }
        : {}),
    };
    out = { ...out, face_content: face };
  }

  // A dungeon (TODO 4.86): its text is the room editor's rooms, one a line —
  // set room by room, box by box, a name as a name, a link following a name
  // that was set (dungeonRulesTypography: the editor's own rule). On an
  // edit a box — a room's name, its effect — the stored card already holds
  // keeps its characters: only the boxes the save changed are set. A new
  // card's every box is.
  const dungeon = isDungeonFrame(templateOf(data.frame_style) ?? (stored ? storedTemplateOf(stored) : null));
  if (dungeon && typeof out.rules_text === "string" && changed(out.rules_text, stored?.rules_text)) {
    const typed = out.rules_text;
    const keep = dungeonKeptBoxesOf(stored?.rules_text ?? null, (box, held) => !changed(box, held));
    const set = dungeonRulesTypography(typed, stored ? keep : null);
    // (Never a save refused on a length the maker did not type: `within`.)
    out.rules_text = set.length > RULES_MAX && set.length > typed.length ? typed : set;
  } else if (typeof out.rules_text === "string" && changed(out.rules_text, stored?.rules_text)) {
    // A walker's or a saga's rules_text is the creator's serialized copy of
    // its rows: it follows the ROWS (a kept row stays kept in the copy too),
    // never a second reading of the joined text.
    // …and so does the text of a walker / saga saved WITHOUT rows beside it
    // (more of them than face_content stores): its lines are still the
    // editor's rows.
    // …and a saga CREATURE's (TODO 4.5d): the rows' copy, then its box's
    // lines after the last chapter — a field of the editor of their own.
    const rowsText = rawFace ? serializedRows(rawFace) : null;
    const creatureBox =
      rawFace?.saga && rowsText !== null && out.rules_text.startsWith(`${rowsText}\n`) ? out.rules_text.slice(rowsText.length + 1) : null;
    const copyOfRows =
      rawFace && face && rowsText === out.rules_text
        ? serializedRows(face)
        : rawFace && face && creatureBox !== null
          ? `${serializedRows(face)}\n${row(creatureBox, ROW_MAX)}`
          : rawFace
            ? null
            : plainTextRows(out.rules_text, stored, row);
    out.rules_text =
      copyOfRows !== null && copyOfRows.length <= RULES_MAX ? copyOfRows : within(out.rules_text, "rules", RULES_MAX);
  }

  if (out.back_face) {
    const storedBack = (stored?.back_face ?? null) as StoredTypographyText | null;
    let back = faceText(out.back_face, storedBack, changed);
    if (typeof back.rules_text === "string" && changed(back.rules_text, storedBack?.rules_text)) {
      // A planeswalker back on a walker body (TODO 5.13d, owner Q4): its
      // rows ARE its rules text, a row a line, each a box of the editor — an
      // EDIT converts the lines the save changes and keeps every line the
      // stored back holds byte for byte (lib/creator/back-walker-rows.ts),
      // as a front walker's rows are kept (storedRowTexts). A new card's
      // back is converted whole, as before.
      const lines =
        storedBack && walkerBackOnBody(back, storedBack)
          ? walkerBackLines(back.rules_text, rowOf(new Set(loyaltyFromRulesText(storedBack.rules_text).map((r) => asResent(r.text)))))
          : null;
      back = { ...back, rules_text: lines !== null && lines.length <= RULES_MAX ? lines : within(back.rules_text, "rules", RULES_MAX) };
    }
    out = { ...out, back_face: back };
  }
  return out;
}

/** A back face typed Planeswalker whose body — sent, else stored — is a
 *  walker body (TODO 5.13d). */
function walkerBackOnBody(back: FaceText & { card_type?: unknown; frame_style?: unknown }, storedBack: StoredTypographyText): boolean {
  if (back.card_type !== "planeswalker") return false;
  const templateOf = (style: unknown) => (style as { template?: unknown } | null | undefined)?.template;
  const body = templateOf(back.frame_style) ?? templateOf(storedBack.frame_style);
  return typeof body === "string" && dfcBodyOf(body)?.walker === true;
}

/** A walker back's rules text, a row a line, each row's TEXT through the
 *  front walker's row rule (`row`: a text the stored back holds as a row's
 *  is kept as sent, whatever its cost — a cost changed alone converts
 *  nothing); the cost prefix is never converted (loyaltyLineParts, the
 *  renderers' reading). */
function walkerBackLines(text: string, row: (text: string, max: number) => string): string {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => {
      const parts = loyaltyLineParts(line);
      return `${parts.prefix}${row(parts.text, ROW_MAX)}`;
    })
    .join("\n");
}

/** A NEW card's payload (createCardAction — the creator, the AI jobs, the
 *  deck remix, an import): every text field as print sets it. */
export function withPrintTypography<T extends TypographyPayload>(data: T): T {
  return apply(data, null, () => true);
}

/** An EDIT's patch over the stored row: only the fields whose text the save
 *  CHANGES are converted — a field sent back as it is stored (the creator
 *  resends every revisable field) keeps its stored characters, straight
 *  quotes included. A changed field is converted whole. "As it is stored" is
 *  read as the form resends a text (sameStoredText): a stored trailing space
 *  or Windows line ending is not an edit. The value WRITTEN is the incoming
 *  one, as the schema left it — nothing here rewrites a kept field. */
export function withPrintTypographyUpdate<T extends TypographyPayload>(data: T, stored: StoredTypographyText): T {
  return apply(data, stored, (next, kept) => !sameStoredText(next, kept));
}
