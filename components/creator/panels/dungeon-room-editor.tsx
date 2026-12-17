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
//
// Above the levels, the ENTRY LINE (PR 4, owner decision Q11): the words a
// dungeon may print between its name and its map (Undercity's "You can't
// enter this dungeon unless you …") — the text's first line, one box of the
// same one text; emptied, it is gone.

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
  DUNGEON_ENTRY_ANCHOR,
  DUNGEON_TEXT_ANCHOR,
  activeDungeonDraft,
  addDungeonLevel,
  addDungeonRoom,
  canRemoveDungeonLevel,
  canRemoveDungeonRoom,
  commitDungeonEntry,
  commitDungeonRoom,
  composeDungeonText,
  createDungeonDraftStore,
  dungeonDocOf,
  dungeonEditorView,
  dungeonErrorField,
  dungeonLevelAnchor,
  dungeonLinkChoices,
  dungeonNameGaps,
  dungeonRemovalNote,
  dungeonRoomAnchor,
  dungeonRoomEffectNote,
  dungeonRoomNameNote,
  isUnwrittenRoom,
  removeDungeonLevel,
  removeDungeonNameLink,
  removeDungeonRoom,
  renameDungeonRoom,
  setDungeonEntry,
  setDungeonLink,
  setDungeonRoomEffect,
  type DungeonDraftStore,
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
export const DUNGEON_ENTRY_HELP =
  "Optional: words printed between the name and the map, before the first room — as Undercity’s “You can’t enter this dungeon unless you ‘venture into Undercity.’” Leave it empty for none.";
const END_LEADS_NOWHERE = "The end leads nowhere: reaching it completes the dungeon.";
const NOTHING_BELOW = "No room below to lead to yet — add a level.";

const CAPTION_CLASS = "text-xs font-semibold uppercase tracking-wider text-subtle";

// Where the focus goes when a change re-draws the control that has it. A
// room is drawn in its level (or under "Not reached yet"), so a change that
// moves it to another level draws its boxes anew there — and a ticked box
// the maker unticks may go with its link (a link to no room, one the map
// can't draw). Every control the focus can be in carries a FOCUS ID: what
// the change was made from is held (useHeldFocus) and, if its control is
// gone, the focus goes to the control with the same id, else — an unticked
// box gone for good — to the next box of the room's "Leads to", else the
// one before, else the room's name (CLAUDE.md: a control that removes
// itself hands the focus on). Never while the focus is somewhere else.
const FOCUS_ID = "data-dungeon-focus";
const LINKS_OF = "data-dungeon-links";

type HeldFocus = {
  /** The control the focus was in (or was going to), and its focus id. */
  node: Element | null;
  id: string | null;
  /** A name box's selection, put back with it. */
  caret: readonly [number, number] | null;
  /** An unticked box: the room and its place among the room's boxes. */
  fallback: { room: string; index: number } | null;
};

const byAttr = (root: HTMLElement, attr: string, value: string) =>
  Array.from(root.querySelectorAll<HTMLElement>(`[${attr}]`)).find((el) => el.getAttribute(attr) === value) ?? null;

