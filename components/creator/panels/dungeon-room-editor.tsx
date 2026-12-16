"use client";

// The dungeon's room editor (TODO 4.86, PR 2) — the Text step's rules field
// for a card on the dungeon frame: its levels top to bottom, each a group of
// rooms, each room a name, what happens when you enter it and the rooms it
// leads to (checkboxes; one the map can't draw is OFF with its reason).
//
// It is a VIEW of the form's ONE `rules_text` (lib/creator/dungeon-rooms.ts),
// as the station tier editor is of a station's: the rooms are read from the
// text and every change is written back into it — nothing beside it can
// disagree, nothing is written by opening a card, and every other way the
// text arrives (an import, the plain box below, a frame change away and
// back) shows up as rooms by itself. The doc the maker is editing (a `draft`)
// is kept for exactly as long as the text is still the one it wrote. The map
// (levels, doors, every rule) is lib/cards/dungeon.ts's — never a second
// reading here. The text itself stays one fold away ("Edit the rooms as
// text"): what the editor can't show as a room (a line with no room in it)
// is kept, and edited there.

import { useCallback, useId, useMemo, useRef, useState } from "react";
import { useController, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RulesSymbolToolbar } from "@/components/creator/rules-symbol-toolbar";
import { SelfNameLiteralNote } from "@/components/creator/self-name-literal-note";
import { MarkupLiteralNote } from "@/components/creator/markup-literal-note";
import { PipTextEditor, type PipTextEditorHandle } from "@/components/creator/pip-text-editor";
import { useFocusedBox } from "@/components/creator/use-focused-box";
import { useRowFocus } from "@/components/creator/use-row-focus";
import { FieldGroup, MoreOptions, inputClass, joinIds, textareaClass } from "@/components/creator/field-group";
import { DUNGEON_NOTES_ID, DungeonNotesLines } from "@/components/creator/panels/dungeon-notes-lines";
import { selfReferenceFor } from "@/lib/cards/self-name";
import { DUNGEON } from "@/lib/cards/dungeon";
import { parseSubtypes } from "@/lib/creator/card-fields";
import { DUNGEON_RULES_HELP, DUNGEON_RULES_PLACEHOLDER } from "@/lib/creator/dungeon-notes";
import type { FormValues } from "@/lib/creator/form-types";
import {
  DUNGEON_EDITOR_ANCHOR,
  DUNGEON_TEXT_ANCHOR,
  addDungeonLevel,
  addDungeonRoom,
  canRemoveDungeonLevel,
  canRemoveDungeonRoom,
  composeDungeonText,
  dungeonDocOf,
  dungeonEditorView,
  dungeonErrorField,
  dungeonLevelAnchor,
  dungeonLinkChoices,
  dungeonRoomAnchor,
  dungeonRoomEffectNote,
  dungeonRoomNameNote,
  removeDungeonLevel,
  removeDungeonNameLink,
  removeDungeonRoom,
  renameDungeonRoom,
  setDungeonLink,
  setDungeonRoomEffect,
  tidyDungeonRoom,
  type DungeonEditorDoc,
  type DungeonLevelView,
  type DungeonLinkChoice,
  type DungeonRoomView,
} from "@/lib/creator/dungeon-rooms";

export const DUNGEON_ROOMS_HELP =
  "Levels from the top: the start is alone on the first, the end on the last. Each room says what happens when you enter it and ticks the rooms it leads to — one level down, or two (the room then stretches past the level between). Click a symbol to drop it in the box you were last in.";
export const DUNGEON_UNREACHED_HELP =
  "No room leads to these yet: tick one under a room above, or remove it.";
export const DUNGEON_TEXT_SUMMARY = "Edit the rooms as text";
const END_LEADS_NOWHERE = "The end leads nowhere: reaching it completes the dungeon.";
const NOTHING_BELOW = "No room below to lead to yet — add a level.";

const CAPTION_CLASS = "text-xs font-semibold uppercase tracking-wider text-subtle";

