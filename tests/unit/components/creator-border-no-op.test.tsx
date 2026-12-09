// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card } from "@/types/card";
import { FRAME_TEMPLATE_VALUES, type GameSystem } from "@/types/card";
import { FRAME_COLOR_KEYS, frameComboKey } from "@/lib/cards/frame-reference-registry";
import { finalizeImportMatch } from "@/lib/creator/frame-resolve";
import { scryfallCardSchema, type ScryfallCard } from "@/lib/scryfall/client";
import { mapScryfallToFormPatch } from "@/lib/scryfall/import-mapper";
import importPrintings from "../scryfall/fixtures/import-printings.json";
import signaturePrintings from "../scryfall/fixtures/signature-printings.json";
import whitePrintings from "../scryfall/fixtures/white-border-printings.json";
import goldPrintings from "../scryfall/fixtures/gold-border-printings.json";

// ---------------------------------------------------------------------------
// A chip that re-picks the card's own choice is NO change (#883's check, H2).
// ChipGroup fires onChange for the picked chip too, and the form's Border /
// Text alignment rows used to write "black" / "left" — values a card never
// stores, meaning the absent key — so an untouched import whose maker only
// clicked Black (or Silver, then Black again) saved `import_unchanged:
// false`: no exact-copy refusal, no fingerprint, a public copy of the real
// card. The rows now write the form's OPENING value back for such a pick
// (frameStyleWithPick), the chip SHOWN as picked writes nothing at all, and
// the import baseline reads the frame style's border and alignment as the
// save stores them (withoutImplicitAnatomy: "black", "left" and a colour
// the frame doesn't draw are the absent key). Through the real CardCreatorForm:
// Llanowar Elves DOM #168 on m15 (the Border row is new there with the
// silver border) and Bitterblossom MOR #58 on the 2003 frame (main's own
// Black | White | Gold row), Black alone and Silver → Black, each refused as
// an exact copy and saved (as a deck proxy draft) `import_unchanged: true`;
// Left on the alignment row the same; and an EDIT of a stored black card
// whose Black is clicked sends nothing — Save stays "Change something", and
// with a real change the payload carries no frame_anatomy.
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
const notices = vi.hoisted(() => ({ list: [] as unknown[], onImport: null as null | ((p: unknown) => unknown) }));
vi.mock("@/components/creator/scryfall-import-dialog", () => ({
  ScryfallImportDialog: (props: { onImport: (p: unknown) => unknown }) => {
    notices.onImport = props.onImport;
    return null;
  },
  toastImportNotice: (notice: unknown) => {
    notices.list.push(notice);
  },
}));
const upload = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/cards/art-upload-client", () => ({ uploadCardArtFile: upload.fn }));
vi.mock("@/components/creator/ai-fill-dialog", () => ({ AiFillDialog: () => null }));
vi.mock("@/components/creator/card-ideas-dialog", () => ({ CardIdeasDialog: () => null }));
vi.mock("@/components/cards/card-preview", () => ({
  CardPreview: (props: { title?: string }) => <div data-testid="card-preview" data-title={props.title ?? ""} />,
}));

vi.mock("@/lib/decks/membership-actions", () => ({ getDeckPickerDataAction: vi.fn(async () => ({ ok: false })) }));
vi.mock("@/lib/decks/add-actions", () => ({ addToDeckAction: vi.fn() }));

import { CardCreatorForm } from "@/components/creator/card-creator-form";
import { EXACT_COPY_SAVE_REASON } from "@/lib/cards/exact-copy";

const GAME = "33333333-3333-4333-8333-333333333333";
const USER = "11111111-1111-4111-8111-111111111111";
const GAME_SYSTEMS = [{ id: GAME, slug: "mtg", name: "Magic" } as unknown as GameSystem];
const ART = "https://example.supabase.co/storage/v1/object/public/card-art/u/imported.png";
const EVERYTHING = FRAME_TEMPLATE_VALUES.flatMap((t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)));
const PRINTINGS = importPrintings as unknown as Record<string, unknown>;
const printing = (key: string): ScryfallCard => scryfallCardSchema.parse(structuredClone(PRINTINGS[key]));
const elves = () => printing("dom-168");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  notices.list = [];
  notices.onImport = null;
  for (const fn of [...Object.values(toast), ...Object.values(router), ...Object.values(actions), upload.fn]) fn.mockReset();
});

type Patch = ReturnType<typeof mapScryfallToFormPatch>;

