"use client";

// The leveler frame's LEVEL editor (TODO 4.5e) — the Text step's rules field
// for a card on a frame whose profile has `levels`: the TOP band (the Level
// up ability and anything the card does at no level) and the two LEVEL rows,
// each a level range, a power / toughness and its abilities. The card's own
// power / toughness (the Card step's inputs) is the top band's: its base.
//
// It is a VIEW of the form's ONE `rules_text` in Scryfall's shape
// (lib/creator/leveler-rows.ts): the rows are read from the text on every
// render and every change is written back into it — ONLY its own part
// (applyLevelerEdit) — so nothing here can disagree with the text, nothing
// is written by opening a card, and every other way the text arrives (a
// paste into the top band, an import, an AI fill, a reset, a kind change
// away and back) shows up as rows by itself. The only state kept beside the
// text is what the text can't hold yet, for as long as the text is the one
// it was typed against: a P/T with one value typed, a range number being
// typed (and whether the maker touched the ranges at all — a stored card's
// odd range raises no alert until then).

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { MarkupLiteralNote } from "@/components/creator/markup-literal-note";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { useFocusedBox } from "@/components/creator/use-focused-box";
import { FieldGroup, inputClass, textareaClass, useFaceLabel } from "@/components/creator/field-group";
import { parseSubtypes } from "@/lib/creator/card-fields";
import type { FormValues } from "@/lib/creator/form-types";
import {
  LEVEL_RANGE_NOTE,
  applyLevelerEdit,
  extraLevelLines,
  hasLevelUpLine,
  levelNumberOf,
  levelUpLine,
  levelerRowsOfText,
  type LevelerEdit,
} from "@/lib/creator/leveler-rows";
import { levelerCutNote, levelerCutOf } from "@/lib/creator/leveler-fit";
import { LEVELER_MAX_LEVEL, levelRangeText } from "@/lib/cards/leveler";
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
  // The toolbar acts on the box the maker was last in (the top band first).
  const boxes = useFocusedBox(onInsertSymbol);
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();
  const rulesText = useWatch({ control, name: "rules_text" }) ?? "";
  const [cardType, subtypesText, supertype, title, nickname] = useWatch({ control, name: ["card_type", "subtypes_text", "supertype", "title", "nickname"] });
  const faceLabel = useFaceLabel();
  const groupId = useId();

  // The rows, read from the text every time (a paste, a fill, an import, a
  // reset show up by themselves).
  const rows = levelerRowsOfText(rulesText);
  // The text this editor last wrote: a text that arrives any other way (a
  // reset that replaces the values, an import, a fill) is not the maker's
  // typing (below).
  const ownText = useRef(rulesText);
  const edit = (change: LevelerEdit): string => {
    const next = applyLevelerEdit(rulesText, change);
    ownText.current = next;
    if (next !== rulesText) setValue("rules_text", next, { shouldDirty: true, shouldValidate: Boolean(errors.rules_text) });
    return next;
  };

  // A P/T with one value typed (the text holds no "2/" line), for as long as
  // the text is the one it was typed against.
  const [ptDraft, setPtDraft] = useState<{ level: number; power: string; toughness: string; text: string } | null>(null);
  const ptOf = (i: number) => (ptDraft && ptDraft.level === i && ptDraft.text === rulesText ? ptDraft : rows.levels[i]!);
  const setPt = (i: 0 | 1, power: string, toughness: string) => {
    const next = edit({ part: "pt", level: i, power, toughness });
    setPtDraft({ level: i, power, toughness, text: next });
  };
  // The first range's boxes while the maker types in them — and only then
  // their alert: a stored card's odd range (a lone "LEVEL 3+") opens quiet.
  const [rangeDraft, setRangeDraft] = useState<{ fromInput: string; toInput: string; text: string } | null>(null);
  const range = rangeDraft && rangeDraft.text === rulesText ? rangeDraft : null;
  const [first, second] = rows.levels;
  const fromInput = range ? range.fromInput : String(first.from);
  const toInput = range ? range.toInput : first.to === null ? "" : String(first.to);
  const setRange = (nextFrom: string, nextTo: string) => {
    const from = levelNumberOf(nextFrom, LEVELER_MAX_LEVEL - 1);
    const to = levelNumberOf(nextTo, LEVELER_MAX_LEVEL - 1);
    if (from === null || to === null) {
      setRangeDraft({ fromInput: nextFrom, toInput: nextTo, text: rulesText });
      return;
    }
    const end = Math.max(from, to);
    const next = edit({ part: "range", from, to: end });
    setRangeDraft({ fromInput: nextFrom, toInput: String(end) === nextTo ? nextTo : String(end), text: next });
  };

  // Print typography when a box loses focus (TODO 6.11) — the box alone, and
  // only a box the maker typed in since it was last tidied: a box focused
  // and left untouched never changes (an edit never changes a field its
  // maker didn't touch, whatever else on the form is dirty).
  // (Forgotten when the text is replaced from outside — another card, a
  // reset that replaces the values, an import or a fill; never on the
  // same-card rebase after a save, which keeps the values as typed.)
  const typedIn = useRef(new Set<string>());
  useEffect(() => {
    if (rulesText === ownText.current) return;
    ownText.current = rulesText;
    typedIn.current.clear();
  }, [rulesText]);
  const tidyOnBlur = (box: string, text: string, write: (next: string) => void) => {
    if (!typedIn.current.has(box)) return;
    typedIn.current.delete(box);
    const next = printTypography(text, "rules");
    if (next !== text) write(next);
  };

  const error = errors.rules_text?.message;
  const badFrom = range !== null && levelNumberOf(fromInput, LEVELER_MAX_LEVEL - 1) === null;
  const badTo = range !== null && levelNumberOf(toInput, LEVELER_MAX_LEVEL - 1) === null;
  const extra = extraLevelLines(rulesText);
  // The ranges as the text holds them (a level it doesn't hold yet: where
  // the editor would write it).
  const ranges = [levelRangeText(first), second.inText ? levelRangeText(second) : `${(first.to ?? first.from) + 1}+`];

  // The text does not fit its bands (owner decision 3a): read from the
  // layout of the card the preview draws — real cut text only.
  const [frameStyle, colorIdentity, cost, rarity, flavorText] = useWatch({
    control,
    name: ["frame_style", "color_identity", "cost", "rarity", "flavor_text"],
  });
  const fitKey = JSON.stringify([frameStyle, colorIdentity, cost, rarity, flavorText, cardType, subtypesText, supertype, rulesText, title, nickname]);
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
        title,
        nickname,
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
            <RulesSymbolToolbar onInsert={boxes.insert} selfReference={selfReferenceFor(cardType, parseSubtypes(subtypesText ?? ""))} />
            {/* A card stored with a literal ~ (TODO 6.2): the switch here too. */}
            <SelfNameLiteralNote texts={[rulesText]} />
            <MarkupLiteralNote texts={[rulesText]} />
            <PipTextEditor
              {...boxes.box("intro", (handle) => {
                rulesTextRef.current = handle;
              })}
              name="leveler_intro"
              value={rows.intro}
              onChange={(next) => {
                typedIn.current.add("intro");
                edit({ part: "intro", text: next });
              }}
              onBlur={() => tidyOnBlur("intro", rows.intro, (next) => edit({ part: "intro", text: next }))}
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
                onClick={() => edit({ part: "intro", text: rows.intro.trim() ? `${levelUpLine()}\n${rows.intro.replace(/^\s+/, "")}` : levelUpLine() })}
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
                    value={fromInput}
                    aria-label="First level's lowest level"
                    aria-invalid={badFrom}
                    aria-describedby={badFrom ? `${groupId}-range` : undefined}
                    onChange={(event) => {
                      const input = event.target.value.replace(/\D/g, "");
                      // (A first level with no end yet — a stored "N+" —
                      // ends where it starts.)
                      setRange(input, toInput !== "" ? toInput : input);
                    }}
                    onBlur={() => {
                      if (badFrom || badTo) setRangeDraft(null);
                    }}
                    className={`${inputClass(badFrom)} h-11 shrink-0 text-center`}
                    style={{ width: "4rem" }}
                  />
                  <span aria-hidden>–</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={toInput}
                    aria-label="First level's highest level"
                    aria-invalid={badTo}
                    aria-describedby={badTo ? `${groupId}-range` : undefined}
                    onChange={(event) => setRange(fromInput, event.target.value.replace(/\D/g, ""))}
                    onBlur={() => {
                      if (badFrom || badTo) setRangeDraft(null);
                    }}
                    className={`${inputClass(badTo)} h-11 shrink-0 text-center`}
                    style={{ width: "4rem" }}
                  />
                </span>
              ) : (
                <span className="whitespace-nowrap text-sm text-foreground" data-testid="leveler-second-range">
                  Level {ranges[1]}
                </span>
              )}
              <label className="flex items-center gap-2 text-sm text-foreground">
                <span>Power</span>
                <input
                  type="text"
                  maxLength={4}
                  value={ptOf(i).power}
                  aria-label={`Level ${ranges[i]} power`}
                  onChange={(event) => setPt(i as 0 | 1, event.target.value, ptOf(i).toughness)}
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
                  value={ptOf(i).toughness}
                  aria-label={`Level ${ranges[i]} toughness`}
                  onChange={(event) => setPt(i as 0 | 1, ptOf(i).power, event.target.value)}
                  className={`${inputClass(false)} h-11 shrink-0 text-center`}
                  style={{ width: "4rem" }}
                  autoComplete="off"
                />
              </label>
            </div>
            <PipTextEditor
              {...boxes.box(`level-${i}`)}
              name={`leveler_level_${i}`}
              value={level.text}
              onChange={(next) => {
                typedIn.current.add(`level${i}`);
                edit({ part: "abilities", level: i as 0 | 1, text: next });
              }}
              onBlur={() => tidyOnBlur(`level${i}`, level.text, (next) => edit({ part: "abilities", level: i as 0 | 1, text: next }))}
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
