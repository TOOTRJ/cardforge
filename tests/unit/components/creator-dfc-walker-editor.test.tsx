// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 5.13d — the walker faces' editor through the real CardCreatorForm:
//   • the FRONT face's Planeswalker chip moves the card onto the walker front
//     body, types its back a planeswalker (a walker front turns into one),
//     and the Text step edits ability rows — keyed by the face type, never
//     `kind === "planeswalker"` (the kind stays Transform / Modal): the save
//     writes face_content beside the serialized text, as a walker's does;
//   • the BACK face's Planeswalker: its Loyalty field and its ability rows,
//     a VIEW of back_face.rules_text (owner Q4: no face_content on a back) —
//     a stored text untouched by an edit is sent byte for byte, a row
//     changed rewrites its line alone;
//   • the spark chip only over a walker back (owner Q3), leaving when the
//     back does — and never on a walker front (#904, owner Q2);
//   • the Front face's Planeswalker chip only where the walker back body
//     behind it is verified too, each face in the colour it will wear — or a
//     switch of the card's colour onto one where both are (#904's note,
//     #907's check);
//   • a modal walker back keeps its cost; its rows end at the strip, so the
//     crowding note comes a row sooner there (owner Q6).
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
// The live preview reports what it was handed.
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: {
    cardType?: string | null;
    frameStyle?: { template?: string; dfcIcon?: string; twoColor?: boolean };
    colorIdentity?: string[];
    faceContent?: unknown;
    rulesText?: string | null;
    backFace?: unknown;
  }) => (
    <div
      data-testid="card-preview"
      data-card-type={props.cardType ?? ""}
      data-template={props.frameStyle?.template ?? ""}
      data-family={props.frameStyle?.dfcIcon ?? ""}
      data-two-color={String(props.frameStyle?.twoColor ?? "")}
      data-face-content={JSON.stringify(props.faceContent ?? null)}
      data-back-face={JSON.stringify(props.backFace ?? null)}
    />
  ),
}));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import {
  WALKER_BACK_NOT_IN_BACK_COLOUR,
  WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR,
  WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR,
  walkerColourWords,
  walkerSwitchChipWords,
} from "@/lib/creator/walker-front-pair";
import { chipOff } from "../helpers/chip";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const EVERY_COLOUR = ["w", "u", "b", "r", "g", "c", "m"];
const VERIFIED = [
  "m15",
  "m15artifact",
  "m15land",
  "m15pw",
  "m15dfcfront",
  "m15dfcback",
  "m15dfcbackleft",
  "m15mdfcfront",
  "m15mdfcback",
  "m15pwdfcfront",
  "m15pwdfcback",
  "m15pwdfcbackspark",
  "m15pwdfcbackleft",
  "m15pwmdfcfront",
  "m15pwmdfcback",
].flatMap((t) => EVERY_COLOUR.map((k) => frameComboKey(t, k)));
VERIFIED.push(frameComboKey("m15dfclandfront", "c"), frameComboKey("m15dfclandback", "c"));

type FormProps = Parameters<typeof CardCreatorForm>[0];
function renderForm(props: Partial<FormProps> = {}) {
  return render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured={false}
      verifiedFrameKeys={VERIFIED}
      {...props}
    />,
  );
}

const STORED_BACK_TEXT = "+2: Up to one target creature an opponent controls attacks this turn.\n−2: Hit.\n−8: You get an emblem.";

function savedWalkerCard(): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Garruk Relentless",
    slug: "garruk-relentless",
    game_system_id: GAME,
    cost: "{3}{G}",
    color_identity: ["green"],
    supertype: "Legendary",
    card_type: "planeswalker",
    subtypes: ["Garruk"],
    tags: [],
    rarity: "mythic",
    rules_text: "0: Garruk Relentless deals 3 damage to target creature.\n0: Create a 2/2 green Wolf creature token.",
    flavor_text: null,
    power: null,
    toughness: null,
    loyalty: "3",
    defense: null,
    artist_credit: null,
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template: "m15pwdfcfront", dfcIcon: "sunmoon", collector: "off" },
    visibility: "public",
    back_face: {
      title: "Garruk, the Veil-Cursed",
      card_type: "planeswalker",
      supertype: "Legendary",
      subtypes: ["Garruk"],
      loyalty: "3",
      rules_text: STORED_BACK_TEXT,
      art_url: "https://example.com/back.png",
      frame_style: { template: "m15pwdfcbackleft" },
      color_identity: ["green"],
    },
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: null,
    face_content: {
      v: 1,
      loyalty: {
        abilities: [
          { cost: "0", text: "Garruk Relentless deals 3 damage to target creature." },
          { cost: "0", text: "Create a 2/2 green Wolf creature token." },
        ],
      },
    },
    watermark: null,
    footer_text: null,
    updated_at: "2026-12-09T10:00:00.000Z",
  } as unknown as Card;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "x" });
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "x" });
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
    twoColor: el.dataset.twoColor,
    faceContent: JSON.parse(el.dataset.faceContent ?? "null") as Record<string, unknown> | null,
    backFace: JSON.parse(el.dataset.backFace ?? "null") as Record<string, unknown> | null,
  };
}
function chipIn(group: string, label: RegExp) {
  const radiogroup = screen.getByRole("radiogroup", { name: group });
  const chip = Array.from(radiogroup.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? "")) as HTMLButtonElement | undefined;
  if (!chip) throw new Error(`no ${group} chip ${label}`);
  return chip;
}
const hasChip = (group: string, label: RegExp) =>
  Array.from(screen.getByRole("radiogroup", { name: group }).querySelectorAll("[role='radio']")).some((el) => label.test(el.textContent ?? ""));
