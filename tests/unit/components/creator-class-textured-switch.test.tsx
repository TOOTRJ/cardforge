// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Card, GameSystem } from "@/types/card";
import { FRAME_TEMPLATE_VALUES } from "@/types/card";
import { frameComboKey } from "@/lib/cards/frame-reference-registry";
import { CLASS_REMINDER } from "@/lib/cards/class-case";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import type { ScryfallCard } from "@/lib/scryfall/client";
import printingsFixture from "@/tests/unit/scryfall/fixtures/class-case-printings.json";

// ---------------------------------------------------------------------------
// The textured Class / Case switch in the creator (TODO 4.5e PR 3; owner
// answers of 2026-12-06): a NEW Class / Case the subtype follow puts on the
// Class / Case starts on its TEXTURED look where that is verified in its
// colour — never gold, two-colour or colourless — and a colour picked
// afterwards moves it on or off; the plain frame picked by hand sticks.
// Harness: creator-class-case-ideas.test.tsx (an idea writes the subtype).
// The wiring (#875's independent check): the colour follow whoever writes the
// colour (the cost prompt's "Switch" too), a hand pick and an import ending
// the switch, an import landing where the import lands, and a Class retyped
// as a Case keeping its look — each fails if its line in the form goes.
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
const importer = vi.hoisted(() => ({ onImport: null as null | ((payload: unknown) => unknown) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: (props: { onImport: (payload: unknown) => unknown }) => {
    importer.onImport = props.onImport;
    return null;
  },
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
const ideas = vi.hoisted(() => ({ apply: null as null | ((patch: Record<string, unknown>) => void) }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (patch: Record<string, unknown>) => void }) => {
    ideas.apply = props.onApply;
    return null;
  },
}));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { frameStyle?: { template?: string } }) => <div data-testid="card-preview" data-template={props.frameStyle?.template ?? ""} />,
}));
vi.mock("@/components/creator/art-uploader", () => ({
  ArtUploader: (props: { fieldAnchor?: string; onArtChange: (next: unknown) => void }) => (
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
const VERIFIED = [
  ...["m15", "m15nyx", "class"].flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k))),
  ...["w", "u", "b", "r", "g", "m"].map((k) => frameComboKey("case", k)),
  frameComboKey("case", "c"),
  // The textured Class in white and blue; the textured Case in blue alone.
  frameComboKey("classnyx", "w"),
  frameComboKey("classnyx", "u"),
  frameComboKey("casenyx", "u"),
];


function renderForm(
  mode: "create" | "edit" | "remix",
  card?: Card,
  viewer: { isPaid?: boolean; defaultFooterText?: string | null; verifiedFrameKeys?: string[] } = {},
) {
  return render(
    <CardCreatorForm
      mode={mode}
      card={card}
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={VERIFIED}
      {...viewer}
    />,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "kesh" });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "kesh" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});






const LEVELS = `${CLASS_REMINDER}\nWhen this Class enters, draw a card.\n{1}{W}: Level 2\nCreatures you control get +1/+1.\n{3}{W}: Level 3\nScry 2.`;
const CASE = "When this Case enters, draw a card.\nTo solve — You control three artifacts.\nSolved — Scry 1.";
const apply = async (patch: Record<string, unknown>) => {
  await act(async () => {
    ideas.apply!(patch);
  });
};
const template = () => screen.getByTestId("card-preview").getAttribute("data-template");

