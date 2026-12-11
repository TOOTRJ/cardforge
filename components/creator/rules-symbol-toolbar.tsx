"use client";

import { Fragment, useId, useState } from "react";
import { KEYWORD_REMINDERS, keywordInsert } from "@/lib/cards/keyword-reminders";
import { offCardSuffix, tokenize } from "@/components/cards/mana-cost-glyphs";
import { MORE_SYMBOLS_LABEL, MORE_SYMBOL_GROUPS, capitalized } from "@/lib/cards/more-symbols";
import { cn } from "@/lib/utils";
import { OWN_SYMBOLS_LABEL, ownSymbolToken, useOwnSymbols, type OwnSymbolChoice } from "@/components/cards/own-symbols";
import { MarkupButton } from "@/components/creator/markup-button";
import { MARKUP_TOGGLE } from "@/components/creator/pip-text-editor";

// ---------------------------------------------------------------------------
// RulesSymbolToolbar — one-click symbol insertion for the rules-text editor.
//
// Competitor research note: serious tools (Card Conjurer and derivatives) all
// settled on brace codes ({T}, {2/U}) typed by hand, while beginner tools have
// tiny button vocabularies. This toolbar bridges the two: every button INSERTS
// the brace code at the caret — users see the syntax as they click, so the
// keyboard path teaches itself. The pips render with the same mana-font
// classes the card preview uses, so the palette doubles as a legend.
//
// Inside the creator, while the `custom-symbols` tool is open to the maker,
// a "Your symbols" row offers their own symbols (new pips PR 4), each
// inserting `{*CODE}` (components/cards/own-symbols.tsx).
// ---------------------------------------------------------------------------

const CORE = ["{W}", "{U}", "{B}", "{R}", "{G}", "{C}"];
const UTILITY = ["{T}", "{Q}", "{X}", "{S}", "{E}"];
const GENERIC = ["{0}", "{1}", "{2}", "{3}", "{4}", "{5}"];
// The collapsed group — the ONE list the cost picker offers too
// (lib/cards/more-symbols.ts). A two-colour Phyrexian symbol ({G/U/P}:
// Tamiyo, Compleated Sage) is read out by name, then its code.
const HYBRID_PHYREXIAN_NAMES: Record<string, string> = Object.fromEntries(
  MORE_SYMBOL_GROUPS.filter((group) => group.id === "hybrid-phyrexian").flatMap((group) =>
    group.symbols.map((symbol) => [symbol.token, symbol.name]),
  ),
);

const TOKEN_TITLES: Record<string, string> = {
  "{T}": "Tap",
  "{Q}": "Untap",
  "{X}": "X (variable)",
  "{S}": "Snow",
  "{E}": "Energy",
  "{C}": "Colorless",
  ...Object.fromEntries(Object.entries(HYBRID_PHYREXIAN_NAMES).map(([token, name]) => [token, capitalized(name)])),
};

function SymbolButton({
  token,
  onInsert,
}: {
  token: string;
  onInsert: (token: string) => void;
}) {
  const suffix = offCardSuffix(tokenize(token)[0]);
  if (!suffix) return null;
  const name = HYBRID_PHYREXIAN_NAMES[token];
  return (
    <button
      type="button"
      title={`${TOKEN_TITLES[token] ?? token} — inserts ${token}`}
      aria-label={name ? `Insert ${name} ${token}` : `Insert ${token}`}
      // Prevent the textarea from losing its caret position before we read it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onInsert(token)}
      className="flex h-7 w-7 items-center justify-center rounded-md border border-border/60 bg-elevated/40 transition-colors hover:border-border-strong hover:bg-elevated"
    >
      <i aria-hidden className={cn("ms ms-cost", `ms-${suffix}`)} style={{ fontSize: 13 }} />
    </button>
  );
}

