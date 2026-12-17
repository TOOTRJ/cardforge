// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { dungeonTextError } from "@/lib/cards/dungeon";
import { dungeonErrorField } from "@/lib/creator/dungeon-rooms";
import { updateCardSchema } from "@/lib/validation/card";
import { withPrintTypographyUpdate } from "@/lib/validation/print-typography";

// ---------------------------------------------------------------------------
// TODO 4.86 PR 2 — the dungeon's ROOM EDITOR through the real CardCreatorForm:
// an edit never changes a room its maker did not touch (an untouched save
// sends the stored text byte for byte, a room edited rewrites its line
// alone — on the client and through the server's typography pass), and a
// blocked save moves the focus to the part of the editor that fixes it.
//
// Every `sent` payload is what the form handed the server action; they are
// also run through the SERVER's schema and its typography pass.
// ---------------------------------------------------------------------------

const toast = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn(), success: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/create",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@next/third-parties/google", () => ({ sendGAEvent: vi.fn() }));
vi.mock("@/components/billing/upgrade-modal-provider", () => ({ useUpgradeModal: () => ({ open: vi.fn() }) }));
vi.mock("@/components/billing/credit-confirm-provider", () => ({ useCreditConfirm: () => async () => true }));
const actions = vi.hoisted(() => ({
  createCardAction: vi.fn(),
  updateCardAction: vi.fn(),
  linkDeckCardAction: vi.fn(),
  recordFrameRequestAction: vi.fn(),
}));
vi.mock("@/lib/cards/actions", () => ({
  createCardAction: actions.createCardAction,
  updateCardAction: actions.updateCardAction,
}));
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: actions.linkDeckCardAction }));
vi.mock("@/lib/frames/frame-request-actions", () => ({ recordFrameRequestAction: actions.recordFrameRequestAction }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({ ScryfallImportDialog: () => null, toastImportNotice: () => {} }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: () => <div data-testid="card-preview" />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = [
  ...["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey("m15", k)),
  ...["c", "u", "g", "b"].map((k) => frameComboKey("dungeon", k)),
];

function savedCard(overrides: Partial<Record<string, unknown>> = {}): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Kesh, Emberforge Warden",
    slug: "kesh",
    game_system_id: GAME,
    cost: "{2}{R}{R}",
    color_identity: ["red"],
    supertype: "Legendary",
    card_type: "creature",
    subtypes: ["Dwarf"],
    tags: [],
    rarity: "rare",
    rules_text: "Haste",
    flavor_text: "\"Hold the line.\"",
    power: "3",
    toughness: "4",
    loyalty: null,
    defense: null,
    artist_credit: "Anya Vale",
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template: "m15" },
    visibility: "public",
    back_face: null,
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: null,
    face_content: null,
    watermark: null,
    footer_text: null,
    updated_at: "2026-09-29T10:00:00.000Z",
    ...overrides,
  } as unknown as Card;
}

function renderForm(
  mode: "create" | "edit" | "remix",
  card?: Card,
  viewer: { isPaid?: boolean; defaultFooterText?: string | null } = {},
) {
  return render(
    <CardCreatorForm
      mode={mode}
      card={card}
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={VERIFIED}
      {...viewer}
    />,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "kesh" });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "kesh" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const save = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
  });
};
const goTo = async (step: string) => {
  await act(async () => {
    fireEvent.click(screen.getAllByTitle(`Go to ${step}`)[0]);
  });
};
const sentUpdate = async () => {
  await save();
  await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
  return actions.updateCardAction.mock.calls[0][1] as Record<string, unknown>;
};
const retitle = async () => {
  await act(async () => {
    fireEvent.change(document.querySelector('[name="title"]')!, { target: { value: "The Drowned Archives" } });
  });
};
const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
const typeRich = async (el: Element, value: string) => {
  await act(async () => {
    el.textContent = value;
    fireEvent.input(el);
  });
};
const focusAndBlur = async (el: Element) => {
  await act(async () => {
    (el as HTMLElement).focus();
    fireEvent.focus(el);
  });
  await act(async () => {
    fireEvent.blur(el);
  });
};
const roomNamed = (title: string) => {
  const input = screen.getAllByRole("textbox", { name: "Name" }).find((el) => (el as HTMLInputElement).value === title);
  if (!input) throw new Error(`no room called ${title}`);
  return input.closest("fieldset") as HTMLElement;
};
const linkBox = (room: HTMLElement, name: string) =>
  within(within(room).getByRole("group", { name: "Leads to" })).getByRole("checkbox", { name });

