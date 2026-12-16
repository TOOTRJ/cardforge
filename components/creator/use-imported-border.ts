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
// A REVISE mode (a remix, an edit) keeps the card's own border through an
// import — its stored switch — but never a white the frame draws only from
// another printing (TODO 4.30e, lib/cards/anatomy.ts revisedImportBorder): a
// remix of a white 1997-frame card that imports a Revised printing lands on
// the 1993 frame black, and is white again on the 1997 frame. The border it
// keeps is the one the form held when the import landed; the import's
// landing writes it (noteImport — the frame may not move at all), each later
// frame move the effect.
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
  /** The follow ends (a Border pick, another card). */
  forget: () => void;
};

type Followed = ImportedBorderFacts & {
  /** The border a revise mode's import kept (`kept` mode only). */
  kept?: "black" | CardBorderColor;
};

const borderOf = (style: { border?: unknown } | undefined): "black" | CardBorderColor => (isCardBorderColor(style?.border) ? style.border : "black");

export function useImportedBorderFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "getValues" | "setValue" | "formState">,
  mode: ImportedBorderMode,
): ImportedBorderFollow {
  const { control, getValues, setValue, formState } = form;
  const template = useWatch({ control, name: "frame_style.template" });
  const facts = useRef<Followed | null>(null);
  // (The latest render's: a reset hands the form new default values.)
  const formStateRef = useRef(formState);
  useEffect(() => {
    formStateRef.current = formState;
  });
  /** Writes the border `on` takes of the followed printing, where it differs. */
  const follow = useCallback(
    (on: string | null | undefined) => {
      const followed = facts.current;
      if (!followed) return;
      const style = getValues("frame_style");
      const next = followed.kept !== undefined ? revisedImportBorder(followed.kept, followed, on) : importedBorderOn(followed, on);
      if (next === borderOf(style)) return;
      // As the Border row writes it: black on a form that opened with no key
      // takes the key out (frameStyleWithPick).
      const opened = formStateRef.current.defaultValues?.frame_style?.border;
      setValue("frame_style", frameStyleWithPick(style, "border", next, opened), { shouldDirty: true });
    },
    [getValues, setValue],
  );
  useEffect(() => {
    follow(template);
    // (The frame's move alone is this effect's business.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template]);
  const noteImport = useCallback(
    (patch: ImportedBorderFacts) => {
      const printing = { printed_border: patch.printed_border, printed_border_unlimited: patch.printed_border_unlimited };
      if (mode === "printing") {
        facts.current = printing;
        return;
      }
      // A revise mode: the border the form holds as the import lands is the
      // card's own — kept, but where the landing draws a white only from
      // another printing (the import may not move the frame at all).
      facts.current = { ...printing, kept: borderOf(getValues("frame_style")) };
      follow(getValues("frame_style.template"));
    },
    [mode, getValues, follow],
  );
  const forget = useCallback(() => {
    facts.current = null;
  }, []);
  return useMemo(() => ({ noteImport, forget }), [noteImport, forget]);
}