async function clickChip(group: string, label: RegExp) {
  await act(async () => {
    fireEvent.click(chipIn(group, label));
  });
}
async function goTo(step: RegExp) {
  const rail = screen.getByRole("navigation", { name: /card editor steps/i });
  const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
  if (!button) throw new Error(`no step ${step}`);
  await act(async () => {
    fireEvent.click(button);
  });
}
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
async function setNamed(name: string, value: string) {
  const el = document.querySelector(`[name="${name}"]`);
  if (!el) throw new Error(`no field ${name}`);
  await act(async () => {
    fireEvent.change(el, { target: { value } });
  });
}
async function typeRich(field: string, value: string) {
  const el = document.querySelector(`[data-field="${field}"]`);
  if (!el) throw new Error(`no rich field ${field}`);
  await act(async () => {
    el.textContent = value;
    fireEvent.input(el);
  });
}
async function addAbility() {
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: /Add ability/ })[0]!);
  });
}
async function saveDraft() {
  await goTo(/^publish$/i);
  await act(async () => {
    fireEvent.click(screen.getByTestId("save-as-draft"));
  });
  await act(async () => {
    fireEvent.click(saveButton());
  });
}

describe("a new transform card with walker faces (TODO 5.13d)", () => {
  it("the front's Planeswalker chip: the walker front, a planeswalker back, loyalty rows on the Text step — saved as a walker's rows; the back's rows a view of its rules text", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwdfcfront");
    expect(preview().cardType).toBe("planeswalker");
    // A walker front turns into a walker: the back is typed so, and said.
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwdfcback" } });
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/back face is a planeswalker too/));
    // The kind stays Transform (the template is its) — its chip lit.
    expect(chipIn("Card type", /^Transform/).getAttribute("aria-checked")).toBe("true");

    await goTo(/^identity$/i);
    await setField("Emberbound Wyrm", "Garruk Relentless");
    // The FRONT's Text step: ability rows (the Planeswalker kind's editor)
    // and the Loyalty field.
    await goTo(/^text/i);
    expect(screen.getByRole("group", { name: /Loyalty abilities/ })).toBeTruthy();
    await addAbility();
    await typeRich("loyalty_abilities.0.text", "Draw a card.");
    await setNamed("loyalty", "3");
    expect(preview().faceContent).toEqual({ v: 1, loyalty: { abilities: [{ cost: "+1", text: "Draw a card." }] } });

    // The BACK's Text step: its Loyalty field and its rows.
    await faceTab(/^Back face/);
    expect(screen.getByTestId("back-walker-rows")).toBeTruthy();
    expect(screen.queryByLabelText("Back face rules text")).toBeNull();
    await setNamed("back_face.loyalty", "4");
    await addAbility();
    await typeRich("back_walker_row_0_text", "Create a 2/2 Wolf.");
    await addAbility();
    await setNamed("back_walker_row_1_cost", "-3");
    await typeRich("back_walker_row_1_text", "Destroy target creature.");
    expect(preview().backFace).toMatchObject({ rules_text: "+1: Create a 2/2 Wolf.\n-3: Destroy target creature." });
    await goTo(/^identity$/i);
    await setField("Insectile Aberration", "Garruk, the Veil-Cursed");

    await saveDraft();
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.createCardAction.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      card_type: "planeswalker",
      loyalty: "3",
      frame_style: { template: "m15pwdfcfront", dfcIcon: "arrows" },
      rules_text: "+1: Draw a card.",
      face_content: { v: 1, loyalty: { abilities: [{ cost: "+1", text: "Draw a card." }] } },
    });
    expect(payload.back_face).toMatchObject({
      title: "Garruk, the Veil-Cursed",
      card_type: "planeswalker",
      loyalty: "4",
      rules_text: "+1: Create a 2/2 Wolf.\n-3: Destroy target creature.",
      frame_style: { template: "m15pwdfcback" },
      color_identity: ["green"],
    });
    expect((payload.back_face as { power?: unknown }).power).toBeUndefined();
    expect(payload.back_face).not.toHaveProperty("face_content");
  });

  it("a creature front over a planeswalker back: the spark chip is offered then (owner Q3) — the spark back — and leaves with the back's type", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^white/i);
    expect(hasChip("Transform icon family", /Spark/)).toBe(false);
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Planeswalker/);
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwdfcback" } });
    await faceTab(/^Front face/);
    expect(hasChip("Transform icon family", /Spark/)).toBe(true);
    await clickChip("Transform icon family", /Spark/);
    expect(preview().family).toBe("spark");
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15pwdfcbackspark" } });
    // The back a creature again: the spark leaves the row, the card goes
    // back to the arrows.
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Creature/);
    await faceTab(/^Front face/);
    expect(hasChip("Transform icon family", /Spark/)).toBe(false);
    expect(preview().family).toBe("arrows");
    expect(preview().backFace).toMatchObject({ card_type: "creature", frame_style: { template: "m15dfcback" } });
  });

  it("a walker front's back is a walker: the other back types are off with the reason", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await clickChip("Front face type", /^Planeswalker/);
    await faceTab(/^Back face/);
    expect(chipOff(chipIn("Back face type", /^Creature/))).toBe(true);
    expect(chipIn("Back face type", /^Creature/).textContent).toMatch(/turns into a planeswalker/);
    expect(chipOff(chipIn("Back face type", /^Planeswalker/))).toBe(false);
    // The front back to a creature: its rows folded into its text, every
    // back type offered again.
    await faceTab(/^Front face/);
    await clickChip("Front face type", /^Creature/);
    expect(preview().template).toBe("m15dfcfront");
    await faceTab(/^Back face/);
    expect(chipOff(chipIn("Back face type", /^Creature/))).toBe(false);
  });
});

