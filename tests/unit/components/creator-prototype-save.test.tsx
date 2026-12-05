// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 4.7 — a stored prototype card edited through the real CardCreatorForm
// (the Prototype editor: lib/creator/prototype-rows.ts):
//   • its rules text saves byte for byte when the maker did not touch it —
//     another field edited, the box focused and left;
//   • the Prototype row rewrites the Prototype line alone, the box the
//     other lines alone;
//   • its colour is the stored one (owner decision 4), the editor's note
//     says so when the prototype's cost names another;
//   • a NEW card on the frame with no prototype is asked for it, the focus
//     on the row's cost (a blocked save focuses the field to fix).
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
// The ideas dialog needs the AI: a stand-in with ONE button that hands the
// form an idea's rules text (no Prototype line) through the same `onApply`.
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (patch: { rules_text: string }) => void }) => (
    <button type="button" data-testid="idea-apply" onClick={() => props.onApply({ rules_text: "Flying\nWhen this creature enters, draw a card." })}>
      apply idea
    </button>
  ),
}));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: () => <div data-testid="card-preview" />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { PROTOTYPE_COST_TOO_LONG } from "@/lib/creator/prototype-rows";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = ["m15", "m15artifact", "m15land", "prototype"].flatMap((t) =>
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



const REMINDER = "(You may cast this spell with different mana cost, color, and size. It keeps its abilities and types.)";
/** A stored prototype (BRO #34 Autonomous Assembler's shape) with what print
 *  typography would rewrite in its box: straight quotes, a double hyphen. */
const STORED = `Prototype {1}{W} — 2/2 ${REMINDER}\nVigilance -- it's a test.\n{1}, {T}: Put a +1/+1 counter on target "Assembly-Worker" you control.`;
const prototype = (over: Record<string, unknown> = {}) =>
  savedCard({
    title: "Autonomous Assembler",
    cost: "{5}",
    color_identity: ["white"],
    supertype: "Artifact",
    card_type: "creature",
    subtypes: ["Assembly-Worker"],
    flavor_text: null,
    power: "4",
    toughness: "5",
    rules_text: STORED,
    frame_style: { finish: "regular", template: "prototype" },
    ...over,
  });
const focusAndLeave = async (name: string) => {
  const el = document.querySelector(`[data-field="${name}"]`);
  if (!el) throw new Error(`no editor named ${name}`);
  await act(async () => {
    fireEvent.focus(el);
    fireEvent.blur(el);
  });
};
const setInput = async (testId: string, value: string) => {
  await act(async () => {
    fireEvent.change(screen.getByTestId(testId), { target: { value } });
  });
};

describe("a stored prototype card's edit (TODO 4.7)", () => {
  it("another field edited, the box focused and left: the rules text saves byte for byte", async () => {
    renderForm("edit", prototype());
    await type("title", "Autonomous Assembler Prime");
    await goTo("Text & stats");
    expect(screen.getByTestId("prototype-row")).toBeTruthy();
    await focusAndLeave("prototype_box");
    const sent = await sentUpdate();
    expect(sent.title).toBe("Autonomous Assembler Prime");
    expect(sent.rules_text).toBe(STORED);
  });

  it("the row's power rewrites the Prototype line alone — the box as stored", async () => {
    renderForm("edit", prototype());
    await goTo("Text & stats");
    await setInput("prototype-power", "3");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(STORED.replace("— 2/2", "— 3/2"));
  });

  it("the box the maker typed in is tidied alone — the Prototype line as stored", async () => {
    renderForm("edit", prototype());
    await goTo("Text & stats");
    await typeRich("prototype_box", "Vigilance -- and \"ward\"");
    await focusAndLeave("prototype_box");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(`Prototype {1}{W} — 2/2 ${REMINDER}\nVigilance — and “ward”`);
  });

  it("a box typed in and put back as it opened is left alone on blur — the text as stored", async () => {
    const stored = `Prototype {1}{W} — 2/2 ${REMINDER}\nVigilance -- it's a test.`;
    renderForm("edit", prototype({ rules_text: stored }));
    await type("title", "Autonomous Assembler Prime");
    await goTo("Text & stats");
    await typeRich("prototype_box", "Vigilance -- it's a test, again.");
    await typeRich("prototype_box", "Vigilance -- it's a test.");
    await focusAndLeave("prototype_box");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(stored);
  });

  it("an idea's rules text goes into the box under the band — the card's Prototype line kept (owner decision 10)", async () => {
    renderForm("edit", prototype());
    await act(async () => {
      fireEvent.click(screen.getByTestId("idea-apply"));
    });
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(`Prototype {1}{W} — 2/2 ${REMINDER}\nFlying\nWhen this creature enters, draw a card.`);
  });

  it("keeps its stored colour when the prototype's cost names another, and says so", async () => {
    renderForm("edit", prototype({ rules_text: `Prototype {1}{U} — 2/2 ${REMINDER}\nVigilance` }));
    await type("title", "Autonomous Assembler Prime");
    await goTo("Text & stats");
    expect(screen.getByTestId("prototype-colour-note").textContent).toMatch(/blue.*band stays white.*an edit keeps/);
    const sent = await sentUpdate();
    expect(sent.color_identity ?? ["white"]).toEqual(["white"]);
  });
});

/** The front face's Types field (the Identity step), reached from any step. */
async function typesText() {
  const find = () => document.querySelector<HTMLInputElement>("[data-testid='types-field-input-front']");
  if (!find()) {
    for (const step of [/^card/i, /^identity/i]) {
      const rail = screen.getByRole("navigation", { name: /card editor steps/i });
      const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
      if (button) {
        await act(async () => {
          fireEvent.click(button);
        });
      }
      if (find()) break;
    }
  }
  const el = find();
  if (!el) throw new Error("no Types field");
  return el.value;
}
function kindChip(label: RegExp) {
  const group = screen.getByRole("radiogroup", { name: "Card type" });
  const chip = Array.from(group.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? ""));
  if (!chip) throw new Error(`no kind chip ${label}`);
  return chip as HTMLButtonElement;
}
const pickKind = async (label: RegExp) => {
  if (!screen.queryByRole("radiogroup", { name: "Card type" })) {
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    const button = Array.from(rail.querySelectorAll("button")).find((b) => /^card/i.test(b.textContent ?? ""));
    await act(async () => {
      if (button) fireEvent.click(button);
    });
  }
  await act(async () => {
    fireEvent.click(kindChip(label));
  });
};

