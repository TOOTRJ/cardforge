// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";

// ---------------------------------------------------------------------------
// TODO 4.7's tall walker in the REAL CardCreatorForm (the #896 check): the
// bordered walker's tall box (m15pwtall) is m15pw's row twin, and where it
// isn't verified in the card's colour the regular box STANDS IN — silently,
// the colour kept:
//   B1 — a four-row walker picking Planeswalker (Variations "Standard") keeps
//        its colour and hears nothing where the tall box isn't ticked in it;
//   R2 — the colour chips never lock on the tall box: a colour the tall box
//        isn't ticked in is open where m15pw is, and picking it brings the
//        card back to m15pw;
//   N5 — crossing four rows where the tall box isn't ticked says nothing;
//   N6 — the Variations note shows only where a tall box is ticked in the
//        card's colour;
//   R4 (the re-check) — a TWO-COLOUR walker wears m15pw's pair dress
//        whatever the order it was built in (the tall box draws no pairs
//        yet): Multicolor picked on the tall box with a two-colour cost, or
//        its pair picked there, takes it back to m15pw; a gold walker of
//        three colours stays on the tall box.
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

const ROWS = [
  ["+1", "Draw a card."],
  ["-3", "Tap target creature."],
  ["-6", "Destroy target permanent."],
  ["-10", "You get an emblem."],
] as const;

/** A new walker: the kind, a colour, a name, a picture, a loyalty and `n` rows. */
async function newWalker(verified: string[], colour: RegExp, n: number) {
  renderForm(verified);
  await chip("Card type", /^Planeswalker/);
  await chip("Color identity", colour);
  await type("title", "Sample Walker");
  await type("loyalty", "4");
  await click(await reach(() => document.querySelector("[data-art-stub='art_url']"), "art"));
  for (let i = 0; i < n; i += 1) await addRow(i);
}
async function addRow(i: number) {
  if (!document.querySelector(`[name='loyalty_abilities.${i}.cost']`)) {
    await click(await reach(() => document.querySelector("[data-row-add]"), "Add ability"));
  }
  await type(`loyalty_abilities.${i}.cost`, ROWS[i]![0]);
  await typeRich(`loyalty_abilities.${i}.text`, ROWS[i]![1]);
}
async function removeLastRow(n: number) {
  await click(await reach(() => screen.queryByRole("button", { name: `Remove ability ${n}` }), "remove row"));
}
const colourChip = (label: RegExp) => {
  const group = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === "Color identity");
  return Array.from(group?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? "")) as HTMLElement | undefined;
};
const verifiedToasts = () => toast.info.mock.calls.map((c) => String(c[0])).filter((m) => /verified/i.test(m));
const TALL = (...keys: string[]) => keys.map((k) => frameComboKey("m15pwtall", k));
const ALL_TALL = TALL("w", "u", "b", "r", "g", "c", "m");
const noteShown = () => document.body.textContent?.includes("takes its tall box at four abilities") ?? false;

describe("B1 — Variations 'Standard' on a four-row walker: the regular box stands in, the colour kept", () => {
  it("blue, the tall box ticked in white only: saved on m15pw, blue, nothing said", async () => {
    await newWalker(without(...TALL("u", "b", "r", "g", "c", "m")), /^blue/i, 4);
    await chip("Frame variations", /^Standard/);
    expect(verifiedToasts()).toEqual([]);
    const payload = await sent("createCardAction");
    expect(template(payload)).toBe("m15pw");
    expect(payload.color_identity).toEqual(["blue"]);
  });

  it("colourless (Karn), every colour but c ticked: saved on m15pw, colourless", async () => {
    await newWalker(without(...TALL("c")), /^colorless/i, 4);
    await chip("Frame variations", /^Standard/);
    expect(verifiedToasts()).toEqual([]);
    const payload = await sent("createCardAction");
    expect(template(payload)).toBe("m15pw");
    expect(payload.color_identity).toEqual(["colorless"]);
  });

  it("ticked nowhere: no 'isn't verified' toast for the pick", async () => {
    await newWalker(without(...ALL_TALL), /^red/i, 4);
    await chip("Frame variations", /^Standard/);
    expect(verifiedToasts()).toEqual([]);
    expect(template(await sent("createCardAction"))).toBe("m15pw");
  });

  it("ticked in the card's colour: the pick lands on the tall box", async () => {
    await newWalker(EVERY, /^blue/i, 4);
    await chip("Frame variations", /^Standard/);
    expect(template(await sent("createCardAction"))).toBe("m15pwtall");
  });
});

describe("R2 — the colour chips never lock on the tall box", () => {
  it("followed onto the tall box in white, blue (unticked there) stays open and brings the card back to m15pw", async () => {
    await newWalker(without(...TALL("u", "b", "r", "g", "c", "m")), /^white/i, 4);
    await goTo(/^card/i);
    const blue = colourChip(/^blue/i)!;
    expect(blue.getAttribute("aria-disabled")).not.toBe("true");
    expect(blue.textContent).not.toMatch(/soon/i);
    await chip("Color identity", /^blue/i);
    const payload = await sent("createCardAction");
    expect(template(payload)).toBe("m15pw");
    expect(payload.color_identity).toEqual(["blue"]);
  });

  it("…and back to white: on the tall box again", async () => {
    await newWalker(without(...TALL("u", "b", "r", "g", "c", "m")), /^white/i, 4);
    await chip("Color identity", /^blue/i);
    await chip("Color identity", /^white/i);
    expect(template(await sent("createCardAction"))).toBe("m15pwtall");
  });
});

