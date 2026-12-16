// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { FRAME_TEMPLATE_VALUES, type Card, type FrameTemplate, type GameSystem } from "@/types/card";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import type { FormValues } from "@/lib/creator/form-types";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import importPrintings from "../scryfall/fixtures/import-printings.json";
import white1993Printings from "../scryfall/fixtures/white-border-1993-printings.json";
import whitePrintings from "../scryfall/fixtures/white-border-printings.json";
import goldPrintings from "../scryfall/fixtures/gold-border-printings.json";
import silverPrintings from "../scryfall/fixtures/silver-border-printings.json";

// ---------------------------------------------------------------------------
// TODO 4.30d — a frame picked AFTER an import takes the border the new frame
// draws of the PRINTING (importedAnatomy), as the import's frame chooser and
// Bulk Customize do. Since 4.30b the 1993 frame draws an imported white only
// from an Unlimited printing (WhiteBorderSlot.importedOnlyFrom), so on main:
//   • a Revised-era printing (3ED / SUM / 4ED / CHR / ITP) landed BLACK on the
//     1993 frame stayed black when switched to the 1997 / 2003 frames;
//   • a 5ED–9ED white printing landed on the 1997 / 2003 frames and switched
//     onto the 1993 frame showed and saved Unlimited's white there.
// Through the real CardCreatorForm (the deck pre-fill and the import dialog,
// both through handleScryfallImport): both directions, Unlimited's white
// kept, a pick on the Border row sticking across later switches, Start
// over / another import / an idea naming the card forgetting the printing,
// gold (4.69) and silver (4.78) printings unchanged across the 1993 / 1997 /
// 2003 / 2015 frames, untouched imports still `import_unchanged: true`, and
// the follow's two modes (useImportedBorderFollow): a NEW card follows the
// printing; a REMIX (TODO 4.30e) keeps its own border through an import but
// never a white the frame draws only from another printing — main kept a
// stored white on the 1993 frame for a Revised printing.
// ---------------------------------------------------------------------------

const toast = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn(), success: vi.fn(), message: vi.fn(), warning: vi.fn() }));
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
const dialogs = vi.hoisted(() => ({ onImport: null as null | ((p: unknown) => unknown), onIdea: null as null | ((p: unknown) => unknown) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: (props: { onImport: (p: unknown) => unknown }) => {
    dialogs.onImport = props.onImport;
    return null;
  },
  toastImportNotice: () => {},
}));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({
  CardIdeasDialog: (props: { onApply: (p: unknown) => unknown }) => {
    dialogs.onIdea = props.onApply;
    return null;
  },
}));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { title?: string }) => <div data-testid="card-preview" data-title={props.title ?? ""} />,
}));
vi.mock("@/lib/decks/membership-actions", () => ({ getDeckPickerDataAction: vi.fn(async () => ({ ok: false })) }));
vi.mock("@/lib/decks/add-actions", () => ({ addToDeckAction: vi.fn() }));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { useImportedBorderFollow } from "@/components/creator/use-imported-border";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const ART = "https://example.supabase.co/storage/v1/object/public/card-art/u/imported.png";
const EVERYTHING = FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)));

const fixture = (json: unknown, key: string): ScryfallCard => scryfallCardSchema.parse(structuredClone((json as Record<string, unknown>)[key]));
const w1993 = (key: string) => fixture(white1993Printings, key);
const white = (key: string) => fixture(whitePrintings, key);
const gold = (key: string) => fixture(goldPrintings, key);
const silver = (key: string) => fixture(silverPrintings, key);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  dialogs.onImport = null;
  dialogs.onIdea = null;
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions)]) fn.mockReset();
});

type Patch = ReturnType<typeof mapScryfallToFormPatch>;
const patchOf = (card: ScryfallCard): Patch => JSON.parse(JSON.stringify(finalizeImportMatch(mapScryfallToFormPatch(card), new Set(EVERYTHING))));

function stubFetch(card: ScryfallCard | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (card && url.startsWith("/api/scryfall/named")) {
        return new Response(JSON.stringify({ ok: true, card: { name: card.name, scryfall_uri: null }, patch: patchOf(card) }), { status: 200 });
      }
      if (url.startsWith("/api/scryfall/import-art")) return new Response(JSON.stringify({ ok: true, publicUrl: ART }), { status: 200 });
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "44444444-4444-4444-8444-444444444444", slug: "imported" });
  actions.linkDeckCardAction.mockResolvedValue({ ok: true });
}