function patchOf(card: ScryfallCard, verified: readonly string[], edit?: (patch: Patch) => Patch): Patch {
  const patch = finalizeImportMatch(mapScryfallToFormPatch(card), new Set(verified));
  return JSON.parse(JSON.stringify(edit ? edit(patch) : patch));
}

function stubFetch(
  card: ScryfallCard,
  verified: readonly string[],
  options: { extra?: (url: string) => Response | null; edit?: (patch: Patch) => Patch } = {},
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const extra = options.extra?.(url);
      if (extra) return extra;
      if (url.startsWith("/api/scryfall/named")) {
        return new Response(JSON.stringify({ ok: true, card: { name: card.name, scryfall_uri: null }, patch: patchOf(card, verified, options.edit) }), {
          status: 200,
        });
      }
      if (url.startsWith("/api/scryfall/import-art")) return new Response(JSON.stringify({ ok: true, publicUrl: ART }), { status: 200 });
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }),
  );
  actions.recordFrameRequestAction.mockResolvedValue({ ok: true });
  actions.createCardAction.mockResolvedValue({ ok: true, cardId: "44444444-4444-4444-8444-444444444444", slug: "imported" });
  actions.linkDeckCardAction.mockResolvedValue({ ok: true });
}

function prefill(card: ScryfallCard, verified: readonly string[], options: Parameters<typeof stubFetch>[2] = {}) {
  stubFetch(card, verified, options);
  render(
    <CardCreatorForm
      mode="create"
      userId={USER}
      ownerUsername="tester"
      gameSystems={GAME_SYSTEMS}
      aiConfigured
      verifiedFrameKeys={[...verified]}
      deckRemix={{
        deckCardId: "66666666-6666-4666-8666-666666666666",
        scryfallId: card.id,
        deckSlug: "tester/deck",
        deckTitle: "Deck",
        entryName: card.name,
      }}
    />,
  );
}

async function settle(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function landed() {
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  await settle();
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


const save = () => screen.getByRole("button", { name: /^Save$/ }) as HTMLButtonElement;

async function goTo(step: string) {
  await act(async () => {
    fireEvent.click(screen.getAllByTitle(`Go to ${step}`)[0]!);
  });
}

async function toLastStep() {
  while (screen.queryByRole("button", { name: /^Next/ })) {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    });
  }
}

async function pick(row: string, ...chips: string[]) {
  for (const chip of chips) {
    await act(async () => {
      fireEvent.click(within(screen.getByRole("radiogroup", { name: row })).getByRole("radio", { name: chip }));
    });
  }
}

/** The steps' clicks on a creator import (no deck): the Save button. */
async function importThenPick(card: ScryfallCard, step: string, row: string, chips: string[]) {
  stubFetch(card, EVERYTHING);
  render(
    <CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={[...EVERYTHING]} />,
  );
  await act(async () => {
    notices.onImport!({ patch: patchOf(card, EVERYTHING), importedArtUrl: ART, source: { name: card.name, scryfallUri: null } });
  });
  await settle(700);
  await goTo(step);
  await pick(row, ...chips);
}

const bitterblossom = () => printing("mor-58");
const fromFixture = (json: unknown, key: string): ScryfallCard => scryfallCardSchema.parse(structuredClone((json as Record<string, unknown>)[key]));
/** Enduring Curiosity DSK #398: a WHITE-bordered printing that lands on the
 *  2015 frame — the form keeps `border: "white"`, drawn nowhere there. */
const curiosity = () => fromFixture(signaturePrintings, "dsk-398");
/** Eternal Witness WC04 #jn86: GOLD-bordered, on the 2003 frame — where
 *  that frame isn't verified (the wave-1 database) it lands on the 2015
 *  frame, the form keeping `border: "gold"`. (Scryfall's only gold printings
 *  ON the 2015 frame are Unknown Event planes, which no kind imports.) */
const goldWitness = () => fromFixture(goldPrintings, "wc04-jn86");
/** The wave-1 frames only: the 1997 and 2003 frames unverified. */
const NARROW = ["m15", "m15artifact", "m15land", "m15pw", "m15token", "saga", "battle", "split", "aftermath", "adventure", "flip"].flatMap(
  (t) => FRAME_COLOR_KEYS.map((k) => frameComboKey(t, k)),
);
/** Hill Giant 5ED #239: white-bordered, on the 1997 frame (which draws it). */
const hillGiant = () => fromFixture(whitePrintings, "5ed-239");

