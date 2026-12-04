"use client";

// The Class and Case EDITORS (TODO 4.5e; owner decisions 2026-12-04) — the
// Text step's rules field for a card on a frame whose profile has
// `classText`:
//   • a Class: print's reminder (on or off), level 1's text, then each later
//     level — its cost and its text — up to four levels in all;
//   • a Case: the Case's own text, "To solve —" (with print's solve
//     reminder, on or off) and "Solved —".
//
// Each is a VIEW of the form's ONE `rules_text` (lib/creator/class-rows.ts):
// the rows are read from the text and every change is written back into it,
// so nothing here can disagree with the text, nothing is written by opening
// a card, and every other way the text arrives (an AI fill, an import, a
// frame change away and back) shows up as rows by itself. The boxes keep the
// maker's keystrokes as typed (a `draft`) for exactly as long as the text is
// still the one they wrote.

import { useId, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ManaCostPicker } from "@/components/cards/mana-cost-picker";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { FieldGroup, textareaClass, useFaceLabel } from "@/components/creator/field-group";
import { parseSubtypes } from "@/lib/creator/card-fields";
import type { FormValues } from "@/lib/creator/form-types";
import {
  CLASS_LEVEL_LIMIT_NOTE,
  canAddClassLevel,
  caseRowsOfText,
  classRowsOfText,
  composeCaseText,
  composeClassText,
  type CaseEditorRows,
  type ClassEditorRows,
} from "@/lib/creator/class-rows";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER, extraClassLevelLines } from "@/lib/cards/class-case";
import { printTypography } from "@/lib/validation/print-typography";

export const CLASS_FIRST_LEVEL_HELP =
  "Level 1: what the Class does from the start. Click a symbol to drop it in at the cursor — or type its code ({T}, {2}, {W/U}). Each later level has its cost and its text below.";
export const CLASS_LEVELS_HELP =
  "Each level is gained for its cost, as a sorcery, and adds its text. Print's Classes have three levels; a card may have up to four. Every level has a cost.";
export const CASE_TEXT_HELP =
  "The Case's own abilities. Click a symbol to drop it in at the cursor — or type its code ({T}, {2}, {W/U}). To solve and Solved go in the boxes below.";

type EditorProps = {
  rulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  /** Symbol insertion into the first box at the caret (orchestrator-owned). */
  onInsertSymbol: (token: string) => void;
};

/** The words row's "this …" and the form's rules field. */
function useRulesField() {
  const {
    control,
    setValue,
    formState: { errors, defaultValues },
  } = useFormContext<FormValues>();
  const rulesText = useWatch({ control, name: "rules_text" }) ?? "";
  const [cardType, subtypesText] = useWatch({ control, name: ["card_type", "subtypes_text"] });
  const error = errors.rules_text?.message;
  const opened = typeof defaultValues?.rules_text === "string" ? defaultValues.rules_text : "";
  const writeText = (text: string) => setValue("rules_text", text, { shouldDirty: true, shouldValidate: Boolean(error) });
  return { rulesText, error, opened, writeText, selfReference: selfReferenceFor(cardType, parseSubtypes(subtypesText ?? "")) };
}

/** Print typography when a box loses focus (TODO 6.11) — the box alone, and
 *  on an EDIT only a box whose text is not one the card opened with: a
 *  stored level never changes where it wasn't edited. */
function tidyFor(openedTexts: ReadonlySet<string>) {
  return (text: string) => (openedTexts.has(text.trim()) ? text : printTypography(text, "rules"));
}

