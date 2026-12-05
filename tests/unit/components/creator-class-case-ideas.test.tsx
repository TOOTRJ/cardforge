// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CLASS_REMINDER } from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// Card Ideas on the Class and Case frames (TODO 4.5e; the #858 check, round
// 3 — the AI is taught neither frame until PR 4): an idea whose rules text is
// not in the frame's grammar never sits on it as level 1 — the new card goes
// back to the standard frame, as an idea without the subtype already does.
// Harness: creator-class-case-save.test.tsx.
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
const ideas = vi.hoisted(() => ({ apply: null as null | ((patch: Record<string, unknown>) => void) }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (patch: Record<string, unknown>) => void }) => {
    ideas.apply = props.onApply;
    return null;
  },
}));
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

/** The pip editors (a walker's rows, a saga's chapters) are contenteditable
 *  boxes named by `data-field`. */
/** Focus each rich box and leave it, typing nothing. */
const goTo = async (step: string) => {
  await act(async () => {
    fireEvent.click(screen.getAllByTitle(`Go to ${step}`)[0]);
  });
};





const LEVELS = `${CLASS_REMINDER}\nWhen this Class enters, draw a card.\n{1}{W}: Level 2\nCreatures you control get +1/+1.\n{3}{W}: Level 3\nScry 2.`;
const apply = async (patch: Record<string, unknown>) => {
  await act(async () => {
    ideas.apply!(patch);
  });
};

describe("a Card Idea on a new Class", () => {
  it("follows onto the Class frame with levels — and goes back to the standard frame with free text, never level 1", async () => {
    renderForm("create");
    await apply({ title: "Scholar's Talent", card_type: "enchantment", subtypes_text: "Class", color_identity: ["white"], cost: "{1}{W}", rules_text: LEVELS });
    await goTo("Text & stats");
    await waitFor(() => expect(screen.queryByTestId("class-levels")).not.toBeNull());
    await apply({ title: "Scholar's Insight", rules_text: "Draw a card. Scry 1." });
    await waitFor(() => expect(screen.queryByTestId("class-levels")).toBeNull());
    expect(document.querySelector('[data-field="class_level_1"]')).toBeNull();
    expect(document.querySelector('[data-field="rules_text"]')?.textContent).toBe("Draw a card. Scry 1.");
  });

  it("…an idea whose text IS a Class keeps the frame", async () => {
    renderForm("create");
    await apply({ title: "Scholar's Talent", card_type: "enchantment", subtypes_text: "Class", color_identity: ["white"], cost: "{1}{W}", rules_text: LEVELS });
    await goTo("Text & stats");
    await waitFor(() => expect(screen.queryByTestId("class-levels")).not.toBeNull());
    await apply({ rules_text: LEVELS.replace("Scry 2.", "Scry 3.") });
    expect(screen.queryByTestId("class-levels")).not.toBeNull();
  });
});