describe("an incomplete Prototype row never saves the line it no longer shows (#863 round 2, fix 2)", () => {
  const anchorOfFocus = () => document.activeElement?.getAttribute("data-field-anchor");
  it("a new card's emptied power blocks its save — the message on the power, the focus there", async () => {
    renderForm("create", prototype({ id: undefined, rules_text: `Prototype {1}{W} — 2/2 ${REMINDER}\nVigilance` }));
    await goTo("Text & stats");
    await setInput("prototype-power", "");
    expect((screen.getByTestId("prototype-power") as HTMLInputElement).value).toBe("");
    await save();
    expect(actions.createCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(anchorOfFocus()).toBe("rules_text.prototype_power"));
    expect(screen.getByTestId("prototype-row-error").textContent).toMatch(/its power/);
    expect(screen.getByTestId("prototype-power").getAttribute("aria-invalid")).toBe("true");
  });

  it("an edit's emptied toughness blocks its save (another field edited: Save is on) — the focus on the toughness", async () => {
    renderForm("edit", prototype());
    await type("title", "Autonomous Assembler Prime");
    await goTo("Text & stats");
    await setInput("prototype-toughness", "");
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(anchorOfFocus()).toBe("rules_text.prototype_toughness"));
    expect(screen.getByTestId("prototype-row-error").textContent).toMatch(/its toughness/);
  });

  it("an edit's cleared cost blocks its save — the focus on the cost", async () => {
    renderForm("edit", prototype());
    await type("title", "Autonomous Assembler Prime");
    await goTo("Text & stats");
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("prototype-cost")).getByRole("button", { name: "Clear cost" }));
    });
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(anchorOfFocus()).toBe("rules_text.prototype_cost"));
    expect(screen.getByTestId("prototype-row-error").textContent).toMatch(/its mana cost/);
  });

  it("…the row filled again, the save goes — and an untouched edit is never blocked", async () => {
    renderForm("edit", prototype());
    await goTo("Text & stats");
    await setInput("prototype-power", "");
    await setInput("prototype-power", "3");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(STORED.replace("— 2/2", "— 3/2"));
  });
});

describe("a letter in the prototype's power or toughness (#863 round 3)", () => {
  it("keeps the row as typed, marks the input with its own message, never writes an unreadable line — and blocks the save there", async () => {
    renderForm("edit", prototype());
    await type("title", "Autonomous Assembler Prime");
    await goTo("Text & stats");
    await setInput("prototype-power", "a");
    const power = screen.getByTestId("prototype-power") as HTMLInputElement;
    expect(power.value).toBe("a");
    expect(power.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByTestId("prototype-row-error").textContent).toMatch(/power is a number, X or \*/);
    // The line is the stored one, still the row's (never "— A/2" in the box).
    expect(document.querySelector("[data-field='prototype_box']")?.textContent ?? "").not.toMatch(/Prototype/);
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field-anchor")).toBe("rules_text.prototype_power"));
  });

  it("an X or a * is a P/T: it writes the line", async () => {
    renderForm("edit", prototype());
    await goTo("Text & stats");
    await setInput("prototype-power", "*");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(STORED.replace("— 2/2", "— */2"));
  });
});