export function ClassEditor({ rulesTextRef, onInsertSymbol }: EditorProps) {
  const { rulesText, error, opened, writeText, selfReference } = useRulesField();
  const faceLabel = useFaceLabel();
  const groupId = useId();
  const [draft, setDraft] = useState<ClassEditorRows | null>(null);
  const [refused, setRefused] = useState(false);
  const rows = draft && composeClassText(draft) === rulesText ? draft : classRowsOfText(rulesText);
  const lastAdded = useRef<number | null>(null);

  const write = (next: ClassEditorRows) => {
    setDraft(next);
    writeText(composeClassText(next));
  };
  const setLevel = (index: number, patch: Partial<ClassEditorRows["levels"][number]>) =>
    write({ ...rows, levels: rows.levels.map((l, i) => (i === index ? { ...l, ...patch } : l)) });

  const openedRows = classRowsOfText(opened);
  const tidy = tidyFor(new Set([openedRows.first, ...openedRows.levels.map((l) => l.text)].map((t) => t.trim())));
  const extra = extraClassLevelLines(rulesText);

  return (
    <>
      <label className="flex min-h-11 items-start gap-2 text-sm text-foreground" data-testid="class-reminder">
        <input
          type="checkbox"
          checked={rows.reminder}
          onChange={(event) => write({ ...rows, reminder: event.target.checked })}
          className="mt-1 h-4 w-4 accent-[var(--color-primary)]"
        />
        <span>
          Print the reminder: <em>{CLASS_REMINDER}</em>
        </span>
      </label>

      <FieldGroup kind="control" label="Rules text — level 1" error={error} helper={CLASS_FIRST_LEVEL_HELP}>
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={onInsertSymbol} selfReference={selfReference} />
            {/* A card stored with a literal ~ (TODO 6.2): the switch here too. */}
            <SelfNameLiteralNote texts={[rulesText]} />
            <PipTextEditor
              ref={(handle) => {
                rulesTextRef.current = handle;
              }}
              name="class_level_1"
              value={rows.first}
              onChange={(next) => write({ ...rows, first: next })}
              onBlur={() => {
                const next = tidy(rows.first);
                if (next !== rows.first) write({ ...rows, first: next });
              }}
              aria-label={faceLabel ? `${faceLabel} rules text, level 1` : "Rules text, level 1"}
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(error)}
              placeholder="When this Class enters, create a 1/1 white Soldier creature token."
              rows={3}
              className={textareaClass(Boolean(error))}
            />
          </div>
        )}
      </FieldGroup>

      <div role="group" aria-labelledby={`${groupId}-label`} aria-describedby={`${groupId}-help`} className="flex flex-col gap-3" data-testid="class-levels">
        <div className="flex flex-col gap-1">
          <span id={`${groupId}-label`} className="text-xs font-semibold uppercase tracking-wider text-subtle">
            Levels
          </span>
          <span id={`${groupId}-help`} className="text-xs text-muted">
            {CLASS_LEVELS_HELP}
          </span>
        </div>

        {rows.levels.map((level, i) => {
          const n = i + 2;
          return (
            <div key={i} data-testid={`class-level-${n}`} className="flex flex-col gap-2 rounded-lg border border-border bg-surface/40 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-semibold text-foreground">Level {n}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-auto min-h-11"
                  aria-label={`Remove level ${n}`}
                  onClick={() => {
                    setRefused(false);
                    write({ ...rows, levels: rows.levels.filter((_, at) => at !== i) });
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Remove
                </Button>
              </div>
              <div
                role="group"
                aria-label={`Level ${n} cost`}
                ref={(node) => {
                  if (node && lastAdded.current === i) {
                    lastAdded.current = null;
                    node.querySelector<HTMLElement>("button")?.focus();
                  }
                }}
              >
                <ManaCostPicker value={level.cost} onChange={(cost) => setLevel(i, { cost })} />
              </div>
              <PipTextEditor
                name={`class_level_${n}`}
                value={level.text}
                onChange={(next) => setLevel(i, { text: next })}
                onBlur={() => {
                  const next = tidy(level.text);
                  if (next !== level.text) setLevel(i, { text: next });
                }}
                placeholder={n === 2 ? "Creatures you control get +1/+1." : "Whenever you attack, draw a card."}
                rows={2}
                aria-label={`Level ${n} text`}
                className={textareaClass(false)}
              />
            </div>
          );
        })}

        {extra.length > 0 ? (
          <p role="status" data-testid="class-extra-level" className="text-xs text-muted">
            This text has a level line past the fourth level ({extra.map((line) => `“${line.trim()}”`).join(", ")}). A Class draws four
            levels at most, so it stays in the last level&rsquo;s text as typed — nothing is dropped.
          </p>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          data-testid="class-add-level"
          aria-describedby={refused ? `${groupId}-limit` : undefined}
          onClick={() => {
            if (!canAddClassLevel(rows)) {
              setRefused(true);
              return;
            }
            lastAdded.current = rows.levels.length;
            write({ ...rows, levels: [...rows.levels, { cost: "", text: "" }] });
          }}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Add level
        </Button>
        {refused && !canAddClassLevel(rows) ? (
          <p id={`${groupId}-limit`} role="alert" data-testid="class-level-limit" className="text-xs text-danger">
            {CLASS_LEVEL_LIMIT_NOTE}
          </p>
        ) : null}
      </div>
    </>
  );
}

export function CaseEditor({ rulesTextRef, onInsertSymbol }: EditorProps) {
  const { rulesText, error, opened, writeText, selfReference } = useRulesField();
  const faceLabel = useFaceLabel();
  const [draft, setDraft] = useState<CaseEditorRows | null>(null);
  const rows = draft && composeCaseText(draft) === rulesText ? draft : caseRowsOfText(rulesText);

  const write = (next: CaseEditorRows) => {
    setDraft(next);
    writeText(composeCaseText(next));
  };
  const openedRows = caseRowsOfText(opened);
  const tidy = tidyFor(new Set([openedRows.text, openedRows.toSolve, openedRows.solved].map((t) => t.trim())));
  const box = (key: "text" | "toSolve" | "solved") => ({
    value: rows[key],
    onChange: (next: string) => write({ ...rows, [key]: next }),
    onBlur: () => {
      const next = tidy(rows[key]);
      if (next !== rows[key]) write({ ...rows, [key]: next });
    },
  });

  return (
    <>
      <FieldGroup kind="control" label="Rules text — the Case" error={error} helper={CASE_TEXT_HELP}>
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={onInsertSymbol} selfReference={selfReference} />
            <SelfNameLiteralNote texts={[rulesText]} />
            <PipTextEditor
              ref={(handle) => {
                rulesTextRef.current = handle;
              }}
              name="case_text"
              {...box("text")}
              aria-label={faceLabel ? `${faceLabel} rules text, the Case` : "Rules text, the Case"}
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(error)}
              placeholder="When this Case enters, draw a card."
              rows={3}
              className={textareaClass(Boolean(error))}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup kind="control" label="To solve —" helper="What solves the Case.">
        {(aria) => (
          <div data-testid="case-to-solve">
            <PipTextEditor
              name="case_to_solve"
              {...box("toSolve")}
              aria-label="To solve"
              aria-describedby={aria["aria-describedby"]}
              placeholder="You control three or more artifacts."
              rows={2}
              className={textareaClass(false)}
            />
          </div>
        )}
      </FieldGroup>
      <label className="flex min-h-11 items-start gap-2 text-sm text-foreground" data-testid="case-solve-reminder">
        <input
          type="checkbox"
          checked={rows.solveReminder}
          onChange={(event) => write({ ...rows, solveReminder: event.target.checked })}
          className="mt-1 h-4 w-4 accent-[var(--color-primary)]"
        />
        <span>
          Print the solve reminder: <em>{CASE_SOLVE_REMINDER}</em>
        </span>
      </label>

      <FieldGroup kind="control" label="Solved —" helper="What the Case does once it is solved.">
        {(aria) => (
          <div data-testid="case-solved">
            <PipTextEditor
              name="case_solved"
              {...box("solved")}
              aria-label="Solved"
              aria-describedby={aria["aria-describedby"]}
              placeholder="Creatures you control get +1/+1."
              rows={2}
              className={textareaClass(false)}
            />
          </div>
        )}
      </FieldGroup>
    </>
  );
}
