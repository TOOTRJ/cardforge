// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";

// ---------------------------------------------------------------------------
// TODO 5.2 — the double-faced editor through the real CardCreatorForm: the
// Transform chip (dark until a front AND the default back are verified; the
// Modal chip the same on 5.1b's bodies), the Card step's face-type and icon-family
// rows, the back-face panel on the Identity step, the live preview's back
// (its own body and colour, flipped when the panel takes focus), the save
// (the derived body, the explicit colour, no cost on a transform back, the
// back's art required to publish), an edit's family patch, and the Q3 hint
// on an imported card.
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
import { chipOff } from "../helpers/chip";

const GAME = "33333333-3333-4333-8333-333333333333";
const CARD_ID = "22222222-2222-4222-8222-222222222222";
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

function savedCard(overrides: Partial<Record<string, unknown>> = {}): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Delver of Secrets",
    slug: "delver-of-secrets",
    game_system_id: GAME,
    cost: "{U}",
    color_identity: ["blue"],
    supertype: null,
    card_type: "creature",
    subtypes: ["Human", "Wizard"],
    tags: [],
    rarity: "common",
    rules_text: null,
    flavor_text: null,
    power: "1",
    toughness: "1",
    loyalty: null,
    defense: null,
    artist_credit: null,
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template: "m15dfcfront", dfcIcon: "arrows", collector: "2023" },
    visibility: "public",
    back_face: {
      title: "Insectile Aberration",
      card_type: "creature",
      subtypes: ["Human", "Insect"],
      power: "3",
      toughness: "2",
      art_url: "https://example.com/back.png",
      frame_style: { template: "m15dfcback" },
      color_identity: ["blue"],
    },
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: null,
    face_content: null,
    watermark: null,
    footer_text: null,
    updated_at: "2026-10-02T10:00:00.000Z",
    ...overrides,
  } as unknown as Card;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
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

describe("the kind chips", () => {
  it("Transform is dark with the hint until a front AND the default back are verified; Modal stays dark", () => {
    renderForm({ verifiedFrameKeys: [...BASE_VERIFIED, frameComboKey("m15dfcfront", "u")] });
    const transform = chipIn("Card type", /^Transform/);
    expect(chipOff(transform)).toBe(true);
    expect(transform.textContent).toMatch(/Frames awaiting verification/);
    expect(chipOff(chipIn("Card type", /Modal double-faced/))).toBe(true);
    cleanup();
    renderForm();
    expect(chipOff(chipIn("Card type", /^Transform/))).toBe(false);
    expect(chipIn("Card type", /^Transform/).textContent).toMatch(/the front transforms into its back/);
    expect(chipOff(chipIn("Card type", /Modal double-faced/))).toBe(true);
  });
});

