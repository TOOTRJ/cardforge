"use client";

// Saga chapter editor — an intro line plus one row per chapter effect, each
// with numeral toggles (real sagas share text across chapters: "I, II —").
// Replaces the raw rules textarea on the Text step for sagas; rows serialize
// into face_content AND a canonical rules_text on save.

import { useRef, useState } from "react";
import {
  useController,
  useFieldArray,
  useFormContext,
  useWatch,
} from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FieldGroup,
  textareaClass,
} from "@/components/creator/field-group";
import {
  PipTextEditor,
  type PipTextEditorHandle,
} from "@/components/creator/pip-text-editor";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { MarkupLiteralNote } from "@/components/creator/markup-literal-note";
import { useRowFocus } from "@/components/creator/use-row-focus";
import { cn } from "@/lib/utils";
import type { FormValues } from "@/lib/creator/form-types";
import { structuredRowsSaveAsText } from "@/lib/creator/structured-rules";
import { keepsStoredMarker, markerText, unreadableMarkerParts } from "@/lib/cards/face-content";
import { listPhrase } from "@/lib/creator/save-needs";
import { SAGA_ROW_NEEDS_NUMBER } from "@/lib/creator/form-schema";
import { isSagaCreatureDress } from "@/lib/creator/card-kinds";
import { normalizeFrameTemplate } from "@/lib/cards/card-display";

const MAX_CHAPTERS = 6; // Long List of the Ents runs I–VI.
// I–VI are offered; VII–X only on a card whose text already has one (no
// print does — the card then saves as plain text, see the note below).
const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"] as const;

