"use client";

// A double-faced card's planeswalker BACK — its loyalty-ability rows (TODO
// 5.13d, owner Q4), on the Back face tab's Text & stats step where the
// back's rules box would be. One row per ability: a cost badge input (+1 /
// −N / 0 / X, or blank for a static line) and the ability's text — the
// front walker's editor (panels/loyalty-editor.tsx), as a VIEW of the one
// `back_face.rules_text` (lib/creator/back-walker-rows.ts): the rows are
// read from the text and every change is written back into it. A back has
// no `face_content`; the renderers parse its text as they parse every
// imported walker's. Nothing is written by opening a card, and a change to
// one row rewrites that row's line alone. The boxes keep the maker's
// keystrokes (a `draft`) for exactly as long as the text is still the one
// they wrote.

import { useMemo, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldGroup, inputClass, textareaClass } from "@/components/creator/field-group";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { MarkupLiteralNote } from "@/components/creator/markup-literal-note";
import { useRowFocus } from "@/components/creator/use-row-focus";
import type { FormValues } from "@/lib/creator/form-types";
import {
  BACK_WALKER_MAX_ROWS,
  backWalkerDrawnRows,
  backWalkerRowsOfText,
  composeBackWalkerText,
  nextBackWalkerCost,
  withBackWalkerRow,
  type BackWalkerRow,
} from "@/lib/creator/back-walker-rows";
import { walkerBadgesCollide } from "@/lib/creator/walker-crowding";
import { printTypography } from "@/lib/validation/print-typography";
import type { FrameProfile } from "@/lib/cards/template-layout";

const COST_PRESETS = ["+1", "+2", "0", "-1", "-2", "-3", "X", ""] as const;

export const BACK_WALKER_ROWS_HELP =
  "One row per ability. Real walkers run 1–4 rows (plus/minus/ultimate); leave the cost blank for a static ability line. Symbols go into the row you last clicked.";

