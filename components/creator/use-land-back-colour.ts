"use client";

// The creator's half of a NEW transform card's land-back colour (TODO 5.8):
// on the compass family the back's colour follows its own "Add …" sentences
// onto the Ixalan parchment land back where that is published in the colour,
// colourless elsewhere (lib/creator/land-back-colour.ts holds the rule). The
// back's CURRENT colour is read with getValues — under StrictMode an effect
// runs twice on mount and the render's copy is stale after the first write.

import { useEffect, useRef } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import type { DfcIconFamily, DfcLayout, DfcLook } from "@/lib/cards/dfc";
import type { FormValues } from "@/lib/creator/form-types";
import {
  NEW_LAND_BACK_COLOUR_FOLLOW,
  landBackColourFor,
  stepLandBackColourFollow,
  type LandBackColourFollow,
} from "@/lib/creator/land-back-colour";
import type { ColorIdentity } from "@/types/card";

export function useLandBackColourFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "setValue" | "getValues">,
  enabled: boolean,
  card: { layout: DfcLayout | null; family: DfcIconFamily; look: DfcLook; verifiedKeys: ReadonlySet<string> },
): void {
  const { control, setValue, getValues } = form;
  const [backType, backRules, backColour] = useWatch({
    control,
    name: ["back_face.card_type", "back_face.rules_text", "back_face.color_identity"],
  });
  const follow = useRef<LandBackColourFollow>(NEW_LAND_BACK_COLOUR_FOLLOW);
  const { layout, family, look, verifiedKeys } = card;
  useEffect(() => {
    if (!enabled) return;
    const wanted = landBackColourFor({ layout, backType, family, look, rulesText: backRules, verifiedKeys });
    const current = (getValues("back_face.color_identity") ?? []) as ColorIdentity[];
    const { state, write } = stepLandBackColourFollow(follow.current, current, wanted);
    follow.current = state;
    if (write) setValue("back_face.color_identity", write, { shouldDirty: true });
  }, [enabled, layout, family, look, verifiedKeys, backType, backRules, backColour, getValues, setValue]);
}
