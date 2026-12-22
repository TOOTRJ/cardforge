// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { ROOM_REMINDER_TEXT } from "@/lib/cards/room";

// ---------------------------------------------------------------------------
// TODO 4.27's Room follow-up (f): a Room door whose rules text holds the
// unlock reminder — which the frame prints ONCE, in its band — says so under
// its box, gently, through the real CardCreatorForm:
//   • the left door's box and the right door's, each for its own text, the
//     AI's own test of the reminder (in brackets, a near miss, written out);
//   • the note is the box's DESCRIPTION (its id in the editor's
//     aria-describedby, beside the helper), never an alert or a live region;
//   • nothing is blocked or changed: the save keeps the text as typed;
//   • the note goes once the text no longer holds the reminder, and no other
//     card shows it (a split card with the same words).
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
import { ROOM_REMINDER_NOTE } from "@/components/creator/room-reminder-note";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const VERIFIED = ["m15", "room", "split"].flatMap((template) => ["w", "u", "b", "r", "g", "c", "m"].map((key) => frameComboKey(template, key)));

const LEFT_DOOR = "When you unlock this door, return up to one target creature to its owner's hand.";
const RIGHT_DOOR = "Whenever one or more creatures you control deal combat damage to a player, draw a card.";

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
const editor = (name: string) => document.querySelector<HTMLElement>(`[data-field='${name}']`)!;
const notes = () => Array.from(document.querySelectorAll<HTMLElement>("[data-testid='room-reminder-note']"));
/** The ids an element's aria-describedby names. */
const describedBy = (el: HTMLElement) => (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;

/** A new blue Room, named, with a picture and a credit, on the Text step. */
async function newRoom() {
  render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured={false} verifiedFrameKeys={VERIFIED} />);
  await chip("Card type", /^Room/);
  await chip("Color identity", /^blue/i);
  await goTo(/^identity/i);
  await type("title", "Bottomless Pool");
  await type("subtypes_text", "Room");
  await click(document.querySelector("[data-art-stub='art_url']")!);
  await type("artist_credit", "Diana Franco");
  await click(tab(1));
  await type("back_face.title", "Locker Room");
  await click(tab(0));
  await goTo(/^text/i);
}

describe("a Room door holding the unlock reminder says so under its box (TODO 4.27's Room follow-up (f))", () => {
  it("the left door: a gentle line that is the box's description, never an alert — and it goes with the reminder", async () => {
    await newRoom();
    await type("rules_text", LEFT_DOOR);
    expect(notes()).toHaveLength(0);
    const before = describedBy(editor("rules_text"));

    await type("rules_text", `${LEFT_DOOR}\n${ROOM_REMINDER_TEXT}`);
    const [note] = notes();
    expect(notes()).toHaveLength(1);
    expect(note!.textContent).toBe(ROOM_REMINDER_NOTE);
    // The box's description: its helper as before, and the note beside it.
    expect(describedBy(editor("rules_text"))).toEqual([...before, note!.id]);
    // Never an alert or a live region of its own.
    expect(note!.getAttribute("role")).toBeNull();
    expect(note!.getAttribute("aria-live")).toBeNull();
    expect(note!.closest("[role='alert'], [role='status'], [aria-live]")).toBeNull();
    // (No button: nothing to press, nothing changed for the maker.)
    expect(note!.querySelector("button")).toBeNull();

    await type("rules_text", LEFT_DOOR);
    expect(notes()).toHaveLength(0);
    expect(describedBy(editor("rules_text"))).toEqual(before);
  }, 60_000);

  it("the right door, for its own text — a near miss and the reminder written out count too", async () => {
    await newRoom();
    await click(tab(1));
    await type("back_face.rules_text", `${RIGHT_DOOR} (You may cast either half.)`);
    expect(notes()).toHaveLength(1);
    expect(describedBy(editor("back_face.rules_text"))).toContain(notes()[0]!.id);
    await type("back_face.rules_text", `${RIGHT_DOOR}\n${ROOM_REMINDER_TEXT.slice(1, -1)}`);
    expect(notes()).toHaveLength(1);
    await type("back_face.rules_text", RIGHT_DOOR);
    expect(notes()).toHaveLength(0);
    // The left door's box has none: its text holds no reminder.
    await click(tab(0));
    expect(notes()).toHaveLength(0);
  }, 60_000);

  it("blocks nothing: the save keeps both doors' text as typed", async () => {
    await newRoom();
    await type("rules_text", `${LEFT_DOOR}\n${ROOM_REMINDER_TEXT}`);
    await click(tab(1));
    await type("back_face.rules_text", `${RIGHT_DOOR}\n${ROOM_REMINDER_TEXT}`);
    expect(notes()).toHaveLength(1);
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
    const payload = actions.createCardAction.mock.calls[0]![0] as { rules_text: string; back_face: { rules_text: string } };
    expect(payload.rules_text).toContain(ROOM_REMINDER_TEXT);
    expect(payload.back_face.rules_text).toContain(ROOM_REMINDER_TEXT);
  }, 60_000);

  it("no other card shows it: a split card with the same words", async () => {
    render(<CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured={false} verifiedFrameKeys={VERIFIED} />);
    await chip("Card type", /^Split/);
    await goTo(/^text/i);
    await type("rules_text", `${LEFT_DOOR}\n${ROOM_REMINDER_TEXT}`);
    expect(notes()).toHaveLength(0);
    await click(tab(1));
    await type("back_face.rules_text", `${RIGHT_DOOR}\n${ROOM_REMINDER_TEXT}`);
    expect(notes()).toHaveLength(0);
  }, 60_000);
});
