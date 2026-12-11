"use client";

import { useCallback, useEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { toggleMarkup, type MarkupField } from "@/lib/cards/text-markup";
import { selectionAfterRewrite, type SavedSelection } from "@/lib/creator/selection-map";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Italic text in the creator (lib/cards/text-markup.ts): the I button and
// its shortcut. ONE button for every text field that takes `*…*`:
//
//   * "Italic" — rules areas (the rules toolbar's words row, which routes it
//     to the editor its symbols reach: components/creator/pip-text-editor.tsx
//     MARKUP_TOGGLE), the name, the Types words and the subtypes;
//   * "Upright" — flavour, whose spans set their words roman (layout v71).
//
// Pressed, it wraps the selected words in stars, or takes them off when the
// words are already styled (toggleMarkup). The focus stays in the field: the
// button never takes it on a mouse press (its mousedown is cancelled, so the
// field's selection is the one acted on), and a keyboard press hands it back
// with the same words selected. Ctrl / ⌘ I does the same while the focus is
// in the field — and only there (useMarkupShortcut on the field's own
// keydown). The button is NAMED for what it does and says its shortcut
// (aria-keyshortcuts); its tooltip says how it reads.
// ---------------------------------------------------------------------------

export type MarkupButtonKind = "italic" | "upright";

const NAMES: Record<MarkupButtonKind, string> = { italic: "Italic", upright: "Upright" };
const HINTS: Record<MarkupButtonKind, string> = {
  italic: "Italic (Ctrl+I / ⌘I) — wraps the selected words in *stars*: they print in italic, or upright inside italic text",
  upright: "Upright (Ctrl+I / ⌘I) — wraps the selected words in *stars*: they print upright inside the italic flavor text",
};

/** The shortcut a markup button and its field answer, as aria-keyshortcuts
 *  spells it. */
export const MARKUP_KEYSHORTCUTS = "Control+I Meta+I";

/** Whether a keydown is the markup shortcut (Ctrl / ⌘ I, no other
 *  modifier, never mid-composition). */
export function isMarkupShortcut(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"> & { nativeEvent?: { isComposing?: boolean } }): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "i" &&
    !event.nativeEvent?.isComposing
  );
}

/**
 * `field` — the name of the field the button acts on, as a screen reader
 * hears the field (its FieldGroup caption with the face's words; the rules
 * toolbar's "Rules text"): the button is NAMED "Italic, <field>" ("Upright,
 * Flavor text"), so a step holding several — the name, the Types, the
 * Subtypes, the rules — never has two buttons of one name (voice control's
 * "click Italic, Title"). Without one, "Italic".
 */
export function MarkupButton({
  kind = "italic",
  onToggle,
  className,
  field,
}: {
  kind?: MarkupButtonKind;
  onToggle: () => void;
  className?: string;
  field?: string;
}) {
  return (
    <button
      type="button"
      aria-label={field ? `${NAMES[kind]}, ${field}` : NAMES[kind]}
      aria-keyshortcuts={MARKUP_KEYSHORTCUTS}
      title={HINTS[kind]}
      data-markup-button={kind}
      // Keep the field's focus and selection: a press never takes them.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        // (Inside a <label>, a click would also reach the label's control.)
        event.preventDefault();
        onToggle();
      }}
      className={cn(
        "flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md border border-border/60 bg-elevated/40 px-2 text-xs text-foreground transition-colors hover:border-border-strong hover:bg-elevated",
        className,
      )}
    >
      <span aria-hidden className={kind === "italic" ? "font-serif text-sm italic" : "font-serif text-sm not-italic"}>
        {kind === "italic" ? "I" : "R"}
      </span>
    </button>
  );
}

/**
 * `from` → `to` in a plain field as ONE edit of the browser's (the changed
 * middle selected, then insertText / delete), so Ctrl / ⌘ Z takes it back as
 * it takes back typing; the field's onChange hears it as it hears typing.
 * False where the browser can't (no execCommand, or the field did not end up
 * holding `to`): the caller writes the value itself — undo then skips it.
 */
