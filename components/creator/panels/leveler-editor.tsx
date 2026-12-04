"use client";

// The leveler frame's LEVEL editor (TODO 4.5e) — the Text step's rules field
// for a card on a frame whose profile has `levels`: the TOP band (the Level
// up ability and anything the card does at no level) and the two LEVEL rows,
// each a level range, a power / toughness and its abilities. The card's own
// power / toughness (the Card step's inputs) is the top band's: its base.
//
// It is a VIEW of the form's ONE `rules_text` in Scryfall's shape
// (lib/creator/leveler-rows.ts): the rows are read from the text and every
// change is written back into it, so nothing here can disagree with the
// text, nothing is written by opening a card, and every other way the text
// arrives (an import, an AI fill, a kind change away and back) shows up as
// rows by itself. The boxes keep the maker's keystrokes as typed (a
// `draft`) for exactly as long as the text is still the one they wrote.

import { useId, useMemo, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { FieldGroup, inputClass, textareaClass, useFaceLabel } from "@/components/creator/field-group";
import { parseSubtypes } from "@/lib/creator/card-fields";
import type { FormValues } from "@/lib/creator/form-types";
import {
  LEVEL_RANGE_NOTE,
  composeLevelerText,
  extraLevelLines,
  hasLevelUpLine,
  levelNumberOf,
  levelUpLine,
  levelerRowsOfText,
  withFirstRange,
  type LevelerEditorRows,
} from "@/lib/creator/leveler-rows";
import { levelerCutNote, levelerCutOf } from "@/lib/creator/leveler-fit";
import { LEVELER_MAX_LEVEL } from "@/lib/cards/leveler";
import { printTypography } from "@/lib/validation/print-typography";
import { previewFrameStyleOf } from "@/lib/creator/legendary-variation";

export const LEVELER_TOP_BAND_HELP =
  "The top band: the Level up ability and anything the card does with no level counters. Its power / toughness is the card's own (Card step). Click a symbol to drop it in at the cursor — or type its code ({T}, {2}, {W/U}).";
export const LEVELER_LEVELS_HELP =
  "Two levels, as every leveler prints: a range (the second starts right after the first ends), the power / toughness it has there, and what it can do. Each is a band of its own on the card, and the bands keep print's size.";

type LevelerEditorProps = {
  rulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  /** Symbol insertion into the top band at the caret (orchestrator-owned). */
  onInsertSymbol: (token: string) => void;
};

export function LevelerEditor({ rulesTextRef, onInsertSymbol }: LevelerEditorProps) {
  const {
    control,
    setValue,
    formState: { errors, defaultValues },
  } = useFormContext<FormValues>();
  const rulesText = useWatch({ control, name: "rules_text" }) ?? "";
  const [cardType, subtypesText, supertype] = useWatch({ control, name: ["card_type", "subtypes_text", "supertype"] });
  const faceLabel = useFaceLabel();
  const groupId = useId();

  // The maker's keystrokes, shown instead of the text's own reading for as
  // long as the text is still the one they wrote.
  const [draft, setDraft] = useState<LevelerEditorRows | null>(null);
  const rows = draft && composeLevelerText(draft) === rulesText ? draft : levelerRowsOfText(rulesText);

  const write = (next: LevelerEditorRows) => {
    setDraft(next);
    setValue("rules_text", composeLevelerText(next), { shouldDirty: true, shouldValidate: Boolean(errors.rules_text) });
  };
  const setLevel = (index: number, patch: Partial<LevelerEditorRows["levels"][number]>) =>
    write({ ...rows, levelsWritten: true, levels: rows.levels.map((level, i) => (i === index ? { ...level, ...patch } : level)) });

  // Print typography when a box loses focus (TODO 6.11) — the box alone, and
  // on an EDIT only a box whose text is not one the card opened with: a
  // stored level never changes where it wasn't edited.
  const opened = levelerRowsOfText(typeof defaultValues?.rules_text === "string" ? defaultValues.rules_text : "");
  const openedTexts = new Set([opened.intro, ...opened.levels.map((l) => l.text)].map((t) => t.trim()));
  const tidy = (text: string) => (openedTexts.has(text.trim()) ? text : printTypography(text, "rules"));

  const error = errors.rules_text?.message;
  const [first] = rows.levels;
  const badFrom = levelNumberOf(first!.fromInput, LEVELER_MAX_LEVEL - 1) === null;
  const badTo = levelNumberOf(first!.toInput, LEVELER_MAX_LEVEL - 1) === null;
  const extra = extraLevelLines(rulesText);
  const ranges = [`${first!.from}-${first!.to ?? first!.from}`, `${(first!.to ?? first!.from) + 1}+`];

  // The text does not fit its bands (owner decision 3a): read from the
  // layout of the card the preview draws — real cut text only.
  const [frameStyle, colorIdentity, cost, rarity, flavorText] = useWatch({
    control,
    name: ["frame_style", "color_identity", "cost", "rarity", "flavor_text"],
  });
  const fitKey = JSON.stringify([frameStyle, colorIdentity, cost, rarity, flavorText, cardType, subtypesText, supertype, rulesText]);
  const cut = useMemo(
    () =>
      levelerCutOf({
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
      }),
    // (The values by their JSON: the watched objects are new every render.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fitKey],
  );
  const noteIds = [badFrom || badTo ? `${groupId}-range` : null, cut ? `${groupId}-cut` : null].filter(Boolean).join(" ");

  return (
    <>
      <FieldGroup kind="control" label="Rules text — top band" error={error} helper={LEVELER_TOP_BAND_HELP}>
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={onInsertSymbol} selfReference={selfReferenceFor(cardType, parseSubtypes(subtypesText ?? ""))} />
            {/* A card stored with a literal ~ (TODO 6.2): the switch here too. */}
            <SelfNameLiteralNote texts={[rulesText]} />
            <PipTextEditor
              ref={(handle) => {
                rulesTextRef.current = handle;
              }}
              name="leveler_intro"
              value={rows.intro}
              onChange={(next) => write({ ...rows, intro: next })}
              onBlur={() => {
                const next = tidy(rows.intro);
                if (next !== rows.intro) write({ ...rows, intro: next });
              }}
              aria-label={faceLabel ? `${faceLabel} rules text, top band` : "Rules text, top band"}
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(error)}
              placeholder="Level up {2}, and its reminder."
              rows={3}
              className={textareaClass(Boolean(error))}
            />
            {!hasLevelUpLine(rows.intro) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                data-testid="leveler-add-level-up"
                onClick={() => write({ ...rows, intro: rows.intro.trim() ? `${levelUpLine()}\n${rows.intro.replace(/^\s+/, "")}` : levelUpLine() })}
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add the Level up line
              </Button>
            ) : null}
          </div>
        )}
      </FieldGroup>

      <div
        role="group"
        aria-labelledby={`${groupId}-label`}
        aria-describedby={noteIds ? `${groupId}-help ${noteIds}` : `${groupId}-help`}
        className="flex flex-col gap-3"
        data-testid="leveler-levels"
      >
        <div className="flex flex-col gap-1">
          <span id={`${groupId}-label`} className="text-xs font-semibold uppercase tracking-wider text-subtle">
            Levels
          </span>
          <span id={`${groupId}-help`} className="text-xs text-muted">
            {LEVELER_LEVELS_HELP}
          </span>
        </div>

        {rows.levels.map((level, i) => (
          <div key={i} data-testid={`leveler-level-${i}`} className="flex flex-col gap-2 rounded-lg border border-border bg-surface/40 p-3">
            <div className="flex flex-wrap items-center gap-3">
              {i === 0 ? (
                <span className="flex items-center gap-2 text-sm text-foreground">
                  <span className="whitespace-nowrap">Level</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={level.fromInput}
                    aria-label="First level's lowest level"
                    aria-invalid={badFrom}
                    aria-describedby={badFrom ? `${groupId}-range` : undefined}
                    onChange={(event) => {
                      const input = event.target.value.replace(/\D/g, "");
                      const from = levelNumberOf(input, LEVELER_MAX_LEVEL - 1);
                      if (from === null) {
                        setDraft({ ...rows, levels: rows.levels.map((l, at) => (at === 0 ? { ...l, fromInput: input } : l)) });
                        return;
                      }
                      const next = withFirstRange(rows, from, Math.max(from, level.to ?? from));
                      write({ ...next, levels: next.levels.map((l, at) => (at === 0 ? { ...l, fromInput: input } : l)) });
                    }}
                    onBlur={() => {
                      if (badFrom) setDraft(null);
                    }}
                    className={`${inputClass(badFrom)} h-11 shrink-0 text-center`}
                    style={{ width: "4rem" }}
                  />
                  <span aria-hidden>–</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={level.toInput}
                    aria-label="First level's highest level"
                    aria-invalid={badTo}
                    aria-describedby={badTo ? `${groupId}-range` : undefined}
                    onChange={(event) => {
                      const input = event.target.value.replace(/\D/g, "");
                      const to = levelNumberOf(input, LEVELER_MAX_LEVEL - 1);
                      if (to === null) {
                        setDraft({ ...rows, levels: rows.levels.map((l, at) => (at === 0 ? { ...l, toInput: input } : l)) });
                        return;
                      }
                      const next = withFirstRange(rows, level.from, to);
                      write({ ...next, levels: next.levels.map((l, at) => (at === 0 ? { ...l, toInput: input } : l)) });
                    }}
                    onBlur={() => {
                      if (badTo) setDraft(null);
                    }}
                    className={`${inputClass(badTo)} h-11 shrink-0 text-center`}
                    style={{ width: "4rem" }}
                  />
                </span>
              ) : (
                <span className="whitespace-nowrap text-sm text-foreground" data-testid="leveler-second-range">
                  Level {(first!.to ?? first!.from) + 1}+
                </span>
              )}
              <label className="flex items-center gap-2 text-sm text-foreground">
                <span>Power</span>
                <input
                  type="text"
                  maxLength={4}
                  value={level.power}
                  aria-label={`Level ${ranges[i]} power`}
                  onChange={(event) => setLevel(i, { power: event.target.value })}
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
                  value={level.toughness}
                  aria-label={`Level ${ranges[i]} toughness`}
                  onChange={(event) => setLevel(i, { toughness: event.target.value })}
                  className={`${inputClass(false)} h-11 shrink-0 text-center`}
                  style={{ width: "4rem" }}
                  autoComplete="off"
                />
              </label>
            </div>
            <PipTextEditor
              name={`leveler_level_${i}`}
              value={level.text}
              onChange={(next) => setLevel(i, { text: next })}
              onBlur={() => {
                const next = tidy(level.text);
                if (next !== level.text) setLevel(i, { text: next });
              }}
              placeholder={i === 0 ? "Flying" : "Flying, vigilance"}
              rows={2}
              aria-label={`Level ${ranges[i]} abilities`}
              className={textareaClass(false)}
            />
          </div>
        ))}

        {badFrom || badTo ? (
          <p id={`${groupId}-range`} role="alert" data-testid="leveler-range-note" className="text-xs text-danger">
            {LEVEL_RANGE_NOTE} The card keeps LEVEL {ranges[0]} until you type one.
          </p>
        ) : null}
        {extra.length > 0 ? (
          <p role="status" data-testid="leveler-extra-level" className="text-xs text-muted">
            This text has a third level line ({extra.map((line) => `“${line.trim()}”`).join(", ")}). A leveler prints two levels, so it stays in
            the second level&rsquo;s text as typed — nothing is dropped.
          </p>
        ) : null}
        {cut ? (
          <p id={`${groupId}-cut`} data-testid="leveler-text-cut" className="text-xs text-muted">
            {levelerCutNote(cut, ranges)}
          </p>
        ) : null}
      </div>
    </>
  );
}
