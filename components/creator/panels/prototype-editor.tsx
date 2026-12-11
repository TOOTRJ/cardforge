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
// is the row's values while they can't make a line (an emptied cost, power
// or toughness), for as long as the text is the one they were typed
// against — held by the FORM (`draftStore`), whose save is refused while it
// stands, its message on the field the maker emptied (#863 round 2: never
// the line the row no longer shows saved without a word).

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useFormContext, useWatch, type UseFormReturn } from "react-hook-form";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { MarkupLiteralNote } from "@/components/creator/markup-literal-note";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { FieldGroup, inputClass, textareaClass, useFaceLabel } from "@/components/creator/field-group";
import { ManaCostPicker } from "@/components/cards/mana-cost-picker";
import { parseSubtypes } from "@/lib/creator/card-fields";
import type { FormValues } from "@/lib/creator/form-types";
import {
  PROTOTYPE_COST_ANCHOR,
  PROTOTYPE_POWER_ANCHOR,
  PROTOTYPE_POWER_INVALID,
  PROTOTYPE_TOUGHNESS_ANCHOR,
  PROTOTYPE_TOUGHNESS_INVALID,
  activePrototypeDraft,
  applyPrototypeEdit,
  extraPrototypeLines,
  prototypeBlocked,
  prototypeColorNote,
  prototypeColorsOfText,
  prototypeRowsOfText,
  prototypeValuesComplete,
  type PrototypeColorNoteReason,
  type PrototypeRowDraft,
  type PrototypeRowValues,
} from "@/lib/creator/prototype-rows";
import { printTypography } from "@/lib/validation/print-typography";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";
import { getFrameProfile } from "@/lib/cards/template-layout";
import type { ColorIdentity } from "@/types/card";
import { pickFrameColorKey } from "@/components/cards/frame-layer";
import { PROTOTYPE_PT_VALUE } from "@/lib/cards/prototype";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

export const PROTOTYPE_ROW_HELP =
  "The prototype the band prints: the mana cost and power / toughness it may be cast with instead (its colour is the band's). The card's own cost and power / toughness are on the Card step.";
export const PROTOTYPE_REMINDER_LABEL = "Print the reminder text";
export const PROTOTYPE_BOX_HELP =
  "Everything else the card does — the box under the band. Click a symbol to drop it in at the cursor — or type its code ({T}, {2}, {W/U}). Plain quotes, a spaced hyphen and a line starting “- ” become print’s ’ “ ” — and • when you leave the box.";

type PrototypeEditorProps = {
  rulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  /** Symbol insertion into the abilities box at the caret (orchestrator-owned). */
  onInsertSymbol: (token: string) => void;
  /** The form's context for the row (the creator form hands it; absent in
   *  a bare harness: an edit's note, the row's draft kept here only). */
  context?: PrototypeEditorContext;
  /** The rules text the card opened with (an edit's or a remix's; null on a
   *  new card): a box that still holds its opened text is left alone on
   *  blur, as the station, Class and Case editors leave theirs. */
  openedRulesText?: string | null;
};

/** The row's draft, held by the creator form (its save reads it; an
 *  import or Start over empties it) — the editor reads it as it changes. */
export type PrototypeDraftStore = {
  get: () => PrototypeRowDraft | null;
  set: (draft: PrototypeRowDraft | null) => void;
  subscribe: (listener: () => void) => () => void;
};

