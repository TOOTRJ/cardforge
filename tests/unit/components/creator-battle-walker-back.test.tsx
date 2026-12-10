// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 5.13a, the independent check of #876 (M1): a NEW battle whose back is
// a planeswalker — a split's right half typed Planeswalker, the kind then
// switched to Battle (the second part carries over). Before 5.13a the
// creator named the ▼ back for it (bodyFor read every non-land type as a
// spell) and the server refused that; once bodyFor gave no body, the creator
// sent none and the gate would have kept it as a legacy back, so the form
// refused it. Since the walker faces (TODO 5.13d) the back is a planeswalker
// face of its own: the creator sends its walker body — the ▼ walker back
// (MOM #239 prints one under a battle; on Transform the family's) — and the
// gate takes it (tests/unit/cards/battle-walker-back-action.test.ts, the
// real action). Never a body-less walker back: a legacy back is never new.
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
  adoptDfcBodiesAction: vi.fn(),
  recordFrameRequestAction: vi.fn(),
}));
vi.mock("@/lib/cards/actions", () => ({
  createCardAction: actions.createCardAction,
  updateCardAction: actions.updateCardAction,
}));
vi.mock("@/lib/cards/dfc-adopt-actions", () => ({ adoptDfcBodiesAction: actions.adoptDfcBodiesAction }));
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: vi.fn() }));
vi.mock("@/lib/frames/frame-request-actions", () => ({ recordFrameRequestAction: actions.recordFrameRequestAction }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({ ScryfallImportDialog: () => null, toastImportNotice: () => {} }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
// The live preview reports what it was handed: the face shown and the back.
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: {
    cardType?: string | null;
    frameStyle?: { template?: string; dfcIcon?: string };
    colorIdentity?: string[];
    face?: string;
    backFace?: unknown;
  }) => (
    <div
      data-testid="card-preview"
      data-card-type={props.cardType ?? ""}
      data-template={props.frameStyle?.template ?? ""}
      data-family={props.frameStyle?.dfcIcon ?? ""}
      data-colour={JSON.stringify(props.colorIdentity ?? [])}
      data-face={props.face ?? ""}
      data-back-face={JSON.stringify(props.backFace ?? null)}
    />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const EVERY_COLOUR = ["w", "u", "b", "r", "g", "c", "m"];
const BASE_VERIFIED = ["m15", "m15artifact", "m15land", "m15pw", "m15token", "saga", "battle", "split", "aftermath", "adventure", "flip"].flatMap((t) =>
  EVERY_COLOUR.map((k) => frameComboKey(t, k)),
);
const TRANSFORM_VERIFIED = [
  ...BASE_VERIFIED,
  frameComboKey("m15dfcfront", "u"),
  frameComboKey("m15dfcfront", "g"),
  frameComboKey("m15dfclandfront", "c"),
  frameComboKey("m15dfcback", "u"),
  frameComboKey("m15dfcback", "g"),
  frameComboKey("m15dfcbackleft", "u"),
  frameComboKey("m15dfcbackleft", "g"),
  frameComboKey("m15dfcbackleft", "c"),
  frameComboKey("m15dfclandback", "c"),
];

type FormProps = Parameters<typeof CardCreatorForm>[0];
function renderForm(props: Partial<FormProps> = {}) {
  return render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured={false}
      verifiedFrameKeys={TRANSFORM_VERIFIED}
      {...props}
    />,
  );
}


beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "22222222-2222-4222-8222-222222222222", slug: "x" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

function preview() {
  const el = screen.getAllByTestId("card-preview")[0];
  return {
    cardType: el.dataset.cardType,
    template: el.dataset.template,
    family: el.dataset.family,
    colour: JSON.parse(el.dataset.colour ?? "[]") as string[],
    face: el.dataset.face,
    backFace: JSON.parse(el.dataset.backFace ?? "null") as Record<string, unknown> | null,
  };
}
function chipIn(group: string, label: RegExp) {
  const radiogroup = screen.getByRole("radiogroup", { name: group });
  const chip = Array.from(radiogroup.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? "")) as HTMLButtonElement | undefined;
  if (!chip) throw new Error(`no ${group} chip ${label}`);
  return chip;
}
async function clickChip(group: string, label: RegExp) {
  await act(async () => {
    fireEvent.click(chipIn(group, label));
  });
}
/** Jump the step rail (xl+; the rail renders the ACTIVE step as a non-button). */
async function goTo(step: RegExp) {
  const rail = screen.getByRole("navigation", { name: /card editor steps/i });
  const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
  if (!button) throw new Error(`no step ${step}`);
  await act(async () => {
    fireEvent.click(button);
  });
}
/** Select a tab of the Front face | Back face switch (TODO 5.14). */
async function faceTab(name: RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole("tab", { name }));
  });
}
const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
async function setField(placeholder: string, value: string) {
  await act(async () => {
    fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
  });
}


const VERIFIED = [
  ...TRANSFORM_VERIFIED,
  ...["battle", "m15dfcback", "m15dfcfront", "m15mdfcfront", "m15mdfcback", "split", "m15pwdfcback"].flatMap((t) => EVERY_COLOUR.map((k) => frameComboKey(t, k))),
];

describe("a split's right half typed Planeswalker, carried onto a double-faced kind, is its walker back (TODO 5.13d)", () => {
  for (const target of [/^Battle/, /^Transform/]) {
    it(`carried onto ${target.source.slice(1)}: saved with its walker body, never body-less`, async () => {
      renderForm({ verifiedFrameKeys: VERIFIED });
      await clickChip("Card type", /^Split/);
      await faceTab(/^Right half/);
      await goTo(/^identity$/i);
      await clickChip("Right half card type", /^Planeswalker/);
      await setField("Ice", "Some Walker");
      await faceTab(/^Left half/).catch(() => undefined);
      await goTo(/^card$/i);
      await clickChip("Card type", target);
      expect(preview().backFace?.card_type).toBe("planeswalker");
      await goTo(/^identity$/i);
      await setField("Emberbound Wyrm", "Invasion of Somewhere");
      await goTo(/^publish$/i);
      await act(async () => {
        fireEvent.click(screen.getByTestId("save-as-draft"));
      });
      await act(async () => {
        fireEvent.click(saveButton());
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
      });
      expect(actions.createCardAction).toHaveBeenCalledTimes(1);
      const back = (actions.createCardAction.mock.calls[0]![0] as { back_face?: Record<string, unknown> }).back_face;
      expect(back).toMatchObject({ card_type: "planeswalker", title: "Some Walker", frame_style: { template: "m15pwdfcback" } });
    }, 120_000);
  }
});
