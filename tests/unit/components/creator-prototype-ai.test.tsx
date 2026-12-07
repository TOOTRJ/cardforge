// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { PROTOTYPE_REMINDER } from "@/lib/cards/prototype";
import { updateCardSchema } from "@/lib/validation/card";

// ---------------------------------------------------------------------------
// TODO 4.7, the Prototype frame's AI PR, through the real CardCreatorForm:
// an AI fill of the rules text on a card on the Prototype frame.
//
// - The request sends the designer the card's own text
//   (`locked.prototype_text` — on the Prototype frame only, its kind kept),
//   whose Prototype line the server keeps; the filled text lands as the
//   server hands it and saves as the creator saves one.
// - A fill on any other card sends what it always sent.
// - A refused plan (PROTOTYPE_TEXT_UNFIT) is the one message: no step,
//   nothing in the form moves.
//
// The dialog is a stand-in that hands the form what the real one would; the
// jobs API is a stubbed fetch (no generation is run).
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
const dialog = vi.hoisted(() => ({ hidden: [] as (readonly string[] | undefined)[] }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate, hiddenFields }: { onGenerate: (options: { want: string[] }) => void; hiddenFields?: readonly string[] }) => {
    dialog.hidden.push(hiddenFields);
    return (
      <button type="button" data-testid="run-fill" onClick={() => onGenerate({ want: ["rules_text"] })}>
        run fill
      </button>
    );
  },
}));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: () => <div data-testid="card-preview" />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = ["m15", "m15artifact", "prototype"].flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)));

const LINE = `Prototype {1}{W} — 2/2 ${PROTOTYPE_REMINDER}`;
const TEXT = `${LINE}\nVigilance`;

function savedCard(overrides: Partial<Record<string, unknown>> = {}): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Bastion Sentry",
    slug: "bastion-sentry",
    game_system_id: GAME,
    cost: "{6}",
    color_identity: ["white"],
    supertype: "Artifact",
    card_type: "creature",
    subtypes: ["Construct"],
    tags: [],
    rarity: "rare",
    rules_text: TEXT,
    flavor_text: null,
    power: "5",
    toughness: "5",
    loyalty: null,
    defense: null,
    artist_credit: "Anya Vale",
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template: "prototype" },
    visibility: "public",
    back_face: null,
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: null,
    face_content: null,
    watermark: null,
    footer_text: null,
    updated_at: "2026-12-05T10:00:00.000Z",
    ...overrides,
  } as unknown as Card;
}

const jobs = {
  posted: [] as Record<string, unknown>[],
  fill: {} as Record<string, unknown>,
  stepCalls: 0,
  refusal: null as Record<string, unknown> | null,
};

beforeEach(() => {
  jobs.posted = [];
  jobs.stepCalls = 0;
  jobs.refusal = null;
  dialog.hidden = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      if (url === "/api/ai/jobs") {
        jobs.posted.push(JSON.parse(init!.body!) as Record<string, unknown>);
        if (jobs.refusal) {
          const refusal = jobs.refusal;
          jobs.refusal = null;
          const { status = 502, ...body } = refusal as { status?: number };
          return new Response(JSON.stringify(body), { status });
        }
        return new Response(JSON.stringify({ ok: true, job: { id: "job-1" }, credits: 5 }), { status: 200 });
      }
      if (String(url).startsWith("/api/ai/jobs/job-1/step")) {
        jobs.stepCalls += 1;
        return new Response(JSON.stringify({ ok: true, credits: 4, job: { steps: [{ status: "done", fill: jobs.fill }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "bastion-sentry" });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "bastion-sentry" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const renderForm = (card: Card) =>
  render(<CardCreatorForm mode="edit" card={card} userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={VERIFIED} />);
const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
const goTo = async (step: string) => click(screen.getAllByTitle(`Go to ${step}`)[0]!);
const runFill = async (fill: Record<string, unknown>) => {
  jobs.fill = fill;
  await click(screen.getByTestId("run-fill"));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
};
const sentUpdate = async () => {
  await click(screen.getByRole("button", { name: /^Save$/ }));
  await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
  return actions.updateCardAction.mock.calls[0]![1] as Record<string, unknown>;
};

describe("an AI fill of the rules text on a prototype card", () => {
  it("offers the rules text (PR 1 hid it), tells the designer the card's text, and saves the filled box under the kept Prototype line", async () => {
    renderForm(savedCard());
    await goTo("Text & stats");
    expect(dialog.hidden.at(-1)).toBeUndefined();
    // The Text step's AI block is the ordinary one (PR 1's read "It doesn't
    // write a prototype's rules text yet" and offered flavour only).
    expect(screen.getByRole("button", { name: /^Generate rules, flavor & .+ with AI$/ })).toBeTruthy();
    expect(screen.queryByText(/doesn.t write a prototype/)).toBeNull();
    const filled = `${LINE}\nFlying\nWhen this creature enters, scry 2.`;
    await runFill({ rules_text: filled });
    expect(jobs.posted[0]).toMatchObject({ kind: "card_fill", want: ["rules_text"], locked: { prototype_text: TEXT } });
    expect((jobs.posted[0]!.locked as Record<string, unknown>).rules_text).toBeUndefined();
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(filled);
    expect(updateCardSchema.safeParse(sent).success).toBe(true);
  });

  it("a refused plan (the text came back with no Prototype line) is the one message: no step, nothing in the form moves", async () => {
    renderForm(savedCard({ rules_text: "Vigilance" }));
    await goTo("Text & stats");
    const message = "The AI couldn't write this prototype's Prototype line — nothing was charged. Try again or fill in the Prototype row yourself.";
    jobs.refusal = { ok: false, code: "PROTOTYPE_TEXT_UNFIT", error: message, status: 422 };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(toast.success).not.toHaveBeenCalled();
    expect(jobs.stepCalls).toBe(0);
    expect(jobs.posted[0]).toMatchObject({ kind: "card_fill", locked: { prototype_text: "Vigilance" } });
    // The form is as it was: the next fill is sent the same text.
    await runFill({ rules_text: TEXT });
    expect(jobs.posted[1]!.locked).toMatchObject({ prototype_text: "Vigilance" });
  });

  it("a fill on any other card sends what it always sent — no `prototype_text`", async () => {
    renderForm(savedCard({ frame_style: { finish: "regular", template: "m15artifact" } }));
    await goTo("Text & stats");
    await runFill({ rules_text: "Haste, trample" });
    expect(jobs.posted[0]!.locked).not.toHaveProperty("prototype_text");
  });
});