describe("a walker front never wears the spark (#904, owner Q2)", () => {
  it("a creature front over a walker back on the spark, turned into a planeswalker front: back to the arrows — the chip leaves the row, the back the ▼ walker back, the save sends the arrows", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Planeswalker/);
    await faceTab(/^Front face/);
    await clickChip("Transform icon family", /Spark/);
    expect(preview().family).toBe("spark");
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15pwdfcbackspark" } });
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwdfcfront");
    await waitFor(() => expect(preview().family).toBe("arrows"));
    expect(hasChip("Transform icon family", /Spark/)).toBe(false);
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwdfcback" } });

    await goTo(/^identity$/i);
    await setField("Emberbound Wyrm", "Garruk Relentless");
    await faceTab(/^Back face/);
    await setField("Insectile Aberration", "Garruk, the Veil-Cursed");
    await saveDraft();
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.createCardAction.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload.frame_style).toMatchObject({ template: "m15pwdfcfront", dfcIcon: "arrows" });
    expect(payload.back_face).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwdfcback" } });
  });
});

describe("the Front face's Planeswalker chip asks the walker back body too (#904's note)", () => {
  // Every walker front ticked; the walker backs left out (the spark's and the
  // 2016–22 one too).
  const frontOnly = VERIFIED.filter((key) => !key.startsWith("m15pwdfcback/") && !key.startsWith("m15pwdfcbackleft/") && !key.startsWith("m15pwdfcbackspark/") && !key.startsWith("m15pwmdfcback/"));

  it("the walker front ticked but no walker back: off with its reason, and a click leaves the card as it was — never a card that can't save", async () => {
    for (const kind of [/^Transform/, /^Modal double-faced/]) {
      renderForm({ verifiedFrameKeys: frontOnly });
      await clickChip("Card type", kind);
      await clickChip("Color identity", /^green/i);
      const before = preview();
      expect(chipOff(chipIn("Front face type", /^Planeswalker/)), String(kind)).toBe(true);
      expect(chipIn("Front face type", /^Planeswalker/).textContent, String(kind)).toMatch(/Frames awaiting verification/);
      expect(chipIn("Front face type", /^Planeswalker/).textContent, String(kind)).toMatch(/Soon$/);
      await clickChip("Front face type", /^Planeswalker/);
      expect(preview().template, String(kind)).toBe(before.template);
      expect(preview().cardType, String(kind)).toBe("creature");
      expect(preview().backFace, String(kind)).toMatchObject({ card_type: "creature" });
      expect(toast.info).not.toHaveBeenCalledWith(expect.stringMatching(/back face is a planeswalker too/));
      cleanup();
    }
  });

  it("asks the walker back in the BACK's own colour where it has one — a transform land back's colourless follows the front again, as the pick makes it", async () => {
    renderForm({ verifiedFrameKeys: [...frontOnly, frameComboKey("m15pwdfcback", "g")] });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(false);
    // The back given its own blue: the walker back isn't ticked in blue —
    // the chip says the back's colour is what blocks it (no card colour
    // would help), with no Soon badge.
    await faceTab(/^Back face/);
    await clickChip("Back face color", /^blue/i);
    await faceTab(/^Front face/);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(true);
    expect(chipIn("Front face type", /^Planeswalker/).textContent).toContain(WALKER_BACK_NOT_IN_BACK_COLOUR);
    expect(chipIn("Front face type", /^Planeswalker/).textContent).not.toMatch(/Frames awaiting verification|Soon/);
    // A LAND back (colourless on the transform land back): the pick hands
    // its colour back to the front, so the green pair is the one asked.
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Land/);
    await faceTab(/^Front face/);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(false);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwdfcfront");
    // (The preview draws the back in the colour it follows: the front's.)
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", color_identity: ["green"], frame_style: { template: "m15pwdfcback" } });
  });

  it("asks the walker back the card's FAMILY derives: the 2016–22 families the left back, the arrows the ▼ back", async () => {
    renderForm({ verifiedFrameKeys: [...frontOnly, frameComboKey("m15pwdfcback", "g")] });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await clickChip("Transform icon family", /^Sun \/ moon/);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(true);
    await clickChip("Transform icon family", /^Arrows/);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(false);
    cleanup();
    // The 2016–22 back ticked instead: Sun / moon lights it, and the pick
    // lands on that back (the pick reads the family as the chip does).
    renderForm({ verifiedFrameKeys: [...frontOnly, frameComboKey("m15pwdfcbackleft", "g")] });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await clickChip("Transform icon family", /^Sun \/ moon/);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(false);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwdfcfront");
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwdfcbackleft" } });
  });

  it("a back with its own colour, verified there, and the walker front not in the card's: the switch moves the card's colour alone — the back keeps its own", async () => {
    const walkerFronts = new Set(["m15pwdfcfront/w", "m15pwdfcfront/r"]);
    renderForm({
      verifiedFrameKeys: [...frontOnly.filter((key) => !key.startsWith("m15pwdfcfront/")), ...walkerFronts, frameComboKey("m15pwdfcback", "u")],
    });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await faceTab(/^Back face/);
    await clickChip("Back face color", /^blue/i);
    await faceTab(/^Front face/);
    // (Only the FRONT blocks it in green: the back's blue is verified —
    // named, #907 round 3.)
    expect(chipIn("Front face type", /^Planeswalker/).textContent).toContain(walkerSwitchChipWords("front"));
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwdfcfront");
    expect(chipIn("Color identity", /^white/i).getAttribute("aria-checked")).toBe("true");
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", color_identity: ["blue"], frame_style: { template: "m15pwdfcback" } });
    expect(toast.info).toHaveBeenCalledWith("The planeswalker front isn't verified in green yet — switched the colour to white.");
  });

  it("the pair ticked in another colour only: the pick switches the card's colour — onto the colour the PAIR is in (red), never the first one the front alone is (white)", async () => {
    // Every walker front ticked in every colour; the ▼ walker back in red.
    renderForm({ verifiedFrameKeys: [...frontOnly, frameComboKey("m15pwdfcback", "r")] });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(false);
    // (The walker front is ticked in green: the BACK blocks it — named.)
    expect(chipIn("Front face type", /^Planeswalker/).textContent).toContain(walkerSwitchChipWords("back"));
    expect(chipIn("Front face type", /^Planeswalker/).textContent).not.toMatch(/Soon/);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwdfcfront");
    expect(chipIn("Color identity", /^red/i).getAttribute("aria-checked")).toBe("true");
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", color_identity: ["red"], frame_style: { template: "m15pwdfcback" } });
    expect(toast.info).toHaveBeenCalledWith("The planeswalker back isn't verified in green yet — switched the colour to red.");
  });

  it("never colourless (#907 round 3): a colourless modal Artifact front picking Planeswalker — the walker bodies ticked in EVERY colour, `c` included — switches to a colour a walker may wear", async () => {
    renderForm();
    await clickChip("Card type", /^Modal double-faced/);
    await clickChip("Front face type", /^Artifact/);
    await clickChip("Color identity", /^colorless/i);
    expect(chipIn("Color identity", /^colorless/i).getAttribute("aria-checked")).toBe("true");
    expect(chipIn("Front face type", /^Planeswalker/).textContent).toContain(walkerSwitchChipWords("colourless"));
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwmdfcfront");
    expect(chipIn("Color identity", /^white/i).getAttribute("aria-checked")).toBe("true");
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", color_identity: ["white"], frame_style: { template: "m15pwmdfcback" } });
    expect(toast.info).toHaveBeenCalledWith("A planeswalker face is never colourless — switched the colour to white.");
  });

  it("a gold card's switch prefers its own colours where one holds the pair (#907 round 3)", async () => {
    // The walker pair ticked in white and black alone.
    renderForm({
      verifiedFrameKeys: [
        ...frontOnly.filter((key) => !key.startsWith("m15pwdfcfront/")),
        ...["w", "b"].flatMap((k) => [frameComboKey("m15pwdfcfront", k), frameComboKey("m15pwdfcback", k)]),
      ],
    });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^multicolor/i);
    const pairChip = (name: RegExp) => within(screen.getAllByRole("group", { name: "Two colours" })[0]!).getByRole("button", { name });
    await act(async () => {
      fireEvent.click(pairChip(/^blue/i));
    });
    await act(async () => {
      fireEvent.click(pairChip(/^black/i));
    });
    expect(chipIn("Front face type", /^Planeswalker/).textContent).toMatch(/picking it switches the colour/);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe("m15pwdfcfront");
    // Blue-black → black (its own colour), never white (the first key).
    expect(chipIn("Color identity", /^black/i).getAttribute("aria-checked")).toBe("true");
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/switched the colour to black\.$/));
  });

  it("a MODAL land back keeps a colour of its own: the walker back is asked in it (never handed back to the front, as a transform land back's is)", async () => {
    renderForm({
      verifiedFrameKeys: [...frontOnly, frameComboKey("m15pwmdfcback", "g"), ...EVERY_COLOUR.map((k) => frameComboKey("m15mdfclandback", k))],
    });
    await clickChip("Card type", /^Modal double-faced/);
    await clickChip("Color identity", /^green/i);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(false);
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Land/);
    await clickChip("Back face color", /^blue/i);
    await faceTab(/^Front face/);
    expect(chipOff(chipIn("Front face type", /^Planeswalker/))).toBe(true);
    expect(chipIn("Front face type", /^Planeswalker/).textContent).toContain(WALKER_BACK_NOT_IN_BACK_COLOUR);
    const before = preview();
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().template).toBe(before.template);
    expect(preview().backFace).toMatchObject({ card_type: "land" });
  });
});

