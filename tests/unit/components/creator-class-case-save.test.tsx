// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER } from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// The Class and Case EDITORS (TODO 4.5e) through the real CardCreatorForm —
// the #858 check: an edit never changes what its maker did not touch.
//   • Another field edited, then every box focused and left: the editors
//     read the opened text from the form state's `defaultValues`, which
//     reads as nothing once another field is dirty — every box was then
//     "edited", set in print typography on blur, and the whole text
//     rewritten ("{W}: level 2" → "Level 2", "that's" → "that’s"; a level
//     with no cost BLOCKED the save).
//   • One box edited: that part alone changes — every other line keeps its
//     characters, a stored "Level 0" its number.
//   • A Case: typing in one box adds no section the text lacks; an empty To
//     solve / Solved on a new or edited text is asked for; never on an
//     untouched edit.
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
const VERIFIED = ["m15", "m15nyx", "class", "case"].flatMap((t) =>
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
/** The pip editors (a walker's rows, a saga's chapters) are contenteditable
 *  boxes named by `data-field`. */
const typeRich = async (name: string, value: string) => {
  const el = document.querySelector(`[data-field="${name}"]`);
  if (!el) throw new Error(`no editor named ${name}`);
  await act(async () => {
    el.textContent = value;
    fireEvent.input(el);
  });
};
/** Focus each rich box and leave it, typing nothing. */
const blurEvery = async (names: readonly string[]) => {
  for (const name of names) {
    const el = document.querySelector(`[data-field="${name}"]`);
    if (!el) throw new Error(`no editor named ${name}`);
    await act(async () => {
      fireEvent.focus(el);
      fireEvent.blur(el);
    });
  }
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




/** Spelled as no editor writes it: a lower-case level line, a level with
 *  no cost, a straight apostrophe, a blank line, a "Level 0". */
const CLASS_TEXT = `${CLASS_REMINDER}\nWhen this Class enters, draw a card. That's all.\n\n{W}: level 0\nCreatures you control get +1/+1.\n: Level 3\nWhenever you attack, scry 1.`;
const CASE_TEXT = `When this Case enters, it's revealed.\nTo solve -- You control three artifacts. ${CASE_SOLVE_REMINDER}\nSolved - Draw a card.`;

const classCard = (rules_text: string, over: Record<string, unknown> = {}) =>
  savedCard({
    title: "Scholar's Talent",
    cost: "{1}{W}",
    color_identity: ["white"],
    supertype: null,
    card_type: "enchantment",
    subtypes: ["Class"],
    flavor_text: null,
    power: null,
    toughness: null,
    rules_text,
    frame_style: { finish: "regular", template: "class" },
    ...over,
  });
const caseCard = (rules_text: string) =>
  classCard(rules_text, { title: "Case of the Open Door", subtypes: ["Case"], frame_style: { finish: "regular", template: "case" } });

describe("a stored Class", () => {
  it("ANOTHER FIELD EDITED, then every box focused and left: the text as stored, byte for byte — and the save not blocked", async () => {
    renderForm("edit", classCard(CLASS_TEXT));
    await type("title", "Sage's Talent");
    await goTo("Text & stats");
    await blurEvery(["class_level_1", "class_level_2", "class_level_3"]);
    const sent = await sentUpdate();
    expect(sent.title).toBe("Sage's Talent");
    expect(sent.rules_text).toBe(CLASS_TEXT);
  });

  it("opens a stored Level 0 as Level 0, and an edit of another level leaves it alone", async () => {
    renderForm("edit", classCard(CLASS_TEXT.replace(": Level 3", "{2}{W}: Level 3")));
    await goTo("Text & stats");
    expect(screen.getByLabelText("Level 0 text")).toBeTruthy();
    await typeRich("class_level_3", "Whenever you attack, scry 2.");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(CLASS_TEXT.replace(": Level 3", "{2}{W}: Level 3").replace("scry 1.", "scry 2."));
  });
});

describe("a stored Case", () => {
  it("ANOTHER FIELD EDITED, then every box focused and left: the text as stored, byte for byte", async () => {
    renderForm("edit", caseCard(CASE_TEXT));
    await type("title", "Case of the Shut Door");
    await goTo("Text & stats");
    await blurEvery(["case_text", "case_to_solve", "case_solved"]);
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(CASE_TEXT);
  });

  it("one section edited: that section alone changes", async () => {
    renderForm("edit", caseCard(CASE_TEXT));
    await goTo("Text & stats");
    await typeRich("case_solved", "Draw two cards.");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(CASE_TEXT.replace("Draw a card.", "Draw two cards."));
  });

  it("an edited Case with no Solved is asked for it — an untouched one never", async () => {
    const stored = "When this Case enters, draw a card.";
    renderForm("edit", caseCard(stored));
    await type("title", "Case of the Half Door");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(stored);
    cleanup();
    actions.updateCardAction.mockClear();

    renderForm("edit", caseCard(stored));
    await goTo("Text & stats");
    await typeRich("case_to_solve", "You attacked this turn.");
    // Typing in To solve adds To solve alone — never an empty Solved.
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Write what the Case does once solved (Solved).");
  });
});

/** The data-field names of the nearest ancestor of `text`'s element that
 *  holds a box — the box a message sits under. */
const boxesBeside = (text: string): string[] => {
  const el = screen.getByText(text);
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const boxes = [...node.querySelectorAll("[data-field], [data-field-anchor]")];
    if (boxes.length > 0) return boxes.map((b) => b.getAttribute("data-field-anchor") ?? b.getAttribute("data-field") ?? "");
  }
  return [];
};
const focusedAnchor = () => (document.activeElement as HTMLElement | null)?.getAttribute("data-field-anchor") ?? null;

describe("a blocked Class / Case save (the #858 check, round 3): the focus and the message on the box to fix", () => {
  it("a level with no cost: its cost group takes the focus and the message sits under it — not under level 1", async () => {
    renderForm("edit", classCard(CLASS_TEXT));
    await goTo("Text & stats");
    await typeRich("class_level_2", "Creatures you control get +2/+2.");
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(focusedAnchor()).toBe("rules_text.level_3_cost"));
    // (In level 3's row: under its cost group, above its text box.)
    expect(boxesBeside("Pick a cost for level 3, or remove it.")).toEqual(["rules_text.level_3_cost", "class_level_3"]);
    expect(document.querySelector('[data-field="class_level_1"]')?.getAttribute("aria-invalid")).not.toBe("true");
    expect(screen.getByTestId("class-level-3-error").textContent).toBe("Pick a cost for level 3, or remove it.");
    expect(screen.getByRole("group", { name: "Level 3 cost" }).getAttribute("aria-describedby")).toBe(screen.getByTestId("class-level-3-error").id);
  });

  it("a Case with no To solve: the To solve box takes the focus and the message", async () => {
    renderForm("edit", caseCard("When this Case enters, draw a card."));
    await goTo("Text & stats");
    await typeRich("case_solved", "Gain 2 life.");
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(focusedAnchor()).toBe("rules_text.case_to_solve"));
    expect(boxesBeside("Write what solves the Case (To solve).")).toEqual(["rules_text.case_to_solve"]);
    expect(document.querySelector('[data-field="case_to_solve"]')?.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelector('[data-field="case_text"]')?.getAttribute("aria-invalid")).not.toBe("true");
  });

  it("a Case with no Solved: the Solved box takes the focus and the message", async () => {
    renderForm("edit", caseCard("When this Case enters, draw a card."));
    await goTo("Text & stats");
    await typeRich("case_to_solve", "You attacked this turn.");
    await save();
    await waitFor(() => expect(focusedAnchor()).toBe("rules_text.case_solved"));
    expect(boxesBeside("Write what the Case does once solved (Solved).")).toEqual(["rules_text.case_solved"]);
  });
});
