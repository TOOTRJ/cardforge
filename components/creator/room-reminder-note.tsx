"use client";

import { useId } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import type { FormValues } from "@/lib/creator/form-types";
import { kindFromCard } from "@/lib/creator/card-kinds";
import { roomReminderProblem } from "@/lib/ai/room-design";

// ---------------------------------------------------------------------------
// A Room door's text that holds the unlock reminder (TODO 4.27's Room
// follow-up (f)). The Room frame prints the reminder ONCE, in its band
// (lib/cards/room.ts ROOM_REMINDER_TEXT); a door that holds it too prints it
// a second time — and the save keeps what the maker typed (owner, #930 Q3:
// the text is theirs). So the door's rules box says so, gently, while its
// text holds it: in the bracket, a near miss, or written out — the AI's own
// test (lib/ai/room-design.ts roomReminderProblem), never a second one.
//
// It is the field's DESCRIPTION, not an alert (CLAUDE.md "Creator fields and
// chips…"): its id joins the editor's aria-describedby beside the helper or
// the error, and it is read where it stands. Nothing is blocked, nothing is
// changed: the note goes as soon as the text no longer holds the reminder.
// Every other card — and a door whose text holds no reminder — renders
// nothing, its editor described as before.
// ---------------------------------------------------------------------------

export const ROOM_REMINDER_NOTE =
  "This text includes the unlock reminder. The Room frame already prints it once for both doors, so it will appear twice. You can delete it from this door.";

/** Which door's text: the left door's (`rules_text`) or the right door's
 *  (`back_face.rules_text`). */
export type RoomDoorPath = "rules_text" | "back_face.rules_text";

/**
 * The note for a Room door's rules box: `describedBy` — the id to join into
 * the editor's aria-describedby, undefined when there is no note — and
 * `note`, the line to render under the box (null when there is none).
 */
export function useRoomReminderNote(path: RoomDoorPath): { describedBy: string | undefined; note: React.ReactNode } {
  const { control } = useFormContext<FormValues>();
  const [cardType, template, text, hasBackFace] = useWatch({
    control,
    name: ["card_type", "frame_style.template", path, "has_back_face"],
  });
  const id = useId();
  const shown =
    kindFromCard(cardType, template) === "room" &&
    (path === "rules_text" || hasBackFace === true) &&
    roomReminderProblem(typeof text === "string" ? text : null) !== null;
  if (!shown) return { describedBy: undefined, note: null };
  return {
    describedBy: id,
    note: (
      <p id={id} data-testid="room-reminder-note" className="text-xs text-muted">
        {ROOM_REMINDER_NOTE}
      </p>
    ),
  };
}