describe("N5 — crossing four rows where the tall box isn't ticked says nothing", () => {
  it("3 → 4 → 3 → 4 rows, the tall box ticked nowhere: no toast, saved on m15pw", async () => {
    await newWalker(without(...ALL_TALL), /^green/i, 3);
    await addRow(3);
    await removeLastRow(4);
    await addRow(3);
    expect(verifiedToasts()).toEqual([]);
    expect(template(await sent("createCardAction"))).toBe("m15pw");
  });

  it("ticked in the colour: the fourth row follows onto the tall box", async () => {
    await newWalker(EVERY, /^green/i, 3);
    await addRow(3);
    expect(template(await sent("createCardAction"))).toBe("m15pwtall");
  });
});

describe("N6 — the Variations note shows only where a tall box is ticked in the card's colour", () => {
  it("no tall box ticked in red: no note; ticked: the note", async () => {
    // (Every walker's tall box: the borderless one and the Tarkir ghostfire
    // walker's, TODO 4.5b b3, are Variations chips here too.)
    const otherTall = ["m15borderlesspwtall", "tarkirghostfirepwtall"] as const;
    await newWalker(without(...ALL_TALL, ...otherTall.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k)))), /^red/i, 1);
    await goTo(/^card/i);
    expect(noteShown()).toBe(false);
    cleanup();
    await newWalker(EVERY, /^red/i, 1);
    await goTo(/^card/i);
    expect(noteShown()).toBe(true);
  });
});

async function typeCost(value: string) {
  const el = await reach(() => document.querySelector<HTMLInputElement>("[data-cost-stub]"), "cost");
  await act(async () => {
    fireEvent.change(el, { target: { value } });
  });
}
async function pickPair(...colours: RegExp[]) {
  for (const colour of colours) {
    const el = await reach(() => {
      const group = document.querySelector("[aria-label='Two colours']");
      return (Array.from(group?.querySelectorAll("[role='checkbox'], button") ?? []).find((c) => colour.test(c.textContent ?? "")) as HTMLElement | undefined) ?? null;
    }, `pair ${colour}`);
    await click(el);
  }
}
const pairRowShown = () => document.querySelector("[data-testid='two-colour-row']") !== null;
const saved = (payload: Record<string, unknown>) => ({
  template: template(payload),
  colors: payload.color_identity,
  twoColor: (payload.frame_style as { twoColor?: boolean }).twoColor === true,
});
const ON_PAIRS = { template: "m15pw", colors: ["white", "blue"], twoColor: true };

describe("R4 — a two-colour walker wears m15pw's pair dress, whatever the order (everything ticked)", () => {
  it("four rows on the tall box, the W/U cost, THEN Multicolor: back on m15pw, the pair filled from the cost", async () => {
    await newWalker(EVERY, /^white/i, 4);
    await typeCost("{1}{W}{U}");
    await chip("Color identity", /^multicolor/i);
    expect(saved(await sent("createCardAction"))).toEqual(ON_PAIRS);
  });

  it("…Multicolor, THEN the cost: the same", async () => {
    await newWalker(EVERY, /^white/i, 4);
    await chip("Color identity", /^multicolor/i);
    await typeCost("{1}{W}{U}");
    expect(saved(await sent("createCardAction"))).toEqual(ON_PAIRS);
  });

  it("…the cost and Multicolor FIRST, then four rows: the same", async () => {
    await newWalker(EVERY, /^white/i, 0);
    await typeCost("{1}{W}{U}");
    await chip("Color identity", /^multicolor/i);
    for (let i = 0; i < 4; i += 1) await addRow(i);
    expect(saved(await sent("createCardAction"))).toEqual(ON_PAIRS);
  });

  it("Multicolor on the tall box with no cost: gold there, the Two colours row offered — its pair takes the card back to m15pw", async () => {
    await newWalker(EVERY, /^white/i, 4);
    await chip("Color identity", /^multicolor/i);
    await goTo(/^card/i);
    expect(pairRowShown()).toBe(true);
    await pickPair(/^white/i, /^blue/i);
    expect(saved(await sent("createCardAction"))).toEqual(ON_PAIRS);
  });

  it("a gold walker of three colours ({B}{R}{U}) stays on the tall box, in either order", async () => {
    await newWalker(EVERY, /^black/i, 4);
    await typeCost("{B}{R}{U}");
    await chip("Color identity", /^multicolor/i);
    expect(saved(await sent("createCardAction"))).toMatchObject({ template: "m15pwtall", colors: ["multicolor"] });
    cleanup();
    for (const fn of Object.values(actions)) fn.mockClear();
    await newWalker(EVERY, /^black/i, 0);
    await typeCost("{B}{R}{U}");
    await chip("Color identity", /^multicolor/i);
    for (let i = 0; i < 4; i += 1) await addRow(i);
    expect(saved(await sent("createCardAction"))).toMatchObject({ template: "m15pwtall", colors: ["multicolor"] });
  });
});