function insertWithUndo(el: HTMLInputElement | HTMLTextAreaElement, from: string, to: string): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function" || el.value !== from) return false;
  let head = 0;
  while (head < from.length && head < to.length && from[head] === to[head]) head += 1;
  let tail = 0;
  while (tail < from.length - head && tail < to.length - head && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail += 1;
  const middle = to.slice(head, to.length - tail);
  try {
    if (document.activeElement !== el) el.focus();
    el.setSelectionRange(head, from.length - tail);
    const done = middle ? document.execCommand("insertText", false, middle) : document.execCommand("delete");
    return done && el.value === to;
  } catch {
    return false;
  }
}

/**
 * The toggle for a plain <input> / <textarea> field: reads the field's
 * selection, writes the new value through `write` — the field's own setter —
 * then gives the field the focus back with the same words selected.
 * `field`: "flavor" reads flavour's grammar.
 *
 * A mouse press never takes the focus (the button cancels its mousedown), so
 * the field's own selection is read. A KEYBOARD reaches the button with Tab:
 * the field blurs first, and its blur may rewrite the value as print sets it
 * (the form's typography, a field's own, the Types field's tidy) — the
 * element's selection collapses with it. So the hook keeps the selection the
 * field had as it lost the focus: NATIVE listeners on the field itself,
 * which run before every React onBlur (React hears `focusout` at its root,
 * after the field) and so before any rewrite — once per focus (a second blur
 * without a focus between never replaces it) — and a press while the field
 * is not focused reads it through the rewrite (lib/creator/selection-map.ts).
 */
export function useMarkupField(
  ref: RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
  read: () => string,
  write: (next: string) => void,
  field: MarkupField = "text",
): {
  toggle: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
} {
  const saved = useRef<SavedSelection | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let focused = document.activeElement === el;
    const onFocus = () => {
      if (focused) return;
      focused = true;
      saved.current = null;
    };
    const onBlur = () => {
      if (!focused || el.selectionStart == null) return;
      focused = false;
      saved.current = { value: el.value, start: el.selectionStart, end: el.selectionEnd ?? el.selectionStart };
    };
    // Both of each pair, whichever comes first: a browser sends `blur`
    // before `focusout`, a test library the other way round — and React's
    // onBlur hears `focusout` only where it reaches the root, after this.
    const events: Array<[string, () => void]> = [
      ["focus", onFocus],
      ["focusin", onFocus],
      ["blur", onBlur],
      ["focusout", onBlur],
    ];
    for (const [type, listener] of events) el.addEventListener(type, listener);
    return () => {
      for (const [type, listener] of events) el.removeEventListener(type, listener);
    };
  }, [ref]);
  const toggle = useCallback(() => {
    const el = ref.current;
    const value = read();
    const away = Boolean(el) && typeof document !== "undefined" && document.activeElement !== el && saved.current !== null;
    const at = away
      ? selectionAfterRewrite(saved.current!, value)
      : { start: el?.selectionStart ?? value.length, end: el?.selectionEnd ?? el?.selectionStart ?? value.length };
    const next = toggleMarkup(value, at.start, at.end, field);
    // Through the browser's own editing where it can (the field's native
    // undo then takes the wrap back); the field's setter otherwise.
    if (next.value !== value && !(el && insertWithUndo(el, value, next.value))) write(next.value);
    // After the write has reached the element (a controlled value renders
    // first): the focus back, the same words selected.
    const restore = () => {
      const target = ref.current;
      if (!target) return;
      if (document.activeElement !== target) target.focus();
      try {
        target.setSelectionRange(next.start, next.end);
      } catch {
        // (An input type that has no selection: nothing to restore.)
      }
    };
    saved.current = null;
    restore();
    if (typeof window !== "undefined") window.requestAnimationFrame?.(restore);
  }, [ref, read, write, field]);
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!isMarkupShortcut(event)) return;
      event.preventDefault();
      toggle();
    },
    [toggle],
  );
  return { toggle, onKeyDown };
}