describe("a new transform card", () => {
  it("picking Transform moves onto the front body with the arrows family and a forced creature back; the face-type and family rows appear", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    expect(preview().template).toBe("m15dfcfront");
    expect(preview().family).toBe("arrows");
    expect(preview().cardType).toBe("creature");
    expect(screen.getByTestId("dfc-front-type")).toBeTruthy();
    expect(screen.getByTestId("dfc-icon-family")).toBeTruthy();
    // The new card was colourless; the front body isn't verified in `c`
    // here, so the colour followed the frame to blue (and said so).
    expect(preview().colour).toEqual(["blue"]);
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/switched the colour to blue/));
    // The back draws on its own body in the front's colour — the preview's
    // backFace carries the body and the colour the save will store.
    expect(preview().backFace).toMatchObject({ card_type: "creature", frame_style: { template: "m15dfcback" }, color_identity: ["blue"] });
  });

  it("a double-faced creature can't be colourless (D2): the front's `c` verified, the colour still moves off it and says so; the Colorless chip is dark with the reason until the type says Artifact", async () => {
    renderForm({ verifiedFrameKeys: [...TRANSFORM_VERIFIED, frameComboKey("m15dfcfront", "c")] });
    await clickChip("Card type", /^Transform/);
    expect(preview().colour).toEqual(["blue"]);
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/can't be colourless — switched the colour to blue/));
    expect(chipOff(chipIn("Color identity", /^colorless/i))).toBe(true);
    expect(chipIn("Color identity", /^colorless/i).textContent).toMatch(/needs “Artifact”/);
    await clickChip("Front face type", /^Artifact/);
    expect(chipOff(chipIn("Color identity", /^colorless/i))).toBe(false);
    await clickChip("Color identity", /^colorless/i);
    expect(preview().colour).toEqual(["colorless"]);
    // Back to a creature: off colourless again.
    await clickChip("Front face type", /^Creature/);
    expect(preview().colour).toEqual(["blue"]);
  });

  it("the front's face type moves the card between the spell and the land front, keeping the colour verified", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^blue/i);
    expect(preview().colour).toEqual(["blue"]);
    await clickChip("Front face type", /^Land/);
    expect(preview().cardType).toBe("land");
    expect(preview().template).toBe("m15dfclandfront");
    // The land front is verified in colourless only: the colour follows.
    expect(preview().colour).toEqual(["colorless"]);
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/switched the colour to colorless/));
    await clickChip("Front face type", /^Creature/);
    expect(preview().template).toBe("m15dfcfront");
  });

  it("the family picks the back body; the back's own colour wins over the front's; the Back face tab — never a focus — turns the preview", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^blue/i);
    await clickChip("Transform icon family", /Sun \/ moon/);
    expect(preview().family).toBe("sunmoon");
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfcbackleft" }, color_identity: ["blue"] });
    // The old Back face panel is gone: the switch is the way to the back.
    expect(screen.queryByTestId("dfc-face-panel")).toBeNull();
    expect(screen.getByTestId("face-switch")).toBeTruthy();
    expect(preview().face).toBe("front");
    await faceTab(/^Back face/);
    expect(preview().face).toBe("back");
    // A focus in a back field changes nothing about the face shown.
    await goTo(/^identity$/i);
    await act(async () => {
      fireEvent.focus(screen.getByPlaceholderText("Insectile Aberration"));
    });
    expect(preview().face).toBe("back");
    // No cost on a transform back: the Text step says so where it would be.
    await goTo(/^text/i);
    expect(screen.getByTestId("back-no-cost-note")).toBeTruthy();
    expect(document.querySelector("[name='back_face.cost']")).toBeNull();
    // The back's type and colour chips are on the Card step, as the front's.
    await goTo(/^card$/i);
    await clickChip("Back face color", /^green/i);
    expect(preview().backFace).toMatchObject({ color_identity: ["green"] });
    // The back's own body in the summary; its unverified colours are dark.
    expect(chipOff(chipIn("Back face color", /^red/i))).toBe(true);
    // A colourless back needs an Artifact word on a spell body (D2): the
    // chip is dark with the reason until the back's type says Artifact.
    expect(chipOff(chipIn("Back face color", /^colorless/i))).toBe(true);
    expect(chipIn("Back face color", /^colorless/i).textContent).toMatch(/needs “Artifact”/);
    await clickChip("Back face type", /^Artifact/);
    expect(chipOff(chipIn("Back face color", /^colorless/i))).toBe(false);
  });

  it("the back face has its own Types field (3b.16): pre-filled with its type's word, the maker's order kept, following the back's type when it changes", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^blue/i);
    await faceTab(/^Back face/);
    await goTo(/^identity$/i);
    const back = () => screen.getByTestId("types-field-input-back") as HTMLInputElement;
    expect(back().value).toBe("Creature");
    expect(preview().backFace).not.toHaveProperty("printed_types");
    await act(async () => {
      fireEvent.change(back(), { target: { value: "creature legendary horror" } });
      fireEvent.blur(back());
    });
    expect(back().value).toBe("Creature Legendary Horror");
    // The preview's back carries the typed line and the words but "Creature".
    expect(preview().backFace).toMatchObject({ supertype: "Legendary Horror", printed_types: "Creature Legendary Horror" });
    // The back's type changes: the old type's word becomes the new one's,
    // where the maker set it; the other words are kept and re-read.
    await goTo(/^card$/i);
    await clickChip("Back face type", /^Artifact/);
    await goTo(/^identity$/i);
    expect(back().value).toBe("Artifact Legendary Horror");
    expect(preview().backFace).toMatchObject({ card_type: "artifact", supertype: "Legendary Horror" });
    await act(async () => {
      fireEvent.click(screen.getByTestId("types-field-reset-back"));
    });
    expect(preview().backFace).not.toHaveProperty("printed_types");
    // The built line (TODO 1.20): ranked words in printed order, nothing
    // moved across a word the order doesn't know ("Horror").
    expect(back().value).toBe("Legendary Horror Artifact");
  });

  it("a land back goes colourless (the land back is verified on `c` alone) and follows the front again when the type leaves land", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^green/i);
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Land/);
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] });
    expect(chipOff(chipIn("Back face color", /^colorless/i))).toBe(false);
    await clickChip("Back face type", /^Creature/);
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfcback" }, color_identity: ["green"] });
  });

  it("a MODAL land back keeps following the front (5.1b: one land tint per colour, verified per colour) — never the colourless stand-in — and a modal back keeps its cost field", async () => {
    renderForm({
      verifiedFrameKeys: [
        ...BASE_VERIFIED,
        frameComboKey("m15mdfcfront", "u"),
        frameComboKey("m15mdfcback", "u"),
        frameComboKey("m15mdfclandback", "u"),
      ],
    });
    await clickChip("Card type", /Modal double-faced/);
    await clickChip("Color identity", /^blue/i);
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Land/);
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15mdfclandback" }, color_identity: ["blue"] });
    expect(screen.getByTestId("dfc-back-color").textContent).toMatch(/follows the front/);
    await clickChip("Back face type", /^Sorcery/);
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15mdfcback" }, color_identity: ["blue"] });
    await goTo(/^text/i);
    expect(document.querySelector("[name='back_face.cost']") ?? screen.getByRole("tabpanel").textContent).toBeTruthy();
    expect(screen.getByRole("tabpanel").textContent).toMatch(/Back face — Cost/);
    expect(screen.queryByTestId("back-no-cost-note")).toBeNull();
  });

  it("saves the derived body, the explicit colour and no cost; the back's art is needed to publish", async () => {
    actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "delver-of-secrets" });
    renderForm();
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^blue/i);
    await goTo(/^identity$/i);
    await setField("Emberbound Wyrm", "Delver of Secrets");
    await faceTab(/^Back face/);
    await setField("Insectile Aberration", "Insectile Aberration");
    // Front art, no back art: the Save hint asks for the back's artwork.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    });
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByTestId("save-needs").textContent).toBe("Still needed to save: Front face — artwork · Back face — artwork.");
    expect(actions.createCardAction).not.toHaveBeenCalled();
    // A draft needs neither.
    await goTo(/^publish$/i);
    await act(async () => {
      fireEvent.click(screen.getByTestId("save-as-draft"));
    });
    expect(saveButton().disabled).toBe(false);
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.createCardAction.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.frame_style).toMatchObject({ template: "m15dfcfront", dfcIcon: "arrows" });
    expect(payload.back_face).toMatchObject({
      title: "Insectile Aberration",
      card_type: "creature",
      frame_style: { template: "m15dfcback" },
      color_identity: ["blue"],
    });
    expect(payload.back_face).not.toHaveProperty("cost");
    expect(payload).not.toHaveProperty("back_card_id");
    expect(payload.visibility).toBe("private");
  });

  it("leaving the Transform kind drops the forced back face with it", async () => {
    renderForm();
    await clickChip("Card type", /^Transform/);
    expect(preview().backFace).not.toBeNull();
    await clickChip("Card type", /^Creature$/);
    expect(preview().template).toBe("m15");
    expect(preview().backFace).toBeNull();
  });
});

