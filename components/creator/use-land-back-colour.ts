"use client";

// The creator's half of a NEW transform card's land-back colour (TODO 5.8):
// on the compass family the back's colour follows its own "Add …" sentences
// onto the Ixalan parchment land back where that is published in the colour,
// colourless elsewhere (lib/creator/land-back-colour.ts holds the rule). A
// REMIX is a new card: its back follows the same way when the remix moves it
// onto the parchment (the caller enables it only then), but the write is the
// form's own step, never the maker's change — it does not mark the form
// dirty (a remix saves only once the maker changed something). The back's
// CURRENT colour is read with getValues — under StrictMode an effect runs
// twice on mount and the render's copy is stale after the first write.

import { useEffect, useRef } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import type { DfcIconFamily, DfcLayout, DfcLook } from "@/lib/cards/dfc";
import type { FormValues } from "@/lib/creator/form-types";
import {
  NEW_LAND_BACK_COLOUR_FOLLOW,
  NEW_OFF_PARCHMENT_COLOUR,
  landBackColourFor,
  stepLandBackColourFollow,
  stepOffParchmentColour,
  type LandBackColourFollow,
  type OffParchmentColour,
} from "@/lib/creator/land-back-colour";
import type { ColorIdentity } from "@/types/card";

export function useLandBackColourFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "setValue" | "getValues">,
  enabled: boolean,
  card: { layout: DfcLayout | null; family: DfcIconFamily; look: DfcLook; verifiedKeys: ReadonlySet<string> },
  /** A new card's follow marks the field dirty (the save sends it); a
   *  remix's does not (its "changed something" is the maker's alone). */
  options: { dirty: boolean } = { dirty: true },
): void {
  const { control, setValue, getValues } = form;
  const [backType, backRules, backColour] = useWatch({
    control,
    name: ["back_face.card_type", "back_face.rules_text", "back_face.color_identity"],
  });
  const follow = useRef<LandBackColourFollow>(NEW_LAND_BACK_COLOUR_FOLLOW);
  const { layout, family, look, verifiedKeys } = card;
  const { dirty } = options;
  useEffect(() => {
    if (!enabled) return;
    const wanted = landBackColourFor({ layout, backType, family, look, rulesText: backRules, verifiedKeys });
    const current = (getValues("back_face.color_identity") ?? []) as ColorIdentity[];
    // (A transform land back leaving the compass family gives back the
    // colour the follow took: the plain land back is published on `c`.)
    const restoreOnLeave = layout === "transform" && backType === "land";
    const { state, write } = stepLandBackColourFollow(follow.current, current, wanted, { restoreOnLeave });
    follow.current = state;
    if (write) setValue("back_face.color_identity", write, { shouldDirty: dirty });
  }, [enabled, dirty, layout, family, look, verifiedKeys, backType, backRules, backColour, getValues, setValue]);
}

/**
 * An EDIT or a REMIX of a back saved ON the Ixalan parchment (TODO 5.8):
 * leaving the compass family puts it on the plain land back, so the back
 * goes colourless (on an edit, the one colour change the server's lock
 * allows), and returning gives the saved colour back
 * (lib/creator/land-back-colour.ts stepOffParchmentColour).
 */
export function useOffParchmentColour(
  form: Pick<UseFormReturn<FormValues>, "control" | "setValue" | "getValues">,
  enabled: boolean,
  card: {
    layout: DfcLayout | null;
    family: DfcIconFamily;
    look: DfcLook;
    verifiedKeys: ReadonlySet<string>;
    storedBackTemplate: string | null | undefined;
    storedColour: readonly ColorIdentity[] | null | undefined;
  },
  options: { dirty: boolean },
): void {
  const { control, setValue, getValues } = form;
  const [backType, backRules, backColour] = useWatch({
    control,
    name: ["back_face.card_type", "back_face.rules_text", "back_face.color_identity"],
  });
  const step = useRef<OffParchmentColour>(NEW_OFF_PARCHMENT_COLOUR);
  const { layout, family, look, verifiedKeys, storedBackTemplate, storedColour } = card;
  const { dirty } = options;
  useEffect(() => {
    if (!enabled) return;
    const transformLand = layout === "transform" && backType === "land";
    const leaving = transformLand && landBackColourFor({ layout, backType, family, look, rulesText: backRules, verifiedKeys }) === null;
    const current = (getValues("back_face.color_identity") ?? []) as ColorIdentity[];
    const next = stepOffParchmentColour(step.current, { storedBackTemplate, storedColour, leaving, current });
    step.current = next.state;
    if (next.write) setValue("back_face.color_identity", next.write, { shouldDirty: dirty });
  }, [enabled, dirty, layout, family, look, verifiedKeys, storedBackTemplate, storedColour, backType, backRules, backColour, getValues, setValue]);
}
