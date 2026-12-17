// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dynamicReady } from "@/tests/stubs/next-dynamic";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// ---------------------------------------------------------------------------
// The owner's deck page as an editor (TODO DK5 part 2 — DK5.2 / DK5.4 /
// DK5.5 / DK5.8 / DK5.10): every edit drawn at once and rolled back — and
// said — when the server refuses it or never answers; ONE batch write a
// change (a selection's too); the entry keys only on a focused card; Remove
// with an Undo that puts the lines back through the restore action; every
// Edit with its way back; and the add box, an ARIA combobox whose Enter adds
// the highlighted result to the board it names.
// ---------------------------------------------------------------------------

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span aria-label={alt} /> }));
const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/creator/card-glossary", () => ({ CardGlossary: () => null }));
vi.mock("@/components/cards/card-preview", () => ({ CardPreview: () => <div data-testid="live-preview" /> }));
const actions = vi.hoisted(() => ({
  updateDeckEntriesAction: vi.fn(),
  removeDeckEntriesAction: vi.fn(),
  restoreDeckEntriesAction: vi.fn(),
  linkDeckCardAction: vi.fn(),
  unlinkDeckCardAction: vi.fn(),
  listMyCardsLiteAction: vi.fn(async () => ({ ok: true, cards: [] })),
}));
vi.mock("@/lib/decks/card-actions", () => actions);
const adds = vi.hoisted(() => ({ addToDeckAction: vi.fn(), addManyToDeckAction: vi.fn() }));
vi.mock("@/lib/decks/add-actions", () => adds);
const offers = vi.hoisted(() => ({ privateCardOfferAction: vi.fn() }));
vi.mock("@/lib/decks/membership-actions", () => offers);

import { DeckCardList } from "@/components/decks/deck-card-list";
import type { DeckItem } from "@/lib/decks/queries";
import { DUNGEON_ENTRY_NOTE, dungeonEntriesKeptMessage } from "@/lib/decks/deck-dungeons";

// The owner's parts are `next/dynamic` chunks: in before any test draws.
beforeAll(() => dynamicReady());

const DECK = { id: "33333333-3333-4333-8333-333333333333", slug: "ness", title: "Ness", format: "casual" as const };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function entry(n: number, over: Record<string, unknown> = {}) {
  return {
    id: id(n),
    deck_id: DECK.id,
    board: "main",
    quantity: 1,
    position: n,
    card_id: null,
    scryfall_id: `sf-${n}`,
    source: "import",
    name: `Card ${n}`,
    set_code: "dom",
    collector_number: String(n),
    type_line: "Instant",
    mana_cost: "{R}",
    mana_value: 1,
    color_identity: ["R"],
    rarity: "common",
    image_url: null,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    ...over,
  };
}
const item = (n: number, over: Record<string, unknown> = {}) => ({ entry: entry(n, over), card: null, cardOwner: null }) as unknown as DeckItem;

const BOLT = () => item(1, { name: "Lightning Bolt", quantity: 2 });
const RING = () => item(2, { name: "Sol Ring", type_line: "Artifact", mana_cost: "{1}" });

