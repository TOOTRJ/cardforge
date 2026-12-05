"use client";

// The Prototype frame's editor (TODO 4.7; owner decisions 2026-12-04) — the
// Text step's rules field for a card on a frame whose profile has
// `prototype`: the PROTOTYPE row (the prototype's mana cost, its power /
// toughness and print's reminder, which the band prints) and the ABILITIES
// box (every other line, which the box under the band prints). The card's
// own cost and power / toughness are the Card step's, as on any card.
//
// It is a VIEW of the form's ONE `rules_text` (lib/creator/prototype-rows
// .ts): the row and the box are read from the text on every render and
// every change is written back into it — ONLY its own part — so nothing
// here can disagree with the text, nothing is written by opening a card,
// and every other way the text arrives (an import, a paste into the box, a
// reset) shows up as the row by itself. The only state kept beside the text
// is the row's values while they can't make a line yet (a cost or a P/T
// half typed), for as long as the text is the one they were typed against.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useFormContext, useWatch, type UseFormReturn } from "react-hook-form";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { FieldGroup, inputClass, textareaClass, useFaceLabel } from "@/components/creator/field-group";
import { ManaCostPicker } from "@/components/cards/mana-cost-picker";
import { parseSubtypes } from "@/lib/creator/card-fields";
import type { FormValues } from "@/lib/creator/form-types";
import {
  PROTOTYPE_COST_ANCHOR,
  applyPrototypeEdit,
  extraPrototypeLines,
  prototypeBlocked,
  prototypeColorNote,
  prototypeColorsOfText,
  prototypeRowsOfText,
  prototypeValuesComplete,
  type PrototypeRowValues,
} from "@/lib/creator/prototype-rows";
import { printTypography } from "@/lib/validation/print-typography";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { ColorIdentity } from "@/types/card";

export const PROTOTYPE_ROW_HELP =
  "The prototype the band prints: the mana cost and power / toughness it may be cast with instead (its colour is the band's). The card's own cost and power / toughness are on the Card step.";
export const PROTOTYPE_REMINDER_LABEL = "Print the reminder text";
export const PROTOTYPE_BOX_HELP =
  "Everything else the card does — the box under the band. Click a symbol to drop it in at the cursor — or type its code ({T}, {2}, {W/U}). Plain quotes, a spaced hyphen and a line starting “- ” become print’s ’ “ ” — and • when you leave the box.";

type PrototypeEditorProps = {
  rulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  /** Symbol insertion into the abilities box at the caret (orchestrator-owned). */
  onInsertSymbol: (token: string) => void;
  /** An edit (the card's colour is locked: the note says so). */
  editMode?: boolean;
  /** The rules text the card opened with (an edit's or a remix's; null on a
   *  new card): a box that still holds its opened text is left alone on
   *  blur, as the station, Class and Case editors leave theirs. */
  openedRulesText?: string | null;
};

