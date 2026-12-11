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
// the parts are read from the text and every change rewrites the ONE part
// it is about, so nothing here can disagree with the text, nothing is
// written by opening a card, an edit never changes a line its maker did not
// touch, and every other way the text arrives (an import, a frame change
// away and back) shows up here by itself. The boxes keep the maker's
// keystrokes as typed (a `draft`) for exactly as long as the text is still
// the one they wrote.

import { useId, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ManaCostPicker } from "@/components/cards/mana-cost-picker";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { MarkupLiteralNote } from "@/components/creator/markup-literal-note";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { useFocusedBox } from "@/components/creator/use-focused-box";
import { FieldGroup, textareaClass, useFaceLabel } from "@/components/creator/field-group";
import { parseSubtypes } from "@/lib/creator/card-fields";
import type { FormValues } from "@/lib/creator/form-types";
import {
  CASE_SECTION_ANCHORS,
  CLASS_LEVEL_LIMIT_NOTE,
  canAddClassLevel,
  caseEditorDoc,
  caseEditorView,
  classCaseBlocked,
  classEditorDoc,
  classLevelCostAnchor,
  firstLevelText,
  levelText,
  withAddedLevel,
  withCaseBox,
  withCaseReminder,
  withClassReminder,
  withFirstLevelText,
  withLevelCostAt,
  withLevelText,
  withoutLevel,
  type CaseEditorView,
} from "@/lib/creator/class-rows";
import {
  CASE_SOLVE_REMINDER,
  CLASS_REMINDER,
  caseDocOf,
  caseDocText,
  classDocOf,
  classDocText,
  docPartText,
  extraClassLevelLines,
  type CaseDoc,
  type ClassDoc,
} from "@/lib/cards/class-case";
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
  /** The rules text the card OPENED with — an edit's stored text (the
   *  form's own baseline, refreshed when a save's refresh resets the form),
   *  null on a new card. Never read from the form state's `defaultValues`:
   *  that reads as nothing once another field is dirty (the #858 check), and
   *  every box was then "edited" and rewritten on blur. */
  openedRulesText: string | null;
};

/** The words row's "this …" and the form's rules field. */
function useRulesField() {
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();
  const rulesText = useWatch({ control, name: "rules_text" }) ?? "";
  const [cardType, subtypesText] = useWatch({ control, name: ["card_type", "subtypes_text"] });
  const error = errors.rules_text?.message;
  const writeText = (text: string) => setValue("rules_text", text, { shouldDirty: true, shouldValidate: Boolean(error) });
  return { rulesText, error, writeText, selfReference: selfReferenceFor(cardType, parseSubtypes(subtypesText ?? "")) };
}

/** Print typography when a box loses focus (TODO 6.11) — the box alone, and
 *  on an EDIT only a box whose text is not one the card opened with: a
 *  stored level never changes where it wasn't edited. */
function tidyFor(openedTexts: ReadonlySet<string>) {
  return (text: string) => (openedTexts.has(text.trim()) ? text : printTypography(text, "rules"));
}