function deckPage(items: DeckItem[] = [BOLT(), RING()], deck: typeof DECK & { visibility?: "public" | "unlisted" | "private" } = DECK) {
  return render(
    <DeckCardList
      items={items}
      ownerUsername="kesh"
      canManage
      deck={deck}
      initialPrefs={{ view: "list", group: "none", sort: "name" }}
      summary={{ format: "casual", analytics: { total: 3, byBoard: { main: 3, side: 0, maybe: 0, commander: 0, companion: 0, dungeon: 0 }, averageManaValue: 1, totalManaValue: 3, lands: 0 }, formatIssues: [] }}
    />,
  );
}

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const copiesOf = (name: string) => within(screen.getByRole("group", { name: `Copies of ${name}` }));
const shownCount = (name: string) => copiesOf(name).getByText(/\d+ cop(y|ies)/).textContent;
const status = () => screen.getByTestId("deck-editor-status").textContent;
const flush = () => act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.pipglyph.com");
  for (const fn of [...Object.values(actions), ...Object.values(adds), ...Object.values(offers), ...Object.values(router), toast.error, toast.warning, toast.info, toast]) fn.mockReset?.();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("instant saves (DK5.8)", () => {
  it("draws a stepper's change at once and sends ONE batch write — the server's rows then replace it", async () => {
    const write = deferred<{ ok: true; entries: unknown[] }>();
    actions.updateDeckEntriesAction.mockReturnValue(write.promise);
    const page = deckPage();
    expect(shownCount("Lightning Bolt")).toBe("2 copies");
    await act(async () => {
      fireEvent.click(copiesOf("Lightning Bolt").getByRole("button", { name: "One more" }));
    });
    // Drawn before the server answers, and said.
    expect(shownCount("Lightning Bolt")).toBe("3 copies");
    await flush();
    expect(status()).toBe("Lightning Bolt: 3 copies.");
    expect(actions.updateDeckEntriesAction).toHaveBeenCalledWith({ deckId: DECK.id, updates: [{ id: id(1), quantity: 3 }] });
    // On its way: the stepper says it's busy, and leaving the page asks first.
    expect(screen.getByRole("group", { name: "Copies of Lightning Bolt" }).getAttribute("aria-busy")).toBe("true");
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    // The revalidated page brings the new rows with the answer.
    await act(async () => {
      page.rerender(
        <DeckCardList
          items={[item(1, { name: "Lightning Bolt", quantity: 3 }), RING()]}
          ownerUsername="kesh"
          canManage
          deck={DECK}
          initialPrefs={{ view: "list", group: "none", sort: "name" }}
        />,
      );
      write.resolve({ ok: true, entries: [] });
    });
    expect(shownCount("Lightning Bolt")).toBe("3 copies");
    expect(router.refresh).not.toHaveBeenCalled();
    // Saved: nothing to warn about.
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it("a refusal rolls the card back to what the server holds — and says so, never silently", async () => {
    actions.updateDeckEntriesAction.mockResolvedValue({ ok: false, error: "Deck not found or not yours." });
    deckPage();
    await act(async () => {
      fireEvent.click(copiesOf("Lightning Bolt").getByRole("button", { name: "One more" }));
    });
    await flush();
    expect(shownCount("Lightning Bolt")).toBe("2 copies");
    expect(toast.error).toHaveBeenCalledWith("Couldn't change Lightning Bolt — back to what it was.", {
      description: "Deck not found or not yours.",
    });
    expect(status()).toContain("Deck not found or not yours.");
    // A refusal is an answer: the server's state is known.
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("entries another tab removed: the refusal is said AND the page asks for the deck again", async () => {
    actions.updateDeckEntriesAction.mockResolvedValue({ ok: false, error: "Those cards are no longer in the deck.", stale: true });
    deckPage();
    await act(async () => {
      fireEvent.click(copiesOf("Lightning Bolt").getByRole("button", { name: "One more" }));
    });
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Couldn't change Lightning Bolt — back to what it was.", {
      description: "Those cards are no longer in the deck.",
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("a request that never answers rolls back too, and asks the server again (its state is unknown)", async () => {
    actions.updateDeckEntriesAction.mockRejectedValue(new Error("Failed to fetch"));
    deckPage();
    await act(async () => {
      fireEvent.click(copiesOf("Sol Ring").getByRole("button", { name: "One more" }));
    });
    await flush();
    expect(shownCount("Sol Ring")).toBe("1 copy");
    expect(toast.error).toHaveBeenCalledWith("Couldn't change Sol Ring — back to what it was.", {
      description: "The change didn't reach the server — check your connection.",
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("presses made while a write is on its way wait in line, and the waiting ones collapse into the newest", async () => {
    const first = deferred<{ ok: true; entries: unknown[] }>();
    actions.updateDeckEntriesAction.mockReturnValueOnce(first.promise).mockResolvedValue({ ok: true, entries: [] });
    deckPage();
    const more = () => copiesOf("Lightning Bolt").getByRole("button", { name: "One more" });
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        fireEvent.click(more());
      });
    }
    expect(shownCount("Lightning Bolt")).toBe("6 copies");
    expect(actions.updateDeckEntriesAction).toHaveBeenCalledTimes(1);
    await act(async () => {
      first.resolve({ ok: true, entries: [] });
    });
    await flush();
    // The first, then ONE for the three that waited: the newest value.
    expect(actions.updateDeckEntriesAction).toHaveBeenCalledTimes(2);
    expect(actions.updateDeckEntriesAction).toHaveBeenLastCalledWith({ deckId: DECK.id, updates: [{ id: id(1), quantity: 6 }] });
  });

  it("− at one copy never writes: it says Remove is the way out", async () => {
    deckPage();
    const fewer = copiesOf("Sol Ring").getByRole("button", { name: /^One fewer/ });
    expect(fewer.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(fewer);
    expect(actions.updateDeckEntriesAction).not.toHaveBeenCalled();
  });
});

describe("the entry keys (DK5.4) — only on a focused card", () => {
  const opener = (name: RegExp) => screen.getByRole("button", { name });

  it("+ and − change the count, S sends the card to the sideboard, M opens the Move menu", async () => {
    actions.updateDeckEntriesAction.mockReturnValue(new Promise(() => {}));
    deckPage();
    const bolt = opener(/^Lightning Bolt, 2 copies/);
    bolt.focus();
    await act(async () => {
      fireEvent.keyDown(bolt, { key: "+" });
    });
    expect(actions.updateDeckEntriesAction).toHaveBeenLastCalledWith({ deckId: DECK.id, updates: [{ id: id(1), quantity: 3 }] });
    const ring = opener(/^Sol Ring, 1 copy/);
    await act(async () => {
      fireEvent.keyDown(ring, { key: "s" });
    });
    expect(actions.updateDeckEntriesAction).toHaveBeenLastCalledWith({ deckId: DECK.id, updates: [{ id: id(2), board: "side" }] });
    await act(async () => {
      fireEvent.keyDown(opener(/^Lightning Bolt/), { key: "m" });
    });
    const menu = await screen.findByRole("menu", { name: "Move Lightning Bolt" });
    expect(within(menu).getAllByRole("menuitemradio").map((el) => [el.textContent, el.getAttribute("aria-checked")])).toEqual([
      ["Mainboard", "true"],
      ["Sideboard", "false"],
      ["Maybeboard", "false"],
      ["Companion", "false"],
    ]);
  });

  it("− at one copy is said, never sent; a key with Ctrl or ⌘ is the browser's", async () => {
    deckPage();
    const ring = opener(/^Sol Ring/);
    await act(async () => {
      fireEvent.keyDown(ring, { key: "-" });
    });
    await flush();
    expect(status()).toBe("Sol Ring: one copy is the fewest — remove it from its menu.");
    await act(async () => {
      fireEvent.keyDown(ring, { key: "+", ctrlKey: true });
      fireEvent.keyDown(ring, { key: "s", metaKey: true });
    });
    expect(actions.updateDeckEntriesAction).not.toHaveBeenCalled();
  });

  it("a visitor's cards take no keys", () => {
    render(<DeckCardList items={[BOLT()]} ownerUsername="kesh" canManage={false} initialPrefs={{ view: "list", group: "none", sort: "name" }} />);
    fireEvent.keyDown(screen.getByRole("button", { name: /^Lightning Bolt/ }), { key: "+" });
    expect(actions.updateDeckEntriesAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: /^Copies of/ })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Add cards" })).toBeNull();
  });
});

describe("Remove, with an Undo (DK5.4)", () => {
  it("takes the card out at once; the toast's Undo puts the lines back through the restore action", async () => {
    const removed = { id: id(2), name: "Sol Ring", board: "main", quantity: 1, scryfallId: "sf-2", cardId: null, source: "import" };
    actions.removeDeckEntriesAction.mockResolvedValue({ ok: true, removed: [removed] });
    actions.restoreDeckEntriesAction.mockResolvedValue({ ok: true, restored: [{ from: id(2), to: id(9) }] });
    deckPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "More for Sol Ring" }));
    });
    const menu = await screen.findByRole("menu", { name: "Sol Ring: actions" });
    // Edit, with its way back to this card on the deck (DK5.5).
    expect(within(menu).getByRole("menuitem", { name: "Customize" }).getAttribute("href")).toBe(
      `/create?deckCard=${id(2)}&returnTo=${encodeURIComponent(`/deck/ness#entry-${id(2)}`)}`,
    );
    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Remove" }));
    });
    await flush();
    expect(screen.queryByRole("button", { name: /^Sol Ring/ })).toBeNull();
    expect(actions.removeDeckEntriesAction).toHaveBeenCalledWith({ deckId: DECK.id, entryIds: [id(2)] });
    expect(toast).toHaveBeenCalledWith("Removed Sol Ring.", expect.objectContaining({ duration: 8000 }));
    const undo = (toast.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action;
    await act(async () => {
      undo.onClick();
    });
    await flush();
    expect(actions.restoreDeckEntriesAction).toHaveBeenCalledWith({ deckId: DECK.id, entries: [removed] });
    // Undone once: the toast's Undo is spent (the bar's has nothing left).
    await act(async () => {
      undo.onClick();
    });
    expect(actions.restoreDeckEntriesAction).toHaveBeenCalledTimes(1);
  });
});

// TODO 4.86 PR 5, fix round 1 (SF2): a dungeon's row menu offers Customize
// only where the owner's page marked the line (its printing imports as a
// dungeon) — never a door to a card that couldn't take its place.
describe("a dungeon's row menu", () => {
  const tomb = (over: Record<string, unknown> = {}) =>
    ({ ...item(3, { name: "Tomb of Annihilation", board: "dungeon", type_line: "Dungeon", mana_cost: null, mana_value: 0, color_identity: [] }), ...over }) as DeckItem;
  const menuOf = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "More for Tomb of Annihilation" }));
    });
    return screen.findByRole("menu", { name: "Tomb of Annihilation: actions" });
  };

  it("no Customize and no Move; Select and Remove stay", async () => {
    deckPage([BOLT(), tomb()]);
    const menu = await menuOf();
    expect(within(menu).queryByRole("menuitem", { name: "Customize" })).toBeNull();
    expect(within(menu).queryByRole("menuitemradio")).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Remove" })).toBeTruthy();
  });

  it("Customize where the page marked it", async () => {
    deckPage([BOLT(), tomb({ dungeonCustomize: true })]);
    const menu = await menuOf();
    expect(within(menu).getByRole("menuitem", { name: "Customize" }).getAttribute("href")).toBe(
      `/create?deckCard=${id(3)}&returnTo=${encodeURIComponent(`/deck/ness#entry-${id(3)}`)}`,
    );
  });
});

