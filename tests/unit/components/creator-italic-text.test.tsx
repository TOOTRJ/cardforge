// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// Italic text in the real CardCreatorForm (lib/cards/text-markup.ts): the
// Name field is a VIEW of the plain name and its twin (title_markup), the
// I button and Ctrl / ⌘ I on the name, the Types words, the subtypes, the
// rules (the toolbar's words row) and the flavour (Upright); what a save
// sends — the twin only while live, an untouched edit nothing new — and a
// card migration 0219 flagged: its note and its one-way switch. Harness:
// creator-self-name.test.tsx.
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
const VERIFIED = ["m15", "m15pw", "m15land", "saga", "split", "aftermath", "adventure", "flip"].flatMap((t) =>
  ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)),
);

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

function renderForm(mode: "create" | "edit" | "remix", card?: Card) {
  return render(
    <CardCreatorForm
      mode={mode}
      card={card}
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={VERIFIED}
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
const field = (name: string) => {
  const el = document.querySelector(`[name="${name}"]`);
  if (!el) throw new Error(`no field named ${name}`);
  return el as HTMLInputElement | HTMLTextAreaElement;
};
const type = async (name: string, value: string) => {
  await act(async () => {
    fireEvent.change(field(name), { target: { value } });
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
const rulesText = () => document.querySelector('[data-field="rules_text"]')?.textContent ?? "";
const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

const typedInto = (name: string) => field(name).value;
const pressItalic = async (name: string) => {
  const el = field(name);
  await act(async () => {
    fireEvent.keyDown(el, { key: "i", ctrlKey: true });
  });
};
const select = (name: string, start: number, end: number) => {
  const el = field(name);
  el.focus();
  el.setSelectionRange(start, end);
};

describe("the Name field: the plain name and its italic twin", () => {
  it("shows a stored card's styled name, and an untouched edit sends no twin", async () => {
    renderForm("edit", savedCard({ title_markup: "*Kesh*, Emberforge Warden" }));
    expect(typedInto("title")).toBe("*Kesh*, Emberforge Warden");
    // (Another field edited, so Save sends.)
    await goTo("Text & stats");
    await type("flavor_text", "Hold the gate.");
    const payload = await sentUpdate();
    expect(payload.title).toBe("Kesh, Emberforge Warden");
    expect(payload).not.toHaveProperty("title_markup");
  });

  it("an untouched edit of a card WITHOUT italic words is the payload it always was", async () => {
    renderForm("edit", savedCard());
    await goTo("Text & stats");
    await type("flavor_text", "Hold the gate.");
    const payload = await sentUpdate();
    expect(payload).not.toHaveProperty("title_markup");
    expect(payload).not.toHaveProperty("printed_subtypes");
    expect(payload.title).toBe("Kesh, Emberforge Warden");
  });

  it("Ctrl+I in the field wraps the selected words; the save sends the plain name and the twin", async () => {
    renderForm("edit", savedCard());
    select("title", 0, 4);
    await pressItalic("title");
    expect(typedInto("title")).toBe("*Kesh*, Emberforge Warden");
    // The same words stay selected, the focus in the field.
    expect(document.activeElement).toBe(field("title"));
    const payload = await sentUpdate();
    expect(payload.title).toBe("Kesh, Emberforge Warden");
    expect(payload.title_markup).toBe("*Kesh*, Emberforge Warden");
  });

  it("the I button beside the field does the same — named, with its shortcut — and again takes it off", async () => {
    renderForm("edit", savedCard({ title_markup: "*Kesh*, Emberforge Warden" }));
    const button = screen.getByRole("button", { name: "Italic, Title" });
    expect(button.getAttribute("aria-keyshortcuts")).toBe("Control+I Meta+I");
    select("title", 1, 5);
    await act(async () => {
      fireEvent.mouseDown(button);
      fireEvent.click(button);
    });
    expect(typedInto("title")).toBe("Kesh, Emberforge Warden");
    const payload = await sentUpdate();
    // Taken off: null clears the stored twin.
    expect(payload.title_markup).toBe(null);
  });

  it("a rename by typing keeps the twin's words; a stale twin is never shown or sent", async () => {
    renderForm("edit", savedCard({ title_markup: "*Kesh*, Emberforge Warden" }));
    await type("title", "*Kesh*, Emberforge Keeper");
    expect(typedInto("title")).toBe("*Kesh*, Emberforge Keeper");
    const payload = await sentUpdate();
    expect(payload).toMatchObject({ title: "Kesh, Emberforge Keeper", title_markup: "*Kesh*, Emberforge Keeper" });
  });

});

describe("the rules toolbar's Italic, and Ctrl+I in a rules area", () => {
  it("is the words row's last button, named \"Italic, Rules text\"", async () => {
    renderForm("edit", savedCard());
    await goTo("Text & stats");
    const words = screen.getByRole("group", { name: "Insert words" });
    const italic = within(words).getByRole("button", { name: "Italic, Rules text" });
    expect(italic.getAttribute("aria-keyshortcuts")).toBe("Control+I Meta+I");
    // At the end of the row of words (before the keywords' fold).
    expect(italic.parentElement!.lastElementChild).toBe(italic);
  });

  it("every Italic on a step is NAMED for its field — never two of one name (voice control's \"click Italic, Title\")", async () => {
    renderForm("edit", savedCard());
    // (Each name as aria-labelledby spells it: its ids' texts, in order.)
    const nameOf = (b: HTMLElement) =>
      (b.getAttribute("aria-labelledby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
        .join(" ") || (b.getAttribute("aria-label") ?? "");
    const names = screen.getAllByRole("button", { name: /^Italic\b/ }).map(nameOf);
    expect(names).toEqual(expect.arrayContaining(["Italic, Title", "Italic, Type line"]));
    expect(names.every((name) => name !== "Italic")).toBe(true);
    expect(new Set(names).size).toBe(names.length);
    await goTo("Text & stats");
    expect(screen.getByRole("button", { name: "Italic, Rules text" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upright, Flavor text" })).toBeTruthy();
  });

  it("with nothing selected, inserts ** in the rules text", async () => {
    renderForm("edit", savedCard({ rules_text: "" }));
    await goTo("Text & stats");
    const words = screen.getByRole("group", { name: "Insert words" });
    const italic = within(words).getByRole("button", { name: "Italic, Rules text" });
    await act(async () => {
      fireEvent.click(italic);
    });
    expect(rulesText()).toBe("**");
  });
});

describe("the flavour's Upright button", () => {
  it("wraps the selected words for flavour's grammar", async () => {
    renderForm("edit", savedCard({ flavor_text: "Hold the line." }));
    await goTo("Text & stats");
    const upright = screen.getByRole("button", { name: "Upright, Flavor text" });
    expect(upright.getAttribute("aria-keyshortcuts")).toBe("Control+I Meta+I");
    select("flavor_text", 5, 8);
    await act(async () => {
      fireEvent.click(upright);
    });
    expect(typedInto("flavor_text")).toBe("Hold *the* line.");
  });
});

describe("a keyboard reaches the I button with Tab: the field's blur sets its text as print does first", () => {
  /** Tab from the field to `button`: the field blurs (its typography runs), the button takes the focus. */
  const tabTo = async (from: HTMLElement, button: HTMLElement) => {
    await act(async () => {
      fireEvent.blur(from, { relatedTarget: button });
      fireEvent.focusOut(from, { relatedTarget: button });
      button.focus();
    });
  };

  it("the Name field: the words selected before the blur are the ones wrapped", async () => {
    renderForm("edit", savedCard());
    await type("title", "Kesh's Ember -- Warden");
    const input = field("title") as HTMLInputElement;
    input.focus();
    input.setSelectionRange(16, 22);
    const italic = screen.getByRole("button", { name: "Italic, Title" });
    await tabTo(input, italic);
    // The blur set the apostrophe and the dash as print does (one shorter).
    expect(typedInto("title")).toBe("Kesh’s Ember — Warden");
    await act(async () => {
      fireEvent.click(italic);
    });
    expect(typedInto("title")).toBe("Kesh’s Ember — *Warden*");
  });

  it("the flavour (the form's own blur conversion): the selected words, never `**` at the end", async () => {
    renderForm("edit", savedCard({ flavor_text: "" }));
    await goTo("Text & stats");
    await type("flavor_text", 'Hold the "line" -- always.');
    const area = field("flavor_text") as HTMLTextAreaElement;
    area.focus();
    // "-- always" (the dash typed as two hyphens, the period left out).
    area.setSelectionRange(16, 25);
    const upright = screen.getByRole("button", { name: "Upright, Flavor text" });
    await tabTo(area, upright);
    expect(typedInto("flavor_text")).toBe("Hold the “line” — always.");
    await act(async () => {
      fireEvent.click(upright);
    });
    expect(typedInto("flavor_text")).toBe("Hold the “line” *— always*.");
  });
});

describe("a card stored with a span (migration 0219's flag)", () => {
  const FLAGGED = { rules_text: "Flying, *haste*", frame_style: { finish: "regular", template: "m15", markup: "literal" } };

  it("an edit that leaves it alone sends nothing for it", async () => {
    renderForm("edit", savedCard(FLAGGED));
    await type("title", "Kesh, Emberforge Keeper");
    const payload = await sentUpdate();
    expect(payload.frame_anatomy).toBeUndefined();
  });

  it("says so under the editor, offers ONE switch, and sends it on the next save — one way", async () => {
    renderForm("edit", savedCard(FLAGGED));
    await goTo("Text & stats");
    expect(screen.getByTestId("markup-literal-note").textContent).toMatch(/print as typed/);
    await click("Print *…* as italic");
    expect(screen.queryByTestId("markup-literal-note")).toBeNull();
    const payload = await sentUpdate();
    expect(payload.frame_anatomy).toEqual({ markup: "italic" });
  });

  it("the switch hands the focus on to the rules editor when it goes (never <body>)", async () => {
    renderForm("edit", savedCard(FLAGGED));
    await goTo("Text & stats");
    const button = screen.getByRole("button", { name: "Print *…* as italic" });
    button.focus();
    await act(async () => {
      fireEvent.click(button);
    });
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field")).toBe("rules_text"));
  });

  it("no note on a card without the flag, nor on a flagged card whose texts hold no span", async () => {
    renderForm("edit", savedCard({ rules_text: "Flying, *haste*" }));
    await goTo("Text & stats");
    expect(screen.queryByTestId("markup-literal-note")).toBeNull();
    cleanup();
    renderForm("edit", savedCard({ rules_text: "Flying", frame_style: { finish: "regular", template: "m15", markup: "literal" } }));
    await goTo("Text & stats");
    expect(screen.queryByTestId("markup-literal-note")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// TODO 6.31 follow-up: a subtype's italics on an EDIT (and a remix). The
// words are locked there; their styling is not — the Subtypes field is
// READ-ONLY, its Italic button and Ctrl / ⌘ I change only the stars, and an
// edit sends `printed_subtypes` only when the styling changed (never
// `subtypes`). lib/cards/markup-twins.ts holds the server to the same rule
// (tests/unit/cards/card-actions-subtype-italics.test.ts).
// ---------------------------------------------------------------------------

describe("the Subtypes field on an edit: the words locked, their stars not", () => {
  const sentCreate = async () => {
    await save();
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    return actions.createCardAction.mock.calls[0][0] as Record<string, unknown>;
  };

  it("is shown READ-ONLY, named for its caption, described by what it allows, with its own Italic", () => {
    renderForm("edit", savedCard({ subtypes: ["Dwarf", "Artificer"] }));
    const input = field("subtypes_text") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe("Dwarf, Artificer");
    expect(screen.getByRole("textbox", { name: "Subtypes" })).toBe(input);
    const note = document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent ?? "";
    expect(note).toMatch(/words stay as they are/);
    expect(note).toMatch(/Italic/);
    const italic = screen.getByRole("button", { name: "Italic, Subtypes" });
    expect(italic.getAttribute("aria-keyshortcuts")).toBe("Control+I Meta+I");
  });

  it("Ctrl+I on the selected words styles them; the save sends the twin of the SAME words and never `subtypes`", async () => {
    renderForm("edit", savedCard({ subtypes: ["Dwarf", "Artificer"] }));
    select("subtypes_text", 7, 16);
    await pressItalic("subtypes_text");
    expect(typedInto("subtypes_text")).toBe("Dwarf, *Artificer*");
    expect(document.activeElement).toBe(field("subtypes_text"));
    const payload = await sentUpdate();
    expect(payload.printed_subtypes).toBe("Dwarf *Artificer*");
    expect(payload).not.toHaveProperty("subtypes");
  });

  it("the I button beside it does the same (a mouse press keeps the field's selection)", async () => {
    renderForm("edit", savedCard());
    const italic = screen.getByRole("button", { name: "Italic, Subtypes" });
    select("subtypes_text", 0, 5);
    await act(async () => {
      fireEvent.mouseDown(italic);
      fireEvent.click(italic);
    });
    expect(typedInto("subtypes_text")).toBe("*Dwarf*");
    const payload = await sentUpdate();
    expect(payload.printed_subtypes).toBe("*Dwarf*");
  });

  it("its words never change: a typed value is ignored, nothing is sent for the subtypes", async () => {
    renderForm("edit", savedCard());
    await type("subtypes_text", "*Elf*, Warrior");
    expect(typedInto("subtypes_text")).toBe("Dwarf");
    await goTo("Text & stats");
    await type("flavor_text", "Hold the gate.");
    const payload = await sentUpdate();
    expect(payload).not.toHaveProperty("printed_subtypes");
    expect(payload).not.toHaveProperty("subtypes");
  });

  it("leaving the field sets nothing as print does (its locked words keep their characters)", async () => {
    renderForm("edit", savedCard({ subtypes: ["urza's"] }));
    select("subtypes_text", 0, 6);
    await pressItalic("subtypes_text");
    await act(async () => {
      fireEvent.blur(field("subtypes_text"));
    });
    expect(typedInto("subtypes_text")).toBe("*urza's*");
    const payload = await sentUpdate();
    expect(payload.printed_subtypes).toBe("*urza's*");
  });

  it("an untouched edit of a card with styled subtypes sends nothing for them; taking the stars off sends null", async () => {
    const STYLED = { subtypes: ["Dwarf", "Artificer"], printed_subtypes: "*Dwarf* Artificer" };
    renderForm("edit", savedCard(STYLED));
    expect(typedInto("subtypes_text")).toBe("*Dwarf*, Artificer");
    await goTo("Text & stats");
    await type("flavor_text", "Hold the gate.");
    expect(await sentUpdate()).not.toHaveProperty("printed_subtypes");
    cleanup();
    actions.updateCardAction.mockClear();
    renderForm("edit", savedCard(STYLED));
    select("subtypes_text", 1, 6);
    await pressItalic("subtypes_text");
    expect(typedInto("subtypes_text")).toBe("Dwarf, Artificer");
    expect((await sentUpdate()).printed_subtypes).toBe(null);
  });

  it("a card with no subtypes has no field to style (nothing to select)", () => {
    renderForm("edit", savedCard({ subtypes: [] }));
    expect(document.querySelector('[name="subtypes_text"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Italic, Subtypes" })).toBeNull();
  });

  it("the server's refusal lands on the Subtypes field", async () => {
    actions.updateCardAction.mockResolvedValue({
      ok: false,
      code: "SUBTYPES_WORDS_LOCKED",
      fieldErrors: { printed_subtypes: "An edit can set the subtypes' words in italic, never change them." },
    });
    renderForm("edit", savedCard());
    select("subtypes_text", 0, 5);
    await pressItalic("subtypes_text");
    await sentUpdate();
    const input = field("subtypes_text") as HTMLInputElement;
    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
    const note = document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent ?? "";
    expect(note).toMatch(/never change them/);
  });

  it("a REMIX: the same read-only field; the new card carries the parent's words and the new styling", async () => {
    renderForm("remix", savedCard({ subtypes: ["Dwarf", "Artificer"], printed_subtypes: "*Dwarf* Artificer" }));
    const input = field("subtypes_text") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe("*Dwarf*, Artificer");
    select("subtypes_text", 9, 18);
    await pressItalic("subtypes_text");
    expect(input.value).toBe("*Dwarf*, *Artificer*");
    const payload = await sentCreate();
    expect(payload.subtypes).toEqual(["Dwarf", "Artificer"]);
    expect(payload.printed_subtypes).toBe("*Dwarf* *Artificer*");
  });

  it("a session: style, save, take it off, save again — the second save sends null (the baseline follows the first save)", async () => {
    renderForm("edit", savedCard());
    select("subtypes_text", 0, 5);
    await pressItalic("subtypes_text");
    await save();
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    expect((actions.updateCardAction.mock.calls[0][1] as Record<string, unknown>).printed_subtypes).toBe("*Dwarf*");
    select("subtypes_text", 1, 6);
    await pressItalic("subtypes_text");
    expect(typedInto("subtypes_text")).toBe("Dwarf");
    await save();
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(2));
    expect(actions.updateCardAction.mock.calls[1][1] as Record<string, unknown>).toHaveProperty("printed_subtypes", null);
  });

  it("an EMBLEM's Subtype: the same read-only field, its fold opened by itself", async () => {
    renderForm(
      "edit",
      savedCard({
        title: "Kaito, Cunning Infiltrator",
        card_type: "emblem",
        supertype: null,
        subtypes: ["Kaito"],
        cost: null,
        color_identity: [],
        power: null,
        toughness: null,
        rarity: "common",
        rules_text: "Whenever a player casts a spell, you create a 1/1 blue Ninja creature token.",
        frame_style: { finish: "regular", template: "emblem" },
      }),
    );
    const input = field("subtypes_text") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    await waitFor(() => expect(input.closest("details")?.open).toBe(true));
    select("subtypes_text", 0, 5);
    await pressItalic("subtypes_text");
    expect(input.value).toBe("*Kaito*");
    expect((await sentUpdate()).printed_subtypes).toBe("*Kaito*");
  });

  it("a REMIX of a card whose stored words are old-style (`goblin *wizard*`) opens WITH its styling: the twin is set as print sets it, with its words", () => {
    renderForm(
      "remix",
      savedCard({
        title: "urza's tower",
        title_markup: "urza's *tower*",
        subtypes: ["goblin", "wizard"],
        printed_subtypes: "goblin *wizard*",
      }),
    );
    expect(typedInto("subtypes_text")).toBe("Goblin, *Wizard*");
    expect(typedInto("title")).toBe("urza\u2019s *tower* (remix)");
  });

  it("an edit's RESTYLE of an old-style name: leaving the field keeps its characters — Save saves what Enter saves", async () => {
    renderForm("edit", savedCard({ title: "Urza's Tower" }));
    select("title", 7, 12);
    await pressItalic("title");
    await act(async () => {
      fireEvent.blur(field("title"));
      fireEvent.focusOut(field("title"));
    });
    expect(typedInto("title")).toBe("Urza's *Tower*");
    const payload = await sentUpdate();
    expect(payload.title).toBe("Urza's Tower");
    expect(payload.title_markup).toBe("Urza's *Tower*");
  });

  it("a name typed with a span at a dash: leaving the field sets the WORDS as print does and keeps the span on them (never a stale twin)", async () => {
    renderForm("edit", savedCard());
    await type("title", "*Fire -* Ice");
    await act(async () => {
      fireEvent.blur(field("title"));
      fireEvent.focusOut(field("title"));
    });
    expect(typedInto("title")).toBe("*Fire \u2014* Ice");
    const payload = await sentUpdate();
    expect(payload).toMatchObject({ title: "Fire \u2014 Ice", title_markup: "*Fire \u2014* Ice" });
  });

  it("a second part's Subtypes stay editable on an edit (they are sent with the part): styled there, its twin travels with it", async () => {
    renderForm(
      "edit",
      savedCard({
        title: "Fire",
        cost: "{1}{R}",
        card_type: "instant",
        supertype: null,
        subtypes: [],
        power: null,
        toughness: null,
        rules_text: "Fire deals 2 damage.",
        frame_style: { finish: "regular", template: "split" },
        back_face: { title: "Ice", card_type: "instant", cost: "{1}{U}", subtypes: ["Arcane"], rules_text: "Tap target permanent." },
      }),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: /^Right half/ }));
    });
    const input = field("back_face.subtypes_text") as HTMLInputElement;
    expect(input.readOnly).toBe(false);
    select("back_face.subtypes_text", 0, 6);
    await pressItalic("back_face.subtypes_text");
    expect(input.value).toBe("*Arcane*");
    const payload = await sentUpdate();
    expect((payload.back_face as Record<string, unknown>).printed_subtypes).toBe("*Arcane*");
    expect((payload.back_face as Record<string, unknown>).subtypes).toEqual(["Arcane"]);
  });
});
