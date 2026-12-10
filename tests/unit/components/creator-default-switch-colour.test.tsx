// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { describeFrame, finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { SAGA_TWO_FACES_COLOURLESS } from "@/lib/creator/saga-faces";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import sagaPrintings from "@/tests/unit/scryfall/fixtures/saga-textured-printings.json";

// ---------------------------------------------------------------------------
// TODO 3b.39 — the saga's and the token's default switches follow the
// COLOUR, whoever writes it (the Class / Case switch's rule, #875): a NEW
// saga on the textured-saga switch (TODO 4.5d) and a NEW token on the
// full-art switch (owner decision 1) move with a colour chip AND with the
// cost prompt's "Switch", an idea and an AI fill that names no frame. A
// frame picked by hand sticks, Start over re-arms the switch for the next
// card, an import's frame stands, and an edit or a remix never moves. The
// cost prompt's "Switch" follows the colour chips' rule: a colour the frame
// the card wears (or the switch's frame there) isn't published in is off,
// with its reason — never a recolour the save refuses (the #875 re-check,
// C4). Through the REAL CardCreatorForm; actions, dialogs and the preview
// are stand-ins.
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
const importer = vi.hoisted(() => ({ onImport: null as null | ((payload: unknown) => unknown) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: (props: { onImport: (payload: unknown) => unknown }) => {
    importer.onImport = props.onImport;
    return null;
  },
  toastImportNotice: () => {},
}));
const fillDialog = vi.hoisted(() => ({ want: ["color_identity"] as string[] }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({
  AiFillDialog: ({ onGenerate }: { onGenerate: (options: Record<string, unknown>) => void }) => (
    <button type="button" data-testid="run-fill" onClick={() => onGenerate({ want: fillDialog.want })}>
      run fill
    </button>
  ),
}));
const ideas = vi.hoisted(() => ({ apply: null as null | ((patch: Record<string, unknown>) => void) }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (patch: Record<string, unknown>) => void }) => {
    ideas.apply = props.onApply;
    return null;
  },
}));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { frameStyle?: { template?: string }; colorIdentity?: string[] }) => (
    <div
      data-testid="card-preview"
      data-template={props.frameStyle?.template ?? ""}
      data-colors={JSON.stringify(props.colorIdentity ?? [])}
    />
  ),
}));
vi.mock("@/components/creator/art-uploader", () => ({
  ArtUploader: (props: {
    fieldAnchor?: string;
    onArtChange: (next: { artUrl: string | null; artPosition: { focalX: number; focalY: number; scale: number } }) => void;
  }) => (
    <button
      type="button"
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
const COLOURS = ["w", "u", "b", "r", "g", "c", "m"];
const EVERY = FRAME_TEMPLATE_VALUES.flatMap((t) => COLOURS.map((k) => frameComboKey(t, k)));
const without = (...keys: string[]) => EVERY.filter((key) => !keys.includes(key));
/** The textured saga unverified in red (the saga frame is verified there). */
const NO_RED_TEXTURE = without(frameComboKey("saganyx", "r"));
/** The full-art token design verified in colourless and white alone (the
 *  arch everywhere) — the rollout's first step. */
const M20 = ["m20token", "m20tokentext", "m20tokentall", "m20tokenartifact", "m20tokenartifacttext", "m20tokenartifacttall"];
const FULL_ART_WHITE = EVERY.filter((key) => !M20.some((t) => key.startsWith(`${t}/`)) || key.endsWith("/w") || key.endsWith("/c"));

type Mode = "create" | "edit" | "remix";
function renderForm(verifiedFrameKeys: string[], mode: Mode = "create", card?: Card) {
  return render(
    <CardCreatorForm
      mode={mode}
      card={card}
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={verifiedFrameKeys}
    />,
  );
}

const jobs = { fill: {} as Record<string, unknown> };
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/ai/jobs") return new Response(JSON.stringify({ ok: true, job: { id: "job-1" }, credits: 5 }), { status: 200 });
      if (String(url).startsWith("/api/ai/jobs/job-1/step")) {
        return new Response(JSON.stringify({ ok: true, credits: 5, job: { steps: [{ status: "done", fill: jobs.fill }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "saved" });
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "saved" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fillDialog.want = ["color_identity"];
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
/** An element that may sit on another step of the editor: the steps are
 *  walked until it shows. */
async function reach<T extends Element>(find: () => T | null, what: string): Promise<T> {
  if (find()) return find()!;
  for (const step of [/^card/i, /^identity/i, /^text/i, /^publish/i]) {
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
    if (button) await click(button);
    if (find()) return find()!;
  }
  throw new Error(`not found on any step: ${what}`);
}
function chipIn(group: string, label: RegExp): HTMLElement | null {
  const radiogroup = Array.from(document.querySelectorAll("[role='radiogroup']")).find((g) => g.getAttribute("aria-label") === group);
  return (Array.from(radiogroup?.querySelectorAll("[role='radio']") ?? []).find((c) => label.test(c.textContent ?? "")) as HTMLElement | undefined) ?? null;
}
const chip = async (group: string, label: RegExp) => click(await reach(() => chipIn(group, label), `${group} ${label}`));
async function typeInto(name: string, value: string) {
  const el = await reach(() => document.querySelector<HTMLInputElement>(`[name='${name}']`), name);
  await act(async () => {
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  });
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
const previewEl = () => screen.getAllByTestId("card-preview")[0]!;
const template = () => previewEl().getAttribute("data-template");
const colours = () => JSON.parse(previewEl().getAttribute("data-colors") ?? "[]") as string[];

/** The cost picker's pip (`Add Red`), on the Text step. */
async function addPip(colour: "White" | "Blue" | "Black" | "Red" | "Green") {
  await click(await reach(() => document.querySelector(`button[aria-label='Add ${colour}']`), `Add ${colour}`));
}
const switchButton = () => screen.queryByRole("button", { name: /^Switch$/ });
const promptOf = (button: HTMLElement) => button.closest("div.rounded-lg") as HTMLElement;
async function startOver() {
  await click(screen.getByRole("button", { name: /^start over$/i }));
  const dialog = await screen.findByRole("dialog");
  await click(within(dialog).getByRole("button", { name: /^start over$/i }));
}
async function applyIdea(patch: Record<string, unknown>) {
  await act(async () => {
    ideas.apply!(patch);
  });
}
async function runFill(fill: Record<string, unknown>) {
  jobs.fill = fill;
  await click(screen.getByTestId("run-fill"));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
}
const saveButton = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
async function savedTemplate() {
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  await click(saveButton());
  await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
  return (actions.createCardAction.mock.calls[0]![0] as { frame_style: { template: string } }).frame_style.template;
}

/** A NEW saga made by hand: the kind, a colour, a name, art, one chapter. */
async function newSaga(verified: string[], colour: RegExp = /^white/i) {
  renderForm(verified);
  await chip("Card type", /^Saga/);
  await chip("Color identity", colour);
  await typeInto("title", "The Long Siege");
  await click(await reach(() => document.querySelector("[data-art-stub='art_url']"), "art"));
  if (!rich("saga_chapters.0.text")) {
    await click(await reach(() => screen.queryByRole("button", { name: /Add chapter/ }), "Add chapter"));
  }
  await typeRich("saga_chapters.0.text", "Draw a card.");
}
/** A NEW token on the switch, in white: the full-art design. */
async function newToken(verified: string[] = FULL_ART_WHITE) {
  renderForm(verified);
  await chip("Card type", /^Token/);
  await chip("Color identity", /^white/i);
  expect(template()).toBe("m20token");
}

describe("a NEW saga on the switch follows the cost prompt's Switch (TODO 3b.39)", () => {
  it("off the textured look where it isn't verified in the new colour — the save's own frame", async () => {
    // main: the card stayed on saganyx in red, a combo the save refuses.
    await newSaga(NO_RED_TEXTURE);
    expect(template()).toBe("saganyx");
    await addPip("Red");
    await click(switchButton()!);
    expect(colours()).toEqual(["red"]);
    expect(template()).toBe("saga");
    expect(await savedTemplate()).toBe("saga");
  });

  it("…and onto it where it is", async () => {
    // main: the red saga on the saga frame stayed there in green.
    await newSaga(NO_RED_TEXTURE, /^red/i);
    expect(template()).toBe("saga");
    await addPip("Green");
    await click(switchButton()!);
    expect(colours()).toEqual(["green"]);
    expect(template()).toBe("saganyx");
  });

  it("an idea that recolours it moves it the same way", async () => {
    await newSaga(NO_RED_TEXTURE);
    await applyIdea({ color_identity: ["red"] });
    expect(colours()).toEqual(["red"]);
    expect(template()).toBe("saga");
    await applyIdea({ color_identity: ["blue"] });
    expect(template()).toBe("saganyx");
  });

  it("an AI fill that writes the colour and names no frame moves it too", async () => {
    await newSaga(NO_RED_TEXTURE);
    await runFill({ color_identity: ["red"] });
    expect(colours()).toEqual(["red"]);
    expect(template()).toBe("saga");
  });
});

describe("a NEW token on the switch follows the colour, whoever writes it (TODO 3b.39)", () => {
  // (A token's frame hides the cost, so no cost prompt shows on it.)
  it("an idea that recolours it: off the full-art design where it isn't verified, and says so", async () => {
    // main: the token stayed on m20token in blue, a combo the save refuses.
    await newToken();
    await applyIdea({ color_identity: ["blue"] });
    expect(colours()).toEqual(["blue"]);
    expect(template()).toBe("m15token");
    expect(toast.info.mock.calls.map((call) => String(call[0])).join(" ")).toMatch(
      /M15 \(2015\) Token isn't verified in blue yet — using M15 \(2015\) Token \(2014–2019\)\./,
    );
    // …and back onto it with the colour.
    await applyIdea({ color_identity: ["white"] });
    expect(template()).toBe("m20token");
  });

  it("an AI fill that writes the colour and names no frame", async () => {
    await newToken();
    await runFill({ color_identity: ["blue"] });
    expect(colours()).toEqual(["blue"]);
    expect(template()).toBe("m15token");
  });
});

describe("a frame picked by hand sticks", () => {
  it("the saga frame picked in Variations stays through the cost prompt's Switch", async () => {
    await newSaga(EVERY);
    await chip("Frame variations", /^Standard/);
    expect(template()).toBe("saga");
    await addPip("Blue");
    await click(switchButton()!);
    expect(colours()).toEqual(["blue"]);
    expect(template()).toBe("saga");
  });

  it("the arch picked in the Frame section stays through an idea's colour", async () => {
    await newToken(EVERY);
    await chip("M15 (2015) frames", /^Token \(2014–2019\)/);
    expect(template()).toBe("m15token");
    await applyIdea({ color_identity: ["blue"] });
    expect(colours()).toEqual(["blue"]);
    expect(template()).toBe("m15token");
  });

  it("a full-art height picked in Variations stays through an AI fill's colour", async () => {
    await newToken(EVERY);
    await chip("Frame variations", /^Token, tall text box/);
    expect(template()).toBe("m20tokentall");
    await runFill({ color_identity: ["green"] });
    expect(template()).toBe("m20tokentall");
  });
});

describe("the cost prompt's Switch follows the colour chips' rule (the #875 re-check, C4)", () => {
  it("a textured saga picked by hand: no Switch to a colour it isn't verified in — the card keeps its colour and frame", async () => {
    // main: Switch recoloured the card to red on saganyx, which the save refuses.
    await newSaga(NO_RED_TEXTURE);
    await chip("Frame variations", /^Standard/);
    await chip("Frame variations", /textured/i);
    await addPip("Red");
    const button = switchButton()!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(promptOf(button).textContent).toMatch(/isn.t verified in red yet/);
    expect(button.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toMatch(/isn.t verified in red yet/);
    await click(button);
    expect(colours()).toEqual(["white"]);
    expect(template()).toBe("saganyx");
  });

  it("a textured Class picked by hand: the same (the entry's own case)", async () => {
    // main: Switch put the white Class on classnyx in red ("That frame isn't
    // available in red yet" at the save).
    const verified = [
      ...["m15", "m15nyx", "class"].flatMap((t) => COLOURS.map((k) => frameComboKey(t, k))),
      frameComboKey("classnyx", "w"),
      frameComboKey("classnyx", "u"),
    ];
    renderForm(verified);
    await chip("Card type", /^Enchantment/);
    await chip("Color identity", /^white/i);
    await typeInto("title", "Scholar's Talent");
    await click(await reach(() => document.querySelector("[data-art-stub='art_url']"), "art"));
    await typeInto("subtypes_text", "Class");
    expect(template()).toBe("classnyx");
    await chip("Frame variations", /^Class(?! \(textured\))/);
    await chip("Frame variations", /^Class \(textured\)/);
    expect(template()).toBe("classnyx");
    await addPip("Red");
    const button = switchButton()!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await click(button);
    expect(colours()).toEqual(["white"]);
    expect(template()).toBe("classnyx");
    // A colour the picked frame IS verified in still switches, and the
    // frame stays the maker's.
    await click(screen.getAllByRole("button", { name: "Clear cost" })[0]!);
    await addPip("Blue");
    expect(switchButton()!.getAttribute("aria-disabled")).toBeNull();
    await click(switchButton()!);
    expect(colours()).toEqual(["blue"]);
    expect(template()).toBe("classnyx");
  });

  it("while the switch holds, the Switch is open wherever the switch's frame is published", async () => {
    await newSaga(NO_RED_TEXTURE);
    await addPip("Red");
    expect(switchButton()!.getAttribute("aria-disabled")).toBeNull();
  });

  it("a saga on the switch that left its looks (Two faces) is judged on the frame it wears — chips and Switch alike", async () => {
    // main: every other colour chip was off while the switch held a
    // double-faced saga (the switch's answer is the two looks' alone).
    await newSaga(EVERY);
    await chip("Saga faces", /^Two faces/);
    expect(template()).toBe("sagadfcfront");
    expect(chipIn("Color identity", /^blue/i)?.getAttribute("aria-disabled")).not.toBe("true");
    await addPip("Blue");
    expect(switchButton()!.getAttribute("aria-disabled")).toBeNull();
    await click(switchButton()!);
    expect(colours()).toEqual(["blue"]);
    expect(template()).toBe("sagadfcfront");
    // …and One face brings it back to the switch's answer in that colour.
    await chip("Saga faces", /^One face/);
    expect(template()).toBe("saganyx");
  });
});

// The independent check of #890.
describe("a two-faced saga is judged on BOTH faces — its back wears the front's colour (the #890 check, R1)", () => {
  // Everything verified but the transform back in blue: the save refuses a
  // blue two-faced saga ("That frame isn't available in blue yet…").
  const NO_BLUE_BACK = without(frameComboKey("m15dfcback", "u"));
  const offChip = (label: RegExp) => chipIn("Color identity", label)?.getAttribute("aria-disabled") === "true";

  it("on the switch: the blue chip is off, and so is the cost prompt's Switch, naming the back", async () => {
    await newSaga(NO_BLUE_BACK);
    await chip("Saga faces", /^Two faces/);
    expect(template()).toBe("sagadfcfront");
    expect(offChip(/^blue/i)).toBe(true);
    expect(offChip(/^red/i)).toBe(false);
    await addPip("Blue");
    const button = switchButton()!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe(
      `The back face's ${describeFrame("m15dfcback")} isn't verified in blue yet — give the back face its own colour, or make the saga one face, to switch.`,
    );
    await click(button);
    expect(colours()).toEqual(["white"]);
  });

  it("off the switch (Standard picked, then Two faces): the same", async () => {
    // main: the blue chip was open and the save refused the card.
    await newSaga(NO_BLUE_BACK);
    await chip("Frame variations", /^Standard/);
    await chip("Saga faces", /^Two faces/);
    expect(template()).toBe("sagadfcfront");
    expect(offChip(/^blue/i)).toBe(true);
    await addPip("Blue");
    expect(switchButton()!.getAttribute("aria-disabled")).toBe("true");
  });

  it("colourless is off while the back takes the front's colour — the save's own words as the reason", async () => {
    // main: the Colorless chip was open off the switch; the save refused.
    await newSaga(EVERY);
    await chip("Frame variations", /^Standard/);
    await chip("Saga faces", /^Two faces/);
    const colourless = chipIn("Color identity", /^colorless/i)!;
    expect(colourless.getAttribute("aria-disabled")).toBe("true");
    expect(colourless.textContent).toContain(SAGA_TWO_FACES_COLOURLESS);
  });

  it("One face: the back no longer counts", async () => {
    await newSaga(NO_BLUE_BACK);
    await chip("Saga faces", /^Two faces/);
    await chip("Saga faces", /^One face/);
    expect(offChip(/^blue/i)).toBe(false);
  });
});

describe("the refusal names the frame the colour would need, and the key it is checked in (R4)", () => {
  it("a saga on the switch where neither saga look is verified in red: the saga frame, not the textured look it wears", async () => {
    await newSaga(without(frameComboKey("saganyx", "r"), frameComboKey("saga", "r")));
    expect(template()).toBe("saganyx");
    await addPip("Red");
    const button = switchButton()!;
    expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe(
      "M15 (2015) Saga isn't verified in red yet — pick another frame on the Card step to switch.",
    );
  });
});

describe("one write that changes a new token's text and colour says it once (R2)", () => {
  const LONG =
    "When this creature enters, look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.";
  it("an idea with a colour the full-art design isn't verified in and a long text: one toast, the frame it lands on", async () => {
    // Before: "…text box isn't verified in blue yet — keeping M15 (2015)
    // Token." then "…— using M15 (2015) Token (2014–2019), …".
    await newToken();
    toast.info.mockClear();
    await applyIdea({ color_identity: ["blue"], rules_text: LONG });
    const landed = template()!;
    expect(landed.startsWith("m15token")).toBe(true);
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(String(toast.info.mock.calls[0]![0])).toBe(
      `M15 (2015) Token isn't verified in blue yet — using ${describeFrame(landed as never)}.`,
    );
  });
});

describe("Start over re-arms the switch for the next card", () => {
  it("a saga: a hand pick ended it; after Start over a new saga is on it again and follows the Switch", async () => {
    await newSaga(NO_RED_TEXTURE);
    await chip("Frame variations", /^Standard/);
    await startOver();
    await chip("Card type", /^Saga/);
    await chip("Color identity", /^white/i);
    expect(template()).toBe("saganyx");
    await addPip("Red");
    await click(switchButton()!);
    expect(template()).toBe("saga");
  });

  it("a token: the same through an idea's colour", async () => {
    await newToken();
    await chip("M15 (2015) frames", /^Token \(2014–2019\)/);
    await startOver();
    await chip("Card type", /^Token/);
    await chip("Color identity", /^white/i);
    expect(template()).toBe("m20token");
    await applyIdea({ color_identity: ["blue"] });
    expect(template()).toBe("m15token");
  });
});

describe("an import's frame stands (the switch ends with it)", () => {
  it("a saga on the switch given an imported printing keeps the import's landing through a colour change", async () => {
    await newSaga(EVERY);
    expect(template()).toBe("saganyx");
    // WOE #23, a plain 2023 saga: it lands on the saga frame.
    const printing = scryfallCardSchema.parse((sagaPrintings as Record<string, unknown>)["woe-23"]) as ScryfallCard;
    const patch = finalizeImportMatch(mapScryfallToFormPatch(printing), new Set(EVERY));
    await act(async () => {
      importer.onImport!({ patch, importedArtUrl: "https://example.com/imported.png", source: { name: printing.name, scryfallUri: null } });
    });
    expect(template()).toBe("saga");
    // (While the switch held, green — verified on the textured look — would
    // have moved it there.)
    await chip("Color identity", /^green/i);
    expect(template()).toBe("saga");
    await applyIdea({ color_identity: ["blue"] });
    expect(template()).toBe("saga");
  });
});

describe("an edit or a remix never moves", () => {
  const stored = (overrides: Record<string, unknown>) =>
    ({
      id: CARD_ID,
      owner_id: USER,
      title: "Stored",
      slug: "stored",
      game_system_id: GAME,
      cost: null,
      color_identity: ["white"],
      supertype: null,
      card_type: "enchantment",
      subtypes: [],
      tags: [],
      rarity: "common",
      rules_text: null,
      flavor_text: null,
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      artist_credit: null,
      art_url: "https://example.com/art.png",
      art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
      frame_style: { finish: "regular", template: "m15" },
      visibility: "private",
      back_face: null,
      back_card_id: null,
      source_scryfall_id: null,
      set_icon_url: null,
      set_icon_code: null,
      face_content: null,
      watermark: null,
      footer_text: null,
      updated_at: "2026-12-01T10:00:00.000Z",
      ...overrides,
    }) as unknown as Card;
  const SAGA = stored({
    title: "The Long Siege",
    subtypes: ["Saga"],
    cost: "{2}{W}",
    rules_text: "(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Draw a card.\nII — Draw a card.\nIII — Draw a card.",
    frame_style: { finish: "regular", template: "saganyx" },
  });
  const TOKEN = stored({
    title: "Soldier",
    card_type: "token",
    supertype: "Creature",
    subtypes: ["Soldier"],
    power: "1",
    toughness: "1",
    frame_style: { finish: "regular", template: "m20token" },
  });

  for (const mode of ["edit", "remix"] as const) {
    it(`${mode}: a saga on the textured look stays there through an idea's colour, and no cost prompt offers a Switch`, async () => {
      renderForm(NO_RED_TEXTURE, mode, SAGA);
      expect(template()).toBe("saganyx");
      await applyIdea({ color_identity: ["red"] });
      expect(template()).toBe("saganyx");
      await reach(() => document.querySelector("button[aria-label='Add Red']"), "the cost picker");
      await addPip("Green");
      expect(switchButton()).toBeNull();
      expect(template()).toBe("saganyx");
    });

    it(`${mode}: a full-art token stays there through an idea's colour`, async () => {
      renderForm(FULL_ART_WHITE, mode, TOKEN);
      expect(template()).toBe("m20token");
      await applyIdea({ color_identity: ["blue"] });
      expect(template()).toBe("m20token");
    });
  }
});
