"use client";

import { useRef } from "react";
import { useController, useFormContext, useWatch, type FieldPath } from "react-hook-form";
import { FieldGroup } from "@/components/creator/field-group";
import { MarkupButton, useMarkupField } from "@/components/creator/markup-button";
import type { FormValues } from "@/lib/creator/form-types";
import { nameFieldText, subtypesFieldText, typedName, typedSubtypes } from "@/lib/creator/markup-fields";
import { printTypography, twinTypography } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// The creator's fields whose italic words live in a DISPLAY TWIN (italic
// text, migration 0219 — lib/cards/text-markup.ts): the NAME and the
// SUBTYPES, front and back / second part. Behaviour never sees a star, so
// the form keeps the plain words where every reader of them looks (`title`,
// `subtypes_text`) and the styled text beside them (`title_markup`,
// `subtypes_markup`). The field the maker types in is a VIEW of the two
// (lib/creator/markup-fields.ts): it shows the styled text while it is still
// the same words, and every keystroke writes both — the words, and the
// twin (empty without a span). Anything else that writes the words (an
// import, an AI fill, an idea, a remix's rename) leaves the twin stale, and
// a stale twin is shown nowhere and saved nowhere.
//
// Leaving the field sets its text as print sets it (TODO 6.11): the WORDS
// converted and the styled text's stars carried onto them
// (twinTypography), so the two stay one another's — converted on its own,
// a styled text goes out of step wherever a rule reads a word whole and a
// star splits it (`*Fire -* Ice`); the form's own blur conversion then
// finds the words already set. Words that are still the ones the form
// OPENED with (an edit's restyle: the words' field not dirty) are left as
// they are — the form's own blur's rule, and the server's (an unchanged
// column is not converted): Save and Enter save the same characters.
//
// LOCKED (the Subtypes of an edit or a remix, TODO 6.31 follow-up): the
// words are the card's own and stay as they are, but their styling is
// display only — so the field is READ-ONLY (focusable, its words selectable
// by mouse, touch or Shift + arrows, announced "read only") and its Italic
// button and Ctrl / ⌘ I change the stars of the selection, nothing else: a
// write whose words differ is ignored — a typed value, and the print
// typography of leaving the field (it would change the locked words).
// ---------------------------------------------------------------------------

type Paths =
  | { text: "title"; twin: "title_markup" }
  | { text: "back_face.title"; twin: "back_face.title_markup" }
  | { text: "subtypes_text"; twin: "subtypes_markup" }
  | { text: "back_face.subtypes_text"; twin: "back_face.subtypes_markup" };

type FieldProps = {
  label: string;
  helper?: string;
  error?: string;
  showFace?: boolean;
  placeholder?: string;
  className?: string;
};

/** A Name / Subtypes field — its FieldGroup, the view input, and the Italic
 *  button beside it (outside the field's <label>: it names the input alone).
 *  `locked`: the words stay, only their stars change (see the header). */
export function MarkupTwinField({
  paths,
  kind,
  placeholder,
  className,
  locked = false,
  onTyped,
  ...group
}: FieldProps & {
  paths: Paths;
  kind: "name" | "subtypes";
  locked?: boolean;
  /** Told when the maker TYPES in the field (never a blur's typography):
   *  the front Subtypes field's words are then the maker's (Room PR 2c,
   *  components/creator/borrowed-words.tsx). */
  onTyped?: () => void;
}) {
  const { control, getValues, setValue, getFieldState } = useFormContext<FormValues>();
  const { field } = useController({ control, name: paths.text as FieldPath<FormValues> });
  const twin = useWatch({ control, name: paths.twin as FieldPath<FormValues> }) as string | undefined;
  const text = (field.value as string | undefined) ?? "";
  const shown = kind === "name" ? nameFieldText(text, twin) : subtypesFieldText(text, twin);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const write = (typed: string) => {
    const next = kind === "name" ? typedName(typed) : typedSubtypes(typed);
    // Locked words: a write that would change them is no write at all.
    if (locked && next.text !== text) return;
    if (next.text !== text) field.onChange(next.text);
    if (next.twin !== (getValues(paths.twin as FieldPath<FormValues>) ?? "")) {
      setValue(paths.twin as FieldPath<FormValues>, next.twin as never, { shouldDirty: true });
    }
  };
  const { toggle, onKeyDown } = useMarkupField(inputRef, () => shown, write);

  return (
    <FieldGroup {...group} aside={(caption) => <MarkupButton kind="italic" onToggle={toggle} field={caption} />}>
      {(aria) => (
        <input
          {...aria}
          ref={(el) => {
            inputRef.current = el;
            field.ref(el);
          }}
          name={field.name}
          value={shown}
          readOnly={locked}
          onChange={(event) => {
            onTyped?.();
            write(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            // The styled text as print sets it, with its words (see the
            // header; a write never changes locked words) — unless the
            // words are still the ones the form opened with (not dirty:
            // the form's own blur's rule).
            if (shown !== text && getFieldState(paths.text as FieldPath<FormValues>).isDirty) {
              const typography = kind === "name" ? "name" : "type";
              const set = twinTypography(shown, text, printTypography(text, typography), typography);
              if (set !== shown) write(set);
            }
            field.onBlur();
          }}
          placeholder={placeholder}
          className={className}
          autoComplete="off"
        />
      )}
    </FieldGroup>
  );
}

/** A flavour field with its Upright button (flavour's `*…*` set roman,
 *  layout v71) and the Ctrl / ⌘ I shortcut. */
export function FlavorMarkupField({
  path,
  placeholder,
  rows,
  className,
  ...group
}: FieldProps & { path: "flavor_text" | "back_face.flavor_text"; rows?: number }) {
  const { register, getValues, setValue } = useFormContext<FormValues>();
  const registered = register(path);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const { toggle, onKeyDown } = useMarkupField(
    ref,
    () => (getValues(path) as string | undefined) ?? "",
    (next) => setValue(path, next, { shouldDirty: true }),
    "flavor",
  );
  return (
    <FieldGroup {...group} aside={(caption) => <MarkupButton kind="upright" onToggle={toggle} field={caption} />}>
      {(aria) => (
        <textarea
          {...aria}
          {...registered}
          ref={(el) => {
            ref.current = el;
            registered.ref(el);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={rows}
          className={className}
        />
      )}
    </FieldGroup>
  );
}