describe("a prototype cost too wide for the longest box (#863 rounds 2–3)", () => {
  it("five large pips block a new card's save — the message on the cost, the focus there", async () => {
    renderForm("create", prototype({ id: undefined, rules_text: `Prototype {W/U}{W/U}{W/U}{W/U}{W/U} — 2/2 ${REMINDER}\nVigilance` }));
    await save();
    expect(actions.createCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field-anchor")).toBe("rules_text.prototype_cost"));
    expect(screen.getByTestId("prototype-row-error").textContent).toMatch(/too wide for print's longest box/);
  });
});

describe("five symbols with large pips: as many as the longest box holds (#863 round 4)", () => {
  it("one or two hybrid / Phyrexian pips among five save — the discs start on the box's fill", async () => {
    for (const cost of ["{W/P}{1}{W}{W}{W}", "{W/P}{W/P}{1}{W}{W}"]) {
      const line = `Prototype ${cost} — 2/2 ${REMINDER}\nVigilance`;
      renderForm("create", prototype({ id: undefined, rules_text: line }));
      await save();
      await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId("prototype-row-error")).toBeNull();
      cleanup();
      actions.createCardAction.mockClear();
    }
  });

  it("three large pips among five block the save, the message on the cost", async () => {
    renderForm("create", prototype({ id: undefined, rules_text: `Prototype {W/P}{W/P}{W/P}{1}{W} — 2/2 ${REMINDER}\nVigilance` }));
    await save();
    expect(actions.createCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field-anchor")).toBe("rules_text.prototype_cost"));
    expect(screen.getByTestId("prototype-row-error").textContent).toBe(PROTOTYPE_COST_TOO_LONG);
  });
});

describe("a prototype cost of more than five symbols (#863 round 2, fix 6)", () => {
  const sixSymbols = `Prototype {1}{W}{W}{W}{W}{W} — 2/2 ${REMINDER}\nVigilance`;
  it("blocks a new card's save — the message on the cost, the focus there", async () => {
    renderForm("create", prototype({ id: undefined, rules_text: sixSymbols }));
    await save();
    expect(actions.createCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field-anchor")).toBe("rules_text.prototype_cost"));
    expect(screen.getByTestId("prototype-row-error").textContent).toMatch(/too wide for print's longest box/);
  });

  it("…and an edit's — but never an untouched one", async () => {
    renderForm("edit", prototype());
    await goTo("Text & stats");
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        fireEvent.click(within(screen.getByTestId("prototype-cost")).getByRole("button", { name: "Add White" }));
      });
    }
    await save();
    expect(actions.updateCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field-anchor")).toBe("rules_text.prototype_cost"));
    cleanup();
    actions.updateCardAction.mockClear();
    renderForm("edit", prototype({ rules_text: sixSymbols }));
    await type("title", "Autonomous Assembler Prime");
    const sent = await sentUpdate();
    expect(sent.rules_text ?? sixSymbols).toBe(sixSymbols);
  });

  it("five symbols save", async () => {
    const five = `Prototype {1}{W}{W}{W}{W} — 2/2 ${REMINDER}\nVigilance`;
    renderForm("edit", prototype({ rules_text: five }));
    await type("title", "Autonomous Assembler Prime");
    await goTo("Text & stats");
    await setInput("prototype-power", "3");
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(five.replace("— 2/2", "— 3/2"));
  });
});

describe("a new prototype (TODO 4.7)", () => {
  it("the kind's pick writes \"Artifact\" (owner decision 5); leaving the kind takes it out again", async () => {
    renderForm("create");
    await pickKind(/^Prototype/);
    expect(await typesText()).toBe("Artifact Creature");
    await pickKind(/^Creature/);
    expect(await typesText()).toBe("Creature");
  });

  it("on the frame with no Prototype line, its save is asked for one and the focus goes to the row's cost", async () => {
    renderForm("create", prototype({ rules_text: "Vigilance", id: undefined }));
    await save();
    expect(actions.createCardAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.getAttribute("data-field-anchor")).toBe("rules_text.prototype_cost"));
    expect(screen.getByTestId("prototype-row-error").textContent).toMatch(/mana cost and power \/ toughness/);
  });
});