function useHeldFocus(rootRef: React.RefObject<HTMLDivElement | null>) {
  const held = useRef<HeldFocus | null>(null);
  const hold = (target: EventTarget | null | undefined, fallback: HeldFocus["fallback"] = null) => {
    const root = rootRef.current;
    const node = target instanceof Element && root?.contains(target) ? target : null;
    const id = node?.closest(`[${FOCUS_ID}]`)?.getAttribute(FOCUS_ID) ?? null;
    const caret =
      node instanceof HTMLInputElement && node.type === "text" && node.selectionStart !== null
        ? ([node.selectionStart, node.selectionEnd ?? node.selectionStart] as const)
        : null;
    held.current = id || fallback ? { node, id, caret, fallback } : null;
  };
  // Every render: a held focus is settled at once (layout: before paint).
  useLayoutEffect(() => {
    const want = held.current;
    const root = rootRef.current;
    held.current = null;
    if (!want || !root) return;
    const active = document.activeElement;
    // Someone has the focus — or the control is still there (the focus is
    // on its way to it): nothing to do.
    if (active && active !== document.body && active.isConnected) return;
    if (want.node?.isConnected) return;
    let target = want.id ? byAttr(root, FOCUS_ID, want.id) : null;
    let caret = want.caret;
    if (!target && want.fallback) {
      const group = byAttr(root, LINKS_OF, want.fallback.room);
      const boxes = Array.from(group?.querySelectorAll<HTMLElement>("input[type='checkbox']") ?? []);
      const i = want.fallback.index;
      target = boxes[i] ?? boxes[i - 1] ?? byAttr(root, FOCUS_ID, `${want.fallback.room}:name`);
      caret = null;
    }
    if (!target) return;
    const control = target.matches("input, [contenteditable='true']")
      ? target
      : target.querySelector<HTMLElement>("[contenteditable='true'], [role='textbox'], input");
    control?.focus();
    if (caret && control instanceof HTMLInputElement) control.setSelectionRange(caret[0], caret[1]);
  });
  return hold;
}

type DungeonRoomEditorProps = {
  rulesTextRef: React.MutableRefObject<PipTextEditorHandle | null>;
  /** Symbol insertion into the rules text at the caret (orchestrator-owned):
   *  the plain text box's, when no room box has had the focus. */
  onInsertSymbol: (token: string) => void;
  /** The rules text the card OPENED with — an edit's stored text, null on
   *  a new card: a room's name or effect it holds is left alone on blur,
   *  box by box (station-editor.tsx's rule; the server's too). */
  openedRulesText: string | null;
  /** The doc the maker is editing, held by the creator form: its save reads
   *  the name boxes (a box emptied or another room's waits), and a visit to
   *  another step keeps what they show. A bare editor holds its own. */
  draftStore?: DungeonDraftStore;
};