/** A draft store (the creator form's; a bare editor makes its own). */
export function createPrototypeDraftStore(): PrototypeDraftStore {
  let draft: PrototypeRowDraft | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => draft,
    set: (next) => {
      if (next === draft) return;
      draft = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** What the creator form hands the Prototype editor. */
export type PrototypeEditorContext = {
  /** How the card came: a NEW card (its colour follows the cost), an edit
   *  or a remix (its colour is the card's). */
  mode: "create" | "edit" | "remix";
  draftStore: PrototypeDraftStore;
  /** The colour follow's word on a new card: the maker picked a colour. */
  colorPicked: () => boolean;
  /** The verified (template, colour) combos the follow reads. */
  verifiedKeys: ReadonlySet<string>;
};

export function PrototypeEditor({ rulesTextRef, onInsertSymbol, context, openedRulesText = null }: PrototypeEditorProps) {
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();
  const rulesText = useWatch({ control, name: "rules_text" }) ?? "";
  const [cardType, subtypesText, colorIdentity] = useWatch({ control, name: ["card_type", "subtypes_text", "color_identity"] });
  const faceLabel = useFaceLabel();
  const groupId = useId();
  const mode = context?.mode ?? "edit";

  const rows = prototypeRowsOfText(rulesText);
  const ownText = useRef(rulesText);
  const write = (next: string) => {
    ownText.current = next;
    if (next !== rulesText) setValue("rules_text", next, { shouldDirty: true, shouldValidate: Boolean(errors.rules_text) });
  };

  // The row's values: the line's, or the draft while they can't make one —
  // the form's (its save reads it), read again on mount.
  const lineValues: PrototypeRowValues = rows.line
    ? { cost: rows.line.cost, power: rows.line.power, toughness: rows.line.toughness, reminder: rows.line.reminder !== "" }
    : { cost: "", power: "", toughness: "", reminder: true };
  const [ownStore] = useState(createPrototypeDraftStore);
  const store = context?.draftStore ?? ownStore;
  const draft = useSyncExternalStore(store.subscribe, store.get, store.get);
  const setDraft = (next: PrototypeRowDraft | null) => store.set(next);
  const active = activePrototypeDraft(draft, rulesText);
  const values = active ?? lineValues;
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
  /** The box rewritten — an incomplete row's draft carried onto the new
   *  text (the row still shows what the maker left in it). */
  const writeBox = (next: string) => {
    const text = applyPrototypeEdit(rulesText, { part: "rest", text: next });
    if (active) setDraft({ values: active, text });
    write(text);
  };

  const error = errors.rules_text?.message;
  const blocked = error ? prototypeBlocked(rulesText, active) : null;
  const rowError = blocked && blocked.message === error ? blocked : null;
  const boxError = rowError ? undefined : error;
  const errorOn = (anchor: string) => (rowError?.field === anchor ? rowError.message : null);
  // A power / toughness the line can't hold ("A") is said at once, on its
  // input — the row keeps it as typed and writes no line (#863 round 3).
  const typedWrong = (value: string | undefined, message: string) =>
    value !== undefined && value.trim() !== "" && !PROTOTYPE_PT_VALUE.test(value.trim()) ? message : null;
  const costError = errorOn(PROTOTYPE_COST_ANCHOR);
  const powerError = typedWrong(active?.power, PROTOTYPE_POWER_INVALID) ?? errorOn(PROTOTYPE_POWER_ANCHOR);
  const toughnessError = typedWrong(active?.toughness, PROTOTYPE_TOUGHNESS_INVALID) ?? errorOn(PROTOTYPE_TOUGHNESS_ANCHOR);
  // Why the card's colour isn't the band's: an edit's or a remix's own
  // colour; on a new card the maker's pick, or a colour the frame isn't
  // verified in (the follow never moves a card there).
  const wanted = prototypeColorsOfText(rulesText);
  const noteReason: PrototypeColorNoteReason =
    mode === "edit"
      ? "edit"
      : mode === "remix"
        ? "remix"
        : context && wanted.length > 0 && !context.colorPicked() && !context.verifiedKeys.has(frameComboKey("prototype", pickFrameColorKey(wanted)))
          ? "unverified"
          : "picked";
  const colorNote = prototypeColorNote(rulesText, (colorIdentity ?? []) as ColorIdentity[], noteReason);
  const extra = extraPrototypeLines(rulesText);

  return (
    <>
      <div
        role="group"
        aria-labelledby={`${groupId}-label`}
        aria-describedby={[`${groupId}-help`, colorNote ? `${groupId}-colour` : null].filter(Boolean).join(" ")}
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
          aria-describedby={costError ? `${groupId}-cost-error` : undefined}
          data-field-anchor={PROTOTYPE_COST_ANCHOR}
          data-testid="prototype-cost"
          className="flex flex-col gap-1 outline-none"
        >
          <span className="text-sm text-foreground">Mana cost</span>
          <ManaCostPicker value={values.cost} onChange={(cost) => setRow({ ...values, cost })} />
          {costError ? (
            <p id={`${groupId}-cost-error`} data-testid="prototype-row-error" className="text-xs text-danger">
              {costError}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <span>Power</span>
            <input
              type="text"
              maxLength={4}
              value={values.power}
              aria-label="Prototype power"
              aria-invalid={powerError ? true : undefined}
              aria-describedby={powerError ? `${groupId}-pt-error` : undefined}
              data-testid="prototype-power"
              data-field-anchor={PROTOTYPE_POWER_ANCHOR}
              onChange={(event) => setRow({ ...values, power: event.target.value })}
              className={`${inputClass(Boolean(powerError))} h-11 shrink-0 text-center`}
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
              aria-invalid={toughnessError ? true : undefined}
              aria-describedby={toughnessError ? `${groupId}-pt-error` : undefined}
              data-testid="prototype-toughness"
              data-field-anchor={PROTOTYPE_TOUGHNESS_ANCHOR}
              onChange={(event) => setRow({ ...values, toughness: event.target.value })}
              className={`${inputClass(Boolean(toughnessError))} h-11 shrink-0 text-center`}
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
        {powerError || toughnessError ? (
          <p id={`${groupId}-pt-error`} data-testid="prototype-row-error" className="text-xs text-danger">
            {powerError ?? toughnessError}
          </p>
        ) : null}
        {colorNote ? (
          <p id={`${groupId}-colour`} role="status" data-testid="prototype-colour-note" className="text-xs text-muted">
            {colorNote}
          </p>
        ) : null}
      </div>

      <FieldGroup kind="control" label="Rules text — box" error={boxError} helper={PROTOTYPE_BOX_HELP}>
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={onInsertSymbol} selfReference={selfReferenceFor(cardType, parseSubtypes(subtypesText ?? ""))} />
            <SelfNameLiteralNote texts={[rulesText]} />
            <MarkupLiteralNote texts={[rulesText]} />
            <PipTextEditor
              ref={(handle) => {
                rulesTextRef.current = handle;
              }}
              name="prototype_box"
              value={rows.rest}
              onChange={(next) => {
                typedIn.current = true;
                writeBox(next);
              }}
              onBlur={() => {
                if (!typedIn.current) return;
                typedIn.current = false;
                // (Typed in and put back: the box is the card's as opened.)
                if (openedRulesText !== null && rows.rest === prototypeRowsOfText(openedRulesText).rest) return;
                const next = printTypography(rows.rest, "rules");
                if (next !== rows.rest) writeBox(next);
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
 * (TODO 4.7, owner decision 4; #863 round 2): the band's colour is the
 * card's, so when the prototype's cost names a colour the card takes it
 * (one colour; gold for two or more) —
 *   • on a NEW card only (`enabled`: never an edit or a remix, whose colour
 *     is the card's as it opened — nothing moves by opening one);
 *   • until the maker PICKS a colour (`markPicked`: the Card step's colour
 *     chips) — for that card: an import or Start over is another card
 *     (`reset`), whose colour is its own and which the follow then keeps
 *     following;
 *   • only when the cost or the frame CHANGES under it (never by itself on
 *     opening: on mount, or a guest's kept card put back — `noteOpening`),
 *     and a cost that names no colour (generic mana alone, a row emptied)
 *     is nothing to follow: the colour stays, nothing re-arms;
 *   • only into a colour the frame is verified in — else the colour stays
 *     and the editor's note says why.
 */
export function usePrototypeColorFollow(
  form: Pick<UseFormReturn<FormValues>, "control" | "setValue">,
  enabled: boolean,
  verifiedKeys: ReadonlySet<string>,
): PrototypeColorFollow {
  const { control, setValue } = form;
  const [template, rulesText, colorIdentity] = useWatch({ control, name: ["frame_style.template", "rules_text", "color_identity"] });
  const onFrame = Boolean(getFrameProfile(normalizeFrameTemplate(template)).prototype);
  const wanted = useMemo(() => prototypeColorsOfText(rulesText), [rulesText]);
  const keyOf = (colors: readonly string[] | null | undefined) => [...(colors ?? [])].sort().join(",");
  const picked = useRef(false);
  const current = keyOf(colorIdentity as string[] | undefined);
  // What the follow last saw: it acts when the cost's colour or the frame
  // changes, never on the first render.
  const signature = `${onFrame ? 1 : 0}|${keyOf(wanted)}`;
  const seen = useRef<string | null>(null);
  // A card OPENED after mount (a guest's kept card put back, #863 round 3):
  // the next run takes it as it is, as the first render does.
  const opening = useRef(false);
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    const before = seen.current;
    seen.current = signature;
    if (opening.current) {
      opening.current = false;
      // Its colour stays as kept; one other than its band's was the
      // maker's own pick.
      if (onFrame && wanted.length > 0 && keyOf(wanted) !== current) picked.current = true;
      return;
    }
    if (before === null || before === signature) return;
    if (!enabled || !onFrame || picked.current || wanted.length === 0) return;
    if (!verifiedKeys.has(frameComboKey("prototype", pickFrameColorKey(wanted)))) return;
    if (keyOf(wanted) === current) return;
    setValue("color_identity", wanted, { shouldDirty: true });
    // (Read through the run the signature names: the colour itself never
    // starts one.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, enabled, opened]);
  const markPicked = useCallback(() => {
    picked.current = true;
  }, []);
  const reset = useCallback(() => {
    picked.current = false;
  }, []);
  const isPicked = useCallback(() => picked.current, []);
  const noteOpening = useCallback(() => {
    picked.current = false;
    opening.current = true;
    setOpened((n) => n + 1);
  }, []);
  return useMemo(() => ({ markPicked, reset, picked: isPicked, noteOpening }), [markPicked, reset, isPicked, noteOpening]);
}

/** What usePrototypeColorFollow hands the form: `markPicked` — the maker
 *  picked a colour by hand (the follow stops for this card); `reset` —
 *  another card (an import, Start over); `noteOpening` — a card put back
 *  after mount (a guest's kept card), taken as it is, never followed by
 *  opening it; `picked` — the editor's note reads it. */
export type PrototypeColorFollow = { markPicked: () => void; reset: () => void; picked: () => boolean; noteOpening: () => void };
