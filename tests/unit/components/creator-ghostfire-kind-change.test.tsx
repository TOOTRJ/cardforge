// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.5b b3 — the kind change keeps the ghostfire TREATMENT (#934's
// independent check, F1 / F2), in the REAL CardCreatorForm:
//   F1 — a ghostfire creature made a planeswalker moves onto the ghostfire
//        walker only where it is published in the card's colour; until then
//        the creator asks as main did ("Switch frame era?"), and "Keep
//        things as they are" keeps the card — never a silent stand-in;
//   F2 — a ghostfire walker made a land is planned as from the base itself
//        (the M15 question), never the full ghostfire frame on a land.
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
const actions = vi.hoisted(() => ({ createCardAction: vi.fn(), updateCardAction: vi.fn() }));
vi.mock("@/lib/cards/actions", () => actions);
vi.mock("@/lib/cards/dfc-adopt-actions", () => ({ adoptDfcBodiesAction: vi.fn() }));
vi.mock("@/lib/decks/card-actions", () => ({ linkDeckCardAction: vi.fn() }));
vi.mock("@/lib/frames/frame-request-actions", () => ({ recordFrameRequestAction: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({ ScryfallImportDialog: () => null, toastImportNotice: () => {} }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { frameStyle?: { template?: string }; cardType?: string }) => (
    <div data-testid="card-preview" data-template={props.frameStyle?.template ?? ""} data-card-type={props.cardType ?? ""} />
  ),
}));
// The cost picker as a plain box (its own tests hold the picker).
vi.mock("@/components/cards/mana-cost-picker", () => ({
  ManaCostPicker: ({ value, onChange }: { value: string; onChange: (next: string) => void }) => (
    <input aria-label="cost" data-cost-stub value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("@/components/creator/art-uploader", () => ({
  ArtUploader: (props: {
    fieldAnchor?: string;
    onArtChange: (next: { artUrl: string | null; artPosition: { focalX: number; focalY: number; scale: number } }) => void;
  }) => (
    <button
      type="button"
      data-field-anchor={props.fieldAnchor}
      data-art-stub={props.fieldAnchor}
      onClick={() => props.onArtChange({ artUrl: "https://example.com/front.png", artPosition: { focalX: 0.5, focalY: 0.5, scale: 1 } })}
    >
      set art
    </button>
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const EVERY = FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)));
const without = (...keys: string[]) => EVERY.filter((key) => !keys.includes(key));

function renderForm(verifiedFrameKeys: string[]) {
  return render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured={false}
      verifiedFrameKeys={verifiedFrameKeys}
    />,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "saved" });
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "saved" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
async function reach<T extends Element>(find: () => T | null, what: string): Promise<T> {
  if (find()) return find()!;
  for (const step of [/^card/i, /^identity/i, /^text/i, /^publish/i]) {
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
    if (button) await click(button);
    if (find()) return find()!;
  }
  throw new Error(`not found anywhere: ${what}`);
}
async function chip(group: string, label: RegExp) {
  const el = await reach(() => {
    const radiogroup = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === group);
    return (
      (Array.from(radiogroup?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? "")) as HTMLElement | undefined) ??
      null
    );
  }, `${group} ${label}`);
  await click(el);
}

const previewTemplate = () => screen.getAllByTestId("card-preview")[0]!.dataset.template ?? "";
const eraQuestion = () => screen.queryByRole("button", { name: /Switch to M15/ });
const WALKER_KEYS = ["tarkirghostfirepw", "tarkirghostfirepwtall"].flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)));

/** A new green creature on the ghostfire showcase. */
async function ghostfireCreature(verified: string[]) {
  renderForm(verified);
  await chip("Card type", /^Creature/);
  await chip("Color identity", /^green/i);
  await chip("Frame variations", /ghostfire/i);
  expect(previewTemplate()).toBe("tarkirghostfire");
}

describe("the ghostfire treatment across a kind change (TODO 4.5b b3)", () => {
  it("F1: the walker not yet published — the creator asks, and keeping leaves the card as it was", async () => {
    await ghostfireCreature(without(...WALKER_KEYS));
    await chip("Card type", /^Planeswalker/);
    expect(eraQuestion()).not.toBeNull();
    await click(screen.getByRole("button", { name: /Keep things as they are/ }));
    expect(previewTemplate()).toBe("tarkirghostfire");
    expect(toast.info.mock.calls.map((c) => String(c[0])).join(" ")).not.toMatch(/Ghostfire Planeswalker/);
  });

  it("F1: the walker published in the colour — it moves straight on, no question", async () => {
    await ghostfireCreature(EVERY);
    await chip("Card type", /^Planeswalker/);
    expect(eraQuestion()).toBeNull();
    expect(previewTemplate()).toBe("tarkirghostfirepw");
  });

  it("F1: only the tall box published — the card moves onto it", async () => {
    await ghostfireCreature(without(...["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey("tarkirghostfirepw", k))));
    await chip("Card type", /^Planeswalker/);
    expect(eraQuestion()).toBeNull();
    expect(previewTemplate()).toBe("tarkirghostfirepwtall");
  });

  it("F2: the walker made a land asks about the M15 frame, never the full ghostfire frame", async () => {
    await ghostfireCreature(EVERY);
    await chip("Card type", /^Planeswalker/);
    expect(previewTemplate()).toBe("tarkirghostfirepw");
    await chip("Card type", /^Land/);
    expect(eraQuestion()).not.toBeNull();
    expect(previewTemplate()).toBe("tarkirghostfirepw");
  });

  it("the walker made a creature goes back onto the ghostfire frame", async () => {
    await ghostfireCreature(EVERY);
    await chip("Card type", /^Planeswalker/);
    await chip("Card type", /^Creature/);
    expect(eraQuestion()).toBeNull();
    expect(previewTemplate()).toBe("tarkirghostfire");
  });
});