async function settle(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/** The deck pre-fill (/create?deckCard=): the import lands, then the Card step. */
async function prefill(card: ScryfallCard) {
  stubFetch(card);
  render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={[...EVERYTHING]}
      deckRemix={{
        deckCardId: "66666666-6666-4666-8666-666666666666",
        scryfallId: card.id,
        deckSlug: "tester/deck",
        deckTitle: "Deck",
        entryName: card.name,
      }}
    />,
  );
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  await settle(700);
  await goTo("Card");
}

/** A blank creator, the import through the dialog's handler. */
async function blankCreator() {
  stubFetch(null);
  render(
    <CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={[...EVERYTHING]} />,
  );
  await settle();
}
async function dialogImport(card: ScryfallCard) {
  await act(async () => {
    dialogs.onImport!({ patch: patchOf(card), importedArtUrl: ART, source: { name: card.name, scryfallUri: null } });
  });
  await settle(700);
}

async function goTo(step: string) {
  await act(async () => {
    fireEvent.click(screen.getAllByTitle(`Go to ${step}`)[0]!);
  });
}

const ERAS = { 1993: "Classic (1993)", 1997: "Retro (1997)", 2003: "Modern border (2003)", 2015: "M15 (2015)" } as const;

/** A pick on the Frame step: the era's standard frame (its land frame for a land). */
async function pickFrame(era: keyof typeof ERAS) {
  const group = screen.getByRole("radiogroup", { name: `${ERAS[era]} frames` });
  const chip = within(group).getByRole("radio", { name: /^(Standard|Land)\b/ });
  await act(async () => {
    fireEvent.click(chip);
  });
  expect(chip.getAttribute("aria-checked"), `${ERAS[era]} picked`).toBe("true");
}

/** The Border row's picked chip — the border the card shows ("Black" where
 *  the frame draws no colour the form holds). */
function shownBorder(): string {
  const row = screen.getByRole("radiogroup", { name: "Border" });
  return within(row)
    .getAllByRole("radio")
    .find((chip) => chip.getAttribute("aria-checked") === "true")!.textContent!;
}

async function pickBorder(chip: string) {
  await act(async () => {
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Border" })).getByRole("radio", { name: chip }));
  });
}

async function saveAsDraft() {
  while (screen.queryByRole("button", { name: /^Next/ })) {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    });
  }
  await act(async () => {
    fireEvent.click(screen.getByTestId("save-as-draft"));
  });
  await act(async () => {
    fireEvent.submit(screen.getByTestId("save-as-draft").closest("form")!);
  });
  await waitFor(() => expect(actions.createCardAction).toHaveBeenCalledTimes(1));
  return actions.createCardAction.mock.calls[0][0] as Record<string, unknown>;
}

/** The border a payload saves: a colour, or black (the key absent, or the
 *  form's "black", which the save never stores). */
const savedBorder = (payload: Record<string, unknown>) => {
  const border = (payload.frame_style as { border?: unknown }).border;
  return typeof border === "string" && border !== "black" ? border : "black";
};
const savedTemplate = (payload: Record<string, unknown>) => (payload.frame_style as { template?: string }).template;

describe("a Revised-era printing landed BLACK on the 1993 frame is white on the 1997 / 2003 frames (main: black)", () => {
  it.each([
    ["3ed-40", "Serra Angel, Revised"],
    ["sum-40", "Serra Angel, Summer Magic"],
    ["4ed-50", "Serra Angel, Fourth Edition"],
    ["chr-2", "Chronicles"],
    ["itp-65", "Forest, Introductory Two-Player Set"],
  ])("%s (%s): 1993 Black → 1997 White → 2003 White → 1993 Black; saved white on the 2003 frame", { timeout: 60_000 }, async (key) => {
    await prefill(w1993(key));
    expect(shownBorder()).toBe("Black");
    await pickFrame(1997);
    expect(shownBorder()).toBe("White");
    await pickFrame(2003);
    expect(shownBorder()).toBe("White");
    await pickFrame(1993);
    expect(shownBorder()).toBe("Black");
    await pickFrame(2003);
    const payload = await saveAsDraft();
    expect(savedTemplate(payload)).toMatch(/^modern/);
    expect(savedBorder(payload)).toBe("white");
  });

  it("through the import dialog too: 3ED #40 on the 1997 frame saves white", { timeout: 60_000 }, async () => {
    await blankCreator();
    await dialogImport(w1993("3ed-40"));
    await goTo("Card");
    expect(shownBorder()).toBe("Black");
    await pickFrame(1997);
    expect(shownBorder()).toBe("White");
  });
});