describe("the selection and its bulk bar (DK5.4 / DK5.10)", () => {
  it("Select turns every card into its toggle; Move to sends the whole selection in ONE write", async () => {
    actions.updateDeckEntriesAction.mockResolvedValue({ ok: true, entries: [] });
    deckPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Select" }));
    });
    const bolt = screen.getByRole("button", { name: /^Lightning Bolt/ });
    expect(bolt.getAttribute("aria-pressed")).toBe("false");
    expect(bolt.getAttribute("aria-haspopup")).toBeNull();
    await act(async () => {
      fireEvent.click(bolt);
      fireEvent.click(screen.getByRole("button", { name: /^Sol Ring/ }));
    });
    expect(screen.getByRole("button", { name: /^Lightning Bolt/ }).getAttribute("aria-pressed")).toBe("true");
    const bar = screen.getByRole("region", { name: "Selected cards" });
    expect(bar.textContent).toContain("2 selected");
    await act(async () => {
      fireEvent.click(within(bar).getByRole("button", { name: "Move to…" }));
    });
    const menu = await screen.findByRole("menu", { name: "Move the selected cards" });
    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Sideboard" }));
    });
    expect(actions.updateDeckEntriesAction).toHaveBeenCalledTimes(1);
    expect(actions.updateDeckEntriesAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      updates: [
        { id: id(1), board: "side" },
        { id: id(2), board: "side" },
      ],
    });
    // Escape ends the selection.
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("button", { name: /^Lightning Bolt/ }), { key: "Escape" });
    });
    expect(screen.queryByRole("region", { name: "Selected cards" })).toBeNull();
  });

  // TODO 4.86 PR 5, fix round 1 (nit 3): a selection's move leaves its
  // dungeons where they are — and SAYS so, as the row's keys do; a
  // selection of dungeons alone writes nothing and says only that.
  it("Move to with dungeons in the selection: they stay, and the move says so — alone, it writes nothing", async () => {
    actions.updateDeckEntriesAction.mockResolvedValue({ ok: true, entries: [] });
    const tomb = item(3, { name: "Tomb of Annihilation", board: "dungeon", type_line: "Dungeon", mana_cost: null, mana_value: 0, color_identity: [] });
    const mine = item(4, { name: "Lost Mine of Phandelver", board: "dungeon", type_line: "Dungeon", mana_cost: null, mana_value: 0, color_identity: [] });
    deckPage([BOLT(), tomb, mine]);
    const moveSelected = async (names: RegExp[], board: string) => {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Select" }));
      });
      await act(async () => {
        for (const name of names) fireEvent.click(screen.getByRole("button", { name }));
      });
      const bar = screen.getByRole("region", { name: "Selected cards" });
      await act(async () => {
        fireEvent.click(within(bar).getByRole("button", { name: "Move to…" }));
      });
      const menu = await screen.findByRole("menu", { name: "Move the selected cards" });
      await act(async () => {
        fireEvent.click(within(menu).getByRole("menuitemradio", { name: board }));
      });
      await flush();
      await act(async () => {
        fireEvent.keyDown(screen.getByRole("button", { name: names[0] }), { key: "Escape" });
      });
    };

    await moveSelected([/^Tomb of Annihilation/, /^Lost Mine of Phandelver/], "Sideboard");
    expect(actions.updateDeckEntriesAction).not.toHaveBeenCalled();
    expect(status()).toBe(`Tomb of Annihilation and Lost Mine of Phandelver: ${DUNGEON_ENTRY_NOTE}`);

    await moveSelected([/^Lightning Bolt/, /^Tomb of Annihilation/], "Sideboard");
    expect(actions.updateDeckEntriesAction).toHaveBeenCalledTimes(1);
    expect(actions.updateDeckEntriesAction).toHaveBeenCalledWith({ deckId: DECK.id, updates: [{ id: id(1), board: "side" }] });
    expect(status()).toContain(`Tomb of Annihilation: ${DUNGEON_ENTRY_NOTE}`);
  });

  // F3: a line the server left as it is (its card crossed the dungeons' line
  // meanwhile) is said — a toast and the live region — never silent.
  it("lines the server kept as they are are said", async () => {
    const kept = dungeonEntriesKeptMessage(["Lightning Bolt"]);
    actions.updateDeckEntriesAction.mockResolvedValue({ ok: true, entries: [], kept: [{ id: id(1), name: "Lightning Bolt" }], note: kept });
    deckPage();
    await act(async () => {
      fireEvent.click(copiesOf("Sol Ring").getByRole("button", { name: "One more" }));
    });
    await flush();
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(kept));
    expect(status()).toBe(kept);
  });

  it("Done hands the focus to the card picked last — never to <body>; with none picked, to the Select toggle", async () => {
    deckPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Select" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Sol Ring/ }));
      fireEvent.click(screen.getByRole("button", { name: /^Lightning Bolt/ }));
    });
    const done = () => within(screen.getByRole("region", { name: "Selected cards" })).getAllByRole("button", { name: "Done" })[0]!;
    done().focus();
    await act(async () => {
      fireEvent.click(done());
    });
    expect(screen.queryByRole("region", { name: "Selected cards" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Lightning Bolt/ }));

    // Picked and unpicked again: nothing to hand it to but the toggle.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Select" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Sol Ring/ }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Sol Ring/ }));
    });
    done().focus();
    await act(async () => {
      fireEvent.click(done());
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Select" }));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("Shift + click selects without opening the card", async () => {
    deckPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Sol Ring/ }), { shiftKey: true });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Selected cards" }).textContent).toContain("1 selected");
  });
});