describe.each([
  ["Llanowar Elves (DOM #168) on m15", elves, "m15", ["Black", "Silver"]],
  ["Bitterblossom (MOR #58) on the 2003 frame", bitterblossom, "modern", ["Black", "White", "Gold", "Silver"]],
] as const)("%s: a no-op pick on the Border row", (_name, card, template, row) => {
  it("lands on its frame with the row it should show", () => {
    expect(patchOf(card(), EVERYTHING).frame_template).toBe(template);
  });

  it.each([[["Black"]], [["Silver", "Black"]]])("%j: still the real card — Save refused as an exact copy", { timeout: 60_000 }, async (chips) => {
    await importThenPick(card(), "Card", "Border", [...chips]);
    expect(within(screen.getByRole("radiogroup", { name: "Border" })).getAllByRole("radio").map((r) => r.textContent)).toEqual([...row]);
    await toLastStep();
    expect(save().disabled).toBe(true);
    expect(save().title).toBe(EXACT_COPY_SAVE_REASON);
    expect(screen.getByTestId("exact-copy-notice")).toBeTruthy();
  });

  it.each([[["Black"]], [["Silver", "Black"]]])("%j: the deck proxy's draft saves import_unchanged: true", { timeout: 60_000 }, async (chips) => {
    prefill(card(), EVERYTHING);
    await landed();
    await settle(700);
    await goTo("Card");
    await pick("Border", ...chips);
    const payload = await saveAsDraft();
    expect(payload.import_unchanged).toBe(true);
    expect((payload.frame_style as { border?: unknown }).border).toBeUndefined();
  });

  it("Silver alone is an edit (the control: the row still works)", { timeout: 60_000 }, async () => {
    prefill(card(), EVERYTHING);
    await landed();
    await settle(700);
    await goTo("Card");
    await pick("Border", "Silver");
    const payload = await saveAsDraft();
    expect(payload.import_unchanged).toBe(false);
    expect((payload.frame_style as { border?: string }).border).toBe("silver");
  });
});

describe.each([
  ["Enduring Curiosity (DSK #398, white), everything verified", curiosity, EVERYTHING],
  ["Eternal Witness (WC04 #jn86, gold), the 2003 frame unverified", goldWitness, NARROW],
] as const)("%s: a border colour the 2015 frame doesn't draw (#883's re-check, residual)", (_name, card, verified) => {
  async function landedOnTheCardStep() {
    prefill(card(), verified);
    await landed();
    await settle(700);
    await goTo("Card");
  }

  it("lands on the 2015 frame, the printing's colour held in the form and drawn nowhere — the row shows Black", { timeout: 60_000 }, async () => {
    expect(["white", "gold"]).toContain((patchOf(card(), verified) as { printed_border?: string }).printed_border);
    await landedOnTheCardStep();
    const radios = within(screen.getByRole("radiogroup", { name: "Border" })).getAllByRole("radio");
    expect(radios.map((r) => `${r.textContent}:${r.getAttribute("aria-checked")}`)).toEqual(["Black:true", "Silver:false"]);
    const payload = await saveAsDraft();
    expect((payload.frame_style as { template?: string }).template ?? "m15").toBe("m15");
    expect(["white", "gold"]).toContain((payload.frame_style as { border?: string }).border);
    expect(payload.import_unchanged).toBe(true);
  });

  it.each([[["Black"]], [["Silver", "Black"]]])("%j: still the real card — the deck proxy's Save refused, its draft import_unchanged: true", { timeout: 60_000 }, async (chips) => {
    await landedOnTheCardStep();
    await pick("Border", ...chips);
    await toLastStep();
    expect(save().disabled).toBe(true);
    expect(save().title).toBe("Change something to make it your own custom proxy — an exact copy can't be saved.");
    const payload = await saveAsDraft();
    expect(payload.import_unchanged).toBe(true);
  });

  it.each([[["Black"]], [["Silver", "Black"]]])("%j: through the import dialog — Save refused as an exact copy", { timeout: 60_000 }, async (chips) => {
    const c = card();
    stubFetch(c, verified);
    render(
      <CardCreatorForm mode="create" userId={USER} ownerUsername="tester" gameSystems={GAME_SYSTEMS} aiConfigured verifiedFrameKeys={[...verified]} />,
    );
    await act(async () => {
      notices.onImport!({ patch: patchOf(c, verified), importedArtUrl: ART, source: { name: c.name, scryfallUri: null } });
    });
    await settle(700);
    await goTo("Card");
    await pick("Border", ...chips);
    await toLastStep();
    expect(save().disabled).toBe(true);
    expect(save().title).toBe(EXACT_COPY_SAVE_REASON);
  });
});

