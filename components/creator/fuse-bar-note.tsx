"use client";

import { useId, useRef } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import type { FormValues } from "@/lib/creator/form-types";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";
import { isFuseFrame } from "@/lib/cards/fuse-frame";
import { fuseBarNoteOf, withFuseLineAdded } from "@/lib/creator/fuse-follow";
import { secondPartWordsOfCard } from "@/lib/creator/second-part";
import { nextFocusable } from "@/components/creator/self-name-literal-note";

// ---------------------------------------------------------------------------
// The fuse dress's note on the Text step (TODO 4.7's fuse, owner Q3 of #873
// "as recommended"; lib/creator/fuse-follow.ts). The bar under the halves
// prints the card's Fuse line, read from the halves' text at render time
// (lib/cards/fuse.ts): ONE note says so — under each half's rules toolbar,
// above its box, whichever half's tab is open — with an Add Fuse button
// while no half holds a Fuse line (the canonical line appended to the FIRST
// half's text, an ordinary edit), and one more sentence when the second
// half's Fuse line differs from the first half's, which the bar prints
// instead (the second's is drawn nowhere). Nothing on any other frame: off
// the dress the Text step is what it was.
//
// Not a live region (CLAUDE.md "Creator fields and chips…"): the note is
// read where it stands. The button removes itself once the line is there,
// so it hands the focus on — to the next control after the note, the half's
// own rules box — never to <body> (SelfNameLiteralNote's rule). It sits in
// no <label>; it cancels its click all the same (a button inside a label
// that removes itself must, or WebKit forwards the click to the label's
// control).
// ---------------------------------------------------------------------------

export const FUSE_BAR_NOTE = "The bar prints your card’s Fuse line.";
export const ADD_FUSE_LABEL = "Add Fuse";

const lowerFirst = (words: string) => `${words.charAt(0).toLowerCase()}${words.slice(1)}`;
const upperFirst = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

export function FuseBarNote() {
  const { control, getValues, setValue } = useFormContext<FormValues>();
  const [template, cardType, frontRules, backRules, hasBackFace] = useWatch({
    control,
    name: ["frame_style.template", "card_type", "rules_text", "back_face.rules_text", "has_back_face"],
  });
  const ref = useRef<HTMLParagraphElement>(null);
  const describedBy = useId();
  if (!isFuseFrame(template)) return null;
  // (The second half only while the card has one: what the bar reads.)
  const note = fuseBarNoteOf(frontRules, hasBackFace ? backRules : null);
  const words = secondPartWordsOfCard(cardType, template);
  const first = `the ${lowerFirst(words.first)}`;
  return (
    <p ref={ref} data-testid="fuse-bar-note" className="flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>
        {FUSE_BAR_NOTE}
        {note.secondDropped
          ? ` ${upperFirst(words.phrase)}’s different Fuse line isn’t drawn: the bar prints ${first}’s.`
          : null}
      </span>
      {note.addFuse ? (
        <>
          <button
            type="button"
            data-testid="add-fuse"
            aria-describedby={describedBy}
            onClick={(event) => {
              event.preventDefault();
              const target = nextFocusable(ref.current);
              setValue("rules_text", withFuseLineAdded(getValues("rules_text")), { shouldDirty: true });
              // After the button has gone: only when the focus went with it.
              window.setTimeout(() => {
                const active = document.activeElement;
                if (!active || active === document.body || !active.isConnected) target?.focus();
              }, 0);
            }}
            className="rounded-md border border-border/60 px-2 py-0.5 font-medium text-foreground transition-colors hover:border-border-strong"
          >
            {ADD_FUSE_LABEL}
          </button>
          <span id={describedBy} className="sr-only">
            Adds “{FUSE_LINE_TEXT}” to {first}’s rules text.
          </span>
        </>
      ) : null}
    </p>
  );
}