describe("the preview pane (DK5.7) — its buttons never act on a card the pointer only crossed", () => {
  const wideScreen = () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(min-width: 80rem)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    window.matchMedia = globalThis.matchMedia;
  };
  const pane = () => screen.getByRole("region", { name: "Card preview" });
  const shown = () => within(pane()).getByRole("heading", { level: 3 }).textContent;
  const opener = (name: RegExp) => screen.getByRole("button", { name });
  const rest = () => act(async () => new Promise((resolve) => setTimeout(resolve, 420)));

  it("a pointer that passes over a card leaves the pane as it was; one that RESTS shows it; the focus shows its card at once", async () => {
    wideScreen();
    deckPage();
    expect(shown()).toBe("Lightning Bolt");
    // Crossing Sol Ring on the way to the pane: no change, even later.
    await act(async () => {
      fireEvent.pointerOver(opener(/^Sol Ring/), { pointerType: "mouse" });
      fireEvent.pointerMove(opener(/^Sol Ring/), { pointerType: "mouse" });
      fireEvent.pointerOut(opener(/^Sol Ring/), { pointerType: "mouse", relatedTarget: pane() });
    });
    await rest();
    expect(shown()).toBe("Lightning Bolt");
    expect(within(pane()).getByRole("group", { name: "Copies of Lightning Bolt" })).toBeTruthy();
    // Resting on it: now it is the pane's card.
    await act(async () => {
      fireEvent.pointerMove(opener(/^Sol Ring/), { pointerType: "mouse" });
    });
    expect(shown()).toBe("Lightning Bolt");
    await rest();
    expect(shown()).toBe("Sol Ring");
    // The keyboard's focus: at once.
    await act(async () => {
      fireEvent.focus(opener(/^Lightning Bolt/));
    });
    expect(shown()).toBe("Lightning Bolt");
  });

  it("while the pane's menu is open, no pointer changes its card", async () => {
    wideScreen();
    deckPage();
    await act(async () => {
      fireEvent.click(within(pane()).getByRole("button", { name: "More for Lightning Bolt" }));
    });
    expect(await screen.findByRole("menu", { name: "Lightning Bolt: actions" })).toBeTruthy();
    await act(async () => {
      fireEvent.pointerMove(opener(/^Sol Ring/), { pointerType: "mouse" });
    });
    await rest();
    expect(shown()).toBe("Lightning Bolt");
  });
});

