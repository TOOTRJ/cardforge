"use client";

// ---------------------------------------------------------------------------
// The mutate frame's controls on the Text step (TODO 4.7's mutate; owner
// 2026-12-04, answer 3): ONE rules box, as on every frame — the Mutate line
// is its first line — with a "Mutate cost" picker and a "Reminder text" tick
// above it. Both are VIEWS of that first line (lib/cards/mutate.ts): read
// again from the text on every change (a paste, a fill, an import, a reset
// shows up by itself), and a change rewrites only the cost's or the
// reminder's characters — every other character of the text, line ends
// included, is kept. Nothing is written when a card opens. With no Mutate
// line the band stays empty and the note says so (answer 4); picking a cost
// opens the text with one.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { FieldGroup } from "@/components/creator/field-group";
import { ManaCostPicker } from "@/components/cards/mana-cost-picker";
import type { FormValues } from "@/lib/creator/form-types";
import { splitMutateText, withMutateCost, withMutateReminder } from "@/lib/cards/mutate";
import { MUTATE_BAND_EMPTY_NOTE, MUTATE_COST_HELP, mutateCutNote, mutateCutOf } from "@/lib/creator/mutate-fit";
import { parseSubtypes } from "@/lib/creator/card-fields";
import { previewFrameStyleOf } from "@/lib/creator/legendary-variation";

export function MutateControl() {
  const { control, getValues, setValue } = useFormContext<FormValues>();
  const rulesText = (useWatch({ control, name: "rules_text" }) as string | null | undefined) ?? "";
  const { mutate } = splitMutateText(rulesText);
  // The tick's state with no Mutate line yet: what a first cost writes.
  const [reminderWanted, setReminderWanted] = useState(true);
  const reminderOn = mutate ? mutate.reminder !== null : reminderWanted;

  const write = (next: string) => {
    if (next === (getValues("rules_text") ?? "")) return;
    setValue("rules_text", next, { shouldDirty: true, shouldValidate: true });
  };

  return (
    <div className="flex flex-col gap-3" data-testid="mutate-control">
      <FieldGroup kind="group" label="Mutate cost" helper={MUTATE_COST_HELP}>
        <ManaCostPicker
          value={mutate?.cost ?? ""}
          onChange={(cost) => write(withMutateCost(getValues("rules_text"), cost, reminderOn))}
        />
      </FieldGroup>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={reminderOn}
          onChange={(event) => {
            const on = event.target.checked;
            setReminderWanted(on);
            if (mutate) write(withMutateReminder(getValues("rules_text"), on));
          }}
        />
        Reminder text
      </label>
      {mutate ? null : (
        <p className="rounded-lg border border-primary/40 bg-primary/5 px-4 py-3 text-sm text-foreground" data-testid="mutate-band-empty">
          {MUTATE_BAND_EMPTY_NOTE}
        </p>
      )}
    </div>
  );
}

/** Under the rules box on the mutate frame: the note when the band or the
 *  box really cuts its text at the smallest size (lib/creator/mutate-fit.ts:
 *  the layout both renderers draw). Nothing while both hold it. */
export function MutateCutNoteLine() {
  const { control } = useFormContext<FormValues>();
  const [rulesText, cardType, subtypesText, supertype, title, nickname, frameStyle, colorIdentity, cost, rarity, flavorText] = useWatch({
    control,
    name: ["rules_text", "card_type", "subtypes_text", "supertype", "title", "nickname", "frame_style", "color_identity", "cost", "rarity", "flavor_text"],
  });
  const fitKey = JSON.stringify([rulesText, cardType, subtypesText, supertype, title, nickname, frameStyle, colorIdentity, cost, rarity, flavorText]);
  const cut = useMemo(
    () =>
      mutateCutOf({
        template: frameStyle?.template,
        frameStyle: frameStyle ? previewFrameStyleOf(frameStyle) : null,
        cardType,
        supertype,
        subtypes: parseSubtypes(subtypesText ?? ""),
        colorIdentity,
        cost,
        rarity,
        rulesText,
        flavorText,
        title,
        nickname,
      }),
    // (The values by their JSON: the watched objects are new every render.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fitKey],
  );
  return cut ? (
    <p className="text-xs text-danger" data-testid="mutate-cut">
      {mutateCutNote(cut)}
    </p>
  ) : null;
}