export function SagaChaptersEditor() {
  const {
    control,
    setValue,
    trigger,
    formState: { errors },
  } = useFormContext<FormValues>();
  const { fields, append, remove } = useFieldArray({
    control,
    name: "saga_chapters",
  });
  // Live numeral values so the toggles reflect state (fields snapshots lag).
  const rows = useWatch({ control, name: "saga_chapters" }) ?? [];
  // One toolbar for the whole editor: symbols go into the box that last had
  // focus (the intro line until one is clicked).
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const focusRow = useRowFocus(rowsRef);
  const focusedBox = useRef<PipTextEditorHandle | null>(null);
  const introBox = useRef<PipTextEditorHandle | null>(null);
  const insertSymbol = (token: string) =>
    (focusedBox.current ?? introBox.current)?.insertToken(token);
  const intro = useController({ control, name: "saga_intro" });
  // The saga creature's box (TODO 4.5d): its field shows on that frame — and
  // on any other while it holds a value (a card moved off the frame keeps
  // the lines its maker did not touch; the save writes them after the last
  // chapter on every frame), staying once shown there, so clearing it never
  // takes the field from under the cursor (the second part's rule:
  // lib/creator/second-part-fields.ts).
  const template = useWatch({ control, name: "frame_style.template" });
  const sagaCreature = isSagaCreatureDress(normalizeFrameTemplate(template));
  const creature = useController({ control, name: "saga_creature_text" });
  const creatureBox = useRef<PipTextEditorHandle | null>(null);
  const creatureHeld = Boolean((creature.field.value ?? "").trim());
  const [creatureKept, setCreatureKept] = useState(false);
  if (!sagaCreature && creatureHeld && !creatureKept) setCreatureKept(true);
  const showCreature = sagaCreature || creatureHeld || creatureKept;
  // …and its lines follow the last chapter: with none, the save waits
  // (lib/creator/form-schema.ts SAGA_CREATURE_NEEDS_CHAPTER) — said here first.
  const hasChapter = rows.some((row) => row.text.trim() && (row.numerals.length > 0 || keepsStoredMarker(row)));
  const creatureHelper = !sagaCreature
    ? "This frame doesn’t print them — the Saga creature frame does. They stay in the card’s text after the last chapter; clear the field to remove them."
    : !hasChapter
      ? "Add a chapter first: these lines are saved after the last chapter. Printed in the box under the type line — e.g. “Flying”."
      : "Printed in the box under the type line — e.g. “Flying” or “Indestructible”. Optional; flavour text goes in the box too.";
  // A row told to pick a number is asked again when a row's text changes:
  // emptied, it no longer needs one (the message stayed until the next save).
  const recheckNumbers = () => {
    rows.forEach((_, i) => {
      if (errors.saga_chapters?.[i]?.numerals) void trigger(`saga_chapters.${i}.numerals`);
    });
  };
  const highest = Math.min(
    NUMERALS.length,
    Math.max(MAX_CHAPTERS, ...rows.flatMap((r) => r?.numerals ?? [])),
  );
  const numeralsShown = NUMERALS.slice(0, highest);
  const savesAsText = structuredRowsSaveAsText("saga", {
    rules_text: "",
    loyalty_abilities: [],
    saga_intro: "",
    saga_chapters: rows.map((r) => ({ numerals: r?.numerals ?? [], text: r?.text ?? "", marker: r?.marker })),
  });

  return (
    <>
      {/* ONE control under the toolbar: the editor is the field, described
          by the helper or the error — no group around the two (3b.24). */}
      <FieldGroup
        kind="control"
        label="Intro / reminder"
        helper="The line above chapter I — e.g. the lore-counter reminder. Optional."
        error={errors.saga_intro?.message}
      >
        {(aria) => (
          <div className="flex flex-col gap-2">
            <RulesSymbolToolbar onInsert={insertSymbol} selfReference="this Saga" />
            {/* A card stored with a literal ~ (TODO 6.2): the switch here too. */}
            <SelfNameLiteralNote texts={[intro.field.value, ...rows.map((r) => r?.text)]} />
            <MarkupLiteralNote texts={[intro.field.value, ...rows.map((r) => r?.text)]} />
            <PipTextEditor
              ref={(handle) => {
                introBox.current = handle;
                intro.field.ref(handle);
              }}
              name={intro.field.name}
              value={intro.field.value ?? ""}
              onChange={intro.field.onChange}
              onBlur={intro.field.onBlur}
              onFocus={() => {
                focusedBox.current = introBox.current;
              }}
              placeholder="(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)"
              rows={2}
              aria-label="Saga intro / reminder"
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(errors.saga_intro)}
              className={textareaClass(Boolean(errors.saga_intro))}
            />
          </div>
        )}
      </FieldGroup>

      <FieldGroup
        kind="group"
        label="Chapters"
        helper="One row per effect; toggle which chapters trigger it (rows can share, like “I, II —”). Real sagas run II–VI chapters."
      >
        <div ref={rowsRef} className="flex flex-col gap-3">
          {fields.map((row, i) => {
            const numerals: number[] = rows[i]?.numerals ?? [];
            const numeralsError = errors.saga_chapters?.[i]?.numerals?.message;
            const numeralsErrorId = `saga-row-${i}-numerals-error`;
            // The marker this row is stored under, where its numbers alone
            // would not give it back ("II, I", "I, XI"): kept — and saved —
            // while the numbers are still its own.
            const storedMarker = rows[i]?.marker || null;
            const keepsMarker = keepsStoredMarker({ numerals, marker: storedMarker });
            const lostNumerals = storedMarker && !keepsMarker ? unreadableMarkerParts(storedMarker) : [];
            const dropsNumerals = numeralsError !== undefined && numeralsError !== SAGA_ROW_NEEDS_NUMBER && lostNumerals.length > 0;
            const toggle = (n: number) => {
              const next = numerals.includes(n)
                ? numerals.filter((v) => v !== n)
                : [...numerals, n].sort((a, b) => a - b);
              setValue(`saga_chapters.${i}.numerals`, next, {
                shouldDirty: true,
                // A row told to pick a number hears the answer at once.
                shouldValidate: Boolean(numeralsError),
              });
            };
            return (
              <div
                key={row.id}
                data-saga-row
                className="flex flex-col gap-2 rounded-lg border border-border/60 bg-elevated/40 p-3"
              >
                <div
                  role="group"
                  aria-label={`Chapters of row ${i + 1}`}
                  aria-describedby={numeralsError ? numeralsErrorId : undefined}
                  // Where a save blocked by this row's numbers puts the
                  // focus (lib/creator/focus-field.ts): the group itself —
                  // its name and the message that describes it.
                  data-field-anchor={`saga_chapters.${i}.numerals`}
                  tabIndex={-1}
                  className="flex flex-wrap items-center gap-1.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
                >
                  {numeralsShown.map((roman, idx) => {
                    const n = idx + 1;
                    const active = numerals.includes(n);
                    return (
                      <button
                        key={roman}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Chapter ${roman} for row ${i + 1}`}
                        onClick={() => toggle(n)}
                        className={cn(
                          "flex h-7 min-w-8 items-center justify-center rounded-md border px-1 text-xs font-semibold transition-colors",
                          active
                            ? "border-primary bg-primary/15 text-primary-bright"
                            : numeralsError
                              ? "border-danger bg-elevated text-subtle hover:text-foreground"
                              : "border-border bg-elevated text-subtle hover:border-border-strong hover:text-foreground",
                        )}
                      >
                        {roman}
                      </button>
                    );
                  })}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    aria-label={`Remove chapter row ${i + 1}`}
                    data-row-remove
                    onClick={() => {
                      remove(i);
                      // The button leaves with its row: keep the focus in
                      // the editor (the next row's, the one before, or Add).
                      focusRow(i);
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
                {storedMarker && keepsMarker ? (
                  <span className="text-[11px] leading-5 text-subtle" data-testid={`saga-row-${i}-stored-marker`}>
                    Stored as “{markerText(storedMarker)}” — kept as it is while this row’s chapters stay as
                    they are.
                  </span>
                ) : null}
                {numeralsError ? (
                  <span id={numeralsErrorId} role="alert" className="text-xs text-danger">
                    {numeralsError}
                  </span>
                ) : null}
                {dropsNumerals ? (
                  // The other answer to that message, by name: the numbers
                  // picked become the row's. (Outside the alert: a control
                  // is not part of what it announces.)
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={(event) => {
                      // (This button goes with the message: the focus moves
                      // to the row's chapters first, never left on nothing.)
                      event.currentTarget
                        .closest("[data-saga-row]")
                        ?.querySelector<HTMLElement>("[data-field-anchor]")
                        ?.focus();
                      setValue(`saga_chapters.${i}.marker`, undefined, { shouldDirty: true });
                      // The message is the numbers': ask them again.
                      void trigger(`saga_chapters.${i}.numerals`);
                    }}
                  >
                    Drop {listPhrase(lostNumerals)}
                  </Button>
                ) : null}
                <SagaRowText
                  index={i}
                  hasError={Boolean(errors.saga_chapters?.[i]?.text)}
                  onTextChange={recheckNumbers}
                  onFocus={(handle) => {
                    focusedBox.current = handle;
                  }}
                />
                {errors.saga_chapters?.[i]?.text?.message ? (
                  <span role="alert" className="text-xs text-danger">
                    {errors.saga_chapters[i]?.text?.message}
                  </span>
                ) : null}
              </div>
            );
          })}
          {savesAsText ? (
            <span className="text-[11px] leading-5 text-subtle" data-testid="rows-save-as-text">
              More than six rows, or a chapter past VI: this card saves its chapters as lines of
              text, one row a line. It prints the same.
            </span>
          ) : null}
          {fields.length < MAX_CHAPTERS ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              data-row-add
              onClick={() => {
                // Default the new row to the next unused chapter number.
                const used = new Set(rows.flatMap((r) => r?.numerals ?? []));
                const next =
                  [1, 2, 3, 4, 5, 6].find((n) => !used.has(n)) ??
                  Math.min(fields.length + 1, 6);
                append({ numerals: [next], text: "" });
              }}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Add chapter
            </Button>
          ) : null}
        </div>
      </FieldGroup>

      {/* The saga creature's second box (TODO 4.5d): the creature's own
          abilities, printed under the raised type bar — saved after the
          last chapter in the rules text. On that frame, or holding a value. */}
      {showCreature ? (
        <FieldGroup
          kind="control"
          label="Creature abilities"
          helper={creatureHelper}
          error={errors.saga_creature_text?.message}
        >
          {(aria) => (
            <PipTextEditor
              ref={(handle) => {
                creatureBox.current = handle;
                creature.field.ref(handle);
              }}
              name={creature.field.name}
              value={creature.field.value ?? ""}
              onChange={creature.field.onChange}
              onBlur={creature.field.onBlur}
              onFocus={() => {
                focusedBox.current = creatureBox.current;
              }}
              placeholder="Flying"
              rows={2}
              aria-label="Creature abilities"
              aria-describedby={aria["aria-describedby"]}
              aria-invalid={Boolean(errors.saga_creature_text)}
              className={textareaClass(Boolean(errors.saga_creature_text))}
            />
          )}
        </FieldGroup>
      ) : null}
    </>
  );
}

function SagaRowText({
  index,
  hasError,
  onTextChange,
  onFocus,
}: {
  index: number;
  hasError: boolean;
  /** After the row's text changed in the form. */
  onTextChange: () => void;
  onFocus: (handle: PipTextEditorHandle | null) => void;
}) {
  const { control } = useFormContext<FormValues>();
  const { field } = useController({
    control,
    name: `saga_chapters.${index}.text`,
  });
  const handleRef = useRef<PipTextEditorHandle | null>(null);
  return (
    <PipTextEditor
      ref={(handle) => {
        handleRef.current = handle;
        field.ref(handle);
      }}
      name={field.name}
      value={field.value ?? ""}
      onChange={(next) => {
        field.onChange(next);
        onTextChange();
      }}
      onBlur={field.onBlur}
      onFocus={() => onFocus(handleRef.current)}
      placeholder={
        index === 0
          ? "Create a 2/2 white Knight creature token with vigilance."
          : "Knights you control get +2/+1 until end of turn."
      }
      rows={2}
      aria-label={`Chapter row ${index + 1} effect`}
      aria-invalid={hasError}
      className={textareaClass(hasError)}
    />
  );
}