/** One of the maker's own symbols: its picture, inserting `{*CODE}`. */
function OwnSymbolButton({ symbol, onInsert }: { symbol: OwnSymbolChoice; onInsert: (token: string) => void }) {
  const token = ownSymbolToken(symbol);
  return (
    <button
      type="button"
      title={`${symbol.name} — inserts ${token}`}
      aria-label={`Insert ${symbol.name} ${token}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onInsert(token)}
      className="flex h-7 w-7 items-center justify-center rounded-md border border-border/60 bg-elevated/40 transition-colors hover:border-border-strong hover:bg-elevated"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={symbol.imageUrl} alt="" aria-hidden className="h-[15px] w-[15px] rounded-full object-cover" />
    </button>
  );
}

/** The print characters a plain keyboard has no key for (TODO 6.11). Typing
 *  " - " / "--" or a leading "- " gives the same two when the field loses
 *  focus (lib/validation/print-typography.ts). No minus sign: the rules
 *  face has no U+2212 and both renderers set it as a hyphen. */
const PRINT_CHARACTERS = [
  { char: "\u2014", name: "Em dash", hint: "as in \u201cLandfall \u2014 Whenever\u2026\u201d" },
  { char: "\u2022", name: "Bullet", hint: "starts each choice of a modal list" },
] as const;

function CharacterButton({
  char,
  name,
  hint,
  onInsert,
}: {
  char: string;
  name: string;
  hint: string;
  onInsert: (token: string) => void;
}) {
  return (
    <button
      type="button"
      title={`${name} \u2014 ${hint}`}
      aria-label={`Insert ${name.toLowerCase()}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onInsert(char)}
      className="flex h-7 w-7 items-center justify-center rounded-md border border-border/60 bg-elevated/40 text-sm font-semibold text-foreground transition-colors hover:border-border-strong hover:bg-elevated"
    >
      <span aria-hidden>{char}</span>
    </button>
  );
}

/** The toolbar's accessible name. */
export const RULES_SYMBOL_TOOLBAR_NAME = "Insert a symbol";
/** The words row's accessible name (TODO 6.2). */
export const RULES_WORDS_TOOLBAR_NAME = "Insert words";

const WORD_BUTTON =
  "flex h-7 items-center rounded-md border border-border/60 bg-elevated/40 px-2 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-elevated";

/**
 * The words row (TODO 6.2): the card's own name as `~` — drawn as the name
 * its title bar prints (lib/cards/self-name.ts: the nickname where it shows,
 * a rename follows) — the "this creature" self-reference print uses since
 * 2024, the Italic button (italic text: the selected words in `*…*`), and
 * the keywords (lib/cards/keyword-reminders.ts), each with its reminder
 * text only when the maker ticks "with reminder text" (off by default,
 * remembered while the editor is open).
 */
