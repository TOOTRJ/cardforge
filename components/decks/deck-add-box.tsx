"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Loader2, Plus, Search, X } from "lucide-react";
import { ManaCostGlyphs } from "@/components/cards/mana-cost-glyphs";
import type { OwnerSymbols } from "@/lib/symbols/symbol-token";
import { useDeckEditor, type EditorItem } from "@/components/decks/use-deck-editor";
import { PrivateCardOfferDialog, type PrivateOfferCard } from "@/components/decks/private-card-offer-dialog";
import { InfoTip } from "@/components/ui/info-tip";
import { BOARD_HELP } from "@/lib/decks/deck-help";
import { privateCardOfferAction } from "@/lib/decks/membership-actions";
import { deckShowsPrivateCards } from "@/lib/decks/membership-copy";
import type { AddCandidate } from "@/lib/decks/add-search-queries";
import {
  ADD_SEARCH_MIN_CHARS,
  inDeckCountForCard,
  inDeckCountForName,
  inDeckLabel,
  MAX_ADD_BATCH,
  normalizeAddQuery,
  rankRealCards,
  scryfallPictureAt,
  type AddPick,
} from "@/lib/decks/add-search";
import { boardPhrase, moveTargets } from "@/lib/decks/entry-ops";
import { entryDungeonFacts, routedBoard } from "@/lib/decks/deck-dungeons";
import { isAddBoxShortcut } from "@/lib/decks/entry-shortcuts";
import { entryPrintingImage } from "@/lib/decks/entry-image";
import { formatHasCommander } from "@/lib/decks/format-rules";
import { isStoredRenderUrl, toRenderCdnUrl } from "@/lib/cards/render-cdn";
import { isLandscapeFrame } from "@/lib/cards/card-orientation";
import { RowCardImage } from "@/components/cards/upright-card";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/components/creator/use-media-query";
import { DECK_BOARD_LABELS, DUNGEON_BOARD, type DeckBoard, type DeckCardEntry } from "@/types/deck";

// ---------------------------------------------------------------------------
// The deck page's add box (TODO DK5.2) — ONE search over three places, in
// sections: My cards (the owner's own, any visibility), PipGlyph cards
// (other creators' public cards, owner decision D3) and Real cards
// (Scryfall, through the app's own route and its quota). Enter adds the
// highlighted result to the board the box names; every result says how many
// copies the deck already holds ("In deck ×2"). It replaces #671's "Add from
// my cards" picker (the 200 most recent cards, filtered in the browser).
//
// An ARIA 1.2 combobox: the input is the combobox (aria-expanded,
// aria-controls, aria-activedescendant) and the results ONE listbox, a
// group a section (named by its heading). The focus never leaves the input:
// ↓ / ↑ move the highlight through every section (wrapping), Enter adds it,
// Escape closes the list (a second Escape empties the box), Tab leaves. The
// first result is highlighted as results arrive. A section still searching,
// empty or refused says so under the list, and one status line tells a
// screen reader how many results each section has. "/" anywhere on the
// owner's page — outside a field — focuses the box; the empty deck's doors,
// the commander slot and the phone bar's Add open it (`pipglyph:deck-tool`
// "add" / "add-commander").
//
// Several at once (TODO DK5.17): every result can be TICKED while the list
// stays open — Space on the highlighted result (once the arrows have moved
// the highlight: before that Space types a space), or a click on its tick
// box — and the ticks hold across searches. A count, "Add N" and "Clear
// ticks" sit in the list panel's footer while the list is open (beside the
// listbox, never options in it) and under the box while it is closed;
// Ctrl / ⌘ Enter in the box does the same. Enter still adds the
// highlighted result alone. The listbox is `aria-multiselectable`, each
// option's `aria-selected` is its TICK (the highlight is the input's
// aria-activedescendant), and each tick is said. "Add N" sends them all in
// ONE call (addManyToDeckAction: one revalidation; each real card its own
// `named` spend, as a single add), asking first about the maker's private
// cards together (one dialog). Added — alone or with the others — a card's
// tick goes (a later "Add N" never adds it twice); a refused one
// stays ticked with the reason said. The button that goes with the last
// tick hands the focus to the box.
//
// An add goes through the page's editor (components/decks/use-deck-editor):
// the card is drawn at once — a new row, or one copy more on the row it
// lands on — and the server's add (lib/decks/add-actions.ts) writes it
// through the membership writer or a one-line decklist import, never a
// client-side insert. The list stays open for the next card.
// ---------------------------------------------------------------------------

