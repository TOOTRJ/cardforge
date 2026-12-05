// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import type { ScryfallCard } from "@/lib/scryfall/client";
import printingsFixture from "@/tests/unit/scryfall/fixtures/prototype-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.7, owner decision 4 — a prototype's colour through the REAL
// CardCreatorForm (#863 round 2, fix 3). The colour follows the prototype's
// cost on a NEW card only, until the maker picks a colour; a cost that names
// none is nothing to follow and never re-arms it; an import is a new card
// whose colour the follow keeps following; only into a colour the frame is
// verified in:
//   (a) picked red, then a generic-only cost, then a green one: red stays;
//   (b) picked red, a box typed before the row is filled: red stays;
//   (c) a REMIX opened with a colour other than its band's keeps it;
//   (d) after a creator import the follow is on (the import's colour isn't
//       a pick), and no "you picked" note;
//   (e) with only prototype/w verified, a blue cost leaves the card white,
//       and the note says why.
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
const imports = vi.hoisted(() => ({ onImport: null as null | ((p: unknown) => unknown) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: (props: { onImport: (p: unknown) => unknown }) => {
    imports.onImport = props.onImport;
    return null;
  },
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { colorIdentity?: string[]; rulesText?: string | null }) => (
    <div data-testid="card-preview" data-colors={JSON.stringify(props.colorIdentity ?? [])} data-rules={props.rulesText ?? ""} />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const KEYS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = ["m15", "m15artifact", "m15land", "extendedart", "prototype"].flatMap((t) => KEYS.map((k) => frameComboKey(t, k)));
const PRINTINGS = (printingsFixture as { printings: Record<string, ScryfallCard> }).printings;

function renderForm(mode: "create" | "remix", card?: Card, verified: readonly string[] = EVERY) {
  return render(
    <CardCreatorForm mode={mode} card={card} userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={[...verified]} />,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  imports.onImport = null;
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
async function goToStep(step: RegExp) {
  const rail = screen.getByRole("navigation", { name: /card editor steps/i });
  const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
  if (!button) throw new Error(`no step ${step}`);
  await click(button);
}
async function pickKind(label: RegExp) {
  if (!screen.queryByRole("radiogroup", { name: "Card type" })) await goToStep(/^card/i);
  const group = screen.getByRole("radiogroup", { name: "Card type" });
  const chip = Array.from(group.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? ""));
  if (!chip) throw new Error(`no kind chip ${label}`);
  await click(chip);
}
/** A colour picked BY HAND on the Card step's chips. */
async function pickColour(label: RegExp) {
  if (!screen.queryByRole("radiogroup", { name: "Color identity" })) await goToStep(/^card/i);
  const group = screen.getByRole("radiogroup", { name: "Color identity" });
  const chip = Array.from(group.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? ""));
  if (!chip) throw new Error(`no colour chip ${label}`);
  await click(chip);
}
const costGroup = () => within(screen.getByTestId("prototype-cost"));
async function onTextStep() {
  if (!screen.queryByTestId("prototype-row")) await goToStep(/^text/i);
}
/** The Prototype row's cost, built in its picker: cleared, a generic
 *  number (0 = none), then coloured symbols. */
async function setCost(generic: number, colours: string[]) {
  await onTextStep();
  const clear = costGroup().queryByRole("button", { name: "Clear cost" });
  if (clear) await click(clear);
  if (generic > 0) {
    await act(async () => {
      fireEvent.change(costGroup().getByLabelText("Generic mana amount"), { target: { value: String(generic) } });
    });
    await click(costGroup().getByRole("button", { name: "Add" }));
  }
  for (const colour of colours) await click(costGroup().getByRole("button", { name: `Add ${colour}` }));
}
async function setPt(power: string, toughness: string) {
  await onTextStep();
  await act(async () => {
    fireEvent.change(screen.getByTestId("prototype-power"), { target: { value: power } });
  });
  await act(async () => {
    fireEvent.change(screen.getByTestId("prototype-toughness"), { target: { value: toughness } });
  });
}
const colours = () => JSON.parse(screen.getAllByTestId("card-preview")[0]!.dataset.colors ?? "[]") as string[];
const note = () => screen.queryByTestId("prototype-colour-note")?.textContent ?? null;
const rules = () => screen.getAllByTestId("card-preview")[0]!.dataset.rules ?? "";
async function startOver() {
  await click(screen.getByRole("button", { name: /Start over/ }));
  await click(within(screen.getByRole("dialog")).getByRole("button", { name: /Start over/ }));
}
/** A Variations pick on the Card step. */
async function variation(label: RegExp) {
  if (!screen.queryByRole("radiogroup", { name: "Frame variations" })) await goToStep(/^card/i);
  const group = screen.getByRole("radiogroup", { name: "Frame variations" });
  const chip = Array.from(group.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? ""));
  if (!chip) throw new Error(`no variation ${label}`);
  await click(chip);
}

describe("a new prototype's colour, through the real form (#863 round 2, fix 3)", () => {
  it("follows the prototype's cost into a verified colour", async () => {
    renderForm("create");
    await pickKind(/^Prototype/);
    await setCost(1, ["White"]);
    await setPt("2", "2");
    expect(colours()).toEqual(["white"]);
    await setCost(1, ["Blue", "Blue"]);
    expect(colours()).toEqual(["blue"]);
  });

  it("(a) picked red, then a generic-only cost, then a green one: red stays", async () => {
    renderForm("create");
    await pickKind(/^Prototype/);
    await setCost(1, ["White"]);
    await setPt("2", "2");
    expect(colours()).toEqual(["white"]);
    await pickColour(/^red$/i);
    expect(colours()).toEqual(["red"]);
    await setCost(3, []);
    await setCost(1, ["Green"]);
    expect(colours()).toEqual(["red"]);
    await onTextStep();
    expect(note()).toMatch(/the colour you picked/);
  });

  it("(b) picked red before the row, a box typed first: red stays", async () => {
    renderForm("create");
    await pickKind(/^Prototype/);
    await pickColour(/^red$/i);
    await onTextStep();
    const box = document.querySelector("[data-field='prototype_box']")!;
    await act(async () => {
      box.textContent = "Flying";
      fireEvent.input(box);
    });
    await setCost(1, ["White"]);
    await setPt("2", "2");
    expect(colours()).toEqual(["red"]);
  });

  it("(d) after a creator import the follow is on — the import's colour is no pick", async () => {
    renderForm("create");
    const card = PRINTINGS["bro-80"]!; // Spotter Thopter: a blue band
    await act(async () => {
      imports.onImport!({
        patch: JSON.parse(JSON.stringify(finalizeImportMatch(mapScryfallToFormPatch(card), new Set(EVERY)))),
        importedArtUrl: null,
        source: { name: card.name, scryfallUri: null },
      });
    });
    expect(colours()).toEqual(["blue"]);
    await onTextStep();
    expect(note()).toBeNull();
    // A red symbol added to its {3}{U} (never through a generic-only cost):
    // the band is gold now, and so is the card.
    await click(costGroup().getByRole("button", { name: "Add Red" }));
    expect(colours()).toEqual(["multicolor"]);
    expect(note()).toBeNull();
  });

  it("(e) follows only into a verified colour — with only prototype/w ticked, a blue cost leaves it white, and says why", async () => {
    renderForm("create", undefined, [...["m15", "m15artifact"].flatMap((t) => KEYS.map((k) => frameComboKey(t, k))), "prototype/w"]);
    await pickKind(/^Prototype/);
    await setCost(1, ["White"]);
    await setPt("2", "2");
    expect(colours()).toEqual(["white"]);
    await setCost(1, ["Blue"]);
    expect(colours()).toEqual(["white"]);
    expect(note()).toMatch(/isn't verified in blue/);
  });
});

describe("a remix's colour (#863 round 2, fix 3 (c))", () => {
  it("a remix opened with a colour other than its band keeps it — nothing moves by opening", async () => {
    const stored = {
      id: "22222222-2222-4222-8222-222222222222",
      owner_id: USER,
      title: "Steel Prototype",
      slug: "steel",
      game_system_id: GAME,
      cost: "{6}",
      color_identity: ["red"],
      supertype: "Artifact",
      card_type: "creature",
      subtypes: ["Construct"],
      tags: [],
      rarity: "rare",
      rules_text: "Prototype {1}{W} — 2/2\nFlying",
      flavor_text: null,
      power: "4",
      toughness: "4",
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
      updated_at: "2026-09-29T10:00:00.000Z",
    } as unknown as Card;
    renderForm("remix", stored);
    await act(async () => {});
    expect(colours()).toEqual(["red"]);
    await onTextStep();
    expect(colours()).toEqual(["red"]);
    expect(note()).toMatch(/a remix keeps the colour/);
  });
});

describe("Start over and the frame's own colour switch (#863 round 3)", () => {
  it("Start over turns the follow back on: red picked, Start over, then a white cost — white, no \"you picked\" note", async () => {
    renderForm("create");
    await pickKind(/^Prototype/);
    await pickColour(/^red$/i);
    await startOver();
    await pickKind(/^Prototype/);
    await setCost(1, ["White"]);
    await setPt("2", "2");
    expect(colours()).toEqual(["white"]);
    expect(note()).toBeNull();
  });

  it("a half-typed row never comes back after Start over", async () => {
    renderForm("create");
    await pickKind(/^Prototype/);
    await setCost(1, ["White"]);
    expect(rules()).toBe("");
    await startOver();
    await pickKind(/^Prototype/);
    await setPt("2", "2");
    // No cost was typed on THIS card: no line, nothing followed.
    expect(rules()).not.toMatch(/Prototype/);
    expect(colours()).not.toEqual(["white"]);
  });

  it("a frame pick that switched the colour BY ITSELF is no pick: the follow stays on", async () => {
    const verified = [...["m15", "m15artifact", "prototype"].flatMap((t) => KEYS.map((k) => frameComboKey(t, k))), "m15nyx/w"];
    renderForm("create", undefined, verified);
    // Nyx is verified in white alone: picking it switches the card to white by itself.
    await variation(/^Nyx/);
    expect(colours()).toEqual(["white"]);
    await pickKind(/^Prototype/);
    await setCost(1, ["Blue"]);
    await setPt("2", "2");
    expect(colours()).toEqual(["blue"]);
  });
});