describe("the add box (DK5.2) — an ARIA combobox", () => {
  const ADD_RESULTS = {
    ok: true,
    mine: [
      {
        card: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", owner_id: "me", slug: "ember-wyrm", title: "Ember Wyrm", visibility: "private", rendered_image_url: null, rendered_thumb_url: null, rendered_back_image_url: null, rendered_back_thumb_url: null, cost: "{3}{R}", card_type: "creature", color_identity: ["red"], frame_style: { template: "m15" } },
        maker: null,
      },
    ],
    community: [],
  };
  const SCRYFALL = { ok: true, results: [{ id: "581b7327-3215-4a4f-b4ae-d9d4002ba882", name: "Sol Ring", type_line: "Artifact", mana_cost: "{1}", rarity: "uncommon", set: "c21", print_url: null }] };

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () => (String(url).startsWith("/api/decks/add-search") ? ADD_RESULTS : SCRYFALL),
      })),
    );
  });

  it("opens on focus, lists its sections, moves the highlight with the arrows and adds it with Enter", async () => {
    adds.addToDeckAction.mockResolvedValue({ ok: true, entryId: id(2), board: "side", quantity: 2, merged: true });
    deckPage();
    const box = screen.getByRole("combobox", { name: "Add cards" });
    expect(box.getAttribute("aria-expanded")).toBe("false");
    await act(async () => {
      box.focus();
      fireEvent.change(box, { target: { value: "sol" } });
    });
    await waitFor(() => expect(screen.getByRole("option", { name: /^Sol Ring/ })).toBeTruthy());
    expect(box.getAttribute("aria-expanded")).toBe("true");
    const list = screen.getByRole("listbox", { name: "Cards to add" });
    expect(within(list).getAllByRole("group").map((group) => group.getAttribute("aria-labelledby") && document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent)).toEqual([
      "My cards",
      "Real cards",
    ]);
    // "In deck ×N" is part of a result's name.
    expect(screen.getByRole("option", { name: /^Sol Ring/ }).getAttribute("aria-label")).toBe("Sol Ring, Artifact · C21, In deck ×1");
    // The first result is highlighted; ↓ moves on.
    const highlighted = () => document.getElementById(box.getAttribute("aria-activedescendant") ?? "")?.getAttribute("aria-label");
    expect(highlighted()).toMatch(/^Ember Wyrm/);
    await act(async () => {
      fireEvent.keyDown(box, { key: "ArrowDown" });
    });
    expect(highlighted()).toMatch(/^Sol Ring/);
    // The highlight is the input's active descendant; aria-selected is a
    // TICK (DK5.17): none yet.
    expect(screen.getByRole("option", { name: /^Sol Ring/ }).hasAttribute("data-highlighted")).toBe(true);
    expect(screen.getByRole("option", { name: /^Sol Ring/ }).getAttribute("aria-selected")).toBe("false");
    // The board it names.
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Add to" }), { target: { value: "side" } });
      box.focus();
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await flush();
    expect(adds.addToDeckAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      board: "side",
      pick: { kind: "printing", scryfallId: "581b7327-3215-4a4f-b4ae-d9d4002ba882", name: "Sol Ring" },
    });
    expect(status()).toBe("Sol Ring: one more on the Sideboard — 2 now.");
    // Escape closes the list; a second empties the box.
    await act(async () => {
      fireEvent.keyDown(box, { key: "Escape" });
    });
    expect(box.getAttribute("aria-expanded")).toBe("false");
    await act(async () => {
      fireEvent.keyDown(box, { key: "Escape" });
    });
    expect((box as HTMLInputElement).value).toBe("");
  });

  it("“/” outside a field focuses it — never while typing", async () => {
    deckPage();
    await act(async () => {
      fireEvent.keyDown(document.body, { key: "/" });
    });
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Add cards" }));
    const field = document.createElement("input");
    document.body.appendChild(field);
    field.focus();
    await act(async () => {
      fireEvent.keyDown(field, { key: "/" });
    });
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it("a refused add says why next to the box (and the editor's toast)", async () => {
    adds.addToDeckAction.mockResolvedValue({ ok: false, error: "Ember Wyrm is already in the deck, on the Sideboard. Move it there to change boards." });
    deckPage();
    const box = screen.getByRole("combobox", { name: "Add cards" });
    await act(async () => {
      box.focus();
      fireEvent.change(box, { target: { value: "em" } });
    });
    await waitFor(() => expect(screen.getByRole("option", { name: /^Ember Wyrm/ })).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: /^Ember Wyrm/ }));
    });
    await flush();
    expect(screen.getByTestId("deck-add-notice").textContent).toBe(
      "Ember Wyrm is already in the deck, on the Sideboard. Move it there to change boards.",
    );
    expect(toast.error).toHaveBeenCalledWith("Couldn't add Ember Wyrm.", expect.anything());
  });
});