/** The box's input id: the page's controls that focus it find it by this. */
export const DECK_ADD_INPUT_ID = "deck-add-input";
const DECK_TOOL_EVENT = "pipglyph:deck-tool";
const SEARCH_DELAY_MS = 220;
/** Real cards asked for — ranked in the browser, the first six shown. */
const REAL_RESULTS_ASKED = 20;

type RealCard = {
  id: string;
  name: string;
  type_line: string | null;
  mana_cost: string | null;
  rarity: string | null;
  set: string | null;
  print_url: string | null;
};

type SectionKey = "mine" | "community" | "real";
type SectionState = { status: "idle" | "loading" | "done" | "error"; error?: string };

const SECTION_LABELS: Record<SectionKey, string> = {
  mine: "My cards",
  community: "PipGlyph cards",
  real: "Real cards",
};

type AddOption = {
  key: string;
  section: SectionKey;
  name: string;
  meta: string | null;
  cost: string | null;
  /** The card owner's symbol pictures for its cost (new pips PR 6). */
  costPictures?: OwnerSymbols["pictures"];
  picture: string | null;
  /** The picture is a split's or battle's bake: drawn upright, as every
   *  tile (owner 2026-11-30). */
  pictureLandscape?: true;
  inDeck: string | null;
  pick: AddPick;
  /** The row drawn while the server writes a NEW line. */
  preview: (board: DeckBoard) => EditorItem;
  /** The owner's own PRIVATE card (as the search read it): into a deck
   *  others can open, the box asks first (TODO DK0.13). */
  privateOwn?: true;
};

let pendingSerial = 0;
/** A row nobody has written yet (an id that is no uuid: never sent). */
function pendingEntry(deckId: string, board: DeckBoard, fields: Partial<DeckCardEntry> & { name: string }): DeckCardEntry {
  pendingSerial += 1;
  const now = new Date().toISOString();
  return {
    id: `pending-${pendingSerial}`,
    deck_id: deckId,
    board,
    quantity: 1,
    position: Number.MAX_SAFE_INTEGER,
    card_id: null,
    scryfall_id: null,
    set_code: null,
    collector_number: null,
    type_line: null,
    mana_cost: null,
    mana_value: null,
    color_identity: [],
    rarity: null,
    image_url: null,
    created_at: now,
    updated_at: now,
    source: null,
    ...fields,
  };
}

function cardThumb(candidate: AddCandidate): string | null {
  const { card } = candidate;
  if (!isStoredRenderUrl(card.rendered_image_url) || !isStoredRenderUrl(card.rendered_thumb_url)) return null;
  return toRenderCdnUrl(card.rendered_thumb_url) ?? card.rendered_thumb_url;
}

