// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CLASS_REMINDER } from "@/lib/cards/class-case";

// ---------------------------------------------------------------------------
// The textured Class / Case switch in the creator (TODO 4.5e PR 3; owner
// answers of 2026-12-06): a NEW Class / Case the subtype follow puts on the
// Class / Case starts on its TEXTURED look where that is verified in its
// colour — never gold, two-colour or colourless — and a colour picked
// afterwards moves it on or off; the plain frame picked by hand sticks.
// Harness: creator-class-case-ideas.test.tsx (an idea writes the subtype).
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
  CardPreview: (props: { frameStyle?: { template?: string } }) => <div data-testid="card-preview" data-template={props.frameStyle?.template ?? ""} />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = [
  ...["m15", "m15nyx", "class"].flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k))),
  ...["w", "u", "b", "r", "g", "m"].map((k) => frameComboKey("case", k)),
  frameComboKey("case", "c"),
  // The textured Class in white and blue; the textured Case in blue alone.
  frameComboKey("classnyx", "w"),
  frameComboKey("classnyx", "u"),
  frameComboKey("casenyx", "u"),
];


function renderForm(
  mode: "create" | "edit" | "remix",
  card?: Card,
  viewer: { isPaid?: boolean; defaultFooterText?: string | null; verifiedFrameKeys?: string[] } = {},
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
const CASE = "When this Case enters, draw a card.\nTo solve — You control three artifacts.\nSolved — Scry 1.";
const apply = async (patch: Record<string, unknown>) => {
  await act(async () => {
    ideas.apply!(patch);
  });
};
const template = () => screen.getByTestId("card-preview").getAttribute("data-template");

describe("a NEW Class / Case and its textured look", () => {
  it("starts on the textured look where it is verified in the card's colour", async () => {
    renderForm("create");
    await apply({ title: "Scholar's Talent", card_type: "enchantment", subtypes_text: "Class", color_identity: ["white"], cost: "{1}{W}", rules_text: LEVELS });
    await waitFor(() => expect(template()).toBe("classnyx"));
  });

  it("stays on the plain frame where the textured look isn't verified in the colour (the textured Case: blue only)", async () => {
    renderForm("create");
    await apply({ title: "Case of the Open Door", card_type: "enchantment", subtypes_text: "Case", color_identity: ["white"], cost: "{1}{W}", rules_text: CASE });
    await waitFor(() => expect(template()).toBe("case"));
    cleanup();
    renderForm("create");
    await apply({ title: "Case of the Open Door", card_type: "enchantment", subtypes_text: "Case", color_identity: ["blue"], cost: "{1}{U}", rules_text: CASE });
    await waitFor(() => expect(template()).toBe("casenyx"));
  });

  it("never takes a gold, two-colour or colourless card there", async () => {
    renderForm("create", undefined, { verifiedFrameKeys: [...VERIFIED, frameComboKey("classnyx", "m"), frameComboKey("casenyx", "c")] });
    await apply({ title: "Bard Class", card_type: "enchantment", subtypes_text: "Class", color_identity: ["red", "green"], cost: "{R}{G}", rules_text: LEVELS });
    await waitFor(() => expect(template()).toBe("class"));
    cleanup();
    renderForm("create", undefined, { verifiedFrameKeys: [...VERIFIED, frameComboKey("casenyx", "c")] });
    await apply({ title: "Case of the Shattered Pact", card_type: "enchantment", subtypes_text: "Case", color_identity: ["colorless"], cost: "{2}", rules_text: CASE });
    await waitFor(() => expect(template()).toBe("case"));
  });
});