describe("a 5ED–9ED white printing switched onto the 1993 frame is black there (main: Unlimited's white)", () => {
  it.each([
    ["5ed-239", "Hill Giant, Fifth Edition (1997 frame)", 1997],
    ["7ed-42", "Serra Angel, Seventh Edition (1997 frame)", 1997],
    ["8ed-43", "Eighth Edition (2003 frame)", 2003],
    ["9ed-197", "Ninth Edition (2003 frame)", 2003],
  ] as const)("%s (%s): White → 1993 Black → back White; saved black on the 1993 frame", { timeout: 60_000 }, async (key, _name, era) => {
    await prefill(white(key));
    expect(shownBorder()).toBe("White");
    await pickFrame(1993);
    expect(shownBorder()).toBe("Black");
    await pickFrame(era);
    expect(shownBorder()).toBe("White");
    await pickFrame(1993);
    const payload = await saveAsDraft();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("black");
  });

  it("their black-bordered foil twin (7ED #42★) stays black everywhere", { timeout: 60_000 }, async () => {
    await prefill(white("7ed-42★"));
    for (const era of [1993, 2003, 1997] as const) {
      await pickFrame(era);
      expect(shownBorder(), String(era)).toBe("Black");
    }
  });
});

describe("Unlimited's white (2ED) stays white on every frame that draws it (as main)", () => {
  it("2ED #40: 1993 White → 1997 White → 2003 White → 1993 White; saved white", { timeout: 60_000 }, async () => {
    await prefill(w1993("2ed-40"));
    expect(shownBorder()).toBe("White");
    for (const era of [1997, 2003, 1993] as const) {
      await pickFrame(era);
      expect(shownBorder(), String(era)).toBe("White");
    }
    const payload = await saveAsDraft();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("white");
  });
});

describe("a pick on the Border row sticks across later frame switches", () => {
  it("Revised (3ED #40) picked White on the 1993 frame: still White on 1997 / 2003 and back on 1993", { timeout: 60_000 }, async () => {
    await prefill(w1993("3ed-40"));
    await pickBorder("White");
    for (const era of [1997, 2003, 1993] as const) {
      await pickFrame(era);
      expect(shownBorder(), String(era)).toBe("White");
    }
    const payload = await saveAsDraft();
    expect(savedBorder(payload)).toBe("white");
  });

  it("Hill Giant (5ED #239) picked Black on the 1997 frame: still Black on the 2003 frame and back on 1997", { timeout: 60_000 }, async () => {
    await prefill(white("5ed-239"));
    await pickBorder("Black");
    for (const era of [2003, 1993, 1997] as const) {
      await pickFrame(era);
      expect(shownBorder(), String(era)).toBe("Black");
    }
    const payload = await saveAsDraft();
    expect(savedBorder(payload)).toBe("black");
  });

  it("Hill Giant picked Gold on the 1997 frame: Gold on the 2003 frame (never the printing's white again)", { timeout: 60_000 }, async () => {
    await prefill(white("5ed-239"));
    await pickBorder("Gold");
    await pickFrame(1993);
    expect(shownBorder()).toBe("Black");
    await pickFrame(2003);
    expect(shownBorder()).toBe("Gold");
  });
});