export function ClassEditor({ rulesTextRef, onInsertSymbol, openedRulesText }: EditorProps) {
  // The toolbar acts on the box the maker was last in (level 1 first).
  const boxes = useFocusedBox(onInsertSymbol);
  const { rulesText, error, writeText, selfReference } = useRulesField();
  const faceLabel = useFaceLabel();
  const groupId = useId();
  const [draft, setDraft] = useState<ClassDoc | null>(null);
  const [refused, setRefused] = useState(false);
  const doc = draft && classDocText(draft) === rulesText ? draft : classEditorDoc(rulesText);
  const lastAdded = useRef<number | null>(null);

  const write = (next: ClassDoc) => {
    setDraft(next);
    writeText(classDocText(next));
  };

  const opened = classDocOf(openedRulesText ?? "");
  const tidy = tidyFor(new Set([docPartText(opened.first), ...opened.levels.map((l) => docPartText(l.text))].map((t) => t.trim())));
  const extra = extraClassLevelLines(rulesText);
  // A blocked save's message sits under the box that needs fixing — the
  // first level with no cost (lib/creator/class-rows.ts classCaseBlocked:
  // the form's message and its focus, one reading) — never under level 1.
  const blocked = error ? classCaseBlocked("levels", rulesText) : null;
  const routed = blocked && blocked.message === error ? blocked : null;
  const first = firstLevelText(doc);

  return (
    <>
      <label className="flex min-h-11 items-start gap-2 text-sm text-foreground" data-testid="class-reminder">
        <input
          type="checkbox"
          checked={doc.reminder !== null}
          onChange={(event) => write(withClassReminder(doc, event.target.checked))}
          className="mt-1 h-4 w-4 accent-[var(--color-primary)]"
        />
        <span>
          Print the reminder: <em>{doc.reminder?.text.trim() || CLASS_REMINDER}</em>
        </span>
      </label>

      <FieldGroup kind="control" label="Rules text — level 1" error={routed ? undefined : error} helper={CLASS_FIRST_LEVEL_HELP}>
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={boxes.insert} selfReference={selfReference} />
            {/* A card stored with a literal ~ (TODO 6.2): the switch here too. */}
            <SelfNameLiteralNote texts={[rulesText]} />
            <MarkupLiteralNote texts={[rulesText]} />
            <PipTextEditor
              {...boxes.box("level-1", (handle) => {
                rulesTextRef.current = handle;
              })}
              name="class_level_1"
              value={first}
              onChange={(next) => write(withFirstLevelText(doc, next))}
              onBlur={() => {
                const next = tidy(first);
                if (next !== first) write(withFirstLevelText(doc, next));
              }}
              aria-label={faceLabel ? `${faceLabel} rules text, level 1` : "Rules text, level 1"}
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(error) && !routed}
              placeholder="When this Class enters, create a 1/1 white Soldier creature token."
              rows={3}
              className={textareaClass(Boolean(error) && !routed)}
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

        {doc.levels.map((level, i) => {
          // The number the level line holds (a stored "Level 0" shows as
          // Level 0) — its place only names the row's fields.
          const n = level.level;
          const place = i + 2;
          const text = levelText(level);
          const anchor = classLevelCostAnchor(place);
          const costError = routed?.field === anchor ? routed.message : null;
          const costErrorId = `${groupId}-cost-${place}-error`;
          return (
            <div key={i} data-testid={`class-level-${place}`} className="flex flex-col gap-2 rounded-lg border border-border bg-surface/40 p-3">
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
                    write(withoutLevel(doc, i));
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Remove
                </Button>
              </div>
              <div
                role="group"
                aria-label={`Level ${n} cost`}
                aria-describedby={costError ? costErrorId : undefined}
                // Where a save blocked by this level's missing cost puts the
                // focus (lib/creator/focus-field.ts): the group itself — its
                // name and the message under it.
                data-field-anchor={anchor}
                tabIndex={-1}
                className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
                ref={(node) => {
                  if (node && lastAdded.current === i) {
                    lastAdded.current = null;
                    node.querySelector<HTMLElement>("button")?.focus();
                  }
                }}
              >
                <ManaCostPicker value={level.cost} onChange={(cost) => write(withLevelCostAt(doc, i, cost))} />
              </div>
              {costError ? (
                <p id={costErrorId} data-testid={`class-level-${place}-error`} className="text-xs text-danger">
                  {costError}
                </p>
              ) : null}
              <PipTextEditor
                {...boxes.box(`level-${place}`)}
                name={`class_level_${place}`}
                value={text}
                onChange={(next) => write(withLevelText(doc, i, next))}
                onBlur={() => {
                  const next = tidy(text);
                  if (next !== text) write(withLevelText(doc, i, next));
                }}
                placeholder={place === 2 ? "Creatures you control get +1/+1." : "Whenever you attack, draw a card."}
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
            if (!canAddClassLevel(doc)) {
              setRefused(true);
              return;
            }
            lastAdded.current = doc.levels.length;
            write(withAddedLevel(doc));
          }}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Add level
        </Button>
        {refused && !canAddClassLevel(doc) ? (
          <p id={`${groupId}-limit`} role="alert" data-testid="class-level-limit" className="text-xs text-danger">
            {CLASS_LEVEL_LIMIT_NOTE}
          </p>
        ) : null}
      </div>
    </>
  );
}

export function CaseEditor({ rulesTextRef, onInsertSymbol, openedRulesText }: EditorProps) {
  // The toolbar acts on the box the maker was last in (the Case's text first).
  const boxes = useFocusedBox(onInsertSymbol);
  const { rulesText, error, writeText, selfReference } = useRulesField();
  const faceLabel = useFaceLabel();
  const [draft, setDraft] = useState<{ doc: CaseDoc; view: CaseEditorView } | null>(null);
  const current =
    draft && caseDocText(draft.doc) === rulesText
      ? draft
      : (() => {
          const doc = caseEditorDoc(rulesText);
          return { doc, view: caseEditorView(doc) };
        })();
  const rows = current.view;

  const write = (doc: CaseDoc, view: CaseEditorView) => {
    setDraft({ doc, view });
    writeText(caseDocText(doc));
  };
  const opened = caseEditorView(caseDocOf(openedRulesText ?? ""));
  const tidy = tidyFor(new Set([opened.text, opened.toSolve, opened.solved].map((t) => t.trim())));
  const setBox = (key: "text" | "toSolve" | "solved", value: string) =>
    write(withCaseBox(current.doc, key, value, rows.solveReminder), { ...rows, [key]: value });
  const box = (key: "text" | "toSolve" | "solved") => ({
    value: rows[key],
    onChange: (next: string) => setBox(key, next),
    onBlur: () => {
      const next = tidy(rows[key]);
      if (next !== rows[key]) setBox(key, next);
    },
  });
  // A blocked save's message sits under the section that needs it (To
  // solve, else Solved — lib/creator/class-rows.ts classCaseBlocked: the
  // form's message and its focus, one reading), never under the Case's own
  // text.
  const blocked = error ? classCaseBlocked("solve", rulesText) : null;
  const routed = blocked && blocked.message === error ? blocked : null;
  const sectionError = (key: "toSolve" | "solved") => (routed?.field === CASE_SECTION_ANCHORS[key] ? routed.message : undefined);

  return (
    <>
      <FieldGroup kind="control" label="Rules text — the Case" error={routed ? undefined : error} helper={CASE_TEXT_HELP}>
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={boxes.insert} selfReference={selfReference} />
            <SelfNameLiteralNote texts={[rulesText]} />
            <MarkupLiteralNote texts={[rulesText]} />
            <PipTextEditor
              {...boxes.box("text", (handle) => {
                rulesTextRef.current = handle;
              })}
              name="case_text"
              {...box("text")}
              aria-label={faceLabel ? `${faceLabel} rules text, the Case` : "Rules text, the Case"}
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(error) && !routed}
              placeholder="When this Case enters, draw a card."
              rows={3}
              className={textareaClass(Boolean(error) && !routed)}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup kind="control" label="To solve —" helper="What solves the Case." error={sectionError("toSolve")}>
        {(aria) => (
          <div data-testid="case-to-solve">
            <PipTextEditor
              name="case_to_solve"
              fieldAnchor={CASE_SECTION_ANCHORS.toSolve}
              {...box("toSolve")}
              {...boxes.box("toSolve")}
              aria-label="To solve"
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(sectionError("toSolve"))}
              placeholder="You control three or more artifacts."
              rows={2}
              className={textareaClass(Boolean(sectionError("toSolve")))}
            />
          </div>
        )}
      </FieldGroup>
      <label className="flex min-h-11 items-start gap-2 text-sm text-foreground" data-testid="case-solve-reminder">
        <input
          type="checkbox"
          checked={rows.solveReminder}
          onChange={(event) => write(withCaseReminder(current.doc, event.target.checked), { ...rows, solveReminder: event.target.checked })}
          className="mt-1 h-4 w-4 accent-[var(--color-primary)]"
        />
        <span>
          Print the solve reminder: <em>{CASE_SOLVE_REMINDER}</em>
        </span>
      </label>

      <FieldGroup kind="control" label="Solved —" helper="What the Case does once it is solved." error={sectionError("solved")}>
        {(aria) => (
          <div data-testid="case-solved">
            <PipTextEditor
              name="case_solved"
              fieldAnchor={CASE_SECTION_ANCHORS.solved}
              {...box("solved")}
              {...boxes.box("solved")}
              aria-label="Solved"
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(sectionError("solved"))}
              placeholder="Creatures you control get +1/+1."
              rows={2}
              className={textareaClass(Boolean(sectionError("solved")))}
            />
          </div>
        )}
      </FieldGroup>
    </>
  );
}