describe("editing a stored transform card", () => {
  it("locks the back's type AND colour (owner 2026-10-05) with the lock's copy, shows the family chips in the panel, and sends a family change as frame_anatomy.dfcIcon with the stored colour", async () => {
    actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "delver-of-secrets" });
    renderForm({ mode: "edit", card: savedCard() });
    // The locked rows are the Back face tab's, on the Identity step (an
    // edit has no Card step).
    expect(screen.queryByTestId("dfc-back-type-locked")).toBeNull();
    await faceTab(/^Back face/);
    expect(screen.getByTestId("dfc-back-type-locked").textContent).toMatch(/Creature/);
    expect(screen.queryByRole("radiogroup", { name: "Back face type" })).toBeNull();
    // The colour is read-only too: no chips, the stored colour named, and
    // the lock's copy (a colour change would move the back onto another
    // master — what the lock exists for).
    expect(screen.getByTestId("dfc-back-color-locked").textContent).toMatch(/Blue/);
    expect(screen.queryByRole("radiogroup", { name: "Back face color" })).toBeNull();
    expect(screen.queryByTestId("dfc-back-color")).toBeNull();
    expect(screen.getByTestId("dfc-back-locked").textContent).toMatch(/set when the card is created, like the front's/);
    expect(screen.getByTestId("dfc-icon-family-revise")).toBeTruthy();
    expect(screen.getByTestId("locked-summary").textContent).toMatch(/Creature — Human Wizard · Transform/);
    await clickChip("Transform icon family", /Sun \/ moon/);
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfcbackleft" }, color_identity: ["blue"] });
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.updateCardAction.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.frame_anatomy).toEqual({ dfcIcon: "sunmoon" });
    expect(payload).not.toHaveProperty("frame_style");
    expect(payload.back_face).toMatchObject({ frame_style: { template: "m15dfcbackleft" }, color_identity: ["blue"] });
  });

  it("a remix locks the back's type and colour the same way (kept from the original)", async () => {
    renderForm({ mode: "remix", card: savedCard({ back_face: { ...(savedCard().back_face as object), color_identity: ["green"] } }) });
    await faceTab(/^Back face/);
    expect(screen.getByTestId("dfc-back-type-locked").textContent).toMatch(/Creature/);
    expect(screen.getByTestId("dfc-back-color-locked").textContent).toMatch(/Green/);
    expect(screen.queryByRole("radiogroup", { name: "Back face color" })).toBeNull();
    // The preview's back keeps the stored colour.
    expect(preview().backFace).toMatchObject({ color_identity: ["green"] });
  });
});

