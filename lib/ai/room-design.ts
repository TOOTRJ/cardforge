// ---------------------------------------------------------------------------
// The Room in the AI engine (Room PR 2c, TODO 4.27) — the pure helpers the
// layout code (lib/ai/layout-design.ts) and the per-field fill read: what a
// door's text may not hold, and the right door's type.
//
// THE PRINTED SHAPE (Duskmourn 2024, DSK #227 Bottomless Pool // Locker
// Room, #230, #235): ONE enchantment with two DOORS side by side under one
// picture — "Enchantment — Room" printed ONCE for both, each door its own
// name, mana cost and rules text, no power / toughness. The unlock reminder
// is printed once too, by the frame's band (lib/cards/room.ts,
// ROOM_REMINDER_TEXT): Scryfall's Oracle repeats it at the end of EACH door,
// so a designer that has read Oracle writes it there — and it would print
// three times. The import drops it from each door (roomDoorText); a design
// does the same:
//   • normalize (always) drops a door's line that IS the reminder — the
//     import's own rule;
//   • the lint names any other shape of it in a door (in brackets inside a
//     line, a near miss, written out) as an ERROR, so the judge takes it
//     out;
//   • the autofix takes out what is left that is the reminder beyond doubt
//     (withoutRoomReminder) — a bracketed reminder about casting either
//     half or unlocking a door, or the reminder written out word for word —
//     and never an effect's word.
// A text the MAKER keeps is theirs (the creator's save takes a door holding
// the reminder; it prints twice): the plan's fit judges only the doors the
// AI wrote (layoutFitOf).
//
// The right door's TYPE is never designed: the frame prints the left door's
// type line for both, and the creator's save derives the door's type from
// it (lib/creator/shared-type-line.ts sharedTypeLineOf) — so the door's
// design is its name, cost and rules text (roomDoorDesignSchema) and its type
// is the left door's here (roomDoorTypeOf), as the save will write it.
// Pure; no model call.
// ---------------------------------------------------------------------------

import { ROOM_REMINDER_TEXT, roomDoorText } from "@/lib/cards/room";

/** A parenthetical — one level of parentheses inside it allowed. */
const PARENTHETICAL = /\((?:[^()]|\([^()]*\))*\)/g;

/** Whitespace and the typed / printed apostrophe folded, lower case. */
const fold = (text: string) => text.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** A parenthetical that is the Room's unlock reminder or a near miss of it:
 *  about casting EITHER HALF, or about UNLOCKING a DOOR. No other card's
 *  reminder says either. */
function isRoomReminderLike(parenthetical: string): boolean {
  const text = fold(parenthetical);
  return /\beither half\b/.test(text) || (/\bunlock/.test(text) && /\bdoors?\b/.test(text));
}

/** The reminder written OUT of brackets, word for word (whitespace and
 *  apostrophes loose). */
const WRITTEN_OUT = new RegExp(
  ROOM_REMINDER_TEXT.slice(1, -1)
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+"),
  "i",
);

/** …and its first sentence, the one no effect says. */
const EITHER_HALF_SENTENCE = /\byou may cast either half\b/i;

/** The lint's words for a door that holds the reminder. */
export const ROOM_REMINDER_PROBLEM = `The unlock reminder "${ROOM_REMINDER_TEXT}" is printed ONCE by the Room frame, in its band — never in a door's rules text: leave it out.`;

/** Why a door's rules text breaks print's shape by holding the unlock
 *  reminder (in brackets, a near miss, or written out), or null. */
export function roomReminderProblem(rulesText: string | null | undefined): string | null {
  const text = rulesText ?? "";
  if ([...text.matchAll(PARENTHETICAL)].some((match) => isRoomReminderLike(match[0]))) return ROOM_REMINDER_PROBLEM;
  const outOfBrackets = text.replace(PARENTHETICAL, " ");
  if (WRITTEN_OUT.test(outOfBrackets) || EITHER_HALF_SENTENCE.test(outOfBrackets)) return ROOM_REMINDER_PROBLEM;
  return null;
}

/** Spaces a removal left: two in a row, at a line's end or start, blank
 *  lines doubled, the text's ends. Never a word. */
const tidy = (text: string) =>
  text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+(\r\n|\r|\n)/g, "$1")
    .replace(/(\r\n|\r|\n)[ \t]+/g, "$1")
    .replace(/(\r\n|\r|\n){3,}/g, "\n\n")
    .trim();

/**
 * A door's rules text without the unlock reminder — the autofix's: the
 * import's rule first (a line that IS the reminder, roomDoorText), then
 * every bracketed reminder or near miss (isRoomReminderLike) with a stray
 * full stop after it, then the reminder written out word for word. A
 * sentence that only looks like part of it out of brackets stays (it may be
 * an effect's): the lint's error then stands. A text without it comes back
 * as it is.
 */
export function withoutRoomReminder(rulesText: string): string {
  if (roomReminderProblem(rulesText) === null) return rulesText;
  let text = roomDoorText(rulesText) ?? rulesText;
  const parens = [...text.matchAll(PARENTHETICAL)].filter((match) => isRoomReminderLike(match[0]));
  for (const match of parens.reverse()) {
    const end = match.index! + match[0].length;
    const stray = /^[ \t]*\.(?=\s|$)/.exec(text.slice(end));
    text = `${text.slice(0, match.index!)} ${text.slice(end + (stray ? stray[0].length : 0))}`;
  }
  text = text.replace(WRITTEN_OUT, " ");
  return tidy(text);
}

/** The right door's type fields: the left door's, as the save derives them
 *  (sharedTypeLineOf) — a door draws no power / toughness. */
export function roomDoorTypeOf(front: { supertype: string | null; subtypes: readonly string[] }): {
  card_type: "enchantment";
  supertype: string | null;
  subtypes: string[];
  power: null;
  toughness: null;
} {
  return { card_type: "enchantment", supertype: front.supertype, subtypes: [...front.subtypes], power: null, toughness: null };
}

/** What the judge is told about a Room (on top of the judge's own rules):
 *  its door is complete, and neither door holds the reminder. */
export const ROOM_JUDGE_RULE =
  "A card with `second_part` is a Room: `second_part` is its RIGHT door — keep its title, cost and rules_text complete and fix its shape the same way as the left door's (the card's own fields); it has no type line of its own. Never leave the unlock reminder in either door's rules_text: the frame prints it once.";

/** A Room's design as the judge reads it: the right door as the model wrote
 *  it — its name, cost and rules text (the schema the judge answers in) —
 *  never the type it was given from the left door. */
export function roomDesignForJudge<T extends { second_part?: { title: string; cost: string; rules_text: string } | null }>(card: T): T {
  const door = card.second_part;
  if (!door) return card;
  return { ...card, second_part: { title: door.title, cost: door.cost, rules_text: door.rules_text } } as T;
}

/** What a per-field fill of a Room's LEFT door's rules text is told (a card
 *  on a Room frame keeping its kind: the creator's `room_door` marker). */
export const ROOM_DOOR_FILL_NOTE = `It is the LEFT door of a Room (one enchantment with two doors, "Enchantment — Room"): its rules_text is this door's own abilities, often one that triggers "When you unlock this door, …". Never write the unlock reminder "${ROOM_REMINDER_TEXT}": the frame prints it once, in its band.`;