describe("another card forgets the printing", () => {
  it("Start over: the blank card's 1997 frame is Black", { timeout: 60_000 }, async () => {
    await blankCreator();
    await dialogImport(w1993("3ed-40"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Start over/ }));
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Start over/ }));
    });
    await settle();
    // (Start over returns to the first step, the Card step.)
    await pickFrame(1997);
    expect(shownBorder()).toBe("Black");
  });

  it("the next import: a black printing over Revised stays Black on the 1997 frame", { timeout: 60_000 }, async () => {
    await blankCreator();
    await dialogImport(w1993("3ed-40"));
    await dialogImport(fixture(importPrintings, "dom-168"));
    await goTo("Card");
    await pickFrame(1997);
    expect(shownBorder()).toBe("Black");
  });

  it("an idea that names the card: Black on the 1997 frame", { timeout: 60_000 }, async () => {
    await blankCreator();
    await dialogImport(w1993("3ed-40"));
    await act(async () => {
      dialogs.onIdea!({ title: "Dawnwing Sentinel" });
    });
    await settle();
    await goTo("Card");
    await pickFrame(1997);
    expect(shownBorder()).toBe("Black");
  });

  it("(the control: without one, the same import IS white on the 1997 frame)", { timeout: 60_000 }, async () => {
    await blankCreator();
    await dialogImport(w1993("3ed-40"));
    await goTo("Card");
    await pickFrame(1997);
    expect(shownBorder()).toBe("White");
  });
});

describe("gold (4.69) and silver (4.78) printings: their colour on every frame that draws it, as main", () => {
  it.each([
    ["wc98-bs118", "gold, the 1997 frame"],
    ["wc04-jn86", "gold, the 2003 frame"],
  ])("%s (%s): Gold on 1997 / 2003, Black on 1993 and 2015 (drawn nowhere there), Gold again; saved gold", { timeout: 60_000 }, async (key) => {
    await prefill(gold(key));
    expect(shownBorder()).toBe("Gold");
    for (const [era, shown] of [
      [1997, "Gold"],
      [1993, "Black"],
      [2003, "Gold"],
      [2015, "Black"],
      [1997, "Gold"],
    ] as const) {
      await pickFrame(era);
      expect(shownBorder(), String(era)).toBe(shown);
    }
    const payload = await saveAsDraft();
    expect(savedBorder(payload)).toBe("gold");
  });

  it("und-5 (silver, the 2015 frame): Silver on 2015 / 1997 / 2003, Black on 1993, Silver again; saved silver", { timeout: 60_000 }, async () => {
    await prefill(silver("und-5"));
    expect(shownBorder()).toBe("Silver");
    for (const [era, shown] of [
      [1997, "Silver"],
      [2003, "Silver"],
      [1993, "Black"],
      [2015, "Silver"],
    ] as const) {
      await pickFrame(era);
      expect(shownBorder(), String(era)).toBe(shown);
    }
    const payload = await saveAsDraft();
    expect(savedTemplate(payload) ?? "m15").toBe("m15");
    expect(savedBorder(payload)).toBe("silver");
  });
});

describe("an untouched import still saves import_unchanged: true (the follow writes nothing at the landing)", () => {
  // …and saves the border it LANDED with: `import_unchanged` alone can't see
  // a write at the landing (the settle window re-takes the baseline over
  // it — a follow that wrote Unlimited's white there stayed green).
  it.each([
    ["2ed-40", "agclassic", "white", () => w1993("2ed-40")],
    ["3ed-40", "agclassic", "black", () => w1993("3ed-40")],
    ["4ed-50", "agclassic", "black", () => w1993("4ed-50")],
    ["itp-65", "alphaland", "black", () => w1993("itp-65")],
    ["5ed-239", "retro", "white", () => white("5ed-239")],
    ["8ed-43", "modern", "white", () => white("8ed-43")],
    ["wc98-bs118", "retro", "gold", () => gold("wc98-bs118")],
    ["und-5", "m15", "silver", () => silver("und-5")],
  ] as const)("%s: lands on %s, saved %s", { timeout: 60_000 }, async (_key, template, border, card) => {
    const c = card();
    await prefill(c);
    expect(shownBorder()).toBe(border[0]!.toUpperCase() + border.slice(1));
    const payload = await saveAsDraft();
    expect(payload.source_scryfall_id).toBe(c.id);
    expect(payload.import_unchanged).toBe(true);
    expect(savedTemplate(payload) ?? "m15").toBe(template);
    expect(savedBorder(payload)).toBe(border);
  });
});