export function DungeonRoomEditor({ rulesTextRef, onInsertSymbol, openedRulesText, draftStore }: DungeonRoomEditorProps) {
  const { control, setValue } = useFormContext<FormValues>();
  const { field, fieldState } = useController({ control, name: "rules_text" });
  const rulesText = field.value ?? "";
  const [cardType, subtypesText] = useWatch({ control, name: ["card_type", "subtypes_text"] });
  const id = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const focusRow = useRowFocus(rootRef);
  const holdFocus = useHeldFocus(rootRef);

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
  // the text is still the one it wrote (keys, a name being typed or
  // emptied, a room not written yet) — the form's (its save reads it).
  const [ownStore] = useState(createDungeonDraftStore);
  const store = draftStore ?? ownStore;
  const stored = useSyncExternalStore(store.subscribe, store.get, store.get);
  const draft = useMemo(() => activeDungeonDraft(stored, rulesText), [stored, rulesText]);
  const doc = useMemo(() => draft ?? dungeonDocOf(rulesText), [draft, rulesText]);
  const view = useMemo(() => dungeonEditorView(doc), [doc]);
  // The name boxes that say other than the card: a note under each (and the
  // first is what a save waits for — its error, then).
  const gaps = useMemo(() => new Map(dungeonNameGaps(doc, view).map((gap) => [gap.key, gap.message])), [doc, view]);
  const choicesOf = useMemo(() => new Map(doc.rooms.map((room) => [room.key, dungeonLinkChoices(doc, view, room.key)])), [doc, view]);
  const lastAdded = useRef<string | null>(null);

  // What the last removal re-wired (dungeonRemovalNote), with the doc it
  // made: said while the rooms are still that doc — the next change of any
  // kind (an edit, a tick, an add, a removal, the plain text) ends it.
  const [rewired, setRewired] = useState<{ note: string; doc: DungeonEditorDoc } | null>(null);
  const rewiredNote = rewired && draft === rewired.doc ? rewired.note : null;

  const error = fieldState.error?.message ?? null;
  const errorAt = useMemo(() => dungeonErrorField(rulesText, error, draft), [rulesText, error, draft]);
  const errorFor = (anchor: string | undefined) => (error && anchor && anchor === errorAt ? error : undefined);

  /** A change written into the text. `focusFrom`: the control the focus
   *  is in, or on its way to (a blur's) — kept through the re-draw. */
  const write = (
    next: DungeonEditorDoc,
    focusFrom: EventTarget | null = document.activeElement,
    fallback: HeldFocus["fallback"] = null,
  ) => {
    holdFocus(focusFrom, fallback);
    setRewired(null);
    // (The form's doc first: the validation the text's write sets off reads
    // the name boxes.)
    store.set(next);
    setValue("rules_text", composeDungeonText(next), { shouldDirty: true, shouldValidate: Boolean(error) });
  };
  /** The maker leaves a room's box: its words in print's typography, and a
   *  link to a name no room had becomes the room's that now has it
   *  (commitDungeonRoom) — the room may move to its level as it does. */
  const commit = (key: string, focusTo: EventTarget | null) => {
    const next = commitDungeonRoom(doc, key, openedRulesText);
    if (next !== doc) write(next, focusTo);
  };
  /** The maker leaves the entry line's box: its words in print's
   *  typography (commitDungeonEntry). */
  const commitEntry = (focusTo: EventTarget | null) => {
    const next = commitDungeonEntry(doc, openedRulesText);
    if (next !== doc) write(next, focusTo);
  };
  /** The remove buttons in the editor, in the page's order (useRowFocus). */
  const removes = () => Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-row-remove]") ?? []);
  /** A room or a level removed (`what`: what the note calls it): the text
   *  written, and what the removal re-wired said — a status beside the
   *  checks, never an alert; the focus is the remove button's hand-off. */
  const remove = (next: DungeonEditorDoc, what: string) => {
    write(next);
    const note = dungeonRemovalNote(what, doc, next);
    if (note) setRewired({ note, doc: next });
  };

  const selfReference = selfReferenceFor(cardType, parseSubtypes(subtypesText ?? ""));
  // A new dungeon with no room written yet (its text empty, or the entry
  // line alone): its start takes the anchor of the first room (the "add a
  // room" problem's, and the entry line's "name the start room").
  const empty = doc.rooms.every(isUnwrittenRoom);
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
    // (A box the save is waiting for says it as its error: no note then.)
    const keptNote = nameError ? null : (gaps.get(room.key) ?? null);
    const effectNote = dungeonRoomEffectNote(room.effect, room.links.length > 0);
    const choices = choicesOf.get(room.key) ?? [];
    const role = at.start && at.end ? "the start and the end" : at.start ? "the start" : at.end ? "the end" : null;
    const removable = canRemoveDungeonRoom(view, room.key);
    const linksHelp = at.end && choices.length === 0 ? END_LEADS_NOWHERE : choices.length === 0 ? NOTHING_BELOW : null;
    const toggle = (choice: DungeonLinkChoice, input: HTMLInputElement) => {
      // A box unticked may go with its link: the focus goes on to the next
      // box (useHeldFocus) — only if the box had it.
      const boxes = Array.from(input.closest(`[${LINKS_OF}]`)?.querySelectorAll("input[type='checkbox']") ?? []);
      const fallback = document.activeElement === input ? { room: room.key, index: boxes.indexOf(input) } : null;
      if (choice.to === null) write(removeDungeonNameLink(doc, room.key, choice.label), document.activeElement, fallback);
      else write(setDungeonLink(doc, room.key, choice.to, input.checked), document.activeElement, fallback);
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
                aria-describedby={joinIds(aria["aria-describedby"], nameNote ? `${rid}-name-note` : null, keptNote ? `${rid}-name-kept` : null)}
                data-field-anchor={anchor("name")}
                {...{ [FOCUS_ID]: `${room.key}:name` }}
                value={room.name}
                placeholder={at.start ? "Flooded Stair" : at.end ? "The Silent Index" : "Reading Room"}
                ref={(node) => {
                  if (node && lastAdded.current === room.key) {
                    lastAdded.current = null;
                    node.focus();
                    node.select();
                  }
                }}
                onChange={(event) => write(renameDungeonRoom(doc, room.key, event.target.value), event.target)}
                onBlur={(event) => commit(room.key, event.relatedTarget)}
                className={inputClass(Boolean(nameError))}
              />
            )}
          </FieldGroup>
          {nameNote ? (
            <p id={`${rid}-name-note`} className="text-xs text-muted">
              {nameNote}
            </p>
          ) : null}
          {keptNote ? (
            <p id={`${rid}-name-kept`} className="text-xs text-muted">
              {keptNote}
            </p>
          ) : null}
        </div>
        <FieldGroup kind="control" label="When you enter" error={effectError}>
          {(aria) => (
            <div
              className="flex flex-col gap-1"
              {...{ [FOCUS_ID]: `${room.key}:effect` }}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) commit(room.key, event.relatedTarget);
              }}
            >
              <PipTextEditor
                {...boxes.box(room.key, at.start ? (handle) => (startEffect.current = handle) : undefined)}
                singleLine
                name="dungeon_room_effect"
                fieldAnchor={anchor("effect")}
                value={room.effect}
                onChange={(next) => write(setDungeonRoomEffect(doc, room.key, next))}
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
          {...{ [LINKS_OF]: room.key }}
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
                    {...(off ? { "aria-disabled": true, readOnly: true } : { onChange: (event: React.ChangeEvent<HTMLInputElement>) => toggle(choice, event.currentTarget) })}
                    {...{ [FOCUS_ID]: `${room.key}:to:${choice.to ?? `@${choice.label}`}` }}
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
              remove(removeDungeonRoom(doc, room.key), `“${at.label}”`);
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
                  remove(removeDungeonLevel(doc, level.level), `level ${n}`);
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
  const entryError = errorFor(DUNGEON_ENTRY_ANCHOR);
  // (A box the save is waiting for says it as its error: no note then.)
  const entryNote = entryError ? null : (gaps.get("entry") ?? null);

  return (
    <div ref={rootRef} className="@container flex flex-col gap-4" data-testid="dungeon-rooms">
      {/* The entry line (PR 4): the text's first line, printed above the map
          — a field of its own BEFORE the rooms' group, never inside it (a
          screen reader would hear "Rooms, Entry line"; #922's review). The
          symbol toolbar below writes into it too (the box last focused). */}
      <FieldGroup kind="control" label="Entry line" helper={DUNGEON_ENTRY_HELP} error={entryError}>
        {(aria) => (
          <div
            className="flex flex-col gap-1"
            {...{ [FOCUS_ID]: "entry" }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) commitEntry(event.relatedTarget);
            }}
          >
            <PipTextEditor
              {...boxes.box("entry")}
              singleLine
              name="dungeon_entry"
              fieldAnchor={DUNGEON_ENTRY_ANCHOR}
              value={doc.entry?.text ?? ""}
              onChange={(next) => write(setDungeonEntry(doc, next))}
              aria-label="Entry line"
              aria-describedby={joinIds(aria["aria-describedby"], entryNote ? `${id}-entry-note` : null)}
              aria-invalid={Boolean(entryError)}
              placeholder="You can’t enter this dungeon unless you …"
              rows={2}
              className={textareaClass(Boolean(entryError))}
            />
            {entryNote ? (
              <p id={`${id}-entry-note`} className="text-xs text-muted">
                {entryNote}
              </p>
            ) : null}
          </div>
        )}
      </FieldGroup>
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

      {/* What the last removal re-wired: a polite status, there from the
          start so a screen reader hears its words once (never an alert,
          never a field's error), gone at the next change of the rooms. */}
      <p role="status" data-testid="dungeon-rewired" className={rewiredNote ? "text-xs text-muted" : "sr-only"}>
        {rewiredNote}
      </p>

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