describe("a remix of a compass card saved before the Ixalan parchment land back (TODO 5.8)", () => {
  // Search for Azcanta as the import stored it before 5.8: the compass
  // family, its land back on the plain ▼ land back, colourless. A remix is a
  // NEW card: where the parchment is published in the land's colour, its
  // back moves onto it in that colour — never the grey `c` master behind a
  // blue land — and that step is the form's, not the maker's change.
  const AZCANTA_TEXT =
    "(Transforms from Search for Azcanta.)\n{T}: Add {U}.\n{2}{U}, {T}: Look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in any order.";
  const azcanta = () =>
    savedCard({
      title: "Search for Azcanta",
      slug: "search-for-azcanta",
      cost: "{1}{U}",
      card_type: "enchantment",
      supertype: "Legendary",
      subtypes: [],
      rules_text: "At the beginning of your upkeep, surveil 1.",
      power: null,
      toughness: null,
      frame_style: { finish: "regular", template: "m15dfcfront", dfcIcon: "compass", collector: "2023" },
      back_face: {
        title: "Azcanta, the Sunken Ruin",
        card_type: "land",
        supertype: "Legendary",
        subtypes: [],
        rules_text: AZCANTA_TEXT,
        art_url: "https://example.com/back.png",
        frame_style: { template: "m15dfclandback" },
        color_identity: ["colorless"],
      },
    });
  const parchment = (...colours: string[]) => [...TRANSFORM_VERIFIED, ...colours.map((k) => frameComboKey("ixalanlandback", k))];

  it("with the parchment's `c` and `u` ticked, the remix's back is the BLUE parchment — previewed and saved so", async () => {
    actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "azcanta-remixed" });
    renderForm({ mode: "remix", card: azcanta(), verifiedFrameKeys: parchment("c", "u") });
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] }));
    // The move is the form's: the remix still waits for the maker's change.
    expect(saveButton().disabled).toBe(true);
    // (A remix opens on the Identity step.)
    await setField("Emberbound Wyrm", "Search for Azcanta, Remixed");
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.createCardAction.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.parent_card_id).toBe(CARD_ID);
    expect(payload.frame_style).toMatchObject({ template: "m15dfcfront", dfcIcon: "compass" });
    expect(payload.back_face).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] });
  });

  it("with only the parchment's `c` ticked, the back stays on the plain land back, colourless — as saved", async () => {
    renderForm({ mode: "remix", card: azcanta(), verifiedFrameKeys: parchment("c") });
    await act(async () => {});
    expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] });
  });
});

