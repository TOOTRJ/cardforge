"use client";

import { useCallback, type KeyboardEvent, type RefObject } from "react";
import { toggleMarkup, type MarkupField } from "@/lib/cards/text-markup";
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

export function MarkupButton({
  kind = "italic",
  onToggle,
  className,
  "aria-describedby": describedBy,
}: {
  kind?: MarkupButtonKind;
  onToggle: () => void;
  className?: string;
  "aria-describedby"?: string;
}) {
  return (
    <button
      type="button"
      aria-label={NAMES[kind]}
      aria-keyshortcuts={MARKUP_KEYSHORTCUTS}
      aria-describedby={describedBy}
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
 * The toggle for a plain <input> / <textarea> field: reads the field's
 * selection (kept by the element while the button has the focus), writes the
 * new value through `write` — the field's own setter — then gives the field
 * the focus back with the same words selected. `field`: "flavor" reads
 * flavour's grammar.
 */
export function useMarkupField(
  ref: RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
  read: () => string,
  write: (next: string) => void,
  field: MarkupField = "text",
): { toggle: () => void; onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void } {
  const toggle = useCallback(() => {
    const el = ref.current;
    const value = read();
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    const next = toggleMarkup(value, start, end, field);
    if (next.value !== value) write(next.value);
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