export function DeckAddBox({ className }: { className?: string }) {
  const editor = useDeckEditor();
  const baseId = useId();
  const listId = `${baseId}-list`;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [board, setBoard] = useState<DeckBoard>("main");
  const [active, setActive] = useState<string | null>(null);
  const [mine, setMine] = useState<AddCandidate[]>([]);
  const [community, setCommunity] = useState<AddCandidate[]>([]);
  const [real, setReal] = useState<RealCard[]>([]);
  const [sections, setSections] = useState<Record<SectionKey, SectionState>>({
    mine: { status: "idle" },
    community: { status: "idle" },
    real: { status: "idle" },
  });
  const [adding, setAdding] = useState<Set<string>>(new Set());
  // The ticked results, in the order ticked — kept across searches.
  const [ticked, setTicked] = useState<ReadonlyMap<string, AddOption>>(new Map());
  // The arrows moved the highlight since the last character typed: Space
  // ticks (else it types a space — card names have them).
  const [navigating, setNavigating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const searched = useRef<string | null>(null);
  // The full invitation where it fits; a phone gets the short one.
  const roomy = useMediaQuery("(min-width: 40rem)") === true;

  const deck = editor?.deck ?? null;
  const entries = useMemo(() => (editor?.items ?? []).filter((item) => !item.pending).map((item) => item.entry), [editor?.items]);
  const boards = useMemo(() => (deck ? moveTargets(formatHasCommander(deck.format)) : (["main"] as DeckBoard[])), [deck]);

  // ---- searching ---------------------------------------------------------
  const runSearch = useCallback((raw: string) => {
    const q = normalizeAddQuery(raw);
    if (searched.current === q) return;
    searched.current = q;
    const controller = new AbortController();
    const long = q.length >= ADD_SEARCH_MIN_CHARS;
    setSections({
      mine: { status: "loading" },
      community: long ? { status: "loading" } : { status: "idle" },
      real: long ? { status: "loading" } : { status: "idle" },
    });
    if (!long) {
      setCommunity([]);
      setReal([]);
    }
    const settle = (key: SectionKey, state: SectionState) => {
      if (searched.current !== q) return;
      setSections((prev) => ({ ...prev, [key]: state }));
    };
    void fetch(`/api/decks/add-search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as { ok: boolean; mine?: AddCandidate[]; community?: AddCandidate[]; error?: string };
        if (searched.current !== q) return;
        if (!response.ok || !body.ok) {
          settle("mine", { status: "error", error: body.error ?? "Couldn't search your cards." });
          if (long) settle("community", { status: "error", error: body.error ?? "Couldn't search PipGlyph cards." });
          return;
        }
        setMine(body.mine ?? []);
        setCommunity(body.community ?? []);
        settle("mine", { status: "done" });
        if (long) settle("community", { status: "done" });
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === "AbortError") return;
        settle("mine", { status: "error", error: "Couldn't search your cards." });
        if (long) settle("community", { status: "error", error: "Couldn't search PipGlyph cards." });
      });
    if (long) {
      void fetch(`/api/scryfall/search?q=${encodeURIComponent(q)}&limit=${REAL_RESULTS_ASKED}&order=edhrec`, { signal: controller.signal })
        .then(async (response) => {
          const body = (await response.json()) as { ok: boolean; results?: RealCard[]; error?: string };
          if (searched.current !== q) return;
          if (!response.ok || !body.ok) {
            settle("real", {
              status: "error",
              error: response.status === 429 ? (body.error ?? "Real-card search is busy — try again in a minute.") : (body.error ?? "Couldn't reach Scryfall."),
            });
            return;
          }
          setReal(rankRealCards(body.results ?? [], q));
          settle("real", { status: "done" });
        })
        .catch((error: unknown) => {
          if ((error as { name?: string })?.name === "AbortError") return;
          settle("real", { status: "error", error: "Couldn't reach Scryfall." });
        });
    }
    return controller;
  }, []);

  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      const next = normalizeAddQuery(query);
      if (searched.current === next) return;
      controllerRef.current?.abort();
      controllerRef.current = runSearch(query) ?? null;
    }, searched.current === null ? 0 : SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [open, query, runSearch]);
  useEffect(() => () => controllerRef.current?.abort(), []);

  // ---- the options, in section order --------------------------------------
  const options = useMemo<AddOption[]>(() => {
    if (!deck) return [];
    const fromCard = (section: SectionKey) => (candidate: AddCandidate): AddOption => {
      const { card, maker, ownerSymbols } = candidate;
      return {
        key: `${section}:${card.id}`,
        section,
        name: card.title,
        meta: maker ? `by @${maker}` : card.visibility === "public" ? null : card.visibility === "private" ? "Private" : "Unlisted",
        cost: card.cost ?? null,
        ...(ownerSymbols ? { costPictures: ownerSymbols.pictures } : {}),
        picture: cardThumb(candidate),
        ...(isLandscapeFrame(card.frame_style) ? { pictureLandscape: true as const } : {}),
        inDeck: inDeckLabel(inDeckCountForCard(entries, card.id)),
        pick: { kind: "card", cardId: card.id, title: card.title },
        // Already in the deck: one copy more of a card it masks already —
        // nothing new to ask.
        ...(!maker && card.visibility === "private" && !entries.some((row) => row.card_id?.toLowerCase() === card.id.toLowerCase())
          ? { privateOwn: true as const }
          : {}),
        // Drawn where it lands: a dungeon with the deck's dungeons (0221).
        preview: (to) => ({
          entry: pendingEntry(deck.id, routedBoard(to, entryDungeonFacts({ card })), {
            name: card.title,
            card_id: card.id,
            source: "link",
          }),
          card,
          cardOwner: maker ? { username: maker } : null,
          ...(ownerSymbols ? { ownerSymbols } : {}),
        }),
      };
    };
    const fromReal = (card: RealCard): AddOption => ({
      key: `real:${card.id}`,
      section: "real",
      name: card.name,
      meta: [card.type_line, card.set?.toUpperCase()].filter(Boolean).join(" · ") || null,
      cost: card.mana_cost,
      picture: entryPrintingImage(scryfallPictureAt(card.print_url, "small"), "small"),
      inDeck: inDeckLabel(inDeckCountForName(entries, card.name)),
      pick: { kind: "printing", scryfallId: card.id, name: card.name },
      preview: (to) => ({
        entry: pendingEntry(deck.id, routedBoard(to, entryDungeonFacts({ scryfallId: card.id, typeLine: card.type_line })), {
          name: card.name,
          scryfall_id: card.id,
          type_line: card.type_line,
          mana_cost: card.mana_cost,
          rarity: card.rarity,
          image_url: scryfallPictureAt(card.print_url, "normal"),
          source: "import",
        }),
        card: null,
        cardOwner: null,
      }),
    });
    return [...mine.map(fromCard("mine")), ...community.map(fromCard("community")), ...real.map(fromReal)];
  }, [community, deck, entries, mine, real]);

  // The highlighted result: the one the arrows (or the pointer) chose while
  // it is still there, else the first — so results that arrive are
  // highlighted from their first, and Enter always has one to add.
  const activeOption = open ? (options.find((option) => option.key === active) ?? options[0] ?? null) : null;
  const activeKey = activeOption?.key ?? null;
  useEffect(() => {
    if (!activeKey) return;
    document.getElementById(`${baseId}-${activeKey}`)?.scrollIntoView({ block: "nearest" });
  }, [activeKey, baseId]);

  // ---- adding ------------------------------------------------------------
  // The maker's private card into a deck others can open (TODO DK0.13): the
  // question waiting on them, and the add it holds.
  const [offer, setOffer] = useState<{ option: AddOption; board: DeckBoard; blockedReason?: string } | null>(null);
  // "Add N" holding for the private-card question: the batch and the cards asked about.
  const [batchOffer, setBatchOffer] = useState<{ options: AddOption[]; board: DeckBoard; cards: PrivateOfferCard[] } | null>(null);
  const settle = (key: string) =>
    setAdding((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  const commitAdd = useCallback(
    async (option: AddOption, to: DeckBoard, privateCard: "keep" | "publish") => {
      if (!editor) return;
      const result = await editor.add(option.pick, to, option.preview(to), privateCard);
      settle(option.key);
      if (result.ok) {
        // A ticked card added alone is in the deck now: its tick goes, or a
        // later "Add N" would add a second copy.
        setTicked((prev) => {
          if (!prev.has(option.key)) return prev;
          const next = new Map(prev);
          next.delete(option.key);
          return next;
        });
        const made = result.published ? "Made public and added" : "Added";
        editor.announce(
          result.board === DUNGEON_BOARD
            ? `${made} ${option.name} with the deck's dungeons — listed, never counted.`
            : result.merged
              ? `${option.name}: one more on ${boardPhrase(result.board)} — ${result.quantity} now.`
              : `${made} ${option.name} to ${boardPhrase(result.board)}.`,
        );
      } else {
        // Said by the editor's toast too; kept here, next to the box.
        setNotice(result.error);
      }
    },
    [editor],
  );
  const addOption = useCallback(
    async (option: AddOption) => {
      if (!editor || adding.has(option.key) || offer || batchOffer) return;
      setAdding((prev) => new Set(prev).add(option.key));
      setNotice(null);
      if (option.privateOwn && option.pick.kind === "card" && deckShowsPrivateCards(editor.deck.visibility)) {
        // Asked of the server (the card's row, its text): the add is drawn
        // only once the maker has answered.
        let asked: Awaited<ReturnType<typeof privateCardOfferAction>>;
        try {
          asked = await privateCardOfferAction({ deckId: editor.deck.id, cardIds: [option.pick.cardId] });
        } catch {
          asked = { ok: false, error: "Couldn't reach the server. Try again." };
        }
        if (!asked.ok) {
          settle(option.key);
          setNotice(asked.error);
          return;
        }
        const card = asked.cards[0];
        if (card) {
          setOffer({ option, board, ...(card.blockedReason ? { blockedReason: card.blockedReason } : {}) });
          return;
        }
      }
      await commitAdd(option, board, "keep");
    },
    [adding, batchOffer, board, commitAdd, editor, offer],
  );

  // ---- ticking, and "Add N" (TODO DK5.17) ------------------------------
  const toggleTick = (option: AddOption) => {
    const next = new Map(ticked);
    const on = !next.has(option.key);
    if (on) {
      if (next.size >= MAX_ADD_BATCH) {
        editor?.announce(`At most ${MAX_ADD_BATCH} cards at a time — add these first.`);
        return;
      }
      next.set(option.key, option);
    } else next.delete(option.key);
    setTicked(next);
    editor?.announce(`${option.name} ${on ? "ticked" : "unticked"}. ${next.size} ticked.`);
  };
  const clearTicks = () => {
    setTicked(new Map());
    editor?.announce("Ticks cleared.");
    inputRef.current?.focus({ preventScroll: true });
  };
  const commitBatch = useCallback(
    async (options: AddOption[], to: DeckBoard, publish: string[]) => {
      if (!editor) return;
      const result = await editor.addMany(
        options.map((option) => ({ pick: option.pick, preview: option.preview(to) })),
        to,
        publish,
      );
      setAdding((prev) => {
        const next = new Set(prev);
        for (const option of options) next.delete(option.key);
        return next;
      });
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      const landed = options.filter((_, index) => result.results[index]?.ok);
      const refused = options.flatMap((option, index) => {
        const row = result.results[index];
        return row && !row.ok ? [{ option, error: row.error }] : [];
      });
      setTicked((prev) => {
        const next = new Map(prev);
        for (const option of landed) next.delete(option.key);
        return next;
      });
      const where = boardPhrase(to);
      const added =
        landed.length === 0
          ? "Nothing added."
          : refused.length === 0
            ? `Added ${landed.length === 1 ? landed[0]!.name : `${landed.length} cards`} to ${where}.`
            : `Added ${landed.length} of ${options.length} cards to ${where}.`;
      const why = refused.map(({ option, error }) => `${option.name}: ${error}`).join(" ");
      editor.announce(why ? `${added} ${why}` : added);
      setNotice(why || null);
      // The last tick gone, "Add N" goes with it: the focus to the box.
      if (refused.length === 0) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    },
    [editor],
  );
  const addTicked = useCallback(async () => {
    if (!editor || ticked.size === 0 || offer || batchOffer) return;
    const options = [...ticked.values()].filter((option) => !adding.has(option.key));
    if (options.length === 0) return;
    setAdding((prev) => {
      const next = new Set(prev);
      for (const option of options) next.add(option.key);
      return next;
    });
    setNotice(null);
    const asking = deckShowsPrivateCards(editor.deck.visibility)
      ? options.flatMap((option) => (option.privateOwn && option.pick.kind === "card" ? [option.pick.cardId] : []))
      : [];
    if (asking.length > 0) {
      let asked: Awaited<ReturnType<typeof privateCardOfferAction>>;
      try {
        asked = await privateCardOfferAction({ deckId: editor.deck.id, cardIds: asking });
      } catch {
        asked = { ok: false, error: "Couldn't reach the server. Try again." };
      }
      if (!asked.ok) {
        setAdding((prev) => {
          const next = new Set(prev);
          for (const option of options) next.delete(option.key);
          return next;
        });
        setNotice(asked.error);
        return;
      }
      if (asked.cards.length > 0) {
        const titleOf = (cardId: string) => options.find((option) => option.pick.kind === "card" && option.pick.cardId === cardId)?.name ?? null;
        setBatchOffer({
          options,
          board,
          cards: asked.cards.map((card) => ({ cardId: card.cardId, title: titleOf(card.cardId), ...(card.blockedReason ? { blockedReason: card.blockedReason } : {}) })),
        });
        return;
      }
    }
    await commitBatch(options, board, []);
  }, [adding, batchOffer, board, commitBatch, editor, offer, ticked]);
  const answerBatchOffer = (choice: "publish" | "keep" | "cancel") => {
    const held = batchOffer;
    setBatchOffer(null);
    if (!held) return;
    if (choice === "cancel") {
      setAdding((prev) => {
        const next = new Set(prev);
        for (const option of held.options) next.delete(option.key);
        return next;
      });
      editor?.announce("Nothing added. The cards are still ticked.");
      return;
    }
    // "Make public": every card asked about that CAN go public; one its
    // text keeps private is added as it is.
    const publish = choice === "publish" ? held.cards.filter((card) => !card.blockedReason).map((card) => card.cardId) : [];
    void commitBatch(held.options, held.board, publish);
  };
  const answerOffer = (choice: "publish" | "keep" | "cancel") => {
    const held = offer;
    setOffer(null);
    if (!held) return;
    if (choice === "cancel") {
      settle(held.option.key);
      editor?.announce(`${held.option.name} not added.`);
      return;
    }
    void commitAdd(held.option, held.board, choice);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const index = activeOption ? options.indexOf(activeOption) : -1;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (options.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = index < 0 ? (step > 0 ? 0 : options.length - 1) : (index + step + options.length) % options.length;
      setActive(options[next]!.key);
      setNavigating(true);
      return;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      if (ticked.size === 0) return;
      event.preventDefault();
      void addTicked();
      return;
    }
    if (event.key === "Enter") {
      if (!open || !activeOption) return;
      event.preventDefault();
      void addOption(activeOption);
      return;
    }
    if (event.key === " " && navigating && open && activeOption && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      toggleTick(activeOption);
      return;
    }
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
      } else if (query) {
        event.preventDefault();
        setQuery("");
      }
    }
  };

  // ---- "/" and the page's doors -----------------------------------------
  const focusBox = useCallback((to?: DeckBoard) => {
    if (to) setBoard(to);
    const input = inputRef.current;
    if (!input) return;
    input.scrollIntoView({ block: "center", behavior: "smooth" });
    input.focus({ preventScroll: true });
    setOpen(true);
  }, []);
  useEffect(() => {
    if (!editor) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!isAddBoxShortcut(event)) return;
      if (document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open], [role=menu]")) return;
      event.preventDefault();
      focusBox();
    };
    const onTool = (event: Event) => {
      const tool = (event as CustomEvent<{ tool?: string }>).detail?.tool;
      if (tool === "add") focusBox();
      else if (tool === "add-commander") focusBox("commander");
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(DECK_TOOL_EVENT, onTool);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(DECK_TOOL_EVENT, onTool);
    };
  }, [editor, focusBox]);

  if (!editor || !deck) return null;

  const grouped = (["mine", "community", "real"] as const).map((key) => ({
    key,
    options: options.filter((option) => option.section === key),
  }));
  const anyOption = grouped.some(({ options: list }) => list.length > 0);
  const notes = grouped.flatMap(({ key, options: list }) => {
    const state = sections[key];
    if (list.length > 0) return [];
    if (state.status === "loading") return [{ key, text: `${SECTION_LABELS[key]}: searching…` }];
    if (state.status === "error") return [{ key, text: `${SECTION_LABELS[key]}: ${state.error}` }];
    if (state.status === "done") return [{ key, text: `${SECTION_LABELS[key]}: no matches.` }];
    if (key !== "mine" && normalizeAddQuery(query).length < ADD_SEARCH_MIN_CHARS) {
      return [{ key, text: `${SECTION_LABELS[key]}: type ${ADD_SEARCH_MIN_CHARS} letters or more.` }];
    }
    return [];
  });
  const summary = open
    ? grouped
        .map(({ key, options: list }) => (list.length > 0 ? `${list.length} in ${SECTION_LABELS[key]}` : null))
        .filter(Boolean)
        .join(", ")
    : "";
  const expanded = open;

  // The count, "Add N" and "Clear ticks" (TODO DK5.17): under the box while
  // the list is closed, the list panel's footer while it is open. In the
  // panel the buttons are for the pointer (tabIndex -1): the focus stays in
  // the box, whose Ctrl / ⌘ Enter adds them, and Tab leaves as it always
  // did — to the board picker, then this bar, under the box again.
  const tickedBar = (place: "panel" | "below") => {
    const inPanel = place === "panel";
    return (
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 text-xs text-muted",
          inPanel && "shrink-0 border-t border-border/60 bg-surface px-2.5 py-2",
        )}
        data-testid="deck-add-ticked"
        data-place={place}
      >
        <span>
          <span className="font-medium text-foreground tabular-nums">{ticked.size}</span> ticked
          <span className="sr-only">: {[...ticked.values()].map((option) => option.name).join(", ")}</span>
        </span>
        <button
          type="button"
          tabIndex={inPanel ? -1 : undefined}
          onClick={() => void addTicked()}
          disabled={[...ticked.keys()].every((key) => adding.has(key))}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/60 bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60 disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Add {ticked.size} to {DECK_BOARD_LABELS[board]}
        </button>
        <button
          type="button"
          tabIndex={inPanel ? -1 : undefined}
          onClick={clearTicks}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-border px-3 text-xs font-medium text-muted transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
          Clear ticks
        </button>
        {inPanel ? (
          // Said to a screen reader by the box's own hint.
          <span aria-hidden className="ml-auto inline-flex items-center gap-1 text-[11px] text-subtle pointer-coarse:hidden">
            <kbd className="rounded border border-border px-1 font-mono">Ctrl / ⌘ Enter</kbd> adds them
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
          <input
            ref={inputRef}
            id={DECK_ADD_INPUT_ID}
            type="text"
            role="combobox"
            aria-label="Add cards"
            aria-describedby={`${baseId}-hint`}
            aria-expanded={expanded}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={expanded && activeOption ? `${baseId}-${activeOption.key}` : undefined}
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder={roomy ? "Add cards — search your cards, PipGlyph cards and real cards" : "Search cards to add"}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              setNavigating(false);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            // A click on a result keeps the focus here (the list's
            // mousedown is cancelled); any other blur closes the list.
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            className="h-11 w-full rounded-md border border-border bg-background/60 pl-9 pr-12 text-sm text-foreground placeholder:text-subtle focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/50"
          />
          <kbd aria-hidden className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 font-mono text-[11px] text-subtle sm:block">
            /
          </kbd>
          <div
            hidden={!expanded}
            className="absolute inset-x-0 top-full z-40 mt-1 flex flex-col overflow-hidden rounded-md border border-border bg-surface shadow-2xl"
            // A click on a result must not take the focus off the input.
            onMouseDown={(event) => event.preventDefault()}
          >
            {/* The listbox IS the scroller (a scrolling box around it is a
                region no key reaches — the input's arrows move the
                highlight, and the highlighted option scrolls into view);
                the sections' notes sit under it, outside. */}
            <div
              id={listId}
              role="listbox"
              aria-label="Cards to add"
              aria-multiselectable="true"
              className={cn("max-h-[min(55vh,25rem)] overflow-y-auto", anyOption ? "p-1" : "p-0")}
            >
              {grouped.map(({ key, options: list }) =>
                list.length === 0 ? null : (
                  <div key={key} role="group" aria-labelledby={`${baseId}-section-${key}`} className="py-1">
                    <div
                      id={`${baseId}-section-${key}`}
                      role="presentation"
                      className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-subtle"
                    >
                      {SECTION_LABELS[key]}
                    </div>
                    {list.map((option) => {
                      // The highlight (the arrows', the pointer's) and the
                      // tick are two things: aria-selected is the tick.
                      const highlighted = option.key === activeOption?.key;
                      const isTicked = ticked.has(option.key);
                      const busy = adding.has(option.key);
                      return (
                        <div
                          key={option.key}
                          id={`${baseId}-${option.key}`}
                          role="option"
                          aria-selected={isTicked}
                          aria-label={[option.name, option.meta, option.inDeck].filter(Boolean).join(", ")}
                          data-highlighted={highlighted ? "" : undefined}
                          onClick={() => void addOption(option)}
                          onMouseMove={() => {
                            if (!highlighted) setActive(option.key);
                          }}
                          className={cn(
                            "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm",
                            highlighted ? "bg-primary/15 text-foreground ring-1 ring-inset ring-primary/40" : "text-foreground hover:bg-elevated",
                          )}
                        >
                          {/* The tick box: a click here ticks; anywhere else
                              on the row adds this card alone. */}
                          <span
                            aria-hidden
                            data-tick=""
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleTick(option);
                            }}
                            className={cn(
                              "-my-1 -ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-elevated",
                            )}
                          >
                            <span
                              className={cn(
                                "flex h-4 w-4 items-center justify-center rounded border",
                                isTicked ? "border-primary-bright bg-primary text-white" : "border-border-strong bg-background/60",
                              )}
                            >
                              {isTicked ? <Check className="h-3 w-3" /> : null}
                            </span>
                          </span>
                          {option.picture ? (
                            // A 600 px thumb or Scryfall's small picture; a
                            // split or battle upright, as every tile.
                            <RowCardImage
                              src={option.picture}
                              upright={Boolean(option.pictureLandscape)}
                              className="h-10 w-7 shrink-0 rounded-sm bg-[#101015]"
                            />
                          ) : (
                            <span aria-hidden className="h-10 w-7 shrink-0 rounded-sm bg-elevated" />
                          )}
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-medium">{option.name}</span>
                            {option.meta ? <span className="truncate text-xs text-muted">{option.meta}</span> : null}
                          </span>
                          {option.cost ? <ManaCostGlyphs cost={option.cost} size="sm" overrides={option.costPictures} /> : null}
                          {option.inDeck ? (
                            <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">{option.inDeck}</span>
                          ) : null}
                          <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center text-primary-bright">
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : highlighted ? <Plus className="h-4 w-4" /> : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ),
              )}
            </div>
            {notes.length > 0 ? (
              <ul className={cn("flex shrink-0 flex-col gap-0.5 px-3.5 py-2 text-xs text-muted", anyOption && "border-t border-border/60")}>
                {notes.map((note) => (
                  <li key={note.key} className="flex items-center gap-1.5">
                    {sections[note.key].status === "loading" ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null}
                    {note.text}
                  </li>
                ))}
              </ul>
            ) : null}
            {/* The ticks' footer: beside the listbox, never an option in it.
                Always in view (the listbox above it scrolls); its mousedown
                is the panel's, cancelled, so a click keeps the box open. */}
            {expanded && ticked.size > 0 ? tickedBar("panel") : null}
          </div>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-xs font-medium text-muted">
          Add to
          <select
            value={board}
            onChange={(event) => setBoard(event.target.value as DeckBoard)}
            className="h-11 rounded-md border border-border bg-background/60 px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/50 sm:h-9"
          >
            {boards.map((value) => (
              <option key={value} value={value}>
                {DECK_BOARD_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        {/* What each board is (TODO DK11 (c)) — outside the label, whose
            click would open the select. */}
        <span className="hidden sm:inline-flex">
          <BoardsHelp boards={boards} />
        </span>
      </div>
      {/* Closed, the ticks' bar sits under the box; open, it is the list
          panel's footer (the list would cover it here). */}
      {!expanded && ticked.size > 0 ? tickedBar("below") : null}
      <p id={`${baseId}-hint`} className="sr-only">
        Type to search. Up and down arrows move through the results; Enter adds the highlighted card to the {DECK_BOARD_LABELS[board]}. After
        moving with the arrows, Space ticks or unticks the highlighted card; Control Enter adds every ticked card.
      </p>
      {notice ? (
        <p className="text-xs text-danger" data-testid="deck-add-notice">
          {notice}
        </p>
      ) : null}

      <p role="status" className="sr-only">
        {summary ? `Results: ${summary}.` : ""}
      </p>
      <PrivateCardOfferDialog
        open={offer !== null}
        deckTitle={editor?.deck.title ?? ""}
        cards={
          offer && offer.option.pick.kind === "card"
            ? [{ cardId: offer.option.pick.cardId, title: offer.option.name, blockedReason: offer.blockedReason }]
            : []
        }
        onChoose={answerOffer}
        fallbackFocus={() => inputRef.current}
      />
      <PrivateCardOfferDialog
        open={batchOffer !== null}
        deckTitle={editor?.deck.title ?? ""}
        cards={batchOffer?.cards ?? []}
        onChoose={answerBatchOffer}
        fallbackFocus={() => inputRef.current}
      />
    </div>
  );
}

/** What each board the box can add to is, in one box (TODO DK11 (c)). */
function BoardsHelp({ boards }: { boards: readonly DeckBoard[] }) {
  return (
    <InfoTip label="About the boards" side="bottom" align="end" className="w-80">
      <ul className="flex flex-col gap-1.5">
        {boards.map((board) => (
          <li key={board}>
            <span className="font-semibold text-foreground">{BOARD_HELP[board].title}:</span> {BOARD_HELP[board].body}{" "}
            {BOARD_HELP[board].counts}
          </li>
        ))}
      </ul>
    </InfoTip>
  );
}