describe("the compass family's land-back colour on and off the parchment (TODO 5.8)", () => {
  const parchment = (...colours: string[]) => [...TRANSFORM_VERIFIED, ...colours.map((k) => frameComboKey("ixalanlandback", k))];
  const AZCANTA_TEXT = "(Transforms from Search for Azcanta.)\n{T}: Add {U}.";
  /** The Card step (an edit or a remix may open on it: the rail draws the
   *  active step as no button). */
  async function toCard() {
    if (screen.queryByRole("radiogroup", { name: "Transform icon family" })) return;
    await goTo(/^card$/i);
  }
  async function typeBackRules(value: string) {
    await goTo(/^text/i);
    await faceTab(/^Back face/);
    const el = document.querySelector<HTMLElement>("[name='back_face.rules_text'], [data-field='back_face.rules_text']");
    if (!el) throw new Error("no back rules field");
    await act(async () => {
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
        fireEvent.change(el, { target: { value } });
      } else {
        el.textContent = value;
        fireEvent.input(el);
      }
      fireEvent.blur(el);
    });
  }
  const azcanta = (back: Record<string, unknown>, family: string) =>
    savedCard({
      title: "Search for Azcanta",
      slug: "search-for-azcanta",
      cost: "{1}{U}",
      card_type: "enchantment",
      supertype: "Legendary",
      subtypes: [],
      rules_text: "At the beginning of your upkeep, surveil 1.",
      power: null,
      toughness: null,
      frame_style: { finish: "regular", template: "m15dfcfront", dfcIcon: family, collector: "2023" },
      back_face: {
        title: "Azcanta, the Sunken Ruin",
        card_type: "land",
        supertype: "Legendary",
        subtypes: [],
        rules_text: AZCANTA_TEXT,
        art_url: "https://example.com/back.png",
        ...back,
      },
    });

  it("a NEW card: the follow's blue goes back to colourless when the icons leave the compass — never a blue plain land back", async () => {
    renderForm({ verifiedFrameKeys: parchment("c", "u") });
    await clickChip("Card type", /^Transform/);
    await clickChip("Color identity", /^blue/i);
    await clickChip("Transform icon family", /Compass/);
    await faceTab(/^Back face/);
    await clickChip("Back face type", /^Land/);
    await typeBackRules("{T}: Add {U}.");
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] }));
    await toCard();
    await clickChip("Transform icon family", /^Arrows/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] }));
    // …and back on the compass, the follow takes it again.
    await clickChip("Transform icon family", /Compass/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] }));
  });

  it("a REMIX of an arrows card: arrows → compass → arrows comes back to the plain land back, colourless — no dead end", async () => {
    renderForm({ mode: "remix", card: azcanta({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] }, "arrows"), verifiedFrameKeys: parchment("c", "u") });
    await toCard();
    await clickChip("Transform icon family", /Compass/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] }));
    await clickChip("Transform icon family", /^Arrows/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] }));
  });

  it("an EDIT of a card saved on the blue parchment: Arrows is the way back — the plain land back, colourless, and the save sends it", async () => {
    actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "search-for-azcanta" });
    renderForm({ mode: "edit", card: azcanta({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] }, "compass"), verifiedFrameKeys: parchment("c", "u") });
    expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] });
    await toCard();
    await clickChip("Transform icon family", /^Arrows/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] }));
    // Back on the compass: the saved colour, the saved body.
    await clickChip("Transform icon family", /Compass/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] }));
    await clickChip("Transform icon family", /^Arrows/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ color_identity: ["colorless"] }));
    await act(async () => {
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.updateCardAction.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.frame_anatomy).toEqual({ dfcIcon: "arrows" });
    expect(payload.back_face).toMatchObject({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] });
  });

  it("a REMIX of a card saved on the blue parchment keeps its colour on the compass, and goes colourless off it", async () => {
    renderForm({ mode: "remix", card: azcanta({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] }, "compass"), verifiedFrameKeys: parchment("c", "u") });
    expect(preview().backFace).toMatchObject({ frame_style: { template: "ixalanlandback" }, color_identity: ["blue"] });
    await toCard();
    await clickChip("Transform icon family", /^Arrows/);
    await waitFor(() => expect(preview().backFace).toMatchObject({ frame_style: { template: "m15dfclandback" }, color_identity: ["colorless"] }));
  });
});