function WordsRow({ selfReference, onInsert }: { selfReference: string; onInsert: (text: string) => void }) {
  const [withReminder, setWithReminder] = useState(false);
  const reminderId = useId();
  const rulesWordsId = useId();
  return (
    <div role="group" aria-label={RULES_WORDS_TOOLBAR_NAME} className="flex flex-col gap-1.5">
      <span id={rulesWordsId} hidden>
        Rules text
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          title="The card's name — inserts ~, which prints as the name in the title bar (its nickname when it shows one)"
          aria-label="Insert the card's name (~)"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onInsert("~")}
          className={WORD_BUTTON}
        >
          <span aria-hidden className="mr-1 font-mono">~</span>
          Card name
        </button>
        <button
          type="button"
          title={`How print refers to the card itself since 2024 — inserts “${selfReference}”`}
          aria-label={`Insert “${selfReference}”`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onInsert(selfReference)}
          className={WORD_BUTTON}
        >
          {selfReference}
        </button>
        {/* Italic text (lib/cards/text-markup.ts), at the row's end: the
            selected words in `*…*` — routed, as a symbol is, to the editor
            the toolbar serves (pip-text-editor.tsx MARKUP_TOGGLE). */}
        {/* Described by the field it acts on: a step can hold an Italic
            beside the Name, the Types and the Subtypes too. */}
        <MarkupButton kind="italic" onToggle={() => onInsert(MARKUP_TOGGLE)} aria-describedby={rulesWordsId} />
      </div>
      <details>
        <summary className="cursor-pointer list-none text-xs text-subtle transition-colors hover:text-muted [&::-webkit-details-marker]:hidden">
          Keywords
        </summary>
        <div className="mt-1.5 flex flex-col gap-1.5">
          <label htmlFor={reminderId} className="inline-flex w-fit items-center gap-2 text-xs text-muted">
            <input
              id={reminderId}
              type="checkbox"
              checked={withReminder}
              onChange={(event) => setWithReminder(event.target.checked)}
            />
            With reminder text
          </label>
          <div className="flex flex-wrap items-center gap-1">
            {KEYWORD_REMINDERS.map((keyword) => (
              <button
                key={keyword.name}
                type="button"
                title={`${keyword.name} (Comprehensive Rules ${keyword.rule}) — ${keyword.reminder}`}
                aria-label={`Insert ${keyword.name}${withReminder ? " with its reminder text" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onInsert(keywordInsert(keyword, withReminder))}
                className={WORD_BUTTON}
              >
                {keyword.name}
              </button>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}

export function RulesSymbolToolbar({
  onInsert,
  className,
  selfReference,
}: {
  onInsert: (token: string) => void;
  className?: string;
  /** The card's "this …" words (lib/cards/self-name.ts selfReferenceFor):
   *  given, the toolbar offers the words row (TODO 6.2). */
  selfReference?: string;
}) {
  const ownSymbols = useOwnSymbols();
  const symbols = (
    // A group with its own name: the editor under it is named for the field
    // ("Rules text"), the buttons for what they do — never both under one
    // "Rules text" group that says the field twice (TODO 3b.24).
    <div role="group" aria-label={RULES_SYMBOL_TOOLBAR_NAME} className={cn("flex flex-col gap-1.5", selfReference ? undefined : className)}>
      <div className="flex flex-wrap items-center gap-1">
        {CORE.map((t) => (
          <SymbolButton key={t} token={t} onInsert={onInsert} />
        ))}
        <span aria-hidden className="mx-1 h-5 w-px bg-border/60" />
        {UTILITY.map((t) => (
          <SymbolButton key={t} token={t} onInsert={onInsert} />
        ))}
        <span aria-hidden className="mx-1 h-5 w-px bg-border/60" />
        {GENERIC.map((t) => (
          <SymbolButton key={t} token={t} onInsert={onInsert} />
        ))}
        <span aria-hidden className="mx-1 h-5 w-px bg-border/60" />
        {PRINT_CHARACTERS.map((c) => (
          <CharacterButton key={c.char} {...c} onInsert={onInsert} />
        ))}
      </div>
      {ownSymbols.length > 0 ? (
        <div role="group" aria-label={OWN_SYMBOLS_LABEL} className="flex flex-wrap items-center gap-1">
          <span aria-hidden className="mr-1 text-xs text-subtle">
            {OWN_SYMBOLS_LABEL}
          </span>
          {ownSymbols.map((symbol) => (
            <OwnSymbolButton key={symbol.code} symbol={symbol} onInsert={onInsert} />
          ))}
        </div>
      ) : null}
      <details>
        <summary className="cursor-pointer list-none text-xs text-subtle transition-colors hover:text-muted [&::-webkit-details-marker]:hidden">
          {MORE_SYMBOLS_LABEL}
        </summary>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {MORE_SYMBOL_GROUPS.map((group, index) => (
            <Fragment key={group.id}>
              {index > 0 ? <span aria-hidden className="mx-1 h-5 w-px bg-border/60" /> : null}
              {group.symbols.map((symbol) => (
                <SymbolButton key={symbol.token} token={symbol.token} onInsert={onInsert} />
              ))}
            </Fragment>
          ))}
        </div>
      </details>
    </div>
  );
  if (!selfReference) return symbols;
  // The words row is a group of its own beside the symbols (TODO 6.2).
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {symbols}
      <WordsRow selfReference={selfReference} onInsert={onInsert} />
    </div>
  );
}