/** A stored white-bordered card on the 1997 frame (a remix's parent). */
function storedWhiteRetroCard(): Card {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    owner_id: USER,
    title: "Kesh, Emberforge Warden",
    slug: "kesh",
    game_system_id: GAME,
    cost: "{3}{W}{W}",
    color_identity: ["white"],
    supertype: "",
    card_type: "creature",
    subtypes: ["Angel"],
    tags: [],
    rarity: "rare",
    rules_text: "Flying",
    flavor_text: null,
    power: "4",
    toughness: "4",
    loyalty: null,
    defense: null,
    artist_credit: null,
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template: "retro", border: "white" },
    visibility: "public",
    back_face: null,
    back_card_id: null,
    source_scryfall_id: null,
    set_icon_url: null,
    set_icon_code: null,
    set_code: null,
    collector_number: null,
    lang: null,
    face_content: null,
    watermark: null,
    footer_text: null,
    updated_at: "2026-09-29T10:00:00.000Z",
  } as unknown as Card;
}

/** A remix of `card` in the real form. */
async function remixOf(card: Card) {
  stubFetch(null);
  render(
    <CardCreatorForm
      mode="remix"
      card={card}
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={[...EVERYTHING]}
    />,
  );
  await settle();
}

/** A remix's save (Save, as a new card of the remixer's). */
async function saveRemix() {
  while (screen.queryByRole("button", { name: /^Next/ })) {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    });
  }
  await act(async () => {
    fireEvent.submit(screen.getByRole("button", { name: /^Save/ }).closest("form")!);
  });
  await waitFor(() => expect(actions.createCardAction).toHaveBeenCalled());
  return actions.createCardAction.mock.calls[0][0] as Record<string, unknown>;
}

const withBorder = (card: Card, border: string | undefined): Card => {
  const { border: _stored, ...style } = card.frame_style as Record<string, unknown>;
  void _stored;
  return { ...card, frame_style: { ...style, ...(border ? { border } : {}) } } as unknown as Card;
};

describe("a REMIX keeps its own border through an import — never a white the 1993 frame draws only for Unlimited (TODO 4.30e)", () => {
  // A revise mode's import moves the card onto the printing's frame and keeps
  // its stored switches (main) — its border too, but never a white the
  // landing draws only from ANOTHER printing: the 1993 pair's white is
  // Unlimited's (WhiteBorderSlot.importedOnlyFrom). Main kept the stored
  // white there: Unlimited's white on a Revised card. (A remix has no Card
  // step — its frame moves only with an import; the follow after one is the
  // hook's, below.)
  it("a white 1997-frame card imports Revised (3ED #40): the 1993 frame, Black; saved black (main: white)", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("3ed-40"));
    // The 1993 frame's row (Black | White), on Black.
    const row = within(screen.getByRole("radiogroup", { name: "Border" }));
    expect(row.getAllByRole("radio").map((chip) => chip.textContent)).toEqual(["Black", "White"]);
    expect(shownBorder()).toBe("Black");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("black");
  });

  it.each([
    ["4ed-50", "Fourth Edition"],
    ["itp-65", "a land of the Introductory Two-Player Set, on the 1993 land frame"],
  ])("…and %s (%s): Black there too", { timeout: 60_000 }, async (key) => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993(key));
    expect(shownBorder()).toBe("Black");
    const payload = await saveRemix();
    expect(["agclassic", "alphaland"]).toContain(savedTemplate(payload));
    expect(savedBorder(payload)).toBe("black");
  });

  it("…an Unlimited printing (2ED #40) keeps the white: the one the 1993 frame draws", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("2ed-40"));
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("white");
  });

  it("…a 5ED white printing lands on the 1997 frame White, as main", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(white("5ed-239"));
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("retro");
    expect(savedBorder(payload)).toBe("white");
  });

  it("a BLACK card keeps its black — never the printing's white (as main: the remix keeps its own border)", { timeout: 60_000 }, async () => {
    await remixOf(withBorder(storedWhiteRetroCard(), undefined));
    await dialogImport(w1993("2ed-40"));
    expect(shownBorder()).toBe("Black");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("black");
  });

  it("a GOLD card keeps its gold through a white printing's import onto the 1997 frame (as main)", { timeout: 60_000 }, async () => {
    await remixOf(withBorder(storedWhiteRetroCard(), "gold"));
    await dialogImport(white("5ed-239"));
    expect(shownBorder()).toBe("Gold");
    const payload = await saveRemix();
    expect(savedBorder(payload)).toBe("gold");
  });

  it("the maker's pick after the import is the card's: White picked on the 1993 frame is saved white", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("3ed-40"));
    expect(shownBorder()).toBe("Black");
    await pickBorder("White");
    await settle();
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedBorder(payload)).toBe("white");
  });
});