describe("a modal card with a walker back (TODO 5.13d)", () => {
  it("the modal walker back keeps its cost field; its rows end at the strip — the crowding note a row sooner than the transform back's", async () => {
    renderForm();
    await clickChip("Card type", /Modal double-faced/);
    await clickChip("Color identity", /^red/i);
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Planeswalker/);
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", frame_style: { template: "m15pwmdfcback" } });
    await goTo(/^text/i);
    expect(screen.getByRole("group", { name: /Cost/ })).toBeTruthy();
    for (let i = 0; i < 5; i += 1) {
      await addAbility();
      await setNamed(`back_walker_row_${i}_cost`, "+1");
      await typeRich(`back_walker_row_${i}_text`, "Draw a card.");
    }
    // Five one-line rows with a cost: the badges meet above the strip.
    expect(screen.getByTestId("back-rows-crowded")).toBeTruthy();
  });
});

describe("editing a stored walker-faced transform card (TODO 5.13d)", () => {
  it("opens the front's rows from face_content and the back's from its text; an untouched save sends both texts as stored, a changed back row rewrites its line alone", async () => {
    renderForm({ mode: "edit", card: savedWalkerCard() });
    await goTo(/^text/i);
    // The front: two rows from face_content.
    expect(document.querySelector('[data-field="loyalty_abilities.0.text"]')?.textContent).toBe("Garruk Relentless deals 3 damage to target creature.");
    expect(document.querySelector('[data-field="loyalty_abilities.1.text"]')?.textContent).toBe("Create a 2/2 green Wolf creature token.");
    // The back: three rows read from its text, the stored sign kept in the
    // text (the row shows the renderers' reading).
    await faceTab(/^Back face/);
    expect(document.querySelector('[data-field="back_walker_row_2_text"]')?.textContent).toBe("You get an emblem.");
    expect((document.querySelector('[name="back_walker_row_1_cost"]') as HTMLInputElement).value).toBe("-2");
    // Untouched rows (an edit of the back's name alone): both texts byte for
    // byte.
    await goTo(/^identity$/i);
    await setNamed("back_face.title", "Garruk, the Veil-Cursed!");
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const untouched = actions.updateCardAction.mock.calls[0]![1] as Record<string, unknown>;
    expect((untouched.back_face as { rules_text?: string }).rules_text).toBe(STORED_BACK_TEXT);
    expect(untouched.rules_text).toBe(savedWalkerCard().rules_text);
    actions.updateCardAction.mockClear();
    // One back row changed: that line alone is rewritten.
    await goTo(/^text/i);
    await typeRich("back_walker_row_0_text", "Untap target creature.");
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const edited = actions.updateCardAction.mock.calls[0]![1] as Record<string, unknown>;
    expect((edited.back_face as { rules_text?: string }).rules_text).toBe("+2: Untap target creature.\n−2: Hit.\n−8: You get an emblem.");
  });
});