describe("a NEW Class / Case and its textured look", () => {
  it("starts on the textured look where it is verified in the card's colour", async () => {
    renderForm("create");
    await apply({ title: "Scholar's Talent", card_type: "enchantment", subtypes_text: "Class", color_identity: ["white"], cost: "{1}{W}", rules_text: LEVELS });
    await waitFor(() => expect(template()).toBe("classnyx"));
  });

  it("stays on the plain frame where the textured look isn't verified in the colour (the textured Case: blue only)", async () => {
    renderForm("create");
    await apply({ title: "Case of the Open Door", card_type: "enchantment", subtypes_text: "Case", color_identity: ["white"], cost: "{1}{W}", rules_text: CASE });
    await waitFor(() => expect(template()).toBe("case"));
    cleanup();
    renderForm("create");
    await apply({ title: "Case of the Open Door", card_type: "enchantment", subtypes_text: "Case", color_identity: ["blue"], cost: "{1}{U}", rules_text: CASE });
    await waitFor(() => expect(template()).toBe("casenyx"));
  });

  it("never takes a gold, two-colour or colourless card there", async () => {
    renderForm("create", undefined, { verifiedFrameKeys: [...VERIFIED, frameComboKey("classnyx", "m"), frameComboKey("casenyx", "c")] });
    await apply({ title: "Bard Class", card_type: "enchantment", subtypes_text: "Class", color_identity: ["red", "green"], cost: "{R}{G}", rules_text: LEVELS });
    await waitFor(() => expect(template()).toBe("class"));
    cleanup();
    renderForm("create", undefined, { verifiedFrameKeys: [...VERIFIED, frameComboKey("casenyx", "c")] });
    await apply({ title: "Case of the Shattered Pact", card_type: "enchantment", subtypes_text: "Case", color_identity: ["colorless"], cost: "{2}", rules_text: CASE });
    await waitFor(() => expect(template()).toBe("case"));
  });
});

// ---------------------------------------------------------------------------
// Through the form's own controls (#875's independent check).
// ---------------------------------------------------------------------------

const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
/** An element that may sit on another step of the editor: the steps are
 *  walked until it shows. */
