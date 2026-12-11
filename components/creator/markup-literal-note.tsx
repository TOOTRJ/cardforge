"use client";

import { useRef } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import type { FormValues } from "@/lib/creator/form-types";
import { hasTextMarkup } from "@/lib/cards/text-markup";
import { nextFocusable } from "@/components/creator/self-name-literal-note";

// ---------------------------------------------------------------------------
// A card stored before italic text (`*…*`, lib/cards/text-markup.ts) whose
// rules areas or Types words already held a span: migration 0219 flags it
// `frame_style.markup: "literal"` and it prints its stars as typed. EVERY
// rules area that holds a span — the rules text, a walker's rows, a saga's
// rows, a station's tiers, a back face's or second part's rules — and the
// Types field show this note with the one switch (SelfNameLiteralNote's
// rule, TODO 6.2): one way only, the edit sends `frame_anatomy.markup:
// "italic"` (lib/creator/revise.ts). The flag is the card's, so one press
// takes every note away; a new card never has it.
//
// The button removes itself, so it hands the focus on (CLAUDE.md "a control
// that removes itself hands the focus on"): to the next control after the
// note — the area's own editor — never to <body>.
// ---------------------------------------------------------------------------

export const MARKUP_SWITCH_LABEL = "Print *…* as italic";

export function MarkupLiteralNote({ texts }: { texts: ReadonlyArray<string | null | undefined> }) {
  const { control, setValue } = useFormContext<FormValues>();
  const markup = useWatch({ control, name: "frame_style.markup" });
  const ref = useRef<HTMLParagraphElement>(null);
  if (markup !== "literal" || !texts.some((text) => hasTextMarkup(text))) return null;
  return (
    <p ref={ref} data-testid="markup-literal-note" className="flex flex-wrap items-center gap-2 text-xs text-muted">
      This card was saved before *stars* printed words in italic, so its stars print as typed.
      <button
        type="button"
        onClick={() => {
          const target = nextFocusable(ref.current);
          setValue("frame_style.markup", undefined, { shouldDirty: true });
          // After the note has gone: only when the focus went with it.
          window.setTimeout(() => {
            const active = document.activeElement;
            if (!active || active === document.body || !active.isConnected) target?.focus();
          }, 0);
        }}
        className="rounded-md border border-border/60 px-2 py-0.5 font-medium text-foreground transition-colors hover:border-border-strong"
      >
        {MARKUP_SWITCH_LABEL}
      </button>
    </p>
  );
}