/** A stored row a direct API write gave the spark over a CREATURE back
 *  (#895's R1) — no app path writes it. */
function storedSparkOverCreature(): Card {
  return {
    ...savedWalkerCard(),
    title: "Delver of Secrets",
    slug: "delver-of-secrets",
    cost: "{U}",
    color_identity: ["blue"],
    supertype: null,
    card_type: "creature",
    subtypes: ["Human", "Wizard"],
    rarity: "common",
    rules_text: "Flying",
    power: "1",
    toughness: "1",
    loyalty: null,
    face_content: null,
    frame_style: { finish: "regular", template: "m15dfcfront", dfcIcon: "spark", collector: "off" },
    back_face: {
      title: "Insectile Aberration",
      card_type: "creature",
      subtypes: ["Human", "Insect"],
      power: "3",
      toughness: "2",
      rules_text: "Flying",
      art_url: "https://example.com/back.png",
      frame_style: { template: "m15dfcback" },
      color_identity: ["blue"],
    },
  } as unknown as Card;
}

describe("a stored spark over a creature back (#895's R1; #904 check, F4)", () => {
  it("an EDIT previews and sends the back body the save keeps — the stored key left as it is", async () => {
    renderForm({ mode: "edit", card: storedSparkOverCreature() });
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfcback" } });
    // (An edit opens on Identity: it has no Card step.)
    await setNamed("title", "Delver of Secrets!");
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.updateCardAction.mock.calls[0]![1] as Record<string, unknown>;
    // (No family change sent: the gate's pin keeps the stored key.)
    expect(payload.frame_anatomy).toBeUndefined();
    expect(payload.back_face).toMatchObject({ frame_style: { template: "m15dfcback" } });
  });

  it("an EDIT of such a row whose stored back is the Ixalan parchment keeps that body in the preview, as the server keeps it (#904 fix round 2)", () => {
    const card = storedSparkOverCreature();
    renderForm({
      mode: "edit",
      card: {
        ...card,
        back_face: {
          title: "Spires of Orazca",
          card_type: "land",
          rules_text: "{T}: Add {C}.",
          art_url: "https://example.com/back.png",
          frame_style: { template: "ixalanlandback" },
          color_identity: ["colorless"],
        },
      } as unknown as Card,
    });
    expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" } });
  });

  it("a REMIX (a create on the server) goes back to the arrows — previewed and saved on the ▼ back — and the reset is no change of the maker's", async () => {
    renderForm({ mode: "remix", card: storedSparkOverCreature() });
    await waitFor(() => expect(preview().family).toBe("arrows"));
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfcback" } });
    // Untouched: the automatic reset doesn't make the remix the maker's own
    // (#904 fix round 2, L1) — Save stays off with its note.
    expect(saveButton().disabled).toBe(true);
    expect(document.body.textContent).toMatch(/Change something — the name, art, text or numbers — to make this remix your own\./);
    await setNamed("title", "Delver Remixed");
    expect(saveButton().disabled).toBe(false);
    await saveDraft();
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.createCardAction.mock.calls[0]![0] as Record<string, unknown>;
    expect((payload.frame_style as { dfcIcon?: string }).dfcIcon).toBe("arrows");
    expect(payload.back_face).toMatchObject({ card_type: "creature", frame_style: { template: "m15dfcback" } });
  });
});