// A stored dungeon as a maker might have typed it: a straight apostrophe in
// one room (print typography would curl it), the rest in Oracle's shape.
const STORED = [
  "Flooded Stair — Scry 1. (Leads to: Ink-Black Pool, Reading Room)",
  "Ink-Black Pool — Each opponent mills two cards. (Leads to: Shelf of Drowned Names, Bell Chamber)",
  "Reading Room — Draw a card, then discard a card. (Leads to: Bell Chamber, Copyist's Cell)",
  "Shelf of Drowned Names — Return target creature card from your graveyard to your hand. (Leads to: The Silent Index)",
  "Bell Chamber — Tap target creature. It doesn't untap during its controller's next untap step. (Leads to: The Silent Index)",
  "Copyist's Cell — Create a 1/1 blue Spirit creature token with flying. (Leads to: The Silent Index)",
  "The Silent Index — Draw two cards. You gain 2 life.",
].join("\n");
const lines = (text: unknown) => String(text).split("\n");

const dungeon = (rules_text: string) =>
  savedCard({
    title: "The Drowned Archive",
    cost: null,
    color_identity: ["colorless"],
    supertype: null,
    card_type: "dungeon",
    subtypes: [],
    rarity: "common",
    flavor_text: null,
    power: null,
    toughness: null,
    artist_credit: null,
    art_url: null,
    art_position: null,
    rules_text,
    frame_style: { finish: "regular", template: "dungeon" },
  });

const serverTakes = (payload: Record<string, unknown>) => updateCardSchema.safeParse(payload).success;
const afterServer = (payload: Record<string, unknown>, card: Card) =>
  withPrintTypographyUpdate(payload as never, card as never) as unknown as Record<string, unknown>;

const open = async (card: Card, { retitled = false } = {}) => {
  renderForm("edit", card);
  // (The name is on the first step: a retitle makes the save go.)
  if (retitled) await retitle();
  await goTo("Text & stats");
};

