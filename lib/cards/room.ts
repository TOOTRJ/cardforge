// ---------------------------------------------------------------------------
// The Room (TODO 4.27, Duskmourn 2024): one enchantment with two DOORS — the
// card's front (the left door) and its second part (`back_face`, the right
// door) — on the `room` frame. What a Room prints once for both doors lives
// here: the unlock reminder in the band under the shared type bar.
//
// Every Room printing sets the same words there (51 plain paper printings,
// Scryfall 2026-12-02), while Scryfall's Oracle text repeats them at the end
// of EACH door's text. The frame prints them (FrameProfile.reminderBand); an
// import onto the frame drops them from the doors' texts (roomDoorText), so a
// door's box holds that door's own abilities, as on print.
//
// Pure; no imports (lib/cards/template-layout.ts reads it).
// ---------------------------------------------------------------------------

/** The reminder every Room prints in its band, word for word (DSK #43),
 *  with print's apostrophes and dash (none here) — rules text: the
 *  parentheses set it italic. */
export const ROOM_REMINDER_TEXT =
  "(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)";

/** Whitespace and the typed / printed apostrophe folded, for matching. */
const fold = (text: string) => text.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * A door's rules text without the Room reminder the frame prints in its
 * band: the reminder's paragraph removed wherever it stands as a paragraph
 * of its own (Scryfall's last line of each door), every other line as it
 * was. A text that does not hold it is returned as it was.
 */
export function roomDoorText(text: string | null | undefined): string | null {
  if (text == null) return null;
  const reminder = fold(ROOM_REMINDER_TEXT);
  const lines = text.split("\n");
  const kept = lines.filter((line) => fold(line) !== reminder);
  if (kept.length === lines.length) return text;
  const joined = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return joined;
}
