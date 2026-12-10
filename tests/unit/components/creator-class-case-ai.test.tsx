// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CASE_SOLVE_REMINDER, CLASS_REMINDER } from "@/lib/cards/class-case";
import { updateCardSchema } from "@/lib/validation/card";

// ---------------------------------------------------------------------------
// TODO 4.5e PR 4 (owner Q6 (a)), through the real CardCreatorForm: an AI fill
// of the rules text on a card on a Class or Case frame.
//
// - The Text step offers the rules text (PR 1 offered the flavour alone) and
//   the dialog hides nothing.
// - The request sends the card's own text (`locked.class_text` /
//   `case_text` — on those frames only, the kind kept), whose structure the
//   server keeps; the filled text lands as the server hands it — print
//   typography on its PARTS alone, the structure as kept — and saves.
// - A fill on any other card sends what it always sent.
// - A refused plan (CLASS_CASE_TEXT_UNFIT) is the one message: no step,
//   nothing in the form moves.
//
// The dialog is a stand-in; the jobs API is a stubbed fetch (no generation
// is run).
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
const VERIFIED = ["m15", "m15nyx", "class", "case"].flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)));

const TEXT = `${CLASS_REMINDER}\nOld one.\n{2}{W}: Level 2\nOld two.\n{4}{W}: Level 3\nOld three.`;
const CASE_TEXT = `Old own.\nTo solve — Old condition. ${CASE_SOLVE_REMINDER}\nSolved — Old payoff.`;

function savedCard(overrides: Partial<Record<string, unknown>> = {}): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Lanternwright's Calling",
    slug: "lanternwrights-calling",
    game_system_id: GAME,
    cost: "{1}{W}",
    color_identity: ["white"],
    supertype: null,
    card_type: "enchantment",
    subtypes: ["Class"],
    tags: [],
    rarity: "rare",
    rules_text: TEXT,
    flavor_text: null,
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    artist_credit: "Anya Vale",
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template: "class" },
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
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "lanternwrights-calling" });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "lanternwrights-calling" });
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

describe("an AI fill of the rules text on a Class / Case", () => {
  it("offers the rules text (PR 1 offered the flavour alone), sends the card's text as `class_text`, and saves what the server kept and wrote", async () => {
    renderForm(savedCard());
    await goTo("Text & stats");
    expect(dialog.hidden.at(-1)).toBeUndefined();
    expect(screen.getByRole("button", { name: /^Generate rules & flavor with AI$/ })).toBeTruthy();
    expect(screen.queryByText(/rules text yet/)).toBeNull();
    // The parts typed with straight quotes are set as print does; the
    // structure lines arrive as the server kept them.
    const filled = `${CLASS_REMINDER}\nNew "one".\n{2}{W}: Level 2\nNew two.\n{4}{W}: Level 3\nNew three.`;
    await runFill({ rules_text: filled });
    expect(jobs.posted[0]).toMatchObject({ kind: "card_fill", want: ["rules_text"], locked: { class_text: TEXT } });
    expect(jobs.posted[0]!.locked).not.toHaveProperty("case_text");
    expect((jobs.posted[0]!.locked as Record<string, unknown>).rules_text).toBeUndefined();
    const sent = await sentUpdate();
    expect(sent.rules_text).toBe(`${CLASS_REMINDER}\nNew “one”.\n{2}{W}: Level 2\nNew two.\n{4}{W}: Level 3\nNew three.`);
    expect(updateCardSchema.safeParse(sent).success).toBe(true);
  });

  it("a Case sends `case_text`; its words kept as the server kept them", async () => {
    renderForm(savedCard({ subtypes: ["Case"], rules_text: CASE_TEXT, frame_style: { finish: "regular", template: "case" } }));
    await goTo("Text & stats");
    const filled = `New own.\nTo solve -- New condition. ${CASE_SOLVE_REMINDER}\nSolved -- New payoff.`;
    await runFill({ rules_text: filled });
    expect(jobs.posted[0]).toMatchObject({ locked: { case_text: CASE_TEXT } });
    expect(jobs.posted[0]!.locked).not.toHaveProperty("class_text");
    const sent = await sentUpdate();
    // (The section words stay as the server kept them: print typography
    // reads the parts alone.)
    expect(sent.rules_text).toBe(filled);
  });

  it("a refused plan (an odd structure) is the one message: no step, nothing in the form moves", async () => {
    const odd = `${CLASS_REMINDER}\nDraw.\n{1}{W}: Level 2\nScry.`;
    renderForm(savedCard({ rules_text: odd }));
    await goTo("Text & stats");
    const message = "Fix this Class's levels first: it has one level line, and the AI writes print's three levels (two level lines). The AI keeps a Class's level lines exactly as they are, so it won't guess at them. Nothing was charged.";
    jobs.refusal = { ok: false, code: "CLASS_CASE_TEXT_UNFIT", error: message, status: 422 };
    await click(screen.getByTestId("run-fill"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(toast.success).not.toHaveBeenCalled();
    expect(jobs.stepCalls).toBe(0);
    await runFill({ rules_text: TEXT });
    expect(jobs.posted[1]!.locked).toMatchObject({ class_text: odd });
  });

  it("a fill on any other card sends what it always sent — no `class_text` / `case_text`", async () => {
    renderForm(savedCard({ subtypes: [], rules_text: "Draw a card.", frame_style: { finish: "regular", template: "m15" } }));
    await goTo("Text & stats");
    await runFill({ rules_text: "Scry 2." });
    expect(jobs.posted[0]!.locked).not.toHaveProperty("class_text");
    expect(jobs.posted[0]!.locked).not.toHaveProperty("case_text");
  });
});
