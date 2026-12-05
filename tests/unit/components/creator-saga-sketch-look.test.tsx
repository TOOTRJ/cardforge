// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.67 follow-up — the MH2 SKETCH saga (`mh2sketchsaga`), a look for
// plain sagas the maker picks in Variations, in the REAL CardCreatorForm:
// like the textured saga (creator-saga-textured-default.test.tsx), the
// maker's pick sticks through a Creature or a two-face round trip (the #838
// rule; lib/creator/saga-frame-auto.ts isSagaLookToReturnTo), and a Creature
// word while the saga creature body isn't verified in the colour puts the
// card on the saga frame meanwhile — the server refuses a Creature saga on
// the sketch look — and back to the sketch look without the word.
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
vi.mock("@/components/cards/card-preview", () => ({ CardPreview: () => <div data-testid="card-preview" /> }));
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
async function goTo(step: RegExp) {
  const rail = screen.getByRole("navigation", { name: /card editor steps/i });
  const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
  // (The open step's own entry may not be a button.)
  if (button) await click(button);
}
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
async function type(name: string, value: string) {
  const el = await reach(() => document.querySelector<HTMLInputElement>(`[name='${name}']`), name);
  await act(async () => {
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  });
}
async function typeTypes(value: string) {
  const el = await reach(() => document.querySelector<HTMLInputElement>("[data-testid='types-field-input-front']"), "types field");
  await act(async () => {
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  });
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
const rich = (name: string) => document.querySelector<HTMLElement>(`[data-field='${name}']`);
async function typeRich(name: string, value: string) {
  const el = await reach(() => rich(name), name);
  await act(async () => {
    el.textContent = value;
    fireEvent.input(el);
    fireEvent.blur(el);
  });
}
const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
async function sent(action: "createCardAction" | "updateCardAction") {
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  await click(saveButton());
  await waitFor(() => expect(actions[action]).toHaveBeenCalledTimes(1));
  const call = actions[action].mock.calls[0];
  return (action === "createCardAction" ? call[0] : call[1]) as Record<string, unknown>;
}
const template = (payload: Record<string, unknown>) => (payload.frame_style as { template: string }).template;
/** The Variations section's frame chip that is checked (Standard = the saga frame). */
function checkedVariation(): string | null {
  const group = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === "Frame variations");
  const on = Array.from(group?.querySelectorAll("[role='radio']") ?? []).find((c) => c.getAttribute("aria-checked") === "true");
  return on?.textContent ?? null;
}

/** A new Saga: the kind, a colour, a name, a picture and one chapter. */
async function newSaga(verified: string[], colour: RegExp = /^white/i) {
  renderForm(verified);
  await chip("Card type", /^Saga/);
  await chip("Color identity", colour);
  await type("title", "The Long Siege");
  await click(await reach(() => document.querySelector("[data-art-stub='art_url']"), "art"));
  if (!rich("saga_chapters.0.text")) {
    await click(await reach(() => screen.queryByRole("button", { name: /Add chapter/ }), "Add chapter"));
  }
  await typeRich("saga_chapters.0.text", "Draw a card.");
}

describe("a hand-picked MH2 sketch saga is a look the creator comes back to (TODO 4.67 follow-up, the #838 rule)", () => {
  it("survives a Creature round trip", async () => {
    await newSaga(EVERY);
    await chip("Frame variations", /Sketch Saga/i);
    await typeTypes("Enchantment Creature");
    await type("power", "3");
    await type("toughness", "3");
    await typeTypes("Enchantment");
    expect(template(await sent("createCardAction"))).toBe("mh2sketchsaga");
  });

  it("…and Two faces, then One face", async () => {
    await newSaga(EVERY);
    await chip("Frame variations", /Sketch Saga/i);
    await chip("Saga faces", /^Two faces/);
    await chip("Saga faces", /^One face/);
    expect(template(await sent("createCardAction"))).toBe("mh2sketchsaga");
  });

  it("with the saga creature body unverified, a Creature word puts it on the saga frame (the server refuses a Creature saga on the sketch look)", async () => {
    await newSaga(without(frameComboKey("sagacreature", "w")));
    await chip("Frame variations", /Sketch Saga/i);
    await typeTypes("Enchantment Creature");
    await type("power", "3");
    await type("toughness", "3");
    expect(template(await sent("createCardAction"))).toBe("saga");
  });

  it("…and back to the sketch look when the word goes", async () => {
    await newSaga(without(frameComboKey("sagacreature", "w")));
    await chip("Frame variations", /Sketch Saga/i);
    await typeTypes("Enchantment Creature");
    await typeTypes("Enchantment");
    expect(template(await sent("createCardAction"))).toBe("mh2sketchsaga");
  });
});
