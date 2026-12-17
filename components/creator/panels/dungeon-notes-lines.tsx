"use client";

import { useMemo } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import type { FormValues } from "@/lib/creator/form-types";
import { dungeonProblemMessage } from "@/lib/cards/dungeon";
import { DUNGEON_TOO_MUCH_TEXT, dungeonNotesOf } from "@/lib/creator/dungeon-notes";

/** The dungeon's notes under its rooms (TODO 4.86): what keeps the map from
 *  being saved, each in the maker's words, and "too much text" past the
 *  smallest size — read from the one layout (lib/creator/
 *  dungeon-notes.ts). Notes, never alerts: a blocked save says the first
 *  one as the field's error, where it is fixed. */
export const DUNGEON_NOTES_ID = "dungeon-notes";

/** Said under the room editor (PR 2) when the map has no problem. */
export const DUNGEON_READY_NOTE = "Ready to save: one start, one end, every room reachable and every room has a way out.";
/** The room editor's heading over the problems' list. */
export const DUNGEON_PROBLEMS_HEADING = "Before it can be saved:";

export function DungeonNotesLines({ ready = false }: {
  /** The room editor's live checks: a heading over the problems, and the
   *  "ready" line when there are none. */
  ready?: boolean;
}) {
  const { control } = useFormContext<FormValues>();
  const [rulesText, title, frameStyle, artUrl] = useWatch({ control, name: ["rules_text", "title", "frame_style", "art_url"] });
  const key = JSON.stringify([rulesText, title, frameStyle?.selfName, Boolean(artUrl)]);
  const notes = useMemo(
    () => dungeonNotesOf({ rulesText, title, artUrl: artUrl || null, frameStyle: frameStyle ?? null }),
    // (The values by their JSON: the watched objects are new every render.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  // The wrapper is always there: the rules field names it in its
  // aria-describedby (an id that points at nothing is a broken reference).
  if (notes.problems.length === 0 && !notes.cut) {
    return (
      <div id={DUNGEON_NOTES_ID}>
        {ready ? (
          <p className="text-xs text-muted" data-testid="dungeon-ready">
            {DUNGEON_READY_NOTE}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div id={DUNGEON_NOTES_ID} className="flex flex-col gap-1" data-testid="dungeon-notes">
      {notes.problems.length === 0 && ready ? (
        <p className="text-xs text-muted" data-testid="dungeon-ready">
          {DUNGEON_READY_NOTE}
        </p>
      ) : null}
      {notes.problems.length > 0 ? (
        <>
          {ready ? <p className="text-xs font-semibold text-foreground">{DUNGEON_PROBLEMS_HEADING}</p> : null}
          <ul className="list-disc pl-5 text-xs leading-5 text-muted" data-testid="dungeon-problems">
            {notes.problems.map((problem, i) => (
              <li key={i}>{dungeonProblemMessage(problem)}</li>
            ))}
          </ul>
        </>
      ) : null}
      {notes.cut ? (
        <p className="text-xs text-danger" data-testid="dungeon-too-much-text">
          {DUNGEON_TOO_MUCH_TEXT}
        </p>
      ) : null}
    </div>
  );
}