async function reach<T extends Element>(find: () => T | null, what: string): Promise<T> {
  const found = find();
  if (found) return found;
  for (const step of [/^card/i, /^identity/i, /^text/i, /^publish/i]) {
    const rail = screen.getByRole("navigation", { name: /card editor steps/i });
    const button = Array.from(rail.querySelectorAll("button")).find((b) => step.test(b.textContent ?? ""));
    if (button) await click(button);
    const now = find();
    if (now) return now;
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
/** A NEW enchantment made by hand: the kind chip, the colour chip, a name,
 *  art, the subtype typed on Identity (the subtype follow lands it). */
async function newClassCase(colour: RegExp, subtype: "Class" | "Case", verifiedFrameKeys: string[] = VERIFIED) {
  renderForm("create", undefined, { verifiedFrameKeys });
  await chip("Card type", /^Enchantment/);
  await chip("Color identity", colour);
  await typeInto("title", subtype === "Class" ? "Scholar's Talent" : "Case of the Open Door");
  await click(await reach(() => document.querySelector("[data-art-stub='art_url']"), "art"));
  await typeInto("subtypes_text", subtype);
}

describe("the switch's colour follow, whoever writes the colour", () => {
  it("a colour chip moves a NEW Class on and off the textured look", async () => {
    await newClassCase(/^white/i, "Class");
    expect(template()).toBe("classnyx");
    await chip("Color identity", /^red/i); // classnyx/r unverified, class/r verified
    expect(template()).toBe("class");
    await chip("Color identity", /^blue/i);
    expect(template()).toBe("classnyx");
  });

  it("the cost prompt's Switch recolours a card the switch holds onto a frame the save accepts", async () => {
    await newClassCase(/^white/i, "Class");
    expect(template()).toBe("classnyx");
    const addRed = await reach(
      () => (Array.from(document.querySelectorAll("button[aria-label^='Add']")).find((b) => /red/i.test(b.getAttribute("aria-label") ?? "")) as HTMLElement | undefined) ?? null,
      "Add red",
    );
    await click(addRed);
    await click(screen.getAllByRole("button", { name: /^Switch$/ })[0]!);
    expect(template()).toBe("class");
  });

  it("…and a blue Case on the textured look, its cost made white", async () => {
    await newClassCase(/^blue/i, "Case");
    expect(template()).toBe("casenyx");
    const addWhite = await reach(
      () => (Array.from(document.querySelectorAll("button[aria-label^='Add']")).find((b) => /white/i.test(b.getAttribute("aria-label") ?? "")) as HTMLElement | undefined) ?? null,
      "Add white",
    );
    await click(addWhite);
    await click(screen.getAllByRole("button", { name: /^Switch$/ })[0]!);
    expect(template()).toBe("case");
  });
});

describe("what ends the switch", () => {
  it("a frame picked by hand: the plain Class sticks through a colour change", async () => {
    await newClassCase(/^white/i, "Class");
    expect(template()).toBe("classnyx");
    await chip("Frame variations", /^Class(?! \(textured\))/);
    expect(template()).toBe("class");
    await chip("Color identity", /^blue/i);
    expect(template()).toBe("class");
  });

  it("an import: the frame it came with stands through a colour change", async () => {
    await newClassCase(/^white/i, "Class");
    expect(template()).toBe("classnyx");
    const patch = await importPrinting("afr-6", VERIFIED);
    expect(patch.frame_template).toBe("class");
    expect(template()).toBe("class");
    await chip("Color identity", /^blue/i);
    expect(template()).toBe("class");
  });
});

// Every combo verified but `class/c` (the check's set), and the same less a
// plain Class white tick.
const ALL_KEYS = FRAME_TEMPLATE_VALUES.flatMap((t) => ["w", "u", "b", "r", "g", "c", "m"].map((k) => frameComboKey(t, k))).filter(
  (key) => key !== "class/c",
);
const PRINTINGS = (printingsFixture as { printings: Record<string, ScryfallCard> }).printings;
async function importPrinting(key: string, verifiedFrameKeys: string[]) {
  const patch = finalizeImportMatch(mapScryfallToFormPatch(PRINTINGS[key]!), new Set(verifiedFrameKeys)) as { frame_template?: string };
  await act(async () => {
    importer.onImport!({ patch, importedArtUrl: "https://example.com/imported.png", source: { name: PRINTINGS[key]!.name, scryfallUri: null } });
  });
  return patch;
}

describe("an import lands where the import lands (the subtype follow never takes it on)", () => {
  // Main's settle wrote the follow's key in another shape, so the follow
  // fired again after every import whose subtypes said Class or Case: main
  // re-moved these onto `class`, the branch onto `classnyx`.
  for (const [key, keys] of [
    ["slp-45", ALL_KEYS],
    ["slc-67", ALL_KEYS],
    ["afr-6", ALL_KEYS.filter((k) => k !== "class/w")],
  ] as const) {
    it(`${key}${key === "afr-6" ? " (class/w unverified, classnyx/w verified)" : ""}`, async () => {
      renderForm("create", undefined, { verifiedFrameKeys: [...keys] });
      const patch = await importPrinting(key, [...keys]);
      expect(patch.frame_template).toBeTruthy();
      expect(template()).toBe(patch.frame_template);
      await chip("Color identity", /^blue/i);
      expect(template()).toBe(patch.frame_template);
    });
  }
});

describe("a Class retyped as a Case keeps its look", () => {
  it("while the switch holds: the textured Case where it is verified", async () => {
    await newClassCase(/^blue/i, "Class");
    expect(template()).toBe("classnyx");
    await typeInto("subtypes_text", "Case");
    expect(template()).toBe("casenyx");
  });

  it("…and never stays on the textured Class where only the textured Case is verified", async () => {
    await newClassCase(/^blue/i, "Class", VERIFIED.filter((k) => k !== "case/u"));
    expect(template()).toBe("classnyx");
    await typeInto("subtypes_text", "Case");
    expect(template()).toBe("casenyx");
  });

  it("a plain Class picked by hand: the plain Case", async () => {
    await newClassCase(/^blue/i, "Class");
    await chip("Frame variations", /^Class(?! \(textured\))/);
    expect(template()).toBe("class");
    await typeInto("subtypes_text", "Case");
    expect(template()).toBe("case");
  });
});