describe("an imported double-faced card (the Q3 hint)", () => {
  const legacy = () =>
    savedCard({
      frame_style: { finish: "regular", template: "m15" },
      back_face: { title: "Insectile Aberration", card_type: "creature", power: "3", toughness: "2", art_url: "https://example.com/back.png" },
    });

  it("shows the move, dark until both bodies are verified in the card's colour, and calls the action on click", async () => {
    renderForm({ mode: "edit", card: legacy(), verifiedFrameKeys: BASE_VERIFIED });
    expect(screen.getByTestId("dfc-adopt-hint")).toBeTruthy();
    // A legacy back on a one-faced frame: no switch (TODO 5.14).
    expect(screen.queryByTestId("face-switch")).toBeNull();
    const move = screen.getByTestId("dfc-adopt-move") as HTMLButtonElement;
    expect(move.disabled).toBe(true);
    expect(screen.getByText(/Frames awaiting verification in this card's colour/)).toBeTruthy();
    cleanup();

    actions.adoptDfcBodiesAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "delver-of-secrets", frontBody: "m15dfcfront", backBody: "m15dfcback" });
    renderForm({ mode: "edit", card: legacy() });
    const button = screen.getByTestId("dfc-adopt-move") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toMatch(/Move onto the transform frames/);
    // ONE layout — the one the back's shape derives (no cost: transform);
    // no chip row to pick another (owner 2026-10-05).
    expect(screen.queryByRole("radiogroup", { name: "Double-faced layout" })).toBeNull();
    expect(screen.getByTestId("dfc-adopt-hint").textContent).toMatch(/the front gets the transform front/);
    await act(async () => {
      fireEvent.click(button);
    });
    await waitFor(() => expect(actions.adoptDfcBodiesAction).toHaveBeenCalledWith(CARD_ID, "transform"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Moved onto the transform frames/));
  });

  it("judges a LAND back in colourless, the colour the move gives it — Tobirama lights with the front in white and the land back in `c`", () => {
    // The production row's back keeps its printed "(Transforms from …)"
    // reminder — the sign that reads a cost-less LAND back as a transform
    // card (skeptic 2026-10-05; a modal land back never says the word).
    const tobirama = (backRules = "(Transforms from Ojer Taq, Deepest Foundation.)\n{T}: Add {W}.") =>
      savedCard({
        color_identity: ["white"],
        frame_style: { finish: "regular", template: "m15" },
        back_face: { title: "Temple of Civilization", card_type: "land", rules_text: backRules },
      });
    renderForm({
      mode: "edit",
      card: tobirama(),
      verifiedFrameKeys: [...BASE_VERIFIED, frameComboKey("m15dfcfront", "w"), frameComboKey("m15dfclandback", "c")],
    });
    const button = screen.getByTestId("dfc-adopt-move") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(screen.getByTestId("dfc-adopt-hint").textContent).toMatch(/colourless — a land has none/);
    cleanup();
    // The same land back without the sign (a ZNR modal land's shape) is a
    // modal card: the hint offers the MODAL pair (5.1b) — dark on the
    // transform land back's ticks, judged in the front's colour (the modal
    // land back is one tint per colour), lit once both modal bodies are
    // ticked in white.
    renderForm({
      mode: "edit",
      card: tobirama("{T}: Add {W}."),
      verifiedFrameKeys: [...BASE_VERIFIED, frameComboKey("m15dfcfront", "w"), frameComboKey("m15dfclandback", "c")],
    });
    const modalDark = screen.getByTestId("dfc-adopt-move") as HTMLButtonElement;
    expect(modalDark.textContent).toMatch(/Move onto the modal double-faced frames/);
    expect(modalDark.disabled).toBe(true);
    expect(screen.getByTestId("dfc-adopt-hint").textContent).toMatch(/colour \(the front's\)/);
    cleanup();
    renderForm({
      mode: "edit",
      card: tobirama("{T}: Add {W}."),
      verifiedFrameKeys: [...BASE_VERIFIED, frameComboKey("m15mdfcfront", "w"), frameComboKey("m15mdfclandback", "w")],
    });
    expect((screen.getByTestId("dfc-adopt-move") as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    // The land back in the front's white is never what the move writes.
    renderForm({
      mode: "edit",
      card: tobirama(),
      verifiedFrameKeys: [...BASE_VERIFIED, frameComboKey("m15dfcfront", "w"), frameComboKey("m15dfclandback", "w")],
    });
    expect((screen.getByTestId("dfc-adopt-move") as HTMLButtonElement).disabled).toBe(true);
  });

  it("never shows for a card on a DFC body, nor for one with a walker back", () => {
    renderForm({ mode: "edit", card: savedCard() });
    expect(screen.queryByTestId("dfc-adopt-hint")).toBeNull();
    cleanup();
    renderForm({ mode: "edit", card: savedCard({ frame_style: { template: "m15" }, back_face: { title: "Tibalt", card_type: "planeswalker", loyalty: "5" } }) });
    expect(screen.queryByTestId("dfc-adopt-hint")).toBeNull();
  });

  it("a legacy back WITH a mana cost is a modal card (owner 2026-10-05): the hint offers the modal pair alone (5.1b), dark until both modal bodies are verified in the card's colour — every transform combo verified or not", async () => {
    const vader = () =>
      savedCard({
        color_identity: ["black"],
        cost: "{2}{B}",
        frame_style: { finish: "regular", template: "m15" },
        back_face: {
          title: "Tergrid's Lantern",
          card_type: "artifact",
          cost: "{3}{B}",
          rules_text: "{T}: Target player loses 3 life unless they sacrifice a nonland permanent or discard a card.",
        },
      });
    renderForm({
      mode: "edit",
      card: vader(),
      verifiedFrameKeys: [...TRANSFORM_VERIFIED, frameComboKey("m15dfcfront", "b"), frameComboKey("m15dfcback", "b")],
    });
    const dark = screen.getByTestId("dfc-adopt-move") as HTMLButtonElement;
    expect(dark.textContent).toMatch(/Move onto the modal double-faced frames/);
    expect(dark.disabled).toBe(true);
    expect(screen.getByTestId("dfc-adopt-hint").textContent).toMatch(/the front gets the modal double-faced front/);
    expect(screen.queryByRole("radiogroup", { name: "Double-faced layout" })).toBeNull();
    // Still a legacy back: no back-face panel either.
    expect(screen.queryByTestId("face-switch")).toBeNull();
    cleanup();
    actions.adoptDfcBodiesAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "vader", frontBody: "m15mdfcfront", backBody: "m15mdfcback" });
    renderForm({
      mode: "edit",
      card: vader(),
      verifiedFrameKeys: [...BASE_VERIFIED, frameComboKey("m15mdfcfront", "b"), frameComboKey("m15mdfcback", "b")],
    });
    const lit = screen.getByTestId("dfc-adopt-move") as HTMLButtonElement;
    expect(lit.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(lit);
    });
    await waitFor(() => expect(actions.adoptDfcBodiesAction).toHaveBeenCalledWith(CARD_ID, "modal"));
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Moved onto the modal double-faced frames/));
  });
});
