"use client";

// Abilities panel — the type-gated stat inputs (P/T, loyalty, defense).
// Regrouped from the old rules step. The panel itself only appears when the
// card type displays a stat (lib/creator/steps.ts); the inner statVis gates
// keep the form showing exactly the stat the card can render.

import { useFormContext, useWatch } from "react-hook-form";
import {
  FieldGroup,
  inputClass,
} from "@/components/creator/field-group";
import { PtNotDrawnNote, usePtNotDrawnNoteId } from "@/components/creator/pt-not-drawn-note";
import type { FormValues } from "@/lib/creator/form-types";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";

/** The leveler frame's P/T inputs (TODO 4.5e): the card's own power /
 *  toughness is its BASE — the top band's plate, with no level counters;
 *  each level's is in its row on the Text step. */
export const LEVELER_BASE_PT_HELP = "With no level counters — the top band's plate. Each level's power / toughness is in its row on the Text step.";

type AbilitiesPanelProps = {
  /** Which stat inputs the current card type displays (P/T vs loyalty vs
   *  defense) — computed by the orchestrator via statVisibility(). */
  statVis: { pt: boolean; loyalty: boolean; defense: boolean };
};

export function AbilitiesPanel({ statVis }: AbilitiesPanelProps) {
  const {
    register,
    formState: { errors },
  } = useFormContext<FormValues>();
  // The "this frame draws no power / toughness" note describes both inputs
  // (TODO 3b.19): heard on the input, not only by reading on past it.
  const ptNoteId = usePtNotDrawnNoteId({ face: "front" });
  // On the leveler frame these are the BASE power / toughness (TODO 4.5e).
  const template = useWatch({ name: "frame_style.template" }) as string | undefined;
  const leveler = Boolean(getFrameProfile(normalizeFrameTemplate(template)).levels);

  return (
    <>
      {/* Only the stat the card type can actually display (P/T for
          creatures/tokens, loyalty for planeswalkers, defense for
          battles); spells/etc. show none. */}
      {statVis.pt || statVis.loyalty || statVis.defense ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {statVis.pt ? (
            <>
              <FieldGroup label={leveler ? "Base power" : "Power"} error={errors.power?.message} helper={leveler ? LEVELER_BASE_PT_HELP : undefined}>
                <input
                  {...register("power")}
                  placeholder="4"
                  aria-describedby={ptNoteId}
                  className={inputClass(Boolean(errors.power))}
                  autoComplete="off"
                />
              </FieldGroup>
              <FieldGroup label={leveler ? "Base toughness" : "Toughness"} error={errors.toughness?.message} helper={leveler ? LEVELER_BASE_PT_HELP : undefined}>
                <input
                  {...register("toughness")}
                  placeholder="4"
                  aria-describedby={ptNoteId}
                  className={inputClass(Boolean(errors.toughness))}
                  autoComplete="off"
                />
              </FieldGroup>
              {/* The frame has no P/T slot (a saga, a walker frame…): say so. */}
              <PtNotDrawnNote face="front" id={ptNoteId} className="sm:col-span-2" />
            </>
          ) : null}
          {statVis.loyalty ? (
            <FieldGroup label="Loyalty" error={errors.loyalty?.message}>
              <input
                {...register("loyalty")}
                placeholder="3"
                className={inputClass(Boolean(errors.loyalty))}
                autoComplete="off"
              />
            </FieldGroup>
          ) : null}
          {statVis.defense ? (
            <FieldGroup label="Defense" error={errors.defense?.message}>
              <input
                {...register("defense")}
                placeholder="4"
                className={inputClass(Boolean(errors.defense))}
                autoComplete="off"
              />
            </FieldGroup>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