describe("a card the form OPENED with a coloured border, then an import over it (pins withoutImplicitAnatomy)", () => {
  // A deck proxy of white-bordered Hill Giant (5ED #239: the 1997 frame draws
  // white) opens the form with `border: "white"`; Bitterblossom imported over
  // it through the dialog brings no border. Silver then Black writes "black"
  // there — the form OPENED with a colour, so the key isn't taken out
  // (frameStyleWithPick) — and only the baseline's reading of "black" as no
  // key keeps the import the real card.
  it.each([[["Black"]], [["Silver", "Black"]]])("%j: still the import — the refusal holds", { timeout: 60_000 }, async (chips) => {
    prefill(hillGiant(), EVERYTHING);
    await landed();
    await settle(700);
    const card = bitterblossom();
    await act(async () => {
      notices.onImport!({ patch: patchOf(card, EVERYTHING), importedArtUrl: ART, source: { name: card.name, scryfallUri: null } });
    });
    await settle(700);
    await goTo("Card");
    await pick("Border", ...chips);
    const payload = await saveAsDraft();
    expect(payload.source_scryfall_id).toBe(card.id);
    expect(payload.import_unchanged).toBe(true);
  });
});

describe("a no-op pick on the Text alignment row (the same root, main's row)", () => {
  it("Left on an untouched import: still the real card", { timeout: 60_000 }, async () => {
    prefill(elves(), EVERYTHING);
    await landed();
    await settle(700);
    await goTo("Text & stats");
    await pick("Text alignment", "Left");
    await pick("Text alignment", "Centred", "Left");
    const payload = await saveAsDraft();
    expect(payload.import_unchanged).toBe(true);
    expect((payload.frame_style as { rulesAlign?: unknown }).rulesAlign).toBeUndefined();
  });
});

const CARD_ID = "22222222-2222-4222-8222-222222222222";

function storedBlackCard(): Card {
  return {
    id: CARD_ID,
    owner_id: USER,
    title: "Kesh, Emberforge Warden",
    slug: "kesh",
    game_system_id: GAME,
    cost: "{2}{R}{R}",
    color_identity: ["red"],
    supertype: "",
    card_type: "creature",
    subtypes: ["Dwarf"],
    tags: [],
    rarity: "rare",
    rules_text: "Haste",
    flavor_text: null,
    power: "3",
    toughness: "4",
    loyalty: null,
    defense: null,
    artist_credit: null,
    art_url: "https://example.com/art.png",
    art_position: { focalX: 0.5, focalY: 0.5, scale: 1 },
    frame_style: { finish: "regular", template: "m15" },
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

describe("an EDIT of a stored black-bordered card", () => {
  function renderEdit() {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 200 })));
    actions.updateCardAction.mockResolvedValue({ ok: true, cardId: CARD_ID, slug: "kesh" });
    window.history.replaceState(null, "", "/card/kesh/edit?step=identity");
    render(
      <CardCreatorForm
        mode="edit"
        card={storedBlackCard()}
        userId={USER}
        ownerUsername="tester"
        gameSystems={GAME_SYSTEMS}
        aiConfigured
        verifiedFrameKeys={[...EVERYTHING]}
      />,
    );
  }

  it("opens unchanged (the control)", { timeout: 60_000 }, async () => {
    renderEdit();
    expect(save().disabled).toBe(true);
    window.history.replaceState(null, "", "/");
  });

  it.each([[["Black"]], [["Silver", "Black"]]])("%j: nothing changed — Save says so", { timeout: 60_000 }, async (chips) => {
    renderEdit();
    await pick("Border", ...chips);
    expect(save().disabled).toBe(true);
    expect(save().title).toBe("Change something to enable Save.");
    window.history.replaceState(null, "", "/");
  });

  it("with a real change beside it, the payload carries no frame_anatomy", { timeout: 60_000 }, async () => {
    renderEdit();
    await pick("Border", "Silver", "Black");
    await act(async () => {
      fireEvent.change(document.querySelector('[name="title"]') as HTMLInputElement, { target: { value: "Kesh, Ember Warden" } });
    });
    await act(async () => {
      fireEvent.click(save());
    });
    await waitFor(() => expect(actions.updateCardAction).toHaveBeenCalledTimes(1));
    const payload = actions.updateCardAction.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.title).toBe("Kesh, Ember Warden");
    expect(payload.frame_anatomy).toBeUndefined();
    window.history.replaceState(null, "", "/");
  });
});