export function PrototypeEditor({ rulesTextRef, onInsertSymbol, editMode = false, openedRulesText = null }: PrototypeEditorProps) {
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();
  const rulesText = useWatch({ control, name: "rules_text" }) ?? "";
  const [cardType, subtypesText, colorIdentity] = useWatch({ control, name: ["card_type", "subtypes_text", "color_identity"] });
  const faceLabel = useFaceLabel();
  const groupId = useId();

  const rows = prototypeRowsOfText(rulesText);
  const ownText = useRef(rulesText);
  const write = (next: string) => {
    ownText.current = next;
    if (next !== rulesText) setValue("rules_text", next, { shouldDirty: true, shouldValidate: Boolean(errors.rules_text) });
  };

  // The row's values: the line's, or a draft while they can't make one.
  const lineValues: PrototypeRowValues = rows.line
    ? { cost: rows.line.cost, power: rows.line.power, toughness: rows.line.toughness, reminder: rows.line.reminder !== "" }
    : { cost: "", power: "", toughness: "", reminder: true };
  const [draft, setDraft] = useState<{ values: PrototypeRowValues; text: string } | null>(null);
  const values = draft && draft.text === rulesText ? draft.values : lineValues;
  const setRow = (next: PrototypeRowValues) => {
    if (prototypeValuesComplete(next)) {
      const text = applyPrototypeEdit(rulesText, { part: "line", values: next });
      write(text);
      setDraft(null);
      return;
    }
    setDraft({ values: next, text: rulesText });
  };

  // Print typography when the box loses focus (TODO 6.11) — only when the
  // maker typed in it since it was last tidied (an edit never changes a
  // field its maker didn't touch).
  const typedIn = useRef(false);
  useEffect(() => {
    if (rulesText === ownText.current) return;
    ownText.current = rulesText;
    typedIn.current = false;
  }, [rulesText]);

  const error = errors.rules_text?.message;
  const blocked = error ? prototypeBlocked(rulesText) : null;
  const rowError = blocked && blocked.message === error ? error : undefined;
  const boxError = rowError ? undefined : error;
  const colorNote = prototypeColorNote(rulesText, (colorIdentity ?? []) as ColorIdentity[]);
  const extra = extraPrototypeLines(rulesText);

  return (
    <>
      <div
        role="group"
        aria-labelledby={`${groupId}-label`}
        aria-describedby={[`${groupId}-help`, rowError ? `${groupId}-error` : null, colorNote ? `${groupId}-colour` : null].filter(Boolean).join(" ")}
        className="flex flex-col gap-3 rounded-lg border border-border bg-surface/40 p-3"
        data-testid="prototype-row"
      >
        <div className="flex flex-col gap-1">
          <span id={`${groupId}-label`} className="text-xs font-semibold uppercase tracking-wider text-subtle">
            Prototype
          </span>
          <span id={`${groupId}-help`} className="text-xs text-muted">
            {PROTOTYPE_ROW_HELP}
          </span>
        </div>
        <div
          tabIndex={-1}
          role="group"
          aria-label="Prototype mana cost"
          data-field-anchor={PROTOTYPE_COST_ANCHOR}
          data-testid="prototype-cost"
          className="flex flex-col gap-1 outline-none"
        >
          <span className="text-sm text-foreground">Mana cost</span>
          <ManaCostPicker value={values.cost} onChange={(cost) => setRow({ ...values, cost })} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <span>Power</span>
            <input
              type="text"
              maxLength={4}
              value={values.power}
              aria-label="Prototype power"
              data-testid="prototype-power"
              onChange={(event) => setRow({ ...values, power: event.target.value })}
              className={`${inputClass(false)} h-11 shrink-0 text-center`}
              style={{ width: "4rem" }}
              autoComplete="off"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <span>Toughness</span>
            <input
              type="text"
              maxLength={4}
              value={values.toughness}
              aria-label="Prototype toughness"
              data-testid="prototype-toughness"
              onChange={(event) => setRow({ ...values, toughness: event.target.value })}
              className={`${inputClass(false)} h-11 shrink-0 text-center`}
              style={{ width: "4rem" }}
              autoComplete="off"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={values.reminder}
              data-testid="prototype-reminder"
              onChange={(event) => setRow({ ...values, reminder: event.target.checked })}
            />
            <span>{PROTOTYPE_REMINDER_LABEL}</span>
          </label>
        </div>
        {rowError ? (
          <p id={`${groupId}-error`} data-testid="prototype-row-error" className="text-xs text-danger">
            {rowError}
          </p>
        ) : null}
        {colorNote ? (
          <p id={`${groupId}-colour`} role="status" data-testid="prototype-colour-note" className="text-xs text-muted">
            {editMode ? colorNote : colorNote.replace(/: an edit keeps the colour the card was made in\.$/, ": the colour you picked on the Card step.")}
          </p>
        ) : null}
      </div>

      <FieldGroup kind="control" label="Rules text — box" error={boxError} helper={PROTOTYPE_BOX_HELP}>
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={onInsertSymbol} selfReference={selfReferenceFor(cardType, parseSubtypes(subtypesText ?? ""))} />
            <SelfNameLiteralNote texts={[rulesText]} />
            <PipTextEditor
              ref={(handle) => {
                rulesTextRef.current = handle;
              }}
              name="prototype_box"
              value={rows.rest}
              onChange={(next) => {
                typedIn.current = true;
                write(applyPrototypeEdit(rulesText, { part: "rest", text: next }));
              }}
              onBlur={() => {
                if (!typedIn.current) return;
                typedIn.current = false;
                // (Typed in and put back: the box is the card's as opened.)
                if (openedRulesText !== null && rows.rest === prototypeRowsOfText(openedRulesText).rest) return;
                const next = printTypography(rows.rest, "rules");
                if (next !== rows.rest) write(applyPrototypeEdit(rulesText, { part: "rest", text: next }));
              }}
              aria-label={faceLabel ? `${faceLabel} rules text, box` : "Rules text, box"}
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(boxError)}
              placeholder="Flying"
              rows={5}
              className={textareaClass(Boolean(boxError))}
            />
            {extra.length > 0 ? (
              <p role="status" data-testid="prototype-extra-line" className="text-xs text-muted">
                This text has another Prototype line ({extra.map((line) => `“${line.trim()}”`).join(", ")}). A card prints one prototype, so it stays in the box as typed.
              </p>
            ) : null}
          </div>
        )}
      </FieldGroup>
    </>
  );
}

/**
 * A NEW card's colour follows its prototype's cost on the Prototype frame
 * (TODO 4.7, owner decision 4): the band's colour is the card's, so the
 * card takes the prototype cost's colour (one colour; gold for two or more)
 * every time the cost names one — until the colour changes under anything
 * else (the maker's pick on the Card step: the band is then the colour they
 * picked). A text with no Prototype line starts it again. An edit never
 * follows: its colour is the card's as stored (the editor's note says so).
 */
export function usePrototypeColorFollow(form: Pick<UseFormReturn<FormValues>, "control" | "setValue">, enabled: boolean): void {
  const { control, setValue } = form;
  const [template, rulesText, colorIdentity] = useWatch({ control, name: ["frame_style.template", "rules_text", "color_identity"] });
  const onFrame = Boolean(getFrameProfile(normalizeFrameTemplate(template)).prototype);
  const wanted = useMemo(() => prototypeColorsOfText(rulesText), [rulesText]);
  const keyOf = (colors: readonly string[] | null | undefined) => [...(colors ?? [])].sort().join(",");
  const filled = useRef<string | null>(null);
  const seen = useRef<string | null>(null);
  const touched = useRef(false);
  const current = keyOf(colorIdentity as string[] | undefined);
  // A colour change this hook didn't make, on the frame: the maker's.
  useEffect(() => {
    if (seen.current !== null && current !== seen.current && current !== filled.current && onFrame) touched.current = true;
    seen.current = current;
  }, [current, onFrame]);
  // No Prototype line (a new card's start, Start over): following again.
  useEffect(() => {
    if (wanted.length === 0) {
      touched.current = false;
      filled.current = null;
    }
  }, [wanted]);
  useEffect(() => {
    if (!enabled || !onFrame || touched.current || wanted.length === 0) return;
    const next = keyOf(wanted);
    if (next === current) return;
    filled.current = next;
    setValue("color_identity", wanted, { shouldDirty: true });
    // (current is read through the effect's own run.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, onFrame, wanted]);
}
