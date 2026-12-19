"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  HelpCircle,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  commitDeckImportAction,
  resolveDecklistAction,
  type ImportReviewLine,
} from "@/lib/decks/import";
import { DECK_BOARD_LABELS, DUNGEON_BOARD, PLACEABLE_BOARD_VALUES } from "@/types/deck";
import { DUNGEON_ENTRY_NOTE } from "@/lib/decks/deck-dungeons";
import type { ParseWarning } from "@/lib/decks/parse-decklist";
import { describeImportSlots, type CardCapacity } from "@/lib/billing/capacity-copy";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// ImportDecklistDialog — paste → resolve → review → commit.
//
// Accepts exports from MTG Arena, Moxfield, Archidekt, ManaBox, and plain
// MTGO text (auto-detected — no format picker). Nothing is written until
// the user confirms the review step; every skipped or unresolved line is
// shown with its source line number and can be fixed inline.
// ---------------------------------------------------------------------------

type ImportDecklistDialogProps = {
  deckId: string;
  /** Rendered as the trigger; defaults to an "Import decklist" button. */
  triggerLabel?: string;
  /** Open on mount (`?import=1` on the deck page). */
  defaultOpen?: boolean;
  /** Opened from elsewhere on the deck page (TODO DK4.4: the empty deck's
   *  doors, the commander slot): each new `nonce` opens the dialog in its
   *  `mode`. */
  request?: { nonce: number; mode: ImportMode } | null;
  /** Where the focus goes on close when a request opened it (the trigger
   *  is Radix's own default). */
  onCloseAutoFocus?: (event: Event) => void;
  /** The owner's saved-card slots, for the review's forecast (owner decision
   *  D2): an imported card uses none until it is customized. Never blocks. */
  cardCapacity?: CardCapacity | null;
  /** The trigger button — the deck page focuses it on a deck the New deck
   *  dialog just made (useFocusAddOnNewDeck). */
  triggerRef?: React.Ref<HTMLButtonElement>;
  /** The page is dropping a flag of its own (`?new=1`): Preview import
   *  waits for that navigation as it waits for `clearingFlag`. */
  navigating?: boolean;
};

/** What the dialog was opened for: a pasted list, cards typed by name, or
 *  the deck's commander (the text starts under a "Commander" header — the
 *  parser's own section, so the line lands in the commander zone). */
export type ImportMode = "paste" | "names" | "commander";

const COMMANDER_START = "Commander\n1 ";

const MODE_COPY: Record<ImportMode, { title: string; description: string; placeholder: string }> = {
  paste: {
    title: "Import a decklist",
    description:
      "Paste a list from Moxfield, Archidekt, MTG Arena, ManaBox, or plain text. You'll review everything before it's added.",
    placeholder: "4 Lightning Bolt\n4 Monastery Swiftspear (KTK) 118\n20 Mountain\n\nSideboard\n3 Pyroblast",
  },
  names: {
    title: "Add cards by name",
    description:
      "Type one card a line with how many you want, like “1 Sol Ring”. Each name is matched on Scryfall, and you review every match before it's added.",
    placeholder: "1 Sol Ring\n1 Arcane Signet\n1 Command Tower",
  },
  commander: {
    title: "Choose your commander",
    description:
      "Type your commander's name after the “1” under Commander — or paste the whole list. You'll review the match before it's added.",
    placeholder: COMMANDER_START,
  },
};

type Step = "paste" | "review";