export function BackWalkerRowsEditor({
  profile,
  openedRulesText,
  backRulesTextRef,
}: {
  /** The back body's frame profile — the crowding note lays the rows out on
   *  it (lib/creator/walker-crowding.ts: on the modal walker back the rows
   *  end at the flipside strip, owner Q6). */
  profile: Pick<FrameProfile, "rules" | "loyalty" | "loyaltyRows" | "symbolStyle"> | null;
  /** The back's rules text the card OPENED with (an edit's or a remix's
   *  stored back; null on a new card): a row whose text is still one of its
   *  lines is never set in print typography by a blur. */
  openedRulesText: string | null;
  /** The form's handle on the back's rules text (scroll / focus on an
   *  error) — the first row's box here. */
  backRulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
}) {
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();
  const rulesText = useWatch({ control, name: "back_face.rules_text" }) ?? "";
  const [draft, setDraft] = useState<BackWalkerRow[] | null>(null);
  const rows = draft && composeBackWalkerText(draft) === rulesText ? draft : backWalkerRowsOfText(rulesText);
  const write = (next: BackWalkerRow[]) => {
    setDraft(next);
    setValue("back_face.rules_text", composeBackWalkerText(next), {
      shouldDirty: true,
      shouldValidate: Boolean(errors.back_face?.rules_text),
    });
  };

  // Print typography when a row's box loses focus (TODO 6.11) — the box
  // alone, and never a text that is still one of the lines the card opened
  // with: a stored row never changes where it wasn't edited.
  const openedTexts = useMemo(
    () => new Set(backWalkerRowsOfText(openedRulesText ?? "").map((row) => row.text.trim())),
    [openedRulesText],
  );
  const tidy = (text: string) => (openedTexts.has(text.trim()) ? text : printTypography(text, "rules"));

  // The crowding note (lib/creator/walker-crowding.ts), from the rows the
  // back DRAWS on its body.
  const drawnKey = JSON.stringify(backWalkerDrawnRows(rows));
  const crowded = useMemo(
    () => (profile ? walkerBadgesCollide(profile, JSON.parse(drawnKey), 7 / 5) : false),
    [drawnKey, profile],
  );

  const rowsRef = useRef<HTMLDivElement | null>(null);
  const focusRow = useRowFocus(rowsRef);
  // The toolbar drops symbols into the row that last had focus (the first
  // row until one is clicked).
  const handles = useRef<(PipTextEditorHandle | null)[]>([]);
  const focusedRow = useRef<number | null>(null);
  const insertSymbol = (token: string) => (handles.current[focusedRow.current ?? 0] ?? handles.current[0])?.insertToken(token);
  const error = errors.back_face?.rules_text?.message;

  return (
    <FieldGroup kind="group" label="Loyalty abilities" helper={BACK_WALKER_ROWS_HELP} error={error}>
      <div ref={rowsRef} className="flex flex-col gap-3" data-testid="back-walker-rows">
        <RulesSymbolToolbar onInsert={insertSymbol} selfReference="this planeswalker" />
        {/* A card stored with a literal ~ (TODO 6.2): the switch here too. */}
        <SelfNameLiteralNote texts={[rulesText]} />
        <MarkupLiteralNote texts={[rulesText]} />
        {rows.map((row, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-border/60 bg-elevated/40 p-3" data-testid={`back-walker-row-${i}`}>
            <div className="flex items-center gap-2">
              <input
                name={`back_walker_row_${i}_cost`}
                value={row.cost}
                onChange={(event) => write(withBackWalkerRow(rows, i, { cost: event.target.value }))}
                placeholder="+1"
                aria-label={`Back face ability ${i + 1} loyalty cost`}
                className={`${inputClass(false)} w-20 text-center font-semibold`}
                autoComplete="off"
              />
              <div className="flex flex-wrap gap-1" aria-hidden>
                {COST_PRESETS.map((preset) => (
                  <button
                    key={preset || "static"}
                    type="button"
                    tabIndex={-1}
                    onClick={() => write(withBackWalkerRow(rows, i, { cost: preset }))}
                    className="rounded-full border border-border/70 bg-elevated px-2 py-px text-[10px] font-semibold text-subtle transition-colors hover:border-border-strong hover:text-foreground"
                  >
                    {preset === "" ? "static" : preset}
                  </button>
                ))}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto"
                aria-label={`Remove back face ability ${i + 1}`}
                data-row-remove
                onClick={() => {
                  write(rows.filter((_, at) => at !== i));
                  // The button leaves with its row: keep the focus in the
                  // editor (the next row's, the one before, or Add).
                  focusRow(i);
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            <PipTextEditor
              ref={(handle) => {
                handles.current[i] = handle;
                if (i === 0) backRulesTextRef.current = handle;
              }}
              name={`back_walker_row_${i}_text`}
              value={row.text}
              onChange={(next) => write(withBackWalkerRow(rows, i, { text: next }))}
              onFocus={() => {
                focusedRow.current = i;
              }}
              onBlur={() => {
                const next = tidy(row.text);
                if (next !== row.text) write(withBackWalkerRow(rows, i, { text: next }));
              }}
              placeholder={i === 0 ? "Draw a card." : i === 1 ? "Deal 3 damage to any target." : "You get an emblem with …"}
              rows={2}
              aria-label={`Back face ability ${i + 1} text`}
              className={textareaClass(false)}
            />
          </div>
        ))}
        {crowded ? (
          <span className="text-[11px] leading-5 text-subtle" data-testid="back-rows-crowded">
            With this many rows the card will be crowded: its loyalty badges touch.
          </span>
        ) : null}
        {rows.length < BACK_WALKER_MAX_ROWS ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            data-row-add
            onClick={() => write([...rows, { cost: nextBackWalkerCost(rows), text: "" }])}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add ability
          </Button>
        ) : null}
      </div>
    </FieldGroup>
  );
}
