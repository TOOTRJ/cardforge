// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { sharedTypeLineOf } from "@/lib/creator/shared-type-line";

// ---------------------------------------------------------------------------
// TODO 4.27 — a Room prints ONE type line for both doors (the shared bar,
// FrameProfile.secondFace.sharedType), so the right door's type is not a
// value of its own: it is the left door's, derived at the save
// (sharedTypeLineOf) — the card page, the deck views and the play exports,
// which read each part's stored type, then say what the card prints. Through
// the real CardCreatorForm:
//   • the right door's tab offers no card type, Types or Subtypes field —
//     one line says the left door's type prints;
//   • the save sends the right door the left door's words, whatever the
//     hidden fields held (a new Room's blank second part is a plain
//     "Enchantment").
// Every other frame keeps the part's own type (creator-face-tabs-payload).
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
vi.mock("@/lib/frames/frame-request-actions", () => ({
  recordFrameRequestAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: () => null,
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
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
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: () => <div data-testid="card-preview" />,
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = ["m15", "room"].flatMap((template) => ["w", "u", "b", "r", "g", "c", "m"].map((key) => frameComboKey(template, key)));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "saved" });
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
  if (button) await click(button);
}
async function chip(group: string, label: RegExp) {
  const radiogroup = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === group);
  const el = Array.from(radiogroup?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? ""));
  if (!el) throw new Error(`no chip ${group} ${label}`);
  await click(el);
}
async function type(name: string, value: string) {
  // (A rules field is the rich editor: `data-field`, typed as text.)
  const el = document.querySelector<HTMLElement>(`[name='${name}'], [data-field='${name}']`);
  if (!el) throw new Error(`no field ${name}`);
  await act(async () => {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      fireEvent.change(el, { target: { value } });
    } else {
      el.textContent = value;
      fireEvent.input(el);
    }
    fireEvent.blur(el);
  });
}
const tab = (index: number) => screen.getByTestId("face-switch").querySelectorAll("[role='tab']")[index] as HTMLElement;

describe("a Room's right door takes the left door's type (TODO 4.27)", () => {
  it("shows the right door no type fields, and saves it the left door's type line", async () => {
    render(
      <CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured={false} verifiedFrameKeys={VERIFIED} />,
    );
    await chip("Card type", /^Room/);
    await chip("Color identity", /^blue/i);
    await goTo(/^identity/i);
    await type("title", "Bottomless Pool");
    await type("subtypes_text", "Room");
    await click(document.querySelector("[data-art-stub='art_url']")!);
    await type("artist_credit", "Diana Franco");

    // The right door: its name — and no type fields of its own.
    await click(tab(1));
    expect(tab(1).getAttribute("aria-selected")).toBe("true");
    await type("back_face.title", "Locker Room");
    expect(document.querySelector("[name='back_face.subtypes_text']")).toBeNull();
    expect(document.querySelector("[data-testid='types-field-input-back']")).toBeNull();
    expect(
      Array.from(document.querySelectorAll("[role='radiogroup']")).some((g) => /card type/i.test(g.getAttribute("aria-label") ?? "") && /door/i.test(g.getAttribute("aria-label") ?? "")),
    ).toBe(false);
    expect(screen.getByTestId("second-part-type-line-shared").textContent).toMatch(/one type line for both doors: the left door's/);

    // Each door's text.
    await goTo(/^text/i);
    await click(tab(0));
    await type("rules_text", "When you unlock this door, return up to one target creature to its owner's hand.");
    await click(tab(1));
    await type("back_face.rules_text", "Whenever one or more creatures you control deal combat damage to a player, draw a card.");

    await goTo(/^publish/i);
    const draft = await waitFor(() => {
      const el = document.querySelector("[data-testid='save-as-draft']");
      if (!el) throw new Error("no draft toggle");
      return el;
    });
    await click(draft);
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    await click(saveButton());
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = JSON.parse(JSON.stringify(actions.createCardAction.mock.calls[0]![0])) as {
      card_type: string;
      subtypes: string[];
      frame_style: { template: string };
      back_face: { title: string; card_type: string; subtypes: string[]; supertype?: string };
    };
    expect(payload.frame_style.template).toBe("room");
    expect(payload.card_type).toBe("enchantment");
    expect(payload.subtypes).toEqual(["Room"]);
    // The right door: the left door's words, not its blank "Enchantment".
    expect(payload.back_face.title).toBe("Locker Room");
    expect(payload.back_face.card_type).toBe("enchantment");
    expect(payload.back_face.subtypes).toEqual(["Room"]);
    expect(payload.back_face.supertype).toBeUndefined();
  }, 60_000);
});

const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;

describe("sharedTypeLineOf", () => {
  const front = { card_type: "enchantment", supertype: "Legendary", printed_types: null, subtypes_text: "Room, Haunt" };
  it("is the first part's type on the Room frame", () => {
    expect(sharedTypeLineOf("room", front)).toEqual({ card_type: "enchantment", supertype: "Legendary", printed_types: undefined, subtypes: ["Room", "Haunt"] });
    expect(sharedTypeLineOf("room", { ...front, printed_types: "Legendary Enchantment" })?.printed_types).toBe("Legendary Enchantment");
  });
  it("is nothing on any other frame: the part keeps its own", () => {
    for (const template of ["split", "aftermath", "adventure", "flip", "prepare", "m15", null]) {
      expect(sharedTypeLineOf(template, front), String(template)).toBeNull();
    }
  });
});
