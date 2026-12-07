// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 4.7's fuse (the #873 check, M2) — a Card Idea on the split frame's
// fuse dress, through the real CardCreatorForm: the AI is taught nothing of
// the fuse bar until its own PR, so an idea's rules text with no Fuse line
// keeps the card's own Fuse line under it (the bar's words, read from the
// halves' text at render time — lib/cards/fuse.ts), as the Prototype line
// is kept; an idea that writes its own Fuse line is taken as it is; and on
// plain split an idea's text replaces the card's, as before.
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
// The ideas dialog needs the AI: a stand-in that hands the form an idea's
// rules text through the same `onApply` (the text is the test's: `idea`).
const idea = vi.hoisted(() => ({ rules: "Destroy target creature." }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (patch: { rules_text: string; card_type: string }) => void }) => (
    <button type="button" data-testid="idea-apply" onClick={() => props.onApply({ rules_text: idea.rules, card_type: "instant" })}>
      apply idea
    </button>
  ),
}));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: () => <div data-testid="card-preview" />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { FUSE_LINE_TEXT } from "@/lib/cards/fuse";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = ["m15", "split", "fuse"].flatMap((t) =>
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
const sentUpdate = async () => {
  await save();
  await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
  return actions.updateCardAction.mock.calls[0][1] as Record<string, unknown>;
};

/** A stored fuse card on the dress: Wear // Tear, its Fuse line in the FIRST
 *  half alone (the bar reads it from there). */
const fuseCard = (template: "fuse" | "split", over: Record<string, unknown> = {}) =>
  savedCard({
    title: "Wear",
    cost: "{1}{R}",
    color_identity: ["multicolor"],
    supertype: null,
    card_type: "instant",
    subtypes: [],
    flavor_text: null,
    power: null,
    toughness: null,
    rules_text: `Destroy target artifact.\n${FUSE_LINE_TEXT}`,
    frame_style: { finish: "regular", template, partColor: true, firstPartColor: ["red"] },
    back_face: { title: "Tear", cost: "{W}", card_type: "instant", rules_text: "Destroy target enchantment.", color_identity: ["white"] },
    ...over,
  });

describe("a Card Idea on the fuse dress keeps the card's Fuse line (the #873 check, M2)", () => {
  it("an idea's rules text with no Fuse line: the card's own Fuse line stays under it — the bar never empties", async () => {
    idea.rules = "Destroy target creature.";
    renderForm("edit", fuseCard("fuse"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("idea-apply"));
    });
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(`Destroy target creature.\n${FUSE_LINE_TEXT}`);
  });

  it("an idea that writes its own Fuse line is taken as it is", async () => {
    idea.rules = "Destroy target creature.\nFuse";
    renderForm("edit", fuseCard("fuse"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("idea-apply"));
    });
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe("Destroy target creature.\nFuse");
  });

  it("on plain split, an idea's text replaces the card's, as before", async () => {
    idea.rules = "Destroy target creature.";
    renderForm("edit", fuseCard("split"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("idea-apply"));
    });
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe("Destroy target creature.");
  });
});