export function ImportDecklistDialog({
  deckId,
  triggerLabel = "Import decklist",
  defaultOpen = false,
  request = null,
  onCloseAutoFocus,
  cardCapacity = null,
  triggerRef,
  navigating = false,
}: ImportDecklistDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [step, setStep] = useState<Step>("paste");
  const [text, setText] = useState("");
  const [mode, setMode] = useState<ImportMode>("paste");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // A request from the page (adjust-during-render, not an effect): open in
  // its mode; the commander's starts its text under the header.
  const [lastNonce, setLastNonce] = useState(request?.nonce ?? null);
  if (request && request.nonce !== lastNonce) {
    setLastNonce(request.nonce);
    setOpen(true);
    setStep("paste");
    setMode(request.mode);
    if (request.mode === "commander" && !text.trim()) setText(COMMANDER_START);
  }
  const copy = MODE_COPY[mode];
  const [lines, setLines] = useState<ImportReviewLine[]>([]);
  const [parseWarnings, setParseWarnings] = useState<ParseWarning[]>([]);
  const [isResolving, startResolving] = useTransition();
  const [isCommitting, startCommitting] = useTransition();

  // Opened by `?import=1` (a link straight to the import): the flag
  // leaves the address bar once the dialog is up, so a reload or a shared
  // link doesn't open it again. Through the router, never a bare
  // history.replaceState: on a hard load this effect runs before the app
  // router's own (a child's effects run first), so Next would not hear of
  // it and its next history write would put the flag back. The dialog's
  // state outlives the re-render (same place in the tree).
  //
  // ONE replace, and no server action of the dialog's while it is on its way
  // (`clearingFlag`, Preview import waits): Next 16's router queue loses an
  // action dispatched while a navigation that PRE-EMPTED another is pending
  // (the pre-empted node stays the queue's `last`, and the action is chained
  // after it), so a "Preview import" pressed in that window never reached
  // the server — the button spun "Matching cards…" for good. StrictMode's
  // second effect run (every dev server, the e2e suite's included) was that
  // second navigation; the ref keeps it to one.
  const flagCleared = useRef(false);
  const [clearingFlag, startClearingFlag] = useTransition();
  useEffect(() => {
    if (!defaultOpen || flagCleared.current) return;
    flagCleared.current = true;
    const url = new URL(window.location.href);
    if (url.searchParams.get("import") !== "1") return;
    url.searchParams.delete("import");
    startClearingFlag(() => {
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on the mount that opened it
  }, []);

  const reset = () => {
    setStep("paste");
    setLines([]);
    setParseWarnings([]);
  };

  const handleResolve = () => {
    startResolving(async () => {
      const result = await resolveDecklistAction({ text });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setLines(result.lines);
      setParseWarnings(result.parseWarnings);
      setStep("review");
    });
  };

  const handleCommit = () => {
    const keep = lines.filter((line) => line.quantity > 0);
    if (keep.length === 0) {
      toast.error("Nothing left to import.");
      return;
    }
    startCommitting(async () => {
      const result = await commitDeckImportAction({
        deckId,
        lines: keep.map((line) => ({
          name: line.name,
          quantity: line.quantity,
          board: line.board,
          resolved: line.resolved,
        })),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const bits = [
        `${result.added} added`,
        result.merged > 0 ? `${result.merged} merged` : null,
        result.placeholders > 0
          ? `${result.placeholders} placeholder${result.placeholders === 1 ? "" : "s"}`
          : null,
      ].filter(Boolean);
      toast.success(`Decklist imported — ${bits.join(", ")}.`);
      setOpen(false);
      setText("");
      reset();
      router.refresh();
    });
  };

  const updateLine = (index: number, patch: Partial<ImportReviewLine>) => {
    setLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    );
  };

  const counts = useMemo(() => {
    const kept = lines.filter((l) => l.quantity > 0);
    return {
      resolved: kept.filter((l) => l.status === "resolved").length,
      fuzzy: kept.filter((l) => l.status === "fuzzy").length,
      unresolved: kept.filter((l) => l.status === "unresolved").length,
      cards: kept.reduce((sum, l) => sum + l.quantity, 0),
      // Different cards (one name on two boards is one card to customize).
      distinct: new Set(kept.map((l) => (l.resolved?.name ?? l.name).trim().toLowerCase())).size,
    };
  }, [lines]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // The trigger opens it for a pasted list.
        if (next) setMode("paste");
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button ref={triggerRef} variant="outline">
          <ClipboardPaste className="h-4 w-4" aria-hidden />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        size="xl"
        onCloseAutoFocus={onCloseAutoFocus}
        onOpenAutoFocus={(event) => {
          // Straight into the text, its caret at the end (the commander's
          // name goes after the "1").
          const area = textareaRef.current;
          if (!area) return;
          event.preventDefault();
          area.focus();
          area.setSelectionRange(area.value.length, area.value.length);
        }}
      >
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        {step === "paste" ? (
          <div className="flex flex-col gap-4 px-5 py-4">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={14}
              placeholder={copy.placeholder}
              aria-label="Decklist text"
              className="w-full rounded-md border border-border bg-background/60 px-3 py-2 font-mono text-xs leading-5 text-foreground placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/50"
              spellCheck={false}
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-muted">
                {text.trim()
                  ? `${text.trim().split(/\r\n|\r|\n/).filter(Boolean).length} lines`
                  : "Sideboard, Commander, and Maybeboard sections are detected automatically."}
              </span>
              <Button
                type="button"
                onClick={handleResolve}
                disabled={!text.trim() || isResolving || clearingFlag || navigating}
              >
                {isResolving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden />
                )}
                {isResolving ? "Matching cards…" : "Preview import"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-5 pt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="primary">{counts.cards} cards</Badge>
              <Badge>{counts.resolved} matched</Badge>
              {counts.fuzzy > 0 ? (
                <Badge variant="accent">{counts.fuzzy} best-guess</Badge>
              ) : null}
              {counts.unresolved > 0 ? (
                <Badge variant="outline">{counts.unresolved} not found</Badge>
              ) : null}
            </div>

            <ImportSlotForecast cardCapacity={cardCapacity} cards={counts.cards} distinctCards={counts.distinct} />

            {parseWarnings.length > 0 ? (
              <div className="rounded-md border border-gold/40 bg-gold/5 p-3">
                <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-gold">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                  {parseWarnings.length} line
                  {parseWarnings.length === 1 ? "" : "s"} skipped or adjusted
                </span>
                <ul className="flex flex-col gap-0.5 text-xs text-muted">
                  {parseWarnings.slice(0, 8).map((warning) => (
                    <li key={`${warning.line}-${warning.reason}`}>
                      Line {warning.line}: {warning.reason}{" "}
                      {warning.raw ? (
                        <span className="font-mono text-subtle">
                          ({warning.raw.slice(0, 60)})
                        </span>
                      ) : null}
                    </li>
                  ))}
                  {parseWarnings.length > 8 ? (
                    <li>…and {parseWarnings.length - 8} more.</li>
                  ) : null}
                </ul>
              </div>
            ) : null}

            <ul className="flex flex-col divide-y divide-border/40">
              {lines.map((line, index) =>
                line.quantity === 0 ? null : (
                  <ReviewRow
                    // The row's place in this review: `lines` keeps its
                    // order and length until the next "Preview import"
                    // (a removal sets the quantity to 0). Never a key
                    // holding a field the row edits — a Board change
                    // remounted the row and dropped the focus (audit M6).
                    key={index}
                    line={line}
                    onChange={(patch) => updateLine(index, patch)}
                  />
                ),
              )}
            </ul>

            <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-border/50 bg-surface/95 py-3 backdrop-blur-sm">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setStep("paste")}
                disabled={isCommitting}
              >
                Back
              </Button>
              <Button
                type="button"
                onClick={handleCommit}
                disabled={isCommitting || counts.cards === 0}
              >
                {isCommitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Check className="h-4 w-4" aria-hidden />
                )}
                {isCommitting
                  ? "Importing…"
                  : `Add ${counts.cards} card${counts.cards === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The review's slot forecast (owner decision D2, TODO DK3.7): importing
 *  uses no saved-card slots; customizing a card does. A link to more slots
 *  when the list has more different cards than slots left. It never blocks
 *  the import. */
export function ImportSlotForecast({
  cardCapacity,
  cards,
  distinctCards,
}: {
  cardCapacity: CardCapacity | null;
  /** The copies the review counts (its badge, its "Add N cards"). */
  cards: number;
  /** The different cards among them — what customizing would use. */
  distinctCards: number;
}) {
  const slots = describeImportSlots(cardCapacity, { cards, distinct: distinctCards });
  if (!slots) return null;
  return (
    <p data-testid="import-slot-forecast" className="text-xs leading-5 text-muted">
      {slots.message}
      {slots.short ? (
        <>
          {" "}
          <Link href="/pricing" className="font-semibold text-primary-bright underline-offset-2 hover:underline">
            Get more slots
          </Link>
        </>
      ) : null}
    </p>
  );
}

function ReviewRow({
  line,
  onChange,
}: {
  line: ImportReviewLine;
  onChange: (patch: Partial<ImportReviewLine>) => void;
}) {
  return (
    <li className="flex items-center gap-3 py-2">
      {line.resolved?.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={line.resolved.image_url}
          alt=""
          className="h-12 w-9 shrink-0 rounded-sm object-cover"
          loading="lazy"
        />
      ) : (
        <span className="flex h-12 w-9 shrink-0 items-center justify-center rounded-sm bg-elevated">
          <HelpCircle className="h-4 w-4 text-subtle" aria-hidden />
        </span>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm text-foreground">
          {line.resolved?.name ?? line.name}
        </span>
        <span className="flex items-center gap-2 text-[11px] text-subtle">
          {line.status === "resolved" ? (
            <span className="text-muted">
              {line.resolved?.set_code?.toUpperCase()}{" "}
              {line.resolved?.collector_number}
            </span>
          ) : line.status === "fuzzy" ? (
            <span className="text-gold">
              Best guess for “{line.name}” — check it&apos;s right
            </span>
          ) : (
            <span className="text-danger">
              Not found — imports as a name-only placeholder
            </span>
          )}
        </span>
      </div>

      {line.board === DUNGEON_BOARD ? (
        // A dungeon (TODO 4.86 PR 5): one copy, with the deck's dungeons —
        // never counted, never on another board.
        <span className="shrink-0 text-xs text-muted" title={DUNGEON_ENTRY_NOTE}>
          {DECK_BOARD_LABELS[DUNGEON_BOARD]} · 1<span className="sr-only">. {DUNGEON_ENTRY_NOTE}</span>
        </span>
      ) : (
        <>
          <input
            type="number"
            min={1}
            max={250}
            value={line.quantity}
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10);
              onChange({
                quantity: Number.isFinite(next) ? Math.max(1, Math.min(next, 250)) : 1,
              });
            }}
            aria-label={`Quantity of ${line.name}`}
            className="h-8 w-14 shrink-0 rounded-md border border-border bg-background/60 px-2 text-center text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/50"
          />

          <select
            value={line.board}
            onChange={(event) =>
              onChange({
                board: event.target.value as ImportReviewLine["board"],
              })
            }
            aria-label={`Board for ${line.name}`}
            className="h-8 shrink-0 rounded-md border border-border bg-background/60 px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/50"
          >
            {PLACEABLE_BOARD_VALUES.map((board) => (
              <option key={board} value={board}>
                {DECK_BOARD_LABELS[board]}
              </option>
            ))}
          </select>
        </>
      )}

      <button
        type="button"
        onClick={() => onChange({ quantity: 0 })}
        aria-label={`Remove ${line.name}`}
        className={cn(
          "shrink-0 rounded-md p-1.5 text-muted transition-colors",
          "hover:bg-elevated hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/50",
        )}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      </button>
    </li>
  );
}