describe("the two-colour switch on a mono front over a two-colour back (#905's check, F1)", () => {
  it("is offered — it dresses the BACK, and says so — and off, the back draws its mono master", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^blue/i);
    // A mono front: no switch for it.
    expect(screen.queryByRole("switch", { name: "Two-colour frame" })).toBeNull();
    await faceTab(/^Back face/);
    await clickChip("Back face color", /^multicolor/i);
    // (The "Two colours" row is a multi-select group of toggle buttons.)
    const pairChip = (name: RegExp) => within(screen.getByRole("group", { name: "Two colours" })).getByRole("button", { name });
    await act(async () => {
      fireEvent.click(pairChip(/^blue/i));
    });
    await act(async () => {
      fireEvent.click(pairChip(/^black/i));
    });
    expect(preview().backFace).toMatchObject({ color_identity: ["blue", "black"], frame_style: { template: "m15dfcback" } });
    // A new card starts with the switch on: the back draws its pair…
    const toggle = screen.getByRole("switch", { name: "Two-colour frame" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(preview().twoColor).toBe("true");
    expect(screen.getByTestId("anatomy-note-twoColor-back").textContent).toMatch(/Only the back face is two colours/);
    // …and it describes the switch, after its help (#904 fix round 2).
    const describedBy = (toggle.getAttribute("aria-describedby") ?? "").split(" ");
    expect(describedBy[0]).toBe("anatomy-twoColor-help");
    expect(describedBy.map((id) => document.getElementById(id)?.textContent ?? "").join(" ")).toMatch(/Only the back face is two colours/);
    // …and the switch takes it off: the back is its mono master.
    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(preview().twoColor).toBe("false");
    // (No "Two colours" row for the front here: the back's colour chips name its pair.)
    expect(screen.getAllByRole("group", { name: "Two colours" })).toHaveLength(1);
  });
});

