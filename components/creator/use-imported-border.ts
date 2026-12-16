"use client";

// The imported printing's border on a frame changed AFTER the import (TODO
// 4.30d). An import lands the border its landing frame draws of the printing
// (importedAnatomy — since 4.30b the 1993 pair draws an imported white only
// from an Unlimited printing, WhiteBorderSlot.importedOnlyFrom). Every later
// frame change — a pick on the Frame step, a kind change, a toast's "Use …" —
// sets the border the NEW frame draws of the same printing, as the import's
// frame chooser and Bulk Customize do: a Revised card landed black on the 1993
// frame is white on the 1997 / 2003 frames, a Seventh Edition card put on the
// 1993 frame black. The printing's two facts (`printed_border`,
// `printed_border_unlimited`) are kept from the import until a pick on the
// Border row (the maker's pick sticks), Start over, another card, an idea or
// AI fill that names the card, or the next import.
// A REVISE mode (a remix, an edit) keeps the card's OWN border through an
// import — its stored switch, on the frame it is the card's own on — but on
// any other frame an import moves it to, never a white that frame draws only
// from another printing (TODO 4.30e, lib/cards/anatomy.ts
// revisedImportBorder): a remix of a white 1997-frame card that imports a
// Revised printing lands on the 1993 frame black, and white again on the
// 1997 frame (a second import there); a white card already on the 1993 frame
// keeps its white whatever it imports there (nothing moved). The card's own
// border is the form's as the session opened (`opened`: the form's default
// frame style — a stored card's, a reset's) until a pick on the Border row
// makes the picked one its own; an import, an idea or an AI fill never
// changes it. The import's
// landing is written by noteImport (the frame may not move at all), each
// later frame move by the effect.
// The form's value is read with getValues (StrictMode runs an effect twice),
// and in a new card only a frame MOVE writes — the import's own landing is
// left as it set it, so an untouched import stays the import
// (lib/creator/import-baseline.ts).

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { frameStyleWithPick, importedAnatomy, revisedImportBorder, type ImportedAnatomyFacts } from "@/lib/cards/anatomy";
import { isCardBorderColor, type CardBorderColor } from "@/lib/cards/card-border";
import type { FormValues } from "@/lib/creator/form-types";

export type ImportedBorderFacts = Pick<ImportedAnatomyFacts, "printed_border" | "printed_border_unlimited">;

/** The Border row's value `template` takes from the printing: the colour the
 *  import would have landed there (importedAnatomy), else black. */
export function importedBorderOn(facts: ImportedBorderFacts, template: string | null | undefined): "black" | CardBorderColor {
  return importedAnatomy(facts, template).style.border ?? "black";
}

/** What the follow does with the printing: a NEW card takes the printing's
 *  border on every frame (`printing`); a revise mode keeps its own but the
 *  white a frame draws only from another printing (`kept`). */
export type ImportedBorderMode = "printing" | "kept";

export type ImportedBorderFollow = {
  /** An import landed: its printing's border facts. */
  noteImport: (patch: ImportedBorderFacts) => void;
  /** The follow ends (an idea or AI fill that names the card, the next
   *  import): the card's own border stays what it was. */
  forget: () => void;
  /** A pick on the Border row: the follow ends, and in a revise mode the
   *  picked border is the card's own from now on (on the frame it was
   *  picked on). */
  borderPicked: (picked: string) => void;
  /** Another card (a reset, Start over): the follow ends, and the card's own
   *  border is the form's default again. */
  reset: () => void;
};

type OwnBorder = { border: "black" | CardBorderColor; template: string | null | undefined };

/** The frame style the form opened with (its default values). */
export type OpenedFrameStyle = { border?: unknown; template?: string | null } | null | undefined;

const borderOf = (style: { border?: unknown } | undefined): "black" | CardBorderColor => (isCardBorderColor(style?.border) ? style.border : "black");

export function useImportedBorderFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "getValues" | "setValue">,
  mode: ImportedBorderMode,
  opened: OpenedFrameStyle,
): ImportedBorderFollow {
  const { control, getValues, setValue } = form;
  const template = useWatch({ control, name: "frame_style.template" });
  const facts = useRef<ImportedBorderFacts | null>(null);
  /** A revise mode's Border pick: the card's own border since. */
  const picked = useRef<OwnBorder | null>(null);
  // (The latest render's: another card, a reset, opens with new ones.)
  const openedRef = useRef(opened);
  useEffect(() => {
    openedRef.current = opened;
  });
  /** The card's own border (a revise mode): the maker's pick, else the
   *  form's as the session opened. */
  const ownBorder = useCallback((): OwnBorder => {
    if (picked.current) return picked.current;
    const style = openedRef.current;
    return { border: borderOf(style ?? undefined), template: style?.template };
  }, []);
  /** Writes the border `on` takes of the followed printing, where it differs. */
  const follow = useCallback(
    (on: string | null | undefined) => {
      const followed = facts.current;
      if (!followed) return;
      const style = getValues("frame_style");
      const next = mode === "kept" ? revisedImportBorder(ownBorder(), followed, on) : importedBorderOn(followed, on);
      if (next === borderOf(style)) return;
      // As the Border row writes it: black on a form that opened with no key
      // takes the key out (frameStyleWithPick).
      setValue("frame_style", frameStyleWithPick(style, "border", next, openedRef.current?.border), { shouldDirty: true });
    },
    [mode, getValues, setValue, ownBorder],
  );
  useEffect(() => {
    follow(template);
    // (The frame's move alone is this effect's business.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template]);
  const noteImport = useCallback(
    (patch: ImportedBorderFacts) => {
      facts.current = { printed_border: patch.printed_border, printed_border_unlimited: patch.printed_border_unlimited };
      // A revise mode: the landing itself (the import may not move the frame
      // at all — then the card keeps its own border there).
      if (mode === "kept") follow(getValues("frame_style.template"));
    },
    [mode, getValues, follow],
  );
  const forget = useCallback(() => {
    facts.current = null;
  }, []);
  const borderPicked = useCallback(
    (border: string) => {
      facts.current = null;
      if (mode === "kept") picked.current = { border: borderOf({ border }), template: getValues("frame_style.template") };
    },
    [mode, getValues],
  );
  const reset = useCallback(() => {
    facts.current = null;
    picked.current = null;
  }, []);
  return useMemo(() => ({ noteImport, forget, borderPicked, reset }), [noteImport, forget, borderPicked, reset]);
}