describe("the add box — pick several, add once (DK5.17)", () => {
  const WYRM = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const RING_SF = "581b7327-3215-4a4f-b4ae-d9d4002ba882";
  const results = (visibility = "public") => ({
    ok: true,
    mine: [
      {
        card: { id: WYRM, owner_id: "me", slug: "ember-wyrm", title: "Ember Wyrm", visibility, rendered_image_url: null, rendered_thumb_url: null, rendered_back_image_url: null, rendered_back_thumb_url: null, cost: "{3}{R}", card_type: "creature", color_identity: ["red"], frame_style: { template: "m15" } },
        maker: null,
      },
    ],
    community: [],
  });
  const SCRYFALL = { ok: true, results: [{ id: RING_SF, name: "Arcane Signet", type_line: "Artifact", mana_cost: "{2}", rarity: "common", set: "c21", print_url: null }] };
  const searchFor = (visibility = "public") =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () => (String(url).startsWith("/api/decks/add-search") ? results(visibility) : SCRYFALL),
      })),
    );

  async function openBox() {
    const box = screen.getByRole("combobox", { name: "Add cards" });
    await act(async () => {
      box.focus();
      fireEvent.change(box, { target: { value: "arc" } });
    });
    await waitFor(() => expect(screen.getByRole("option", { name: /^Arcane Signet/ })).toBeTruthy());
    return box;
  }
  const option = (name: RegExp) => screen.getByRole("option", { name });

  it("Space ticks the highlighted result once the arrows moved — a count, Add N, ONE call", async () => {
    searchFor();
    adds.addManyToDeckAction.mockResolvedValue({
      ok: true,
      results: [
        { ok: true, entryId: id(8), board: "main", quantity: 1, merged: false },
        { ok: true, entryId: id(9), board: "main", quantity: 1, merged: false },
      ],
    });
    deckPage();
    const box = await openBox();
    const list = screen.getByRole("listbox", { name: "Cards to add" });
    expect(list.getAttribute("aria-multiselectable")).toBe("true");
    // Before the arrows, Space is a space (card names have them).
    const typed = fireEvent.keyDown(box, { key: " " });
    expect(typed).toBe(true);
    expect(option(/^Ember Wyrm/).getAttribute("aria-selected")).toBe("false");
    // ↓ to Arcane Signet, Space ticks it; ↑ to Ember Wyrm, Space ticks it.
    await act(async () => {
      fireEvent.keyDown(box, { key: "ArrowDown" });
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: " " });
    });
    expect(option(/^Arcane Signet/).getAttribute("aria-selected")).toBe("true");
    await flush();
    expect(status()).toBe("Arcane Signet ticked. 1 ticked.");
    await act(async () => {
      fireEvent.keyDown(box, { key: "ArrowUp" });
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: " " });
    });
    expect(option(/^Ember Wyrm/).getAttribute("aria-selected")).toBe("true");
    // The list stays open; nothing was sent.
    expect(box.getAttribute("aria-expanded")).toBe("true");
    expect(adds.addToDeckAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("deck-add-ticked").textContent).toMatch(/^2 ticked/);
    const addN = screen.getByRole("button", { name: "Add 2 to Mainboard" });
    await act(async () => {
      fireEvent.click(addN);
    });
    await flush();
    expect(adds.addManyToDeckAction).toHaveBeenCalledTimes(1);
    expect(adds.addManyToDeckAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      board: "main",
      picks: [
        { kind: "printing", scryfallId: RING_SF, name: "Arcane Signet" },
        { kind: "card", cardId: WYRM },
      ],
    });
    expect(adds.addToDeckAction).not.toHaveBeenCalled();
    expect(status()).toBe("Added 2 cards to the Mainboard.");
    // The ticks went, and Add N with them: the focus is back in the box.
    expect(screen.queryByTestId("deck-add-ticked")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it("Enter still adds the highlighted result alone; a click on a tick box ticks; Ctrl Enter adds the ticked", async () => {
    searchFor();
    adds.addToDeckAction.mockResolvedValue({ ok: true, entryId: id(9), board: "main", quantity: 1, merged: false });
    adds.addManyToDeckAction.mockResolvedValue({ ok: true, results: [{ ok: true, entryId: id(8), board: "main", quantity: 1, merged: false }] });
    deckPage();
    const box = await openBox();
    await act(async () => {
      fireEvent.click(option(/^Arcane Signet/).querySelector("[data-tick]")!);
    });
    expect(option(/^Arcane Signet/).getAttribute("aria-selected")).toBe("true");
    expect(adds.addToDeckAction).not.toHaveBeenCalled();
    // Enter: the highlighted one (Ember Wyrm, the first), alone.
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await flush();
    expect(adds.addToDeckAction).toHaveBeenCalledWith({ deckId: DECK.id, board: "main", pick: { kind: "card", cardId: WYRM } });
    expect(adds.addManyToDeckAction).not.toHaveBeenCalled();
    // Ctrl Enter: the ticked one.
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    });
    await flush();
    expect(adds.addManyToDeckAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      board: "main",
      picks: [{ kind: "printing", scryfallId: RING_SF, name: "Arcane Signet" }],
    });
  });

  it("open, the count, Add N and Clear ticks are the list panel's footer — beside the listbox, never options; closed, under the box", async () => {
    searchFor();
    adds.addManyToDeckAction.mockResolvedValue({ ok: true, results: [{ ok: true, entryId: id(8), board: "main", quantity: 1, merged: false }] });
    deckPage();
    const box = await openBox();
    await act(async () => {
      fireEvent.click(option(/^Arcane Signet/).querySelector("[data-tick]")!);
    });
    const list = screen.getByRole("listbox", { name: "Cards to add" });
    const footer = screen.getByTestId("deck-add-ticked");
    expect(footer.getAttribute("data-place")).toBe("panel");
    // In the panel, after the listbox — not in it, and no option.
    expect(list.contains(footer)).toBe(false);
    expect(list.parentElement?.contains(footer)).toBe(true);
    expect(footer.closest("[role=option]")).toBeNull();
    expect(within(list).queryAllByRole("button")).toEqual([]);
    expect(footer.textContent).toMatch(/Ctrl \/ ⌘ Enter/);
    // The pointer's: Tab from the box still leaves it (the focus stays in the box meanwhile).
    const addN = within(footer).getByRole("button", { name: "Add 1 to Mainboard" });
    expect(addN.tabIndex).toBe(-1);
    expect(within(footer).getByRole("button", { name: "Clear ticks" }).tabIndex).toBe(-1);
    // A press there must not take the focus off the box: the panel cancels the mousedown.
    expect(fireEvent.mouseDown(addN)).toBe(false);
    // Closed (Escape): one bar, under the box, in the Tab order.
    await act(async () => {
      fireEvent.keyDown(box, { key: "Escape" });
    });
    const below = screen.getByTestId("deck-add-ticked");
    expect(below.getAttribute("data-place")).toBe("below");
    expect(within(below).getByRole("button", { name: "Add 1 to Mainboard" }).tabIndex).toBe(0);
    expect(screen.getAllByRole("button", { name: "Add 1 to Mainboard" })).toHaveLength(1);
    // Open again: back in the panel, and its Add N adds the ticked.
    await act(async () => {
      fireEvent.keyDown(box, { key: "ArrowDown" });
    });
    expect(screen.getByTestId("deck-add-ticked").getAttribute("data-place")).toBe("panel");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 1 to Mainboard" }));
    });
    await flush();
    expect(adds.addManyToDeckAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      board: "main",
      picks: [{ kind: "printing", scryfallId: RING_SF, name: "Arcane Signet" }],
    });
  });

  it("a ticked card added ALONE loses its tick — a later Add N never adds it twice; a refused one keeps it", async () => {
    searchFor();
    adds.addToDeckAction.mockResolvedValueOnce({ ok: false, error: "Couldn't add Ember Wyrm." });
    adds.addToDeckAction.mockResolvedValueOnce({ ok: true, entryId: id(9), board: "main", quantity: 1, merged: false });
    deckPage();
    const box = await openBox();
    await act(async () => {
      fireEvent.click(option(/^Ember Wyrm/).querySelector("[data-tick]")!);
    });
    expect(option(/^Ember Wyrm/).getAttribute("aria-selected")).toBe("true");
    // Enter adds the highlighted one (Ember Wyrm, the first) alone — refused: still ticked.
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await flush();
    expect(option(/^Ember Wyrm/).getAttribute("aria-selected")).toBe("true");
    // Again — it lands: the tick goes, and the bar with it.
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await flush();
    expect(adds.addToDeckAction).toHaveBeenCalledTimes(2);
    expect(option(/^Ember Wyrm/).getAttribute("aria-selected")).toBe("false");
    expect(screen.queryByTestId("deck-add-ticked")).toBeNull();
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    });
    await flush();
    expect(adds.addManyToDeckAction).not.toHaveBeenCalled();
  });

  it("a card the server refuses stays ticked, its reason said; the others land", async () => {
    searchFor();
    adds.addManyToDeckAction.mockResolvedValue({
      ok: true,
      results: [
        { ok: true, entryId: id(8), board: "main", quantity: 1, merged: false },
        { ok: false, error: "Ember Wyrm is already in the deck, on the Sideboard. Move it there to change boards." },
      ],
    });
    deckPage();
    await openBox();
    for (const name of [/^Arcane Signet/, /^Ember Wyrm/]) {
      await act(async () => {
        fireEvent.click(option(name).querySelector("[data-tick]")!);
      });
    }
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 2 to Mainboard" }));
    });
    await flush();
    expect(status()).toBe(
      "Added 1 of 2 cards to the Mainboard. Ember Wyrm: Ember Wyrm is already in the deck, on the Sideboard. Move it there to change boards.",
    );
    expect(screen.getByTestId("deck-add-notice").textContent).toMatch(/^Ember Wyrm: /);
    expect(screen.getByRole("button", { name: "Add 1 to Mainboard" })).toBeTruthy();
  });

  it("the maker's private cards are asked about together; Cancel adds nothing and keeps the ticks", async () => {
    searchFor("private");
    offers.privateCardOfferAction.mockResolvedValue({ ok: true, cards: [{ cardId: WYRM }] });
    adds.addManyToDeckAction.mockResolvedValue({
      ok: true,
      results: [
        { ok: true, entryId: id(8), board: "main", quantity: 1, merged: false },
        { ok: true, entryId: id(9), board: "main", quantity: 1, merged: false, published: true },
      ],
    });
    deckPage(undefined, { ...DECK, visibility: "public" });
    await openBox();
    for (const name of [/^Arcane Signet/, /^Ember Wyrm/]) {
      await act(async () => {
        fireEvent.click(option(name).querySelector("[data-tick]")!);
      });
    }
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 2 to Mainboard" }));
    });
    await flush();
    expect(offers.privateCardOfferAction).toHaveBeenCalledWith({ deckId: DECK.id, cardIds: [WYRM] });
    const dialog = screen.getByRole("dialog");
    await act(async () => {
      fireEvent.keyDown(dialog, { key: "Escape" });
    });
    await flush();
    expect(adds.addManyToDeckAction).not.toHaveBeenCalled();
    expect(status()).toBe("Nothing added. The cards are still ticked.");
    // Asked again: Make it public sends the card in `publish`.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 2 to Mainboard" }));
    });
    await flush();
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Make it public" }));
    });
    await flush();
    expect(adds.addManyToDeckAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      board: "main",
      picks: [
        { kind: "printing", scryfallId: RING_SF, name: "Arcane Signet" },
        { kind: "card", cardId: WYRM },
      ],
      publish: [WYRM],
    });
  });
});