describe("an edit of a dungeon through the room editor", () => {
  it("opens as rooms on the Text & stats step", async () => {
    await open(dungeon(STORED));
    expect(screen.getAllByTestId("dungeon-level")).toHaveLength(4);
    expect(roomNamed("Copyist's Cell")).toBeTruthy();
  });
  it("untouched — every room's boxes entered and left — saves the stored text byte for byte", async () => {
    const card = dungeon(STORED);
    await open(card, { retitled: true });
    for (const name of screen.getAllByRole("textbox", { name: "Name" })) await focusAndBlur(name);
    for (const effect of screen.getAllByRole("textbox", { name: "When you enter" })) await focusAndBlur(effect);
    await focusAndBlur(screen.getByRole("textbox", { name: "Rules text" }));
    const sent = await sentUpdate();
    expect(sent.title).toBe("The Drowned Archives");
    expect(sent.rules_text).toBe(STORED);
    expect(serverTakes(sent)).toBe(true);
    expect(afterServer(sent, card).rules_text).toBe(STORED);
  });
  it("one room edited: its line alone changes — on the client and through the server's typography", async () => {
    const card = dungeon(STORED);
    await open(card);
    const effect = within(roomNamed("Reading Room")).getByRole("textbox", { name: "When you enter" });
    await typeRich(effect, "Draw a card - then discard a card.");
    await focusAndBlur(within(roomNamed("Reading Room")).getByRole("textbox", { name: "When you enter" }));
    const sent = await sentUpdate();
    const expected = [...lines(STORED).slice(0, 2), "Reading Room — Draw a card — then discard a card. (Leads to: Bell Chamber, Copyist's Cell)", ...lines(STORED).slice(3)];
    expect(lines(sent.rules_text)).toEqual(expected);
    expect(serverTakes(sent)).toBe(true);
    // The server converts the lines the save changed — never the rooms the
    // maker did not touch (their straight apostrophes stay).
    expect(lines(afterServer(sent, card).rules_text)).toEqual(expected);
  });
  it("a link ticked: the room's line takes the new link, the rest is the stored text", async () => {
    const card = dungeon(STORED);
    await open(card);
    await click(linkBox(roomNamed("Ink-Black Pool"), "Bell Chamber"));
    const sent = await sentUpdate();
    expect(lines(sent.rules_text)).toEqual([
      lines(STORED)[0],
      "Ink-Black Pool — Each opponent mills two cards. (Leads to: Shelf of Drowned Names)",
      ...lines(STORED).slice(2),
    ]);
    expect(lines(afterServer(sent, card).rules_text)).toEqual(lines(sent.rules_text));
  });
  it("a room renamed “* Bell Chamber”: the server sets a name as the editor does — never a list bullet (review 4)", async () => {
    const card = dungeon(STORED);
    await open(card);
    const name = within(roomNamed("Bell Chamber")).getByRole("textbox", { name: "Name" });
    await act(async () => {
      fireEvent.change(name, { target: { value: "* Bell Chamber" } });
    });
    await focusAndBlur(within(roomNamed("* Bell Chamber")).getByRole("textbox", { name: "Name" }));
    const sent = await sentUpdate();
    expect(lines(sent.rules_text)).toEqual([
      lines(STORED)[0],
      "Ink-Black Pool — Each opponent mills two cards. (Leads to: Shelf of Drowned Names, * Bell Chamber)",
      "Reading Room — Draw a card, then discard a card. (Leads to: * Bell Chamber, Copyist's Cell)",
      lines(STORED)[3],
      // (Its name alone was edited: its effect stays as stored — #920 round 2.)
      "* Bell Chamber — Tap target creature. It doesn't untap during its controller's next untap step. (Leads to: The Silent Index)",
      ...lines(STORED).slice(5),
    ]);
    expect(dungeonTextError(String(sent.rules_text))).toBeNull();
    const out = String(afterServer(sent, card).rules_text);
    expect(dungeonTextError(out)).toBeNull();
    expect(out).toBe(sent.rules_text);
  });
  it("a name box emptied: the save waits — the box says why and takes the focus; nothing is sent (#920 round 2, 1)", async () => {
    await open(dungeon(STORED), { retitled: true });
    const name = within(roomNamed("Reading Room")).getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    await act(async () => {
      fireEvent.change(name, { target: { value: "" } });
    });
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(name.getAttribute("aria-invalid")).toBe("true");
    const said = (name.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(said).toContain("“Reading Room”");
    // A note and an error, never an alert.
    expect(screen.queryAllByRole("alert").some((el) => el.textContent?.includes("Reading Room"))).toBe(false);
  });
  it("a name box given another room's name: the save waits on THAT box (#920 round 2, 1)", async () => {
    await open(dungeon(STORED), { retitled: true });
    const name = within(roomNamed("Reading Room")).getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    await act(async () => {
      fireEvent.change(name, { target: { value: "Bell Chamber" } });
    });
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(name.getAttribute("aria-invalid")).toBe("true");
    // The room that has the name is left alone.
    const bell = screen.getAllByRole("textbox", { name: "Name" }).filter((el) => (el as HTMLInputElement).value === "Bell Chamber");
    expect(bell).toHaveLength(2);
    expect(bell.find((el) => el !== name)!.getAttribute("aria-invalid")).not.toBe("true");
  });
  it("an edit of one box sets that box alone: a name typed with two hyphens keeps them while only its effect is edited (#920 round 2, 3)", async () => {
    const text = [
      "Gate — Scry 1. (Leads to: Hall--Way, Maker's Den)",
      "Hall--Way — Draw a card. (Leads to: End)",
      "Maker's Den — Scry 2. (Leads to: End)",
      "End — Win.",
    ].join("\n");
    const card = dungeon(text);
    await open(card);
    await typeRich(within(roomNamed("Hall--Way")).getByRole("textbox", { name: "When you enter" }), "Draw a card -- it's yours.");
    await focusAndBlur(within(roomNamed("Hall--Way")).getByRole("textbox", { name: "When you enter" }));
    await typeRich(within(roomNamed("Maker's Den")).getByRole("textbox", { name: "When you enter" }), "Scry 3.");
    await focusAndBlur(within(roomNamed("Maker's Den")).getByRole("textbox", { name: "When you enter" }));
    const sent = await sentUpdate();
    const expected = [lines(text)[0], "Hall--Way — Draw a card — it’s yours. (Leads to: End)", "Maker's Den — Scry 3. (Leads to: End)", lines(text)[3]];
    expect(lines(sent.rules_text)).toEqual(expected);
    expect(lines(afterServer(sent, card).rules_text)).toEqual(expected);
  });
  it("a blocked save focuses the part that fixes the map's first problem, and says it there", async () => {
    await open(dungeon(STORED));
    // Shelf of Drowned Names is reached only from Ink-Black Pool: unticked,
    // nothing reaches it.
    await click(linkBox(roomNamed("Ink-Black Pool"), "Shelf of Drowned Names"));
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    const text = [lines(STORED)[0], "Ink-Black Pool — Each opponent mills two cards. (Leads to: Bell Chamber)", ...lines(STORED).slice(2)].join("\n");
    const message = dungeonTextError(text)!;
    expect(message).toContain("Shelf of Drowned Names");
    const anchor = dungeonErrorField(text, message)!;
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field-anchor")).toBe(anchor));
    const target = document.activeElement as HTMLElement;
    expect(target.tagName).toBe("FIELDSET");
    expect(within(target).getByRole("textbox", { name: "Name" })).toHaveProperty("value", "Shelf of Drowned Names");
    expect(document.getElementById(target.getAttribute("aria-describedby") ?? "")?.textContent).toBe(message);
  });
});

describe("the entry line through the form (PR 4)", () => {
  const ENTERED = [`You can't enter unless you "know" the way.`, STORED].join("\n");
  const entryBox = () => screen.getByRole("textbox", { name: "Entry line" });
  it("an untouched edit — the entry line's box entered and left — saves the stored text byte for byte", async () => {
    const card = dungeon(ENTERED);
    await open(card, { retitled: true });
    expect(entryBox().textContent).toBe(lines(ENTERED)[0]);
    await focusAndBlur(entryBox());
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(ENTERED);
    expect(afterServer(sent, card).rules_text).toBe(ENTERED);
  });
  it("an entry line typed on an edit: the text's first line, set in print's typography by the blur and the server alike; the rooms untouched", async () => {
    const card = dungeon(STORED);
    await open(card);
    await typeRich(entryBox(), `Only those who "know" may enter.`);
    await focusAndBlur(entryBox());
    const sent = await sentUpdate();
    expect(lines(sent.rules_text)).toEqual(["Only those who “know” may enter.", ...lines(STORED)]);
    expect(afterServer(sent, card).rules_text).toBe(sent.rules_text);
    expect(dungeonTextError(String(sent.rules_text))).toBeNull();
  });
  it("words the card would read as a room: the save waits, the entry box says why and takes the focus", async () => {
    await open(dungeon(STORED), { retitled: true });
    await typeRich(entryBox(), "Deep — very deep");
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(entryBox()));
    expect(entryBox().getAttribute("aria-invalid")).toBe("true");
  });
});