describe("a REMIX's own border survives a chain of imports (the #916 check, finding 1)", () => {
  // The card's OWN border is the form's as the remix opened (or the maker's
  // Border pick) — never the black a first import put on the 1993 frame.
  it("3ED #40, then 5ED #239: back on the 1997 frame, White; saved retro white (as main)", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("3ed-40"));
    expect(shownBorder()).toBe("Black");
    await dialogImport(white("5ed-239"));
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("retro");
    expect(savedBorder(payload)).toBe("white");
  });

  it("3ED #40, then 2ED #40 (Unlimited): White on the 1993 frame; saved agclassic white (as main)", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("3ed-40"));
    expect(shownBorder()).toBe("Black");
    await dialogImport(w1993("2ed-40"));
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("white");
  });

  it("an idea that names the card between the two imports doesn't lose it", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("3ed-40"));
    await act(async () => {
      dialogs.onIdea!({ title: "Dawnwing Sentinel" });
    });
    await settle();
    await dialogImport(white("5ed-239"));
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedBorder(payload)).toBe("white");
  });

  it("a Border pick is the card's own from then on: White picked on the 1993 frame stays White through a second Revised import", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("3ed-40"));
    await pickBorder("White");
    await dialogImport(w1993("4ed-50"));
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("white");
  });

  it("Reset forgets a pick: the card's own border is the remix's again (White on the 1997 frame)", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("2ed-40"));
    await pickBorder("Black");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Reset$/ }));
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Reset/ }));
    });
    await settle();
    await dialogImport(white("5ed-239"));
    expect(shownBorder()).toBe("White");
  });

  it("…and Black picked on the 1993 frame stays Black on the 1997 frame", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteRetroCard());
    await dialogImport(w1993("2ed-40"));
    expect(shownBorder()).toBe("White");
    await pickBorder("Black");
    await dialogImport(white("5ed-239"));
    expect(shownBorder()).toBe("Black");
    const payload = await saveRemix();
    expect(savedBorder(payload)).toBe("black");
  });
});

/** The same white card, stored on the 1993 frame. */
const storedWhiteAlphaCard = (): Card => ({ ...storedWhiteRetroCard(), frame_style: { finish: "regular", template: "agclassic", border: "white" } }) as unknown as Card;

describe("a card ALREADY on the 1993 frame keeps its white: nothing moved (the #916 check, finding 2)", () => {
  it("a remix of a white agclassic card imports Alpha (LEA #255): White, saved agclassic white (as main)", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteAlphaCard());
    await dialogImport(fixture(importPrintings, "lea-255"));
    expect(shownBorder()).toBe("White");
    const payload = await saveRemix();
    expect(savedTemplate(payload)).toBe("agclassic");
    expect(savedBorder(payload)).toBe("white");
  });

  it("…and moved off it (5ED, the 1997 frame) and back (3ED): White again on its own frame", { timeout: 60_000 }, async () => {
    await remixOf(storedWhiteAlphaCard());
    await dialogImport(white("5ed-239"));
    expect(shownBorder()).toBe("White");
    await dialogImport(w1993("3ed-40"));
    expect(shownBorder()).toBe("White");
  });

  it("another card in the SAME form forgets a pick (the edit page doesn't key the form per card): card B's own white on the 1997 frame", { timeout: 60_000 }, async () => {
    stubFetch(null);
    window.history.replaceState(null, "", "/card/kesh/edit?step=identity");
    const edit = (card: Card) => (
      <CardCreatorForm
        mode="edit"
        card={card}
        userId={USER}
        ownerUsername="tester"
        gameSystems={GAME_SYSTEMS}
        aiConfigured
        verifiedFrameKeys={[...EVERYTHING]}
      />
    );
    const { rerender } = render(edit(storedWhiteRetroCard()));
    await settle();
    // Card A: Unlimited's white on the 1993 frame, then the maker's Black
    // there — card A's own border from now on.
    await dialogImport(w1993("2ed-40"));
    expect(shownBorder()).toBe("White");
    await pickBorder("Black");
    // Card B (another id: a new `resetKey`), white on the 1997 frame, in the
    // very same form.
    const cardB = { ...storedWhiteRetroCard(), id: "33333333-3333-4333-8333-333333333334", slug: "kesh-b", title: "Kesh, Second Warden" } as unknown as Card;
    rerender(edit(cardB));
    await settle();
    await dialogImport(white("5ed-239"));
    // Card A's pick (Black, on the 1993 frame) would read as card B's own.
    expect(shownBorder()).toBe("White");
    window.history.replaceState(null, "", "/");
  });

  it("an EDIT of it that imports Revised (3ED #40) sends no frame_anatomy (as main)", { timeout: 60_000 }, async () => {
    stubFetch(null);
    actions.updateCardAction.mockResolvedValue({ ok: true, cardId: "22222222-2222-4222-8222-222222222222", slug: "kesh" });
    window.history.replaceState(null, "", "/card/kesh/edit?step=identity");
    render(
      <CardCreatorForm
        mode="edit"
        card={storedWhiteAlphaCard()}
        userId={USER}
        ownerUsername="tester"
        gameSystems={GAME_SYSTEMS}
        aiConfigured
        verifiedFrameKeys={[...EVERYTHING]}
      />,
    );
    await settle();
    await dialogImport(w1993("3ed-40"));
    expect(shownBorder()).toBe("White");
    const save = screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;
    await act(async () => {
      fireEvent.click(save);
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.updateCardAction.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.frame_anatomy).toBeUndefined();
    window.history.replaceState(null, "", "/");
  });
});

