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
// AI fill that names the card, or the next import. A NEW card only: an edit
// or a remix never re-reads (a field its maker did not touch never changes).
// The form's value is read with getValues (StrictMode runs an effect twice),
// and only a frame MOVE writes — the import's own landing is left as it set
// it, so an untouched import stays the import (lib/creator/import-baseline.ts).

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { frameStyleWithPick, importedAnatomy, type ImportedAnatomyFacts } from "@/lib/cards/anatomy";
import { isCardBorderColor, type CardBorderColor } from "@/lib/cards/card-border";
import type { FormValues } from "@/lib/creator/form-types";

export type ImportedBorderFacts = Pick<ImportedAnatomyFacts, "printed_border" | "printed_border_unlimited">;

/** The Border row's value `template` takes from the printing: the colour the
 *  import would have landed there (importedAnatomy), else black. */
export function importedBorderOn(facts: ImportedBorderFacts, template: string | null | undefined): "black" | CardBorderColor {
  return importedAnatomy(facts, template).style.border ?? "black";
}

export type ImportedBorderFollow = {
  /** An import landed: its printing's border facts. */
  noteImport: (patch: ImportedBorderFacts) => void;
  /** The follow ends (a Border pick, another card). */
  forget: () => void;
};

export function useImportedBorderFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "getValues" | "setValue" | "formState">,
  enabled: boolean,
): ImportedBorderFollow {
  const { control, getValues, setValue, formState } = form;
  const template = useWatch({ control, name: "frame_style.template" });
  const facts = useRef<ImportedBorderFacts | null>(null);
  useEffect(() => {
    if (!enabled || !facts.current) return;
    const style = getValues("frame_style");
    const next = importedBorderOn(facts.current, template);
    if (next === (isCardBorderColor(style?.border) ? style.border : "black")) return;
    // As the Border row writes it: black on a form that opened with no key
    // takes the key out (frameStyleWithPick).
    setValue("frame_style", frameStyleWithPick(style, "border", next, formState.defaultValues?.frame_style?.border), { shouldDirty: true });
    // (The frame's move alone is this effect's business.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, template]);
  const noteImport = useCallback((patch: ImportedBorderFacts) => {
    facts.current = { printed_border: patch.printed_border, printed_border_unlimited: patch.printed_border_unlimited };
  }, []);
  const forget = useCallback(() => {
    facts.current = null;
  }, []);
  return useMemo(() => ({ noteImport, forget }), [noteImport, forget]);
}