describe("AFTER the pick: the Color and Transform icons rows keep the walker back verified (#907's follow-up)", () => {
  // Every walker FRONT ticked in every colour; the walker backs left out —
  // each case adds the ones it needs.
  const NO_WALKER_BACKS = VERIFIED.filter(
    (key) => !key.startsWith("m15pwdfcback/") && !key.startsWith("m15pwdfcbackleft/") && !key.startsWith("m15pwdfcbackspark/") && !key.startsWith("m15pwmdfcback/"),
  );
  const back = (template: string, ...colours: string[]) => colours.map((k) => frameComboKey(template, k));
  const checked = (group: string, label: RegExp) => chipIn(group, label).getAttribute("aria-checked") === "true";
  /** A NEW card picked onto the walker front in green. */
  async function walkerCard(verified: string[], kind: RegExp = /^Transform/) {
    renderForm({ verifiedFrameKeys: verified });
    await clickChip("Card type", kind);
    await clickChip("Color identity", /^green/i);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().cardType).toBe("planeswalker");
  }

  it("the colour chips: a colour the walker back (following the front) isn't verified in is off with its reason, and a click leaves the card in its colour", async () => {
    // main: blue was on — a click moved the card to blue, which the save refuses.
    await walkerCard([...NO_WALKER_BACKS, ...back("m15pwdfcback", "g", "r")]);
    expect(preview().template).toBe("m15pwdfcfront");
    expect(chipOff(chipIn("Color identity", /^red/i))).toBe(false);
    for (const colour of [/^blue/i, /^white/i, /^black/i, /^multicolor/i]) {
      expect(chipOff(chipIn("Color identity", colour)), String(colour)).toBe(true);
      expect(chipIn("Color identity", colour).textContent, String(colour)).toContain(walkerColourWords("back"));
      expect(chipIn("Color identity", colour).textContent, String(colour)).not.toMatch(/Soon/);
    }
    await clickChip("Color identity", /^blue/i);
    expect(checked("Color identity", /^green/i)).toBe(true);
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", color_identity: ["green"], frame_style: { template: "m15pwdfcback" } });
    // Red, where both faces are: the card moves.
    await clickChip("Color identity", /^red/i);
    expect(checked("Color identity", /^red/i)).toBe(true);
  });

  it("…and names what blocks it: the front, the back or both", async () => {
    // The walker front in green and blue only; the ▼ walker back in green and red.
    await walkerCard([
      ...NO_WALKER_BACKS.filter((key) => !key.startsWith("m15pwdfcfront/")),
      ...back("m15pwdfcfront", "g", "u"),
      ...back("m15pwdfcback", "g", "r"),
    ]);
    expect(chipIn("Color identity", /^red/i).textContent).toContain(walkerColourWords("front"));
    expect(chipIn("Color identity", /^blue/i).textContent).toContain(walkerColourWords("back"));
    expect(chipIn("Color identity", /^white/i).textContent).toContain(walkerColourWords("faces"));
    for (const colour of [/^red/i, /^blue/i, /^white/i]) expect(chipOff(chipIn("Color identity", colour)), String(colour)).toBe(true);
  });

  it("a modal card: the same, on its walker back", async () => {
    await walkerCard([...NO_WALKER_BACKS, ...back("m15pwmdfcback", "g")], /^Modal double-faced/);
    expect(preview().template).toBe("m15pwmdfcfront");
    expect(chipOff(chipIn("Color identity", /^red/i))).toBe(true);
    expect(chipIn("Color identity", /^red/i).textContent).toContain(walkerColourWords("back"));
  });

  it("a back with a colour of its own is judged in IT: the front's colours follow the front alone", async () => {
    // The ▼ walker back ticked in blue alone; the back given its own blue
    // (on its creature body) before the pick.
    renderForm({ verifiedFrameKeys: [...NO_WALKER_BACKS, ...back("m15pwdfcback", "u")] });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await faceTab(/^Back face/);
    await clickChip("Back face color", /^blue/i);
    await faceTab(/^Front face/);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().backFace).toMatchObject({ card_type: "planeswalker", color_identity: ["blue"], frame_style: { template: "m15pwdfcback" } });
    // Red is on (the walker back stays blue, where it is verified).
    expect(chipOff(chipIn("Color identity", /^red/i))).toBe(false);
    await clickChip("Color identity", /^red/i);
    expect(checked("Color identity", /^red/i)).toBe(true);
    expect(preview().backFace).toMatchObject({ color_identity: ["blue"], frame_style: { template: "m15pwdfcback" } });
  });

  it("the cost prompt's Switch: off where the walker back isn't verified, its reason naming the colour — the card keeps its colour", async () => {
    // main: Switch recoloured the card to blue, which the save refuses.
    await walkerCard([...NO_WALKER_BACKS, ...back("m15pwdfcback", "g")]);
    await goTo(/^text/i);
    await act(async () => {
      fireEvent.click(document.querySelector("button[aria-label='Add Blue']")!);
    });
    const button = screen.getByRole("button", { name: /^Switch$/ });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe("The planeswalker back isn't verified in blue yet.");
    await act(async () => {
      fireEvent.click(button);
    });
    await goTo(/^card$/i);
    expect(checked("Color identity", /^green/i)).toBe(true);
  });

  it("the Transform icons: a family whose walker back isn't verified in the card's colour is off with its reason; a click keeps the card's family and back", async () => {
    // main: Sun / moon was on — the card moved onto the left walker back,
    // unticked, and the save refused it.
    await walkerCard([...NO_WALKER_BACKS, ...back("m15pwdfcback", "g")]);
    for (const family of [/^Sun \/ moon/, /^Moon \/ Emrakul/, /^Compass \/ land/, /^Fans/]) {
      expect(chipOff(chipIn("Transform icon family", family)), String(family)).toBe(true);
      expect(chipIn("Transform icon family", family).textContent, String(family)).toContain(WALKER_FAMILY_BACK_NOT_IN_CARD_COLOUR);
    }
    await clickChip("Transform icon family", /^Sun \/ moon/);
    expect(preview().family).toBe("arrows");
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15pwdfcback" } });
    cleanup();
    // The left walker back ticked in green too: on, and the card moves onto it.
    await walkerCard([...NO_WALKER_BACKS, ...back("m15pwdfcback", "g"), ...back("m15pwdfcbackleft", "g")]);
    expect(chipOff(chipIn("Transform icon family", /^Sun \/ moon/))).toBe(false);
    await clickChip("Transform icon family", /^Sun \/ moon/);
    expect(preview().family).toBe("sunmoon");
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15pwdfcbackleft" } });
  });

  it("…asked in the back's OWN colour where it has one, and the chip says so", async () => {
    // The ▼ walker back in blue, the left one in green: the back wears blue.
    renderForm({ verifiedFrameKeys: [...NO_WALKER_BACKS, ...back("m15pwdfcback", "u"), ...back("m15pwdfcbackleft", "g")] });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await faceTab(/^Back face/);
    await clickChip("Back face color", /^blue/i);
    await faceTab(/^Front face/);
    await clickChip("Front face type", /^Planeswalker/);
    expect(preview().backFace).toMatchObject({ color_identity: ["blue"], frame_style: { template: "m15pwdfcback" } });
    expect(chipOff(chipIn("Transform icon family", /^Sun \/ moon/))).toBe(true);
    expect(chipIn("Transform icon family", /^Sun \/ moon/).textContent).toContain(WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR);
  });

  it("an EDIT (no Card step, the colour locked): the Identity step's icons ask the stored back's colour — the stored family stays editable even where its back isn't ticked", async () => {
    // Garruk stored on the sun / moon (the left walker back, green); only
    // the ▼ walker back ticked now.
    renderForm({ mode: "edit", card: savedWalkerCard(), verifiedFrameKeys: [...NO_WALKER_BACKS, ...back("m15pwdfcback", "g")] });
    const revise = () => screen.getByTestId("dfc-icon-family-revise");
    const familyChip = (label: RegExp) =>
      Array.from(revise().querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? "")) as HTMLElement;
    expect(familyChip(/^Sun \/ moon/).getAttribute("aria-checked")).toBe("true");
    expect(chipOff(familyChip(/^Sun \/ moon/))).toBe(false);
    expect(chipOff(familyChip(/^Arrows/))).toBe(false);
    // The other left families derive the STORED left back again: on — the
    // save keeps an unchanged body, ticked or not.
    expect(chipOff(familyChip(/^Fans/))).toBe(false);
    // Untouched, it saves.
    await setNamed("title", "Garruk Relentless!");
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    expect((actions.updateCardAction.mock.calls[0]![1] as Record<string, unknown>).frame_anatomy).toBeUndefined();
    cleanup();
    // The left walker back ticked, the ▼ one not: Arrows off (main: on — the
    // edit re-derived the ▼ back and the save refused it) — in the back
    // face's colour, the stored back's own.
    renderForm({ mode: "edit", card: savedWalkerCard(), verifiedFrameKeys: [...NO_WALKER_BACKS, ...back("m15pwdfcbackleft", "g")] });
    expect(chipOff(familyChip(/^Arrows/))).toBe(true);
    expect(familyChip(/^Arrows/).textContent).toContain(WALKER_FAMILY_BACK_NOT_IN_BACK_COLOUR);
    expect(chipOff(familyChip(/^Fans/))).toBe(false);
  });

  it("a REMIX (a create: no stored body pinned): the same row, every family judged — and no colour row", async () => {
    renderForm({ mode: "remix", card: savedWalkerCard(), verifiedFrameKeys: [...NO_WALKER_BACKS, ...back("m15pwdfcback", "g")] });
    const revise = screen.getByTestId("dfc-icon-family-revise");
    const familyChip = (label: RegExp) =>
      Array.from(revise.querySelectorAll("[role='radio']")).find((el) => label.test(el.textContent ?? "")) as HTMLElement;
    expect(chipOff(familyChip(/^Arrows/))).toBe(false);
    // (Its left back unticked: the remix's save would refuse it.)
    expect(chipOff(familyChip(/^Fans/))).toBe(true);
    // The family it came with stays.
    expect(chipOff(familyChip(/^Sun \/ moon/))).toBe(false);
    // (No colour row on a remix: the colour is the source's.)
    expect(screen.queryByRole("radiogroup", { name: "Color identity" })).toBeNull();
  });
});