describe("the follow's two modes: a new card follows the printing, a revise mode keeps its own border", () => {
  function harness(mode: "printing" | "kept", border?: "white" | "gold") {
    return renderHook(() => {
      const opened = { template: "retro", ...(border ? { border } : {}) };
      const methods = useForm<FormValues>({ defaultValues: { frame_style: opened } as unknown as FormValues });
      const follow = useImportedBorderFollow(methods, mode, opened);
      return { methods, follow };
    });
  }
  type Harness = ReturnType<typeof harness>["result"];
  const landOn = (result: Harness, template: FrameTemplate) => act(() => result.current.methods.setValue("frame_style.template", template));

  it("printing: Revised's facts, then the 1997 frame → white, the 1993 frame → black", () => {
    const { result } = harness("printing");
    act(() => result.current.follow.noteImport({ printed_border: "white" }));
    landOn(result, "modern");
    expect(result.current.methods.getValues("frame_style.border")).toBe("white");
    landOn(result, "agclassic");
    expect(result.current.methods.getValues("frame_style.border")).toBeUndefined();
  });

  it("kept: a white card's Revised import on the 1993 frame → black, on the 2003 frame → white again", () => {
    const { result } = harness("kept", "white");
    act(() => result.current.methods.setValue("frame_style.template", "agclassic"));
    // (The import landed on the pair: noteImport writes it — no frame move after.)
    act(() => result.current.follow.noteImport({ printed_border: "white" }));
    expect(result.current.methods.getValues("frame_style.border")).toBe("black");
    landOn(result, "modern");
    expect(result.current.methods.getValues("frame_style.border")).toBe("white");
  });

  it("kept: a black card's Unlimited import stays black everywhere; a gold card stays gold", () => {
    const black = harness("kept");
    act(() => black.result.current.follow.noteImport({ printed_border: "white", printed_border_unlimited: true }));
    for (const template of ["agclassic", "retro", "modern"] as const) {
      landOn(black.result, template);
      expect(black.result.current.methods.getValues("frame_style.border"), template).toBeUndefined();
    }
    const gold = harness("kept", "gold");
    act(() => gold.result.current.follow.noteImport({ printed_border: "white" }));
    for (const template of ["agclassic", "retro", "m15"] as const) {
      landOn(gold.result, template);
      expect(gold.result.current.methods.getValues("frame_style.border"), template).toBe("gold");
    }
  });

  it("kept: no import, no write — a frame move alone leaves the white on the 1993 frame", () => {
    const { result } = harness("kept", "white");
    landOn(result, "agclassic");
    expect(result.current.methods.getValues("frame_style.border")).toBe("white");
  });
});