type DungeonRoomEditorProps = {
  rulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  /** Symbol insertion into the rules text at the caret (orchestrator-owned):
   *  the plain text box's, when no room box has had the focus. */
  onInsertSymbol: (token: string) => void;
  /** The rules text the card OPENED with — an edit's stored text, null on
   *  a new card: a room whose line is one of its lines is left alone on
   *  blur (station-editor.tsx's rule). */
  openedRulesText: string | null;
};

export function DungeonRoomEditor({ rulesTextRef, onInsertSymbol, openedRulesText }: DungeonRoomEditorProps) {
  const { control, setValue } = useFormContext<FormValues>();
  const { field, fieldState } = useController({ control, name: "rules_text" });
  const rulesText = field.value ?? "";
  const [cardType, subtypesText] = useWatch({ control, name: ["card_type", "subtypes_text"] });
  const id = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const focusRow = useRowFocus(rootRef);

  // The toolbar acts on the box the maker was last in — before any, the
  // start room's "When you enter".
  const startEffect = useRef<PipTextEditorHandle | null>(null);
  const fallback = useCallback(
    (token: string) => {
      if (startEffect.current) startEffect.current.insertToken(token);
      else onInsertSymbol(token);
    },
    [onInsertSymbol],
  );
  const boxes = useFocusedBox(fallback);

  // The maker's doc, shown instead of the text's own reading for as long as
  // the text is still the one it wrote (keys, a name being typed, a room
  // not written yet).
  const [draft, setDraft] = useState<DungeonEditorDoc | null>(null);
  const doc = useMemo(() => (draft && composeDungeonText(draft) === rulesText ? draft : dungeonDocOf(rulesText)), [draft, rulesText]);
  const view = useMemo(() => dungeonEditorView(doc), [doc]);
  const choicesOf = useMemo(() => new Map(doc.rooms.map((room) => [room.key, dungeonLinkChoices(doc, view, room.key)])), [doc, view]);
  const lastAdded = useRef<string | null>(null);

  const error = fieldState.error?.message ?? null;
  const errorAt = useMemo(() => dungeonErrorField(rulesText, error), [rulesText, error]);
  const errorFor = (anchor: string | undefined) => (error && anchor && anchor === errorAt ? error : undefined);

  const write = (next: DungeonEditorDoc) => {
    setDraft(next);
    setValue("rules_text", composeDungeonText(next), { shouldDirty: true, shouldValidate: Boolean(error) });
  };
  const tidy = (key: string) => {
    const next = tidyDungeonRoom(doc, key, openedRulesText);
    if (next !== doc) write(next);
  };
  /** The remove buttons in the editor, in the page's order (useRowFocus). */
  const removes = () => Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-row-remove]") ?? []);

  const selfReference = selfReferenceFor(cardType, parseSubtypes(subtypesText ?? ""));
  // A new dungeon's empty text: its start takes the anchor of the first room
  // (the "add a room" problem's).
  const empty = !rulesText.trim();
  const levelAdd = addDungeonLevel(doc);
  const oneRoom = doc.rooms.length <= 1;

  const renderRoom = (at: DungeonRoomView) => {
    const room = doc.rooms[at.index]!;
    const rid = `${id}-room-${room.key}`;
    const anchorIndex = at.textIndex ?? (at.start && empty ? 0 : null);
    const anchor = (part?: "name" | "effect" | "links") => (anchorIndex === null ? undefined : dungeonRoomAnchor(anchorIndex, part));
    const roomError = errorFor(anchor());
    const nameError = errorFor(anchor("name"));
    const effectError = errorFor(anchor("effect"));
    const linksError = errorFor(anchor("links"));
    const nameNote = dungeonRoomNameNote(room.name);
    const effectNote = dungeonRoomEffectNote(room.effect, room.links.length > 0);
    const choices = choicesOf.get(room.key) ?? [];
    const role = at.start && at.end ? "the start and the end" : at.start ? "the start" : at.end ? "the end" : null;
    const removable = canRemoveDungeonRoom(view, room.key);
    const linksHelp = at.end && choices.length === 0 ? END_LEADS_NOWHERE : choices.length === 0 ? NOTHING_BELOW : null;
    const toggle = (choice: DungeonLinkChoice, on: boolean) => {
      if (choice.to === null) write(removeDungeonNameLink(doc, room.key, choice.label));
      else write(setDungeonLink(doc, room.key, choice.to, on));
    };
    return (
      <fieldset
        key={room.key}
        data-testid="dungeon-room"
        data-field-anchor={anchor()}
        tabIndex={anchor() ? -1 : undefined}
        aria-describedby={roomError ? `${rid}-error` : undefined}
        className="flex min-w-0 flex-col gap-3 rounded-md border border-border/70 bg-background/40 p-3"
      >
        <legend className="px-1 text-sm font-semibold text-foreground">{`Room ${at.number}${role ? `, ${role}` : ""}`}</legend>
        {roomError ? (
          <p id={`${rid}-error`} className="text-xs text-danger">
            {roomError}
          </p>
        ) : null}
        <div className="flex flex-col gap-1">
          <FieldGroup label="Name" error={nameError}>
            {(aria) => (
              <input
                type="text"
                {...aria}
                aria-describedby={joinIds(aria["aria-describedby"], nameNote ? `${rid}-name-note` : null)}
                data-field-anchor={anchor("name")}
                value={room.name}
                placeholder={at.start ? "Flooded Stair" : at.end ? "The Silent Index" : "Reading Room"}
                ref={(node) => {
                  if (node && lastAdded.current === room.key) {
                    lastAdded.current = null;
                    node.focus();
                    node.select();
                  }
                }}
                onChange={(event) => write(renameDungeonRoom(doc, room.key, event.target.value))}
                onBlur={() => tidy(room.key)}
                className={inputClass(Boolean(nameError))}
              />
            )}
          </FieldGroup>
          {nameNote ? (
            <p id={`${rid}-name-note`} className="text-xs text-muted">
              {nameNote}
            </p>
          ) : null}
        </div>
        <FieldGroup kind="control" label="When you enter" error={effectError}>
          {(aria) => (
            <div className="flex flex-col gap-1">
              <PipTextEditor
                {...boxes.box(room.key, at.start ? (handle) => (startEffect.current = handle) : undefined)}
                singleLine
                name="dungeon_room_effect"
                fieldAnchor={anchor("effect")}
                value={room.effect}
                onChange={(next) => write(setDungeonRoomEffect(doc, room.key, next))}
                onBlur={() => tidy(room.key)}
                aria-label="When you enter"
                aria-describedby={joinIds(aria["aria-describedby"], effectNote ? `${rid}-effect-note` : null)}
                aria-invalid={Boolean(effectError)}
                placeholder={at.end ? "Draw two cards." : "Scry 1."}
                rows={2}
                className={textareaClass(Boolean(effectError))}
              />
              {effectNote ? (
                <p id={`${rid}-effect-note`} className="text-xs text-muted">
                  {effectNote}
                </p>
              ) : null}
            </div>
          )}
        </FieldGroup>
        {/* The room's ways out: a SET of controls with names of their own —
            the group named "Leads to" (FieldGroup's group shape, with the
            anchor a blocked save focuses). */}
        <div
          role="group"
          aria-labelledby={`${rid}-leads`}
          aria-describedby={linksError ? `${rid}-leads-error` : linksHelp ? `${rid}-leads-help` : undefined}
          data-field-anchor={anchor("links")}
          tabIndex={anchor("links") ? -1 : undefined}
          data-testid="dungeon-room-links"
          className="flex flex-col gap-1.5"
        >
          <span id={`${rid}-leads`} className={CAPTION_CLASS}>
            Leads to
          </span>
          {choices.map((choice, i) => {
            const cid = `${rid}-to-${i}`;
            const off = !choice.ticked && choice.reason !== null;
            const where = choice.place === "skip" ? "skips a level" : choice.place === "unreached" ? "not reached yet" : null;
            return (
              <div key={choice.to ?? `name-${choice.label}`} className="flex flex-col gap-0.5">
                <label className={`flex min-h-11 items-center gap-2 text-sm ${off ? "cursor-not-allowed text-subtle" : "text-foreground"}`}>
                  {/* OFF: aria-disabled, never disabled (reachable, its
                      reason in its name) — and no handler at all: React puts
                      a controlled box back as it was. */}
                  <input
                    type="checkbox"
                    checked={choice.ticked}
                    {...(off ? { "aria-disabled": true, readOnly: true } : { onChange: (event: React.ChangeEvent<HTMLInputElement>) => toggle(choice, event.target.checked) })}
                    aria-describedby={choice.problem ? `${cid}-problem` : undefined}
                    aria-invalid={choice.problem ? true : undefined}
                    className="h-4 w-4 shrink-0 accent-[var(--color-primary)]"
                  />
                  {/* One text: the name a screen reader hears is what is drawn. */}
                  <span>{`${choice.label}${where ? ` · ${where}` : ""}${off ? ` — ${choice.reason}` : ""}`}</span>
                </label>
                {choice.problem ? (
                  <p id={`${cid}-problem`} className="pl-6 text-xs text-danger">
                    {choice.problem}
                  </p>
                ) : null}
              </div>
            );
          })}
          {linksError ? (
            <span id={`${rid}-leads-error`} className="text-xs text-danger">
              {linksError}
            </span>
          ) : linksHelp ? (
            <span id={`${rid}-leads-help`} className="text-xs text-muted">
              {linksHelp}
            </span>
          ) : null}
        </div>
        {removable ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 self-start"
            data-row-remove
            aria-label={`Remove ${at.label}`}
            onClick={(event) => {
              const index = removes().indexOf(event.currentTarget);
              write(removeDungeonRoom(doc, room.key));
              focusRow(index);
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            Remove room
          </Button>
        ) : null}
      </fieldset>
    );
  };

  const renderLevel = (level: DungeonLevelView) => {
    const lid = `${id}-level-${level.level}`;
    const n = level.level + 1;
    const anchor = dungeonLevelAnchor(level.level);
    const levelError = errorFor(anchor);
    const middle = !level.start && !level.end;
    const add = middle ? addDungeonRoom(doc, level.level) : null;
    const passing = level.passing.map((room) => `“${room.label}”`);
    return (
      <div
        key={level.level}
        role="group"
        aria-labelledby={`${lid}-label`}
        aria-describedby={joinIds(`${lid}-desc`, levelError ? `${lid}-error` : null)}
        data-field-anchor={anchor}
        tabIndex={-1}
        data-testid="dungeon-level"
        className="flex flex-col gap-3 rounded-lg border border-border bg-surface/40 p-3"
      >
        <div className="flex flex-col gap-0.5">
          <span id={`${lid}-label`} className="text-sm font-semibold text-foreground">
            Level {n}
            {level.start && level.end ? " — start and end" : level.start ? " — start" : level.end ? " — end" : ""}
          </span>
          <span id={`${lid}-desc`} className="text-xs text-muted">
            {level.rooms.length} of {DUNGEON.maxRoomsPerLevel} rooms
            {passing.length > 0 ? `. ${passing.join(", ")} ${passing.length === 1 ? "stretches" : "stretch"} down through this level.` : ""}
          </span>
          {levelError ? (
            <span id={`${lid}-error`} className="text-xs text-danger">
              {levelError}
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">{level.rooms.map(renderRoom)}</div>
        {middle ? (
          <div className="flex flex-wrap gap-2">
            {add && "reason" in add ? (
              <Button type="button" variant="outline" size="sm" aria-disabled className="cursor-not-allowed opacity-55">
                <Plus className="h-4 w-4" aria-hidden />
                {`Add a room to level ${n} — ${add.reason}`}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const added = addDungeonRoom(doc, level.level);
                  if (!("doc" in added)) return;
                  lastAdded.current = added.key;
                  write(added.doc);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add a room to level {n}
              </Button>
            )}
            {canRemoveDungeonLevel(view, level.level) ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-row-remove
                onClick={(event) => {
                  const group = event.currentTarget.closest("[role='group']");
                  const index = removes().findIndex((el) => group?.contains(el));
                  write(removeDungeonLevel(doc, level.level));
                  focusRow(index);
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                Remove level {n}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  const editorError = errorFor(DUNGEON_EDITOR_ANCHOR);
  const textError = errorFor(DUNGEON_TEXT_ANCHOR);

  return (
    <div ref={rootRef} className="@container flex flex-col gap-4" data-testid="dungeon-rooms">
      <div
        role="group"
        aria-labelledby={`${id}-label`}
        aria-describedby={joinIds(`${id}-help`, editorError ? `${id}-error` : null)}
        data-field-anchor={DUNGEON_EDITOR_ANCHOR}
        tabIndex={-1}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <span id={`${id}-label`} className={CAPTION_CLASS}>
            Rooms
          </span>
          <span id={`${id}-help`} className="text-xs text-muted">
            {DUNGEON_ROOMS_HELP}
          </span>
          {editorError ? (
            <span id={`${id}-error`} className="text-xs text-danger">
              {editorError}
            </span>
          ) : null}
        </div>
        <RulesSymbolToolbar onInsert={boxes.insert} selfReference={selfReference} />
        {/* A card stored with a literal ~ or markup (TODO 6.2): the switch here too. */}
        <SelfNameLiteralNote texts={[rulesText]} />
        <MarkupLiteralNote texts={[rulesText]} />
        {view.levels.map(renderLevel)}
        {view.unreached.length > 0 ? (
          <div
            role="group"
            aria-labelledby={`${id}-unreached`}
            aria-describedby={`${id}-unreached-help`}
            data-testid="dungeon-unreached"
            className="flex flex-col gap-3 rounded-lg border border-dashed border-border bg-surface/20 p-3"
          >
            <div className="flex flex-col gap-0.5">
              <span id={`${id}-unreached`} className="text-sm font-semibold text-foreground">
                Not reached yet
              </span>
              <span id={`${id}-unreached-help`} className="text-xs text-muted">
                {DUNGEON_UNREACHED_HELP}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">{view.unreached.map(renderRoom)}</div>
          </div>
        ) : null}
        {"reason" in levelAdd ? (
          <Button type="button" variant="outline" size="sm" data-row-add aria-disabled className="cursor-not-allowed self-start opacity-55">
            <Plus className="h-4 w-4" aria-hidden />
            {`${oneRoom ? "Add a level below" : "Add a level above the end"} — ${levelAdd.reason}`}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            data-row-add
            onClick={() => {
              const added = addDungeonLevel(doc);
              if (!("doc" in added)) return;
              lastAdded.current = added.key;
              write(added.doc);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden />
            {oneRoom ? "Add a level below" : "Add a level above the end"}
          </Button>
        )}
      </div>

      {/* What keeps the map from being saved — or that it is ready. Notes,
          never alerts: a blocked save says the first one where it is fixed. */}
      <DungeonNotesLines ready />

      {/* The text itself, one fold away: what the editor can't show as a
          room is kept and edited here (the station's top band keeps any
          text the same way). */}
      <MoreOptions summary={DUNGEON_TEXT_SUMMARY} openWhen={Boolean(textError)}>
        <FieldGroup kind="control" label="Rules text" error={textError} helper={DUNGEON_RULES_HELP}>
          {(aria) => (
            <PipTextEditor
              {...boxes.box("text", (handle) => {
                rulesTextRef.current = handle;
              })}
              name={field.name}
              fieldAnchor={DUNGEON_TEXT_ANCHOR}
              value={rulesText}
              onChange={field.onChange}
              onBlur={field.onBlur}
              aria-label="Rules text"
              aria-describedby={joinIds(aria["aria-describedby"], DUNGEON_NOTES_ID)}
              aria-invalid={Boolean(textError)}
              placeholder={DUNGEON_RULES_PLACEHOLDER}
              rows={6}
              className={textareaClass(Boolean(textError))}
            />
          )}
        </FieldGroup>
      </MoreOptions>
    </div>
  );
}