describe("the add box — a private card into a deck others can open (DK0.13)", () => {
  const WYRM = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const results = (visibility: string) => ({
    ok: true,
    mine: [
      {
        card: { id: WYRM, owner_id: "me", slug: "ember-wyrm", title: "Ember Wyrm", visibility, rendered_image_url: null, rendered_thumb_url: null, rendered_back_image_url: null, rendered_back_thumb_url: null, cost: "{3}{R}", card_type: "creature", color_identity: ["red"], frame_style: { template: "m15" } },
        maker: null,
      },
    ],
    community: [],
  });
  const searchFor = (visibility: string) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () => (String(url).startsWith("/api/decks/add-search") ? results(visibility) : { ok: true, results: [] }),
      })),
    );
  const PUBLIC_DECK = { ...DECK, visibility: "public" as const };

  async function pickWyrm() {
    const box = screen.getByRole("combobox", { name: "Add cards" });
    await act(async () => {
      box.focus();
      fireEvent.change(box, { target: { value: "em" } });
    });
    await waitFor(() => expect(screen.getByRole("option", { name: /^Ember Wyrm/ })).toBeTruthy());
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await flush();
    return box;
  }

  it("asks first — nothing is drawn or sent — and Make it public adds it with the publish", async () => {
    searchFor("private");
    offers.privateCardOfferAction.mockResolvedValue({ ok: true, cards: [{ cardId: WYRM }] });
    adds.addToDeckAction.mockResolvedValue({ ok: true, entryId: id(9), board: "main", quantity: 1, merged: false, published: true });
    deckPage(undefined, PUBLIC_DECK);
    await pickWyrm();
    expect(offers.privateCardOfferAction).toHaveBeenCalledWith({ deckId: DECK.id, cardIds: [WYRM] });
    const dialog = screen.getByRole("dialog", { name: "Add “Ember Wyrm” to “Ness”?" });
    expect(dialog.textContent).toContain("This card is private. Visitors will see “Private card” in this deck.");
    expect(adds.addToDeckAction).not.toHaveBeenCalled();
    // The focus is in the dialog, on its first answer.
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Make it public" }));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Make it public" }));
    });
    await flush();
    expect(adds.addToDeckAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      board: "main",
      pick: { kind: "card", cardId: WYRM },
      privateCard: "publish",
    });
    expect(status()).toBe("Made public and added Ember Wyrm to the Mainboard.");
  });

  it("Add as private: today's add", async () => {
    searchFor("private");
    offers.privateCardOfferAction.mockResolvedValue({ ok: true, cards: [{ cardId: WYRM }] });
    adds.addToDeckAction.mockResolvedValue({ ok: true, entryId: id(9), board: "main", quantity: 1, merged: false });
    deckPage(undefined, PUBLIC_DECK);
    await pickWyrm();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add as private" }));
    });
    await flush();
    expect(adds.addToDeckAction).toHaveBeenCalledWith({
      deckId: DECK.id,
      board: "main",
      pick: { kind: "card", cardId: WYRM },
    });
  });

  it("Escape is Cancel: nothing added, said, and the focus goes back to the box", async () => {
    searchFor("private");
    offers.privateCardOfferAction.mockResolvedValue({ ok: true, cards: [{ cardId: WYRM }] });
    deckPage(undefined, PUBLIC_DECK);
    const box = await pickWyrm();
    const dialog = screen.getByRole("dialog");
    await act(async () => {
      fireEvent.keyDown(dialog, { key: "Escape" });
    });
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(adds.addToDeckAction).not.toHaveBeenCalled();
    expect(status()).toBe("Ember Wyrm not added.");
    expect(document.activeElement).toBe(box);
  });

  it("a card its text keeps private: the reason instead of Make it public; Add as private stays", async () => {
    searchFor("private");
    offers.privateCardOfferAction.mockResolvedValue({
      ok: true,
      cards: [{ cardId: WYRM, blockedReason: "Its rules text includes strong language, so it stays private. Remove it to publish." }],
    });
    deckPage(undefined, PUBLIC_DECK);
    await pickWyrm();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: /Make/ })).toBeNull();
    expect(dialog.textContent).toContain("Its rules text includes strong language, so it stays private.");
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Add as private" }));
  });

  it("no question for a PRIVATE deck, nor for a public card", async () => {
    searchFor("private");
    adds.addToDeckAction.mockResolvedValue({ ok: true, entryId: id(9), board: "main", quantity: 1, merged: false });
    const page = deckPage(undefined, { ...DECK, visibility: "private" });
    await pickWyrm();
    expect(offers.privateCardOfferAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(adds.addToDeckAction).toHaveBeenCalledTimes(1);
    page.unmount();

    searchFor("public");
    deckPage(undefined, PUBLIC_DECK);
    await pickWyrm();
    expect(offers.privateCardOfferAction).not.toHaveBeenCalled();
    expect(adds.addToDeckAction).toHaveBeenCalledTimes(2);
  });

  it("the server says it is no longer private: added at once, no question", async () => {
    searchFor("private");
    offers.privateCardOfferAction.mockResolvedValue({ ok: true, cards: [] });
    adds.addToDeckAction.mockResolvedValue({ ok: true, entryId: id(9), board: "main", quantity: 1, merged: false });
    deckPage(undefined, PUBLIC_DECK);
    await pickWyrm();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(adds.addToDeckAction).toHaveBeenCalledTimes(1);
  });
});
